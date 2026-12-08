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
import { FIRST_PAY, MAINS, MAIN_IDS, MARK2_REWARD, MARK_AT, MARK_FROM, PARTY_NAME, settingDef, type KnockonState } from "../works/systems/knockon/model";
import {
  EV_TURN, canTurn, countRows, digest, digestFolded, docket, effective, giveTurn, hatchRows, liveRows, mainCause, setupDemo, strayRows, tally,
} from "../works/systems/knockon/rules";
import { OLD_HANDS } from "../works/places/deep/data";

import { MARCH_FROM, VOTE_FROM, giveVote, leading, postAt, tally as resolutionTally, turnsGiven, type AuditState } from "../works/systems/audit/rules";
import { STAND_CHARGE, auditClaims, auditLine, canStand, standFor, type Slice as YardSlice } from "../works/places/lines/rules";
const wsDocket = (w: World) => w.docket().filter((l) => l.go?.place === "lines");

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]!.split(",") : null;
/** `--people 6`: how many houses are occupied (3, 6, 12 or 24). Every part plays a town of that size. */
const people = args.includes("--people") ? Number(args[args.indexOf("--people") + 1]) || 24 : 24;
const town = (s: number) => newWorld(s, "you", people);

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
  const world = new World(town(seed));
  world.use(only ? SYSTEMS.filter((x) => only.includes(x.id)) : SYSTEMS);
  const ctx = world.ctx, st = world.state, s = slice(st);
  const mainSets: { main: string; setting: string; shift: number }[] = [];
  const turns: unknown[] = [];
  ctx.on(EV.mainSet, (p) => mainSets.push({ main: p.main, setting: p.setting, shift: st.clock.shift }));
  ctx.on(EV_TURN, (p) => turns.push(p));
  const others = st.residents.filter((r) => !r.isPlayer);
  // A has a crew-mate where the town has one; B, C and D are the next residents round, whatever the town's size.
  const A = others.find((r) => others.some((m) => m.crewId === r.crewId && m.id !== r.id)) ?? others[0]!;
  const round = [...others.slice(others.indexOf(A) + 1), ...others.slice(0, others.indexOf(A))];
  const pick = (i: number) => round[i % Math.max(1, round.length)] ?? A;
  const B = pick(0), C = pick(1);
  const mate = others.find((r) => r.crewId === A.crewId && r.id !== A.id);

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
  // Keeper three: a resident's vote on a main is a "say" (company.md); "turn" is kept for the Offices' turn of three beats.
  const turnLine = docket(ctx).find((l) => /Give your say on .* it is not given yet this week/.test(l.text));
  ok(turnLine?.pay && turnLine.go?.place === "knockon", "the docket carries the say not yet given, with what it pays");
  ok(!/\bturns?\b/i.test(turnLine?.text ?? "turn"), "the docket says say, not turn");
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
  // The 2 punch tape are the Offices' to pay with the visit (scripts/works-offices-night-check.ts): knock-on pays none.
  eq(p.punchTape, tape, "first strongroom: knock-on pays no punch tape, the Offices do");
  ok(mods(st, "offices.shelves.Wages").length === 1, "a strongroom opened puts the department's files on the shelves");
  // A first run and first crates on the wall: in the resident's first era the Induction card pays them, once, and
  // knock-on records the firsts without paying them again. From Era 2 knock-on pays them (checked after the Audit below).
  const paidByKnockon = () => st.notices.filter((n) => /first-load allowance|against the Clerk's receipt/.test(n.text)).length;
  ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 0, road: "test" });
  ctx.emit(EV.placed, { who: "you", crates: 2, schemeId: "test" });
  ok(s.firsts.includes("run") && s.firsts.includes("wall"), "the first run and first crates on the wall are taken");
  eq(paidByKnockon(), 0, "in the first era knock-on does not pay what the Induction card pays");
  ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 0, road: "test" });
  ok(s.firsts.filter((k) => k === "run").length === 1, "the first run is taken once");

  // --- three shifts on: the at-once effects lapse
  for (let i = 0; i < 3; i++) world.soundWhistle();
  ok(!st.mods.some((m) => m.key === MOD.freeCage && m.cause.includes(A.name)), "the free ride has lapsed");
  ok(!st.mods.some((m) => m.key === MOD.gangClass && m.cause.includes(B.name)), "the gangs are back at their class");
  ok(!s.effects.some((e) => e.until >= 0 && !e.held && e.until <= st.clock.shift), "lapsed effects leave the ledger");
  mainsInvariant(ctx, "after three shifts");

  // --- the weekly vote: one turn each, the town sends the conveyor to the gate
  const gateBefore = tally(s, "conveyor").gate ?? 0;
  ok(giveTurn(ctx, "you", "conveyor", "gate"), "the player gives a say");
  // The verdict: a say given needed a second press on a second button and had not counted. One call is the press.
  eq(tally(s, "conveyor").gate, gateBefore + 1, "one press counts: the say is in the tally at once");
  ok(st.notices.some((n) => /Your say on the mains is given and counted/.test(n.text)), "the Shift Report says it is given and counted");
  ok(!giveTurn(ctx, "you", "conveyor", "lines"), "one say a week");
  eq(canTurn(ctx).why, "Your say this week is given.", "and the screen says why no second");
  eq(turns.length, 1, "the say is announced on knockon.turn");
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
    if (mate) {
      ctx.emit(EV.mainThrown, { who: mate.id, main: "conveyor" });
      eq(effective(s.mains.conveyor), held, "a crew has one throw a week");
    }
    for (let i = 0; i < 3; i++) world.soundWhistle();
    ok(!s.mains.conveyor.thrown || s.mains.conveyor.thrown.by !== A.id, "the throw lapses after three shifts");
    mainsInvariant(ctx, "after the throw");
  } else ok(false, "the throw was taken");

  // --- a mains order from the Offices: only for a main open to the town, and it is the stamper's one turn of the week
  const tOrder = st.clock.shift, D = pick(2) === C ? pick(3) : pick(2);
  ok(!s.mains.shutters.unlocked, "the shutters are still with the Company");
  ctx.emit(EV.memo, { who: C.id, kind: "mainsOrder", target: "shutters:open" });
  ok(!s.mains.shutters.order && ctx.mod(MOD.straysWalk, 0) === 0, "an order for a main the town has not opened is returned, and moves nothing");
  ok(st.notices.some((n) => /returned by the boiler house/.test(n.text) && n.text.includes(C.name)), "the board says it was returned, and why");
  ctx.emit(EV.inset, { who: D.id, level: 6 });
  ok(s.mains.pumps.unlocked, "the Level 6 inset opens the pumps to the town");
  delete s.turns[C.id];
  ctx.emit(EV.memo, { who: C.id, kind: "mainsOrder", target: "pumps:levels" });
  eq(s.mains.pumps.order?.setting, "levels", "the order names the pumps and the levels");
  eq(s.mains.pumps.order?.until, tOrder + 3, "it holds for three shifts, as a throw by hand does");
  eq(s.turns[C.id]?.main, "pumps", "the order is the stamper's turn in the week's count");
  eq(tally(s, "pumps").levels, Object.values(s.turns).filter((t) => t.main === "pumps" && t.setting === "levels").length, "and weighs one turn in the tally, no more");
  if (!s.mains.pumps.thrown) {
    eq(ctx.mod(MOD.wellsOutput), 0.5, "on the levels: the wells make half");
    ok(ctx.mod(MOD.basementDry, 0) >= 1, "on the levels: the basement is dry");
    ok(ctx.mod(MOD.lowTide, 0) >= 1, "on the levels: low tide all week");
    ok(ctx.mod(MOD.secondExport, 0) >= 1, "on the levels: a second export order");
  }
  ok(lastHooter(st, /Mains order/)?.text.includes(C.name), "the order is posted with who stamped it");
  ctx.emit(EV.memo, { who: C.id, kind: "mainsOrder", target: "conveyor:lines" });
  ok(s.mains.conveyor.order?.by !== C.id, "a second order from the same resident in the week is returned: one turn a week");
  delete s.turns[D.id];
  ctx.emit(EV.memo, { who: D.id, kind: "mainsOrder", target: { main: "conveyor", setting: "lines" } });
  eq(s.mains.conveyor.order?.setting, "lines", "an order may name its main as an object");
  mainsInvariant(ctx, "orders");

  // --- the count: a tenth of the town, then half, both of the lamps lit (the core counts them so, and so does the board)
  const classBefore = ctx.mod("deep.class.L5", 0);
  const lit = Math.max(1, ctx.lampsLit().length);
  const tenth = Math.max(2, Math.ceil(lit / 10)), half = Math.ceil(lit / 2);
  const row5 = () => countRows(ctx).find((c) => c.deed === "inset.5");
  ctx.emit(EV.inset, { who: A.id, level: 5 });
  eq(row5()?.tenth, tenth, `the board's tenth is of the ${lit} lamps lit`);
  eq(row5()?.half, half, `the board's half is of the ${lit} lamps lit`);
  ctx.emit(EV.inset, { who: B.id, level: 5 });
  const done5 = () => st.counts["inset.5"]?.length ?? 0;
  // Whoever is next to throw it: the understudies first, then the person, each counted once.
  const throwers = [...others.map((r) => r.id), "you"];
  let i = 0;
  const another = () => { while (i < throwers.length && st.counts["inset.5"]?.includes(throwers[i]!)) i++; if (i < throwers.length) ctx.emit(EV.inset, { who: throwers[i++]!, level: 5 }); };
  while (done5() < tenth && i < throwers.length) another();
  eq(ctx.mod("deep.express.L5", 0), 1, "a tenth of the town: the cage runs express to the level");
  while (done5() < half - 2 && i < throwers.length) another();
  const short = half - done5();
  if (short === 1 || short === 2) {
    const near = docket(ctx).find((l) => /Level 5 inset thrown/.test(l.text));
    ok(near?.pay && (short === 2 ? /Two more residents/ : /One more resident/).test(near.text), `the docket carries a count the town is ${short} short of`);
  }
  while (done5() < half && i < throwers.length) another();
  eq(ctx.mod("deep.class.L5", 0), classBefore - 1, "half the town: the level is given up, a class lower");
  const halfNotice = lastHooter(st, /half the town/);
  ok(halfNotice && halfNotice.text.includes(nameOfFirst(st, "inset.5")), "the notice names the first beside whoever made the number");
  ok(countRows(ctx).find((c) => c.deed === "inset.5")?.closed, "a finished count is marked closed");
  ok(st.register.some((e) => /Level 5 inset thrown: half the town/.test(e.what)), "the Register keeps the line");

  // --- the rest of the era and a week of the next, with the invariants at every whistle
  const total = SHIFTS_PER_ERA - st.clock.shift + SHIFTS_PER_WEEK;
  let unlockedAtEnd = 0;
  // A name is a person: every turn on the mains is a resident's of an occupied house, and an understudy gives one only
  // at a whistle it looks in. Turns given in a whistle are the ones in the count after it that were not there before.
  const ids = new Set(st.residents.map((r) => r.id));
  let strangers = 0, absent = 0, given = 0, weeksTurned = 0, weeksCounted = 0;
  const strayNames = () => Object.values(slice(st).strays).map((x) => x.who).filter(Boolean);
  for (let n = 0; n < total; n++) {
    if (st.clock.shift === SHIFTS_PER_ERA - 1) unlockedAtEnd = MAIN_IDS.filter((id) => slice(st).mains[id].unlocked).length;
    const before = new Set(Object.keys(slice(st).turns));
    if (st.clock.shift % SHIFTS_PER_WEEK === SHIFTS_PER_WEEK - 1 && MAIN_IDS.some((id) => slice(st).mains[id].unlocked)) {
      weeksCounted++; weeksTurned += Object.keys(slice(st).turns).filter((k) => k !== "you" && slice(st).turns[k]!.main).length;
    }
    world.soundWhistle();
    const monday = st.clock.shift % SHIFTS_PER_WEEK === 0;
    for (const who of Object.keys(slice(st).turns)) {
      if (!ids.has(who)) strangers++;
      if (who === "you" || (!monday && before.has(who))) continue;
      given++;
      if (!ctx.present(who)) absent++;
    }
    for (const who of strayNames()) if (!ids.has(who)) strangers++;
    for (const e of slice(st).effects) if (e.by && !ids.has(e.by)) strangers++;
    mainsInvariant(ctx, `shift ${st.clock.shift}`);
    docket(ctx); digest(ctx); liveRows(ctx); strayRows(ctx); countRows(ctx);
    if (n % SHIFTS_PER_WEEK === 0) eq(JSON.stringify(JSON.parse(JSON.stringify(slice(st)))), JSON.stringify(slice(st)), "the slice survives JSON");
  }
  const s2 = slice(st);
  // Keeper three: nothing knock-on printed this era calls a vote on a main a turn, and the board's face carries the mains
  // and strays only (R6: the counts, the hatches and Head Office's file are folded; their lines are in digestFolded).
  const turnSaid = st.notices.filter((n) => (n.place === "knockon" || /^(Monday's count|The count on|Your say)/.test(n.text)) && /\bturns?\b/i.test(n.text));
  ok(!turnSaid.length, `no knock-on notice calls a say a turn${turnSaid.length ? `: "${turnSaid[0]!.text.slice(0, 80)}"` : ""}`);
  const face = digest(ctx).join("\n"), back = digestFolded(ctx).join("\n");
  ok(!/^(COUNTS|HATCHES|HEAD OFFICE)/m.test(face) && /^HEAD OFFICE/m.test(back), "the board's face has no counts, hatches or Head Office lines; the folded rows have them");
  ok(/^MAINS/m.test(face), "the mains stay on the face");
  console.log(`  turns on the mains at ${people} people: ${given} given by understudies who looked in, about ${weeksCounted ? (weeksTurned / weeksCounted).toFixed(1) : "0"} of ${others.length} a week once a main was open`);
  ok(strangers === 0, `no turn, stray's waker or effect carries an id outside the town's residents (${strangers})`);
  ok(absent === 0, `an understudy gives a turn only at a whistle it looks in (${absent} by one who was away)`);
  ok(given > 0, "understudies who look in give turns of their own");
  ok(unlockedAtEnd >= 1, "mains were open at the end of the era");
  eq(s2.era, 2, "the Audit starts a new era's slice");
  ok(MAIN_IDS.every((id) => !s2.mains[id].unlocked || s2.mains[id].unlockedAt >= 0), "mains start again with the Company");
  ok(s2.card.length >= 2, "a new era card is drawn");
  ok(!st.mods.some((m) => /Level 5 inset/.test(m.cause)), "last era's lasting effects are cleared at the Audit");
  ok(JSON.stringify(slice(st)).length < 40_000, `the slice stays small (${JSON.stringify(slice(st)).length} bytes)`);
  {
    // Era 2: the Induction card is long signed off, and the era's first run is knock-on's to pay.
    const c2 = st.player.credits, paid0 = paidByKnockon();
    if (!s2.firsts.includes("run")) {
      ctx.emit(EV.runSold, { who: "you", good: "plate", crates: 4, credits: 0, road: "test" });
      eq(st.player.credits - c2, FIRST_PAY.run, `from Era 2 the era's first run pays its ${FIRST_PAY.run} cr allowance, a tenth of the old 100`);
      eq(paidByKnockon(), paid0 + 1, "and the Shift Report says so");
    }
  }
  console.log(`  ran to ${ctx.when()}; ${slice(st).effects.length} effects in force, ${st.strays.length} strays abroad, file ${slice(st).head.file}`);
}
function nameOfFirst(st: WorldState, deed: string): string { return st.residents.find((r) => r.id === st.counts[deed]?.[0])?.name ?? "?"; }

/* ================================================================ A woken stray whose waker's crew holds no line */
{
  const fresh = () => {
    const world = new World(town(seed));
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
    st.lines[4]!.holder = st.crews.find((c) => !c.isPlayers)!.id; st.lines[4]!.heldSince = 0;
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
  const world = new World(town(seed));
  world.use(SYSTEMS.filter((x) => x.id === "knockon"));
  const ctx = world.ctx, st = world.state, s = slice(st);
  const others = st.residents.filter((r) => !r.isPlayer);
  // Another crew than the player's (the leader below), and a third where the town has one.
  const lead = st.crews.filter((c) => !c.isPlayers)[st.crews.length > 2 ? 1 : 0]!.id;
  const third = st.crews.find((c) => !c.isPlayers && c.id !== lead)?.id ?? lead;
  const A = others.find((r) => r.crewId === lead)!, mine = st.player.crewId;
  // Two crews hold lines: the leader holds two, the player's crew one.
  st.lines[0]!.holder = lead; st.lines[0]!.heldSince = 0;
  st.lines[1]!.holder = lead; st.lines[1]!.heldSince = 0;
  st.lines[2]!.holder = mine; st.lines[2]!.heldSince = 0;

  // --- a stray: woken, a level a whistle, dens beside the waker's crew's line, pays whoever clears it
  st.strays.push({ name: "LAST ORDERS", kind: "hammer", grade: "F", wokenBy: lead, level: 3, hoard: {}, bounty: 0 });
  ctx.emit(EV.strayWoken, { who: A.id, name: "LAST ORDERS", classLetter: "F", crewId: lead });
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
  const bDen = y.bounty;
  world.soundWhistle();
  ok(y.bounty > b0, "the bounty rises while it is abroad");
  eq(y.bounty, bDen, "denned at its waker's own crew's line, its bounty stands still");
  st.strays.push({ name: "TEA LEAF", kind: "saw", grade: "C", wokenBy: lead, level: 0, lineId: st.lines[2]!.id, hoard: {}, bounty: 6 });
  world.soundWhistle(); world.soundWhistle();
  ok((st.strays.find((x) => x.name === "TEA LEAF")?.bounty ?? 0) > 6, "denned at another crew's line, its bounty rises");
  st.strays = st.strays.filter((x) => x.name !== "TEA LEAF");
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
  // An understudy who clears one is paid into its own purse and store, as the person is.
  st.strays.push({ name: "DOUBLE SHIFT", kind: "saw", grade: "C", wokenBy: lead, level: 0, lineId: st.lines[0]!.id, hoard: { cells: 4 }, bounty: 9 });
  const pa = ctx.purse(A.id), ca = ctx.held(A.id, "cells"), pc = st.player.credits;
  ctx.emit(EV.strayCleared, { who: A.id, name: "DOUBLE SHIFT" });
  ok(ctx.purse(A.id) === pa + 9 && ctx.held(A.id, "cells") === ca + 4 && st.player.credits === pc, "an understudy who clears a stray takes its bounty and hoard into its own purse and store, and the person nothing");
  // A stray announced by event alone is put on the list at the next whistle.
  ctx.emit(EV.strayWoken, { who: A.id, name: "KNOCK OFF", classLetter: "E", crewId: lead, level: 5 });
  world.soundWhistle();
  ok(st.strays.some((x) => x.name === "KNOCK OFF" && x.level === 4), "a stray known only from its event still walks");

  // --- the shutters open: every stray walks, a ganger put off its line first
  ctx.emit(EV.lineTaken, { lineId: st.lines[3]!.id, crewId: third, fromCrewId: null, who: others.find((r) => r.crewId === third)!.id });
  eq(s.gangers.length, 1, "a line taken sends its ganger below");
  eq(ctx.mod(MOD.straysWalk, 0), 0, "shut shutters: no stray walks by itself");
  ctx.emit(EV.mainThrown, { who: "you", main: "shutters", setting: "open" });
  eq(ctx.mod(MOD.straysWalk, 0), 1, "open shutters: every stray walks");
  eq(ctx.mod(MOD.lineOutput), 1.25, "open shutters: every line makes a quarter more");
  eq(ctx.mod(MOD.deepClass, 0), 1, "open shutters: inhabitants a class higher");
  eq(ctx.mod(MOD.machinesRough), 2, "open shutters: machines leave their rounds twice as often");
  world.soundWhistle();
  ok(st.strays.some((x) => x.name === st.lines[3]!.gang.name && x.wokenBy === third), "the ganger walks toward the crew that put it off");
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
  eq(m1.crewId, lead, "aimed at the crew that holds the most lines");
  eq(m1.landsAt, m1.announcedAt + 3, "three shifts ahead");
  ok(lastHooter(st, /first mark/)?.text.includes("Branch"), "the hooter names the crew");
  ok(docket(ctx).every((l) => !/Head Office/.test(l.text)), "a mark aimed at another crew stays off your docket");
  while (st.clock.shift < m1.landsAt) world.soundWhistle();
  eq(m1.state, "live", "it lands on time");
  const party = st.strays.find((x) => x.name === PARTY_NAME)!;
  ok(party && party.level === 12 && party.wokenBy === lead, "the Inspector's party enters at No. 1 Gate bound for the leading crew");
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
  const hf = st.fixtures.find((f) => f.id === m2.fixtureId);
  ok(!hf || (hf.b.owner !== "you" && (!hf.b.owner || st.residents.find((r) => r.id === hf.b.owner)?.crewId === m2.crewId)), "the line's keeper stands against Head Office's claim, never the person's machine without their press");
  const cr2 = st.player.credits;
  ctx.emit(EV.lineTaken, { lineId: st.lines[1]!.id, crewId: mine, fromCrewId: lead, who: "you" });
  ok(st.player.credits >= cr2 + MARK2_REWARD && MARK2_REWARD === 80, `a line taken from the leading crew pays the reward, at the Company's tenth (${MARK2_REWARD} cr)`);
  const taker = others.find((r) => r.crewId !== lead && r.crewId !== mine);
  if (taker) {
    const pt = ctx.purse(taker.id), cr3 = st.player.credits;
    ctx.emit(EV.lineTaken, { lineId: st.lines[0]!.id, crewId: taker.crewId, fromCrewId: lead, who: taker.id });
    ok(ctx.purse(taker.id) >= pt + MARK2_REWARD && st.player.credits === cr3, "an understudy who takes a line from the leading crew is paid the reward into its own purse");
  }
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
  const w2 = new World(town(seed + 1));
  w2.use(SYSTEMS.filter((x) => x.id === "knockon"));
  w2.state.lines[0]!.holder = "crew1";
  const k2 = slice(w2.state);
  k2.head.marks[0]!.state = "done"; k2.head.marks[1]!.state = "done"; k2.head.file = 99;
  for (let n = 0; n < 6; n++) w2.soundWhistle();
  eq(k2.head.marks[2]!.state, "pending", "shut shutters: the file cannot reach its third mark");

  // --- the demo state for a screenshot
  const w3 = new World(town(seed));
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

// --- the Audit: a whole era with every system, then the first week of the next
if (!only) {
  const wa = new World(town(seed));
  wa.use(SYSTEMS);
  const sa = wa.state, au = () => sa.places.audit as AuditState;
  const ids = sa.lines.map((l) => l.id).join(",");
  let weeks7 = 0, weeks8 = 0, toldDaily = 0, yardDocket = 0, standCards = 0, ownClaimShifts = 0;
  while (sa.clock.shift < SHIFTS_PER_ERA - 1) {
    wa.soundWhistle();
    const n = sa.clock.shift;
    if (n === MARCH_FROM - 1) ok(!au().posted, "the Audit is not posted before Monday of week 7");
    if (n === MARCH_FROM) {
      ok(au().posted, "the Audit is posted at Monday of week 7");
      ok(lastHooter(sa, /^The Audit is posted\. 42 whistles to the gates/), "a hooter line posts it with the countdown");
      ok(sa.notices.some((x) => x.shift === n && /Cleared at the gates: credits and crates\. Kept: tickets, kit, articles/.test(x.text)), "the standing notice says what is cleared and kept");
      eq(Object.values(au().goingIn).reduce((a, b) => a + b, 0), sa.lines.filter((l) => l.holder).length, "what each crew holds going in adds up to the lines held");
      ok(wa.docket().some((l) => l.from === "audit" && /whistles to the gates/.test(l.text)), "the docket carries the countdown");
    }
    if (n >= MARCH_FROM) {
      const fresh = sa.fixtures.filter((f) => f.by === "audit" && f.shift === n + 3).length;
      if (n < VOTE_FROM) weeks7 += fresh; else weeks8 += fresh;
      if (n % 3 === 0 && lastHooter(sa, /^The Audit, to every crew\. The town holds \d+ of 12 lines/)?.shift === n) toldDaily++;
      ok(sa.fixtures.every((f) => f.by !== "audit" || f.result || f.shift > n), `shift ${n}: every Company claim that is due has been heard`);
      eq(wa.ctx.mod(MOD.auditMarch, 0), 1, `shift ${n}: the march modifier is set for other places to read`);
      const open = sa.fixtures.filter((f) => f.by === "audit" && !f.result).length;
      eq(au().filed, au().held + au().lost + au().voided + open, `shift ${n}: claims filed are held, lost, void or still on the calendar`);
      // the town on one side: nothing stands in the yard against a line a crew holds
      const yardClaims = (sa.places.lines as YardSlice).claims;
      ok(yardClaims.every((c) => !sa.lines.find((l) => l.id === c.lineId)?.holder), `shift ${n}: no claim stands in the yard against a held line`);
      ok(sa.fixtures.every((f) => f.by !== "lines" || f.result || !sa.lines.find((l) => l.id === f.id.split(".")[1])?.holder), `shift ${n}: no hearing is posted against a held line`);
      // the yard writes these and signs them as the Audit's, which is where the docket looks for its first card in weeks 7 and 8
      const yardLines = wa.docket().filter((l) => l.from === "audit" && l.go?.place === "lines");
      const ownClaim = sa.fixtures.some((f) => f.by === "audit" && !f.result && sa.lines.find((l) => l.id === f.id.split(".")[1])?.holder === sa.player.crewId);
      if (ownClaim) ownClaimShifts++;
      if (yardLines.some((l) => /^(The Audit claims your crew's Line|Stand .+ for Branch \d+ at Line)/.test(l.text))) yardDocket++;
      if (yardLines.some((l) => l.span === "tonight" && l.mark && (l.charge ?? 0) > 0 && /^Stand /.test(l.text))) standCards++;
    }
    eq(sa.lines.map((l) => l.id).join(","), ids, `shift ${n}: the twelve lines are the same twelve`);
  }
  ok(weeks7 >= 10, `Company claims are filed in week 7 (${weeks7})`);
  ok(weeks8 >= 10, `Company claims are filed in week 8 (${weeks8})`);
  // Every shift with an Audit claim open on the crew's own line carries its card (how many there are depends on what the crew still holds).
  ok(yardDocket >= ownClaimShifts, `the yard's docket carries the Audit's claims on the crew's lines (${yardDocket} shifts with a card, ${ownClaimShifts} with a claim open, of 42)`);
  console.log(`  | the yard offered a stand for a neighbour's line, with its charge, on ${standCards} of 42 shifts`);
  const yardBoard = (sa.places.lines as YardSlice).board.filter((b) => b.id.startsWith("au"));
  ok(yardBoard.length >= 5, `the yard's results carry the Audit's slips, to be watched (${yardBoard.length} on the board)`);
  ok(yardBoard.every((b) => b.aCrew === "company" && b.kind === "hearing" && !!b.reason), "each slip names the Company as claimant and how the fight ended");
  eq(toldDaily, 14, "the town's crews are told together every morning of the two weeks");
  const heldAtEnd = sa.lines.filter((l) => l.holder).map((l) => l.id);
  ok(heldAtEnd.length >= 1 && heldAtEnd.length <= 8, `an unattended town holds some lines at the last whistle, not all (${heldAtEnd.length} of 12)`);
  // The resolution's turns are people's: one a resident at most, and never a name from an empty house. (Whether each
  // understudy gives one depends on its looking in, which the Audit decides.)
  const voters = Object.keys(au().votes), townIds = new Set(sa.residents.map((r) => r.id));
  ok(voters.length >= 1 && voters.length <= sa.residents.length - 1 && voters.every((v) => townIds.has(v) && v !== "you"), `the turns on the resolution are the town's residents', one each (${voters.length} of ${sa.residents.length - 1})`);
  eq(Object.values(resolutionTally(au())).reduce((a, b) => a + b, 0), turnsGiven(au()), "the turns on the three resolutions add up to the turns given");
  // the Board floor: whoever opens the Secretary's strongroom has read the drafts, and their turn counts double
  const trainBefore = resolutionTally(au()).train!;
  wa.ctx.emit(EV.strongroom, { who: "you", dept: "secretary" });
  ok(au().drafts.includes("you"), "opening the Secretary's strongroom is noted against the resolution");
  ok(giveVote(wa.ctx, "you", "train"), "the resident gives one turn");
  ok(!giveVote(wa.ctx, "you", "notice"), "and only one");
  eq(resolutionTally(au()).train, trainBefore + 2, "a turn given with the drafts read counts double");
  eq(Object.values(resolutionTally(au())).reduce((a, b) => a + b, 0), turnsGiven(au()), "and the count still adds up");
  const lead = leading(au()), era1 = sa.clock.era;
  wa.soundWhistle();
  eq(sa.clock.era, era1 + 1, "the era turns");
  const pic = au().pictures[au().pictures.length - 1];
  ok(pic && pic.era === era1, "the town's picture exists after the rollover");
  eq(pic?.held.map((l) => l.lineId).join(","), heldAtEnd.join(","), "the picture shows the lines as they stood at the gates");
  eq(pic?.residents.length, sa.residents.length, "every resident is in the picture by name");
  ok((pic?.residents.filter((r) => !/No deed entered/.test(r.deed)).length ?? 0) >= Math.min(6, Math.ceil(sa.residents.length / 4)), "residents have a best deed entered");
  ok(sa.register.some((e) => e.era === era1 && e.record && e.what === `Lines held at the gates, Era ${era1}` && e.who === `${heldAtEnd.length} of 12`), "the Register keeps the lines held at the gates");
  eq(sa.register.filter((e) => e.era === era1 && /^Held Line .* at the gates/.test(e.what)).length, heldAtEnd.length, "each line held is entered with its crew");
  eq(au().inForce?.id, lead.def.id, "the leading resolution is in force in the new era");
  eq(au().inForce?.passedIn, era1, "and names the era that passed it");
  ok(lastHooter(sa, /^Resolved by the town/), "the winner is announced on the hooter");
  ok(lastHooter(sa, /^Era 2 opens\. In force by the town's resolution: .*Carried over: tickets, kit, articles and what the town built\. Cleared: credits and crates\./), "the new era's first whistle says what carried over and what the resolution changed");
  eq(mods(sa, MOD.auditMarch).length, 0, "the Company's march is over in the new era");
  ok(wa.docket().some((l) => l.from === "audit" && /^Carried over from Era 1/.test(l.text)), "the first docket of the new era says what carried over");
  ok(wa.docket().some((l) => l.from === "audit" && /^In force by resolution of Era 1/.test(l.text)), "and what the resolution changed");
  eq(sa.fixtures.filter((f) => f.by === "audit").length, 0, "no Company claim is carried over the gates");
  eq(au().filed, 0, "the new era's Audit starts from nothing");
  if (au().inForce?.id === "train") ok(mods(sa, MOD.secondExport).some((m) => m.cause === `Resolution of Era ${era1}`), "train: the second export order is a modifier with its cause shown");
  if (au().inForce?.id === "notice") eq(postAt(wa.ctx), MARCH_FROM - SHIFTS_PER_WEEK, "notice: the Audit will be posted a week sooner");
  console.log(`  | the Audit: ${weeks7 + weeks8} claims, ${heldAtEnd.length} of 12 lines held at the gates, resolved: ${lead.def.name} (${lead.votes} of ${lead.of})`);

  // each resolution, forced, does what it says in era 2
  for (const id of ["train", "notice", "saturday"] as const) {
    const wr = new World(town(seed));
    wr.use(SYSTEMS.filter((x) => x.id === "audit"));
    const ar = wr.state.places.audit as AuditState;
    wr.state.clock.era = 2;
    ar.inForce = { id, passedIn: 1, votes: 12, of: 24 };
    wr.state.player.charge = 0;
    let satCharge = -1, satOutput = 1, sunOutput = 1;
    for (let n = 0; n < MARCH_FROM - SHIFTS_PER_WEEK; n++) {
      wr.soundWhistle();
      if (wr.state.clock.shift === 17) { satCharge = wr.state.player.charge; satOutput = wr.ctx.mod(MOD.lineOutput, 1); }
      if (wr.state.clock.shift === 18) sunOutput = wr.ctx.mod(MOD.lineOutput, 1);
      wr.state.player.charge = 0;
    }
    ok(Math.abs(satOutput - (id === "saturday" ? 4 / 3 : 1)) < 1e-9, `${id}: every held line's output on a Saturday is x${satOutput.toFixed(2)}`);
    eq(sunOutput, 1, `${id}: and back to the usual on Sunday`);
    if (id === "train") ok(wr.ctx.mod(MOD.secondExport, 0) >= 1, "train, in force: the town's second export order is on");
    else eq(wr.ctx.mod(MOD.secondExport, 0), 0, `${id}: no second export order`);
    eq(ar.posted, id === "notice", `${id}: the Audit ${id === "notice" ? "is" : "is not"} posted at Monday of week 6`);
    eq(satCharge, id === "saturday" ? 54 : 27, `${id}: charge drawn at Saturday 22.00`);
  }

  // a resident stands a machine for a neighbour's line: charge is spent once, the entry is theirs, and the yard files the slip
  const ws = new World(town(seed));
  ws.use(SYSTEMS);
  while (ws.state.clock.shift < MARCH_FROM + 2) ws.soundWhistle();
  const cs = ws.ctx, ss = ws.state, as = ss.places.audit as AuditState;
  // A claim whose entry is not yet sealed (the yard seals an Audit entry a whistle before it is heard).
  const claims = auditClaims(cs).filter((f) => { const l = auditLine(cs, f); return !!l?.holder && l.holder !== ss.player.crewId && f.shift - ss.clock.shift >= 2; });
  ok(claims.length > 0, "a Company claim stands against another crew's line");
  ss.player.charge = 20;
  // The yard lets a stand-in replace a keeper only where its form against the Audit's unit is the higher (neighbours.md).
  const target = claims.find((f) => canStand(cs, f, "bench").ok);
  if (!target) {
    const why = claims.map((f) => canStand(cs, f, "bench").why);
    // The yard now says "stands no worse" where the forms tie (its fix of "32% to your 32%").
    ok(why.every((w) => /stands (better|no worse)/.test(w)), `where no stand is open, it is because the neighbour's keeper stands better (${why.join("; ")})`);
    console.log(`  | no claim to stand for: ${why.length} neighbours' keepers stand better than the bench machine`);
  }
  if (target) {
    const line = auditLine(cs, target)!, crewId = line.holder!, bId = target.b.id;
    ok(canStand(cs, target, "bench").ok && canStand(cs, target, "bench").charge === STAND_CHARGE, `standing for a neighbour costs ${STAND_CHARGE} charge`);
    ok(!canStand(cs, target, "shed").ok, "an empty shed stands nobody");
    ok(standFor(cs, target.id, "bench").ok, "the resident stands the bench machine for it");
    eq(ss.player.charge, 20 - STAND_CHARGE, "the charge is spent");
    eq(target.b.owner, "you", "the entry on the calendar is the resident's machine");
    eq(target.b.id, bId, "under the fighter id the Tote priced");
    ok(standFor(cs, target.id, "bench").ok && ss.player.charge === 20 - STAND_CHARGE, "standing again costs nothing more");
    ok(wsDocket(ws).some((l) => new RegExp(`stands for .+ at Line ${line.id}`).test(l.text)), "the yard's docket says your machine stands there");
    const heldBefore = as.held, lostBefore = as.lost;
    while (!target.result && ss.clock.shift < SHIFTS_PER_ERA - 1) ws.soundWhistle();
    eq(as.stood.held + as.stood.lost, 1, "the Audit counts one claim stood for a neighbour");
    eq(as.held + as.lost - heldBefore - lostBefore >= 1, true, "and it was heard");
    const slip = (ss.places.lines as YardSlice).board.find((b) => b.id === target.id);
    ok(slip?.yours && slip.b.owner === "you" && slip.bCrew === crewId, "the yard files the slip under your crew, for the line's holder");
    eq(line.holder, target.result?.winner === target.a.id ? null : crewId, "the line stays with its crew if your machine won, and goes back to the Company if it lost");
    ok(ss.notices.some((x) => x.kind === "hooter" && new RegExp(`The Audit, Line ${line.id}: .*${ss.player.name}'s`).test(x.text)), "the result is on the hooter with the resident's name");
    ok(!(ss.places.lines as YardSlice).stands?.[target.id], "the stand is struck off once heard");
  }
}

// The old hands' hatches on the board: every one the Deep can open reads as a hatch and what it does, never its one
// sentence printed twice.
{
  const wh = new World(newWorld(1961)); wh.use(SYSTEMS);
  for (const h of OLD_HANDS) wh.ctx.emit(EV.oldHand, { who: "you", id: h.id });
  const rows = hatchRows(wh.ctx);
  const what = (x: { what: string }) => x.what.split(":").slice(1).join(":").trim() || x.what;
  ok(rows.length === OLD_HANDS.length && rows.every((x) => x.name !== what(x) && !what(x).startsWith(x.name) && what(x).length > 0),
    `every old hand's hatch row names the hatch once and says what it does (${rows.map((x) => `${x.name} | ${what(x)}`).join("; ")})`);
}

console.log(failures ? `FAILED: ${failures} of ${checks} checks` : `ok: ${checks} checks`);
process.exit(failures ? 1 : 0);
