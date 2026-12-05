"""
The Offices: paper model, sixth cut. Playable as text.

What changed from the fifth cut, and why:
  - the time card measures time: every turn played fills a box and so does every room walked into (walking was free and unlimited).
  - a turn spent only keeping out of the watchman's sight still costs no charge, but it is a turn and fills a box.
  - overtime replaces the escort. With a full card you can walk but not play, and the watchman leaves his round and walks to you,
    a room a tick. Reach a lift first and you keep everything; if he reaches you, you are shown out.
  - a noise brings him to listen for one tick, not two; the screen counts the ticks he will stay where he is.
  - papers are marked p and other things the tube takes t; `tube` says what would not go and why.
  - a stamp or punch card found with both pockets full goes to a free hand.
  - a bare name takes the dearer of two articles of the same name; `name (17)` picks by worth everywhere.
  - walking back into a room puts you at the door you came through; what lamp 5 shows of the next room stays known.

  python3 offices6.py new   S <seed> name=tender[,name=tender]     start a visit
  python3 offices6.py join  S name=tender                          another crew member arrives at the lift
  python3 offices6.py show  S [name]                               the room that person is in
  python3 offices6.py plan  S plan.txt                             one turn, for the people in one room
  python3 offices6.py go    S name[,name] on N [key] | back        move
  python3 offices6.py do    S name <free action>                   see OFFICES-RULES-6.md
  python3 offices6.py smoke [runs]                                 random play, to catch crashes
"""
from __future__ import annotations
import json, random, sys, copy

COST = [0, 1, 3, 6, 10, 15]
PARTS = ("frame", "plating", "motors", "lamp", "tread", "fitting")
TENDERS = {
    #            carry      plating      force       lamp     silent acts   tool uses
    "trolley": dict(frame=2, plating=1, motors=1, lamp=1, tread=1, fitting=0, tool=None),
    "porter":  dict(frame=4, plating=2, motors=3, lamp=1, tread=1, fitting=1, tool="jack"),
    "sneak":   dict(frame=1, plating=1, motors=1, lamp=4, tread=3, fitting=2, tool="saw"),
    "fixer":   dict(frame=2, plating=1, motors=2, lamp=2, tread=2, fitting=3, tool="saw"),
    "lantern": dict(frame=2, plating=2, motors=1, lamp=5, tread=1, fitting=1, tool="horn"),
    "shover":  dict(frame=1, plating=3, motors=4, lamp=1, tread=0, fitting=2, tool="jack"),
    "herald":  dict(frame=2, plating=1, motors=2, lamp=2, tread=2, fitting=3, tool="horn"),
}
for _n, _t in TENDERS.items():
    _t["cost"] = sum(COST[_t[k]] for k in PARTS)
    assert _t["cost"] <= 30, (_n, _t["cost"])
CARD, CLOCK_ADDS, TUBE, HANDS, POCKETS, SHELF = 12, 5, 3, 2, 2, 4
LIFTS = (0, 3)            # the landings
LISTEN, HORN_LISTEN = 1, 2   # ticks the watchman stays in a room he was called to by a noise, by a horn
CH_IN, CH_ROOM, CH_AGAIN = 6, 2, 1
HAUL = 25                 # what a charge earns hauling: the benchmark
VALUE = 0.75              # article values: the third cut was 1.0, the fourth 0.5, the fifth 0.7
WAGE = 0.7                # wage packets: the fifth cut was 1.0
ROUGH = 1 / 3             # chance, each turn, that one machine in a room runs rough
LAMP_ROUGH, LAMP_FIRST, LAMP_ALL, LAMP_NEXT = 2, 3, 4, 5
STRICT_COVER = False      # True: with the watchman in the room, anyone out of cover is seen wherever his torch is
GETTING_IN = "seen"       # the beat you get into cover: "seen" if his torch is on that spot; "safe" hidden at once; "open" still in plain view
USES = {"saw": "cuts", "jack": "lifts", "horn": "blasts"}
VERBS = ("read", "search", "operate", "stamp", "sign", "take", "shoulder", "feed", "hide", "stay", "help")
BOT_VERBS = ("shield", "hold", "force", "tool", "carry", "lift")
ROOM_NAMES = {("landing", 0): "lift landing", ("landing", 3): "second landing", ("corridor", 1): "post corridor", ("office", 1): "general office",
              ("office", 2): "accounts office", ("corridor", 4): "long corridor", ("office", 4): "typing office", ("office", 5): "drawing office",
              ("back office", 6): "back office", ("store", 7): "stationery store"}
COVERS = {"landing": [("coat cupboard", 1), ("parcel hamper", 2)], "corridor": [("broom cupboard", 1), ("laundry hamper", 2)],
          "office": [("kneehole desk", 2), ("stationery cupboard", 1)], "store": [("packing case", 2), ("dust sheet", 1)],
          "back office": [("window curtains", 4), ("leather settee", 1)]}

def art(rng, tier, mult=1.0):
    def v(a, b): return int(rng.randint(a, b) * mult * VALUE)
    T = {
        "cash":      lambda: dict(name="petty cash", value=v(12, 28), hands=1, tube=False, paper=False),
        "small":     lambda: dict(name=rng.choice(["stationery", "punch tape", "tin of tea"]), value=v(15, 35), hands=1, tube=True, paper=False),
        "stamp":     lambda: dict(name="stamp", value=5, hands=0, tube=True, paper=False),
        "card":      lambda: dict(name="punch card", value=5, hands=0, tube=True, paper=False),
        "document":  lambda: dict(name=rng.choice(["timetable fragment", "routing slip", "sign table", "ledger page"]), value=v(75, 125), hands=1, tube=True, paper=True),
        "blueprint": lambda: dict(name="blueprint", value=v(110, 170), hands=1, tube=True, paper=True),
        "furniture": lambda: dict(name=rng.choice(["desk lamp", "hat stand", "wall clock", "brass inkstand"]), value=v(85, 135), hands=1, tube=False, paper=False),
        "form":      lambda: dict(name=rng.choice(["form T-4 (re-timing)", "form A-9 (stocktake)", "form S-1 (survey)"]), value=v(60, 90), hands=1, tube=True, paper=True),
        "prize":     lambda: dict(name=rng.choice(["Chairman's portrait", "great ledger", "boardroom clock"]), value=v(600, 800), hands=2, tube=False, paper=False),
    }
    a = T[tier](); a["id"] = rng.randrange(10 ** 6); return a

def machine(rng, name, kind, beat, push):
    rnd = [rng.choice(beat) for _ in range(3)]
    return dict(t="machine", name=name, kind=kind, round=rnd, push=push, gone=False)

def box(name, spot, layers, wants=None, brute=None, wage=0):
    """wants: list from clock, stamp, two. brute: dict(cut=uses) or dict(force=n). A seal that wants two signatures holds a wage packet."""
    return dict(t="box", name=name, spot=spot, layers=layers, searched=0, wants=wants or [], brute=brute or {}, open=not wants,
                sigs=[], stamped=None, by=[], cuts=0, wage=wage if wants and "two" in wants else 0, paid=False)

def gen_room(rng, kind, wing, slot):
    m = 1.0 + 0.5 * wing
    r = dict(kind=kind, name=ROOM_NAMES[(kind, slot)], things=[], floor=[], exits=[], door=None, dark=False, cover=[], rough=None)
    T = r["things"]
    if kind == "landing":
        r["spots"] = ["stairhead", "lobby", "tube"]
        r["shelf"] = []
    elif kind == "corridor":
        r["spots"] = ["near end", "middle", "far end"]
        T.append(machine(rng, "mail cart", "knock", [0, 1, 2], 2))
        T.append(dict(t="read", name="cart timetable", spot=0, of="mail cart", read=False))
        T.append(box("pigeonholes", 1, [[art(rng, rng.choice(["small", "cash", "stamp", "card"]), m)]]))
        T.append(box("mail sack", 2, [[art(rng, rng.choice(["document", "form", "small"]), m)]]))
        if rng.random() < 0.5:
            r["door"] = dict(force=rng.randint(2, 3), key=True)
            T[2]["layers"][0].append(dict(name="door key", value=0, hands=0, tube=False, paper=False, id=rng.randrange(10 ** 6), door=True))
    elif kind == "office":
        r["spots"] = ["door", "aisle", "desks", "far wall"]
        r["dark"] = rng.random() < 0.25
        T.append(machine(rng, "floor polisher", "knock", [1, 2, 3], 2))
        T.append(dict(t="read", name="desk diary", spot=2, of="floor polisher", read=False))
        T.append(box("desks", 2, [[art(rng, rng.choice(["cash", "small", "stamp", "card"]), m)]]))
        T.append(box("filing cabinet", 3, [[art(rng, "small", m)], [art(rng, rng.choice(["document", "document", "blueprint", "form"]), m)]]))
        if rng.random() < 0.5:
            T.append(machine(rng, "shredder", "take", [2, 3], 3))
            T.append(dict(t="read", name="shredder log", spot=1, of="shredder", read=False))
        if rng.random() < 0.6:
            wants = rng.choice([["stamp"], ["two"], ["two"]])
            brute = rng.choice([dict(cut=1), dict(force=rng.randint(3, 4))])
            wage = int(rng.randint(40, 70) * m * WAGE)
            T.append(box("strongbox", 3, [[art(rng, rng.choice(["document", "blueprint", "furniture"]), m)]], wants, brute, wage))
        T.append(box("side cabinet", 1, [[art(rng, rng.choice(["small", "furniture", "document"]), m)]]))
        if rng.random() < 0.5:
            r["door"] = dict(force=rng.randint(2, 4), key=True)
            T[3]["layers"][1].append(dict(name="door key", value=0, hands=0, tube=False, paper=False, id=rng.randrange(10 ** 6), door=True))
    elif kind == "store":
        r["spots"] = ["door", "shelves", "back"]
        T.append(machine(rng, "franking machine", "knock", [1, 2], 3))
        T.append(dict(t="read", name="service card", spot=0, of="franking machine", read=False))
        T.append(box("shelves", 1, [[art(rng, "stamp"), art(rng, "card")]]))
        T.append(box("crate", 2, [[art(rng, "small", m)], [art(rng, rng.choice(["furniture", "document", "form"]), m)]]))
    elif kind == "back office":
        r["spots"] = ["door", "aisle", "desk", "strongroom", "window"]
        T.append(machine(rng, "floor polisher", "knock", [1, 2], 2))
        T.append(machine(rng, "commissionaire", "shut", [3, 3, 4], 4))
        T.append(dict(t="read", name="desk diary", spot=2, of="floor polisher", read=False))
        T.append(dict(t="read", name="duty roster", spot=1, of="commissionaire", read=False))
        T.append(dict(t="clock", name="time clock", spot=1, punched=[]))
        T.append(box("strongroom", 3, [[art(rng, "prize"), art(rng, rng.choice(["blueprint", "form"]), 2.0)]], ["clock", "stamp", "two"], dict(cut=2), int(rng.randint(160, 240) * WAGE)))
        T.append(box("director's desk", 2, [[art(rng, "cash", m)], [art(rng, rng.choice(["document", "blueprint"]), m)]]))
        T.append(box("plan chest", 4, [[art(rng, "blueprint", m)]]))
    two = rng.random() < 0.5
    if slot != 0: r["cover"] = [dict(name=n, spot=sp) for n, sp in COVERS[kind][:2 if two else 1]]
    return r

def gen_department(seed):
    rng = random.Random(seed)
    plan = [("landing", 0), (rng.choice(["corridor", "office"]), 0), ("office", 0), ("landing", 1),
            (rng.choice(["corridor", "office"]), 1), ("office", 1), ("back office", 2), ("store", 0)]
    rooms = [gen_room(rng, k, w, i) for i, (k, w) in enumerate(plan)]
    for i in range(6): rooms[i]["exits"].append(i + 1)
    rooms[2]["exits"].append(7)
    for i in range(1, 7): rooms[i]["back"] = i - 1
    rooms[7]["back"] = 2
    keys = []
    for i, r in enumerate(rooms):
        for t in r["things"]:
            if t["t"] != "box": continue
            for layer in t["layers"]:
                for a in layer:
                    if a["name"] == "door key": a["door"] = i; keys.append((i, layer, a))
    for i, layer, a in keys:
        # a key may be kept in the room before its door, or in the store if that room is a landing; never somewhere beyond its own door
        if rng.random() < 0.5 and rooms[i]["door"] is not None and i != 1:
            layer.remove(a)
            pi = i - 1 if rooms[i - 1]["kind"] != "landing" else 7
            target = [x for x in rooms[pi]["things"] if x["t"] == "box"][0]
            target["layers"][-1].append(a); rooms[i]["door"]["elsewhere"] = pi
    for r in rooms:
        tot = sum(a["value"] for t in r["things"] if t["t"] == "box" for layer in t["layers"] for a in layer)
        r["listed"] = int(round(tot / 50.0) * 50)
    return rooms

def new_person(name, tender):
    t = copy.deepcopy(TENDERS[tender]); t.update(name=tender, took=0, load=[], uses=t["fitting"], silent=t["tread"])
    return dict(name=name, room=0, spot=0, cover=None, hands=[], pockets=[], sent=[], wages=0, charge=CH_IN, boxes=CARD, out=None, tender=t,
                entered=[0], tubed={}, clocked=[], turns_in={}, turns=0, walks=0, over=False, over_walks=0)

def new_state(seed, party):
    s = dict(seed=seed, rooms=gen_department(seed), people=[new_person(n, t) for n, t in party], ring=[], passkeys=0, watch=6, dir=-1, rest=0,
             divert=None, wait=0, wm_round=[0, 0, 0], book=False, known={}, rc=0, seen=[0], hunt=[], home=None,
             stats=dict(wm_person_turns=0, hide_fail=0, caught=0, overtime=0, over_caught=0))
    for i in range(len(s["rooms"])): roll_rough(s, i)
    lamp_sees(s, 0)
    return s

def P(s, name): return next(p for p in s["people"] if p["name"] == name)
def here(s, idx): return [p for p in s["people"] if p["out"] is None and p["room"] == idx]
def rng_for(s): s["rc"] += 1; return random.Random(s["seed"] * 7919 + s["rc"])
def lamp_in(s, idx): return max([p["tender"]["lamp"] for p in here(s, idx)] or [0])
def wm_in(s, idx): return s["watch"] == idx and idx != 0
def held_up(s, idx):
    """While the watchman is in a room with somebody, the next thing to happen is a turn in that room. Returns the refusal, or None."""
    w = s["watch"]
    if w in (0, idx) or not here(s, w): return None
    return f"The watchman is in room {w} with {' and '.join(p['name'] for p in here(s, w))}. Nothing else moves until a turn has been played in that room."
def at_the(room, i): return "the " + room["spots"][max(0, min(i, len(room["spots"]) - 1))]
def live_machines(room): return [m for m in room["things"] if m["t"] == "machine" and not m["gone"]]

def path(a, b):
    """rooms from a to b along the row; the store (7) hangs off room 2."""
    if a == b: return [a]
    out = [a]; cur = a
    while cur != b:
        if cur == 7: cur = 2
        elif b == 7 and cur == 2: cur = 7
        else:
            tgt = 2 if b == 7 else b
            cur += 1 if tgt > cur else -1
        out.append(cur)
    return out

def roll_rough(s, idx):
    """Rolled once a turn, ahead of the plan: which machine in this room, if any, will be a spot off its round on one beat."""
    room = s["rooms"][idx]; ms = live_machines(room); r = rng_for(s)
    room["rough"] = r.choice(ms)["name"] if ms and r.random() < ROUGH else None

def lamp_sees(s, idx):
    """What the best lamp in room idx shows is written down for the crew: lamp 3 the first machine's round, lamp 4 all of them,
    lamp 5 also the rounds in the rooms next door. It stays known until a noise in that room puts it out of date."""
    lamp = lamp_in(s, idx)
    def learn(j, only_first):
        for nm, m in enumerate(live_machines(s["rooms"][j])):
            if nm == 0 or not only_first:
                for cc, sp in enumerate(m["round"]): s["known"][f"{j}:{m['name']}:c{cc}"] = sp
    if lamp >= LAMP_FIRST: learn(idx, lamp < LAMP_ALL)
    if lamp >= LAMP_NEXT:
        for j in s["rooms"][idx]["exits"]: learn(j, False)

def hunted(s):
    """The person on overtime the watchman is walking to: the one whose card filled first and who is still inside. None if nobody."""
    return next((p for n in s.get("hunt", []) for p in s["people"] if p["name"] == n and p["out"] is None), None)

def lift_walks(s, idx):
    """Walks from room idx to each lift, nearest first: [(walks, lift room, way open)]. A shut door on the way on makes a way not open."""
    out = []
    for L in LIFTS:
        pth = path(idx, L)
        shut = any(s["rooms"][a]["door"] is not None and b in s["rooms"][a]["exits"] and b != 7 and not any(k["door"] == a for k in s["ring"]) for a, b in zip(pth, pth[1:]))
        out.append((len(pth) - 1, L, not shut))
    return sorted(out, key=lambda x: (not x[2], x[0]))

def walks_out(s, idx):
    """boxes needed to walk from room idx to the nearest lift by a way that is open"""
    return next((w for w, L, ok in lift_walks(s, idx) if ok), 99)

def noise(s, idx, who, out, amount=1, tender=None, spot=None):
    """A loud thing in room idx. A tender's tread swallows some. The rest turns the watchman toward it and puts the machines out of step."""
    for _ in range(amount):
        if tender is not None and tender["silent"] > 0:
            tender["silent"] -= 1; out.append(f"      (quietly: {tender['name']} has tread {tender['silent']} left)"); continue
        for m in live_machines(s["rooms"][idx]):
            m["round"] = m["round"][-1:] + m["round"][:-1]
            for k in [k for k in s["known"] if k.startswith(f"{idx}:{m['name']}:")]: del s["known"][k]
            for t in s["rooms"][idx]["things"]:
                if t["t"] == "read" and t["of"] == m["name"]: t["read"] = False
        live = s.get("_wm"); after = hunted(s)
        if live is not None and s["watch"] == idx:
            for cc in range(s["_c"] + 1, 3): live[cc] = spot if spot is not None else live[cc]
            out.append("      LOUD, with the watchman in the room. His torch swings to where the noise came from. The machines here change step.")
        elif after is not None:
            out.append(f"      LOUD. The watchman ({wm_where(s)}) is looking for {after['name']} and does not turn for it. The machines here change step: what you knew of their rounds is out of date.")
        elif s.get("divert") == idx and s["watch"] != idx:
            s["wait"] = LISTEN
            out.append(f"      LOUD. The watchman ({wm_where(s)}) is already on his way here. The machines here change step: what you knew of their rounds is out of date.")
        else:
            s["divert"] = idx; s["wait"] = LISTEN
            out.append(f"      LOUD. The watchman ({wm_where(s)}) leaves his round and heads this way, to listen for {num(LISTEN, 'tick')}. The machines here change step: what you knew of their rounds is out of date.")

def wm_where(s):
    if s["watch"] == 0: return "on the lift landing" if hunted(s) is not None or s.get("home") else "in his cubby by the lift"
    return f"in room {s['watch']}"

def over_out(s, p, out, how):
    """The watchman has reached somebody whose card is full: shown out. Wages and what went up the tube are kept; what was in hand falls."""
    room = s["rooms"][p["room"]]; p["out"] = "shown out"; p["cover"] = None; s["stats"]["caught"] += 1; s["stats"]["over_caught"] += 1
    for a in p["hands"]: a["spot"] = p["spot"]
    n = len(p["hands"]); room["floor"] += p["hands"]; p["hands"] = []
    out.append(f"   {how} {p['name']} is shown out, keeping only wages and what went up the tube." + (f" What {p['name']} held is on the floor of room {p['room']}." if n else ""))

def tick(s, out, moved=None):
    """Time passes: one tick for every turn played and every move between rooms. The watchman walks a room a tick: on his round,
    or to a noise, or (before anything else) to the person whose card has been full longest. moved: {name: the room they walked from}."""
    before = s["watch"]; moved = moved or {}; tgt = hunted(s); home = s.get("home"); word = "."
    if tgt is not None:                                  # overtime: he is looking for somebody, and nothing turns him
        s["divert"] = None; s["wait"] = 0
        if s["watch"] != tgt["room"]: s["watch"] = path(s["watch"], tgt["room"])[1]
        d = len(path(s["watch"], tgt["room"])) - 1
        word = f", looking for {tgt['name']}" + (f" ({num(d, 'room')} off)." if d else ".")
    elif s.get("divert") is not None:
        if s["watch"] != s["divert"]:
            s["watch"] = path(s["watch"], s["divert"])[1]
            word = f", coming toward the noise in room {s['divert']}." if s["watch"] != s["divert"] else f", and listens here for {num(s['wait'], 'tick')}."
        elif s["wait"] > 1: s["wait"] -= 1
        else: s["divert"] = None; s["wait"] = 0
    if tgt is None and s.get("divert") is None and s["watch"] == before:
        if home is not None and s["watch"] != home["room"]:              # after overtime: back to where his round had got to
            s["watch"] = path(s["watch"], home["room"])[1]
            if s["watch"] == home["room"]: s["dir"] = home["dir"]; s["home"] = None; word = ", back on his round."
            else: word = f", walking back to room {home['room']} to take up his round."
        else:
            if home is not None: s["dir"] = home["dir"]; s["home"] = None
            if s["watch"] == 7: s["watch"] = 2
            elif s["watch"] == 0 and s.get("rest", 0) > 0: s["rest"] -= 1          # a sit-down in the cubby
            else:
                nxt = s["watch"] + s["dir"]
                if nxt > 6: s["dir"] = -1; nxt = 5
                if nxt < 0: s["dir"] = 1; nxt = 1
                s["watch"] = nxt
                if nxt == 0: s["rest"] = 2
    if s["watch"] != before:
        r = rng_for(s); n = len(s["rooms"][s["watch"]]["spots"])
        s["wm_round"] = [r.randrange(n) for _ in range(3)]
        out.append(f"   The watchman walks on: now {wm_where(s)}" + word)
    live = [q for q in s["people"] if q["out"] is None]
    for q in [q for q in live if q["over"]]:              # he reaches somebody on overtime
        if q["room"] == s["watch"]:
            over_out(s, q, out, f"The watchman has come for {q['name']}, whose card is full, and finds {q['name']} in room {q['room']}.")
        elif moved.get(q["name"]) == s["watch"] and q["room"] == before:
            over_out(s, q, out, f"{q['name']}, on overtime, met the watchman in the doorway. He was looking for just such a person.")
    for q in [q for q in live if q["out"] is None and q["boxes"] <= 0 and not q["over"]]:      # a card filled on this tick
        q["over"] = True; s["hunt"].append(q["name"]); s["stats"]["overtime"] += 1
        if s.get("home") is None and hunted(s) is q: s["home"] = dict(room=s["watch"], dir=s["dir"]); s["rest"] = 0
        if wm_in(s, q["room"]):
            over_out(s, q, out, f"{q['name']}'s card is full, and the watchman is in the room.")
        else:
            d = len(path(s["watch"], q["room"])) - 1; w = walks_out(s, q["room"])
            out.append(f"   {q['name']}'s card is full: {q['name']} is ON OVERTIME, and can walk but not play a turn. The watchman ({wm_where(s)}) leaves his round to look for {q['name']}: "
                       + (f"he needs {num(d, 'tick')} to arrive. " if d else f"he is on this landing, and has {q['name']} at the next tick. ")
                       + ("Say `leave`: the lift is here." if w == 0 else f"The nearest lift is {num(w, 'walk')} away."))
    if hunted(s) is None: s["hunt"] = []

def mark(a): return " p" if a.get("paper") else " t" if a.get("tube") else ""      # p: paper (tubes; a shredder takes it). t: tubes, not paper
def worth(a): return f"{a['name']} ({a['value']}{mark(a)})" if a["value"] else a["name"]
def held(p): return sum(max(1, a["hands"]) for a in p["hands"])                     # a stamp or punch card held in a hand fills that hand
def carried(p): return p["hands"] + p["pockets"] + p["tender"]["load"]
def kind_of(a):
    """what an article is, for saying why it will not go up a tube"""
    if a["hands"] == 2: return "the prize"
    if a["name"] == "petty cash": return "cash"
    if a["name"] == "door key": return "a key"
    return "furniture" if not a["tube"] else "paper" if a["paper"] else "a small thing"
def room_for(p, a):
    """where an article would go if this person took it: 'pockets', 'hands', 'tender', or None"""
    if a["hands"] == 0: return "pockets" if len(p["pockets"]) < POCKETS else "hands" if held(p) < HANDS else None
    if held(p) + a["hands"] <= HANDS: return "hands"
    if a["hands"] == 1 and len(p["tender"]["load"]) < p["tender"]["frame"]: return "tender"
    return None
def pocket_thing(p, name):
    """a stamp or punch card to use: from a pocket first, then from a hand. Returns (where it is, the article) or (None, None)."""
    for src in (p["pockets"], p["hands"]):
        a = next((x for x in src if x["name"] == name), None)
        if a: return src, a
    return None, None

def pick_up(s, p, a, out, room):
    if a["name"] == "door key":
        s["ring"].append(a); out.append(f"      {p['name']} found the key to the far door of room {a['door']}. It goes on the crew's ring."); return True
    where = room_for(p, a); t = p["tender"]
    if where == "pockets": p["pockets"].append(a); out.append(f"      {p['name']} pocketed a {a['name']}."); return True
    if where == "hands" and a["hands"] == 0: p["hands"].append(a); out.append(f"      {p['name']} found a {a['name']} with both pockets full, and holds it in a hand."); return True
    if where == "hands": p["hands"].append(a); out.append(f"      {p['name']} picked up {worth(a)}."); return True
    if where == "tender": t["load"].append(a); out.append(f"      {p['name']} found {worth(a)} with no hand free; {t['name']} carries it."); return True
    room["floor"].append(a)
    out.append(f"      {p['name']} found " + (f"a {a['name']} with both pockets and both hands full" if a["hands"] == 0 else f"{worth(a)} and has no room for it") + ". It is on the floor."); return False

def round_text(room, m): return ", ".join(f"beat {c + 1} {room['spots'][sp]}" for c, sp in enumerate(m["round"]))

def canon(room, verb, target):
    """A target as typed, matched without regard to case, and by its first letters if that is enough to tell."""
    if target is None or verb in ("shield", "help", "take", "carry"): return target.strip() if target else None       # those name a person, a tender, or an article on the floor (see find_named)
    t = target.strip().lower()
    pools = dict(stay=[room["spots"]], hide=[[c["name"] for c in room["cover"]]])
    names = sum(pools.get(verb, []), []) + [x["name"] for x in room["things"]] + [c["name"] for c in room["cover"]] + room["spots"]
    for n in names:
        if n.lower() == t: return n
    if t.startswith("the "): t = t[4:]
    for n in names:
        if n.lower() == t: return n
    pre = [n for n in names if len(t) >= 3 and n.lower().startswith(t)]
    return pre[0] if pre and all(x == pre[0] for x in pre) else target.strip()

def clock_of(room): return next((t for t in room["things"] if t["t"] == "clock"), None)

def names_on(s, idx, bx):
    """everyone whose stamp, signature or clock punch is on this seal"""
    ck = clock_of(s["rooms"][idx]); out = list(bx["by"])
    if "clock" in bx["wants"] and ck:
        out += [n for n in ck["punched"] if n not in out]
    return out

def missing(s, idx, bx):
    m = []; ck = clock_of(s["rooms"][idx])
    if "clock" in bx["wants"] and not (ck and ck["punched"]): m.append("this room's time clock punched")
    if "stamp" in bx["wants"] and not bx["stamped"]: m.append("a stamp")
    if "two" in bx["wants"] and len(bx["sigs"]) < 2: m.append(f"two signatures (has {len(bx['sigs'])}; a stamp can stand for one of the two)")
    return m

def check_open(s, idx, bx, out):
    if not bx["open"] and not missing(s, idx, bx):
        bx["open"] = True; out.append(f"      The seal on the {bx['name']} has everything it needs. It opens.")
        if bx["wage"] and not bx["paid"]:
            who = names_on(s, idx, bx) or [None]; share = bx["wage"] // len(who); bx["paid"] = True
            for n in who:
                if n: P(s, n)["wages"] += share
            out.append(f"      Inside is a wage packet of {bx['wage']}: {share} to " + (" and ".join(n for n in who if n) if len(who) < 3 else "each of " + ", ".join(n for n in who if n)) + ", paid at once and safe whatever happens next.")

def broken_open(bx, out):
    bx["open"] = True
    if bx["wage"] and not bx["paid"]:
        bx["paid"] = True; out.append(f"      The wage packet in the {bx['name']} was made out to the names on a finished seal. With the seal broken it pays nobody.")

def shown_out(s, p, room, sp, out, doing=""):
    p["out"] = "shown out"; p["cover"] = None; s["stats"]["caught"] += 1
    for a in p["hands"]: a["spot"] = sp
    room["floor"] += p["hands"]; p["hands"] = []
    out.append(f"      The watchman's torch found {p['name']} at {at_the(room, sp)}{doing}. {p['name']} is shown out, keeping only wages and what went up the tube.")

def resolve(s, plans):
    """plans: {name: {"me": [(verb, target)]*3, "bot": (beat, verb, target) or None}}. Everyone in the room takes part; anyone not named hides."""
    idx = P(s, next(iter(plans)))["room"]; room = s["rooms"][idx]; things = room["things"]; out = []
    if held_up(s, idx): return ["   " + held_up(s, idx)]
    for q in here(s, idx):
        if q["name"] not in plans: plans[q["name"]] = dict(me=[("hide", None)] * 3, bot=None)
    crew = [P(s, n) for n in plans]
    assert all(p["room"] == idx and p["out"] is None for p in crew)
    aside = [p["name"] for p in crew if p["boxes"] <= 0]
    crew = [p for p in crew if p["boxes"] > 0]           # nobody plays a turn on a full card
    if not crew: return [f"   {' and '.join(aside)}: the card is full, and nobody plays a turn on a full card. No turn was played."]
    if aside: out.append(f"   ({', '.join(aside)}, on overtime, cannot play and stands aside.)")
    for p in crew:
        pl = plans[p["name"]]
        pl["me"] = [(v, canon(room, v, t)) for v, t in (list(pl.get("me") or []) + [("stay", None)] * 3)[:3]]
        b = pl.get("bot"); pl["bot"] = (b[0], b[1], canon(room, b[1], b[2])) if b else None
    by = {t["name"]: t for t in things}
    wm_here = wm_in(s, idx); free = []
    for p in crew:
        pl = plans[p["name"]]
        p["boxes"] -= 1; p["turns"] += 1                  # every turn fills a box, the free ones too
        if wm_here and not pl["bot"] and all(v in ("hide", "stay") for v, _ in pl["me"]): free.append(p["name"]); continue
        n = p["turns_in"].get(str(idx), 0)
        if n >= 1: p["charge"] += CH_AGAIN
        p["turns_in"][str(idx)] = n + 1
    wm = None
    if wm_here:
        wm = [min(x, len(room["spots"]) - 1) for x in list(s["wm_round"])[:3]]
        s["stats"]["wm_person_turns"] += len(crew)
        out.append("   THE NIGHT WATCHMAN IS IN THE ROOM.")
    s["_wm"] = wm
    dark = room["dark"] and lamp_in(s, idx) < 1
    rough = by.get(room.get("rough") or ""); rough_beat = rough_dir = None
    if rough is not None and not rough["gone"]:
        r = rng_for(s); rough_beat = r.randrange(3); rough_dir = r.choice([-1, 1])
    failed_hide = set()
    for c in range(3):
        s["_c"] = c
        out.append(f"   beat {c + 1}" + (f", the watchman's torch is on {at_the(room, wm[c])}" if wm is not None else ""))
        held_m = set(); shield = {}; stood = {}; took_any = set()
        for p in crew:                                   # tenders whose act is in place as the beat starts
            b = plans[p["name"]].get("bot"); t = p["tender"]
            if not b or b[0] != c: continue
            if b[1] == "lift":
                if wm is None: out.append(f"      {t['name']} has nobody to lift a key from: the watchman is not in the room.")
                elif t["silent"] > 0:
                    t["silent"] -= 1; s["passkeys"] += 1
                    out.append(f"      {t['name']} slipped a key off the watchman's ring as he turned (tread {t['silent']} left). It is a pass key: it opens any one door, once.")
                else:
                    for cc in range(c, 3): wm[cc] = p["spot"]
                    out.append(f"      {t['name']} reached for the watchman's keys with no tread left, and they jingled. His torch comes round to {at_the(room, p['spot'])}.")
            if b[1] == "shield":
                who = b[2] or p["name"]
                if not any(q["name"] == who and q["out"] is None for q in crew): out.append(f"      ({t['name']}: there is nobody called '{who}' in this turn to shield.)")
                elif t["took"] < t["plating"]: shield[who] = t; stood[who] = t
                else: out.append(f"      {t['name']} has no plating left and will not stand in front of anything else.")
            if b[1] == "hold" and b[2] in by and by[b[2]]["t"] == "machine":
                m = by[b[2]]
                if t["took"] >= t["plating"] and t["motors"] <= m["push"]: out.append(f"      {t['name']} has no plating left and cannot hold the {m['name']}.")
                elif t["motors"] > m["push"]: held_m.add(m["name"]); out.append(f"      {t['name']} held the {m['name']} where it stood.")
                elif t["motors"] == m["push"]: held_m.add(m["name"]); t["took"] += 1; out.append(f"      {t['name']} held the {m['name']} where it stood, only just (plating {t['took']} of {t['plating']} used).")
                else:
                    t["took"] += 1; out.append(f"      {t['name']} tried to hold the {m['name']} (push {m['push']}) and was shoved aside (plating {t['took']} of {t['plating']} used).")
        at = {}
        for m in things:                                 # machines move
            if m["t"] == "machine" and not m["gone"] and m["name"] not in held_m:
                sp_m = m["round"][c]; m["off"] = False
                if m is rough and c == rough_beat:
                    sp_m += rough_dir
                    if not 0 <= sp_m < len(room["spots"]): sp_m -= 2 * rough_dir
                    m["off"] = True
                at.setdefault(sp_m, []).append(m)
        acts = {p["name"]: plans[p["name"]]["me"][c] for p in crew if p["out"] is None}
        occ = {}; getting_in = set()                     # cover: whoever is in one keeps it; then first choices; then any that is free
        for p in crew:
            if p["out"]: continue
            v, tg = acts[p["name"]]
            if v == "hide" and p["cover"] and tg in (None, p["cover"]): occ[p["cover"]] = p["name"]
            else: p["cover"] = None
        for pas in (1, 2):
            for p in crew:
                if p["out"]: continue
                v, tg = acts[p["name"]]
                if v != "hide" or p["cover"]: continue
                opts = [x for x in room["cover"] if x["name"] not in occ and (pas == 2 or x["name"] == tg)]
                if opts:
                    cv = opts[0]; occ[cv["name"]] = p["name"]; p["cover"] = cv["name"]; p["spot"] = cv["spot"]; getting_in.add(p["name"])
                elif pas == 2:
                    if p["name"] not in failed_hide:
                        failed_hide.add(p["name"])
                        if wm is not None: s["stats"]["hide_fail"] += 1
                    out.append(f"      {p['name']} looked for cover and none was free. {p['name']} is standing at {at_the(room, p['spot'])} in plain view.")
        for p in crew:                                   # people act
            if p["out"]: continue
            verb, target = acts[p["name"]]
            entering = False
            if verb == "hide":
                new = p["name"] in getting_in
                if p["cover"] and new and GETTING_IN == "seen" and wm is not None and (wm[c] == p["spot"] or STRICT_COVER):
                    shown_out(s, p, room, p["spot"], out, f", getting into the {p['cover']}"); continue
                if p["cover"] and not (new and GETTING_IN == "open"):
                    if new: out.append(f"      {p['name']} got into the {p['cover']} at {at_the(room, p['spot'])}.")
                    continue                             # in cover: nothing can knock, rob or find you
                entering = bool(p["cover"]); verb, target = "stay", None     # no cover, or still in plain view while getting in
            sp = None
            if verb not in VERBS:
                out.append(f"      ({p['name']}: '{verb}' is not something a person can do. Nothing happened.)"); verb = "stay"; target = None
            if verb in ("read", "search", "operate", "stamp", "sign"):
                if target in by and by[target]["t"] != "machine": sp = by[target].get("spot")
                else: out.append(f"      ({p['name']}: there is no '{target}' here to {verb}. Nothing happened.)"); verb = "stay"; target = None
            if verb == "take":
                a = find_named(room["floor"], target or ""); sp = a.get("spot", 1) if a else None
                if a is None: out.append(f"      ({p['name']}: there is no '{target}' on the floor.)"); verb = "stay"; target = None
            if verb == "shoulder": sp = len(room["spots"]) - 1
            if verb == "feed":
                if target in by and by[target]["t"] == "machine" and not by[target]["gone"]: sp = by[target]["round"][c]
                else: verb = "stay"; target = None
            if verb == "stay" and target in room["spots"]: sp = room["spots"].index(target)
            if sp is not None: p["spot"] = sp
            sp = p["spot"]
            if wm is not None and (wm[c] == sp or STRICT_COVER):
                shown_out(s, p, room, sp, out, f", getting into the {p['cover']}" if entering else ""); continue
            stopped = False
            for m in at.get(sp, []):
                if not m.get("off"): s["known"][f"{idx}:{m['name']}:c{c}"] = sp
                g = shield.get(p["name"])
                if m["kind"] == "shut":
                    if verb in ("search", "stamp", "sign", "shoulder"):
                        out.append(f"      The {m['name']} was standing at {at_the(room, sp)}. {p['name']} could not get near it."); stopped = True
                    continue
                if m["kind"] == "take" and not any(a["paper"] for a in p["hands"]):      # nothing for it to take, so nothing for a shield to do
                    out.append(f"      The {m['name']} was running at {at_the(room, sp)}. {p['name']} had no paper in hand for it to take."); continue
                if g is not None:
                    g["took"] += 1; took_any.add(p["name"])
                    out.append(f"      The {m['name']} came through {at_the(room, sp)}. {g['name']} was in front of {p['name']} and took it (plating {g['took']} of {g['plating']} used).")
                    if g["took"] >= g["plating"]: shield.pop(p["name"], None)
                    continue
                if m["kind"] == "take":
                    paper = next(a for a in p["hands"] if a["paper"])
                    p["hands"].remove(paper); out.append(f"      The {m['name']} was running at {at_the(room, sp)} and took {worth(paper)} out of {p['name']}'s hand. It is gone.")
                    continue
                for a in p["hands"]: a["spot"] = sp
                room["floor"] += p["hands"]; n = len(p["hands"]); p["hands"] = []
                out.append(f"      The {m['name']} came through {at_the(room, sp)}" + (", running rough and a spot off its round," if m.get("off") else "") + f" and knocked {p['name']} flat" + (", scattering everything in hand." if n else ".") + f" {p['name']} lost this beat.")
                noise(s, idx, p["name"], out, spot=sp); stopped = True
            if entering:
                if stopped: p["cover"] = None            # knocked flat on the way in
                else: out.append(f"      {p['name']} got into the {p['cover']} at {at_the(room, sp)}, and is hidden from the next beat.")
            if stopped or verb == "stay": continue
            if verb == "read" and by[target]["t"] == "read":
                if dark: out.append(f"      {p['name']} cannot read the {target} in the dark."); continue
                t = by[target]; t["read"] = True; m = by[t["of"]]
                for cc, s2 in enumerate(m["round"]): s["known"][f"{idx}:{m['name']}:c{cc}"] = s2
                out.append(f"      {p['name']} read the {target}: the {m['name']} is at {round_text(room, m)}.")
            elif verb == "operate" and by[target]["t"] == "clock":
                if p["name"] not in by[target]["punched"]: by[target]["punched"].append(p["name"])
                out.append(f"      {p['name']} punched the time clock.")
                for bx in things:
                    if bx["t"] == "box": check_open(s, idx, bx, out)
            elif verb in ("stamp", "sign") and by[target]["t"] == "box":
                bx = by[target]
                if bx["open"]: out.append(f"      The {target} is not sealed. {p['name']} did nothing."); continue
                if verb == "stamp":
                    src, st = pocket_thing(p, "stamp")
                    if not st: out.append(f"      {p['name']} has no stamp."); continue
                    if "stamp" in bx["wants"] and not bx["stamped"]:
                        src.remove(st); bx["stamped"] = p["name"]; out.append(f"      {p['name']} stamped the seal on the {target}.")
                    elif "two" in bx["wants"] and len(bx["sigs"]) < 2 and "a counter-stamp" not in bx["sigs"]:
                        src.remove(st); bx["sigs"].append("a counter-stamp"); out.append(f"      {p['name']} counter-stamped the {target} in place of a second signature.")
                    else: out.append(f"      The seal on the {target} has no use for a stamp now. {p['name']} keeps it."); continue
                else:
                    if "two" not in bx["wants"]: out.append(f"      The seal on the {target} does not ask for signatures."); continue
                    if p["name"] in bx["sigs"]: out.append(f"      {p['name']} has already signed for the {target}. It needs a second person, or a stamp."); continue
                    if len(bx["sigs"]) >= 2: out.append(f"      The {target} has both its signatures."); continue
                    bx["sigs"].append(p["name"]); out.append(f"      {p['name']} signed for the {target}.")
                if p["name"] not in bx["by"]: bx["by"].append(p["name"])
                check_open(s, idx, bx, out)
            elif verb == "search" and by[target]["t"] == "box":
                bx = by[target]; check_open(s, idx, bx, out)
                if not bx["open"]:
                    out.append(f"      {p['name']} tried the {target}. Its seal still needs: {', '.join(missing(s, idx, bx))}."); continue
                if bx["searched"] >= len(bx["layers"]): out.append(f"      {p['name']} searched the {target}: empty."); continue
                layer = bx["layers"][bx["searched"]]; bx["searched"] += 1
                for a in sorted(layer, key=lambda x: -x["value"]):
                    a["spot"] = bx["spot"]; pick_up(s, p, a, out, room)
            elif verb == "take":
                a = find_named(room["floor"], target or "")
                if a: room["floor"].remove(a); pick_up(s, p, a, out, room)
            elif verb == "feed":
                src, cd = pocket_thing(p, "punch card")
                if cd: src.remove(cd); by[target]["gone"] = True; out.append(f"      {p['name']} fed a punch card to the {target}. It trundled off to another floor.")
                else: out.append(f"      {p['name']} has no punch card.")
            elif verb == "shoulder" and room["door"]:
                room.setdefault("shoulders", []).append(p["name"])
        for who, t in stood.items():                     # a shield that was in place and had nothing to take
            if who not in took_any and P(s, who)["out"] is None:
                out.append(f"      {t['name']} stood in front of {who} on this beat. Nothing came at {who}, and no plating was used.")
        for p in crew:                                   # tenders that act after the people
            b = plans[p["name"]].get("bot"); t = p["tender"]
            if not b or b[0] != c or b[1] in ("shield", "hold", "lift"): continue
            if b[1] not in ("force", "tool", "carry"):
                out.append(f"      ({t['name']}: '{b[1]}' is not something a tender can do.)"); continue
            verb, target = b[1], b[2]
            helpers = sum(1 for q in crew if q["out"] is None and plans[q["name"]]["me"][c] in (("help", t["name"]), ("help", p["name"])))
            if verb == "force":
                if target == "door" and room["door"]:
                    helpers += len(room.get("shoulders", [])); room["shoulders"] = []
                    noise(s, idx, p["name"], out, 1, t, p["spot"])
                    if t["motors"] + helpers >= room["door"]["force"]: room["door"] = None; out.append(f"      {t['name']} forced the far door.")
                    else: out.append(f"      {t['name']} leaned on the far door (force {room['door']['force']}) and it held.")
                elif target in by and by[target]["t"] == "box" and not by[target]["open"] and "force" in by[target]["brute"]:
                    noise(s, idx, p["name"], out, 1, t, p["spot"])
                    if t["motors"] + helpers >= by[target]["brute"]["force"]: out.append(f"      {t['name']} forced the {target}."); broken_open(by[target], out)
                    else: out.append(f"      {t['name']} heaved at the {target} (force {by[target]['brute']['force']}) and it held.")
                else: out.append(f"      {t['name']} found nothing there that force would open.")
            elif verb == "tool":
                if t["uses"] <= 0 or not t["tool"]: out.append(f"      {t['name']} has no tool to use."); continue
                if t["tool"] == "saw":
                    if target == "door" and room["door"]:
                        t["uses"] -= 1; noise(s, idx, p["name"], out, 1, t, p["spot"]); room["door"] = None; out.append(f"      {t['name']} sawed the lock out of the far door.")
                    elif target in by and by[target]["t"] == "box" and "cut" in by[target]["brute"] and not by[target]["open"]:
                        t["uses"] -= 1; noise(s, idx, p["name"], out, 1, t, p["spot"]); bx = by[target]; bx["cuts"] += 1
                        if bx["cuts"] >= bx["brute"]["cut"]: out.append(f"      {t['name']} sawed through the {target}. It is open."); broken_open(bx, out)
                        else: out.append(f"      {t['name']} sawed at the {target}. One more cut will do it.")
                    else: out.append("      A saw is no use on that.")
                elif t["tool"] == "jack":
                    if target == "door" and room["door"]:
                        t["uses"] -= 1
                        if t["motors"] + 2 + helpers >= room["door"]["force"]: room["door"] = None; out.append(f"      {t['name']} jacked the far door off its latch without a sound.")
                        else: out.append(f"      {t['name']}'s jack was not enough for the far door.")
                    elif target in by and by[target]["t"] == "box" and "force" in by[target]["brute"] and not by[target]["open"]:
                        t["uses"] -= 1
                        if t["motors"] + 2 + helpers >= by[target]["brute"]["force"]: out.append(f"      {t['name']} jacked the {target} open without a sound."); broken_open(by[target], out)
                        else: out.append(f"      {t['name']}'s jack was not enough for the {target}.")
                    else: out.append("      A jack is no use on that.")
                elif t["tool"] == "horn":
                    after = hunted(s)
                    if after is not None:
                        out.append(f"      {t['name']} did not sound its horn: the watchman is looking for {after['name']} and nothing turns him."); continue
                    t["uses"] -= 1
                    tgt = int(target) if target and target.isdigit() and int(target) < len(s["rooms"]) else 0
                    s["divert"] = tgt; s["wait"] = HORN_LISTEN
                    out.append(f"      {t['name']} threw its voice down the corridor. The watchman ({wm_where(s)}) will go to room {tgt} and listen there for {HORN_LISTEN} ticks.")
            elif verb == "carry":
                a = find_named(room["floor"], target or "")
                if a and a["hands"] == 1 and len(t["load"]) < t["frame"]: room["floor"].remove(a); t["load"].append(a); out.append(f"      {t['name']} picked up {worth(a)}.")
                else: out.append(f"      {t['name']} could not pick that up" + (": it carries one-hand articles only." if a and a["hands"] != 1 else ": its frame is full." if a else ": there is no such thing on the floor."))
        if room.get("shoulders") and room["door"]:
            n = len(room["shoulders"]); who = " and ".join(room["shoulders"]); room["shoulders"] = []
            noise(s, idx, who, out, spot=len(room["spots"]) - 1)
            if n >= room["door"]["force"]: room["door"] = None; out.append(f"      {who} put a shoulder to the far door and it gave.")
            else: out.append(f"      {who} put a shoulder to the far door (force {room['door']['force']}) and it held.")
        room["shoulders"] = []
    s.pop("_wm", None); s.pop("_c", None)
    for m in things: m.pop("off", None)
    quiet = [n for n in free if P(s, n)["out"] is None]
    if quiet: out.append(f"   ({', '.join(quiet)} did nothing but keep out of the watchman's sight: no charge, but it was a turn and filled a box of the card.)")
    roll_rough(s, idx)
    tick(s, out)
    return out

def door_text(s, idx):
    room = s["rooms"][idx]; d = room["door"]
    if any(k["door"] == idx for k in s["ring"]): key = "its key is on your ring"
    elif "elsewhere" in d: key = f"its key is kept in room {d['elsewhere']}"
    else: key = "its key is somewhere in this room"
    return f"door shut: force {d['force']}; {key}; or a saw, a jack, or a pass key" + (f" (you have {s['passkeys']}: go ... on N key)" if s["passkeys"] else "")

def go(s, names, choice):
    ps = [P(s, n) for n in names]; idx = ps[0]["room"]; room = s["rooms"][idx]; parts = choice.split()
    if any(p["room"] != idx or p["out"] for p in ps): return "Those people are not together."
    if wm_in(s, idx): return "The watchman is in this room, and nobody walks out of a room he is in. Play a turn here; he moves on when it is over."
    if held_up(s, idx): return held_up(s, idx)
    if parts and parts[0] == "on":
        if len(parts) < 2 or not parts[1].isdigit(): return "Say which room: on <room number>."
        j = int(parts[1]); msg = ""
        if j not in room["exits"]: return "No such way on from here."
        if j != 7 and room["door"] is not None:
            if any(k["door"] == idx for k in s["ring"]):
                room["door"] = None; msg = "Its key is on your ring. The door is open and stays open. "
            elif len(parts) > 2 and parts[2] == "key":
                if s["passkeys"] <= 0: return "Your crew has no pass key."
                s["passkeys"] -= 1; room["door"] = None; msg = f"A pass key opens the door and stays in the lock ({s['passkeys']} left). The door stays open. "
            else: return "The far " + door_text(s, idx) + "."
    elif parts and parts[0] == "back":
        if "back" not in room: return "Nowhere to go back to."
        j = room["back"]; msg = ""
    else: return "Say: on <room number>, or back."
    was = s["watch"]; back = not (parts[0] == "on")
    # walking on, you come in at the first spot; walking back, at the door you came through: the far end, or the store's door on the aisle of room 2
    door = 0 if not back else 1 if idx == 7 else len(s["rooms"][j]["spots"]) - 1
    for p in ps:
        p["room"] = j; p["spot"] = door; p["cover"] = None
        if j not in p["entered"]: p["entered"].append(j); p["charge"] += CH_ROOM
        if p["boxes"] > 0: p["boxes"] -= 1; p["walks"] += 1          # every room walked into fills a box
        else: p["over_walks"] += 1
    if j not in s["seen"]: s["seen"].append(j)
    lamp_sees(s, j)
    note = []
    tick(s, note, {p["name"]: idx for p in ps})
    left = [p for p in ps if p["out"] is None]
    text = msg + f"Moved to room {j}, the {s['rooms'][j]['name']}."
    if any(not p["over"] for p in left): text += " (" + ", ".join(f"{p['name']}: {num(p['boxes'], 'box')} left" for p in left if not p["over"]) + ".)"
    if was == j and j != 0 and s["watch"] == idx and left: text += " You passed the watchman in the doorway. He took no notice."
    if note: text += "\n" + "\n".join(note)
    if wm_in(s, j) and left: text += "\nTHE WATCHMAN IS IN THIS ROOM. Nobody walks out until a turn has been played here."
    return text

def find_named(pool, nm):
    """By name, or by the first letters of a name. 'punch tape (17)', 'punch tape (17 t)' or 'punch tape 17' picks the one worth 17.
    Of two articles a bare name fits, it takes the one worth more."""
    def norm(x): return " ".join(x.lower().replace("(", " ").replace(")", " ").split())
    bits = norm(nm or "").split(); val = None
    if len(bits) > 2 and bits[-1] in ("p", "t") and bits[-2].isdigit(): bits.pop()
    if len(bits) > 1 and bits[-1].isdigit() and not any(norm(x["name"]) == " ".join(bits) for x in pool): val = int(bits.pop())
    nm = " ".join(bits)
    if not nm: return None
    ok = [x for x in pool if val is None or x["value"] == val]
    fits = [x for x in ok if norm(x["name"]) == nm] or [x for x in ok if norm(x["name"]).startswith(nm) or nm.startswith(norm(x["name"]))]
    return max(fits, key=lambda x: x["value"]) if fits else None

def pending(s):
    """the board on a landing: what is left undone in rooms somebody has been in"""
    L = ["PENDING FILE  what is left undone in the rooms your crew and earlier visitors have been in"]
    for j in sorted(s["seen"]):
        r = s["rooms"][j]; bits = []
        if r["kind"] == "landing": continue
        for t in r["things"]:
            if t["t"] != "box": continue
            left = len(t["layers"]) - t["searched"]
            if not t["open"]:
                on = names_on(s, j, t)
                bits.append(f"{t['name']} SEALED, still needs {', '.join(missing(s, j, t))}" + (f", wage packet {t['wage']}" if t["wage"] else "") + (f", names on it: {', '.join(on)}" if on else ""))
            elif left > 0: bits.append(f"{t['name']} {num(left, 'drawer')} unsearched")
        if r["floor"]: bits.append("on the floor: " + ", ".join(worth(a) for a in r["floor"]))
        if r["door"] is not None and j != 7: bits.append(f"far door shut (force {r['door']['force']})")
        L.append(f"  room {j}, {r['name']}: " + ("; ".join(bits) if bits else "nothing left"))
    unseen = [str(j) for j in range(len(s["rooms"])) if j not in s["seen"]]
    if unseen: L.append("  Nobody has been in room " + ", ".join(unseen) + " yet.")
    return L

def directory(s):
    def entry(j):
        r = s["rooms"][j]
        if r["kind"] == "landing": return f"{j} {r['name']} (lift, tube" + (", clock" if j else ", the watchman's cubby") + ")"
        note = [f"about {r['listed']}"]
        note += [t["name"] for t in r["things"] if t["t"] == "box" and t["wants"]]
        if j == 7: note.append("stamps and punch cards; off room 2")
        return f"{j} {r['name']} ({', '.join(note)})"
    sr = next(t for t in s["rooms"][6]["things"] if t["name"] == "strongroom")
    pz = next((a for layer in sr["layers"][sr["searched"]:] for a in layer if a["hands"] == 2), None)
    prize = f" The prize in it, the {pz['name']}, is worth {pz['value']}: it takes both hands and has to be walked out." if pz else " The prize has been taken out of it."
    if sr["open"]: need = "The strongroom in room 6 is open." + prize
    else:
        need = "The strongroom seal (room 6) needs: its room's time clock punched, a stamp, and two signatures (a second stamp can stand for one signature)."
        miss = missing(s, 6, sr)
        if len(miss) < 3: need += " Still to do: " + ", ".join(miss) + "."
        need += f" It holds a wage packet of {sr['wage']}. Otherwise: saw it, {num(sr['brute']['cut'] - sr['cuts'], 'cut')}, no packet." + prize
    return ["DIRECTORY  " + "  |  ".join(entry(j) for j in (1, 2, 7, 3)), "           " + "  |  ".join(entry(j) for j in (4, 5, 6)), "           " + need]

def do(s, name, words):
    p = P(s, name); idx = p["room"]; room = s["rooms"][idx]; t = p["tender"]
    if p["out"]: return f"{name} has left."
    w = words.split()
    if not w: return "Do what?"
    def mine(nm, only=None):
        """something this person carries, by name: (where it is, the article), or (None, None)"""
        pools = [p["hands"], p["pockets"], t["load"]]
        a = find_named([x for src in pools for x in src if only is None or only(x)], nm)
        return (next(src for src in pools if any(x is a for x in src)), a) if a else (None, None)
    if w[0] == "give":                               # give <article> to <name>   (anywhere, between turns)
        if len(w) < 4 or w[-2] != "to": return "Say: give <article> to <name>."
        to = next((q for q in s["people"] if q["name"] == w[-1]), None); nm = " ".join(w[1:-2])
        if to is None or to["room"] != idx or to["out"] or to is p: return "They are not here."
        src, a = mine(nm)
        if a is None: return "You are not carrying that."
        where = room_for(to, a)
        if where is None: return f"{to['name']} has no pocket and no hand free for it." if a["hands"] == 0 else f"{to['name']} has no room for it."
        src.remove(a); {"pockets": to["pockets"], "hands": to["hands"], "tender": to["tender"]["load"]}[where].append(a)
        return f"{name} handed {worth(a)} to {to['name']}" + (f", whose {to['tender']['name']} carries it." if where == "tender" else ".")
    if w[0] == "drop":
        src, a = mine(" ".join(w[1:]))
        if a is None: return "You are not carrying that."
        if room["kind"] == "landing":
            if len(room["shelf"]) >= SHELF: return f"The shelf is full ({SHELF} things). Take something off it first."
            src.remove(a); room["shelf"].append(a); return f"{name} left {worth(a)} on the landing shelf ({len(room['shelf'])} of {SHELF} places used)."
        src.remove(a); a["spot"] = p["spot"]; room["floor"].append(a); return f"{name} left {worth(a)} on the floor at {at_the(room, p['spot'])}."
    if w[0] == "load":                                # move something between hands and the tender (or a stamp from a hand to a pocket)
        nm = " ".join(w[1:])
        a = find_named(p["hands"], nm)
        if a and a["hands"] == 0:
            if len(p["pockets"]) >= POCKETS: return "Both pockets are full, so it stays in your hand."
            p["hands"].remove(a); p["pockets"].append(a); return f"{name} pockets the {a['name']}."
        if a and a["hands"] == 1 and len(t["load"]) < t["frame"]: p["hands"].remove(a); t["load"].append(a); return f"{t['name']} takes {worth(a)}."
        b = find_named(t["load"], nm)
        if b and held(p) + 1 <= HANDS: t["load"].remove(b); p["hands"].append(b); return f"{name} takes {worth(b)} back in hand."
        if a and a["hands"] == 2: return "The prize does not go on a tender."
        if a: return f"{t['name']} is carrying all it can ({len(t['load'])} of {t['frame']})."
        if b: return "You have no hand free to take it back."
        return "You are not holding that, and it is not on your tender."
    if w[0] == "leave":
        if room["kind"] != "landing":
            ways = ", or ".join(f"{num(n, 'walk')} to room {L}" + ("" if ok else " (a door on the way is shut)") for n, L, ok in lift_walks(s, idx))
            return f"You leave by a lift, and the lifts are on the landings: {ways}."
        if wm_in(s, idx): return "The watchman is on this landing. Play a turn here first; he moves on when it is over."
        p["out"] = "walked out"; p["cover"] = None; return f"{name} walks out by the lift." + summary(p)
    if room["kind"] != "landing": return "That can only be done on a landing (or it is not a free action). Anywhere: give, drop, load."
    if w[0] == "tube":
        used = p["tubed"].get(str(idx), 0); names = [x.strip() for x in " ".join(w[1:]).split(",") if x.strip()]; sent = []; no = []
        if not names: return "Say what: tube <article>, <article>, <article>."
        for nm in names:
            src, a = mine(nm, lambda x: x["tube"])
            if a is None:
                _, x = mine(nm)
                no.append(f"{worth(x)} ({kind_of(x)} does not fit the tube)" if x else f"'{nm}' ({name} is not carrying that)")
            elif used + len(sent) >= TUBE: no.append(f"{worth(a)} (this landing's tube has had its {TUBE} from {name})")
            else: src.remove(a); p["sent"].append(a); sent.append(worth(a))
        p["tubed"][str(idx)] = used + len(sent)
        return ((f"{name} sent up the tube: {', '.join(sent)}." if sent else "Nothing went up the tube.") + (f" Did not go: {'; '.join(no)}." if no else "")
                + f" {TUBE - p['tubed'][str(idx)]} more will go from this landing.")
    if w[0] == "clock":
        if idx == 0: return "The clock by the lift is the one you clocked in on."
        if idx in p["clocked"]: return "You have already punched this clock."
        if p["boxes"] <= 0: return "Your card is full, and a full card cannot be punched. You are on overtime: `leave`."
        p["clocked"].append(idx); p["boxes"] += CLOCK_ADDS; return f"{name} punched the landing clock: {CLOCK_ADDS} more boxes. {p['boxes']} boxes left on the card."
    if w[0] == "board":
        s["book"] = True
        return "The watchman's book hangs by the board. From now on, when he is in a room with you, you see which spot his torch falls on at each beat.\n" + "\n".join(pending(s))
    if w[0] == "shelf":
        nm = " ".join(w[1:]); a = find_named(room["shelf"], nm)
        if not a and mine(nm)[1]: return do(s, name, "drop " + nm)     # carried: it goes on the shelf
        if not a: return "Not on the shelf, and you are not carrying it."
        if room_for(p, a) is None: return f"{name} has no room for {worth(a)}. It stays on the shelf."
        room["shelf"].remove(a); out = []; pick_up(s, p, a, out, room); return out[0].strip() + f" ({len(room['shelf'])} of {SHELF} places on the shelf used.)"
    return "Not a free action. On a landing: tube, clock, board, shelf, leave. Anywhere: give, drop, load."

def pay(p):
    v = sum(a["value"] for a in p["sent"]) + p["wages"]
    if p["out"] == "walked out": v += sum(a["value"] for a in carried(p))
    return v

def how_left(p): return {"walked out": "walked out on overtime" if p["over"] else "walked out", "shown out": "shown out by the watchman"}.get(p["out"], "still inside")

def summary(p):
    home = [worth(a) for a in p["sent"]] + ([worth(a) for a in carried(p)] if p["out"] == "walked out" else [])
    return (f"\n  {p['name']}: {how_left(p)}, charge spent {p['charge']}, pay {pay(p)} ({pay(p) / max(1, p['charge']):.0f} a charge; hauling pays {HAUL})"
            + (f", of which wage packets {p['wages']}" if p["wages"] else "") + f", boxes filled: {p['turns']} by turns, {p['walks']} by walking"
            + f", home with: {', '.join(home) or 'nothing'}")

def num(n, word): return f"1 {word}" if n == 1 else f"{n} {word}{'es' if word == 'box' else 's'}"
def ticks(n): return "1 more tick has passed" if n == 1 else f"{n} more ticks have passed"

def watch_text(s):
    """what the watchman is doing, and when he next moves"""
    tgt = hunted(s); home = s.get("home"); inward = "inward (toward the back office)"; outward = "outward (toward the lift)"
    if tgt is not None:
        d = len(path(s["watch"], tgt["room"])) - 1
        return (f"OFF HIS ROUND, looking for {tgt['name']}, whose card is full (room {tgt['room']}). He walks a room toward {tgt['name']} every tick, "
                f"turns for no noise, and needs {num(d, 'tick')} to arrive")
    if s.get("divert") is not None:
        if s["watch"] == s["divert"]: return f"listening; he goes back to his round when {ticks(s['wait'])}"
        return f"heading for the noise in room {s['divert']}, where he will listen for {num(s['wait'], 'tick')}"
    if home is not None and s["watch"] != home["room"]: return f"walking back to room {home['room']}, where he takes up his round again"
    way = home["dir"] if home is not None else s["dir"]
    if s["watch"] == 0: return f"sitting down; he walks {inward} when {ticks(s.get('rest', 0) + 1)}"
    if s["watch"] == 7: return "going back to room 2 and his round"
    return "on his round, walking " + (inward if way > 0 and s["watch"] < 6 else outward)

def card_text(s, q):
    """boxes left and the walks to a lift; on overtime, how far off the watchman is"""
    def shut(L):
        pth = path(q["room"], L)
        a = next(a for a, b in zip(pth, pth[1:]) if s["rooms"][a]["door"] is not None and b in s["rooms"][a]["exits"] and b != 7 and not any(k["door"] == a for k in s["ring"]))
        return f" (the far door of room {a} is shut)"
    ways = ", ".join(("the lift is here" if n == 0 else f"{n} to room {L}") + ("" if ok else shut(L)) for n, L, ok in lift_walks(s, q["room"]))
    if q["boxes"] > 0: return f"card {num(q['boxes'], 'box')} left; walks to a lift: {ways}"
    d = len(path(s["watch"], q["room"])) - 1
    return f"CARD FULL, ON OVERTIME (walk, no turns); walks to a lift: {ways}; the watchman, {wm_where(s)}, needs {num(d, 'tick')} to reach {q['name']}"

def show(s, name=None):
    p = P(s, name) if name else next((q for q in s["people"] if q["out"] is None), s["people"][0])
    if p["out"]: return "THE VISIT SO FAR" + "".join(summary(q) for q in s["people"] if q["out"])
    idx = p["room"]; room = s["rooms"][idx]; L = []
    lamp_sees(s, idx)
    dark = room["dark"] and lamp_in(s, idx) < 1; lamp = lamp_in(s, idx)
    L.append(f"ROOM {idx}, {room['name'].upper()}" + (", DARK (nothing can be read without a lamp)" if dark else ""))
    d = len(path(s["watch"], idx)) - 1
    L.append("WATCHMAN  " + ("HERE, in this room" if wm_in(s, idx) else wm_where(s) + f", {num(d, 'room')} from you") + ", " + watch_text(s) + ". A tick is any turn played or room walked, by anybody.")
    if wm_in(s, idx):
        if s["book"]: L.append("          HIS TORCH this turn: " + ", ".join(f"beat {c + 1} {room['spots'][min(x, len(room['spots']) - 1)]}" for c, x in enumerate(s["wm_round"])) + ". Anyone at that spot and not in cover is shown out.")
        else: L.append("          Nobody in your crew has read his book (on a landing: board), so you do not know where his torch will fall.")
    L.append("FLOOR  " + " | ".join(room["spots"]))
    if room["cover"]:
        inside = {q["cover"]: q["name"] for q in here(s, idx) if q["cover"]}
        L.append("COVER  " + ", ".join(f"{c['name']} at {at_the(room, c['spot'])}" + (f" ({inside[c['name']]} is in it)" if c["name"] in inside else "") for c in room["cover"]) + ". Each hides one person [hide].")
    elif idx == 0: L.append("COVER  none, and none needed: the watchman does not use his torch on this landing.")
    ms = live_machines(room)
    if not ms: rough = ""
    elif lamp < LAMP_ROUGH: rough = "  (in the next turn played here one machine may run rough; it takes lamp 2 to tell)"
    elif room.get("rough"): rough = f"  (your lamp shows the {room['rough']} RUNNING ROUGH: in the next turn played here it will be one spot off its round on one beat)"
    else: rough = "  (your lamp shows every machine running true for the next turn played here)"
    if room["things"]: L.append("FITTINGS" + rough)
    reads = {t["of"]: t for t in room["things"] if t["t"] == "read"}
    for t in room["things"]:
        if t["t"] == "machine":
            if t["gone"]: continue
            ks = [s["known"].get(f"{idx}:{t['name']}:c{c}") for c in range(3)]
            rd = ", ".join(f"beat {c + 1} " + (room["spots"][k] if k is not None else "?") for c, k in enumerate(ks))
            does = {"knock": "knocks you down (you drop what you hold, and it is LOUD)", "take": "takes one paper (marked p) out of your hand", "shut": "stands in the way (nothing at its spot can be searched, stamped or signed)"}[t["kind"]]
            rec = reads.get(t["name"])
            L.append(f"  {t['name']} [machine, push {t['push']}] {does}. round: {rd}" + (f"  |  written in the {rec['name']} [read] at {at_the(room, rec['spot'])}" + (", read" if rec["read"] else "") if rec else ""))
        elif t["t"] == "clock": L.append(f"  time clock [operate] at {at_the(room, t['spot'])}" + (f", punched by {', '.join(t['punched'])}" if t["punched"] else ""))
        elif t["t"] == "box":
            left = len(t["layers"]) - t["searched"]
            st = "empty" if left <= 0 else f"{num(left, 'drawer')} unsearched"
            if not t["open"]:
                br = " or ".join(([f"saw it ({num(t['brute']['cut'] - t['cuts'], 'cut')})"] if "cut" in t["brute"] else []) + ([f"force {t['brute']['force']}"] if "force" in t["brute"] else []))
                on = names_on(s, idx, t)
                st += ", SEALED. Seal needs " + (", ".join(missing(s, idx, t)) or "nothing more")
                if t["wage"]: st += f". Wage packet of {t['wage']} for the names on the finished seal" + (f" (so far: {', '.join(on)})" if on else "")
                if br: st += f". Otherwise: {br}" + (", no packet" if t["wage"] else "")
            L.append(f"  {t['name']} [search] at {at_the(room, t['spot'])}: {st}")
    if room["floor"]: L.append("ON THE FLOOR [take]  " + ", ".join(f"{worth(a)} at {at_the(room, a.get('spot', 1))}" for a in room["floor"]))
    if room["kind"] == "landing":
        clock = f"clock ({CLOCK_ADDS} more boxes, once), " if idx and idx not in p["clocked"] and p["boxes"] > 0 else ""
        L.append(f"LANDING  free here, no turn needed: tube ({TUBE} a person; what is marked p or t goes, nothing else), {clock}board (the watchman's book, the pending file), "
                 f"shelf <article> puts it on or takes it off ({len(room['shelf'])} of {SHELF} places used), leave")
        if room["shelf"]: L.append("ON THE SHELF  " + ", ".join(worth(a) for a in room["shelf"]))
        L += directory(s)
    if room["exits"]:
        L.append("NEXT DOOR  " + "  |  ".join(f"room {j} ({s['rooms'][j]['name']})" + (", " + door_text(s, idx) if room["door"] and j != 7 else "") for j in room["exits"]))
    if "back" in room: L.append(f"WAY BACK  room {room['back']} ({s['rooms'][room['back']]['name']})")
    keys = ([", ".join(f"far door of room {k['door']}" for k in s["ring"])] if s["ring"] else []) + ([f"{num(s['passkeys'], 'pass key')}, each opening any one door once"] if s["passkeys"] else [])
    L.append("KEYS  " + ("; ".join(keys) if keys else "none") + " (shared by the crew)")
    if lamp >= LAMP_NEXT and room["exits"]:
        def peek(j):
            rj = s["rooms"][j]
            return f"room {j}: " + ("; ".join((f"{t['name']} at {round_text(rj, t)}" if t["t"] == "machine" else t["name"] + (" (sealed)" if t["t"] == "box" and not t["open"] else "")) for t in rj["things"] if t["t"] in ("machine", "box") and not t.get("gone")) or "no machines and no drawers")
        L.append("YOUR LAMP SHOWS  " + "  |  ".join(peek(j) for j in room["exits"]) + "  (the rounds are noted for the crew)")
    L.append("IN THIS ROOM  (a turn fills a box, and so does each room you walk into; (95 p) is paper, (17 t) also goes by tube)")
    for q in here(s, idx):
        t = q["tender"]
        L.append(f"  {q['name']}, " + (f"in the {q['cover']}" if q["cover"] else f"at {at_the(room, q['spot'])}") + f", {card_text(s, q)}")
        L.append(f"     charge spent {q['charge']}, safe so far {pay(q)} (tubed {len(q['sent'])}, wages {q['wages']})  |  hands [{', '.join(worth(a) for a in q['hands'])}] pockets [{', '.join(a['name'] for a in q['pockets'])}]")
        tool = f"{t['tool']} ({t['uses']} {USES[t['tool']][:-1] if t['uses'] == 1 else USES[t['tool']]})" if t["tool"] else "no tool"
        L.append(f"     tender {t['name']}: carrying [{', '.join(worth(a) for a in t['load'])}] of {t['frame']}  |  force {t['motors']}, lamp {t['lamp']}, tread {t['silent']}, {tool}, plating {t['plating']}" + (f" ({t['took']} used)" if t["took"] else ""))
    others = [q for q in s["people"] if q["room"] != idx and q["out"] is None]
    if others: L.append("ELSEWHERE  " + "  |  ".join(f"{q['name']} in room {q['room']}, {card_text(s, q)}" for q in others))
    gone = [q for q in s["people"] if q["out"]]
    if gone: L.append("LEFT  " + ", ".join(f"{q['name']} ({how_left(q)}, pay {pay(q)} for {q['charge']} charge)" for q in gone))
    return "\n".join(L)

def parse_plan(text, s):
    """returns (plans, errors). A line is 'name: act / act / act' or 'name tender: <beat> <act>'."""
    plans = {}; errs = []
    for line in text.strip().splitlines():
        if ":" not in line: continue
        who, rest = line.split(":", 1); who = who.strip(); rest = rest.strip()
        if who.endswith(" tender"):
            name = who[:-7].strip(); parts = rest.split()
            if not parts or parts[0] in ("nothing", "stay"): plans.setdefault(name, {})["bot"] = None; continue
            if not parts[0].isdigit() or not 1 <= int(parts[0]) <= 3 or len(parts) < 2:
                errs.append(f"'{line.strip()}': a tender's line is a beat (1, 2 or 3) and then one act, for example '2 shield {name}'."); continue
            plans.setdefault(name, {})["bot"] = (int(parts[0]) - 1, parts[1], " ".join(parts[2:]) or None)
        else:
            acts = []
            for a in rest.split("/"):
                a = a.strip(); pp = a.split(" ", 1)
                acts.append((pp[0], pp[1].strip() if len(pp) > 1 else None) if a else ("stay", None))
            if len(acts) > 3: errs.append(f"{who} has more than three beats.")
            plans.setdefault(who, {})["me"] = (acts + [("stay", None)] * 3)[:3]
    for n in plans:
        plans[n].setdefault("me", [("hide", None)] * 3); plans[n].setdefault("bot", None)
    return plans, errs

def check_plans(s, plans):
    """what is wrong with a plan before it is played; a plan with mistakes is not played and costs nothing"""
    errs = []
    for n, pl in plans.items():
        p = next((q for q in s["people"] if q["name"] == n), None)
        if p is None or p["out"]: errs.append(f"There is nobody called {n} inside."); continue
        if p["boxes"] <= 0: errs.append(f"{n}'s card is full. Nobody plays a turn on a full card: {n} can walk, do free things, and leave by a lift."); continue
        room = s["rooms"][p["room"]]; by = {t["name"]: t for t in room["things"]}
        for c, (verb, target) in enumerate(pl["me"]):
            tg = canon(room, verb, target); where = f"{n}, beat {c + 1}"
            if verb not in VERBS: errs.append(f"{where}: '{verb}' is not something a person can do ({', '.join(VERBS)}).")
            elif verb in ("read", "search", "operate", "stamp", "sign") and not (tg in by and by[tg]["t"] != "machine"): errs.append(f"{where}: there is no '{target}' here to {verb}.")
            elif verb == "feed" and not (tg in by and by[tg]["t"] == "machine" and not by[tg]["gone"]): errs.append(f"{where}: there is no machine called '{target}' here.")
            elif verb == "take" and not find_named(room["floor"], target or ""): errs.append(f"{where}: there is no '{target}' on the floor.")
            elif verb == "hide" and target and not any(cv["name"] == tg for cv in room["cover"]): errs.append(f"{where}: there is no cover called '{target}' here.")
            elif verb == "stay" and target and tg not in room["spots"]: errs.append(f"{where}: '{target}' is not a spot on this floor.")
        b = pl.get("bot")
        if b and b[1] not in BOT_VERBS: errs.append(f"{n} tender: '{b[1]}' is not something a tender can do ({', '.join(BOT_VERBS)}).")
    return errs

def smoke(runs):
    """random play to catch crashes, with checks on the state after every step, and set cases: the doorway fault of the fourth cut,
    the listening tick, overtime won and lost, and the full card that plays no turn"""
    most = 0; tally = dict(overtime=0, over_caught=0, torch=0, walked=0, inside=0, over_left=0)
    def ids(s):
        out = []
        for r in s["rooms"]:
            out += [a["id"] for a in r["floor"] + r.get("shelf", [])]
            out += [a["id"] for t in r["things"] if t["t"] == "box" for layer in t["layers"][t["searched"]:] for a in layer]
        for p in s["people"]: out += [a["id"] for a in carried(p) + p["sent"]]
        return out + [a["id"] for a in s["ring"]]
    def check(s, text=""):
        assert "·" not in text and "—" not in text, "middle dot or long dash in output"
        for p in s["people"]:
            assert p["boxes"] >= 0 and held(p) <= HANDS and len(p["pockets"]) <= POCKETS and len(p["tender"]["load"]) <= p["tender"]["frame"], p
            assert p["out"] in (None, "walked out", "shown out")
            assert p["out"] is None or p["cover"] is None
            assert p["turns"] + p["walks"] == CARD + CLOCK_ADDS * len(p["clocked"]) - p["boxes"], "a box was filled by something other than a turn or a walk"
            if p["out"] is None:
                assert p["over"] == (p["boxes"] <= 0), "overtime and the card disagree"
                assert not (p["over"] and p["room"] == s["watch"] and s["watch"] != 0), "the watchman is standing over somebody on overtime"
        for r in s["rooms"]: assert len(r.get("shelf", [])) <= SHELF
        got = ids(s); assert len(got) == len(set(got)), "an article is in two places"
    def before(s):
        t = hunted(s)
        return dict(turns={p["name"]: p["turns"] for p in s["people"] if p["boxes"] <= 0}, tgt=t["name"] if t else None, room=t["room"] if t else None,
                    d=len(path(s["watch"], t["room"])) - 1 if t else None)
    def after(s, b):
        for n, k in b["turns"].items(): assert P(s, n)["turns"] == k, "a turn was played on a full card"
        t = hunted(s)
        if b["tgt"] and t is not None and t["name"] == b["tgt"] and t["room"] == b["room"]:
            assert len(path(s["watch"], t["room"])) - 1 <= b["d"], "on overtime the watchman got further from somebody who stood still"
    for i in range(runs):
        # the doorway fault: walk into the watchman's room on the tick he walks out of it into yours; nothing may hold you afterwards
        s = new_state(i, [("a", "trolley"), ("b", "porter")])
        for r in s["rooms"]: r["door"] = None
        for p in s["people"]: p["room"] = 1; p["entered"] = [0, 1, 2, 3]
        s["watch"] = 2; s["dir"] = -1
        m = go(s, ["a", "b"], "on 2"); assert s["watch"] == 1 and "passed the watchman" in m, m
        assert "HERE" not in show(s, "a").splitlines()[1]
        m = go(s, ["a", "b"], "on 3"); assert m.startswith("Moved to room 3"), m
        s["watch"] = 2; s["dir"] = 1; s["divert"] = None
        m = go(s, ["a", "b"], "back"); assert s["watch"] == 3 and m.startswith("Moved to room 2"), m
        assert P(s, "a")["spot"] == len(s["rooms"][2]["spots"]) - 1, "walking back should put you at the far door"
        # a noise on the landing: he comes, listens for exactly one tick (one turn), and goes back to his round
        s["watch"] = 4; s["dir"] = 1; s["divert"] = 3; s["wait"] = LISTEN
        m = go(s, ["a"], "on 3"); assert "THE WATCHMAN IS IN THIS ROOM" in m and s["watch"] == 3, m
        assert "when 1 more tick has passed" in show(s, "a").splitlines()[1], show(s, "a").splitlines()[1]
        assert do(s, "a", "leave").startswith("The watchman is on this landing")
        s["wm_round"] = [0, 0, 0]                                            # his torch stays on the stairhead; the cover is at the lobby
        resolve(s, {"a": dict(me=[("hide", None)] * 3, bot=None)})
        assert P(s, "a")["out"] is None and s["watch"] == 4 and s["divert"] is None, "he should listen for one turn and go"
        assert P(s, "a")["charge"] == CH_IN and P(s, "a")["boxes"] == CARD - 5 and P(s, "a")["turns"] == 1 and P(s, "a")["walks"] == 4, "a free turn still fills a box"
        assert do(s, "a", "leave").startswith("a walks out"), "held on a landing the watchman has left"
        # overtime won: the card fills two rooms from the lift with the watchman far behind; he follows and does not catch up
        s = new_state(i, [("a", "trolley"), ("b", "porter")])
        for r in s["rooms"]: r["door"] = None
        a = P(s, "a"); b = P(s, "b"); a["room"] = 5; a["boxes"] = 1; a["hands"] = [art(random.Random(i), "furniture")]
        s["watch"] = 0; s["rest"] = 2; s["dir"] = -1
        m = go(s, ["a"], "back"); assert a["over"] and a["out"] is None and "ON OVERTIME" in m and s["watch"] == 0 and s["home"] == dict(room=0, dir=-1), m
        assert "needs 4 ticks" in show(s, "a") and resolve(s, {"a": dict(me=[("stay", None)] * 3, bot=None)})[0].strip().startswith("a: the card is full")
        assert s["watch"] == 0 and check_plans(s, {"a": dict(me=[("stay", None)] * 3, bot=None)}), "a full card should not play, nor a tick pass"
        m = go(s, ["b"], "on 1"); assert s["watch"] == 1 and b["out"] is None and "passed" not in m, m            # a partner's walk is a tick too
        assert held_up(s, 4) and go(s, ["a"], "back").startswith("The watchman is in room 1")
        s["wm_round"] = [0, 0, 0]
        resolve(s, {"b": dict(me=[("hide", None)] * 3, bot=None)}); assert s["watch"] == 2 and a["out"] is None and b["out"] is None
        m = go(s, ["a"], "back"); assert a["out"] == "shown out" and not a["hands"] and s["stats"]["over_caught"] == 1, m    # he was in 2, came to 3 as a did
        assert s["rooms"][3]["floor"], "what was in hand should fall where the person was shown out"
        m = go(s, ["b"], "back"); assert s["watch"] == 2 and s["home"], m                                           # walking back to his round
        idle = {"b": dict(me=[("stay", None)] * 3, bot=None)}
        resolve(s, dict(idle)); resolve(s, dict(idle)); assert s["watch"] == 0 and s["home"] is None and s["rest"] == 0, "back at his round, and not sitting down"
        resolve(s, dict(idle)); assert s["watch"] == 1 and b["out"] is None
        s = new_state(i, [("a", "trolley")])
        a = P(s, "a"); a["room"] = 5; a["boxes"] = 1; s["watch"] = 0; s["rest"] = 2
        go(s, ["a"], "back"); m = go(s, ["a"], "back"); assert a["out"] is None and s["watch"] == 1, m
        assert do(s, "a", "clock").startswith("Your card is full") and do(s, "a", "leave").startswith("a walks out") and "on overtime" in summary(a)
        # overtime lost in a doorway, and lost by a card that fills under his eye
        s = new_state(i, [("a", "trolley"), ("b", "trolley")])
        for r in s["rooms"]: r["door"] = None
        a = P(s, "a"); b = P(s, "b"); a["room"] = 4; a["boxes"] = 1; s["watch"] = 1; s["dir"] = 1
        go(s, ["a"], "on 5"); assert a["over"] and s["watch"] == 2
        go(s, ["a"], "back"); assert s["watch"] == 3 and a["out"] is None
        m = go(s, ["a"], "back"); assert a["out"] == "shown out" and "finds a in room 3" in m, m
        a["out"] = None; a["room"] = 1; b["room"] = 2; b["boxes"] = 0; b["over"] = True; s["hunt"] = ["a", "b"]; s["watch"] = 3    # he is after a; b meets him in a doorway
        m = go(s, ["b"], "on 3"); assert b["out"] == "shown out" and "doorway" in m and a["out"] is None and s["watch"] == 2, m
        s = new_state(i, [("a", "trolley")])
        a = P(s, "a"); a["room"] = 4; a["boxes"] = 1; s["watch"] = 2; s["dir"] = 1
        m = go(s, ["a"], "back"); assert a["out"] == "shown out" and "the watchman is in the room" in m, m
        # random play
        rng = random.Random(i); s = new_state(i, [("a", rng.choice(list(TENDERS))), ("b", rng.choice(list(TENDERS)))])
        if i % 3 == 0: s["people"].append(new_person("c", rng.choice(list(TENDERS))))
        check(s, show(s))
        for step in range(60):
            if step == 20 and i % 4 == 0 and not any(p["name"] == "d" for p in s["people"]): s["people"].append(new_person("d", "trolley"))
            live = [p for p in s["people"] if p["out"] is None]
            if not live: break
            lead = rng.choice(live); idx = lead["room"]; grp = [p for p in live if p["room"] == idx]; room = s["rooms"][idx]
            names = [t["name"] for t in room["things"]] + ["door", "nothing here"] + [c["name"] for c in room["cover"]] + room["spots"] + [a["name"] for a in room["floor"]] + [worth(a) for a in room["floor"]]
            plans = {}
            for p in grp:
                if rng.random() < 0.15: continue
                me = [(rng.choice(VERBS + ("dance",)), rng.choice(names + [None])) for _ in range(3)]
                plans[p["name"]] = dict(me=me, bot=rng.choice([None, (rng.randrange(3), rng.choice(BOT_VERBS + ("sing",)), rng.choice(names + [p["name"], "3", "99", None]))]))
            if not plans: plans[lead["name"]] = dict(me=[("hide", None)] * 3, bot=None)
            if rng.random() < 0.6 or wm_in(s, idx):
                b4 = before(s); text = "\n".join(resolve(s, plans)); check(s, text); after(s, b4)
            for p in grp:
                text = show(s, p["name"]); check(s, text)
                if len(live) <= 2: most = max(most, len(text.splitlines()))
            live = [p for p in grp if p["out"] is None]
            if not live: continue
            who = [p["name"] for p in live if rng.random() < 0.8] or [live[0]["name"]]
            mv = rng.choice(["on", "on", "key", "back", "back", "stay", "leave", "free", "free"])
            if any(P(s, n)["over"] for n in who) and rng.random() < 0.5: mv = "home"                # half the time, somebody on overtime makes for a lift
            b4 = before(s)
            if mv in ("on", "key") and room["exits"]: text = go(s, who, f"on {rng.choice(room['exits'])}" + (" key" if mv == "key" else ""))
            elif mv == "back": text = go(s, who, "back")
            elif mv == "leave": text = "\n".join(do(s, n, "leave") for n in who)
            elif mv == "home":
                n, L, ok = lift_walks(s, idx)[0]
                text = "\n".join(do(s, x, "leave") for x in who) if n == 0 else go(s, who, "back" if path(idx, L)[1] == room.get("back") else f"on {path(idx, L)[1]}")
            else:
                text = ""
                for n in who:
                    q = P(s, n); stuff = [a["name"] for a in carried(q)] + [worth(a) for a in carried(q)] + ["blueprint", "stamp"] + [a["name"] for a in s["rooms"][q["room"]].get("shelf", [])]
                    act = rng.choice(["tube stationery, blueprint, stamp", "clock", "board", f"shelf {rng.choice(stuff)}", f"drop {rng.choice(stuff)}", f"load {rng.choice(stuff)}",
                                      f"give {rng.choice(stuff)} to {rng.choice(s['people'])['name']}", "give", "wave", f"tube {rng.choice(stuff)}", "tube " + ", ".join(stuff[:5]), "tube"])
                    text += do(s, n, act) + "\n"
            check(s, text); after(s, b4)
            for p in s["people"]:
                blocked = go(copy.deepcopy(s), [p["name"]], "back").startswith("The watchman is in this room") if p["out"] is None else False
                assert blocked == (p["out"] is None and wm_in(s, p["room"])), "held in a room the watchman is not in"
                if p["out"] is None and not blocked and wm_in(s, s["watch"]) and here(s, s["watch"]):
                    assert go(copy.deepcopy(s), [p["name"]], "back").startswith("The watchman is in room"), "time passed elsewhere while the watchman stood over somebody"
        for p in s["people"]:
            summary(p); tally["walked"] += p["out"] == "walked out"; tally["inside"] += p["out"] is None; tally["over_left"] += p["out"] == "walked out" and p["over"]
        tally["overtime"] += s["stats"]["overtime"]; tally["over_caught"] += s["stats"]["over_caught"]; tally["torch"] += s["stats"]["caught"] - s["stats"]["over_caught"]
    print(f"smoke ok ({runs} runs; longest show for one or two people inside: {most} lines). In the random play: {tally['overtime']} cards filled, "
          f"{tally['over_left']} of those people reached a lift and {tally['over_caught']} were shown out on overtime; {tally['torch']} were found by the torch; "
          f"{tally['walked']} walked out in all; {tally['inside']} were still inside when the run stopped.")

def main():
    a = sys.argv[1:]
    if not a or a[0] not in ("new", "join", "show", "plan", "go", "do", "smoke"): print(__doc__); return
    if a[0] == "smoke": smoke(int(a[1]) if len(a) > 1 else 200); return
    def party(text):
        out = [tuple(x.split("=")) for x in text.split(",")]
        bad = [x for x in out if len(x) != 2 or x[1] not in TENDERS]
        if bad: print("Say name=tender. Tenders: " + ", ".join(TENDERS)); return None
        return out
    if a[0] == "new":
        if len(a) < 4: print("Say: new S <seed> name=tender[,name=tender]"); return
        pt = party(a[3])
        if pt is None: return
        s = new_state(int(a[2]), pt); json.dump(s, open(a[1], "w")); print(show(s)); return
    s = json.load(open(a[1]))
    if a[0] == "join":
        pt = party(a[2])
        if pt is None: return
        for n, t in pt:
            if any(p["name"] == n for p in s["people"]): print(f"There is already a {n} on this visit."); return
            s["people"].append(new_person(n, t)); print(f"{n} clocks in at the lift with a {t}.")
        print(show(s, pt[0][0]))
    elif a[0] == "show":
        if len(a) > 2 and not any(p["name"] == a[2] for p in s["people"]): print(f"There is nobody called {a[2]} on this visit."); return
        print(show(s, a[2] if len(a) > 2 else None))
    elif a[0] == "plan":
        plans, errs = parse_plan(open(a[2]).read(), s)
        if not plans: print("The plan names nobody. A line is: name: act / act / act"); return
        errs += check_plans(s, plans)
        rooms = {P(s, n)["room"] for n in plans if any(p["name"] == n for p in s["people"])}
        if not errs and len(rooms) != 1: errs.append("Everyone named in a plan must be in the same room.")
        if not errs and held_up(s, next(iter(rooms))): errs.append(held_up(s, next(iter(rooms))))
        if errs: print("THE PLAN WAS NOT PLAYED (nothing spent). Put this right and plan again:\n  " + "\n  ".join(errs)); return
        unnamed = [p["name"] for p in here(s, rooms.pop()) if p["name"] not in plans and p["boxes"] > 0]
        if unnamed: print(f"({', '.join(unnamed)} had no plan and looked for cover. It is a turn for them too, and fills a box.)")
        print("THE TURN PLAYS"); print("\n".join(resolve(s, plans))); print()
        live = [n for n in plans if P(s, n)["out"] is None]
        for n in plans:
            if P(s, n)["out"]: print(summary(P(s, n)))
        if live: print(show(s, live[0])); print("\nNEXT: plan again (a box each, and 1 charge unless the watchman is here and you only hide or stay), or go (a box for each room), or a free action.")
    elif a[0] == "go":
        if len(a) < 4: print("Say: go S name[,name] on <room number> | back"); return
        if any(not any(p["name"] == n for p in s["people"]) for n in a[2].split(",")): print("There is nobody of that name on this visit."); return
        print(go(s, a[2].split(","), " ".join(a[3:]))); print()
        mover = next((n for n in a[2].split(",") if P(s, n)["out"] is None), None)
        for n in a[2].split(","):
            if P(s, n)["out"]: print(summary(P(s, n)))
        if mover: print(show(s, mover))
    elif a[0] == "do":
        if not any(p["name"] == a[2] for p in s["people"]): print(f"There is nobody called {a[2]} on this visit."); return
        print(do(s, a[2], " ".join(a[3:])))
    json.dump(s, open(a[1], "w"))

if __name__ == "__main__":
    main()
