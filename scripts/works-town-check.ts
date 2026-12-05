/**
 * Headless check of the town: a simulated era on the real World with only the town's system, then the same with a
 * scripted player, then a week of everything with every system. Asserts the town founds its first chair within about
 * three weeks on its residents alone, tops out several schemes in an era but not all, sends trains both full and short,
 * and that crates and credits are conserved by the town's ledger at every whistle.
 *
 *   npx tsx scripts/works-town-check.ts [--seed N] [--seeds 5]
 */
import { World, newWorld } from "../works/core/world";
import { MOD } from "../works/core/keys";
import { GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Good } from "../works/core/types";
import { town as townSystem } from "../works/places/town/index";
import { SYSTEMS } from "../works/systems";
import {
  available, badge, current, demo, docket, fitRoom, holdings, lend, openSlots, playerLoad, playerPlace, raiseCharter, stand, subscribe,
  town, vote, buyHatch, clerkPick, pickPrize, placeMonument, stillNeeds, agenda,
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
  if (!s.house.rooms.includes("kitchen") && ctx.state.player.credits >= 1000 && fitRoom(ctx, "kitchen") === null) did.kitchen = ctx.state.player.chargeMax;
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
check((did.kitchen ?? 0) === 87, "a back kitchen adds 6 to the charge bank");
check((did.hatch ?? 0) === 1, "the Stores hatch sells a winder's check");

// Pace: three eras unattended, then with a resident who places a few crates a day, one of them a scarce good.
function pace(seed: number, perDay: number): { marks: number[]; chose: number; plates: number; plateEra1: number; share: number[]; monument: number } {
  const w = new World(newWorld(seed)).use([townSystem]);
  const ctx = w.ctx;
  let base = baseOf(w), era0 = ctx.state.clock.era;
  const marks: number[] = [];
  let chose = 0;
  for (let i = 0; i < SHIFTS_PER_ERA * 3; i++) {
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
    if ((i + 2) % SHIFTS_PER_ERA === 0) marks.push(s.schemes.filter((x) => x.toppedOut !== undefined).length);
  }
  const s = town(ctx);
  const mine = s.schemes.filter((x) => x.toppedOut !== undefined && x.topHolder === "you");
  const share = s.schemes.filter((x) => x.chosenBy === "you").map((x) => Math.round((100 * (x.shares.you ?? 0)) / Math.max(1, sum(x.shares))));
  return { marks, chose, plates: mine.length, plateEra1: mine.filter((x) => (x.toppedOut ?? 0) < SHIFTS_PER_ERA && x.no <= marks[0]!).length, share, monument: s.monument?.total ?? 0 };
}
console.log("Pace, schemes topped out at the end of eras 1, 2 and 3 (era 1 ends with week 8):");
for (let k = 0; k < nSeeds; k++) {
  const a = pace(seed0 + k, 0), b = pace(seed0 + k, 3);
  console.log(`  seed ${seed0 + k}: unattended ${a.marks.join(" / ")}, monument ${a.monument}; with a resident placing 3 a day ${b.marks.join(" / ")}, chose ${b.chose} schemes, plate on ${b.plates} (${b.plateEra1} in era 1), share in the schemes chosen ${b.share.join(" ")} percent, monument ${b.monument}`);
  check(a.marks[1]! < 19 && a.marks[2]! >= 15, `seed ${seed0 + k}: an unattended wall takes about three eras (got ${a.marks.join("/")})`);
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
