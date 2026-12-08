export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}
function str(value, max, minimum = 0) {
  if (value == null) value = '';
  if (typeof value !== 'string' || value.trim().length < minimum || value.length > max) {
    invalid('Bir metin alanı eksik veya boyut sınırını aşıyor.');
  }
  return value.trim();
}
function list(value, max) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > max) invalid('Liste sınırı aşıldı.');
  return value;
}
function date(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === value;
}
function https(value) {
  try {
    const url = new URL(str(value, 1200, 1));
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {}
  invalid('Bağlantılar geçerli bir HTTPS adresi olmalı.');
}
function image(value) {
  if (!value) return null;
  const alt = str(value.alt, 220, 1);
  const data = str(value.data, 550000, 1);
  const match = data.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) invalid('Görsel JPEG, PNG veya WebP biçiminde ve en çok 400 KB olmalı.');
  let bytes;
  try { bytes = atob(match[2]); } catch { invalid("Görsel verisi geçersiz."); }
  const magic = { jpeg: bytes.startsWith('\xff\xd8\xff'),
    png: bytes.startsWith('\x89PNG\r\n\x1a\n'), webp: bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP' };
  if (bytes.length > 400 * 1024 || !magic[match[1]]) invalid('Görsel biçimi veya boyutu geçersiz.');
  return { data, alt };
}
export function validateArticle(value, draft = false) {
  if (!value || typeof value !== 'object') invalid('Makale içeriği eksik.');
  const dated = str(value.date, 10);
  if ((!draft || dated) && !date(dated)) invalid('Geçerli bir yayın tarihi seçin.');
  const paragraphs = list(value.paragraphs, 100).map(text => str(text, 9000, 1));
  if (!draft && paragraphs.length < 3) invalid('En az üç paragraf ekleyin.');
  const sources = list(value.sources, 25).map(source => ({
    label: str(source.label, 400, 1), url: https(source.url),
  }));
  if (!draft && new Set(sources.map(source => source.url)).size < 2) {
    invalid('En az iki ayrı akademik kaynak ekleyin.');
  }
  const footnotes = list(value.footnotes, 50).map(text => str(text, 1500, 1));
  if (!draft && paragraphs.some(text => [...text.matchAll(/\[(\d+)\]/g)]
    .some(match => Number(match[1]) < 1 || Number(match[1]) > footnotes.length))) {
    invalid('Metindeki dipnot numaralarını kontrol edin.');
  }
  const article = { date: dated, title: str(value.title, 180, draft ? 0 : 1),
    description: str(value.description, 300, draft ? 0 : 1), topic: str(value.topic, 80, draft ? 0 : 1),
    paragraphs, sources, footnotes, image: image(value.image),
    seoTitle: str(value.seoTitle, 160), seoDescription: str(value.seoDescription, 300),
    sitemap: value.sitemap !== false };
  if (!draft) article.updated = [today(), dated].sort().at(-1);
  return article;
}
export function validateSettings(value) {
  if (!value || typeof value !== 'object') invalid('Site ayarları eksik.');
  if (!['', 'system', 'serif', 'sans'].includes(value.font || '')) invalid('Geçersiz yazı tipi.');
  const colors = {};
  for (const name of ['paper', 'ink', 'deep', 'gold']) {
    if (!value.colors?.[name]) continue;
    if (!/^#[0-9a-f]{6}$/i.test(value.colors[name])) invalid('Geçersiz renk.');
    colors[name] = value.colors[name];
  }
  const menu = value.menu == null ? null : list(value.menu, 12).map(entry => ({
    label: str(entry.label, 60, 1),
    url: ['#makaleler', '#notlar', '#kaynaklar', '#hakkinda'].includes(entry.url) ? entry.url : https(entry.url),
  }));
  return {
    auto: value.auto !== false, categories: [...new Set(list(value.categories, 75).map(name => str(name, 80, 1)))],
    headline: str(value.headline, 90), intro: str(value.intro, 900), about: str(value.about, 4000),
    seoTitle: str(value.seoTitle, 160), seoDescription: str(value.seoDescription, 300),
    colors, font: value.font || '', logo: image(value.logo), menu,
  };
}
