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
import { World, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import * as E from "../works/places/offices/model";
import * as N from "../works/places/offices/night";
import { offices } from "../works/places/offices/index";
import { scriptedVisit } from "../works/places/offices/policy";

let failures = 0;
function ok(cond: unknown, what: string): void { if (!cond) { failures++; console.error("FAILED: " + what); } }
const visits = Number(process.argv[2]) || 200;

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
  const world = new World(newWorld(1961));
  world.use([offices]);
  const ctx = world.ctx, st = world.state, S = N.sl(ctx);
  const seen: string[] = [];
  ctx.on(EV.visit, (p) => seen.push(`visit:${p.who}`));
  ctx.on(EV.strongroom, (p) => seen.push(`strongroom:${p.who}`));
  ctx.on(EV.memo, (p) => seen.push(`memo:${p.kind}`));
  ok(N.openTonight(ctx).length === 1 && N.openTonight(ctx)[0]!.id === "enquiries", "week 1 opens Enquiries");
  ok(N.docket(ctx).length >= 2 && N.docket(ctx).every((l) => !!l.pay), "every docket line says what it pays");
  let visitsDone = 0, strongrooms = 0, paid = 0, spent = 0;
  for (let shift = 0; shift < 63; shift++) {
    if (shift % 2 === 0) {
      const credits = st.player.credits, charge = st.player.charge;
      const d = N.clockIn(ctx, N.openTonight(ctx)[0]!.id);
      ok(d.ok, "clocking in: " + d.text.join(" "));
      const s = S.night!.visit, p = N.me(ctx)!;
      ok(st.player.charge === charge - E.CH_IN, "clocking in takes 6 charge");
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
      visitsDone++; paid += db.pay; spent += db.charge;
    }
    world.soundWhistle();
    ok(JSON.stringify(JSON.parse(JSON.stringify(st))) === JSON.stringify(st), "state does not survive JSON at shift " + shift);
  }
  const callers = st.notices.filter((x) => x.place === "offices" && x.cause !== st.player.name && x.cause !== "The Company");
  ok(callers.length > 5, "the other callers post notices");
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
  ok(N.cardOf(N.BASEMENT) < E.CARD && N.BASEMENT.gen.mult > 1, "a deeper floor is a shorter card and dearer articles");
  // Memos: every kind has a department that files its form, posts once, and is announced once.
  const kinds: E.MemoKind[] = ["retiming", "stocktake", "survey", "worksOrder", "mainsOrder"];
  for (const k of kinds) {
    ok([...N.ROTA, N.BASEMENT].some((d) => d.gen.forms.includes(k)), `form for ${k} is filed in some department`);
    ok(N.MEMO[k].does.length > 10 && N.MEMO_WHERE[k].length > 10, `${k} says what it does and where`);
    world.soundWhistle();
    S.outTray.push({ kind: k, from: "the check", shift: st.clock.shift });
    const n0 = seen.filter((x) => x === `memo:${k}`).length;
    ok(N.postMemo(ctx, 0, N.memoTargets(ctx, k)[0]!).ok && seen.filter((x) => x === `memo:${k}`).length === n0 + 1 && S.outTray.length === 0, `${k}: a stamped form posts as a memo, once`);
    ok(!N.postMemo(ctx, 0, N.memoTargets(ctx, k)[0]!).ok, `${k}: the same form does not post twice`);
  }
  // Pending files: closed over two visits, a record from one department and a seal from another.
  ok(N.FILES.length >= 2 && N.fileStatus(ctx).every((f) => f.needs.length >= 2), "pending files each want two things or more");
  ok(N.FILES.every((f) => f.needs.every((n) => N.deptById(n.dept).id === n.dept)), "every pending file names real departments");
  ok(st.flags["offices.plaque.spoons"] === true && st.player.articles.filter((a) => a.id.includes("-pf-")).length === 1, "closing the canteen spoons puts up one plaque and releases one article");
  ok(S.filesClosed.includes("spoons"), "three weeks on the ground floor close PF 61/114");
  ok(st.register.some((r) => JSON.stringify(r).includes("PF 61/114")), "a closed file is entered in the Register");
  ok(!S.filesClosed.includes("board"), "a file wanting the second floor and the basement is not closed from the ground floor");
  console.log("pending files after 3 weeks of ground-floor visits: " + N.fileStatus(ctx).map((f) => `${f.file.ref} ${f.closed ? "closed" : f.needs.filter((n) => n.have).length + "/" + f.needs.length}`).join(", "));
  ok(S.debrief !== null && Array.isArray(S.debrief.advice) && S.debrief.advice.length <= 3, "the docket carries up to three lines of advice");
  const before = st.player.articles.length;
  if (before) { const c = st.player.credits, a = st.player.articles[0]!; N.sell(ctx, a.id); ok(st.player.credits === c + a.worth && st.player.articles.length === before - 1, "an article sells at the hatch for its valuation"); }
  console.log(`\nIn the town: ${visitsDone} scripted visits by the player with the fixer over 3 weeks: ${(paid / spent).toFixed(1)} cr a charge, ${Math.round(paid / visitsDone)} cr and ${(spent / visitsDone).toFixed(1)} charge a visit, ${strongrooms} strongrooms opened;`
    + ` punch tape ${st.player.punchTape}, articles carried home ${before}, register entries ${st.register.length}, callers' notices ${callers.length}, state ${Math.round(JSON.stringify(st.places.offices).length / 1024)} KB.`);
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
  ok(pl.credits - credits0 === S.debrief!.credits && S.debrief!.pay === E.pay(p), `seed ${seed}: credits and pay agree with the rules`);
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

console.log(failures ? `\nFAILED: ${failures} checks` : "\nok");
process.exit(failures ? 1 : 0);
