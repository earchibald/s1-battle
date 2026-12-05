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
import * as benchApi from "../works/engine/bench";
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
  // A malformed build still fights (as the stock pattern of its kind), but is no longer called legal: the bench names the fault.
  const dBad = engine.describe({ ...f, build: { nonsense: true } });
  ok(!dBad.legal && dBad.lines.some((l) => /not complete/.test(l)), "a malformed build is described as not legal, with the reason");
  ok(same(engine.runFight([{ ...f, build: { nonsense: true } }, engine.company("ram", "C")], 4), engine.runFight([{ ...f, build: undefined }, engine.company("ram", "C")], 4)), "and fights as the stock pattern");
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

// The bench: a resident's own build fights, replays the same, is refused when illegal, and shows in the odds.
{
  const B = benchApi;
  console.log("bench");
  const own = B.stockBench("saw");
  own.levels.frame = 4; own.levels.gyro = 0; own.levels.traction = 1; own.levels.armor = 1;
  own.logic.rules.splice(1, 0, { id: "pit", when: [{ s: "arena.pitOpen", op: "is", v: true }, { s: "arena.pitDist", op: "<", v: 3 }], maneuver: "retreat", target: "policy", danger: 0.6, dangerIfThreat: 0.8, note: "" });
  const v = B.validateBench(own);
  ok(v.ok && v.points <= 60, `own build is legal at ${v.points} points: ${v.reasons.join(" ")}`);
  ok(garage.cost(own) === v.points, `the simulator costs the blob as the bench does (${garage.cost(own)} against ${v.points})`);
  const me: Fighter = { ...engine.stock("saw", { id: "own", name: "OWN PATTERN", owner: "tester" }), build: own };
  const opp = engine.company("hammer", "D");
  const r1 = engine.runFight([me, opp], 4242), r2 = engine.runFight([JSON.parse(JSON.stringify(me)), opp], 4242);
  sane(r1, [me, opp], "own build");
  ok(same(r1, r2), "own build: the same seed gives the same result after a save and load");
  ok(garage.buildOf(me).logic.rules.length === own.logic.rules.length && garage.buildOf(me).levels.frame === 4, "own build: the simulator runs the parts and rules on the sheet");
  const t = B.trial([me, opp], 4242);
  ok(same(t.result, r1), "trial: the same fight as runFight");
  ok(t.rules.length === own.logic.rules.length && t.rules.some((x) => x.fired > 0), "trial: rules are tallied");
  ok(Math.abs(t.rules.reduce((a, x) => a + x.share, 0) - 1) < 0.15, `trial: rule shares cover the bout (${t.rules.map((x) => pct(x.share)).join(" ")})`);
  const lostSum = t.lost.reduce((a, x) => a + x.share, 0);
  ok(Math.abs(lostSum - (1 - r1.condition.own!)) < 0.12 || r1.condition.own === 0, `trial: losses add up to the condition lost (${pct(lostSum)} against ${pct(1 - r1.condition.own!)})`);
  console.log(`  ${r1.winner} by ${r1.reason} in ${r1.seconds}s; rules ${t.rules.map((x) => `${x.id} ${x.fired}x ${pct(x.share)}`).join(", ")}; lost ${t.lost.map((x) => `${x.where} ${pct(x.share)}`).join(", ")}`);
  for (const x of t.rules) console.log(`    ${x.words}`);

  ok(Math.abs(t.rules.reduce((a, x) => a + x.lost, 0) - lostSum) < 0.02, "trial: what was lost under each rule adds up to what was lost");
  ok(t.outcome === (r1.winner === "own" ? "won" : r1.winner ? "lost" : "drawn") && t.left === r1.condition.own, "trial: outcome and condition left agree with the result");
  // From the other corner, the same machine is still the one tallied.
  const tSwap = B.trial([opp, me], 4242, 1);
  ok(same(tSwap.result, engine.runFight([opp, me], 4242)) && tSwap.rules.length === own.logic.rules.length, "trial: tallies the machine at the seat asked for");

  // Fifty trials, a slice at a time: the same fights winChance plays, so the same figure.
  const sOpp = engine.company("grabber", "C");
  const series = new B.Series(me, sOpp, 24);
  let slices = 0;
  while (!series.step(15)) slices++;
  const rep = series.report();
  ok(rep.n === 24 && rep.won + rep.lost + rep.drawn === 24, `series: 24 bouts counted (${rep.won} won, ${rep.lost} lost, ${rep.drawn} drawn)`);
  ok(rep.chance === playChance(me, sOpp, 24), `series: the form guide's figure (${pct(rep.chance)} against ${pct(playChance(me, sOpp, 24))})`);
  ok(engine.winChance(me, sOpp, 24) === rep.chance, "series: its figure is in winChance's cache");
  ok(rep.endings.reduce((a, e) => a + e.n, 0) === 24 && rep.rules.length >= own.logic.rules.length, "series: endings and rules tallied");
  console.log(`  series of 24 in ${slices + 1} slices: ${pct(rep.chance)}; ${rep.endings.map((e) => `${e.how} ${e.n}`).join(", ")}; lost to ${rep.where.map((x) => `${x.where} ${pct(x.share)}`).join(", ")}`);
  const cOpp = engine.company("torch", "E");
  let sliced: number | null = null, calls = 0;
  while ((sliced = engine.chanceSlice(me, cOpp, 24, 15)) === null) calls++;
  ok(sliced === playChance(me, cOpp, 24) && calls >= 1, `chanceSlice: winChance's answer, in ${calls + 1} calls`);
  ok(engine.chanceSlice(engine.stock("saw"), engine.company("saw", "D")) === engine.winChance(engine.stock("saw"), engine.company("saw", "D")), "chanceSlice: a stock pairing is read from the table at once");

  // One line on a machine, naming its weapon.
  const lines3 = [engine.brief(me), engine.brief(engine.stock("grabber", { name: "TALLY MAN" })), engine.brief(engine.company("flipper", "C", { name: "GANGER 7A" }))];
  ok(/vertical saw, own pattern, \d+ of 60 points/.test(lines3[0]!) && /hydraulic jaws, stock pattern/.test(lines3[1]!) && /Class C/.test(lines3[2]!), `brief: ${lines3.join(" | ")}`);
  console.log(`  ${lines3.join(" | ")}`);
  console.log(`  ${B.targetingWords(own.logic.targeting)} ${B.benchFigures(own)} ${B.benchParts().map((p) => B.partFigure(own, p.key)).join("; ")}`);

  const over = B.stockBench("saw"); over.levels.armor = 5; over.levels.frame = 5;
  const vo = B.validateBench(over);
  ok(!vo.ok && vo.reasons.some((s) => /over the allowance of 60/.test(s)), `an over-spent build is refused with the figure: ${vo.reasons.join(" ")}`);
  ok(!engine.describe({ ...me, build: over }).legal, "describe calls the over-spent build not legal");
  const wrong = B.stockBench("saw"); wrong.techniques.push("grab_now"); wrong.logic.rules[0]!.maneuver = "flip_now" as never;
  const vw = B.validateBench(wrong);
  ok(!vw.ok && vw.reasons.length === 2, `a wrong technique and an unfitted order are each named: ${vw.reasons.join(" ")}`);
  ok(!B.validateBench({ kind: "saw" }).ok, "a half-empty sheet is refused");
  for (const k of KINDS) {
    ok(B.validateBench(B.stockBench(k)).ok && B.validateBench(garage.stockBuild(k)).ok, `the stock ${k} passes the bench: ${B.validateBench(B.stockBench(k)).reasons.join(" ")}`);
    ok(B.stockBench(k).logic.rules.every((r) => !/[a-z]\.[a-z]|undefined/.test(B.ruleWords(r))), `the stock ${k}'s card reads in words`);
  }
  // Refused by the fight itself, not only by the bench: an illegal build fights as the stock pattern of its kind.
  const cheat: Fighter = { ...me, id: "cheat", build: over };
  ok(same(engine.runFight([cheat, opp], 77).condition.cheat, engine.runFight([{ ...me, id: "cheat", build: undefined }, opp], 77).condition.cheat), "an over-spent build does not reach the fight: the stock pattern fights in its place");
  ok(engine.winChance(cheat, opp) === engine.winChance(engine.stock("saw"), opp), "nor the odds");
  ok(garage.cost(over) > 60 && !garage.validate(over).ok && engine.describe(cheat).points === garage.cost(over), "its sheet is still costed as written");

  // The seam: once fitted, engine.stock for that owner carries the build.
  B.fit("tester", "saw", own);
  ok(same(engine.stock("saw", { owner: "tester" }).build, own), "stock() for an owner with a fitted build carries it");
  ok(engine.stock("hammer", { owner: "tester" }).build === undefined && engine.stock("saw", { owner: "other" }).build === undefined && engine.stock("saw").build === undefined, "and nobody else's does");
  B.fit("tester", "saw", null);
  ok(engine.stock("saw", { owner: "tester" }).build === undefined, "cleared when the build is taken off");

  // The form guide: a weaker sheet shows as worse odds, and a sampled cell is quick and cached.
  const weak = B.stockBench("saw"); for (const k of Object.keys(weak.levels) as (keyof typeof weak.levels)[]) weak.levels[k] = Math.min(weak.levels[k], 1);
  const t0 = performance.now();
  const pOwn = engine.winChance(me, engine.company("saw", "D"));
  const cell = ms(t0);
  const pWeak = engine.winChance({ ...me, build: weak }, engine.company("saw", "D"));
  const t1 = performance.now();
  engine.winChance(me, engine.company("saw", "D"));
  ok(ms(t1) < 2, "a sampled cell is cached");
  ok(pWeak < pOwn, `a stripped build has worse odds (${pct(pWeak)} against ${pct(pOwn)})`);
  console.log(`  form cell for an own build: 24 fights in ${cell.toFixed(0)} ms; own ${pct(pOwn)}, stripped ${pct(pWeak)} against Class D saw`);
}

console.log(failures ? `FAILED: ${failures} checks` : "ok");
process.exit(failures ? 1 : 0);
