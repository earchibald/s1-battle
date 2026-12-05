/**
 * Does the arena produce sensible one-against-one fights below its 60-point budget? The game concept
 * proposes 30-point "companion" bots; nothing in the repository has been run at that budget.
 *
 *   npx tsx scripts/companion-fights.ts [matchesPerPairing=200] [seed=7] [rule=flatten|shape]
 *
 * What it does, all on stock rule trees (baseline brains, no Jev, no trained network):
 *   1. derives 45, 40, 30 and 20-point versions of the seven stock builds by one mechanical rule;
 *   2. round robins at 60 (the stock builds as they ship), 45 and 30 points, both seat orders;
 *   3. mismatches: a 30-point bot against a 20-point and a 40-point bot, other kinds and its own kind.
 *
 * THE RULE ("flatten", the default). Techniques are kept: they are the weapon's identity and the rule tree
 * is written against them. While the build costs more than the budget, take one level off the part whose
 * level is highest (the step that refunds the most, since level L costs L points more than level L-1).
 * Ties go to the part latest in PART_KEYS, so electronics and handling are shed before the weapon, and the
 * weapon before the chassis. Only when every part is at zero are paid techniques dropped, dearest first
 * (ties: latest installed), never Engage; rules for a dropped technique are stripped. The engine would
 * skip them anyway (shared/logic.ts runRules), and at 20 points and above no technique is ever dropped.
 *
 * "shape" is a second rule to see how much the answers lean on the first: every part level is multiplied
 * by the largest factor (searched in steps of 0.01) whose rounded levels fit the budget, and the points
 * rounding left over go back one level at a time to the part furthest below its stock level. The stock
 * build's emphasis survives instead of being planed flat.
 *
 * Names are left as the stock names because the controller's circling direction reads the length of the
 * bot's id (src/sim/controller.ts, "circle"); a renamed bot is not quite the same bot.
 */
import { stockBuild } from "../shared/bots/index";
import { LEVEL_COST, PART_KEYS, TECHNIQUE_BY_M, cloneBuild, costOf, derive, validateBuild, type BotBuild } from "../shared/build";
import { defFromBuild } from "../shared/logic";
import { BOT_KINDS, type BotKind } from "../shared/types";
import { quickSim } from "../src/sim/quicksim";

type RuleName = "flatten" | "shape";

/* ------------------------------------------------------------------------------------------------ */
/* Derivation                                                                                        */
/* ------------------------------------------------------------------------------------------------ */

function dropTechniquesUntil(b: BotBuild, budget: number) {
  while (costOf(b).total > budget) {
    let pick = -1;
    for (let i = 0; i < b.techniques.length; i++) {
      const m = b.techniques[i];
      const c = TECHNIQUE_BY_M[m]?.cost ?? 0;
      if (m === "engage" || c === 0) continue;
      if (pick < 0 || c >= (TECHNIQUE_BY_M[b.techniques[pick]]?.cost ?? 0)) pick = i;
    }
    if (pick < 0) break;
    const gone = b.techniques[pick];
    b.techniques.splice(pick, 1);
    b.logic.rules = b.logic.rules.filter((r) => r.maneuver !== gone);
  }
}

function flatten(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  while (costOf(b).total > budget) {
    let pick: (typeof PART_KEYS)[number] | null = null;
    for (const k of PART_KEYS) if (b.levels[k] > 0 && (pick === null || b.levels[k] >= b.levels[pick])) pick = k;
    if (pick === null) break;
    b.levels[pick]--;
  }
  dropTechniquesUntil(b, budget);
  return b;
}

function shape(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  for (let s = 100; s >= 0; s--) {
    for (const k of PART_KEYS) b.levels[k] = Math.round((stock.levels[k] * s) / 100);
    if (costOf(b).total <= budget) break;
  }
  // Rounding leaves points on the table. Spend them: one level back on the part furthest below its stock
  // level (ties: earliest in PART_KEYS), for as long as some such step fits.
  for (;;) {
    const left = budget - costOf(b).total;
    let pick: (typeof PART_KEYS)[number] | null = null;
    for (const k of PART_KEYS) {
      const gap = stock.levels[k] - b.levels[k];
      if (gap <= 0 || LEVEL_COST[b.levels[k] + 1] - LEVEL_COST[b.levels[k]] > left) continue;
      if (pick === null || gap > stock.levels[pick] - b.levels[pick]) pick = k;
    }
    if (pick === null) break;
    b.levels[pick]++;
  }
  dropTechniquesUntil(b, budget);
  return b;
}

function deriveAt(kind: BotKind, budget: number, rule: RuleName): BotBuild {
  const stock = stockBuild(kind);
  // 60 is the game as it ships: the stock build untouched, whatever it happens to cost.
  const b = budget >= 60 ? stock : rule === "shape" ? shape(stock, budget) : flatten(stock, budget);
  const cost = costOf(b).total;
  if (cost > budget) throw new Error(`${kind} at ${budget}: could not get under budget (${cost})`);
  const errors = validateBuild(b).filter((p) => p.level === "error");
  if (errors.length) throw new Error(`${kind} at ${budget}: ${errors.map((e) => e.text).join("; ")}`);
  return b;
}

/* ------------------------------------------------------------------------------------------------ */
/* Running                                                                                           */
/* ------------------------------------------------------------------------------------------------ */

interface Tally {
  matches: number;
  lengths: number[];
  judges: number;
  /** last_standing, loser fell in the pit / loser was destroyed */
  pit: number;
  destroyed: number;
  draws: number;
  /** Judged matches in which neither bot lost a tenth of its health. */
  untouched: number;
  /** Winner and exact length of every match: how many different fights there really were. */
  distinct: Set<string>;
}
const newTally = (): Tally => ({ matches: 0, lengths: [], judges: 0, pit: 0, destroyed: 0, draws: 0, untouched: 0, distinct: new Set() });

interface KindLog {
  matches: number;
  damage: number;
  seconds: number;
  pitted: number;
  destroyed: number;
}

interface PairResult {
  aWins: number;
  bWins: number;
  draws: number;
}

/**
 * N matches between two builds, half in each seat order (quickSim also alternates the two start corners
 * match by match). `a` and `b` must have different names.
 */
async function pairing(a: BotBuild, b: BotBuild, N: number, seed: number, tally: Tally, kinds?: Record<string, KindLog>): Promise<PairResult> {
  const out: PairResult = { aWins: 0, bWins: 0, draws: 0 };
  for (const order of [0, 1]) {
    const pair = order === 0 ? [a, b] : [b, a];
    const defs = pair.map((x, s) => defFromBuild({ ...x, id: `slot-${s}` }));
    let seen = 0;
    const res = await quickSim(defs, {
      matches: N / 2,
      seed: seed + order * 1000,
      onMatch: (_i, _res, w) => {
        seen++;
        const r = w.result!;
        tally.matches++;
        tally.lengths.push(w.fightTime);
        tally.distinct.add(`${a.name}|${b.name}|${r.winner}|${w.fightTime.toFixed(4)}|${w.bots.map((x) => x.hp.toFixed(2)).join("|")}`);
        if (r.reason === "judges") {
          tally.judges++;
          if (w.bots.every((x) => x.hpFrac > 0.9)) tally.untouched++;
        } else if (r.reason === "draw") tally.draws++;
        else if (w.bots.some((x) => x.eliminated === "pitted")) tally.pit++;
        else tally.destroyed++;
        if (kinds) {
          for (const x of w.bots) {
            const k = (kinds[x.kind] ??= { matches: 0, damage: 0, seconds: 0, pitted: 0, destroyed: 0 });
            k.matches++;
            k.damage += x.stats.damageDealt;
            k.seconds += w.fightTime;
            if (x.eliminated === "pitted") k.pitted++;
            if (x.eliminated === "destroyed") k.destroyed++;
          }
        }
      },
    });
    if (seen !== N / 2) throw new Error("quickSim did not report every match");
    out.aWins += res.wins[a.name] ?? 0;
    out.bWins += res.wins[b.name] ?? 0;
    out.draws += res.wins.draw ?? 0;
  }
  return out;
}

const share = (r: PairResult) => r.aWins / (r.aWins + r.bWins || 1);
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = xs.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const pct = (x: number) => `${Math.round(x * 100)}`.padStart(4);
const p1 = (x: number, of: number) => `${((100 * x) / (of || 1)).toFixed(1)}%`;
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);

function tallyLine(t: Tally): string {
  return (
    `length s: p10 ${quantile(t.lengths, 0.1).toFixed(0)}, median ${quantile(t.lengths, 0.5).toFixed(0)}, p90 ${quantile(t.lengths, 0.9).toFixed(0)}` +
    ` | ended by: destruction ${p1(t.destroyed, t.matches)}, pit ${p1(t.pit, t.matches)}, judges (clock ran out) ${p1(t.judges, t.matches)}, double knockout ${p1(t.draws, t.matches)}` +
    ` | judged with both bots above 90% health: ${t.untouched} of ${t.matches}`
  );
}

function describe(b: BotBuild): string {
  const c = costOf(b);
  const d = derive(b);
  const lv = PART_KEYS.map((k) => b.levels[k]).join(" ");
  return (
    `${b.kind.padEnd(8)} ${lv}   ${String(c.parts).padStart(2)}+${String(c.techniques).padStart(2)}=${String(c.total).padStart(2)}` +
    `   hp ${d.hp} mass ${d.mass.toFixed(2)} speed ${d.maxSpeed.toFixed(1)} accel ${d.accel.toFixed(1)} turn ${d.turnRate.toFixed(1)} armor ${Math.round(d.armor * 100)}%` +
    `   ${b.techniques.join(",")}`
  );
}

async function main() {
  const N = Number(process.argv[2] ?? 200);
  const seedArg = Number(process.argv[3] ?? 7);
  // quickSim plays match m on seed0 + m, so nearby seed arguments would replay mostly the same matches
  // (7 and 11 share 96 of every 100). Each argument gets its own block of a million instead.
  const seed = seedArg * 1_000_000;
  const rule = (process.argv[4] ?? "flatten") as RuleName;
  if (rule !== "flatten" && rule !== "shape") throw new Error("rule must be flatten or shape");
  if (!(N >= 2) || N % 2) throw new Error("matchesPerPairing must be an even number");
  const kinds: BotKind[] = [...BOT_KINDS];
  const BUDGETS = [60, 45, 40, 30, 20];
  const builds: Record<number, Record<BotKind, BotBuild>> = {};
  for (const B of BUDGETS) builds[B] = Object.fromEntries(kinds.map((k) => [k, deriveAt(k, B, rule)])) as Record<BotKind, BotBuild>;

  console.log(`companion-fights: ${N} matches per pairing, seed ${seedArg}, rule "${rule}". Level cost per part: ${LEVEL_COST.join("/")} for levels 0..5.`);
  console.log(`\n== Builds. Levels in the order ${PART_KEYS.join(" ")}; cost is parts+techniques=total.`);
  for (const B of BUDGETS) {
    console.log(`-- ${B} points${B === 60 ? " (stock, untouched)" : ""}`);
    for (const k of kinds) console.log(`  ${describe(builds[B][k])}`);
  }

  /* Round robins. */
  const matrices: Record<number, Record<string, Record<string, number>>> = {};
  for (const B of [60, 45, 30]) {
    const win: Record<string, Record<string, number>> = {};
    const tally = newTally();
    const log: Record<string, KindLog> = {};
    const stalls: { pair: string; judges: number; untouched: number; distinct: number }[] = [];
    for (let i = 0; i < kinds.length; i++) {
      for (let j = i + 1; j < kinds.length; j++) {
        // The pairing offsets are those of scripts/keeper-exposure.ts; the base seed is not (see above).
        const before = { judges: tally.judges, untouched: tally.untouched, distinct: tally.distinct.size };
        const r = await pairing(builds[B][kinds[i]], builds[B][kinds[j]], N, seed + i * 37 + j, tally, log);
        stalls.push({ pair: `${kinds[i]}-${kinds[j]}`, judges: tally.judges - before.judges, untouched: tally.untouched - before.untouched, distinct: tally.distinct.size - before.distinct });
        (win[kinds[i]] ??= {})[kinds[j]] = share(r);
        (win[kinds[j]] ??= {})[kinds[i]] = 1 - share(r);
      }
    }
    matrices[B] = win;
    console.log(`\n== Round robin at ${B} points. Row's win share against column (%), draws left out.`);
    console.log(`${"".padEnd(9)}${kinds.map((k) => k.slice(0, 4).padStart(5)).join("")}   mean  | dmg dealt/min  destroyed  pitted (share of its matches)`);
    const means: number[] = [];
    for (const k of kinds) {
      const others = kinds.filter((c) => c !== k);
      const m = mean(others.map((c) => win[k][c]));
      means.push(m);
      const row = kinds.map((c) => (c === k ? "    -" : ` ${pct(win[k][c])}`)).join("");
      const l = log[k];
      console.log(`${k.padEnd(9)}${row}   ${pct(m)}  | ${((l.damage / l.seconds) * 60).toFixed(0).padStart(13)}  ${p1(l.destroyed, l.matches).padStart(9)}  ${p1(l.pitted, l.matches).padStart(6)}`);
    }
    const lopsided = kinds.flatMap((a, i) => kinds.slice(i + 1).map((b) => Math.max(win[a][b], win[b][a])));
    console.log(
      `spread of mean win share: min ${pct(Math.min(...means)).trim()}%, max ${pct(Math.max(...means)).trim()}%, range ${Math.round((Math.max(...means) - Math.min(...means)) * 100)} points` +
        ` | pairings 90% or more one-sided: ${lopsided.filter((x) => x >= 0.9).length} of ${lopsided.length}; mean favourite share ${pct(mean(lopsided)).trim()}%`,
    );
    console.log(tallyLine(tally));
    const slow = stalls.filter((x) => x.judges >= N * 0.1).sort((x, y) => y.judges - x.judges);
    console.log(
      `pairings where a tenth or more of matches ran out the clock: ${slow.length ? slow.map((x) => `${x.pair} ${p1(x.judges, N)} (${x.untouched} of them barely touched)`).join(", ") : "none"}`,
    );
    const few = stalls.slice().sort((x, y) => x.distinct - y.distinct);
    console.log(
      `different fights (by winner, exact length and final health) out of ${N} per pairing: median ${quantile(few.map((x) => x.distinct), 0.5)}; fewest: ${few.slice(0, 4).map((x) => `${x.pair} ${x.distinct}`).join(", ")}`,
    );
  }

  /* Mismatches: the companion is always the 30-point build. */
  console.log(`\n== Mismatch: a 30-point bot against a 20, 30 and 40-point bot of each OTHER kind. The 30-point side's win share (%), mean over the six opponents.`);
  console.log(`${"30-pt".padEnd(9)}  vs 20  vs 30  vs 40`);
  const tallies: Record<number, Tally> = { 20: newTally(), 40: newTally() };
  const cols: Record<number, number[]> = { 20: [], 30: [], 40: [] };
  for (let i = 0; i < kinds.length; i++) {
    const a = kinds[i];
    const row: Record<number, number> = {};
    for (const B of [20, 40]) {
      const shares: number[] = [];
      for (let j = 0; j < kinds.length; j++) {
        if (j === i) continue;
        const r = await pairing(builds[30][a], builds[B][kinds[j]], N, seed + 5000 + B * 100 + i * 37 + j, tallies[B]);
        shares.push(share(r));
      }
      row[B] = mean(shares);
    }
    row[30] = mean(kinds.filter((c) => c !== a).map((c) => matrices[30][a][c]));
    for (const B of [20, 30, 40]) cols[B].push(row[B]);
    console.log(`${a.padEnd(9)}  ${pct(row[20])}   ${pct(row[30])}   ${pct(row[40])}`);
  }
  console.log(`${"all".padEnd(9)}  ${pct(mean(cols[20]))}   ${pct(mean(cols[30]))}   ${pct(mean(cols[40]))}`);
  console.log(`30 against 20: ${tallyLine(tallies[20])}`);
  console.log(`30 against 40: ${tallyLine(tallies[40])}`);

  /*
   * Same kind on both sides, so the budget is the only difference. The second bot's name has its last
   * letter changed: ids must differ, and the same length keeps the circling direction the same.
   */
  console.log(`\n== Mirror mismatch: a 30-point bot against the SAME kind at 20, 30 and 40 points. The 30-point side's win share (%); "vs 30" is the noise floor and should read 50.`);
  console.log(`${"30-pt".padEnd(9)}  vs 20  vs 30  vs 40`);
  const mcols: Record<number, number[]> = { 20: [], 30: [], 40: [] };
  const mt = newTally();
  for (let i = 0; i < kinds.length; i++) {
    const a = builds[30][kinds[i]];
    const cells: string[] = [];
    for (const B of [20, 30, 40]) {
      const o = cloneBuild(builds[B][kinds[i]]);
      o.name = o.name.slice(0, -1) + (o.name.endsWith("X") ? "Y" : "X");
      const r = await pairing(a, o, N, seed + 9000 + B * 100 + i * 37, mt);
      mcols[B].push(share(r));
      cells.push(pct(share(r)));
    }
    console.log(`${kinds[i].padEnd(9)}  ${cells.join("   ")}`);
  }
  console.log(`${"all".padEnd(9)}  ${[20, 30, 40].map((B) => pct(mean(mcols[B]))).join("   ")}`);
}

main();
