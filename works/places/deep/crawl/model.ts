/**
 * The descent seen from the cab: what the first-person view and the automap may show, worked out from the rules' own
 * sight (R.sight) and nothing else. No DOM: the check script reads it under Node.
 *
 * The bargain with the chart: the view never shows what the chart would not, and never less.
 *  - A chamber is drawn when the chart shows it as charted or lit. One that is only a "?" on the chart (frontier) is not
 *    drawn: its doorway opens on darkness, with its tell.
 *  - A side of a drawn chamber is known (an opening where a road runs, rock where none does) when the chamber is charted,
 *    is where the cab stands, or is lit and nearer than the lamp's reach (all its neighbours are lit then). At the edge
 *    of the lamp a side with no road shown is darkness.
 *  - A road is shown where the chart draws it: one end charted, or both ends lit.
 */
import type { Ctx } from "../../../core/types";
import type { Kind } from "../../../engine/api";
import { OLD_HANDS, horizonOf, mainOn } from "../data";
import * as R from "../rules";

/** Facing: 0 north (up the plan), 1 east, 2 south, 3 west. */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
export const DIR_WORD = ["north", "east", "south", "west"] as const;
export const left = (d: Dir): Dir => ((d + 3) % 4) as Dir;
export const right = (d: Dir): Dir => ((d + 1) % 4) as Dir;
export const about = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export function dirTo(a: { x: number; y: number }, b: { x: number; y: number }): Dir {
  return b.x > a.x ? 1 : b.x < a.x ? 3 : b.y < a.y ? 0 : 2;
}

/** How a side of a chamber stands, as far as the cab knows. */
export type Side = "open" | "wall" | "dark";
/** A road as the chart has it: dry, a low gallery passable now, under water, roof down. */
export type Road = "dry" | "low" | "flooded" | "fallen";
export type Known = "here" | "charted" | "lit" | "tell";

export interface UnitView { kind: Kind; grade: string; name: string }
export interface Cell {
  id: number; x: number; y: number;
  /** The chamber's kind as the chart shows it ("unknown" for a tell only). */
  kind: R.ChamberKind | "unknown";
  name: string;
  known: Known;
  /** Steps from the cab over the level's roads. */
  dist: number;
  /** Indexed by Dir. */
  sides: Side[];
  /** The road on each open side, by Dir (null where no road is shown). */
  roads: (Road | null)[];
  /** The neighbour on each side (chamber id), or -1. */
  next: number[];
  hot: "now" | "turned" | "";
  /** A face, a post, an official or a stray standing here and not yet settled. */
  units: UnitView[];
  /** The class plate as the chart shows it: the letters, or "?" when the lamp has not read it. */
  plate: string;
  role: R.FaceRole | "";
  /** 0 waiting, 1 beaten, 2 quiet. -1: no face here. */
  done: number;
  /** The face the cab stands at the threshold of. */
  pending: boolean;
  spent: boolean; locked: boolean; named: boolean;
  deadEnd: boolean;
  /** The horizon's plant worked here: the sluice wheel (Wet Levels) or the damper wheel (Hot End). */
  plant: "sluice" | "damper" | "";
  /** The inset switch thrown (by you, this era). */
  thrown: boolean;
  /** What the doorway gives away, for a chamber the lamp has not reached. */
  tell: string;
  /** The canary marks this face as the worst on the level. */
  worst: boolean;
  /** The side a cab most often comes in by (toward the shaft foot over the plan's roads): fixtures stand away from it. */
  entry: Dir;
  /** The side toward the next chamber along the road (the direction of travel), or -1 off the road. */
  onward: number;
  /** The sides that are the shaft's own (the foot's cage stands in a recess on one). -1 elsewhere. */
  cageSide: number;
}

export interface CrawlModel {
  descent: number; level: number; horizon: number; reach: number; at: number;
  cells: Cell[];
  /** Chamber id to its cell, for drawn and tell cells only. */
  byId: Record<number, Cell>;
  tideLow: boolean; sluice: boolean; damper: boolean;
  pending: { chamber: number; ambush: boolean; sent: boolean } | null;
  cells0: number; cellsMax: number;
  condition: number;
  /** The way into the level: the direction of the road from the shaft foot (or the inset), for the cab's first facing. */
  travel: Dir;
}

export function crawlModel(ctx: Ctx): CrawlModel | null {
  const st = R.slice(ctx); const d = st.descent;
  if (!d) return null;
  const plan = R.planOf(ctx, d.level); const v = d.visit; const sg = R.sight(ctx); const Hn = horizonOf(d.level).n;
  const at = v.at; const here = plan.chambers[at]!;
  const byXY = new Map(plan.chambers.map((c) => [`${c.x},${c.y}`, c]));
  // Steps from the cab, over every road (the lamp's own reckoning, as sight() takes it).
  const dist = new Map<number, number>([[at, 0]]); const q = [at];
  while (q.length) { const a = q.shift()!; for (const b of plan.chambers[a]!.ways) if (!dist.has(b)) { dist.set(b, dist.get(a)! + 1); q.push(b); } }
  const shown = (id: number) => sg.charted.has(id) || sg.lit.has(id);
  const roadShown = (a: number, b: number) => (sg.charted.has(a) || sg.frontier.has(a) || sg.lit.has(a)) && (sg.charted.has(b) || sg.frontier.has(b) || sg.lit.has(b))
    && (sg.charted.has(a) || sg.charted.has(b) || (sg.lit.has(a) && sg.lit.has(b)));
  const week = ctx.week();
  // How each chamber is first come to from the shaft foot: fixtures are placed by it, so they stand still as the cab moves.
  const parent = new Map<number, number>([[plan.foot, -1]]); const bq = [plan.foot];
  while (bq.length) { const a = bq.shift()!; for (const b of plan.chambers[a]!.ways) if (!parent.has(b)) { parent.set(b, a); bq.push(b); } }
  const routeNext = (c: R.Chamber) => plan.chambers.find((o) => o.route !== undefined && c.route !== undefined && o.route === c.route + 1 && c.ways.includes(o.id));
  const footNext = routeNext(plan.chambers[plan.foot]!) ?? plan.chambers[plan.chambers[plan.foot]!.ways[0] ?? plan.foot]!;
  const cells: Cell[] = []; const byId: Record<number, Cell> = {};
  for (const c of plan.chambers) {
    const isShown = shown(c.id); const isTell = !isShown && sg.frontier.has(c.id);
    if (!isShown && !isTell) continue;
    const known: Known = c.id === at ? "here" : sg.charted.has(c.id) ? "charted" : sg.lit.has(c.id) ? "lit" : "tell";
    const dd = dist.get(c.id) ?? 99;
    const sidesKnown = known === "here" || known === "charted" || (known === "lit" && dd < sg.reach);
    const sides: Side[] = []; const roads: (Road | null)[] = []; const next: number[] = [];
    for (let k = 0; k < 4; k++) {
      const n = byXY.get(`${c.x + DX[k]},${c.y + DY[k]}`);
      const way = !!n && c.ways.includes(n.id);
      next.push(n && way ? n.id : -1);
      const rs = way && roadShown(c.id, n!.id);
      sides.push(rs ? "open" : sidesKnown ? (way ? "open" : "wall") : "dark");
      if (way && (rs || sidesKnown)) {
        const key = R.edgeKey(c.id, n!.id);
        roads.push(R.fallShut(ctx, c.id, n!.id) ? "fallen" : R.wetShut(ctx, plan, c.id, n!.id) ? "flooded" : plan.wet.includes(key) ? "low" : "dry");
      } else roads.push(null);
    }
    const f = v.faces[c.id];
    const seenNow = v.seen.includes(c.id);
    const knowKind = known !== "tell";
    const knowPlate = !!f && (sg.lit.has(c.id) || seenNow || d.pending?.chamber === c.id || f.done > 0 || !!d.issue.flags.plates || c.kind === "boss" || c.kind === "office");
    const kind: Cell["kind"] = !knowKind ? "unknown" : f && f.role === "ambush" ? "face" : c.kind;
    const units: UnitView[] = knowKind && f && f.done === 0 ? f.units.map((u) => ({ kind: u.kind, grade: u.grade, name: u.name })) : [];
    const plate = !f || !knowKind ? "" : knowPlate ? f.units.map((u) => u.grade).join("") : "?";
    const cell: Cell = {
      id: c.id, x: c.x, y: c.y, kind, name: knowKind ? c.name : "", known, dist: dd, sides, roads, next,
      hot: !knowKind ? "" : R.hotNow(v, c) ? "now" : c.hot || c.hot2 ? "turned" : "",
      units: knowPlate ? units : units.map((u) => ({ ...u, grade: "?", name: "" })),
      plate, role: f && knowKind ? f.role : "", done: f && knowKind ? f.done : -1,
      pending: !!d.pending && d.pending.chamber === c.id,
      spent: knowKind && c.kind === "cache" && st.cachesTaken[R.cacheKey(d.level, c.id)] === week,
      locked: knowKind && c.kind === "cache" && v.locked.includes(c.id) && seenNow,
      named: knowKind && c.kind === "cache" && R.isNamed(ctx, d.level, c),
      deadEnd: c.ways.length === 1 && c.kind === "passage",
      plant: knowKind && (c.kind === "foot" || c.kind === "inset") ? (Hn === 2 ? "sluice" : Hn === 3 ? "damper" : "") : "",
      thrown: c.kind === "inset" && st.insets.includes(d.level),
      tell: known === "tell" ? R.tellsFor(ctx, c.id) : "",
      worst: v.worst === c.id && !!f && f.done === 0,
      entry: entryOf(c, plan.chambers[parent.get(c.id) ?? -1], footNext),
      onward: (() => { const n = routeNext(c); return n ? dirTo(c, n) : -1; })(),
      cageSide: c.kind === "foot" ? cageSideOf(c, footNext, byXY) : -1,
    };
    cells.push(cell); byId[c.id] = cell;
  }
  // The road runs west to east: the cab first faces along it from where the cage set it down.
  const nextOnRoad = plan.chambers.find((c) => c.route !== undefined && here.route !== undefined && c.route === here.route + 1 && here.ways.includes(c.id));
  const travel: Dir = nextOnRoad ? dirTo(here, nextOnRoad) : here.ways.length ? dirTo(here, plan.chambers[here.ways[0]!]!) : 1;
  return {
    descent: d.id, level: d.level, horizon: Hn, reach: sg.reach, at, cells, byId,
    tideLow: R.tideLow(ctx, d.level), sluice: !!v.sluice, damper: !!v.damper,
    pending: d.pending ? { chamber: d.pending.chamber, ambush: d.pending.ambush, sent: !!d.pending.sent } : null,
    cells0: d.cells, cellsMax: d.cellsMax, condition: d.condition, travel,
  };
}

function entryOf(c: R.Chamber, parent: R.Chamber | undefined, footNext: { x: number; y: number }): Dir {
  return parent ? dirTo(c, parent) : about(dirTo(c, footNext));
}
/** The wall the cage's recess is cut into at the shaft foot: behind the cab as the cage sets it down, else a side with no road. */
function cageSideOf(c: R.Chamber, footNext: { x: number; y: number }, byXY: Map<string, R.Chamber>): number {
  const ahead = dirTo(c, footNext);
  const solid = (d: Dir) => { const n = byXY.get(`${c.x + DX[d]},${c.y + DY[d]}`); return !n || !c.ways.includes(n.id); };
  for (const d of [about(ahead), left(ahead), right(ahead)]) if (solid(d)) return d;
  return -1;
}

/**
 * What a step from one chamber to the next costs, as the rules will take it: one cell, and on hot plate the Hot End's
 * share of the machine (double off hot on to hot). A face stops the cab at its threshold, which takes no heat.
 */
export function stepCost(ctx: Ctx, m: CrawlModel, from: number, to: number): { cells: number; take: number } {
  const d = R.slice(ctx).descent; const a = m.byId[from], b = m.byId[to];
  if (!d || !b) return { cells: 1, take: 0 };
  const face = b.units.length > 0 && b.done === 0;
  const take = b.hot === "now" && !face && !d.issue.flags.grit ? R.hotTake(ctx) * (a?.hot === "now" ? 2 : 1) : 0;
  return { cells: 1, take };
}

/** The neighbour the cab would step into facing `dir`, and why it cannot, as the rules say it. */
export function stepTarget(ctx: Ctx, dir: Dir): { to: number; why: string | null } {
  const d = R.slice(ctx).descent;
  if (!d) return { to: -1, why: "You are at the pit top." };
  const plan = R.planOf(ctx, d.level); const here = plan.chambers[d.visit.at]!;
  const n = plan.chambers.find((c) => c.x === here.x + DX[dir] && c.y === here.y + DY[dir]);
  if (!n || !here.ways.includes(n.id)) return { to: -1, why: `Rock to the ${DIR_WORD[dir]}. No road runs that way.` };
  return { to: n.id, why: R.canMove(ctx, n.id) };
}

// ---------------------------------------------------------------------------------------------------------------------
// The things that stand in a chamber, as plate ids of the deep art set

const HZ = ["", "h1", "h2", "h3", "h4"];
const CACHE = ["", "cache-bonded", "cache-sump", "cache-crib", "cache-magazine"];
const MAIN: Record<number, string> = { 3: "main-conveyor", 6: "main-sluice", 9: "main-damper", 12: "main-shutter" };
const DRESS: Record<number, string[]> = { 1: ["h1-racking", "h1-crates"], 2: ["h2-pipes", "h2-pump"], 3: ["h3-slag", "h3-furnace-door"], 4: ["h4-tub", "h4-props"] };

export const wallId = (Hn: number) => `deep/${HZ[Hn]}-wall`;
export const floorId = (Hn: number) => `deep/${HZ[Hn]}-floor`;
export const roofId = (Hn: number) => `deep/${HZ[Hn]}-roof`;
export const unitId = (u: UnitView, role: string) => (role === "boss" ? "deep/unit-boss" : role === "stray" || role === "woken" ? "deep/unit-stray" : `deep/unit-${u.kind}`);

/** The plate that stands in a chamber for its kind (not counting machines), and how tall it stands in metres. */
export function thingFor(cell: Cell, level: number, Hn: number, seed: number): { id: string; height: number } | null {
  switch (cell.kind) {
    case "foot": return { id: "deep/foot-cage", height: 2.25 };
    case "inset": return { id: "deep/inset-lever", height: 1.7 };
    case "shaft": return { id: "deep/shaft-down", height: 1.3 };
    case "gate": return { id: "deep/gate", height: 2.2 };
    case "cache": return { id: `deep/${CACHE[Hn]}`, height: Hn === 4 ? 2.0 : 1.35 };
    case "refuge": return { id: "deep/refuge-door", height: 2.0 };
    case "hatch": return { id: "deep/hatch", height: 1.1 };
    case "store": return { id: "deep/store-counter", height: 1.7 };
    case "office": return { id: "deep/office-door", height: 2.1 };
    case "main": return { id: `deep/${MAIN[level] ?? "main-wheel"}`, height: 1.9 };
    case "passage": {
      if (cell.deadEnd) return null;
      const list = DRESS[Hn] ?? [];
      // About two passages in three carry something of the horizon's.
      return seed % 3 === 0 ? null : { id: `deep/${list[seed % list.length]}`, height: Hn === 1 ? 2.0 : 1.3 };
    }
    default: return null;
  }
}
export function plantFor(cell: Cell): { id: string; height: number } | null {
  return cell.plant === "sluice" ? { id: "deep/main-wheel", height: 1.3 } : cell.plant === "damper" ? { id: "deep/main-damper", height: 1.5 } : null;
}
export function mainOf(level: number) { return mainOn(level); }
export function handOn(level: number) { return OLD_HANDS.find((h) => h.level === level); }
