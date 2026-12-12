/**
 * The Deep: rules. No DOM in this file. The view (view.ts) and the headless check (scripts/works-deep-check.ts) both
 * drive a descent through these functions.
 *
 *   plan      a level's chambers and roadways, fixed for the era          planFor()
 *   visit     what stands on a level for this descent                     dress()
 *   descent   the cab, the machine, what is carried and what is banked    startDescent() .. endDescent()
 *   the town  delver residents going down at each whistle                 whistle()
 */
import { CLASSES, KINDS, type ClassLetter, type Engine, type Fighter, type Kind } from "../../engine/api";
import { patternBuild } from "../../engine/printed";
import { DEED, EV, MOD } from "../../core/keys";
import { GOOD_LABEL, GOODS, SHIFTS_PER_ERA, type Article, type Posting, type Ctx, type DocketLine, type Good, type KitPiece, type Stray, type Want } from "../../core/types";
import type { FaceConfig, FaceOutcome } from "./face/index";
import { playOut, ruleOfThumb } from "./face/operators";
import { Face, PIT_BRASS_TO_LEVEL } from "./face/rules";
import { castIds, fightOn, setupOf } from "./face/settle";
import {
  BOSSES, BREAK_BRASS, DROP_WEIGHTS, GRADES, HORIZONS, KIT, KIT_BY_KEY, LEVELS, LEVEL_CLASS, LOCKER_HOLDS, MAINS, OFFICIALS, OLD_HANDS, PLACES,
  STRAY_NAMES, TELLS, TUNE, bossOn, horizonOf, mainOn, officialOn, type KitDef, type MainView, type OldHand,
} from "./data";

// ---------------------------------------------------------------------------------------------------------------------
// Small tools

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(rnd: () => number, a: T[]): T => a[Math.floor(rnd() * a.length)]!;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const pct = (x: number) => `${Math.round(x * 100)}%`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

// ---------------------------------------------------------------------------------------------------------------------
// State

export type ChamberKind = "foot" | "inset" | "shaft" | "gate" | "face" | "cache" | "refuge" | "passage" | "hatch" | "store" | "office" | "boss" | "main";
/** `hot`: on hot plate as the dampers are found. `hot2`: on hot plate once the damper wheel is turned. Never both. */
export interface Chamber { id: number; x: number; y: number; kind: ChamberKind; name: string; ways: number[]; route?: number; hot?: boolean; hot2?: boolean; letter?: string }
/**
 * `wet`: roadways under water except at low tide or with the sluice worked. `flood`: roadways the sluice puts under
 * water while it is worked (the refuge roads). `named`: the level's named cache, or -1.
 */
export interface Plan { level: number; cols: number; rows: number; chambers: Chamber[]; wet: string[]; flood: string[]; named: number; foot: number; inset: number; exit: number; routeFaces: number[] }

export interface UnitSpec { id: string; kind: Kind; grade: ClassLetter; name: string }
export type FaceRole = "units" | "ambush" | "stray" | "woken" | "official" | "boss";
/** `done`: 0 waiting, 1 beaten, 2 quiet for this descent (slipped past, posted off limits, or an open post). */
export interface FaceSt { units: UnitSpec[]; role: FaceRole; name: string; done: number; open: boolean; attempts: number }
export interface Visit {
  level: number; at: number; seen: number[];
  faces: Record<string, FaceSt>;
  ambush: number[];
  tins: Record<string, number>;
  locked: number[];
  mended: number[];
  worst: number;
  /** The Wet Levels: the sluice is worked. The low galleries are drained and the refuge roads are under water. */
  sluice?: boolean;
  /** The Hot End: 1 once the damper wheel is turned, and the heat is on the other set of plates. */
  damper?: number;
  /** The Old Workings: roadways shut by a fall, and the chamber where the props were knocked out (once a level). */
  fallen?: string[];
  props?: number;
}
export interface Carry { salvage: number; brass: number; goods: Partial<Record<Good, number>>; kit: KitPiece[]; /** Articles for the mantelpiece, from the named caches below the Old Stores. */ articles?: Article[] }
export interface Issue { lamp: "stores" | "deputy" | "presentation"; lampName: string; reach: number; weld: number; fusee: number; cells: number; flags: Record<string, number> }
export interface Descent {
  id: number; seed: number; startLevel: number; level: number; deepest: number;
  visit: Visit;
  cells: number; cellsMax: number; condition: number;
  tools: { weld: number; fusee: number };
  issue: Issue;
  carried: Carry; banked: Carry;
  used: Record<string, number>;
  /** Old hands' loads and counts: "lampman" = 1 while the glasses are aboard, and so on. */
  job: Record<string, number>;
  dropped: UnitSpec[];
  /**
   * `sent`: the machine has been sent in. `refuge` and `orders`: once the bell has gone, where the operator sat and every
   * order given, in face/settle.ts's code. A begun face the screen stops showing is settled from them (settleLeft).
   */
  pending: null | { chamber: number; seed: number; ambush: boolean; sent?: boolean; refuge?: "A" | "B"; orders?: string[] };
  facesWon: number; turns: number; charge: number;
  log: string[];
  /** The shed's machine, when it went below in place of the bench machine (the box is spent below either way). */
  machine?: { name: string; kind: string };
  /** The neighbour who rode the cage down with the person on a booked place: it stays with them the whole descent. */
  mate?: Mate;
}
export interface Slip { shift: number; how: "rang" | "wrecked" | "cable" | "whistle"; level: number; deepest: number; faces: number; turns: number; charge: number; up: Carry; lost: Carry; notes: string[] }
export interface DeepState {
  v: 1; era: number;
  descent: Descent | null;
  /** Levels whose inset the player has thrown this era. */
  insets: number[];
  /** Chambers charted, by level. */
  chart: Record<string, number[]>;
  beaten: { officials: number[]; bosses: number[]; strays: string[] };
  /** Horizons the player has been below. */
  below: number[];
  fitted: string[];
  issued: boolean;
  nextKit: number; nextDescent: number;
  /** "level:chamber" to the week it was emptied. */
  cachesTaken: Record<string, number>;
  /** Old hand id to the shift its job was last closed, and by whom. */
  jobsDone: Record<string, number>;
  hatchBy: Record<string, string>;
  /** What the State of the Works last announced for each main. */
  mains: Record<string, { setting: string; cause: string; shift: number }>;
  /** Main id to the week and setting of the player's hand throw. */
  threw: Record<string, { week: number; shift: number; setting: string }>;
  /** Each understudy's own progress below this era: insets thrown, officials and posts beaten, levers thrown (main to week). */
  res: Record<string, UnderstudyBelow>;
  /** Only the understudies who looked in at this whistle and went down. The ticket office reads it. `paid`: the winder's check it paid, before any half came back from a shared cage. */
  belowNow: { who: string; level: number; note: string; paid?: number }[];
  /** Each understudy's charge, kept as a person's is: it fills by the whistle to the bank's cap. Kept across the Audit. */
  bank?: Record<string, { at: number; n: number }>;
  /** Places in the cage booked by an answered ask slip: the residents named ride at that whistle (an absolute whistle). */
  cage?: CageBooking[];
  /** Residents the person asked at the pit top to share the cage, to the whistle they were asked at: one ask a shift. */
  asked?: Record<string, number>;
  last: Slip | null;
  stats: { descents: number; wrecks: number; deepest: number; bestTally: number };
  /** The road the Signwriter named for the player. */
  named: string;
  /** Shift of the player's last ride on a free (express, by notice) cage: the notice is good for one ride a shift. */
  freeRode?: number;
  /** Set once the player has fought the Stores Ganger, a new operator's first face. It outlasts the Audit. */
  taught?: boolean;
  /** Chambers a survey (the Offices' form S-1) put on the crew's chart, by level, and the week it was filed: the Old Workings keep a survey's chart for its week. */
  survey?: Record<string, { week: number; ids: number[] }>;
}
export interface UnderstudyBelow { insets: number[]; officials: number[]; bosses: number[]; threw: Record<string, number> }
/**
 * A place in the cage booked by an answered slip. `riders` is [asker, answerer]. `used` is set once the person has had
 * the shared check at that whistle; `settled` once EV.slipDone has said what came of it.
 */
export interface CageBooking {
  id: string; at: number; riders: string[]; used?: boolean; settled?: boolean;
  /**
   * The understudy booked with the person, waiting at the cage for them: it has paid its check and taken its box, and
   * the errand it would have gone down for alone is kept here with the seed of its dice. Cleared when the person rides.
   */
  wait?: { who: string; errand: ErrandRef; seed: number };
}
/** A neighbour riding with the person: who, their machine, its condition across the descent, and what it has taken. */
export interface Mate {
  id: string; name: string;
  /** The level the two are on: the person's. */
  level: number;
  machine: { name: string; kind: string };
  condition: number;
  /** Faces won with it on the floor, and the salvage paid into its keeper's purse for them. */
  faces: number; took: number;
}
/** A new operator's first face is this one unit, whatever the dice posted: an easy machine whose rush one call plainly answers. */
export const GANGER: { name: string; kind: Kind; grade: ClassLetter; line: string } = {
  name: "THE STORES GANGER", kind: "ram", grade: "A",
  line: "Sweeps the racking aisle and rushes whatever is in it. It gives notice of a rush, and the lamp reads the notice.",
};
const isGanger = (f: FaceSt | undefined): boolean => !!f && f.role === "units" && f.units.length === 1 && f.units[0]!.name === GANGER.name;
/** True at the threshold of the first face of a player who has fought none: the face screen says how a fight is run. */
export function firstFace(ctx: Ctx): boolean {
  const s = slice(ctx);
  return !s.taught && isGanger(pendingFace(ctx)?.face);
}
function fresh(era: number): DeepState {
  return {
    v: 1, era, descent: null, insets: [], chart: {}, beaten: { officials: [], bosses: [], strays: [] }, below: [], fitted: [], issued: false,
    nextKit: 1, nextDescent: 1, cachesTaken: {}, jobsDone: {}, hatchBy: {}, mains: {}, threw: {}, res: {}, belowNow: [], last: null,
    stats: { descents: 0, wrecks: 0, deepest: 0, bestTally: 0 }, named: "",
  };
}
export function slice(ctx: Ctx): DeepState {
  const s = ctx.place<DeepState>("deep", () => fresh(ctx.state.clock.era));
  if (s.v !== 1) Object.assign(s, fresh(ctx.state.clock.era));
  return s;
}
const emptyCarry = (): Carry => ({ salvage: 0, brass: 0, goods: {}, kit: [] });
export function crates(c: Carry): number { return GOODS.reduce((n, g) => n + (c.goods[g] ?? 0), 0); }
export function carryEmpty(c: Carry): boolean { return !c.salvage && !c.brass && !crates(c) && !c.kit.length && !(c.articles ?? []).length; }
/** What a take is reckoned at, for the check script and the return slip. */
export function carryWorth(c: Carry): number { return c.salvage + c.brass * TUNE.brassWorth + crates(c) * TUNE.crateWorth + c.kit.length * 30 + (c.articles ?? []).reduce((n, a) => n + a.worth, 0); }
export function carryText(c: Carry): string {
  const parts: string[] = [];
  if (c.salvage) parts.push(`salvage ${c.salvage} cr`);
  if (c.brass) parts.push(`brass ${c.brass}`);
  const g = GOODS.filter((x) => c.goods[x]).map((x) => `${GOOD_LABEL[x]} ${c.goods[x]}`);
  if (g.length) parts.push(g.join(", "));
  if (c.kit.length) parts.push(`kit: ${c.kit.map((k) => k.name).join(", ")}`);
  if ((c.articles ?? []).length) parts.push(`for the mantelpiece: ${c.articles!.map((a) => a.name).join(", ")}`);
  return parts.length ? parts.join("  |  ") : "nothing";
}
function addCarry(to: Carry, from: Carry): void {
  to.salvage += from.salvage; to.brass += from.brass;
  for (const g of GOODS) if (from.goods[g]) to.goods[g] = (to.goods[g] ?? 0) + from.goods[g]!;
  to.kit.push(...from.kit);
  if ((from.articles ?? []).length) (to.articles ??= []).push(...from.articles!);
}
function say(d: Descent, line: string): void { d.log.push(line); if (d.log.length > 9) d.log.splice(0, d.log.length - 9); }
const playerName = (ctx: Ctx) => ctx.state.player.name;

// ---------------------------------------------------------------------------------------------------------------------
// The calendar, classes and what the mains do below

export function horizonOpen(ctx: Ctx, level: number): boolean { return horizonOf(level).opensWeek <= ctx.week(); }
export function deepestOpen(ctx: Ctx): number { let n = 0; for (const h of HORIZONS) if (h.opensWeek <= ctx.week()) n = h.levels[2]; return n; }
export function classIndex(ctx: Ctx, level: number, bump = 0): number {
  return clamp(LEVEL_CLASS[level]! + Math.round(ctx.mod(MOD.deepClass, 0)) + Math.round(ctx.mod(`${MOD.deepClass}.L${level}`, 0)) + bump, 0, CLASSES.length - 1);
}
export function classOf(ctx: Ctx, level: number, bump = 0): ClassLetter { return CLASSES[classIndex(ctx, level, bump)]!; }
export function freeCageLevels(ctx: Ctx): number[] { return ctx.state.mods.filter((m) => m.key === MOD.freeCage).map((m) => Math.round(m.value)); }
/** The town's Pump House (flag "deep.pumpHouse") takes a notch off every tide: low water two shifts in three, not one. */
export function pumpHouse(ctx: Ctx): number { return clamp(Math.round(Number(ctx.state.flags["deep.pumpHouse"]) || 0), 0, 2); }
/** THE GAUGEMAN's corrected tide table ("deep.tideNotch", a week) takes a notch off as well. */
export function tideNotches(ctx: Ctx): number { return clamp(pumpHouse(ctx) + Math.round(ctx.mod("deep.tideNotch", 0)), 0, 2); }
export function tideLow(ctx: Ctx, level: number): boolean { return ctx.mod(MOD.lowTide, 0) >= 1 || (ctx.state.clock.shift + level) % 3 <= tideNotches(ctx); }
/** Shifts until the next low tide on a level, 0 when it is low now. */
export function nextLowTide(ctx: Ctx, level: number): number {
  if (tideLow(ctx, level)) return 0;
  for (let i = 1; i <= 3; i++) if ((ctx.state.clock.shift + i + level) % 3 <= tideNotches(ctx)) return i;
  return 3;
}
/** THE DIALLER's plan of the Old Workings ("deep.planKept", a week): charts there are kept between descents. */
export function planKept(ctx: Ctx): boolean { return ctx.mod("deep.planKept", 0) >= 1; }
/** Whether a chamber is on hot plate as the damper wheel stands on this visit. */
export function hotNow(v: Pick<Visit, "damper">, c: Chamber): boolean { return v.damper ? !!c.hot2 : !!c.hot; }
/** What the hot plate takes at one crossing, as the dampers main stands. */
export function hotTake(ctx: Ctx): number { return TUNE.hotPlate * (hotPlateHalf(ctx) ? 0.5 : 1); }
export function straysWalk(ctx: Ctx): boolean { return ctx.mod(MOD.straysWalk, 0) >= 1; }
/** The dampers off the lines halve the hot plate. The town's Gas Holder also moves the fit-out modifier, so that is not read here. */
export function hotPlateHalf(ctx: Ctx): boolean {
  const rec = slice(ctx).mains.dampers;
  return rec ? rec.setting !== "lines" : ctx.mod(MOD.glassSteelOutput, 1) < 1;
}
/** The town's Rope Walk (flag "deep.ropeWalk"): the cage starts that many levels lower with no inset thrown. */
export function ropeWalk(ctx: Ctx): number { return clamp(Math.round(Number(ctx.state.flags["deep.ropeWalk"]) || 0), 0, LEVELS - 1); }
const modOn = (ctx: Ctx, key: string) => ctx.mod(key, 0) >= 1;
const causeOf = (ctx: Ctx, key: string) => ctx.state.mods.find((m) => m.key === key)?.cause ?? "the town";
/** Knock-on effects the town's counts put on a level or a horizon (set by the State of the Works; see its rules). */
export function expressTo(ctx: Ctx, level: number): boolean { return modOn(ctx, `deep.express.L${level}`); }
export function reliefOn(ctx: Ctx, level: number): boolean { return modOn(ctx, `deep.relief.L${level}`); }
export function quietIn(ctx: Ctx, horizon: number): boolean { return modOn(ctx, `deep.quiet.H${horizon}`); }
export function noBossIn(ctx: Ctx, horizon: number): boolean { return modOn(ctx, `deep.noBoss.H${horizon}`); }
/** A works order (the Offices' form W-2) holds the sealed door at the bottom of a horizon open: its post lets the cab through. */
export function doorOpen(ctx: Ctx, level: number): boolean { return modOn(ctx, `deep.door.L${level}`); }
/**
 * What is in force below that somebody caused, each with its cause, for the pit top (no level) or for one level's head line.
 * The mains have their own table at the pit top and are not repeated here.
 */
export function inForce(ctx: Ctx, level?: number): { text: string; cause: string }[] {
  const out: { text: string; cause: string }[] = [];
  const on = (l: number) => level === undefined || level === l;
  const rope = ropeWalk(ctx);
  if (rope && (level === undefined || (level > 1 && level <= 1 + rope))) out.push({ text: `New rope on the cage: it starts as low as Level ${1 + rope} with no inset thrown.`, cause: "the Rope Walk, built by the town" });
  if (pumpHouse(ctx) && (level === undefined || horizonOf(level).n === 2)) out.push({ text: "A notch off every tide: the low galleries of the Wet Levels are open two shifts in three.", cause: "the Pump House, built by the town" });
  if (ctx.mod("deep.tideNotch", 0) >= 1 && (level === undefined || horizonOf(level).n === 2)) out.push({ text: "The tide table is corrected: low water one shift more in three on Levels 4 to 6.", cause: causeOf(ctx, "deep.tideNotch") });
  if (planKept(ctx) && (level === undefined || horizonOf(level).n === 4)) out.push({ text: "The survey office keeps a plan of the Old Workings: what a descent charts there stays charted.", cause: causeOf(ctx, "deep.planKept") });
  for (const m of ctx.state.mods) {
    if (m.key === MOD.freeCage && on(Math.round(m.value))) out.push({ text: `The cage rides to Level ${Math.round(m.value)} at no charge.`, cause: m.cause });
  }
  for (let l = 1; l <= LEVELS; l++) {
    if (!on(l)) continue;
    if (expressTo(ctx, l)) out.push({ text: `The cage runs express to Level ${l}: a descent may start there with no inset thrown.`, cause: causeOf(ctx, `deep.express.L${l}`) });
    const cls = Math.round(ctx.mod(`${MOD.deepClass}.L${l}`, 0));
    if (cls) out.push({ text: `Level ${l}'s inhabitants stand ${Math.abs(cls) === 1 ? "a class" : `${Math.abs(cls)} classes`} ${cls < 0 ? "lower" : "higher"}.`, cause: causeOf(ctx, `${MOD.deepClass}.L${l}`) });
    const o = officialOn(l);
    if (o && reliefOn(ctx, l)) out.push({ text: `${o.name} is recalled. A relief, ${reliefKind(o.kind)}, keeps ${o.post} on Level ${l}.`, cause: causeOf(ctx, `deep.relief.L${l}`) });
  }
  for (const H of HORIZONS) {
    if (level !== undefined && horizonOf(level).n !== H.n) continue;
    if (quietIn(ctx, H.n)) out.push({ text: `${H.name} are quiet: ordinary faces stand empty and no cache is locked.`, cause: causeOf(ctx, `deep.quiet.H${H.n}`) });
    if (noBossIn(ctx, H.n)) out.push({ text: `The post at the bottom of ${H.name.replace(/^The /, "the ")} is abandoned: ${MAINS[H.n - 1]!.house} stands open.`, cause: causeOf(ctx, `deep.noBoss.H${H.n}`) });
    const bottom = H.levels[2];
    const door = ctx.state.mods.find((m) => m.key === `deep.door.L${bottom}`);
    if (door && !noBossIn(ctx, H.n)) out.push({ text: `A works order holds the sealed door on Level ${bottom} open${door.untilShift !== undefined ? ` until ${ctx.when(door.untilShift).replace(/^Era \d+, /, "")}` : ""}: ${BOSSES[H.n - 1]!.name} lets the cab through to ${MAINS[H.n - 1]!.house}.`, cause: door.cause });
  }
  if (level === undefined || level > 0) {
    const all = Math.round(ctx.mod(MOD.deepClass, 0));
    if (all) out.push({ text: `Every inhabitant of the Deep stands a class ${all > 0 ? "higher" : "lower"}.`, cause: causeOf(ctx, MOD.deepClass) });
  }
  return out;
}
/** A relief has a different habit: the kind three along the list from the man he relieves. */
export function reliefKind(kind: Kind): Kind { return KINDS[(KINDS.indexOf(kind) + 3) % KINDS.length] ?? kind; }
export function lampBonus(ctx: Ctx): number { return Math.max(0, Math.round(ctx.mod(MOD.lamp, 0))); }
/** How many chambers ahead the lamp shows on the plan. */
export function reach(ctx: Ctx, d: Descent): number { return Math.max(0, d.issue.reach + lampBonus(ctx) - (horizonOf(d.level).n === 4 ? 1 : 0)); }

export function mainSetting(ctx: Ctx, m: MainView): { setting: string; cause: string; company: boolean } {
  let setting = m.settings[0];
  if (m.id === "conveyor" && ctx.mod(MOD.cache, 1) < 1) setting = "gate";
  if (m.id === "pumps" && ctx.mod(MOD.lowTide, 0) >= 1) setting = "levels";
  if (m.id === "dampers" && ctx.mod(MOD.glassSteelOutput, 1) < 1) setting = "town";
  if (m.id === "shutters" && straysWalk(ctx)) setting = "open";
  const rec = slice(ctx).mains[m.id];
  // The State of the Works announces every change of setting (and knows a third setting from an era card): take its word when it has spoken.
  if (rec && m.label[rec.setting]) setting = rec.setting;
  const cause = rec && rec.setting === setting ? rec.cause : setting === m.settings[0] ? "the Company" : "the town";
  return { setting, cause, company: setting === m.settings[0] };
}
export function houseOpen(ctx: Ctx, horizon: number): boolean {
  return (ctx.state.counts[DEED.boss(horizon)] ?? []).length > 0 || slice(ctx).beaten.bosses.includes(horizon) || noBossIn(ctx, horizon) || doorOpen(ctx, HORIZONS[horizon - 1]?.levels[2] ?? 0);
}

// ---------------------------------------------------------------------------------------------------------------------
// A level's plan: fixed for the era

const COLS = 7, ROWS = 4;
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const PLANS = new Map<string, Plan>();
export const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

export function planFor(seed: number, era: number, level: number): Plan {
  const key = `${seed}:${era}:${level}`;
  let p = PLANS.get(key);
  if (!p) {
    for (let attempt = 0; attempt < 400 && !p; attempt++) p = tryPlan(mulberry(hashStr(`deep:${key}:${attempt}`)), level) ?? undefined;
    if (!p) throw new Error(`no plan for level ${level}`);
    PLANS.set(key, p);
  }
  return p;
}
export function planOf(ctx: Ctx, level: number): Plan { return planFor(ctx.state.seed, ctx.state.clock.era, level); }

/** Whether `to` can be reached from `from` without entering a chamber for which `shut` is true. */
function reachable(ch: Chamber[], from: number, to: number, shut: (c: Chamber) => boolean): boolean {
  const seen = new Set([from]); const q = [from];
  while (q.length) {
    const a = q.shift()!;
    if (a === to) return true;
    for (const b of ch[a]!.ways) if (!seen.has(b) && (b === to || !shut(ch[b]!))) { seen.add(b); q.push(b); }
  }
  return false;
}
/** Shortest way from `from` to `to` as a list of chambers to enter, over roadways for which `ok` holds. */
export function pathBetween(plan: Plan, from: number, to: number, ok: (a: number, b: number) => boolean = () => true): number[] | null {
  const prev = new Map<number, number>([[from, -1]]); const q = [from];
  while (q.length) {
    const a = q.shift()!;
    if (a === to) { const out: number[] = []; for (let c = to; c !== from; c = prev.get(c)!) out.unshift(c); return out; }
    for (const b of plan.chambers[a]!.ways) if (!prev.has(b) && ok(a, b)) { prev.set(b, a); q.push(b); }
  }
  return null;
}

function tryPlan(rnd: () => number, level: number): Plan | null {
  const H = horizonOf(level);
  const ch: Chamber[] = []; const at = new Map<string, number>();
  const K = (x: number, y: number) => `${x},${y}`;
  const add = (x: number, y: number, kind: ChamberKind, name = ""): Chamber => { const c: Chamber = { id: ch.length, x, y, kind, name, ways: [] }; ch.push(c); at.set(K(x, y), c.id); return c; };
  const link = (a: number, b: number) => { if (!ch[a]!.ways.includes(b)) { ch[a]!.ways.push(b); ch[b]!.ways.push(a); } };
  const unlink = (a: number, b: number) => { ch[a]!.ways = ch[a]!.ways.filter((w) => w !== b); ch[b]!.ways = ch[b]!.ways.filter((w) => w !== a); };

  // The road: from the shaft foot at the west edge to the way down at the east.
  let x = 0, y = 1 + Math.floor(rnd() * (ROWS - 2));
  const path = [add(x, y, "passage").id];
  let vert = 0, lastVert = true;
  while (x < COLS - 1) {
    const opts: [number, number][] = [[x + 1, y], [x + 1, y], [x + 1, y]];
    if (!lastVert && vert < 3) {
      if (y > 0 && !at.has(K(x, y - 1))) opts.push([x, y - 1]);
      if (y < ROWS - 1 && !at.has(K(x, y + 1))) opts.push([x, y + 1]);
    }
    const [nx, ny] = pick(rnd, opts);
    lastVert = nx === x; if (lastVert) vert++;
    const c = add(nx, ny, "passage"); link(path[path.length - 1]!, c.id); path.push(c.id); x = nx; y = ny;
  }
  path.forEach((id, i) => { ch[id]!.route = i; });
  const n = path.length;
  const insetIdx = clamp(Math.round((n - 1) * 0.6), 2, n - 3);
  const foot = path[0]!, exit = path[n - 1]!, inset = path[insetIdx]!;
  ch[foot]!.kind = "foot"; ch[exit]!.kind = level === LEVELS ? "gate" : "shaft"; ch[inset]!.kind = "inset";
  const f1 = path[1 + Math.floor(rnd() * (insetIdx - 1))]!;
  const f2 = path[insetIdx + 1 + Math.floor(rnd() * (n - 2 - insetIdx))]!;
  ch[f1]!.kind = "face"; ch[f2]!.kind = "face";

  const place = (kind: ChamberKind, o: { from?: number; minX?: number; maxX?: number } = {}): Chamber | null => {
    const cands: [number, number, number][] = [];
    for (const c of ch) {
      if (o.from !== undefined) { if (c.id !== o.from) continue; }
      else {
        if (c.id === exit || !(c.route !== undefined || c.kind === "passage")) continue;
        if (o.minX !== undefined && c.x < o.minX) continue;
        if (o.maxX !== undefined && c.x > o.maxX) continue;
      }
      for (const [dx, dy] of DIRS) {
        const nx = c.x + dx, ny = c.y + dy;
        if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS && !at.has(K(nx, ny))) cands.push([nx, ny, c.id]);
      }
    }
    if (!cands.length) return null;
    const [nx, ny, from] = pick(rnd, cands);
    const c = add(nx, ny, kind); link(from, c.id); return c;
  };

  for (let i = 0, extra = 1 + (rnd() < 0.5 ? 1 : 0); i < extra; i++) place("passage");
  const boss = bossOn(level), official = officialOn(level), hand = OLD_HANDS.find((h) => h.level === level), main = mainOn(level);
  if (boss && main) {
    const b = place("boss", { minX: 3 }); if (!b) return null;
    const m = place("main", { from: b.id }); if (!m) return null;
    b.name = boss.post; m.name = main.house;
  }
  if (official) { const o = place("office", { minX: 2 }); if (!o) return null; o.name = official.post; }
  let lowStore: Chamber | null = null;
  if (hand) {
    const hc = place("hatch"); if (!hc) return null; hc.name = hand.cabin;
    if (hand.store) { const sc = place("store", { minX: 2 }); if (!sc) return null; sc.name = hand.store; if (hand.wet) lowStore = sc; }
  }
  const ra = place("refuge", { maxX: 3 }); if (!ra) return null; ra.name = "Refuge A"; ra.letter = "A";
  const rb = place("refuge", { minX: 3 }); if (rb) { rb.name = "Refuge B"; rb.letter = "B"; }
  const caches: Chamber[] = [];
  for (let i = 0, want = H.n === 1 || rnd() < 0.5 ? 2 : 1; i < want; i++) {
    const guard = rnd() < 0.5 ? place("face") : null;
    const c = guard ? place("cache", { from: guard.id }) : place("cache");
    if (c) caches.push(c);
    else if (guard) { guard.kind = "cache"; caches.push(guard); }
  }
  if (!caches.length) return null;

  // Cross-cuts. One that lets the road round a face is kept only on the Wet Levels, where it is under water except at low tide.
  const wet: string[] = [];
  const open = (c: Chamber) => c.kind === "passage" || c.kind === "foot" || c.kind === "inset" || c.kind === "refuge";
  const isFace = (c: Chamber) => c.kind === "face";
  for (const a of ch) for (const b of ch) {
    if (a.id >= b.id || a.ways.includes(b.id) || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1 || !open(a) || !open(b) || rnd() >= 0.3) continue;
    link(a.id, b.id);
    if (reachable(ch, foot, inset, isFace) || reachable(ch, inset, exit, isFace)) { if (H.n === 2 && wet.length < 2) wet.push(edgeKey(a.id, b.id)); else unlink(a.id, b.id); }
  }
  // Below the Old Stores the last cache placed is the level's named one. In the Wet Levels it stands in a low gallery.
  const flood: string[] = [];
  let named = -1;
  if (H.n >= 2) { const nc = caches[caches.length - 1]!; nc.name = H.named; named = nc.id; }
  if (H.n === 2) {
    const sump = caches[caches.length - 1]!; wet.push(edgeKey(sump.id, sump.ways[0]!));
    const low = lowStore as Chamber | null;
    if (low) wet.push(edgeKey(low.id, low.ways[0]!));
    // The sluice, worked, drains the low galleries and puts the water on the refuge roads.
    for (const r of [ra, rb]) if (r) for (const w of r.ways) if (!wet.includes(edgeKey(r.id, w))) flood.push(edgeKey(r.id, w));
  }
  if (H.n === 3) {
    const plates = ch.filter((c) => c.kind === "passage" || c.kind === "face");
    for (const c of plates) if (rnd() < 0.35) c.hot = true;
    // Each setting of the wheel leaves at least two plates hot, so that turning it is always a choice.
    for (const c of plates) { if (plates.filter((x) => x.hot).length >= 2) break; c.hot = true; }
    while (plates.filter((x) => x.hot).length > plates.length - 2) plates.filter((x) => x.hot).pop()!.hot = false;
    // The other set of plates, hot once the damper wheel is turned: none of the first set, and about as many.
    for (const c of plates) if (!c.hot && rnd() < 0.5) c.hot2 = true;
    for (const c of plates) { if (plates.filter((x) => x.hot2).length >= 2) break; if (!c.hot) c.hot2 = true; }
  }

  for (const c of ch) {
    if (c.name) continue;
    if (c.kind === "foot") c.name = level === 1 ? "the landing" : "shaft foot";
    else if (c.kind === "inset") c.name = "the inset";
    else if (c.kind === "shaft") c.name = "the shaft";
    else if (c.kind === "gate") c.name = "No. 1 Gate";
    else if (c.kind === "cache") c.name = H.cache;
    else if (c.kind === "face") c.name = pick(rnd, H.faces);
    else c.name = pick(rnd, H.passages);
  }
  return { level, cols: COLS, rows: ROWS, chambers: ch, wet, flood, named, foot, inset, exit, routeFaces: [f1, f2] };
}

// ---------------------------------------------------------------------------------------------------------------------
// Kit: the locker, the lamp room's issue, drops

export function makeKit(s: DeepState, key: string): KitPiece {
  const def = KIT_BY_KEY[key]!;
  const p: KitPiece = { id: `${key}-${s.nextKit++}`, name: def.name, place: def.place, grade: def.grade, rule: def.rule, data: { ...def.data, key } };
  if (def.registered) p.registered = true;
  return p;
}
export function fittedKit(ctx: Ctx): KitPiece[] { const s = slice(ctx); return ctx.state.player.kit.filter((k) => s.fitted.includes(k.id)); }
/** What the lamp room issues for a descent, from the kit that is fitted. */
export function lampRoom(ctx: Ctx): Issue {
  const out: Issue = { lamp: "stores", lampName: "a lamp-room loan (stores lamp)", reach: 0, weld: 0, fusee: 0, cells: TUNE.cells, flags: {} };
  for (const k of fittedKit(ctx)) {
    for (const [key, v] of Object.entries(k.data ?? {})) {
      if (key === "lamp") { out.lamp = v as Issue["lamp"]; out.lampName = k.name; }
      else if (key === "reach") out.reach += Number(v);
      else if (key === "weld") out.weld += Number(v);
      else if (key === "fusee") out.fusee += Number(v);
      else if (key === "cells") out.cells += Number(v);
      else if (typeof v === "number") out.flags[key] = (out.flags[key] ?? 0) + v;
    }
  }
  out.cells = Math.max(8, out.cells);
  return out;
}
export function fit(ctx: Ctx, id: string): string | null {
  const s = slice(ctx); const k = ctx.state.player.kit.find((x) => x.id === id);
  if (!k) return "No such piece in the locker.";
  if (s.descent) return "The locker is at the pit top. You are below.";
  if (s.fitted.includes(id)) return null;
  const holds = PLACES.find((p) => p.place === k.place)!.holds;
  const same = fittedKit(ctx).filter((x) => x.place === k.place);
  if (same.length >= holds) {
    if (holds > 1) return `All ${holds} ${k.place} places are taken. Unfit one first.`;
    s.fitted = s.fitted.filter((f) => f !== same[0]!.id);
  }
  s.fitted.push(id);
  return null;
}
export function unfit(ctx: Ctx, id: string): string | null {
  const s = slice(ctx);
  if (s.descent) return "The locker is at the pit top. You are below.";
  s.fitted = s.fitted.filter((f) => f !== id);
  return null;
}
/**
 * Brass a piece breaks for. Stores issue that was issued or bought (the lamp room's, the pit-top hatch's, the town's
 * Stores hatch's for credits) goes back to the stores for nothing: only Stores issue found below breaks for brass.
 * Otherwise credits bought at the town's hatch would turn into brass, which crosses the Audit.
 */
export function breakValue(k: KitPiece): number {
  return k.grade === "Stores issue" && k.data?.found !== "below" ? 0 : BREAK_BRASS[k.grade];
}
export function breakForBrass(ctx: Ctx, id: string): string | null {
  const s = slice(ctx); const p = ctx.state.player; const k = p.kit.find((x) => x.id === id);
  if (!k) return "No such piece in the locker.";
  if (s.descent) return "The locker is at the pit top. You are below.";
  if (k.registered) return "A Registered piece is the Company's. It cannot be broken.";
  p.kit = p.kit.filter((x) => x.id !== id); s.fitted = s.fitted.filter((f) => f !== id);
  p.brass += breakValue(k);
  return null;
}
/** Stores issue pieces the hatch will part with, with the price in brass and whether the player's pit check is stamped for them. */
export function storesList(ctx: Ctx): { def: KitDef; price: number; ok: boolean; why: string }[] {
  const s = slice(ctx); const p = ctx.state.player;
  return KIT.filter((k) => k.stores).map((def) => {
    const [price, stamp] = def.stores!;
    let why = "";
    if (s.below.length < stamp) why = `Wants a pit check stamped below ${HORIZONS[stamp - 1]!.name}.`;
    else if (p.brass < price) why = `Short of brass: ${price} wanted.`;
    else if (p.kit.length >= LOCKER_HOLDS) why = "The locker is full.";
    return { def, price, ok: !why, why };
  });
}
export function drawFromStores(ctx: Ctx, key: string): string | null {
  const row = storesList(ctx).find((r) => r.def.key === key);
  if (!row) return "Stores do not issue that.";
  if (!row.ok) return row.why;
  ctx.state.player.brass -= row.price;
  ctx.state.player.kit.push(makeKit(slice(ctx), key));
  ctx.emit(EV.wantMet, { who: "you", id: wantKit(key) });
  return null;
}
function rollKit(s: DeepState, rnd: () => number, level: number, atLeast = 0): KitPiece {
  const w = DROP_WEIGHTS[horizonOf(level).n - 1]!;
  let r = rnd() * (w[0] + w[1] + w[2]), g = 0;
  while (g < 2 && r >= w[g]!) { r -= w[g]!; g++; }
  g = Math.max(g, atLeast);
  let pool = KIT.filter((k) => k.drops && k.grade === GRADES[g]);
  if (!pool.length) pool = KIT.filter((k) => k.drops);
  const k = makeKit(s, pick(rnd, pool).key);
  // Found below: Stores issue so found breaks for brass (breakValue). A string, so the lamp room reads no flag from it.
  k.data = { ...k.data, found: "below" };
  return k;
}
function issueStartingKit(ctx: Ctx): void {
  const s = slice(ctx);
  if (s.issued) return;
  s.issued = true;
  for (const key of ["stores-lamp", "pea-whistle", "weld-gun", "fusee"]) {
    const k = makeKit(s, key); ctx.state.player.kit.push(k); s.fitted.push(k.id);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Old hands and their hatches

/** While only the Old Stores are open, both their hatches stand open. After that one hatch in each open horizon, taken in turn by the week. */
export function openHatches(ctx: Ctx): OldHand[] {
  const week = ctx.week();
  const ok = OLD_HANDS.filter((h) => horizonOf(h.level).opensWeek <= week);
  if (ok.every((h) => horizonOf(h.level).n === 1)) return ok;
  const out: OldHand[] = [];
  for (const H of HORIZONS) {
    const hands = ok.filter((h) => horizonOf(h.level).n === H.n);
    if (hands.length) out.push(hands[week % hands.length]!);
  }
  return out;
}
export function hatchOpen(ctx: Ctx, id: string): boolean { return openHatches(ctx).some((h) => h.id === id); }
/** Closed for the week once anyone has closed its job. */
export function jobDoneThisWeek(ctx: Ctx, id: string): boolean {
  const at = slice(ctx).jobsDone[id];
  return at !== undefined && ctx.week(at) === ctx.week();
}
export function weighbridgeWeight(ctx: Ctx): number { return 4 + (hashStr(`${ctx.state.seed}:${ctx.state.clock.era}:${ctx.week()}:weigh`) % 4); }
function closeJob(ctx: Ctx, hand: OldHand, who: string): void {
  const s = slice(ctx); const name = ctx.resident(who)?.name ?? playerName(ctx); const until = ctx.state.clock.shift + 21;
  s.jobsDone[hand.id] = ctx.state.clock.shift; s.hatchBy[hand.id] = name;
  const cause = `${hand.name}, brought up by ${name}`;
  let effect = "";
  if (hand.id === "lampman") { ctx.setMod(MOD.lamp, 1, cause, until); effect = "every lamp sees one spot farther for a week"; }
  else if (hand.id === "checkweigher") { ctx.setMod("deep.salvage", 1.1, cause, until); ctx.state.flags["hatch.weighOffice"] = until; effect = "salvage is weighed true for a week, a tenth more at the pit top"; }
  else if (hand.id === "urn") { ctx.setMod("deep.checkOff", 3, cause, until); ctx.state.flags["hatch.canteen"] = until; effect = "the ride down costs 3 charge less for a week"; }
  else if (hand.id === "tallyclerk") { ctx.state.flags["hatch.registerDesk"] = until; effect = "the Register keeps a page for every resident this week"; }
  else if (hand.id === "gaugeman") { ctx.setMod("deep.tideNotch", 1, cause, until); ctx.state.flags["hatch.tideOffice"] = until; effect = "the tide table is corrected for a week, low water one shift more in three on Levels 4 to 6"; }
  else if (hand.id === "dialler") { ctx.setMod("deep.planKept", 1, cause, until); ctx.state.flags["hatch.surveyOffice"] = until; effect = "the survey office keeps a plan of the Old Workings for a week"; }
  else if (hand.id === "signwriter") {
    ctx.state.flags["hatch.paintShop"] = until; effect = "the road on Level 1 is named and painted";
    if (who === "you") { s.named = `${name.toUpperCase()}'S ROAD`; }
    ctx.enter(`Named a road on Level 1 at the paint shop`, name, { place: "deep" });
  }
  ctx.notice(`${hand.hatch} is open. ${hand.name} was brought up by ${name}: ${effect}.`, { cause: name, place: "deep", kind: "board" });
  ctx.emit(EV.oldHand, { who, id: hand.id });
}

// ---------------------------------------------------------------------------------------------------------------------
// What stands on a level for this descent

function unitsAt(ctx: Ctx, rnd: () => number, level: number, chamber: number, idx: number, single: boolean): UnitSpec[] {
  // Two units stand two classes under one; below Class C there is no room under, so the shallow levels post one.
  const two = !single && idx >= 2 && rnd() < 0.3;
  const mk = (i: number, bump: number): UnitSpec => {
    const kind = pick(rnd, KINDS); const grade = CLASSES[clamp(idx + bump, 0, CLASSES.length - 1)]!;
    return { id: `u${chamber}-${i}`, kind, grade, name: `Class ${grade} ${kind}` };
  };
  return two ? [mk(0, -2), mk(1, -2)] : [mk(0, 0)];
}
function dress(ctx: Ctx, d: { seed: number; dropped: UnitSpec[]; issue: Issue }, level: number): Visit {
  const s = slice(ctx); const plan = planOf(ctx, level);
  const rnd = mulberry(hashStr(`dress:${d.seed}:${level}`));
  const base = classIndex(ctx, level);
  const v: Visit = { level, at: plan.foot, seen: [], faces: {}, ambush: [], tins: {}, locked: [], mended: [], worst: -1 };
  const guards: number[] = [];
  // What the town's counts have done to this horizon. The dice are thrown the same either way, so a plan keeps its other furniture.
  const Hn = horizonOf(level).n; const quiet = quietIn(ctx, Hn); const noBoss = noBossIn(ctx, Hn);
  for (const c of plan.chambers) {
    if (c.kind === "face") {
      const onRoad = plan.routeFaces.includes(c.id);
      if (!onRoad) guards.push(c.id);
      const first = level === 1 && c.id === plan.routeFaces[0];
      v.faces[c.id] = { units: unitsAt(ctx, rnd, level, c.id, base + (!onRoad && rnd() < 0.5 ? 1 : 0), first), role: "units", name: "", done: quiet ? 2 : 0, open: false, attempts: 0 };
      // A player who has fought no face finds the Ganger at the first one on the road. The dice above are thrown all the same.
      if (first && !s.taught) v.faces[c.id]!.units = [{ id: `u${c.id}-0`, kind: GANGER.kind, grade: GANGER.grade, name: GANGER.name }];
    } else if (c.kind === "boss") {
      const b = bossOn(level)!; const grade = CLASSES[clamp(base + 3, 0, 8)]!;
      v.faces[c.id] = { units: [{ id: `boss${level}`, kind: b.kind, grade, name: b.name }], role: "boss", name: b.name, done: noBoss ? 2 : 0, open: houseOpen(ctx, b.horizon), attempts: 0 };
    } else if (c.kind === "office") {
      const o = officialOn(level)!; const grade = CLASSES[clamp(base + 2, 0, 8)]!;
      const relief = reliefOn(ctx, level); const name = relief ? `RELIEF ${o.title.toUpperCase()}` : o.name;
      v.faces[c.id] = { units: [{ id: `off${level}`, kind: relief ? reliefKind(o.kind) : o.kind, grade, name }], role: "official", name, done: s.beaten.officials.includes(level) ? 1 : 0, open: false, attempts: 0 };
    } else if (c.kind === "passage") {
      const dead = c.ways.length === 1;
      if (level >= 2 && rnd() < Math.min(0.2, 0.02 * level)) { if (!quiet) v.ambush.push(c.id); }
      // The Old Workings' dead ends all hold a tin, and a fuller one: what the dark is searched for.
      else if (dead && rnd() < (Hn === 4 ? 1 : 0.5)) v.tins[c.id] = 1 + Math.floor(rnd() * Hn) + (Hn === 4 ? 2 : 0);
    } else if (c.kind === "cache") {
      // The Master's crib in the Hot End is always locked: a weld charge or the pass-key.
      if ((rnd() < 0.3 || (Hn === 3 && plan.named === c.id)) && !quiet) v.locked.push(c.id);
    }
  }
  // Named strays. A woken one that is on this level has the first claim on a face off the road.
  const spot = () => guards.shift() ?? plan.routeFaces[1]!;
  const woken = ctx.state.strays.find((x) => x.level === level);
  if (woken) {
    v.faces[spot()] = { units: [{ id: `stray-${hashStr(woken.name)}`, kind: woken.kind, grade: woken.grade, name: woken.name }], role: "woken", name: woken.name, done: 0, open: false, attempts: 0 };
  } else if (level >= 2 && rnd() < (straysWalk(ctx) ? 0.24 : 0.12)) {
    const names = STRAY_NAMES.filter((nm) => !ctx.state.strays.some((x) => x.name === nm) && !s.beaten.strays.includes(nm));
    if (names.length) {
      const name = pick(rnd, names); const grade = CLASSES[clamp(base + 1, 0, 8)]!;
      v.faces[spot()] = { units: [{ id: `stray-${hashStr(name)}`, kind: pick(rnd, KINDS), grade, name }], role: "stray", name, done: 0, open: false, attempts: 0 };
    }
  }
  // Anything dropped down a pit on the level above is waiting at the first face on the road.
  const first = v.faces[plan.routeFaces[0]!];
  while (first && d.dropped.length && first.units.length < 2 && first.role === "units") first.units.push({ ...d.dropped.shift()!, id: `u${plan.routeFaces[0]}-d${first.units.length}` });
  d.dropped.length = 0;
  if (d.issue.flags.canary) {
    let worst = -1, wi = -1;
    for (const [id, f] of Object.entries(v.faces)) {
      const top = Math.max(...f.units.map((u) => CLASSES.indexOf(u.grade))) + (f.units.length > 1 ? 1 : 0);
      if (f.done === 0 && top > wi) { wi = top; worst = Number(id); }
    }
    v.worst = worst;
  }
  return v;
}

// ---------------------------------------------------------------------------------------------------------------------
// The cage

/** True when the player has already taken this shift's ride at no charge. Without it a notice was good for any number of descents. */
export function freeRideUsed(ctx: Ctx): boolean { return slice(ctx).freeRode === ctx.state.clock.shift; }
/** Charge for the ride: the cage to a level. A cage free by notice takes none, once a shift. */
export function descentCost(ctx: Ctx, level: number): number {
  if (freeCageLevels(ctx).includes(level) && !freeRideUsed(ctx)) return 0;
  const issue = lampRoom(ctx);
  return Math.max(1, TUNE.check + (issue.flags.check ?? 0) - Math.round(ctx.mod("deep.checkOff", 0))) + (level - 1) * TUNE.ridePerLevel;
}
/** Credits for the winder's check (visit.md): 40 cr, half when a booked neighbour rides with you, nothing on a free cage. */
export function checkCredits(ctx: Ctx, level: number): number {
  if (freeCageLevels(ctx).includes(level) && !freeRideUsed(ctx)) return 0;
  return sharedRide(ctx) ? Math.ceil(TUNE.checkCr * CAGE_SHARED_CHECK) : TUNE.checkCr;
}

/** The shed's machine, if the person keeps one (the yard's). It may go below in place of the bench machine. */
export function shedMachine(ctx: Ctx): { name: string; kind: string } | null {
  const l = ctx.state.places.lines as { shed?: { name?: unknown; kind?: unknown } | null } | undefined;
  const sh = l && typeof l === "object" ? l.shed : null;
  return sh && typeof sh.name === "string" && typeof sh.kind === "string" ? { name: sh.name, kind: sh.kind } : null;
}
/**
 * Why a resident's next box cannot be spent below, or null. A machine does one job a shift (visit.md): one visit below a
 * box, none in a box spent in the Offices, and a hearing's box is the hearing's.
 */
export function boxBarred(ctx: Ctx, held: Posting | null, at: number, machine: string): string | null {
  const when = ctx.when(at - absWhistle(ctx, 0)).replace(/^Era \d+, Week \d+, /, "");
  if (held?.kind === "hearing") return `${machine} is entered at a hearing at ${when}. That box is the hearing's.`;
  if (held?.kind === "below") return `The ${when} box is spent below already. One visit below a box: the next box opens at the whistle.`;
  if (held?.kind === "offices") return `The ${when} box is spent in the Offices. A machine does one job a shift.`;
  return null;
}
/**
 * What a visit below does to the day sheet: it takes the next box (visit.md), whatever posting was in it, and the
 * posting is given up. The shed's machine is an alternate: with `shed` it rides in the bench machine's place, and the
 * box is spent below just the same. A box already spent below, in the Offices or at a hearing is not taken.
 */
export function belowPlan(ctx: Ctx, opts: { shed?: boolean } = {}): { at: number; held: Posting | null; machine: { name: string; kind: string }; shed: boolean; why: string | null } {
  const at = ctx.boxes()[0]!; const held = ctx.posting("you", at); const shed = opts.shed ? shedMachine(ctx) : null; const bot = ctx.state.player.bot;
  const machine = shed ?? bot;
  return { at, held, machine, shed: !!shed, why: boxBarred(ctx, held, at, bot.name) };
}
/** The machine in the cab on this descent (or the one that would go now). */
export function machineOf(ctx: Ctx): { name: string; kind: string; build?: unknown } {
  const d = slice(ctx).descent;
  return d?.machine ?? ctx.state.player.bot;
}
export const machineName = (ctx: Ctx) => machineOf(ctx).name;
/** Levels the cage will take the player to now. */
export function cageStops(ctx: Ctx): number[] {
  const s = slice(ctx); const free = freeCageLevels(ctx);
  const out: number[] = [];
  const rope = 1 + ropeWalk(ctx);
  for (let l = 1; l <= LEVELS; l++) if (horizonOpen(ctx, l) && (l <= rope || s.insets.includes(l) || free.includes(l) || expressTo(ctx, l))) out.push(l);
  return out;
}
export function canStart(ctx: Ctx, level: number, opts: { shed?: boolean } = {}): string | null {
  const s = slice(ctx);
  if (s.descent) return "You are below already.";
  if (level < 1 || level > LEVELS) return "The plans stop at Level 12.";
  if (!horizonOpen(ctx, level)) return `${horizonOf(level).name} are sealed until Week ${horizonOf(level).opensWeek}.`;
  if (!cageStops(ctx).includes(level)) return `The cage does not stop at Level ${level} for you until you have thrown its inset switch.`;
  const cost = descentCost(ctx, level);
  if (ctx.state.player.charge < cost) return `Short of charge: the ride wants ${cost}.`;
  const cr = checkCredits(ctx, level);
  if (ctx.state.player.credits < cr) return `Short of credits: the winder's check is ${cr} cr.`;
  if (opts.shed && !shedMachine(ctx)) return "There is no machine in the shed.";
  return belowPlan(ctx, opts).why;
}
/**
 * The ride down, on the person's press. `shed`: the shed's machine rides in the bench machine's place. `free` is for
 * set pieces and checks only: no charge, no check, and a box that is barred is left as it is.
 */
export function startDescent(ctx: Ctx, level: number, opts: { free?: boolean; shed?: boolean } = {}): string | null {
  const s = slice(ctx);
  if (!opts.free) {
    const why = canStart(ctx, level, opts);
    if (why) return why;
  } else if (s.descent) return "You are below already.";
  const cost = opts.free ? 0 : descentCost(ctx, level);
  const cr = opts.free ? 0 : checkCredits(ctx, level);
  const booked = opts.free ? null : cageToday(ctx);
  const box = belowPlan(ctx, opts);
  if (cost && !ctx.spendCharge(cost, "the ride below")) return `Short of charge: the ride wants ${cost}.`;
  if (cr && !ctx.spendCredits(cr, "the winder's check")) { ctx.state.player.charge += cost; return `Short of credits: the winder's check is ${cr} cr.`; }
  if (!opts.free && cost === 0) s.freeRode = ctx.state.clock.shift;
  // A place booked in the cage at this whistle: the person rides with the one who came, or alone and says so.
  // The person pays half here when the mate came (checkCredits); settleCage gives the mate their half back.
  if (booked) {
    booked.booking.used = true;
    // The rule this bends: an understudy acts only at a whistle. A booked rider acts with the person within the shift it
    // looked in at: it waited at the cage from that whistle (waitForYou), rides down now on the person's press, and its
    // machine fights beside the person's at every face of this descent.
    if (booked.came) {
      delete booked.booking.wait;
      const row = s.belowNow.find((x) => x.who === booked.mate);
      if (row) { row.level = level; row.note = `working Level ${level}`; }
    }
    const went = booked.came ? ["you", booked.mate] : ["you"];
    // Paid as if alone: settleCage halves what is said and hands back; the person's half was taken off at the press.
    settleCage(ctx, booked.booking, went, { you: booked.came ? cr * 2 : cr, [booked.mate]: booked.paid });
  }
  // The visit takes the next box on the day sheet, whichever machine rides: one job a shift.
  let gaveUp: Posting | undefined;
  if (!box.why) gaveUp = ctx.post("you", box.at, { kind: "below", by: "deep", label: `below, Level ${level}${box.shed ? `, ${box.machine.name}` : ""}` }, { force: true }).displaced;
  const issue = lampRoom(ctx);
  const id = s.nextDescent++;
  const seed = ctx.seedFor(`deep.descent.${id}`);
  const base = { seed, dropped: [] as UnitSpec[], issue };
  const d: Descent = {
    id, seed, startLevel: level, level, deepest: level, visit: dress(ctx, base, level),
    cells: issue.cells, cellsMax: issue.cells, condition: 1, tools: { weld: issue.weld, fusee: issue.fusee }, issue,
    carried: emptyCarry(), banked: emptyCarry(), used: {}, job: {}, dropped: [], pending: null, facesWon: 0, turns: 0, charge: cost, log: [],
    ...(box.shed ? { machine: { name: box.machine.name, kind: box.machine.kind } } : {}),
  };
  s.descent = d; s.stats.descents++;
  const plan = planOf(ctx, level);
  const boxAt = ctx.when(box.at - absWhistle(ctx, 0)).replace(/^Era \d+, Week \d+, /, "");
  say(d, `${ctx.when()}. The cage down to Level ${level}, ${horizonOf(level).name}. Inhabitants posted at Class ${classOf(ctx, level)}.`);
  if (box.shed) say(d, `The shed's ${box.machine.name} goes below in place of ${ctx.state.player.bot.name}, which stands idle in the yard.`);
  if (gaveUp && gaveUp.kind !== "below") say(d, `The visit takes your ${boxAt} box: ${gaveUp.label} is given up.`);
  if (booked?.came) {
    d.mate = { id: booked.mate, name: booked.name, level, machine: machineFor(ctx, booked.mate), condition: 1, faces: 0, took: 0 };
    say(d, `${booked.name} rides the cage with you, as booked: a second lamp in the cage, and one winder's check for the two of you, half each. ${booked.name}'s ${d.mate.machine.name} goes with yours and fights beside it at every face.`);
  } else if (booked) say(d, `${booked.name} did not come to the cage for the place booked with you. You ride alone, on the full check.`);
  landOn(ctx, d, s.insets.includes(level) ? plan.inset : plan.foot);
  return null;
}
/** Arrive on a level (by the cage or the shaft): note the horizon, set the cab down. */
function landOn(ctx: Ctx, d: Descent, chamber: number): void {
  const s = slice(ctx);
  // Every horizon above is stamped, so that a cage running express to a lower horizon stamps the ones it rode past.
  for (let under = 1; under < horizonOf(d.level).n; under++) {
    if (s.below.includes(under)) continue;
    s.below.push(under);
    say(d, `Below ${HORIZONS[under - 1]!.name.replace(/^The /, "the ")} for the first time. Your pit check is stamped.`);
    ctx.emit(EV.horizon, { who: "you", horizon: under, entered: under + 1, level: d.level });
  }
  d.deepest = Math.max(d.deepest, d.level); s.stats.deepest = Math.max(s.stats.deepest, d.level);
  arrive(ctx, d, chamber, true);
}
function chartIt(s: DeepState, level: number, chamber: number): void {
  const list = (s.chart[level] ??= []);
  if (!list.includes(chamber)) list.push(chamber);
}
function arrive(ctx: Ctx, d: Descent, chamber: number, quiet = false): void {
  const s = slice(ctx); const plan = planOf(ctx, d.level); const c = plan.chambers[chamber]!; const v = d.visit;
  // The Hot End's rule: hot plate takes condition every time it is crossed, and double when the cab came off hot plate on to it.
  const from = plan.chambers[v.at]; const cameHot = !!from && from.id !== chamber && hotNow(v, from);
  const crossed = !from || from.id !== chamber || !v.seen.includes(chamber);
  v.at = chamber;
  const firstTime = !v.seen.includes(chamber);
  if (firstTime) v.seen.push(chamber);
  chartIt(s, d.level, chamber);
  if (hotNow(v, c) && crossed && !d.issue.flags.grit) {
    const take = hotTake(ctx) * (cameHot ? 2 : 1);
    d.condition = Math.max(0.01, d.condition - take);
    say(d, `Hot plate in the ${c.name}${cameHot ? ", and no cool floor since the last" : ""}: ${pct(take)} off the machine.`);
  } else if (!quiet) say(d, `Into ${/^(the|No\.|Refuge)/.test(c.name) ? c.name : `the ${c.name}`}.`);
  const tin = v.tins[chamber];
  if (tin && firstTime) { d.carried.brass += tin; delete v.tins[chamber]; say(d, `A tally tin on a ledge: ${plural(tin, "brass tally", "brass tallies")}.`); }
  if (c.kind === "gate" && firstTime) {
    ctx.enter("Reached No. 1 Gate", playerName(ctx), { place: "deep" });
    if (d.mate) ctx.enter("Reached No. 1 Gate", d.mate.name, { place: "deep" });
    say(d, "No. 1 Gate. The plans stop here.");
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Moving, and what the lamp shows

/** True while the sluice is worked on the level the cab is on. */
export function sluiceWorked(ctx: Ctx, level: number): boolean { const d = slice(ctx).descent; return !!d && d.level === level && !!d.visit.sluice; }
/** A roadway under water: a low gallery with the tide in and the sluice shut, or a refuge road while the sluice is worked. */
export function wetShut(ctx: Ctx, plan: Plan, a: number, b: number): boolean {
  const k = edgeKey(a, b); const worked = sluiceWorked(ctx, plan.level);
  if (worked && plan.flood.includes(k)) return true;
  return plan.wet.includes(k) && !tideLow(ctx, plan.level) && !worked;
}
/** A roadway shut by a fall of roof on this visit (the Old Workings, where the props were knocked out). */
export function fallShut(ctx: Ctx, a: number, b: number): boolean { return (slice(ctx).descent?.visit.fallen ?? []).includes(edgeKey(a, b)); }
export function canMove(ctx: Ctx, to: number): string | null {
  const d = slice(ctx).descent;
  if (!d) return "You are at the pit top.";
  if (d.pending) return "There is a face to settle first.";
  const plan = planOf(ctx, d.level); const here = plan.chambers[d.visit.at]!;
  if (!here.ways.includes(to)) return "No roadway from here to there.";
  if (wetShut(ctx, plan, here.id, to)) return plan.flood.includes(edgeKey(here.id, to)) ? "That road is under water while the sluice is worked. Shut the sluice at the shaft foot or the inset." : "That gallery is under water until low tide, or until the sluice is worked.";
  if (fallShut(ctx, here.id, to)) return "The roof is down on that road.";
  if (d.cells <= 0) return "The cab's cells are flat. Signal the winder.";
  return null;
}
export type MoveResult = { ok: false; why: string } | { ok: true; what: "moved" | "threshold" | "ambush" };
/** Enter a neighbouring chamber. A face stops the cab at its threshold; an ambush does not ask. */
export function move(ctx: Ctx, to: number): MoveResult {
  const why = canMove(ctx, to);
  if (why) return { ok: false, why };
  const d = slice(ctx).descent!; const v = d.visit;
  d.cells -= 1; d.turns += 1;
  const amb = v.ambush.indexOf(to);
  if (amb >= 0) {
    v.ambush.splice(amb, 1);
    const rnd = mulberry(hashStr(`ambush:${d.seed}:${d.level}:${to}`));
    v.faces[to] = { units: unitsAt(ctx, rnd, d.level, to, classIndex(ctx, d.level), true), role: "ambush", name: "", done: 0, open: false, attempts: 0 };
  }
  const f = v.faces[to];
  if (f && f.done === 0) {
    // The Ganger stands at whichever face a new player comes to first: if that is not where it was posted, they change places.
    if (!slice(ctx).taught && f.role === "units" && !isGanger(f)) {
      const other = Object.values(v.faces).find((x) => isGanger(x) && x.done === 0);
      if (other) { const mine = f.units; f.units = other.units.map((u) => ({ ...u, id: `u${to}-0` })); other.units = mine; }
    }
    f.attempts += 1;
    d.pending = { chamber: to, seed: hashStr(`face:${d.seed}:${d.level}:${to}:${f.attempts}`) % 1_000_000, ambush: f.role === "ambush" };
    chartIt(slice(ctx), d.level, to);
    if (f.role === "ambush") say(d, `Ambush in the ${planOf(ctx, d.level).chambers[to]!.name}: ${unitsText(f)} out of the dark.`);
    return { ok: true, what: f.role === "ambush" ? "ambush" : "threshold" };
  }
  arrive(ctx, d, to);
  return { ok: true, what: "moved" };
}
export function unitsText(f: FaceSt): string {
  if (isGanger(f)) return `${GANGER.name}, Class ${f.units[0]!.grade} ${f.units[0]!.kind}`;
  if (f.role === "units" || f.role === "ambush") return f.units.map((u) => u.name).join(" and ");
  return `${f.name}, Class ${f.units[0]!.grade} ${f.units[0]!.kind}`;
}
export interface Sight { charted: Set<number>; frontier: Set<number>; lit: Set<number>; reach: number }
export function sight(ctx: Ctx): Sight {
  const s = slice(ctx); const d = s.descent!; const plan = planOf(ctx, d.level);
  // The Old Workings' rule: no plan is kept. The chart there is what this descent has seen and nothing from before.
  // (THE DIALLER's job, closed, has the survey office keep one for a week.) A face the cab stands at the threshold of is seen.
  const sv = s.survey?.[d.level];
  const kept = horizonOf(d.level).n === 4 && !planKept(ctx) ? (sv && sv.week === ctx.week() ? sv.ids : []) : s.chart[d.level] ?? [];
  const charted = new Set<number>([...kept, ...d.visit.seen, ...(d.pending ? [d.pending.chamber] : [])].filter((id) => id >= 0 && id < plan.chambers.length));
  const frontier = new Set<number>();
  for (const id of charted) for (const w of plan.chambers[id]!.ways) if (!charted.has(w)) frontier.add(w);
  const r = reach(ctx, d); const lit = new Set<number>([d.visit.at]);
  let ring = [d.visit.at];
  for (let i = 0; i < r; i++) {
    const next: number[] = [];
    for (const a of ring) for (const b of plan.chambers[a]!.ways) if (!lit.has(b)) { lit.add(b); next.push(b); }
    ring = next;
  }
  for (const id of lit) if (!charted.has(id)) frontier.add(id);
  return { charted, frontier, lit, reach: r };
}
/** What comes through the doorway of a chamber the lamp has not reached. */
export function tellsFor(ctx: Ctx, chamber: number): string {
  const d = slice(ctx).descent!; const plan = planOf(ctx, d.level); const c = plan.chambers[chamber]!;
  if (horizonOf(d.level).n === 4 && !plan.chambers[d.visit.at]!.ways.includes(chamber)) return "dark";
  const f = d.visit.faces[chamber];
  let t = TELLS[c.kind] ?? "quiet";
  if (f && (f.role === "stray" || f.role === "woken") && f.done === 0) t = "scratches, a plate on the lintel";
  else if (d.visit.ambush.includes(chamber)) t = "score marks";
  else if (c.kind === "hatch") t = hatchOpen(ctx, OLD_HANDS.find((h) => h.level === d.level)?.id ?? "") ? "a lit hatch" : "a shut hatch";
  if (hotNow(d.visit, c)) t += ", warm";
  if (c.ways.some((w) => plan.wet.includes(edgeKey(chamber, w)))) t += ", damp";
  return t;
}

// ---------------------------------------------------------------------------------------------------------------------
// At a face

export function playerFighter(ctx: Ctx): Fighter {
  const bot = machineOf(ctx);
  const kind = (KINDS as string[]).includes(bot.kind) ? (bot.kind as Kind) : "saw";
  const f = ctx.engine.stock(kind, { id: "you-bot", name: bot.name, owner: "you" });
  if (bot.build !== undefined && bot.build !== null) f.build = bot.build;
  return f;
}
export function pendingFace(ctx: Ctx): { face: FaceSt; chamber: Chamber; named: boolean } | null {
  const d = slice(ctx).descent;
  if (!d?.pending) return null;
  const face = d.visit.faces[d.pending.chamber];
  if (!face) return null;
  return { face, chamber: planOf(ctx, d.level).chambers[d.pending.chamber]!, named: face.role !== "units" && face.role !== "ambush" };
}
/** What a won face pays, said before the machine goes in. */
export function facePays(ctx: Ctx, f: FaceSt, level: number): string {
  const each = salvageFor(ctx, level);
  if (f.role === "official") return `About ${deepSum(level, 120)} cr of salvage, ${5 + level} brass, a ${deskGrade(level)} piece from his desk and his key.`;
  if (f.role === "boss") return slice(ctx).beaten.bosses.includes(horizonOf(level).n)
    ? `He has been beaten by you this era: ${deepSum(level, 60)} cr of salvage, no more.`
    : `About ${deepSum(level, 200)} cr of salvage, ${10 + level} brass, the horizon's Registered piece, and ${mainOn(level)?.house ?? "the main's house"} stands open.`;
  if (f.role === "woken") { const st = ctx.state.strays.find((x) => x.name === f.name); return `The bounty of ${st?.bounty ?? 0} cr and what it has eaten.`; }
  if (f.role === "stray") return `About ${deepSum(level, 60)} cr of salvage and 3 brass for its plate. Leave it once met and it is woken.`;
  const d = slice(ctx).descent; const at = d?.pending ? planOf(ctx, level).chambers[d.pending.chamber] : undefined; const hot = !!d && !!at && hotNow(d.visit, at);
  return `About ${Math.round(each * (hot ? TUNE.hotFace : 1))} cr of salvage a unit beaten on the floor${hot ? " (on hot plate: half as much again)" : ""}, ${brassFor(level)} brass, and a chance of kit. A unit sent down the pit pays ${level <= PIT_BRASS_TO_LEVEL ? `no salvage, only the ${brassFor(level)} brass,` : "nothing"} and turns up a level lower.`;
}
export function fitForFace(d: Descent): boolean { return d.condition >= TUNE.unfit; }
/** Is the neighbour's machine fit to go in beside the person's at the next face? */
export function mateFights(d: Descent): boolean { return !!d.mate && (d.mate.condition ?? 1) >= TUNE.unfit; }
/** The neighbour's machine as a face fights it: its keeper's stock build, or what its keeper fitted at the bench. */
export function mateFighter(ctx: Ctx, m: Mate): Fighter {
  const mm = m.machine ?? machineFor(ctx, m.id);
  const kind = (KINDS as string[]).includes(mm.kind) ? (mm.kind as Kind) : "saw";
  const f = ctx.engine.stock(kind, { id: `mate-${m.id}`, name: mm.name, owner: m.id });
  // A printed pattern the neighbour fitted at the bench goes below with the machine (machineFor reads it from the yard).
  const b = patternBuild(m.machine ? machineFor(ctx, m.id) : mm, kind);
  if (b) f.build = b;
  return f;
}
export function faceConfig(ctx: Ctx): FaceConfig | null {
  const d = slice(ctx).descent; const p = pendingFace(ctx);
  if (!d || !p) return null;
  const { face, chamber, named } = p;
  const canWithdraw = face.role !== "ambush" && (named || !!d.issue.flags.withdraw);
  return {
    // A new operator's first face: one refuge, and the face screen says what a beat, the lamp and an order are.
    ...(firstFace(ctx) ? { firstTime: true, refuge: "A" as const } : {}),
    ...(canWithdraw ? {} : { noWithdraw: face.role === "ambush" ? "There is no withdrawing from an ambush: it is between you and the road." : "The winder answers a withdrawal only from a named machine: a stray, a pit official or a post. A signal bell on the line lets you leave any face." }),
    seed: d.pending!.seed,
    title: `Level ${d.level}, ${chamber.name}: ${unitsText(face)}`,
    player: playerFighter(ctx),
    units: face.units.map((u) => ctx.engine.company(u.kind, u.grade, { id: u.id, name: u.name })),
    // A neighbour riding with the person: its own machine on its own card, while it is fit for a face.
    ...(mateFights(d) ? { mates: [mateFighter(ctx, d.mate!)], mateKeepers: [d.mate!.name] } : {}),
    lamp: d.issue.lamp,
    tools: { ...d.tools },
    lampBonus: reach(ctx, d),
    floor: horizonOf(d.level).floor,
    level: d.level,
    canWithdraw,
    // The ticket office's privileges at the face (the Spotter's lamp, the governor), read by key in face/.
    flags: ctx.state.flags,
  };
}
/**
 * Settle a face without an operator: the face the screen would fight, on its floor and with the Company's condition by
 * class, with no order given. A first face is the set piece the machine wins alone (face/lesson.ts). Used headless.
 */
export function autoFace(_engine: Engine, cfg: FaceConfig): FaceOutcome {
  const { ordered: _, ...o } = fightOn(cfg);
  return o;
}
/**
 * For scripts: the face fought by the face check's rule-of-thumb operator from a refuge, as a resident would fight it.
 * `weld` false keeps the weld gun shut (a resident sitting Fitter I, whose practical wants it unused).
 */
export function operatedFace(cfg: FaceConfig, refuge: "A" | "B" = "B", weld = true): FaceOutcome {
  const face = new Face(setupOf(cfg, refuge));
  playOut(face, weld ? ruleOfThumb : { name: "rule of thumb, no weld", pick: (f, last) => { const o = ruleOfThumb.pick(f, last); return o.act === "weld" ? { lamp: o.lamp, act: "wait" } : o; } });
  return face.result(castIds(cfg));
}
/** The screen keeps the refuge and every order in the save as they are given. */
export function keepOrders(ctx: Ctx, refuge: "A" | "B", orders: string[]): void {
  const p = slice(ctx).descent?.pending;
  if (!p || !(p.sent || p.ambush)) return;
  p.refuge = refuge; p.orders = [...orders];
}
/**
 * A begun face the screen is not showing (the page was loaded again, the resident went elsewhere, or the whistle went)
 * is settled where the orders stopped: they are given again in turn and the machine fights the rest alone. A face sent
 * in and never begun stays pending. "alone" when the machine fought on alone, "stood" when the orders had already
 * finished the fight (the result card was up), null when there was nothing to settle.
 */
export function settleLeft(ctx: Ctx): "alone" | "stood" | null {
  const d = slice(ctx).descent; const pend = d?.pending; const cfg = faceConfig(ctx);
  if (!d || !pend?.orders || !cfg) return null;
  const o = fightOn(cfg, pend.refuge, pend.orders);
  const bot = machineName(ctx);
  const alone = o.beats > o.ordered;
  if (alone) say(d, o.ordered ? `You left the refuge after beat ${o.ordered}. ${bot} fought the rest alone.` : `You left the refuge before the first order. ${bot} fought it alone.`);
  const { ordered: _, ...out } = o;
  resolveFace(ctx, out);
  return alone ? "alone" : "stood";
}
/** Salvage rises by horizon: what a face is worth is multiplied below the Old Stores. */
export const depthPay = (level: number) => TUNE.depthPay[horizonOf(level).n - 1] ?? 1;
const salvageFor = (ctx: Ctx, level: number) => Math.round((TUNE.salvageBase + TUNE.salvagePerLevel * level) * depthPay(level) * ctx.mod("deep.salvage", 1) * TUNE.companyPays);
/** A fixed sum (an official's desk, a post, a stray's plate) at this level's depth, at the Company's share. */
export const deepSum = (level: number, cr: number) => Math.round(cr * TUNE.sumScale * depthPay(level) * TUNE.companyPays);
/** The Company's bounty on a woken stray of this class. */
export const strayBounty = (grade: ClassLetter) => Math.round((60 + 20 * CLASSES.indexOf(grade)) * TUNE.companyPays);
/** The least grade of the piece in a pit official's desk: the higher grades are kept below the Old Stores. */
export const deskGrade = (level: number) => GRADES[TUNE.deskGrade[horizonOf(level).n - 1] ?? 1]!;
const brassFor = (level: number) => 1 + Math.floor((level - 1) / 3);

function wake(ctx: Ctx, d: Descent, f: FaceSt): void {
  if (f.role !== "stray" || ctx.state.strays.some((x) => x.name === f.name)) return;
  const u = f.units[0]!; const crewId = ctx.state.player.crewId;
  const st: Stray = { name: f.name, kind: u.kind, grade: u.grade, wokenBy: crewId, level: d.level, hoard: {}, bounty: strayBounty(u.grade) };
  ctx.state.strays.push(st);
  f.role = "woken";
  say(d, `${f.name} is woken. The Company posts a bounty of ${st.bounty} cr.`);
  ctx.notice(`${f.name}, Class ${u.grade} ${u.kind}, is woken on Level ${d.level}. ${playerName(ctx)} of ${ctx.crew(crewId)?.name ?? "the branch"} met it and came away. Bounty ${st.bounty} cr.`, { cause: playerName(ctx), place: "deep", kind: "hooter" });
  ctx.emit(EV.strayWoken, { who: "you", name: f.name, classLetter: u.grade, crewId });
}
function recordOfficial(ctx: Ctx, who: string, level: number): void {
  const o = officialOn(level)!; const name = ctx.resident(who)?.name ?? playerName(ctx);
  ctx.enter(`Beat ${o.name} on Level ${level}`, name, { place: "deep" });
  ctx.notice(`${name} beat ${o.name} on Level ${level}. His lamp goes to the Museum.`, { cause: name, place: "deep", kind: "board" });
  // The event goes out before the count, so the State of the Works has the man's name when the count crosses a share.
  ctx.emit(EV.official, { who, level, name: o.name });
  ctx.count(DEED.official(level), who);
}
function recordBoss(ctx: Ctx, who: string, horizon: number): void {
  const b = BOSSES[horizon - 1]!; const name = ctx.resident(who)?.name ?? playerName(ctx); const m = MAINS[horizon - 1]!;
  ctx.enter(`Beat ${b.name} at the bottom of ${HORIZONS[horizon - 1]!.name}`, name, { place: "deep" });
  ctx.notice(`${name} beat ${b.name} on Level ${b.level}. ${m.house[0]!.toUpperCase()}${m.house.slice(1)} stands open.`, { cause: name, place: "deep", kind: "board" });
  ctx.emit(EV.boss, { who, horizon, name: b.name });
  ctx.count(DEED.boss(horizon), who);
}
function recordInset(ctx: Ctx, who: string, level: number): void {
  const name = ctx.resident(who)?.name ?? playerName(ctx);
  const n = ctx.count(DEED.inset(level), who);
  ctx.enter(`First to throw the inset on Level ${level}`, name, { place: "deep" });
  if (n === 1) ctx.notice(`The inset on Level ${level} is thrown. ${name} of ${ctx.crew(ctx.resident(who)?.crewId ?? "")?.name ?? "the town"} ${name === "you" ? "are" : "is"} first in the town.`, { cause: name, place: "deep", kind: "board" });
  else ctx.notice(`${name} threw the inset on Level ${level}.`, { cause: name, place: "deep" });
  ctx.emit(EV.inset, { who, level });
  ctx.emit(EV.wantMet, { who, id: wantInset(level) });
}

/** Settle the pending face with what happened on the floor. */
export function resolveFace(ctx: Ctx, o: FaceOutcome): void {
  const s = slice(ctx); const d = s.descent; const p = pendingFace(ctx);
  if (!d || !p) return;
  const { face, chamber } = p; const level = d.level; const H = horizonOf(level);
  // The yard keeps the machine's record (works/places/lines/bench.ts): the face goes on it with the yard's note.
  const cfg = faceConfig(ctx);
  if (cfg && o.note) ctx.emit("deep.faceFought", { title: cfg.title, level, seed: cfg.seed, player: cfg.player, units: cfg.units, won: o.won, how: o.how, beats: o.beats, note: o.note });
  // Won, lost or left, the Ganger's fight is the one a new operator is told about. No face after it says it again.
  if (isGanger(face)) s.taught = true;
  const rnd = mulberry(hashStr(`loot:${d.pending!.seed}`));
  d.tools = { weld: clamp(Math.round(o.toolsLeft?.weld ?? d.tools.weld), 0, d.tools.weld), fusee: clamp(Math.round(o.toolsLeft?.fusee ?? d.tools.fusee), 0, d.tools.fusee) };
  const left = clamp(Number.isFinite(o.condition) ? o.condition : 0, 0, 1);
  const wear = (1 - left) * TUNE.wear;
  d.pending = null;
  if (d.job.lampman && wear > 0.2) { d.job.lampman = 0; say(d, "A lamp glass went in that. LAMPMAN No. 3 wants six unbroken: back to the racking."); }

  if (o.won) {
    d.condition = Math.max(0.01, d.condition - wear);
    const pitted = face.units.filter((u) => (o.pitted ?? []).includes(u.id));
    const beaten = face.units.filter((u) => !pitted.includes(u));
    face.done = 1; d.facesWon += 1;
    for (const u of pitted) d.dropped.push(u);
    const where = `the ${chamber.name.replace(/^the /, "")}`;
    if (face.role === "units" || face.role === "ambush") {
      const sal = Math.round(salvageFor(ctx, level) * (hotNow(d.visit, chamber) ? TUNE.hotFace : 1)) * beaten.length;
      d.carried.salvage += sal;
      // A face won by the pit alone pays its brass on the shallowest levels (PIT_BRASS_TO_LEVEL), never salvage.
      const pitBrass = level <= PIT_BRASS_TO_LEVEL;
      const br = beaten.length || pitBrass ? brassFor(level) : 0; d.carried.brass += br;
      const downs = pitted.map((u) => u.name).join(" and ");
      let line = beaten.length
        ? `Won at ${where} in ${plural(o.beats, "beat")}, ${pct(left)} left on the floor. Salvage ${sal} cr, brass ${br}.`
        : `Won at ${where} by the pit in ${plural(o.beats, "beat")}, ${pct(left)} left on the floor. A unit down the trapdoor leaves nothing on the floor to salvage and no plate${pitBrass ? `. On Level ${level} the face's brass is paid all the same: brass ${br}` : ""}.`;
      if (pitted.length) line += ` ${downs} ${pitted.length > 1 ? "are" : "is"} on the level below and will be met there.`;
      if (beaten.length && rnd() < 0.1 + 0.01 * level) { const k = rollKit(s, rnd, level); d.carried.kit.push(k); line += ` In the wreck: ${k.name} (${k.grade}).`; }
      say(d, line);
    } else if (face.role === "official") {
      const first = !s.beaten.officials.includes(level);
      if (first) s.beaten.officials.push(level);
      d.carried.salvage += deepSum(level, 120); d.carried.brass += 5 + level;
      const k = rollKit(s, rnd, level, TUNE.deskGrade[H.n - 1] ?? 1); d.carried.kit.push(k);
      ctx.state.flags[`deep.key.L${level}`] = true;
      say(d, `${face.name} is beaten in ${plural(o.beats, "beat")}. Salvage ${deepSum(level, 120)} cr, brass ${5 + level}, his key, and from his desk: ${k.name} (${k.grade}).`);
      if (first) recordOfficial(ctx, "you", level);
    } else if (face.role === "boss") {
      const first = !s.beaten.bosses.includes(H.n);
      face.open = true;
      if (first) {
        s.beaten.bosses.push(H.n);
        d.carried.salvage += deepSum(level, 200); d.carried.brass += 10 + level;
        const def = KIT.find((k) => k.boss === H.n)!; const k = makeKit(s, def.key); d.carried.kit.push(k);
        say(d, `${face.name} is beaten in ${plural(o.beats, "beat")}. Salvage ${deepSum(level, 200)} cr, brass ${10 + level}, and ${k.name}, Registered. ${mainOn(level)?.house ?? "The house"} is open to you.`);
        recordBoss(ctx, "you", H.n);
      } else { d.carried.salvage += deepSum(level, 60); say(d, `${face.name} is beaten again. Salvage ${deepSum(level, 60)} cr.`); }
    } else if (face.role === "stray") {
      s.beaten.strays.push(face.name);
      d.carried.salvage += deepSum(level, 60); d.carried.brass += 3;
      say(d, `${face.name} is beaten before it was ever woken. Salvage ${deepSum(level, 60)} cr and 3 brass for its plate.`);
    } else if (face.role === "woken") {
      const i = ctx.state.strays.findIndex((x) => x.name === face.name);
      const st = i >= 0 ? ctx.state.strays.splice(i, 1)[0]! : null;
      const got: Carry = { salvage: st?.bounty ?? 0, brass: 0, goods: { ...(st?.hoard ?? {}) }, kit: [] };
      addCarry(d.carried, got);
      s.beaten.strays.push(face.name);
      say(d, `${face.name} is cleared. Bounty and hoard: ${carryText(got)}.`);
      ctx.notice(`${playerName(ctx)} cleared ${face.name} on Level ${level} and took the bounty of ${got.salvage} cr.`, { cause: playerName(ctx), place: "deep", kind: "hooter" });
      ctx.emit(EV.strayCleared, { who: "you", name: face.name });
    }
    mateAfter(ctx, d, o, face, level);
    arrive(ctx, d, chamber.id, true);
    if (!fitForFace(d)) say(d, `${machineName(ctx)} is at ${pct(d.condition)}: not fit for another face until mended.`);
    return;
  }
  mateAfter(ctx, d, o, face, level);
  const lost = o.how === "lost" || (o.how !== "withdrew" && left <= 0);
  if (!lost) {
    d.condition = Math.max(0.01, d.condition - wear);
    say(d, o.how === "withdrew" ? `Withdrew from ${unitsText(face)} with ${pct(left)} left on the floor.` : `The clock ran out against ${unitsText(face)}. The machine came back to the cab.`);
    if (o.how === "withdrew") wake(ctx, d, face);
    return;
  }
  wake(ctx, d, face);
  if (d.issue.flags.cable && !d.used.cable) {
    d.used.cable = 1; d.condition = 0.01;
    say(d, `${machineName(ctx)} was beaten by ${unitsText(face)}. The banksman's cable hauled it back short of wrecked.`);
    endDescent(ctx, "cable");
    return;
  }
  d.condition = 0;
  say(d, `${machineName(ctx)} was wrecked by ${unitsText(face)} at the ${chamber.name.replace(/^the /, "")}.`);
  endDescent(ctx, "wrecked");
}
/**
 * A face fought with a neighbour's machine beside the person's: its wear, and for a face won its own salvage into its
 * keeper's purse at the rate its own descent pays on the level, and the deed entered in its keeper's name as well.
 * The person's pay is what it is alone; brass and kit are the person's.
 */
function mateAfter(ctx: Ctx, d: Descent, o: FaceOutcome, face: FaceSt, level: number): void {
  const m = d.mate; const mc = o.mateCondition?.[0];
  if (!m || mc === undefined) return;
  const mach = m.machine?.name ?? "machine";
  m.condition = Math.max(0.01, (m.condition ?? 1) - (1 - clamp(Number.isFinite(mc) ? mc : 0, 0, 1)) * TUNE.wear);
  m.faces ??= 0; m.took ??= 0;
  const bits: string[] = [];
  if (o.won && o.finishedBy) bits.push(`${machineName(ctx)} was out before the end: ${m.name}'s ${o.finishedBy} finished the face.`);
  if (o.won && ctx.resident(m.id)) {
    const pay = salvageFor(ctx, level);
    ctx.credit(m.id, pay, "salvage from the Deep");
    m.took += pay; m.faces += 1;
    bits.push(`${m.name}'s ${mach} took its own salvage, ${pay} cr, and is at ${pct(m.condition)}.`);
    const pr = (slice(ctx).res[m.id] ??= { insets: [], officials: [], bosses: [], threw: {} });
    pr.officials ??= []; pr.bosses ??= [];
    const H = horizonOf(level).n;
    if (face.role === "official" && !pr.officials.includes(level)) { pr.officials.push(level); recordOfficial(ctx, m.id, level); }
    if (face.role === "boss" && !pr.bosses.includes(H)) { pr.bosses.push(H); recordBoss(ctx, m.id, H); }
  } else bits.push(`${m.name}'s ${mach} is at ${pct(m.condition)}.`);
  if (!mateFights(d)) bits.push(`It is not fit for another face and rides in the cab from here.`);
  say(d, bits.join(" "));
}
/** Threshold choices other than sending the machine in. Each returns a reason when it cannot be done. */
export function standOff(ctx: Ctx): string | null {
  const d = slice(ctx).descent; const p = pendingFace(ctx);
  if (!d || !p) return "No face.";
  if (p.face.role === "ambush") return "It is on you already.";
  d.pending = null; say(d, `Stood off from the ${p.chamber.name.replace(/^the /, "")}.`);
  return null;
}
/** Whether the props may be knocked out at the pending face: the Old Workings, an ordinary face, once a level. Null when they may. */
export function propsWhy(ctx: Ctx): string | null {
  const d = slice(ctx).descent; const p = pendingFace(ctx);
  if (!d || !p) return "No face.";
  if (horizonOf(d.level).n !== 4) return "Only the Old Workings stand on props.";
  if (p.named) return "A named machine is not caught by a fall.";
  if (p.face.role === "ambush") return "It is on you already.";
  if (d.visit.props !== undefined) return "The props have been knocked out once on this level.";
  return null;
}
export function slipPast(ctx: Ctx, how: "fusee" | "shot" | "noentry" | "open" | "props"): string | null {
  const s = slice(ctx); const d = s.descent; const p = pendingFace(ctx);
  if (!d || !p) return "No face.";
  const { face, chamber, named } = p; const where = `the ${chamber.name.replace(/^the /, "")}`;
  if (how === "props") {
    const why = propsWhy(ctx);
    if (why) return why;
    d.visit.props = chamber.id; (d.visit.fallen ??= []).push(edgeKey(d.visit.at, chamber.id));
    face.done = 2; d.pending = null;
    say(d, `The props are knocked out at ${where}. The roof is down on what stood there, nothing can be salvaged from under it, and the road behind the cab is shut.`);
  } else if (how === "open") {
    if (!face.open) return "The post is held.";
    face.done = 2; d.pending = null; say(d, `${face.name} has been beaten once this era and lets the town through to the house.`);
  } else if (how === "fusee") {
    if (named) return "A fusee will not hold a named machine.";
    if (d.tools.fusee < 1) return "No fusee left.";
    d.tools.fusee -= 1; face.done = 2; d.pending = null; say(d, `A fusee into ${where}, and past while it burned. Nothing salvaged.`);
  } else if (how === "shot") {
    if (named) return "The battery is for ordinary faces.";
    if (!d.issue.flags.shot || d.used.shot) return "No charge laid.";
    d.used.shot = 1; face.done = 1; d.pending = null;
    const sal = Math.round(salvageFor(ctx, d.level) * face.units.length / 2); d.carried.salvage += sal;
    say(d, `The roof is down on ${where}. Salvage ${sal} cr from under it.`);
  } else {
    if (face.role === "boss") return "A board does not clear a post that holds a main.";
    if (!d.issue.flags.noentry || d.used.noentry) return "The board is already up somewhere.";
    d.used.noentry = 1; face.done = 2; d.pending = null; say(d, `NO ENTRY posted at ${where}. Its inhabitants stay out.`);
  }
  arrive(ctx, d, chamber.id, true);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// What can be done in a chamber

export interface Act { id: string; label: string; pays?: string; tone?: "go" | "warn" | "plain"; off?: string }
export function cacheKey(level: number, chamber: number): string { return `${level}:${chamber}`; }
/** The acts on offer where the cab stands, in the order the screen shows them. */
export function actions(ctx: Ctx): Act[] {
  const s = slice(ctx); const d = s.descent;
  if (!d || d.pending) return [];
  const plan = planOf(ctx, d.level); const c = plan.chambers[d.visit.at]!; const out: Act[] = [];
  const week = ctx.week();
  if (c.kind === "inset") {
    if (!s.insets.includes(d.level)) out.push({ id: "inset", label: "Throw the inset switch", pays: "The cage starts you here for the rest of the era, and the bucket takes what you carry.", tone: "go" });
    else if (!carryEmpty(d.carried)) out.push({ id: "bank", label: "Send it up in the bucket", pays: "What you carry is safe.", tone: "go" });
  }
  // The horizon's plant, worked where the cage sets a cab down: the shaft foot and the inset.
  if (c.kind === "foot" || c.kind === "inset") {
    const Hn = horizonOf(d.level).n; const short = d.cells < TUNE.plantCell ? "The cab's cells are flat." : undefined;
    const names = (ids: number[]) => ids.map((id) => plan.chambers[id]!.name.replace(/^the /, ""));
    const list = (xs: string[]) => (xs.length ? [...new Set(xs)].join(", ") : "none you have charted");
    if (Hn === 2) {
      const refuges = plan.chambers.filter((x) => x.kind === "refuge" && x.ways.some((w) => plan.flood.includes(edgeKey(x.id, w)))).map((x) => x.name);
      if (d.visit.sluice) out.push({ id: "sluice", label: `Shut the sluice (${plural(TUNE.plantCell, "cell")})`, pays: `The refuge roads drain (${refuges.join(" and ") || "none on this level"}) and the low galleries fill again${tideLow(ctx, d.level) ? "" : ", the sump store's among them"}.`, off: short });
      else if (tideLow(ctx, d.level)) out.push({ id: "sluice", label: "Work the sluice", pays: "", off: "The tide is low: the low galleries are open and there is nothing to drain." });
      else out.push({ id: "sluice", label: `Work the sluice (${plural(TUNE.plantCell, "cell")})`, pays: `The low galleries drain: the ${plan.chambers[plan.named]?.name ?? "sump store"} and any cut round a face can be reached. The water stands on the refuge roads instead: no bench and no banking at ${refuges.join(" or ") || "a refuge"} until it is shut again.`, tone: "go", off: short });
    }
    if (Hn === 3) {
      const charted = [...new Set([...(s.chart[d.level] ?? []), ...d.visit.seen])].filter((id) => id < plan.chambers.length);
      const now = charted.filter((id) => hotNow(d.visit, plan.chambers[id]!)); const then = charted.filter((id) => hotNow({ damper: d.visit.damper ? 0 : 1 }, plan.chambers[id]!));
      out.push({ id: "damper", label: `Turn the damper wheel (${plural(TUNE.plantCell, "cell")})`, pays: `The heat goes to the other set of plates. Of what you have charted, hot then: ${list(names(then))}. Cooled: ${list(names(now))}.`, off: short });
    }
  }
  if (c.kind === "refuge") {
    if (!carryEmpty(d.carried)) out.push({ id: "bank", label: "Bank what you carry", pays: "It comes up whatever happens to the machine.", tone: "go" });
    // The Fitter's second ticket (Bench hand): a bench mends twice on a visit for the holder.
    const benchHand = !!ctx.state.flags["ticket.fitter.2"];
    const mends = d.visit.mended.filter((x) => x === c.id).length;
    if (mends < (benchHand ? 2 : 1) && d.condition < 1) out.push({ id: "mend", label: `Mend at the bench (+${pct(TUNE.refugeMend)})`, pays: benchHand ? `Twice for each refuge on a visit, on your Fitter's ticket. ${mends ? "Once more here." : "Two here."}` : "Once for each refuge on a visit." });
  }
  if (c.kind === "cache") {
    const taken = s.cachesTaken[cacheKey(d.level, c.id)] === week;
    if (!taken) {
      if (!d.visit.locked.includes(c.id)) out.push({ id: "cache", label: "Open the cache", pays: cachePays(ctx, d.level, c), tone: "go" });
      else {
        out.push({ id: "cut", label: "Cut the lock (1 weld charge)", pays: cachePays(ctx, d.level, c), off: d.tools.weld < 1 ? "No weld charge left." : undefined });
        if (d.issue.flags.passkey) out.push({ id: "passkey", label: "Use the Works pass-key", pays: "Opens it. The key goes back to the Company." });
      }
    }
  }
  if (c.kind === "shaft") {
    const next = d.level + 1;
    out.push({ id: "shaft", label: `Take the shaft down to Level ${next} (${TUNE.shaft} charge)`, pays: `Level ${next}: inhabitants at Class ${classOf(ctx, next)}.`, tone: "warn",
      off: !horizonOpen(ctx, next) ? `${horizonOf(next).name} are sealed until Week ${horizonOf(next).opensWeek}.` : ctx.state.player.charge < TUNE.shaft ? "Short of charge." : undefined });
  }
  if (c.kind === "main") {
    const m = mainOn(d.level)!; const cur = mainSetting(ctx, m); const to = cur.setting === m.settings[0] ? m.settings[1] : m.settings[0];
    out.push({ id: "main", label: `Throw ${m.name.replace(/^The/, "the")} ${m.label[to]}`, pays: `Holds for three shifts. ${m.above[to] ?? ""} ${m.below[to] ?? ""}`.trim(), tone: "go",
      off: s.threw[m.id]?.week === week ? "You have thrown this lever once this week." : undefined });
  }
  const hand = OLD_HANDS.find((h) => h.level === d.level);
  if (hand && hatchOpen(ctx, hand.id) && !jobDoneThisWeek(ctx, hand.id)) {
    if (c.kind === "store") {
      if (hand.kind === "carry" && !d.job[hand.id]) out.push({ id: "load", label: `Take up ${hand.load}`, pays: `For ${hand.name}: ${hand.pays}.`, tone: "go" });
      if (hand.kind === "light" && !d.job[hand.id]) out.push({ id: "light", label: "Light the board (1 fusee)", pays: `For ${hand.name}: ${hand.pays}.`, tone: "go", off: d.tools.fusee < 1 ? "No fusee left." : undefined });
      if (hand.kind === "read" && !d.job[hand.id]) out.push({ id: "read", label: `Read ${hand.store}`, pays: `For ${hand.name}: ${hand.pays}.`, tone: "go" });
    }
    if (c.kind === "hatch") {
      const st = jobStatus(ctx, hand);
      out.push({ id: "job", label: `Report to ${hand.name}`, pays: `${hand.pays}.`, tone: "go", off: st.ready ? undefined : st.text });
      if (hand.id === "checkweigher" && crates(d.carried) > weighbridgeWeight(ctx)) out.push({ id: "setdown", label: "Set a crate down", pays: "It stays on the weighbridge." });
    }
  }
  if (d.tools.weld > 0 && d.condition < 1) out.push({ id: "weld", label: `Weld gun: mend ${pct(TUNE.weldMend * (d.issue.flags.mend2 ? 2 : 1))} (${d.tools.weld} left)` });
  if (d.issue.flags.patcher && !d.used.patcher && d.condition < 1) out.push({ id: "patcher", label: `Boiler patcher: mend ${pct(TUNE.patcherMend)} (2 cells)`, off: d.cells < 2 ? "Not enough cells." : undefined });
  if (d.issue.flags.watch && !d.used.watch && d.cells < d.cellsMax) out.push({ id: "watch", label: "Chairman's fob watch: six cells back" });
  out.push({ id: "ring", label: "Signal the winder", pays: "Up with everything you carry and everything banked.", tone: "warn" });
  return out;
}
export function jobStatus(ctx: Ctx, hand: OldHand): { ready: boolean; text: string } {
  const d = slice(ctx).descent;
  if (!d) return { ready: false, text: hand.job };
  if (hand.kind === "carry") return d.job[hand.id] ? { ready: true, text: `${hand.load} aboard` } : { ready: false, text: `Fetch ${hand.load} from ${hand.store} first.` };
  if (hand.kind === "light") return d.job[hand.id] ? { ready: true, text: "the board is lit" } : { ready: false, text: `Light ${hand.store} first.` };
  if (hand.kind === "read") return d.job[hand.id] ? { ready: true, text: "the reading is taken" } : { ready: false, text: `Read ${hand.store} first. It stands in a low gallery: low tide, or the sluice.` };
  if (hand.id === "tallyclerk") return d.facesWon >= 3 ? { ready: true, text: `${d.facesWon} faces tallied` } : { ready: false, text: `${d.facesWon} of 3 faces won this descent.` };
  const want = weighbridgeWeight(ctx), have = crates(d.carried);
  return have === want ? { ready: true, text: `${have} crates aboard, as posted` } : { ready: false, text: `The bridge is set for ${want} crates aboard. You carry ${have}.` };
}
function cacheHold(ctx: Ctx, d: Descent, c: Chamber): Carry {
  const H = horizonOf(d.level); const rnd = mulberry(hashStr(`cache:${ctx.state.seed}:${ctx.state.clock.era}:${ctx.week()}:${d.level}:${c.id}`));
  const named = isNamed(ctx, d.level, c);
  const mult = (H.n === 1 ? ctx.mod(MOD.cache, 1) : 1) * (named ? TUNE.namedHold : 1);
  const n = Math.max(1, Math.round((6 + 3 * rnd()) * mult));
  const out = emptyCarry();
  const g1 = pick(rnd, H.goods), g2 = pick(rnd, H.goods); const a = Math.ceil(n * 0.6);
  out.goods[g1] = a; if (n - a > 0) out.goods[g2] = (out.goods[g2] ?? 0) + n - a;
  out.brass = Math.max(1, Math.round((H.n + (rnd() < 0.5 ? 1 : 0)) * Math.min(1, mult)));
  // A cache holds scrap as well as crates, more of it at each horizon down; a named cache holds double.
  out.salvage = cacheScrap(d.level, named);
  // A named cache always holds a piece of kit of the horizon's better grades, and once its article for the mantelpiece.
  if (named) {
    out.kit.push(rollKit(slice(ctx), rnd, d.level, H.n === 2 ? 1 : 2));
    const art = articleOf(ctx, d.level);
    if (art && !articleHeld(ctx, art.id)) out.articles = [art];
  } else if (rnd() < 0.25) out.kit.push(rollKit(slice(ctx), rnd, d.level));
  else if (rnd() < 0.05) out.kit.push(makeKit(slice(ctx), "pass-key"));
  return out;
}
export function isNamed(ctx: Ctx, level: number, c: Chamber): boolean { return horizonOf(level).n >= 2 && planOf(ctx, level).named === c.id; }
export const cacheScrap = (level: number, named: boolean) => Math.round(TUNE.cacheScrap * horizonOf(level).n * (named ? 2 : 1) * TUNE.companyPays);
/** The article a level's named cache holds, or null in the Old Stores. Its id carries no era: one of each is all a mantelpiece takes. */
export function articleOf(ctx: Ctx, level: number): Article | null {
  const H = horizonOf(level); const name = H.articles?.[level - H.levels[0]];
  if (!name) return null;
  return { id: `deep-L${level}`, name, worth: H.articleWorth, from: "the Deep", docket: `Taken from ${H.named.replace(/^the /, "the ")} on Level ${level}, ${ctx.when()}.` };
}
/** True when the player has the article at home, or carries or has banked it on this descent. */
export function articleHeld(ctx: Ctx, id: string): boolean {
  const d = slice(ctx).descent;
  return ctx.state.player.articles.some((a) => a.id === id) || !!d && [...(d.carried.articles ?? []), ...(d.banked.articles ?? [])].some((a) => a.id === id);
}
function cachePays(ctx: Ctx, level: number, c: Chamber): string {
  const H = horizonOf(level); const thin = H.n === 1 && ctx.mod(MOD.cache, 1) < 1; const named = isNamed(ctx, level, c);
  const art = named ? articleOf(ctx, level) : null;
  return `${thin ? "Thin this week (the conveyor is to the gate): three or four" : named ? "Nine to thirteen" : "Six to nine"} crates of ${H.goods.map((g) => GOOD_LABEL[g]).join(", ")}, ${cacheScrap(level, named)} cr of scrap, a little brass, ${named ? `a ${H.n === 2 ? "Works-modified" : "Pattern-shop"} piece of kit or better${art && !articleHeld(ctx, art.id) ? `, and for the mantelpiece the ${art.name.split(",")[0]!.toLowerCase()}` : ""}` : "now and then kit"}.`;
}
export function act(ctx: Ctx, id: string): string | null {
  const s = slice(ctx); const d = s.descent;
  if (!d) return "You are at the pit top.";
  const a = actions(ctx).find((x) => x.id === id);
  if (!a) return "Not here.";
  if (a.off) return a.off;
  const plan = planOf(ctx, d.level); const c = plan.chambers[d.visit.at]!; const hand = OLD_HANDS.find((h) => h.level === d.level);
  d.turns += 1;
  switch (id) {
    case "inset": {
      s.insets.push(d.level);
      addCarry(d.banked, d.carried); d.carried = emptyCarry();
      say(d, `The inset switch on Level ${d.level} is thrown. The cage will stop here for you until the Audit. What you carried went up in the bucket.`);
      recordInset(ctx, "you", d.level);
      // Thrown with a neighbour on the level: entered for both names, and the cage stops there for them too.
      if (d.mate && ctx.resident(d.mate.id)) {
        const pr = (s.res[d.mate.id] ??= { insets: [], officials: [], bosses: [], threw: {} });
        if (!(pr.insets ??= []).includes(d.level)) { pr.insets.push(d.level); recordInset(ctx, d.mate.id, d.level); }
      }
      return null;
    }
    case "bank": addCarry(d.banked, d.carried); say(d, `Banked: ${carryText(d.carried)}.`); d.carried = emptyCarry(); return null;
    case "mend": d.visit.mended.push(c.id); d.condition = Math.min(1, d.condition + TUNE.refugeMend); say(d, `Mended at the bench in ${c.name}: ${pct(d.condition)}.`); return null;
    case "cut": d.tools.weld -= 1; d.visit.locked = d.visit.locked.filter((x) => x !== c.id); return act(ctx, "cache");
    case "passkey": {
      const key = ctx.state.player.kit.find((k) => k.data?.passkey && s.fitted.includes(k.id));
      if (key) { ctx.state.player.kit = ctx.state.player.kit.filter((k) => k.id !== key.id); s.fitted = s.fitted.filter((f) => f !== key.id); }
      d.issue.flags.passkey = 0; d.visit.locked = d.visit.locked.filter((x) => x !== c.id);
      return act(ctx, "cache");
    }
    case "cache": {
      const hold = cacheHold(ctx, d, c);
      s.cachesTaken[cacheKey(d.level, c.id)] = ctx.week();
      addCarry(d.carried, hold); say(d, `${cap(/^the /i.test(c.name) ? c.name : `the ${c.name}`)} gave up: ${carryText(hold)}.`);
      return null;
    }
    case "shaft": {
      if (!ctx.spendCharge(TUNE.shaft, "the shaft")) return "Short of charge.";
      d.charge += TUNE.shaft; d.level += 1;
      if (d.mate) d.mate.level = d.level;
      const dropped = d.dropped.slice();
      d.visit = dress(ctx, d, d.level);
      say(d, `Down the shaft to Level ${d.level}, ${horizonOf(d.level).name}. Inhabitants posted at Class ${classOf(ctx, d.level)}.${dropped.length ? ` ${dropped.map((u) => u.name).join(" and ")} came down ahead of you.` : ""}`);
      landOn(ctx, d, planOf(ctx, d.level).foot);
      return null;
    }
    case "main": {
      const m = mainOn(d.level)!; const cur = mainSetting(ctx, m); const to = cur.setting === m.settings[0] ? m.settings[1] : m.settings[0];
      s.threw[m.id] = { week: ctx.week(), shift: ctx.state.clock.shift, setting: to };
      say(d, `${m.name} thrown ${m.label[to]} by hand. It holds for three shifts.`);
      ctx.emit(EV.mainThrown, { who: "you", main: m.id, setting: to });
      return null;
    }
    case "load": d.job[hand!.id] = 1; say(d, `${hand!.load![0]!.toUpperCase()}${hand!.load!.slice(1)} aboard for ${hand!.name}.`); return null;
    case "light": d.tools.fusee -= 1; d.job[hand!.id] = 1; say(d, "The board is lit and can be read from the road."); return null;
    case "read": d.job[hand!.id] = 1; say(d, `${cap(hand!.store ?? "the gauge")} is read and the figure chalked on the cab for ${hand!.name}.`); return null;
    case "sluice": {
      d.cells -= TUNE.plantCell; d.visit.sluice = !d.visit.sluice;
      say(d, d.visit.sluice ? "The sluice is worked. The low galleries are draining, and the water stands on the refuge roads." : "The sluice is shut. The refuge roads are dry, and the low galleries have filled.");
      return null;
    }
    case "damper": {
      d.cells -= TUNE.plantCell; d.visit.damper = d.visit.damper ? 0 : 1;
      const hot = plan.chambers.filter((x) => hotNow(d.visit, x) && (d.visit.seen.includes(x.id) || (s.chart[d.level] ?? []).includes(x.id))).map((x) => x.name.replace(/^the /, ""));
      say(d, `The damper wheel is turned${d.visit.damper ? "" : " back"}. The heat is on the other plates${hot.length ? `: of those charted, the ${[...new Set(hot)].join(", the ")}` : ""}.`);
      return null;
    }
    case "setdown": {
      const g = GOODS.find((x) => (d.carried.goods[x] ?? 0) > 0);
      if (g) { d.carried.goods[g]! -= 1; say(d, `One crate of ${GOOD_LABEL[g]} set down.`); }
      return null;
    }
    case "job": {
      d.job[hand!.id] = 0; d.banked.brass += hand!.brass;
      if (hand!.id === "tallyclerk") { s.stats.bestTally = Math.max(s.stats.bestTally, d.facesWon); ctx.enter("Most faces tallied in one descent", playerName(ctx), { place: "deep", record: true }); }
      say(d, `${hand!.name} stamps the docket OBLIGED. ${hand!.brass} brass up in the bucket.`);
      closeJob(ctx, hand!, "you");
      return null;
    }
    case "weld": d.tools.weld -= 1; d.condition = Math.min(1, d.condition + TUNE.weldMend * (d.issue.flags.mend2 ? 2 : 1)); say(d, `Weld gun on the plan: ${pct(d.condition)}.`); return null;
    case "patcher": d.used.patcher = 1; d.cells -= 2; d.condition = Math.min(1, d.condition + TUNE.patcherMend); say(d, `Boiler patcher: ${pct(d.condition)}.`); return null;
    case "watch": d.used.watch = 1; d.cells = Math.min(d.cellsMax, d.cells + 6); say(d, "The fob watch held the cab's clock. Six cells back."); return null;
    case "ring": endDescent(ctx, "rang"); return null;
  }
  return "Not here.";
}

/** The cage brings the cab up. Wrecked: what was carried and not banked stays below. */
export function endDescent(ctx: Ctx, how: Slip["how"]): Slip | null {
  const s = slice(ctx); const d = s.descent; const p = ctx.state.player;
  if (!d) return null;
  // The whistle with the machine on the floor: it is winched off, and a named stray so met and left is woken.
  if (how === "whistle" && d.pending) {
    const f = d.visit.faces[d.pending.chamber];
    if (f && (d.pending.sent || d.pending.ambush)) { say(d, `The whistle went with ${machineName(ctx)} on the floor against ${unitsText(f)}. It was winched off.`); wake(ctx, d, f); }
    d.pending = null;
  }
  const up = emptyCarry(), lost = emptyCarry(); const notes: string[] = [];
  addCarry(up, d.banked);
  if (how === "wrecked") {
    addCarry(lost, d.carried);
    if (d.issue.flags.keepBrass && lost.brass) { up.brass += lost.brass; notes.push(`The tally tin came up with ${lost.brass} brass in it.`); lost.brass = 0; }
    s.stats.wrecks++;
  } else addCarry(up, d.carried);
  if (up.salvage) ctx.addCredits(up.salvage, "salvage from the Deep");
  p.brass += up.brass;
  for (const g of GOODS) if (up.goods[g]) ctx.addGoods(g, up.goods[g]!);
  for (const k of up.kit) {
    if (p.kit.length < LOCKER_HOLDS) p.kit.push(k);
    else { const b = breakValue(k); p.brass += b; notes.push(b ? `The locker is full: ${k.name} was broken for ${b} brass.` : `The locker is full: ${k.name} went back to the stores.`); }
  }
  for (const a of up.articles ?? []) {
    if (p.articles.some((x) => x.id === a.id)) continue;
    p.articles.push(a);
    notes.push(`${a.name}: carried home for the mantelpiece, reckoned at ${a.worth} cr.`);
    ctx.enter(`Brought up the ${a.name.split(",")[0]!.toLowerCase()} from Level ${Number(a.id.replace("deep-L", "")) || d.level}`, playerName(ctx), { place: "deep" });
  }
  if (d.mate) {
    const m = d.mate; const faces = m.faces ?? 0; const took = m.took ?? 0;
    notes.unshift(`${m.name} rode down with you as booked and stayed with you to Level ${d.deepest}. ${m.name}'s ${m.machine?.name ?? "machine"} fought beside yours and won ${plural(faces, "face")}. ${m.name} took home ${took} cr of salvage for it.`);
    ctx.notice(`${m.name} rode the cage with ${playerName(ctx)} to Level ${d.deepest}, fought beside ${d.machine?.name ?? p.bot.name} at every face and won ${plural(faces, "face")}: ${took} cr of salvage to ${m.name}.`, { cause: m.name, place: "deep" });
    // What has passed between the two: the cage ridden together, once a descent, both ways.
    ctx.did(m.id, "you", 1, `rode the cage with you to Level ${d.deepest}`);
    ctx.did("you", m.id, 1, `rode the cage with them to Level ${d.deepest}`);
  }
  const slip: Slip = { shift: ctx.state.clock.shift, how, level: d.level, deepest: d.deepest, faces: d.facesWon, turns: d.turns, charge: d.charge, up, lost, notes: [...notes, ...d.log.slice(-3)] };
  s.last = slip; s.descent = null;
  const bot = d.machine?.name ?? p.bot.name;
  if (how === "wrecked") ctx.notice(`${bot} was wrecked at a face on Level ${slip.level} and winched home. ${playerName(ctx)} came up with ${carryText(up)}. Left below: ${carryText(lost)}.`, { cause: playerName(ctx), place: "deep" });
  else ctx.notice(`${playerName(ctx)} came up from Level ${slip.level}${how === "whistle" ? " at the whistle" : how === "cable" ? " on the banksman's cable" : ""} with ${carryText(up)}.`, { cause: playerName(ctx), place: "deep" });
  return slip;
}

// ---------------------------------------------------------------------------------------------------------------------
// The whistle: the town below

export function resetEra(ctx: Ctx): void {
  const s = slice(ctx); const p = ctx.state.player;
  settleLeft(ctx);
  if (s.descent) endDescent(ctx, "whistle");
  const gone = p.kit.filter((k) => k.registered);
  if (gone.length) ctx.notice(`Registered pieces are returned to the Company at the Audit: ${gone.map((k) => k.name).join(", ")}.`, { cause: "The Company", place: "deep" });
  p.kit = p.kit.filter((k) => !k.registered);
  s.fitted = s.fitted.filter((id) => p.kit.some((k) => k.id === id));
  Object.assign(s, { era: ctx.state.clock.era, insets: [], chart: {}, beaten: { officials: [], bosses: [], strays: [] }, below: [], cachesTaken: {}, jobsDone: {}, hatchBy: {}, mains: {}, threw: {}, res: {}, belowNow: [], named: "", survey: {} });
}

// ---------------------------------------------------------------------------------------------------------------------
// The Offices' forms that act below: the survey (S-1) and the works order (W-2)

/** A works order holds its sealed door open this many shifts. */
export const DOOR_SHIFTS = 6;
/**
 * The survey of a district charts three halls of the Deep for the crew that posted it: the district's place in the
 * works' list is the horizon (the four districts over the four horizons), and the halls are the three uncharted
 * chambers nearest the landing on the first level of that horizon with any left. Returns what was charted.
 */
export function survey(ctx: Ctx, district: string, crewId: string): { level: number; names: string[] } | null {
  const districts = [...new Set((ctx.state.lines ?? []).map((l) => l.district))];
  const n = clamp(districts.indexOf(district) + 1, 1, HORIZONS.length);
  if (districts.indexOf(district) < 0 || crewId !== ctx.state.player.crewId) return null;
  const s = slice(ctx);
  for (const level of HORIZONS[n - 1]!.levels) {
    const plan = planOf(ctx, level); const have = new Set(s.chart[level] ?? []);
    // Nearest the landing first: a breadth-first walk of the plan from the foot.
    const order: number[] = [plan.foot]; const seen = new Set(order);
    for (let i = 0; i < order.length; i++) for (const w of plan.chambers[order[i]!]!.ways) if (!seen.has(w)) { seen.add(w); order.push(w); }
    const pick = order.filter((id) => !have.has(id)).slice(0, 3);
    if (!pick.length) continue;
    for (const id of pick) chartIt(s, level, id);
    const sv = ((s.survey ??= {})[level] ??= { week: ctx.week(), ids: [] });
    if (sv.week !== ctx.week()) { sv.week = ctx.week(); sv.ids = []; }
    sv.ids.push(...pick.filter((id) => !sv.ids.includes(id)));
    return { level, names: pick.map((id) => plan.chambers[id]!.name) };
  }
  return null;
}
function onMemo(ctx: Ctx, p: { who?: string; kind?: string; target?: string; crewId?: string } | undefined): void {
  if (!p || typeof p.target !== "string") return;
  const who = p.who === "you" || !p.who ? playerName(ctx) : ctx.resident(p.who)?.name ?? p.who;
  if (p.kind === "survey") {
    const got = survey(ctx, p.target, String(p.crewId ?? ""));
    if (got) ctx.notice(`Survey of District ${p.target} filed with the pit office: ${got.names.join(", ")} on Level ${got.level} are on ${ctx.crew(ctx.state.player.crewId)?.name ?? "your crew"}'s chart.`, { cause: who, place: "deep" });
  } else if (p.kind === "worksOrder") {
    const level = Number(p.target.replace(/^level/, ""));
    const H = HORIZONS.find((x) => x.levels[2] === level);
    if (!H) return;
    const until = ctx.state.clock.shift + DOOR_SHIFTS;
    ctx.clearMod(`deep.door.L${level}`);
    ctx.setMod(`deep.door.L${level}`, 1, who, until);
    // A descent standing on that level finds the post open now, not on its next visit.
    const d = slice(ctx).descent;
    if (d && d.level === level) for (const f of Object.values(d.visit.faces)) if (f.role === "boss") f.open = true;
    ctx.notice(`Works order: the sealed door on Level ${level} stands open until ${ctx.when(until).replace(/^Era \d+, /, "")}. ${BOSSES[H.n - 1]!.name} lets any cab through to ${MAINS[H.n - 1]!.house}.`, { cause: who, place: "deep" });
  }
}
export function whistle(ctx: Ctx): void {
  const s = slice(ctx); const st = ctx.state;
  if (s.era !== st.clock.era) resetEra(ctx);
  // A begun face is fought out before the cage comes up: the whistle is no way off a face that is going badly.
  settleLeft(ctx);
  if (s.descent) endDescent(ctx, "whistle");
  const week = ctx.week();
  for (const k of Object.keys(s.cachesTaken)) if (s.cachesTaken[k]! < week) delete s.cachesTaken[k];
  // A place the person booked at the last whistle and never rode: said now, against that whistle's cage list.
  settleMissedCage(ctx);
  s.belowNow = [];
  const now = absWhistle(ctx);
  s.cage = (s.cage ?? []).filter((b) => b.at >= now);
  for (const r of st.residents) {
    // Nothing is done below in a resident's name unless they looked in at this whistle.
    if (r.isPlayer || !ctx.present(r.id)) continue;
    understudyBelow(ctx, r.id);
  }
  settleTownCage(ctx);
}

// ---------------------------------------------------------------------------------------------------------------------
// Understudies below

/** The whistle as a count across eras (as the core's lamp and the ask slips' `until` count it). */
export function absWhistle(ctx: Ctx, shift = ctx.state.clock.shift): number { return (ctx.state.clock.era - 1) * SHIFTS_PER_ERA + shift; }
/**
 * An understudy below, under a person's rules (neighbours.md, "A name is a person"). It goes down only at a whistle it
 * looks in, on the charge a person would hold, and makes one descent. The cage starts it where it has thrown an inset
 * itself (or the rope walk, a free cage, an express); the shaft costs what it costs anyone; an official, a post, a
 * stray, an old hand's hatch and a main's lever are met only on their own levels, and a lever once a week. What a
 * person decides at a face is settled by a die against the level's class, the one thing simplified.
 */
export const UNDERSTUDY = {
  /** Chance an understudy who looks in goes below: a cageman on most visits, anyone else now and then. */
  goes: { delver: 0.8, other: 0.12 },
  /** Chance of taking up each errand within reach, tried in this order; otherwise it goes for its next inset, or works its deepest stop. */
  errand: { clear: 0.3, official: 0.3, boss: 0.25, hatch: 0.3, main: 0.25 },
  /** Chance a named stray stands at a face off the road on a level worked (doubled while strays walk), as a level is dressed. */
  meetStray: 0.12,
  /** The die for a face: this, a cageman's practice, less a step for each level and each class over the level's posting. */
  die: { base: 0.78, delver: 0.1, perLevel: 0.07, perClass: 0.07, lo: 0.04, hi: 0.92 },
};
/** Booked riders at the same whistle share one winder's check: each pays this share of it. */
export const CAGE_SHARED_CHECK = 0.5;
/** A booking is honoured up to a week ahead. */
export const CAGE_BOOK_AHEAD = 21;

function chanceBelow(ctx: Ctx, level: number, over: number, delver: boolean): number {
  const D = UNDERSTUDY.die; const bump = classIndex(ctx, level) - LEVEL_CLASS[level]!;
  return clamp(D.base + (delver ? D.delver : 0) - D.perLevel * level - D.perClass * (bump + over), D.lo, D.hi);
}
/** Levels the cage stops at for an understudy: its own insets, the rope walk, a free cage, an express. */
export function stopsFor(ctx: Ctx, insets: number[]): number[] {
  const free = freeCageLevels(ctx); const rope = 1 + ropeWalk(ctx); const out: number[] = [];
  for (let l = 1; l <= LEVELS; l++) if (horizonOpen(ctx, l) && (l <= rope || insets.includes(l) || free.includes(l) || expressTo(ctx, l))) out.push(l);
  return out;
}
/** The winder's check for a resident who carries no kit of the player's: what anyone pays to ride to a level. */
function checkFor(ctx: Ctx, level: number): number {
  if (freeCageLevels(ctx).includes(level)) return 0;
  return Math.max(1, TUNE.check - Math.round(ctx.mod("deep.checkOff", 0))) + (level - 1) * TUNE.ridePerLevel;
}
/**
 * The winder's check in credits an understudy pays going down, as the person does: 40 cr, none on a free cage. One who
 * rides as booked pays it all too, and has half back once the other rider is in the cage (settleCage).
 */
export function understudyCheck(ctx: Ctx, level: number): number {
  if (freeCageLevels(ctx).includes(level)) return 0;
  return TUNE.checkCr;
}
function crewThrew(ctx: Ctx, crewId: string, main: string): boolean {
  const k = ctx.state.places.knockon as { throws?: Record<string, number> } | undefined;
  return !!k && typeof k === "object" && k.throws?.[`${crewId}:${main}`] === ctx.week();
}
type Errand =
  | { kind: "inset" | "work"; level: number }
  | { kind: "clear"; level: number; stray: Stray }
  | { kind: "official" | "boss"; level: number; cast: (typeof OFFICIALS)[number] }
  | { kind: "hatch"; level: number; hand: OldHand }
  | { kind: "main"; level: number; main: MainView };

/** One understudy who looked in at this whistle: its charge, its errand, its descent, and its line on the cage list. */
function understudyBelow(ctx: Ctx, id: string): void {
  const s = slice(ctx);
  if (!ctx.present(id)) return;
  const rnd = ctx.rng(`deep.sim.${id}`);
  const now = absWhistle(ctx);
  const booked = (s.cage ?? []).filter((b) => b.at === now && b.riders.includes(id));
  const plan = planBelow(ctx, id, rnd, booked.length > 0);
  if (!plan) return;
  // A rider booked with the person waits at the cage for them (waitForYou): the errand it chose is settled at the next
  // whistle only if the person never rides.
  const withYou = booked.find((b) => b.riders.includes("you") && !b.settled);
  if (withYou) { waitForYou(ctx, withYou, id, plan); return; }
  let note = goBelow(ctx, id, plan.go, rnd);
  // A booked rider: settleCage says, once it is known, whether the other came. Until then the list says it is booked.
  const mates = booked.flatMap((x) => x.riders).filter((w) => w !== id).map((w) => listName(ctx, w));
  if (mates.length) note += `; booked with ${[...new Set(mates)].join(" and ")}`;
  s.belowNow.push({ who: id, level: plan.go.level, note, paid: plan.cr });
}
/** The errand an understudy chose, as the save keeps it while it waits at the cage. */
export interface ErrandRef { kind: Errand["kind"]; level: number; ref?: string }
const refOf = (e: Errand): ErrandRef =>
  e.kind === "clear" ? { kind: e.kind, level: e.level, ref: e.stray.name } : e.kind === "hatch" ? { kind: e.kind, level: e.level, ref: e.hand.id } : e.kind === "main" ? { kind: e.kind, level: e.level, ref: e.main.id } : { kind: e.kind, level: e.level };
/** The errand again from the save. One whose stray, hatch or lever has gone since is worked as its level. */
function errandOf(ctx: Ctx, e: ErrandRef): Errand {
  const work: Errand = { kind: "work", level: e.level };
  if (e.kind === "clear") { const stray = ctx.state.strays.find((x) => x.name === e.ref); return stray ? { kind: "clear", level: e.level, stray } : work; }
  if (e.kind === "official") { const cast = OFFICIALS.find((x) => x.level === e.level); return cast ? { kind: "official", level: e.level, cast } : work; }
  if (e.kind === "boss") { const cast = BOSSES.find((x) => x.level === e.level); return cast ? { kind: "boss", level: e.level, cast } : work; }
  if (e.kind === "hatch") { const hand = OLD_HANDS.find((x) => x.id === e.ref); return hand ? { kind: "hatch", level: e.level, hand } : work; }
  if (e.kind === "main") { const main = MAINS.find((x) => x.id === e.ref); return main ? { kind: "main", level: e.level, main } : work; }
  return { kind: e.kind, level: e.level };
}
/**
 * What a person would decide at the pit top for an understudy who looked in: whether it goes down at all (a booked
 * rider always tries), the errand whose ride it can pay for, and the ride paid: the charge from its bank, the winder's
 * check from its purse, its next box on the day sheet. Null when it does not go, with nothing spent.
 */
function planBelow(ctx: Ctx, id: string, rnd: () => number, booked: boolean): { go: Errand; cr: number } | null {
  const s = slice(ctx); const st = ctx.state; const r = ctx.resident(id);
  if (!r || r.isPlayer || !ctx.present(id)) return null;
  const now = absWhistle(ctx); const week = ctx.week();
  // A person's charge: it fills by the whistle to the bank's cap, whether or not they look in.
  const bank = ((s.bank ??= {})[id] ??= { at: -1, n: 0 });
  bank.n = Math.min(st.player.chargeMax, bank.n + st.player.chargePerShift * Math.max(0, now - bank.at)); bank.at = now;
  const delver = r.habit === "delver";
  if (!booked && rnd() >= (delver ? UNDERSTUDY.goes.delver : UNDERSTUDY.goes.other)) return null;
  const pr = (s.res[id] ??= { insets: [], officials: [], bosses: [], threw: {} });
  pr.insets ??= []; pr.threw ??= {};
  const stops = stopsFor(ctx, pr.insets);
  if (!stops.length) return null;
  // What the cage and a shaft reach on one descent: a stop, or the level under one.
  const reach = [...new Set([...stops, ...stops.map((l) => l + 1).filter((l) => l <= LEVELS && horizonOpen(ctx, l))])].sort((a, b) => a - b);
  const E = UNDERSTUDY.errand; const errands: Errand[] = [];
  const stray = st.strays.find((x) => x.level > 0 && reach.includes(x.level));
  if (stray && rnd() < E.clear) errands.push({ kind: "clear", level: stray.level, stray });
  const o = OFFICIALS.find((x) => reach.includes(x.level) && !pr.officials.includes(x.level));
  if (o && rnd() < E.official) errands.push({ kind: "official", level: o.level, cast: o });
  const b = BOSSES.find((x) => reach.includes(x.level) && !pr.bosses.includes(x.horizon) && !noBossIn(ctx, x.horizon) && (x.horizon === 4 || pr.officials.includes(x.level)));
  if (b && rnd() < E.boss) errands.push({ kind: "boss", level: b.level, cast: b });
  const hand = openHatches(ctx).find((h) => reach.includes(h.level) && !jobDoneThisWeek(ctx, h.id));
  if (hand && rnd() < E.hatch) errands.push({ kind: "hatch", level: hand.level, hand });
  const m = MAINS.find((x) => reach.includes(x.level) && houseOpen(ctx, horizonOf(x.level).n) && pr.threw[x.id] !== week && mainSetting(ctx, x).company && !crewThrew(ctx, r.crewId, x.id));
  if (m && rnd() < E.main) errands.push({ kind: "main", level: m.level, main: m });
  const next = reach.find((l) => !pr.insets.includes(l));
  if (next !== undefined) errands.push({ kind: "inset", level: next });
  errands.push({ kind: "work", level: stops[stops.length - 1]! });
  // The first errand whose ride it can pay for, as a person would choose: the cage to a stop, and the shaft if needed.
  const startOf = (level: number) => (stops.includes(level) ? level : level - 1);
  const costOf = (level: number) => { const start = startOf(level); return checkFor(ctx, start) + (start < level ? TUNE.shaft : 0); };
  const go = errands.find((e) => costOf(e.level) <= bank.n && understudyCheck(ctx, startOf(e.level)) <= ctx.purse(id));
  if (!go) return null;
  // The visit takes its next box on the day sheet, as the person's does: not a box spent at a hearing, below or in the
  // Offices. The winder's check comes out of its own purse, and one who cannot pay it does not go down.
  const at = ctx.boxes()[0]!;
  if (boxBarred(ctx, ctx.posting(id, at), at, "")) return null;
  const cr = understudyCheck(ctx, startOf(go.level));
  if (cr && !ctx.debit(id, cr, "the winder's check")) return null;
  ctx.post(id, at, { kind: "below", by: "deep", label: `below, Level ${go.level}` }, { force: true });
  bank.n -= costOf(go.level);
  return { go, cr };
}
/**
 * An understudy's descent alone, settled: the errand's die, a named stray met on the way, and what it brings up into
 * its own purse and store at the person's rates. Returns its line for the cage list.
 */
function goBelow(ctx: Ctx, id: string, go: Errand, rnd: () => number): string {
  const s = slice(ctx); const st = ctx.state; const r = ctx.resident(id)!; const week = ctx.week();
  const delver = r.habit === "delver";
  const pr = (s.res[id] ??= { insets: [], officials: [], bosses: [], threw: {} });
  pr.insets ??= []; pr.threw ??= {};
  const L = go.level; const roll = rnd(); let note = `working Level ${L}`;
  const crew = ctx.crew(r.crewId);
  // What it brings up goes into its own purse and store, at the person's rates: a face's salvage when the cab comes up
  // with the machine, the official's or the post's sum, a stray's bounty and its hoard. Nothing when it is beaten back.
  let up = 0; const face = salvageFor(ctx, L);
  switch (go.kind) {
    case "inset":
      if (roll < chanceBelow(ctx, L, 0, delver)) {
        pr.insets.push(L); note = `threw the inset on Level ${L}`; up += face;
        recordInset(ctx, id, L);
        // A crew-mate's thrown inset charts the road to it on the crew's plan.
        if (r.crewId === st.player.crewId) { const plan = planOf(ctx, L); for (const c of plan.chambers) if (c.route !== undefined && c.route <= plan.chambers[plan.inset]!.route!) chartIt(s, L, c.id); }
      } else if (roll > 0.8) {
        note = `brought up from Level ${L}`;
        ctx.notice(`${r.name} was brought up from Level ${L} by the cage, machine on the winch.`, { cause: r.name, place: "deep" });
      } else note = `turned back on Level ${L}`;
      break;
    case "official":
    case "boss": {
      const boss = go.kind === "boss";
      if (roll < chanceBelow(ctx, L, boss ? 3 : 2, delver)) {
        if (boss) { pr.bosses.push(go.cast.horizon); recordBoss(ctx, id, go.cast.horizon); } else { pr.officials.push(L); recordOfficial(ctx, id, L); }
        note = `beat ${go.cast.name}`; up += face + deepSum(L, boss ? 200 : 120);
      } else note = `beaten off by ${go.cast.name}`;
      break;
    }
    case "clear": {
      const x = go.stray;
      if (roll < chanceBelow(ctx, L, CLASSES.indexOf(x.grade) - LEVEL_CLASS[L]!, delver) && st.strays.includes(x)) {
        st.strays.splice(st.strays.indexOf(x), 1);
        note = `cleared ${x.name}`; up += x.bounty;
        for (const g of GOODS) if (x.hoard[g]) ctx.stock(id, g, x.hoard[g]!);
        ctx.notice(`${r.name} cleared ${x.name} on Level ${L} and took the bounty of ${x.bounty} cr.`, { cause: r.name, place: "deep", kind: "hooter" });
        ctx.emit(EV.strayCleared, { who: id, name: x.name });
      } else note = `met ${x.name} and came away`;
      break;
    }
    case "hatch":
      if (roll < chanceBelow(ctx, L, 0, delver)) { note = `closed ${go.hand.name}'s job`; closeJob(ctx, go.hand, id); up += face; }
      else note = `turned back from ${go.hand.name}'s job`;
      break;
    case "main": {
      // The house stands open; the faces on the road to it do not stand aside.
      if (roll >= chanceBelow(ctx, L, 0, delver)) { note = `turned back on the road to ${go.main.house}`; break; }
      const to = go.main.settings[1];
      pr.threw[go.main.id] = week; up += face; note = `threw ${go.main.name.replace(/^The /, "the ")} ${go.main.label[to]}`;
      ctx.emit(EV.mainThrown, { who: id, main: go.main.id, setting: to });
      break;
    }
    case "work":
      if (roll < chanceBelow(ctx, L, 0, delver)) up += face;
      else note = `brought up from Level ${L} with nothing`;
      break;
  }
  // A named stray may stand at a face on any level below the first, as a level is dressed for anyone: beaten before it
  // wakes, or met and left, when it is woken in this resident's name.
  const walk = straysWalk(ctx) ? 2 : 1;
  if (go.kind !== "clear" && L >= 2 && !st.strays.some((x) => x.level === L) && rnd() < UNDERSTUDY.meetStray * walk) {
    const names = STRAY_NAMES.filter((nm) => !st.strays.some((x) => x.name === nm) && !s.beaten.strays.includes(nm));
    if (names.length) {
      const name = pick(rnd, names); const grade = classOf(ctx, L, 1); const kind = pick(rnd, KINDS);
      if (rnd() < chanceBelow(ctx, L, 1, delver)) { note += `; beat ${name} before it woke`; up += deepSum(L, 60); }
      else {
        const bounty = strayBounty(grade);
        st.strays.push({ name, kind, grade, wokenBy: r.crewId, level: L, hoard: {}, bounty });
        note += `; woke ${name}`;
        ctx.notice(`${name}, Class ${grade} ${kind}, is woken on Level ${L}. ${r.name} of ${crew?.name ?? "the town"} met it and came away. Bounty ${bounty} cr.`, { cause: r.name, place: "deep", kind: "hooter" });
        ctx.emit(EV.strayWoken, { who: id, name, classLetter: grade, crewId: r.crewId });
      }
    }
  }
  if (up) ctx.credit(id, up, "salvage from the Deep");
  return note;
}

/**
 * A place in the cage (the ask slip "A place in the cage at Saturday 14.00"), answered: the asker and the one who
 * answered ride at that whistle. `ref` is the whistle, counted across eras as the slips' `until` is: the slip's own
 * "cage:<whistle>" as goals sends it, or the bare number. An hour already gone books nothing.
 *
 * Keeper three, R2 (the verdict: "ox did not come. I paid the full 40 cr check and nothing told me he had not come"):
 * goals sends the ref as "cage:<whistle>", which this read as no number, so no answered slip had ever booked a place.
 * Every rider now pays the full check on going down, and the winder hands half back to each once both are in the cage,
 * so nobody is charged as if they had company. When the booking is settled (both understudies at the whistle; the
 * person's press, or the next whistle if the person never came), EV.slipDone says what happened, each side in a sentence.
 */
export function onCageAnswer(ctx: Ctx, p: { id?: unknown; who?: unknown; kind?: unknown; ref?: unknown; from?: unknown } | undefined): CageBooking | null {
  if (!p || p.kind !== "cage") return null;
  const who = String(p.who ?? ""), from = String(p.from ?? "");
  const raw = typeof p.ref === "object" && p.ref ? (p.ref as Record<string, unknown>).at ?? (p.ref as Record<string, unknown>).whistle : p.ref;
  const now = absWhistle(ctx);
  let at = typeof raw === "string" ? Number(raw.replace(/^cage:/, "")) : Number(raw);
  if (!who || !from || who === from || !ctx.resident(who) || !ctx.resident(from)) return null;
  if (!Number.isInteger(at) || at > now + CAGE_BOOK_AHEAD) return null;
  // The hour asked is the hour booked (fix5, play5: a place asked for Monday 22.00 and answered late was booked for
  // Wednesday 06.00). An hour already gone books nothing; goals lets such a slip lapse and refuses a late answer.
  if (at < now) return null;
  const s = slice(ctx); const id = String(p.id ?? `${from}:${who}:${at}`);
  s.cage = (s.cage ?? []).filter((b) => b.id !== id);
  const booking: CageBooking = { id, at, riders: [from, who] };
  s.cage.push(booking);
  if (s.cage.length > 12) s.cage.splice(0, s.cage.length - 12);
  return booking;
}
/**
 * A rider booked with the person, at the cage for them: it has paid its check and taken its box (planBelow), and now
 * waits instead of settling its own descent. If the person rides during this shift it goes down with them (startDescent);
 * if not, the next whistle sends it down alone on the errand it chose, as its own descent would have gone (settleMissedCage).
 */
function waitForYou(ctx: Ctx, b: CageBooking, id: string, plan: { go: Errand; cr: number }): void {
  const s = slice(ctx);
  b.wait = { who: id, errand: refOf(plan.go), seed: hashStr(`deep.wait:${ctx.state.seed}:${id}:${b.at}`) };
  s.belowNow = s.belowNow.filter((x) => x.who !== id);
  s.belowNow.push({ who: id, level: plan.go.level, note: "at the cage, waiting for you as booked", paid: plan.cr });
}
/** Chance a resident who is not a crew-mate says yes to sharing the cage when asked at the pit top: a cage slip's. */
export const ASK_COMES = 0.5;
/**
 * Who is at the pit top this shift and might share the cage: a resident who looked in at this whistle, whose lamp is
 * lit, who has not gone down, and whose box for this whistle's descent is free for one. Only while the person is up top with
 * no place booked for this whistle. `asked`: the person has had their answer this shift.
 */
export function atPitTop(ctx: Ctx): { id: string; name: string; crew: boolean; machine: string; asked: boolean }[] {
  const s = slice(ctx);
  if (s.descent || cageToday(ctx)) return [];
  const now = absWhistle(ctx); const at = ctx.boxes()[0];
  if (at === undefined) return [];
  // "Free for a descent" is the rule a booked rider's own visit is under (boxBarred): not spent below, in the Offices or
  // at a hearing. A box posted for anything else is given up for the ride, as the person's own is.
  return ctx.state.residents.filter((r) => !r.isPlayer && ctx.present(r.id) && ctx.lampLit(r.id) && !s.belowNow.some((x) => x.who === r.id) && !boxBarred(ctx, ctx.posting(r.id, at), at, ""))
    .map((r) => ({ id: r.id, name: r.name, crew: r.crewId === ctx.state.player.crewId, machine: machineFor(ctx, r.id).name, asked: s.asked?.[r.id] === now }));
}
/**
 * The person asks one resident at the pit top to share the cage, with one press. A crew-mate comes; anyone else comes
 * or not on one die at a cage slip's chance, leaned by what has passed between them. The press is used up for that
 * resident for the shift either way. One who comes is booked as an answered slip books them, pays its check, takes its
 * box and waits at the cage. Returns the one printed line, or why the ask cannot be made.
 */
export function askToRide(ctx: Ctx, id: string): { came: boolean; line: string } | string {
  const s = slice(ctx); const r = ctx.resident(id);
  const here = atPitTop(ctx).find((x) => x.id === id);
  if (!r || !here) return "Not at the pit top this shift.";
  if (here.asked) return `You have asked ${r.name} this shift.`;
  const now = absWhistle(ctx);
  s.asked = Object.fromEntries(Object.entries(s.asked ?? {}).filter(([, w]) => w === now));
  s.asked[id] = now;
  const yes = here.crew || ctx.rng(`deep.ask.${id}`)() < ctx.lean(ASK_COMES, id, "you");
  if (!yes) return { came: false, line: `${r.name} will not come down this shift.` };
  const booking: CageBooking = { id: `pit:${id}:${now}`, at: now, riders: ["you", id] };
  const plan = planBelow(ctx, id, ctx.rng(`deep.ask.plan.${id}`), true);
  if (!plan) return { came: false, line: `${r.name} would come, but is short of the check or the charge for the ride.` };
  (s.cage ??= []).push(booking);
  if (s.cage.length > 12) s.cage.splice(0, s.cage.length - 12);
  waitForYou(ctx, booking, id, plan);
  return { came: true, line: `${r.name} comes to the cage with ${here.machine} and will ride down with you this shift: one winder's check for the two of you, half each.` };
}
/** An understudy's own machine, as the yard keeps it (read defensively: the yard may not have one for them). */
export function machineFor(ctx: Ctx, id: string): { name: string; kind: Kind; pattern?: string } {
  const l = ctx.state.places.lines as { machines?: Record<string, { name?: unknown; kind?: unknown; pattern?: unknown }> } | undefined;
  const m = l && typeof l === "object" ? l.machines?.[id] : undefined;
  const kind = m && typeof m.kind === "string" && (KINDS as string[]).includes(m.kind) ? (m.kind as Kind) : KINDS[hashStr(`machine:${id}`) % KINDS.length]!;
  const name = m && typeof m.name === "string" && m.name ? m.name : `${(ctx.resident(id)?.name ?? id).split(" ")[0]!.toUpperCase()}'S ${kind.toUpperCase()}`;
  // The printed pattern the yard says it carries (works/engine/printed.ts, patternBuild reads it back).
  return m && m.kind === kind && typeof m.pattern === "string" ? { name, kind, pattern: m.pattern } : { name, kind };
}
/** "Saturday 14.00" for an absolute whistle in this era; "after the Audit" for one beyond it. */
function cageHour(ctx: Ctx, at: number): string {
  const sh = at - absWhistle(ctx, 0);
  return sh >= 0 && sh < SHIFTS_PER_ERA ? ctx.when(sh).replace(/^Era \d+, (Week \d+, )?/, "") : "after the Audit";
}
/** A rider by name, as the other side's report reads it: the person by their own name. */
const riderName = (ctx: Ctx, id: string) => (id === "you" ? playerName(ctx) : ctx.resident(id)?.name ?? id);
/** A rider as the cage list at the pit top reads it, which only the person reads. */
const listName = (ctx: Ctx, id: string) => (id === "you" ? "you" : riderName(ctx, id));
/**
 * Settle a booking: hand half the check back to each rider who went down when both did, and say what happened to each
 * side in EV.slipDone. `went` is who rode; `paid` what each rider paid for the check before any half came back.
 */
function settleCage(ctx: Ctx, b: CageBooking, went: string[], paid: Record<string, number>): void {
  if (b.settled) return;
  b.settled = true;
  const [asker, answerer] = b.riders as [string, string];
  const hour = cageHour(ctx, b.at);
  const A = riderName(ctx, asker), B = riderName(ctx, answerer);
  const rodeA = went.includes(asker), rodeB = went.includes(answerer);
  const full = (who: string) => paid[who] ?? TUNE.checkCr;
  let ask = "", ans = "";
  if (rodeA && rodeB) {
    // One check for the two of them, half each, when both paid one: an understudy paid the whole and has half back;
    // the person riding second paid only half at the press (checkCredits). A cage free by notice halves nothing.
    const both = (paid[asker] ?? 0) > 0 && (paid[answerer] ?? 0) > 0;
    let each = 0;
    if (both) for (const w of [asker, answerer]) {
      const half = Math.floor(paid[w]! / 2);
      if (w !== "you") ctx.credit(w, half, "the winder's check, shared");
      each = paid[w]! - half;
    }
    const terms = both ? `: the check was halved, ${each} cr each` : "";
    ask = `${B} rode down with you at ${hour}${terms}.`;
    ans = `You rode down with ${A} at ${hour}${terms}.`;
  } else if (rodeA) {
    ask = `${B} did not come to the cage at ${hour}. You rode alone and paid the full check, ${full(asker)} cr.`;
    ans = `You did not come to the cage at ${hour}. ${A} rode down alone.`;
  } else if (rodeB) {
    ask = `You did not come to the cage at ${hour}. ${B} rode down alone.`;
    ans = `${A} did not come to the cage at ${hour}. You rode alone and paid the full check, ${full(answerer)} cr.`;
  } else {
    ask = `Nobody came to the cage at ${hour} for the place you booked with ${B}.`;
    ans = `Nobody came to the cage at ${hour} for the place ${A} booked with you.`;
  }
  // The cage list says the same of an understudy who rode.
  for (const x of slice(ctx).belowNow) {
    if (!b.riders.includes(x.who) || !went.includes(x.who)) continue;
    const other = x.who === asker ? answerer : asker;
    x.note = x.note.replace(/; (rode with|booked with) .*$/, "") + (went.includes(other) ? `; rode with ${listName(ctx, other)}, as booked` : `; booked with ${listName(ctx, other)}, who did not come`);
  }
  ctx.emit(EV.slipDone, { id: b.id, kind: "cage", from: asker, to: answerer, asker: ask, answerer: ans });
}
/** Bookings for this whistle with no person in them are settled once every understudy has gone down or not. */
function settleTownCage(ctx: Ctx): void {
  const s = slice(ctx); const now = absWhistle(ctx);
  for (const b of s.cage ?? []) {
    if (b.at !== now || b.settled || b.riders.includes("you")) continue;
    const went = b.riders.filter((w) => s.belowNow.some((x) => x.who === w));
    settleCage(ctx, b, went, Object.fromEntries(went.map((w) => [w, s.belowNow.find((x) => x.who === w)?.paid ?? 0])));
  }
}
/** The person's bookings for a whistle gone by that the person never rode: the next whistle says so. */
function settleMissedCage(ctx: Ctx): void {
  const s = slice(ctx); const now = absWhistle(ctx);
  for (const b of s.cage ?? []) {
    if (b.at >= now || b.settled || !b.riders.includes("you")) continue;
    // belowNow still holds that whistle's cage list.
    const went = b.wait ? [b.wait.who] : b.at === now - 1 ? b.riders.filter((w) => w !== "you" && s.belowNow.some((x) => x.who === w)) : [];
    const paid = Object.fromEntries(went.map((w) => [w, s.belowNow.find((x) => x.who === w)?.paid ?? TUNE.checkCr]));
    // The rider who waited at the cage for the person goes down alone now, on the errand it chose, as its own descent
    // would have gone at the whistle it looked in at.
    if (b.wait && ctx.resident(b.wait.who)) {
      const w = b.wait; delete b.wait;
      const note = goBelow(ctx, w.who, errandOf(ctx, w.errand), mulberry(w.seed));
      const name = riderName(ctx, w.who);
      ctx.notice(`${name} waited at the cage for you at ${cageHour(ctx, b.at)} and went down alone: ${note.replace(/; /g, ", ")}.`, { cause: name, place: "deep" });
    }
    settleCage(ctx, b, went, paid);
  }
}
/**
 * The person's place in the cage at this whistle, unsettled: who it is booked with, and whether they came (went down
 * at this whistle). An understudy who did not look in, or whose box was taken, did not come.
 */
export function cageToday(ctx: Ctx): { booking: CageBooking; mate: string; name: string; came: boolean; paid: number } | null {
  const s = slice(ctx); const now = absWhistle(ctx);
  for (const b of s.cage ?? []) {
    if (b.at !== now || b.settled || !b.riders.includes("you")) continue;
    const mate = b.riders.find((w) => w !== "you")!;
    const row = s.belowNow.find((x) => x.who === mate);
    return { booking: b, mate, name: ctx.resident(mate)?.name ?? mate, came: !!row, paid: row?.paid ?? 0 };
  }
  return null;
}
/** The person's booked rider at this whistle who has come and gone down, while the shared check is unused. */
export function sharedRide(ctx: Ctx): { booking: CageBooking; name: string } | null {
  const c = cageToday(ctx);
  return c && c.came ? { booking: c.booking, name: c.name } : null;
}
/** The person's places in the cage still to come, soonest first. */
export function cageBooked(ctx: Ctx): { at: number; with: string }[] {
  const now = absWhistle(ctx);
  return (slice(ctx).cage ?? []).filter((b) => b.at >= now && !b.used && !b.settled && b.riders.includes("you"))
    .sort((a, b) => a.at - b.at).map((b) => ({ at: b.at, with: b.riders.filter((w) => w !== "you").map((w) => ctx.resident(w)?.name ?? w).join(" and ") }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Docket and badge

export function nextInset(ctx: Ctx): number | null {
  const s = slice(ctx);
  for (let l = 1; l <= LEVELS; l++) if (!s.insets.includes(l)) return l;
  return null;
}
export function docket(ctx: Ctx): DocketLine[] {
  const s = slice(ctx); const out: DocketLine[] = []; const go = { place: "deep" };
  const d = s.descent; const week = ctx.week();
  if (d?.pending?.orders) out.push({ span: "yours", text: `A face is begun on Level ${d.level}: back to the refuge before the whistle, or the machine fights the rest alone`, pay: d.visit.faces[d.pending.chamber] ? facePays(ctx, d.visit.faces[d.pending.chamber]!, d.level) : "what the face pays", mark: true, go });
  if (d) out.push({ span: "yours", text: `You are below on Level ${d.level}. Unbanked: ${carryText(d.carried)}`, pay: "what you carry, once banked at a refuge or brought up by the cage", mark: true, go });
  const ride = cageBooked(ctx)[0];
  if (ride) {
    const at = ride.at - absWhistle(ctx, 0); const sameEra = at < SHIFTS_PER_ERA;
    out.push({ span: at - ctx.state.clock.shift < 3 ? "tonight" : "week", text: `A place in the cage with ${ride.with}${sameEra ? ` at ${ctx.when(at).replace(/^Era \d+, /, "")}` : " after the Audit"}`,
      pay: "one winder's check for the two of you, half each, if they come", mark: at === ctx.state.clock.shift, go });
  }
  const mine = ctx.state.strays.filter((x) => x.wokenBy === ctx.state.player.crewId);
  for (const x of mine.slice(0, 1)) {
    const hoard = GOODS.reduce((n, g) => n + (x.hoard[g] ?? 0), 0);
    out.push(x.level > 0
      ? { span: "tonight", text: `${x.name}, Class ${x.grade}, woken by your branch, is on Level ${x.level} and walking up`, pay: `${x.bounty} cr bounty${hoard ? ` and ${hoard} crates it has eaten` : ""}`, mark: true, go }
      : { span: "tonight", text: `${x.name}, Class ${x.grade}, woken by your branch, has come up${x.lineId ? ` and denned by Line ${x.lineId}` : ""}`, pay: `${x.bounty} cr bounty${hoard ? ` and ${hoard} crates it has eaten` : ""}`, mark: true, go: { place: "lines" } });
  }
  const n = nextInset(ctx);
  if (n !== null) {
    const openNow = horizonOpen(ctx, n);
    const from = n === 1 || !s.insets.includes(n - 1) ? 1 : n - 1;
    out.push({
      span: openNow ? "tonight" : "week",
      text: openNow ? `Throw the inset switch on Level ${n}` : `${horizonOf(n).name} open in Week ${horizonOf(n).opensWeek}: the inset on Level ${n} is next`,
      pay: `a cage start on Level ${n} until the Audit; the ride from Level ${from} costs ${descentCost(ctx, from) + (n > from ? TUNE.shaft : 0)} charge and ${checkCredits(ctx, from)} cr, and your next box`, go,
      ...(openNow ? { charge: descentCost(ctx, from) + (n > from ? TUNE.shaft : 0) } : {}),
    });
  }
  const reachTo = Math.max(1, ...s.insets) + 1;
  const o = OFFICIALS.find((x) => !s.beaten.officials.includes(x.level) && x.level <= reachTo && horizonOpen(ctx, x.level));
  if (o) out.push({ span: "week", text: `${o.name} keeps ${o.post} on Level ${o.level}, Class ${classOf(ctx, o.level, 2)}`, pay: `about ${deepSum(o.level, 120)} cr of salvage, ${5 + o.level} brass, a ${deskGrade(o.level)} piece and his key`, go });
  for (const h of openHatches(ctx)) {
    if (jobDoneThisWeek(ctx, h.id) || out.length >= 5) continue;
    out.push({ span: "week", text: `${h.name}, Level ${h.level}: ${h.job[0]!.toLowerCase()}${h.job.slice(1)}`, pay: h.pays.replace(/\. (\w)/, (_, c: string) => `; ${c.toLowerCase()}`), go });
  }
  const m = MAINS.find((x) => houseOpen(ctx, horizonOf(x.level).n) && s.threw[x.id]?.week !== week && x.level <= reachTo);
  if (m && out.length < 6) {
    const cur = mainSetting(ctx, m); const to = cur.setting === m.settings[0] ? m.settings[1] : m.settings[0];
    out.push({ span: "week", text: `${m.house[0]!.toUpperCase()}${m.house.slice(1)} on Level ${m.level} stands open and you have not thrown the lever this week`, pay: `three shifts of ${m.name[0]!.toLowerCase()}${m.name.slice(1)} ${m.label[to]}. ${m.above[to] ?? ""}`.trim(), go });
  }
  return out.slice(0, 6);
}
// ---------------------------------------------------------------------------------------------------------------------
// Wants a resident may pin below (keeper three, R1b)

export const wantInset = (level: number) => `deep.inset.L${level}`;
export const wantKit = (key: string) => `deep.kit.${key}`;
/**
 * What a resident could pin here: the next inset they have not thrown on an open horizon (met when it is thrown, by
 * anyone's press of their own), and for the person a piece from the Stores hatch, bought with brass (met when drawn).
 * Read only and cheap: called for every understudy at a whistle.
 */
export function wants(ctx: Ctx, who: string): Want[] {
  const s = slice(ctx); const out: Want[] = [];
  const insets = who === "you" ? s.insets : s.res[who]?.insets ?? [];
  let next = 0;
  for (let l = 1; l <= LEVELS && !next; l++) if (!insets.includes(l) && horizonOpen(ctx, l)) next = l;
  if (next) {
    out.push({ id: wantInset(next), title: `The inset on Level ${next}`, go: { place: "deep" },
      needs: [{ of: "cr", have: Math.min(ctx.purse(who), TUNE.checkCr), need: TUNE.checkCr }, { of: "count", have: insets.length, need: next, label: "insets thrown" }] });
  }
  if (who === "you") {
    const held = new Set(ctx.state.player.kit.map((k) => String(k.data?.key ?? "")));
    for (const r of storesList(ctx)) {
      if (held.has(r.def.key) || /Wants a pit check/.test(r.why)) continue;
      out.push({ id: wantKit(r.def.key), title: `${r.def.name} from the Stores hatch`, go: { place: "deep", sub: "locker" }, needs: [{ of: "brass", have: Math.min(ctx.state.player.brass, r.price), need: r.price }] });
    }
  }
  return out;
}

/** The parts of the pit top, and the closed row each stands behind in a resident's first days. */
export const TOP_FOLDS = {
  about: "What Level {n} holds and pays", inForce: "In force below", section: "The twelve levels", lampRoom: "What you take down",
  below: "Who is below", hatches: "Other work below", mains: "The town's levers below", cast: "Who keeps each level",
} as const;
export type TopPart = "cage" | "slip" | keyof typeof TOP_FOLDS;
/**
 * R6, fewer nouns in the first hour: while `ctx.newcomer()` the pit top shows open only what a resident can act on (the
 * cage: go down, the check, the box it takes; the return slip of a descent made; a place in the cage booked with them)
 * and folds the rest, one closed row each. Afterwards nothing is folded.
 */
export function pitTopLayout(ctx: Ctx): { open: TopPart[]; folded: TopPart[] } {
  const all: TopPart[] = ["cage", "slip", "about", "inForce", "section", "lampRoom", "below", "hatches", "mains", "cast"];
  if (!ctx.newcomer()) return { open: all, folded: [] };
  const booked = !!cageToday(ctx) || cageBooked(ctx).length > 0;
  const open: TopPart[] = ["cage", "slip", ...(booked ? ["below" as const] : [])];
  return { open, folded: all.filter((p) => !open.includes(p) && (p !== "inForce" || inForce(ctx).length > 0)) };
}
export function badge(ctx: Ctx): string | undefined {
  const s = slice(ctx);
  if (s.descent) return `below, L${s.descent.level}`;
  const mine = ctx.state.strays.filter((x) => x.wokenBy === ctx.state.player.crewId && x.level > 0).length;
  if (mine) return plural(mine, "stray");
  return s.insets.length ? `inset ${Math.max(...s.insets)}` : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Start-up, and set pieces for screenshots

export function init(ctx: Ctx): void {
  const s = slice(ctx);
  issueStartingKit(ctx);
  ctx.on(EV.mainSet, (p) => { if (p && typeof p.main === "string") slice(ctx).mains[p.main] = { setting: String(p.setting), cause: String(p.cause ?? "the town"), shift: ctx.state.clock.shift }; });
  ctx.on(EV.audit, () => resetEra(ctx));
  ctx.on(EV.memo, (p) => onMemo(ctx, p));
  ctx.on(EV.answer, (p) => { if (p?.kind === "cage") onCageAnswer(ctx, p); });
  if (s.era !== ctx.state.clock.era) s.era = ctx.state.clock.era;
}
/** A descent in progress on Level 2 with a few chambers behind it, or one stopped at the threshold of its first face. */
export function demo(ctx: Ctx, kind: "demo" | "face", mate = false): void {
  const s = slice(ctx);
  if (s.descent) endDescent(ctx, "rang");
  startDescent(ctx, 2, { free: true });
  const d = s.descent!; const plan = planOf(ctx, 2);
  // With a neighbour: the person's crew-mate (or any resident) rides with them, as a booked place would have it.
  const nb = mate ? ctx.state.residents.find((r) => !r.isPlayer && r.crewId === ctx.state.player.crewId) ?? ctx.state.residents.find((r) => !r.isPlayer) : undefined;
  if (nb) {
    d.mate = { id: nb.id, name: nb.name, level: 2, machine: machineFor(ctx, nb.id), condition: 1, faces: 0, took: 0 };
    say(d, `${nb.name} rides the cage with you, as booked: a second lamp in the cage, and one winder's check for the two of you, half each. ${nb.name}'s ${d.mate.machine.name} goes with yours and fights beside it at every face.`);
  }
  d.visit.ambush = [];
  const road = plan.chambers.filter((c) => c.route !== undefined).sort((a, b) => a.route! - b.route!);
  const stopAt = kind === "face" ? plan.routeFaces[0]! : plan.inset;
  for (const c of road.slice(1)) {
    if (d !== s.descent) return;
    const r = move(ctx, c.id);
    if (!r.ok) break;
    if (r.what !== "moved") {
      if (kind === "face" && c.id === stopAt) return;
      const cfg = faceConfig(ctx)!;
      resolveFace(ctx, { won: true, how: "knockout", beats: 6, toolsLeft: { weld: Math.max(0, cfg.tools.weld - 1), fusee: cfg.tools.fusee }, condition: 0.55, beaten: cfg.units.map((u) => u.id), pitted: [], ...(cfg.mates ? { mateCondition: [0.7] } : {}) });
    }
    if (c.id === stopAt) break;
  }
  // Look into one side chamber on the way, so the plan shows more than the road.
  const here = plan.chambers[d.visit.at]!;
  const side = here.ways.map((w) => plan.chambers[w]!).find((c) => c.kind === "refuge" || c.kind === "cache" || c.kind === "passage");
  if (kind === "demo" && side && s.descent === d && !d.pending) { if (move(ctx, side.id).ok && !d.pending) move(ctx, here.id); }
}
