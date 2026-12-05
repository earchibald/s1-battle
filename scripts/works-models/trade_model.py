#!/usr/bin/env python3
"""Paper model of trade on the working floors (draft rules, scripted players).

Rules modelled
- Five goods in a ring: each line makes one good and needs one other as feed.
- Prices are fixed (the Company's schedule of rates). Quantities are finite:
  a line's dock holds what it has made and not sold; its feed bin takes what it
  has room for. A fed line makes OUT a shift, an unfed one half.
- A run: walk from the yard to a dock, buy up to a hold, walk to a sink, sell
  what the sink has room for, ride the last tram home. Charge = SEND + halls walked.
- The Monday sheet: dated indents at a premium, first come until full. An indent
  can be booked (a slot of one hold reserved for three shifts against a deposit).
- The goods train: three goods at the gate, paid 1.3x if the order is full at
  Friday's last whistle and 0.8x if it is short.
- A crew shares one board: what its robots last saw at each dock and bin, and when.

Questions
1. With fixed prices, is there a solved route (does repeating match reading)?
2. How often does a repeated run break, and how does that change with numbers?
3. Do dated indents, booking and the train give choices that pay comparably?

Usage: trade_model.py [weeks] [seeds]
"""
import random, sys, statistics as st
from collections import defaultdict

GOODS = ['plate', 'windings', 'cells', 'coolant', 'grit']
FEED = {'windings': 'plate', 'cells': 'windings', 'coolant': 'cells', 'grit': 'coolant', 'plate': 'grit'}
RATE, FEED_RATE = 30, 45
OUT, NEED = 40, 20            # crates a shift made when fed; feed used a shift
DOCK_CAP, BIN_CAP = 120, 60
HOLD, SEND = 20, 6
SHEET_MULT, TRAIN_FULL, TRAIN_SHORT = 1.6, 1.3, 0.8
TRAIN_PER = 30
BOOK = 4
HALF = False
RING = 4                      # halls between neighbouring districts
SHIFTS_WEEK = 21


class Line:
    def __init__(s, d, good, depth):
        s.d, s.good, s.depth = d, good, depth
        s.dock, s.bin = OUT, NEED * 2

    def tick(s):
        if s.bin >= NEED:
            s.bin -= NEED; made = OUT
        else:
            s.bin = max(0, s.bin - NEED // 2); made = OUT // 2
        s.dock = min(DOCK_CAP, s.dock + made)


class Indent:
    def __init__(s, d, good, depth, qty, due):
        s.d, s.good, s.depth, s.qty, s.due, s.got = d, good, depth, qty, due, 0
        s.booked = {}  # player -> (qty, expires)

    def room(s, t, p=None):
        held = sum(q for pl, (q, e) in s.booked.items() if e >= t and pl is not p)
        return max(0, s.qty - s.got - held)


class World:
    def __init__(s, n_crews, per_crew, habits, rng, lines_per_good=1):
        s.rng, s.n = rng, n_crews
        s.lines = []
        for d in range(n_crews):
            for g in GOODS:
                for _ in range(lines_per_good):
                    s.lines.append(Line(d, g, rng.randint(1, 4)))
        s.players = []
        for c in range(n_crews):
            for i in range(per_crew):
                s.players.append(Player(c, habits[(c * per_crew + i) % len(habits)], rng))
        s.board = [dict() for _ in range(n_crews)]  # crew -> line -> (dock, bin, t)
        s.sheet, s.train, s.t = [], None, 0

    def ring(s, a, b):
        k = abs(a - b); return min(k, s.n - k)

    def d_yard(s, crew, x):
        return RING * s.ring(crew, x.d) + x.depth

    def d_between(s, a, b):
        return (a.depth + b.depth) if a.d == b.d else a.depth + RING * s.ring(a.d, b.d) + b.depth

    def see(s, crew, line):
        s.board[crew][line] = (line.dock, line.bin, s.t)

    def guess(s, crew, line):
        """A reader's estimate: last quote rolled forward at the line's known rates."""
        q = s.board[crew].get(line)
        if q is None:
            return OUT, BIN_CAP - NEED * 2, 99
        dock, bn, t0 = q
        age = s.t - t0
        return min(DOCK_CAP, dock + OUT * age), min(BIN_CAP, BIN_CAP - bn + NEED * age), age

    def monday(s):
        s.sheet = [i for i in s.sheet if i.due > s.t]
        for d in range(s.n):
            for _ in range(2):
                s.sheet.append(Indent(d, s.rng.choice(GOODS), s.rng.randint(3, 5),
                                      s.rng.choice([80, 120, 160]), s.t + s.rng.randint(6, 15)))
        per = TRAIN_PER * len(s.players)
        s.train = {'goods': {g: per for g in s.rng.sample(GOODS, 3)}, 'loaded': defaultdict(int),
                   'by': defaultdict(lambda: defaultdict(int)), 'due': s.t + 14}

    def friday(s):
        tr = s.train
        full = all(tr['loaded'][g] >= q for g, q in tr['goods'].items())
        mult = TRAIN_FULL if full else TRAIN_SHORT
        for p, d in tr['by'].items():
            n = sum(d.values()); p.credits += n * RATE * mult; p.train_crates += n
        s.train_full = getattr(s, 'train_full', 0) + (1 if full else 0)
        s.trains = getattr(s, 'trains', 0) + 1
        s.train = None


class Player:
    def __init__(s, crew, habit, rng):
        s.crew, s.habit, s.rng = crew, habit, rng
        s.charge, s.credits, s.spent = 40, 0.0, 0
        s.route, s.fails, s.runs, s.short, s.changes, s.picks = None, 0, 0, 0, 0, 0
        s.last_pick, s.store, s.train_crates = None, defaultdict(int), 0
        s.visits = {'repeater': 1, 'reader': 2, 'racer': 2, 'booker': 2, 'trainer': 1, 'book': 1, 'fallback': 1,
                    'reader1': 1}[habit]
        s.book_keys = []

    # candidate runs: (kind, source line, sink, expected credits, charge)
    def options(s, w, careful):
        out = []
        near = [l for l in w.lines if w.ring(s.crew, l.d) <= 1]
        est = {l: w.guess(s.crew, l) for l in near} if careful else {}
        for a in near:
            dock, _, _ = est[a] if careful else (HOLD, 0, 0)
            have = min(HOLD, dock + s.store[a.good]) if careful else HOLD
            if have <= 0:
                continue
            da = w.d_yard(s.crew, a)
            for b in near:
                if FEED[b.good] != a.good:
                    continue
                _, room, _ = est[b] if careful else (0, HOLD, 0)
                q = min(have, room) if careful else HOLD
                ch = SEND + da + w.d_between(a, b)
                out.append(('feed', a, b, q * (FEED_RATE - RATE), ch))
            if s.habit in ('racer', 'booker'):
                for i in w.sheet:
                    if i.good != a.good or i.due <= w.t or w.ring(s.crew, i.d) > 1:
                        continue
                    room = i.room(w.t, s) if s.habit == 'booker' else max(0, i.qty - i.got)
                    q = min(have, room)
                    ch = SEND + da + a.depth + (RING * w.ring(a.d, i.d)) + i.depth
                    out.append(('sheet', a, i, q * (RATE * SHEET_MULT - RATE), ch))
            if careful and w.train and a.good in w.train['goods'] and w.ring(s.crew, a.d) == 0:
                left = w.train['goods'][a.good] - w.train['loaded'][a.good]
                pace = sum(w.train['loaded'].values()) / max(1, sum(w.train['goods'].values()))
                days_in = 1 - (w.train['due'] - w.t) / 14
                pfull = 0.9 if s.habit == 'trainer' else max(0.0, min(1.0, (pace + 0.1) / max(0.1, days_in)))
                ev = pfull * (TRAIN_FULL - 1) - (1 - pfull) * (1 - TRAIN_SHORT)
                if left > 0 and ev > 0:
                    out.append(('train', a, None, min(have, left) * RATE * ev, SEND + da))
        return out

    def visit(s, w):
        sent = 0
        while sent < 2:
            careful = s.habit not in ('repeater', 'fallback')
            if s.habit in ('repeater', 'fallback') and s.route and s.fails < 2:
                pick = s.route
            elif s.habit == 'book' and len(s.book_keys) >= BOOK:
                opts = [o for o in s.options(w, True) if o[4] <= s.charge and o[3] > 0
                        and (o[0], id(o[1]), id(o[2])) in s.book_keys]
                if not opts:
                    return
                pick = max(opts, key=lambda o: o[3] / o[4])
            else:
                opts = [o for o in s.options(w, careful or s.route is not None) if o[4] <= s.charge and o[3] > 0]
                if not opts:
                    return
                pick = max(opts, key=lambda o: o[3] / o[4])
                key = (pick[0], id(pick[1]), id(pick[2]))
                if sent == 0:
                    if s.last_pick is not None:
                        s.picks += 1
                        old = [o for o in opts if (o[0], id(o[1]), id(o[2])) == s.last_pick]
                        if not old or old[0][3] / old[0][4] < 0.9 * pick[3] / pick[4]:
                            s.changes += 1
                    s.last_pick = key
                if s.habit == 'book' and key not in s.book_keys and pick[0] == 'feed':
                    s.book_keys.append(key)
                if s.habit in ('repeater', 'fallback'):
                    s.route, s.fails = pick, 0
            if pick[4] > s.charge:
                return
            s.run(w, pick); sent += 1

    def run(s, w, pick):
        kind, a, b, _, ch = pick
        if s.habit == 'fallback' and kind == 'feed':
            if a.dock < HOLD // 2:
                alt = [l for l in w.lines if l.good == a.good and l is not a and w.ring(s.crew, l.d) <= 1 and l.dock >= HOLD]
                if alt and s.charge >= ch + 2:
                    a = min(alt, key=lambda l: w.d_yard(s.crew, l)); ch += 2
            if BIN_CAP - b.bin < HOLD // 2:
                alt = [l for l in w.lines if l.good == b.good and l is not b and w.ring(s.crew, l.d) <= 1 and BIN_CAP - l.bin >= HOLD]
                if alt and s.charge >= ch + 2:
                    b = min(alt, key=lambda l: w.d_between(a, l)); ch += 2
        s.charge -= ch; s.spent += ch; s.runs += 1
        avail = a.dock if (not HALF or a.dock >= 2 * HOLD) else max(a.dock // 2, min(a.dock, 5))
        take = min(HOLD - min(HOLD, s.store[a.good]), avail)
        a.dock -= take; s.credits -= take * RATE
        load = take + min(HOLD, s.store[a.good]); s.store[a.good] -= min(HOLD, s.store[a.good])
        w.see(s.crew, a)
        if kind == 'feed':
            sold = min(load, BIN_CAP - b.bin); b.bin += sold; s.credits += sold * FEED_RATE; w.see(s.crew, b)
        elif kind == 'sheet':
            if s.habit == 'booker' and s not in b.booked and b.room(w.t, s) >= HOLD:
                pass
            sold = min(load, b.room(w.t, s) if s.habit == 'booker' else max(0, b.qty - b.got))
            if b.due <= w.t:
                sold = 0
            b.got += sold; s.credits += sold * RATE * SHEET_MULT
            b.booked.pop(s, None)
        else:
            tr = w.train if (w.train and a.good in w.train['goods']) else None
            sold = min(load, max(0, tr['goods'][a.good] - tr['loaded'][a.good])) if tr else 0
            if tr:
                tr['loaded'][a.good] += sold; tr['by'][s][a.good] += sold
            s.credits += 0  # paid on Friday
        left = load - sold
        s.store[a.good] += left
        if sold < HOLD * 0.75:
            s.short += 1; s.fails += 1
        else:
            s.fails = 0

    def book(s, w):
        """A booker reserves a hold on the best open indent before leaving."""
        if s.habit != 'booker':
            return
        for i in sorted(w.sheet, key=lambda i: w.ring(s.crew, i.d)):
            if s not in i.booked and i.room(w.t) >= HOLD and i.due > w.t + 3:
                i.booked[s] = (HOLD, w.t + 3); s.credits -= HOLD * RATE * 0.1; s.deposit = HOLD * RATE * 0.1
                return


def simulate(n_crews, per_crew, habits, weeks, seed, lines_per_good=1):
    rng = random.Random(seed)
    w = World(n_crews, per_crew, habits, rng, lines_per_good)
    for t in range(weeks * SHIFTS_WEEK):
        w.t = t
        if t % SHIFTS_WEEK == 0:
            w.monday()
        for l in w.lines:
            l.tick()
        order = w.players[:]; rng.shuffle(order)
        for p in order:
            p.charge = min(120, p.charge + 40)
            if rng.random() < p.visits / 3:
                # a kept booking returns its deposit when delivered; modelled as returned at visit
                if getattr(p, 'deposit', 0):
                    p.credits += p.deposit; p.deposit = 0
                p.book(w); p.visit(w)
        if w.train and t >= w.train['due']:
            w.friday()
    return w


def report(label, n_crews, per_crew, habits, weeks, seeds, lpg=1):
    agg = defaultdict(lambda: defaultdict(list)); full = tot = 0
    for seed in range(seeds):
        w = simulate(n_crews, per_crew, habits, weeks, seed, lpg)
        full += getattr(w, 'train_full', 0); tot += getattr(w, 'trains', 0)
        for p in w.players:
            stock = sum(p.store.values()) * RATE
            a = agg[p.habit]
            a['cpc'].append((p.credits + stock) / max(1, p.spent))
            a['cpr'].append((p.credits + stock) / max(1, p.runs))
            a['short'].append(p.short / max(1, p.runs))
            a['chg'].append(p.changes / max(1, p.picks))
            a['used'].append(p.spent / (weeks * SHIFTS_WEEK * 40))
    print(f"\n{label}: {n_crews} crews x {per_crew}, {lpg} line(s) per good per district; trains full {full}/{tot}")
    print(f"  {'habit':10} {'credits/charge':>14} {'credits/run':>12} {'runs short':>11} {'same run stale':>15} {'charge used':>12}")
    for h in dict.fromkeys(habits):
        a = agg[h]
        print(f"  {h:10} {st.mean(a['cpc']):14.1f} {st.mean(a['cpr']):12.0f} {st.mean(a['short']):11.0%} {st.mean(a['chg']):15.0%} {st.mean(a['used']):12.0%}")


if __name__ == '__main__':
    weeks = int(sys.argv[1]) if len(sys.argv) > 1 else 4
    seeds = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    if len(sys.argv) > 3: SHEET_MULT = float(sys.argv[3])
    if len(sys.argv) > 4: TRAIN_FULL = float(sys.argv[4])
    if len(sys.argv) > 5: TRAIN_PER = int(sys.argv[5])
    print(f"sheet x{SHEET_MULT}  train x{TRAIN_FULL} if full, {TRAIN_PER} crates a good a player")
    mix = ['repeater', 'reader', 'racer', 'booker', 'trainer']
    if len(sys.argv) > 6 and sys.argv[6] == 'auto':
        HALF = len(sys.argv) > 7 and sys.argv[7] == 'half'
        print('half rule at docks:', HALF)
        amix = ['repeater', 'fallback', 'book', 'reader1', 'reader']
        report('One crew of five', 1, 5, amix, weeks, seeds)
        report('Four crews of five', 4, 5, amix, weeks, seeds)
        report('Eight crews of ten, two lines per good', 8, 10, amix, weeks, max(3, seeds // 4), 2)
        sys.exit(0)
    report('One small crew', 1, 3, ['repeater', 'reader', 'trainer'], weeks, seeds)
    report('One small crew, all habits', 1, 5, mix, weeks, seeds)
    report('Four crews of five', 4, 5, mix, weeks, seeds)
    report('Eight crews of five', 8, 5, mix, weeks, max(4, seeds // 4))
    report('Eight crews of fifteen', 8, 15, mix, weeks, max(3, seeds // 8))
    report('Eight crews of fifteen, three lines per good', 8, 15, mix, weeks, max(3, seeds // 8), 3)
    report('All repeaters', 4, 5, ['repeater'], weeks, seeds)
    report('All readers', 4, 5, ['reader'], weeks, seeds)
