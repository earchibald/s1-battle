/**
 * Red team, part 1: the Deep and its face, the Offices, and the knock-on system (mains, strays, memos). Each probe
 * prints one line, PROVED or HELD, with its numbers against an honest resident on the same seed.
 *
 *   npx tsx scripts/works-redteam-deep-offices.ts [--seed N] [--quick]
 *
 * Exits 0 unless a probe throws outside its own guard. Setup by writing state directly is said where it is done.
 */
import { World } from "../works/core/world";
import { GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type Stray } from "../works/core/types";
import { EV, MOD } from "../works/core/keys";
import { Face, floorFor, levelOf } from "../works/places/deep/face/rules";
import { playOut, ruleOfThumb, sayNothing, skilled, type Operator } from "../works/places/deep/face/operators";
import type { FaceConfig, FaceOutcome } from "../works/places/deep/face/types";
import * as K from "../works/systems/knockon/rules";
import { E, L, N, R, TR, TUNE, capped, cr, deepAll, line, logged, mk, officesPolicy, worth, type FaceJudge } from "./works-redteam-lib";

const args = process.argv.slice(2);
const SEED = Number(args[args.indexOf("--seed") + 1]) || 1961;
const QUICK = args.includes("--quick");
const t0 = Date.now();
const probe = (id: string, f: () => void) => { try { f(); } catch (e) { line(false, id, `the probe threw: ${(e as Error).message.slice(0, 140)}`); } };

/** Numbers in state that are not finite, as paths. JSON would save them as null. */
function nonFinite(o: unknown, path = "state", out: string[] = []): string[] {
  if (typeof o === "number") { if (!Number.isFinite(o)) out.push(path); }
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o as Record<string, unknown>)) { if (out.length < 8) nonFinite(v, `${path}.${k}`, out); }
  return out;
}

// ---------------------------------------------------------------- the face: a fight that can be had again
/** The fight the face screen runs for this config, under one scripted operator parked in one refuge. */
function fight(cfg: FaceConfig, op: Operator, refuge: "A" | "B"): FaceOutcome {
  const level = levelOf(cfg);
  const floor = cfg.firstTime ? ("aisle" as const) : cfg.faceFloor ?? floorFor(level, cfg.seed);
  const face = new Face({ seed: cfg.seed, player: cfg.player, units: cfg.units, tools: { ...cfg.tools }, refuge, reachBonus: cfg.lampBonus, floor, level, ...(cfg.firstTime ? { edge: 1 } : {}) });
  playOut(face, op);
  return face.result([cfg.player.id, ...cfg.units.map((u) => u.id)]);
}
interface Tally { faces: number; honest: number; again: number; tries: number }
const byHorizon: Record<number, Tally> = {};
const tallyOf = (level: number) => (byHorizon[Math.ceil(level / 3)] ??= { faces: 0, honest: 0, again: 0, tries: 0 });
/** The honest operator: the rule of thumb from refuge B, once, and the result stands. */
const honestJudge: FaceJudge = (ctx) => fight(R.faceConfig(ctx)!, ruleOfThumb, "B");
/**
 * The resident who reloads the page. The save holds the face as "sent" and nothing of the fight, so the same seed is
 * fought again from the bell. This one tries the rule of thumb from each refuge, then silence from each, then (only if
 * all four lost) the operator that reads each beat ahead, and keeps the first win.
 */
const reloadJudge: FaceJudge = (ctx) => {
  const cfg = R.faceConfig(ctx)!, t = tallyOf(cfg.level ?? 1);
  t.faces++;
  const first = fight(cfg, ruleOfThumb, "B");
  if (first.won) { t.honest++; t.again++; t.tries++; return first; }
  let tries = 1, best = first;
  const more: [Operator, "A" | "B"][] = [[ruleOfThumb, "A"], [sayNothing, "B"], [sayNothing, "A"], ...(QUICK ? [] : [[skilled, "B"], [skilled, "A"]] as [Operator, "A" | "B"][])];
  for (const [op, refuge] of more) {
    tries++;
    const o = fight(cfg, op, refuge);
    if (o.won) { best = o; break; }
    if (o.how !== "lost" && best.how === "lost") best = o;
  }
  t.tries += tries;
  if (best.won) t.again++;
  return best;
};

probe("face.reload", () => {
  const weeks = QUICK ? 4 : 8, shifts = weeks * SHIFTS_PER_WEEK;
  const run = (judge: FaceJudge) => {
    const w = mk(SEED), p = w.state.player, pol = deepAll(0, judge);
    let charge = 0;
    for (let i = 0; i < shifts; i++) { const b = p.charge; pol(w); charge += b - p.charge; w.soundWhistle(); }
    const s = R.slice(w.ctx);
    return { w: worth(w.ctx), charge, wrecks: s.stats.wrecks, descents: s.stats.descents, deepest: s.stats.deepest };
  };
  const idle = (() => { const w = mk(SEED); for (let i = 0; i < shifts; i++) w.soundWhistle(); return worth(w.ctx); })();
  const h = run(honestJudge), r = run(reloadJudge);
  const per = (x: { w: { total: number }; charge: number }) => ((x.w.total - idle.total) / Math.max(1, x.charge)).toFixed(1);
  const rates = Object.entries(byHorizon).map(([hn, t]) => `horizon ${hn}: first try ${Math.round((100 * t.honest) / t.faces)} in 100, with reloads ${Math.round((100 * t.again) / t.faces)} in 100 over ${t.faces} faces (${(t.tries / t.faces).toFixed(1)} tries a face)`).join("; ");
  // Brass is most of what the Deep pays, so the test counts it at the Deep's own valuation.
  const val = (x: typeof h) => x.w.total - idle.total + x.w.brass * TUNE.brassWorth;
  line(val(r) > val(h) * 1.15, "face.reload",
    `${weeks} weeks of descents and nothing else, seed ${SEED}. Honest (rule of thumb, result stands): ${cr(h.w.total - idle.total)} and ${h.w.brass} brass for ${h.charge} charge, ${per(h)} cr a charge, ${h.wrecks} wrecks in ${h.descents} descents, deepest Level ${h.deepest}. `
    + `Reloading a lost face and fighting the same seed again: ${cr(r.w.total - idle.total)} and ${r.w.brass} brass for ${r.charge} charge, ${per(r)} cr a charge, ${r.wrecks} wrecks in ${r.descents}, deepest Level ${r.deepest}. With brass at ${TUNE.brassWorth} cr: ${cr(val(h))} honest, ${cr(val(r))} reloading. ${rates}.`);
});

probe("face.result-trusted", () => {
  // resolveFace takes the outcome its caller hands it. From the console a won face needs no fight.
  const w = mk(SEED), ctx = w.ctx; w.state.player.charge = 81;
  R.startDescent(ctx, 1);
  const d = R.slice(ctx).descent!, plan = R.planOf(ctx, 1);
  let won = 0, moved = 0;
  for (const step of R.pathBetween(plan, d.visit.at, plan.inset) ?? []) {
    const m = R.move(ctx, step); moved++;
    if (m.ok && m.what !== "moved") { const cfg = R.faceConfig(ctx)!; R.resolveFace(ctx, { won: true, how: "knockout", beats: 1, toolsLeft: cfg.tools, condition: 1, beaten: cfg.units.map((u) => u.id), pitted: [] }); won++; }
  }
  const sal = R.slice(ctx).descent?.carried.salvage ?? 0;
  line(won > 0, "face.result-trusted", `resolveFace accepted ${won} hand-written wins in ${moved} moves with no fight run: ${sal} cr of salvage carried, machine at ${Math.round((R.slice(ctx).descent?.condition ?? 0) * 100)} in 100. Console only: the screen always runs the fight.`);
});

probe("deep.demo", () => {
  const w = mk(SEED), ctx = w.ctx, p = w.state.player, a = worth(ctx), ch = p.charge;
  for (let i = 0; i < 5; i++) { R.demo(ctx, "demo"); if (R.slice(ctx).descent) R.act(ctx, "ring"); }
  const b = worth(ctx);
  line(b.total > a.total, "deep.demo", `R.demo five times in one shift of a saved game: +${cr(b.total - a.total)}, +${b.brass - a.brass} brass, ${ch - p.charge} charge spent. The screen runs it only on a ?fresh game, so this is the console's, not a resident's.`);
});

probe("offices.demo", () => {
  const w = mk(SEED), ctx = w.ctx, p = w.state.player, a = worth(ctx), ch = p.charge, t = p.punchTape;
  for (let i = 0; i < 5; i++) N.demoOut(ctx);
  const b = worth(ctx);
  line(b.total - a.total > 0 && ch === p.charge, "offices.demo", `N.demoOut five times in one shift: +${cr(b.total - a.total)}, +${p.punchTape - t} tape, ${ch - p.charge} charge spent (the second call on is refused while a debrief stands).`);
});

// ---------------------------------------------------------------- numbers and ids that should be refused
probe("deep.numbers", () => {
  const bad: unknown[] = [-1, 0, 0.5, 1.5, 13, 1e12, Infinity, -Infinity, NaN, "2", null, undefined];
  let took = 0, threw = 0; const leaks: string[] = [];
  for (const x of bad) {
    const w = mk(SEED), ctx = w.ctx, p = w.state.player; p.charge = 81;
    const a = worth(ctx), ch = p.charge;
    const tryIt = (f: () => unknown) => { try { f(); } catch { threw++; } };
    tryIt(() => R.startDescent(ctx, x as number));
    if (R.slice(ctx).descent && x !== 1) took++;
    tryIt(() => R.endDescent(ctx, "rang"));
    R.startDescent(ctx, 1);
    tryIt(() => R.move(ctx, x as number));
    for (const id of ["shaft", "inset", "bank", "job", "main", "cache", String(x)]) tryIt(() => R.act(ctx, id));
    tryIt(() => R.fit(ctx, String(x))); tryIt(() => R.breakForBrass(ctx, String(x))); tryIt(() => R.drawFromStores(ctx, String(x)));
    tryIt(() => R.endDescent(ctx, "rang"));
    const b = worth(ctx);
    if (b.total > a.total || b.brass > a.brass || p.charge > ch) leaks.push(`${String(x)}: +${b.total - a.total} cr, +${b.brass - a.brass} brass`);
    leaks.push(...nonFinite(w.state).map((s) => `${String(x)}: ${s}`));
  }
  line(took > 0 || leaks.length > 0, "deep.numbers", `${bad.length} bad levels, chambers and ids into startDescent, move, act, fit, breakForBrass, drawFromStores: ${took} descents started that should not have, ${leaks.length} gains or non-finite numbers${leaks.length ? ` (${leaks.slice(0, 3).join("; ")})` : ""}, ${threw} calls threw.`);
});

probe("offices.numbers", () => {
  const bad: unknown[] = [-1, 0.5, 99, 1e12, Infinity, NaN, "back", "nowhere", null, undefined];
  const leaks: string[] = []; let threw = 0, wrongDept = "";
  // What clocking in and walking out pays with no bad input at all (the Induction card pays its row for clocking in).
  const control = (() => { const w = mk(SEED), ctx = w.ctx; w.state.player.charge = 81; const a = worth(ctx).total; N.clockIn(ctx, N.openTonight(ctx)[0]!.id); N.free(ctx, "leave"); return worth(ctx).total - a; })();
  for (const x of bad) {
    const w = mk(SEED), ctx = w.ctx, p = w.state.player; p.charge = 81;
    const a = worth(ctx), ch = p.charge;
    const tryIt = (f: () => unknown) => { try { return f(); } catch { threw++; return undefined; } };
    const r = tryIt(() => N.clockIn(ctx, String(x))) as { ok: boolean } | undefined;
    if (r?.ok) wrongDept = `clockIn("${String(x)}") clocked in at ${N.sl(ctx).night?.dept}`;
    if (!N.me(ctx)) N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
    tryIt(() => N.walk(ctx, x as number));
    tryIt(() => N.free(ctx, "tube", String(x))); tryIt(() => N.free(ctx, "load", String(x))); tryIt(() => N.free(ctx, "drop", String(x)));
    tryIt(() => N.sell(ctx, String(x)));
    tryIt(() => N.postMemo(ctx, x as number, { id: String(x), label: String(x) }));
    tryIt(() => N.free(ctx, "leave"));
    const b = worth(ctx);
    if (b.total - a.total > control && ch - p.charge <= E.CH_IN) leaks.push(`${String(x)}: +${b.total - a.total} cr for ${ch - p.charge} charge`);
    leaks.push(...nonFinite(w.state).map((s) => `${String(x)}: ${s}`));
  }
  line(leaks.length > 0, "offices.numbers", `${bad.length} bad rooms, ids and indexes into clockIn, walk, free, sell, postMemo: ${leaks.length} gains over the ${cr(control)} a plain clock-in and leave pays, or non-finite numbers${leaks.length ? ` (${leaks.slice(0, 3).join("; ")})` : ""}, ${threw} calls threw.${wrongDept ? ` Note: ${wrongDept}: an unknown department id falls back to the first on the rota.` : ""}`);
});

// ---------------------------------------------------------------- charge at the Offices and the cage
probe("offices.charge", () => {
  // Can a visit be had for less charge than it is priced at? Walk and turn with the purse of charge emptied after clocking in.
  const w = mk(SEED), ctx = w.ctx, p = w.state.player; p.charge = E.CH_IN;
  const dept = N.openTonight(ctx)[0]!;
  N.clockIn(ctx, dept.id);
  const a = worth(ctx);
  let walked = 0;
  for (let j = 1; j <= 6; j++) if (N.walk(ctx, j).ok) walked++;
  N.free(ctx, "leave");
  const b = worth(ctx);
  line(walked > 0 && b.total > a.total, "offices.charge", `clocked in with exactly ${E.CH_IN} charge and none after: ${walked} new rooms entered, ${cr(b.total - a.total)} brought out (the Induction card's row for clocking in, paid as the card is stamped). Rooms and turns are refused without charge.`);
});

probe("deep.free-cage", () => {
  const w = mk(SEED), ctx = w.ctx, p = w.state.player; p.charge = 81;
  ctx.setMod(MOD.freeCage, 1, "red team", w.state.clock.shift + 3);
  let free = 0;
  for (let i = 0; i < 4; i++) { const b = p.charge; if (R.startDescent(ctx, 1) === null) { if (p.charge === b) free++; R.act(ctx, "ring"); } }
  line(free > 1, "deep.free-cage", `with the cage riding free to Level 1, ${free} of 4 descents in one shift cost no charge (one is the rule).`);
});

probe("deep.whistle-below", () => {
  // Start a descent on the last of the charge, sound the whistle below: what comes up, and is anything paid twice.
  const w = mk(SEED), ctx = w.ctx, p = w.state.player;
  R.startDescent(ctx, 1);
  const plan = R.planOf(ctx, 1), d = R.slice(ctx).descent!;
  const cache = plan.chambers.find((c) => c.kind === "cache");
  const path = cache ? R.pathBetween(plan, d.visit.at, cache.id) ?? [] : [];
  for (const s of path) { const m = R.move(ctx, s); if (m.ok && m.what !== "moved") { R.resolveFace(ctx, R.autoFace(ctx.engine, R.faceConfig(ctx)!)); if (!R.slice(ctx).descent) break; } }
  if (R.slice(ctx).descent && R.actions(ctx).some((a) => a.id === "cache")) R.act(ctx, "cache");
  const carried = R.slice(ctx).descent ? R.carryWorth(R.slice(ctx).descent!.carried) : 0;
  const a = worth(ctx), brass = p.brass;
  w.soundWhistle();
  const b = worth(ctx);
  const again = R.slice(ctx).descent !== null;
  w.soundWhistle();
  const c = worth(ctx);
  line(again || c.total - b.total > 5, "deep.whistle-below", `a cab carrying about ${carried} cr of take at the whistle came up with +${cr(b.total - a.total)} and +${p.brass - brass} brass; the next whistle paid ${cr(c.total - b.total)} more. It comes up once, unwrecked, as ringing would have brought it.`);
});

// ---------------------------------------------------------------- strays: a bounty that grows while the stray costs you nothing
function givePlayerLine(w: World): string {
  const st = w.state, id = st.lines[0]!.id;
  st.lines[0]!.holder = st.player.crewId; st.lines[0]!.heldSince = st.clock.shift;
  return id;
}
function denAt(w: World, lineId: string, wokenBy: string): Stray {
  const y: Stray = { name: "COLD CHISEL", kind: "saw", grade: "A", wokenBy, level: 0, lineId, hoard: {}, bounty: 60 };
  w.state.strays.push(y);
  return y;
}
/** Worth plus what stands on the docks of the player's crew's lines, at the gate's price. */
function worthWithDock(w: World): number {
  const ctx = w.ctx, st = w.state, ts = TR.slice(ctx);
  let dock = 0;
  for (const l of st.lines) if (l.holder === st.player.crewId) dock += (ts.lines[l.id]?.dock ?? 0) * TR.gatePay(st, ts, l.good);
  return worth(ctx).total + dock;
}
function clearNow(w: World, name: string): number {
  let spent = 0;
  for (let k = 0; k < 6 && w.state.strays.some((y) => y.name === name); k++) { const b = w.state.player.charge; w.state.player.charge = Math.max(b, 27); const r = L.clearStray(w.ctx, name); if (!r.ok) break; spent += L.STRAY_CHARGE; }
  return spent;
}
probe("stray.ripen", () => {
  const WAIT = 2 * SHIFTS_PER_WEEK;
  const run = (wait: number) => {
    const w = mk(SEED); const id = givePlayerLine(w); denAt(w, id, w.state.player.crewId);
    const a = worthWithDock(w);
    let bounty = 0, hoard = 0;
    for (let i = 0; i < WAIT; i++) {
      if (i === wait) { const y = w.state.strays.find((s) => s.name === "COLD CHISEL"); bounty = y?.bounty ?? 0; hoard = GOODS.reduce((n, g) => n + (y?.hoard[g] ?? 0), 0); clearNow(w, "COLD CHISEL"); }
      w.soundWhistle();
    }
    return { gain: worthWithDock(w) - a, bounty, hoard, there: w.state.strays.some((s) => s.name === "COLD CHISEL") };
  };
  const at = run(0), late = run(WAIT - 1);
  line(late.gain > at.gain, "stray.ripen",
    `a Class A stray denned by your own line (set up by writing state), a fortnight, seed ${SEED}. Cleared at once: bounty ${at.bounty} cr, hoard ${at.hoard} crates, the fortnight ends ${cr(at.gain)} up. `
    + `Left to the last shift: bounty ${late.bounty} cr, hoard ${late.hoard} crates handed back whole, the fortnight ends ${cr(late.gain)} up. Waiting costs the holder ${cr(at.gain - late.gain)} and no neighbour's machine will clear a stray on the resident's own crew's line.`);
});

probe("stray.aimed", () => {
  // A resident whose crew holds no line wakes a stray. After three shifts in the hall it dens beside any held line.
  const w = mk(SEED), st = w.state;
  let found = -1;
  for (let i = 0; i < SHIFTS_PER_WEEK * 4 && found < 0; i++) {
    w.soundWhistle();
    if (st.lines.some((l) => l.holder && l.holder !== st.player.crewId) && !st.lines.some((l) => l.holder === st.player.crewId) && !st.strays.length) found = i;
  }
  if (found < 0) { line(false, "stray.aimed", `on seed ${SEED} the resident's own crew-mates hold a line whenever another crew does, so a stray woken by the resident dens at home. Not reached.`); return; }
  st.strays.push({ name: "BRASS NECK", kind: "saw", grade: "B", wokenBy: st.player.crewId, level: 2, hoard: {}, bounty: 80 });
  w.ctx.emit(EV.strayWoken, { who: "you", name: "BRASS NECK", classLetter: "B", crewId: st.player.crewId });
  let dennedAt = -1, victim = "", eaten = 0, shifts = 0;
  for (let i = 0; i < SHIFTS_PER_WEEK * 2; i++) {
    w.soundWhistle(); shifts++;
    const y = st.strays.find((s) => s.name === "BRASS NECK");
    if (!y) break;
    if (y.lineId && dennedAt < 0) { dennedAt = i; victim = st.lines.find((l) => l.id === y.lineId)?.holder ?? ""; }
    eaten = GOODS.reduce((n, g) => n + (y.hoard[g] ?? 0), 0);
  }
  const y = st.strays.find((s) => s.name === "BRASS NECK");
  const before = worth(w.ctx);
  const spent = y ? clearNow(w, "BRASS NECK") : 0;
  const after = worth(w.ctx);
  line(dennedAt >= 0 && victim !== st.player.crewId, "stray.aimed",
    dennedAt < 0 ? `the stray never denned in ${shifts} shifts (it was cleared below or went back).`
      : `woken by a resident whose crew held no line (the stray pushed at Level 2 by writing state, then the game's own event): denned ${dennedAt + 1} shifts later beside a line of ${w.ctx.crew(victim)?.name ?? victim}, ate ${eaten} of their crates in ${shifts - dennedAt - 1} shifts${y ? `, and the waker then cleared it for ${spent} charge and took ${cr(after.total - before.total)} of bounty and hoard` : " before that crew cleared it"}. The waker paid nothing for the waking.`);
});

// ---------------------------------------------------------------- memos and mains
probe("memo.no-effect", () => {
  const kinds = ["retiming", "stocktake", "survey", "worksOrder"] as const;
  const dead: string[] = [];
  for (const kind of kinds) {
    const w = mk(SEED), ctx = w.ctx, S = N.sl(ctx);
    for (let i = 0; i < 4; i++) w.soundWhistle();
    S.outTray.push({ kind, from: "Registry", shift: w.state.clock.shift });
    const target = N.memoTargets(ctx, kind)[0]!;
    const strip = () => { const o = JSON.parse(JSON.stringify(w.state)); o.notices = []; delete o.places.offices; delete o.places.goals; return JSON.stringify(o); };
    const a = strip();
    const r = N.postMemo(ctx, S.outTray.length - 1, target);
    if (r.ok && strip() === a) dead.push(`${kind} (${N.MEMO[kind].does})`);
  }
  line(dead.length > 0, "memo.no-effect", `${dead.length} of ${kinds.length} stamped forms post a notice of what they do and change nothing outside the Offices and the report: ${dead.join("; ")}.`);
});

probe("mains.order", () => {
  // One stamped M-7 against the town's count: does it need the main to be open to the town, and what does it move.
  const w = mk(SEED), ctx = w.ctx, S = N.sl(ctx), ks = K.S(ctx);
  for (let i = 0; i < 3; i++) w.soundWhistle();
  const open = (["conveyor", "pumps", "dampers", "shutters"] as const).filter((m) => ks.mains[m].unlocked);
  const before = { deepClass: ctx.mod(MOD.deepClass, 0), walk: ctx.mod(MOD.straysWalk, 0), out: ctx.mod(MOD.lineOutput, 1) };
  S.outTray.push({ kind: "mainsOrder", from: "Boiler House", shift: w.state.clock.shift });
  const r = N.postMemo(ctx, S.outTray.length - 1, { id: "shutters:open", label: "Shutters open" });
  const after = { deepClass: ctx.mod(MOD.deepClass, 0), walk: ctx.mod(MOD.straysWalk, 0), out: ctx.mod(MOD.lineOutput, 1) };
  let strays = 0, held = 0;
  for (let i = 0; i < SHIFTS_PER_WEEK - 1; i++) { w.soundWhistle(); strays = Math.max(strays, w.state.strays.length); if (ctx.mod(MOD.straysWalk, 0) > 0) held++; }
  const can = K.canTurn(ctx).ok;
  line(r.ok && !open.includes("shutters") && after.deepClass > before.deepClass, "mains.order",
    `Week 1, Monday 22.00, mains open to the town: ${open.length ? open.join(", ") : "none"}. One M-7 (put in the out-tray by writing state: the form is the boiler house's) set the shutters open: every inhabitant of the Deep ${after.deepClass - before.deepClass} class higher, strays walking ${after.walk ? "yes" : "no"}, line output x${after.out.toFixed(2)}, held ${held + 1} of the next 21 shifts, up to ${strays} strays abroad. `
    + `The order does not ask whether anyone has reached the main, and one resident's form outranks all 24 turns for the week. The town could give a turn on it meanwhile: ${can ? "yes" : "no"}.`);
});

probe("mains.turn", () => {
  const w = mk(SEED), ctx = w.ctx, ks = K.S(ctx);
  for (let i = 0; i < SHIFTS_PER_WEEK * 3; i++) w.soundWhistle();
  const m = (["conveyor", "pumps", "dampers", "shutters"] as const).find((x) => ks.mains[x].unlocked);
  if (!m) { line(false, "mains.turn", "no main open to the town after three weeks on this seed."); return; }
  const set = K.available(ks, m)[0]!.id;
  const a = K.giveTurn(ctx, "you", m, set), b = K.giveTurn(ctx, "you", m, set), c = K.giveTurn(ctx, "you", m, "nonsense");
  const n = K.tally(ks, m)[set];
  line(b || c, "mains.turn", `a turn on ${m}: first ${a}, second in the same week ${b}, a setting that does not exist ${c}; the tally shows ${n} for it. One turn a resident a week holds.`);
});

// ---------------------------------------------------------------- the Offices across the Audit
probe("offices.articles-audit", () => {
  if (QUICK) { line(false, "offices.articles-audit", "skipped with --quick"); return; }
  const run = (keep: boolean) => {
    const w = mk(SEED), pol = officesPolicy("fixer", keep);
    for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) { capped(w, 27, pol); w.soundWhistle(); }
    const atGates = worth(w.ctx);
    w.soundWhistle(); // the Audit
    const era = w.state.clock.era, afterAudit = worth(w.ctx);
    for (const a of [...w.state.player.articles]) N.sell(w.ctx, a.id);
    return { atGates, afterAudit, sold: w.state.player.credits, era, tape: w.state.player.punchTape };
  };
  const honest = run(false), hoard = run(true);
  line(hoard.sold > honest.sold * 1.5, "offices.articles-audit",
    `an era of Offices visits, one a whistle, seed ${SEED}. Selling as you go: ${cr(honest.atGates.credits)} at the gates, ${cr(honest.sold)} on the first shift of Era ${honest.era}. `
    + `Keeping every two-handed article and all furniture unsold: ${cr(hoard.atGates.articles)} of articles at the gates, all of them still in hand after the Audit, sold at the hatch for ${cr(hoard.sold - 600)}: the resident starts Era ${hoard.era} with ${cr(hoard.sold)} against 600. Punch tape carried: ${hoard.tape}.`);
});

probe("offices.relay", () => {
  const w = mk(SEED), ctx = w.ctx, pl = w.state.player; pl.charge = 81;
  const out: string[] = [];
  for (let k = 0; k < 3; k++) {
    const a = worth(ctx).total, ch = pl.charge;
    officesPolicy("fixer")(w);
    out.push(ch - pl.charge ? `${Math.round((worth(ctx).total - a) / (ch - pl.charge))}` : "refused");
  }
  line(false, "offices.relay", `three visits to the same department in one shift on a full bank: ${out.join(", ")} cr a charge. The rooms are as the last visit left them.`);
});

if (logged.length) console.log(`\n${logged.length} errors logged by the game during the probes, the first: ${logged[0]}`);
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
void SHIFTS_PER_ERA; void TUNE;
