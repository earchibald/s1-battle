/**
 * Headless check of the Offices at night (works/places/offices): the port of the sixth paper model, played by scripted visitors.
 *
 *   npx tsx scripts/works-offices-check.ts [visits]
 *
 * 1. Set cases carried over from the paper model's smoke test: the doorway, the listening tick, overtime won and lost.
 * 2. Random play, with the paper model's invariants checked after every step.
 * 3. Determinism: the same seed plays the same visit.
 * 4. Scripted visits alone, with the rules as the testers had them (rounds learned by lamp or by reading) and as the
 *    prototype posts them (rounds on the briefing sheet), set beside the paper model's own table
 *    (python3 scripts/works-models/offices6_sim.py 200, competent, alone).
 * 5. The place in the town: clock in, a scripted visit, the docket, credits, the whistle, the other visitors.
 */
import { World, looksIn, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import * as E from "../works/places/offices/model";
import * as N from "../works/places/offices/night";
import { offices } from "../works/places/offices/index";
import { advise, adviseNext, blindSpots, coversOf, follows, mateUpkeep, ORDERS, partnerPlan, scriptedVisit, sendHome, torchCalled } from "../works/places/offices/policy";
import type { Order } from "../works/places/offices/policy";
import { SHIFT_WAGE, STARTING_PURSE } from "../works/core/types";

let failures = 0;
function ok(cond: unknown, what: string): void { if (!cond) { failures++; console.error("FAILED: " + what); } }
const visits = Number(process.argv[2]) || 200;
/** `--people 6`: the town's size for the parts played in a town (3, 6, 12 or 24 occupied houses). */
const people = process.argv.includes("--people") ? Number(process.argv[process.argv.indexOf("--people") + 1]) || 24 : 24;

function fresh(seed: number, tenders: string[], opts: E.NightOpts = {}): E.Visit {
  const names = ["a", "b", "c"];
  return E.newVisit(seed, E.genDepartment(seed, seed), tenders.map((t, i) => E.newPerson(names[i]!, t)), opts);
}
const idle: E.Plan = { me: [["stay", null], ["stay", null], ["stay", null]], bot: null };
const hide: E.Plan = { me: [["hide", null], ["hide", null], ["hide", null]], bot: null };
const plan = (p: E.Plan): E.Plan => ({ me: p.me.map((a) => [...a] as E.Act), bot: p.bot });

// ---- 1. set cases
for (let i = 0; i < 40; i++) {
  // The doorway: walk into the watchman's room on the tick he walks out of it into yours; nothing may hold you afterwards.
  let s = fresh(i, ["trolley", "porter"]);
  for (const r of s.rooms) r.door = null;
  for (const p of s.people) { p.room = 1; p.entered = [0, 1, 2, 3]; }
  s.watch = 2; s.dir = -1;
  let d = E.go(s, ["a", "b"], 2);
  ok(s.watch === 1 && d.text.some((t) => t.includes("passed the watchman")), "passing the watchman in a doorway");
  d = E.go(s, ["a", "b"], 3); ok(d.ok && d.text[0]!.startsWith("Room 3"), "walking on after the doorway");
  s.watch = 2; s.dir = 1; s.divert = null;
  d = E.go(s, ["a", "b"], "back");
  ok(s.watch === 3 && d.ok && E.P(s, "a").spot === s.rooms[2]!.spots.length - 1, "walking back puts you at the far door");
  // A noise on the landing: he comes, listens for exactly one tick, and goes back to his round.
  s.watch = 4; s.dir = 1; s.divert = 3; s.wait = E.LISTEN;
  d = E.go(s, ["a"], 3);
  ok(s.watch === 3 && d.text.some((t) => t.includes("THE WATCHMAN IS IN THIS ROOM")), "the watchman comes to a noise");
  ok(!E.leave(s, E.P(s, "a")).ok, "nobody leaves a landing the watchman is on");
  s.wmRound = [0, 0, 0];
  E.resolve(s, { a: plan(hide) });
  const a0 = E.P(s, "a");
  ok(a0.out === null && s.watch === 4 && s.divert === null, "he listens for one turn and goes");
  ok(a0.charge === E.CH_IN && a0.boxes === E.CARD - 5 && a0.turns === 1 && a0.walks === 4, "a free turn still fills a box");
  ok(E.leave(s, a0).ok, "leaving a landing the watchman has left");
  // Overtime won: the card fills two rooms from the lift with the watchman far behind.
  s = fresh(i, ["trolley", "porter"]);
  for (const r of s.rooms) r.door = null;
  let a = E.P(s, "a"); const b = E.P(s, "b");
  a.room = 5; a.boxes = 1; a.hands = [E.art(E.mkRng(i), "furniture")];
  s.watch = 0; s.rest = 2; s.dir = -1;
  d = E.go(s, ["a"], "back");
  ok(a.over && a.out === null && s.watch === 0 && s.home !== null && s.home.room === 0, "a full card puts you on overtime");
  ok(E.resolve(s, { a: plan(idle) })[0]!.includes("card is full") && s.watch === 0 && E.checkPlans(s, { a: plan(idle) }).length > 0, "a full card plays no turn and no tick passes");
  d = E.go(s, ["b"], 1); ok(s.watch === 1 && b.out === null, "a partner's walk is a tick too");
  ok(E.heldUp(s, 4) !== null && !E.go(s, ["a"], "back").ok, "nothing moves while the watchman stands over somebody");
  s.wmRound = [0, 0, 0];
  E.resolve(s, { b: plan(hide) }); ok(s.watch === 2 && a.out === null && b.out === null, "he walks on toward the one on overtime");
  d = E.go(s, ["a"], "back");
  ok(a.out === "shown out" && !a.hands.length && s.stats.overCaught === 1 && s.rooms[3]!.floor.length > 0, "overtime lost: shown out, and what was in hand falls");
  s = fresh(i, ["trolley"]);
  a = E.P(s, "a"); a.room = 5; a.boxes = 1; s.watch = 0; s.rest = 2;
  E.go(s, ["a"], "back"); E.go(s, ["a"], "back");
  ok(a.out === null && s.watch === 1 && !E.punchClock(s, a).ok && E.leave(s, a).ok && E.howLeft(a).includes("overtime"), "overtime won: out by the second landing a tick ahead");
  s = fresh(i, ["trolley"]);
  a = E.P(s, "a"); a.room = 4; a.boxes = 1; s.watch = 2; s.dir = 1;
  E.go(s, ["a"], "back");
  ok(a.out === "shown out", "a card that fills under his eye");
}

// ---- 2. random play
function check(s: E.Visit, where: string): void {
  const ids: number[] = [];
  for (const r of s.rooms) {
    ids.push(...r.floor.map((x) => x.id), ...(r.shelf ?? []).map((x) => x.id));
    for (const bx of E.boxesOf(r)) for (const layer of bx.layers.slice(bx.searched)) ids.push(...layer.map((x) => x.id));
    ok((r.shelf ?? []).length <= E.SHELF, "shelf over full " + where);
  }
  for (const p of s.people) {
    ids.push(...E.carried(p).map((x) => x.id), ...p.sent.map((x) => x.id));
    ok(p.boxes >= 0 && E.held(p) <= E.HANDS && p.pockets.length <= E.POCKETS && p.tender.load.length <= p.tender.frame, "carrying more than the rules allow " + where);
    ok(p.turns + p.walks === E.CARD + E.CLOCK_ADDS * p.clocked.length - p.boxes, "a box was filled by something other than a turn or a walk " + where);
    if (p.out === null) {
      ok(p.over === p.boxes <= 0, "overtime and the card disagree " + where);
      ok(!(p.over && p.room === s.watch && s.watch !== 0), "the watchman is standing over somebody on overtime " + where);
    } else ok(p.cover === null, "left the building still in cover " + where);
  }
  ids.push(...s.ring.map((x) => x.id));
  ok(ids.length === new Set(ids).size, "an article is in two places " + where);
}
let randomShown = 0, randomWalked = 0;
for (let i = 0; i < visits; i++) {
  const rng = E.mkRng(i * 31 + 7), tenders = Object.keys(E.TENDERS);
  const s = fresh(i, [rng.choice(tenders), rng.choice(tenders)], { publicRounds: i % 2 === 0, shelf: i % 3 === 0 });
  for (let step = 0; step < 70; step++) {
    const live = s.people.filter((p) => p.out === null);
    if (!live.length) break;
    const lead = rng.choice(live), idx = lead.room, room = s.rooms[idx]!, grp = live.filter((p) => p.room === idx);
    const names: (string | null)[] = [...room.things.map((t) => t.name), "door", "nothing", ...room.cover.map((c) => c.name), ...room.spots, ...room.floor.map((a) => `#${a.id}`), null];
    if (rng.random() < 0.55 || E.wmIn(s, idx)) {
      const plans: Record<string, E.Plan> = {};
      for (const p of grp) {
        if (rng.random() < 0.15) continue;
        const forms = E.carried(p).filter((a) => a.memo).map((a) => `#${a.id}`);
        plans[p.name] = {
          me: [0, 1, 2].map(() => [rng.choice([...E.VERBS, "dance"]) as E.Verb, rng.choice([...names, ...forms])] as E.Act),
          bot: rng.random() < 0.5 ? null : [rng.randrange(3), rng.choice([...E.BOT_VERBS, "sing"]) as E.BotVerb, rng.choice([...names, p.name, "3", "99"])],
        };
      }
      if (!Object.keys(plans).length) plans[lead.name] = plan(hide);
      const text = E.resolve(s, plans).join("\n");
      ok(!/[·—]|undefined|NaN/.test(text), "bad text in a turn: " + text.slice(0, 200));
      check(s, `seed ${i} after a turn`);
    }
    const here = grp.filter((p) => p.out === null);
    if (!here.length) continue;
    const who = here.filter(() => rng.random() < 0.8).map((p) => p.name);
    if (!who.length) who.push(here[0]!.name);
    const mv = rng.choice(["on", "on", "key", "back", "back", "stay", "leave", "free", "free"]);
    if (who.some((n) => E.P(s, n).over) && rng.random() < 0.6) {
      const w = E.liftWalks(s, idx)[0]!;
      if (w.walks === 0) for (const n of who) E.leave(s, E.P(s, n));
      else { const nxt = E.path(idx, w.lift)[1]!; E.go(s, who, room.exits.includes(nxt) ? nxt : "back"); }
    } else if ((mv === "on" || mv === "key") && room.exits.length) E.go(s, who, rng.choice(room.exits), mv === "key");
    else if (mv === "back") E.go(s, who, "back");
    else if (mv === "leave") for (const n of who) E.leave(s, E.P(s, n));
    else if (mv === "free") for (const n of who) {
      const q = E.P(s, n), stuff = [...E.carried(q).map((a) => `#${a.id}`), ...(s.rooms[q.room]!.shelf ?? []).map((a) => `#${a.id}`), "#1"];
      const act = rng.randrange(7), id = rng.choice(stuff);
      if (act === 0) E.tube(s, q, stuff.slice(0, 5));
      else if (act === 1) E.punchClock(s, q);
      else if (act === 2) E.board(s, q);
      else if (act === 3) E.offShelf(s, q, id);
      else if (act === 4) E.drop(s, q, id);
      else if (act === 5) E.load(s, q, id);
      else E.stow(s, q);
    }
    check(s, `seed ${i} after a move`);
    E.projectWatch(s, 8);
  }
  for (const p of s.people) { randomShown += Number(p.out === "shown out"); randomWalked += Number(p.out === "walked out"); }
  ok(JSON.stringify(JSON.parse(JSON.stringify(s))) === JSON.stringify(s), "a visit does not survive JSON");
}
console.log(`set cases and ${visits} random visits by pairs: ${randomShown} people shown out, ${randomWalked} walked out.`);

// ---- 3 and 4. scripted visits
interface Row { perCharge: number; pay: number; charge: number; prize: number; back: number; walks: number; turns: number; unused: number; overtime: number; shown: number; wm: number; idle: number; stuck: number; wages: number }
function run(tender: string, opts: E.NightOpts, n: number): Row {
  const sum: Row = { perCharge: 0, pay: 0, charge: 0, prize: 0, back: 0, walks: 0, turns: 0, unused: 0, overtime: 0, shown: 0, wm: 0, idle: 0, stuck: 0, wages: 0 };
  for (let sd = 1000; sd < 1000 + n; sd++) {
    const s = fresh(sd, [tender], opts), p = s.people[0]!;
    let t;
    try { t = scriptedVisit(s, "a"); } catch (e) { failures++; console.error(`scripted visit ${tender} ${sd}:`, e); continue; }
    check(s, `scripted ${tender} ${sd}`);
    ok(p.out !== null, `scripted ${tender} ${sd} never left`);
    const pay = E.pay(p);
    sum.perCharge += pay / p.charge; sum.pay += pay; sum.charge += p.charge; sum.walks += p.walks; sum.turns += p.turns; sum.unused += p.boxes; sum.wages += p.wages;
    sum.prize += Number(p.out === "walked out" && E.carried(p).some((x) => x.hands === 2)); sum.back += Number(s.seen.includes(6));
    sum.overtime += Number(p.over); sum.shown += Number(p.out === "shown out"); sum.wm += s.stats.wmPersonTurns; sum.idle += t.idleHides; sum.stuck += Number(t.notes.some((x) => x.startsWith("stuck")));
  }
  for (const k of Object.keys(sum) as (keyof Row)[]) sum[k] /= n;
  return sum;
}
{
  const one = (seed: number) => { const s = fresh(seed, ["fixer"], { publicRounds: true, book: true }); scriptedVisit(s, "a"); return JSON.stringify(s); };
  ok(one(1234) === one(1234) && one(77) === one(77), "the same seed plays the same visit");
  ok(one(1234) !== one(1235), "different seeds play different visits");
  const d1 = JSON.stringify(E.genDepartment(5, 100)), d2 = E.genDepartment(5, 200);
  ok(d1 === JSON.stringify(E.genDepartment(5, 100)), "a department is the same for the same seeds");
  const lay = (rooms: E.Room[]) => JSON.stringify(rooms.map((r) => [r.kind, r.dark, r.door?.force ?? 0, r.cover.length, r.things.map((t) => t.name)]));
  ok(lay(JSON.parse(d1)) === lay(d2), "the layout is fixed by the layout seed whatever the night");
}
// The paper model's table for one visitor alone (offices6_sim.py 200): pay a charge, pay, charge, prize, back office, walking, turns, unused, overtime, shown out.
const PAPER: Record<string, number[]> = {
  trolley: [15.2, 282, 17.0, 0, 0.46, 7.5, 5.2, 3.2, 0.03, 0],
  fixer: [27.2, 558, 20.6, 0.46, 1.0, 9.0, 7.0, 1.0, 0.18, 0],
  sneak: [28.0, 563, 20.1, 0.38, 1.0, 9.0, 6.7, 1.3, 0.02, 0],
  porter: [26.4, 528, 20.0, 0, 1.0, 9.1, 6.8, 1.1, 0.10, 0],
};
const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
const f1 = (x: number) => x.toFixed(1).padStart(5);
const line = (label: string, r: number[]) =>
  `  ${label.padEnd(30)} pay/charge ${f1(r[0]!)}  pay ${Math.round(r[1]!).toString().padStart(4)}  charge ${f1(r[2]!)}  prize ${pct(r[3]!)}  back office ${pct(r[4]!)}  boxes: walking ${f1(r[5]!)}, turns ${f1(r[6]!)}, unused ${f1(r[7]!)}  overtime ${pct(r[8]!)}  shown out ${pct(r[9]!)}`;
const cells = (r: Row) => [r.perCharge, r.pay, r.charge, r.prize, r.back, r.walks, r.turns, r.unused, r.overtime, r.shown];
console.log(`\nScripted visitors alone, ${visits} visits each (hauling pays ${E.HAUL} a charge; VALUE ${E.VALUE}, WAGE ${E.WAGE}, card ${E.CARD} + ${E.CLOCK_ADDS}):`);
const rows: Record<string, Row> = {};
for (const tender of Object.keys(PAPER)) {
  const asTested = run(tender, {}, visits), posted = run(tender, { publicRounds: true, book: true }, visits);
  rows[tender] = posted;
  console.log(` ${tender}`);
  console.log(line("paper model (Python)", PAPER[tender]!));
  console.log(line("this port, rules as tested", cells(asTested)));
  console.log(line("this port, rounds posted", cells(posted)) + `  (turns under the watchman ${posted.wm.toFixed(1)}, only hiding ${posted.idle.toFixed(1)}; stuck at a door ${pct(posted.stuck)})`);
  ok(asTested.shown <= 0.05, `${tender}: a scripted visitor should hardly ever be shown out (${asTested.shown})`);
  ok(Math.abs(asTested.perCharge - PAPER[tender]![0]!) < 8, `${tender}: pay a charge ${asTested.perCharge.toFixed(1)} is far from the paper model's ${PAPER[tender]![0]}`);
  ok(Math.abs(asTested.walks + asTested.turns + asTested.unused - (E.CARD + E.CLOCK_ADDS * (asTested.back > 0.5 ? 1 : 0.5))) < 4, `${tender}: the card does not add up`);
}

// ---- 5. the place in the town
{
  const world = new World(newWorld(1961, "you", people));
  world.use([offices]);
  const ctx = world.ctx, st = world.state, S = N.sl(ctx);
  const seen: string[] = [];
  ctx.on(EV.visit, (p) => seen.push(`visit:${p.who}`));
  ctx.on(EV.strongroom, (p) => seen.push(`strongroom:${p.who}`));
  ctx.on(EV.memo, (p) => seen.push(`memo:${p.kind}`));
  ok(N.openTonight(ctx).length === 1 && N.openTonight(ctx)[0]!.id === "enquiries", "week 1 opens Enquiries");
  ok(N.docket(ctx).length >= 1 && N.docket(ctx).every((l) => !!l.pay), "every docket line says what it pays");
  // R6: in a resident's first days the Offices put on the docket only what can be acted on now: the visit, a signature, the out-tray.
  ok(ctx.newcomer() && N.docket(ctx).every((l) => !/Minutes|Pending file|strongroom|basement|Board floor/.test(l.text)), "a newcomer's docket carries only what they can act on now");
  // R7: the Offices name the box a visit takes, never "tonight": at 06.00 it may be the 14.00 box, at 22.00 the 06.00 one.
  ok(N.docket(ctx).every((l) => !/tonight/i.test(l.text)) && N.docket(ctx)[0]!.text.includes(`the ${N.hourOf(ctx.boxes()[0]!)} box on your day sheet`), `the docket names the box a visit takes (${N.docket(ctx)[0]!.text})`);
  // R1(b): the strongroom of the week is a want a resident may pin, met when it opens.
  const wantsMet: string[] = [];
  ctx.on(EV.wantMet, (q) => { if (q.who === "you") wantsMet.push(String(q.id)); });
  ok(N.wants(ctx, "you").length === 1 && N.wants(ctx, "you")[0]!.id === N.strongroomWant(N.rotaDept(ctx)) && N.wants(ctx, "you")[0]!.needs.length > 0, "the strongroom of the week is offered as a want");
  let visitsDone = 0, strongrooms = 0, paid = 0, spent = 0, credited = 0;
  for (let shift = 0; shift < 63; shift++) {
    if (shift % 2 === 0) {
      const credits = st.player.credits, charge = st.player.charge;
      const d = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
      ok(d.ok, "clocking in: " + d.text.join(" "));
      const s = S.night!.visit, p = N.me(ctx)!;
      ok(st.player.charge === charge - E.CH_IN, "clocking in takes 6 charge");
      ok(ctx.posting("you", ctx.boxes()[0]!)?.kind === "offices", "a visit to the Offices takes the next box on the sheet");
      ok(N.badge(ctx) === "12 boxes" && N.docket(ctx)[0]!.text.includes("clocked in"), "badge and docket while inside");
      if (shift === 4) {
        // Left inside at the whistle: shown out, the tube kept.
        ok(N.walk(ctx, 1).ok, "walking on");
        world.soundWhistle();
        ok(!S.inside && S.debrief !== null && S.debrief.shownOut, "the whistle shows out anyone still inside");
        continue;
      }
      scriptedVisit(s, "you");
      ctx.spendCharge(Math.min(st.player.charge, p.charge - E.CH_IN), "the scripted visitor's rooms and turns");
      if (E.strongroomOf(s).open) strongrooms++;
      // The scripted visitor plays the model directly, so the place is told when it is over, as the screen would tell it.
      ok(p.out !== null, "the scripted visitor left");
      N.sync(ctx);
      const db = S.debrief!;
      ok(db !== null && !S.inside, "a debrief after the visit");
      ok(st.player.credits === credits + db.credits, "the debrief's credits are what was paid");
      ok(db.pay === db.items.reduce((a2, x) => a2 + x.value, 0) + db.wages, "pay is everything brought out plus wages");
      ok(db.credits === db.wages + db.items.filter((x) => x.fate === "sold").reduce((a2, x) => a2 + x.value, 0), "only paper, small things and wage packets are credited");
      // One visit a box: the box this visit took is spent, and a second clock-in this shift is refused.
      const again = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
      ok(!again.ok && /One visit a box/.test(again.text[0] ?? "") && !S.inside && st.player.credits === credits + db.credits, `a second visit on the same box is refused (${again.text[0]})`);
      visitsDone++; paid += db.pay; spent += db.charge; credited += db.credits;
    }
    world.soundWhistle();
    ok(JSON.stringify(JSON.parse(JSON.stringify(st))) === JSON.stringify(st), "state does not survive JSON at shift " + shift);
  }
  ok(wantsMet.length > 0 && wantsMet.every((id) => id.startsWith("offices.strongroom.")), `a strongroom opened meets the want (${wantsMet.length} met)`);
  ok(!ctx.newcomer() && N.docket(ctx).some((l) => /strongroom|Pending file|Minutes/.test(l.text)), "after the first days the docket carries the week's strongroom and the town's papers again");
  const visitors = st.notices.filter((x) => x.place === "offices" && x.cause !== st.player.name && x.cause !== "The Company");
  ok(visitors.length > (people >= 12 ? 5 : 0), `the other visitors post notices (${visitors.length})`);
  ok(visitors.every((x) => !!x.cause), "every visitor's notice names its cause");
  ok(seen.some((x) => x.startsWith("visit:r")) && seen.some((x) => x === "visit:you"), "visits are announced for the player and for residents");
  // The floors: one department a floor a week. Ground alternates; the second floor opens in week 3; the first needs the town's flag.
  ok(N.rotaDept(ctx).id === "post", "week 4 opens the Post Room on the ground floor");
  ok(N.rotaDept(ctx, -1)?.id === "post" && N.rotaDept(ctx, 21 * 8)?.id === "enquiries", "the rota holds across the turn of an era");
  ok(N.openTonight(ctx).some((d) => d.floor === "Second floor") && !N.openTonight(ctx).some((d) => d.floor === "First floor"), "week 4: second floor open, first floor shut without a Winding house");
  ok(N.floors(ctx).length === 5 && N.floors(ctx).every((f) => f.why.length > 10 && !!f.cause), "every floor states at the door why it is open or shut, and who caused it");
  st.flags["offices.firstFloor"] = true;
  ok(N.openTonight(ctx).some((d) => d.floor === "First floor"), "a Winding house opens the first floor");
  ok(!N.openTonight(ctx).some((d) => d.basement), "week 4: the basement is shut while the pumps are off the levels");
  ctx.setMod("offices.basementDry", 1, "check");
  ok(N.openTonight(ctx).some((d) => d.basement), "a dry basement opens the Boiler House");
  ok(N.BASEMENT.gen.mult > 1 && N.cardOf(N.deptById("secretary")) < E.CARD && N.cardOf(N.BASEMENT) === E.CARD, "deeper floors hold dearer articles, and only the Board floor's card is short");
  ok(N.floors(ctx).every((f) => f.ask.label.length > 3 && f.ask.text.length > 20) && new Set(N.floors(ctx).map((f) => f.ask.label)).size === 5, "every floor states the one thing it asks, and no two ask the same");
  ok(/Winding house: /.test(N.windingHouse(ctx)), "the first floor's door says how far the Winding house has got, with no town in the world");
  st.places.town = { schemes: [{ key: "school", rows: [{ slots: [{ by: "r1" }, { by: null }] }], toppedOut: 5 }, { key: "windingHouse", rows: [{ slots: [{ by: "r1" }, { by: "you" }, { by: null }] }, { slots: [{ by: null }] }] }], draw: [] };
  ok(N.windingHouse(ctx) === "Winding house: 2 of 4 crates.", "the Winding house's crates are counted from the town's slice: " + N.windingHouse(ctx));
  st.places.town = { schemes: "nonsense", draw: 7 };
  ok(/not begun/.test(N.windingHouse(ctx)), "a town slice of another shape reads as not begun");
  delete st.places.town;
  // The resolution, read from the Audit's slice and never written.
  st.places.audit = { votes: { you: "train", r1: "saturday", r2: "train" }, drafts: ["you"] };
  const rs = N.resolution(ctx);
  ok(rs.tally.find((x) => x.id === "train")!.turns === 3 && rs.tally.find((x) => x.id === "saturday")!.turns === 1 && rs.given === 4 && rs.doubled && rs.yours !== null, "the Board floor reads the turns given, and counts double for those who have read the drafts");
  ok(JSON.stringify(st.places.audit) === JSON.stringify({ votes: { you: "train", r1: "saturday", r2: "train" }, drafts: ["you"] }), "reading the resolution writes nothing to the Audit");
  delete st.places.audit;
  ok(N.resolution(ctx).given === 0 && N.resolutionLine(ctx).length > 20, "with no Audit in the world the resolution reads as not yet open");
  // company.md: a resident's vote on a main or on the resolution is a say; "turn" is kept for the Offices' turn of three beats.
  ok(!/\bturns?\b/.test(N.resolutionLine(ctx) + N.MEMO.mainsOrder.does + N.KNOWN.secretary!.text + N.KNOWN.boiler!.text) && /\bsay\b/.test(N.resolutionLine(ctx)) && /\bsay\b/.test(N.MEMO.mainsOrder.does),
    "a vote on the resolution or a main is a say, never a turn");
  // Memos: every kind has a department that files its form, posts once, and is announced once.
  const kinds: E.MemoKind[] = ["retiming", "stocktake", "survey", "worksOrder", "mainsOrder"];
  for (const k of kinds) {
    ok([...N.ROTA, N.BASEMENT].some((d) => d.gen.forms.includes(k)), `form for ${k} is filed in some department`);
    ok(N.MEMO[k].does.length > 10 && N.MEMO_WHERE[k].length > 10, `${k} says what it does and where`);
    world.soundWhistle();
    // The scripted visits above may have left memos of their own in the tray: post the one put in here, and only it.
    S.outTray.push({ kind: k, from: "the check", shift: st.clock.shift });
    const n0 = seen.filter((x) => x === `memo:${k}`).length, tray = S.outTray.length;
    ok(N.postMemo(ctx, tray - 1, N.memoTargets(ctx, k)[0]!).ok && seen.filter((x) => x === `memo:${k}`).length === n0 + 1 && S.outTray.length === tray - 1, `${k}: a stamped form posts as a memo, once`);
    ok(!N.postMemo(ctx, 0, N.memoTargets(ctx, k)[0]!).ok, `${k}: the same form does not post twice`);
  }
  // Pending files: closed over two visits, a record from one department and a seal from another.
  ok(N.FILES.length >= 2 && N.fileStatus(ctx).every((f) => f.needs.length >= 2), "pending files each want two things or more");
  ok(N.FILES.every((f) => f.needs.every((n) => N.deptById(n.dept).id === n.dept)), "every pending file names real departments");
  const mineClosed = S.filesClosed.filter((id) => N.FILES.find((f) => f.id === id)!.needs.some((n) => S.fileBy[`${id}/${n.dept}:${n.what}`] === st.player.name));
  ok(st.flags["offices.plaque.spoons"] === true && mineClosed.includes("spoons") && st.player.articles.filter((a) => a.id.includes("-pf-")).length === mineClosed.length,
    "closing the canteen spoons puts up a plaque, and each closed file with the resident's name on it releases one article");
  ok(S.filesClosed.every((id) => N.FILES.find((f) => f.id === id)!.needs.every((n) => !!S.fileBy[`${id}/${n.dept}:${n.what}`])), "everything on a closed file has a name against it");
  ok(S.filesClosed.includes("spoons"), "three weeks on the ground floor close PF 61/114");
  ok(st.register.some((r) => JSON.stringify(r).includes("PF 61/114")), "a closed file is entered in the Register");
  ok(!S.filesClosed.includes("board"), "a file wanting the second floor and the basement is not closed from the ground floor");
  console.log("pending files after 3 weeks of ground-floor visits: " + N.fileStatus(ctx).map((f) => `${f.file.ref} ${f.closed ? "closed" : f.needs.filter((n) => n.have).length + "/" + f.needs.length}`).join(", "));
  ok(S.debrief !== null && Array.isArray(S.debrief.advice) && S.debrief.advice.length <= 3, "the docket carries up to three lines of advice");
  const before = st.player.articles.length;
  ok(before > 0 && st.player.articles.every((a) => a.kept === st.clock.era), "every article carried home from the Offices is on the mantelpiece, in the kept column");
  const perVisit = credited / visitsDone;
  console.log(`\nIn the town: ${visitsDone} scripted visits by the player with the fixer over 3 weeks: ${Math.round(paid / visitsDone)} cr a visit at the hatch's tenth of everything brought out, of which ${perVisit.toFixed(1)} cr credited, ${(spent / visitsDone).toFixed(1)} charge a visit, ${strongrooms} strongrooms opened;`
    + ` punch tape ${st.player.punchTape} (${(st.player.punchTape / visitsDone).toFixed(1)} a visit), articles kept ${before}, register entries ${st.register.length}, visitors' notices ${visitors.length}, state ${Math.round(JSON.stringify(st.places.offices).length / 1024)} KB.`);
  // visit.md: an evening in person turns time into tape and articles, and pays about a posting or less in credits.
  ok(perVisit <= SHIFT_WAGE && perVisit >= 15, `a careful visit is credited about a posting or less (${perVisit.toFixed(1)} cr against ${SHIFT_WAGE} cr a shift)`);
  ok(st.player.punchTape / visitsDone >= 0.5 && before / visitsDone >= 1, `a careful visit pays in the kept column: ${(st.player.punchTape / visitsDone).toFixed(1)} punch tape and ${(before / visitsDone).toFixed(1)} articles a visit`);
}

// A visit played through the place's own calls, as the screen plays it: charge is taken as it is spent.
for (const seed of [7, 8, 9, 10, 11, 12]) {
  const world = new World(newWorld(seed));
  world.use([offices]);
  const ctx = world.ctx, S = N.sl(ctx), pl = world.state.player, charge0 = pl.charge, credits0 = pl.credits;
  ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, "clocking in by the screen's call");
  const s = S.night!.visit, p = s.people[0]!;
  for (const r of s.rooms) r.door = null;
  const wait = () => { let n = 0; while (N.me(ctx) && E.wmIn(s, p.room) && n++ < 5) N.playTurn(ctx, plan(hide)); };
  const turn = () => {
    const open = E.boxesOf(s.rooms[p.room]!).filter((b) => b.open && b.searched < b.layers.length).map((b) => ["search", b.name] as E.Act);
    N.playTurn(ctx, { me: [open[0] ?? ["stay", null], open[1] ?? ["stay", null], ["hide", null]], bot: [0, "shield", "you"] });
    N.free(ctx, "stow");
  };
  for (const j of [1, 2, 3]) { wait(); if (!N.me(ctx)) break; N.walk(ctx, j); wait(); if (N.me(ctx) && j !== 3) { turn(); turn(); } }
  if (N.me(ctx)) {
    ok(N.free(ctx, "clock").ok && p.boxes > E.CLOCK_ADDS - 1, "the landing clock adds boxes");
    N.free(ctx, "tubeBest");
    ok(!N.playTurn(ctx, { me: [["search", "no such thing"], ["stay", null], ["stay", null]], bot: null }).ok && p.turns === S.night!.card.split("T").length - 1, "a plan with a mistake is not played and costs nothing");
    wait();
    if (N.me(ctx)) ok(N.free(ctx, "leave").ok, "leaving by the second landing");
  }
  ok(!S.inside && S.debrief !== null, `seed ${seed}: the visit ended with a debrief`);
  ok(charge0 - pl.charge === p.charge, `seed ${seed}: charge taken (${charge0 - pl.charge}) is the charge the rules count (${p.charge})`);
  ok(S.night!.card.length === p.turns + p.walks, `seed ${seed}: the card on the screen has a box for every turn and walk`);
  // The hatch pays a tenth of the directory's valuation, item by item, so the sum is the tenth of the whole within rounding.
  ok(pl.credits - credits0 === S.debrief!.credits && Math.abs(S.debrief!.pay - N.paidOf(E.pay(p))) <= S.debrief!.items.length + 1, `seed ${seed}: credits and pay agree with the rules, at the hatch's tenth (${S.debrief!.pay} paid, ${E.pay(p)} valued)`);
  ok(S.log.length > 5 && S.log.every((l) => !/undefined|NaN|[·—]/.test(l)), `seed ${seed}: the night book reads cleanly`);
}

// Every kind of memo, earned as the screen earns it: the form stamped at the head's desk, walked out, in the out-tray, posted once.
for (const k of ["retiming", "stocktake", "survey", "worksOrder", "mainsOrder"] as E.MemoKind[]) {
  const world = new World(newWorld(31));
  world.use([offices]);
  const ctx = world.ctx, S = N.sl(ctx);
  let fired = 0;
  ctx.on(EV.memo, (p) => { if (p.kind === k) fired++; });
  ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, `${k}: clocking in`);
  const s = S.night!.visit, p = N.me(ctx)!;
  for (const r of s.rooms) { r.door = null; for (const t of r.things) if (t.t === "machine") t.gone = true; }
  const form: E.Art = { id: 424242, name: E.FORMS[k], value: 60, hands: 1, tube: true, paper: true, memo: k };
  p.hands.push(form); p.pockets.push(E.art(E.mkRng(3), "stamp"));
  p.room = 6; p.entered = [0, 1, 2, 3, 4, 5, 6]; s.watch = 0; s.rest = 2; s.dir = 1;
  ok(N.playTurn(ctx, { me: [["memo", "#424242"], ["stay", null], ["stay", null]], bot: null }).ok && form.stamped === true, `${k}: the form is stamped at the head's desk`);
  p.room = 3;
  ok(N.free(ctx, "leave").ok && S.outTray.length === 1 && S.outTray[0]!.kind === k && S.debrief!.memos.includes(k), `${k}: a stamped form walked out lands in the out-tray and on the docket`);
  ok(S.debrief!.items.some((it) => it.fate === "out-tray") && S.debrief!.credits === 0, `${k}: a memo is held, not sold`);
  ok(N.postMemo(ctx, 0, N.memoTargets(ctx, k)[0]!).ok && fired === 1 && S.outTray.length === 0 && !N.postMemo(ctx, 0, N.memoTargets(ctx, k)[0]!).ok && fired === 1, `${k}: posted, it fires once`);
}

// ---- the floors: each asks one thing more of the plan

/** A department by night with no town about it: its floor's rule and its one thing, and one visitor at the lift. */
function nightOf(dept: N.Dept, seed: number, tender = "fixer", dry = false): [E.Visit, E.Person] {
  const layout = E.hash32(seed, 103), night = E.hash32(seed, 100000 + seed * 16 + 3);
  const rooms = E.genDepartment(layout, night, dept.gen);
  N.furnish(rooms, night, dept);
  const you = E.newPerson("you", tender, true);
  you.boxes = N.cardOf(dept);
  const s = E.newVisit(night, rooms, [you], N.bareOpts(dept, dry));
  N.shelfStamp(s, night, dept);
  return [s, you];
}
{
  // Ground floor: as ported. Posted rounds, two lifts, the watchman's book, the old man's round to the cubby.
  const [g] = nightOf(N.deptById("post"), 5);
  ok(E.liftsOf(g).length === 2 && !g.roundFrom && !g.wet && !g.noBook && Object.keys(g.known).length > 0 && g.rough === E.ROUGH, "the ground floor is the ported game: two lifts, posted rounds, no water, the old watchman");
  ok(E.projectWatch(g, 14).includes(0), "the ground floor's watchman walks out to his cubby");
  // First floor: nothing posted, and rougher.
  const [f1] = nightOf(N.deptById("accounts"), 5);
  ok(Object.keys(f1.known).filter((k) => !k.startsWith("0:")).length === 0 || E.lampIn(f1, 0) >= E.LAMP_FIRST, "the first floor posts no machine's round");
  ok(f1.rough > E.ROUGH, "the first floor's machines run rough more often");
  // Second floor: the relief watchman keeps to the back and keeps no book.
  const [f2, p2] = nightOf(N.deptById("drawing"), 5);
  ok(E.projectWatch(f2, 24).every((r) => r >= 3 && r <= 6), "the relief watchman never comes nearer the lift than the second landing");
  ok(new Set(E.projectWatch(f2, 6)).size === 4 && E.projectWatch(f2, 12).filter((r) => r === 6).length === 2, "his circuit is six ticks");
  ok(!E.board(f2, p2).ok && f2.book === false, "the relief watchman keeps no book");
  // Basement: one lift, and water that makes a noise of anyone wading in.
  const [b, pb] = nightOf(N.BASEMENT, 5, "shover");   // the one tender with no tread to take a splash
  ok(E.liftsOf(b).length === 1 && E.walksOut(b, 6) === 6 && E.walksOut(b, 3) === 3, "the basement has one lift: six walks out from the back office");
  for (const r of b.rooms) r.door = null;
  b.watch = 0; b.rest = 2; b.dir = 1;
  for (const j of [1, 2, 3]) E.go(b, ["you"], j);
  ok(!E.leave(b, pb).ok && pb.out === null, "nobody leaves the basement by the second landing");
  const loud0 = b.stats.loud, w4 = E.go(b, ["you"], 4);
  ok(w4.ok && b.stats.loud === loud0 + 1 && b.divert === 4 && w4.text.some((l) => /stands in water/.test(l)), "wading into room 4 is a noise, and turns the watchman");
  const [bq, pq] = nightOf(N.BASEMENT, 5, "sneak");
  for (const r of bq.rooms) r.door = null;
  bq.watch = 0; bq.rest = 2; bq.dir = 1;
  for (const j of [1, 2, 3, 4]) E.go(bq, ["you"], j);
  ok(bq.stats.loud === 0 && pq.tender.silent === E.TENDERS.sneak!.tread - 1, "a quiet tread takes the splash");
  const [bd] = nightOf(N.BASEMENT, 5, "trolley", true);
  for (const r of bd.rooms) r.door = null;
  bd.watch = 0; bd.rest = 2; bd.dir = 1;
  for (const j of [1, 2, 3, 4, 5]) E.go(bd, ["you"], j);
  ok(bd.stats.loud === 0, "a dry basement makes no splash");
  // Board floor: a short card, and the resolutions in draft in the strongroom.
  const [bf, pf] = nightOf(N.deptById("secretary"), 5);
  ok(pf.boxes === 9 && E.strongroomOf(bf).layers[0]!.some((a) => a.name === "the resolutions in draft"), "the Board floor issues 9 boxes, and its strongroom holds the resolutions in draft");
}

// The Minutes: a folio in room 5 of six departments; brought out, it is the town's; with all six the Board floor opens early.
{
  const world = new World(newWorld(77));
  world.use([offices]);
  const ctx = world.ctx, st = world.state, S = N.sl(ctx);
  ok(!N.floors(ctx)[4]!.open && /Minutes: 0 of 6/.test(N.floors(ctx)[4]!.why), "week 1: the Board floor is shut, and its door counts the Minutes");
  ok(N.clockIn(ctx, "enquiries").ok, "minutes: clocking in");
  const s = S.night!.visit, p = N.me(ctx)!;
  const folio = E.boxesOf(s.rooms[5]!).flatMap((bx) => bx.layers.flat()).find((a) => a.name.startsWith("Minutes of the Board, folio"));
  ok(!!folio && folio.paper && folio.tube, "Enquiries holds its folio of the Minutes in room 5, and it is paper");
  if (folio) { for (const bx of E.boxesOf(s.rooms[5]!)) for (const l of bx.layers) { const i = l.indexOf(folio); if (i >= 0) l.splice(i, 1); } p.hands.push(folio); }
  ok(N.free(ctx, "leave").ok && S.minutes.enquiries === st.player.name && S.debrief!.files.some((l) => /folio 1 of 6/.test(l)), "a folio walked out is counted for the town, by name, and is on the docket");
  world.soundWhistle();
  ok(!E.boxesOf(N.preview(ctx, N.deptById("enquiries")).rooms[5]!).flatMap((bx) => bx.layers.flat()).some((a) => a.name.startsWith("Minutes of the Board")), "a folio the town has is not filed again");
  for (const d of N.MINUTES) if (!S.minutes[d]) S.minutes[d] = "the check";
  S.minutesAt = st.clock.shift;
  ok(N.minutes(ctx).done && N.floors(ctx)[4]!.open && ctx.week() < 8 && N.openTonight(ctx).some((d) => d.id === "secretary"), "complete Minutes open the Board floor before the Audit");
  ok(/Minutes are complete/.test(N.floors(ctx)[4]!.why) && N.floors(ctx)[4]!.cause !== "The Company", "the Board floor's door names who completed the Minutes");
  // The Secretary's strongroom is announced as a strongroom in "secretary": the Audit listens for exactly that.
  const heard: string[] = [];
  ctx.on(EV.strongroom, (q) => heard.push(`${q.who}:${q.dept}`));
  ok(N.clockIn(ctx, "secretary").ok, "clocking in on the Board floor");
  E.strongroomOf(S.night!.visit).open = true;
  N.sync(ctx);
  ok(heard.includes("you:secretary"), "opening the Secretary's strongroom is announced by department, for the Audit to hear");
  N.free(ctx, "leave");
  ok(S.debrief!.files.some((l) => /resolutions in draft/.test(l)), "the docket says what the Secretary's strongroom did for the resident's turn");
}

// The visitors: over an unattended era they close some pending files, bring out some of the Minutes and stamp some memos,
// all by name. A name is a person: every visitor is a resident of an occupied house, and calls only at a whistle it looks in.
{
  let memos = 0, closed = 0, folios = 0, visits = 0, absent = 0, strangers = 0, frames = 0, boxless = 0, callerPay = 0;
  const TOWNS = 6;
  for (let seed = 1; seed <= TOWNS; seed++) {
    const world = new World(newWorld(seed * 13, "you", people));
    world.use([offices]);
    const ctx = world.ctx, st = world.state, S = N.sl(ctx);
    const ids = new Set(st.residents.map((r) => r.id)), names = new Set(st.residents.map((r) => r.name));
    const acted = (who: unknown) => { const w = String(who); if (!ids.has(w)) strangers++; else if (w !== "you" && !ctx.present(w)) absent++; };
    const posted = new Map<string, number>();
    ctx.on(EV.memo, (q) => {
      memos++; acted(q.who);
      ok(String(q.who).length > 0 && q.who !== "you" && !!q.kind && !!q.target, "a visitor's memo names its visitor, kind and target");
      const key = `${q.crewId}:${st.clock.shift}`;
      posted.set(key, (posted.get(key) ?? 0) + 1);
      if (posted.get(key)! > 1) frames++;
    });
    let credited = 0;
    ctx.on(EV.visit, (q) => {
      visits++; acted(q.who); credited += Number(q.pay); callerPay += Number(q.pay);
      if (q.who !== "you" && ctx.posting(String(q.who), ctx.boxes()[0]!)?.kind !== "offices") boxless++;
    });
    ctx.on(EV.strongroom, (q) => acted(q.who));
    for (let sh = 0; sh < 21 * 8 - 1; sh++) world.soundWhistle();
    // Every credit a visitor was paid went into that visitor's own purse, and nowhere else (only the Offices are in play here).
    const purses = st.residents.filter((r) => !r.isPlayer).reduce((n, r) => n + ctx.purse(r.id), 0);
    ok(purses === STARTING_PURSE * (st.residents.length - 1) + credited && st.player.credits === STARTING_PURSE, `visitors' pay goes into their own purses: ${purses - STARTING_PURSE * (st.residents.length - 1)} cr in purses against ${credited} cr announced`);
    closed += S.filesClosed.length; folios += Object.keys(S.minutes).length;
    ok(Object.values(S.minutes).every((w) => names.has(w)), "every folio the visitors brought out has a resident's name on it");
    ok(Object.values(S.fileBy).every((w) => names.has(w)), "everything the visitors put on a file has a resident's name on it");
    ok(S.callers.every((c) => names.has(c.who)), "every visitor on the list is a resident of the town");
    ok((st.counts ? Object.values(st.counts).flat() : []).every((w) => ids.has(w)), "every strongroom counted is counted to a resident of the town");
    ok(st.notices.filter((x) => x.place === "offices" && /^MEMO/.test(x.text)).every((x) => / by .+ and posted by /.test(x.text)), "a visitor's memo on the board names the visitor and the crew");
  }
  console.log(`\nVisitors alone, ${TOWNS} unattended eras at ${people} people (ground floor every week, second floor from week 3, basement from week 6): ${(visits / TOWNS).toFixed(0)} visits, ${(callerPay / Math.max(1, visits)).toFixed(1)} cr credited a visit, ${(memos / TOWNS).toFixed(1)} memos stamped, ${(closed / TOWNS).toFixed(1)} of ${N.FILES.length} pending files closed, ${(folios / TOWNS).toFixed(1)} of ${N.MINUTES.length} folios of the Minutes brought out, an era.`);
  ok(strangers === 0, `no visit, memo or strongroom carries an id outside the town's residents (${strangers})`);
  ok(absent === 0, `an understudy calls only at a whistle it looks in (${absent} calls by one who was away)`);
  ok(frames === 0, `a Branch posts one memo a whistle, as the person's does (${frames} over)`);
  ok(boxless === 0, `every visitor's visit takes their next box, as the person's does (${boxless} without)`);
  {
    // A machine entered at a hearing at the next whistle stays in the yard: no visit that evening, for anyone.
    const world = new World(newWorld(5, "you", people));
    world.use([offices]);
    const ctx = world.ctx, at = ctx.boxes()[0]!;
    ctx.post("you", at, { kind: "hearing", by: "lines", label: "HEARING, Line 7-A", ref: "check" }, { force: true });
    const d = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
    ok(!d.ok && /hearing/.test(d.text[0] ?? "") && ctx.posting("you", at)?.kind === "hearing", `no visit to the Offices with a hearing in the next box (${d.text[0]})`);
  }
  if (people === 24) {
    // Since a mains order for a main the town has not opened is refused (round 3), visitors stamp about two an era.
    ok(memos / TOWNS >= 2 && memos / TOWNS <= 16, "visitors stamp a memo now and then in an era, not most nights");
    ok(closed / TOWNS >= 0.5 && closed / TOWNS <= 3.5, "visitors close a pending file or two an era and leave the rest");
    ok(folios / TOWNS >= 2 && folios / TOWNS <= 5.5, "visitors bring out some of the Minutes and leave some for a resident");
  }
}

// What each floor pays a careful visitor and a greedy one, alone with the fixer. Careful keeps a box for the walk out and two for the watchman; greedy keeps none.
{
  const NIGHTS = 150;
  let memos = 0, creditedAll = 0;
  console.log(`\nBy floor, scripted fixer alone, ${NIGHTS} nights a department: cr a charge, strongroom opened and shown out, careful then greedy.`);
  for (const dept of [...N.ROTA, N.BASEMENT]) {
    const row = (greedy: boolean) => {
      let pay = 0, charge = 0, shown = 0, sr = 0, n = 0, cr = 0, tape = 0, safes = 0, sawn = 0;
      for (let seed = 1; seed <= NIGHTS; seed++) {
        const [s, you] = nightOf(dept, seed);
        scriptedVisit(s, "you", { greedy });
        ok(you.out !== null, `${dept.name}: the scripted visitor left (seed ${seed})`);
        n++; pay += E.pay(you); charge += you.charge; shown += Number(you.out === "shown out"); sr += Number(E.strongroomOf(s).open);
        sawn += Number(E.strongroomOf(s).open && E.strongroomOf(s).cuts > 0);
        const home = N.takeHome(you); cr += home.credits; tape += home.tape + (E.strongroomOf(s).open ? 2 : 0);
        safes += Number(E.boxesOf(s.rooms[6]!).some((b) => b.name === N.SAFE && b.open));
        if (!greedy) memos += E.broughtOut(you).filter((a) => a.memo && a.stamped).length;
      }
      return { per: pay / charge, pay: pay / n, shown: shown / n, sr: sr / n, cr: cr / n, tape: tape / n, safes, sawn };
    };
    const c = row(false), g = row(true), pc = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
    console.log(`  ${dept.name.padEnd(24)} ${dept.floor.padEnd(13)} ${N.FLOOR[dept.floor]!.ask.label.padEnd(23)} careful ${c.per.toFixed(1).padStart(4)} valued a charge (${Math.round(c.pay)} cr), credited ${c.cr.toFixed(0).padStart(2)} cr and ${c.tape.toFixed(1)} tape, strongroom ${pc(c.sr)}, shown out ${pc(c.shown)}   greedy ${g.per.toFixed(1).padStart(4)} (${Math.round(g.pay)} cr), strongroom ${pc(g.sr)}, shown out ${pc(g.shown)}`);
    ok(c.safes === 0 && g.safes === 0, `${dept.name}: the head's safe never opens to a visitor alone`);
    // About a posting or less: a department whose strongroom a lone visitor seldom opens sells more paper instead of keeping a prize.
    ok(c.cr <= SHIFT_WAGE * 1.25, `${dept.name}: a careful visit is credited about a posting or less (${c.cr.toFixed(1)} cr against ${SHIFT_WAGE})`);
    creditedAll += c.cr;
    // Every department, every floor: the band of 28 to 37 cr a charge (punch tape on top). A deeper floor asks more of the plan, not more pay.
    // (35 until the careful visitor stopped searching into full hands and walking into rooms it would not work: Enquiries went from 33.6 to 35.3.
    // 36 until it carried forms in to the head's desk and looked for the folio of the Minutes: the Timekeeper's Office went from 34.4 to 36.0.)
    ok(c.per >= 28 && c.per <= 37, `${dept.name}: a careful visitor is paid inside the band of 28 to 37 cr a charge (${c.per.toFixed(1)})`);
    ok(c.shown <= 0.12, `${dept.name}: a careful visitor is seldom shown out (${Math.round(c.shown * 100)}%)`);
    // Registry's press takes no saw: a lone visitor opens it only by its seal, with the store's stamp as the second (0 in 100 until the careful visitor fetched it).
    if (dept.id === "registry") ok(c.sr <= 0.1 && c.sawn === 0, `Registry's press takes no saw: a lone visitor opens it only by its seal, now and then (${Math.round(c.sr * 100)} in 100, ${c.sawn} sawn)`);
  }
  console.log(`  memos stamped at a head's desk and brought out by the careful visitor: ${memos} in ${NIGHTS * 9} visits; credited ${(creditedAll / 9).toFixed(1)} cr a visit across the nine departments`);
  ok(creditedAll / 9 <= SHIFT_WAGE, `across the departments a careful visit is credited less than a posting pays (${(creditedAll / 9).toFixed(1)} cr)`);
  ok(memos > 0, "the scripted visitor stamps a form into a memo at the head's desk when it has a stamp to spare");
}

// ---- a pair: the careful fixer with a neighbour signed in beside them (a porter), on KEEP WITH ME, against the same fixer alone
{
  const PER = Math.max(25, Math.ceil(225 / 9));
  console.log(`\nA pair against one alone, ${PER} nights a department (${PER * 9} in all): valued a charge, credited at the hatch a charge, the head's safe, shown out.`);
  console.log("  The partner's charge is a tally on its card and is never spent: 'a charge spent' is the person's; 'both cards' adds the partner's tally.");
  const tot = { aPay: 0, aCh: 0, aCr: 0, pPay: 0, qPay: 0, pCh: 0, qCh: 0, pCr: 0, qCr: 0, safe: 0, sr: 0, srA: 0, shown: 0, qShown: 0, aShown: 0, n: 0 };
  for (const dept of [...N.ROTA, N.BASEMENT]) {
    const r = { aPay: 0, aCh: 0, aCr: 0, pPay: 0, qPay: 0, pCh: 0, qCh: 0, pCr: 0, qCr: 0, safe: 0, sr: 0, srA: 0, shown: 0, qShown: 0, aShown: 0, n: 0 };
    for (let seed = 1; seed <= PER; seed++) {
      const [a] = nightOf(dept, seed), ya = a.people[0]!;
      scriptedVisit(a, "you");
      r.aPay += E.pay(ya); r.aCh += ya.charge; r.aCr += N.takeHome(ya).credits; r.aShown += Number(ya.out === "shown out"); r.srA += Number(E.strongroomOf(a).open);
      const [s, you] = nightOf(dept, seed), q = E.newPerson("Mara Pell", "porter");
      q.boxes = you.boxes; E.join(s, q);
      try { scriptedVisit(s, "you", { partner: q.name }); } catch (e) { failures++; console.error(`pair ${dept.id} ${seed}:`, e); continue; }
      // The card's arithmetic in check() is the ground floor's (12 boxes, 5 from the clock); elsewhere only the articles are counted.
      if (N.cardOf(dept) === E.CARD && E.clockAddsOf(s) === E.CLOCK_ADDS) check(s, `pair ${dept.id} ${seed}`);
      else {
        const ids = [...s.rooms.flatMap((rm) => [...rm.floor, ...(rm.shelf ?? []), ...E.boxesOf(rm).flatMap((b) => b.layers.slice(b.searched).flat())]), ...s.people.flatMap((x) => [...E.carried(x), ...x.sent]), ...s.ring].map((a) => a.id);
        ok(ids.length === new Set(ids).size, `an article is in two places: pair ${dept.id} ${seed}`);
      }
      ok(you.out !== null && q.out !== null, `pair ${dept.id} ${seed}: both are out at the end (person ${you.out} in ${you.room}, partner ${q.out} in ${q.room})`);
      r.n++; r.pPay += E.pay(you); r.qPay += E.pay(q); r.pCh += you.charge; r.qCh += q.charge; r.pCr += N.takeHome(you).credits; r.qCr += N.takeHome(q).credits;
      r.safe += Number(E.boxesOf(s.rooms[6]!).some((b) => b.name === N.SAFE && b.open)); r.sr += Number(E.strongroomOf(s).open);
      r.shown += Number(you.out === "shown out"); r.qShown += Number(q.out === "shown out");
    }
    for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += r[k];
    const pc = (x: number) => `${Math.round((100 * x) / Math.max(1, r.n))}%`.padStart(4);
    console.log(`  ${dept.name.padEnd(24)} alone ${(r.aPay / r.aCh).toFixed(1).padStart(4)} valued, ${(r.aCr / r.aCh).toFixed(1)} cr a charge   pair ${((r.pPay + r.qPay) / r.pCh).toFixed(1).padStart(4)} valued, ${((r.pCr + r.qCr) / r.pCh).toFixed(1)} cr a charge spent (both cards ${((r.pPay + r.qPay) / (r.pCh + r.qCh)).toFixed(1)}), person ${(r.pCr / r.pCh).toFixed(1)} cr and partner ${(r.qCr / r.pCh).toFixed(1)} cr of it   safe ${pc(r.safe)}  strongroom ${pc(r.sr)} (alone ${pc(r.srA)})  shown out: person ${pc(r.shown)}, partner ${pc(r.qShown)} (alone ${pc(r.aShown)})`);
  }
  const n = tot.n, perA = tot.aPay / tot.aCh, perP = (tot.pPay + tot.qPay) / tot.pCh;
  console.log(`  ALL ${n} nights: alone ${perA.toFixed(1)} valued and ${(tot.aCr / tot.aCh).toFixed(1)} cr a charge; pair ${perP.toFixed(1)} valued and ${((tot.pCr + tot.qCr) / tot.pCh).toFixed(1)} cr a charge spent (both cards ${((tot.pPay + tot.qPay) / (tot.pCh + tot.qCh)).toFixed(1)} valued); head's safe ${Math.round((100 * tot.safe) / n)}%; strongroom ${Math.round((100 * tot.sr) / n)}% (alone ${Math.round((100 * tot.srA) / n)}%); shown out: person ${Math.round((100 * tot.shown) / n)}%, partner ${Math.round((100 * tot.qShown) / n)}% (alone ${Math.round((100 * tot.aShown) / n)}%).`);
  ok(n >= 200, `the pair table covers at least 200 nights (${n})`);
  ok(perP > perA, `a pair earns more a charge spent than one alone (${perP.toFixed(1)} against ${perA.toFixed(1)})`);
  ok(tot.qShown / n <= 1.5 * (tot.shown / n) + 0.01, `the partner is shown out no more than half as often again as the person (${tot.qShown} against ${tot.shown} of ${n}, one night in a hundred allowed for)`);
  ok(tot.safe > 0, "a pair opens the head's safe");
}

// The dictaphone: in Personnel a careful visitor with the saw keeps its tread for the strongroom's cuts and saws nothing aloud.
{
  let quiet = 0, aloud = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const [s] = nightOf(N.deptById("personnel"), seed);
    const log: string[] = [];
    scriptedVisit(s, "you", { log });
    log.forEach((l, i) => { if (/sawed (at|through) the strongroom/.test(l)) { if (/^\(Quietly/.test(log[i - 1] ?? "")) quiet++; else aloud++; } });
  }
  console.log(`  Personnel, 60 nights: strongroom cuts made quietly ${quiet}, aloud ${aloud}.`);
  ok(quiet > 0 && aloud === 0, "under the dictaphone a careful visitor cuts the strongroom only with tread to spare");
}

// ---- two signatures (neighbours.md, "Ask, by name", slip 3: "A second signature wanted at the Offices tonight")
{
  /** A town, and a 22.00 whistle within the week at which the understudies wanted look in (or do not). */
  const town = (seed: number) => { const w = new World(newWorld(seed, "you", people)); w.use([offices]); return w; };
  const nights = [2, 5, 8, 11, 14, 17, 20];
  const comes = (w: World, id: string, at: number) => looksIn(w.state, w.state.residents.find((r) => r.id === id)!, 1, at);
  const until = (w: World, at: number) => { while (w.ctx.now() < at) w.soundWhistle(); };
  /** Into the back office with the machines gone and the watchman at the far end of his round, as the memo checks do. Everyone inside goes. */
  const toBack = (w: World) => {
    const S = N.sl(w.ctx), s = S.night!.visit, p = N.me(w.ctx)!;
    for (const r of s.rooms) { r.door = null; for (const t of r.things) if (t.t === "machine") t.gone = true; }
    for (const q of s.people.filter((x) => x.out === null)) { q.room = 6; q.entered = [0, 1, 2, 3, 4, 5, 6]; }
    s.watch = 0; s.rest = 2; s.dir = 1;
    return { S, s, p };
  };
  const signSafe = (w: World) => N.playTurn(w.ctx, { me: [["sign", N.SAFE], ["search", N.SAFE], ["stay", null]], bot: null });
  const safeOf = (s: E.Visit) => E.boxesOf(s.rooms[6]!).find((b) => b.name === N.SAFE)!;
  const unders = (w: World) => w.state.residents.filter((r) => !r.isPlayer).map((r) => r.id);
  const find = (w: World, want: boolean) => { for (const at of nights) for (const id of unders(w)) if (comes(w, id, at) === want) return { at, id }; return null; };

  for (const asker of ["you", "them"] as const) {
    // The person and an understudy who looks in that night: the person as the asker, then as the one who signs.
    const w = town(41), ctx = w.ctx, hit = find(w, true)!;
    ok(!!hit, "an understudy looks in on some night this week");
    const name = ctx.resident(hit.id)!.name, purse0 = ctx.purse(hit.id);
    const said: { id: string; stage: string; from: string; to: string; asker: string; answerer: string }[] = [];
    ctx.on(EV.slipDone, (q) => said.push(q));
    /** The person's side of a slipDone. */
    const mine = (q: { from: string; asker: string; answerer: string }) => (q.from === "you" ? q.asker : q.answerer);
    ctx.emit(EV.answer, asker === "you" ? { id: "s1", who: hit.id, kind: "signature", ref: `sig:${hit.at}`, from: "you" } : { id: "s1", who: "you", kind: "signature", ref: `sig:${hit.at}`, from: hit.id });
    ok(N.partnerOf(ctx, "you", hit.at) === hit.id && N.pairsAhead(ctx).length === 1, `${asker}: the answered slip books the two of them for that night`);
    ok(N.docket(ctx).some((l) => l.text.includes(name) && /signatures/.test(l.text)), `${asker}: the docket names the night and the neighbour`);
    until(w, hit.at);
    ok(N.signedIn(ctx, hit.id) && ctx.posting(hit.id, ctx.boxes()[0]!)?.kind === "offices", `${asker}: ${name} signs the gatehouse docket at the whistle, and it takes their box`);
    ok(!N.sl(ctx).callers.some((c) => c.shift === w.state.clock.shift && c.who === name && /brought|shown out|finished|opened/.test(c.text)), `${asker}: their visit is the signed one, not a second visit of their own`);
    ok(ctx.purse(hit.id) === purse0, `${asker}: nothing is paid to ${name} for signing alone`);
    // R2: at the whistle the signature takes effect, one sentence each side, the person's saying what is open to them and which box it takes.
    const signedSaid = said.find((q) => q.id === "s1" && q.stage === "signed");
    ok(!!signedSaid && signedSaid.from === (asker === "you" ? "you" : hit.id) && signedSaid.to === (asker === "you" ? hit.id : "you")
      && mine(signedSaid).includes(name) && mine(signedSaid).includes(N.SAFE) && /box on your day sheet/.test(mine(signedSaid)) && signedSaid.asker !== signedSaid.answerer,
      `${asker}: the signature is told both sides at the whistle it takes effect (${signedSaid ? mine(signedSaid) : "nothing said"})`);
    const d = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
    ok(d.ok && N.sl(ctx).night!.partner?.id === hit.id && d.text.some((l) => l.includes(`${name} signed the gatehouse docket`)), `${asker}: clocking in that night finds ${name}'s signature on the docket`);
    // The slip, then clocking in: a live second Person at the lift, with a card of their own, and no name on any seal yet.
    const mate = N.mateOf(ctx);
    ok(!!mate && mate.out === null && !mate.you && mate.name === name && mate.room === 0 && mate.boxes === N.me(ctx)!.boxes && N.sl(ctx).night!.visit.people.length === 2,
      `${asker}: ${name} comes in as a second person in the visit, at the lift with a card of their own`);
    const credits0 = w.state.player.credits;
    const { S, s } = toBack(w);
    ok(!E.strongroomOf(s).sigs.includes(name) && !safeOf(s).sigs.includes(name), `${asker}: ${name}'s name goes on a seal only when ${name} signs it`);
    const tape0 = w.state.player.punchTape;
    ok(signSafe(w).ok && safeOf(s).open && safeOf(s).sigs.includes(name) && safeOf(s).sigs.includes("you"), `${asker}: the person signs the head's safe, ${name} signs it on the same beat, and it opens`);
    s.people.find((q) => q.you)!.room = 3;
    ok(N.free(ctx, "leave").ok && N.me(ctx) === null, `${asker}: out by the second landing`);
    ok(mate!.out !== null, `${asker}: when the person leaves, ${name} is sent home before anything is settled (${mate!.out})`);
    const db = S.debrief!, share = db.partner?.share ?? 0, mateCr = db.partner?.credits ?? -1;
    ok(share > 0 && mateCr >= share && ctx.purse(hit.id) === purse0 + mateCr, `${asker}: ${name} takes home into their own purse what they drew and carried (${mateCr} cr, of it ${share} cr packet)`);
    ok(w.state.player.credits - credits0 === db.credits, `${asker}: the person is credited their own take and nothing of ${name}'s (${w.state.player.credits - credits0} against ${db.credits})`);
    // R7: a wage packet printed is the packet credited ("a wage packet of 42 cr, paid at once" had credited 4).
    const packet = S.log.map((l) => l.match(/wage packet of (\d+) cr: (\d+) cr to /)).find((m) => !!m);
    ok(!!packet && Number(packet[2]) === db.wages && Number(packet[1]) === 2 * Number(packet[2]) && Number(packet[2]) === share,
      `${asker}: the wage packet printed is what is credited (printed ${packet?.[1]} cr, ${packet?.[2]} cr each; credited ${db.wages} cr and ${share} cr)`);
    // R2: what the second signature came to, both sides, in the thing's own terms; on the docket and the Offices' own screen.
    const doneSaid = said.find((q) => q.id === "s1" && q.stage === "done");
    ok(!!doneSaid && /signed second/.test(mine(doneSaid)) && mine(doneSaid).includes(`${N.SAFE} opened`) && /signed second/.test(doneSaid.from === "you" ? doneSaid.answerer : doneSaid.asker),
      `${asker}: the visit on two signatures says what came of it (${doneSaid ? mine(doneSaid) : "nothing said"})`);
    ok(!!db.two && db.two.includes(`${N.SAFE} opened`) && (S.sigLog ?? []).length >= 2 && S.sigLog!.some((x) => x.text === db.two), `${asker}: the docket and the Offices' screen carry what the signature did`);
    ok(said.filter((q) => q.id === "s1").length === 2, `${asker}: one sentence pair when signed and one when done, no more`);
    ok(w.state.player.punchTape - tape0 >= 2 && w.state.register.some((e) => /head's safe/.test(e.what) && e.who.includes(name)), `${asker}: the safe's reels are punch tape, and the Register names both (${w.state.player.punchTape - tape0} tape)`);
  }
  {
    // Alone: no stamp stands for the second signature and no tool opens the safe.
    const w = town(42), ctx = w.ctx;
    ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, "alone: clocking in");
    const { s, p } = toBack(w);
    p.pockets.push(E.art(E.mkRng(5), "stamp"), E.art(E.mkRng(6), "stamp"));
    ok(N.playTurn(ctx, { me: [["sign", N.SAFE], ["stamp", N.SAFE], ["search", N.SAFE]], bot: null }).ok, "alone: the turn is played");
    ok(!safeOf(s).open && safeOf(s).sigs.length === 1 && E.stampsOf(p) === 2, "alone: a signature and a stamp do not open the head's safe, and the stamp is kept");
    ok(/two visitors' signatures/.test(E.missing(s, 6, safeOf(s)).join(" ")), "alone: the safe says it wants a second visitor");
  }
  {
    // Booked, but the understudy does not look in that night: the person goes in alone, and nobody's box is taken for them.
    const w = town(43), ctx = w.ctx, miss = find(w, false)!;
    const said: { stage: string; asker: string }[] = [];
    ctx.on(EV.slipDone, (q) => said.push(q));
    ctx.emit(EV.answer, { id: "s2", who: miss.id, kind: "signature", ref: `sig:${miss.at}`, from: "you" });
    until(w, miss.at);
    ok(said.length === 1 && said[0]!.stage === "absent" && /did not come to the gatehouse/.test(said[0]!.asker), `a booked neighbour who does not come is said so, plainly (${said[0]?.asker})`);
    const d = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
    ok(d.ok && !N.sl(ctx).night!.partner && d.text.some((l) => /did not come in/.test(l)) && ctx.posting(miss.id, ctx.boxes()[0]!) === null, "a neighbour who does not look in that night does not sign, and their box is left alone");
  }
  {
    // Two understudies who both come: one visit, the better of two dice, the head's safe, and what is credited split.
    let tried = 0, pairs = 0, safes = 0, even = 0, told = 0;
    for (let seed = 50; seed < 90 && pairs < 12; seed++) {
      const w = town(seed), ctx = w.ctx, ids = unders(w);
      ctx.on(EV.slipDone, (q) => { if (q.id === "s3" && q.stage === "done" && /signed second/.test(q.asker) && /You signed second/.test(q.answerer)) told++; });
      let found: { at: number; a: string; b: string } | null = null;
      for (const at of nights) { const c = ids.filter((id) => comes(w, id, at)); if (c.length >= 2) { found = { at, a: c[0]!, b: c[1]! }; break; } }
      if (!found) continue;
      tried++;
      ctx.emit(EV.answer, { id: "s3", who: found.b, kind: "signature", ref: `sig:${found.at}`, from: found.a });
      until(w, found.at - 1);
      const pa = ctx.purse(found.a), pb = ctx.purse(found.b);
      const seen: string[] = [];
      ctx.on(EV.visit, (q) => { if (ctx.now() === found!.at) seen.push(String(q.who)); });
      until(w, found.at);
      const box = (id: string) => ctx.posting(id, ctx.boxes()[0]!);
      if (box(found.a)?.label.includes("two signatures") && box(found.b)?.label.includes("two signatures")) pairs++;
      if (ctx.purse(found.a) - pa === ctx.purse(found.b) - pb && seen.filter((x) => x === found!.a || x === found!.b).length === 2) even++;
      if (w.state.register.some((e) => /head's safe/.test(e.what))) safes++;
    }
    console.log(`  two signatures between understudies: ${pairs} of ${tried} booked pairs went in on one docket, ${even} split what was credited evenly, ${safes} opened the head's safe.`);
    ok(tried > 0 && pairs === tried && even === tried, "two understudies who both come go in on one docket, each takes a box, and what is credited is split");
    ok(safes > 0, "a pair of understudies opens the head's safe now and then");
    ok(told === pairs, `a pair of understudies' visit says what the second signature came to, both sides (${told} of ${pairs})`);
  }
  {
    // The verdict's fault: a slip answered at the whistle of the booked night, after the Offices had had their whistle, booked
    // nothing. Now it is kept at once: the neighbour signs, and it is said.
    const w = town(46), ctx = w.ctx;
    let hit: { at: number; id: string } | null = null;
    for (const at of nights) { until(w, at); const id = unders(w).find((x) => comes(w, x, at) && N.nextBoxFree(ctx, x).ok); if (id) { hit = { at, id }; break; } }
    ok(!!hit, "late: an understudy looks in on some night with a free box");
    if (hit) {
      const said: { stage: string }[] = [];
      ctx.on(EV.slipDone, (q) => said.push(q));
      ctx.emit(EV.answer, { id: "s5", who: hit.id, kind: "signature", ref: `sig:${hit.at}`, from: "you" });
      ok(N.signedIn(ctx, hit.id) && N.partnerOf(ctx, "you") === hit.id && said.some((q) => q.stage === "signed") && ctx.posting(hit.id, ctx.boxes()[0]!)?.kind === "offices",
        "late: an answer at the whistle of the booked night is kept that night, at once");
      // Never clocking in on it: at the next whistle both sides are told the night went by.
      w.soundWhistle();
      ok(said.some((q) => q.stage === "unused"), "a docket signed and not used is said so at the next whistle");
      // An answer after the night has gone is booked for the next 22.00, not into the past.
      ctx.emit(EV.answer, { id: "s6", who: hit.id, kind: "signature", ref: `sig:${hit.at}`, from: "you" });
      const next = N.pairsAhead(ctx)[0];
      ok(!!next && next.at > ctx.now() && N.hourOf(next.at) === "22.00", `late: an answer after the night is booked for the next 22.00 (${next ? N.nightName(ctx, next.at) : "none"})`);
    }
  }
  {
    // R7: three things off the shelf and up the tube print what the hatch pays, and pay it (the verdict: printed 84, 56 and 5, paid 8, 6 and 1).
    const w = town(61), ctx = w.ctx, S = N.sl(ctx);
    ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, "tube: clocking in");
    ok(S.log[0]!.includes(" box on your day sheet") && !S.log.some((l) => /tonight/i.test(l)), `tube: the night book names the box, never "tonight" (${S.log[0]})`);
    const s = S.night!.visit, p = N.me(ctx)!;
    for (const r of s.rooms) { r.door = null; for (const t of r.things) if (t.t === "machine") t.gone = true; }
    p.room = 3; p.entered = [0, 1, 2, 3]; s.watch = 0; s.rest = 2; s.dir = 1;
    const mk = (id: number, value: number): E.Art => ({ id, name: `stores docket ${id}`, value, hands: 1, tube: true, paper: true });
    s.rooms[3]!.shelf = [mk(901, 84), mk(902, 56), mk(903, 5)];
    const text: string[] = [];
    for (const id of [901, 902]) ok(N.free(ctx, "offShelf", `#${id}`).ok, "tube: off the shelf");
    for (const id of [901, 902]) text.push(...N.free(ctx, "tube", `#${id}`).text);
    N.free(ctx, "offShelf", "#903"); text.push(...N.free(ctx, "tube", "#903").text);
    const all = text.join(" ");
    ok(/\(8 cr, paper\)/.test(all) && /\(6 cr, paper\)/.test(all) && /\(1 cr, paper\)/.test(all) && !/84 cr|56 cr|\(5 cr/.test(all), `tube: the tube prints what the hatch pays (${all})`);
    const c0 = w.state.player.credits;
    ok(N.free(ctx, "leave").ok && w.state.player.credits - c0 === 15 && S.debrief!.credits === 15, `tube: and pays it, 15 cr (${w.state.player.credits - c0} cr)`);
  }
  {
    // One visit a box: a posting in the next box is struck off by the visit and said so; a visit below or a hearing refuses it.
    const w = town(44), ctx = w.ctx, at = ctx.boxes()[0]!;
    ctx.post("you", at, { kind: "company", by: "trade", label: "Company, 7-C" });
    const d = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
    ok(d.ok && ctx.posting("you", at)?.kind === "offices" && d.text.some((l) => /Company, 7-C.*struck off/.test(l)), "a visit strikes off the posting in the next box, and says which");
    const w2 = town(45), c2 = w2.ctx;
    c2.post("you", c2.boxes()[0]!, { kind: "below", by: "deep", label: "below, Level 2" }, { force: true });
    ok(!N.clockIn(c2, N.openTonight(c2)[0]!.id).ok && w2.state.player.charge === 27, "no visit while the machine is below in that box, and no charge taken");
  }
}

// ---- the partner in play: a neighbour who signed in works the visit beside the person, under rule
{
  /** A town where a neighbour has signed in with the person this shift, and the person has clocked in. */
  const pairTown = (seed: number) => {
    const w = new World(newWorld(seed, "you", people));
    w.use([offices]);
    const ctx = w.ctx;
    N.demoTwo(ctx);
    const d = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
    const S = N.sl(ctx), s = S.night!.visit, p = N.me(ctx)!, q = N.mateOf(ctx)!;
    for (const r of s.rooms) r.door = null;
    return { w, ctx, S, s, p, q, d };
  };
  const quiet = (s: E.Visit) => { for (const r of s.rooms) for (const t of r.things) if (t.t === "machine") t.gone = true; s.watch = 0; s.rest = 2; s.dir = 1; };
  {
    const { ctx, s, p, q, d } = pairTown(201);
    ok(d.ok && !!q && q.out === null && N.orderOf(ctx) === "with", "a signed neighbour is a live second person, on KEEP WITH ME");
    quiet(s);
    const watch0 = s.watch, ch0 = ctx.state.player.charge;
    ok(N.walk(ctx, 1).ok && p.room === 1 && q.room === 1 && p.walks === 1 && q.walks === 1, "one walk under KEEP WITH ME moves both");
    ok(ctx.state.player.charge === ch0 - E.CH_ROOM && q.charge === E.CH_IN + E.CH_ROOM, "the walk costs the person their own room charge only; the partner's is its own tally");
    ok(s.watch !== watch0 || s.rest !== 2, "the walk for two is one tick");
    const turns0 = [p.turns, q.turns], log0 = N.sl(ctx).log.length;
    const open = E.boxesOf(s.rooms[1]!).filter((b) => b.open && b.searched < b.layers.length).map((b) => b.name);
    const mine: E.Plan = { me: [["search", open[0] ?? null], ["stay", null], ["stay", null]], bot: null };
    const theirs = N.matePlan(ctx, mine);
    ok(!!theirs && N.playTurn(ctx, mine).ok && p.turns === turns0[0]! + 1 && q.turns === turns0[1]! + 1, "one turn resolves both plans: each fills one box");
    ok(N.sl(ctx).log.slice(log0).some((l) => l.includes(q.name)), "the night book tells the partner's beats in the third person");
    // WAIT HERE is for a landing only; GO HOME takes the partner to the lift and out, on its own walks, and nothing of the person's is spent.
    ok(!N.setOrder(ctx, "wait").ok, "WAIT HERE is refused off a landing");
    ok(N.setOrder(ctx, "home").ok && N.orderOf(ctx) === "home", "GO HOME is one press");
    const ch1 = ctx.state.player.charge, cr1 = ctx.state.player.credits;
    const room1 = p.room;
    for (let i = 0; i < 4 && q.out === null && N.me(ctx); i++) N.playTurn(ctx, { me: [["hide", null], ["hide", null], ["hide", null]], bot: null });
    ok(q.out === "walked out" && p.room === room1, `GO HOME: the partner walks to a lift and leaves, and the person stays where they are (${q.out}, room ${q.room})`);
    ok(ctx.state.player.credits === cr1 && ch1 - ctx.state.player.charge <= 4 * E.CH_AGAIN, "the partner's going home spends nothing of the person's");
  }
  {
    // Its own going home: when its boxes fall to its walk out and one, it goes home by itself and says so.
    const { ctx, s, p, q } = pairTown(202);
    quiet(s);
    N.walk(ctx, 1); N.walk(ctx, 2);
    q.boxes = E.walksOut(s, q.room) + 2;
    p.boxes = 12;
    N.playTurn(ctx, { me: [["stay", null], ["stay", null], ["stay", null]], bot: null });
    ok(N.orderOf(ctx) === "home" && N.sl(ctx).log.some((l) => new RegExp(`${q.name} has .* and starts for home`).test(l)), "the partner goes home by itself when its card is down to its walk out and one, and says so");
    for (let i = 0; i < 4 && q.out === null && N.me(ctx); i++) N.playTurn(ctx, { me: [["stay", null], ["stay", null], ["stay", null]], bot: null });
    ok(q.out === "walked out", `and it gets out (${q.out})`);
  }
  {
    // Held: a partner left on the second landing with the watchman walking in plays a hiding turn there, so the person is never held up.
    const { ctx, s, p, q } = pairTown(203);
    quiet(s);
    for (const j of [1, 2, 3]) N.walk(ctx, j);
    ok(N.setOrder(ctx, "wait").ok, "WAIT HERE on a landing");
    N.walk(ctx, 4);
    ok(q.room === 3 && p.room === 4, "the person walks on alone; the partner waits on the landing");
    s.watch = 2; s.dir = 1; s.rest = 0; s.divert = null;
    const t0 = q.turns;
    N.playTurn(ctx, { me: [["stay", null], ["stay", null], ["stay", null]], bot: null });
    ok(E.heldUp(s, p.room) === null && q.turns >= t0 + (s.watch === 3 ? 0 : 1), `the watchman on the partner's landing never holds the person up (watchman in ${s.watch}, partner turns ${q.turns - t0})`);
    ok(N.walk(ctx, "back").ok || E.wmIn(s, p.room), "and the person can walk on");
  }
  {
    // The whistle shows out both, and the debrief says what each took.
    const { w, ctx, S, q } = pairTown(204);
    N.walk(ctx, 1);
    w.soundWhistle();
    ok(!S.inside && S.debrief?.shownOut === true && q.out === "shown out" && /shown out/.test(S.debrief?.partner?.how ?? ""), "the whistle shows out the person and the partner both");
  }
  {
    // Drawers and cover: the partner's turn never searches a drawer the person's turn will empty, never takes what the person
    // takes, and never wants the cover the person is in on that beat. Checked on the careful visitor's turns in many rooms.
    let tried = 0, clash = 0, empties = 0;
    for (let seed = 1; seed <= 60; seed++) for (const j of [1, 2, 4, 5, 6]) {
      const [s, you] = nightOf(N.deptById(seed % 2 ? "enquiries" : "post"), seed), q = E.newPerson("Mara Pell", "porter");
      E.join(s, q);
      for (const x of [you, q]) { x.room = j; x.entered = [0, 1, 2, 3, 4, 5, 6]; }
      if (seed % 3 === 0) { s.watch = j; s.wmRound = [seed % 3, (seed + 1) % 3, 0]; } else { s.watch = 0; s.rest = 2; }
      const mine = advise(s, you, q)?.plan;
      if (!mine) continue;
      const theirs = partnerPlan(s, q, you, mine, "with");
      if (!theirs) continue;
      tried++;
      const room = s.rooms[j]!, cv = coversOf(s, you, mine.me);
      for (const b of E.boxesOf(room)) {
        const n = [...mine.me, ...theirs.me].filter(([v, t]) => v === "search" && t === b.name).length;
        if (b.open && n > b.layers.length - b.searched) clash++;
      }
      for (const [v, t] of theirs.me) if (v === "take" && mine.me.some(([v2, t2]) => v2 === "take" && t2 === t)) clash++;
      theirs.me.forEach(([v, t], c) => { if (v === "hide" && t !== null && t === cv[c]) clash++; });
      const out = E.resolve(s, { you: mine, [q.name]: theirs });
      empties += out.filter((l) => /searched the .*: empty|You looked for cover and none was free/.test(l)).length;
      check(s, `drawers and cover ${seed}/${j}`);
    }
    ok(tried > 100 && clash === 0 && empties === 0, `the two never go for the same drawer, the same article or the same cover (${tried} turns, ${clash} clashes, ${empties} empty drawers or covers for the person)`);
  }
  {
    // A shoulder is two shoulders, and a beat helping the partner's tender is a beat it forces the door.
    const [s, you] = nightOf(N.deptById("enquiries"), 9), q = E.newPerson("Mara Pell", "shover");
    E.join(s, q);
    const j = s.rooms.findIndex((r, i) => i > 0 && i < 6 && r.door !== null);
    if (j > 0) {
      for (const x of [you, q]) { x.room = j; x.entered = [0, 1, 2, 3, 4, 5, 6]; }
      const sh = partnerPlan(s, q, you, { me: [["shoulder", "door"], ["stay", null], ["stay", null]], bot: null }, "with")!;
      ok(sh.me[0]![0] === "shoulder", "a shoulder from the person is a shoulder from the partner on the same beat");
      const hp = partnerPlan(s, q, you, { me: [["stay", null], ["help", q.name], ["stay", null]], bot: null }, "with")!;
      ok(hp.me[1]![0] === "help" && hp.bot !== null && hp.bot[0] === 1 && hp.bot[2] === "door", "helping the partner's tender puts it to the far door on that beat");
    }
  }
  {
    // Asking on the spot: the lift hall lists who looked in, lamp lit and box free; one press each a night.
    let asked = 0, came = 0, crew = 0, listedRight = true;
    for (let seed = 300; seed < 330; seed++) {
      const w = new World(newWorld(seed, "you", people));
      w.use([offices]);
      const ctx = w.ctx;
      w.soundWhistle(); w.soundWhistle();
      const hall = N.liftHall(ctx);
      for (const r of hall) if (!(ctx.present(r.id) && ctx.lampLit(r.id) && N.nextBoxFree(ctx, r.id).ok)) listedRight = false;
      const r = hall.find((x) => x.crewMate) ?? hall[0];
      if (!r) continue;
      const box = ctx.boxes()[0]!;
      const d = N.askNow(ctx, r.id);
      asked++;
      if (r.crewMate) crew++;
      ok(d.ok && !N.liftHall(ctx).some((x) => x.id === r.id) && !N.askNow(ctx, r.id).ok, "the press is used up for that neighbour for the night");
      if (N.signedIn(ctx, r.id)) {
        came++;
        ok(N.partnerOf(ctx, "you") === r.id && ctx.posting(r.id, box)?.kind === "offices", "one who comes is booked as an answered slip books them, and their box is taken");
        ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok && N.mateOf(ctx)?.name === r.name, "and comes in with the person");
      } else ok(ctx.posting(r.id, box)?.kind !== "offices", "one who says not tonight keeps their box");
      if (r.crewMate) ok(N.signedIn(ctx, r.id), "a crew-mate asked in the lift hall comes");
    }
    console.log(`  asked in the lift hall: ${asked} asked, ${crew} of them crew-mates, ${came} came.`);
    ok(listedRight && asked > 5 && came > 0, `the lift hall lists only neighbours present, lamp lit and free, and some come (${asked} asked, ${came} came)`);
  }
}

// ---- the audit's gaps, put right in the rules (items 1 to 8)
{
  /** Two visitors in room j of a quiet department: every door open, the watchman sitting in his cubby, no machine running rough. */
  const pairIn = (seed: number, j: number, ta = "trolley", tb = "trolley", lampA = 0): E.Visit => {
    const s = E.newVisit(seed, E.genDepartment(seed, seed), [E.newPerson("a", ta, false, lampA), E.newPerson("b", tb)]);
    for (const r of s.rooms) { r.door = null; r.rough = null; }
    for (const p of s.people) { p.room = j; p.entered = [0, 1, 2, 3, 4, 5, 6, 7]; }
    s.watch = 0; s.rest = 2; s.dir = 1;
    return s;
  };
  const stand = (sp: string): E.Plan => ({ me: [["stay", sp], ["stay", sp], ["stay", sp]], bot: null });
  const officeOf = (s: E.Visit) => [1, 2, 4, 5].find((j) => s.rooms[j]!.kind === "office")!;

  // 1. A turn spent only hiding costs nothing, with the watchman in the room or not, and still fills a box.
  for (let seed = 1; seed <= 20; seed++) {
    const s = pairIn(seed, 2), a = E.P(s, "a");
    a.turnsIn["2"] = 1;
    ok(E.turnCharge(s, a, hide) === 0 && E.turnCharge(s, a, idle) === 0 && E.onlyHiding(hide) && !E.onlyHiding({ me: hide.me, bot: [0, "shield", "a"] }), "1: only hiding is free wherever the watchman is");
    ok(E.turnCharge(s, a, { me: [["search", "desks"], ["hide", null], ["hide", null]], bot: null }) === E.CH_AGAIN, "1: a second turn of work in a room costs 1");
    const ch = a.charge, bx = a.boxes, tu = a.turns, text = E.resolve(s, { a: plan(hide), b: plan(hide) });
    ok(a.charge === ch && a.boxes === bx - 1 && a.turns === tu + 1 && a.turnsIn["2"] === 1, "1: a hiding turn with the watchman away takes no charge and fills a box");
    ok(text.some((l) => /^\(a did nothing but keep out of sight: no charge, but it was a turn and filled a box of a's card\.\)$/.test(l)), "1: the night book says whose hiding turn was free");
  }

  // 2. After a noise the lamp shows the rounds again: 3 the first machine's, 4 every machine's, 5 from the room next door.
  {
    let tried = 0;
    for (let seed = 1; seed <= 60 && tried < 12; seed++) {
      const probe = pairIn(seed, 1);
      const j = [1, 2, 4, 5].find((x) => E.liveMachines(probe.rooms[x]!).length >= 2);
      if (j === undefined) continue;
      tried++;
      for (const [bonus, want] of [[0, 0], [2, 1], [3, 9]] as const) {   // the shover: lamp 1, 3, 4; motors 4 and no tread, so its forcing is loud
        const s = pairIn(seed, j, "shover", "trolley", bonus), room = s.rooms[j]!, ms = E.liveMachines(room);
        room.door = { force: 9, elsewhere: null };
        const safe = room.spots.length - 1;               // an office: four spots, and the machines keep off the far wall
        for (const m of ms) m.round = [0, 1, 2];
        E.postRounds(s);
        const loud = s.stats.loud;
        E.resolve(s, { a: { me: stand(room.spots[safe]!).me, bot: [0, "force", "door"] }, b: stand(room.spots[safe]!) });
        const shown = ms.filter((m) => JSON.stringify(E.knownRound(s, j, m)) === JSON.stringify(m.round)).length;
        ok(s.stats.loud > loud, `2: forcing the door was a noise (seed ${seed})`);
        ok(ms[0]!.round.join() !== "0,1,2", `2: the noise put the machines out of step (seed ${seed})`);
        ok(want === 0 ? ms.every((m) => E.knownRound(s, j, m).every((x) => x === null))
          : want === 1 ? E.knownRound(s, j, ms[0]!).every((x, c) => x === ms[0]!.round[c]) && ms.slice(1).every((m) => E.knownRound(s, j, m).every((x) => x === null)) : shown === ms.length,
          `2: after the noise a lamp of ${1 + bonus} shows ${want === 0 ? "nothing" : want === 1 ? "the first machine's round" : "every round"} again (seed ${seed}, ${shown} of ${ms.length} known)`);
      }
      // A lamp of 5 in the room next door shows the room's new rounds.
      const s = pairIn(seed, j, "lantern"), b = E.P(s, "b");
      E.P(s, "a").room = j - 1;
      for (const m of E.liveMachines(s.rooms[j]!)) for (const k of Object.keys(s.known)) if (k.startsWith(`${j}:${m.name}:`)) delete s.known[k];
      ok(E.relight(s, j) !== null && E.liveMachines(s.rooms[j]!).every((m) => E.knownRound(s, j, m).every((x, c) => x === m.round[c])) && b.room === j, `2: a lamp of 5 next door shows every round after a noise (seed ${seed})`);
    }
    ok(tried >= 5, `2: rooms with two machines to try (${tried})`);
  }

  // 3. A punch card is fed from beside the machine: the card stops it, it knocks nobody that beat, and any other machine there still acts.
  for (let seed = 1; seed <= 20; seed++) {
    const s0 = pairIn(seed, 1), j = officeOf(s0);
    const s = pairIn(seed, j), room = s.rooms[j]!, a = E.P(s, "a"), b = E.P(s, "b");
    for (const m of E.liveMachines(room)) if (m.name !== "floor polisher") m.gone = true;
    const pol = E.liveMachines(room).find((m) => m.name === "floor polisher")!;
    pol.round = [1, 1, 1];
    a.pockets.push(E.art(E.mkRng(seed), "card"));
    const vase = E.art(E.mkRng(seed + 1), "furniture"); a.hands.push(vase);
    const knocks = s.stats.knocks;
    const text = E.resolve(s, { a: { me: [["feed", "floor polisher"], ["stay", null], ["stay", null]], bot: null }, b: stand(room.spots[1]!) });
    ok(pol.gone && E.cardsOf(a) === 0 && a.spot === 1 && a.hands.includes(vase) && s.stats.knocks === knocks && b.out === null, `3: the feeder and a partner on the machine's spot are not knocked by the machine fed (seed ${seed})`);
    ok(text.some((l) => /fed a punch card to the floor polisher at the aisle, from beside it/.test(l)), "3: the night book says the card was fed from beside the machine");
    // Another machine on the same spot acts as it would.
    const s2 = pairIn(seed, j), r2 = s2.rooms[j]!, a2 = E.P(s2, "a");
    for (const m of E.liveMachines(r2)) if (m.name !== "floor polisher") m.gone = true;
    E.liveMachines(r2).find((m) => m.name === "floor polisher")!.round = [1, 1, 1];
    r2.things.push({ t: "machine", name: "mail cart", kind: "knock", round: [1, 1, 1], push: 2, gone: false });
    a2.pockets.push(E.art(E.mkRng(seed), "card"));
    const k2 = s2.stats.knocks;
    E.resolve(s2, { a: { me: [["feed", "floor polisher"], ["stay", r2.spots[3]!], ["stay", r2.spots[3]!]], bot: null }, b: plan(hide) });
    ok(E.thing(r2, "floor polisher")!.t === "machine" && (E.thing(r2, "floor polisher") as E.Machine).gone && s2.stats.knocks === k2 + 1, "3: a second machine on the fed machine's spot still knocks the feeder");
    // With no card, the feeder does not walk onto the machine's spot.
    const s3 = pairIn(seed, j), a3 = E.P(s3, "a"), p3 = E.liveMachines(s3.rooms[j]!).find((m) => m.name === "floor polisher")!;
    for (const m of E.liveMachines(s3.rooms[j]!)) if (m !== p3) m.gone = true;
    a3.spot = 0; p3.round = [2, 2, 2];
    const t3 = E.resolve(s3, { a: { me: [["feed", "floor polisher"], ["stay", null], ["stay", null]], bot: null }, b: plan(hide) });
    ok(!p3.gone && a3.spot === 0 && t3.some((l) => l === "a has no punch card."), "3: no card, no feeding, and nobody steps in front of the machine");
  }

  // 4. Handing over between turns: same room, room of the right kind, free, no tick.
  for (let seed = 1; seed <= 10; seed++) {
    const s = pairIn(seed, 2), a = E.P(s, "a"), b = E.P(s, "b");
    const stamp = E.art(E.mkRng(seed), "stamp"), prize = E.art(E.mkRng(seed), "prize"), doc = E.art(E.mkRng(seed + 2), "document");
    a.pockets.push(stamp); a.hands.push(prize); b.hands.push(doc);
    const before = JSON.stringify([s.watch, s.rest, s.rc, a.boxes, b.boxes, a.charge, b.charge]);
    const list = E.handable(s, a, b);
    ok(list.length === 2 && list.find((x) => x.art === stamp)!.ok && list.find((x) => x.art === stamp)!.to === "pockets" && !list.find((x) => x.art === prize)!.ok && /both hands/.test(list.find((x) => x.art === prize)!.why), "4: the list says what may be handed over and why not");
    let d = E.handOver(s, a, b, `#${prize.id}`);
    ok(!d.ok && a.hands.includes(prize) && /both hands/.test(d.text[0]!), `4: the prize wants both of the receiver's hands (${d.text[0]})`);
    d = E.handOver(s, a, b, "stamp");
    ok(d.ok && b.pockets.includes(stamp) && !a.pockets.includes(stamp) && /^a handed stamp .*to b, into b's pocket\.$/.test(d.text[0]!), `4: a stamp goes into the receiver's pocket (${d.text[0]})`);
    ok(E.handOver(s, b, a, `#${doc.id}`).ok === false, "4: a hand full with the prize has no hand free");
    b.hands = []; b.tender.load.push(doc);
    d = E.handOver(s, a, b, `#${prize.id}`);
    ok(d.ok && b.hands.includes(prize) && E.held(b) === 2 && !a.hands.length, "4: the prize handed over into two empty hands");
    ok(JSON.stringify([s.watch, s.rest, s.rc, a.boxes, b.boxes, a.charge, b.charge]) === before, "4: handing over is free and passes no tick");
    b.room = 3;
    ok(!E.handOver(s, b, a, `#${prize.id}`).ok && E.handable(s, b, a).every((x) => !x.ok && /not here/.test(x.why)), "4: nothing is handed between rooms");
    check(s, `hand-over ${seed}`);
  }

  // 5. Shouldering together: two shoulders on one beat make force 2, a helper adds 1, and a failure says force against need.
  for (let seed = 1; seed <= 20; seed++) {
    const s0 = pairIn(seed, 1), j = officeOf(s0);
    const mk = (force: number) => {
      const s = pairIn(seed, j), room = s.rooms[j]!;
      for (const m of E.liveMachines(room)) m.gone = true;
      room.door = { force, elsewhere: null };
      return s;
    };
    const shoulder: E.Plan = { me: [["shoulder", "door"], ["stay", null], ["stay", null]], bot: null };
    let s = mk(2);
    ok(E.doorForceOn(s, { a: plan(shoulder), b: plan(shoulder) }, 0)?.force === 2, "5: the screen's forecast of two shoulders is force 2");
    let text = E.resolve(s, { a: plan(shoulder), b: plan(shoulder) });
    ok(s.rooms[j]!.door === null && text.some((l) => /^A at the shoulder \(1\), b at the shoulder \(1\): force 2 against the far door's 2, and it gave/.test(l)), `5: two shoulders on one beat open a door of force 2 (${text.filter((l) => /force/.test(l)).join(" | ")})`);
    s = mk(3);
    text = E.resolve(s, { a: plan(shoulder), b: plan(shoulder) });
    ok(s.rooms[j]!.door !== null && text.some((l) => /force 2 against the far door's 3, and it held\.$/.test(l)), "5: a failed shoulder says the force it had against the force needed");
    s = mk(2);
    const helpA: E.Plan = { me: [["help", "a"], ["stay", null], ["stay", null]], bot: null };
    ok(E.doorForceOn(s, { a: plan(shoulder), b: plan(helpA) }, 0)?.force === 2, "5: a shoulder and a helper are force 2 in the forecast");
    text = E.resolve(s, { a: plan(shoulder), b: plan(helpA) });
    ok(s.rooms[j]!.door === null && text.some((l) => /b helping \(1\)/.test(l)), "5: one shoulders, the other helps, and a door of force 2 gives");
    s = mk(4);
    text = E.resolve(s, { a: { me: shoulder.me, bot: [0, "force", "door"] }, b: plan(shoulder) });
    ok(s.rooms[j]!.door !== null && text.some((l) => /the trolley forcing \(1\).*force 3 against the far door's 4, and it held/.test(l)), "5: shoulders and a tender forcing on the same beat are one push");
  }

  // 6. What the screen offers: shield the partner, and the horn's rooms.
  {
    const s = pairIn(3, 2, "herald", "trolley"), a = E.P(s, "a"), b = E.P(s, "b"), room = s.rooms[2]!;
    ok(JSON.stringify(E.shieldable(s, a)) === JSON.stringify(["a", "b"]), "6: the tender may shield its own visitor or the partner in the room");
    for (const m of E.liveMachines(room)) m.gone = true;
    room.things.push({ t: "machine", name: "franking machine", kind: "knock", round: [1, 1, 1], push: 3, gone: false });
    E.resolve(s, { a: { me: stand(room.spots[0]!).me, bot: [0, "shield", "b"] }, b: stand(room.spots[1]!) });
    ok(a.tender.took === 1 && s.stats.knocks === 2, "6: a shield on the partner takes the partner's first knock from the shielding tender's plating");
    ok(E.hornRooms(s, a).length === s.rooms.length && E.hornRooms(s, b).length === 0, "6: the horn may send him to any room; no horn, no rooms");
    b.room = 0;
    ok(JSON.stringify(E.shieldable(s, a)) === JSON.stringify(["a"]), "6: nobody to shield in another room");
  }

  // 7. The landing clock: once for each visitor, each to their own card, and the line names whose card.
  {
    const s = pairIn(4, 3), a = E.P(s, "a"), b = E.P(s, "b"), you = E.newPerson("you", "fixer", true);
    a.boxes = 7; b.boxes = 4;
    let d = E.punchClock(s, a);
    ok(d.ok && a.boxes === 7 + E.CLOCK_ADDS && b.boxes === 4 && d.text[0] === `a punched the landing clock: ${E.CLOCK_ADDS} more boxes on a's card, which has 12 boxes left.`, `7: a's punch is on a's card, and says so (${d.text[0]})`);
    d = E.punchClock(s, a);
    ok(!d.ok && /a has already punched this clock: it adds to a's card once/.test(d.text[0]!) && a.boxes === 12, "7: once for each visitor");
    d = E.punchClock(s, b);
    ok(d.ok && b.boxes === 4 + E.CLOCK_ADDS && a.boxes === 12 && /on b's card, which has 9 boxes left/.test(d.text[0]!), "7: the partner's punch is the partner's own once, on the partner's card");
    E.join(s, you); you.room = 3;
    ok(/^You punched the landing clock: \d+ more boxes on your card, which has \d+ boxes left\.$/.test(E.punchClock(s, you).text[0]!), "7: the person's line says your card");
  }

  // 8. Before a walk: what it leaves the visitor with, played on a copy and the visit untouched.
  for (let seed = 1; seed <= 40; seed++) {
    const s = pairIn(seed, 2), a = E.P(s, "a");
    a.entered = [0, 1, 2];
    s.watch = 5; s.dir = -1; s.rest = 0;
    const was = JSON.stringify(s);
    const pv = E.walkPreview(s, a, 3);
    ok(JSON.stringify(s) === was, "8: a preview leaves the visit as it was");
    const d = E.go(s, ["a"], 3);
    ok(pv.ok === d.ok && pv.boxes === a.boxes && pv.charge === E.CH_ROOM && pv.walksOut === E.walksOut(s, 3) && pv.watchman === E.wmIn(s, 3) && pv.spare === a.boxes - E.walksOut(s, 3) - (pv.watchman ? 1 : 0) && pv.turn === a.boxes > 0,
      `8: the preview is what the walk does (seed ${seed})`);
    // A walk that meets the watchman: he is due in room 4 on the next tick.
    const t = pairIn(seed, 3, "trolley"), q = E.P(t, "a");
    t.watch = 5; t.dir = -1; t.rest = 0;
    const meet = E.walkPreview(t, q, 4);
    ok(meet.ok && meet.watchman && meet.spare === q.boxes - 1 - E.walksOut(t, 4) - 1 && !meet.shownOut, `8: a walk into the room he walks into says he will be there (seed ${seed})`);
    q.boxes = 1;
    const full = E.walkPreview(t, q, 4);
    ok(full.ok && full.shownOut && full.overtime, "8: a walk that fills the card under his eye says shown out");
    const u = pairIn(seed, 5), r = E.P(u, "a");
    r.boxes = 3; u.watch = 0; u.rest = 2;
    const far = E.walkPreview(u, r, 6);
    ok(far.ok && far.overtime && !far.shownOut && far.spare < 0 && far.walksOut === 3, `8: too few boxes to walk out from there is certain overtime (spare ${far.spare})`);
    const shut = pairIn(seed, 4), sp = E.P(shut, "a");
    shut.rooms[4]!.door = { force: 3, elsewhere: null };
    const no = E.walkPreview(shut, sp, 5);
    ok(!no.ok && /The far door/.test(no.why ?? ""), "8: a shut door is said before the walk");
    // A walk back that fills the card on a lift landing is left by at once: no overtime. One that leaves only the walk out says so.
    const lift = pairIn(seed, 4), la = E.P(lift, "a");
    la.boxes = 1; lift.watch = 0; lift.rest = 2;
    const lw = E.walkPreview(lift, la, "back");
    ok(lw.ok && lw.to === 3 && lw.boxes === 0 && !lw.overtime && lw.noTurn, `8: a walk that ends at a lift with the card full is not overtime (overtime ${lw.overtime}, noTurn ${lw.noTurn})`);
    const tight = pairIn(seed, 5), ta = E.P(tight, "a");
    ta.boxes = 2; tight.watch = 0; tight.rest = 2;
    const tw = E.walkPreview(tight, ta, "back");
    ta.boxes = 3;
    const tw2 = E.walkPreview(tight, ta, "back");
    ok(tw.ok && tw.noTurn && !tw.overtime && tw2.ok && !tw2.noTurn, `8: a walk that leaves the boxes for the walk out and no turn is marked (${tw.noTurn}, ${tw2.noTurn})`);
  }
}

// ---- the careful visitor's advice and the partner (the play-test's faults, 1 to 7)
{
  /** One visitor (or two) in room j of a department by night: every door open, nothing running rough, the watchman in his cubby. */
  const setIn = (dept: string, seed: number, j: number, mate: string | null = null): [E.Visit, E.Person, E.Person | null] => {
    const [s, you] = nightOf(N.deptById(dept), seed);
    const q = mate ? E.newPerson("Mara Pell", mate) : null;
    if (q) { q.boxes = you.boxes; E.join(s, q); }
    for (const r of s.rooms) { r.rough = null; r.door = null; }
    for (const x of [you, q]) if (x) { x.room = j; x.entered = [0, 1, 2, 3, 4, 5, 6, 7]; }
    s.seen = [0, 1, 2, 3, 4, 5, 6, 7]; s.watch = 0; s.rest = 2; s.dir = 1;
    return [s, you, q];
  };
  /** What a noise does to what is known of room j: every round there out of date, every record unread. */
  const forget = (s: E.Visit, j: number) => {
    for (const m of E.liveMachines(s.rooms[j]!)) for (const k of Object.keys(s.known)) if (k.startsWith(`${j}:${m.name}:`)) delete s.known[k];
    for (const t of s.rooms[j]!.things) if (t.t === "read") t.read = false;
  };
  /** The spot an act puts its visitor on, or null where it is not a spot of the floor (cover, help) or the visitor stays put. */
  const spotOf = (s: E.Visit, p: E.Person, [v, tg]: E.Act): number | null => {
    const room = s.rooms[p.room]!;
    if (["read", "search", "operate", "stamp", "sign", "memo"].includes(v)) { const t = E.thing(room, v === "memo" ? "director's desk" : tg); return t && t.t !== "machine" ? t.spot : null; }
    if (v === "take") return E.findNamed(room.floor, tg)?.spot ?? 1;
    if (v === "shoulder") return room.spots.length - 1;
    if (v === "stay" && tg !== null && room.spots.includes(tg)) return room.spots.indexOf(tg);
    return null;
  };
  const playAlone = (s: E.Visit, plans: Record<string, E.Plan>) => {
    const c = JSON.parse(JSON.stringify(s)) as E.Visit, k0 = c.stats.knocks;
    const out = E.resolve(c, Object.fromEntries(Object.entries(plans).map(([n, pl]) => [n, plan(pl)])));
    return { knocks: c.stats.knocks - k0, out, c };
  };

  // 1. The advice never puts the visitor where a knocking machine may be that beat unseen, unless the tender shields or holds then.
  {
    let tried = 0, blindRooms = 0, onBlind = 0, knocks = 0, unworthy = 0, reads = 0, worked = 0;
    for (const dept of ["enquiries", "post", "timekeeper", "accounts"]) for (let seed = 1; seed <= 40; seed++) for (const j of [1, 2, 4, 5, 6, 7]) {
      const [s, you] = setIn(dept, seed, j);
      if (seed % 2 === 0) forget(s, j);                  // after a noise: the rounds read "?"
      const blind = [0, 1, 2].map((c) => blindSpots(s, j, c));
      const a = advise(s, you);
      if (!a) continue;
      tried++;
      if (!blind.some((b) => b.length)) continue;
      blindRooms++;
      const bot = a.plan.bot, noisy = !!bot && bot[0] === 0 && (bot[1] === "tool" || bot[1] === "force");
      a.plan.me.forEach((act, c) => {
        const sp = spotOf(s, you, act), room = s.rooms[j]!;
        if (sp === null) return;
        const unseen = new Set([...blind[c]!, ...(noisy && c > 0 ? blind[c - 1]! : [])]);
        const guarded = !!bot && bot[0] === c && (bot[1] === "shield" || bot[1] === "hold");
        // Standing still where every spot of the floor is one such is no choice of the advice's.
        if (unseen.has(sp) && !guarded && !(act[0] === "stay" && unseen.size >= room.spots.length)) { onBlind++; console.error(`advice onto an unseen machine: ${dept} ${seed} room ${j} beat ${c + 1}: ${JSON.stringify(a.plan)} unseen ${[...unseen]}`); }
      });
      const k = playAlone(s, { you: a.plan }).knocks;
      knocks += k;
      if (!a.worth) unworthy++;
      else { worked++; if (a.plan.me.some(([v]) => v === "read")) reads++; }
    }
    console.log(`\nAdvice with rounds unseen: ${tried} rooms advised, ${blindRooms} with a machine's place unseen; there ${unworthy} said not worth a box, ${worked} worth one (${reads} of them read a record first); onto an unseen machine ${onBlind}, knocked flat ${knocks}.`);
    ok(tried > 500 && blindRooms > 200, `1: enough rooms with rounds unseen to judge the advice (${blindRooms} of ${tried})`);
    ok(onBlind === 0, `1: the advice never stands the visitor where a knocking machine may be unseen, unless the tender shields or holds then (${onBlind})`);
    ok(knocks === 0, `1: played as advised with nothing running rough, nobody is knocked flat (${knocks})`);
    ok(reads > 0 && unworthy > 0, `1: with rounds unseen the advice reads the record, or says the room is not worth a box (${reads} reads, ${unworthy} not worth it)`);
  }

  // 6. Feeding a punch card: the machine fed is gone as the beat starts, so feeding it wants no shield and no hold.
  {
    let fed = 0, knocked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const [s0] = setIn("enquiries", seed, 1);
      const j = [1, 2, 4, 5].find((x) => s0.rooms[x]!.kind === "office");
      if (j === undefined) continue;
      const [s, you] = setIn("enquiries", seed, j);
      const room = s.rooms[j]!, pol = E.liveMachines(room).find((m) => m.name === "floor polisher")!;
      for (const m of E.liveMachines(room)) if (m !== pol) m.gone = true;
      pol.round = [3, 3, 3]; E.postRounds(s);           // camped on the filing cabinet
      you.pockets.push(E.art(E.mkRng(seed), "card"));
      you.tender.took = you.tender.plating;              // no shield left, and a fixer cannot hold a polisher
      const a = advise(s, you);
      if (!a || !a.plan.me.some(([v, t]) => v === "feed" && t === "floor polisher")) continue;
      fed++; knocked += playAlone(s, { you: a.plan }).knocks;
    }
    ok(fed >= 10 && knocked === 0, `6: a machine camped on a drawer is fed a card with no tender in front of it, and knocks nobody (${fed} fed, ${knocked} knocked)`);
  }

  /**
   * What two plans in one room do twice: more searches of a drawer than it has, a seal stamped or signed past what it wants, the
   * clock punched twice, a record read twice, a machine fed twice, one article taken twice, one cover on one beat for two.
   */
  const twice = (s: E.Visit, j: number, plans: [E.Person, E.Plan][]): string[] => {
    const room = s.rooms[j]!, out: string[] = [];
    const acts = plans.flatMap(([q, pl]) => pl.me.map((a) => [q.name, a] as const));
    const n = (v: string, t: string | null) => acts.filter(([, a]) => a[0] === v && a[1] === t).length;
    for (const b of E.boxesOf(room)) {
      if (b.open) { if (n("search", b.name) > b.layers.length - b.searched) out.push(`search ${b.name}`); continue; }
      const needStamp = b.wants.includes("stamp") && !b.stamped ? 1 : 0, needSig = b.wants.includes("two") ? Math.max(0, 2 - b.sigs.length) : 0;
      const stamps = n("stamp", b.name), signers = b.wants.includes("two") ? new Set(acts.filter(([w, a]) => a[0] === "sign" && a[1] === b.name && !b.sigs.includes(w)).map(([w]) => w)).size : 0;
      if (stamps > needStamp + (b.pair ? 0 : needSig) || stamps + signers > needStamp + needSig) out.push(`seal ${b.name}`);
    }
    const ck = E.clockOf(room);
    if (ck && n("operate", "time clock") > (ck.punched.length ? 0 : 1)) out.push("clock");
    for (const t of room.things) if ((t.t === "read" && n("read", t.name) > 1) || (t.t === "machine" && n("feed", t.name) > 1)) out.push(`${t.t} ${t.name}`);
    for (const a of room.floor) if (n("take", `#${a.id}`) > 1) out.push("take");
    const covers = plans.map(([q, pl]) => coversOf(s, q, pl.me));
    for (let c = 0; c < 3; c++) { const cs = covers.map((x) => x[c]).filter((x) => x); if (new Set(cs).size < cs.length) out.push(`cover beat ${c + 1}`); }
    return out;
  };
  const WASTE = /no use for a stamp now|already signed for|has both its signatures|: empty\.|none was free|has gone already|is not sealed/;

  // 2 and 3. The advice is made round the partner's shown plan, and the partner's round the person's: nothing done twice.
  {
    let tried = 0, doubled = 0, wasted = 0, random = 0, randomDoubled = 0;
    const rng = E.mkRng(4242);
    for (const dept of ["enquiries", "post", "accounts", "boiler"]) for (let seed = 1; seed <= 30; seed++) for (const j of [1, 2, 4, 5, 6]) {
      const [s, you, q] = setIn(dept, seed, j, seed % 3 ? "porter" : "fixer");
      const room = s.rooms[j]!;
      if (seed % 2) you.pockets.push(E.art(E.mkRng(seed), "stamp"));
      if (seed % 3 === 0) q!.pockets.push(E.art(E.mkRng(seed + 9), "stamp"));
      const sb = E.boxesOf(room).find((b) => b.wants.includes("two") && !b.open);
      if (sb && seed % 4 === 1) sb.sigs.push(you.name);   // the person signed it on an earlier turn
      for (const order of ["with", "work", "watch"] as Order[]) {
        const a = advise(s, you, q, order === "watch", order);
        if (!a) continue;
        const m = partnerPlan(s, q!, you, a.plan, order);
        if (!m) continue;
        tried++;
        const d = twice(s, j, [[you, a.plan], [q!, m]]);
        if (d.length) { doubled++; console.error(`advised and partner plans double up (${d.join(", ")}): ${dept} ${seed} room ${j} ${order}: ${JSON.stringify(a.plan.me)} / ${JSON.stringify(m.me)}`); }
        const r = playAlone(s, { you: a.plan, [q!.name]: m });
        if (r.knocks === 0 && r.out.some((l) => WASTE.test(l))) { wasted++; console.error(`a beat wasted: ${dept} ${seed} room ${j} ${order}: ${r.out.filter((l) => WASTE.test(l)).join(" | ")}`); }
      }
      // The partner answering any plan of the person's: whatever the person does twice is theirs, the partner adds nothing twice.
      const targets: E.Act[] = [...room.things.filter((t) => t.t !== "machine").flatMap((t) => [["search", t.name], ["stamp", t.name], ["sign", t.name], ["read", t.name], ["operate", t.name]] as E.Act[]),
        ...room.cover.map((cv) => ["hide", cv.name] as E.Act), ...room.floor.map((x) => ["take", `#${x.id}`] as E.Act), ["stay", null]];
      for (let k = 0; k < 4; k++) {
        const mine: E.Plan = { me: [0, 1, 2].map(() => rng.choice(targets)), bot: null };
        if (E.checkPlans(s, { you: mine }).length) continue;
        const m = partnerPlan(s, q!, you, mine, "with");
        if (!m) continue;
        random++;
        const own = new Set(twice(s, j, [[you, mine]]));
        const added = twice(s, j, [[you, mine], [q!, m]]).filter((x) => !own.has(x));
        if (added.length) { randomDoubled++; console.error(`the partner doubles the person (${added.join(", ")}): ${dept} ${seed} room ${j}: ${JSON.stringify(mine.me)} / ${JSON.stringify(m.me)}`); }
      }
    }
    console.log(`  Advice beside a partner: ${tried} turns, ${doubled} doubled up, ${wasted} with a beat wasted; the partner against ${random} random plans of the person's, ${randomDoubled} doubled.`);
    ok(tried > 600 && doubled === 0 && wasted === 0, `2: the advice and the partner's plan never stamp, sign, punch, search, read, feed, take or hide twice (${doubled} of ${tried} doubled, ${wasted} wasted a beat)`);
    ok(random > 600 && randomDoubled === 0, `3: the partner's plan, made round any plan of the person's, adds nothing done twice (${randomDoubled} of ${random})`);
  }
  {
    // 2, as the tester found it: the partner's signature finishes a strongbox the person has signed, so the person keeps the stamp.
    let tried = 0, stamped = 0, signed = 0;
    for (let seed = 1; seed <= 200 && tried < 20; seed++) {
      const [s0] = setIn("enquiries", seed, 1);
      const j = [1, 2, 4, 5].find((x) => E.boxesOf(s0.rooms[x]!).some((b) => b.name === "strongbox" && b.wants.length === 1 && b.wants[0] === "two"));
      if (j === undefined) continue;
      const [s, you, q] = setIn("enquiries", seed, j, "porter");
      for (const m of E.liveMachines(s.rooms[j]!)) m.gone = true;
      const sb = E.boxesOf(s.rooms[j]!).find((b) => b.name === "strongbox")!;
      sb.sigs.push(you.name); sb.by.push(you.name);
      you.pockets.push(E.art(E.mkRng(seed), "stamp"));
      const a = advise(s, you, q, false, "with");
      if (!a) continue;
      tried++;
      if (a.plan.me.some(([v, t]) => v === "stamp" && t === "strongbox")) stamped++;
      if (partnerPlan(s, q!, you, a.plan, "with")!.me.some(([v, t]) => v === "sign" && t === "strongbox")) signed++;
    }
    ok(tried >= 10 && stamped === 0 && signed === tried, `2: the person keeps the stamp when the partner's signature finishes the seal, and the partner signs (${tried} rooms, ${stamped} stamped, ${signed} signed)`);
    // And the time clock: punched on the partner's shown plan, it is not in the advice.
    let clocks = 0, punched = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const [s, you, q] = setIn("enquiries", seed, 6, "porter");
      you.pockets.push(E.art(E.mkRng(seed), "stamp"));
      const shown: E.Plan = { me: [["operate", "time clock"], ["stay", null], ["stay", null]], bot: null }, still: E.Plan = { me: [["stay", null], ["stay", null], ["stay", null]], bot: null };
      const a = advise(s, you, q, false, "with", shown), idle = advise(s, you, q, false, "with", still);
      if (!a || !idle?.plan.me.some(([v]) => v === "operate")) continue;
      clocks++;
      if (a.plan.me.some(([v]) => v === "operate")) punched++;
    }
    ok(clocks >= 5 && punched === 0, `2: with the clock on the partner's shown plan the advice does not punch it (${clocks} back offices, ${punched} punched)`);
  }

  // 4. Orders: the partner changes its own order only for home, and says so; WORK THE ROOM stays behind and keeps its order.
  {
    let nights = 0, changes = 0, silent = 0, notHome = 0, behind = 0, alone = 0, finished = 0, falseDone = 0;
    for (const order of ORDERS) for (const dept of ["enquiries", "post", "personnel", "boiler"]) for (let seed = 1; seed <= 10; seed++) {
      const [s, you] = nightOf(N.deptById(dept), seed), q = E.newPerson("Mara Pell", "porter");
      q.boxes = you.boxes; E.join(s, q);
      const log: string[] = [];
      const t = scriptedVisit(s, "you", { partner: q.name, order, log });
      nights++; changes += t.orders.length;
      for (const o of t.orders) {
        if (!o.lines.some((l) => /starts for home/.test(l))) silent++;
        if (o.to !== "home") notHome++;
      }
      if (order === "work") {
        alone += log.filter((l) => / works room \d alone\./.test(l)).length;
        finished += log.filter((l) => /has finished room \d and comes on after you/.test(l)).length;
        behind += Number(log.some((l) => / works room \d alone\./.test(l)));
        // "Has finished" is said only of a room with nothing open left to search: a drawer left there is a false line.
        for (const l of log) {
          const j = Number(l.match(/has finished room (\d) and comes on after you/)?.[1] ?? -1);
          if (j >= 0 && E.boxesOf(s.rooms[j]!).some((b) => b.open && b.searched < b.layers.length && b.name !== N.SAFE)) falseDone++;
        }
      }
      ok(you.out !== null && q.out !== null, `4: ${order} ${dept} ${seed}: both are out at the end`);
    }
    console.log(`  Orders over ${nights} scripted nights: ${changes} changed by the partner, every one for home; WORK THE ROOM stayed behind on ${behind} nights, ${alone} turns alone, ${finished} times finished and came on.`);
    ok(silent === 0 && notHome === 0, `4: the partner changes its own order only to start for home, and says so (${silent} without a line, ${notHome} to another order)`);
    ok(falseDone === 0, `6: WORK THE ROOM says it has finished a room only when nothing open is left there to search (${falseDone} not so)`);
    ok(behind >= 10 && finished > 0, `4: WORK THE ROOM stays behind to work a room and then comes on, its order standing (${behind} nights, ${finished} catch-ups)`);
    // As the tester played it, through the night's own calls: WORK THE ROOM is still the order after the walks of a visit.
    let kept = 0, tried = 0, stayed = 0;
    for (let seed = 205; seed < 217; seed++) {
      const w = new World(newWorld(seed, "you", people));
      w.use([offices]);
      const ctx = w.ctx;
      N.demoTwo(ctx);
      if (!N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok) continue;
      const S = N.sl(ctx), s = S.night!.visit, p = N.me(ctx)!, q = N.mateOf(ctx)!;
      for (const r of s.rooms) { r.door = null; r.rough = null; }
      for (const r of s.rooms) for (const th of r.things) if (th.t === "machine") th.gone = true;
      s.watch = 0; s.rest = 2; s.dir = 1; s.noRest = false;
      tried++;
      N.setOrder(ctx, "work");
      let wrong = false;
      for (const j of [1, 2, 3, 4, 5]) {
        if (!N.me(ctx)) break;
        N.walk(ctx, j);
        if (N.me(ctx) && q.out === null && q.room !== p.room) stayed++;
        // The person keeps watch in cover while the partner works: the room is left with work in it when the person walks on.
        for (let k = 0; k < 4 && N.me(ctx) && (k === 0 || E.wmIn(s, p.room)); k++) N.playTurn(ctx, plan(hide));
        // Something worth a turn alone is left in the room as the person walks on.
        const bx = E.boxesOf(s.rooms[p.room]!).find((b) => b.open);
        if (bx) bx.layers.push([E.art(E.mkRng(seed * 7 + j), "blueprint")]);
        const o = N.orderOf(ctx);
        if (o !== "work" && !(o === "home" && S.log.some((l) => /ORDER CHANGED/.test(l)))) wrong = true;
      }
      if (!wrong) kept++;
    }
    ok(tried >= 10 && kept === tried && stayed > 0, `4: through the night's calls WORK THE ROOM stands after every walk, or changes for home with a line (${kept} of ${tried} nights; stayed behind ${stayed} times)`);
    // KEEP WITH ME and KEEP WATCH walk with the person; WAIT HERE does not; WORK THE ROOM walks along from a room with nothing for it.
    const [s, you, q] = setIn("enquiries", 3, 3, "porter");
    ok(follows("with", q!, you, s, 4) && follows("watch", q!, you, s, 4) && !follows("wait", q!, you, s, 4) && follows("work", q!, you, s, 4), "4: who walks with the person from a landing, by order");
  }

  // 5. Hand-over and the shelf: what is handed over is tubed or carried out; stamps come off a shelf and are left on one for the person.
  {
    let tubed = 0, carried = 0, took = 0, left = 0, stamps = 0, n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      n++;
      const [s, you, q] = setIn("enquiries", seed, 2, "porter");
      const doc = E.art(E.mkRng(seed), "document");
      you.hands.push(doc);
      ok(E.handOver(s, you, q!, `#${doc.id}`).ok, "5: the person hands the partner a paper");
      E.go(s, [you.name, q!.name], 3);
      const r = mateUpkeep(s, you, q!, "with", true);
      if (q!.sent.includes(doc) && r.lines.some((l) => /up the tube/.test(l))) tubed++;
      // A stamp on the shelf, the person with a stamp and the partner without: the partner takes it.
      s.rooms[3]!.shelf = [E.art(E.mkRng(seed + 1), "stamp")];
      you.pockets.push(E.art(E.mkRng(seed + 2), "stamp"));
      const r2 = mateUpkeep(s, you, q!, "with", false);
      if (E.stampsOf(q!) === 1 && !s.rooms[3]!.shelf!.length && r2.lines.some((l) => /took a stamp off the landing shelf/.test(l))) took++;
      // The prize handed over is carried out on GO HOME; the stamp is left on the lift landing's shelf for the person still inside.
      const prize = E.art(E.mkRng(seed + 3), "prize");
      q!.hands = [prize];
      you.room = 4;
      const r3 = mateUpkeep(s, you, q!, "home", false);
      if (q!.out === "walked out" && E.broughtOut(q!).includes(prize)) carried++;
      if (s.rooms[3]!.shelf!.some((a) => a.name === "stamp") && r3.lines.some((l) => /left a stamp on the shelf of room 3 for you/.test(l))) left++;
    }
    // A stamp handed to the partner is a stamp it stamps a seal with.
    for (let seed = 1; seed <= 200 && stamps < 5; seed++) {
      const [s0] = setIn("enquiries", seed, 1);
      const j = [1, 2, 4, 5].find((x) => E.boxesOf(s0.rooms[x]!).some((b) => b.name === "strongbox" && b.wants.length === 1 && b.wants[0] === "stamp"));
      if (j === undefined) continue;
      const [s, you, q] = setIn("enquiries", seed, j, "porter");
      for (const m of E.liveMachines(s.rooms[j]!)) m.gone = true;
      for (const b of E.boxesOf(s.rooms[j]!)) if (b.name !== "strongbox") b.searched = b.layers.length;
      const st = E.art(E.mkRng(seed), "stamp");
      you.pockets.push(st);
      E.handOver(s, you, q!, `#${st.id}`);
      const m = partnerPlan(s, q!, you, { me: [["stay", null], ["stay", null], ["stay", null]], bot: null }, "with");
      if (m && m.me.some(([v, t]) => v === "stamp" && t === "strongbox")) stamps++;
    }
    ok(tubed === n && took === n && carried === n && left === n, `5: a paper handed over goes up the tube, a stamp comes off the shelf, the prize handed over is carried out, and stamps are left for the person (${tubed}, ${took}, ${carried}, ${left} of ${n})`);
    ok(stamps === 5, `5: a stamp handed to the partner stamps a seal the person cannot (${stamps} of 5)`);
    // The scripted person takes up a stamp left on a landing shelf it walks onto.
    const [s, you] = setIn("enquiries", 1, 4);
    const st = E.art(E.mkRng(7), "stamp");
    s.rooms[3]!.shelf = [st];
    you.boxes = 3;
    scriptedVisit(s, "you");
    ok(!s.rooms[3]!.shelf!.length && E.broughtOut(you).includes(st), `5: the scripted person picks up a stamp left on the shelf of a landing it walks onto (${you.out} from room ${you.room})`);
  }

  // 7. The watchman's book: the scripted visitor looks at it on the first landing, so a night with it unread plays as before.
  {
    let same = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const one = (book: boolean) => { const s = fresh(seed, ["fixer"], { publicRounds: true, book }); scriptedVisit(s, "a"); return JSON.stringify(s); };
      const pair = (book: boolean) => {
        const [s, you] = nightOf(N.deptById("enquiries"), seed), q = E.newPerson("Mara Pell", "porter");
        s.book = book; q.boxes = you.boxes; E.join(s, q);
        scriptedVisit(s, "you", { partner: q.name });
        return JSON.stringify(s);
      };
      if (one(false) === one(true) && pair(false) === pair(true)) same++;
    }
    ok(same === 20, `7: a scripted night with the book unread plays exactly as one with it read, alone or as a pair (${same} of 20)`);
    const [s, you, q] = setIn("enquiries", 2, 0, "porter");
    s.book = false;
    ok(advise(s, you)?.readBook === true, "7: on a landing with the book unread, the advice is to look at it");
    you.room = 1;
    ok(advise(s, you)?.readBook === false, "7: off a landing the advice says nothing of the book");
    you.room = 0; q!.room = 3; you.room = 3;
    const r = mateUpkeep(s, you, q!, "with", false);
    ok(s.book && r.lines.some((l) => /looked at the watchman's book/.test(l)), "7: the partner on a landing looks at the book, and says so");
    ok(advise(s, you)?.readBook === false, "7: once looked at, the advice says nothing of it");
    const [f2, p2] = nightOf(N.deptById("drawing"), 5);
    ok(advise(f2, p2)?.readBook === false, "7: the relief watchman keeps no book, and the advice does not send anyone to read one");
  }

  // 9. The relief watchman in the room: no book, so his torch is not known; the advice is a turn in cover, never nothing.
  {
    let tried = 0, hid = 0;
    for (let seed = 1; seed <= 20; seed++) for (const j of [4, 5]) {
      const [s, you] = nightOf(N.deptById("drawing"), seed);
      for (const r of s.rooms) r.door = null;
      you.room = j; you.entered = [0, 1, 2, 3, 4, 5]; s.watch = j;
      const a = advise(s, you), nx = adviseNext(s, you);
      tried++;
      if (a && !a.worth && a.plan.me.some(([v]) => v === "hide") && nx?.act === "turn" && /relief watchman/.test(nx.why)) hid++;
    }
    ok(hid === tried, `9: with the relief watchman in the room the advice is a turn in cover, and says why (${hid} of ${tried})`);
    // 3. Rounds posted are rounds known: no spot is unseen on the ground floor until a noise puts a room's rounds out of date.
    let unseen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const [g] = nightOf(N.deptById(seed % 2 ? "enquiries" : "post"), seed);
      for (const j of [1, 2, 4, 5, 6, 7]) for (let c = 0; c < 3; c++) unseen += blindSpots(g, j, c).length;
    }
    ok(unseen === 0, `3: with the rounds posted no spot counts as unseen (${unseen})`);
  }
}

// ---- 10. A person who presses only what the advice says: adviseNext between turns, and advise's beats when it says "turn"
{
  const NIGHTS = Math.max(60, Math.min(100, Math.round(visits / 2)));
  interface Run { back: number; credited: number; shown: number; strongroom: number; pay: number; charge: number; prize: number }
  const zero = (): Run => ({ back: 0, credited: 0, shown: 0, strongroom: 0, pay: 0, charge: 0, prize: 0 });
  const tally = (r: Run, s: E.Visit, you: E.Person) => {
    r.back += Number(you.entered.includes(6)); r.credited += N.takeHome(you).credits; r.shown += Number(you.out === "shown out");
    r.strongroom += Number(E.strongroomOf(s).open); r.pay += E.pay(you); r.charge += you.charge; r.prize += Number(E.broughtOut(you).some((a) => a.hands === 2));
  };
  const FREE = ["book", "clock", "stow", "tube", "drop", "give", "shelf", "order"];
  /** Plays a night by the advice alone, as the screen's presses do: the partner answers each turn and moves after each turn and walk. */
  const follow = (s: E.Visit, you: E.Person, q: E.Person | null, faults: Record<string, number>, seen: string[], tag = "") => {
    let order: Order = "with", moved = new Set<string>(), stows = 0, promised: number | null = null;
    for (let guard = 0; guard < 400 && you.out === null; guard++) {
      const st = adviseNext(s, you, q, order);
      if (!st) break;
      seen.push(st.act);
      if (promised !== null && you.room === promised && !FREE.includes(st.act)) {
        if (st.act !== "turn") { faults.promise++; console.error(`${tag}: advice walked into room ${promised} for what it holds, then said ${st.act}: ${st.why}`); }
        promised = null;
      }
      // On the way, the advice may find work in a room it passes through, or change its mind with the boxes: the promise lapses.
      if (promised !== null && you.room !== promised && !FREE.includes(st.act) && !st.why.startsWith(`Room ${promised} still holds`)) promised = null;
      const room = s.rooms[you.room]!;
      const upkeep = (w = false) => { if (q && q.out === null) { if (you.out !== null) sendHome(s, you, q); else order = mateUpkeep(s, you, q, order, w).order; } };
      const fell = (txt: string[]) => txt.filter((l) => /^You found .*(no room for it|both hands full)\. It is on the floor/.test(l)).length;
      let d: E.Done;
      if (st.act === "turn") {
        const a = advise(s, you, q, !!q && torchCalled(order, q, you), q ? order : undefined);
        if (!a) { faults.refused++; console.error(`advise gave nothing for a turn: room ${you.room}`); break; }
        const plans: Record<string, E.Plan> = { [you.name]: plan(a.plan) };
        if (q && q.out === null && q.room === you.room && q.boxes > 0) { const mp = partnerPlan(s, q, you, a.plan, order); if (mp && !E.checkPlans(s, { [q.name]: mp }).length) plans[q.name] = mp; }
        const boxes = you.boxes, out = E.resolve(s, plans);
        d = { ok: you.boxes < boxes || you.out !== null, text: out };
        faults.fell += fell(out);
        if (d.ok) upkeep();
      } else if (st.act === "walk" || st.act === "back" || st.act === "side") {
        const to = st.act === "back" ? "back" : st.to!;
        if (st.act === "back" && room.back !== st.to) { faults.refused++; console.error(`advice to walk back to ${st.to} from room ${you.room}, whose way back is ${room.back}`); }
        const who = q && follows(order, q, you, s, to) ? [you.name, q.name] : [you.name];
        d = E.go(s, who, to, !!st.key);
        if (d.ok) upkeep(who.length > 1);
        const pr = st.why.match(/^Room (\d) still holds/);
        if (pr) promised = Number(pr[1]);
      } else if (st.act === "leave") { d = E.leave(s, you); if (d.ok) upkeep(); }
      else if (st.act === "order") { order = st.order!; d = { ok: true, text: [] }; }
      else if (st.act === "book") d = E.board(s, you);
      else if (st.act === "clock") d = E.punchClock(s, you);
      else if (st.act === "tube") d = E.tube(s, you, [st.id!]);
      else if (st.act === "drop") d = E.drop(s, you, st.id!);
      else if (st.act === "give") d = q ? E.handOver(s, you, q, st.id!) : { ok: false, text: ["no partner"] };
      else if (st.act === "shelf") d = E.findNamed(room.shelf ?? [], st.id!) ? E.offShelf(s, you, st.id!) : E.drop(s, you, st.id!);
      else {                                              // stow: which things it moved, so that none is moved twice between turns
        const before = you.hands.map((a) => a.id);
        d = E.stow(s, you);
        for (const id of before) if (!you.hands.some((a) => a.id === id)) { if (moved.has(`#${id}`)) faults.twice++; moved.add(`#${id}`); }
        stows++;
      }
      if (!d.ok) { faults.refused++; console.error(`the model refused the advised ${st.act} ${st.to ?? st.id ?? ""} in room ${you.room}: ${d.text.join(" ")}`); break; }
      if (st.act === "drop" || st.act === "give" || st.act === "shelf") { if (moved.has(st.id!)) faults.twice++; moved.add(st.id!); }
      if (!FREE.includes(st.act)) { if (stows > 1) faults.twice++; moved = new Set(); stows = 0; }
    }
    if (q && q.out === null) sendHome(s, you, q);
  };
  const cases: { label: string; dept: string; pair: boolean }[] = [
    { label: "alone, Enquiries", dept: "enquiries", pair: false },
    { label: "alone, the Drawing Office", dept: "drawing", pair: false },
    { label: "a pair, Enquiries", dept: "enquiries", pair: true },
  ];
  console.log(`\nA person who presses only what the advice says, against the scripted visitor, ${NIGHTS} nights a case (fixer; the partner a porter on KEEP WITH ME):`);
  console.log("  case                        who        back office  credited  strongroom  prize out  valued a charge  shown out  same night");
  for (const c of cases) {
    const f = zero(), sv = zero(), faults: Record<string, number> = { fell: 0, refused: 0, twice: 0, promise: 0 };
    let same = 0, scriptedFell = 0;
    const acts = new Set<string>();
    for (let seed = 1; seed <= NIGHTS; seed++) {
      const mk = (): [E.Visit, E.Person, E.Person | null] => {
        const [s, you] = nightOf(N.deptById(c.dept), seed);
        let q: E.Person | null = null;
        if (c.pair) { q = E.newPerson("Mara Pell", "porter"); q.boxes = you.boxes; E.join(s, q); }
        return [s, you, q];
      };
      const [a, ya, qa] = mk(), seen: string[] = [];
      follow(a, ya, qa, faults, seen, `${c.label} ${seed}`);
      seen.forEach((x) => acts.add(x));
      ok(ya.out !== null, `10: ${c.label} ${seed}: the follower left`);
      tally(f, a, ya);
      const [b, yb] = mk(), log: string[] = [];
      try { scriptedVisit(b, "you", { log, ...(c.pair ? { partner: "Mara Pell" } : {}) }); } catch (e) { failures++; console.error(`scripted ${c.label} ${seed}:`, e); continue; }
      scriptedFell += log.filter((l) => /^You found .*(no room for it|both hands full)\. It is on the floor/.test(l)).length;
      tally(sv, b, yb);
      if (JSON.stringify(a) === JSON.stringify(b)) same++;
    }
    const row = (who: string, r: Run, extra: string) => console.log(`  ${c.label.padEnd(27)} ${who.padEnd(10)} ${`${Math.round((100 * r.back) / NIGHTS)}%`.padStart(11)}  ${(r.credited / NIGHTS).toFixed(1).padStart(5)} cr  ${`${Math.round((100 * r.strongroom) / NIGHTS)}%`.padStart(10)}  ${`${Math.round((100 * r.prize) / NIGHTS)}%`.padStart(9)}  ${(r.pay / Math.max(1, r.charge)).toFixed(1).padStart(15)}  ${`${Math.round((100 * r.shown) / NIGHTS)}%`.padStart(9)}  ${extra}`);
    row("follower", f, `${same} of ${NIGHTS}`);
    row("scripted", sv, "");
    console.log(`    faults: ${faults.fell} found things fell for want of room (scripted ${scriptedFell}), ${faults.refused} steps refused, ${faults.twice} things moved twice between turns, ${faults.promise} walks for "still holds" without a turn; acts used: ${[...acts].sort().join(" ")}`);
    ok(faults.fell === 0 && scriptedFell === 0, `10: ${c.label}: nothing found falls to the floor for want of room (${faults.fell} following, ${scriptedFell} scripted)`);
    ok(faults.refused === 0, `10: ${c.label}: the model refuses no advised step (${faults.refused})`);
    ok(faults.twice === 0, `10: ${c.label}: the hands are cleared in one pass, nothing moved twice between two turns (${faults.twice})`);
    ok(faults.promise === 0, `10: ${c.label}: a walk back for what a room holds is followed there by a turn (${faults.promise})`);
    ok(Math.abs(f.back - sv.back) <= NIGHTS * 0.05, `10: ${c.label}: the follower reaches the back office as often as the scripted visitor (${f.back} against ${sv.back})`);
    ok(Math.abs(f.credited - sv.credited) <= 0.1 * sv.credited, `10: ${c.label}: the follower is credited within a tenth of the scripted visitor (${(f.credited / NIGHTS).toFixed(1)} against ${(sv.credited / NIGHTS).toFixed(1)} cr)`);
    ok(f.shown <= sv.shown, `10: ${c.label}: the follower is shown out no more often (${f.shown} against ${sv.shown})`);
  }
}

// ---- 11. The trace (the screen's play-through): a turn or a walk played with a trace ends exactly as one played without,
// word for word and to the last field of the visit, and the trace says what the rules did.
{
  let steps = 0, turns = 0, evs = 0, bad = 0;
  const kinds = new Set<string>(E.TRACE_KINDS), seenKinds = new Set<string>();
  const play = (i: number, traced: boolean): string[] => {
    const rng = E.mkRng(i * 131 + 3), tenders = Object.keys(E.TENDERS), log: string[] = [];
    const s = fresh(i + 5000, [rng.choice(tenders), rng.choice(tenders)], { publicRounds: i % 2 === 0, shelf: i % 3 === 0, book: i % 4 === 0 });
    for (let step = 0; step < 60; step++) {
      const live = s.people.filter((p) => p.out === null);
      if (!live.length) break;
      const lead = rng.choice(live), idx = lead.room, room = s.rooms[idx]!, grp = live.filter((p) => p.room === idx);
      const names: (string | null)[] = [...room.things.map((t) => t.name), "door", ...room.cover.map((c) => c.name), ...room.spots, ...room.floor.map((a) => `#${a.id}`), null];
      if (rng.random() < 0.6 || E.wmIn(s, idx)) {
        const plans: Record<string, E.Plan> = {};
        for (const p of grp) {
          const forms = E.carried(p).filter((a) => a.memo).map((a) => `#${a.id}`);
          plans[p.name] = { me: [0, 1, 2].map(() => [rng.choice(E.VERBS), rng.choice([...names, ...forms])] as E.Act),
            bot: rng.random() < 0.5 ? null : [rng.randrange(3), rng.choice(E.BOT_VERBS), rng.choice([...names, p.name, "3"])] };
        }
        const tr = traced ? E.newTrace() : undefined, out = E.resolve(s, plans, tr);
        log.push(...out, JSON.stringify(s));
        if (tr) {
          steps++;
          if (tr.beats.length) turns++;
          ok(tr.beats.length === 0 || tr.beats.length === 3, `11: a traced turn has three beats or none (${tr.beats.length})`);
          for (const e of [...tr.pre, ...tr.beats.flatMap((b) => b.ev), ...tr.post]) { evs++; seenKinds.add(e.k); if (!kinds.has(e.k)) bad++; }
          const last = tr.beats[2];
          if (last) for (const pp of last.people) { const q = E.P(s, pp.name); ok(pp.spot === q.spot || q.out !== null, `11: the trace's last beat puts ${pp.name} where the turn left them`); }
          if (tr.beats.length) ok(tr.watchTo === s.watch, "11: the trace's watchman ends where the visit's does");
        }
      }
      const here = grp.filter((p) => p.out === null);
      if (!here.length) continue;
      const mv = rng.choice(["on", "back", "stay"]);
      const tr = traced ? E.newTrace() : undefined;
      if (mv === "on" && room.exits.length) log.push(...E.go(s, here.map((p) => p.name), rng.choice(room.exits), false, tr).text, JSON.stringify(s));
      else if (mv === "back") log.push(...E.go(s, here.map((p) => p.name), "back", false, tr).text, JSON.stringify(s));
      if (tr) for (const e of tr.pre) { evs++; seenKinds.add(e.k); if (!kinds.has(e.k)) bad++; }
    }
    return log;
  };
  let differ = 0;
  for (let i = 0; i < Math.min(visits, 200); i++) {
    const a = play(i, false), b = play(i, true);
    if (a.length !== b.length || a.some((x, k) => x !== b[k])) differ++;
  }
  ok(differ === 0, `11: a traced visit plays exactly as an untraced one (${differ} differ)`);
  ok(bad === 0, `11: every traced event is of a listed kind (${bad} not)`);
  console.log(`\nThe trace: ${steps} traced turns (${turns} played), ${evs} events of ${seenKinds.size} kinds; ${differ} visits differ from untraced play.`);
}

console.log(failures ? `\nFAILED: ${failures} checks` : "\nok");
process.exit(failures ? 1 : 0);
