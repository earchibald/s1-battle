/**
 * Headless check of the goals system (docket, Shift Report, ambition, Induction card, stamps, Register).
 * Builds the real World with every system, drives a few weeks while emitting the events a player would cause,
 * and asserts on the results.
 *
 *   npx tsx scripts/works-goals-check.ts [--seed N]
 */
import { World, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { goals } from "../works/systems/goals/index";
import {
  AMB_PAY_TAPE, GROUP_ORDER, INDUCTION, INDUCTION_TOTAL, ambProgress, assemble, board, buildReport, inductionDone, markedCount,
  ownLines, pickAmbition, putStamp, rate, registerByEra, slice,
  knownFor, machineWords, neighbours, recordMet, reportView, residentCard, tonightCards, weekStrip,
} from "../works/systems/goals/rules";
import { bench, garage } from "../works/engine/index";
import { applyDemo } from "../works/systems/goals/demo";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;

let failures = 0, passes = 0;
const origError = console.error;
let errors = 0;
let foreign = 0;
// Errors raised in goals code fail the check; errors from other systems (being written alongside) are counted apart.
console.error = (...a: unknown[]) => { const txt = a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" "); if (/systems\/goals/.test(txt)) errors++; else foreign++; origError(...a); };
const sumGot = (sl: ReturnType<typeof slice>) => Object.values(sl.stamps).reduce((a, b) => a + b.got.noted + b.got.obliged + b.got.commended, 0);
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
ok(ownLines(ctx).some((l) => l.span === "tonight" && /Induction/.test(l.text) && /cr, once/.test(l.pay ?? "")), "the docket names an Induction row with its pay");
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
ok(putStamp(ctx, townItem, "COMMENDED"), "you can stamp another resident's notice");
ok(!putStamp(ctx, townItem, "COMMENDED"), "the same stamp cannot go on twice");
ok(putStamp(ctx, townItem, "NOTED"), "a different stamp can");
ok(!putStamp(ctx, yourItem, "NOTED"), "you cannot stamp your own deed");
ok(s.stamps[outsider.id]!.given.commended === 1 && s.stamps[outsider.id]!.given.noted === 1, "the stamps given to a resident are counted by kind");

// --- Induction: each row ticks once and pays once.
let inducted = 0;
const realAdd = ctx.addCredits;
ctx.addCredits = (n, why) => { if (/^Induction/.test(why)) inducted += n; realAdd(n, why); };
const before = inducted;
ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 50, road: "7-A to 12-B" });
ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 50, road: "7-A to 12-B" });
ctx.emit(EV.runSold, { who: outsider.id, good: "plate", crates: 4, credits: 50, road: "7-A to 12-B" });
const run = INDUCTION.find((r) => r.id === "run")!;
ok(inducted - before === run.pay, `selling a run pays the Induction row once (${inducted - before} vs ${run.pay})`);
ok(s.ind.run !== undefined, "the run row is ticked");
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
const paidLater = INDUCTION.filter((r) => !["run", "inset"].includes(r.id)).reduce((a, r) => a + r.pay, 0);
ok(inducted - mid === paidLater, `the other six rows paid ${paidLater} (got ${inducted - mid})`);
ok(s.inducted && st.tutorial.done, "all eight rows stamp the card INDUCTED and close the tutorial");
ok(st.player.articles.some((a) => /Induction card/.test(a.name)), "the stamped card goes on the mantelpiece");
const c2 = inducted;
for (const r of INDUCTION) for (const ev of r.events) ctx.emit(ev, { who: "you", level: 1, main: "pumps", setting: "levels" });
ok(inducted === c2, "no row pays twice");
ok(INDUCTION_TOTAL > 0 && INDUCTION.length === 8, "eight rows with stated pay");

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
ok(p.done === 2 && /largest share/.test(p.next), `half done: ten crates placed, next the largest share (${p.done}, ${p.next})`);
ctx.emit(EV.toppedOut, { schemeId: "elsewhere", name: "Bandstand" });
ok(ambProgress(st, s.amb)!.done === 2, "another scheme topping out does not count");
ctx.emit(EV.placed, { who: "you", crates: 5, schemeId: "tram" });
ok(ambProgress(st, s.amb)!.done === 3, "leading the shares is step three");
ctx.emit(EV.toppedOut, { schemeId: "tram", name: "Tram Shed" });
ok(s.amb.kept.includes("topout"), "topping out in the lead keeps it");

// --- Residents stamp the player's deeds now and then.
const came = s.cameIn.length;
for (let i = 0; i < 30; i++) { ctx.notice(`${st.player.name} hauled 3 crates of cells, shift ${i}.`, { cause: st.player.name, place: "trade" }); whistle(); }
ok(s.cameIn.length > came, `residents stamped some of your deeds (${s.cameIn.length - came} in 30 shifts)`);
ok(st.notices.some((n) => / stamped it (NOTED|OBLIGED|COMMENDED): /.test(n.text)), "a stamp shows as a small notice");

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
ok(tonightCards(ctx, strangeTonight).some((c) => c.line.text === "CHECK a job from elsewhere"), "and can be one of tonight's cards");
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
ok(JSON.stringify(s).length < 40_000, `the slice stays small (${JSON.stringify(s).length} bytes)`);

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
let dull = 0, lively = 0, lost = 0, longest = 0;
for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) {
  w3.soundWhistle();
  const rep = s3.reports[s3.reports.length - 1]!;
  const v = reportView(st3, rep);
  const n = v.touches.length + v.hooters.length + v.people.reduce((a, p) => a + p.items.length, 0) + (v.town ? 1 : 0) + v.rest.length;
  if (n !== rep.items.length) lost++;
  const rows = v.touches.length + v.hooters.length + v.people.length + (v.town ? 1 : 0);
  if (v.dull) { dull++; if (rows > 1) lost++; } else { lively++; longest = Math.max(longest, rows - v.touches.length - v.hooters.length); }
}
ok(lost === 0, "the report read by person loses no line, and a dull shift is said in one");
ok(dull >= 5 && lively >= 5, `a fortnight has dull shifts and lively ones (${dull} dull, ${lively} lively)`);
ok(longest <= 4, `a lively report names three neighbours and one town line at most (${longest})`);
const mon = s3.reports[s3.reports.length - 1]!;
ok(mon.shift % SHIFTS_PER_WEEK === 0 && !!mon.week && mon.week.length >= 1 && mon.week.length <= 4, `Monday's report carries the week in the town, four lines at most (${mon.week?.length})`);
ok(s3.reports.filter((r) => r.week).length === 1, "of the eight reports kept, only Monday 06.00's carries the week");
const by3 = assemble(c3, (c3 as any).docket?.() ?? [], null);
const cards3 = tonightCards(c3, by3);
ok(cards3.length >= 1 && cards3.length <= 3, `tonight leads with one to three jobs (${cards3.length})`);
ok(cards3.every((c) => (c.line.charge ?? 0) <= st3.player.charge), "every job on tonight's cards is within the charge in hand");
ok(new Set(cards3.map((c) => `${c.line.go!.place}/${c.kicker ?? ""}`)).size === cards3.length, "tonight's cards are one to a place");
ok(!cards3.some((c) => c.urgent), "no Audit card before week 7");
const strip3 = weekStrip(c3);
ok(strip3.length >= 2 && strip3.every((d, i) => i === 0 || d.shift >= strip3[i - 1]!.shift), "the week's dated things are in time order");
ok(!strip3.some((d) => d.gates), "no count to the gates before the Audit is posted");
const nb = neighbours(st3);
ok(nb.length === 23 && nb.every((r) => residentCard(c3, r.id) !== null), "every one of the 23 neighbours has a card");
ok(residentCard(c3, "you") === null, "there is no neighbour's card for the resident themself");
// Each card is a person: after a fortnight most have a count of their own, and no two read the same.
const cards = nb.map((r) => residentCard(c3, r.id)!);
ok(cards.filter((c) => c.era.length > 0).length >= 18, `most neighbours have an era counted from what they did (${cards.filter((c) => c.era.length > 0).length} of 23)`);
ok(new Set(cards.map((c) => `${c.trade}|${c.era.join(" ")}`)).size === cards.length, "no two neighbours' cards read the same");
ok(cards.filter((c) => c.known).length >= 18, "most neighbours are known for something");
ok(cards.filter((c) => !/None seen/.test(c.machine)).length >= 4, "machines seen on the calendar are entered on their owners' cards");
// Stamps: the count exchanged with each resident is kept in a plain shape for other systems to read.
const item3 = s3.reports.flatMap((r) => r.items).find((it) => it.who)!;
ok(!!item3 && putStamp(c3, item3, "COMMENDED") && residentCard(c3, item3.who!)!.commended === 1, "a Commended is entered on the neighbour's card for the era");
ok(putStamp(c3, item3, "OBLIGED"), "an Obliged goes on the same line");
const book3 = (st3.places as any).goals.stamps[item3.who!];
ok(book3.given.commended === 1 && book3.given.obliged === 1 && book3.given.noted === 0 && book3.got.noted === 0, "state.places.goals.stamps[id] is { given: {noted, obliged, commended}, got: {...} }");
ok(residentCard(c3, item3.who!)!.between.some((t) => /1 Obliged, 1 Commended/.test(t)), "the card says what stamps stand between you");
// The log other systems read: one plain entry a stamp, { to, from, kind, era, shift }, both ways.
const log3 = (st3.places as any).goals.stampLog as { to: string; from: string; kind: string; era: number; shift: number }[];
const mine3 = log3.filter((e) => e.from === "you" && e.to === item3.who);
ok(mine3.length === 2 && mine3.map((e) => e.kind).join() === "COMMENDED,OBLIGED" && mine3.every((e) => e.era === st3.clock.era && e.shift === st3.clock.shift), "state.places.goals.stampLog has { to, from, kind, era, shift } for each stamp you put");
const back3 = log3.filter((e) => e.to === "you");
ok(back3.length === sumGot(s3) && back3.every((e) => nb.some((r) => r.id === e.from) && ["NOTED", "OBLIGED", "COMMENDED"].includes(e.kind)), `and for each stamp a neighbour put on yours (${back3.length})`);
ok(log3.length <= 120 && JSON.stringify(log3).length < 12_000, "the log is kept short");
// Each card reads as a person: what they are known for is seldom shared, they stand somewhere among the neighbours,
// and their fights and slips are said.
const knownSet = new Set(cards.map((c) => c.known).filter(Boolean));
ok(knownSet.size >= 17, `what neighbours are known for is mostly their own (${knownSet.size} different among ${cards.filter((c) => c.known).length})`);
ok(cards.filter((c) => c.standing.length || /than any of your neighbours|second only to|as many as|level with|as deep as|as often as|as much as/.test(c.known ?? "")).length >= 8, `several stand first or second among the neighbours at something (${cards.filter((c) => c.standing.length).length})`);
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
ok(metCard.between.some((t) => /1 fight .* your side won it/.test(t)), `the card says who won (${metCard.between.join(" | ")})`);
// Points left on the bench are a job for tonight.
const kind3 = st3.player.bot.kind as any;
const thin = garage.stockBuild(kind3) as any;
for (const k of Object.keys(thin.levels)) if (thin.levels[k] > 0) thin.levels[k] -= 1;
bench.fit("you", kind3, thin);
const benchLine = ownLines(c3).find((l) => l.go?.sub === "bench");
ok(!!benchLine && /points unspent on the bench/.test(benchLine.text), `points unspent on the bench go on the docket (${benchLine?.text})`);
ok(tonightCards(c3, assemble(c3, (c3 as any).docket?.() ?? [], null)).some((c) => c.kicker === "THE BENCH"), "and are one of tonight's cards");
const fittedWords = machineWords(c3, "you", st3.player.bot).text;
ok(fittedWords.startsWith(`${st3.player.bot.name}, `) && /own pattern, \d+ of 60 points/.test(fittedWords), `the docket names the build you fitted, as the bench describes it (${fittedWords})`);
ok(fittedWords === c3.engine.brief({ ...c3.engine.stock(st3.player.bot.kind as any, { owner: "you", name: st3.player.bot.name }) }), "in the engine's own words (briefOf)");
bench.fit("you", kind3, null);
ok(!ownLines(c3).some((l) => l.go?.sub === "bench"), "the stock saw, two points under its allowance, has no bench job");

// --- Weeks 7 and 8: the Audit leads tonight's cards and the strip counts the whistles to the gates.
for (let i = st3.clock.shift; i < 6 * SHIFTS_PER_WEEK + 4; i++) w3.soundWhistle();
const by7 = assemble(c3, (c3 as any).docket?.() ?? [], null);
const cards7 = tonightCards(c3, by7);
ok(cards7.length <= 3 && !!cards7[0]?.urgent && (cards7[0].line as any).from === "audit", `in week 7 the first of tonight's cards is the Audit's most urgent job (${cards7[0]?.head})`);
const strip7 = weekStrip(c3);
ok(!!strip7[0]?.gates && strip7[0].when === `${SHIFTS_PER_ERA - st3.clock.shift} whistles`, `the week's strip opens with the count to the gates (${strip7[0]?.when})`);
ok(c3.mod("audit.march", 0) < 1 || !strip7.some((d) => /hearing: your crew keeps it/.test(d.what)), "while the Audit marches the strip shows no weekly hearings, which stand down");
for (let i = st3.clock.shift; i < 7 * SHIFTS_PER_WEEK + 9; i++) w3.soundWhistle();
const cards8 = tonightCards(c3, assemble(c3, (c3 as any).docket?.() ?? [], null));
ok(!!cards8[0]?.urgent, `and in week 8 (${cards8[0]?.head})`);
// A neighbour's era is put by at the Audit as one line, and the count begins again.
const knownEra1 = nb.filter((r) => s3.people[r.id] && knownFor(s3.people[r.id]!.t) !== null).length;
for (let i = st3.clock.shift; i < SHIFTS_PER_ERA + 2; i++) w3.soundWhistle();
const cardsEra2 = nb.map((r) => residentCard(c3, r.id)!);
ok(knownEra1 >= 18 && cardsEra2.filter((c) => c.past.some((t) => /^Era 1: /.test(t))).length >= 18, "at the Audit each neighbour's era is put by as one line");
ok(JSON.stringify(s3).length < 60_000, `with 23 neighbours counted the slice stays small (${JSON.stringify(s3).length} bytes)`);
ok(JSON.stringify(JSON.parse(JSON.stringify(st3))) === JSON.stringify(st3), "the third town survives JSON");

console.log(`goals check: ${passes} passed, ${failures} failed, ${errors} console errors from goals, ${foreign} from other systems; ${ctx.when()}`);
process.exit(failures || errors ? 1 : 0);
