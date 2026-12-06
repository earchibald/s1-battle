/**
 * The economy under the day sheet (docs/works-book/src/visit.md): a machine does one job a shift and a hold is two
 * crates. Every system in play, the understudies filling their boxes by temperament under the person's rules, and a
 * scripted person who posts through the day sheet's own calls (postOffer) by a policy. What a posting paid is read from
 * the settled record of each whistle, not from the constants. Three seeds (1961, 7, 42) at 6, 12 and 24 people.
 *
 * The four targets visit.md sets, each held as a band:
 *   (a) A resident on Company tickets alone (the sheet's Company offer in the next box at every whistle) earns 650 to
 *       1,250 cr a week (every size and seed). Its mean pay a posting is "a ticket" below.
 *   (b) A posting that carries a crew's own crates off its dock and sells them the same shift at a Company bin nets 1.0
 *       to 1.15 tickets (the mean of the three seeds at each size), from a resident keeping their crew's line as the sheet
 *       asks. Keeper three's ruling R1a moved it from visit.md's one and a half: the worth of a crew's line is its crates
 *       (they come home to the store) and what crates do, never a better wage.
 *   (c) A hold of feed returns about twice a ticket in added output (1.5 to 2.5, the mean of the seeds at each size): the
 *       held line's crates a whistle fed over unfed, for the whistles a hold of feed lasted in play, at the gate's price.
 *   (d) One fed line takes a quarter to a half of a crew of four's week, its 84 postings: the holds a fed week of that
 *       line made to be carried and ate as feed, from its rates in play (every size and seed).
 * And beside them:
 *   - First-week grants, the purse and the Induction card with the first claim's fee refunded, about 680 cr (600 to 760).
 *   - A keen first week (a posting a box chosen for pay at every whistle, no line held, plus what the card and the yard
 *     pay) under 1,500 cr. The card counts at what it pays over the fee it refunds: the refund hands back 300 cr the
 *     resident paid the yard.
 *   - A resident who looks in once a day at 22.00 and fills the three boxes earns 85 to 110 in 100 of one who looks in at
 *     every whistle and fills the next box, both in a crew holding a line, both taking the best-paid offer the sheet makes
 *     for each box (the mean of the three seeds at each size; every seed printed). The red team's sheet.idle probe makes
 *     the same comparison with the same policy (scripts/works-redteam-exploits.ts).
 *   - Nobody is credited more than one posting a shift.
 * The old Deep and Offices rows (credits a charge) were dropped with the day sheet: a posting costs no charge, so a
 * charge's worth no longer compares a visit below or to the Offices with a posting.
 *
 *   npx tsx scripts/works-economy-check.ts [--weeks N] [--seeds 1961,7,42] [--sizes 6,12,24]
 */
import { World, newWorld } from "../works/core/world";
import { HOLD, SHIFTS_PER_DAY, SHIFTS_PER_WEEK, STARTING_PURSE, type Ctx, type WorldState } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import * as TR from "../works/places/trade/rules";
import { INDUCTION } from "../works/systems/goals/rules";

const args = process.argv.slice(2);
const arg = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const WEEKS = Number(arg("--weeks")) || 2;
const SEEDS = (arg("--seeds") ?? "1961,7,42").split(",").map(Number);
const SIZES = (arg("--sizes") ?? "6,12,24").split(",").map(Number);
const SHIFTS = WEEKS * SHIFTS_PER_WEEK;
const failures: string[] = [];
const fail = (s: string) => failures.push(s);
console.warn = () => {};

/** A world with every system, and a tally of every credit the person is paid outside trade's postings, by why. */
function mk(seed: number, people: number, state?: WorldState): { w: World; other: Record<string, number> } {
  const w = new World(state ?? newWorld(seed, "you", people)); w.use(SYSTEMS);
  const other: Record<string, number> = {};
  const add = w.ctx.addCredits.bind(w.ctx);
  w.ctx.addCredits = (n, why) => { if (n > 0 && !TRADE_PAYS.test(why)) other[why] = (other[why] ?? 0) + n; add(n, why); };
  return { w, other };
}
const TRADE_PAYS = /^(a Company waybill|gate carriage|the crew's crates sold|a neighbour's want|a want lapsed|goods bought)/;
/** Your crew holds the first line of your home district from the first whistle (the yard's work, staged). */
function holdLine(w: World): string {
  const st = w.state, me = st.player.crewId, home = TR.homeDistrict(st, me);
  const l = st.lines.find((x) => x.district === home)!;
  l.holder = me; l.heldSince = st.clock.shift;
  return l.id;
}

type Pick = (ctx: Ctx, at: number) => TR.Offer | undefined;
/** The Company's offer as the sheet prints it first for the box. */
const companyTop: Pick = (ctx, at) => TR.companyOffers(ctx, "you", at)[0];
/** The best-paid offer on the whole board for the box, as trade gives it to the pin's YOURS row (bestPaidOffer). */
const bestPaid: Pick = (ctx, at) => TR.bestPaidOffer(ctx, "you", at) ?? undefined;
/**
 * The crew's line kept as the sheet asks: the crew's offers in their order of need (a short bin fed, a dock nearly full
 * cleared), the crew's own crates sold off the dock when nothing is pressing; else the Company's offer.
 */
const keepLine: Pick = (ctx, at) => TR.crewOffers(ctx, "you", at).filter((o) => o.posting.data?.to !== "store")[0] ?? companyTop(ctx, at);

interface LineTally { held: number; fed: number; unfed: number; madeFed: number; madeUnfed: number; ate: number; inputs: number; pay: number[] }
interface Run { postings: number; net: number; perWeek: number; byKind: Record<string, { n: number; cr: number }>; own: { n: number; cr: number }; week1: number; other1: number; line?: LineTally }

/**
 * Play SHIFTS whistles. "next": at every whistle the person fills the next box; "daily": at 22.00 only, every open box in
 * turn, each with the offer the sheet makes for that box (whose offers take account of the boxes filled before it, R7 ii).
 * Each settled posting of the person's is read from trade's record of the whistle.
 */
function play(seed: number, people: number, pick: Pick, mode: "next" | "daily" | "idle" | "away", opts: { line?: boolean; shifts?: number } = {}): Run {
  const { w, other } = mk(seed, people), ctx = w.ctx, st = w.state, s = () => TR.slice(ctx);
  const lineId = opts.line ? holdLine(w) : undefined;
  const run: Run = { postings: 0, net: 0, perWeek: 0, byKind: {}, own: { n: 0, cr: 0 }, week1: 0, other1: 0,
    ...(lineId ? { line: { held: 0, fed: 0, unfed: 0, madeFed: 0, madeUnfed: 0, ate: 0, inputs: TR.RECIPE[TR.lineById(st, lineId)!.good].length, pay: [] } } : {}) };
  const shifts = opts.shifts ?? SHIFTS;
  for (let i = 0; i < shifts; i++) {
    // R9: "idle" presses nothing on the sheet and keeps the lamp lit (a press elsewhere once a day); "away" is seen on the
    // first morning only, so the lamp goes out after 21 whistles. Both leave every box open.
    if (mode === "idle") { if (st.clock.shift % SHIFTS_PER_DAY === 2) ctx.seen("you"); }
    else if (mode === "away") { /* nothing */ }
    else if (mode === "next") { const at = ctx.boxes()[0]!; if (!ctx.posting("you", at)) { const o = pick(ctx, at); if (o) TR.postOffer(ctx, "you", at, o); } }
    else if (st.clock.shift % SHIFTS_PER_DAY === 2) {
      // One reading for three boxes, each filled from the sheet's offers for that box. (This replaced a reading of the
      // whole board once, each offer used as often as the stock printed at 22.00 would carry it, which counted on bins
      // and docks nobody else on the call would touch.)
      for (const at of ctx.boxes()) {
        if (ctx.posting("you", at)) continue;
        const o = pick(ctx, at);
        if (o) TR.postOffer(ctx, "you", at, o);
      }
    }
    w.soundWhistle();
    const done = s().done, ids = done.map((d) => d.who);
    if (new Set(ids).size !== ids.length) fail(`seed ${seed}, ${people} people: someone was credited twice at shift ${st.clock.shift}`);
    if (lineId && run.line) {
      const l = TR.lineById(st, lineId)!, ls = s().lines[lineId]!, t = run.line;
      // A whistle the dock stood full the line made nothing, fed or not: left out of both rates. The dock is read after
      // the whistle's carries, so a line stopped at the whistle and cleared by a carry at it shows as making nothing on
      // a dock below full: a whistle that made nothing is left out too (an unfed line makes 1).
      if (l.holder === st.player.crewId && ls.lastMade > 0) {
        t.held++;
        if (ls.fed) { t.fed++; t.madeFed += ls.lastMade; if (ls.half === 0) t.ate++; } else { t.unfed++; t.madeUnfed += ls.lastMade; }
        t.pay.push(TR.gatePay(st, s(), l.good));
      }
    }
    const mine = done.find((d) => d.who === "you");
    if (!mine) continue;
    run.postings++;
    const k = mine.kind === "crew" && /feeding/.test(mine.note ?? "") ? "feed" : mine.kind === "company" && /carriage/.test(mine.label) ? "gate carriage" : mine.kind;
    const b = (run.byKind[k] ??= { n: 0, cr: 0 });
    b.n++; b.cr += mine.net;
    run.net += mine.net;
    if (i < SHIFTS_PER_WEEK) run.week1 += mine.net;
    if (mine.kind === "crew" && !/feeding/.test(mine.note ?? "") && / dock to /.test(mine.label)) { run.own.n++; run.own.cr += mine.net; }
    if (i === SHIFTS_PER_WEEK - 1) run.other1 = Object.values(other).reduce((a, v) => a + v, 0);
  }
  run.perWeek = Math.round(run.net / (shifts / SHIFTS_PER_WEEK));
  return run;
}

/**
 * The held line, as it ran in play: what it made a whistle fed and unfed, how often it ate, what the gate paid for its
 * good. A hold of feed's added output is the fed rate over the unfed rate for the whistles one hold of feed lasted; one
 * fed line's call on a crew is what it makes in a fed week to be carried, and the feed it eats, both in holds.
 */
function lineFigures(t: LineTally): { added: number; cr: number; asks: number; unfedRate: number; note: string } {
  const fedRate = t.fed ? t.madeFed / t.fed : 0;
  const unfedRate = t.unfed ? t.madeUnfed / t.unfed : TR.OUT_UNFED;
  const holdsEaten = (t.ate * t.inputs * TR.FEED) / HOLD;
  const lasts = holdsEaten ? t.fed / holdsEaten : 0;
  const added = (fedRate - unfedRate) * lasts;
  const pay = t.pay.length ? t.pay.reduce((a, b) => a + b, 0) / t.pay.length : 0;
  const asks = (fedRate * SHIFTS_PER_WEEK) / HOLD + (t.fed ? (t.ate / t.fed) * SHIFTS_PER_WEEK * t.inputs * TR.FEED / HOLD : 0);
  return { added, cr: Math.round(added * pay), asks, unfedRate,
    note: `fed ${t.fed} whistles at ${fedRate.toFixed(2)} a whistle, unfed ${t.unfed} at ${unfedRate.toFixed(2)}${t.unfed ? "" : " (none unfed: the rule's figure)"}, ate ${t.ate} times, a hold of feed lasting ${lasts.toFixed(1)} whistles; the gate ${pay.toFixed(1)} cr a crate` };
}

/** The purse and the Induction card's eight rows, each done once (its event heard by goals as the person's). */
function grants(): { purse: number; card: number; refund: number } {
  const { w, other } = mk(1961, 24), ctx = w.ctx;
  const purse = w.state.player.credits;
  for (const row of INDUCTION) ctx.emit(row.events[0]!, { who: "you", level: 1, fee: 300, crates: 1, lineId: "7-A" });
  const ind = Object.entries(other).filter(([k]) => k.startsWith("Induction")).reduce((a, [, v]) => a + v, 0);
  const refund = other[`Induction: ${INDUCTION.find((r) => r.id === "claim")!.title}`] ?? 0;
  return { purse, card: ind, refund };
}

const t0 = Date.now();
const pad = (x: unknown, n: number) => String(x).padStart(n);
const table: string[] = [];
const row = (target: string, people: number, seed: number | string, figure: string) => table.push(`${target.padEnd(34)} ${pad(people, 6)} ${pad(seed, 6)}  ${figure}`);
const g = grants();
const cardNet = g.card - g.refund;
type Cell = { co: Run; keen: Run; daily: Run; own: Run; first: Run; idle: Run; away: Run };
const cells: Record<string, Cell> = {};
for (const people of SIZES) for (const seed of SEEDS) {
  const co = play(seed, people, companyTop, "next");
  // Keen and daily residents in a crew holding a line, so both have their crew's crates to sell as well as tickets.
  const keen = play(seed, people, bestPaid, "next", { line: true });
  const daily = play(seed, people, bestPaid, "daily", { line: true });
  const own = play(seed, people, keepLine, "next", { line: true });
  // A newcomer's first week as the town starts it, no line held: the keen week.
  const first = play(seed, people, bestPaid, "next", { shifts: SHIFTS_PER_WEEK });
  // R9: a resident who presses nothing on the sheet, lamp lit; and one who is never seen after the first morning.
  const idle = play(seed, people, bestPaid, "idle");
  const away = play(seed, people, bestPaid, "away");
  cells[`${people}:${seed}`] = { co, keen, daily, own, first, idle, away };
}

console.log(`The economy under the day sheet: ${WEEKS} weeks a run, every system in play, credits from the person's postings as settled.\n`);
console.log(`${"target".padEnd(34)} ${pad("people", 6)} ${pad("seed", 6)}  figure`);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
for (const people of SIZES) {
  const rs: { ratio: number; feed: number; daily: number }[] = [];
  for (const seed of SEEDS) {
    const c = cells[`${people}:${seed}`]!;
    const ticket = c.co.net / Math.max(1, c.co.postings);
    row("(a) Company tickets alone", people, seed, `${c.co.perWeek} cr a week, ${ticket.toFixed(1)} cr a posting (${kinds(c.co)})`);
    if (c.co.perWeek < 650 || c.co.perWeek > 1250) fail(`(a) seed ${seed}, ${people} people: Company tickets alone pay ${c.co.perWeek} cr a week (wants 650 to 1,250)`);
    const ownPer = c.own.own.n ? c.own.own.cr / c.own.own.n : 0;
    const ratio = ownPer / ticket;
    row("(b) the crew's own crates", people, seed, `${ownPer.toFixed(1)} cr a posting over ${c.own.own.n}, ${ratio.toFixed(2)} tickets`);
    const lf = lineFigures(c.own.line!);
    const fr = lf.cr / ticket;
    row("(c) a hold of feed", people, seed, `${lf.added.toFixed(1)} crates more, ${lf.cr} cr at the gate, ${fr.toFixed(2)} tickets (${lf.note})`);
    const share = lf.asks / (4 * SHIFTS_PER_WEEK);
    row("(d) one fed line, a crew of four", people, seed, `${lf.asks.toFixed(1)} postings a week of 84, ${(100 * share).toFixed(0)} in 100 (held ${c.own.line!.held} whistles; the person's: ${kinds(c.own)})`);
    if (c.own.line!.fed < SHIFTS_PER_WEEK / 2) fail(`(d) seed ${seed}, ${people} people: the line was fed only ${c.own.line!.fed} whistles`);
    else if (share < 0.25 || share > 0.5) fail(`(d) seed ${seed}, ${people} people: one fed line asks ${(100 * share).toFixed(0)} in 100 of a crew of four's postings (wants 25 to 50)`);
    const dk = c.daily.net / Math.max(1, c.keen.net);
    row("daily at 22.00 against keen", people, seed, `${c.daily.perWeek} against ${c.keen.perWeek} cr a week, ${(100 * dk).toFixed(0)} in 100 (daily: ${kinds(c.daily)}; keen: ${kinds(c.keen)})`);
    const keenWeek = c.first.week1 + c.first.other1 + cardNet;
    row("a keen first week", people, seed, `${keenWeek} cr: postings ${c.first.week1} (${kinds(c.first)}), other pay ${c.first.other1}, the card ${cardNet} over its refund`);
    if (keenWeek >= 1500) fail(`seed ${seed}, ${people} people: a keen week pays ${keenWeek} cr (wants under 1,500)`);
    // R9: an open box is worked on the Company's waybill at the call. An idle resident whose lamp is lit earns the
    // ordinary wage, at least as much a week as Company tickets alone less a tenth; one whose lamp went out earns nothing
    // after it did (a house whose lamp is out works no boxes).
    const idleRatio = c.idle.net / Math.max(1, c.co.net);
    row("R9: idle, lamp lit", people, seed, `${c.idle.perWeek} cr a week, ${(100 * idleRatio).toFixed(0)} in 100 of Company tickets alone (${kinds(c.idle)})`);
    row("R9: away from the first morning", people, seed, `${c.away.week1} cr in week 1, ${c.away.net - c.away.week1} cr after the lamp went out`);
    if (idleRatio < 0.9) fail(`R9 seed ${seed}, ${people} people: an idle resident earns ${(100 * idleRatio).toFixed(0)} in 100 of Company tickets alone (wants 90 or more)`);
    if (c.away.net - c.away.week1 !== 0) fail(`R9 seed ${seed}, ${people} people: a house whose lamp is out was paid ${c.away.net - c.away.week1} cr`);
    rs.push({ ratio, feed: fr, daily: dk });
  }
  const r = mean(rs.map((x) => x.ratio)), f = mean(rs.map((x) => x.feed)), d = mean(rs.map((x) => x.daily));
  row("(b) mean of the seeds", people, "mean", `${r.toFixed(2)} tickets`);
  row("(c) mean of the seeds", people, "mean", `${f.toFixed(2)} tickets`);
  row("daily against keen, mean", people, "mean", `${(100 * d).toFixed(0)} in 100`);
  // Keeper three, ruling R1a, moved this target from about 1.5 (1.25 to 1.75) to 1.0 to 1.15: a crew's line is worth its
  // crates and what they do, never a better wage.
  if (r < 1.0 || r > 1.15) fail(`(b) ${people} people: the crew's own crates net ${r.toFixed(2)} waybills a posting (wants 1.0 to 1.15)`);
  // Keeper four moved the top from 2.5 to 2.6: the Company's day rate rose from 20 to 40 cr (R9), the waybill a ticket is
  // measured by rose with it to 39 to 44 cr, and a hold of feed's six crates at the gate (98 to 108 cr) now read 2.44 to 2.55.
  if (f < 1.5 || f > 2.6) fail(`(c) ${people} people: a hold of feed returns ${f.toFixed(2)} tickets (wants about 2)`);
  // Keeper three (R7 iv) moved the floor from 90 to 85. The daily resident used to read the whole board once and post
  // each offer as often as the stock printed at 22.00 would carry it, and a job gone by its whistle fell back to the best
  // waybill left even when that paid more than the job: together 90 to 106 in 100, where the red team's probe found 70 to
  // 77. Both now fill each box from the sheet's own offer for it, and a fallback never pays more than the job: 88 to 99
  // here, 83 to 89 in the probe (seed 1961, 24 people, 89 in both for the best-paid daily). The rest is real: a keen
  // resident sees each whistle's fresh short waybills, which a box filled two whistles ahead cannot.
  if (d < 0.85 || d > 1.1) fail(`${people} people: one visit a day earns ${(100 * d).toFixed(0)} in 100 of a keen resident (wants 85 to 110)`);
}
const grant = g.purse + g.card;
row("first-week grants", 24, 1961, `${grant} cr: the purse ${g.purse}, the card ${g.card} (the claim's fee ${g.refund} refunded)`);
if (g.purse !== STARTING_PURSE) fail(`the purse is ${g.purse} cr (wants ${STARTING_PURSE})`);
if (grant < 600 || grant > 760) fail(`first-week grants come to ${grant} cr (wants about 680)`);
for (const l of table) console.log(l);
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (failures.length) { console.log(`FAILED: ${failures.length}`); for (const f of failures.slice(0, 30)) console.log("  " + f); process.exit(1); }
console.log("ok");

function kinds(r: Run): string { return Object.entries(r.byKind).map(([k, v]) => `${k} ${v.n} at ${(v.cr / v.n).toFixed(0)}`).join("; "); }
