/**
 * Headless check of the ticket office (works/systems/progress): practicals judged from what the places record, fees,
 * forks, the book of three, the three tape readers, the flags places read, the Audit, determinism, and what a keen
 * scripted resident and the simulated town come to.
 *
 *   npx tsx scripts/works-progress-check.ts [--quick]
 */
import { readFileSync, readdirSync } from "node:fs";
import { World, newWorld } from "../works/core/world";
import { EV, MOD, TICKET } from "../works/core/keys";
import { GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type Fixture } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import * as P from "../works/systems/progress/rules";
import * as R from "../works/places/deep/rules";
import * as L from "../works/places/lines/rules";
import * as T from "../works/places/town/rules";
import * as TM from "../works/places/tote/model";
import * as N from "../works/places/offices/night";
import * as E from "../works/places/offices/model";
import { scriptedVisit } from "../works/places/offices/policy";
import { Face, floorFor, levelOf } from "../works/places/deep/face/rules";
import { playOut, skilled } from "../works/places/deep/face/operators";
import type { FaceConfig, FaceOutcome } from "../works/places/deep/face/types";

const QUICK = process.argv.includes("--quick");
let failures = 0;
const logged: string[] = [];
const origError = console.error;
console.error = (...a: unknown[]) => { logged.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack ?? ""}` : String(x))).join(" ")); };
console.warn = () => {};
function check(ok: boolean, what: string): void { if (ok) console.log(`  ok    ${what}`); else { failures++; console.log(`  FAIL  ${what}`); } }
function head(t: string): void { console.log(`\n${t}`); }

function mk(seed = 1961): World { const w = new World(newWorld(seed)); w.use(SYSTEMS); return w; }
/** Hand the player tickets as if struck (the prerequisites are the caller's business). */
function hand(w: World, ids: string[]): void {
  const s = P.slice(w.ctx);
  for (const id of ids) if (!w.state.player.tickets.includes(id)) { w.state.player.tickets.push(id); s.passed[id] = { shift: w.state.clock.shift, era: w.state.clock.era }; }
  P.sync(w.ctx);
}
const flags = (w: World) => w.state.flags;
const entry = (w: World, id: string) => { const s = P.slice(w.ctx); return s.slots[P.entered(s, id)] ?? null; };
const rich = (w: World) => { w.state.player.brass = 200; w.state.player.punchTape = 200; };

// ---------------------------------------------------------------------------------------------------------------------
head("The catalogue");
{
  for (const tr of P.OPERATOR) check(P.ladder(tr).length >= 3, `${P.trade(tr).name}: ${P.ladder(tr).length} tickets`);
  check(!P.ticket("foreman.runs.3"), "the Runs branch's third ticket (Schedules) is withdrawn, as the book has it");
  check(P.TICKETS.filter((t) => t.trade === "foreman" && t.branch === "runs").length === 2, "the Runs branch holds Same run and Conditions");
  check(P.TICKETS.every((t) => !!t.fitted || !!t.wants), "every ticket says how it works today or which place must read it");
  const viaMod = P.TICKETS.filter((t) => (t.mods ?? []).length), viaKit = P.TICKETS.filter((t) => t.kit);
  check(viaMod.length >= 3, `tickets wired through a modifier a place already reads: ${viaMod.map((t) => t.id).join(", ")}`);
  for (const tr of P.OPERATOR) check(P.ladder(tr).some((t) => t.rung === 1 && (t.fitted || t.mods || t.kit)), `${P.trade(tr).name} I works in the prototype today (${P.ladder(tr)[0]!.fitted ?? ""})`);
  check(viaKit.every((t) => t.kit!.grade && t.kit!.place), `kit issued on ${viaKit.length} tickets, each with a grade and a place`);
  check(P.TICKETS.filter((t) => t.given).map((t) => t.id).join() === "foreman.runs.1", "everyone is given Same run and nothing else");
}

// ---------------------------------------------------------------------------------------------------------------------
head("The examiner: pass and fail on the right deeds, fees paid once");
{
  const w = mk(); w.soundWhistle(); const ctx = w.ctx, p = w.state.player;
  check(p.tickets.includes("foreman.runs.1"), "Same run is on the book from the letter of engagement");
  p.brass = 10;
  check(P.enter(ctx, "lampman.1") === null && p.brass === 8, "entering for Lampman I takes its fee, 2 brass");
  check(P.enter(ctx, "lampman.1") !== null && p.brass === 8, "a second entry for the same practical is refused and costs nothing");
  check(P.enter(ctx, "lampman.2") !== null, "Lampman II wants Lampman I first");
  const good = { k: "up" as const, how: "rang", start: 1, deepest: 1, level: 1, faces: 1, seen: 10 };
  P.observe(ctx, { ...good, how: "wrecked" });
  const e = entry(w, "lampman.1")!;
  check(!p.tickets.includes("lampman.1") && e.tries === 1 && e.best!.ok.filter(Boolean).length === 3, "a wrecked machine fails the practical; the nearest attempt is kept (3 of 4)");
  P.observe(ctx, { ...good, seen: 9 });
  check(!p.tickets.includes("lampman.1") && e.tries === 2, "nine chambers fail it");
  P.observe(ctx, { ...good, start: 2, deepest: 2 });
  check(!p.tickets.includes("lampman.1"), "a descent on Level 2 fails it");
  const tries = e.tries;
  P.observe(ctx, { ...good, byHand: false });
  check(e.tries === tries && !p.tickets.includes("lampman.1"),"a deed done at the whistle, by nobody's hand, is not judged");
  P.observe(ctx, { ...good });
  check(p.tickets.includes("lampman.1") && p.brass === 8 && P.entered(P.slice(ctx), "lampman.1") < 0, "ten chambers, a face won and the winder signalled pass it; no second fee");
  check(flags(w)[TICKET.flag("lampman.1")] === true && ctx.mod(MOD.lamp, 0) === 1, "its flag is set and the lamp bonus is in force");
  check(P.slice(ctx).book.includes("lampman") && w.state.notices.some((n) => n.text.startsWith("TICKET STRUCK. Lampman I")), "the trade goes on the book and the hooter says so");
  check(w.state.register.some((r) => r.what === "First Lampman I"), "the first in the town is entered in the Register");

  check(P.enter(ctx, "fitter.1") === null && p.brass === 6, "Fitter I entered, 2 brass");
  P.observe(ctx, { k: "up", how: "rang", start: 1, deepest: 1, faces: 2, weld: 1 });
  check(!p.tickets.includes("fitter.1"), "Fitter I fails when a weld charge is spent");
  P.observe(ctx, { k: "up", how: "rang", start: 1, deepest: 1, faces: 2, weld: 0 });
  check(p.tickets.includes("fitter.1") && w.state.player.kit.some((k) => k.id === "ticket-fitter.1" && k.registered), "two faces with the weld gun unused pass it, and the lamp room issues the patcher, Registered");

  check(P.enter(ctx, "shotfirer.1") === null && p.brass === 4, "Shot-firer I entered, 2 brass");
  P.observe(ctx, { k: "face", level: 1, pit: false });
  check(!p.tickets.includes("shotfirer.1"), "a face beaten on the floor does not pass Shot-firer I");
  check(P.withdraw(ctx, P.entered(P.slice(ctx), "shotfirer.1")) === null && p.brass === 4, "withdrawing keeps the fee with the examiner");

  hand(w, ["foreman.town.1"]);
  check(P.enter(ctx, "foreman.town.2") !== null, "with no tape, the Wall order's fee cannot be paid");
  p.punchTape = 9;
  check(P.enter(ctx, "foreman.town.2") === null && p.punchTape === 4, "the Wall order's practical is entered for 5 tape");
  P.observe(ctx, { k: "placed", crates: 5 });
  check(!p.tickets.includes("foreman.town.2"), "five crates at one visit fail it");
  P.observe(ctx, { k: "placed", crates: 6 });
  check(p.tickets.includes("foreman.town.2"), "six pass it");

  p.punchTape = 20;
  check(P.enter(ctx, "foreman.bench.1") === null, "Trials entered");
  P.observe(ctx, { k: "hearing", byHand: false, defence: true, won: true, cls: 0, line: "7-A" });
  check(!p.tickets.includes("foreman.bench.1"), "a hearing held without a bench bout since entering fails Trials");
  P.observe(ctx, { k: "trial" });
  P.observe(ctx, { k: "hearing", byHand: false, defence: true, won: false, cls: 0, line: "7-A" });
  check(!p.tickets.includes("foreman.bench.1"), "a hearing lost fails it");
  P.observe(ctx, { k: "hearing", byHand: false, defence: true, won: true, cls: 0, line: "7-A" });
  check(p.tickets.includes("foreman.bench.1"), "a bench bout by hand, then a line held at its hearing at the whistle, pass it");
  check(P.enter(ctx, "foreman.runs.2") === null, "Conditions entered (Same run is held from the start)");
  P.observe(ctx, { k: "run", crates: 20, credits: 760 });
  check(!p.tickets.includes("foreman.runs.2"), "Conditions: 20 crates for 760 cr fail it");
  P.observe(ctx, { k: "run", crates: 20, credits: 800 });
  check(p.tickets.includes("foreman.runs.2"), "Conditions: 20 crates for 800 cr pass it");
}

// ---------------------------------------------------------------------------------------------------------------------
head("A holder standing by, and sitting beside under the school");
{
  const w = mk(7); w.soundWhistle(); const ctx = w.ctx, p = w.state.player;
  p.brass = 20;
  const mara = w.state.residents.find((r) => !r.isPlayer)!;
  P.resBook(ctx, mara.id).held.push("fitter.1");
  check(P.canAsk(ctx, "fitter.1").ok, `${mara.name} holds Fitter I and can be asked to stand by`);
  check(P.askStandBy(ctx, "fitter.1") === null && flags(w)[TICKET.flag("fitter.1")] === true, "standing by puts the ticket in force for the shift");
  check(P.canAsk(ctx, "fitter.1").ok === false, "one neighbour a shift");
  P.enter(ctx, "fitter.1");
  P.observe(ctx, { k: "up", how: "rang", start: 1, deepest: 1, faces: 2, weld: 1 });
  check(!p.tickets.includes("fitter.1"), "without a school, a holder standing by eases nothing");
  w.soundWhistle();
  check(!flags(w)[TICKET.flag("fitter.1")], "the privilege goes at the whistle");
  check(P.canAsk(ctx, "fitter.1").ok === false, "each neighbour stands by once a week");
  w.state.flags["town.founded.school"] = true;
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
  check(P.askStandBy(ctx, "fitter.1") === null, "a week on, asked again");
  P.observe(ctx, { k: "up", how: "rang", start: 1, deepest: 1, faces: 2, weld: 1 });
  check(p.tickets.includes("fitter.1") && P.slice(ctx).passed["fitter.1"]?.eased === mara.name, "with the school, the holder sitting beside allows one weld charge, and the book records who sat");
}

// ---------------------------------------------------------------------------------------------------------------------
head("Forks surrender the other branch");
{
  const w = mk(); w.soundWhistle(); const ctx = w.ctx, p = w.state.player; rich(w);
  hand(w, ["lampman.1", "lampman.2", "lampman.3"]); P.setBook(ctx, "lampman", true);
  check(P.enter(ctx, "lampman.4a") === null, "Surveyor entered");
  P.observe(ctx, { k: "up", how: "rang", shafts: 1, faces: 0 });
  check(p.tickets.includes("lampman.4a") && p.kit.some((k) => k.id === "ticket-lampman.4a"), "Surveyor struck, the canary cage issued");
  const can = P.canEnter(ctx, "lampman.4b");
  check(can.ok && !!can.warn && can.warn.includes("surrenders"), `the other branch warns before entry: "${can.warn}"`);
  P.enter(ctx, "lampman.4b");
  P.observe(ctx, { k: "official", fusee: 1 });
  check(!p.tickets.includes("lampman.4b"), "Spotter fails with a fusee spent");
  P.observe(ctx, { k: "official", fusee: 0 });
  check(p.tickets.includes("lampman.4b") && !p.tickets.includes("lampman.4a"), "Spotter struck and Surveyor surrendered");
  check(!p.kit.some((k) => k.id === "ticket-lampman.4a") && !flags(w)[TICKET.flag("lampman.4a")] && flags(w)[TICKET.flag("lampman.4b")] === true, "the cage goes back and the flags follow");
  check(w.state.notices.some((n) => n.text.includes("is surrendered")), "the surrender is posted");
}

// ---------------------------------------------------------------------------------------------------------------------
head("The book carries three trades");
{
  const w = mk(); w.soundWhistle(); const ctx = w.ctx, p = w.state.player, s = P.slice(ctx);
  hand(w, ["lampman.1", "fitter.1", "shotfirer.1"]);
  for (const tr of ["lampman", "fitter", "shotfirer"] as const) P.setBook(ctx, tr, true);
  p.brass = 10;
  P.enter(ctx, "signalman.1");
  P.observe(ctx, { k: "up", how: "rang", start: 1, deepest: 1, faces: 1, banked: true, unbanked: false });
  check(p.tickets.includes("signalman.1") && !s.book.includes("signalman") && s.book.length === 3, "a ticket struck in a fourth trade is held but left at home");
  check(w.state.notices.some((n) => n.text.includes("left at home")), "the notice says so");
  check(P.setBook(ctx, "signalman", true) !== null, "a fourth trade is refused on the book");
  check(!flags(w)[TICKET.flag("signalman.1")] && !p.kit.some((k) => k.id === "ticket-signalman.1"), "a trade at home sets no flag and issues no kit");
  check(P.setBook(ctx, "fitter", false) === null && !flags(w)[TICKET.flag("fitter.1")] && !p.kit.some((k) => k.id === "ticket-fitter.1"), "leaving Fitter at home clears its flag and takes the patcher back");
  check(p.tickets.includes("fitter.1"), "the ticket itself is kept");
  check(P.setBook(ctx, "signalman", true) === null && flags(w)[TICKET.flag("signalman.1")] === true && p.kit.some((k) => k.id === "ticket-signalman.1"), "carrying Signalman sets its flag and issues the bell");
  check(P.setBook(ctx, "foreman", true) !== null && flags(w)[TICKET.flag("foreman.runs.1")] === true, "the Foreman's tickets are held beside the book and always in force");
  R.slice(ctx).descent = { id: 1 } as never;
  check(P.setBook(ctx, "lampman", false) !== null, "the book cannot be changed below");
  R.slice(ctx).descent = null;
}

// ---------------------------------------------------------------------------------------------------------------------
head("Three tape readers, the run book's order among them");
{
  const w = mk(); w.soundWhistle(); const ctx = w.ctx, s = P.slice(ctx);
  hand(w, ["foreman.bench.1", "foreman.town.1", "foreman.town.2", "foreman.deep.1"]);
  check(P.canLoad(ctx, "foreman.runs.1").ok === false, "Same run is set in the run book, not here");
  check(P.canLoad(ctx, "foreman.bench.2").ok === false, "an order whose ticket is not held cannot be loaded");
  for (const id of ["foreman.bench.1", "foreman.town.1", "foreman.town.2"]) P.loadOrder(ctx, id);
  check(s.readers.length === 3 && P.loadOrder(ctx, "foreman.deep.1") !== null, "three load; a fourth is refused");
  check(flags(w)[TICKET.order("foreman.town.2")] === true && flags(w)[TICKET.setting("foreman.town.2", "good")] === "grit", "a loaded order sets its flag and its setting's flag");
  P.setSetting(ctx, "foreman.town.2", "good", "plate");
  check(flags(w)[TICKET.setting("foreman.town.2", "good")] === "plate", "changing a setting changes the flag");
  P.setSetting(ctx, "foreman.town.2", "good", "gold");
  check(flags(w)[TICKET.setting("foreman.town.2", "good")] === "plate", "a setting off the form is ignored");
  P.unloadOrder(ctx, "foreman.town.2");
  check(!(TICKET.order("foreman.town.2") in flags(w)) && !(TICKET.setting("foreman.town.2", "good") in flags(w)), "taking it off clears both flags");
  P.loadOrder(ctx, "foreman.deep.1");
  const tr = (w.state.places.trade ??= {}) as Record<string, unknown>, had = tr.standing;
  tr.standing = { spec: {}, set: 0, sent: 0, held: "" };
  check(P.readersUsed(ctx) === 4 && P.canLoad(ctx, "foreman.town.2").ok === false, "the run book's saved run takes a reader");
  P.onWhistle(ctx);
  check(P.readersUsed(ctx) === 3 && !s.readers.includes("foreman.deep.1") && !flags(w)[TICKET.order("foreman.deep.1")], "with four turning, the last loaded comes off at the whistle");
  tr.standing = had ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
head("Trials on standing order");
{
  const w = mk(); w.soundWhistle(); const ctx = w.ctx, s = P.slice(ctx), p = w.state.player;
  hand(w, ["foreman.bench.1"]); P.loadOrder(ctx, "foreman.bench.1");
  const ran: unknown[] = []; ctx.on(EV.orderRan, (x) => ran.push(x));
  const fx: Fixture = { id: "check-claim", shift: w.state.clock.shift + 3, title: "Hearing, Line 7-A", by: "check", a: ctx.engine.company("ram", "B", { id: "gang", name: "GANGER 7A" }), b: ctx.engine.stock("saw", { id: "you-bench", name: p.bot.name, owner: "you" }), seed: 5, stake: "Line 7-A" };
  w.state.fixtures.push(fx);
  p.charge = 30;
  P.onWhistle(ctx);
  check(p.charge === 27 && ran.length === 1 && s.orderLog.length === 1, `one trial run for ${P.TRIAL_CHARGE} charge: "${s.orderLog[0]?.text.slice(0, 90)}..."`);
  P.onWhistle(ctx);
  check(ran.length === 1 && p.charge === 27, "a claim is trialled once");
  w.state.fixtures.push({ ...fx, id: "check-claim-2" });
  p.charge = 2;
  P.onWhistle(ctx);
  check(ran.length === 1 && p.charge === 2 && s.orderLog.at(-1)!.text.startsWith("Held"), "short of charge, the order holds and spends nothing");
  w.state.fixtures = w.state.fixtures.filter((f) => f.by !== "check");
}

// ---------------------------------------------------------------------------------------------------------------------
head("Tickets survive the Audit");
{
  const w = mk(42); const ctx = w.ctx, p = w.state.player, s = P.slice(ctx);
  hand(w, ["lampman.1", "fitter.1", "signalman.1", "signalman.2", "foreman.bench.1", "foreman.town.1"]);
  for (const tr of ["lampman", "fitter", "signalman"] as const) P.setBook(ctx, tr, true);
  P.loadOrder(ctx, "foreman.bench.1"); P.loadOrder(ctx, "foreman.town.1");
  let audits = 0; ctx.on(EV.audit, () => audits++);
  const before = [...p.tickets].sort().join();
  let resBefore = 0;
  while (w.state.clock.era === 1) {
    if (w.state.clock.shift === SHIFTS_PER_ERA - 1) resBefore = Object.values(s.res).reduce((a, r) => a + r.held.length, 0);
    w.soundWhistle();
  }
  w.soundWhistle();
  check(audits === 1 && w.state.clock.era === 2, "the Audit closed Era 1");
  check([...p.tickets].sort().join() === before, `the player's ${p.tickets.length} tickets are all held in Era 2`);
  check(s.book.join() === "lampman,fitter,signalman", "the book carries the same three trades");
  check(["lampman.1", "fitter.1", "signalman.2"].every((id) => flags(w)[TICKET.flag(id)] === true) && ctx.mod(MOD.lamp, 0) >= 1 && ctx.mod("deep.express.L4", 0) >= 1, "flags and modifiers are back in force after the Audit");
  check(p.kit.some((k) => k.id === "ticket-fitter.1") && p.kit.some((k) => k.id === "ticket-signalman.1"), "the issued kit is still in the locker");
  check(s.readers.length === 0 && !flags(w)[TICKET.order("foreman.bench.1")], "the tape readers are reissued empty, and their flags clear");
  check(w.state.notices.some((n) => n.text.startsWith("The ticket office at the Audit")), "the ticket office posts what stood");
  const resAfter = Object.values(s.res).reduce((a, r) => a + r.held.length, 0);
  check(resAfter >= resBefore && resBefore > 0, `the simulated residents keep theirs too (${resBefore} before, ${resAfter} after)`);
}

// ---------------------------------------------------------------------------------------------------------------------
// A scripted operator below, as the face screen would be played

const judge = { op: false };
function operatedFace(cfg: FaceConfig): FaceOutcome {
  const level = levelOf(cfg);
  const floor = cfg.firstTime ? "aisle" as const : cfg.faceFloor ?? floorFor(level, cfg.seed);
  const face = new Face({ seed: cfg.seed, player: cfg.player, units: cfg.units, tools: { ...cfg.tools }, refuge: cfg.refuge ?? (cfg.firstTime ? "A" : "B"), reachBonus: cfg.lampBonus, floor, level, ...(cfg.firstTime ? { edge: 1 } : {}) });
  playOut(face, skilled);
  return face.result([cfg.player.id, ...cfg.units.map((u) => u.id)]);
}
function settle(ctx: Ctx): boolean {
  for (let tries = 0; tries < 3; tries++) {
    const d = R.slice(ctx).descent;
    if (!d) return false;
    if (!d.pending) return true;
    if (!R.fitForFace(d)) { R.standOff(ctx); return false; }
    const cfg = R.faceConfig(ctx)!;
    R.resolveFace(ctx, judge.op ? operatedFace(cfg) : R.operatedFace(cfg, "B", P.entered(P.slice(ctx), "fitter.1") < 0));
    P.poll(ctx);
  }
  if (R.slice(ctx).descent?.pending) R.standOff(ctx);
  return !!R.slice(ctx).descent && !R.slice(ctx).descent!.pending;
}
function goTo(ctx: Ctx, target: number): boolean {
  for (let guard = 0; guard < 30; guard++) {
    const d = R.slice(ctx).descent;
    if (!d) return false;
    if (d.visit.at === target) return true;
    const plan = R.planOf(ctx, d.level);
    const path = R.pathBetween(plan, d.visit.at, target, (a, b) => !R.wetShut(ctx, plan, a, b));
    if (!path || d.cells <= 0) return false;
    const r = R.move(ctx, path[0]!);
    P.poll(ctx);
    if (!r.ok) return false;
    if (r.what !== "moved" && !settle(ctx)) return false;
  }
  return false;
}
/** One descent on Level 1 by hand: enter `seen` chambers, win `faces` faces with the weld gun left alone, bank what is carried, signal. */
function practicalDescent(ctx: Ctx, want: { seen: number; faces: number }): R.Slip | null {
  if (R.canStart(ctx, 1) || R.startDescent(ctx, 1)) return null;
  P.poll(ctx);
  for (let guard = 0; guard < 40; guard++) {
    const d = R.slice(ctx).descent;
    if (!d) break;
    const plan = R.planOf(ctx, d.level);
    if (d.visit.seen.length >= want.seen && d.facesWon >= want.faces) break;
    const dist = (id: number) => R.pathBetween(plan, d.visit.at, id, (a, b) => !R.wetShut(ctx, plan, a, b))?.length ?? 99;
    const toBank = Math.min(...plan.chambers.filter((c) => c.kind === "refuge").map((c) => dist(c.id)));
    if (d.cells <= 1 || (!R.carryEmpty(d.carried) && d.cells <= toBank + 2)) break;
    const unseen = plan.chambers.filter((c) => !d.visit.seen.includes(c.id) && dist(c.id) < 99);
    const faces = unseen.filter((c) => d.visit.faces[c.id]?.done === 0);
    const pool = d.facesWon < want.faces && faces.length ? faces : unseen;
    const next = pool.sort((a, b) => dist(a.id) - dist(b.id))[0];
    if (!next || !goTo(ctx, next.id)) break;
    for (const id of ["cache", "bank"]) if (R.actions(ctx).some((a) => a.id === id && !a.off)) { R.act(ctx, id); P.poll(ctx); }
  }
  // Bank at the nearest refuge or the inset before signalling, if the cells allow it.
  const d = R.slice(ctx).descent;
  if (d && !R.carryEmpty(d.carried)) {
    const plan = R.planOf(ctx, d.level);
    const banks = plan.chambers.filter((c) => c.kind === "refuge" || (c.kind === "inset" && R.slice(ctx).insets.includes(d.level)));
    const near = banks.map((c) => ({ c, n: R.pathBetween(plan, d.visit.at, c.id, (a, b) => !R.wetShut(ctx, plan, a, b))?.length ?? 99 })).sort((a, b) => a.n - b.n)[0];
    if (near && near.n <= d.cells && goTo(ctx, near.c.id) && R.actions(ctx).some((a) => a.id === "bank")) R.act(ctx, "bank");
    // The screen redraws after every press, and every draw brings the examiner up to date.
    P.poll(ctx);
  }
  if (R.slice(ctx).descent) R.act(ctx, "ring");
  P.poll(ctx);
  return R.slice(ctx).last;
}

head("Reading the Deep: a keen resident in weeks 1 and 2");
{
  for (const seed of QUICK ? [1961] : [1961, 7, 42]) {
    const w = mk(seed); const ctx = w.ctx, p = w.state.player;
    const struck: string[] = [];
    ctx.on(EV.ticket, (x) => { if (x.who === "you") struck.push(`${x.ticket} at ${ctx.when().replace(/^Era 1, /, "")}`); });
    let descents = 0, toTwo = 0;
    for (let i = 0; i < 2 * SHIFTS_PER_WEEK && struck.length < 3; i++) {
      for (const id of ["lampman.1", "fitter.1", "signalman.1"]) if (!p.tickets.includes(id) && P.canEnter(ctx, id).ok) P.enter(ctx, id);
      const sitting = P.slice(ctx).slots.filter(Boolean).map((e) => e!.id);
      if (p.charge >= 20 && !R.canStart(ctx, 1)) {
        practicalDescent(ctx, sitting.includes("lampman.1") ? { seen: 10, faces: 2 } : { seen: 5, faces: 2 });
        descents++;
        if (struck.length === 2 && !toTwo) toTwo = descents;
      }
      w.soundWhistle();
    }
    const trades = new Set(struck.map((x) => x.split(".")[0]));
    check(trades.size >= 2 && toTwo > 0, `seed ${seed}: tickets in ${trades.size} trades within two weeks, the second in descent ${toTwo}: ${struck.join("; ")}`);
    const left = P.slice(ctx).slots.filter(Boolean).map((e) => `${e!.id} best ${e!.best?.got.join(", ")}`).join("; ");
    check(struck.length === 3, `seed ${seed}: all three Level 1 practicals read from the Deep's descent and slip are passed, in ${descents} descents${left ? `. Still entered: ${left}` : ""}`);
  }
  // Shot-firer I: a unit down the trap on Level 1, from refuge B, by an operator giving orders as the screen takes them.
  const w = mk(7); const ctx = w.ctx, p = w.state.player;
  R.slice(ctx).taught = true;
  p.brass = 4; P.enter(ctx, "shotfirer.1");
  judge.op = true;
  let n = 0;
  for (; n < 8 && !p.tickets.includes("shotfirer.1"); n++) { p.charge = 81; practicalDescent(ctx, { seen: 8, faces: 3 }); w.soundWhistle(); }
  judge.op = false;
  const e = entry(w, "shotfirer.1");
  check(p.tickets.includes("shotfirer.1"), `Shot-firer I passed at a Level 1 face by the pit, in ${n} descents with an operator at refuge B${e ? ` (best ${e.best?.got.join(", ")})` : ""}`);
}

// ---------------------------------------------------------------------------------------------------------------------
head("Reading the Offices, the yard, the sidings and the Tote");
{
  const w = mk(); for (let i = 0; i < 3; i++) w.soundWhistle(); const ctx = w.ctx, p = w.state.player, s = P.slice(ctx); rich(w);
  hand(w, ["lampman.1", "foreman.town.1", "foreman.town.2"]); P.setBook(ctx, "lampman", true);
  P.enter(ctx, "lampman.2");
  const S = N.sl(ctx); p.charge = 81;
  const open = N.openTonight(ctx), dept = open[open.length - 1]!;
  check(N.clockIn(ctx, dept.id).ok, `clocked in at ${dept.name}`);
  check(P.busy(w.state) !== null && P.canEnter(ctx, "lampman.3").ok === false, "the book is kept at the gate while you are inside");
  scriptedVisit(S.night!.visit, "you");
  const you = S.night!.visit.people.find((q) => q.you)!;
  ctx.spendCharge(Math.min(p.charge, Math.max(0, you.charge - E.CH_IN)), "scripted rooms and turns");
  N.sync(ctx); P.poll(ctx);
  const db = S.debrief, e = entry(w, "lampman.2") ?? null;
  const judged = p.tickets.includes("lampman.2") || (e?.tries ?? 0) >= 1;
  check(!!db && judged, `a visit is judged from the debrief: ${db ? `${db.pay} cr, ${db.shownOut ? "shown out" : "by the lift"}, ${db.boxesLeft} boxes left` : "no debrief"}; ${p.tickets.includes("lampman.2") ? "passed" : `not passed (${e?.best?.got.join(", ")})`}`);
  if (db && e?.best) check(e.best.got[0] === `${db.pay} cr` && e.best.got[2] === `${db.boxesLeft} unspent`, "the examiner read the pay and the boxes the Offices wrote");
  if (P.entered(s, "lampman.2") >= 0) P.withdraw(ctx, P.entered(s, "lampman.2"));

  P.enter(ctx, "foreman.bench.1");
  P.poll(ctx);
  const bout = L.practice(ctx, "A", "ram");
  P.poll(ctx);
  check(!!bout && entry(w, "foreman.bench.1")?.marks.trial === 1, "a bench bout by hand is marked for Trials (the yard's bout count)");

  P.enter(ctx, "foreman.town.3");
  P.poll(ctx);
  const orders = T.town(ctx).orders;
  let loadedOk = false;
  for (const o of orders) {
    const g = o.goods[0]!.g; p.store[g] = 20;
    if (T.playerLoad(ctx, o.id, g, 3) === null) { loadedOk = true; break; }
  }
  P.poll(ctx);
  check(!orders.length || (loadedOk && entry(w, "foreman.town.3")?.marks.loaded === 1), orders.length ? "crates loaded on the train by hand are marked for the Train order (the order's loaders)" : "no train posted yet; the sidings' read is untested here");
  if (P.entered(s, "foreman.town.3") >= 0) P.withdraw(ctx, P.entered(s, "foreman.town.3"));

  const w2 = mk(); for (let i = 0; i < 6; i++) w2.soundWhistle(); const c2 = w2.ctx; w2.state.player.punchTape = 10;
  P.enter(c2, "foreman.town.1");
  let slip = false;
  for (const f of TM.board(c2)) {
    if (f.a.owner === "you" || f.b.owner === "you") continue;
    const r = TM.placeSlip(c2, { who: "you", legs: [{ fid: f.id, side: "a" }], stake: 50 });
    if ((r as { ok?: boolean }).ok !== false) { slip = true; break; }
  }
  check(slip && entry(w2, "foreman.town.1")?.marks.slip === 1, "a slip put on by hand is marked for the Standing bet (tote.placed)");
}

// ---------------------------------------------------------------------------------------------------------------------
head("The town's tickets in a headless era, and determinism");
function era(seed: number, weeks: number): { at: Record<number, number[]>; json: string } {
  const w = mk(seed); const at: Record<number, number[]> = {};
  for (let wk = 1; wk <= weeks; wk++) {
    for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
    at[wk] = Object.values(P.slice(w.ctx).res).map((r) => r.held.length);
  }
  return { at, json: JSON.stringify([P.slice(w.ctx), w.state.player.tickets, Object.entries(w.state.flags).filter(([k]) => k.startsWith("ticket.") || k.startsWith("order."))]) };
}
{
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const a = era(1961, 8);
  for (const seed of QUICK ? [] : [7, 42]) {
    const b = era(seed, 8);
    console.log(`  seed ${seed}: week 4 ${sum(b.at[4]!)} tickets (${b.at[4]!.filter((n) => n > 0).length} of 23 residents hold one), week 8 ${sum(b.at[8]!)} (${b.at[8]!.filter((n) => n > 0).length} of 23, most ${Math.max(...b.at[8]!)})`);
  }
  const w4 = sum(a.at[4]!), w8 = sum(a.at[8]!);
  console.log(`  seed 1961: week 4 ${w4} tickets (${a.at[4]!.filter((n) => n > 0).length} of 23 residents hold one), week 8 ${w8} (${a.at[8]!.filter((n) => n > 0).length} of 23, most ${Math.max(...a.at[8]!)})`);
  check(w4 >= 8 && w4 <= 60, `simulated residents hold ${w4} tickets by week 4`);
  check(w8 > w4 && w8 <= 100, `and ${w8} by week 8`);
  const again = era(1961, 8);
  check(again.json === a.json, "the same seed gives the same tickets, book and flags");
  check(era(7, 2).json !== era(1961, 2).json, "another seed gives another town");
}

// ---------------------------------------------------------------------------------------------------------------------
head("Source");
{
  const dir = "works/systems/progress";
  for (const f of readdirSync(dir)) {
    const src = readFileSync(`${dir}/${f}`, "utf8");
    check(!/Math\.random|Date\.now/.test(src), `${f}: no Math.random, no Date.now`);
  }
  const rules = readFileSync(`${dir}/rules.ts`, "utf8");
  check(!/document\.|window\./.test(rules), "rules.ts touches no DOM");
}

const mine = logged.filter((l) => /progress/.test(l));
if (mine.length) { failures += mine.length; origError(mine.slice(0, 5).join("\n")); }
console.log(`\n${logged.length} errors logged by the game, ${mine.length} of them from the ticket office`);
console.log(failures ? `FAILED: ${failures}` : "ok");
process.exit(failures ? 1 : 0);
