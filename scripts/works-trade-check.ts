/**
 * Headless check of trade on the working floors. Plays an era with only the trade system, holding lines out by script
 * (standing in for the yard: crews take lines in week 3, the Company retakes some in week 7), with a scripted hauler.
 *
 * Asserts: crates are conserved through every whistle and every run; every posted rate stays in 21..45; a hauler who
 * plans by the schedule earns clearly more a charge than one who sells at the nearest gate; wants come and go; the
 * standing order goes; favours are entered and paid. Prints credits a charge.
 *
 *   npx tsx scripts/works-trade-check.ts [--seed N]
 */
import { World, newWorld } from "../works/core/world";
import { GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type WorldState } from "../works/core/types";
import { EV } from "../works/core/keys";
import { trade } from "../works/places/trade/index";
import * as R from "../works/places/trade/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const verbose = args.includes("--verbose");
const breakdown: Record<string, { n: number; cr: number; ch: number }> = {};
const failures: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) failures.push(what); };
const origError = console.error;
console.error = (...a: unknown[]) => { failures.push(`console.error: ${a.map(String).join(" ")}`); origError(...a); };

function holdOut(st: WorldState): void {
  const plan: Record<string, string | null> = {
    "7-A": "crew0", "7-B": "crew0", "12-A": "crew1", "12-B": "crew1", "17-A": "crew2", "17-B": "crew2",
    "23-A": "crew3", "23-B": "crew3", "12-C": "crew4", "17-C": "crew4",
  };
  for (const l of st.lines) if (plan[l.id] !== undefined) { l.holder = plan[l.id]!; l.heldSince = st.clock.shift; }
}
function retake(st: WorldState): void {
  for (const l of st.lines) if (["12-C", "17-C", "23-B"].includes(l.id)) l.holder = null;
}

type Strategy = "planner" | "gate" | "standing" | "blind" | "company";
const standingLabel: Record<string, string> = {};
interface Result { credits: number; charge: number; runs: number; wantsSeen: number; wantsFilled: number; favours: number; favoursPaid: number; standingSent: number; hoard: number; rateMoves: number; youFilled: number }

function ledgerDelta(a: R.TradeSlice["ledger"], b: R.TradeSlice["ledger"]): number {
  return (b.made - a.made) + (b.raw - a.raw) + (b.in - a.in) - (b.eaten - a.eaten) - (b.shipped - a.shipped) - (b.out - a.out);
}

function play(strategy: Strategy): Result {
  const world = new World(newWorld(seed));
  world.use([trade]);
  const ctx: Ctx = world.ctx;
  const st = ctx.state;
  const s = () => R.slice(ctx);
  const res: Result = { credits: 0, charge: 0, runs: 0, wantsSeen: 0, wantsFilled: 0, favours: 0, favoursPaid: 0, standingSent: 0, hoard: 0, rateMoves: 0, youFilled: 0 };
  const seen = new Set<string>();
  ctx.on(EV.wantFilled, (p: { who: string }) => { res.wantsFilled++; if (p.who === "you") res.youFilled++; });
  ctx.on(EV.rates, () => {
    if (verbose && strategy === "planner") console.log(`  week ${ctx.week()}: premium ${s().premium} (${s().premiumWhy})`);
    for (const d of R.districts(st)) for (const g of GOODS) if (R.rate(s(), d, g, "next") !== R.rate(s(), d, g)) res.rateMoves++;
  });
  const send = (spec: R.RunSpec): boolean => {
    const before = R.crateStocks(ctx), l0 = { ...s().ledger };
    const q = R.sendRun(ctx, spec, "you");
    if (!q.ok) return false;
    check(R.crateStocks(ctx) - before === ledgerDelta(l0, s().ledger), `crates not conserved by run ${q.label} at shift ${st.clock.shift}`);
    res.credits += q.net; res.charge += q.charge; res.runs++;
    if (verbose) {
      const kind = q.feeds ? "feed" : q.wantId ? "want" : spec.to === "gate" ? "gate" : spec.to.startsWith("bin:") ? "company bin" : "store";
      const key = `${strategy} wk${ctx.week()} ${kind}${q.buy ? " (bought)" : ""}`;
      const b = (breakdown[key] ??= { n: 0, cr: 0, ch: 0 });
      b.n++; b.cr += q.net; b.ch += q.charge;
    }
    return true;
  };
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    if (st.clock.shift === 2 * SHIFTS_PER_WEEK) holdOut(st);
    if (st.clock.shift === 6 * SHIFTS_PER_WEEK) retake(st);
    if (st.clock.shift === 3 * SHIFTS_PER_WEEK) st.strays.push({ name: "THE LODGER", kind: "ram", grade: "C", wokenBy: "crew2", level: 0, lineId: "7-B", hoard: {}, bounty: 200 });
    if ((strategy === "standing" || strategy === "blind") && st.clock.shift === 2 * SHIFTS_PER_WEEK) {
      // A sure road (the crew's plate dock to the gate), or the best run on the day it is set, then pressed blind.
      const best = R.bestRuns(ctx, 40).find((o) => o.spec.from === "dock:7-A");
      const spec: R.RunSpec = strategy === "blind" && best ? best.spec : { from: "dock:7-A", good: "plate", crates: R.HOLD, to: "gate" };
      check(R.setSameRun(ctx, spec) !== null, "Same run was set on a road never carried by hand");
      // Carried once by hand, as the book asks, then saved.
      check(send(spec), `the first run by hand on ${R.specLabel(ctx, spec)} was refused`);
      check(R.setSameRun(ctx, spec) === null, `Same run refused a road carried by hand: ${R.specLabel(ctx, spec)}`);
      standingLabel[strategy] = R.specLabel(ctx, spec);
    }
    const before = R.crateStocks(ctx), l0 = { ...s().ledger };
    const charge0 = st.player.charge, sent0 = s().standing?.sent ?? 0;
    world.soundWhistle();
    check(R.crateStocks(ctx) - before === ledgerDelta(l0, s().ledger), `crates not conserved through the whistle at shift ${st.clock.shift}: ${R.crateStocks(ctx) - before} vs ${ledgerDelta(l0, s().ledger)}`);
    // Nothing of the resident's goes at the whistle: Same run waits for a press.
    check((s().standing?.sent ?? 0) === sent0, `Same run went at the whistle unpressed at shift ${st.clock.shift}`);
    check(st.player.charge === Math.min(st.player.chargeMax, charge0 + st.player.chargePerShift), `charge was spent at the whistle at shift ${st.clock.shift}`);
    if ((strategy === "standing" || strategy === "blind") && s().standing) {
      // The visit: one press a whistle, whatever the board says.
      const before2 = R.crateStocks(ctx), l1 = { ...s().ledger };
      const r = R.sameRun(ctx);
      check(R.crateStocks(ctx) - before2 === ledgerDelta(l1, s().ledger), `crates not conserved by a Same run press at shift ${st.clock.shift}`);
      if (r.ok && r.q) { res.credits += r.q.net; res.charge += r.q.charge; res.runs++; }
    }
    for (const d of R.districts(st)) for (const g of GOODS) for (const w of ["now", "next"] as const) {
      const r = R.rate(s(), d, g, w);
      check(r >= R.RATE_MIN && r <= R.RATE_MAX, `rate ${d} ${g} ${w} = ${r} out of 21..45 at shift ${st.clock.shift}`);
    }
    for (const w of s().wants) seen.add(w.id);
    world.docket(); trade.badge?.(ctx);
    R.boardWants(ctx);

    if (strategy === "planner") {
      // Your crew's own crates only, to whatever pays best a charge on this week's schedule and the board.
      for (let k = 0; k < 6; k++) {
        const opts = R.bestRuns(ctx, 40).filter((o) => o.q.charge <= st.player.charge && o.q.buy + o.q.toll <= st.player.credits && o.q.crates >= 15 && (o.spec.from === "store" || (o.spec.from.startsWith("dock:") && R.lineById(st, o.spec.from.slice(5))?.holder === st.player.crewId)));
        if (!opts[0] || !send(opts[0].spec)) break;
      }
    } else if (strategy === "company") {
      // Buys at Company docks and the gate, sells into bins: the book's reference hauler.
      for (let k = 0; k < 6; k++) {
        const opts = R.bestRuns(ctx, 40).filter((o) => o.q.charge <= st.player.charge && o.q.buy > 0 && o.q.buy + o.q.toll <= st.player.credits && !o.q.feeds);
        if (!opts[0] || !send(opts[0].spec)) break;
      }
    } else if (strategy === "gate") {
      for (let k = 0; k < 6; k++) {
        const specs: R.RunSpec[] = GOODS.filter((g) => (st.player.store[g] ?? 0) >= 15).map((g) => ({ from: "store", good: g, crates: R.HOLD, to: "gate" }));
        for (const l of st.lines) if (l.holder === st.player.crewId && (s().lines[l.id]!.dock ?? 0) >= 15) specs.push({ from: `dock:${l.id}`, good: l.good, crates: R.HOLD, to: "gate" });
        const q = specs.map((sp) => ({ sp, q: R.quoteRun(ctx, sp, "you") })).filter((x) => x.q.ok && x.q.charge <= st.player.charge).sort((a, b) => a.q.charge - b.q.charge || b.q.crates - a.q.crates)[0];
        if (!q || !send(q.sp)) break;
      }
    }
    const j = JSON.parse(JSON.stringify(st.places.trade));
    check(JSON.stringify(j) === JSON.stringify(st.places.trade), `trade slice not plain JSON at shift ${st.clock.shift}`);
  }
  res.wantsSeen = seen.size;
  res.favours = s().favours.length;
  res.favoursPaid = s().favours.filter((f) => f.paid).length;
  res.standingSent = s().standing?.sent ?? 0;
  res.hoard = st.strays.reduce((a, x) => a + Object.values(x.hoard).reduce((b, v) => b + (v ?? 0), 0), 0);
  return res;
}

/** The Foreman's second runs ticket, read from flags: a press holds under the rate set, spending nothing, and goes at or above it. */
function conditions(): string {
  const world = new World(newWorld(seed));
  world.use([trade]);
  const ctx = world.ctx, st = ctx.state;
  for (let i = 0; i < 3; i++) world.soundWhistle();
  holdOut(st);
  for (let i = 0; i < 3; i++) world.soundWhistle();
  const spec: R.RunSpec = { from: "dock:7-A", good: "plate", crates: R.HOLD, to: "gate" };
  R.slice(ctx).steered = [R.roadKey(spec)];
  check(R.setSameRun(ctx, spec) === null, "Same run could not be set on a road carried by hand");
  check(R.docket(ctx).some((d) => d.text.startsWith("Same run") && d.go?.sub === "book"), "the docket has no Same run line pointing at the run book");
  const unit = Math.floor(R.quoteRun(ctx, spec, "you").pay / R.HOLD);
  st.flags["order.foreman.runs.2"] = true;
  st.flags["order.foreman.runs.2.rate"] = unit + 1;
  const c0 = st.player.charge, cr0 = st.player.credits;
  const held = R.sameRun(ctx);
  const so = R.slice(ctx).standing!;
  check(!held.ok && st.player.charge === c0 && st.player.credits === cr0 && so.missed === 1 && so.sent === 0, `Conditions at ${unit + 1} cr did not hold a run selling at ${unit}: ${held.why}`);
  st.flags["order.foreman.runs.2.rate"] = unit;
  const went = R.sameRun(ctx);
  check(went.ok && so.sent === 1 && st.player.charge < c0, `Conditions at ${unit} cr held a run selling at ${unit}: ${went.why}`);
  delete st.flags["order.foreman.runs.2"];
  // The Audit takes Same run off its reader; the roads carried by hand are kept.
  R.onAudit(ctx);
  check(R.slice(ctx).standing === null && R.steered(R.slice(ctx), spec), "the Audit did not take Same run off its reader, or forgot the road");
  // Stamps, read from the docket's book where it keeps them, defensively: Noted makes a neighbour read your asks at once,
  // Obliged and Commended also count toward what your favour is worth to them.
  const [a, b, c] = st.residents.filter((r) => !r.isPlayer);
  st.places.goals = { stamps: { [a!.id]: { given: { noted: 2, obliged: 0, commended: 0 }, got: { noted: 0, obliged: 0, commended: 0 } }, [b!.id]: { given: { obliged: 1 }, got: { commended: 2 } }, [c!.id]: "junk" } };
  check(R.readsYou(st, a!.id) && R.stampsWith(st, a!.id) === 0 && R.notedWith(st, a!.id) === 2, "a Noted stamp was not read as reading your asks");
  check(R.stampsWith(st, b!.id) === 3 && R.readsYou(st, b!.id), "Obliged and Commended stamps were not counted");
  check(!R.readsYou(st, c!.id) && R.stampsWith(st, c!.id) === 0, "a malformed stamp book was not read as none");
  st.places.goals = "absent";
  check(R.stampsWith(st, b!.id) === 0 && !R.readsYou(st, b!.id), "an absent docket book was not read as no stamps");
  return `Conditions: held at ${unit + 1} cr a crate, went at ${unit} (${went.q?.net ?? 0} cr net)`;
}

/**
 * Form A-9, the stocktake, as the Offices post it: {who, kind: "stocktake", target: lineId, crewId}. It goes on the board
 * with the line's dock and bin, is posted again at each whistle while it stands, comes down after three shifts, and while
 * it stands every hauler reads that line's bin at once: a want posted there is taken up in its first shift.
 */
function stocktake(): string {
  const play = (stock: boolean) => {
    const world = new World(newWorld(seed));
    world.use([trade]);
    const ctx = world.ctx, st = ctx.state;
    let fresh = 0, posts = 0, first = "", stood = 0;
    for (let i = 0; i < 3 * SHIFTS_PER_WEEK; i++) {
      if (st.clock.shift === 3) holdOut(st);
      if (stock && st.clock.shift >= 3 && !R.stocktakeOn(R.slice(ctx), "12-A", st.clock.shift)) {
        const n0 = st.notices.length;
        ctx.emit(EV.memo, { who: "you", kind: "stocktake", target: "12-A", label: "Line 12-A", crewId: st.player.crewId });
        first ||= st.notices.slice(n0).find((n) => /^STOCKTAKE/.test(n.text) && n.kind === "board")?.text ?? "";
      }
      const n1 = st.notices.length;
      world.soundWhistle();
      posts += st.notices.slice(n1).filter((n) => /^STOCKTAKE/.test(n.text)).length;
      if (R.stocktakeOn(R.slice(ctx), "12-A", st.clock.shift)) stood++;
      for (const w of R.slice(ctx).wants) if (w.lineId === "12-A" && w.posted === st.clock.shift) fresh += w.got;
    }
    return { fresh, posts, first, stood };
  };
  const without = play(false), withIt = play(true);
  check(/12-A/.test(withIt.first) && /dock/.test(withIt.first) && /bin/.test(withIt.first), `a stocktake was not posted to the board with the line's dock and bin: "${withIt.first}"`);
  check(withIt.posts > 0 && withIt.stood > 0 && withIt.stood < 3 * SHIFTS_PER_WEEK, `a stocktake was not posted again at the whistle, or never came down (${withIt.posts} posts, standing ${withIt.stood} whistles)`);
  check(without.fresh === 0, `without a stocktake ${without.fresh} crates went into wants in their first shift`);
  check(withIt.fresh > 0, "with a stocktake on the board no want at that line was taken up in its first shift");
  {
    const world = new World(newWorld(seed));
    world.use([trade]);
    const ctx = world.ctx, st = ctx.state;
    ctx.emit(EV.memo, { who: "you", kind: "stocktake", target: "7-A", crewId: st.player.crewId });
    for (let i = 0; i < 3; i++) { check(!!R.stocktakeOn(R.slice(ctx), "7-A", st.clock.shift), `the stocktake came down after ${i} whistles, not three`); world.soundWhistle(); }
    check(!R.stocktakeOn(R.slice(ctx), "7-A", st.clock.shift), "the stocktake stood more than three shifts");
    ctx.emit(EV.memo, { who: "you", kind: "stocktake", target: "nowhere", crewId: st.player.crewId });
    check(!(R.slice(ctx).stocktakes ?? []).some((t) => t.lineId === "nowhere"), "a stocktake on a line that does not exist was put up");
  }
  return `Stocktake on 12-A, re-posted as it came down for three weeks: ${withIt.fresh} crates into its wants in their first shift, against ${without.fresh} without`;
}

const stockLine = stocktake();
const condLine = conditions();
const planner = play("planner");
const gate = play("gate");
const standing = play("standing");
const blind = play("blind");
const company = play("company");
const pc = (r: Result) => (r.charge ? r.credits / r.charge : 0);
const line = (label: string, r: Result) => console.log(`${label.padEnd(34)} ${String(r.runs).padStart(4)} runs  ${String(r.charge).padStart(5)} charge  ${String(Math.round(r.credits)).padStart(7)} cr  ${pc(r).toFixed(1).padStart(6)} cr a charge`);
console.log(`Trade check, seed ${seed}, one era with the trade system alone`);
line("own crates, plans by the schedule", planner);
line("own crates, sells at nearest gate", gate);
line("Same run pressed, sure road", standing);
line("Same run pressed blind", blind);
line("hauls for the Company (buys)", company);
console.log(`Same run, pressed at every whistle: "${standingLabel.standing}" sent ${standing.standingSent}; "${standingLabel.blind}" sent ${blind.standingSent}. ${condLine}`);
console.log(`wants posted ${planner.wantsSeen}, filled ${planner.wantsFilled} (by you ${planner.youFilled}); rate moves posted ${planner.rateMoves}; favours in ledger ${planner.favours}, paid ${planner.favoursPaid}; stray hoard ${planner.hoard} (holds no more than a dock, ${R.DOCK_CAP})`);
console.log(stockLine);

if (verbose) for (const [k, b] of Object.entries(breakdown).sort()) console.log(`  ${k.padEnd(36)} ${String(b.n).padStart(4)} runs ${String(b.cr).padStart(7)} cr ${(b.cr / b.ch).toFixed(1).padStart(6)} a charge`);
check(pc(planner) >= 1.25 * pc(gate), `planner ${pc(planner).toFixed(1)} a charge is not clearly above gate seller ${pc(gate).toFixed(1)}`);
check(planner.wantsSeen >= 20, `only ${planner.wantsSeen} wants posted in an era`);
check(planner.wantsFilled >= 10, `only ${planner.wantsFilled} wants filled in an era`);
check(planner.rateMoves >= 4, `only ${planner.rateMoves} rate moves posted in an era`);
check(planner.favours >= 3, `only ${planner.favours} favours entered`);
check(standing.standingSent >= 60, `Same run sent only ${standing.standingSent} times`);
// Hauling your crew's own crates sits in the band the other places pay, not twice it.
check(pc(planner) <= 40, `own crates planned by the schedule pay ${pc(planner).toFixed(1)} cr a charge, over 40`);
check(planner.hoard > 0, "the stray at 7-B took nothing");
// A stray's hoard holds what a dock holds; what it eats past that is lost, and the ledger says so (conservation above).
check(planner.hoard <= R.DOCK_CAP, `the stray at 7-B holds ${planner.hoard} crates, more than a dock's ${R.DOCK_CAP}`);
if (failures.length) { console.log(`FAILED: ${failures.length}`); for (const f of failures.slice(0, 20)) console.log("  " + f); process.exit(1); }
console.log("ok");
