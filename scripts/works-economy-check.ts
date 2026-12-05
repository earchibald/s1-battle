/**
 * The economy under the day sheet (docs/works-book/src/visit.md): a machine does one job a shift and a hold is two
 * crates. Every place in play, the town's understudies filling their boxes by temperament, and a scripted person who
 * posts one job a whistle by a policy. Credits are counted by what paid them (postings only: grants and other places are
 * left out), over three weeks, seed 1961, at 24 and 6 people.
 *
 * The four targets the visit part sets for trade, each a band this check holds:
 *   1. A resident on Company tickets alone earns 650 to 1,250 cr a week.
 *   2. A posting that carries a crew's own crates nets about one and a half Company tickets (1.2 to 1.9).
 *   3. A hold of feed returns about twice a ticket in added output (1.5 to 3).
 *   4. One fed line takes a quarter to a half of a crew of four's week.
 * And the rule under them: nobody is credited more than one posting a shift.
 *
 *   npx tsx scripts/works-economy-check.ts [--seed N] [--weeks N]
 */
import { World, newWorld } from "../works/core/world";
import { HOLD, SHIFTS_PER_WEEK, type Ctx } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import * as TR from "../works/places/trade/rules";
import { trade } from "../works/places/trade/index";

const args = process.argv.slice(2);
const SEED = Number(args[args.indexOf("--seed") + 1]) || 1961;
const WEEKS = Number(args[args.indexOf("--weeks") + 1]) || 3;
const SHIFTS = WEEKS * SHIFTS_PER_WEEK;
const failures: string[] = [];
const fail = (s: string) => failures.push(s);
console.warn = () => {};

function mk(people: number): World { const w = new World(newWorld(SEED, "you", people)); w.use(SYSTEMS); return w; }
/** Your crew holds the first line of your home district from the first whistle (the yard's work, staged). */
function holdLine(w: World, n = 1): void {
  const st = w.state, me = st.player.crewId, home = TR.homeDistrict(st, me);
  for (const l of st.lines.filter((x) => x.district === home).slice(0, n)) { l.holder = me; l.heldSince = st.clock.shift; }
}

type Pick = (ctx: Ctx, at: number) => TR.Offer | undefined;
interface Row { who: string; people: number; postings: number; credits: number; byKind: Record<string, { n: number; cr: number }>; perWeek: number }

/**
 * Play `SHIFTS` whistles. `visits` is which whistles of the day the person looks in (0, 1, 2); at a visit they fill every
 * open box by `pick`. Credits paid by postings are counted from the settled record.
 */
function play(who: string, people: number, pick: Pick, opts: { visits?: number[]; setup?: (w: World) => void } = {}): Row {
  const w = mk(people), ctx = w.ctx, st = w.state;
  opts.setup?.(w);
  const visits = opts.visits ?? [0, 1, 2];
  const row: Row = { who, people, postings: 0, credits: 0, byKind: {}, perWeek: 0 };
  for (let i = 0; i < SHIFTS; i++) {
    if (visits.includes(st.clock.shift % 3)) {
      for (const at of ctx.boxes()) {
        if (ctx.posting("you", at)) continue;
        const o = pick(ctx, at);
        if (o) TR.postOffer(ctx, "you", at, o);
      }
    }
    const c0 = st.player.credits;
    w.soundWhistle();
    const done = TR.slice(ctx).done;
    const ids = done.map((d) => d.who);
    if (new Set(ids).size !== ids.length) fail(`${who}: someone was credited twice at shift ${st.clock.shift}`);
    const mine = done.find((d) => d.who === "you");
    if (!mine) continue;
    row.postings++;
    const k = mine.kind === "crew" && /feeding/.test(mine.note ?? "") ? "feed" : mine.kind === "company" && /carriage/.test(mine.label) ? "gate carriage" : mine.kind;
    const b = (row.byKind[k] ??= { n: 0, cr: 0 });
    b.n++; b.cr += mine.net;
    row.credits += mine.net;
    void c0;
  }
  row.perWeek = Math.round(row.credits / WEEKS);
  return row;
}

/**
 * The Company's tickets alone, read as a resident reads the sheet: early on the call, the best ticket; later, the best
 * ticket nobody earlier is likely to want, a dock's, since the short ones will be gone.
 */
const company: Pick = (ctx, at) => {
  const all = TR.companyOffers(ctx), c = TR.callPlace(ctx, "you", at);
  if (c.place <= Math.max(2, Math.ceil(c.of / 6))) return all[0];
  return all.find((o) => String(o.posting.ref).startsWith("dock:")) ?? all[0];
};
const crewFirst: Pick = (ctx) => TR.crewOffers(ctx, "you")[0] ?? TR.companyOffers(ctx)[0];
const offers3: Pick = (ctx) => { const t = TR.threeOffers(ctx); return [t.crew, t.company].filter(Boolean).sort((a, b) => b!.pay - a!.pay)[0]; };
function randomPick(): Pick {
  let k = 0;
  return (ctx) => { const all = TR.wholeBoard(ctx).filter((o) => o.posting.by === "trade"); k = (k * 1103515245 + 12345) & 0x7fffffff; return all[k % Math.max(1, all.length)]; };
}

/**
 * A hold of feed, against the same line without it: the trade system alone, nobody else acting, the line held by your
 * crew with its bins empty. What it made more over the following whistles, at the gate's price.
 */
function feedReturn(people: number): { crates: number; cr: number } {
  const run = (feed: boolean) => {
    const w = new World(newWorld(SEED, "you", people)); w.use([trade]);
    const ctx = w.ctx, st = w.state;
    ctx.present = () => false;
    holdLine(w);
    const l = st.lines.find((x) => x.holder === st.player.crewId)!;
    const s = TR.slice(ctx);
    for (const g of TR.RECIPE[l.good]) s.lines[l.id]!.bin[g] = 0;
    if (feed) TR.RECIPE[l.good].forEach((g, i) => {
      ctx.addGoods(g, HOLD);
      ctx.post("you", ctx.now() + 1 + i, { kind: "crew", by: "trade", label: "feed", ref: l.id, data: { from: "store", good: g, to: `bin:${l.id}` } });
    });
    let made = 0;
    // The dock is cleared at each whistle, as a crew keeping the line would, so a full dock never stops it.
    for (let i = 0; i < 12; i++) { w.soundWhistle(); made += s.lines[l.id]!.lastMade; s.gate[l.good] += s.lines[l.id]!.dock; s.lines[l.id]!.dock = 0; }
    return { made, pay: TR.gatePay(st, s, l.good) };
  };
  const a = run(true), b = run(false);
  return { crates: a.made - b.made, cr: (a.made - b.made) * a.pay };
}

/**
 * A crew of four holding one line, with everyone keeping it: each member's postings that week, and how many went to
 * the line (feeding it and carrying off its dock). The person keeps it whenever it asks; the understudies as they do.
 */
function lineShare(): { crewPosts: number; of: number; share: number } {
  const w = mk(24), ctx = w.ctx, st = w.state;
  holdLine(w);
  const me = st.player.crewId, l = st.lines.find((x) => x.holder === me)!;
  let crewPosts = 0, heldAll = true;
  for (let i = 0; i < SHIFTS_PER_WEEK * 2; i++) {
    for (const at of ctx.boxes()) if (!ctx.posting("you", at)) { const o = TR.crewOffers(ctx, "you")[0]; ctx.post("you", at, (o ?? TR.companyOffers(ctx)[0]!).posting); }
    w.soundWhistle();
    if (i < SHIFTS_PER_WEEK) continue;
    if (l.holder !== me) heldAll = false;
    for (const d of TR.slice(ctx).done) if (d.kind === "crew" && TR.crewOf(ctx, d.who) === me && d.label.includes(l.id)) crewPosts++;
  }
  // The line needs: its output carried off, and a hold of each input every four fed shifts.
  const need = Math.round(SHIFTS_PER_WEEK * TR.OUT_FED / HOLD + SHIFTS_PER_WEEK * TR.RECIPE[l.good].length * TR.FEED / TR.EAT_EVERY / HOLD);
  const of = 4 * SHIFTS_PER_WEEK;
  return { crewPosts: heldAll ? crewPosts : -crewPosts, of, share: need / of };
}

const t0 = Date.now();
const rows: Row[] = [];
for (const people of [24, 6]) {
  rows.push(play("Company tickets alone", people, company));
  rows.push(play("own crates first", people, crewFirst, { setup: (w) => holdLine(w) }));
  rows.push(play("three offers, best paid", people, offers3, { setup: (w) => holdLine(w) }));
  rows.push(play("one visit a day, 22.00", people, offers3, { visits: [2], setup: (w) => holdLine(w) }));
  rows.push(play("errands at random", people, randomPick(), { setup: (w) => holdLine(w) }));
}
console.log(`The economy under the day sheet, ${WEEKS} weeks, seed ${SEED}: credits from the person's postings alone.\n`);
console.log(`${"policy".padEnd(26)} people postings  cr a week  cr a posting  by kind`);
for (const r of rows) {
  const kinds = Object.entries(r.byKind).map(([k, v]) => `${k} ${v.n} at ${(v.cr / v.n).toFixed(0)}`).join("; ");
  console.log(`${r.who.padEnd(26)} ${String(r.people).padStart(6)} ${String(r.postings).padStart(8)} ${String(r.perWeek).padStart(10)} ${(r.credits / Math.max(1, r.postings)).toFixed(1).padStart(13)}  ${kinds}`);
}

console.log("\nThe four targets:");
for (const people of [24, 6]) {
  const co = rows.find((r) => r.people === people && r.who === "Company tickets alone")!;
  if (co.perWeek < 650 || co.perWeek > 1250) fail(`${people} people: Company tickets alone pay ${co.perWeek} cr a week (wants 650 to 1,250)`);
  const ticket = co.credits / Math.max(1, co.postings);
  const own = rows.find((r) => r.people === people && r.who === "own crates first")!.byKind.crew;
  const ownPer = own ? own.cr / own.n : 0, ratio = ownPer / ticket;
  if (ratio < 1.2 || ratio > 1.9) fail(`${people} people: a posting of the crew's own crates nets ${ratio.toFixed(2)} Company tickets (wants about 1.5)`);
  const f = feedReturn(people), fr = f.cr / ticket;
  if (fr < 1.5 || fr > 3) fail(`${people} people: a hold of feed returns ${fr.toFixed(2)} tickets (wants about 2)`);
  console.log(`  ${people} people: Company tickets alone ${co.perWeek} cr a week, ${ticket.toFixed(1)} cr a posting. The crew's own crates ${ownPer.toFixed(1)} cr a posting, ${ratio.toFixed(2)} tickets. A hold of feed adds ${f.crates} crates, ${f.cr} cr at the gate, ${fr.toFixed(2)} tickets.`);
}
const ls = lineShare();
if (ls.share < 0.25 || ls.share > 0.5) fail(`one fed line takes ${(100 * ls.share).toFixed(0)} in 100 of a crew of four's postings (wants 25 to 50)`);
console.log(`  One fed line asks ${Math.round(ls.share * ls.of)} postings a week of a crew of four's ${ls.of}: ${(100 * ls.share).toFixed(0)} in 100. ${ls.crewPosts >= 0 ? `Kept by the crew in the second week: ${ls.crewPosts} postings on it.` : `The yard lost the line in the second week; ${-ls.crewPosts} crew postings on it before.`}`);
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (failures.length) { console.log(`FAILED: ${failures.length}`); for (const f of failures.slice(0, 20)) console.log("  " + f); process.exit(1); }
console.log("ok");
