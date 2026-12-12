/** The contract between the descent and a fight at a face. Re-exported by ./index.ts. No code here. */
import type { Fighter } from "../../../engine/api";
import type { YardNote } from "../../../engine/bench";

export interface FaceConfig {
  seed: number;
  title: string;
  player: Fighter;
  /** One or two Company units or inhabitants. */
  units: Fighter[];
  /**
   * Optional. A neighbour's machine on the person's side: at most one. It fights on its own rule card, goes for the unit
   * the person's lamp is on (else the nearest), and takes no calls. It stands after the units in the cast, so a face's
   * order codes and saved replays read the same with it or without.
   */
  mates?: Fighter[];
  /** Optional. Who keeps each machine in `mates`, by name, for the screen ("CRANK, kept by Ada Platt"). */
  mateKeepers?: string[];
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
  /** Optional. The level the face is on. Left out, it is read from `title` ("Level 5, ..."), else Level 1. */
  level?: number;
  /**
   * Optional. The resident's flags (`ctx.state.flags`), read here by key: "ticket.lampman.4b" (the lamp names the lamped
   * machine's target as well as its next move) and "order.foreman.deep.1" with "order.foreman.deep.1.below" (the
   * governor: at the head of a beat with the machine under that percent, a weld charge is spent before the order).
   */
  flags?: Record<string, unknown>;
  /** Optional. Force the floor type (the demo page). Left out, it is fixed by the level and the seed. */
  faceFloor?: "aisle" | "trap" | "switch" | "bench";
  /**
   * Optional. Called when the bell goes (the refuge is taken) and after every order, with the refuge and every order so
   * far in the save's code ("lamp:act", "q" for a withdrawal). The descent keeps them in the save, so that a face the
   * screen stops showing is settled from where the orders stopped (./settle.ts) and is never fought again from the bell.
   */
  onOrders?: (refuge: "A" | "B", orders: string[]) => void;
  /**
   * Optional. A face begun earlier on this page and left for another screen: the refuge and orders so far. The screen
   * gives them again (the fight replays exactly) and the operator carries on from there.
   */
  resume?: { refuge: "A" | "B"; orders: string[] };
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
  /** With a neighbour's machine on the floor: its share of condition left, 0..1, one for each in `mates`. */
  mateCondition?: number[];
  /** Won with the player's machine out: the name of the machine that finished the face. */
  finishedBy?: string;
  /** The yard's note on the player's machine: the beat it lost most condition in and the rule on its card it was obeying. */
  note?: YardNote;
}
