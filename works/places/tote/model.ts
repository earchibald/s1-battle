/**
 * The Tote in the world: the exhibition card it posts, markets on every fixture, the whistle (fight its own bouts,
 * settle on results, the residents' bets), notices, the Register, the docket. DOM-free.
 */
import { EV } from "../../core/keys";
import { SHIFTS_PER_DAY, SHIFTS_PER_ERA, type Ctx, type DocketLine, type Fixture } from "../../core/types";
import type { ClassLetter, Fighter, Kind } from "../../engine/api";
import {
  addForm, clearAtAudit, formKey, earlyOpen, fracText, isUpcoming, newTote, offer, openMarket, place, punterBets, quote, rakeOf,
  residentMachine, returnAt, settle, type Outcome, type Purse, type ResultRec, type Side, type Slip, type SlipRequest, type ToteState,
} from "./rules";

export const ID = "tote";
export const slice = (ctx: Ctx): ToteState => ctx.place<ToteState>(ID, newTote);
export const now = (ctx: Ctx) => ctx.state.clock.shift;
export const ERA_END = SHIFTS_PER_ERA;
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function purse(ctx: Ctx, t: ToteState): Purse {
  return {
    take(who, n) {
      if (who === "you") return ctx.spendCredits(n, "Stake at the Tote");
      t.bank.punters -= n;
      return true;
    },
    give(who, n) {
      if (who === "you") ctx.addCredits(n, "Return from the Tote");
      else t.bank.punters += n;
    },
  };
}

export const whoName = (ctx: Ctx, who: string | undefined) =>
  !who ? "" : who === "company" ? "The Company" : who === "you" ? ctx.state.player.name : ctx.resident(who)?.name ?? who;

/** Fixtures on the board, soonest first. */
export function board(ctx: Ctx): Fixture[] {
  const t = slice(ctx);
  return (ctx.state.fixtures ?? []).filter((f) => isUpcoming(t, f, now(ctx), ERA_END) && t.markets[f.id]).sort((a, b) => a.shift - b.shift || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------- the town ground card

const UNIT_NAMES = ["STORES UNIT", "GATE UNIT", "WEIGHBRIDGE UNIT", "YARD UNIT"];
function machineFor(ctx: Ctx, residentId: string): Fighter {
  if (residentId === "you") {
    const bot = ctx.state.player.bot;
    const f = ctx.engine.stock(bot.kind as Kind, { id: "m-you", name: bot.name, owner: "you" });
    return bot.build !== undefined ? { ...f, build: bot.build } : f;
  }
  const idx = ctx.state.residents.findIndex((r) => r.id === residentId);
  const r = ctx.state.residents[idx]!;
  const m = residentMachine(r, idx, ctx.engine.kinds);
  return ctx.engine.stock(m.kind as Kind, { id: `m-${r.id}`, name: m.name, owner: r.id });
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
    const others = ctx.state.residents.filter((r) => !r.isPlayer);
    const keepers = others.filter((r) => r.habit === "keeper");
    // A machine fights once a day on the town ground.
    const used: string[] = [];
    const pick = (avoid: string[]): string => {
      const pool = (rnd() < 0.6 && keepers.length ? keepers : others).filter((r) => !avoid.includes(r.id) && !used.includes(r.id));
      return (pool.length ? pool : others)[Math.floor(rnd() * (pool.length || others.length))]!.id;
    };
    // The matchmaker tries five opponents and takes the closest-matched, so the card is worth a look.
    const closest = (a: Fighter, avoid: string[]): Fighter => {
      let best = Infinity, b = machineFor(ctx, pick(avoid));
      for (let k = 0; k < 5; k++) {
        const cand = k === 0 ? b : machineFor(ctx, pick(avoid));
        let gap = 0.5;
        try { gap = Math.abs(ctx.engine.winChance(a, cand) - 0.5); } catch { /* engine trouble: any opponent will do */ }
        if (gap < best) { best = gap; b = cand; }
      }
      if (b.owner) used.push(b.owner);
      return b;
    };
    const whistles = saturday ? [1, 1, 2] : [1, 2];
    whistles.forEach((w, i) => {
      const shift = d * SHIFTS_PER_DAY + w;
      if (shift <= n) return;
      const id = `tote-${era}-${shift}-${i}`;
      if (ctx.state.fixtures.some((f) => f.id === id)) return;
      const aId = pick([]);
      used.push(aId);
      let a = machineFor(ctx, aId), b: Fighter;
      let title: string, stake: string;
      if (saturday && i === 2) {
        // The open challenge: the player's own machine against a resident's, on Saturday night.
        a = machineFor(ctx, "you");
        b = closest(a, []);
        title = "Saturday card, the open challenge";
        stake = "The Marshal's ribbon and the form book. Your own machine: you may back it, never lay it.";
      } else if (!saturday && rnd() < 0.3) {
        // The Company sends whichever of Classes C to F makes the closest bout of it.
        const kind = ctx.engine.kinds[Math.floor(rnd() * ctx.engine.kinds.length)]!;
        const unitName = UNIT_NAMES[Math.floor(rnd() * UNIT_NAMES.length)]!;
        let grade: ClassLetter = "D", best = Infinity;
        for (const g of ["C", "D", "E", "F"] as ClassLetter[]) {
          let gap = 0.5;
          try { gap = Math.abs(ctx.engine.winChance(a, ctx.engine.company(kind, g, { id: `co-${id}`, name: unitName })) - 0.5); } catch { /* keep D */ }
          if (gap < best) { best = gap; grade = g; }
        }
        b = ctx.engine.company(kind, grade, { id: `co-${id}`, name: unitName });
        title = "Company exhibition, the town ground";
        stake = `No line rides on it. A Class ${grade} unit sent down by the Company to try the keepers.`;
      } else {
        b = closest(a, [aId]);
        title = saturday ? `Saturday card, bout ${i + 1}` : "Exhibition, the town ground";
        stake = saturday ? "No line rides on it. Fought before the Saturday crowd." : "No line rides on it.";
      }
      const fx: Fixture = { id, shift, title, by: ID, a, b, seed: ctx.seedFor(`tote.bout.${id}`), stake };
      ctx.state.fixtures.push(fx);
      posted.push(fx);
    });
  }
  if (t.cards.length > 20) t.cards.splice(0, t.cards.length - 20);
  return posted;
}

/** Open a market on every fixture that has none. */
export function openMarkets(ctx: Ctx): void {
  const t = slice(ctx);
  for (const f of ctx.state.fixtures ?? []) {
    if (t.markets[f.id] || !isUpcoming(t, f, now(ctx), ERA_END)) continue;
    let p = 0.5;
    try { p = ctx.engine.winChance(f.a, f.b); } catch (e) { console.warn("tote: winChance failed", e); }
    t.markets[f.id] = openMarket(f.id, Number.isFinite(p) ? p : 0.5);
  }
}

// ---------------------------------------------------------------- the whistle

const outcomeOf = (f: Fixture): Outcome => (f.result?.winner === f.a.id ? "a" : f.result?.winner === f.b.id ? "b" : "void");

function record(ctx: Ctx, t: ToteState, f: Fixture, o: Outcome): void {
  const m = t.markets[f.id];
  const rec: ResultRec = {
    fid: f.id, shift: f.shift, era: ctx.state.clock.era, title: f.title, by: f.by, a: f.a, b: f.b, seed: f.seed, outcome: o,
    seconds: f.result?.seconds ?? 0, summary: f.result?.summary ?? "Not fought. Stakes returned.",
    closeA: m ? offer(m, "a") : null, closeB: m ? offer(m, "b") : null, poolA: m?.pool.a ?? 0, poolB: m?.pool.b ?? 0,
  };
  t.results.push(rec);
  if (t.results.length > 40) t.results.splice(0, t.results.length - 40);
  if (f.result) {
    addForm(t, formKey(f.a), o === "a" ? "W" : o === "b" ? "L" : "D");
    addForm(t, formKey(f.b), o === "b" ? "W" : o === "a" ? "L" : "D");
  }
}

function announce(ctx: Ctx, t: ToteState, slips: Slip[]): void {
  const era = ctx.state.clock.era;
  for (const s of slips) {
    ctx.emit(EV.bet, { who: s.who, stake: s.stake, returned: s.paid });
    const name = whoName(ctx, s.who);
    const what = s.legs.length > 1 ? `${s.legs.length === 2 ? "a double" : "a treble"}` : s.legs[0]!.label;
    if (s.who === "you") {
      const oneSided = s.status === "void" && s.legs[0]!.price === null && t.done[s.legs[0]!.fid]?.o !== "void";
      const verdict = s.status === "won" ? `came in: ${s.paid} cr returned on ${s.stake}`
        : oneSided ? `is void, as nobody backed the other side of the pool: ${s.stake} cr back`
        : s.status === "void" ? `is void (no result): ${s.stake} cr back` : `lost: ${s.stake} cr staked`;
      ctx.notice(`The Tote: your slip on ${what} ${verdict}.`, { place: ID, cause: "The Tote" });
    } else if (s.status === "won" && s.paid >= 1000 && s.paid - s.stake >= 500) {
      ctx.notice(`${name} drew ${s.paid} cr from the Tote on ${what}.`, { place: ID, cause: name, kind: "board" });
    }
    if (s.status === "won" && s.paid >= 1000 && (!t.best || t.best.era !== era || s.paid > t.best.amount)) {
      t.best = { era, amount: s.paid, who: s.who, what };
      ctx.enter(`Biggest return at the Tote this era: ${s.paid} cr on ${what}`, name, { place: ID, record: true });
    }
  }
}

/** Settle every fixture that has a result, and void the ones that were never fought. */
export function settleAll(ctx: Ctx): Slip[] {
  const t = slice(ctx), n = now(ctx), p = purse(ctx, t);
  const out: Slip[] = [];
  const byId = new Map((ctx.state.fixtures ?? []).map((f) => [f.id, f]));
  let chest = 0;
  for (const fid of Object.keys(t.markets)) {
    const f = byId.get(fid);
    let o: Outcome | null = null;
    if (f?.result) o = outcomeOf(f);
    else if (!f || f.shift < n - 1 || f.shift >= ERA_END) o = "void";
    if (o === null) continue;
    if (f) record(ctx, t, f, o);
    const r = settle(t, fid, o, n, p);
    chest += r.chest;
    out.push(...r.slips);
    delete t.markets[fid];
    if (f && f.by === ID) ctx.notice(`${f.title}: ${o === "void" ? `${f.a.name} and ${f.b.name} drew` : `${o === "a" ? f.a.name : f.b.name} beat ${o === "a" ? f.b.name : f.a.name}`}.`, { place: ID, kind: "board", cause: "The town ground" });
  }
  if (chest > 0 && ctx.state.town) ctx.state.town.chest += chest;
  announce(ctx, t, out);
  return out;
}

/** Fight the Tote's own bouts that are due. */
export function fightCard(ctx: Ctx): void {
  for (const f of ctx.state.fixtures ?? []) {
    if (f.by !== ID || f.result || f.shift > now(ctx)) continue;
    const r = ctx.engine.runFight([f.a, f.b], f.seed);
    f.result = { winner: r.winner, seconds: r.seconds, summary: r.summary.join(" ") };
  }
}

function prune(ctx: Ctx): void {
  const t = slice(ctx), n = now(ctx);
  // Settled slips: the player's last 30 are kept for the slip's settled row; the residents' are only tallied.
  const mine = t.slips.filter((s) => s.who === "you" && s.status !== "open");
  const keepMine = new Set(mine.slice(-30).map((s) => s.id));
  t.slips = t.slips.filter((s) => s.status === "open" || keepMine.has(s.id));
  for (const [fid, d] of Object.entries(t.done)) if (d.shift < n - 42 || d.shift > n) delete t.done[fid];
  const ids = new Set((ctx.state.fixtures ?? []).map((f) => f.id));
  t.skip = t.skip.filter((id) => ids.has(id));
  // The Tote's own bouts are taken down a week after they are fought.
  ctx.state.fixtures = (ctx.state.fixtures ?? []).filter((f) => !(f.by === ID && f.result && f.shift < n - 21));
}

export function onWhistle(ctx: Ctx): void {
  const t = slice(ctx);
  if (t.week.n !== ctx.week()) rollWeek(ctx);
  fightCard(ctx);
  settleAll(ctx);
  postCard(ctx);
  openMarkets(ctx);
  punterBets(t, ctx.state.fixtures, ctx.state.residents, ctx.rng("tote.punters"), now(ctx), ERA_END, purse(ctx, t));
  prune(ctx);
}

export function rollWeek(ctx: Ctx): void {
  const t = slice(ctx);
  const rows = Object.entries(t.week.tally).map(([who, x]) => ({ who, net: x.returned - x.staked })).sort((a, b) => b.net - a.net);
  if (rows.length && rows[0]!.net > 0) {
    const name = whoName(ctx, rows[0]!.who);
    ctx.notice(`The tipsters' table, Week ${t.week.n}: ${name} finished ahead, ${rows[0]!.net} cr up on the week.`, { place: ID, cause: name, kind: "board" });
  }
  t.lastWeek = t.week;
  t.week = { n: ctx.week(), tally: {} };
}

export function onAudit(ctx: Ctx): void {
  const t = slice(ctx);
  const cleared = clearAtAudit(t, now(ctx));
  const mine = cleared.filter((s) => s.who === "you").reduce((n, s) => n + s.stake, 0);
  if (mine > 0) ctx.notice(`The Audit wrote off ${mine} cr of your open stakes at the Tote with the era's balances.`, { place: ID, cause: "The Audit" });
  for (const f of ctx.state.fixtures ?? []) if (!f.result && !t.done[f.id]) t.skip.push(f.id);
  ctx.state.fixtures = (ctx.state.fixtures ?? []).filter((f) => f.by !== ID);
  t.markets = {};
  t.cards = [];
  t.best = null;
}

// ---------------------------------------------------------------- place a slip (used by the screen and the check)

export function placeSlip(ctx: Ctx, req: SlipRequest) {
  const t = slice(ctx);
  const res = place(t, ctx.state.fixtures, purse(ctx, t), req, now(ctx), ERA_END);
  // The Induction card listens for this, so "Put on a slip" ticks and pays as the slip is taken.
  if (res.ok && req.who === "you") ctx.emit("tote.placed", { who: "you", stake: req.stake });
  return res;
}
export function quoteSlip(ctx: Ctx, req: SlipRequest) {
  return quote(slice(ctx), ctx.state.fixtures, req, now(ctx), ERA_END);
}

// ---------------------------------------------------------------- docket and badge

export const todayFixtures = (ctx: Ctx) => board(ctx).filter((f) => f.shift - now(ctx) <= SHIFTS_PER_DAY);
export const dayName = (shift: number) => DAY_NAMES[Math.floor((shift % 21) / SHIFTS_PER_DAY)]!;

export function docket(ctx: Ctx): DocketLine[] {
  const t = slice(ctx), n = now(ctx);
  const out: DocketLine[] = [];
  const mine = t.slips.filter((s) => s.who === "you" && s.status === "open");
  // One line a selection: a single names the machine it is against (a line may hear two claims at one hearing, with the
  // same keeper in both), and two slips on the same selection share a line.
  const said = new Map<string, { line: DocketLine; rets: number[] }>();
  for (const s of mine) {
    const pending = s.legs.filter((l) => !t.done[l.fid]);
    const fx = pending.map((l) => ctx.state.fixtures.find((f) => f.id === l.fid)).filter((f): f is Fixture => !!f);
    if (!fx.length || !fx.every((f) => f.shift === n + 1)) continue;
    const pool = s.legs[0]!.price === null;
    const ret = pool ? poolShare(t, s) : returnAt(s.stake, s.legs.map((l) => l.price!));
    const single = s.legs.length === 1 ? s.legs[0]! : null;
    const what = single ? `${single.label} against ${single.side === "a" ? fx[0]!.b.name : fx[0]!.a.name}` : `a ${s.legs.length === 2 ? "double" : "treble"}`;
    const had = said.get(what);
    if (had) {
      had.rets.push(ret);
      had.line.text = `Your ${had.rets.length} slips on ${what} settle at the next whistle`;
      had.line.pay = `${had.rets.join(" cr and ")} cr if they come in`;
      continue;
    }
    if (said.size >= 3) break;
    const line: DocketLine = {
      span: "yours", mark: true,
      text: `Your slip on ${what} settles at the next whistle`,
      pay: pool ? `about ${ret} cr if it comes in` : `${ret} cr if it comes in`,
      go: { place: ID, sub: "slips" },
    };
    said.set(what, { line, rets: [ret] });
    out.push(line);
  }
  const today = todayFixtures(ctx).filter((f) => earlyOpen(f, n) || t.markets[f.id]);
  let best: { f: Fixture; gap: number } | null = null;
  for (const f of today) {
    const m = t.markets[f.id]!;
    const gap = Math.abs(m.pA - 0.5);
    if (!best || gap < best.gap) best = { f, gap };
  }
  if (best) {
    const f = best.f, m = t.markets[f.id]!;
    const fa = offer(m, "a"), fb = offer(m, "b");
    const fav: Side = m.pA >= 0.5 ? "a" : "b";
    const fr = fav === "a" ? fa : fb;
    const early = earlyOpen(f, n) && fa && fb;
    out.push({
      span: "tonight",
      text: early
        ? `On the Tote: ${f.title}, ${dayName(f.shift)} ${["06.00", "14.00", "22.00"][f.shift % 3]}. ${f.a.name} ${fracText(fa!)}, ${f.b.name} ${fracText(fb!)}`
        : `On the Tote: ${f.title}, ${f.a.name} against ${f.b.name}. Early price closed; the pool is open`,
      pay: early && fr ? `${returnAt(100, [fr])} cr back on a 100 cr stake on ${fav === "a" ? f.a.name : f.b.name}`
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
  return Math.floor((s.stake * (total - rakeOf(total).rake)) / m.pool[side]);
}

export function badge(ctx: Ctx): string | undefined {
  const n = todayFixtures(ctx).length;
  return n ? `${n} today` : undefined;
}

