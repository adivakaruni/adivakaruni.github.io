"""Pull a key figure and a main table out of each paper's PDF for the home page.

For every paper in _data/papers.yml that has a PDF on this site, the script finds the
numbered figures and tables, picks the ones the paper leans on most, crops them from
the PDF, saves them as images in images/papers/, and records them in
_data/paper_media.yml, which the home page reads. It runs on GitHub after every push
that touches files/ or _data/papers.yml (.github/workflows/paper-media.yml), and can
be run by hand:  python scripts/paper_media.py

Which PDF: the paper's `pdf:` field if it has one, otherwise the first of its links
that points to a PDF in files/ on this site.

Which figure and table: by default, the table cited most often in the text (tables
of descriptive statistics, variables or samples are skipped) and the figure with the
highest score from citations, words shared with the abstract and whether its caption
describes a result. To choose yourself, add `key_figure: 5` or `key_table: 3` to the
paper in _data/papers.yml, or `key_figure: none` to show no figure. A hand-made
`figure:` entry in papers.yml takes precedence over the extracted figure.
"""
import hashlib
import io
import os
import re
import sys
from collections import Counter

import pymupdf as fitz
import yaml
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PAPERS = os.path.join(ROOT, "_data", "papers.yml")
OUT_DATA = os.path.join(ROOT, "_data", "paper_media.yml")
OUT_DIR = os.path.join(ROOT, "images", "papers")
SITE_HOSTS = ("adivakaruni.github.io",)
VERSION = 5  # bump to regenerate every image after changing the method

CAPTION = re.compile(r"^(Figure|FIGURE|Fig\.|Table|TABLE)\s+(\d+)\s*(?:[:.—–]|-\s|$)")
MENTION = re.compile(r"\b(Figure|Fig\.|Table)s?\s+(\d+)\b")
NOTES = re.compile(r"^(Notes?|Sources?)\s*[:.]", re.I)
DESCRIPTIVE_TABLE = re.compile(
    r"\b(descriptive|summary statistics|variables?|definitions?|sample (selection|construction|composition)|"
    r"data sources?|used (for|in) (our|the|this) (study|analysis|sample)|list of|correlations?|characteristics)\b", re.I)
RESULT_WORDS = re.compile(
    r"\b(returns?|effects?|impact|estimates?|coefficients?|around|before and after|dynamic|event|responses?|"
    r"pricing|reactions?|treatment)\b", re.I)
DESCRIPTIVE_FIG = re.compile(
    r"\b(distribution|construction|similarit\w*|examples?|illustrat\w*|maps?|geographic|timeline|"
    r"heterogeneity|descriptive|summary|schematic|overview|anchors?|across)\b", re.I)
STOP = set("the and for with from that this their our into over under across among between about after before "
           "around within without each which when where what while have has were been being these those than "
           "they them its such also more most less very".split())


def slugify(text):
    """Same rule as Jekyll's `slugify` filter (default mode)."""
    return re.sub(r"[\W_]+", "-", text).strip("-").lower()


def words(text):
    return {w[:5] for w in re.findall(r"[a-z]{4,}", text.lower()) if w not in STOP}


def find_pdf(paper):
    cands = []
    if paper.get("pdf"):
        cands.append(paper["pdf"])
    cands += [l.get("url", "") for l in paper.get("links", []) or []]
    for url in cands:
        path = url
        for host in SITE_HOSTS:
            path = re.sub(r"^https?://" + re.escape(host), "", path)
        if path.startswith("/") and path.lower().endswith(".pdf"):
            local = os.path.join(ROOT, path.lstrip("/"))
            if os.path.exists(local):
                return path, local
    return None, None


def sha1(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def survey(doc):
    """Return captions {(kind, n): (page_index, block_rect, caption_text)} and citation counts."""
    captions, mentions = {}, Counter()
    for i, page in enumerate(doc):
        for b in page.get_text("blocks"):
            if b[6] != 0:  # image block
                continue
            text = " ".join(b[4].split())
            m = CAPTION.match(text)
            if m:
                key = (m.group(1)[0].upper(), int(m.group(2)))
                if "continued" in text[:60].lower():
                    continue
                if key not in captions:
                    captions[key] = (i, fitz.Rect(b[:4]), text)
                continue
            for mm in MENTION.finditer(text):
                mentions[(mm.group(1)[0].upper(), int(mm.group(2)))] += 1
    return captions, mentions


DESCRIPTION_START = re.compile(
    r"(?<=[A-Za-z0-9\)])\s+(?=(This|These|The (figure|table|graph|plot|panel)s?|Table below|Figure below|Each|We |Notes?:|Sources?:))")


def caption_title(kind, n, text, bold=None):
    body = CAPTION.sub("", text, count=1).strip()
    if bold and len(bold) > 8:
        cut = bold
    else:
        cut = DESCRIPTION_START.split(body, maxsplit=1)[0]
    cut = " ".join(cut.split()).strip().rstrip(".:")
    if len(cut) > 170:
        cut = cut[:167].rsplit(" ", 1)[0] + "…"
    return ("Figure " if kind == "F" else "Table ") + str(n), cut


def bold_title(page, cap_rect):
    """The bold run that follows 'Figure N:' in the caption, if the caption sets its title in bold."""
    parts, started = [], False
    for b in page.get_text("dict", clip=cap_rect)["blocks"]:
        for line in b.get("lines", []):
            if started:
                parts.append(" ")
            for sp in line.get("spans", []):
                is_bold = bool(sp["flags"] & 16) or "Bold" in sp.get("font", "")
                t = sp["text"]
                if is_bold and not CAPTION.match(t.strip() + " :") and not re.fullmatch(r"\s*(Figure|Table)\s+\d+[:.]?\s*", t):
                    parts.append(t)
                    started = True
                elif started and t.strip():
                    return " ".join("".join(parts).split())
    return " ".join("".join(parts).split()) if started else None


def choose(captions, mentions, kind, abstract, override):
    keys = [k for k in captions if k[0] == kind]
    if not keys:
        return None
    if override is not None:
        if str(override).lower() in ("none", "no", "false", "0"):
            return None
        k = (kind, int(override))
        return k if k in captions else None
    absw = words(abstract or "")
    scored = []
    for k in keys:
        text = captions[k][2]
        title = caption_title(kind, k[1], text)[1]
        if kind == "T":
            if DESCRIPTIVE_TABLE.search(title) and len(keys) > 1:
                continue
            score = mentions[k]
        else:
            score = mentions[k] + len(words(title) & absw)
            score += 3 if RESULT_WORDS.search(title) else 0
            score -= 3 if DESCRIPTIVE_FIG.search(title) else 0
        scored.append((-score, k[1], k))
    if not scored:
        return None
    return sorted(scored)[0][2]


def body_blocks(page):
    h = page.rect.height
    out = []
    for b in page.get_text("blocks"):
        r = fitz.Rect(b[:4])
        if r.y1 < 45 or r.y0 > h - 50:  # running heads and page numbers
            continue
        if re.fullmatch(r"\d{1,3}", b[4].strip()):
            continue
        out.append((r, " ".join(b[4].split()), b[6]))
    return out


def figure_region(page, cap_rect):
    """The graphic that belongs to a caption: drawings and images, plus the labels on them."""
    h = page.rect.height
    graphics = [fitz.Rect(d["rect"]) for d in page.get_drawings()]
    for img in page.get_images(full=True):
        graphics += page.get_image_rects(img[0])
    graphics = [g for g in graphics if g.y0 > 40 and g.y1 < h - 40 and (g.width > 2 or g.height > 2)]
    if not graphics:
        return None
    below = [g for g in graphics if g.y0 >= cap_rect.y1 - 2]
    above = [g for g in graphics if g.y1 <= cap_rect.y0 + 2]
    is_below = len(below) >= len(above)
    group = below if is_below else above
    if not group:
        return None
    region = fitz.Rect(group[0])
    for g in group[1:]:
        region |= g
    blocks = body_blocks(page)
    notes_top = min([r.y0 for r, t, _ in blocks if NOTES.match(t) and r.y0 > region.y0] or [h])
    # Pull in axis labels, legends and panel titles: short text on or beside the graphic.
    for _ in range(2):
        grown = fitz.Rect(region.x0 - 30, region.y0 - 26, region.x1 + 30, region.y1 + 26)
        for r, t, kind in blocks:
            if r.intersects(cap_rect) or NOTES.match(t) or r.y0 >= notes_top or len(t.split()) > 25:
                continue
            if is_below and r.y0 < cap_rect.y1:
                continue
            if not is_below and r.y1 > cap_rect.y0:
                continue
            if r.intersects(grown):
                region |= r
    region = fitz.Rect(region.x0 - 4, region.y0 - 4, region.x1 + 4, region.y1 + 4) & page.rect
    if is_below:
        region.y0 = max(region.y0, cap_rect.y1 + 3)
    else:
        region.y1 = min(region.y1, cap_rect.y0 - 3)
    region.y1 = min(region.y1, notes_top - 2)
    return region


def table_region(page, cap_rect):
    """The table itself: from its first horizontal rule to its last, before any notes.
    Tables drawn without rules fall back to everything between the caption and the notes."""
    h = page.rect.height
    blocks = body_blocks(page)
    after = sorted([(r, t) for r, t, _ in blocks if r.y0 > cap_rect.y1 - 1], key=lambda x: x[0].y0)
    stop = h - 50
    for r, t in after:
        if NOTES.match(t) or CAPTION.match(t):
            stop = r.y0
            break
    rules = [fitz.Rect(d["rect"]) for d in page.get_drawings()]
    rules = [g for g in rules if g.height < 2.5 and g.width > 40 and cap_rect.y0 - 2 < g.y0 < stop]
    if len(rules) >= 2:
        top = min(g.y0 for g in rules)
        bottom = max(g.y1 for g in rules)
        x0, x1 = min(g.x0 for g in rules), max(g.x1 for g in rules)
        # Rows that hang below the last rule (a few short lines inside the table's width)
        # still belong to the table; body text that runs the full page width does not.
        last_rule = bottom
        for r, t in after:
            if (last_rule < r.y0 < last_rule + 30 and len(t.split()) <= 25 and r.y0 < stop
                    and r.x0 >= x0 - 5 and r.x1 <= x1 + 5):
                bottom = max(bottom, r.y1)
        region = fitz.Rect(x0, top, x1, bottom)
        for r, t in after:
            if r.y0 >= top - 1 and r.y1 <= bottom + 1:
                region |= r
    else:
        rows = [r for r, t in after if r.y1 <= stop + 1 and len(t.split()) <= 40]
        if not rows:
            return None
        region = fitz.Rect(rows[0])
        for r in rows[1:]:
            region |= r
    region = fitz.Rect(region.x0 - 6, region.y0 - 6, region.x1 + 6, region.y1 + 6) & page.rect
    region.y0 = max(region.y0, cap_rect.y1 + 3)   # keep the caption's descenders out
    region.y1 = min(region.y1, stop - 2)          # and the first line of the notes
    return region


def text_rotation(page, region):
    """Detect sideways tables: return the angle to rotate the image so text reads normally."""
    dirs = Counter()
    for b in page.get_text("dict", clip=region)["blocks"]:
        for line in b.get("lines", []):
            dx, dy = line.get("dir", (1, 0))
            dirs[(round(dx), round(dy))] += len(line.get("spans", []))
    if not dirs:
        return 0
    d = dirs.most_common(1)[0][0]
    return {(0, -1): -90, (0, 1): 90, (-1, 0): 180}.get(d, 0)


def render(page, region, path, width=1200):
    pix = page.get_pixmap(dpi=220, clip=region)
    im = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
    angle = text_rotation(page, region)
    if angle:
        im = im.rotate(angle, expand=True)
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, "WEBP", quality=86, method=6)
    return im.size


def extract(paper, pdf_path):
    doc = fitz.open(pdf_path)
    captions, mentions = survey(doc)
    slug = slugify(paper["title"])
    result = {}
    for kind, key, override in (("F", "figure", paper.get("key_figure")), ("T", "table", paper.get("key_table"))):
        k = choose(captions, mentions, kind, paper.get("abstract"), override)
        if not k:
            continue
        pidx, cap_rect, text = captions[k]
        page = doc[pidx]
        region = figure_region(page, cap_rect) if kind == "F" else table_region(page, cap_rect)
        if region is None or region.is_empty or region.width < 60 or region.height < 40:
            continue
        name = f"{slug[:70]}-{key}-{k[1]}.webp"
        w, h = render(page, region, os.path.join(OUT_DIR, name))
        label, title = caption_title(kind, k[1], text, bold_title(page, cap_rect))
        result[key] = {"src": f"/images/papers/{name}", "label": label, "caption": title,
                       "page": pidx + 1, "width": w, "height": h}
    return result


def main():
    with open(PAPERS, encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}
    old = {}
    if os.path.exists(OUT_DATA):
        with open(OUT_DATA, encoding="utf-8") as f:
            old = yaml.safe_load(f) or {}
    os.makedirs(OUT_DIR, exist_ok=True)
    new = {}
    for group in ("publications", "working_papers"):
        for paper in data.get(group) or []:
            url_path, local = find_pdf(paper)
            if not local:
                continue
            slug = slugify(paper["title"])
            stamp = f"{VERSION}:{sha1(local)}:{paper.get('key_figure')}:{paper.get('key_table')}"
            prev = old.get(slug) or {}
            files_ok = all(os.path.exists(os.path.join(ROOT, v["src"].lstrip("/")))
                           for k, v in prev.items() if k in ("figure", "table"))
            if prev.get("stamp") == stamp and files_ok:
                new[slug] = prev
                print(f"unchanged  {paper['title'][:70]}")
                continue
            try:
                media = extract(paper, local)
            except Exception as exc:  # one bad PDF must not stop the others
                print(f"skipped    {paper['title'][:70]}: {exc}", file=sys.stderr)
                continue
            media.update({"pdf": url_path, "stamp": stamp})
            new[slug] = media
            got = ", ".join(f"{v['label']}" for k, v in media.items() if k in ("figure", "table")) or "nothing found"
            print(f"extracted  {paper['title'][:70]}: {got}")
    # Remove images that no paper uses any more.
    used = {os.path.basename(v["src"]) for m in new.values() for k, v in m.items() if k in ("figure", "table")}
    for fn in os.listdir(OUT_DIR):
        if fn.endswith(".webp") and fn not in used:
            os.remove(os.path.join(OUT_DIR, fn))
    with open(OUT_DATA, "w", encoding="utf-8") as f:
        f.write("# Written by scripts/paper_media.py on every push. Do not edit by hand:\n"
                "# choose a figure or table with key_figure / key_table in _data/papers.yml instead.\n")
        yaml.safe_dump(new, f, sort_keys=True, allow_unicode=True, width=100)


if __name__ == "__main__":
    main()
