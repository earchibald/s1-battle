/**
 * Headless check of the Deep: scripted descents with faces settled by engine.runFight (no operator), and assertions on
 * the economy and on every event the rest of the prototype listens for.
 *
 *   npx tsx scripts/works-deep-check.ts [--n 120] [--quick]
 *
 * A "row" is the journey that matters to progress: from the last inset you threw to the next one (Level 1 from the
 * landing). The plain operator keeps to the road, takes what lies beside it and rings once the switch is thrown.
 */
import { World, newWorld } from "../works/core/world";
import { DEED, EV, MOD } from "../works/core/keys";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx } from "../works/core/types";
import { deep } from "../works/places/deep/index";
import { HORIZONS, TUNE, horizonOf } from "../works/places/deep/data";
import * as R from "../works/places/deep/rules";

const args = process.argv.slice(2);
const N = Number(args[args.indexOf("--n") + 1]) || (args.includes("--quick") ? 40 : 120);

let failures = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { failures++; origError(...a); };
function check(ok: boolean, what: string): void { if (ok) console.log(`  ok    ${what}`); else { failures++; console.log(`  FAIL  ${what}`); } }

function world(seed: number, week = 1): World {
  const w = new World(newWorld(seed));
  w.use([deep]);
  w.state.clock.shift = (week - 1) * SHIFTS_PER_WEEK;
  w.state.player.charge = w.state.player.chargeMax;
  return w;
}
const fmt = (x: number, d = 0) => x.toFixed(d).padStart(7);

// ---------------------------------------------------------------------------------------------------------------------
// A scripted operator

/** Settle whatever face is pending with the machine alone. Returns false when the descent is over or the way is barred. */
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
    R.resolveFace(ctx, R.autoFace(ctx.engine, R.faceConfig(ctx)!));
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
function journey(seed: number, level: number, greedy = false): Run {
  const w = world(seed, 6); const ctx = w.ctx; const s = R.slice(ctx);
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

console.log(`The Deep, ${N} descents a row, faces settled by the machine alone (no operator). A crate is reckoned at ${TUNE.crateWorth} cr and a brass tally at ${TUNE.brassWorth}.`);
console.log(`${"journey".padEnd(26)}${"class".padStart(6)}${"threw".padStart(7)}${"wreck".padStart(7)}${"take".padStart(7)}${"  if up".padStart(7)}${"cr+gds".padStart(7)}${"charge".padStart(7)}${"cr/ch".padStart(7)}${"brass".padStart(7)}${"crates".padStart(7)}${"faces".padStart(7)}${"kit".padStart(7)}`);
const t0 = Date.now();
const rows: Record<number, { threw: number; wreck: number; take: number; takeUp: number; perCh: number; brass: number; plain: number; plainPerCh: number }> = {};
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
check(rows[1]!.wreck < rows[3]!.wreck + 0.03 && rows[3]!.wreck < rows[6]!.wreck && rows[6]!.wreck <= rows[9]!.wreck + 0.05, `risk rises with depth: wrecked ${[1, 3, 6, 9, 12].map((l) => `${Math.round(rows[l]!.wreck * 100)}%`).join(", ")} on Levels 1, 3, 6, 9, 12`);
check(rows[9]!.brass > rows[1]!.brass * 1.5, `depth pays in brass: ${rows[1]!.brass.toFixed(1)} a descent on Level 1, ${rows[9]!.brass.toFixed(1)} on Level 9`);
check(rows[1]!.takeUp >= 60 && rows[1]!.takeUp <= 400, `a Level 1 descent that comes up brings ${Math.round(rows[1]!.takeUp)} cr of take (wants 60 to 400)`);
{
  const up = [2, 3, 4, 6, 9].map((l) => rows[l]!.plainPerCh);
  check(Math.max(...up) / Math.min(...up) < 2, `credits and goods a charge, for a descent that comes up, are held roughly level with depth: ${up.map((x) => x.toFixed(1)).join(", ")} on Levels 2, 3, 4, 6, 9`);
  check(rows[1]!.perCh > rows[9]!.perCh, `sent alone, wrecks make the shallow levels pay more a charge than the deep ones: ${rows[1]!.perCh.toFixed(1)} against ${rows[9]!.perCh.toFixed(1)} cr`);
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
    const need = ["foot", "inset", level === 12 ? "gate" : "shaft", "refuge", "cache", ...(level % 3 === 0 ? ["boss", "main"] : []), ...([3, 6, 9].includes(level) ? ["office"] : []), ...([1, 2, 4, 5, 8].includes(level) ? ["hatch"] : [])];
    if (need.some((k) => !kinds.includes(k as R.ChamberKind))) bad++;
    if (!R.pathBetween(p, p.foot, p.exit, (a, b) => !p.wet.includes(R.edgeKey(a, b)))) bad++;
    const main = p.chambers.find((c) => c.kind === "main");
    if (main && !(main.ways.length === 1 && p.chambers[main.ways[0]!]!.kind === "boss")) bad++;
  }
  check(bad === 0, `480 plans: every level has its landing, inset, way down, refuge and cache, its officials and hatches, a dry road, and a main only behind its boss`);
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
  check(R.cageStops(ctx).includes(1) && R.startDescent(ctx, 1) === null && s.descent!.visit.at === plan.inset, "the next descent starts at the thrown inset");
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
  check(w.state.strays.length === 0 && got[EV.strayCleared]?.[0]?.name === "LAST ORDERS" && s.descent!.carried.goods.plate === 6 && s.descent!.carried.salvage >= 80, "beating it clears it: removed, deep.strayCleared emitted, bounty and hoard carried");
}
{
  // Level 3: the Deputy, the Storekeeper, the conveyor. Level 4: below a horizon.
  const w = world(13, 3); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  s.insets.push(1, 2, 3);
  check(R.descentCost(ctx, 3) === TUNE.check + 2, `the ride to Level 3 costs ${TUNE.check + 2} charge`);
  R.startDescent(ctx, 3);
  stepInto(ctx, (c) => c.kind === "office"); win(ctx);
  check(got[EV.official]?.[0]?.level === 3 && got[EV.official]![0].name === "THE DEPUTY" && (w.state.counts[DEED.official(3)] ?? []).length === 1 && s.descent!.carried.kit.some((k) => k.grade === "Pattern-shop"), "beating the Deputy: deep.official, counted, a Pattern-shop piece from his desk");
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
// 4. The town below, a whole era

console.log("\nThe town below, one era of whistles");
{
  const w = world(1961); const ctx = w.ctx; const s = R.slice(ctx); const got = listen(w);
  let lines = 0, noPay = 0;
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    w.soundWhistle();
    for (const l of R.docket(ctx)) { lines++; if (!l.pay) noPay++; }
    if (i % 40 === 0 && JSON.stringify(JSON.parse(JSON.stringify(w.state))) !== JSON.stringify(w.state)) { failures++; console.log("  FAIL  state does not survive JSON"); }
  }
  const thrown = (l: number) => (w.state.counts[DEED.inset(l)] ?? []).length;
  console.log(`  residents with a thrown inset, Levels 1 to 12: ${Array.from({ length: 12 }, (_, i) => thrown(i + 1)).join(" ")}`);
  console.log(`  officials beaten ${(got[EV.official] ?? []).length}, bosses ${(got[EV.boss] ?? []).length}, strays woken ${(got[EV.strayWoken] ?? []).length}, cleared ${(got[EV.strayCleared] ?? []).length}, old hands' jobs ${(got[EV.oldHand] ?? []).length}; notices ${w.state.notices.length}, Register ${w.state.register.length}, slice ${Math.round(JSON.stringify(s).length / 1024)} KB`);
  check(thrown(1) >= w.state.residents.length / 2 - 1 && thrown(3) >= 3 && thrown(7) >= 1, "the town's progress below moves without the player: half the town on Level 1, a tenth on Level 3, someone in the Hot End");
  check((got[EV.official] ?? []).length >= 2 && (got[EV.strayWoken] ?? []).length >= 2 && (got[EV.oldHand] ?? []).length >= 3, "residents beat officials, wake strays and close old hands' jobs");
  check(w.state.register.filter((e) => e.what.startsWith("First to throw the inset")).length >= 9 && w.state.register.every((e) => e.record || (e.rank ?? 9) <= 3), "the Register keeps the first three at each inset");
  check(lines > 150 && noPay === 0, `every docket line states what it pays (${lines} lines read)`);
  check(JSON.stringify(s).length < 60_000, "the slice stays small");
  w.soundWhistle(); w.soundWhistle();
  check(w.state.clock.era === 2 && s.era === 2 && Object.keys(s.res).length <= w.state.residents.length && s.insets.length === 0, "the Audit resets insets, charts and the town's progress below");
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

void HORIZONS; void horizonOf;
console.log(failures ? `\nFAILED: ${failures}` : "\nok");
process.exit(failures ? 1 : 0);
