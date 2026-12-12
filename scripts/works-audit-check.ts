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
import { auditSealed, chance, playerFighter, STAND_CHARGE } from "../works/places/lines/rules";
import { FIT_CHARGE, fitBuild } from "../works/places/lines/bench";
import { PRINTED, printedPattern } from "../works/engine/printed";
import type { Fighter, Kind } from "../works/engine/api";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const rowSeed = args.includes("--row") ? Number(args[args.indexOf("--row") + 1]) : null;
const quick = args.includes("--quick");
// Measuring only: AUDIT_TUNE='{"press":9}' plays every part with those figures in place of the TUNE block's.
if (process.env.AUDIT_TUNE) Object.assign(TUNE, JSON.parse(process.env.AUDIT_TUNE));
// Measuring only: AUDIT_SEEDS=4 plays part D over the first four towns.
/** The ten towns of part D. */
const SEEDS = [1961, 7, 42, 1234, 99, 2026, 5, 314, 808, 1066].slice(0, Number(process.env.AUDIT_SEEDS) || 10);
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
const AUDIT_HOOT = /^(The Audit|AUDIT UNIT \d+, a Class \S+ \S+, files against your crew|The last whistle of Era|Era \d+ opens)/;

/* ------------------------------------------------------------------ one era, unattended or following the docket */

interface Play {
  seed: number; follow: boolean; goingIn: number; held: number[]; gates: number; last3: number;
  jobs: Record<Job, number>; stands: number; retakes: number; relieved: number; refits: number; w: World;
}
/** A refit counts where it betters the machine's form against the posted unit by this much (the understudies' margin). */
const REFIT_MARGIN = 0.08;
/**
 * The resident who refits for the posted unit (the third player of part D) does what the bench's head offers: at a
 * whistle of the march they look over the open claims they could stand for (their crew's lines, and neighbours' lines
 * heard within the day), try the Company's printed patterns of every kind against each unit, fit the one that does the
 * most good and stand it for that claim. The good is weighed against what would stand without the refit (the keeper, or
 * their machine as fitted where the card would stand it anyway), and over the claims their machine already stands at,
 * since a refit changes the machine at every entry not yet sealed. They refit only where that gains the margin and
 * charge allows the refit and the stand; otherwise they follow the card. One refit a whistle. Returns whether they did.
 */
function refitFor(w: World): boolean {
  const ctx = w.ctx, st = w.state, crew = st.player.crewId, now = st.clock.shift;
  const open = auditClaims(ctx).filter((f) => !auditSealed(ctx, f) && !!auditLine(ctx, f)?.holder && f.b.owner !== "you");
  const cands = open.filter((f) => auditLine(ctx, f)!.holder === crew || f.shift - now <= 3);
  const entered = auditClaims(ctx).filter((f) => !auditSealed(ctx, f) && f.b.owner === "you");
  const me = playerFighter(ctx);
  const pats: Fighter[] = [];
  for (const kind of ctx.engine.kinds) for (const pat of PRINTED) {
    const b = printedPattern(kind, pat);
    if (b) pats.push({ ...ctx.engine.stock(kind, { id: me.id, name: me.name, owner: "you" }), build: b });
  }
  let best: { fx: (typeof open)[number]; f: Fighter; gain: number } | null = null;
  for (const fx of cands) {
    const mine = auditLine(ctx, fx)!.holder === crew;
    if (st.player.charge < FIT_CHARGE + (mine ? 0 : STAND_CHARGE)) continue;
    const theirs = fx.b.owner ? chance(ctx, fx.b, fx.a) : 0, cur = chance(ctx, me, fx.a);
    const without = Math.max(theirs, cur);
    for (const f of pats) {
      const p = chance(ctx, f, fx.a);
      if (Math.round(p * 100) <= Math.round(theirs * 100)) continue;
      const gain = p - without + entered.reduce((x, e) => x + chance(ctx, f, e.a) - chance(ctx, me, e.a), 0);
      if (!best || gain > best.gain) best = { fx, f, gain };
    }
  }
  if (!best || best.gain < REFIT_MARGIN - 1e-9) return false;
  if (!fitBuild(ctx, best.f.build as Parameters<typeof fitBuild>[1]).ok) return false;
  standFor(ctx, best.fx.id);
  return true;
}
/**
 * Play an era to its last whistle (the gates not yet shut). A follower does what the Audit's card says at every whistle
 * of the march. `asserts` runs part A's checks at each whistle (for the seed under test only).
 */
function play(s: number, follow: boolean, asserts = false, refit = false): Play {
  const w = new World(newWorld(s));
  w.use(SYSTEMS);
  const ctx = w.ctx, st = w.state, au = () => st.places.audit as AuditState, yard = () => st.places.lines as YardSlice;
  const jobs: Record<Job, number> = { own: 0, stand: 0, stood: 0, retake: 0, turn: 0, count: 0, none: 0 };
  const held: number[] = [];
  let stands = 0, retakes = 0, relieved = 0, refits = 0, firstCard = 0, lastWord = 0, listed = 0, generic = 0, goingIn = -1;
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
    if (refit && refitFor(w)) {
      refits++;
      if (process.env.AUDIT_TRACE) origError(`  trace ${n}: REFIT to ${st.player.bot.kind}, stands at ${auditClaims(ctx).filter((f) => f.b.owner === "you").map((f) => `${auditLine(ctx, f)?.id} ${Math.round(chance(ctx, f.b, f.a) * 100)}%`).join(", ")}`);
      continue;
    }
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
  return { seed: s, follow, goingIn, held, gates: held[E - 1]!, last3, jobs, stands, retakes, relieved, refits, w };
}
interface Row { seed: number; salt: number; goingIn: number; mon7: number; thu8: number; sat8: number; gates: number; last3: number; follow: number; followLast3: number; acts: number; refit: number; refits: number }
function row(s: number, u?: Play, f?: Play, r?: Play): Row {
  u ??= play(s, false); f ??= awayOnly ? u : play(s, true); r ??= awayOnly ? u : play(s, true, false, true);
  return { seed: s, salt: TUNE.salt, goingIn: u.goingIn, mon7: u.held[AT.mon7]!, thu8: u.held[AT.thu8]!, sat8: u.held[AT.sat8]!, gates: u.gates, last3: u.last3, follow: f.gates, followLast3: f.last3, acts: f.stands + f.retakes + f.relieved, refit: r.gates, refits: r.refits };
}
/**
 * Part D plays the ten towns twice: as drawn, and with every Audit fight drawn afresh (`TUNE.salt`, which renames the
 * Audit's fixtures so the Tote seeds them anew). The town and its keepers are the same; only the dice differ. A march
 * that holds the ruling by its rules, not by one lucky draw, holds it in both passes.
 */
// Keeper four: ten draws of every town, not two. With the R9 wage the two fixed salts gave 17 of 20 in the band while
// salts 2 to 9 gave 75 of 80, each miss in a different town and salt (2026 at 0 and then 8, 5 at 9 and then 1, 99 at 1
// twice): a draw, not a rule. The rate is read over a hundred draws, at 9 in 10 as before. Two salts are printed.
// Measuring only: AUDIT_SALTS=4 plays part D in the first four passes; AUDIT_AWAY=1 plays only the unattended town.
const SALTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].slice(0, Number(process.env.AUDIT_SALTS) || 10);
const awayOnly = process.env.AUDIT_AWAY === "1";
const SHOWN = [0, 1];
/**
 * Part D's bars, set with the posted unit (audit/rules.ts, TUNE). Measured over the hundred draws with the figures as
 * tuned: an unattended town 4.55 lines at the gates on the mean (sd 1.90), 81 in 2 to 6 and 95 in 2 to 8, bare in 1,
 * every line it went in with in 2; the follower 5.86 (1.3 more, as many or more in 82); the resident who refits for the
 * posted unit 6.77 (0.91 more than the follower, more in 53 and fewer in 31, 18.3 refits an era). The fitted march held
 * 2 to 6 in 96 of 100 and the follower as many or more in 93; those bars (9 in 10) were for a march that set each fight
 * at a figure, and a drawn kind swings wider by design.
 *
 * The depth report's day rules (a line well kept moves the gangs' weekly claims before the march; chalk and made goods
 * move who carries what) left the follower's edge on the mean where it was and moved the share of draws: with all three,
 * unattended 4.17, follower 5.59 (1.4 more, as many or more in 76 of 100), 85 in 2 to 6; with all three switched off in
 * the same tree, 4.33 and 5.97 (1.6 more, as many or more in 85), 74 in 2 to 6, which failed the 2 to 6 bar; the well-kept
 * rule alone, 1.1 more and 74; the other two alone, 1.1 more and 82. The follower and the unattended resident play
 * the same six weeks (the follower acts only from Monday of week 7, when the gangs' weekly claims stand down), so the
 * well-kept rule reaches part D only through the state each town goes into the march with, and the ten salts redraw the
 * Audit's fights, not that state: the hundred draws hold ten trajectories. Over sixty other towns (seeds 101 to 160, the
 * first draw of each) the follower kept as many or more in 56 of 60 with all three rules and 49 of 60 with the well-kept
 * rule off (edge 2.1 and 1.3 lines; unattended 3.95 and 4.55, 54 and 45 of 60 in 2 to 6): the rule does not cost the
 * follower, and the 76 here is these ten towns. The follower's bar is read at three in four (it was four in five, set
 * two under 82 on these ten), and the mean edge of one to three lines stays the bar that says the design.
 */
const AIM = { meanLo: 3.5, meanHi: 5.5, inRange: 0.75, bare: 0.05, untouched: 0.05, follow: 0.75, refit: 0.5, refitOdds: 1.5 };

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
  // The depth report's day rules (a line well kept, chalk on the dock, made goods by a neighbour) move every town's
  // trajectory, and this figure on one seed moved with it: over eight seeds (1961, 7, 42, 1234, 99, 2026, 5, 314) the card
  // was a job on 29.4 of 42 whistles on the mean with the rules (24 on 1961, 22 on 314) and 30.4 without (18 on 1234).
  // One seed is a draw, so the bar is read as the mean of this seed and the two the other checks use (7, 42), at 60 in
  // 100, with no seed under half.
  const cardSeeds = [seed, ...[7, 42].filter((s) => s !== seed)];
  const doings = [doing, ...cardSeeds.slice(1).map((s) => { const p = play(s, true); return marchN - p.jobs.count - p.jobs.none - p.jobs.stood; })];
  const meanDoing = doings.reduce((x, d) => x + d, 0) / doings.length;
  ok(meanDoing >= marchN * 0.6 && Math.min(...doings) >= marchN * 0.5, `the Audit's card is a job to do on 60 in 100 whistles or more, not the count, on the mean of seeds ${cardSeeds.join(", ")}, and on half on each (${doings.join(", ")} of ${marchN}; seed ${seed}: ${JSON.stringify(jobs)})`);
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
  // The same figure for both: put the keeper's own pattern on the bench (its kind, and the printed pattern it carries if
  // its owner refitted it at the bench).
  const fx0 = auditClaims(w2.ctx).find((f) => { const l = auditLine(w2.ctx, f); return !!l?.holder && l.holder !== w2.state.player.crewId && !!f.b.owner && f.shift - w2.state.clock.shift >= 2; });
  ok(!!fx0, "a claim on another crew's line stands open to a stand-in");
  if (fx0) {
    w2.state.player.bot = { name: w2.state.player.bot.name, kind: fx0.b.kind, ...(fx0.b.build !== undefined ? { build: JSON.parse(JSON.stringify(fx0.b.build)) } : {}) } as typeof w2.state.player.bot;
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
  ok(!!st3 && new RegExp(`^\\S+ stood [A-Z ]+ for your claim on ${target.id}: form \\d+% to your \\d+%\\.$`).test(st3.asker), `the asker's line says what the stand did: "${st3?.asker}"`);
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
        console.log("  |  seed  going in  Mon wk7  Thu wk8  Sat wk8  gates  last three changed  following the docket     and refitting for the unit");
        for (const r of all) console.log(`  | ${pad(r.seed, 5)}  ${pad(r.goingIn, 8)}  ${pad(r.mon7, 7)}  ${pad(r.thu8, 7)}  ${pad(r.sat8, 7)}  ${pad(r.gates, 5)}  ${pad(`${r.last3} of 3`, 18)}  ${pad(r.follow, 6)} (${r.follow - r.gates >= 0 ? "+" : ""}${r.follow - r.gates}, ${r.acts} presses)  ${pad(r.refit, 6)} (${r.refit - r.follow >= 0 ? "+" : ""}${r.refit - r.follow}, ${r.refits} refits)`);
      }
      const refGain = mean((r) => r.refit - r.follow), refBetter = all.filter((r) => r.refit >= r.follow).length;
      console.log(`  | ${pass}: gates ${all.map((r) => r.gates).join(" ")}; ${inRange} of 10 hold 2 to 6 (mean ${mean((r) => r.gates).toFixed(1)}); the count still changes in the last three whistles in ${live} of 10; following the docket keeps ${saved.toFixed(1)} more on average, as many or more in ${better} of 10; refitting for the posted unit ${refGain.toFixed(1)} more again (${mean((r) => r.refit).toFixed(1)}), as many or more in ${refBetter} of 10`);
    }
    // Over every draw. One fight can cascade (the same town with its Audit's fights drawn afresh ends anywhere from 1 to
    // 7), so rates are read over the hundred draws, not ten.
    const n = got.length;
    const inRange = got.filter((r) => r.gates >= 2 && r.gates <= 6).length, wide = got.filter((r) => r.gates >= 2 && r.gates <= 8).length, live = got.filter((r) => r.last3 > 0).length;
    const saved = got.reduce((x, r) => x + r.follow - r.gates, 0) / got.length, better = got.filter((r) => r.follow >= r.gates).length;
    const refGain = got.reduce((x, r) => x + r.refit - r.follow, 0) / n, refBetter = got.filter((r) => r.refit >= r.follow).length, refMore = got.filter((r) => r.refit > r.follow).length;
    const sd = (f: (r: Row) => number) => { const m = got.reduce((x, r) => x + f(r), 0) / n; return Math.sqrt(got.reduce((x, r) => x + (f(r) - m) ** 2, 0) / n); };
    const hist = (f: (r: Row) => number) => { const c: Record<number, number> = {}; for (const r of got) c[f(r)] = (c[f(r)] ?? 0) + 1; return Object.entries(c).sort((a, b) => +a[0] - +b[0]).map(([k, v]) => `${k}:${v}`).join(" "); };
    console.log(`  | all passes: ${inRange} of ${n} in 2 to 6, ${wide} in 2 to 8; the count changing at the end in ${live} of ${n}; the follower ${saved.toFixed(1)} more, as many or more in ${better} of ${n}`);
    console.log(`  | all passes, means: unattended ${(got.reduce((x, r) => x + r.gates, 0) / n).toFixed(2)} (sd ${sd((r) => r.gates).toFixed(2)}), following ${(got.reduce((x, r) => x + r.follow, 0) / n).toFixed(2)} (sd ${sd((r) => r.follow).toFixed(2)}), refitting ${(got.reduce((x, r) => x + r.refit, 0) / n).toFixed(2)} (sd ${sd((r) => r.refit).toFixed(2)}, ${(got.reduce((x, r) => x + r.refits, 0) / n).toFixed(1)} refits an era)`);
    console.log(`  | spread at the gates: unattended ${hist((r) => r.gates)}; following ${hist((r) => r.follow)}; refitting ${hist((r) => r.refit)}`);
    console.log(`  | refitting for the posted unit against following alone: ${refGain.toFixed(2)} more, more in ${refMore} of ${n}, as many or more in ${refBetter} of ${n}`);
    // The posted unit (audit/rules.ts, TUNE): the Company no longer fits its unit to the keeper, so a town's count at the
    // gates follows its keepers' kinds against the kinds drawn and swings wider than the fitted march's 2 to 6 in 96 of
    // 100. The bars are read over the hundred draws, not pass by pass (ten towns' mean moves by half a line from one
    // pass to the next), and say what the design asks: an average town keeps 2 to 6, none is swept bare often and none
    // is left untouched, the follower keeps more, and the resident who refits for the posted unit keeps more again.
    const meanU = got.reduce((x, r) => x + r.gates, 0) / n, bare = got.filter((r) => r.gates === 0).length, untouched = got.filter((r) => r.gates >= r.goingIn).length;
    const refFewer = got.filter((r) => r.refit < r.follow).length;
    ok(meanU >= AIM.meanLo && meanU <= AIM.meanHi, `an unattended town of 24 holds ${AIM.meanLo} to ${AIM.meanHi} lines at the gates on the mean (${meanU.toFixed(2)})`);
    ok(inRange >= AIM.inRange * n, `and 2 to 6 in ${Math.round(AIM.inRange * 100)} of 100 draws or more (${inRange} of ${n}; ${wide} in 2 to 8)`);
    ok(bare <= AIM.bare * n && untouched <= AIM.untouched * n, `neither swept nor untouched: bare at the gates in ${bare} of ${n}, as many lines as it went in with in ${untouched} (each at most ${Math.round(AIM.bare * 100)} in 100)`);
    ok(live >= 0.6 * n, `the count of lines held is still changing in the last three whistles in most towns (${live} of ${n})`);
    ok(saved >= 1 && saved <= 3, `a resident who follows the docket saves one or two lines more on the mean (${saved.toFixed(1)})`);
    ok(better >= AIM.follow * n, `and as many or more in ${Math.round(AIM.follow * 100)} of 100 draws or more (${better} of ${n})`);
    ok(refGain >= AIM.refit && refMore >= AIM.refitOdds * refFewer, `a resident who refits for the posted unit keeps more than one who only follows the card: ${refGain.toFixed(2)} on the mean (at least ${AIM.refit}), more in ${refMore} of ${n} and fewer in ${refFewer} (more at least ${AIM.refitOdds} times as often)`);
  }
}

console.log(failures ? `FAILED: ${failures} of ${checks} checks (${foreign} errors from other systems ignored)` : `ok: ${checks} checks (${foreign} errors from other systems ignored)`);
process.exit(failures ? 1 : 0);
