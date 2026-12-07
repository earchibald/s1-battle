/**
 * A `Fighter` turned into what the arena simulator runs: a build, its BotDef and a brain. DOM-free.
 *
 * The build and the class handicap come from the engine's own `resolve` (works/engine/builds.ts), so a Fighter is the
 * same machine at a face as in a hearing: points are read against the stock build, and a Company class (A..I) is the
 * measured ladder of scripts/difficulty-ladder.ts (the trained net with a softmax temperature, a one-second cadence
 * and build points shed).
 *
 * One thing differs from the engine's fights. The lamp needs copies of the fight that replay exactly, so a net brain
 * here draws its dice from a hash of the fight's seed, the machine and the tick, not from a stream held in a closure.
 */
import type { BotDef } from "../../../../shared/bots/common";
import { styleOf, type BotBuild } from "../../../../shared/build";
import { defFromBuild } from "../../../../shared/logic";
import type { Intent, Maneuver } from "../../../../shared/types";
import type { TrainedNet } from "../../../../src/brain/trained/net";
import { decideTrained } from "../../../../src/brain/trained/policy";
import type { Bot } from "../../../../src/sim/bot";
import { baselinePolicy, type Policy } from "../../../../src/sim/driver";
import { makeRng } from "../../../../src/sim/math";
import { sense } from "../../../../src/sim/perception";
import type { World } from "../../../../src/sim/world";
import type { Fighter } from "../../../engine/api";
import { resolve } from "../../../engine/builds";
import { trainedNet } from "../../../engine/model";

export interface Machine {
  fighter: Fighter;
  /** Its name inside the simulator: m0, m1, m2, as the engine names them (the controller reads the length). */
  id: string;
  build: BotBuild;
  def: BotDef;
  /** Seconds between decisions when the class sets one. */
  cadence?: number;
  /** Softmax temperature a class puts on the net. */
  temp: number;
  brain: "tree" | "net";
}

/** The shipped network, or null when it will not load (net brains then run their rule trees). */
export function theNet(): TrainedNet | null {
  return trainedNet();
}

export function machineFor(f: Fighter, seat: number, net: TrainedNet | null): Machine {
  const r = resolve(f);
  const id = `m${seat}`;
  const build: BotBuild = { ...r.build, id: `slot-${seat}`, name: id };
  const brain = r.brain === "net" && net ? "net" : "tree";
  return { fighter: f, id, build, def: defFromBuild(build), cadence: brain === "net" ? r.handicap?.cadence : undefined, temp: r.handicap?.temp ?? 0, brain };
}

const HOLDING: Maneuver[] = ["crush", "drag_to_pit", "drag_to_saws", "release"];

function mix(a: number, b: number, c: number): number {
  let h = (a ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = (h + Math.imul(b + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f) >>> 0;
  h = (h + Math.imul(c + 1, 0x165667b1)) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

/**
 * The machines a brain is shown besides itself: one by its simulator id, or a list worked out each time it decides.
 * The engine has no sides, so a face makes them here: two units are both told to go for the player's machine, and with
 * a neighbour's machine on the floor each side is shown only the other.
 */
export type Sees = string | ((b: Bot, w: World) => string[]);

/** The brain for one machine. `only`, when given, is what it is shown besides itself (see `Sees`). */
export function policyOf(m: Machine, role: number, seed: number, net: TrainedNet | null, only?: Sees): Policy {
  const view = (b: Bot, w: World): { bots: Bot[]; fightTime: number; timeLeft: number } => {
    if (!only) return w;
    if (typeof only === "string") {
      const pl = w.bot(only);
      return pl && pl.alive ? { bots: [b, pl], fightTime: w.fightTime, timeLeft: w.timeLeft } : w;
    }
    const others = only(b, w).map((id) => w.bot(id)).filter((x): x is Bot => !!x && x.alive && x !== b);
    return others.length ? { bots: [b, ...others], fightTime: w.fightTime, timeLeft: w.timeLeft } : w;
  };
  if (m.brain !== "net" || !net) {
    if (!only) return baselinePolicy;
    return (b, w) => {
      const v = view(b, w);
      return b.def.baseline(sense(b, v.bots, v.fightTime, v.timeLeft));
    };
  }
  return (bot, world) => {
    const v = view(bot, world);
    const rng = makeRng(mix(seed, role, Math.round(world.fightTime * 60)));
    const d = decideTrained(net, bot, v as World, styleOf(bot.def.build), rng);
    let intent: Intent = d.intent;
    if (m.temp > 0 && d.scored.length > 1) {
      // Softmax over the style-weighted values, best first: the "choice" knob of the ladder.
      const best = d.scored[0]!.value;
      const p = d.scored.map((c) => Math.exp((c.value - best) / m.temp));
      let r = rng.next() * p.reduce((a, b) => a + b, 0);
      let pick = 0;
      while (pick < p.length - 1 && r > p[pick]!) r -= p[pick++]!;
      const c = d.scored[pick]!;
      const target = bot.holding && HOLDING.includes(c.maneuver) ? bot.holding.id : c.target;
      intent = { ...intent, maneuver: c.maneuver, target, probabilities: { [c.maneuver]: 1 }, note: `T=${m.temp}: ${c.maneuver}` };
    }
    return intent;
  };
}
