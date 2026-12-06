"""Build the design book: a handful of small-markup files in this folder become one tabbed page.

Run:  python3 docs/works-book/src/build.py      ->  docs/works-book/build/works-book.html
      (--blobs FILE and --out FILE override the two paths below; the tests use them)

Markup (a small subset of Markdown, plus a few things of our own):
  # Title / ## Heading / ### Sub-heading
  paragraphs, - bullets, 1. numbered lists, | tables |, ``` screens ```
  > a note set apart
  **bold**, *italic*, `mono`
  {measured} {model} {played} {guess} {mine} {theirs:Name}   evidence tags
  :::lede ... :::          the opening paragraph of a part
  :::cols ... +++ ... :::  two columns
  :::figure file.png | caption | alt text :::                  a picture, on one line
  :::video file.mp4 | caption | alt text | poster.jpg :::      a clip with its poster, on one line

Media is named by file name only. If docs/works-book/blobs.json exists and maps the name
({"hearing.mp4": "/_blob/<id>", ...}) that address is used, which is how the published artifact finds
its uploaded assets; otherwise the name resolves to ../media/<file>, which works when the built page is
opened from docs/works-book/build/. The fonts the EPUB export packs are resolved the same way, under
the names in FONTS (their files are in media/fonts/).

MEDIA below places figures without touching the parts' sources: each part key lists the figure lines
to put straight after that part's lede (or after its title when it has no lede).
"""
import re, html, sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PARTS = [("page", "Overview"), ("goals", "Goals"), ("knockon", "Knock-on"), ("lines", "Lines"), ("trade", "Trade"), ("deep", "The Deep"), ("offices", "The Offices"), ("town", "The town"),
         ("progress", "Progression"), ("tote", "The Tote"), ("opponents", "Opponents"), ("screens", "Screens"),
         ("company", "Voice and cast"), ("atlas", "Atlas"),
         ("prototype", "The prototype"), ("playreport", "Play report"), ("redteam", "Red team"), ("critics", "Critics"), ("visit", "The visit"), ("neighbours", "Neighbours"), ("verdict", "Verdict"), ("server", "Building it for real"),
         ("evidence", "Evidence")]

MEDIA = {
    "goals": [
        ":::figure deck2-docket.png | The Docket on a Wednesday night in week 4: the charge, the shift report and the Induction card being paid off. The amounts are from before prices were multiplied by ten, and the clip below shows them after. | Screenshot of the prototype's Docket. A strip across the top gives the date, charge 81 of 81, credits, brass and tape. Below it the shift report lists the hooter's notice of a Company claim on Line 7-A, the rows of the resident's Induction card that were paid, and what the crew did. :::",
        ":::video whistle.mp4 | Four whistles sounded on the Docket, from Wednesday night to Friday morning of week 4. The hooter and the shift report change at each. Sixteen seconds, no sound. | Screen recording of the prototype's Docket. The whistle is sounded four times, and each time the date moves on a shift, the hooter strip posts new notices and the shift report is rewritten. | whistle-poster.jpg :::",
    ],
    "knockon": [
        ":::figure deck2-knockon.png | The State of the Works, the pit-top board: the mains and how the town voted, the counts, the strays abroad and Head Office's party on its way up. | Screenshot of the prototype's State of the Works screen. A ledger lists the mains and their settings, counts such as the Level 3 inset thrown 3 of 12, two strays woken by named residents, the Inspector's party at Level 9 and the era card. Below it a panel explains the weekly turn on the mains. :::",
    ],
    "lines": [
        ":::figure deck2-yard.png | The Yard after a first hearing won: the docket of claims filed, the machine on the bench, and the table of lines with who holds each. | Screenshot of the prototype's Yard. On the left a docket with two claims filed and Line 7-A marked as yours. On the right the resident's machine, TIN OPENER, a saw certified to Class A. Below, a table of lines giving what each makes, who holds it, the gang's unit, the hearing time, the claims and the form. :::",
        ":::figure deck2-hearing.png | The hearing for Line 7-A, nine seconds in: TIN OPENER, a saw, against the Company's Class A ram. | Screenshot of a hearing in the prototype. A square floor seen from above, with a pit at the top, two strips of saws raised, a row of vents and a pad in the middle. The two machines are close together by the vents, and above the floor are their condition bars and the clock at 009 of 180 seconds. :::",
        ":::video hearing.mp4 | The same hearing from the bell to the knockout at 29 seconds, played at double speed. Sixteen seconds, no sound. | Screen recording of the hearing for Line 7-A. TIN OPENER and GANGER 7A circle and strike near the vents, the saws rise, and the clip ends on the result: TIN OPENER wrecked GANGER 7A at 29 seconds. | hearing-poster.jpg :::",
    ],
    "trade": [
        ":::figure deck2-trade.png | Trade: the works plan, with the gate, four districts, and the dock and bins of every line. | Screenshot of the prototype's Trade screen. A plan shows the gate and districts 7, 12, 17 and 23 side by side. Each line has a dock and its bins drawn as level bars with buy, draw and feed buttons, and a tag for the crew or the Company that holds it. :::",
    ],
    "town": [
        ":::figure deck2-town.png | The town: the wall at Gatehouse, with four schemes standing and the bandstand under scaffold. | Screenshot of the prototype's Town screen. A drawing of the wall in three tiers of bays. The fire station, baths, school and weighbridge are built and labelled with who topped them out, the bandstand is under scaffold with its crates coloured by branch, and the other schemes are dotted outlines. :::",
    ],
    "deep": [
        ":::figure deck2-deep.png | The Deep: the section of the shaft on the left, and the plan of Level 2 as far as it has been charted. | Screenshot of the prototype's Deep. On the left a section of the shaft lists twelve levels in four bands with their class plates. On the right the plan of Level 2 shows chambers joined by passages from the shaft foot to the inset where the cab stands, with uncharted chambers as dashed boxes holding a question mark. Below is a ledger of what the cab holds. :::",
        ":::figure deck2-face.png | A face on Level 3 waiting on an order at beat 4: the floor seen from the cab, the lamp's reading of the coming beat, and the orders that can be given. | Screenshot of a face in the prototype's Deep. On the left the floor plan, with the two machines by the burners, the lamp's beam on the Ganger and its dotted track. On the right the condition of both machines, what the lamp says the Ganger will do if nothing is said, and the list of orders: lamp, calls, tools, plant, or nothing. Below is the report of the three beats so far. :::",
        ":::video face.mp4 | A face on Level 3: eight beats played with no order given. Twenty-two seconds, no sound. | Screen recording of a face in the prototype's Deep. Cold Chisel fights a Ganger on a switch room floor over eight beats with no order given, the cutters rise and fall, and the beat report fills in below. | face-poster.jpg :::",
    ],
    "offices": [
        ":::figure deck2-offices.png | The Offices on a first visit: the floor as a row of rooms with the watchman's round, the time card, and the back office open below. | Screenshot of the prototype's Offices. A warning that the night watchman is in the room, a first-visit strip explaining the time card, the watchman and the tube, then a row of eight rooms with the resident in the back office and the watchman beside them, the time card with eight boxes left, and the plan of the back office with its desk, strongroom and window. :::",
    ],
    "tote": [
        ":::figure deck2-tote.png | The Tote: the board of coming fights with early prices and pools, and a double on the slip. | Screenshot of the prototype's Tote. A board lists the fights by whistle, with each machine, its early price, its pool and its chance. On the right a slip holds two selections taken as a double, stake 10 cr, returning 56 cr if it comes in. :::",
    ],
}

# family, weight, style, file under media/fonts/. The EPUB export packs these.
FONTS = [
    ("Big Shoulders Display", 700, "normal", "big-shoulders-display-latin-700-normal.woff2"),
    ("Big Shoulders Display", 900, "normal", "big-shoulders-display-latin-900-normal.woff2"),
    ("IBM Plex Sans", 400, "normal", "ibm-plex-sans-latin-400-normal.woff2"),
    ("IBM Plex Sans", 400, "italic", "ibm-plex-sans-latin-400-italic.woff2"),
    ("IBM Plex Sans", 600, "normal", "ibm-plex-sans-latin-600-normal.woff2"),
    ("IBM Plex Mono", 400, "normal", "ibm-plex-mono-latin-400-normal.woff2"),
    ("IBM Plex Mono", 600, "normal", "ibm-plex-mono-latin-600-normal.woff2"),
]

def arg(flag, default):
    return sys.argv[sys.argv.index(flag) + 1] if flag in sys.argv else default

# --blobs FILE and --out FILE are for tests; a plain run reads ../blobs.json and writes ../build/works-book.html
def load_blobs():
    p = arg("--blobs", os.path.join(ROOT, "blobs.json"))
    if not os.path.exists(p): return {}
    return json.load(open(p))
BLOBS = load_blobs()
USED = set()

def media_url(name, sub=""):
    USED.add(name)
    if name in BLOBS: return BLOBS[name]
    return "../media/" + sub + name

def figure(kind, body):
    f = [x.strip() for x in body.split("|")]
    name = f[0]; cap = f[1] if len(f) > 1 else ""; alt = f[2] if len(f) > 2 else cap
    a = html.escape(alt, quote=True); n = html.escape(name, quote=True)
    capt = f"<figcaption>{inline(cap)}</figcaption>" if cap else ""
    if kind == "video":
        poster = f[3] if len(f) > 3 else re.sub(r"\.\w+$", "-poster.jpg", name)
        return (f'<figure class="media"><video controls playsinline preload="none" poster="{html.escape(media_url(poster), quote=True)}" aria-label="{a}" data-name="{n}" data-poster-name="{html.escape(poster, quote=True)}">'
                f'<source src="{html.escape(media_url(name), quote=True)}" type="video/mp4">{a}</video>{capt}</figure>')
    return f'<figure class="media"><img src="{html.escape(media_url(name), quote=True)}" alt="{a}" loading="lazy" data-name="{n}">{capt}</figure>'

def place_media(key, src):
    figs = MEDIA.get(key)
    if not figs: return src
    block = "\n\n" + "\n\n".join(figs) + "\n\n"
    m = re.search(r"^:::lede[^\n]*\n.*?^:::[ \t]*$", src, re.S | re.M)
    if not m: m = re.search(r"^# [^\n]*$", src, re.M)
    if not m: return src + block
    return src[:m.end()] + block + src[m.end():]

TAGS = {"measured": ("meas", "measured"), "model": ("tag-model", "model"), "played": ("tag-played", "played"),
        "guess": ("est", "guess"), "mine": ("tag-mine", "my call"), "new": ("tag-new", "new"), "cut": ("tag-cut", "cut"), "moved": ("tag-new", "moved"), "changed": ("tag-new", "changed")}

def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    t = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![*\w])\*([^*\n]+)\*(?![*\w])", r"<em>\1</em>", t)
    def tag(m):
        k = m.group(1)
        if k.startswith("theirs:"): return f'<span class="tag-theirs">from {html.escape(k[7:])}</span>'
        if k in TAGS: return f'<span class="{TAGS[k][0]}">{TAGS[k][1]}</span>'
        return m.group(0)
    t = re.sub(r"\{([a-z]+(?::[^}]+)?)\}", tag, t)
    t = re.sub(r"\[([^\]]+)\]\((#[a-z-]+)\)", r'<a href="\2">\1</a>', t)
    t = re.sub(r"\[([^\]]+)\]\((https://[^)]+)\)", r'<a href="\2">\1</a>', t)
    return t

def screen(lines):
    out = []
    for ln in lines:
        e = html.escape(ln, quote=False)
        e = re.sub(r"^([A-Z][A-Z .'0-9-]{2,}?)(  +)", lambda m: f'<span class="h">{m.group(1)}</span>{m.group(2)}', e) if re.match(r"^[A-Z][A-Z .'0-9-]{2,}?  +", ln) else e
        e = re.sub(r"(\[ [^\]]+ \])", r'<span class="s">\1</span>', e)
        out.append(e)
    return '<pre class="term">' + "\n".join(out) + "</pre>"

def convert(src):
    L = src.split("\n"); i = 0; out = []; n = len(L)
    def block_until(pred):
        nonlocal i
        buf = []
        while i < n and not pred(L[i]): buf.append(L[i]); i += 1
        return buf
    while i < n:
        ln = L[i]
        if not ln.strip(): i += 1; continue
        if ln.startswith("```"):
            i += 1; buf = block_until(lambda x: x.startswith("```")); i += 1; out.append(screen(buf)); continue
        m = re.match(r"^:::(figure|video)\s+(.*?)\s*:::\s*$", ln)
        if m:
            i += 1; out.append(figure(m.group(1), m.group(2))); continue
        if ln.startswith(":::html"):
            i += 1; buf = block_until(lambda x: x.startswith(":::")); i += 1
            out.append("\n".join(buf)); continue
        if ln.startswith(":::lede"):
            i += 1; buf = block_until(lambda x: x.startswith(":::")); i += 1
            out.append('<div class="lede">' + convert("\n".join(buf)) + "</div>"); continue
        if ln.startswith(":::cols"):
            i += 1; buf = block_until(lambda x: x.startswith(":::")); i += 1
            cols = "\n".join(buf).split("\n+++\n")
            out.append('<div class="two">' + "".join(f'<div class="stack">{convert(c)}</div>' for c in cols) + "</div>"); continue
        m = re.match(r"^(#{1,3}) (.+)$", ln)
        if m:
            lvl = len(m.group(1)); txt = m.group(2); i += 1
            if lvl == 1: out.append(f"<h2>{inline(txt)}</h2>")
            elif lvl == 2: out.append(f'<h3 id="{slug(txt)}">{inline(txt)}</h3>')
            else: out.append(f"<h4>{inline(txt)}</h4>")
            continue
        if ln.startswith("|"):
            rows = block_until(lambda x: not x.startswith("|"))
            cells = [[c.strip() for c in r.strip().strip("|").split("|")] for r in rows if not re.match(r"^\|[\s:|-]+\|$", r)]
            head, body = cells[0], cells[1:]
            t = '<div class="tbl"><table><thead><tr>' + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>"
            for r in body: t += "<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>"
            out.append(t + "</tbody></table></div>"); continue
        if ln.startswith("> "):
            buf = block_until(lambda x: not x.startswith(">"))
            out.append('<p class="note">' + inline(" ".join(b[2:] if b.startswith("> ") else b[1:] for b in buf)) + "</p>"); continue
        if re.match(r"^(-|\d+\.) ", ln):
            ordered = not ln.startswith("-"); items = []
            while i < n and (re.match(r"^(-|\d+\.) ", L[i]) or (L[i].startswith("  ") and L[i].strip())):
                if re.match(r"^(-|\d+\.) ", L[i]): items.append(re.sub(r"^(-|\d+\.) ", "", L[i]))
                else: items[-1] += " " + L[i].strip()
                i += 1
            tagname = "ol" if ordered else "ul"
            out.append(f"<{tagname}>" + "".join(f"<li>{inline(x)}</li>" for x in items) + f"</{tagname}>"); continue
        buf = block_until(lambda x: not x.strip() or x.startswith(("#", "|", "```", "> ", "- ", ":::")) or re.match(r"^\d+\. ", x))
        out.append("<p>" + inline(" ".join(b.strip() for b in buf)) + "</p>")
    return "\n".join(out)

def slug(t): return re.sub(r"[^a-z0-9]+", "-", re.sub(r"\{[^}]+\}", "", t).lower()).strip("-")

PENDING = "*This result was still running when the page was published. It will be filled in.*"

def main():
    css = open(os.path.join(HERE, "book.css")).read() + open(os.path.join(HERE, "mock.css")).read()
    js = open(os.path.join(HERE, "book.js")).read()
    epub = open(os.path.join(HERE, "epub.js")).read()
    head = open(os.path.join(HERE, "head.html")).read()
    tabs = "".join(f'<a class="tab" href="#{k}" data-tab="{k}">{html.escape(v)}</a>' for k, v in PARTS)
    secs = []
    words = 0
    for k, v in PARTS:
        p = os.path.join(HERE, f"{k}.md")
        src = open(p).read() if os.path.exists(p) else f"# {v}\n\nNot written yet."
        src = re.sub(r"\b[A-Z0-9_]+_PLACEHOLDER\b", PENDING, src)
        words += len(src.split())
        src = place_media(k, src)
        secs.append(f'<section class="part" id="{k}" data-part="{k}" data-title="{html.escape(v, quote=True)}"><div class="wrap stack">{convert(src)}</div></section>')
    assets = {"fonts": [{"family": f, "weight": w, "style": s, "file": n, "url": media_url(n, "fonts/")} for f, w, s, n in FONTS]}
    assets_json = json.dumps(assets).replace("</", "<\\/")
    page = (head.replace("/*CSS*/", css).replace("<!--TABS-->", tabs).replace("<!--PARTS-->", "\n".join(secs))
            .replace("<!--NPARTS-->", str(len(PARTS))).replace("/*ASSETS*/", assets_json)
            .replace("/*JS*/", js).replace("/*EPUBJS*/", epub))
    out = arg("--out", os.path.join(ROOT, "build", "works-book.html"))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    open(out, "w").write(page)
    print(os.path.abspath(out), len(page), "bytes,", words, "words of source,", f"{len(USED)} media files,", "addresses from blobs.json" if BLOBS else "addresses under ../media/")
    for n in sorted(USED):
        sub = "fonts/" if n.endswith(".woff2") else ""
        if not os.path.exists(os.path.join(ROOT, "media", sub + n)): print("  warning: no such file in media/:", sub + n)
        if BLOBS and n not in BLOBS: print("  warning: not in blobs.json, so it will not load in the artifact:", n)

if __name__ == "__main__":
    main()
