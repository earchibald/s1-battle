import { readFileSync } from "node:fs";
import { styleOf } from "../../shared/build";
import type { Intent } from "../../shared/types";
import { TrainedNet, type ModelFile } from "../../src/brain/trained/net";
import { decideTrained } from "../../src/brain/trained/policy";
import type { Bot } from "../../src/sim/bot";
import { baselinePolicy } from "../../src/sim/driver";
import type { Rng } from "../../src/sim/math";
import type { World } from "../../src/sim/world";
import { MatchError, type Brain } from "./types";

/**
 * The built-in brains a seat can run on: the build's rule tree, or the trained network with the build's style
 * sliders. Jev is not offered here; it answers over the network, so a match with it cannot replay from a seed.
 */

const MODEL = new URL("../../public/models/trained-brain.json", import.meta.url);
let net: TrainedNet | null | undefined;

/** The trained network, read from public/models on first use (the same file the browser fetches). */
export function trainedNet(): TrainedNet {
  if (net === undefined) {
    try {
      net = new TrainedNet(JSON.parse(readFileSync(MODEL, "utf8")) as ModelFile);
    } catch {
      net = null;
    }
  }
  if (!net) throw new MatchError(503, "unavailable", "the trained brain's model file is not installed on this server; use brain: rules");
  return net;
}

/**
 * The seed of a trained seat's sampling stream. One stream per seat, so a seat's draws do not depend on how
 * often its neighbours decide, and the engine can copy the stream into a fork. A plain Driver reproduces a
 * trained seat with `trainedPolicy(net, { seed: brainSeed(matchSeed, seat) })`.
 */
export function brainSeed(matchSeed: number, seat: number): number {
  return (matchSeed * 31 + seat * 7919 + 7) >>> 0;
}

/** One decision by a built-in brain. `rng` is the seat's sampling stream (trained only). */
export function think(brain: Brain, bot: Bot, world: World, rng: Rng | null): Intent {
  if (brain === "rules") return baselinePolicy(bot, world);
  return decideTrained(trainedNet(), bot, world, styleOf(bot.def.build), rng).intent;
}
