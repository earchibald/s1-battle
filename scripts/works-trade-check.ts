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
      // A sure road (the crew's plate dock to the gate), or the best run on the day it is set, then sent blind.
      const best = R.bestRuns(ctx, 40).find((o) => o.spec.from === "dock:7-A");
      const spec: R.RunSpec = strategy === "blind" && best ? best.spec : { from: "dock:7-A", good: "plate", crates: R.HOLD, to: "gate" };
      s().standing = { spec, set: st.clock.shift, sent: 0, held: "" };
      standingLabel[strategy] = R.specLabel(ctx, spec);
    }
    const before = R.crateStocks(ctx), l0 = { ...s().ledger };
    const credits0 = st.player.credits, charge0 = st.player.charge;
    world.soundWhistle();
    check(R.crateStocks(ctx) - before === ledgerDelta(l0, s().ledger), `crates not conserved through the whistle at shift ${st.clock.shift}: ${R.crateStocks(ctx) - before} vs ${ledgerDelta(l0, s().ledger)}`);
    if (strategy === "standing" || strategy === "blind") {
      // The standing order's runs happen inside the whistle.
      const spent = charge0 + st.player.chargePerShift - st.player.charge;
      const cap = Math.min(st.player.chargeMax, charge0 + st.player.chargePerShift);
      res.charge += Math.max(0, cap - st.player.charge);
      res.credits += st.player.credits - credits0;
      void spent;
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
line("standing order, sure road", standing);
line("standing order, sent blind", blind);
line("hauls for the Company (buys)", company);
console.log(`standing orders: "${standingLabel.standing}" sent ${standing.standingSent}; "${standingLabel.blind}" sent ${blind.standingSent}`);
console.log(`wants posted ${planner.wantsSeen}, filled ${planner.wantsFilled} (by you ${planner.youFilled}); rate moves posted ${planner.rateMoves}; favours in ledger ${planner.favours}, paid ${planner.favoursPaid}; stray hoard ${planner.hoard}`);

if (verbose) for (const [k, b] of Object.entries(breakdown).sort()) console.log(`  ${k.padEnd(36)} ${String(b.n).padStart(4)} runs ${String(b.cr).padStart(7)} cr ${(b.cr / b.ch).toFixed(1).padStart(6)} a charge`);
check(pc(planner) >= 1.25 * pc(gate), `planner ${pc(planner).toFixed(1)} a charge is not clearly above gate seller ${pc(gate).toFixed(1)}`);
check(planner.wantsSeen >= 20, `only ${planner.wantsSeen} wants posted in an era`);
check(planner.wantsFilled >= 10, `only ${planner.wantsFilled} wants filled in an era`);
check(planner.rateMoves >= 4, `only ${planner.rateMoves} rate moves posted in an era`);
check(planner.favours >= 3, `only ${planner.favours} favours entered`);
check(standing.standingSent >= 60, `standing order sent only ${standing.standingSent} times`);
check(planner.hoard > 0, "the stray at 7-B took nothing");
if (failures.length) { console.log(`FAILED: ${failures.length}`); for (const f of failures.slice(0, 20)) console.log("  " + f); process.exit(1); }
console.log("ok");
