/**
 * Headless check of the yard (works/places/lines): a simulated era with the player filing claims with a stock machine.
 *
 *   npx tsx scripts/works-lines-check.ts [--seeds 1961,7,42] [--all]
 *
 * Asserts: lines change hands; every hearing is posted at least three shifts ahead and has its result filled when due;
 * old fixtures are pruned; the player's stock machine wins the easy lines (Class A to C) far more often than the hard ones
 * (Class F and up); strays at the lines can be cleared; the demo board builds; state stays JSON. Rivals: each crew has
 * the crew across the way; an understudy weighs that crew's lines first, then a crew it bears a grudge, and a crew already
 * facing a resident's claim that week last; deeds go to ctx.did once each; the Tote's punters lean by regard; and an idle
 * era is measured for lines passing between crews and the claims a crew's lines face.
 */
import { World, mulberry, newWorld } from "../works/core/world";
import { EV, MOD } from "../works/core/keys";
import { SHIFT_WAGE, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx } from "../works/core/types";
import { CLASSES } from "../works/engine/api";
import { lines } from "../works/places/lines/index";
import { audit } from "../works/systems/audit/index";
import { tote } from "../works/places/tote/index";
import * as TM from "../works/places/tote/model";
import * as TT from "../works/places/tote/rules";
import * as R from "../works/places/lines/rules";
import * as Bench from "../works/places/lines/bench";
import * as EB from "../works/engine/bench";

const args = process.argv.slice(2);
const seeds = (args.includes("--seeds") ? args[args.indexOf("--seeds") + 1]! : "1961,7,42").split(",").map(Number);
const all = args.includes("--all");
// Every system only on --all, so that another place mid-edit cannot stop the yard's own check.
const SYSTEMS = all ? (await import("../works/systems")).SYSTEMS : [];

let failures = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { failures++; origError(...a); };
function check(ok: boolean, what: string): void {
  if (!ok) { failures++; origError(`FAIL: ${what}`); }
}

const byClass: Record<string, { won: number; n: number }> = {};
let taken = 0, simTaken = 0, companyBack = 0, fixturesPosted = 0, duels = 0, posted3 = 0;
const t0 = Date.now();

for (const seed of seeds) {
  const world = new World(newWorld(seed));
  world.use(all ? SYSTEMS : [lines]);
  const ctx: Ctx = world.ctx;
  const crew = ctx.state.player.crewId;
  ctx.on(EV.lineTaken, (p: { crewId: string; who: string }) => {
    taken++;
    if (p.crewId === "company") companyBack++;
    else if (p.crewId !== crew) simTaken++;
  });
  const seen = new Set<string>();
  const counted = new Set<string>();
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    world.soundWhistle();
    // The yard alone has no trade to pay the understudies' postings, so the check pays each one in town about a
    // shift's wage, as the Company would, for them to pay their own fees from (with --all, trade pays them).
    if (!all) for (const r of ctx.state.residents) if (!r.isPlayer && ctx.present(r.id)) ctx.credit(r.id, SHIFT_WAGE, "check: a shift's wage");
    const now = ctx.state.clock.shift;
    for (const f of ctx.state.fixtures) {
      if (f.by !== "lines") continue;
      if (!seen.has(f.id)) {
        seen.add(f.id);
        fixturesPosted++;
        check(f.shift - now >= R.CLOSE, `fixture ${f.id} posted ${f.shift - now} shifts ahead at shift ${now}`);
        if (f.shift - now >= R.CLOSE) posted3++;
      }
      if (f.shift <= now) check(!!f.result, `fixture ${f.id} due at ${f.shift} has no result at ${now}`);
      check(f.shift >= now - SHIFTS_PER_WEEK, `fixture ${f.id} from shift ${f.shift} not pruned at ${now}`);
    }
    // The player files on every Company-held line it can, with the stock machine on the bench.
    for (const l of ctx.state.lines) {
      if (l.holder) continue;
      if (ctx.state.player.credits < R.CLAIM_FEE) ctx.addCredits(R.CLAIM_FEE, "check: fee in hand, so the purse does not thin the sample"); if (R.canFile(ctx, l).ok) R.fileClaim(ctx, l.id, "bench");
    }
    world.docket();
    lines.badge?.(ctx);
    // The player's hearings, by the Company class it met.
    for (const b of R.slice(ctx).board) {
      if (b.kind !== "hearing" || counted.has(b.id)) continue;
      counted.add(b.id);
      duels++;
      // Only bouts the person's own machine fought: a crew-mate's claim is fought by the crew-mate's machine.
      const mineA = b.a.owner === "you", mineB = b.b.owner === "you";
      if (!mineA && !mineB) continue;
      const opp = mineA ? b.b : b.a;
      if (!opp.grade) continue;
      const won = (mineA && b.winner === "a") || (mineB && b.winner === "b");
      const s = (byClass[opp.grade] ??= { won: 0, n: 0 });
      s.n++; if (won) s.won++;
    }
    if (i % SHIFTS_PER_WEEK === 0) {
      check(JSON.stringify(JSON.parse(JSON.stringify(ctx.state))) === JSON.stringify(ctx.state), `state not JSON at ${now}`);
    }
  }
  const held = ctx.state.lines.filter((l) => l.holder);
  const sliceKb = Math.round(JSON.stringify(R.slice(ctx)).length / 1024);
  console.log(`seed ${seed}: ${held.length}/12 lines held at the era's end (${held.filter((l) => l.holder === crew).length} yours), slice ${sliceKb} KB, ${R.slice(ctx).stats.filed} claims filed`);
  check(sliceKb < 60, `slice is ${sliceKb} KB`);

  // The Audit: one more whistle closes the era and every line goes back to the Company.
  world.soundWhistle();
  check(ctx.state.clock.era === 2 && ctx.state.lines.every((l) => !l.holder), "the Audit returns every line to the Company");
  check(!ctx.state.fixtures.some((f) => f.by === "lines" && f.shift > ctx.state.clock.shift + SHIFTS_PER_WEEK * 2), "no stale fixtures after the Audit");
}

// Strays, practice and what brass buys, on a fresh town.
{
  const world = new World(newWorld(5));
  world.use([lines]);
  const ctx = world.ctx;
  let cleared = 0;
  ctx.on(EV.strayCleared, () => cleared++);
  ctx.state.strays.push({ name: "OLD NICK", kind: "saw", grade: "A", wokenBy: "crew1", level: 0, lineId: "7-A", hoard: { plate: 6 }, bounty: 50 });
  let tries = 0;
  while (ctx.state.strays.length && tries < 8) {
    ctx.state.player.charge = 81;
    const r = R.clearStray(ctx, "OLD NICK");
    check(r.ok, "clearStray runs");
    tries++;
  }
  check(ctx.state.strays.length === 0 && cleared === 1, "a Class A stray is cleared within eight tries");
  const purse0 = newWorld(5).player.credits;
  check(ctx.state.player.store.plate >= 6 && ctx.state.player.credits === purse0 + Math.round(50 * R.YARD_PAY), `bounty (a tenth of the stray's 50) and hoard paid into the store (${ctx.state.player.credits - purse0} cr)`);
  ctx.addCredits(1000, "check: fees in hand");
  ctx.state.player.charge = 81;
  const p = R.practice(ctx, "I", "saw");
  check(!!p && ctx.state.player.charge === 81 - R.PRACTICE_CHARGE, "a practice bout costs its charge");
  ctx.state.player.brass = 20;
  check(R.buyShed(ctx, "hammer", "second fiddle") && R.slice(ctx).shed?.name === "SECOND FIDDLE", "a second machine in the shed");
  check(!("buyReentry" in R) && !("reentry" in R.slice(ctx)), "the re-entry slip is gone");
  const any = ctx.state.lines.find((l) => R.canFile(ctx, l).ok);
  check(!!any && !R.fileClaim(ctx, any.id, "shed").ok && /cannot file/.test(R.fileClaim(ctx, any.id, "shed").why), "the shed's machine cannot file a claim");
  R.setBench(ctx, "torch", "lamp black");
  check(ctx.state.player.bot.kind === "torch" && ctx.state.player.bot.name === "LAMP BLACK", "the bench sets kind and name");
  const g = R.chance(ctx, R.playerFighter(ctx), ctx.engine.company("saw", "A"));
  check(g > 0.5, `form guide against Class A saw is ${g}`);
}

// The demo board: a finished hearing of yours and a pending claim.
{
  const world = new World(newWorld(1961));
  world.use([lines]);
  for (let i = 0; i < 30; i++) world.soundWhistle();
  const ctx = world.ctx;
  R.setupDemo(ctx);
  const sl = R.slice(ctx);
  check(sl.board.some((b) => b.yours && b.kind === "hearing"), "demo has a finished hearing of yours");
  check(R.yourClaims(ctx).length >= 1 && R.yourClaims(ctx).every((c) => !!c.fixtureId || c.hearing > ctx.state.clock.shift), "demo has a pending claim of yours");
  check(ctx.state.lines.filter((l) => l.holder).length >= 4, "demo has lines in crews' hands");
}

const rate = (cs: string[]) => {
  const t = cs.reduce((a, c) => ({ won: a.won + (byClass[c]?.won ?? 0), n: a.n + (byClass[c]?.n ?? 0) }), { won: 0, n: 0 });
  return { ...t, r: t.n ? t.won / t.n : NaN };
};
const easy = rate(["A", "B", "C"]), hard = rate(CLASSES.slice(5));
console.log("your hearings by class:", CLASSES.filter((c) => byClass[c]).map((c) => `${c} ${byClass[c]!.won}/${byClass[c]!.n}`).join("  "));
console.log(`easy (A to C) ${easy.won}/${easy.n} = ${Math.round(easy.r * 100)}%   hard (F and up) ${hard.won}/${hard.n} = ${Math.round(hard.r * 100)}%`);
console.log(`lines changed hands ${taken} times (${simTaken} to simulated crews, ${companyBack} back to the Company); ${fixturesPosted} fixtures posted, ${posted3} at least ${R.CLOSE} shifts ahead; ${duels} duels; ${(fixturesPosted / (seeds.length * SHIFTS_PER_ERA / 3)).toFixed(1)} fixtures a day; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
check(taken >= 10 * seeds.length, "lines change hands at least ten times an era");
check(simTaken >= 3 * seeds.length, "simulated crews take lines");
check(companyBack >= 1, "the Company takes a line back at least once");
check(easy.n >= 12 && hard.n >= 8, `enough hearings to judge (${easy.n} easy, ${hard.n} hard)`);
check(easy.r >= 0.7, "a stock machine wins most hearings against Class A to C");
check(hard.r <= easy.r - 0.15, "and clearly fewer against Class F and up");
check(fixturesPosted / (seeds.length * SHIFTS_PER_ERA / 3) >= 2, "several fixtures a day for the Tote");

// The bench: a build of the resident's own is refused when illegal, costs charge to fit, saves, and is the machine every place gets.
{
  const world = new World(newWorld(1961));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  const d = Bench.benchDraft(ctx);
  const stockOdds = R.chance(ctx, R.playerFighter(ctx), ctx.engine.company("saw", "E"));
  d.levels.armor = 5; d.levels.frame = 5;
  const refused = Bench.fitBuild(ctx, d);
  check(!refused.ok && /over the allowance of 60/.test(refused.why.join(" ")) && ctx.state.player.bot.build === undefined, `an over-spent sheet is refused and nothing is fitted (${refused.why.join(" ")})`);
  for (const k of Object.keys(d.levels) as (keyof typeof d.levels)[]) d.levels[k] = 1;
  const charge = ctx.state.player.charge;
  const fitted = Bench.fitBuild(ctx, d);
  check(fitted.ok && ctx.state.player.charge === charge - Bench.FIT_CHARGE, "a legal sheet is fitted for its charge");
  check(JSON.stringify(R.playerFighter(ctx).build) === JSON.stringify(d), "the yard's entry carries the fitted build");
  check(JSON.stringify(ctx.engine.stock(ctx.state.player.bot.kind as "saw", { id: "x", owner: "you" }).build) === JSON.stringify(d), "and so does the machine any other place asks the engine for");
  const back = JSON.parse(JSON.stringify(ctx.state));
  check(JSON.stringify(back.player.bot.build) === JSON.stringify(d) && JSON.stringify(back.places.lines.draft) === JSON.stringify(d), "the build and the sheet save as plain JSON");
  const t1 = Date.now();
  const weakOdds = R.chance(ctx, R.playerFighter(ctx), ctx.engine.company("saw", "E"));
  const cellMs = Date.now() - t1;
  check(weakOdds < stockOdds, `a stripped build shows as worse form (${Math.round(weakOdds * 100)}% against ${Math.round(stockOdds * 100)}% stock)`);
  const t = Bench.tryOut(ctx, d, ctx.engine.company("hammer", "A"));
  check(!!t && t.report.rules.length >= d.logic.rules.length && JSON.stringify(ctx.engine.runFight([t.a, t.b], t.seed)) === JSON.stringify(t.report.result), "a trial bout is the fight the replay shows, with its rules tallied");
  check(!!t && (t.report.outcome !== "won" || (t.certified === "A" && R.certText(ctx, "bench") === "certified to Class A")), "a watched win by the fitted build over a Company class certifies it");
  // Fifty unwatched trials cost nothing and give the form guide's own figure for the pairing.
  const before = ctx.state.player.charge;
  const eOpp = ctx.engine.company("saw", "E");
  const job = Bench.startFifty(ctx, d, eOpp)!;
  while (!job.step(20)) { /* a slice at a time, as the screen does */ }
  const fifty = Bench.keepFifty(ctx, d, job, null);
  check(ctx.state.player.charge === before && fifty.report.n === Bench.SERIES_N, "fifty trials are free and all counted");
  check(fifty.report.chance === ctx.engine.winChance(R.playerFighter(ctx), eOpp, Bench.SERIES_N), "and their figure is the engine's for the fitted machine");
  // The form guide a slice at a time gives the figure the whole sample does.
  const fOpp = ctx.engine.company("flipper", "B");
  let stepped: number | undefined, steps = 0;
  while ((stepped = R.chanceStep(ctx, R.playerFighter(ctx), fOpp, 24, 10)) === undefined) steps++;
  check(steps >= 1 && stepped === R.cachedChance(ctx, R.playerFighter(ctx), fOpp), `a form cell worked out in ${steps + 1} slices is kept with the game`);
  // A sheet that would be refused never reaches a fight, whatever a save says.
  const good = ctx.state.player.bot.build;
  ctx.state.player.bot.build = { kind: "saw", levels: { armor: 5, motor: 5, frame: 5, steering: 5, power: 5, cycle: 5, wedge: 5, traction: 5, gyro: 5, sensors: 5 }, techniques: ["engage"], logic: { targeting: { prefer: "nearest", finishBelow: 0.3, finishWithin: 4 }, rules: [] } };
  Bench.syncFitted(ctx);
  check(R.playerFighter(ctx).build === undefined && ctx.engine.stock("saw", { owner: "you" }).build === undefined, "an illegal build in a save fights as the stock pattern everywhere");
  ctx.state.player.bot.build = good;
  Bench.syncFitted(ctx);
  for (let i = 0; i < 6; i++) world.soundWhistle();
  check(JSON.stringify(ctx.state.player.bot.build) === JSON.stringify(d), "the fitted build survives the whistles");
  console.log(`bench: stock form ${Math.round(stockOdds * 100)}%, stripped build ${Math.round(weakOdds * 100)}% against a Class E saw; one form cell of an own build sampled in ${cellMs} ms`);

  // The one-line brief names the fitted build against the stock pattern.
  const brief = ctx.engine.brief(R.playerFighter(ctx));
  check(/own pattern, \d+ of 60 points: \w+, .*(built up|cut back)/.test(brief), `the brief names the fitted build: ${brief}`);
  console.log(`  ${brief}`);

  // The record fills itself: the watched trial is on it, and so is a hearing the machine fought, without anyone writing it.
  check(Bench.recordOf(ctx, "bench").some((e) => e.what === "trial"), "a watched trial is entered on the machine's record");
  ctx.addCredits(R.CLAIM_FEE, "check: fee in hand");
  ctx.state.player.charge = 81;
  const easyLine = [...ctx.state.lines].filter((l) => !l.holder && R.canFile(ctx, l).ok).sort((x, y) => R.classIdx(x.gang.grade) - R.classIdx(y.gang.grade))[0]!;
  ctx.state.player.charge = 81;
  ctx.addCredits(R.CLAIM_FEE, "check: fee in hand");
  const filed = R.fileClaim(ctx, easyLine.id, "bench");
  check(filed.ok, `a claim is filed to be fought (${filed.why})`);
  for (let i = 0; i < 24 && !R.slice(ctx).board.some((b) => b.yours && b.lineId === easyLine.id); i++) world.soundWhistle();
  world.soundWhistle();
  const heard = Bench.recordOf(ctx, "bench").find((e) => e.what === "hearing" && e.lineId === easyLine.id);
  check(!!heard && heard.stood === "claimant", `the hearing on Line ${easyLine.id} is on the record by itself`);
  check(/At hearings won \d+, lost \d+/.test(Bench.formLine(ctx, "bench")), `the form line: ${Bench.formLine(ctx, "bench")}`);
  if (heard) console.log(`  ${Bench.entryWords(heard)} | ${Bench.formLine(ctx, "bench")}`);

  // The shed machine: bought with brass, built on its own sheet, fitted without touching the bench machine, kept through a rename.
  ctx.state.player.brass = 8;
  check(R.buyShed(ctx, "hammer", "second fiddle") && ctx.state.player.brass === 0, "the shed machine costs 8 brass");
  const benchBuild = JSON.stringify(ctx.state.player.bot.build);
  const sd = Bench.benchDraft(ctx, "shed");
  check(sd.kind === "hammer" && JSON.stringify(sd) === JSON.stringify(Bench.fittedBuild(ctx, "shed")), "the shed's sheet starts as its stock pattern");
  const shedSheet = EB.stockBench("ram");
  shedSheet.levels.frame = Math.min(5, shedSheet.levels.frame + 1);
  while (EB.benchCost(shedSheet).total > 60) { const k = (Object.keys(shedSheet.levels) as (keyof typeof shedSheet.levels)[]).find((x) => x !== "frame" && shedSheet.levels[x] > 0)!; shedSheet.levels[k]--; }
  Bench.setDraft(ctx, shedSheet, "shed");
  ctx.state.player.charge = 81;
  const sf = Bench.fitBuild(ctx, shedSheet, "shed");
  check(sf.ok && ctx.state.player.charge === 81 - Bench.FIT_CHARGE, `the shed machine is fitted for its charge (${sf.why.join(" ")})`);
  check(R.playerFighter(ctx, "shed").kind === "ram" && JSON.stringify(R.playerFighter(ctx, "shed").build) === JSON.stringify(shedSheet), "the shed machine fights as fitted");
  check(JSON.stringify(ctx.state.player.bot.build) === benchBuild, "and the bench machine is untouched");
  R.setShed(ctx, "ram", "odd job");
  check(R.machineOf(ctx, "shed").name === "ODD JOB" && JSON.stringify(R.playerFighter(ctx, "shed").build) === JSON.stringify(shedSheet), "a rename keeps the shed's build");
  check(Bench.tryOut(ctx, shedSheet, ctx.engine.company("saw", "A"), "shed")?.a.kind === "ram" && Bench.recordOf(ctx, "shed").length === 1, "a trial of the shed machine goes on the shed's record");
  // The shed's machine works below and on the floors: it never files, and never goes into a hearing.
  ctx.addCredits(R.CLAIM_FEE, "check: fee in hand");
  const shedLine = [...ctx.state.lines].filter((l) => !l.holder && R.canFile(ctx, l).ok)[0];
  check(!!shedLine && !R.fileClaim(ctx, shedLine.id, "shed").ok, "a claim cannot be filed with the shed machine");
  for (let i = 0; i < 24; i++) world.soundWhistle();
  check(!ctx.state.fixtures.some((f) => [f.a, f.b].some((x) => x.owner === "you" && x.name === R.machineOf(ctx, "shed").name)), "and no fixture ever fields it");

  // The shed's machine never keeps a line: a machine enters a hearing on its owner's press and no other way.
  const mine = ctx.state.lines.find((l) => l.holder === ctx.state.player.crewId) ?? easyLine;
  mine.holder = ctx.state.player.crewId;
  R.slice(ctx).keptBy[mine.id] = "you";
  check(R.holderEntry(ctx, mine).name === ctx.state.player.bot.name, "the bench machine keeps the line it took, never the shed's");
  check(JSON.stringify(JSON.parse(JSON.stringify(R.slice(ctx)))) === JSON.stringify(R.slice(ctx)), "the record and the shed's sheet are plain JSON");
}

// Entries by rule (the Foreman's third bench ticket): the order names the line and one press files it. The whistle
// files nothing, because a standing order must not make the daily visit (progress.md).
{
  const world = new World(newWorld(42));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  ctx.state.player.charge = 81;
  ctx.addCredits(1000, "check: fees in hand");
  check(!R.fileByRule(ctx).ok && R.byRuleLine(ctx) === null, "without the order loaded the press files nothing");
  ctx.state.flags[R.BY_RULE] = true;
  ctx.state.flags[`${R.BY_RULE}.class`] = "B";
  const mine = () => R.yourClaims(ctx).filter((c) => c.who === "you").length;
  for (let i = 0; i < 6; i++) world.soundWhistle();
  check(mine() === 0, `with the order loaded, six whistles file nothing for the resident (${mine()} claims)`);
  const want = ctx.state.lines.find((l) => !l.holder && R.classIdx(R.postedClass(ctx, l)) <= R.classIdx("B") && R.canFile(ctx, l).ok);
  check(!!want && R.byRuleLine(ctx)?.id === want.id, `the order names the first Company line at or under Class B with an open docket (${R.byRuleLine(ctx)?.id})`);
  check(lines.docket!(ctx).some((l) => /^Entries by rule: Line /.test(l.text) && l.charge === R.CLAIM_CHARGE), "the docket names the claim and its charge");
  ctx.state.player.charge = 81;
  if (ctx.state.player.credits < 1000) ctx.addCredits(1000, "check: fees in hand");
  const c0 = ctx.state.player.charge, cr0 = ctx.state.player.credits, fee0 = R.feeFor(ctx, ctx.state.player.crewId);
  const r = R.fileByRule(ctx);
  const claim = R.yourClaims(ctx).find((c) => c.lineId === r.lineId);
  check(r.ok && r.lineId === want?.id && !!claim && claim.who === "you", `one press files the claim on Line ${r.lineId} (${r.why})`);
  check(ctx.state.player.charge === c0 - R.CLAIM_CHARGE && ctx.state.player.credits === cr0 - fee0 && claim?.fee === fee0, `at the usual charge and the fee the yard named (${fee0} cr)`);
  const next = R.byRuleLine(ctx);
  check(!next || next.id !== r.lineId, "the next press names another line");
  ctx.state.flags[`${R.BY_RULE}.class`] = "A";
  const capA = R.byRuleLine(ctx);
  check(!capA || R.classIdx(R.postedClass(ctx, capA)) === 0, "a lower class names only lines at or under it");
  ctx.state.player.charge = 0;
  check(!R.fileByRule(ctx).ok, "with no charge the press is refused");
}

// A hearing re-timed by a stamped form T-4 (EV.memo, kind "retiming", target a line): it slips a shift, its claims,
// fixtures and the Tote's slips with it, and it is fought at the new hour.
{
  const world = new World(newWorld(1961));
  world.use([lines, tote]);
  const ctx: Ctx = world.ctx;
  for (let i = 0; i < 4; i++) world.soundWhistle();
  ctx.state.player.charge = 81;
  ctx.addCredits(1000, "check: fees in hand");
  const now = ctx.state.clock.shift;
  const line = ctx.state.lines.find((l) => !l.holder && R.canFile(ctx, l).ok && R.canFile(ctx, l).hearing === R.hearingAfter(l, now) && R.hearingAfter(l, now) - now >= 4)!;
  check(!!line && R.fileClaim(ctx, line.id).ok, `a claim filed on Line ${line?.id} for its next hearing`);
  const c = R.yourClaims(ctx).find((x) => x.lineId === line.id)!;
  const H = c.hearing, fx = ctx.state.fixtures.find((f) => f.id === c.fixtureId)!;
  const slip = TM.placeSlip(ctx, { who: "you", legs: [{ fid: fx.id, side: "a", pool: true }], stake: 10 });
  check(slip.ok, `a slip on the hearing (${slip.why ?? "struck"})`);
  ctx.emit(EV.memo, { who: "you", kind: "stocktake", target: line.id });
  check(fx.shift === H, "another form does not move the hearing");
  ctx.emit(EV.memo, { who: "you", kind: "retiming", target: line.id });
  check(fx.shift === H + 1 && c.hearing === H + 1, `form T-4 slips the hearing a shift (${H} to ${fx.shift})`);
  check(slip.slip?.legs[0]?.at === H + 1 && !!TM.slice(ctx).markets[fx.id], "the Tote's slip carries the new time and its market stands");
  check(R.fileableHearing(ctx, line) === H + 1, "a claim filed now is heard at the new hour");
  check(ctx.state.notices.some((n) => /re-timed by form T-4/.test(n.text)), "the yard posts the re-timing");
  ctx.emit(EV.memo, { who: "you", kind: "retiming", target: line.id });
  check(fx.shift === H + 1, "a second form on the same hearing does nothing");
  while (ctx.state.clock.shift < H) world.soundWhistle();
  check(!fx.result, "nothing is fought at the old hour");
  world.soundWhistle();
  check(!!fx.result && ctx.state.clock.shift === H + 1 && slip.slip?.status !== "open", `the hearing is fought at the new hour and the slip settled (${slip.slip?.status})`);
  check(!R.slice(ctx).claims.some((x) => x.id === c.id), "and the claim is cleared");
  for (let i = 0; i < 24; i++) world.soundWhistle();
  check(R.nextHearing(ctx, line, ctx.state.clock.shift) === R.hearingAfter(line, ctx.state.clock.shift), "the week after, the line is heard at its usual hour");
}

// ---------------------------------------------------------------- neighbours.md: filing, keeping, standing

// An idle era at every town size, the yard and the Audit in play: nothing carries the person's machine that the person
// did not press for; one claim a crew a hearing; no filing downward save the reply; understudies file only when present.
for (const people of [3, 6, 12, 24]) {
  const world = new World(newWorld(1961, "you", people));
  world.use([audit, lines]);
  const ctx: Ctx = world.ctx;
  let yours = 0, claims = 0, replies = 0, downward = 0, absent = 0, foreign = 0, doubled = 0, asks = 0, takenBetween = 0;
  const seenClaims = new Set<string>();
  ctx.on(EV.ask, () => asks++);
  ctx.on(EV.lineTaken, (p: { crewId: string; fromCrewId: string | null }) => { if (p.fromCrewId && p.crewId !== "company") takenBetween++; });
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    // Counts as they stand before the whistle: a claim filed at this whistle is judged against them.
    world.soundWhistle();
    for (const f of ctx.state.fixtures) if (!f.result && (f.a.owner === "you" || f.b.owner === "you")) yours++;
    const sl = R.slice(ctx);
    const key = new Set<string>();
    for (const c of sl.claims) {
      if (c.crewId === "company") continue;
      const k = `${c.crewId}|${c.lineId}|${c.hearing}`;
      if (key.has(k)) doubled++;
      key.add(k);
      if ((c.entrant ?? c.who) !== c.who && c.ask?.state !== "done") foreign++;
      if (R.crewOf(ctx, c.entrant ?? c.who) !== c.crewId) foreign++;
      if (seenClaims.has(c.id)) continue;
      seenClaims.add(c.id);
      claims++;
      if (c.filed === ctx.state.clock.shift && c.who !== "you" && !ctx.present(c.who)) absent++;
      const line = ctx.state.lines.find((l) => l.id === c.lineId)!;
      if (line.holder && line.holder !== c.crewId && R.linesHeld(ctx, line.holder) < R.linesHeld(ctx, c.crewId)) {
        if (R.mayReply(ctx, c.crewId, line, c.hearing)) replies++; else downward++;
      }
    }
  }
  console.log(`idle era, ${people} people: ${claims} claims by understudies, ${asks} asks to stand, ${takenBetween} lines taken between crews, ${replies} replies; the person's machine in ${yours} fixture-whistles`);
  check(yours === 0, `${people} people: over an idle era no fixture fields the person's machine (${yours})`);
  check(doubled === 0, `${people} people: one claim a crew at a hearing (${doubled} doubled)`);
  check(downward === 0, `${people} people: no crew files against a crew holding fewer lines, save the reply (${downward})`);
  check(foreign === 0, `${people} people: every entry is the filer's machine or a mate's who pressed Stand (${foreign})`);
  check(absent === 0, `${people} people: understudies file only at a whistle they look in (${absent})`);
  check(claims > 0, `${people} people: the understudies file at all`);
}

// The ask to stand: an understudy files with their own machine and asks the person; one press puts the person's machine in.
{
  const world = new World(newWorld(1961, "you", 6));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  const asked: { id: string; from: string; to: string; kind: string; text: string; until: number; ref: string }[] = [];
  ctx.on(EV.ask, (p) => asked.push(p));
  const mara = ctx.state.residents.find((r) => r.name === "mara")!.id;
  const now = ctx.state.clock.shift;
  const line = ctx.state.lines.find((l) => !l.holder && R.mayFile(ctx, ctx.state.player.crewId, l).ok && R.fileableHearing(ctx, l) === R.hearingAfter(l, now) && R.hearingAfter(l, now) - now >= 5)!;
  const c = R.understudyFile(ctx, mara, line.id, "you")!;
  check(!!c && c.who === mara && c.entrant === mara, `mara files on Line ${line.id} with her own machine`);
  const fx = ctx.state.fixtures.find((f) => f.id === c.fixtureId)!;
  check(!!fx && fx.a.owner === mara && fx.a.name === R.residentMachine(ctx, mara).name, "and the fixture fields BRADAWL");
  const a = asked[0];
  check(!!a && a.kind === "stand" && a.from === mara && a.to === "you" && a.ref === fx.id && a.until === (ctx.state.clock.era - 1) * SHIFTS_PER_ERA + c.hearing - R.CLOSE, `the ask is posted as EV.ask, kind stand, ref the fixture, until the docket closes (${JSON.stringify(a && { ...a, text: undefined })})`);
  check(!!a && /^Stand TIN OPENER for the claim on Line \S+ \(\w+\), heard \w+ \d\d\.00\. Filed with BRADAWL, form \d+%\. Yours stands at \d+%\. The fee and the charge are paid\. It costs you nothing\./.test(a.text), `the slip's text: ${a?.text}`);
  console.log(`  ask: ${a?.text}`);
  const mine = () => ctx.state.fixtures.filter((f) => !f.result && (f.a.owner === "you" || f.b.owner === "you")).length;
  check(mine() === 0, "before the press, no fixture fields the person's machine");
  check(/mara has filed your crew's claim/.test(R.canFile(ctx, line).why), `one claim a crew: the person cannot file beside it (${R.canFile(ctx, line).why})`);
  const charge = ctx.state.player.charge, credits = ctx.state.player.credits;
  ctx.emit(EV.answer, { id: a!.id, who: "you", kind: "stand", ref: a!.ref, from: mara });
  check(mine() === 1 && fx.a.owner === "you" && c.entrant === "you", `after one Stand exactly one fixture fields it (${mine()})`);
  check(ctx.state.player.charge === charge && ctx.state.player.credits === credits, "at no cost to the person");
  // A second ask the same week finds the machine already standing.
  const other = ctx.state.lines.find((l) => l.id !== line.id && !l.holder && R.mayFile(ctx, ctx.state.player.crewId, l).ok && ctx.week(R.fileableHearing(ctx, l)!) === ctx.week(c.hearing));
  const ox = ctx.state.residents.find((r) => r.name === "ox")!.id;
  if (other) {
    // The crew's free claim of the week is mara's; ox pays the fee from his own purse.
    ctx.credit(ox, R.CLAIM_FEE, "check: fee in hand");
    const c2 = R.understudyFile(ctx, ox, other.id, null)!;
    const r2 = R.askStand(ctx, c2.id, "you");
    check(!r2.ok && /stands for a crew-mate's claim this week already/.test(r2.why), `a machine stands for one crew-mate's claim a week (${r2.why})`);
  }
  // The hearing takes that whistle's box on the person's day sheet once it is on the sheet, and not mara's any more.
  const atAbs = (ctx.state.clock.era - 1) * SHIFTS_PER_ERA + fx.shift;
  while (!ctx.boxes().includes(atAbs)) world.soundWhistle();
  R.refreshOpen(ctx);
  check(ctx.posting("you", atAbs)?.kind === "hearing" && ctx.posting("you", atAbs)?.ref === fx.id && ctx.posting(mara, atAbs)?.ref !== fx.id, `the hearing's whistle is a "hearing" box on the person's sheet (${JSON.stringify(ctx.posting("you", atAbs))})`);
  // The Register and the hearing's notice name both.
  while (!fx.result) world.soundWhistle();
  const named = `filed by mara, fought by ${ctx.state.player.name}'s TIN OPENER`;
  if (fx.result.winner === fx.a.id) check(ctx.state.register.some((e) => e.who.startsWith(named)) && ctx.state.notices.some((n) => n.text.includes(`Filed by mara, fought by ${ctx.state.player.name}'s TIN OPENER`)), `the Register names both: "${named}"`);
  if (fx.result.winner === fx.a.id) check(R.keeperOf(ctx, line) === "you", "and the machine that took the line keeps it");
  console.log(`  the hearing on Line ${line.id}: ${fx.result.summary}`);
}

// Keeping, the downward rule and the reply, the Audit's floor on form, the crew's scouting board.
{
  const world = new World(newWorld(42, "you", 6));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  ctx.addCredits(2000, "check: fees in hand");
  const crew0 = ctx.state.player.crewId, crew1 = "crew1";
  const [l1, l2, l3] = ctx.state.lines.filter((l) => ctx.week(R.hearingAfter(l, 0)) === 1 && R.hearingAfter(l, 0) >= 5);
  l1!.holder = crew0; l2!.holder = crew0; l3!.holder = crew1;
  const mara = ctx.state.residents.find((r) => r.name === "mara")!.id, pim = ctx.state.residents.find((r) => r.name === "pim")!.id;
  R.slice(ctx).keptBy[l1!.id] = mara; R.slice(ctx).keptBy[l2!.id] = "you"; R.slice(ctx).keptBy[l3!.id] = pim;
  check(R.canFile(ctx, l3!).why === "Branch 19 holds fewer lines than your crew.", `filing downward is refused: "${R.canFile(ctx, l3!).why}"`);
  check(R.mayFile(ctx, crew1, l1!).ok, "the smaller crew may file on the larger");
  // The reply: Branch 07 lost l3 to Branch 19 at its last hearing.
  R.slice(ctx).lost[l3!.id] = { crewId: crew0, to: crew1, at: R.hearingAfter(l3!, 0) - SHIFTS_PER_WEEK };
  check(R.canFile(ctx, l3!).ok && R.canFile(ctx, l3!).reply === true, "a crew may reply for a line it lost at its last hearing, whatever the count");
  delete R.slice(ctx).lost[l3!.id];
  // The Company's gangs are not under the rule.
  check(R.holderEntry(ctx, l1!).owner === mara && R.holderEntry(ctx, l2!).owner === "you", "each line is kept by the machine that holds it");
  // Keeper three (R7, the verdict's "Cover for a lamp out" offered against a mate whose lamp is lit): a keeper whose
  // owner is about stays until they stand it down; a mate covers only for a lamp that is out.
  ctx.state.lamps[mara] = ctx.now();
  check(!R.relieve(ctx, l1!.id).ok && R.keeperOf(ctx, l1!) === mara && /lamp is lit/.test(R.mayCover(ctx, l1!, "you").why), `no cover against mara while her lamp is lit: "${R.mayCover(ctx, l1!, "you").why}"`);
  ctx.state.lamps[mara] = ctx.now() - 30;
  check(R.relieve(ctx, l1!.id).ok && R.keeperOf(ctx, l1!) === "you", "with her lamp out, the person puts their machine in place of mara's by their own press");
  check(R.standDown(ctx, l2!.id).ok && R.keeperOf(ctx, l2!) === null && R.unkept(R.holderEntry(ctx, l2!)), "and stands it down from another, which then has no machine");
  // The scouting report goes on the crew's board.
  ctx.state.player.punchTape = 1;
  check(R.buyScout(ctx, l1!.id) && !!R.scoutReport(ctx, l1!, crew0) && R.scoutReport(ctx, l1!, crew1) === null && ctx.state.notices.some((n) => /^Posted to Branch 07's board/.test(n.text)), "a scouting report is posted to the crew's board and read by the crew");
  // The Audit's floor: a stand-in must beat the keeper's form against the Audit's unit.
  const unit = ctx.engine.company(l3!.gang.kind, "E", { id: `audit-${l3!.id}-x`, name: "AUDIT UNIT 1" });
  const at = ctx.state.clock.shift + 3;
  const afx = { id: `au1.${l3!.id}.${at}`, shift: at, title: "The Audit", by: "audit", a: unit, b: R.holderEntry(ctx, l3!), seed: 1, stake: "" };
  ctx.state.fixtures.push(afx);
  const form = R.standForm(ctx, afx, l3!);
  const can = R.canStand(ctx, afx, "bench");
  // Keeper three (R7, "Their keeper stands better, 32% to your 32%"): strictly higher as printed, and the refusal says no worse.
  if (!R.standsHigher(form.yours, form.theirs)) check(!can.ok && can.why === `Their keeper stands no worse: ${Math.round(form.theirs * 100)}% to your ${Math.round(form.yours * 100)}%.`, `a stand-in no better is refused: "${can.why}"`);
  else check(can.ok, `a stronger stand-in may stand (${Math.round(form.yours * 100)}% to ${Math.round(form.theirs * 100)}%)`);
  check(!R.canStand(ctx, afx, "shed").ok, "the shed's machine does not stand");
  // Strip the person's machine to a shell: now the keeper is the better, and the stand-in is refused in so many words.
  const shell = Bench.benchDraft(ctx);
  for (const k of Object.keys(shell.levels) as (keyof typeof shell.levels)[]) shell.levels[k] = 1;
  ctx.state.player.charge = 81;
  Bench.fitBuild(ctx, shell);
  const weak = R.standForm(ctx, afx, l3!), no = R.canStand(ctx, afx, "bench");
  check(weak.yours <= weak.theirs && !no.ok && no.why === `Their keeper stands no worse: ${Math.round(weak.theirs * 100)}% to your ${Math.round(weak.yours * 100)}%.`, `a weaker stand-in is refused: "${no.why}"`);
  console.log(`  stripped: ${no.why}`);
  console.log(`  the Audit's floor at Line ${l3!.id}: yours ${Math.round(form.yours * 100)}%, theirs ${Math.round(form.theirs * 100)}%: ${can.ok ? "may stand" : can.why}`);
  // A claim on a line no machine keeps walks over. Branch 19 holds a line, so pim pays the fee from his purse.
  ctx.credit(pim, R.CLAIM_FEE, "check: fee in hand");
  const pimClaim = R.understudyFile(ctx, pim, l2!.id);
  check(!!pimClaim, "Branch 19 files on the line nobody keeps");
  const fx2 = ctx.state.fixtures.find((f) => f.id === pimClaim?.fixtureId);
  while (fx2 && !fx2.result) world.soundWhistle();
  check(!!fx2 && (fx2.result?.winner === fx2.a.id || !R.unkept(fx2.b)), `with no machine stood, the claim walks over (${fx2?.result?.summary})`);
}

// The free claim, fees from the filer's own purse, and one job a shift.
{
  const world = new World(newWorld(1961, "you", 6));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  const crew0 = ctx.state.player.crewId;
  const filedEv: { who: string; fee: number }[] = [];
  ctx.on(EV.lineFiled, (p: { who: string; fee: number }) => filedEv.push(p));
  // Monday of week 1: a newcomer's 100 cr will not pay a 300 cr fee, and the crew holds no line, so the claim is free.
  check(ctx.state.player.credits === 100 && R.freeClaim(ctx, crew0) && R.freeText(ctx) === "Your crew holds no line: this week's claim is free of the fee.", `the yard says the week's claim is free (${R.freeText(ctx)})`);
  const lines0 = ctx.state.lines.filter((l) => !l.holder && R.canFile(ctx, l).ok);
  check(lines0.length >= 2, `on Monday of week 1 a newcomer can file (${lines0.length} lines open to them)`);
  const docket0 = lines.docket!(ctx).find((l) => /a claim costs/.test(l.text));
  check(!docket0 || /no fee, your crew's free claim this week/.test(docket0.text), `the docket prices the free claim (${docket0?.text})`);
  const ch0 = ctx.state.player.charge;
  const r1 = R.fileClaim(ctx, lines0[0]!.id);
  const c1 = R.yourClaims(ctx).find((c) => c.lineId === lines0[0]!.id);
  check(r1.ok && ctx.state.player.credits === 100 && ctx.state.player.charge === ch0 - R.CLAIM_CHARGE && c1?.fee === 0, `the free claim spends the charge in person and no fee (${ctx.state.player.credits} cr, fee ${c1?.fee})`);
  check(filedEv.at(-1)?.who === "you" && filedEv.at(-1)?.fee === 0, `lines.filed carries the fee paid, 0 (${JSON.stringify(filedEv.at(-1))})`);
  check(!R.freeClaim(ctx, crew0), "one free claim a week");
  // The crew's free claim is spent: the next claim this week needs the fee, from the filer's own purse.
  const more = ctx.state.lines.filter((l) => !l.holder && l.id !== lines0[0]!.id && R.mayFile(ctx, crew0, l).ok && !R.busyAt(ctx, "you", R.fileableHearing(ctx, l)!, l.id));
  const second = more[0]!;
  check(!R.canFile(ctx, second).ok && R.canFile(ctx, second).why === `Needs ${R.CLAIM_FEE} cr for the transfer fee.`, `a second claim the same week needs the fee (${R.canFile(ctx, second).why})`);
  const ox = ctx.state.residents.find((r) => r.name === "ox")!.id;
  const ox0 = ctx.purse(ox);
  check(R.understudyFile(ctx, ox, second.id) === null && ctx.purse(ox) === ox0, `an understudy who cannot pay the fee does not file (ox has ${ox0} cr)`);
  ctx.credit(ox, R.CLAIM_FEE, "check: fee in hand");
  const cOx = R.understudyFile(ctx, ox, second.id);
  check(!!cOx && cOx.fee === R.CLAIM_FEE && ctx.purse(ox) === ox0 && filedEv.at(-1)?.who === ox && filedEv.at(-1)?.fee === R.CLAIM_FEE, `ox pays the fee from his own purse (${ctx.purse(ox)} cr left)`);
  // Another crew with no line has its own free claim, filed under the same rule.
  const pim = ctx.state.residents.find((r) => r.name === "pim")!.id, pim0 = ctx.purse(pim);
  const third = ctx.state.lines.find((l) => !l.holder && R.mayFile(ctx, "crew1", l).ok && !R.busyAt(ctx, pim, R.fileableHearing(ctx, l)!, l.id));
  const cPim = third ? R.understudyFile(ctx, pim, third.id) : null;
  check(!!cPim && cPim.fee === 0 && ctx.purse(pim) === pim0 && !R.freeClaim(ctx, "crew1"), `pim files Branch 19's free claim (${pim0} cr kept)`);
  // A claim struck off in the march returns the fee to the purse that paid it.
  const held = ctx.state.lines.find((l) => !l.holder && !R.claimsFor(ctx, l.id).length && R.fileableHearing(ctx, l)! - ctx.state.clock.shift > R.CLOSE)!;
  held.holder = crew0; R.slice(ctx).keptBy[held.id] = "you";
  const fitch = ctx.state.residents.find((r) => r.name === "fitch")!.id;
  ctx.credit(fitch, R.CLAIM_FEE, "check: fee in hand");
  const fitch0 = ctx.purse(fitch);
  const cF = R.mayFile(ctx, "crew1", held).ok ? R.understudyFile(ctx, fitch, held.id) : null;
  check(!!cF && ctx.purse(fitch) === fitch0 - R.CLAIM_FEE, `fitch pays the fee on a claim against a held line (${ctx.purse(fitch)} cr)`);
  ctx.setMod(MOD.auditMarch, 1, "check");
  world.soundWhistle();
  check(!R.slice(ctx).claims.some((c) => c.id === cF?.id) && ctx.purse(fitch) >= fitch0, `struck off in the march, the fee goes back to fitch (${ctx.purse(fitch)} cr)`);
  ctx.clearMod(MOD.auditMarch, "check");
  // Next week the crew still holds a line, so nothing is free; a crew with none has its claim again.
  while (ctx.week() < 2) world.soundWhistle();
  check(!R.freeClaim(ctx, crew0) && R.feeFor(ctx, crew0) === R.CLAIM_FEE, "a crew holding a line pays the fee");
  check(ctx.state.lines.some((l) => l.holder === "crew1") || R.freeClaim(ctx, "crew1"), "a crew with no line has a free claim each week");
}

// Patterns given to the person, from a slip (goals) and for tape (the ticket office), are sparred on the bench, never fielded.
{
  const world = new World(newWorld(1961, "you", 6));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  check(Bench.patternsGiven(ctx).length === 0, "with no goals or ticket office slice, no patterns and no fault");
  const mara = ctx.state.residents.find((r) => r.name === "mara")!.id, pim = ctx.state.residents.find((r) => r.name === "pim")!.id;
  const ram = EB.stockBench("ram");
  (ctx.state.places as Record<string, unknown>).goals = { nb: { patterns: [{ from: mara, to: "you", name: "BRADAWL", kind: "ram", build: ram, abs: 4 }, { from: "you", to: mara, name: "TIN OPENER", kind: "saw", abs: 4 }, "junk"] } };
  (ctx.state.places as Record<string, unknown>).progress = { patterns: { you: [{ id: "p1", from: pim, to: "you", era: 1, shift: 6, machine: { name: "SLOW COACH", kind: "hammer" }, card: [], trials: 0 }, null] } };
  const ps = Bench.patternsGiven(ctx);
  check(ps.length === 2 && ps.some((p) => p.from === mara && p.how === "cut on a slip") && ps.some((p) => p.from === pim && p.how === "given for tape"), `both patterns given to the person are listed, and only those (${ps.map((p) => p.name).join(", ")})`);
  const f = Bench.patternFighter(ctx, ps.find((p) => p.from === mara)!);
  check(f.owner === undefined && f.kind === "ram" && JSON.stringify(f.build) === JSON.stringify(ram), "a pattern spars as cut, and belongs to nobody");
  ctx.state.player.charge = 81;
  const t = Bench.tryOut(ctx, Bench.benchDraft(ctx), f);
  check(!!t && t.b.name === "BRADAWL" && ctx.state.player.charge === 81 - R.PRACTICE_CHARGE, "a watched trial against the pattern costs the practice charge");
  const job = Bench.startFifty(ctx, Bench.benchDraft(ctx), f)!;
  while (!job.step(25)) { /* step */ }
  check(job.played === Bench.SERIES_N, "and fifty unwatched trials run against it");
  for (let i = 0; i < 12; i++) world.soundWhistle();
  check(!ctx.state.fixtures.some((x) => [x.a, x.b].some((y) => y.id.startsWith("pattern-"))), "no fixture ever fields a pattern");
}

// One job a shift: the person's machine is never entered at two hearings at one whistle.
{
  const world = new World(newWorld(7, "you", 24));
  world.use([audit, lines]);
  const ctx: Ctx = world.ctx;
  let twice = 0;
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    world.soundWhistle();
    ctx.state.player.charge = 81;
    if (ctx.state.player.credits < 1000) ctx.addCredits(1000, "check: fees in hand");
    for (const l of ctx.state.lines) if (!l.holder && R.canFile(ctx, l).ok) R.fileClaim(ctx, l.id);
    for (const fx of R.auditClaims(ctx)) if (R.canStand(ctx, fx, "bench").ok) R.standFor(ctx, fx.id);
    // What the person pressed for: their claims and their stands for other crews. (A keeper meets whatever is filed on
    // its line; nobody else's filing is refused for it.)
    const at: Record<number, number> = {};
    for (const c of R.slice(ctx).claims) if ((c.entrant ?? c.who) === "you" && c.crewId !== "company") at[c.hearing] = (at[c.hearing] ?? 0) + 1;
    for (const id of Object.keys(R.slice(ctx).stands ?? {})) { const f = ctx.state.fixtures.find((x) => x.id === id && !x.result); if (f) at[f.shift] = (at[f.shift] ?? 0) + 1; }
    twice += Object.values(at).filter((n) => n > 1).length;
  }
  check(twice === 0, `a resident who files and stands at every chance is never entered twice at one whistle (${twice})`);
}

// Two crews claim one line at one whistle: each claim's row joins its own hearing, never the other crew's (fixer2, fault 1).
{
  const world = new World(newWorld(1961, "you", 6));
  world.use([lines, tote]);
  const ctx: Ctx = world.ctx;
  const pim = ctx.state.residents.find((r) => r.name === "pim")!.id;
  const line = ctx.state.lines.find((l) => !l.holder && R.canFile(ctx, l).ok && R.mayFile(ctx, "crew1", l).ok && !R.busyAt(ctx, pim, R.fileableHearing(ctx, l)!, l.id))!;
  const theirs = R.understudyFile(ctx, pim, line.id);
  const filed = R.fileClaim(ctx, line.id);
  const yours = R.yourClaims(ctx).find((c) => c.lineId === line.id);
  check(!!theirs && filed.ok && !!yours && theirs.hearing === yours.hearing, `pim and the person both claim Line ${line.id} at one whistle (${filed.why})`);
  // Both are posted once the whistle is the line's next hearing; the docket stays open past that.
  while (yours && theirs && !(yours.fixtureId && theirs.fixtureId) && yours.hearing - ctx.state.clock.shift > R.CLOSE) world.soundWhistle();
  const fy = yours && R.claimFixture(ctx, yours), ft = theirs && R.claimFixture(ctx, theirs);
  check(!!fy && !!ft && fy.id !== ft.id && fy.a.owner === "you" && ft.a.owner === pim, `each claim joins its own hearing (${fy?.a.name} against ${fy?.b.name}; ${ft?.a.name} against ${ft?.b.name})`);
  check(!!fy && TM.barredWhy(ctx, fy, "a") === undefined, `the person may back their own entry on their own hearing (${fy && TM.barredWhy(ctx, fy, "a")})`);
}

// ---------------------------------------------------------------- rivals: the crew across the way, aimed claims, deeds

// The streets that face each other, from the town as built: Branch 07 and 19, 12 and 23, 31 and 36; an empty street has none.
{
  const w6 = new World(newWorld(42, "you", 6)), c6 = w6.use([lines]).ctx;
  check(R.rivalOf(c6, "crew0") === "crew1" && R.rivalOf(c6, "crew1") === "crew0", `Branch 07 and Branch 19 face each other (${R.rivalOf(c6, "crew0")})`);
  check(R.acrossText(c6) === "Across the way: Branch 19, no line.", `the yard says it once: "${R.acrossText(c6)}"`);
  const w24 = new World(newWorld(42, "you", 24)), c24 = w24.use([lines]).ctx;
  const pairs = c24.state.crews.map((c) => `${c.branch}:${c24.crew(R.rivalOf(c24, c.id) ?? "")?.branch}`).join(" ");
  check(pairs === "7:19 19:7 12:23 23:12 31:36 36:31", `every crew of 24 has its rival (${pairs})`);
  const w3 = new World(newWorld(42, "you", 3)), c3 = w3.use([lines]).ctx;
  check(c3.state.crews.every((c) => !R.rivalOf(c3, c.id) || c3.state.crews.some((x) => x.id === R.rivalOf(c3, c.id))) && R.acrossText(c3) === (R.rivalOf(c3, c3.state.player.crewId) ? R.acrossText(c3) : ""), "a crew whose street opposite is empty has no rival, and the yard says nothing");
}

// A rival's line is weighed first where mayFile allows; then a crew held in grudge; a crew already facing a resident's claim that week, last.
{
  const world = new World(newWorld(42, "you", 24));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  const mara = ctx.state.residents.find((r) => r.crewId === "crew0" && !r.isPlayer)!.id;
  const fileable = ctx.state.lines.filter((l) => !l.holder && R.fileableHearing(ctx, l) !== null);
  const [lr, lg, lx] = fileable;
  lr!.holder = "crew1"; lg!.holder = "crew2"; lx!.holder = "crew4";
  check(R.mayFile(ctx, "crew0", lr!).ok && R.mayFile(ctx, "crew0", lg!).ok, "the person's crew may file on both");
  let first = 0, n = 0;
  for (let k = 0; k < 200; k++) { n++; if (R.weighs(ctx, mara, mulberry(k))[0]?.id === lr!.id) first++; }
  check(first === n, `Branch 19's line is weighed first every time (${first} of ${n})`);
  // A grudge against Branch 12: a slight from each of its members.
  for (const m of ctx.crew("crew2")!.members) ctx.did(m, mara, -2, "check: a slight");
  check(R.regardCrew(ctx, mara, "crew2") < 0 && R.regardCrew(ctx, mara, "crew4") === 0, `mara bears Branch 12 a grudge (${R.regardCrew(ctx, mara, "crew2")})`);
  let second = 0;
  for (let k = 0; k < 200; k++) { const look = R.weighs(ctx, mara, mulberry(k)); if (look[1]?.id === lg!.id) second++; }
  check(second === 200, `then the line of the crew held in grudge (${second} of 200)`);
  // Branch 19's line now faces a resident's claim heard that week: nobody piles on, and it goes to the back.
  const pim = ctx.crew("crew3")!.members[0]!;
  ctx.credit(pim, R.CLAIM_FEE, "check: fee in hand");
  check(!!R.understudyFile(ctx, pim, lr!.id), "Branch 23 files on Branch 19's line");
  let last = 0;
  for (let k = 0; k < 200; k++) { const look = R.weighs(ctx, mara, mulberry(k)); if (look[0]?.id === lg!.id && !look.slice(0, 2).some((l) => l.id === lr!.id)) last++; }
  check(last === 200, `a crew already facing a resident's claim that week is weighed after the rest (${last} of 200)`);
  // mayFile still rules: once the person's crew holds more lines than Branch 19, its line is not weighed at all.
  const more = ctx.state.lines.filter((l) => !l.holder).slice(0, 2);
  for (const l of more) l.holder = "crew0";
  check(!R.weighs(ctx, mara, mulberry(1)).some((l) => l.id === lr!.id), "a rival holding fewer lines than the crew is not weighed (mayFile is unchanged)");
}

// ctx.did is recorded once for a claim against a held line, once more when the line is taken, and once for a stand.
{
  const world = new World(newWorld(42, "you", 6));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  const mara = ctx.state.residents.find((r) => r.name === "mara")!.id;
  const them = ctx.crew("crew1")!.members;
  const now = ctx.state.clock.shift;
  const line = ctx.state.lines.find((l) => !l.holder && R.fileableHearing(ctx, l) === R.hearingAfter(l, now) && R.hearingAfter(l, now) - now >= 5)!;
  line.holder = "crew1"; line.heldSince = now;
  R.slice(ctx).keptBy[line.id] = "";
  const tally = (by: string, to: string) => ctx.state.between?.[`${by}>${to}`];
  const c = R.understudyFile(ctx, mara, line.id, "you")!;
  check(!!c && them.every((m) => tally(mara, m)?.n === -1 && tally(mara, m)?.why.length === 1 && tally(mara, m)?.why[0]?.t === `filed against Line ${line.id}`), `a claim on Branch 19's line is one deed against each of its members (${JSON.stringify(tally(mara, them[0]!))})`);
  check(them.every((m) => ctx.regard(m, mara) < 0), `and cools them toward mara (${ctx.regard(them[0]!, mara)})`);
  const ask = c.ask!;
  ctx.emit(EV.answer, { id: ask.id, who: "you", kind: "stand", ref: ask.ref, from: mara });
  const stood = tally("you", mara);
  check(stood?.n === 2 && stood.why.length === 1 && /^stood \S.* for your claim on /.test(stood.why[0]!.t), `a stand is one deed of 2 for the filer (${JSON.stringify(stood)})`);
  check(ctx.regard(mara, "you") === 4, `and warms mara toward the person: crew-mates at 2, and 2 more (${ctx.regard(mara, "you")})`);
  ctx.emit(EV.answer, { id: ask.id, who: "you", kind: "stand", ref: ask.ref, from: mara });
  check(tally("you", mara)?.why.length === 1, "a second press records nothing more");
  const fx = ctx.state.fixtures.find((f) => f.id === c.fixtureId)!;
  while (!fx.result) world.soundWhistle();
  check(line.holder === "crew0", `the line nobody kept is walked over (${fx.result.summary})`);
  check(them.every((m) => tally(mara, m)?.n === -2 && tally(mara, m)?.why.length === 2 && tally(mara, m)?.why[0]?.t === `took Line ${line.id} from your crew`), `taken, it is one deed more against each (${JSON.stringify(tally(mara, them[0]!))})`);
  check(!tally("you", them[0]!), "the person, who stood and did not file, did nothing against Branch 19");
  // Keeping a mate's line while their lamp is out, and clearing a stray beside another crew's line, are deeds done for them.
  const mine = ctx.state.lines.find((l) => l.holder === "crew0")!;
  R.slice(ctx).keptBy[mine.id] = mara;
  ctx.state.lamps[mara] = ctx.now() - 30;
  check(R.relieve(ctx, mine.id, "you").ok && tally("you", mara)?.n === 3 && tally("you", mara)?.why[0]?.t === `kept Line ${mine.id} for you while your lamp was out`, `keeping mara's line with her lamp out is a deed for her (${JSON.stringify(tally("you", mara))})`);
  const theirs = ctx.state.lines.find((l) => !l.holder)!;
  theirs.holder = "crew1";
  ctx.state.strays.push({ name: "OLD NICK", kind: "saw", grade: "A", wokenBy: "crew1", level: 0, lineId: theirs.id, hoard: {}, bounty: 0 });
  for (let k = 0; k < 8 && ctx.state.strays.length; k++) { ctx.state.player.charge = 81; R.clearStray(ctx, "OLD NICK"); }
  check(!ctx.state.strays.length && them.every((m) => tally("you", m)?.n === 1), "clearing a stray beside Branch 19's line is a deed for each of its members");
}

// Item 5 of the rivals brief: an idle era at 6, 12 and 24 people, the yard and the Audit in play, each understudy in town
// paid a shift's wage as the main loop above does (with no trade, nobody could pay a fee). How many lines pass between
// crews, how many residents' claims the person's crew's lines face when it is made to hold two from week 2, and the
// most claims any crew's lines face. Measured on seeds 1961, 7 and 42 with every system (--all), one tree of other places
// held still: before the claims were aimed, 1, 12 and 31 lines passed between crews at 6, 12 and 24 people; after, 5, 11
// and 41. The person's crew holding two lines faced 4, 7 and 12 residents' claims in the era before, 5, 10 and 16 after
// (at 24, 0.76 a week held). The idle (no-wage) era above still shows 0 or 1: there nobody can pay a fee once their crew
// holds a line.
{
  const SEEDS = all ? [1961, 7, 42] : [1961, 7];
  for (const hold of [false, true]) {
    for (const people of [6, 12, 24]) {
      let between = 0, simClaims = 0, vsHeld = 0, rival = 0, yours = 0, crewWeeks = 0, crewClaims = 0, worstLine = 0, worstCrew = 0;
      const pooled: Record<string, { n: number; lw: number }> = {};
      for (const seed of SEEDS) {
        const world = new World(newWorld(seed, "you", people));
        world.use(all ? SYSTEMS : [audit, lines]);
        const ctx: Ctx = world.ctx, crew0 = ctx.state.player.crewId;
        ctx.on(EV.lineTaken, (p: { crewId: string; fromCrewId: string | null }) => { if (p.fromCrewId && p.crewId !== "company") between++; });
        const seen = new Set<string>(), faced: Record<string, number> = {}, weeks: Record<string, Set<number>> = {}, lineWh: Record<string, number> = {};
        for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
          if (hold && ctx.state.clock.shift === SHIFTS_PER_WEEK) {
            for (const l of ctx.state.lines.filter((x) => !x.holder).slice(0, 2)) { l.holder = crew0; l.heldSince = ctx.state.clock.shift; R.slice(ctx).keptBy[l.id] = "you"; }
          }
          world.soundWhistle();
          if (!all) for (const r of ctx.state.residents) if (!r.isPlayer && ctx.present(r.id)) ctx.credit(r.id, SHIFT_WAGE, "check: a shift's wage");
          for (const l of ctx.state.lines) if (l.holder) { (weeks[l.holder] ??= new Set()).add(ctx.week()); lineWh[l.holder] = (lineWh[l.holder] ?? 0) + 1; }
          for (const c of R.slice(ctx).claims) {
            if (c.crewId === "company" || c.who === "you" || seen.has(c.id)) continue;
            seen.add(c.id);
            simClaims++;
            const h = ctx.state.lines.find((l) => l.id === c.lineId)?.holder;
            if (!h || h === c.crewId) continue;
            vsHeld++;
            faced[h] = (faced[h] ?? 0) + 1;
            if (h === crew0) yours++;
            if (R.rivalOf(ctx, c.crewId) === h) rival++;
          }
        }
        for (const cr of Object.keys(weeks)) {
          crewClaims += faced[cr] ?? 0; crewWeeks += weeks[cr]!.size;
          worstCrew = Math.max(worstCrew, (faced[cr] ?? 0) / weeks[cr]!.size);
          pooled[cr] = { n: (pooled[cr]?.n ?? 0) + (faced[cr] ?? 0), lw: (pooled[cr]?.lw ?? 0) + lineWh[cr]! / SHIFTS_PER_WEEK };
        }
      }
      // A line a week, each crew's figure over the towns together: one crew that held a line for a few whistles and met a
      // claim in them is not a crew pressed every week.
      for (const p of Object.values(pooled)) worstLine = Math.max(worstLine, p.n / p.lw);
      const yourWeeks = hold ? SEEDS.length * 7 : 0;
      console.log(`rivals, ${hold ? "the person's crew holding two lines from week 2" : "idle era"}, ${people} people, ${SEEDS.length} seeds: ${simClaims} understudy claims, ${vsHeld} against a held line (${rival} against the rival), ${between} lines passed between crews; the person's crew faced ${yours}${hold ? ` (${(yours / yourWeeks).toFixed(2)} a week held)` : ""}; any crew ${(crewClaims / Math.max(1, crewWeeks)).toFixed(2)} a week held on the mean, the most for one crew in one town ${worstCrew.toFixed(2)} a week; the most for one crew over the towns ${worstLine.toFixed(2)} a line a week`);
      if (people >= 12) check(between >= SEEDS.length, `${people} people: lines pass between crews in an idle era (${between} over ${SEEDS.length} towns)`);
      if (people >= 12) check(rival >= 1, `${people} people: crews file on the crew across the way (${rival})`);
      if (hold) check(yours / yourWeeks <= 1, `${people} people: the person's crew's two lines face no more than one residents' claim a week on the mean (${yours} in ${yourWeeks} weeks)`);
      check(crewClaims / Math.max(1, crewWeeks) <= 1, `${people} people: a crew's lines face no more than one residents' claim a week on the mean (${(crewClaims / Math.max(1, crewWeeks)).toFixed(2)})`);
      check(worstLine <= 1, `${people} people: no crew's lines face more than one residents' claim a line a week over the towns (${worstLine.toFixed(2)})`);
    }
  }
}

// The Tote: a punter who stands well with a machine's owner backs it clearly more often than one who has been slighted.
{
  const world = new World(newWorld(42, "you", 24));
  world.use([lines, tote]);
  const ctx: Ctx = world.ctx;
  const byCrew = (id: string) => ctx.crew(id)!.members.filter((m) => m !== "you");
  const punter = { ...ctx.resident(byCrew("crew2")[0]!)!, habit: "punter" as const };
  const ownerA = byCrew("crew3")[0]!, ownerB = byCrew("crew4")[0]!;
  const fx = { id: "rivals.check", shift: ctx.state.clock.shift + 9, title: "Exhibition, the town ground", by: "check", stake: "", seed: 1,
    a: ctx.engine.stock("saw", { id: "ra", name: "RA", owner: ownerA }), b: ctx.engine.stock("saw", { id: "rb", name: "RB", owner: ownerB }) };
  ctx.state.fixtures.push(fx);
  const backsA = (weight: number, other = fx.b.owner) => {
    ctx.state.between = {};
    if (weight) ctx.did(ownerA, punter.id, weight, "check");
    fx.b.owner = other;
    let a = 0, n = 0;
    for (let k = 0; k < 400; k++) {
      const t = TT.newTote();
      t.markets[fx.id] = TT.openMarket(fx.id, 0.5);
      ctx.credit(punter.id, 500, "check: stake in hand");
      for (const s of TT.punterBets(t, TM.desk(ctx), [punter], mulberry(9000 + k))) { n++; if (s.legs[0]!.side === "a") a++; }
    }
    return { a, n, r: a / Math.max(1, n) };
  };
  const hi = backsA(6), lo = backsA(-3), even = backsA(0);
  console.log(`tote: a punter backs the machine of an owner it stands well with ${Math.round(hi.r * 100)}% of ${hi.n} slips, a stranger's ${Math.round(even.r * 100)}%, one who slighted it ${Math.round(lo.r * 100)}%`);
  check(hi.n > 200 && lo.n > 200, `enough slips to judge (${hi.n}, ${lo.n})`);
  check(hi.r >= lo.r + 0.3, `high regard backs the owner's machine clearly more often than low (${Math.round(hi.r * 100)}% to ${Math.round(lo.r * 100)}%)`);
  check(hi.r > even.r && even.r > lo.r, "and a stranger's in between");
  // One resident-owned machine against the Company's unit: backed or opposed by that one regard.
  const one = backsA(6, "company"), cold = backsA(-3, "company");
  check(one.r >= cold.r + 0.3, `one resident's machine against a Company unit is backed by regard alone (${Math.round(one.r * 100)}% to ${Math.round(cold.r * 100)}%)`);
  // Nothing about a fight between two Company units changes: the side is the form's, as before.
  fx.a.owner = "company"; fx.b.owner = "company";
  check(TT.regardShare(TM.desk(ctx), punter.id, fx) === null, "a fight with no resident's machine is not leaned at all");
}

console.log(failures ? `FAILED: ${failures}` : "ok");
process.exit(failures ? 1 : 0);
