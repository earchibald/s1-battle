/**
 * Does putting four bots on the floor blunt the counter-pick? A "hearing" settles who keeps a line: the
 * keeper's bot against a challenger's bot, and the challenger has read the keeper. One against one a lone
 * stock keeper is badly exposed (scripts/keeper-exposure.ts). This measures the same exposure when the
 * hearing is a four-bot match with two bystanders.
 *
 *   npx tsx scripts/hearing-formats.ts [matchesPerCell=240] [seed=7]
 *
 * Formats, all on stock rule trees (baseline brains, no Jev, no trained network):
 *   duel     keeper against challenger, nobody else. The baseline.
 *   four     keeper, challenger and two neutrals: stock builds of two different kinds, neither the
 *            keeper's nor the challenger's.
 *   weak     the same, but the two neutrals are 40-point versions of their stock builds.
 * A fourth format, two a side, is not run: the engine has no teams. Every bot's rule tree sees every other
 * bot as an opponent (src/sim/perception.ts), the controller falls back to the nearest living bot
 * (src/sim/controller.ts), weapons hit whoever is in the arc and the match ends only when one bot is left
 * (src/sim/world.ts, checkEnd).
 *
 * Scoring a four-bot hearing, three ways:
 *   (a) outlast   the keeper wins the hearing if it outlasts the challenger: it is eliminated later, or the
 *                 challenger is out and it is not. If both are standing when the clock runs out, the two are
 *                 ordered as the judges order them (share of health left, then damage dealt). Both out on the
 *                 same tick, or level with the judges, is a tie and is left out, as draws are in the duel.
 *   (b) outright  the challenger takes the line only if it wins the match outright; anything else (the keeper
 *                 wins, a neutral wins, nobody is left) and the line stays. Keeper's share = 1 - P(challenger
 *                 wins the match).
 *   (c) void      the keeper wins if it wins the match, the challenger if it wins the match, anything else is
 *                 void and re-run. Keeper's share = keeper wins / (keeper wins + challenger wins).
 *
 * How the matches are laid out. A match between K and C is the same match whichever of them is called the
 * keeper, so each unordered pair is played once and scored both ways; only (b) is not symmetric. Start
 * positions matter (two south corners, two further north, src/sim/arena.ts ARENA.starts), so every cell is
 * dealt from a shuffled deck of every (pair of neutral kinds) x (seating of the four bots): 10 x 24 = 240
 * for a four-bot cell, 2 for a duel. At the default 240 matches every combination of neutral pair and
 * seating is played exactly once per cell; other counts deal the deck in order and start again.
 *
 * The seed matters in a second way that is easy to trip over. Driver.start staggers each bot's first
 * decision by ((seed * 7 + seat * 13) % 10) tenths of its cadence, so the last digit of the seed is a
 * setting of the match, not noise, and the only other randomness is critical hits and the open pit's
 * jostle. If seat follows match parity and seeds run seed0 + m, each seating meets only five of the ten
 * staggers (a first draft of this script did that, and spinner against ram read 38% on one seed and 15% on
 * the other at 480 matches). So here the last digit is dealt as well: the card at position i of the deck
 * on pass p plays on last digit (i + p) % 10. Over ten passes every card meets every stagger once; in any
 * one pass the ten staggers are used equally. keeper-exposure is balanced in the same way by playing both
 * seat orders through quickSim's own rotation.
 *
 * The challenger may also mirror the keeper. For the duel and for (a) and (c) a mirror is taken as even, as
 * keeper-exposure does. Under (b) it is not even (a bystander's win keeps the line), so the mirror is
 * played: the second copy has the last letter of its name changed, which keeps the name's length and with
 * it the circling direction the controller derives from it.
 *
 * quickSim reports the winner but not the order of elimination: its standings are sorted by alive, health
 * and damage, and a Bot does not record when it went out. So this script drives matches itself with the
 * same Driver quickSim uses and reads the "destroyed" and "pitted" events. A self-check at start-up
 * compares that loop with quickSim's runMatch.
 */
import type { BotDef } from "../shared/bots/common";
import { stockBuild } from "../shared/bots/index";
import { PART_KEYS, TECHNIQUE_BY_M, cloneBuild, costOf, validateBuild, type BotBuild } from "../shared/build";
import { defFromBuild } from "../shared/logic";
import { BOT_KINDS, type BotKind } from "../shared/types";
import { Driver, baselinePolicy } from "../src/sim/driver";
import { runMatch } from "../src/sim/quicksim";

/* ------------------------------------------------------------------------------------------------ */
/* Weak neutrals: the "flatten" rule of scripts/companion-fights.ts, copied (importing would run it) */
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

/** While over budget, take one level off the part whose level is highest (ties: latest in PART_KEYS). */
function flatten(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  while (costOf(b).total > budget) {
    let pick: (typeof PART_KEYS)[number] | null = null;
    for (const k of PART_KEYS) if (b.levels[k] > 0 && (pick === null || b.levels[k] >= b.levels[pick])) pick = k;
    if (pick === null) break;
    b.levels[pick]--;
  }
  dropTechniquesUntil(b, budget);
  const cost = costOf(b).total;
  if (cost > budget) throw new Error(`${b.kind} at ${budget}: could not get under budget (${cost})`);
  const errors = validateBuild(b).filter((p) => p.level === "error");
  if (errors.length) throw new Error(`${b.kind} at ${budget}: ${errors.map((e) => e.text).join("; ")}`);
  return b;
}

/* ------------------------------------------------------------------------------------------------ */
/* One match, with the order of elimination                                                          */
/* ------------------------------------------------------------------------------------------------ */

interface Played {
  winner: string | null;
  reason: "last_standing" | "judges" | "draw";
  length: number;
  /** Fight time each eliminated bot went out, and who the engine credited. Absent: standing at the end. */
  outAt: Map<string, number>;
  outBy: Map<string, string | null>;
  /** For the bots standing at the end, what the judges look at. */
  standing: Map<string, { hpFrac: number; damage: number }>;
}

function play(lineup: BotDef[], seed: number): Played {
  const d = Driver.start(lineup, seed, () => baselinePolicy);
  const outAt = new Map<string, number>();
  const outBy = new Map<string, string | null>();
  while (!d.over) {
    for (const e of d.step()) {
      if ((e.type === "destroyed" || e.type === "pitted") && !outAt.has(e.bot)) {
        outAt.set(e.bot, d.world.fightTime);
        outBy.set(e.bot, e.by);
      }
    }
  }
  const w = d.world;
  const r = w.result;
  if (!r) throw new Error("match did not finish");
  const standing = new Map<string, { hpFrac: number; damage: number }>();
  for (const b of w.bots) {
    if (b.alive) standing.set(b.id, { hpFrac: b.hpFrac, damage: b.stats.damageDealt });
    else if (!outAt.has(b.id)) throw new Error(`${b.id} is out but no event said so`);
  }
  return { winner: r.winner, reason: r.reason, length: w.fightTime, outAt, outBy, standing };
}

/** +1 if `a` outlasts `b`, -1 the other way, 0 for a tie. Rule (a). */
function outlasts(p: Played, a: string, b: string): number {
  const ta = p.outAt.get(a);
  const tb = p.outAt.get(b);
  if (ta === undefined && tb === undefined) {
    const sa = p.standing.get(a)!;
    const sb = p.standing.get(b)!;
    return Math.sign(sa.hpFrac - sb.hpFrac || sa.damage - sb.damage);
  }
  if (ta === undefined) return 1;
  if (tb === undefined) return -1;
  return Math.sign(ta - tb);
}

/* ------------------------------------------------------------------------------------------------ */
/* A cell: N matches between two principals, with or without neutrals                                */
/* ------------------------------------------------------------------------------------------------ */

/** How the loser of an outlast hearing went: put out by the other principal, by a neutral, by nobody, or not at all. */
type How = "principal" | "neutral" | "floor" | "clock";
const HOWS: How[] = ["principal", "neutral", "floor", "clock"];
const noHows = (): Record<How, number> => ({ principal: 0, neutral: 0, floor: 0, clock: 0 });

interface Cell {
  n: number;
  /** Matches won outright by each principal, by a neutral, by nobody. */
  wins: [number, number];
  neutralWins: number;
  draws: number;
  judges: number;
  lengths: number[];
  /** Rule (a): hearings each principal won, split by how the other one went. */
  outlast: [Record<How, number>, Record<How, number>];
  ties: number;
  /** Both neutrals were out before either principal: the match ended as a duel between the two. */
  finals: number;
}

function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const out: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

/**
 * `neutrals` is the pool the two bystanders are drawn from (two different members per match), or empty
 * for a duel. `seed0` must end in zero; match m runs on seed0 + 10 m + its dealt last digit.
 */
function runCell(a: BotDef, b: BotDef, neutrals: BotDef[], N: number, seed0: number): Cell {
  const cell: Cell = { n: 0, wins: [0, 0], neutralWins: 0, draws: 0, judges: 0, lengths: [], outlast: [noHows(), noHows()], ties: 0, finals: 0 };
  const draws: BotDef[][] = [];
  if (!neutrals.length) draws.push([]);
  for (let i = 0; i < neutrals.length; i++) for (let j = i + 1; j < neutrals.length; j++) draws.push([neutrals[i], neutrals[j]]);
  const size = 2 + draws[0].length;
  const deck: { extra: BotDef[]; seats: number[] }[] = [];
  for (const extra of draws) for (const seats of permutations(size)) deck.push({ extra, seats });
  const rng = mulberry(seed0);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  if (seed0 % 10) throw new Error("a cell's seed must end in zero");
  for (let m = 0; m < N; m++) {
    const card = m % deck.length;
    const { extra, seats } = deck[card];
    const cast = [a, b, ...extra];
    const lineup: BotDef[] = [];
    cast.forEach((def, role) => (lineup[seats[role]] = def));
    const p = play(lineup, seed0 + 10 * m + ((card + Math.floor(m / deck.length)) % 10));
    cell.n++;
    cell.lengths.push(p.length);
    if (p.reason === "judges") cell.judges++;
    if (p.winner === a.name) cell.wins[0]++;
    else if (p.winner === b.name) cell.wins[1]++;
    else if (p.winner === null) cell.draws++;
    else cell.neutralWins++;

    const o = outlasts(p, a.name, b.name);
    if (o === 0) cell.ties++;
    else {
      const winner = o > 0 ? 0 : 1;
      const loser = o > 0 ? b.name : a.name;
      const other = o > 0 ? a.name : b.name;
      let how: How;
      if (!p.outAt.has(loser)) how = "clock";
      else {
        const by = p.outBy.get(loser) ?? null;
        how = by === other ? "principal" : by === null || by === loser ? "floor" : "neutral";
      }
      cell.outlast[winner][how]++;
    }
    if (extra.length) {
      const firstPrincipal = Math.min(p.outAt.get(a.name) ?? Infinity, p.outAt.get(b.name) ?? Infinity);
      if (extra.every((x) => (p.outAt.get(x.name) ?? Infinity) < firstPrincipal)) cell.finals++;
    }
  }
  return cell;
}

/* ------------------------------------------------------------------------------------------------ */
/* What keeper-exposure computes, for any matrix of keeper shares                                    */
/* ------------------------------------------------------------------------------------------------ */

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const mean = (xs: number[]) => sum(xs) / (xs.length || 1);
const median = (xs: number[]) => (xs.length ? xs.slice().sort((x, y) => x - y)[Math.floor(xs.length / 2)] : 0);
const pct = (x: number) => `${Math.round(x * 100)}`;
const pad = (x: number) => pct(x).padStart(4);

/** P[k][c]: keeper k's share against challenger c, the diagonal being the mirror. */
type Matrix = number[][];

interface Exposure {
  worst: number[];
  worstBy: number[];
  rota: { v: number; names: string[] }[];
  mixLow: number;
  mixHigh: number;
  mix: string;
}

function exposure(P: Matrix, kinds: BotKind[]): Exposure {
  const n = kinds.length;
  const idx = kinds.map((_, i) => i);
  const worstBy = idx.map((k) => idx.filter((c) => c !== k).reduce((m, c) => (P[k][c] < P[k][m] ? c : m)));
  const worst = idx.map((k) => P[k][worstBy[k]]);
  // The challenger sees the rota, not the draw, and may send any kind, a mirror included.
  const value = (w: number[]) => Math.min(...idx.map((c) => sum(idx.map((k) => w[k] * P[k][c]))));
  const rota: Exposure["rota"] = [];
  for (const size of [1, 2, 3]) {
    let top = { v: -1, names: [] as string[] };
    const go = (start: number, pick: number[]) => {
      if (pick.length === size) {
        const v = value(idx.map((k) => (pick.includes(k) ? 1 / size : 0)));
        if (v > top.v) top = { v, names: pick.map((k) => kinds[k]) };
        return;
      }
      for (let i = start; i < n; i++) go(i + 1, [...pick, i]);
    };
    go(0, []);
    rota.push(top);
  }
  // Any weighted mixture: fictitious play, as keeper-exposure does it. Each side in turn best-responds to
  // the other's play so far; the empirical mixtures converge on the game's value. What the keeper's mixture
  // guarantees is a lower bound on the value and what the challenger's mixture concedes is an upper bound.
  const kc = idx.map(() => 1);
  const cc = idx.map(() => 1);
  const kPay = idx.map((k) => sum(P[k]));
  const cPay = idx.map((c) => sum(idx.map((k) => P[k][c])));
  for (let t = 0; t < 200_000; t++) {
    const k = idx.reduce((m, i) => (kPay[i] > kPay[m] ? i : m));
    const c = idx.reduce((m, i) => (cPay[i] < cPay[m] ? i : m));
    kc[k]++;
    cc[c]++;
    for (const i of idx) {
      kPay[i] += P[i][c];
      cPay[i] += P[k][i];
    }
  }
  const kw = kc.map((x) => x / sum(kc));
  const cw = cc.map((x) => x / sum(cc));
  const mixLow = value(kw);
  const mixHigh = Math.max(...idx.map((k) => sum(idx.map((c) => cw[c] * P[k][c]))));
  const mix = idx.filter((k) => kw[k] > 0.02).map((k) => `${kinds[k]} ${pct(kw[k])}%`).join(", ");
  return { worst, worstBy, rota, mixLow, mixHigh, mix };
}

function printMatrix(title: string, P: Matrix, kinds: BotKind[], mirrorShown: boolean): Exposure {
  const e = exposure(P, kinds);
  console.log(`\n-- ${title}`);
  console.log(`${"keeper".padEnd(9)}${kinds.map((k) => k.slice(0, 4).padStart(5)).join("")}   worst  best challenger`);
  kinds.forEach((k, i) => {
    const row = kinds.map((_, j) => (i === j && !mirrorShown ? "    -" : ` ${pad(P[i][j])}`)).join("");
    const field = mean(kinds.map((_, j) => j).filter((j) => j !== i).map((j) => P[i][j]));
    console.log(`${k.padEnd(9)}${row}   ${pad(e.worst[i])}%  ${kinds[e.worstBy[i]]} (mean against the field ${pct(field)}%)`);
  });
  console.log(
    `lone keeper against its best counter: min ${pct(Math.min(...e.worst))}%, median ${pct(median(e.worst))}%, max ${pct(Math.max(...e.worst))}%` +
      ` | rota of two ${pct(e.rota[1].v)}% (${e.rota[1].names.join(", ")}) | rota of three ${pct(e.rota[2].v)}% (${e.rota[2].names.join(", ")})` +
      ` | any weighted mixture ${pct(e.mixLow)}${pct(e.mixHigh) === pct(e.mixLow) ? "" : ` to ${pct(e.mixHigh)}`}% (${e.mix})`,
  );
  return e;
}

/**
 * How much of a contest a matrix describes. `ref` is the duel's matrix and `decided` the number of hearings
 * behind each share; only pairs off the diagonal are read.
 */
function contest(P: Matrix, ref: Matrix, decided: Matrix) {
  const n = P.length;
  const pairs: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  const fav = pairs.map(([i, j]) => Math.max(P[i][j], 1 - P[i][j]));
  // What the mean favourite share would read if every pairing were truly even: 50% plus the expected
  // absolute error of a share measured over that many hearings, sqrt(1 / (2 pi n)).
  const floor = mean(pairs.map(([i, j]) => 0.5 + Math.sqrt(1 / (2 * Math.PI * (decided[i][j] || 1)))));
  const clear = pairs.filter(([i, j]) => Math.abs(ref[i][j] - 0.5) >= 0.1);
  const same = clear.filter(([i, j]) => (P[i][j] - 0.5) * (ref[i][j] - 0.5) > 0).length;
  // Slope through the origin of this format's margin on the duel's margin: 1 keeps the duel's verdicts
  // whole, 0 is unrelated to them.
  const slope = sum(pairs.map(([i, j]) => (P[i][j] - 0.5) * (ref[i][j] - 0.5))) / sum(pairs.map(([i, j]) => (ref[i][j] - 0.5) ** 2));
  // How much of the matrix one strength number per kind explains: margin(k, c) = s(k) - s(c), least squares.
  // 100% is a ladder (the strongest kind has no counter); low is rock-paper-scissors.
  const s = P.map((row, i) => sum(row.map((x, j) => (i === j ? 0 : x - 0.5))) / n);
  const resid = sum(pairs.map(([i, j]) => (P[i][j] - 0.5 - (s[i] - s[j])) ** 2));
  const total = sum(pairs.map(([i, j]) => (P[i][j] - 0.5) ** 2));
  return {
    favourite: mean(fav),
    floor,
    over90: fav.filter((x) => x >= 0.9).length,
    over75: fav.filter((x) => x >= 0.75).length,
    near: fav.filter((x) => x < 0.6).length,
    pairs: pairs.length,
    same,
    clear: clear.length,
    slope,
    ladder: total > 0 ? 1 - resid / total : 0,
  };
}

/* ------------------------------------------------------------------------------------------------ */

async function main() {
  const started = Date.now();
  const N = Number(process.argv[2] ?? 240);
  const seedArg = Number(process.argv[3] ?? 7);
  if (!(N >= 2) || N % 2 || N > 5000) throw new Error("matchesPerCell must be an even number, at most 5000");
  // The engine's generator keeps 32 bits of the seed, and each seed argument gets a block of ten million.
  if (!Number.isInteger(seedArg) || seedArg < 0 || seedArg > 400) throw new Error("seed must be a whole number from 0 to 400");
  const kinds: BotKind[] = [...BOT_KINDS];
  const n = kinds.length;

  const stock = kinds.map((k) => defFromBuild(stockBuild(k)));
  const weakBuilds = kinds.map((k) => flatten(stockBuild(k), 40));
  const weak = weakBuilds.map((b) => defFromBuild(b));
  const twin = kinds.map((k) => {
    const b = stockBuild(k);
    b.name = b.name.slice(0, -1) + (b.name.endsWith("X") ? "Y" : "X");
    return defFromBuild(b);
  });

  // Self-check: this script's match loop is quickSim's.
  for (let s = 0; s < 4; s++) {
    const lineup = [stock[s], stock[s + 1], stock[s + 2], stock[s + 3]].slice(0, s % 2 ? 2 : 4);
    const mine = play(lineup, 900 + s);
    const theirs = runMatch(lineup, 900 + s);
    if (mine.winner !== theirs.result!.winner || mine.length !== theirs.fightTime) throw new Error("play() and quickSim's runMatch disagree");
  }

  console.log(`hearing-formats: ${N} matches per cell, seed ${seedArg} (matches run on seeds ${seedArg} x 10,000,000 + format x 2,000,000 + cell x 50,000 + match x 10 + a dealt last digit).`);
  console.log(`Weak neutrals are the stock builds flattened to 40 points: ${weakBuilds.map((b) => `${b.kind} ${costOf(b).total}`).join(", ")}.`);

  type FormatKey = "duel" | "four" | "weak";
  const FORMATS: { key: FormatKey; label: string; pool: BotDef[] | null }[] = [
    { key: "duel", label: "Duel", pool: null },
    { key: "four", label: "Four on the floor, two stock neutrals", pool: stock },
    { key: "weak", label: "Four on the floor, two 40-point neutrals", pool: weak },
  ];

  interface Row {
    label: string;
    e: Exposure;
    judges: number;
    length: number;
    neutral: number | null;
  }
  const rows: Row[] = [];
  const matrices: Record<string, Matrix> = {};
  const decided: Record<string, Matrix> = {};
  const cellsOf: Record<string, (Cell | null)[][]> = {};
  const notes: string[] = [];

  for (let f = 0; f < FORMATS.length; f++) {
    const F = FORMATS[f];
    const seedF = seedArg * 10_000_000 + f * 2_000_000;
    // cells[i][j], i < j: kinds i and j as the principals. cells[i][i]: the mirror (four-bot formats only).
    const cells: (Cell | null)[][] = kinds.map(() => kinds.map(() => null));
    let cellNo = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i; j < n; j++) {
        const seed0 = seedF + cellNo++ * 50_000;
        if (i === j && !F.pool) continue;
        const pool = F.pool ? F.pool.filter((_, x) => x !== i && x !== j) : [];
        cells[i][j] = runCell(stock[i], i === j ? twin[i] : stock[j], pool, N, seed0);
      }
    }
    cellsOf[F.key] = cells;
    const off: Cell[] = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off.push(cells[i][j]!);
    const all = { n: sum(off.map((c) => c.n)), lengths: off.flatMap((c) => c.lengths) };
    const judges = sum(off.map((c) => c.judges)) / all.n;
    const neutral = F.pool ? sum(off.map((c) => c.neutralWins)) / all.n : null;
    const drawn = sum(off.map((c) => c.draws));

    /** Read a cell from keeper k's side: [keeper's count, challenger's count]. */
    const side = <T>(k: number, c: number, read: (cell: Cell, who: 0 | 1) => T): [T, T] => {
      const cell = k < c ? cells[k][c]! : cells[c][k]!;
      return k < c ? [read(cell, 0), read(cell, 1)] : [read(cell, 1), read(cell, 0)];
    };
    const build = (rule: (k: number, c: number) => number, mirror: (k: number) => number): Matrix =>
      kinds.map((_, k) => kinds.map((_, c) => (k === c ? mirror(k) : rule(k, c))));
    const outright = build(
      (k, c) => {
        const [kw, cw] = side(k, c, (cell, who) => cell.wins[who]);
        return kw / (kw + cw || 1);
      },
      () => 0.5,
    );
    const outrightN = build((k, c) => sum(side(k, c, (cell, who) => cell.wins[who])), () => 0);

    console.log(`\n== ${F.label}. Row keeper's share against each challenger (%).`);
    console.log(
      `median match ${median(all.lengths).toFixed(0)} s; ${(judges * 100).toFixed(1)}% went to the judges; ${drawn} of ${all.n} ended with nobody standing` +
        (neutral === null ? "" : `; a neutral won the match outright in ${(neutral * 100).toFixed(1)}%`),
    );

    if (!F.pool) {
      matrices.duel = outright;
      decided.duel = outrightN;
      rows.push({ label: "duel", e: printMatrix("duel: the winner of the match", outright, kinds, false), judges, length: median(all.lengths), neutral });
      continue;
    }

    const sumHows = (r: Record<How, number>) => sum(HOWS.map((h) => r[h]));
    const A = build(
      (k, c) => {
        const [kw, cw] = side(k, c, (cell, who) => sumHows(cell.outlast[who]));
        return kw / (kw + cw || 1);
      },
      () => 0.5,
    );
    // Under (b) a mirror is not even. Both copies are the same bot, so each one's chance of winning outright
    // is taken as half of the matches either of them won.
    const B = build(
      (k, c) => 1 - side(k, c, (cell, who) => cell.wins[who])[1] / N,
      (k) => 1 - (cells[k][k]!.wins[0] + cells[k][k]!.wins[1]) / 2 / cells[k][k]!.n,
    );
    matrices[`${F.key}.a`] = A;
    matrices[`${F.key}.b`] = B;
    matrices[`${F.key}.c`] = outright;
    decided[`${F.key}.a`] = build((k, c) => sum(side(k, c, (cell, who) => sumHows(cell.outlast[who]))), () => 0);
    decided[`${F.key}.c`] = outrightN;
    const common = { judges, length: median(all.lengths), neutral };
    rows.push({ label: `${F.key} (a) outlast`, e: printMatrix("(a) outlast: the keeper wins the hearing if it outlasts the challenger", A, kinds, false), ...common });
    rows.push({ label: `${F.key} (b) outright`, e: printMatrix("(b) outright: the line stays unless the challenger wins the match (diagonal: the mirror, played)", B, kinds, true), ...common });
    rows.push({ label: `${F.key} (c) void`, e: printMatrix("(c) void: match won by the keeper or the challenger, anything else re-run", outright, kinds, false), ...common });

    // What the matches looked like, for the findings.
    const hearings = sum(off.map((c) => sumHows(c.outlast[0]) + sumHows(c.outlast[1])));
    const how = (h: How) => sum(off.map((c) => c.outlast[0][h] + c.outlast[1][h])) / hearings;
    const decidedC = sum(off.map((c) => c.wins[0] + c.wins[1]));
    const mirrors = kinds.map((_, k) => cells[k][k]!);
    console.log(`\n-- ${F.key}: what happened in the matches`);
    console.log(
      `(a) how the hearing's loser went: put out by the other principal ${(how("principal") * 100).toFixed(1)}%, by a neutral ${(how("neutral") * 100).toFixed(1)}%,` +
        ` by the floor with nobody credited ${(how("floor") * 100).toFixed(1)}%, did not go (both standing at the clock, judges' order) ${(how("clock") * 100).toFixed(1)}%;` +
        ` ties left out ${sum(off.map((c) => c.ties))} of ${all.n}`,
    );
    console.log(
      `both neutrals were out before either principal (the match ended as their duel) in ${((sum(off.map((c) => c.finals)) / all.n) * 100).toFixed(1)}%;` +
        ` (c) re-runs ${((1 - decidedC / all.n) * 100).toFixed(1)}% of hearings, so ${(all.n / decidedC).toFixed(2)} matches per verdict`,
    );
    console.log(
      `mirror matches (keeper against its twin, two neutrals): a neutral won ${((sum(mirrors.map((c) => c.neutralWins)) / sum(mirrors.map((c) => c.n))) * 100).toFixed(1)}%;` +
        ` first copy's share of the matches either copy won ${pct(sum(mirrors.map((c) => c.wins[0])) / (sum(mirrors.map((c) => c.wins[0] + c.wins[1])) || 1))}% (should read 50)`,
    );
    // The keeper against the challenger that is its best counter in the duel.
    const duelE = rows[0].e;
    console.log(`against the DUEL's best counter, rule (a). The keeper's hearings won, as a share of all hearings, by how the challenger went:`);
    console.log(`${"keeper".padEnd(9)}${"counter".padEnd(9)} duel  four   =  by keeper + by neutral + floor + clock   | settled between the two: keeper's share`);
    const cleanAll: number[] = [];
    const fourAll: number[] = [];
    const byNeutral: number[] = [];
    kinds.forEach((k, i) => {
      const c = duelE.worstBy[i];
      const [mine, theirs] = side(i, c, (cell, who) => cell.outlast[who]);
      const tot = sumHows(mine) + sumHows(theirs);
      const clean = mine.principal / (mine.principal + theirs.principal || 1);
      cleanAll.push(clean);
      fourAll.push(sumHows(mine) / tot);
      byNeutral.push(mine.neutral / (sumHows(mine) || 1));
      console.log(
        `${k.padEnd(9)}${kinds[c].padEnd(9)}${pad(matrices.duel[i][c])}% ${pad(sumHows(mine) / tot)}%      ${pad(mine.principal / tot)}%     ${pad(mine.neutral / tot)}%      ${pad(mine.floor / tot)}%  ${pad(mine.clock / tot)}%` +
          `   | ${pad(clean)}% of ${mine.principal + theirs.principal}`,
      );
    });
    notes.push(
      `${F.key}: against the duel's best counter the keeper's share is ${pct(mean(duelE.worst))}% in the duel and ${pct(mean(fourAll))}% under (a) (mean of seven);` +
        ` ${pct(mean(byNeutral))}% of those keeper wins are a neutral putting the challenger out; in the hearings the two settled between themselves the keeper's share is ${pct(mean(cleanAll))}%`,
    );
  }

  console.log(`\n== Summary, seed ${seedArg}, ${N} matches per cell. Keeper's share (%).`);
  console.log(`${"format and rule".padEnd(20)} lone keeper v best counter   rota 2  rota 3  mixture  judges  median s  neutral wins`);
  console.log(`${"".padEnd(20)}   min   median   max`);
  for (const r of rows) {
    const mix = pct(r.e.mixLow) === pct(r.e.mixHigh) ? pct(r.e.mixLow) : `${pct(r.e.mixLow)}-${pct(r.e.mixHigh)}`;
    console.log(
      `${r.label.padEnd(20)}  ${pad(Math.min(...r.e.worst))}   ${pad(median(r.e.worst))}   ${pad(Math.max(...r.e.worst))}          ${pad(r.e.rota[1].v)}    ${pad(r.e.rota[2].v)}   ${mix.padStart(6)}  ${(r.judges * 100).toFixed(1).padStart(5)}%  ${r.length.toFixed(0).padStart(7)}  ${r.neutral === null ? "           -" : `${(r.neutral * 100).toFixed(1).padStart(11)}%`}`,
    );
  }
  console.log(`rotas: ${rows.map((r) => `${r.label}: ${r.e.rota[1].names.join("+")} / ${r.e.rota[2].names.join("+")}`).join("; ")}`);

  console.log(`\n== Contest or coin toss? The 21 pairings under the symmetric rules. "Favourite" is the larger of the two shares.`);
  console.log(`${"format and rule".padEnd(20)} mean favourite (if all even)  >=90%  >=75%  <60%   same favourite as the duel*   margin kept**   ladder***`);
  for (const key of ["duel", "four.a", "four.c", "weak.a", "weak.c"]) {
    const c = contest(matrices[key], matrices.duel, decided[key]);
    console.log(
      `${key.padEnd(20)} ${pad(c.favourite)}%         (${pct(c.floor)}%)         ${String(c.over90).padStart(4)}   ${String(c.over75).padStart(4)}   ${String(c.near).padStart(3)}    ${`${c.same} of ${c.clear}`.padStart(10)}                  ${c.slope.toFixed(2).padStart(6)}          ${pad(c.ladder)}%`,
    );
  }
  console.log(`*   of the pairings the duel decides by 60-40 or more`);
  console.log(`**  slope of this format's margin over 50% on the duel's margin, through the origin: 1.00 repeats the duel, 0 ignores it`);
  console.log(`*** share of the matrix explained by one strength number per kind: 100% is a ladder with no counters, low is rock-paper-scissors`);
  console.log("");
  for (const s of notes) console.log(s);
  console.log(`\nrun time ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

main();
