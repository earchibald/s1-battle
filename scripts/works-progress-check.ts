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
import { GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, possessive, type Ctx, type Fixture } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import * as P from "../works/systems/progress/rules";
import * as G from "../works/systems/goals/rules";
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
  check(!P.TICKETS.some((t) => t.branch === "runs") && !P.BRANCHES.some((b) => b.id === "runs"), "the Runs branch is withdrawn whole: the day sheet's boxes do its work (visit.md)");
  check(!P.ticket("foreman.bench.2") && P.before(P.ticket("foreman.bench.3")!)?.id === "foreman.bench.1", "the Keeper list is withdrawn: a machine enters a hearing on its owner's press only; Entries by rule follows Trials");
  check(P.TICKETS.every((t) => !!t.fitted || !!t.wants), "every ticket says how it works today or which place must read it");
  const viaMod = P.TICKETS.filter((t) => (t.mods ?? []).length), viaKit = P.TICKETS.filter((t) => t.kit);
  check(viaMod.length >= 3, `tickets wired through a modifier a place already reads: ${viaMod.map((t) => t.id).join(", ")}`);
  for (const tr of P.OPERATOR) check(P.ladder(tr).some((t) => t.rung === 1 && (t.fitted || t.mods || t.kit)), `${P.trade(tr).name} I works in the prototype today (${P.ladder(tr)[0]!.fitted ?? ""})`);
  check(viaKit.every((t) => t.kit!.grade && t.kit!.place), `kit issued on ${viaKit.length} tickets, each with a grade and a place`);
  check(!P.TICKETS.some((t) => t.given), "no ticket is issued without its practical now that Same run is gone");
  const unseen = P.TICKETS.filter((t) => t.order && /each whistle|at the whistle/i.test(`${t.opens} ${t.fitted ?? ""}`) && !/never/i.test(`${t.opens} ${t.fitted ?? ""}`));
  check(!unseen.length, `no order acts at a whistle with nobody there${unseen.length ? `: ${unseen.map((t) => t.id).join(", ")}` : ""}`);
}

// ---------------------------------------------------------------------------------------------------------------------
head("The examiner: pass and fail on the right deeds, fees paid once");
{
  const w = mk(); w.soundWhistle(); const ctx = w.ctx, p = w.state.player;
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
  P.observe(ctx, { k: "placed", crates: 2 });
  P.observe(ctx, { k: "placed", crates: 2 });
  check(!p.tickets.includes("foreman.town.2"), `crates placed by hand at two whistles fail it (it wants ${P.WALL_PRACTICAL})`);
  P.observe(ctx, { k: "placed", crates: 2, byHand: false });
  check(!p.tickets.includes("foreman.town.2"), "crates placed at the whistle by nobody's hand do not count");
  P.observe(ctx, { k: "placed", crates: 2 });
  check(p.tickets.includes("foreman.town.2"), "a third by hand passes it");

  p.punchTape = 20;
  check(P.enter(ctx, "foreman.bench.1") === null, "Trials entered");
  P.observe(ctx, { k: "hearing", byHand: false, defence: true, won: true, cls: 0, line: "7-A" });
  check(!p.tickets.includes("foreman.bench.1"), "a hearing held without a bench bout since entering fails Trials");
  P.observe(ctx, { k: "trial" });
  P.observe(ctx, { k: "hearing", byHand: false, defence: true, won: false, cls: 0, line: "7-A" });
  check(!p.tickets.includes("foreman.bench.1"), "a hearing lost fails it");
  P.observe(ctx, { k: "hearing", byHand: false, defence: true, won: true, cls: 0, line: "7-A" });
  check(p.tickets.includes("foreman.bench.1"), "a bench bout by hand, then a line held at its hearing at the whistle, pass it");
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
  // Whether the holder also sits beside is a die leaned by how they stand toward the person (US_P_SIT through
  // ctx.lean). Either way the rule holds: sitting beside eases the practical, standing by alone does not.
  const sat = P.slice(ctx).stand?.beside !== false;
  P.observe(ctx, { k: "up", how: "rang", start: 1, deepest: 1, faces: 2, weld: 1 });
  if (sat) check(p.tickets.includes("fitter.1") && P.slice(ctx).passed["fitter.1"]?.eased === mara.name, "with the school, the holder sitting beside allows one weld charge, and the book records who sat");
  else check(!p.tickets.includes("fitter.1") && w.state.notices.some((n) => /does not sit beside the practical/.test(n.text)), "with the school, the holder stood by and did not sit beside this time: nothing eased, and the notice says so");
  const why = ctx.betweenWhy(mara.id, "you").filter((x) => /stood by you|sat beside your practical/.test(x.t));
  check(why.length === 2 && why.every((x) => x.w === 1), `each standing by is recorded for the person, weight 1 ("${mara.name} ${why[0]?.t}")`);
}

head("Sitting beside, leaned by regard");
{
  // The chance a holder sits beside when asked is US_P_SIT leaned by regard: over many seeded towns, a holder the person
  // has done much for sits beside more often than one they have slighted.
  const rate = (w8: number): number => {
    let n = 0, sat = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const w = mk(seed); w.soundWhistle(); const ctx = w.ctx;
      w.state.flags["town.founded.school"] = true;
      w.state.player.brass = 20;
      const h = w.state.residents.find((r) => !r.isPlayer && r.crewId !== w.state.player.crewId)!;
      P.resBook(ctx, h.id).held.push("fitter.1");
      P.enter(ctx, "fitter.1");
      ctx.did("you", h.id, w8, "a check's deed");
      if (P.askStandBy(ctx, "fitter.1") !== null) continue;
      n++; if (P.slice(ctx).stand?.beside !== false) sat++;
    }
    return n ? sat / n : 0;
  };
  const hi = rate(6), lo = rate(-4);
  check(hi > lo + 0.25, `a holder sits beside ${Math.round(hi * 100)} times in 100 when the person has done much for them, ${Math.round(lo * 100)} when they have slighted them`);
}

head("Understudies give where they stand well");
{
  // leaning() is 1 + max(0, ctx.regard): a resident who has done much for the giver is the receiver clearly more often.
  const w = mk(11); w.soundWhistle(); const ctx = w.ctx;
  const giver = w.state.residents.find((r) => !r.isPlayer)!;
  const out = w.state.residents.filter((r) => !r.isPlayer && r.crewId !== giver.crewId);
  const warm = out[0]!, cold = out[1]!;
  ctx.did(warm.id, giver.id, 2, "cast you a brass plate for a check");
  ctx.did(warm.id, giver.id, 2, "paid your entry for a check");
  ctx.did(cold.id, giver.id, -2, "a check's slight");
  check(ctx.regard(giver.id, warm.id) >= 4 && ctx.regard(giver.id, cold.id) <= 0, `${giver.name} stands at ${ctx.regard(giver.id, warm.id)} toward ${warm.name} and ${ctx.regard(giver.id, cold.id)} toward ${cold.name}`);
  check(P.leaning(ctx, giver.id, cold.id) === 1 && P.leaning(ctx, giver.id, warm.id) === 1 + ctx.regard(giver.id, warm.id), "leaning is 1 plus regard, never under 1");
  let toWarm = 0, toCold = 0;
  for (let i = 0; i < 400; i++) {
    const to = P.giftTo(ctx, giver.id, ctx.rng(`check.gift.${i}`), [warm.id, cold.id], (x) => x);
    if (to === warm.id) toWarm++; else toCold++;
  }
  check(toWarm > 3 * toCold, `over 400 seeded draws ${giver.name} gives to ${warm.name} ${toWarm} times and to ${cold.name} ${toCold}`);
  // Through the understudies' own whistle: a plate for one of two deeds, one by a resident it stands well with.
  let plateWarm = 0, plateCold = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const v = mk(seed); v.soundWhistle(); const c = v.ctx, st = v.state;
    const us = st.residents.filter((r) => !r.isPlayer);
    const g = us[0]!, a = us.find((r) => r.crewId !== g.crewId)!, b = us.find((r) => r.crewId !== g.crewId && r.id !== a.id)!;
    c.did(a.id, g.id, 4, "paid your entry for a check");
    c.notice(`${a.name} topped out the Baths.`, { cause: a.name, place: "town", kind: "hooter" });
    c.notice(`${b.name} topped out the Laundry.`, { cause: b.name, place: "town", kind: "hooter" });
    const plates = () => P.slice(c).plates.filter((pl) => pl.from === g.id);
    P.resBook(c, g.id).brass = 10;
    // The choice as simGifts draws it, among the deeds a plate may be cast for.
    const list = P.deeds(c, { limit: 40 }).filter((d) => d.hooter && d.who !== g.id && !P.canPlate(c, g.id, d.who, d.key));
    const d = P.giftTo(c, g.id, c.rng("check.plate"), list, (x) => x.who);
    if (d && P.castPlate(c, g.id, d.who, d.key) === null && plates().length === 1) { if (d.who === a.id) plateWarm++; else if (d.who === b.id) plateCold++; }
  }
  check(plateWarm > 2 * plateCold, `over 60 towns an understudy's plate goes to the one who did for it ${plateWarm} times, to the other ${plateCold}`);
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
  hand(w, ["foreman.bench.1"]);
  check(P.setBook(ctx, "foreman", true) !== null && flags(w)[TICKET.flag("foreman.bench.1")] === true, "the Foreman's tickets are held beside the book and always in force");
  R.slice(ctx).descent = { id: 1 } as never;
  check(P.setBook(ctx, "lampman", false) !== null, "the book cannot be changed below");
  R.slice(ctx).descent = null;
}

// ---------------------------------------------------------------------------------------------------------------------
head("Three tape readers, the run book's order among them");
{
  const w = mk(); w.soundWhistle(); const ctx = w.ctx, s = P.slice(ctx);
  hand(w, ["foreman.bench.1", "foreman.town.1", "foreman.town.2", "foreman.deep.1"]);
  check(P.canLoad(ctx, "foreman.bench.3").ok === false, "an order whose ticket is not held cannot be loaded");
  for (const id of ["foreman.bench.1", "foreman.town.1", "foreman.town.2"]) P.loadOrder(ctx, id);
  check(s.readers.length === 3 && P.loadOrder(ctx, "foreman.deep.1") !== null, "three load; a fourth is refused");
  check(flags(w)[TICKET.order("foreman.town.2")] === true && flags(w)[TICKET.setting("foreman.town.2", "good")] === "grit", "a loaded order sets its flag and its setting's flag");
  P.setSetting(ctx, "foreman.town.2", "good", "plate");
  check(flags(w)[TICKET.setting("foreman.town.2", "good")] === "plate", "changing a setting changes the flag");
  P.setSetting(ctx, "foreman.town.2", "good", "gold");
  check(flags(w)[TICKET.setting("foreman.town.2", "good")] === "plate", "a setting off the form is ignored");
  P.unloadOrder(ctx, "foreman.town.2");
  check(!(TICKET.order("foreman.town.2") in flags(w)) && !(TICKET.setting("foreman.town.2", "good") in flags(w)), "taking it off clears both flags");
  check(P.loadOrder(ctx, "foreman.deep.1") === null && P.readersUsed(ctx) === 3, "with one off, another loads in its place");
  const tr = (w.state.places.trade ??= {}) as Record<string, unknown>, had = tr.standing;
  tr.standing = { spec: {}, set: 0, sent: 0, held: "" };
  check(P.readersUsed(ctx) === 3, "nothing outside the ticket office takes a reader now that the run book's order is gone");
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
  check(p.charge === 30 && ran.length === 0, "at the whistle, with nobody there, no trial runs and no charge is spent");
  check(P.docket(ctx).some((l) => l.text.startsWith("Trials on tape")), "the docket says a trial waits for a press");
  P.visitTrials(ctx);
  check(p.charge === 30 && ran.length === 0, "a look at a screen with no press runs no trial and spends no charge");
  ctx.seen("you");
  P.visitTrials(ctx);
  check(p.charge === 27 && ran.length === 1 && s.orderLog.length === 1, `when the person looks in, one trial runs for ${P.TRIAL_CHARGE} charge: "${s.orderLog[0]?.text.slice(0, 90)}..."`);
  P.visitTrials(ctx);
  check(ran.length === 1 && p.charge === 27, "a claim is trialled once");
  w.state.fixtures.push({ ...fx, id: "check-claim-2" });
  p.charge = 2;
  P.visitTrials(ctx);
  check(ran.length === 1 && p.charge === 2 && s.orderLog.at(-1)!.text.startsWith("Held"), "short of charge, the order holds and spends nothing");
  w.state.fixtures = w.state.fixtures.filter((f) => f.by !== "check");
}

// ---------------------------------------------------------------------------------------------------------------------
head("A plate, a pattern, an entry: spent on a neighbour, never against one");
{
  const w = mk(1961); w.soundWhistle(); const ctx = w.ctx, p = w.state.player, s = P.slice(ctx);
  const others = w.state.residents.filter((r) => !r.isPlayer);
  const mate = others.find((r) => r.crewId === p.crewId)!, stranger = others.find((r) => r.crewId !== p.crewId)!;
  // Deeds in the log, as a place would post them.
  ctx.notice(`${mate.name} placed 3 crates on the Baths.`, { cause: mate.name, place: "town" });
  ctx.notice(`${stranger.name} took Line 12-B from the Company.`, { cause: stranger.name, place: "lines" });
  ctx.notice(`${p.name} stamped it COMMENDED: something`, { cause: p.name, place: "goals" });
  const dm = P.deeds(ctx, { who: mate.id })[0]!, ds = P.deeds(ctx, { who: stranger.id })[0]!;
  check(!!dm && !!ds && P.deeds(ctx, { who: "you" }).length === 0, "deeds are read from the log by the resident named as cause; a stamp is not a deed");
  p.brass = 1;
  check(P.castPlate(ctx, "you", mate.id, dm.key) !== null && s.plates.length === 0, `a plate wants ${P.PLATE_BRASS} brass`);
  p.brass = 10;
  check(P.castPlate(ctx, "you", "you", dm.key) !== null, "a plate is not cast for yourself");
  check(P.castPlate(ctx, "you", mate.id, ds.key) !== null, "a plate is for a deed the named resident did");
  check(P.castPlate(ctx, "you", mate.id, dm.key) === null && p.brass === 8 && P.mantelpiece(ctx, mate.id).length === 1, `a plate cast for ${mate.name}, ${P.PLATE_BRASS} brass, on their mantelpiece`);
  check(w.state.notices.some((n) => n.text.includes(`cast a brass plate for ${mate.name}`) && n.text.includes("both names")), "the notice names both and the deed");
  check(P.castPlate(ctx, "you", stranger.id, ds.key) !== null && p.brass === 8, "a second plate in the same week is refused");
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
  ctx.notice(`${mate.name} cleared the stray GRUB.`, { cause: mate.name, place: "lines" });
  const dm2 = P.deeds(ctx, { who: mate.id })[0]!;
  const why = P.castPlate(ctx, "you", mate.id, dm2.key);
  check(why !== null && /once an era/i.test(why), `a crew-mate has one plate from you an era: "${why}"`);
  ctx.notice(`${stranger.name} won the Tote's Saturday card.`, { cause: stranger.name, place: "tote" });
  // fixer3: a bet, won or lost, is not a deed: the plate form does not offer it, and the plate goes on the deed before it.
  check(!P.deeds(ctx, { who: stranger.id, limit: 40 }).some((d) => /Tote/.test(d.text)) && !P.plateChoices(ctx, "you", stranger.id).deeds.some((d) => /Tote/.test(d.text)), "a Tote win is not offered as the deed for a plate");
  check(P.castPlate(ctx, "you", stranger.id, P.deeds(ctx, { who: stranger.id })[0]!.key) === null, "a week on, a plate for a resident of another crew is cast");
  // An understudy casts one for the person: it goes on the mantelpiece as a kept article the hatch will not buy.
  // Keeper three, R2: an understudy casts only for a deed that sounded on the hooter, one plate an era.
  ctx.notice(`${p.name} placed 2 crates on the Baths.`, { cause: p.name, place: "town" });
  const rb = P.resBook(ctx, stranger.id); rb.brass = 6;
  const routine = P.castPlate(ctx, stranger.id, "you", P.deeds(ctx, { who: "you" })[0]!.key);
  check(routine !== null && rb.brass === 6, `${stranger.name} casts no plate for a carry of two crates, which did not sound on the hooter ("${routine}")`);
  // fix5 (play5: a plate cast for "entered at Line 17-B"): an entry sounds on the hooter when it strikes a box off the
  // sheet, but it is a booking and not a deed: it is not in the log and no plate is cast for it.
  const entry = `Your ${p.bot.name} is entered at Line 17-B, Thursday 14.00. The hearing takes that whistle's box, and the 23-C dock to the gate is struck off the sheet.`;
  ctx.notice(entry, { cause: p.name, place: "lines", kind: "hooter" });
  check(!P.deeds(ctx, { who: "you", limit: 40 }).some((d) => d.text.startsWith(`Your ${p.bot.name} is entered`)) && rb.brass === 6, "fix5: an entry at a hearing is not a deed, though it sounded on the hooter");
  ctx.notice(`${p.name} topped out the Baths with the last 2 crates.`, { cause: p.name, place: "town", kind: "hooter" });
  check(P.castPlate(ctx, stranger.id, "you", P.deeds(ctx, { who: "you" })[0]!.key) === null && rb.brass === 6 - P.PLATE_BRASS, `${stranger.name} casts a plate for the person's deed that sounded on the hooter, from brass of their own`);
  const platesDid = ctx.betweenWhy(stranger.id, "you").filter((x) => /brass plate/.test(x.t));
  check(platesDid.length === 1 && platesDid[0]!.w === 2 && ctx.regard("you", stranger.id) >= 2,
    `the plate is recorded once between the two, weight 2 ("${stranger.name} ${platesDid[0]?.t}"), and the person stands at ${ctx.regard("you", stranger.id)} toward ${stranger.name}`);
  const art = p.articles.find((a) => a.id.startsWith("plate-"));
  check(!!art && art.kept !== undefined && art.docket.includes(stranger.name) && art.docket.includes(p.name), `the plate is an article on the person's mantelpiece: "${art?.docket.slice(0, 80)}..."`);
  check(art !== undefined && N.sell(ctx, art.id) === false && p.articles.includes(art), "the Offices hatch does not buy it");

  // A pattern.
  p.punchTape = 0;
  check(P.givePattern(ctx, "you", stranger.id) !== null, `a pattern wants ${P.PATTERN_TAPE} tape`);
  p.punchTape = 3;
  (p.bot as { build?: unknown }).build = { marker: "the person's sheet", parts: [1, 2, 3] };
  check(P.givePattern(ctx, "you", stranger.id) === null && p.punchTape === 2, "a pattern of the person's machine cut for a neighbour, 1 tape");
  const pt = P.patternsHeld(ctx, stranger.id)[0]!;
  check(JSON.stringify(pt.machine.build) === JSON.stringify(p.bot.build) && pt.card.length > 0, `it copies the build and the rule card (${pt.card.length} lines)`);
  (p.bot.build as { parts: number[] }).parts.push(4);
  check((pt.machine.build as { parts: number[] }).parts.length === 3, "it is a copy as the machine stood: a later refit does not reach it");
  P.givePattern(ctx, "you", stranger.id);
  check(P.patternsHeld(ctx, stranger.id).filter((x) => x.from === "you").length === 1, "a later pattern from the same giver replaces the earlier");
  delete (p.bot as { build?: unknown }).build;

  // An entry.
  const t = P.entryFor(ctx, mate.id)!;
  check(!!t && t.rung <= P.ENTRY_RUNGS && !!t.fee.brass && !t.fee.tape, `${mate.name}'s entry would be for ${t ? P.short(t) : "nothing"}, a brass fee`);
  p.brass = (t.fee.brass ?? 0) + 5;
  const before = p.brass;
  check(P.payEntry(ctx, "you", mate.id) === null && p.brass === before - (t.fee.brass ?? 0) && P.resBook(ctx, mate.id).entry?.by === "you", `the person pays ${P.feeText(t.fee)} and enters ${mate.name}`);
  check(P.payEntry(ctx, "you", stranger.id) !== null, "a second entry in the same week is refused");
  P.strike(ctx, mate.id, t);
  check(P.resBook(ctx, mate.id).by?.[t.id] === p.name && w.state.notices.some((n) => n.text.includes(`Entered by ${p.name}`)), `${mate.name}'s ticket records "entered by ${p.name}"`);
  // An understudy enters the person.
  const ps = s.slots.filter(Boolean).length;
  P.resBook(ctx, stranger.id).brass = 20; p.brass = 0;
  const yt = P.entryFor(ctx, "you");
  check(ps === 0 && !!yt && P.payEntry(ctx, stranger.id, "you") === null && s.slots.some((e) => e?.by === stranger.id), `${stranger.name} enters the person for ${yt ? P.short(yt) : "?"}`);
  if (yt) {
    const good = yt.id === "lampman.1" ? { k: "up" as const, how: "rang", start: 1, deepest: 1, level: 1, faces: 1, seen: 10 } : null;
    if (!good) P.strike(ctx, "you", yt); else P.observe(ctx, good);
    check(s.passed[yt.id]?.by === stranger.name && w.state.notices.some((n) => n.text.startsWith("TICKET STRUCK") && n.text.includes(`Entered by ${stranger.name}`)), `the person's ticket records "entered by ${stranger.name}"`);
  }

  // Asked for from another screen, by event.
  const heard: Record<string, unknown>[] = []; ctx.on(P.GIVEN_EV, (x) => heard.push(x));
  p.punchTape = 1;
  ctx.emit(P.GIVE_EV, { from: "you", to: mate.id, kind: "pattern" });
  ctx.emit(P.GIVE_EV, { from: "you", to: mate.id, kind: "pattern" });
  check(heard.length === 2 && heard[0]!.ok === true && heard[1]!.ok === false && typeof heard[1]!.why === "string", `the neighbour's card can ask by event: done, then refused ("${heard[1]?.why}")`);
  ctx.emit(P.GIVE_EV, { from: stranger.id, to: mate.id, kind: "pattern" });
  check(heard.length === 2, "an understudy cannot be made to give by event: it gives only at its own whistle");

  // The person's trial against a pattern they hold: one bench bout, nothing posted.
  P.slice(ctx).patterns["you"] = [{ id: "pt-check", from: stranger.id, to: "you", era: 1, shift: 0, machine: { name: "DOORSTOP", kind: "ram" }, card: ["a ram"], trials: 0 }];
  p.charge = 10; const fx0 = w.state.fixtures.length;
  const tr = P.trialPattern(ctx, "pt-check");
  check(typeof tr !== "string" && p.charge === 10 - P.TRIAL_CHARGE && w.state.fixtures.length === fx0, `a trial at the bench against a held pattern, ${P.TRIAL_CHARGE} charge, no fixture posted: "${typeof tr === "string" ? tr : tr.text}"`);
}

head("Gifts in a headless era: limits, presence, and no pattern ever fielded");
for (const people of QUICK ? [24] : [24, 6]) {
  const w = new World(newWorld(42, "you", people)); w.use(SYSTEMS); const ctx = w.ctx, s = P.slice(ctx);
  const absent: string[] = [], tickets: string[] = [], plainPlates: string[] = [];
  ctx.on(P.GIVEN_EV, (g) => {
    if (g.ok && g.from !== "you" && !ctx.present(g.from)) absent.push(`${g.kind} by ${g.from}`);
    // Keeper three, R2: an understudy's plate is for a deed that sounded on the hooter.
    if (g.ok && g.kind === "plate" && g.from !== "you") {
      const pl = s.plates[s.plates.length - 1]!, d = P.deeds(ctx, { who: pl.to, limit: 60 }).find((x) => x.key === pl.deedKey);
      if (!d?.hooter) plainPlates.push(pl.deed.slice(0, 60));
    }
  });
  // Entries a neighbour paid: does the understudy entered go and sit the practical?
  const paid: Record<string, { ticket: string; at: number }> = {};
  ctx.on(P.GIVEN_EV, (g) => { if (g.ok && g.kind === "entry" && g.to !== "you") paid[`${g.to}:${g.ticket}`] = { ticket: g.ticket, at: w.state.clock.shift }; });
  const sat: Record<string, number> = {};
  ctx.on(EV.ticket, (x) => { if (paid[`${x.who}:${x.ticket}`]) sat[`${x.who}:${x.ticket}`] = w.state.clock.shift; });
  ctx.on(EV.ticket, (x) => { if (x.who !== "you" && !ctx.present(x.who)) tickets.push(x.who); });
  // A pattern held by everybody, with a build no machine has, to see whether any hearing ever carries it.
  for (const r of w.state.residents) if (!r.isPlayer) s.patterns[r.id] = [{ id: `mark-${r.id}`, from: "you", to: r.id, era: 1, shift: 0, machine: { name: "MARKER", kind: "saw", build: { marker: `pattern-${r.id}` } }, card: [], trials: 0 }];
  const carried: string[] = [];
  const scan = () => {
    for (const f of w.state.fixtures) for (const x of [f.a, f.b]) {
      const held = s.patterns[x.owner ?? ""] ?? [];
      if (x.build !== undefined && held.some((pt) => pt.from !== x.owner && pt.machine.build !== undefined && JSON.stringify(pt.machine.build) === JSON.stringify(x.build))) carried.push(`${f.title} ${x.name}`);
      if (/\(pattern\)|MARKER/.test(x.name)) carried.push(`${f.title} ${x.name}`);
    }
  };
  for (let i = 0; i < SHIFTS_PER_ERA; i++) { w.soundWhistle(); scan(); }
  const byWeek: Record<string, number> = {}, mates: Record<string, number> = {};
  for (const g of s.gifts) {
    if (g.kind !== "pattern") { const k = `${g.kind}:${g.from}:${g.era}:${Math.floor(g.shift / SHIFTS_PER_WEEK)}`; byWeek[k] = (byWeek[k] ?? 0) + 1; }
    if (g.kind === "plate" && P.crewMates(ctx, g.from, g.to)) { const k = `${g.from}>${g.to}:${g.era}`; mates[k] = (mates[k] ?? 0) + 1; }
  }
  const n = (k: string) => s.gifts.filter((g) => g.kind === k).length;
  check(Object.values(byWeek).every((x) => x === 1), `people ${people}: a plate and an entry at most once a week from each giver (${n("plate")} plates, ${n("entry")} entries, ${n("pattern")} patterns in the era)`);
  check(Object.values(mates).every((x) => x === 1), `people ${people}: never a second plate for the same crew-mate in an era`);
  check(!absent.length && !tickets.length, `people ${people}: every understudy's gift and ticket fell at a whistle it looked in${absent.length + tickets.length ? `: ${[...absent, ...tickets].slice(0, 3).join("; ")}` : ""}`);
  check(!carried.length, `people ${people}: no fixture in the era carried a pattern's build${carried.length ? `: ${carried.slice(0, 3).join("; ")}` : ""}`);
  check(s.gifts.every((g) => g.from !== g.to && (g.from === "you" || !!ctx.resident(g.from)) && (g.to === "you" || !!ctx.resident(g.to))), `people ${people}: every gift is between two residents of the town`);
  const usPlates = s.gifts.filter((g) => g.kind === "plate" && g.from !== "you"), perGiver: Record<string, number> = {};
  for (const g of usPlates) perGiver[`${g.from}:${g.era}`] = (perGiver[`${g.from}:${g.era}`] ?? 0) + 1;
  check(!plainPlates.length && Object.values(perGiver).every((x) => x === 1), `people ${people}: every understudy's plate (${usPlates.length}) was cast for a deed that sounded on the hooter, at most one an era each${plainPlates.length ? `: ${plainPlates.slice(0, 2).join("; ")}` : ""}`);
  const keys = Object.keys(paid), passed = keys.filter((k) => sat[k] !== undefined), late = keys.filter((k) => sat[k] === undefined && w.state.clock.shift - paid[k]!.at > SHIFTS_PER_WEEK);
  const sitNotices = w.state.notices.filter((n) => /sat the practical for .* and did not pass/.test(n.text)).length;
  console.log(`  people ${people}: ${keys.length} entries paid for understudies; ${passed.length} passed (${passed.map((k) => sat[k]! - paid[k]!.at).join(", ")} whistles after), ${sitNotices} sittings that failed`);
  check(!keys.length || passed.length >= Math.ceil(keys.length * 0.6), `people ${people}: an understudy whose entry a neighbour paid sits the practical and mostly passes (${passed.length} of ${keys.length})`);
  check(late.length <= Math.floor(keys.length / 3), `people ${people}: few entries paid stand a week unsat or unpassed (${late.length})`);
}

// ---------------------------------------------------------------------------------------------------------------------
head("Keeper three: what may be pinned, how near a practical is, the plate form, one line for a newcomer");
{
  const w = mk(1961); w.soundWhistle(); const ctx = w.ctx, p = w.state.player, s = P.slice(ctx);
  check(!P.anythingHere(ctx), "R6: with no brass, tape, ticket or gift the office opens on one line");
  const ws = P.wants(ctx, "you"), ids = ws.map((x) => x.id);
  check(["lampman.1", "fitter.1", "shotfirer.1", "signalman.1", "foreman.bench.1"].every((id) => ids.includes(P.wantId(id))) && !ids.includes(P.wantId("lampman.2")),
    `R1b: wants are each practical the resident could sit (${ws.length}), not one whose prerequisite is unheld`);
  check(ws.every((x) => !/s's\b/.test(x.title)) && possessive("gus") === "gus's" && possessive("Accounts", true) === "Accounts'" && possessive("Registry", true) === "Registry's",
    `a possessive is formed by the helper: a plural name ending in s takes the apostrophe alone, a resident's name 's (${ws.map((x) => x.title).filter((t) => /Trials/.test(t)).join(", ")})`);
  const l1 = () => P.wants(ctx, "you").find((x) => x.id === P.wantId("lampman.1"))!;
  check(l1().title === "Lampman I's practical" && l1().needs.some((n) => n.of === "brass" && n.have === 0 && n.need === 2) && l1().needs.some((n) => n.of === "count" && n.need === 10 && /chambers/.test(n.label ?? "")),
    `the want states the fee and what the practical asks: ${l1().needs.map((n) => `${n.have} of ${n.need} ${n.label ?? n.of}`).join(", ")}`);
  check(l1().go?.place === "progress", "until entered, the want goes to the ticket office");
  p.brass = 4;
  check(P.anythingHere(ctx), "brass in hand: the office opens in full");
  P.enter(ctx, "lampman.1");
  check(!l1().needs.some((n) => n.of === "brass") && l1().go?.place === "deep", "entered: the fee is off the want, and it goes to the Deep where the practical is sat");
  P.observe(ctx, { k: "up", how: "wrecked", start: 1, deepest: 1, level: 1, faces: 1, seen: 7 });
  const nr = P.nearness(ctx, P.ticket("lampman.1")!);
  check(nr.counts.some((c) => c.have === 7 && c.need === 10) && l1().needs.some((n) => n.have === 7 && n.need === 10),
    `R1b: the nearest attempt's progress shows on the want and the book: "${P.nearText(nr.counts)}"`);
  // A descent standing now: its progress is shown where the practical is earned, and the flag the Deep may print.
  s.watch.deep = { id: 99, start: 1, level: 1, faces: 0, dropped: 0, weld: 0, fusee: 0, weld0: 0, fusee0: 0, cond: 1, cells: 9, seen: 9, mended: 0, mendBase: 0, unbanked: false, banked: false, pit: 0, shafts: 0, jobs: 0, done: [] };
  const live = P.nearness(ctx, P.ticket("lampman.1")!);
  check(live.now?.some((c) => c.have === 9) === true && live.counts.some((c) => c.have === 9), `the descent standing now counts: "${P.nearText(live.now ?? [])}"`);
  s.watch.deep = null;
  const met: unknown[] = []; ctx.on(EV.wantMet, (x) => met.push(x));
  P.observe(ctx, { k: "up", how: "rang", start: 1, deepest: 1, level: 1, faces: 1, seen: 10 });
  check(p.tickets.includes("lampman.1") && met.some((x: any) => x.who === "you" && x.id === P.wantId("lampman.1")), "struck: EV.wantMet is emitted for the practical's want");
  check(!P.wants(ctx, "you").some((x) => x.id === P.wantId("lampman.1")) && P.wants(ctx, "you").some((x) => x.id === P.wantId("lampman.2")), "a held ticket is no longer a want; the next rung is");
  const us = w.state.residents.find((r) => !r.isPlayer)!;
  const uw = P.wants(ctx, us.id);
  check(uw.length > 0 && uw.every((x) => x.id.startsWith("progress.practical.")), `an understudy has wants of its own (${uw.length}), prefixed by the system's id`);
  // R7: the plate form's list goes once a plate is cast.
  const mate = w.state.residents.find((r) => !r.isPlayer && r.crewId === p.crewId)!;
  ctx.notice(`${mate.name} took Line 7-C for the crew.`, { cause: mate.name, place: "lines" });
  p.brass = 6;
  const before = P.plateChoices(ctx, "you", mate.id);
  check(before.deeds.length >= 1 && before.why === null, `R7: before casting, the form offers ${before.deeds.length} deed(s)`);
  P.castPlate(ctx, "you", mate.id, before.deeds[0]!.key);
  const after = P.plateChoices(ctx, "you", mate.id), other = P.plateChoices(ctx, "you", us.id);
  check(after.deeds.length === 0 && !!after.cast && /cast this week/.test(after.why ?? "") && other.deeds.length === 0, `R7: after casting the list is gone, for every neighbour: "${after.why}"`);
  // R2: a deed done with your machine is yours to be thanked for, and a plate on the card.
  ctx.notice(`Hearing, Line 12-B: Branch 07 took the line. Filed by ${p.name}, fought by ${mate.name}'s DOORSTOP.`, { cause: p.name, place: "lines", kind: "hooter" });
  check(P.deeds(ctx, { who: mate.id }).some((d) => /fought by/.test(d.text)), `the deed of a mate's machine winning your claim is on ${mate.name}'s list`);
  const card = (w.state.places.progress as P.Slice).plates.some((x) => x.from === "you" && x.to === mate.id);
  const rc = G.residentCard(ctx, mate.id);
  check(card && !!rc?.between.some((x) => /brass plate/.test(x)), `R2: the plate shows on ${mate.name}'s card: "${rc?.between.find((x) => /brass plate/.test(x))?.slice(0, 90)}"`);
}

// ---------------------------------------------------------------------------------------------------------------------
head("Tickets survive the Audit");
{
  const w = mk(42); const ctx = w.ctx, p = w.state.player, s = P.slice(ctx);
  hand(w, ["lampman.1", "fitter.1", "signalman.1", "signalman.2", "foreman.bench.1", "foreman.town.1"]);
  for (const tr of ["lampman", "fitter", "signalman"] as const) P.setBook(ctx, tr, true);
  P.loadOrder(ctx, "foreman.bench.1"); P.loadOrder(ctx, "foreman.town.1");
  const giver = w.state.residents.find((r) => !r.isPlayer)!;
  ctx.notice(`${p.name} topped out the Baths.`, { cause: p.name, place: "town", kind: "hooter" });
  P.resBook(ctx, giver.id).brass = 4;
  P.castPlate(ctx, giver.id, "you", P.deeds(ctx, { who: "you" })[0]!.key);
  p.punchTape = 1; P.givePattern(ctx, "you", giver.id);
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
  check(p.articles.some((a) => a.id.startsWith("plate-") && a.kept !== undefined) && P.mantelpiece(ctx, "you").length >= 1 && P.patternsHeld(ctx, giver.id).some((x) => x.from === "you"), "a plate on the mantelpiece and a pattern given stand through the Audit");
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
    let descents = 0, toTwo = 0, brassUp = 0;
    // This reads the examiner, not the Deep's pay: the three first fees are staked so that the reading is what is tested.
    // What the descents brought up is printed below; under the visit's pay it is about a brass in six descents on Level 1.
    p.brass = 6;
    for (let i = 0; i < 2 * SHIFTS_PER_WEEK && struck.length < 3; i++) {
      for (const id of ["lampman.1", "fitter.1", "signalman.1"]) if (!p.tickets.includes(id) && P.canEnter(ctx, id).ok) P.enter(ctx, id);
      const sitting = P.slice(ctx).slots.filter(Boolean).map((e) => e!.id);
      if (p.charge >= 20 && !R.canStart(ctx, 1)) {
        const b0 = p.brass;
        practicalDescent(ctx, sitting.includes("lampman.1") ? { seen: 10, faces: 2 } : { seen: 5, faces: 2 });
        brassUp += Math.max(0, p.brass - b0);
        descents++;
        if (struck.length === 2 && !toTwo) toTwo = descents;
      }
      w.soundWhistle();
    }
    const trades = new Set(struck.map((x) => x.split(".")[0]));
    check(trades.size >= 2 && toTwo > 0, `seed ${seed}: tickets in ${trades.size} trades within two weeks, the second in descent ${toTwo}: ${struck.join("; ")}`);
    const left = P.slice(ctx).slots.filter(Boolean).map((e) => `${e!.id} best ${e!.best?.got.join(", ")}`).join("; ");
    check(struck.length === 3, `seed ${seed}: all three Level 1 practicals read from the Deep's descent and slip are passed, in ${descents} descents${left ? `. Still entered: ${left}` : ""}`);
    console.log(`  seed ${seed}: the descents brought up ${brassUp} brass`);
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
  // Any good the order still has room for (keeper four: with R9's wage the understudies filled the first good first).
  for (const o of orders) {
    for (const x of o.goods) { const g = x.g; p.store[g] = 20; if (T.playerLoad(ctx, o.id, g, 3) === null) { loadedOk = true; break; } }
    if (loadedOk) break;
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
function era(seed: number, weeks: number, people = 24): { at: Record<number, number[]>; json: string } {
  const w = new World(newWorld(seed, "you", people)); w.use(SYSTEMS); const at: Record<number, number[]> = {};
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
  for (const seed of QUICK ? [] : [1961, 7, 42]) {
    const b = era(seed, 4, 6);
    console.log(`  seed ${seed}, a town of 6: week 4 ${sum(b.at[4]!)} tickets among 5 understudies`);
  }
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
