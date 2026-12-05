"""
Scripted play for offices6.py: a random-but-legal player and a simple competent one, to measure pay per charge, how the time card
is spent (boxes on walking, boxes on turns), how often a visit reaches the back office, and how often overtime ends badly.

  python3 offices6_sim.py [visits] [switches]      the table
  python3 offices6_sim.py one <seed> <name=tender[,name=tender]> [switches]     one competent visit, printed turn by turn
  python3 offices6_sim.py cards [visits]           the table for several sizes of card and clock
  switches: spare=0 (the competent player keeps no spare box for the walk out; default 1)  watch=1 (boxes kept on the way in for
            a turn the watchman forces; default 2)  value=0.75  wage=0.7  card=12  clock=5  share=0 (a pair does not even out its loot)

The competent player budgets its card: it never starts a turn that would leave fewer boxes than the walk to the nearest lift
plus SPARE, keeps boxes in hand for the rooms still to come and for the watchman, and plays a useful turn under his torch when
it can. A pair evens out what it carries at the landings, and the one who has less walks out the prize.

The competent player uses only what a player sees: machine rounds it has learned (s["known"]), seals, the floor, the directory,
the watchman's place and (after reading the board) his torch. It knows what each kind of drawer tends to hold, as a player would
after a few visits, but not what is in any particular one.
"""
import copy, os, random, statistics, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import offices6 as E

PRIOR = {("corridor", "mail cart"): [0, 1, 2], ("office", "floor polisher"): [1, 2, 3], ("office", "shredder"): [2, 3],
         ("store", "franking machine"): [1, 2], ("back office", "floor polisher"): [1, 2], ("back office", "commissionaire"): [3, 3, 4]}
EVT = {"pigeonholes": [30], "mail sack": [67], "desks": [30], "filing cabinet": [25, 104], "strongbox": [117], "side cabinet": [78],
       "shelves": [60], "crate": [25, 95], "director's desk": [20, 120], "plan chest": [140], "strongroom": [950]}
WING = {0: 1.0, 1: 1.0, 2: 1.0, 7: 1.0, 3: 1.0, 4: 1.5, 5: 1.5, 6: 2.0}
GUARD, HOLD, TAKE, FEED, ARRIVE = 20, 2, 60, 40, 60
READ_MORE = 0.4           # a record read is worth this share of what is left in the room, when another turn there is in the budget
KNOCK = 120                # being knocked flat: the beat, the noise that calls the watchman, and likely a box spent under his torch
def knock_cost(pp): return KNOCK + 25 * pp["held"]
FREE_T, PAID_T = 8, 32
LOG = False
SPARE = 1                  # boxes the competent player keeps over and above the walk to the nearest lift
SHARE = True               # a pair evens out what it carries at the lift before leaving
UNDER_TORCH = 5            # being knocked flat with the watchman in the room brings his torch round: that much worse
ERRAND = 0                 # set while somebody is in the store for a stamp the strongroom needs: what the shelves are then worth
KEEP_MOVING = False        # the competent player without cover stands where the torch will not fall; the careful one also moves every beat

def log(*a):
    if LOG: print(*a)

def ev(idx, name, layer):
    if name == "strongroom": return 950 * E.VALUE
    if name == "shelves": return ERRAND if ERRAND else 60
    return EVT[name][min(layer, len(EVT[name]) - 1)] * WING[idx] * E.VALUE

def cap(p): return (E.HANDS - E.held(p)) + (p["tender"]["frame"] - len(p["tender"]["load"]))
def stamps(p): return sum(1 for a in p["pockets"] + p["hands"] if a["name"] == "stamp")
def cards(p): return sum(1 for a in p["pockets"] + p["hands"] if a["name"] == "punch card")
def strongroom(s): return next(t for t in s["rooms"][6]["things"] if t["name"] == "strongroom")

def machines_info(s, idx):
    room = s["rooms"][idx]; n = len(room["spots"]); lamp = E.lamp_in(s, idx); out = []
    for m in E.live_machines(room):
        dist = []; known = True
        for c in range(3):
            k = s["known"].get(f"{idx}:{m['name']}:c{c}")
            if k is None:
                known = False; pr = PRIOR[(room["kind"], m["name"])]; d = {sp: pr.count(sp) / len(pr) for sp in set(pr)}
            else: d = {k: 1.0}
            if lamp >= E.LAMP_ROUGH and room.get("rough") == m["name"]:
                d2 = {}
                for sp, pb in d.items():
                    d2[sp] = d2.get(sp, 0) + pb * 2 / 3
                    nb = [x for x in (sp - 1, sp + 1) if 0 <= x < n]
                    for x in nb: d2[x] = d2.get(x, 0) + pb / 3 / len(nb)
                d = d2
            dist.append(d)
        out.append(dict(name=m["name"], kind=m["kind"], push=m["push"], dist=dist, known=known))
    return out

def seal_need(s, idx, bx, crew, spare):
    """(stamps needed, can the crew finish this seal with `spare` stamps)"""
    if bx["open"]: return 0, True
    need = 1 if "stamp" in bx["wants"] and not bx["stamped"] else 0
    if "two" in bx["wants"]:
        short = 2 - len(bx["sigs"]) - len([p for p in crew if p["name"] not in bx["sigs"]])
        if short > 1 or (short == 1 and "a counter-stamp" in bx["sigs"]): return 9, False
        need += max(0, short)
    if "clock" in bx["wants"] and E.clock_of(s["rooms"][idx]) is None: return 9, False
    return need, need <= spare

class Ctx: pass

def plan_turn(s, crew, reserve_stamps=0, reserve_saw=0, door_job=None, more=False):
    """a turn for everyone in the room, by each person's best answer to the others in turn. Returns (plans, score)."""
    idx = crew[0]["room"]; room = s["rooms"][idx]; n = len(room["spots"]); k = len(crew)
    X = Ctx(); X.idx = idx; X.room = room; X.ms = machines_info(s, idx); X.covers = room["cover"]; X.opens = {}; X.noisy = False
    X.names = [p["name"] for p in crew]; X.boxes = {}; acts = []
    X.torch = [min(x, n - 1) for x in s["wm_round"]] if E.wm_in(s, idx) else None
    if X.torch and not s["book"]: return None, 0.0           # nobody has read his book: no telling where the torch falls
    X.kn = UNDER_TORCH if X.torch else 1
    X.later = 1.0 if min(p["boxes"] for p in crew) > 1 else 0.1          # on the last turn, what falls on the floor stays there
    total_stamps = sum(stamps(p) for p in crew)
    busy = {}                                           # tender jobs fixed before the people plan: name -> (beat, verb, target)
    helpers = {}
    if door_job: busy[door_job[0]] = door_job[1]; helpers = {h: door_job[1][0] for h in door_job[2]}
    key_here = room["door"] is not None and "elsewhere" not in room["door"] and not any(kk["door"] == idx for kk in s["ring"])
    # a shut door somebody has seen says which room its key is kept in; after a few visits a player knows it is in the first drawer there
    key_kept = any(r["door"] is not None and r["door"].get("elsewhere") == idx and j in s["seen"] and not any(kk["door"] == j for kk in s["ring"]) for j, r in enumerate(s["rooms"]))
    for b in room["things"]:
        if b["t"] != "box": continue
        left = len(b["layers"]) - b["searched"]
        if left <= 0: continue
        evs = [ev(idx, b["name"], b["searched"] + i) for i in range(left)]
        if key_here and b["name"] in ("pigeonholes", "filing cabinet"): evs[-1] += 60
        if key_kept and b["name"] in ("pigeonholes", "desks", "shelves"): evs[-1] += 60
        mode = "open"
        if not b["open"]:
            spare = total_stamps - (0 if b["name"] == "strongroom" else reserve_stamps)
            need, ok = seal_need(s, idx, b, crew, spare)
            mode = "seal" if ok else None
            if not ok:
                for p in crew:
                    t = p["tender"]
                    if p["name"] in busy: continue
                    if "cut" in b["brute"] and t["tool"] == "saw" and t["uses"] - (0 if b["name"] == "strongroom" else reserve_saw) >= 1 and (t["silent"] > 0 or not X.torch):
                        busy[p["name"]] = (0, "tool", b["name"]); X.noisy = X.noisy or t["silent"] <= 0
                        if b["cuts"] + sum(1 for v in busy.values() if v[1] == "tool" and v[2] == b["name"]) >= b["brute"]["cut"]: mode = "brute"; break
                    elif "force" in b["brute"] and t["tool"] == "jack" and t["uses"] >= 1 and t["motors"] + 2 >= b["brute"]["force"]:
                        busy[p["name"]] = (0, "tool", b["name"]); mode = "brute"; break
                    elif "force" in b["brute"] and t["motors"] >= b["brute"]["force"] and t["silent"] > 0:
                        busy[p["name"]] = (0, "force", b["name"]); mode = "brute"; break
                if mode == "brute": X.opens.setdefault(1, []).append(b["name"])
            if mode == "seal":
                if "stamp" in b["wants"] or "two" in b["wants"]: acts.append(("stamp", b["name"]))
                if "two" in b["wants"]: acts.append(("sign", b["name"]))
        X.boxes[b["name"]] = dict(spot=b["spot"], left=left, evs=evs, mode=mode, wants=b["wants"], wage=b["wage"] if mode == "seal" else 0)
        if mode is not None: acts.append(("search", b["name"]))
    ck = E.clock_of(room)
    X.clock_needed = bool(ck) and not ck["punched"] and any(v["mode"] == "seal" and "clock" in v["wants"] for v in X.boxes.values())
    if X.clock_needed: acts.append(("operate", "time clock"))
    X.spot = {t["name"]: t.get("spot") for t in room["things"]}
    work_left = sum(v["left"] for v in X.boxes.values() if v["mode"])
    for t in room["things"]:
        if t["t"] == "read" and not t["read"] and work_left > 1 and any(m["name"] == t["of"] and not m["known"] for m in X.ms): acts.append(("read", t["name"]))
    X.read_val = 25 + (READ_MORE if more else 0.08) * sum(sum(v["evs"]) for v in X.boxes.values() if v["mode"])     # more: another turn here is in the budget
    s2 = dict(s); s2["people"] = []; E.tick(s2, []); X.arrive = E.wm_in(s2, idx)       # will the watchman be here when this turn is over?
    X.floor = {}
    for a in room["floor"]:
        if a["value"] >= 20 or a["name"] in ("stamp", "punch card"): X.floor[a["id"]] = a; acts.append(("take", a["id"]))
    for m in X.ms:
        if m["kind"] in ("shut", "knock"):
            camp = sum(1 for c in range(3) if any(v["mode"] and m["dist"][c].get(v["spot"], 0) >= 0.99 for v in X.boxes.values()))
            if camp >= 2: acts.append(("feed", m["name"]))
    X.guard_ok = []
    for p in crew:
        t = p["tender"]; X.guard_ok.append(p["name"] not in busy and (t["took"] < t["plating"], t["motors"]))
    base = dict(open={b: X.boxes[b]["mode"] == "open" for b in X.boxes}, left={b: X.boxes[b]["left"] for b in X.boxes},
                stamped={t["name"]: bool(t["stamped"]) for t in room["things"] if t["t"] == "box"}, sigs={t["name"]: list(t["sigs"]) for t in room["things"] if t["t"] == "box"},
                clock=bool(ck and ck["punched"]), taken=set(), read=set(), prog={}, gone=set(), score=0.0, cov=set(), guard=[None] * k,
                ppl=[dict(spot=p["spot"], cap=cap(p), held=E.held(p), paper=any(a["paper"] for a in p["hands"]), stamps=stamps(p), cards=cards(p),
                          pockets=E.POCKETS - len(p["pockets"]), incov=p["cover"]) for p in crew], rel={})
    def cp(st):
        return dict(open=dict(st["open"]), left=dict(st["left"]), stamped=dict(st["stamped"]), sigs={a: list(b) for a, b in st["sigs"].items()}, clock=st["clock"],
                    taken=set(st["taken"]), read=set(st["read"]), prog=dict(st["prog"]), gone=set(st["gone"]), score=st["score"], cov=set(st["cov"]), guard=list(st["guard"]),
                    ppl=[dict(x) for x in st["ppl"]], rel=dict(st["rel"]))
    X.holds = {}; X.shields = {}                        # tender cover that costs nothing unless a machine comes: (machine, beat) held; person -> beat shielded
    def danger(st, c, sp, pi=None):
        out = []
        for m in X.ms:
            if m["name"] in st["gone"] or (m["name"], c) in X.holds: continue
            if m["kind"] == "knock" and pi is not None and X.shields.get(pi) == c: continue
            pb = m["dist"][(c - 1) if (X.noisy and c > 0) else c].get(sp, 0)
            if pb > 0: out.append((m, pb))
        return out
    def check_open(st, b):
        v = X.boxes.get(b)
        if v is None or st["open"][b] or v["mode"] != "seal": return
        if "clock" in v["wants"] and not st["clock"]: return
        if "stamp" in v["wants"] and not st["stamped"][b]: return
        if "two" in v["wants"] and len(st["sigs"][b]) < 2: return
        st["open"][b] = True; st["score"] += v["wage"] * st["rel"].get(b, 1.0)
    def apply(st, pi, act, c):
        """play one person's act in the model. Returns the act as it should be written in the plan, or None if it should not be planned."""
        pp = st["ppl"][pi]; verb, tg = act; name = X.names[pi]
        again = pp.pop("risk", (None, 0.0))
        if verb == "help": return act
        if verb == "idle":
            if pp["incov"] and pp["incov"] not in st["cov"]: st["cov"].add(pp["incov"]); return ("hide", pp["incov"])      # stay in
            def risk(sp):
                pk = 1.0
                for m, pb in danger(st, c, sp, pi):
                    if m["kind"] == "knock" or (m["kind"] == "take" and pp["paper"]): pk *= 1 - pb
                return (1 - pk) * knock_cost(pp) * X.kn + (1e5 if X.torch and X.torch[c] == sp else 0)
            best = min(((risk(sp) + (0 if sp == pp["spot"] else 0.01), sp) for sp in range(n)))
            held_by_others = {q["incov"] for jj, q in enumerate(st["ppl"]) if jj != pi and q["incov"]}
            fc = [cv for cv in X.covers if cv["name"] not in st["cov"] and cv["name"] not in held_by_others and not (X.torch and X.torch[c] == cv["spot"])]
            if fc:
                cv = min(fc, key=lambda cv: risk(cv["spot"])); rc = risk(cv["spot"]) if E.GETTING_IN == "open" else 0.0
                if rc <= best[0] + 0.02 or ((X.arrive or X.torch) and rc < 0.6 * knock_cost(pp)):
                    st["score"] -= rc; st["cov"].add(cv["name"]); pp["spot"] = cv["spot"]; pp["incov"] = cv["name"]; return ("hide", cv["name"])
            st["score"] -= best[0]; pp["spot"] = best[1]; pp["incov"] = None; return ("stay", room["spots"][best[1]])
        pp["incov"] = None
        if verb == "take": sp = X.floor[tg].get("spot", 1)
        elif verb == "feed":
            m = next(mm for mm in X.ms if mm["name"] == tg)
            if pp["cards"] <= 0 or tg in st["gone"]: return None
            sp, pb = max(m["dist"][(c - 1) if (X.noisy and c > 0) else c].items(), key=lambda kv: kv[1])
            if pb < 0.99: return None
        else: sp = X.spot[tg]
        if X.torch and X.torch[c] == sp: return None                 # his torch is on that spot on this beat
        ok = 1.0; safe = 1.0
        for m, pb in danger(st, c, sp, pi):
            bad = m["kind"] == "knock" or (m["kind"] == "shut" and verb in ("search", "stamp", "sign")) or (m["kind"] == "take" and pp["paper"])
            if not bad: continue
            if pb >= 0.99:
                g = X.guard_ok[pi]
                if not g or st["guard"][pi] is not None: return None
                if g[1] > m["push"]: st["guard"][pi] = (c, "hold", m["name"]); st["score"] -= HOLD
                elif g[0] and m["kind"] == "knock": st["guard"][pi] = (c, "shield", name); st["score"] -= GUARD
                else: return None
            elif m["kind"] == "knock": st["score"] -= pb * knock_cost(pp) * X.kn; ok *= 1 - pb; safe *= 1 - pb
            elif m["kind"] == "shut": ok *= 1 - pb
            else: st["score"] -= pb * TAKE
        if again[0] == sp and again[1] > 0:
            st["score"] -= again[1] * safe * knock_cost(pp) * X.kn; ok *= 1 - again[1]; safe *= 1 - again[1]
        pp["risk"] = (sp, 1 - safe)
        pp["spot"] = sp
        if verb == "search":
            if not st["open"][tg] or st["left"][tg] <= 0: return None
            v = X.boxes[tg]; val = v["evs"][v["left"] - st["left"][tg]]; st["left"][tg] -= 1
            if tg == "strongroom": f = 1.0 if pp["held"] == 0 else 0.15 * X.later; pp["held"] = 2; pp["cap"] = max(0, pp["cap"] - 3)
            elif tg == "shelves": f = 1.0 if pp["pockets"] > 0 else 0.3 * X.later; pp["pockets"] = max(0, pp["pockets"] - 2)
            else: f = 1.0 if pp["cap"] >= 1 else 0.3 * X.later; pp["cap"] = max(0, pp["cap"] - 1); pp["held"] = min(2, pp["held"] + 1)
            pp["paper"] = True; st["score"] += val * f * ok * st["rel"].get(tg, 1.0)
        elif verb == "read":
            if tg in st["read"]: return None
            st["read"].add(tg); st["score"] += X.read_val * ok
        elif verb == "operate":
            if st["clock"] or not X.clock_needed: return None
            st["clock"] = True; st["prog"]["strongroom"] = st["prog"].get("strongroom", 0) + 1; st["rel"]["strongroom"] = st["rel"].get("strongroom", 1.0) * ok
            for b in X.boxes: check_open(st, b)
        elif verb == "stamp":
            v = X.boxes[tg]
            if pp["stamps"] <= 0 or st["open"][tg]: return None
            if "stamp" in v["wants"] and not st["stamped"][tg]: st["stamped"][tg] = True
            elif "two" in v["wants"] and len(st["sigs"][tg]) < 2 and "a counter-stamp" not in st["sigs"][tg]:
                if any(nm not in st["sigs"][tg] for nm in X.names): return None          # a signature is free; keep the stamp
                st["sigs"][tg].append("a counter-stamp")
            else: return None
            pp["stamps"] -= 1; st["prog"][tg] = st["prog"].get(tg, 0) + 1; st["rel"][tg] = st["rel"].get(tg, 1.0) * ok; check_open(st, tg)
        elif verb == "sign":
            if st["open"][tg] or name in st["sigs"][tg] or len(st["sigs"][tg]) >= 2: return None
            st["sigs"][tg].append(name); st["prog"][tg] = st["prog"].get(tg, 0) + 1; st["rel"][tg] = st["rel"].get(tg, 1.0) * ok; check_open(st, tg)
        elif verb == "take":
            a = X.floor[tg]
            if tg in st["taken"]: return None
            if a["hands"] == 0:
                if pp["pockets"] <= 0: return None
                pp["pockets"] -= 1; st["score"] += 40 * ok
            else:
                if pp["cap"] < a["hands"] or (a["hands"] == 2 and pp["held"] > 0): return None
                pp["cap"] -= a["hands"]; pp["held"] = min(2, pp["held"] + a["hands"]); st["score"] += a["value"] * ok
            st["taken"].add(tg)
            return ("take", a["name"])
        elif verb == "feed":
            pp["cards"] -= 1; st["gone"].add(tg); st["score"] += FEED
        return act
    def finish(st):
        sc = st["score"]
        for b, v in X.boxes.items():
            if not st["open"][b] and v["mode"] == "seal": sc += 0.2 * v["evs"][0] * st["prog"].get(b, 0) * st["rel"].get(b, 1.0)
        if X.arrive: sc += ARRIVE * sum(1 for q in st["ppl"] if q["incov"])
        return sc
    fixed = [[("idle", None)] * 3 for _ in range(k)]
    def others(st, j, c):
        """somebody else's act as already settled; if it no longer works, they stand idle"""
        t = cp(st); a = apply(t, j, fixed[j][c], c)
        if a is None: return apply(st, j, ("idle", None), c)
        st.clear(); st.update(t); return a
    def respond(i):
        best = [-1e9, None, None]
        opts = acts + [("idle", None)]
        def rec(c, st, seq):
            if c == 3:
                sc = finish(st)
                if sc > best[0] + 1e-9: best[0] = sc; best[1] = list(seq); best[2] = st
                return
            for b in X.opens.get(c, []): st["open"][b] = True
            st["cov"] = set()
            for j in range(i): others(st, j, c)
            mine = [("help", None)] if helpers.get(X.names[i]) == c else opts
            for a in mine:
                st2 = cp(st)
                if apply(st2, i, a, c) is None: continue
                for j in range(i + 1, k): others(st2, j, c)
                seq.append(a); rec(c + 1, st2, seq); seq.pop()
        rec(0, cp(base), [])
        return best
    def solve():
        best = None
        for rnd in range(2 if k > 1 else 1):
            for i in range(k):
                b = respond(i)
                if b[1] is not None: fixed[i] = b[1]; best = b
        if best is None: return None, None
        st = cp(base); out = [[] for _ in range(k)]                    # write the joint plan out by playing it once more through the model
        for c in range(3):
            for b in X.opens.get(c, []): st["open"][b] = True
            st["cov"] = set()
            for j in range(k): out[j].append(others(st, j, c))
        return st, out
    def spot_of(v, tg):
        if v == "stay": return room["spots"].index(tg)
        if v == "take": return next((a.get("spot", 1) for a in room["floor"] if a["name"] == tg), None)
        return X.spot.get(tg) if v in ("search", "read", "operate", "stamp", "sign") else None
    st, out = solve()
    if st is None: return None, 0.0
    again = False
    for j, p in enumerate(crew):                        # a tender with nothing to do covers the worst risk, then everyone plans again around that
        t = p["tender"]
        if p["name"] in busy or st["guard"][j]: continue
        risk = {}
        for m in X.ms:
            if m["kind"] != "knock" or not (t["motors"] > m["push"] or t["took"] < t["plating"]): continue
            for c in range(3):
                who = range(k) if t["motors"] > m["push"] else [j]
                for jj in who:
                    v, tg = out[jj][c]; sp = spot_of(v, tg)
                    if sp is not None and (m["name"], c) not in X.holds: risk[(m["name"], c)] = risk.get((m["name"], c), 0) + m["dist"][c].get(sp, 0)
        if not risk: continue
        (mn, c), r = max(risk.items(), key=lambda kv: kv[1])
        if r < 0.05: continue
        m = next(mm for mm in X.ms if mm["name"] == mn)
        if t["motors"] > m["push"]: X.holds[(mn, c)] = j
        else: X.shields[j] = c
        X.guard_ok[j] = False; again = True
    if again:
        st2, out2 = solve()
        if st2 is not None: st, out = st2, out2
    plans = {}
    for j, p in enumerate(crew):
        bot = busy.get(p["name"])
        if bot is None and st["guard"][j]: bot = st["guard"][j]
        if bot is None and j in X.shields: bot = (X.shields[j], "shield", p["name"])
        if bot is None:
            hold = next((mc for mc, o in X.holds.items() if o == j), None)
            if hold: bot = (hold[1], "hold", hold[0])
        me = [(v, (door_job[1][3] if v == "help" else tg)) for v, tg in out[j]]
        plans[p["name"]] = dict(me=me, bot=(bot[0], bot[1], bot[2]) if bot else None)
    return plans, finish(st) - (ARRIVE * sum(1 for q in st["ppl"] if q["incov"]) if X.arrive else 0)

SWAP = 170                 # times VALUE: a turn beyond those planned for a room must look worth this much, since it is taken from a later room
NEAR = 110                 # times VALUE: a first turn in room 1 or 2 must look worth this much, or the box is kept for the far rooms
WATCH = 2                  # boxes kept on the way in for a turn the watchman will force on the crew before it reaches the back office
MOP_T, CHARGE_COST = 30, 27     # on the way out, one more turn somewhere must look worth this much after its charge, at this much a charge

class Visit:
    def __init__(self, seed, party, store="auto", spare=None):
        self.s = E.new_state(seed, party); self.party = party; self.turns = 0; self.notes = []; self.short = 0; self.short_caught = 0; self.wm_turns = 0
        self.store = store; self.guard = 0; self.spare = SPARE if spare is None else spare; self.only = None; self.gave_up = False
        self.knocks = 0; self.forced = 0; self.idle_hides = 0; self.sim = False; self.done = set()
    def crew(self): return [p for p in self.s["people"] if p["out"] is None and (self.only is None or p["name"] in self.only)]
    def room(self): return self.crew()[0]["room"]
    def boxes(self): return min(p["boxes"] for p in self.crew())
    def tick_guard(self):
        self.guard += 1
        if self.guard > 600: raise RuntimeError("loop")
    def solo_saw(self):
        c = self.crew(); return len(c) == 1 and c[0]["tender"]["tool"] == "saw"
    def reserves(self):
        """stamps and saw cuts to keep back for the strongroom while working other rooms"""
        s = self.s; c = self.crew(); sr = strongroom(s)
        if sr["open"] or self.room() == 6 or self.gave_up: return 0, 0
        cuts = max(0, sr["brute"]["cut"] - sr["cuts"])
        if self.solo_saw(): return 0, cuts
        need, _ = seal_need(s, 6, sr, c, 99)
        # a crew with a saw and no way yet to finish the strongroom's seal keeps the cuts for the strongroom, as a lone sawyer does
        keep = cuts if not self.stamp_way(0) and any(p["tender"]["tool"] == "saw" and p["tender"]["uses"] >= cuts for p in c) else 0
        return (need if need < 9 else 0), keep
    # ---- the budget: boxes on the card against the walk still to do
    def to6(self, j): return len(E.path(j, 6)) - 1
    def clock_due(self, j): return E.CLOCK_ADDS if (j < 3 or j == 7) and any(3 not in p["clocked"] for p in self.crew()) else 0
    def stamp_way(self, extra=0):
        """could the crew finish the strongroom seal with the stamps it has, and `extra` more?"""
        s = self.s; crew = self.crew()
        return seal_need(s, 6, strongroom(s), crew, sum(stamps(p) for p in crew) + extra)[1]
    def r6(self):
        """turns worth keeping for the back office: three if the crew has, or can fetch, a way into the strongroom"""
        s = self.s; crew = self.crew(); sr = strongroom(s)
        if sr["open"]: return 2
        saws = sum(p["tender"]["uses"] for p in crew if p["tender"]["tool"] == "saw") >= sr["brute"]["cut"] - sr["cuts"]
        return 3 if saws or self.stamp_way(1 if self.store != "never" and 7 not in s["seen"] else 0) else 1
    def ahead(self, j, first=False):
        """Boxes that must still be on the card after a turn in room j. On the way in: the walk to the back office, the turns kept
        for the rooms to come, the trip to the store if the crew means to make it, and the walk out. A first turn in a room keeps
        back less than a further one. On the way out, and in the back office: the walk to the lift."""
        if self.gave_up or j == 6: return E.walks_out(self.s, j) + self.spare
        route = [r for r in (1, 2, 4, 5) if r > (2 if j == 7 else j)]; r6 = self.r6()
        turns = len(route) + r6 if not first else r6 if j in (1, 2, 7) else max(1, r6 - 1)
        return self.to6(j) + turns + 3 + self.spare - self.clock_due(j) + (3 if j in (1, 2) and self.want_store() else 0) + WATCH
    def onward(self, j=None):
        """can the crew still walk from room j to the back office, play one turn there, and walk out?"""
        j = self.room() if j is None else j
        return self.boxes() >= self.to6(j) + 1 + 3 + self.spare - self.clock_due(j)
    # ---- turns
    def play(self, plans):
        s = self.s; idx = self.room(); wm = E.wm_in(s, idx); before = {p["name"]: p["out"] for p in s["people"]}; lack = 0
        if wm:
            self.wm_turns += 1; lack = max(0, len(E.here(s, idx)) - len(s["rooms"][idx]["cover"])); self.short += lack
        out = E.resolve(s, plans); self.turns += 1
        self.knocks += sum(1 for l in out if "knocked" in l)
        if LOG:
            for n, pl in plans.items(): log(f"    {n}: {pl['me']}  tender {pl['bot']}")
            for l in out: log("   " + l)
        if wm and lack and any(p["out"] == "shown out" and before[p["name"]] is None for p in s["people"]): self.short_caught += 1
        return out
    def hide(self, lift=False):
        """the watchman is in the room: those who can take cover, the rest keep off his torch as best they can"""
        s = self.s; crew = self.crew(); idx = self.room(); room = s["rooms"][idx]; n = len(room["spots"])
        torch = [min(x, n - 1) for x in s["wm_round"]] if s["book"] else None
        ms = machines_info(s, idx); order = sorted(crew, key=lambda p: (p["cover"] is None, -sum(a["value"] for a in E.carried(p))))
        free = [c["name"] for c in room["cover"]]; got = {}
        for p in order:
            if p["cover"] in free: got[p["name"]] = p["cover"]; free.remove(p["cover"])
        for p in order:
            if p["name"] not in got and free: got[p["name"]] = free.pop(0)
        door_stuck = room["door"] is not None and not any(k["door"] == idx for k in s["ring"]) and s["passkeys"] == 0
        plans = {}
        def torch_cost(c, sp): return 100 if torch and torch[c] == sp else 0 if torch else 100.0 / n
        def cost(c, sp): return torch_cost(c, sp) + 40 * sum(m["dist"][c].get(sp, 0) for m in ms if m["kind"] == "knock")
        for p in crew:
            cv = next((c for c in room["cover"] if c["name"] == got.get(p["name"])), None)
            if cv and p["cover"] == cv["name"]: me = [("hide", cv["name"])] * 3                 # already in: nothing to do
            else:
                best = None
                for e in range(4):                                                              # the beat on which to get in (3: never)
                    if cv is None and e < 3: continue
                    seq = []; tot = 0.0; been = []
                    for c in range(min(e, 3)):
                        # a knock brings his torch to where you stood; the careful player never stands on the same spot twice in a turn
                        sp = min(range(n), key=lambda sp: cost(c, sp) + (0 if sp == p["spot"] else 0.01) + (60 if KEEP_MOVING and sp in been else 0)); tot += cost(c, sp); been.append(sp)
                        seq.append(("stay", room["spots"][sp]))
                    if e < 3: tot += {"safe": 0.0, "seen": torch_cost(e, cv["spot"]), "open": cost(e, cv["spot"]) * 1.3}[E.GETTING_IN]; seq += [("hide", cv["name"])] * (3 - e)
                    if best is None or tot < best[0] - 1e-9: best = (tot, seq)
                me = best[1]
            bot = (2, "lift", None) if (door_stuck or lift) and s["passkeys"] == 0 and p["tender"]["silent"] > 0 and p["name"] in got and me[2][0] == "hide" else None
            if bot: door_stuck = lift = False
            plans[p["name"]] = dict(me=me, bot=bot)
        self.play(plans)
    def wm_turn(self):
        """The watchman is in the room, so a turn has to be played before anyone walks. It fills a box whatever is done with it:
        a useful turn off his torch if there is one, otherwise cover (and a key off his ring, if a door here needs one)."""
        s = self.s; crew = self.crew(); j = self.room(); room = s["rooms"][j]; self.forced += 1; plans = None
        stuck = room["door"] is not None and not any(k["door"] == j for k in s["ring"]) and s["passkeys"] == 0 and any(p["tender"]["silent"] > 0 for p in crew)
        if s["book"] and not stuck and room["kind"] != "landing":
            self.tidy()
            first = all(p["turns_in"].get(str(j), 0) == 0 for p in crew)
            plans, score = plan_turn(s, crew, *self.reserves())
            if plans is not None and (score < (FREE_T if first else PAID_T) or all(v in ("hide", "stay") for pl in plans.values() for v, _ in pl["me"])): plans = None
        if plans is None: self.idle_hides += 1; self.hide()
        else: log(f"  room {j}: a turn under the watchman's torch"); self.play(plans)
    def unblock(self):
        """the watchman is standing over somebody in another room, and nothing moves until they have played their turn"""
        keep = self.only; self.only = {p["name"] for p in E.here(self.s, self.s["watch"])}
        self.wm_turn(); self.only = keep
    def step(self, j):
        """one room toward j. False if a door stops us."""
        s = self.s; crew = self.crew()
        if not crew: return False
        idx = self.room(); nxt = E.path(idx, j)[1]; names = [p["name"] for p in crew]
        if E.wm_in(s, idx): self.wm_turn(); return True
        if E.held_up(s, idx): self.unblock(); return True
        cmd = f"on {nxt}" if nxt in s["rooms"][idx]["exits"] else "back"
        msg = E.go(s, names, cmd)
        if msg.startswith("The far door"):
            if s["passkeys"] > 0: msg = E.go(s, names, cmd + " key")
            else: return False
        log("  ", msg.replace("\n", " "))
        return True
    def walk(self, j):
        while self.crew() and self.room() != j:
            self.tick_guard()
            if not self.step(j): return False
        return bool(self.crew()) and self.room() == j
    def strongroom_soon(self):
        """can the crew have the strongroom open this turn?"""
        s = self.s; sr = strongroom(s); crew = self.crew()
        if sr["open"]: return True
        if seal_need(s, 6, sr, crew, sum(stamps(p) for p in crew))[1]: return True
        return sum(1 for p in crew if p["tender"]["tool"] == "saw" and p["tender"]["uses"] > 0) >= sr["brute"]["cut"] - sr["cuts"]
    def tidy(self):
        """free things between turns: hands onto the tender, share the load, put down the cheapest thing when there is no room at all"""
        s = self.s; crew = self.crew(); room = s["rooms"][self.room()]
        def name(a): return f"{a['name']} ({a['value']})"
        big = [a for a in room["floor"] if a["hands"] == 2]
        if (big or (self.room() == 6 and strongroom(s)["searched"] == 0)) and not any(a["hands"] == 2 for p in crew for a in p["hands"]):
            p = min(crew, key=lambda p: sum(a["value"] for a in p["hands"]))          # somebody needs both hands empty for the prize
            for a in list(p["hands"]):
                if a["hands"] == 0:
                    E.do(s, p["name"], f"load {a['name']}")
                    if a in p["hands"]: E.do(s, p["name"], f"drop {a['name']}")
                    continue
                if len(p["tender"]["load"]) < p["tender"]["frame"]: E.do(s, p["name"], f"load {name(a)}"); continue
                q = next((q for q in crew if q is not p and E.room_for(q, a)), None)
                if q: E.do(s, p["name"], f"give {name(a)} to {q['name']}")
                elif big or self.strongroom_soon(): E.do(s, p["name"], f"drop {name(a)}")
        for p in crew:
            for a in [a for a in p["hands"] if a["hands"] == 0]: E.do(s, p["name"], f"load {a['name']}")      # a stamp in the hand goes back to a pocket when one is free
            if any(a["hands"] == 2 for a in p["hands"]) or (big and E.held(p) == 0): continue
            for a in sorted(p["hands"], key=lambda a: -a["value"]):
                if a["hands"] == 1 and len(p["tender"]["load"]) < p["tender"]["frame"]: E.do(s, p["name"], f"load {name(a)}")
            for _ in range(4):                               # what is in the hand is what a knock scatters: the tender should hold the dearer things
                h = max([a for a in p["hands"] if a["hands"] == 1], key=lambda a: a["value"], default=None)
                t = min(p["tender"]["load"], key=lambda a: a["value"], default=None)
                if h is None or t is None or h["value"] <= t["value"] or E.held(p) >= E.HANDS: break
                E.do(s, p["name"], f"load {name(t)}"); E.do(s, p["name"], f"load {name(h)}")
        if len(crew) == 2:
            a, b = sorted(crew, key=cap)
            while cap(a) == 0 and cap(b) >= 2:
                it = min([x for x in a["hands"] if x["hands"] == 1] or [None], key=lambda x: x["value"] if x else 0)
                if it is None or not E.do(s, a["name"], f"give {name(it)} to {b['name']}").startswith(a["name"] + " handed"): break
                for q in (a, b):
                    for x in list(q["hands"]):
                        if x["hands"] == 1 and len(q["tender"]["load"]) < q["tender"]["frame"]: E.do(s, q["name"], f"load {name(x)}")
        for p in crew:
            st = [a for a in p["pockets"] if a["name"] == "stamp"]
            if len(crew) == 2 and len(st) and len(p["pockets"]) == E.POCKETS:
                q = next(x for x in crew if x is not p)
                if len(q["pockets"]) == 0: E.do(s, p["name"], f"give {p['pockets'][0]['name']} to {q['name']}")
            if cap(p) == 0:
                junk = min([a for a in p["hands"] + p["tender"]["load"] if a["hands"] == 1], key=lambda a: a["value"], default=None)
                if junk and junk["value"] < 40 * E.VALUE: E.do(s, p["name"], f"drop {name(junk)}")
    def door_job(self, j, dedicated=False):
        """a way through the far door of room j with what the crew has. (owner, (beat, verb, target, help-name), helpers) or None"""
        s = self.s; room = s["rooms"][j]; d = room["door"]; crew = self.crew()
        if d is None or any(k["door"] == j for k in s["ring"]) or s["passkeys"] > 0: return None
        if "elsewhere" not in d and not dedicated:
            kb = next(b for b in room["things"] if b["t"] == "box" and b["name"] in ("pigeonholes", "filing cabinet"))
            if kb["searched"] < len(kb["layers"]): return None                       # the key is still to be found here
        best = None
        for p in crew:
            t = p["tender"]; f = d["force"]
            if t["tool"] == "jack" and t["uses"] > 0 and t["motors"] + 2 + len(crew) >= f: opt = (0, p, "tool", max(0, f - t["motors"] - 2))
            elif t["motors"] + len(crew) >= f: opt = (1 if t["silent"] > 0 else 3, p, "force", max(0, f - t["motors"]))
            elif t["tool"] == "saw" and t["uses"] > (2 if self.solo_saw() and not strongroom(s)["open"] else 0): opt = (2 if t["silent"] > 0 else 4, p, "tool", 0)
            elif t["tool"] == "saw" and t["uses"] > 0 and dedicated: opt = (5, p, "tool", 0)      # the last way through: a cut that was being kept for the strongroom
            else: continue
            if best is None or opt[0] < best[0]: best = opt
        if best is None: return None
        _, p, verb, nh = best
        hs = [p["name"]] + [q["name"] for q in crew if q is not p]
        return (p["name"], (2, verb, "door", p["tender"]["name"]), hs[:nh])
    def key_here(self, j):
        """the far door of room j is shut and its key is in a drawer of this room that has not been searched yet"""
        s = self.s; room = s["rooms"][j]; d = room["door"]
        if d is None or "elsewhere" in d or any(k["door"] == j for k in s["ring"]) or s["passkeys"] > 0: return False
        return any(b["t"] == "box" and b["name"] in ("pigeonholes", "filing cabinet") and b["searched"] < len(b["layers"]) for b in room["things"])
    def play_room(self, j, most=3, needed=False):
        s = self.s; n = 0
        while self.crew() and self.room() == j and n < most:
            self.tick_guard()
            crew = self.crew()
            if any(p["boxes"] <= 0 for p in crew): break
            if E.held_up(s, j): self.unblock(); continue
            if E.wm_in(s, j): self.wm_turn(); continue
            first = all(p["turns_in"].get(str(j), 0) == 0 for p in crew)
            if self.gave_up or j == 6:                     # those with no box for another turn here start for the lift, and the others play on
                poor = [p for p in crew if p["boxes"] - 1 < self.ahead(j)]
                if len(poor) == len(crew): log(f"  room {j}: no box to spare for a turn here ({self.boxes()} left)"); break
                if poor: self.send_home(poor); continue
            self.tidy()
            least = self.boxes() - 1 - self.ahead(j, True); spare = self.boxes() - 1 - self.ahead(j, first)
            if least < 0: log(f"  room {j}: no box to spare for a turn here ({self.boxes()} left)"); break
            rs, rw = self.reserves()
            dj = self.door_job(j) if j in (1, 2, 4, 5) and not self.gave_up else None
            must = needed or dj is not None or self.key_here(j)
            more = not self.gave_up and j != 6 and self.boxes() - 2 >= self.ahead(j, False)      # there will be a box for another turn here after this one
            plans, score = plan_turn(s, crew, rs, rw, dj, more or j == 6)
            log(f"  room {j} turn {n + 1}: score {score:.0f} first {first} boxes {self.boxes()}, {spare} to spare after it")
            if plans is None: break
            if dj is None and score < (FREE_T if first else PAID_T): break
            if not must and not self.gave_up and j in (1, 2) and first and score < NEAR * E.VALUE:
                log(f"  room {j}: not worth a box that the far rooms could use"); break
            if spare < 0 and not must and score < SWAP * E.VALUE:
                log(f"  room {j}: the boxes left are kept for the rooms to come"); break
            self.horn(plans)
            self.play(plans); n += 1
    def horn(self, plans):
        """If the watchman is a room away and walking this way, a tender with a horn and nothing else to do sends him off to the far end."""
        s = self.s; j = self.room()
        s2 = dict(s); s2["people"] = []; E.tick(s2, [])
        if not E.wm_in(s2, j) or s.get("divert") is not None or E.hunted(s) is not None: return
        for p in self.crew():
            t = p["tender"]
            if t["tool"] == "horn" and t["uses"] > 0 and plans.get(p["name"]) and plans[p["name"]]["bot"] is None:
                plans[p["name"]]["bot"] = (0, "tool", "6" if s["watch"] > j else "0"); return
    def send_home(self, poor):
        """some of the crew have no box for more: they even things out with the others and start for the lift"""
        names = {p["name"] for p in poor}
        log(f"  {', '.join(sorted(names))}: no box for more here, and starts for the lift")
        if SHARE: self.share()
        keep = self.only; was = self.gave_up; self.only = names
        self.go_home()
        self.only = None if keep is None else keep - names; self.gave_up = was
    def split_onward(self):
        """Those who can no longer get to the back office, play a turn and walk out start for the lift. False if that is everybody."""
        crew = self.crew()
        if not crew: return False
        j = self.room(); need = self.to6(j) + 1 + 3 + self.spare - self.clock_due(j)
        cannot = [p for p in crew if p["boxes"] < need]
        if len(cannot) == len(crew): return False
        if cannot: self.send_home(cannot)
        return bool(self.crew())
    def open_way(self, j):
        """after the room is worked: is the way on open? If not, spend a turn on the door if there is a way and a box for it,
        or go back a room for the key if that is where it is kept."""
        s = self.s; room = s["rooms"][j]
        if not self.crew() or self.room() != j: return False
        if room["door"] is None or any(k["door"] == j for k in s["ring"]) or s["passkeys"] > 0: return True
        dj = self.door_job(j, dedicated=True)
        if dj is None and room["door"].get("elsewhere") == room.get("back") and self.boxes() - 3 >= self.ahead(j, True):
            log(f"  back to room {room['back']} for the key")
            if self.walk(room["back"]): self.play_room(room["back"], 1, needed=True)
            if not self.crew() or not self.walk(j): return False
            if any(k["door"] == j for k in s["ring"]) or s["passkeys"] > 0: return True
        if dj is None: self.notes.append(f"stuck at the door of room {j}"); return False
        least = self.to6(j) + 1 + 3 + self.spare - self.clock_due(j)          # the door is worth a turn while one turn in the back office is still to be had
        if self.boxes() - 1 < least: self.notes.append(f"no box left for the door of room {j}"); return False
        while self.crew() and E.wm_in(s, j): self.wm_turn()
        if not self.crew() or self.boxes() - 1 < least: return False
        if s["passkeys"] > 0: return True
        plans, score = plan_turn(s, self.crew(), *self.reserves(), dj)
        if plans is None: return False
        self.play(plans)
        if room["door"] is not None: self.notes.append(f"stuck at the door of room {j}")
        return room["door"] is None
    def want_store(self):
        """a stamp from the store would finish the strongroom seal, and nothing else the crew has would"""
        s = self.s; crew = self.crew(); sr = strongroom(s)
        if self.store == "never" or 7 in s["seen"] or self.solo_saw(): return False
        if self.store == "always": return True
        return not self.stamp_way(0) and self.stamp_way(1)
    def errand_store(self):
        """One of the crew goes to the store off room 2 and comes back. The others wait, which fills none of their boxes
        unless the watchman comes by."""
        s = self.s; crew = self.crew()
        who = min(crew, key=lambda p: (len(p["pockets"]), -p["boxes"]))
        if who["boxes"] < 3 + self.to6(2) + self.r6() + 3 + self.spare - self.clock_due(2): return False
        log(f"  {who['name']} goes to the store for a stamp")
        keep = self.only; rest = {p["name"] for p in crew} - {who["name"]}
        self.only = {who["name"]}
        if not self.walk(7): self.only = keep; return False
        if rest:                                           # the others work room 2 meanwhile, so the errand does not leave them boxes ahead
            self.only = rest; self.play_room(2, 2); self.only = {who["name"]}
        global ERRAND
        ERRAND = 400 * E.VALUE
        if self.crew(): self.play_room(7, 1)
        ERRAND = 0
        if self.crew(): self.walk(2)
        self.only = keep
        return True
    def tube(self):
        s = self.s
        if not self.crew() or s["rooms"][self.room()]["kind"] != "landing": return
        for p in self.crew():
            best = sorted([a for a in E.carried(p) if a["tube"] and a["hands"] == 1], key=lambda a: -a["value"])[:E.TUBE - p["tubed"].get(str(self.room()), 0)]
            if best: log("  ", E.do(s, p["name"], "tube " + ", ".join(f"{a['name']} ({a['value']})" for a in best)))
    def share(self):
        """a pair at the lift evens out what it is carrying, as far as hands and tenders allow"""
        s = self.s; crew = self.crew()
        if len(crew) != 2: return
        def total(p): return E.pay(p) + sum(x["value"] for x in E.carried(p))
        for h in crew:                                     # the prize is one article: the one who has less without it walks it out
            z = next((x for x in h["hands"] if x["hands"] == 2), None); o = next(q for q in crew if q is not h)
            if z is None or total(h) - total(o) <= z["value"]: continue
            for x in list(o["hands"]):
                E.do(s, o["name"], f"load {x['name']} ({x['value']})")
                if x in o["hands"]: E.do(s, o["name"], f"give {x['name']} ({x['value']}) to {h['name']}")
            if E.held(o) == 0 and "handed" in E.do(s, h["name"], f"give {z['name']} to {o['name']}"): log(f"   {h['name']} hands the {z['name']} to {o['name']}, who has less")
            break
        for _ in range(8):
            a, b = sorted(crew, key=total); gap = total(b) - total(a)
            opts = [x for x in E.carried(b) if x["hands"] <= 1 and 0 < x["value"] < gap and E.room_for(a, x)]
            if not opts: break
            x = min(opts, key=lambda x: abs(gap - 2 * x["value"]))
            if "handed" not in E.do(s, b["name"], f"give {x['name']} ({x['value']}) to {a['name']}"): break
            log(f"   {b['name']} hands {x['name']} ({x['value']}) to {a['name']} to even things out")
    def pick_lift(self):
        """The nearest lift by a way that is open; but when the card is full or will fill on the way, the one the crew can reach
        before the watchman does. His walk is in plain view, so the walk out is played through on a copy of the visit."""
        global LOG
        s = self.s; opts = [(n, L) for n, L, ok in E.lift_walks(s, self.room()) if ok]
        if len(opts) == 1 or self.sim or self.boxes() > opts[0][0]: return opts[0][1]
        best = None; keep = LOG; LOG = False
        for n, L in opts:
            v = copy.copy(self); v.s = copy.deepcopy(s); v.sim = True; v.notes = []
            try: v.walk(L); made = len(v.crew())
            except RuntimeError: made = 0
            if best is None or (made, -n) > best[0]: best = ((made, -n), L)
        LOG = keep
        return best[1]
    def stop_value(self, r, crew):
        """What one more turn in room r looks worth from the pending file and the directory: the best three things still to be had
        there, marked down if a machine's round is not known, less the charge it would cost."""
        s = self.s; room = s["rooms"][r]; got = []
        for b in room["things"]:
            if b["t"] == "box" and b["open"]: got += [ev(r, b["name"], b["searched"] + i) for i in range(len(b["layers"]) - b["searched"])]
        got += [a["value"] for a in room["floor"] if a["value"] >= 20]
        blind = any(s["known"].get(f"{r}:{m['name']}:c{c}") is None for m in E.live_machines(room) for c in range(3))
        charge = max((0 if p["turns_in"].get(str(r), 0) == 0 else E.CH_AGAIN) + (0 if r in p["entered"] else E.CH_ROOM) for p in crew)
        return sum(sorted(got, reverse=True)[:3]) * (0.6 if blind else 1.0) - CHARGE_COST * charge
    def best_stop(self, crew):
        """with boxes left over on the way out: the room most worth one more turn that somebody can still afford. (worth, room, who can afford it)"""
        s = self.s; here = crew[0]["room"]; best = None
        for r in (1, 2, 4, 5, 6, 7):
            pth = E.path(here, r)
            if r in self.done or any(s["rooms"][a]["door"] is not None and b in s["rooms"][a]["exits"] and b != 7 and not any(k["door"] == a for k in s["ring"]) for a, b in zip(pth, pth[1:])): continue
            able = [p for p in crew if p["boxes"] >= len(pth) - 1 + 1 + E.walks_out(s, r) + self.spare]
            if not able: continue
            val = self.stop_value(r, able) - 10 * (len(pth) - 1)
            if val >= MOP_T and (best is None or val > best[0]): best = (val, r, able)
        return best
    def go_home(self):
        """the way out: while somebody has boxes for it, one more turn in the room most worth it; then the lift"""
        s = self.s; self.gave_up = True
        while self.crew():
            self.tick_guard()
            j = self.room(); crew = self.crew()
            if E.wm_in(s, j): self.wm_turn(); continue
            if E.held_up(s, j): self.unblock(); continue
            stop = self.best_stop(crew) if all(p["boxes"] > 0 for p in crew) and not self.sim else None
            if stop:
                _, r, able = stop
                if len(able) < len(crew): self.send_home([p for p in crew if p not in able]); continue
                self.done.add(r); log(f"  boxes in hand: one more look at room {r}")
                if self.walk(r): self.play_room(r, 2)
                continue
            if s["rooms"][j]["kind"] == "landing": break
            if not self.step(self.pick_lift()): break
        if self.crew():
            if SHARE: self.share()                         # even out first, so that the one with less sends the dearer papers up
            self.tube()
            if SHARE: self.share()
            for p in self.crew(): log("  ", E.do(s, p["name"], "leave"))
    def inside(self): return [p for p in self.s["people"] if p["out"] is None]
    def run(self):
        s = self.s
        E.do(s, self.crew()[0]["name"], "board")
        ok = True
        for j in (1, 2):
            if not self.split_onward() or not self.walk(j): ok = False; break
            if j == 2 and len(self.crew()) > 1 and self.want_store(): self.errand_store()
            self.play_room(j, 2)
            if self.crew() and self.room() == 2 and j == 2 and self.want_store(): self.errand_store()
            if not self.open_way(j): ok = False; break
        if ok and self.split_onward() and self.walk(3):
            for p in self.crew(): log("  ", E.do(s, p["name"], "clock"))
            if SHARE: self.share()
            self.tube()
            for j in (4, 5):
                if not self.split_onward() or not self.walk(j): ok = False; break
                self.play_room(j, 2)
                if not self.open_way(j): ok = False; break
            if ok and self.split_onward() and self.walk(6): self.play_room(6, 6)
        rooms = sorted({p["room"] for p in self.inside()}, key=lambda r: -len(E.path(0, r)))
        for r in rooms:                                    # each knot of people makes its own way out, the furthest in first
            self.only = {p["name"] for p in self.inside() if p["room"] == r}
            if self.crew(): self.go_home()
        self.only = None
        return self

def random_visit(seed, party):
    """Random but legal: every act names something that is there, and nobody counts boxes. When a card is full they make for the nearest lift."""
    rng = random.Random(seed * 31 + 7); V = Visit(seed, party); s = V.s; names = [n for n, _ in party]
    if rng.random() < 0.5: E.do(s, names[0], "board")
    for step in range(200):
        crew = V.crew()
        if not crew: break
        idx = crew[0]["room"]; room = s["rooms"][idx]; by = room["things"]
        if room["kind"] == "landing":
            for p in crew:
                if idx == 3: E.do(s, p["name"], "clock")
                tb = [a for a in E.carried(p) if a["tube"]]
                if tb and rng.random() < 0.6: E.do(s, p["name"], "tube " + ", ".join(a["name"] for a in rng.sample(tb, min(3, len(tb)))))
        if any(p["boxes"] <= 0 for p in crew):                       # overtime: the nearest lift, and out
            if room["kind"] == "landing":
                for p in crew: E.do(s, p["name"], "leave")
            else:
                nxt = E.path(idx, next(L for n, L, ok in E.lift_walks(s, idx) if ok))[1]
                E.go(s, [p["name"] for p in crew], "back" if nxt == room.get("back") else f"on {nxt}")
            continue
        roll = rng.random()
        if E.wm_in(s, idx) or roll < 0.55:
            plans = {}
            for p in crew:
                opts = [("stay", rng.choice(room["spots"])), ("hide", None)] + [("hide", c["name"]) for c in room["cover"]]
                for t in by:
                    if t["t"] == "read": opts.append(("read", t["name"]))
                    if t["t"] == "clock": opts.append(("operate", t["name"]))
                    if t["t"] == "box":
                        opts += [("search", t["name"])] * 3
                        if not t["open"]: opts += [("sign", t["name"])] + ([("stamp", t["name"])] if stamps(p) else [])
                    if t["t"] == "machine" and not t["gone"] and cards(p): opts.append(("feed", t["name"]))
                opts += [("take", a["name"]) for a in room["floor"]]
                if room["door"]: opts.append(("shoulder", "door"))
                me = [rng.choice(opts) for _ in range(3)]
                t = p["tender"]; bo = [None, None, ("shield", p["name"])] + [("hold", m["name"]) for m in E.live_machines(room)]
                if room["door"]: bo += [("force", "door")] + ([("tool", "door")] if t["tool"] in ("saw", "jack") and t["uses"] else [])
                bo += [("tool", b["name"]) for b in by if b["t"] == "box" and not b["open"] and t["uses"] and t["tool"] in ("saw", "jack")]
                if E.wm_in(s, idx): bo += [("lift", None)] * 2
                b = rng.choice(bo)
                plans[p["name"]] = dict(me=me, bot=(rng.randrange(3), b[0], b[1]) if b else None)
            V.play(plans)
        elif roll < 0.85 and room["exits"]: E.go(s, [p["name"] for p in crew], f"on {rng.choice(room['exits'])}" + (" key" if s["passkeys"] else ""))
        elif roll < 0.95: E.go(s, [p["name"] for p in crew], "back")
        elif room["kind"] == "landing":
            for p in crew: E.do(s, p["name"], "leave")
    if V.crew():
        try: V.go_home()
        except RuntimeError: pass
    return V

def table(label, vs):
    ppl = [p for v in vs for p in v.s["people"]]; n = len(vs); m = statistics.mean
    def pc(p): return E.pay(p) / p["charge"]
    names = [p["name"] for p in vs[0].s["people"]]
    each = "" if len(names) == 1 else "  each " + ", ".join(f"{nm} {m(pc(p) for p in ppl if p['name'] == nm):4.1f}" for nm in names) + f"; lower earner {m(min(pc(p) for p in v.s['people']) for v in vs):4.1f}"
    over = [p for p in ppl if p["over"]]; lost = [p for p in over if p["out"] == "shown out"]; torch = [p for p in ppl if p["out"] == "shown out" and not p["over"]]
    wm = sum(v.s["stats"]["wm_person_turns"] for v in vs); short = sum(v.short for v in vs)
    prize = sum(any(a["hands"] == 2 for p in v.s["people"] if p["out"] != "shown out" for a in E.carried(p)) for v in vs) / n
    stuck = sum(any(x.startswith("stuck") for x in v.notes) for v in vs) / n
    print(f"{label:34s} pay/charge {m(pc(p) for p in ppl):5.1f} (median {statistics.median(pc(p) for p in ppl):4.1f}){each}  pay {m(E.pay(p) for p in ppl):4.0f}  charge {m(p['charge'] for p in ppl):4.1f}"
          f"  prize {prize:4.0%}  wages {m(p['wages'] for p in ppl):4.0f}  stuck at a door {stuck:4.0%}")
    print(f"{'':34s} reaches the back office {sum(6 in v.s['seen'] for v in vs) / n:4.0%}  boxes: walking {m(p['walks'] for p in ppl):4.1f}, turns {m(p['turns'] for p in ppl):4.1f}"
          f" (with the watchman in the room {wm / len(ppl):3.1f}, of them only hiding {sum(v.idle_hides for v in vs) / n:3.1f} a visit), unused {m(p['boxes'] for p in ppl):3.1f}"
          f"  ends on overtime {len(over) / len(ppl):4.0%}, shown out on overtime {len(lost) / len(ppl):4.0%}" + (f" ({len(lost) / len(over):.0%} of those on overtime)" if over else "")
          + f"  found by the torch {len(torch) / len(ppl):4.0%}  somebody shown out in {sum(any(p['out'] == 'shown out' for p in v.s['people']) for v in vs) / n:4.0%} of visits"
          f"  no cover for {short / max(1, wm):4.0%} of person-turns under the watchman")

COMPETENT = [("competent, alone, trolley (free)", [("a", "trolley")]), ("competent, alone, fixer", [("a", "fixer")]), ("competent, alone, sneak", [("a", "sneak")]),
             ("competent, alone, porter", [("a", "porter")]), ("competent, alone, lantern", [("a", "lantern")]), ("competent, alone, shover", [("a", "shover")]),
             ("competent, alone, herald", [("a", "herald")]),
             ("competent, pair, trolley + trolley", [("a", "trolley"), ("b", "trolley")]), ("competent, pair, fixer + porter", [("a", "fixer"), ("b", "porter")]),
             ("competent, pair, sneak + porter", [("a", "sneak"), ("b", "porter")]), ("competent, pair, lantern + shover", [("a", "lantern"), ("b", "shover")])]
RANDOM = [("random, alone, trolley", [("a", "trolley")]), ("random, alone, fixer", [("a", "fixer")]), ("random, pair, fixer + porter", [("a", "fixer"), ("b", "porter")]),
          ("random, three, trolleys", [("a", "trolley"), ("b", "trolley"), ("c", "trolley")])]

def competent(seeds, party, label=""):
    vs = []
    for sd in seeds:
        try: vs.append(Visit(sd, party).run())
        except Exception as e: print("ERR", label, sd, repr(e))
    return vs

def diag(n, party):
    """where the competent player falls short: for tuning the player, not the game"""
    rows = []
    for sd in range(1000, 1000 + n):
        v = Visit(sd, party).run(); s = v.s; sr = strongroom(s)
        left = sum(a["value"] for r in s["rooms"] for t in r["things"] if t["t"] == "box" for layer in t["layers"][t["searched"]:] for a in layer)
        floor = sum(a["value"] for r in s["rooms"] for a in r["floor"] + r.get("shelf", []))
        rows.append(dict(seen6=6 in s["seen"], open=sr["open"], paid=sr["paid"] and sr["open"] and bool(sr["by"]), searched=sr["searched"] > 0, knocks=v.knocks, turns=v.turns, left=left, floor=floor,
                         boxes=statistics.mean(p["boxes"] for p in s["people"]), stuck=bool(v.notes), pay=statistics.mean(E.pay(p) for p in s["people"]), charge=statistics.mean(p["charge"] for p in s["people"]),
                         total=left + floor + sum(E.pay(p) for p in s["people"])))
    m = lambda k: statistics.mean(float(r[k]) for r in rows)
    print(f"{party}: reached room 6 {m('seen6'):.0%}, strongroom open {m('open'):.0%}, searched {m('searched'):.0%}, knocks {m('knocks'):.1f}, turns {m('turns'):.1f}, boxes unused {m('boxes'):.1f}, "
          f"left in drawers {m('left'):.0f}, on floors {m('floor'):.0f}, pay each {m('pay'):.0f}, charge {m('charge'):.1f}, stuck {m('stuck'):.0%}")

def main():
    global LOG, KEEP_MOVING, SPARE, SHARE, WATCH
    a = sys.argv[1:]
    known = ("getting_in", "strict", "value", "wage", "careful", "spare", "share", "card", "clock", "watch")
    for x in [x for x in a if x.count("=") == 1 and x.split("=")[0] in known]:   # switches, for comparing rules and players
        k, v = x.split("="); a.remove(x)
        if k == "getting_in": E.GETTING_IN = v
        elif k == "strict": E.STRICT_COVER = v == "1"
        elif k == "value": E.VALUE = float(v)
        elif k == "wage": E.WAGE = float(v)
        elif k == "careful": KEEP_MOVING = v == "1"
        elif k == "spare": SPARE = int(v)
        elif k == "watch": WATCH = int(v)
        elif k == "share": SHARE = v == "1"
        elif k == "card": E.CARD = int(v)
        elif k == "clock": E.CLOCK_ADDS = int(v)
        else: print("unknown switch", k); return
    head = f"VALUE {E.VALUE}  WAGE {E.WAGE}  card {E.CARD} boxes, clock +{E.CLOCK_ADDS}  competent player keeps {SPARE} spare for the walk out and {WATCH} for the watchman on the way in  (hauling pays {E.HAUL} a charge)"
    if a and a[0] == "diag":
        for party in ([("a", "trolley")], [("a", "fixer")], [("a", "sneak")], [("a", "fixer"), ("b", "porter")], [("a", "sneak"), ("b", "porter")]): diag(int(a[1]) if len(a) > 1 else 100, party)
        return
    if a and a[0] == "one":
        LOG = True
        v = Visit(int(a[1]), [tuple(x.split("=")) for x in a[2].split(",")]).run()
        for p in v.s["people"]: print(E.summary(p))
        print(v.notes, v.s["stats"]); return
    if a and a[0] == "cards":
        n = int(a[1]) if len(a) > 1 else 100; seeds = range(1000, 1000 + n)
        for card, clock in ((13, 4), (12, 5), (11, 6), (12, 4), (11, 5), (10, 6)):
            E.CARD, E.CLOCK_ADDS = card, clock
            print(f"card {card}, clock +{clock}: a straight walk to the back office and out by the second landing leaves {card + clock - 9} turns")
            for label, party in COMPETENT:
                if "trolley" in label and "pair" not in label or "herald" in label or "shover" in label and "pair" not in label: continue
                table(label, competent(seeds, party, label))
        return
    n = int(a[0]) if a else 300
    seeds = range(1000, 1000 + n)
    print(head + f"  visits {n}")
    for label, party in COMPETENT: table(label, competent(seeds, party, label))
    for label, party in RANDOM: table(label, [random_visit(sd, party) for sd in seeds])

if __name__ == "__main__":
    main()
