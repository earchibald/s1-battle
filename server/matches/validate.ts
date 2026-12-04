import { TECHNIQUE_BY_M } from "../../shared/build";
import { BOT_KINDS, type BotKind, type Maneuver } from "../../shared/types";
import {
  bad,
  type Assists,
  type Brain,
  type BuiltinController,
  type Claim,
  type ClockConfig,
  type ControlFrame,
  type IdleController,
  type IntentInput,
  type Level,
  type NetConfig,
  type ObservationConfig,
  type RemoteController,
  type SeatInput,
} from "./types";

/**
 * Request bodies, read strictly. Every refusal is a MatchError with a sentence that names the field; an
 * unknown field is refused too, so a misspelt `holdTick` does not silently become the default.
 */

type Obj = Record<string, unknown>;

function obj(x: unknown, what: string, keys: string[]): Obj {
  if (x === null || typeof x !== "object" || Array.isArray(x)) throw bad(`${what} must be an object`);
  for (const k of Object.keys(x)) if (!keys.includes(k)) throw bad(`${what} has no field "${k.slice(0, 32)}"; it takes ${keys.join(", ")}`);
  return x as Obj;
}
function num(x: unknown, what: string, lo: number, hi: number, dflt?: number): number {
  if (x === undefined && dflt !== undefined) return dflt;
  if (typeof x !== "number" || !Number.isFinite(x) || x < lo || x > hi) throw bad(`${what} must be a number from ${lo} to ${hi}`);
  return x;
}
function int(x: unknown, what: string, lo: number, hi: number, dflt?: number): number {
  if (x === undefined && dflt !== undefined) return dflt;
  if (typeof x !== "number" || !Number.isInteger(x) || x < lo || x > hi) throw bad(`${what} must be a whole number from ${lo} to ${hi}`);
  return x;
}
function bool(x: unknown, what: string, dflt?: boolean): boolean {
  if (x === undefined && dflt !== undefined) return dflt;
  if (typeof x !== "boolean") throw bad(`${what} must be true or false`);
  return x;
}
function pick<T extends string>(x: unknown, what: string, options: readonly T[], dflt?: T): T {
  if (x === undefined && dflt !== undefined) return dflt;
  if (typeof x !== "string" || !(options as readonly string[]).includes(x)) throw bad(`${what} must be one of ${options.join(", ")}`);
  return x as T;
}

const MAX_TICK = 1_000_000;
const MAX_SEED = 0xffffffff;

function brain(x: unknown, what: string): Brain {
  if (x === "jev") throw bad(`${what}: the jev brain is retired from the API; use rules or trained`);
  return pick(x, what, ["rules", "trained"] as const, "rules");
}

export type BotSource = { stock: BotKind } | { entry: "mine" } | { season: string; bot: string } | { build: unknown };
/** A replay seat as asked for; the store fills in the recorded seat's configuration and inputs. */
export interface ReplayRequest {
  type: "replay";
  matchId: string;
  seat: number;
}
export interface SeatRequest {
  bot: BotSource;
  controller: BuiltinController | RemoteController | ReplayRequest | IdleController;
  net: NetConfig | null;
  observation: ObservationConfig;
}
export interface MatchRequest {
  kind: "sandbox" | "exhibition";
  seed: number | null;
  clock: ClockConfig;
  seats: SeatRequest[];
  public: boolean;
}

function botSource(x: unknown, what: string): BotSource {
  const o = obj(x, what, ["stock", "entry", "season", "bot", "build"]);
  const shape = 'is one of { stock }, { entry: "mine" }, { season, bot } or { build }';
  if (o.stock !== undefined) {
    if (Object.keys(o).length !== 1) throw bad(`${what} ${shape}`);
    return { stock: pick(o.stock, `${what}.stock`, BOT_KINDS) };
  }
  if (o.entry !== undefined) {
    if (Object.keys(o).length !== 1 || o.entry !== "mine") throw bad(`${what}.entry must be "mine"`);
    return { entry: "mine" };
  }
  if (o.build !== undefined) {
    if (Object.keys(o).length !== 1) throw bad(`${what} ${shape}`);
    return { build: o.build };
  }
  if (typeof o.season === "string" && typeof o.bot === "string") return { season: o.season, bot: o.bot };
  throw bad(`${what} ${shape}`);
}

function controller(x: unknown, what: string): SeatRequest["controller"] {
  if (x === null || typeof x !== "object" || Array.isArray(x)) throw bad(`${what} must be an object`);
  const type = pick((x as Obj).type, `${what}.type`, ["builtin", "remote", "replay", "idle"] as const);
  if (type === "idle") {
    obj(x, what, ["type"]);
    return { type };
  }
  if (type === "builtin") {
    const o = obj(x, what, ["type", "brain", "outputDelayMs"]);
    return { type, brain: brain(o.brain, `${what}.brain`), outputDelayMs: num(o.outputDelayMs, `${what}.outputDelayMs`, 0, 1000, 0) };
  }
  if (type === "replay") {
    const o = obj(x, what, ["type", "matchId", "seat"]);
    if (typeof o.matchId !== "string" || !o.matchId) throw bad(`${what}.matchId must be the id of a finished match`);
    return { type, matchId: o.matchId, seat: int(o.seat, `${what}.seat`, 0, 3) };
  }
  const o = obj(x, what, ["type", "level", "claim", "fallback", "assists", "holdTicks", "takeoverMs", "maxLeadTicks"]);
  const level: Level = pick(o.level, `${what}.level`, ["intent", "direct", "hybrid"] as const);
  const a = o.assists === undefined ? {} : obj(o.assists, `${what}.assists`, ["autoFire", "hazardAvoid"]);
  const assists: Assists = { autoFire: bool(a.autoFire, `${what}.assists.autoFire`, false), hazardAvoid: bool(a.hazardAvoid, `${what}.assists.hazardAvoid`, false) };
  if (assists.hazardAvoid && level === "direct") throw bad(`${what}.assists.hazardAvoid is not implemented for direct seats; leave it out, or use a hybrid seat, which always avoids live hazards`);
  const claim: Claim = pick(o.claim, `${what}.claim`, ["owner", "invite", "open"] as const, "owner");
  return {
    type,
    level,
    claim,
    fallback: brain(o.fallback, `${what}.fallback`),
    assists,
    holdTicks: int(o.holdTicks, `${what}.holdTicks`, 1, 120, 15),
    takeoverMs: int(o.takeoverMs, `${what}.takeoverMs`, 0, 600_000, 2000),
    maxLeadTicks: int(o.maxLeadTicks, `${what}.maxLeadTicks`, 0, 30, 6),
  };
}

function net(x: unknown, what: string): NetConfig {
  const o = obj(x, what, ["uplinkMs", "downlinkMs", "jitterMs", "lossPct", "seed"]);
  return {
    uplinkMs: num(o.uplinkMs, `${what}.uplinkMs`, 0, 2000, 0),
    downlinkMs: num(o.downlinkMs, `${what}.downlinkMs`, 0, 2000, 0),
    jitterMs: num(o.jitterMs, `${what}.jitterMs`, 0, 500, 0),
    lossPct: num(o.lossPct, `${what}.lossPct`, 0, 50, 0),
    seed: int(o.seed, `${what}.seed`, 0, MAX_SEED, 1),
  };
}

function observation(x: unknown, what: string): ObservationConfig {
  const o = x === undefined ? {} : obj(x, what, ["rateHz", "sense", "events"]);
  const rateHz = o.rateHz === undefined ? 30 : int(o.rateHz, `${what}.rateHz`, 10, 60);
  if (![10, 20, 30, 60].includes(rateHz)) throw bad(`${what}.rateHz must be 10, 20, 30 or 60`);
  return { rateHz, sense: bool(o.sense, `${what}.sense`, false), events: bool(o.events, `${what}.events`, true) };
}

export function matchRequest(body: unknown): MatchRequest {
  const o = obj(body, "the body", ["kind", "seed", "clock", "seats", "public"]);
  const kind = pick(o.kind, "kind", ["sandbox", "exhibition"] as const, "sandbox");
  // With no clock given, a sandbox steps on request and an exhibition runs on the wall clock, as the guide describes them.
  const c: Obj = o.clock === undefined ? { mode: kind === "sandbox" ? "lockstep" : "realtime" } : obj(o.clock, "clock", ["mode", "speed", "stepTicks", "stepTimeoutMs"]);
  const mode = pick(c.mode, "clock.mode", ["realtime", "lockstep"] as const);
  let clock: ClockConfig;
  if (mode === "realtime") {
    if (c.stepTicks !== undefined || c.stepTimeoutMs !== undefined) throw bad("clock.stepTicks and clock.stepTimeoutMs apply to lockstep matches only");
    const speed = num(c.speed, "clock.speed", 0.1, 8, 1);
    if (kind === "exhibition" && speed !== 1) throw bad("clock.speed: an exhibition always runs at speed 1; a sandbox match may run slow or fast");
    clock = { mode, speed };
  } else {
    if (c.speed !== undefined) throw bad("clock.speed applies to realtime matches only");
    clock = { mode, stepTicks: int(c.stepTicks, "clock.stepTicks", 1, 60, 1), stepTimeoutMs: int(c.stepTimeoutMs, "clock.stepTimeoutMs", 0, 600_000, 0) };
  }
  const pub = bool(o.public, "public", false);
  if (pub && kind !== "exhibition") throw bad("public applies to exhibitions only; a sandbox match is private to its creator");
  if (o.seed !== undefined && kind !== "sandbox") throw bad("seed may be chosen in sandbox matches only");
  if (!Array.isArray(o.seats) || o.seats.length < 2 || o.seats.length > 4) throw bad("seats must be a list of two to four seats");
  const seats = o.seats.map((x, i): SeatRequest => {
    const what = `seats[${i}]`;
    const s = obj(x, what, ["bot", "controller", "net", "observation"]);
    if (s.bot === undefined || s.controller === undefined) throw bad(`${what} needs a bot and a controller`);
    const ctl = controller(s.controller, `${what}.controller`);
    if (s.net !== undefined && ctl.type !== "remote" && ctl.type !== "replay") throw bad(`${what}.net applies to remote and replay seats only`);
    if (ctl.type === "remote" && ctl.claim !== "owner" && kind === "sandbox") throw bad(`${what}.controller.claim: a sandbox match is private to its creator; make it an exhibition to let others take seats`);
    return { bot: botSource(s.bot, `${what}.bot`), controller: ctl, net: s.net === undefined ? null : net(s.net, `${what}.net`), observation: observation(s.observation, `${what}.observation`) };
  });
  return {
    kind,
    seed: o.seed === undefined ? null : int(o.seed, "seed", 0, MAX_SEED),
    clock,
    seats,
    public: pub,
  };
}

/** `seq`, `basedOnTick`: optional whole numbers, copied only when present. */
function stamps(o: Obj, what: string): { seq?: number; basedOnTick?: number } {
  const out: { seq?: number; basedOnTick?: number } = {};
  if (o.seq !== undefined) out.seq = int(o.seq, `${what}.seq`, 0, Number.MAX_SAFE_INTEGER);
  if (o.basedOnTick !== undefined) out.basedOnTick = int(o.basedOnTick, `${what}.basedOnTick`, 0, MAX_TICK);
  return out;
}

export function controlFrame(x: unknown, what = "the control frame"): ControlFrame {
  const o = obj(x, what, ["throttle", "steer", "trigger", "release", "seq", "basedOnTick", "forTick"]);
  const f: ControlFrame = stamps(o, what);
  if (o.throttle !== undefined) f.throttle = num(o.throttle, `${what}.throttle`, -1, 1);
  if (o.steer !== undefined) f.steer = num(o.steer, `${what}.steer`, -1, 1);
  if (o.trigger !== undefined) f.trigger = bool(o.trigger, `${what}.trigger`);
  if (o.release !== undefined) f.release = bool(o.release, `${what}.release`);
  if (o.forTick !== undefined) f.forTick = int(o.forTick, `${what}.forTick`, 0, MAX_TICK);
  return f;
}

export function intentInput(x: unknown, what = "the intent"): IntentInput {
  const o = obj(x, what, ["maneuver", "target", "danger", "note", "seq", "basedOnTick"]);
  if (typeof o.maneuver !== "string" || !(o.maneuver in TECHNIQUE_BY_M)) throw bad(`${what}.maneuver must be one of ${Object.keys(TECHNIQUE_BY_M).join(", ")}`);
  const i: IntentInput = { maneuver: o.maneuver as Maneuver, ...stamps(o, what) };
  if (o.target !== undefined && o.target !== null) {
    if (typeof o.target !== "string") throw bad(`${what}.target must be a bot's callsign, or null`);
    i.target = o.target;
  }
  if (o.danger !== undefined) i.danger = num(o.danger, `${what}.danger`, 0, 1);
  if (o.note !== undefined) {
    if (typeof o.note !== "string" || o.note.length > 120) throw bad(`${what}.note must be text of at most 120 characters`);
    i.note = o.note.replace(/[\u0000-\u001f\u007f]/g, " ");
  }
  return i;
}

export type Observe = "state" | "events" | "sense";
export interface StepRequest {
  inputs: { seat: number; input: SeatInput }[];
  ticks: number | null;
  observe: Observe[];
}
export function stepRequest(body: unknown): StepRequest {
  const o = obj(body ?? {}, "the body", ["inputs", "ticks", "observe"]);
  const inputs: StepRequest["inputs"] = [];
  if (o.inputs !== undefined) {
    if (o.inputs === null || typeof o.inputs !== "object" || Array.isArray(o.inputs)) throw bad("inputs must be an object keyed by seat index");
    for (const [key, value] of Object.entries(o.inputs)) {
      if (!/^[0-3]$/.test(key)) throw bad(`inputs is keyed by seat index, 0 to 3; "${key.slice(0, 16)}" is not one`);
      const what = `inputs.${key}`;
      const v = obj(value, what, ["control", "intent"]);
      const input: SeatInput = {};
      if (v.control !== undefined) input.control = controlFrame(v.control, `${what}.control`);
      if (v.intent !== undefined) input.intent = intentInput(v.intent, `${what}.intent`);
      inputs.push({ seat: Number(key), input });
    }
    inputs.sort((a, b) => a.seat - b.seat);
  }
  let observe: Observe[] = ["state", "events"];
  if (o.observe !== undefined) {
    if (!Array.isArray(o.observe)) throw bad("observe must be a list of state, events and sense");
    observe = o.observe.map((x) => pick(x, "observe", ["state", "events", "sense"] as const));
  }
  return { inputs, ticks: o.ticks === undefined ? null : int(o.ticks, "ticks", 1, 600), observe };
}
