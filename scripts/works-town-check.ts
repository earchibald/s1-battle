/**
 * Headless check of the town: a simulated era on the real World with only the town's system, then the same with a
 * scripted player, then a week of everything with every system. Asserts the town founds its first chair within about
 * three weeks on its residents alone, tops out several schemes in an era but not all, sends trains both full and short,
 * and that crates and credits are conserved by the town's ledger at every whistle.
 *
 *   npx tsx scripts/works-town-check.ts [--seed N] [--seeds 5]
 */
import { World, newWorld } from "../works/core/world";
import { EV, MOD } from "../works/core/keys";
import { GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Good } from "../works/core/types";
import { town as townSystem } from "../works/places/town/index";
import { SYSTEMS } from "../works/systems";
import {
  available, badge, current, demo, docket, fitRoom, holdings, lend, openSlots, playerLoad, playerPlace, raiseCharter, stand, subscribe,
  town, vote, buyHatch, clerkPick, pickPrize, placeMonument, stillNeeds, agenda, voteBylaw, orderOptions, giveOrder, buyWork,
} from "../works/places/town/rules";
import { SCARCE, SCHEME_BY_KEY } from "../works/places/town/model";

const args = process.argv.slice(2);
const seed0 = Number(args[args.indexOf("--seed") + 1]) || 1961;
const nSeeds = Number(args[args.indexOf("--seeds") + 1]) || 4;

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

type Stats = { firstChair: number; topped: number; total: number; full: number; short: number; foundings: string[]; mayor: string; chest: number };
function era(seed: number, player: boolean): Stats {
  const w = new World(newWorld(seed)).use([townSystem]);
  const ctx = w.ctx;
  const base = baseOf(w);
  let firstChair = -1;
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    w.soundWhistle();
    const s = town(ctx);
    if (firstChair < 0 && s.founded.clerk) firstChair = ctx.state.clock.shift;
    if (player) play(w, i);
    conserved(w, base, `seed ${seed} shift ${ctx.state.clock.shift}`);
    docket(ctx); badge(ctx);
    if (i % SHIFTS_PER_WEEK === 0) {
      const json = JSON.stringify(ctx.state);
      check(JSON.stringify(JSON.parse(json)) === json, `state is JSON at shift ${i}`);
    }
  }
  const s = town(ctx);
  return {
    firstChair, topped: s.schemes.filter((x) => x.toppedOut !== undefined).length, total: Object.keys(SCHEME_BY_KEY).length,
    full: s.trains.filter((t) => t.full).length, short: s.trains.filter((t) => !t.full).length,
    foundings: Object.keys(s.founded), mayor: s.chairs.mayor?.holder ?? "-", chest: ctx.state.town.chest,
  };
}

/** A scripted player: brings crates home, places them, loads the train, subscribes, stands and votes, lends, fits a room. */
const did: Record<string, number> = {};
function play(w: World, i: number): void {
  const ctx = w.ctx, s = town(ctx);
  if (ctx.whistle() === 0) for (const g of ["plate", "grit", "windings", "coolant", "cells"] as Good[]) ctx.addGoods(g, 2);
  const sc = current(s);
  if (sc) for (const g of GOODS) if (ctx.state.player.store[g] > 0 && openSlots(sc, g).length) {
    const r = playerPlace(ctx, g, 2);
    if (r.ok) { did.placed = (did.placed ?? 0) + r.crates; did.shares = (did.shares ?? 0) + r.shares; if (r.last) did.stars = (did.stars ?? 0) + 1; }
  }
  for (const o of s.orders) for (const x of o.goods) if (ctx.state.player.store[x.g] > 0 && playerLoad(ctx, o.id, x.g, 2) === null) did.loaded = (did.loaded ?? 0) + 1;
  if (!s.charter && available(s).length && i % 7 === 3 && raiseCharter(ctx, available(s)[0]!, "you") === null) did.raised = (did.raised ?? 0) + 1;
  if (s.charter && ctx.state.player.credits > 600 && subscribe(ctx, "you", 100) === null) did.subscribed = (did.subscribed ?? 0) + 1;
  if (s.election) {
    if (!s.election.candidates.includes("you") && stand(ctx, "you") === null) did.stood = (did.stood ?? 0) + 1;
    if (!s.election.votes.you && vote(ctx, "you", "you") === null) did.voted = (did.voted ?? 0) + 1;
  }
  if (s.issue && ctx.state.player.credits > 1500 && lend(ctx, "you", 500) === null) did.lent = (did.lent ?? 0) + 1;
  if (i >= 30 && !s.house.rooms.includes("kitchen") && ctx.state.player.credits >= 600) {
    ctx.addGoods("coolant", 6); ctx.addGoods("plate", 4);
    if (fitRoom(ctx, "kitchen") === null) did.kitchen = ctx.state.player.chargeMax;
  }
  if (s.draw.length && !current(s) && s.chairs.clerk?.holder === "you" && clerkPick(ctx, s.draw[1] ?? s.draw[0]!) === null) did.clerkPicks = (did.clerkPicks ?? 0) + 1;
  if (s.chairs.mayor?.holder === "you" && !s.prize && s.prizeDraw.length && pickPrize(ctx, s.prizeDraw[0]!, "you") === null) did.prizes = (did.prizes ?? 0) + 1;
  if (i === 60) { ctx.setMod(MOD.storesHatch, 1, "check", ctx.state.clock.shift + 3); if (buyHatch(ctx, "check") === null) did.hatch = ctx.state.player.kit.length; }
}

console.log("Residents alone, one era each:");
const all: Stats[] = [];
for (let k = 0; k < nSeeds; k++) {
  const st = era(seed0 + k, false);
  all.push(st);
  console.log(`  seed ${seed0 + k}: first chair at shift ${st.firstChair} (week ${Math.floor(st.firstChair / SHIFTS_PER_WEEK) + 1}), topped out ${st.topped}/${st.total}, trains ${st.full} full ${st.short} short, founded ${st.foundings.join(" ")}, mayor ${st.mayor}, chest ${st.chest}`);
  check(st.firstChair >= 0 && st.firstChair <= 3 * SHIFTS_PER_WEEK + 3, `seed ${seed0 + k}: first chair within about three weeks (got ${st.firstChair})`);
  check(st.topped >= 3 && st.topped <= 10, `seed ${seed0 + k}: three to ten schemes by week 8, the wall waiting on scarce goods (got ${st.topped})`);
}
check(all.some((x) => x.full > 0) && all.some((x) => x.short > 0), "trains leave both full and short");
check(all.reduce((a, x) => a + x.full, 0) > 0 && all.reduce((a, x) => a + x.short, 0) > 0, "full and short trains over the seeds");

console.log("With a scripted player:");
const ps = era(seed0, true);
console.log(`  topped out ${ps.topped}, trains ${ps.full} full ${ps.short} short, founded ${ps.foundings.join(" ")}, mayor ${ps.mayor}`);
console.log(`  player: ${JSON.stringify(did)}`);
check((did.placed ?? 0) > 20 && (did.loaded ?? 0) > 5 && (did.subscribed ?? 0) > 0 && (did.voted ?? 0) > 0, "the player places, loads, subscribes and votes");
// The book: charge is the one thing every resident has the same of, so a room adds nothing to it.
check((did.kitchen ?? 0) === 81, `a back kitchen is fitted and leaves the charge bank at 81 (got ${did.kitchen ?? "not fitted"})`);
check((did.hatch ?? 0) === 1, "the Stores hatch sells a winder's check");

// Pace: three eras unattended, then with a resident who places a few crates a day, one of them a scarce good.
function pace(seed: number, perDay: number, eras = 3): { marks: number[]; chose: number; plates: number; plateEra1: number; share: number[]; monument: number; bylaws: string[]; orders: number; works: string[] } {
  const w = new World(newWorld(seed)).use([townSystem]);
  const ctx = w.ctx;
  let base = baseOf(w), era0 = ctx.state.clock.era;
  const marks: number[] = [];
  const bylaws: string[] = [];
  let chose = 0, orders = 0, lastOrder = "";
  for (let i = 0; i < SHIFTS_PER_ERA * eras; i++) {
    w.soundWhistle();
    const s = town(ctx);
    if (ctx.state.clock.era !== era0) { era0 = ctx.state.clock.era; base = baseOf(w); }
    if (perDay && i % 3 === 0) {
      const sc = current(s);
      if (sc) {
        let n = perDay, scarce = 1;
        const gs = (Object.keys(stillNeeds(sc)) as Good[]).sort((a, b) => Number(SCARCE.includes(b)) - Number(SCARCE.includes(a)));
        for (const g of gs) {
          while (n > 0 && current(s) === sc && openSlots(sc, g).length) {
            if (SCARCE.includes(g)) { if (scarce <= 0) break; scarce--; }
            ctx.addGoods(g, 1);
            const r = playerPlace(ctx, g, 1);
            if (!r.ok) { ctx.takeGoods(g, 1); break; }
            n--;
          }
        }
      } else if (s.monument) { ctx.addGoods("plate", perDay); placeMonument(ctx, "you", "plate", perDay); }
    }
    if (!current(s) && s.draw.length && s.chairs.clerk?.holder === "you" && clerkPick(ctx, s.draw[s.draw.length - 1]!) === null) chose++;
    conserved(w, base, `pace seed ${seed} shift ${i}`);
    if (s.bylaw && bylaws.length < ctx.state.clock.era) bylaws.push(`${s.bylaw.key}@${s.bylaw.adopted}`);
    if (s.mayorOrder && `${s.mayorOrder.era}.${s.mayorOrder.week}` !== lastOrder) { lastOrder = `${s.mayorOrder.era}.${s.mayorOrder.week}`; orders++; }
    if ((i + 2) % SHIFTS_PER_ERA === 0) marks.push(s.schemes.filter((x) => x.toppedOut !== undefined).length);
  }
  const s = town(ctx);
  const mine = s.schemes.filter((x) => x.toppedOut !== undefined && x.topHolder === "you");
  const share = s.schemes.filter((x) => x.chosenBy === "you").map((x) => Math.round((100 * (x.shares.you ?? 0)) / Math.max(1, sum(x.shares))));
  return { marks, chose, plates: mine.length, plateEra1: mine.filter((x) => (x.toppedOut ?? 0) < SHIFTS_PER_ERA && x.no <= marks[0]!).length, share, monument: s.monument?.total ?? 0, bylaws, orders, works: Object.keys(s.works ?? {}) };
}
console.log("Pace, schemes topped out at the end of eras 1, 2 and 3 (era 1 ends with week 8):");
for (let k = 0; k < nSeeds; k++) {
  const a = pace(seed0 + k, 0, 4), b = pace(seed0 + k, 3);
  console.log(`  seed ${seed0 + k}: unattended ${a.marks.join(" / ")}, monument ${a.monument}; with a resident placing 3 a day ${b.marks.join(" / ")}, chose ${b.chose} schemes, plate on ${b.plates} (${b.plateEra1} in era 1), share in the schemes chosen ${b.share.join(" ")} percent, monument ${b.monument}`);
  console.log(`    by-laws ${a.bylaws.join(" ")}; Mayor's orders ${a.orders} in four eras; town works ${a.works.join(" ") || "none"}`);
  // Sixteen seeds measured: unattended, 8 to 13 schemes by the end of era 2 and 14 to 19 by era 3 (six of sixteen
  // finished), 18 or 19 by era 4. With a resident placing three a day, all sixteen finished in era 3. "About three
  // eras" unattended means the third or the fourth; the resident is the difference between the two.
  check(a.marks[1]! < 19 && a.marks[2]! >= 12 && a.marks[3]! >= 17, `seed ${seed0 + k}: an unattended wall stands in its third or fourth era (got ${a.marks.join("/")})`);
  check(b.marks[2] === 19 && b.marks[1]! > a.marks[1]!, `seed ${seed0 + k}: a resident's crates finish the wall in era 3 and put it ahead of the unattended town (got ${b.marks.join("/")} against ${a.marks.join("/")})`);
  check(a.bylaws.length >= 3 && a.bylaws.every((x) => Number(x.split("@")[1]) <= 20), `seed ${seed0 + k}: a by-law is adopted in the first week of every era (got ${a.bylaws.join(" ")})`);
  check(b.plateEra1 >= 1, `seed ${seed0 + k}: a resident tops one out as its largest shareholder within an era (got ${b.plateEra1})`);
  check(b.chose >= 1 && b.plates >= 1, `seed ${seed0 + k}: a resident who works at it chooses a scheme and takes a plate (chose ${b.chose}, plates ${b.plates})`);
  check(b.monument > 0, `seed ${seed0 + k}: the monument takes crates once the wall is finished`);
}
{
  const w = new World(newWorld(seed0)).use([townSystem]);
  for (let i = 0; i < 2 * SHIFTS_PER_WEEK - 3; i++) w.soundWhistle();
  const ag = agenda(w.ctx);
  console.log("Agenda before the first meeting:");
  for (const x of ag) console.log(`  ${x}`);
  w.soundWhistle(); w.soundWhistle(); w.soundWhistle(); w.soundWhistle();
  const lm = town(w.ctx).lastMeeting;
  console.log("The meeting as minuted:");
  for (const x of lm?.lines ?? []) console.log(`  ${x}`);
  check(ag.length >= 1 && !!lm && lm.lines.length >= 1, "a meeting posts an agenda and leaves a minute");
  for (let i = 0; i < 4 * SHIFTS_PER_WEEK - 4; i++) w.soundWhistle();
  console.log("Agenda before the week 6 meeting:");
  for (const x of agenda(w.ctx)) console.log(`  ${x}`);
  w.soundWhistle(); w.soundWhistle(); w.soundWhistle();
  console.log("The week 6 meeting as minuted:");
  for (const x of town(w.ctx).lastMeeting?.lines ?? []) console.log(`  ${x}`);
  const held = Object.values(town(w.ctx).chairs).map((x) => x!.holder);
  check(new Set(held).size === held.length, `no resident holds two chairs (${held.join(" ")})`);
}

// The Foreman's standing orders, the Mayor's order, the by-law vote, a town work, and articles for the mantelpiece.
{
  const w = new World(newWorld(seed0)).use([townSystem]);
  const ctx = w.ctx, s = town(ctx), f = ctx.state.flags;
  const base = baseOf(w);
  check(!!s.bylawVote && s.bylawVote.drafts.length === 3, "the by-law vote opens with the gates, three drafts");
  check(voteBylaw(ctx, "you", s.bylawVote!.drafts[2]!) === null && s.bylawVote!.votes.you === s.bylawVote!.drafts[2], "the player votes on the by-law");
  w.soundWhistle();
  const sc = current(s)!;
  const g = (Object.keys(stillNeeds(sc)) as Good[]).find((x) => !SCARCE.includes(x) && openSlots(sc, x).length >= 4)!;
  ctx.addGoods(g, 10);
  f["order.foreman.town.2"] = true; f["order.foreman.town.2.good"] = g;
  const before = sc.crates.you ?? 0;
  w.soundWhistle();
  const placed = (sc.crates.you ?? 0) - before;
  const wallSaid = ctx.state.notices.filter((n) => n.text.startsWith("Standing order, wall")).map((n) => n.text);
  console.log(`Standing orders: the wall order placed ${placed} of 10 ${g}: "${wallSaid[0] ?? "nothing said"}"`);
  check(placed === 4 && ctx.state.player.store[g] === 6 && wallSaid.length === 1, "the wall order puts four crates on the wall at a whistle and says so");
  delete f["order.foreman.town.2"];
  const o = s.orders.find((x) => x.label === "Friday")!;
  const tg = o.goods.find((x) => x.need - x.loaded >= 6)?.g ?? o.goods[0]!.g;
  const room = o.goods.find((x) => x.g === tg)!.need - o.goods.find((x) => x.g === tg)!.loaded;
  ctx.addGoods(tg, 16 - ctx.state.player.store[tg]);
  f["order.foreman.town.3"] = true; f["order.foreman.town.3.good"] = tg; f["order.foreman.town.3.keep"] = 10;
  w.soundWhistle();
  const trainSaid = ctx.state.notices.filter((n) => n.text.startsWith("Standing order, train")).map((n) => n.text);
  console.log(`  the train order loaded ${o.loaders.you?.[tg] ?? 0} ${tg} and kept ${ctx.state.player.store[tg]}: "${trainSaid[0] ?? "nothing said"}"`);
  check((o.loaders.you?.[tg] ?? 0) === Math.min(6, room) && ctx.state.player.store[tg] === 16 - Math.min(6, room) && trainSaid.length >= 1, "the train order loads what is above the number kept back and says so");
  delete f["order.foreman.town.3"];
  conserved(w, base, "after the standing orders");
  // The Mayor's order: from the chest, toward the shortest good on Friday's train, nothing to the Mayor's own crew.
  s.chairs.mayor = { holder: "you", from: ctx.state.clock.shift, until: ctx.state.clock.shift + 2 * SHIFTS_PER_WEEK };
  ctx.state.town.chest += 4000; s.ledger.src.check = (s.ledger.src.check ?? 0) + 4000;
  const opts = orderOptions(ctx);
  console.log(`  the Mayor's options: ${opts.map((x) => `${x.kind}: ${x.does} (${x.reason})`).join(" | ")}`);
  check(opts.some((x) => x.kind === "train") && giveOrder(ctx, "you", "train") === null && giveOrder(ctx, "you", "wall") !== null, "the Mayor gives one order a week");
  for (let i = 0; i < 6; i++) w.soundWhistle();
  const mo = s.mayorOrder;
  const crews = Object.keys(mo?.paid ?? {}).map((id) => ctx.resident(id)?.crewId);
  console.log(`  the order paid ${mo?.spent ?? 0} of ${mo?.amount ?? 0} cr to ${crews.length} residents`);
  check(!!mo && mo.spent > 0 && mo.spent <= mo.amount && !crews.includes(ctx.state.player.crewId), "the Mayor's order pays loaders from the chest, none of them in the Mayor's crew");
  conserved(w, base, "after the Mayor's order");
  // The Treasurer buys a town work from the chest.
  s.chairs.treasurer = { holder: "you", from: ctx.state.clock.shift, until: ctx.state.clock.shift + 2 * SHIFTS_PER_WEEK };
  if (s.chairs.mayor?.holder === "you") delete s.chairs.mayor;
  const chest0 = ctx.state.town.chest;
  const bought = buyWork(ctx, "you", "boxes");
  check(bought === null && ctx.state.town.chest === chest0 - 900 && buyWork(ctx, "you", "boxes") !== null, `the Treasurer buys window boxes from the chest once (${bought ?? "bought"})`);
  conserved(w, base, "after a town work");
  // Articles from every source the town hears of: a run sold, a slip paid, a hearing won.
  const n0 = ctx.state.player.articles.length;
  ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 10, credits: 310, road: "the gate to the 17-A bin" });
  ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 120, road: "the gate to the 17-A bin" });
  ctx.emit(EV.bet, { who: "you", stake: 100, returned: 260 });
  ctx.emit(EV.hearing, { lineId: "7-A", winner: "TIN OPENER", loser: "GANGER 7A", winnerWho: "you", who: "you" });
  const arts = ctx.state.player.articles.slice(n0);
  console.log(`  mantelpiece: ${arts.map((a) => `${a.name} (${a.docket})`).join(" | ")}`);
  check(arts.length === 4 && arts.some((a) => a.from === "the Tote") && arts.some((a) => a.name.startsWith("Kill plate")), "a run sold, a slip paid and a hearing won each leave an article on the mantelpiece");
  // Through the week's end: the by-law is adopted and the player's vote counted in their street.
  while (ctx.state.clock.shift < 21) w.soundWhistle();
  console.log(`  by-law: ${s.bylaw ? `${s.bylaw.key}, ${s.bylaw.carried}` : "none"}`);
  check(!!s.bylaw && !s.bylawVote, "the by-law is adopted at the end of the first week");
}

// The demo route on a fresh world, and a week of everything with every system.
const dw = new World(newWorld(seed0)).use([townSystem]);
const db = baseOf(dw);
demo(dw.ctx);
const ds = town(dw.ctx);
check(ds.schemes.filter((x) => x.toppedOut !== undefined).length >= 4 && !!current(ds) && !!ds.charter && ds.orders.length > 0, "demo: schemes built, one under scaffold, a charter open, a train loading");
conserved(dw, db, "after the demo set-up");
check(!!ds.issue && ds.bonds.length === 2, "demo: a bond issue open with two residents in");
check(demo(dw.ctx) === false, "demo sets up only once");

// Other places are being written alongside this one: count only errors raised by the town here.
let others = 0;
console.error = (...a: unknown[]) => { if (String(a[0]).includes(" of town ") || String(a[0]).includes("town.")) { failures++; origError(...a); } else others++; };
const ew = new World(newWorld(seed0)).use(SYSTEMS);
for (let i = 0; i < SHIFTS_PER_ERA + SHIFTS_PER_WEEK; i++) { ew.soundWhistle(); ew.docket(); }
if (others) console.log(`  (${others} errors from other systems ignored)`);
console.log(`Every system, an era and a week: town state ${Math.round(JSON.stringify(ew.state.places.town).length / 1024)} KB, ${town(ew.ctx).schemes.length} schemes opened, era ${ew.state.clock.era}`);

console.log(failures ? `FAILED: ${failures} errors` : "ok");
process.exit(failures ? 1 : 0);
