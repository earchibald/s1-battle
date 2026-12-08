/**
 * Headless check of a night at the Offices as the town sees it (works/places/offices/night.ts), with every system loaded, so
 * that what another system pays on the Offices' events is counted with what the Offices pay.
 *
 *   npx tsx scripts/works-offices-night-check.ts [--people 24]
 *
 * 1. A strongroom opened pays 2 punch tape once, for each department in an era, and the docket's figure is what was paid;
 *    the Register has one line for it. Then the same over three weeks of scripted visits.
 * 2. The demos are furnished as a real night is: the head's safe, the department's one thing, the Minutes' folio.
 * 3. Shown out, the docket's first line of advice names the cause: the torch, a full card, a knock, the whistle.
 * 4. The Register's record of the most brought out says what it counts.
 * 5. The partner's order, changed by rule, is said in the night book.
 * 6. Every refused order and ask says why.
 */
import { World, newWorld } from "../works/core/world";
import { SYSTEMS } from "../works/systems";
import * as E from "../works/places/offices/model";
import * as N from "../works/places/offices/night";
import { scriptedVisit } from "../works/places/offices/policy";

const args = process.argv.slice(2);
const people = args.includes("--people") ? Number(args[args.indexOf("--people") + 1]) || 24 : 24;
let failures = 0, checks = 0;
function ok(cond: unknown, what: string): void {
  checks++;
  if (!cond) { failures++; console.error(`  FAIL  ${what}`); }
}
/** A town with every system in it. */
const full = (seed: number): World => new World(newWorld(seed, "you", people)).use(SYSTEMS);
/** Sound whistles until the person's next box is free for a visit and the charge will clock in, within the week. */
function toFreeBox(w: World): boolean {
  for (let i = 0; i < 6; i++) {
    if (N.nextBoxFree(w.ctx, "you").ok && w.state.player.charge >= E.CH_IN && !N.sl(w.ctx).inside) return true;
    w.soundWhistle();
  }
  return false;
}
const strongroomLines = (w: World, dept: N.Dept) => w.state.register.filter((e) => e.what === `Opened the strongroom in ${dept.name}` && e.who.includes(w.state.player.name));

// ---- 1. the strongroom's punch tape, once a department an era
{
  const w = full(1961), ctx = w.ctx, st = w.state, S = N.sl(ctx), dept = N.openTonight(ctx)[0]!;
  const open = (label: string) => {
    ok(toFreeBox(w), `${label}: a free box to clock in on`);
    const tape0 = st.player.punchTape, d = N.clockIn(ctx, dept.id);
    ok(d.ok, `${label}: clocking in (${d.text[0]})`);
    if (!d.ok) return null;
    const s = S.night!.visit, p = N.me(ctx)!;
    E.strongroomOf(s).open = true;
    p.out = "walked out";
    N.sync(ctx);
    return { paid: st.player.punchTape - tape0, db: S.debrief! };
  };
  const one = open("first opening");
  ok(one && one.paid === 2, `the first strongroom in ${dept.name} this era pays 2 punch tape (paid ${one?.paid})`);
  ok(one && one.db.tape === one.paid && one.db.strongroom, `the docket's punch tape is what was paid (docket ${one?.db.tape}, paid ${one?.paid})`);
  ok(strongroomLines(w, dept).length === 1, "the first opening puts one line in the Register");
  w.soundWhistle();
  const two = open("second opening");
  ok(two && two.paid === 0, `a second opening of the same department in the same era pays no punch tape (paid ${two?.paid})`);
  ok(two && two.db.tape === 0 && !two.db.strongroom, "and the docket says none was paid");
  ok(strongroomLines(w, dept).length === 1, `a second opening puts no second line in the Register (${strongroomLines(w, dept).length})`);
}
{
  // Three weeks of scripted visits: whatever comes out, the tape paid is the docket's figure, and the strongroom's 2 are paid once a department.
  const w = full(77), ctx = w.ctx, st = w.state, S = N.sl(ctx);
  const srTape: Record<string, number> = {};
  let visits = 0, mismatched = 0, best = 0;
  for (let shift = 0; shift < 63; shift++) {
    if (shift % 2 === 0 && N.nextBoxFree(ctx, "you").ok && st.player.charge >= 20 && !S.inside) {
      const dept = N.openTonight(ctx)[0]!, tape0 = st.player.punchTape;
      if (N.clockIn(ctx, dept.id).ok) {
        const s = S.night!.visit, p = N.me(ctx)!;
        scriptedVisit(s, "you");
        ctx.spendCharge(Math.min(st.player.charge, p.charge - E.CH_IN), "the scripted caller's rooms and turns");
        N.sync(ctx);
        const db = S.debrief!, reels = E.broughtOut(p).filter((a) => a.name === "punch tape").length;
        visits++;
        if (st.player.punchTape - tape0 !== db.tape || db.tape !== reels + (db.strongroom ? 2 : 0)) {
          mismatched++;
          console.error(`  shift ${shift}: paid ${st.player.punchTape - tape0}, docket ${db.tape}, reels ${reels}, strongroom ${db.strongroom}`);
        }
        if (db.strongroom) srTape[dept.id] = (srTape[dept.id] ?? 0) + 2;
        if (db.register.some((l) => /^Most brought out/.test(l))) {
          best = db.pay;
          ok(db.register.some((l) => l.startsWith(`Most brought out in one visit: valued at ${db.pay} cr, of which the hatch paid ${db.credits} cr`)), `the docket's record line says what it counts (${db.register.join("; ")})`);
        }
      }
    }
    w.soundWhistle();
  }
  ok(visits >= 10 && mismatched === 0, `over ${visits} scripted visits the punch tape paid is the docket's figure every time (${mismatched} not)`);
  ok(Object.values(srTape).every((n) => n === 2) && Object.keys(srTape).length >= 1, `a strongroom's 2 punch tape are paid once a department (${JSON.stringify(srTape)})`);
  for (const id of Object.keys(srTape)) ok(strongroomLines(w, N.deptById(id)).length === 1, `one Register line for the strongroom in ${N.deptById(id).name}`);
  // 4. The record: what was brought out as the rooms value it, worded so.
  const rec = [...st.register].reverse().find((e) => e.what === "Most brought out of the Offices in one visit");
  ok(rec && rec.record && rec.who === `${st.player.name}, valued at ${best} cr`, `the Register's record says "valued at" (${rec?.who})`);
  console.log(`  ${visits} scripted visits, strongroom tape ${JSON.stringify(srTape)}, best valued at ${best} cr, punch tape ${st.player.punchTape}.`);
}

// ---- 2. the demos are furnished
{
  const w = full(5), ctx = w.ctx, S = N.sl(ctx);
  N.demo(ctx);
  const s = S.night?.visit, dept = N.deptById(S.night?.dept ?? "");
  ok(!!s, "#offices/demo sets a visit up");
  if (s) {
    const p = s.people[0]!, everything = [...s.rooms.flatMap((r) => E.boxesOf(r).flatMap((b) => b.layers.flat())), ...E.carried(p), ...p.sent];
    ok(E.boxesOf(s.rooms[6]!).some((b) => b.name === N.SAFE && b.pair), "the demo's back office has the head's safe");
    ok(!N.MINUTES.includes(dept.id) || everything.some((a) => a.name.startsWith("Minutes of the Board, folio")), `the demo has ${dept.name}'s folio of the Minutes`);
    ok(dept.id !== "enquiries" || (s.rooms[0]!.shelf ?? []).some((a) => a.name === "stamp"), "the demo's Lost Property keeps its stamp on the shelf by the lift");
    ok(s.rooms.every((r) => r.listed >= 0) && s.rooms[6]!.listed > 0, "the demo's directory lists what the rooms hold");
  }
  const w2 = full(6), c2 = w2.ctx;
  N.demoPair(c2);
  const s2 = N.sl(c2).night?.visit;
  ok(s2 && E.boxesOf(s2.rooms[6]!).some((b) => b.name === N.SAFE) && s2.people.length === 2, "#offices/pair-demo has the head's safe and the neighbour beside you");
}

// ---- 3. shown out: the first line of advice names the cause
{
  // The torch, on the first beat, at the spot the person stands on.
  const w = full(11), ctx = w.ctx, S = N.sl(ctx);
  ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, "torch: clocking in");
  const s = S.night!.visit, p = N.me(ctx)!;
  for (const r of s.rooms) r.door = null;
  s.watch = 6; s.dir = 1; s.divert = null;
  N.walk(ctx, 1);
  s.watch = 1; s.divert = null; s.wmRound = [p.spot, p.spot, p.spot];
  const spot = E.atThe(s.rooms[1]!, p.spot);
  s.book = true; // the book was read on the landing
  const d = N.playTurn(ctx, { me: [["stay", null], ["stay", null], ["stay", null]], bot: null });
  const a = S.debrief?.advice[0] ?? "";
  ok(d.ok && S.debrief?.shownOut, "torch: shown out");
  console.log(`  By the torch: ${a}`);
  ok(a.startsWith(`The watchman's torch found you at ${spot} on beat 1 in room 1`) && /book showed the torch/.test(a) && (s.rooms[1]!.cover.length ? a.includes(`A beat in the ${s.rooms[1]!.cover[0]!.name}`) : /no cover/.test(a)), `torch: the first line names the beat, the spot, the book and cover (${a})`);
}
{
  // A full card, two rooms in, with the watchman coming the other way.
  const w = full(12), ctx = w.ctx, S = N.sl(ctx);
  ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, "overtime: clocking in");
  const s = S.night!.visit, p = N.me(ctx)!;
  for (const r of s.rooms) r.door = null;
  s.watch = 6; s.dir = -1; s.divert = null;
  p.boxes = 1;
  N.walk(ctx, 1);
  ok(p.over, "overtime: the card ran out in room 1");
  for (let i = 0; i < 8 && N.me(ctx); i++) N.walk(ctx, E.path(p.room, 6)[1] ?? 6);
  const a = S.debrief?.advice[0] ?? "";
  ok(S.debrief?.shownOut, "overtime: shown out");
  console.log(`  On overtime: ${a}`);
  ok(/^Your card ran out in room 1, 1 walk from a lift, and the watchman came for you and found you in room \d/.test(a) && /walks to a lift/.test(a), `overtime: the first line says where the card ran out and how far from a lift (${a})`);
}
{
  // A knock: a machine knocks the person flat on beat 1, and the torch swings to the noise on beat 2.
  const w = full(13), ctx = w.ctx, S = N.sl(ctx);
  ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, "knock: clocking in");
  const s = S.night!.visit, p = N.me(ctx)!;
  const j = s.rooms.findIndex((r) => E.liveMachines(r).some((m) => m.kind === "knock"));
  ok(j >= 0, "knock: a room with a floor polisher or franking machine");
  if (j >= 0) {
    const room = s.rooms[j]!, m = E.liveMachines(room).find((x) => x.kind === "knock")!, k = Math.min(1, room.spots.length - 1), x = k === 0 ? 1 : 0;
    room.rough = null; m.round = [k, k, k];
    for (const other of E.liveMachines(room)) if (other !== m) other.gone = true;
    Object.assign(p, { room: j, spot: x, entered: [...new Set([...p.entered, j])] });
    s.watch = j; s.rest = 0; s.divert = null; s.wmRound = [x, x, x];
    N.playTurn(ctx, { me: [["stay", room.spots[k]!], ["stay", room.spots[k]!], ["stay", room.spots[k]!]], bot: null });
    const a = S.debrief?.advice[0] ?? "";
    ok(S.debrief?.shownOut, "knock: shown out");
    console.log(`  By a knock: ${a}`);
    ok(new RegExp(`^A machine knocked you flat in room ${j}, .* it found you at ${E.atThe(room, k)} on beat 2`).test(a), `knock: the first line says a knock turned the torch (${a})`);
  }
}
{
  // The whistle, with the person a room in.
  const w = full(14), ctx = w.ctx, S = N.sl(ctx);
  ok(N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok, "whistle: clocking in");
  for (const r of S.night!.visit.rooms) r.door = null;
  S.night!.visit.watch = 6;
  N.walk(ctx, 1);
  w.soundWhistle();
  const a = S.debrief?.advice[0] ?? "";
  ok(S.debrief?.shownOut && /^The whistle sounded with you still in room 1, 1 walk from a lift/.test(a), `whistle: the first line says the whistle did it (${a})`);
  console.log(`  Shown out at the whistle, the docket's first line: ${a}`);
}

// ---- 5 and 6. the partner's order, and refusals
{
  let changed = 0, said = 0, tried = 0;
  for (let seed = 21; seed < 33; seed++) {
    const w = full(seed), ctx = w.ctx, S = N.sl(ctx);
    // Refusals before anyone is in.
    const r0 = N.setOrder(ctx, "wait");
    ok(!r0.ok && !!r0.text[0], `${seed}: an order with nobody in says why (${r0.text[0]})`);
    N.demoTwo(ctx);
    if (!N.clockIn(ctx, N.openTonight(ctx)[0]!.id).ok || !N.mateOf(ctx)) continue;
    tried++;
    const s = S.night!.visit, q = N.mateOf(ctx)!;
    for (const r of s.rooms) r.door = null;
    s.watch = 6; s.dir = 1; s.divert = null;
    // The ask is refused once inside, with the reason.
    const other = w.state.residents.find((r) => !r.isPlayer && r.id !== S.night!.partner!.id)!;
    const ask = N.askNow(ctx, other.id);
    ok(!ask.ok && ask.text[0] === N.askRefused(ctx, other.id) && /clocked in/.test(ask.text[0] ?? ""), `${seed}: an ask refused says why (${ask.text[0]})`);
    ok(N.setOrder(ctx, "wait").ok, `${seed}: WAIT HERE is given on the lift landing`);
    ok(N.setOrder(ctx, "with").ok, `${seed}: KEEP WITH ME`);
    const same = N.setOrder(ctx, "with");
    ok(same.ok && /already/.test(same.text[0] ?? ""), `${seed}: the same order again says so (${same.text[0]})`);
    N.walk(ctx, 1);
    if (q.room === 1 && s.rooms[1]!.kind !== "landing") {
      const why = N.orderRefused(ctx, "wait"), d = N.setOrder(ctx, "wait");
      ok(!!why && /not on a landing/.test(why) && !d.ok && d.text[0] === why, `${seed}: WAIT HERE off a landing is refused with the reason (${why})`);
    }
    // WORK THE ROOM, then walk on: if the order changes by rule, the night book says so.
    ok(N.setOrder(ctx, "work").ok, `${seed}: WORK THE ROOM`);
    for (let i = 0; i < 3 && N.me(ctx) && N.orderOf(ctx) === "work"; i++) {
      const before = S.log.length, at = N.me(ctx)!.room, next = E.path(at, 6)[1];
      if (next === undefined) break;
      N.walk(ctx, next);
      if (N.orderOf(ctx) !== "work") {
        changed++;
        if (S.log.slice(Math.max(0, before - 60)).some((l) => /^ORDER CHANGED: .* is on (KEEP WITH ME|GO HOME) now, not WORK THE ROOM\./.test(l))) said++;
      }
    }
    // A card down to the walk out sends the partner home by rule, and says so.
    if (N.me(ctx) && q.out === null && N.orderOf(ctx) !== "home") {
      q.boxes = E.walksOut(s, q.room) + 1;
      const was = N.orderOf(ctx);
      N.walk(ctx, "back");
      if (N.orderOf(ctx) === "home") ok(S.log.some((l) => l.startsWith(`ORDER CHANGED: ${q.name} is on GO HOME now, not ${N.ORDER_LABEL[was]}.`)), `${seed}: sent home by the card, the night book says so`);
    }
  }
  ok(tried >= 6, `the partner's orders tried on ${tried} nights`);
  ok(changed === said, `every order changed by rule is said in the night book (${said} of ${changed})`);
  console.log(`  WORK THE ROOM changed by rule on ${changed} of ${tried} nights within three walks.`);
}

// ---- determinism: the same town plays the same night
{
  const run = () => { const w = full(99), ctx = w.ctx; N.clockIn(ctx, N.openTonight(ctx)[0]!.id); scriptedVisit(N.sl(ctx).night!.visit, "you"); N.sync(ctx); return JSON.stringify(N.sl(ctx).debrief); };
  ok(run() === run(), "the same town plays the same night");
}

console.log(`${checks - failures} of ${checks} checks passed${failures ? `, ${failures} FAILED` : ""}.`);
process.exit(failures ? 1 : 0);
