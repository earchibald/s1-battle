/**
 * Red team, part 3: the best legal line through a first fortnight and through an era, and what a resident who arrives
 * late (in week 5, or at the start of Era 2) finds. Nothing here bends a rule: every policy uses the places' own
 * functions with the charge the whistle gives. Prints tables, then one PROVED or HELD line for each fairness question.
 *
 *   npx tsx scripts/works-redteam-fairness.ts [--seed N] [--quick]
 */
import type { World } from "../works/core/world";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK } from "../works/core/types";
import { L, TM, TR, capped, cr, deepAll, haulDocks, line, linesPolicy, logged, mk, officesPolicy, pad, toteValue, tradeSkilled, worth, type Policy } from "./works-redteam-lib";

const args = process.argv.slice(2);
const SEED = Number(args[args.indexOf("--seed") + 1]) || 1961;
const QUICK = args.includes("--quick");
const t0 = Date.now();

/** Trade, but the run that pays most in credits, not most a charge: a playtester's first week. */
const tradeGreedy: Policy = (w) => {
  const ctx = w.ctx, st = w.state;
  for (let k = 0; k < 12; k++) {
    const all = TR.candidateSpecs(ctx, "you").map((spec) => ({ spec, q: TR.quoteRun(ctx, spec, "you") }))
      .filter((x) => x.q.ok && x.q.net > 0 && x.q.charge <= st.player.charge && x.q.buy + x.q.toll <= st.player.credits);
    const pick = all.sort((a, b) => b.q.net - a.q.net || a.q.charge - b.q.charge)[0];
    if (!pick || !TR.sendRun(ctx, pick.spec, "you").ok) break;
  }
};
const both = (...ps: Policy[]): Policy => (w) => { for (const p of ps) p(w); };
/** Offices on the night shift (22.00), trade the other two: the tape and the articles, and the credits. */
const nightsOffices: Policy = (w) => { if (w.state.clock.shift % 3 === 2) capped(w, 81, officesPolicy("fixer")); capped(w, 81, tradeSkilled); };
/** One descent on Monday and Thursday mornings for brass, trade the rest. */
const deepTwice: Policy = (w) => { const d = w.state.clock.shift % SHIFTS_PER_WEEK; if (d === 0 || d === 9) capped(w, 81, deepAll(3)); capped(w, 81, tradeSkilled); };

const POLICIES: { id: string; how: string; p: Policy }[] = [
  { id: "trade", how: "the best run a charge, every whistle", p: tradeSkilled },
  { id: "trade greedy", how: "the run that pays most in credits", p: tradeGreedy },
  { id: "lines+trade", how: "two claims where the trials say 50 in 100, its docks, then runs", p: both(linesPolicy(2), tradeSkilled) },
  { id: "offices", how: "a scripted visit with a fixer, every whistle", p: officesPolicy("fixer") },
  { id: "offices nights", how: "the Offices at 22.00, runs at 06.00 and 14.00", p: nightsOffices },
  { id: "deep+trade", how: "Levels 1 to 3 twice a week, runs otherwise", p: deepTwice },
  { id: "all+tote", how: "lines+trade and the Tote's value bets at 50 cr", p: both(linesPolicy(2), tradeSkilled, toteValue) },
];

interface Out { worth: number; credits: number; brass: number; tape: number; articles: number; charge: number; held: number; firsts: number; wins: number; filed: number }
function play(w: World, p: Policy, shifts: number): Out {
  const a = worth(w.ctx), me = w.state.player.name;
  const regBefore = w.state.register.filter((e) => e.who === me).length;
  let charge = 0;
  for (let i = 0; i < shifts; i++) { charge += capped(w, 81, p); w.soundWhistle(); }
  const b = worth(w.ctx), ls = L.slice(w.ctx);
  return {
    worth: b.total - a.total, credits: b.credits - a.credits, brass: b.brass - a.brass, tape: b.tape - a.tape, articles: b.articles - a.articles, charge,
    held: w.state.lines.filter((l) => l.holder === w.state.player.crewId).length,
    firsts: w.state.register.filter((e) => e.who === me).length - regBefore, wins: ls.stats.won, filed: ls.stats.filed,
  };
}
const row = (id: string, o: Out, how: string) => console.log(`  ${id.padEnd(15)} ${pad(o.charge, 5)} ${pad(Math.round(o.worth), 8)} ${pad((o.worth / Math.max(1, o.charge)).toFixed(1), 6)} ${pad(o.brass, 5)} ${pad(o.tape, 4)} ${pad(o.held, 4)} ${pad(o.firsts, 6)}  ${how}`);
const head = () => console.log(`  ${"line".padEnd(15)} ${pad("charge", 5)} ${pad("worth", 8)} ${pad("cr/ch", 6)} ${pad("brass", 5)} ${pad("tape", 4)} ${pad("held", 4)} ${pad("firsts", 6)}`);

// ---------------------------------------------------------------- the best line through a first fortnight
const FORT = 2 * SHIFTS_PER_WEEK;
console.log(`The first fortnight (${FORT} whistles), seed ${SEED}: worth gained (credits, store at the gate, articles), brass and tape apart, lines the crew holds at the end, Register entries in the resident's name.`);
head();
const fort: Record<string, Out> = {};
for (const x of POLICIES) { fort[x.id] = play(mk(SEED), x.p, FORT); row(x.id, fort[x.id]!, x.how); }
const bestF = Object.entries(fort).sort((a, b) => b[1].worth - a[1].worth)[0]!;

// ---------------------------------------------------------------- the best line through an era
const ERA = SHIFTS_PER_ERA - 1;
const eraRuns: Record<string, Out> = {};
if (!QUICK) {
  console.log(`\nAn era (${ERA} whistles, stopped at the last before the Audit), seed ${SEED}. The Audit clears credits and the store; what is kept is brass, tape, articles, kit, tickets and the Register.`);
  head();
  for (const x of POLICIES.filter((p) => ["trade", "lines+trade", "offices nights", "deep+trade"].includes(p.id))) { eraRuns[x.id] = play(mk(SEED), x.p, ERA); row(x.id, eraRuns[x.id]!, x.how); }
}

// ---------------------------------------------------------------- what the town looks like to a late joiner
interface Scene { lines: number; company: number; crew: number; fileable: number; fair: number; firstsTaken: number; firstsMine: number; schemes: number }
function scene(w: World): Scene {
  const ctx = w.ctx, st = w.state, me = L.playerFighter(ctx);
  const fileable = st.lines.filter((l) => L.canFile(ctx, l).ok || /charge|transfer fee/.test(L.canFile(ctx, l).why));
  const fair = fileable.filter((l) => L.chance(ctx, me, L.holderEntry(ctx, l)) >= 0.5).length;
  const era = st.clock.era;
  const firsts = st.register.filter((e) => e.era === era && /^First/.test(e.what));
  const town = st.places.town as { schemes?: { toppedOut?: number }[] } | undefined;
  return {
    lines: st.lines.length, company: st.lines.filter((l) => !l.holder).length, crew: st.lines.filter((l) => l.holder === st.player.crewId).length,
    fileable: fileable.length, fair, firstsTaken: new Set(firsts.map((e) => e.what)).size, firstsMine: firsts.filter((e) => e.who === st.player.name).length,
    schemes: (town?.schemes ?? []).filter((s) => s.toppedOut !== undefined).length,
  };
}
const LATE = 4 * SHIFTS_PER_WEEK;
const P = POLICIES.find((x) => x.id === "lines+trade")!;
const T = POLICIES.find((x) => x.id === "trade")!;

const early = mk(SEED); const sEarly = scene(early); const oEarly = play(early, P.p, FORT);
const wk5 = mk(SEED); for (let i = 0; i < LATE; i++) wk5.soundWhistle();
const purse5 = wk5.state.player.credits, sWk5 = scene(wk5); const oWk5 = play(wk5, P.p, FORT);
const wk5t = mk(SEED); for (let i = 0; i < LATE; i++) wk5t.soundWhistle(); const oWk5t = play(wk5t, T.p, FORT);
const earlyT = play(mk(SEED), T.p, FORT);
let sEra2: Scene | null = null, oEra2: Out | null = null, oEra2t: Out | null = null, purse2 = 0;
if (!QUICK) {
  const e2 = mk(SEED); for (let i = 0; i < SHIFTS_PER_ERA; i++) e2.soundWhistle();
  purse2 = e2.state.player.credits; sEra2 = scene(e2); oEra2 = play(e2, P.p, FORT);
  const e2t = mk(SEED); for (let i = 0; i < SHIFTS_PER_ERA; i++) e2t.soundWhistle(); oEra2t = play(e2t, T.p, FORT);
}
// The neighbours who were there: what the busiest crew holds when the late joiner arrives.
const crewHold = (w: World) => { const by: Record<string, number> = {}; for (const l of w.state.lines) if (l.holder) by[l.holder] = (by[l.holder] ?? 0) + 1; return Object.values(by).sort((a, b) => b - a)[0] ?? 0; };

console.log(`\nA late joiner, ${P.id} for a fortnight from the day they arrive, seed ${SEED}:`);
console.log(`  ${"arrives".padEnd(16)} ${pad("purse", 6)} ${pad("Co.", 4)} ${pad("crew", 4)} ${pad("fileable", 8)} ${pad("50/100+", 7)} ${pad("firsts gone", 11)} ${pad("schemes", 7)} ${pad("worth", 8)} ${pad("cr/ch", 6)} ${pad("held", 4)} ${pad("won/filed", 9)} ${pad("trade only", 10)} ${pad("cr/ch", 6)}`);
const lr = (id: string, purse: number, s: Scene, o: Out, t: Out) => console.log(`  ${id.padEnd(16)} ${pad(purse, 6)} ${pad(s.company, 4)} ${pad(s.crew, 4)} ${pad(s.fileable, 8)} ${pad(s.fair, 7)} ${pad(s.firstsTaken, 11)} ${pad(s.schemes, 7)} ${pad(Math.round(o.worth), 8)} ${pad((o.worth / Math.max(1, o.charge)).toFixed(1), 6)} ${pad(o.held, 4)} ${pad(`${o.wins}/${o.filed}`, 9)} ${pad(Math.round(t.worth), 10)} ${pad((t.worth / Math.max(1, t.charge)).toFixed(1), 6)}`);
lr("week 1", 600, sEarly, oEarly, earlyT);
lr("week 5", purse5, sWk5, oWk5, oWk5t);
if (sEra2 && oEra2 && oEra2t) lr("Era 2, week 1", purse2, sEra2, oEra2, oEra2t);
console.log(`  (Co. = lines the Company holds, crew = lines the resident's own crew-mates hold, fileable = lines a claim can be filed on, 50/100+ = of those, where the trials give the stock machine an even chance or better)`);

console.log("");
line(oWk5.worth < 0.8 * oEarly.worth, "late.week5",
  `a resident who arrives in week 5 and plays ${P.id} for a fortnight takes ${cr(oWk5.worth)} against ${cr(oEarly.worth)} for the same fortnight from week 1 (${Math.round((100 * oWk5.worth) / Math.max(1, oEarly.worth))} in 100); trade alone ${cr(oWk5t.worth)} against ${cr(earlyT.worth)}. `
  + `They find ${sWk5.company} lines with the Company and ${sWk5.fileable} they can file on (${sWk5.fair} at even chances), against ${sEarly.company} and ${sEarly.fileable} (${sEarly.fair}) in week 1; the busiest crew holds ${crewHold(wk5)}; ${sWk5.firstsTaken} of the era's firsts are entered. They win ${oWk5.wins} of ${oWk5.filed} claims and hold ${oWk5.held} lines at the end, against ${oEarly.wins} of ${oEarly.filed} and ${oEarly.held}.`);
if (sEra2 && oEra2 && oEra2t) line(oEra2.worth < 0.8 * oEarly.worth, "late.era2",
  `a resident who arrives at the start of Era 2 (the town played Era 1 without them) takes ${cr(oEra2.worth)} in their first fortnight with ${P.id}, against ${cr(oEarly.worth)} for a first fortnight in Era 1 (${Math.round((100 * oEra2.worth) / Math.max(1, oEarly.worth))} in 100); trade alone ${cr(oEra2t.worth)} against ${cr(earlyT.worth)}, ${(oEra2t.worth / Math.max(1, oEra2t.charge)).toFixed(1)} cr a charge against ${(earlyT.worth / Math.max(1, earlyT.charge)).toFixed(1)}: what the town built in Era 1 stands and pays every hauler. `
  + `Purse ${cr(purse2)}. They find ${sEra2.company} lines with the Company, ${sEra2.fileable} fileable (${sEra2.fair} at even chances), ${sEra2.schemes} schemes topped out on the wall. They win ${oEra2.wins} of ${oEra2.filed} claims and hold ${oEra2.held} at the end.`);
line(false, "best.fortnight", `the best first fortnight on seed ${SEED} is "${bestF[0]}": ${cr(bestF[1].worth)} for ${bestF[1].charge} charge, ${(bestF[1].worth / Math.max(1, bestF[1].charge)).toFixed(1)} cr a charge, ${bestF[1].held} lines held, ${bestF[1].firsts} Register entries.`);
if (!QUICK) {
  const bestE = Object.entries(eraRuns).sort((a, b) => b[1].worth - a[1].worth)[0]!;
  line(false, "best.era", `the best era on seed ${SEED} by credits is "${bestE[0]}": ${cr(bestE[1].worth)} for ${bestE[1].charge} charge, ${bestE[1].brass} brass, ${bestE[1].tape} tape, ${bestE[1].firsts} Register entries. All of the credits are cleared at the Audit.`);
}
void TM; void haulDocks;
if (logged.length) console.log(`\n${logged.length} errors logged by the game, the first: ${logged[0]}`);
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
