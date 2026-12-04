"""Pull the key figures and main tables out of each paper's PDF for the home page.

For every paper in _data/papers.yml whose PDF is on this site, the script finds the
numbered figures and tables, picks the ones the paper leans on most (up to four of
each), crops them from the PDF, saves them as images in images/papers/, and records
them in _data/paper_media.yml. The home page shows them as a looping slideshow behind
each paper's "Figures" and "Tables" buttons. It runs on GitHub after every push that
touches files/ or _data/papers.yml (.github/workflows/paper-media.yml), and can be run
by hand:  python scripts/paper_media.py

Which PDF: the paper's `pdf:` field if it has one, else the first of its links that
points to a PDF in files/, else any PDF in files/ whose first page carries the paper's
title (a draft much older than the paper's latest version is skipped).

Which figures and tables: tables cited most often in the text, skipping tables of
descriptive statistics, variables or samples; figures scored on citations, words
shared with the abstract and whether the caption describes a result. To choose
yourself, add e.g. `key_figures: [5, 6]` or `key_tables: [3]` to the paper in
_data/papers.yml; `key_figures: none` shows no figures.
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
MAX_FIGURES = 4   # how many key figures to show per paper
MAX_TABLES = 4    # how many main tables
VERSION = 10  # bump to regenerate every image after changing the method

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


def find_pdf(paper, library):
    """The paper's PDF on this site: its `pdf:` field, else a link to a PDF in files/,
    else any PDF in files/ whose first page carries the paper's title."""
    if str(paper.get("pdf", "")).strip().lower() == "none":
        return None, None
    cands = []
    if paper.get("pdf"):
        cands.append(str(paper["pdf"]))
    cands += [l.get("url", "") for l in paper.get("links", []) or []]
    for url in cands:
        path = url
        for host in SITE_HOSTS:
            path = re.sub(r"^https?://" + re.escape(host), "", path)
        if path.startswith("/") and path.lower().endswith(".pdf"):
            local = os.path.join(ROOT, path.lstrip("/"))
            if os.path.exists(local):
                return path, local
    title = set(re.findall(r"[a-z0-9]+", paper["title"].lower()))
    best = None
    for rel, local, head, year_month in library:
        if not title:
            break
        share = len(title & head) / len(title)
        if share >= 0.85 and not too_old(paper, year_month):
            if best is None or share > best[0] or (share == best[0] and year_month > best[3]):
                best = (share, rel, local, year_month)
    if best:
        return best[1], best[2]
    return None, None


MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july",
                                       "august", "september", "october", "november", "december"], 1)}


def too_old(paper, year_month):
    """Skip a PDF made well before the paper's latest version (an old draft)."""
    latest = str(paper.get("latest_version") or paper.get("first_version") or "")
    m = re.match(r"([A-Za-z]+)\s+(\d{4})", latest)
    if not m or not year_month or m.group(1).lower() not in MONTHS:
        return False
    want = int(m.group(2)) * 12 + MONTHS[m.group(1).lower()]
    return year_month < want - 3


def pdf_library():
    """Every PDF under files/, with the words on its first page and the month it was made."""
    out = []
    for dirpath, _, names in os.walk(os.path.join(ROOT, "files")):
        for n in names:
            if not n.lower().endswith(".pdf") or n.lower().startswith("cv"):
                continue
            local = os.path.join(dirpath, n)
            rel = "/" + os.path.relpath(local, ROOT).replace(os.sep, "/")
            try:
                doc = fitz.open(local)
                text = doc[0].get_text()[:2500] if len(doc) else ""
                meta = doc.metadata or {}
                stamp = meta.get("modDate") or meta.get("creationDate") or ""
                d = re.search(r"(\d{4})(\d{2})", stamp)
                ym = int(d.group(1)) * 12 + int(d.group(2)) if d else None
            except Exception:
                continue
            out.append((rel, local, set(re.findall(r"[a-z0-9]+", text.lower())), ym))
    return out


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


def parse_override(value):
    """key_figures: [5, 6] / key_figure: 5 / none  ->  list of numbers, [] for none, None for automatic."""
    if value is None:
        return None
    if isinstance(value, (list, tuple)):
        return [int(v) for v in value]
    if str(value).strip().lower() in ("none", "no", "false", "0", ""):
        return []
    return [int(v) for v in re.findall(r"\d+", str(value))]


def choose(captions, mentions, kind, abstract, override, limit):
    """The key figures (or main tables) of a paper, most important first."""
    keys = [k for k in captions if k[0] == kind]
    if not keys:
        return []
    wanted = parse_override(override)
    if wanted is not None:
        return [(kind, n) for n in wanted if (kind, n) in captions]
    absw = words(abstract or "")
    scored, descriptive = [], []
    for k in keys:
        title = caption_title(kind, k[1], captions[k][2])[1]
        if kind == "T":
            score = mentions[k]
            if DESCRIPTIVE_TABLE.search(title):
                descriptive.append((-score, k[1], k))
                continue
        else:
            score = mentions[k] + len(words(title) & absw)
            score += 3 if RESULT_WORDS.search(title) else 0
            score -= 3 if DESCRIPTIVE_FIG.search(title) else 0
        scored.append((-score, k[1], k))
    ranked = [k for _, _, k in sorted(scored)] or [k for _, _, k in sorted(descriptive)]
    return ranked[:limit]


PARAGRAPH_WORDS = 30
SECTION = re.compile(r"^\d+(\.\d+)*\.?\s+[A-Z][a-z]")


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


FUNCTION_WORDS = set("the of and to in that is we for with as on are this by from be which at an our "
                     "it these their than not was were has have can into".split())


def is_body_text(t):
    """Running prose (or a section heading), as opposed to table rows, labels and legends:
    mostly lower-case words with several function words."""
    if SECTION.match(t):
        return True
    toks = re.findall(r"[A-Za-z\u2019'\-]+|\d[\d.,]*", t)
    if len(toks) < 12:
        return False
    lower = sum(1 for x in toks if re.fullmatch(r"[a-z][a-z\u2019'\-]*", x))
    func = sum(1 for x in toks if x.lower() in FUNCTION_WORDS)
    return lower / len(toks) >= 0.55 and func >= 3


def body_rect(page):
    r = page.rect
    return fitz.Rect(r.x0 + 30, r.y0 + 36, r.x1 - 30, r.y1 - 40)


def sideways(page, cap_rect):
    """True when the page or the caption is set sideways (landscape figures and tables)."""
    if page.rotation:
        return True
    for b in page.get_text("dict", clip=cap_rect)["blocks"]:
        for line in b.get("lines", []):
            dx, dy = line.get("dir", (1, 0))
            if abs(dy) > abs(dx):
                return True
    return False


def figure_region(page, cap_rect):
    """Everything between the caption and the figure notes (or the next body text):
    all panels, their titles, axis labels and legends."""
    h = page.rect.height
    blocks = body_blocks(page)
    graphics = [fitz.Rect(d["rect"]) for d in page.get_drawings()]
    for img in page.get_images(full=True):
        graphics += page.get_image_rects(img[0])
    graphics = [g for g in graphics if g.y0 > 36 and g.y1 < h - 36 and (g.width > 2 or g.height > 2)]
    if not graphics:
        return None
    below = [g for g in graphics if g.y0 >= cap_rect.y1 - 2]
    above = [g for g in graphics if g.y1 <= cap_rect.y0 + 2]
    if len(below) >= len(above) and below:
        top = cap_rect.y1 + 3
        # The caption's own description paragraph sits between caption and graphic.
        first_graphic = min(g.y0 for g in below)
        for r, t, _ in blocks:
            if top <= r.y0 < first_graphic and is_body_text(t):
                top = max(top, r.y1 + 2)
        bottom = h - 40
        for r, t, _ in sorted(blocks, key=lambda x: x[0].y0):
            if r.y0 > first_graphic and (NOTES.match(t) or CAPTION.match(t) or SECTION.match(t)
                                         or (is_body_text(t) and r.height > 26)):
                bottom = r.y0 - 2
                break
        group = [g for g in below if g.y0 < bottom]
        if group:
            edge = max(g.y1 for g in group)
            for r, t, _ in blocks:
                if edge - 2 <= r.y0 <= edge + 40 and r.y1 <= bottom and not (is_body_text(t) and r.height > 26):
                    edge = max(edge, r.y1)
            bottom = min(bottom, edge + 6)
    elif above:
        bottom = cap_rect.y0 - 3
        last_graphic = max(g.y1 for g in above)
        top = 40
        for r, t, _ in sorted(blocks, key=lambda x: -x[0].y1):
            if r.y1 < min(g.y0 for g in above) and (is_body_text(t) or CAPTION.match(t)):
                top = r.y1 + 2
                break
        group = [g for g in above if g.y1 > top]
    else:
        return None
    if not group:
        return None
    x0 = min([g.x0 for g in group] + [r.x0 for r, t, _ in blocks if top <= r.y0 and r.y1 <= bottom])
    x1 = max([g.x1 for g in group] + [r.x1 for r, t, _ in blocks if top <= r.y0 and r.y1 <= bottom])
    return fitz.Rect(x0 - 4, top, x1 + 4, bottom) & page.rect


def table_region(page, cap_rect):
    """The table itself: from its first horizontal rule to its last, stopping before the
    notes, the next caption or body text. Tables without rules: caption to notes."""
    h = page.rect.height
    blocks = body_blocks(page)
    after = sorted([(r, t) for r, t, _ in blocks if r.y0 > cap_rect.y1 - 1], key=lambda x: x[0].y0)
    rules = [fitz.Rect(d["rect"]) for d in page.get_drawings()]
    rules = [g for g in rules if g.height < 2.5 and g.width > 40 and g.y0 > cap_rect.y0 - 2]
    if rules:  # table rules run most of the table's width; fraction bars in formulas do not
        widest = max(g.width for g in rules)
        rules = [g for g in rules if g.width >= 0.5 * widest]
    rules = sorted(rules, key=lambda g: g.y0)
    first = rules[0].y0 if rules else cap_rect.y1
    stop = h - 50
    for r, t in after:
        if NOTES.match(t) or CAPTION.match(t) or (r.y0 > first + 4 and is_body_text(t)):
            stop = r.y0
            break
    rules = [g for g in rules if g.y1 < stop]
    if len(rules) >= 2:
        top, bottom = rules[0].y0, rules[-1].y1
        x0, x1 = min(g.x0 for g in rules), max(g.x1 for g in rules)
        last_rule = bottom
        for r, t in after:
            if (last_rule < r.y0 < last_rule + 30 and len(t.split()) <= 25 and r.y0 < stop
                    and r.x0 >= x0 - 5 and r.x1 <= x1 + 5):
                bottom = max(bottom, r.y1)
        region = fitz.Rect(x0, top, x1, bottom)
        for r, t in after:
            if r.y0 >= top + 1 and r.y1 <= bottom + 1:
                region |= r
    else:
        rows = [r for r, t in after if r.y1 <= stop + 1 and not is_body_text(t)]
        if not rows:
            return None
        region = fitz.Rect(rows[0])
        for r in rows[1:]:
            region |= r
    top_edge = region.y0
    region = fitz.Rect(region.x0 - 6, region.y0 - 2, region.x1 + 6, region.y1 + 6) & page.rect
    region.y0 = max(region.y0, cap_rect.y1 + 3, top_edge - 2)
    region.y1 = min(region.y1, stop - 2)
    return region


def text_rotation(page, region):
    """Angle to rotate the image by so that sideways text reads normally."""
    dirs = Counter()
    for b in page.get_text("dict", clip=region)["blocks"]:
        for line in b.get("lines", []):
            dx, dy = line.get("dir", (1, 0))
            dirs[(round(dx), round(dy))] += len(line.get("spans", []))
    if not dirs:
        return 0
    d = dirs.most_common(1)[0][0]
    return {(0, -1): -90, (0, 1): 90, (-1, 0): 180}.get(d, 0)


def trim(im, pad=12):
    """Cut the white margin around an image, leaving a small border."""
    from PIL import ImageChops
    bg = Image.new(im.mode, im.size, (255, 255, 255))
    box = ImageChops.difference(im, bg).convert("L").point(lambda v: 255 if v > 18 else 0).getbbox()
    if not box:
        return im
    x0, y0, x1, y1 = box
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))


def render(page, region, path, width=1200, turn=None):
    if region is None:  # a sideways page: take the whole page, upright
        pix = page.get_pixmap(dpi=200, clip=body_rect(page) if not page.rotation else None)
    else:
        pix = page.get_pixmap(dpi=220, clip=region)
    im = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
    angle = turn if turn is not None else (text_rotation(page, region) if region is not None else 0)
    if angle:
        im = im.rotate(angle, expand=True, fillcolor=(255, 255, 255))
    im = trim(im)
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, "WEBP", quality=86, method=6)
    return im.size


def extract(paper, pdf_path):
    doc = fitz.open(pdf_path)
    captions, mentions = survey(doc)
    slug = slugify(paper["title"])
    result = {}
    plan = (("F", "figures", paper.get("key_figures", paper.get("key_figure")), MAX_FIGURES),
            ("T", "tables", paper.get("key_tables", paper.get("key_table")), MAX_TABLES))
    for kind, key, override, limit in plan:
        items = []
        for k in choose(captions, mentions, kind, paper.get("abstract"), override, limit):
            pidx, cap_rect, text = captions[k]
            page = doc[pidx]
            name = f"{slug[:70]}-{key[:-1]}-{k[1]}.webp"
            if sideways(page, cap_rect):
                turn = 0 if page.rotation else text_rotation(page, body_rect(page))
                w, h = render(page, None, os.path.join(OUT_DIR, name), turn=turn)
            else:
                region = figure_region(page, cap_rect) if kind == "F" else table_region(page, cap_rect)
                if region is None or region.is_empty or region.width < 60 or region.height < 40:
                    continue
                w, h = render(page, region, os.path.join(OUT_DIR, name))
            label, title = caption_title(kind, k[1], text, bold_title(page, cap_rect))
            items.append({"src": f"/images/papers/{name}", "label": label, "caption": title,
                          "page": pidx + 1, "width": w, "height": h})
        if items:
            result[key] = items
    return result


def main():
    with open(PAPERS, encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}
    old = {}
    if os.path.exists(OUT_DATA):
        with open(OUT_DATA, encoding="utf-8") as f:
            old = yaml.safe_load(f) or {}
    os.makedirs(OUT_DIR, exist_ok=True)
    library = pdf_library()
    new = {}
    for group in ("publications", "working_papers"):
        for paper in data.get(group) or []:
            url_path, local = find_pdf(paper, library)
            if not local:
                continue
            slug = slugify(paper["title"])
            stamp = (f"{VERSION}:{sha1(local)}:{paper.get('key_figures', paper.get('key_figure'))}:"
                     f"{paper.get('key_tables', paper.get('key_table'))}")
            prev = old.get(slug) or {}
            files_ok = all(os.path.exists(os.path.join(ROOT, v["src"].lstrip("/")))
                           for k in ("figures", "tables") for v in prev.get(k, []))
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
            got = ", ".join(v["label"] for k in ("figures", "tables") for v in media.get(k, [])) or "nothing found"
            print(f"extracted  {paper['title'][:70]}: {got}")
    # Remove images that no paper uses any more.
    used = {os.path.basename(v["src"]) for m in new.values() for k in ("figures", "tables") for v in m.get(k, [])}
    for fn in os.listdir(OUT_DIR):
        if fn.endswith(".webp") and fn not in used:
            os.remove(os.path.join(OUT_DIR, fn))
    with open(OUT_DATA, "w", encoding="utf-8") as f:
        f.write("# Written by scripts/paper_media.py on every push. Do not edit by hand:\n"
                "# choose figures or tables with key_figures / key_tables in _data/papers.yml instead.\n")
        yaml.safe_dump(new, f, sort_keys=True, allow_unicode=True, width=100)


if __name__ == "__main__":
    main()
