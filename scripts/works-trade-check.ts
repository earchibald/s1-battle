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
 * and enters a favour when asked for one; the stocktake stands three shifts. The crew shares the carrying: a fed line's
 * dock stands full under one whistle in ten wherever the crew-mates' sheets reach the whistles, and never oftener than
 * the whistles they do not reach. A box left open, lamp lit, works the crew's dock at 8 or more before the Company's waybill, and with the person's boxes open the fed line never stands full. An understudy sends a hold unasked toward a pinned want only at regard 2 or more, once
 * a week, inside the gift limits, docketed as a slip's answer is; a slip's crates are one deed, recorded once; a favour
 * paid and gone red are deeds; regard leans the favour call and the weight on a want. Prints what the Company's tickets pay.
 *
 *   npx tsx scripts/works-trade-check.ts [--seed N] [--people N]
 */
import { World, newWorld } from "../works/core/world";
import { GOODS, HOLD, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type Good, type WorldState } from "../works/core/types";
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
function era(n: number): { perWeek: number; tickets: number; wants: number; filled: number; carts: number; favours: number; paid: number; gifts: number; supply: string[] } {
  const w = mk(n), ctx: Ctx = w.ctx, st = w.state, s = () => R.slice(ctx);
  let filled = 0, wants = 0, credits = 0, tickets = 0, maxOwe = 0, maxHeld = 0;
  const seenWants = new Set<string>(), supply: string[] = [];
  ctx.on(EV.wantFilled, () => { filled++; });
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    if (st.clock.shift === SHIFTS_PER_WEEK) holdOut(st);
    // R1c: every good a cost asks for is gettable by a posting. At weeks 1, 3 and 6, for each of the seven goods, a
    // posting open to the person puts a hold of it in the store. Beside it, what the old supply reached: a hold of feed
    // or a crew dock's crates came home, and nothing else; the gate's stock is printed for the record.
    if ([0, 2, 5].map((k) => k * SHIFTS_PER_WEEK).includes(st.clock.shift)) {
      const at = ctx.now() + 1, wk = st.clock.shift / SHIFTS_PER_WEEK + 1;
      // Keeper four, R8: the gate sells grit and coolant only for a hold home. Every good still comes home: by a posting
      // (the gate, the crew's dock, a Company dock at the call) or by a want posted for a hold home, which takes no box,
      // and which a neighbour carries or the Company's carters bring.
      const byPost = GOODS.filter((g) => R.homeOffers(ctx, "you", at, g).some((o) => o.posting.data?.to === "store"));
      const gateSold = GOODS.filter((g) => R.homeOffers(ctx, "you", at, g).some((o) => o.posting.data?.from === "gate"));
      check(gateSold.every((g) => g === "grit" || g === "coolant") && gateSold.length === 2, `${n} people, week ${wk}: the gate sells home ${gateSold.join(", ")} (wants grit and coolant only)`);
      // The whole board's caption under the gate names the goods it sells a resident, and no other.
      const said = R.gateWords();
      check(gateSold.every((g) => said.includes(g)) && !/every good/.test(said) && GOODS.filter((g) => !gateSold.includes(g)).every((g) => !new RegExp(`\\b${g}\\b`).test(said)), `the gate's caption says what it sells: ${said}`);
      const priced = GOODS.filter((g) => R.homeWantPrice(ctx, "you", g) > 0);
      check(priced.length === GOODS.length, `${n} people, week ${wk}: a want for a hold home cannot be priced for ${GOODS.filter((g) => !priced.includes(g)).join(", ")}`);
      const old = GOODS.filter((g) => !st.lines.some((l) => l.good === g && l.holder === st.player.crewId));
      supply.push(`week ${wk}: ${byPost.length} of 7 goods by a posting home (${byPost.join(", ")}), every good by a want (tool steel ${R.homeWantPrice(ctx, "you", "toolsteel")} cr); the crew's docks alone carried home none of ${old.join(", ")}; the gate held ${GOODS.map((g) => `${s().gate[g] ?? 0} ${g}`).join(", ")}`);
    }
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
  return { perWeek: Math.round(credits / Math.max(1, tickets) * SHIFTS_PER_WEEK), tickets, wants, filled, carts: sl.carts.length, favours: sl.favours.length, paid: sl.favours.filter((f) => f.paid).length, gifts: sl.gifts.length, supply };
}

// ---------------------------------------------------------------- R7 (i): no feed for a line whose dock is full and stopped
function feedFull(): string {
  const w = mk(), ctx = w.ctx, st = w.state, s = R.slice(ctx);
  holdOut(st);
  for (let i = 0; i < 3; i++) w.soundWhistle();
  for (const at of ctx.boxes()) for (const r of st.residents) ctx.unpost(r.id, at);
  const l = st.lines.find((x) => x.holder === "crew0" && R.RECIPE[x.good].length)!, ls = s.lines[l.id]!;
  for (const g of R.RECIPE[l.good]) ls.bin[g] = 0;
  ls.dock = R.DOCK_CAP;
  const feeds = () => R.crewOffers(ctx, "you").filter((o) => o.posting.data?.to === `bin:${l.id}`);
  check(feeds().length === 0, `a feed was offered for ${l.id}, whose dock is full and stopped: ${feeds()[0]?.text}`);
  const carry = R.crewOffers(ctx, "you").find((o) => o.posting.label.startsWith(`${l.id} dock`));
  check(!!carry && /full: the line has stopped/.test(carry.text), `the full ${l.id} dock was not offered to be carried off: ${carry?.text}`);
  // With a carry off that dock posted in the first box, the second box's offers may feed it: the dock will have room.
  if (carry) R.postOffer(ctx, "you", ctx.boxes()[0]!, carry);
  const fed2 = R.crewOffers(ctx, "you", ctx.boxes()[1]).filter((o) => o.posting.data?.to === `bin:${l.id}`);
  check(fed2.length > 0, `with the full dock's carry posted in box 1, box 2 was not offered feed for ${l.id}`);
  return `Feed: none offered for ${l.id} while its dock stood full and stopped ("${carry?.text}"); with a carry posted in the first box the second offers "${fed2[0]?.text ?? "none"}"`;
}

// ---------------------------------------------------------------- R7 (ii): the second and third boxes take account of the first
function laterBoxes(): string {
  const w = mk(), ctx = w.ctx, st = w.state, s = R.slice(ctx);
  holdOut(st);
  for (let i = 0; i < 3; i++) w.soundWhistle();
  for (const at of ctx.boxes()) for (const r of st.residents) ctx.unpost(r.id, at);
  const [b1, b2, b3] = ctx.boxes() as [number, number, number];
  // One hold on a crew dock, the bins full so that nothing else of the crew's is pressing.
  for (const l of st.lines.filter((x) => x.holder === "crew0")) { const ls = s.lines[l.id]!; ls.dock = 0; for (const g of R.RECIPE[l.good]) ls.bin[g] = R.BIN_CAP; }
  const l = st.lines.find((x) => x.holder === "crew0")!;
  s.lines[l.id]!.dock = HOLD;
  const carry = R.crewOffers(ctx, "you", b1).find((o) => o.posting.data?.from === `dock:${l.id}`);
  check(!!carry, `one hold on the ${l.id} dock was not offered for box 1`);
  if (carry) check(R.postOffer(ctx, "you", b1, carry).ok, "the dock carry could not be posted in box 1");
  const again = R.crewOffers(ctx, "you", b2).filter((o) => o.posting.data?.from === `dock:${l.id}`);
  check(again.length === 0, `box 2 offered a carry off the ${l.id} dock that box 1's posting has emptied: ${again[0]?.text}`);
  check(!R.homeOffers(ctx, "you", b2, l.good).some((o) => o.posting.data?.from === `dock:${l.id}`), "box 2 offered the emptied dock's crates home");
  // A Company waybill posted in box 2 is not offered for box 3; the sheet's own call (no box named) offers for box 3.
  const co2 = R.threeOffers(ctx, "you").company!;
  check(R.postOffer(ctx, "you", b2, co2).ok, "the Company's offer could not be posted in box 2");
  const co3 = R.threeOffers(ctx, "you").company;
  // Gate carriage is always open, so it may stand for box 3 as for box 2; a waybill may not.
  check(!!co3 && (co3.posting.ref !== co2.posting.ref || co2.posting.ref === "gate"), `box 3's Company offer repeated box 2's posting: ${co3?.text}`);
  // A feed from the store posted in box 1 leaves the store short for box 3: its feed comes from elsewhere, or not at all.
  const fl = st.lines.find((x) => x.holder === "crew0" && R.RECIPE[x.good].length)!, fg = R.RECIPE[fl.good][0]!;
  s.lines[fl.id]!.bin[fg] = 0;
  if (ctx.held("you", fg) > 0) ctx.unstock("you", fg, ctx.held("you", fg));
  ctx.stock("you", fg, HOLD);
  ctx.unpost("you", b1);
  const f1 = R.crewOffers(ctx, "you", b1).find((o) => o.posting.data?.to === `bin:${fl.id}`);
  check(f1?.posting.data?.from === "store", `the feed for ${fl.id} with ${HOLD} ${fg} in store did not come from the store: ${f1?.text}`);
  if (f1) R.postOffer(ctx, "you", b1, f1);
  const f3 = R.crewOffers(ctx, "you", b3).find((o) => o.posting.data?.to === `bin:${fl.id}`);
  check(!f3 || f3.posting.data?.from !== "store", `box 3 offered to feed ${fl.id} from a store box 1 has emptied: ${f3?.text}`);
  // A neighbour's want posted is not offered again.
  const want = R.neighbourOffers(ctx, "you", b3).find((o) => o.posting.kind === "want");
  if (want) {
    ctx.unpost("you", b2);
    R.postOffer(ctx, "you", b2, want);
    check(!R.neighbourOffers(ctx, "you", b3).some((o) => o.posting.ref === want.posting.ref), "a want already posted was offered again");
  }
  return `Later boxes: box 1 carried the ${l.id} dock's one hold and box 2 was offered no carry off it; box 2 took "${co2.text}" and box 3 was offered "${co3?.text}"${want ? "; a want posted was not offered again" : ""}`;
}

// ---------------------------------------------------------------- R7 (iii): a job gone never falls back to more than it printed
function fallbackCap(): string {
  const w = mk(), ctx = w.ctx, st = w.state, s = R.slice(ctx);
  for (let i = 0; i < 4; i++) w.soundWhistle();
  const at = ctx.now() + 1;
  for (const r of st.residents) ctx.unpost(r.id, at);
  // A Company bin with one hold in it prints one waybill, not short; another bin standing empty prints dearer short ones.
  // The first is posted, and its bin filled before its whistle (staged).
  const cos = st.lines.filter((x) => x.holder === null && R.RECIPE[x.good].length === 1);
  const a = cos[0]!, b = cos[1]!, ga = R.RECIPE[a.good][0]!, gb = R.RECIPE[b.good][0]!;
  s.lines[a.id]!.bin[ga] = HOLD; s.lines[b.id]!.bin[gb] = 0;
  const low = R.companyOffers(ctx, "you", at).find((o) => o.posting.ref === `bin:${a.id}:${ga}`)!;
  const top = R.companyTickets(ctx).reduce((m, t) => Math.max(m, t.pay), 0);
  check(R.postOffer(ctx, "you", at, low).ok, "the low waybill could not be posted");
  const [, lineId, g] = String(low.posting.ref).split(":");
  s.lines[lineId!]!.bin[g as Good] = R.BIN_CAP;
  w.soundWhistle();
  const d = s.done.find((x) => x.who === "you");
  check(!!d && d.net <= Math.max(low.pay, R.GATE_CARRIAGE), `a gone waybill printed at ${low.pay} cr fell back to ${d?.net} cr (${d?.note})`);
  check(top > low.pay, `the staging left no dearer waybill to fall back to (${top} against ${low.pay})`);
  // A hold home whose dock a crew-mate emptied: at most what it printed (the crates at the gate's price).
  const w2 = mk(), c2 = w2.ctx, s2 = w2.state, t2 = R.slice(c2);
  holdOut(s2);
  for (let i = 0; i < 3; i++) w2.soundWhistle();
  const at2 = c2.now() + 1;
  for (const r of s2.residents) c2.unpost(r.id, at2);
  const line = s2.lines.find((x) => x.holder === "crew0")!;
  t2.lines[line.id]!.dock = 3 * HOLD;
  const home = R.homeOffers(c2, "you", at2, line.good).find((o) => o.posting.data?.from === `dock:${line.id}`)!;
  check(R.postOffer(c2, "you", at2, home).ok, "a hold home off the crew's dock could not be posted");
  const printed = Number(c2.posting("you", at2)?.data?.pay);
  // Emptied, and its bins too, so that the shift's one crate unfed leaves less than a hold.
  t2.lines[line.id]!.dock = 0;
  for (const g of R.RECIPE[line.good]) t2.lines[line.id]!.bin[g] = 0;
  w2.soundWhistle();
  const d2 = t2.done.find((x) => x.who === "you");
  check(!!d2 && Number.isFinite(printed) && d2.net <= Math.max(printed, R.GATE_CARRIAGE), `a hold home printed at ${printed} cr fell back to ${d2?.net} cr`);
  return `Fallback: a waybill printed at ${low.pay} cr whose bin filled took ${d?.net} cr (${d?.note}) with ${top} cr on the board; a hold home printed at ${printed} cr whose dock was emptied took ${d2?.net} cr`;
}

// ---------------------------------------------------------------- R4: PASSED says only what came of a passed offer
function passed(): string {
  const w = mk(), ctx = w.ctx, st = w.state, s = R.slice(ctx);
  holdOut(st);
  for (let i = 0; i < 3; i++) w.soundWhistle();
  const at = ctx.now() + 1;
  // A feed passed: the bin stands empty after the whistle.
  const l = st.lines.find((x) => x.holder === "crew0" && R.RECIPE[x.good].length)!;
  for (const g of R.RECIPE[l.good]) s.lines[l.id]!.bin[g] = 0;
  s.lines[l.id]!.dock = 0;
  for (const r of st.residents) ctx.unpost(r.id, at);
  // A neighbour's want that lapses at this whistle.
  const theirs = st.lines.find((x) => x.holder && x.holder !== "crew0" && R.RECIPE[x.good].length)!;
  const wid = "wtest";
  s.wants.push({ id: wid, by: theirs.holder!, lineId: theirs.id, good: R.RECIPE[theirs.good][0]!, qty: HOLD, got: 0, price: 60, favour: false, posted: st.clock.shift, until: st.clock.shift + 1 });
  const company = R.companyOffers(ctx, "you", at)[0]!;
  // A sale off a full dock passed, and nobody else carried: the line stopped.
  const full = st.lines.find((x) => x.holder === "crew0" && x.id !== l.id)!;
  s.lines[full.id]!.dock = R.DOCK_CAP;
  // The person posts gate carriage instead, and the crew-mates' lamps are out at the whistle: a box left open with a lamp
  // lit works the crew's dock when it stands at the call, so nobody else carried only when nobody else's box was open.
  R.postOffer(ctx, "you", at, R.companyOffers(ctx, "you", at).at(-1)!);
  const lit0 = ctx.lampLit.bind(ctx);
  ctx.lampLit = (who: string) => (who !== "you" && R.crewOf(ctx, who) === "crew0" ? false : lit0(who));
  w.soundWhistle();
  ctx.lampLit = lit0;
  const stopped = R.passedConsequence(ctx, "you", at, "crew", `dock:${full.id}`);
  check(!!stopped && /stopped/.test(stopped), `a passed carry off a full dock said nothing: ${stopped}`);
  const feed = R.passedConsequence(ctx, "you", at, "crew", l.id);
  const lapsed = R.passedConsequence(ctx, "you", at, "want", wid);
  const co = R.passedConsequence(ctx, "you", at, "company", String(company.posting.ref));
  check(!!feed && /Nobody fed/.test(feed), `a passed feed whose bin stayed empty said nothing: ${feed}`);
  check(!!lapsed && /lapsed unfilled/.test(lapsed), `a passed want that lapsed said nothing: ${lapsed}`);
  check(co === null, `a passed Company waybill printed a line: ${co}`);
  // Fed by somebody else meanwhile: nothing came of passing it.
  for (const g of R.RECIPE[l.good]) s.lines[l.id]!.bin[g] = R.BIN_CAP;
  check(R.passedConsequence(ctx, "you", at, "crew", l.id) === null, "a passed feed printed a line though the bin was full");
  return `PASSED: "${feed}" "${stopped}" "${lapsed}" A waybill passed prints nothing.`;
}

// ---------------------------------------------------------------- understudies carry home for their pins, by temperament
function pins(): string {
  const w = mk(), ctx = w.ctx, st = w.state;
  const tempers: Record<string, string[]> = {};
  for (const r of st.residents) if (!r.isPlayer) { (tempers[r.temper ?? "steady"] ??= []).push(r.id); st.flags[`pin.${r.id}`] = "test.shed"; }
  ctx.wants = (who: string) => [{ id: "test.shed", title: "A shed", needs: [{ of: "crates", good: "toolsteel", have: ctx.held(who, "toolsteel"), need: ctx.held(who, "toolsteel") + 4 }] }];
  const homes: Record<string, number> = {}, looked: Record<string, number> = {};
  const days = 2 * 7;
  for (let i = 0; i < days * 3; i++) {
    for (const r of st.residents) if (!r.isPlayer) { if (ctx.held(r.id, "toolsteel") > 0) ctx.unstock(r.id, "toolsteel", ctx.held(r.id, "toolsteel")); if (ctx.present(r.id)) looked[r.id] = (looked[r.id] ?? 0) + 1; }
    // Each box is counted once, at the whistle that settles it.
    for (const { who, p } of ctx.postingsAt(ctx.now() + 1, "trade")) if (p.kind === "crew" && String(p.ref).startsWith("home:") && p.data?.good === "toolsteel") homes[who] = (homes[who] ?? 0) + 1;
    // R8: a want posted for a hold home is the other way an understudy brings crates home for its pin.
    const had = new Set(R.slice(ctx).wants.map((x) => x.id));
    w.soundWhistle();
    for (const x of R.slice(ctx).wants) if (!had.has(x.id) && x.home && x.who && x.good === "toolsteel") homes[x.who] = (homes[x.who] ?? 0) + 1;
  }
  const rate = (t: string) => (tempers[t] ?? []).reduce((a, id) => a + (homes[id] ?? 0), 0) / Math.max(1, (tempers[t] ?? []).length) / days * 7;
  const keen = rate("keen"), steady = rate("steady"), weekly = rate("weekly");
  if (tempers.keen?.length) check(keen >= 3, `a keen understudy carried home for its pin ${keen.toFixed(1)} times a week (wants most days)`);
  if (tempers.weekly?.length) check(weekly <= 1.5, `a weekly understudy carried home for its pin ${weekly.toFixed(1)} times a week (wants seldom)`);
  if (tempers.keen?.length && tempers.weekly?.length) check(keen > 2 * weekly, `keen ${keen.toFixed(1)} against weekly ${weekly.toFixed(1)} holds home a week`);
  return `Pins: understudies whose pin wants tool steel carried a hold home for it ${keen.toFixed(1)} (keen), ${steady.toFixed(1)} (steady), ${weekly.toFixed(1)} (weekly) times a week`;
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
  // Every other resident's box at that whistle is cleared and their lamps put out, so nobody else contends (R9: an open
  // box with a lit lamp is worked on the Company's waybill at the call).
  for (const r of st.residents) if (r.id !== a && r.id !== b) ctx.unpost(r.id, at);
  const p: R.Offer = R.companyOffers(ctx).find((o) => o.posting.ref === t.key)!;
  check(R.postOffer(ctx, a, at, p).ok && R.postOffer(ctx, b, at, p).ok, "two residents could not post the same ticket");
  const lit = ctx.lampLit.bind(ctx);
  ctx.lampLit = (who: string) => (who === a || who === b ? lit(who) : false);
  w.soundWhistle();
  ctx.lampLit = lit;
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
  // Boxes of the crew's left open with lamps lit work the dock when it stands at the call; those carries are not the mate's.
  const opened = R.slice(ctx).done.filter((x) => R.wasOpen(x) && x.label.includes("7-A dock")).length;
  check(!!d && d.kind === "company" && !d.label.includes("7-A dock") && R.slice(ctx).lines["7-A"]!.dock >= d0 - HOLD * opened, `the away mate's crew posting carried from the dock: ${d?.label}`);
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
  const lit = ctx.lampLit.bind(ctx);
  ctx.lampLit = (who: string) => (two.includes(who) ? lit(who) : false);
  w.soundWhistle();
  ctx.lampLit = lit;
  const d = R.slice(ctx).done.find((x) => x.who === two[1]);
  check(!!d && d.net >= R.GATE_CARRIAGE && /best waybill left/.test(d.note ?? ""), `the second name on a single ticket was not paid the best ticket left: ${d?.label} ${d?.net} ${d?.note}`);
  check(!!d && d.net <= p.pay, `the second name on a single ticket printed at ${p.pay} cr was paid ${d?.net} cr, more than the job it replaced`);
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
  check(g.length === 3 && g.every((x) => x.from === "you") && st.notices.filter((n) => /^Given: .* ledger/.test(n.text)).length === 3, "a gift was not docketed with who gave it");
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

// ---------------------------------------------------------------- the crew shares the carrying
/**
 * The person's crew holds one fed line (its bins kept full by script) and the person never carries; the town's call on
 * every hand's box is staged as a scheme and a train always short, so that town shares press on every box as they do
 * with the town in play. Over weeks 2 to 4, the share of whistles at which the line's dock stood full. Before this rule
 * (town staged the same way, trade alone): 24 people 0.76, 0.38, 0.62 and 6 people 0.89, 0.57, 0.86 for seeds 1961, 7,
 * 42. With every system in play and no staging, before: 24 people 0.65, 0.29, 0.14; 6 people 0.83, 0.68, 0.84.
 *
 * A crew-mate's sheet reaches the three whistles after it looks in, and a fed line makes a hold a whistle, so the dock
 * can be kept clear only at whistles some crew-mate's sheet reaches. Where the sheets reach nine whistles in ten or more
 * the dock stands full under one whistle in ten; everywhere it stands full no oftener than the whistles no sheet reached.
 */
function dockShare(): string {
  const out: string[] = [];
  for (const n of [24, 6]) for (const sd of [1961, 7, 42]) {
    const w = new World(newWorld(sd, "you", n)); w.use([trade]);
    const ctx = w.ctx, st = w.state;
    const l = st.lines.find((x) => x.district === R.homeDistrict(st, "crew0"))!;
    l.holder = "crew0"; l.heldSince = 0;
    const mates = ctx.crew("crew0")!.members.filter((m) => m !== "you");
    let full = 0, whistles = 0, reached = 0;
    for (let i = 0; i < 4 * SHIFTS_PER_WEEK; i++) {
      st.places.town = { schemes: [{ cut: { share: 2 }, rows: [{ slots: Array.from({ length: 40 }, () => ({ g: "coolant", by: null })) }] }],
        orders: [{ id: "o1", leaves: st.clock.shift + 30, share: 2, goods: [{ g: "grit", need: 40, loaded: 0 }] }] };
      const ls = R.slice(ctx).lines[l.id]!;
      for (const g of R.RECIPE[l.good]) ls.bin[g] = R.BIN_CAP;
      for (const at of ctx.boxes()) ctx.unpost("you", at);
      if (st.clock.shift >= SHIFTS_PER_WEEK) {
        whistles++;
        if (ls.dock >= R.DOCK_CAP) full++;
        if (mates.some((m) => [1, 2, 3].some((k) => ctx.willLookIn(m, ctx.now() - k)))) reached++;
      }
      w.soundWhistle();
    }
    const share = full / whistles;
    if (reached >= 0.9 * whistles) check(share < 0.1, `${n} people, seed ${sd}: the crew's fed line stood full at ${full} of ${whistles} whistles, its mates' sheets reaching ${reached}`);
    check(full <= whistles - reached, `${n} people, seed ${sd}: the dock stood full at ${full} whistles, more than the ${whistles - reached} no crew-mate's sheet reached`);
    out.push(`${n}/${sd} ${full} of ${whistles} (${share.toFixed(2)}), sheets reaching ${reached}`);
  }
  return `Crew dock: a fed line, the person never carrying, the town pressing; full at ${out.join("; ")}`;
}
/**
 * A box left open works the crew's own dock before the Company's waybill when the dock stands at CREW_DOCK_CALL or more
 * and no member has a carry off it posted (one such carry a dock a whistle, a second while CREW_DOCK_SECOND would be
 * left). Staged as above, but the person leaves every box open with the lamp lit. Over weeks 2 to 4, before this rule:
 * 6 people 17, 0, 21 and 24 people 0, 0, 8 whistles full of 63 for seeds 1961, 7, 42 (27, 0, 33 and 0, 0, 13 in 100); with
 * every system in play and the home line held, 6 people 44, 0, 22 in 100. After it, none of 63 at either size or seed,
 * with every system in play too. Below the call nothing changes: an open box takes the Company's waybill.
 */
function openDockShare(): string {
  const out: string[] = [];
  let said = "";
  for (const n of [6, 24]) for (const sd of [1961, 7, 42]) {
    const w = new World(newWorld(sd, "you", n)); w.use([trade]);
    const ctx = w.ctx, st = w.state;
    const l = st.lines.find((x) => x.district === R.homeDistrict(st, "crew0"))!;
    l.holder = "crew0"; l.heldSince = 0;
    let full = 0, whistles = 0, carried = 0, mine = 0, maxAt = 0;
    for (let i = 0; i < 4 * SHIFTS_PER_WEEK; i++) {
      st.places.town = { schemes: [{ cut: { share: 2 }, rows: [{ slots: Array.from({ length: 40 }, () => ({ g: "coolant", by: null })) }] }],
        orders: [{ id: "o1", leaves: st.clock.shift + 30, share: 2, goods: [{ g: "grit", need: 40, loaded: 0 }] }] };
      const ls = R.slice(ctx).lines[l.id]!;
      for (const g of R.RECIPE[l.good]) ls.bin[g] = R.BIN_CAP;
      for (const at of ctx.boxes()) ctx.unpost("you", at);
      ctx.seen("you");
      if (st.clock.shift >= SHIFTS_PER_WEEK) { whistles++; if (ls.dock >= R.DOCK_CAP) full++; }
      const stood = ls.dock;
      w.soundWhistle();
      const done = R.slice(ctx).done.filter((d) => (d.note ?? "").startsWith(R.OPEN_DOCK_NOTE));
      carried += done.length;
      // Only a dock at the call is worked: it stood at 8 or more once the line had made, and a second open box carried only
      // while two holds stood after the first (so the dock is never taken under a hold by them).
      if (done.length) check(stood + R.OUT_FED >= R.CREW_DOCK_CALL && ls.dock >= HOLD - 1, `${n}/${sd}: open boxes carried ${done.length} holds off a dock that stood at ${stood} before the whistle and ${ls.dock} after`);
      maxAt = Math.max(maxAt, done.length);
      const me = done.find((d) => d.who === "you");
      if (me) {
        mine++;
        check(R.wasOpen(me) && /^took a hold of \w[\w ]* off the crew's [\w-]+ dock and (sold it at the (gate|[\w-]+ bin)|put it in the crew's [\w-]+ bin, feeding it)/.test(me.label), `the person's open box on the dock read "${me.label}" (${me.note})`);
        const told = st.notices.find((x) => x.text.startsWith(`${st.player.bot.name} took a hold`) && x.text.includes(me.note!));
        check(!!told && told.cause === "The Company" && !/[!—–·]| - /.test(told.text), `the person's open box on the dock was not told plainly: ${told?.text}`);
        if (!said && told) said = told.text;
      }
      // Below the call an open box of the person's still takes the Company's waybill.
      const mineAll = R.slice(ctx).done.find((d) => d.who === "you");
      if (stood < R.CREW_DOCK_CALL - R.OUT_FED && mineAll) check(mineAll.kind === "company", `${n}/${sd}: the dock stood at ${stood} before the whistle and the person's open box did not take the Company's waybill: ${mineAll.label}`);
    }
    check(full === 0, `${n} people, seed ${sd}: with every box of the person's open and the lamp lit, the crew's fed line stood full at ${full} of ${whistles} whistles`);
    out.push(`${n}/${sd} ${full} of ${whistles}, ${carried} holds off it by open boxes (the person's ${mine}, at most ${maxAt} a whistle)`);
  }
  check(!!said, "the person's open box never worked the crew's dock");
  return `Open boxes on the crew's dock: the person's boxes open, lamp lit; full at ${out.join("; ")}. "${said}"`;
}

/**
 * Chalk on the dock (the depth report's sixth rule). The crew's home line is chalked with each mark in turn, the person's
 * boxes open and lamp lit, its bins kept full and a second crew line that eats its good kept short, for two weeks. Every
 * hold that comes off the dock by a box left open or an understudy's carry goes where the chalk says: FEED into the crew's
 * bin, SELL to the gate or a Company bin, HOME FOR THE TOWN home as the town's crates; under LEAVE nothing comes off and
 * the dock fills.
 */
function chalked(): string {
  const out: string[] = [];
  for (const mark of R.CHALKS) {
    let offs = 0, wrong = 0, fell = 0, town = 0, fullAt = 0, ex = "";
    for (const [n, sd] of [[6, 1961], [24, 7]] as const) {
      const w = new World(newWorld(sd, "you", n)); w.use([trade]);
      const ctx = w.ctx, st = w.state;
      const l = st.lines.find((x) => x.district === R.homeDistrict(st, "crew0"))!;
      l.holder = "crew0"; l.heldSince = 0;
      const eater = st.lines.find((x) => x.id !== l.id && R.RECIPE[x.good].includes(l.good))!;
      eater.holder = "crew0"; eater.heldSince = 0;
      st.flags[`chalk.${l.id}`] = `${mark}|crew0|you|0`;
      const town0 = () => st.residents.reduce((x, r) => x + R.townHeld(ctx, r.id, l.good), 0);
      for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) {
        const ls = R.slice(ctx).lines[l.id]!;
        for (const g of R.RECIPE[l.good]) ls.bin[g] = R.BIN_CAP;
        R.slice(ctx).lines[eater.id]!.bin[l.good] = 0;
        for (const at of ctx.boxes()) ctx.unpost("you", at);
        ctx.seen("you");
        const t0 = town0();
        w.soundWhistle();
        if (ls.dock >= R.DOCK_CAP) fullAt++;
        town += town0() - t0;
        // The trade slice's `done` is the whistle just sounded.
        for (const d of R.slice(ctx).done) {
          // A box left open: "took a hold of plate off the crew's 7-A dock and sold it at the gate"; an understudy's carry:
          // "carried 2 plate from the 7-A dock to the 12-A bin".
          if (!d.label.includes(`off the crew's ${l.id} dock`) && !d.label.includes(`from the ${l.id} dock`)) continue;
          offs++;
          const to = d.label.match(/(?:dock to|sold it at|put it in) (?:the crew's )?(.*?)(?:,|$)/)?.[1] ?? "";
          const bin = to.match(/^the ([\w-]+) bin|^([\w-]+) bin/), binLine = bin ? st.lines.find((x) => x.id === (bin[1] ?? bin[2])) : null;
          const sold = /^the gate/.test(to) || (!!binLine && binLine.holder !== "crew0");
          const ok = mark === "feed" ? binLine?.id === eater.id : mark === "sell" ? sold : mark === "town" ? /store|home/.test(to) : false;
          // FEED with the crew's bin full, and HOME FOR THE TOWN with the carrier's store full, sell instead.
          if (!ok && sold && mark !== "sell") fell++;
          else if (!ok) { wrong++; if (!ex) ex = d.label; }
        }
      }
    }
    if (mark === "leave") {
      check(offs === 0, `under LEAVE nothing comes off the dock by a box or an understudy (${offs}: ${ex})`);
      check(fullAt > 0, "under LEAVE the dock fills and the line stops");
    } else {
      check(offs > 0, `${mark}: holds come off the dock (${offs})`);
      check(wrong === 0, `${mark}: every hold off the dock goes where the chalk says, or is sold where it has no room (${wrong} of ${offs} did not: ${ex})`);
      check(fell <= 0.25 * offs, `${mark}: most holds go where the chalk says, not to the sale it falls back on (${fell} of ${offs} sold)`);
    }
    if (mark === "town") check(town > 0, `HOME FOR THE TOWN: the crates carried home are the town's (${town})`);
    out.push(`${R.CHALK_LABEL[mark]} ${offs} off${fell ? ` (${fell} sold, no room)` : ""}${mark === "leave" ? `, full at ${fullAt} whistles` : ""}${mark === "town" ? `, ${town} crates the town's` : ""}`);
  }
  return `Chalk on the dock, two weeks each, 6 and 24 people: ${out.join("; ")}`;
}

// ---------------------------------------------------------------- unasked help, deeds and regard
/** A world whose residents' pins are read from `pins` (who: good short of), the attic standing for each. */
function pinned(pins: Record<string, Good>): World {
  const w = mk(), ctx = w.ctx, st = w.state;
  for (const who of Object.keys(pins)) st.flags[`pin.${who}`] = "test.attic";
  ctx.wants = (who: string) => pins[who] ? [{ id: "test.attic", title: "The attic", needs: [{ of: "crates", good: pins[who]!, have: ctx.held(who, pins[who]!), need: ctx.held(who, pins[who]!) + 8 }] }] : [];
  return w;
}
function unasked(): string {
  const run = (giver: (w: World) => string, deeds: number, weeks = 4) => {
    const w = pinned({ you: "plate" }), ctx = w.ctx, st = w.state;
    const g = giver(w);
    if (deeds) ctx.did("you", g, deeds, "carried 2 grit home on a want");
    let holds = 0;
    for (let i = 0; i < weeks * SHIFTS_PER_WEEK; i++) {
      // The giver named holds plate to spare, and nobody else.
      if (ctx.held(g, "plate") < 10) ctx.stock(g, "plate", 10 - ctx.held(g, "plate"));
      w.soundWhistle();
      holds += R.slice(ctx).gifts.filter((x) => x.at === ctx.now() && x.to === "you" && x.from === g).length;
      check(R.givenThisWeek(ctx, g) <= R.GIFT_WEEK, `${g} gave ${R.givenThisWeek(ctx, g)} crates outside the crew in a week`);
    }
    const weekly = R.slice(ctx).gifts.filter((x) => x.from === g && x.to === "you");
    const perWeek: Record<number, number> = {};
    for (const x of weekly) perWeek[x.week] = (perWeek[x.week] ?? 0) + 1;
    check(Object.values(perWeek).every((k) => k <= 1), `${g} sent more than one hold unasked in a week`);
    return { holds, regard: ctx.regard(g, "you"), notice: st.notices.find((x) => / sent you 2 plate for the attic\./.test(x.text))?.text, w, g };
  };
  const out: string[] = [];
  // A crew-mate and a neighbour outside the crew who each look in most days.
  const often = (w: World, crew: string) => w.state.residents.find((r) => r.crewId === crew && !r.isPlayer && r.temper !== "weekly")!.id;
  const mateOf = (w: World) => often(w, "crew0"), outsider = (w: World) => often(w, "crew1");
  const base = run(mateOf, 0), warm = run(mateOf, 4), cold = run(outsider, 1.5), told = run(outsider, 4);
  check(warm.holds >= 1, `a crew-mate the person has done ${4} holds of good for sent nothing unasked in four weeks`);
  check(cold.holds === 0, `a resident at regard ${cold.regard} sent ${cold.holds} holds unasked`);
  check(told.holds >= 1, "a resident outside the crew the person has helped sent nothing unasked in four weeks");
  check(!!warm.notice && /^\w+ sent you 2 plate for the attic\./.test(warm.notice), `the unasked gift's docket did not read as a slip's answer: ${warm.notice}`);
  // The gift limit outside the crew holds for an unasked gift: a giver who has given three holds outside the crew this
  // week sends nothing more.
  {
    const w = pinned({ you: "plate" }), ctx = w.ctx, st = w.state, g = outsider(w);
    ctx.did("you", g, 6, "test");
    ctx.stock(g, "plate", 20);
    const third = st.residents.find((r) => r.crewId !== "crew0" && r.id !== g)!.id;
    check(R.giveCrates(ctx, g, third, "plate", R.GIFT_WEEK) === null, "a giver could not give its week's crates outside the crew");
    ctx.present = (who: string) => who === g;
    for (let i = 0; i < 2; i++) R.giveUnasked(ctx);
    check(ctx.held("you", "plate") === 0, `a giver past the week's limit outside the crew sent ${ctx.held("you", "plate")} plate unasked`);
  }
  // Between understudies too: two in three pinned short of grit; the third holds plate to spare for a fortnight, then grit.
  {
    const pins: Record<string, Good> = {};
    const giver = (id: string) => Number(id.slice(1)) % 3 === 0;
    for (const r of mk().state.residents) if (!r.isPlayer && !giver(r.id)) pins[r.id] = "grit";
    const w = pinned(pins), ctx = w.ctx, st = w.state;
    const spell = (g: Good) => {
      let n = 0;
      for (let i = 0; i < 2 * SHIFTS_PER_WEEK; i++) {
        for (const r of st.residents) if (!r.isPlayer && giver(r.id) && ctx.held(r.id, g) < 6) ctx.stock(r.id, g, 6 - ctx.held(r.id, g));
        w.soundWhistle();
        n += R.slice(ctx).gifts.filter((x) => x.at === ctx.now() && x.from !== "you" && x.to !== "you").length;
      }
      return n;
    };
    // Plate is nobody's pin here, so none moves: an unasked hold goes only toward a want short of that good.
    const plate = spell("plate");
    check(plate === 0, `${plate} unasked holds went to residents whose pins want none of them`);
    const grit = spell("grit");
    check(grit >= 1, "no understudy sent another a hold of grit unasked, every pin short of it");
    out.push(`${grit} holds of grit went unasked between understudies in a fortnight, none of plate that no pin wanted`);
  }
  return `Unasked: in four weeks the person had ${base.holds} holds from a crew-mate at regard 2, ${warm.holds} from one at ${4 + 2} (now ${warm.regard}), ${told.holds} from an outsider at 4, ${cold.holds} from one at ${1.5}; ${out.join("; ")}. "${warm.notice}"`;
}
function deeds(): string {
  // A slip's crates: one deed, the giver's for the asker, recorded once (giveCrates is the only place that records it).
  const w = mk(), ctx = w.ctx, st = w.state;
  const giver = st.residents.find((r) => r.crewId !== "crew0")!.id;
  ctx.stock(giver, "plate", 6);
  st.places.goals = { nb: { slips: [{ id: "s1", text: "Crates wanted: 4 plate at the sidings by Friday, for nothing." }] } };
  const n = R.answerCrates(ctx, { id: "s1", who: giver, from: "you", ref: "crates:plate:4:sidings" });
  const why = ctx.betweenWhy(giver, "you");
  check(n === 4 && why.length === 1 && /sent 4 plate on a slip/.test(why[0]!.t) && why[0]!.w === 2, `a slip's crates were not recorded once as a deed of ${giver}'s: ${JSON.stringify(why)}`);
  check(ctx.regard("you", giver) === 2, `the person's regard for the slip's answerer is ${ctx.regard("you", giver)}, not 2`);
  // A favour paid, and one gone red.
  const w2 = mk(), c2 = w2.ctx, s2 = w2.state, t2 = R.slice(c2);
  holdOut(s2);
  c2.lampLit = () => true;
  const holder = s2.residents.find((r) => r.crewId === "crew1")!.id, debtor = s2.residents.find((r) => r.crewId === "crew0" && !r.isPlayer)!.id;
  const line = s2.lines.find((l) => l.holder === "crew1" && R.RECIPE[l.good].length)!;
  t2.lines[line.id]!.bin[R.RECIPE[line.good][0]!] = 0;
  t2.favours.push({ id: "fd1", owedBy: debtor, heldBy: holder, earned: "test", shift: 0, call: { service: "haul", due: s2.clock.shift + 9, at: 0, lineId: line.id, good: R.RECIPE[line.good][0]! } });
  s2.purses[debtor] = 500;
  const at = c2.now() + 1;
  for (const r of s2.residents) c2.unpost(r.id, at);
  c2.post(debtor, at, { kind: "want", by: "trade", label: "favour", ref: "fd1", data: { favour: "fd1" } });
  w2.soundWhistle();
  const paid = c2.betweenWhy(debtor, holder);
  check(!!t2.favours.find((f) => f.id === "fd1")?.paid && paid.some((x) => x.w === 2 && /paid a favour/.test(x.t)), `a favour paid was not recorded as a deed of 2: ${JSON.stringify(paid)}`);
  t2.favours.push({ id: "fd2", owedBy: holder, heldBy: debtor, earned: "test", shift: 0, call: { service: "haul", due: s2.clock.shift - 1, at: 0, lineId: line.id, good: R.RECIPE[line.good][0]! } });
  w2.soundWhistle();
  check(c2.betweenWhy(holder, debtor).some((x) => x.w === -2 && /red/.test(x.t)), "a favour gone red was not recorded against the holder");
  // Regard leans the call on a favour the other way, unchanged at 0, and the weight on carrying a want with it.
  const c3 = mk().ctx;
  const calls = [-3, 0, 2, 8].map((g) => { c3.regard = () => g; return R.callChance(c3, "a", "b"); });
  check(calls[1] === R.FAVOUR_CALL && calls.every((x, i) => i === 0 || x < calls[i - 1]!), `the favour call does not fall with regard, ${R.FAVOUR_CALL} at 0: ${calls.map((x) => x.toFixed(2)).join(", ")}`);
  const o: R.Offer = { asker: "neighbour", pay: 60, who: "rX", text: "", posting: { kind: "want", by: "trade", label: "want", ref: "w1" } };
  const ws = [-3, 0, 2, 8].map((g) => { c3.regard = () => g; return R.wantWeight(c3, "a", o); });
  check(ws[1] === 60 && ws.every((x, i) => i === 0 || x > ws[i - 1]!), `a want's weight does not rise with regard: ${ws.join(", ")}`);
  return `Deeds: a slip's 4 plate recorded once ("${why[0]?.t}", 2); a favour paid ("${paid[0]?.t}", 2) and gone red (-2); a favour called at ${calls.map((x) => x.toFixed(2)).join(", ")} for regard -3, 0, 2, 8; a want of 60 cr weighed ${ws.map((x) => x.toFixed(0)).join(", ")}`;
}

console.log(`Trade check, seed ${seed}, the trade system alone`);
for (const n of people === 24 ? [24, 6] : [people]) {
  const r = era(n);
  console.log(`${String(n).padStart(2)} people: the Company's tickets pay you ${r.perWeek} cr a week (${r.tickets} postings); wants ${r.wants} posted, ${r.filled} filled, ${r.carts} by the Company's carters in the last part of the era; favours ${r.favours} in the ledger, ${r.paid} paid`);
  for (const x of r.supply) console.log(`   ${x}`);
  // The band on a week of tickets is the economy check's, with every place in play; trade alone has no other work for anyone.
}
for (const f of [orderOfCall, ticketGone, dock, purses, favours, stamps, gifts, cratesAsk, stocktake, feedFull, laterBoxes, fallbackCap, passed, pins, dockShare, openDockShare, chalked, unasked, deeds]) console.log(f());
if (failures.length) { console.log(`FAILED: ${failures.length}`); for (const f of failures.slice(0, 20)) console.log("  " + f); process.exit(1); }
console.log("ok");
