/**
 * Headless check of the Company's Audit (works/systems/audit) and what it asks of a resident in weeks 7 and 8.
 *
 * Part A plays a whole era with every system and a resident who does what the Audit's card on tonight's docket says:
 * stands a machine for a neighbour's line, takes a line back from the Company, gives a say on the resolution. It asserts
 * that the claims are conserved and heard, that the town is on one side, that the yard lists the Company's claims, that
 * the Audit's card is a job to do on most whistles, that the Audit's word is the last on the hooter, and that the
 * picture at the gates is the town as it stood, with who stood for which line and the flag the shell opens it on.
 * Part B plays the same era twice unattended and asserts the two are the same to the byte.
 * Part C puts a fourth whistle on Saturdays in force and asserts that the simulated residents work it too.
 * Part D (keeper three, R3: the Audit builds to the gates) plays ten towns of 24 twice each, unattended and with a
 * resident who follows the docket, and prints the table: lines held at Monday of week 7, Thursday and Saturday of week 8
 * and at the gates, how many of the last three whistles changed the count, and the docket-following resident's town.
 * The ten towns run in worker processes beside parts A to C, so the whole check stays near a minute or two.
 * Part E: the faults of R7 and the slips and wants of R1 and R2, at the yard.
 *
 *   npx tsx scripts/works-audit-check.ts [--seed N] [--quick]       (--quick skips part D)
 *   npx tsx scripts/works-audit-check.ts --row N                     (one row of part D, as JSON: the workers' mode)
 */
import { spawn } from "node:child_process";
import { World, newWorld } from "../works/core/world";
import { EV, MOD } from "../works/core/keys";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type DocketLine } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { MARCH_FROM, PICTURE_FLAG, TUNE, VOTE_FROM, canVote, giveVote, leading, type AuditState } from "../works/systems/audit/rules";
import {
  auditClaims, auditLine, canFile, canStand, fileClaim, keeperOf, lineWants, mayCover, relieve, standFor, standForm, wantId, type Slice as YardSlice,
} from "../works/places/lines/rules";
import { assemble, auditJob } from "../works/systems/goals/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const rowSeed = args.includes("--row") ? Number(args[args.indexOf("--row") + 1]) : null;
const quick = args.includes("--quick");
/** The ten towns of part D. */
const SEEDS = [1961, 7, 42, 1234, 99, 2026, 5, 314, 808, 1066];
/** Monday 06.00 of week 7, Thursday 06.00 and Saturday 06.00 of week 8. */
const AT = { mon7: MARCH_FROM, thu8: VOTE_FROM + 9, sat8: VOTE_FROM + 15 };

let failures = 0, checks = 0, foreign = 0;
const origError = console.error;
// Other places are mid-build: only errors out of the Audit's own files, or the yard's Audit section, fail this check.
console.error = (...a: unknown[]) => {
  const text = a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : String(x))).join(" ");
  if (/systems\/audit\/|of audit failed/.test(text)) { failures++; origError(...a); } else foreign++;
};
function ok(cond: unknown, what: string): void {
  checks++;
  if (!cond) { failures++; origError(`  FAIL  ${what}`); }
}
function eq<T>(got: T, want: T, what: string): void { ok(got === want, `${what} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`); }

const fromOf = (l: DocketLine) => (l as { from?: string }).from;
type Job = "own" | "stand" | "stood" | "retake" | "turn" | "count" | "none";
function classify(text: string | undefined): Job {
  if (text === undefined) return "none";
  if (/^The Audit claims your crew's Line/.test(text)) return "own";
  if (/^Stand .+ for .+ at Line/.test(text)) return "stand";
  if (/ stands for .+ at Line /.test(text)) return "stood";
  if (/^Take Line \S+ back for the town/.test(text)) return "retake";
  if (/Your (say|turn) is unspent/.test(text)) return "turn";
  return "count";
}
const AUDIT_HOOT = /^(The Audit|The Company has filed against your crew|The last whistle of Era|Era \d+ opens)/;

/* ------------------------------------------------------------------ one era, unattended or following the docket */

interface Play {
  seed: number; follow: boolean; goingIn: number; held: number[]; gates: number; last3: number;
  jobs: Record<Job, number>; stands: number; retakes: number; relieved: number; w: World;
}
/**
 * Play an era to its last whistle (the gates not yet shut). A follower does what the Audit's card says at every whistle
 * of the march. `asserts` runs part A's checks at each whistle (for the seed under test only).
 */
function play(s: number, follow: boolean, asserts = false): Play {
  const w = new World(newWorld(s));
  w.use(SYSTEMS);
  const ctx = w.ctx, st = w.state, au = () => st.places.audit as AuditState, yard = () => st.places.lines as YardSlice;
  const jobs: Record<Job, number> = { own: 0, stand: 0, stood: 0, retake: 0, turn: 0, count: 0, none: 0 };
  const held: number[] = [];
  let stands = 0, retakes = 0, relieved = 0, firstCard = 0, lastWord = 0, listed = 0, generic = 0, goingIn = -1;
  while (st.clock.shift < SHIFTS_PER_ERA - 1) {
    w.soundWhistle();
    const n = st.clock.shift;
    held[n] = st.lines.filter((l) => l.holder).length;
    if (asserts && n === MARCH_FROM - 1) ok(!au().posted && ctx.mod(MOD.auditMarch, 0) === 0, "nothing is posted and nobody marches before Monday of week 7");
    if (n < MARCH_FROM) continue;
    if (n === MARCH_FROM) goingIn = held[n - 1] ?? held[n]!;
    if (asserts) {
      // The claims: every one due is heard, and every one filed is held, lost, void or still on the calendar.
      const open = st.fixtures.filter((f) => f.by === "audit" && !f.result);
      ok(open.every((f) => f.shift > n), `shift ${n}: every Company claim that is due has been heard`);
      eq(au().filed, au().held + au().lost + au().voided + open.length, `shift ${n}: claims filed are held, lost, void or on the calendar`);
      eq(ctx.mod(MOD.auditMarch, 0), 1, `shift ${n}: the march is set for the town and the yard to read`);
      // The town on one side: no claim between crews stands, and none can be filed.
      ok(yard().claims.every((c) => !st.lines.find((l) => l.id === c.lineId)?.holder), `shift ${n}: no claim in the yard stands against a held line`);
      const other = st.lines.find((l) => l.holder && l.holder !== st.player.crewId);
      if (other) ok(/No claims between crews/.test(canFile(ctx, other).why), `shift ${n}: the resident cannot file against another crew's line`);
      // The yard lists the Company's claims as the Audit posted them.
      if (auditClaims(ctx).map((f) => f.id).sort().join() === open.map((f) => f.id).sort().join()) listed++;
      // The Audit's word is the last on the hooter: no other system's hooter line follows it within the whistle.
      const hoot = st.notices.filter((x) => x.shift === n && x.kind === "hooter");
      const first = hoot.findIndex((x) => AUDIT_HOOT.test(x.text));
      if (first < 0 || hoot.slice(first).every((x) => AUDIT_HOOT.test(x.text))) lastWord++;
      else origError(`  note  shift ${n}: after the Audit's word: ${hoot.slice(first).filter((x) => !AUDIT_HOOT.test(x.text)).map((x) => x.text.slice(0, 60)).join(" | ")}`);
      if (n >= VOTE_FROM - 1 && n < VOTE_FROM) ok(!canVote(ctx).ok, "the resolution is not open in week 7");
    }
    if (!follow) continue;
    // This resident did nothing for six weeks; one who worked them comes to the Audit with far more than 3,000 cr.
    if (n === MARCH_FROM) st.player.credits = Math.max(st.player.credits, 3000);
    // The one card the docket prints above the day sheet in weeks 7 and 8 is the Audit's most urgent job.
    const docket = w.docket();
    const card = auditJob(assemble(ctx, docket, null));
    if (card && fromOf(card) === "audit") firstCard++;
    const job = classify(card?.text);
    jobs[job]++;
    if (process.env.AUDIT_TRACE) origError(`  trace ${n}: ${job} held ${held[n]} (yours ${st.lines.filter((l) => l.holder === st.player.crewId).length}) charge ${st.player.charge}: ${card?.text.slice(0, 100)}`);
    // In the march a claim on a Company line is offered once, as the Audit's: taking it back for the town.
    if (docket.some((l) => fromOf(l) !== "audit" && l.go?.place === "lines" && /a claim costs/.test(l.text))) generic++;
    // The resident does what the card says.
    const lineId = card?.text.match(/at Line (\S+?)[,.]|^Take Line (\S+) back/)?.slice(1).find(Boolean);
    if (job === "stand" && lineId) {
      const fx = auditClaims(ctx).find((f) => auditLine(ctx, f)?.id === lineId);
      if (fx) {
        const before = st.player.charge, form = standForm(ctx, fx, auditLine(ctx, fx)!);
        if (asserts) ok(Math.round(form.yours * 100) > Math.round(form.theirs * 100), `shift ${n}: the card offers a stand only where the resident's form is strictly the better (${Math.round(form.yours * 100)} to ${Math.round(form.theirs * 100)})`);
        if (standFor(ctx, fx.id, form.machine).ok) { stands++; if (asserts) eq(st.player.charge, before - (card!.charge ?? 0), `shift ${n}: the stand costs the charge the card says`); }
      }
    }
    if (job === "retake" && lineId) {
      const line = st.lines.find((l) => l.id === lineId)!;
      if (asserts) ok(!line.holder, `shift ${n}: the line offered to take back is the Company's (${lineId})`);
      const before = st.player.charge;
      if (fileClaim(ctx, lineId).ok) { retakes++; if (asserts) eq(st.player.charge, before - (card!.charge ?? 0), `shift ${n}: the claim costs the charge the card says`); }
    }
    // On a crew line kept by a mate's machine, the card may say the resident's own does better: they put it in.
    const ownId = card?.text.match(/^The Audit claims your crew's Line (\S+?),/)?.[1];
    if (job === "own" && ownId && /(put it in its place|stand it for this claim)$/.test(card!.text)) {
      const fx = auditClaims(ctx).find((f) => auditLine(ctx, f)?.id === ownId);
      if (fx && standFor(ctx, fx.id).ok) { relieved++; if (asserts) eq(fx.b.owner, "you", `shift ${n}: the resident's machine stands for the crew's line`); }
    }
    if (job === "turn") { const given = giveVote(ctx, "you", leading(au()).def.id); if (asserts) ok(given, `shift ${n}: the resident gives a say from the card`); }
  }
  if (asserts) {
    const marchN = SHIFTS_PER_ERA - 1 - MARCH_FROM + 1;
    eq(listed, marchN, "the yard lists every Company claim on the calendar, and only those");
    eq(lastWord, marchN, "the Audit's hooter lines are the last of every whistle");
    if (follow) {
      eq(firstCard, marchN, "every whistle of weeks 7 and 8 the docket's card is the Audit's");
      eq(generic, 0, "the yard offers no claim of its own in the march: a Company line is offered as the Audit's");
    }
  }
  const E = SHIFTS_PER_ERA;
  let last3 = 0;
  for (const x of [E - 3, E - 2, E - 1]) if (held[x] !== held[x - 1]) last3++;
  return { seed: s, follow, goingIn, held, gates: held[E - 1]!, last3, jobs, stands, retakes, relieved, w };
}
interface Row { seed: number; salt: number; goingIn: number; mon7: number; thu8: number; sat8: number; gates: number; last3: number; follow: number; followLast3: number; acts: number }
function row(s: number, u?: Play, f?: Play): Row {
  u ??= play(s, false); f ??= play(s, true);
  return { seed: s, salt: TUNE.salt, goingIn: u.goingIn, mon7: u.held[AT.mon7]!, thu8: u.held[AT.thu8]!, sat8: u.held[AT.sat8]!, gates: u.gates, last3: u.last3, follow: f.gates, followLast3: f.last3, acts: f.stands + f.retakes + f.relieved };
}
/**
 * Part D plays the ten towns twice: as drawn, and with every Audit fight drawn afresh (`TUNE.salt`, which renames the
 * Audit's fixtures so the Tote seeds them anew). The town and its keepers are the same; only the dice differ. A march
 * that holds the ruling by its rules, not by one lucky draw, holds it in both passes.
 */
// Keeper four: ten draws of every town, not two. With the R9 wage the two fixed salts gave 17 of 20 in the band while
// salts 2 to 9 gave 75 of 80, each miss in a different town and salt (2026 at 0 and then 8, 5 at 9 and then 1, 99 at 1
// twice): a draw, not a rule. The rate is read over a hundred draws, at 9 in 10 as before. Two salts are printed.
const SALTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const SHOWN = [0, 1];

/* ------------------------------------------------------------------ a worker: one row of part D */
if (rowSeed !== null) {
  TUNE.salt = args.includes("--salt") ? Number(args[args.indexOf("--salt") + 1]) || 0 : 0;
  process.stdout.write(`ROW ${JSON.stringify(row(rowSeed))}\n`);
  process.exit(0);
}

// Part D's other towns start now, each in its own process, at most twelve at a time, and are read at the end.
const queue = quick ? [] : SALTS.flatMap((salt) => SEEDS.filter((s) => s !== seed || salt !== 0).map((s) => ({ s, salt })));
const runRow = (j: { s: number; salt: number }) => new Promise<Row | null>((resolve) => {
  const p = spawn(process.execPath, [...process.execArgv, process.argv[1]!, "--row", String(j.s), "--salt", String(j.salt)], { stdio: ["ignore", "pipe", "ignore"] });
  let out = "";
  p.stdout.on("data", (d) => { out += String(d); });
  p.on("close", () => { const m = out.match(/^ROW (.*)$/m); resolve(m ? (JSON.parse(m[1]!) as Row) : null); });
});
const done: (Row | null)[] = [];
let next = 0;
const workers: Promise<void>[] = Array.from({ length: Math.min(12, queue.length) }, async () => { while (next < queue.length) done.push(await runRow(queue[next++]!)); });

/* ------------------------------------------------------------------ A: an era, with a resident who follows the card */
const A = play(seed, true, true);
{
  const { w, jobs, stands, retakes, relieved } = A, st = w.state, ctx = w.ctx, au = () => st.places.audit as AuditState;
  const marchN = SHIFTS_PER_ERA - 1 - MARCH_FROM + 1;
  const doing = marchN - jobs.count - jobs.none - jobs.stood;
  // 60%, as before neighbours.md; lines3 lowered it to half, lines4 found the free claim missing and built it. Keeper two
  // left seed 1961 at 23 of 42 after wave four's purses. Keeper three (yard5) read the whistles with AUDIT_TRACE: the
  // card fell to the count wherever the crew held nothing, no keeper stood worse than the stock machine, and every line
  // the Audit had taken waited a week for its hearing, so there was nothing to take back. That was a rule missing, not a
  // number: a line the Audit took now answers a claim at any whistle in the march (lines/rules.ts, heardDaily), and the
  // card is a job at most whistles again. The bar goes back to 60%.
  ok(doing >= Math.ceil(marchN * 0.6), `the Audit's card is a job to do on 60 in 100 whistles or more on this seed, not the count (${doing} of ${marchN}: ${JSON.stringify(jobs)})`);
  ok(jobs.turn >= 1 && !!au().votes.you, "the resident's say on the resolution came from the card");
  ok(stands + retakes >= 3, `the resident stood for neighbours or took lines back (${stands} stands, ${retakes} claims)`);

  const a = au(), heldAtEnd = st.lines.filter((l) => l.holder).map((l) => l.id);
  const fig = { goingIn: A.goingIn, out: heldAtEnd.length, filed: a.filed, held: a.held, lost: a.lost, stood: `${a.stood.held}/${a.stood.held + a.stood.lost}` };
  const credits = st.player.credits, heard = a.held + a.lost;
  w.soundWhistle();
  const pic = (st.places.audit as AuditState).pictures.at(-1);
  eq(pic?.held.map((l) => l.lineId).join(), heldAtEnd.join(), "the picture at the gates shows the lines as they stood");
  eq(pic?.claims.filed, fig.filed, "and the Company's claims as filed");
  eq(st.flags[PICTURE_FLAG], 1, "the gates set the flag the shell opens the picture on, to the era just closed");
  eq(pic?.lines?.length, 12, "the picture has every line");
  ok(pic?.lines?.filter((l) => l.crewId).map((l) => l.lineId).sort().join() === [...heldAtEnd].sort().join(), "its lines held are the lines held at the gates");
  const stoodClaims = (pic?.lines ?? []).reduce((x, l) => x + l.stood.reduce((y, e) => y + e.held + e.lost, 0), 0);
  ok(stoodClaims >= heard - 2 && stoodClaims <= heard, `the picture says who stood at every claim heard (${stoodClaims} of ${heard}; a line nobody kept is walked over)`);
  ok(!pic?.lines?.some((l) => l.crewId && l.crewId === st.player.crewId) || pic!.lines![0]!.crewId === st.player.crewId, "the resident's crew's lines come first");
  eq(pic?.residents[0]?.name, st.player.name, "the resident's own line is first among the residents");
  eq(pic?.you?.credits, credits, "the picture says what the gates cancelled from the resident's purse");
  ok(pic?.monument !== undefined, "the picture reads the monument (or says the town keeps none)");
  eq(st.fixtures.filter((f) => f.by === "audit").length, 0, "no Company claim is carried over the gates");
  eq(ctx.mod(MOD.auditMarch, 0), 0, "the march is over in the new era");
  ok(w.docket().some((l) => l.from === "audit" && /^The town's picture of Era 1/.test(l.text) && l.go?.place === "lines" && l.go.sub === "picture"), "in Era 2 a docket line opens the town's picture of Era 1 at the yard");
  console.log(`  | seed ${seed}, a resident on the Audit's card: ${JSON.stringify(fig)}; cards ${JSON.stringify(jobs)}; ${stands} stands, ${retakes} claims, ${relieved} crew lines kept with the resident's own machine`);
}

/* ------------------------------------------------------------------ B: determinism */
const U = play(seed, false);
{
  const two = play(seed, false);
  eq(JSON.stringify(two.w.state.places.audit), JSON.stringify(U.w.state.places.audit), "the same town plays the same Audit twice");
  eq(JSON.stringify(two.w.state.lines), JSON.stringify(U.w.state.lines), "and stands on the same lines");
  ok(U.gates >= 1 && U.gates < U.goingIn, `an unattended town keeps some of its lines, not all (${U.goingIn} in, ${U.gates} out)`);
}

/* ------------------------------------------------------------------ C: a fourth whistle on Saturdays */
{
  // Era 2 with the fourth whistle in force, six weeks in three towns. Before each Saturday 22.00 the town is copied, and
  // the copy sounds the same whistle with the resolution struck out: the difference is the fourth whistle's work alone.
  const yardOnly = SYSTEMS.filter((x) => x.id === "lines" || x.id === "audit");
  const simClaims = (w: World) => (w.state.places.lines as YardSlice).claims.filter((c) => c.crewId !== "company" && c.who !== "you").map((c) => c.id);
  let weeks = 0, modAt22 = 0, townSecond = 0, superset = 0, withIt = 0, without = 0;
  for (const t of [seed, seed + 1, seed + 2]) {
    const w = new World(newWorld(t));
    w.use(SYSTEMS);
    w.state.clock.era = 2;
    (w.state.places.audit as AuditState).inForce = { id: "saturday", passedIn: 1, votes: 12, of: 24 };
    while (w.state.clock.shift < 6 * SHIFTS_PER_WEEK - 1) {
      const n = w.state.clock.shift + 1;
      if (w.ctx.day(n) === 5 && w.ctx.whistle(n) === 2) {
        const pair = ["on", "off"].map((k) => {
          const st = JSON.parse(JSON.stringify(w.state)) as typeof w.state;
          if (k === "off") { st.mods = st.mods.filter((m) => m.key !== MOD.fourthWhistle); (st.places.audit as AuditState).inForce = null; }
          const c = new World(st).use(yardOnly), before = new Set(simClaims(c));
          c.soundWhistle();
          return simClaims(c).filter((id) => !before.has(id));
        });
        if (pair[1]!.every((id) => pair[0]!.includes(id))) superset++;
        withIt += pair[0]!.length; without += pair[1]!.length;
      }
      w.soundWhistle();
      if (w.ctx.day() === 5 && w.ctx.whistle() === 2) {
        weeks++;
        if (w.ctx.mod(MOD.fourthWhistle, 0) >= 1) modAt22++;
        if (w.state.notices.some((x) => x.shift === n && /The fourth whistle, Saturday\. The town's residents work (a second turn|the wall and the sidings a second time)/.test(x.text))) townSecond++;
      }
    }
  }
  eq(modAt22, weeks, "a fourth whistle: the modifier stands at every Saturday 22.00");
  eq(townSecond, weeks, "the town's residents work a second turn at the wall and the sidings each Saturday");
  eq(superset, weeks, "the crews' keepers file at the fourth whistle every claim they would have filed without it");
  ok(withIt > without, `and look at the board a second time (${withIt} claims filed at ${weeks} Saturday nights, ${without} without the resolution)`);
  console.log(`  | fourth whistle, ${weeks} Saturdays in three towns: the simulated keepers filed ${withIt} claims at Saturday 22.00, against ${without} at the same whistles without it`);
}

/* ------------------------------------------------------------------ E: the yard's faults (R7), slips (R2) and wants (R1) */
{
  // A town in the march: a crew-mate's machine keeps the crew's line, lamp lit.
  const w = new World(newWorld(seed));
  w.use(SYSTEMS);
  const ctx = w.ctx, st = w.state, sl = () => st.places.lines as YardSlice;
  while (st.clock.shift < 2 * SHIFTS_PER_WEEK) w.soundWhistle();
  const crew = st.player.crewId, mate = st.crews.find((c) => c.id === crew)!.members.find((m) => m !== "you")!;
  const line = st.lines.find((l) => !l.holder)!;
  line.holder = crew; line.heldSince = st.clock.shift; sl().keptBy[line.id] = mate;
  st.lamps[mate] = (st.clock.era - 1) * SHIFTS_PER_ERA + st.clock.shift;
  // R7: "Cover for a lamp out" was offered against a mate whose lamp is lit.
  ok(!mayCover(ctx, line, "you").ok && /lamp is lit/.test(mayCover(ctx, line, "you").why), `no cover against a crew-mate whose lamp is lit (${mayCover(ctx, line, "you").why})`);
  ok(!relieve(ctx, line.id, "you").ok && keeperOf(ctx, line) === mate, "and the press is refused: the mate's machine still keeps the line");
  st.lamps[mate] = (st.clock.era - 1) * SHIFTS_PER_ERA + st.clock.shift - 30;
  ok(mayCover(ctx, line, "you").ok && relieve(ctx, line.id, "you").ok && keeperOf(ctx, line) === "you", "with the mate's lamp out, the resident covers for them");

  // R7: "Their keeper stands better, 32% to your 32%". A stand-in must be strictly higher, and the refusal says no worse.
  const w2 = new World(newWorld(seed));
  w2.use(SYSTEMS);
  while (w2.state.clock.shift < MARCH_FROM + 2) w2.soundWhistle();
  w2.state.player.charge = 81;
  let refusals = 0, equalAllowed = 0, wording = 0;
  for (const fx of auditClaims(w2.ctx)) {
    const l = auditLine(w2.ctx, fx);
    if (!l?.holder || l.holder === w2.state.player.crewId) continue;
    const can = canStand(w2.ctx, fx, "bench"), f = standForm(w2.ctx, fx, l);
    const same = Math.round(f.yours * 100) === Math.round(f.theirs * 100);
    if (same && can.ok) equalAllowed++;
    if (!can.ok && /stands/.test(can.why)) { refusals++; if (/^Their keeper stands no worse: \d+% to your \d+%\.$/.test(can.why)) wording++; }
  }
  // The same figure for both: put a stock machine of the keeper's own kind on the bench.
  const fx0 = auditClaims(w2.ctx).find((f) => { const l = auditLine(w2.ctx, f); return !!l?.holder && l.holder !== w2.state.player.crewId && !!f.b.owner && f.shift - w2.state.clock.shift >= 2; });
  ok(!!fx0, "a claim on another crew's line stands open to a stand-in");
  if (fx0) {
    w2.state.player.bot = { name: w2.state.player.bot.name, kind: fx0.b.kind };
    const can = canStand(w2.ctx, fx0, "bench");
    ok(!can.ok && /^Their keeper stands no worse: (\d+)% to your \1%\.$/.test(can.why), `a machine of the keeper's own pattern is not stood in its place: "${can.why}"`);
  }
  eq(equalAllowed, 0, "no stand-in is allowed at a form that prints the same as the keeper's");
  eq(wording, refusals, `every refusal on form says the keeper stands no worse (${refusals})`);

  // R2: a stand answered prints what it did for both, in the claim's terms, when it takes effect.
  const w3 = new World(newWorld(seed));
  w3.use(SYSTEMS);
  const c3 = w3.ctx, s3 = w3.state;
  const said: { asker: string; answerer: string; kind: string; from: string; to: string }[] = [];
  c3.on(EV.slipDone, (p) => said.push(p));
  const mate3 = s3.crews.find((c) => c.id === s3.player.crewId)!.members.find((m) => m !== "you")!;
  const target = s3.lines.find((l) => !l.holder && canFile(c3, l).ok && (canFile(c3, l).hearing ?? 0) - s3.clock.shift > 3)!;
  ok(fileClaim(c3, target.id, "bench", { ask: mate3 }).ok, "the resident files a claim and asks a crew-mate to stand");
  const slip = (s3.places.lines as YardSlice).claims.find((c) => c.lineId === target.id && c.who === "you")?.ask;
  c3.emit(EV.answer, { id: slip?.id, who: mate3, kind: "stand", ref: slip?.ref, from: "you" });
  const st3 = said.find((x) => x.kind === "stand");
  ok(!!st3 && new RegExp(`^\\S+ stood [A-Z ]+ for your claim on ${target.id}: form \\d+ in 100 to your \\d+\\.$`).test(st3.asker), `the asker's line says what the stand did: "${st3?.asker}"`);
  ok(!!st3 && new RegExp(`^You stood [A-Z ]+ for \\S+'s claim on ${target.id}, heard `).test(st3.answerer), `and the answerer's what they gave: "${st3?.answerer}"`);
  c3.emit(EV.answer, { id: "card1", who: mate3, kind: "card", from: "you" });
  const cd = said.find((x) => x.kind === "card");
  ok(!!cd && /^\S+ cut you a pattern of [A-Z ]+, a \w+\. It is on your bench/.test(cd.asker) && /^You cut \S+ a pattern of /.test(cd.answerer), `a card cut says so to both: "${cd?.asker}" / "${cd?.answerer}"`);

  // R1(b): a line the crew lost is a want to pin, its need the fee; met when the crew holds it again.
  const met: { who: string; id: string }[] = [];
  c3.on(EV.wantMet, (p) => met.push(p));
  const lostLine = s3.lines.find((l) => !l.holder && l.id !== target.id)!;
  (s3.places.lines as YardSlice).gone = { [lostLine.id]: { crewId: s3.player.crewId, at: s3.clock.shift } };
  const wants = lineWants(c3, "you");
  ok(wants.some((x) => x.id === wantId(lostLine.id) && x.needs.length >= 1 && x.go?.place === "lines"), `a lost line is a want the resident may pin (${wants.map((x) => `${x.title}: ${JSON.stringify(x.needs)}`).join("; ")})`);
  ok(SYSTEMS.find((x) => x.id === "lines")!.wants!(c3, "you").length === wants.length, "the yard's System offers it");
  console.log(`  | slips: "${st3?.asker}" / "${st3?.answerer}"`);
}

/* ------------------------------------------------------------------ D: ten towns, unattended and following the docket */
await Promise.all(workers);
const rows = done;
{
  if (!quick) {
    const got = [row(seed, U, A), ...rows.filter((r): r is Row => !!r)];
    eq(got.length, SEEDS.length * SALTS.length, "every town of part D was played in every pass");
    const pad = (x: unknown, n: number) => String(x).padStart(n);
    for (const salt of SALTS) {
      const all = got.filter((r) => r.salt === salt).sort((x, y) => SEEDS.indexOf(x.seed) - SEEDS.indexOf(y.seed));
      const pass = salt ? `pass ${salt + 1}, every Audit fight drawn afresh` : "pass 1, as drawn";
      const mean = (f: (r: Row) => number) => all.reduce((x, r) => x + f(r), 0) / all.length;
      const inRange = all.filter((r) => r.gates >= 2 && r.gates <= 6).length, live = all.filter((r) => r.last3 > 0).length;
      const saved = mean((r) => r.follow - r.gates), better = all.filter((r) => r.follow >= r.gates).length;
      if (SHOWN.includes(salt)) {
        console.log(`  | THE AUDIT IN TEN TOWNS OF 24 (${pass}): lines held by the town`);
        console.log("  |  seed  going in  Mon wk7  Thu wk8  Sat wk8  gates  last three changed  following the docket");
        for (const r of all) console.log(`  | ${pad(r.seed, 5)}  ${pad(r.goingIn, 8)}  ${pad(r.mon7, 7)}  ${pad(r.thu8, 7)}  ${pad(r.sat8, 7)}  ${pad(r.gates, 5)}  ${pad(`${r.last3} of 3`, 18)}  ${pad(r.follow, 6)} (${r.follow - r.gates >= 0 ? "+" : ""}${r.follow - r.gates}, ${r.acts} presses)`);
      }
      console.log(`  | ${pass}: gates ${all.map((r) => r.gates).join(" ")}; ${inRange} of 10 hold 2 to 6 (mean ${mean((r) => r.gates).toFixed(1)}); the count still changes in the last three whistles in ${live} of 10; following the docket keeps ${saved.toFixed(1)} more on average, as many or more in ${better} of 10`);
      ok(mean((r) => r.gates) >= 2.5 && mean((r) => r.gates) <= 5.5, `${pass}: an unattended town holds 2.5 to 5.5 lines at the gates on the mean (${mean((r) => r.gates).toFixed(1)})`);
      ok(saved >= 0.8, `${pass}: a resident who follows the docket saves lines on the mean (${saved.toFixed(1)})`);
    }
    // R3 over the twenty towns of both passes, at 9 in 10. One fight can cascade (the same town with its Audit's fights
    // drawn afresh ends anywhere from 1 to 7), so the rate is read over twenty draws, not ten: in four draws measured by
    // yard5 a resident ended worse in 2 towns of 40, each better in that town's three other draws.
    const n = got.length, nine = Math.ceil(0.9 * n);
    const inRange = got.filter((r) => r.gates >= 2 && r.gates <= 6).length, live = got.filter((r) => r.last3 > 0).length;
    const saved = got.reduce((x, r) => x + r.follow - r.gates, 0) / got.length, better = got.filter((r) => r.follow >= r.gates).length;
    console.log(`  | all passes: ${inRange} of ${n} in 2 to 6; the count changing at the end in ${live} of ${n}; the follower ${saved.toFixed(1)} more, as many or more in ${better} of ${n}`);
    ok(inRange >= nine, `an unattended town of 24 holds 2 to 6 lines at the gates in 9 of 10 draws or more (${inRange} of ${n})`);
    ok(live >= 0.6 * n, `the count of lines held is still changing in the last three whistles in most towns (${live} of ${n})`);
    ok(saved >= 1 && saved <= 3, `a resident who follows the docket saves one or two lines more on the mean (${saved.toFixed(1)})`);
    ok(better >= nine, `and never fewer, in 9 of 10 draws or more (${better} of ${n})`);
  }
}

console.log(failures ? `FAILED: ${failures} of ${checks} checks (${foreign} errors from other systems ignored)` : `ok: ${checks} checks (${foreign} errors from other systems ignored)`);
process.exit(failures ? 1 : 0);
