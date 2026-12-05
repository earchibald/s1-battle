/**
 * STUB for a fight at a face in the Deep. The face agent replaces the body; the signature is the contract.
 * The player's machine fights on its own; the operator gives one order each five-second beat.
 */
import type { Engine, Fighter } from "../../../engine/api";
import { button, h, para } from "../../../ui/kit";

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
  /** Extra lamp reach or other bonuses, additive spots. */
  lampBonus?: number;
  /** Named floor flavour: "aisle", "gallery", "apron", "stall". */
  floor?: string;
  /** True when the unit is a named stray, an official or a boss: withdrawing is allowed and is reported. */
  canWithdraw?: boolean;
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
/** Draw the fight into `el` and resolve when it is over. */
export function mountFace(el: HTMLElement, cfg: FaceConfig, engine: Engine): Promise<FaceOutcome> {
  return new Promise((resolve) => {
    const res = engine.runFight([cfg.player, ...cfg.units], cfg.seed);
    const won = res.winner === cfg.player.id;
    el.append(h("h3", cfg.title), para(`(face stub) ${res.summary.join(" ")}`),
      button("Continue", () => resolve({ won, how: won ? "knockout" : "lost", beats: 6, toolsLeft: cfg.tools, condition: res.condition[cfg.player.id] ?? 0, beaten: won ? cfg.units.map((u) => u.id) : [], pitted: [] }), { tone: "go" }));
  });
}
