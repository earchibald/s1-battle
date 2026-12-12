/**
 * The Tote in the world: the public price on every fixture, the exhibition card it posts, the whistle (fight its own
 * bouts, settle on results, the residents' bets, move the tape), notices, the Register, the docket, the neighbours
 * and the Audit's card. DOM-free.
 */
import { EV } from "../../core/keys";
import { SHIFTS_PER_DAY, SHIFTS_PER_ERA, type Ctx, type DocketLine, type Fixture } from "../../core/types";
import { CLASSES, type ClassLetter, type Fighter, type Kind } from "../../engine/api";
import { fightReport, lineOf, noteFight, readChance, type FightReport } from "./form";
import { toteChance } from "./chance";
import { patternBuild } from "../../engine/printed";
import {
  PUNTER, RULES, SHAPE, advance, atRisk, barredSide, clampP, earlyOpen, formKey, fracText, isClosed, isSealed, isUpcoming, legName, logit, markOf, mostAt, net,
  newTote, offer, ofCrew, openMarket, place, punterBets, quote, rakeOf, refitted, residentMachine, returnAt, seedOf, settle, sigmoid, stamp, voidOpen,
  type Challenge, type Desk, type How, type Purse, type ResultRec, type Side, type Slip, type SlipRequest, type Tally, type ToteState, type Verdict,
} from "./rules";

export const ID = "tote";
export function slice(ctx: Ctx): ToteState {
  let t = ctx.place<ToteState>(ID, newTote);
  // A slice of another shape (an older save) is thrown away: the prototype protects no saves.
  if (t.v !== SHAPE) { t = newTote(); ctx.state.places[ID] = t; t.week.n = ctx.week(); t.era.n = ctx.state.clock.era; }
  t.challenges ??= [];
  t.standing ??= [];
  return t;
}
export const now = (ctx: Ctx) => ctx.state.clock.shift;
export const ERA_END = SHIFTS_PER_ERA;
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WH = ["06.00", "14.00", "22.00"];
export const dayName = (shift: number) => DAY_NAMES[Math.floor((shift % 21) / SHIFTS_PER_DAY)]!;
export const when = (shift: number) => `${dayName(shift).slice(0, 3)} ${WH[shift % 3]}`;

/** Every resident's own purse, the person's and each understudy's alike: the Tote keeps none of its own. */
export function purse(ctx: Ctx): Purse {
  return {
    take: (who, n) => ctx.debit(who, n, "Stake at the Tote"),
    give: (who, n) => ctx.credit(who, n, "Return from the Tote"),
    held: (who) => ctx.purse(who),
  };
}
export const crewOf = (ctx: Ctx, who: string): string | undefined => (who === "you" ? ctx.state.player.crewId : ctx.resident(who)?.crewId);
/** The rules' view of the world, built fresh each time (other systems replace the fixtures array). */
export function desk(ctx: Ctx): Desk {
  const t = slice(ctx);
  return {
    fixtures: ctx.state.fixtures ?? [], now: now(ctx), eraEnd: ERA_END, purse: purse(ctx),
    crewOf: (who) => crewOf(ctx, who),
    read: (f) => readChance(t.markets[f.id]?.pA ?? 0.5, t.form[formKey(f.a)], t.form[formKey(f.b)]),
    // What has passed between residents, from the core: only a machine whose owner lives in town is leaned toward.
    lean: (of, toward) => (typeof ctx.lean === "function" && toward !== "company" && ctx.resident(toward) ? ctx.lean(0.5, of, toward) : null),
  };
}

export const whoName = (ctx: Ctx, who: string | undefined) =>
  !who ? "" : who === "company" ? "The Company" : who === "you" ? ctx.state.player.name : ctx.resident(who)?.name ?? who;

/** Fixtures on the board, soonest first. */
export function board(ctx: Ctx): Fixture[] {
  const t = slice(ctx);
  return (ctx.state.fixtures ?? []).filter((f) => isUpcoming(t, f, now(ctx), ERA_END) && t.markets[f.id]).sort((a, b) => a.shift - b.shift || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------- the public price

const isCompany = (f: Fighter) => f.owner === "company" || !!f.grade;
/** The machine as the catalogue has it: the stock pattern of its kind, or the Company unit of its posted class. Never the build. */
function catalogue(ctx: Ctx, f: Fighter): Fighter {
  const kind = (ctx.engine.kinds.includes(f.kind) ? f.kind : "saw") as Kind;
  return isCompany(f) ? ctx.engine.company(kind, f.grade ?? "F", { id: f.id, name: f.name }) : ctx.engine.stock(kind, { id: f.id, name: f.name });
}
/** A resident machine's certificate: the highest Company class it has beaten, as an index (-1 none). The yard's own for the player's machines. */
export function certOf(ctx: Ctx, f: Fighter): number {
  if (isCompany(f)) return -1;
  if (f.owner === "you") {
    const yard = ctx.state.places.lines as { cert?: Record<string, number>; shed?: { name: string; kind: string } | null } | undefined;
    if (yard?.cert) {
      const c = Number(yard.cert[yard.shed && f.name === yard.shed.name && f.kind === yard.shed.kind ? "shed" : "bench"]);
      if (Number.isFinite(c)) return c;
    }
  }
  return slice(ctx).form[formKey(f)]?.cert ?? -1;
}
/** A certificate above Class F says the machine is better than its pattern: the book moves by the ladder's measure of the gap. */
function lift(ctx: Ctx, f: Fighter): number {
  const c = certOf(ctx, f), F = CLASSES.indexOf("F");
  if (c <= F) return 0;
  return ((ctx.engine.classInfo(CLASSES[c]!).elo - ctx.engine.classInfo("F").elo) * Math.LN10) / 400;
}
/** The machine as the public last saw it fight, or null if it never has. A Company unit is always as its plate says. */
function seenOf(ctx: Ctx, f: Fighter): Fighter | null {
  if (isCompany(f)) return null;
  const seen = slice(ctx).form[formKey(f)]?.seen;
  return seen ? { ...seen, id: f.id } : null;
}
/** What the book prices a side as: the machine as last fought in public, or as issued (the catalogue). Never the entry. */
const shownOf = (ctx: Ctx, f: Fighter): Fighter => seenOf(ctx, f) ?? catalogue(ctx, f);
/**
 * The book's chance that `a` wins: trial fights between the two machines as each last fought in public, a machine never
 * seen being taken as issued and moved by its certificate. It cannot read an entry.
 */
export function publicChance(ctx: Ctx, f: Fixture): number {
  let p = 0.5;
  try { p = toteChance(ctx, shownOf(ctx, f.a), shownOf(ctx, f.b)); } catch (e) { console.warn("tote: winChance failed", e); }
  const liftOf = (x: Fighter) => (seenOf(ctx, x) ? 0 : lift(ctx, x));
  return clampP(sigmoid(logit(clampP(p, 0.02)) + liftOf(f.a) - liftOf(f.b)), 0.02);
}
export function publicWords(ctx: Ctx, f: Fighter): string {
  if (isCompany(f)) return `a Class ${f.grade ?? "?"} ${f.kind} as posted`;
  const fm = slice(ctx).form[formKey(f)];
  if (fm?.seen) return `${f.name} as it fought ${when(fm.last)}`;
  const c = certOf(ctx, f);
  return `a ${f.kind} as issued${c >= 0 ? `, certified to Class ${CLASSES[c]}` : ""}`;
}
const basisOf = (ctx: Ctx, f: Fixture) => `${publicWords(ctx, f.a)} against ${publicWords(ctx, f.b)}`;

/** Open a market on every fixture that has none, and keep every open market's public chance up with the public facts. */
export function openMarkets(ctx: Ctx): void {
  const t = slice(ctx);
  for (const f of ctx.state.fixtures ?? []) {
    if (!isUpcoming(t, f, now(ctx), ERA_END)) continue;
    const p = publicChance(ctx, f), basis = basisOf(ctx, f);
    const m = t.markets[f.id];
    if (!m) t.markets[f.id] = openMarket(f.id, p, basis);
    else { m.pA = p; m.basis = basis; }
  }
}

/**
 * The Foreman's first town ticket loads a standing bet: a stake on the resident's own machine in each fight it stands in.
 * It never goes on by itself. It rides on a press of the person's (a claim filed, a Stand pressed, an entry in the open
 * challenge, a slip struck by hand) or on a box of theirs settled at the whistle, and at that moment goes on every fight
 * of their machine that is priced and still taking money, once a fight.
 */
export const STANDING = "order.foreman.town.1";
export function standingBets(ctx: Ctx): Slip[] {
  const flags = ctx.state.flags ?? {};
  if (!flags[STANDING]) return [];
  const stake = Math.min(RULES.fightLimit, Math.floor(Number(flags[`${STANDING}.stake`]) || 0));
  if (stake < 1) return [];
  const t = slice(ctx), n = now(ctx), out: Slip[] = [];
  const tried = (t.standing ??= []);
  for (const f of board(ctx)) {
    const side: Side | null = f.a.owner === "you" ? "a" : f.b.owner === "you" ? "b" : null;
    if (!side || (f.a.owner === "you" && f.b.owner === "you") || tried.includes(f.id)) continue;
    if (isSealed(f, n) || t.slips.some((s) => s.who === "you" && s.status === "open" && s.legs.some((l) => l.fid === f.id))) continue;
    tried.push(f.id);
    const m = t.markets[f.id]!;
    const fr = earlyOpen(f, n) ? offer(m, side) : null;
    const early = !!fr && returnAt(stake, [fr]) <= RULES.maxReturn;
    const res = placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side, pool: !early }], stake }, true);
    const mine = side === "a" ? f.a.name : f.b.name;
    if (res.ok) { out.push(res.slip!); ctx.notice(`The Tote: your standing bet put ${stake} cr on ${mine}, ${f.title}, ${when(f.shift)}, at ${early ? fracText(res.slip!.legs[0]!.price!) : "the pool"}.`, { place: ID, cause: "Your standing bet" }); }
    else ctx.notice(`The Tote did not take your standing bet on ${mine}, ${f.title}. ${res.why ?? ""}`.trim(), { place: ID, cause: "Your standing bet" });
  }
  if (tried.length > 40) tried.splice(0, tried.length - 40);
  return out;
}
/** A box of the person's settled at this whistle, which a standing order may ride on. The yard's hearing box is the yard's doing, not theirs. */
function postedNow(ctx: Ctx): boolean {
  if (typeof ctx.posting !== "function" || typeof ctx.now !== "function") return false;
  const p = ctx.posting("you", ctx.now());
  return !!p && p.kind !== "hearing";
}

// ---------------------------------------------------------------- the tape

/** The town as this whistle left it, for the tape. */
function digest(ctx: Ctx): string {
  const st = ctx.state, p = st.player;
  return [st.clock.era, st.clock.shift, p.credits, p.charge, p.brass, p.punchTape, st.town?.chest ?? 0, (st.lines ?? []).map((l) => l.holder ?? "-").join(","),
    st.notices.length, st.register.length, (st.fixtures ?? []).filter((f) => f.result).length].join(":");
}
/** Give every fight not yet fought and not yet sealed its seed from the tape as it stands. `atWhistle` also gives the fights sealed at this whistle their last. */
export function stampAll(ctx: Ctx, atWhistle = false): void {
  stamp(slice(ctx), ctx.state.fixtures ?? [], now(ctx), atWhistle);
}

// ---------------------------------------------------------------- the town ground card

const UNIT_NAMES = ["STORES UNIT", "GATE UNIT", "WEIGHBRIDGE UNIT", "YARD UNIT"];
function machineFor(ctx: Ctx, residentId: string): Fighter {
  if (residentId === "you") {
    const bot = ctx.state.player.bot;
    const f = ctx.engine.stock(bot.kind as Kind, { id: "m-you", name: bot.name, owner: "you" });
    if (bot.build !== undefined && bot.build !== null) f.build = JSON.parse(JSON.stringify(bot.build));
    else delete f.build;
    return f;
  }
  const idx = ctx.state.residents.findIndex((r) => r.id === residentId);
  const r = ctx.state.residents[idx]!;
  const m = residentMachine(r, idx, ctx.engine.kinds);
  // A resident has one machine: the one the yard keeps for them (keeper two; the town ground had its own names).
  const own = (ctx.state.places.lines as { machines?: Record<string, { name?: unknown; kind?: unknown; pattern?: unknown }> } | undefined)?.machines?.[r.id];
  const name = typeof own?.name === "string" ? own.name : m.name, kind = typeof own?.kind === "string" && ctx.engine.kinds.includes(own.kind as Kind) ? own.kind : m.kind;
  const f = ctx.engine.stock(kind as Kind, { id: `m-${r.id}`, name, owner: r.id, points: m.points });
  // A printed pattern the resident fitted at the bench is that machine's build on the town ground as at a hearing.
  const b = patternBuild(own, kind as Kind);
  if (b) { f.build = b; f.points = 60; }
  return f;
}
/** How close two machines are to an even match by the catalogue. The matchmaker sees no more than the public does. */
function gapOf(ctx: Ctx, a: Fighter, b: Fighter): number {
  try { return Math.abs(toteChance(ctx, catalogue(ctx, a), catalogue(ctx, b)) - 0.5); } catch { return 0.5; }
}
/** The Company's unit, of whichever of Classes C to F makes the closest bout against `a` by the catalogue. */
function companyUnit(ctx: Ctx, rnd: () => number, a: Fighter, fid: string, avoidName = ""): Fighter {
  const kind = ctx.engine.kinds[Math.floor(rnd() * ctx.engine.kinds.length)]!;
  const names = UNIT_NAMES.filter((x) => x !== avoidName);
  const unitName = names[Math.floor(rnd() * names.length)]!;
  let grade: ClassLetter = "D", best = Infinity;
  for (const g of ["C", "D", "E", "F"] as ClassLetter[]) {
    const gap = gapOf(ctx, a, ctx.engine.company(kind, g, { id: fid, name: unitName }));
    if (gap < best) { best = gap; grade = g; }
  }
  return ctx.engine.company(kind, grade, { id: fid, name: unitName });
}

// ---------------------------------------------------------------- the open challenge

/** Entries to the open challenge close this many whistles before its bell, so the early price is open at least a whistle. */
export const CHALLENGE_CLOSE = 2;
export const CHALLENGE_TITLE = "Saturday card, the open challenge";
/** Saturday's open challenges still waiting for a machine, soonest first. */
export function openChallenges(ctx: Ctx): Challenge[] {
  const n = now(ctx);
  return (slice(ctx).challenges ?? []).filter((c) => !c.who && c.shift - n >= CHALLENGE_CLOSE && c.shift < ERA_END).sort((a, b) => a.shift - b.shift);
}
/** The person's machine as it stands at the bench, by name and kind: what an entry would put on the card. */
export const myMachine = (ctx: Ctx) => ctx.state.player.bot;
/** Why `who` may not enter the open challenge `fid` now, or null when they may. */
export function challengeBar(ctx: Ctx, fid: string, who: string): string | null {
  const c = (slice(ctx).challenges ?? []).find((x) => x.fid === fid);
  if (!c) return "There is no open challenge on the card.";
  if (c.who) return `${whoName(ctx, c.who)} has entered already. The challenge takes one machine.`;
  if (c.shift - now(ctx) < CHALLENGE_CLOSE) return "Entries are closed.";
  if (!ctx.resident(who)) return "Only a resident of the town may enter.";
  // A machine fights once a day on the town ground.
  const day = Math.floor(c.shift / SHIFTS_PER_DAY);
  if ((ctx.state.fixtures ?? []).some((f) => f.by === ID && Math.floor(f.shift / SHIFTS_PER_DAY) === day && (f.a.owner === who || f.b.owner === who))) return "That machine is on the same day's card already.";
  return null;
}
/**
 * A resident enters their own machine in the open challenge, by their own press (an understudy only at a whistle it
 * looks in). The Company's unit is matched to it by the catalogue, the fight goes on the board and is priced at once.
 */
export function enterChallenge(ctx: Ctx, fid: string, who: string): { ok: boolean; why?: string; fixture?: Fixture } {
  if (who !== "you" && !ctx.present(who)) return { ok: false, why: "Not here at this whistle." };
  const bar = challengeBar(ctx, fid, who);
  if (bar) return { ok: false, why: bar };
  const t = slice(ctx), c = t.challenges!.find((x) => x.fid === fid)!;
  const a = machineFor(ctx, who);
  const b = companyUnit(ctx, ctx.rng(`tote.challenge.${fid}`), a, `co-${fid}`);
  const name = whoName(ctx, who);
  const fx: Fixture = {
    id: fid, shift: c.shift, title: CHALLENGE_TITLE, by: ID, a, b, seed: 0,
    stake: `No line rides on it and there is no purse. Entered by ${who === "you" ? "you" : name}; the Company sends a Class ${b.grade} unit. ${who === "you" ? "Your own machine: you may back it, never bet against it." : `${name} may back it and may not bet against it.`}`,
  };
  ctx.state.fixtures.push(fx);
  c.who = who;
  openMarkets(ctx);
  stampAll(ctx);
  if (who === "you") {
    // An act in person: it lights the lamp, and a standing bet rides on it.
    ctx.seen("you");
    ctx.notice(`${name} entered ${a.name} in the open challenge, ${when(c.shift)}, against the Company's Class ${b.grade} ${b.kind}.`, { place: ID, cause: name });
    standingBets(ctx);
  } else {
    ctx.notice(`${name} entered ${a.name} in the open challenge, ${when(c.shift)}, against the Company's Class ${b.grade} ${b.kind}.`, { place: ID, cause: name, kind: "board" });
  }
  return { ok: true, fixture: fx };
}
/** The understudies who look in at this whistle may enter an open challenge, each by its own temperament. Entries that closed empty are taken down. */
function challengeWhistle(ctx: Ctx): void {
  const t = slice(ctx), n = now(ctx);
  for (const c of openChallenges(ctx)) {
    const rnd = ctx.rng(`tote.enter.${c.fid}`);
    for (const r of ctx.state.residents) {
      if (r.isPlayer || !ctx.present(r.id)) continue;
      const p = PUNTER.enter[r.habit] ?? PUNTER.enter.other!;
      if (rnd() < p && enterChallenge(ctx, c.fid, r.id).ok) break;
    }
  }
  for (const c of t.challenges!) {
    if (!c.who && c.shift - n < CHALLENGE_CLOSE && c.shift >= n) {
      ctx.notice(`Nobody entered a machine in the open challenge for ${when(c.shift)}. The Company's unit went back to the gate.`, { place: ID, kind: "board", cause: "The town ground" });
    }
  }
  t.challenges = t.challenges!.filter((c) => c.who ? c.shift >= n - 21 : c.shift - n >= CHALLENGE_CLOSE);
}

/** Post the town ground's exhibition bouts for today and the next three days, once per day. */
export function postCard(ctx: Ctx): Fixture[] {
  const t = slice(ctx), era = ctx.state.clock.era, n = now(ctx);
  const posted: Fixture[] = [];
  const today = Math.floor(n / SHIFTS_PER_DAY);
  for (let d = today; d <= today + 3; d++) {
    if (d * SHIFTS_PER_DAY >= ERA_END) break;
    const key = `${era}:${d}`;
    if (t.cards.includes(key)) continue;
    t.cards.push(key);
    const dow = d % 7;
    const saturday = dow === 5;
    const rnd = ctx.rng(`tote.card.${d}`);
    // A neighbour's machine goes on the card only when its owner looks in at the whistle the card is drawn, which is
    // when they enter it. The Company fills every place nobody entered, under its own name. The person's machine is
    // never drawn: it goes on the card only by their own press, in the open challenge.
    const others = ctx.state.residents.filter((r) => !r.isPlayer && ctx.present(r.id));
    const keepers = others.filter((r) => r.habit === "keeper");
    // A machine fights once a day on the town ground.
    const used: string[] = [];
    const pick = (avoid: string[]): string | null => {
      const free = (xs: typeof others) => xs.filter((r) => !avoid.includes(r.id) && !used.includes(r.id));
      const pool = rnd() < 0.6 && free(keepers).length ? free(keepers) : free(others);
      return pool.length ? pool[Math.floor(rnd() * pool.length)]!.id : null;
    };
    const unit = (a: Fighter, fid: string, avoidName = "") => companyUnit(ctx, rnd, a, fid, avoidName);
    // The matchmaker tries five opponents among the machines entered and takes the closest-matched by the catalogue, so
    // the card is worth a look. With none entered, the Company sends a unit.
    const closest = (a: Fighter, avoid: string[]): Fighter | null => {
      let best = Infinity, b: Fighter | null = null;
      for (let k = 0; k < 5; k++) {
        const who = pick(avoid);
        if (!who) break;
        const cand = machineFor(ctx, who);
        const gap = gapOf(ctx, a, cand);
        if (gap < best) { best = gap; b = cand; }
      }
      if (b?.owner) used.push(b.owner);
      return b;
    };
    const COMPANY_STAKE = (g: string) => `No line rides on it. A Class ${g} unit sent down by the Company to try the keepers.`;
    const whistles = saturday ? [1, 1, 2] : [1, 2];
    whistles.forEach((w, i) => {
      const shift = d * SHIFTS_PER_DAY + w;
      if (shift <= n) return;
      const id = `tote-${era}-${shift}-${i}`;
      if (ctx.state.fixtures.some((f) => f.id === id)) return;
      if (saturday && i === 2) {
        // The open challenge is posted empty. It is a fight only once a resident enters a machine by their own press.
        if (shift - n >= CHALLENGE_CLOSE && !t.challenges!.some((c) => c.fid === id)) t.challenges!.push({ fid: id, shift, who: null });
        return;
      }
      let a: Fighter, b: Fighter;
      let title: string, stake: string;
      {
        const aId = pick([]);
        if (aId) used.push(aId);
        if (!aId) {
          // Nobody entered: two of the Company's units show the ground, under the Company's name.
          const first = ctx.engine.kinds[Math.floor(rnd() * ctx.engine.kinds.length)]!, name = UNIT_NAMES[Math.floor(rnd() * UNIT_NAMES.length)]!;
          a = ctx.engine.company(first, (["D", "E"] as ClassLetter[])[Math.floor(rnd() * 2)]!, { id: `co-${id}`, name });
          b = unit(a, `co2-${id}`, name);
          title = "Company exhibition, the town ground";
          stake = "No line rides on it. No neighbour entered a machine, so the Company shows two of its own units.";
        } else {
          a = machineFor(ctx, aId);
          const theirs = !saturday && rnd() < 0.3 ? null : closest(a, [aId]);
          if (theirs) {
            b = theirs;
            title = saturday ? `Saturday card, bout ${i + 1}` : "Exhibition, the town ground";
            stake = saturday ? "No line rides on it. Fought before the Saturday crowd." : "No line rides on it.";
          } else {
            b = unit(a, `co-${id}`);
            title = "Company exhibition, the town ground";
            stake = COMPANY_STAKE(b.grade ?? "D");
          }
        }
      }
      // No seed: the bout's seed is drawn from the tape at its bell (fightCard), and not before.
      const fx: Fixture = { id, shift, title, by: ID, a, b, seed: 0, stake };
      ctx.state.fixtures.push(fx);
      posted.push(fx);
    });
  }
  if (t.cards.length > 20) t.cards.splice(0, t.cards.length - 20);
  return posted;
}

/** Until the early price closes, the resident's machine on the Tote's own card is the machine as it stands at the bench. */
function refreshEntries(ctx: Ctx): void {
  const n = now(ctx);
  for (const f of ctx.state.fixtures ?? []) {
    if (f.by !== ID || f.result || !earlyOpen(f, n)) continue;
    for (const side of ["a", "b"] as Side[]) {
      if (f[side].owner !== "you") continue;
      const fresh = machineFor(ctx, "you");
      fresh.id = f[side].id;
      f[side] = fresh;
    }
  }
}

// ---------------------------------------------------------------- the whistle

/** Fight the Tote's own bouts that are due. Returns the reports, by fixture id. */
export function fightCard(ctx: Ctx): Map<string, FightReport> {
  const out = new Map<string, FightReport>();
  const due = (ctx.state.fixtures ?? []).filter((f) => f.by === ID && !f.result && f.shift <= now(ctx));
  if (!due.length) return out;
  // The bell: the tape takes in the town as every place before the Tote left it at this whistle, and each bout's seed
  // is drawn from that. Until now the bout had no seed to read.
  const t = slice(ctx);
  advance(t, `bell:${digest(ctx)}`);
  for (const f of due) {
    f.seed = seedOf(t, f.id);
    const r = fightReport(f.a, f.b, f.seed);
    f.result = { winner: r.winner === "a" ? f.a.id : r.winner === "b" ? f.b.id : null, seconds: r.seconds, summary: r.summary };
    out.set(f.id, r);
  }
  return out;
}

/** Who is on what, by side, largest first. */
function backersOf(t: ToteState, fid: string): Record<Side, [string, number, number][]> {
  const out: Record<Side, [string, number, number][]> = { a: [], b: [] };
  for (const s of t.slips) {
    if (s.status !== "open" || s.legs.length !== 1 || s.legs[0]!.fid !== fid) continue;
    const l = s.legs[0]!;
    const had = out[l.side].find((x) => x[0] === s.who && x[2] === (l.price ? 0 : 1));
    if (had) had[1] += s.stake; else out[l.side].push([s.who, s.stake, l.price ? 0 : 1]);
  }
  for (const side of ["a", "b"] as Side[]) { out[side].sort((p, q) => q[1] - p[1]); out[side].splice(8); }
  return out;
}
/** Who is on a fight, by name. Nothing until the fight is closed. */
export function backers(ctx: Ctx, f: Fixture): Record<Side, [string, number, number][]> | null {
  return isClosed(f, now(ctx)) ? backersOf(slice(ctx), f.id) : null;
}

/** A return the board reports, and the least the Register's record takes: scaled with the limits (100 cr a fight). */
export const BIG_RETURN = 150, BIG_GAIN = 100;
function announce(ctx: Ctx, t: ToteState, slips: Slip[]): void {
  const era = ctx.state.clock.era;
  for (const s of slips) {
    ctx.emit(EV.bet, { who: s.who, stake: s.stake, returned: s.paid });
    const name = whoName(ctx, s.who);
    const what = s.legs.length > 1 ? `${s.legs.length === 2 ? "a double" : "a treble"}` : s.legs[0]!.label;
    const fight = (s.why ?? "").replace(/^(Came in|Lost)\. /, "");
    if (s.who === "you") {
      const verdict = s.status === "won" ? `came in: ${s.paid} cr returned on ${s.stake}. ${fight}`
        : s.status === "void" ? `is void: ${s.stake} cr back. ${fight}` : `lost: ${s.stake} cr staked. ${fight}`;
      ctx.notice(`The Tote: your bet on ${what} ${verdict}`.trim(), { place: ID, cause: "The Tote" });
    } else if (s.who === t.follow) {
      const verdict = s.status === "won" ? `came in, ${s.paid} cr back on ${s.stake}` : s.status === "void" ? "came back void" : `lost, ${s.stake} cr staked`;
      ctx.notice(`${name}, whom you follow at the Tote, had a bet on ${what}: it ${verdict}.`, { place: ID, cause: name });
    } else if (s.status === "won" && s.paid >= BIG_RETURN && s.paid - s.stake >= BIG_GAIN) {
      ctx.notice(`${name} drew ${s.paid} cr from the Tote on ${what}.`, { place: ID, cause: name, kind: "board" });
    }
    if (s.status === "won" && s.paid >= BIG_RETURN && (!t.best || t.best.era !== era || s.paid > t.best.amount)) {
      t.best = { era, amount: s.paid, who: s.who, what };
      ctx.enter(`Biggest return at the Tote this era: ${s.paid} cr on ${what}`, name, { place: ID, record: true });
    }
  }
}

/** Settle every fixture that has a result, and void the ones that were never fought. */
export function settleAll(ctx: Ctx, reports: Map<string, FightReport> = new Map()): Slip[] {
  const t = slice(ctx), n = now(ctx), d = desk(ctx);
  const out: Slip[] = [];
  const byId = new Map((ctx.state.fixtures ?? []).map((f) => [f.id, f]));
  let chest = 0;
  for (const fid of Object.keys(t.markets)) {
    const f = byId.get(fid), m = t.markets[fid]!;
    let v: Verdict | null = null, how: How | "void" = "void", rep: FightReport | undefined;
    if (f?.result) {
      const w: Side | null = f.result.winner === f.a.id ? "a" : f.result.winner === f.b.id ? "b" : null;
      if (w === null && !(f.result.seconds > 0)) {
        // Posted and never fought: the Audit's claim on a line that had already gone back, for one.
        v = { o: "void", line: /^Not (heard|fought)/.test(f.result.summary) ? f.result.summary : "Not fought." };
      } else {
        rep = reports.get(fid);
        // A fight another system fought is run again here on the same seed for its report. If that is not the fight that was posted, the result stands and the report is left out.
        if (!rep) { try { rep = fightReport(f.a, f.b, f.seed); } catch { rep = undefined; } }
        if (rep && rep.winner !== w) rep = undefined;
        how = rep ? rep.how : w ? "ko" : "draw";
        const line = rep ? lineOf(rep, f.a, f.b) : w ? `${w === "a" ? f.a.name : f.b.name} beat ${w === "a" ? f.b.name : f.a.name}.` : "No decision.";
        v = { o: w ?? "void", line: w ? line : `Drawn. ${line}`, marks: { a: markOf(f.a), b: markOf(f.b) } };
        if (rep) noteFight(t, f.a, f.b, f.shift, rep, m.pA);
      }
    } else if (!f || f.shift < n - 1 || f.shift >= ERA_END) v = { o: "void", line: "Not fought." };
    if (!v) continue;
    if (f) {
      const rec: ResultRec = {
        fid, shift: f.shift, era: ctx.state.clock.era, title: f.title, by: f.by, a: f.a, b: f.b, seed: f.seed, outcome: v.o, how,
        seconds: f.result?.seconds ?? 0, line: v.line, pubA: m.pA, closeA: offer(m, "a"), closeB: offer(m, "b"), poolA: m.pool.a, poolB: m.pool.b,
        on: backersOf(t, fid),
      };
      t.results.push(rec);
      if (t.results.length > 30) t.results.splice(0, t.results.length - 30);
    }
    const r = settle(t, d, fid, v);
    chest += r.chest;
    out.push(...r.slips);
    delete t.markets[fid];
    if (f && f.by === ID) ctx.notice(`${f.title}: ${v.line}`, { place: ID, kind: "board", cause: "The town ground" });
  }
  if (chest > 0 && ctx.state.town) ctx.state.town.chest += chest;
  announce(ctx, t, out);
  return out;
}

function prune(ctx: Ctx): void {
  const t = slice(ctx), n = now(ctx);
  // Settled slips: the player's last 30 are kept for the slip's rows; the residents' live on in the results and the tallies.
  const mine = t.slips.filter((s) => s.who === "you" && s.status !== "open");
  const keepMine = new Set(mine.slice(-30).map((s) => s.id));
  t.slips = t.slips.filter((s) => s.status === "open" || keepMine.has(s.id));
  // A slip fought and not read is filed for the resident after two days.
  for (const s of t.slips) if (s.who === "you" && s.status !== "open" && !s.read && (s.settled ?? 0) < n - 6) s.read = true;
  for (const [fid, d] of Object.entries(t.done)) if (d.shift < n - 42 || d.shift > n) delete t.done[fid];
  const ids = new Set((ctx.state.fixtures ?? []).map((f) => f.id));
  t.skip = t.skip.filter((id) => ids.has(id));
  // The Tote's own bouts are taken down a week after they are fought.
  ctx.state.fixtures = (ctx.state.fixtures ?? []).filter((f) => !(f.by === ID && f.result && f.shift < n - 21));
  const live = new Set((ctx.state.fixtures ?? []).filter((f) => !f.result).map((f) => f.id));
  t.standing = (t.standing ?? []).filter((id) => live.has(id));
}

export function onWhistle(ctx: Ctx): void {
  const t = slice(ctx);
  if (t.week.n !== ctx.week()) rollWeek(ctx);
  if (t.era.n !== ctx.state.clock.era) t.era = { n: ctx.state.clock.era, tally: {} };
  const reports = fightCard(ctx);
  settleAll(ctx, reports);
  postCard(ctx);
  refreshEntries(ctx);
  openMarkets(ctx);
  // An open challenge is entered only by an owner's press: an understudy's when it looks in at this whistle.
  challengeWhistle(ctx);
  // Only the neighbours who look in at this whistle bet, each under the limits a person meets and from their own purse.
  punterBets(t, desk(ctx), ctx.state.residents.filter((r) => !r.isPlayer && ctx.present(r.id)), ctx.rng("tote.punters"));
  prune(ctx);
}

/**
 * After every system has had its whistle: settle what was fought after the Tote's turn, price what was posted after
 * it, let a standing bet ride on a box of the person's settled at this whistle, take the town as the whistle left it
 * into the tape, and seed every fight not yet fought from the tape.
 */
export function closeWhistle(ctx: Ctx): void {
  const t = slice(ctx);
  settleAll(ctx);
  openMarkets(ctx);
  if (postedNow(ctx)) standingBets(ctx);
  advance(t, digest(ctx));
  stampAll(ctx, true);
}

/**
 * The yard re-timed a hearing ("lines.retimed" {lineId, from, to, fixtureIds}). The market stays open on the fixture,
 * which now stands at its new shift, and every open slip on it carries the new time. Prices and seals follow the
 * fixture's shift, so nothing else moves.
 */
export function onRetimed(ctx: Ctx, p: { to?: number; fixtureIds?: string[] } | undefined): void {
  const ids = new Set(p?.fixtureIds ?? []);
  if (!ids.size) return;
  const byId = new Map((ctx.state.fixtures ?? []).map((f) => [f.id, f]));
  for (const s of slice(ctx).slips) {
    if (s.status !== "open") continue;
    for (const l of s.legs) if (ids.has(l.fid)) l.at = byId.get(l.fid)?.shift ?? l.at;
  }
}

export function rollWeek(ctx: Ctx): void {
  const t = slice(ctx);
  if (t.week.n === ctx.week()) return;
  const rows = Object.entries(t.week.tally).map(([who, x]) => ({ who, n: net(x) })).sort((a, b) => b.n - a.n);
  if (rows.length && rows[0]!.n > 0) {
    const name = whoName(ctx, rows[0]!.who);
    ctx.notice(`The tipsters' table, Week ${t.week.n}: ${name} finished ahead, ${rows[0]!.n} cr up on the week.`, { place: ID, cause: name, kind: "board" });
  }
  t.lastWeek = t.week;
  t.week = { n: ctx.week(), tally: {} };
}

/** The gates shut. Anything fought is settled; a slip still open is on a fight never fought, and its stake goes back. */
export function onAudit(ctx: Ctx): void {
  const t = slice(ctx);
  settleAll(ctx);
  const back = voidOpen(t, desk(ctx), "Not fought before the gates shut. The stake is returned.");
  for (const s of back) ctx.emit(EV.bet, { who: s.who, stake: s.stake, returned: s.paid });
  const mine = back.filter((s) => s.who === "you").reduce((n, s) => n + s.stake, 0);
  if (mine > 0) ctx.notice(`The Tote returned ${mine} cr of your stakes on fights not fought before the gates shut. The Tote writes nothing off: the credits went back to your purse, and the Audit cleared the purse.`, { place: ID, cause: "The Tote" });
  for (const f of ctx.state.fixtures ?? []) if (!f.result && !t.done[f.id]) t.skip.push(f.id);
  ctx.state.fixtures = (ctx.state.fixtures ?? []).filter((f) => f.by !== ID);
  t.markets = {};
  t.cards = [];
  t.challenges = [];
  t.standing = [];
  t.best = null;
  t.era = { n: ctx.state.clock.era + 1, tally: {} };
}

// ---------------------------------------------------------------- place a slip (used by the screen and the check)

export function placeSlip(ctx: Ctx, req: SlipRequest, standing = false) {
  const t = slice(ctx);
  const res = place(t, desk(ctx), req);
  if (res.ok) {
    // The slip is in the tape: every fight not yet fought now has another seed.
    stampAll(ctx);
    // The Induction card listens for this, so "Put on a slip" ticks and pays as the slip is taken. A standing bet is
    // not a slip put on by hand, so it says nothing.
    if (req.who === "you" && !standing) {
      ctx.emit(EV.totePlaced, { who: "you", stake: req.stake, slipId: res.slip!.id });
      // A slip struck by hand is a press of the person's: a standing bet rides on it.
      standingBets(ctx);
    }
  }
  return res;
}
/** The person pressed something that entered their machine in a fight elsewhere (a claim filed, a Stand pressed): a standing bet rides on it. */
export function onPress(ctx: Ctx, p: { who?: string } | undefined): void {
  if (p?.who === "you") standingBets(ctx);
}
export function quoteSlip(ctx: Ctx, req: SlipRequest) {
  return quote(slice(ctx), desk(ctx), req);
}
/** Why the resident may not take a side, if they may not. */
export function barredWhy(ctx: Ctx, f: Fixture, side: Side): string | undefined {
  const d = desk(ctx), barred = barredSide(d, f, "you");
  if (barred === "both") return "Both machines are your crew's. No bet.";
  if (barred === side) return "You may back a machine of your own crew. You may not bet against one.";
  const backed = side === "a" ? f.a : f.b;
  if (ofCrew(d, "you", backed) && refitted(slice(ctx), backed)) return `${backed.name} has been refitted since it last fought in public. The Tote takes your stake on it once it has fought as it stands.`;
  return undefined;
}
/** File the resident's fought slips under Paid. */
export function fileRead(ctx: Ctx): number {
  let n = 0;
  for (const s of slice(ctx).slips) if (s.who === "you" && s.status !== "open" && !s.read) { s.read = true; n++; }
  return n;
}

// ---------------------------------------------------------------- the slip's rows and the strip

export type Row = "open" | "closed" | "fought" | "paid";
/** Which row a slip of the resident's is on: open, closed (its next fight is at the next whistle or its entries are sealed), fought (settled, not yet read), paid. */
export function rowOf(ctx: Ctx, s: Slip): Row {
  if (s.status !== "open") return s.read ? "paid" : "fought";
  const t = slice(ctx), n = now(ctx);
  const legs = s.legs.filter((l) => !t.done[l.fid]).sort((a, b) => a.at - b.at);
  const next = legs[0], f = next ? (ctx.state.fixtures ?? []).find((x) => x.id === next.fid) : undefined;
  return next && (next.at - n <= RULES.earlyCloses || (f && isSealed(f, n))) ? "closed" : "open";
}
export const mySlips = (ctx: Ctx) => slice(ctx).slips.filter((s) => s.who === "you");
/** What an open slip returns if it comes in (indicative for the pool). */
export function wouldReturn(t: ToteState, s: Slip): number {
  return s.legs[0]!.price === null ? poolShare(t, s) : returnAt(s.stake, s.legs.filter((l) => !l.x).map((l) => l.price!));
}

export interface StripLine { text: string; open: number; unread: number; fid?: string }
/**
 * The slip shut, as one line. On the yard and the docket it leads with the resident's next fight and its price; on
 * the other screens it is a count. Null when there is nothing to say (or on the Tote's own screen, which is the board).
 */
export function stripLine(ctx: Ctx, placeId: string): StripLine | null {
  if (placeId === ID) return null;
  const t = slice(ctx), n = now(ctx);
  const mine = mySlips(ctx);
  const open = mine.filter((s) => s.status === "open"), unread = mine.filter((s) => s.status !== "open" && !s.read);
  const count = `${open.length} open${unread.length ? `, ${unread.length} fought and to read` : ""}`;
  if (placeId !== "lines" && placeId !== "goals") return open.length || unread.length ? { text: count, open: open.length, unread: unread.length } : null;
  // Your own machine's next fight first; failing that, the next fight you have a slip on.
  const fx = board(ctx);
  const own = fx.find((f) => f.a.owner === "you" || f.b.owner === "you");
  const backed = fx.find((f) => open.some((s) => s.legs.some((l) => l.fid === f.id)));
  const f = own ?? backed;
  if (!f) return open.length || unread.length ? { text: count, open: open.length, unread: unread.length } : null;
  const m = t.markets[f.id]!;
  const on = open.filter((s) => s.legs.some((l) => l.fid === f.id));
  const leg = on[0]?.legs.find((l) => l.fid === f.id);
  const side: Side = leg ? leg.side : f.a.owner === "you" ? "a" : f.b.owner === "you" ? "b" : "a";
  const fr = leg ? leg.price : earlyOpen(f, n) ? offer(m, side) : null;
  const price = fr ? fracText(fr) : leg ? "pool" : isSealed(f, n) ? "entries sealed" : earlyOpen(f, n) ? "no early price" : "pool only";
  const staked = on.reduce((x, s) => x + s.stake, 0);
  const title = f.title.replace(/^Hearing, /, "").replace(/^The Audit, /, "Audit, ").replace(/, the town ground$/, "");
  return { text: `${when(f.shift)} ${title} | ${side === "a" ? f.a.name : f.b.name} ${price}, ${staked ? `${staked} on` : "nothing on"}  |  ${count}`, open: open.length, unread: unread.length, fid: f.id };
}

// ---------------------------------------------------------------- neighbours

export interface Tipster { who: string; week: Tally; era: Tally }
/** Every resident with a slip this era, furthest ahead on the era first. */
export function tipsters(ctx: Ctx): Tipster[] {
  const t = slice(ctx), zero: Tally = { staked: 0, returned: 0, back: 0, slips: 0, won: 0 };
  return Object.entries(t.era.tally).map(([who, era]) => ({ who, era, week: t.week.tally[who] ?? zero })).sort((p, q) => net(q.era) - net(p.era) || p.who.localeCompare(q.who));
}
/** Follow one neighbour's slips (or none). Only a resident of this town, never yourself. */
export function follow(ctx: Ctx, who: string | null): void {
  const t = slice(ctx);
  t.follow = who && who !== "you" && ctx.resident(who) ? who : null;
}
/** A neighbour's slips on fights already closed or fought, newest first: what the board lets anyone see. */
export function neighbourSlips(ctx: Ctx, who: string): { when: number; text: string; fid: string; result?: ResultRec; closed: boolean }[] {
  const t = slice(ctx), n = now(ctx), out: { when: number; text: string; fid: string; result?: ResultRec; closed: boolean }[] = [];
  for (const f of board(ctx)) {
    if (!isClosed(f, n)) continue;
    for (const s of t.slips) {
      const l = s.legs[0]!;
      if (s.who !== who || s.status !== "open" || s.legs.length !== 1 || l.fid !== f.id) continue;
      out.push({ when: f.shift, fid: f.id, closed: true, text: `${s.stake} cr on ${legName(l)} at ${l.price ? fracText(l.price) : "the pool"}, ${f.title}` });
    }
  }
  for (const r of [...t.results].reverse()) {
    for (const side of ["a", "b"] as Side[]) {
      for (const [w, stake, pool] of r.on[side]) {
        if (w !== who) continue;
        const name = side === "a" ? r.a.name : r.b.name;
        out.push({ when: r.shift, fid: r.fid, result: r, closed: false, text: `${stake} cr on ${name}${pool ? " in the pool" : ""}, ${r.title}: ${r.outcome === "void" ? "void, stake back" : r.outcome === side ? "came in" : "lost"}` });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the Audit's card

export interface AuditCard { fixtures: Fixture[]; held: number; total: number; atStake: { lineId: string; good: string; crew: string; shift: number }[]; filed: number; heldOff: number; lost: number }
/** The Company's claims in weeks 7 and 8, with the town's lines at stake. Null when the Audit has nothing on the board. */
export function auditCard(ctx: Ctx): AuditCard | null {
  const fx = board(ctx).filter((f) => f.by === "audit");
  const a = ctx.state.places.audit as { filed?: number; held?: number; lost?: number; posted?: boolean } | undefined;
  if (!fx.length && !(a?.filed && ctx.mod("audit.march", 0) > 0)) return null;
  const lines = ctx.state.lines ?? [];
  const atStake = fx.map((f) => {
    const line = lines.find((l) => l.id === (f.id.split(".")[1] ?? ""));
    return { lineId: line?.id ?? f.title.replace(/^.*Line /, ""), good: line?.good ?? "", crew: line?.holder ? ctx.crew(line.holder)?.name ?? line.holder : "the Company", shift: f.shift };
  });
  return { fixtures: fx, held: lines.filter((l) => l.holder).length, total: lines.length, atStake, filed: a?.filed ?? 0, heldOff: a?.held ?? 0, lost: a?.lost ?? 0 };
}

// ---------------------------------------------------------------- docket and badge

export const todayFixtures = (ctx: Ctx) => board(ctx).filter((f) => f.shift - now(ctx) <= SHIFTS_PER_DAY);

export function docket(ctx: Ctx): DocketLine[] {
  const t = slice(ctx), n = now(ctx);
  const out: DocketLine[] = [];
  const all = mySlips(ctx);
  // Fought and not yet read.
  const unread = all.filter((s) => s.status !== "open" && !s.read);
  if (unread.length) {
    const won = unread.filter((s) => s.status === "won"), back = unread.filter((s) => s.status === "void");
    const one = unread.length === 1 ? unread[0]! : null;
    out.push({
      span: "yours", mark: true,
      text: one ? `Your bet on ${one.legs.length > 1 ? "a multiple" : one.legs[0]!.label} was fought. ${one.why ?? ""}`.trim()
        : `${unread.length} bets of yours were fought: ${won.length} came in${back.length ? `, ${back.length} came back void` : ""}. The Grandstand says how each went`,
      pay: `${unread.reduce((x, s) => x + s.paid, 0)} cr returned on ${unread.reduce((x, s) => x + s.stake, 0)} cr staked, already in your purse`,
      go: { place: ID, sub: "slips" }, charge: 0,
    });
  }
  const mine = all.filter((s) => s.status === "open");
  // One line a selection: a single names the machine it is against (a line may hear two claims at one hearing, with the
  // same keeper in both), and two slips on the same selection share a line.
  const said = new Map<string, { line: DocketLine; rets: number[] }>();
  for (const s of mine) {
    const pending = s.legs.filter((l) => !t.done[l.fid]);
    const fx = pending.map((l) => ctx.state.fixtures.find((f) => f.id === l.fid)).filter((f): f is Fixture => !!f);
    if (!fx.length || !fx.every((f) => f.shift === n + 1)) continue;
    const pool = s.legs[0]!.price === null;
    const ret = wouldReturn(t, s);
    const single = s.legs.length === 1 ? s.legs[0]! : null;
    const what = single ? `${single.label} against ${single.side === "a" ? fx[0]!.b.name : fx[0]!.a.name}` : `a ${s.legs.length === 2 ? "double" : "treble"}`;
    const had = said.get(what);
    if (had) {
      had.rets.push(ret);
      had.line.text = `Your ${had.rets.length} bets on ${what} are closed and settle at the next whistle`;
      had.line.pay = `${had.rets.join(" cr and ")} cr if they come in`;
      continue;
    }
    if (said.size >= 2) break;
    const line: DocketLine = {
      span: "yours", mark: true,
      text: `Your bet on ${what} is closed and settles at the next whistle`,
      pay: pool ? `about ${ret} cr if it comes in` : `${ret} cr if it comes in`,
      go: { place: ID, sub: "slips" }, charge: 0,
    };
    said.set(what, { line, rets: [ret] });
    out.push(line);
  }
  // The open challenge: an entry only the resident can make, with what it pays said before they press.
  const ch = openChallenges(ctx).find((c) => !challengeBar(ctx, c.fid, "you"));
  if (ch) {
    const bot = myMachine(ctx);
    out.push({
      span: ch.shift - n <= SHIFTS_PER_DAY ? "tonight" : "week",
      text: `The open challenge, ${dayName(ch.shift)} ${WH[ch.shift % 3]} on the town ground: the Company sends a unit against the first machine a resident enters. Enter ${bot.name} at the Grandstand by ${when(ch.shift - CHALLENGE_CLOSE)}`,
      pay: `no purse and no line; a fight on ${bot.name}'s public form, and you may back it to ${RULES.fightLimit} cr`,
      go: { place: ID, sub: `fixture:${ch.fid}` }, charge: 0,
    });
  }
  // Your machine in the open challenge, until it is fought.
  const entered = board(ctx).find((f) => f.title === CHALLENGE_TITLE && (f.a.owner === "you" || f.b.owner === "you"));
  if (entered && !mine.some((s) => s.legs.some((l) => l.fid === entered.id))) {
    const side: Side = entered.a.owner === "you" ? "a" : "b", other = side === "a" ? entered.b : entered.a;
    const fr = earlyOpen(entered, n) ? offer(t.markets[entered.id]!, side) : null;
    const s = fr ? Math.min(RULES.fightLimit, mostAt([fr])) : 0;
    out.push({
      span: "yours",
      text: `${(side === "a" ? entered.a : entered.b).name} is entered in the open challenge, ${when(entered.shift)}, against the Company's Class ${other.grade ?? "?"} ${other.kind}`,
      pay: fr ? `${fracText(fr)} on the early price: ${s} cr returns ${returnAt(s, [fr])} cr if it wins` : "the early price has shut; the pool is open until the bell",
      go: { place: ID, sub: `fixture:${entered.id}` }, charge: 0,
    });
  }
  // The neighbour you follow, on a fight now closed.
  if (t.follow) {
    const theirs = neighbourSlips(ctx, t.follow).find((x) => x.closed);
    const tf = theirs ? (ctx.state.fixtures ?? []).find((f) => f.id === theirs.fid) : undefined;
    if (theirs) out.push({ span: "tonight", text: `${whoName(ctx, t.follow)}, whom you follow, has ${theirs.text}, ${when(theirs.when)}`, pay: tf && isSealed(tf, n) ? "the entries are sealed: no more money is taken" : tf && tf.by !== ID ? "the pool is open until the entries are sealed" : "the pool is open until the bell", go: { place: ID, sub: `fixture:${theirs.fid}` }, charge: 0 });
  }
  // The closest-priced fight of the day.
  let best: { f: Fixture; gap: number } | null = null;
  for (const f of todayFixtures(ctx)) {
    if (isSealed(f, n)) continue;
    const gap = Math.abs(t.markets[f.id]!.pA - 0.5);
    if (!best || gap < best.gap) best = { f, gap };
  }
  if (best) {
    const f = best.f, m = t.markets[f.id]!;
    const fa = offer(m, "a"), fb = offer(m, "b");
    const early = earlyOpen(f, n) && fa && fb;
    // The shorter price, which is the book's favourite.
    const fav: Side = fa && fb && fa[0] * fb[1] <= fb[0] * fa[1] ? "a" : "b";
    const fr = fav === "a" ? fa : fb;
    out.push({
      span: "tonight",
      text: early
        ? `On the Tote: ${f.title}, ${dayName(f.shift)} ${WH[f.shift % 3]}. ${f.a.name} ${fracText(fa!)}, ${f.b.name} ${fracText(fb!)}`
        : `On the Tote: ${f.title}, ${f.a.name} against ${f.b.name}. Early price closed; the pool is open`,
      pay: early && fr ? `${returnAt(Math.min(RULES.fightLimit, mostAt([fr])), [fr])} cr back on a ${Math.min(RULES.fightLimit, mostAt([fr]))} cr stake on ${fav === "a" ? f.a.name : f.b.name}`
        : m.pool.a + m.pool.b > 0 ? `a share of a ${m.pool.a + m.pool.b} cr pool` : "nothing staked yet",
      go: { place: ID, sub: `fixture:${f.id}` }, charge: 0,
    });
  }
  return out;
}

/** What a pool slip would be paid if its side won with the pool as it stands. */
export function poolShare(t: ToteState, s: Slip): number {
  const m = t.markets[s.legs[0]!.fid];
  if (!m) return 0;
  const side = s.legs[0]!.side, other = side === "a" ? "b" : "a";
  if (m.pool[side] <= 0 || m.pool[other] <= 0) return s.stake;
  const total = m.pool.a + m.pool.b;
  return Math.floor((s.stake * (total - rakeOf(total, m.pool[other]).rake)) / m.pool[side]);
}

/** The resident's book: this week and this era, what is held, and the room left under the limits. */
export function myBook(ctx: Ctx): { week: Tally; era: Tally; last: Tally | null; held: number; openN: number; room: number } {
  const t = slice(ctx), zero: Tally = { staked: 0, returned: 0, back: 0, slips: 0, won: 0 };
  const open = mySlips(ctx).filter((s) => s.status === "open");
  const week = t.week.tally.you ?? zero;
  return { week, era: t.era.tally.you ?? zero, last: t.lastWeek?.tally.you ?? null, held: open.reduce((n, s) => n + s.stake, 0), openN: open.length, room: Math.max(0, RULES.weekLimit - atRisk(week)) };
}

export function badge(ctx: Ctx): string | undefined {
  const unread = mySlips(ctx).filter((s) => s.status !== "open" && !s.read).length;
  if (unread) return `${unread} to read`;
  const n = todayFixtures(ctx).length;
  return n ? `${n} today` : undefined;
}
