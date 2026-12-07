/**
 * Headless check of the town under held shares (neighbours.md) and the posting (visit.md).
 *
 * - Idle eras at 3, 6, 12 and 24 people (the town and the Audit, the person doing nothing): schemes topped out, and at
 *   every whistle nobody has given more than two shares of a job in a week, a charter no more than two shares a week
 *   and a third of its fee in all, and no understudy has placed while away.
 * - A held share refused on Wednesday is accepted on Friday; a third share is refused.
 * - Footings after topping out go on the next scheme's roll under the layer's name; a scheme left unfinished is cut
 *   again on Monday; a town posting carries a hold home; a bond is repaid only when its scheme stands; the monument's
 *   list takes credits; the Stores hatch takes brass only and nothing in the town turns credits into brass.
 * - The standing orders give no more than the shares allowed. Meetings, the demo, and a week of every system.
 * - Credits and crates are conserved by the town's ledger at every whistle; state stays JSON.
 *
 *   npx tsx scripts/works-town-check.ts [--seed N] [--seeds 3]
 */
import { World, newWorld } from "../works/core/world";
import { EV, MOD } from "../works/core/keys";
import { GOODS, HOLD, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Good } from "../works/core/types";
import { town as townSystem } from "../works/places/town/index";
import { audit as auditSystem } from "../works/systems/audit/index";
import {
  available, badge, current, demo, docket, holdings, lend, openSlots, playerLoad, playerPlace, raiseCharter, subscribe, town, buyHatch,
  agenda, voteBylaw, orderOptions, giveOrder, buyWork, wallRoom, weekBook, footingsRoom, layFootings, footGoods, rollLines, postTown, giveMonument, layCourse,
  charterRoom, filledCount, slotCount, stillNeeds, released, schemeSize, cutTrain, openWeek, weekOpen, boutsOnGround,
  wants, fitRoom, roomsOf, gate, townOffer, WANT, clerkMayPick, clerkPick, whenIn, bylawStreets, bylawTieWords, onRunSold, shelfLabel, drawLeft, trainRoom, simVote,
} from "../works/places/town/rules";
import { COURSE_BILL, POSTING, ROOMS, ROOM_BY_KEY, SHARES, T } from "../works/places/town/model";

const args = process.argv.slice(2);
const seed0 = Number(args[args.indexOf("--seed") + 1]) || 1961;
const nSeeds = Number(args[args.indexOf("--seeds") + 1]) || 3;

let failures = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { failures++; origError(...a); };
const check = (ok: boolean, what: string) => { if (!ok) { failures++; origError(`FAIL ${what}`); } };
const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);

function conserved(w: World, base: { credits: number; crates: number; net: number; gnet: number }, at: string): void {
  const s = town(w.ctx);
  const hd = holdings(w.ctx);
  const net = sum(s.ledger.src) - sum(s.ledger.sink), gnet = sum(s.ledger.gSrc) - sum(s.ledger.gSink);
  check(hd.credits - base.credits === net - base.net, `credits conserved at ${at}: held ${hd.credits - base.credits}, ledger ${net - base.net}`);
  check(hd.crates - base.crates === gnet - base.gnet, `crates conserved at ${at}: held ${hd.crates - base.crates}, ledger ${gnet - base.gnet}`);
}
function baseOf(w: World) {
  const s = town(w.ctx), hd = holdings(w.ctx);
  return { ...hd, net: sum(s.ledger.src) - sum(s.ledger.sink), gnet: sum(s.ledger.gSrc) - sum(s.ledger.gSink) };
}
/** Credits put into the person's purse by the check itself, booked so the ledger still balances. */
function grant(w: World, n: number): void { w.ctx.addCredits(n, "check"); const s = town(w.ctx); s.ledger.src.check = (s.ledger.src.check ?? 0) + n; }

// ---------------------------------------------------------------- idle eras at every size

type Idle = { topped: number; worst: number; charterWorst: number; away: number; full: number; short: number; founded: string[] };
function idleEra(seed: number, people: number): Idle {
  const w = new World(newWorld(seed, "you", people)).use([townSystem, auditSystem]);
  const ctx = w.ctx;
  let base = baseOf(w);
  let away = 0, worst = 0, charterWorst = 0;
  // Every crate an understudy places is placed while it looks in.
  ctx.on(EV.placed, (p: { who?: string }) => { if (p?.who && p.who !== "you" && !ctx.present(p.who)) away++; });
  let weekShare = { idx: -1, share: 0 };
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    w.soundWhistle();
    const s = town(ctx), sc = current(s), b = weekBook(ctx);
    if (sc?.cut && sc.cut.week === b.idx) weekShare = { idx: b.idx, share: Math.max(weekShare.idx === b.idx ? weekShare.share : 0, sc.cut.share) };
    const foot = s.footings?.share ?? 0;
    if (weekShare.idx === b.idx) for (const n of Object.values(b.wall)) worst = Math.max(worst, n / Math.max(SHARES.week * weekShare.share, foot));
    for (const o of s.orders) for (const n of Object.values(b.train[o.id] ?? {})) worst = Math.max(worst, n / (SHARES.week * (o.share ?? 1)));
    const c = s.charter;
    if (c) {
      for (const n of Object.values(b.charter)) charterWorst = Math.max(charterWorst, n / (SHARES.charterWeek * (c.share ?? 1)));
      for (const n of Object.values(c.subs)) charterWorst = Math.max(charterWorst, n / Math.ceil(c.fee * SHARES.charterPart));
    }
    conserved(w, base, `idle ${people} seed ${seed} shift ${ctx.state.clock.shift}`);
    docket(ctx); badge(ctx); rollLines(ctx);
    if (i % SHIFTS_PER_WEEK === 0) {
      const json = JSON.stringify(ctx.state);
      check(JSON.stringify(JSON.parse(json)) === json, `state is JSON at shift ${i}`);
    }
  }
  const s = town(ctx);
  base = baseOf(w);
  return { topped: s.schemes.filter((x) => x.toppedOut !== undefined).length, worst, charterWorst, away,
    full: s.trains.filter((t) => t.full).length, short: s.trains.filter((t) => !t.full).length, founded: Object.keys(s.founded) };
}
console.log("An idle era with the town and the Audit, schemes topped out (six building weeks):");
const means: Record<number, number> = {};
for (const people of [3, 6, 12, 24]) {
  const runs: Idle[] = [];
  for (let k = 0; k < nSeeds; k++) runs.push(idleEra(seed0 + k, people));
  means[people] = runs.reduce((a, r) => a + r.topped, 0) / runs.length;
  console.log(`  ${String(people).padStart(2)} people: ${runs.map((r) => r.topped).join(", ")} (mean ${means[people]!.toFixed(1)}); trains ${runs.map((r) => `${r.full}f/${r.short}s`).join(" ")}; founded ${runs.map((r) => r.founded.join("+") || "nothing").join(" | ")}`);
  for (const r of runs) {
    check(r.worst <= 1, `${people} people: nobody gives more than two shares of a job in a week (worst ${r.worst.toFixed(2)} of the limit)`);
    check(r.charterWorst <= 1, `${people} people: a charter takes two shares a week and a third of its fee at most (worst ${r.charterWorst.toFixed(2)})`);
    check(r.away === 0, `${people} people: no understudy places while away (${r.away} crates)`);
  }
  if (people >= 6) check(means[people]! >= 3.5 && means[people]! <= 6, `${people} people: an idle era tops out about five schemes (mean ${means[people]!.toFixed(1)})`);
  // A town of three left idle keeps a fair pace (town5 raised this from "still builds": the Monday recut no longer
  // redraws open places or grows a carried-over scheme, and crates carried for the wall's last places go to the wall;
  // 1961/7/42 went from 1, 3, 3 to 3, 3, 5).
  else check(means[people]! >= 2.5, `${people} people: a town of three keeps a fair pace (mean ${means[people]!.toFixed(1)})`);
  check(people > 3 || runs.every((r) => !r.founded.includes("treasurer")), "3 people: no Treasurer while fewer than six lamps are lit");
}

// ---------------------------------------------------------------- a held share: refused Wednesday, accepted Friday

{
  const w = new World(newWorld(seed0, "you", 24)).use([townSystem]);
  const ctx = w.ctx;
  const base = baseOf(w);
  while (!(ctx.day() === 2 && ctx.whistle() === 0)) w.soundWhistle(); // Wednesday 06.00, week 1
  const s = town(ctx), sc = current(s)!;
  const share = sc.cut!.share;
  for (const g of GOODS) ctx.addGoods(g, 4 * share);
  const placeAll = () => { let n = 0; for (const g of GOODS) { if (!openSlots(sc, g).length) continue; const r = playerPlace(ctx, g, 4 * share); if (r.ok) n += r.crates; } return n; };
  const first = placeAll();
  const wed = playerPlace(ctx, GOODS.find((g) => openSlots(sc, g).length)!, 1);
  console.log(`Held shares: cut for ${sc.cut!.counted} hands, ${sc.cut!.share} a share. Wednesday: placed ${first}, then "${wed.ok ? "accepted" : wed.why}"`);
  check(first === share && !wed.ok && /Thursday 22.00/.test(wed.ok ? "" : wed.why), `one share until Thursday 22.00 (placed ${first} of ${share}, then ${wed.ok ? "accepted" : "refused"})`);
  const roll = rollLines(ctx);
  console.log(roll.slice(0, 6).map((l) => `  | ${l}`).join("\n"));
  check(roll[0]!.includes("Cut for") && roll.some((l) => l.includes("held for")) && roll.some((l) => l.includes(`${share} of ${share}`)) && roll[roll.length - 1] === "From Friday 06.00 any resident may give one share more.",
    "the scheme's roll lists the town by name, with held shares and the Friday line");
  while (!(ctx.day() === 4 && ctx.whistle() === 0)) w.soundWhistle(); // Friday 06.00
  const scF = current(s);
  if (scF === sc) {
    const fri = placeAll();
    const third = playerPlace(ctx, GOODS.find((g) => openSlots(sc, g).length) ?? "plate", 1);
    console.log(`  Friday 06.00: placed ${fri} more, then "${third.ok ? "accepted" : third.why}"`);
    check(fri > 0 && fri <= share && released(ctx), `a second share is accepted from Friday 06.00 (placed ${fri})`);
    check(sc.toppedOut !== undefined || (!third.ok && /two shares/.test(third.why)), "a third share in the week is refused");
    check((weekBook(ctx).wall.you ?? 0) <= 2 * share, "the person gave no more than two shares");
  } else check(false, "the scheme stood under scaffold until Friday");
  conserved(w, base, "after the held shares");
}

// ---------------------------------------------------------------- footings, the Monday cut, the town posting

{
  const w = new World(newWorld(seed0 + 1, "you", 6)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  const base = baseOf(w);
  // Top the first scheme out with the residents' hands (through the rules' own paths), and watch for footings.
  let toppedAt = -1, laid = false, footKey = "";
  for (let i = 0; i < 3 * SHIFTS_PER_ERA && !laid; i++) {
    w.soundWhistle();
    if (toppedAt < 0 && s.schemes.some((x) => x.toppedOut !== undefined)) toppedAt = ctx.state.clock.shift;
    if (!current(s) && footingsRoom(ctx, "you") > 0) {
      const g = footGoods(s)[0]!;
      ctx.addGoods(g, footingsRoom(ctx, "you"));
      laid = layFootings(ctx, "you", g, footingsRoom(ctx, "you")) === null;
      footKey = s.named?.key ?? "";
    }
  }
  check(laid, "a resident who has not placed this week lays a share of footings after topping out");
  const n = (s.footings?.lays ?? []).filter((l) => l.who === "you").reduce((a, l) => a + l.n, 0);
  while (!current(s) && ctx.state.clock.shift < SHIFTS_PER_ERA - 2) w.soundWhistle();
  const sc = current(s);
  console.log(`Footings: ${n} crates laid by the person; the next scheme ${sc?.key ?? "none"} (named ${footKey}) holds ${sc?.crates.you ?? 0} of them on its roll, cut for ${sc?.cut?.counted} hands`);
  check(!!sc && (sc.crates.you ?? 0) === n && sc.rows[0]!.slots.filter((x) => x.by === "you").length === n && (sc.cut?.hands.includes("you") ?? false),
    "footings go on the next scheme's footings row under the layer's name, and make them a hand");
  // A town posting: a hold carried home from the gate at the next whistle, paid out of the purse.
  grant(w, 200);
  const g: Good = "plate";
  const at = ctx.boxes()[0]!;
  const c0 = ctx.state.player.credits, st0 = ctx.state.player.store[g];
  check(postTown(ctx, "you", at, g, "wall") === null && postTown(ctx, "you", at, "grit", "wall") !== null, "a town posting takes a box, and a box holds one posting");
  w.soundWhistle();
  console.log(`Town posting: ${ctx.state.player.store[g] - st0} plate carried home, ${c0 - ctx.state.player.credits} cr out`);
  check(ctx.state.player.store[g] - st0 === HOLD && c0 - ctx.state.player.credits > 0, "the town posting carries a hold home at its whistle and pays out of the purse");
  // An unfinished scheme carries over and is cut again on Monday.
  const week0 = sc?.cut?.week;
  while (current(s) === sc && !(ctx.day() === 0 && ctx.whistle() === 0)) w.soundWhistle();
  if (current(s) === sc && sc) {
    console.log(`  carried over: cut again on Monday for ${sc.cut!.counted} hands, ${sc.cut!.size} crates, ${filledCount(sc)} placed, ${sc.cut!.share} a share`);
    check(sc.cut!.week !== week0 && slotCount(sc) > filledCount(sc), "an unfinished scheme is cut again on Monday");
  } else console.log("  (the scheme topped out within the week; no carry-over to see)");
  conserved(w, base, "after footings and postings");
}

// ---------------------------------------------------------------- bonds, the list, the hatch, charters

{
  const w = new World(newWorld(seed0, "you", 24)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  const base = baseOf(w);
  w.soundWhistle();
  const sc = current(s)!;
  s.issue = { rate: T.bondRate, due: -1, left: T.bondIssue, by: "you", scheme: sc.key };
  grant(w, 2000);
  check(lend(ctx, "you", 500) === null, "the person lends 500 cr to the scheme under scaffold");
  const bond = s.bonds.find((b) => b.who === "you")!;
  const c0 = ctx.state.player.credits;
  for (let i = 0; i < SHIFTS_PER_WEEK + 1 && sc.toppedOut === undefined; i++) {
    w.soundWhistle();
    if (sc.toppedOut === undefined) check(s.bonds.includes(bond), "a bond is not repaid before its scheme stands");
  }
  // Finish it with the residents' crates if it still stands under scaffold.
  for (let k = 0; k < 400 && sc.toppedOut === undefined; k++) w.soundWhistle();
  console.log(`Bond: ${bond.amount} cr on the ${sc.key}; repaid ${s.bonds.includes(bond) ? "not yet" : `${ctx.state.player.credits - c0} cr`} when it stood`);
  check(sc.toppedOut !== undefined && !s.bonds.includes(bond), "the bond is repaid with its tenth when its scheme stands");
  // The monument's list.
  const m0 = s.monument?.total ?? 0;
  grant(w, POSTING.crateWorth * 3);
  check(giveMonument(ctx, "you", POSTING.crateWorth * 3) === null && (s.monument?.total ?? 0) - m0 === 3 && (s.monument?.listed?.you ?? 0) >= POSTING.crateWorth * 3,
    "the monument's list takes credits all era, a crate's worth of height for each 40 cr, under the giver's name");
  // The Stores hatch: brass only.
  ctx.setMod(MOD.storesHatch, 1, "check", ctx.state.clock.shift + 3);
  const cr = ctx.state.player.credits;
  ctx.state.player.brass = 0;
  check(buyHatch(ctx, "check") !== null, "the hatch refuses a resident with no brass, whatever their credits");
  ctx.state.player.brass = 5;
  check(buyHatch(ctx, "check") === null && ctx.state.player.brass === 4 && ctx.state.player.credits === cr, "the hatch sells a winder's check for brass and takes no credits");
  // Nothing in the town turns credits into brass.
  const b0 = ctx.state.player.brass;
  grant(w, 5000);
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) { w.soundWhistle(); check(ctx.state.player.brass <= b0, "no path from credits to brass in the town"); }
  conserved(w, base, "after bonds, the list, the hatch and the charter");
}

// A charter: cut to the lamps lit, two shares a week from one resident, a third of the fee in all.
for (const people of [3, 12]) {
  const w = new World(newWorld(seed0, "you", people)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  const base = baseOf(w);
  if (s.charter) continue;
  check(raiseCharter(ctx, available(s, ctx)[0]!, "you") === null, "the person raises the first charter at the gates' opening");
  const c = s.charter!;
  grant(w, c.fee);
  subscribe(ctx, "you", c.fee);
  const wk1 = c.subs.you ?? 0;
  const third = Math.ceil(c.fee * SHARES.charterPart);
  for (let i = 0; i < SHIFTS_PER_WEEK; i++) w.soundWhistle();
  const room2 = s.charter === c ? charterRoom(ctx, "you") : -1;
  console.log(`Charter at ${people} people: ${c.what}, ${c.fee} cr cut for ${c.hands} lamps, ${c.share} a share. The person gave ${wk1} cr in week 1; room in week 2 ${room2} cr (a third is ${third} cr)`);
  check(wk1 === Math.min(SHARES.charterWeek * c.share!, third), "a charter takes two shares a week from one resident, or a third of its fee if that is less");
  check(room2 === -1 || room2 <= Math.min(SHARES.charterWeek * c.share!, third - wk1), "the next week opens two shares more, never past a third of the fee");
  check(c.fee === Math.ceil((c.plan! * c.hands!) / 24 / 10) * 10, "the fee is the plan times lamps lit over 24");
  // A subscription to a charter another resident raised is a deed done for the raiser, recorded once a charter.
  const subs = Object.keys(c.subs).filter((x) => x !== "you");
  const once = subs.filter((x) => ctx.betweenWhy(x, "you").filter((d) => /subscribed to your charter/.test(d.t)).length === 1);
  console.log(`  ${subs.length} understudies subscribed to the person's charter; ${once.length} recorded once each for the person`);
  check(once.length === subs.length && !ctx.betweenWhy("you", "you").length, "each understudy's subscription to the person's charter is recorded once for the person, and the person's own is not");
  conserved(w, base, `after the charter at ${people} people`);
}

// ---------------------------------------------------------------- the Mayor's vote, leaned by regard
{
  // A voter with no candidate of its own crew votes for the candidate it stands best with when any stands above
  // VOTE_REGARD with it. Pushed high toward one candidate, the voters outside both crews carry that candidate clearly
  // more often than with it pushed low.
  const tally = (push: number): { a: number; n: number } => {
    let a = 0, n = 0;
    for (const sd of [seed0, seed0 + 1, seed0 + 2]) {
      const w = new World(newWorld(sd, "you", 24)).use([townSystem]);
      const ctx = w.ctx, rs = ctx.state.residents.filter((r) => !r.isPlayer);
      const A = rs[0]!, B = rs.find((r) => r.crewId !== A.crewId)!;
      const voters = rs.filter((r) => r.crewId !== A.crewId && r.crewId !== B.crewId);
      for (const v of voters) {
        ctx.did(A.id, v.id, push, push > 0 ? "a check's deed" : "a check's slight");
        // B listed first, so a tie on crates placed falls to B: the lean is all A has.
        if (simVote(ctx, v.id, [B.id, A.id], ctx.rng(`check.vote.${v.id}`)) === A.id) a++;
        n++;
      }
    }
    return { a, n };
  };
  const hi = tally(3), lo = tally(-3);
  console.log(`Mayor's vote outside the candidates' crews: ${hi.a} of ${hi.n} for the candidate with regard pushed high, ${lo.a} of ${lo.n} pushed low`);
  check(hi.n > 20 && hi.a / hi.n > lo.a / lo.n + 0.4, `voters outside the candidates' crews carry the candidate they stand well with clearly more often (${hi.a}/${hi.n} against ${lo.a}/${lo.n})`);
  // Own crew still comes first.
  const w = new World(newWorld(seed0, "you", 24)).use([townSystem]);
  const ctx = w.ctx, rs = ctx.state.residents.filter((r) => !r.isPlayer);
  const v = rs[0]!, mate = rs.find((r) => r.id !== v.id && r.crewId === v.crewId), other = rs.find((r) => r.crewId !== v.crewId)!;
  if (mate) {
    ctx.did(other.id, v.id, 6, "a check's deed");
    check(simVote(ctx, v.id, [other.id, mate.id], ctx.rng("check.vote.crew")) === mate.id, "a voter with a candidate of its own crew votes for them, whatever passed with another");
  }
}

// ---------------------------------------------------------------- meetings

{
  const w = new World(newWorld(seed0)).use([townSystem]);
  for (let i = 0; i < 2 * SHIFTS_PER_WEEK - 3; i++) w.soundWhistle();
  const ag = agenda(w.ctx);
  console.log("Agenda before the first meeting:");
  for (const x of ag) console.log(`  ${x}`);
  for (let i = 0; i < 4; i++) w.soundWhistle();
  const lm = town(w.ctx).lastMeeting;
  console.log("The meeting as minuted:");
  for (const x of lm?.lines ?? []) console.log(`  ${x}`);
  check(ag.length >= 1 && !!lm && lm.lines.length >= 1, "a meeting posts an agenda and leaves a minute");
  // fixer3: an agenda line for the Treasurer names the count the chair goes by, crates on full trains.
  check(ag.filter((x) => x.startsWith("Treasurer:")).every((x) => /full trains/.test(x)) && ag.filter((x) => x.startsWith("Marshal:")).every((x) => /hearings? won/.test(x)), `the agenda says what each chair goes by (${ag.filter((x) => /^(Treasurer|Marshal):/.test(x)).join(" | ")})`);
  for (let i = 0; i < 4 * SHIFTS_PER_WEEK; i++) w.soundWhistle();
  const held = Object.values(town(w.ctx).chairs).filter((x) => x && x.until > w.ctx.state.clock.shift).map((x) => x!.holder);
  check(new Set(held).size === held.length, `no resident holds two chairs (${held.join(" ")})`);
}

// ---------------------------------------------------------------- the standing orders, the Mayor's order, a town work

{
  const w = new World(newWorld(seed0)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx), f = ctx.state.flags;
  const base = baseOf(w);
  check(!!s.bylawVote && s.bylawVote.drafts.length === 3, "the by-law vote opens with the gates, three drafts");
  check(voteBylaw(ctx, "you", s.bylawVote!.drafts[2]!) === null && s.bylawVote!.votes.you === s.bylawVote!.drafts[2], "the player votes on the by-law");
  w.soundWhistle();
  const sc = current(s)!;
  const g = (Object.keys(stillNeeds(sc)) as Good[]).sort((a, b) => openSlots(sc, b).length - openSlots(sc, a).length)[0]!;
  ctx.addGoods(g, 10);
  f["order.foreman.town.2"] = true; f["order.foreman.town.2.good"] = g;
  const room = wallRoom(ctx, "you");
  const before = sc.crates.you ?? 0;
  // An order rides only on a town posting of the person's at that whistle: first a whistle with none, then two with one.
  w.soundWhistle();
  const idle = (sc.crates.you ?? 0) - before;
  check(idle === 0, `the wall order places nothing at a whistle the person posted nothing for (${idle})`);
  ctx.addCredits(200, "check: the gate's price of two holds");
  base.credits += 200; // staged money, outside the town's ledger

  for (const at of ctx.boxes().slice(0, 2)) postTown(ctx, "you", at, g, "wall");
  w.soundWhistle(); w.soundWhistle();
  const placed = (sc.crates.you ?? 0) - before;
  const wallSaid = ctx.state.notices.filter((n) => n.text.startsWith("Standing order, wall")).map((n) => n.text);
  console.log(`Standing orders: the wall order placed ${placed} ${g} over two whistles with ${room} of the share open: "${wallSaid[0] ?? "nothing said"}"`);
  check(placed === Math.min(room, T.wallOrder * 2, openSlots(sc, g).length + placed) && placed <= room && wallSaid.length >= 1, "the wall order places no more than the share allowed, and says so");
  delete f["order.foreman.town.2"];
  const o = s.orders.find((x) => x.label === "Friday")!;
  const tg = o.goods.find((x) => x.need - x.loaded >= 2)?.g ?? o.goods[0]!.g;
  ctx.addGoods(tg, 16 - ctx.state.player.store[tg]);
  f["order.foreman.town.3"] = true; f["order.foreman.town.3.good"] = tg; f["order.foreman.town.3.keep"] = 10;
  ctx.addCredits(100, "check: the gate's price of a hold");
  base.credits += 100; // staged money, outside the town's ledger
  postTown(ctx, "you", ctx.boxes()[0]!, tg, "train");
  w.soundWhistle();
  const loadedN = o.loaders.you?.[tg] ?? 0;
  console.log(`  the train order loaded ${loadedN} ${tg} (a share is ${o.share}) and kept ${ctx.state.player.store[tg]}`);
  check(loadedN > 0 && loadedN <= SHARES.week * (o.share ?? 0) && ctx.state.player.store[tg] >= 10, "the train order loads above the number kept back, within the shares allowed");
  delete f["order.foreman.town.3"];
  conserved(w, base, "after the standing orders");
  // The Mayor's order.
  s.chairs.mayor = { holder: "you", from: ctx.state.clock.shift, until: ctx.state.clock.shift + 2 * SHIFTS_PER_WEEK };
  ctx.state.town.chest += 4000; s.ledger.src.check = (s.ledger.src.check ?? 0) + 4000;
  const opts = orderOptions(ctx);
  check(opts.length > 0 && giveOrder(ctx, "you", opts[0]!.kind) === null && giveOrder(ctx, "you", opts[0]!.kind) !== null, "the Mayor gives one order a week");
  for (let i = 0; i < 6; i++) w.soundWhistle();
  conserved(w, base, "after the Mayor's order");
  s.chairs.treasurer = { holder: "you", from: ctx.state.clock.shift, until: ctx.state.clock.shift + 2 * SHIFTS_PER_WEEK };
  if (s.chairs.mayor?.holder === "you") delete s.chairs.mayor;
  const chest0 = ctx.state.town.chest;
  check(buyWork(ctx, "you", "boxes") === null && ctx.state.town.chest === chest0 - 90 && buyWork(ctx, "you", "boxes") !== null, "the Treasurer buys window boxes from the chest once, at a tenth of the old price");
  conserved(w, base, "after a town work");
  const n0 = ctx.state.player.articles.length;
  ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 10, credits: 310, road: "the gate to the 17-A bin" });
  ctx.emit(EV.bet, { who: "you", stake: 100, returned: 260 });
  ctx.emit(EV.hearing, { lineId: "7-A", winner: "TIN OPENER", loser: "GANGER 7A", winnerWho: "you", who: "you" });
  check(ctx.state.player.articles.length - n0 >= 3, "a run sold, a slip paid and a hearing won each leave an article on the mantelpiece");
  while (ctx.state.clock.shift < 21) w.soundWhistle();
  // Keeper four: a tie between streets adopts nothing (town5's rule), and which way the streets go is a draw; the R9 wage
  // moved this seed's draw to a tie. The vote closes at the end of the first week either way.
  console.log(`By-law at the end of week 1: ${s.bylaw ? `adopted ${s.bylaw.key}` : "the streets tied, nothing adopted"}`);
  check(!s.bylawVote && s.bylawEra === 1, "the by-law vote closes at the end of the first week, adopting the streets' choice or nothing on a tie");
}

// ---------------------------------------------------------------- sized to hands, the offer, nothing in the person's name

{
  // A scheme: twelve crates for three hands or more (cut to the plan), four a hand below that.
  check(schemeSize(72, 1) === 4 && schemeSize(72, 2) === 8 && schemeSize(72, 3) === 12 && schemeSize(72, 12) === 36 && schemeSize(48, 24) === 48,
    `a scheme is cut to its hands, four crates a hand under three (1: ${schemeSize(72, 1)}, 2: ${schemeSize(72, 2)}, 3: ${schemeSize(72, 3)}, 12: ${schemeSize(72, 12)})`);
  // A train: whole holds, a hold a good at least, fewer goods for fewer hands.
  const plans = [32, 30, 16];
  const cuts = [1, 2, 3, 6, 24].map((n) => cutTrain(plans, n));
  console.log(`Train orders cut to hands (plan ${plans.join("/")}): ${[1, 2, 3, 6, 24].map((n, i) => `${n} hands ${cuts[i]!.join("/")}`).join(", ")}`);
  check(cuts.every((c) => c.every((x) => x % HOLD === 0)) && cuts[0]!.reduce((a, b) => a + b, 0) === 4 && cuts[4]!.reduce((a, b) => a + b, 0) === 78 && cuts[0]![2] === 0,
    "a train order is cut in whole holds, about a hold and a half a hand, and a small one drops the scarce good");

  const w = new World(newWorld(seed0, "you", 24)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  check(!!s.offer, "the town's offer is published when the town opens, not only at a whistle");
  // The Treasurer's week and the Mayor's benefit are never done in the person's name without their press.
  s.founded.treasurer = { shift: 0, era: 1, raisedBy: "you", founders: [] };
  s.chairs.treasurer = { holder: "you", from: 0, until: 4 * SHIFTS_PER_WEEK };
  ctx.state.town.chest += 4000; s.ledger.src.check = (s.ledger.src.check ?? 0) + 4000;
  while (ctx.week() < 2) w.soundWhistle();
  w.soundWhistle();
  check(!s.issue && weekOpen(ctx), "the person's Treasurer week waits for their press");
  check(openWeek(ctx) === null && !!s.issue && !weekOpen(ctx) && openWeek(ctx) !== null, "the person opens the week's issue once, by a press");
  s.chairs.mayor = { holder: "you", from: ctx.state.clock.shift, until: ctx.state.clock.shift + 2 * SHIFTS_PER_WEEK };
  s.prizeDraw = ["wallMoney", "trainBonus", "fares"]; s.prize = null;
  for (let i = 0; i < 7; i++) w.soundWhistle();
  const prize = town(ctx).prize as { by?: string } | null;
  check(prize?.by === "lot", `a benefit the Mayor did not name is drawn by the lot, in its own name (${prize?.by ?? "none"})`);
  // The town ground reads goals' bouts defensively.
  (ctx.state.places as Record<string, unknown>).goals = { nb: { bouts: [{ era: 1, shift: 3, a: "you", b: "r4", am: "TIN OPENER", bm: "DOORSTOP", winner: "a", seconds: 41 }, null, { a: 3 }] } };
  const g = boutsOnGround(ctx);
  check(g.length === 1 && g[0]!.b === "r4", "the town ground's board lists the bouts goals keeps, and skips what it cannot read");
  (ctx.state.places as Record<string, unknown>).goals = undefined;
  check(boutsOnGround(ctx).length === 0, "the town ground's board stands empty without goals");
}

// ---------------------------------------------------------------- R1(c): what a purse can want at week 3, town of six

{
  const w = new World(newWorld(seed0, "you", 6)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  while (ctx.week() < 3) { w.soundWhistle(); ctx.seen("you"); }
  const d = 2000 - ctx.state.player.credits;
  ctx.state.player.credits = 2000; s.ledger.src.check = (s.ledger.src.check ?? 0) + d;
  // Every crate any room takes is sold at the gate and carried home by a town posting for that room.
  for (const r of ROOMS) for (const g of Object.keys(r.goods) as Good[]) {
    const at = ctx.boxes()[0]!;
    const ok = gate(ctx, g) > 0 && postTown(ctx, "you", at, g, "room", r.key) === null && ctx.posting("you", at)?.data?.room === r.key;
    ctx.unpost("you", at);
    check(ok, `the ${r.name}'s ${g} is gettable by a posting: a hold carried home from the gate for it`);
  }
  // What is on sale: each want with its price, crates reckoned at the gate.
  const priced = wants(ctx, "you").filter((x) => !x.met).map((x) => {
    const cr = x.needs.reduce((a, n) => a + (n.of === "cr" ? n.need : n.of === "crates" && n.good ? (n.need - n.have) * gate(ctx, n.good) : 0), 0);
    return { id: x.id, title: x.title, cr };
  }).filter((x) => x.cr > 0);
  console.log(`Week 3, a town of six, 2,000 cr in the purse. On sale, crates at the gate price:\n${priced.map((x) => `  ${x.title.padEnd(44)} ${x.cr} cr`).join("\n")}`);
  const affordable = priced.filter((x) => x.cr <= 2000);
  const total = affordable.reduce((a, x) => a + x.cr, 0);
  check(new Set(affordable.map((x) => x.id)).size >= 3 && total > 2000, `at week 3 with 2,000 cr in a town of six, three or more things on sale that the purse cannot buy all of (${affordable.length}, ${total} cr in all)`);
  // Every room is a want with a posting for its shortest good while a box is open.
  // R8: the town's own posting for a room carries grit or coolant only, the goods the gate always sells.
  const rawOf = (r: typeof ROOMS[number]) => Object.keys(r.goods).some((g) => g === "grit" || g === "coolant");
  check(ROOMS.every((r) => { const p = wants(ctx, "you").find((x) => x.id === WANT.room(r.key))?.posting; return rawOf(r) ? p?.p.data?.for === "room" && ["grit", "coolant"].includes(String(p.p.data?.good)) : !p; }),
    "each room not yet fitted is a want, with the town's posting for its grit or coolant, and none for a room that asks neither");
  // fixer2 (a played week: quoted 36 cr on the row, charged 34 at the whistle): a room's posting is charged what its row
  // quoted, though the gate's price moves before the whistle.
  const rw = wants(ctx, "you").find((x) => x.id.startsWith("town.room.") && x.posting)!;
  const quoted = Number((rw.posting!.text.match(/(\d+) cr out/) ?? [])[1]);
  const g6 = String(rw.posting!.p.data?.good) as Good;
  check(ctx.post("you", rw.posting!.at, rw.posting!.p).ok && ctx.posting("you", rw.posting!.at)?.data?.cost === quoted, `the posting carries the price its row quoted (${quoted} cr)`);
  const trade0 = (ctx.state.places as Record<string, unknown>).trade;
  (ctx.state.places as Record<string, unknown>).trade = { rates: { gate: { [g6]: quoted / HOLD + 7 } } };
  while (ctx.now() < rw.posting!.at) w.soundWhistle();
  (ctx.state.places as Record<string, unknown>).trade = trade0;
  const paid = s.carried?.at(-1);
  check(!!paid && paid.at === rw.posting!.at && paid.cost === quoted && ctx.state.notices.some((n) => n.text.includes(`${quoted} cr laid out for them at the gate`)), `charged at the whistle what was quoted, though the gate moved (${paid?.cost} cr for ${quoted} cr quoted)`);
}

// ---------------------------------------------------------------- R1(b): wants met, the pin, the train's payload

{
  const w = new World(newWorld(seed0, "you", 6)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  const base = baseOf(w);
  const met: string[] = [];
  ctx.on(EV.wantMet, (p: { who: string; id: string }) => met.push(`${p.who}:${p.id}`));
  const trains: { id?: string; full?: boolean; short?: number; need?: number; loaded?: number }[] = [];
  ctx.on(EV.train, (p: typeof trains[number]) => trains.push(p));
  // An understudy that has pinned a room buys it at a visit when it holds what it takes.
  const sim = ctx.state.residents.find((r) => !r.isPlayer)!;
  ctx.state.flags[`pin.${sim.id}`] = WANT.room("door");
  const door = ROOM_BY_KEY.door!;
  ctx.credit(sim.id, door.credits + 200, "check"); s.ledger.src.check = (s.ledger.src.check ?? 0) + door.credits + 200;
  for (const [g, n] of Object.entries(door.goods)) { ctx.stock(sim.id, g as Good, n ?? 0); s.ledger.gSrc.check = (s.ledger.gSrc.check ?? 0) + (n ?? 0); }
  let presentAtFit = false;
  for (let i = 0; i < 3 * SHIFTS_PER_WEEK && !roomsOf(s, sim.id).includes("door"); i++) {
    w.soundWhistle();
    if (roomsOf(s, sim.id).includes("door")) presentAtFit = ctx.present(sim.id);
  }
  console.log(`Pinned room: ${sim.name} pinned the front door and ${roomsOf(s, sim.id).includes("door") ? "fitted it at a visit" : "has not fitted it"}`);
  check(roomsOf(s, sim.id).includes("door") && presentAtFit && met.includes(`${sim.id}:${WANT.room("door")}`), "an understudy buys the room it pinned, at a visit, and the want is met");
  check(!wants(ctx, sim.id).some((x) => x.id === WANT.room("door")), "a fitted room is no longer a want");
  // The person fits a room: the want is met.
  for (const [g, n] of Object.entries(door.goods)) ctx.addGoods(g as Good, n ?? 0);
  grant(w, door.credits);
  check(fitRoom(ctx, "door") === null && met.includes(`you:${WANT.room("door")}`) && roomsOf(s, "you").includes("door"), "the person's room is fitted and its want met");
  // The person's share of the wall, and of the train, met as they are given.
  while (!current(s)) w.soundWhistle();
  const sc = current(s)!;
  for (const g of GOODS) ctx.addGoods(g, 6);
  for (const g of GOODS) if (wallRoom(ctx, "you") > 0 && openSlots(sc, g).length) playerPlace(ctx, g, wallRoom(ctx, "you"));
  check(met.includes(`you:${WANT.wall}`), "the person's share at the wall is a want met when it is placed");
  const o = s.orders.find((x) => x.leaves > ctx.state.clock.shift);
  if (o) {
    for (const x of o.goods) ctx.addGoods(x.g, 6);
    for (const x of o.goods) if (trainRoom(ctx, o, "you") > 0) playerLoad(ctx, o.id, x.g, trainRoom(ctx, o, "you"));
    check(met.includes(`you:${WANT.train}`), "the person's share of the train is a want met when it is loaded");
  }
  // A course of the monument, on its list: every giver to a course has a want met when it closes, and the course keeps
  // their names for the town's picture at the gates.
  grant(w, POSTING.crateWorth * T.course);
  const before = s.monument?.courses?.length ?? 0;
  check(giveMonument(ctx, "you", POSTING.crateWorth * T.course) === null, "the person gives a course's worth to the monument's list");
  const course = s.monument?.courses?.[s.monument.courses.length - 1];
  check((s.monument?.courses?.length ?? 0) > before && !!course?.givers.some((g) => g.who === "you" && g.name === ctx.state.player.name),
    "a course closed keeps its givers by id and name in places.town.monument.courses");
  // R8: a pinned course is met by laying a course of one's own, in kind: COURSE_BILL's crates and credits.
  check(!met.includes(`you:${WANT.monument}`), "a course given on the list meets no pinned want");
  for (const [g, n] of Object.entries(COURSE_BILL.goods)) ctx.addGoods(g as Good, n ?? 0);
  grant(w, COURSE_BILL.credits);
  const tot0 = s.monument?.total ?? 0;
  check(layCourse(ctx, "you") === null && (s.monument?.total ?? 0) - tot0 === T.course && met.includes(`you:${WANT.monument}`), "a course laid in kind raises the monument a course and meets the want");
  while (trains.length < 1) w.soundWhistle();
  const t0 = trains[0]!;
  console.log(`  EV.train: ${JSON.stringify(t0)}`);
  check(typeof t0.id === "string" && typeof t0.short === "number" && t0.short === (t0.full ? 0 : (t0.need ?? 0) - (t0.loaded ?? 0)), "the train's event carries its id and how many crates it left short");
  conserved(w, base, "after the wants");
}

// ---------------------------------------------------------------- R7: the faults met, each asserted

{
  // The Clerk founded after the lot drew the next scheme: the new Clerk names it, and its bill says so.
  const w = new World(newWorld(seed0, "you", 6)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  while (current(s) || !s.draw.length) { w.soundWhistle(); ctx.seen("you"); }
  const now = ctx.state.clock.shift;
  s.named = { key: drawLeft(s)[0]!, by: "lot", at: now, eligible: [], refusers: [], struck: [] }; delete s.struck;
  s.founded.clerk = { shift: now, era: 1, raisedBy: "you", founders: [] };
  s.chairs.clerk = { holder: "you", from: now, until: now + 2 * SHIFTS_PER_WEEK };
  const pick = drawLeft(s).find((k) => k !== s.named!.key) ?? drawLeft(s)[0]!;
  const could = clerkMayPick(ctx);
  const first = clerkPick(ctx, pick), second = clerkPick(ctx, pick);
  const after = clerkMayPick(ctx);
  console.log(`Clerk: the lot drew ${town(ctx).named?.key === pick ? "another" : "?"}; the person named ${pick}: "${first ?? "ok"}", again: "${second}"`);
  check(could && first === null && !after && !!second && !docket(ctx).some((l) => /pick the next scheme/.test(l.text)) && badge(ctx) !== "your pick",
    "as Clerk, CHOOSE names the scheme once: the panel and the docket line go, and a second press is refused");
  while (!current(s)) { w.soundWhistle(); ctx.seen("you"); }
  check(current(s)!.key === pick && current(s)!.chosenBy === "you", `the scheme the person named goes up as theirs, not by lot (${current(s)!.chosenBy})`);
}
{
  // A resident who takes up the chair while the lot's draw waits names the scheme at the first whistle they look in.
  const w = new World(newWorld(seed0 + 1, "you", 6)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  while (current(s) || !s.draw.length) w.soundWhistle();
  const sim = ctx.state.residents.find((r) => !r.isPlayer)!;
  const now = ctx.state.clock.shift;
  s.named = { key: drawLeft(s)[0]!, by: "lot", at: now, eligible: [], refusers: [], struck: [] }; delete s.struck;
  s.founded.clerk = { shift: now, era: 1, raisedBy: sim.id, founders: [] };
  s.chairs.clerk = { holder: sim.id, from: now, until: now + 2 * SHIFTS_PER_WEEK };
  while (!current(s) && s.named?.by === "lot") w.soundWhistle();
  check(s.named?.by === sim.id || current(s)?.chosenBy === sim.id, "a resident Clerk names the scheme over the lot's draw when next in");
}
{
  // Era 2's page labels era 1's trains as era 1. Town of six with the Audit, past the gates.
  const w = new World(newWorld(seed0, "you", 6)).use([townSystem, auditSystem]);
  const ctx = w.ctx, s = town(ctx);
  for (let i = 0; i < SHIFTS_PER_ERA + SHIFTS_PER_WEEK + 2; i++) w.soundWhistle();
  const old = s.trains.filter((t) => t.era === 1), cur = s.trains.filter((t) => t.era === 2);
  console.log(`Trains gone in era ${ctx.state.clock.era}: ${old.length} of era 1, ${cur.length} of era 2. The oldest reads "${old[0] ? whenIn(ctx, old[0].shift, old[0].era) : "none"}"`);
  check(ctx.state.clock.era === 2 && old.length > 0 && old.every((t) => whenIn(ctx, t.shift, t.era).startsWith("Era 1,")) && cur.every((t) => whenIn(ctx, t.shift, t.era).startsWith("Era 2,")), "a train gone keeps the era it left in");
  check(s.minutes.every((m) => typeof m.era === "number"), "the Minutes keep each line's era");
}
{
  // The mantelpiece: a waybill once, and labels that never cut a word.
  const w = new World(newWorld(seed0, "you", 6)).use([townSystem]);
  const ctx = w.ctx;
  onRunSold(ctx, { who: "you", good: "plate", crates: 2, credits: 64, road: "the gate to the 7-A bin" });
  const ids1 = ctx.state.player.articles.map((a) => a.id);
  onRunSold(ctx, { who: "you", good: "plate", crates: 2, credits: 50, road: "the gate to the 7-A bin" });
  const ids2 = ctx.state.player.articles.map((a) => a.id);
  onRunSold(ctx, { who: "you", good: "plate", crates: 2, credits: 72, road: "the gate to the 7-B bin" });
  const ids3 = ctx.state.player.articles.map((a) => a.id);
  check(ids1.join() === "town-waybill-first" && ids2.join() === "town-waybill-first" && ids3.includes("town-waybill-best"), "the first hold's waybill is on the mantelpiece once, and the best paid is a later, better hold");
  const names = ["Waybill, your first hold carried", "A brass plate, cast by mara for the hearing at 17-B", "Kill plate, GANGER 7A", "Founders' card: the Clerk of Works", "Desk lamp, green shade"];
  const labels = names.map((n) => shelfLabel(n, 58));
  console.log(`Shelf labels at ten to a shelf: ${labels.map((l) => l.join(" / ")).join(" | ")}`);
  check(labels.every((l, i) => l.join(" ").split(" ").every((wd) => names[i]!.split(/[\s,:]+/).includes(wd)) && l.every((x) => !x.endsWith("."))), "a mantelpiece label is whole words of the thing's name, never cut to six letters");
}
{
  // The hall in a town of six: two streets vote, and a one-to-one tie adopts nothing.
  const w = new World(newWorld(seed0, "you", 6)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx);
  const streets = bylawStreets(ctx);
  check(streets.length === 2, `a town of six is two streets on the by-law (${streets.length})`);
  const v = s.bylawVote!;
  // fixer3: the panel says the rule it settles by: with no Mayor a tie adopts nothing.
  const tieSaid = bylawTieWords(ctx);
  check(!s.chairs.mayor && /no by-law is adopted/.test(tieSaid) && !/stands\.$|first draft/.test(tieSaid), `the by-law panel says what a tie does with no Mayor: "${tieSaid}"`);
  for (const r of ctx.state.residents) v.votes[r.id] = r.street === streets[0]!.street ? v.drafts[0]! : v.drafts[1]!;
  while (s.bylawVote) w.soundWhistle();
  console.log(`By-law vote at six, one street each way: ${s.bylaw ? `adopted ${s.bylaw.key}` : "nothing adopted"}`);
  check(!s.bylaw && s.bylawEra === 1, "a one-to-one tie between streets adopts no by-law");
  // A newcomer's first days carry no by-law vote on the docket or the badge.
  const w2 = new World(newWorld(seed0, "you", 24)).use([townSystem]);
  const nc = w2.ctx.newcomer(), dk = docket(w2.ctx).some((l) => /By-law/.test(l.text)), bg = badge(w2.ctx);
  w2.state.flags["you.arrived"] = -100;
  const later = docket(w2.ctx).some((l) => /By-law/.test(l.text));
  check(nc && !dk && bg !== "vote" && later, "the by-law vote is kept from a newcomer's first days, and shown after");
}

// ---------------------------------------------------------------- the demo, and every system

const dw = new World(newWorld(seed0)).use([townSystem]);
const db = baseOf(dw);
demo(dw.ctx);
const ds = town(dw.ctx);
check(ds.schemes.filter((x) => x.toppedOut !== undefined).length >= 4 && !!current(ds) && !!ds.charter && ds.orders.length > 0, "demo: schemes built, one under scaffold, a charter open, a train loading");
conserved(dw, db, "after the demo set-up");
check(demo(dw.ctx) === false, "demo sets up only once");

// Keeper four: a town posting for the train loads the train from the gate and brings nothing home (else a made good
// bought for the train could go to a room: the one way round the gate's rule), and no train is offered for a box after
// it has left.
{
  const tw = new World(newWorld(seed0)).use([townSystem]);
  const tc = tw.ctx, ts = town(tc);
  tc.seen("you");
  const o = ts.orders.filter((x) => x.leaves > tw.state.clock.shift).sort((a, b) => a.leaves - b.leaves)[0]!;
  const x = o.goods.find((y) => y.need - y.loaded >= HOLD)!;
  tc.addCredits(400, "check: the gate's price of a hold");
  const store0 = tw.state.player.store[x.g] ?? 0, loaded0 = x.loaded, cr0 = tw.state.player.credits, cost = HOLD * gate(tc, x.g);
  check(postTown(tc, "you", tc.boxes()[0]!, x.g, "train") === null, "a posting for the train takes a box");
  tw.soundWhistle();
  check((tw.state.player.store[x.g] ?? 0) === store0 && x.loaded === loaded0 + HOLD && tw.state.player.credits === cr0 - cost,
    `a posting for the train loads the hold from the gate and brings nothing home (store ${store0} to ${tw.state.player.store[x.g] ?? 0}, train ${loaded0} to ${x.loaded}, ${cr0 - tw.state.player.credits} cr out of ${cost})`);
  const after = tc.boxes().filter((b) => b - (tc.now() - tw.state.clock.shift) > o.leaves);
  while (!after.length && tw.state.clock.shift < o.leaves) { tw.soundWhistle(); after.push(...tc.boxes().filter((b) => b - (tc.now() - tw.state.clock.shift) > o.leaves)); }
  const late = after.map((b) => townOffer(tc, "you", "train", b)).filter((y) => y?.for === "train" && y.ref === o.id);
  check(after.length > 0 && late.length === 0, `no box after the ${o.label} train leaves is offered a hold for it (${after.length} boxes after it)`);
}

// Other places are being written alongside this one: count only errors raised by the town here.
let others = 0;
console.error = (...a: unknown[]) => { if (String(a[0]).includes(" of town ") || String(a[0]).includes("town.")) { failures++; origError(...a); } else others++; };
void playerLoad;
(async () => {
  try {
    const { SYSTEMS } = await import("../works/systems");
    for (const people of [3, 24]) {
      const ew = new World(newWorld(seed0, "you", people)).use(SYSTEMS);
      const firsts: { full?: boolean; loaded?: number; need?: number }[] = [];
      ew.ctx.on(EV.train, (p: { full?: boolean; loaded?: number; need?: number }) => { if (ew.ctx.week() === 1) firsts.push(p); });
      for (let i = 0; i < SHIFTS_PER_ERA + SHIFTS_PER_WEEK; i++) { ew.soundWhistle(); ew.docket(); for (const r of ew.state.residents) ew.ctx.wants(r.id); }
      console.log(`Every system, ${people} people, an era and a week: ${town(ew.ctx).schemes.filter((x) => x.toppedOut !== undefined && (x.era ?? 1) === 1).length} schemes topped out in era 1, first trains ${firsts.map((t) => `${t.loaded}/${t.need}`).join(", ")}, town state ${Math.round(JSON.stringify(ew.state.places.town).length / 1024)} KB`);
      // The first train of each era at 24 is cut so that the town's hands fill it (town5: cut for every lamp it left
      // short on every seed, 26 to 43 of 74 to 90).
      if (people === 24) check(firsts.length === 2 && firsts.every((t) => t.full), `at 24 the first train of each era leaves full (${firsts.map((t) => `${t.loaded}/${t.need}`).join(", ")})`);
    }
  } catch (e) { console.log(`  (every-system run skipped: another place does not load: ${String(e).slice(0, 160)})`); }
  if (others) console.log(`  (${others} errors from other systems ignored)`);
  console.log(failures ? `FAILED: ${failures} errors` : "ok");
  process.exit(failures ? 1 : 0);
})();
