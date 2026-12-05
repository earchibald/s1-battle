/**
 * The Tote's rules: pricing, the pool's arithmetic, slips and their settlement, and the punters. DOM-free and
 * deterministic, so the browser and scripts/works-tote-check.ts run the same code.
 *
 * MONEY   Whole credits. Every credit the Tote touches sits in one of the accounts in `ToteState.bank` or in a purse
 *         (the player's credits, or the punters' account for the residents), so `player.credits + sum(bank)` never
 *         changes except by the Tote's own deliberate posting to the town chest (which is counted in `bank.chest`).
 *         A stake leaves the purse into escrow when the slip is confirmed and leaves escrow only at settlement.
 *
 * PRICES  Fixed odds (the early price) are fractions on a bookmaker's ladder. The offered price is the fair chance
 *         from the engine, loaded by a few standard errors of its sample and a margin, then rounded DOWN to the
 *         ladder, so rounding always favours the house. The price shortens on a side as the book's liability on that
 *         side grows. The price shown is the price paid: a slip stores the fraction it was struck at.
 *
 * POOL    All pool stakes on a fight are pooled; 5% is raked (a third of the rake to the town chest), and the rest
 *         is paid to the winning side in proportion to stake, by largest remainder so it pays out to the credit.
 *         The Tote never takes the other side of the pool: if either side is empty, or the fight is drawn, every
 *         pool stake comes back in full.
 */
import type { Fixture, Resident } from "../../core/types";
import type { Fighter } from "../../engine/api";

export type Side = "a" | "b";
/** A fractional price [numerator, denominator]: [10, 11] is 10/11. */
export type Frac = [number, number];
/** How a fixture went for betting: a side won, or it was drawn or never fought (both: stakes back). */
export type Outcome = Side | "void";

export const RULES = {
  /** The book's margin on fixed odds, on top of the sampling allowance. */
  margin: 0.03,
  /** Standard errors of the engine's estimate added to each side's chance before the margin. */
  z: 0.1,
  /** Fights the engine samples for winChance. */
  samples: 24,
  /** No early price on a side the trial fights make less likely than this (or more likely than 1 - this). */
  offerFloor: 0.06,
  /** The most one account may stake on one fight, across all its slips (doubles count against every leg). */
  fightLimit: 50,
  /** The most the book stands to lose on one side of one fight at fixed odds. */
  liabilityCap: 1500,
  /** At the liability cap a side's odds are cut by this share. */
  shade: 0.5,
  /** The pool's rake, in percent, and the share of the rake that goes to the town chest (1 / chestDiv). */
  rakePct: 5,
  chestDiv: 3,
  /** Most legs on a multiple (a double or a treble), and the most a multiple may return. */
  maxLegs: 3,
  maxMultipleReturn: 1000,
  /** The early price closes this many shifts before the fight; the pool takes money until the bell. */
  earlyCloses: 1,
};

/** The ladder, shortest to longest. Ordered by decimal value. */
export const LADDER: Frac[] = ([
  [1, 10], [1, 8], [1, 6], [1, 5], [2, 9], [1, 4], [2, 7], [1, 3], [4, 11], [2, 5], [4, 9], [1, 2], [8, 15], [4, 7], [8, 13],
  [4, 6], [8, 11], [4, 5], [5, 6], [10, 11], [1, 1], [11, 10], [6, 5], [5, 4], [11, 8], [6, 4], [13, 8], [7, 4], [15, 8], [2, 1],
  [9, 4], [5, 2], [11, 4], [3, 1], [10, 3], [7, 2], [4, 1], [9, 2], [5, 1], [11, 2], [6, 1], [7, 1], [8, 1], [9, 1], [10, 1],
  [12, 1], [14, 1], [16, 1], [20, 1], [25, 1], [33, 1], [50, 1],
] as Frac[]);

export const decimal = (f: Frac) => 1 + f[0] / f[1];
export const fracText = (f: Frac) => (f[0] === f[1] ? "Evens" : `${f[0]}/${f[1]}`);
/** The longest ladder price that does not exceed `dec`; null when even the shortest is too long. */
export function ladderFloor(dec: number): Frac | null {
  let best: Frac | null = null;
  for (const f of LADDER) if (decimal(f) <= dec + 1e-9) best = f;
  return best;
}
/** What a stake returns (stake included) at a set of fractional prices multiplied together. Rounded down. */
export function returnAt(stake: number, prices: Frac[]): number {
  let num = stake, den = 1;
  for (const [n, d] of prices) { num *= n + d; den *= d; }
  return Math.floor(num / den);
}

// ---------------------------------------------------------------- state

export interface Market {
  fid: string;
  /** The engine's chance that `a` wins, when the market opened. */
  pA: number;
  /** Fixed-odds money taken: stakes on each side, and what the book pays (stake included) if that side wins. */
  stake: Record<Side, number>;
  pays: Record<Side, number>;
  /** Pool stakes on each side. */
  pool: Record<Side, number>;
}
export interface Leg {
  fid: string;
  side: Side;
  /** The fraction struck at, or null for a pool stake. */
  price: Frac | null;
  /** The engine's chance for this side when the slip was struck (for the slip's stated chance). */
  p: number;
  /** "Hearing, Line 9: TIN OPENER" for the slip's line. */
  label: string;
}
export type SlipStatus = "open" | "won" | "lost" | "void" | "cleared";
export interface Slip {
  id: string;
  /** Resident id, "you" for the player. */
  who: string;
  legs: Leg[];
  stake: number;
  at: number;
  status: SlipStatus;
  paid: number;
  settled?: number;
}
export interface Tally { staked: number; returned: number; slips: number; won: number }
export interface ResultRec {
  fid: string;
  shift: number;
  era: number;
  title: string;
  by: string;
  a: Fighter;
  b: Fighter;
  seed: number;
  outcome: Outcome;
  seconds: number;
  summary: string;
  /** The early price at the close, and the pool's final size. */
  closeA: Frac | null;
  closeB: Frac | null;
  poolA: number;
  poolB: number;
}
export interface ToteState {
  markets: Record<string, Market>;
  slips: Slip[];
  /** Outcomes of fixtures the Tote has settled, kept a fortnight for multiples and the board. */
  done: Record<string, { o: Outcome; shift: number }>;
  /** Fixtures to leave off the board (left over from a closed era). */
  skip: string[];
  next: number;
  /**
   * Where the Tote's credits are. escrow: open stakes; house: the book's and the rake's takings (may be negative);
   * punters: the residents' combined purse (it falls as they stake and rises as they are paid); chest: rake passed to the town chest;
   * cleared: open stakes written off by the Audit.
   */
  bank: { escrow: number; house: number; punters: number; chest: number; cleared: number };
  week: { n: number; tally: Record<string, Tally> };
  lastWeek: { n: number; tally: Record<string, Tally> } | null;
  /** Last five results per machine (keyed by formKey), oldest first ("W", "L", "D"). */
  form: Record<string, string[]>;
  results: ResultRec[];
  best: { era: number; amount: number; who: string; what: string } | null;
  /** Days ("era:day") whose exhibition card is posted. */
  cards: string[];
  /** The player's machine has been entered for these weeks' open bout. */
  demo?: boolean;
}

export function newTote(): ToteState {
  return {
    markets: {}, slips: [], done: {}, skip: [], next: 1,
    bank: { escrow: 0, house: 0, punters: 0, chest: 0, cleared: 0 },
    week: { n: 1, tally: {} }, lastWeek: null, form: {}, results: [], best: null, cards: [],
  };
}

// ---------------------------------------------------------------- pricing

export function openMarket(fid: string, pA: number): Market {
  return { fid, pA, stake: { a: 0, b: 0 }, pays: { a: 0, b: 0 }, pool: { a: 0, b: 0 } };
}
export const sideChance = (m: Market, side: Side) => (side === "a" ? m.pA : 1 - m.pA);
/** What the book loses on fixed odds if `side` wins (negative when it wins). */
export const liability = (m: Market, side: Side) => m.pays[side] - (m.stake.a + m.stake.b);

/** The early price on a side now, or null when the book does not offer it (an odds-on certainty). */
export function offer(m: Market, side: Side): Frac | null {
  // The trial fights' share, pulled a little to the middle (one win and one loss added), so that 0 of 24 is not 0.
  const n = RULES.samples;
  const p = (sideChance(m, side) * n + 1) / (n + 2);
  if (p < RULES.offerFloor || p > 1 - RULES.offerFloor) return null;
  const se = Math.sqrt((p * (1 - p)) / n);
  const implied = (p + RULES.z * se) * (1 + RULES.margin);
  let dec = 1 / implied;
  const net = liability(m, side);
  if (net > 0) dec = 1 + (dec - 1) / (1 + (RULES.shade * Math.min(net, RULES.liabilityCap)) / RULES.liabilityCap);
  return ladderFloor(dec);
}
/** The largest fixed-odds stake the book will take on a side at its current price. */
export function bookRoom(m: Market, side: Side): number {
  const f = offer(m, side);
  if (!f) return 0;
  const profitPer = decimal(f) - 1;
  return Math.max(0, Math.floor((RULES.liabilityCap - Math.max(0, liability(m, side))) / profitPer));
}

/** Pool arithmetic: the rake on a total, and the chest's share of it. */
export function rakeOf(total: number): { rake: number; chest: number } {
  const rake = Math.floor((total * RULES.rakePct) / 100);
  return { rake, chest: Math.floor(rake / RULES.chestDiv) };
}
/** What a further `stake` on `side` would return if the pool closed now (indicative), or 0 when the other side is empty. */
export function poolReturn(m: Market, side: Side, stake: number): number {
  const mine = m.pool[side] + stake, other = m.pool[side === "a" ? "b" : "a"];
  if (mine <= 0 || other <= 0) return 0;
  const total = mine + other;
  return Math.floor((stake * (total - rakeOf(total).rake)) / mine);
}
/** The pool's indicative chance for a side (its share of the money after the rake), for a fractional price. */
export function poolImplied(m: Market, side: Side): number | null {
  const total = m.pool.a + m.pool.b;
  if (m.pool.a <= 0 || m.pool.b <= 0) return null;
  return m.pool[side] / (total - rakeOf(total).rake);
}

/**
 * Settle one fight's pool. Returns what each stake is paid (by its key), the rake and the chest's share. The payouts
 * plus the rake equal the pool exactly. A one-sided pool or a void outcome pays every stake back.
 */
export function settlePool(stakes: { key: string; side: Side; stake: number }[], o: Outcome): { pay: Record<string, number>; rake: number; chest: number; refunded: boolean } {
  const pay: Record<string, number> = {};
  const total = stakes.reduce((s, x) => s + x.stake, 0);
  const on = (side: Side) => stakes.filter((x) => x.side === side).reduce((s, x) => s + x.stake, 0);
  if (o === "void" || on("a") <= 0 || on("b") <= 0) {
    for (const x of stakes) pay[x.key] = x.stake;
    return { pay, rake: 0, chest: 0, refunded: true };
  }
  const { rake, chest } = rakeOf(total);
  const net = total - rake, W = on(o);
  const rows = stakes.map((x, i) => {
    if (x.side !== o) return { key: x.key, base: 0, rem: -1, i };
    const q = x.stake * net;
    return { key: x.key, base: Math.floor(q / W), rem: q % W, i };
  });
  let left = net - rows.reduce((s, r) => s + r.base, 0);
  const order = rows.filter((r) => r.rem >= 0).sort((p, q) => q.rem - p.rem || p.i - q.i);
  for (const r of order) { if (left <= 0) break; r.base += 1; left -= 1; }
  for (const r of rows) pay[r.key] = r.base;
  return { pay, rake, chest, refunded: false };
}

// ---------------------------------------------------------------- slips

/** Credits in and out of a purse: the player's (through ctx) or the punters' account. */
export interface Purse { take(who: string, n: number): boolean; give(who: string, n: number): void }

export interface FixtureView { fixture: Fixture; market: Market }
export interface SlipRequest { who: string; legs: { fid: string; side: Side; pool?: boolean }[]; stake: number }

export function isUpcoming(t: ToteState, f: Fixture, now: number, eraEnd: number): boolean {
  return !f.result && f.shift > now && f.shift < eraEnd && !t.skip.includes(f.id) && !t.done[f.id];
}
export const earlyOpen = (f: Fixture, now: number) => f.shift - now > RULES.earlyCloses;
/** Credits `who` already has on a fight across open slips. */
export function stakedOn(t: ToteState, who: string, fid: string): number {
  return t.slips.filter((s) => s.who === who && s.status === "open" && s.legs.some((l) => l.fid === fid)).reduce((n, s) => n + s.stake, 0);
}
/** A machine's owner may back it but never bet against it. Returns the side `who` may not take, if any. */
export function barredSide(f: Fixture, who: string): Side | null {
  if (f.a.owner === who && f.b.owner !== who) return "b";
  if (f.b.owner === who && f.a.owner !== who) return "a";
  return null;
}
const bothOwned = (f: Fixture, who: string) => f.a.owner === who && f.b.owner === who;
export const nameOf = (f: Fixture, side: Side) => (side === "a" ? f.a.name : f.b.name);

export interface Quote {
  ok: boolean;
  why?: string;
  /** Prices each fixed leg would be struck at now. */
  prices: (Frac | null)[];
  /** Possible return (fixed odds: exact; pool: indicative at the current pool). */
  returns: number;
  /** The chance it comes in, by the engine's reckoning. */
  chance: number;
  pool: boolean;
}

/** Check a slip and price it, without changing anything. */
export function quote(t: ToteState, fixtures: Fixture[], req: SlipRequest, now: number, eraEnd: number): Quote {
  const bad = (why: string): Quote => ({ ok: false, why, prices: [], returns: 0, chance: 0, pool: false });
  const stake = req.stake;
  if (!req.legs.length) return bad("No selection on the slip.");
  if (!Number.isInteger(stake) || stake < 1) return bad("Stake must be a whole number of credits.");
  if (req.legs.length > RULES.maxLegs) return bad(`A slip carries at most ${RULES.maxLegs} selections.`);
  if (new Set(req.legs.map((l) => l.fid)).size !== req.legs.length) return bad("One selection a fight on a multiple.");
  const pool = req.legs.some((l) => l.pool);
  if (pool && req.legs.length > 1) return bad("The pool takes singles only.");
  const prices: (Frac | null)[] = [];
  let chance = 1;
  for (const leg of req.legs) {
    const f = fixtures.find((x) => x.id === leg.fid);
    const m = t.markets[leg.fid];
    if (!f || !m || !isUpcoming(t, f, now, eraEnd)) return bad("That fight is no longer taking money.");
    if (bothOwned(f, req.who)) return bad("Both machines are yours. No bet.");
    if (barredSide(f, req.who) === leg.side) return bad("You may back your own machine, never bet against it.");
    if (stakedOn(t, req.who, leg.fid) + stake > RULES.fightLimit) return bad(`Limit ${RULES.fightLimit} cr a fight; you have ${stakedOn(t, req.who, leg.fid)} on ${f.title}.`);
    chance *= sideChance(m, leg.side);
    if (leg.pool) { prices.push(null); continue; }
    if (!earlyOpen(f, now)) return bad(`The early price on ${f.title} has closed. The pool is open until the bell.`);
    const fr = offer(m, leg.side);
    if (!fr) return bad(`No early price on ${nameOf(f, leg.side)}.`);
    if (req.legs.length === 1 && stake > bookRoom(m, leg.side)) return bad(`The book takes at most ${bookRoom(m, leg.side)} cr more on ${nameOf(f, leg.side)}.`);
    prices.push(fr);
  }
  let returns: number;
  if (pool) {
    const m = t.markets[req.legs[0]!.fid]!;
    returns = poolReturn(m, req.legs[0]!.side, stake);
  } else {
    returns = returnAt(stake, prices as Frac[]);
    if (req.legs.length > 1 && returns > RULES.maxMultipleReturn) return bad(`A multiple may return at most ${RULES.maxMultipleReturn} cr.`);
  }
  return { ok: true, prices, returns, chance, pool };
}

/** Place a slip: price it, take the stake into escrow, record it. */
export function place(t: ToteState, fixtures: Fixture[], purse: Purse, req: SlipRequest, now: number, eraEnd: number): { ok: boolean; why?: string; slip?: Slip; quote?: Quote } {
  const q = quote(t, fixtures, req, now, eraEnd);
  if (!q.ok) return { ok: false, why: q.why };
  if (!purse.take(req.who, req.stake)) return { ok: false, why: "Not enough credits." };
  t.bank.escrow += req.stake;
  const legs: Leg[] = req.legs.map((l, i) => {
    const f = fixtures.find((x) => x.id === l.fid)!;
    return { fid: l.fid, side: l.side, price: q.prices[i] ?? null, p: sideChance(t.markets[l.fid]!, l.side), label: `${f.title}: ${nameOf(f, l.side)}` };
  });
  if (q.pool) {
    t.markets[legs[0]!.fid]!.pool[legs[0]!.side] += req.stake;
  } else if (legs.length === 1) {
    const m = t.markets[legs[0]!.fid]!;
    m.stake[legs[0]!.side] += req.stake;
    m.pays[legs[0]!.side] += returnAt(req.stake, [legs[0]!.price!]);
  }
  const slip: Slip = { id: `s${t.next++}`, who: req.who, legs, stake: req.stake, at: now, status: "open", paid: 0 };
  t.slips.push(slip);
  const tal = (t.week.tally[req.who] ??= { staked: 0, returned: 0, slips: 0, won: 0 });
  tal.staked += req.stake; tal.slips += 1;
  return { ok: true, slip, quote: q };
}

/** A fixed-odds slip's state given the outcomes known: undefined while a leg is still to run. */
export function fixedResult(s: Slip, done: ToteState["done"]): { status: "won" | "lost" | "void"; paid: number } | undefined {
  const outs = s.legs.map((l) => done[l.fid]?.o);
  if (s.legs.some((l, i) => outs[i] !== undefined && outs[i] !== "void" && outs[i] !== l.side)) return { status: "lost", paid: 0 };
  if (outs.some((o) => o === undefined)) return undefined;
  if (outs.every((o) => o === "void")) return { status: "void", paid: s.stake };
  const prices = s.legs.map((l, i) => (outs[i] === "void" ? ([0, 1] as Frac) : l.price!));
  return { status: "won", paid: returnAt(s.stake, prices) };
}

/**
 * Record a fixture's outcome and settle every slip it finishes. Pays from escrow (stakes) and from the house (the
 * book's winnings), the rake to the house and the chest. Returns the slips settled. Safe to call twice.
 */
export function settle(t: ToteState, fid: string, o: Outcome, now: number, purse: Purse): { slips: Slip[]; chest: number; rake: number } {
  if (t.done[fid]) return { slips: [], chest: 0, rake: 0 };
  t.done[fid] = { o, shift: now };
  const out: Slip[] = [];
  const finish = (s: Slip, status: SlipStatus, paid: number) => {
    s.status = status; s.paid = paid; s.settled = now;
    if (paid > 0) purse.give(s.who, paid);
    const tal = (t.week.tally[s.who] ??= { staked: 0, returned: 0, slips: 0, won: 0 });
    tal.returned += paid;
    if (status === "won") tal.won += 1;
    out.push(s);
  };
  // The pool.
  const poolSlips = t.slips.filter((s) => s.status === "open" && s.legs.length === 1 && s.legs[0]!.fid === fid && s.legs[0]!.price === null);
  const ps = settlePool(poolSlips.map((s) => ({ key: s.id, side: s.legs[0]!.side, stake: s.stake })), o);
  const poolTotal = poolSlips.reduce((n, s) => n + s.stake, 0);
  t.bank.escrow -= poolTotal;
  t.bank.house += ps.rake - ps.chest;
  t.bank.chest += ps.chest;
  for (const s of poolSlips) {
    const paid = ps.pay[s.id] ?? 0;
    finish(s, ps.refunded ? "void" : paid > 0 ? "won" : "lost", paid);
  }
  // Fixed odds, singles and multiples that this outcome finishes.
  for (const s of t.slips) {
    if (s.status !== "open" || s.legs[0]!.price === null || !s.legs.some((l) => l.fid === fid)) continue;
    const r = fixedResult(s, t.done);
    if (!r) continue;
    t.bank.escrow -= s.stake;
    t.bank.house += s.stake - r.paid;
    finish(s, r.status, r.paid);
  }
  return { slips: out, chest: ps.chest, rake: ps.rake };
}

/** The Audit: every open slip is written off with the era's balances. */
export function clearAtAudit(t: ToteState, now: number): Slip[] {
  const open = t.slips.filter((s) => s.status === "open");
  for (const s of open) {
    s.status = "cleared"; s.settled = now;
    t.bank.escrow -= s.stake;
    t.bank.cleared += s.stake;
  }
  return open;
}

// ---------------------------------------------------------------- residents

const MACHINE_NAMES = [
  "KETTLE BLACK", "BAILIFF", "SLOW HANDCLAP", "WIDOW'S MITE", "DRAYMAN", "PIECEWORK", "OVERTIME", "SHORT WEIGHT", "TALLYMAN",
  "TIP RAT", "GAFFER'S BOY", "BACK SHIFT", "DOUBLE TIME", "RIVET", "COKE OVEN", "BLIND SIDE", "FLUE BRUSH", "TOP COAT", "HOD",
  "PIT PONY", "SCRAG END", "NIGHT BELL", "LOOSE CHANGE", "WET LEASE",
];
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** A resident's machine for the town ground: a stable name and kind. */
export function residentMachine(r: Resident, index: number, kinds: readonly string[]): { name: string; kind: string } {
  return { name: MACHINE_NAMES[index % MACHINE_NAMES.length]!, kind: kinds[hash(r.id) % kinds.length]! };
}
/** How good a resident is at picking: a fixed share of the truth they see through the noise. */
export const punterSkill = (id: string) => 0.15 + ((hash(`skill:${id}`) % 70) / 100);

/**
 * The residents' bets for one shift. Punters bet most shifts; keepers now and then back their own machine.
 * Each looks at the fights still taking money, forms a view (the truth blurred by their skill), and takes the early
 * price when they think it is value and the pool when it is not.
 */
export function punterBets(t: ToteState, fixtures: Fixture[], residents: Resident[], rnd: () => number, now: number, eraEnd: number, purse: Purse): Slip[] {
  const open = fixtures.filter((f) => isUpcoming(t, f, now, eraEnd) && t.markets[f.id]);
  if (!open.length) return [];
  const out: Slip[] = [];
  for (const r of residents) {
    if (r.isPlayer) continue;
    if (r.habit === "keeper") {
      const mine = open.find((f) => f.a.owner === r.id || f.b.owner === r.id);
      if (mine && rnd() < 0.5 && stakedOn(t, r.id, mine.id) === 0) {
        const side: Side = mine.a.owner === r.id ? "a" : "b";
        const res = place(t, fixtures, purse, { who: r.id, legs: [{ fid: mine.id, side, pool: !earlyOpen(mine, now) }], stake: 10 + Math.floor(rnd() * 21) }, now, eraEnd);
        if (res.slip) out.push(res.slip);
      }
      continue;
    }
    if (r.habit !== "punter") continue;
    const bets = rnd() < 0.75 ? 1 + Math.floor(rnd() * 2) : 0;
    for (let k = 0; k < bets; k++) {
      const f = open[Math.floor(rnd() * open.length)]!;
      const m = t.markets[f.id]!;
      const skill = punterSkill(r.id);
      const view = Math.max(0.02, Math.min(0.98, skill * m.pA + (1 - skill) * rnd()));
      const side: Side = view >= 0.5 ? "a" : "b";
      const pv = side === "a" ? view : 1 - view;
      const fr = earlyOpen(f, now) ? offer(m, side) : null;
      const usePool = !fr || pv * decimal(fr) < 1.02 || rnd() < 0.35;
      const room = RULES.fightLimit - stakedOn(t, r.id, f.id);
      const stake = Math.min(room, 5 + Math.floor(rnd() * 26));
      if (stake < 1) continue;
      const res = place(t, fixtures, purse, { who: r.id, legs: [{ fid: f.id, side, pool: usePool }], stake }, now, eraEnd);
      if (res.slip) out.push(res.slip);
    }
  }
  return out;
}

/** A machine's key in the form book: its owner and name (two crews may both call a machine TALLY MAN). */
export const formKey = (f: Fighter) => `${f.owner ?? "?"}|${f.name}`;
/** Push a result onto a machine's form line (five kept; the sixty machines seen most recently). */
export function addForm(t: ToteState, key: string, mark: "W" | "L" | "D"): void {
  const line = t.form[key] ?? [];
  delete t.form[key];
  t.form[key] = line;
  line.push(mark);
  if (line.length > 5) line.splice(0, line.length - 5);
  const keys = Object.keys(t.form);
  for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete t.form[k];
}
