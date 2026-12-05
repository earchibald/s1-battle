/**
 * One fight, stepped a tick at a time on the arena's simulator (src/sim, 60 Hz). `runFight` runs a Bout to its end;
 * the replay steps the very same Bout while it draws, so both give the same result. No DOM.
 *
 * Deterministic for (fighters, seed). Inside the simulator the machines are called m0..m3 (it keys bots by name, and
 * one of its steering rules reads the length of the name), so what a machine is called outside never changes a fight.
 */
import { DEFAULT_STYLE, styleOf } from "../../shared/build";
import { defFromBuild } from "../../shared/logic";
import type { Intent, Maneuver } from "../../shared/types";
import { decideTrained } from "../../src/brain/trained/policy";
import type { Bot } from "../../src/sim/bot";
import { Driver, baselinePolicy, type Policy } from "../../src/sim/driver";
import type { HitWeapon, SimEvent } from "../../src/sim/events";
import { makeRng } from "../../src/sim/math";
import { World } from "../../src/sim/world";
import type { Fighter, FightResult } from "./api";
import { resolve, type Handicap, type Resolved } from "./builds";
import { trainedNet } from "./model";

const HOLDING: Maneuver[] = ["crush", "drag_to_pit", "drag_to_saws", "release"];
const mix32 = (a: number, b: number) => (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;

/** The trained net under a ladder handicap: exactly the "choice" knob of scripts/difficulty-ladder.ts. */
function netPolicy(handicap: Handicap | null, seed: number): Policy {
  const net = trainedNet();
  if (!net) return baselinePolicy;
  const rng = makeRng(seed);
  const temp = handicap?.temp ?? 0;
  return (bot, world) => {
    const style = bot.def.build.logic.trained ? styleOf(bot.def.build) : DEFAULT_STYLE;
    const d = decideTrained(net, bot, world, style, rng);
    let intent = d.intent;
    const scored = d.scored;
    if (temp > 0 && scored.length > 1) {
      const best = scored[0]!.value;
      const p = scored.map((c) => Math.exp((c.value - best) / temp));
      let r = rng.next() * p.reduce((a, b) => a + b, 0);
      let pick = 0;
      while (pick < p.length - 1 && r > p[pick]!) r -= p[pick++]!;
      const c = scored[pick]!;
      const target = bot.holding && HOLDING.includes(c.maneuver) ? bot.holding.id : c.target;
      intent = { ...intent, maneuver: c.maneuver, target, probabilities: { [c.maneuver]: 1 }, note: `T=${temp}: ${c.maneuver}` } as Intent;
    }
    return intent;
  };
}

/** A Driver in which a machine may have its own decision cadence (the handicapped grades think once a second). */
class SeatDriver extends Driver {
  cad = new Map<string, number>();
  override cadenceOf(b: Bot): number {
    return this.cad.get(b.id) ?? b.def.stats.cadence;
  }
}

export interface Seat {
  /** Seat number, 0..3: the start corner. */
  index: number;
  fighter: Fighter;
  /** The id results are keyed by: the fighter's id, made unique within the fight. */
  id: string;
  /** The name shown: the fighter's name, made unique within the fight. */
  name: string;
  /** The machine's name inside the simulator. */
  simId: string;
  resolved: Resolved;
  bot: Bot;
}

/** Something worth a line in a report or a caption under the replay. */
export interface Beat {
  t: number;
  text: string;
  kind: "start" | "blow" | "hazard" | "out" | "end";
}

interface Tally {
  trapped: Record<string, number>;
  blows: number;
  biggest: { amount: number; weapon: HitWeapon; t: number; victim: string } | null;
  out: { how: "pit" | "wrecked"; by: string | null; t: number } | null;
  firstBlood: boolean;
}

const WEAPON_WORD: Record<HitWeapon, string> = {
  saw: "saw", hammer: "hammer", crush: "jaws", flip: "flipper", landing: "throw", wall: "shove into the wall", saws: "kill saws",
  spinner: "bar", torch: "flame", ram: "ram plate", vent: "flame vents", shock: "shock plate",
};
const TRAP_WORD: Record<string, string> = { vent: "the flame vents", pad: "the launch pad", shock: "a shock plate" };
const secs = (t: number) => `${Math.max(1, Math.round(t))} seconds`;
const pc = (x: number) => `${Math.round(x * 100)} per cent`;
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

function unique(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return k === 1 ? n : `${n}#${k}`;
  });
}

export class Bout {
  readonly seed: number;
  readonly seats: Seat[];
  readonly world: World;
  readonly driver: SeatDriver;
  readonly beats: Beat[] = [];
  private tally = new Map<string, Tally>();
  private bySim = new Map<string, Seat>();
  private cached: FightResult | null = null;

  /** `asWritten` is for a drawing only (see resolve): a machine shown as its sheet stands, legal or not. */
  constructor(fighters: Fighter[], seed: number, asWritten = false) {
    if (!fighters.length) throw new Error("a fight needs at least one machine");
    if (fighters.length > 4) throw new Error("a fight takes at most four machines");
    const list = fighters.slice();
    this.seed = seed;
    // The simulator's stagger and RNG want a non-negative integer.
    const s = (Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0;
    const ids = unique(list.map((f) => String(f.id)));
    const names = unique(list.map((f) => String(f.name || f.id)));
    const resolved = list.map((f) => resolve(f, asWritten));
    const defs = resolved.map((r, i) => defFromBuild({ ...r.build, id: `slot-${i}`, name: `m${i}` }));
    this.world = new World(defs, s);
    const policies = new Map<string, Policy>();
    resolved.forEach((r, i) => policies.set(`m${i}`, r.brain === "net" ? netPolicy(r.handicap, mix32(s, i + 1)) : baselinePolicy));
    // Nudges on, as the browser arena, the house server and the ladder's measurements run.
    this.driver = new SeatDriver(this.world, (bot) => policies.get(bot.id)!, { nudges: true });
    resolved.forEach((r, i) => {
      if (r.brain === "net" && r.handicap?.cadence !== undefined && trainedNet()) this.driver.cad.set(`m${i}`, r.handicap.cadence);
    });
    // Driver.start's stagger of first decisions, kept as it is.
    this.world.bots.forEach((b, i) => this.driver.timers.set(b.id, (((s * 7 + i * 13) % 10) / 10) * this.driver.cadenceOf(b)));
    this.seats = list.map((f, i) => ({ index: i, fighter: f, id: ids[i]!, name: names[i]!, simId: `m${i}`, resolved: resolved[i]!, bot: this.world.bots[i]! }));
    for (const seat of this.seats) {
      this.bySim.set(seat.simId, seat);
      this.tally.set(seat.simId, { trapped: {}, blows: 0, biggest: null, out: null, firstBlood: false });
    }
  }

  get over(): boolean {
    return this.driver.over;
  }
  /** Seconds since the bell. */
  get time(): number {
    return this.world.fightTime;
  }
  seatOf(simId: string | null | undefined): Seat | undefined {
    return simId ? this.bySim.get(simId) : undefined;
  }

  /** One tick of the simulator. Returns what happened in it (bots named by their simulator ids). */
  step(): SimEvent[] {
    if (this.over) return [];
    const events = this.driver.step();
    for (const e of events) this.note(e);
    return events;
  }

  /**
   * After the result: one more tick of the floor's physics, for show (machines roll to a stop, a pitted machine
   * finishes falling). The result is fixed before the first of these and nothing here can change it.
   */
  coast() {
    if (!this.over) return;
    this.result();
    this.world.step(1 / 60);
    this.world.drainEvents();
  }

  runToEnd(): FightResult {
    while (!this.over) this.step();
    return this.result();
  }

  private note(e: SimEvent) {
    const t = this.world.fightTime;
    const name = (id: string | null | undefined) => this.bySim.get(id ?? "")?.name ?? "";
    switch (e.type) {
      case "match_start":
        this.beats.push({ t: 0, kind: "start", text: "The bell." });
        break;
      case "hit": {
        const a = this.tally.get(e.attacker);
        if (!a || e.attacker === e.victim) break;
        a.blows++;
        if (!a.biggest || e.amount > a.biggest.amount) a.biggest = { amount: e.amount, weapon: e.weapon, t, victim: e.victim };
        if (e.amount >= 4 && ![...this.tally.values()].some((x) => x.firstBlood)) {
          a.firstBlood = true;
          this.beats.push({ t, kind: "blow", text: `${name(e.attacker)} lands the first blow on ${name(e.victim)}.` });
        } else if (e.amount >= 22 || e.crit) {
          if (e.amount >= 12) this.beats.push({ t, kind: "blow", text: `${name(e.attacker)} hurts ${name(e.victim)} with the ${WEAPON_WORD[e.weapon]}${e.crit ? ", a critical" : ""}.` });
        }
        break;
      }
      case "grab":
        this.beats.push({ t, kind: "blow", text: `${name(e.bot)} has ${name(e.victim)} in the jaws.` });
        break;
      case "flip":
        if (e.victim) this.beats.push({ t, kind: "blow", text: `${name(e.bot)} throws ${name(e.victim)}.` });
        break;
      case "trapped": {
        const v = this.tally.get(e.bot);
        if (v) v.trapped[e.trap] = (v.trapped[e.trap] ?? 0) + 1;
        this.beats.push({ t, kind: "hazard", text: `${name(e.bot)} is caught by ${TRAP_WORD[e.trap]}.` });
        break;
      }
      case "pit_open":
        this.beats.push({ t, kind: "hazard", text: "The pit is open." });
        break;
      case "pitted": {
        const v = this.tally.get(e.bot);
        if (v) v.out = { how: "pit", by: e.by, t };
        this.beats.push({ t, kind: "out", text: e.by && name(e.by) ? `${name(e.by)} puts ${name(e.bot)} in the pit.` : `${name(e.bot)} goes into the pit.` });
        break;
      }
      case "destroyed": {
        const v = this.tally.get(e.bot);
        if (v) v.out = { how: "wrecked", by: e.by, t };
        this.beats.push({ t, kind: "out", text: e.by && name(e.by) ? `${name(e.by)} wrecks ${name(e.bot)}.` : `${name(e.bot)} is wrecked.` });
        break;
      }
      case "match_end":
        this.beats.push({ t, kind: "end", text: e.reason === "judges" ? "Time. It goes to the judges." : e.reason === "draw" ? "No machine left standing." : `${name(e.winner)} is the last machine standing.` });
        break;
      default:
        break;
    }
  }

  /** The result. Only meaningful once the fight is over. */
  result(): FightResult {
    if (this.cached) return this.cached;
    const w = this.world;
    const res = w.result;
    const t = w.fightTime;
    const condition: Record<string, number> = {};
    const damage: Record<string, number> = {};
    for (const s of this.seats) {
      condition[s.id] = Math.round(s.bot.hpFrac * 1000) / 1000;
      damage[s.id] = Math.round(s.bot.stats.damageDealt);
    }
    const winSeat = res?.winner ? this.bySim.get(res.winner) ?? null : null;
    const outs = this.seats.filter((s) => this.tally.get(s.simId)!.out).sort((a, b) => this.tally.get(a.simId)!.out!.t - this.tally.get(b.simId)!.out!.t);
    const lastOut = outs[outs.length - 1];
    let reason: FightResult["reason"];
    if (!res || res.reason === "draw" || !winSeat) reason = "draw";
    else if (res.reason === "judges") reason = "judges";
    else reason = lastOut && this.tally.get(lastOut.simId)!.out!.how === "pit" ? "pit" : "knockout";

    const summary: string[] = [];
    const W = winSeat?.name ?? "";
    const others = this.seats.filter((s) => s !== winSeat);
    const outLine = (s: Seat): string => {
      const o = this.tally.get(s.simId)!.out!;
      const by = this.bySim.get(o.by ?? "");
      if (o.how === "pit") return by && by !== s ? `${by.name} put ${s.name} in the pit at ${secs(o.t)}.` : `${s.name} went into the pit unassisted at ${secs(o.t)}.`;
      return by && by !== s ? `${by.name} wrecked ${s.name} at ${secs(o.t)}.` : `${s.name} was wrecked by the arena at ${secs(o.t)}.`;
    };
    if (reason === "draw") {
      summary.push(outs.length ? `No decision: every machine was lost by ${secs(t)}.` : `No decision at ${secs(t)}.`);
      for (const s of outs.slice(-2)) summary.push(outLine(s));
    } else if (reason === "judges") {
      const rest = others.filter((s) => s.bot.alive).map((s) => `${s.name} ${pc(s.bot.hpFrac)}`);
      summary.push(`Time was called at ${secs(t)}. The judges gave it to ${W}, ${pc(winSeat!.bot.hpFrac)} condition against ${rest.join(", ") || "none"}.`);
      for (const s of outs.slice(-1)) summary.push(outLine(s));
    } else {
      for (const s of outs.slice(-2)) summary.push(outLine(s));
      const by = this.bySim.get(this.tally.get(lastOut!.simId)!.out!.by ?? "");
      if (by !== winSeat || this.seats.length > 2) summary.push(`${W} was the last machine standing.`);
    }
    if (winSeat) {
      const dealt = this.seats.map((s) => `${s.name} ${damage[s.id]}`).join(", ");
      summary.push(reason === "judges" ? `Damage dealt: ${dealt}.` : `${W} finished with ${pc(winSeat.bot.hpFrac)} of its condition. Damage dealt: ${dealt}.`);
    }
    // One more line on the thing most worth telling: a hazard that kept catching somebody, or the heaviest blow.
    let told = false;
    for (const s of this.seats) {
      const tr = this.tally.get(s.simId)!.trapped;
      const worst = Object.entries(tr).sort((a, b) => b[1] - a[1])[0];
      if (worst && worst[1] >= 2 && !told) {
        summary.push(`${s.name} was caught by ${TRAP_WORD[worst[0]]} ${times(worst[1])}.`);
        told = true;
      }
    }
    if (!told) {
      let top: { seat: Seat; b: NonNullable<Tally["biggest"]> } | null = null;
      for (const s of this.seats) {
        const b = this.tally.get(s.simId)!.biggest;
        if (b && (!top || b.amount > top.b.amount)) top = { seat: s, b };
      }
      if (top && top.b.amount >= 8) summary.push(`Heaviest blow: ${top.seat.name} on ${this.bySim.get(top.b.victim)?.name ?? "the other"} with the ${WEAPON_WORD[top.b.weapon]} at ${secs(top.b.t)}, ${Math.round(top.b.amount)} points.`);
    }

    this.cached = { seed: this.seed, winner: winSeat?.id ?? null, reason, seconds: Math.round(t * 10) / 10, condition, damage, summary: summary.slice(0, 4) };
    return this.cached;
  }

  /** Seat number of the winner, or -1 for a draw. */
  winnerIndex(): number {
    const res = this.world.result;
    return res?.winner ? this.bySim.get(res.winner)?.index ?? -1 : -1;
  }
}

export function runFight(fighters: Fighter[], seed: number): FightResult {
  return new Bout(fighters, seed).runToEnd();
}

/* ------------------------------------------------------------------------------------------------ */
/* Win chance                                                                                        */
/* ------------------------------------------------------------------------------------------------ */

const chanceCache = new Map<string, number>();
/** Seeds for win-chance fights live in their own block, away from anything a place is likely to pass. */
export const CHANCE_SEED0 = 7_310_000;
let baked: Record<string, number> | null = null;
let bakedN = 0;

/** A table of chances worked out ahead of time (see odds.ts), for fights of at most `n` each. */
export function useBakedChances(table: Record<string, number>, n: number) {
  baked = table;
  bakedN = n;
}
export function chanceKey(a: Fighter, b: Fighter): string {
  return `${resolve(a).key}>${resolve(b).key}`;
}

/**
 * Share of `n` fights that `a` wins against `b`, a draw counting half. Side-swapped pairs on consecutive seeds, as
 * the ladder was measured: the two start corners are not quite alike, and the seed's last digit staggers the first
 * decisions.
 */
export function playChance(a: Fighter, b: Fighter, n: number): number {
  let score = 0;
  for (let i = 0; i < n; i++) {
    const seed = CHANCE_SEED0 + (i >> 1);
    const swap = i % 2 === 1;
    const bout = new Bout(swap ? [b, a] : [a, b], seed);
    bout.runToEnd();
    const w = bout.winnerIndex();
    score += w < 0 ? 0.5 : (w === 0) !== swap ? 1 : 0;
  }
  return score / n;
}

const clampN = (n: number) => Math.max(2, Math.min(200, Math.round(n)));

/** A chance already known for the pairing (the baked table or the cache), or undefined. Plays nothing. */
export function knownChance(a: Fighter, b: Fighter, n = 24): number | undefined {
  n = clampN(n);
  const pair = chanceKey(a, b);
  if (baked && n <= bakedN) {
    const hit = baked[pair];
    if (hit !== undefined) return hit;
    const back = baked[chanceKey(b, a)];
    if (back !== undefined) return 1 - back;
  }
  const hit = chanceCache.get(`${pair}#${n}`);
  if (hit !== undefined) return hit;
  // A larger sample already played for this pair is a better answer than a fresh smaller one.
  for (const m of [200, 100, 60, 50, 40, 24]) {
    if (m <= n) break;
    const big = chanceCache.get(`${pair}#${m}`);
    if (big !== undefined) return big;
  }
  return undefined;
}
/** Put a chance worked out elsewhere from winChance's own fights (the bench's series) into the cache. */
export function rememberChance(a: Fighter, b: Fighter, n: number, p: number) {
  if (knownChance(a, b, n) === undefined) remember(a, b, clampN(n), p);
}
function remember(a: Fighter, b: Fighter, n: number, p: number) {
  if (chanceCache.size > 4000) chanceCache.clear();
  chanceCache.set(`${chanceKey(a, b)}#${n}`, p);
  chanceCache.set(`${chanceKey(b, a)}#${n}`, 1 - p);
}

export function winChance(a: Fighter, b: Fighter, n = 24): number {
  n = clampN(n);
  const hit = knownChance(a, b, n);
  if (hit !== undefined) return hit;
  const p = playChance(a, b, n);
  remember(a, b, n, p);
  partial.delete(`${chanceKey(a, b)}#${n}`);
  return p;
}

/** Samples part played, by pairing: the same fights winChance would play, a few at a time. */
const partial = new Map<string, { i: number; score: number }>();
const nowMs = () => (typeof performance !== "undefined" ? performance.now() : 0);

/**
 * winChance a slice at a time, for a screen that must stay alive while it is worked out: plays trial fights for about
 * `budgetMs` (at least one) and returns the chance once all `n` are in, null until then. The answer is the one
 * winChance gives, and goes into the same cache. How the work is cut into slices never changes it.
 */
export function chanceSlice(a: Fighter, b: Fighter, n = 24, budgetMs = 10): number | null {
  n = clampN(n);
  const hit = knownChance(a, b, n);
  if (hit !== undefined) return hit;
  const key = `${chanceKey(a, b)}#${n}`;
  const job = partial.get(key) ?? { i: 0, score: 0 };
  const t0 = nowMs();
  do {
    const seed = CHANCE_SEED0 + (job.i >> 1);
    const swap = job.i % 2 === 1;
    const bout = new Bout(swap ? [b, a] : [a, b], seed);
    bout.runToEnd();
    const w = bout.winnerIndex();
    job.score += w < 0 ? 0.5 : (w === 0) !== swap ? 1 : 0;
    job.i++;
  } while (job.i < n && nowMs() - t0 < budgetMs);
  if (job.i < n) {
    if (partial.size > 200) partial.clear();
    partial.set(key, job);
    return null;
  }
  partial.delete(key);
  const p = job.score / n;
  remember(a, b, n, p);
  return p;
}
