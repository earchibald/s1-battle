/**
 * A fight at a face in the Deep. The player's machine fights on its own; the operator, in a refuge at the edge of the
 * floor, gives one order each five-second beat. The signature below is the contract with the descent.
 *
 *   types.ts      FaceConfig, FaceOutcome
 *   machines.ts   a Fighter to the machine the simulator runs (the engine's builds and class ladder)   no DOM
 *   rules.ts      the fight in beats: calls, weld gun, fusee, plant, the lamp's aim, the outcome       no DOM
 *   words.ts      the beat report and the lamp's forecast, in words                                     no DOM
 *   operators.ts  scripted operators, for scripts/works-face-check.ts and the demo                      no DOM
 *   floor.ts      the floor drawn from above on a canvas
 *   view.ts       the screen
 *   demo.html     a sample fight: /works/places/deep/face/demo.html?auto=3
 */
import type { Engine } from "../../../engine/api";
import type { FaceConfig, FaceOutcome } from "./types";
import { mountFaceView } from "./view";

export type { FaceConfig, FaceOutcome } from "./types";

/** Draw the fight into `el` and resolve when it is over (after the player presses Continue). */
export function mountFace(el: HTMLElement, cfg: FaceConfig, engine: Engine): Promise<FaceOutcome> {
  return mountFaceView(el, cfg, engine);
}
