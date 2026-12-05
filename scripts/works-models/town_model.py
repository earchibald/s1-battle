"""
The town: a paper model of building by placing pieces.

A building is a drawing with slots, in three courses (footings, frame, fit-out). Each slot wants one
good. A resident places a unit of that good on a slot and the slot carries their street's colour.
  - a piece is worth more the emptier its course was when it went in: 3 shares in the first third,
    2 in the second, 1 in the last
  - a piece placed beside another street's piece (left, right, or the slot under it) earns one more
    share for its owner and one for that neighbour: a bond
  - the last piece of a course is the keystone: a star on the plaque, no shares
The model asks whether any way of placing is plainly best, whether holding goods back pays, and how
far a resident's choice of neighbour can move the race for the Clerk's chair.

  python3 town_model.py [runs=400] [seed=1]
"""
import random, sys, statistics
from collections import defaultdict

GOODS = ["plate", "windings", "cells", "coolant", "grit"]
W = 24                      # slots a course

def blueprint(rng):
    """Each course leans on two goods, as a real building would."""
    courses = []
    for mix in (["grit", "plate"], ["plate", "windings"], ["cells", "windings", "coolant"]):
        courses.append([rng.choice(mix) for _ in range(W)])
    return courses

STYLES = ["early", "bonder", "own-street", "sniper", "kingmaker"]

def make_town(rng, streets=4, per_street=3, styles=None):
    people = []
    for s in range(streets):
        makes = rng.sample(GOODS, 3)                 # a district makes a few goods
        for i in range(per_street):
            st = styles[len(people) % len(styles)] if styles else rng.choice(STYLES)
            people.append(dict(id=len(people), street=s, style=st, makes=makes, stock=defaultdict(int), shares=0, placed=0, bonds=0, stars=0))
    return people

def neighbours(c, i):
    out = []
    if i > 0: out.append((c, i - 1))
    if i < W - 1: out.append((c, i + 1))
    if c > 0: out.append((c - 1, i))
    return out

GRAVITY = False

def run(rng, people, days=14, daily=3, leader_watch=True):
    if GRAVITY: return run_gravity(rng, people, days, daily)
    plan = blueprint(rng); board = [[None] * W for _ in range(3)]
    course = 0; day_done = None
    for day in range(days):
        for p in people:
            for _ in range(daily):
                if rng.random() < 0.7: p["stock"][rng.choice(p["makes"])] += 1
        order = people[:]; rng.shuffle(order)
        for p in order:
            while course < 3:
                filled = sum(1 for x in board[course] if x is not None)
                open_slots = [i for i in range(W) if board[course][i] is None and p["stock"][plan[course][i]] > 0]
                if not open_slots: break
                frac = filled / W
                # how each style chooses
                def bond_count(i, avoid=None):
                    n = 0
                    for (cc, ii) in neighbours(course, i):
                        o = board[cc][ii]
                        if o is not None and people[o]["street"] != p["street"] and o != avoid: n += 1
                    return n
                leader = max(people, key=lambda q: q["shares"])
                if p["style"] == "sniper" and frac < 0.85: break
                if p["style"] == "early": i = rng.choice(open_slots)
                elif p["style"] == "bonder": i = max(open_slots, key=lambda i: (bond_count(i), rng.random()))
                elif p["style"] == "own-street":
                    def own(i): return sum(1 for (cc, ii) in neighbours(course, i) if board[cc][ii] is not None and people[board[cc][ii]]["street"] == p["street"])
                    i = max(open_slots, key=lambda i: (own(i) - bond_count(i), rng.random()))
                elif p["style"] == "kingmaker":      # bonds with anyone but the current leader
                    def score(i):
                        s = 0
                        for (cc, ii) in neighbours(course, i):
                            o = board[cc][ii]
                            if o is not None and people[o]["street"] != p["street"]: s += -1 if o == leader["id"] and leader is not p else 1
                        return s
                    i = max(open_slots, key=lambda i: (score(i), rng.random()))
                else: i = rng.choice(open_slots)
                # place
                p["stock"][plan[course][i]] -= 1; board[course][i] = p["id"]; p["placed"] += 1
                worth = 3 if frac < 1 / 3 else 2 if frac < 2 / 3 else 1
                last = filled + 1 == W
                if last: p["stars"] += 1; worth = 0
                p["shares"] += worth
                for (cc, ii) in neighbours(course, i):
                    o = board[cc][ii]
                    if o is not None and people[o]["street"] != p["street"]:
                        p["shares"] += 1; p["bonds"] += 1; people[o]["shares"] += 1; people[o]["bonds"] += 1
                if last:
                    course += 1
                    if course == 3: day_done = day + 1
        if course == 3: break
    return board, day_done

def run_gravity(rng, people, days, daily):
    """All three courses are open from the start, but a piece needs a piece under it. Every piece is one share."""
    plan = blueprint(rng); board = [[None] * W for _ in range(3)]; done = None; total = 3 * W
    for day in range(days):
        for p in people:
            for _ in range(daily):
                if rng.random() < 0.7: p["stock"][rng.choice(p["makes"])] += 1
        order = people[:]; rng.shuffle(order)
        for p in order:
            while True:
                filled = sum(1 for c in range(3) for x in board[c] if x is not None)
                if filled == total: break
                slots = [(c, i) for c in range(3) for i in range(W) if board[c][i] is None and (c == 0 or board[c - 1][i] is not None) and p["stock"][plan[c][i]] > 0]
                if not slots: break
                if p["style"] == "sniper" and filled / total < 0.85: break
                def other(c, i):
                    n = 0
                    for (cc, ii) in neighbours(c, i):
                        o = board[cc][ii]
                        if o is not None and people[o]["street"] != p["street"]: n += 1
                    return n
                def own(c, i): return sum(1 for (cc, ii) in neighbours(c, i) if board[cc][ii] is not None and people[board[cc][ii]]["street"] == p["street"])
                leader = max(people, key=lambda q: q["shares"])
                def king(c, i):
                    sc = 0
                    for (cc, ii) in neighbours(c, i):
                        o = board[cc][ii]
                        if o is not None and people[o]["street"] != p["street"]: sc += -1 if (o == leader["id"] and leader is not p) else 1
                    return sc
                if p["style"] == "bonder": c, i = max(slots, key=lambda s_: (other(*s_), rng.random()))
                elif p["style"] == "own-street": c, i = max(slots, key=lambda s_: (own(*s_) - other(*s_), rng.random()))
                elif p["style"] == "kingmaker": c, i = max(slots, key=lambda s_: (king(*s_), rng.random()))
                else: c, i = rng.choice(slots)
                p["stock"][plan[c][i]] -= 1; board[c][i] = p["id"]; p["placed"] += 1
                last = filled + 1 == total
                if last: p["stars"] += 1
                else: p["shares"] += 1
                for (cc, ii) in neighbours(c, i):
                    o = board[cc][ii]
                    if o is not None and people[o]["street"] != p["street"]:
                        p["shares"] += 1; p["bonds"] += 1; people[o]["shares"] += 1; people[o]["bonds"] += 1
                if last: done = day + 1
        if done: break
    return board, done

def table(title, runs, rng, **kw):
    agg = defaultdict(lambda: dict(shares=[], placed=[], per=[], stars=0, clerk=0, n=0)); days = []; mixed = []
    for _ in range(runs):
        people = make_town(rng, **kw)
        board, done = run(rng, people)
        days.append(done if done else 99)
        clerk = max(people, key=lambda q: q["shares"])
        for p in people:
            a = agg[p["style"]]; a["n"] += 1; a["shares"].append(p["shares"]); a["placed"].append(p["placed"])
            if p["placed"]: a["per"].append(p["shares"] / p["placed"])
            a["stars"] += p["stars"]; a["clerk"] += p is clerk
        # how mixed is the wall: share of side-by-side pairs that belong to different streets
        pairs = diff = 0
        for c in range(3):
            for i in range(W - 1):
                a_, b_ = board[c][i], board[c][i + 1]
                if a_ is not None and b_ is not None:
                    pairs += 1; diff += people[a_]["street"] != people[b_]["street"]
        if pairs: mixed.append(diff / pairs)
    print(f"\n{title}   ({runs} buildings; done in {statistics.median(days)} days median; {(statistics.mean(mixed) if mixed else 0):.0%} of side-by-side pieces are from different streets)")
    print(f"  {'style':12}{'pieces':>8}{'shares':>8}{'per piece':>11}{'stars':>8}{'takes the chair':>17}")
    for st in STYLES:
        a = agg.get(st)
        if not a or not a["n"]: continue
        print(f"  {st:12}{statistics.mean(a['placed']):8.1f}{statistics.mean(a['shares']):8.1f}{(statistics.mean(a['per']) if a['per'] else 0):11.2f}{a['stars'] / a['n']:8.2f}{a['clerk'] / runs:17.0%}")

def main():
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 400
    rng = random.Random(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
    table("A town of mixed habits, 4 streets of 3", runs, rng)
    table("Everyone places early, one sniper", runs, rng, styles=["early"] * 11 + ["sniper"])
    table("Everyone bonds, one keeps to their own street", runs, rng, styles=["bonder"] * 11 + ["own-street"])
    table("Half bond, half keep to their own street", runs, rng, styles=["bonder", "own-street"])
    table("Everyone snipes (nobody will go first)", runs, rng, styles=["sniper"])
    table("Eleven bonders and one kingmaker", runs, rng, styles=["bonder"] * 11 + ["kingmaker"])
    table("A big town: 8 streets of 6", runs // 4, rng, streets=8, per_street=6)
    global GRAVITY
    GRAVITY = True
    print("\n\n===== The simpler rule: pieces stack upward, every piece is one share, bonds as before =====")
    table("A town of mixed habits, 4 streets of 3", runs, rng)
    table("Everyone places early, one sniper", runs, rng, styles=["early"] * 11 + ["sniper"])
    table("Everyone bonds, one keeps to their own street", runs, rng, styles=["bonder"] * 11 + ["own-street"])
    table("Half bond, half keep to their own street", runs, rng, styles=["bonder", "own-street"])
    table("Eleven bonders and one kingmaker", runs, rng, styles=["bonder"] * 11 + ["kingmaker"])

if __name__ == "__main__":
    main()
