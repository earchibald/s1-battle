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
  town, vote, buyHatch, clerkPick, pickPrize,
} from "../works/places/town/rules";
import { SCHEME_BY_KEY } from "../works/places/town/model";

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
  if (s.charter && ctx.state.player.credits > 120 && subscribe(ctx, "you", 20) === null) did.subscribed = (did.subscribed ?? 0) + 1;
  if (s.election) {
    if (!s.election.candidates.includes("you") && stand(ctx, "you") === null) did.stood = (did.stood ?? 0) + 1;
    if (!s.election.votes.you && vote(ctx, "you", "you") === null) did.voted = (did.voted ?? 0) + 1;
  }
  if (s.issue && ctx.state.player.credits > 200 && lend(ctx, "you", 50) === null) did.lent = (did.lent ?? 0) + 1;
  if (!s.house.rooms.includes("kitchen") && fitRoom(ctx, "kitchen") === null) did.kitchen = ctx.state.player.chargeMax;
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
  check(st.topped >= 4 && st.topped < st.total, `seed ${seed0 + k}: several schemes but not all (got ${st.topped})`);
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
