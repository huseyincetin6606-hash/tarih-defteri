"""Build the public site from the homepage and dated, source-backed articles."""
import argparse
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


def article_page(article, styles):
    url = BASE + article["path"]
    title = article["title"]
    description = article["description"]
    published = article["date"]
    citations = article["sources"]
    head = metadata(title + " | Tarih Defteri", description, url, "article", {
        "@type": "Article", "headline": title, "description": description,
        "mainEntityOfPage": url, "datePublished": published, "inLanguage": "tr",
        "author": AUTHOR, "publisher": AUTHOR, "articleSection": article["topic"],
        "citation": [source["url"] for source in citations],
        "isPartOf": {"@id": SITE["@id"]},
    })
    paragraphs = "\n".join(f"<p>{escape(paragraph)}</p>" for paragraph in article["paragraphs"])
    bibliography = "\n".join(
        f'<li><a href="{escape(source["url"])}">{escape(source["label"])}</a></li>'
        for source in citations
    )
    return f"""<!doctype html>
<html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
{head}
{styles}
</head><body>
<header><nav class="wrap" aria-label="Ana menü"><a href="../../"><strong>Tarih Defteri</strong></a>
<div><a href="../../#makaleler">Makaleler</a><a href="../../#hakkinda">Hakkında</a></div></nav></header>
<main class="wrap article-page"><article>
<p class="tag">{escape(article["topic"])}</p>
<h1>{escape(title)}</h1>
<p><a href="../../#hakkinda">Hüseyin Çetin</a> · <time datetime="{published}">{published}</time></p>
{paragraphs}
<h2>Kaynakça</h2>
<ol>{bibliography}</ol>
</article></main>
<footer><div class="wrap">Tarih Defteri · Hüseyin Çetin</div></footer>
</body></html>
"""


def build(output, today):
    articles = [article for article in load_articles() if article["published"] <= today]
    template = (ROOT / "index.html").read_text(encoding="utf-8")
    styles = re.search(r"<style>.*?</style>", template, re.S).group()
    head = metadata(
        "Tarih Defteri | Hüseyin Çetin · Türk Tarihi ve Osmanlı Arşivleri",
        "Hüseyin Çetin’in kişisel akademik tarih sitesi. Türk tarihi, Osmanlı arşivleri ve tarihî kaynaklar üzerine kaynakçalı makaleler ve araştırma notları.",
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
    output.mkdir(parents=True, exist_ok=True)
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
        (page / "index.html").write_text(article_page(article, styles), encoding="utf-8")
        entry = ET.SubElement(sitemap, "url")
        ET.SubElement(entry, "loc").text = BASE + article["path"]
        ET.SubElement(entry, "lastmod").text = article.get("updated", article["date"])
    ET.ElementTree(sitemap).write(output / "sitemap.xml", encoding="utf-8", xml_declaration=True)
    (output / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {BASE}sitemap.xml\n")
    print(f"{today}: {len(articles)} makale, {len(articles) + 1} sitemap adresi")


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
