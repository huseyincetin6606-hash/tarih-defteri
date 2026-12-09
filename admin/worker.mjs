import { validateArticle, validateSettings, slugPattern, today } from './validation.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
function b64(bytes) {
  let data = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    data += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(data);
}
const unb64 = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const url64 = bytes => b64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const from64 = value => unb64(value.replaceAll('-', '+').replaceAll('_', '/'));
const stateCookie = '__Host-td_state';
const sessionCookie = '__Host-td_session';
const live = 'https://huseyincetin6606-hash.github.io/tarih-defteri/';
const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Strict-Transport-Security': 'max-age=31536000',
};
const cookie = (name, value, age) =>
  `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
const json = (value, status = 200, extra = {}) => Response.json(value, {
  status, headers: { ...headers, ...extra },
});
const redirect = (location, cookies = []) => {
  const result = new Response(null, { status: 303, headers: { ...headers, Location: location } });
  cookies.forEach(value => result.headers.append('Set-Cookie', value));
  return result;
};
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function cookies(request) {
  return Object.fromEntries((request.headers.get('cookie') || '').split(/;\s*/)
    .filter(pair => pair.includes('=')).map(pair => {
      const offset = pair.indexOf('=');
      return [pair.slice(0, offset), pair.slice(offset + 1)];
    }));
}

async function sessionKey(env) {
  const key = unb64(env.SESSION_KEY);
  if (key.length !== 32) fail(503, 'Oturum anahtarı yapılandırılmalı.');
  return crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(value, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(env.APP_ORIGIN) },
    await sessionKey(env), encoder.encode(JSON.stringify(value)));
  return url64(new Uint8Array([...iv, ...new Uint8Array(ciphertext)]));
}

async function open(value, env) {
  try {
    const bytes = from64(value);
    const data = await crypto.subtle.decrypt({
      name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: encoder.encode(env.APP_ORIGIN),
    }, await sessionKey(env), bytes.slice(12));
    const session = JSON.parse(decoder.decode(data));
    return session.expires > Date.now() ? session : null;
  } catch {
    return null;
  }
}

async function github(path, token, options = {}) {
  const response = await fetch('https://api.github.com' + path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Tarih-Defteri-Yonetim',
      ...options.headers,
    },
    redirect: 'error',
  });
  if (response.status === 404) return null;
  if (!response.ok) fail(response.status === 401 ? 401 : 502,
    `GitHub isteği başarısız (HTTP ${response.status}).`);
  return response.json();
}

const repo = env => '/repos/' + env.REPOSITORY;
async function file(path, env, token) {
  const result = await github(repo(env) + '/contents/' + path, token);
  return result ? JSON.parse(decoder.decode(unb64(result.content.replace(/\s/g, '')))) : null;
}
async function head(env, token) {
  const ref = await github(repo(env) + '/git/ref/heads/main', token);
  if (!ref) fail(502, 'GitHub ana dalı bulunamadı.');
  return ref.object.sha;
}
async function commit(path, value, expected, env, token) {
  const response = await github('/graphql', token, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid url } } }',
      variables: { input: {
        branch: { repositoryNameWithOwner: env.REPOSITORY, branchName: 'main' },
        expectedHeadOid: expected,
        message: { headline: value ? 'Yönetim paneli: ' + path : 'Yönetim paneli: sil ' + path },
        fileChanges: value
          ? { additions: [{ path, contents: b64(encoder.encode(JSON.stringify(value, null, 2) + '\n')) }] }
          : { deletions: [{ path }] },
      } },
    }),
  });
  if (!response?.data?.createCommitOnBranch?.commit) {
    if (await head(env, token) !== expected) fail(409, 'Depo değişti. Sayfayı yenileyip tekrar deneyin.');
    fail(502, 'GitHub değişikliği kaydetmedi. Depo yazma iznini kontrol edin.');
  }
  return response.data.createCommitOnBranch.commit;
}

async function summaries(revision, env, token) {
  const entries = await github(repo(env) + '/contents/icerik?ref=' + revision, token);
  const files = (entries || []).filter(entry => entry.type === 'file' &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*\.json$/.test(entry.name));
  const [owner, name] = env.REPOSITORY.split('/');
  const articles = [];
  for (let offset = 0; offset < files.length; offset += 20) {
    const chunk = files.slice(offset, offset + 20);
    const selection = chunk.map((entry, index) =>
      'file' + index + ':object(expression:' + JSON.stringify(revision + ':' + entry.path) +
      ') { ... on Blob { text } }').join(' ');
    const result = await github('/graphql', token, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'query($owner:String!,$name:String!){repository(owner:$owner,name:$name){' + selection + '}}',
        variables: { owner, name },
      }),
    });
    if (result?.errors || !result?.data?.repository) fail(502, 'Makale listesi alınamadı.');
    chunk.forEach((entry, index) => {
      const article = JSON.parse(result.data.repository['file' + index].text);
      const { title, date, topic } = article;
      articles.push({ title, date, topic, slug: entry.name.slice(0, -5) });
    });
  }
  return articles;
}

const defaultSettings = { auto: true, categories: ['Göktürkler', 'Selçuklular', 'Osmanlı Arşivleri'] };
const googleScope = 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly';
let googleToken;
async function getGoogleToken(env) {
  if (googleToken?.expires > Date.now()) return googleToken.token;
  const credentials = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const encode = value => url64(encoder.encode(JSON.stringify(value)));
  const body = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({
    iss: credentials.client_email, scope: googleScope, aud: 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600,
  });
  const key = await crypto.subtle.importKey('pkcs8', unb64(credentials.private_key
    .replace(/-----[^-]+-----|\s/g, '')), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(body));
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: body + '.' + url64(new Uint8Array(signature)) }) });
  if (!response.ok) fail(502, 'Google erişim belirteci alınamadı.');
  const value = await response.json();
  googleToken = { token: value.access_token, expires: Date.now() + (value.expires_in - 60) * 1000 };
  return googleToken.token;
}

async function google(url, payload, env) {
  const response = await fetch(url, { method: 'POST', headers: {
    Authorization: 'Bearer ' + await getGoogleToken(env), 'Content-Type': 'application/json',
  }, body: JSON.stringify(payload), redirect: 'error' });
  if (!response.ok) fail(502, `Google verisi alınamadı (HTTP ${response.status}).`);
  return response.json();
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (path === '/app.css' && method === 'GET') return asset(request, env);
  if (!env.APP_ORIGIN || url.origin !== env.APP_ORIGIN || !env.GITHUB_CLIENT_ID ||
      !env.GITHUB_CLIENT_SECRET || !env.SESSION_KEY || !env.DRAFTS) {
    return login('Panel kurulumu bekleniyor.', 503);
  }
  const jar = cookies(request);
  if (path === '/auth/login' && method === 'GET') {
    const verifier = url64(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = url64(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))));
    const state = url64(crypto.getRandomValues(new Uint8Array(32)));
    const proof = await seal({ verifier, state, expires: Date.now() + 600000 }, env);
    const params = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID,
      redirect_uri: env.APP_ORIGIN + '/auth/callback', state,
      code_challenge: challenge, code_challenge_method: 'S256' });
    return redirect('https://github.com/login/oauth/authorize?' + params, [cookie(stateCookie, proof, 600)]);
  }
  if (path === '/auth/callback' && method === 'GET') {
    const proof = await open(jar[stateCookie], env);
    if (!proof || proof.state !== url.searchParams.get('state') || !url.searchParams.get('code')) {
      return login('Giriş isteği geçersiz veya süresi doldu.', 403);
    }
    let response;
    try {
      response = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'User-Agent': 'Tarih-Defteri-Yonetim' },
        redirect: 'error',
        body: new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET, redirect_uri: env.APP_ORIGIN + '/auth/callback',
          code: url.searchParams.get('code'), code_verifier: proof.verifier }),
      });
    } catch {
      return login('GitHub oturum hizmetine ulaşılamadı. Tekrar giriş yapmayı deneyin.', 502);
    }

    let authorization;
    try {
      authorization = await response.json();
    } catch {
      return login('GitHub oturum hizmeti beklenmeyen bir yanıt verdi.', 502);
    }
    const { access_token: token, expires_in: expiresIn, error } = authorization ?? {};
    if (error === 'incorrect_client_credentials') {
      return login('GitHub uygulama kimliği veya gizli anahtarı geçersiz.', 502);
    }
    if (!response.ok || !token) return login('GitHub oturumu açılamadı. Tekrar giriş yapmayı deneyin.', 403);

    let user;
    try {
      user = await github('/user', token);
    } catch {
      return login('GitHub kullanıcı kimliği doğrulanamadı. Tekrar giriş yapmayı deneyin.', 502);
    }
    if (String(user?.id) !== env.OWNER_ID) return login('Bu hesabın yönetim erişimi yok.', 403);
    const lifetime = Math.min(3600, Number(expiresIn) || 3600);
    const session = await seal({ token, id: String(user.id), expires: Date.now() + lifetime * 1000 }, env);
    return redirect('/', [cookie(stateCookie, '', 0), cookie(sessionCookie, session, lifetime)]);
  }
  const session = await open(jar[sessionCookie], env);
  if (!session || session.id !== env.OWNER_ID) {
    return path === '/' && method === 'GET' ? login() : json({ error: 'Giriş gerekli.' }, 401);
  }
  if (['POST', 'PUT', 'DELETE'].includes(method) &&
      (request.headers.get('origin') !== env.APP_ORIGIN ||
      !request.headers.get('content-type')?.startsWith('application/json'))) fail(403, 'İstek reddedildi.');
  if (path === '/auth/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(sessionCookie, '', 0) });
  }
  if ((path === '/' || path === '/app.js') && method === 'GET') return asset(request, env);
  const { token } = session;
  if (path === '/api/dashboard' && method === 'GET') {
    const revision = await head(env, token);
    const [articles, settings, runs, drafts] = await Promise.all([
      summaries(revision, env, token),
      file('site-settings.json?ref=' + revision, env, token),
      github(repo(env) + '/actions/workflows/pages.yml/runs?branch=main&per_page=15', token),
      env.DRAFTS.list({ prefix: 'draft:', limit: 1000 }),
    ]);
    return json({ today: today(), revision, articles, settings: settings || defaultSettings,
      drafts: drafts.keys.map(entry => ({ slug: entry.name.slice(6), title: entry.metadata?.title })),
      runs: runs?.workflow_runs?.map(({ html_url, conclusion, status, created_at, event }) =>
        ({ url: html_url, conclusion, status, created_at, event })),
      google: Boolean(env.GOOGLE_SERVICE_ACCOUNT), analytics: Boolean(env.GA4_PROPERTY_ID) });
  }
  const item = path.match(/^\/api\/(articles|drafts)\/([a-z0-9-]+)$/);
  if (item && item[2].length <= 80 && slugPattern.test(item[2])) {
    const [, group, slug] = item;
    const draft = group === 'drafts';
    const key = 'draft:' + slug;
    const filename = 'icerik/' + slug + '.json';
    if (method === 'GET') {
      const value = draft ? await env.DRAFTS.get(key, 'json') : await file(filename, env, token);
      if (!value) fail(404, 'Makale bulunamadı.');
      return json(value);
    }
    if (method === 'PUT' || method === 'DELETE') {
      const payload = await readBody(request);
      if (draft) {
        if (method === 'DELETE') await env.DRAFTS.delete(key);
        else {
          const value = validateArticle(payload.value, true);
          await env.DRAFTS.put(key, JSON.stringify(value), { metadata: { title: value.title || slug } });
        }
        return json({ ok: true });
      }
      const revision = await checkRevision(payload, env, token);
      const value = method === 'DELETE' ? null : validateArticle(payload.value);
      if (value) {
        const articles = await summaries(revision, env, token);
        if (articles.some(article => article.slug !== slug && (article.date === value.date ||
            article.title.trim().toLowerCase() === value.title.toLowerCase()))) {
          fail(409, 'Bu tarih veya makale başlığı kullanılıyor.');
        }
      }
      return json(await commit(filename, value, revision, env, token));
    }
  }
  if (path === '/api/settings' && method === 'PUT') {
    const payload = await readBody(request);
    const revision = await checkRevision(payload, env, token);
    const previous = await file('site-settings.json?ref=' + revision, env, token);
    const settings = validateSettings(payload.value);
    if (!settings.auto) settings.pausedAt = previous?.auto === false ? previous.pausedAt : today();
    return json(await commit('site-settings.json', settings, revision, env, token));
  }
  if (path === '/api/analytics' && method === 'GET') {
    if (!env.GOOGLE_SERVICE_ACCOUNT || !/^\d+$/.test(env.GA4_PROPERTY_ID || '')) {
      fail(503, 'Google Analytics erişimi yapılandırılmadı.');
    }
    const result = await google('https://analyticsdata.googleapis.com/v1beta/properties/' +
      env.GA4_PROPERTY_ID + ':runReport', {
      dateRanges: [{ startDate: '28daysAgo', endDate: 'yesterday' }],
      metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
      dimensionFilter: { andGroup: { expressions: [
        { filter: { fieldName: 'hostName', stringFilter: { matchType: 'EXACT', value: new URL(live).hostname } } },
        { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: new URL(live).pathname } } },
      ] } },
    }, env);
    return json({ values: result.rows?.[0]?.metricValues?.map(entry => entry.value) || null });
  }
  if (path === '/api/index' && method === 'POST') {
    if (!env.GOOGLE_SERVICE_ACCOUNT) fail(503, 'Search Console erişimi yapılandırılmadı.');
    const { address } = await readBody(request);
    if (typeof address !== 'string' || !address.startsWith(live) ||
        (address !== live && !/^makaleler\/[a-z0-9-]+\/$/.test(address.slice(live.length)))) {
      fail(400, 'Yalnızca bu sitenin sayfaları incelenebilir.');
    }
    const result = await google('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
      { inspectionUrl: address, siteUrl: live, languageCode: 'tr' }, env);
    const index = result.inspectionResult?.indexStatusResult;
    return json({ coverage: index?.coverageState, crawl: index?.lastCrawlTime,
      verdict: index?.verdict, link: result.inspectionResult?.inspectionResultLink });
  }
  return json({ error: 'Sayfa bulunamadı.' }, 404);
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) fail(400, 'İstek içeriği eksik.');
  const chunks = [];
  let size = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    size += result.value.length;
    if (size > 900000) { await reader.cancel(); fail(413, 'İstek boyutu sınırı aşıldı.'); }
    chunks.push(result.value);
  }
  try {
    return await new Response(new Blob(chunks)).json();
  } catch {
    fail(400, 'Geçersiz JSON.');
  }
}

async function checkRevision(payload, env, token) {
  const rev = await head(env, token);
  if (rev !== payload.revision) fail(409, 'Depo değişti. Sayfayı yenileyip tekrar deneyin.');
  return rev;
}

async function asset(request, env) {
  const result = await env.ASSETS.fetch(request);
  const output = new Response(result.body, result);
  Object.entries(headers).forEach(([name, value]) => output.headers.set(name, value));
  return output;
}

function login(message = '', status = 200) {
  const safe = message.replace(/[<>&"']/g, '');
  return new Response(`<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Tarih Defteri · Yönetim</title>
<link rel="stylesheet" href="/app.css"></head><body class="login"><main class="panel">
<p class="brand">Tarih Defteri</p><h1>Yönetici girişi</h1>
<p>Yönetim paneli yalnızca yetkili GitHub hesabıyla açılır.</p>
${safe ? `<p role="status">${safe}</p>` : ''}
${status !== 503 ? '<a class="button" href="/auth/login">GitHub ile giriş yap</a>' : ''}
</main></body></html>`, { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
}

export default { async fetch(request, env) {
  try {
    return await handle(request, env);
  } catch (error) {
    return json({ error: error.status ? error.message : 'İşlem tamamlanamadı. Yapılandırmayı kontrol edin.' }, error.status || 500);
  }
} };
