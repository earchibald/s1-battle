import { cloneBuild, type BotBuild } from "../../shared/build";
import { ENGINE_VERSION } from "../ports";
import { MatchSession } from "./engine";
import { MatchError, type MatchResult, type Replay, type SeatSpec } from "./types";

/**
 * A finished match as a file anyone can run again: the seed, each seat's build and controller, and every
 * input that reached the simulation with the tick it took effect. `resimulate` is the other half, and the
 * check that a result is honest: it must arrive at the same `resultHash`.
 */

export function replayOf(matchId: string, s: MatchSession, rulesVersion: string): Replay {
  if (!s.result) throw new MatchError(409, "wrong_phase", "the replay is available once the match has ended");
  return {
    matchId,
    engineVersion: ENGINE_VERSION,
    rulesVersion,
    seed: s.config.seed,
    seats: s.config.seats.map((x, seat) => ({ seat, build: x.build, controller: x.controller, ...(x.net ? { net: x.net } : {}) })),
    inputs: s.inputs,
    ticks: s.tick,
    resultHash: s.result.resultHash,
  };
}

/**
 * Run a replay from its seed. Driven seats are fed their recorded inputs on the recorded ticks; the network
 * conditioning they were played under is not applied again, because those ticks already include it. Returns
 * the result, or null if the match did not end within the replay's tick count (which a true replay always does).
 */
export function resimulate(replay: Replay): MatchResult | null {
  if (replay.engineVersion !== ENGINE_VERSION) throw new MatchError(409, "wrong_engine", `this replay was recorded on engine ${replay.engineVersion}; this server runs ${ENGINE_VERSION}`);
  const seats: SeatSpec[] = replay.seats.map((x) => {
    const c = x.controller;
    const build = cloneBuild(x.build);
    if (c.type !== "remote" && c.type !== "replay") return { build, controller: c, net: null };
    const { level, fallback, assists, holdTicks, takeoverMs, maxLeadTicks } = c;
    return { build, controller: { type: "replay", matchId: replay.matchId, seat: x.seat, level, fallback, assists, holdTicks, takeoverMs, maxLeadTicks }, net: null, feed: replay.inputs.filter((i) => i.seat === x.seat) };
  });
  const s = new MatchSession({ seed: replay.seed, seats });
  while (!s.done && s.tick < replay.ticks) s.advance();
  return s.result;
}

/**
 * A match of rule-tree brains from a seed and a line-up, as a replay with its result: what a season fixture
 * is (src/season/runner.ts plays it with the same Driver, seed and brains), so the house can answer
 * GET /matches/{seasonId}.{fixtureId}/replay from the seed it revealed and the entrants' builds.
 */
export function builtinReplay(matchId: string, seed: number, builds: BotBuild[], rulesVersion: string): { replay: Replay; result: MatchResult } {
  const s = new MatchSession({ seed, seats: builds.map((b) => ({ build: cloneBuild(b), controller: { type: "builtin", brain: "rules", outputDelayMs: 0 }, net: null })) });
  while (!s.done) s.advance();
  return { replay: replayOf(matchId, s, rulesVersion), result: s.result! };
}
