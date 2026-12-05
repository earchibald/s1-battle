"""
The Deep: a paper model of a scouting run.

A wing is a spine of halls with ribs off it. Counters stand on the spine, a line at the end of a rib,
dens in dead ends. A pipe runs from the line back to the spine, so "upstream" leads to the line.
A scout goes a hall at a time. What it charts and what it picks up is NOT safe until it gets back to
the wing's relay post (hall 0) or home: a scout that is worn out, or runs its cells flat, stops where
it is and its log and salvage stay in that hall.

The model asks:
  - does reading the factory (pipes, tells) beat wandering, and by how much?
  - is there a real choice between banking and pushing on?
  - how much do sensors, armour and range each matter?

  python3 deep_model.py [runs=3000] [seed=1]
"""
import random, sys, statistics
from collections import defaultdict

CH_SEND, CH_NEW, CH_OLD = 6, 4, 1
V_HALL, V_COUNTER, V_LINE, V_VANTAGE = 12, 60, 400, 60       # what a charted thing is worth to the crew, in credits

def gen_wing(rng):
    """Returns halls: id -> dict(exits=[ids], kind, hazard, den, cache, line, counter, depth, up=id toward the line or None)."""
    H = {}
    def add(depth, parent=None):
        i = len(H); H[i] = dict(id=i, exits=[], depth=depth, parent=parent, hazard=None, den=0, cache=0, line=False, counter=False, vantage=False, pipe_up=None)
        if parent is not None: H[parent]["exits"].append(i)
        return i
    spine = [add(0)]
    for d in range(1, rng.randint(6, 8)): spine.append(add(d, spine[-1]))
    rib_ends = []
    for n, s in enumerate(spine[1:]):
        for _ in range(rng.choice([0, 1, 1, 2]) if n else rng.choice([1, 2])):
            cur = s
            for k in range(rng.randint(1, 3)): cur = add(H[cur]["depth"] + 1, cur)
            rib_ends.append(cur)
    for s in spine[1::2]: H[s]["counter"] = True
    line = rng.choice(rib_ends); H[line]["line"] = True
    # the pipe: from the line back to the spine, every hall on the way knows which exit is upstream
    cur = line
    while H[cur]["parent"] is not None:
        par = H[cur]["parent"]; H[par]["pipe_up"] = cur; cur = par
    for e in rib_ends:
        if e != line:
            r = rng.random()
            if r < 0.35: H[e]["den"] = rng.randint(1, 3) + H[e]["depth"] // 3            # a stray, graded by depth
            elif r < 0.75: H[e]["cache"] = rng.randint(60, 160) + 20 * H[e]["depth"]
            else: H[e]["vantage"] = True
    for i, h in H.items():
        if i and rng.random() < 0.4:
            h["hazard"] = rng.choice(["hot", "flooded", "rubble"]); h["grade"] = min(4, 1 + h["depth"] // 3 + rng.choice([0, 0, 1]))
    # a second line, running, at another rib end: its pipe is a false friend to a scout looking for a cold one
    others = [e for e in rib_ends if e != line and not H[e]["den"] and not H[e]["cache"] and not H[e]["vantage"]]
    for i in H: H[i]["pipe2_up"] = None
    if others:
        run_line = rng.choice(others); H[run_line]["running"] = True; cur = run_line
        while H[cur]["parent"] is not None:
            par = H[cur]["parent"]; H[par]["pipe2_up"] = cur; cur = par
    # a stray does not stay in its den: the hall outside a den is dangerous some shifts
    for e in rib_ends:
        if H[e]["den"] and H[e]["parent"] is not None and rng.random() < 0.5: H[H[e]["parent"]]["prowl"] = H[e]["den"]
    if rng.random() < 0.5: H[rng.choice(spine[3:])]["chute"] = True                       # a one-way belt: carries the scout two halls on
    return H

SCOUTS = {
    #            travel: halls it can cover in all; frame: wear it stands; sensors; armour and traction against ground; hold
    "issue":   dict(travel=12, frame=3, sensors=1, armour=1, traction=1, hold=20),
    "ranger":  dict(travel=18, frame=2, sensors=2, armour=1, traction=2, hold=8),
    "reader":  dict(travel=14, frame=2, sensors=4, armour=1, traction=1, hold=8),
    "tank":    dict(travel=12, frame=4, sensors=1, armour=3, traction=3, hold=12),
    "allround":dict(travel=14, frame=3, sensors=3, armour=2, traction=2, hold=12),
}

def tells(H, frm, to, scout, rng):
    """What the scout reads on the exit from frm to to. Honest, partial, and better with sensors."""
    t = set(); h = H[to]; s = scout["sensors"]
    if H[frm]["pipe_up"] == to or H[frm].get("pipe2_up") == to: t.add("pipe upstream")
    if s >= 3 and H[frm]["pipe_up"] == to: t.add("pipe is cold")            # a good lamp tells a dead pipe from a live one
    if s >= 1 and h["hazard"] == "hot": t.add("warm")
    if s >= 2 and h["hazard"] in ("flooded", "rubble"): t.add("damp" if h["hazard"] == "flooded" else "grit underfoot")
    if s >= 3 and h["hazard"] and h.get("grade", 1) >= 3: t.add("bad ground")
    if s >= 2 and (h["den"] or h.get("prowl")): t.add("scratches")
    if s >= 3 and not h["exits"]: t.add("still air")
    if s >= 3 and (h["line"] or any(H[e]["line"] for e in h["exits"])): t.add("silence")
    if s >= 4 and h["cache"]: t.add("dust on a crate")
    if s >= 4 and h.get("chute"): t.add("a belt running")
    return t

def run(rng, H, scout, style, nerve):
    """One run from the relay at hall 0. Returns dict(charge, banked, lost, found_line, down, halls)."""
    pos = 0; travelled = 0; wear = 0; log = {0}; salvage = 0; charge = CH_SEND + CH_OLD * 3     # three charted halls from the yard
    banked = 0; found_line = False; seen = {0}; down = None
    def value(): return sum(V_HALL + (V_COUNTER if H[i]["counter"] else 0) + (V_LINE if H[i]["line"] else 0) + (V_VANTAGE if H[i]["vantage"] else 0) for i in log if i) + salvage
    def dist_home(p): return H[p]["depth"]
    while True:
        h = H[pos]
        options = [e for e in h["exits"] if e not in seen]
        left = scout["travel"] - travelled
        # must it turn back?
        if left <= dist_home(pos) + 1 or not options: break
        unbanked = value()
        if style in ("careful", "reader") and unbanked >= nerve and not (style == "reader" and "silence" in set().union(*[tells(H, pos, e, scout, rng) for e in options])): break
        if style in ("careful", "reader") and wear >= scout["frame"] - 1 and unbanked > 0: break
        # choose an exit
        info = {e: tells(H, pos, e, scout, rng) for e in options}
        if style == "wander": nxt = rng.choice(options)
        elif style == "flow":
            up = [e for e in options if "pipe upstream" in info[e]]; nxt = up[0] if up else rng.choice(options)
        else:      # reader and careful: weigh the tells
            def score(e):
                t = info[e]; sc = rng.random() * 0.1
                if "pipe upstream" in t: sc += 2
                if "pipe is cold" in t: sc += 3
                if "bad ground" in t and unbanked > 100: sc -= 3
                if "silence" in t: sc += 4
                if "dust on a crate" in t: sc += 2
                if "scratches" in t: sc -= 5
                if "warm" in t and scout["armour"] < 2: sc -= 2
                if "damp" in t and scout["armour"] < 2: sc -= 2
                if "still air" in t and "silence" not in t and "dust on a crate" not in t: sc -= 1
                if "a belt running" in t: sc -= 3
                return sc
            nxt = max(options, key=score)
            if score(nxt) < -1.5 and unbanked > 0: break
        # go
        pos = nxt; travelled += 1; charge += CH_NEW; seen.add(pos); h = H[pos]
        if h.get("chute") and h["exits"]:
            log.add(pos); pos = h["exits"][0]; travelled += 0; seen.add(pos); h = H[pos]
            if h["exits"]: log.add(pos); pos = h["exits"][0]; seen.add(pos); h = H[pos]
        if h["hazard"]:
            part = dict(hot="armour", flooded="armour", rubble="traction")[h["hazard"]]
            wear += max(0, h["grade"] - scout[part])
            if h["hazard"] == "hot": travelled += 1                         # heat eats cells
        if h.get("prowl") and rng.random() < 0.5:
            wear += 1 if rng.random() < 0.25 + 0.1 * scout["traction"] - 0.05 * h["prowl"] else 2
        if h["den"]:
            # the stray comes out. A scout is a poor fighter: it gets away more often with good traction, and takes wear either way
            if rng.random() < 0.25 + 0.1 * scout["traction"] - 0.05 * h["den"]: wear += 1
            else: wear += 2
        if wear > scout["frame"]: down = pos; break
        log.add(pos)
        if h["cache"]: salvage += min(h["cache"], scout["hold"] * 6)
        if h["line"]: found_line = True
        if h["vantage"]:
            for e in H[H[pos]["parent"]]["exits"]: log.add(e)
    lost = 0
    if down is not None: lost = value()
    else:
        back = dist_home(pos); travelled += back; charge += CH_OLD * back
        if travelled > scout["travel"]: lost = value(); down = pos
        else: banked = value()
    return dict(charge=charge, banked=banked, lost=lost, found_line=found_line and down is None, down=down is not None, halls=len(log) - 1)

def campaign(rng, scout, style, nerve, max_runs=12):
    """Run after run into one wing until the line is found and banked. Later runs walk the charted halls for 1 charge each."""
    H = gen_wing(rng); total = 0; banked = 0; downs = 0
    for n in range(1, max_runs + 1):
        r = run(rng, H, scout, style, nerve)          # each run starts fresh: the model does not carry the chart between runs
        total += r["charge"]; banked += r["banked"]; downs += r["down"]
        if r["found_line"]: return total, n, banked, downs, True
    return total, max_runs, banked, downs, False

def main():
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
    rng = random.Random(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
    print(f"One run into a fresh wing. {runs} wings a row. Credits of chart and salvage banked per charge; hauling pays 25.")
    print(f"{'scout':10}{'how it chooses':16}{'nerve':>6}{'charge':>8}{'halls':>7}{'banked':>8}{'per ch':>8}{'x haul':>8}{'stops out':>10}{'lost when it does':>19}{'line found':>12}")
    rows = [("issue", "wander", 0), ("issue", "flow", 0), ("issue", "reader", 9999), ("allround", "wander", 0), ("allround", "flow", 0), ("allround", "reader", 9999),
            ("allround", "careful", 150), ("allround", "careful", 300), ("reader", "reader", 9999), ("reader", "careful", 300), ("ranger", "flow", 0), ("ranger", "reader", 9999), ("tank", "flow", 0), ("tank", "wander", 0)]
    for sc, style, nerve in rows:
        R = [run(rng, gen_wing(rng), SCOUTS[sc], style, nerve) for _ in range(runs)]
        ch = statistics.mean(r["charge"] for r in R); bk = statistics.mean(r["banked"] for r in R)
        downs = [r for r in R if r["down"]]
        print(f"{sc:10}{style:16}{(nerve if nerve < 9999 else '-'):>6}{ch:8.1f}{statistics.mean(r['halls'] for r in R):7.1f}{bk:8.0f}{bk / ch:8.1f}{bk / ch / 25:8.2f}{len(downs) / runs:10.0%}{(statistics.mean(r['lost'] for r in downs) if downs else 0):19.0f}{sum(r['found_line'] for r in R) / runs:12.0%}")
    print(f"\nRuns and charge to find the wing's line and get the news home (a fresh attempt each run, {runs // 3} wings a row)")
    print(f"{'scout':10}{'how it chooses':16}{'charge':>8}{'runs':>7}{'stops out':>10}{'found within 12':>17}")
    base = None
    for sc, style, nerve in [("allround", "wander", 0), ("allround", "flow", 0), ("allround", "reader", 9999), ("issue", "wander", 0), ("issue", "flow", 0), ("reader", "reader", 9999)]:
        C = [campaign(rng, SCOUTS[sc], style, nerve) for _ in range(runs // 3)]
        ch = statistics.mean(c[0] for c in C)
        if base is None: base = ch
        print(f"{sc:10}{style:16}{ch:8.0f}{statistics.mean(c[1] for c in C):7.1f}{statistics.mean(c[3] for c in C):10.2f}{sum(c[4] for c in C) / len(C):17.0%}   ({base / ch:.1f}x the wanderer's speed)")

if __name__ == "__main__":
    main()
