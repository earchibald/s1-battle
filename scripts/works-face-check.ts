/**
 * Headless check of a fight at a face in the Deep (works/places/deep/face): plays seeded fights with no orders and with
 * a simple sensible operator, asserts that a fight replays exactly, that the lamp's forecast is what then happens, that
 * the outcome handed to the descent adds up, and prints win rates so we know orders matter.
 *
 *   npx tsx scripts/works-face-check.ts [--n 40] [--refuge A|B] [--only aisle,class]
 */
import type { Fighter } from "../works/engine/api";
import { engine } from "../works/engine/index";
import { advise, adviser, pickLesson, taughtLine } from "../works/places/deep/face/lesson";
import { theNet } from "../works/places/deep/face/machines";
import { LEVEL_CLASS } from "../works/places/deep/data";
import { fightLesson, playOut, practised, ruleOfThumb, sayNothing, skilled, type Operator, type SavedBeat } from "../works/places/deep/face/operators";
import { EDGE_MATE, EDGE_MATE_TWO, FACE_TICKETS, FLOORS, Face, MAX_BEATS, WATER, areaOf, floorFor, type FaceSetup, type FloorKey, type Order, type RefugeKey } from "../works/places/deep/face/rules";
import { fightOn, orderCode, orderOf, replay, setupOf } from "../works/places/deep/face/settle";
import type { FaceConfig } from "../works/places/deep/face/types";
import { forecast, plantReading, resultWords } from "../works/places/deep/face/words";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1]! : d);
const N = Number(opt("n", "40"));
const REFUGE = opt("refuge", "B") as RefugeKey;
const ONLY = args.includes("--only") ? opt("only", "").split(",") : null;
/** Fights a level in the spread table (0 leaves it out), and the levels shown. */
const TN = Number(opt("tn", "60"));
const LEVELS_SHOWN = opt("levels", "1,2,3,5,8,11").split(",").map(Number);

if (!theNet()) console.log("the trained model did not load: net brains fall back to their rule trees");

let failures = 0;
function check(ok: boolean, what: string) {
  if (ok) return;
  failures++;
  console.error(`FAIL: ${what}`);
}

const you = (kind: Fighter["kind"]): Fighter => ({ id: "you-bot", name: "Cold Chisel", kind, points: 60, brain: "tree", owner: "you" });
const unit = (id: string, name: string, kind: Fighter["kind"], points: number, more: Partial<Fighter> = {}): Fighter => ({ id, name, kind, points, brain: "tree", owner: "company", ...more });

interface Matchup {
  key: string;
  title: string;
  player: Fighter;
  units: Fighter[];
}
const MATCHUPS: Matchup[] = [
  { key: "aisle", title: "stock saw against a Company saw built to 80 points (rule trees)", player: you("saw"), units: [unit("u1", "Ganger", "saw", 80)] },
  { key: "hall", title: "stock saw against a Company hammer built to 90 points", player: you("saw"), units: [unit("u1", "Banksman", "hammer", 90)] },
  { key: "class", title: "stock saw against a Class G saw on the trained net", player: you("saw"), units: [unit("u1", "Overman", "saw", 60, { brain: "net", grade: "G" })] },
  { key: "torch", title: "stock torch against a Class H hammer built to 70 points", player: you("torch"), units: [unit("u1", "Deputy", "hammer", 70, { brain: "net", grade: "H" })] },
  { key: "pair", title: "stock saw against two units at 40 points each", player: you("saw"), units: [unit("u1", "Trammer", "saw", 40), unit("u2", "Putter", "hammer", 40)] },
];

const setupFor = (m: Matchup, seed: number, refuge: RefugeKey): FaceSetup => ({ seed, player: m.player, units: m.units, tools: { weld: 2, fusee: 2 }, refuge });

function trace(m: Matchup, seed: number, op: Operator): string[] {
  const face = new Face(setupFor(m, seed, REFUGE));
  const out: string[] = [face.hash()];
  let last = null;
  while (!face.outcome) {
    last = face.runBeat(op.pick(face, last));
    out.push(face.hash());
  }
  return out;
}

const median = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const pct = (x: number, n: number) => `${Math.round((100 * x) / Math.max(1, n))}%`.padStart(4);

console.log(`${N} seeded fights a row, refuge ${REFUGE}, kit: weld gun 2, fusee 2. Beat: five seconds, a call holds 1.5 s.\n`);
let pooled = { none: 0, thumb: 0, n: 0 };
for (const m of MATCHUPS) {
  if (ONLY && !ONLY.includes(m.key)) continue;
  // 1. A fight replays exactly, with and without orders.
  for (const op of [sayNothing, ruleOfThumb]) {
    const a = trace(m, 7001, op);
    const b = trace(m, 7001, op);
    check(a.length === b.length && a.every((h, i) => h === b[i]), `${m.key}/${op.name}: the same seed and orders gave a different fight`);
  }
  check(trace(m, 7001, sayNothing).join() !== trace(m, 7002, sayNothing).join(), `${m.key}: two seeds gave the same fight`);
  // 2. The lamp's forecast is what happens when the operator then says nothing.
  {
    const face = new Face(setupFor(m, 7003, REFUGE));
    for (let i = 0; i < 4 && !face.outcome; i++) {
      const f = forecast(face, face.lamp, "wait");
      const copy = face.clone();
      copy.runBeat({ lamp: face.lamp, act: "wait" });
      const before = face.hash();
      check(f !== null, `${m.key}: no forecast on beat ${i + 1}`);
      check(face.hash() === before, `${m.key}: reading the lamp changed the fight`);
      face.runBeat({ lamp: face.lamp, act: "wait" });
      check(face.hash() === copy.hash(), `${m.key}: the forecast copy and the fight parted on beat ${i + 1}`);
      const end = f?.path[f.path.length - 1];
      const b = face.bot(f?.about ?? 0);
      if (f && end && b.alive) check(Math.hypot(end.x - b.p.x, end.y - b.p.y) < 0.01, `${m.key}: the forecast's last position is not where the machine ended`);
    }
  }
  // 3. Win rates.
  console.log(`${m.key}: ${m.title}`);
  for (const op of [sayNothing, ruleOfThumb]) {
    let wins = 0;
    let pits = 0;
    let floor = 0;
    let clockEnds = 0;
    const beats: number[] = [];
    const acts: Record<string, number> = {};
    for (let i = 0; i < N; i++) {
      const face = new Face(setupFor(m, 5000 + i, REFUGE));
      const played = playOut(face, op);
      const ids = [m.player.id, ...m.units.map((u) => u.id)];
      const res = face.result(ids);
      for (const o of played.orders) acts[face.resolve(o.act)] = (acts[face.resolve(o.act)] ?? 0) + 1;
      if (res.won) wins++;
      pits += res.pitted.length;
      floor += res.beaten.length;
      if (res.how === "clock") clockEnds++;
      beats.push(res.beats);
      check(res.beats >= 1 && res.beats <= MAX_BEATS, `${m.key}: ${res.beats} beats`);
      check(res.beaten.every((id) => !res.pitted.includes(id)), `${m.key}: a unit is both beaten and pitted`);
      check(res.toolsLeft.weld >= 0 && res.toolsLeft.weld <= 2 && res.toolsLeft.fusee >= 0 && res.toolsLeft.fusee <= 2, `${m.key}: tools left do not add up`);
      check(res.condition >= 0 && res.condition <= 1, `${m.key}: condition ${res.condition}`);
      check(!res.won || res.how === "knockout" || res.how === "pit" || res.how === "clock", `${m.key}: won by ${res.how}`);
      check(!(res.won && res.how !== "clock") || res.beaten.length + res.pitted.length === m.units.length, `${m.key}: won with a unit unaccounted for`);
      check(res.how !== "pit" || res.beaten.length === 0, `${m.key}: a pit win that pays salvage`);
      if (op === sayNothing) check(res.toolsLeft.weld === 2 && res.toolsLeft.fusee === 2, `${m.key}: tools spent with no orders`);
    }
    if (op === sayNothing) pooled.none += wins;
    else pooled.thumb += wins;
    if (op === sayNothing) pooled.n += N;
    const used = Object.entries(acts)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`)
      .join(", ");
    console.log(`  ${op.name.padEnd(14)} wins ${pct(wins, N)}   median ${String(median(beats)).padStart(2)} beats   units beaten on the floor ${floor}, down the pit ${pits}, on the clock ${clockEnds}   orders: ${used}`);
  }
}
// 4. Withdrawing.
{
  const m = MATCHUPS[0]!;
  const face = new Face(setupFor(m, 5000, REFUGE));
  face.runBeat({ lamp: 1, act: "press" });
  face.withdraw();
  const res = face.result([m.player.id, "u1"]);
  check(!res.won && res.how === "withdrew" && res.beats === 1, "withdrawing is not reported as withdrawn");
  // An order that cannot be carried out is refused.
  const f2 = new Face({ ...setupFor(m, 5000, "A"), tools: { weld: 0, fusee: 0 } });
  check(f2.illegal({ lamp: 0, act: "weld" }) !== null && f2.illegal({ lamp: 1, act: "fusee" }) !== null, "an empty kit can still be used");
  check(f2.illegal({ lamp: 1, act: "pit" }) !== null && f2.illegal({ lamp: 1, act: "burners" }) === null, "plant is not tied to the refuge");
  f2.runBeat({ lamp: 1, act: "burners" });
  check(f2.outcome !== null || f2.illegal({ lamp: 1, act: "burners" }) !== null, "plant can be worked twice");
}
// 5. A new operator's first face: the issue machine against the Stores Ganger from refuge A, as the descent sets it up.
if (!ONLY) {
  const player = engine.stock("saw", { id: "you-bot", name: "TIN OPENER", owner: "you" });
  const ganger = engine.company("ram", "A", { id: "u1-0", name: "THE STORES GANGER" });
  const tries = 10;
  let found = 0, silentCond = 0, toldCond = 0, r7old = 0;
  for (let i = 0; i < tries; i++) {
    const setup: FaceSetup = { seed: 1000 + i * 7717, player, units: [ganger], tools: { weld: 2, fusee: 2 }, refuge: "A" };
    const pick = pickLesson(setup);
    check(pickLesson(setup).seed === pick.seed, "the first face is not the same fight when it is picked twice");
    const silent = new Face({ ...setup, seed: pick.seed }), told = new Face({ ...setup, seed: pick.seed });
    const first = advise(new Face({ ...setup, seed: pick.seed }));
    // Each beat kept as the screen keeps it, for the end card.
    const keep = (f: Face, op: Operator): SavedBeat[] => { const out: SavedBeat[] = []; let last = null; while (!f.outcome) { const o = op.pick(f, last); out.push({ before: f.clone(), order: o }); last = f.runBeat(o); } return out; };
    const silentBeats = keep(silent, sayNothing), toldBeats = keep(told, adviser);
    check(!!silent.outcome?.win, `first face ${i}: saying nothing all through loses it`);
    // R7 (the verdict's fault): the strip and the end card agree. Doing as the strip says, the card marks no beat; the
    // general after-fight line used to mark a "say nothing" beat for a fusee the strip leaves out.
    const toldLine = taughtLine(toldBeats);
    check(toldLine.beat === 0 && toldLine.followed === toldBeats.length && !/fusee|weld/.test(toldLine.line), `first face ${i}: the end card marks a beat the strip was followed on ("${toldLine.line}")`);
    if (fightLesson(toldBeats).startsWith("The report marks beat")) r7old++;
    const silentLine = taughtLine(silentBeats);
    if (pick.found) check(silentLine.beat > 0 && /The card said to (call|work)/.test(silentLine.line), `first face ${i}: saying nothing through a set piece, the end card marks no beat the strip named an order on ("${silentLine.line}")`);
    if (i === 0) console.log(`\nfirst face end card, doing as the strip says: ${toldLine.line}\nfirst face end card, saying nothing: ${silentLine.line}`);
    if (!pick.found) continue;
    found++; silentCond += silent.own.hpFrac; toldCond += told.own.hpFrac;
    check(["press", "tome", "hold"].includes(first.act), `first face ${i}: the first order advised is not a call (${first.act})`);
    check(first.with.own < first.quiet.own, `first face ${i}: the call advised saves the machine nothing on beat 1`);
    check(!!told.outcome?.win && told.own.hpFrac > silent.own.hpFrac, `first face ${i}: doing as the strip says is no better than saying nothing`);
  }
  console.log(`\nfirst face: a set piece in ${found} of ${tries}; left on the floor saying nothing ${pct(silentCond, found).trim()}, doing as the strip says ${pct(toldCond, found).trim()}`);
  console.log(`first face, doing as the strip says: the general after-fight line would mark a beat in ${r7old} of ${tries}; the first face's own card marks none`);
  check(found >= tries * 0.7, `the first face is a set piece in only ${found} of ${tries} descents`);
}
// 6. Floors: charges, and the same fight twice on each floor.
for (const fk of Object.keys(FLOORS) as FloorKey[]) {
  const m = MATCHUPS[0]!;
  const mk = () => new Face({ ...setupFor(m, 7001, REFUGE), floor: fk, level: 8 });
  const a = mk(), b = mk();
  playOut(a, skilled); playOut(b, skilled);
  check(a.hash() === b.hash(), `${fk}: the same seed and orders gave a different fight`);
  const f = mk();
  // A live floor has no levers: on the beat it discharges, hold passes the machine over and saying nothing does not.
  const L = FLOORS[fk].live;
  if (L) {
    let held = 0, left = 0, tries = 0;
    for (let s = 0; s < 12; s++) {
      const one = (act: "hold" | "wait") => {
        const g = new Face({ ...setupFor(m, 7100 + s, REFUGE), floor: fk, level: 8 });
        while (!g.outcome && !g.dischargeIn(g.beats)) g.runBeat({ lamp: 1, act: "wait" });
        return g.outcome ? null : g.runBeat({ lamp: 1, act }).marks.includes(`spared:${g.ids[0]}:cycle`);
      };
      const a = one("hold"), b = one("wait");
      if (a === null || b === null) continue;
      tries++;
      if (a) held++;
      if (b) left++;
    }
    check(tries >= 8 && held >= tries - 1 && left <= 2, `${fk}: hold spared the machine ${held} times in ${tries}, saying nothing ${left}`);
  }
  if (!f.plant.length) continue;
  const k = f.plant[0]!;
  const n = FLOORS[fk].charges[k] ?? 1;
  for (let i = 0; i < n && !f.outcome; i++) {
    check(f.illegal({ lamp: 1, act: k }) === null, `${fk}: the ${k} was refused with charges left`);
    f.runBeat({ lamp: 1, act: k });
  }
  check(f.outcome !== null || f.illegal({ lamp: 1, act: k }) !== null, `${fk}: the ${k} worked more than ${n} times`);
}
check(floorFor(1, 99) === "aisle" && floorFor(5, 12) === floorFor(5, 12), "the floor is not fixed by level and seed");
// Horizon hazards: water in the Wet Levels and the pump lever, heat in the Hot End.
{
  const m = MATCHUPS[1]!;
  const wet = new Face({ ...setupFor(m, 7001, REFUGE), level: 5, edge: 1 });
  check(wet.illegal({ lamp: 1, act: "pump" }) !== null, "the pump lever can be thrown on a dry floor");
  for (let i = 0; i < 3 && !wet.outcome; i++) wet.runBeat({ lamp: 1, act: "wait" });
  check(!!wet.outcome || (wet.water === WATER.step && wet.waterNext() === 2 * WATER.step), `the water did not come on at the third beat (${wet.water} m)`);
  if (!wet.outcome) {
    wet.runBeat({ lamp: 1, act: "pump" });
    check(wet.water === 0 && wet.waterNext() === 0, "the pump lever did not clear the floor");
  }
  const dry = new Face({ ...setupFor(m, 7001, REFUGE), level: 2, edge: 1 });
  check(dry.illegal({ lamp: 1, act: "pump" }) !== null && dry.waterNext() === 0, "there is water above the Wet Levels");
  const hot = new Face({ ...setupFor(m, 7001, REFUGE), level: 8, edge: 1 });
  check(hot.horizon.weldFrac < wet.horizon.weldFrac && hot.horizon.burnMul > 1, "the Hot End does not tell on the weld gun and the burners");
}
// The foreman's governor spends a weld charge at the head of a beat with the machine under its threshold, and the
// lamp names the lamped machine's target.
{
  const m = MATCHUPS[0]!;
  const g = new Face({ ...setupFor(m, 7004, REFUGE), govern: 95 });
  let spent = 0;
  while (!g.outcome && g.welds > 0) {
    const r = g.runBeat({ lamp: 1, act: "wait" });
    if (r.notes.some((n) => n.startsWith("The governor spent"))) {
      spent++;
      check(g.outcome !== null || g.welds === 2 - spent, "the governor's weld is not counted against the kit");
    }
  }
  check(spent > 0, "the governor never spent a weld charge under 95%");
  const plain = new Face(setupFor(m, 7004, REFUGE));
  while (!plain.outcome) plain.runBeat({ lamp: 1, act: "wait" });
  check(plain.welds === 2, "a weld was spent with no governor and no order");
  const f = forecast(new Face(setupFor(m, 7004, REFUGE)), 1, "wait");
  check(!!f && f.target === "Cold Chisel", `the lamp does not name the unit's target (${f?.target})`);
}
// The ticket office's privileges at the face: each with its flag and without.
{
  const m = MATCHUPS[0]!;
  const T = FACE_TICKETS;
  const mk = (flags: Record<string, unknown> = {}, refuge: RefugeKey = "B") => new Face({ ...setupFor(m, 7004, refuge), flags });
  const on = (k: string) => ({ [k]: true });
  // Shot-firer II, Handling: two items of plant in one beat.
  const two: Order = { lamp: 1, act: "kick", also: "plates" };
  const f2 = mk(on(T.twoPlant));
  check(mk().illegal(two) !== null && f2.illegal(two) === null, "ticket.shotfirer.2: two items of plant in one beat only with the ticket");
  f2.runBeat(two);
  check(f2.used.kick === 1 && f2.used.plates === 1, "ticket.shotfirer.2: both items are worked in the beat");
  // Signalman III, Calling on: a call and one other order in the same beat, not two items of plant.
  const callPlant: Order = { lamp: 1, act: "press", also: "pit" };
  const f3 = mk(on(T.callOn));
  check(mk().illegal(callPlant) !== null && f3.illegal(callPlant) === null && f3.illegal(two) !== null && f3.illegal({ lamp: 1, act: "press", also: "hold" }) !== null, "ticket.signalman.3: a call with plant or a tool in one beat only with the ticket, and never two calls");
  f3.runBeat(callPlant);
  check(f3.used.pit === 1 && f3.lastCall === "press" && f3.resolve("same") === "press", "ticket.signalman.3: the plant is worked and the call stands for Same again");
  // Shot-firer III, Reading the roof: the lamp on an item of plant reads what it acts on.
  const r0 = plantReading(mk(), "pit"), r1 = plantReading(mk(on(T.readPlant)), "pit");
  check(r0 === null && !!r1 && /pit lever/.test(r1.text) && r1.patch.length === 1, `ticket.shotfirer.3: the lamp reads the plant only with the ticket ("${r1?.text}")`);
  // Shot-firer IV, Heavy charge: worked plant acts on the adjoining floor. A unit stalled beside the trapdoor goes down.
  const heavy = (flags: Record<string, unknown>) => {
    const f = mk(flags); const pit = areaOf("pit")[0]!;
    const u = f.bot(1), own = f.own;
    u.p = { x: pit.x + pit.hx + 0.8, y: pit.y }; u.vel = { x: 0, y: 0 }; u.stunFor(30);
    own.p = { x: 0, y: -8 }; own.vel = { x: 0, y: 0 }; own.stunFor(30);
    f.runBeat({ lamp: 1, act: "pit" });
    return f.bot(1).eliminated === "pitted";
  };
  const hNo = heavy({}), hYes = heavy(on(T.heavy));
  check(!hNo && hYes, `ticket.shotfirer.4a: a unit a metre off the trapdoor goes down only on the heavy charge (without ${hNo}, with ${hYes})`);
  // Shot-firer IV, Delay firing: once a fight an item worked is reset.
  const f4 = mk(on(T.reset)); f4.runBeat({ lamp: 1, act: "kick" });
  const again: Order = { lamp: 1, act: "kick", reset: "kick" };
  const g4 = mk(); g4.runBeat({ lamp: 1, act: "kick" });
  check(g4.illegal(again) !== null && f4.spent.includes("kick") && f4.illegal(again) === null, "ticket.shotfirer.4b: a spent item may be reset and worked again only with the ticket");
  f4.runBeat(again);
  check(f4.used.kick === 1 && f4.resetUsed && f4.illegal({ lamp: 1, act: "plates", reset: "kick" }) !== null, "ticket.shotfirer.4b: reset once a fight, and the item is worked again");
  // Fitter IV, Field fitter: a weld charge also re-arms a spent item.
  const rearm = (flags: Record<string, unknown>) => { const f = mk(flags); f.runBeat({ lamp: 1, act: "kick" }); if (!f.outcome) f.runBeat({ lamp: 1, act: "weld" }); return !f.spent.includes("kick") && f.welds === 1; };
  check(!rearm({}) && rearm(on(T.rearm)), "ticket.fitter.4a: a weld charge re-arms the spent kick plate only with the ticket");
  // Signalman IV, Flagman: once a fight every machine is drawn on to the refuge for a beat.
  const spread = (f: Face) => f.ids.reduce((s, _, i) => s + (f.bot(i).alive ? Math.hypot(f.bot(i).p.x - f.spot.x, f.bot(i).p.y - f.spot.y) : 0), 0);
  const fd = mk(on(T.draw)), fw = mk(on(T.draw));
  check(mk().illegal({ lamp: 1, act: "draw" }) !== null && fd.illegal({ lamp: 1, act: "draw" }) === null, "ticket.signalman.4b: the draw only with the ticket");
  fd.runBeat({ lamp: 1, act: "draw" }); fw.runBeat({ lamp: 1, act: "wait" });
  check(spread(fd) < spread(fw) - 2 && fd.illegal({ lamp: 1, act: "draw" }) !== null, `ticket.signalman.4b: drawn, the machines end the beat nearer the refuge (${spread(fd).toFixed(1)} m in all against ${spread(fw).toFixed(1)}), and once a fight`);
  // Foreman, Same again: up to three beats on the order.
  check(mk().sameRun() === 1 && mk(on(T.sameRun)).sameRun() === 3, "order.foreman.deep.2: Same again stands for three beats only on the order");
  // Every such order keeps in the save and replays exactly.
  const all = { ...on(T.twoPlant), ...on(T.callOn), ...on(T.reset), ...on(T.rearm), ...on(T.draw), ...on(T.heavy) };
  const cfg: FaceConfig = { seed: 7004, title: "Level 2, test", player: m.player, units: m.units, lamp: "stores", tools: { weld: 2, fusee: 2 }, level: 2, faceFloor: "aisle", flags: all };
  const orders: Order[] = [{ lamp: 1, act: "draw" }, { lamp: 1, act: "kick", also: "plates" }, { lamp: 1, act: "weld", plant: "kick" }, { lamp: 1, act: "press", also: "kick" }, { lamp: 1, act: "plates", reset: "plates" }];
  const live = new Face(setupOf(cfg, "B")); const codes: string[] = [];
  for (const o of orders) { if (live.outcome || live.illegal(o)) continue; live.runBeat(o); codes.push(orderCode(o)); }
  check(codes.every((c) => orderCode(orderOf(c) as Order) === c) && replay(cfg, "B", codes).hash() === live.hash(), `orders on the tickets keep in the save and replay exactly (${codes.join(" ")})`);
  console.log(`\ntickets at the face, each tried with its flag and without: shotfirer.2, shotfirer.3, shotfirer.4a (a unit 0.8 m off the trapdoor: down ${hYes}, without ${hNo}), shotfirer.4b, signalman.3, signalman.4b (drawn ${spread(fd).toFixed(1)} m against ${spread(fw).toFixed(1)}), fitter.4a, foreman.deep.2; replayed from the save: ${codes.join(" ")}`);
}
// The after-fight line: worked out from the saved beats, the same twice, and it leaves the fight as it was.
{
  const m = MATCHUPS[0]!;
  const face = new Face({ ...setupFor(m, 5004, REFUGE), floor: "trap", level: 5 });
  const saved: SavedBeat[] = [];
  let last = null;
  while (!face.outcome) {
    const o = ruleOfThumb.pick(face, last);
    saved.push({ before: face.clone(), order: o });
    last = face.runBeat(o);
  }
  const end = face.hash();
  const line = fightLesson(saved);
  check(line.startsWith("The report marks") && line === fightLesson(saved), "the after-fight line is not the same twice");
  check(face.hash() === end, "working out the after-fight line changed the fight");
  console.log(`\nafter-fight line, for example: ${line}`);
}
// 7. The spread: at each level, the issue saw against a unit of the level's posted class, on the floor the seed gives,
// with the machine left alone, the rule-of-thumb operator and the practised one. The Company's condition by class
// (EDGE in floors.ts) is set so that the rule of thumb wins about two in three at every level.
if (TN > 0 && !ONLY) {
  const LETTERS = "ABCDEFGHI";
  const KINDS: Fighter["kind"][] = ["saw", "hammer", "ram"];
  const player = engine.stock("saw", { id: "you-bot", name: "TIN OPENER", owner: "you" });
  console.log(`\nthe spread: ${TN} fights a level, issue saw, kit 2 and 2, refuge ${REFUGE}, floor by level and seed`);
  console.log("level class  alone  thumb  practised   by floor, practised (thumb)");
  const all = [0, 0, 0];
  let wide = 0;
  for (const level of LEVELS_SHOWN) {
    const grade = LETTERS[LEVEL_CLASS[level] ?? 0]!;
    const wins = [0, 0, 0];
    const by: Record<string, [number, number, number]> = {};
    for (let i = 0; i < TN; i++) {
      const seed = 9000 + level * 131 + i;
      const fk = floorFor(level, seed);
      const u = engine.company(KINDS[i % KINDS.length]!, grade as never, { id: "u1", name: "THE UNIT" });
      const row = (by[fk] ??= [0, 0, 0]);
      row[2]++;
      [sayNothing, ruleOfThumb, practised].forEach((op, k) => {
        const face = new Face({ seed, player, units: [u], tools: { weld: 2, fusee: 2 }, refuge: REFUGE, floor: fk, level });
        playOut(face, op);
        if (face.outcome?.win) {
          wins[k]!++;
          if (k === 2) row[0]++;
          if (k === 1) row[1]++;
        }
      });
    }
    wins.forEach((w, k) => (all[k]! += w));
    const floors = Object.entries(by).map(([k, v]) => `${k} ${pct(v[0], v[2]).trim()} (${pct(v[1], v[2]).trim()})`).join(", ");
    console.log(`${String(level).padStart(5)} ${grade.padStart(5)}  ${pct(wins[0]!, TN)}   ${pct(wins[1]!, TN)}   ${pct(wins[2]!, TN)}       ${floors}`);
    // Two in three, give or take what so few fights can tell apart.
    if (TN >= 30 && Math.abs(wins[1]! / TN - 2 / 3) > 0.2) wide++;
  }
  check(all[2]! >= all[1]! && all[1]! > all[0]!, "over the levels shown, skill does not order the operators: alone, rule of thumb, practised");
  check(wide === 0, `the rule of thumb is far from two faces in three at ${wide} level(s)`);
}
// 8. A neighbour's machine beside the player's (FaceConfig.mates): it is cast after the units, goes for the unit the
// lamp is on, replays exactly from the save, finishes a face the player's machine is out of, and makes a face easier
// than alone but not free. The bands: with a neighbour, the rule of thumb wins 76 to 84 in 100 and the machines left
// alone no more than 58, over the classes the first two horizons post (alone: 32 and 68 in the book's figures).
{
  const MKINDS: Fighter["kind"][] = ["hammer", "saw", "ram", "torch", "flipper", "crusher"].filter((k) => (engine.kinds as string[]).includes(k)) as Fighter["kind"][];
  const mateOf = (i: number): Fighter => engine.stock(MKINDS[i % MKINDS.length]!, { id: "mate-bot", name: "CRANK", owner: "r1" });
  // a. Cast, sides and replay: a face with a neighbour keeps its orders in the save and replays exactly.
  {
    const m = MATCHUPS[0]!;
    const cfg: FaceConfig = { seed: 7011, title: "Level 3, test", player: m.player, units: m.units, mates: [mateOf(0)], lamp: "stores", tools: { weld: 2, fusee: 2 }, level: 3 };
    const live = new Face(setupOf(cfg, "B"));
    check(live.ids.length === 3 && live.isUnit(1) && !live.isUnit(2) && live.mates().join() === "2" && live.units().join() === "1" && live.edges[2] === 1, "a neighbour's machine is cast after the units, on the player's side, at its own condition");
    const codes: string[] = []; let last = null;
    while (!live.outcome) { const o = ruleOfThumb.pick(live, last); last = live.runBeat(o); codes.push(orderCode(o)); }
    const again = replay(cfg, "B", codes);
    check(again.hash() === live.hash(), `a face with a neighbour replays exactly from its saved orders (${codes.length} orders)`);
    const half = replay(cfg, "B", codes.slice(0, 2));
    const settled = fightOn(cfg, "B", codes.slice(0, 2));
    check(settled.ordered === half.beats && settled.mateCondition?.length === 1, "a face with a neighbour, left after two orders, is settled from the save with the neighbour's condition reported");
    // The lamp's forecast is still what then happens.
    const f = new Face(setupOf(cfg, "B"));
    for (let i = 0; i < 3 && !f.outcome; i++) {
      const copy = f.clone();
      const fc = forecast(f, 2, "wait");
      copy.runBeat({ lamp: f.lamp, act: "wait" });
      f.runBeat({ lamp: f.lamp, act: "wait" });
      check(!!fc && f.hash() === copy.hash(), `with a neighbour, the lamp's copy and the fight parted on beat ${i + 1}`);
    }
    // The neighbour goes for the unit the lamp is on, else the nearest.
    const two = new Face({ seed: 7012, player: m.player, units: [unit("u1", "Trammer", "saw", 40), unit("u2", "Putter", "hammer", 40)], mates: [mateOf(1)], tools: { weld: 2, fusee: 2 }, refuge: "B" });
    two.aim = 2; const a2 = two.mateTarget(two.bot(3));
    two.aim = 1; const a1 = two.mateTarget(two.bot(3));
    two.aim = 0; const near = two.mateTarget(two.bot(3));
    const d = (i: number) => Math.hypot(two.bot(i).p.x - two.bot(3).p.x, two.bot(i).p.y - two.bot(3).p.y);
    check(a2 === two.ids[2] && a1 === two.ids[1] && near === two.ids[d(1) <= d(2) ? 1 : 2], "the neighbour's machine goes for the lamped unit, and with the lamp on no unit for the nearest");
    check(two.illegal({ lamp: 3, act: "press" }) === null && two.edges[1] === 1, "calls still go to the player's own machine; a plain fight is even");
  }
  // b. The player's machine out and the neighbour's finishing the face: won, said so, paid as won.
  {
    let found: ReturnType<Face["result"]> | null = null, words = "";
    for (let s = 0; s < 40 && !found; s++) {
      const f = new Face({ seed: 8100 + s, player: you("saw"), units: [unit("u1", "Putter", "hammer", 50)], mates: [engine.stock("saw", { id: "mate-bot", name: "CRANK", owner: "r1" })], tools: { weld: 2, fusee: 2 }, refuge: "B" });
      f.runBeat({ lamp: 1, act: "wait" });
      if (f.outcome) continue;
      const own = f.own; own.hp = 0; own.alive = false; own.eliminated = "destroyed";
      check(f.illegal({ lamp: 1, act: "press" }) !== null && f.illegal({ lamp: 1, act: "weld" }) !== null, "with the player's machine out, its calls and the weld gun are refused");
      playOut(f, ruleOfThumb);
      const r = f.result(["you-bot", "u1", "mate-bot"]);
      if (r.won) { found = r; words = resultWords(f).lines.join(" "); }
      else check(r.how === "lost" || r.how === "clock", `the player's side out: ${r.how}`);
    }
    check(!!found && found.condition === 0 && found.finishedBy === "CRANK" && (found.mateCondition?.[0] ?? 0) > 0 && found.beaten.includes("u1") && /CRANK finished the face/.test(words), `the player's machine out and the neighbour's finishing the face is won, and the card says whose machine finished it ("${words.slice(0, 120)}")`);
  }
  // c. The bands, by class, on the floor the seed gives.
  if (TN > 0 && !ONLY) {
    const LETTERS = "ABCDEFGHI";
    const KINDS: Fighter["kind"][] = ["saw", "hammer", "ram"];
    const player = engine.stock("saw", { id: "you-bot", name: "TIN OPENER", owner: "you" });
    const levels = [2, 3, 5, 6];
    console.log(`\nwith a neighbour: ${TN} fights a class, issue saw, kit 2 and 2, refuge ${REFUGE}, floor by level and seed, EDGE_MATE ${EDGE_MATE}`);
    console.log("level class   alone: none  thumb   with a neighbour: none  thumb   neighbour finished it");
    const tot = [0, 0, 0, 0]; let n = 0, finished = 0;
    for (const level of levels) {
      const grade = LETTERS[LEVEL_CLASS[level] ?? 0]!;
      const w = [0, 0, 0, 0];
      for (let i = 0; i < TN; i++) {
        const seed = 9000 + level * 131 + i;
        const fk = floorFor(level, seed);
        const u = engine.company(KINDS[i % KINDS.length]!, grade as never, { id: "u1", name: "THE UNIT" });
        [false, true].forEach((withMate, k) => [sayNothing, ruleOfThumb].forEach((op, j) => {
          const face = new Face({ seed, player, units: [u], ...(withMate ? { mates: [mateOf(i)] } : {}), tools: { weld: 2, fusee: 2 }, refuge: REFUGE, floor: fk, level });
          playOut(face, op);
          if (face.outcome?.win) { w[k * 2 + j]!++; if (withMate && !face.own.alive) finished++; }
        }));
      }
      w.forEach((x, k) => (tot[k]! += x)); n += TN;
      console.log(`${String(level).padStart(5)} ${grade.padStart(5)}   ${pct(w[0]!, TN)}  ${pct(w[1]!, TN)}                   ${pct(w[2]!, TN)}  ${pct(w[3]!, TN)}`);
    }
    console.log(`  all        ${pct(tot[0]!, n)}  ${pct(tot[1]!, n)}                   ${pct(tot[2]!, n)}  ${pct(tot[3]!, n)}   ${finished} faces won after the player's machine was out`);
    const thumb = tot[3]! / n, none = tot[2]! / n;
    if (TN >= 40) {
      check(thumb >= 0.76 && thumb <= 0.84, `with a neighbour the rule of thumb wins ${Math.round(thumb * 100)} in 100, outside 76 to 84`);
      check(none <= 0.58, `with a neighbour the machines left alone win ${Math.round(none * 100)} in 100, over 58`);
    }
    check(tot[3]! > tot[1]! && tot[2]! > tot[0]!, "a face with a neighbour is no easier than alone");
  }
  // d. Two units, as the descent posts them from Level 4 down (three faces in ten, each two classes under the level's
  // class), with EDGE_MATE_TWO in place of EDGE_MATE. The same bands. At EDGE_MATE the pair was nearly given away (89 in
  // 100 on the rule of thumb, 82 with no orders). Also where the lamp goes: the rule of thumb keeps it on the marked unit,
  // so the neighbour's machine goes for the unit the player's is marked on; with the lamp put on the other unit instead
  // (the two machines split) it should do no better.
  if (TN > 0 && !ONLY) {
    const LETTERS = "ABCDEFGHI";
    const KINDS: Fighter["kind"][] = ["saw", "hammer", "ram"];
    const player = engine.stock("saw", { id: "you-bot", name: "TIN OPENER", owner: "you" });
    const levels = [4, 5, 6, 8, 9];
    const split: Operator = {
      name: "lamp on the other",
      pick(face, last) {
        const o = ruleOfThumb.pick(face, last);
        const other = face.unitsAlive().find((i) => i !== face.markIndex());
        if (o.act === "fusee" || other === undefined) return o;
        const p: Order = { ...o, lamp: other };
        return face.illegal(p) ? o : p;
      },
    };
    console.log(`\ntwo units with a neighbour: ${TN} fights a class, two units two classes under the level's, EDGE_MATE_TWO ${EDGE_MATE_TWO}`);
    console.log("level class   alone: none  thumb   with a neighbour: none  thumb   lamp on the other unit");
    const tot = [0, 0, 0, 0, 0]; let n = 0;
    for (const level of levels) {
      const grade = LETTERS[Math.max(0, (LEVEL_CLASS[level] ?? 0) - 2)]!;
      const w = [0, 0, 0, 0, 0];
      for (let i = 0; i < TN; i++) {
        const seed = 9000 + level * 131 + i;
        const fk = floorFor(level, seed);
        const units = [engine.company(KINDS[i % 3]!, grade as never, { id: "u1", name: "THE UNIT" }), engine.company(KINDS[(i + 1 + Math.floor(i / 3)) % 3]!, grade as never, { id: "u2", name: "THE OTHER" })];
        const runs: [boolean, Operator][] = [[false, sayNothing], [false, ruleOfThumb], [true, sayNothing], [true, ruleOfThumb], [true, split]];
        runs.forEach(([withMate, op], k) => {
          const face = new Face({ seed, player, units, ...(withMate ? { mates: [mateOf(i)] } : {}), tools: { weld: 2, fusee: 2 }, refuge: REFUGE, floor: fk, level });
          playOut(face, op);
          if (face.outcome?.win) w[k]!++;
        });
      }
      w.forEach((x, k) => (tot[k]! += x)); n += TN;
      console.log(`${String(level).padStart(5)} ${(grade + grade).padStart(5)}   ${pct(w[0]!, TN)}  ${pct(w[1]!, TN)}                   ${pct(w[2]!, TN)}  ${pct(w[3]!, TN)}   ${pct(w[4]!, TN)}`);
    }
    console.log(`  all        ${pct(tot[0]!, n)}  ${pct(tot[1]!, n)}                   ${pct(tot[2]!, n)}  ${pct(tot[3]!, n)}   ${pct(tot[4]!, n)}`);
    const thumb = tot[3]! / n, none = tot[2]! / n;
    // At 60 a level (300 fights) one standard error is about 2.3 in 100: the bands are about two either side of 80.
    if (TN >= 40) {
      check(thumb >= 0.76 && thumb <= 0.84, `two units with a neighbour: the rule of thumb wins ${Math.round(thumb * 100)} in 100, outside 76 to 84`);
      check(none <= 0.58, `two units with a neighbour: the machines left alone win ${Math.round(none * 100)} in 100, over 58`);
      check(thumb - none >= 0.2, `two units with a neighbour: orders are worth only ${Math.round((thumb - none) * 100)} in 100`);
      check(tot[4]! / n <= thumb + 0.06, `two units with a neighbour: the lamp on the other unit wins ${Math.round((tot[4]! / n) * 100)} in 100, well over the rule of thumb's ${Math.round(thumb * 100)}`);
    }
    check(tot[3]! > tot[1]! && tot[2]! > tot[0]!, "two units: a face with a neighbour is no easier than alone");
  }
}
console.log(`\npooled: no orders ${pct(pooled.none, pooled.n).trim()}, rule of thumb ${pct(pooled.thumb, pooled.n).trim()} over ${pooled.n} fights each`);
check(pooled.n === 0 || pooled.thumb > pooled.none, "a simple operator did no better than no operator: orders do not matter");
console.log(failures ? `FAILED: ${failures}` : "ok");
process.exit(failures ? 1 : 0);
