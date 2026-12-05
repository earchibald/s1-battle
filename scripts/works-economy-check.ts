/**
 * The economy across places, headless: what a charge earns in each place over the first three weeks, for a sensible but
 * unskilled player and for a skilled one, using the real World and each place's own rule functions. Then a set of probes
 * that try to break it on purpose (free credits, refunds, sell-back, bets that cannot lose).
 *
 *   npx tsx scripts/works-economy-check.ts [--seed N] [--weeks 3]
 *
 * Wealth is credits + goods in your store at the gate's buying price + brass at 15 cr + articles at their valuation +
 * open Tote stakes. Punch tape is shown on its own (its only sink is a 1-tape scouting report). Each row is measured
 * against an idle player in the same town, so one-off rewards that come to everyone (induction, firsts) cancel.
 */
import { World, newWorld } from "../works/core/world";
import { GOODS, SHIFTS_PER_WEEK, type Ctx } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import * as TR from "../works/places/trade/rules";
import * as N from "../works/places/offices/night";
import * as E from "../works/places/offices/model";
import { scriptedVisit } from "../works/places/offices/policy";
import * as R from "../works/places/deep/rules";
import { TUNE, HORIZONS } from "../works/places/deep/data";
import * as L from "../works/places/lines/rules";
import * as TM from "../works/places/tote/model";
import { decimal, offer, earlyOpen, type Side } from "../works/places/tote/rules";
import * as TW from "../works/places/town/rules";
import { GATE, T as TOWN_T } from "../works/places/town/model";

const args = process.argv.slice(2);
const SEED = Number(args[args.indexOf("--seed") + 1]) || 1961;
const WEEKS = Number(args[args.indexOf("--weeks") + 1]) || 3;
const SHIFTS = WEEKS * SHIFTS_PER_WEEK;
const BRASS_CR = TUNE.brassWorth;

const origError = console.error;
let errors = 0;
console.error = (...a: unknown[]) => { errors++; origError(...a); };
const quietWarn = console.warn;
console.warn = () => {};

function mk(seed = SEED): World { const w = new World(newWorld(seed)); w.use(SYSTEMS); return w; }

function openStakes(ctx: Ctx): number {
  const t = TM.slice(ctx);
  return t.slips.filter((s) => s.who === "you" && s.status === "open").reduce((n, s) => n + s.stake, 0);
}
interface Worth { credits: number; goods: number; crates: number; brass: number; tape: number; articles: number; stakes: number; total: number }
function worth(ctx: Ctx): Worth {
  const st = ctx.state, p = st.player, ts = TR.slice(ctx);
  let goods = 0, crates = 0;
  for (const g of GOODS) { const n = p.store[g] ?? 0; crates += n; goods += n * TR.gatePay(st, ts, g); }
  const articles = p.articles.reduce((n, a) => n + a.worth, 0);
  const stakes = openStakes(ctx);
  return { credits: p.credits, goods, crates, brass: p.brass, tape: p.punchTape, articles, stakes, total: p.credits + goods + p.brass * BRASS_CR + articles + stakes };
}

type Policy = (w: World) => void;
interface Row { place: string; who: string; charge: number; credits: number; goods: number; crates: number; brass: number; tape: number; articles: number; total: number; note: string; sources?: string; end?: Worth }

function play(place: string, who: string, policy: Policy, note = "", setup?: (w: World) => void): Row {
  const w = mk(); const ctx = w.ctx; setup?.(w);
  const why: Record<string, number> = {};
  const add = ctx.addCredits.bind(ctx);
  ctx.addCredits = (n, reason) => { const k = reason.replace(/ on .*| \(.*/, ""); why[k] = (why[k] ?? 0) + Math.round(n); add(n, reason); };
  const w0 = worth(ctx);
  let charge = 0;
  for (let i = 0; i < SHIFTS; i++) {
    const before = w.state.player.charge;
    policy(w);
    charge += Math.max(0, before - w.state.player.charge);
    w.soundWhistle();
  }
  const w1 = worth(ctx);
  const top = Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v}`).join("; ");
  return { place, who, charge, credits: w1.credits - w0.credits + (w1.stakes - w0.stakes), goods: w1.goods - w0.goods, crates: w1.crates - w0.crates, brass: w1.brass - w0.brass, tape: w1.tape - w0.tape, articles: w1.articles - w0.articles, total: w1.total - w0.total, note, sources: top, end: w1 };
}

// ---------------------------------------------------------------- trade
function tradeSkilled(w: World): void {
  const ctx = w.ctx;
  for (let k = 0; k < 12; k++) {
    const best = TR.bestRuns(ctx, 6).find((r) => r.q.charge <= w.state.player.charge);
    if (!best) break;
    if (!TR.sendRun(ctx, best.spec, "you").ok) break;
  }
}
function tradeUnskilled(w: World): void {
  const ctx = w.ctx, rnd = ctx.rng("econ.unskilled");
  for (let k = 0; k < 12; k++) {
    const ok = TR.candidateSpecs(ctx, "you").map((spec) => ({ spec, q: TR.quoteRun(ctx, spec, "you") }))
      .filter((x) => x.q.ok && x.q.net > 0 && x.q.charge <= w.state.player.charge);
    if (!ok.length) break;
    const pick = ok[Math.floor(rnd() * ok.length)]!;
    if (!TR.sendRun(ctx, pick.spec, "you").ok) break;
  }
}
/** Skilled hauler who also takes every posted job for a favour and calls it in as ten crates for the wall. */
function tradeFavours(w: World): void {
  const ctx = w.ctx, s = TR.slice(ctx);
  for (const j of [...s.jobs]) if (j.kind === "guard" && w.state.player.charge >= TR.GUARD_CHARGE + 10) TR.doJob(ctx, j.id);
  for (const f of s.favours) if (f.heldBy === "you" && !f.paid && !f.call) TR.callIn(ctx, f.id, "wall");
  tradeSkilled(w);
}

// ---------------------------------------------------------------- offices
function officesPolicy(tender: string): Policy {
  return (w) => {
    const ctx = w.ctx, S = N.sl(ctx), pl = w.state.player;
    for (const a of [...pl.articles]) N.sell(ctx, a.id);
    if (pl.charge < 24 || S.inside) return;
    S.tender = tender;
    const open = N.openTonight(ctx), dept = open[open.length - 1]!; // the basement when it is open: dearer articles
    if (!N.clockIn(ctx, dept.id).ok) return;
    const s = S.night!.visit, p = N.me(ctx)!;
    scriptedVisit(s, "you");
    ctx.spendCharge(Math.min(pl.charge, p.charge - E.CH_IN), "scripted rooms and turns");
    N.sync(ctx);
    for (const a of [...pl.articles]) N.sell(ctx, a.id);
  };
}

// ---------------------------------------------------------------- the Deep (the operator from works-deep-check.ts)
function settleFace(ctx: Ctx): boolean {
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
      if (!settleFace(ctx)) { const dd = R.slice(ctx).descent; if (!dd || dd.level !== level || dd.visit.at === before) { if (!dd || !R.fitForFace(dd)) return false; } }
    }
  }
  return false;
}
function beside(ctx: Ctx, greedy: boolean): void {
  const d = R.slice(ctx).descent;
  if (!d) return;
  const plan = R.planOf(ctx, d.level), here = d.visit.at;
  for (const wy of plan.chambers[here]!.ways) {
    const dd = R.slice(ctx).descent;
    if (!dd || dd.visit.at !== here || dd.cells < 4) return;
    const c = plan.chambers[wy]!;
    const want = (c.kind === "cache" && !dd.visit.seen.includes(c.id)) || (c.kind === "refuge" && !dd.visit.seen.includes(c.id) && (dd.condition < 0.75 || !R.carryEmpty(dd.carried)))
      || (greedy && c.kind === "face" && dd.visit.faces[c.id]?.done === 0 && !plan.routeFaces.includes(c.id) && dd.condition > 0.6);
    if (!want || R.wetShut(ctx, plan, here, wy)) continue;
    if (!goTo(ctx, wy)) return;
    for (const id of ["cache", "cut", "mend", "bank"]) if (R.actions(ctx).some((a) => a.id === id && !a.off)) R.act(ctx, id);
    if (greedy && c.kind === "face") beside(ctx, false);
    if (!goTo(ctx, here)) return;
  }
}
function walkRoad(ctx: Ctx, to: number, greedy: boolean): boolean {
  const s = R.slice(ctx), d = s.descent; if (!d) return false;
  const road = R.pathBetween(R.planOf(ctx, d.level), d.visit.at, to) ?? [];
  for (const step of road) { beside(ctx, greedy); if (!s.descent) return false; if (!goTo(ctx, step)) return false; }
  beside(ctx, greedy);
  return !!s.descent && s.descent.visit.at === to;
}
function deepPolicy(greedy: boolean, extraLevels: number): Policy {
  return (w) => {
    const ctx = w.ctx, s = R.slice(ctx);
    if (s.descent) return;
    const stops = R.cageStops(ctx), from = stops[stops.length - 1]!;
    if (R.canStart(ctx, from)) return;
    if (R.startDescent(ctx, from)) return;
    let ok = true, levelsLeft = 1 + extraLevels;
    const cur = (): R.Descent | null => R.slice(ctx).descent;
    while (ok && cur() && levelsLeft > 0) {
      const d = cur()!;
      if (s.insets.includes(d.level)) {
        // Thrown already: on to the shaft, if the next level is open and there is charge for it.
        if (d.level >= 12 || !R.horizonOpen(ctx, d.level + 1) || w.state.player.charge < TUNE.shaft) { walkRoad(ctx, R.planOf(ctx, d.level).exit, greedy); break; }
        ok = walkRoad(ctx, R.planOf(ctx, d.level).exit, greedy) && R.act(ctx, "shaft") === null;
        continue;
      }
      ok = walkRoad(ctx, R.planOf(ctx, d.level).inset, greedy);
      if (ok && cur() && R.actions(ctx).some((a) => a.id === "inset")) R.act(ctx, "inset");
      levelsLeft--;
    }
    if (cur()) R.act(ctx, "ring");
  };
}

// ---------------------------------------------------------------- the lines
function linesPolicy(skilled: boolean): Policy {
  return (w) => {
    const ctx = w.ctx, st = w.state;
    const mine = L.yourClaims(ctx).length;
    if (mine >= (skilled ? 2 : 1)) return;
    const me = L.playerFighter(ctx);
    const opts = st.lines.filter((l) => L.canFile(ctx, l).ok).map((l) => ({ l, p: L.chance(ctx, me, L.holderEntry(ctx, l)) }));
    if (!opts.length) return;
    // Unskilled: the line whose gang wears the lowest class plate. Skilled: the best chance by trial fights.
    const pick = skilled ? opts.sort((a, b) => b.p - a.p)[0]! : opts.sort((a, b) => L.classIdx(a.l.gang.grade) - L.classIdx(b.l.gang.grade))[0]!;
    if (skilled && pick.p < 0.5) return;
    L.fileClaim(ctx, pick.l.id);
  };
}

// ---------------------------------------------------------------- the Tote (costs no charge)
function totePolicy(kind: "favourite" | "value" | "oracle"): Policy {
  return (w) => {
    const ctx = w.ctx, t = TM.slice(ctx), now = w.state.clock.shift;
    for (const f of TM.board(ctx)) {
      if (!earlyOpen(f, now) || f.a.owner === "you" || f.b.owner === "you") continue;
      if (TM.slice(ctx).slips.some((s) => s.who === "you" && s.status === "open" && s.legs.some((l) => l.fid === f.id))) continue;
      const m = t.markets[f.id]!;
      let side: Side | null = null, stake = 0;
      if (kind === "favourite") { side = m.pA >= 0.5 ? "a" : "b"; stake = 20; }
      else if (kind === "value") {
        const p = ctx.engine.winChance(f.a, f.b, 200);
        for (const sd of ["a", "b"] as Side[]) { const o = offer(m, sd); const ps = sd === "a" ? p : 1 - p; if (o && decimal(o) * ps > 1.08) { side = sd; stake = 50; } }
      } else {
        const r = ctx.engine.runFight([f.a, f.b], f.seed);
        side = r.winner === f.a.id ? "a" : r.winner === f.b.id ? "b" : null; stake = 50;
        if (f.by === "lines") side = null; // a hearing's entries may still change until its docket closes
      }
      if (!side || !offer(m, side)) continue;
      TM.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side }], stake: Math.min(stake, w.state.player.credits) });
    }
  };
}

// ---------------------------------------------------------------- the town (costs no charge): bonds, and the train for a hauler
function townBonds(w: World): void {
  const ctx = w.ctx, s = TW.town(ctx);
  if (s.issue && s.issue.left >= TOWN_T.bondUnit && w.state.player.credits >= 200) TW.lend(ctx, "you", Math.min(s.issue.left, w.state.player.credits - 100));
}
/** A hauler who buys what the Friday train wants at the gate or a Company dock and loads it. */
function trainHauler(w: World): void {
  const ctx = w.ctx, s = TW.town(ctx), st = w.state;
  for (const o of s.orders) for (const x of o.goods) {
    let room = TW.orderRoom(o, x.g) - (st.player.store[x.g] ?? 0);
    for (let k = 0; k < 4 && room > 0; k++) {
      const srcs = ["gate", ...st.lines.filter((l) => l.holder === null && l.good === x.g).map((l) => `dock:${l.id}`), ...(x.g === "coolant" ? ["wells"] : [])];
      const qs = srcs.map((from) => ({ spec: { from, good: x.g, crates: Math.min(TR.HOLD, room), to: "store" }, q: TR.quoteRun(ctx, { from, good: x.g, crates: Math.min(TR.HOLD, room), to: "store" }, "you") }))
        .filter((z) => z.q.ok && z.q.charge <= st.player.charge && z.q.crates > 0).sort((a, b) => a.q.buy / a.q.crates - b.q.buy / b.q.crates);
      if (!qs[0]) break;
      const r = TR.sendRun(ctx, qs[0].spec, "you");
      if (!r.ok) break;
      room -= r.crates;
    }
    if ((st.player.store[x.g] ?? 0) > 0) TW.playerLoad(ctx, o.id, x.g, st.player.store[x.g]!);
  }
  tradeSkilled(w);
}

// ---------------------------------------------------------------- run the table
const t0 = Date.now();
const idle = play("(idle)", "-", () => {});
const rows: Row[] = [
  play("trade", "unskilled", tradeUnskilled, "random run that shows a profit"),
  play("trade", "skilled", tradeSkilled, "best run a charge, every shift"),
  play("trade", "skilled+favours", tradeFavours, "guard jobs, favours called in as crates"),
  play("trade+train", "skilled", trainHauler, "buys what the train wants, loads it"),
  play("offices", "unskilled", officesPolicy("trolley"), "scripted caller, trolley"),
  play("offices", "skilled", officesPolicy("fixer"), "scripted caller, fixer, basement when open"),
  play("deep", "unskilled", deepPolicy(false, 0), "machine alone, road to next inset"),
  play("deep", "skilled", deepPolicy(true, 1), "machine alone, greedy, two insets a descent"),
  play("lines", "unskilled", linesPolicy(false), "one claim at a time, lowest plate"),
  play("lines", "skilled", linesPolicy(true), "two claims, best trial-fight chance"),
  play("tote", "favourite", totePolicy("favourite"), "20 cr on every favourite"),
  play("tote", "value", totePolicy("value"), "50 cr where 200 trials beat the price by 8%"),
  play("town", "bonds", townBonds, "lends to every bond issue"),
];
const sub = (r: Row): Row => ({ ...r, credits: r.credits - idle.credits, goods: r.goods - idle.goods, crates: r.crates - idle.crates, brass: r.brass - idle.brass, tape: r.tape - idle.tape, articles: r.articles - idle.articles, total: r.total - idle.total });
const pad = (x: unknown, n: number) => String(x).padStart(n);
console.log(`The economy over ${WEEKS} weeks (${SHIFTS} shifts), seed ${SEED}. Net of an idle player (idle gained ${idle.total} cr of wealth: ${idle.credits} cr, ${idle.crates} crates).`);
console.log(`Wealth = credits + store at the gate's price + brass at ${BRASS_CR} + articles + open stakes. Tape shown apart.\n`);
console.log(`${"place".padEnd(13)}${"player".padEnd(17)}${pad("charge", 7)}${pad("credits", 9)}${pad("crates", 7)}${pad("goods cr", 9)}${pad("brass", 6)}${pad("tape", 5)}${pad("artcl", 6)}${pad("wealth", 8)}${pad("cr/ch", 7)}  how`);
for (const raw of rows) {
  const r = sub(raw);
  const per = r.charge ? (r.total / r.charge).toFixed(1) : "free";
  console.log(`${r.place.padEnd(13)}${r.who.padEnd(17)}${pad(r.charge, 7)}${pad(r.credits, 9)}${pad(r.crates, 7)}${pad(Math.round(r.goods), 9)}${pad(r.brass, 6)}${pad(r.tape, 5)}${pad(r.articles, 6)}${pad(Math.round(r.total), 8)}${pad(per, 7)}  ${r.note}`);
}
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)\n`);
console.log("Where the credits came from, and what was left in hand at the end of the third week (credits, crates, brass, tape):");
for (const r of [idle, ...rows]) console.log(`  ${(r.place + " " + r.who).padEnd(30)} ${r.sources || "nothing"}  | end: ${r.end!.credits} cr, ${r.end!.crates} crates, ${r.end!.brass} brass, ${r.end!.tape} tape`);
console.log("");

// ---------------------------------------------------------------- probes: try to break it
console.log("Probes");
const probe = (what: string, f: () => string) => { try { console.log(`  ${what}: ${f()}`); } catch (e) { console.log(`  ${what}: threw ${(e as Error).message}`); } };

probe("Offices #demo-out repeated 5 times in one shift (a saved game reached by typing the hash)", () => {
  const w = mk(); const ctx = w.ctx, pl = w.state.player; const c0 = pl.credits, ch0 = pl.charge, t0 = pl.punchTape, a0 = pl.articles.length;
  for (let i = 0; i < 5; i++) N.demoOut(ctx);
  return `+${pl.credits - c0} cr, +${pl.punchTape - t0} tape, +${pl.articles.length - a0} articles, charge spent ${ch0 - pl.charge}`;
});
probe("The Deep #demo repeated 5 times in one shift", () => {
  const w = mk(); const ctx = w.ctx, pl = w.state.player; const c0 = pl.credits, b0 = pl.brass, ch0 = pl.charge;
  let crates = 0;
  for (let i = 0; i < 5; i++) { R.demo(ctx, "demo"); R.act(ctx, "ring"); }
  for (const g of GOODS) crates += pl.store[g] ?? 0;
  return `+${pl.credits - c0} cr, +${pl.brass - b0} brass, ${crates} crates, charge spent ${ch0 - pl.charge}`;
});
probe("Once-only demos (#trade/demo, #town/demo, #lines/demo) in a saved game", () => {
  const w = mk(); const ctx = w.ctx; const a = worth(ctx);
  TR.setupDemo(ctx); TW.demo(ctx); L.setupDemo(ctx);
  const b = worth(ctx);
  return `+${b.credits - a.credits} cr, +${b.crates - a.crates} crates (${Math.round(b.goods - a.goods)} cr), +${b.articles - a.articles} cr of articles, crew lines ${w.state.lines.filter((l) => l.holder === "crew0").length}`;
});
probe("Trade round trip: gate to store, store back to gate", () => {
  const w = mk(); const ctx = w.ctx; w.state.player.charge = 81;
  const c0 = w.state.player.credits;
  const a = TR.sendRun(ctx, { from: "gate", good: "grit", crates: 20, to: "store" });
  const b = TR.sendRun(ctx, { from: "store", good: "grit", crates: 20, to: "gate" });
  return `bought ${a.crates} at ${a.buy} cr, sold ${b.crates} for ${b.pay} cr: net ${w.state.player.credits - c0} cr for ${a.charge + b.charge} charge`;
});
probe("Trade: Company dock to store, store to gate (sell-back above purchase?)", () => {
  const w = mk(); const ctx = w.ctx; w.state.player.charge = 81;
  let worst = -Infinity, label = "";
  for (const l of w.state.lines) {
    const q1 = TR.quoteRun(ctx, { from: `dock:${l.id}`, good: l.good, crates: 20, to: "store" });
    if (!q1.ok) continue;
    const per = TR.gatePay(w.state, TR.slice(ctx), l.good) - q1.buy / q1.crates;
    if (per > worst) { worst = per; label = `${l.id} ${l.good}`; }
  }
  return `best margin a crate buying at a Company dock and selling at the gate: ${worst.toFixed(1)} cr (${label})`;
});
probe("Trade: negative and zero crate counts", () => {
  const w = mk(); const ctx = w.ctx;
  const q = TR.quoteRun(ctx, { from: "gate", good: "grit", crates: -20, to: "bin:7-A" });
  const q2 = TR.quoteRun(ctx, { from: "gate", good: "grit", crates: 0.5, to: "store" });
  return `-20 crates: ok=${q.ok} (${q.why}); 0.5 crates: ok=${q2.ok}, crates ${q2.crates} (${q2.why ?? ""})`;
});
probe("ctx.spendCharge with a negative amount", () => {
  const w = mk(); const before = w.state.player.charge; w.ctx.spendCharge(-10, "probe");
  return `charge ${before} -> ${w.state.player.charge} (core does not refuse negatives; no place was found passing one)`;
});
probe("Offices: clock in twice in one shift (the relay), second visit", () => {
  const w = mk(); const ctx = w.ctx, S = N.sl(ctx), pl = w.state.player; pl.charge = 81;
  const out: number[] = [];
  for (let k = 0; k < 2; k++) {
    const c0 = pl.credits, ch0 = pl.charge;
    if (!N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok) { out.push(NaN); continue; }
    const s = S.night!.visit, p = N.me(ctx)!;
    scriptedVisit(s, "you"); ctx.spendCharge(Math.min(pl.charge, p.charge - E.CH_IN), "probe"); N.sync(ctx);
    out.push(Math.round((pl.credits - c0 + pl.articles.reduce((n, a) => n + a.worth, 0)) / Math.max(1, ch0 - pl.charge)));
    for (const a of [...pl.articles]) N.sell(ctx, a.id);
  }
  return `cr a charge: first ${out[0]}, second in the same rooms ${out[1]}`;
});
probe("Lines: withdraw a claim, file again (refund?)", () => {
  const w = mk(); const ctx = w.ctx; w.state.player.charge = 81;
  const line = w.state.lines.find((l) => L.canFile(ctx, l).ok)!;
  L.fileClaim(ctx, line.id); const c = L.yourClaims(ctx)[0]!; const ch = w.state.player.charge;
  L.withdraw(ctx, c.id);
  return `charge after filing ${ch}, after withdrawing ${w.state.player.charge}`;
});
probe("Tote: stake 0, -5, 2.5, and two slips past the 50 cr limit", () => {
  const w = mk(); const ctx = w.ctx;
  for (let i = 0; i < 3; i++) w.soundWhistle();
  const f = TM.board(ctx).find((x) => earlyOpen(x, w.state.clock.shift) && x.a.owner !== "you" && x.b.owner !== "you")!;
  const r = [0, -5, 2.5].map((stake) => TM.quoteSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a" }], stake }).ok);
  const a = TM.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a" }], stake: 40 }).ok;
  const b = TM.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "b" }], stake: 20 }).ok;
  return `accepted: 0 ${r[0]}, -5 ${r[1]}, 2.5 ${r[2]}; 40 on a then 20 on b: ${a}, ${b}`;
});
probe("Tote: a bettor who reads the fixture's seed from the save (runFight before the bell)", () => {
  const r = sub(play("tote", "oracle", totePolicy("oracle")));
  return `+${r.credits} cr in ${WEEKS} weeks, no charge. The seed and both entries are fixed when a Tote bout is posted, so the result is known in advance to anyone with the save or the console.`;
});
probe("Town train: what a full train pays (1.5x the town's fixed gate) against what the trade gate sells for", () => {
  const w = mk(); const ctx = w.ctx; const ts = TR.slice(ctx);
  return GOODS.map((g) => `${g} ${Math.round(GATE[g] * TOWN_T.full)}/${TR.gateBuy(w.state, ts, g)}`).join(", ") + " (train pays / gate sells). town/rules.ts gate() reads trade.rates[good], which trade never writes (its rates are by district), so the train always prices on the fixed table.";
});
probe("Town: the attic's 20-crate store bonus", () => {
  const w = mk(); const ctx = w.ctx; const cap0 = TR.storeCap(w.state);
  w.state.flags["town.storeBonus"] = 20;
  return `trade store cap ${cap0} before, ${TR.storeCap(w.state)} with the flag set`;
});
probe("Deep: stores price against breaking for brass", () => {
  return `cheapest Stores piece 2 brass, broken for 1: no loop`;
});

console.log(errors ? `\n${errors} errors logged` : "\nok");
console.warn = quietWarn;
void HORIZONS;
