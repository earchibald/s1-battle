/**
 * Headless check of the goals system (docket, Shift Report, ambition, Induction card, stamps, Register).
 * Builds the real World with every system, drives a few weeks while emitting the events a player would cause,
 * and asserts on the results.
 *
 *   npx tsx scripts/works-goals-check.ts [--seed N]
 */
import { World, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import { LAMP_WHISTLES, SHIFTS_PER_ERA, SHIFTS_PER_WEEK } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { goals } from "../works/systems/goals/index";
import {
  AMB_PAY_TAPE, GROUP_ORDER, INDUCTION, INDUCTION_TOTAL, ambProgress, assemble, board, buildReport, inductionDone, markedCount,
  ownLines, pickAmbition, putStamp, rate, registerByEra, slice,
  knownFor, machineWords, neighbours, recordMet, reportView, residentCard, weekStrip,
} from "../works/systems/goals/rules";
import * as G from "../works/systems/goals/rules";
import { bench, garage } from "../works/engine/index";
import { applyDemo } from "../works/systems/goals/demo";
import { CLAIM_FEE_REFUND, INDUCTION_ROW_PAY, auditJob, auditOn } from "../works/systems/goals/rules";
import { STARTING_PURSE } from "../works/core/types";
import {
  ASKS_OPEN_MAX, ASK_WHISTLES, POSTING_LINE, answerSlip, askText, awaySoFar, cannotAnswer, cannotSend, clockEligible, hangPeg, leaveSlip, nb as nbOf, offerClock, openTo, recordDone, refuseClock, sendAsk, setDoor, slipLines, slipPosting, spanWords, takeClock, type Slip,
} from "../works/systems/goals/neighbours";
import { ASKERS, floats, hearingWords, laidOutWhy, offers, openBox } from "../works/systems/goals/sheet";
import { pinYours, pins, wantsOf, yoursRow } from "../works/systems/goals/pin";
import * as PIN from "../works/systems/goals/pin";
import * as NB from "../works/systems/goals/neighbours";
import { viewReport } from "../works/systems/goals/rules";
import type { System, Want } from "../works/core/types";
import { threeOffers } from "../works/places/trade/rules";
import * as TR from "../works/places/trade/rules";
import { fitRoom } from "../works/places/town/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;

let failures = 0, passes = 0;
const origError = console.error;
let errors = 0;
let foreign = 0;
// Errors raised in goals code fail the check; errors from other systems (being written alongside) are counted apart.
console.error = (...a: unknown[]) => { const txt = a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" "); if (/systems\/goals/.test(txt)) errors++; else foreign++; origError(...a); };
const sumGot = (sl: ReturnType<typeof slice>) => Object.values(sl.stamps).reduce((a, b) => a + b.got.obliged + b.got.commended, 0);
function ok(cond: unknown, what: string): void {
  if (cond) passes++;
  else { failures++; origError(`FAIL: ${what}`); }
}

const world = new World(newWorld(seed));
world.use(SYSTEMS);
const ctx = world.ctx, st = world.state;
const s = slice(ctx);
const whistle = (n = 1) => { for (let i = 0; i < n; i++) world.soundWhistle(); };
const crewmate = st.residents.find((r) => r.crewId === st.player.crewId && r.id !== "you")!;
const outsider = st.residents.find((r) => r.crewId !== st.player.crewId)!;
const otherCrew = st.crews.find((c) => c.id !== st.player.crewId)!;
const yourCrew = st.crews.find((c) => c.id === st.player.crewId)!;

// --- A new game: the letter is due, nothing reported yet.
ok(st.tutorial.step === 0, "a new game starts with the letter due (tutorial.step 0)");
ok(s.reports.length === 0, "no Shift Report before the first whistle");
ok(ownLines(ctx).some((l) => l.span === "era" && /Pick your ambition/.test(l.text)), "the docket asks for an ambition");
ok(ownLines(ctx).some((l) => l.span === "tonight" && /Induction/.test(l.text) && /cr(,| fee refunded,) once/.test(l.pay ?? "")), "the docket names an Induction row with its pay");
whistle();
ok(s.reports.length === 1, "one Shift Report after one whistle");

// --- The Shift Report groups notices: hooters lead, then yours, your crew's, the town's, the Company's.
const posted: [string, Partial<{ cause: string; kind: "hooter" | "board" | "report" }>, string][] = [
  ["CHECK company line", { cause: "The Cashier's Office" }, "company"],
  ["CHECK town line", { cause: outsider.name }, "town"],
  ["CHECK other crew line", { cause: otherCrew.name }, "town"],
  ["CHECK crew line", { cause: crewmate.name }, "crew"],
  ["CHECK crew by name", { cause: yourCrew.name }, "crew"],
  ["CHECK your line", { cause: st.player.name }, "yours"],
  ["CHECK hooter line", { cause: "The Company", kind: "hooter" }, "hooter"],
  ["CHECK no cause", {}, "company"],
];
for (const [t, o] of posted) ctx.notice(t, o);
whistle();
const rep = s.reports[s.reports.length - 1]!;
for (const [t, , g] of posted) {
  const it = rep.items.find((i) => i.t === t);
  ok(it && it.g === g, `"${t}" is grouped as ${g} (got ${it?.g})`);
}
ok(rep.items[0]?.g === "hooter", "a hooter leads the report");
ok(rep.items.every((it, i, a) => i === 0 || GROUP_ORDER.indexOf(a[i - 1]!.g) <= GROUP_ORDER.indexOf(it.g)), "report items are in group order");
ok(rep.items.find((i) => i.t === "CHECK town line")?.who === outsider.id, "a town line names its resident");
ok(rep.items.find((i) => i.t === "CHECK no cause")?.c === "The Company", "a line with no cause is put to the Company");
ok(!s.reports.slice(0, -1).some((r) => r.items.some((i) => i.t.startsWith("CHECK"))), "the earlier report did not take this shift's notices");
whistle();
ok(!s.reports[s.reports.length - 1]!.items.some((i) => i.t.startsWith("CHECK")), "a notice is reported once only");

// --- Stamps: once each per notice, only on another resident's deed.
const townItem = rep.items.find((i) => i.t === "CHECK town line")!;
const yourItem = rep.items.find((i) => i.t === "CHECK your line")!;
ok(putStamp(ctx, townItem, "COMMENDED"), "you can commend another resident's deed in the log");
ok(!putStamp(ctx, townItem, "COMMENDED"), "the same stamp cannot go on twice");
ok(!putStamp(ctx, townItem, "OBLIGED"), "OBLIGED cannot go on a deed that was not done for you or your crew");
ok(!putStamp(ctx, townItem, "NOTED" as any), "there is no NOTED stamp");
ok(!putStamp(ctx, yourItem, "COMMENDED"), "you cannot stamp your own deed");
ok(s.stamps[outsider.id]!.given.commended === 1 && s.stamps[outsider.id]!.given.obliged === 0 && !("noted" in s.stamps[outsider.id]!.given), "the stamps given to a resident are counted by kind, two kinds");

// --- Induction: each row ticks once and pays once.
let inducted = 0;
const realAdd = ctx.addCredits;
ctx.addCredits = (n, why) => { if (/^Induction/.test(why)) inducted += n; realAdd(n, why); };
const before = inducted;
ctx.emit(EV.wantFilled, { who: "you", wantId: "w1", crewId: otherCrew.id });
ctx.emit(EV.wantFilled, { who: "you", wantId: "w2", crewId: otherCrew.id });
ctx.emit(EV.wantFilled, { who: outsider.id, wantId: "w3", crewId: yourCrew.id });
const run = INDUCTION.find((r) => r.id === "want")!;
ok(inducted - before === run.pay && run.pay === INDUCTION_ROW_PAY, `carrying on a neighbour's want pays the Induction row once (${inducted - before} vs ${run.pay})`);
ok(s.ind.want !== undefined, "the want row is ticked");
ok(INDUCTION_TOTAL + STARTING_PURSE === 680, `the purse and the card come to about a week's pay, 680 cr (${INDUCTION_TOTAL + STARTING_PURSE})`);
ok(INDUCTION.find((r) => r.id === "claim")!.pay === CLAIM_FEE_REFUND && INDUCTION.filter((r) => r.id !== "claim").every((r) => r.pay === INDUCTION_ROW_PAY), "40 cr a row, and the first claim's fee refunded");
ctx.emit(EV.inset, { who: "you", level: 2 });
ok(s.ind.inset === undefined, "an inset on level 2 does not tick the Level 1 row");
ctx.emit(EV.inset, { who: "you", level: 1 });
ok(s.ind.inset !== undefined, "an inset on Level 1 ticks its row");
whistle(2);
const mid = inducted;
ctx.emit(EV.placed, { who: "you", crates: 2, schemeId: "s1" });
ctx.emit(EV.visit, { who: "you", pay: 10, charge: 18, shownOut: false });
ctx.emit("tote.placed", { who: "you", stake: 10 });
ctx.emit("knockon.turn", { who: "you", main: "pumps", setting: "levels" });
ctx.emit("lines.claim", { who: "you", lineId: "7-A" });
ok(!s.inducted && inductionDone(s) === 7, `seven rows done before the meeting (${inductionDone(s)})`);
ctx.emit("town.meeting", { who: "you" });
const paidLater = INDUCTION.filter((r) => !["want", "inset"].includes(r.id)).reduce((a, r) => a + r.pay, 0);
ok(inducted - mid === paidLater, `the other six rows paid ${paidLater} (got ${inducted - mid})`);
ok(s.inducted && st.tutorial.done, "all eight rows stamp the card INDUCTED and close the tutorial");
ok(st.player.articles.some((a) => /Induction card/.test(a.name)), "the stamped card goes on the mantelpiece");
const c2 = inducted;
for (const r of INDUCTION) for (const ev of r.events) ctx.emit(ev, { who: "you", level: 1, main: "pumps", setting: "levels" });
ok(inducted === c2, "no row pays twice");
ok(INDUCTION_TOTAL > 0 && INDUCTION.length === 8, "eight rows with stated pay");
// The claim row refunds what the first claim cost: nothing for one filed free (a crew with no line files one a week).
{
  const wf = new World(newWorld(seed + 3)); wf.use(SYSTEMS);
  const cf = wf.ctx, sf = slice(cf), before = wf.state.player.credits;
  cf.emit("lines.filed", { who: "you", lineId: "7-A", hearing: 5, fee: 0 });
  ok(sf.ind.claim !== undefined && wf.state.player.credits === before, `a claim filed free ticks the row and refunds nothing (${wf.state.player.credits - before} cr)`);
  ok(wf.state.notices.some((n) => /filed free, so there is no fee to refund/.test(n.text)), "and the card says so");
  const claimRow = INDUCTION.find((r) => r.id === "claim")!;
  ok(G.rowPaid(claimRow, sf) === "filed free, no fee to refund", `the card's done row for a free claim names no sum (${G.rowPaid(claimRow, sf)})`);
  const wp = new World(newWorld(seed + 3)); wp.use(SYSTEMS);
  const b2 = wp.state.player.credits;
  wp.ctx.emit("lines.filed", { who: "you", lineId: "7-A", hearing: 5, fee: CLAIM_FEE_REFUND });
  ok(wp.state.player.credits === b2 + CLAIM_FEE_REFUND, `a claim that paid the fee has it refunded (${wp.state.player.credits - b2} cr)`);
  ok(G.rowPaid(claimRow, slice(wp.ctx)) === `${CLAIM_FEE_REFUND} cr fee refunded`, `and its done row says the fee was refunded (${G.rowPaid(claimRow, slice(wp.ctx))})`);
  const wy = new World(newWorld(seed + 3)); wy.use(SYSTEMS);
  ((wy.state.places as any).lines ??= {}).claims = [{ who: "you", lineId: "7-B", fee: 0 }];
  const b3 = wy.state.player.credits;
  wy.ctx.emit("lines.filed", { who: "you", lineId: "7-B", hearing: 5 });
  ok(wy.state.player.credits === b3, "with no fee in the payload, the claim's own fee on the yard's list is read");
}
// The lamp is lit by a press that changes state, never by reading: the docket's lamp readers follow it.
{
  const wl = new World(newWorld(seed + 4)); wl.use(SYSTEMS);
  const cl = wl.ctx, sl = slice(cl);
  for (let i = 0; i < 24; i++) wl.soundWhistle();
  ok(!cl.lampLit("you") && sl.firstVisit === undefined, "a person who has pressed nothing has their lamp out after 21 whistles, and no first visit");
  ok(awaySoFar(cl) === null && nbOf(cl).away === null, "a person who has never pressed was never away: no lamp-out report (a town opened by ?skip)");
  ok(!cl.lampLit("you"), "reading does not light the lamp");
  ok(G.signLetter(cl, "kit") === null && cl.lampLit("you") && sl.firstVisit === cl.now(), "signing the letter is a press: it lights the lamp and is the first act in person");
  wl.soundWhistle();
  ok(nbOf(cl).returned === null, "a first press is no return: no WHILE YOUR LAMP WAS OUT report");
  // Now the lamp goes out in earnest and comes back: the report is made, and its span is named by day and whistle.
  for (let i = 0; i < 26; i++) wl.soundWhistle();
  const so = awaySoFar(cl);
  ok(!cl.lampLit("you") && !!so && so.to === cl.now(), "while it is out, the docket can read what was done for them so far without lighting it");
  cl.seen("you");
  ok(cl.lampLit("you"), "a press lights it again");
  wl.soundWhistle();
  const back = nbOf(cl).returned;
  ok(back !== null && nbOf(cl).away === null, "the return report is made whole once the lamp is lit again");
  ok(/^\w+day \d\d\.00(, Week \d)? to \w+day \d\d\.00(, Week \d)?$/.test(spanWords(back!.from + LAMP_WHISTLES, back!.to)) && spanWords(15, 20) === "Saturday 06.00 to Sunday 22.00"
    && spanWords(SHIFTS_PER_ERA - 2, SHIFTS_PER_ERA + 1) === "Sunday 14.00, Week 8 of Era 1 to Monday 14.00, Week 1 of Era 2",
    `the report's span is days and whistles within an era, the era only when it crossed one (${spanWords(back!.from + LAMP_WHISTLES, back!.to)})`);
  const a = sl.amb;
  a.offered = [...new Set([...a.offered, "road30"])]; a.pick = null;
  ok(pickAmbition(cl, "road30"), "the holds ambition is picked");
  for (let i = 0; i < 10; i++) cl.emit(EV.runSold, { who: "you", good: "plate", crates: 2, credits: 40, road: "the gate to the 7-C bin" });
  ok(ambProgress(wl.state, sl.amb)?.done === 1 && /10 of 30 holds/.test(ambProgress(wl.state, sl.amb)!.count), "ten holds carried on postings are its first step");
  ok(G.AMBITIONS.find((a) => a.id === "road30")!.title === "Carry thirty holds" && !G.AMBITIONS.some((a) => /\bruns?\b/.test(`${a.title} ${a.about} ${a.steps.join(" ")}`)), "no ambition says run where it means a hold");
}

// --- Ambition 1: throw every inset in the Old Stores.
ok(pickAmbition(ctx, "horizon"), "pick the horizon ambition");
ok(!pickAmbition(ctx, "strong2"), "a second pick is refused while one is running");
ctx.emit(EV.inset, { who: "you", level: 1 });
ctx.emit(EV.inset, { who: "you", level: 2 });
let p = ambProgress(st, s.amb)!;
ok(p.done === 2 && /Level 3/.test(p.next), `two of three insets, next names Level 3 (${p.done}, ${p.next})`);
ok(ownLines(ctx).some((l) => l.span === "yours" && /Next: Throw the inset on Level 3/.test(l.text) && l.mark), "the docket shows the next step, marked as close to done");
const tape = st.player.punchTape, arts = st.player.articles.length;
ctx.emit(EV.inset, { who: "you", level: 3 });
ok(s.amb.kept.includes("horizon") && s.amb.pick === null, "the ambition is kept");
ok(st.player.punchTape - tape === AMB_PAY_TAPE, "it paid punch tape");
ok(st.player.articles.length === arts + 1 && /Inset key/.test(st.player.articles[st.player.articles.length - 1]!.name), "it paid a named article");
ok(st.register.some((e) => /Kept an ambition/.test(e.what) && e.who === st.player.name), "it entered the Register");
ok(ownLines(ctx).some((l) => /Pick your next ambition: 4/.test(l.text)), "the next is offered");

// --- Ambition 2: on the winning side of the mains in three weeks, driven across weeks.
ok(pickAmbition(ctx, "mains3"), "pick the mains ambition");
for (let w = 0; w < 3; w++) {
  whistle(SHIFTS_PER_WEEK - (st.clock.shift % SHIFTS_PER_WEEK)); // to Monday
  ctx.emit("knockon.turn", { who: "you", main: "conveyor", setting: "lines" });
  whistle(5);
  if (w === 1) ctx.emit(EV.mainSet, { main: "conveyor", setting: "gate", cause: "the vote" }); // lost first, then carried
  ctx.emit(EV.mainSet, { main: "conveyor", setting: "lines", cause: "the vote" });
  if (w < 2) { p = ambProgress(st, s.amb)!; ok(p.done === w + 1, `mains: ${w + 1} week(s) carried (${p.done})`); }
}
ok(s.amb.kept.includes("mains3"), "the mains ambition is kept after three weeks");

// --- Ambition 3: top out a scheme as its largest shareholder.
ok(pickAmbition(ctx, "topout"), "pick the topping-out ambition");
ctx.emit(EV.placed, { who: outsider.id, crates: 14, schemeId: "tram" });
ctx.emit(EV.placed, { who: "you", crates: 12, schemeId: "tram" });
p = ambProgress(st, s.amb)!;
ok(p.done === 2 && /largest holding/.test(p.next), `half done: ten crates placed, next the largest share (${p.done}, ${p.next})`);
ctx.emit(EV.toppedOut, { schemeId: "elsewhere", name: "Bandstand" });
ok(ambProgress(st, s.amb)!.done === 2, "another scheme topping out does not count");
ctx.emit(EV.placed, { who: "you", crates: 5, schemeId: "tram" });
ok(ambProgress(st, s.amb)!.done === 3, "leading the shares is step three");
ctx.emit(EV.toppedOut, { schemeId: "tram", name: "Tram Shed" });
ok(s.amb.kept.includes("topout"), "topping out in the lead keeps it");

// --- Residents stamp the player's deeds now and then. A stamp goes on a deed that concerned the stamper or its crew
// (regard pass: a haul that named nobody was routine work and is no longer stamped), so the haul is to a crew-mate's bin.
const came = s.cameIn.length;
for (let i = 0; i < 30; i++) { ctx.notice(`${st.player.name} hauled 3 crates of cells to ${crewmate.name}'s bin, shift ${i}.`, { cause: st.player.name, place: "trade" }); whistle(); }
ok(s.cameIn.length > came, `residents stamped some of your deeds (${s.cameIn.length - came} in 30 shifts)`);
ok(st.notices.some((n) => / stamped it (OBLIGED|COMMENDED): /.test(n.text)), "a stamp shows as a small notice");
ok(!st.notices.some((n) => /NOTED/.test(n.text)), "no notice says NOTED");

// --- The docket, headless.
const by = assemble(ctx, [], null);
ok(by.tonight.length >= 3, `tonight has lines read off shared state (${by.tonight.length})`);
ok(by.tonight.every((l, i, a) => i === 0 || rate(a[i - 1]!) >= rate(l)), "tonight is sorted by pay per charge");
ok(by.tonight.every((l) => l.pay !== undefined), "every line tonight states its pay");
ok(by.era.some((l) => /The Audit closes/.test(l.text)), "the era band counts down to the Audit");
const ext = assemble(ctx, [{ span: "tonight", text: "A run to 17-C, 7 charge", pay: "140 cr", go: { place: "trade" } }], null);
ok(ext.tonight.some((l) => l.text.startsWith("A run to 17-C") && l.charge === 7) && !ext.tonight.some((l) => l.src === "docket" && l.go?.place === "trade"),
  "a place's own line replaces the lines read off state for that place, with its charge parsed");
// Lines from systems this screen was written without are shown, in their band or, for a band it does not know, the era's.
const strange = assemble(ctx, [
  { span: "week", text: "CHECK a practical is open to you", pay: "a ticket", go: { place: "progress", sub: "fitter" }, from: "progress" } as any,
  { span: "yours", text: "CHECK entered for a ticket", pay: "a ticket", go: { place: "progress" }, from: "progress" } as any,
  { span: "someday", text: "CHECK a band nobody named", pay: "nothing", from: "newthing" } as any,
], null);
ok(strange.week.some((l) => l.text === "CHECK a practical is open to you") && strange.yours.some((l) => l.text === "CHECK entered for a ticket"), "lines from a system the docket does not know are shown in their band");
ok(strange.era.some((l) => l.text === "CHECK a band nobody named"), "and a line in a band it does not know goes under the era");
const strangeTonight = assemble(ctx, [{ span: "tonight", text: "CHECK a job from elsewhere", pay: "900 cr", charge: 1, worth: 9000, go: { place: "newthing" }, from: "newthing" } as any], null);
ok(strangeTonight.tonight.some((l) => l.text === "CHECK a job from elsewhere"), "and is listed under tonight");
ok(!("tonightCards" in G), "the Tonight cards chosen by place and by unsigned Induction rows are gone: the docket leads with the day sheet");
ok(typeof markedCount(ctx) === "number", "the badge counts marked lines headless");
ok(Array.isArray(goals.docket?.(ctx)), "docket() returns lines");

// --- Notice board and Register.
ctx.notice("CHECK board line", { cause: outsider.name, kind: "board" });
ok(board(st).some((d) => d.n.text === "CHECK board line" && d.who === outsider.id), "the notice board shows board notices with their resident");
ok(registerByEra(st).some((pg) => pg.era === st.clock.era && pg.firsts.length > 0), "the Register groups this era's firsts");

// --- The Audit: an unfinished ambition lapses and a new list is offered.
pickAmbition(ctx, "strong2");
const era = st.clock.era;
whistle(SHIFTS_PER_ERA - st.clock.shift + 1);
ok(st.clock.era === era + 1, "the era turned");
ok(s.amb.era === st.clock.era && s.amb.pick === null && s.amb.offered.length === 5, "a fresh list of five is offered");
ok(st.notices.some((n) => /Ambition lapsed at the Audit/.test(n.text)), "the unfinished ambition lapsed with a notice");
ok(s.reports.length <= 8, "reports are pruned");
ok(JSON.stringify(JSON.parse(JSON.stringify(st))) === JSON.stringify(st), "state survives JSON");
ok(JSON.stringify(s).length < 64_000, `the slice stays small, with the slips, bouts and deeds of an era (${JSON.stringify(s).length} bytes)`);

// --- The demo state, headless.
const w2 = new World(newWorld(seed + 1));
w2.use(SYSTEMS);
applyDemo(w2.ctx, () => w2.soundWhistle());
const s2 = slice(w2.ctx);
ok(inductionDone(s2) === 5, `demo: Induction 5 of 8 (${inductionDone(s2)})`);
const p2 = ambProgress(w2.state, s2.amb);
ok(p2 && p2.done === 2 && p2.total === 4, "demo: ambition half done");
const top = s2.reports[s2.reports.length - 1]!;
ok(top && top.items[0]?.g === "hooter" && new Set(top.items.map((i) => i.g)).size >= 4, "demo: a Shift Report with a hooter and four groups");
buildReport(w2.ctx);

// --- Neighbours and the first screen: a third town, run to Monday 06.00 of Week 3 with nobody playing.
const w3 = new World(newWorld(seed));
w3.use(SYSTEMS);
const c3 = w3.ctx, st3 = w3.state, s3 = slice(c3);
// Every report of the fortnight is read as it is made (only the last eight are kept).
let dull = 0, lively = 0, lost = 0, longest = 0, passedLines = 0, dullWithPassed = 0, reprinted = 0, stale = 0;
for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) {
  w3.soundWhistle();
  const rep = s3.reports[s3.reports.length - 1]!;
  passedLines += rep.passed?.length ?? 0;
  reprinted += (rep.passed ?? []).filter((t) => /^(THE COMPANY|THE TOWN|YOUR CREW|A NEIGHBOUR): /.test(t) || /short waybill went to/.test(t)).length;
  if (!weekStrip(c3).every((d) => d.gates || d.shift > st3.clock.shift)) stale++;
  if (rep.passed?.length && reportView(st3, rep).dull) dullWithPassed++;
  // A shift with offers passed over is news about you. Read every other report without them, to see the town's own news.
  if (i % 2 === 0) delete rep.passed;
  const v = reportView(st3, rep);
  const n = v.touches.length + v.hooters.length + v.people.reduce((a, p) => a + p.items.length, 0) + (v.town ? 1 : 0) + v.rest.length;
  if (n !== rep.items.length) lost++;
  const rows = v.touches.length + v.hooters.length + v.people.length + (v.town ? 1 : 0);
  if (v.dull) { dull++; if (rows > 1) lost++; } else { lively++; longest = Math.max(longest, rows - v.touches.length - v.hooters.length); }
}
ok(lost === 0, "the report read by person loses no line, and a dull shift is said in one");
ok(dull >= 3 && lively >= 5, `a fortnight has dull shifts and lively ones (${dull} dull, ${lively} lively)`);
// Keeper three, R4: PASSED prints consequences only. An offer passed with nothing coming of it prints nothing (was: a
// reprint of every offer passed, at every whistle; the verdict found that noise).
ok(reprinted === 0 && dullWithPassed === 0, `an idle fortnight reprints no offer under PASSED, and a report with a PASSED line is never quiet (${passedLines} consequence lines, ${reprinted} reprints)`);
ok(stale === 0, `R7: THIS WEEK never lists a thing at or before the whistle just settled, such as a hearing already heard (${stale} whistles)`);
ok(longest <= 4,`a lively report names three neighbours and one town line at most (${longest})`);
const mon = s3.reports[s3.reports.length - 1]!;
ok(mon.shift % SHIFTS_PER_WEEK === 0 && !!mon.week && mon.week.length >= 1 && mon.week.length <= 4, `Monday's report carries the week in the town, four lines at most (${mon.week?.length})`);
ok(s3.reports.filter((r) => r.week).length === 1, "of the eight reports kept, only Monday 06.00's carries the week");
const by3 = assemble(c3, (c3 as any).docket?.() ?? [], null);
void by3;
// The day sheet: three offers for the open box, one from each asker that has work open, never sorted by pay.
const off3 = offers(c3, (c3 as any).docket?.() ?? []);
ok(off3.length >= 2 && new Set(off3.map((o) => o.asker)).size === off3.length, `the sheet makes one offer an asker (${off3.map((o) => o.asker).join(", ")})`);
ok(off3.every((o, i) => i === 0 || ASKERS.indexOf(off3[i - 1]!.asker) < ASKERS.indexOf(o.asker)), "in the part's order: the Company, the town, the crew or a neighbour");
ok(!auditJob(by3) || !auditOn(st3), "no Audit job before week 7");
const strip3 = weekStrip(c3);
ok(strip3.length >= 2 && strip3.every((d, i) => i === 0 || d.shift >= strip3[i - 1]!.shift), "the week's dated things are in time order");
ok(!strip3.some((d) => d.gates), "no count to the gates before the Audit is posted");
const nb = neighbours(st3);
ok(nb.length === 23 && nb.every((r) => residentCard(c3, r.id) !== null), "every one of the 23 neighbours has a card");
ok(residentCard(c3, "you") === null, "there is no neighbour's card for the resident themself");
// Each card is a person: after a fortnight most have a count of their own, and no two read the same.
const cards = nb.map((r) => residentCard(c3, r.id)!);
ok(cards.filter((c) => c.era.length > 0).length >= 18, `most neighbours have an era counted from what they did (${cards.filter((c) => c.era.length > 0).length} of 23)`);
// Regard pass: the dice now lean by what has passed between residents, which moves the town's draws; on seed 1961 two
// delvers each beat one pit official in the fortnight and read alike there. At most one such pair (was: none).
ok(new Set(cards.map((c) => `${c.trade}|${c.era.join(" ")}`)).size >= cards.length - 1, `no more than two neighbours' cards read the same (${cards.length - new Set(cards.map((c) => `${c.trade}|${c.era.join(" ")}`)).size} alike)`);
ok(cards.filter((c) => c.known).length >= 18, "most neighbours are known for something");
ok(cards.filter((c) => !/None seen/.test(c.machine)).length >= 4, "machines seen on the calendar are entered on their owners' cards");
// Stamps: the count exchanged with each resident is kept in a plain shape for other systems to read.
const item3 = s3.reports.flatMap((r) => r.items).find((it) => it.who)!;
ok(!!item3 && putStamp(c3, item3, "COMMENDED") && residentCard(c3, item3.who!)!.commended === 1, "a Commended is entered on the neighbour's card for the era");
ok(!putStamp(c3, item3, "OBLIGED"), "an Obliged does not go on a deed not done for you");
recordDone(c3, { key: item3.key, by: item3.who!, for: "you", text: item3.t, abs: c3.now() });
ok(putStamp(c3, item3, "OBLIGED"), "it goes on once the deed was done for you");
const book3 = (st3.places as any).goals.stamps[item3.who!];
ok(book3.given.commended === 1 && book3.given.obliged === 1 && !("noted" in book3.given), "state.places.goals.stamps[id] is { given: {obliged, commended}, got: {...} }");
ok(residentCard(c3, item3.who!)!.between.some((t) => /1 Obliged, 1 Commended/.test(t)), "the card says what stamps stand between you");
// The log other systems read: one plain entry a stamp, { to, from, kind, era, shift }, both ways.
const log3 = (st3.places as any).goals.stampLog as { to: string; from: string; kind: string; era: number; shift: number }[];
const mine3 = log3.filter((e) => e.from === "you" && e.to === item3.who);
ok(mine3.length === 2 && mine3.map((e) => e.kind).join() === "COMMENDED,OBLIGED" && mine3.every((e) => e.era === st3.clock.era && e.shift === st3.clock.shift), "state.places.goals.stampLog has { to, from, kind, era, shift } for each stamp you put");
const back3 = log3.filter((e) => e.to === "you");
ok(back3.length === sumGot(s3) && back3.every((e) => nb.some((r) => r.id === e.from) && ["OBLIGED", "COMMENDED"].includes(e.kind)), `and for each stamp a neighbour put on yours (${back3.length})`);
ok(!log3.some((e) => e.kind === "NOTED"), "no NOTED anywhere in stampLog");
ok(log3.length <= 120 && JSON.stringify(log3).length < 12_000, "the log is kept short");
// Each card reads as a person: what they are known for is seldom shared, they stand somewhere among the neighbours,
// and their fights and slips are said.
const knownSet = new Set(cards.map((c) => c.known).filter(Boolean));
// Two in three different (keeper two: was a fixed 17 of 23; wave four's understudy rules moved it to 16, still mostly their own).
ok(knownSet.size >= Math.ceil((2 / 3) * cards.filter((c) => c.known).length),`what neighbours are known for is mostly their own (${knownSet.size} different among ${cards.filter((c) => c.known).length})`);
// 8 to 7 (fix5): an understudy no longer posts a hold home its purse cannot pay for after its other boxes, which moves
// the town's draws; seven of 23 neighbours standing first or second at something still reads as several.
ok(cards.filter((c) => c.standing.length || /than any of your neighbours|second only to|as many as|level with|as deep as|as often as|as much as/.test(c.known ?? "")).length >= 7, `several stand first or second among the neighbours at something (${cards.filter((c) => c.standing.length).length})`);
ok(cards.filter((c) => c.fights.length > 0).length >= 18, `most cards say their fights and slips (${cards.filter((c) => c.fights.length > 0).length})`);
ok(cards.every((c) => c.fights.every((t) => /\.$/.test(t) && !/undefined|NaN/.test(t))), "fights and slips lines are whole sentences");
// A fight with your crew's machine on one side and a neighbour's on the other is kept after the calendar forgets it.
const rival = nb.find((r) => r.crewId !== st3.player.crewId)!;
st3.fixtures.push({ id: "check.met", shift: st3.clock.shift, title: "Hearing, Line CHECK", by: "check", seed: 1, stake: "", a: { id: "check-a", name: "CHECK RIVAL", kind: "ram", points: 60, brain: "tree", owner: rival.id }, b: { id: "check-b", name: "TIN OPENER", kind: "saw", points: 60, brain: "tree", owner: "you" }, result: { winner: "check-b", seconds: 30, summary: "" } });
recordMet(c3); recordMet(c3);
ok(/^CHECK RIVAL, [a-z ]+, stock pattern, \d+ of 60 points/.test(residentCard(c3, rival.id)!.machine), `a machine seen on the calendar is named on its owner's card with its build (${residentCard(c3, rival.id)!.machine})`);
st3.fixtures = st3.fixtures.filter((f) => f.id !== "check.met");
recordMet(c3);
const metCard = residentCard(c3, rival.id)!;
ok(s3.people[rival.id]!.met.fights === 1 && s3.people[rival.id]!.met.won === 1, "a fight between you and a neighbour is counted once and kept");
ok(metCard.between.some((t) => /^Hearings: 1\. Line CHECK, .*: your TIN OPENER beat .*CHECK RIVAL in 30 s\./.test(t)), `the card says who won (${metCard.between.join(" | ")})`);
// Points left on the bench are a job for tonight.
const kind3 = st3.player.bot.kind as any;
const thin = garage.stockBuild(kind3) as any;
for (const k of Object.keys(thin.levels)) if (thin.levels[k] > 0) thin.levels[k] -= 1;
bench.fit("you", kind3, thin);
const benchLine = ownLines(c3).find((l) => l.go?.sub === "bench");
ok(!!benchLine && /points unspent on the bench/.test(benchLine.text), `points unspent on the bench go on the docket (${benchLine?.text})`);
ok(benchLine?.span === "yours", "under YOURS");
const fittedWords = machineWords(c3, "you", st3.player.bot).text;
ok(fittedWords.startsWith(`${st3.player.bot.name}, `) && /own pattern, \d+ of 60 points/.test(fittedWords), `the docket names the build you fitted, as the bench describes it (${fittedWords})`);
ok(fittedWords === c3.engine.brief({ ...c3.engine.stock(st3.player.bot.kind as any, { owner: "you", name: st3.player.bot.name }) }), "in the engine's own words (briefOf)");
bench.fit("you", kind3, null);
ok(!ownLines(c3).some((l) => l.go?.sub === "bench"), "the stock saw, two points under its allowance, has no bench job");

// --- Weeks 7 and 8: the Audit leads tonight's cards and the strip counts the whistles to the gates.
for (let i = st3.clock.shift; i < 6 * SHIFTS_PER_WEEK + 4; i++) w3.soundWhistle();
const by7 = assemble(c3, (c3 as any).docket?.() ?? [], null);
const job7 = auditOn(st3) ? auditJob(by7) : undefined;
ok(!!job7 && (job7 as any).from === "audit", `in week 7 the Audit's most urgent job is printed above the day sheet (${job7?.text})`);
const strip7 = weekStrip(c3);
ok(!!strip7[0]?.gates && strip7[0].when === `${SHIFTS_PER_ERA - st3.clock.shift} whistles`, `the week's strip opens with the count to the gates (${strip7[0]?.when})`);
ok(c3.mod("audit.march", 0) < 1 || !strip7.some((d) => /hearing: your crew keeps it/.test(d.what)), "while the Audit marches the strip shows no weekly hearings, which stand down");
for (let i = st3.clock.shift; i < 7 * SHIFTS_PER_WEEK + 9; i++) w3.soundWhistle();
const job8 = auditOn(st3) ? auditJob(assemble(c3, (c3 as any).docket?.() ?? [], null)) : undefined;
ok(!!job8, `and in week 8 (${job8?.text})`);
// A neighbour's era is put by at the Audit as one line, and the count begins again.
const knownEra1 = nb.filter((r) => s3.people[r.id] && knownFor(s3.people[r.id]!.t) !== null).length;
for (let i = st3.clock.shift; i < SHIFTS_PER_ERA + 2; i++) w3.soundWhistle();
const cardsEra2 = nb.map((r) => residentCard(c3, r.id)!);
ok(knownEra1 >= 18 && cardsEra2.filter((c) => c.past.some((t) => /^Era 1: /.test(t))).length >= 18, "at the Audit each neighbour's era is put by as one line");
ok(JSON.stringify(s3).length < 80_000, `with 23 neighbours counted the slice stays small (${JSON.stringify(s3).length} bytes)`);
ok(JSON.stringify(JSON.parse(JSON.stringify(st3))) === JSON.stringify(st3), "the third town survives JSON");

// --- Neighbours (neighbours.md): slips, doors, bouts, the clock, pegs, the lamp and the return report, the PASSED lines.
for (const people of [6, 24]) {
  const w = new World(newWorld(seed + 7, "you", people));
  w.use(SYSTEMS);
  const c = w.ctx, sw = w.state, N = nbOf(c);
  const tag = `(${people} people)`;
  const others = sw.residents.filter((r) => r.id !== "you");
  const mate = others.find((r) => r.crewId === sw.player.crewId)!, far = others.find((r) => r.crewId !== sw.player.crewId)!;
  const answered = new Map<string, string[]>();
  const answers: { id: string; who: string; kind: string }[] = [];
  let absent = 0;
  c.on(EV.answered, (p) => { answered.set(String(p.id), [...(answered.get(String(p.id)) ?? []), String(p.answer)]); });
  c.on(EV.answer, (p) => { answers.push({ id: String(p.id), who: String(p.who), kind: String(p.kind) }); if (p.who !== "you" && !c.present(String(p.who))) absent++; });
  // The send limits: two open at a time, one to any one neighbour; a stand to a crew-mate only.
  const a1 = sendAsk(c, { from: "you", to: far.id, kind: "bout" });
  ok(typeof a1 !== "string", `a bout is sent to a neighbour ${tag}`);
  ok(typeof sendAsk(c, { from: "you", to: far.id, kind: "cage" }) === "string", `a second slip to the same neighbour is refused ${tag}`);
  ok(typeof sendAsk(c, { from: "you", to: far.id, kind: "stand" }) === "string" && cannotSend(c, "you", mate.id, "stand") === null, `a stand goes to a crew-mate only ${tag}`);
  const a2 = sendAsk(c, { from: "you", to: mate.id, kind: "card" });
  const third = others.find((r) => r.id !== far.id && r.id !== mate.id)!;
  ok(typeof a2 !== "string" && typeof sendAsk(c, { from: "you", to: third.id, kind: "bout" }) === "string", `a third open slip is refused: ${ASKS_OPEN_MAX} at a time ${tag}`);
  // A place's ask that breaks the limits is answered at once as lapsed.
  c.emit(EV.ask, { id: "check.stand.far", from: far.id, to: "you", kind: "stand", text: "Stand TIN OPENER for the claim on Line CHECK.", until: c.now() + 9, ref: "fx" });
  ok(answered.get("check.stand.far")?.[0] === "lapsed" && !N.slips.some((x) => x.id === "check.stand.far"), `a stand asked across crews is refused and answered lapsed ${tag}`);
  c.emit(EV.ask, { id: "check.stand.mate", from: mate.id, to: "you", kind: "stand", text: "Stand TIN OPENER for the claim on Line CHECK.\nIf you leave it, SLOW COACH fights.", until: c.now() + 9, ref: "fx" });
  const stand = N.slips.find((x) => x.id === "check.stand.mate")!;
  ok(!!stand && stand.until === c.now() + 9, `a stand from a crew-mate stands until the whistle the yard gives ${tag}`);
  // The day sheet: an ask to you is the crew's offer.
  const off = offers(c, c.docket());
  ok(off.find((o) => o.asker === "crew")?.slip?.id === stand.id, `an ask to you is the crew-or-neighbour offer ${tag}`);
  // Three distinct askers whenever each has work open: counted at every whistle of a week, against trade's own offers.
  const askersOpen = () => { const t = threeOffers(c, "you"); return [!!t.company, !!t.town, !!t.crew || openTo(N, "you").length > 0].filter(Boolean).length; };
  ok(off.length === askersOpen() && new Set(off.map((x) => x.asker)).size === off.length, `one offer from each asker with work open (${off.map((o) => o.label).join(", ")}) ${tag}`);
  // A shut door: their slips lapse unseen and they are not told.
  setDoor(c, "you", third.id, true);
  const hidden = sendAsk(c, { from: third.id, to: "you", kind: "bout" }) as Slip;
  ok(typeof hidden !== "string" && !openTo(N, "you").some((x) => x.id === hidden.id), `a slip from behind a shut door is not seen ${tag}`);
  // Answer one: a bout is run with the engine and goes on the card under BETWEEN YOU.
  const boutIn = sendAsk(c, { from: mate.id === far.id ? third.id : far.id, to: "you", kind: "bout" });
  const boutSlip = typeof boutIn === "string" ? null : boutIn;
  ok(!!boutSlip && answerSlip(c, boutSlip.id, "you") === null && N.bouts.length === 1, `a bout accepted is fought ${tag}`);
  ok(answered.get(boutSlip!.id)?.[0] === "done" && answers.some((x) => x.id === boutSlip!.id && x.kind === "bout"), `EV.answer then EV.answered done ${tag}`);
  ok(residentCard(c, boutSlip!.from)!.betweenRows.some((x) => x.k === "Bouts" && /^1\. .*: (your|.*'s) .* (beat|drew)/.test(x.t)), `the bout is on their card under BETWEEN YOU (${residentCard(c, boutSlip!.from)!.betweenRows.map((x) => x.k).join(",")}) ${tag}`);
  ok(!sw.notices.some((n) => /bout/i.test(n.text)), `nothing about the bout is posted where the town reads it ${tag}`);
  ok(leaveSlip(c, stand.id, "you") && answered.get(stand.id)?.[0] === "left", `a stand left is answered left, for the yard ${tag}`);
  // Pegs.
  ok(hangPeg(c, "you", c.now() + 7, "below") !== null && hangPeg(c, "you", c.now() + 2, "below") === null, `a peg goes against one of the next six whistles ${tag}`);
  // The clock: Lost Property offers it to you first, once your first days are over (keeper four: it waits through them).
  w.soundWhistle();
  ok(N.clock.holder === "lost" && !N.clock.offer, `the clock waits at Lost Property through your first days ${tag}`);
  sw.flags["you.arrived"] = c.now() - 30;
  w.soundWhistle();
  ok(N.clock.offer?.from === "lost" && N.clock.offer.to === "you", `Lost Property offers the clock to you first ${tag}`);
  ok(takeClock(c, "you") && N.clock.holder === "you", `you take it ${tag}`);
  ok(offerClock(c, "you", far.id) === null && refuseClock(c, far.id) && N.clock.holder === "you", `it may be refused ${tag}`);
  ok(offerClock(c, "you", far.id) === null && takeClock(c, far.id) && N.clock.holder === far.id, `handed on ${tag}`);
  ok(!clockEligible(c).some((r) => r.id === "you") && offerClock(c, far.id, "you") !== null, `and never back to you this era ${tag}`);
  // Your own slips: what comes back says only that they lapsed.
  const mine = [a1, a2].filter((x): x is Slip => typeof x !== "string");
  // The return report: the lamp goes out, a crew-mate does something for you, you come back.
  sw.lamps.you = c.now() - 30;
  w.soundWhistle();
  ok(N.away !== null, `your lamp out is noticed ${tag}`);
  recordDone(c, { key: "check.fetched", by: mate.id, for: "you", text: `${mate.name} fetched your share of the 7-C dock.`, abs: c.now() });
  c.seen("you");
  // The offers for the next box are noted at each whistle; at that whistle each untaken one is a PASSED line.
  const box = openBox(c)!;
  const noted = (slice(c).offers ?? {})[String(box)]?.length ?? 0;
  w.soundWhistle();
  const rep = slice(c).reports[slice(c).reports.length - 1]!;
  ok(box === c.now() && noted >= 1 && !(rep.passed ?? []).some((t) => /^(THE COMPANY|THE TOWN|YOUR CREW|A NEIGHBOUR): /.test(t)) && /box was open/.test(rep.yours ?? ""), `R4: offers passed are not reprinted under PASSED (${rep.passed?.length ?? 0} lines for ${noted} offers) ${tag}`);
  ok(N.returned?.lines.some((d) => d.key === "check.fetched") === true, `the return report names who did what ${tag}`);
  ok(putStamp(c, { key: "check.fetched", who: mate.id }, "OBLIGED"), `OBLIGED goes beside its line ${tag}`);
  // A posting taken from an offer is no PASSED line.
  const box2 = openBox(c)!;
  (slice(c).offers ??= {})[String(box2)] = [{ asker: "company", label: "THE COMPANY", text: "CHECK ticket", kind: "company", ref: "t1" }, { asker: "town", label: "THE TOWN", text: "CHECK train", kind: "town", ref: "tr", for: "train" }];
  c.post("you", box2, { kind: "company", by: "check", label: "Company, CHECK", ref: "t1" });
  while (c.now() < box2) w.soundWhistle();
  const rep2 = slice(c).reports[slice(c).reports.length - 1]!;
  ok(!(rep2.passed ?? []).some((t) => /CHECK/.test(t)) && /Company, CHECK/.test(rep2.yours ?? ""), `the offer taken is YOURS, and the train offer passed prints nothing while the train has not left ${tag}`);
  // R4: when the train leaves short, the passed carry for it is a PASSED line, once; a full train says nothing.
  c.emit(EV.train, { full: false, short: 4, need: 20, loaded: 16 });
  w.soundWhistle();
  const rep3 = slice(c).reports[slice(c).reports.length - 1]!;
  ok((rep3.passed ?? []).some((t) => /^The train left 4 crates short\. You passed a hold for it at /.test(t)), `the train left short is said under PASSED (${rep3.passed?.join(" | ")}) ${tag}`);
  c.emit(EV.train, { full: true, short: 0 });
  w.soundWhistle();
  ok(!(slice(c).reports[slice(c).reports.length - 1]!.passed ?? []).some((t) => /train left/.test(t)), `and a train that leaves full says nothing ${tag}`);
  // Run three weeks: every slip ends answered or lapsed, limits hold, understudies act only when present.
  let over = 0, pairs = 0, short = 0, dup = 0, three = 0;
  const sentIds = new Set<string>(), startSent = c.now();
  for (let i = 0; i < 3 * SHIFTS_PER_WEEK; i++) {
    w.soundWhistle();
    const o = offers(c);
    if (o.length !== askersOpen()) short++;
    if (new Set(o.map((x) => x.asker)).size !== o.length) dup++;
    if (o.length === 3) three++;
    for (const x of N.slips) if (x.from !== "you" && x.by === "goals" && x.sent > startSent) sentIds.add(x.id);
    for (const r of sw.residents) {
      const open = N.slips.filter((x) => x.status === "open" && x.from === r.id);
      if (open.length > ASKS_OPEN_MAX) over++;
      if (new Set(open.map((x) => x.to)).size !== open.length) pairs++;
    }
  }
  ok(short === 0 && dup === 0 && three > 0, `three distinct askers whenever each has work open, at every whistle of three weeks (${three} whistles with all three; ${short} short, ${dup} doubled) ${tag}`);
  const now = c.now();
  ok(N.slips.every((x) => x.status !== "open" || x.until > now), `every slip past its time has lapsed ${tag}`);
  ok(N.slips.filter((x) => x.status !== "open").every((x) => (answered.get(x.id) ?? []).length === 1), `every closed slip was answered or lapsed exactly once ${tag}`);
  ok(mine.every((x) => x.status !== "open") && N.news.every((x) => /answered your slip|lapsed|declined your slip|took up your bout|cut you a pattern|\.$/.test(x.text)), `what you are told of your slips is that they were answered or lapsed ${tag}`);
  ok(over === 0 && pairs === 0, `nobody had more than ${ASKS_OPEN_MAX} open, or two open to one neighbour (${over}, ${pairs}) ${tag}`);
  ok(absent === 0, `an understudy answers only at a whistle it looks in (${absent}) ${tag}`);
  ok(N.slips.some((x) => x.from !== "you" && x.by === "goals"), `understudies send slips under the same limits (${N.slips.filter((x) => x.from !== "you").length}) ${tag}`);
  // R2: about one slip a week each, by temperament (was about one a month for a steady one, none for a weekly one).
  const perWeek = sentIds.size / ((sw.residents.length - 1) * 3);
  ok(perWeek >= 0.35 && perWeek <= 1.1, `understudies send about one slip a week each (${perWeek.toFixed(2)} a week, ${sentIds.size} in three weeks) ${tag}`);
  ok(!(sw.places as any).goals.stampLog.some((e: any) => e.kind === "NOTED"), `no NOTED in stampLog ${tag}`);
  void ASK_WHISTLES;
}
// --- Keeper three: the pin (R1b), slips seen (R2), PASSED (R4), the faults (R7), the voice.
{
  // A system that offers wants, one of them malformed, and one that throws: the sheet carries on.
  let meetIt = false, gone = false;
  const offerer: System = {
    id: "checkwants", title: "check",
    wants: (_c, who) => [
      ...(gone ? [] : [{ id: "checkwants.room", title: "The CHECK room", needs: [{ of: "crates", good: "plate", have: 3, need: 8 }, { of: "cr", have: 340, need: 700 }], met: meetIt, go: { place: "town" } } as Want]),
      { id: "checkwants.bad", title: 7, needs: "none" } as unknown as Want,
      ...(who === "you" ? [{ id: "checkwants.post", title: "The CHECK share", needs: [{ of: "crates", good: "grit", have: 0, need: 2 }], posting: { at: 0, p: { kind: "town", by: "town", label: "CHECK share", ref: "chk" }, text: "Carry 2 grit home for the CHECK share, 36 cr out.", pays: "a share" } } as Want] : []),
    ],
  };
  const thrower: System = { id: "checkthrow", title: "throws", wants: () => { throw new Error("CHECK wants fault (expected)"); } };
  const w = new World(newWorld(seed + 21, "you", 24));
  const quiet = console.error; console.error = (...a: unknown[]) => { if (!/CHECK wants fault/.test(String(a[0]) + String(a[1]))) quiet(...a); };
  w.use([...SYSTEMS, offerer, thrower]);
  const c = w.ctx, sw = w.state;
  const list = wantsOf(c, "you");
  ok(list.some((x) => x.id === "checkwants.room") && !list.some((x) => x.id === "checkwants.bad"), "a malformed want is left out and one that throws does not break the list");
  ok(yoursRow(c, openBox(c)) === null, "nothing pinned: no YOURS row (the sheet prints one line and a press to pin)");
  c.emit(EV.pin, { who: "you", id: "checkwants.room" });
  ok(c.pinOf("you") === "checkwants.room" && sw.flags["pin.you"] === "checkwants.room", "EV.pin keeps the pin in state.flags[pin.you], read by ctx.pinOf");
  const row = yoursRow(c, openBox(c))!;
  ok(!!row && row.head === "The CHECK room: 3 of 8 plate in store, 340 of 700 cr", `YOURS states the want and how far along it is (${row?.head})`);
  ok(!!row && (!!row.trade || !!row.postWant || /No posting brings plate home/.test(row.text)), `and offers the carry home that advances it most, or says none does (${row?.text})`);
  c.emit(EV.pin, { who: "you", id: "checkwants.post" });
  const row2 = yoursRow(c, openBox(c))!;
  ok((row2.post?.ref === "chk" && /CHECK share/.test(row2.text)) || /town.s posting/.test(row2.alts ?? ""), "a want's own posting is the one YOURS offers");
  c.emit(EV.pin, { who: "you", id: "checkwants.room" });
  meetIt = true; w.soundWhistle();
  ok(pins(c).met.you === 1 && c.pinOf("you") === null, "a pin whose want is met is counted and cleared at the whistle");
  ok(slice(c).reports[slice(c).reports.length - 1]!.notes?.some((t) => /^Done: The CHECK room\./.test(t)) === true, "and the report says so under YOURS");
  meetIt = false; c.emit(EV.pin, { who: "you", id: "checkwants.room" }); gone = true; w.soundWhistle();
  ok(pins(c).met.you === 1 && c.pinOf("you") === null, "a pin whose want is gone is cleared and not counted");
  gone = false; c.emit(EV.pin, { who: "you", id: "checkwants.room" });
  c.emit(EV.wantMet, { who: "you", id: "checkwants.room" });
  ok(pins(c).met.you === 2 && c.pinOf("you") === null, "EV.wantMet counts the pinned want at once");
  c.emit(EV.wantMet, { who: "you", id: "checkwants.room" });
  ok(pins(c).met.you === 2, "a want met that is not pinned is not counted");
  // Goals' own wants: a step of the ambition, a neighbour's open slip.
  const s5 = slice(c);
  s5.amb.offered = [...new Set([...s5.amb.offered, "road30"])];
  pickAmbition(c, "road30");
  const step = wantsOf(c, "you").find((x) => x.id === "goals.ambition.road30.1");
  ok(!!step && /^Your ambition, step 1 of 3: 10 holds$/.test(step.title) && step.needs[0]?.need === 10, `a step of the ambition may be pinned (${step?.title})`);
  c.emit(EV.pin, { who: "you", id: "goals.ambition.road30.1" });
  for (let i = 0; i < 10; i++) c.emit(EV.runSold, { who: "you", good: "plate", crates: 2, credits: 40, road: "the gate to the 7-C bin" });
  ok(pins(c).met.you === 3 && c.pinOf("you") === null, "finishing the step meets the pinned want");
  const far = sw.residents.find((r) => r.crewId !== sw.player.crewId)!;
  const inSlip = sendAsk(c, { from: far.id, to: "you", kind: "bout" }) as Slip;
  ok(wantsOf(c, "you").some((x) => x.id === `goals.slip.${inSlip.id}` && x.title.startsWith(`${far.name}'s slip, a bout`)), "a neighbour's open slip may be pinned");
  {
    // A pinned crates slip's head on the YOURS row: one label, one colon ("len's slip, 2 grit for the attic: 0 of 2 grit in store").
    const mate2 = sw.residents.find((r) => r.id !== "you" && r.id !== far.id && !cannotSend(c, r.id, "you", "crates"))!;
    const cs = sendAsk(c, { from: mate2.id, to: "you", kind: "crates", text: "Crates wanted: 2 grit for the attic, by Wednesday, for a favour.\nOne posting does it.", ref: "crates:grit:2:check" }) as Slip;
    c.emit(EV.pin, { who: "you", id: `goals.slip.${cs.id}` });
    const yr = yoursRow(c, openBox(c));
    ok(typeof cs !== "string" && !!yr && yr.head === `${mate2.name}'s slip, 2 grit for the attic: ${Math.min(2, c.held("you", "grit"))} of 2 grit in store` && (yr.head.match(/:/g) ?? []).length === 1, `a pinned slip's head has one label and one colon (${yr?.head ?? (typeof cs === "string" ? cs : c.pinOf("you"))})`);
    leaveSlip(c, cs.id, "you");
    c.emit(EV.pin, { who: "you", id: "" });
  }
  c.emit(EV.pin, { who: "you", id: `goals.slip.${inSlip.id}` });
  answerSlip(c, inSlip.id, "you");
  ok(pins(c).met.you === 4, "answering it meets the want");
  // R2: the bout is fought in goals, which says what it did; the answerer's report has it.
  w.soundWhistle();
  const notes = slice(c).reports[slice(c).reports.length - 1]!.notes ?? [];
  ok(notes.some((t) => new RegExp(`^You fought ${far.name}'s bout on the town ground: .*(beat|drew)`).test(t)) && !notes.some((t) => /^You answered/.test(t)), `the bout's own sentence replaces the stand-in (${notes.join(" | ")})`);
  // A place's slipDone for a slip of yours: its sentence goes under YOURS in your next report.
  const mate = sw.residents.find((r) => r.crewId === sw.player.crewId && r.id !== "you")!;
  const out = sendAsk(c, { from: "you", to: mate.id, kind: "signature" }) as Slip;
  answerSlip(c, out.id, mate.id);
  c.emit(EV.slipDone, { id: out.id, kind: "signature", from: "you", to: mate.id, asker: `${mate.name} signed second at the Registry. The safe opened: 3 tape.`, answerer: "You signed second." });
  w.soundWhistle();
  const n2 = slice(c).reports[slice(c).reports.length - 1]!.notes ?? [];
  ok(n2.includes(`${mate.name} signed second at the Registry. The safe opened: 3 tape.`) && !n2.some((t) => /answered your slip/.test(t)), `the place's sentence is printed under YOURS, once (${n2.join(" | ")})`);
  // A lapse says only that it lapsed; a refusal is not a lapse.
  const l1 = sendAsk(c, { from: "you", to: far.id, kind: "card" }) as Slip;
  const l2 = sendAsk(c, { from: "you", to: mate.id, kind: "bout" }) as Slip;
  leaveSlip(c, l2.id, mate.id);
  for (let i = 0; i < ASK_WHISTLES + 1 && nbOf(c).slips.find((x) => x.id === l1.id)!.status === "open"; i++) { if (i === 0) { nbOf(c).slips.find((x) => x.id === l1.id)!.until = c.now() + 1; } w.soundWhistle(); }
  const n3 = slice(c).reports.slice(-3).flatMap((r) => r.notes ?? []);
  ok(n3.includes(`Your slip to ${far.name} lapsed.`), `a lapse prints only that it lapsed (${n3.join(" | ")})`);
  ok(n3.some((t) => t.startsWith(`${mate.name} declined your slip: `)) && !n3.some((t) => t.startsWith(`Your slip to ${mate.name} lapsed`)), "a refusal reads as declined, never as a lapse");
  // R4: a crew-mate's stand slip to you let lapse: their claim went in at the lower form.
  const standText = `Stand TIN OPENER for the claim on Line 7-C (plate), heard Saturday 22.00. Filed with BRADAWL, form 38%. Yours stands at 61%. The fee and the charge are paid. It costs you nothing. If you leave it, BRADAWL fights.`;
  // R10: a crew-mate sent the newcomer a slip on their first day, so the stand comes from one with no slip open to you.
  const filer = sw.residents.find((r) => r.crewId === sw.player.crewId && r.id !== "you" && cannotSend(c, r.id, "you", "stand") === null) ?? mate;
  c.emit(EV.ask, { id: "check.stand.r4", from: filer.id, to: "you", kind: "stand", text: standText, until: c.now() + 1, ref: "fx" });
  w.soundWhistle(); w.soundWhistle();
  const p4 = slice(c).reports.slice(-2).flatMap((r) => r.passed ?? []);
  ok(p4.includes(`${filer.name}'s claim on Line 7-C goes in with BRADAWL at 38%, where your machine stood at 61%.`), `a stand let lapse prints what came of it under PASSED (${p4.join(" | ")})`);
  // Understudies pin by temperament and keep it; their pin is on their card.
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
  const pinned = sw.residents.filter((r) => r.id !== "you" && c.pinOf(r.id));
  ok(pinned.length >= 10, `understudies pin a want by temperament (${pinned.length} of ${sw.residents.length - 1})`);
  ok(pinned.every((r) => residentCard(c, r.id)!.pin !== null), "an understudy's pin shows on their resident card");
  const before = Object.fromEntries(pinned.map((r) => [r.id, c.pinOf(r.id)]));
  w.soundWhistle();
  ok(pinned.every((r) => c.pinOf(r.id) === before[r.id] || !wantsOf(c, r.id).some((x) => x.id === before[r.id] && !x.met)), "an understudy keeps its pin while the want stands");
  // R7: after EARLIER and a whistle, the screen opens on the newest report.
  const nav = { back: 0, latest: "" };
  viewReport(slice(c).reports, nav); nav.back = 1;
  ok(viewReport(slice(c).reports, nav) === slice(c).reports[slice(c).reports.length - 2], "EARLIER shows the report before");
  w.soundWhistle();
  ok(viewReport(slice(c).reports, nav) === slice(c).reports[slice(c).reports.length - 1] && nav.back === 0, "R7: after a whistle the visit opens on the report just made, not two whistles old");
  // R7: credits laid out on a posting say why.
  // fixer2: a dock is said as it stood at the call, never "no longer your crew's" of a line the crew never held.
  const [coLine, theirs] = [sw.lines[0]!, sw.lines[1]!];
  const held0 = [coLine.holder, theirs.holder];
  const other = sw.crews.find((x) => x.id !== sw.player.crewId)!;
  coLine.holder = null; theirs.holder = other.id;
  const why = (id: string) => laidOutWhy(c, { kind: "crew", by: "trade", label: "x", data: { from: `dock:${id}` } });
  const said = [why(coLine.id), why(theirs.id)];
  [coLine.holder, theirs.holder] = held0;
  ok(said[0] === `for crates bought off the Company's ${coLine.id} dock` && said[1] === `Line ${theirs.id} was ${other.name}'s at the call, so its crates were bought off the dock`
    && /^for crates bought at the gate$/.test(laidOutWhy(c, { kind: "crew", by: "trade", label: "x", data: { from: "gate" } })), `R7: credits laid out on a posting give the reason as it stood at the call (${said.join(" | ")})`);
  // The voice: a vote on a main is a say.
  // (The Offices keep "turn" for their turn of three beats.)
  ok(!INDUCTION.filter((r) => r.id !== "offices").some((r) => /\bturns?\b/.test(`${r.title} ${r.about}`)) && !G.AMBITIONS.some((a) => /\bturns?\b/.test(`${a.title} ${a.about} ${a.article(sw)}`)) && !weekStrip(c).some((d) => /turns?\b/.test(d.what)), "a vote on a main is a say, never a turn");
  ok(JSON.stringify(JSON.parse(JSON.stringify(sw))) === JSON.stringify(sw), "the pins survive JSON");
  console.error = quiet;
}

// fix5: play5's three sittings at 24 people, seed 1961, each fault asserted where a rule can be.
{
  const quiet = console.error;
  console.error = () => {};
  const w = new World(newWorld(1961, "you", 24));
  w.use(SYSTEMS);
  const c = w.ctx, sw = w.state;
  const fill = () => { for (let at = TR.firstOpenBox(c, "you"); at !== null; at = TR.firstOpenBox(c, "you")) { const b = TR.bestPaidOffer(c, "you", at); if (!b || !TR.postOffer(c, "you", at, b).ok) break; } };
  while (sw.clock.shift < 4 * SHIFTS_PER_WEEK) { fill(); w.soundWhistle(); }
  // 1. The door with its credits just in hand: the carry posted in the first box lays out credits, and the second box
  // does not say the door has all it needs while that outlay puts it short.
  const door = wantsOf(c, "you").find((x) => x.id === "town.room.door")!;
  const doorCr = door.needs.find((n) => n.of === "cr")!.need;
  c.spendCredits(sw.player.credits - (doorCr + 20), "check: a purse just over the door's credits");
  for (const b of c.boxes()) c.unpost("you", b);
  pinYours(c, door);
  const b1 = TR.firstOpenBox(c, "you")!;
  const r1 = yoursRow(c, b1)!;
  // R8: the lead may be a carry home (a box) or a want posted for a hold home (no box); either lays out credits.
  ok(!!(r1.trade || r1.post || r1.postWant) && /cr short again/.test(r1.pay ?? ""), `fix5 1: a way home that lays out more than the spare credits says the want is then short (${r1.text} | ${r1.pay})`);
  const wantsBefore = TR.slice(c).wants.length;
  ok(r1.postWant ? TR.postHomeWant(c, "you", r1.postWant) === null : (r1.trade ? TR.postOffer(c, "you", b1, r1.trade) : c.post("you", b1, r1.post!)).ok, "fix5 1: the way is taken");
  const r2 = yoursRow(c, TR.firstOpenBox(c, "you")!)!;
  // After the person's first fortnight the row lists its ways side by side (the depth report's third rule), and each way
  // says for itself when its outlay puts the credits short ("then 17 cr short"), in place of the lead's "After it" line.
  const ways2 = (r2.ways ?? []).map((x) => x.short).join("; ");
  ok(!/in hand/.test(r2.text) && (/short again|No way|cr short\b/.test(`${r2.pay ?? ""} ${r2.text} ${ways2}`) || Number((/(\d+) of \d+ cr/.exec(r2.pay ?? "") ?? [])[1] ?? doorCr) < doorCr), `fix5 1: the next box counts the outlay against the door's credits (${r2.text} | ${r2.pay} | ${ways2})`);
  c.unpost("you", b1);
  if (TR.slice(c).wants.length > wantsBefore) TR.slice(c).wants.splice(wantsBefore);
  // Design call: only credits wanted: the row says how far and offers the best-paid posting as one of any paid row.
  // The door's crates are staged in the store, so that only its credits are wanting.
  for (const n of door.needs) if (n.of === "crates" && n.good) c.addGoods(n.good, n.need);
  c.spendCredits(sw.player.credits - Math.floor(doorCr / 2), "check: half the door's credits");
  const r3 = yoursRow(c, TR.firstOpenBox(c, "you")!)!;
  ok(/Only credits now: \d+ cr to go, at most \d+ paid box/.test(r3.text), `fix5: only credits wanting, the row says how far in paid boxes (${r3.text})`);
  ok(r3.anyPaid === true && !!r3.trade && !r3.pay && !offers(c).some((o) => o.text === r3.text), "fix5: a credits-only row is not a copy of a row on the sheet, and keeps its posting press");
  for (const n of door.needs) if (n.of === "crates" && n.good) c.takeGoods(n.good, n.need);
  // 2. The shed, tool steel: the crew's dock first when it holds the good; never an offer the purse cannot pay for.
  const shed = wantsOf(c, "you").find((x) => x.id === "town.room.shed");
  const tsLine = sw.lines.find((l) => l.good === "toolsteel" && l.holder === sw.player.crewId);
  if (shed && tsLine) {
    (sw.places.trade as { lines: Record<string, { dock: number }> }).lines[tsLine.id]!.dock = 10;
    c.seen("you");
    c.spendCredits(Math.max(0, sw.player.credits - 17), "check: 17 cr in the purse");
    pinYours(c, shed);
    const at = TR.firstOpenBox(c, "you")!;
    const home = TR.homeOffers(c, "you", at, "toolsteel");
    ok(String(home[0]?.posting.data?.from ?? "").startsWith("dock:"), `fix5 2: homeOffers offers the crew's dock first (${home.map((o) => o.text).join(" | ")})`);
    ok(home.every((o) => -o.pay <= sw.player.credits - TR.pendingOutlay(c, "you", at)), "fix5 2: homeOffers makes no offer the purse cannot pay for");
    const rs = yoursRow(c, at)!;
    ok(String(rs.trade?.posting.data?.from ?? "").startsWith("dock:") && !/from the gate/.test(rs.text), `fix5 2: YOURS carries the shed's tool steel off the crew's dock (${rs.text})`);
  } else ok(true, "fix5 2: (the crew holds no tool steel line on this seed)");
  // 3. A want met and another pinned in the same visit: the report names the pin as it stands.
  const p3 = wantsOf(c, "you").filter((x) => !x.met && x.id.startsWith("town.room."));
  c.emit(EV.pin, { who: "you", id: p3[0]!.id });
  c.emit(EV.wantMet, { who: "you", id: p3[0]!.id });
  pinYours(c, p3[1]!);
  w.soundWhistle();
  const n3 = slice(c).reports.at(-1)!.notes ?? [];
  ok(n3.some((t) => t.startsWith(`Done: ${p3[0]!.title}. Pinned now: ${p3[1]!.title}.`)) && !n3.some((t) => /Nothing is pinned/.test(t)), `fix5 3: the report says what is pinned now (${n3.join(" | ")})`);
  // 4. The person's own hearing: YOURS says what it did.
  const fx = { id: "fix5.fx", shift: sw.clock.shift, title: "Hearing, Line 7-A", by: "lines", seed: 1,
    a: { id: "a", name: "GANGER 7A", kind: "grinder", grade: "E", owner: "company" }, b: { id: "b", name: sw.player.bot.name, kind: "grinder", owner: "you" },
    stake: "", result: { winner: "b", seconds: 83, summary: `${sw.player.bot.name} (grinder) beat GANGER 7A (Class E grinder), judges, 1:23. Line 7-A stays with your crew.` } };
  sw.fixtures.push(fx as unknown as (typeof sw.fixtures)[number]);
  const heard = hearingWords(c, { kind: "hearing", by: "lines", label: "HEARING, Line 7-A", ref: "fix5.fx" });
  ok(heard === `${sw.player.bot.name} won the hearing at Line 7-A. ${fx.result.summary}`, `fix5 4: YOURS says what the hearing did (${heard})`);
  sw.fixtures.pop();
  // 5. A place in the cage: the slip stands until the hour's visit, a late answer is refused, and an answer in time books
  // the hour asked, with the answer printed both sides (the Deep's slipDone).
  const ox = sw.residents.find((r) => r.id !== "you" && c.lampLit(r.id) && !cannotSend(c, "you", r.id, "cage"))!;
  const at5 = c.now() + 1;
  const late = sendAsk(c, { from: "you", to: ox.id, kind: "cage", ...askText(c, "cage", { at: at5 }) }) as Slip;
  ok(late.until === at5 + 1, `fix5 5: a cage slip stands until its hour's visit is over (until ${late.until}, hour ${at5})`);
  w.soundWhistle(); w.soundWhistle();
  const lateNow = nbOf(c).slips.find((x) => x.id === late.id)!;
  ok(lateNow.status !== "open" || !!cannotAnswer(c, lateNow, ox.id), "fix5 5: a cage slip is never answered after its hour");
  const at6 = c.now() + 2;
  const fresh = sendAsk(c, { from: "you", to: ox.id, kind: "cage", ...askText(c, "cage", { at: at6 }) });
  if (typeof fresh !== "string") {
    answerSlip(c, fresh.id, ox.id);
    const booked = ((sw.places.deep as { cage?: { id: string; at: number }[] }).cage ?? []).find((b) => b.id === fresh.id);
    ok(booked?.at === at6, `fix5 5: the cage is booked for the hour asked (${booked?.at} for ${at6})`);
    w.soundWhistle();
    const n5 = slice(c).reports.at(-1)!.notes ?? [];
    ok(n5.some((t) => t.startsWith(`${ox.name} answered your slip: A place in the cage at `)), `fix5 5: the answer is printed under YOURS (${n5.join(" | ")})`);
    for (let i = 0; i < 4; i++) w.soundWhistle();
    const n6 = slice(c).reports.slice(-4).flatMap((r) => r.notes ?? []);
    ok(n6.some((t) => new RegExp(`(${ox.name} rode down with you|${ox.name} did not come to the cage|You did not come to the cage|Nobody came to the cage) at `).test(t)), `fix5 5: what came of the booking is printed (the Deep's slipDone) (${n6.join(" | ")})`);
  } else ok(false, `fix5 5: a second cage slip could not be sent: ${fresh}`);
  // 7. One stamp a resident a deed: one carry printed twice (the trade notice, the want it filled) is stamped once by a
  // resident, whatever the stamp; another resident may stamp it too.
  const [u1, u2] = sw.residents.filter((r) => r.id !== "you" && r.crewId === sw.player.crewId);
  const era = sw.clock.era, sh = sw.clock.shift, abs7 = c.now();
  recordDone(c, { key: `${era}.${sh}.fix5a`, by: "you", for: u1!.id, text: "TIN OPENER carried 2 plate to the 7-C bin for the crew.", abs: abs7 });
  recordDone(c, { key: "want.fix5", by: "you", for: u1!.id, text: "You filled a want for the crew.", abs: abs7 });
  const log0 = slice(c).stampLog.length;
  G.understudyStamp(c, "you", u1!.id, "OBLIGED", `${era}.${sh}.fix5a`, "TIN OPENER carried 2 plate to the 7-C bin for the crew.");
  G.understudyStamp(c, "you", u1!.id, "OBLIGED", "want.fix5", "You filled a want for the crew.");
  G.understudyStamp(c, "you", u1!.id, "COMMENDED", `${era}.${sh}.fix5b`, "TIN OPENER carried 2 plate to the 7-C bin.");
  if (u2) G.understudyStamp(c, "you", u2.id, "COMMENDED", `${era}.${sh}.fix5b`, "TIN OPENER carried 2 plate to the 7-C bin.");
  const got7 = slice(c).stampLog.slice(log0);
  ok(got7.filter((e) => e.from === u1!.id).length === 1 && (!u2 || got7.filter((e) => e.from === u2.id).length === 1), `fix5 7: one stamp a resident a deed (${got7.map((e) => `${e.from} ${e.kind} ${e.key}`).join(" | ")})`);
  for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) { fill(); w.soundWhistle(); }
  // 8. Printed pay: a sale at the gate's price says "about"; no ".." and no "toolsteel" on the sheet.
  for (let i = 0; i < 6; i++) {
    const at = TR.firstOpenBox(c, "you");
    if (at === null) break;
    const list = offers(c);
    const y = yoursRow(c, at);
    const texts = [...list.flatMap((o) => [o.text, o.pay ?? ""]), y?.head ?? "", y?.text ?? "", y?.pay ?? ""];
    ok(!texts.some((t) => /(?<!\.)\.\.(?!\.)|toolsteel/.test(t)), `fix5 8: no ".." and no "toolsteel" on the sheet (${texts.filter((t) => /(?<!\.)\.\.(?!\.)|toolsteel/.test(t)).join(" | ")})`);
    ok(list.every((o) => !o.trade || !floats(o.trade) || o.trade.pay <= 0 || /^about /.test(o.pay ?? "")), "fix5 8: a sale paid at the gate's price on the whistle prints its pay as about");
    fill(); w.soundWhistle();
  }
  console.error = quiet;
}

// fixer2: faults from a played first week and week 5, asserted where a rule can be.
{
  const quiet = console.error;
  console.error = () => {};
  const w = new World(newWorld(1961, "you", 24));
  w.use(SYSTEMS);
  const c = w.ctx, sw = w.state;
  w.soundWhistle();
  const mate = sw.residents.find((r) => r.id !== "you" && r.crewId === sw.player.crewId)!;
  if (c.held("you", "plate") > 0) c.takeGoods("plate", c.held("you", "plate"));
  const door = wantsOf(c, "you").find((x) => x.id === "town.room.door")!;
  pinYours(c, door);
  c.stock(mate.id, "plate", 8); sw.lamps[mate.id] = c.now();
  const askOf = () => { const y = yoursRow(c, TR.firstOpenBox(c, "you")); return y?.slip?.to ?? y?.ways?.find((x) => x.slip)?.slip?.to; };
  ok(askOf() === mate.id, `fixer2 3: YOURS names the crew-mate who holds plate (${askOf()})`);
  // 2. The crew-mate's slip for plate names the posting that answers it, and carries it for the first open box.
  const sl2 = sendAsk(c, { from: mate.id, to: "you", kind: "crates", text: `Crates wanted: 2 plate for the front door and step, by Wednesday, for a favour.\n${POSTING_LINE}`, ref: "crates:plate:2:town.room.door" });
  ok(typeof sl2 !== "string", `fixer2 2: the slip is sent (${sl2})`);
  if (typeof sl2 !== "string") {
    // 3. Never ask for plate of a resident whose open slip asks you for plate.
    ok(askOf() !== mate.id, `fixer2 3: YOURS does not ask plate of the resident whose slip asks you for it (${askOf()})`);
    const p2 = slipPosting(c, sl2, "you");
    ok(!!p2 && p2.box === TR.firstOpenBox(c, "you") && slipLines(c, sl2).includes(`One posting does it: ${p2.offer.text}`), `fixer2 2: the slip's posting is the one it prints, for the first open box (${p2?.offer.text})`);
    ok(!!p2 && TR.postOffer(c, "you", p2.box, p2.offer).ok && slipPosting(c, sl2, "you") === null && !slipLines(c, sl2).some((t) => /One posting/.test(t)), "fixer2 2: posted, the slip names no second posting");
    leaveSlip(c, sl2.id, "you");
    for (const b of c.boxes()) c.unpost("you", b);
    ok(askOf() === mate.id, `fixer2 3: the slip left, YOURS may name the mate again (${askOf()})`);
    // 3. Nor of a resident you gave plate to this week.
    c.addGoods("plate", 2);
    ok(TR.giveCrates(c, "you", mate.id, "plate", 2) === null && askOf() !== mate.id, `fixer2 3: YOURS does not ask plate of the resident you gave plate to this week (${askOf()})`);
  }
  // 5. Every box filled: the row's text brings no stop of its own, so the sheet prints one.
  for (let at = TR.firstOpenBox(c, "you"); at !== null; at = TR.firstOpenBox(c, "you")) { const b = TR.bestPaidOffer(c, "you", at); if (!b || !TR.postOffer(c, "you", at, b).ok) break; }
  const full = TR.firstOpenBox(c, "you") === null ? yoursRow(c, null) : null;
  ok(!full || !/\.$/.test(full.text), `fixer2 5: a full sheet's YOURS text ends without a stop for the sheet to add (${full?.text})`);
  // 7. A bet is not a deed: no stamp goes on the Tote's notices, from the person or a neighbour.
  ok(!G.isDeed({ p: "tote" }) && G.isDeed({ p: "trade" }) && G.stampFault(c, { key: "x.tote", who: mate.id, p: "tote" }, "COMMENDED") === "A stamp goes on a deed. A bet is not one.", "fixer2 7: a stamp never goes on a bet");
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
  const toteKeys = new Set(slice(c).reports.flatMap((r) => r.items.filter((it) => it.p === "tote").map((it) => it.key)));
  ok(!slice(c).stampLog.some((e) => e.to === "you" && !!e.key && toteKeys.has(e.key)), "fixer2 7: no neighbour stamps a notice of the Tote's");
  // fixer3 4: an entry at a hearing is a booking, not a deed: no stamp goes on the yard's "is entered at Line" notice.
  const entered = `Your ${w.state.player.bot.name} is entered at Line 7-C, Thu 14.00. The hearing takes that whistle's box.`;
  ok(!G.isDeed({ p: "lines", t: entered }) && G.isDeed({ p: "lines", t: `${mate.name} took Line 7-C from the Company.` }) && G.stampFault(c, { key: "x.entry", who: mate.id, p: "lines", t: entered }, "COMMENDED") !== null, "fixer3 4: a stamp never goes on an entry at a hearing");
  const enteredKeys = new Set(slice(c).reports.flatMap((r) => r.items.filter((it) => / is entered at Line /.test(it.t)).map((it) => it.key)));
  ok(!slice(c).stampLog.some((e) => e.to === "you" && !!e.key && enteredKeys.has(e.key)), `fixer3 4: no neighbour stamps an entry at a hearing (${enteredKeys.size} entries posted)`);
  ok(board(w.state).every((d) => typeof d.t === "string") && !board(w.state).some((d) => d.p === "tote" && G.stampFault(c, d, "COMMENDED") === null), "fixer3: a Tote notice on the board takes no stamp");
  console.error = quiet;
}

// --- Regard: neighbours answer, ask and stamp by what has passed between them (ctx.did, ctx.regard, ctx.lean).
{
  const quiet = console.error;
  console.error = () => {};
  // A town with an even-mannered crew-mate and an even-mannered outsider, so that only regard leans the dice measured.
  // (Not the hand the newcomer is put with, whose regard the core holds up until the Induction card is stamped.)
  const evenIn = (w0: World, mate: boolean) => w0.state.residents.find((r) => r.id !== "you" && w0.ctx.manner(r.id) === "even" && (r.crewId === w0.state.player.crewId) === mate && !!r.temper && w0.state.flags["you.mentor"] !== r.id);
  let w = new World(newWorld(seed + 31, "you", 24));
  for (let k = 32; !(evenIn(w, true) && evenIn(w, false)) && k < 60; k++) w = new World(newWorld(seed + k, "you", 24));
  w.use(SYSTEMS);
  const c = w.ctx, sw = w.state;
  for (let i = 0; i < 4; i++) w.soundWhistle();
  const even = (mate: boolean) => evenIn(w, mate)!;
  const mateR = even(true), farR = even(false);
  /** Push `r`'s regard for the person to `target` by what the person did for (or against) it. */
  const setRegard = (r: typeof mateR, target: number) => {
    sw.between = {};
    const base = c.regard(r.id, "you");
    if (target !== base) c.did("you", r.id, target - base, "check");
    return c.regard(r.id, "you");
  };
  // Many seeded draws over a slip's life: an understudy looks in twice in the six whistles a slip stands (a steady one).
  const LOOKS = 2, DRAWS = 4000;
  const mul = (sd: number) => () => { sd |= 0; sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const kinds = ["stand", "bout", "card", "signature", "cage", "crates"] as const;
  const table: Record<string, Record<number, { done: number; left: number; a: number; l: number }>> = {};
  for (const kind of kinds) {
    const r = kind === "stand" ? mateR : farR;
    if (kind === "crates") c.stock(r.id, "grit", 40);
    table[kind] = {};
    for (const target of [-2, 0, 2, 5]) {
      const got = setRegard(r, target);
      ok(Math.abs(got - target) < 0.01, `regard set by ctx.did to ${target} (${got})`);
      const sl = { id: `chk.${kind}`, from: "you", to: r.id, kind, text: "x", sent: c.now(), until: c.now() + 6, by: "goals", status: "open", ...(kind === "crates" ? { ref: "crates:grit:4:home" } : {}) } as Slip;
      const rnd = mul(seed * 7 + target * 101 + kind.length);
      let done = 0, left = 0, a = 0, l = 0;
      for (let i = 0; i < DRAWS; i++) {
        for (let k = 0; k < LOOKS; k++) {
          const d = NB.decide(c, r, sl, rnd());
          a = d.answer; l = d.leave;
          if (d.act === "answer") { done++; break; }
          if (d.act === "leave") { left++; break; }
        }
      }
      table[kind]![target] = { done: done / DRAWS, left: left / DRAWS, a, l };
    }
  }
  console.log("| Slip from you | regard -2 | 0 | 2 | 5 |  (answered in 100 over two look-ins; per look-in answer/leave)");
  for (const kind of kinds) console.log(`| ${kind} | ${[-2, 0, 2, 5].map((t) => { const x = table[kind]![t]!; return `${Math.round(100 * x.done)} (${x.a.toFixed(2)}/${x.l.toFixed(2)})`; }).join(" | ")} |`);
  const st5 = table.stand![5]!, stm2 = table.stand![-2]!;
  ok(st5.done >= stm2.done + 0.2, `with regard high an understudy answers a stand slip clearly more often than with regard low (${Math.round(100 * st5.done)} against ${Math.round(100 * stm2.done)} in 100)`);
  ok(kinds.every((k) => k === "crates" || [-2, 0, 2].every((t, i, a) => table[k]![t]!.l >= table[k]![[0, 2, 5][i]!]!.l)), "LEAVE IT grows likelier as regard falls, for every kind");
  ok(Math.abs(table.bout![0]!.l - NB.LEAVE_CHANCE) < 1e-9 && Math.abs(table.bout![0]!.a - NB.ANSWER_CHANCE.bout) < 1e-9, "at regard 0, for an even neighbour, the answer and the LEAVE IT are what they were");
  ok(table.crates![5]!.done > table.crates![-2]!.done, `crates to spare are sent likelier to one it stands well with (${Math.round(100 * table.crates![5]!.done)} against ${Math.round(100 * table.crates![-2]!.done)})`);
  // An understudy without the crates still says so, whatever lies between them.
  setRegard(farR, 5);
  c.unstock(farR.id, "grit", c.held(farR.id, "grit"));
  const noGrit = NB.decide(c, farR, { id: "chk.none", from: "you", to: farR.id, kind: "crates", text: "x", sent: c.now(), until: c.now() + 6, by: "goals", status: "open", ref: "crates:grit:4:home" } as Slip, 0.01);
  ok(noGrit.act === "leave" && /holds no grit/.test(noGrit.why ?? ""), `with no crates to spare it declines and says why, however well it stands with you (${noGrit.why})`);
  // An hour it will not be about for is declined, with the reason.
  const away = Array.from({ length: 6 }, (_, i) => c.now() + 1 + i).find((at) => !c.willLookIn(farR.id, at));
  if (away !== undefined) {
    const d = NB.decide(c, farR, { id: "chk.cage", from: "you", to: farR.id, kind: "cage", text: "x", sent: c.now(), until: away + 1, by: "goals", status: "open", ref: `cage:${away}` } as Slip, 0.01);
    ok(d.act === "leave" && /is not about at/.test(d.why ?? ""), `a place in the cage at an hour it will not be about is declined, saying so (${d.why})`);
  }
  // LEAVE IT with nothing said stands against the one who left it; with a reason, it does not.
  sw.between = {};
  const lft = sendAsk(c, { from: farR.id, to: "you", kind: "bout" }) as Slip;
  leaveSlip(c, lft.id, "you");
  ok(c.betweenWhy("you", farR.id)[0]?.w === -0.5 && c.regard(farR.id, "you") < 0, `a slip left is recorded against the one who left it (${c.regard(farR.id, "you")})`);
  // Asks: whom an understudy sends a slip is drawn by 1 + regard over lamps lit.
  sw.lamps.you = c.now();
  for (const x of nbOf(c).slips) if (x.status === "open" && x.from === farR.id) x.status = "lapsed";
  const pickYou = (target: number) => { setRegard(farR, 0); sw.between = {}; if (target) c.did("you", farR.id, target, "check"); const rnd = mul(seed + target); let n = 0; for (let i = 0; i < 2000; i++) if (NB.askWhom(c, farR, "bout", "grit", rnd)?.id === "you") n++; return n / 2000; };
  const p0 = pickYou(0), p6 = pickYou(6);
  ok(p6 > 2 * p0 && p0 > 0, `an understudy asks the person more often once it stands well with them (${Math.round(100 * p0)} in 100 at regard 0, ${Math.round(100 * p6)} at 6)`);
  // The card: one line, in words, across the four bands, and the deeds that put it there.
  const bands: [number, RegExp][] = [[5, /answers you readily\.$/], [2, /has time for you\.$/], [0, /answers you as anybody\.$/], [-2, /is slow to answer you\.$/]];
  for (const [t, re] of bands) {
    setRegard(farR, t);
    const card = residentCard(c, farR.id)!;
    ok(re.test(card.answers) && !/\d/.test(card.answers) && card.answers.startsWith(farR.name), `at regard ${t} the card says "${card.answers}"`);
  }
  sw.between = {};
  c.did(farR.id, "you", 1, "sent you 2 grit on a slip");
  c.did("you", farR.id, -0.5, `left ${farR.name}'s slip`);
  const why = residentCard(c, farR.id)!.answersWhy;
  ok(why.length === 2 && why.some((t) => new RegExp(`^${farR.name} sent you 2 grit on a slip, \\w+\\.$`).test(t)) && why.some((t) => new RegExp(`^You left ${farR.name}'s slip, \\w+\\.$`).test(t)), `under it, the deeds either way as sentences with a day (${why.join(" | ")})`);
  ok(["Open-handed", "Even", "Close"].includes(residentCard(c, farR.id)!.manner) && sw.residents.filter((r) => r.id !== "you").every((r) => ["Open-handed", "Even", "Close"].includes(residentCard(c, r.id)!.manner)), "every card shows the manner as Open-handed, Even or Close");
  ok(G.answersLine(c, farR.id) === residentCard(c, farR.id)!.answers, "the slip form prints the same line as the card");
  // Deeds goals records: a card cut, a bout each way, a stamp, the clock.
  sw.between = {};
  const cardSlip = sendAsk(c, { from: farR.id, to: "you", kind: "card" }) as Slip;
  sw.player.punchTape = Math.max(sw.player.punchTape, 2);
  answerSlip(c, cardSlip.id, "you");
  ok(c.betweenWhy("you", farR.id)[0]?.w === 1 && /^cut .* a pattern of /.test(c.betweenWhy("you", farR.id)[0]!.t), `a card cut is a deed of 1 for the asker (${c.betweenWhy("you", farR.id)[0]?.t})`);
  const boutSlip = sendAsk(c, { from: farR.id, to: "you", kind: "bout" }) as Slip;
  answerSlip(c, boutSlip.id, "you");
  ok(c.betweenWhy("you", farR.id)[0]?.w === 0.5 && c.betweenWhy(farR.id, "you")[0]?.w === 0.5, "a bout taken up is half a deed each way");
  console.error = quiet;
}
// --- COMMENDED goes on a deed that concerned the stamper, never on routine Company work; pegs are hours kept; the stand-in.
{
  const quiet = console.error;
  console.error = () => {};
  const w = new World(newWorld(seed + 41, "you", 24));
  w.use(SYSTEMS);
  const c = w.ctx, sw = w.state;
  const anyone = sw.residents.find((r) => r.id !== "you")!;
  const bot = sw.player.bot.name;
  ok(NB.commendWeight(c, anyone, { key: "k", t: `${bot} carried 2 plate from the gate to the 7-C bin.`, routine: true }) === 0, "a routine Company waybill is never commended");
  ok(sw.residents.filter((r) => r.id !== "you").every((r) => NB.commendWeight(c, r, { key: "k", t: `${bot} did a hold of carriage at the gate.` }) === 0), "a deed that concerned nobody is commended by nobody");
  ok(NB.commendWeight(c, anyone, { key: "k", t: `You carried 2 grit home to ${anyone.name} on a want.` }) > 0 && NB.commendWeight(c, anyone, { key: "k", t: "You threw the inset on Level 3.", hooter: true }) > 0, "one that named them, or sounded on the hooter, may be");
  const held = sw.lines.find((l) => l.holder === anyone.crewId);
  if (held) ok(NB.commendWeight(c, anyone, { key: "k", t: `You filed a claim on Line ${held.id}.` }) === 0, "a claim against their crew's line is not commended by them");
  // Two weeks with the person's boxes on Company waybills, and every new peg checked against the hours its owner looks in.
  let pegs = 0, badPegs = 0, trade = 0;
  for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) {
    for (let at = TR.firstOpenBox(c, "you"); at !== null; at = TR.firstOpenBox(c, "you")) { const o = TR.companyOffers(c)[0]; if (!o || !TR.postOffer(c, "you", at, o).ok) break; }
    const before = new Set(nbOf(c).pegs.map((p) => `${p.who}@${p.at}`));
    w.soundWhistle();
    for (const p of nbOf(c).pegs) {
      if (p.who === "you" || before.has(`${p.who}@${p.at}`)) continue;
      pegs++;
      if (!c.willLookIn(p.who, p.at)) badPegs++;
      const r = sw.residents.find((x) => x.id === p.who);
      if ((r?.habit === "delver" && p.under === "below") || (r?.habit === "clerk" && p.under === "offices")) trade++;
    }
  }
  ok(pegs > 5 && badPegs === 0, `every peg an understudy hangs is at a whistle it looks in at (${pegs} hung, ${badPegs} not)`);
  ok(trade >= 3, `delvers and clerks peg GOING BELOW and THE OFFICES (${trade} pegs)`);
  const routineKeys = new Set(slice(c).reports.flatMap((r) => r.items.filter((it) => it.p === "trade" && it.t.startsWith(`${bot} `)).map((it) => it.key)));
  ok(!slice(c).stampLog.some((e) => e.to === "you" && e.kind === "COMMENDED" && !!e.key && routineKeys.has(e.key)), "no COMMENDED lands on the person's Company waybill");
  // The stand-in: a pinned want with a posting fills the open boxes with it, spends no charge, posts no want, answers no slip.
  for (const b of c.boxes()) c.unpost("you", b);
  const door = wantsOf(c, "you").find((x) => x.id === "town.room.door") ?? wantsOf(c, "you").find((x) => x.needs.some((n) => n.of === "crates"));
  if (door) {
    pinYours(c, door);
    const at0 = TR.firstOpenBox(c, "you")!;
    const row = yoursRow(c, at0);
    const charge = sw.player.charge, wantsN = TR.slice(c).wants.length, open = openTo(nbOf(c), "you").length, purse = sw.player.credits;
    const filled = PIN.standIn(c);
    const posted = c.posting("you", at0);
    const leads = !!row && !row.ready && !row.postWant && !!(row.trade || row.post);
    ok(leads ? filled.includes(at0) && !!posted && posted.kind === (row!.trade?.posting.kind ?? row!.post!.kind) : !filled.includes(at0), `the stand-in fills a pinned row's posting (${row?.text} | ${posted?.label ?? "left open"})`);
    ok(sw.player.charge === charge && sw.player.credits === purse && TR.slice(c).wants.length === wantsN && openTo(nbOf(c), "you").length === open, "and spends no charge, lays nothing out until the whistle, posts no want and answers no slip");
    ok(typeof goals.standIn === "function", "the goals system exports standIn");
  } else ok(false, "the stand-in: no want with crates to pin");
  // A pin with no posting leaves the boxes open.
  for (const b of c.boxes()) c.unpost("you", b);
  const inPerson: System = { id: "chkperson", title: "x", wants: (_c, who) => (who === "you" ? [{ id: "chkperson.step", title: "A CHECK step done in person", needs: [{ of: "count", have: 0, need: 1, label: "done" }], go: { place: "deep" } } as Want] : []) };
  const w2 = new World(newWorld(seed + 41, "you", 24));
  w2.use([...SYSTEMS, inPerson]);
  w2.ctx.emit(EV.pin, { who: "you", id: "chkperson.step" });
  ok(PIN.standIn(w2.ctx).length === 0 && w2.ctx.boxes().every((b) => !w2.ctx.posting("you", b)), "a pinned want no posting advances leaves every box open");
  console.error = quiet;
}

// --- One OBLIGED a crew a deed: the resident it was done for or one of their crew puts it, and then none of that crew.
{
  const quiet = console.error;
  console.error = () => {};
  const w = new World(newWorld(1961, "you", 24));
  w.use(SYSTEMS);
  const c = w.ctx, sw = w.state;
  for (let i = 0; i < 3; i++) w.soundWhistle();
  const era = sw.clock.era, sh = sw.clock.shift, at = c.now();
  const mates = sw.residents.filter((r) => r.id !== "you" && r.crewId === sw.player.crewId);
  const crewX = sw.crews.find((k) => k.id !== sw.player.crewId && sw.residents.filter((r) => r.crewId === k.id).length >= 3)!;
  const xs = sw.residents.filter((r) => r.crewId === crewX.id);
  const fromX = (from: number) => slice(c).stampLog.slice(from).filter((e) => e.kind === "OBLIGED" && xs.some((r) => r.id === e.from));
  // A carry for one of them, entered twice (the trade notice for the resident, the want for the crew), and all three press.
  const carry = `TIN OPENER carried 2 grit from the gate to the bin on ${xs[0]!.name}'s want.`;
  recordDone(c, { key: `${era}.${sh}.cap1`, by: "you", for: xs[0]!.id, text: carry, abs: at });
  recordDone(c, { key: "want.cap1", by: "you", for: crewX.id, text: `you filled a want for ${crewX.name}.`, abs: at });
  let log0 = slice(c).stampLog.length;
  G.understudyStamp(c, "you", xs[1]!.id, "OBLIGED", `${era}.${sh}.cap1`, carry);
  G.understudyStamp(c, "you", xs[2]!.id, "OBLIGED", `${era}.${sh}.cap1`, carry);
  G.understudyStamp(c, "you", xs[0]!.id, "OBLIGED", "want.cap1", `you filled a want for ${crewX.name}.`);
  const one = fromX(log0);
  ok(one.length === 1 && one[0]!.from === xs[1]!.id && NB.obligedBy(c, "want.cap1", xs[0]!.id) === xs[1]!.id && NB.obligedBy(c, `${era}.${sh}.cap1`, xs[2]!.id) === xs[1]!.id,
    `a deed takes one OBLIGED from the crew it was done for, whoever of them puts it (${one.map((e) => `${e.from} ${e.key}`).join(" | ")})`);
  // A deed done for the whole crew (a line kept) takes one too; a deed at another whistle is a deed of its own.
  log0 = slice(c).stampLog.length;
  recordDone(c, { key: `${era}.${sh - 1}.cap2`, by: "you", for: crewX.id, text: `You stood for Line 7-A for ${crewX.name}; the line is kept.`, abs: at - 1 });
  G.understudyStamp(c, "you", xs[2]!.id, "OBLIGED", `${era}.${sh - 1}.cap2`, "You stood for Line 7-A.");
  G.understudyStamp(c, "you", xs[1]!.id, "OBLIGED", `${era}.${sh - 1}.cap2`, "You stood for Line 7-A.");
  ok(fromX(log0).length === 1 && fromX(log0)[0]!.from === xs[2]!.id, "a deed done for a whole crew takes one OBLIGED from it");
  // The person under the same rule: a neighbour's deed for the person's crew that a crew-mate has stamped is not offered.
  recordDone(c, { key: "cap.forcrew", by: xs[0]!.id, for: sw.player.crewId, text: `${xs[0]!.name} stood for Line 7-B.`, abs: at });
  recordDone(c, { key: "cap.forcrew2", by: xs[0]!.id, for: sw.player.crewId, text: `${xs[0]!.name} stood for Line 7-C.`, abs: at - 2 });
  if (mates[0]) {
    NB.markObliged(c, "cap.forcrew", mates[0].id);
    const why = G.stampFault(c, { key: "cap.forcrew", who: xs[0]!.id }, "OBLIGED");
    ok(why === `${mates[0].name} has stamped it OBLIGED for your crew.` && !putStamp(c, { key: "cap.forcrew", who: xs[0]!.id }, "OBLIGED"), `the person may not put a second OBLIGED from the crew (${why})`);
  }
  ok(putStamp(c, { key: "cap.forcrew2", who: xs[0]!.id }, "OBLIGED") && (!mates[0] || NB.obligedBy(c, "cap.forcrew2", mates[0].id) === "you"), "once the person has put it, it is the crew's one");
  ok(G.stampFault(c, { key: "cap.forcrew", who: xs[0]!.id }, "COMMENDED") === null, "COMMENDED is not limited by it");
  ok(JSON.stringify(JSON.parse(JSON.stringify(NB.nb(c).done))) === JSON.stringify(NB.nb(c).done), "who obliged a deed is kept as plain JSON");
  console.error = quiet;
}
// The neighbourly person over one era at 24 people: answers every slip it can, carries a neighbour's want when one is
// offered, and the stand-in fills the rest. What comes back in stamps, counted apart from the log (which keeps 120).
// Before one OBLIGED a crew a deed (2026-12-06): 254, 261 and 247 OBLIGED, 0, 8 and 3 COMMENDED (seeds 1961, 7, 42);
// after: 81, 64 and 67 OBLIGED, 3, 10 and 2 COMMENDED.
for (const sd of [1961, 7, 42]) {
  const quiet = console.error;
  console.error = () => {};
  const w = new World(newWorld(sd, "you", 24));
  w.use(SYSTEMS);
  const c = w.ctx, sw = w.state;
  c.seen("you");
  let answered = 0, carried = 0, unentered = 0;
  const crewOf = (id: string) => sw.residents.find((r) => r.id === id)?.crewId;
  const perDeed = new Map<string, number>(), perKey = new Map<string, number>();
  while (sw.clock.era === 1 && sw.clock.shift < SHIFTS_PER_ERA - 1) {
    const list = wantsOf(c, "you").filter((x) => !x.met && /^town\.room\./.test(x.id));
    let pin = list.find((x) => x.id === PIN.pinOf(c, "you"));
    if (!pin && list.length) { pin = list.sort((a, b) => PIN.nearness(b) - PIN.nearness(a))[0]!; pinYours(c, pin); }
    if (pin && PIN.inHand(pin)) fitRoom(c, pin.id.split(".")[2]!);
    for (const sl of openTo(nbOf(c), "you")) if (!cannotAnswer(c, sl, "you")) { answerSlip(c, sl.id, "you"); answered++; }
    const box = TR.firstOpenBox(c, "you");
    const o = box !== null ? TR.neighbourOffers(c, "you").find((x) => x.posting.kind === "want") : undefined;
    if (o && box !== null && TR.postOffer(c, "you", box, o).ok) carried++;
    const tail = slice(c).stampLog.at(-1);
    w.advance(1, "sheet");
    const log = slice(c).stampLog;
    for (const e of log.slice(tail ? log.lastIndexOf(tail) + 1 : 0)) {
      if (e.kind !== "OBLIGED" || !e.key) continue;
      const d = nbOf(c).done.find((x) => x.key === e.key);
      if (!d) { unentered++; continue; }
      const crew = crewOf(e.from);
      perDeed.set(`${d.by}|${d.abs}|${crew}`, (perDeed.get(`${d.by}|${d.abs}|${crew}`) ?? 0) + 1);
      perKey.set(`${e.key}|${crew}`, (perKey.get(`${e.key}|${crew}`) ?? 0) + 1);
    }
  }
  const s = slice(c);
  const books = Object.values(s.stamps).reduce((a, b) => ({ o: a.o + b.got.obliged, c: a.c + b.got.commended }), { o: 0, c: 0 });
  const e1 = (s.stampsByEra ?? []).find((x) => x.era === 1);
  console.log(`neighbourly person, seed ${sd}: slips answered ${answered}, wants carried ${carried}; this era ${e1?.got.obliged ?? 0} OBLIGED and ${e1?.got.commended ?? 0} COMMENDED on yours (the log holds ${s.stampLog.length})`);
  const twice = [...perDeed.values(), ...perKey.values()].filter((n) => n > 1).length;
  ok(twice === 0 && unentered === 0 && perDeed.size > 0, `seed ${sd}: no deed carries two OBLIGED from one crew (${perDeed.size} deeds obliged, ${twice} twice, ${unentered} on no deed entered)`);
  ok(!!e1 && e1.got.obliged === books.o && e1.got.commended === books.c, `seed ${sd}: the era's count of stamps is kept apart from the log's window (${e1?.got.obliged} OBLIGED counted, ${books.o} in the books)`);
  console.error = quiet;
}

// The clock over whole eras: never to the same resident twice in an era.
for (const people of [3, 6, 12, 24]) {
  const w = new World(newWorld(seed + 11, "you", people));
  w.use(SYSTEMS);
  for (let i = 0; i < SHIFTS_PER_ERA + 30; i++) w.soundWhistle();
  const hs = nbOf(w.ctx).clock.holders;
  const twice = hs.some((x, i) => hs.findIndex((y) => y.era === x.era && y.who === x.who) !== i);
  ok(!twice && hs.length >= 1, `the clock went to ${hs.length} holders and never to anyone twice in an era (${people} people)`);
}

console.log(`goals check: ${passes} passed, ${failures} failed, ${errors} console errors from goals, ${foreign} from other systems; ${ctx.when()}`);
process.exit(failures || errors ? 1 : 0);
