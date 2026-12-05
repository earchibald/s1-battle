/**
 * Headless check of knock-on effects (works/systems/knockon): the mains and the weekly vote, the town counts, the
 * player's own firsts, strays, Head Office and the era card.
 *
 * Part A builds a World with the real systems list and emits the place events itself (insets, officials, strongrooms,
 * memos, throws) across an era, asserting the modifiers, notices and vote results. Its assertions are written to hold
 * whatever the other places' simulated residents do meanwhile.
 * Part B runs knock-on alone, so that the exact timetable of a stray's walk and of Head Office's marks can be asserted.
 *
 *   npx tsx scripts/works-knockon-check.ts [--seed N] [--only id,id]
 */
import { World, newWorld } from "../works/core/world";
import { EV, MOD } from "../works/core/keys";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type WorldState } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { MAINS, MAIN_IDS, MARK_AT, MARK_FROM, PARTY_NAME, settingDef, type KnockonState } from "../works/systems/knockon/model";
import {
  EV_TURN, canTurn, countRows, digest, docket, effective, giveTurn, liveRows, mainCause, setupDemo, strayRows, tally,
} from "../works/systems/knockon/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]!.split(",") : null;

let failures = 0, checks = 0;
const origError = console.error;
// Other places are mid-build: only errors that come out of knock-on's own files fail this check.
console.error = (...a: unknown[]) => {
  const text = a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : String(x))).join(" ");
  if (/systems\/knockon\/|of knockon failed/.test(text)) { failures++; origError(...a); }
};
function ok(cond: unknown, what: string): void {
  checks++;
  if (!cond) { failures++; origError(`  FAIL  ${what}`); }
}
function eq<T>(got: T, want: T, what: string): void { ok(got === want, `${what} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`); }
const slice = (st: WorldState) => st.places.knockon as KnockonState;
const mods = (st: WorldState, key: string) => st.mods.filter((m) => m.key === key);
const lastHooter = (st: WorldState, re: RegExp) => [...st.notices].reverse().find((n) => n.kind === "hooter" && re.test(n.text));

/** At any moment every main's modifiers are exactly those of the setting in force, under the main's cause. */
function mainsInvariant(ctx: Ctx, at: string): void {
  const st = ctx.state, s = slice(st);
  for (const id of MAIN_IDS) {
    const set = settingDef(id, effective(s.mains[id]))!, cause = mainCause(ctx, id);
    const want = set.cells.flatMap((c) => c.mods ?? []);
    for (const [key, value] of want) ok(st.mods.some((m) => m.key === key && m.value === value && m.cause === cause), `${at}: ${id} ${set.id} holds ${key}=${value}`);
    const mine = st.mods.filter((m) => m.cause.startsWith(`${MAINS[id].name} `));
    eq(mine.length, want.length, `${at}: ${id} holds no modifier from another setting`);
  }
}

/* ================================================================ Part A: the real systems list */
{
  console.log(`Part A: real systems${only ? ` (${only.join(",")})` : ""}, seed ${seed}`);
  const world = new World(newWorld(seed));
  world.use(only ? SYSTEMS.filter((x) => only.includes(x.id)) : SYSTEMS);
  const ctx = world.ctx, st = world.state, s = slice(st);
  const mainSets: { main: string; setting: string; shift: number }[] = [];
  const turns: unknown[] = [];
  ctx.on(EV.mainSet, (p) => mainSets.push({ main: p.main, setting: p.setting, shift: st.clock.shift }));
  ctx.on(EV_TURN, (p) => turns.push(p));
  const others = st.residents.filter((r) => !r.isPlayer);
  const A = others[5]!, B = others[8]!, C = others[11]!;
  const mate = others.find((r) => r.crewId === A.crewId && r.id !== A.id)!;

  // --- era start: the card and the Company's settings
  ok(s.card.length >= 2, "the era card has its lines");
  eq(MAIN_IDS.filter((id) => s.mains[id].third).length, 1, "the card gives one main a third setting");
  eq(ctx.mod(MOD.companyOutput), 2, "conveyor to the lines: Company lines make double");
  eq(ctx.mod(MOD.wellsOutput), 2, "pumps on the wells: the wells make double");
  ok(MAIN_IDS.every((id) => !s.mains[id].unlocked), "every main starts with the Company");
  ok(!canTurn(ctx).ok, "no turn to give while no main is open");
  ok(!docket(ctx).some((l) => /turn/i.test(l.text)), "no docket line for a turn yet");
  mainsInvariant(ctx, "era start");

  // --- an inset thrown for the first time: a free cage ride for three shifts, and the main's house opens
  const t0 = st.clock.shift;
  ctx.emit(EV.inset, { who: A.id, level: 3 });
  eq(st.counts["inset.3"]?.[0], A.id, "the inset is counted for the resident");
  const cage = mods(st, MOD.freeCage).find((m) => m.cause.includes(A.name));
  eq(cage?.value, 3, "free cage ride to Level 3");
  eq(cage?.untilShift, t0 + 3, "the free ride lasts three shifts");
  ok(cage?.cause.includes(A.name), "the modifier's cause names the resident");
  ok(s.mains.conveyor.unlocked, "the Level 3 inset opens the conveyor to the town");
  ok(lastHooter(st, /open to the town/)?.cause?.includes(A.name), "a hooter notice names whoever opened it");
  ok(canTurn(ctx).ok, "the player has a turn once a main is open");
  const turnLine = docket(ctx).find((l) => /turn on the mains is unspent/.test(l.text));
  ok(turnLine?.pay && turnLine.go?.place === "knockon", "the docket carries the unspent turn, with what it pays");
  ok(liveRows(ctx).some((r) => r.place === "deep" && /no charge/.test(r.what) && r.cause.includes(A.name)), "the screen has the free ride as a row with its cause");

  // --- the player's own firsts
  const p = st.player;
  let brass = p.brass, credits = p.credits, tape = p.punchTape, arts = p.articles.length;
  ctx.emit(EV.inset, { who: "you", level: 1 });
  eq(p.brass, brass + 1, "first inset pays 1 brass");
  ctx.emit(EV.inset, { who: "you", level: 1 });
  eq(p.brass, brass + 1, "the same inset does not pay twice");
  brass = p.brass; credits = p.credits;
  ctx.emit(EV.horizon, { who: "you", horizon: 1 });
  eq(p.brass, brass + 2, "first horizon pays 2 brass");
  ctx.emit(EV.official, { who: B.id, level: 2, name: "the Overman" });
  eq(p.articles.length, arts, "another resident's official pays the player nothing");
  const gang = mods(st, MOD.gangClass).find((m) => m.cause.includes(B.name));
  eq(gang?.value, -1, "an official beaten drops Company gangs a class");
  eq(gang?.untilShift, st.clock.shift + 3, "for three shifts");
  ok(lastHooter(st, /Overman/)?.text.includes(B.name), "the hooter names who beat him");
  ctx.emit(EV.official, { who: "you", level: 2, name: "the Overman" });
  eq(p.articles.length, arts + 1, "the player's first official pays his key");
  ctx.emit(EV.strongroom, { who: "you", dept: "Wages" });
  eq(p.punchTape, tape + 2, "first strongroom pays 2 punch tape");
  ok(mods(st, "offices.shelves.Wages").length === 1, "a strongroom opened puts the department's files on the shelves");
  credits = p.credits;
  ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 0, road: "test" });
  ctx.emit(EV.placed, { who: "you", crates: 2, schemeId: "test" });
  ok(p.credits >= credits + 20, "first run sold and first crates on the wall pay 10 cr each");
  credits = p.credits;
  ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 0, road: "test" });
  ok(s.firsts.filter((k) => k === "run").length === 1, "the first run is paid once");
  ok(st.notices.some((n) => /first-load allowance/.test(n.text)), "each payoff is said in the Shift Report");

  // --- three shifts on: the at-once effects lapse
  for (let i = 0; i < 3; i++) world.soundWhistle();
  ok(!st.mods.some((m) => m.key === MOD.freeCage && m.cause.includes(A.name)), "the free ride has lapsed");
  ok(!st.mods.some((m) => m.key === MOD.gangClass && m.cause.includes(B.name)), "the gangs are back at their class");
  ok(!s.effects.some((e) => e.until >= 0 && !e.held && e.until <= st.clock.shift), "lapsed effects leave the ledger");
  mainsInvariant(ctx, "after three shifts");

  // --- the weekly vote: one turn each, the town sends the conveyor to the gate
  ok(giveTurn(ctx, "you", "conveyor", "gate"), "the player gives a turn");
  ok(!giveTurn(ctx, "you", "conveyor", "lines"), "one turn a week");
  eq(turns.length, 1, "the turn is announced on knockon.turn");
  for (const r of others) giveTurn(ctx, r.id, "conveyor", "gate");
  while (st.clock.shift % SHIFTS_PER_WEEK !== SHIFTS_PER_WEEK - 1) world.soundWhistle();
  ok(!canTurn(ctx).ok, "the count is closed after Sunday 22.00");
  const sunday = tally(s, "conveyor");
  ok((sunday.gate ?? 0) > (sunday.lines ?? 0), "the count favours the gate");
  mainSets.length = 0;
  world.soundWhistle(); // Monday 06.00
  eq(s.mains.conveyor.voted, "gate", "Monday: the conveyor takes the winning setting");
  ok(mainSets.some((m) => m.main === "conveyor" && m.setting === "gate"), "EV.mainSet is emitted for it");
  if (!s.mains.conveyor.thrown && !s.mains.conveyor.order) {
    eq(ctx.mod(MOD.companyOutput), 0.5, "to the gate: Company lines make half");
    ok(mods(st, MOD.gangClass).some((m) => m.value === -1 && m.cause.startsWith("The stores conveyor to the gate")), "to the gate: gangs a class lower");
    ok(ctx.mod(MOD.storesHatch, 0) >= 1, "to the gate: the Stores hatch opens");
    ok(ctx.mod(MOD.lostProperty, 0) >= 1, "to the gate: Lost Property fills");
    eq(ctx.mod(MOD.cache), 0.5, "to the gate: caches thin");
  }
  ok(lastHooter(st, /Monday's count/), "a hooter gives Monday's count");
  eq(s.ambition.weeks, 1, "the turn counts toward six weeks");
  eq(s.ambition.won, 1, "and toward three on the winning side");
  eq(Object.keys(s.turns).filter((k) => s.turns[k]!.main).length <= others.length, true, "the count starts again");
  mainsInvariant(ctx, "Monday");

  // --- a throw by hand: the other setting at once for three shifts, one a crew a week
  const before = effective(s.mains.conveyor), tThrow = st.clock.shift;
  ctx.emit(EV.mainThrown, { who: A.id, main: "conveyor" });
  if (s.mains.conveyor.thrown?.by === A.id) {
    ok(effective(s.mains.conveyor) !== before, "a hand throw moves the main at once");
    eq(s.mains.conveyor.thrown.until, tThrow + 3, "for three shifts");
    ok(lastHooter(st, /thrown/)?.text.includes(A.name), "the hooter names the thrower");
    mainsInvariant(ctx, "thrown");
    const held = effective(s.mains.conveyor);
    ctx.emit(EV.mainThrown, { who: mate.id, main: "conveyor" });
    eq(effective(s.mains.conveyor), held, "a crew has one throw a week");
    for (let i = 0; i < 3; i++) world.soundWhistle();
    ok(!s.mains.conveyor.thrown || s.mains.conveyor.thrown.by !== A.id, "the throw lapses after three shifts");
    mainsInvariant(ctx, "after the throw");
  } else ok(false, "the throw was taken");

  // --- a mains order from the Offices holds a main for a week whatever the vote says
  const tOrder = st.clock.shift;
  ctx.emit(EV.memo, { who: C.id, kind: "mainsOrder", target: "pumps:levels" });
  eq(s.mains.pumps.order?.setting, "levels", "the order names the pumps and the levels");
  eq(s.mains.pumps.order?.until, tOrder + SHIFTS_PER_WEEK, "it holds for a week");
  if (!s.mains.pumps.thrown) {
    eq(ctx.mod(MOD.wellsOutput), 0.5, "on the levels: the wells make half");
    ok(ctx.mod(MOD.basementDry, 0) >= 1, "on the levels: the basement is dry");
    ok(ctx.mod(MOD.lowTide, 0) >= 1, "on the levels: low tide all week");
    ok(ctx.mod(MOD.secondExport, 0) >= 1, "on the levels: a second export order");
  }
  ok(lastHooter(st, /Mains order/)?.text.includes(C.name), "the order is posted with who stamped it");
  ctx.emit(EV.memo, { who: C.id, kind: "mainsOrder", target: { main: "dampers", setting: "town" } });
  eq(s.mains.dampers.order?.setting, "town", "an order may name its main as an object");
  mainsInvariant(ctx, "orders");

  // --- the count: a tenth of the town, then half
  ctx.emit(EV.inset, { who: A.id, level: 5 });
  ctx.emit(EV.inset, { who: B.id, level: 5 });
  const done5 = () => st.counts["inset.5"]?.length ?? 0;
  const tenth = Math.max(2, Math.ceil(st.residents.length / 10)), half = Math.ceil(st.residents.length / 2);
  let i = 0;
  while (done5() < tenth) ctx.emit(EV.inset, { who: others[i++]!.id, level: 5 });
  eq(ctx.mod("deep.express.L5", 0), 1, "a tenth of the town: the cage runs express to the level");
  while (done5() < half - 2) ctx.emit(EV.inset, { who: others[i++]!.id, level: 5 });
  const near = docket(ctx).find((l) => /Level 5 inset thrown/.test(l.text));
  ok(near?.pay && /Two more residents/.test(near.text), "the docket carries a count the town is two short of");
  const classBefore = ctx.mod("deep.class.L5", 0);
  while (done5() < half) ctx.emit(EV.inset, { who: others[i++]!.id, level: 5 });
  eq(ctx.mod("deep.class.L5", 0), classBefore - 1, "half the town: the level is given up, a class lower");
  const halfNotice = lastHooter(st, /half the town/);
  ok(halfNotice && halfNotice.text.includes(nameOfFirst(st, "inset.5")), "the notice names the first beside whoever made the number");
  ok(countRows(ctx).find((c) => c.deed === "inset.5")?.closed, "a finished count is marked closed");
  ok(st.register.some((e) => /Level 5 inset thrown: half the town/.test(e.what)), "the Register keeps the line");

  // --- the rest of the era and a week of the next, with the invariants at every whistle
  const total = SHIFTS_PER_ERA - st.clock.shift + SHIFTS_PER_WEEK;
  let unlockedAtEnd = 0;
  for (let n = 0; n < total; n++) {
    if (st.clock.shift === SHIFTS_PER_ERA - 1) unlockedAtEnd = MAIN_IDS.filter((id) => slice(st).mains[id].unlocked).length;
    world.soundWhistle();
    mainsInvariant(ctx, `shift ${st.clock.shift}`);
    docket(ctx); digest(ctx); liveRows(ctx); strayRows(ctx); countRows(ctx);
    if (n % SHIFTS_PER_WEEK === 0) eq(JSON.stringify(JSON.parse(JSON.stringify(slice(st)))), JSON.stringify(slice(st)), "the slice survives JSON");
  }
  const s2 = slice(st);
  ok(unlockedAtEnd >= 1, "mains were open at the end of the era");
  eq(s2.era, 2, "the Audit starts a new era's slice");
  ok(MAIN_IDS.every((id) => !s2.mains[id].unlocked || s2.mains[id].unlockedAt >= 0), "mains start again with the Company");
  ok(s2.card.length >= 2, "a new era card is drawn");
  ok(!st.mods.some((m) => /Level 5 inset/.test(m.cause)), "last era's lasting effects are cleared at the Audit");
  ok(JSON.stringify(slice(st)).length < 40_000, `the slice stays small (${JSON.stringify(slice(st)).length} bytes)`);
  console.log(`  ran to ${ctx.when()}; ${slice(st).effects.length} effects in force, ${st.strays.length} strays abroad, file ${slice(st).head.file}`);
}
function nameOfFirst(st: WorldState, deed: string): string { return st.residents.find((r) => r.id === st.counts[deed]?.[0])?.name ?? "?"; }

/* ================================================================ A woken stray whose waker's crew holds no line */
{
  const fresh = () => {
    const world = new World(newWorld(seed));
    world.use(SYSTEMS.filter((x) => x.id === "knockon"));
    for (const l of world.state.lines) l.holder = null;
    return world;
  };
  const wakeAt = (world: World, crewId: string) => {
    const st = world.state, who = crewId === st.player.crewId ? "you" : st.residents.find((r) => r.crewId === crewId)!.id;
    st.strays.push({ name: "SHORT WEIGHT", kind: "saw", grade: "C", wokenBy: crewId, level: 1, hoard: {}, bounty: 0 });
    world.ctx.emit(EV.strayWoken, { who, name: "SHORT WEIGHT", classLetter: "C", crewId });
    world.soundWhistle();
    return st.strays.find((x) => x.name === "SHORT WEIGHT")!;
  };
  // Nobody holds a line: it stands three shifts in the hall and goes back below, with a notice and no bounty left owing.
  {
    const world = fresh(), st = world.state;
    const z = wakeAt(world, st.player.crewId);
    ok(z.level === 0 && !z.lineId, "with no line held it waits at the pit top");
    ok(st.notices.some((n) => /SHORT WEIGHT/.test(n.text) && /three shifts/.test(n.text)), "a notice says it is waiting, and for how long");
    ok(strayRows(world.ctx).some((r) => /waiting in the hall/.test(JSON.stringify(r)) && /goes back below/.test(JSON.stringify(r))), "the screen says what it will do");
    world.soundWhistle(); world.soundWhistle();
    ok(st.strays.some((x) => x.name === "SHORT WEIGHT"), "it is still there after two shifts");
    world.soundWhistle();
    ok(!st.strays.some((x) => x.name === "SHORT WEIGHT"), "after three shifts with no line held it has gone back below");
    ok(st.notices.some((n) => /SHORT WEIGHT stood three shifts/.test(n.text) && /withdrawn/.test(n.text)), "a notice says so, and that the bounty is withdrawn");
    ok(!docket(world.ctx).some((l) => /SHORT WEIGHT/.test(l.text)), "and it is off the docket");
  }
  // Its waker's crew holds nothing but another crew does: three shifts, then the nearest held line.
  {
    const world = fresh(), st = world.state;
    st.lines[4]!.holder = "crew3"; st.lines[4]!.heldSince = 0;
    const z = wakeAt(world, st.player.crewId);
    ok(z.level === 0 && !z.lineId, "it waits for its waker's crew while another crew holds a line");
    world.soundWhistle(); world.soundWhistle();
    ok(!z.lineId, "and is still waiting after two shifts");
    world.soundWhistle();
    eq(z.lineId, st.lines[4]!.id, "after three shifts it dens beside the nearest line held");
    ok(lastHooter(st, /SHORT WEIGHT/) || st.notices.some((n) => /SHORT WEIGHT/.test(n.text) && /holds no line after three shifts/.test(n.text)), "and a notice says why it went there");
  }
  // The crew takes a line while it waits: it dens there at the next whistle.
  {
    const world = fresh(), st = world.state;
    const z = wakeAt(world, st.player.crewId);
    st.lines[2]!.holder = st.player.crewId; st.lines[2]!.heldSince = st.clock.shift;
    world.soundWhistle();
    eq(z.lineId, st.lines[2]!.id, "a line taken by its waker's crew while it waits is where it dens");
  }
}

/* ================================================================ Part B: knock-on alone, exact timetables */
{
  console.log("Part B: knock-on alone");
  const world = new World(newWorld(seed));
  world.use(SYSTEMS.filter((x) => x.id === "knockon"));
  const ctx = world.ctx, st = world.state, s = slice(st);
  const others = st.residents.filter((r) => !r.isPlayer);
  const A = others.find((r) => r.crewId === "crew2")!, mine = st.player.crewId;
  // Two crews hold lines: crew2 holds two (the leader), the player's crew one.
  st.lines[0]!.holder = "crew2"; st.lines[0]!.heldSince = 0;
  st.lines[1]!.holder = "crew2"; st.lines[1]!.heldSince = 0;
  st.lines[2]!.holder = mine; st.lines[2]!.heldSince = 0;

  // --- a stray: woken, a level a whistle, dens beside the waker's crew's line, pays whoever clears it
  st.strays.push({ name: "LAST ORDERS", kind: "hammer", grade: "F", wokenBy: "crew2", level: 3, hoard: {}, bounty: 0 });
  ctx.emit(EV.strayWoken, { who: A.id, name: "LAST ORDERS", classLetter: "F", crewId: "crew2" });
  const y = st.strays[0]!;
  ok(y.bounty > 0, "the Company posts a bounty");
  ok(st.notices.find((n) => /Bounty posted/.test(n.text))?.text.includes(A.name), "the bounty notice names who woke it");
  const b0 = y.bounty;
  world.soundWhistle(); eq(y.level, 2, "it climbs a level a whistle");
  world.soundWhistle(); eq(y.level, 1, "and another");
  world.soundWhistle(); eq(y.level, 0, "it reaches the lines");
  ok(y.lineId === st.lines[0]!.id || y.lineId === st.lines[1]!.id, "it dens beside a line of the crew that woke it");
  ok(lastHooter(st, /denned beside Line/), "a hooter says where it has denned");
  ok(liveRows(ctx).some((r) => r.place === "lines" && /takes half/.test(r.what) && r.cause.includes(A.name)), "the screen shows its effect on the line, and who woke it");
  world.soundWhistle();
  ok(y.bounty > b0, "the bounty rises while it is abroad");
  // A second stray woken by the player's crew dens on the player's crew's line and reaches the docket.
  st.strays.push({ name: "SHORT WEIGHT", kind: "saw", grade: "C", wokenBy: mine, level: 1, hoard: {}, bounty: 0 });
  ctx.emit(EV.strayWoken, { who: "you", name: "SHORT WEIGHT", classLetter: "C", crewId: mine });
  world.soundWhistle();
  const z = st.strays.find((x) => x.name === "SHORT WEIGHT")!;
  eq(z.lineId, st.lines[2]!.id, "a stray woken by your crew dens on your crew's line");
  const dl = docket(ctx).find((l) => /SHORT WEIGHT/.test(l.text));
  ok(dl?.pay && dl.go?.place === "lines", "the docket carries the stray on your line, with what clearing it pays");
  z.hoard = { plate: 6 };
  const cr = st.player.credits, plate = st.player.store.plate, bounty = z.bounty;
  ctx.emit(EV.strayCleared, { who: "you", name: "SHORT WEIGHT" });
  ok(!st.strays.some((x) => x.name === "SHORT WEIGHT"), "a cleared stray is gone");
  eq(st.player.credits, cr + bounty, "the bounty is paid");
  eq(st.player.store.plate, plate + 6, "with everything it had eaten");
  // A stray announced by event alone is put on the list at the next whistle.
  ctx.emit(EV.strayWoken, { who: A.id, name: "KNOCK OFF", classLetter: "E", crewId: "crew2", level: 5 });
  world.soundWhistle();
  ok(st.strays.some((x) => x.name === "KNOCK OFF" && x.level === 4), "a stray known only from its event still walks");

  // --- the shutters open: every stray walks, a ganger put off its line first
  ctx.emit(EV.lineTaken, { lineId: st.lines[3]!.id, crewId: "crew3", fromCrewId: null, who: others.find((r) => r.crewId === "crew3")!.id });
  eq(s.gangers.length, 1, "a line taken sends its ganger below");
  eq(ctx.mod(MOD.straysWalk, 0), 0, "shut shutters: no stray walks by itself");
  ctx.emit(EV.mainThrown, { who: "you", main: "shutters", setting: "open" });
  eq(ctx.mod(MOD.straysWalk, 0), 1, "open shutters: every stray walks");
  eq(ctx.mod(MOD.lineOutput), 1.25, "open shutters: every line makes a quarter more");
  eq(ctx.mod(MOD.deepClass, 0), 1, "open shutters: inhabitants a class higher");
  eq(ctx.mod(MOD.machinesRough), 2, "open shutters: machines leave their rounds twice as often");
  world.soundWhistle();
  ok(st.strays.some((x) => x.name === st.lines[3]!.gang.name && x.wokenBy === "crew3"), "the ganger walks toward the crew that put it off");
  for (let n = 0; n < 3; n++) world.soundWhistle();
  eq(ctx.mod(MOD.straysWalk, 0), 0, "the throw lapses and the shutters are shut again");
  eq(ctx.mod(MOD.lineOutput), 1, "and the lines are back to their output");

  // --- Head Office: three marks, one at a time, announced three shifts ahead, aimed at the leading crew
  const m1 = s.head.marks[0]!;
  eq(m1.state, "pending", "the file is below its first mark until deeds add to it");
  s.head.file = MARK_AT[0]!;
  world.soundWhistle();
  if (st.clock.shift < MARK_FROM[0]!) eq(m1.state, "pending", "no mark in week 1, however fast the file grows");
  while (m1.state === "pending" && st.clock.shift < MARK_FROM[0]! + 2) world.soundWhistle();
  eq(m1.state, "announced", "first mark: announced when the file reaches it");
  eq(m1.announcedAt, Math.max(MARK_FROM[0]!, m1.announcedAt), "not before week 2");
  eq(m1.crewId, "crew2", "aimed at the crew that holds the most lines");
  eq(m1.landsAt, m1.announcedAt + 3, "three shifts ahead");
  ok(lastHooter(st, /first mark/)?.text.includes("Branch"), "the hooter names the crew");
  ok(docket(ctx).every((l) => !/Head Office/.test(l.text)), "a mark aimed at another crew stays off your docket");
  while (st.clock.shift < m1.landsAt) world.soundWhistle();
  eq(m1.state, "live", "it lands on time");
  const party = st.strays.find((x) => x.name === PARTY_NAME)!;
  ok(party && party.level === 12 && party.wokenBy === "crew2", "the Inspector's party enters at No. 1 Gate bound for the leading crew");
  ok(Object.values(party.hoard).some((n) => (n ?? 0) > 0), "it carries sealed crates");
  s.head.file = MARK_AT[1]!;
  world.soundWhistle();
  eq(party.level, 11, "it walks up a level a shift");
  eq(s.head.marks[1]!.state, "pending", "Head Office answers one mark at a time");
  ctx.emit(EV.strayCleared, { who: A.id, name: PARTY_NAME });
  eq(m1.state, "done", "stopping the party closes the mark");
  ok(/Stopped by/.test(m1.outcome), "and says who stopped it");
  const m2 = s.head.marks[1]!;
  while (m2.state === "pending" && st.clock.shift < MARK_FROM[1]! + 2) world.soundWhistle();
  eq(m2.state, "announced", "second mark: announced next");
  ok(m2.announcedAt >= MARK_FROM[1]!, "not before week 4");
  while (st.clock.shift < m2.landsAt) world.soundWhistle();
  eq(m2.state, "live", "the reward is posted");
  ok(st.fixtures.some((f) => f.id === m2.fixtureId && f.by === "knockon"), "the Company's own claim is on the calendar");
  const cr2 = st.player.credits;
  ctx.emit(EV.lineTaken, { lineId: st.lines[1]!.id, crewId: mine, fromCrewId: "crew2", who: "you" });
  ok(st.player.credits >= cr2 + 80, "a line taken from the leading crew pays the reward");
  for (let n = 0; n < 4; n++) world.soundWhistle();
  ok(st.fixtures.find((f) => f.id === m2.fixtureId)?.result, "the claim is heard and its result filed");
  s.head.file = MARK_AT[2]!;
  for (let n = 0; n < SHIFTS_PER_WEEK; n++) world.soundWhistle();
  eq(m2.state, "done", "the reward is withdrawn after a week");
  const m3 = s.head.marks[2]!;
  ok(s.head.shuttersOpened, "the shutters were opened this era");
  while (m3.state === "pending" && st.clock.shift < MARK_FROM[2]! + 2) world.soundWhistle();
  ok(m3.state !== "pending", "third mark: reached, the shutters having been opened");
  eq(m3.landsAt, m3.announcedAt + 6, "announced two days ahead with the pumps on the wells");
  while (m3.state === "announced") world.soundWhistle();
  eq(m3.state, "live", "the order of march lands");
  ok(mods(st, MOD.gangClass).some((m) => /third mark/.test(m.cause) && m.value === 1), "gangs a class higher for a week");

  // --- the third mark needs the shutters: a fresh era with them shut never reaches it
  const w2 = new World(newWorld(seed + 1));
  w2.use(SYSTEMS.filter((x) => x.id === "knockon"));
  w2.state.lines[0]!.holder = "crew1";
  const k2 = slice(w2.state);
  k2.head.marks[0]!.state = "done"; k2.head.marks[1]!.state = "done"; k2.head.file = 99;
  for (let n = 0; n < 6; n++) w2.soundWhistle();
  eq(k2.head.marks[2]!.state, "pending", "shut shutters: the file cannot reach its third mark");

  // --- the demo state for a screenshot
  const w3 = new World(newWorld(seed));
  w3.use(SYSTEMS.filter((x) => x.id === "knockon"));
  for (let n = 0; n < 30; n++) w3.soundWhistle();
  setupDemo(w3.ctx);
  const k3 = slice(w3.state);
  eq(MAIN_IDS.filter((id) => k3.mains[id].unlocked).length, 2, "demo: two mains open");
  ok(MAIN_IDS.some((id) => Object.values(tally(k3, id)).some((n) => n > 0)), "demo: a count running");
  ok(liveRows(w3.ctx).filter((r) => !r.group.startsWith("main:")).length >= 3, "demo: three live effects beyond the mains");
  ok(w3.state.strays.some((x) => x.level > 0 && x.name !== PARTY_NAME), "demo: one stray climbing");
  ok(w3.state.strays.some((x) => x.level === 0 && x.lineId), "demo: one stray denned");
  eq(k3.head.marks[0]!.state, "live", "demo: one Head Office mark");
  console.log(digest(w3.ctx).map((l) => `  | ${l}`).join("\n"));
}

console.log(failures ? `FAILED: ${failures} of ${checks} checks` : `ok: ${checks} checks`);
process.exit(failures ? 1 : 0);
