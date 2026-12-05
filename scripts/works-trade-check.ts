/**
 * Headless check of trade under the day sheet (visit.md with neighbours.md). Plays an era with only the trade system,
 * holding lines out by script in place of the yard, with the person posting one job a whistle.
 *
 * Asserts: crates are conserved through every whistle; every rate stays in 21..45; a box holds one posting (a second
 * post for the same whistle is refused) and nobody is credited more than one posting a shift; a contested ticket goes to
 * the earlier name on the call and the other is paid the next ticket; only a member whose lamp is lit carries from the
 * crew's dock; nobody owes more than two favours or holds more than five; a debt freezes while its debtor's lamp is out
 * and lapses at the Audit if it is still out; no stamp changes any trade figure; the Company's carters never take a want
 * younger than two whistles; a gift outside the crew is three holds a week and is docketed; the stocktake stands three
 * shifts. Prints what the Company's tickets pay a week.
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
  // Find a Company bin with a short ticket and a next one, and two names, one earlier on the call than the other.
  const at = ctx.now() + 1;
  const tickets = R.companyTickets(ctx);
  const t = tickets.find((x) => x.short && x.key.startsWith("bin:") && tickets.some((y) => y.key === x.key && y.rank === 1));
  if (!t) { check(false, "no bin printed a short ticket and a next one"); return ""; }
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
  check(!!d1 && (d1.note === "the short ticket" || d1.note === "the first ticket"), `the earlier name (${first}, ${d1?.place}) did not get the first ticket: ${d1?.label} ${d1?.note}`);
  check(!!d2 && (d2.note === "the next ticket" || d2.net === R.GATE_CARRIAGE), `the later name (${second}, ${d2?.place}) was not paid the next ticket: ${d2?.label} ${d2?.note}`);
  const c = R.callPlace(ctx, "you", ctx.now() + 1), c2 = R.callPlace(ctx, "you", ctx.now() + 2);
  check(c2.place === (c.place === 1 ? c.of : c.place - 1), `the roll did not start one name later the next whistle (${c.place} then ${c2.place})`);
  return `Order of call: ${t.key} short ticket ${t.pay} cr to ${first === "you" ? "you" : R.nameOf(ctx, first)} (${R.ordinal(d1?.place ?? 0)} on the call), ${d2?.net} cr to the ${R.ordinal(d2?.place ?? 0)}, the next ticket printed at ${next.pay} cr`;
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
  check(!!d && d.net === R.GATE_CARRIAGE && R.slice(ctx).lines["7-A"]!.dock >= d0, `the away mate's crew posting carried from the dock: ${d?.label}`);
  ctx.lampLit = lit;
  return `Dock: a mate with the lamp out is refused ("${out.why}") and does gate carriage instead`;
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
  ctx.addGoods("plate", 10);
  const mate = ctx.crew("crew0")!.members.find((m) => m !== "you")!;
  const out = st.residents.find((r) => r.crewId !== "crew0")!.id;
  check(R.giveCrates(ctx, "you", mate, "plate", 2) !== null, "a gift went to a crew-mate");
  check(R.giveCrates(ctx, "you", out, "plate", 2) === null && R.giveCrates(ctx, "you", out, "plate", 4) === null, "three holds could not be given outside the crew");
  check(R.giveCrates(ctx, "you", out, "plate", 2) !== null, "more than three holds were given in a week");
  const g = R.slice(ctx).gifts;
  check(g.length === 2 && g.every((x) => x.from === "you" && x.to === out) && st.notices.some((n) => /^Given: .* docket/.test(n.text)), "a gift was not docketed with who gave it");
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
  check(R.giveCrates(ctx, "you", out, "plate", 2) === null, "a gift was refused the next week");
  return `Gifts: ${R.GIFT_WEEK} crates a week outside the crew, refused to a crew-mate and past the limit, docketed`;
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
for (const f of [orderOfCall, dock, favours, stamps, gifts, stocktake]) console.log(f());
if (failures.length) { console.log(`FAILED: ${failures.length}`); for (const f of failures.slice(0, 20)) console.log("  " + f); process.exit(1); }
console.log("ok");
