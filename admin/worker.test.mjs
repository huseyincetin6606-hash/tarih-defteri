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
  let tokenResponse = () => Response.json({ access_token: 'mock-oauth-token', expires_in: 3600 });
  mock.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://github.com/login/oauth/access_token') {
      assert.equal(options.body.get('code'), 'demo');
      assert.ok(options.body.get('code_verifier'));
      return tokenResponse();
    }
    if (url === 'https://api.github.com/user') return Response.json({ id: account });
    if (url === 'https://api.github.com/repos/owner/site/git/ref/heads/main') {
      return Response.json({ object: { sha: 'fresh' } });
    }
    throw new Error('Unexpected request');
  });
  const state = target.searchParams.get('state');
  const successfulTokenResponse = tokenResponse;
  tokenResponse = () => new Response('<html>upstream gateway details</html>', { status: 502 });
  const unavailable = await worker.fetch(callback(state), env);
  assert.equal(unavailable.status, 502);
  assert.match(unavailable.headers.get('content-type'), /text\/html/);
  assert.doesNotMatch(await unavailable.text(), /upstream gateway details/);
  tokenResponse = successfulTokenResponse;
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

test('Yetkili hesap görselli taslak ve makale ekleyebilir, düzenleyebilir ve silebilir', async mock => {
  const drafts = new Map();
  const articles = new Map();
  let revision = 0;
  const deployment = { ...env, DRAFTS: {
    async get(key) { return drafts.get(key)?.value; },
    async put(key, value, { metadata }) { drafts.set(key, { value: JSON.parse(value), metadata }); },
    async delete(key) { drafts.delete(key); },
    async list() {
      return { keys: Array.from(drafts, ([name, { metadata }]) => ({ name, metadata })) };
    },
  } };
  mock.mock.method(globalThis, 'fetch', async (address, options) => {
    const url = new URL(address);
    if (url.hostname === 'github.com') return Response.json({ access_token: 'test-token' });
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    if (url.pathname === '/user') return Response.json({ id: Number(env.OWNER_ID) });
    const path = url.pathname.replace(/^\/repos\/owner\/site/, '');
    if (path === '/git/ref/heads/main') return Response.json({ object: { sha: String(revision) } });
    if (path === '/contents/icerik') {
      return Response.json(Array.from(articles.keys(), path => ({
        path, name: path.split('/').at(-1), type: 'file',
      })));
    }
    if (path.startsWith('/contents/icerik/')) {
      const value = articles.get(path.slice('/contents/'.length));
      if (value) return Response.json({ content: Buffer.from(JSON.stringify(value)).toString('base64') });
    }
    if (path === '/actions/workflows/pages.yml/runs') return Response.json({ workflow_runs: [] });
    if (path === '/graphql') {
      const { query, variables } = JSON.parse(options.body);
      if (query.startsWith('query')) {
        return Response.json({ data: { repository: Object.fromEntries(Array.from(articles.values(),
          (value, i) => ['file' + i, { text: JSON.stringify(value) }])) } });
      }
      const { branch, expectedHeadOid, fileChanges } = variables.input;
      assert.deepEqual(branch, { repositoryNameWithOwner: env.REPOSITORY, branchName: 'main' });
      assert.equal(expectedHeadOid, String(revision));
      for (const { path, contents } of fileChanges.additions || []) {
        articles.set(path, JSON.parse(Buffer.from(contents, 'base64').toString('utf8')));
      }
      for (const { path } of fileChanges.deletions || []) articles.delete(path);
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: String(++revision) } } } });
    }
    return new Response(null, { status: 404 });
  });

  const login = await worker.fetch(request('/auth/login'), deployment);
  const state = new URL(login.headers.get('location')).searchParams.get('state');
  const callback = await worker.fetch(request('/auth/callback?code=test&state=' + state, {
    headers: { Cookie: login.headers.getSetCookie()[0].split(';')[0] },
  }), deployment);
  assert.equal(callback.status, 303);
  const headers = { Cookie: callback.headers.getSetCookie()[1].split(';')[0],
    Origin: origin, 'Content-Type': 'application/json' };
  const api = (path, method = 'GET', body) => worker.fetch(request('/api/' + path, {
    headers, method, body: body === undefined ? undefined : JSON.stringify(body),
  }), deployment);

  const value = { title: 'Arşiv Makalesi', description: 'Makale özeti', topic: 'Tarih', date: '2026-12-31',
    paragraphs: ['İlk paragraf.', 'İkinci paragraf.', 'Üçüncü paragraf.'],
    sources: [{ label: 'Kaynak A', url: 'https://example.com/a' },
      { label: 'Kaynak B', url: 'https://example.com/b' }],
    image: { alt: 'Deneme fotoğrafı', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jz4sAAAAASUVORK5CYII=' } };
  assert.equal((await api('drafts/deneme', 'PUT', { value })).status, 200);
  assert.deepEqual((await (await api('drafts/deneme')).json()).image, value.image);
  const updated = { ...value, title: 'Düzenlenmiş Arşiv Makalesi' };
  assert.equal((await api('drafts/deneme', 'PUT', { value: updated })).status, 200);
  assert.equal((await (await api('dashboard')).json()).drafts[0].title, updated.title);
  assert.equal(articles.size, 0);
  assert.equal((await api('articles/deneme', 'PUT', { value: updated, revision: '0' })).status, 200);
  assert.equal((await api('articles/kopya', 'PUT', { value: updated, revision: '1' })).status, 409);
  assert.equal((await api('articles/deneme', 'PUT', { value, revision: '1' })).status, 200);
  assert.equal((await (await api('articles/deneme')).json()).title, value.title);
  assert.equal((await api('articles/deneme', 'DELETE', { revision: '2' })).status, 200);
  assert.equal((await api('articles/deneme')).status, 404);
  assert.equal((await api('drafts/deneme', 'DELETE', {})).status, 200);
  assert.equal((await api('drafts/deneme')).status, 404);
});
