/**
 * The Company's printed patterns: for each kind of machine, the stock pattern and three variants of it made by rule. A
 * neighbour who goes to the bench (works/places/lines/rules.ts, `simBench`) chooses among these and fits nothing else,
 * so there are only so many machines in the town, and their trial fights can be worked out ahead of time
 * (./printed-odds.ts, made by `npx tsx scripts/works-printed-bake.ts`). No DOM.
 *
 *   stock   the stock pattern of the kind, as issued
 *   heavy   six points moved from the drive motors to armour plate
 *   light   six points moved from armour plate to the drive motors
 *   pit     the pit rule put first on the card: for a grabber or a ram the rule that takes a machine to the pit, for
 *           any other kind a rule to back away from the open pit, since it has no way to put a machine in one
 */
import { LEVEL_COST, MAX_LEVEL, type PartKey, type Rule } from "../../shared/build";
import type { Kind } from "./api";
import { stockBench, validateBench, type BenchBuild } from "./bench";
import { PRINTED_ODDS } from "./printed-odds";

export type Printed = "stock" | "heavy" | "light" | "pit";
export const PRINTED: Printed[] = ["stock", "heavy", "light", "pit"];
/** Points moved from one part to another in the heavy and light patterns. */
export const MOVE_POINTS = 6;
const PIT_MOVES = new Set(["drag_to_pit", "shove_to_pit"]);
/** The rule a kind with no way to put a machine in the pit is given at the head of its card in the pit pattern. */
export const KEEP_OFF_PIT: Rule = {
  id: "pit", when: [{ s: "arena.pitOpen", op: "is", v: true }, { s: "arena.pitDist", op: "<", v: 3 }], maneuver: "retreat", target: "policy", danger: 0.2, dangerIfThreat: 0.5, note: "",
};

/**
 * Move `points` from part `from` to part `to`: notches come off `from` until that many points are freed (the drive
 * motors keep one notch, so the machine still moves), and `to` takes as many notches as the freed points buy.
 */
function shift(b: BenchBuild, from: PartKey, to: PartKey, points: number): BenchBuild | null {
  const out = JSON.parse(JSON.stringify(b)) as BenchBuild;
  const floor = from === "motor" ? 1 : 0;
  let freed = 0, gained = 0;
  while (freed < points && out.levels[from] > floor && out.levels[to] < MAX_LEVEL) {
    const l = out.levels[from];
    freed += LEVEL_COST[l]! - LEVEL_COST[l - 1]!;
    out.levels[from] = l - 1;
    for (;;) {
      const t = out.levels[to];
      if (t >= MAX_LEVEL) break;
      const step = LEVEL_COST[t + 1]! - LEVEL_COST[t]!;
      if (gained + step > freed) break;
      out.levels[to] = t + 1;
      gained += step;
    }
  }
  return gained > 0 ? out : null;
}

const cache = new Map<string, BenchBuild | null>();
/** A printed pattern of a kind, or null where the rule cannot make one (a part already at the top or at nothing). */
export function printedPattern(kind: Kind, which: Printed): BenchBuild | null {
  const key = `${kind}.${which}`;
  if (cache.has(key)) { const hit = cache.get(key)!; return hit ? JSON.parse(JSON.stringify(hit)) as BenchBuild : null; }
  const stock = stockBench(kind);
  let out: BenchBuild | null = null;
  if (which === "stock") out = stock;
  else if (which === "heavy") out = shift(stock, "motor", "armor", MOVE_POINTS);
  else if (which === "light") out = shift(stock, "armor", "motor", MOVE_POINTS);
  else {
    const rules = stock.logic.rules, at = rules.findIndex((r) => PIT_MOVES.has(r.maneuver));
    if (at > 0) { const [r] = rules.splice(at, 1); rules.unshift(r!); out = stock; }
    else if (at < 0 && stock.techniques.includes("retreat") && rules.length < 10) { rules.unshift(JSON.parse(JSON.stringify(KEEP_OFF_PIT)) as Rule); out = stock; }
  }
  if (out && !validateBench(out).ok) out = null;
  cache.set(key, out);
  return out ? JSON.parse(JSON.stringify(out)) as BenchBuild : null;
}

/**
 * The build an understudy's machine carries, as the yard keeps it (`places.lines.machines[id]`: `{ name, kind, pattern? }`).
 * This is the one reading of that entry every other place makes (the Audit, the Deep, the Tote, the knock-on), so the
 * yard's slice can change shape behind it: null for the stock pattern, a machine of another kind, or anything unreadable.
 */
export function patternBuild(m: unknown, kind: Kind): BenchBuild | null {
  const e = m && typeof m === "object" ? (m as { kind?: unknown; pattern?: unknown }) : null;
  if (!e || e.kind !== kind || typeof e.pattern !== "string" || e.pattern === "stock" || !(PRINTED as string[]).includes(e.pattern)) return null;
  return printedPattern(kind, e.pattern as Printed);
}

/** Which printed pattern a fitted build is: "stock" for none (the stock pattern), null for a build of anyone's own. */
export function printedOf(kind: Kind, build: unknown): Printed | null {
  if (build === undefined || build === null) return "stock";
  const text = JSON.stringify(build);
  for (const p of PRINTED) {
    const b = printedPattern(kind, p);
    if (b && JSON.stringify(b) === text) return p;
  }
  return null;
}

/** What a printed pattern is, in the Company's words, against the stock pattern of its kind. */
export function printedWords(kind: Kind, which: Printed): string {
  const b = printedPattern(kind, which), s = stockBench(kind);
  if (which === "stock" || !b) return `the stock ${kind}`;
  if (which === "heavy") return `the heavy ${kind}: drive motors ${s.levels.motor} to ${b.levels.motor}, armour plate ${s.levels.armor} to ${b.levels.armor}`;
  if (which === "light") return `the light ${kind}: armour plate ${s.levels.armor} to ${b.levels.armor}, drive motors ${s.levels.motor} to ${b.levels.motor}`;
  return PIT_MOVES.has(b.logic.rules[0]!.maneuver) ? `the ${kind} with its pit rule put first on the card` : `the ${kind} with a rule to back off the open pit put first on the card`;
}

/**
 * The kept trial fights of the printed patterns (./printed-odds.ts), keyed as fight.ts keys a pairing: the short names
 * the table is written with ("@saw.heavy") are put back to the machine's whole key, build and all.
 */
export function printedTable(): Record<string, number> {
  const long = (m: string) => {
    const hit = /^@([a-z]+)\.([a-z]+)$/.exec(m);
    if (!hit) return m;
    const b = printedPattern(hit[1] as Kind, hit[2] as Printed);
    return b ? `${hit[1]}|60|tree||${JSON.stringify(b)}` : m;
  };
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(PRINTED_ODDS)) out[k.split(">").map(long).join(">")] = v;
  return out;
}
