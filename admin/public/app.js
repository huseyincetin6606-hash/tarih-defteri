const live = 'https://huseyincetin6606-hash.github.io/tarih-defteri/';
const $ = selector => document.querySelector(selector);
const articleForm = $('#article');
const siteForm = $('#settings');
const status = $('#status');
let dashboard;
let articleImage;
let opened;
let saving = false;
const field = (form, name) => form.elements.namedItem(name);
const values = text => text.split('\n').map(item => item.trim()).filter(Boolean);
const input = (form, name) => field(form, name).value;
const renderStatus = text => { status.textContent = text; };
const sections = [...document.querySelectorAll('main > section')];

async function api(path, method = 'GET', payload) {
  const options = { method };
  if (method !== 'GET') {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(payload || {});
  }
  const response = await fetch(path, options);
  if (response.status === 401) {
    location.assign('/');
    throw new Error('Oturum süresi doldu.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'İstek tamamlanamadı.');
  return data;
}

function node(tag, text) {
  const value = document.createElement(tag);
  if (text != null) value.textContent = text;
  return value;
}

function link(text, url) {
  const element = node('a', text);
  element.href = url;
  element.target = '_blank';
  element.rel = 'noopener';
  return element;
}

function view(name) {
  sections.forEach(section => { section.hidden = section.id !== name; });
  document.querySelectorAll('nav button').forEach(button => {
    if (button.dataset.view === name) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
}

function selectRows(id, rows, empty, render) {
  $(id).replaceChildren(...(rows.length ? rows.map(entry => {
    const row = node('li');
    row.className = 'row spread';
    render(row, entry);
    return row;
  }) : [node('li', empty)]));
}

function editButton(group, item) {
  const button = node('button', 'Düzenle');
  button.type = 'button';
  button.addEventListener('click', () => action(async () => {
    const data = await api('/api/' + group + '/' + item.slug);
    edit(item.slug, data, group);
  }));
  return button;
}

async function action(task) {
  if (saving) return;
  saving = true;
  renderStatus('');
  try { await task(); } catch (error) { renderStatus(error.message); }
  finally { saving = false; }
}

async function refresh() {
  dashboard = await api('/api/dashboard');
  const { articles, drafts, runs, today, settings } = dashboard;
  const future = articles.filter(item => item.date > today);
  $('#queue').textContent = (settings.auto ? 'Otomatik yayın açık. ' : 'Otomatik yayın duraklatıldı. ') +
    (future.length ? future.length + ' makale sırada.' : 'Yayın kuyruğu tükendi. Bir makale planlayın.');
  const cutoff = settings.auto ? today : settings.pausedAt;
  selectRows('#articles', [...articles].sort((a, b) => a.date.localeCompare(b.date)),
    'Henüz makale yok.', (row, item) => {
      row.append(node('span', item.date + ' · ' + item.title + (item.date > cutoff ? ' · Planlı' : ' · Yayın tarihi geldi')),
        editButton('articles', item));
    });
  selectRows('#drafts', drafts, 'Taslak yok.', (row, item) => {
    row.append(node('span', item.title || item.slug), editButton('drafts', item));
  });
  const labels = { success: 'Başarılı', failure: 'Hata', cancelled: 'İptal edildi',
    skipped: 'Atlandı', in_progress: 'Çalışıyor', queued: 'Sırada' };
  selectRows('#runs', runs || [], 'Yayın kaydı alınamadı.', (row, run) => {
    const date = new Date(run.created_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
    row.append(node('span', date + ' · ' + (labels[run.conclusion || run.status] || 'Durum bilinmiyor')),
      link('Ayrıntılar ↗', run.url));
  });
  $('#categories').replaceChildren(...(settings.categories || []).map(name => {
    const option = node('option');
    option.value = name;
    return option;
  }));
  $('#pages').replaceChildren(...[[live, 'Ana sayfa'], ...articles
    .filter(article => article.date <= cutoff)
    .map(article => [live + 'makaleler/' + article.slug + '/', article.title])].map(([url, title]) => {
    const option = node('option', title);
    option.value = url;
    return option;
  }));
  $('#analytics-status').textContent = dashboard.google && dashboard.analytics
    ? 'Google Analytics verisi alınabilir.' : 'Google Analytics erişimi kurulmadı.';
  $('#analytics').disabled = !(dashboard.google && dashboard.analytics);
  $('#index-status').textContent = dashboard.google ? 'Denetlemek istediğiniz sayfayı seçin.' : 'Search Console API erişimi kurulmadı.';
  $('#inspect button').disabled = !dashboard.google;
}

function edit(slug = '', item = {}, group = '') {
  opened = { slug, group };
  articleImage = item.image || null;
  articleForm.reset();
  field(articleForm, 'slug').readOnly = Boolean(slug);
  const fields = { ...item, slug, date: item.date || dashboard.today,
    paragraphs: item.paragraphs?.join('\n\n'), footnotes: item.footnotes?.join('\n'),
    sources: item.sources?.map(source => source.label + ' | ' + source.url).join('\n'),
    imageAlt: item.image?.alt };
  for (const name of ['slug', 'date', 'title', 'topic', 'description', 'paragraphs', 'footnotes',
    'sources', 'imageAlt', 'seoTitle', 'seoDescription']) {
    field(articleForm, name).value = fields[name] || '';
  }
  field(articleForm, 'sitemap').checked = item.sitemap !== false;
  $('#remove').hidden = !group;
  $('#preview-body').hidden = true;
  view('editor');
}

function lines(form, name, left) {
  return values(input(form, name)).map(line => {
    const split = line.lastIndexOf('|');
    if (split < 0) throw new Error('Bağlantı satırında ad ile adresi | işaretiyle ayırın.');
    return { [left]: line.slice(0, split).trim(), url: line.slice(split + 1).trim() };
  });
}

async function picture(form, name, current) {
  const upper = name[0].toUpperCase() + name.slice(1);
  if (field(form, 'clear' + upper).checked) return null;
  const file = field(form, name).files[0];
  const alt = input(form, name + 'Alt');
  if (!file) return current ? { ...current, alt } : null;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 400 * 1024) {
    throw new Error('JPEG, PNG veya WebP biçiminde en çok 400 KB boyutunda bir görsel seçin.');
  }
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.readAsDataURL(file);
  });
  return { data, alt };
}

async function articleValues() {
  const names = ['title', 'description', 'topic', 'date', 'seoTitle', 'seoDescription'];
  return {
    ...Object.fromEntries(names.map(name => [name, input(articleForm, name)])),
    paragraphs: input(articleForm, 'paragraphs').split(/\n\s*\n/).map(value => value.trim()).filter(Boolean),
    footnotes: values(input(articleForm, 'footnotes')),
    sources: lines(articleForm, 'sources', 'label'),
    image: await picture(articleForm, 'image', articleImage),
    sitemap: field(articleForm, 'sitemap').checked,
  };
}

async function saveArticle(group) {
  if (!articleForm.reportValidity()) return;
  const slug = input(articleForm, 'slug');
  if (group === 'articles' && opened?.group !== 'articles' &&
      dashboard.articles.some(article => article.slug === slug) &&
      !window.confirm('Bu adresteki makale güncellenecek. Devam edilsin mi?')) return;
  const value = await articleValues();
  await api('/api/' + group + '/' + slug, 'PUT', { value, revision: dashboard.revision });
  await refresh();
  view('calendar');
  renderStatus(group === 'articles' ? 'Yayın planı kaydedildi. GitHub Actions yeni sürümü hazırlıyor.' : 'Özel taslak kaydedildi.');
}

function populateSettings() {
  const settings = dashboard.settings;
  siteForm.reset();
  for (const name of ['headline', 'intro', 'about', 'seoTitle', 'seoDescription', 'font']) {
    field(siteForm, name).value = settings[name] || '';
  }
  for (const name of ['paper', 'ink', 'deep', 'gold']) field(siteForm, name).value = settings.colors?.[name] || '';
  field(siteForm, 'auto').checked = settings.auto;
  field(siteForm, 'logoAlt').value = settings.logo?.alt || '';
  field(siteForm, 'categories').value = (settings.categories || []).join('\n');
  field(siteForm, 'customMenu').checked = Array.isArray(settings.menu);
  field(siteForm, 'menu').value = (settings.menu || []).map(item => item.label + ' | ' + item.url).join('\n');
}

document.querySelectorAll('nav button').forEach(button => button.addEventListener('click', () => {
  if (!dashboard) return;
  const name = button.dataset.view;
  if (name === 'editor' && !opened) edit();
  if (name === 'site') populateSettings();
  view(name);
}));
$('#new').addEventListener('click', () => { if (dashboard) edit(); });
articleForm.addEventListener('submit', event => { event.preventDefault(); action(() => saveArticle('articles')); });
$('#draft').addEventListener('click', () => action(() => saveArticle('drafts')));
$('#remove').addEventListener('click', () => action(async () => {
  if (!opened?.group || !window.confirm('Bu makale silinsin mi?')) return;
  await api('/api/' + opened.group + '/' + opened.slug, 'DELETE', { revision: dashboard.revision });
  opened = null;
  await refresh();
  view('calendar');
  renderStatus('Makale silindi.');
}));
$('#preview').addEventListener('click', () => action(async () => {
  const item = await articleValues();
  const panel = $('#preview-body');
  panel.replaceChildren(node('h2', item.title || 'Başlıksız makale'), node('p', item.description));
  if (item.image) {
    const image = node('img');
    image.src = item.image.data;
    image.alt = item.image.alt;
    panel.append(image);
  }
  for (const paragraph of item.paragraphs) panel.append(node('p', paragraph));
  for (const [index, note] of item.footnotes.entries()) panel.append(node('p', (index + 1) + '. ' + note));
  if (item.sources.length) panel.append(node('h3', 'Kaynakça'));
  for (const source of item.sources) panel.append(node('p', source.label + ' · ' + source.url));
  panel.hidden = false;
  panel.scrollIntoView({ block: 'nearest' });
}));
siteForm.addEventListener('submit', event => {
  event.preventDefault();
  action(async () => {
    const names = ['headline', 'intro', 'about', 'seoTitle', 'seoDescription', 'font'];
    const value = {
      ...Object.fromEntries(names.map(name => [name, input(siteForm, name)])),
      colors: Object.fromEntries(['paper', 'ink', 'deep', 'gold'].map(name => [name, input(siteForm, name)])),
      categories: values(input(siteForm, 'categories')),
      logo: await picture(siteForm, 'logo', dashboard.settings.logo),
      auto: field(siteForm, 'auto').checked,
      menu: field(siteForm, 'customMenu').checked ? lines(siteForm, 'menu', 'label') : null,
    };
    await api('/api/settings', 'PUT', { value, revision: dashboard.revision });
    await refresh();
    populateSettings();
    renderStatus('Ayarlar kaydedildi. GitHub Actions yeni sürümü hazırlıyor.');
  });
});
$('#analytics').addEventListener('click', () => action(async () => {
  const result = await api('/api/analytics');
  $('#analytics-status').textContent = result.values
    ? 'Etkin kullanıcı: ' + result.values[0] + ' · Sayfa görüntüleme: ' + result.values[1]
    : 'Google bu dönem için veri döndürmedi.';
}));
$('#inspect').addEventListener('submit', event => {
  event.preventDefault();
  action(async () => {
    const result = await api('/api/index', 'POST', { address: input($('#inspect'), 'address') });
    const verdict = { PASS: 'Dizinde', FAIL: 'Dizine eklenmemiş', NEUTRAL: 'Dizine eklenmemiş' };
    $('#index-status').textContent = (verdict[result.verdict] || 'Durum bilinmiyor') +
      (result.coverage ? ' · ' + result.coverage : '') +
      (result.crawl ? ' · Son tarama: ' + new Date(result.crawl).toLocaleString('tr-TR') : '');
  });
});
$('#logout').addEventListener('click', () => action(async () => { await api('/auth/logout', 'POST'); location.assign('/'); }));
const theme = localStorage.getItem('td-theme');
if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;
$('#theme').addEventListener('click', () => {
  const current = document.documentElement.dataset.theme ||
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('td-theme', next);
});
action(async () => { await refresh(); });
