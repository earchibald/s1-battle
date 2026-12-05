/** The contract between the descent and a fight at a face. Re-exported by ./index.ts. No code here. */
import type { Fighter } from "../../../engine/api";

export interface FaceConfig {
  seed: number;
  title: string;
  player: Fighter;
  /** One or two Company units or inhabitants. */
  units: Fighter[];
  /** What the lamp shows: "stores" forecasts the lamped machine's coming beat if you say nothing; "deputy" adds the
   *  floor's timer on your own machine; "presentation" adds what one call of your choosing would do. */
  lamp: "stores" | "deputy" | "presentation";
  /** Tools left for the descent. The fight draws them down. */
  tools: { weld: number; fusee: number };
  /** Extra lamp reach or other bonuses, additive spots. Here: metres added to the fusee's 12 m reach. */
  lampBonus?: number;
  /** Named floor flavour: "aisle", "gallery", "apron", "stall". */
  floor?: string;
  /** True when the unit is a named stray, an official or a boss: withdrawing is allowed and is reported. */
  canWithdraw?: boolean;
  /** Optional. Park in this refuge and skip the choice before the bell: "A" south gallery, "B" north gallery. */
  refuge?: "A" | "B";
  /** Optional. Playback speed of a beat, 2 by default (five seconds shown in two and a half). */
  speed?: number;
  /** Optional. Why this face cannot be withdrawn from, said when the operator tries. Read only when `canWithdraw` is not set. */
  noWithdraw?: string;
  /**
   * Optional. A new operator's first face: the screen shows a three-sentence strip above the orders (the beat, the lamp,
   * the order to try this beat), and the fight is the one, of the seeds that follow `seed`, in which the first order is
   * plainly right (./lesson.ts). One unit only.
   */
  firstTime?: boolean;
}
export interface FaceOutcome {
  won: boolean;
  how: "knockout" | "pit" | "clock" | "lost" | "withdrew";
  beats: number;
  toolsLeft: { weld: number; fusee: number };
  /** Share of the player's machine's condition left, 0..1. */
  condition: number;
  /** Ids of units beaten on the floor (pay salvage) and ids dropped down a pit (pay nothing, turn up a level lower). */
  beaten: string[];
  pitted: string[];
}
