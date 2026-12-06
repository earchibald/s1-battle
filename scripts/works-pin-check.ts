/**
 * The pin against the best-paid row (keeper three, ruling R1d). A town of 24; the person does nothing for four weeks,
 * then is scripted from Monday of week 5 to the end of week 7 under one of two rules:
 *
 *   A  every open box takes the best-paid posting on offer (trade's bestPaidOffer);
 *   B  every open box takes the YOURS row's posting, the one that advances the pinned want most (the best-paid row
 *      only when YOURS offers none).
 *
 * Under both, the pinned want is bought or done as soon as its needs are in hand, and the next is pinned. The ruling
 * holds when B completes measurably more wants than A, and A earns no more than 15 in 100 more credits than B.
 *
 *   npx tsx scripts/works-pin-check.ts [--seeds 1961,1962,1963]
 *
 * Rooms are the town's wants. Until the town offers them through `wants()`, this script stands one in for it (from
 * the town's own ROOMS, bought with the town's own fitRoom) and says so; at integration the town's own are used.
 */
import { World, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import { GOODS, SHIFTS_PER_WEEK, type Ctx, type Good, type System, type Want } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { bestPaidOffer, companyOffers, firstOpenBox, homeOffers, postOffer } from "../works/places/trade/rules";
import { ROOMS } from "../works/places/town/model";
import { fitRoom, giveMonument, subscribe, town } from "../works/places/town/rules";
import { inHand, nearness, pinYours, pinOf, pins, setPin, wantsOf, yoursRow } from "../works/systems/goals/pin";

const args = process.argv.slice(2);
const seeds = (args[args.indexOf("--seeds") + 1] && args.includes("--seeds") ? args[args.indexOf("--seeds") + 1]! : "1961,1962,1963").split(",").map(Number);
const FROM = 4 * SHIFTS_PER_WEEK, TO = 7 * SHIFTS_PER_WEEK;

/** How many room wants the town itself offers the person. */
const townRooms = (ctx: Ctx) => { try { return (SYSTEMS.find((s) => s.id === "town")?.wants?.(ctx, "you") ?? []).filter((w) => /room/.test(w.id)).length; } catch { return 0; } };
let shimOn = false;
/** A stand-in for the town's room wants, used only while the town offers none. */
const roomShim: System = {
  id: "pinshim", title: "rooms (stand-in)",
  wants(ctx: Ctx, who: string): Want[] {
    if (who !== "you" || !shimOn) return [];
    const fitted: string[] = town(ctx).house?.rooms ?? [];
    return ROOMS.filter((r) => !fitted.includes(r.key)).map((r) => ({
      id: `pinshim.room.${r.key}`, title: `The ${r.name.toLowerCase()}`,
      needs: [...Object.entries(r.goods).map(([g, n]) => ({ of: "crates" as const, good: g as Good, have: ctx.held("you", g as Good), need: n ?? 0 })), { of: "cr" as const, have: ctx.state.player.credits, need: r.credits }],
      go: { place: "town", sub: "house" },
    }));
  },
};

/** Wants this script can buy or do with one press once their needs are in hand: a room, a charter share, a course. */
const DOABLE = /^(?:(?:town|pinshim)\.rooms?\.\w+|town\.charter|town\.monument)$/;
/**
 * The same choice under both rules: a room, nearest done first (rooms are what R1 is about: crates and credits), then a
 * charter share or a course of the monument. Wants done in person (an inset, a practical, a strongroom) are left to people.
 */
function choose(list: Want[]): Want | undefined {
  const open = list.filter((w) => !w.met && DOABLE.test(w.id));
  const rooms = open.filter((w) => /room/.test(w.id));
  return (rooms.length ? rooms : open).sort((a, b) => nearness(b) - nearness(a))[0];
}
/** Buy or do a want whose needs are in hand. True when something was done. */
function doWant(ctx: Ctx, w: Want): boolean {
  const m = w.id.match(/^(?:town|pinshim)\.rooms?\.(\w+)/);
  const cr = w.needs.find((n) => n.of === "cr");
  if (m) {
    const fault = fitRoom(ctx, m[1]!);
    if (fault) return false;
    if (w.id.startsWith("pinshim.")) ctx.emit(EV.wantMet, { who: "you", id: w.id });
    return true;
  }
  if (w.id === "town.charter" && cr) return subscribe(ctx, "you", cr.need) === null;
  if (w.id === "town.monument" && cr) return giveMonument(ctx, "you", cr.need) === null;
  return false;
}

interface Run { rule: "A" | "B"; seed: number; met: number; earned: number; held: number; homeBoxes: number; homeCrates: number; yoursPosted: number; homeOffered: number; source: string; titles: string[] }
function play(seed: number, rule: "A" | "B"): Run {
  const world = new World(newWorld(seed, "you", 24));
  world.use([...SYSTEMS, roomShim]);
  const ctx = world.ctx, st = world.state;
  while (st.clock.shift < FROM) world.soundWhistle();
  const shim = townRooms(ctx) === 0;
  shimOn = shim;
  let earned = 0, yoursPosted = 0, homeOffered = 0, done = 0, homeBoxes = 0, homeCrates = 0;
  const titles: string[] = [];
  const act = () => {
    for (let guard = 0; guard < 4; guard++) {
      const list = wantsOf(ctx, "you");
      let w = list.find((x) => x.id === pinOf(ctx, "you") && DOABLE.test(x.id));
      if (!w) { const c = choose(list); if (!c) break; pinYours(ctx, c); w = c; }
      if (!inHand(w)) break;
      if (!doWant(ctx, w)) { console.log(`  note: ${w.id} in hand and could not be done`); setPin(ctx, "you", null); break; }
      done++; titles.push(w.title);
    }
    for (let at = firstOpenBox(ctx, "you"); at !== null; at = firstOpenBox(ctx, "you")) {
      let ok = false;
      if (rule === "B") {
        const row = yoursRow(ctx, at);
        if (row && (row.trade || row.post)) {
          ok = (row.trade ? postOffer(ctx, "you", at, row.trade) : ctx.post("you", at, row.post!)).ok;
          if (ok) yoursPosted++;
        }
        const w = wantsOf(ctx, "you").find((x) => x.id === pinOf(ctx, "you"));
        const g = w?.needs.find((n) => n.of === "crates" && n.have < n.need)?.good;
        if (g && homeOffers(ctx, "you", at, g).length) homeOffered++;
      }
      if (!ok) {
        const best = bestPaidOffer(ctx, "you", at) ?? companyOffers(ctx)[0];
        ok = !!best && postOffer(ctx, "you", at, best).ok;
      }
      if (!ok) break;
    }
  };
  // Earned is the gross pay the postings brought in (waybills, crew sales, wants carried), counted as it is paid at the
  // whistle and not reduced by what was laid out at the gate or spent on a want (the keeper's reading of R1d).
  let settling = false;
  const add = ctx.addCredits.bind(ctx);
  ctx.addCredits = (n, why) => { if (settling && n > 0 && !/^Induction/.test(why)) earned += Math.round(n); add(n, why); };
  const stored = () => GOODS.reduce((a, g) => a + ctx.held("you", g), 0);
  while (st.clock.shift < TO) {
    act();
    const crates = stored();
    settling = true;
    world.soundWhistle();
    settling = false;
    const home = stored() - crates;
    if (home > 0) { homeBoxes++; homeCrates += home; }
  }
  const met = pins(ctx).met.you ?? 0;
  if (met !== done) console.log(`  note: seed ${seed} rule ${rule}: ${done} wants done by the script, ${met} counted met by goals`);
  return { rule, seed, met, earned, held: st.player.credits, homeBoxes, homeCrates, yoursPosted, homeOffered, source: shim ? "stand-in rooms" : "the town's own wants", titles };
}

let fails = 0;
const ok = (c: boolean, what: string) => { if (!c) { fails++; console.error(`FAIL: ${what}`); } else console.log(`ok: ${what}`); };
let aMet = 0, bMet = 0, aCr = 0, bCr = 0;
const t0 = Date.now();
for (const seed of seeds) {
  const a = play(seed, "A"), b = play(seed, "B");
  aMet += a.met; bMet += b.met; aCr += a.earned; bCr += b.earned;
  const say = (r: Run) => `${r.met} wants, earned ${r.earned} cr, held ${r.held} cr at the end, ${r.homeBoxes} boxes carrying ${r.homeCrates} crates home`;
  console.log(`seed ${seed} (${b.source}): A best-paid ${say(a)} | B the pin ${say(b)}${b.met ? `, ${(b.homeBoxes / b.met).toFixed(1)} boxes home a want` : ""}. B met: ${b.titles.join("; ") || "nothing"}.`);
}
console.log(`all seeds: A ${aMet} wants, ${aCr} cr; B ${bMet} wants, ${bCr} cr (${Math.round((Date.now() - t0) / 1000)} s)`);
ok(bMet > aMet, `the pin completes measurably more wants than the best-paid row (${bMet} against ${aMet})`);
ok(aCr <= 1.15 * bCr, `the best-paid row earns (gross pay of its postings) no more than 15 in 100 more credits (${aCr} against ${bCr}, ${bCr ? Math.round((100 * (aCr - bCr)) / bCr) : "n/a"} in 100)`);
process.exit(fails ? 1 : 0);
