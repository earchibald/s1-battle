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
} from "../works/systems/goals/rules";
import { applyDemo } from "../works/systems/goals/demo";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;

let failures = 0, passes = 0;
const origError = console.error;
let errors = 0;
let foreign = 0;
// Errors raised in goals code fail the check; errors from other systems (being written alongside) are counted apart.
console.error = (...a: unknown[]) => { const txt = a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" "); if (/systems\/goals/.test(txt)) errors++; else foreign++; origError(...a); };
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
ok(s.stampedBy[outsider.id] === 2, "the stamped resident is remembered");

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

console.log(`goals check: ${passes} passed, ${failures} failed, ${errors} console errors from goals, ${foreign} from other systems; ${ctx.when()}`);
process.exit(failures || errors ? 1 : 0);
