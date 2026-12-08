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
({"clip-hearing.mp4": "/_blob/<id>", ...}) that address is used, which is how the published artifact finds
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
    "page": [
        ":::figure book-page-docket.png | The prototype, played alone with simulated neighbours: the docket at 14.00 on the first Monday, which is the first screen a resident sees. The day sheet gives the next three boxes for the resident and the three crew-mates, the pinned front door sits in YOURS, and below are the offers for 22.00, among them a slip from ox asking for 2 plate. | Screenshot of the whole game screen. Across the top the strip gives Era 1, Week 1, Monday 14.00, 82 cr, charge 42 of 81 and the crew Branch 07 (ellis, mara, ox, len), with the hooter's notice that mara threw the Level 1 inset; below it are seven tabs from Docket to State of the Works. The docket shows the day sheet with a row each for YOU, mara, ox and len, the YOURS row for the front door and step with a button to post a want for grit, and offers for 22.00 ending in ox's slip with buttons to post it, send the crates or leave it. :::",
    ],
    "visit": [
        ":::figure book-visit-sheet.png | The day sheet after one posting. The 22.00 box holds a hold of grit carried home for the front door; the Tuesday 06.00 box is still open, and the offers under it are what could fill it: the Company's waybill if it is left open, a load for the Friday train, and ox's slip. | The day sheet for Monday of week 1. Its first column, 22.00, reads 'the front door and step, grit' beside YOU, with a CLEAR button, and the next column, TUE 06.00, is highlighted as open; mara is below on Level 1, ox is in the Offices and len is carrying for the wall and the train. Under it the YOURS row proposes carrying 2 plate off the Company's 17-B dock for 44 cr, and three offers for Tuesday 06.00 follow: left open at about 43 cr, the Friday train, and a cream slip from ox asking for 2 plate for a favour. :::",
        ":::figure book-visit-chit.png | The chit after the 22.00 whistle: what the posting did, 2 grit carried home from the gate for 36 cr, and how charge, credits and the store moved. | A small cream paper headed WHISTLE, Week 1, Monday 22.00, with a PUT IT AWAY button. Its rows read: posting, TIN OPENER carried 2 grit home from the gate, 36 cr laid out, now in the store for the front door and step; charge 42 to 69; credits 82 cr to 46 cr; store 0 crates to 2; posted, 7 notices, 2 naming you. :::",
        ":::video clip-whistle.mp4 | Three whistles sounded on the docket, from Thursday 06.00 to Friday 06.00 of week 1. After the first, the crew's offer of a hold of windings to the 12-B bin is posted; at each whistle the chit drops, the date moves on a shift and the Shift Report is rewritten. Eighteen seconds, no sound. | Screen recording of the docket. The whistle button is pressed three times; each time a cream chit appears at the top right saying what the machine carried and what it paid, and the date in the strip moves from Thursday 06.00 to 14.00, 22.00 and Friday 06.00. Between the first and second whistles the POST IT button on the YOUR CREW offer is pressed and the posting appears in the day sheet. | clip-whistle-poster.jpg :::",
    ],
    "goals": [
        ":::figure book-goals-pin.png | A pinned room on the day sheet in week 5. YOURS names the glasshouse and what it still lacks in crates and credits, and lays out the ways to the next crates with what each costs: a want posted, the gate, the town's posting, or a slip to greta, who holds 4. | The day sheet for Monday of week 5, with all three of the resident's boxes open and len down for a hearing on Line 23-B at 22.00. The YOURS row reads 'The glasshouse: 0 of 4 lenses, 0 of 2 coolant, 0 of 2 plate in store, 290 of 290 cr', proposes a want for 2 coolant with 76 cr put up, and lists the other ways with their costs. A yellow button at the right reads POST THE WANT, COOLANT. :::",
        ":::figure book-goals-house.png | The house once the front door and step is fitted. On Gasworks Row ellis's door at No. 2 is painted in the street's yellow; the mantelpiece holds a waybill, a kill plate and a desk lamp; under ROOMS the front door is marked FITTED. | A drawing of four brick houses in a row, numbered 1 to 4 and labelled mara, ellis (you), ox and len, with No. 2 the only one with a yellow door and a white step. Below it a dark front room shows three things on a mantelpiece, labelled Waybill, Kill plate and desk lamp. At the foot, the ROOMS panel lists Front door and step with a green FITTED tag and a fold for the other rooms. :::",
    ],
    "lines": [
        ":::figure book-lines-yard.png | The yard on the night Branch 07 took Line 7-B. The docket says whose the line is and which machine keeps it; below, a hearing is posted for Friday 14.00, Branch 36's claim on Line 17-A, with the Tote's prices on its row. | Screenshot of the yard at Tuesday 22.00 of week 1. The hooter reads that Branch 07 took Line 7-B from the Company's gang and TIN OPENER won in 0:30. The DOCKET panel says Line 7-B is your crew's, heard Tuesdays 22.00, with a button to stand TIN OPENER down; YOUR MACHINE shows TIN OPENER, a saw, on the bench; and under HEARINGS POSTED one row gives Friday 14.00, Line 17-A, Branch 36 claiming against GANGER 17A, with pool buttons for each machine. :::",
        ":::figure book-lines-claim.png | The claim form for Line 7-B: the holder, when it is heard, the machine filed, the charge and the fee, with the form guide at 78% and a button for each crew-mate who could stand their machine in its place. | A dialog headed CLAIM ON LINE 7-B holding a ruled cream form: holder Company gang, Class B ram; heard Tuesday 22.00; docket closes today 22.00; filed with TIN OPENER, saw, 58 of 60 points; charge 12; transfer fee waived as the crew's free claim this week. Below it are buttons to ask nobody, mara (BRADAWL, form 82%), ox (SPARE KEY, 63%) or len (FLATIRON, 82%), and a yellow button reading SEAL AND FILE (12 CHARGE, NO FEE). :::",
        ":::figure book-lines-hearing.png | The hearing for Line 7-B at 11 seconds of 180, watched from the yard: TIN OPENER, a saw, against GANGER 7B, the Company's Class B ram. The bars at the top are each machine's condition, and the line under the floor is the last telling blow. | A dialog headed HEARING, LINE 7-B shows a square arena from above, with a hazard-striped pit at the top marked PIT 19, two saw strips at the sides, a pad in the middle and a row of vents, one of them glowing. The yellow TIN OPENER and the blue GANGER 7B are close together near the vents. Above, TIN OPENER's bar stands at 83% and GANGER 7B's at 74%, with the clock at 011 of 180 at double speed; below, the log reads 'TIN OPENER hurts GANGER 7B with the shove into the wall, a critical', over speed buttons and SKIP TO END. :::",
        ":::video clip-hearing.mp4 | The same hearing from the bell to the result, at double speed. GANGER 7B goes into the pit at 30 seconds and TIN OPENER is the last machine standing. Twenty-one seconds, no sound. | Screen recording of the hearing for Line 7-B. The two machines meet near the vents, the saws rise and fall, TIN OPENER shoves the ram into a wall, and the pit opens; GANGER 7B falls in at 30 seconds and a result panel names TIN OPENER the winner with 36 per cent of its condition left. | clip-hearing-poster.jpg :::",
    ],
    "trade": [
        ":::figure book-trade-board.png | The whole board on the Friday morning of week 1: every offer for an open box by asker, from the Company's waybills to the crew's dock and the Fire Station, and under them each posting as it was settled, with its place on the call and what it paid. | A dialog headed THE WHOLE BOARD. A cream sheet for the 14.00 box lists six Company waybills of 34 to 40 cr, the crew's 7-B dock with a hold of windings to the 12-B bin for 42 cr, and the Fire Station wanting 7 grit, each with a POST button. Below, a table headed YOUR POSTINGS, AS SETTLED gives six whistles from Monday 14.00 to Friday 06.00 with what TIN OPENER carried, its place on the call from 24th to 13th, and the pay, mostly 40 cr and once 44 cr out for plate brought home. :::",
    ],
    "town": [
        ":::figure book-town-wall.png | The wall at Gatehouse on the Monday of week 5. Three schemes stand, the Fire Station, the Baths and the Railway Halt, each with the name plate of its largest holder; the Rope Walk is under scaffold at 10 of 43 crates, coloured by the crews that placed them, and the other fifteen are outlines. | A drawing of a wall in three tiers, upper, middle and lower, with nineteen plots. The Fire Station with its clock (plate: mott), the Baths (plate: june) and the Railway Halt (plate: nell) are drawn in brick and stone; the Rope Walk at the upper left is a scaffold with a few coloured crates in it; the rest are faint dotted outlines with their names. A legend below gives each of the six streets' colours. :::",
        ":::figure book-town-roll.png | The Rope Walk's roll for the same week: 43 crates cut for 17 hands at 3 a share. Each name shows its share placed or held for it to Thursday 22.00; a name left off Monday's cut, mostly a resident whose lamp is out, leaves a share open to anyone. | A cream ruled sheet headed THE ROLL, WHO BUILDS THIS WEEK, with the line 'ROPE WALK, plan 60 crates. Cut for 17 hands: 43 crates, 3 a share.' Twenty-four names follow, one a row: tab has 2 of 3 and dot 3 of 3 placed on Monday 06.00, most read '0 of 3, held for him (or her) to Thursday 22.00', and pim, mara, greta, hal, mott and enid are not on Monday's cut, with the date their lamp went out. The last row says that from Friday 06.00 any resident may give one share more. :::",
    ],
    "neighbours": [
        ":::figure book-neighbours-card.png | ox's resident's card, opened from the day sheet on the Monday of week 2. BETWEEN YOU, seen only by the two of them, shows the favour ox owes, the stamp and the slip answered; below are ox's machine, trade and pin and the record of the era. | A cream card headed PERSONNEL, RESIDENT'S CARD, GATEHOUSE, for OX of Branch 07, lamp lit, tagged YOUR CREW. The BETWEEN YOU rows read: ox owes you 1 favour, ox's on yours: 1 Obliged, 1 slip answered between you, and Fire Station: ox's crates stand beside yours. Below are ox's machine SPARE KEY, a pneumatic hammer of 51 of 60 points, his trade as night clerk, his bets at the Tote and a dated list of his nights in the Offices. :::",
        ":::figure book-neighbours-report.png | The Shift Report after a slip was answered. Under YOURS it says len sent 4 lenses on the slip, and ABOUT YOU enters the gift in the ledger at the gate, with a stamp beside it to thank len with. | A cream panel headed SHIFT REPORT, Week 5, Mon 14.00. The YOURS lines read that TIN OPENER carried at the gate for 40 cr and that len sent you 4 lenses on your slip, giving 4 of 4 lenses for the glasshouse. Under ABOUT YOU the line 'Given: 4 lenses from len (Branch 07) to you, on a slip' has a small COMMENDED button at its right, and the hooter line below tells of a strongroom opened by ada. :::",
    ],
    "deep": [
        ":::figure book-deep-plan.png | Level 1, the Old Stores, on a first descent. On the left the section of No. 2 Shaft, its twelve levels in four bands with the lower three bands sealed to later weeks; on the right the plan as far as it is charted, with the cab one chamber in, a face ahead in the racking aisle and uncharted chambers marked by what the lamp makes out. | A green banner reads LEVEL 1, THE OLD STORES, inhabitants posted Class A, with two IN FORCE notes about the cage. At the left a column lists levels 1 to 12 with class letters A to H, grouped as the Old Stores, the Wet Levels, the Hot End and the Old Workings, the last three marked sealed to weeks 3, 5 and 6. At the right a grid plan shows the landing, the yellow CAB at the dead conveyor, a diamond marked A in the racking aisle, the sorting floor and the inset, with dashed boxes holding question marks and labels such as 'a chalk arrow', 'a lit hatch' and 'dust'. :::",
        ":::figure book-deep-face.png | A resident's first face, on Level 1 at beat 2, with the floor waiting on an order. The lamp says what THE STORES GANGER means to do if nothing is said, the strip under it gives the first face's advice, and the orders are listed below. | On the left a floor plan seen from above: a striped pit, live plates, two cutters, a kick plate and a row of burners, with the yellow TIN OPENER and the red STORES GANGER close together at the lower left and a dotted track for the Ganger. On the right the condition of both machines, 98% and 76%; the lamp's reading of the coming beat; a yellow-bordered strip headed YOUR FIRST FACE advising to say nothing this beat; and buttons for the lamp and for the calls PRESS, TO ME and HOLD. :::",
        ":::video clip-face.mp4 | The same face from beat 2 to the end. Each beat runs five seconds after its order; a press at beat 4 puts THE STORES GANGER out at 0:18 and the face is won. Twenty-one seconds, no sound. | Screen recording of the face. The floor runs for a beat, stops and waits, and the advice strip changes; at beats 3 and 4 the PRESS order is given, the burners flare and the Ganger's bar falls from 76% to 16%. A panel then reads THE FACE IS YOURS: the Company's machines are out at 0:18, beat 4, and TIN OPENER leaves the floor at 91% condition. | clip-face-poster.jpg :::",
    ],
    "offices": [
        ":::figure book-offices-night.png | A night in Enquiries, turn 2 in the general office. The watchman is in room 4 on his round toward the lift, and under each room the plan says in how many ticks he is due there; the time card at the foot has 10 boxes left. | A green bar reads ENQUIRIES, GROUND FLOOR, GENERAL OFFICE, ROOM 1 OF 7, TURN 2, CHARGE SPENT 8, and a line below places the watchman in room 4, three rooms away, walking outward toward the lift. A first-visit strip explains the time card, the watchman and the tube. Beneath, a row of rooms from 0 Lift Landing to 6 Back Office shows the resident marked YOU in room 1, the watchman's lamp in room 4 with a dashed arrow, what each room holds in credits, and a time card of boxes with two filled. :::",
    ],
    "tote": [
        ":::figure book-tote-grandstand.png | The Grandstand with a bet on the betting slip: 42 cr on MANGLE at an early price of 6/1, in an exhibition on the town ground, a single returning 294 cr. The board on the left lists the coming fights with each machine's early price and pool. | A dialog headed THE GRANDSTAND with tabs for the board, your bets, neighbours and results. The board lists Wednesday 14.00 and 22.00 exhibitions with BACK SCRATCHER, MANGLE, SLOW KETTLE and DRAUGHT EXCLUDER, each with form boxes, an early price where there is one and a POOL button. At the right the BETTING SLIP holds MANGLE at 6/1 with a stake of 42, a cream receipt reading 'Single, 42 cr at 6/1, returns 294 cr if it comes in', and a yellow button to strike it. :::",
    ],
    "progress": [
        ":::figure book-progress-tickets.png | The ticket office with the Lampman's trade carried. The book of tickets shows what is carried and what is struck; under it is the first Lampman ticket, Trimming, with its practical, where it is sat and its fee of 2 brass. | Screenshot of THE TICKET OFFICE. A cream book headed BOOK OF TICKETS, FORM T.1, KEPT THROUGH THE AUDIT gives holder ellis, Branch 07; carried 1 of 3, Lampman; tickets struck 0; in hand 2 brass. Below, a panel headed LAMPMAN, tagged CARRIED, describes I. Trimming, a view marked OPEN, with its practical: in one descent on Level 1, enter ten chambers, win a face and signal the winder. :::",
    ],
    "knockon": [
        ":::figure book-knockon-state.png | The State of the Works in week 5. The ledger gives the mains as the town's vote has set them and three strays abroad, each with who woke it and where it is; under it the stores conveyor's panel offers the week's say. | Screenshot headed STATE OF THE WORKS. A cream ledger for Era 1, Week 5 lists the mains (the conveyor to the gate, the pumps on the levels, the dampers and shutters with the Company) and, under ABROAD, the strays LAST ORDERS and WHITWORTH woken by dot and denned beside held lines, and COLD CHISEL walking up from Level 4. Below, THE MAINS panel explains the weekly count and shows the stores conveyor set to the gate by a vote of 6 to 3, with two buttons to give a say. :::",
    ],
    "screens": [
        ":::figure book-screens-phone.png | The docket at 390 pixels wide, as on a phone, at the top and scrolled down to the offers. The strip folds to three rows over a full-width whistle button, and once scrolled only the button and the hooter stay; the day sheet's cells are cut short, and the seven places move to a bar along the foot. | Two tall narrow screenshots side by side. The left one shows THE WORKS, the date, credits 140 cr and charge 54 of 81 above a full-width SOUND THE WHISTLE button and the hooter, then the day sheet with its four rows of truncated cells, YOURS with a PIN ONE button and the offers for 22.00. The right one is scrolled down to the offers and ox's slip with its three buttons, with the whistle button and hooter pinned at the top; along the bottom of both a bar of seven icons reads DOCKET, YARD, TOWN, DEEP, OFFICES, TICKETS and STATE. :::",
    ],
    "atlas": [
        ":::figure book-atlas-audit.png | The Audit's panel in the yard on the Tuesday of week 8, with the town holding 7 of 12 lines. Each row is a Company claim with its unit, what stands for the line and at what form, and whether the resident's machine may stand instead for 9 charge; below are the lines the Audit has taken, to take back. | A panel headed THE AUDIT: THE TOWN HOLDS 7 OF 12 LINES. A table lists five claims from today 14.00 to Wednesday 06.00, such as AUDIT UNIT 26, a Class D grabber, against Line 12-C, where TIN OPENER stands at 95%, and two rows with yellow buttons reading STAND TIN OPENER (9 CHARGE) at form 100%. Below, THE COMPANY'S LINES, TO TAKE BACK FOR THE TOWN lists 7-A, 7-B, 12-A and 17-B with TAKE IT BACK buttons. :::",
        ":::figure book-atlas-gates.png | The town's picture at the last whistle of Era 1. The town went into the Audit with 9 lines and held 3 at the gates; the picture says what the resident kept and lost, then lists each line, who held it at the gates and whose machines stood for it. | A yellow banner reads THE GATES ARE SHUT: ERA 1, over a panel headed THE TOWN'S PICTURE, ERA 1. It opens 'Era 1. 3 of 12 lines held at the gates', then rows for the resident: none of the crew's lines at the gates, 924 cr and 3 crates cancelled, 4 pieces of kit kept. A table follows with lines 7-C, 17-A and 17-B held by Branches 36, 23 and 31, and 7-A, 7-B and 12-A taken by the Audit, with the machines that stood for each. :::",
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
