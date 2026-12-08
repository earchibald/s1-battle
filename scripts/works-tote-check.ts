/**
 * Headless check of the Tote (works/places/tote).
 *
 *  1. Pools pay out to the credit.
 *  2. The three punter figures on a long run of town ground bouts priced from public knowledge: the book's keep
 *     against a random punter, against a punter who reads the form book, and against the best legal line (the form
 *     reader who bets only where the read says the price is value).
 *  3. The price reads public facts only, and the book's rules: the price shown is the price paid, the limits after the
 *     tenfold scaling, prices shortening, multiples, own machine, the refit cheat, the early close.
 *  4. Seeds: the Tote's bouts have none until the bell, other fights move with the tape, a fought fight keeps its seed.
 *  5. A slip's life from placing to settling: open, closed, fought, paid.
 *  6. Neighbours' slips: shown only once a fight closes.
 *  7. The Audit's card, and a void claim returning its stakes.
 *  8. A whole era with a random player: credits conserved at every whistle and through the Audit, nothing written off.
 *  9. Determinism: the same town and the same player give the same Tote, credit for credit.
 *
 *   npx tsx scripts/works-tote-check.ts [--seed N] [--fixtures 2000]
 */
import { World, mulberry, newWorld } from "../works/core/world";
import { SHIFTS_PER_ERA, type Fixture } from "../works/core/types";
import { EV } from "../works/core/keys";
import { CLASSES, type Fighter, type Kind } from "../works/engine/api";
import { readFileSync, writeFileSync } from "node:fs";
import { keptChance, machineKey, pairAt } from "../works/places/tote/chance";
import { ODDS_KEYS, ODDS_N } from "../works/places/tote/odds";
import { engine, garage } from "../works/engine/index";
import { tote } from "../works/places/tote/index";
import { fightReport, noteFight, readChance } from "../works/places/tote/form";
import {
  ERA_END, auditCard, backers, barredWhy, board, docket, enterChallenge, fileRead, follow, mySlips, neighbourSlips, openChallenges, openMarkets, placeSlip,
  publicChance, quoteSlip, rowOf, settleAll, slice, standingBets, stripLine, type Row,
} from "../works/places/tote/model";
import {
  RULES, decimal, earlyOpen, formKey, hash, isSealed, mostAt, net, newTote, poolOpen, offer, openMarket, place, quote, residentMachine, returnAt, seedOf, settlePool,
  type Desk, type Frac, type Purse, type Side, type ToteState,
} from "../works/places/tote/rules";

const args = process.argv.slice(2);
const argN = (name: string, d: number) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) || d : d);
const seed = argN("--seed", 1961);
const nFixtures = argN("--fixtures", 2000);
/** `--people 6`: how many houses are occupied in the towns played here (3, 6, 12 or 24). */
const people = argN("--people", 24);
const town = (s: number) => newWorld(s, "you", people);

// ------------------------------------------------------------ 0. the kept trial fights (works/places/tote/odds.ts)
// `--bake [--part i --of n] --out file.json` fights every pairing of the machines the public can know (a stock pattern
// built to 51, 54, 57 or 60 points, or a Company unit of a kind and a class) by `engine.winChance`, as the Tote would at
// a whistle; `--merge a.json b.json ...` writes odds.ts from the parts. Run the parts side by side: about 15 minutes in one.
const BAKE_POINTS = [51, 54, 57, 60];
function oddsUniverse(): Fighter[] {
  const u: Fighter[] = [];
  for (const kind of engine.kinds) for (const points of BAKE_POINTS) u.push(engine.stock(kind, { id: `u-${kind}-${points}`, name: "U", points }));
  for (const kind of engine.kinds) for (const g of CLASSES) u.push(engine.company(kind, g, { id: `u-${kind}-${g}`, name: "U" }));
  return u;
}
if (args.includes("--bake")) {
  const part = argN("--part", 0), of = argN("--of", 1), out = args[args.indexOf("--out") + 1] ?? `/tmp/tote-odds-${part}.json`;
  const u = oddsUniverse(), keys = u.map(machineKey), got: Record<number, number> = {};
  if (new Set(keys).size !== keys.length) throw new Error("two machines of the set share a key");
  const t0 = Date.now();
  for (let i = 0, k = 0; i < u.length; i++) for (let j = i; j < u.length; j++, k++) if (k % of === part) got[k] = engine.winChance(u[i]!, u[j]!);
  writeFileSync(out, JSON.stringify({ keys, n: ODDS_N, got }));
  console.log(`baked part ${part} of ${of}: ${Object.keys(got).length} pairings in ${Math.round((Date.now() - t0) / 1000)} s, to ${out}`);
  process.exit(0);
}
if (args.includes("--merge")) {
  const files = args.slice(args.indexOf("--merge") + 1).filter((a) => !a.startsWith("--"));
  const parts = files.map((f) => JSON.parse(readFileSync(f, "utf8")) as { keys: string[]; n: number; got: Record<string, number> });
  const keys = parts[0]!.keys, size = (keys.length * (keys.length + 1)) / 2;
  if (parts.some((p) => JSON.stringify(p.keys) !== JSON.stringify(keys))) throw new Error("the parts were baked over different sets");
  const all: Record<number, number> = {};
  for (const p of parts) for (const [k, v] of Object.entries(p.got)) all[Number(k)] = v;
  let s48 = "";
  const raw: Record<number, number> = {};
  for (let k = 0; k < size; k++) {
    const p = all[k];
    if (p === undefined) throw new Error(`pairing ${k} is missing from the parts`);
    const q = Math.round(p * 48);
    // A share of 24 fights, a draw counting half, is a whole number of 48ths; anything else (a larger sample the engine
    // keeps) is written as it is.
    if (q / 48 === p) s48 += String.fromCharCode(48 + q); else { s48 += "~"; raw[k] = p; }
  }
  const file = new URL("../works/places/tote/odds.ts", import.meta.url);
  writeFileSync(file, [
    "/**",
    " * The kept trial fights (see chance.ts): every pairing of the machines the public can know, fought by `engine.winChance`",
    " * as the Tote would at a whistle. Made by `npx tsx scripts/works-tote-check.ts --bake`, then `--merge`; not edited by hand.",
    ` * ${keys.length} machines, ${size} pairings, made ${new Date().toISOString().slice(0, 10)}.`,
    " */",
    `export const ODDS_N = ${parts[0]!.n};`,
    `export const ODDS_KEYS: string[] = ${JSON.stringify(keys)};`,
    "/** Pairing (i, j), i <= j, at i * n - i * (i - 1) / 2 + (j - i): the chance that i wins, in 48ths from \"0\", or \"~\" for ODDS_RAW. */",
    `export const ODDS48 = ${JSON.stringify(s48)};`,
    `export const ODDS_RAW: Record<number, number> = ${JSON.stringify(raw)};`,
    "",
  ].join("\n"));
  console.log(`merged ${files.length} parts: ${size} pairings, ${Object.keys(raw).length} kept as written, to works/places/tote/odds.ts`);
  process.exit(0);
}

let checks = 0, failed = 0;
function ok(cond: unknown, what: string): void {
  checks++;
  if (!cond) { failed++; console.error(`  FAIL: ${what}`); }
}
// The kept trial fights are the engine's own answers: the set's keys match, and a sample fought afresh agrees. A change
// to the engine's fights fails here, and `--bake` makes the table again.
{
  const u = oddsUniverse();
  ok(ODDS_KEYS.length === u.length && u.every((f, i) => ODDS_KEYS[i] === machineKey(f)), `odds.ts holds the ${u.length} machines of the public set in order (has ${ODDS_KEYS.length}): run --bake and --merge`);
  ok(ODDS_N === 24, "the kept trial fights are 24 a pairing, as the Tote's price");
  if (ODDS_KEYS.length === u.length) {
    const t0 = Date.now();
    for (const [i, j] of [[0, 1], [5, 33], [29, 70], [44, 90], [17, 17], [62, 3]] as [number, number][]) {
      const kept = keptChance(u[i]!, u[j]!), fresh = engine.winChance(u[i]!, u[j]!);
      ok(kept === fresh, `kept chance for ${ODDS_KEYS[i]} against ${ODDS_KEYS[j]} is ${kept}, fought afresh ${fresh}: the engine has changed, run --bake`);
    }
    ok(pairAt(2, 5) === 2 * u.length - 1 + 3, "the triangle's index");
    console.log(`odds: ${u.length} machines kept, a sample of 6 agrees with fresh trial fights (${Date.now() - t0} ms)`);
  }
}

const sumBank = (t: ToteState) => t.bank.escrow + t.bank.house + t.bank.chest;
/** Every understudy's purse in the core: the Tote keeps none of its own. */
const purses = (w: World) => Object.values(w.state.purses ?? {}).reduce((n, x) => n + x, 0);
const residentStakes = (t: ToteState) => Object.entries(t.era.tally).filter(([w]) => w !== "you").reduce((n, [, x]) => n + x.staked, 0);
const openStakes = (t: ToteState) => t.slips.filter((s) => s.status === "open").reduce((n, s) => n + s.stake, 0);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const nullPurse: Purse = { take: () => true, give: () => {} };
const deskOf = (fixtures: Fixture[], now = 0): Desk => ({ fixtures, now, eraEnd: ERA_END, purse: nullPurse, crewOf: () => undefined });

// ------------------------------------------------------------ 1. pools pay out exactly
{
  const rnd = mulberry(seed);
  let exact = true, refundsExact = true, neverShort = true;
  for (let i = 0; i < 4000; i++) {
    const k = 1 + Math.floor(rnd() * 12);
    const stakes = Array.from({ length: k }, (_, j) => ({ key: `k${j}`, side: (rnd() < 0.5 ? "a" : "b") as Side, stake: 1 + Math.floor(rnd() * 500) }));
    const o: Side | "void" = rnd() < 0.05 ? "void" : rnd() < 0.5 ? "a" : "b";
    const total = stakes.reduce((n, x) => n + x.stake, 0);
    const r = settlePool(stakes, o);
    const paid = Object.values(r.pay).reduce((n, x) => n + x, 0);
    if (r.refunded) { if (paid !== total || !stakes.every((x) => r.pay[x.key] === x.stake)) refundsExact = false; continue; }
    if (paid + r.rake !== total) exact = false;
    // The rake is 5% of the pool, never more than the losing side put in; a third of it goes to the chest.
    const W = stakes.filter((x) => x.side === o).reduce((n, x) => n + x.stake, 0);
    if (r.rake !== Math.min(Math.floor((total * RULES.rakePct) / 100), total - W) || r.chest !== Math.floor(r.rake / RULES.chestDiv)) exact = false;
    // Every winner gets their share rounded down or up, and losers nothing.
    for (const x of stakes) {
      const fair = (x.stake * (total - r.rake)) / W;
      if (x.side !== o ? r.pay[x.key] !== 0 : r.pay[x.key]! < Math.floor(fair) || r.pay[x.key]! > Math.ceil(fair)) exact = false;
      if (x.side === o && r.pay[x.key]! < x.stake) neverShort = false;
    }
  }
  ok(exact, "two-sided pools pay out the pool less the rake, to the credit, in proportion to stake");
  ok(refundsExact, "one-sided and void pools return every stake in full");
  ok(neverShort, "a winning pool stake never returns less than itself");
  console.log("pools: 4000 random pools settled exactly");
}

// ------------------------------------------------------------ 2. the three punter figures
{
  // Ten machines whatever the town's size: this part measures the price, and a town of 3 or 6 has fewer than ten to try.
  const w = new World(newWorld(seed + 3));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  const rnd = mulberry(seed + 7);
  // Ten keepers' machines, built to their own (sealed) points, and the Company's gate units of two patterns. The
  // matchmaker tries five opponents and takes the closest by the catalogue, as the town ground's does.
  const residents = ctx.state.residents.filter((r) => !r.isPlayer).slice(0, 10);
  const machines: Fighter[] = residents.map((r) => {
    const m = residentMachine(r, ctx.state.residents.indexOf(r), engine.kinds);
    return engine.stock(m.kind as Kind, { id: `m-${r.id}`, name: m.name, owner: r.id, points: m.points });
  });
  const units: Fighter[] = (["saw", "flipper"] as Kind[]).flatMap((k) => (["C", "D", "E", "F"] as const).map((g) => engine.company(k, g, { id: "co", name: "GATE UNIT" })));
  const catalogueOf = (x: Fighter) => (x.grade ? x : engine.stock(x.kind, { id: x.id, name: x.name }));
  const book = { random: { stake: 0, back: 0, n: 0 }, reader: { stake: 0, back: 0, n: 0 }, best: { stake: 0, back: 0, n: 0 } };
  const STAKE = 100;
  let edgeUnseen = 0;
  for (let i = 0; i < nFixtures; i++) {
    const a = machines[Math.floor(rnd() * machines.length)]!;
    let b = a, gap = Infinity;
    for (let k = 0; k < 5; k++) {
      const c = rnd() < 0.3 ? units[Math.floor(rnd() * units.length)]! : machines[Math.floor(rnd() * machines.length)]!;
      if (c === a) continue;
      const g = Math.abs(engine.winChance(catalogueOf(a), catalogueOf(c)) - 0.5);
      if (g < gap) { gap = g; b = c; }
    }
    if (b === a) continue;
    const f: Fixture = { id: `p${i}`, shift: i, title: "Exhibition, the town ground", by: "check", a, b, seed: hash(`punters:${seed}:${i}`) % 1_000_000, stake: "" };
    const pA = publicChance(ctx, f);
    const readA = readChance(pA, t.form[formKey(a)], t.form[formKey(b)]);
    const m = openMarket(f.id, pA);
    const offers: Record<Side, Frac | null> = { a: offer(m, "a"), b: offer(m, "b") };
    const r = fightReport(a, b, f.seed);
    const back = (side: Side) => (r.winner === null ? STAKE : r.winner === side ? returnAt(STAKE, [offers[side]!]) : 0);
    const bet = (x: { stake: number; back: number; n: number }, side: Side) => { x.stake += STAKE; x.back += back(side); x.n++; };
    const offered = (["a", "b"] as Side[]).filter((s) => offers[s]);
    if (offered.length) {
      bet(book.random, offered[Math.floor(rnd() * offered.length)]!);
      const value = (s: Side) => (s === "a" ? readA : 1 - readA) * decimal(offers[s]!);
      const pick = offered.reduce((p, q) => (value(q) > value(p) ? q : p));
      bet(book.reader, pick);
      if (value(pick) > 1) bet(book.best, pick);
    }
    if (Math.abs(readA - pA) > 0.05) edgeUnseen++;
    noteFight(t, a, b, f.shift, r, pA);
  }
  const keep = (x: { stake: number; back: number }) => (x.stake - x.back) / Math.max(1, x.stake);
  console.log(`punters: ${nFixtures} town ground bouts priced from each machine as it last fought in public, ${STAKE} cr a bet at the early price`);
  console.log(`punters: the book keeps ${pct(keep(book.random))} against a random punter (${book.random.n} bets)`);
  console.log(`punters: the book keeps ${pct(keep(book.reader))} against a form-reading punter (${book.reader.n} bets)`);
  console.log(`punters: the book keeps ${pct(keep(book.best))} against the best legal line, form read and value only (${book.best.n} bets, ${Math.round(book.best.stake - book.best.back)} cr to the book)`);
  console.log(`punters: the form book moved the read more than 5 in 100 off the price on ${Math.round((100 * edgeUnseen) / nFixtures)}% of bouts`);
  ok(keep(book.random) > 0.02 && keep(book.random) < 0.2, `the book keeps a fair margin against a random punter, not a robbery (${pct(keep(book.random))})`);
  ok(keep(book.reader) < keep(book.random), "reading the form book does better than picking at random");
  ok(book.best.n > nFixtures / 10, "the form reader finds value on a fair share of bouts");
  ok(keep(book.best) > -0.08, `reading the record pays a little and is not a living (${pct(-keep(book.best))} to the punter)`);
}

// ------------------------------------------------------------ 3. public price, limits, own machine, refit, early close
{
  const w = new World(town(seed));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  const fx = board(ctx).filter((f) => earlyOpen(f, 0) && !barredWhy(ctx, f, "a") && !barredWhy(ctx, f, "b"));
  ok(fx.length >= 4, `the town ground posts a card on a fresh world (${board(ctx).length} on the board)`);

  // The price is made from public facts: a machine's sealed build and points do not move it.
  const priced = fx.filter((x) => offer(t.markets[x.id]!, "a") && offer(t.markets[x.id]!, "b"));
  const f = priced.find((x) => x.a.owner !== "company" && !x.a.grade) ?? priced[0]!;
  const p0 = publicChance(ctx, f);
  const sealed: Fixture = { ...f, a: { ...f.a, points: 45, build: { sealed: "a build nobody outside the crew has seen" } } };
  ok(publicChance(ctx, sealed) === p0, "the price does not read a sealed entry: points and build leave it where it was");
  ok(t.markets[f.id]!.pA === p0, "the market's chance is the public chance");

  const m = t.markets[f.id]!;
  const before = offer(m, "a")!;
  const credits0 = ctx.state.player.credits;
  const q = quoteSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a" }], stake: 20 });
  const r = placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a" }], stake: 20 });
  ok(r.ok && r.slip!.legs[0]!.price![0] === before[0] && r.slip!.legs[0]!.price![1] === before[1], "the slip is struck at the price shown");
  ok(q.returns === returnAt(20, [before]), "the quoted return is the return at the struck price");
  ok(ctx.state.player.credits === credits0 - 20 && t.bank.escrow === openStakes(t), "the stake goes into escrow");
  ok(RULES.fightLimit === 100 && RULES.weekLimit === 300, "the limits are 100 cr a fight and 300 cr a week, after the visit's reset");
  ok(RULES.maxReturn === 300 && RULES.liabilityCap === 3000, `no slip returns more than 300 cr and the book stands to lose at most 3,000 cr a side (${RULES.maxReturn}, ${RULES.liabilityCap})`);
  {
    // The most a slip may return binds a single: 100 cr goes on at 2/1, a longer price takes less, and the book never
    // offers a price a slip at the fight's limit could not carry to more than 300 cr.
    const tl = newTote(), fl: Fixture = { ...f, id: "long" };
    tl.markets.long = openMarket("long", 0.85);
    const long = offer(tl.markets.long!, "b")!;
    const most = mostAt([long]);
    const over = quote(tl, deskOf([fl]), { who: "you", legs: [{ fid: "long", side: "b" }], stake: RULES.fightLimit });
    ok(decimal(long) > 3 && !over.ok && new RegExp(`at most ${most} cr|${RULES.maxReturn} cr`).test(over.why ?? ""), `${RULES.fightLimit} cr at ${long.join("/")} is refused: it would return ${returnAt(RULES.fightLimit, [long])} cr (${over.why})`);
    ok(most < RULES.fightLimit && quote(tl, deskOf([fl]), { who: "you", legs: [{ fid: "long", side: "b" }], stake: most }).ok && returnAt(most, [long]) <= RULES.maxReturn, `${most} cr at ${long.join("/")} is taken and returns ${returnAt(most, [long])} cr`);
    ok(returnAt(RULES.fightLimit, [[2, 1]]) === RULES.maxReturn, "the fight's limit at 2/1 returns exactly the most a slip may");
  }
  ok(!placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "b", pool: true }], stake: RULES.fightLimit - 19 }).ok, "the limit a fight counts every slip on it");
  ctx.addCredits(1000, "test");
  const upTo = placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "b", pool: true }], stake: RULES.fightLimit - 20 });
  ok(upTo.ok, `up to the limit is taken (${upTo.why ?? "taken"})`);

  // The week's limit, counted on what is still at risk.
  {
    const t2 = newTote(), f2: Fixture = { ...f, id: "wk" };
    t2.markets.wk = openMarket("wk", 0.5);
    t2.week.tally.you = { staked: RULES.weekLimit - 10, returned: 0, back: 0, slips: 9, won: 0 };
    ok(!quote(t2, deskOf([f2]), { who: "you", legs: [{ fid: "wk", side: "a" }], stake: 20 }).ok, "the week's limit refuses a slip over it");
    ok(quote(t2, deskOf([f2]), { who: "you", legs: [{ fid: "wk", side: "a" }], stake: 10 }).ok, "the week's limit takes a slip up to it");
    t2.week.tally.you.back = 100;
    ok(quote(t2, deskOf([f2]), { who: "you", legs: [{ fid: "wk", side: "a" }], stake: 100 }).ok, "a stake returned on a void does not count against the week");
  }
  // Singles only until there is a server: a double or a treble is refused, at any stake.
  {
    const t3 = newTote();
    const fs: Fixture[] = [0, 1, 2].map((i) => ({ ...f, id: `long${i}` }));
    for (const x of fs) t3.markets[x.id] = openMarket(x.id, 0.85);
    const legs = fs.map((x) => ({ fid: x.id, side: "b" as Side }));
    const prices = fs.map((x) => offer(t3.markets[x.id]!, "b")!);
    ok(RULES.maxLegs === 1, "the slip carries one selection");
    const treble = quote(t3, deskOf(fs), { who: "you", legs, stake: 5 }), double = quote(t3, deskOf(fs), { who: "you", legs: legs.slice(0, 2), stake: 5 });
    ok(!treble.ok && !double.ok && /singles only/.test(treble.why ?? ""), `a treble and a double are refused (${treble.why})`);
    ok(quote(t3, deskOf(fs), { who: "you", legs: legs.slice(0, 1), stake: mostAt([prices[0]!]) }).ok, "a single at the same price is taken, up to the most it may return");
    ok(returnAt(mostAt([prices[0]!]), [prices[0]!]) <= RULES.maxReturn && returnAt(mostAt([[50, 1]]), [[50, 1]]) <= RULES.maxReturn, `no single returns more than ${RULES.maxReturn} cr`);
  }
  // Money piles in on one side: the price there shortens.
  {
    const t4 = newTote(), f4: Fixture = { ...f, id: "pile" };
    t4.markets.pile = openMarket("pile", 0.5);
    const fresh = offer(t4.markets.pile!, "a")!;
    for (let i = 0; i < 30; i++) place(t4, deskOf([f4]), { who: `x${i}`, legs: [{ fid: "pile", side: "a" }], stake: RULES.fightLimit });
    const after = offer(t4.markets.pile!, "a") ?? ([0, 1] as Frac);
    ok(decimal(after) < decimal(fresh), `the price shortens as money comes in on a side (${fresh.join("/")} to ${after.join("/")})`);
    ok(t4.bank.escrow === openStakes(t4), "escrow holds every stake taken");
  }
  // A double is refused at the desk, and takes nothing from the purse.
  const [d1, d2] = fx.filter((x) => x.id !== f.id && offer(t.markets[x.id]!, "a") && offer(t.markets[x.id]!, "b"));
  const cd = ctx.state.player.credits;
  const d = placeSlip(ctx, { who: "you", legs: [{ fid: d1!.id, side: "a" }, { fid: d2!.id, side: "b" }], stake: 5 });
  ok(!d.ok && ctx.state.player.credits === cd, `a double is refused and the purse untouched (${d.why})`);
  ok(!placeSlip(ctx, { who: "you", legs: [{ fid: d1!.id, side: "a", pool: true }, { fid: d2!.id, side: "b" }], stake: 5 }).ok, "the pool takes singles only");

  // Own machine: the Saturday open challenge, which the resident enters by their own press and in no other way.
  let own: Fixture | undefined, onCardUnpressed = 0, offered = 0, lampBefore = -1, lampAfter = -1, docketLine = false, enteredBy: string | null = null;
  for (let i = 0; i < 70 && !own; i++) {
    w.soundWhistle();
    if (ctx.state.fixtures.some((x) => x.by === "tote" && (x.a.owner === "you" || x.b.owner === "you"))) onCardUnpressed++;
    const ch = openChallenges(ctx)[0];
    if (!ch) continue;
    offered++;
    const line = docket(ctx).find((l) => l.go?.sub === `fixture:${ch.fid}`);
    docketLine = !!line && /open challenge/.test(line.text) && /no purse/.test(line.pay ?? "") && line.charge === 0;
    // Pressed at the first whistle the challenge stands open after a whistle: by then a neighbour may have taken it.
    if (offered < 2) continue;
    lampBefore = ctx.state.lamps.you ?? -1;
    const r = enterChallenge(ctx, ch.fid, "you");
    lampAfter = ctx.state.lamps.you ?? -1;
    if (!r.ok) continue;
    own = r.fixture;
    enteredBy = slice(ctx).challenges!.find((c) => c.fid === ch.fid)?.who ?? null;
  }
  ok(onCardUnpressed === 0, `the resident's machine is never on the card without their press (${onCardUnpressed} whistles it was)`);
  ok(docketLine, "the docket offers the open challenge as an entry, with what it pays and at no charge");
  ok(!!own && enteredBy === "you" && board(ctx).some((x) => x.id === own!.id) && !!t.markets[own.id], "pressing Enter puts the resident's machine on the board in the open challenge, priced at once");
  ok(lampAfter === ctx.now() && lampBefore !== lampAfter, `the entry is an act in person and lights the lamp (${lampBefore} to ${lampAfter})`);
  if (own) {
    ok(!!own.b.grade && own.b.owner !== "you" && !enterChallenge(ctx, own.id, "you").ok, "the Company's unit takes the other side, and the challenge takes one machine");
    const mySide: Side = own.a.owner === "you" ? "a" : "b";
    const theirs: Side = mySide === "a" ? "b" : "a";
    ok(!quoteSlip(ctx, { who: "you", legs: [{ fid: own.id, side: theirs }], stake: 5 }).ok, "you may not bet against your own machine");
    const priceSide = offer(t.markets[own.id]!, mySide);
    const leg = { fid: own.id, side: mySide, pool: !priceSide };
    const q2 = quoteSlip(ctx, { who: "you", legs: [leg], stake: 50 });
    ok(q2.ok, `you may back your own machine (${q2.why ?? "taken"})`);
    const c0 = ctx.state.player.credits;
    const mine = placeSlip(ctx, { who: "you", legs: [leg], stake: 50 }).slip!;
    // The refit cheat: back the machine at the price, then change its sealed build before the bell. (A change of kind
    // is public, since the kind is entered on the docket, and the price follows it.)
    ctx.state.player.bot.build = garage.stockBuild(ctx.state.player.bot.kind as Kind);
    w.soundWhistle();
    ok(!quoteSlip(ctx, { who: "you", legs: [leg], stake: 10 }).ok, "a machine refitted since it last fought in public takes no stake from its own crew");
    for (let i = 0; i < 12 && mine.status === "open"; i++) w.soundWhistle();
    ok(mine.status === "void" && mine.paid === 50, `a slip on your own machine refitted before the bell is void, stake returned (${mine.status}, ${mine.paid} cr)`);
    ok(ctx.state.player.credits === c0, "the refit gained nothing: the purse is where it stood before the slip");
  }

  // Early close: a fight at the next whistle takes pool money only.
  // The Tote's own bouts only: every other place's fight is sealed a whistle or more before its bell, price and pool
  // together (yardtote), and only a bout whose seed is drawn at the bell keeps its pool open to the last.
  // Neither machine of the person's crew either: a crew-mate's refitted machine takes no stake from its own crew.
  const crew = new Set(ctx.crew(ctx.state.player.crewId)?.members ?? ["you"]);
  const nextUp = () => board(ctx).find((x) => x.shift === ctx.state.clock.shift + 1 && !crew.has(x.a.owner ?? "") && !crew.has(x.b.owner ?? "") && x.by === "tote");
  for (let i = 0; i < 3 && !nextUp(); i++) w.soundWhistle();
  const soon = nextUp();
  ok(!!soon, "a fight at the next whistle is on the board");
  if (soon) {
    ok(!quoteSlip(ctx, { who: "you", legs: [{ fid: soon.id, side: "a" }], stake: 5 }).ok, "the early price is closed at the whistle before the fight");
    const qp = quoteSlip(ctx, { who: "you", legs: [{ fid: soon.id, side: "a", pool: true }], stake: 5 });
    ok(qp.ok, `the pool is open until the bell${qp.ok ? "" : ` (${qp.why})`}`);
  }
}

// ------------------------------------------------------------ 4. seeds
{
  const w = new World(town(seed + 5));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  ok(board(ctx).filter((f) => f.by === "tote").every((f) => f.seed === 0), "the Tote's own bouts carry no seed before the bell");
  // A hearing (fought by the yard before the Tote's turn) is seeded from the tape, and moves with it.
  const line = ctx.state.lines[0]!;
  const hearing: Fixture = {
    id: `hear-${line.id}`, shift: ctx.state.clock.shift + 4, title: `Hearing, Line ${line.id}`, by: "lines",
    a: engine.company(line.gang.kind, line.gang.grade, { id: "gang", name: line.gang.name }), b: engine.stock("ram", { id: "kp", name: "TEST KEEPER", owner: ctx.state.residents.find((r) => r.crewId !== ctx.state.player.crewId)!.id }),
    seed: 12345, stake: "the line",
  };
  ctx.state.fixtures.push(hearing);
  ctx.emit(EV.lineFiled, { lineId: line.id, who: hearing.b.owner, crewId: "crew1" });
  ok(!!t.markets[hearing.id], "a hearing is priced the moment its claim is filed");
  const s1 = hearing.seed;
  ok(s1 !== 12345, "a fixture's seed is not the one it was posted with");
  const struck = placeSlip(ctx, { who: "you", legs: [{ fid: hearing.id, side: "a", pool: true }], stake: 10 });
  ok(struck.ok && hearing.seed !== s1, `a slip struck moves the tape, and every fight to come takes a new seed (${struck.why ?? "struck"})`);
  // The seal (the red team's "hearing turned by a slip"): a hearing takes its last seed at the whistle its docket closes,
  // three before its bell, an Audit claim a whistle before. From then no slip and no whistle moves it, and no money is taken.
  {
    const n0 = ctx.state.clock.shift;
    const near: Fixture = { ...hearing, id: `seal-${line.id}`, shift: n0 + RULES.hearingSeal, seed: 1 };
    const claim: Fixture = { ...hearing, id: `au1.${line.id}.seal`, by: "audit", title: `The Audit, Line ${line.id}`, shift: n0 + RULES.seal, seed: 2 };
    ctx.state.fixtures.push(near, claim);
    ctx.emit(EV.lineFiled, { lineId: line.id, who: hearing.b.owner, crewId: "crew1" });
    const pool = (f: Fixture) => quoteSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a", pool: true }], stake: 5 });
    ok(!isSealed(near, n0) && pool(near).ok && earlyOpen(near, n0), "a hearing takes money while its docket is open");
    ok(!isSealed(claim, n0) && pool(claim).ok, "an Audit claim takes pool money two whistles before its bell");
    // A 1 cr pool slip on any Tote bout that takes one (a side of the person's own crew may be barred to them).
    const nudge = () => {
      for (const other of board(ctx).filter((f) => f.by === "tote" && poolOpen(f, ctx.state.clock.shift))) {
        for (const side of ["a", "b"] as Side[]) if (placeSlip(ctx, { who: "you", legs: [{ fid: other.id, side, pool: true }], stake: 1 }).ok) return true;
      }
      return false;
    };
    const before = near.seed;
    ok(nudge() && near.seed !== before, "before the seal a 1 cr slip elsewhere moves the hearing's seed");
    w.soundWhistle();
    const n1 = ctx.state.clock.shift;
    ok(isSealed(near, n1) && isSealed(claim, n1), "the whistle that closes the docket seals the hearing, and the claim a whistle before its bell");
    const sealedAt = { near: near.seed, claim: claim.seed };
    let moved = 0;
    for (let k = 0; k < 6; k++) if (nudge() && (near.seed !== sealedAt.near || claim.seed !== sealedAt.claim)) moved++;
    ok(moved === 0, `six 1 cr slips elsewhere after the seal move neither seed (${moved} moved)`);
    ok(!pool(near).ok && !pool(claim).ok && /sealed/.test(pool(near).why ?? ""), `the pool is shut on a sealed fight (${pool(near).why})`);
    ok(!quoteSlip(ctx, { who: "you", legs: [{ fid: near.id, side: "a" }], stake: 5 }).ok && !earlyOpen(near, n1), "and so is the early price");
    w.soundWhistle();
    ok(near.seed === sealedAt.near && !near.result, "the next whistle leaves the sealed hearing's seed where it was");
    // Clear them off: nobody fights them in a Tote-only town.
    ctx.state.fixtures = ctx.state.fixtures.filter((f) => f !== near && f !== claim);
  }
  // Over a fortnight: no bout is fought on a seed anyone could have read or worked out from the save before its bell.
  let fought = 0, foreseen = 0, replayed = 0, replays = 0;
  for (let i = 0; i < 42; i++) {
    const due = board(ctx).filter((f) => f.by === "tote" && f.shift === ctx.state.clock.shift + 1);
    const guess = new Map(due.map((f) => [f.id, { seen: f.seed, worked: seedOf(t, f.id) }]));
    w.soundWhistle();
    for (const f of ctx.state.fixtures) {
      const g = guess.get(f.id);
      if (!g || !f.result) continue;
      fought++;
      if (f.seed === g.seen || f.seed === g.worked) foreseen++;
      if (replays < 6) {
        replays++;
        const res = engine.runFight([f.a, f.b], f.seed);
        if (res.winner === f.result.winner) replayed++;
      }
    }
  }
  ok(fought > 20, `the Tote fought its card (${fought} bouts)`);
  ok(foreseen === 0, `no bout was fought on a seed readable before its bell (${foreseen} of ${fought})`);
  ok(replayed === replays, `a fought bout keeps its seed: the replay is the fight (${replayed} of ${replays})`);
}

// ------------------------------------------------------------ 5. a slip's life
{
  const w = new World(town(seed + 11));
  w.use([tote]);
  const ctx = w.ctx;
  const f = board(ctx).find((x) => x.shift - ctx.state.clock.shift >= 3 && !barredWhy(ctx, x, "a") && offer(slice(ctx).markets[x.id]!, "a"))!;
  const s = placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: "a" }], stake: 30 }).slip!;
  const rows: Row[] = [rowOf(ctx, s)];
  let closedLine = false, foughtLine = false;
  ok(stripLine(ctx, "tote") === null, "the strip is hidden on the Tote's own screen");
  ok(/1 open/.test(stripLine(ctx, "deep")?.text ?? ""), "on the Deep the strip is a count of open bets");
  ok((stripLine(ctx, "lines")?.text ?? "").length > 0, "on the yard the strip names a fight and its price");
  for (let i = 0; i < 12 && s.status === "open"; i++) {
    w.soundWhistle();
    rows.push(rowOf(ctx, s));
    if (docket(ctx).some((l) => /is closed and settles at the next whistle/.test(l.text))) closedLine = true;
  }
  if (docket(ctx).some((l) => l.span === "yours" && /was fought/.test(l.text))) foughtLine = true;
  const seq = rows.filter((r, i) => i === 0 || r !== rows[i - 1]);
  ok(seq.join(",") === "open,closed,fought", `a slip moves down the rows: ${seq.join(", ")}`);
  ok(closedLine, "the docket says when a slip is closed and settles at the next whistle");
  ok(foughtLine, "the docket says when a slip has been fought");
  ok(s.status !== "open" && typeof s.why === "string" && s.why.length > 10, `a settled slip says why in terms of the fight (${s.why})`);
  fileRead(ctx);
  ok(rowOf(ctx, s) === "paid", "read and filed, it is under Paid");
}

// ------------------------------------------------------------ 6. neighbours' slips
{
  const w = new World(town(seed + 13));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  // Six whistles, or more in a small town until a neighbour who looks in has struck a slip.
  for (let i = 0; i < 42 && (i < 6 || !t.slips.some((s) => s.who !== "you" && s.status === "open")); i++) w.soundWhistle();
  const n = ctx.state.clock.shift;
  const fx = board(ctx);
  ok(fx.every((f) => (backers(ctx, f) === null) === earlyOpen(f, n)), "who is on what is posted only once a fight's early price shuts");
  const someone = t.slips.find((s) => s.who !== "you" && s.status === "open")?.who;
  ok(!!someone, "residents strike slips of their own");
  if (someone) {
    const seen = neighbourSlips(ctx, someone);
    const openFids = new Set(fx.filter((f) => earlyOpen(f, n)).map((f) => f.id));
    ok(seen.every((x) => !(x.closed && openFids.has(x.fid))), "a neighbour's slip on a fight still taking early money is shown to nobody");
    follow(ctx, someone);
    ok(t.follow === someone, "you may follow a neighbour");
    follow(ctx, "you");
    ok(t.follow === null, "you may not follow yourself");
  }
}

// ------------------------------------------------------------ 7. the Audit's card
{
  const w = new World(town(seed + 17));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  const line = ctx.state.lines[2]!;
  const otherCrew = ctx.state.crews.find((c) => !c.isPlayers)!.id;
  line.holder = otherCrew;
  const at = ctx.state.clock.shift + 3;
  const claim: Fixture = {
    id: `au1.${line.id}.${at}`, shift: at, title: `The Audit, Line ${line.id}`, by: "audit",
    a: engine.company(line.gang.kind, "D", { id: `audit-${line.id}-${at}`, name: "AUDIT UNIT 1" }),
    b: engine.stock("saw", { id: "kp2", name: "CREW KEEPER", owner: ctx.state.residents.find((r) => r.crewId === otherCrew)!.id }),
    seed: 99, stake: `Line ${line.id}: the Company claims`,
  };
  ctx.state.fixtures.push(claim);
  openMarkets(ctx);
  const card = auditCard(ctx);
  ok(!!card && card.fixtures.some((f) => f.id === claim.id), "an Audit claim is priced and on the Audit's card");
  ok(card?.atStake[0]?.lineId === line.id && card.atStake[0]!.crew.length > 0, `the card names the line at stake and its crew (${card?.atStake[0]?.lineId}, ${card?.atStake[0]?.crew})`);
  const c0 = ctx.state.player.credits;
  const s1 = placeSlip(ctx, { who: "you", legs: [{ fid: claim.id, side: "b" }], stake: 40 }).slip;
  const s2 = placeSlip(ctx, { who: "you", legs: [{ fid: claim.id, side: "a", pool: true }], stake: 60 }).slip;
  ok(!!s1 && !!s2, "slips are taken on an Audit claim");
  claim.result = { winner: null, seconds: 0, summary: "Not heard. The line was already the Company's." };
  const house0 = t.bank.house, chest0 = t.bank.chest;
  settleAll(ctx);
  ok(s1?.status === "void" && s2?.status === "void" && s1.paid === 40 && s2.paid === 60, "a claim never heard is void and every stake on it comes back");
  ok(ctx.state.player.credits === c0, "the purse is whole again after the void claim");
  ok(t.bank.house === house0 && t.bank.chest === chest0, "the book and the chest kept nothing of the void claim");
  ok(!auditCard(ctx)?.fixtures.some((f) => f.id === claim.id), "a settled claim leaves the Audit's card");

  // The standing bet (the Foreman's first town ticket): a stake on your own keeper, riding only on a press or a box of
  // the person's at that whistle, never on its own.
  ctx.state.flags["order.foreman.town.1"] = true;
  ctx.state.flags["order.foreman.town.1.stake"] = 60;
  let byHand = 0;
  ctx.on(EV.totePlaced, () => { byHand++; });
  const keeperFight = (k: number, shift: number): Fixture => ({
    id: `au1.${ctx.state.lines[k]!.id}.${shift}`, shift, title: `The Audit, Line ${ctx.state.lines[k]!.id}`, by: "audit",
    a: engine.company("ram", "C", { id: `audit-mine-${k}`, name: "AUDIT UNIT 2" }), b: engine.stock(ctx.state.player.bot.kind as Kind, { id: "m-you", name: ctx.state.player.bot.name, owner: "you" }),
    seed: 0, stake: "your crew's line",
  });
  const onIt = (fid: string) => t.slips.filter((s) => s.who === "you" && s.legs[0]!.fid === fid);
  const mine = keeperFight(4, ctx.state.clock.shift + 6);
  ctx.state.fixtures.push(mine);
  const c1 = ctx.state.player.credits;
  openMarkets(ctx);
  ok(onIt(mine.id).length === 0, "pricing a fight of your keeper puts nothing on it by itself");
  w.soundWhistle();
  ok(onIt(mine.id).length === 0 && ctx.state.player.credits === c1, "nor does a whistle at which you have no box of your own");
  // A box of the person's settled at the whistle: the bet rides on it.
  const at1 = ctx.boxes()[0]!;
  ok(ctx.post("you", at1, { kind: "company", by: "trade", label: "Company, a test ticket" }).ok, "a box is filled on the person's sheet");
  w.soundWhistle();
  const standing = onIt(mine.id);
  ok(standing.length === 1 && standing[0]!.stake === 60 && standing[0]!.legs[0]!.side === "b", "the standing bet rides on a box of yours at its whistle, on your own keeper");
  ok(ctx.state.player.credits === c1 - 60 && byHand === 0, "it is paid from the purse and is not counted as a slip put on by hand");
  ok(ctx.state.lamps.you !== ctx.now(), "a bet riding on a box at the whistle does not light the lamp");
  w.soundWhistle();
  openMarkets(ctx);
  standingBets(ctx);
  ok(onIt(mine.id).length === 1, "the standing bet goes on once a fight");
  // A press of the person's: filing a claim (the yard's event) carries it onto a fight just priced.
  const next = keeperFight(6, ctx.state.clock.shift + 5);
  ctx.state.fixtures.push(next);
  ctx.addCredits(200, "wages");
  openMarkets(ctx);
  ok(onIt(next.id).length === 0, "a second fight of your keeper waits for a press");
  ctx.emit(EV.lineFiled, { who: ctx.state.residents.find((r) => !r.isPlayer)!.id, lineId: "x" });
  ok(onIt(next.id).length === 0, "a neighbour's filing is not your press");
  ctx.emit(EV.lineFiled, { who: "you", lineId: "x" });
  ok(onIt(next.id).length === 1, `your own filing is, and the standing bet goes on with it (${[...ctx.state.notices].reverse().find((x) => x.cause === "Your standing bet")?.text})`);
  delete ctx.state.flags["order.foreman.town.1"];
}

// ------------------------------------------------------------ 8. a whole era with a random player: conservation
{
  const w = new World(town(seed + 1));
  w.use([tote]);
  const ctx = w.ctx, t = slice(ctx);
  let injected = 0;
  // Every credit the Tote touches is in a resident's own purse or in its bank: the person's, every understudy's, escrow, house, chest.
  const inv = () => ctx.state.player.credits + purses(w) + sumBank(t);
  const inv0 = inv();
  let mineOnCard = 0, overdrawn = 0, challengesEntered = 0;
  const credits0 = ctx.state.player.credits;
  let staked = 0, returned = 0, settledMine = 0, minReturn = 0, betEvents = 0, conserved = true, escrowOk = true, negative = false, limitsKept = true;
  // A name is a person: every slip, stake in a pool and machine on the card is a resident's of an occupied house, and an
  // understudy strikes a slip or enters a machine only at a whistle it looks in.
  const ids = new Set(ctx.state.residents.map((r) => r.id));
  let strangers = 0, absent = 0, residentSlips = 0, companyBouts = 0, bouts = 0;
  const seenSlips = new Set<string>(), seenFixtures = new Set<string>();
  const audit = () => {
    for (const s of t.slips) {
      if (!ids.has(s.who)) strangers++;
      if (seenSlips.has(s.id)) continue;
      seenSlips.add(s.id);
      if (s.who !== "you") { residentSlips++; if (!ctx.present(s.who)) absent++; }
    }
    for (const r of t.results) for (const side of ["a", "b"] as Side[]) for (const [who] of r.on[side]) if (!ids.has(who)) strangers++;
    for (const who of [...Object.keys(t.week.tally), ...Object.keys(t.era.tally)]) if (!ids.has(who)) strangers++;
    for (const v of Object.values(ctx.state.purses ?? {})) if (v < 0) overdrawn++;
    for (const f of ctx.state.fixtures) {
      if (f.by !== "tote" || seenFixtures.has(f.id)) continue;
      seenFixtures.add(f.id); bouts++;
      if (f.a.owner === "you" || f.b.owner === "you") mineOnCard++;
      if (/open challenge/.test(f.title)) challengesEntered++;
      const owners = [f.a.owner, f.b.owner].filter((o) => o && o !== "company");
      if (!owners.length) companyBouts++;
      for (const o of owners) { if (!ids.has(o!)) strangers++; else if (o !== "you" && !ctx.present(o!)) absent++; }
    }
  };
  audit();
  ctx.on(EV.bet, (p: { who: string; stake: number; returned: number }) => {
    betEvents++;
    minReturn = Math.min(minReturn, p.returned);
    if (p.who === "you") { returned += p.returned; settledMine++; }
  });
  const rnd = mulberry(seed + 99);
  for (let i = 0; i < SHIFTS_PER_ERA - 1; i++) {
    // Wages, so the random player can keep betting all era.
    if (ctx.state.player.credits < 1200) { ctx.addCredits(2000, "wages"); injected += 2000; }
    if (i === SHIFTS_PER_ERA - 5) {
      // A hearing on the era's last whistle that nobody fights: its slips are still open when the gates shut.
      const line = ctx.state.lines[5]!, owner = ctx.state.residents.find((r) => r.crewId !== ctx.state.player.crewId)!.id;
      ctx.state.fixtures.push({
        id: `late-${line.id}`, shift: SHIFTS_PER_ERA - 1, title: `Hearing, Line ${line.id}`, by: "lines", seed: 0, stake: "the line",
        a: engine.company(line.gang.kind, line.gang.grade, { id: "late-gang", name: line.gang.name }), b: engine.stock("torch", { id: "late-kp", name: "LATE KEEPER", owner }),
      });
      ctx.emit(EV.lineFiled, { lineId: line.id, who: owner, crewId: "crew1" });
      for (const leg of [{ fid: `late-${line.id}`, side: "a" as Side, pool: true }, { fid: `late-${line.id}`, side: "b" as Side }]) {
        if (placeSlip(ctx, { who: "you", legs: [leg], stake: 40 }).ok) staked += 40;
      }
    }
    // In the last week the random player keeps the week's 300 cr for the hearing nobody fights.
    for (const f of i >= SHIFTS_PER_ERA - 21 ? [] : board(ctx)) {
      if (rnd() > 0.5) continue;
      const side: Side = rnd() < 0.5 ? "a" : "b";
      const pool = !earlyOpen(f, ctx.state.clock.shift) || rnd() < 0.3;
      const stake = 5 * (1 + Math.floor(rnd() * 20));
      const r = placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side, pool }], stake });
      if (r.ok) staked += stake;
    }
    const pair = board(ctx).filter((f) => earlyOpen(f, ctx.state.clock.shift));
    if (pair.length >= 2 && rnd() < 0.3) {
      const r = placeSlip(ctx, { who: "you", legs: [{ fid: pair[0]!.id, side: "a" }, { fid: pair[pair.length - 1]!.id, side: "b" }], stake: 30 });
      if (r.ok) staked += 30;
    }
    w.soundWhistle();
    audit();
    if (inv() !== inv0 + injected) conserved = false;
    if (t.bank.escrow !== openStakes(t)) escrowOk = false;
    if (ctx.state.player.credits < 0) negative = true;
    for (const [who, x] of Object.entries(t.week.tally)) if (x.staked - x.back > RULES.weekLimit && who) limitsKept = false;
    for (const f of board(ctx)) {
      const per = new Map<string, number>();
      for (const s of t.slips) if (s.status === "open" && s.legs.some((l) => l.fid === f.id)) per.set(s.who, (per.get(s.who) ?? 0) + s.stake);
      for (const v of per.values()) if (v > RULES.fightLimit) limitsKept = false;
    }
  }
  const open = t.slips.filter((s) => s.who === "you" && s.status === "open").reduce((n, s) => n + s.stake, 0);
  console.log(`era: player staked ${staked} cr, ${settledMine} of the player's slips settled, returned ${returned} cr, ${open} cr still open; ${t.next - 1} slips in all`);
  const neighbours = Object.entries(t.era.tally).filter(([x]) => x !== "you").reduce((n, [, x]) => n + net(x), 0);
  console.log(`era: house ${t.bank.house} cr, the understudies ${neighbours} cr between them from their own purses (${purses(w)} cr in their purses), rake to the chest ${t.bank.chest} cr, ${t.results.length} results kept, ${betEvents} slips settled`);
  console.log(`era at ${people} people: ${residentSlips} slips struck by understudies who looked in; ${bouts} bouts on the town ground's card, ${companyBouts} of them the Company's units alone; ${challengesEntered} open challenges entered by understudies`);
  ok(strangers === 0, `no slip, pool stake, tally or machine on the card carries an id outside the town's residents (${strangers})`);
  ok(absent === 0, `an understudy strikes a slip or enters a machine only at a whistle it looks in (${absent} by one who was away)`);
  ok(residentSlips > 0, "understudies who look in strike slips of their own");
  ok(mineOnCard === 0, `the person's machine never went on the card without their press (${mineOnCard} bouts)`);
  ok(overdrawn === 0, `no understudy staked what it had not got: no purse went below nothing (${overdrawn})`);
  ok(!("punters" in t.bank), "the Tote keeps no purse of its own for the understudies");
  ok(conserved, "credits are conserved across escrow and settlement at every whistle");
  ok(escrowOk, "escrow always equals the open stakes");
  ok(!negative, "the resident's credits never go below zero");
  ok(limitsKept, `no account went over ${RULES.fightLimit} cr on a fight or ${RULES.weekLimit} cr in a week`);
  ok(ctx.state.player.credits === credits0 + injected - staked + returned, "the purse moved by exactly the stakes taken and the returns paid");
  ok(minReturn >= 0, "no slip returned less than nothing: a punter never loses more than staked");
  ok(t.results.length >= 20, `the town ground fought its card (${t.results.length} results)`);
  ok(betEvents > 100, `residents and the resident bet through the era (${betEvents} settled)`);
  ok(Object.keys(t.form).length > 5 && Object.values(t.form).every((fm) => fm.rows.length <= 5 && fm.n >= fm.w + fm.l), "form cards keep five rows and a record that adds up");
  // At 300 cr a week one era of the book is a few thousand credits staked, too few for its sign to mean anything: the
  // book's keep is measured over 2,000 bouts in part 2. Here it is printed, and must stay inside what was staked.
  ok(Math.abs(t.bank.house) < staked + residentStakes(t), `the book's result is bounded by what was staked (${t.bank.house} cr)`);
  ok(t.bank.chest > 0 && ctx.state.town.chest >= t.bank.chest, "the rake reached the town chest");
  ok(JSON.stringify(JSON.parse(JSON.stringify(t))) === JSON.stringify(t), "the slice is plain JSON");
  ok(JSON.stringify(t).length < 80_000, `the slice stays small (${Math.round(JSON.stringify(t).length / 1024)} KB)`);
  ok(Array.isArray(w.docket()), "the docket reads");
  // The Audit: every slip still open comes back void, before the purse is cleared. Nothing is written off.
  const mineOpen = t.slips.filter((s) => s.who === "you" && s.status === "open");
  let atAudit = NaN, injectedAt = 0;
  ctx.on(EV.audit, () => { atAudit = inv(); injectedAt = injected; });
  w.soundWhistle(); // the last shift of the era
  w.soundWhistle(); // the Audit
  ok(ctx.state.clock.era === 2, "a new era");
  ok(atAudit === inv0 + injectedAt, "credits are conserved through the Audit: open stakes go back to the purse, none written off");
  ok(mineOpen.length > 0 && mineOpen.every((s) => s.status === "void" && s.paid === s.stake), `every slip open at the gates came back void, stake returned (${mineOpen.length})`);
  ok(t.slips.every((s) => s.status !== "open" || board(ctx).some((f) => s.legs.some((l) => l.fid === f.id))), "no slip from the old era is still open");
  ok(t.bank.escrow === openStakes(t), "escrow equals the open stakes after the Audit");
  ok(board(ctx).length > 0, "the new era has a card");
}

// ------------------------------------------------------------ 9. determinism
{
  const run = () => {
    const w = new World(town(seed + 23));
    w.use([tote]);
    const ctx = w.ctx, rnd = mulberry(seed + 29);
    for (let i = 0; i < 30; i++) {
      for (const f of board(ctx)) if (rnd() < 0.3) placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side: rnd() < 0.5 ? "a" : "b", pool: rnd() < 0.4 }], stake: 10 + Math.floor(rnd() * 90) });
      w.soundWhistle();
    }
    return JSON.stringify({ tote: slice(ctx), fixtures: ctx.state.fixtures, credits: ctx.state.player.credits, chest: ctx.state.town.chest, mine: mySlips(ctx).length });
  };
  const one = run(), two = run();
  ok(one === two, "the same town and the same resident give the same Tote, credit for credit and seed for seed");
}

console.log(failed ? `FAILED: ${failed} of ${checks} checks` : `ok: ${checks} checks`);
process.exit(failed ? 1 : 0);
