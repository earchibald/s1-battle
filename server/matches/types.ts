import type { BotBuild } from "../../shared/build";
import type { BotSense } from "../../shared/bots/common";
import type { BotKind, Maneuver } from "../../shared/types";
import type { Kill, PlaceRow } from "../../src/season/season";

/**
 * The shapes the match engine speaks, named as docs/api/openapi.yaml names them. Controller and net blocks
 * are held with every default filled in, so a match's configuration reads the same whether it was typed out
 * in full or left to the defaults, and a replay carries everything needed to run it again.
 */

export const TICK_RATE = 60;
/** Whole ticks that cover `ms` of simulated time, rounded up (the guard keeps 50 ms at 3 ticks, not 4). */
export const msToTicks = (ms: number): number => Math.max(0, Math.ceil((ms * TICK_RATE) / 1000 - 1e-9));

export type Brain = "rules" | "trained";
export type Level = "intent" | "direct" | "hybrid";
export type Claim = "owner" | "invite" | "open";

export interface Assists {
  autoFire: boolean;
  hazardAvoid: boolean;
}
/** What a driven seat needs to turn inputs into motor values. A replay seat inherits these from its source. */
export interface DriveConfig {
  level: Level;
  fallback: Brain;
  assists: Assists;
  holdTicks: number;
  takeoverMs: number;
  maxLeadTicks: number;
}
export interface BuiltinController {
  type: "builtin";
  brain: Brain;
  outputDelayMs: number;
}
export interface RemoteController extends DriveConfig {
  type: "remote";
  claim: Claim;
}
/** `matchId` and `seat` say where the inputs came from; the rest is the recorded seat's own configuration. */
export interface ReplayController extends DriveConfig {
  type: "replay";
  matchId: string;
  seat: number;
}
export interface IdleController {
  type: "idle";
}
export type Controller = BuiltinController | RemoteController | ReplayController | IdleController;

export interface NetConfig {
  uplinkMs: number;
  downlinkMs: number;
  jitterMs: number;
  lossPct: number;
  seed: number;
}
export interface ObservationConfig {
  rateHz: number;
  sense: boolean;
  events: boolean;
}

export interface ControlFrame {
  throttle?: number;
  steer?: number;
  trigger?: boolean;
  release?: boolean;
  seq?: number;
  basedOnTick?: number;
  forTick?: number;
}
export interface IntentInput {
  maneuver: Maneuver;
  target?: string | null;
  danger?: number;
  note?: string;
  seq?: number;
  basedOnTick?: number;
}
export interface SeatInput {
  control?: ControlFrame;
  intent?: IntentInput;
}
/** One input as the replay keeps it: the tick it took effect, and what it said. */
export interface LoggedInput {
  tick: number;
  seat: number;
  control?: ControlFrame;
  intent?: IntentInput;
}

/** One seat of a match as the engine needs it. `feed` is the recorded input log a replay seat plays back. */
export interface SeatSpec {
  build: BotBuild;
  controller: Controller;
  net: NetConfig | null;
  feed?: LoggedInput[];
}
export interface SessionConfig {
  seed: number;
  seats: SeatSpec[];
  /**
   * The match runs on the wall clock. Its `net` blocks are then delays in real milliseconds, which only the
   * clock can apply: the session takes inputs as they are delivered and shows every seat the present.
   */
  wallClock?: boolean;
}

/** How simulated time relates to wall-clock time, as a match echoes it. */
export interface ClockConfig {
  mode: "lockstep" | "realtime";
  speed?: number;
  stepTicks?: number;
  stepTimeoutMs?: number;
}

/** Why an input cannot be taken, in the seat socket's vocabulary (`rejected.code`) and as a sentence. */
export interface Problem {
  code: "wrong_level" | "not_installed" | "not_available" | "unknown_target" | "out_of_range" | "wrong_tick" | "not_fighting";
  message: string;
}

export interface Accepted {
  tick: number;
  effectiveTick: number;
  late: boolean;
}

export interface Controls {
  throttle: number;
  steer: number;
  trigger: boolean;
  release: boolean;
}
export type DriverName = "controller" | "hold" | "fallback";
export interface SeatStatus {
  seat: number;
  lastSeq: number | null;
  appliedTick: number | null;
  driver: DriverName;
  controls: Controls;
  intent: IntentInput | null;
  nextDecisionTick: number | null;
}
export interface BotState {
  id: string;
  seat: number;
  kind: BotKind;
  x: number;
  y: number;
  heading: number;
  vx: number;
  vy: number;
  z: number;
  airborne: boolean;
  hp: number;
  hpFrac: number;
  alive: boolean;
  eliminated: "destroyed" | "pitted" | null;
  stun: number;
  burn: number;
  heldBy: string | null;
  holding: string | null;
  weapon: { ready: boolean; charge: number; cooldown?: number; phase?: string; firing?: boolean };
}
export interface ArenaState {
  pit: "closed" | "warning" | "open";
  saws: "down" | "rising" | "up";
  vents: ("idle" | "warning" | "erupting")[];
  pad: "idle" | "charging";
  shock: ("idle" | "charging" | "live")[];
}
export interface WorldState {
  tick: number;
  /** The simulation's phase; the HTTP layer says `lobby` or `aborted` instead when the match is. */
  phase: "lobby" | "countdown" | "fighting" | "ended" | "aborted";
  fightTime: number;
  timeLeft: number;
  bots: BotState[];
  arena: ArenaState;
  you?: SeatStatus;
}
export interface Sense extends BotSense {
  tick: number;
  seat: number;
  reason: "cadence" | "urgent" | "requested";
  deadlineTick: number | null;
  available: Maneuver[];
}
export interface TickedEvent {
  tick: number;
  type: string;
  [field: string]: unknown;
}
export interface MatchResult {
  winner: string | null;
  reason: "last_standing" | "judges" | "draw";
  duration: number;
  rows: PlaceRow[];
  kills: Kill[];
  resultHash: string;
}
export interface Distribution {
  n: number;
  mean: number;
  p50: number;
  p95: number;
  max: number;
}
export interface SeatTiming {
  seat: number;
  net?: NetConfig;
  inputs: number;
  late: number;
  dropped: number;
  rejected: number;
  holdTicks: number;
  /** Not in the spec: ticks a direct seat sat in neutral, after its hold ran out and before the fallback took over. */
  lapsedTicks: number;
  fallbackTicks: number;
  rttMs: Distribution;
  stalenessTicks: Distribution;
  inputDelayTicks: Distribution;
}
export interface Replay {
  matchId: string;
  engineVersion: string;
  rulesVersion: string;
  seed: number;
  seats: { seat: number; build: BotBuild; controller: Controller; net?: NetConfig }[];
  inputs: LoggedInput[];
  ticks: number;
  resultHash: string;
}

/** A refusal with the status and code the API answers with. The engine throws these; the router sends them. */
export class MatchError extends Error {
  /** For a refused input: the reason as a seat socket names it. */
  rejected?: Problem["code"];
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}
export function bad(message: string, rejected?: Problem["code"]): MatchError {
  const e = new MatchError(400, "bad_request", message);
  e.rejected = rejected;
  return e;
}
