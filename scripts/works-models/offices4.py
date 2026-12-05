"""
The Offices: paper model, third cut. Playable as text.

What changed from the second cut, and why:
  - the night watchman is a piece on the map. Every loud thing calls him one room nearer the noise;
    on overtime he walks toward you. There is no alarm number. (He used to be a threshold.)
  - a tender (the small robot beside you) does ONE thing per round. Shielding you on one count is a
    choice, not a default. (Guarding on every count made the machines irrelevant.)
  - noise makes a machine's round slip by one count, so what you read goes stale if you are loud.
  - every locked thing has a plate saying what it wants. Nothing has to be guessed at.
  - a visit belongs to a crew for a shift. People come and go on their own cards; rooms keep their
    state; nobody waits for anybody. A tender can be left holding a door for whoever comes next.
  - on a landing, the tube, the clock, the board and the lift cost no round. A key opens its door as
    you walk through. You see what things are worth and choose what to send or hand over.
  - no fights.

  python3 offices3.py new   S <seed> name=tender[,name=tender]     start a visit
  python3 offices3.py join  S name=tender                          another crew member arrives at the lift
  python3 offices3.py show  S [name]                               the room that person is in
  python3 offices3.py plan  S plan.txt                             one round, for the people named in the file
  python3 offices3.py go    S name[,name] on N | back              move
  python3 offices3.py do    S name <free action>                   see RULES3.md
  python3 offices3.py smoke [runs]                                 random play, to catch crashes
"""
from __future__ import annotations
import json, random, sys, copy

COST = [0, 1, 3, 6, 10, 15]
PARTS = ("frame", "plating", "motors", "lamp", "tread", "fitting")
TENDERS = {
    #            carry      knocks       force       lamp     silent acts   tool uses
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
CARD, CLOCK_ADDS, TUBE, HANDS, POCKETS = 6, 2, 3, 2, 2
CH_IN, CH_ROOM, CH_AGAIN = 6, 2, 1

def art(rng, tier, mult=1.0):
    def v(a, b): return int(rng.randint(a, b) * mult * 0.5)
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

def box(name, spot, layers, wants=None, brute=None):
    """wants: list from clock, stamp, two. brute: dict(cut=uses) or dict(force=n)."""
    return dict(t="box", name=name, spot=spot, layers=layers, searched=0, wants=wants or [], brute=brute or {}, open=not wants, sigs=[])

def gen_room(rng, kind, wing):
    m = 1.0 + 0.5 * wing
    r = dict(kind=kind, things=[], floor=[], exits=[], door=None, dark=False, seen_by=[], rounds=0, held_open=None)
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
            wants = rng.choice([["stamp"], ["two"], ["stamp"]])
            brute = rng.choice([dict(cut=1), dict(force=rng.randint(3, 4))])
            T.append(box("strongbox", 3, [[art(rng, rng.choice(["document", "blueprint", "furniture"]), m)]], wants, brute))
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
        T.append(dict(t="clock", name="time clock", spot=1, done=False))
        T.append(box("strongroom", 3, [[art(rng, "prize"), art(rng, rng.choice(["blueprint", "form"]), 2.0)]], ["clock", "stamp", "two"], dict(cut=2)))
        T.append(box("director's desk", 2, [[art(rng, "cash", m)], [art(rng, rng.choice(["document", "blueprint"]), m)]]))
        T.append(box("plan chest", 4, [[art(rng, "blueprint", m)]]))
    return r

def gen_department(seed):
    rng = random.Random(seed)
    plan = [("landing", 0), (rng.choice(["corridor", "office"]), 0), ("office", 0), ("landing", 1),
            (rng.choice(["corridor", "office"]), 1), ("office", 1), ("back office", 2), ("store", 0)]
    rooms = [gen_room(rng, k, w) for k, w in plan]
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
        if rng.random() < 0.5 and rooms[i]["door"] is not None:          # kept in the room before, or in the store
            layer.remove(a)
            prev = rooms[i - 1] if rooms[i - 1]["kind"] != "landing" else rooms[7]
            target = [x for x in prev["things"] if x["t"] == "box"][0]
            target["layers"][-1].append(a); rooms[i]["door"]["elsewhere"] = True
    return rooms

def new_person(name, tender):
    t = copy.deepcopy(TENDERS[tender]); t.update(name=tender, took=0, broken=False, load=[], uses=t["fitting"], silent=t["tread"], station=None)
    return dict(name=name, room=0, spot=0, hands=[], pockets=[], sent=[], charge=CH_IN, boxes=CARD, out=None, tender=t, entered=[0], tubed={}, clocked=[], rounds_in={}, pinned=False)

def new_state(seed, party):
    return dict(seed=seed, moved=False, rooms=gen_department(seed), people=[new_person(n, t) for n, t in party], ring=[], watch=6, dir=-1, rest=0, divert=None, wait=0, wm_round=[0, 0, 0], master=False, watch_target=None,
                watch_wait=0, book=False, known={}, rc=0, log=[], clocked_in_rooms=[])

def P(s, name): return next(p for p in s["people"] if p["name"] == name)
def here(s, idx): return [p for p in s["people"] if p["out"] is None and p["room"] == idx]
def rng_for(s): s["rc"] += 1; return random.Random(s["seed"] * 7919 + s["rc"])
def lamp_in(s, idx): return max([p["tender"]["lamp"] for p in here(s, idx) if p["tender"]["station"] is None] or [0])
def path(a, b):
    """rooms from a to b along the row; the store (7) hangs off room 2."""
    def chain(x): return [7, 2] if x == 7 else [x]
    pa, pb = chain(a), chain(b)
    if a == b: return [a]
    out = [a]
    cur = a
    while cur != b:
        if cur == 7: cur = 2
        elif b == 7 and cur == 2: cur = 7
        else:
            tgt = 2 if b == 7 else b
            cur += 1 if tgt > cur else -1
        out.append(cur)
    return out

def noise(s, idx, who, out, amount=1, tender=None, spot=None):
    """A loud thing in room idx. A tender's quiet acts swallow some. The rest turns the watchman toward it and puts the machines out of step."""
    for _ in range(amount):
        if tender is not None and tender["silent"] > 0:
            tender["silent"] -= 1; out.append(f"      (quietly: {tender['name']} has {tender['silent']} quiet act(s) left)"); continue
        for m in s["rooms"][idx]["things"]:
            if m["t"] == "machine" and not m["gone"]:
                m["round"] = m["round"][-1:] + m["round"][:-1]
                for k in [k for k in s["known"] if k.startswith(f"{idx}:{m['name']}:")]: del s["known"][k]
        live = s.get("_wm")
        if live is not None and s["watch"] == idx:
            for cc in range(s["_c"] + 1, 3): live[cc] = spot if spot is not None else live[cc]
            out.append("      LOUD, with the watchman in the room. His torch swings to where the noise came from. The machines here change step.")
        else:
            s["divert"] = idx; s["wait"] = 1
            out.append(f"      LOUD. The watchman ({wm_where(s)}) leaves his round and heads this way. The machines here change step: what you knew of their habits is out of date.")

def wm_where(s):
    return "in his cubby by the lift" if s["watch"] == 0 else f"in room {s['watch']}"

def tick(s, out):
    """Time passes: one tick for every round played and every move between rooms. The watchman walks a room a tick."""
    before = s["watch"]
    if s.get("divert") is not None:
        if s["watch"] != s["divert"]: s["watch"] = path(s["watch"], s["divert"])[1]
        elif s["wait"] > 0: s["wait"] -= 1
        else: s["divert"] = None
    if s.get("divert") is None and s["watch"] == before:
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
        out.append(f"   The watchman walks on: now {wm_where(s)}" + (f", coming toward the noise in room {s['divert']}." if s.get("divert") is not None and s["divert"] != s["watch"] else "."))
        for q in s["people"]:
            if q["out"] is None and q["room"] == s["watch"] and s["watch"] != 0: q["pinned"] = True

def worth(a): return f"{a['name']} ({a['value']})" if a["value"] else a["name"]
def held(p): return sum(a["hands"] for a in p["hands"])

def pick_up(s, p, a, out, room):
    if a["name"] == "door key":
        s["ring"].append(a); out.append(f"      {p['name']} found the key to the far door of room {a['door']}. It goes on the ring."); return True
    if a["hands"] == 0:
        if len(p["pockets"]) < POCKETS: p["pockets"].append(a); out.append(f"      {p['name']} pocketed a {a['name']}."); return True
        room["floor"].append(a); out.append(f"      {p['name']} found a {a['name']} with both pockets full. It is on the floor."); return False
    t = p["tender"]
    if held(p) + a["hands"] <= HANDS:
        p["hands"].append(a); out.append(f"      {p['name']} picked up {worth(a)}."); return True
    if a["hands"] == 1 and t["station"] is None and len(t["load"]) < t["frame"]:
        t["load"].append(a); out.append(f"      {p['name']} found {worth(a)}; {t['name']} carries it."); return True
    room["floor"].append(a); out.append(f"      {p['name']} found {worth(a)} and has no room for it. It is on the floor."); return False

def round_text(room, m): return ", ".join(f"count {c + 1} {room['spots'][sp]}" for c, sp in enumerate(m["round"]))

def resolve(s, plans):
    """plans: {name: {"me": [(verb, target)]*3, "bot": (count, verb, target) or None}}. All the named people must be in one room."""
    names = list(plans); idx = P(s, names[0])["room"]; room = s["rooms"][idx]; things = room["things"]; out = []
    crew = [P(s, n) for n in names]
    assert all(p["room"] == idx and p["out"] is None for p in crew)
    by = {t["name"]: t for t in things}
    room["rounds"] += 1
    s["moved"] = False
    wm_here = s["watch"] == idx and idx != 0
    for p in crew:
        n = p["rounds_in"].get(str(idx), 0)
        if n >= 1: p["charge"] += CH_AGAIN
        p["rounds_in"][str(idx)] = n + 1
        p["pinned"] = False
        if p["boxes"] > 0: p["boxes"] -= 1
        else:
            s["divert"] = idx; s["wait"] = 1
            out.append(f"   {p['name']} is on overtime and has been missed at the clock. The watchman ({wm_where(s)}) is coming for this room.")
    wm = None
    if wm_here:
        wm = list(s["wm_round"])[:3]
        wm = [min(x, len(room["spots"]) - 1) for x in wm]
        out.append("   THE NIGHT WATCHMAN IS IN THE ROOM.")
    s["_wm"] = wm
    dark = room["dark"] and lamp_in(s, idx) < 1
    for c in range(3):
        s["_c"] = c
        out.append(f"   count {c + 1}" + (f" · the watchman's torch is on the {room['spots'][wm[c]]}" if wm is not None else ""))
        held_m = set(); shield = {}
        for p in crew:
            b = plans[p["name"]].get("bot"); t = p["tender"]
            if not b or b[0] != c or t["station"] is not None: continue
            if b[1] == "lift" and wm is not None:
                if t["silent"] > 0:
                    t["silent"] -= 1; s["master"] = True
                    out.append(f"      {t['name']} lifted the ring of keys off the watchman's belt as he turned. Every door in the department is yours.")
                else:
                    for cc in range(c, 3): wm[cc] = p["spot"]
                    out.append(f"      {t['name']} reached for the watchman's keys and they jingled. His torch comes round to the {room['spots'][p['spot']]}.")
            if b[1] == "shield":
                if t["took"] < t["plating"]: shield[b[2] or p["name"]] = t
                else: out.append(f"      {t['name']} has taken all the knocks it can and will not stand in front of anything else.")
            if b[1] == "hold" and b[2] in by and by[b[2]]["t"] == "machine":
                m = by[b[2]]
                if t["took"] >= t["plating"] and t["motors"] <= m["push"]: out.append(f"      {t['name']} has taken all the knocks it can and cannot hold the {m['name']}.")
                elif t["motors"] > m["push"]: held_m.add(m["name"]); out.append(f"      {t['name']} held the {m['name']} where it stood.")
                elif t["motors"] == m["push"]: held_m.add(m["name"]); t["took"] += 1; out.append(f"      {t['name']} held the {m['name']} where it stood, only just ({t['took']} of {t['plating']} knocks).")
                else:
                    t["took"] += 1; out.append(f"      {t['name']} tried to hold the {m['name']} (push {m['push']}) and was shoved aside ({t['took']} of {t['plating']}).")
        at = {}
        for m in things:
            if m["t"] == "machine" and not m["gone"] and m["name"] not in held_m:
                sp_m = m["round"][c]; m["off"] = False
                if rng_for(s).random() < 1 / 6:
                    sp_m = max(0, min(len(room["spots"]) - 1, sp_m + rng_for(s).choice([-1, 1]))); m["off"] = sp_m != m["round"][c]
                at.setdefault(sp_m, []).append(m)
        for p in crew:
            if p["out"]: continue
            verb, target = plans[p["name"]]["me"][c]
            sp = None
            known_verbs = ("read", "search", "operate", "stamp", "sign", "take", "shoulder", "feed", "hide", "stay", "help", None)
            if verb not in known_verbs:
                out.append(f"      ({p['name']}: '{verb}' is not something a person can do. Nothing happened.)"); verb = "stay"
            if verb in ("read", "search", "operate", "stamp", "sign"):
                if target in by and by[target]["t"] != "machine": sp = by[target].get("spot")
                else: out.append(f"      ({p['name']}: there is no '{target}' here to {verb}. Nothing happened.)"); verb = "stay"
            if verb == "take":
                a = next((x for x in room["floor"] if x["name"] == target), None); sp = a.get("spot", 1) if a else None
                if a is None: out.append(f"      ({p['name']}: there is no '{target}' on the floor.)"); verb = "stay"
            if verb in ("shoulder",): sp = len(room["spots"]) - 1
            if verb == "feed":
                if target in by and by[target]["t"] == "machine": sp = by[target]["round"][c]
                else: verb = "stay"
            if sp is not None: p["spot"] = sp
            sp = None if verb == "hide" else p["spot"]
            if wm is not None and sp is not None and wm[c] == sp:
                p["out"] = "shown out"
                for a in p["hands"]: a["spot"] = sp
                room["floor"] += p["hands"]; p["hands"] = []
                out.append(f"      The watchman's torch found {p['name']} at the {room['spots'][sp]}. {p['name']} is shown out, keeping only what went up the tube."); continue
            stopped = False
            for m in (at.get(sp, []) if sp is not None else []):
                if not m.get("off"): s["known"][f"{idx}:{m['name']}:c{c}"] = sp
                g = shield.get(p["name"])
                pass
                if m["kind"] == "shut":
                    if verb in ("search", "stamp", "sign") or verb == "shoulder":
                        out.append(f"      The {m['name']} was standing at the {room['spots'][sp]}. {p['name']} could not get near it."); stopped = True
                    continue
                if g is not None:
                    g["took"] += 1
                    out.append(f"      The {m['name']} came through the {room['spots'][sp]}. {g['name']} was in front of {p['name']} and took it ({g['took']} of {g['plating']}).")
                    continue
                if m["kind"] == "take":
                    paper = next((a for a in p["hands"] if a["paper"]), None)
                    if paper:
                        p["hands"].remove(paper); out.append(f"      The {m['name']} was running at the {room['spots'][sp]} and took {worth(paper)} out of {p['name']}'s hand. It is gone.")
                    else: out.append(f"      The {m['name']} was running at the {room['spots'][sp]}. {p['name']} had no papers for it to take.")
                    continue
                for a in p["hands"]: a["spot"] = sp
                room["floor"] += p["hands"]; n = len(p["hands"]); p["hands"] = []
                out.append(f"      The {m['name']} came through the {room['spots'][sp]}" + (", a spot off its habit," if m.get("off") else "") + f" and knocked {p['name']} flat" + (", scattering everything in hand." if n else ".") + f" {p['name']} lost this count.")
                noise(s, idx, p["name"], out, spot=sp); stopped = True
            if stopped or verb in ("hide", "stay", None): continue
            if verb == "read" and target in by and by[target]["t"] == "read":
                if dark: out.append(f"      {p['name']} cannot read the {target} in the dark."); continue
                t = by[target]; t["read"] = True; m = by[t["of"]]
                for cc, s2 in enumerate(m["round"]): s["known"][f"{idx}:{m['name']}:c{cc}"] = s2
                out.append(f"      {p['name']} read the {target}: the {m['name']} is at {round_text(room, m)}.")
            elif verb == "operate" and target in by and by[target]["t"] == "clock":
                by[target]["done"] = True
                if idx not in s["clocked_in_rooms"]: s["clocked_in_rooms"].append(idx)
                out.append(f"      {p['name']} punched the time clock.")
            elif verb in ("stamp", "sign") and target in by and by[target]["t"] == "box":
                bx = by[target]
                if verb == "stamp":
                    st = next((a for a in p["pockets"] if a["name"] == "stamp"), None)
                    if not st: out.append(f"      {p['name']} has no stamp."); continue
                    if "stamp" in bx["wants"] and not bx.get("stamped"):
                        p["pockets"].remove(st); bx["stamped"] = True; out.append(f"      {p['name']} stamped the chit on the {target}.")
                    elif "two" in bx["wants"] and len(bx["sigs"]) < 2 and "a counter-stamp" not in bx["sigs"]:
                        p["pockets"].remove(st); bx["sigs"].append("a counter-stamp"); out.append(f"      {p['name']} counter-stamped the {target} in place of a second signature.")
                else:
                    if p["name"] not in bx["sigs"]: bx["sigs"].append(p["name"]); out.append(f"      {p['name']} signed for the {target}.")
                check_open(s, idx, bx, out)
            elif verb == "search" and target in by and by[target]["t"] == "box":
                bx = by[target]; check_open(s, idx, bx, out)
                if not bx["open"]:
                    out.append(f"      {p['name']} tried the {target}. It still wants: {', '.join(missing(s, idx, bx))}."); continue
                if bx["searched"] >= len(bx["layers"]): out.append(f"      {p['name']} searched the {target}: empty."); continue
                layer = bx["layers"][bx["searched"]]; bx["searched"] += 1
                for a in sorted(layer, key=lambda x: -x["value"]):
                    a["spot"] = bx["spot"]; pick_up(s, p, a, out, room)
            elif verb == "take":
                a = next((x for x in room["floor"] if x["name"] == target), None)
                if a: room["floor"].remove(a); pick_up(s, p, a, out, room)
            elif verb == "feed" and target in by and by[target]["t"] == "machine":
                cd = next((a for a in p["pockets"] if a["name"] == "punch card"), None)
                if cd: p["pockets"].remove(cd); by[target]["gone"] = True; out.append(f"      {p['name']} fed a punch card to the {target}. It trundled off to another floor.")
                else: out.append(f"      {p['name']} has no punch card.")
            elif verb == "shoulder" and room["door"]:
                room.setdefault("shoulders", []).append(p["name"])
        # tenders that act on this count
        for p in crew:
            b = plans[p["name"]].get("bot"); t = p["tender"]
            if not b or b[0] != c or b[1] in ("shield", "hold") or t["station"] is not None: continue
            if b[1] == "lift": continue
            if b[1] not in ("force", "tool", "carry"):
                out.append(f"      ({t['name']}: '{b[1]}' is not something a tender can do.)"); continue
            verb, target = b[1], b[2]
            helpers = sum(1 for q in crew if plans[q["name"]]["me"][c] == ("help", t["name"]) or plans[q["name"]]["me"][c] == ("help", p["name"]))
            if verb == "force":
                if target == "door" and room["door"]:
                    helpers += len(room.get("shoulders", [])); room["shoulders"] = []
                    noise(s, idx, p["name"], out, 1, t, p["spot"])
                    if t["motors"] + helpers >= room["door"]["force"]: room["door"] = None; out.append(f"      {t['name']} forced the far door.")
                    else: out.append(f"      {t['name']} leaned on the far door (force {room['door']['force']}) and it held.")
                elif target in by and by[target]["t"] == "box" and not by[target]["open"] and "force" in by[target]["brute"]:
                    noise(s, idx, p["name"], out, 1, t, p["spot"])
                    if t["motors"] + helpers >= by[target]["brute"]["force"]: by[target]["open"] = True; out.append(f"      {t['name']} forced the {target}.")
                    else: out.append(f"      {t['name']} heaved at the {target} (force {by[target]['brute']['force']}) and it held.")
                else: out.append(f"      {t['name']} found nothing there that force would open.")
            elif verb == "tool":
                if t["uses"] <= 0 or not t["tool"]: out.append(f"      {t['name']} has no tool charge left."); continue
                if t["tool"] == "saw":
                    if target == "door" and room["door"]:
                        t["uses"] -= 1; noise(s, idx, p["name"], out, 1, t, p["spot"]); room["door"] = None; out.append(f"      {t['name']} sawed the lock out of the far door.")
                    elif target in by and by[target]["t"] == "box" and "cut" in by[target]["brute"] and not by[target]["open"]:
                        t["uses"] -= 1; noise(s, idx, p["name"], out, 1, t, p["spot"]); bx = by[target]; bx["cuts"] = bx.get("cuts", 0) + 1
                        if bx["cuts"] >= bx["brute"]["cut"]: bx["open"] = True; out.append(f"      {t['name']} sawed through the {target}. It is open.")
                        else: out.append(f"      {t['name']} sawed at the {target}. One more cut will do it.")
                    else: out.append(f"      A saw is no use on that.")
                elif t["tool"] == "jack":
                    if target == "door" and room["door"]:
                        t["uses"] -= 1
                        if t["motors"] + 2 + helpers >= room["door"]["force"]: room["door"] = None; out.append(f"      {t['name']} jacked the far door off its latch without a sound.")
                        else: out.append(f"      {t['name']}'s jack was not enough for the far door.")
                    elif target in by and by[target]["t"] == "box" and "force" in by[target]["brute"] and not by[target]["open"]:
                        t["uses"] -= 1
                        if t["motors"] + 2 + helpers >= by[target]["brute"]["force"]: by[target]["open"] = True; out.append(f"      {t['name']} jacked the {target} open without a sound.")
                        else: out.append(f"      {t['name']}'s jack was not enough for the {target}.")
                    else: out.append(f"      A jack is no use on that.")
                elif t["tool"] == "horn":
                    t["uses"] -= 1
                    tgt = int(target) if target and target.isdigit() else 0
                    s["divert"] = tgt; s["wait"] = 2
                    out.append(f"      {t['name']} threw its voice down the corridor. The watchman ({wm_where(s)}) will go to room {tgt} and listen there.")
            elif verb == "carry":
                a = next((x for x in room["floor"] if x["name"] == target), None)
                if a and a["hands"] == 1 and len(t["load"]) < t["frame"]: room["floor"].remove(a); t["load"].append(a); out.append(f"      {t['name']} picked up {worth(a)}.")
        if room.get("shoulders") and room["door"]:
            n = len(room["shoulders"]); who = " and ".join(room["shoulders"]); room["shoulders"] = []
            noise(s, idx, who, out, spot=len(room["spots"]) - 1)
            if n >= room["door"]["force"]: room["door"] = None; out.append(f"      {who} put a shoulder to the far door and it gave.")
            else: out.append(f"      {who} put a shoulder to the far door (force {room['door']['force']}) and it held.")
    s.pop("_wm", None); s.pop("_c", None)
    tick(s, out)
    return out

def missing(s, idx, bx):
    m = []
    if "clock" in bx["wants"] and idx not in s["clocked_in_rooms"]: m.append("somebody clocked in on this room's time clock")
    if "stamp" in bx["wants"] and not bx.get("stamped"): m.append("a stamp")
    if "two" in bx["wants"] and len(bx["sigs"]) < 2: m.append(f"two signatures (has {len(bx['sigs'])})")
    return m

def check_open(s, idx, bx, out):
    if not bx["open"] and not missing(s, idx, bx):
        bx["open"] = True; out.append(f"      The {bx['name']} has everything it wanted. It opens.")

def go(s, names, choice):
    ps = [P(s, n) for n in names]; idx = ps[0]["room"]; room = s["rooms"][idx]; parts = choice.split()
    if any(p["room"] != idx or p["out"] for p in ps): return "Those people are not together."
    if any(p["pinned"] for p in ps): return "The watchman is in this room. You must play a round here (hiding is safe) before you can move."
    if parts[0] == "on":
        j = int(parts[1])
        if j not in room["exits"]: return "No such way on."
        if j != 7 and room["door"] is not None:
            if (s.get("master") or any(k["door"] == idx for k in s["ring"])):
                room["door"] = None; msg = "The key on the ring fits. "
            elif room["held_open"]: msg = f"{room['held_open']} is holding the door. "
            else: return f"The far door is shut (force {room['door']['force']}; its key is " + ("kept in another room" if room['door'].get('elsewhere') else "somewhere in this room") + ")."
        else: msg = ""
    elif parts[0] == "back":
        if "back" not in room: return "Nowhere to go back to."
        j = room["back"]; msg = ""
    else: return "?"
    wm_there = s["watch"] == j and j != 0
    for p in ps:
        p["room"] = j; p["spot"] = 0; p["pinned"] = wm_there
        if j not in p["entered"]: p["entered"].append(j); p["charge"] += CH_ROOM
    s["rooms"][j]["rounds"] = 0
    lamp = lamp_in(s, j); nm = 0
    for m in s["rooms"][j]["things"]:
        if m["t"] == "machine" and not m["gone"]:
            nm += 1
            if lamp >= 4 or (lamp >= 3 and nm == 1):
                for cc, sp in enumerate(m["round"]): s["known"][f"{j}:{m['name']}:c{cc}"] = sp
    note = []
    tick(s, note)
    extra = ""
    if s["watch"] == j and j != 0: extra = " THE WATCHMAN IS IN THIS ROOM: you must play a round here before you can move again."
    return msg + "Moved to room " + str(j) + "." + ("\n" + "\n".join(note) if note else "") + extra

def find_named(pool, nm):
    nm = nm.strip().lower()
    return next((x for x in pool if x["name"].lower() == nm), None) or next((x for x in pool if x["name"].lower().startswith(nm) or nm.startswith(x["name"].lower())), None)

def do(s, name, words):
    p = P(s, name); idx = p["room"]; room = s["rooms"][idx]; t = p["tender"]
    if p["out"]: return f"{name} has left."
    w = words.split()
    if w[0] == "give":                               # give <article> to <name>   (anywhere, between rounds)
        to = P(s, w[-1]); nm = " ".join(w[1:-2])
        if to["room"] != idx or to["out"]: return "They are not here."
        for src in (p["hands"], p["pockets"], t["load"]):
            a = find_named(src, nm)
            if a:
                dst = to["pockets"] if a["hands"] == 0 else to["hands"]
                if a["hands"] == 0 and len(to["pockets"]) >= POCKETS: return "Their pockets are full."
                if a["hands"] > 0 and held(to) + a["hands"] > HANDS:
                    if a["hands"] == 1 and len(to["tender"]["load"]) < to["tender"]["frame"]: dst = to["tender"]["load"]
                    else: return "They have no room."
                src.remove(a); dst.append(a); return f"{name} handed {worth(a)} to {to['name']}."
        return "You are not carrying that."
    if w[0] == "drop":
        nm = " ".join(w[1:])
        for src in (p["hands"], p["pockets"], t["load"]):
            a = find_named(src, nm)
            if a: src.remove(a); a["spot"] = 0; (room.get("shelf") if room["kind"] == "landing" else room["floor"]).append(a); return f"{name} left {worth(a)} " + ("on the landing shelf." if room["kind"] == "landing" else "on the floor by the door.")
        return "You are not carrying that."
    if w[0] == "load":                                # move something between hands and the tender
        nm = " ".join(w[1:])
        a = find_named(p["hands"], nm)
        if a and a["hands"] == 1 and len(t["load"]) < t["frame"] and t["station"] is None: p["hands"].remove(a); t["load"].append(a); return f"{t['name']} takes {worth(a)}."
        a = find_named(t["load"], nm)
        if a and held(p) + 1 <= HANDS: t["load"].remove(a); p["hands"].append(a); return f"{name} takes {worth(a)} back in hand."
        return "Cannot."
    if w[0] == "station":                             # leave the tender holding this room's far door open until the whistle
        if room["door"] is None and room["held_open"] is None: return "There is no shut door here to hold."
        if t["station"] is not None: return "It is already on station."
        if room["door"] is not None:
            if not ((s.get("master") or any(k["door"] == idx for k in s["ring"]))): return "The door has to be opened first."
            room["door"] = None
        room["held_open"] = t["name"]; t["station"] = idx; room["floor"] += t["load"]; t["load"] = []
        return f"{t['name']} is left holding the far door of room {idx}. It stays there until the whistle; {name} goes on without it."
    if room["kind"] != "landing": return "That can only be done on a landing (or it is not a free action)."
    if w[0] == "tube":
        used = p["tubed"].get(str(idx), 0); names = [x.strip() for x in " ".join(w[1:]).split(",") if x.strip()]; sent = []
        for nm in names:
            if used + len(sent) >= TUBE: break
            for src in (p["hands"], t["load"], p["pockets"]):
                a = find_named([x for x in src if x["tube"]], nm)
                if a: src.remove(a); p["sent"].append(a); sent.append(worth(a)); break
        p["tubed"][str(idx)] = used + len(sent)
        return f"{name} sent up the tube: {', '.join(sent) or 'nothing (heavy things, cash and keys do not fit)'}. {TUBE - p['tubed'][str(idx)]} more will go from this landing."
    if w[0] == "clock":
        if idx == 0: return "The clock by the lift is the one you clocked in on."
        if idx in p["clocked"]: return "You have already punched this clock."
        p["clocked"].append(idx); p["boxes"] += CLOCK_ADDS; return f"{name} punched the landing clock. {p['boxes']} boxes left on the card."
    if w[0] == "board":
        s["book"] = True; return "The watchman's book hangs by the notice board. From now on, when he is in a room with you, you will see which spot he checks on each count."
    if w[0] == "shelf":
        nm = " ".join(w[1:]); a = find_named(room["shelf"], nm)
        if not a: return "Not on the shelf."
        room["shelf"].remove(a); out = []; pick_up(s, p, a, out, room); return out[0].strip()
    if w[0] == "leave":
        if p["pinned"] and idx != 0: return "The watchman is on this landing. Play a round here first (hiding is safe)."
        p["out"] = "walked out"; return f"{name} walks out by the lift." + summary(p)
    return "?"

def kept(p):
    v = sum(a["value"] for a in p["sent"])
    if p["out"] == "walked out": v += sum(a["value"] for a in p["hands"] + p["pockets"] + p["tender"]["load"])
    return v

def summary(p):
    home = [worth(a) for a in p["sent"]] + ([worth(a) for a in p["hands"] + p["pockets"] + p["tender"]["load"]] if p["out"] == "walked out" else [])
    return f"\n  {p['name']}: {p['out']} · charge spent {p['charge']} · worth kept {kept(p)} ({kept(p) / max(1, p['charge']):.0f} a charge; hauling pays 25) · home with: {', '.join(home) or 'nothing'}"

def show(s, name=None):
    p = P(s, name) if name else next(q for q in s["people"] if q["out"] is None)
    idx = p["room"]; room = s["rooms"][idx]; L = []
    dark = room["dark"] and lamp_in(s, idx) < 1
    L.append(f"ROOM {idx} · {room['kind'].upper()}" + (" · DARK (nothing can be read without a lamp)" if dark else ""))
    d = len(path(s["watch"], idx)) - 1
    if s.get("divert") is not None: nxt = "listening" if s["watch"] == s["divert"] else f"heading for the noise in room {s['divert']}"
    else: nxt = "on his round, walking " + ("inward (toward the back office)" if s["dir"] > 0 else "outward (toward the lift)")
    L.append("WATCHMAN  " + wm_where(s) + (" · HERE" if d == 0 and idx != 0 else f" · {d} room(s) from you") + " · " + nxt + " · he moves a room every time anyone plays a round or walks a room")
    if d == 0 and idx != 0:
        if s["book"]: L.append("          HIS TORCH this round: " + ", ".join(f"count {c + 1} {room['spots'][min(x, len(room['spots']) - 1)]}" for c, x in enumerate(s["wm_round"])) + ". Anyone standing there and not hiding is shown out.")
        else: L.append("          Nobody in your crew has looked at his book, so you do not know where his torch will fall.")
    L.append("SPOTS  " + " | ".join(room["spots"]))
    for t in room["things"]:
        if t["t"] == "machine":
            if t["gone"]: L.append(f"  {t['name']}: gone"); continue
            ks = [s["known"].get(f"{idx}:{t['name']}:c{c}") for c in range(3)]
            rd = ", ".join(f"count {c + 1} " + (room["spots"][k] if k is not None else "?") for c, k in enumerate(ks))
            does = {"knock": "knocks you down (you drop what you hold, and it is LOUD)", "take": "takes one paper out of your hand", "shut": "stands in the way: nothing at its spot can be opened or searched"}[t["kind"]]
            L.append(f"  {t['name']} [machine, push {t['push']}] {does}. Habit: {rd} (one count in six it is a spot off)")
        elif t["t"] == "read": L.append(f"  {t['name']} [read] at the {room['spots'][t['spot']]}: tells the round of the {t['of']}" + (" · read" if t["read"] else ""))
        elif t["t"] == "clock": L.append(f"  time clock [operate] at the {room['spots'][t['spot']]}" + (" · punched" if t["done"] else ""))
        elif t["t"] == "box":
            left = len(t["layers"]) - t["searched"]
            st = "empty" if left <= 0 else f"{left} drawer(s) unsearched"
            if not t["open"]:
                br = " or ".join(([f"saw it ({t['brute']['cut'] - t.get('cuts', 0)} cut(s))"] if "cut" in t["brute"] else []) + ([f"force {t['brute']['force']}"] if "force" in t["brute"] else []))
                st += f" · LOCKED. Plate: wants {', '.join(missing(s, idx, t)) or 'nothing more'}" + (f". Otherwise: {br}" if br else "")
            L.append(f"  {t['name']} [search] at the {room['spots'][t['spot']]}: {st}")
    if room["floor"]: L.append("ON THE FLOOR [take]  " + ", ".join(f"{worth(a)} at the {room['spots'][a.get('spot', 1)]}" for a in room["floor"]))
    if room["kind"] == "landing":
        L.append(f"LANDING  free here, no round needed: tube (up to {TUBE} a person), " + ("clock (+2 boxes), " if idx else "") + "board (the watchman's book), shelf, leave")
        if room["shelf"]: L.append("ON THE SHELF  " + ", ".join(worth(a) for a in room["shelf"]))
    if room["exits"]:
        d = room["door"]
        L.append("WAY ON  " + "; ".join(f"room {j} ({s['rooms'][j]['kind']})" + ((f" · door shut: force {d['force']}, or the key from this room" + (" (YOU HAVE IT)" if (s.get("master") or any(k["door"] == idx for k in s["ring"])) else (" (kept in another room)" if d and d.get("elsewhere") else ""))) if d and j != 7 else "") + (f" · held open by {room['held_open']}" if room["held_open"] and j != 7 else "") for j in room["exits"]))
    if "back" in room: L.append(f"WAY BACK  room {room['back']} ({s['rooms'][room['back']]['kind']})")
    L.append("KEY RING  " + ("the watchman's own ring: every door" if s.get("master") else (", ".join(f"far door of room {k['door']}" for k in s["ring"]) if s["ring"] else "empty")) + " (shared by the crew)")
    if lamp_in(s, idx) >= 5:
        for j in room["exits"]:
            rj = s["rooms"][j]
            L.append(f"YOUR LAMP SHOWS room {j}: " + "; ".join((f"{t['name']} at {round_text(rj, t)}" if t["t"] == "machine" else t["name"] + (" (locked)" if t["t"] == "box" and not t["open"] else "")) for t in rj["things"]))
    L.append("IN THIS ROOM")
    for q in here(s, idx):
        t = q["tender"]
        card = f"{q['boxes']} box(es) left" if q["boxes"] else "ON OVERTIME: each round you play brings the watchman a room nearer"
        L.append(f"  {q['name']} · standing at the {room['spots'][min(q['spot'], len(room['spots']) - 1)]} · card: {card} · charge spent {q['charge']} · sent home {len(q['sent'])}")
        L.append(f"     hands [{', '.join(worth(a) for a in q['hands'])}] pockets [{', '.join(a['name'] for a in q['pockets'])}]")
        if t["station"] is not None: L.append(f"     tender {t['name']}: on station at the door of room {t['station']}")
        else: L.append(f"     tender {t['name']}: carrying [{', '.join(worth(a) for a in t['load'])}] of {t['frame']} · force {t['motors']} · lamp {t['lamp']} · quiet acts left {t['silent']} · tool {t['tool']} x{t['uses']} · knocks it can take {t['plating']} (taken {t['took']})")
    others = [q for q in s["people"] if q["room"] != idx and q["out"] is None]
    if others: L.append("ELSEWHERE  " + ", ".join(f"{q['name']} in room {q['room']}" for q in others))
    gone = [q for q in s["people"] if q["out"]]
    if gone: L.append("LEFT  " + ", ".join(f"{q['name']} ({q['out']})" for q in gone))
    return "\n".join(L)

def parse_plan(text, s):
    plans = {}
    for line in text.strip().splitlines():
        if ":" not in line: continue
        who, rest = line.split(":", 1); who = who.strip(); rest = rest.strip()
        if who.endswith(" tender"):
            name = who[:-7].strip(); parts = rest.split()
            if not parts or parts[0] in ("nothing", "stay"): plans.setdefault(name, {})["bot"] = None; continue
            c = int(parts[0]) - 1; verb = parts[1]; target = " ".join(parts[2:]) or None
            plans.setdefault(name, {})["bot"] = (c, verb, target)
        else:
            acts = []
            for a in rest.split("/"):
                a = a.strip(); pp = a.split(" ", 1)
                acts.append((pp[0], pp[1].strip() if len(pp) > 1 else None) if a else ("stay", None))
            plans.setdefault(who, {})["me"] = (acts + [("stay", None)] * 3)[:3]
    for n in plans:
        plans[n].setdefault("me", [("stay", None)] * 3); plans[n].setdefault("bot", None)
    return plans

def main():
    a = sys.argv[1:]
    if a[0] == "smoke":
        import itertools
        for i in range(int(a[1]) if len(a) > 1 else 200):
            rng = random.Random(i); s = new_state(i, [("a", rng.choice(list(TENDERS))), ("b", rng.choice(list(TENDERS)))])
            for _ in range(40):
                live = [p for p in s["people"] if p["out"] is None]
                if not live: break
                idx = live[0]["room"]; grp = [p for p in live if p["room"] == idx]; room = s["rooms"][idx]
                names = [t["name"] for t in room["things"]] + ["door"]
                plans = {}
                for p in grp:
                    me = [(rng.choice(["read", "search", "hide", "operate", "stamp", "sign", "take", "shoulder", "feed", "stay"]), rng.choice(names)) for _ in range(3)]
                    plans[p["name"]] = dict(me=me, bot=(rng.randrange(3), rng.choice(["shield", "hold", "force", "tool", "carry", "lift"]), rng.choice(names + [p["name"], "3"])))
                resolve(s, plans); show(s, grp[0]["name"])
                live = [p for p in grp if p["out"] is None]
                if not live: continue
                mv = rng.choice(["on", "back", "stay", "leave", "tube"])
                if mv == "on" and room["exits"]: go(s, [p["name"] for p in live], f"on {rng.choice(room['exits'])}")
                elif mv == "back": go(s, [p["name"] for p in live], "back")
                elif mv == "leave": [do(s, p["name"], "leave") for p in live]
                elif mv == "tube": [do(s, p["name"], "tube stationery,blueprint") for p in live]
        print("smoke ok"); return
    if a[0] == "new":
        s = new_state(int(a[2]), [tuple(x.split("=")) for x in a[3].split(",")]); json.dump(s, open(a[1], "w")); print(show(s)); return
    s = json.load(open(a[1]))
    if a[0] == "join":
        n, t = a[2].split("="); s["people"].append(new_person(n, t)); print(f"{n} clocks in at the lift with {t}."); print(show(s, n))
    elif a[0] == "show": print(show(s, a[2] if len(a) > 2 else None))
    elif a[0] == "plan":
        plans = parse_plan(open(a[2]).read(), s)
        rooms = {P(s, n)["room"] for n in plans}
        if len(rooms) != 1: print("Everyone named in a plan must be in the same room."); return
        missing_people = [p["name"] for p in here(s, rooms.pop()) if p["name"] not in plans]
        for n in missing_people: plans[n] = dict(me=[("hide", None)] * 3, bot=None)
        if missing_people: print(f"({', '.join(missing_people)} had no plan and hid.)")
        print("THE ROUND PLAYS"); print("\n".join(resolve(s, plans))); print()
        live = [n for n in plans if P(s, n)["out"] is None]
        for n in plans:
            if P(s, n)["out"]: print(summary(P(s, n)))
        if live: print(show(s, live[0])); print("\nNEXT: plan again (1 charge each), or go, or a free action.")
    elif a[0] == "go": print(go(s, a[2].split(","), " ".join(a[3:]))); print(); print(show(s, a[2].split(",")[0]))
    elif a[0] == "do": print(do(s, a[2], " ".join(a[3:])))
    json.dump(s, open(a[1], "w"))

if __name__ == "__main__":
    main()
