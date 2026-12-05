/**
 * Red team, part 3: the best legal line through a first fortnight and through an era, and what a resident who arrives
 * late (in week 5, or at the start of Era 2) finds. Nothing here bends a rule: every policy uses the places' own
 * functions. Under the day sheet a machine does one job a shift: trade is a posting a box, which costs no charge, and a
 * visit in person (below, the Offices) takes the next box and spends charge. Prints tables, then one line for each
 * fairness question: PROVED (unfair), HELD (fair), or GONE (the mechanism is gone).
 *
 *   npx tsx scripts/works-redteam-fairness.ts [--seed N] [--quick]
 */
import type { World } from "../works/core/world";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK, SHIFT_WAGE } from "../works/core/types";
import { L, TR, capped, cr, deepOnce, line, linesPolicy, logged, mk, officesPolicy, pad, seedArg, toteValue, tradeAhead, tradeFirst, tradeSkilled, worth, type Policy } from "./works-redteam-lib";

const args = process.argv.slice(2);
const SEED = seedArg();
const QUICK = args.includes("--quick");
const t0 = Date.now();

const both = (...ps: Policy[]): Policy => (w) => { for (const p of ps) p(w); };
/** The Offices on the night shift (22.00): the visit takes the 06.00 box; postings for pay in the others. */
const nightsOffices: Policy = (w) => { if (w.state.clock.shift % 3 === 2) capped(w, 81, officesPolicy("fixer")); tradeSkilled(w); };
/** An Offices visit at every whistle: each takes the next box, so no posting is ever settled. */
const officesAll: Policy = (w) => { capped(w, 81, officesPolicy("fixer")); tradeSkilled(w); };
/** A visit below on Monday and Thursday mornings (Levels 1 to 3), postings for pay otherwise. */
const deepTwice: Policy = (w) => { const d = w.state.clock.shift % SHIFTS_PER_WEEK; if (d === 0 || d === 9) capped(w, 81, deepOnce(3)); tradeSkilled(w); };

const POLICIES: { id: string; how: string; p: Policy }[] = [
  { id: "trade", how: "a posting a box chosen for pay, the next box at every whistle", p: tradeSkilled },
  { id: "trade ahead", how: "a posting a box chosen for pay, all three boxes as they open", p: tradeAhead },
  { id: "company top", how: "the Company's top row in every box", p: tradeFirst },
  { id: "lines+trade", how: "two claims where the trials say 50 in 100, the docks, then postings for pay", p: linesPolicy(2) },
  { id: "offices", how: "an Offices visit every whistle", p: officesAll },
  { id: "offices nights", how: "the Offices at 22.00, postings otherwise", p: nightsOffices },
  { id: "deep+trade", how: "Levels 1 to 3 twice a week, postings otherwise", p: deepTwice },
  { id: "all+tote", how: "lines+trade and the Tote's value bets at 50 cr", p: both(linesPolicy(2), toteValue) },
];

interface Out { worth: number; credits: number; brass: number; tape: number; articles: number; charge: number; shifts: number; held: number; firsts: number; wins: number; filed: number }
function play(w: World, p: Policy, shifts: number): Out {
  const a = worth(w.ctx), me = w.state.player.name;
  const regBefore = w.state.register.filter((e) => e.who === me).length;
  let charge = 0;
  for (let i = 0; i < shifts; i++) { const b = w.state.player.charge; p(w); charge += Math.max(0, b - w.state.player.charge); w.soundWhistle(); }
  const b = worth(w.ctx), ls = L.slice(w.ctx);
  return {
    worth: b.total - a.total, credits: b.credits - a.credits, brass: b.brass - a.brass, tape: b.tape - a.tape, articles: b.articles - a.articles, charge, shifts,
    held: w.state.lines.filter((l) => l.holder === w.state.player.crewId).length,
    firsts: w.state.register.filter((e) => e.who === me).length - regBefore, wins: ls.stats.won, filed: ls.stats.filed,
  };
}
const perW = (o: Out) => (o.worth / Math.max(1, o.shifts)).toFixed(1);
const row = (id: string, o: Out, how: string) => console.log(`  ${id.padEnd(15)} ${pad(o.charge, 6)} ${pad(Math.round(o.worth), 8)} ${pad(perW(o), 7)} ${pad(o.brass, 5)} ${pad(o.tape, 4)} ${pad(o.held, 4)} ${pad(o.firsts, 6)}  ${how}`);
const head = () => console.log(`  ${"line".padEnd(15)} ${pad("charge", 6)} ${pad("worth", 8)} ${pad("cr/whs", 7)} ${pad("brass", 5)} ${pad("tape", 4)} ${pad("held", 4)} ${pad("firsts", 6)}`);

// ---------------------------------------------------------------- the best line through a first fortnight
const FORT = 2 * SHIFTS_PER_WEEK;
console.log(`Red team, fairness, seed ${SEED}${QUICK ? " (quick)" : ""}.`);
console.log(`The first fortnight (${FORT} whistles): worth gained (credits, store at the gate, articles not kept), credits a whistle, brass and tape apart, lines the crew holds at the end, Register entries in the resident's name. The Company pays about ${SHIFT_WAGE} cr a shift.`);
head();
const fort: Record<string, Out> = {};
for (const x of POLICIES) { fort[x.id] = play(mk(SEED), x.p, FORT); row(x.id, fort[x.id]!, x.how); }
const bestF = Object.entries(fort).sort((a, b) => b[1].worth - a[1].worth)[0]!;

// ---------------------------------------------------------------- the best line through an era
const ERA = SHIFTS_PER_ERA - 1;
const eraRuns: Record<string, Out> = {};
if (!QUICK) {
  console.log(`\nAn era (${ERA} whistles, stopped at the last before the Audit). The Audit clears credits and the store; what is kept is brass, tape, articles on the mantelpiece, kit, tickets and the Register.`);
  head();
  for (const x of POLICIES.filter((p) => ["trade", "lines+trade", "offices nights", "deep+trade"].includes(p.id))) { eraRuns[x.id] = play(mk(SEED), x.p, ERA); row(x.id, eraRuns[x.id]!, x.how); }
}

// ---------------------------------------------------------------- what the town looks like to a late joiner
interface Scene { company: number; crew: number; fileable: number; fair: number; firstsTaken: number; schemes: number }
function scene(w: World): Scene {
  const ctx = w.ctx, st = w.state, me = L.playerFighter(ctx);
  const fileable = st.lines.filter((l) => L.mayFile(ctx, st.player.crewId, l, true).ok);
  const fair = fileable.filter((l) => L.chance(ctx, me, L.holderEntry(ctx, l)) >= 0.5).length;
  const era = st.clock.era;
  const firsts = st.register.filter((e) => e.era === era && /^First/.test(e.what));
  const town = st.places.town as { schemes?: { toppedOut?: number }[] } | undefined;
  return {
    company: st.lines.filter((l) => !l.holder).length, crew: st.lines.filter((l) => l.holder === st.player.crewId).length,
    fileable: fileable.length, fair, firstsTaken: new Set(firsts.map((e) => e.what)).size,
    schemes: (town?.schemes ?? []).filter((s) => s.toppedOut !== undefined).length,
  };
}
const LATE = 4 * SHIFTS_PER_WEEK;
const P = POLICIES.find((x) => x.id === "lines+trade")!;
const Tp = POLICIES.find((x) => x.id === "trade")!;
const after = (n: number) => { const w = mk(SEED); for (let i = 0; i < n; i++) w.soundWhistle(); return w; };

const early = mk(SEED); const sEarly = scene(early); const oEarly = play(early, P.p, FORT);
const wk5 = after(LATE); const purse5 = wk5.state.player.credits, sWk5 = scene(wk5); const oWk5 = play(wk5, P.p, FORT);
const oWk5t = play(after(LATE), Tp.p, FORT);
const earlyT = play(mk(SEED), Tp.p, FORT);
let sEra2: Scene | null = null, oEra2: Out | null = null, oEra2t: Out | null = null, purse2 = 0;
if (!QUICK) {
  const e2 = after(SHIFTS_PER_ERA);
  purse2 = e2.state.player.credits; sEra2 = scene(e2); oEra2 = play(e2, P.p, FORT);
  oEra2t = play(after(SHIFTS_PER_ERA), Tp.p, FORT);
}
const crewHold = (w: World) => { const by: Record<string, number> = {}; for (const l of w.state.lines) if (l.holder) by[l.holder] = (by[l.holder] ?? 0) + 1; return Object.values(by).sort((a, b) => b - a)[0] ?? 0; };

console.log(`\nA late joiner, ${P.id} for a fortnight from the day they arrive:`);
console.log(`  ${"arrives".padEnd(16)} ${pad("purse", 6)} ${pad("Co.", 4)} ${pad("crew", 4)} ${pad("fileable", 8)} ${pad("50/100+", 7)} ${pad("firsts gone", 11)} ${pad("schemes", 7)} ${pad("worth", 8)} ${pad("cr/whs", 7)} ${pad("held", 4)} ${pad("won/filed", 9)} ${pad("trade only", 10)} ${pad("cr/whs", 7)}`);
const lr = (id: string, purse: number, s: Scene, o: Out, t: Out) => console.log(`  ${id.padEnd(16)} ${pad(purse, 6)} ${pad(s.company, 4)} ${pad(s.crew, 4)} ${pad(s.fileable, 8)} ${pad(s.fair, 7)} ${pad(s.firstsTaken, 11)} ${pad(s.schemes, 7)} ${pad(Math.round(o.worth), 8)} ${pad(perW(o), 7)} ${pad(o.held, 4)} ${pad(`${o.wins}/${o.filed}`, 9)} ${pad(Math.round(t.worth), 10)} ${pad(perW(t), 7)}`);
lr("week 1", 100, sEarly, oEarly, earlyT);
lr("week 5", purse5, sWk5, oWk5, oWk5t);
if (sEra2 && oEra2 && oEra2t) lr("Era 2, week 1", purse2, sEra2, oEra2, oEra2t);
console.log(`  (Co. = lines the Company holds, crew = lines the resident's own crew-mates hold, fileable = lines the crew may file on under one claim a crew and no filing downward, 50/100+ = of those, where the trials give the stock machine an even chance or better)`);

console.log("");
line(oWk5.worth < 0.8 * oEarly.worth, "late.week5",
  `a resident who arrives in week 5 and plays ${P.id} for a fortnight takes ${cr(oWk5.worth)} against ${cr(oEarly.worth)} for the same fortnight from week 1 (${Math.round((100 * oWk5.worth) / Math.max(1, oEarly.worth))} in 100); trade alone ${cr(oWk5t.worth)} against ${cr(earlyT.worth)}. `
  + `They find ${sWk5.company} lines with the Company and ${sWk5.fileable} they may file on (${sWk5.fair} at even chances), against ${sEarly.company} and ${sEarly.fileable} (${sEarly.fair}) in week 1; the busiest crew holds ${crewHold(wk5)}; ${sWk5.firstsTaken} of the era's firsts are entered. They win ${oWk5.wins} of ${oWk5.filed} claims and hold ${oWk5.held} lines at the end, against ${oEarly.wins} of ${oEarly.filed} and ${oEarly.held}.`);
if (sEra2 && oEra2 && oEra2t) {
  line(oEra2t.worth > 1.25 * earlyT.worth, "trade.drift",
    `trade alone in the first fortnight of Era 2 takes ${cr(oEra2t.worth)}, ${perW(oEra2t)} cr a whistle, against ${cr(earlyT.worth)}, ${perW(earlyT)} cr a whistle, in Era 1 (the old drift was 41.7 against 31.5 cr a charge). What the town built in Era 1 stands.`);
  line(oEra2.worth < 0.8 * oEarly.worth, "late.era2",
    `a resident who arrives at the start of Era 2 takes ${cr(oEra2.worth)} in their first fortnight with ${P.id}, against ${cr(oEarly.worth)} in Era 1 (${Math.round((100 * oEra2.worth) / Math.max(1, oEarly.worth))} in 100). Purse ${cr(purse2)}. They find ${sEra2.company} lines with the Company, ${sEra2.fileable} fileable (${sEra2.fair} at even chances), ${sEra2.schemes} schemes topped out. They win ${oEra2.wins} of ${oEra2.filed} claims and hold ${oEra2.held} at the end.`);
}
const tr = fort["trade"]!, ah = fort["trade ahead"]!, co = fort["company top"]!, of = fort["offices"]!;
line(false, "best.fortnight",
  `the best first fortnight on seed ${SEED} is "${bestF[0]}": ${cr(bestF[1].worth)}, ${perW(bestF[1])} cr a whistle, ${bestF[1].brass} brass, ${bestF[1].tape} tape, ${bestF[1].held} lines held, ${bestF[1].firsts} Register entries.`);
line(tr.worth > 1.25 * ah.worth || co.worth / FORT < 650 / SHIFTS_PER_WEEK, "sheet.ahead",
  `postings chosen for pay at every whistle make ${perW(tr)} cr a whistle; the same postings put in all three boxes as they open make ${perW(ah)}; the Company's top row in every box ${perW(co)}. The book's band for Company tickets alone is 650 to 1,250 cr a week (${(650 / SHIFTS_PER_WEEK).toFixed(0)} to ${(1250 / SHIFTS_PER_WEEK).toFixed(0)} a whistle), and a box filled three whistles ahead should pay within a twentieth of one filled fresh.`);
line(of.worth / FORT > 1.5 * Math.max(1, tr.worth / FORT), "offices.pay",
  `an Offices visit at every whistle makes ${perW(of)} cr a whistle in credits, ${of.tape} tape and ${of.firsts} Register entries in a fortnight, for ${of.charge} charge; postings chosen for pay make ${perW(tr)} cr a whistle. The book has the Company pay about ${SHIFT_WAGE} cr a shift of a machine and visits in person pay in the kept column, not in credits.`);
if (!QUICK) {
  const bestE = Object.entries(eraRuns).sort((a, b) => b[1].worth - a[1].worth)[0]!;
  line(false, "best.era", `the best era on seed ${SEED} by credits is "${bestE[0]}": ${cr(bestE[1].worth)}, ${bestE[1].brass} brass, ${bestE[1].tape} tape, ${bestE[1].firsts} Register entries. All of the credits are cleared at the Audit.`);
}
void TR;
if (logged.length) console.log(`\n${logged.length} errors logged by the game, the first: ${logged[0]}`);
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
