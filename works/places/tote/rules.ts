/**
 * The Tote's rules: pricing, the pool's arithmetic, slips and their settlement, limits, the tape that seeds fights,
 * and the punters. DOM-free and deterministic, so the browser and scripts/works-tote-check.ts run the same code.
 *
 * MONEY   Whole credits. Every credit the Tote touches sits in one of the accounts in `ToteState.bank` or in a
 *         resident's own purse (the person's credits, or an understudy's purse in the core, `ctx.purse`), so the purses
 *         plus `sum(bank)` never change by the Tote's doing. The Tote keeps no purse for anyone: an understudy stakes from
 *         what it has earned and is paid into the same purse, and one who is short does not bet. A stake leaves the purse
 *         into escrow when the slip is struck and leaves escrow only at settlement: paid, lost to the house, or returned
 *         on a void. Nothing is ever written off. A fight not fought returns its stakes, at the Audit as at any other
 *         whistle.
 *
 * PRICES  The early price is a fraction on a bookmaker's ladder, made from what the public can know and nothing else:
 *         trial fights between each machine as it last fought in public (a Company unit as its plate says; a machine
 *         never seen as issued, moved by its certificate if it holds one above Class F). It is never made from the
 *         entries, which are sealed until the bell (see form.ts and model.ts). The book loads its chance by a margin
 *         and rounds DOWN to the ladder. The price shortens on a side as the book's liability there grows. The
 *         price shown is the price paid: a slip stores the fraction it was struck at.
 *
 * POOL    All pool stakes on a fight are pooled; 5% is raked (a third of the rake to the town chest), and the rest
 *         is paid to the winning side in proportion to stake, by largest remainder so it pays out to the credit.
 *         The rake is never more than the losing side's money, so a winning stake never returns less than itself.
 *         The Tote never takes the other side of the pool: if either side is empty, or the fight is void, every
 *         pool stake comes back in full.
 *
 * LIMITS  Betting is a reason to watch other crews. It is not a way to get rich or to be ruined. Set after the visit
 *         (visit.md) cut what the Company pays to a tenth: one account may stake 100 cr on one fight and 300 cr in a
 *         week (about a third of an ordinary week's pay), for the person and every understudy alike. No slip returns
 *         more than 300 cr, the week's limit: 100 cr goes on at up to 2/1, and a longer price takes less. The old ratio
 *         (20 times the fight's limit) never bound a single, since the book offers nothing longer than 10/1, and so
 *         did nothing against the red team's "Tote by reload". At 300 cr the red team's reloader, who keeps only the
 *         slips that came in, took 237 cr a week on seed 7 and 236 cr on seed 1961 (376 and 236 cr at the old 2,000 cr,
 *         two weeks each). One who also cuts its stake to what the cap lets a slip carry took about 650 cr a week on
 *         seed 7: the cap is a slip's and the week's limit is on stakes, so only a server closes it. The book stands
 *         to lose at most 3,000 cr on one side of one fight, 30 times the fight's
 *         limit as before: that is set by the town and not by the slip, since 24 residents at the limit on one side at
 *         evens owe 2,400 cr.
 *
 * OWN     A resident may back a machine of their own crew and may never bet against one. A slip on a machine of
 *         your own crew is a slip on the machine the public has seen: it is refused if the machine has been refitted
 *         since it last fought in public, and void, stake returned, if it is refitted before the bell.
 *
 * SEEDS   No fight's seed is fixed when it is posted. The Tote keeps a tape: a running hash that takes in the town's
 *         state at every whistle and every slip as it is struck. The Tote's own bouts carry no seed at all until
 *         their bell: at the whistle they are fought, the tape takes in the town as the other places left it at
 *         that same whistle, and the seed is drawn from that. Nobody can read it beforehand, because it does not
 *         exist until the whistle has been sounded. Fights other places fight before the Tote's turn (hearings, the
 *         Audit's claims) need their seed on the fixture when the whistle starts, so those are given a new seed each
 *         time the tape moves, until their entries are sealed: a hearing's when the yard's docket closes, three
 *         shifts before its bell, and any other place's fight a whistle before its bell. The whistle that seals the
 *         entries draws the seed for the last time, and from then nothing moves it: the early price and the pool on
 *         that fight shut at the same whistle. A resident who reads the save can work the seed out, and can do nothing
 *         to the fight with it (the red team's "hearing turned by a slip": a 1 cr slip elsewhere used to move it). A
 *         fight already fought keeps its seed for the replay.
 *
 * SINGLES Until there is a server the Tote takes singles only. A client that holds its own save cannot keep a result
 *         from someone who copies the save, and a reloaded treble paid several times its stake (the red team's "Tote
 *         by reload"). A reloaded single pays about its stake again, which the week's limit holds.
 */
import type { Fixture, Resident } from "../../core/types";
import type { Fighter } from "../../engine/api";

export type Side = "a" | "b";
/** A fractional price [numerator, denominator]: [10, 11] is 10/11. */
export type Frac = [number, number];
/** How a fixture went for betting: a side won, or it was drawn or never fought (both: stakes back). */
export type Outcome = Side | "void";

export const RULES = {
  /**
   * The book's margin on its public chance. The chance comes from 24 trial fights, and a punter gains on the side the
   * trials sold short more than he loses on the other, so the book needs more than the bare margin it wants to keep.
   */
  margin: 0.06,
  /** No early price on a side the book makes less likely than this (or more likely than 1 - this). */
  offerFloor: 0.08,
  /** The most one account may stake on one fight, across all its slips (multiples count against every leg). */
  fightLimit: 100,
  /** The most one account may stake in a week, across every slip. Stakes returned on a void do not count. */
  weekLimit: 300,
  /** The most any slip at a fixed price may return: the week's limit (see LIMITS above). */
  maxReturn: 300,
  /** The most the book stands to lose on one side of one fight at fixed odds: thirty times the fight's limit, as before. */
  liabilityCap: 3000,
  /** At the liability cap a side's odds are cut by this share. */
  shade: 0.5,
  /** The pool's rake, in percent, and the share of the rake that goes to the town chest (1 / chestDiv). */
  rakePct: 5,
  chestDiv: 3,
  /** Selections on one slip. Doubles and trebles are off the slip until there is a server (see SINGLES above). */
  maxLegs: 1,
  /** The early price closes this many shifts before the fight; the pool takes money until the bell or the seal. */
  earlyCloses: 1,
  /** A hearing's entries are sealed when the yard's docket closes, this many shifts before its bell (the yard's CLOSE). */
  hearingSeal: 3,
  /** Any other place's fight that is fought before the Tote's turn is sealed this many shifts before its bell. */
  seal: 2,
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
/** The ladder price nearest a chance, with no margin: for showing what a fair price would have been. */
export function fairFrac(p: number): Frac {
  const dec = 1 / Math.max(0.02, Math.min(0.98, p));
  let best = LADDER[0]!;
  for (const f of LADDER) if (Math.abs(decimal(f) - dec) < Math.abs(decimal(best) - dec)) best = f;
  return best;
}
/** What a stake returns (stake included) at a set of fractional prices multiplied together. Rounded down. */
export function returnAt(stake: number, prices: Frac[]): number {
  let num = stake, den = 1;
  for (const [n, d] of prices) { num *= n + d; den *= d; }
  return Math.floor(num / den);
}
export const logit = (p: number) => Math.log(p / (1 - p));
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
export const clampP = (p: number, lo = 0.03) => Math.max(lo, Math.min(1 - lo, Number.isFinite(p) ? p : 0.5));

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------------------------------------------------------------- state

export interface Market {
  fid: string;
  /** The book's chance that `a` wins, from public facts only. Kept up with them until the fight; never the entries. */
  pA: number;
  /** What the price is made from, in words, for the board. */
  basis: string;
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
  /** "TIN OPENER (Hearing, Line 9)" for the slip's line. */
  label: string;
  /** The shift the fight is fought at. */
  at: number;
  /** On a machine of the backer's own crew: the machine's mark when the slip was struck. */
  mark?: string;
  /** 1 when the machine was refitted before the bell: this leg is void. */
  x?: 1;
}
export type SlipStatus = "open" | "won" | "lost" | "void";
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
  /** One line on why it won, lost or came back, in terms of the fight. */
  why?: string;
  /** The resident has read the result and filed the slip under Paid. */
  read?: boolean;
}
/** staked: every stake struck. back: stakes returned on a void. returned: what won slips paid. */
export interface Tally { staked: number; returned: number; back: number; slips: number; won: number }
export const newTally = (): Tally => ({ staked: 0, returned: 0, back: 0, slips: 0, won: 0 });
/** Up or down: what came back, less what went on and stayed on. */
export const net = (x: Tally) => x.returned + x.back - x.staked;
/** What counts against the weekly limit. */
export const atRisk = (x: Tally | undefined) => (x ? x.staked - x.back : 0);

/** How a fight ended, for the form book. */
export type How = "ko" | "pit" | "judges" | "draw";
/** One line of a machine's form. s: shift, r: result, h: how it ended, t: seconds, o: the other machine, e: the book's chance for this one at the close. */
export interface FormRow { s: number; r: "W" | "L" | "D"; h: How; t: number; o: string; e: number }
/** What the public knows of a machine from the fights the Tote has recorded. */
export interface MachineForm {
  name: string;
  owner: string;
  kind: string;
  grade?: string;
  /** Last five, oldest first. */
  rows: FormRow[];
  /** All recorded fights: number, won, lost, and what the book expected it to win. */
  n: number; w: number; l: number;
  exp: number;
  /** Sum of e(1 - e) over recorded fights: how much the record can say. */
  vr: number;
  /** On this floor: times it went into the pit, times it put the other in, times caught by the vents, a shock plate, the launch pad. */
  pit: number; put: number; vents: number; shock: number; pad: number;
  /** Highest Company class beaten in a recorded fight, as an index into the classes (-1 none). */
  cert: number;
  /** The machine as it last fought in public: its mark, and the entry itself, which is open once the bell has gone. */
  mark: string;
  seen?: Fighter;
  /** Shift of the last recorded fight (for pruning). */
  last: number;
}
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
  how: How | "void";
  seconds: number;
  /** One line on what happened. */
  line: string;
  /** The book's public chance for `a` at the close, and the early prices then. */
  pubA: number;
  closeA: Frac | null;
  closeB: Frac | null;
  /** The chance for `a` on the entries as fought, from trial fights. Worked out after the fight, when asked for. */
  trueA?: number;
  poolA: number;
  poolB: number;
  /** Who was on what: [resident id, stake, 1 for the pool] by side, largest first. */
  on: Record<Side, [string, number, number][]>;
}
export interface ToteState {
  /** Shape of this slice. A slice of another shape is thrown away. */
  v: number;
  markets: Record<string, Market>;
  slips: Slip[];
  /** Outcomes of fixtures the Tote has settled, kept a fortnight for multiples. */
  done: Record<string, { o: Outcome; shift: number }>;
  /** Fixtures to leave off the board (left over from a closed era). */
  skip: string[];
  next: number;
  /**
   * Where the Tote's credits are. escrow: open stakes; house: the book's and the rake's takings (may be negative);
   * chest: rake passed to the town chest. The residents' credits are in their own purses, never here.
   */
  bank: { escrow: number; house: number; chest: number };
  /** Saturday's open challenge on each card: open until a resident enters a machine by their own press. */
  challenges?: Challenge[];
  /** Fights the person's standing bet has already gone on, or tried to (so it goes on once a fight). */
  standing?: string[];
  week: { n: number; tally: Record<string, Tally> };
  lastWeek: { n: number; tally: Record<string, Tally> } | null;
  era: { n: number; tally: Record<string, Tally> };
  /** The form book, keyed by formKey. */
  form: Record<string, MachineForm>;
  results: ResultRec[];
  best: { era: number; amount: number; who: string; what: string } | null;
  /** Days ("era:day") whose exhibition card is posted. */
  cards: string[];
  /** The running hash that seeds fights not yet fought. */
  tape: number;
  /** The neighbour whose slips the resident follows. */
  follow: string | null;
  demo?: boolean;
}
/**
 * The open challenge: the last bout of Saturday's card. The Company sends a unit down to the town ground against the
 * first machine a resident enters, by the owner's own press (an understudy's when it looks in). Until then there is no
 * fight on the board and nobody's machine is on the card. `fid` is the fixture the entry posts.
 */
export interface Challenge { fid: string; shift: number; who: string | null }
export const SHAPE = 3;

export function newTote(): ToteState {
  return {
    v: SHAPE, markets: {}, slips: [], done: {}, skip: [], next: 1,
    bank: { escrow: 0, house: 0, chest: 0 },
    week: { n: 1, tally: {} }, lastWeek: null, era: { n: 1, tally: {} }, form: {}, results: [], best: null, cards: [],
    tape: 0x70_7e_19_61, follow: null, challenges: [], standing: [],
  };
}

// ---------------------------------------------------------------- the tape

/** Take something into the tape. */
export function advance(t: ToteState, what: string): void {
  t.tape = hash(`${t.tape}|${what}`);
}
/** The seed a fight would be fought on if the tape did not move again. */
export const seedOf = (t: ToteState, fid: string) => hash(`${t.tape}|seed|${fid}`) % 1_000_000;
/** The Tote's own bouts, whose seed is drawn at their bell and not before. */
export const drawnAtBell = (f: Fixture) => f.by === "tote";
/** Shifts before its bell at which a fight's entries are sealed: a hearing's when the yard's docket closes, another place's a whistle before. The Tote's own bouts: none. */
export const sealOf = (f: Fixture) => (drawnAtBell(f) ? 0 : f.by === "lines" ? RULES.hearingSeal : RULES.seal);
/** The entries are sealed and the seed will not move again. The Tote takes no money on a sealed fight. */
export const isSealed = (f: Fixture, now: number) => sealOf(f) > 0 && f.shift - now < sealOf(f);
/**
 * Give every fight not yet fought a new seed from the tape. A fight with a result is never touched, and the Tote's own
 * bouts are left unseeded (0) until the whistle that fights them. A sealed fight keeps its seed, except at the whistle
 * that seals it (`atWhistle`), when it takes its last: from then neither a slip nor a whistle moves it.
 */
export function stamp(t: ToteState, fixtures: Fixture[], now: number, atWhistle = false): void {
  for (const f of fixtures) {
    if (f.result || f.shift <= now) continue;
    if (drawnAtBell(f)) { f.seed = 0; continue; }
    if (f.shift - now >= sealOf(f) - (atWhistle ? 1 : 0)) f.seed = seedOf(t, f.id);
  }
}

// ---------------------------------------------------------------- pricing

export function openMarket(fid: string, pA: number, basis = ""): Market {
  return { fid, pA, basis, stake: { a: 0, b: 0 }, pays: { a: 0, b: 0 }, pool: { a: 0, b: 0 } };
}
export const sideChance = (m: Market, side: Side) => (side === "a" ? m.pA : 1 - m.pA);
/** What the book loses on fixed odds if `side` wins (negative when it wins). */
export const liability = (m: Market, side: Side) => m.pays[side] - (m.stake.a + m.stake.b);

/** The early price on a side now, or null when the book does not offer it (too near a certainty either way). */
export function offer(m: Market, side: Side): Frac | null {
  const p = sideChance(m, side);
  if (!(p >= RULES.offerFloor && p <= 1 - RULES.offerFloor)) return null;
  let dec = 1 / (p * (1 + RULES.margin));
  const owed = liability(m, side);
  if (owed > 0) dec = 1 + (dec - 1) / (1 + (RULES.shade * Math.min(owed, RULES.liabilityCap)) / RULES.liabilityCap);
  return ladderFloor(dec);
}
/** The largest fixed-odds stake the book will take on a side at its current price. */
export function bookRoom(m: Market, side: Side): number {
  const f = offer(m, side);
  if (!f) return 0;
  const profitPer = decimal(f) - 1;
  const byLiability = Math.floor((RULES.liabilityCap - Math.max(0, liability(m, side))) / profitPer);
  return Math.max(0, Math.min(byLiability, mostAt([f])));
}
/** The largest stake whose return at these prices stays within the most a slip may return. */
export function mostAt(prices: Frac[]): number {
  let num = 1, den = 1;
  for (const [n, d] of prices) { num *= n + d; den *= d; }
  let s = Math.floor((RULES.maxReturn * den) / num);
  while (s > 0 && returnAt(s, prices) > RULES.maxReturn) s--;
  return s;
}

/** Pool arithmetic: the rake on a total (never more than the losing side put in), and the chest's share of it. */
export function rakeOf(total: number, losers = total): { rake: number; chest: number } {
  const rake = Math.min(Math.floor((total * RULES.rakePct) / 100), Math.max(0, losers));
  return { rake, chest: Math.floor(rake / RULES.chestDiv) };
}
/** What a further `stake` on `side` would return if the pool closed now (indicative), or 0 when the other side is empty. */
export function poolReturn(m: Market, side: Side, stake: number): number {
  const mine = m.pool[side] + stake, other = m.pool[side === "a" ? "b" : "a"];
  if (mine <= 0 || other <= 0) return 0;
  const total = mine + other;
  return Math.floor((stake * (total - rakeOf(total, other).rake)) / mine);
}
/** The pool's indicative chance for a side (its share of the money after the rake), for a fractional price. */
export function poolImplied(m: Market, side: Side): number | null {
  const total = m.pool.a + m.pool.b;
  if (m.pool.a <= 0 || m.pool.b <= 0) return null;
  return Math.min(1, m.pool[side] / (total - rakeOf(total, m.pool[side === "a" ? "b" : "a"]).rake));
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
  const W = on(o);
  const { rake, chest } = rakeOf(total, total - W);
  const left0 = total - rake;
  const rows = stakes.map((x, i) => {
    if (x.side !== o) return { key: x.key, base: 0, rem: -1, i };
    const q = x.stake * left0;
    return { key: x.key, base: Math.floor(q / W), rem: q % W, i };
  });
  let left = left0 - rows.reduce((s, r) => s + r.base, 0);
  const order = rows.filter((r) => r.rem >= 0).sort((p, q) => q.rem - p.rem || p.i - q.i);
  for (const r of order) { if (left <= 0) break; r.base += 1; left -= 1; }
  for (const r of rows) pay[r.key] = r.base;
  return { pay, rake, chest, refunded: false };
}

// ---------------------------------------------------------------- slips

/** Credits in and out of a resident's own purse (through ctx). `held` is what is in it, when the world can say. */
export interface Purse { take(who: string, n: number): boolean; give(who: string, n: number): void; held?(who: string): number }
/** What the rules need from the world. model.ts builds one from ctx; the check builds its own. */
export interface Desk {
  fixtures: Fixture[];
  now: number;
  eraEnd: number;
  purse: Purse;
  /** The crew a resident belongs to ("you" for the player's own id). Undefined for the Company and strangers. */
  crewOf(who: string): string | undefined;
  /** A careful reader's chance that `a` wins, from the form book. Only the simulated residents use it. */
  read?(f: Fixture): number;
  /**
   * How far `of` leans toward backing `toward`'s machine: the core's lean on an even chance (0.5 for a stranger of even
   * manner, more for a friend, less after a slight), or null when `toward` is nobody in town (the Company, a gang).
   */
  lean?(of: string, toward: string): number | null;
}

export interface SlipRequest { who: string; legs: { fid: string; side: Side; pool?: boolean }[]; stake: number }

export function isUpcoming(t: ToteState, f: Fixture, now: number, eraEnd: number): boolean {
  return !f.result && f.shift > now && f.shift < eraEnd && !t.skip.includes(f.id) && !t.done[f.id];
}
/** The early price is open until a whistle before the fight, and on a hearing until its entries are sealed. */
export const earlyOpen = (f: Fixture, now: number) => f.shift - now > Math.max(RULES.earlyCloses, sealOf(f) - 1);
/** The pool takes money until the bell, or until the entries are sealed on a fight another place fights. */
export const poolOpen = (f: Fixture, now: number) => f.shift > now && !isSealed(f, now);
/** A fight is closed when its early price has shut: from then the board says who is on what. */
export const isClosed = (f: Fixture, now: number) => !earlyOpen(f, now);
/** Credits `who` already has on a fight across open slips. */
export function stakedOn(t: ToteState, who: string, fid: string): number {
  return t.slips.filter((s) => s.who === who && s.status === "open" && s.legs.some((l) => l.fid === fid)).reduce((n, s) => n + s.stake, 0);
}
export const nameOf = (f: Fixture, side: Side) => (side === "a" ? f.a.name : f.b.name);
export const legName = (l: Leg) => l.label.replace(/ \(.*$/, "");
export const legTitle = (l: Leg) => l.label.replace(/^.*? \(/, "").replace(/\)$/, "");

/** A machine's key in the form book: its owner and name (two crews may both call a machine TALLY MAN). A Company unit is known by its name, kind and class. */
export const formKey = (f: Fighter) => (f.owner && f.owner !== "company" ? `${f.owner}|${f.name}` : `company|${f.name}|${f.kind}|${f.grade ?? ""}`);
/** Everything about an entry that a refit can change. Two entries with the same mark are the same machine. */
export const markOf = (f: Fighter) => String(hash(`${f.name}|${f.kind}|${f.points}|${f.brain}|${f.grade ?? ""}|${f.build === undefined || f.build === null ? "" : JSON.stringify(f.build)}`));
/** A machine that has never fought in public is known as issued: the stock pattern of its kind. */
export const issuedMark = (f: Fighter) => markOf({ ...f, points: 60, brain: "tree", build: undefined });

/** Whether a machine belongs to `who` or to one of their crew. */
export function ofCrew(d: Desk, who: string, f: Fighter): boolean {
  if (!f.owner || f.owner === "company") return false;
  if (f.owner === who) return true;
  const mine = d.crewOf(who);
  return !!mine && d.crewOf(f.owner) === mine;
}
/** A resident may back a machine of their own crew and never bet against one. Returns the side `who` may not take: "both" when the crew has a machine on each side. */
export function barredSide(d: Desk, f: Fixture, who: string): Side | "both" | null {
  const a = ofCrew(d, who, f.a), b = ofCrew(d, who, f.b);
  if (a && b) return "both";
  return a ? "b" : b ? "a" : null;
}
/** A machine of your own crew that has been refitted since the public last saw it fight. The Tote takes no stake on it from its crew until it has fought as it stands. */
export function refitted(t: ToteState, f: Fighter): boolean {
  const known = t.form[formKey(f)]?.mark ?? issuedMark(f);
  return markOf(f) !== known;
}

export interface Quote {
  ok: boolean;
  why?: string;
  /** Prices each fixed leg would be struck at now. */
  prices: (Frac | null)[];
  /** Possible return (fixed odds: exact; pool: indicative at the current pool). */
  returns: number;
  pool: boolean;
}

/** Check a slip and price it, without changing anything. */
export function quote(t: ToteState, d: Desk, req: SlipRequest): Quote {
  const bad = (why: string): Quote => ({ ok: false, why, prices: [], returns: 0, pool: false });
  const stake = req.stake;
  if (!req.legs.length) return bad("No selection on the betting slip.");
  if (!Number.isInteger(stake) || stake < 1) return bad("Stake must be a whole number of credits.");
  if (req.legs.length > RULES.maxLegs) return bad(RULES.maxLegs === 1 ? "The Tote takes singles only: no doubles and no trebles." : `A bet carries at most ${RULES.maxLegs} selections.`);
  if (new Set(req.legs.map((l) => l.fid)).size !== req.legs.length) return bad("One selection a fight on a multiple.");
  const pool = req.legs.some((l) => l.pool);
  if (pool && req.legs.length > 1) return bad("The pool takes singles only.");
  const week = atRisk(t.week.tally[req.who]);
  if (week + stake > RULES.weekLimit) return bad(`Limit ${RULES.weekLimit} cr a week. ${week} cr is staked this week, so ${Math.max(0, RULES.weekLimit - week)} cr is the most this bet may carry.`);
  const prices: (Frac | null)[] = [];
  for (const leg of req.legs) {
    const f = d.fixtures.find((x) => x.id === leg.fid);
    const m = t.markets[leg.fid];
    if (!f || !m || !isUpcoming(t, f, d.now, d.eraEnd)) return bad("That fight is no longer taking money.");
    if (!poolOpen(f, d.now)) return bad(`The entries for ${f.title} are sealed. The Tote takes no more money on it.`);
    const barred = barredSide(d, f, req.who);
    if (barred === "both") return bad("Both machines are your crew's. No bet.");
    if (barred === leg.side) return bad("You may back a machine of your own crew. You may not bet against one.");
    const backed = leg.side === "a" ? f.a : f.b;
    if (ofCrew(d, req.who, backed) && refitted(t, backed)) return bad(`${backed.name} has been refitted since it last fought in public. The Tote takes its own crew's stake on it once it has fought as it stands.`);
    const on = stakedOn(t, req.who, leg.fid);
    if (on + stake > RULES.fightLimit) return bad(`Limit ${RULES.fightLimit} cr a fight. ${on} cr is on ${f.title} already.`);
    if (leg.pool) { prices.push(null); continue; }
    if (!earlyOpen(f, d.now)) return bad(`The early price on ${f.title} has closed. The pool is open until the bell.`);
    const fr = offer(m, leg.side);
    if (!fr) return bad(`No early price on ${nameOf(f, leg.side)}.`);
    if (req.legs.length === 1 && stake > bookRoom(m, leg.side)) return bad(`The book takes at most ${bookRoom(m, leg.side)} cr more on ${nameOf(f, leg.side)} at ${fracText(fr)}.`);
    prices.push(fr);
  }
  let returns: number;
  if (pool) {
    returns = poolReturn(t.markets[req.legs[0]!.fid]!, req.legs[0]!.side, stake);
  } else {
    returns = returnAt(stake, prices as Frac[]);
    if (returns > RULES.maxReturn) return bad(`No bet returns more than ${RULES.maxReturn} cr. At these prices ${mostAt(prices as Frac[])} cr is the most it may carry.`);
  }
  return { ok: true, prices, returns, pool };
}

const tallyOf = (book: { tally: Record<string, Tally> }, who: string) => (book.tally[who] ??= newTally());

/** Place a slip: price it, take the stake into escrow, record it, and take it into the tape. */
export function place(t: ToteState, d: Desk, req: SlipRequest): { ok: boolean; why?: string; slip?: Slip; quote?: Quote } {
  const q = quote(t, d, req);
  if (!q.ok) return { ok: false, why: q.why };
  if (!d.purse.take(req.who, req.stake)) return { ok: false, why: "Not enough credits." };
  t.bank.escrow += req.stake;
  const legs: Leg[] = req.legs.map((l, i) => {
    const f = d.fixtures.find((x) => x.id === l.fid)!;
    const backed = l.side === "a" ? f.a : f.b;
    const leg: Leg = { fid: l.fid, side: l.side, price: q.prices[i] ?? null, label: `${nameOf(f, l.side)} (${f.title})`, at: f.shift };
    if (ofCrew(d, req.who, backed)) leg.mark = markOf(backed);
    return leg;
  });
  if (q.pool) {
    t.markets[legs[0]!.fid]!.pool[legs[0]!.side] += req.stake;
  } else if (legs.length === 1) {
    const m = t.markets[legs[0]!.fid]!;
    m.stake[legs[0]!.side] += req.stake;
    m.pays[legs[0]!.side] += returnAt(req.stake, [legs[0]!.price!]);
  }
  const slip: Slip = { id: `s${t.next++}`, who: req.who, legs, stake: req.stake, at: d.now, status: "open", paid: 0 };
  t.slips.push(slip);
  for (const book of [t.week, t.era]) { const x = tallyOf(book, req.who); x.staked += req.stake; x.slips += 1; }
  advance(t, `${slip.id}:${req.who}:${req.stake}:${legs.map((l) => `${l.fid}${l.side}${l.price ? l.price.join("/") : "p"}`).join(",")}`);
  return { ok: true, slip, quote: q };
}

/** A fixed-odds slip's state given the outcomes known: undefined while a leg is still to run. */
export function fixedResult(s: Slip, done: ToteState["done"]): { status: "won" | "lost" | "void"; paid: number } | undefined {
  const outs = s.legs.map((l) => (l.x ? "void" : done[l.fid]?.o));
  if (s.legs.some((l, i) => outs[i] !== undefined && outs[i] !== "void" && outs[i] !== l.side)) return { status: "lost", paid: 0 };
  if (outs.some((o) => o === undefined)) return undefined;
  if (outs.every((o) => o === "void")) return { status: "void", paid: s.stake };
  const prices = s.legs.map((l, i) => (outs[i] === "void" ? ([0, 1] as Frac) : l.price!));
  return { status: "won", paid: returnAt(s.stake, prices) };
}

/** What the fight came to, for settlement. */
export interface Verdict {
  o: Outcome;
  /** One sentence on what happened, in terms of the fight: "LANTERN JAW put TIN OPENER in the pit at 0:31." */
  line: string;
  /** Each side's machine as it fought. */
  marks?: Record<Side, string>;
}

/**
 * Record a fixture's outcome and settle every slip it finishes. Pays from escrow (stakes) and from the house (the
 * book's winnings), the rake to the house and the chest. Returns the slips settled. Safe to call twice.
 */
export function settle(t: ToteState, d: Desk, fid: string, v: Verdict): { slips: Slip[]; chest: number; rake: number } {
  if (t.done[fid]) return { slips: [], chest: 0, rake: 0 };
  t.done[fid] = { o: v.o, shift: d.now };
  const out: Slip[] = [];
  const finish = (s: Slip, status: SlipStatus, paid: number, why: string) => {
    s.status = status; s.paid = paid; s.settled = d.now; s.why = why;
    if (paid > 0) d.purse.give(s.who, paid);
    for (const book of [t.week, t.era]) {
      const x = tallyOf(book, s.who);
      if (status === "void") x.back += paid; else x.returned += paid;
      if (status === "won") x.won += 1;
    }
    out.push(s);
  };
  // A machine refitted after its own crew backed it: that leg is no bet.
  const here = (s: Slip) => s.legs.find((l) => l.fid === fid);
  for (const s of t.slips) {
    const l = s.status === "open" ? here(s) : undefined;
    if (l?.mark && v.marks && v.marks[l.side] !== l.mark) l.x = 1;
  }
  const refit = (l: Leg) => `${legName(l)} was refitted after the bet was struck. No bet: the stake is returned.`;
  // The pool.
  const poolSlips = t.slips.filter((s) => s.status === "open" && s.legs.length === 1 && s.legs[0]!.fid === fid && s.legs[0]!.price === null);
  const live = poolSlips.filter((s) => !s.legs[0]!.x);
  const ps = settlePool(live.map((s) => ({ key: s.id, side: s.legs[0]!.side, stake: s.stake })), v.o);
  t.bank.escrow -= poolSlips.reduce((n, s) => n + s.stake, 0);
  t.bank.house += ps.rake - ps.chest;
  t.bank.chest += ps.chest;
  for (const s of poolSlips) {
    const l = s.legs[0]!;
    if (l.x) { finish(s, "void", s.stake, refit(l)); continue; }
    const paid = ps.pay[s.id] ?? 0;
    if (ps.refunded) finish(s, "void", paid, v.o === "void" ? `${v.line} The stake is returned.` : "Nobody backed the other side of the pool. The stake is returned.");
    else finish(s, paid > 0 ? "won" : "lost", paid, `${paid > 0 ? "Came in." : "Lost."} ${v.line}`);
  }
  // Fixed odds, singles and multiples that this outcome finishes.
  for (const s of t.slips) {
    const l = here(s);
    if (s.status !== "open" || !l || s.legs[0]!.price === null) continue;
    const r = fixedResult(s, t.done);
    if (!r) continue;
    t.bank.escrow -= s.stake;
    t.bank.house += s.stake - r.paid;
    const multi = s.legs.length > 1;
    let why: string;
    if (r.status === "void") why = l.x ? refit(l) : multi ? "Every fight on it was void. The stake is returned." : `${v.line} The stake is returned.`;
    else if (r.status === "lost") why = multi ? `Lost on ${legName(l)}. ${v.line}` : `Lost. ${v.line}`;
    else why = multi ? `All ${s.legs.length} came in. ${v.line}` : `Came in. ${v.line}`;
    finish(s, r.status, r.paid, why);
  }
  return { slips: out, chest: ps.chest, rake: ps.rake };
}

/** The gates shut: a slip still open is on a fight that was never fought. Its stake goes back. Nothing is written off. */
export function voidOpen(t: ToteState, d: Desk, why: string): Slip[] {
  const open = t.slips.filter((s) => s.status === "open");
  for (const s of open) {
    s.status = "void"; s.paid = s.stake; s.settled = d.now; s.why = why;
    t.bank.escrow -= s.stake;
    d.purse.give(s.who, s.stake);
    for (const book of [t.week, t.era]) tallyOf(book, s.who).back += s.stake;
  }
  return open;
}

// ---------------------------------------------------------------- residents

const MACHINE_NAMES = [
  "KETTLE BLACK", "BAILIFF", "SLOW HANDCLAP", "WIDOW'S MITE", "DRAYMAN", "PIECEWORK", "OVERTIME", "SHORT WEIGHT", "TALLYMAN",
  "TIP RAT", "GAFFER'S BOY", "BACK SHIFT", "DOUBLE TIME", "RIVET", "COKE OVEN", "BLIND SIDE", "FLUE BRUSH", "TOP COAT", "HOD",
  "PIT PONY", "SCRAG END", "NIGHT BELL", "LOOSE CHANGE", "WET LEASE",
];
/** Points a resident's town ground machine is built to. Not every machine in town spends its 60: the catalogue cannot tell, and the form book can. */
const BUILT_TO = [60, 60, 60, 57, 57, 54, 54, 51];
/** A resident's machine for the town ground: a stable name and kind, and how well it is built (which is sealed). */
export function residentMachine(r: Resident, index: number, kinds: readonly string[]): { name: string; kind: string; points: number } {
  return { name: MACHINE_NAMES[index % MACHINE_NAMES.length]!, kind: kinds[hash(r.id) % kinds.length]!, points: BUILT_TO[hash(`built:${r.id}`) % BUILT_TO.length]! };
}
/** How well a resident reads form: the share of a careful reading they take in. The rest is fancy. */
export const punterSkill = (id: string) => 0.2 + ((hash(`skill:${id}`) % 70) / 100);

/**
 * How the understudies bet when they look in. A punter puts on two to six slips most visits, a keeper backs
 * their own machine when it is on the card, anyone else has the odd small slip. Set so that a town of 24, where an
 * understudy looks in at about one whistle in four, strikes about the slips it struck when everyone bet every whistle.
 */
export const PUNTER = {
  keen: 0.9, keenMin: 2, keenMore: 4, other: 0.55, keeper: 0.8,
  /** Stakes, under the limits of 100 cr a fight and 300 cr a week: a keeper 20 to 60 cr, a punter 10 to 50, anyone else 5 to 25. */
  keeperStake: 20, keenStake: 10, otherStake: 5, step: 5,
  /** Nobody stakes the last of their purse: an understudy keeps this much back for fees and the gate. */
  keepBack: 40,
  /**
   * The chance, at a whistle it looks in, that an understudy enters its machine in an open challenge still open: a
   * keeper now and then, anyone else seldom. Low enough that a person who looks in once a day usually finds it open.
   */
  enter: { keeper: 0.03, punter: 0.01, other: 0.004 } as Record<string, number>,
};
/** What an understudy may stake from its own purse now. */
const spare = (d: Desk, who: string) => (d.purse.held ? Math.max(0, d.purse.held(who) - PUNTER.keepBack) : Infinity);

/**
 * How a punter leans between the two sides on regard alone, as the chance of backing side a: with a resident's machine
 * on each side, the lean toward one owner against the lean toward the other; with one, the lean toward that owner (for
 * its side) or against them; null where neither side is a resident's.
 */
export function regardShare(d: Desk, who: string, f: Fixture): number | null {
  if (!d.lean) return null;
  const la = f.a.owner ? d.lean(who, f.a.owner) : null, lb = f.b.owner ? d.lean(who, f.b.owner) : null;
  if (la === null && lb === null) return null;
  if (la !== null && lb !== null) return la + lb > 0 ? la / (la + lb) : 0.5;
  return la !== null ? la : 1 - lb!;
}

/**
 * The residents' bets for one shift, by name. The caller passes only the understudies who look in at this whistle, and
 * each bets as a person would: through `place`, so every limit a person meets (a fight, a week, a slip's return, never
 * against their own crew) holds for them too. Each forms a view from the form book and their own fancy, takes the
 * early price when it looks like value and the pool when it does not.
 */
export function punterBets(t: ToteState, d: Desk, residents: Resident[], rnd: () => number): Slip[] {
  const open = d.fixtures.filter((f) => isUpcoming(t, f, d.now, d.eraEnd) && poolOpen(f, d.now) && t.markets[f.id]);
  if (!open.length) return [];
  const out: Slip[] = [];
  const tryPlace = (req: SlipRequest) => { const res = place(t, d, req); if (res.slip) out.push(res.slip); return !!res.slip; };
  for (const r of residents) {
    if (r.isPlayer) continue;
    if (r.habit === "keeper") {
      const mine = open.find((f) => (f.a.owner === r.id || f.b.owner === r.id) && barredSide(d, f, r.id) !== "both");
      if (mine && rnd() < PUNTER.keeper && stakedOn(t, r.id, mine.id) === 0) {
        const side: Side = mine.a.owner === r.id ? "a" : "b";
        const stake = Math.min(spare(d, r.id), PUNTER.keeperStake + PUNTER.step * Math.floor(rnd() * 9));
        if (stake < PUNTER.step) continue;
        if (!(earlyOpen(mine, d.now) && tryPlace({ who: r.id, legs: [{ fid: mine.id, side }], stake }))) tryPlace({ who: r.id, legs: [{ fid: mine.id, side, pool: true }], stake });
      }
      continue;
    }
    const keen = r.habit === "punter";
    const bets = keen ? (rnd() < PUNTER.keen ? PUNTER.keenMin + Math.floor(rnd() * (PUNTER.keenMore + 1)) : 0) : rnd() < PUNTER.other ? 1 : 0;
    for (let k = 0; k < bets; k++) {
      const f = open[Math.floor(rnd() * open.length)]!;
      const m = t.markets[f.id]!;
      const barred = barredSide(d, f, r.id);
      if (barred === "both") continue;
      const skill = keen ? punterSkill(r.id) : 0.2;
      const book = logit(clampP(m.pA)), reading = logit(clampP(d.read ? d.read(f) : m.pA));
      const fancy = (rnd() + rnd() + rnd() - 1.5) * 1.3 * (1 - skill);
      const view = clampP(sigmoid(book + skill * (reading - book) + fancy));
      // Where a resident's machine is on the card, the punter leans to the side whose owner it stands better with: a
      // close fight goes to the friend, and a slight tips it the other way. A clear favourite on the form still tells.
      const share = regardShare(d, r.id, f);
      let side: Side = logit(view) + (share === null ? 0 : logit(clampP(share))) >= 0 ? "a" : "b";
      if (barred === side) side = side === "a" ? "b" : "a";
      const pv = side === "a" ? view : 1 - view;
      const fr = earlyOpen(f, d.now) ? offer(m, side) : null;
      const usePool = !fr || pv * decimal(fr) < 1.03 || rnd() < 0.3;
      const room = RULES.fightLimit - stakedOn(t, r.id, f.id);
      let stake = Math.min(room, spare(d, r.id), keen ? PUNTER.keenStake + PUNTER.step * Math.floor(rnd() * 9) : PUNTER.otherStake + PUNTER.step * Math.floor(rnd() * 5));
      // A slip at a long price takes no more than the most a slip may return.
      if (!usePool && fr) stake = Math.min(stake, mostAt([fr]));
      if (stake < 1) continue;
      tryPlace({ who: r.id, legs: [{ fid: f.id, side, pool: usePool }], stake });
    }
  }
  return out;
}
