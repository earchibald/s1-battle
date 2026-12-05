/**
 * Headless check of the Tote (works/places/tote): a whole era in the real World with a player betting at random,
 * asserting that credits are conserved across escrow and settlement at every whistle, that the fixed-odds book holds
 * its margin over many fixtures against a random punter, that a punter never loses more than staked, that pools pay
 * out to the credit, and the book's rules (own machine, limits, early close, prices moving, the Audit).
 *
 *   npx tsx scripts/works-tote-check.ts [--seed N] [--fixtures 3000]
 */
import { World, mulberry, newWorld } from "../works/core/world";
import { SHIFTS_PER_ERA, type Fixture } from "../works/core/types";
import { EV } from "../works/core/keys";
import { engine } from "../works/engine/index";
import { tote } from "../works/places/tote/index";
import { ERA_END, board, placeSlip, quoteSlip, slice } from "../works/places/tote/model";
import {
  RULES, decimal, earlyOpen, offer, openMarket, place, returnAt, settle, settlePool, type Purse, type Side, type ToteState, newTote,
} from "../works/places/tote/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const nFixtures = Number(args[args.indexOf("--fixtures") + 1]) || 2000;

let checks = 0, failed = 0;
function ok(cond: unknown, what: string): void {
  checks++;
  if (!cond) { failed++; console.error(`  FAIL: ${what}`); }
}
const sumBank = (t: ToteState) => t.bank.escrow + t.bank.house + t.bank.punters + t.bank.chest + t.bank.cleared;
const openStakes = (t: ToteState) => t.slips.filter((s) => s.status === "open").reduce((n, s) => n + s.stake, 0);

// ------------------------------------------------------------ 1. pools pay out exactly
{
  const rnd = mulberry(seed);
  let exact = true, refundsExact = true;
  for (let i = 0; i < 4000; i++) {
    const k = 1 + Math.floor(rnd() * 12);
    const stakes = Array.from({ length: k }, (_, j) => ({ key: `k${j}`, side: (rnd() < 0.5 ? "a" : "b") as Side, stake: 1 + Math.floor(rnd() * 50) }));
    const o: Side | "void" = rnd() < 0.05 ? "void" : rnd() < 0.5 ? "a" : "b";
    const total = stakes.reduce((n, x) => n + x.stake, 0);
    const r = settlePool(stakes, o);
    const paid = Object.values(r.pay).reduce((n, x) => n + x, 0);
    if (r.refunded) { if (paid !== total || !stakes.every((x) => r.pay[x.key] === x.stake)) refundsExact = false; continue; }
    if (paid + r.rake !== total) exact = false;
    if (r.rake !== Math.floor((total * RULES.rakePct) / 100) || r.chest !== Math.floor(r.rake / RULES.chestDiv)) exact = false;
    // Every winner gets at least their share rounded down, and losers nothing.
    const W = stakes.filter((x) => x.side === o).reduce((n, x) => n + x.stake, 0);
    for (const x of stakes) {
      const fair = (x.stake * (total - r.rake)) / W;
      if (x.side !== o ? r.pay[x.key] !== 0 : r.pay[x.key]! < Math.floor(fair) || r.pay[x.key]! > Math.ceil(fair)) exact = false;
    }
  }
  ok(exact, "two-sided pools pay out the pool less the rake, to the credit, in proportion to stake");
  ok(refundsExact, "one-sided and void pools return every stake in full");
  console.log("pools: 4000 random pools settled exactly");
}

// ------------------------------------------------------------ 2. the fixed-odds book's margin against a random punter
{
  const rnd = mulberry(seed + 7);
  const kinds = engine.kinds;
  const t: ToteState = newTote();
  let turnover = 0, houseNet = 0, worstSlip = 0;
  const purse: Purse = { take: () => true, give: () => {} };
  const fixtures: Fixture[] = [];
  // Twenty matchups like the town card's (resident against resident, a Company unit of Class C to F against a
  // resident), each priced once, fought over and over on fresh seeds.
  const pairs = Array.from({ length: 20 }, (_, i) => {
    const a = i < 8
      ? engine.company(kinds[Math.floor(rnd() * kinds.length)]!, engine.classes[2 + Math.floor(rnd() * 4)]!, { id: "A" })
      : engine.stock(kinds[Math.floor(rnd() * kinds.length)]!, { id: "A" });
    const b = engine.stock(kinds[Math.floor(rnd() * kinds.length)]!, { id: "B" });
    return { a, b, p: engine.winChance(a, b) };
  });
  for (let i = 0; i < nFixtures; i++) {
    const { a, b, p } = pairs[i % pairs.length]!;
    const f: Fixture = { id: `f${i}`, shift: 10, title: "test", by: "check", a, b, seed: 100000 + i, stake: "" };
    fixtures.length = 0; fixtures.push(f);
    t.markets[f.id] = openMarket(f.id, p);
    const side: Side = rnd() < 0.5 ? "a" : "b";
    const stake = 10;
    const r = place(t, fixtures, purse, { who: "punter", legs: [{ fid: f.id, side }], stake }, 0, ERA_END);
    if (!r.ok) continue;
    const res = engine.runFight([a, b], f.seed);
    const o = res.winner === "A" ? "a" : res.winner === "B" ? "b" : "void";
    const before = t.bank.house;
    settle(t, f.id, o, 10, purse);
    const paid = r.slip!.paid;
    turnover += stake;
    houseNet += t.bank.house - before;
    if (paid < 0) worstSlip = -1;
    delete t.markets[f.id];
    t.slips = [];
  }
  const margin = houseNet / Math.max(1, turnover);
  console.log(`book: ${nFixtures} fixtures, random punter staked ${turnover} cr, house net ${houseNet} cr (${(margin * 100).toFixed(1)}% of turnover)`);
  ok(houseNet > 0, "the house is ahead of a punter betting at random over many fixtures");
  ok(margin > 0.02 && margin < 0.25, `the book's edge is a fair margin, not a robbery (${(margin * 100).toFixed(1)}%)`);
  ok(worstSlip === 0, "no slip ever lost more than its stake");
}

// ------------------------------------------------------------ 3. prices move, limits, own machine, early close
{
  const w = new World(newWorld(seed));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  const fx = board(ctx).filter((f) => earlyOpen(f, 0) && f.a.owner !== "you" && f.b.owner !== "you");
  ok(fx.length >= 4, `the town ground posts a card on a fresh world (${board(ctx).length} on the board)`);
  const f = fx[0]!, m = t.markets[f.id]!;
  const before = offer(m, "a")!;
  const credits0 = ctx.state.player.credits;
  const q = quoteSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a" }], stake: 20 });
  const r = placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a" }], stake: 20 });
  ok(r.ok && r.slip!.legs[0]!.price![0] === before[0] && r.slip!.legs[0]!.price![1] === before[1], "the slip is struck at the price shown");
  ok(q.returns === returnAt(20, [before]), "the quoted return is the return at the struck price");
  ok(ctx.state.player.credits === credits0 - 20 && t.bank.escrow === 20, "the stake goes into escrow");
  ok(!placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "b" }], stake: RULES.fightLimit - 19 }).ok, "the limit a fight counts every slip on it");
  ok(placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "b" }], stake: RULES.fightLimit - 20 }).ok, "up to the limit is taken");
  // Residents pile in on one side: the price on that side shortens.
  const pp: Purse = { take: () => true, give: () => {} };
  const even = fx.slice(1).sort((p, q) => Math.abs(t.markets[p.id]!.pA - 0.5) - Math.abs(t.markets[q.id]!.pA - 0.5))[0]!;
  for (let i = 0; i < 30; i++) place(t, ctx.state.fixtures, pp, { who: `x${i}`, legs: [{ fid: even.id, side: "a" }], stake: 400 }, 0, ERA_END);
  const m1 = t.markets[even.id]!;
  const fresh = offer(openMarket("z", m1.pA), "a")!;
  ok(decimal(offer(m1, "a") ?? [0, 1]) < decimal(fresh), `the price shortens as money comes in on a side (${fresh.join("/")} to ${(offer(m1, "a") ?? [0, 1]).join("/")})`);
  t.slips = t.slips.filter((s) => !s.who.startsWith("x"));
  t.bank.escrow = openStakes(t); m1.stake = { a: 0, b: 0 }; m1.pays = { a: 0, b: 0 };
  // A double.
  const [d1, d2] = fx.filter((x) => x.id !== f.id && x.id !== even.id && offer(t.markets[x.id]!, "a") && offer(t.markets[x.id]!, "b"));
  const d = placeSlip(ctx, { who: "you", legs: [{ fid: d1!.id, side: "a" }, { fid: d2!.id, side: "b" }], stake: 5 });
  ok(d.ok && d.quote!.returns === returnAt(5, [d.slip!.legs[0]!.price!, d.slip!.legs[1]!.price!]), "a double pays the product of its prices");
  ok(!placeSlip(ctx, { who: "you", legs: [{ fid: d1!.id, side: "a", pool: true }, { fid: d2!.id, side: "b" }], stake: 5 }).ok, "the pool takes singles only");
  // Own machine: find the Saturday open challenge.
  let own: Fixture | undefined;
  for (let i = 0; i < 18 && !own; i++) {
    w.soundWhistle();
    own = board(ctx).find((x) => x.a.owner === "you" || x.b.owner === "you");
  }
  ok(!!own, "the Saturday card enters the player's machine in the open challenge");
  if (own) {
    const mySide: Side = own.a.owner === "you" ? "a" : "b";
    const theirs: Side = mySide === "a" ? "b" : "a";
    ok(!quoteSlip(ctx, { who: "you", legs: [{ fid: own.id, side: theirs }], stake: 5 }).ok, "you may not bet against your own machine");
    const q = quoteSlip(ctx, { who: "you", legs: [{ fid: own.id, side: mySide, pool: true }], stake: 5 });
    ok(q.ok, `you may back your own machine (${q.why ?? "taken"})`);
  }
  // Early close: a fight at the next whistle takes pool money only.
  const soon = board(ctx).find((x) => x.shift === ctx.state.clock.shift + 1 && x.a.owner !== "you" && x.b.owner !== "you");
  if (soon) {
    ok(!quoteSlip(ctx, { who: "you", legs: [{ fid: soon.id, side: "a" }], stake: 5 }).ok, "the early price is closed at the whistle before the fight");
    ok(quoteSlip(ctx, { who: "you", legs: [{ fid: soon.id, side: "a", pool: true }], stake: 5 }).ok, "the pool is open until the bell");
  }
}

// ------------------------------------------------------------ 4. a whole era with a random player: conservation
{
  const w = new World(newWorld(seed + 1));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  let injected = 0;
  const inv0 = ctx.state.player.credits + sumBank(t);
  const credits0 = ctx.state.player.credits;
  let staked = 0, returned = 0, settledMine = 0, minReturn = 0, betEvents = 0, conserved = true, escrowOk = true, negative = false;
  ctx.on(EV.bet, (p: { who: string; stake: number; returned: number }) => {
    betEvents++;
    minReturn = Math.min(minReturn, p.returned);
    if (p.who === "you") { returned += p.returned; settledMine++; }
  });
  const rnd = mulberry(seed + 99);
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    // Wages, so the random player can keep betting all era.
    if (ctx.state.player.credits < 120) { ctx.addCredits(200, "wages"); injected += 200; }
    for (const f of board(ctx)) {
      if (rnd() > 0.5) continue;
      const side: Side = rnd() < 0.5 ? "a" : "b";
      const pool = !earlyOpen(f, ctx.state.clock.shift) || rnd() < 0.3;
      const stake = 1 + Math.floor(rnd() * 20);
      const r = placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side, pool }], stake });
      if (r.ok) staked += stake;
    }
    const pair = board(ctx).filter((f) => earlyOpen(f, ctx.state.clock.shift));
    if (pair.length >= 2 && rnd() < 0.3) {
      const r = placeSlip(ctx, { who: "you", legs: [{ fid: pair[0]!.id, side: "a" }, { fid: pair[pair.length - 1]!.id, side: "b" }], stake: 3 });
      if (r.ok) staked += 3;
    }
    w.soundWhistle();
    if (ctx.state.player.credits + sumBank(t) !== inv0 + injected) conserved = false;
    if (t.bank.escrow !== openStakes(t)) escrowOk = false;
    if (ctx.state.player.credits < 0) negative = true;
  }
  const open = t.slips.filter((s) => s.who === "you" && s.status === "open").reduce((n, s) => n + s.stake, 0);
  console.log(`era: player staked ${staked} cr on ${t.next - 1} slips in all (residents included), ${settledMine} of the player's settled, returned ${returned} cr, ${open} cr still open`);
  console.log(`era: house ${t.bank.house} cr, residents' purse ${t.bank.punters} cr, rake to the chest ${t.bank.chest} cr, results recorded ${t.results.length}, ${betEvents} slips settled`);
  ok(conserved, "credits are conserved across escrow and settlement at every whistle");
  ok(escrowOk, "escrow always equals the open stakes");
  ok(!negative, "the player's credits never go below zero");
  ok(ctx.state.player.credits === credits0 + injected - staked + returned, "the player's purse moved by exactly the stakes taken and the returns paid");
  ok(minReturn >= 0, "no slip returned less than nothing: a punter never loses more than staked");
  ok(t.results.length >= 20, `the town ground fought its card (${t.results.length} results)`);
  ok(betEvents > 100, `residents and the player bet through the era (${betEvents} settled)`);
  ok(Object.keys(t.form).length > 5 && Object.values(t.form).every((l) => l.length <= 5), "form lines are kept, five at most");
  ok(t.bank.house > 0, "the house finishes the era ahead");
  ok(ctx.state.town.chest > 400, "the rake reached the town chest");
  ok(JSON.stringify(JSON.parse(JSON.stringify(t))) === JSON.stringify(t), "the slice is plain JSON");
  ok(JSON.stringify(t).length < 60_000, `the slice stays small (${Math.round(JSON.stringify(t).length / 1024)} KB)`);
  const lines = w.docket();
  ok(Array.isArray(lines), "the docket reads");
  // The Audit: open slips are cleared, escrow is empty, the card starts again.
  const cleared0 = t.bank.cleared;
  w.soundWhistle(); // the last shift of the era
  w.soundWhistle(); // the Audit
  ok(ctx.state.clock.era === 2, "a new era");
  ok(t.slips.every((s) => s.status !== "open" || board(ctx).some((f) => s.legs.some((l) => l.fid === f.id))), "no slip from the old era is still open");
  ok(t.bank.escrow === openStakes(t), "escrow equals the open stakes after the Audit");
  ok(t.bank.cleared >= cleared0, "stakes open at the Audit are written off with the era's balances");
  ok(board(ctx).length > 0, "the new era has a card");
}

console.log(failed ? `FAILED: ${failed} of ${checks} checks` : `ok: ${checks} checks`);
process.exit(failed ? 1 : 0);
