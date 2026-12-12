/**
 * Headless check of the Deep: scripted descents with faces settled by the machine alone (the face with no orders, as
 * R.autoFace fights it) and by the rule-of-thumb operator, and assertions on
 * the economy and on every event the rest of the prototype listens for.
 *
 *   npx tsx scripts/works-deep-check.ts [--n 120] [--quick]
 *
 * A "row" is the journey that matters to progress: from the last inset you threw to the next one (Level 1 from the
 * landing). The plain operator keeps to the road, takes what lies beside it and rings once the switch is thrown.
 */
import { readFileSync } from "node:fs";
import { World, looksIn, newWorld } from "../works/core/world";
import { DEED, EV, MOD } from "../works/core/keys";
import { SHIFT_WAGE, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type System } from "../works/core/types";
import { deep } from "../works/places/deep/index";
import { knockon } from "../works/systems/knockon/index";
import { BOSSES, HORIZONS, KIT, OFFICIALS, OLD_HANDS, TUNE, horizonOf } from "../works/places/deep/data";
import * as R from "../works/places/deep/rules";
import type { FaceConfig, FaceOutcome } from "../works/places/deep/face/types";
import { Face } from "../works/places/deep/face/rules";
import { playOut, ruleOfThumb, type Operator } from "../works/places/deep/face/operators";
import { orderCode, replay, setupOf } from "../works/places/deep/face/settle";
import { answerSlip, askText, sendAsk } from "../works/systems/goals/neighbours";
import { DX, DY, crawlModel, stepTarget, type Dir } from "../works/places/deep/crawl/model";
import { crawlDemo, crawlDemoOf } from "../works/places/deep/crawl/demo";

const args = process.argv.slice(2);
const N = Number(args[args.indexOf("--n") + 1]) || (args.includes("--quick") ? 40 : 120);

let failures = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { failures++; origError(...a); };
function check(ok: boolean, what: string): void { if (ok) console.log(`  ok    ${what}`); else { failures++; console.log(`  FAIL  ${what}`); } }

/**
 * Stands in for the working floors, which this check does not load: an understudy who looks in and whose box at this
 * whistle was not spent below is paid one Company posting into its own purse, as trade pays it.
 */
const wages: System = {
  id: "wages", title: "Wages", order: 1,
  onWhistle(ctx) {
    for (const r of ctx.state.residents) if (!r.isPlayer && ctx.present(r.id) && ctx.posting(r.id, ctx.now())?.kind !== "below") ctx.credit(r.id, SHIFT_WAGE, "a Company posting");
  },
};
function world(seed: number, week = 1, people?: number, paid = false): World {
  const w = new World(newWorld(seed, "you", people));
  w.use(paid ? [wages, deep] : [deep]);
  w.state.clock.shift = (week - 1) * SHIFTS_PER_WEEK;
  w.state.player.charge = w.state.player.chargeMax;
  return w;
}
const fmt = (x: number, d = 0) => x.toFixed(d).padStart(7);

// ---------------------------------------------------------------------------------------------------------------------
// A scripted operator

/**
 * A face fought as the screen fights it (works/places/deep/face/view.ts builds the same setup), with a scripted operator
 * giving the orders. The floor is the level's and the seed's; the refuge is B, as the face check's spread uses.
 */
function operatedFace(cfg: FaceConfig, op: Operator): FaceOutcome {
  const face = new Face(setupOf(cfg, cfg.refuge ?? "B"));
  playOut(face, op);
  return face.result([cfg.player.id, ...cfg.units.map((u) => u.id)]);
}
/** The operator at the faces of the journeys being run: null sends the machine alone (R.autoFace: the same face, no orders). */
let OP: Operator | null = null;
const fights = { n: 0, won: 0 };

/** Settle whatever face is pending. Returns false when the descent is over or the way is barred. */
function settle(ctx: Ctx): boolean {
  for (let tries = 0; tries < 3; tries++) {
    const d = R.slice(ctx).descent;
    if (!d) return false;
    if (!d.pending) return true;
    const p = R.pendingFace(ctx)!;
    if (!R.fitForFace(d) && p.face.role !== "ambush") {
      while (d.tools.weld > 0 && !R.fitForFace(d)) { R.standOff(ctx); R.act(ctx, "weld"); return false; }
      if (R.slipPast(ctx, "fusee") === null) return true;
      R.standOff(ctx); return false;
    }
    const cfg = R.faceConfig(ctx)!;
    const o = OP ? operatedFace(cfg, OP) : R.autoFace(ctx.engine, cfg);
    fights.n++; if (o.won) fights.won++;
    R.resolveFace(ctx, o);
  }
  const d = R.slice(ctx).descent;
  if (d?.pending) R.standOff(ctx);
  return !!d && !d.pending;
}
/** Walk to a chamber by the shortest open way, fighting what bars it. False if the cab did not get there. */
function goTo(ctx: Ctx, target: number): boolean {
  for (let guard = 0; guard < 40; guard++) {
    const d = R.slice(ctx).descent;
    if (!d) return false;
    if (d.visit.at === target) return true;
    const plan = R.planOf(ctx, d.level);
    const path = R.pathBetween(plan, d.visit.at, target, (a, b) => !R.wetShut(ctx, plan, a, b));
    if (!path || d.cells <= 0) return false;
    if (d.condition < 0.5 && d.tools.weld > 0) R.act(ctx, "weld");
    const level = d.level;
    const r = R.move(ctx, path[0]!);
    if (!r.ok) return false;
    if (r.what !== "moved") {
      const before = R.slice(ctx).descent?.visit.at;
      if (!settle(ctx)) { const dd = R.slice(ctx).descent; if (!dd || dd.level !== level || dd.visit.at === before) { if (!dd || !R.fitForFace(dd)) return false; } }
    }
  }
  return false;
}
/** Take what lies one chamber off the road from here: an open cache, a bench, a place to bank. */
function beside(ctx: Ctx, greedy: boolean): void {
  const d = R.slice(ctx).descent;
  if (!d) return;
  const plan = R.planOf(ctx, d.level); const here = d.visit.at;
  for (const w of plan.chambers[here]!.ways) {
    const dd = R.slice(ctx).descent;
    if (!dd || dd.visit.at !== here || dd.cells < 4) return;
    const c = plan.chambers[w]!;
    const want = (c.kind === "cache" && !dd.visit.seen.includes(c.id)) || (c.kind === "refuge" && !dd.visit.seen.includes(c.id) && (dd.condition < 0.75 || !R.carryEmpty(dd.carried)))
      || (greedy && c.kind === "face" && dd.visit.faces[c.id]?.done === 0 && !plan.routeFaces.includes(c.id) && dd.condition > 0.6);
    if (!want || R.wetShut(ctx, plan, here, w)) continue;
    if (!goTo(ctx, w)) return;
    for (const id of ["cache", "cut", "mend", "bank"]) if (R.actions(ctx).some((a) => a.id === id && !a.off)) R.act(ctx, id);
    if (greedy && c.kind === "face") beside(ctx, false);
    if (!goTo(ctx, here)) return;
  }
}
interface Run { threw: boolean; wrecked: boolean; worth: number; brass: number; charge: number; faces: number; kit: number; salvage: number; crates: number }
/** From the inset on `level - 1` (or the landing on Level 1) to the inset on `level`, then up. */
function journey(seed: number, level: number, greedy = false, taught = false): Run {
  const w = world(seed, 6); const ctx = w.ctx; const s = R.slice(ctx);
  if (taught) s.taught = true;
  for (let l = 1; l < level; l++) s.insets.push(l);
  const from = Math.max(1, level - 1);
  const why = R.startDescent(ctx, from);
  if (why) throw new Error(why);
  const walk = (to: number): boolean => {
    const d = s.descent; if (!d) return false;
    const plan = R.planOf(ctx, d.level);
    const road = R.pathBetween(plan, d.visit.at, to) ?? [];
    for (const step of road) {
      beside(ctx, greedy);
      if (!s.descent) return false;
      if (!goTo(ctx, step)) return false;
    }
    beside(ctx, greedy);
    return !!s.descent && s.descent.visit.at === to;
  };
  let ok = true;
  if (level > 1) { ok = walk(R.planOf(ctx, from).exit) && R.act(ctx, "shaft") === null; }
  if (ok) ok = walk(R.planOf(ctx, level).inset);
  if (ok && s.descent && R.actions(ctx).some((a) => a.id === "inset")) R.act(ctx, "inset");
  if (s.descent) R.act(ctx, "ring");
  const slip = s.last!;
  return { threw: s.insets.includes(level), wrecked: slip.how === "wrecked", worth: R.carryWorth(slip.up), brass: slip.up.brass, charge: slip.charge, faces: slip.faces, kit: slip.up.kit.length, salvage: slip.up.salvage, crates: R.crates(slip.up) };
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// ---------------------------------------------------------------------------------------------------------------------
// 1. The economy by depth

/** `--pay`: the operator's pay table only (section 1b), for tuning. */
const PAY = args.includes("--pay");
const rows: Record<number, { threw: number; wreck: number; take: number; takeUp: number; perCh: number; brass: number; plain: number; plainPerCh: number }> = {};
if (!PAY) {
console.log(`The Deep, ${N} descents a row, faces settled by the machine alone (no operator). A crate is reckoned at ${TUNE.crateWorth} cr and a brass tally at ${TUNE.brassWorth}.`);
console.log(`${"journey".padEnd(26)}${"class".padStart(6)}${"threw".padStart(7)}${"wreck".padStart(7)}${"take".padStart(7)}${"  if up".padStart(7)}${"cr+gds".padStart(7)}${"charge".padStart(7)}${"cr/ch".padStart(7)}${"brass".padStart(7)}${"crates".padStart(7)}${"faces".padStart(7)}${"kit".padStart(7)}`);
const t0 = Date.now();
for (const level of [1, 2, 3, 4, 6, 9, 12]) {
  const runs: Run[] = [];
  for (let i = 0; i < N; i++) runs.push(journey(3000 + i * 7 + level, level));
  const up = runs.filter((r) => !r.wrecked);
  const row = { threw: mean(runs.map((r) => +r.threw)), wreck: mean(runs.map((r) => +r.wrecked)), take: mean(runs.map((r) => r.worth)), takeUp: mean(up.map((r) => r.worth)), perCh: mean(runs.map((r) => r.worth)) / mean(runs.map((r) => r.charge)), brass: mean(up.map((r) => r.brass)),
    plain: mean(up.map((r) => r.salvage + r.crates * TUNE.crateWorth)), plainPerCh: mean(up.map((r) => r.salvage + r.crates * TUNE.crateWorth)) / mean(up.map((r) => r.charge)) };
  rows[level] = row;
  const w = world(1, 6);
  console.log(`${(level === 1 ? "landing to inset 1" : `inset ${level - 1} to inset ${level}`).padEnd(26)}${R.classOf(w.ctx, level).padStart(6)}${fmt(row.threw * 100)}%${fmt(row.wreck * 100).slice(1)}%${fmt(row.take)}${fmt(row.takeUp)}${fmt(row.plain)}${fmt(mean(runs.map((r) => r.charge)), 1)}${fmt(row.perCh, 1)}${fmt(row.brass, 1)}${fmt(mean(up.map((r) => r.crates)), 1)}${fmt(mean(runs.map((r) => r.faces)), 1)}${fmt(mean(runs.map((r) => r.kit)), 2)}`);
}
{
  const runs: Run[] = [];
  for (let i = 0; i < N; i++) runs.push(journey(9000 + i * 5, 2, true));
  console.log(`${"inset 1 to 2, greedy".padEnd(26)}${"".padStart(6)}${fmt(mean(runs.map((r) => +r.threw)) * 100)}%${fmt(mean(runs.map((r) => +r.wrecked)) * 100).slice(1)}%${fmt(mean(runs.map((r) => r.worth)))}${fmt(mean(runs.filter((r) => !r.wrecked).map((r) => r.worth)))}${fmt(mean(runs.filter((r) => !r.wrecked).map((r) => r.salvage + r.crates * TUNE.crateWorth)))}${fmt(mean(runs.map((r) => r.charge)), 1)}${fmt(mean(runs.map((r) => r.worth)) / mean(runs.map((r) => r.charge)), 1)}${fmt(mean(runs.filter((r) => !r.wrecked).map((r) => r.brass)), 1)}${fmt(mean(runs.filter((r) => !r.wrecked).map((r) => r.crates)), 1)}${fmt(mean(runs.map((r) => r.faces)), 1)}${fmt(mean(runs.map((r) => r.kit)), 2)}`);
}
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)\n`);
check(rows[1]!.threw >= 0.7, `a new player clears Level 1: the switch is thrown on ${Math.round(rows[1]!.threw * 100)}% of first descents (wants 70% or more)`);
check(rows[1]!.wreck <= 0.25, `Level 1 wrecks ${Math.round(rows[1]!.wreck * 100)}% of machines sent alone (wants 25% or fewer)`);
check(rows[6]!.wreck >= 0.35 && rows[6]!.threw <= 0.6, `Level 6 is hard: ${Math.round(rows[6]!.wreck * 100)}% wrecked, switch thrown on ${Math.round(rows[6]!.threw * 100)}% (wants 35% or more wrecked, 60% or fewer thrown)`);
// Sent alone the machine fights the face the screen would, with the Company's condition by class and no orders: past
// the Stores Ganger's set piece it wins about a face in three, so a journey of two or three faces is mostly a wreck.
check([3, 6, 9, 12].every((l) => rows[l]!.wreck >= 0.6), `past the first face, a machine sent alone is wrecked on most journeys: ${[1, 2, 3, 6, 9, 12].map((l) => `${Math.round(rows[l]!.wreck * 100)}%`).join(", ")} on Levels 1, 2, 3, 6, 9, 12`);
check(rows[1]!.takeUp >= 60 && rows[1]!.takeUp <= 600, `a Level 1 descent that comes up brings ${Math.round(rows[1]!.takeUp)} cr of take (wants 60 to 600)`);
// What a descent that comes up pays by depth is measured with an operator (1b): sent alone, too few come up below Level 2.
}

// ---------------------------------------------------------------------------------------------------------------------
// 1b. The same journeys with an operator at the faces: the face check's rule-of-thumb operator, on the face's own floors

const ON = Number(args[args.indexOf("--on") + 1]) || (args.includes("--quick") ? 24 : 60);
const opRows: Record<number, { wreck: number; perCh: number; takeUp: number; won: number; charge: number; plainPerCh: number; brass: number; brassAll: number; salvAll: number }> = {};
{
  console.log(`\nWith an operator: ${ON} descents a row, every face fought on its own floor by the rule-of-thumb operator (refuge B), a resident who has been taught.`);
  console.log(`"cr+gds/ch" is credits and goods a charge for a descent that comes up: what an operator who brings the machine home earns, brass and kit aside.`);
  console.log(`${"journey".padEnd(26)}${"class".padStart(6)}${"threw".padStart(7)}${"wreck".padStart(7)}${"faces".padStart(7)}${"won".padStart(7)}${"take".padStart(7)}${"  if up".padStart(7)}${"charge".padStart(7)}${"cr/ch".padStart(7)}${"brass".padStart(7)}${"kit".padStart(7)}${"cr+gds/ch".padStart(10)}`);
  const t1 = Date.now();
  OP = ruleOfThumb;
  for (const level of [1, 2, 3, 4, 6, 9, 12]) {
    fights.n = 0; fights.won = 0;
    const runs: Run[] = [];
    for (let i = 0; i < ON; i++) runs.push(journey(3000 + i * 7 + level, level, false, true));
    const up = runs.filter((r) => !r.wrecked);
    const row = { wreck: mean(runs.map((r) => +r.wrecked)), perCh: mean(runs.map((r) => r.worth)) / mean(runs.map((r) => r.charge)), takeUp: mean(up.map((r) => r.worth)), won: fights.won / Math.max(1, fights.n), charge: mean(runs.map((r) => r.charge)),
      plainPerCh: mean(up.map((r) => r.salvage + r.crates * TUNE.crateWorth)) / mean(up.map((r) => r.charge)), brass: mean(up.map((r) => r.brass)),
      brassAll: mean(runs.map((r) => r.brass)), salvAll: mean(runs.map((r) => r.salvage)) };
    opRows[level] = row;
    console.log(`${(level === 1 ? "landing to inset 1" : `inset ${level - 1} to inset ${level}`).padEnd(26)}${R.classOf(world(1, 6).ctx, level).padStart(6)}${fmt(mean(runs.map((r) => +r.threw)) * 100)}%${fmt(row.wreck * 100).slice(1)}%${fmt(mean(runs.map((r) => r.faces)), 1)}${fmt(row.won * 100).slice(1)}%${fmt(mean(runs.map((r) => r.worth)))}${fmt(row.takeUp)}${fmt(row.charge, 1)}${fmt(row.perCh, 1)}${fmt(mean(up.map((r) => r.brass)), 1)}${fmt(mean(runs.map((r) => r.kit)), 2)}${fmt(row.plainPerCh, 1).padStart(10)}`);
  }
  OP = null;
  console.log(`(${((Date.now() - t1) / 1000).toFixed(1)} s)\n`);
  if (args.includes("--pay")) process.exit(0);
  // The design (visit.md): an evening below costs a box and the winder's 40 cr, pays almost nothing in credits, and turns
  // the resident's time into brass. What the Company pays out (salvage, sums, bounties, scrap) is a tenth of what it was;
  // brass stands. So, with an operator and wrecks and all: the salvage a descent brings up is about the check, brass is
  // most of the take at its worth, and brass grows with each horizon below the Old Stores.
  const op = (l: number) => opRows[l]!.perCh;
  const all = [1, 2, 3, 4, 6, 9, 12];
  console.log(`  with an operator, a descent brings up (wrecks and all): salvage ${all.map((l) => opRows[l]!.salvAll.toFixed(0)).join(", ")} cr and brass ${all.map((l) => opRows[l]!.brassAll.toFixed(1)).join(", ")} on Levels ${all.join(", ")}; the check is ${TUNE.checkCr} cr`);
  check(all.every((l) => opRows[l]!.salvAll <= 2 * TUNE.checkCr) && [1, 2, 3].every((l) => opRows[l]!.salvAll <= TUNE.checkCr * 1.25),
    `an evening below pays almost nothing in credits: salvage a descent about the ${TUNE.checkCr} cr check in the Old Stores, never twice it (${all.map((l) => opRows[l]!.salvAll.toFixed(0)).join(", ")} cr)`);
  check(all.every((l) => opRows[l]!.salvAll - TUNE.checkCr < SHIFT_WAGE),
    `less the check, a descent's credits are under one shift's wage (${SHIFT_WAGE} cr) at every depth: ${all.map((l) => (opRows[l]!.salvAll - TUNE.checkCr).toFixed(0)).join(", ")} cr`);
  check(op(1) >= 4 && all.every((l) => op(l) <= 30),
    `with an operator, wrecks and all, a charge brings up ${all.map((l) => op(l).toFixed(1)).join(", ")} cr of take at its worth (brass at ${TUNE.brassWorth}, crates at ${TUNE.crateWorth}) on Levels ${all.join(", ")} (wants 4 or more on Level 1, never over 30)`);
  // The Wet Levels' face floors are tuned in face/, so Level 4 (half the Old Stores' journey) is printed but not ranked.
  const br = (l: number) => opRows[l]!.brassAll;
  check(br(6) > Math.max(br(2), br(3)) && br(9) > br(6) && br(12) >= br(9) - 1,
    `and more brass with depth below the Old Stores: ${[3, 6, 9, 12].map((l) => br(l).toFixed(1)).join(", ")} a descent on Levels 3, 6, 9, 12`);
  check(opRows[9]!.brass > opRows[1]!.brass * 1.5, `depth pays in brass: ${opRows[1]!.brass.toFixed(1)} a descent that comes up on Level 1, ${opRows[9]!.brass.toFixed(1)} on Level 9`);
  // Orders are what the Deep pays for: below the first face, wrecks and all, an operator earns more a charge than the
  // machine sent alone at every level, and is wrecked less often.
  const deeper = [3, 6, 9, 12];
  check(deeper.every((l) => opRows[l]!.perCh > rows[l]!.perCh && opRows[l]!.wreck < rows[l]!.wreck),
    `wrecks and all, an operator earns more a charge than the machine sent alone: ${deeper.map((l) => `${opRows[l]!.perCh.toFixed(1)} against ${rows[l]!.perCh.toFixed(1)}`).join(", ")} cr a charge on Levels ${deeper.join(", ")}`);
}
{
  // The verdict: "On Level 1 every ordinary face against a plated unit ended on the pit's timer and paid nothing, five
  // times of five." Measured on the open floor against a Class A unit as Level 1 posts it (seeds 20000 on), and the rule
  // since keeper three: a face won by the pit pays its brass on Level 1 (PIT_BRASS_TO_LEVEL), still no salvage.
  const player = R.playerFighter(world(1).ctx);
  const KINDS = ["saw", "hammer", "ram", "spinner", "flipper", "grabber", "torch"] as const;
  const L1 = 70; const how: Record<string, number> = {};
  for (let i = 0; i < L1; i++) {
    const u = world(1).ctx.engine.company(KINDS[i % KINDS.length]! as never, "A", { id: "u1", name: "Class A unit" });
    const face = new Face({ seed: 20000 + i, player, units: [u], tools: { weld: 2, fusee: 2 }, refuge: "B", floor: "aisle", level: 1 });
    playOut(face, ruleOfThumb);
    const r = face.result([player.id, "u1"]);
    const k = r.won ? (r.how === "pit" ? "pit" : "floor") : "lost";
    how[k] = (how[k] ?? 0) + 1;
  }
  const won = (how.pit ?? 0) + (how.floor ?? 0);
  console.log(`  Level 1, an ordinary face, rule of thumb from refuge B, ${L1} fights: won ${won} (${how.floor ?? 0} on the floor, ${how.pit ?? 0} down the pit), lost ${how.lost ?? 0}`);
  // What a face won by the pit carries now, on Level 1 and on Level 2.
  const pitPays = (level: number) => {
    const w = world(5, 3); const ctx = w.ctx; const s = R.slice(ctx); s.taught = true;
    for (let l = 1; l < level; l++) s.insets.push(l);
    R.startDescent(ctx, level, { free: true });
    const fc = R.planOf(ctx, level).routeFaces[0]!;
    stepInto(ctx, (c) => c.id === fc);
    const cfg = R.faceConfig(ctx)!; const d = s.descent!;
    const b0 = d.carried.brass, s0 = d.carried.salvage;
    R.resolveFace(ctx, { won: true, how: "pit", beats: 4, toolsLeft: { weld: 2, fusee: 2 }, condition: 0.8, beaten: [], pitted: cfg.units.map((u) => u.id) });
    return { brass: d.carried.brass - b0, salvage: d.carried.salvage - s0, said: d.log[d.log.length - 1] ?? "", dropped: d.dropped.length };
  };
  const p1 = pitPays(1), p2 = pitPays(2);
  check(won > 0 && (how.pit ?? 0) / won > 0.3 && p1.brass === 1 && p1.salvage === 0 && p1.dropped > 0 && /brass is paid all the same/.test(p1.said) && p2.brass === 0 && p2.salvage === 0,
    `a Level 1 face won by the pit (${how.pit ?? 0} of ${won} wins) pays its brass, ${p1.brass}, and no salvage, and the unit still turns up a level lower; on Level 2 it pays nothing ("${p1.said}")`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 2. Plans

console.log("\nPlans");
{
  let chambers = 0, n = 0, minFaces = 99, bad = 0;
  for (let seed = 1; seed <= 40; seed++) for (let level = 1; level <= 12; level++) {
    const p = R.planFor(seed, 1, level); n++; chambers += p.chambers.length;
    const kinds = p.chambers.map((c) => c.kind);
    minFaces = Math.min(minFaces, kinds.filter((k) => k === "face").length);
    const need = ["foot", "inset", level === 12 ? "gate" : "shaft", "refuge", "cache", ...(level % 3 === 0 ? ["boss", "main"] : []), ...([3, 6, 9].includes(level) ? ["office"] : []), ...([1, 2, 4, 5, 6, 8, 10].includes(level) ? ["hatch"] : []), ...([1, 2, 6, 8, 10].includes(level) ? ["store"] : [])];
    if (need.some((k) => !kinds.includes(k as R.ChamberKind))) bad++;
    // The road is dry with the tide in, and stays dry with the sluice worked (which floods the refuge roads).
    if (!R.pathBetween(p, p.foot, p.exit, (a, b) => !p.wet.includes(R.edgeKey(a, b)) && !p.flood.includes(R.edgeKey(a, b)))) bad++;
    if (!R.pathBetween(p, p.foot, p.inset, (a, b) => !p.wet.includes(R.edgeKey(a, b)) && !p.flood.includes(R.edgeKey(a, b)))) bad++;
    if ((level > 3) !== (p.named >= 0) || (p.named >= 0 && p.chambers[p.named]!.kind !== "cache")) bad++;
    if (level >= 4 && level <= 6 && !p.chambers[p.named]!.ways.some((w) => p.wet.includes(R.edgeKey(p.named, w)))) bad++;
    if (level === 6) { const low = p.chambers.find((c) => c.kind === "store")!; if (!low.ways.every((w) => p.wet.includes(R.edgeKey(low.id, w)))) bad++; }
    if ((level >= 7 && level <= 9) !== p.chambers.some((c) => c.hot || c.hot2) || p.chambers.some((c) => c.hot && c.hot2)) bad++;
    const main = p.chambers.find((c) => c.kind === "main");
    if (main && !(main.ways.length === 1 && p.chambers[main.ways[0]!]!.kind === "boss")) bad++;
  }
  check(bad === 0, `480 plans: every level has its landing, inset, way down, refuge and cache, its officials and hatches, a dry road, and a main only behind its boss; below Level 3 a named cache (in a low gallery on the Wet Levels); two sets of hot plate on Levels 7 to 9 and nowhere else`);
  check(minFaces >= 2, `every level has at least two faces on the road (fewest found: ${minFaces}); chambers a level: ${(chambers / n).toFixed(1)}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 3. Every event, forced

console.log("\nEvents and knock-ons");
function listen(w: World): Record<string, any[]> {
  const got: Record<string, any[]> = {};
  for (const ev of [EV.inset, EV.horizon, EV.official, EV.boss, EV.strayWoken, EV.strayCleared, EV.oldHand, EV.mainThrown]) w.ctx.on(ev, (p) => { (got[ev] ??= []).push(p); });
  return got;
}
const win = (ctx: Ctx) => { const cfg = R.faceConfig(ctx)!; R.resolveFace(ctx, { won: true, how: "knockout", beats: 6, toolsLeft: cfg.tools, condition: 0.8, beaten: cfg.units.map((u) => u.id), pitted: [] }); };
const lose = (ctx: Ctx) => { const cfg = R.faceConfig(ctx)!; R.resolveFace(ctx, { won: false, how: "lost", beats: 4, toolsLeft: cfg.tools, condition: 0, beaten: [], pitted: [] }); };
/** Put the cab beside a chamber of a kind and step into it (a test's liberty: no walking). */
function stepInto(ctx: Ctx, pred: (c: R.Chamber) => boolean): R.Chamber {
  const d = R.slice(ctx).descent!; const plan = R.planOf(ctx, d.level);
  const c = plan.chambers.find(pred)!;
  d.pending = null; d.visit.at = c.ways[0]!; d.cells = 18;
  const r = R.move(ctx, c.id);
  if (!r.ok) throw new Error(r.why);
  return c;
}
{
  // Inset, wreck and bank.
  const w = world(11); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  check(R.startDescent(ctx, 1) === null && w.state.player.charge === 81 - TUNE.check, `the winder's check costs ${TUNE.check} charge`);
  check(R.canStart(ctx, 1) !== null, "one descent at a time");
  const d = s.descent!; const plan = R.planOf(ctx, 1);
  d.carried.salvage = 100; d.visit.at = plan.chambers.find((c) => c.kind === "refuge")!.id;
  R.act(ctx, "bank");
  d.carried.salvage = 55; d.carried.brass = 2;
  d.visit.at = plan.inset; d.pending = null;
  R.act(ctx, "inset");
  check(s.insets.includes(1) && got[EV.inset]?.[0]?.who === "you" && got[EV.inset]![0].level === 1, "throwing the switch emits deep.inset {who: you, level: 1}");
  check((w.state.counts[DEED.inset(1)] ?? []).includes("you") && w.state.register.some((e) => e.what === "First to throw the inset on Level 1" && e.rank === 1), "the deed is counted and entered in the Register at rank 1");
  d.carried.salvage = 70;
  stepInto(ctx, (c) => c.id === plan.routeFaces[1]);
  const credits = w.state.player.credits;
  lose(ctx);
  check(s.descent === null && s.last?.how === "wrecked" && w.state.player.credits === credits + 155 && w.state.player.brass === 2 && s.last.lost.salvage === 70, "wrecked at a face: the cage brings up what was banked (155 cr, 2 brass) and the 70 cr carried is left below");
  w.soundWhistle(); w.state.player.charge = 81;
  check(R.cageStops(ctx).includes(1) && R.startDescent(ctx, 1) === null && s.descent!.visit.at === plan.inset, "the next descent, a box later, starts at the thrown inset");
}
{
  // A named stray: met and left, then met again and cleared.
  const w = world(12); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  s.insets.push(1); R.startDescent(ctx, 1); R.act(ctx, "ring");
  R.startDescent(ctx, 1, { free: true });
  const d = s.descent!; const plan = R.planOf(ctx, 1); const fc = plan.routeFaces[1]!;
  d.visit.faces[fc] = { units: [{ id: "stray-x", kind: "saw", grade: "B", name: "LAST ORDERS" }], role: "stray", name: "LAST ORDERS", done: 0, open: false, attempts: 0 };
  stepInto(ctx, (c) => c.id === fc);
  const cfg = R.faceConfig(ctx)!;
  check(cfg.canWithdraw === true && cfg.units[0]!.name === "LAST ORDERS" && cfg.player.id === "you-bot", "a named stray's face can be withdrawn from, and the player's machine is you-bot");
  R.resolveFace(ctx, { won: false, how: "withdrew", beats: 2, toolsLeft: cfg.tools, condition: 0.7, beaten: [], pitted: [] });
  check(w.state.strays.length === 1 && w.state.strays[0]!.level === 1 && w.state.strays[0]!.wokenBy === "crew0" && got[EV.strayWoken]?.[0]?.name === "LAST ORDERS" && got[EV.strayWoken]![0].classLetter === "B", "withdrawing wakes it: pushed to state.strays on its level, deep.strayWoken emitted");
  check(R.docket(ctx).some((l) => l.text.includes("LAST ORDERS") && !!l.pay), "the docket carries the woken stray with its bounty");
  R.act(ctx, "ring");
  w.state.strays[0]!.hoard = { plate: 6 };
  R.startDescent(ctx, 1, { free: true });
  const again = Object.entries(s.descent!.visit.faces).find(([, f]) => f.role === "woken");
  check(!!again, "while it is still below, the next descent to its level finds it at a face");
  stepInto(ctx, (c) => c.id === Number(again![0]));
  win(ctx);
  check(w.state.strays.length === 0 && got[EV.strayCleared]?.[0]?.name === "LAST ORDERS" && s.descent!.carried.goods.plate === 6 && s.descent!.carried.salvage >= R.strayBounty("B") && R.strayBounty("B") === 8, `beating it clears it: removed, deep.strayCleared emitted, the Company's bounty (${R.strayBounty("B")} cr, a tenth of the old 80) and the hoard carried`);
}
{
  // Level 3: the Deputy, the Storekeeper, the conveyor. Level 4: below a horizon.
  const w = world(13, 3); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  s.insets.push(1, 2, 3);
  check(R.descentCost(ctx, 3) === TUNE.check + 2, `the ride to Level 3 costs ${TUNE.check + 2} charge`);
  R.startDescent(ctx, 3);
  stepInto(ctx, (c) => c.kind === "office"); win(ctx);
  check(got[EV.official]?.[0]?.level === 3 && got[EV.official]![0].name === "THE DEPUTY" && (w.state.counts[DEED.official(3)] ?? []).length === 1 && s.descent!.carried.kit.some((k) => k.grade === "Works-modified") && !s.descent!.carried.kit.some((k) => k.grade === "Pattern-shop"), "beating the Deputy: deep.official, counted, a Works-modified piece from his desk and nothing of the Pattern shop's");
  stepInto(ctx, (c) => c.kind === "boss");
  check(R.slipPast(ctx, "fusee") !== null && R.slipPast(ctx, "open") !== null, "no fusee and no walking past a boss who holds his post");
  win(ctx);
  check(got[EV.boss]?.[0]?.horizon === 1 && s.descent!.carried.kit.some((k) => k.registered && k.grade === "Presentation") && R.houseOpen(ctx, 1), "beating the Storekeeper: deep.boss {horizon: 1}, a Registered piece, the conveyor house open");
  const d = s.descent!; const plan = R.planOf(ctx, 3);
  const r = R.move(ctx, plan.chambers.find((c) => c.kind === "main")!.id);
  check(r.ok && R.act(ctx, "main") === null && got[EV.mainThrown]?.[0]?.main === "conveyor" && got[EV.mainThrown]![0].setting === "gate" && got[EV.mainThrown]![0].who === "you", "the conveyor lever thrown by hand emits deep.mainThrown {main: conveyor, setting: gate}");
  check(R.act(ctx, "main") !== null && got[EV.mainThrown]!.length === 1, "one throw a week on a main");
  d.pending = null; d.visit.at = plan.exit;
  check(R.act(ctx, "shaft") === null && s.descent!.level === 4 && got[EV.horizon]?.[0]?.horizon === 1 && s.below.includes(1), `the shaft to Level 4 costs ${TUNE.shaft} charge and emits deep.horizon {horizon: 1}`);
  R.act(ctx, "ring");
  check(w.state.player.kit.some((k) => k.registered), "the Registered piece comes up into the locker");
  const reg = w.state.player.kit.find((k) => k.registered)!;
  check(R.fit(ctx, reg.id) === null && R.lampRoom(ctx).flags.noentry === 1 && R.breakForBrass(ctx, reg.id) !== null, "it fits in a pocket and cannot be broken for brass");
  w.ctx.emit(EV.audit, { era: 1 });
  check(!w.state.player.kit.some((k) => k.registered) && s.insets.length === 0, "the Audit takes Registered pieces back and shuts the insets");
}
{
  // An old hand, and the modifiers the mains set.
  const w = world(14); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  check(R.openHatches(ctx).map((x) => x.id).join() === "signwriter,lampman", "week 1: the Signwriter's and the Lampman's hatches are open");
  s.insets.push(1, 2); R.startDescent(ctx, 2);
  const d = s.descent!; const plan = R.planOf(ctx, 2);
  d.visit.at = plan.chambers.find((c) => c.kind === "store")!.id;
  check(R.act(ctx, "load") === null, "the lamp glasses are taken up at the racking");
  d.visit.at = plan.chambers.find((c) => c.kind === "hatch")!.id;
  const reach0 = R.reach(ctx, d);
  check(R.act(ctx, "job") === null && got[EV.oldHand]?.[0]?.id === "lampman" && ctx.mod(MOD.lamp, 0) === 1 && R.reach(ctx, d) === reach0 + 1 && d.banked.brass === 4, "closing LAMPMAN No. 3's job: deep.oldHand, lamp.bonus set for a week, the lamp shows a chamber farther, 4 brass");
  check(w.state.notices.some((n) => n.text.includes("LAMPMAN No. 3")) && R.jobDoneThisWeek(ctx, "lampman"), "a notice names who brought him up, and the hatch is closed for the week");
  R.act(ctx, "ring");

  const c0 = R.classOf(ctx, 5); ctx.setMod(MOD.deepClass, 1, "shutters open"); ctx.setMod(`${MOD.deepClass}.L5`, -1, "level given up");
  check(R.classOf(ctx, 5) === c0 && R.classOf(ctx, 6) === "E", "deep.class adds a class to every inhabitant and deep.class.L5 takes one off Level 5");
  ctx.clearMod(MOD.deepClass);
  ctx.setMod(MOD.freeCage, 2, "first inset");
  check(R.descentCost(ctx, 2) === 0 && R.descentCost(ctx, 1) > 0, "deep.freeCage waives the ride to its level");
  w.state.clock.shift = 2 * SHIFTS_PER_WEEK + 1;
  const wetLevel = [4, 5, 6].find((l) => !R.tideLow(ctx, l))!;
  ctx.setMod(MOD.lowTide, 1, "pumps on the levels");
  check(R.tideLow(ctx, wetLevel), "deep.lowTide holds Levels 4 to 6 at low tide");
  ctx.setMod(MOD.straysWalk, 1, "shutters open");
  check(R.straysWalk(ctx), "deep.straysWalk is read");
}
{
  // Caches follow the conveyor.
  const hold = (thin: boolean) => {
    let n = 0;
    for (let i = 0; i < 30; i++) {
      const w = world(500 + i); const ctx = w.ctx; const s = R.slice(ctx);
      if (thin) ctx.setMod(MOD.cache, 0.5, "conveyor to the gate");
      R.startDescent(ctx, 1); const d = s.descent!; const plan = R.planOf(ctx, 1);
      const c = plan.chambers.find((x) => x.kind === "cache")!;
      d.visit.at = c.id; d.visit.locked = [];
      R.act(ctx, "cache"); n += R.crates(d.carried);
    }
    return n / 30;
  };
  const full = hold(false), thin = hold(true);
  check(thin < full * 0.65 && thin > full * 0.35, `deep.cache at a half thins the Old Stores' caches: ${full.toFixed(1)} crates full, ${thin.toFixed(1)} thin`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 3b. Each horizon's own rule

console.log("\nThe horizons' rules");
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
{
  // The Wet Levels: the tide, the sluice, the sump store and its article.
  const w = world(21, 6); const ctx = w.ctx; const s = R.slice(ctx);
  while (R.tideLow(ctx, 5)) w.state.clock.shift++;
  s.insets.push(5); R.startDescent(ctx, 5);
  const d = s.descent!; const plan = R.planOf(ctx, 5); const sump = plan.chambers[plan.named]!; const road = sump.ways[0]!;
  d.visit.ambush = []; d.visit.locked = []; d.visit.at = road;
  check(sump.name === "sump store" && R.wetShut(ctx, plan, sump.id, road) && R.canMove(ctx, sump.id) !== null, "Wet Levels, tide in: the sump store stands in a low gallery and cannot be reached");
  d.visit.at = plan.inset; const cells = d.cells;
  const offer = R.actions(ctx).find((a) => a.id === "sluice");
  check(!!offer && !offer.off && /refuge/i.test(offer.pays ?? "") && R.actions({ ...ctx } as Ctx).length > 0, "the sluice is offered at the inset, and says what it floods before it is worked");
  check(R.act(ctx, "sluice") === null && d.cells === cells - TUNE.plantCell && !R.wetShut(ctx, plan, sump.id, road), `working the sluice costs ${TUNE.plantCell} cell and drains the low galleries`);
  const ref = plan.chambers.find((c) => c.kind === "refuge" && c.ways.some((x) => plan.flood.includes(R.edgeKey(c.id, x))))!;
  const refRoad = ref.ways.find((x) => plan.flood.includes(R.edgeKey(ref.id, x)))!;
  d.visit.at = refRoad;
  check(R.wetShut(ctx, plan, ref.id, refRoad) && R.canMove(ctx, ref.id) !== null, `and puts the water on the refuge roads: ${ref.name} cannot be reached while it is worked`);
  d.visit.at = road; if (d.visit.faces[sump.id]) d.visit.faces[sump.id]!.done = 1;
  const mv = R.move(ctx, sump.id);
  const pays = R.actions(ctx).find((a) => a.id === "cache")?.pays ?? "";
  check(mv.ok && R.act(ctx, "cache") === null && d.carried.salvage === R.cacheScrap(5, true) && d.carried.kit.length === 1 && d.carried.kit[0]!.grade !== "Stores issue" && d.carried.articles?.[0]?.id === "deep-L5" && /mantelpiece/.test(pays),
    `the sump store gives up ${R.cacheScrap(5, true)} cr of scrap, a piece above Stores issue (${d.carried.kit[0]?.grade}) and an article (${d.carried.articles?.[0]?.name}), and said so first`);
  d.visit.at = plan.inset;
  check(R.act(ctx, "sluice") === null && R.wetShut(ctx, plan, sump.id, road) && !R.wetShut(ctx, plan, ref.id, refRoad), "shut again, the low galleries fill and the refuge roads drain");
  R.act(ctx, "ring");
  check(w.state.player.articles.some((a) => a.id === "deep-L5" && a.worth === 40) && w.state.register.some((e) => /Brought up the sluice key/.test(e.what)) && s.last!.up.salvage === R.cacheScrap(5, true), "the article comes home to the mantelpiece and is entered in the Register");
  w.state.clock.shift += SHIFTS_PER_WEEK; w.state.player.charge = 81;
  ctx.setMod(MOD.lowTide, 1, "pumps on the levels");
  R.startDescent(ctx, 5);
  const d2 = s.descent!; d2.visit.locked = [];
  check(!!R.actions(ctx).find((a) => a.id === "sluice")?.off && !R.wetShut(ctx, plan, sump.id, road), "at low tide (here the pumps main on the levels) the low galleries are open and the sluice has nothing to drain");
  d2.visit.at = sump.id; R.act(ctx, "cache");
  check(!(d2.carried.articles ?? []).length && d2.carried.kit.length === 1, "next week the sump store is full again, with its piece of kit but no second article");
  R.act(ctx, "ring");
  check(w.state.player.articles.filter((a) => a.id === "deep-L5").length === 1, "one of each article is all a mantelpiece takes");
}
{
  // The Hot End: hot plate at every crossing, double hot on hot, the damper wheel, a hot face's pay, the Master's crib.
  const w = world(22, 6); const ctx = w.ctx; const s = R.slice(ctx);
  s.insets.push(8); R.startDescent(ctx, 8);
  const d = s.descent!; const plan = R.planOf(ctx, 8); d.visit.ambush = [];
  const a = plan.chambers.find((c) => c.hot)!, b = plan.chambers.find((c) => c.hot2)!;
  const cross = (c: R.Chamber, from?: number): number => {
    d.pending = null; if (d.visit.faces[c.id]) d.visit.faces[c.id]!.done = 1;
    d.visit.at = from ?? c.ways.find((x) => !R.hotNow(d.visit, plan.chambers[x]!)) ?? c.ways[0]!; d.cells = 18;
    const before = d.condition; const r = R.move(ctx, c.id);
    if (!r.ok) throw new Error(r.why);
    return before - d.condition;
  };
  const cool = a.ways.find((x) => !R.hotNow(d.visit, plan.chambers[x]!));
  check(cool !== undefined && near(cross(a, cool), TUNE.hotPlate) && near(cross(a, cool), TUNE.hotPlate), `Hot End: hot plate takes ${R.pct(TUNE.hotPlate)} at every crossing, not the first only`);
  check(near(cross(b), 0), "a plate of the other set is cool as the dampers are found");
  const n = plan.chambers[a.ways[0]!]!; const was = n.hot; n.hot = true;
  d.visit.at = n.id; const hh = cross(a, n.id); n.hot = was;
  check(near(hh, TUNE.hotPlate * 2), `hot on hot takes double: ${R.pct(hh)}`);
  d.visit.at = plan.inset; d.cells = 18;
  const offer = R.actions(ctx).find((x) => x.id === "damper");
  check(!!offer && /hot then/.test(offer.pays ?? "") && R.act(ctx, "damper") === null && d.cells === 18 - TUNE.plantCell && R.hotNow(d.visit, b) && !R.hotNow(d.visit, a), `the damper wheel at the inset costs ${TUNE.plantCell} cell and moves the heat to the other plates, and says which first`);
  check(near(cross(a), 0) && cross(b) >= TUNE.hotPlate - 1e-9, "turned, the first set is cool and the second takes condition");
  const fc = plan.chambers.find((c) => c.kind === "face" && R.hotNow(d.visit, c)) ?? plan.chambers.find((c) => c.kind === "face")!;
  const forced = !R.hotNow(d.visit, fc); if (forced) { fc.hot2 = true; fc.hot = false; }
  d.visit.faces[fc.id] = { units: [{ id: `u${fc.id}-0`, kind: "saw", grade: "E", name: "Class E saw" }], role: "units", name: "", done: 0, open: false, attempts: 0 };
  d.carried.salvage = 0; d.pending = null; d.visit.at = fc.ways[0]!; d.cells = 18; R.move(ctx, fc.id);
  const base = Math.round((TUNE.salvageBase + TUNE.salvagePerLevel * 8) * TUNE.depthPay[2]! * TUNE.companyPays);
  const said = R.facePays(ctx, d.visit.faces[fc.id]!, 8);
  win(ctx);
  check(d.carried.salvage === Math.round(base * TUNE.hotFace) && /half as much again/.test(said), `a face won on hot plate pays half as much again: ${d.carried.salvage} cr against ${base}`);
  check(plan.chambers[plan.named]!.name === "the Master's crib" && d.visit.locked.includes(plan.named), "the Master's crib is the Hot End's named cache, and is always locked");
  d.pending = null; d.visit.at = plan.named; d.tools.weld = 1;
  check(R.act(ctx, "cut") === null && d.carried.kit.some((k) => k.grade === "Pattern-shop") && d.carried.articles?.[0]?.id === "deep-L8", "cut open, it gives a Pattern-shop piece and the level's article");
  R.act(ctx, "ring");
}
{
  // The Old Workings: no plan kept, a tin in every dead end, the props once a level.
  const w = world(23, 6); const ctx = w.ctx; const s = R.slice(ctx);
  s.insets.push(10); R.startDescent(ctx, 10);
  const d = s.descent!; const plan = R.planOf(ctx, 10);
  s.chart[10] = plan.chambers.map((c) => c.id);
  check(R.sight(ctx).charted.size === d.visit.seen.length, `Old Workings: a chart from earlier descents is not kept (${R.sight(ctx).charted.size} chamber charted of ${plan.chambers.length})`);
  ctx.setMod("deep.planKept", 1, "THE DIALLER");
  check(R.sight(ctx).charted.size === plan.chambers.length, "unless the survey office is keeping a plan (deep.planKept)");
  ctx.clearMod("deep.planKept");
  let ends = 0, tins = 0;
  for (let seed = 1; seed <= 20; seed++) for (const level of [10, 11, 12]) {
    const w2 = world(seed, 6); const s2 = R.slice(w2.ctx); s2.insets.push(level); w2.state.player.charge = 81; R.startDescent(w2.ctx, level, { free: true });
    const v = s2.descent!.visit;
    for (const c of R.planOf(w2.ctx, level).chambers) if (c.kind === "passage" && c.ways.length === 1) { ends++; if ((v.tins[c.id] ?? 0) >= 3 || v.ambush.includes(c.id)) tins++; }
  }
  check(ends > 20 && tins === ends, `every dead end of the Old Workings holds a tally tin of 3 brass or more, or an ambush (${tins} of ${ends})`);
  d.visit.ambush = [];
  const f1 = plan.routeFaces[0]!; d.visit.faces[f1] = { units: [{ id: `u${f1}-0`, kind: "saw", grade: "G", name: "Class G saw" }], role: "units", name: "", done: 0, open: false, attempts: 0 };
  const c1 = stepInto(ctx, (c) => c.id === f1); const from = c1.ways[0]!;
  check(R.propsWhy(ctx) === null && R.slipPast(ctx, "props") === null && d.visit.at === f1 && d.visit.faces[f1]!.done === 2 && d.carried.salvage === 0 && R.fallShut(ctx, from, f1) && R.canMove(ctx, from) !== null,
    "the props knocked out at an ordinary face: past it unfought and unpaid, and the road behind the cab is shut");
  const f2 = plan.routeFaces[1]!; d.visit.faces[f2] = { units: [{ id: `u${f2}-0`, kind: "saw", grade: "G", name: "Class G saw" }], role: "units", name: "", done: 0, open: false, attempts: 0 };
  stepInto(ctx, (c) => c.id === f2);
  check(R.propsWhy(ctx) !== null && R.slipPast(ctx, "props") !== null, "once a level");
  R.standOff(ctx); R.act(ctx, "ring");
  const w3 = world(24, 3); const s3 = R.slice(w3.ctx); s3.insets.push(3); R.startDescent(w3.ctx, 3);
  stepInto(w3.ctx, (c) => c.id === R.planOf(w3.ctx, 3).routeFaces[1]);
  check(!s3.descent!.pending || R.propsWhy(w3.ctx) !== null, "and nowhere above the Old Workings");
}
{
  // The ladder of finds: nothing of the Pattern shop's and no article above Level 4, whatever is opened or beaten.
  const grades: Record<string, number> = {}; let arts = 0;
  for (let seed = 1; seed <= 25; seed++) for (const level of [1, 2, 3]) {
    const w = world(700 + seed, 3); const ctx = w.ctx; const s = R.slice(ctx); s.taught = true;
    R.startDescent(ctx, level, { free: true });
    const d = s.descent!; const plan = R.planOf(ctx, level); d.visit.ambush = []; d.visit.locked = [];
    for (const c of plan.chambers) {
      if (c.kind === "cache") { d.pending = null; d.visit.at = c.id; R.act(ctx, "cache"); }
      if ((c.kind === "face" || c.kind === "office") && d.visit.faces[c.id]?.done === 0) { stepInto(ctx, (x) => x.id === c.id); if (d.pending) win(ctx); d.condition = 1; }
    }
    for (const k of [...d.carried.kit, ...d.banked.kit]) grades[k.grade] = (grades[k.grade] ?? 0) + 1;
    arts += (d.carried.articles ?? []).length;
  }
  check(!grades["Pattern-shop"] && !grades.Presentation && arts === 0 && (grades["Works-modified"] ?? 0) > 0, `Levels 1 to 3, every cache opened and every face and the Deputy beaten in 75 descents: ${Object.entries(grades).map(([g, n]) => `${g} ${n}`).join(", ")}; nothing of the Pattern shop's and no article`);
  const below: Record<string, number> = {};
  for (let seed = 1; seed <= 25; seed++) for (const level of [5, 8, 11]) {
    const w = world(800 + seed, 6); const ctx = w.ctx; const s = R.slice(ctx); s.insets.push(level);
    R.startDescent(ctx, level, { free: true });
    const d = s.descent!; const plan = R.planOf(ctx, level); d.visit.locked = []; d.visit.sluice = true; d.visit.at = plan.named; R.act(ctx, "cache");
    for (const k of d.carried.kit) below[`L${level} ${k.grade}`] = (below[`L${level} ${k.grade}`] ?? 0) + 1;
    arts += (d.carried.articles ?? []).length;
  }
  check(arts === 75 && !below["L5 Stores issue"] && below["L8 Pattern-shop"] === 25 && below["L11 Pattern-shop"] === 25, `the named caches below, 25 of each: ${Object.entries(below).map(([g, n]) => `${g} ${n}`).join(", ")}; an article in every one`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 3c. Pit officials and posts: each fires its event once, and the town's count acts on it

console.log("\nPit officials and posts");
{
  const worldK = (seed: number): World => {
    const w = new World(newWorld(seed));
    w.use([deep, knockon]);
    w.state.clock.shift = 5 * SHIFTS_PER_WEEK; w.state.player.charge = w.state.player.chargeMax;
    return w;
  };
  for (const o of OFFICIALS) {
    const w = worldK(30 + o.level); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
    s.insets.push(o.level); R.startDescent(ctx, o.level, { free: true });
    const said = (() => { stepInto(ctx, (c) => c.kind === "office"); return R.facePays(ctx, R.pendingFace(ctx)!.face, o.level); })();
    const cfg = R.faceConfig(ctx)!;
    win(ctx);
    const d = s.descent!; const entry = `Beat ${o.name} on Level ${o.level}`;
    const first = (got[EV.official] ?? []).length === 1 && got[EV.official]![0].who === "you" && got[EV.official]![0].level === o.level && got[EV.official]![0].name === o.name;
    const paid = d.carried.salvage === R.deepSum(o.level, 120) && d.carried.brass === 5 + o.level && d.carried.kit.length === 1 && d.carried.kit[0]!.grade === R.deskGrade(o.level) && said.includes(R.deskGrade(o.level));
    const town = ctx.mod(MOD.gangClass, 0) === -1 && w.state.player.articles.some((a) => /key$/.test(a.name) && a.id.endsWith(`L${o.level}`));
    R.act(ctx, "ring"); w.state.player.charge = 81;
    R.startDescent(ctx, o.level, { free: true });
    const again = stepInto(ctx, (c) => c.kind === "office");
    const once = !s.descent!.pending && s.descent!.visit.at === again.id && (got[EV.official] ?? []).length === 1 && (w.state.counts[DEED.official(o.level)] ?? []).join() === "you" && w.state.register.filter((e) => e.what === entry).length === 1 && s.beaten.officials.join() === String(o.level);
    check(first && paid && town && once && cfg.canWithdraw === true && cfg.units[0]!.grade === R.classOf(ctx, o.level, 2),
      `${o.name}, Level ${o.level} (Class ${cfg.units[0]!.grade} ${cfg.units[0]!.kind}): deep.official fired once, counted once, one Register entry, ${d.carried.salvage} cr and a ${d.carried.kit[0]?.grade} piece as stated; knock-on stood the Company's gangs a class lower and gave his key; his office is empty on the next descent${first ? "" : " [event]"}${paid ? "" : " [pay]"}${town ? "" : " [town]"}${once ? "" : " [once]"}`);
    R.act(ctx, "ring");
  }
  for (const b of BOSSES) {
    const w = worldK(40 + b.level); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
    s.insets.push(b.level); R.startDescent(ctx, b.level, { free: true });
    stepInto(ctx, (c) => c.kind === "boss");
    const cfg = R.faceConfig(ctx)!; const barred = R.slipPast(ctx, "fusee") !== null && R.slipPast(ctx, "open") !== null && R.slipPast(ctx, "props") !== null;
    win(ctx);
    const d = s.descent!; const entry = `Beat ${b.name} at the bottom of ${HORIZONS[b.horizon - 1]!.name}`;
    const first = (got[EV.boss] ?? []).length === 1 && got[EV.boss]![0].who === "you" && got[EV.boss]![0].horizon === b.horizon && got[EV.boss]![0].name === b.name;
    const piece = KIT.find((k) => k.boss === b.horizon)!;
    const paid = d.carried.salvage === R.deepSum(b.level, 200) && d.carried.brass === 10 + b.level && d.carried.kit.some((k) => k.registered && k.name === piece.name) && R.houseOpen(ctx, b.horizon);
    const town = ctx.mod(`deep.quiet.H${b.horizon}`, 0) === 1 && w.state.notices.some((n) => n.text.includes(b.name));
    const lever = R.move(ctx, R.planOf(ctx, b.level).chambers.find((c) => c.kind === "main")!.id).ok && R.act(ctx, "main") === null && (got[EV.mainThrown] ?? []).length === 1;
    R.act(ctx, "ring"); w.state.player.charge = 81;
    R.startDescent(ctx, b.level, { free: true });
    stepInto(ctx, (c) => c.kind === "boss");
    const sal0 = s.descent!.carried.salvage;
    const walk = s.descent!.pending ? R.pendingFace(ctx)!.face.open : true;
    if (s.descent!.pending) win(ctx);
    const once = walk && (got[EV.boss] ?? []).length === 1 && (w.state.counts[DEED.boss(b.horizon)] ?? []).join() === "you" && w.state.register.filter((e) => e.what === entry).length === 1 && s.beaten.bosses.join() === String(b.horizon)
      && s.descent!.carried.salvage - sal0 <= R.deepSum(b.level, 60) && !s.descent!.carried.kit.some((k) => k.registered);
    check(barred && first && paid && town && lever && once && cfg.units[0]!.grade === R.classOf(ctx, b.level, 3),
      `${b.name}, Level ${b.level} (Class ${cfg.units[0]!.grade} ${cfg.units[0]!.kind}): no way past unfought; deep.boss fired once, counted once, one Register entry, ${R.deepSum(b.level, 200)} cr and the ${piece.name}; knock-on quieted the horizon; the lever was thrown by hand; beaten again he pays no second piece and fires nothing${barred ? "" : " [barred]"}${first ? "" : " [event]"}${paid ? "" : " [pay]"}${town ? "" : " [town]"}${lever ? "" : " [lever]"}${once ? "" : " [once]"}`);
    R.act(ctx, "ring");
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// 3d. Old hands below the Old Stores

console.log("\nOld hands below");
{
  const open = (week: number) => R.openHatches(world(50, week).ctx).map((x) => x.id);
  check(open(2).join() === "signwriter,lampman" && open(3).length === 2 && open(5).length === 3 && open(6).length === 4, `hatches open: week 2 ${open(2).join(", ")}; week 3 ${open(3).join(", ")}; week 5 ${open(5).join(", ")}; week 6 ${open(6).join(", ")}`);
  const seen = new Set<string>(); for (let wk = 3; wk <= 8; wk++) for (const id of open(wk)) seen.add(id);
  check(OLD_HANDS.every((x) => seen.has(x.id)) && [2, 3, 4].every((n) => open(8).some((id) => horizonOf(OLD_HANDS.find((x) => x.id === id)!.level).n === n)), "every old hand's hatch has its week, and from Week 6 each horizon has one open");
}
{
  // THE GAUGEMAN, Level 6: the low gauge stands in a low gallery.
  const w = world(51, 5); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  while (R.tideLow(ctx, 6)) w.state.clock.shift++;
  check(R.hatchOpen(ctx, "gaugeman"), "Week 5: THE GAUGEMAN's hatch is open on Level 6");
  s.insets.push(6); R.startDescent(ctx, 6);
  const d = s.descent!; const plan = R.planOf(ctx, 6); d.visit.ambush = [];
  const store = plan.chambers.find((c) => c.kind === "store")!, hatch = plan.chambers.find((c) => c.kind === "hatch")!;
  d.visit.at = store.ways[0]!;
  const shut = R.canMove(ctx, store.id) !== null;
  d.visit.at = hatch.id;
  const notYet = !!R.actions(ctx).find((a) => a.id === "job")?.off;
  d.visit.at = plan.inset; R.act(ctx, "sluice"); d.visit.at = store.ways[0]!;
  const mv = R.move(ctx, store.id);
  check(shut && notYet && mv.ok && R.act(ctx, "read") === null && d.job.gaugeman === 1, "the low gauge cannot be reached with the tide in; with the sluice worked it is read");
  d.visit.at = hatch.id;
  const lowBefore = [0, 1, 2].filter((i) => (w.state.clock.shift + i + 6) % 3 <= R.tideNotches(ctx)).length;
  check(R.act(ctx, "job") === null && got[EV.oldHand]?.[0]?.id === "gaugeman" && d.banked.brass === 6 && ctx.mod("deep.tideNotch", 0) === 1 && [0, 1, 2].filter((i) => (w.state.clock.shift + i + 6) % 3 <= R.tideNotches(ctx)).length === lowBefore + 1 && R.inForce(ctx, 5).some((x) => /tide table is corrected/.test(x.text)),
    `closing his job: deep.oldHand, 6 brass, and low water ${lowBefore + 1} shifts in three for a week, in force on the head line`);
  R.act(ctx, "ring");
}
{
  // THE URN, Level 8, and THE DIALLER, Level 10.
  const w = world(52, 6); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  check(R.hatchOpen(ctx, "urn") && R.hatchOpen(ctx, "dialler"), "Week 6: THE URN's hatch is open on Level 8 and THE DIALLER's on Level 10");
  for (const [id, level, modKey] of [["urn", 8, "deep.checkOff"], ["dialler", 10, "deep.planKept"]] as const) {
    s.insets.push(level); w.state.player.charge = 81; R.startDescent(ctx, level, { free: true });
    const d = s.descent!; const plan = R.planOf(ctx, level); const hand = OLD_HANDS.find((x) => x.id === id)!;
    const store = plan.chambers.find((c) => c.kind === "store")!, hatch = plan.chambers.find((c) => c.kind === "hatch")!;
    d.visit.at = store.id;
    const loaded = R.act(ctx, "load") === null; d.visit.at = hatch.id;
    check(store.name === hand.store && hatch.name === hand.cabin && loaded && R.act(ctx, "job") === null && got[EV.oldHand]!.some((p) => p.id === id) && d.banked.brass === hand.brass && ctx.mod(modKey, 0) >= 1 && R.jobDoneThisWeek(ctx, id),
      `${hand.name}: ${hand.load} from ${hand.store} to ${hand.cabin}, ${hand.brass} brass, ${modKey} set for a week`);
    R.act(ctx, "ring");
  }
  check(R.planKept(ctx) && R.descentCost(ctx, 1) === TUNE.check - 3, "the survey office keeps a plan of the Old Workings, and the canteen takes 3 off the winder's check");
}
{
  // TALLY CLERK, Level 4 (week 3), and the CHECKWEIGHER, Level 5 (week 4).
  const w = world(53, 3); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  s.insets.push(4); R.startDescent(ctx, 4);
  const d = s.descent!; const plan = R.planOf(ctx, 4);
  d.visit.at = plan.chambers.find((c) => c.kind === "hatch")!.id; d.facesWon = 2;
  const short = R.actions(ctx).find((a) => a.id === "job")?.off ?? "";
  d.facesWon = 3;
  check(R.hatchOpen(ctx, "tallyclerk") && /2 of 3/.test(short) && R.act(ctx, "job") === null && got[EV.oldHand]?.[0]?.id === "tallyclerk" && d.banked.brass === 5 && s.stats.bestTally === 3 && w.state.register.some((e) => e.what === "Most faces tallied in one descent"),
    "TALLY CLERK: refused at two faces, closed at three: deep.oldHand, 5 brass, the tally entered in the Register");
  R.act(ctx, "ring");
  w.state.clock.shift = 3 * SHIFTS_PER_WEEK + 1; w.state.player.charge = 81;
  s.insets.push(5); R.startDescent(ctx, 5);
  const d5 = s.descent!; const plan5 = R.planOf(ctx, 5); const want = R.weighbridgeWeight(ctx);
  d5.visit.at = plan5.chambers.find((c) => c.kind === "hatch")!.id; d5.carried.goods = { coolant: want + 2 };
  const heavy = !!R.actions(ctx).find((a) => a.id === "job")?.off;
  R.act(ctx, "setdown"); R.act(ctx, "setdown");
  const sal0 = R.facePays(ctx, { units: [{ id: "x", kind: "saw", grade: "C", name: "Class C saw" }], role: "units", name: "", done: 0, open: false, attempts: 0 }, 5);
  check(R.hatchOpen(ctx, "checkweigher") && heavy && R.act(ctx, "job") === null && got[EV.oldHand]!.some((p) => p.id === "checkweigher") && ctx.mod("deep.salvage", 1) === 1.1 && d5.banked.brass === 5,
    `CHECKWEIGHER: refused at ${want + 2} crates, two set down to the posted ${want}, closed: 5 brass and deep.salvage at 1.1 for a week (${sal0.split(",")[0]} before)`);
  R.act(ctx, "ring");
}

// ---------------------------------------------------------------------------------------------------------------------
// 3e. What the ticket office (works/systems/progress) sets, read here with no import of it

console.log("\nTickets");
{
  const w = world(60, 5); const ctx = w.ctx; const s = R.slice(ctx);
  // The Fitter's second ticket: a bench mends twice on a visit.
  const benchMends = (on: boolean): number => {
    if (on) w.state.flags["ticket.fitter.2"] = true; else delete w.state.flags["ticket.fitter.2"];
    w.state.player.charge = 81; R.startDescent(ctx, 1, { free: true });
    const d = s.descent!; const plan = R.planOf(ctx, 1);
    d.visit.at = plan.chambers.find((c) => c.kind === "refuge")!.id;
    let n = 0;
    for (let i = 0; i < 4; i++) { d.condition = 0.2; if (R.act(ctx, "mend") === null) n++; }
    R.act(ctx, "ring");
    return n;
  };
  const plain = benchMends(false), fitter = benchMends(true);
  check(plain === 1 && fitter === 2, `ticket.fitter.2: a refuge bench mends ${plain} time${plain === 1 ? "" : "s"} on a visit, ${fitter} for the holder`);
  delete w.state.flags["ticket.fitter.2"];
  // The Signalman's second ticket: the cage stops at the head of every open horizon.
  for (const l of [4, 7, 10]) ctx.setMod(`deep.express.L${l}`, 1, "the Signalman's ticket");
  check(R.cageStops(ctx).includes(4) && R.cageStops(ctx).includes(7) && !R.cageStops(ctx).includes(10) && R.descentCost(ctx, 7) === TUNE.check + 6,
    `deep.express.L4/L7/L10 in week 5: stops at Levels 4 and 7, not 10 until the Old Workings open, and the ride costs what it costs anyone (${R.descentCost(ctx, 7)} to Level 7)`);
  // Kit issued by the lamp room on a ticket carries only its data, no key of ours.
  const issue = (data: Record<string, number>, place: "tool" | "line" | "pocket"): string => {
    const id = `ticket-${Object.keys(data)[0]}`;
    w.state.player.kit.push({ id, name: id, place, grade: "Pattern-shop", registered: true, rule: "", data });
    const why = R.fit(ctx, id);
    if (why) throw new Error(why);
    return id;
  };
  // The starting kit (lamp, whistle, weld gun, fusee) was issued on the first descent above: two tools, a line, no pockets.
  const patcherId = issue({ patcher: 1 }, "tool"); issue({ withdraw: 1 }, "line"); issue({ keepBrass: 1 }, "pocket"); const canaryId = issue({ canary: 1 }, "pocket");
  w.state.player.charge = 81; R.startDescent(ctx, 2, { free: true });
  const d = s.descent!; const flags = d.issue.flags;
  d.condition = 0.5;
  const patched = R.act(ctx, "patcher") === null && Math.abs(d.condition - (0.5 + TUNE.patcherMend)) < 1e-9;
  const fc = R.planOf(ctx, 2).routeFaces[0]!; d.visit.faces[fc] = { units: [{ id: "u", kind: "saw", grade: "A", name: "Class A saw" }], role: "units", name: "", done: 0, open: false, attempts: 0 };
  stepInto(ctx, (c) => c.id === fc);
  const bell = R.faceConfig(ctx)!.canWithdraw === true;
  d.carried.brass = 4; lose(ctx);
  check(!!flags.patcher && !!flags.withdraw && !!flags.keepBrass && !!flags.canary && patched && bell && s.last!.up.brass >= 4 && d.visit.worst >= 0,
    "kit data from a ticket is honoured: patcher mends on the plan, withdraw opens any face, keepBrass brings the brass up from a wreck, canary marks the worst face");
  R.unfit(ctx, patcherId); R.unfit(ctx, canaryId);
  issue({ cable: 1 }, "line"); issue({ shot: 1 }, "tool"); issue({ plates: 1 }, "pocket");
  w.state.player.charge = 81; R.startDescent(ctx, 2, { free: true });
  const d2 = s.descent!;
  const f1 = R.planOf(ctx, 2).routeFaces[0]!, f2 = R.planOf(ctx, 2).routeFaces[1]!;
  d2.visit.faces[f1] = { units: [{ id: "u1", kind: "saw", grade: "A", name: "Class A saw" }], role: "units", name: "", done: 0, open: false, attempts: 0 };
  d2.visit.faces[f2] = { units: [{ id: "u2", kind: "saw", grade: "A", name: "Class A saw" }], role: "units", name: "", done: 0, open: false, attempts: 0 };
  stepInto(ctx, (c) => c.id === f1);
  const shot = R.slipPast(ctx, "shot") === null && d2.visit.faces[f1]!.done === 1;
  stepInto(ctx, (c) => c.id === f2); lose(ctx);
  check(!!d2.issue.flags.plates && shot && s.descent === null && s.last!.how === "cable",
    "and cable hauls a beaten machine home short of wrecked, shot brings the roof down on a face, plates is issued for the plan to read");
}

// ---------------------------------------------------------------------------------------------------------------------
// 3b. The Offices' forms that act below, and kit that goes back to the stores

console.log("\nForms from the Offices, and the locker");
{
  const w = world(71, 2); const ctx = w.ctx; const s = R.slice(ctx); const crew = w.state.player.crewId;
  const districts = [...new Set(w.state.lines.map((l) => l.district))];
  const charted = (l: number) => (s.chart[l] ?? []).length;
  const c1 = charted(1);
  ctx.emit(EV.memo, { who: "you", kind: "survey", target: districts[0], label: `District ${districts[0]}`, crewId: crew });
  check(charted(1) === c1 + 3 && w.state.notices.some((n) => /Survey of District/.test(n.text) && /on Level 1/.test(n.text)), `a survey of the first district charts three halls of the Old Stores on your crew's chart (${c1} to ${charted(1)} on Level 1)`);
  const c2 = charted(1);
  ctx.emit(EV.memo, { who: "r3", kind: "survey", target: districts[0], crewId: "crew-other" });
  check(charted(1) === c2, "another crew's survey charts nothing on yours");
  ctx.emit(EV.memo, { who: "you", kind: "survey", target: districts[3], crewId: crew });
  check(charted(10) === 3 && (s.survey?.["10"]?.ids.length ?? 0) === 3 && s.survey!["10"]!.week === ctx.week(), "the fourth district's survey charts the Old Workings, and the chart is kept there for the week");
  // The works order: the sealed door at the bottom of the Old Stores stands open for six shifts.
  check(!R.houseOpen(ctx, 1), "before the order, the Storekeeper holds the door to the conveyor house");
  ctx.emit(EV.memo, { who: "you", kind: "worksOrder", target: "level3", label: "The sealed door on Level 3", crewId: crew });
  w.state.player.charge = 81; s.insets.push(1, 2); R.startDescent(ctx, 3, { free: true });
  const boss = Object.values(s.descent!.visit.faces).find((f) => f.role === "boss")!;
  const bossAt = Number(Object.keys(s.descent!.visit.faces).find((k) => s.descent!.visit.faces[k] === boss));
  stepInto(ctx, (c) => c.id === bossAt);
  const through = R.slipPast(ctx, "open") === null && boss.done === 2;
  check(R.houseOpen(ctx, 1) && through && R.inForce(ctx, 3).some((x) => /works order holds the sealed door on Level 3/.test(x.text)), "a works order opens the sealed door on Level 3: the Storekeeper lets the cab through to the conveyor house, and the head line says so");
  R.act(ctx, "ring");
  for (let i = 0; i < R.DOOR_SHIFTS; i++) w.soundWhistle();
  check(!R.houseOpen(ctx, 1) && !R.doorOpen(ctx, 3), `six shifts on, the door is sealed again`);

  // Stores issue breaks for brass only when it was found below.
  const p = w.state.player; p.kit = []; s.fitted = [];
  const piece = (id: string, grade: "Stores issue" | "Works-modified", data?: Record<string, string | number>) => { p.kit.push({ id, name: id, place: "tool", grade, rule: "", ...(data ? { data } : {}) }); return id; };
  const brassFor = (id: string) => { const b = p.brass; const why = R.breakForBrass(ctx, id); return why ? -1 : p.brass - b; };
  const hatch = brassFor(piece("stores-3-0", "Stores issue"));
  const issued = brassFor(piece("fusee-9", "Stores issue", { fusee: 2, key: "fusee" }));
  const found = brassFor(piece("fusee-10", "Stores issue", { fusee: 2, key: "fusee", found: "below" }));
  const better = brassFor(piece("bell-1", "Works-modified", { key: "bell" }));
  check(hatch === 0 && issued === 0 && found === 1 && better === 3 && p.kit.length === 0,
    `Stores issue bought at the town's hatch or issued goes back to the stores for nothing (${hatch}, ${issued} brass); found below it breaks for ${found}; Works-modified for ${better}`);
  // What a cache gives up is marked as found.
  const w2 = world(72, 1); R.startDescent(w2.ctx, 1, { free: true });
  const d2 = R.slice(w2.ctx).descent!; let marked = 0, kits = 0;
  for (let i = 0; i < 40; i++) {
    const cache = R.planOf(w2.ctx, 1).chambers.find((c) => c.kind === "cache")!;
    d2.visit.at = cache.id; delete R.slice(w2.ctx).cachesTaken[R.cacheKey(1, cache.id)]; d2.visit.seen = d2.visit.seen.filter((x) => x !== cache.id);
    w2.state.clock.shift += SHIFTS_PER_WEEK;
    if (R.act(w2.ctx, "cache") === null) for (const k of d2.carried.kit) { kits++; if (k.registered || k.data?.found === "below") marked++; }
    d2.carried.kit = [];
    if (w2.state.clock.shift > SHIFTS_PER_WEEK * 7) w2.state.clock.shift = 0;
  }
  check(kits > 0 && marked === kits, `kit from a cache is marked as found below (${marked} of ${kits})`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 4. The town below, a whole era

console.log("\nThe town below, one era of whistles");
{
  const w = world(1961, 1, undefined, true); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  let lines = 0, noPay = 0;
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    w.soundWhistle();
    for (const l of R.docket(ctx)) { lines++; if (!l.pay) noPay++; }
    if (i % 40 === 0 && JSON.stringify(JSON.parse(JSON.stringify(w.state))) !== JSON.stringify(w.state)) { failures++; console.log("  FAIL  state does not survive JSON"); }
  }
  const thrown = (l: number) => (w.state.counts[DEED.inset(l)] ?? []).length;
  console.log(`  residents with a thrown inset, Levels 1 to 12: ${Array.from({ length: 12 }, (_, i) => thrown(i + 1)).join(" ")}`);
  console.log(`  officials beaten ${(got[EV.official] ?? []).length}, bosses ${(got[EV.boss] ?? []).length}, strays woken ${(got[EV.strayWoken] ?? []).length}, cleared ${(got[EV.strayCleared] ?? []).length}, old hands' jobs ${(got[EV.oldHand] ?? []).length}; notices ${w.state.notices.length}, Register ${w.state.register.length}, slice ${Math.round(JSON.stringify(s).length / 1024)} KB`);
  // Understudies go below only at the whistles they look in, so the town below moves at the pace of its people: about
  // half the understudies reach Level 1's inset in an era, a few Level 3, and the deepest about the Wet Levels.
  const deepest = Math.max(0, ...Array.from({ length: 12 }, (_, i) => (thrown(i + 1) ? i + 1 : 0)));
  check(thrown(1) >= (w.state.residents.length - 1) / 3 && thrown(3) >= 3 && deepest >= 5, `the town's progress below moves without the player: ${thrown(1)} of ${w.state.residents.length - 1} understudies on Level 1, ${thrown(3)} on Level 3, the deepest inset Level ${deepest}`);
  check((got[EV.official] ?? []).length >= 2 && (got[EV.strayWoken] ?? []).length >= 2 && (got[EV.oldHand] ?? []).length >= 3, "residents beat officials, wake strays and close old hands' jobs");
  check(w.state.register.filter((e) => e.what.startsWith("First to throw the inset")).length >= 9 && w.state.register.every((e) => e.record || (e.rank ?? 9) <= 3), "the Register keeps the first three at each inset");
  check(lines > 150 && noPay === 0, `every docket line states what it pays (${lines} lines read)`);
  check(JSON.stringify(s).length < 60_000, "the slice stays small");
  w.soundWhistle(); w.soundWhistle();
  check(w.state.clock.era === 2 && s.era === 2 && Object.keys(s.res).length <= w.state.residents.length && s.insets.length === 0, "the Audit resets insets, charts and the town's progress below");
}

// ---------------------------------------------------------------------------------------------------------------------
// 4b. A name is a person: nothing named below unless its resident looked in at that whistle

console.log("\nA name is a person (neighbours.md): understudies below only when present");
for (const people of [24, 12, 6, 3]) {
  const w = world(1961, 1, people, true); const ctx = w.ctx; const s = R.slice(ctx);
  const named: Record<string, number> = {}; let absent = 0, deeds = 0, listed = 0, unlisted = 0, noBox = 0, empty = 0;
  const ids = new Set(w.state.residents.map((r) => r.id));
  for (const ev of [EV.inset, EV.official, EV.boss, EV.strayWoken, EV.strayCleared, EV.oldHand, EV.mainThrown]) ctx.on(ev, (p) => {
    deeds++; named[ev] = (named[ev] ?? 0) + 1;
    if (!ids.has(p?.who)) empty++;
    else if (p.who !== "you" && !ctx.present(p.who)) absent++;
  });
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    w.soundWhistle();
    for (const b of s.belowNow) {
      listed++;
      if (b.who === "you" || !ctx.present(b.who)) unlisted++;
      if (ctx.posting(b.who, ctx.boxes()[0]!)?.kind !== "below") noBox++;
    }
  }
  const thrown = (l: number) => (w.state.counts[DEED.inset(l)] ?? []).length;
  console.log(`  ${String(people).padStart(2)} people: insets ${Array.from({ length: 12 }, (_, i) => thrown(i + 1)).join(" ")}; officials ${named[EV.official] ?? 0}, bosses ${named[EV.boss] ?? 0}, strays woken ${named[EV.strayWoken] ?? 0}, cleared ${named[EV.strayCleared] ?? 0}, old hands' jobs ${named[EV.oldHand] ?? 0}, levers ${named[EV.mainThrown] ?? 0}; on the cage list ${(listed / (SHIFTS_PER_ERA - 1)).toFixed(2)} a whistle`);
  check(absent === 0 && empty === 0, `${people} people: every one of ${deeds} named deeds below was done by a resident present at that whistle (${absent} absent, ${empty} by no resident)`);
  check(unlisted === 0 && noBox === 0, `${people} people: the cage list holds only understudies who looked in (${listed} entries), and each visit took its next box on the day sheet`);
}
// A place in the cage (keeper three, R2). The verdict: "Answered, and a peg was hung for me. ox did not come. I paid the
// full 40 cr check and nothing told me he had not come." goals sends the slip's ref as "cage:<whistle>", which the Deep
// read as no whistle, so an answered slip never booked anything. Each case below emits the ref as goals does.
console.log("\nA place in the cage, answered (R2)");
{
  /** A world of six in week 2, and the person's crew-mate, with the next whistles it looks in at and stays away at. */
  const setup = () => {
    const w = world(1961, 2, 6); const ctx = w.ctx; const s = R.slice(ctx);
    w.state.player.credits = 500;
    const mate = w.state.residents.find((r) => !r.isPlayer && r.crewId === w.state.player.crewId)!;
    w.state.purses[mate.id] = 500;
    const comes: number[] = [], stays: number[] = [];
    for (let k = 2; k <= 18; k++) (looksIn(w.state, mate, w.state.clock.era, w.state.clock.shift + k) ? comes : stays).push(R.absWhistle(ctx, w.state.clock.shift + k));
    const done: any[] = []; ctx.on(EV.slipDone, (p) => done.push(p));
    return { w, ctx, s, mate, comes, stays, done };
  };
  const goTo = (w: World, at: number) => { while (R.absWhistle(w.ctx) < at) w.soundWhistle(); w.state.player.charge = w.state.player.chargeMax; };

  // 1. The person asked, the mate answered and came: a second lamp in the cage, half the check each, and a sentence each side.
  {
    const { w, ctx, s, mate, comes, done } = setup();
    const at = comes[0] ?? -1;
    ctx.emit(EV.answer, { id: "ask-1", who: mate.id, kind: "cage", ref: `cage:${at}`, from: "you" });
    const docketed = R.docket(ctx).some((l) => l.text.startsWith(`A place in the cage with ${mate.name}`) && !!l.pay);
    ctx.emit(EV.answer, { id: "ask-2", who: mate.id, kind: "cage", ref: `cage:${R.absWhistle(ctx) + 40}`, from: "you" });
    const booked = (s.cage ?? []).length;
    goTo(w, at);
    const line = s.belowNow.find((b) => b.who === mate.id);
    const mateBefore = ctx.purse(mate.id), credits = w.state.player.credits;
    const cr = R.checkCredits(ctx, 1); R.startDescent(ctx, 1);
    const sd = done.find((p) => p.id === "ask-1");
    check(at > 0 && docketed && booked === 1 && !!line && cr === TUNE.checkCr / 2 && w.state.player.credits === credits - cr && ctx.purse(mate.id) === mateBefore + TUNE.checkCr / 2,
      `answered and came: on the docket, a booking too far ahead is left, ${mate.name} came at ${ctx.when(at - R.absWhistle(ctx, 0))}, your check is ${cr} cr and ${mate.name} has ${TUNE.checkCr / 2} cr of a full check back`);
    check(!!s.descent?.mate && s.descent.mate.id === mate.id && !!s.descent.log.some((x) => x.includes(`${mate.name} rides the cage with you`) && x.includes("second lamp")) && /rode with you, as booked/.test(line?.note ?? ""),
      `below it shows: a second lamp in the cage on the slate, and the cage list reads "${line?.note}"`);
    check(!!sd && sd.kind === "cage" && sd.from === "you" && sd.to === mate.id && sd.asker === `${mate.name} rode down with you at ${ctx.when(at - R.absWhistle(ctx, 0)).replace(/^Era \d+, Week \d+, /, "")}: the check was halved, ${TUNE.checkCr / 2} cr each.` && /^You rode down with /.test(sd.answerer),
      `EV.slipDone, asker: "${sd?.asker}" answerer: "${sd?.answerer}"`);
    R.act(ctx, "ring");
    check(R.checkCredits(ctx, 1) === TUNE.checkCr && done.filter((p) => p.id === "ask-1").length === 1 && !!s.last?.notes.some((n) => n.startsWith(`${mate.name} rode down with you`)), "the shared check is had once, slipDone said once, and the return slip names the mate");
  }
  // 2. Answered, and the mate did not come (not looking in at that whistle): the pit top says so before the press, the
  //    person pays the full check, and the report says plainly that they rode alone.
  {
    const { w, ctx, s, mate, stays, done } = setup();
    const at = stays[0] ?? -1;
    ctx.emit(EV.answer, { id: "ask-3", who: mate.id, kind: "cage", ref: `cage:${at}`, from: "you" });
    goTo(w, at);
    const today = R.cageToday(ctx); const credits = w.state.player.credits; const mateBefore = ctx.purse(mate.id);
    const cr = R.checkCredits(ctx, 1); R.startDescent(ctx, 1);
    const sd = done.find((p) => p.id === "ask-3");
    check(at > 0 && !!today && !today.came && !R.sharedRide(ctx) && cr === TUNE.checkCr && w.state.player.credits === credits - TUNE.checkCr && ctx.purse(mate.id) === mateBefore,
      `answered and not come: the pit top knows before the press, the check is the full ${cr} cr, and nothing moves in ${mate.name}'s purse`);
    check(!!sd && sd.asker.startsWith(`${mate.name} did not come to the cage at `) && /You rode alone/.test(sd.asker) && sd.answerer.startsWith("You did not come to the cage") && !s.descent?.mate && !!s.descent?.log.some((x) => x.includes("did not come")),
      `stood up, said plainly: "${sd?.asker}"`);
    R.act(ctx, "ring");
  }
  // 3. The mate asked the person, came, and the person never went down: the next whistle says so to both.
  {
    const { w, ctx, s, mate, comes, done } = setup();
    const at = comes[0] ?? -1;
    ctx.emit(EV.answer, { id: "ask-4", who: "you", kind: "cage", ref: `cage:${at}`, from: mate.id });
    goTo(w, at);
    const paidAt = s.belowNow.find((b) => b.who === mate.id)?.paid;
    const before = done.length;
    w.soundWhistle();
    const sd = done.find((p) => p.id === "ask-4");
    check(before === 0 && paidAt === TUNE.checkCr && ctx.purse(mate.id) >= 0 && !!sd && sd.from === mate.id && sd.to === "you" && sd.answerer.startsWith("You did not come to the cage") && sd.asker.startsWith(`${w.state.player.name} did not come to the cage`) && /You rode alone and paid the full check, 40 cr/.test(sd.asker),
      `the person stayed away: the next whistle's report says "${sd?.answerer}", and ${mate.name}, who rode alone, paid the full ${paidAt} cr`);
  }
  // 4. Two understudies: both came, each has half back; the slip says so either side.
  {
    const w = world(1961, 2, 24); const ctx = w.ctx; const s = R.slice(ctx);
    const done: any[] = []; ctx.on(EV.slipDone, (p) => done.push(p));
    const others = w.state.residents.filter((r) => !r.isPlayer);
    for (const r of others) w.state.purses[r.id] = 500;
    let pair: [string, string, number] | null = null;
    for (let k = 2; k <= 6 && !pair; k++) {
      const sh = w.state.clock.shift + k;
      const here = others.filter((r) => looksIn(w.state, r, w.state.clock.era, sh));
      if (here.length >= 2) pair = [here[0]!.id, here[1]!.id, R.absWhistle(ctx, sh)];
    }
    const [a, b, at] = pair!;
    ctx.emit(EV.answer, { id: "ask-5", who: b, kind: "cage", ref: `cage:${at}`, from: a });
    const pa = ctx.purse(a), pb = ctx.purse(b);
    goTo(w, at);
    const ra = s.belowNow.find((x) => x.who === a), rb = s.belowNow.find((x) => x.who === b);
    const sd = done.find((p) => p.id === "ask-5");
    const half = TUNE.checkCr / 2;
    // Each purse moved by the salvage it brought up less half a check.
    check(!!ra && !!rb && ra.paid === TUNE.checkCr && !!sd && /the check was halved, 20 cr each/.test(sd.asker) && /^You rode down with /.test(sd.answerer) && /rode with .*, as booked/.test(ra.note),
      `two understudies booked and both came: "${sd?.asker}" (purses ${pa} to ${ctx.purse(a)}, ${pb} to ${ctx.purse(b)}, ${half} cr each back)`);
  }
  // 5. The real join: the person sends the printed slip through goals and the mate presses TAKE THE PLACE.
  {
    const { w, ctx, s, mate } = setup();
    const made = askText(ctx, "cage", { at: R.absWhistle(ctx) + 3 });
    const sl = sendAsk(ctx, { from: "you", to: mate.id, kind: "cage", text: made.text, ref: made.ref });
    const why = typeof sl === "string" ? sl : answerSlip(ctx, sl.id, mate.id);
    const bk = (s.cage ?? [])[0];
    check(why === null && !!bk && bk.at === R.absWhistle(ctx) + 3 && bk.riders[0] === "you" && bk.riders[1] === mate.id, `a slip sent and answered through goals books the place (${made.ref}): ${bk ? `riders ${bk.riders.join(", ")} at ${bk.at}` : `nothing booked (${why})`}`);
    void w;
  }
  // 6. Going below with a neighbour. A booked rider waits at the cage, rides down with the person and stays the whole
  //    descent; its machine is in every face's config; a face won pays the person exactly as alone and the neighbour its
  //    own salvage into its purse; the person's machine out and the neighbour's finishing the face is a face won.
  {
    /** The same town twice, one with the crew-mate booked and come, one alone, both at the threshold of the first face. */
    const toFace = (booked: boolean) => {
      const S = setup(); const at = S.comes[0] ?? -1;
      if (booked) S.ctx.emit(EV.answer, { id: "ask-m", who: S.mate.id, kind: "cage", ref: `cage:${at}`, from: "you" });
      goTo(S.w, at - 1);
      const prog = () => { const r = S.s.res[S.mate.id]; return r ? (r.insets ?? []).length + (r.officials ?? []).length + (r.bosses ?? []).length + Object.keys(r.threw ?? {}).length : 0; };
      const res0 = prog(), notices0 = S.w.state.notices.filter((n) => n.cause === S.mate.name).length;
      goTo(S.w, at);
      const row = S.s.belowNow.find((b) => b.who === S.mate.id);
      // Nothing of its own descent settled: no progress below, no notice in its name.
      const still = prog() === res0 && S.w.state.notices.filter((n) => n.cause === S.mate.name).length === notices0;
      const waiting = { row: row?.note ?? "", wait: !!(S.s.cage ?? []).find((b) => b.id === "ask-m")?.wait, purse: S.ctx.purse(S.mate.id), still };
      R.startDescent(S.ctx, 1);
      const plan = R.planOf(S.ctx, 1); const d = S.s.descent!;
      for (const c of plan.chambers.filter((x) => x.route !== undefined).sort((a, b) => a.route! - b.route!).slice(1)) {
        const r = R.move(S.ctx, c.id);
        if (!r.ok || r.what !== "moved") break;
      }
      return { ...S, d, waiting, at };
    };
    const A = toFace(true), B = toFace(false);
    const cfgA = R.faceConfig(A.ctx), cfgB = R.faceConfig(B.ctx);
    check(/waiting for you/.test(A.waiting.row) && A.waiting.wait && A.waiting.still,
      `a booked rider waits at the cage: the cage list reads "${A.waiting.row}", its errand is kept, and nothing of its own descent is settled before the person presses`);
    check(!!A.d.mate && A.d.mate.machine.name.length > 0 && A.d.mate.level === 1 && !(A.s.cage ?? []).some((b) => b.wait) && /fights beside it at every face/.test(A.d.log.join(" ")),
      `the person rides and the neighbour rides with them: ${A.d.mate?.name} with ${A.d.mate?.machine.name}, "with you" on Level ${A.d.mate?.level}`);
    check(!!cfgA && cfgA.mates?.length === 1 && cfgA.mates[0]!.owner === A.mate.id && cfgA.mateKeepers?.[0] === A.mate.name && !!cfgB && !cfgB.mates,
      `the neighbour's machine is in the face's config (${cfgA?.mates?.[0]?.name}, kept by ${cfgA?.mateKeepers?.[0]}), and not in the face fought alone`);
    // The face replays exactly from its record with the neighbour on the floor.
    if (cfgA) {
      const live = new Face(setupOf(cfgA, "B")); const codes: string[] = []; let last = null;
      while (!live.outcome) { const o = ruleOfThumb.pick(live, last); last = live.runBeat(o); codes.push(orderCode(o)); }
      check(replay(cfgA, "B", codes).hash() === live.hash() && live.ids.length === cfgA.units.length + 2, `a face with a neighbour replays exactly from its record (${codes.length} orders)`);
    }
    // The same face won the same way, with the neighbour and without: the person's pay is unchanged, the neighbour is paid.
    if (cfgA && cfgB) {
      const won = (cfg: FaceConfig, extra: Partial<FaceOutcome>): FaceOutcome => ({ won: true, how: "knockout", beats: 6, toolsLeft: { ...cfg.tools }, condition: 0.6, beaten: cfg.units.map((u) => u.id), pitted: [], ...extra });
      const purse0 = A.ctx.purse(A.mate.id), sal0 = A.d.carried.salvage, br0 = A.d.carried.brass;
      R.resolveFace(A.ctx, won(cfgA, { mateCondition: [0.5] }));
      R.resolveFace(B.ctx, won(cfgB, {}));
      const paid = A.ctx.purse(A.mate.id) - purse0;
      check(A.d.carried.salvage - sal0 === B.d.carried.salvage && A.d.carried.brass - br0 === B.d.carried.brass && paid > 0 && A.d.mate!.took === paid && A.d.mate!.faces === 1 && A.d.mate!.condition < 1,
        `a face won with a neighbour pays the person exactly as alone (salvage ${B.d.carried.salvage} cr, brass ${B.d.carried.brass}) and the neighbour ${paid} cr into its own purse, with wear (${R.pct(A.d.mate!.condition)})`);
      // The person's machine out, the neighbour's finishing the next face: won, not wrecked, and the slate says whose machine finished it.
      const plan = R.planOf(A.ctx, 1);
      let cfg2: FaceConfig | null = null;
      for (const c of plan.chambers.filter((x) => x.route !== undefined).sort((a, b) => a.route! - b.route!)) {
        if (A.d.visit.seen.includes(c.id)) continue;
        const r = R.move(A.ctx, c.id);
        if (!r.ok) break;
        if (r.what !== "moved") { cfg2 = R.faceConfig(A.ctx); break; }
      }
      if (cfg2) {
        R.resolveFace(A.ctx, won(cfg2, { condition: 0, finishedBy: cfg2.mates?.[0]?.name, mateCondition: [0.4] }));
        check(!!A.s.descent && A.s.descent.facesWon === 2 && A.d.log.some((l) => l.includes(`finished the face`)) && A.d.mate!.faces === 2,
          `the person's machine out and the neighbour's winning: the face is won and the slate says "${A.d.log.find((l) => l.includes("finished the face"))}"`);
      } else check(false, "no second face on the road to try the neighbour finishing it");
      R.act(A.ctx, "ring");
      const slipNote = A.s.last?.notes.find((n) => n.startsWith(`${A.mate.name} rode down with you`)) ?? "";
      const notice = A.w.state.notices.some((n) => n.text.startsWith(`${A.mate.name} rode the cage with`) && /cr of salvage/.test(n.text));
      check(/took home \d+ cr/.test(slipNote) && notice, `the return slip and the Shift Report say what the neighbour took home: "${slipNote}"`);
    }
  }
  // 7. The person never rides: the neighbour who waited goes down alone at the next whistle, settled as its own descent.
  {
    const { w, ctx, s, mate, comes, done } = setup();
    const at = comes[0] ?? -1;
    ctx.emit(EV.answer, { id: "ask-7", who: mate.id, kind: "cage", ref: `cage:${at}`, from: "you" });
    goTo(w, at);
    const waited = !!(s.cage ?? []).find((b) => b.id === "ask-7")?.wait;
    w.soundWhistle();
    const sd = done.find((p) => p.id === "ask-7");
    const alone = w.state.notices.find((n) => n.text.startsWith(`${mate.name} waited at the cage for you`));
    check(waited && !!alone && !!sd && sd.asker.startsWith(`${mate.name} rode down alone`) === false && sd.asker.startsWith("You did not come to the cage") && !(s.cage ?? []).some((b) => b.id === "ask-7"),
      `the person never rode: at the next whistle the neighbour went down alone ("${alone?.text}"), and the slip says "${sd?.asker}"`);
  }
  // 8. Asking on the spot at the pit top: a crew-mate comes, the press is used for the shift, and one who comes is booked.
  {
    const S = setup();
    let found = false;
    for (let k = 0; k < 12 && !found; k++) {
      S.w.soundWhistle(); S.w.state.player.charge = S.w.state.player.chargeMax;
      const here = R.atPitTop(S.ctx);
      const crew = here.find((x) => x.crew);
      const other = here.find((x) => !x.crew);
      if (!crew && !other) continue;
      if (other) {
        const r = R.askToRide(S.ctx, other.id);
        const again = R.askToRide(S.ctx, other.id);
        check(typeof r !== "string" && typeof again === "string" && (r.came ? !!R.cageToday(S.ctx)?.came : /will not come|would come/.test(r.line)),
          `asking a neighbour at the pit top: one die, the press used for the shift ("${typeof r === "string" ? r : r.line}"; again: "${again}")`);
        if (typeof r !== "string" && r.came) { found = true; continue; }
      }
      const c = R.atPitTop(S.ctx).find((x) => x.crew);
      if (!c) continue;
      const r = R.askToRide(S.ctx, c.id);
      const today = R.cageToday(S.ctx);
      check(typeof r !== "string" && (r.came ? !!today?.came && today.mate === c.id && !!(S.s.cage ?? []).find((b) => b.at === R.absWhistle(S.ctx))?.wait : /short of/.test(r.line)),
        `a crew-mate asked at the pit top comes and is booked as a slip would book them ("${typeof r === "string" ? r : r.line}")`);
      found = true;
    }
    check(found, "someone was at the pit top to ask within twelve whistles");
  }
}
{
  // The day sheet: a machine does one job a shift. A visit takes the next box, whatever was posted in it; one visit
  // below a box; none over a box spent in the Offices or at a hearing; the shed's machine is an alternate that takes
  // the box as the bench machine would, never a second posting.
  const w = world(77, 2); const ctx = w.ctx; const s = R.slice(ctx);
  const next = ctx.boxes()[0]!; w.state.player.credits = 1000;
  ctx.post("you", next, { kind: "company", by: "trade", label: "Company, 7-C" });
  R.startDescent(ctx, 1);
  const took = ctx.posting("you", next)?.kind === "below" && s.descent!.log.some((x) => x.includes("Company, 7-C is given up"));
  R.act(ctx, "ring");
  const c0 = w.state.player.credits, ch0 = w.state.player.charge;
  const again = R.startDescent(ctx, 1);
  const once = !!again && /spent below already/.test(again) && !s.descent && w.state.player.credits === c0 && w.state.player.charge === ch0;
  check(took && once, `a visit below takes the next box (the Company posting given up), and a second visit over the same box is refused with nothing spent ("${again}")`);
  ctx.post("you", next, { kind: "offices", by: "offices", label: "THE OFFICES, Wages" }, { force: true });
  const offices = R.startDescent(ctx, 1);
  ctx.post("you", next, { kind: "hearing", by: "lines", label: "HEARING, Line 7-B" }, { force: true });
  const refused = R.startDescent(ctx, 1);
  w.state.places.lines = { shed: { name: "STOCK NO. 2", kind: "ram" } };
  const shedRefused = R.startDescent(ctx, 1, { shed: true });
  check(!!offices && /Offices/.test(offices) && !!refused && /hearing/.test(refused) && !!shedRefused && /hearing/.test(shedRefused) && ctx.posting("you", next)?.kind === "hearing",
    `a box spent in the Offices is refused ("${offices}"); a hearing's box is not taken, by the bench machine or the shed's ("${shedRefused}")`);
  ctx.post("you", next, { kind: "company", by: "trade", label: "Company, 7-C" }, { force: true });
  const shedWent = R.startDescent(ctx, 1, { shed: true }) === null && R.machineName(ctx) === "STOCK NO. 2" && R.playerFighter(ctx).name === "STOCK NO. 2";
  const shedBox = ctx.posting("you", next);
  check(shedWent && shedBox?.kind === "below" && s.descent!.log.some((x) => x.includes("Company, 7-C is given up")),
    `the shed's machine goes below as the alternate: the box reads "${shedBox?.label}" and the Company posting is given up`);
  R.act(ctx, "ring");
  check(!!R.startDescent(ctx, 1, { shed: true }) && !!R.startDescent(ctx, 1), "and once it is up, neither machine goes below again for that box");
  w.state.places.lines = {};
  check(R.canStart(ctx, 1, { shed: true }) === "There is no machine in the shed.", "no shed, no shed's machine");
  check(R.descentCost(ctx, 1) === TUNE.check && R.checkCredits(ctx, 1) === TUNE.checkCr, `a descent costs ${TUNE.check} charge for the ride and ${TUNE.checkCr} cr for the winder's check`);
}
{
  // An understudy pays the winder's check from its own purse, does not go down without it, and what it brings up goes
  // into its purse and store.
  const w = world(1961, 2); const ctx = w.ctx; const s = R.slice(ctx);
  const ids = w.state.residents.filter((r) => !r.isPlayer).map((r) => r.id);
  let went = 0, paidChecks = 0, salvage = 0, broke = 0, wentBroke = 0, conserved = true;
  // Half the town is a credit short of the check all fortnight and must stay up; the other half is flush.
  const skint = new Set(ids.filter((_, k) => k % 2 === 0));
  for (const id of ids) w.state.purses[id] = skint.has(id) ? TUNE.checkCr - 1 : 1000;
  for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) {
    for (const id of skint) w.state.purses[id] = Math.min(ctx.purse(id), TUNE.checkCr - 1);
    const before = Object.fromEntries(ids.map((id) => [id, ctx.purse(id)]));
    w.soundWhistle();
    for (const b of s.belowNow) {
      went++;
      if (skint.has(b.who)) wentBroke++;
      // What it paid for the check; a rider whose booked mate came has half back, which only adds to its purse.
      const paid = b.paid ?? R.understudyCheck(ctx, b.level);
      const delta = ctx.purse(b.who) - before[b.who]!;
      if (paid > 0) paidChecks++;
      if (delta + paid < 0) conserved = false;
      salvage += Math.max(0, delta + paid);
    }
    for (const id of skint) if (!s.belowNow.some((b) => b.who === id) && ctx.present(id)) broke++;
    for (const id of ids) if (!s.belowNow.some((b) => b.who === id) && ctx.purse(id) !== before[id]) conserved = false;
  }
  check(went > 10 && paidChecks > 0 && wentBroke === 0 && broke > 0 && conserved,
    `understudies below: ${went} descents in a fortnight, ${paidChecks} winder's checks paid from their own purses, none went down short of the check (${broke} skint and present stayed up), and no purse moved but a rider's`);
  check(salvage > 0 && salvage / went < 2 * TUNE.checkCr, `what they bring up goes into their own purses: ${salvage} cr in all, ${(salvage / went).toFixed(1)} cr a descent against the ${TUNE.checkCr} cr check`);
}

console.log("\nKeeper three: the first days, the pin, the hearing's box");
{
  // R6: in a resident's first days the pit top shows what can be done now and folds the rest, one closed row each.
  const w = world(1961, 1, 24); const ctx = w.ctx;
  const first = R.pitTopLayout(ctx);
  w.state.flags["you.arrived"] = R.absWhistle(ctx) - 30;
  const later = R.pitTopLayout(ctx);
  w.state.flags["you.arrived"] = R.absWhistle(ctx);
  const mate = w.state.residents.find((r) => !r.isPlayer)!;
  ctx.emit(EV.answer, { id: "ask-r6", who: mate.id, kind: "cage", ref: `cage:${R.absWhistle(ctx) + 2}`, from: "you" });
  const booked = R.pitTopLayout(ctx);
  const want = ["section", "lampRoom", "below", "hatches", "mains", "cast", "about"];
  check(ctx.newcomer() && first.open.join() === "cage,slip" && want.every((k) => first.folded.includes(k as R.TopPart)) && later.folded.length === 0 && booked.open.includes("below") && !booked.folded.includes("below"),
    `R6: a newcomer's pit top shows ${first.open.join(" and ")} and folds ${first.folded.length} rows (${first.folded.join(", ")}); after the first days nothing is folded; a place booked in the cage stays open`);
}
{
  // R1b: wants to pin below. The next inset, met when it is thrown; a Stores hatch piece, met when it is drawn.
  const w = world(1961, 2, 24); const ctx = w.ctx; const s = R.slice(ctx);
  const met: any[] = []; ctx.on(EV.wantMet, (p) => met.push(p));
  const mine = R.wants(ctx, "you");
  const inset1 = mine.find((x) => x.id === R.wantInset(1));
  R.startDescent(ctx, 1, { free: true });
  const plan = R.planOf(ctx, 1); s.descent!.pending = null; s.descent!.visit.at = plan.inset;
  R.act(ctx, "inset");
  const next = R.wants(ctx, "you").find((x) => x.id.startsWith("deep.inset."));
  R.act(ctx, "ring");
  // The hatch's pieces past the issue kit want a pit check stamped below the Old Stores.
  const none = R.wants(ctx, "you").filter((x) => x.id.startsWith("deep.kit.")).length;
  s.below.push(1);
  const kit = R.wants(ctx, "you").find((x) => x.id.startsWith("deep.kit."));
  w.state.player.brass = 99;
  const key = kit?.id.replace("deep.kit.", "") ?? "";
  const drew = R.drawFromStores(ctx, key);
  const them = w.state.residents.filter((r) => !r.isPlayer).map((r) => R.wants(ctx, r.id).length);
  check(!!inset1 && inset1.needs.some((n) => n.of === "cr" && n.need === TUNE.checkCr) && met.some((m) => m.who === "you" && m.id === R.wantInset(1)) && next?.id === R.wantInset(2)
    && none === 0 && !!kit && kit.needs[0]!.of === "brass" && drew === null && met.some((m) => m.id === kit.id) && !R.wants(ctx, "you").some((x) => x.id === kit.id) && them.every((n) => n === 1),
    `R1b: "${inset1?.title}" to pin, met when thrown, then "${next?.title}"; "${kit?.title}" (${kit?.needs[0]?.need} brass), met when drawn; each understudy has its next inset to pin`);
}
{
  // Keeper two's fault: at 22.00 the pit top said the hearing's box twice, in the day sheet row and again beside GO DOWN.
  // The reason the button is barred is now the day sheet row's own words, and the view prints it once.
  const w = world(77, 2); const ctx = w.ctx;
  w.state.clock.shift += 2;
  const next = ctx.boxes()[0]!;
  ctx.post("you", next, { kind: "hearing", by: "lines", label: "HEARING, Line 7-B" }, { force: true });
  const box = R.belowPlan(ctx); const why = R.canStart(ctx, 1);
  check(!!box.why && why === box.why && /hearing at \w+ 06\.00/.test(why), `the 22.00 pit top: the hearing's box is one reason, said once ("${why}")`);
}
{
  // company.md: a resident's vote on a main or the Audit's resolution is a "say"; "turn" is the Offices' turn of three beats.
  const src = ["rules.ts", "view.ts", "data.ts", "face/view.ts", "face/words.ts"].map((f) => readFileSync(new URL(`../works/places/deep/${f}`, import.meta.url), "utf8")).join("\n");
  const votes = src.match(/\b(a|the|your|their|town's) turns? (on|to) (a|the|that) (main|mains|resolution)\b|give (a|your) turn\b/gi) ?? [];
  check(votes.length === 0, `no "turn" in the Deep's text means a vote (${votes.join("; ") || "none"})`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 5. Set pieces for screenshots, and the whistle during a descent

console.log("\nSet pieces");
{
  const w = world(1961); const ctx = w.ctx; const s = R.slice(ctx);
  R.demo(ctx, "demo");
  check(!!s.descent && s.descent.level === 2 && s.descent.visit.seen.length >= 3 && !s.descent.pending, `#deep/demo: on Level 2 with ${s.descent?.visit.seen.length} chambers behind the cab`);
  check(R.actions(ctx).some((a) => a.id === "ring") && R.sight(ctx).frontier.size > 0, "the fork is offered: ways on, and the cage");
  R.demo(ctx, "face");
  const cfg = R.faceConfig(ctx);
  check(!!cfg && cfg.units.length >= 1 && cfg.floor === "aisle" && cfg.lamp === "stores" && cfg.tools.weld === 2 && cfg.tools.fusee === 2, "#deep/face-demo: stopped at a face with a FaceConfig for mountFace");
  const credits = w.state.player.credits;
  s.descent!.pending = null; s.descent!.carried.salvage = 40;
  w.soundWhistle();
  check(s.descent === null && s.last?.how === "whistle" && w.state.player.credits === credits + 40, "at the whistle the cab is wound up with what it carries");
  check(R.badge(ctx) === undefined || typeof R.badge(ctx) === "string", "badge");
}

// ---------------------------------------------------------------------------------------------------------------------
// 6. A face left mid-fight: the save keeps the orders, and a face the screen stops showing is settled, never fought again

console.log("\nA face left mid-fight");
{
  /** The page loaded again: the save through JSON into a new World, and the Deep's start-up. */
  const reload = (w: World): World => { const w2 = new World(JSON.parse(JSON.stringify(w.state))); w2.use([deep]); return w2; };
  /** A taught resident's cab at the first face on the road of a level, the machine sent in. */
  const atFace = (seed: number, level: number): World | null => {
    const w = world(seed, 8); const ctx = w.ctx; const s = R.slice(ctx); s.taught = true;
    for (let l = 1; l < level; l++) s.insets.push(l);
    if (R.startDescent(ctx, level, { free: true })) return null;
    const fc = R.planOf(ctx, level).routeFaces.find((id) => s.descent!.visit.faces[id]?.done === 0);
    if (fc === undefined) return null;
    stepInto(ctx, (c) => c.id === fc);
    if (!s.descent?.pending) return null;
    s.descent.pending.sent = true;
    return w;
  };
  const won = (w: World) => { const s = R.slice(w.ctx); return !!s.descent && s.descent.facesWon > 0; };
  const tally = { faces: 0, honest: 0, reloader: 0, honestWrecks: 0, reloaderWrecks: 0, reloads: 0, exact: 0, again: 0 };
  for (const level of [1, 3, 6, 9]) for (let i = 0; i < 25; i++) {
    const seed = 4000 + level * 97 + i;
    const a = atFace(seed, level), b = atFace(seed, level);
    if (!a || !b) continue;
    tally.faces++;
    // Honest: the rule of thumb from refuge B, and the result stands.
    const cfgA = R.faceConfig(a.ctx)!;
    const fa = new Face(setupOf(cfgA, "B")); playOut(fa, ruleOfThumb);
    R.resolveFace(a.ctx, fa.result([cfgA.player.id, ...cfgA.units.map((u) => u.id)]));
    if (won(a)) tally.honest++; else if (R.slice(a.ctx).last?.how === "wrecked") tally.honestWrecks++;
    // The reloader: the same orders as the screen gives and keeps them, but loads the page again as soon as a beat leaves
    // the machine a tenth worse off than the unit.
    const cfgB = R.faceConfig(b.ctx)!;
    const fb = new Face(setupOf(cfgB, "B")); const codes: string[] = []; let last = null;
    R.keepOrders(b.ctx, "B", codes);
    let w = b;
    while (!fb.outcome) {
      const o = ruleOfThumb.pick(fb, last); last = fb.runBeat(o);
      codes.push(orderCode(o)); R.keepOrders(b.ctx, "B", codes);
      if (!fb.outcome && fb.own.hpFrac < fb.bot(fb.markIndex()).hpFrac - 0.1) {
        tally.reloads++;
        if (replay(cfgB, "B", codes).hash() === fb.hash()) tally.exact++;
        w = reload(b);
        R.settleLeft(w.ctx);
        // Loaded again, nothing is pending to be fought from the bell.
        if (R.pendingFace(w.ctx)) tally.again++;
        break;
      }
    }
    if (w === b) R.resolveFace(b.ctx, fb.result([cfgB.player.id, ...cfgB.units.map((u) => u.id)]));
    if (won(w)) tally.reloader++; else if (R.slice(w.ctx).last?.how === "wrecked") tally.reloaderWrecks++;
  }
  console.log(`  ${tally.faces} faces on Levels 1, 3, 6 and 9, rule of thumb from refuge B. Honest: won ${tally.honest}, wrecked ${tally.honestWrecks}. Reloading when a beat goes badly (${tally.reloads} reloads): won ${tally.reloader}, wrecked ${tally.reloaderWrecks}.`);
  check(tally.again === 0 && tally.reloads > 10, `a face begun and left is settled on load and is never offered again from the bell (${tally.again} of ${tally.reloads} offered again)`);
  check(tally.exact === tally.reloads, `the saved orders replay the fight exactly (${tally.exact} of ${tally.reloads})`);
  check(tally.reloader <= tally.honest && tally.reloaderWrecks >= tally.honestWrecks, `loading the page again gains nothing: won ${tally.reloader} reloading against ${tally.honest} honest, wrecked ${tally.reloaderWrecks} against ${tally.honestWrecks}`);

  // A face sent in and never begun stays as it was; a fight over on the floor stands as the screen settled it.
  const c = atFace(77, 3)!; const seed0 = R.slice(c.ctx).descent!.pending!.seed;
  const c2 = reload(c); R.settleLeft(c2.ctx);
  check(R.slice(c2.ctx).descent?.pending?.seed === seed0, "a face sent in and never begun is still pending on the same seed after a reload");
  const e = atFace(78, 3)!; const cfgE = R.faceConfig(e.ctx)!; const fe = new Face(setupOf(cfgE, "A")); const all: string[] = []; let lastE = null;
  while (!fe.outcome) { const o = ruleOfThumb.pick(fe, lastE); lastE = fe.runBeat(o); all.push(orderCode(o)); }
  R.keepOrders(e.ctx, "A", all);
  const e2 = reload(e); R.settleLeft(e2.ctx);
  check(!!fe.outcome && won(e2) === fe.outcome.win && !(R.slice(e2.ctx).descent?.log ?? []).some((l) => l.startsWith("You left the refuge")), `a fight already over on the floor stands after a reload (${fe.outcome?.win ? "won" : "lost"})`);
  // The whistle is no way off a begun face: it is fought out alone, then the cage comes up.
  const g = atFace(79, 6)!; R.keepOrders(g.ctx, "B", []);
  const gs = R.slice(g.ctx); const facesBefore = gs.stats.wrecks;
  g.soundWhistle();
  check(gs.descent === null && (gs.last?.how === "wrecked" || gs.last?.notes.some((n) => n.includes("fought it alone")) === true) && gs.stats.wrecks >= facesBefore, `at the whistle a begun face is fought out alone before the cage comes up (${gs.last?.how})`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 7. The first-person view (crawl/): it shows what the chart shows, no more and no less, and its steps are the rules' moves

console.log("\nThe view from the cab");
{
  const tally = { cells: 0, steps: 0, refused: 0, leaks: 0, missing: 0, sides: 0, wrongStep: 0, oldReach: 0, oldReachOk: 0, thresholds: 0, plates: 0 };
  for (const level of [1, 2, 5, 8, 10, 11]) for (let i = 0; i < 6; i++) {
    const w = world(5100 + level * 13 + i, 8); const ctx = w.ctx; const s = R.slice(ctx); s.taught = true;
    if (R.startDescent(ctx, level, { free: true })) continue;
    s.descent!.visit.ambush = [];
    const rnd = R.mulberry(77 + level * 5 + i);
    for (let n = 0; n < 40 && s.descent && s.descent.cells > 0; n++) {
      const d = s.descent; const plan = R.planOf(ctx, d.level); const sg = R.sight(ctx); const m = crawlModel(ctx)!;
      // No more: every cell the view draws is charted or lit; every tell is on the frontier.
      for (const c of m.cells) {
        tally.cells++;
        const okShown = c.known === "tell" ? sg.frontier.has(c.id) && !sg.lit.has(c.id) && !sg.charted.has(c.id) : sg.charted.has(c.id) || sg.lit.has(c.id);
        if (!okShown) tally.leaks++;
        // A side is an opening only where a road runs; rock only where none does.
        const ch = plan.chambers[c.id]!;
        for (let k = 0; k < 4; k++) {
          const nb = plan.chambers.find((x) => x.x === ch.x + DX[k] && x.y === ch.y + DY[k]);
          const way = !!nb && ch.ways.includes(nb.id);
          if ((c.sides[k] === "open" && !way) || (c.sides[k] === "wall" && way)) tally.sides++;
        }
        // A face's plate is read only where the chart reads it.
        if (c.plate && c.plate !== "?" && c.known === "tell") tally.plates++;
      }
      // No less: every chamber the chart shows (charted, lit or a "?") is in the view's model.
      for (const id of [...sg.charted, ...sg.frontier]) if (!m.byId[id]) tally.missing++;
      if (horizonOf(d.level).n === 4) { tally.oldReach++; if (sg.reach === Math.max(0, d.issue.reach + R.lampBonus(ctx) - 1)) tally.oldReachOk++; }
      // A step: the view's target is the plan's neighbour on that side, and it is refused exactly when the rules refuse it.
      const dir = Math.floor(rnd() * 4) as Dir;
      const tg = stepTarget(ctx, dir); const here = plan.chambers[d.visit.at]!;
      const nb = plan.chambers.find((x) => x.x === here.x + DX[dir] && x.y === here.y + DY[dir]);
      if (nb && here.ways.includes(nb.id)) { if (tg.to !== nb.id || tg.why !== R.canMove(ctx, nb.id)) tally.wrongStep++; }
      else if (tg.to !== -1 || !tg.why) tally.wrongStep++;
      if (tg.why) { tally.refused++; continue; }
      const r = R.move(ctx, tg.to); tally.steps++;
      if (r.ok && r.what !== "moved") {
        tally.thresholds++;
        const mm = crawlModel(ctx)!;
        if (!mm.pending || mm.pending.chamber !== tg.to || !mm.byId[tg.to]?.pending) tally.wrongStep++;
        R.standOff(ctx) && s.descent?.pending && (s.descent.pending = null);
        if (s.descent?.pending) s.descent.pending = null;
      }
    }
  }
  check(tally.leaks === 0, `the view draws nothing the chart does not show (${tally.cells} cells looked at, ${tally.leaks} over)`);
  check(tally.missing === 0, `the view leaves out nothing the chart shows (${tally.missing} missing)`);
  check(tally.sides === 0, `an opening is drawn only where a road runs and rock only where none does (${tally.sides} wrong)`);
  check(tally.plates === 0, "a class plate is never read for a chamber the lamp has not reached");
  check(tally.wrongStep === 0 && tally.steps > 100 && tally.refused > 20, `a step from the view is the rules' move, refused when they refuse it (${tally.steps} steps, ${tally.refused} refused, ${tally.thresholds} faces met at the threshold)`);
  check(tally.oldReach > 0 && tally.oldReachOk === tally.oldReach, "in the Old Workings the lamp reaches one chamber less");
  // The set pieces for screenshots.
  for (const [sub, lvl] of [["crawl-demo", 2], ["crawl-demo/5", 5], ["crawl-demo/8", 8], ["crawl-demo/11", 11]] as const) {
    const w = world(1961, 8); const ctx = w.ctx; const cd = crawlDemoOf(sub)!;
    crawlDemo(ctx, cd.level, cd.kind);
    const m = crawlModel(ctx); const here = m?.byId[m.at];
    const ahead = here ? m!.byId[here.next[m!.travel]!] : undefined;
    // With the Stores lamp's own reach (no town bonus) the chamber ahead is often a tell: something is shown either way.
    check(!!m && m.level === lvl && !m.pending && !!ahead && (ahead.known === "tell" ? !!ahead.tell : ahead.kind !== "unknown"), `#deep/${sub}: standing on Level ${lvl} with a road ahead into ${ahead?.known === "tell" ? `the dark (${ahead.tell})` : `the ${ahead?.name} (${ahead?.kind})`}`);
  }
  const w = world(1961, 8); crawlDemo(w.ctx, 2, "face");
  check(!!crawlModel(w.ctx)?.pending, "#deep/crawl-face-demo: at the threshold of a face, the machines standing ahead");
}

console.log(failures ? `\nFAILED: ${failures}` : "\nok");
process.exit(failures ? 1 : 0);
