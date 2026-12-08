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
 * 7. A person who presses only the careful visitor's advice (adviseNext between turns, advise's beats in a turn) through the
 *    screen's own calls, on nights furnished as the game furnishes them, in a town at week 1 and after three weeks: nothing
 *    found falls for want of room, no paper goes to a shredder, nobody is knocked flat or shown out, no beat is wasted, no turn
 *    is offered before the step it needs, forms go to the head's desk, the docket marks what was lost, and the night is the
 *    scripted visitor's.
 */
import { World, newWorld } from "../works/core/world";
import { SYSTEMS } from "../works/systems";
import * as E from "../works/places/offices/model";
import * as N from "../works/places/offices/night";
import { advise, adviseNext, scriptedVisit } from "../works/places/offices/policy";
import { parseSpan } from "../works/shell/clock";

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
        ctx.spendCharge(Math.min(st.player.charge, p.charge - E.CH_IN), "the scripted visitor's rooms and turns");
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
  // The test page's address: ?fresh=1&seed=7&skip=3w. The same address is the same town and the same night, whatever the hour.
  const page = () => { const w = new World(newWorld(7, "you")).use(SYSTEMS); w.advance(parseSpan("3w"), "away"); const ctx = w.ctx;
    return JSON.stringify({ when: ctx.when(), depts: N.openTonight(ctx).map((d) => [d.id, N.preview(ctx, d).rooms]) }); };
  const a = page(), b = page();
  ok(a === b, "the address ?seed=7&skip=3w gives the same departments and the same rooms every time it is loaded");
  console.log(`  ?seed=7&skip=3w: ${JSON.parse(a).when}, open: ${(JSON.parse(a).depts as [string][]).map((d) => d[0]).join(", ")}; loaded twice, the same night: ${a === b}.`);
}

// ---- 7. A person who presses only what the careful visitor says, through the screen's own calls, on nights furnished as the
// game furnishes them (night.ts with every system loaded: the head's safe, the folio, the department's one thing, the town's
// knock-ons), set against the scripted visitor on a copy of the same night.
{
  const FREE = ["book", "clock", "stow", "tube", "drop", "give", "shelf", "order"];
  const WASTED = /tried the .*Its seal still needs|has already signed|has no use for a stamp|is not sealed\. .* did nothing|has both its signatures|has no stamp\.|There is no such thing on the floor|no hand free to take|nothing there that force would open|A saw is no use|There is no '.*' here to/;
  interface Tot { nights: number; back: number; seal: number; saw: number; prize: number; memos: number; blankOut: number; folios: number; folioHere: number; credited: number; tape: number; same: number;
    formsAt6: number; formsStamped: number; fell: number; shred: number; knocked: number; shown: number; blank: number; early: number; wasted: number; spareStamp: number; nothingToMark: number; refused: number; walksBack: number }
  const zero = (): Tot => ({ nights: 0, back: 0, seal: 0, saw: 0, prize: 0, memos: 0, blankOut: 0, folios: 0, folioHere: 0, credited: 0, tape: 0, same: 0, formsAt6: 0, formsStamped: 0, fell: 0, shred: 0, knocked: 0, shown: 0, blank: 0, early: 0, wasted: 0, spareStamp: 0, nothingToMark: 0, refused: 0, walksBack: 0 });
  const isFolio = (a: E.Art) => a.name.startsWith("Minutes of the Board");
  /** Is there a beat on which the head's desk is clear of every machine, by the rounds known (a machine running rough, or not known, clears nothing)? */
  const deskClear = (s: E.Visit): boolean => {
    const room = s.rooms[6]!, desk = E.boxesOf(room).find((b) => b.name === "director's desk")!.spot;
    return [0, 1, 2].some((c) => E.liveMachines(room).every((m) => { const k = E.knownRound(s, 6, m)[c]; return k !== null && k !== desk && !(room.rough === m.name && Math.abs(k - desk) <= 1); }));
  };
  /** A town as it stands after `whistles`, kept as JSON: each night is a copy of it with the seed moved on, so each is a new layout. */
  const townAt = (whistles: number): string => { const w = full(4242); w.advance(whistles, "away"); return JSON.stringify(w.state); };
  const follow = (snap: string, n: number, floor: string, pair: boolean, t: Tot, tag: string): void => {
    const state = JSON.parse(snap) as World["state"];
    state.seed = (state.seed + n * 7919) >>> 0;
    const w = new World(state).use(SYSTEMS), ctx = w.ctx, S = N.sl(ctx);
    if (!toFreeBox(w)) return;
    w.state.player.charge = 60;
    const dept = N.openTonight(ctx).find((d) => d.floor === floor);
    if (!dept) return;
    if (pair) {
      // Asked in the lift hall: a crew-mate first, who always comes; else anyone, until one comes.
      const hall = [...N.liftHall(ctx)].sort((x, y) => Number(y.crewMate) - Number(x.crewMate));
      for (const r of hall) { const d = N.askNow(ctx, r.id); if (d.ok && /comes in with you tonight/.test(d.text[0] ?? "")) break; }
      if (!N.pairOf(ctx, "you")) N.demoTwo(ctx);
    }
    if (!N.clockIn(ctx, dept.id).ok) return;
    const s = S.night!.visit, p = N.me(ctx)!;
    if (pair && !N.mateOf(ctx)) return;
    const copy = JSON.parse(JSON.stringify(s)) as E.Visit, mateName = N.mateOf(ctx)?.name;
    t.nights++;
    const sr = E.strongroomOf(s), prize = E.prizeIn(s);
    const folioIn = s.rooms[5]!.things.some((x) => x.t === "box" && x.layers.flat().some(isFolio));
    let stampsAt6 = -1, tubedBlank = "", formAt6 = false, deskIdle = false;
    for (let guard = 0; guard < 300 && N.me(ctx); guard++) {
      const q = N.mateOf(ctx), order = N.orderOf(ctx);
      const nx = adviseNext(s, p, q, q ? order : undefined);
      const a = advise(s, p, q, N.torchCalled(ctx), q ? order : undefined);
      if (!nx) { t.blank++; console.error(`  ${tag}: the careful visitor offers nothing in room ${p.room} with the night not over`); break; }
      // Walking out of the back office with a blank form, a stamp and a turn to spare on the card, the desk clear on a beat and
      // the watchman not due: the head's desk was left unused.
      if (p.room === 6 && ["walk", "back", "side"].includes(nx.act) && E.stampsOf(p) > 0 && E.carried(p).some((x) => x.memo && !x.stamped) && p.boxes - E.walksOut(s, 6) - 1 >= 1
        && deskClear(s) && E.projectWatch(s, 1)[0] !== 6) deskIdle = true;
      S.log.length = 0;                    // this press's lines alone (the night book keeps only its last 60)
      const before = 0, room0 = p.room, known0 = E.liveMachines(s.rooms[p.room]!).map((m) => `${m.name}${s.rooms[p.room]!.rough === m.name ? " (rough)" : ""}: ${E.knownRound(s, p.room, m).join("/")}`).join("; ");
      let d: E.Done;
      if (nx.act === "turn") {
        if (!a) { t.blank++; console.error(`  ${tag}: a turn is advised and no beats are given, room ${p.room}`); break; }
        if (a.first) { t.early++; console.error(`  ${tag}: the turn is advised with a step still to do first`); }
        d = N.playTurn(ctx, a.plan);
      } else {
        // The screen must not offer a turn as ready while a free step is to be done first.
        if (FREE.includes(nx.act) && a && a.worth && !a.first) { t.early++; console.error(`  ${tag}: room ${p.room}: ${nx.act} is to be done first, and the turn is offered as ready`); }
        if (nx.act === "walk" || nx.act === "back" || nx.act === "side") d = N.walk(ctx, nx.act === "back" ? "back" : nx.to!, !!nx.key);
        else if (nx.act === "book") d = N.readBook(ctx);
        else if (nx.act === "clock" || nx.act === "stow" || nx.act === "leave") d = N.free(ctx, nx.act);
        else if (nx.act === "tube" || nx.act === "drop") {
          const it = E.findNamed(E.carried(p), nx.id ?? null);
          if (nx.act === "tube" && it?.memo && !it.stamped && !p.entered.includes(6) && E.stampsOf(p) > 0) tubedBlank = it.name;
          d = N.free(ctx, nx.act, nx.id);
        }
        else if (nx.act === "shelf") d = N.free(ctx, E.findNamed(s.rooms[p.room]!.shelf ?? [], nx.id!) ? "offShelf" : "drop", nx.id);
        else if (nx.act === "order") d = N.setOrder(ctx, nx.order!);
        else d = N.handOver(ctx, true, nx.id!);
        if (nx.act === "back") t.walksBack++;
      }
      if (!d.ok) { t.refused++; console.error(`  ${tag}: the advised ${nx.act} was refused in room ${p.room}: ${d.text.join(" ")}`); break; }
      if (p.room === 6 && stampsAt6 < 0) stampsAt6 = E.stampsOf(p);
      if (p.room === 6 && E.stampsOf(p) > 0 && E.carried(p).some((x) => x.memo && !x.stamped)) formAt6 = true;

      let stopped = false;
      for (const l of S.log.slice(before)) {
        if (/^You found .*(no room for it|both hands full)\. It is on the floor/.test(l)) { t.fell++; console.error(`  ${tag}: ${l}`); }
        if (/out of (your|\w+'s) hand\. It is gone/.test(l)) { t.shred++; console.error(`  ${tag}: ${l}`); }
        if (/knocked (you|\w+) flat/.test(l)) { t.knocked++; console.error(`  ${tag}: ${l} [room ${room0}, plan ${nx.act === "turn" && a ? JSON.stringify(a.plan) : nx.act}; rounds known ${known0}]`); }
        // A beat that came to nothing because an act before it on the turn was stopped by a machine is the machine's doing, not the plan's.
        if (/^TURN /.test(l)) stopped = false;
        if (/could not get near it|knocked (you|\w+) flat/.test(l)) stopped = true;
        if (WASTED.test(l) && !stopped) { t.wasted++; console.error(`  ${tag}: a beat wasted: ${l}`); if (process.env.WHY) console.error(`    plan ${nx.act === "turn" && a ? JSON.stringify(a.plan) : nx.act}\n    ${S.log.slice(before).join("\n    ")}`); }
      }
    }
    const db = S.debrief;
    if (!db) { t.blank++; return; }
    t.shown += Number(p.out === "shown out") + Number(!!mateName && E.P(s, mateName).out === "shown out");
    if (p.out === "shown out" || (!!mateName && E.P(s, mateName).out === "shown out")) console.error(`  ${tag}: shown out: ${p.out === "shown out" ? "you" : mateName} (${S.log.filter((l) => /shown out/.test(l))[0] ?? ""})`);
    const out = [...p.sent, ...(p.out === "walked out" ? E.carried(p) : [])];
    if (sr.open) { if (sr.cuts >= (sr.brute.cut ?? 99)) t.saw++; else t.seal++; }
    t.back += Number(p.entered.includes(6));
    t.prize += Number(!!prize && out.includes(prize));
    if (process.env.WHY && sr.open && prize && !out.includes(prize)) console.error(`  ${tag}: the strongroom opened (${sr.cuts >= (sr.brute.cut ?? 99) ? "sawn" : "sealed"}) and the prize ${E.prizeIn(s) ? "stayed in it" : "did not come out"}; ${p.boxes} boxes left, ${p.out}`);
    t.memos += db.memos.length;
    const blank = out.filter((x) => x.memo && !x.stamped);
    t.blankOut += blank.length;
    // A form sent up the tube blank on the way in, with a stamp carried, on a night that went on to the back office: it should have been carried to the head's desk.
    if (deskIdle) { t.spareStamp++; console.error(`  ${tag}: left the back office with a blank form, a stamp and a turn to spare`); }
    if (tubedBlank && p.entered.includes(6)) { t.spareStamp++; console.error(`  ${tag}: ${tubedBlank} went up the tube blank on the way in, with a stamp carried and the back office reached`); }
    // A form in the back office with a stamp to spare (not one the strongroom's seal took): stamped there, unless the head's desk was never clear.
    if (formAt6 && !(sr.open && sr.cuts < (sr.brute.cut ?? 99))) { t.formsAt6++; if (out.some((x) => x.memo && x.stamped)) t.formsStamped++; else if (process.env.WHY) console.error(`  ${tag}: a form in the back office with a stamp, not stamped`); }
    t.folioHere += Number(folioIn);
    t.folios += Number(folioIn && [...out, ...(mateName ? E.broughtOut(E.P(s, mateName)) : [])].some(isFolio));
    t.credited += db.credits; t.tape += db.tape;
    const lost = N.leftBehind(s, p).some((x) => x.how === "no room") || p.fell.length > 0 || (sr.open && !!E.prizeIn(s) && p.entered.includes(6));
    if (lost && db.advice.some((l) => /Nothing to mark/.test(l))) { t.nothingToMark++; console.error(`  ${tag}: "Nothing to mark" with something lost`); }
    scriptedVisit(copy, "you", mateName ? { partner: mateName } : {});
    if (JSON.stringify(copy) === JSON.stringify(s)) t.same++;
    else if (t.nights - t.same <= 3) console.error(`  ${tag}: the follower's night is not the scripted visitor's`);
  };
  const cases: { label: string; floor: string; pair: boolean; towns: [string, number][] }[] = [
    { label: "alone, ground floor", floor: "Ground floor", pair: false, towns: [["week 1", 0], ["week 4", 63]] },
    { label: "alone, second floor", floor: "Second floor", pair: false, towns: [["week 3", 42], ["week 4", 63], ["week 5", 84]] },
    { label: "a pair, ground floor", floor: "Ground floor", pair: true, towns: [["week 1", 0], ["week 4", 63]] },
    { label: "a pair, second floor", floor: "Second floor", pair: true, towns: [["week 3", 42], ["week 4", 63], ["week 5", 84]] },
  ];
  const PER = 72;
  console.log(`\n7. A person pressing only the careful visitor's advice through the screen's calls, on furnished nights (fixer; ${PER} nights a case over the town states named):`);
  console.log("  case                   nights  back  sealed  sawn  prize out  memos out (blank)  folios out/there  credited  tape  same as scripted");
  const snaps = new Map<number, string>();
  for (const c of cases) {
    const t = zero();
    for (const [, wh] of c.towns) if (!snaps.has(wh)) snaps.set(wh, townAt(wh));
    for (let i = 0; i < PER; i++) {
      const [name, wh] = c.towns[i % c.towns.length]!;
      follow(snaps.get(wh)!, i + 1, c.floor, c.pair, t, `${c.label}, ${name}, night ${i + 1}`);
    }
    const n = Math.max(1, t.nights);
    console.log(`  ${c.label.padEnd(22)} ${String(t.nights).padStart(6)}  ${String(t.back).padStart(4)}  ${String(t.seal).padStart(6)}  ${String(t.saw).padStart(4)}  ${String(t.prize).padStart(9)}  ${String(t.memos).padStart(9)} (${t.blankOut})  ${`${t.folios}/${t.folioHere}`.padStart(16)}  ${(t.credited / n).toFixed(1).padStart(5)} cr  ${(t.tape / n).toFixed(1)}  ${t.same} of ${t.nights}`);
    console.log(`    faults: ${t.fell} found things fell for want of room, ${t.shred} papers taken by a shredder (either visitor), ${t.knocked} knocked flat (either visitor), ${t.wasted} beats wasted, ${t.early} turns offered before a step, ${t.blank} times nothing advised, ${t.refused} steps refused, ${t.spareStamp} forms not taken to the head's desk with a stamp and the time to stamp them, ${t.nothingToMark} "nothing to mark" dockets with something lost; shown out ${t.shown}`);
    ok(t.nights >= 60, `7: ${c.label}: at least 60 nights (${t.nights})`);
    ok(t.fell === 0, `7: ${c.label}: nothing found falls to the floor for want of room (${t.fell})`);
    ok(t.shred === 0, `7: ${c.label}: no paper is taken by a shredder on an advised beat (${t.shred})`);
    ok(t.knocked === 0, `7: ${c.label}: nobody is knocked flat on an advised beat (${t.knocked})`);
    ok(t.wasted === 0, `7: ${c.label}: no advised beat is wasted on a seal not ready or a signature twice (${t.wasted})`);
    ok(t.early === 0, `7: ${c.label}: no turn is offered as ready while a step is to be done first (${t.early})`);
    // The relief watchman keeps no book: met on the way out with no box to spare for waiting, getting into cover is a chance taken.
    ok(c.floor === "Second floor" ? t.shown <= t.nights / 50 : t.shown === 0, `7: ${c.label}: neither the follower nor the partner is shown out${c.floor === "Second floor" ? ", but for a night in fifty under the relief watchman" : ""} (${t.shown})`);
    ok(t.blank === 0 && t.refused === 0, `7: ${c.label}: the careful visitor always offers a step the game takes (${t.blank} blank, ${t.refused} refused)`);
    ok(t.same === t.nights, `7: ${c.label}: the follower's night is the scripted visitor's (${t.same} of ${t.nights})`);
    ok(t.spareStamp === 0, `7: ${c.label}: a blank form is carried in to the head's desk, not tubed, when a stamp is carried and the back office is reached (${t.spareStamp})`);
    console.log(`    forms in the back office with a stamp carried: ${t.formsAt6}, of which stamped into a memo and brought out: ${t.formsStamped}`);
    ok(t.formsAt6 === 0 || t.formsStamped > 0, `7: ${c.label}: forms are stamped at the head's desk (${t.formsStamped} of ${t.formsAt6} carried into the back office with a stamp to spare)`);
    ok(t.nothingToMark === 0, `7: ${c.label}: the docket says "nothing to mark" only when nothing was lost (${t.nothingToMark})`);
    ok(t.seal > 0 && t.prize > 0, `7: ${c.label}: strongrooms are opened by their seal, and prizes come out (${t.seal} sealed, ${t.prize} prizes)`);
  }
}

console.log(`${checks - failures} of ${checks} checks passed${failures ? `, ${failures} FAILED` : ""}.`);
process.exit(failures ? 1 : 0);
