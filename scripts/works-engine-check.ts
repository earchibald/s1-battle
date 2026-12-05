/**
 * Headless check of The Works' fight engine (works/engine): fights for every kind and several classes, determinism,
 * the class ladder, the points scale, custom builds, the win-chance cache and table, and timings.
 *
 *   npx tsx scripts/works-engine-check.ts            run the checks
 *   npx tsx scripts/works-engine-check.ts --bake     also rewrite works/engine/odds.ts (a few minutes)
 *   npx tsx scripts/works-engine-check.ts --quick    skip the slower ladder and field measurements
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Bout, CLASSES, KINDS, engine, garage, playChance, type ClassLetter, type Fighter, type FightResult } from "../works/engine/index";
import { chanceKey } from "../works/engine/fight";
import { BAKED, BAKED_N } from "../works/engine/odds";

const argv = process.argv.slice(2);
const bake = argv.includes("--bake");
const quick = argv.includes("--quick");
let failures = 0;
const ok = (cond: unknown, what: string) => {
  if (!cond) {
    failures++;
    console.log(`  FAIL: ${what}`);
  }
};
const ms = (t0: number) => performance.now() - t0;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function sane(r: FightResult, fighters: Fighter[], label: string) {
  const ids = fighters.map((f) => f.id);
  ok(r.winner === null || ids.includes(r.winner), `${label}: winner ${r.winner} is one of the fighters`);
  ok(["knockout", "pit", "judges", "draw"].includes(r.reason), `${label}: reason ${r.reason}`);
  ok(r.seconds > 0 && r.seconds <= 180.1, `${label}: seconds ${r.seconds}`);
  for (const id of ids) {
    ok(typeof r.condition[id] === "number" && r.condition[id]! >= 0 && r.condition[id]! <= 1, `${label}: condition of ${id}`);
    ok(typeof r.damage[id] === "number" && r.damage[id]! >= 0, `${label}: damage of ${id}`);
  }
  if (r.winner) ok(r.condition[r.winner]! > 0, `${label}: the winner has condition left`);
  if (r.reason === "knockout" || r.reason === "pit") ok(ids.filter((id) => r.condition[id]! > 0).length === 1, `${label}: one machine left`);
  ok(r.summary.length >= 2 && r.summary.length <= 4, `${label}: ${r.summary.length} summary lines`);
  for (const l of r.summary) ok(!/[!—·]|\bvs\b|undefined|NaN/.test(l), `${label}: summary line reads cleanly: ${l}`);
  ok(same(JSON.parse(JSON.stringify(r)), r), `${label}: result is plain JSON`);
}

/* ------------------------------------------------------------------------------------------------ */
console.log("1. Fights for every kind and several classes");
{
  const t0 = performance.now();
  let n = 0;
  const reasons: Record<string, number> = {};
  let secs = 0;
  for (const a of KINDS) {
    for (const b of KINDS) {
      const fa = engine.stock(a, { id: "home", name: "TIN OPENER" });
      const fb = engine.stock(b, { id: "away", name: "GANGER 7A" });
      const r = engine.runFight([fa, fb], 1000 + n);
      sane(r, [fa, fb], `${a} against ${b}`);
      reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
      secs += r.seconds;
      n++;
    }
    for (const g of ["A", "D", "F", "I"] as ClassLetter[]) {
      const fa = engine.stock("hammer", { id: "home", name: "TIN OPENER" });
      const fb = engine.company(a, g);
      const r = engine.runFight([fa, fb], 2000 + n);
      sane(r, [fa, fb], `hammer against Class ${g} ${a}`);
      reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
      secs += r.seconds;
      n++;
    }
  }
  console.log(`  ${n} fights in ${ms(t0).toFixed(0)} ms (${(ms(t0) / n).toFixed(1)} ms each), mean length ${(secs / n).toFixed(0)} s, endings ${JSON.stringify(reasons)}`);
  const sample = engine.runFight([engine.stock("grabber", { id: "you", name: "TIN OPENER" }), engine.company("flipper", "G", { id: "g7a", name: "GANGER 7A" })], 5);
  console.log(`  sample: ${sample.winner} by ${sample.reason} at ${sample.seconds} s`);
  for (const l of sample.summary) console.log(`    ${l}`);
}

/* ------------------------------------------------------------------------------------------------ */
console.log("2. Determinism");
{
  let n = 0;
  for (const a of KINDS) {
    for (const g of ["B", "F", "I"] as ClassLetter[]) {
      const fs = [engine.stock(a, { id: "home", name: "HOME" }), engine.company(KINDS[(n * 3) % KINDS.length]!, g, { id: "away", name: "AWAY" })];
      const seed = 31 + n * 17;
      const r1 = engine.runFight(fs, seed);
      const r2 = engine.runFight(fs, seed);
      ok(same(r1, r2), `${a} against Class ${g}, seed ${seed}: the same fight twice`);
      // Stepped a tick at a time, as the replay does, it is the same fight.
      const bout = new Bout(fs, seed);
      while (!bout.over) bout.step();
      ok(same(bout.result(), r1), `${a} against Class ${g}, seed ${seed}: stepped as the replay steps it`);
      // Names and ids are not part of the fight.
      const renamed = [{ ...fs[0]!, id: "x1", name: "A VERY LONG NAME INDEED" }, { ...fs[1]!, id: "x2", name: "B" }];
      const r3 = engine.runFight(renamed, seed);
      ok(r3.seconds === r1.seconds && r3.reason === r1.reason && (r3.winner === null ? r1.winner === null : (r3.winner === "x1") === (r1.winner === "home")), `${a} against Class ${g}, seed ${seed}: renaming changes nothing`);
      n++;
    }
  }
  const a = engine.stock("saw"), b = engine.stock("saw");
  const twin = engine.runFight([a, b], 9);
  ok(Object.keys(twin.condition).length === 2, "two fighters with one id are kept apart in the result");
  const differs = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => engine.runFight([engine.stock("saw"), engine.company("hammer", "F")], s).seconds)).size;
  ok(differs >= 6, `different seeds give different fights (${differs} of 8 lengths distinct)`);
  const four = [engine.stock("saw", { id: "a" }), engine.company("hammer", "F", { id: "b" }), engine.stock("flipper", { id: "c" }), engine.company("torch", "D", { id: "d" })];
  const r4 = engine.runFight(four, 8);
  sane(r4, four, "four machines");
  ok(same(r4, engine.runFight(four, 8)), "four machines: the same fight twice");
  ok(same(engine.runFight([a, engine.company("ram", "E")], -5), engine.runFight([a, engine.company("ram", "E")], -5)), "a negative seed is still deterministic");
  console.log(`  ${n * 3 + 5} comparisons`);
}

/* ------------------------------------------------------------------------------------------------ */
console.log("3. Points, builds and describe");
{
  for (const k of KINDS) {
    const d60 = engine.describe(engine.stock(k));
    const d48 = engine.describe(engine.stock(k, { points: 48 }));
    const d72 = engine.describe(engine.stock(k, { points: 72 }));
    ok(d60.legal && d60.points <= 60, `${k} at 60 is legal (${d60.points})`);
    ok(d48.points <= d60.points - 12 && d48.points >= d60.points - 14, `${k} at 48 spends 12 fewer (${d48.points} against ${d60.points})`);
    ok(d72.points > d60.points && d72.points <= d60.points + 12, `${k} at 72 spends up to 12 more (${d72.points} against ${d60.points})`);
    const dA = engine.describe(engine.company(k, "A"));
    ok(dA.points <= d60.points - 15 && dA.legal, `Class A ${k} is 15 short (${dA.points})`);
  }
  // More points, a stronger machine: the same hammer at three budgets against one opponent.
  const foe = engine.stock("flipper", { id: "foe" });
  const p = [40, 60, 84].map((pts) => playChance(engine.stock("hammer", { points: pts }), foe, 30));
  console.log(`  hammer at 40, 60 and 84 points against a stock flipper: ${p.map(pct).join(", ")}`);
  ok(p[0]! <= p[1]! + 0.1 && p[1]! <= p[2]! + 0.1 && p[0]! < p[2]!, "more points is not weaker");
  // A custom build rides in Fighter.build.
  const mine = garage.stockBuild("saw");
  mine.levels.armor = 2;
  mine.levels.motor = 4;
  const f: Fighter = { id: "mine", name: "OWN PATTERN", kind: "saw", points: 60, brain: "tree", build: JSON.parse(JSON.stringify(mine)) };
  const d = engine.describe(f);
  ok(d.points === garage.cost(mine), `a custom build reports its own cost (${d.points})`);
  sane(engine.runFight([f, engine.company("ram", "C")], 4), [f, engine.company("ram", "C")], "custom build");
  const fat = garage.stockBuild("ram");
  for (const part of garage.parts) fat.levels[part.key] = 5;
  const dFat = engine.describe({ ...f, id: "fat", kind: "ram", build: fat });
  ok(!dFat.legal && dFat.points > 60, `an over-built machine is not legal (${dFat.points})`);
  ok(engine.describe({ ...f, build: { nonsense: true } }).legal, "a malformed build falls back to stock parts");
  for (const g of CLASSES) ok(engine.classInfo(g).label === `Class ${g}`, `classInfo ${g}`);
  const elos = CLASSES.map((g) => engine.classInfo(g).elo);
  ok(elos.every((e, i) => i === 0 || e > elos[i - 1]!), "class ratings rise from A to I");
  console.log(`  describe: ${engine.describe(engine.company("grabber", "C")).lines.join(" | ")}`);
}

/* ------------------------------------------------------------------------------------------------ */
if (!quick) {
  console.log("4. The ladder: a stock machine on its rule tree against Company classes, 20 fights a pairing");
  const t0 = performance.now();
  const grades: ClassLetter[] = ["A", "C", "F", "I"];
  let fights = 0;
  const mirror: number[] = [];
  const field: number[] = [];
  for (const g of grades) {
    let m = 0;
    for (const k of KINDS) m += playChance(engine.stock(k), engine.company(k, g), 20);
    mirror.push(m / KINDS.length);
    fights += 20 * KINDS.length;
    // The field: every stock kind against every Company kind of the class.
    let f = 0;
    for (const a of KINDS) for (const b of KINDS) f += playChance(engine.stock(a), engine.company(b, g), 20);
    field.push(f / (KINDS.length * KINDS.length));
    fights += 20 * KINDS.length * KINDS.length;
  }
  console.log(`  stock tree wins, same kind:    ${grades.map((g, i) => `${g} ${pct(mirror[i]!)}`).join("   ")}`);
  console.log(`  stock tree wins, every pairing: ${grades.map((g, i) => `${g} ${pct(field[i]!)}`).join("   ")}`);
  console.log(`  ${fights} fights in ${(ms(t0) / 1000).toFixed(1)} s (${(ms(t0) / fights).toFixed(1)} ms each)`);
  for (const row of [mirror, field]) {
    ok(row.every((p, i) => i === 0 || p <= row[i - 1]! + 0.05), `the ladder runs downhill: ${row.map(pct).join(" ")}`);
    ok(row[0]! - row[3]! > 0.3, `Class A is far easier than Class I: ${pct(row[0]!)} against ${pct(row[3]!)}`);
  }
  ok(field[0]! > 0.75, `Class A loses most of the time (${pct(field[0]!)})`);
  ok(field[3]! < 0.4, `Class I wins most of the time (${pct(field[3]!)})`);
}

/* ------------------------------------------------------------------------------------------------ */
console.log("5. Win chance: cache, symmetry, table, timings");
{
  // A pairing the table does not hold, so this is played: a 52-point saw against a Class E torch.
  const a = engine.stock("saw", { points: 52, id: "a" });
  const b = engine.company("torch", "E", { id: "b" });
  const t0 = performance.now();
  const p1 = engine.winChance(a, b);
  const first = ms(t0);
  const t1 = performance.now();
  const p2 = engine.winChance(a, b);
  const again = ms(t1);
  ok(p1 === p2, "the same question gets the same answer");
  ok(again < first / 5 || again < 0.5, `the second ask is from the cache (${first.toFixed(1)} ms, then ${again.toFixed(3)} ms)`);
  ok(Math.abs(engine.winChance(b, a) - (1 - p1)) < 1e-9, "the chance the other way round is the complement");
  ok(p1 === playChance(a, b, 24), "winChance is 24 seeded fights");
  ok(engine.winChance({ ...a, id: "zz", name: "ANOTHER NAME" }, b) === p1, "names and ids do not split the cache");
  console.log(`  winChance of a pairing not in the table: ${first.toFixed(0)} ms for 24 fights, ${again.toFixed(3)} ms from the cache`);

  const keys = Object.keys(BAKED);
  if (!keys.length) console.log("  the table of chances is empty (run with --bake)");
  else {
    // A sample of the table against live fights at the table's own sample size.
    const pairs: [Fighter, Fighter][] = [
      [engine.stock("hammer"), engine.company("saw", "F")],
      [engine.stock("saw"), engine.company("ram", "A")],
      [engine.stock("torch"), engine.company("grabber", "I")],
      [engine.stock("flipper"), engine.stock("spinner")],
    ];
    for (const [x, y] of pairs) {
      const key = chanceKey(x, y);
      ok(BAKED[key] !== undefined, `the table holds ${key}`);
      if (!bake && BAKED[key] !== undefined) ok(Math.abs(BAKED[key]! - playChance(x, y, BAKED_N)) < 1e-4,`the table is current for ${key} (run with --bake if the simulator changed)`);
    }
    const t2 = performance.now();
    let sum = 0;
    for (const x of KINDS) for (const y of KINDS) for (const g of CLASSES) sum += engine.winChance(engine.stock(x), engine.company(y, g));
    console.log(`  ${keys.length} pairings in the table (${BAKED_N} fights each); all ${KINDS.length * KINDS.length * CLASSES.length} stock against Company chances read in ${ms(t2).toFixed(1)} ms, mean ${pct(sum / (KINDS.length * KINDS.length * CLASSES.length))}`);
  }

  // Timings by brain, one fight each.
  const rows: [string, Fighter, Fighter][] = [
    ["rule tree against rule tree", engine.stock("saw"), engine.stock("flipper", { id: "f" })],
    ["rule tree against Class F", engine.stock("saw"), engine.company("flipper", "F")],
    ["rule tree against Class I", engine.stock("saw"), engine.company("flipper", "I")],
    ["Class I against Class I", engine.company("saw", "I"), engine.company("flipper", "I")],
  ];
  for (const [label, x, y] of rows) {
    const t = performance.now();
    let secs = 0;
    const N = 30;
    for (let s = 0; s < N; s++) secs += engine.runFight([x, y], 700 + s).seconds;
    console.log(`  ${label}: ${(ms(t) / N).toFixed(1)} ms a fight (mean ${(secs / N).toFixed(0)} s of fighting)`);
  }
  const t3 = performance.now();
  let n = 0, worst = 0;
  for (const x of KINDS) for (const y of KINDS) {
    const t = performance.now();
    engine.runFight([engine.stock(x), engine.company(y, "F")], 4242 + n++);
    worst = Math.max(worst, ms(t));
  }
  console.log(`  across all ${n} kind pairings (rule tree against Class F): ${(ms(t3) / n).toFixed(1)} ms a fight, slowest ${worst.toFixed(0)} ms`);
}

/* ------------------------------------------------------------------------------------------------ */
if (bake) {
  const N = 60;
  console.log(`6. Baking the table of chances at ${N} fights a pairing`);
  const t0 = performance.now();
  const table: Record<string, number> = {};
  const put = (a: Fighter, b: Fighter) => {
    const key = chanceKey(a, b);
    if (table[key] !== undefined || table[chanceKey(b, a)] !== undefined) return;
    table[key] = Math.round(playChance(a, b, N) * 10000) / 10000;
  };
  for (const a of KINDS) {
    for (const b of KINDS) {
      put(engine.stock(a), engine.stock(b));
      for (const g of CLASSES) put(engine.stock(a), engine.company(b, g));
    }
    console.log(`  ${a}: ${Object.keys(table).length} pairings, ${(ms(t0) / 1000).toFixed(0)} s`);
  }
  const body = Object.keys(table).map((k) => `  ${JSON.stringify(k)}: ${table[k]},`).join("\n");
  const src = `/**
 * Win chances worked out ahead of time, so that a whistle which asks about a common pairing never has to play it:
 * a stock 60-point machine on its rule tree against every Company kind and class, and against every other stock
 * machine. Keyed as fight.ts keys a pairing. GENERATED by \`npx tsx scripts/works-engine-check.ts --bake\`; run that
 * again after any change to the simulator, the stock builds or the ladder (the check compares a sample of these
 * against live fights and fails when they have drifted).
 */
export const BAKED_N = ${N};
export const BAKED: Record<string, number> = {
${body}
};
`;
  writeFileSync(fileURLToPath(new URL("../works/engine/odds.ts", import.meta.url)), src);
  console.log(`  wrote works/engine/odds.ts: ${Object.keys(table).length} pairings in ${(ms(t0) / 1000).toFixed(0)} s`);
}

console.log(failures ? `FAILED: ${failures} checks` : "ok");
process.exit(failures ? 1 : 0);
