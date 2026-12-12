/**
 * Trade on the working floors under the day sheet (docs/works-book/src/visit.md, with neighbours.md): a machine does one
 * job a shift, a hold is two crates, and every posting in the town is settled at its whistle in the order of call.
 * Production, docks and bins, the schedule of rates, the Company's tickets, crews' docks, wants, favours, gifts, the
 * gate. DOM-free; runs under Node.
 *
 * What trade settles: postings with `by: "trade"` of kind "company" (a Company ticket), "crew" (feed a crew line or
 * carry off its dock), "want" (carry on a neighbour's want, or pay a favour you owe) and "guard". The town settles its
 * own "town" postings; trade only posts them for understudies and shows the town's offer.
 */
import { EV, MOD } from "../../core/keys";
import {
  GOODS, GOOD_LABEL, HOLD, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, WEEKS_PER_ERA,
  type Ctx, type DocketLine, type Good, type Posting as Box, type WorksLine, type WorldState,
} from "../../core/types";

export { HOLD };

// ---------------------------------------------------------------- the numbers

/**
 * A line makes 2 crates a shift fed and 1 unfed, and eats 1 crate of each input every third fed shift, so a hold of feed
 * keeps it fed six shifts and adds six crates (tuned against visit.md's targets; the part's starting figure was every
 * second shift, which made a hold of feed worth one and a half Company tickets).
 */
export const OUT_FED = 2;
export const OUT_UNFED = 1;
export const FEED = 1;
export const EAT_EVERY = 3;
/** Ordinal words for the view: "every third shift". */
export const NTH = ["", "", "second", "third", "fourth", "fifth", "sixth"];
/** A dock holds 12 and a full dock stops its line; a bin holds 4. */
export const DOCK_CAP = 12;
export const BIN_CAP = 4;
export const STEP = 3;
export const RATE_MIN = 21;
export const RATE_MAX = 45;
/** The premium on a Company ticket, over a crate's rate. It follows what the Company paid out in premium a head last week. */
export const PREMIUM_START = 9;
export const PREMIUM_MIN = 9;
export const PREMIUM_MAX = 18;
export const PREMIUM_HIGH = 60;
export const PREMIUM_LOW = 25;
/**
 * A bin with less than a hold in it pays this many premiums a crate on the short ticket: about 54 cr against the next
 * ticket's 34 cr, as visit.md's sheet prints them. Three made a fresh look at the sheet worth more than a day's boxes.
 */
export const SHORT_PREMIUMS = 2;
/** Credits a crate for each junction another crew holds that a load crosses. Paid into the town's chest. */
export const TOLL = 2;
/**
 * The Company always has carriage at the gate, at a day rate a hold: no machine is without work. Keeper four (R9): a box
 * left open is worked on the Company's waybill at the call, so every lit lamp in the town draws on the Company's work at
 * every whistle; its waybills ran out at about fifteen a whistle in week 1 and two or three in week 5, and an open box
 * earned 20 to 25 cr. The day rate is the ordinary wage now, about the book's 45 cr a shift: 40 cr a hold (was 20).
 */
export const GATE_CARRIAGE = 40;
/** A Company dock ticket, a hold off its dock to the gate: this and so much a district out from the gate. */
export const DOCK_TICKET = 31;
export const DOCK_STEP = 3;
/** Tickets a Company dock prints at a whistle, at most. */
export const DOCK_TICKETS = 3;
export const GATE_TARGET = 30;
/** What the Company reckons raw goods cost at its own works. */
export const RAW_WORKS_RATE = 22;
export const CRUSHER_OUT = 6;
export const WELLS_OUT = 6;
export const WELLS_CAP = 12;
export const SHIP_SHARE = 0.12;
export const GATE_FLOOR = 16;
/** The Company's own cart: holds a whistle to a Company bin standing empty, or off a Company dock standing full. */
export const CART_HOLDS = 2;
/** A favour is owed by the resident who asked for the help: one posting. A resident owes two at most and holds five. */
export const FAVOURS_HELD_MAX = 5;
export const FAVOURS_OWED_MAX = 2;
/** A crew's want hires one posting: one hold, at the rate, a premium and this over, a crate. */
export const WANT_PREMIUMS = 1;
export const WANT_OVER = 4;
export const WANT_SHIFTS = 6;
/** An understudy puts up a want's credits only while this much is left in its purse afterwards. */
export const WANT_PURSE_KEPT = 0;
/** The Company takes up only what has stood two whistles untaken: its carters fill a crew's want that old, and no younger. */
export const CARTER_WAIT = 2;
/**
 * R8: a want for a hold home waits five whistles for the carters, so that neighbours who look in at a later whistle have
 * the first call on it (at three, the carters brought 21 of 22 a pinned resident posted); it stands one whistle more.
 */
export const CARTER_WAIT_HOME = 5;
/**
 * Made goods by a neighbour or by a box (the depth report's third rule): the carters bring a want for a hold home of
 * grit or coolant only. A want for a hold home of a made good stands this many whistles for neighbours, and its credits
 * come back if nobody carries it. The box off a Company dock stays the sure way.
 */
export const HOME_WANT_STANDS = 9;
/**
 * An understudy who looks in and can carry a neighbour's want for a hold home of a made good takes it at this chance,
 * leaned by how it stands toward the wanter (ctx.lean): 3 in 10 from a stranger, about 4 in 10 from a crew-mate. At 2 in 10
 * a town of 24 left a pinned room standing 30 whistles and more; at 3 in 10 every room was fitted, 9 to 15 whistles a room.
 */
export const HOME_TAKE = 0.3;
/**
 * For the measuring scripts only: `made` false is the rule the third rule replaced (the carters bring any good home in
 * five whistles; no crates are the town's), `chalk` false reads no chalk on any dock. The game never changes these.
 */
export const DAY_TUNE: { made: boolean; chalk: boolean } = { made: true, chalk: true };
export const CARTER_HOLDS = 3;
/** A resident may give three holds a week to residents outside their crew. */
export const GIFT_WEEK = 3 * HOLD;
/** What a resident reckons a favour worth when choosing whether to carry for it. */
export const FAVOUR_WORTH = 60;
/** Kept for readers of the old split: a quarter is one of a crew of four. The dock is not split now. */
export const CREW_SHARE = 0.25;
/** Nothing a line makes comes home by itself. */
export const SHARE_TO_STORE = 0;
/**
 * What a Company bin pays a crate of a resident's own crates, over the gate's price (keeper three, ruling R1a). A crew's
 * crates sold the same shift at a Company bin net about a waybill (1.0 to 1.15), so the worth of a crew's line is its
 * crates and what they do, never a better wage. The bin's rate and half a premium, as before, made it 1.57 to 1.64.
 */
export const OWN_OVER = 5;
/** Crates a hold of feed adds to a line: the shifts it keeps the line fed, times what feeding adds a shift. */
export const FEED_ADDS = (EAT_EVERY * HOLD / FEED) * (OUT_FED - OUT_UNFED);
export const STORE_PER_MEMBER = 12;
/** Crates carried home are reckoned at this much of the gate's price when the crew's offer picks where a hold goes: a sale first. */
export const HOME_WORTH = 0.7;

export const RECIPE: Record<Good, Good[]> = {
  grit: [], coolant: [], plate: ["grit"], windings: ["plate"], cells: ["windings", "coolant"], lenses: ["grit", "coolant"], toolsteel: ["plate", "cells"],
};
export const RAW: Good[] = ["grit", "coolant"];
export const SCARCE: Good[] = ["lenses", "toolsteel"];

/** What a Company bin pays a crate landing on `have`: short under a hold, the rate and a premium above. */
export function binCratePay(r: number, premium: number, have: number): number {
  return have < HOLD ? r + SHORT_PREMIUMS * premium : r + premium;
}
export function binState(have: number): "short" | "wanted" | "full" { return have < HOLD ? "short" : have < BIN_CAP ? "wanted" : "full"; }

// ---------------------------------------------------------------- state

export interface LineSt {
  dock: number;
  bin: Partial<Record<Good, number>>;
  /** This week's tallies: shifts the dock stood empty / full, shifts the bin ran short / stood full. */
  e: number; f: number; bs: number; bf: number;
  /** Fed shifts since it last ate. */
  half: number;
  /** The shift each input's bin went empty and has stood empty since: the Company's cart waits two whistles on it. */
  empty?: Partial<Record<Good, number>>;
  guardUntil?: number;
  lastMade: number;
  fed: boolean;
  /** The last load another machine put in this bin. */
  by?: { who: string; shift: number; good: Good; n: number };
}
/**
 * A crew's want: one hold to one of its bins, for credits or for a favour the asker will owe. Or (keeper four, ruling
 * R8) a resident's want for a hold carried home to their store, `home` set and `lineId` "home": for credits only, put up
 * with the Company, carried by any neighbour who has the crates or by the Company's carters once it has stood two
 * whistles untaken.
 */
export interface Want {
  id: string;
  by: string;
  /** The line whose bin it fills, or "home" for a hold carried to the asker's store. */
  lineId: string;
  home?: boolean;
  good: Good;
  qty: number;
  got: number;
  /** Credits for the hold. 0 for a favour want. */
  price: number;
  favour: boolean;
  /** The resident who asked (a favour want, or a want you posted). */
  who?: string;
  /** Credits the asker put up with the Company when posting; returned if it lapses. */
  escrow?: number;
  posted: number;
  until: number;
}
export type Service = "haul" | "guard";
export const SERVICE_LABEL: Record<Service, string> = {
  haul: "A hold of feed carried to your crew's line",
  guard: "A machine standing guard at your crew's line for a shift",
};
/** A debt of one posting between two residents. It stays between them: it is never signed over to a third. */
export interface Favour {
  id: string;
  owedBy: string;
  heldBy: string;
  earned: string;
  shift: number;
  call?: { service: Service; due: number; at: number; lineId?: string; good?: Good };
  paid?: number;
  paidBy?: string;
  gift?: boolean;
  red?: boolean;
  /** Absolute whistle the debtor's lamp was found out: frozen until it is lit again. */
  frozen?: number;
  /** The era at whose Audit it lapsed, the debtor's lamp still out. */
  lapsed?: number;
}
export interface Gift { from: string; to: string; good: Good; n: number; at: number; week: number }
export interface Cart { want: string; lineId: string; crew: string; good: Good; n: number; posted: number; at: number }
/** What a posting came to at its whistle, for the report and the check. */
export interface Done { who: string; at: number; kind: string; label: string; net: number; place: number; note?: string }
export interface RunSpec { from: string; good: Good; crates: number; to: string }
type Table = Record<string, Record<Good, number>>;
/** A schedule worked out for the week after `week`. */
export interface Posting { week: number; table: Table; moved: Record<string, number>; why: Record<string, string>; moves: string[]; by?: string }
export interface Stocktake { lineId: string; by: string; crew: string; at: number; until: number }
export const STOCKTAKE_SHIFTS = 3;

export interface TradeSlice {
  v: number;
  lines: Record<string, LineSt>;
  wells: number;
  gate: Record<Good, number>;
  rates: {
    week: number; now: Table; next: Table; moved: Record<string, number>; why: Record<string, string>;
    gate?: Record<Good, number>; bin?: Record<Good, number>; early?: Posting;
  };
  premium: number;
  premiumWhy: string;
  paidWk?: number;
  wants: Want[];
  favours: Favour[];
  tolls: Record<string, number>;
  /**
   * Gone: every resident's crates are in their own store (ctx.held/stock/unstock), and credits in their own purse
   * (ctx.purse/credit/debit). Kept empty, and read by nothing, for older scripts that still name it.
   */
  yards: Record<string, Partial<Record<Good, number>>>;
  gifts: Gift[];
  carts: Cart[];
  /** The last whistle's postings as settled, and yours of the last few whistles. */
  done: Done[];
  mine: Done[];
  ledger: { made: number; raw: number; eaten: number; shipped: number; out: number; in: number };
  nextId: number;
  demoAt?: number;
  stocktakes?: Stocktake[];
  /** Same run is gone (the day sheet does that work); never set, kept for older readers. */
  standing?: { sent: number; missed?: number } | null;
  /** How each want ended, and at which absolute whistle, for PASSED (the last 40). */
  wantLog?: WantEnd[];
  /** The week (absolute whistle over SHIFTS_PER_WEEK) each understudy last sent a hold unasked. */
  unasked?: Record<string, number>;
}
export interface WantEnd { id: string; by: string; who?: string; lineId: string; good: Good; qty: number; end: "filled" | "lapsed" | "carters"; filler?: string; at: number }
function logWant(ctx: Ctx, w: Want, end: WantEnd["end"], filler?: string): void {
  const s = slice(ctx);
  s.wantLog = [...(s.wantLog ?? []), { id: w.id, by: w.by, ...(w.who ? { who: w.who } : {}), lineId: w.lineId, good: w.good, qty: w.qty, end, ...(filler ? { filler } : {}), at: nowAbs(ctx.state) }].slice(-40);
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const zeroGoods = (n = 0) => Object.fromEntries(GOODS.map((g) => [g, n])) as Record<Good, number>;

// ---------------------------------------------------------------- geography and names

export function districts(st: WorldState): string[] {
  const out: string[] = [];
  for (const l of st.lines ?? []) if (!out.includes(l.district)) out.push(l.district);
  return out;
}
export function posOf(st: WorldState, d: string): number { return districts(st).indexOf(d) + 1; }
export function wellsDistrict(st: WorldState): string { const ds = districts(st); return ds[ds.length - 1] ?? "23"; }
export function homeDistrict(st: WorldState, crewId: string): string {
  const ds = districts(st);
  const i = Math.max(0, st.crews.findIndex((c) => c.id === crewId));
  return ds[i % Math.max(1, ds.length)] ?? ds[0] ?? "7";
}
export function lineById(st: WorldState, id: string): WorksLine | undefined { return st.lines.find((l) => l.id === id); }
export function crewName(ctx: Ctx, id: string | null | undefined): string {
  if (!id || id === "company") return "the Company";
  return ctx.crew(id)?.name ?? id;
}
export function whoName(ctx: Ctx, who: string): string {
  if (who === "you") return ctx.state.player.name;
  const r = ctx.resident(who);
  return r ? `${r.name} (${crewName(ctx, r.crewId)})` : who;
}
/** A name at the head of a sentence: "You" for the person, a resident's name as they sign it. */
export function NameOf(ctx: Ctx, who: string): string { return who === "you" ? "You" : nameOf(ctx, who); }
export function nameOf(ctx: Ctx, who: string): string { return who === "you" ? "you" : ctx.resident(who)?.name ?? who; }
export function crewOf(ctx: Ctx, who: string): string { return who === "you" ? ctx.state.player.crewId : ctx.resident(who)?.crewId ?? "crew?"; }
export function mates(ctx: Ctx, a: string, b: string): boolean { return a !== b && crewOf(ctx, a) === crewOf(ctx, b); }
export function nowAbs(st: WorldState): number { return (st.clock.era - 1) * SHIFTS_PER_ERA + st.clock.shift; }
/** The era-relative shift of an absolute whistle. */
export function relShift(at: number): number { return ((at % SHIFTS_PER_ERA) + SHIFTS_PER_ERA) % SHIFTS_PER_ERA; }
/** "14.00" or "WED 06.00" for an absolute whistle, as the sheet heads its boxes. */
export function boxHead(ctx: Ctx, at: number): string {
  const s = relShift(at), today = ctx.day(relShift(nowAbs(ctx.state) + 1));
  const [day, time] = ctx.when(s).split(", ").slice(2).join(" ").split(" ");
  return ctx.day(s) === today ? time! : `${day!.slice(0, 3).toUpperCase()} ${time}`;
}

export interface Junction { i: number; a: string; b: string; holder: string | null }
/** A junction between neighbouring districts is held by the crew holding most of the six lines either side (two at least). */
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

export function freshSlice(st: WorldState): TradeSlice {
  const s: TradeSlice = {
    v: 3, lines: {}, wells: WELLS_CAP / 2, gate: { ...zeroGoods(6), grit: GATE_TARGET, coolant: GATE_TARGET },
    rates: { week: 1, now: {}, next: {}, moved: {}, why: {} }, premium: PREMIUM_START, premiumWhy: "the opening premium",
    wants: [], favours: [], tolls: {}, yards: {}, gifts: [], carts: [], done: [], mine: [],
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
function newLineSt(l: WorksLine): LineSt {
  const bin: Partial<Record<Good, number>> = {};
  for (const g of RECIPE[l.good]) bin[g] = HOLD;
  return { dock: 2 * HOLD, bin, e: 0, f: 0, bs: 0, bf: 0, half: 0, lastMade: 0, fed: true };
}
export function slice(ctx: Ctx): TradeSlice {
  let s = ctx.place<TradeSlice>("trade", () => freshSlice(ctx.state));
  // A save from before the day sheet is thrown away: the quantities are another scale.
  if (s.v !== 3) { Object.assign(s, freshSlice(ctx.state)); s = ctx.state.places.trade as TradeSlice; }
  for (const l of ctx.state.lines ?? []) if (!s.lines[l.id]) s.lines[l.id] = newLineSt(l);
  for (const d of districts(ctx.state)) {
    if (!s.rates.now[d]) s.rates.now[d] = Object.fromEntries(GOODS.map((g) => [g, targetRate(ctx.state, d, g)])) as Record<Good, number>;
    if (!s.rates.next[d]) s.rates.next[d] = { ...s.rates.now[d]! };
  }
  if (!s.rates.gate || !s.rates.bin) publishGate(ctx.state, s);
  return s;
}
function newId(s: TradeSlice, p: string): string { return `${p}${s.nextId++}`; }

export function storeBonus(st: WorldState): number {
  const v = Number(st.flags?.["town.storeBonus"] ?? 0);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}
/** What a resident's store holds at most: so much a member of their crew, and the attic's bonus for the person's house. */
export function storeCap(st: WorldState, who = "you"): number {
  const crewId = who === "you" ? st.player.crewId : st.residents.find((r) => r.id === who)?.crewId;
  const crew = st.crews.find((c) => c.id === crewId);
  return STORE_PER_MEMBER * Math.max(1, crew?.members.length ?? 1) + (who === "you" ? storeBonus(st) : 0);
}
export function storeTotal(st: WorldState): number { return sum(GOODS.map((g) => st.player.store[g] ?? 0)); }
/** Crates in any resident's store. */
export function storeOf(ctx: Ctx, who: string): number { return sum(GOODS.map((g) => ctx.held(who, g))); }

// ---------------------------------------------------------------- the town's crates in a resident's store
/**
 * A hold bought on the town's posting, or carried home off a dock chalked HOME FOR THE TOWN, is the town's: it may be
 * placed on the scheme, loaded on the train or handed back at the gate's price, and goes into no room, gift, feed or
 * want. The count of a resident's crates that are the town's is kept in the shared flags (`town.held.<who>.<good>`),
 * where the town reads it too; it never counts more than the store holds.
 */
export const townKey = (who: string, g: Good) => `town.held.${who}.${g}`;
export function townHeld(ctx: Ctx, who: string, g: Good): number {
  if (!DAY_TUNE.made) return 0;
  const v = Number(ctx.state.flags?.[townKey(who, g)] ?? 0);
  return Math.max(0, Math.min(Number.isFinite(v) ? Math.floor(v) : 0, ctx.held(who, g)));
}
/** Crates of `g` in `who`'s store that are their own to use as they like. */
export function freeHeld(ctx: Ctx, who: string, g: Good): number { return ctx.held(who, g) - townHeld(ctx, who, g); }
export function markTown(ctx: Ctx, who: string, g: Good, n: number): void {
  const next = townHeld(ctx, who, g) + n;
  const k = townKey(who, g);
  if (next > 0) ctx.state.flags[k] = Math.min(next, ctx.held(who, g)); else delete ctx.state.flags[k];
}
/** After crates of `g` left `who`'s store: the town's count never stands above what is left. */
function trimTown(ctx: Ctx, who: string, g: Good, used: number): void {
  const k = townKey(who, g);
  if (!(k in (ctx.state.flags ?? {}))) return;
  const left = Math.max(0, Math.min(Number(ctx.state.flags[k]) - used, ctx.held(who, g)));
  if (left > 0) ctx.state.flags[k] = left; else delete ctx.state.flags[k];
}

// ---------------------------------------------------------------- chalk on the dock
/**
 * The owner of a line's keeper chalks one instruction on its dock (the depth report's sixth rule): FEED (a hold to the
 * crew's lowest bin that eats it), SELL (the best Company bin or the gate), HOME FOR THE TOWN (into the carrier's store,
 * the town's crates) or LEAVE (nothing is carried off it unless a posting says so). A box left open, and an understudy's
 * carry off the crew's dock, obey it; a posting made by hand overrides it. The yard writes it to the shared flags
 * (`chalk.<line>` = "mark|crew|who|whistle"); trade only reads it. A mark chalked for another crew is void.
 */
export type Chalk = "feed" | "sell" | "town" | "leave";
export const CHALKS: Chalk[] = ["feed", "sell", "town", "leave"];
export const CHALK_LABEL: Record<Chalk, string> = { feed: "FEED", sell: "SELL", town: "HOME FOR THE TOWN", leave: "LEAVE" };
export function chalkOn(st: WorldState, l: WorksLine): { mark: Chalk; by: string; at: number } | null {
  const raw = st.flags?.[`chalk.${l.id}`];
  if (!DAY_TUNE.chalk || typeof raw !== "string" || !l.holder) return null;
  const [mark, crew, by, at] = raw.split("|");
  if (!CHALKS.includes(mark as Chalk) || crew !== l.holder) return null;
  return { mark: mark as Chalk, by: by ?? "", at: Number(at) || 0 };
}

// ---------------------------------------------------------------- rates and the gate

export function targetRate(st: WorldState, d: string, g: Good): number {
  const p = posOf(st, d);
  let dist: number;
  if (g === "grit") dist = p;
  else if (g === "coolant") dist = Math.abs(posOf(st, wellsDistrict(st)) - p);
  else {
    const makers = districts(st).filter((x) => st.lines.some((l) => l.district === x && l.good === g)).map((x) => posOf(st, x));
    dist = makers.length ? Math.min(...makers.map((m) => Math.abs(m - p))) : 3;
  }
  const eaters = st.lines.filter((l) => l.district === d && RECIPE[l.good].includes(g)).length;
  const scarce = SCARCE.includes(g) ? 6 : 0;
  return clamp(22 + 5 * Math.min(dist, 3) + 3 * eaters + scarce, RATE_MIN, RATE_MAX);
}
export function rate(s: TradeSlice, d: string, g: Good, which: "now" | "next" = "now"): number { return s.rates[which][d]?.[g] ?? 30; }
function gateRef(st: WorldState, s: TradeSlice, g: Good): number {
  if (RAW.includes(g)) return RAW_WORKS_RATE;
  const ds = districts(st);
  return ds.length ? Math.min(...ds.map((d) => rate(s, d, g))) : 30;
}
function supplyFactor(s: TradeSlice, g: Good): number { return clamp(1.15 - 0.15 * (s.gate[g] ?? 0) / GATE_TARGET, 0.85, 1.15); }
/** What the gate charges for a crate today. */
export function gateBuy(st: WorldState, s: TradeSlice, g: Good): number { return clamp(Math.round(gateRef(st, s, g) * supplyFactor(s, g)) + 2, RATE_MIN, RATE_MAX); }
/** What the gate pays for a crate today. */
export function gatePay(st: WorldState, s: TradeSlice, g: Good): number { return clamp(Math.round(0.8 * gateRef(st, s, g) * supplyFactor(s, g)), GATE_FLOOR, RATE_MAX); }
/** Published for the town: the gate's price, and the best a Company bin pays a crate. */
export function publishGate(st: WorldState, s: TradeSlice): void {
  s.rates.gate = Object.fromEntries(GOODS.map((g) => [g, gatePay(st, s, g)])) as Record<Good, number>;
  const ds = districts(st);
  s.rates.bin = Object.fromEntries(GOODS.map((g) => [g, Math.max(...ds.map((d) => rate(s, d, g)), 0) + s.premium])) as Record<Good, number>;
}
/** The town's fares cut charge; a posting costs none, so they move nothing in trade. Kept for the screen and readers. */
export function fareCauses(ctx: Ctx): string[] {
  return (ctx.state.mods ?? []).filter((m) => m.key === MOD.tram && m.value !== 1).map((m) => standingBy(ctx.state, m.cause));
}
export function standingBy(st: WorldState, name: string): string {
  const e = (st.register ?? []).find((x) => x.what === `Topped out the ${name}`);
  if (e) return `the ${name}, topped out by ${e.who}`;
  return `the ${name}`;
}
/** Stamps exchanged with a resident, read from the docket's book for other places. Trade counts none: a stamp is thanks and buys nothing. */
type Exchanged = { noted?: number; obliged?: number; commended?: number };
export function stampsWith(st: WorldState, residentId: string): number {
  const g = st.places?.goals as { stamps?: Record<string, { given?: Exchanged; got?: Exchanged }> } | undefined;
  const b = g && typeof g === "object" && g.stamps && typeof g.stamps === "object" ? g.stamps[residentId] : undefined;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
  return b && typeof b === "object" ? n(b.given?.obliged) + n(b.given?.commended) + n(b.got?.obliged) + n(b.got?.commended) : 0;
}

// ---------------------------------------------------------------- the order of call

/** The town's roll for a whistle: every resident in house order, starting one name later each whistle. */
export function callOrder(ctx: Ctx, at: number): string[] {
  const ids = ctx.state.residents.map((r) => r.id);
  const n = ids.length;
  if (!n) return [];
  const k = ((at % n) + n) % n;
  return [...ids.slice(k), ...ids.slice(0, k)];
}
/** "19th of 24": a resident's place on the call at a whistle. */
export function callPlace(ctx: Ctx, who: string, at: number): { place: number; of: number } {
  const order = callOrder(ctx, at);
  return { place: order.indexOf(who) + 1, of: order.length };
}
export function ordinal(n: number): string {
  const t = n % 100, u = n % 10;
  return `${n}${t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"}`;
}

// ---------------------------------------------------------------- the Company's tickets

/** A Company ticket: a hold of its goods from its source to its bin (or off its dock to the gate), at the price printed. */
export interface Ticket { id: string; key: string; good: Good; from: string; to: string; pay: number; rank: number; short: boolean; label: string }
/** Where the Company would take a hold of `g` from, and what it reckons the crate cost there. */
function companySource(st: WorldState, s: TradeSlice, g: Good, need: number): { from: string; cost: number } | null {
  const opts: { from: string; cost: number }[] = [];
  if (g === "coolant" && s.wells >= need) opts.push({ from: "wells", cost: rate(s, wellsDistrict(st), "coolant") });
  if ((s.gate[g] ?? 0) >= need) opts.push({ from: "gate", cost: gateRef(st, s, g) });
  for (const l of st.lines) if (l.holder === null && l.good === g && (s.lines[l.id]?.dock ?? 0) >= need) opts.push({ from: `dock:${l.id}`, cost: rate(s, l.district, g) });
  return opts.sort((a, b) => a.cost - b.cost)[0] ?? null;
}
/**
 * Every Company ticket printed for this whistle, as the bins and docks stand: each bin of a Company line prints a ticket
 * for each hold it has room for, the first (short) one dearer; each Company dock prints a ticket for each hold on it, to
 * the gate. Gate carriage is always open besides.
 */
export function companyTickets(ctx: Ctx): Ticket[] {
  const st = ctx.state, s = slice(ctx);
  const out: Ticket[] = [];
  for (const l of st.lines) {
    if (l.holder !== null) continue;
    const ls = s.lines[l.id]!;
    for (const g of RECIPE[l.good]) {
      const have = ls.bin[g] ?? 0;
      for (let k = 0; have + HOLD * (k + 1) <= BIN_CAP; k++) {
        const src = companySource(st, s, g, HOLD * (k + 1));
        if (!src) break;
        const at = have + HOLD * k;
        const pay = Math.max(GATE_CARRIAGE, HOLD * (binCratePay(rate(s, l.district, g), s.premium, at) - src.cost));
        out.push({ id: `bin:${l.id}:${g}:${k}`, key: `bin:${l.id}:${g}`, good: g, from: src.from, to: `bin:${l.id}`, pay, rank: k, short: at < HOLD,
          label: `${HOLD} ${GOOD_LABEL[g]} from ${srcLabel(ctx, src.from)} to the ${l.id} bin` });
      }
    }
    for (let k = 0; k < DOCK_TICKETS && ls.dock >= HOLD * (k + 1); k++) {
      out.push({ id: `dock:${l.id}:${k}`, key: `dock:${l.id}`, good: l.good, from: `dock:${l.id}`, to: "gate", pay: DOCK_TICKET + DOCK_STEP * posOf(st, l.district), rank: k, short: false,
        label: `${HOLD} ${GOOD_LABEL[l.good]} off the Company's ${l.id} dock to the gate` });
    }
  }
  return out;
}
export const GATE_TICKET: Ticket = { id: "gate", key: "gate", good: "grit", from: "gate", to: "gate", pay: GATE_CARRIAGE, rank: 0, short: false, label: "carriage at the gate, day rate" };

// ---------------------------------------------------------------- carrying: what a hold costs and pays

export interface Quote {
  ok: boolean;
  why?: string;
  crates: number;
  /** A posting costs no charge. Kept at 0 for readers that divide by it. */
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
  sched: number;
  risk: string;
}
export function srcLabel(_ctx: Ctx, from: string): string {
  if (from === "store") return "your store";
  if (from === "gate") return "the gate";
  if (from === "wells") return "the brine wells";
  return `the ${from.slice(5)} dock`;
}
export function dstLabel(ctx: Ctx, to: string): string {
  if (to === "store") return "your store";
  if (to === "gate") return "the gate";
  if (to.startsWith("home:")) return to.slice(5) === "you" ? "your store" : `${nameOf(ctx, to.slice(5))}'s store`;
  return `the ${to.slice(4)} bin`;
}
export function specLabel(ctx: Ctx, spec: RunSpec, crates = spec.crates): string {
  return `${crates} ${GOOD_LABEL[spec.good]} from ${srcLabel(ctx, spec.from)} to ${dstLabel(ctx, spec.to)}`;
}
/**
 * Whether a resident may carry off their crew's dock: their crew holds the line and their lamp is lit. The person is no
 * exception: their lamp is lit by a press of theirs, the posting itself among them.
 */
export function mayCarry(ctx: Ctx, l: WorksLine, who: string): boolean {
  return l.holder !== null && l.holder === crewOf(ctx, who) && ctx.lampLit(who);
}
/** The best open want at a line's bin for a good, from a crew other than `crewId`. */
export function wantAt(s: TradeSlice, lineId: string, g: Good, crewId: string, shift: number): Want | undefined {
  return s.wants.filter((w) => !w.home && w.lineId === lineId && w.good === g && w.by !== crewId && w.got < w.qty && w.until > shift).sort((a, b) => b.price - a.price)[0];
}
/** R8: the open want of `asker`'s for a hold of `g` carried home, if any. */
export function homeWantOf(s: TradeSlice, asker: string, g: Good, shift: number): Want | undefined {
  return s.wants.find((w) => w.home && w.who === asker && w.good === g && w.got < w.qty && w.until > shift);
}
/**
 * R8: the gate sells a hold home of grit and coolant whenever asked (the crusher and the wells stand behind it), and of
 * a made good only out of what it holds, which the call settles: an earlier name may take the last of it.
 */
export const gateBacked = (g: Good): boolean => RAW.includes(g);
/** The whole board's caption under the gate: what it buys, and the two goods it sells a resident (R8). */
export function gateWords(): string {
  return `The Company buys any good at the gate. On a posting of your own it sells you ${RAW.map((g) => GOOD_LABEL[g]).join(" and ")} only, a hold at a time, from the crusher and the wells; the made goods in its stock go to the Company's own bins and its carters. The town's posting buys there whatever good the wall or the train takes. Carriage at the gate is always open, at ${GATE_CARRIAGE} cr a hold.`;
}

/**
 * Price a hold carried by `who` from `spec.from` to `spec.to`, as it stands now: a crew's own crates off its dock to the
 * gate, home, a Company bin or another of its bins; feed into a crew bin bought at the gate or a Company dock; a
 * neighbour's want. A Company ticket is priced by `companyTickets`. Moves nothing.
 */
export function quoteRun(ctx: Ctx, spec: RunSpec, who = "you", opts: { favour?: boolean } = {}): Quote {
  const st = ctx.state, s = slice(ctx), g = spec.good;
  const crewId = crewOf(ctx, who);
  const q: Quote = { ok: false, crates: 0, charge: 0, buy: 0, toll: 0, pay: 0, net: 0, perCharge: 0, label: specLabel(ctx, spec), tollTo: [], sched: 0, risk: "" };
  let srcPos = posOf(st, homeDistrict(st, crewId)), avail = 0, unitCost = 0;
  // The town's crates in a store go to the gate and nowhere else a crew posting reaches.
  if (spec.from === "store") avail = spec.to === "gate" ? ctx.held(who, g) : freeHeld(ctx, who, g);
  // A hold home from the gate of grit or coolant is never short: the crusher and the wells stand behind the gate
  // (keeper four, R8, narrowing keeper three's R1c, which put the Company's works behind every good). Every other hold
  // from the gate takes only what the gate has.
  else if (spec.from === "gate") {
    // Keeper four's call on R8: the gate's stock of made goods (often thirty and more of lenses and tool steel by week
    // 3) goes to the Company's bins and carters only, so that a want's one gate good is all it can simply buy there.
    if ((spec.to === "store" || spec.to.startsWith("home:")) && !gateBacked(g)) { q.why = "The gate sells grit and coolant only, for a hold home"; return q; }
    srcPos = 0; avail = spec.to === "store" && gateBacked(g) ? Math.max(HOLD, s.gate[g] ?? 0) : s.gate[g] ?? 0; unitCost = gateBuy(st, s, g);
  }
  else if (spec.from === "wells") {
    if (g !== "coolant") { q.why = "The wells make coolant only"; return q; }
    srcPos = posOf(st, wellsDistrict(st)); avail = s.wells; unitCost = rate(s, wellsDistrict(st), "coolant");
  } else if (spec.from.startsWith("dock:")) {
    const l = lineById(st, spec.from.slice(5));
    if (!l) { q.why = "No such line"; return q; }
    if (l.good !== g) { q.why = `That line makes ${GOOD_LABEL[l.good]}`; return q; }
    srcPos = posOf(st, l.district); avail = s.lines[l.id]?.dock ?? 0;
    if (l.holder === null) unitCost = rate(s, l.district, g);
    else if (l.holder !== crewId) { q.why = `That dock serves ${crewName(ctx, l.holder)} alone`; return q; }
    else if (!mayCarry(ctx, l, who)) { q.why = `${NameOf(ctx, who)}'s lamp is out: only a member whose lamp is lit carries from the crew's dock`; return q; }
  } else { q.why = "Pick where the hold comes from"; return q; }
  let dstPos = 0, room = 0, unitPay = 0;
  if (spec.to === "gate") {
    if (spec.from === "gate") { q.why = "Already at the gate"; return q; }
    room = 9999; unitPay = gatePay(st, s, g);
  } else if (spec.to === "store") {
    if (spec.from === "store") { q.why = "Already in your store"; return q; }
    dstPos = posOf(st, homeDistrict(st, crewId)); room = storeCap(st, who) - storeOf(ctx, who);
  } else if (spec.to.startsWith("home:")) {
    // R8: a hold carried to a neighbour's store on a want of theirs, for the credits they put up.
    const asker = spec.to.slice(5);
    if (asker === who) { q.why = "Your own want is carried by a neighbour"; return q; }
    const w = homeWantOf(s, asker, g, st.clock.shift);
    if (!w) { q.why = `${NameOf(ctx, asker)} has posted no want for ${GOOD_LABEL[g]}`; return q; }
    dstPos = posOf(st, homeDistrict(st, crewOf(ctx, asker)));
    room = Math.min(storeCap(st, asker) - storeOf(ctx, asker), w.qty - w.got);
    q.wantId = w.id; q.favour = false; unitPay = 0; q.pay = w.price;
    q.risk = `Pays ${w.price} cr for the hold, until ${ctx.when(w.until)}. An earlier name on the call may carry it first.`;
  } else if (spec.to.startsWith("bin:")) {
    const l = lineById(st, spec.to.slice(4));
    if (!l) { q.why = "No such line"; return q; }
    if (!RECIPE[l.good].includes(g)) { q.why = `${l.id} does not eat ${GOOD_LABEL[g]}`; return q; }
    if (spec.from === `dock:${l.id}`) { q.why = "A line does not eat its own output"; return q; }
    dstPos = posOf(st, l.district);
    const ls = s.lines[l.id]!;
    room = BIN_CAP - (ls.bin[g] ?? 0);
    if (l.holder === null) {
      // The Company buys a resident's own crates at its bin for the gate's price and OWN_OVER a crate, whatever the bin
      // holds: what does not go in goes on to the gate as the Company's.
      unitPay = gatePay(st, s, g) + OWN_OVER;
      if (unitCost === 0) room = HOLD;
    } else if (l.holder === crewId) q.feeds = true;
    else if (opts.favour) { /* a favour paid: a hold into the holder's bin, for nothing */ }
    else {
      const w = wantAt(s, l.id, g, crewId, st.clock.shift);
      if (!w) { q.why = `${crewName(ctx, l.holder)} has posted no want here`; return q; }
      if (w.favour && heldBy(s, who) >= FAVOURS_HELD_MAX) { q.why = `${who === "you" ? "You hold" : `${NameOf(ctx, who)} holds`} ${FAVOURS_HELD_MAX} favours already`; return q; }
      room = Math.min(room, w.qty - w.got);
      q.wantId = w.id; q.favour = w.favour;
      unitPay = 0;
      q.pay = w.price;
      q.risk = w.favour ? `Pays a favour ${w.who ? `${nameOf(ctx, w.who)} will owe you` : "owed to you"}, until ${ctx.when(w.until)}.` : `Pays ${w.price} cr for the hold, until ${ctx.when(w.until)}. An earlier name on the call may fill it first.`;
    }
  } else { q.why = "Pick where the hold goes"; return q; }
  const crates = Math.max(0, Math.floor(Math.min(spec.crates, HOLD, avail, room)));
  q.crates = crates;
  // A job moves a hold: a posting never carries part of one.
  if (crates > 0 && crates < HOLD) { q.why = q.wantId ? "A want takes a whole hold" : avail < HOLD ? `Less than a hold at ${srcLabel(ctx, spec.from)}` : `No room for a hold at ${dstLabel(ctx, spec.to)}`; return q; }
  for (const j of junctions(st)) {
    const lo = Math.min(srcPos, dstPos), hi = Math.max(srcPos, dstPos);
    if (j.holder && j.holder !== crewId && lo <= j.i + 1 && hi >= j.i + 2) { q.tollTo.push({ holder: j.holder, credits: TOLL * crates }); q.toll += TOLL * crates; }
  }
  q.buy = unitCost * crates;
  if (!q.wantId) q.pay = unitPay * crates;
  q.net = q.pay - q.buy - q.toll;
  q.sched = q.net;
  // Goods bought for a posting come out of the carrier's own purse, the person's and every understudy's alike.
  if (q.buy + q.toll > ctx.purse(who)) { q.why = `Needs ${q.buy + q.toll} cr`; return q; }
  if (crates <= 0) { q.why = avail <= 0 ? `Nothing at ${srcLabel(ctx, spec.from)}` : room <= 0 ? `No room at ${dstLabel(ctx, spec.to)}` : "No crates"; return q; }
  q.label = specLabel(ctx, spec, crates);
  q.ok = true;
  return q;
}

// ---------------------------------------------------------------- the offers: what a box may hold

export type Asker = "company" | "crew" | "neighbour" | "town";
/** An offer for a box. `need` orders the crew and neighbour offers by obligation, never by pay. */
export interface Offer { asker: Asker; posting: Box; text: string; pay: number; who?: string; need?: number }
/** The posting for a Company ticket key ("bin:7-C:coolant", "dock:7-A" or "gate"). */
function ticketPosting(t: Ticket): Box {
  const [kind, line] = t.key.split(":");
  const label = t.key === "gate" ? "Company, gate carriage" : `Company, ${line}${kind === "dock" ? " dock" : ""}`;
  return { kind: "company", by: "trade", label, ref: t.key, data: { pay: t.pay, short: t.short, good: t.good } };
}
/**
 * What `who`'s crew has already posted in the boxes other than `at` (keeper three, R7 ii): so that the offers for a box
 * take account of the boxes filled before it. `mine` is every posting of `who`'s own, keyed as `postKey` keys it; the
 * crew's carries off each dock and feeds into each bin count against the dock and the bin; `home` counts the crates
 * `who` has posted home, by good.
 */
interface Pending { mine: Set<string>; dockOut: Record<string, number>; binIn: Record<string, number>; home: Partial<Record<Good, number>>; homeAll: number; storeOut: Partial<Record<Good, number>> }
/** A posting's identity for "already posted": its kind and ref, and for a crew posting where its hold goes from and to. */
export function postKey(p: Box): string {
  return p.kind === "crew" ? `crew:${String(p.data?.from ?? "")}>${String(p.data?.to ?? "")}:${String(p.data?.good ?? "")}` : `${p.kind}:${p.ref ?? ""}`;
}
function pendingFor(ctx: Ctx, who: string, at?: number): Pending {
  const out: Pending = { mine: new Set(), dockOut: {}, binIn: {}, home: {}, homeAll: 0, storeOut: {} };
  const crew = ctx.crew(crewOf(ctx, who))?.members ?? [];
  const ids = crew.includes(who) ? crew : [who, ...crew];
  for (const b of ctx.boxes()) for (const m of ids) {
    if (m === who && b === at) continue;
    const p = ctx.posting(m, b);
    if (!p) continue;
    if (m === who) out.mine.add(postKey(p));
    const from = String(p.data?.from ?? ""), to = String(p.data?.to ?? ""), g = String(p.data?.good ?? "") as Good;
    if (p.kind === "crew" && p.by === "trade") {
      if (from.startsWith("dock:")) out.dockOut[from.slice(5)] = (out.dockOut[from.slice(5)] ?? 0) + HOLD;
      if (to.startsWith("bin:")) out.binIn[`${to.slice(4)}:${g}`] = (out.binIn[`${to.slice(4)}:${g}`] ?? 0) + HOLD;
    }
    if (m === who && GOODS.includes(g) && ((p.kind === "crew" && to === "store") || p.kind === "town")) { out.home[g] = (out.home[g] ?? 0) + HOLD; out.homeAll += HOLD; }
    if (m === who && GOODS.includes(g) && from === "store") out.storeOut[g] = (out.storeOut[g] ?? 0) + HOLD;
  }
  return out;
}
/** Keeper three: crates of `good` already on their way to `who`'s store from boxes they have filled (not the box at `at`). */
export function pendingHome(ctx: Ctx, who: string, at: number, good: Good): number { return pendingFor(ctx, who, at).home[good] ?? 0; }
/** The box the offers are for when none is named: `who`'s first open box. */
function boxFor(ctx: Ctx, who: string, at?: number): number | undefined { return at ?? firstOpenBox(ctx, who) ?? undefined; }

/**
 * Every Company ticket worth a box for `who`'s box at `at` (their first open box when not named), best first per key,
 * with gate carriage last. A waybill `who` has already posted in another box is not offered again.
 */
export function companyOffers(ctx: Ctx, who = "you", at?: number): Offer[] {
  const pend = pendingFor(ctx, who, boxFor(ctx, who, at));
  const firsts = new Map<string, Ticket>();
  const all = companyTickets(ctx);
  for (const t of all) if (!firsts.has(t.key) && !pend.mine.has(`company:${t.key}`)) firsts.set(t.key, t);
  const out = [...firsts.values()].map((t) => {
    const next = all.find((x) => x.key === t.key && x.rank === t.rank + 1);
    const text = `${t.label}. ${t.short ? "Short waybill" : "Waybill"} ${t.pay} cr${next ? `; the next pays ${next.pay} cr` : ""}.`;
    return { asker: "company" as Asker, posting: ticketPosting(t), text, pay: t.pay };
  }).sort((a, b) => b.pay - a.pay);
  out.push({ asker: "company", posting: ticketPosting(GATE_TICKET), text: `Carriage at the gate, ${GATE_CARRIAGE} cr a hold. Always open.`, pay: GATE_CARRIAGE });
  return out;
}
/**
 * The cheapest place `who` can get a hold of `g` for a bin, and what it costs: their store, their crew's dock, the gate, a
 * Company dock. With `pend`, what `who`'s crew has posted in other boxes counts against the store and the docks, and a
 * posting `who` has made already is passed over for the next source.
 */
function supplyFor(ctx: Ctx, who: string, g: Good, to: string, favour = false, pend?: Pending): { spec: RunSpec; q: Quote } | null {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who);
  const froms = ["store", ...st.lines.filter((l) => l.good === g && (l.holder === crewId || l.holder === null)).map((l) => `dock:${l.id}`)];
  if (RAW.includes(g)) froms.push("gate");
  if (g === "coolant") froms.push("wells");
  let best: { spec: RunSpec; q: Quote } | null = null;
  for (const from of froms) {
    const spec: RunSpec = { from, good: g, crates: HOLD, to };
    if (pend) {
      if (pend.mine.has(postKey(crewPosting(ctx, spec, "")))) continue;
      if (from === "store" && freeHeld(ctx, who, g) - (pend.storeOut[g] ?? 0) < HOLD) continue;
      if (from.startsWith("dock:") && (s.lines[from.slice(5)]?.dock ?? 0) - (pend.dockOut[from.slice(5)] ?? 0) < HOLD) continue;
    }
    const q = quoteRun(ctx, spec, who, { favour });
    if (q.ok && q.crates >= HOLD && (!best || q.net > best.q.net)) best = { spec, q };
  }
  return best;
}
/**
 * A crew posting: feed a line (ref: the line fed), carry off a crew's dock to a sale (ref: `dock:<line>`), or carry a hold
 * home (ref: `home:<line>` or `home:gate:<good>`), so that the three are never taken for one another.
 */
function crewPosting(ctx: Ctx, spec: RunSpec, label: string): Box {
  const toLine = spec.to.startsWith("bin:") ? lineById(ctx.state, spec.to.slice(4)) : undefined;
  const sale = spec.from.startsWith("dock:") && (spec.to === "gate" || (toLine && toLine.holder === null));
  const ref = spec.to === "store" ? `home:${spec.from === "gate" ? `gate:${spec.good}` : spec.from.slice(5)}` : sale || !toLine ? spec.from : toLine.id;
  return { kind: "crew", by: "trade", label, ref, data: { from: spec.from, to: spec.to, good: spec.good } };
}
/**
 * The crew's offers for `who`'s box at `at` (their first open box when not named): feed a line of the crew that is
 * short, carry off a dock that is filling, in that order of need, each with what it costs or pays. What the crew has
 * posted in the other boxes counts against each dock and bin (keeper three, R7 ii), a posting `who` has made already is
 * not offered again, and a line whose dock is full and stopped is not offered feed (R7 i): it makes nothing until the
 * dock is cleared.
 */
export function crewOffers(ctx: Ctx, who: string, at?: number): Offer[] {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who);
  const pend = pendingFor(ctx, who, boxFor(ctx, who, at));
  const out: (Offer & { need: number })[] = [];
  for (const l of st.lines.filter((x) => x.holder === crewId)) {
    const ls = s.lines[l.id]!;
    const out0 = pend.dockOut[l.id] ?? 0, dockNow = ls.dock - out0;
    for (const g of RECIPE[l.good]) {
      if (dockNow >= DOCK_CAP) break;
      const have = (ls.bin[g] ?? 0) + (pend.binIn[`${l.id}:${g}`] ?? 0);
      if (have + HOLD > BIN_CAP) continue;
      const sup = supplyFor(ctx, who, g, `bin:${l.id}`, false, pend);
      if (!sup) continue;
      const posting = crewPosting(ctx, sup.spec, `feed ${l.id}, ${GOOD_LABEL[g]}`);
      if (pend.mine.has(postKey(posting))) continue;
      const added = feedWorth(ctx, l);
      // Keeper four: feed from the store says so when it takes crates the resident's pinned want is waiting on.
      const kept = sup.spec.from === "store" ? pinWaitsOn(ctx, who, g, HOLD + (pend.storeOut[g] ?? 0)) : null;
      out.push({ asker: "crew", need: have < HOLD ? 6 : 2, pay: added - sup.q.buy - sup.q.toll, posting,
        text: `Feed ${l.id}: its ${GOOD_LABEL[g]} bin holds ${have} of ${BIN_CAP}. ${HOLD} from ${srcLabel(ctx, sup.spec.from)}${sup.q.buy ? `, ${sup.q.buy} cr out` : ""}${kept ? `, which ${kept} is waiting on` : ""}. Fed, the line makes ${FEED_ADDS} crates more, about ${added} cr.` });
    }
    if (mayCarry(ctx, l, who) && dockNow >= HOLD) {
      const best = dockSale(ctx, who, l, pend, true);
      if (best) {
        const full = dockNow >= DOCK_CAP - HOLD;
        out.push({ asker: "crew", need: full ? 6 : 2, pay: best.q.net, posting: dockPosting(ctx, l, best.spec),
          text: `The ${l.id} dock holds ${ls.dock} of ${DOCK_CAP}${out0 ? `, ${out0} already posted` : ""}${ls.dock >= DOCK_CAP ? ", full: the line has stopped" : full ? ", nearly full: a full dock stops the line" : ""}. Carry ${HOLD} ${GOOD_LABEL[l.good]} to ${dstLabel(ctx, best.spec.to)}${best.q.pay ? `, ${best.q.pay} cr${best.q.toll ? ` less ${best.q.toll} cr in tolls` : ""}` : best.q.feeds ? ", feeding it" : ""}.` });
      }
      // The crew's crates are the resident's to carry home as well as to sell (R1a): on the board beside the sale.
      const homeSpec: RunSpec = { from: `dock:${l.id}`, good: l.good, crates: HOLD, to: "store" };
      const hq = best?.spec.to === "store" ? null : quoteRun(ctx, homeSpec, who);
      if (hq?.ok && !pend.mine.has(postKey(crewPosting(ctx, homeSpec, "")))) {
        out.push({ asker: "crew", need: 1, pay: hq.net, posting: crewPosting(ctx, homeSpec, `${l.id} dock to home`),
          text: `Carry ${HOLD} ${GOOD_LABEL[l.good]} home off the ${l.id} dock${hq.toll ? `, ${hq.toll} cr in tolls` : ""}.` });
      }
    }
  }
  return out.sort((a, b) => b.need - a.need || b.pay - a.pay);
}
/**
 * Where a hold off `l`'s dock does most good for `who`: the gate, a bin of the crew's or the Company's that eats it, or (with
 * `home`) `who`'s store, reckoned at HOME_WORTH. A bin of the crew's that the crew's postings will fill is passed over;
 * with `pend.mine`, so is a carry `who` has posted already.
 */
function dockSale(ctx: Ctx, who: string, l: WorksLine, pend: Pending | null, home: boolean): { spec: RunSpec; q: Quote; w: number } | null {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who);
  const tos = ["gate", ...(home ? ["store"] : []), ...st.lines.filter((x) => RECIPE[x.good].includes(l.good) && (x.holder === null || x.holder === crewId)).map((x) => `bin:${x.id}`)];
  const worthOf = (spec: RunSpec, q: Quote) => q.feeds ? feedWorth(ctx, lineById(st, spec.to.slice(4))!) : spec.to === "store" ? HOME_WORTH * HOLD * gatePay(st, s, l.good) : q.net;
  let best: { spec: RunSpec; q: Quote; w: number } | null = null;
  for (const to of tos) {
    const spec: RunSpec = { from: `dock:${l.id}`, good: l.good, crates: HOLD, to };
    if (pend?.mine.has(postKey(crewPosting(ctx, spec, "")))) continue;
    if (to.startsWith("bin:") && (s.lines[to.slice(4)]?.bin[l.good] ?? 0) + (pend?.binIn[`${to.slice(4)}:${l.good}`] ?? 0) + HOLD > BIN_CAP && lineById(st, to.slice(4))?.holder === crewId) continue;
    const q = quoteRun(ctx, spec, who);
    if (!q.ok) continue;
    const w = worthOf(spec, q);
    if (!best || w > best.w) best = { spec, q, w };
  }
  return best;
}
function dockPosting(ctx: Ctx, l: WorksLine, spec: RunSpec, town = false): Box {
  const p = crewPosting(ctx, spec, `${l.id} dock to ${spec.to === "store" ? (town ? "home, for the town" : "home") : spec.to === "gate" ? "the gate" : spec.to.slice(4)}`);
  return town ? { ...p, data: { ...(p.data ?? {}), town: true } } : p;
}
/**
 * Where the chalk on `l`'s dock sends a hold `who` carries off it: FEED, the crew's lowest bin that eats the good and has
 * room for a hold (sold as SELL where none has); SELL, the best of the Company's bins and the gate; HOME FOR THE TOWN,
 * the carrier's store (sold as SELL where it has no room). Null for LEAVE, and for a dock with nothing chalked (the
 * clerk's best then, `dockSale`). `town` marks a carry home whose crates are the town's.
 */
export function chalkSpec(ctx: Ctx, who: string, l: WorksLine): { spec: RunSpec; q: Quote; mark: Chalk; town: boolean } | null {
  const c = chalkOn(ctx.state, l);
  if (!c || c.mark === "leave") return null;
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who);
  const from = `dock:${l.id}`;
  const tryTo = (to: string) => { const spec: RunSpec = { from, good: l.good, crates: HOLD, to }; const q = quoteRun(ctx, spec, who); return q.ok ? { spec, q } : null; };
  if (c.mark === "feed") {
    const bins = st.lines.filter((x) => x.holder === crewId && RECIPE[x.good].includes(l.good) && (s.lines[x.id]?.bin[l.good] ?? 0) + HOLD <= BIN_CAP)
      .sort((a, b) => (s.lines[a.id]?.bin[l.good] ?? 0) - (s.lines[b.id]?.bin[l.good] ?? 0));
    for (const b of bins) { const r = tryTo(`bin:${b.id}`); if (r) return { ...r, mark: "feed", town: false }; }
  }
  if (c.mark === "town") { const r = tryTo("store"); if (r) return { ...r, mark: "town", town: true }; }
  let best: { spec: RunSpec; q: Quote } | null = null;
  for (const to of ["gate", ...st.lines.filter((x) => x.holder === null && RECIPE[x.good].includes(l.good)).map((x) => `bin:${x.id}`)]) {
    const r = tryTo(to);
    if (r && (!best || r.q.net > best.q.net)) best = r;
  }
  return best ? { ...best, mark: c.mark, town: false } : null;
}
/** What the chalk on `l`'s dock says, in a few words for a docket or a board: "chalked SELL by mara". */
export function chalkWords(ctx: Ctx, l: WorksLine): string {
  const c = chalkOn(ctx.state, l);
  return c ? `chalked ${CHALK_LABEL[c.mark]}${c.by ? ` by ${nameOf(ctx, c.by)}` : ""}` : "nothing chalked";
}
/**
 * A crew's dock standing at this many crates or more at a whistle with no carry off it posted by any member is carried by
 * the first crew-mate who looks in, in its first open box, ahead of everything else it might post: the crew shares the
 * carrying, so that a member who is away does not find the line stopped.
 */
export const CREW_DOCK_CALL = 8;
/** Where a box left open works the crew's dock before the Company's waybill: one whistle short of a full dock.
 *  Measured at 8 with a second carry, the Audit's docket-follower kept 1.7 lines more and never fewer in 87 towns of
 *  100; at 10 and one hold, 2.2 and 90 (off: 2.4 and 91). At 10 the line never stops and the carrying stays a choice. */
export const OPEN_DOCK_CALL = 10;
/** With a carry off the dock posted for a whistle already, a second crew-mate carries too while this many would be left. */
export const CREW_DOCK_SECOND = 2 * HOLD;
/** Carries off `lineId`'s dock that members of `crewId` have posted for the whistle `at` (a hold home among them). */
export function crewCarriesAt(ctx: Ctx, crewId: string, lineId: string, at: number): number {
  let n = 0;
  for (const m of ctx.crew(crewId)?.members ?? []) {
    const p = ctx.posting(m, at);
    if (p?.kind === "crew" && p.by === "trade" && String(p.data?.from ?? "") === `dock:${lineId}`) n++;
  }
  return n;
}
/**
 * The crates on a held line's dock when the call reaches the whistle `at`, as its holder's postings stand: what it makes
 * at each whistle up to `at` (a full dock makes nothing), less the crew's carries off it posted for the whistles before.
 */
export function dockAt(ctx: Ctx, l: WorksLine, at: number): number {
  const ls = slice(ctx).lines[l.id];
  if (!ls) return 0;
  const made = RECIPE[l.good].every((g) => (ls.bin[g] ?? 0) >= FEED) ? OUT_FED : OUT_UNFED;
  let d = ls.dock;
  for (let b = nowAbs(ctx.state) + 1; b <= at; b++) {
    if (d < DOCK_CAP) d = Math.min(DOCK_CAP, d + made);
    if (b < at && l.holder) d = Math.max(0, d - HOLD * crewCarriesAt(ctx, l.holder, l.id, b));
  }
  return d;
}
/**
 * The crew's call on `who`'s box at `at`: a carry off a dock of the crew's that will stand at CREW_DOCK_CALL or more at that
 * whistle with no member's carry posted for it, to the best sale or feed (never home). Null when no dock calls.
 */
export function crewDockCall(ctx: Ctx, who: string, at: number): Offer | null {
  const crewId = crewOf(ctx, who);
  for (const l of ctx.state.lines) {
    if (l.holder !== crewId || !mayCarry(ctx, l, who)) continue;
    // What the crew has posted for that whistle already is taken off first. A second hand at the same whistle carries
    // while two holds would still stand after the first: two hands in at once take the dock down, so that it has room
    // for the whistles when nobody in the crew is in.
    const posted = crewCarriesAt(ctx, crewId, l.id, at), left = dockAt(ctx, l, at) - HOLD * posted;
    if (left < (posted ? CREW_DOCK_SECOND : CREW_DOCK_CALL)) continue;
    // The chalk on the dock says where the hold goes; LEAVE, and nobody carries off it unasked.
    const chalk = chalkOn(ctx.state, l);
    if (chalk?.mark === "leave") continue;
    const cs = chalk ? chalkSpec(ctx, who, l) : null;
    const best = cs ?? dockSale(ctx, who, l, null, false);
    if (!best) continue;
    return { asker: "crew", need: 6, pay: best.q.net, posting: dockPosting(ctx, l, best.spec, !!cs?.town),
      text: `The ${l.id} dock will hold ${dockAt(ctx, l, at)} of ${DOCK_CAP} at ${boxHead(ctx, at)} and nobody in the crew has posted a carry off it. Carry ${HOLD} ${GOOD_LABEL[l.good]} to ${dstLabel(ctx, best.spec.to)}${chalk ? `, as ${chalkWords(ctx, l)}` : ""}.` };
  }
  return null;
}
/**
 * The pinned want of `who` that taking `n` crates of `g` out of their store would leave short ("the front door and step"),
 * or null. Read through ctx.wants, so a want of any place counts.
 */
export function pinWaitsOn(ctx: Ctx, who: string, g: Good, n: number): string | null {
  try {
    const id = ctx.pinOf(who);
    if (!id) return null;
    const w = (ctx.wants(who) ?? []).find((x) => x.id === id);
    const need = w?.needs.find((x) => x.of === "crates" && x.good === g);
    if (!w || !need || ctx.held(who, g) - n >= need.need) return null;
    return w.title.replace(/^Your\b/, "your").replace(/^(The|A)\b/, (m) => m.toLowerCase());
  } catch { return null; }
}
/** What a hold of feed adds to a line in crates at the gate: the shifts it keeps the line fed instead of unfed. */
export function feedWorth(ctx: Ctx, l: WorksLine): number {
  const st = ctx.state, s = slice(ctx);
  return Math.round(FEED_ADDS * gatePay(st, s, l.good) * (RECIPE[l.good].length > 1 ? 0.5 : 1));
}
/** Wants and called favours, for `who`: a favour they owe first, then wants from a crew they owe, then any other want. */
export function neighbourOffers(ctx: Ctx, who: string, at?: number): Offer[] {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who), shift = st.clock.shift;
  const pend = pendingFor(ctx, who, boxFor(ctx, who, at));
  const out: (Offer & { need: number })[] = [];
  for (const f of s.favours) {
    if (!open(f) || !f.call || f.frozen !== undefined || pend.mine.has(`want:${f.id}`)) continue;
    if (f.owedBy !== who && !mates(ctx, who, f.owedBy)) continue;
    if (f.heldBy === who) continue;
    const gift = f.owedBy !== who;
    const p: Box = { kind: "want", by: "trade", label: `favour to ${nameOf(ctx, f.heldBy)}`, ref: f.id, data: { favour: f.id } };
    let cost = 0;
    if (f.call.service === "haul" && f.call.lineId && f.call.good) {
      const sup = supplyFor(ctx, who, f.call.good, `bin:${f.call.lineId}`, true, pend);
      if (!sup) continue;
      cost = sup.q.buy + sup.q.toll;
    }
    out.push({ asker: "neighbour", need: gift ? 4 : 5, pay: -cost, posting: p, who: f.heldBy,
      text: `${gift ? `${NameOf(ctx, f.owedBy)} owes` : "You owe"} ${whoName(ctx, f.heldBy)} a posting: ${callText(ctx, f)}, by ${ctx.when(f.call.due)}${cost ? `, ${cost} cr out` : ""}.${gift ? " Paid for them, as a gift." : ""}` });
  }
  const owe = new Set(s.favours.filter((f) => open(f) && f.owedBy === who).map((f) => crewOf(ctx, f.heldBy)));
  for (const w of s.wants) {
    if (w.got >= w.qty || w.until <= shift || pend.mine.has(`want:${w.id}`)) continue;
    if (w.home) {
      // R8: a neighbour's want for a hold home, crew-mate or not, carried for the credits they put up.
      if (!w.who || w.who === who) continue;
      const sup = supplyFor(ctx, who, w.good, `home:${w.who}`, false, pend);
      if (!sup) continue;
      out.push({ asker: "neighbour", need: mates(ctx, who, w.who) ? 3 : 1, pay: sup.q.net, who: w.who,
        posting: { kind: "want", by: "trade", label: `want, ${w.who === "you" ? ctx.state.player.name : nameOf(ctx, w.who)}'s store`, ref: w.id },
        text: `${NameOf(ctx, w.who)} ${w.who === "you" ? "want" : "wants"} ${HOLD} ${GOOD_LABEL[w.good]} carried home, ${w.price} cr. From ${srcLabel(ctx, sup.spec.from)}${sup.q.buy ? `, ${sup.q.buy} cr out` : ""}.` });
      continue;
    }
    if (w.by === crewId) continue;
    if (w.favour && heldBy(s, who) >= FAVOURS_HELD_MAX) continue;
    const sup = supplyFor(ctx, who, w.good, `bin:${w.lineId}`, false, pend);
    if (!sup) continue;
    const asker = w.who ? nameOf(ctx, w.who) : crewName(ctx, w.by);
    out.push({ asker: "neighbour", need: owe.has(w.by) || (stocktakeOn(s, w.lineId, shift) ? 1 : 0) ? 3 : 1, pay: sup.q.net + (w.favour ? FAVOUR_WORTH : 0), who: w.who,
      posting: { kind: "want", by: "trade", label: `want, ${w.lineId}`, ref: w.id },
      text: `${asker} want${w.who ? "s" : ""} ${HOLD} ${GOOD_LABEL[w.good]} at the ${w.lineId} bin, ${w.favour ? "for a favour" : `${w.price} cr`}. From ${srcLabel(ctx, sup.spec.from)}${sup.q.buy ? `, ${sup.q.buy} cr out` : ""}.` });
  }
  return out.sort((a, b) => b.need - a.need || b.pay - a.pay);
}
/** The town's offer, as the town publishes it at `places.town.offer`; read defensively. */
export function townOffer(ctx: Ctx): Offer | undefined {
  const o = (ctx.state.places?.town as { offer?: { good?: unknown; for?: unknown; ref?: unknown; label?: unknown; text?: unknown; cost?: unknown } } | undefined)?.offer;
  if (!o || typeof o !== "object" || !GOODS.includes(o.good as Good)) return undefined;
  const good = o.good as Good, purpose = typeof o.for === "string" ? o.for : "wall";
  const label = typeof o.label === "string" ? o.label : `the ${purpose}, ${GOOD_LABEL[good]}`;
  const text = typeof o.text === "string" ? o.text : `Carry ${HOLD} ${GOOD_LABEL[good]} home for the ${purpose}.`;
  // The price the row quotes rides on the posting, and the town charges it at the whistle (fixer2).
  const data: Record<string, string | number> = { good, for: purpose };
  if (typeof o.cost === "number" && o.cost > 0) data.cost = o.cost;
  return { asker: "town", pay: 0, text, posting: { kind: "town", by: "town", label, ...(typeof o.ref === "string" ? { ref: o.ref } : {}), data } };
}
/** A guard where a stray is denned at a line of the crew's. */
export function guardOffers(ctx: Ctx, who: string): Offer[] {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who);
  return st.lines.filter((l) => l.holder === crewId && (st.strays ?? []).some((x) => x.lineId === l.id && x.level === 0)).map((l) => {
    const y = (st.strays ?? []).find((x) => x.lineId === l.id && x.level === 0)!;
    return { asker: "town" as Asker, pay: Math.floor(OUT_FED / 2) * gatePay(st, s, l.good), posting: { kind: "guard" as const, by: "trade", label: `guard, ${l.id}`, ref: l.id },
      text: `${y.name} is denned at ${l.id} and eats half its output. Stand guard there for the shift.` };
  });
}
/**
 * The day sheet's three offers for a box, one from each of three askers, never sorted by pay: the Company's best ticket
 * within reach; the crew's or a neighbour's (a line of your crew short of feed or with its dock nearly full, a debt you
 * owe, a want from a crew you owe, any other want); the town's (its offer, or a guard where a stray is near).
 */
export function threeOffers(ctx: Ctx, who = "you", at?: number): { company?: Offer; crew?: Offer; town?: Offer } {
  const box = boxFor(ctx, who, at);
  const company = companyOffers(ctx, who, box)[0];
  const crew = crewNeighbour(ctx, who, box)[0];
  const town = townOffer(ctx) ?? guardOffers(ctx, who)[0];
  return { company, crew, town };
}
/**
 * The crew's and neighbours' offers in the sheet's order: a line of your crew short of feed or with its dock nearly full,
 * a favour you owe, a crew-mate's debt you may pay for them, a want from a crew you owe (or one a stocktake has posted),
 * the crew's other work, any other want.
 */
export function crewNeighbour(ctx: Ctx, who = "you", at?: number): Offer[] {
  return [...crewOffers(ctx, who, at), ...neighbourOffers(ctx, who, at)].sort((a, b) => (b.need ?? 0) - (a.need ?? 0) || b.pay - a.pay);
}
/** Every offer open to `who` for the box at `at` (their first open box when not named), grouped by asker: the whole board. */
export function wholeBoard(ctx: Ctx, who = "you", at?: number): Offer[] {
  const t = townOffer(ctx), box = boxFor(ctx, who, at);
  return [...companyOffers(ctx, who, box), ...crewOffers(ctx, who, box), ...neighbourOffers(ctx, who, box), ...(t ? [t] : []), ...guardOffers(ctx, who)];
}
/** An offer that pays credits for the posting: a Company waybill, a crew's crates carried off its dock to a sale, a neighbour's want for credits. */
export function paysCredits(o: Offer): boolean {
  if (o.asker === "town" || o.posting.kind === "guard") return false;
  if (o.posting.kind === "crew") return String(o.posting.data?.from ?? "").startsWith("dock:") && o.posting.data?.to !== "store" && !o.text.includes("feeding");
  if (o.posting.kind === "want") return o.posting.data?.favour === undefined && !o.text.includes("for a favour");
  return true;
}
/**
 * Keeper three, ruling R1b (the pin): every posting open to `who` for their box at `at` that brings crates of `good` into
 * their store at that whistle, the most crates for the least laid out first: a hold off their crew's dock (nothing laid
 * out but tolls), then a hold from the gate at its price (R1c: the gate sells every good for a hold home, dearer goods
 * dearer). `pay` is negative for what is laid out. What `who` has posted in the other boxes counts against the dock and
 * the store. goals' YOURS row reads it, and an understudy whose pin wants crates takes one.
 */
export function homeOffers(ctx: Ctx, who: string, at: number, good: Good): Offer[] {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who), pend = pendingFor(ctx, who, at);
  if (!GOODS.includes(good) || storeCap(st, who) - storeOf(ctx, who) - pend.homeAll < HOLD) return [];
  // fix5 (play5: "2 tool steel from the gate, 36 cr out, with 17 cr in the purse" while the crew's dock held 10): what
  // the other boxes lay out comes out of the same purse first, and an offer the resident cannot then pay for is not made.
  const purse = ctx.purse(who) - pendingOutlay(ctx, who, at);
  const out: (Offer & { dock: boolean })[] = [];
  const call = callPlace(ctx, who, at);
  const onCall = `at the call, ${ordinal(call.place)} of ${call.of}`;
  for (const l of st.lines.filter((x) => x.good === good && (x.holder === crewId || x.holder === null))) {
    const ls = s.lines[l.id]!;
    if (ls.dock - (pend.dockOut[l.id] ?? 0) < HOLD) continue;
    const spec: RunSpec = { from: `dock:${l.id}`, good, crates: HOLD, to: "store" };
    const q = quoteRun(ctx, spec, who);
    if (!q.ok || q.crates < HOLD || q.buy + q.toll > purse) continue;
    const own = l.holder === crewId;
    // R8: a Company dock's crates are bought at the dock's rate and taken at the call, so an earlier name may empty it.
    out.push({ asker: own ? "crew" : "company", dock: own, pay: -(q.buy + q.toll), posting: crewPosting(ctx, spec, `home, ${HOLD} ${GOOD_LABEL[good]}`),
      text: own ? `Carry ${HOLD} ${GOOD_LABEL[good]} home off the ${l.id} dock${q.toll ? `, ${q.toll} cr in tolls` : ", nothing laid out"}.`
        : `Carry ${HOLD} ${GOOD_LABEL[good]} home off the Company's ${l.id} dock, ${ls.dock} on it, ${onCall}: ${q.buy + q.toll} cr out.` });
  }
  const spec: RunSpec = { from: "gate", good, crates: HOLD, to: "store" };
  const q = quoteRun(ctx, spec, who);
  if (q.ok && q.buy + q.toll <= purse) out.push({ asker: "company", dock: false, pay: -(q.buy + q.toll), posting: crewPosting(ctx, spec, `home, ${HOLD} ${GOOD_LABEL[good]}`),
    text: gateBacked(good) ? `${HOLD} ${GOOD_LABEL[good]} home from the gate, ${q.buy + q.toll} cr out.` : `${HOLD} ${GOOD_LABEL[good]} home from the gate, ${s.gate[good] ?? 0} in stock, ${onCall}: ${q.buy + q.toll} cr out.` });
  // The crew's own dock first whenever it holds the good: its crates cost the tolls only. Then the cheapest.
  return out.sort((a, b) => Number(b.dock) - Number(a.dock) || b.pay - a.pay).map(({ dock: _d, ...o }) => o);
}
/**
 * R8: what a want for a hold of `g` carried home to `who`'s store puts up with the Company: the rate at home and a little
 * over, a crate, with no premium. A carrier with the crates on their own crew's dock is paid it for a box (about one and
 * a half of the day rate); the asker pays about what the hold and a box would cost them, and keeps the box.
 */
export function homeWantPrice(ctx: Ctx, who: string, g: Good): number {
  const s = slice(ctx);
  return HOLD * (rate(s, homeDistrict(ctx.state, crewOf(ctx, who)), g) + WANT_OVER);
}
/**
 * R8: `who` posts a want for a hold of `g` carried home to their store. The credits are put up with the Company now, from
 * their own purse, and come back if it lapses. Any neighbour may carry it for those credits; if nobody has in two
 * whistles the Company's carters bring it. It takes no box. Returns why it was refused, or null.
 */
export function postHomeWant(ctx: Ctx, who: string, g: Good): string | null {
  const st = ctx.state, s = slice(ctx);
  if (!GOODS.includes(g)) return "No such good";
  if (s.wants.filter((w) => w.home && w.who === who && w.got < w.qty && w.until > st.clock.shift).length >= HOME_WANTS_MAX) return `${HOME_WANTS_MAX} wants for a hold home are open already`;
  if (storeCap(st, who) - storeOf(ctx, who) - (pendingFor(ctx, who).homeAll ?? 0) - homeWantsOpen(s, who, st.clock.shift) < HOLD) return "No room in the store for another hold";
  const price = homeWantPrice(ctx, who, g);
  if (!ctx.debit(who, price, "a want put up with the Company")) return `Needs ${price} cr`;
  s.wants.push({ id: newId(s, "w"), by: crewOf(ctx, who), lineId: "home", home: true, good: g, qty: HOLD, got: 0, price, favour: false, who, escrow: price, posted: st.clock.shift, until: st.clock.shift + homeWantStands(g) });
  if (who === "you") ctx.seen("you");
  return null;
}
/**
 * Whistles a want for a hold home stands: grit and coolant until the carters bring it (five whistles untaken, one more
 * to stand); a made good HOME_WANT_STANDS, for neighbours only.
 */
export function homeWantStands(g: Good): number { return gateBacked(g) || !DAY_TUNE.made ? CARTER_WAIT_HOME + 1 : HOME_WANT_STANDS; }
/** Whether the carters stand behind a want for a hold home of `g`: grit and coolant. */
export const cartersBring = (g: Good): boolean => gateBacked(g) || !DAY_TUNE.made;
/** R8: wants for a hold home one resident may have open at once. */
export const HOME_WANTS_MAX = 4;
/** Crates `who` has wanted home and not yet had. */
export function homeWantsOpen(s: TradeSlice, who: string, shift: number): number {
  return s.wants.filter((w) => w.home && w.who === who && w.got < w.qty && w.until > shift).reduce((a, w) => a + w.qty - w.got, 0);
}
/**
 * fix5: what one of `who`'s postings lays out of their purse at its whistle, as it stands now: goods bought at the gate or
 * a Company dock and the tolls on the way, for a crew carry; a town carry at the gate's published price. 0 for the rest.
 */
export function postingOutlay(ctx: Ctx, who: string, p: Box | null | undefined): number {
  if (!p) return 0;
  const g = String(p.data?.good ?? "") as Good;
  if (!GOODS.includes(g)) return 0;
  if (p.kind === "town") {
    if (typeof p.data?.cost === "number" && p.data.cost > 0) return p.data.cost;
    const v = (slice(ctx).rates as { gate?: Partial<Record<Good, number>> }).gate?.[g];
    return HOLD * (typeof v === "number" && v > 0 ? Math.round(v) : gatePay(ctx.state, slice(ctx), g));
  }
  if (p.kind !== "crew" || p.by !== "trade") return 0;
  const from = String(p.data?.from ?? ""), to = String(p.data?.to ?? "");
  if (!from || !to) return 0;
  const q = quoteRun(ctx, { from, good: g, crates: HOLD, to }, who);
  return Math.max(0, q.buy + q.toll);
}
/** fix5: what `who`'s postings in the boxes other than `at` will lay out of their purse. */
export function pendingOutlay(ctx: Ctx, who: string, at: number): number {
  let n = 0;
  for (const b of ctx.boxes()) if (b !== at) n += postingOutlay(ctx, who, ctx.posting(who, b));
  return n;
}
/** Keeper three, ruling R1b: the best-paid posting open to `who` for their box at `at`, or null. It takes account of the boxes `who` has filled. */
export function bestPaidOffer(ctx: Ctx, who: string, at: number): Offer | null {
  return wholeBoard(ctx, who, at).filter(paysCredits).sort((a, b) => b.pay - a.pay)[0] ?? null;
}
/**
 * Keeper three, ruling R4 (PASSED prints consequences only): what came of a trade offer `who` passed for the box at `at`
 * (`kind` and `ref` as the posting had them), in one sentence, or null when nothing happened because of it. Called by
 * goals after the whistle at `at` settled; only what that whistle did is said: a line of the crew's left unfed, or
 * stopped by a full dock; a want filled by another resident, by the Company's carters, or left to lapse; a stray that
 * ate an unguarded line's output. A Company waybill passed is never a consequence: somebody else carries it, or it stands.
 */
export function passedConsequence(ctx: Ctx, who: string, at: number, kind: string, ref: string): string | null {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who);
  if (kind === "crew") {
    if (ref.startsWith("home:gate:")) return null;
    const offDock = ref.startsWith("home:") || ref.startsWith("dock:");
    const lineId = offDock ? ref.slice(5) : ref;
    const l = lineById(st, lineId), ls = s.lines[lineId];
    if (!l || !ls || l.holder !== crewId) return null;
    if (ls.dock >= DOCK_CAP && ls.lastMade === 0) return `Line ${l.id} stopped: its dock is full, ${ls.dock} of ${DOCK_CAP}.`;
    if (offDock) return null;
    const short = RECIPE[l.good].filter((g) => (ls.bin[g] ?? 0) < FEED);
    if (short.length) return `Nobody fed ${l.id}: its ${short.map((g) => GOOD_LABEL[g]).join(" and ")} bin is empty, and it makes ${OUT_UNFED} crate a shift, not ${OUT_FED}.`;
    return null;
  }
  if (kind === "want") {
    const e = (s.wantLog ?? []).find((x) => x.id === ref && x.at === at);
    if (!e) return null;
    const whose = e.who === who ? "your" : e.who ? `${nameOf(ctx, e.who)}'s` : `${crewName(ctx, e.by)}'s`;
    const what = `${whose} want for ${e.qty} ${GOOD_LABEL[e.good]} ${e.lineId === "home" ? "carried home" : `at the ${e.lineId} bin`}`;
    if (e.end === "lapsed") return `${what.charAt(0).toUpperCase()}${what.slice(1)} lapsed unfilled.`;
    if (e.end === "carters") return `The Company's carters filled ${what}, which had stood untaken.`;
    if (e.filler && e.filler !== who) return `${NameOf(ctx, e.filler)} carried on ${what}.`;
    return null;
  }
  if (kind === "guard") {
    const l = lineById(st, ref), ls = s.lines[ref];
    const y = (st.strays ?? []).find((x) => x.lineId === ref && x.level === 0);
    if (!l || !ls || !y || l.holder !== crewId || (ls.guardUntil ?? -1) > relShift(at) || ls.lastMade < 2) return null;
    return `${y.name} took ${Math.floor(ls.lastMade / 2)} of the ${ls.lastMade} ${GOOD_LABEL[l.good]} ${l.id} made, unguarded.`;
  }
  return null;
}
/** R9: the note on a box that was left open and worked on the Company's waybill at the call. */
export const OPEN_NOTE = "the box was open: the Company's waybill at the call";
/** The note on a box left open that worked its crew's dock instead (the dock standing at CREW_DOCK_CALL or more). */
export const OPEN_DOCK_NOTE = "the box was open, the crew's dock stood at";
export function openDockNote(stood: number): string { return `${OPEN_DOCK_NOTE} ${stood} of ${DOCK_CAP}, and a dock at ${OPEN_DOCK_CALL} or more comes before the Company's waybill`; }
/** Whether a settled record is a box left open (worked on a waybill or on the crew's dock), not a posting. */
export function wasOpen(d: { note?: string }): boolean { return d.note === OPEN_NOTE || (d.note ?? "").startsWith(OPEN_DOCK_NOTE); }
/** What a posting printed it would come to, for the fallback's cap; the gate's day rate when it printed nothing. */
function printedWorth(p: Box): number {
  const v = Number(p.data?.pay);
  return Number.isFinite(v) ? v : GATE_CARRIAGE;
}
/**
 * Put an offer in `who`'s box at `at`. A box holds one posting: a second post for the same whistle is refused. A trade
 * posting keeps what its offer printed it would come to (a hold home, the crates at the gate's price), so that a job
 * gone by its whistle never falls back to work that pays more (keeper three, R7 iii).
 */
export function postOffer(ctx: Ctx, who: string, at: number, o: Offer): { ok: boolean; why?: string } {
  if (o.posting.kind === "want" && o.posting.data?.favour === undefined) {
    const w = slice(ctx).wants.find((x) => x.id === o.posting.ref);
    if (!w || w.got >= w.qty) return { ok: false, why: "That want is filled" };
  }
  if (o.posting.by !== "trade" || o.posting.data?.pay !== undefined) return ctx.post(who, at, o.posting);
  const home = o.posting.kind === "crew" && o.posting.data?.to === "store" && GOODS.includes(o.posting.data?.good as Good);
  const pay = home ? HOLD * gatePay(ctx.state, slice(ctx), o.posting.data!.good as Good) + o.pay : o.pay;
  return ctx.post(who, at, { ...o.posting, data: { ...(o.posting.data ?? {}), pay } });
}
/** The first of `who`'s boxes still open, or null. */
export function firstOpenBox(ctx: Ctx, who = "you"): number | null {
  return ctx.boxes().find((at) => !ctx.posting(who, at)) ?? null;
}

// ---------------------------------------------------------------- the sheet's rows

export interface SheetRow { who: string; name: string; boxes: { at: number; posting: Box | null }[] }
/** YOU and your crew-mates, each with their three boxes. Postings are shown to the crew and nobody else until the whistle. */
export function sheetRows(ctx: Ctx, who = "you"): SheetRow[] {
  const crewId = crewOf(ctx, who);
  const ids = [who, ...(ctx.crew(crewId)?.members ?? []).filter((m) => m !== who)];
  return ids.map((id) => ({ who: id, name: id === "you" ? "YOU" : nameOf(ctx, id), boxes: ctx.boxes().map((at) => ({ at, posting: ctx.posting(id, at) })) }));
}

// ---------------------------------------------------------------- settling the whistle

/** Pay a resident (n > 0) or take from their purse (n < 0), through the core's purses. */
function credit(ctx: Ctx, who: string, n: number, why: string): boolean {
  if (!n) return true;
  if (n > 0) { ctx.credit(who, n, why); return true; }
  return ctx.debit(who, -n, why);
}

/** Move a hold for `who` as quoted: take, deliver, pay the tolls into the chest, pay or charge the carrier. */
function carry(ctx: Ctx, spec: RunSpec, who: string, favour = false): Quote {
  const st = ctx.state, s = slice(ctx);
  const q = quoteRun(ctx, spec, who, { favour });
  if (!q.ok) return q;
  const n = q.crates, g = spec.good;
  // What is bought is paid for first, from the carrier's purse; a carrier who cannot pay does not carry.
  if (!credit(ctx, who, -(q.buy + q.toll), "goods bought for a posting")) return { ...q, ok: false, why: `Needs ${q.buy + q.toll} cr` };
  if (spec.from === "store") {
    if (!ctx.unstock(who, g, n)) { credit(ctx, who, q.buy + q.toll, "goods bought for a posting, returned"); return { ...q, ok: false, why: "The crates are not in the store" }; }
    // Handed back at the gate, the town's crates go first; anywhere else only the resident's own went.
    trimTown(ctx, who, g, spec.to === "gate" ? n : 0);
  }
  else if (spec.from === "gate") {
    // What the gate lacks for a hold home of grit or coolant comes in from the crusher and the wells, booked in.
    const short = Math.max(0, n - (s.gate[g] ?? 0));
    if (short) { s.gate[g] = (s.gate[g] ?? 0) + short; s.ledger.in += short; }
    s.gate[g] -= n;
  } else if (spec.from === "wells") s.wells -= n;
  else s.lines[spec.from.slice(5)]!.dock -= n;
  if (spec.to === "store") ctx.stock(who, g, n);
  else if (spec.to.startsWith("home:")) ctx.stock(spec.to.slice(5), g, n);
  else if (spec.to === "gate") s.gate[g] = (s.gate[g] ?? 0) + n;
  else {
    const ls = s.lines[spec.to.slice(4)]!;
    const into = Math.min(n, Math.max(0, BIN_CAP - (ls.bin[g] ?? 0)));
    ls.bin[g] = (ls.bin[g] ?? 0) + into;
    if (n > into) s.gate[g] = (s.gate[g] ?? 0) + n - into;
    ls.by = { who, shift: st.clock.shift, good: g, n };
  }
  for (const t of q.tollTo) { s.tolls[t.holder] = (s.tolls[t.holder] ?? 0) + t.credits; if (st.town) st.town.chest = (st.town.chest ?? 0) + t.credits; }
  if (spec.to === "gate" || spec.from === "gate") publishGate(st, s);
  return q;
}

/**
 * Settle every posting trade owns at this whistle, in the order of call. A contested Company ticket goes to the earlier
 * name, and the other is paid the bin's next ticket. A posting whose ticket or job is gone by its turn on the call (a box
 * filled two whistles ahead whose bin was filled meanwhile, a dock a crew-mate cleared, a want filled earlier on the
 * call) takes the best Company ticket left at that whistle that pays no more than the job it replaces printed, and only
 * when none is left the gate's day rate. Nobody is credited more than one posting a shift.
 */
export function settle(ctx: Ctx): Done[] {
  const st = ctx.state, s = slice(ctx), at = nowAbs(st), shift = st.clock.shift;
  const order = callOrder(ctx, at);
  // Keeper four, ruling R9: a box left open is worked on the Company's waybill as the call gives it, for every resident
  // whose lamp is lit (a house whose lamp is out works no boxes). It takes its turn on the call with the postings.
  const opened = order.filter((who) => !ctx.posting(who, at) && ctx.lampLit(who) && !!ctx.resident(who));
  const posts: { who: string; p: Box | null }[] = [...ctx.postingsAt(at, "trade"), ...opened.map((who) => ({ who, p: null }))]
    .sort((a, b) => order.indexOf(a.who) - order.indexOf(b.who));
  const tickets = companyTickets(ctx);
  const taken = new Set<string>();
  const credited = new Set<string>();
  const done: Done[] = [];
  const firstShort = new Map<string, { who: string; place: number }>();
  /**
   * The ticket a posting takes at its turn on the call: the ticket it asked for while one on that key still pays what was
   * printed; when that is gone, the best ticket left that pays no more than the job it replaces (`cap`: what the job
   * printed, and never under the gate's day rate), the bin's next ticket among them (keeper three, R7 iii: before, the
   * best ticket left anywhere, which could pay more than the job posted). Its goods are moved; undefined if none will go.
   */
  const ticketLeft = (key: string | undefined, printed: number | undefined, cap: number): Ticket | undefined => {
    const open = tickets.filter((x) => !taken.has(x.id));
    const asked = key ? open.find((x) => x.key === key) : undefined;
    const best = open.filter((x) => x.pay <= Math.max(cap, GATE_CARRIAGE)).sort((a, b) => b.pay - a.pay || Number(b.key === key) - Number(a.key === key) || a.rank - b.rank);
    const ordered = asked && printed !== undefined && asked.pay >= printed ? [asked, ...best.filter((x) => x !== asked)] : best;
    for (const t of ordered) {
      // The Company's goods move from its source to its bin; if its source ran dry this whistle, the next source.
      taken.add(t.id);
      if (companyMove(ctx, t)) return t;
    }
    return undefined;
  };
  /**
   * A box left open works the crew's own dock before the Company's waybill, only while that dock stood at OPEN_DOCK_CALL
   * or more once the line had made at this whistle, and only with no carry off it posted by a member whose lamp is lit:
   * the first open box on the call carries one hold, and no other open box does at that whistle. The hold is sold as a posted carry off the dock would be: the best bin or the gate, else the gate.
   * Not heard as a deed (no runSold): nothing was pressed. Below the call an open box takes the Company's waybill.
   */
  const openCarried: Record<string, number> = {};
  const stoodAt: Record<string, number> = Object.fromEntries(st.lines.map((l) => [l.id, s.lines[l.id]?.dock ?? 0]));
  const openDock = (who: string): { q: Quote; spec: RunSpec; l: WorksLine; stood: number; chalk?: Chalk } | null => {
    const crewId = crewOf(ctx, who), members = ctx.crew(crewId)?.members ?? [];
    for (const l of st.lines) {
      const ls = s.lines[l.id], stood = stoodAt[l.id] ?? 0;
      if (!ls || stood < OPEN_DOCK_CALL || l.holder !== crewId || !mayCarry(ctx, l, who)) continue;
      // Chalked LEAVE: an open box takes the Company's waybill and leaves the dock to fill.
      const chalk = chalkOn(st, l);
      if (chalk?.mark === "leave") continue;
      // A carry posted by a member whose lamp is out will not go off the dock (mayCarry), so it does not count as posted.
      const carries = members.filter((m) => { const x = ctx.posting(m, at); return x?.kind === "crew" && x.by === "trade" && String(x.data?.from ?? "") === `dock:${l.id}` && ctx.lampLit(m); });
      const n = carries.length + (openCarried[l.id] ?? 0), left = ls.dock - HOLD * carries.filter((m) => !credited.has(m)).length;
      // A rescue, not a share of the carrying: one hold a whistle, and none where a carry is posted or made already.
      if (n > 0 || left < OPEN_DOCK_CALL) continue;
      const cs = chalk ? chalkSpec(ctx, who, l) : null;
      const sale = cs?.spec ?? dockSale(ctx, who, l, null, false)?.spec;
      let spec: RunSpec = sale ?? { from: `dock:${l.id}`, good: l.good, crates: HOLD, to: "gate" }, q = carry(ctx, spec, who);
      if (!q.ok && spec.to !== "gate") { spec = { ...spec, to: "gate" }; q = carry(ctx, spec, who); }
      if (!q.ok) continue;
      if (cs?.town && spec.to === "store") markTown(ctx, who, l.good, q.crates);
      openCarried[l.id] = (openCarried[l.id] ?? 0) + 1;
      return { q, spec, l, stood, ...(chalk ? { chalk: chalk.mark } : {}) };
    }
    return null;
  };
  for (const { who, p } of posts) {
    if (credited.has(who)) continue;
    credited.add(who);
    const place = order.indexOf(who) + 1;
    const rec = (kind: string, label: string, net: number, note?: string) => done.push({ who, at, kind, label, net, place, ...(note ? { note } : {}) });
    // A hold carried is heard by the town, the docket, knock-on and the Audit (EV.runSold, kept under its old name).
    const heard = (good: Good, crates: number, credits: number, from: string, to: string) =>
      ctx.emit(EV.runSold, { who, good, crates, credits, road: `${srcLabel(ctx, from)} to ${dstLabel(ctx, to)}` });
    const payTicket = (t: Ticket, note: string) => {
      if (t.short && !firstShort.has(t.key)) firstShort.set(t.key, { who, place });
      credit(ctx, who, t.pay, "a Company waybill");
      if (t.to.startsWith("bin:")) s.paidWk = (s.paidWk ?? 0) + Math.max(0, t.pay - HOLD * rate(s, lineById(st, t.to.slice(4))!.district, t.good));
      rec("company", `carried ${t.label}`, t.pay, note);
      // A box left open is the Company's work, not a deed of the resident's: nothing hears it (no Induction row, no
      // ambition's hold, no first carried).
      if (note !== OPEN_NOTE) heard(t.good, HOLD, t.pay, t.from, t.to);
    };
    if (!p) {
      const dc = openDock(who);
      if (dc) {
        const { q, spec, l } = dc, g = GOOD_LABEL[l.good], toLine = spec.to.startsWith("bin:") ? lineById(st, spec.to.slice(4)) : undefined;
        const where = spec.to === "gate" ? "sold it at the gate" : spec.to === "store" ? "carried it home, the town's crates" : toLine?.holder === crewOf(ctx, who) ? `put it in the crew's ${toLine.id} bin, feeding it` : `sold it at the ${spec.to.slice(4)} bin`;
        if (q.pay) credit(ctx, who, q.pay, "the crew's crates sold");
        rec("crew", `took a hold of ${g} off the crew's ${l.id} dock and ${where}${q.toll ? `, ${q.toll} cr in tolls` : ""}`, q.pay - q.buy - q.toll, `${openDockNote(dc.stood)}${dc.chalk ? `; the dock was chalked ${CHALK_LABEL[dc.chalk]}` : ""}`);
        continue;
      }
      const t = ticketLeft(undefined, undefined, Infinity);
      if (t) payTicket(t, OPEN_NOTE);
      else { credit(ctx, who, GATE_CARRIAGE, "gate carriage"); rec("company", "did a hold of carriage at the gate", GATE_CARRIAGE, OPEN_NOTE); }
      continue;
    }
    /** The job posted could not go: the best ticket left that pays no more than the job did, or a hold of carriage at the gate. */
    const instead = (why: string) => {
      const t = ticketLeft(undefined, undefined, printedWorth(p));
      if (t) { payTicket(t, `${why}; the best waybill left`); return; }
      credit(ctx, who, GATE_CARRIAGE, "gate carriage");
      rec("company", "did a hold of carriage at the gate", GATE_CARRIAGE, why);
    };
    if (p.kind === "company") {
      if (p.ref === "gate") { credit(ctx, who, GATE_CARRIAGE, "gate carriage"); rec("company", "did a hold of carriage at the gate", GATE_CARRIAGE); continue; }
      const printed = Number(p.data?.pay);
      const t = ticketLeft(String(p.ref), Number.isFinite(printed) ? printed : 0, Number.isFinite(printed) ? printed : GATE_CARRIAGE);
      if (t && t.key === p.ref) payTicket(t, t.rank > 0 ? "the next waybill" : t.short ? "the short waybill" : "the first waybill");
      else if (t) payTicket(t, `the ${String(p.ref).split(":")[1] ?? ""} waybills were gone; the best waybill left`);
      else { credit(ctx, who, GATE_CARRIAGE, "gate carriage"); rec("company", "did a hold of carriage at the gate", GATE_CARRIAGE, "every waybill was gone"); }
    } else if (p.kind === "crew") {
      const spec: RunSpec = { from: String(p.data?.from ?? ""), good: String(p.data?.good ?? "grit") as Good, crates: HOLD, to: String(p.data?.to ?? "") };
      let q = carry(ctx, spec, who), moved = spec, note: string | undefined;
      // A carry off the crew's own dock whose bin is gone by its whistle (the line changed hands, the bin filled) still
      // clears the dock: the best sale left for the hold, at no more than the job printed (and never under the day rate).
      const dockLine = spec.from.startsWith("dock:") && spec.to !== "store" ? lineById(st, spec.from.slice(5)) : undefined;
      if (!q.ok && dockLine && dockLine.holder === crewOf(ctx, who)) {
        const cap = Math.max(printedWorth(p), GATE_CARRIAGE), was = q.why;
        const alt = [dockSale(ctx, who, dockLine, null, false)?.spec, { ...spec, to: "gate" }].find((x) => {
          if (!x || x.to === spec.to) return false;
          const a = quoteRun(ctx, x, who);
          return a.ok && a.pay - a.buy - a.toll <= cap;
        });
        if (alt) { q = carry(ctx, alt, who); moved = alt; note = `${was ?? "the bin was gone"}; carried to ${dstLabel(ctx, alt.to)} instead`; }
      }
      if (!q.ok) { instead(q.why ?? "the crew's job could not go"); continue; }
      if (q.pay) credit(ctx, who, q.pay, "the crew's crates sold");
      // A hold carried home off a dock chalked HOME FOR THE TOWN is the town's.
      const forTown = p.data?.town === true && moved.to === "store";
      if (forTown) markTown(ctx, who, moved.good, q.crates);
      rec("crew", `carried ${q.label}`, q.pay - q.buy - q.toll, q.feeds ? "feeding the crew's line" : forTown ? "the town's crates, for the scheme, the train or the gate" : note);
      heard(moved.good, q.crates, q.pay, moved.from, moved.to);
    } else if (p.kind === "want") {
      const fid = p.data?.favour;
      if (fid !== undefined) {
        const f = s.favours.find((x) => x.id === String(fid));
        if (!f || !open(f) || !f.call) { rec("want", "found the favour already paid", 0); continue; }
        const r = payFavour(ctx, f, who);
        if (!r.ok) { instead(r.why ?? "the favour could not be paid"); continue; }
        rec("want", `paid the favour ${f.owedBy === who ? "owed" : `${nameOf(ctx, f.owedBy)} owed`} to ${nameOf(ctx, f.heldBy)}`, -r.cost);
        continue;
      }
      const w = s.wants.find((x) => x.id === p.ref);
      const sup = w && w.got < w.qty && w.until > shift && !(w.home && w.who === who) ? supplyFor(ctx, who, w.good, w.home ? `home:${w.who}` : `bin:${w.lineId}`) : null;
      if (!w || !sup) { instead(w && w.got >= w.qty ? "the want was filled by an earlier name on the call" : "the want could not be carried"); continue; }
      const q = carry(ctx, sup.spec, who);
      if (!q.ok) { instead(q.why ?? "the want could not be carried"); continue; }
      fillWant(ctx, w, who, q.crates);
      if (w.who) ctx.did(who, w.who, 1, `carried ${q.crates} ${GOOD_LABEL[w.good]} ${w.home ? "home" : `to the ${w.lineId} bin`} on a want`);
      if (!w.favour) credit(ctx, who, w.price, "a neighbour's want");
      rec("want", `carried ${q.label} on ${w.who ? `${nameOf(ctx, w.who)}'s` : `${crewName(ctx, w.by)}'s`} want`, (w.favour ? 0 : w.price) - q.buy - q.toll, w.favour ? "for a favour" : undefined);
      heard(w.good, q.crates, w.favour ? 0 : w.price, sup.spec.from, sup.spec.to);
    } else if (p.kind === "guard") {
      const ls = s.lines[String(p.ref)];
      if (ls) ls.guardUntil = Math.max(ls.guardUntil ?? -1, shift + 1);
      rec("guard", `stood guard at ${p.ref}`, 0);
    }
  }
  // What was passed over: the short tickets that went, and to whom, for the report.
  s.done = done;
  const mine = done.find((d) => d.who === "you");
  if (mine) {
    s.mine = [mine, ...s.mine].slice(0, 8);
    const pass: string[] = [];
    for (const [key, x] of firstShort) if (x.who !== "you" && !wasOpen(mine)) {
      const next = tickets.find((t) => t.key === key && t.rank === 1);
      const nextTaken = next ? taken.has(next.id) : false;
      pass.push(`The ${key.split(":")[1]} short waybill went to ${nameOf(ctx, x.who)}, ${ordinal(x.place)} on the call.${next ? ` The next paid ${next.pay} cr and ${nextTaken ? "was taken" : "nobody took it"}.` : ""}`);
    }
    ctx.notice(`${st.player.bot.name} ${mine.label}${mine.net ? `. ${mine.net > 0 ? `${mine.net} cr paid out` : `${-mine.net} cr laid out`}` : ""}${mine.note ? ` (${mine.note})` : ""}.${pass.length ? ` Passed: ${pass.slice(0, 2).join(" ")}` : ""}`, { place: "trade", cause: wasOpen(mine) ? "The Company" : st.player.name });
  }
  return done;
}
/** The Company's goods for a ticket move from its source to its bin, or off its dock to the gate. */
function companyMove(ctx: Ctx, t: Ticket): boolean {
  const st = ctx.state, s = slice(ctx);
  let from = t.from;
  if (t.to.startsWith("bin:") && (s.lines[t.to.slice(4)]?.bin[t.good] ?? 0) + HOLD > BIN_CAP) return false;
  const has = (f: string) => f === "gate" ? (s.gate[t.good] ?? 0) >= HOLD : f === "wells" ? s.wells >= HOLD : (s.lines[f.slice(5)]?.dock ?? 0) >= HOLD;
  if (!has(from)) {
    if (t.to === "gate") return false;
    const alt = companySource(st, s, t.good, HOLD);
    if (!alt) return false;
    from = alt.from;
  }
  if (from === "gate") s.gate[t.good] -= HOLD; else if (from === "wells") s.wells -= HOLD; else s.lines[from.slice(5)]!.dock -= HOLD;
  if (t.to === "gate") s.gate[t.good] = (s.gate[t.good] ?? 0) + HOLD;
  else { const ls = s.lines[t.to.slice(4)]!; ls.bin[t.good] = (ls.bin[t.good] ?? 0) + HOLD; }
  return true;
}
function fillWant(ctx: Ctx, w: Want, who: string, n: number): void {
  const st = ctx.state;
  w.got += n;
  if (w.got < w.qty) return;
  // What the asker put up has paid the carrier.
  if (w.escrow) w.escrow = 0;
  logWant(ctx, w, "filled", who);
  ctx.emit(EV.wantFilled, { who, wantId: w.id, crewId: w.by });
  if (w.home) {
    if (w.who === "you") ctx.notice(`${whoName(ctx, who)} carried ${n} ${GOOD_LABEL[w.good]} home to you on your want, for the ${w.price} cr you put up.`, { place: "trade", cause: whoName(ctx, who) });
    else if (who === "you") ctx.notice(`You carried ${n} ${GOOD_LABEL[w.good]} home to ${whoName(ctx, w.who ?? "")} on a want, for ${w.price} cr.`, { place: "trade", cause: whoName(ctx, w.who ?? "") });
    return;
  }
  if (w.favour) {
    const asker = w.who ?? (ctx.crew(w.by)?.members ?? [])[0] ?? w.by;
    addFavour(ctx, asker, who, `${n} ${GOOD_LABEL[w.good]} to the ${w.lineId} bin`);
    if (who === "you") ctx.notice(`${whoName(ctx, asker)} owes you a favour for ${n} ${GOOD_LABEL[w.good]} to the ${w.lineId} bin. Entered in the ledger at the gate.`, { place: "trade", cause: whoName(ctx, asker) });
    else if (asker === "you") ctx.notice(`${whoName(ctx, who)} carried on your want at the ${w.lineId} bin. You owe ${nameOf(ctx, who)} a posting.`, { place: "trade", cause: whoName(ctx, who) });
  } else if (w.who === "you") {
    ctx.notice(`${whoName(ctx, who)} carried on your want at the ${w.lineId} bin, for the ${w.price} cr you put up.`, { place: "trade", cause: whoName(ctx, who) });
  }
}

// ---------------------------------------------------------------- production

export function alight(st: WorldState, lineId: string): boolean { return Number(st.flags?.[`lines.fire.${lineId}`] ?? 0) > st.clock.shift; }
export function hoardOf(stray: { hoard?: Partial<Record<Good, number>> }): number { return sum(Object.values(stray.hoard ?? {}).map((v) => v ?? 0)); }

/**
 * Each line makes into its dock: 2 fed, 1 unfed, and a fed line eats 1 of each input every EAT_EVERY shifts. A full dock stops
 * it. A stray denned beside it takes half. A crew's dock is the crew's: a crate on it belongs to whoever's machine carries
 * it off. The crusher and the wells feed the gate; the Company's own cart sees only to a bin standing empty or a dock
 * standing full; the gate ships a share of its stock away.
 */
export function produce(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  const lineMul = ctx.mod(MOD.lineOutput, 1);
  for (const l of st.lines) {
    const ls = s.lines[l.id]!;
    ls.lastMade = 0;
    if (ls.dock >= DOCK_CAP) { ls.fed = false; continue; }
    const ins = RECIPE[l.good];
    const fed = ins.every((g) => (ls.bin[g] ?? 0) >= FEED);
    ls.fed = fed;
    if (fed) {
      ls.half = (ls.half ?? 0) + 1;
      if (ls.half >= EAT_EVERY) { ls.half = 0; for (const g of ins) { ls.bin[g] = (ls.bin[g] ?? 0) - FEED; s.ledger.eaten += FEED; } }
    }
    let mul = lineMul;
    if (l.holder === null) mul *= ctx.mod(MOD.companyOutput, 1);
    if (SCARCE.includes(l.good)) mul *= ctx.mod(MOD.glassSteelOutput, 1);
    if (alight(st, l.id)) mul *= 0.5;
    const out = Math.max(0, Math.round((fed ? OUT_FED : OUT_UNFED) * mul));
    const stray = (st.strays ?? []).find((x) => x.lineId === l.id && x.level === 0);
    const guarded = (ls.guardUntil ?? -1) > shift;
    const toStray = stray && !guarded ? Math.floor(out / 2) : 0;
    const toDock = Math.min(out - toStray, DOCK_CAP - ls.dock);
    if (stray && toStray) {
      const room = Math.max(0, DOCK_CAP - hoardOf(stray)), kept = Math.min(toStray, room);
      if (kept) stray.hoard[l.good] = (stray.hoard[l.good] ?? 0) + kept;
      s.ledger.out += toStray - kept;
    }
    ls.dock += toDock;
    const made = toStray + toDock;
    s.ledger.made += made;
    ls.lastMade = made;
    if (l.holder && made > 0) ctx.emit(EV.lineOutput, { lineId: l.id, good: l.good, crates: made, crewId: l.holder, stray: toStray, toStore: 0, toDock, toMates: 0 });
  }
  const grit = Math.round(CRUSHER_OUT * ctx.mod(MOD.companyOutput, 1));
  s.gate.grit += grit;
  const coolant = Math.round(WELLS_OUT * ctx.mod(MOD.wellsOutput, 1));
  s.wells += coolant;
  s.ledger.raw += grit + coolant;
  if (s.wells > WELLS_CAP) { s.gate.coolant += s.wells - WELLS_CAP; s.wells = WELLS_CAP; }
  // The cart: a Company bin that has stood empty two whistles untaken gets a hold from the gate (a resident who turns up
  // has first call on its short ticket), and a full Company dock sends a hold to the gate.
  let cart = CART_HOLDS;
  for (const l of st.lines.filter((x) => x.holder === null)) {
    const ls = s.lines[l.id]!;
    if (cart > 0 && ls.dock >= DOCK_CAP) { ls.dock -= HOLD; s.gate[l.good] = (s.gate[l.good] ?? 0) + HOLD; cart--; }
    for (const g of RECIPE[l.good]) {
      const since = ls.empty?.[g];
      if (cart <= 0 || (ls.bin[g] ?? 0) > 0 || since === undefined || shift - since < CARTER_WAIT || (s.gate[g] ?? 0) - (RAW.includes(g) ? GATE_TARGET / 2 : 0) < HOLD) continue;
      s.gate[g] -= HOLD; ls.bin[g] = (ls.bin[g] ?? 0) + HOLD; cart--;
    }
  }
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
    if (ls.dock >= DOCK_CAP - HOLD) ls.f++;
    const ins = RECIPE[l.good];
    if (ins.some((g) => (ls.bin[g] ?? 0) < FEED)) ls.bs++;
    if (ins.length && ins.every((g) => (ls.bin[g] ?? 0) >= BIN_CAP)) ls.bf++;
    for (const g of ins) {
      if ((ls.bin[g] ?? 0) > 0) { if (ls.empty) delete ls.empty[g]; }
      else (ls.empty ??= {})[g] ??= ctx.state.clock.shift;
    }
  }
}

// ---------------------------------------------------------------- the schedule of rates

function reckon(ctx: Ctx, s: TradeSlice, from: Table, week: number): Posting {
  const st = ctx.state, n = SHIFTS_PER_WEEK;
  const post: Posting = { week: week + 1, table: {}, moved: {}, why: {}, moves: [] };
  for (const d of districts(st)) {
    post.table[d] = { ...from[d]! };
    const lns = st.lines.filter((l) => l.district === d);
    for (const g of GOODS) {
      const key = `${d}:${g}`, cur = from[d]![g];
      const makers = lns.filter((l) => l.good === g), eaters = lns.filter((l) => RECIPE[l.good].includes(g));
      let dir = 0, why = "";
      if (makers.length) {
        const e = sum(makers.map((l) => s.lines[l.id]!.e)), f = sum(makers.map((l) => s.lines[l.id]!.f)), of = makers.length * n;
        if (e > of / 2) { dir = 1; why = `docks empty ${e} shifts of ${of}`; } else if (f > of / 2) { dir = -1; why = `docks full ${f} shifts of ${of}`; }
      }
      if (!dir && eaters.length) {
        const sh = sum(eaters.map((l) => s.lines[l.id]!.bs)), fu = sum(eaters.map((l) => s.lines[l.id]!.bf)), of = eaters.length * n;
        if (sh > of / 2) { dir = 1; why = `bins short ${sh} shifts of ${of}`; } else if (fu > of / 2) { dir = -1; why = `bins full ${fu} shifts of ${of}`; }
      }
      if (!dir) { const t = targetRate(st, d, g); if (Math.abs(t - cur) >= STEP) { dir = Math.sign(t - cur); why = "back toward the Company's mark"; } }
      const last = s.rates.moved[key] ?? -9, nextRate = clamp(cur + dir * STEP, RATE_MIN, RATE_MAX);
      if (dir && week + 1 - last >= 2 && nextRate !== cur) {
        post.table[d]![g] = nextRate; post.moved[key] = week + 1; post.why[key] = why;
        post.moves.push(`${GOOD_LABEL[g]} in ${d} ${dir > 0 ? "up" : "down"} a step to ${nextRate}, ${why}`);
      }
    }
  }
  return post;
}
export function ratesEarly(st: WorldState): boolean { return !!st.flags?.["trade.ratesEarly"]; }
function clerkOfWorks(ctx: Ctx): string | undefined {
  const id = (ctx.state.places.town as { chairs?: { clerk?: { holder?: string } } } | undefined)?.chairs?.clerk?.holder;
  return id === "you" ? ctx.state.player.name : id ? ctx.resident(id)?.name : undefined;
}
export function postEarly(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), week = ctx.week();
  if (!ratesEarly(st) || ctx.day() !== 6 || ctx.whistle() !== 0 || week + 2 > WEEKS_PER_ERA || s.rates.early?.week === week + 2) return;
  const post = reckon(ctx, s, s.rates.next, week + 1);
  const clerk = clerkOfWorks(ctx);
  post.by = clerk ? `the Clerk of Works, ${clerk}` : "the Clerk of Works";
  s.rates.early = post;
  ctx.notice(`The schedule of rates for Week ${post.week} is posted a day early at the Reading Room by ${post.by}. ${post.moves.length ? `${post.moves.length} moves. ${post.moves.slice(0, 2).join("; ")}.` : "No moves."}`, { place: "trade", cause: clerk ?? "The Clerk of Works", kind: "board" });
}
export function postSchedule(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), week = ctx.week();
  for (const d of districts(st)) s.rates.now[d] = { ...s.rates.next[d]! };
  const post = s.rates.early && s.rates.early.week === week + 1 ? s.rates.early : reckon(ctx, s, s.rates.now, week);
  delete s.rates.early;
  for (const d of districts(st)) s.rates.next[d] = { ...post.table[d]! };
  Object.assign(s.rates.moved, post.moved);
  Object.assign(s.rates.why, post.why);
  for (const key of Object.keys(s.rates.why)) if (!(key in post.why) && (s.rates.moved[key] ?? 0) < week) delete s.rates.why[key];
  for (const l of st.lines) { const ls = s.lines[l.id]!; ls.e = 0; ls.f = 0; ls.bs = 0; ls.bf = 0; }
  const head = Math.round((s.paidWk ?? 0) / Math.max(1, st.residents.length));
  s.paidWk = 0;
  if (head > PREMIUM_HIGH && s.premium > PREMIUM_MIN) { s.premium = Math.max(PREMIUM_MIN, s.premium - STEP); s.premiumWhy = `down a step: last week it paid ${head} cr a head in premium, over the Company's ${PREMIUM_HIGH}`; }
  else if (head < PREMIUM_LOW && s.premium < PREMIUM_MAX) { s.premium = Math.min(PREMIUM_MAX, s.premium + STEP); s.premiumWhy = `up a step: last week it paid ${head} cr a head in premium, under the Company's ${PREMIUM_LOW}`; }
  else s.premiumWhy = `held: last week it paid ${head} cr a head in premium`;
  s.rates.week = week;
  ctx.notice(`Schedule of rates posted for Week ${week}. ${post.moves.length ? `${post.moves.length} moves for Week ${week + 1}. ${post.moves.slice(0, 2).join("; ")}.` : `No moves for Week ${week + 1}.`} Premium ${s.premium}.`, { place: "trade", cause: "The Company", kind: "board" });
  publishGate(st, s);
  ctx.emit(EV.rates, { week });
}

// ---------------------------------------------------------------- wants

function openWant(s: TradeSlice, lineId: string, g: Good, shift: number): Want | undefined {
  return s.wants.find((w) => !w.home && w.lineId === lineId && w.good === g && w.got < w.qty && w.until > shift);
}
/** A want's price for a hold: the bin's rate, a premium and a little over, a crate. */
export function wantPriceFor(s: TradeSlice, l: WorksLine, g: Good): number { return HOLD * (rate(s, l.district, g) + WANT_PREMIUMS * s.premium + WANT_OVER); }
/**
 * A crew's line short of feed gets a want for one hold, posted by a member who looks in at this whistle, under the
 * person's rules: for credits they put up with the Company from their own purse (and get back if it lapses), or for a
 * favour they will owe, while they may owe one more. A member who can do neither posts nothing. Lapsed wants go, and
 * what was put up for one comes back to whoever put it up.
 */
export function postWants(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  const stands = (w: Want) => w.until > shift && (w.home ? !!w.who && !!ctx.resident(w.who) : lineById(st, w.lineId)?.holder === w.by);
  for (const w of s.wants) if (!stands(w) && w.got < w.qty && w.escrow && w.who) {
    ctx.credit(w.who, w.escrow, "a want lapsed: the credits put up come back");
    if (w.who === "you" && w.home) ctx.notice(`Nobody carried your want for ${w.qty} ${GOOD_LABEL[w.good]} home in ${shift - w.posted} whistles. It has lapsed, and the ${w.escrow} cr you put up are back in your purse.`, { place: "trade", cause: "The Company" });
    w.escrow = 0;
  }
  for (const w of s.wants) if (w.got < w.qty && !stands(w)) logWant(ctx, w, "lapsed");
  s.wants = s.wants.filter((w) => w.got < w.qty && stands(w));
  const rnd = ctx.rng("trade.wants");
  for (const l of st.lines) {
    if (!l.holder || l.holder === st.player.crewId) continue;
    const ls = s.lines[l.id]!;
    const askers = (ctx.crew(l.holder)?.members ?? []).filter((m) => m !== "you" && ctx.present(m));
    for (const g of RECIPE[l.good]) {
      const have = ls.bin[g] ?? 0;
      if (have >= HOLD || openWant(s, l.id, g, shift)) continue;
      const price = wantPriceFor(s, l, g);
      const favourAsker = rnd() < 0.3 ? askers.find((m) => canOwe(ctx, m)) : undefined;
      if (favourAsker) {
        s.wants.push({ id: newId(s, "w"), by: l.holder, lineId: l.id, good: g, qty: HOLD, got: 0, price: 0, favour: true, who: favourAsker, posted: shift, until: shift + WANT_SHIFTS });
        continue;
      }
      // Credits are put up from the asker's own purse; nobody spends a crew-mate's.
      const payer = askers.find((m) => ctx.purse(m) >= price + WANT_PURSE_KEPT);
      if (!payer || !ctx.debit(payer, price, "a want put up with the Company")) continue;
      s.wants.push({ id: newId(s, "w"), by: l.holder, lineId: l.id, good: g, qty: HOLD, got: 0, price, favour: false, who: payer, escrow: price, posted: shift, until: shift + WANT_SHIFTS });
    }
  }
}
/**
 * You post a want for a hold to one of your crew's bins: for a favour you will owe, or for credits, which you put up with
 * the Company now and get back if it lapses. Credits never pass from your purse to a neighbour's: the Company pays the
 * carrier.
 */
export function postWant(ctx: Ctx, lineId: string, g: Good, favour: boolean): string | null {
  const st = ctx.state, s = slice(ctx), l = lineById(st, lineId);
  if (!l || l.holder !== st.player.crewId) return "Your crew does not hold that line";
  if (!RECIPE[l.good].includes(g)) return `${lineId} does not eat ${GOOD_LABEL[g]}`;
  if (openWant(s, lineId, g, st.clock.shift)) return "A want is already posted for that bin";
  const price = favour ? 0 : wantPriceFor(s, l, g);
  if (favour && !canOwe(ctx, "you")) return owesRed(s, "you") ? "A favour you owe stands in red: pay it first" : `You owe ${FAVOURS_OWED_MAX} favours, counting asks still open`;
  if (!favour && !ctx.spendCredits(price, "a want put up with the Company")) return `Needs ${price} cr`;
  s.wants.push({ id: newId(s, "w"), by: st.player.crewId, lineId, good: g, qty: HOLD, got: 0, price, favour, who: "you", ...(favour ? {} : { escrow: price }), posted: st.clock.shift, until: st.clock.shift + WANT_SHIFTS + 3 });
  return null;
}
/** Kept for readers: a favour want. */
export function postFavourWant(ctx: Ctx, lineId: string, g: Good): string | null { return postWant(ctx, lineId, g, true); }

/**
 * The Company's carters fill a crew's want for credits that has stood two whistles untaken, and no younger, from the
 * gate or a Company dock; the crew pays the Company the want's price. They never touch a want for a favour.
 */
function carters(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  let holds = CARTER_HOLDS;
  // A want for a hold home of a made good is for neighbours: the carters never take it up (the depth report's third rule).
  const ripe = s.wants.filter((w) => !w.favour && w.got < w.qty && w.until > shift && (!w.home || cartersBring(w.good)) && shift - w.posted >= (w.home ? CARTER_WAIT_HOME : CARTER_WAIT)).sort((a, b) => a.posted - b.posted);
  for (const w of ripe) {
    if (w.home) {
      // R8: a want for a hold home of grit or coolant that has stood five whistles untaken is brought by the carters from
      // the gate, the wells, or the crusher and the wells behind them (booked in), whatever the carters have left for the bins.
      const asker = w.who;
      if (!asker || !ctx.resident(asker) || storeCap(st, asker) - storeOf(ctx, asker) < HOLD) continue;
      const src = companySource(st, s, w.good, HOLD);
      if (!src) s.ledger.in += HOLD;
      else if (src.from === "gate") s.gate[w.good] -= HOLD; else if (src.from === "wells") s.wells -= HOLD; else s.lines[src.from.slice(5)]!.dock -= HOLD;
      ctx.stock(asker, w.good, HOLD);
      w.got = w.qty; w.escrow = 0;
      logWant(ctx, w, "carters");
      if (asker === "you") ctx.notice(`The Company's carters brought ${HOLD} ${GOOD_LABEL[w.good]} home on your want: it had stood ${shift - w.posted} whistles untaken.`, { place: "trade", cause: "The Company" });
      continue;
    }
    if (holds <= 0) continue;
    const l = lineById(st, w.lineId), ls = l && s.lines[l.id];
    if (!l || !ls || l.holder !== w.by || (ls.bin[w.good] ?? 0) + HOLD > BIN_CAP) continue;
    const src = companySource(st, s, w.good, HOLD);
    if (!src) continue;
    if (src.from === "gate") s.gate[w.good] -= HOLD; else if (src.from === "wells") s.wells -= HOLD; else s.lines[src.from.slice(5)]!.dock -= HOLD;
    ls.bin[w.good] = (ls.bin[w.good] ?? 0) + HOLD;
    w.got = w.qty;
    // What the asker put up pays the Company's carters.
    w.escrow = 0;
    logWant(ctx, w, "carters");
    if (w.who === "you") ctx.notice(`The Company's carters brought ${HOLD} ${GOOD_LABEL[w.good]} to the ${l.id} bin on your want: it had stood ${shift - w.posted} whistles untaken.`, { place: "trade", cause: "The Company" });
    s.carts = [...s.carts, { want: w.id, lineId: l.id, crew: w.by, good: w.good, n: HOLD, posted: w.posted, at: shift }].slice(-40);
    holds--;
  }
}

// ---------------------------------------------------------------- favours

export function open(f: Favour): boolean { return !f.paid && !f.lapsed; }
export function heldBy(s: TradeSlice, who: string): number { return s.favours.filter((f) => f.heldBy === who && open(f)).length; }
/** What a resident owes: standing debts and favour wants of theirs still open. */
export function owedBy(s: TradeSlice, who: string, shift = -Infinity): number {
  return s.favours.filter((f) => f.owedBy === who && open(f)).length + s.wants.filter((w) => w.favour && w.who === who && w.got < w.qty && w.until > shift).length;
}
function owesRed(s: TradeSlice, who: string): boolean { return s.favours.some((f) => f.owedBy === who && f.red && open(f)); }
export function canOwe(ctx: Ctx, who: string): boolean {
  const s = slice(ctx);
  return !owesRed(s, who) && owedBy(s, who, ctx.state.clock.shift) < FAVOURS_OWED_MAX;
}
function addFavour(ctx: Ctx, owedBy: string, holder: string, earned: string): void {
  const s = slice(ctx);
  s.favours.push({ id: newId(s, "f"), owedBy, heldBy: holder, earned, shift: ctx.state.clock.shift });
  pruneFavours(s);
}
function pruneFavours(s: TradeSlice): void {
  const shut = s.favours.filter((f) => !open(f));
  if (shut.length > 24) { const drop = new Set(shut.slice(0, shut.length - 24).map((f) => f.id)); s.favours = s.favours.filter((f) => !drop.has(f.id)); }
}
/** Call in a favour you hold: one posting, a hold of feed to your crew's lowest bin or a guard where a stray is denned. */
export function callIn(ctx: Ctx, favourId: string, service: Service): string | null {
  const st = ctx.state, s = slice(ctx);
  const f = s.favours.find((x) => x.id === favourId && x.heldBy === "you" && open(x) && !x.call);
  if (!f) return "No such favour to call in";
  if (f.frozen !== undefined) return `${NameOf(ctx, f.owedBy)}'s lamp is out: the debt is frozen until it is lit again`;
  const c = serviceFor(ctx, crewOf(ctx, "you"), service);
  if (!c) return service === "guard" ? "No stray is denned at a line your crew holds" : "Your crew holds no line to feed";
  f.call = { service, due: st.clock.shift + SHIFTS_PER_WEEK, at: st.clock.shift, ...c };
  return null;
}
/** Where a called service goes for a holder's crew: its lowest bin, or a line with a stray denned beside it. */
function serviceFor(ctx: Ctx, crewId: string, service: Service): { lineId: string; good?: Good } | null {
  const st = ctx.state, s = slice(ctx);
  const mine = st.lines.filter((l) => l.holder === crewId);
  if (service === "guard") {
    const l = mine.find((x) => (st.strays ?? []).some((y) => y.lineId === x.id && y.level === 0));
    return l ? { lineId: l.id } : null;
  }
  let best: { lineId: string; good: Good; have: number } | null = null;
  for (const l of mine) for (const g of RECIPE[l.good]) { const have = s.lines[l.id]?.bin[g] ?? 0; if (!best || have < best.have) best = { lineId: l.id, good: g, have }; }
  return best ? { lineId: best.lineId, good: best.good } : null;
}
export function guardable(st: WorldState): string[] {
  return st.lines.filter((l) => l.holder === st.player.crewId && (st.strays ?? []).some((x) => x.lineId === l.id && x.level === 0)).map((l) => l.id);
}
export function callText(ctx: Ctx, f: Favour): string {
  if (!f.call) return "";
  if (f.call.service === "guard") return `guard at ${f.call.lineId ?? "their line"} for a shift`;
  return `${HOLD} ${GOOD_LABEL[f.call.good ?? "grit"]} to the ${f.call.lineId ?? "their"} bin`;
}
/** A called favour paid by a posting: the debtor's, or a crew-mate's as a gift. The service is done, from `who`'s own goods or bought. */
function payFavour(ctx: Ctx, f: Favour, who: string): { ok: boolean; why?: string; cost: number } {
  const st = ctx.state, s = slice(ctx), c = f.call!;
  let cost = 0;
  if (c.service === "guard") {
    const ls = c.lineId ? s.lines[c.lineId] : undefined;
    if (ls) ls.guardUntil = Math.max(ls.guardUntil ?? -1, st.clock.shift + 1);
  } else {
    const sup = c.lineId && c.good ? supplyFor(ctx, who, c.good, `bin:${c.lineId}`, true) : null;
    if (!sup) return { ok: false, why: "nothing to carry for the favour", cost: 0 };
    const q = carry(ctx, sup.spec, who, true);
    if (!q.ok) return { ok: false, why: q.why, cost: 0 };
    cost = q.buy + q.toll;
  }
  f.paid = st.clock.shift; f.paidBy = who; f.red = false;
  if (who !== f.owedBy) f.gift = true;
  ctx.did(who, f.heldBy, 2, `paid a favour: ${callText(ctx, f)}`);
  if (who !== f.owedBy) ctx.did(who, f.owedBy, 1, `paid the favour owed to ${f.heldBy === "you" ? st.player.name : nameOf(ctx, f.heldBy)}`);
  if (f.heldBy === "you" || f.owedBy === "you" || who === "you" || mates(ctx, "you", f.owedBy)) {
    const payer = who === "you" ? st.player.name : whoName(ctx, who);
    ctx.notice(who === f.owedBy
      ? `${payer} paid the favour owed to ${f.heldBy === "you" ? "you" : whoName(ctx, f.heldBy)}: ${callText(ctx, f)}.`
      : `${payer} paid the favour ${f.owedBy === "you" ? "you owe" : `${nameOf(ctx, f.owedBy)} owes`} ${f.heldBy === "you" ? "you" : whoName(ctx, f.heldBy)}, as a gift: ${callText(ctx, f)}. The ledger at the gate reads "paid by ${who === "you" ? st.player.name : nameOf(ctx, who)} for ${f.owedBy === "you" ? st.player.name : nameOf(ctx, f.owedBy)}".`,
      { place: "trade", cause: payer });
  }
  return { ok: true, cost };
}
/** A holder's chance, at a look-in, of calling in a favour six shifts old or more, before regard. */
export const FAVOUR_CALL = 0.3;
/**
 * The chance `holder` calls in a favour `debtor` owes, at a look-in: FAVOUR_CALL at regard 0, later for a debtor it stands
 * well with, sooner for one it does not (0.14 at the warmest, 0.55 at the coldest).
 */
export function callChance(ctx: Ctx, holder: string, debtor: string): number {
  return clamp(FAVOUR_CALL / Math.max(0.1, 1 + REGARD_LEAN * ctx.regard(holder, debtor)), 0.03, 0.97);
}
/** Frozen while the debtor's lamp is out; a holder who looks in calls theirs, by regard; a missed week goes red. */
function favoursTick(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift, now = nowAbs(st);
  const rnd = ctx.rng("trade.favours");
  for (const f of s.favours) {
    if (!open(f)) continue;
    const lit = ctx.lampLit(f.owedBy);
    if (!lit && f.frozen === undefined) {
      f.frozen = now;
      if (f.heldBy === "you") ctx.notice(`${NameOf(ctx, f.owedBy)}'s lamp is out. The favour ${nameOf(ctx, f.owedBy)} owes you is frozen until it is lit again, and lapses at the Audit if it is still out.`, { place: "trade", cause: whoName(ctx, f.owedBy) });
    } else if (lit && f.frozen !== undefined) {
      if (f.call) f.call.due += Math.max(0, now - f.frozen);
      delete f.frozen;
    }
    if (f.frozen !== undefined) continue;
    if (!f.call) {
      if (f.heldBy === "you" || !ctx.present(f.heldBy) || shift - f.shift < 6 || rnd() >= callChance(ctx, f.heldBy, f.owedBy)) continue;
      const service: Service = rnd() < 0.8 ? "haul" : "guard";
      const c = serviceFor(ctx, crewOf(ctx, f.heldBy), service) ?? serviceFor(ctx, crewOf(ctx, f.heldBy), "haul");
      if (!c) continue;
      f.call = { service: c.good ? "haul" : "guard", due: shift + SHIFTS_PER_WEEK, at: shift, ...c };
      if (f.owedBy === "you") ctx.notice(`${whoName(ctx, f.heldBy)} has called in the favour you owe: ${callText(ctx, f)}. Due by ${ctx.when(f.call.due)}. It takes one posting.`, { place: "trade", cause: whoName(ctx, f.heldBy) });
      continue;
    }
    if (shift > f.call.due && !f.red) {
      f.red = true;
      ctx.did(f.owedBy, f.heldBy, -2, `let a favour owed go red: ${callText(ctx, f)}`);
      if (f.owedBy === "you" || f.heldBy === "you" || mates(ctx, "you", f.owedBy))
        ctx.notice(`${NameOf(ctx, f.owedBy)} missed the week on a favour owed to ${f.heldBy === "you" ? "you" : whoName(ctx, f.heldBy)}. It stands in red, and ${f.owedBy === "you" ? "you" : nameOf(ctx, f.owedBy)} may ask no favour until it is paid.`, { place: "trade", cause: whoName(ctx, f.owedBy) });
    }
  }
  pruneFavours(s);
}
/** At the Audit a debt whose debtor's lamp is still out lapses. Every other favour stands. */
function lapseFavours(ctx: Ctx): void {
  const s = slice(ctx), era = ctx.state.clock.era;
  for (const f of s.favours) {
    if (!open(f) || ctx.lampLit(f.owedBy)) continue;
    f.lapsed = era;
    if (f.heldBy === "you" || f.owedBy === "you")
      ctx.notice(`At the Audit the favour ${f.owedBy === "you" ? "you owed" : `${nameOf(ctx, f.owedBy)} owed`} ${f.heldBy === "you" ? "you" : whoName(ctx, f.heldBy)} lapsed, the lamp being out. Struck through in the ledger.`, { place: "trade", cause: "The Company" });
  }
  pruneFavours(s);
}

// ---------------------------------------------------------------- gifts

/** Crates `who` has given this week to residents outside their crew (gifts to a crew-mate are not limited). */
export function givenThisWeek(ctx: Ctx, who: string): number {
  const wk = Math.floor(nowAbs(ctx.state) / SHIFTS_PER_WEEK);
  return sum(slice(ctx).gifts.filter((x) => x.from === who && x.week === wk && !mates(ctx, x.from, x.to)).map((x) => x.n));
}
/** How many crates of a gift may go from `from` to `to` now: the limit outside the crew, and the room in the store it goes to. */
export function giftRoom(ctx: Ctx, from: string, to: string): number {
  const store = Math.max(0, storeCap(ctx.state, to) - storeOf(ctx, to));
  return mates(ctx, from, to) ? store : Math.max(0, Math.min(store, GIFT_WEEK - givenThisWeek(ctx, from)));
}
/**
 * Give crates from your own store to another resident's, on a docket that names who gave it: three holds a week to
 * residents outside your crew, and no limit to a crew-mate. It is the giver's press, and their crates. Credits are never
 * given. `why` is the docket's reason when there is one ("on a slip"). `unasked` names what the receiver wants the crates
 * for when nobody asked ("the attic"): the docket then reads as a slip's answer does, "mara sent you 2 plate for the attic".
 */
export function giveCrates(ctx: Ctx, from: string, to: string, g: Good, n: number, why?: string, unasked?: string): string | null {
  const st = ctx.state, s = slice(ctx);
  n = Math.floor(n);
  if (from === to) return "Not to yourself";
  if (!ctx.resident(to) || !ctx.resident(from)) return "No such resident";
  if (n <= 0) return "No crates";
  const mate = mates(ctx, from, to);
  const left = GIFT_WEEK - givenThisWeek(ctx, from);
  if (!mate && n > left) return left > 0 ? `${left} more crates may be given outside your crew this week` : "Three holds have been given outside your crew this week already";
  if (storeCap(st, to) - storeOf(ctx, to) < n) return `${NameOf(ctx, to)} ${to === "you" ? "have" : "has"} no room in the store for ${n}`;
  if (freeHeld(ctx, from, g) < n) return townHeld(ctx, from, g) ? `Needs ${n} ${GOOD_LABEL[g]} of ${from === "you" ? "your" : "the"} own in store: ${townHeld(ctx, from, g)} there are the town's, for the scheme, the train or the gate` : `Needs ${n} ${GOOD_LABEL[g]} in ${from === "you" ? "your" : "the"} store`;
  if (!ctx.unstock(from, g, n)) return `Needs ${n} ${GOOD_LABEL[g]} in ${from === "you" ? "your" : "the"} store`;
  trimTown(ctx, from, g, 0);
  ctx.stock(to, g, n);
  const now = nowAbs(st);
  s.gifts = [...s.gifts, { from, to, good: g, n, at: now, week: Math.floor(now / SHIFTS_PER_WEEK) }].slice(-40);
  const giver = from === "you" ? st.player.name : whoName(ctx, from);
  // A hold given is a deed of the giver's for the receiver, recorded here once whichever way the crates were sent.
  ctx.did(from, to, n / HOLD, unasked ? `sent ${n} ${GOOD_LABEL[g]} unasked, for ${unasked}` : why ? `sent ${n} ${GOOD_LABEL[g]} ${why}` : `gave ${n} ${GOOD_LABEL[g]}`);
  if (from === "you" || to === "you" || mates(ctx, "you", from) || mates(ctx, "you", to))
    ctx.notice(unasked
      ? `${from === "you" ? "You" : nameOf(ctx, from)} sent ${to === "you" ? "you" : nameOf(ctx, to)} ${n} ${GOOD_LABEL[g]} for ${unasked}. Nobody asked; the ledger at the gate records who gave it.`
      : `Given: ${n} ${GOOD_LABEL[g]} from ${giver} to ${to === "you" ? "you" : whoName(ctx, to)}${why ? `, ${why}` : ""}. The ledger at the gate records who gave it.`, { place: "trade", cause: giver });
  return null;
}
/** An understudy's chance, at a look-in, of sending a hold unasked to a resident it stands well with, before lean. */
export const UNASKED_CHANCE = 0.25;
/** The regard an understudy must have for a resident before it sends them crates unasked. */
export const UNASKED_REGARD = 2;
interface PinRead { id: string; title: string; needs: { good: Good; need: number; have: number }[] }
/** A resident's pinned want and its crate needs, read through ctx.wants defensively, or null. */
function pinRead(ctx: Ctx, who: string): PinRead | null {
  let id: string | null = null, list: unknown[] = [];
  try { id = ctx.pinOf(who); } catch { id = null; }
  if (!id) return null;
  try { list = ctx.wants(who) ?? []; } catch { list = []; }
  const w = (Array.isArray(list) ? list : []).find((x) => (x as { id?: unknown })?.id === id) as { title?: unknown; needs?: { of?: string; good?: Good; have?: number; need?: number }[] } | undefined;
  if (!w) return null;
  const needs = (Array.isArray(w.needs) ? w.needs : []).filter((n) => n && n.of === "crates" && n.good && GOODS.includes(n.good))
    .map((n) => ({ good: n.good!, need: Number(n.need) || 0, have: Number(n.have) || 0 }));
  return { id, title: typeof w.title === "string" && w.title ? w.title : "the want pinned", needs };
}
/** A pinned want's title as the docket names it for `to`: "the attic", "your share of the Baths", "ox's share of the Baths". */
function wantWords(ctx: Ctx, title: string, to: string): string {
  if (/^Your\b/.test(title)) return to === "you" ? title.replace(/^Your/, "your") : `${nameOf(ctx, to)}'s${title.slice(4)}`;
  return title.replace(/^(The|A|An)\b/, (m) => m.toLowerCase());
}
/**
 * Unasked help: an understudy who looks in, and holds a hold or more of a good beyond what its own pinned want needs (and
 * what it has posted out of its store), sends one hold of it to the resident it stands best with, at regard
 * UNASKED_REGARD or more, whose pinned want is short of that good, at ctx.lean(UNASKED_CHANCE). Once a week a giver at
 * most, within the gift limits (giveCrates keeps them). Between understudies as toward the person.
 */
export function giveUnasked(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), wk = Math.floor(nowAbs(st) / SHIFTS_PER_WEEK);
  const pins = new Map<string, PinRead | null>();
  const pinOf = (who: string) => { if (!pins.has(who)) pins.set(who, pinRead(ctx, who)); return pins.get(who) ?? null; };
  const rnd = ctx.rng("trade.unasked");
  for (const r of st.residents) {
    if (r.isPlayer || !ctx.present(r.id) || (s.unasked?.[r.id] ?? -1) === wk) continue;
    const own = pinOf(r.id), out = pendingFor(ctx, r.id).storeOut;
    const spare = GOODS.filter((g) => freeHeld(ctx, r.id, g) - (out[g] ?? 0) - (own?.needs.filter((n) => n.good === g).reduce((a, n) => a + n.need, 0) ?? 0) >= HOLD);
    if (!spare.length) continue;
    let best: { to: string; g: Good; words: string; reg: number } | null = null;
    for (const x of st.residents) {
      if (x.id === r.id) continue;
      const reg = ctx.regard(r.id, x.id);
      if (reg < UNASKED_REGARD || (best && reg <= best.reg)) continue;
      const p = pinOf(x.id);
      // A pin on a slip is an ask: the slip is answered as a slip.
      if (!p || p.id.startsWith("goals.slip.") || giftRoom(ctx, r.id, x.id) < HOLD) continue;
      const n = p.needs.find((nd) => nd.need > nd.have && spare.includes(nd.good));
      if (n) best = { to: x.id, g: n.good, words: wantWords(ctx, p.title, x.id), reg };
    }
    if (!best || rnd() >= ctx.lean(UNASKED_CHANCE, r.id, best.to)) continue;
    if (giveCrates(ctx, r.id, best.to, best.g, HOLD, undefined, best.words) === null) (s.unasked ??= {})[r.id] = wk;
  }
}
/**
 * The crates ask (neighbours.md, "Ask, by name", slip 2), answered: `who` pressed to send the crates `from` asked for.
 * The slip's ref is `crates:<good>:<n>:<where>`. What the answerer holds of that good, up to the number asked, goes from
 * their store to the asker's, within the gift limit outside the crew, on a docket naming who gave it. If the slip asked
 * for a favour, the asker owes the answerer one, as for any favour, while the limits allow. Returns the crates moved.
 */
export function answerCrates(ctx: Ctx, p: { id?: unknown; who?: unknown; from?: unknown; ref?: unknown }): number {
  const who = String(p.who ?? ""), from = String(p.from ?? "");
  const m = String(p.ref ?? "").match(/^crates:(\w+):(\d+)(?::(.*))?$/);
  if (!m || !ctx.resident(who) || !ctx.resident(from) || who === from) return 0;
  const g = m[1] as Good, asked = Math.floor(Number(m[2]));
  if (!GOODS.includes(g) || !(asked > 0)) return 0;
  const n = Math.min(freeHeld(ctx, who, g), asked, giftRoom(ctx, who, from));
  if (n <= 0) {
    if (from === "you" || who === "you") ctx.notice(`${NameOf(ctx, who)} answered ${from === "you" ? "your" : `${nameOf(ctx, from)}'s`} slip for ${asked} ${GOOD_LABEL[g]} and had none to send${freeHeld(ctx, who, g) > 0 ? " within the limit" : townHeld(ctx, who, g) > 0 ? " but the town's" : ""}.`, { place: "trade", cause: whoName(ctx, who) });
    return 0;
  }
  const err = giveCrates(ctx, who, from, g, n, "on a slip");
  if (err) return 0;
  // The terms are on the slip the asker sent; the slip book is the docket's, read defensively.
  const slips = (ctx.state.places?.goals as { nb?: { slips?: { id?: string; text?: string }[] } } | undefined)?.nb?.slips;
  const text = Array.isArray(slips) ? slips.find((x) => x && x.id === String(p.id ?? ""))?.text ?? "" : "";
  if (/for a favour/.test(text)) {
    const s = slice(ctx);
    if (canOwe(ctx, from) && heldBy(s, who) < FAVOURS_HELD_MAX) {
      addFavour(ctx, from, who, `${n} ${GOOD_LABEL[g]} sent on a slip`);
      if (from === "you") ctx.notice(`You owe ${whoName(ctx, who)} a favour for the ${n} ${GOOD_LABEL[g]} sent on your slip.`, { place: "trade", cause: whoName(ctx, who) });
      else if (who === "you") ctx.notice(`${whoName(ctx, from)} owes you a favour for the ${n} ${GOOD_LABEL[g]} you sent. Entered in the ledger at the gate.`, { place: "trade", cause: whoName(ctx, from) });
    } else if (from === "you" || who === "you") {
      ctx.notice(`No favour entered for the ${n} ${GOOD_LABEL[g]} sent on the slip: ${owedBy(s, from) >= FAVOURS_OWED_MAX || owesRed(s, from) ? `${NameOf(ctx, from)} may owe no more` : `${NameOf(ctx, who)} ${who === "you" ? "hold" : "holds"} ${FAVOURS_HELD_MAX} already`}. It stands as a gift.`, { place: "trade", cause: whoName(ctx, who) });
    }
  }
  return n;
}

// ---------------------------------------------------------------- understudies fill their boxes

/** Chance an understudy who is in carries for a share it owes the wall or the train, before anything else. */
export const TOWN_KEEN = { builder: 0.95, other: 0.75 };
/** Whistles before a short train leaves within which any understudy who is in may carry for it beyond its share. */
export const TRAIN_CALL = 3;
/** Friday, the day from which any resident may give a second share. */
export const RELEASE_DAY = 4;
type TownRead = {
  schemes?: { toppedOut?: number; cut?: { share?: number }; rows?: { slots?: { g?: Good; by?: string | null }[] }[] }[];
  orders?: { id?: string; leaves?: number; share?: number; goods?: { g?: Good; need?: number; loaded?: number }[] }[];
  wk?: { idx?: number; wall?: Record<string, number>; train?: Record<string, Record<string, number>> };
};
/**
 * The holds an understudy should carry home for the town, read from the town's state defensively: its share at the
 * scheme under scaffold not yet given this week, its share on the next train, and, with a train short and leaving
 * within a day, a hold for that train whatever its share. Less what its own store holds and it has posted, and only
 * while its own purse pays the gate.
 */
export function townNeeds(ctx: Ctx, who: string): { good: Good; for: "wall" | "train" }[] {
  const st = ctx.state, t = st.places?.town as TownRead | undefined;
  if (!t || typeof t !== "object" || ctx.mod(MOD.auditMarch, 0) >= 1) return [];
  const s = slice(ctx), shift = st.clock.shift;
  const wkIdx = st.clock.era * WEEKS_PER_ERA + ctx.week();
  const wk = t.wk && t.wk.idx === wkIdx ? t.wk : undefined;
  const held: Partial<Record<Good, number>> = Object.fromEntries(GOODS.map((g) => [g, ctx.held(who, g)]));
  for (const at of ctx.boxes()) { const p = ctx.posting(who, at); if (p?.by === "town" && GOODS.includes(p.data?.good as Good)) held[p.data!.good as Good] = (held[p.data!.good as Good] ?? 0) + HOLD; }
  // From Friday 06.00 a resident may give one share more (neighbours.md).
  const shares = ctx.day() >= RELEASE_DAY ? 2 : 1;
  const out: { good: Good; for: "wall" | "train" }[] = [];
  const want = (purpose: "wall" | "train", short: Partial<Record<Good, number>>, crates: number) => {
    for (const g of (Object.keys(short) as Good[]).sort((a, b) => (short[b] ?? 0) - (short[a] ?? 0))) {
      while (crates > 0 && (short[g] ?? 0) > 0) {
        const have = held[g] ?? 0;
        if (have > 0) { const k = Math.min(have, crates, short[g]!); held[g] = have - k; crates -= k; short[g] = short[g]! - k; continue; }
        out.push({ good: g, for: purpose }); crates -= HOLD; short[g] = short[g]! - HOLD;
      }
    }
  };
  const sc = (t.schemes ?? []).find((x) => x && x.toppedOut === undefined);
  if (sc) {
    const room = Math.max(0, shares * (sc.cut?.share ?? 1) - (wk?.wall?.[who] ?? 0));
    const short: Partial<Record<Good, number>> = {};
    for (const row of sc.rows ?? []) for (const sl of row.slots ?? []) if (sl && !sl.by && sl.g && GOODS.includes(sl.g)) short[sl.g] = (short[sl.g] ?? 0) + 1;
    if (room > 0) want("wall", short, room);
  }
  const o = (t.orders ?? []).filter((x) => x && (x.leaves ?? -1) > shift).sort((a, b) => (a.leaves ?? 0) - (b.leaves ?? 0))[0];
  if (o) {
    const short: Partial<Record<Good, number>> = {};
    for (const x of o.goods ?? []) if (x?.g && GOODS.includes(x.g)) short[x.g] = Math.max(0, (x.need ?? 0) - (x.loaded ?? 0));
    const left = Object.values(short).reduce((a, v) => a + (v ?? 0), 0);
    const mine = wk?.train?.[o.id ?? ""]?.[who] ?? 0;
    const room = Math.max(0, shares * (o.share ?? HOLD) - mine) + ((o.leaves ?? 0) - shift <= TRAIN_CALL && left > 0 ? HOLD : 0);
    if (room > 0) want("train", short, room);
  }
  // Only what the resident's own purse will pay for at the gate.
  let purse = ctx.purse(who);
  return out.filter((n) => { const cost = HOLD * gateBuy(st, s, n.good); if (purse < cost) return false; purse -= cost; return true; });
}
/**
 * Chance a box of an understudy's goes on a hold home for its pin, by temperament. A keen understudy fills a box most
 * whistles and a steady one three boxes most days, so either takes about one a day; a weekly one, three boxes twice a
 * week, about one a fortnight.
 */
export const PIN_HOME: Record<string, number> = { keen: 0.3, steady: 0.3, weekly: 0.08 };
/** R8: of those, the share where an understudy with no dock of its crew's to carry from posts a want for the hold instead. */
export const PIN_WANT = 0.4;
/** The good `who`'s pinned want is most short of in crates, and how many short less what is posted home for it, or null. */
export function pinShort(ctx: Ctx, who: string): { good: Good; short: number } | null {
  let id: string | null = null, list: unknown[] = [];
  try { id = ctx.pinOf(who); } catch { id = null; }
  if (!id) return null;
  try { list = ctx.wants(who) ?? []; } catch { list = []; }
  const w = (Array.isArray(list) ? list : []).find((x) => (x as { id?: unknown })?.id === id) as { needs?: { of?: string; good?: Good; have?: number; need?: number }[] } | undefined;
  const short = (w?.needs ?? []).filter((n) => n && n.of === "crates" && n.good && GOODS.includes(n.good) && Number(n.need) > Number(n.have))
    .sort((a, b) => (Number(b.need) - Number(b.have)) - (Number(a.need) - Number(a.have)))[0];
  if (!short) return null;
  const s = slice(ctx), wanted = s.wants.filter((w) => w.home && w.who === who && w.good === short.good && w.got < w.qty && w.until > ctx.state.clock.shift).reduce((a, w) => a + w.qty - w.got, 0);
  const posted = (pendingFor(ctx, who).home[short.good!] ?? 0) + wanted;
  const left = Number(short.need) - Number(short.have) - posted;
  return left > 0 ? { good: short.good!, short: left } : null;
}
/** How far a step of regard leans an understudy's weight on carrying a named resident's want, and its call on a favour. */
export const REGARD_LEAN = 0.15;
/**
 * What an understudy reckons a neighbour's want worth carrying: its pay, leaned by how `carrier` stands toward the wanter
 * (unchanged at regard 0, about a third more for a crew-mate, about half for a cold one). A want with no named wanter, and
 * a want that pays nothing, is weighed at its pay.
 */
export function wantWeight(ctx: Ctx, carrier: string, o: Offer): number {
  if (o.posting.kind !== "want" || !o.who || o.pay <= 0) return o.pay;
  return o.pay * Math.max(0, 1 + REGARD_LEAN * ctx.regard(carrier, o.who));
}
/**
 * An understudy who looks in fills its open boxes, under exactly the person's rules: one posting a box, chosen among the
 * same offers the person is shown, each box's offers taking account of the boxes filled before it. A hauler takes the
 * best pay; the others see to their crew's lines and debts first. Some leave a box for a visit below or to the Offices,
 * which those places post themselves. One whose pin wants crates carries a hold home for it now and then.
 */
/**
 * An understudy who looks in, at each neighbour's open want for a hold home of a made good: where it can get the hold
 * (its store, its crew's dock, a Company dock) and has a box open, it carries it at ctx.lean(HOME_TAKE, it, the wanter),
 * the wanters it stands best with weighed first. One a whistle at most.
 */
export function takeHomeWants(ctx: Ctx, who: string, rnd: () => number): void {
  const st = ctx.state, s = slice(ctx), shift = st.clock.shift;
  const open = s.wants.filter((w) => w.home && !cartersBring(w.good) && w.who && w.who !== who && w.got < w.qty && w.until > shift)
    .sort((a, b) => ctx.regard(who, b.who!) - ctx.regard(who, a.who!) || a.posted - b.posted);
  for (const w of open) {
    const at = firstOpenBox(ctx, who);
    if (at === null || at >= absUntil(st, w)) return;
    // A want another hand has already posted to carry is left to them.
    if (ctx.boxes().some((b) => st.residents.some((r) => ctx.posting(r.id, b)?.ref === w.id))) continue;
    const src = homeSource(ctx, who, w, at);
    if (!src || src.q.net < 0 || rnd() >= ctx.lean(HOME_TAKE, who, w.who!)) continue;
    const o: Offer = { asker: "neighbour", pay: src.q.net, who: w.who, posting: { kind: "want", by: "trade", label: `want, ${w.who === "you" ? st.player.name : nameOf(ctx, w.who!)}'s store`, ref: w.id },
      text: `${NameOf(ctx, w.who!)} ${w.who === "you" ? "want" : "wants"} ${HOLD} ${GOOD_LABEL[w.good]} carried home, ${w.price} cr.` };
    if (postOffer(ctx, who, at, o).ok) return;
  }
}
/** The absolute whistle a want stands until. */
function absUntil(st: WorldState, w: Want): number { return (st.clock.era - 1) * SHIFTS_PER_ERA + w.until; }
/**
 * Where `who` would get a hold for a neighbour's want home at the whistle `at`, as their store and docks will stand then:
 * their own crates, their crew's dock as it will stand at `at` (what it makes meanwhile, less the crew's carries posted
 * for the whistles to `at`), or a Company dock now. Null when none has a hold.
 */
function homeSource(ctx: Ctx, who: string, w: Want, at: number): { spec: RunSpec; q: Quote } | null {
  const st = ctx.state, s = slice(ctx), crewId = crewOf(ctx, who), pend = pendingFor(ctx, who, at);
  const to = `home:${w.who}`;
  let best: { spec: RunSpec; q: Quote } | null = null;
  const consider = (from: string) => {
    const spec: RunSpec = { from, good: w.good, crates: HOLD, to };
    const q = quoteRun(ctx, spec, who);
    if (q.ok && q.crates >= HOLD && (!best || q.net > best.q.net)) best = { spec, q };
  };
  if (freeHeld(ctx, who, w.good) - (pend.storeOut[w.good] ?? 0) >= HOLD) consider("store");
  for (const l of st.lines.filter((x) => x.good === w.good)) {
    if (l.holder === crewId && mayCarry(ctx, l, who) && dockAt(ctx, l, at) - HOLD * crewCarriesAt(ctx, crewId, l.id, at) >= HOLD) {
      // Quoted on the dock as it will stand: the quote reads it now, so a dock short now but full by then is taken at its word.
      const spec: RunSpec = { from: `dock:${l.id}`, good: w.good, crates: HOLD, to };
      const q = quoteRun(ctx, spec, who);
      const pay = w.price - TOLL * HOLD * junctionsCrossed(ctx, l, w.who!, crewId);
      if (q.ok) { if (!best || q.net > best.q.net) best = { spec, q }; }
      else if (!best || pay > best.q.net) best = { spec, q: { ...q, ok: true, crates: HOLD, pay: w.price, net: pay, why: undefined } };
    } else if (l.holder === null && (s.lines[l.id]?.dock ?? 0) >= HOLD) consider(`dock:${l.id}`);
  }
  return best;
}
/** Junctions another crew holds that a hold off `l`'s dock to `asker`'s store crosses. */
function junctionsCrossed(ctx: Ctx, l: WorksLine, asker: string, crewId: string): number {
  const st = ctx.state, a = posOf(st, l.district), b = posOf(st, homeDistrict(st, crewOf(ctx, asker)));
  return junctions(st).filter((j) => j.holder && j.holder !== crewId && Math.min(a, b) <= j.i + 1 && Math.max(a, b) >= j.i + 2).length;
}
/** Whether the want `id` is for a hold home of a made good. */
function homeMade(s: TradeSlice, id: string): boolean { const w = s.wants.find((x) => x.id === id); return !!w?.home && !cartersBring(w.good); }
/**
 * An understudy's crew offers with each chalked dock's carry made as its chalk says: the board's carries off that dock
 * are struck, and the chalk's own carry put in their place (none for LEAVE). Feeds and undocked work pass unchanged.
 */
function chalked(ctx: Ctx, who: string, at: number, offers: Offer[]): Offer[] {
  const pend = pendingFor(ctx, who, at);
  let out = offers;
  for (const l of ctx.state.lines) {
    if (l.holder !== crewOf(ctx, who)) continue;
    const c = chalkOn(ctx.state, l);
    if (!c) continue;
    out = out.filter((o) => String(o.posting.data?.from ?? "") !== `dock:${l.id}`);
    const ls = slice(ctx).lines[l.id];
    if (c.mark === "leave" || !ls || !mayCarry(ctx, l, who) || ls.dock - (pend.dockOut[l.id] ?? 0) < HOLD) continue;
    const cs = chalkSpec(ctx, who, l);
    if (!cs) continue;
    const posting = dockPosting(ctx, l, cs.spec, cs.town);
    if (pend.mine.has(postKey(posting))) continue;
    const dockNow = ls.dock - (pend.dockOut[l.id] ?? 0), full = dockNow >= DOCK_CAP - HOLD;
    const pay = cs.q.feeds ? feedWorth(ctx, lineById(ctx.state, cs.spec.to.slice(4))!) : cs.town ? Math.round(HOME_WORTH * HOLD * gatePay(ctx.state, slice(ctx), l.good)) : cs.q.net;
    out.push({ asker: "crew", need: full ? 6 : 2, pay, posting,
      text: `The ${l.id} dock holds ${ls.dock} of ${DOCK_CAP}${full ? ", nearly full: a full dock stops the line" : ""}. Carry ${HOLD} ${GOOD_LABEL[l.good]} to ${dstLabel(ctx, cs.spec.to)}, as ${chalkWords(ctx, l)}.` });
  }
  return out.sort((a, b) => (b.need ?? 0) - (a.need ?? 0) || b.pay - a.pay);
}
export function simPost(ctx: Ctx): void {
  const st = ctx.state, rnd = ctx.rng("trade.sheets"), prnd = ctx.rng("trade.pin"), hrnd = ctx.rng("trade.homeTake");
  for (const r of st.residents) {
    if (r.isPlayer || !ctx.present(r.id)) continue;
    // The crew shares the carrying: a dock of the crew's that will stand at CREW_DOCK_CALL or more at a whistle nobody in
    // the crew has posted a carry for is carried by the first who looks in, ahead of town shares and waybills.
    // A neighbour's want for a hold home of a made good (no carters stand behind it): taken by how this understudy
    // stands toward the wanter, at ctx.lean(HOME_TAKE), in its first open box, where it can get the crates. Before the
    // crew's dock call: a hold off the crew's dock to a neighbour's store clears the dock as well as a sale does.
    takeHomeWants(ctx, r.id, hrnd);
    for (const at of ctx.boxes()) {
      if (ctx.posting(r.id, at)) continue;
      const call = crewDockCall(ctx, r.id, at);
      if (call) postOffer(ctx, r.id, at, call);
    }
    // A hand's share at the wall and the train is held for them: an understudy who is in carries for it first.
    const needs = townNeeds(ctx, r.id);
    for (const at of ctx.boxes()) {
      if (ctx.posting(r.id, at)) continue;
      if (!needs.length) break;
      if (rnd() >= (r.habit === "builder" ? TOWN_KEEN.builder : TOWN_KEEN.other)) continue;
      const n = needs.shift()!;
      ctx.post(r.id, at, { kind: "town", by: "town", label: `the ${n.for}, ${GOOD_LABEL[n.good]}`, ref: n.for, data: { good: n.good, for: n.for } });
    }
    // A pin that wants crates (goals sets each understudy's): a hold home for it, about as often as the temperament has
    // it, the keen most days and the weekly seldom. Otherwise the box is filled as below.
    const pin = pinShort(ctx, r.id);
    if (pin) for (const at of ctx.boxes()) {
      if (pin.short <= 0) break;
      if (ctx.posting(r.id, at) || prnd() >= (PIN_HOME[r.temper ?? "steady"] ?? PIN_HOME.steady!)) continue;
      const h = homeOffers(ctx, r.id, at, pin.good)[0];
      // R8: with no dock of their crew's to carry from, now and then they post a want for the hold instead, as a person may.
      if (h && h.asker !== "crew" && prnd() < PIN_WANT) { if (postHomeWant(ctx, r.id, pin.good) === null) pin.short -= HOLD; continue; }
      if (h && postOffer(ctx, r.id, at, h).ok) pin.short -= HOLD;
      else if (!h && postHomeWant(ctx, r.id, pin.good) === null) pin.short -= HOLD;
    }
    for (const at of ctx.boxes()) {
      if (ctx.posting(r.id, at)) continue;
      if ((r.habit === "delver" || r.habit === "clerk") && rnd() < 0.25) continue;
      // A hold home is taken for a pin, above; here the crew's offers are its feeds and sales.
      // The chalk on a crew dock says where an understudy's carry off it goes, or (LEAVE) that it makes none unasked. A
      // made good's want home is taken by regard above, not weighed here.
      const crew = chalked(ctx, r.id, at, crewOffers(ctx, r.id, at).filter((o) => o.posting.data?.to !== "store"));
      const nb = neighbourOffers(ctx, r.id, at).filter((o) => !(o.posting.kind === "want" && homeMade(slice(ctx), String(o.posting.ref ?? "")))), co = companyOffers(ctx, r.id, at), town = townOffer(ctx);
      const opts: { o: Offer | null; w: number }[] = [];
      // Feeds come first in the crew's order of need; a carry off the crew's dock is weighed beside them, never crowded out.
      const considered = crew.slice(0, 2);
      for (const o of crew) if (!considered.includes(o) && String(o.posting.data?.from ?? "").startsWith("dock:")) considered.push(o);
      for (const o of considered) opts.push({ o, w: o.pay + (/nearly full|full: the line has stopped/.test(o.text) ? 40 : 0) + (r.habit === "hauler" ? 0 : 15) });
      // A debt of their own is an obligation: it comes before pay. A crew-mate's, now and then, as a gift. A neighbour's
      // want is weighed by how the carrier stands toward the wanter: those who have helped them come first, and what
      // nobody will carry is left to the Company's carters.
      const nbw = nb.map((o) => ({ o, w: o.need === 5 || o.need === 4 ? o.pay + (o.need === 5 ? 150 : 30) : wantWeight(ctx, r.id, o) }))
        .sort((a, b) => (b.o.need ?? 0) - (a.o.need ?? 0) || b.w - a.w);
      for (const x of nbw.slice(0, 2)) opts.push(x);
      // R9: the Company's work needs no press. A box left open is worked on its waybill at the call, so an understudy
      // weighs the best waybill as the open box and leaves the box open when nothing else is worth more.
      opts.push({ o: null, w: co[0]?.pay ?? GATE_CARRIAGE });
      if (town) opts.push({ o: town, w: r.habit === "builder" ? 60 : 25 });
      let best: { o: Offer | null; w: number } | null = null;
      for (const x of opts) { const w = x.w * (0.8 + 0.4 * rnd()); if (!best || w > best.w) best = { o: x.o, w }; }
      if (best?.o) postOffer(ctx, r.id, at, best.o);
    }
  }
}

// ---------------------------------------------------------------- the stocktake (form A-9, stamped in the Offices)

export function stocktakeOn(s: TradeSlice, lineId: string, shift: number): Stocktake | undefined {
  return (s.stocktakes ?? []).find((t) => t.lineId === lineId && t.at <= shift && shift < t.until);
}
export function stockText(ctx: Ctx, lineId: string): string {
  const l = lineById(ctx.state, lineId), ls = slice(ctx).lines[lineId];
  if (!l || !ls) return `Line ${lineId}: no such line.`;
  const bin = RECIPE[l.good].map((g) => `${GOOD_LABEL[g]} ${ls.bin[g] ?? 0}`).join(", ");
  return `Line ${l.id}, ${GOOD_LABEL[l.good]}, held by ${crewName(ctx, l.holder)}: ${ls.dock} crates on the dock of ${DOCK_CAP}; bin ${bin || "none"} of ${BIN_CAP}.`;
}
/**
 * A stocktake posted from the Offices goes on every board for three shifts. While it stands the Company's carters take
 * up a want at that line the whistle it is posted, not two whistles late: the Company has the line's figures in hand.
 */
export function onStocktake(ctx: Ctx, p: { who?: string; target?: unknown; crewId?: string }): boolean {
  const st = ctx.state, s = slice(ctx), lineId = String(p.target ?? ""), l = lineById(st, lineId);
  if (!l) return false;
  const who = String(p.who ?? ""), crew = p.crewId ? String(p.crewId) : crewOf(ctx, who), shift = st.clock.shift;
  const list = (s.stocktakes ??= []).filter((t) => t.lineId !== lineId && shift < t.until);
  list.push({ lineId, by: who, crew, at: shift, until: shift + STOCKTAKE_SHIFTS });
  s.stocktakes = list.slice(-12);
  postStock(ctx, s.stocktakes[s.stocktakes.length - 1]!);
  return true;
}
function postStock(ctx: Ctx, t: Stocktake): void {
  ctx.notice(`STOCKTAKE, form A-9, posted by ${crewName(ctx, t.crew)} until ${ctx.when(t.until)}. ${stockText(ctx, t.lineId)}`, { place: "trade", cause: whoName(ctx, t.by), kind: "board" });
}
function stocktakesTick(ctx: Ctx, s: TradeSlice): void {
  if (!s.stocktakes?.length) return;
  const shift = ctx.state.clock.shift;
  s.stocktakes = s.stocktakes.filter((t) => shift < t.until);
  for (const t of s.stocktakes) postStock(ctx, t);
}

// ---------------------------------------------------------------- the whistle

export function onWhistle(ctx: Ctx): void {
  const s = slice(ctx);
  // Guards stand for the shift's production; everything else is settled after the line has made.
  produceGuarded(ctx);
  produce(ctx);
  settle(ctx);
  stocktakesTick(ctx, s);
  postWants(ctx);
  carters(ctx);
  favoursTick(ctx);
  giveUnasked(ctx);
  simPost(ctx);
  tally(ctx);
  postEarly(ctx);
  publishGate(ctx.state, s);
}
/** Guard postings at this whistle are set before the lines make, so the guard keeps the shift's output from the stray. */
function produceGuarded(ctx: Ctx): void {
  const s = slice(ctx), shift = ctx.state.clock.shift;
  for (const { p } of ctx.postingsAt(nowAbs(ctx.state), "trade")) {
    if (p.kind !== "guard" && !(p.kind === "want" && p.data?.favour !== undefined)) continue;
    const lineId = p.kind === "guard" ? String(p.ref) : s.favours.find((f) => f.id === String(p.data?.favour))?.call?.service === "guard" ? s.favours.find((f) => f.id === String(p.data?.favour))?.call?.lineId : undefined;
    const ls = lineId ? s.lines[lineId] : undefined;
    if (ls) ls.guardUntil = Math.max(ls.guardUntil ?? -1, shift + 1);
  }
}

/** The Audit: debts whose debtor's lamp is out lapse; the other favours stand; everything else is the new era's. */
export function onAudit(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  lapseFavours(ctx);
  // The core clears every store at the Audit, the person's and every understudy's.
  for (const r of st.residents) s.ledger.out += storeOf(ctx, r.id);
  s.yards = {}; s.carts = [];
  for (const ls of Object.values(s.lines)) delete ls.empty;
  for (const d of districts(st)) for (const g of GOODS) { s.rates.now[d]![g] = targetRate(st, d, g); s.rates.next[d]![g] = s.rates.now[d]![g]; }
  s.rates.moved = {}; s.rates.why = {};
  delete s.rates.early;
  s.stocktakes = [];
  s.premium = PREMIUM_START; s.premiumWhy = "the opening premium";
  for (const w of s.wants) if (w.escrow && w.who === "you") w.escrow = 0;
  s.wants = [];
  // The stores are cleared, so the town's crates in them go; every line goes back to its gang, so every chalk mark does.
  for (const k of Object.keys(st.flags ?? {})) if (k.startsWith("town.held.") || k.startsWith("chalk.")) delete st.flags[k];
  publishGate(st, s);
}

// ---------------------------------------------------------------- reading

export function crateStocks(ctx: Ctx): number {
  const st = ctx.state, s = slice(ctx);
  let n = s.wells + sum(GOODS.map((g) => s.gate[g] ?? 0));
  for (const r of st.residents) n += storeOf(ctx, r.id);
  for (const l of st.lines) { const ls = s.lines[l.id]!; n += ls.dock + sum(Object.values(ls.bin).map((x) => x ?? 0)); }
  for (const x of st.strays ?? []) n += hoardOf(x);
  return n;
}

/** Kept for older readers: each offer open to `who` as a run spec where it is one. */
export function candidateSpecs(ctx: Ctx, who = "you"): RunSpec[] {
  return wholeBoard(ctx, who).filter((o) => o.posting.kind === "crew").map((o) => ({ from: String(o.posting.data?.from), good: String(o.posting.data?.good) as Good, crates: HOLD, to: String(o.posting.data?.to) }));
}
/** Kept for older readers: the best offers, as run specs with their quotes. */
export function bestRuns(ctx: Ctx, n = 4): { spec: RunSpec; q: Quote; w: number }[] {
  return candidateSpecs(ctx).map((spec) => ({ spec, q: quoteRun(ctx, spec) })).filter((x) => x.q.ok).map((x) => ({ ...x, w: x.q.net })).sort((a, b) => b.w - a.w).slice(0, n);
}
/** A run is now a posting: this puts the carry in your first open box, to be settled at its whistle. */
export function sendRun(ctx: Ctx, spec: RunSpec, who = "you"): Quote {
  const q = quoteRun(ctx, spec, who);
  if (!q.ok) return q;
  const at = firstOpenBox(ctx, who);
  if (at === null) return { ...q, ok: false, why: "Every box on the sheet is taken" };
  const r = ctx.post(who, at, crewPosting(ctx, spec, specLabel(ctx, spec)));
  return r.ok ? q : { ...q, ok: false, why: r.why };
}
/** Same run is gone: the day sheet's boxes do that work. */
export function sameRun(_ctx: Ctx): { ok: boolean; why: string } { return { ok: false, why: "The day sheet's boxes do that work." }; }
export function setSameRun(_ctx: Ctx, _spec: RunSpec): string | null { return "The day sheet's boxes do that work."; }
export function backtest(_ctx: Ctx, _spec: RunSpec): { n: number; went: number; net: number; charge: number; rows: { shift: number; go: boolean; net: number; why: string }[] } {
  return { n: 0, went: 0, net: 0, charge: 0, rows: [] };
}

export function docket(ctx: Ctx): DocketLine[] {
  const st = ctx.state, s = slice(ctx);
  const out: DocketLine[] = [];
  // R9: an open box is no longer a line to act on: it is worked on the Company's waybill at the call.
  const docks = st.lines.filter((l) => l.holder === st.player.crewId && s.lines[l.id]!.dock >= DOCK_CAP - 2 * HOLD);
  if (docks[0]) out.push({ span: "yours", text: `Dock ${docks[0].id}: ${s.lines[docks[0].id]!.dock} of ${DOCK_CAP} ${GOOD_LABEL[docks[0].good]}${chalkOn(st, docks[0]) ? `, ${chalkWords(ctx, docks[0])}` : ""}. A full dock stops the line.`, pay: `${HOLD * gatePay(st, s, docks[0].good)} cr a hold at the gate`, mark: true, go: { place: "trade" } });
  const owe = s.favours.find((f) => f.owedBy === "you" && open(f) && f.call);
  if (owe) out.push({ span: "yours", text: `You owe ${whoName(ctx, owe.heldBy)} a posting: ${callText(ctx, owe)}, by ${ctx.when(owe.call!.due)}${owe.frozen !== undefined ? " (frozen)" : ""}`, pay: owe.red ? "in red: you may ask no favour until it is paid" : "one posting", mark: !!owe.red, go: { place: "trade", sub: "favours" } });
  const mine = s.favours.filter((f) => f.heldBy === "you" && open(f) && !f.call);
  if (mine.length) out.push({ span: "yours", text: `${NameOf(ctx, mine[0]!.owedBy)} owes you a favour${mine.length > 1 ? ` (${mine.length} held)` : ""}`, pay: "one posting: a hold of feed or a guard", go: { place: "trade", sub: "favours" } });
  return out.slice(0, 5);
}
export function badge(ctx: Ctx): string | undefined {
  const n = ctx.boxes().filter((at) => !ctx.posting("you", at)).length;
  return n ? `${n} open` : undefined;
}

// ---------------------------------------------------------------- the demo

/** Mid-era: your crew holds two lines, a want each way, a favour each way, the crew's boxes partly filled. */
export function setupDemo(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), me = st.player.crewId;
  const others = st.crews.filter((c) => c.id !== me).map((c) => c.id);
  const ds = districts(st);
  if (!st.lines.some((l) => l.holder === me)) for (const l of st.lines.filter((l) => l.district === ds[0]).slice(0, 2)) { l.holder = me; l.heldSince = st.clock.shift; }
  if (!st.lines.some((l) => l.holder && l.holder !== me)) ds.slice(1).forEach((d, i) => { for (const l of st.lines.filter((x) => x.district === d).slice(0, 1)) { l.holder = others[i % others.length] ?? null; l.heldSince = st.clock.shift; } });
  const add: Partial<Record<Good, number>> = { plate: 4, grit: 2, coolant: 2 };
  for (const [g, n] of Object.entries(add) as [Good, number][]) { ctx.addGoods(g, n); s.ledger.in += n; }
  for (const l of st.lines) {
    const ls = s.lines[l.id]!;
    if (l.holder === me) { s.ledger.in += 10 - ls.dock; ls.dock = 10; for (const g of RECIPE[l.good]) { s.ledger.in += 0 - (ls.bin[g] ?? 0); ls.bin[g] = 0; } }
    else if (l.holder === null) for (const g of RECIPE[l.good]) { s.ledger.in += 0 - (ls.bin[g] ?? 0); ls.bin[g] = 0; }
    else for (const g of RECIPE[l.good]) { s.ledger.in += 0 - (ls.bin[g] ?? 0); ls.bin[g] = 0; }
  }
  postWants(ctx);
  const debtor = st.residents.find((r) => r.crewId === (others[1] ?? others[0]));
  if (debtor && !s.favours.some((f) => f.heldBy === "you")) s.favours.push({ id: newId(s, "f"), owedBy: debtor.id, heldBy: "you", earned: "2 coolant to a bin", shift: st.clock.shift - 5 });
  const theirLine = st.lines.find((l) => l.holder && l.holder !== me && RECIPE[l.good].length);
  const lender = st.residents.find((r) => r.crewId === (theirLine?.holder ?? others[0]) && !r.isPlayer);
  if (lender && theirLine && !s.favours.some((f) => f.owedBy === "you")) {
    s.favours.push({ id: newId(s, "f"), owedBy: "you", heldBy: lender.id, earned: "2 grit to your bin", shift: st.clock.shift - 9,
      call: { service: "haul", due: st.clock.shift + 12, at: st.clock.shift - 2, lineId: theirLine.id, good: RECIPE[theirLine.good][0] } });
  }
  // The crew's boxes, partly filled, as the sheet shows them.
  const mates = (ctx.crew(me)?.members ?? []).filter((m) => m !== "you");
  const co = companyOffers(ctx);
  mates.forEach((m, i) => { const at = ctx.boxes()[i % 3]!; if (!ctx.posting(m, at) && co[i]) ctx.post(m, at, co[i]!.posting); });
  s.demoAt = st.clock.shift;
}
