/**
 * Trade on the working floors: production, docks and bins, the schedule of rates, runs, wants, the gate market,
 * the run book and its Same run, and the favours ledger. DOM-free; runs under Node.
 *
 * Numbers carried over from the paper model (scripts/works-models/trade_model.py): 40 crates a shift fed, 20 unfed,
 * 20 crates of feed a shift, docks and bins hold three shifts, a hold of 20, a premium of 15 over a rate of 30.
 */
import { EV, MOD } from "../../core/keys";
import { GOODS, GOOD_LABEL, SHIFTS_PER_WEEK, WEEKS_PER_ERA, type Ctx, type DocketLine, type Good, type WorksLine, type WorldState } from "../../core/types";

export const HOLD = 20;
export const OUT_FED = 40;
export const OUT_UNFED = 20;
export const FEED = 20;
export const DOCK_CAP = 3 * OUT_FED;
export const BIN_CAP = 3 * FEED;
export const STORE_PER_MEMBER = 40;
export const STEP = 3;
export const RATE_MIN = 21;
export const RATE_MAX = 45;
/** The opening premium. At 15 a first week of the best-paying runs paid 51 cr a charge; at 6 it pays 34, what an Offices visit does. */
export const PREMIUM_START = 7;
export const PREMIUM_MIN = 7;
export const PREMIUM_MAX = 18;
/** Premium paid a head in a week above which it falls a step, and below which it rises. */
export const PREMIUM_HIGH = 600;
export const PREMIUM_LOW = 250;
/** Credits a crate for each held junction a load crosses. */
export const TOLL = 2;
/** Charge: a run's set-off, plus a hall inside a district or three a district crossed. */
export const CHARGE_BASE = 4;
export const CHARGE_STEP = 3;
export const CHARGE_HALL = 1;
export const GUARD_CHARGE = 6;
export const GATE_TARGET = 150;
/** What the Company charges for raw goods at its own works, before supply moves it. */
export const RAW_WORKS_RATE = 22;
export const CRUSHER_OUT = 60;
export const WELLS_OUT = 60;
export const WELLS_CAP = 120;
/** A Company line keeps a shift's output on its dock and sends the rest to the gate. */
export const COMPANY_DOCK_KEEP = OUT_FED;
export const SHIP_SHARE = 0.12;
export const FAVOURS_HELD_MAX = 5;
export const FAVOURS_OWED_PER_MEMBER = 2;
/** Nothing a line makes comes home by itself: a crate has to be hauled off the dock. */
export const SHARE_TO_STORE = 0;
/** Your share of what a line your crew holds makes, left on its dock for you. The rest of the crew hauls the rest to the gate. */
export const CREW_SHARE = 0.25;
/** A Company bin short of a shift's feed pays this many premiums on each crate that brings it up to a shift. */
export const SHORT_PREMIUMS = 3;
/** A Company bin holding two shifts' feed pays no premium and this much under the posted rate. */
export const STOCKED_CUT = 2 * STEP;
/** Holds the Company's own cart carries from the gate to its short bins each whistle, nearest district first. */
export const CART_HOLDS = 7;
/** A crew's dock has no Company dock hands: loading your share off it is your own charge, one for every this many crates. */
export const OWN_LOAD = 2;
export function loadCharge(crates: number): number { return Math.ceil(Math.max(0, crates) / OWN_LOAD); }
/**
 * The premium is the Company's haulage money for its own goods: it is paid on a load the Company can trace, bought off a
 * Company dock, at the gate or at the wells and carried straight to its bin. A crew's own crates, off its dock or out of a
 * store, are a sale to the Company and not haulage: the bin pays them this many premiums (the bare rate, by its state).
 */
export const OWN_PREMIUMS = 0;
/**
 * A crew's want bids against the Company's bins: it opens at what a Company bin pays a traced load (the rate and this
 * many premiums) and a little over, so that its bin is served first, and falls to the bare rate by its deadline.
 */
export const WANT_PREMIUMS = 1;
export const WANT_OVER = 4;
/** 1 when what crews' wants pay over the rate counts toward the premium's weekly reckoning, as the Company's own bins do. */
export const WANTS_IN_TAP = 1;
/** Premiums more a crew bids while its bin is under a shift's feed and its line makes half. */
export const WANT_SHORT = 1;
export const WANT_SHIFTS = 6;

/** What a Company bin pays for one crate landing on `have` crates: by how hungry the line is. */
export function binCratePay(r: number, premium: number, have: number): number {
  if (have < FEED) return r + SHORT_PREMIUMS * premium;
  if (have < 2 * FEED) return r + premium;
  return Math.max(1, r - STOCKED_CUT);
}
/** What a Company bin pays for `n` crates landing on `have`. */
export function binPay(r: number, premium: number, have: number, n: number): number {
  let p = 0;
  for (let i = 0; i < n; i++) p += binCratePay(r, premium, have + i);
  return p;
}
export function binState(have: number): "short" | "wanted" | "stocked" { return have < FEED ? "short" : have < 2 * FEED ? "wanted" : "stocked"; }
/** What a posted want pays a crate at `shift`: its opening price, falling in a straight line to its floor at the deadline. */
export function wantPrice(w: Want, shift: number): number {
  if (w.favour || w.floor === undefined) return w.price;
  const span = Math.max(1, w.until - w.posted), left = clamp(w.until - shift, 0, span);
  return Math.round(w.floor + (w.price - w.floor) * left / span);
}

export const RECIPE: Record<Good, Good[]> = {
  grit: [], coolant: [], plate: ["grit"], windings: ["plate"], cells: ["windings", "coolant"], lenses: ["grit", "coolant"], toolsteel: ["plate", "cells"],
};
export const RAW: Good[] = ["grit", "coolant"];
export const SCARCE: Good[] = ["lenses", "toolsteel"];

export interface LineSt {
  dock: number;
  bin: Partial<Record<Good, number>>;
  /** This week's tallies: shifts the dock stood empty / full, shifts the bin ran short / stood full. */
  e: number; f: number; bs: number; bf: number;
  guardUntil?: number;
  lastMade: number;
  fed: boolean;
  /** The last load another hauler put in this bin: who, when, what and how many. */
  by?: { who: string; shift: number; good: Good; n: number };
  /** Crates other hauliers put in this line's bins at each of the last six whistles, oldest first. */
  oth?: number[];
  /** Crates other hauliers have put in since the last whistle's count. */
  got?: number;
}
export interface Want {
  id: string;
  /** Crew id that posted it. */
  by: string;
  lineId: string;
  good: Good;
  qty: number;
  got: number;
  /** Credits a crate when posted. */
  price: number;
  /** What it has fallen to by its deadline. Without one the price stands. */
  floor?: number;
  /** Pays a favour as well; must be filled in one load. */
  favour: boolean;
  posted: number;
  until: number;
}
export interface Job { id: string; crewId: string; kind: "guard" | "lend"; lineId?: string; good?: Good; qty?: number; posted: number; until: number }
export type Service = "haul" | "wall" | "guard";
export const SERVICE_LABEL: Record<Service, string> = {
  haul: "A hold of feed hauled to your line's bin",
  wall: "Ten crates for the wall, delivered to your store in your name",
  guard: "A machine standing guard on your line for three shifts",
};
export interface Favour {
  id: string;
  owedBy: string;
  heldBy: string;
  earned: string;
  shift: number;
  call?: { service: Service; due: number; at: number; lineId?: string; good?: Good };
  paid?: number;
  paidBy?: string;
  red?: boolean;
}
export interface RunSpec { from: string; good: Good; crates: number; to: string }
export interface RunRec { shift: number; label: string; crates: number; charge: number; net: number; /** Sent on Same run. */ standing?: boolean; /** What the schedule promised, and why the run paid otherwise. */ exp?: number; why?: string; spec?: RunSpec }
type Table = Record<string, Record<Good, number>>;
/** A schedule worked out for the week after `week`: the table, and what moved and why (keys "district:good"). */
export interface Posting { week: number; table: Table; moved: Record<string, number>; why: Record<string, string>; moves: string[]; by?: string }
export interface TradeSlice {
  v: number;
  lines: Record<string, LineSt>;
  wells: number;
  gate: Record<Good, number>;
  rates: {
    week: number; now: Table; next: Table; moved: Record<string, number>; why: Record<string, string>;
    /** What the gate pays a crate today, by good. Published for the town (the train, charters, commissions). */
    gate?: Record<Good, number>;
    /** The best a bin pays a crate today, by good: the dearest district's rate plus the premium. Published for the train's export price. */
    bin?: Record<Good, number>;
    /** The schedule for the week after next, posted on Sunday while the town's Reading Room stands (`trade.ratesEarly`). */
    early?: Posting;
  };
  premium: number;
  premiumWhy: string;
  /** Premium the Company has paid into its bins this week. */
  paidWk?: number;
  wants: Want[];
  jobs: Job[];
  favours: Favour[];
  runs: RunRec[];
  book: RunSpec[];
  /**
   * Your Same run (the Foreman's first ticket): the saved run sent again with one press. The ticket office counts it as
   * one of the three tape readers while it is set. `held` is why the last press did not go ("" once one has).
   */
  standing: {
    spec: RunSpec; set: number; sent: number; held: string;
    /** Presses that held, spending nothing, and what a full hold would have made at the posted rate. */ missed?: number; lost?: number;
    /** Presses held running. */ streak?: number; /** Credits it has earned. */ earned?: number;
    /** Shift of the last press that went, and of the last that held. */ last?: number; heldAt?: number;
  } | null;
  /** Roads you have carried by hand (`roadKey`), the last 40: only one of these can be made your Same run. */
  steered?: string[];
  tolls: Record<string, number>;
  crewCredits: Record<string, number>;
  ledger: { made: number; raw: number; eaten: number; shipped: number; out: number; in: number };
  nextId: number;
  demoAt?: number;
  /** The last few whistles as a standing order found them: what a run is tried against before it is made standing. */
  hist?: Snapshot[];
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const zeroGoods = (n = 0) => Object.fromEntries(GOODS.map((g) => [g, n])) as Record<Good, number>;

// ---------------------------------------------------------------- geography

/** Districts in order along the floors. The gate is at position 0, district i at i+1. */
export function districts(st: WorldState): string[] {
  const out: string[] = [];
  for (const l of st.lines ?? []) if (!out.includes(l.district)) out.push(l.district);
  return out;
}
export function posOf(st: WorldState, d: string): number { return districts(st).indexOf(d) + 1; }
/** The brine wells stand in the last district. */
export function wellsDistrict(st: WorldState): string { const ds = districts(st); return ds[ds.length - 1] ?? "23"; }
export function homeDistrict(st: WorldState, crewId: string): string {
  const ds = districts(st);
  const i = Math.max(0, st.crews.findIndex((c) => c.id === crewId));
  return ds[i % Math.max(1, ds.length)] ?? ds[0] ?? "7";
}
export function lineById(st: WorldState, id: string): WorksLine | undefined { return st.lines.find((l) => l.id === id); }
export function crewName(ctx: Ctx, id: string | null | undefined): string {
  if (!id) return "the Company";
  if (id === "company") return "the Company";
  return ctx.crew(id)?.name ?? id;
}
export function whoName(ctx: Ctx, who: string): string {
  if (who === "you") return ctx.state.player.name;
  const r = ctx.resident(who);
  return r ? `${r.name} (${crewName(ctx, r.crewId)})` : who;
}
export function crewOf(ctx: Ctx, who: string): string { return who === "you" ? ctx.state.player.crewId : ctx.resident(who)?.crewId ?? "crew?"; }

export interface Junction { i: number; a: string; b: string; holder: string | null }
/** A junction between neighbouring districts is held by the crew holding most of the six lines either side (two at least, and more than anyone else). */
export function junctions(st: WorldState): Junction[] {
  const ds = districts(st);
  const out: Junction[] = [];
  for (let i = 0; i + 1 < ds.length; i++) {
    const near = st.lines.filter((l) => l.district === ds[i] || l.district === ds[i + 1]);
    const n: Record<string, number> = {};
    for (const l of near) if (l.holder) n[l.holder] = (n[l.holder] ?? 0) + 1;
    const ranked = Object.entries(n).sort((x, y) => y[1] - x[1]);
    const top = ranked[0];
    const holder = top && top[1] >= 2 && (!ranked[1] || ranked[1][1] < top[1]) ? top[0] : null;
    out.push({ i, a: ds[i]!, b: ds[i + 1]!, holder });
  }
  return out;
}

// ---------------------------------------------------------------- state

export function freshSlice(st: WorldState): TradeSlice {
  const s: TradeSlice = {
    v: 1, lines: {}, wells: WELLS_OUT, gate: { ...zeroGoods(60), grit: GATE_TARGET, coolant: GATE_TARGET },
    rates: { week: 1, now: {}, next: {}, moved: {}, why: {} }, premium: PREMIUM_START, premiumWhy: "the opening premium",
    wants: [], jobs: [], favours: [], runs: [], book: [], standing: null, tolls: {}, crewCredits: {},
    ledger: { made: 0, raw: 0, eaten: 0, shipped: 0, out: 0, in: 0 }, nextId: 1,
  };
  for (const l of st.lines ?? []) s.lines[l.id] = newLineSt(l);
  for (const d of districts(st)) {
    s.rates.now[d] = zeroGoods();
    for (const g of GOODS) s.rates.now[d]![g] = targetRate(st, d, g);
    s.rates.next[d] = { ...s.rates.now[d]! };
  }
  publishGate(st, s);
  return s;
}
/** Post what the gate pays today where the town can read it: `state.places.trade.rates.gate[good]`. */
export function publishGate(st: WorldState, s: TradeSlice): void {
  s.rates.gate = Object.fromEntries(GOODS.map((g) => [g, gatePay(st, s, g)])) as Record<Good, number>;
  const ds = districts(st);
  s.rates.bin = Object.fromEntries(GOODS.map((g) => [g, Math.max(...ds.map((d) => rate(s, d, g)), 0) + s.premium])) as Record<Good, number>;
}
function newLineSt(l: WorksLine): LineSt {
  const bin: Partial<Record<Good, number>> = {};
  for (const g of RECIPE[l.good]) bin[g] = 2 * FEED;
  return { dock: OUT_FED, bin, e: 0, f: 0, bs: 0, bf: 0, lastMade: 0, fed: true };
}
export function slice(ctx: Ctx): TradeSlice {
  const s = ctx.place<TradeSlice>("trade", () => freshSlice(ctx.state));
  for (const l of ctx.state.lines ?? []) if (!s.lines[l.id]) s.lines[l.id] = newLineSt(l);
  for (const d of districts(ctx.state)) {
    if (!s.rates.now[d]) s.rates.now[d] = Object.fromEntries(GOODS.map((g) => [g, targetRate(ctx.state, d, g)])) as Record<Good, number>;
    if (!s.rates.next[d]) s.rates.next[d] = { ...s.rates.now[d]! };
  }
  if (!s.rates.gate || !s.rates.bin) publishGate(ctx.state, s);
  return s;
}
function newId(s: TradeSlice, p: string): string { return `${p}${s.nextId++}`; }

/** Crates kept at home on top of the yard's store: the town sets `town.storeBonus` when the player's attic is fitted out. */
export function storeBonus(st: WorldState): number {
  const v = Number(st.flags?.["town.storeBonus"] ?? 0);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}
export function storeCap(st: WorldState): number {
  const crew = st.crews.find((c) => c.id === st.player.crewId);
  return STORE_PER_MEMBER * Math.max(1, crew?.members.length ?? 1) + storeBonus(st);
}
export function storeTotal(st: WorldState): number { return sum(GOODS.map((g) => st.player.store[g] ?? 0)); }

// ---------------------------------------------------------------- rates

/** Where the schedule puts a good in a district: cheap where it is made, dearer with distance and with lines that eat it. */
export function targetRate(st: WorldState, d: string, g: Good): number {
  const p = posOf(st, d);
  let dist: number;
  if (g === "grit") dist = p; // the crusher is at the gate
  else if (g === "coolant") dist = Math.abs(posOf(st, wellsDistrict(st)) - p);
  else {
    const makers = districts(st).filter((x) => st.lines.some((l) => l.district === x && l.good === g)).map((x) => posOf(st, x));
    dist = makers.length ? Math.min(...makers.map((m) => Math.abs(m - p))) : 3;
  }
  const eaters = st.lines.filter((l) => l.district === d && RECIPE[l.good].includes(g)).length;
  const scarce = SCARCE.includes(g) ? 6 : 0;
  return clamp(22 + 5 * Math.min(dist, 3) + 3 * eaters + scarce, RATE_MIN, RATE_MAX);
}
export function rate(s: TradeSlice, d: string, g: Good, which: "now" | "next" = "now"): number {
  return s.rates[which][d]?.[g] ?? 30;
}
/** The gate works from the lowest dock rate on the schedule (raw goods from the Company's works price). */
function gateRef(st: WorldState, s: TradeSlice, g: Good): number {
  if (RAW.includes(g)) return RAW_WORKS_RATE;
  const ds = districts(st);
  return ds.length ? Math.min(...ds.map((d) => rate(s, d, g))) : 30;
}
function supplyFactor(s: TradeSlice, g: Good): number { return clamp(1.15 - 0.15 * (s.gate[g] ?? 0) / GATE_TARGET, 0.85, 1.15); }
/** What the gate charges for a crate today. */
export function gateBuy(st: WorldState, s: TradeSlice, g: Good): number { return clamp(Math.round(gateRef(st, s, g) * supplyFactor(s, g)) + 2, RATE_MIN, RATE_MAX); }
/** What the gate pays for a crate today: four fifths of its reference, moved by supply. */
export function gatePay(st: WorldState, s: TradeSlice, g: Good): number { return clamp(Math.round(0.8 * gateRef(st, s, g) * supplyFactor(s, g)), GATE_FLOOR, RATE_MAX); }
export const GATE_FLOOR = 16;

// ---------------------------------------------------------------- runs

export interface Quote {
  ok: boolean;
  why?: string;
  crates: number;
  charge: number;
  buy: number;
  toll: number;
  pay: number;
  net: number;
  perCharge: number;
  wantId?: string;
  favour?: boolean;
  feeds?: boolean;
  label: string;
  tollTo: { holder: string; credits: number }[];
  /** Net by the posted schedule alone: the rate and one premium, or a want's opening price. */
  sched: number;
  /** Why the pay stands where it does, and what may move it, in words. */
  risk: string;
  /** A Company bin the load is for: what it holds now, and the last load another haulier put in. */
  bin?: { id: string; have: number; by?: LineSt["by"] };
}

export function srcLabel(ctx: Ctx, from: string): string {
  if (from === "store") return "your store";
  if (from === "gate") return "the gate";
  if (from === "wells") return "the brine wells";
  return `the ${from.slice(5)} dock`;
}
export function dstLabel(ctx: Ctx, to: string): string {
  if (to === "store") return "your store";
  if (to === "gate") return "the gate";
  return `the ${to.slice(4)} bin`;
}
export function specLabel(ctx: Ctx, spec: RunSpec, crates = spec.crates): string {
  return `${crates} ${GOOD_LABEL[spec.good]} from ${srcLabel(ctx, spec.from)} to ${dstLabel(ctx, spec.to)}`;
}
function leg(a: number, b: number): number { return a === b ? CHARGE_HALL : CHARGE_STEP * Math.abs(a - b); }
/**
 * What a run costs to set off. The yard is the charted hall in the home district, so the town's fares come off here:
 * MOD.tram is 0.8 with the Tram Shed standing and 0.9 under a Mayor's fares, and the charge is rounded down.
 */
export function setOff(ctx: Ctx): number { return Math.max(1, Math.floor(CHARGE_BASE * ctx.mod(MOD.tram, 1) + 1e-9)); }
/** Who has cut the set-off, for the screen: each live fare with whoever is behind it. */
export function fareCauses(ctx: Ctx): string[] {
  return (ctx.state.mods ?? []).filter((m) => m.key === MOD.tram && m.value !== 1).map((m) => standingBy(ctx.state, m.cause));
}
/** "the Tram Shed, topped out by pim": a standing building and whoever placed its last crate, from the Register. */
export function standingBy(st: WorldState, name: string): string {
  const e = (st.register ?? []).find((x) => x.what === `Topped out the ${name}`);
  if (e) return `the ${name}, topped out by ${e.who}`;
  // A Mayor's benefit is the Mayor's doing: name whoever holds the chair.
  if (name.startsWith("Mayor's")) {
    const id = (st.places.town as { chairs?: { mayor?: { holder?: string } } } | undefined)?.chairs?.mayor?.holder;
    const who = id === "you" ? st.player.name : st.residents.find((r) => r.id === id)?.name;
    return who ? `the ${name}, picked by ${who} as Mayor` : `the ${name}`;
  }
  return `the ${name}`;
}

/** The best open want at a line's bin for a good, from someone other than `crewId`. */
export function wantAt(s: TradeSlice, lineId: string, g: Good, crewId: string, shift: number): Want | undefined {
  return s.wants.filter((w) => w.lineId === lineId && w.good === g && w.by !== crewId && w.got < w.qty && w.until > shift)
    .sort((a, b) => b.price - a.price)[0];
}

/** Price a run before it is sent. `who` is "you" or a resident id. Does not move anything. */
export function quoteRun(ctx: Ctx, spec: RunSpec, who = "you"): Quote {
  const st = ctx.state, s = slice(ctx), g = spec.good;
  const crewId = crewOf(ctx, who);
  const yard = posOf(st, homeDistrict(st, crewId));
  const q: Quote = { ok: false, crates: 0, charge: 0, buy: 0, toll: 0, pay: 0, net: 0, perCharge: 0, label: specLabel(ctx, spec), tollTo: [], sched: 0, risk: "" };
  let coBin: { r: number; p: number; have: number; id: string; by?: LineSt["by"]; oth: number[] } | null = null;
  let schedUnit = -1;
  // Source.
  let srcPos = yard, avail = 0, unitCost = 0, ownLoad = 0;
  // A load the Company can trace (off its dock, the gate or the wells) earns its premium at a Company bin.
  let traced = false;
  if (spec.from === "store") {
    if (who !== "you") { q.why = "Only your own store"; return q; }
    avail = st.player.store[g] ?? 0;
  } else if (spec.from === "gate") {
    srcPos = 0; avail = s.gate[g] ?? 0; unitCost = gateBuy(st, s, g); traced = true;
  } else if (spec.from === "wells") {
    if (g !== "coolant") { q.why = "The wells make coolant only"; return q; }
    srcPos = posOf(st, wellsDistrict(st)); avail = s.wells; unitCost = rate(s, wellsDistrict(st), "coolant"); traced = true;
  } else if (spec.from.startsWith("dock:")) {
    const l = lineById(st, spec.from.slice(5));
    if (!l) { q.why = "No such line"; return q; }
    if (l.good !== g) { q.why = `That line makes ${GOOD_LABEL[l.good]}`; return q; }
    srcPos = posOf(st, l.district); avail = s.lines[l.id]?.dock ?? 0;
    if (l.holder === null) { unitCost = rate(s, l.district, g); traced = true; }
    else if (l.holder !== crewId) { q.why = `That dock serves ${crewName(ctx, l.holder)} alone`; return q; }
    else ownLoad = 1;
  } else { q.why = "Pick where the load comes from"; return q; }
  // Destination.
  let dstPos = yard, room = 0, unitPay = 0;
  if (spec.to === "gate") {
    if (spec.from === "gate") { q.why = "Already at the gate"; return q; }
    dstPos = 0; room = 9999; unitPay = gatePay(st, s, g);
  } else if (spec.to === "store") {
    if (who !== "you") { q.why = "Only your own store"; return q; }
    if (spec.from === "store") { q.why = "Already in your store"; return q; }
    room = storeCap(st) - storeTotal(st);
  } else if (spec.to.startsWith("bin:")) {
    const l = lineById(st, spec.to.slice(4));
    if (!l) { q.why = "No such line"; return q; }
    if (!RECIPE[l.good].includes(g)) { q.why = `${l.id} does not eat ${GOOD_LABEL[g]}`; return q; }
    dstPos = posOf(st, l.district);
    const ls = s.lines[l.id]!;
    room = BIN_CAP - (ls.bin[g] ?? 0);
    if (l.holder === null) {
      const r = rate(s, l.district, g);
      const p = traced ? s.premium : OWN_PREMIUMS * s.premium;
      coBin = { r, p, have: ls.bin[g] ?? 0, id: l.id, by: ls.by && ls.by.good === g ? ls.by : undefined, oth: ls.oth ?? [] };
      unitPay = r + p; schedUnit = unitPay;
    }
    else if (l.holder === crewId) q.feeds = true;
    else {
      const w = wantAt(s, l.id, g, crewId, st.clock.shift);
      if (!w) { q.why = `${crewName(ctx, l.holder)} has posted no want here`; return q; }
      if (w.favour && who === "you" && heldBy(s, "you") >= FAVOURS_HELD_MAX) { q.why = `You hold ${FAVOURS_HELD_MAX} favours already`; return q; }
      room = Math.min(room, w.qty - w.got);
      unitPay = wantPrice(w, st.clock.shift); schedUnit = w.price; q.wantId = w.id; q.favour = w.favour;
      const left = w.until - st.clock.shift;
      q.risk = w.favour ? `Pays ${w.price} cr a crate and a favour, in one load, until ${ctx.when(w.until)}.`
        : `Posted at ${w.price} cr a crate, now ${unitPay}: it falls each whistle to ${w.floor ?? w.price} and closes in ${left} whistle${left === 1 ? "" : "s"}. Others read the board two whistles late and may fill it first.`;
    }
  } else { q.why = "Pick where the load goes"; return q; }
  if (spec.from.startsWith("dock:") && spec.to === `bin:${spec.from.slice(5)}`) { q.why = "A line does not eat its own output"; return q; }

  let crates = Math.max(0, Math.floor(Math.min(spec.crates, HOLD, avail, room)));
  if (who === "you" && unitCost > 0) crates = Math.min(crates, Math.floor(Math.max(0, st.player.credits) / (unitCost + 3 * TOLL)));
  q.crates = crates;
  q.charge = setOff(ctx) + (spec.from === "store" ? 0 : leg(yard, srcPos)) + leg(srcPos, dstPos) + (ownLoad ? loadCharge(crates) : 0);
  if (coBin) q.bin = { id: coBin.id, have: coBin.have, by: coBin.by };
  if (q.wantId) {
    const w = s.wants.find((x) => x.id === q.wantId)!;
    if (w.favour && crates < w.qty - w.got) { q.why = `This want takes ${w.qty - w.got} in one load`; return q; }
  }
  for (const j of junctions(st)) {
    const lo = Math.min(srcPos, dstPos), hi = Math.max(srcPos, dstPos);
    if (j.holder && j.holder !== crewId && lo <= j.i + 1 && hi >= j.i + 2) {
      q.tollTo.push({ holder: j.holder, credits: TOLL * crates });
      q.toll += TOLL * crates;
    }
  }
  q.buy = unitCost * crates;
  // The Company's own trolleys work inside a district: it pays the bare rate for a load that has crossed no junction.
  const local = !!coBin && srcPos === dstPos && spec.from !== "store";
  if (local) schedUnit = coBin!.r;
  q.pay = coBin ? (local ? coBin.r * crates : binPay(coBin.r, coBin.p, coBin.have, crates)) : unitPay * crates;
  q.net = q.pay - q.buy - q.toll;
  q.sched = (schedUnit >= 0 ? schedUnit * crates : q.pay) - q.buy - q.toll;
  if (local) q.risk = `The ${coBin!.id} bin stands in the district the load comes from. The Company's own trolleys work inside a district: it pays the bare rate, no premium.`;
  else if (coBin) {
    const state = binState(coBin.have), after = binState(coBin.have + crates - 1);
    const who = coBin.by && st.clock.shift - coBin.by.shift <= 1 ? ` ${whoName(ctx, coBin.by.who)} put ${coBin.by.n} in at ${ctx.when(coBin.by.shift).split(", ").pop()}.` : "";
    const served = coBin.oth.filter((x) => x > 0).length;
    const others = !coBin.oth.length ? "" : served === 0 ? ` No other haulier has carried here in the last ${coBin.oth.length} whistles.`
      : ` Other hauliers carried here at ${served} of the last ${coBin.oth.length} whistles.`;
    const own = !coBin.p && s.premium > 0;
    q.risk = (own ? (state === "stocked" ? `The ${coBin.id} bin holds ${coBin.have}, two shifts' feed: ${STOCKED_CUT} cr under the rate.` : `The ${coBin.id} bin holds ${coBin.have}${state === "short" ? ", under a shift's feed" : ""}.`)
        + ` These are ${spec.from === "store" ? "crates out of your store" : "your crew's own crates"}, so the Company buys them at the bare rate: its premium is haulage money, paid on a load it can trace from its own dock, the gate or the wells.`
      : state === "short" ? `The ${coBin.id} bin holds ${coBin.have}, under a shift's feed: the line makes half, and the Company pays ${SHORT_PREMIUMS} premiums a crate up to ${FEED}${after !== "short" ? ", one after" : ""}.`
      : state === "wanted" ? `The ${coBin.id} bin holds ${coBin.have}: the rate and one premium up to ${2 * FEED}${after === "stocked" ? `, then ${STOCKED_CUT} cr under the rate` : ""}.`
      : `The ${coBin.id} bin holds ${coBin.have}, two shifts' feed: no premium and ${STOCKED_CUT} cr under the rate.`) + who + others
      + " Sent now, it pays as quoted. Sent at a later whistle, or again on Same run, it pays by what the bin holds then.";
  } else if (spec.to === "gate") q.risk = "The gate takes any number at its price for today. It moves with the gate's stock.";
  q.perCharge = q.charge ? q.net / q.charge : 0;
  q.label = specLabel(ctx, spec, crates);
  if (crates <= 0) {
    q.why = avail <= 0 ? `Nothing at ${srcLabel(ctx, spec.from)}` : room <= 0 ? `No room at ${dstLabel(ctx, spec.to)}` : "No crates";
    return q;
  }
  q.ok = true;
  return q;
}

/** What a resident reckons a favour from another crew worth, in credits. */
export const FAVOUR_WORTH = 200;
/** What a resident will lay out to do your crew a favour: a stranger, and more for each stamp exchanged, up to three. */
export const FAVOUR_FOR_YOU = 350;
export const FAVOUR_PER_STAMP = 150;
export const STAMPS_COUNTED = 3;
/**
 * Obliged and Commended stamps exchanged with a resident: yours on their lines and theirs on yours. Read from the
 * docket's book (`places.goals.stamps[residentId].given.obliged` and the like), which may be absent; then it is nought.
 */
type Exchanged = { noted?: number; obliged?: number; commended?: number };
function stampBook(st: WorldState, residentId: string): { given?: Exchanged; got?: Exchanged } | undefined {
  const g = st.places?.goals as { stamps?: Record<string, { given?: Exchanged; got?: Exchanged }> } | undefined;
  const b = g && typeof g === "object" && g.stamps && typeof g.stamps === "object" ? g.stamps[residentId] : undefined;
  return b && typeof b === "object" ? b : undefined;
}
const stampN = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
export function stampsWith(st: WorldState, residentId: string): number {
  const b = stampBook(st, residentId);
  if (!b) return 0;
  return stampN(b.given?.obliged) + stampN(b.given?.commended) + stampN(b.got?.obliged) + stampN(b.got?.commended);
}
/** Noted stamps exchanged with a resident, either way. A Noted stamp says a line was read and nothing more. */
export function notedWith(st: WorldState, residentId: string): number {
  const b = stampBook(st, residentId);
  return b ? stampN(b.given?.noted) + stampN(b.got?.noted) : 0;
}
/**
 * Whether a resident reads your crew's asks at the whistle they are posted: anyone you have exchanged a stamp with,
 * Noted included, since a Noted stamp means each of you has been reading the other's lines.
 */
export function readsYou(st: WorldState, residentId: string): boolean { return stampsWith(st, residentId) + notedWith(st, residentId) > 0; }
/** Residents you have exchanged stamps with: Obliged and Commended (`n`) first, then Noted. */
export function stampedNeighbours(st: WorldState): { id: string; name: string; crewId: string; n: number; noted: number }[] {
  return st.residents.filter((r) => !r.isPlayer).map((r) => ({ id: r.id, name: r.name, crewId: r.crewId, n: stampsWith(st, r.id), noted: notedWith(st, r.id) }))
    .filter((x) => x.n + x.noted > 0).sort((a, b) => b.n - a.n || b.noted - a.noted);
}

/** What a hauler reckons a run worth: its net, plus the extra output a fed bin of its own makes, plus a favour. */
export function runWorth(ctx: Ctx, spec: RunSpec, q: Quote, who = "you"): number {
  let w = q.net;
  if (q.feeds) {
    const l = lineById(ctx.state, spec.to.slice(4));
    const ls = l && slice(ctx).lines[l.id];
    // Feed is worth the extra output only while the dock has room to take it.
    if (l && ls && (ls.bin[spec.good] ?? 0) < 2 * FEED && ls.dock <= DOCK_CAP / 2) w += q.crates * gatePay(ctx.state, slice(ctx), l.good) * 0.4;
  }
  if (q.favour) {
    // A favour your crew would owe: a stranger lays out a little for it, a neighbour you have exchanged stamps with a good deal more.
    const yours = who !== "you" && slice(ctx).wants.find((x) => x.id === q.wantId)?.by === ctx.state.player.crewId;
    w += yours ? FAVOUR_FOR_YOU + FAVOUR_PER_STAMP * Math.min(STAMPS_COUNTED, stampsWith(ctx.state, who)) : FAVOUR_WORTH;
  }
  return w;
}

/** One of the three things a crate can be for, priced in credits a crate so they can be set side by side. */
export interface Way { key: "sell" | "train" | "wall"; what: string; cr: number | null; words: string; go?: { place: string; sub?: string } }
/** The train's multipliers, as the town posts them in flags if it does, else the book's: a quarter over the best bin when full, four fifths of the gate when short. */
function trainMults(st: WorldState): { full: number; short: number } {
  const f = Number(st.flags?.["town.trainExport"]), sh = Number(st.flags?.["town.trainShort"]);
  return { full: Number.isFinite(f) && f > 0 ? f : 1.25, short: Number.isFinite(sh) && sh > 0 ? sh : 0.8 };
}
/**
 * What a crate of `g` is worth each way it can go: sold now by the best run from `from`, kept for the train, put on the
 * wall. The town's book is read where it stands (`places.town.orders`, `places.town.schemes`) and may be absent.
 */
export function crateWays(ctx: Ctx, g: Good, from: string, crates: number): Way[] {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  const out: Way[] = [];
  // What a crate costs to bring home, where the source sells: taken off the train's and the wall's figures, so all three are net.
  const home = from === "store" ? null : quoteRun(ctx, { from, good: g, crates, to: "store" }, "you");
  const cost = home && home.crates ? Math.round(home.buy / home.crates) : 0;
  const after = cost ? ` After the ${cost} cr a crate it costs to buy.` : "";
  // Sold now.
  let best: { spec: RunSpec; q: Quote } | undefined;
  for (const spec of candidateSpecs(ctx, "you")) {
    if (spec.from !== from || spec.good !== g || spec.to === "store") continue;
    const q = quoteRun(ctx, { ...spec, crates }, "you");
    if (q.ok && q.crates > 0 && (!best || q.net / q.crates > best.q.net / best.q.crates)) best = { spec: { ...spec, crates }, q };
  }
  out.push(best ? { key: "sell", what: `Sold now at ${dstLabel(ctx, best.spec.to)}`, cr: Math.round(best.q.net / best.q.crates), words: `${best.q.net} cr for ${best.q.crates}, ${best.q.charge} charge. Paid at once.` }
    : { key: "sell", what: "Sold now", cr: null, words: "No bin or gate pays for it today." });
  // The train.
  const town = st.places?.town as { orders?: { label?: string; leaves?: number; goods?: { g?: Good; need?: number; loaded?: number }[] }[]; schemes?: { toppedOut?: number; rows?: { slots?: { g?: Good; by?: string | null }[] }[]; shares?: Record<string, number>; paid?: number }[] } | undefined;
  const orders = Array.isArray(town?.orders) ? town!.orders! : [];
  const m = trainMults(st);
  const full = Math.round((s.rates.bin?.[g] ?? 0) * m.full), short = Math.round(gatePay(st, s, g) * m.short);
  let train: Way = { key: "train", what: "Kept for the train", cr: null, words: orders.length ? `No train on the board asks for ${GOOD_LABEL[g]}.` : "No train order is posted." };
  for (const o of orders) {
    if (!o || !Array.isArray(o.goods) || (o.leaves ?? 0) <= shift) continue;
    const row = o.goods.find((x) => x && x.g === g);
    if (!row) continue;
    const room = Math.max(0, (row.need ?? 0) - (row.loaded ?? 0));
    const need = o.goods.reduce((a, x) => a + (x?.need ?? 0), 0), loaded = o.goods.reduce((a, x) => a + Math.min(x?.need ?? 0, x?.loaded ?? 0), 0);
    if (room <= 0) { train = { key: "train", what: `Kept for the ${o.label ?? "next"} train`, cr: null, words: `Its ${GOOD_LABEL[g]} are all loaded.` }; continue; }
    train = {
      key: "train", what: `Kept for the ${o.label ?? "next"} train`, cr: full - cost,
      words: `If it leaves full, and ${short - cost} cr if it leaves short. It stands at ${loaded} of ${need} loaded, wants ${room} more ${GOOD_LABEL[g]}, and leaves ${ctx.when(o.leaves).split(", ").slice(2).join(" ")}. Paid when it leaves. Loaded from your store at the sidings.${after}`,
      go: { place: "town" },
    };
    break;
  }
  out.push(train);
  // The wall.
  const schemes = Array.isArray(town?.schemes) ? town!.schemes! : [];
  const open = schemes.find((x) => x && !x.toppedOut);
  const places = open && Array.isArray(open.rows) ? open.rows.reduce((a, r) => a + (Array.isArray(r?.slots) ? r.slots.filter((sl) => sl && sl.g === g && !sl.by).length : 0), 0) : 0;
  let paid = 0, shares = 0, weeks = 0;
  for (const sc of schemes) {
    if (!sc || !sc.toppedOut) continue;
    const n = Object.values(sc.shares ?? {}).reduce((a, x) => a + (Number(x) || 0), 0);
    const w = Math.floor((shift - sc.toppedOut) / SHIFTS_PER_WEEK);
    if (n > 0 && w > 0) { paid += Number(sc.paid) || 0; shares += n * w; weeks++; }
  }
  const perWeek = shares > 0 ? paid / shares : 0;
  const left = Math.max(0, WEEKS_PER_ERA - ctx.week());
  if (!open) out.push({ key: "wall", what: "Put on the wall", cr: null, words: "No scheme is under scaffold." });
  else if (!places) out.push({ key: "wall", what: "Put on the wall", cr: null, words: `The scheme under scaffold has no open place for ${GOOD_LABEL[g]}.` });
  else out.push({
    key: "wall", what: "Put on the wall", cr: (weeks ? Math.round(perWeek * left) : 0) - cost,
    words: `One share a crate, ${places} place${places === 1 ? "" : "s"} open for ${GOOD_LABEL[g]}. ${weeks ? `Standing schemes have paid ${perWeek.toFixed(1)} cr a share a week; ${left} week${left === 1 ? "" : "s"} of the era are left once it tops out.` : "No scheme has paid a dividend yet, so the credits are reckoned at nought."} Shares also decide who the town names. Placed from your store at the wall.${after}`,
    go: { place: "town" },
  });
  return out;
}

/** Why a run paid over or under what the schedule posted, for the run book: the bin as it stood, and who had been there. */
export function paidWhy(ctx: Ctx, q: Quote): string {
  const off = q.net - q.sched, st = ctx.state;
  if (Math.abs(off) < 20) return "";
  const time = (shift: number) => ctx.when(shift).split(", ").pop();
  if (q.bin) {
    const b = q.bin, state = binState(b.have);
    if (off > 0) return `The ${b.id} bin held ${b.have}, under a shift's feed: ${off} cr over the posted rate.`;
    const first = b.by && st.clock.shift - b.by.shift <= 1 ? `: ${whoName(ctx, b.by.who)}'s run reached it first` : "";
    return `The ${b.id} bin ${state === "stocked" ? "was stocked" : `held ${b.have}`} by ${time(st.clock.shift)}${first}. ${-off} cr under the posted rate.`;
  }
  if (q.wantId) return off < 0 ? `The want had fallen since it was posted: ${-off} cr under its opening price.` : "";
  return "";
}

/** Send a run: spend, move the crates, pay. Returns the quote it ran on (ok false if refused). */
export function sendRun(ctx: Ctx, spec: RunSpec, who = "you", opts: { standing?: boolean } = {}): Quote {
  const st = ctx.state, s = slice(ctx);
  const q = quoteRun(ctx, spec, who);
  if (!q.ok) return q;
  const crewId = crewOf(ctx, who);
  if (who === "you") {
    if (st.player.charge < q.charge) return { ...q, ok: false, why: `Needs ${q.charge} charge; you have ${st.player.charge}` };
    if (st.player.credits < q.buy + q.toll) return { ...q, ok: false, why: `Needs ${q.buy + q.toll} cr to buy and pass` };
    ctx.spendCharge(q.charge, "a run");
    if (q.buy + q.toll > 0) ctx.spendCredits(q.buy + q.toll, "a run");
  } else {
    s.crewCredits[crewId] = (s.crewCredits[crewId] ?? 0) - q.buy - q.toll;
  }
  const n = q.crates, g = spec.good;
  // Take.
  if (spec.from === "store") ctx.takeGoods(g, n);
  else if (spec.from === "gate") s.gate[g] -= n;
  else if (spec.from === "wells") s.wells -= n;
  else s.lines[spec.from.slice(5)]!.dock -= n;
  // Deliver.
  if (spec.to === "store") ctx.addGoods(g, n);
  else if (spec.to === "gate") s.gate[g] = (s.gate[g] ?? 0) + n;
  else {
    const ls = s.lines[spec.to.slice(4)]!;
    ls.bin[g] = (ls.bin[g] ?? 0) + n;
    const dl = lineById(st, spec.to.slice(4));
    // The premium follows what haulage paid over the rate last week: at the Company's bins and at crews' wants alike.
    if (dl && (dl.holder === null || (q.wantId && WANTS_IN_TAP))) s.paidWk = (s.paidWk ?? 0) + Math.max(0, q.pay - n * rate(s, dl.district, g));
    if (who !== "you") { ls.by = { who, shift: st.clock.shift, good: g, n }; ls.got = (ls.got ?? 0) + n; }
  }
  // Tolls.
  for (const t of q.tollTo) {
    s.tolls[t.holder] = (s.tolls[t.holder] ?? 0) + t.credits;
    // A toll taken at your crew's junction goes to the town's chest: the holder keeps the tally, not the money.
    if (t.holder === st.player.crewId) { if (st.town) st.town.chest = (st.town.chest ?? 0) + t.credits; }
    else s.crewCredits[t.holder] = (s.crewCredits[t.holder] ?? 0) + t.credits;
  }
  // Pay.
  if (q.pay > 0) {
    if (who === "you") ctx.addCredits(q.pay, "a run");
    else s.crewCredits[crewId] = (s.crewCredits[crewId] ?? 0) + q.pay;
    // The road is where from and where to, without the crates, so thirty runs on one road count as one road.
    ctx.emit(EV.runSold, { who, good: g, crates: n, credits: q.pay, road: `${srcLabel(ctx, spec.from)} to ${dstLabel(ctx, spec.to)}` });
  }
  if (q.wantId) {
    const w = s.wants.find((x) => x.id === q.wantId)!;
    w.got += n;
    if (w.got >= w.qty) {
      ctx.emit(EV.wantFilled, { who, wantId: w.id, crewId: w.by });
      if (w.favour) {
        const l = lineById(st, w.lineId);
        addFavour(ctx, w.by, who, `${n} ${GOOD_LABEL[g]} to the ${w.lineId} bin`);
        if (who === "you") ctx.notice(`${crewName(ctx, w.by)} owes you a favour for ${n} ${GOOD_LABEL[g]} to the ${w.lineId} bin. Entered in the ledger at the gate.`, { place: "trade", cause: crewName(ctx, w.by) });
        else if (w.by === st.player.crewId) {
          const n = stampsWith(st, who);
          ctx.notice(`${whoName(ctx, who)} filled your want at the ${w.lineId} bin${q.buy ? `, buying the ${GOOD_LABEL[g]} for ${q.buy} cr` : ""}. Your crew owes a favour.${n ? ` You and ${ctx.resident(who)?.name ?? "they"} have exchanged ${n} stamp${n === 1 ? "" : "s"} this era.` : ""}`, { place: "trade", cause: whoName(ctx, who) });
        }
        void l;
      }
    }
  }
  if (who === "you") {
    s.runs.unshift({ shift: st.clock.shift, label: q.label, crates: n, charge: q.charge, net: q.net, standing: opts.standing, exp: q.sched, why: paidWhy(ctx, q), spec: { ...spec } });
    if (s.runs.length > 12) s.runs.length = 12;
    if (!opts.standing) { const k = roadKey(spec); s.steered = [...(s.steered ?? []).filter((x) => x !== k), k].slice(-40); }
    // Your own runs go in the Shift Report beside everyone else's.
    const tail = q.feeds ? "feeding your crew's line" : spec.to === "store" ? `into your store${q.buy ? `, bought for ${q.buy} cr` : ""}` : `net ${q.net} cr`;
    ctx.notice(`${st.player.name} carried ${q.label}${opts.standing ? " again, on Same run" : ""}: ${tail}, ${q.charge} charge.`, { place: "trade", cause: st.player.name });
  }
  if (spec.from === "gate" || spec.to === "gate") publishGate(st, s);
  return q;
}

/** Every run spec worth listing for a hauler: from each reachable source, to each place that takes the good. */
export function candidateSpecs(ctx: Ctx, who = "you"): RunSpec[] {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who);
  const out: RunSpec[] = [];
  const sources: { from: string; good: Good }[] = [];
  if (who === "you") for (const g of GOODS) if ((st.player.store[g] ?? 0) > 0) sources.push({ from: "store", good: g });
  for (const l of st.lines) if ((l.holder === null || l.holder === crewId) && (s.lines[l.id]?.dock ?? 0) >= 5) sources.push({ from: `dock:${l.id}`, good: l.good });
  for (const g of RAW) if ((s.gate[g] ?? 0) >= 5) sources.push({ from: "gate", good: g });
  if (s.wells >= 5) sources.push({ from: "wells", good: "coolant" });
  for (const src of sources) {
    for (const l of st.lines) if (RECIPE[l.good].includes(src.good)) out.push({ from: src.from, good: src.good, crates: HOLD, to: `bin:${l.id}` });
    if (src.from !== "gate") out.push({ from: src.from, good: src.good, crates: HOLD, to: "gate" });
  }
  return out;
}

// ---------------------------------------------------------------- wants and the board

export interface BoardWant {
  id: string; by: string; lineId: string; district: string; good: Good; left: number; price: number; favour: boolean; until?: number; company: boolean;
  /** The best way you could fill it now, if any. */
  best?: { spec: RunSpec; q: Quote };
}
/** Open wants across the town: posted wants by crews, and every Company bin with room (standing, at the rate plus the premium). */
export function boardWants(ctx: Ctx, forWho = "you"): BoardWant[] {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, forWho);
  const out: BoardWant[] = [];
  for (const w of s.wants) {
    if (w.got >= w.qty || w.until <= st.clock.shift || w.by === crewId) continue;
    const l = lineById(st, w.lineId);
    if (!l) continue;
    out.push({ id: w.id, by: w.by, lineId: w.lineId, district: l.district, good: w.good, left: w.qty - w.got, price: wantPrice(w, st.clock.shift), favour: w.favour, until: w.until, company: false });
  }
  for (const l of st.lines) {
    if (l.holder !== null) continue;
    for (const g of RECIPE[l.good]) {
      const room = BIN_CAP - (s.lines[l.id]?.bin[g] ?? 0);
      if (room >= 10) out.push({ id: `co:${l.id}:${g}`, by: "company", lineId: l.id, district: l.district, good: g, left: room, price: binCratePay(rate(s, l.district, g), s.premium, BIN_CAP - room), favour: false, company: true });
    }
  }
  // Best source for each, from what you can reach.
  for (const bw of out) {
    const froms = ["store", ...st.lines.filter((l) => l.good === bw.good && (l.holder === crewId || l.holder === null)).map((l) => `dock:${l.id}`)];
    if (RAW.includes(bw.good)) froms.push("gate");
    if (bw.good === "coolant") froms.push("wells");
    let best: { spec: RunSpec; q: Quote } | undefined;
    for (const from of froms) {
      const spec: RunSpec = { from, good: bw.good, crates: Math.min(HOLD, bw.left), to: `bin:${bw.lineId}` };
      const q = quoteRun(ctx, spec, forWho);
      if (!q.ok) continue;
      const w = runWorth(ctx, spec, q);
      if (!best || w / q.charge > runWorth(ctx, best.spec, best.q) / best.q.charge) best = { spec, q };
    }
    bw.best = best;
  }
  const key = (b: BoardWant) => (b.best ? runWorth(ctx, b.best.spec, b.best.q) / b.best.q.charge : -1e9 + b.price);
  return out.sort((a, b) => key(b) - key(a));
}

function openWant(s: TradeSlice, lineId: string, g: Good, shift: number): Want | undefined {
  return s.wants.find((w) => w.lineId === lineId && w.good === g && w.got < w.qty && w.until > shift);
}
/** Crews' lines post what their bins lack. */
export function postWants(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  s.wants = s.wants.filter((w) => w.got < w.qty && w.until > shift);
  const rnd = ctx.rng("trade.wants");
  for (const l of st.lines) {
    if (!l.holder || l.holder === st.player.crewId) continue;
    const ls = s.lines[l.id]!;
    for (const g of RECIPE[l.good]) {
      const have = ls.bin[g] ?? 0;
      if (have >= 2 * FEED || openWant(s, l.id, g, shift)) continue;
      const favour = rnd() < 0.3 && canOweFavour(ctx, l.holder);
      const qty = favour ? HOLD : Math.floor((BIN_CAP - have) / 10) * 10;
      if (qty <= 0) continue;
      // A bin with less than a shift's feed is costing its crew half a line: it bids a premium more.
      const r = rate(s, l.district, g);
      const price = favour ? r + 4 : r + (WANT_PREMIUMS + (have < FEED ? WANT_SHORT : 0)) * s.premium + WANT_OVER;
      s.wants.push({ id: newId(s, "w"), by: l.holder, lineId: l.id, good: g, qty, got: 0, price, floor: favour ? undefined : r, favour, posted: shift, until: shift + WANT_SHIFTS });
    }
  }
}
/** Your crew posts a want for one of its bins that pays a favour and no credits. */
export function postFavourWant(ctx: Ctx, lineId: string, g: Good): string | null {
  const st = ctx.state, s = slice(ctx), l = lineById(st, lineId);
  if (!l || l.holder !== st.player.crewId) return "Your crew does not hold that line";
  if (!RECIPE[l.good].includes(g)) return `${lineId} does not eat ${GOOD_LABEL[g]}`;
  if (!canOweFavour(ctx, st.player.crewId)) return "Your crew owes as many favours as it may, or has one in red";
  if (openWant(s, lineId, g, st.clock.shift)) return "A want is already posted for that bin";
  s.wants.push({ id: newId(s, "w"), by: st.player.crewId, lineId, good: g, qty: HOLD, got: 0, price: 0, favour: true, posted: st.clock.shift, until: st.clock.shift + 9 });
  return null;
}

// ---------------------------------------------------------------- favours

export function heldBy(s: TradeSlice, who: string): number { return s.favours.filter((f) => f.heldBy === who && !f.paid).length; }
export function owedBy(s: TradeSlice, crewId: string): number { return s.favours.filter((f) => f.owedBy === crewId && !f.paid).length; }
export function canOweFavour(ctx: Ctx, crewId: string): boolean {
  const s = slice(ctx), crew = ctx.crew(crewId);
  if (s.favours.some((f) => f.owedBy === crewId && f.red && !f.paid)) return false;
  return owedBy(s, crewId) < FAVOURS_OWED_PER_MEMBER * Math.max(1, crew?.members.length ?? 1);
}
function addFavour(ctx: Ctx, owedByCrew: string, holder: string, earned: string): void {
  const s = slice(ctx);
  s.favours.push({ id: newId(s, "f"), owedBy: owedByCrew, heldBy: holder, earned, shift: ctx.state.clock.shift });
  pruneFavours(s);
}
function pruneFavours(s: TradeSlice): void {
  const paid = s.favours.filter((f) => f.paid);
  if (paid.length > 24) {
    const drop = new Set(paid.slice(0, paid.length - 24).map((f) => f.id));
    s.favours = s.favours.filter((f) => !drop.has(f.id));
  }
}

/** Do a posted job for another crew. Returns an error line or null. */
export function doJob(ctx: Ctx, jobId: string): string | null {
  const st = ctx.state, s = slice(ctx);
  const j = s.jobs.find((x) => x.id === jobId);
  if (!j) return "That job is gone";
  if (heldBy(s, "you") >= FAVOURS_HELD_MAX) return `You hold ${FAVOURS_HELD_MAX} favours already`;
  if (j.kind === "guard") {
    if (!ctx.spendCharge(GUARD_CHARGE, "standing guard")) return `Standing guard takes ${GUARD_CHARGE} charge`;
    const ls = j.lineId ? s.lines[j.lineId] : undefined;
    if (ls) ls.guardUntil = st.clock.shift + 3;
  } else {
    const g = j.good!, n = j.qty ?? 10;
    if (!ctx.takeGoods(g, n)) return `Needs ${n} ${GOOD_LABEL[g]} in your store`;
    s.ledger.out += n;
  }
  s.jobs = s.jobs.filter((x) => x.id !== jobId);
  addFavour(ctx, j.crewId, "you", jobText(ctx, j));
  ctx.notice(`${crewName(ctx, j.crewId)} owes you a favour: ${jobText(ctx, j)}.`, { place: "trade", cause: crewName(ctx, j.crewId) });
  return null;
}
export function jobText(ctx: Ctx, j: Job): string {
  return j.kind === "guard" ? `guard on ${j.lineId} for three shifts (${GUARD_CHARGE} charge)` : `${j.qty} ${GOOD_LABEL[j.good!]} lent to their yard`;
}

/** Call in a favour you hold. */
export function callIn(ctx: Ctx, favourId: string, service: Service, lineId?: string, wallGood?: Good): string | null {
  const st = ctx.state, s = slice(ctx);
  const f = s.favours.find((x) => x.id === favourId && x.heldBy === "you" && !x.paid && !x.call);
  if (!f) return "No such favour to call in";
  const mine = st.lines.filter((l) => l.holder === st.player.crewId);
  let line = lineId ? mine.find((l) => l.id === lineId) : mine[0];
  if ((service === "guard" || service === "haul") && !line) return "Your crew holds no line for that";
  let good: Good | undefined;
  if (service === "haul" && line) {
    // The hold goes to whichever of your crew's bins is lowest.
    let low = Infinity;
    for (const l of lineId ? [line] : mine) for (const g of RECIPE[l.good]) {
      const have = s.lines[l.id]?.bin[g] ?? 0;
      if (have < low) { low = have; line = l; good = g; }
    }
    if (!good) return "Your crew's lines eat nothing";
  }
  if (service === "guard") {
    // A guard is worth calling only where a stray is denned.
    const denned = guardable(st);
    if (!denned.length) return "No stray is denned at a line your crew holds: a guard would stand idle";
    line = mine.find((l) => l.id === (lineId && denned.includes(lineId) ? lineId : denned[0])) ?? line;
  }
  if (service === "wall") {
    const opts = wallGoods(ctx, f.owedBy);
    good = wallGood && opts.includes(wallGood) ? wallGood : opts[0];
    line = undefined;
  }
  f.call = { service, due: st.clock.shift + SHIFTS_PER_WEEK, at: st.clock.shift, ...(line ? { lineId: line.id } : {}), ...(good ? { good } : {}) };
  return null;
}
/** Lines your crew holds with a stray denned beside them and no guard standing. */
export function guardable(st: WorldState): string[] {
  const s = st.places.trade as TradeSlice | undefined;
  return st.lines.filter((l) => l.holder === st.player.crewId && (st.strays ?? []).some((x) => x.lineId === l.id && x.level === 0) && ((s?.lines[l.id]?.guardUntil ?? -1) <= st.clock.shift)).map((l) => l.id);
}
/** The goods a crew can send ten crates of for the wall: what its lines make, dearest first, and plate if it holds none. */
export function wallGoods(ctx: Ctx, crewId: string): Good[] {
  const st = ctx.state, s = slice(ctx);
  const made = [...new Set(st.lines.filter((l) => l.holder === crewId).map((l) => l.good))];
  const out = made.length ? made : (["plate"] as Good[]);
  return out.sort((a, b) => gatePay(st, s, b) - gatePay(st, s, a));
}
/** What a called-in service is worth to you today, in credits, for the favours screen. */
export function serviceWorth(ctx: Ctx, f: Favour, service: Service): { cr: number; words: string } {
  const st = ctx.state, s = slice(ctx);
  if (service === "wall") {
    const g = wallGoods(ctx, f.owedBy)[0]!;
    const cr = 10 * gateBuyAny(st, s, g);
    return { cr, words: `ten ${GOOD_LABEL[g]}, ${cr} cr at what a crate costs today` };
  }
  const mine = st.lines.filter((l) => l.holder === st.player.crewId);
  if (!mine.length) return { cr: 0, words: "nothing: your crew holds no line" };
  if (service === "guard") {
    const denned = guardable(st);
    if (!denned.length) return { cr: 0, words: "nothing today: no stray is denned at your lines" };
    const l = mine.find((x) => x.id === denned[0])!;
    // A stray takes half of each shift's output; your share of what a guard saves over three shifts.
    const saved = Math.round(3 * (OUT_FED / 2) * CREW_SHARE);
    const cr = saved * gatePay(st, s, l.good);
    return { cr, words: `about ${saved} ${GOOD_LABEL[l.good]} kept from the stray at ${l.id} as your share, ${cr} cr at the gate` };
  }
  let low = Infinity, good: Good | undefined, line: WorksLine | undefined;
  for (const l of mine) for (const g of RECIPE[l.good]) { const have = s.lines[l.id]?.bin[g] ?? 0; if (have < low) { low = have; good = g; line = l; } }
  if (!good || !line) return { cr: 0, words: "nothing: your crew's lines eat nothing" };
  const cr = HOLD * gateBuyAny(st, s, good);
  return { cr, words: `${HOLD} ${GOOD_LABEL[good]} into the ${line.id} bin, ${cr} cr of feed and a run you need not make` };
}
/** What a crate of a good costs to come by today: the gate's price for raw goods, the cheapest dock rate for the rest. */
function gateBuyAny(st: WorldState, s: TradeSlice, g: Good): number {
  if (RAW.includes(g)) return gateBuy(st, s, g);
  const ds = districts(st);
  return ds.length ? Math.min(...ds.map((d) => rate(s, d, g))) : 30;
}

/** Pay a favour your crew owes that has been called in. */
export function payOwed(ctx: Ctx, favourId: string): string | null {
  const st = ctx.state, s = slice(ctx);
  const f = s.favours.find((x) => x.id === favourId && x.owedBy === st.player.crewId && !x.paid && x.call);
  if (!f || !f.call) return "Nothing to pay";
  const c = f.call;
  if (c.service === "guard") {
    if (!ctx.spendCharge(GUARD_CHARGE, "standing guard")) return `Standing guard takes ${GUARD_CHARGE} charge`;
    if (c.lineId && s.lines[c.lineId]) s.lines[c.lineId]!.guardUntil = st.clock.shift + 3;
  } else if (c.service === "wall") {
    const g = [...GOODS].sort((a, b) => (st.player.store[b] ?? 0) - (st.player.store[a] ?? 0))[0]!;
    if ((st.player.store[g] ?? 0) < 10) return "Needs ten crates of one good in your store";
    ctx.takeGoods(g, 10);
    s.ledger.out += 10;
  } else {
    const g = c.good ?? "grit";
    const ls = c.lineId ? s.lines[c.lineId] : undefined;
    const yard = posOf(st, homeDistrict(st, st.player.crewId));
    const ch = setOff(ctx) + leg(yard, c.lineId && lineById(st, c.lineId) ? posOf(st, lineById(st, c.lineId)!.district) : yard);
    if ((st.player.store[g] ?? 0) < HOLD) return `Needs ${HOLD} ${GOOD_LABEL[g]} in your store`;
    if (!ctx.spendCharge(ch, "paying a favour")) return `Needs ${ch} charge`;
    ctx.takeGoods(g, HOLD);
    if (ls) {
      const into = Math.min(HOLD, BIN_CAP - (ls.bin[g] ?? 0));
      ls.bin[g] = (ls.bin[g] ?? 0) + into;
      s.ledger.out += HOLD - into;
    } else s.ledger.out += HOLD;
  }
  f.paid = st.clock.shift; f.paidBy = "you"; f.red = false;
  ctx.notice(`You paid ${whoName(ctx, f.heldBy)} the favour your crew owed. Struck through in the ledger.`, { place: "trade", cause: ctx.state.player.name });
  return null;
}

/** Which member of a crew sees to a favour it owes you: the one you have exchanged most stamps with, else the first. */
export function favourPayer(ctx: Ctx, crewId: string): string {
  const members = (ctx.crew(crewId)?.members ?? []).filter((m) => m !== "you");
  return [...members].sort((a, b) => stampsWith(ctx.state, b) - stampsWith(ctx.state, a))[0] ?? crewId;
}
/** The chance a whistle that a crew pays a favour you have called in: 35 in 100, and 10 more for each stamp exchanged with its payer, up to three. */
export function payChance(ctx: Ctx, crewId: string): number {
  return 0.35 + 0.1 * Math.min(STAMPS_COUNTED, stampsWith(ctx.state, favourPayer(ctx, crewId)));
}

/** A crew pays a favour it owes: the service is carried out. */
function payBySim(ctx: Ctx, f: Favour): void {
  const st = ctx.state, s = slice(ctx), c = f.call!;
  const payer = favourPayer(ctx, f.owedBy);
  if (f.heldBy === "you") {
    const own = st.lines.find((l) => l.holder === f.owedBy && (c.service === "wall" || (c.good && l.good === c.good)));
    const take = (g: Good, n: number): number => {
      const ln = st.lines.find((l) => l.holder === f.owedBy && l.good === g && (s.lines[l.id]?.dock ?? 0) >= n);
      if (ln) { s.lines[ln.id]!.dock -= n; return n; }
      if (RAW.includes(g) && (s.gate[g] ?? 0) >= n) { s.gate[g] -= n; return n; }
      s.ledger.in += n; return n;
    };
    if (c.service === "guard") {
      if (c.lineId && s.lines[c.lineId]) s.lines[c.lineId]!.guardUntil = st.clock.shift + 3;
    } else if (c.service === "wall") {
      const g = c.good ?? own?.good ?? "plate";
      take(g, 10);
      const room = storeCap(st) - storeTotal(st);
      const into = Math.min(10, room);
      ctx.addGoods(g, into);
      s.ledger.out += 10 - into;
    } else if (c.lineId && c.good) {
      const ls = s.lines[c.lineId]!;
      take(c.good, HOLD);
      const into = Math.min(HOLD, BIN_CAP - (ls.bin[c.good] ?? 0));
      ls.bin[c.good] = (ls.bin[c.good] ?? 0) + into;
      s.ledger.out += HOLD - into;
    }
    ctx.notice(`${whoName(ctx, payer)} paid the favour ${crewName(ctx, f.owedBy)} owed you: ${SERVICE_LABEL[c.service].toLowerCase()}.`, { place: "trade", cause: whoName(ctx, payer) });
  }
  f.paid = st.clock.shift; f.paidBy = payer; f.red = false;
}

function favoursTick(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  const rnd = ctx.rng("trade.favours");
  const others = st.crews.filter((c) => c.id !== st.player.crewId);
  const sims = st.residents.filter((r) => !r.isPlayer && r.crewId !== st.player.crewId);
  // Jobs come and go.
  s.jobs = s.jobs.filter((j) => j.until > shift);
  if (s.jobs.length < 4 && rnd() < 0.35 && others.length) {
    const c = others[Math.floor(rnd() * others.length)]!;
    if (canOweFavour(ctx, c.id)) {
      const held = st.lines.filter((l) => l.holder === c.id);
      if (held.length && rnd() < 0.5) s.jobs.push({ id: newId(s, "j"), crewId: c.id, kind: "guard", lineId: held[Math.floor(rnd() * held.length)]!.id, posted: shift, until: shift + 9 });
      else {
        const g = GOODS[Math.floor(rnd() * GOODS.length)]!;
        s.jobs.push({ id: newId(s, "j"), crewId: c.id, kind: "lend", good: g, qty: 10, posted: shift, until: shift + 9 });
      }
    }
  }
  // Residents do jobs for other crews.
  for (const j of [...s.jobs]) {
    if (rnd() > 0.1) continue;
    const able = sims.filter((r) => r.crewId !== j.crewId && heldBy(s, r.id) < FAVOURS_HELD_MAX);
    if (!able.length) continue;
    const r = able[Math.floor(rnd() * able.length)]!;
    if (j.kind === "guard" && j.lineId && s.lines[j.lineId]) s.lines[j.lineId]!.guardUntil = shift + 3;
    s.jobs = s.jobs.filter((x) => x.id !== j.id);
    addFavour(ctx, j.crewId, r.id, jobText(ctx, j));
    if (rnd() < 0.5) ctx.notice(`${whoName(ctx, r.id)} took the job ${crewName(ctx, j.crewId)} posted: ${jobText(ctx, j)}. A favour is entered at the gate.`, { place: "trade", cause: whoName(ctx, r.id) });
  }
  for (const f of s.favours) {
    if (f.paid) continue;
    // Residents call theirs in.
    if (!f.call && f.heldBy !== "you" && shift - f.shift >= 6 && rnd() < 0.1) {
      const service: Service = (["haul", "wall", "guard"] as Service[])[Math.floor(rnd() * 3)]!;
      const theirs = st.lines.filter((l) => l.holder === crewOf(ctx, f.heldBy));
      const line = theirs[0];
      const good = line ? RECIPE[line.good][0] : undefined;
      f.call = { service: line || service === "wall" ? service : "wall", due: shift + SHIFTS_PER_WEEK, at: shift, lineId: line?.id, good };
      if (f.owedBy === st.player.crewId) ctx.notice(`${whoName(ctx, f.heldBy)} has called in the favour your crew owes: ${callText(ctx, f)}. Due by ${ctx.when(f.call.due)}.`, { place: "trade", cause: whoName(ctx, f.heldBy) });
      continue;
    }
    if (!f.call) continue;
    const late = shift > f.call.due;
    if (late && !f.red) {
      f.red = true;
      ctx.notice(`${crewName(ctx, f.owedBy)} missed its week on a favour owed to ${whoName(ctx, f.heldBy)}. It stands in red and the crew may post no wants for favours until it is paid.`, { place: "trade", cause: crewName(ctx, f.owedBy) });
    }
    if (shift === f.call.at) continue;
    if (f.owedBy === st.player.crewId) {
      // Your crew-mates pay now and then, if you leave it.
      if (shift - f.call.at >= 9 && rnd() < 0.08) {
        f.paid = shift; f.red = false;
        const mate = ctx.crew(f.owedBy)?.members.find((m) => m !== "you");
        f.paidBy = mate ?? "crew";
        ctx.notice(`${mate ? whoName(ctx, mate) : "Your crew"} paid the favour owed to ${whoName(ctx, f.heldBy)}.`, { place: "trade", cause: mate ? whoName(ctx, mate) : "your crew" });
      }
    } else if (rnd() < (f.heldBy === "you" ? payChance(ctx, f.owedBy) * (late ? 0.5 : 1) : late ? 0.15 : 0.3)) payBySim(ctx, f);
  }
  pruneFavours(s);
}
export function callText(ctx: Ctx, f: Favour): string {
  if (!f.call) return "";
  const c = f.call;
  if (c.service === "haul") return `a hold of ${GOOD_LABEL[c.good ?? "grit"]} to ${c.lineId ? `the ${c.lineId}` : "their yard's"} bin`;
  if (c.service === "guard") return `guard on ${c.lineId ?? "their line"} for three shifts`;
  return "ten crates for the wall in their name";
}

// ---------------------------------------------------------------- the whistle

/** A line alight makes half. The yard owns the fire and sets the flag `lines.fire.<id>` to the shift it is out. */
export function alight(st: WorldState, lineId: string): boolean {
  return Number(st.flags?.[`lines.fire.${lineId}`] ?? 0) > st.clock.shift;
}

/** Each held line, and each Company line, makes crates into its dock. */
export function produce(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  const lineMul = ctx.mod(MOD.lineOutput, 1);
  for (const l of st.lines) {
    const ls = s.lines[l.id]!;
    ls.lastMade = 0;
    if (ls.dock >= DOCK_CAP) { ls.fed = false; continue; } // a full dock stops the line
    const ins = RECIPE[l.good];
    const fed = ins.every((g) => (ls.bin[g] ?? 0) >= FEED);
    ls.fed = fed;
    if (fed) for (const g of ins) { ls.bin[g] = (ls.bin[g] ?? 0) - FEED; s.ledger.eaten += FEED; }
    let mul = lineMul;
    if (l.holder === null) mul *= ctx.mod(MOD.companyOutput, 1);
    if (SCARCE.includes(l.good)) mul *= ctx.mod(MOD.glassSteelOutput, 1);
    if (alight(st, l.id)) mul *= 0.5;
    const out = Math.max(0, Math.round((fed ? OUT_FED : OUT_UNFED) * mul));
    const stray = (st.strays ?? []).find((x) => x.lineId === l.id && x.level === 0);
    const guarded = (ls.guardUntil ?? -1) > shift;
    const toStray = stray && !guarded ? Math.floor(out / 2) : 0;
    let rest = out - toStray;
    let toStore = 0, toMates = 0;
    if (l.holder && l.holder === st.player.crewId) {
      toStore = Math.min(Math.floor(rest * SHARE_TO_STORE), Math.max(0, storeCap(st) - storeTotal(st)));
      rest -= toStore;
      // The line is the crew's: your share waits on the dock, and the rest of the crew hauls theirs to the gate.
      toMates = rest - Math.ceil(rest * CREW_SHARE);
      rest -= toMates;
    }
    const toDock = Math.min(rest, DOCK_CAP - ls.dock);
    if (stray && toStray) stray.hoard[l.good] = (stray.hoard[l.good] ?? 0) + toStray;
    if (toStore) ctx.addGoods(l.good, toStore);
    if (toMates) {
      s.gate[l.good] = (s.gate[l.good] ?? 0) + toMates;
      s.crewCredits[l.holder!] = (s.crewCredits[l.holder!] ?? 0) + toMates * gatePay(st, s, l.good);
    }
    ls.dock += toDock;
    const made = toStray + toStore + toDock + toMates;
    s.ledger.made += made;
    ls.lastMade = made;
    // Company lines sell what they do not keep to the gate.
    if (l.holder === null && ls.dock > COMPANY_DOCK_KEEP) {
      s.gate[l.good] = (s.gate[l.good] ?? 0) + ls.dock - COMPANY_DOCK_KEEP;
      ls.dock = COMPANY_DOCK_KEEP;
    }
    if (l.holder && made > 0) ctx.emit(EV.lineOutput, { lineId: l.id, good: l.good, crates: made, crewId: l.holder, stray: toStray, toStore, toDock, toMates });
  }
  // The crusher and the brine wells are the Company's, open to everyone.
  const grit = Math.round(CRUSHER_OUT * ctx.mod(MOD.companyOutput, 1));
  s.gate.grit += grit;
  const coolant = Math.round(WELLS_OUT * ctx.mod(MOD.wellsOutput, 1));
  s.wells += coolant;
  s.ledger.raw += grit + coolant;
  if (s.wells > WELLS_CAP) { s.gate.coolant += s.wells - WELLS_CAP; s.wells = WELLS_CAP; }
  // The Company's own cart sets out from the gate each whistle and brings its short bins up to a shift's feed,
  // nearest district first, for as many holds as it carries. What it does not reach is left to the hauliers.
  let cart = CART_HOLDS * HOLD;
  const co = st.lines.filter((l) => l.holder === null).sort((a, b) => posOf(st, a.district) - posOf(st, b.district) || (a.id < b.id ? -1 : 1));
  for (const l of co) for (const g of RECIPE[l.good]) {
    const ls = s.lines[l.id]!;
    // The cart takes only what the gate holds over its mark, so the gate is never stripped of a good.
    const n = Math.min(FEED - (ls.bin[g] ?? 0), cart, (s.gate[g] ?? 0) - GATE_TARGET);
    if (n <= 0) continue;
    s.gate[g] -= n; ls.bin[g] = (ls.bin[g] ?? 0) + n; cart -= n;
  }
  // The gate ships a share of its stock out of the works.
  for (const g of GOODS) {
    const n = Math.floor((s.gate[g] ?? 0) * SHIP_SHARE);
    s.gate[g] -= n; s.ledger.shipped += n;
  }
}

function tally(ctx: Ctx): void {
  const s = slice(ctx);
  for (const l of ctx.state.lines) {
    const ls = s.lines[l.id]!;
    if (ls.dock < HOLD) ls.e++;
    if (ls.dock >= DOCK_CAP - 10) ls.f++;
    const ins = RECIPE[l.good];
    if (ins.some((g) => (ls.bin[g] ?? 0) < FEED)) ls.bs++;
    if (ins.length && ins.every((g) => (ls.bin[g] ?? 0) >= BIN_CAP - 10)) ls.bf++;
  }
}

/**
 * Work out the schedule for the week after `week` from what the docks and bins have done so far, starting from `from`,
 * the rates in force in `week`. Changes nothing.
 */
function reckon(ctx: Ctx, s: TradeSlice, from: Table, week: number): Posting {
  const st = ctx.state;
  const n = SHIFTS_PER_WEEK;
  const post: Posting = { week: week + 1, table: {}, moved: {}, why: {}, moves: [] };
  for (const d of districts(st)) {
    post.table[d] = { ...from[d]! };
    const lns = st.lines.filter((l) => l.district === d);
    for (const g of GOODS) {
      const key = `${d}:${g}`;
      const cur = from[d]![g];
      const makers = lns.filter((l) => l.good === g), eaters = lns.filter((l) => RECIPE[l.good].includes(g));
      let dir = 0, why = "";
      if (makers.length) {
        const e = sum(makers.map((l) => s.lines[l.id]!.e)), f = sum(makers.map((l) => s.lines[l.id]!.f)), of = makers.length * n;
        if (e > of / 2) { dir = 1; why = `docks empty ${e} shifts of ${of}`; }
        else if (f > of / 2) { dir = -1; why = `docks full ${f} shifts of ${of}`; }
      }
      if (!dir && eaters.length) {
        const sh = sum(eaters.map((l) => s.lines[l.id]!.bs)), fu = sum(eaters.map((l) => s.lines[l.id]!.bf)), of = eaters.length * n;
        if (sh > of / 2) { dir = 1; why = `bins short ${sh} shifts of ${of}`; }
        else if (fu > of / 2) { dir = -1; why = `bins full ${fu} shifts of ${of}`; }
      }
      if (!dir) {
        const t = targetRate(st, d, g);
        if (Math.abs(t - cur) >= STEP) { dir = Math.sign(t - cur); why = "back toward the Company's mark"; }
      }
      const last = s.rates.moved[key] ?? -9;
      const nextRate = clamp(cur + dir * STEP, RATE_MIN, RATE_MAX);
      if (dir && week + 1 - last >= 2 && nextRate !== cur) {
        post.table[d]![g] = nextRate;
        post.moved[key] = week + 1;
        post.why[key] = why;
        post.moves.push(`${GOOD_LABEL[g]} in ${d} ${dir > 0 ? "up" : "down"} a step to ${nextRate}, ${why}`);
      }
    }
  }
  return post;
}

export function ratesEarly(st: WorldState): boolean { return !!st.flags?.["trade.ratesEarly"]; }
/** The town's Clerk of Works by name, when the town has one. */
function clerkOfWorks(ctx: Ctx): string | undefined {
  const tw = ctx.state.places.town as { chairs?: { clerk?: { holder?: string } } } | undefined;
  const id = tw?.chairs?.clerk?.holder;
  return id === "you" ? ctx.state.player.name : id ? ctx.resident(id)?.name : undefined;
}
/**
 * Sunday 06.00 with the Reading Room standing (the town sets `trade.ratesEarly`): the Clerk posts the schedule for the
 * week after next a day early, and Monday's posting keeps to it.
 */
export function postEarly(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), week = ctx.week();
  if (!ratesEarly(st) || ctx.day() !== 6 || ctx.whistle() !== 0 || week + 2 > WEEKS_PER_ERA || s.rates.early?.week === week + 2) return;
  const post = reckon(ctx, s, s.rates.next, week + 1);
  const clerk = clerkOfWorks(ctx);
  post.by = clerk ? `the Clerk of Works, ${clerk}` : "the Clerk of Works";
  s.rates.early = post;
  const lead = post.moves.length ? `${post.moves.length} moves. ${post.moves.slice(0, 2).join("; ")}.` : "No moves.";
  ctx.notice(`The schedule of rates for Week ${post.week} is posted a day early at the Reading Room by ${post.by}. ${lead}`, { place: "trade", cause: clerk ?? "The Clerk of Works", kind: "board" });
}

/** Monday: last week's posted schedule comes into force and next week's is posted from what the docks and bins did. */
export function postSchedule(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), week = ctx.week();
  for (const d of districts(st)) s.rates.now[d] = { ...s.rates.next[d]! };
  // A schedule the Clerk posted on Sunday stands; otherwise it is worked out now.
  const post = s.rates.early && s.rates.early.week === week + 1 ? s.rates.early : reckon(ctx, s, s.rates.now, week);
  delete s.rates.early;
  for (const d of districts(st)) s.rates.next[d] = { ...post.table[d]! };
  Object.assign(s.rates.moved, post.moved);
  Object.assign(s.rates.why, post.why);
  for (const key of Object.keys(s.rates.why)) if (!(key in post.why) && (s.rates.moved[key] ?? 0) < week) delete s.rates.why[key];
  const moves = post.moves;
  for (const l of st.lines) { const ls = s.lines[l.id]!; ls.e = 0; ls.f = 0; ls.bs = 0; ls.bf = 0; }
  // The premium is the tap: it follows what the Company paid out in premium last week, a head.
  for (const c of Object.keys(s.crewCredits)) s.crewCredits[c] = Math.round(s.crewCredits[c]! * 0.75);
  const head = Math.round((s.paidWk ?? 0) / Math.max(1, st.residents.length));
  s.paidWk = 0;
  if (head > PREMIUM_HIGH && s.premium > PREMIUM_MIN) { s.premium = Math.max(PREMIUM_MIN, s.premium - STEP); s.premiumWhy = `down a step: last week it paid ${head} a head in premium, over the Company's ${PREMIUM_HIGH}`; }
  else if (head < PREMIUM_LOW && s.premium < PREMIUM_MAX) { s.premium = Math.min(PREMIUM_MAX, s.premium + STEP); s.premiumWhy = `up a step: last week it paid ${head} a head in premium, under the Company's ${PREMIUM_LOW}`; }
  else s.premiumWhy = `held: last week it paid ${head} a head in premium`;
  s.rates.week = week;
  const lead = moves.length ? `${moves.length} moves for Week ${week + 1}. ${moves.slice(0, 2).join("; ")}.` : `No moves for Week ${week + 1}.`;
  ctx.notice(`Schedule of rates posted for Week ${week}. ${lead} Premium ${s.premium}.`, { place: "trade", cause: "The Company", kind: "board" });
  publishGate(st, s);
  ctx.emit(EV.rates, { week });
}

/** Residents whose habit is hauling make runs: feed their own lines, fill wants, sell into Company bins. */
export function simHaulers(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  const rnd = ctx.rng("trade.haulers");
  // A crew sends about two loads a shift for each line it holds (feed in, output away), and one in any case.
  // Its haulers go first; other members take a turn when it is short of haulers.
  const pool: string[] = [];
  for (const c of st.crews) {
    if (c.id === st.player.crewId) continue;
    const members = st.residents.filter((r) => r.crewId === c.id && !r.isPlayer);
    if (!members.length) continue;
    const order = [...members.filter((r) => r.habit === "hauler"), ...members.filter((r) => r.habit !== "hauler")];
    const held = st.lines.filter((l) => l.holder === c.id).length;
    const runs = Math.round((1 + 2 * held) * (0.75 + 0.5 * rnd()));
    for (let k = 0; k < runs; k++) pool.push(order[k % order.length]!.id);
  }
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j]!, pool[i]!]; }
  let told = 0;
  for (const who of pool) {
    let best: { spec: RunSpec; q: Quote; w: number } | null = null;
    for (const spec of candidateSpecs(ctx, who)) {
      const q = quoteRun(ctx, spec, who);
      if (!q.ok || q.crates < 10) continue;
      // Residents read the board late: a want is two shifts old before they take it up. One you have exchanged stamps
      // with reads your crew's wants at once.
      const want = q.wantId ? s.wants.find((w) => w.id === q.wantId) : undefined;
      const knowsYou = want?.by === st.player.crewId && readsYou(st, who);
      if (want && !knowsYou && st.clock.shift - want.posted < 2) continue;
      if (q.favour && heldBy(s, who) >= FAVOURS_HELD_MAX) continue;
      const w = runWorth(ctx, spec, q, who);
      if (w <= 0) continue;
      const jitter = 0.85 + 0.3 * rnd();
      if (!best || (w / q.charge) * jitter > best.w) best = { spec, q, w: (w / q.charge) * jitter };
    }
    if (!best) continue;
    const q = sendRun(ctx, best.spec, who);
    if (!q.ok) continue;
    if (told < 1 && (q.wantId || rnd() < 0.15)) {
      told++;
      const tail = q.wantId ? ` for ${crewName(ctx, lineById(st, best.spec.to.slice(4))?.holder)}, at ${Math.round(q.pay / Math.max(1, q.crates))} cr a crate.` : q.feeds ? ", feeding the crew's own line." : `, ${q.pay} cr.`;
      ctx.notice(`${whoName(ctx, who)} carried ${q.label.replace(/^\d+ /, `${q.crates} `)}${tail}`, { place: "trade", cause: whoName(ctx, who) });
    }
  }
}

/**
 * The Foreman's second runs ticket, Conditions, as the ticket office publishes it while the order is in a tape reader:
 * the least a crate your Same run will sell at, or 0 when no condition is set.
 */
export function conditionRate(st: WorldState): number {
  if (!st.flags?.["order.foreman.runs.2"]) return 0;
  const v = Number(st.flags["order.foreman.runs.2.rate"]);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}
/** A road as the run book keys it: where from, the good, where to. The crates are left out. */
export function roadKey(spec: RunSpec): string { return `${spec.from}|${spec.good}|${spec.to}`; }
/** Whether you have carried this road by hand: only such a run may be made your Same run. */
export function steered(s: TradeSlice, spec: RunSpec): boolean { return (s.steered ?? []).includes(roadKey(spec)); }
/** Tape readers the ticket office has turning for other orders, read where it keeps them (`places.progress.readers`). */
export function readersElsewhere(st: WorldState): number {
  const r = (st.places?.progress as { readers?: unknown } | undefined)?.readers;
  return Array.isArray(r) ? r.length : 0;
}
export const READERS = 3;

/** What your Same run would do if pressed now, on what the docks and bins hold: go, or hold and why. */
export interface Verdict { go: boolean; q: Quote; why: string; would: number; cause?: string }
export function standingVerdict(ctx: Ctx, spec: RunSpec): Verdict {
  const st = ctx.state, s = slice(ctx);
  const q = quoteRun(ctx, spec, "you");
  // What a full hold would make at the posted rate, for the note on a held press.
  let would = 0;
  if (spec.to.startsWith("bin:")) {
    const l = lineById(st, spec.to.slice(4));
    if (l && l.holder === null) {
      const src = spec.from.startsWith("dock:") ? lineById(st, spec.from.slice(5)) : undefined;
      const traced = spec.from === "gate" || spec.from === "wells" || (!!src && src.holder === null);
      const cost = spec.from === "gate" ? gateBuy(st, s, spec.good) : spec.from === "wells" ? rate(s, wellsDistrict(st), "coolant")
        : src && src.holder === null ? rate(s, src.district, spec.good) : 0;
      const local = src ? src.district === l.district : spec.from === "wells" && wellsDistrict(st) === l.district;
      would = Math.max(0, Math.min(HOLD, spec.crates) * (rate(s, l.district, spec.good) + (local ? 0 : traced ? s.premium : OWN_PREMIUMS * s.premium) - cost));
    }
  }
  const time = ctx.when(st.clock.shift).split(", ").pop();
  const least = Math.min(10, spec.crates);
  const binLs = spec.to.startsWith("bin:") ? s.lines[spec.to.slice(4)] : undefined;
  const first = binLs?.by && binLs.by.good === spec.good && st.clock.shift - binLs.by.shift <= 1 ? binLs.by.who : undefined;
  const reached = first ? `: ${whoName(ctx, first)}'s run reached it first` : "";
  const cause = first ? whoName(ctx, first) : undefined;
  const Dst = dstLabel(ctx, spec.to).replace(/^t/, "T"), Src = srcLabel(ctx, spec.from).replace(/^t/, "T");
  if (!q.ok || q.crates < least) {
    const have = binLs?.bin[spec.good] ?? 0;
    if (binLs && BIN_CAP - have < least) return { go: false, q, would, cause, why: `${Dst} was full by ${time}${reached}.` };
    if (spec.from.startsWith("dock:") && (s.lines[spec.from.slice(5)]?.dock ?? 0) < least) return { go: false, q, would, why: `${Src} was empty at ${time}: ${s.lines[spec.from.slice(5)]?.dock ?? 0} crates there.` };
    if (spec.from === "store" && (st.player.store[spec.good] ?? 0) < least) return { go: false, q, would, why: `Your store held ${st.player.store[spec.good] ?? 0} ${GOOD_LABEL[spec.good]} at ${time}.` };
    return { go: false, q, would, why: `${q.why ?? "Held"}.` };
  }
  // Conditions: the run sells only at or above the rate the resident set on the Foreman's second ticket.
  const floor = conditionRate(st);
  if (floor && !q.feeds && spec.to !== "store") {
    const unit = Math.floor(q.pay / Math.max(1, q.crates));
    if (unit < floor) {
      const stood = q.bin ? `${Dst} held ${q.bin.have} by ${time}${reached}. ` : "";
      return { go: false, q, would, cause, why: `${stood}It would sell at ${unit} cr a crate, under the ${floor} cr your condition asks.` };
    }
  }
  return { go: true, q, would, why: "" };
}

/**
 * Same run, the Foreman's first ticket, given to everyone: the saved run sent again with one press, at the charge it
 * costs by hand. Nothing goes at the whistle. A press that finds the run cannot go (its dock empty, its bin full, or
 * under the rate a Conditions ticket asks) spends nothing and is entered as missed, with what a full hold would have
 * made at the posted rate.
 */
export function sameRun(ctx: Ctx): { ok: boolean; why: string; q?: Quote } {
  const s = slice(ctx), so = s.standing;
  if (!so) return { ok: false, why: "No run is saved as your Same run." };
  const v = standingVerdict(ctx, so.spec);
  if (!v.go) {
    so.missed = (so.missed ?? 0) + 1; so.lost = (so.lost ?? 0) + v.would; so.streak = (so.streak ?? 0) + 1;
    so.held = v.why + (v.would > 0 ? ` A full hold at the posted rate would have made ${v.would} cr.` : "");
    so.heldAt = ctx.state.clock.shift;
    return { ok: false, why: `Held. ${so.held} It spent no charge.`, q: v.q };
  }
  if (ctx.state.player.charge < v.q.charge) return { ok: false, why: `It needs ${v.q.charge} charge and you have ${ctx.state.player.charge}.`, q: v.q };
  const r = sendRun(ctx, so.spec, "you", { standing: true });
  if (!r.ok) return { ok: false, why: r.why ?? "Refused", q: r };
  so.sent++; so.held = ""; so.streak = 0; so.earned = (so.earned ?? 0) + r.net; so.last = ctx.state.clock.shift;
  return { ok: true, why: "", q: r };
}
/** Make a run your Same run. It must be a road you have carried by hand, and it takes a tape reader. Returns an error line or null. */
export function setSameRun(ctx: Ctx, spec: RunSpec): string | null {
  const s = slice(ctx);
  if (!steered(s, spec)) return "Carry this run by hand once first: a run is saved only after it has been steered.";
  if (!s.standing && readersElsewhere(ctx.state) >= READERS) return `All ${READERS} tape readers are turning at the ticket office. Take an order off one first.`;
  s.standing = { spec: { ...spec }, set: ctx.state.clock.shift, sent: 0, held: "", missed: 0, lost: 0, earned: 0 };
  return null;
}

/** What the docks, bins, gate and wells held at a whistle, after the town's hauliers had been: what a standing order found. */
export interface Snapshot { shift: number; dock: Record<string, number>; bin: Record<string, Partial<Record<Good, number>>>; gate: Record<Good, number>; wells: number }
function snapshot(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  const h: Snapshot = { shift: st.clock.shift, dock: {}, bin: {}, gate: { ...s.gate }, wells: s.wells };
  for (const l of st.lines) { const ls = s.lines[l.id]!; h.dock[l.id] = ls.dock; h.bin[l.id] = { ...ls.bin }; }
  s.hist = [...(s.hist ?? []), h].slice(-HIST);
}
/** Whistles of stock kept for trying a standing order against. */
export const HIST = 6;
/**
 * Try a run as a standing order against the last whistles as they were: how often it would have gone, what it would
 * have made at today's rates, and why it would have held. Changes nothing.
 */
export function backtest(ctx: Ctx, spec: RunSpec): { n: number; went: number; net: number; charge: number; rows: { shift: number; go: boolean; net: number; why: string }[] } {
  const st = ctx.state, s = slice(ctx);
  const out = { n: 0, went: 0, net: 0, charge: 0, rows: [] as { shift: number; go: boolean; net: number; why: string }[] };
  const keep = { gate: { ...s.gate }, wells: s.wells, lines: Object.fromEntries(st.lines.map((l) => [l.id, { dock: s.lines[l.id]!.dock, bin: { ...s.lines[l.id]!.bin }, by: s.lines[l.id]!.by }])) };
  try {
    for (const h of s.hist ?? []) {
      s.gate = { ...h.gate }; s.wells = h.wells;
      for (const l of st.lines) { const ls = s.lines[l.id]!; ls.dock = h.dock[l.id] ?? ls.dock; ls.bin = { ...(h.bin[l.id] ?? ls.bin) }; delete ls.by; }
      const v = standingVerdict(ctx, spec);
      out.n++;
      if (v.go) { out.went++; out.net += v.q.net; out.charge += v.q.charge; }
      out.rows.push({ shift: h.shift, go: v.go, net: v.go ? v.q.net : 0, why: v.why.replace(/ by \d\d\.\d\d| at \d\d\.\d\d/, "") });
    }
  } finally {
    s.gate = keep.gate; s.wells = keep.wells;
    for (const l of st.lines) { const ls = s.lines[l.id]!, k = keep.lines[l.id]!; ls.dock = k.dock; ls.bin = k.bin; if (k.by) ls.by = k.by; else delete ls.by; }
  }
  return out;
}

export function onWhistle(ctx: Ctx): void {
  const s = slice(ctx);
  produce(ctx);
  postWants(ctx);
  for (const l of ctx.state.lines) { const ls = s.lines[l.id]; if (ls) ls.got = 0; }
  simHaulers(ctx);
  for (const l of ctx.state.lines) { const ls = s.lines[l.id]; if (ls) { ls.oth = [...(ls.oth ?? []), ls.got ?? 0].slice(-6); ls.got = 0; } }
  favoursTick(ctx);
  // Nothing of yours goes at the whistle: Same run waits for your press.
  snapshot(ctx);
  tally(ctx);
  postEarly(ctx);
  publishGate(ctx.state, s);
  // Bins of your crew's lines running out.
  const st = ctx.state;
  for (const l of st.lines) {
    if (l.holder !== st.player.crewId) continue;
    const ls = s.lines[l.id]!;
    const short = RECIPE[l.good].filter((g) => (ls.bin[g] ?? 0) < FEED);
    if (short.length && ls.fed) ctx.notice(`${l.id} bin: ${short.map((g) => GOOD_LABEL[g]).join(" and ")} for less than a shift. Half output from the next whistle.`, { place: "trade", cause: "your line" });
  }
}

/** The Audit: favours stand, everything else is the new era's. */
export function onAudit(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  s.ledger.out += storeTotal(st);
  for (const d of districts(st)) for (const g of GOODS) { s.rates.now[d]![g] = targetRate(st, d, g); s.rates.next[d]![g] = s.rates.now[d]![g]; }
  s.rates.moved = {}; s.rates.why = {};
  delete s.rates.early;
  s.premium = PREMIUM_START; s.premiumWhy = "the opening premium";
  s.wants = []; s.jobs = []; s.crewCredits = {}; s.runs = [];
  // The tape readers are reissued empty: Same run comes off its reader and is set again from the run book.
  s.standing = null;
  publishGate(st, s);
}

// ---------------------------------------------------------------- reading

export function crateStocks(ctx: Ctx): number {
  const st = ctx.state, s = slice(ctx);
  let n = s.wells + sum(GOODS.map((g) => s.gate[g] ?? 0)) + storeTotal(st);
  for (const l of st.lines) { const ls = s.lines[l.id]!; n += ls.dock + sum(Object.values(ls.bin).map((x) => x ?? 0)); }
  for (const x of st.strays ?? []) n += sum(Object.values(x.hoard ?? {}).map((v) => v ?? 0));
  return n;
}

/** The best run you could send now, from what you hold or can buy, by worth per charge. */
export function bestRuns(ctx: Ctx, n = 4): { spec: RunSpec; q: Quote; w: number }[] {
  const out: { spec: RunSpec; q: Quote; w: number }[] = [];
  for (const spec of candidateSpecs(ctx, "you")) {
    const q = quoteRun(ctx, spec, "you");
    if (!q.ok) continue;
    const w = runWorth(ctx, spec, q);
    if (w > 0) out.push({ spec, q, w });
  }
  return out.sort((a, b) => b.w / b.q.charge - a.w / a.q.charge).slice(0, n);
}

export function docket(ctx: Ctx): DocketLine[] {
  const st = ctx.state, s = slice(ctx);
  const out: DocketLine[] = [];
  const fillable = boardWants(ctx).filter((b) => b.best && (b.best.spec.from === "store" || b.best.q.buy === 0));
  const top = fillable[0];
  if (top?.best) {
    out.push({
      span: "yours", text: `Want: ${top.best.q.crates} ${GOOD_LABEL[top.good]} to the ${top.lineId} bin (${crewName(ctx, top.company ? null : top.by)}), from ${srcLabel(ctx, top.best.spec.from)}`,
      pay: `${top.best.q.net} cr${top.favour ? " and a favour" : ""} for ${top.best.q.charge} charge`, go: { place: "trade", sub: `want-${top.id}` },
    });
  }
  // With nothing of your own to haul, the docket still names the best run on the board that your purse and charge will carry.
  const run = top ? undefined : boardWants(ctx).find((b) => b.best && b.best.q.ok && b.best.q.net > 0 && b.best.q.charge <= st.player.charge && b.best.q.buy + b.best.q.toll <= st.player.credits);
  if (run?.best) {
    out.push({
      span: "tonight", text: `A run: ${run.best.q.crates} ${GOOD_LABEL[run.good]} from ${srcLabel(ctx, run.best.spec.from)} to the ${run.lineId} bin${run.best.q.buy ? `, bought for ${run.best.q.buy} cr` : ""}`,
      pay: `net ${run.best.q.net} cr`, charge: run.best.q.charge, go: { place: "trade", sub: `want-${run.id}` },
    });
  }
  const docks = st.lines.filter((l) => l.holder === st.player.crewId).map((l) => ({ l, ls: s.lines[l.id]! }))
    .filter((x) => x.ls.dock >= DOCK_CAP - OUT_FED).sort((a, b) => b.ls.dock - a.ls.dock);
  if (docks[0]) {
    const { l, ls } = docks[0];
    out.push({
      span: "yours", text: `Dock ${l.id}: ${ls.dock}/${DOCK_CAP} ${GOOD_LABEL[l.good]}. ${ls.dock >= DOCK_CAP ? "The line has stopped." : "Nearly full: at the next whistle if the line is fed, a few later if not. A full dock stops the line."}`,
      pay: `${ls.dock * gatePay(st, s, l.good)} cr at the gate`, mark: true, go: { place: "trade", sub: `dock-${l.id}` },
    });
  }
  const mine = s.favours.filter((f) => f.heldBy === "you" && !f.paid && !f.call);
  if (mine.length) out.push({ span: "yours", text: `${crewName(ctx, mine[0]!.owedBy)} owes you a favour${mine.length > 1 ? ` (${mine.length} held)` : ""}`, pay: "a hold hauled, ten crates for the wall, or a guard", go: { place: "trade", sub: "favours" } });
  const owe = s.favours.filter((f) => f.owedBy === st.player.crewId && !f.paid && f.call);
  if (owe[0]) out.push({ span: "yours", text: `Called in by ${whoName(ctx, owe[0].heldBy)}: ${callText(ctx, owe[0])}, by ${ctx.when(owe[0].call!.due)}`, pay: owe[0].red ? "in red: no favour wants until paid" : "keeps your crew's name clear", mark: !!owe[0].red, go: { place: "trade", sub: "favours" } });
  // Next week's best rise.
  let rise: { d: string; g: Good; by: number } | null = null;
  for (const d of districts(st)) for (const g of GOODS) {
    const by = rate(s, d, g, "next") - rate(s, d, g);
    if (by > 0 && (!rise || by > rise.by || (by === rise.by && rate(s, d, g, "next") > rate(s, rise.d, rise.g, "next")))) rise = { d, g, by };
  }
  if (rise) out.push({ span: "week", text: `Next week: ${GOOD_LABEL[rise.g]} in District ${rise.d} up to ${rate(s, rise.d, rise.g, "next")} cr (${s.rates.why[`${rise.d}:${rise.g}`] ?? "posted"})`, pay: `${rise.by} cr more a crate, ${rise.by * HOLD} cr a hold`, go: { place: "trade", sub: "rates" } });
  // Same run: what the board pays it today. The press is in the run book.
  if (s.standing) {
    const v = standingVerdict(ctx, s.standing.spec);
    out.splice(Math.min(1, out.length), 0, v.go
      ? { span: "tonight", text: `Same run: ${v.q.label}`, pay: `net ${v.q.net} cr at today's board`, charge: v.q.charge, go: { place: "trade", sub: "book" } }
      : { span: "tonight", text: `Same run would hold today: ${specLabel(ctx, s.standing.spec)}. ${v.why}`, pay: "nothing; a held press spends no charge", go: { place: "trade", sub: "book" } });
  }
  if (s.rates.early) out.push({ span: "week", text: `Posted early at the Reading Room by ${s.rates.early.by ?? "the Clerk of Works"}: the rates for Week ${s.rates.early.week}, ${s.rates.early.moves.length ? `${s.rates.early.moves.length} moves` : "no moves"}`, pay: "a day more to plan your runs by", go: { place: "trade", sub: "rates" } });
  return out.slice(0, 6);
}

export function badge(ctx: Ctx): string | undefined {
  const n = boardWants(ctx).filter((b) => b.best && b.best.spec.from === "store").length;
  return n ? `${n} want${n === 1 ? "" : "s"}` : undefined;
}

// ---------------------------------------------------------------- the demo

/** Mid-era with stock in your store, several wants, a favour each way and a standing order set. */
export function setupDemo(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  const me = st.player.crewId;
  const others = st.crews.filter((c) => c.id !== me).map((c) => c.id);
  const ds = districts(st);
  const byId = (id: string) => st.lines.find((l) => l.id === id);
  if (!st.lines.some((l) => l.holder === me)) {
    const home = st.lines.filter((l) => l.district === ds[0]);
    for (const l of home.slice(0, 2)) { l.holder = me; l.heldSince = st.clock.shift; }
  }
  if (!st.lines.some((l) => l.holder && l.holder !== me)) {
    ds.slice(1).forEach((d, i) => {
      for (const l of st.lines.filter((x) => x.district === d).slice(0, 2)) { l.holder = others[i % others.length] ?? null; l.heldSince = st.clock.shift; }
    });
  }
  const add: Partial<Record<Good, number>> = { plate: 30, grit: 40, coolant: 20, windings: 12, lenses: 6 };
  for (const [g, n] of Object.entries(add) as [Good, number][]) { ctx.addGoods(g, n); s.ledger.in += n; }
  for (const l of st.lines) {
    const ls = s.lines[l.id]!;
    if (l.holder === me) { s.ledger.in += 90 - ls.dock; ls.dock = 90; }
    else if (l.holder) for (const g of RECIPE[l.good]) { s.ledger.in += 10 - (ls.bin[g] ?? 0); ls.bin[g] = 10; }
  }
  postWants(ctx);
  // A favour held by you, and one your crew owes that has been called in.
  const debtor = others[1] ?? others[0];
  if (debtor && !s.favours.some((f) => f.heldBy === "you")) s.favours.push({ id: newId(s, "f"), owedBy: debtor, heldBy: "you", earned: "20 coolant to a bin", shift: st.clock.shift - 5 });
  const theirLine = st.lines.find((l) => l.holder && l.holder !== me && RECIPE[l.good].length);
  const lenderCrew = theirLine?.holder ?? others[0];
  const lender = st.residents.find((r) => r.crewId === lenderCrew && !r.isPlayer);
  if (lender && !s.favours.some((f) => f.owedBy === me)) {
    s.favours.push({ id: newId(s, "f"), owedBy: me, heldBy: lender.id, earned: "20 grit to your bin", shift: st.clock.shift - 9,
      call: { service: "haul", due: st.clock.shift + 12, at: st.clock.shift - 2, lineId: theirLine?.id, good: theirLine ? RECIPE[theirLine.good][0] : "grit" } });
  }
  if (theirLine && !s.jobs.length) {
    s.jobs.push({ id: newId(s, "j"), crewId: theirLine.holder!, kind: "guard", lineId: theirLine.id, posted: st.clock.shift, until: st.clock.shift + 9 });
    s.jobs.push({ id: newId(s, "j"), crewId: others[2] ?? others[0]!, kind: "lend", good: "grit", qty: 10, posted: st.clock.shift, until: st.clock.shift + 9 });
  }
  // A run book and a Same run, each carried by hand once before: the best plate run from your store today, a feed
  // run, and a dock to the gate.
  const plateRun = bestRuns(ctx, 60).find((o) => o.spec.from === "store" && o.spec.good === "plate");
  const ownDock = st.lines.find((l) => l.holder === me && l.good === "plate") ?? st.lines.find((l) => l.holder === me);
  const feedBin = st.lines.find((l) => l.holder === me && RECIPE[l.good].includes("grit"));
  const dockRun: RunSpec | null = ownDock ? { from: `dock:${ownDock.id}`, good: ownDock.good, crates: HOLD, to: "gate" } : null;
  if (!s.book.length) {
    if (plateRun) s.book.push({ ...plateRun.spec });
    if (feedBin) s.book.push({ from: "gate", good: "grit", crates: HOLD, to: `bin:${feedBin.id}` });
    if (dockRun) s.book.push(dockRun);
  }
  s.steered = [...new Set([...(s.steered ?? []), ...s.book.map(roadKey)])].slice(-40);
  const standingSpec = dockRun ?? plateRun?.spec;
  if (!s.standing && standingSpec) s.standing = { spec: { ...standingSpec }, set: st.clock.shift, sent: 0, held: "", missed: 0, lost: 0, earned: 0 };
  if (!s.runs.length) {
    if (plateRun) s.runs.push({ shift: Math.max(0, st.clock.shift - 1), label: plateRun.q.label, crates: plateRun.q.crates, charge: plateRun.q.charge, net: plateRun.q.net, exp: plateRun.q.sched });
    s.runs.push({ shift: Math.max(0, st.clock.shift - 2), label: "20 windings from your store to the gate", crates: 20, charge: 7, net: 20 * gatePay(st, s, "windings") });
  }
  void byId;
  s.demoAt = st.clock.shift;
}
