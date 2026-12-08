import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker.mjs';
import { validateArticle, validateSettings } from './validation.mjs';

const origin = 'https://panel.example.test';
const request = (path, options) => new Request(origin + path, options);
const env = {
  APP_ORIGIN: origin,
  GITHUB_CLIENT_ID: 'test-app',
  GITHUB_CLIENT_SECRET: 'test-secret',
  SESSION_KEY: Buffer.alloc(32, 1).toString('base64'),
  OWNER_ID: '362760088',
  REPOSITORY: 'owner/site',
  DRAFTS: {
    async list() { return { keys: [] }; },
    async put() { throw new Error('An unauthenticated write reached storage'); },
  },
  ASSETS: { fetch: async () => new Response('Özel panel') },
};

test('Yapılandırma eksikken varsayılan olarak kapalı', async () => {
  assert.equal((await worker.fetch(request('/'), {})).status, 503);
});

test('Panel dosyaları ve API oturum olmadan erişilemez', async () => {
  const entry = await worker.fetch(request('/'), env);
  assert.match(await entry.text(), /Yönetici girişi/);
  for (const path of ['/app.js', '/index.html', '/api/dashboard', '/api/drafts/deneme']) {
    assert.equal((await worker.fetch(request(path), env)).status, 401);
  }
  assert.equal((await worker.fetch(request('/api/drafts/deneme', {
    method: 'PUT', body: '{}',
    headers: { 'Content-Type': 'application/json', Origin: origin },
  }), env)).status, 401);
});

test('OAuth durum denetimi, hesap kısıtı, ve oturum koruması', async mock => {
  const login = await worker.fetch(request('/auth/login'), env);
  const target = new URL(login.headers.get('location'));
  assert.equal(target.origin, 'https://github.com');
  assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(target.searchParams.has('scope'), false);
  const proof = login.headers.getSetCookie()[0].split(';')[0];
  assert.match(login.headers.getSetCookie()[0], /Secure; HttpOnly; SameSite=Lax/);
  const callback = state => request('/auth/callback?code=demo&state=' + state, {
    headers: { Cookie: proof },
  });
  assert.equal((await worker.fetch(callback('wrong-state'), env)).status, 403);
  let account = 5;
  mock.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://github.com/login/oauth/access_token') {
      assert.equal(options.body.get('code'), 'demo');
      assert.ok(options.body.get('code_verifier'));
      return Response.json({ access_token: 'mock-oauth-token', expires_in: 3600 });
    }
    if (url === 'https://api.github.com/user') return Response.json({ id: account });
    if (url === 'https://api.github.com/repos/owner/site/git/ref/heads/main') {
      return Response.json({ object: { sha: 'fresh' } });
    }
    throw new Error('Unexpected request');
  });
  const state = target.searchParams.get('state');
  assert.equal((await worker.fetch(callback(state), env)).status, 403);
  account = Number(env.OWNER_ID);
  const accepted = await worker.fetch(callback(state), env);
  assert.equal(accepted.status, 303);
  const auth = accepted.headers.getSetCookie()[1];
  assert.match(auth, /^__Host-td_session=/);
  assert.doesNotMatch(auth, /mock-oauth-token/);
  const session = auth.split(';')[0];
  const panel = await worker.fetch(request('/', { headers: { Cookie: session } }), env);
  assert.equal(await panel.text(), 'Özel panel');
  assert.equal((await worker.fetch(request('/api/dashboard',
    { headers: { Cookie: session + 'tampered' } }), env)).status, 401);
  const write = (host, revision) => request('/api/articles/deneme', {
    method: 'PUT', headers: { Cookie: session, Origin: host, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision }),
  });
  assert.equal((await worker.fetch(write('https://other.example.test', 'fresh'), env)).status, 403);
  assert.equal((await worker.fetch(write(origin, 'old'), env)).status, 409);
});

test('Makale, site ayarları ve zararlı dosya tipleri doğrulanır', () => {
  const base = { title: 'Makale', description: 'Özet', topic: 'Tarih', date: '2026-12-31',
    paragraphs: ['Bir. [1]', 'İki.', 'Üç.'], footnotes: ['Arşiv belgesi'],
    sources: [{ label: 'Kaynak A', url: 'https://example.com/a' },
              { label: 'Kaynak B', url: 'https://example.com/b' }] };
  assert.equal(validateArticle(base).footnotes.length, 1);
  assert.throws(() => validateArticle({ ...base, date: '2026-02-31' }));
  assert.throws(() => validateArticle({ ...base, footnotes: [] }));
  assert.throws(() => validateArticle({ ...base, image: { data: 'data:image/svg+xml;base64,aa==', alt: 'SVG' } }));
  assert.throws(() => validateSettings({ menu: [{ label: 'X', url: 'javascript:alert(1)' }] }));
  assert.throws(() => validateSettings({ colors: { ink: '#123456;display:none' } }));
  assert.equal(validateSettings({ auto: false }).auto, false);
});
