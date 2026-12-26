#!/usr/bin/env python3
"""Convert local MCAT EPUBs into chapter PDFs LearnHarness can read."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BOOKS_DIR = ROOT / "books"
BUILD_DIR = ROOT / ".build" / "epub"
CHROME = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
CHROME_PROFILE = Path("/tmp/mcat-chrome-pdf")

BOOKS = [
    {
        "slug": "biology",
        "title": "MCAT Biology Review 2026-2027",
        "section": "Biological and Biochemical Foundations of Living Systems",
        "match": "Biology Review",
    },
    {
        "slug": "biochemistry",
        "title": "MCAT Biochemistry Review 2026-2027",
        "section": "Biological and Biochemical Foundations of Living Systems",
        "match": "Biochemistry Review",
    },
    {
        "slug": "general-chemistry",
        "title": "MCAT General Chemistry Review 2026-2027",
        "section": "Chemical and Physical Foundations of Biological Systems",
        "match": "General Chemistry Review",
    },
    {
        "slug": "organic-chemistry",
        "title": "MCAT Organic Chemistry Review 2026-2027",
        "section": "Chemical and Physical Foundations of Biological Systems",
        "match": "Organic Chemistry Review",
    },
    {
        "slug": "physics-and-math",
        "title": "MCAT Physics and Math Review 2026-2027",
        "section": "Chemical and Physical Foundations of Biological Systems",
        "match": "Physics and Math Review",
    },
    {
        "slug": "behavioral-sciences",
        "title": "MCAT Behavioral Sciences Review 2026-2027",
        "section": "Psychological, Social, and Biological Foundations of Behavior",
        "match": "Behavioral Sciences Review",
    },
    {
        "slug": "cars",
        "title": "MCAT Critical Analysis and Reasoning Skills Review 2026-2027",
        "section": "Critical Analysis and Reasoning Skills",
        "match": "Critical Analysis and Reasoning Skills Review",
    },
]


def local(tag: str) -> str:
    return tag.split("}")[-1] if "}" in tag else tag


def find_epub(match: str) -> Path:
    hits = [p for p in ROOT.glob("*.epub") if match in p.name]
    if len(hits) != 1:
        raise SystemExit(f"Expected one EPUB matching {match!r}, found {hits}")
    return hits[0]


def parse_ncx(ncx_path: Path) -> list[dict]:
    root = ET.parse(ncx_path).getroot()
    items: list[dict] = []

    def walk(el: ET.Element, depth: int) -> None:
        for child in el:
            if local(child.tag) != "navPoint":
                walk(child, depth)
                continue
            label = ""
            src = ""
            for c in child:
                if local(c.tag) == "navLabel":
                    for t in c:
                        if local(t.tag) == "text" and t.text:
                            label = t.text.strip()
                if local(c.tag) == "content":
                    src = c.attrib.get("src", "")
            items.append({"depth": depth, "title": label, "src": src})
            walk(child, depth + 1)

    for el in root.iter():
        if local(el.tag) == "navMap":
            walk(el, 0)
            break
    return items


def parse_spine(opf_path: Path) -> list[str]:
    root = ET.parse(opf_path).getroot()
    manifest = {}
    for el in root.iter():
        if local(el.tag) == "item":
            manifest[el.attrib["id"]] = el.attrib.get("href", "")
    spine = []
    for el in root.iter():
        if local(el.tag) == "itemref":
            href = manifest.get(el.attrib["idref"])
            if href:
                spine.append(href.split("#", 1)[0])
    return spine


def body_inner(text: str) -> str:
    match = re.search(r"<body[^>]*>([\s\S]*)</body>", text, re.I)
    return match.group(1) if match else text


def slugify(title: str) -> str:
    text = title.lower()
    text = text.replace("—", "-").replace("–", "-")
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text[:80] or "untitled"


def chapter_groups(spine: list[str]) -> list[tuple[str, list[str]]]:
    groups: list[tuple[str, list[str]]] = []
    current_key = None
    current_files: list[str] = []

    def flush() -> None:
        nonlocal current_key, current_files
        if current_key and current_files:
            groups.append((current_key, current_files))
        current_key = None
        current_files = []

    for href in spine:
        name = Path(href).name.lower()
        chapter = re.match(r"chapter(\d+)", name)
        if chapter:
            key = f"chapter{int(chapter.group(1)):02d}"
            if current_key != key:
                flush()
                current_key = key
            current_files.append(href)
            continue
        if name in {"bm01.xhtml", "glossary.xhtml"}:
            flush()
            groups.append(("glossary", [href]))
            continue
        flush()
    flush()
    return groups


def titles_for_groups(toc: list[dict], groups: list[tuple[str, list[str]]]) -> dict[str, str]:
    titles: dict[str, str] = {}
    chapter_titles = [
        item["title"]
        for item in toc
        if item["depth"] == 0 and re.search(r"chapter\s+\d+", item["title"], re.I)
    ]
    glossary_titles = [
        item["title"]
        for item in toc
        if item["depth"] == 0 and re.search(r"glossary", item["title"], re.I)
    ]
    chapter_i = 0
    for key, _files in groups:
        if key.startswith("chapter"):
            titles[key] = chapter_titles[chapter_i] if chapter_i < len(chapter_titles) else key
            chapter_i += 1
        elif key == "glossary":
            titles[key] = glossary_titles[0] if glossary_titles else "Glossary"
    return titles


def sections_for_chapter(toc: list[dict], chapter_title: str) -> list[str]:
    sections: list[str] = []
    capture = False
    for item in toc:
        if item["depth"] == 0:
            capture = item["title"] == chapter_title
            continue
        if capture and item["depth"] == 1:
            sections.append(item["title"])
    return sections


def write_combined_html(oebps: Path, files: list[str], title: str, dest: Path) -> None:
    bodies = []
    for href in files:
        path = oebps / href
        bodies.append(body_inner(path.read_text(encoding="utf-8")))
    html = f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>{title}</title>
<link href="styles/custom.css" rel="stylesheet" type="text/css"/>
<style>
  @page {{ size: letter; margin: 0.6in; }}
  img {{ max-width: 100%; height: auto; }}
</style>
</head>
<body>
{''.join(bodies)}
</body>
</html>
"""
    dest.write_text(html, encoding="utf-8")


def chrome_print(html_path: Path, pdf_path: Path) -> None:
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        str(CHROME),
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        f"--user-data-dir={CHROME_PROFILE}",
        "--no-pdf-header-footer",
        f"--print-to-pdf={pdf_path}",
        html_path.resolve().as_uri(),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def pdf_info(pdf_path: Path) -> dict:
    out = subprocess.check_output(["pdfinfo", str(pdf_path)], text=True)
    pages = 0
    for line in out.splitlines():
        if line.startswith("Pages:"):
            pages = int(line.split(":", 1)[1].strip())
    text = subprocess.check_output(["pdftotext", str(pdf_path), "-"], text=True, errors="replace")
    return {
        "pages": pages,
        "bytes": pdf_path.stat().st_size,
        "text_chars": len(text),
    }


def convert_book(book: dict) -> dict:
    epub = find_epub(book["match"])
    extract_dir = BUILD_DIR / book["slug"]
    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    extract_dir.mkdir(parents=True)
    with zipfile.ZipFile(epub) as zf:
        zf.extractall(extract_dir)

    oebps = extract_dir / "OEBPS"
    toc = parse_ncx(next(oebps.glob("*.ncx")))
    spine = parse_spine(oebps / "content.opf")
    groups = chapter_groups(spine)
    titles = titles_for_groups(toc, groups)

    out_dir = BOOKS_DIR / book["slug"]
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)

    chapters = []
    for key, files in groups:
        title = titles.get(key, key)
        number = None
        if key.startswith("chapter"):
            number = int(key.replace("chapter", ""))
            filename = f"{number:02d}-{slugify(title)}.pdf"
        else:
            filename = f"{slugify(title)}.pdf"
        html_path = oebps / f"{key}-combined.html"
        pdf_path = out_dir / filename
        write_combined_html(oebps, files, title, html_path)
        print(f"  printing {book['slug']}/{filename}", flush=True)
        chrome_print(html_path, pdf_path)
        info = pdf_info(pdf_path)
        if info["bytes"] > 25 * 1024 * 1024:
            raise SystemExit(f"{pdf_path} exceeds LearnHarness 25 MiB import limit")
        if info["text_chars"] < 500:
            raise SystemExit(f"{pdf_path} has too little extractable text")
        chapters.append(
            {
                "key": key,
                "number": number,
                "title": title,
                "sections": sections_for_chapter(toc, title) if number else [],
                "pdf": str(pdf_path.relative_to(ROOT)),
                "pages": info["pages"],
                "bytes": info["bytes"],
                "text_chars": info["text_chars"],
            }
        )
        print(
            f"    {info['pages']} pages, {info['bytes'] / 1024 / 1024:.1f} MiB, {info['text_chars']} chars",
            flush=True,
        )

    shutil.rmtree(extract_dir)
    return {
        "slug": book["slug"],
        "title": book["title"],
        "section": book["section"],
        "source_epub": epub.name,
        "chapters": chapters,
    }


def main() -> None:
    if not CHROME.exists():
        raise SystemExit("Google Chrome is required for PDF conversion")
    BOOKS_DIR.mkdir(exist_ok=True)
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    catalog = []
    for book in BOOKS:
        print(f"Converting {book['title']}", flush=True)
        catalog.append(convert_book(book))
    catalog_path = BOOKS_DIR / "catalog.json"
    catalog_path.write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {catalog_path}")


if __name__ == "__main__":
    main()
