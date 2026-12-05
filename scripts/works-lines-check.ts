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
import * as R from "../works/places/lines/rules";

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

console.log(failures ? `FAILED: ${failures}` : "ok");
process.exit(failures ? 1 : 0);
