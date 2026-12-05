import { createHash } from "node:crypto";
import { ARENA, padPhase, pitPhase, sawPhase, shockPhase, ventPhase } from "../../src/sim/arena";
import type { Bot } from "../../src/sim/bot";
import type { World } from "../../src/sim/world";
import type { ArenaState, BotState, Distribution, WorldState } from "./types";

/** What the engine shows of a world: the `state` snapshot, and the hash a result is compared by. */

/** Snapshots carry four decimals: a tenth of a millimetre, and about a third less JSON than full doubles. */
const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;

function botState(b: Bot, seat: number): BotState {
  const w = b.weapon;
  const weapon: BotState["weapon"] = { ready: b.weaponReady, charge: r4(b.weaponCharge) };
  if (b.kind === "hammer" || b.kind === "grabber" || b.kind === "flipper") weapon.cooldown = r4(Math.max(0, w.cooldown));
  if (b.kind === "hammer") weapon.phase = w.hammerPhase;
  if (b.kind === "torch") weapon.firing = w.firing;
  if (b.kind === "ram") weapon.firing = w.boosting;
  return {
    id: b.id,
    seat,
    kind: b.kind,
    x: r4(b.p.x),
    y: r4(b.p.y),
    heading: r4(b.heading),
    vx: r4(b.vel.x + b.knock.x),
    vy: r4(b.vel.y + b.knock.y),
    z: r4(b.z),
    airborne: b.airborne,
    hp: r4(Math.max(0, b.hp)),
    hpFrac: r4(Math.min(1, b.hpFrac)),
    alive: b.alive,
    eliminated: b.eliminated,
    stun: r4(b.stun),
    burn: r4(Math.max(0, b.burn)),
    heldBy: b.heldBy?.id ?? null,
    holding: b.holding?.id ?? null,
    weapon,
  };
}

/** Hazard phases at fight time `t`. All of them are pure functions of it (src/sim/arena.ts). */
export function arenaState(t: number): ArenaState {
  return {
    pit: pitPhase(t),
    saws: sawPhase(t),
    vents: ARENA.vents.slots.map((_, i) => ventPhase(i, t)),
    pad: padPhase(t),
    shock: ARENA.shock.plates.map((_, i) => shockPhase(i, t)),
  };
}

export function snapshot(w: World, tick: number): WorldState {
  return {
    tick,
    phase: w.phase,
    fightTime: r4(w.fightTime),
    timeLeft: r4(w.timeLeft),
    bots: w.bots.map(botState),
    arena: arenaState(w.fightTime),
  };
}

const f64 = new DataView(new ArrayBuffer(8));
/** A double as its sixteen hex digits, so the hash sees every bit (and tells 0 from -0). */
function bits(x: number): string {
  f64.setFloat64(0, x);
  return f64.getUint32(0).toString(16).padStart(8, "0") + f64.getUint32(4).toString(16).padStart(8, "0");
}

/**
 * The hash of a finished world: the tick it ended on, the verdict, and every bot's pose, velocity, health,
 * fate and stats sheet, bit for bit. Two runs agree on it only if they agree on all of that.
 */
export function resultHash(w: World, tick: number): string {
  const lines = [`s1-result|1|${tick}|${w.result?.winner ?? ""}|${w.result?.reason ?? ""}`];
  for (const b of w.bots) {
    const s = b.stats;
    lines.push(
      [
        b.id,
        bits(b.p.x),
        bits(b.p.y),
        bits(b.heading),
        bits(b.vel.x),
        bits(b.vel.y),
        bits(b.knock.x),
        bits(b.knock.y),
        bits(b.z),
        bits(b.vz),
        bits(b.hp),
        b.alive ? 1 : 0,
        b.eliminated ?? "-",
        bits(s.damageDealt),
        bits(s.damageTaken),
        s.hits,
        s.decisions,
        s.jevDecisions,
        s.trainedDecisions,
      ].join(","),
    );
  }
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

/** A tally of small whole numbers (ticks), kept as counts per value so a long match costs nothing to record. */
export type Tally = Map<number, number>;
export function bump(t: Tally, v: number) {
  t.set(v, (t.get(v) ?? 0) + 1);
}
export function distribution(t: Tally | null): Distribution {
  if (!t || t.size === 0) return { n: 0, mean: 0, p50: 0, p95: 0, max: 0 };
  const values = [...t.keys()].sort((a, b) => a - b);
  let n = 0;
  let sum = 0;
  for (const v of values) {
    n += t.get(v)!;
    sum += v * t.get(v)!;
  }
  // Nearest-rank percentiles: the smallest value with at least that share of the samples at or below it.
  const rank = (p: number) => {
    let seen = 0;
    for (const v of values) {
      seen += t.get(v)!;
      if (seen >= Math.ceil(p * n)) return v;
    }
    return values[values.length - 1];
  };
  return { n, mean: Math.round((sum / n) * 1000) / 1000, p50: rank(0.5), p95: rank(0.95), max: values[values.length - 1] };
}
