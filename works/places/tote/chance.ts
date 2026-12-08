/**
 * The Tote's trial fights, looked up. The book's price on a fight, and the matchmaker's eye on the town ground, are the
 * engine's chance from 24 trial fights between two machines as the public knows them (`ctx.engine.winChance`). The
 * public only ever knows machines of a small, fixed set: a stock pattern of a kind built to 51, 54, 57 or 60 points, or a
 * Company unit of a kind and a class. Every pairing of that set was fought once, by the same engine call, and kept in
 * odds.ts; a whistle reads the answer where it would otherwise fight 24 bouts for it (about a fifth of a second each
 * time the town meets a new pairing). Any other machine (a resident's own build) is fought out as before.
 *
 * Nothing about a price changes: the table holds exactly what `winChance` returns for that pairing. If the engine's
 * fights change, the table is stale; `npx tsx scripts/works-tote-check.ts` compares a sample of it with fresh trial
 * fights and says so, and `--bake` makes it again.
 */
import type { Ctx } from "../../core/types";
import type { Fighter } from "../../engine/api";
import { resolve } from "../../engine/builds";
import { ODDS48, ODDS_KEYS, ODDS_N, ODDS_RAW } from "./odds";

let index: Map<string, number> | null = null;
const indexOf = (key: string): number | undefined => (index ??= new Map(ODDS_KEYS.map((k, i) => [k, i]))).get(key);
/** The position of pair (i, j), i <= j, in the table's triangle. */
export const pairAt = (i: number, j: number, n = ODDS_KEYS.length): number => i * n - (i * (i - 1)) / 2 + (j - i);
/** The engine's own key for a machine: everything about it that can change a fight. */
export const machineKey = (f: Fighter): string => resolve(f).key;

/** The kept chance that `a` beats `b` in the 24 trial fights, or undefined if the pairing is not in the table. */
export function keptChance(a: Fighter, b: Fighter): number | undefined {
  const i = indexOf(machineKey(a)), j = indexOf(machineKey(b));
  if (i === undefined || j === undefined) return undefined;
  const lo = Math.min(i, j), hi = Math.max(i, j), at = pairAt(lo, hi);
  const raw = ODDS_RAW[at];
  const p = raw !== undefined ? raw : (ODDS48.charCodeAt(at) - 48) / 48;
  if (!(p >= 0 && p <= 1)) return undefined;
  return i <= j ? p : 1 - p;
}

/** The Tote's chance that `a` beats `b`: the table where the pairing is kept, the engine's trial fights otherwise. */
export function toteChance(ctx: Ctx, a: Fighter, b: Fighter): number {
  return keptChance(a, b) ?? ctx.engine.winChance(a, b);
}
export { ODDS_N };
