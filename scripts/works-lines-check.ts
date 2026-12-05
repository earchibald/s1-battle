/**
 * Headless check of the yard (works/places/lines): a simulated era with the player filing claims with a stock machine.
 *
 *   npx tsx scripts/works-lines-check.ts [--seeds 1961,7,42] [--all]
 *
 * Asserts: lines change hands; every hearing is posted at least three shifts ahead and has its result filled when due;
 * old fixtures are pruned; the player's stock machine wins the easy lines (Class A to C) far more often than the hard ones
 * (Class F and up); strays at the lines can be cleared; the demo board builds; state stays JSON.
 */
import { World, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx } from "../works/core/types";
import { CLASSES } from "../works/engine/api";
import { SYSTEMS } from "../works/systems";
import { lines } from "../works/places/lines/index";
import { tote } from "../works/places/tote/index";
import * as TM from "../works/places/tote/model";
import * as R from "../works/places/lines/rules";
import * as Bench from "../works/places/lines/bench";
import * as EB from "../works/engine/bench";

const args = process.argv.slice(2);
const seeds = (args.includes("--seeds") ? args[args.indexOf("--seeds") + 1]! : "1961,7,42").split(",").map(Number);
const all = args.includes("--all");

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
      const mineA = b.aCrew === crew, mineB = b.bCrew === crew;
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
  check(ctx.state.player.store.plate >= 6 && ctx.state.player.credits >= 650, "bounty and hoard paid into the store");
  ctx.state.player.charge = 81;
  const p = R.practice(ctx, "I", "saw");
  check(!!p && ctx.state.player.charge === 81 - R.PRACTICE_CHARGE, "a practice bout costs its charge");
  ctx.state.player.brass = 20;
  check(R.buyShed(ctx, "hammer", "second fiddle") && R.slice(ctx).shed?.name === "SECOND FIDDLE", "a second machine in the shed");
  check(R.buyReentry(ctx) && R.slice(ctx).reentry === 1, "a re-entry slip");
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
  const easyLine = [...ctx.state.lines].filter((l) => !l.holder).sort((x, y) => R.classIdx(x.gang.grade) - R.classIdx(y.gang.grade))[0]!;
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
  // A claim filed with the shed machine is fought by it and entered on its record, not the bench machine's.
  const shedLine = [...ctx.state.lines].filter((l) => !l.holder && R.canFile(ctx, l).ok).sort((x, y) => R.classIdx(x.gang.grade) - R.classIdx(y.gang.grade))[0];
  if (shedLine) {
    ctx.state.player.charge = 81;
    ctx.addCredits(R.CLAIM_FEE, "check: fee in hand");
    check(R.fileClaim(ctx, shedLine.id, "shed").ok, "a claim is filed with the shed machine");
    const benchBefore = Bench.recordOf(ctx, "bench").length;
    for (let i = 0; i < 24 && !Bench.recordOf(ctx, "shed").some((e) => e.what === "hearing"); i++) world.soundWhistle();
    const sh = Bench.recordOf(ctx, "shed").find((e) => e.what === "hearing");
    check(!!sh && sh.lineId === shedLine.id && Bench.recordOf(ctx, "bench").filter((e) => e.lineId === shedLine.id).length === 0 && Bench.recordOf(ctx, "bench").length >= benchBefore, `the shed machine's hearing on Line ${shedLine.id} is on the shed's record`);
    if (sh) console.log(`  shed: ${Bench.entryWords(sh)} | ${Bench.formLine(ctx, "shed")}`);
  } else check(false, "a line to file on with the shed machine");

  // The Keeper list: with the order loaded, the shed machine stands against the kinds it names.
  const mine = ctx.state.lines.find((l) => l.holder === ctx.state.player.crewId) ?? easyLine;
  mine.holder = ctx.state.player.crewId;
  R.slice(ctx).keeperIs = "bench";
  R.slice(ctx).claims.push({ id: "check.kl", lineId: mine.id, crewId: "company", who: "company", grade: "C", hearing: R.hearingAfter(mine, ctx.state.clock.shift), filed: ctx.state.clock.shift });
  check(R.holderEntry(ctx, mine).name === ctx.state.player.bot.name, "without the order the bench machine stands");
  ctx.state.flags["order.foreman.bench.2"] = true;
  ctx.state.flags["order.foreman.bench.2.shed"] = mine.gang.kind;
  check(R.holderEntry(ctx, mine).name === "ODD JOB", `with the Keeper list naming ${mine.gang.kind}, the shed machine stands against a ${mine.gang.kind}`);
  ctx.state.flags["order.foreman.bench.2.shed"] = ctx.engine.kinds.find((k) => k !== mine.gang.kind)!;
  check(R.holderEntry(ctx, mine).name === ctx.state.player.bot.name, "and the bench machine against a kind the list does not name");
  R.slice(ctx).claims = R.slice(ctx).claims.filter((c) => c.id !== "check.kl");
  delete ctx.state.flags["order.foreman.bench.2"]; delete ctx.state.flags["order.foreman.bench.2.shed"];
  check(JSON.stringify(JSON.parse(JSON.stringify(R.slice(ctx)))) === JSON.stringify(R.slice(ctx)), "the record and the shed's sheet are plain JSON");
}

// Entries by rule (the Foreman's third bench ticket): the order names the line and one press files it. The whistle
// files nothing, because a standing order must not make the daily visit (progress.md).
{
  const world = new World(newWorld(42));
  world.use([lines]);
  const ctx: Ctx = world.ctx;
  ctx.state.player.charge = 81;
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
  const c0 = ctx.state.player.charge, cr0 = ctx.state.player.credits;
  const r = R.fileByRule(ctx);
  const claim = R.yourClaims(ctx).find((c) => c.lineId === r.lineId);
  check(r.ok && r.lineId === want?.id && !!claim && claim.who === "you", `one press files the claim on Line ${r.lineId} (${r.why})`);
  check(ctx.state.player.charge === c0 - R.CLAIM_CHARGE && ctx.state.player.credits === cr0 - R.CLAIM_FEE, "at the usual charge and transfer fee");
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

console.log(failures ? `FAILED: ${failures}` : "ok");
process.exit(failures ? 1 : 0);
