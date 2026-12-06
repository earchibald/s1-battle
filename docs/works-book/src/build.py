"""Build the design book: a handful of small-markup files in this folder become one tabbed page.

Run:  python3 docs/works-book/src/build.py      ->  docs/works-book/build/works-book.html
      --blobs FILE and --out FILE override the two paths below (the tests use them);
      --glossary FILE reads the glossary from FILE instead of glossary.md (the tests use a fixture);
      --glossary-report FILE writes, per glossary entry, its links, its later matches and sample contexts.

Markup (a small subset of Markdown, plus a few things of our own):
  # Title / ## Heading / ### Sub-heading
  paragraphs, - bullets, 1. numbered lists, | tables |, ``` screens ```
  > a note set apart
  **bold**, *italic*, `mono`
  {measured} {model} {played} {guess}   evidence tags
  :::lede ... :::          the opening paragraph of a part
  :::cols ... +++ ... :::  two columns
  :::figure file.png | caption | alt text :::                  a picture, on one line
  :::video file.mp4 | caption | alt text | poster.jpg :::      a clip with its poster, on one line
  [[charge]] or [[shown words|charge]]                         a link to a glossary entry

The glossary (glossary.md) holds entries as
  :::term charge
  match: charge, charges          optional; =Form matches that case only; "match: -" never links by itself
  The definition, shown in the hover card.

  Further paragraphs, shown only in the Glossary part.
  :::
Every part's text is then run through a linker that links the first occurrence of each entry in each
## section (see link_part). Words inside headings, code, screens, captions, table heads, buttons, svg and
existing links are never linked.

Media is named by file name only. If docs/works-book/blobs.json exists and maps the name
({"hearing.mp4": "/_blob/<id>", ...}) that address is used, which is how the published artifact finds
its uploaded assets; otherwise the name resolves to ../media/<file>, which works when the built page is
opened from docs/works-book/build/. The fonts the EPUB export packs are resolved the same way, under
the names in FONTS (their files are in media/fonts/).

MEDIA below places figures without touching the parts' sources: each part key lists the figure lines
to put straight after that part's lede (or after its title when it has no lede).
"""
import re, html, sys, os, json, time
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PARTS = [("page", "Overview"), ("visit", "A visit"), ("goals", "Goals"), ("lines", "Lines"), ("trade", "Trade"), ("town", "The town"),
         ("neighbours", "Neighbours"), ("deep", "The Deep"), ("offices", "The Offices"), ("tote", "The Tote"), ("progress", "Progression"),
         ("knockon", "Knock-on"), ("opponents", "Opponents"), ("screens", "Screens"), ("company", "Voice and cast"), ("atlas", "Atlas"),
         ("prototype", "The prototype"), ("server", "Building it for real"), ("open", "Known and open"), ("glossary", "Glossary")]
# parts that have left the book (their files are in docs/works-book/history/), and tags that went with them
GONE_PARTS = ["playreport", "redteam", "critics", "verdict", "evidence"]
GONE_TAGS = re.compile(r"\{(changed|new|cut|moved|mine|theirs:[^}]*)\}")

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
    return sys.argv[sys.argv.index(flag) + 1] if flag in sys.argv and sys.argv.index(flag) + 1 < len(sys.argv) else default

# --blobs FILE and --out FILE are for tests; a plain run reads ../blobs.json and writes ../build/works-book.html
def load_blobs():
    p = arg("--blobs", os.path.join(ROOT, "blobs.json"))
    if not os.path.exists(p) or os.path.isdir(p) or os.path.getsize(p) == 0: return {}
    return json.load(open(p))
BLOBS = load_blobs()
USED = set()
WARNINGS = []
CURRENT = {"part": ""}   # the part being converted, for warnings

def warn(msg): WARNINGS.append(msg)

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

# ---------------------------------------------------------------- the glossary's entries

class Entry:
    def __init__(self, head, gid, forms, defn, rest, line):
        self.head, self.id, self.forms, self.defn, self.rest, self.line = head, gid, forms, defn, rest, line
        self.links = 0; self.manual = 0; self.later = 0; self.parts = []; self.seen = []   # filled by the linker

GL = {"entries": [], "by_id": {}, "lookup": {}, "exact": {}, "folded": {}, "pattern": None, "unknown": []}

def plain(t):
    """A headword without its markup, for matching and sorting."""
    t = re.sub(r"\{[^}]*\}", "", t); t = re.sub(r"[`*]", "", t)
    return re.sub(r"\s+", " ", t).strip()

def bare(t): return re.sub(r"^(the|a|an)\s+", "", t, flags=re.I)

def plural(w):
    if re.search(r"(s|x|z|ch|sh)$", w, re.I): return w + "es"
    if re.search(r"[^aeiou]y$", w, re.I): return w[:-1] + "ies"
    return w + "s"

def parse_glossary(src):
    """Split glossary.md into ordinary markup and :::term blocks. Returns a list of ("md", text) and ("term", Entry)."""
    L = src.split("\n"); n = len(L); i = 0; chunks = []; buf = []; ids = set()
    def flush():
        if buf: chunks.append(("md", "\n".join(buf))); buf.clear()
    while i < n:
        m = re.match(r"^:::term[ \t]+(\S.*?)\s*$", L[i])
        if not m:
            if re.match(r"^:::term\s*$", L[i]):
                warn(f"glossary line {i+1}: a :::term with no headword, skipped"); i += 1
                while i < n and L[i].strip() != ":::" and not re.match(r"^(:::term|#{1,2} )", L[i]): i += 1
                if i < n and L[i].strip() == ":::": i += 1
                continue
            buf.append(L[i]); i += 1; continue
        head = plain(m.group(1)); start = i; j = i + 1
        while j < n and L[j].strip() != ":::" and not re.match(r"^(:::term\b|#{1,2} )", L[j]): j += 1
        if j >= n or L[j].strip() != ":::":
            why = "the file ends" if j >= n else f"line {j+1} ({L[j][:30].strip()}) comes"
            warn(f"glossary line {start+1}: the entry '{head}' is not closed with ::: before {why}; skipped")
            i = j; continue
        body = L[i + 1:j]; i = j + 1
        forms = None
        while body and not body[0].strip(): body.pop(0)
        while body and re.match(r"^match:", body[0].strip(), re.I):
            spec = body.pop(0).strip()[6:].strip()
            if spec == "-": forms = []
            else:
                forms = (forms or []) + [f.strip() for f in spec.split(",") if f.strip()]
            while body and not body[0].strip(): body.pop(0)
        k = 0
        while k < len(body) and body[k].strip(): k += 1
        defn = "\n".join(body[:k]); rest = "\n".join(body[k:]).strip("\n")
        if not defn.strip(): warn(f"glossary line {start+1}: the entry '{head}' has no definition")
        if forms is None:
            b = bare(head); last = b.split(" ")[-1] if b else ""
            forms = [b, b[: len(b) - len(last)] + plural(last)] if b else []
        parsed = []
        for f in forms:
            exact = f.startswith("=")
            f = f[1:].strip() if exact else f
            if f: parsed.append((re.sub(r"\s+", " ", f), exact))
        gid = "g-" + (slug(head) or "term")
        if gid in ids:
            k2 = 2
            while f"{gid}-{k2}" in ids: k2 += 1
            warn(f"glossary line {start+1}: the entry '{head}' has the same id as another ({gid}); it is {gid}-{k2}")
            gid = f"{gid}-{k2}"
        ids.add(gid)
        flush(); chunks.append(("term", Entry(head, gid, parsed, defn, rest, start + 1)))
    flush()
    return chunks

def index_glossary(entries):
    GL["entries"] = entries; GL["by_id"] = {e.id: e for e in entries}
    lookup = {}; exact = {}; folded = {}; alts = []
    for e in entries:
        for key in (e.head, bare(e.head)): lookup.setdefault(key.lower(), e)
    for e in entries:
        for f, ex in e.forms:
            lookup.setdefault(f.lower(), e)
            if ex:
                if f in exact and exact[f] is not e: warn(f"glossary: '{f}' is a form of both '{exact[f].head}' and '{e.head}'; the first wins")
                exact.setdefault(f, e)
            else:
                k = f.lower()
                if k in folded and folded[k] is not e: warn(f"glossary: '{f}' is a form of both '{folded[k].head}' and '{e.head}'; the first wins")
                folded.setdefault(k, e)
            alts.append((f, ex))
    GL["lookup"], GL["exact"], GL["folded"] = lookup, exact, folded
    if not alts: GL["pattern"] = None; return
    seen = set(); parts = []
    for f, ex in sorted(alts, key=lambda a: (-len(a[0]), a[0])):
        if (f, ex) in seen: continue
        seen.add((f, ex))
        p = r"\s+".join(re.escape(w) for w in f.split(" "))
        parts.append(f"(?-i:{p})" if ex else p)
    # a form matches as a whole word: not inside a longer word, nor half of a hyphenated one
    GL["pattern"] = re.compile(r"(?<![\w])(?<!\w-)(?:" + "|".join(parts) + r")(?![\w])(?!-\w)", re.I)

def resolve(text):
    t = re.sub(r"\s+", " ", text)
    return GL["exact"].get(t) or GL["folded"].get(t.lower())

def gl_anchor(e, shown):
    return f'<a class="gl" href="#{e.id}" data-g="{e.id}">{shown}</a>'

def manual_links(t):
    """[[target]] and [[shown|target]] in escaped inline text."""
    def one(m):
        shown, target = (m.group(1), m.group(2)) if m.group(2) is not None else (m.group(1), m.group(1))
        e = GL["lookup"].get(re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", target))).strip().lower())
        if not e:
            GL["unknown"].append((CURRENT["part"], target))
            warn(f"{CURRENT['part']}: [[{html.unescape(target)}]] names no glossary entry; shown as plain text")
            return shown
        return gl_anchor(e, shown).replace('class="gl"', 'class="gl" data-manual=""', 1)
    pieces = re.split(r"(<code>.*?</code>)", t)
    return "".join(p if p.startswith("<code>") else re.sub(r"\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]", one, p) for p in pieces)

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
    if "[[" in t: t = manual_links(t)
    t = re.sub(r"\[([^\]]+)\]\((#[a-z0-9-]+)\)", r'<a href="\2">\1</a>', t)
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
            if not cells: continue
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
        if not buf:
            # a line nothing above takes (a stray ::: or a #### heading): never loop on it
            if ln.startswith(":::"): warn(f"{CURRENT['part']}: a stray '{ln.strip()[:30]}' line was skipped")
            else: out.append("<p>" + inline(ln.strip()) + "</p>")
            i += 1; continue
        out.append("<p>" + inline(" ".join(b.strip() for b in buf)) + "</p>")
    return "\n".join(out)

def slug(t): return re.sub(r"[^a-z0-9]+", "-", re.sub(r"\{[^}]+\}", "", t).lower()).strip("-")

def render_glossary(src):
    chunks = parse_glossary(src)
    entries = [c[1] for c in chunks if c[0] == "term"]
    index_glossary(entries)
    out = []
    for kind, c in chunks:
        if kind == "md": out.append(convert(c)); continue
        e = c
        out.append(f'<div class="gl-entry" data-entry="{e.id}"><div class="gl-note" id="{e.id}"><p class="gl-head"><dfn>{inline(e.head)}</dfn></p>'
                   f'<div class="gl-def" id="{e.id}-def">{convert(e.defn)}</div></div>'
                   + (convert(e.rest) if e.rest.strip() else "") + f"<!--GLUSED:{e.id}--></div>")
    body = "\n".join(out)
    if len(entries) > 40:
        # each letter goes to the start of its longest run of entries, so a short list of words to know
        # first, ahead of the alphabetical ones, does not catch the jump
        first = {}; best = {}; run_ch = None; run_start = None; run_len = 0
        group = 0; grouped = []
        for kind, c in chunks:
            if kind == "md" and re.search(r"^## ", c, re.M): group += 1
            if kind == "term": grouped.append((c, group))
        for e, grp in grouped + [(None, -1)]:
            # a run is one letter within one ## group
            ch = (bare(plain(e.head))[:1].upper(), grp) if e else None
            if ch != run_ch:
                if run_ch and run_ch[0].isalpha() and run_len >= best.get(run_ch[0], 0):
                    best[run_ch[0]] = run_len; first[run_ch[0]] = run_start
                run_ch, run_start, run_len = ch, e.id if e else None, 0
            run_len += 1
        row = "".join(f'<a href="#{first[ch]}">{ch}</a>' if ch in first else f'<span aria-hidden="true">{ch}</span>' for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ")
        az = f'<nav class="gl-az" aria-label="Glossary from A to Z" data-nogloss="">{row}</nav>'
        m = re.search(r'<div class="lede">.*?</div>', body, re.S) or re.search(r"<h2>.*?</h2>", body, re.S)
        body = body[:m.end()] + "\n" + az + body[m.end():] if m else az + body
    return body

# ---------------------------------------------------------------- the linker

TOKEN = re.compile(r"<!--.*?-->|<![^>]*>|<(/?)([A-Za-z][A-Za-z0-9:-]*)((?:[^>\"']|\"[^\"]*\"|'[^']*')*)>|[^<]+|<", re.S)
ATTR = re.compile(r"([^\s=/>]+)(?:\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s>]+)))?")
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "param"}
RAW = {"script", "style", "textarea", "title"}
SKIP_TAGS = {"a", "code", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "figcaption", "th", "button", "script", "style", "svg", "dfn",
             "textarea", "select", "option", "title", "video", "audio", "kbd", "samp", "math"}
SKIP_CLASS = re.compile(r"(?:^|\s)(?:mock|term|cap|meas|est|tag-[\w-]+|gl-used|gl-az)(?:\s|$)")
BLOCK = {"p", "li", "td", "th", "div", "h2", "h3", "h4", "figcaption", "tr", "pre", "section"}
ENTITY = re.compile(r"&(#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);")

def attrs(s):
    return {m.group(1).lower(): html.unescape(m.group(2) if m.group(2) is not None else m.group(3) if m.group(3) is not None else (m.group(4) or "")) for m in ATTR.finditer(s)}

def decode(raw):
    """Decoded text, and for each decoded index the raw index it starts at (None when the two are the same)."""
    if "&" not in raw: return raw, None
    dec = []; idx = []; last = 0
    for m in ENTITY.finditer(raw):
        for k in range(last, m.start()): dec.append(raw[k]); idx.append(k)
        ch = html.unescape(m.group(0))
        for c in ch: dec.append(c); idx.append(m.start())
        last = m.end()
    for k in range(last, len(raw)): dec.append(raw[k]); idx.append(k)
    idx.append(len(raw))
    return "".join(dec), idx

def link_part(key, title, src, contexts):
    """Link the first occurrence of each entry in each section of one part's HTML. Only text between tags
    is looked at; tags, attributes and entities are copied through unchanged."""
    pat = GL["pattern"]
    out = []; stack = []; skip = 0; text = []; tlen = 0
    state = {"linked": set(), "self": None, "section": "", "head": None}
    def new_section(name, me=None):
        state["linked"] = set(); state["self"] = me; state["section"] = name
    pos = 0; n = len(src)
    while pos < n:
        m = TOKEN.match(src, pos)
        tok = m.group(0); pos = m.end()
        name = m.group(2)
        if tok.startswith("<!"): out.append(tok); continue      # a comment or a doctype
        if name is None:
            raw = tok
            dec, idx = decode(raw)
            if state["head"] is not None: state["head"].append(dec)
            base = tlen; text.append(dec); tlen += len(dec)
            if skip or pat is None: out.append(raw); continue
            last = 0; pieces = []
            for mm in pat.finditer(dec):
                e = resolve(mm.group(0))
                if e is None or e.id == state["self"]: continue
                linked = e.id not in state["linked"]
                contexts.append((e, key, title, state["section"], base + mm.start(), base + mm.end(), linked))
                if not linked: e.later += 1; continue
                state["linked"].add(e.id); e.links += 1
                if key != "glossary" and key not in e.parts: e.parts.append(key)
                a, b = (mm.start(), mm.end()) if idx is None else (idx[mm.start()], idx[mm.end()])
                pieces.append(raw[last:a]); pieces.append(gl_anchor(e, raw[a:b])); last = b
            if pieces: pieces.append(raw[last:]); out.append("".join(pieces))
            else: out.append(raw)
            continue
        out.append(tok)
        tag = name.lower(); closing = m.group(1) == "/"
        if not closing:
            at = attrs(m.group(3))
            if tag == "h3": new_section(at.get("id", "")); state["head"] = []
            if tag == "a" and "data-g" in at:
                e = GL["by_id"].get(at["data-g"])
                if e and "data-manual" in at:
                    state["linked"].add(e.id); e.links += 1; e.manual += 1
                    if key != "glossary" and key not in e.parts: e.parts.append(key)
            selfclose = m.group(3).rstrip().endswith("/")
            if tag in RAW and not selfclose:
                end = re.compile(r"</" + tag + r"\s*>", re.I).search(src, pos)
                stop = end.start() if end else n
                out.append(src[pos:stop]); pos = stop; continue
            if tag in VOID or selfclose: continue
            is_skip = tag in SKIP_TAGS or "data-nogloss" in at or bool(SKIP_CLASS.search(at.get("class", "")))
            entry = at.get("data-entry") if tag == "div" and "gl-entry" in at.get("class", "").split() else None
            if entry: new_section(plain(GL["by_id"][entry].head) if entry in GL["by_id"] else entry, entry)
            stack.append((tag, is_skip, entry)); skip += is_skip
        else:
            if tag in BLOCK: text.append(" "); tlen += 1
            for k in range(len(stack) - 1, -1, -1):
                if stack[k][0] == tag:
                    for t2, s2, e2 in stack[k:]:
                        skip -= s2
                        if e2: new_section("", None)
                    del stack[k:]
                    break
            if tag == "h3" and state["head"] is not None:
                state["section"] = re.sub(r"\s+", " ", "".join(state["head"])).strip() or state["section"]; state["head"] = None
    return "".join(out), "".join(text)

def used_in(e):
    if not e.parts: return ""
    names = dict(PARTS)
    order = [k for k, _ in PARTS if k in e.parts]
    return '<p class="gl-used" data-nogloss="">Used in: ' + ", ".join(f'<a href="#{k}">{html.escape(names[k])}</a>' for k in order) + "</p>"

def write_report(path, contexts, texts, seconds):
    by = {}
    for c in contexts: by.setdefault(c[0].id, []).append(c)
    es = sorted(GL["entries"], key=lambda e: (-e.links, -e.later, plain(e.head).lower()))
    tot_links = sum(e.links for e in es); tot_later = sum(e.later for e in es)
    L = [f"Glossary report, {time.strftime('%Y-%m-%d %H:%M')}",
         f"{len(es)} entries, {tot_links} links ({sum(e.manual for e in es)} of them [[manual]]), {tot_later} later matches left unlinked, linked in {seconds:.2f} s",
         "Each entry: links, later matches not linked, and up to twelve places it matched, spread across the book.",
         "  + linked here   . a later match in the same section, not linked", ""]
    for e in es:
        forms = ", ".join(("=" if ex else "") + f for f, ex in e.forms) or "(match: -)"
        L.append(f"{plain(e.head)}  [{e.id}]  links {e.links}" + (f" ({e.manual} manual)" if e.manual else "") + f"  unlinked {e.later}  forms: {forms}")
        cs = by.get(e.id, [])
        pick = cs if len(cs) <= 12 else [cs[round(k * (len(cs) - 1) / 11)] for k in range(12)]
        for _, key, title, section, a, b, linked in pick:
            t = texts[key]
            left = re.sub(r"\s+", " ", t[max(0, a - 40):a]); right = re.sub(r"\s+", " ", t[b:b + 40])
            where = (title + " > " + section)[:44] if section else title
            L.append(f"  {'+' if linked else '.'} {where:<44}  {left:>40}[{re.sub(chr(10), ' ', t[a:b])}]{right}")
        L.append("")
    never = [e for e in GL["entries"] if not by.get(e.id) and not e.links]
    L.append(f"Never matched anywhere ({len(never)}):")
    for e in never: L.append(f"  {plain(e.head)}  [{e.id}]  forms: " + (", ".join(("=" if ex else "") + f for f, ex in e.forms) or "(match: -)"))
    if GL["unknown"]:
        L.append(""); L.append(f"Unknown [[...]] targets ({len(GL['unknown'])}):")
        for part, t in GL["unknown"]: L.append(f"  {part}: [[{html.unescape(t)}]]")
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    open(path, "w").write("\n".join(L) + "\n")

# ---------------------------------------------------------------- the page

PENDING = "*This result was still running when the page was published. It will be filled in.*"

def main():
    css = open(os.path.join(HERE, "book.css")).read() + open(os.path.join(HERE, "mock.css")).read()
    js = open(os.path.join(HERE, "book.js")).read()
    epub = open(os.path.join(HERE, "epub.js")).read()
    head = open(os.path.join(HERE, "head.html")).read()
    tabs = "".join(f'<a class="tab{" tab-gl" if k == "glossary" else ""}" href="#{k}" data-tab="{k}">{html.escape(v)}</a>' for k, v in PARTS)
    words = 0
    stragglers = []
    # the glossary is read first: every part's [[links]] and the linker need its entries
    gpath = arg("--glossary", os.path.join(HERE, "glossary.md"))
    gsrc = open(gpath).read() if os.path.exists(gpath) else ""
    if not gsrc.strip(): gsrc = "# Glossary\n\nNot written yet."
    CURRENT["part"] = "glossary"
    ghtml = render_glossary(gsrc)
    converted = []
    for k, v in PARTS:
        CURRENT["part"] = k
        if k == "glossary":
            words += len(gsrc.split()); converted.append((k, v, ghtml)); continue
        p = os.path.join(HERE, f"{k}.md")
        src = open(p).read() if os.path.exists(p) else f"# {v}\n\nNot written yet."
        src = re.sub(r"\b[A-Z0-9_]+_PLACEHOLDER\b", PENDING, src)
        words += len(src.split())
        tags = len(GONE_TAGS.findall(src)); dead = len(re.findall(r"\(#(?:" + "|".join(GONE_PARTS) + r")\)", src))
        if tags or dead: stragglers.append(f"{k} ({tags} tags, {dead} links)" if tags and dead else f"{k} ({tags} tags)" if tags else f"{k} ({dead} links)")
        src = place_media(k, src)
        converted.append((k, v, convert(src)))
    t0 = time.time(); contexts = []; texts = {}; secs = []
    linked = []
    for k, v, body in converted:
        out, texts[k] = link_part(k, v, body, contexts)
        linked.append((k, v, out))
    for k, v, body in linked:
        if k == "glossary": body = re.sub(r"<!--GLUSED:([\w-]+)-->", lambda m: used_in(GL["by_id"][m.group(1)]) if m.group(1) in GL["by_id"] else "", body)
        secs.append(f'<section class="part" id="{k}" data-part="{k}" data-title="{html.escape(v, quote=True)}"><div class="wrap stack">{body}</div></section>')
    seconds = time.time() - t0
    assets = {"fonts": [{"family": f, "weight": w, "style": s, "file": n, "url": media_url(n, "fonts/")} for f, w, s, n in FONTS]}
    assets_json = json.dumps(assets).replace("</", "<\\/")
    page = (head.replace("/*CSS*/", css).replace("<!--TABS-->", tabs).replace("<!--PARTS-->", "\n".join(secs))
            .replace("<!--NPARTS-->", str(len(PARTS))).replace("/*ASSETS*/", assets_json)
            .replace("/*JS*/", js).replace("/*EPUBJS*/", epub))
    out = arg("--out", os.path.join(ROOT, "build", "works-book.html"))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    open(out, "w").write(page)
    print(os.path.abspath(out), len(page), "bytes,", words, "words of source,", f"{len(USED)} media files,", "addresses from blobs.json" if BLOBS else "addresses under ../media/")
    es = GL["entries"]
    print(f"glossary: {len(es)} entries, {sum(e.links for e in es)} links, {len(GL['unknown'])} unknown manual targets"
          + (f", {sum(1 for e in es if not e.links)} entries linked nowhere" if es else ""))
    rp = arg("--glossary-report", None)
    if rp:
        write_report(rp, contexts, texts, seconds); print("  glossary report:", os.path.abspath(rp))
    for n in sorted(USED):
        sub = "fonts/" if n.endswith(".woff2") else ""
        if not os.path.exists(os.path.join(ROOT, "media", sub + n)): print("  warning: no such file in media/:", sub + n)
        if BLOBS and n not in BLOBS: print("  warning: not in blobs.json, so it will not load in the artifact:", n)
    if stragglers:
        print("  warning: removed tags ({changed} {new} {cut} {moved} {mine} {theirs:}) or links to parts that left the book (#" + ", #".join(GONE_PARTS) + "): " + ", ".join(stragglers))
    for w in WARNINGS: print("  warning:", w)

if __name__ == "__main__":
    main()
