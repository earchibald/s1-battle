/**
 * Headless check of the Offices at night (works/places/offices): the port of the sixth paper model, played by scripted callers.
 *
 *   npx tsx scripts/works-offices-check.ts [visits]
 *
 * 1. Set cases carried over from the paper model's smoke test: the doorway, the listening tick, overtime won and lost.
 * 2. Random play, with the paper model's invariants checked after every step.
 * 3. Determinism: the same seed plays the same visit.
 * 4. Scripted visits alone, with the rules as the testers had them (rounds learned by lamp or by reading) and as the
 *    prototype posts them (rounds on the briefing sheet), set beside the paper model's own table
 *    (python3 scripts/works-models/offices6_sim.py 200, competent, alone).
 * 5. The place in the town: clock in, a scripted visit, the docket, credits, the whistle, the other callers.
 */
import { World, looksIn, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import * as E from "../works/places/offices/model";
import * as N from "../works/places/offices/night";
import { offices } from "../works/places/offices/index";
import { advise, coversOf, partnerPlan, scriptedVisit } from "../works/places/offices/policy";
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
// The paper model's table for one caller alone (offices6_sim.py 200): pay a charge, pay, charge, prize, back office, walking, turns, unused, overtime, shown out.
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
console.log(`\nScripted callers alone, ${visits} visits each (hauling pays ${E.HAUL} a charge; VALUE ${E.VALUE}, WAGE ${E.WAGE}, card ${E.CARD} + ${E.CLOCK_ADDS}):`);
const rows: Record<string, Row> = {};
for (const tender of Object.keys(PAPER)) {
  const asTested = run(tender, {}, visits), posted = run(tender, { publicRounds: true, book: true }, visits);
  rows[tender] = posted;
  console.log(` ${tender}`);
  console.log(line("paper model (Python)", PAPER[tender]!));
  console.log(line("this port, rules as tested", cells(asTested)));
  console.log(line("this port, rounds posted", cells(posted)) + `  (turns under the watchman ${posted.wm.toFixed(1)}, only hiding ${posted.idle.toFixed(1)}; stuck at a door ${pct(posted.stuck)})`);
  ok(asTested.shown <= 0.05, `${tender}: a scripted caller should hardly ever be shown out (${asTested.shown})`);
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
      ctx.spendCharge(Math.min(st.player.charge, p.charge - E.CH_IN), "the scripted caller's rooms and turns");
      if (E.strongroomOf(s).open) strongrooms++;
      // The scripted caller plays the model directly, so the place is told when it is over, as the screen would tell it.
      ok(p.out !== null, "the scripted caller left");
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
  const callers = st.notices.filter((x) => x.place === "offices" && x.cause !== st.player.name && x.cause !== "The Company");
  ok(callers.length > (people >= 12 ? 5 : 0), `the other callers post notices (${callers.length})`);
  ok(callers.every((x) => !!x.cause), "every caller's notice names its cause");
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
  if (before) { const c = st.player.credits, a = st.player.articles[0]!; ok(!N.sell(ctx, a.id) && st.player.credits === c && st.player.articles.length === before, "the hatch does not buy an article (visit.md: nothing moves from the kept column into credits)"); }
  const perVisit = credited / visitsDone;
  console.log(`\nIn the town: ${visitsDone} scripted visits by the player with the fixer over 3 weeks: ${Math.round(paid / visitsDone)} cr a visit at the hatch's tenth of everything brought out, of which ${perVisit.toFixed(1)} cr credited, ${(spent / visitsDone).toFixed(1)} charge a visit, ${strongrooms} strongrooms opened;`
    + ` punch tape ${st.player.punchTape} (${(st.player.punchTape / visitsDone).toFixed(1)} a visit), articles kept ${before}, register entries ${st.register.length}, callers' notices ${callers.length}, state ${Math.round(JSON.stringify(st.places.offices).length / 1024)} KB.`);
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

/** A department by night with no town about it: its floor's rule and its one thing, and one caller at the lift. */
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

// The callers: over an unattended era they close some pending files, bring out some of the Minutes and stamp some memos,
// all by name. A name is a person: every caller is a resident of an occupied house, and calls only at a whistle it looks in.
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
      ok(String(q.who).length > 0 && q.who !== "you" && !!q.kind && !!q.target, "a caller's memo names its caller, kind and target");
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
    // Every credit a caller was paid went into that caller's own purse, and nowhere else (only the Offices are in play here).
    const purses = st.residents.filter((r) => !r.isPlayer).reduce((n, r) => n + ctx.purse(r.id), 0);
    ok(purses === STARTING_PURSE * (st.residents.length - 1) + credited && st.player.credits === STARTING_PURSE, `callers' pay goes into their own purses: ${purses - STARTING_PURSE * (st.residents.length - 1)} cr in purses against ${credited} cr announced`);
    closed += S.filesClosed.length; folios += Object.keys(S.minutes).length;
    ok(Object.values(S.minutes).every((w) => names.has(w)), "every folio the callers brought out has a resident's name on it");
    ok(Object.values(S.fileBy).every((w) => names.has(w)), "everything the callers put on a file has a resident's name on it");
    ok(S.callers.every((c) => names.has(c.who)), "every caller on the list is a resident of the town");
    ok((st.counts ? Object.values(st.counts).flat() : []).every((w) => ids.has(w)), "every strongroom counted is counted to a resident of the town");
    ok(st.notices.filter((x) => x.place === "offices" && /^MEMO/.test(x.text)).every((x) => / by .+ and posted by /.test(x.text)), "a caller's memo on the board names the caller and the crew");
  }
  console.log(`\nCallers alone, ${TOWNS} unattended eras at ${people} people (ground floor every week, second floor from week 3, basement from week 6): ${(visits / TOWNS).toFixed(0)} visits, ${(callerPay / Math.max(1, visits)).toFixed(1)} cr credited a visit, ${(memos / TOWNS).toFixed(1)} memos stamped, ${(closed / TOWNS).toFixed(1)} of ${N.FILES.length} pending files closed, ${(folios / TOWNS).toFixed(1)} of ${N.MINUTES.length} folios of the Minutes brought out, an era.`);
  ok(strangers === 0, `no visit, memo or strongroom carries an id outside the town's residents (${strangers})`);
  ok(absent === 0, `an understudy calls only at a whistle it looks in (${absent} calls by one who was away)`);
  ok(frames === 0, `a Branch posts one memo a whistle, as the person's does (${frames} over)`);
  ok(boxless === 0, `every caller's visit takes their next box, as the person's does (${boxless} without)`);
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
    // Since a mains order for a main the town has not opened is refused (round 3), callers stamp about two an era.
    ok(memos / TOWNS >= 2 && memos / TOWNS <= 16, "callers stamp a memo now and then in an era, not most nights");
    ok(closed / TOWNS >= 0.5 && closed / TOWNS <= 3.5, "callers close a pending file or two an era and leave the rest");
    ok(folios / TOWNS >= 2 && folios / TOWNS <= 5.5, "callers bring out some of the Minutes and leave some for a resident");
  }
}

// What each floor pays a careful caller and a greedy one, alone with the fixer. Careful keeps a box for the walk out and two for the watchman; greedy keeps none.
{
  const NIGHTS = 150;
  let memos = 0, creditedAll = 0;
  console.log(`\nBy floor, scripted fixer alone, ${NIGHTS} nights a department: cr a charge, strongroom opened and shown out, careful then greedy.`);
  for (const dept of [...N.ROTA, N.BASEMENT]) {
    const row = (greedy: boolean) => {
      let pay = 0, charge = 0, shown = 0, sr = 0, n = 0, cr = 0, tape = 0, safes = 0;
      for (let seed = 1; seed <= NIGHTS; seed++) {
        const [s, you] = nightOf(dept, seed);
        scriptedVisit(s, "you", { greedy });
        ok(you.out !== null, `${dept.name}: the scripted caller left (seed ${seed})`);
        n++; pay += E.pay(you); charge += you.charge; shown += Number(you.out === "shown out"); sr += Number(E.strongroomOf(s).open);
        const home = N.takeHome(you); cr += home.credits; tape += home.tape + (E.strongroomOf(s).open ? 2 : 0);
        safes += Number(E.boxesOf(s.rooms[6]!).some((b) => b.name === N.SAFE && b.open));
        if (!greedy) memos += E.broughtOut(you).filter((a) => a.memo && a.stamped).length;
      }
      return { per: pay / charge, pay: pay / n, shown: shown / n, sr: sr / n, cr: cr / n, tape: tape / n, safes };
    };
    const c = row(false), g = row(true), pc = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
    console.log(`  ${dept.name.padEnd(24)} ${dept.floor.padEnd(13)} ${N.FLOOR[dept.floor]!.ask.label.padEnd(23)} careful ${c.per.toFixed(1).padStart(4)} valued a charge (${Math.round(c.pay)} cr), credited ${c.cr.toFixed(0).padStart(2)} cr and ${c.tape.toFixed(1)} tape, strongroom ${pc(c.sr)}, shown out ${pc(c.shown)}   greedy ${g.per.toFixed(1).padStart(4)} (${Math.round(g.pay)} cr), strongroom ${pc(g.sr)}, shown out ${pc(g.shown)}`);
    ok(c.safes === 0 && g.safes === 0, `${dept.name}: the head's safe never opens to a caller alone`);
    // About a posting or less: a department whose strongroom a lone caller seldom opens sells more paper instead of keeping a prize.
    ok(c.cr <= SHIFT_WAGE * 1.25, `${dept.name}: a careful visit is credited about a posting or less (${c.cr.toFixed(1)} cr against ${SHIFT_WAGE})`);
    creditedAll += c.cr;
    // Every department, every floor: the band of 28 to 35 cr a charge (punch tape on top). A deeper floor asks more of the plan, not more pay.
    ok(c.per >= 28 && c.per <= 35, `${dept.name}: a careful caller is paid inside the band of 28 to 35 cr a charge (${c.per.toFixed(1)})`);
    ok(c.shown <= 0.12, `${dept.name}: a careful caller is seldom shown out (${Math.round(c.shown * 100)}%)`);
    if (dept.id === "registry") ok(c.sr === 0, "Registry's press takes no saw, and a lone fixer with one stamp to hand does not open it");
  }
  console.log(`  memos stamped at a head's desk and brought out by the careful caller: ${memos} in ${NIGHTS * 9} visits; credited ${(creditedAll / 9).toFixed(1)} cr a visit across the nine departments`);
  ok(creditedAll / 9 <= SHIFT_WAGE, `across the departments a careful visit is credited less than a posting pays (${(creditedAll / 9).toFixed(1)} cr)`);
  ok(memos > 0, "the scripted caller stamps a form into a memo at the head's desk when it has a stamp to spare");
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

// The dictaphone: in Personnel a careful caller with the saw keeps its tread for the strongroom's cuts and saws nothing aloud.
{
  let quiet = 0, aloud = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const [s] = nightOf(N.deptById("personnel"), seed);
    const log: string[] = [];
    scriptedVisit(s, "you", { log });
    log.forEach((l, i) => { if (/sawed (at|through) the strongroom/.test(l)) { if (/^\(Quietly/.test(log[i - 1] ?? "")) quiet++; else aloud++; } });
  }
  console.log(`  Personnel, 60 nights: strongroom cuts made quietly ${quiet}, aloud ${aloud}.`);
  ok(quiet > 0 && aloud === 0, "under the dictaphone a careful caller cuts the strongroom only with tread to spare");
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
    ok(/two callers' signatures/.test(E.missing(s, 6, safeOf(s)).join(" ")), "alone: the safe says it wants a second caller");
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
    // takes, and never wants the cover the person is in on that beat. Checked on the careful caller's turns in many rooms.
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

console.log(failures ? `\nFAILED: ${failures} checks` : "\nok");
process.exit(failures ? 1 : 0);
