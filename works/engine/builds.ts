/**
 * From a Fighter (plain JSON) to the machine the simulator runs: its build, its brain's handicap, and what to say
 * about it. No DOM.
 *
 * POINTS. The stock builds are "60-point" machines that spend 48 to 60. `points` is read against that: a fighter at
 * 60 is the stock build untouched, a fighter at 54 is the stock build with 6 points taken off, one at 72 has 12 put
 * on. That keeps more points meaning a stronger machine for every kind, which filling each kind to an absolute
 * budget would not (a stock torch spends 48).
 *
 * THE LADDER. Company classes A to I are the nine grades measured in scripts/difficulty-ladder.ts: the trained net
 * with a softmax temperature over its own ranking, a one second decision cadence on every handicapped grade, and
 * build points shed by that script's "flatten" rule. Class I is the net as shipped.
 */
import { stockBuild } from "../../shared/bots/index";
import { BUDGET, LEVEL_COST, MAX_LEVEL, PART_INFO, PART_KEYS, TECHNIQUE_BY_M, WEAPONS, cloneBuild, costOf, derive, normalizeBuild, validateBuild, type BotBuild, type PartKey } from "../../shared/build";
import { BOT_KINDS, type BotKind } from "../../shared/types";
import type { ClassLetter, Fighter, Kind } from "./api";
// bench.ts imports this module in turn; each uses the other only inside functions, so the circle is harmless.
import { legalBuild } from "./bench";

export interface Handicap {
  /** Softmax temperature over the net's values (1.0 = 100 hp); 0 = the net's own choice. */
  temp: number;
  /** Seconds between decisions; undefined = the build's own (its sensors). */
  cadence?: number;
  /** Build points taken off. */
  shed: number;
}

export const LADDER: Record<ClassLetter, Handicap & { label: string; blurb: string; elo: number }> = {
  A: { temp: 0.4, cadence: 1, shed: 15, label: "Class A", blurb: "Greenhorn. Fifteen points light and slow to settle on anything.", elo: -333 },
  B: { temp: 0.4, cadence: 1, shed: 12, label: "Class B", blurb: "Rookie. Twelve points light, and changes its mind.", elo: -253 },
  C: { temp: 0.3, cadence: 1, shed: 12, label: "Class C", blurb: "Novice. Twelve points light, steadier in its habits.", elo: -203 },
  D: { temp: 0.3, cadence: 1, shed: 6, label: "Class D", blurb: "Amateur. Six points light.", elo: -149 },
  E: { temp: 0.3, cadence: 1, shed: 0, label: "Class E", blurb: "Journeyman. A full build, driven loosely.", elo: -88 },
  F: { temp: 0.2, cadence: 1, shed: 0, label: "Class F", blurb: "Regular. About the measure of a stock machine on its rule tree.", elo: -17 },
  G: { temp: 0.1, cadence: 1, shed: 0, label: "Class G", blurb: "Veteran. Seldom takes the worse option.", elo: 67 },
  H: { temp: 0.06, cadence: 1, shed: 0, label: "Class H", blurb: "Contender. Very nearly the Company's best driving.", elo: 123 },
  I: { temp: 0, shed: 0, label: "Class I", blurb: "Champion. The Company's best, with nothing held back.", elo: 201 },
};

/* ------------------------------------------------------------------------------------------------ */
/* Shrinking and growing a build                                                                     */
/* ------------------------------------------------------------------------------------------------ */

/** The "flatten" rule of scripts/difficulty-ladder.ts: the highest part loses a level until the build fits, then the dearest techniques go. */
export function flatten(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  while (costOf(b).total > budget) {
    let pick: PartKey | null = null;
    for (const k of PART_KEYS) if (b.levels[k] > 0 && (pick === null || b.levels[k] >= b.levels[pick])) pick = k;
    if (pick === null) break;
    b.levels[pick]--;
  }
  while (costOf(b).total > budget) {
    let pick = -1;
    for (let i = 0; i < b.techniques.length; i++) {
      const m = b.techniques[i]!;
      const c = TECHNIQUE_BY_M[m]?.cost ?? 0;
      if (m === "engage" || c === 0) continue;
      if (pick < 0 || c >= (TECHNIQUE_BY_M[b.techniques[pick]!]?.cost ?? 0)) pick = i;
    }
    if (pick < 0) break;
    const gone = b.techniques[pick]!;
    b.techniques.splice(pick, 1);
    b.logic.rules = b.logic.rules.filter((r) => r.maneuver !== gone);
  }
  return b;
}

/** The mirror of flatten: the lowest part that still fits gains a level until nothing more fits. */
export function grow(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  for (;;) {
    const left = budget - costOf(b).total;
    let pick: PartKey | null = null;
    for (const k of PART_KEYS) {
      const lv = b.levels[k];
      if (lv >= MAX_LEVEL || LEVEL_COST[lv + 1]! - LEVEL_COST[lv]! > left) continue;
      if (pick === null || lv < b.levels[pick]) pick = k;
    }
    if (pick === null) break;
    b.levels[pick]++;
  }
  return b;
}

/** The stock build of a kind moved by `delta` points from what it spends as stock. */
function stockAt(kind: BotKind, delta: number): BotBuild {
  const stock = stockBuild(kind);
  if (!delta) return stock;
  const target = Math.max(0, costOf(stock).total + delta);
  return delta < 0 ? flatten(stock, target) : grow(stock, target);
}

/* ------------------------------------------------------------------------------------------------ */
/* Fighter to build                                                                                  */
/* ------------------------------------------------------------------------------------------------ */

const isKind = (k: unknown): k is BotKind => typeof k === "string" && (BOT_KINDS as string[]).includes(k);

export interface Resolved {
  build: BotBuild;
  kind: BotKind;
  /** True when the fighter carried its own build. */
  custom: boolean;
  brain: "tree" | "net";
  handicap: Handicap | null;
  /** Everything about the fighter that can change a fight, as a string: equal keys fight identically. */
  key: string;
}

const resolvedCache = new Map<string, Resolved>();

/** The part of a fighter that matters in a fight. Names, ids and owners do not. */
function fighterKey(f: Fighter): string {
  const pts = Number.isFinite(f.points) ? Math.round(f.points) : BUDGET;
  return `${f.kind}|${pts}|${f.brain === "net" ? "net" : "tree"}|${f.grade ?? ""}|${f.build === undefined || f.build === null ? "" : JSON.stringify(f.build)}`;
}

/**
 * `asWritten` takes a fighter's own build whether or not it is legal: for drawing a half-finished sheet on the bench,
 * never for a fight.
 */
export function resolve(f: Fighter, asWritten = false): Resolved {
  const key = `${fighterKey(f)}${asWritten ? "|as written" : ""}`;
  const hit = resolvedCache.get(key);
  if (hit) return hit;
  const kind: BotKind = isKind(f.kind) ? f.kind : "saw";
  // A build of a resident's own goes to a fight only if the bench would pass it (60 points, its own kind's
  // techniques, a card the simulator can run). One that would be refused fights as the stock pattern of its kind.
  const custom = !!f.build && typeof f.build === "object" && (asWritten || legalBuild(f.build));
  let build: BotBuild;
  if (custom) {
    const raw = { ...(f.build as Record<string, unknown>) };
    if (!isKind(raw.kind)) raw.kind = kind;
    build = normalizeBuild(raw, stockBuild, "works");
  } else {
    const pts = Number.isFinite(f.points) ? Math.round(f.points) : BUDGET;
    build = stockAt(kind, pts - BUDGET);
  }
  const handicap = f.grade && LADDER[f.grade] ? LADDER[f.grade] : null;
  if (handicap && handicap.shed > 0) build = flatten(build, Math.max(0, costOf(build).total - handicap.shed));
  const out: Resolved = { build, kind: build.kind, custom, brain: f.brain === "net" ? "net" : "tree", handicap, key };
  if (resolvedCache.size > 400) resolvedCache.clear();
  resolvedCache.set(key, out);
  return out;
}

/* ------------------------------------------------------------------------------------------------ */
/* Describing a fighter                                                                              */
/* ------------------------------------------------------------------------------------------------ */

const KIND_WORD: Record<Kind, string> = { saw: "saw", hammer: "hammer", grabber: "grabber", flipper: "flipper", spinner: "spinner", torch: "torch", ram: "ram" };

export function describeFighter(f: Fighter): { points: number; legal: boolean; lines: string[] } {
  const r = resolve(f);
  const cost = costOf(r.build);
  const errors = validateBuild(r.build).filter((p) => p.level === "error" && !/needs a name/.test(p.text));
  const d = derive(r.build);
  const L = r.build.levels;
  const legal = cost.total <= BUDGET && errors.length === 0;
  const lines: string[] = [];
  const origin = r.custom ? "own pattern" : "stock pattern";
  lines.push(`${WEAPONS[r.kind].label}, ${origin}. ${cost.total} of ${BUDGET} points spent (${cost.parts} on parts, ${cost.techniques} on techniques).`);
  lines.push(`Frame ${d.hp} condition, armour ${Math.round(d.armor * 100)} per cent, ${d.maxSpeed.toFixed(1)} metres a second, ${d.weightClass}.`);
  lines.push(`Parts: ${PART_KEYS.filter((k) => L[k] > 0).map((k) => `${PART_INFO[k].label.toLowerCase()} ${L[k]}`).join(", ") || "none fitted"}.`);
  lines.push(`Techniques: ${r.build.techniques.map((m) => (TECHNIQUE_BY_M[m]?.label ?? m).toLowerCase()).join(", ")}.`);
  if (f.grade && r.handicap) {
    const h = r.handicap;
    lines.push(`${LADDER[f.grade].label}${h.shed ? `, ${h.shed} points short of pattern` : ""}. ${r.brain === "net" ? "Driven by the trained brain" : "Driven by its rule tree"}${r.brain === "net" && h.temp > 0 ? ", handicapped" : ""}.`);
  } else {
    lines.push(r.brain === "net" ? "Driven by the trained brain." : `Driven by its rule tree (${r.build.logic.rules.length} rules).`);
  }
  if (cost.total > BUDGET) lines.push(`Not legal for a hearing: ${cost.total - BUDGET} over the ${BUDGET} point allowance.`);
  for (const e of errors) if (!/over the/.test(e.text)) lines.push(`Not legal for a hearing: ${e.text}.`);
  // The parts catalogue is written in the arena's spelling; the Company's is British.
  return { points: cost.total, legal, lines: lines.map((l) => l.replace(/armor/g, "armour").replace(/stabilizer/g, "stabiliser")) };
}

export function kindWord(k: Kind): string {
  return KIND_WORD[k] ?? String(k);
}
