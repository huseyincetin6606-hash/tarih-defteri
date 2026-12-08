"""Build the public site from the homepage and dated, source-backed articles."""
import argparse
from base64 import b64decode
import json
import os
import re
from datetime import date, datetime
from html import escape
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://huseyincetin6606-hash.github.io/tarih-defteri/"
AUTHOR = {"@type": "Person", "@id": BASE + "#hakkinda", "name": "Hüseyin Çetin",
          "url": BASE + "#hakkinda"}
SITE = {"@type": "WebSite", "@id": BASE + "#website", "url": BASE,
        "name": "Tarih Defteri", "inLanguage": "tr", "publisher": AUTHOR}


def metadata(title, description, url, kind, schema):
    properties = {
        "description": description,
        "og:title": title,
        "og:description": description,
        "og:url": url,
        "og:type": kind,
        "og:site_name": "Tarih Defteri",
        "og:locale": "tr_TR",
    }
    tags = [f"<title>{escape(title)}</title>", f'<link rel="canonical" href="{url}">']
    for name, value in properties.items():
        attribute = "property" if name.startswith("og:") else "name"
        tags.append(f'<meta {attribute}="{name}" content="{escape(value)}">')
    data = json.dumps({"@context": "https://schema.org", **schema}, ensure_ascii=False)
    tags.append('<script type="application/ld+json">' + data.replace("<", r"\u003c") + "</script>")
    return "\n".join(tags)


def load_articles():
    articles = []
    dates = set()
    titles = set()
    for file in sorted((ROOT / "icerik").glob("*.json")):
        article = json.loads(file.read_text(encoding="utf-8"))
        slug = file.stem
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError(f"Geçersiz makale adresi: {file.name}")
        published = date.fromisoformat(article["date"])
        if article["date"] != published.isoformat() or published in dates:
            raise ValueError(f"Geçersiz veya yinelenen yayın tarihi: {file.name}")
        dates.add(published)
        for field in ("title", "description", "topic"):
            if not isinstance(article[field], str) or not article[field].strip():
                raise ValueError(f"Eksik alan {field}: {file.name}")
        title = article["title"].strip().casefold()
        if title in titles:
            raise ValueError(f"Yinelenen başlık: {file.name}")
        titles.add(title)
        paragraphs = article["paragraphs"]
        if not isinstance(paragraphs, list) or len(paragraphs) < 3 or not all(
            isinstance(paragraph, str) and paragraph.strip() for paragraph in paragraphs
        ):
            raise ValueError(f"Makale için en az üç paragraf gerekli: {file.name}")
        sources = article["sources"]
        if not isinstance(sources, list) or len({source["url"] for source in sources}) < 2:
            raise ValueError(f"En az iki ayrı kaynak gerekli: {file.name}")
        for source in sources:
            url = urlsplit(source["url"])
            if url.scheme != "https" or not url.hostname or not source["label"].strip():
                raise ValueError(f"Geçersiz kaynak: {file.name}")
        article.update(path=f"makaleler/{slug}/", published=published)
        articles.append(article)
    return sorted(articles, key=lambda article: article["published"], reverse=True)


def image_asset(image, directory, name):
    if not image:
        return ""
    data = re.fullmatch(r"data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)", image["data"])
    if not data:
        raise ValueError("Geçersiz görsel biçimi")
    extension, encoded = data.groups()
    filename = f"{name}.{extension}"
    (directory / filename).write_bytes(b64decode(encoded, validate=True))
    return f'<img src="{filename}" alt="{escape(image["alt"])}">'


def menu_links(menu, prefix):
    links = []
    for entry in menu:
        url = entry["url"]
        if url in ("#makaleler", "#notlar", "#kaynaklar", "#hakkinda"):
            url = prefix + url
        elif not url.startswith("https://"):
            continue
        links.append(f'<a href="{escape(url)}">{escape(entry["label"])}</a>')
    return "".join(links)


def article_page(article, styles, image, logo, menu):
    url = BASE + article["path"]
    title = article["title"]
    description = article["description"]
    published = article["date"]
    citations = article["sources"]
    head = metadata(article.get("seoTitle") or title + " | Tarih Defteri",
                    article.get("seoDescription") or description, url, "article", {
        "@type": "Article", "headline": title, "description": description,
        "mainEntityOfPage": url, "datePublished": published, "inLanguage": "tr",
        "author": AUTHOR, "publisher": AUTHOR, "articleSection": article["topic"],
        "citation": [source["url"] for source in citations],
        "isPartOf": {"@id": SITE["@id"]},
    })
    footnotes = article.get("footnotes", [])
    def reference(match):
        index = int(match[1])
        if 1 <= index <= len(footnotes):
            return f'<sup><a href="#dipnot-{index}">[{index}]</a></sup>'
        return match[0]
    paragraphs = "\n".join(
        "<p>" + re.sub(r"\[(\d+)\]", reference, escape(paragraph)) + "</p>"
        for paragraph in article["paragraphs"]
    )
    notes = ""
    if footnotes:
        items = "".join(f'<li id="dipnot-{index}">{escape(note)}</li>'
                        for index, note in enumerate(footnotes, 1))
        notes = f"<h2>Dipnotlar</h2><ol>{items}</ol>"
    bibliography = "\n".join(
        f'<li><a href="{escape(source["url"])}">{escape(source["label"])}</a></li>'
        for source in citations
    )
    branding = logo.replace('src="', 'src="../../', 1) if logo else "<strong>Tarih Defteri</strong>"
    links = menu_links(menu, "../../") if menu is not None else (
        '<a href="../../#makaleler">Makaleler</a><a href="../../#hakkinda">Hakkında</a>'
    )
    return f"""<!doctype html>
<html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
{head}
{styles}
<style>.article-page img{{display:block;max-width:100%;height:auto}}</style>
</head><body>
<header><nav class="wrap" aria-label="Ana menü"><a href="../../">{branding}</a>
<div>{links}</div></nav></header>
<main class="wrap article-page"><article>
<p class="tag">{escape(article["topic"])}</p>
<h1>{escape(title)}</h1>
<p><a href="../../#hakkinda">Hüseyin Çetin</a> · <time datetime="{published}">{published}</time></p>
{image}
{paragraphs}
{notes}
<h2>Kaynakça</h2>
<ol>{bibliography}</ol>
</article></main>
<footer><div class="wrap">Tarih Defteri · Hüseyin Çetin</div></footer>
</body></html>
"""


def site_settings():
    path = ROOT / "site-settings.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def customize_home(template, settings, logo):
    for field, original in {
        "headline": "<h1>Tarih Defteri</h1>",
        "intro": "<p>Hüseyin Çetin’in Türk tarihi, Osmanlı arşivleri ve tarihî kaynaklar üzerine kişisel akademik sitesi.</p>",
    }.items():
        if settings.get(field):
            tag = "h1" if field == "headline" else "p"
            template = template.replace(original, f"<{tag}>{escape(settings[field])}</{tag}>", 1)
    if settings.get("about"):
        template = re.sub(r'(<section id="hakkinda"><div><h2>.*?</h2>)<p>.*?</p>',
                          lambda match: match[1] + f'<p>{escape(settings["about"])}</p>', template, count=1)
    if settings.get("menu") is not None:
        links = menu_links(settings["menu"], "")
        template = re.sub(r'(<nav class="wrap"[^>]+>.*?<div>).*?(</div></nav>)',
                          lambda match: match[1] + links + match[2], template, count=1)
    if logo:
        template = template.replace('<strong>Tarih Defteri</strong>', logo, 1)
    colors = settings.get("colors", {})
    palette = "".join(f"--{name}:{colors[name]};" for name in ("paper", "ink", "deep", "gold")
                      if re.fullmatch(r"#[0-9a-fA-F]{6}", colors.get(name, "")))
    font = {"system": "system-ui,sans-serif", "serif": "Georgia,serif",
            "sans": "Arial,sans-serif"}.get(settings.get("font"))
    extra = f":root{{{palette}}}" if palette else ""
    if font:
        extra += f"body,h1,h2,h3{{font-family:{font}}}"
    if logo:
        extra += "nav img{display:block;max-width:11rem;max-height:3rem;object-fit:contain}"
    return template.replace("</style>", extra + "</style>", 1)


def build(output, today):
    settings = site_settings()
    cutoff = today if settings.get("auto", True) else min(today, date.fromisoformat(settings["pausedAt"]))
    articles = [article for article in load_articles() if article["published"] <= cutoff]
    output.mkdir(parents=True, exist_ok=True)
    template = (ROOT / "index.html").read_text(encoding="utf-8")
    logo = image_asset(settings.get("logo"), output, "logo")
    template = customize_home(template, settings, logo)
    styles = re.search(r"<style>.*?</style>", template, re.S).group()
    head = metadata(
        settings.get("seoTitle") or "Tarih Defteri | Hüseyin Çetin · Türk Tarihi ve Osmanlı Arşivleri",
        settings.get("seoDescription") or "Hüseyin Çetin’in kişisel akademik tarih sitesi. Türk tarihi, Osmanlı arşivleri ve tarihî kaynaklar üzerine kaynakçalı makaleler ve araştırma notları.",
        BASE, "website", {"@graph": [SITE, AUTHOR]},
    )
    token = os.environ.get("GOOGLE_SITE_VERIFICATION", "").strip()
    if token:
        head += f'\n<meta name="google-site-verification" content="{escape(token)}">'
    cards = "\n".join(
        f'<article><span class="tag">{escape(article["topic"])}</span> · '
        f'<time datetime="{article["date"]}">{article["date"]}</time>'
        f'<h3><a href="{article["path"]}">{escape(article["title"])}</a></h3>'
        f'<p>{escape(article["description"])}</p></article>'
        for article in articles
    )
    section = f'<section id="makaleler"><h2>Makaleler</h2><div class="grid">{cards}</div></section>'
    verification = ROOT / "google77bab6150105fbc9.html"
    (output / verification.name).write_bytes(verification.read_bytes())
    (output / "index.html").write_text(
        template.replace("<!-- SEO -->", head).replace("<!-- ARTICLES -->", section), encoding="utf-8"
    )
    sitemap = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    ET.SubElement(ET.SubElement(sitemap, "url"), "loc").text = BASE
    for article in articles:
        page = output / article["path"]
        page.mkdir(parents=True, exist_ok=True)
        image = image_asset(article.get("image"), page, "foto")
        (page / "index.html").write_text(article_page(article, styles, image, logo, settings.get("menu")), encoding="utf-8")
        if article.get("sitemap") is False:
            continue
        entry = ET.SubElement(sitemap, "url")
        ET.SubElement(entry, "loc").text = BASE + article["path"]
        ET.SubElement(entry, "lastmod").text = article.get("updated", article["date"])
    ET.ElementTree(sitemap).write(output / "sitemap.xml", encoding="utf-8", xml_declaration=True)
    (output / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {BASE}sitemap.xml\n")
    print(f"{today}: {len(articles)} makale, {len(sitemap)} sitemap adresi")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, type=Path,
                        help="Yeni veya boş çıktı dizini")
    parser.add_argument("--date", type=date.fromisoformat,
                        default=datetime.now(ZoneInfo("Europe/Istanbul")).date())
    args = parser.parse_args()
    if args.output.exists() and (not args.output.is_dir() or any(args.output.iterdir())):
        parser.error("Çıktı dizini boş olmalı")
    build(args.output, args.date)
