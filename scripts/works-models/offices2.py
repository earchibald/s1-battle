"""
The Offices: paper model, second cut.

Changes from the first cut, each one forced by what the first cut showed:
  - a machine is always somewhere: its round names a spot on every count, and it patrols the spots
    where the good things are, so not knowing its round is a real risk
  - the timesheet: a party clocks in and has a number of exchanges before overtime; in overtime every
    exchange raises the alarm. Without this a careful party was under no pressure at all
  - picking something up may drop something else: hands were the binding limit, not the alarm
  - once the watchman is out he is in the room on a round of his own, and a companion cannot guard
    against him
  - a department is rated for a headcount, and what it holds scales with the rating

  python3 offices2.py mc [runs] [seed]
  python3 offices2.py new <state.json> <seed> name=companion[,name=companion] [rating]
  python3 offices2.py show <state.json>
  python3 offices2.py plan <state.json> <plan.txt>
  python3 offices2.py move <state.json> on N | back | leave
"""
from __future__ import annotations
import json, random, sys, copy, statistics

N = dict(counts=3, charge_in=6, charge_room=2, charge_again=1, charge_back=0, value=0.4,
         alarm_watchman=4, alarm_out=8, alarm_knock=1, alarm_fight=2, alarm_breach=2,
         timesheet=6, clock_adds=2, tube=3, hands=2, budget=30)
COST = [0, 1, 3, 6, 10, 15]
STATS = ("carry", "guard", "force", "lamp", "quiet", "battery")
COMPANIONS = {
    "trolley":  dict(carry=2, guard=1, force=1, lamp=1, quiet=1, battery=0, tool=None,    fight=0),
    "porter":   dict(carry=4, guard=2, force=3, lamp=1, quiet=1, battery=1, tool="grab",  fight=0),
    "sneak":    dict(carry=1, guard=1, force=1, lamp=4, quiet=4, battery=2, tool="saw",   fight=0),
    "bruiser":  dict(carry=1, guard=3, force=4, lamp=0, quiet=0, battery=3, tool="ram",   fight=3),
    "allround": dict(carry=2, guard=2, force=2, lamp=3, quiet=2, battery=2, tool="saw",   fight=0),
    "lantern":  dict(carry=2, guard=2, force=1, lamp=5, quiet=1, battery=1, tool="torch", fight=0),
    "shield":   dict(carry=2, guard=4, force=3, lamp=1, quiet=1, battery=1, tool="grab",  fight=0),
}
for _n, _c in COMPANIONS.items():
    _c["name"] = _n
    _c["cost"] = sum(COST[_c[k]] for k in STATS) + (6 if _c["fight"] else 0)
    assert _c["cost"] <= N["budget"], (_n, _c["cost"])
LOUD = {"ram": 2, "hammer": 2, "saw": 1, "flipper": 1, "torch": 1, "grab": 0}

def mk_find(rng, tier, mult=1.0):
    def v(a, b): return int(rng.randint(a, b) * mult * N["value"])
    if tier == "cash":      return dict(name="petty cash", value=v(30, 70), hands=1, tube=False, kind="cash")
    if tier == "small":     return dict(name=rng.choice(["stationery", "punch tape", "tin of tea"]), value=v(40, 80), hands=1, tube=True, kind="small")
    if tier == "stamp":     return dict(name="stamp", value=40, hands=0, tube=True, kind="pocket")
    if tier == "card":      return dict(name="punch card", value=40, hands=0, tube=True, kind="pocket")
    if tier == "document":  return dict(name=rng.choice(["timetable fragment", "routing slip", "sign table"]), value=v(180, 320), hands=1, tube=True, kind="document")
    if tier == "blueprint": return dict(name="blueprint", value=v(280, 420), hands=1, tube=True, kind="blueprint")
    if tier == "furniture": return dict(name=rng.choice(["desk lamp", "hat stand", "wall clock"]), value=v(200, 340), hands=1, tube=False, kind="furniture")
    if tier == "prize":     return dict(name=rng.choice(["Chairman's portrait", "great ledger", "boardroom clock"]), value=v(900, 1300), hands=2, tube=False, kind="prize")
    raise ValueError(tier)

def mk_machine(rng, name, beat, push, strength):
    rnd = [rng.choice(beat) for _ in range(N["counts"])]
    if rng.random() < 0.35:
        rnd[rng.randrange(N["counts"])] = None        # out of the room for one count
    return dict(t="machine", name=name, round=rnd, push=push, strength=strength, gone=False)

def container(name, spot, layers, lock=None):
    return dict(t="container", name=name, spot=spot, depth=len(layers), layers=layers, lock=lock, searched=0, open=False)

def gen_room(rng, kind, wing, rating):
    m = 1.0 + 0.5 * wing            # deeper is richer
    r = dict(kind=kind, things=[], loose=[], exits=[], visited=False, exchanges=0, quiet_used={}, guard_used={}, door=None)
    T = r["things"]
    extra = rating - 1              # more to find in a department rated for more people
    if kind == "landing":
        r["spots"] = ["stairhead", "lobby", "tube"]
        T.append(dict(t="tube", name="tube", spot=2))
        T.append(dict(t="readable", name="notice board", spot=1, gives="watchman", read=False))
        if wing > 0:
            T.append(dict(t="clock", name="time clock", spot=1, done=False))
    elif kind == "corridor":
        r["spots"] = ["near end", "middle", "far end"]
        T.append(mk_machine(rng, "mail cart", [0, 1, 2], 2, 2))
        T.append(dict(t="readable", name="cart timetable", spot=0, gives="round", of="mail cart", read=False))
        T.append(container("pigeonholes", 1, [[mk_find(rng, rng.choice(["small", "cash", "stamp", "card"]), m)]]))
        for _ in range(extra):
            T.append(container(f"mail sack {_ + 1}", 2, [[mk_find(rng, rng.choice(["small", "document"]), m)]]))
        if rng.random() < 0.4:
            r["door"] = dict(kind="force", rating=rng.randint(1, 3))
            T[2]["layers"][0].append(dict(name="door key", value=0, hands=0, tube=False, kind="pocket"))
    elif kind == "office":
        r["spots"] = ["door", "aisle", "desks", "far wall"]
        T.append(mk_machine(rng, "floor polisher", [1, 2, 3], 2, 3))
        T.append(dict(t="readable", name="desk diary", spot=2, gives="round", of="floor polisher", read=False))
        T.append(container("desks", 2, [[mk_find(rng, rng.choice(["cash", "small", "stamp", "card"]), m)]]))
        T.append(container("filing cabinet", 3, [[mk_find(rng, "small", m)], [mk_find(rng, rng.choice(["document", "document", "blueprint", "furniture"]), m)]]))
        if rng.random() < 0.5:
            T.append(dict(t="readable", name="index card", spot=1, gives="code", of="filing cabinet", read=False))
        if rng.random() < 0.5:
            lock = rng.choice([dict(kind="stamp"), dict(kind="cut", rating=rng.randint(1, 3)), dict(kind="force", rating=rng.randint(2, 4))])
            T.append(container("strongbox", 3, [[mk_find(rng, rng.choice(["document", "blueprint", "furniture"]), m)]], lock))
        for i in range(extra):
            T.append(container(f"side cabinet {i + 1}", 1, [[mk_find(rng, "small", m)], [mk_find(rng, rng.choice(["document", "furniture", "small"]), m)]]))
        if rng.random() < 0.5:
            r["door"] = rng.choice([dict(kind="force", rating=rng.randint(1, 3)), dict(kind="cut", rating=rng.randint(1, 2))])
            T[3]["layers"][1].append(dict(name="door key", value=0, hands=0, tube=False, kind="pocket"))
    elif kind == "store":
        r["spots"] = ["door", "shelves", "back"]
        if rng.random() < 0.5:
            T.append(mk_machine(rng, "franking machine", [1, 2], 3, 4))
            T.append(dict(t="readable", name="service card", spot=0, gives="round", of="franking machine", read=False))
        T.append(container("shelves", 1, [[mk_find(rng, "stamp"), mk_find(rng, "card")]]))
        T.append(container("crate", 2, [[mk_find(rng, "small", m)], [mk_find(rng, rng.choice(["furniture", "document"]), m)]]))
    elif kind == "back office":
        r["spots"] = ["door", "aisle", "desk", "strongroom", "window"]
        T.append(mk_machine(rng, "floor polisher", [1, 2], 2, 3))
        T.append(mk_machine(rng, "franking machine", [2, 3, 4], 3, 4))
        T.append(dict(t="readable", name="desk diary", spot=2, gives="round", of="floor polisher", read=False))
        T.append(dict(t="readable", name="service card", spot=1, gives="round", of="franking machine", read=False))
        T.append(dict(t="clock", name="time clock", spot=1, done=False))
        lock = rng.choice([dict(kind="stamp"), dict(kind="cut", rating=3), dict(kind="force", rating=4)])
        lock["needs_clock"] = True
        prizes = [mk_find(rng, "prize")] + [mk_find(rng, rng.choice(["blueprint", "document"]), m) for _ in range(extra)]
        T.append(container("strongroom hatch", 3, [prizes], lock))
        T.append(container("director's desk", 2, [[mk_find(rng, "cash", m)], [mk_find(rng, rng.choice(["document", "blueprint"]), m)]]))
        for i in range(extra):
            T.append(container(f"plan chest {i + 1}", 4, [[mk_find(rng, "blueprint", m)]]))
    return r

def gen_department(seed, rating=1):
    """landing 0, wing 0 (two rooms, a side store), landing 3, wing 1 (two rooms), the back office."""
    rng = random.Random(seed)
    plan = [("landing", 0), (rng.choice(["corridor", "office"]), 0), ("office", 0), ("landing", 1),
            (rng.choice(["corridor", "office"]), 1), ("office", 1), ("back office", 2), ("store", 0)]
    rooms = [gen_room(rng, k, w, rating) for k, w in plan]
    for i in range(6):
        rooms[i]["exits"].append(i + 1)
    rooms[2]["exits"].append(7)
    rooms[7]["back"] = 2
    for i in range(1, 7):
        rooms[i]["back"] = i - 1
    return rooms

def new_state(seed, party, rating=1):
    people = []
    for name, comp in party:
        c = copy.deepcopy(COMPANIONS[comp]); c.update(wear=0, load=[], battery_left=c["battery"])
        people.append(dict(name=name, hands=[], pockets=[], tubed=[], charge=N["charge_in"], out=None, companion=c, tube_used={}))
    s = dict(seed=seed, rating=rating, rooms=gen_department(seed, rating), people=people, room=0, alarm=0, seen=[0],
             boxes=N["timesheet"], watchman=False, watchman_known=False, known={}, over=False, rc=0, exchanges=0)
    enter(s, 0, free=True)
    return s

def active(s): return [p for p in s["people"] if p["out"] is None]
def rng_for(s):
    s["rc"] += 1; return random.Random(s["seed"] * 1000003 + s["rc"])
def lamp_of(s): return max([p["companion"]["lamp"] for p in active(s) if p["companion"]["wear"] <= p["companion"]["carry"] + 1] or [0])
def limit(c): return c["carry"] + 2          # wear a companion can take before it limps out

def enter(s, idx, free=False):
    room = s["rooms"][idx]
    cost = 0 if free else (N["charge_back"] if room["visited"] else N["charge_room"])
    for p in active(s): p["charge"] += cost
    s["room"] = idx
    room["exchanges"] = 0; room["quiet_used"] = {}; room["guard_used"] = {}
    lamp = lamp_of(s)
    nm = 0
    for i, t in enumerate(room["things"]):
        k = f"{idx}:{i}"
        if lamp >= 2 and t["t"] == "container" and t.get("lock"): s["known"][k + ":lock"] = True
        if t["t"] == "machine":
            nm += 1
            if lamp >= 4 or (lamp >= 3 and nm == 1): s["known"][k + ":round"] = True
            if lamp >= 2: s["known"][k + ":push"] = True
    if lamp >= 2 and room.get("door"): s["known"][f"{idx}:door"] = True
    room["visited"] = True
    if idx not in s["seen"]: s["seen"].append(idx)

def noise(s, room, comp, amount):
    used = room["quiet_used"].get(comp["name"], 0)
    cancel = min(amount, max(0, comp["quiet"] - used))
    room["quiet_used"][comp["name"]] = used + cancel
    s["alarm"] += amount - cancel
    return amount - cancel

def held(p): return sum(f["hands"] for f in p["hands"])

def pick_up(s, p, f, out, room):
    """Take a find. If hands are full, drop the cheapest thing held when the new thing is worth more."""
    if f["kind"] == "pocket":
        if f["name"] == "door key" or len([x for x in p["pockets"] if x["name"] != "door key"]) < 2:
            p["pockets"].append(f); out.append(f"   {p['name']} pocketed a {f['name']}."); return True
        return False
    c = p["companion"]
    if f["hands"] == 1 and len(c["load"]) < c["carry"] and c["wear"] <= limit(c):
        c["load"].append(f); out.append(f"   {p['name']} found {f['name']}; {c['name']} carries it."); return True
    while held(p) + f["hands"] > N["hands"]:
        cheap = min(p["hands"], key=lambda x: x["value"], default=None)
        swap = min(c["load"], key=lambda x: x["value"], default=None)
        if f["hands"] == 1 and swap is not None and swap["value"] < f["value"] and (cheap is None or swap["value"] <= cheap["value"]):
            c["load"].remove(swap); room["loose"].append(swap); c["load"].append(f)
            out.append(f"   {p['name']} found {f['name']} and left {swap['name']} behind for it."); return True
        if cheap is None or sum(x["value"] for x in p["hands"]) >= f["value"] and f["hands"] == 2:
            return False
        if cheap["value"] >= f["value"] and f["hands"] == 1:
            return False
        p["hands"].remove(cheap); room["loose"].append(cheap)
        out.append(f"   {p['name']} put down {cheap['name']}.")
    p["hands"].append(f); out.append(f"   {p['name']} picked up {f['name']}."); return True

def describe_round(room, m):
    return ", ".join(f"count {c + 1} " + (room["spots"][sp] if sp is not None else "out of the room") for c, sp in enumerate(m["round"]))

def resolve(s, plans):
    idx = s["room"]; room = s["rooms"][idx]; things = room["things"]; out = []
    byname = {t["name"]: (i, t) for i, t in enumerate(things)}
    machines = [t for t in things if t["t"] == "machine" and not t["gone"]]
    wm = None
    if s["watchman"]:
        r = rng_for(s); spots = list(range(len(room["spots"])))
        wm = dict(t="machine", name="night watchman", round=[r.choice(spots), r.choice(spots), r.choice(spots)], push=4, strength=9, gone=False)
        s["wm_round"] = wm["round"]
        machines = machines + [wm]
    s["exchanges"] += 1
    if room["exchanges"] > 0:
        for p in active(s): p["charge"] += N["charge_again"]
    room["exchanges"] += 1
    if s["boxes"] > 0:
        s["boxes"] -= 1
    else:
        s["alarm"] += 1; out.append(f"Overtime. Alarm {s['alarm']}.")
    clock_ok = lambda: any(x["t"] == "clock" and x["done"] for x in things)

    for c in range(N["counts"]):
        out.append(f"{c + 1}")
        held_m = set(); guards = {}; shoulders = []
        for p in active(s):
            verb, target = plans[p["name"]]["bot"][c]; comp = p["companion"]
            if comp["wear"] > limit(comp): continue
            if verb == "block":
                m = wm if (wm and target == "night watchman") else (byname[target][1] if target in byname else None)
                if m is None or m.get("gone"): continue
                if comp["force"] >= m["push"]:
                    held_m.add(m["name"]); out.append(f"   {comp['name']} held the {m['name']} where it stood.")
                else:
                    comp["wear"] += 1; out.append(f"   {comp['name']} tried to hold the {m['name']} and was shoved aside. Wear {comp['wear']}.")
                    s["known"][f"{idx}:{m['name']}:push"] = True
            if verb == "guard": guards[target or p["name"]] = comp
        at = {}
        for m in machines:
            if m["gone"] or m["name"] in held_m: continue
            sp = m["round"][c]
            if sp is not None: at.setdefault(sp, []).append(m)
        for p in active(s):
            verb, target = plans[p["name"]]["me"][c]
            sp = None
            if verb not in ("hide", "stay", None) and target in byname and byname[target][1]["t"] != "machine":
                sp = byname[target][1].get("spot")
            if verb == "take": sp = 1
            if verb == "punch" and target in byname: sp = 0
            hit = at.get(sp, []) if sp is not None else []
            if hit:
                m = hit[0]; g = guards.get(p["name"])
                if m["name"] == "night watchman":
                    p["out"] = "shown out"; room["loose"] += p["hands"] + p["companion"]["load"]; p["hands"] = []; p["companion"]["load"] = []
                    out.append(f"   The night watchman found {p['name']} at the {room['spots'][sp]}. {p['name']} has been shown out."); continue
                s["known"][f"{idx}:{m['name']}:seen{c}"] = True
                if g is not None:
                    used = room["guard_used"].get(g["name"], 0); room["guard_used"][g["name"]] = used + 1
                    if used < g["guard"]:
                        out.append(f"   The {m['name']} came through the {room['spots'][sp]}. {g['name']} took the knock for {p['name']}.")
                    else:
                        g["wear"] += 1; out.append(f"   The {m['name']} came through the {room['spots'][sp]}. {g['name']} took the knock for {p['name']} and is worn ({g['wear']} of {limit(g)}).")
                else:
                    s["alarm"] += N["alarm_knock"]; n = len(p["hands"]); room["loose"] += p["hands"]; p["hands"] = []
                    out.append(f"   The {m['name']} came through the {room['spots'][sp]} and knocked {p['name']}" + (", who dropped everything" if n else "") + f". Alarm {s['alarm']}.")
                    continue
            if verb == "read" and target in byname and byname[target][1]["t"] == "readable":
                i, t = byname[target]
                if lamp_of(s) < 1:
                    out.append(f"   {p['name']} cannot read the {t['name']} in the dark."); continue
                t["read"] = True
                if t["gives"] == "round":
                    mi, m = byname[t["of"]]; s["known"][f"{idx}:{mi}:round"] = True
                    out.append(f"   {p['name']} read the {t['name']}: the {m['name']} is at {describe_round(room, m)}.")
                elif t["gives"] == "code":
                    ci, cont = byname[t["of"]]; s["known"][f"{idx}:{ci}:code"] = True
                    out.append(f"   {p['name']} read the {t['name']}: it says which drawer of the {cont['name']} matters.")
                elif t["gives"] == "watchman":
                    s["watchman_known"] = True
                    out.append(f"   {p['name']} read the notice board: the watchman's rounds are posted. You will see where he is going.")
            elif verb == "search" and target in byname and byname[target][1]["t"] == "container":
                i, t = byname[target]
                if t["lock"] and not t["open"]:
                    lk = t["lock"]; s["known"][f"{idx}:{i}:lock"] = True
                    if lk.get("needs_clock") and not clock_ok():
                        out.append(f"   {p['name']} tried the {t['name']}. It wants somebody clocked in first."); continue
                    st = next((f for f in p["pockets"] if f["name"] == "stamp"), None)
                    if lk["kind"] == "stamp" and st:
                        p["pockets"].remove(st); t["open"] = True
                        out.append(f"   {p['name']} stamped the chit. The {t['name']} opened without a sound.")
                    else:
                        out.append(f"   {p['name']} tried the {t['name']}. Locked: {lk['kind']}" + (f" {lk['rating']}" if "rating" in lk else "") + "."); continue
                helpers = sum(1 for q in active(s) if q is not p and plans[q["name"]]["me"][c] == ("help", p["name"]))
                steps = t["depth"] if s["known"].get(f"{idx}:{i}:code") else 1 + helpers
                did = False
                for _ in range(steps):
                    if t["searched"] < t["depth"]:
                        layer = t["layers"][t["searched"]]; t["searched"] += 1; did = True
                        for f in sorted(layer, key=lambda x: -x["value"]):
                            if not pick_up(s, p, f, out, room):
                                room["loose"].append(f); out.append(f"   {p['name']} found {f['name']} and left it on the floor.")
                if not did: out.append(f"   {p['name']} searched the {t['name']}: empty.")
            elif verb == "operate" and target in byname and byname[target][1]["t"] == "clock":
                ck = byname[target][1]
                if not ck["done"]:
                    ck["done"] = True; s["boxes"] += N["clock_adds"]
                    out.append(f"   {p['name']} clocked in. The card has {s['boxes']} boxes left.")
            elif verb == "punch" and target in byname and byname[target][1]["t"] == "machine":
                card = next((f for f in p["pockets"] if f["name"] == "punch card"), None)
                if card:
                    p["pockets"].remove(card); byname[target][1]["gone"] = True
                    out.append(f"   {p['name']} fed a punch card to the {target}. It trundled off to another floor.")
            elif verb == "unlock" and room.get("door"):
                key = next((f for f in p["pockets"] if f["name"] == "door key"), None)
                if key:
                    p["pockets"].remove(key); room["door"] = None
                    out.append(f"   {p['name']} unlocked the far door with the key.")
                else:
                    out.append(f"   {p['name']} has no key for the far door.")
            elif verb == "shoulder" and room.get("door"):
                shoulders.append(p["name"])
            elif verb == "take":
                tgt = [x for x in room["loose"] if x["name"] == target] or sorted(room["loose"], key=lambda x: -x["value"])
                if tgt:
                    f = tgt[0]; room["loose"].remove(f)
                    if not pick_up(s, p, f, out, room): room["loose"].append(f)
            elif verb == "tube" and any(t["t"] == "tube" for t in things):
                used = p["tube_used"].get(str(idx), 0); sent = []
                pool = sorted([f for f in p["hands"] + p["companion"]["load"] + p["pockets"] if f["tube"]], key=lambda x: -x["value"])
                for f in pool:
                    if used + len(sent) >= N["tube"]: break
                    if f["kind"] == "pocket": continue           # keep tools unless nothing else
                    for where in (p["hands"], p["companion"]["load"]):
                        if f in where: where.remove(f)
                    p["tubed"].append(f); sent.append(f["name"])
                p["tube_used"][str(idx)] = used + len(sent)
                out.append(f"   {p['name']} sent up the tube: {', '.join(sent) if sent else 'nothing'}.")
        for p in active(s):
            comp = p["companion"]; verb, target = plans[p["name"]]["bot"][c]
            if verb in ("guard", "block", "stay", None) or comp["wear"] > limit(comp): continue
            if verb in ("force", "tool"):
                lk = None; ti = None
                if target == "door": lk = room.get("door")
                elif target in byname and byname[target][1]["t"] == "container":
                    ti, tt = byname[target]; lk = tt["lock"] if not tt["open"] else None
                if not lk: continue
                if lk.get("needs_clock") and not clock_ok():
                    out.append(f"   {comp['name']} tried the {target}. It will not move until somebody clocks in."); continue
                helpers = sum(1 for q in active(s) if plans[q["name"]]["me"][c] == ("help", comp["name"]))
                if verb == "force":
                    if target == "door": helpers += len(shoulders); shoulders.clear()
                    need = lk["rating"] if lk["kind"] == "force" else (lk.get("rating", 3) + 2 if lk["kind"] == "cut" else 5)
                    made = noise(s, room, comp, N["alarm_breach"])
                    if comp["force"] + helpers >= need:
                        _open(room, target, byname); out.append(f"   {comp['name']} forced the {target}." + (f" Loud: alarm {s['alarm']}." if made else " Quietly enough."))
                    else:
                        out.append(f"   {comp['name']} threw itself at the {target} and it held." + (f" Loud: alarm {s['alarm']}." if made else ""))
                    if ti is not None: s["known"][f"{idx}:{ti}:lock"] = True
                    else: s["known"][f"{idx}:door"] = True
                else:
                    if comp["battery_left"] <= 0 or not comp["tool"]:
                        out.append(f"   {comp['name']} has no charge left in its tool."); continue
                    comp["battery_left"] -= 1
                    tool = comp["tool"]
                    ok = (tool == "saw" and lk["kind"] in ("cut", "stamp")) or (tool in ("ram", "hammer")) or \
                         (tool == "grab" and lk["kind"] == "force" and comp["force"] + 1 + helpers >= lk["rating"]) or \
                         (tool == "torch" and lk["kind"] == "cut" and lk.get("rating", 9) <= 2)
                    made = noise(s, room, comp, LOUD[tool])
                    if ok:
                        _open(room, target, byname); out.append(f"   {comp['name']} used its {tool} on the {target}. It is open." + (f" Loud: alarm {s['alarm']}." if made else ""))
                    else:
                        out.append(f"   {comp['name']}'s {tool} is the wrong tool for the {target}." + (f" Loud: alarm {s['alarm']}." if made else ""))
            elif verb == "fight" and target in byname and byname[target][1]["t"] == "machine":
                m = byname[target][1]
                if m["gone"]: continue
                r = rng_for(s); pwin = min(0.9, max(0.05, 0.5 + 0.15 * (comp["fight"] + comp["force"] / 2 - m["strength"])))
                s["alarm"] += N["alarm_fight"]
                if r.random() < pwin:
                    m["gone"] = True; comp["wear"] += 1; out.append(f"   {comp['name']} fought the {m['name']} and put it out of action. Wear {comp['wear']}. Alarm {s['alarm']}.")
                else:
                    comp["wear"] += 2; out.append(f"   {comp['name']} fought the {m['name']} and lost. Wear {comp['wear']}. Alarm {s['alarm']}.")
        if shoulders and room.get("door"):
            d = room["door"]; need = d["rating"] if d["kind"] == "force" else d.get("rating", 3) + 2
            s["alarm"] += N["alarm_breach"]; s["known"][f"{idx}:door"] = True
            if len(shoulders) >= need:
                room["door"] = None; out.append(f"   {' and '.join(shoulders)} put a shoulder to the far door and it gave. Loud: alarm {s['alarm']}.")
            else:
                out.append(f"   {' and '.join(shoulders)} put a shoulder to the far door and it held. Loud: alarm {s['alarm']}.")
        for p in active(s):
            comp = p["companion"]
            if comp["wear"] > limit(comp) and comp["name"] != "trolley":
                room["loose"] += comp["load"]; comp["load"] = []; p["out"] = "limped out"
                out.append(f"   {comp['name']} can take no more and limps to the lift. {p['name']} goes with it, keeping what is in hand.")
    if s["alarm"] >= N["alarm_watchman"] and not s["watchman"]:
        s["watchman"] = True; out.append("The night watchman has started his rounds. From now on he is in the room with you.")
    if s["alarm"] >= N["alarm_out"]:
        for p in active(s):
            p["out"] = "shown out"; room["loose"] += p["hands"] + p["companion"]["load"]; p["hands"] = []; p["companion"]["load"] = []
        out.append("Security has arrived. Everyone is shown out, politely.")
    if not active(s): s["over"] = True
    return out

def _open(room, target, byname):
    if target == "door": room["door"] = None
    else: byname[target][1]["open"] = True

def do_move(s, choice):
    room = s["rooms"][s["room"]]; parts = choice.split()
    if parts[0] == "leave":
        if room["kind"] != "landing": return "You can only leave from a landing."
        for p in active(s): p["out"] = "walked out"
        s["over"] = True; return "The party walks out by the lift."
    if parts[0] == "on":
        j = int(parts[1])
        if j not in room["exits"]: return "No such way on."
        if room.get("door") is not None and j != 7: return "The far door is shut."
        enter(s, j); return "The party moves on."
    if parts[0] == "back":
        if "back" not in room: return "Nowhere to go back to."
        enter(s, room["back"])
        if s["boxes"] > 0: s["boxes"] -= 1; note = f"The walk back takes a box: {s['boxes']} left."
        else:
            s["alarm"] += 1; note = f"The walk back is on overtime. Alarm {s['alarm']}."
            if s["alarm"] >= N["alarm_watchman"]: s["watchman"] = True
            if s["alarm"] >= N["alarm_out"]:
                for p in active(s):
                    p["out"] = "shown out"; p["hands"] = []; p["companion"]["load"] = []
                s["over"] = True; note += " Security has arrived. Everyone is shown out."
        return "The party goes back. " + note
    return "?"

def kept(p):
    v = sum(f["value"] for f in p["tubed"])
    if p["out"] in ("walked out", "limped out"): v += sum(f["value"] for f in p["hands"] + p["pockets"])
    if p["out"] == "walked out": v += sum(f["value"] for f in p["companion"]["load"])
    return v

def show(s):
    idx = s["room"]; room = s["rooms"][idx]; L = []
    ot = f"{s['boxes']} boxes left on the card" if s["boxes"] > 0 else "OVERTIME: every exchange raises the alarm"
    L.append(f"ROOM {idx} · {room['kind'].upper()} · alarm {s['alarm']} of {N['alarm_out']} (watchman at {N['alarm_watchman']}) · {ot}")
    if s["watchman"]:
        L.append("THE NIGHT WATCHMAN IS IN THE ROOM. " + ("His round this exchange is not known to you: you never read a notice board." if not s["watchman_known"] else "You read his rounds: he checks a different spot each count, and hiding is safe."))
    L.append("SPOTS  " + " | ".join(room["spots"]))
    L.append("IN THE ROOM")
    for i, t in enumerate(room["things"]):
        k = f"{idx}:{i}"
        if t["t"] == "machine":
            if t["gone"]: L.append(f"  {t['name']}: gone"); continue
            rd = describe_round(room, t) if s["known"].get(k + ":round") else "round not known"
            seen = [str(c + 1) for c in range(N["counts"]) if s["known"].get(f"{idx}:{t['name']}:seen{c}")]
            if seen and not s["known"].get(k + ":round"): rd += f" (it came through on count {', '.join(seen)})"
            pu = f"push {t['push']}" if s["known"].get(k + ":push") or s["known"].get(f"{idx}:{t['name']}:push") else "push ?"
            L.append(f"  {t['name']} [machine]: {rd}; {pu}")
        elif t["t"] == "readable":
            L.append(f"  {t['name']} [read] at the {room['spots'][t['spot']]}" + (" · read" if t["read"] else ""))
        elif t["t"] == "container":
            lk = ""
            if t["lock"] and not t["open"]:
                lock = t["lock"]
                lk = (f" · locked: {lock['kind']}" + (f" {lock['rating']}" if "rating" in lock else "") + (", and wants a clock-in first" if lock.get("needs_clock") else "")) if s["known"].get(k + ":lock") else " · locked, kind not known"
            dp = " · empty" if t["searched"] >= t["depth"] else (f" · {t['depth'] - t['searched']} drawer(s) left" if t["searched"] else "")
            code = " · you know which drawer" if s["known"].get(k + ":code") and t["searched"] < t["depth"] else ""
            L.append(f"  {t['name']} [search] at the {room['spots'][t['spot']]}{lk}{dp}{code}")
        elif t["t"] == "clock":
            L.append(f"  time clock [operate] at the {room['spots'][t['spot']]}" + (" · used" if t["done"] else f" · adds {N['clock_adds']} boxes to the card"))
        elif t["t"] == "tube":
            L.append(f"  tube [tube] at the {room['spots'][t['spot']]}: takes {N['tube']} finds a person; heavy and unique things do not fit")
    if room["loose"]: L.append("ON THE FLOOR [take]  " + ", ".join(f["name"] for f in room["loose"]))
    d = room.get("door")
    ways = [j for j in room["exits"]]
    if ways:
        desc = []
        for j in ways:
            shut = d is not None and j != 7
            desc.append(f"room {j} ({s['rooms'][j]['kind']})" + ((" · door shut: " + (f"{d['kind']} {d['rating']}" if s['known'].get(f'{idx}:door') else "rating not known")) if shut else ""))
        L.append("WAY ON  " + "; ".join(desc))
    if "back" in room: L.append(f"WAY BACK  room {room['back']} ({s['rooms'][room['back']]['kind']})")
    if room["kind"] == "landing": L.append("This is a landing: you may leave by the lift from here.")
    L.append("PARTY")
    for p in s["people"]:
        c = p["companion"]
        if p["out"]: L.append(f"  {p['name']}: {p['out']}"); continue
        L.append(f"  {p['name']}: hands [{', '.join(f['name'] for f in p['hands'])}] pockets [{', '.join(f['name'] for f in p['pockets'])}] sent home {len(p['tubed'])} · charge spent {p['charge']}")
        L.append(f"    {p['name']}'s bot {c['name']}: carrying [{', '.join(f['name'] for f in c['load'])}] of {c['carry']} · guard {c['guard']} force {c['force']} lamp {c['lamp']} quiet {c['quiet']} · tool {c['tool']} x{c['battery_left']} · wear {c['wear']} of {limit(c)}")
    return "\n".join(L)

# ------------------------------------------------------------------------------------------------
# Scripted styles
# ------------------------------------------------------------------------------------------------
def style_plan(s, style):
    idx = s["room"]; room = s["rooms"][idx]; things = room["things"]; C = N["counts"]
    people = active(s); plans = {}
    danger = {}; unknown = []
    for i, t in enumerate(things):
        if t["t"] != "machine" or t["gone"]: continue
        if s["known"].get(f"{idx}:{i}:round"):
            for c, sp in enumerate(t["round"]):
                if sp is not None: danger.setdefault(sp, set()).add(c)
        else: unknown.append(t)
    wm_spots = {}
    if s["watchman"] and s["watchman_known"]:
        # a posted round: the model lets a party that read the board see this exchange's round
        r = random.Random(s["seed"] * 1000003 + s["rc"] + 1); spots = list(range(len(room["spots"])))
        for c in range(C): wm_spots.setdefault(r.choice(spots), set()).add(c)
    jobs = []      # (value guess, verb, target, spot, counts needed, who must do it)
    for i, t in enumerate(things):
        k = f"{idx}:{i}"
        if t["t"] == "container" and t["searched"] < t["depth"]:
            locked = t["lock"] and not t["open"]
            need = 1 if s["known"].get(k + ":code") else t["depth"] - t["searched"]
            worth = 150 * (t["depth"] - t["searched"]) + (300 if t["name"] in ("strongbox", "strongroom hatch") else 0) + (600 if t["name"] == "strongroom hatch" else 0)
            jobs.append(dict(worth=worth, verb="search", target=t["name"], spot=t["spot"], need=need, locked=locked, lock=t["lock"], i=i))
    jobs.sort(key=lambda j: -j["worth"])
    assigned = {p["name"]: [] for p in people}
    bots = {p["name"]: [("guard", p["name"])] * C for p in people}
    # readers first, if careful
    readers = []
    if style == "careful":
        for i, t in enumerate(things):
            if t["t"] == "readable" and not t["read"]:
                if t["gives"] == "round":
                    mi = next(j for j, m in enumerate(things) if m["name"] == t["of"])
                    if things[mi]["gone"] or s["known"].get(f"{idx}:{mi}:round"): continue
                if t["gives"] == "watchman" and (s["watchman_known"] or s["alarm"] < 2): continue
                readers.append(("read", t["name"], t["spot"]))
    need_clock = any(j["locked"] and j["lock"].get("needs_clock") for j in jobs) and not any(x["t"] == "clock" and x["done"] for x in things)
    spare_clock = next((x for x in things if x["t"] == "clock" and not x["done"]), None)
    order = list(people)
    for pi, p in enumerate(order):
        comp = p["companion"]; q = assigned[p["name"]]
        if room["kind"] == "landing" and p["tube_used"].get(str(idx), 0) < N["tube"] and any(f["tube"] and f["kind"] != "pocket" for f in p["hands"] + comp["load"]):
            q.append(("tube", "tube", 2))
        if readers: q.append(readers.pop(0))
        if spare_clock and (need_clock or s["boxes"] <= 2) and not any(a[0] == "operate" for qq in assigned.values() for a in qq):
            q.append(("operate", spare_clock["name"], spare_clock["spot"]))
    # loose things
    for f in sorted(room["loose"], key=lambda x: -x["value"]):
        tgt = min(order, key=lambda p: len(assigned[p["name"]]))
        if len(assigned[tgt["name"]]) < C and f["value"] > 100: assigned[tgt["name"]].append(("take", f["name"], 1))
    # containers
    for j in jobs:
        tgt = min(order, key=lambda p: len(assigned[p["name"]]))
        p = tgt; comp = p["companion"]
        if len(assigned[p["name"]]) >= C: continue
        if j["locked"]:
            lk = j["lock"]
            stamp_holder = next((x for x in order if any(f["name"] == "stamp" for f in x["pockets"])), None)
            if lk["kind"] == "stamp" and stamp_holder and len(assigned[stamp_holder["name"]]) < C:
                assigned[stamp_holder["name"]].append(("search", j["target"], j["spot"])); continue
            opener = None
            for x in order:
                c = x["companion"]
                if c["wear"] > limit(c): continue
                tool_ok = c["tool"] and c["battery_left"] > 0 and ((c["tool"] == "saw" and lk["kind"] in ("cut", "stamp")) or c["tool"] in ("ram", "hammer"))
                force_ok = lk["kind"] == "force" and c["force"] >= lk["rating"] and s["known"].get(f"{idx}:{j['i']}:lock")
                if not (tool_ok or force_ok): continue
                loud = LOUD.get(c["tool"], 0) if tool_ok else N["alarm_breach"]
                net = max(0, loud - max(0, c["quiet"] - room["quiet_used"].get(c["name"], 0)))
                if style == "careful" and s["alarm"] + net >= N["alarm_watchman"] and j["worth"] < 700: continue
                opener = (x, "tool" if tool_ok else "force"); break
            if opener:
                x, how = opener
                slot = 1 if lk.get("needs_clock") else 0
                bots[x["name"]][slot] = (how, j["target"])
                if len(assigned[p["name"]]) <= slot: assigned[p["name"]] += [("hide", None, None)] * (slot + 1 - len(assigned[p["name"]]))
                if len(assigned[p["name"]]) < C: assigned[p["name"]].append(("search", j["target"], j["spot"]))
            continue
        for _ in range(j["need"]):
            if len(assigned[p["name"]]) < C: assigned[p["name"]].append(("search", j["target"], j["spot"]))
    # the door
    d = room.get("door")
    door_plan = None
    if d and any(e != 7 for e in room["exits"]):
        holder = next((x for x in order if any(f["name"] == "door key" for f in x["pockets"])), None)
        if holder:
            door_plan = ("unlock", holder)
        else:
            done = False
            for x in order:
                c = x["companion"]
                tool_ok = c["tool"] and c["battery_left"] > 0 and ((c["tool"] == "saw" and d["kind"] == "cut") or c["tool"] in ("ram", "hammer"))
                if tool_ok and (style != "careful" or room["exchanges"] >= 1):
                    bots[x["name"]][C - 1] = ("tool", "door"); done = True; break
            if not done and (style != "careful" or room["exchanges"] >= 1) and not stuff_left(s):
                best = max(order, key=lambda x: x["companion"]["force"])
                bots[best["name"]][C - 1] = ("force", "door"); door_plan = ("shoulder", None)
    # schedule each person's list over the counts
    for p in order:
        comp = p["companion"]; me = []
        q = assigned[p["name"]]
        c = 0
        for act in q:
            if c >= C: break
            verb, target, sp = act
            while c < C:
                guarded = bots[p["name"]][c][0] == "guard" and comp["wear"] <= limit(comp)
                wm_risk = sp is not None and c in wm_spots.get(sp, set())
                wm_blind = s["watchman"] and not s["watchman_known"]
                risky_known = sp is not None and c in danger.get(sp, set())
                risky_unknown = sp is not None and bool(unknown)
                if wm_risk or (wm_blind and style == "careful" and verb != "tube"):
                    me.append(("hide", None)); c += 1; continue
                if verb == "hide":
                    me.append(("hide", None)); c += 1; break
                if risky_known and style != "greedy" and not (guarded and room["guard_used"].get(comp["name"], 0) < comp["guard"]):
                    me.append(("hide", None)); c += 1; continue
                if risky_unknown and style == "careful" and not guarded:
                    me.append(("hide", None)); c += 1; continue
                me.append((verb, target)); c += 1; break
        me += [("hide", None) if s["watchman"] else ("stay", None)] * (C - len(me))
        if door_plan and door_plan[0] == "unlock" and door_plan[1] is p and me[C - 1][0] in ("stay", "hide"): me[C - 1] = ("unlock", "door")
        if door_plan and door_plan[0] == "shoulder" and me[C - 1][0] in ("stay",): me[C - 1] = ("shoulder", "door")
        if style == "loud" and comp["fight"] and unknown and comp["wear"] == 0 and room["exchanges"] == 0:
            bots[p["name"]][0] = ("fight", unknown[0]["name"])
        plans[p["name"]] = dict(me=me[:C], bot=bots[p["name"]])
    return plans

def stuff_left(s):
    room = s["rooms"][s["room"]]
    openable = any(t["t"] == "container" and t["searched"] < t["depth"] and not (t["lock"] and not t["open"]) for t in room["things"])
    return openable or any(f["value"] > 100 for f in room["loose"])

def run_expedition(seed, party, style, nerve, rating=1, depth=6):
    """nerve: alarm at which the party turns for a landing. depth: the deepest room it means to reach."""
    s = new_state(seed, party, rating)
    fresh = True
    for _ in range(120):
        if s["over"]: break
        room = s["rooms"][s["room"]]; idx = s["room"]
        cap = 3 if style == "greedy" else 2
        hot = s["alarm"] >= nerve or (s["boxes"] == 0 and s["alarm"] + 2 >= nerve) or all(p["companion"]["wear"] > limit(p["companion"]) - 1 for p in active(s))
        tube_wanted = room["kind"] == "landing" and any(p["tube_used"].get(str(idx), 0) < N["tube"] and any(f["tube"] and f["kind"] != "pocket" for f in p["hands"] + p["companion"]["load"]) for p in active(s))
        clock_wanted = any(t["t"] == "clock" and not t["done"] for t in room["things"]) and room["kind"] == "landing" and not hot
        onward = [j for j in room["exits"] if j not in s["seen"] and j <= depth or (j == 7 and 7 not in s["seen"] and idx == 2)]
        door_shut = room.get("door") is not None and any(j != 7 for j in onward)
        want = (fresh and room["kind"] != "landing") or (stuff_left(s) and room["exchanges"] < cap and not hot) or (tube_wanted and room["exchanges"] < 2) \
               or (clock_wanted and room["exchanges"] < 1) or (door_shut and not hot and room["exchanges"] < cap + 2)
        if want:
            resolve(s, style_plan(s, style)); fresh = False
            continue
        fresh = True
        if not hot and onward:
            j = 7 if 7 in onward else onward[0]
            if j == 7 or room.get("door") is None:
                do_move(s, f"on {j}"); continue
        if room["kind"] == "landing":
            do_move(s, "leave"); break
        # is there still somewhere unseen behind us worth going back for? otherwise head for a landing
        back = room.get("back")
        if back is None: break
        do_move(s, "back"); fresh = False
        if s["watchman"] and s["rooms"][s["room"]]["kind"] != "landing":
            resolve(s, {p["name"]: dict(me=[("hide", None)] * 3, bot=[("guard", p["name"])] * 3) for p in active(s)})
    for p in s["people"]:
        if p["out"] is None: p["out"] = "walked out"
    return s

def mc(runs=3000, seed=1):
    rng = random.Random(seed)
    setups = [
        ("alone · trolley · careful · rated 1",     [("a", "trolley")], "careful", 4, 1, 3),
        ("alone · trolley · careful, deep",         [("a", "trolley")], "careful", 5, 1, 6),
        ("alone · trolley · greedy, deep",          [("a", "trolley")], "greedy", 6, 1, 6),
        ("alone · all-rounder · careful, deep",     [("a", "allround")], "careful", 5, 1, 6),
        ("alone · sneak · careful, deep",           [("a", "sneak")], "careful", 5, 1, 6),
        ("alone · porter · greedy, shallow",        [("a", "porter")], "greedy", 6, 1, 3),
        ("alone · porter · greedy, deep",           [("a", "porter")], "greedy", 6, 1, 6),
        ("alone · shield · greedy, deep",           [("a", "shield")], "greedy", 6, 1, 6),
        ("alone · lantern · careful, deep",         [("a", "lantern")], "careful", 5, 1, 6),
        ("alone · bruiser · loud, deep",            [("a", "bruiser")], "loud", 7, 1, 6),
        ("two · sneak+porter · careful · rated 1",  [("a", "sneak"), ("b", "porter")], "careful", 5, 1, 6),
        ("two · sneak+porter · careful · rated 2",  [("a", "sneak"), ("b", "porter")], "careful", 5, 2, 6),
        ("three · sneak+porter+shield · rated 1",   [("a", "sneak"), ("b", "porter"), ("c", "shield")], "careful", 5, 1, 6),
        ("three · sneak+porter+shield · rated 3",   [("a", "sneak"), ("b", "porter"), ("c", "shield")], "careful", 5, 3, 6),
        ("three · same, greedy · rated 3",          [("a", "sneak"), ("b", "porter"), ("c", "shield")], "greedy", 6, 3, 6),
        ("three trolleys · careful · rated 3",      [("a", "trolley"), ("b", "trolley"), ("c", "trolley")], "careful", 5, 3, 6),
        ("alone · all-rounder · careful · rated 3", [("a", "allround")], "careful", 5, 3, 6),
    ]
    print(f"{runs} expeditions a row. Credits of value kept per person; one charge of hauling is taken as 25.")
    print(f"{'party · companions · style':42}{'kept':>7}{'charge':>8}{'/charge':>9}{'x haul':>8}{'shown out':>10}{'limped':>8}{'rooms':>7}{'prize':>7}{'alarm':>7}{'overtime':>9}")
    for label, party, style, nerve, rating, depth in setups:
        vals = []; ch = []; shown = limp = prize = 0; rooms = []; al = []; ot = 0; n = 0
        for _ in range(runs):
            s = run_expedition(rng.randrange(1 << 30), party, style, nerve, rating, depth)
            for p in s["people"]:
                n += 1; vals.append(kept(p)); ch.append(max(1, p["charge"]))
                shown += p["out"] == "shown out"; limp += p["out"] == "limped out"
                got = p["tubed"] + (p["hands"] if p["out"] != "shown out" else [])
                prize += any(f["kind"] == "prize" for f in got)
            rooms.append(len(s["seen"])); al.append(s["alarm"]); ot += s["boxes"] == 0
        v = statistics.mean(vals); c = statistics.mean(ch)
        print(f"{label:42}{v:7.0f}{c:8.1f}{v / c:9.1f}{v / c / 25:8.2f}{shown / n:10.0%}{limp / n:8.0%}{statistics.mean(rooms):7.1f}{prize / n:7.0%}{statistics.mean(al):7.1f}{ot / runs:9.0%}")

def parse_plan(text, s):
    plans = {}; names = {p["name"]: p for p in active(s)}
    for line in text.strip().splitlines():
        if ":" not in line: continue
        who, rest = line.split(":", 1); who = who.strip()
        acts = []
        for a in rest.split("/"):
            a = a.strip(); parts = a.split(" ", 1)
            acts.append((parts[0], parts[1].strip() if len(parts) > 1 else None) if a else ("stay", None))
        acts = (acts + [("stay", None)] * 3)[:3]
        if who in names: plans.setdefault(who, {})["me"] = acts
        elif who.endswith(" bot") and who[:-4].strip() in names: plans.setdefault(who[:-4].strip(), {})["bot"] = acts
    for p in active(s):
        plans.setdefault(p["name"], {}); plans[p["name"]].setdefault("me", [("stay", None)] * 3); plans[p["name"]].setdefault("bot", [("guard", p["name"])] * 3)
    return plans

def finish(s):
    print("\nEXPEDITION OVER")
    for p in s["people"]:
        home = [f["name"] for f in p["tubed"]] + ([f["name"] for f in p["hands"] + p["pockets"]] if p["out"] in ("walked out", "limped out") else []) + ([f["name"] for f in p["companion"]["load"]] if p["out"] == "walked out" else [])
        print(f"  {p['name']}: {p['out']} · charge spent {p['charge']} · value kept {kept(p)} · took home: {', '.join(home) or 'nothing'}")

def main():
    a = sys.argv[1:]
    if not a or a[0] == "mc":
        mc(int(a[1]) if len(a) > 1 else 3000, int(a[2]) if len(a) > 2 else 1); return
    if a[0] == "new":
        party = [tuple(x.split("=")) for x in a[3].split(",")]
        s = new_state(int(a[2]), party, int(a[4]) if len(a) > 4 else 1)
        json.dump(s, open(a[1], "w")); print(show(s)); return
    s = json.load(open(a[1]))
    if s["over"]: print("This expedition is over."); finish(s); return
    if a[0] == "show": print(show(s)); return
    if a[0] == "plan":
        out = resolve(s, parse_plan(open(a[2]).read(), s))
        print("THE ROOM PLAYS"); print("\n".join(out)); print()
        if s["over"]: finish(s)
        else: print(show(s)); print("\nNEXT: plan again (1 charge each), or  move on N | back | leave")
    if a[0] == "move":
        print(do_move(s, " ".join(a[2:]))); print()
        if s["over"]: finish(s)
        else: print(show(s))
    json.dump(s, open(a[1], "w"))

if __name__ == "__main__":
    main()
