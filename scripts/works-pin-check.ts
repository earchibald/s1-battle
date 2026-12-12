/**
 * The pin against the best-paid row (keeper three, ruling R1d). A town of 24; the person does nothing for four weeks,
 * then is scripted from Monday of week 5 to the end of week 7 under one of two rules:
 *
 *   A  every open box takes the best-paid posting on offer (trade's bestPaidOffer);
 *   B  every open box takes the YOURS row's posting, the one that advances the pinned want most (the best-paid row
 *      only when YOURS offers none). From the person's third week the row lists its ways side by side and leads with
 *      none; B then takes the first it lists (the sure ways come first, cheapest first).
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
import { GOODS, GOOD_LABEL, HOLD, SHIFTS_PER_WEEK, type Ctx, type Good, type System, type Want } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { bestPaidOffer, companyOffers, firstOpenBox, homeOffers, lineById, postHomeWant, postOffer, slice as tradeSlice } from "../works/places/trade/rules";
import { COURSE_BILL, ROOMS } from "../works/places/town/model";
import { fitRoom, layCourse, subscribe, town } from "../works/places/town/rules";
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
  if (w.id === "town.monument") return layCourse(ctx, "you") === null;
  return false;
}

interface Run { rule: "A" | "B" | "C"; seed: number; met: number; earned: number; held: number; homeBoxes: number; homeCrates: number; yoursPosted: number; homeOffered: number; wantsPosted: number; companyDock: number; ownDock: number; gateCarry: number; byNeighbour: number; byCarters: number; source: string; titles: string[] }
/** Pins taken, and of them those whose want asks a good off no dock the person's crew holds at the time (R8). */
const farGood = { pins: 0, far: 0 };
/**
 * The want B posts: the row's lead, or, after the person's first fortnight, when the row lists its ways side by side and
 * leads with none, the first listed way when that is a want (the sure ways come first, cheapest first).
 */
const leadWant = (row: ReturnType<typeof yoursRow>): Good | undefined => row?.postWant ?? (row?.side ? row.ways?.[0]?.want : undefined);
/** Wants for a hold home the Company's carters brought, of grit and coolant and of a made good (the third rule: none). */
const carted = { raw: 0, made: 0 };
function play(seed: number, rule: "A" | "B" | "C"): Run {
  const world = new World(newWorld(seed, "you", 24));
  world.use([...SYSTEMS, roomShim]);
  const ctx = world.ctx, st = world.state;
  while (st.clock.shift < FROM) world.soundWhistle();
  // C: rule B in a crew that holds no line (each line it takes is handed back to the Company at once), so that every
  // crate comes through the gate, the Company's docks or neighbours.
  const release = () => { if (rule === "C") for (const l of st.lines) if (l.holder === st.player.crewId) { l.holder = null; } };
  release();
  const shim = townRooms(ctx) === 0;
  shimOn = shim;
  let earned = 0, yoursPosted = 0, homeOffered = 0, done = 0, homeBoxes = 0, homeCrates = 0, wantsPosted = 0, companyDock = 0, ownDock = 0, gateCarry = 0, byNeighbour = 0, byCarters = 0;
  const seenEnds = new Set<string>();
  const titles: string[] = [];
  const act = () => {
    for (let guard = 0; guard < 4; guard++) {
      const list = wantsOf(ctx, "you");
      let w = list.find((x) => x.id === pinOf(ctx, "you") && DOABLE.test(x.id));
      if (!w) {
        const c = choose(list); if (!c) break; pinYours(ctx, c); w = c;
        if (rule === "B") {
          const own = new Set(st.lines.filter((l) => l.holder === st.player.crewId).map((l) => l.good));
          const goods = c.needs.filter((n) => n.of === "crates").map((n) => n.good);
          if (goods.length) { farGood.pins++; if (goods.some((g) => g && !own.has(g))) farGood.far++; }
        }
      }
      if (!inHand(w)) break;
      if (!doWant(ctx, w)) { console.log(`  note: ${w.id} in hand and could not be done`); setPin(ctx, "you", null); break; }
      done++; titles.push(w.title);
    }
    if (rule !== "A") {
      // B follows the YOURS row: a want posted for a hold home takes no box (R8), so it is posted first, as often as the
      // row leads with one; then each open box takes the row's posting. A box the row has no posting for is left open
      // and is worked on the Company's waybill at the call (R9).
      for (let k = 0; k < 4; k++) {
        const row = yoursRow(ctx, firstOpenBox(ctx, "you"));
        const lw = leadWant(row);
        if (!lw || postHomeWant(ctx, "you", lw) !== null) break;
        wantsPosted++;
      }
      for (let at = firstOpenBox(ctx, "you"); at !== null; at = firstOpenBox(ctx, "you")) {
        const row = yoursRow(ctx, at);
        const w = wantsOf(ctx, "you").find((x) => x.id === pinOf(ctx, "you"));
        const g = w?.needs.find((n) => n.of === "crates" && n.have < n.need)?.good;
        if (g && homeOffers(ctx, "you", at, g).length) homeOffered++;
        const lw = leadWant(row);
        if (lw && postHomeWant(ctx, "you", lw) === null) { wantsPosted++; continue; }
        if (!row || lw || row.anyPaid || !(row.trade || row.post)) {
          // The row has no posting for this box: the best-paid row, as rule A takes it.
          const best = bestPaidOffer(ctx, "you", at) ?? companyOffers(ctx)[0];
          if (!best || !postOffer(ctx, "you", at, best).ok) break;
          continue;
        }
        if (!(row.trade ? postOffer(ctx, "you", at, row.trade) : ctx.post("you", at, row.post!)).ok) break;
        yoursPosted++;
        const from = String((row.trade?.posting ?? row.post)?.data?.from ?? "");
        if (from.startsWith("dock:")) { const l = lineById(st, from.slice(5)); if (l?.holder === null) companyDock++; else ownDock++; } else if (from === "gate" || row.post) gateCarry++;
      }
      return;
    }
    for (let at = firstOpenBox(ctx, "you"); at !== null; at = firstOpenBox(ctx, "you")) {
      const best = bestPaidOffer(ctx, "you", at) ?? companyOffers(ctx)[0];
      if (!best || !postOffer(ctx, "you", at, best).ok) break;
    }
  };
  // Earned is the gross pay the postings brought in (waybills, crew sales, wants carried), counted as it is paid at the
  // whistle and not reduced by what was laid out at the gate or spent on a want (the keeper's reading of R1d).
  let settling = false;
  const add = ctx.addCredits.bind(ctx);
  ctx.addCredits = (n, why) => { if (settling && n > 0 && !/^Induction|want lapsed/.test(why)) earned += Math.round(n); add(n, why); };
  const stored = () => GOODS.reduce((a, g) => a + ctx.held("you", g), 0);
  while (st.clock.shift < TO) {
    release();
    act();
    const crates = stored();
    settling = true;
    world.soundWhistle();
    settling = false;
    for (const e of tradeSlice(ctx).wantLog ?? []) if (e.lineId === "home" && e.who === "you" && e.at === ctx.now() && !seenEnds.has(e.id)) {
      seenEnds.add(e.id);
      if (e.end === "filled") byNeighbour++; else if (e.end === "carters") { byCarters++; if (e.good === "grit" || e.good === "coolant") carted.raw++; else carted.made++; }
    }
    const home = stored() - crates;
    if (home > 0) { homeBoxes++; homeCrates += home; }
  }
  const met = pins(ctx).met.you ?? 0;
  if (met !== done) console.log(`  note: seed ${seed} rule ${rule}: ${done} wants done by the script, ${met} counted met by goals`);
  return { rule, seed, met, earned, held: st.player.credits, homeBoxes, homeCrates, yoursPosted, homeOffered, wantsPosted, companyDock, ownDock, gateCarry, byNeighbour, byCarters, source: shim ? "stand-in rooms" : "the town's own wants", titles };
}

let fails = 0;
const ok = (c: boolean, what: string) => { if (!c) { fails++; console.error(`FAIL: ${what}`); } else console.log(`ok: ${what}`); };
let aMet = 0, bMet = 0, aCr = 0, bCr = 0;
const t0 = Date.now();
// R8's bills, as the town prints them: three to five holds of two or three goods, at most one the gate always sells,
// about a third of keeper three's credits, and no two rooms asking the same pair.
const RAW_G = ["grit", "coolant"];
const k3credits: Record<string, number> = { door: 320, kitchen: 760, attic: 1000, shed: 760, glasshouse: 880 };
const bills = [...ROOMS.map((r) => ({ name: r.name, key: r.key, goods: r.goods as Record<string, number>, credits: r.credits })), { name: "A course of the monument", key: "course", goods: COURSE_BILL.goods as Record<string, number>, credits: COURSE_BILL.credits }];
console.log("| Want | Bill | Holds | Gate goods | Credits (was) |");
for (const b of bills) {
  const gs = Object.entries(b.goods).filter(([, n]) => n > 0), holds = gs.reduce((a, [, n]) => a + n, 0) / HOLD;
  const raw = gs.filter(([g]) => RAW_G.includes(g)).length;
  console.log(`| ${b.name} | ${gs.map(([g, n]) => `${n} ${GOOD_LABEL[g as Good]}`).join(", ")} | ${holds} | ${raw} | ${b.credits} (${k3credits[b.key] ?? 960}) |`);
  ok(gs.length >= 2 && gs.length <= 3 && holds >= 3 && holds <= 5 && raw <= 1, `${b.name}: ${holds} holds of ${gs.length} goods, ${raw} the gate always sells`);
  ok(b.credits <= 0.4 * (k3credits[b.key] ?? 960), `${b.name}: ${b.credits} cr, about a third of ${k3credits[b.key] ?? 960}`);
}
for (let i = 0; i < ROOMS.length; i++) for (let j = i + 1; j < ROOMS.length; j++) {
  const shared = Object.keys(ROOMS[i]!.goods).filter((g) => g in ROOMS[j]!.goods);
  ok(shared.length < 2, `${ROOMS[i]!.name} and ${ROOMS[j]!.name} share ${shared.length < 2 ? "no pair" : shared.join(" and ")}`);
}
console.log("| Seed | A best-paid: wants, earned, held | B YOURS: wants, earned, held | B's crates: own dock, Company dock, gate, wants posted | B in 100 of A |");
for (const seed of seeds) {
  const a = play(seed, "A"), b = play(seed, "B");
  aMet += a.met; bMet += b.met; aCr += a.earned; bCr += b.earned;
  const pct = a.earned ? Math.round((100 * b.earned) / a.earned) : 100;
  console.log(`| ${seed} | ${a.met}, ${a.earned}, ${a.held} | ${b.met}, ${b.earned}, ${b.held} | ${b.ownDock}, ${b.companyDock}, ${b.gateCarry}, ${b.wantsPosted} | ${pct} |`);
  console.log(`  B met: ${b.titles.join("; ") || "nothing"}. B's wants for a hold home: ${b.byNeighbour} carried by a neighbour, ${b.byCarters} by the Company's carters.`);
  // Keeper four, ruling R8: on every seed the pin-follower completes at least two wants more than the best-paid rule and
  // earns no less than 80 in 100 of it (keeper three held it pooled, at 15 in 100 more for the best-paid rule).
  ok(b.met >= a.met + 2, `seed ${seed}: the pin completes at least two wants more than the best-paid row (${b.met} against ${a.met})`);
  ok(b.earned >= 0.8 * a.earned, `seed ${seed}: the pin earns no less than 80 in 100 of the best-paid row (${b.earned} against ${a.earned}, ${pct} in 100)`);
  // A resident whose crew holds no line can still complete every want: through the gate, the Company's docks and neighbours.
  const c = play(seed, "C");
  console.log(`  C, the pin in a crew with no line: ${c.met} wants (${c.titles.join("; ") || "nothing"}), earned ${c.earned} cr; crates by the gate ${c.gateCarry}, Company docks ${c.companyDock}, wants posted ${c.wantsPosted} (${c.byNeighbour} by a neighbour, ${c.byCarters} by the carters).`);
  ok(c.met >= a.met + 2 && c.ownDock === 0, `seed ${seed}: a crew with no line completes wants by the gate, the Company and neighbours (${c.met})`);
}
console.log(`all seeds: A ${aMet} wants, ${aCr} cr; B ${bMet} wants, ${bCr} cr (${Math.round((Date.now() - t0) / 1000)} s)`);
console.log(`R8: of B's ${farGood.pins} pins, ${farGood.far} asked a good off a dock the person's crew did not hold at the time.`);
ok(farGood.far === farGood.pins, "every pinned want asked at least one good off a dock the crew did not hold");
// The third rule of the depth report: the carters bring a want for a hold home of grit or coolant only; a made good comes
// by a neighbour or by a box.
console.log(`The carters brought ${carted.raw} wants home of grit or coolant and ${carted.made} of a made good.`);
ok(carted.made === 0, "the Company's carters brought no want for a hold home of a made good");
process.exit(fails ? 1 : 0);
