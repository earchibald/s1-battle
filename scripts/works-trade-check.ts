/**
 * Headless check of trade under the day sheet (visit.md with neighbours.md). Plays an era with only the trade system,
 * holding lines out by script in place of the yard, with the person posting one job a whistle.
 *
 * Asserts: crates are conserved through every whistle; every rate stays in 21..45; a box holds one posting (a second
 * post for the same whistle is refused) and nobody is credited more than one posting a shift; a contested ticket goes to
 * the earlier name on the call and the other is paid the next ticket; a posting whose ticket is gone takes the best
 * ticket left; only a member whose lamp is lit carries from the crew's dock, the person included; an understudy buys
 * from its own purse and puts up a want's credits from it; nobody owes more than two favours or holds more than five; a
 * debt freezes while its debtor's lamp is out and lapses at the Audit if it is still out; no stamp changes any trade
 * figure; the Company's carters never take a want younger than two whistles; a gift outside the crew is three holds a
 * week, to a crew-mate unlimited, and is docketed; a crates slip answered moves the answerer's crates within that limit
 * and enters a favour when asked for one; the stocktake stands three shifts. Prints what the Company's tickets pay.
 *
 *   npx tsx scripts/works-trade-check.ts [--seed N] [--people N]
 */
import { World, newWorld } from "../works/core/world";
import { GOODS, HOLD, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type WorldState } from "../works/core/types";
import { EV } from "../works/core/keys";
import { trade } from "../works/places/trade/index";
import * as R from "../works/places/trade/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const people = Number(args[args.indexOf("--people") + 1]) || 24;
const failures: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) failures.push(what); };
const origError = console.error;
console.error = (...a: unknown[]) => { failures.push(`console.error: ${a.map(String).join(" ")}`); origError(...a); };

function holdOut(st: WorldState): void {
  const plan: Record<string, string> = { "7-A": "crew0", "7-B": "crew0", "12-A": "crew1", "12-B": "crew1", "17-A": "crew2", "23-A": "crew3", "12-C": "crew4", "17-C": "crew5" };
  for (const l of st.lines) if (plan[l.id] && st.crews.some((c) => c.id === plan[l.id])) { l.holder = plan[l.id]!; l.heldSince = st.clock.shift; }
}
function mk(n = people): World { const w = new World(newWorld(seed, "you", n)); w.use([trade]); return w; }
function ledgerDelta(a: R.TradeSlice["ledger"], b: R.TradeSlice["ledger"]): number {
  return (b.made - a.made) + (b.raw - a.raw) + (b.in - a.in) - (b.eaten - a.eaten) - (b.shipped - a.shipped) - (b.out - a.out);
}

// ---------------------------------------------------------------- an era, the person posting one job a whistle
function era(n: number): { perWeek: number; tickets: number; wants: number; filled: number; carts: number; favours: number; paid: number; gifts: number } {
  const w = mk(n), ctx: Ctx = w.ctx, st = w.state, s = () => R.slice(ctx);
  let filled = 0, wants = 0, credits = 0, tickets = 0, maxOwe = 0, maxHeld = 0;
  const seenWants = new Set<string>();
  ctx.on(EV.wantFilled, () => { filled++; });
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    if (st.clock.shift === SHIFTS_PER_WEEK) holdOut(st);
    // The person: the Company's offer in the next box, and a box that is taken refuses a second post.
    const at = ctx.now() + 1;
    if (!ctx.posting("you", at)) {
      const o = R.threeOffers(ctx).company!;
      check(R.postOffer(ctx, "you", at, o).ok, `the first post for ${at} was refused`);
      check(!R.postOffer(ctx, "you", at, R.companyOffers(ctx).at(-1)!).ok, `a second post for the same whistle ${at} was taken`);
    }
    const before = R.crateStocks(ctx), l0 = { ...s().ledger }, c0 = st.player.credits;
    w.soundWhistle();
    check(R.crateStocks(ctx) - before === ledgerDelta(l0, s().ledger), `${n} people: crates not conserved through the whistle at shift ${st.clock.shift}: ${R.crateStocks(ctx) - before} vs ${ledgerDelta(l0, s().ledger)}`);
    const done = s().done, who = done.map((d) => d.who);
    check(new Set(who).size === who.length, `${n} people: someone was credited twice at shift ${st.clock.shift}`);
    const mine = done.filter((d) => d.who === "you");
    check(mine.length === 1, `${n} people: the person's posting was not settled once at shift ${st.clock.shift} (${mine.length})`);
    if (mine[0]?.kind === "company") { credits += st.player.credits - c0; tickets++; }
    for (const d of R.districts(st)) for (const g of GOODS) for (const wh of ["now", "next"] as const) {
      const r = R.rate(s(), d, g, wh);
      check(r >= R.RATE_MIN && r <= R.RATE_MAX, `rate ${d} ${g} ${wh} = ${r} out of bounds`);
    }
    for (const r of st.residents) {
      const o = R.owedBy(s(), r.id), h = R.heldBy(s(), r.id);
      maxOwe = Math.max(maxOwe, o); maxHeld = Math.max(maxHeld, h);
      check(o <= R.FAVOURS_OWED_MAX, `${r.name} owes ${o} favours at shift ${st.clock.shift}`);
      check(h <= R.FAVOURS_HELD_MAX, `${r.name} holds ${h} favours at shift ${st.clock.shift}`);
    }
    for (const x of s().wants) if (!seenWants.has(x.id)) { seenWants.add(x.id); wants++; }
    for (const c of s().carts) check(c.at - c.posted >= R.CARTER_WAIT, `the carters took want ${c.want} ${c.at - c.posted} whistles after it was posted`);
    // Every favour is owed by a resident and none is held by its own debtor.
    for (const f of s().favours) check(!!ctx.resident(f.owedBy) && f.owedBy !== f.heldBy, `favour ${f.id} owed by ${f.owedBy} to ${f.heldBy}`);
    const j = JSON.parse(JSON.stringify(st.places.trade));
    check(JSON.stringify(j) === JSON.stringify(st.places.trade), "trade slice not plain JSON");
  }
  const sl = s();
  return { perWeek: Math.round(credits / Math.max(1, tickets) * SHIFTS_PER_WEEK), tickets, wants, filled, carts: sl.carts.length, favours: sl.favours.length, paid: sl.favours.filter((f) => f.paid).length, gifts: sl.gifts.length };
}

// ---------------------------------------------------------------- the order of call
function orderOfCall(): string {
  const w = mk(), ctx = w.ctx, st = w.state;
  for (let i = 0; i < 4; i++) w.soundWhistle();
  // Find a Company dock with a first ticket and a next one (a dock the cart leaves alone: neither full nor nearly), and
  // two names, one earlier on the call than the other.
  const at = ctx.now() + 1;
  const pick = (ts: R.Ticket[]) => ts.find((x) => x.rank === 0 && x.key.startsWith("dock:") && R.slice(ctx).lines[x.key.slice(5)]!.dock <= R.DOCK_CAP - 4 && ts.some((y) => y.key === x.key && y.rank === 1));
  if (!pick(R.companyTickets(ctx))) R.slice(ctx).lines[st.lines.find((l) => l.holder === null)!.id]!.dock = 3 * HOLD;
  const tickets = R.companyTickets(ctx);
  const t = pick(tickets);
  if (!t) { check(false, "no dock printed a first ticket and a next one"); return ""; }
  const order = R.callOrder(ctx, at);
  const a = order.find((x) => x !== "you")!, b = "you";
  const first = order.indexOf(a) < order.indexOf(b) ? a : b, second = first === a ? b : a;
  for (const who of [a, b]) ctx.unpost(who, at);
  // Every other resident's box at that whistle is cleared, so nobody else contends.
  for (const r of st.residents) if (r.id !== a && r.id !== b) ctx.unpost(r.id, at);
  const p: R.Offer = R.companyOffers(ctx).find((o) => o.posting.ref === t.key)!;
  check(R.postOffer(ctx, a, at, p).ok && R.postOffer(ctx, b, at, p).ok, "two residents could not post the same ticket");
  w.soundWhistle();
  const done = R.slice(ctx).done;
  const d1 = done.find((d) => d.who === first), d2 = done.find((d) => d.who === second);
  const next = tickets.find((y) => y.key === t.key && y.rank === 1)!;
  check(!!d1 && (d1.note === "the short waybill" || d1.note === "the first waybill"), `the earlier name (${first}, ${d1?.place}) did not get the first ticket: ${d1?.label} ${d1?.note}`);
  check(!!d2 && d2.note === "the next waybill" && d2.net === next.pay, `the later name (${second}, ${d2?.place}) was not paid the next ticket: ${d2?.label} ${d2?.note}`);
  const c = R.callPlace(ctx, "you", ctx.now() + 1), c2 = R.callPlace(ctx, "you", ctx.now() + 2);
  check(c2.place === (c.place === 1 ? c.of : c.place - 1), `the roll did not start one name later the next whistle (${c.place} then ${c2.place})`);
  return `Order of call: ${t.key} ${t.short ? "short" : "first"} ticket ${t.pay} cr to ${first === "you" ? "you" : R.nameOf(ctx, first)} (${R.ordinal(d1?.place ?? 0)} on the call), ${d2?.net} cr to the ${R.ordinal(d2?.place ?? 0)}, the next ticket printed at ${next.pay} cr`;
}

// ---------------------------------------------------------------- the dock: lit lamps only
function dock(): string {
  const w = mk(), ctx = w.ctx, st = w.state;
  holdOut(st);
  for (let i = 0; i < 6; i++) w.soundWhistle();
  const l = R.lineById(st, "7-A")!;
  const mate = ctx.crew("crew0")!.members.find((m) => m !== "you")!;
  const lit = ctx.lampLit.bind(ctx);
  ctx.lampLit = (who: string) => (who === mate ? false : lit(who));
  const spec: R.RunSpec = { from: "dock:7-A", good: l.good, crates: HOLD, to: "gate" };
  const out = R.quoteRun(ctx, spec, mate), inn = R.quoteRun(ctx, spec, "you");
  check(!out.ok && /lamp is out/.test(out.why ?? ""), `a crew-mate whose lamp is out could carry from the dock: ${out.why}`);
  check(inn.ok, `you could not carry from your crew's dock: ${inn.why}`);
  const at = ctx.now() + 1;
  for (const r of st.residents) ctx.unpost(r.id, at);
  ctx.post(mate, at, { kind: "crew", by: "trade", label: "7-A dock to the gate", ref: "7-A", data: { from: "dock:7-A", to: "gate", good: l.good } });
  const d0 = R.slice(ctx).lines["7-A"]!.dock;
  w.soundWhistle();
  const d = R.slice(ctx).done.find((x) => x.who === mate);
  check(!!d && d.kind === "company" && !d.label.includes("7-A dock") && R.slice(ctx).lines["7-A"]!.dock >= d0, `the away mate's crew posting carried from the dock: ${d?.label}`);
  // The person is no exception: with their lamp out they are refused as a crew-mate is.
  ctx.lampLit = (who: string) => (who === "you" ? false : lit(who));
  const youOut = R.quoteRun(ctx, spec, "you");
  check(!youOut.ok && /lamp is out/.test(youOut.why ?? ""), `the person carried from the dock with the lamp out: ${youOut.why}`);
  ctx.lampLit = lit;
  return `Dock: a resident with the lamp out, the person too, is refused ("${out.why}") and the posting takes ${d?.note ? `"${d.note}"` : d?.label}`;
}

// ---------------------------------------------------------------- a posting whose ticket is gone
function ticketGone(): string {
  const w = mk(), ctx = w.ctx, st = w.state;
  for (let i = 0; i < 4; i++) w.soundWhistle();
  const at = ctx.now() + 1;
  // A Company bin that prints a single ticket: one hold in it, room for one more (staged).
  const l = st.lines.find((x) => x.holder === null && R.RECIPE[x.good].length === 1)!, g = R.RECIPE[l.good][0]!;
  R.slice(ctx).lines[l.id]!.bin[g] = HOLD;
  const tickets = R.companyTickets(ctx), key = `bin:${l.id}:${g}`;
  if (tickets.filter((t) => t.key === key).length !== 1) { check(false, `the staged bin ${key} did not print a single ticket`); return ""; }
  for (const r of st.residents) ctx.unpost(r.id, at);
  const order = R.callOrder(ctx, at), two = order.slice(0, 2);
  const p = R.companyOffers(ctx).find((o) => o.posting.ref === key)!;
  for (const who of two) check(R.postOffer(ctx, who, at, p).ok, `${who} could not post ${key}`);
  const best = tickets.filter((t) => t.key !== key).sort((a, b) => b.pay - a.pay)[0];
  w.soundWhistle();
  const d = R.slice(ctx).done.find((x) => x.who === two[1]);
  check(!!d && d.net > R.GATE_CARRIAGE && /best waybill left/.test(d.note ?? ""), `the second name on a single ticket was not paid the best ticket left: ${d?.label} ${d?.net} ${d?.note}`);
  return `A ticket gone: the second name on ${key} took the best ticket left, ${d?.net} cr (printed best ${best?.pay ?? 0} cr), not ${R.GATE_CARRIAGE} cr at the gate`;
}

// ---------------------------------------------------------------- purses: an understudy pays from its own
function purses(): string {
  const w = mk(), ctx = w.ctx, st = w.state;
  holdOut(st);
  const s = R.slice(ctx);
  const mate = ctx.crew("crew1")!.members[0]!, line = R.lineById(st, "12-A")!;
  const g = R.RECIPE[line.good][0]!;
  s.lines[line.id]!.bin[g] = 0;
  const spec: R.RunSpec = { from: "gate", good: g, crates: HOLD, to: `bin:${line.id}` };
  st.purses[mate] = 0;
  const broke = R.quoteRun(ctx, spec, mate);
  check(!broke.ok && /Needs/.test(broke.why ?? ""), `an understudy with an empty purse could buy feed at the gate: ${broke.why}`);
  st.purses[mate] = 200;
  const q = R.quoteRun(ctx, spec, mate);
  check(q.ok && q.buy > 0, `an understudy with 200 cr could not buy feed: ${q.why}`);
  const at = ctx.now() + 1;
  for (const r of st.residents) ctx.unpost(r.id, at);
  ctx.post(mate, at, { kind: "crew", by: "trade", label: "feed", ref: line.id, data: { from: "gate", good: g, to: `bin:${line.id}` } });
  w.soundWhistle();
  check(ctx.purse(mate) === 200 - q.buy - q.toll, `the understudy's purse was not charged the gate's price: ${ctx.purse(mate)} of 200 less ${q.buy + q.toll}`);
  // A want's credits are put up from the asker's own purse, and come back when it lapses.
  const w2 = mk(), c2 = w2.ctx, s2 = w2.state;
  holdOut(s2);
  for (const m of c2.crew("crew1")!.members) s2.purses[m] = 0;
  const t2 = R.slice(c2);
  for (const l of s2.lines.filter((x) => x.holder === "crew1")) for (const gg of R.RECIPE[l.good]) t2.lines[l.id]!.bin[gg] = 0;
  c2.present = () => true;
  R.postWants(c2);
  const broke2 = t2.wants.filter((x) => x.by === "crew1" && !x.favour);
  check(broke2.length === 0, `a crew whose members' purses are empty posted ${broke2.length} wants for credits`);
  for (const m of c2.crew("crew1")!.members) s2.purses[m] = 500;
  t2.wants = t2.wants.filter((x) => x.by !== "crew1");
  R.postWants(c2);
  const paid = t2.wants.filter((x) => x.by === "crew1" && !x.favour);
  const out = c2.crew("crew1")!.members.reduce((a, m) => a + 500 - c2.purse(m), 0);
  check(paid.length > 0 && out === paid.reduce((a, x) => a + (x.escrow ?? 0), 0) && paid.every((x) => !!x.who), `wants for credits were not put up from a member's purse (${paid.length} wants, ${out} cr out)`);
  for (const x of paid) x.until = s2.clock.shift;
  R.postWants(c2);
  const back = c2.crew("crew1")!.members.reduce((a, m) => a + 500 - c2.purse(m), 0);
  check(back === t2.wants.filter((x) => x.by === "crew1" && !x.favour).reduce((a, x) => a + (x.escrow ?? 0), 0), `a lapsed want's credits did not come back (${back} cr still out)`);
  return `Purses: an understudy with nothing is refused feed at the gate; with 200 cr it pays ${q.buy + q.toll} cr; ${paid.length} wants put up ${out} cr from members' purses, returned on lapsing`;
}

// ---------------------------------------------------------------- the crates ask
function cratesAsk(): string {
  const w = mk(), ctx = w.ctx, st = w.state, s = R.slice(ctx);
  const mate = ctx.crew("crew0")!.members.find((m) => m !== "you")!;
  const outside = st.residents.find((r) => r.crewId !== "crew0")!.id;
  ctx.stock(outside, "plate", 10);
  st.places.goals = { nb: { slips: [{ id: "s1", text: "Crates wanted: 4 plate at the sidings by Friday, for a favour." }, { id: "s2", text: "Crates wanted: 4 plate at the sidings by Friday, for nothing." }] } };
  const n1 = R.answerCrates(ctx, { id: "s1", who: outside, from: "you", ref: "crates:plate:4:sidings" });
  check(n1 === 4 && ctx.held("you", "plate") === 4 && ctx.held(outside, "plate") === 6, `a crates slip did not move 4 plate from the answerer to the asker (${n1})`);
  check(s.favours.some((f) => f.owedBy === "you" && f.heldBy === outside && R.open(f)), "a crates slip for a favour did not leave the asker owing one");
  check(st.notices.some((n) => /^Given: 4 plate from .*on a slip/.test(n.text)), "the crates slip's gift was not docketed with who gave it");
  // Outside the crew the gift limit holds: 6 a week, 4 already given.
  const n2 = R.answerCrates(ctx, { id: "s2", who: outside, from: "you", ref: "crates:plate:4:sidings" });
  check(n2 === 2, `the gift limit outside the crew was not kept on a second slip (${n2} moved, wants 2)`);
  check(s.favours.filter((f) => f.owedBy === "you").length === 1, "a slip for nothing left a favour owed");
  // A crew-mate is not limited, and an answerer moves only what they hold.
  ctx.stock(mate, "grit", 3);
  const n3 = R.answerCrates(ctx, { id: "s3", who: mate, from: "you", ref: "crates:grit:4:sidings" });
  check(n3 === 3 && ctx.held(mate, "grit") === 0, `a crew-mate's answer did not move what they held (${n3})`);
  const n4 = R.answerCrates(ctx, { id: "s4", who: mate, from: "you", ref: "crates:grit:4:sidings" });
  check(n4 === 0, "an answerer with none sent crates");
  return `Crates ask: 4 plate sent on a slip for a favour (owed), then 2 within the week's limit outside the crew; a crew-mate sent the 3 grit they held`;
}

// ---------------------------------------------------------------- favours: frozen and lapsed
function favours(): string {
  const w = mk(), ctx = w.ctx, st = w.state, s = R.slice(ctx);
  holdOut(st);
  const debtor = st.residents.find((r) => r.crewId === "crew1")!.id;
  s.favours.push({ id: "fx1", owedBy: debtor, heldBy: "you", earned: "2 grit", shift: 0 }, { id: "fx2", owedBy: "you", heldBy: debtor, earned: "2 grit", shift: 0 });
  // Asking: two owed at most, open asks counted.
  check(R.owedBy(s, "you") === 1 && R.canOwe(ctx, "you"), "the person could not ask with one owed");
  check(R.postWant(ctx, "7-A", "grit", true) === null, "a favour want with one owed was refused");
  check(!R.canOwe(ctx, "you") && R.postWant(ctx, "7-B", "plate", true) !== null, "a third favour could be asked");
  const lit = ctx.lampLit.bind(ctx);
  ctx.lampLit = (who: string) => (who === debtor ? false : lit(who));
  w.soundWhistle();
  const f = s.favours.find((x) => x.id === "fx1")!;
  check(f.frozen !== undefined, "a debt whose debtor's lamp is out was not frozen");
  check(R.callIn(ctx, "fx1", "haul") !== null, "a frozen debt could be called in");
  ctx.lampLit = lit;
  w.soundWhistle();
  check(f.frozen === undefined && R.callIn(ctx, "fx1", "haul") === null, "a debt was not thawed when the lamp was lit again, or could not then be called");
  // The Audit: a debt whose debtor's lamp is out lapses; the others stand.
  ctx.lampLit = (who: string) => (who === debtor ? false : lit(who));
  R.onAudit(ctx);
  ctx.lampLit = lit;
  check(!!f.lapsed && !R.open(f), "a debt with the lamp out did not lapse at the Audit");
  check(R.open(R.slice(ctx).favours.find((x) => x.id === "fx2")!), "a debt with the lamp lit lapsed at the Audit");
  return "Favours: two owed at most, frozen while the lamp is out, lapsed at the Audit";
}

// ---------------------------------------------------------------- stamps change nothing
function stamps(): string {
  const run = (stamped: boolean) => {
    const w = mk(), ctx = w.ctx, st = w.state;
    holdOut(st);
    if (stamped) st.places.goals = { stamps: Object.fromEntries(st.residents.map((r) => [r.id, { given: { noted: 3, obliged: 3, commended: 3 }, got: { noted: 2, obliged: 2, commended: 2 } }])) };
    for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) {
      const at = ctx.now() + 1;
      if (!ctx.posting("you", at)) { const o = R.crewNeighbour(ctx)[0] ?? R.companyOffers(ctx)[0]!; R.postOffer(ctx, "you", at, o); }
      w.soundWhistle();
    }
    return JSON.stringify(st.places.trade) + JSON.stringify(st.player) + JSON.stringify(R.wholeBoard(ctx));
  };
  check(run(false) === run(true), "stamps changed a trade figure");
  return "Stamps: a fortnight with every resident stamped nine times each way left every trade figure the same";
}

// ---------------------------------------------------------------- gifts
function gifts(): string {
  const w = mk(), ctx = w.ctx, st = w.state;
  ctx.addGoods("plate", 20);
  const mate = ctx.crew("crew0")!.members.find((m) => m !== "you")!;
  const out = st.residents.find((r) => r.crewId !== "crew0")!.id;
  check(R.giveCrates(ctx, "you", mate, "plate", 8) === null && ctx.held(mate, "plate") === 8, "eight crates could not be given to a crew-mate (no limit inside the crew)");
  check(R.giveCrates(ctx, "you", out, "plate", 2) === null && R.giveCrates(ctx, "you", out, "plate", 4) === null, "three holds could not be given outside the crew");
  check(R.giveCrates(ctx, "you", out, "plate", 2) !== null, "more than three holds were given outside the crew in a week");
  check(ctx.held(out, "plate") === 6 && st.player.store.plate === 6, `crates not where the gifts put them (${ctx.held(out, "plate")} with the neighbour, ${st.player.store.plate} kept)`);
  check(R.giveCrates(ctx, out, "you", "coolant", 2) !== null, "a resident gave crates they did not hold");
  const g = R.slice(ctx).gifts;
  check(g.length === 3 && g.every((x) => x.from === "you") && st.notices.filter((n) => /^Given: .* docket/.test(n.text)).length === 3, "a gift was not docketed with who gave it");
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
  check(R.giveCrates(ctx, "you", out, "plate", 2) === null, "a gift was refused the next week");
  return `Gifts: ${R.GIFT_WEEK} crates a week outside the crew and refused past it, any number to a crew-mate, from the giver's own store only, docketed`;
}

// ---------------------------------------------------------------- the stocktake
function stocktake(): string {
  const w = mk(), ctx = w.ctx, st = w.state;
  ctx.emit(EV.memo, { who: "you", kind: "stocktake", target: "7-A", crewId: st.player.crewId });
  const first = st.notices.find((n) => /^STOCKTAKE/.test(n.text))?.text ?? "";
  check(/7-A/.test(first) && /dock/.test(first) && /bin/.test(first), `a stocktake was not posted with the line's dock and bin: "${first}"`);
  for (let i = 0; i < 3; i++) { check(!!R.stocktakeOn(R.slice(ctx), "7-A", st.clock.shift), `the stocktake came down after ${i} whistles`); w.soundWhistle(); }
  check(!R.stocktakeOn(R.slice(ctx), "7-A", st.clock.shift), "the stocktake stood more than three shifts");
  ctx.emit(EV.memo, { who: "you", kind: "stocktake", target: "nowhere", crewId: st.player.crewId });
  check(!(R.slice(ctx).stocktakes ?? []).some((t) => t.lineId === "nowhere"), "a stocktake on a line that does not exist was put up");
  return "Stocktake: posted with the dock and bin, three shifts on the board";
}

console.log(`Trade check, seed ${seed}, the trade system alone`);
for (const n of people === 24 ? [24, 6] : [people]) {
  const r = era(n);
  console.log(`${String(n).padStart(2)} people: the Company's tickets pay you ${r.perWeek} cr a week (${r.tickets} postings); wants ${r.wants} posted, ${r.filled} filled, ${r.carts} by the Company's carters in the last part of the era; favours ${r.favours} in the ledger, ${r.paid} paid`);
  // The band on a week of tickets is the economy check's, with every place in play; trade alone has no other work for anyone.
}
for (const f of [orderOfCall, ticketGone, dock, purses, favours, stamps, gifts, cratesAsk, stocktake]) console.log(f());
if (failures.length) { console.log(`FAILED: ${failures.length}`); for (const f of failures.slice(0, 20)) console.log("  " + f); process.exit(1); }
console.log("ok");
