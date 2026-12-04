import { defFromBuild } from "../../shared/bots/index";
import { availableManeuvers, pickPolicyTarget } from "../../shared/logic";
import type { BotSense } from "../../shared/bots/common";
import type { Intent } from "../../shared/types";
import { KillLog, outcomeFromWorld } from "../../src/season/runner";
import { scoreOutcome } from "../../src/season/season";
import type { Bot } from "../../src/sim/bot";
import { DT, Driver, isUrgent, type Policy } from "../../src/sim/driver";
import { angleOf, dist, makeRng, sub, wrap, type Rng } from "../../src/sim/math";
import { inReachOf, sense } from "../../src/sim/perception";
import type { World } from "../../src/sim/world";
import { brainSeed, think } from "./brains";
import {
  MatchError,
  bad,
  msToTicks,
  type Accepted,
  type Brain,
  type ControlFrame,
  type Controls,
  type DriveConfig,
  type DriverName,
  type IntentInput,
  type LoggedInput,
  type MatchResult,
  type NetConfig,
  type Problem,
  type SeatInput,
  type SeatSpec,
  type SeatStatus,
  type SeatTiming,
  type Sense,
  type SessionConfig,
  type TickedEvent,
  type WorldState,
} from "./types";
import { bump, distribution, resultHash, snapshot, type Tally } from "./view";

/**
 * One match, driven from outside: a Driver, and for every seat the machinery between a controller and the
 * simulation. No HTTP, no sockets and no wall clock; a clock (lockstep today, realtime next) calls
 *
 *   submitControl / submitIntent   an input has arrived, now
 *   advance                        simulate one tick
 *   stateFor / senseFor / events   what a seat, or anyone, can see
 *
 * and everything else follows from the order of those calls. The same calls in the same order give the same
 * match, bit for bit: nothing here reads a clock or an unseeded random number.
 *
 * TICKS      `tick` counts simulated ticks since creation. The tick being simulated is `tick + 1`; an input
 *            that arrives now takes effect in it, and events and states are stamped with it. The bell falls
 *            on tick 181, not 180: the simulation counts three seconds down in steps of 1/60, and after 180
 *            of them the floating-point remainder is still a hair above zero.
 * SEATS      A built-in seat is a brain behind the Driver's decision timer. A driven seat (remote, or a
 *            replay of one) also has an uplink queue, four control channels with the tick each was last set,
 *            and the last intent it was sent. Its fallback brain decides whenever the seat itself has not:
 *            at every decision point of a direct seat (so the intent is warm the moment it takes over), and
 *            for an intent or hybrid seat whenever the standing intent is missing, illegal or silenced.
 * THE SEAM   World.step calls `afterControl` for each bot once control() has written its motor values. That
 *            is where held channels replace them, where an idle seat is zeroed and where a built-in seat's
 *            output delay lives. A bot that cannot drive (stunned, airborne, held, dead) is left alone, as
 *            it is for a built-in brain.
 * SILENCE    Per tick, per driven seat: a channel set at tick E is applied on ticks E to E+holdTicks-1, then
 *            lapses (neutral on a direct seat, back to the server's controller on a hybrid one). When the
 *            newest input is takeoverTicks old the fallback takes the seat until another arrives. The
 *            countdown does not count as silence. `seat_hold` marks the lapse, `seat_fallback` the
 *            takeover and `seat_resumed` the first input after either.
 * NET        Uplink conditioning is drawn when an input is submitted, from a stream seeded by the seat's
 *            `net.seed`. Downlink conditioning is a pure function of (seed, seat, tick): the server is
 *            taken to send a state every tick, each delayed and lost on its own draw, and a seat sees the
 *            newest one that has reached it. So reading a state never changes anything.
 * WALL CLOCK A realtime match (`wallClock`) is the same session stepped by a timer. Its delays are real
 *            milliseconds, so the clock applies them: it asks `uplink` or `downlink` for a message's fate,
 *            waits, and then calls `deliver` or sends. Wall time decides only when ticks run and when inputs
 *            arrive; the log still records the tick each input took effect, so the replay is exact.
 */

/** control() slows a grabber that is dragging a victim; a hand on the throttle gets the same handicap. */
const DRAG_FACTOR = 0.62;
/** How much further back than the configured delay to keep states when observations can be lost. */
const LOSS_SLACK = 60;
const NEUTRAL: Controls = { throttle: 0, steer: 0, trigger: false, release: false };
/** The four control channels, in the order `Drive.val` and `Drive.at` hold them. */
const CHANNELS = ["throttle", "steer", "trigger", "release"] as const;
const driven = (s: SeatSpec) => s.controller.type === "remote" || s.controller.type === "replay";

type Link = "live" | "lapsed" | "fallback";
type DecisionSource = "baseline" | "trained" | "remote" | "fallback";

interface Pending {
  due: number;
  /** The tick the input was submitted in, for the delay figures. */
  sent: number;
  late: boolean;
  control?: ControlFrame;
  intent?: IntentInput;
}

/** Everything between a driven seat's controller and its bot. */
interface Drive {
  cfg: DriveConfig;
  takeoverTicks: number;
  net: NetConfig | null;
  netRng: Rng | null;
  /** The latest arrival tick handed out, so conditioning never reorders messages. */
  lastArrive: number;
  queue: Pending[];
  feed: LoggedInput[] | null;
  feedAt: number;
  /** throttle, steer, trigger, release: the last value sent and the tick it took effect (-1: never). */
  val: number[];
  at: number[];
  lastSeq: number | null;
  appliedTick: number | null;
  lastInputTick: number | null;
  /** The last intent sent, whether or not it is in force. `fresh` until a decision point has weighed it. */
  intent: IntentInput | null;
  fresh: boolean;
  /** Who chose the intent the bot is acting on (intent and hybrid seats). */
  intentBy: "controller" | "fallback";
  link: Link;
  hadActive: boolean;
  /** A control channel, fresh or held, is being applied this tick. */
  channelled: boolean;
  driver: DriverName;
  controls: Controls;
  inputs: number;
  late: number;
  dropped: number;
  rejected: number;
  holdTicks: number;
  lapsedTicks: number;
  fallbackTicks: number;
  staleness: Tally;
  delay: Tally;
  /** Round trips measured by ping on the seat's socket, in milliseconds. */
  rtt: Tally;
  /** Observations sent to the seat on the wall clock so far: the index of its next downlink draw. */
  obs: number;
}

interface SeatRuntime {
  seat: number;
  id: string;
  /** The brain that decides for a built-in seat, or covers for a driven one. Null: an idle seat. */
  brain: Brain | null;
  brainRng: Rng | null;
  /** Built-in output delay: the last `delayTicks` motor frames, four numbers each, oldest at `ringAt`. */
  delayTicks: number;
  ring: number[];
  ringAt: number;
  drive: Drive | null;
  lastDecision: string;
  /** An urgent event has pulled this bot's next decision forward. */
  urgent: boolean;
}

/** A past moment, kept so a seat with a slow downlink can be shown it later. Never stepped. */
interface Frame {
  tick: number;
  world: World;
  status: (SeatStatus | null)[];
  deadline: (number | null)[];
}

const IDLE: Intent = { target: null, maneuver: "hold", danger: 0, source: "baseline", confidence: 1, probabilities: { hold: 1 }, targetProbabilities: {}, latencyMs: 0, note: "idle" };

function driveOf(spec: SeatSpec, seat: number): Drive | null {
  const c = spec.controller;
  if (c.type !== "remote" && c.type !== "replay") return null;
  const net = spec.net;
  return {
    cfg: { level: c.level, fallback: c.fallback, assists: { ...c.assists }, holdTicks: c.holdTicks, takeoverMs: c.takeoverMs, maxLeadTicks: c.maxLeadTicks },
    takeoverTicks: msToTicks(c.takeoverMs),
    net,
    netRng: net ? makeRng((net.seed ^ Math.imul(seat + 1, 0x9e3779b1)) >>> 0) : null,
    lastArrive: 0,
    queue: [],
    feed: c.type === "replay" ? (spec.feed ?? []) : null,
    feedAt: 0,
    val: [0, 0, 0, 0],
    at: [-1, -1, -1, -1],
    lastSeq: null,
    appliedTick: null,
    lastInputTick: null,
    intent: null,
    fresh: false,
    intentBy: "fallback",
    link: "live",
    hadActive: false,
    channelled: false,
    driver: c.level === "direct" ? "hold" : "fallback",
    controls: { ...NEUTRAL },
    inputs: 0,
    late: 0,
    dropped: 0,
    rejected: 0,
    holdTicks: 0,
    lapsedTicks: 0,
    fallbackTicks: 0,
    staleness: new Map(),
    delay: new Map(),
    rtt: new Map(),
    obs: 0,
  };
}

function runtimeOf(spec: SeatSpec, seat: number, seed: number): SeatRuntime {
  const c = spec.controller;
  const brain = c.type === "builtin" ? c.brain : c.type === "idle" ? null : c.fallback;
  const delayTicks = c.type === "builtin" ? msToTicks(c.outputDelayMs) : 0;
  return {
    seat,
    id: spec.build.name,
    brain,
    brainRng: brain === "trained" ? makeRng(brainSeed(seed, seat)) : null,
    delayTicks,
    ring: new Array<number>(delayTicks * 4).fill(0),
    ringAt: 0,
    drive: driveOf(spec, seat),
    lastDecision: "",
    urgent: false,
  };
}

/** A copy that shares nothing mutable with the original and continues both random streams where they stand. */
function copyRuntime(r: SeatRuntime): SeatRuntime {
  const d = r.drive;
  return {
    ...r,
    brainRng: r.brainRng ? makeRng(r.brainRng.state()) : null,
    ring: r.ring.slice(),
    drive: d && {
      ...d,
      netRng: d.netRng ? makeRng(d.netRng.state()) : null,
      queue: d.queue.slice(),
      val: d.val.slice(),
      at: d.at.slice(),
      controls: { ...d.controls },
      staleness: new Map(d.staleness),
      delay: new Map(d.delay),
      rtt: new Map(d.rtt),
    },
  };
}

/** The server's weapon reflex for a hand-driven bot: fire when something has slid into reach. */
function reflexFire(me: Bot, bots: Bot[]): boolean {
  if (me.kind === "saw" || me.kind === "spinner" || !me.weaponReady) return false;
  for (const o of bots) {
    if (o === me || !o.alive || o.heldBy) continue;
    // The ram boosts at a target lined up a few metres ahead; everything else waits for its hitbox.
    if (me.kind === "ram" ? Math.abs(wrap(angleOf(sub(o.p, me.p)) - me.heading)) < 0.45 && dist(me.p, o.p) < 5.5 : inReachOf(me, o)) return true;
  }
  return false;
}

/** A remote intent as the controller wants it. A missing or dead target falls to the build's targeting policy. */
function toIntent(inp: IntentInput, bot: Bot, s: BotSense): Intent {
  const ops = s.facts.opponents;
  const target = (inp.target != null && ops.some((o) => o.name === inp.target) ? inp.target : null) ?? pickPolicyTarget(bot.def.build.logic.targeting, ops)?.name ?? null;
  // `source` has no value for a remote controller; nothing in the simulation reads it.
  return { target, maneuver: inp.maneuver, danger: inp.danger ?? 0, source: "baseline", confidence: 1, probabilities: { [inp.maneuver]: 1 }, targetProbabilities: target ? { [target]: 1 } : {}, latencyMs: 0, note: inp.note ?? "" };
}

/** The two draws behind the state sent to `seat` at tick `k`: lost if the first is under the loss share; the second is the jitter. */
function downlinkDraws(net: NetConfig, seat: number, k: number): [number, number] {
  const r = makeRng((Math.imul(net.seed ^ 0x85ebca6b, 0xc2b2ae35) ^ Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(seat + 1, 0x27d4eb2f)) >>> 0);
  return [r.next(), r.next()];
}
const conditionsDownlink = (n: NetConfig | null): n is NetConfig => !!n && (n.downlinkMs > 0 || n.jitterMs > 0 || n.lossPct > 0);

export class MatchSession {
  readonly config: SessionConfig;
  readonly driver: Driver;
  /** Ticks simulated so far. */
  tick = 0;
  /** The tick the fight started on; null during the countdown. */
  bellTick: number | null = null;
  readonly events: TickedEvent[];
  /** Every input that reached the simulation, with the tick it took effect: the replay's input log. */
  readonly inputs: LoggedInput[];
  result: MatchResult | null = null;
  /** Called for every decision of every seat, with the brain or controller that made it. Not copied to forks. */
  onDecision: ((seat: number, tick: number, intent: Intent, source: DecisionSource) => void) | null = null;

  private readonly rt: SeatRuntime[];
  private readonly seatOf = new Map<string, number>();
  private readonly policies: Policy[];
  private readonly kills: KillLog;
  /** How many past ticks to keep for delayed observations; 0 when no seat has a conditioned downlink. */
  private readonly span: number;
  private frames: Frame[] | null;
  /** The tick being simulated, for the seam and the decision hook. */
  private now = 0;
  /** Events raised while deciding; they follow the tick's simulation events in the log. */
  private late: TickedEvent[] = [];

  constructor(config: SessionConfig, from?: MatchSession) {
    this.config = config;
    config.seats.forEach((s, i) => this.seatOf.set(s.build.name, i));
    this.policies = config.seats.map((_, i) => (bot: Bot, world: World) => this.decide(this.rt[i], bot, world));
    const policyFor = (b: Bot) => this.policies[this.seatOf.get(b.id)!];
    this.span = config.wallClock ? 0 : Math.max(0, ...config.seats.map((s) => (driven(s) && conditionsDownlink(s.net) ? msToTicks(s.net.downlinkMs + s.net.jitterMs) + (s.net.lossPct > 0 ? LOSS_SLACK : 0) : 0)));
    this.kills = new KillLog();
    if (from) {
      this.driver = from.driver.fork(policyFor);
      this.tick = from.tick;
      this.bellTick = from.bellTick;
      this.events = from.events.slice();
      this.inputs = from.inputs.slice();
      this.rt = from.rt.map(copyRuntime);
      this.kills.kills = from.kills.kills.slice();
      // Frames are never changed once taken, so a fork may share them.
      this.frames = from.frames ? from.frames.slice() : null;
    } else {
      this.driver = Driver.start(
        config.seats.map((s) => defFromBuild(s.build)),
        config.seed,
        policyFor,
        { nudges: true },
      );
      this.events = [];
      this.inputs = [];
      this.rt = config.seats.map((s, i) => runtimeOf(s, i, config.seed));
      this.frames = this.span > 0 ? [this.frame()] : null;
    }
    // A match of plain built-in brains needs no seam and runs exactly as a bare Driver does.
    if (this.rt.some((r) => r.drive || r.delayTicks > 0 || !r.brain)) this.driver.world.seam = (b, w) => this.afterControl(b, w);
  }

  get world(): World {
    return this.driver.world;
  }
  get done(): boolean {
    return this.result !== null;
  }
  get phase(): World["phase"] {
    return this.driver.world.phase;
  }
  seatCount(): number {
    return this.rt.length;
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Inputs                                                                                           */
  /* ---------------------------------------------------------------------------------------------- */

  /** What is wrong with sending `input` to `seat` right now, or null. Changes nothing. */
  vet(seat: number, input: SeatInput): Problem | null {
    const spec = this.config.seats[seat];
    if (!spec) return { code: "wrong_level", message: `there is no seat ${seat}` };
    const c = spec.controller;
    if (c.type !== "remote") return { code: "wrong_level", message: `seat ${seat} is not a remote seat` };
    if (input.control && c.level === "intent") return { code: "wrong_level", message: `seat ${seat} is an intent seat: it takes intents, not control frames` };
    if (input.intent && c.level === "direct") return { code: "wrong_level", message: `seat ${seat} is a direct seat: it takes control frames, not intents` };
    for (const m of [input.control, input.intent]) {
      if (m?.basedOnTick !== undefined && m.basedOnTick > this.tick) return { code: "out_of_range", message: `basedOnTick ${m.basedOnTick} is ahead of the match, which is at tick ${this.tick}` };
    }
    const target = input.intent?.target;
    if (target != null && (target === spec.build.name || !this.seatOf.has(target))) return { code: "unknown_target", message: target === spec.build.name ? "a bot cannot target itself" : `no bot called ${target.slice(0, 24)} in this match` };
    return null;
  }

  /** A control frame has arrived for a direct or hybrid seat. */
  submitControl(seat: number, frame: ControlFrame): Accepted {
    return this.submit(seat, { control: frame }, frame.forTick);
  }
  /** An intent has arrived for an intent or hybrid seat. */
  submitIntent(seat: number, intent: IntentInput): Accepted {
    return this.submit(seat, { intent }, undefined);
  }
  private submit(seat: number, input: SeatInput, forTick: number | undefined): Accepted {
    if (this.result) throw new MatchError(409, "wrong_phase", "the match has ended");
    const problem = this.vet(seat, input);
    if (problem) throw bad(problem.message, problem.code);
    return this.enqueue(this.rt[seat].drive!, input, forTick);
  }

  /**
   * Wall clock: the fate of the next message up a seat's link. A lost one is counted here and goes no
   * further; any other is to be handed to `deliver` once `delayMs` of real time has passed.
   */
  uplink(seat: number): { lost: boolean; delayMs: number } {
    const d = this.rt[seat].drive!;
    if (!d.net || !d.netRng) return { lost: false, delayMs: 0 };
    const u = d.netRng.next();
    const j = d.netRng.next();
    const lost = u * 100 < d.net.lossPct;
    if (lost) d.dropped++;
    return { lost, delayMs: Math.max(0, d.net.uplinkMs + (j * 2 - 1) * d.net.jitterMs) };
  }
  /** Wall clock: the fate of the next observation down a seat's link. */
  downlink(seat: number): { lost: boolean; delayMs: number } {
    const d = this.rt[seat].drive;
    const net = d?.net;
    if (!d || !conditionsDownlink(net ?? null) || !net) return { lost: false, delayMs: 0 };
    const [u, j] = downlinkDraws(net, seat, d.obs++);
    return { lost: u * 100 < net.lossPct, delayMs: Math.max(0, net.downlinkMs + (j * 2 - 1) * net.jitterMs) };
  }
  /** Wall clock: an input that was sent when the match stood at `sentTick` reaches the simulation now. */
  deliver(seat: number, input: SeatInput, sentTick: number): Accepted | null {
    if (this.result) return null;
    return this.enqueue(this.rt[seat].drive!, input, input.control?.forTick, sentTick, false);
  }
  /** An input the clock threw away before it got here (over the seat's rate limit). */
  noteDropped(seat: number): void {
    const d = this.rt[seat].drive;
    if (d) d.dropped++;
  }
  /** A round trip measured on the seat's socket. */
  recordRtt(seat: number, ms: number): void {
    const d = this.rt[seat].drive;
    if (d) bump(d.rtt, Math.round(ms * 10) / 10);
  }
  /** The `seq` of the newest input to have reached the simulation on a seat, or null. */
  lastSeq(seat: number): number | null {
    return this.rt[seat].drive?.lastSeq ?? null;
  }

  /**
   * Put a message on a seat's uplink. Without conditioning it reaches the simulation at once and takes effect
   * in the next tick simulated. `forTick` moves that to a later tick, at most maxLeadTicks ahead of the tick
   * the message arrives in (a longer lead is shortened to that); a `forTick` already past is late and takes
   * effect at once.
   */
  private enqueue(d: Drive, input: SeatInput, forTick: number | undefined, sent = this.tick, conditioned = !this.config.wallClock): Accepted {
    let arrive = this.tick;
    let lost = false;
    if (conditioned && d.net && d.netRng) {
      // Two draws per message whatever becomes of it, so one message's fate never shifts the next one's.
      const u = d.netRng.next();
      const j = d.netRng.next();
      lost = u * 100 < d.net.lossPct;
      arrive = Math.max(arrive + msToTicks(Math.max(0, d.net.uplinkMs + (j * 2 - 1) * d.net.jitterMs)), d.lastArrive);
    }
    let due = arrive + 1;
    let late = false;
    if (forTick !== undefined) {
      if (forTick <= arrive) late = true;
      else due = Math.min(forTick, arrive + Math.max(1, d.cfg.maxLeadTicks));
    }
    const accepted = { tick: this.tick, effectiveTick: due, late };
    if (lost) {
      d.dropped++;
      return accepted;
    }
    d.lastArrive = arrive;
    // Kept in order of effect; inputs due on the same tick stay in the order they were sent.
    let i = d.queue.length;
    while (i > 0 && d.queue[i - 1].due > due) i--;
    d.queue.splice(i, 0, { due, sent, late, ...input });
    return accepted;
  }

  /** Before tick `t` is simulated: take in what is due on this seat, then settle who drives it this tick. */
  private arrive(rt: SeatRuntime, d: Drive, t: number, fighting: boolean) {
    // A replay seat's recorded inputs go up the link one tick before the tick they took effect on, as they
    // did when they were played. With no conditioning on this seat they take effect on exactly that tick.
    if (d.feed) {
      while (d.feedAt < d.feed.length && d.feed[d.feedAt].tick <= t) {
        const f = d.feed[d.feedAt++];
        this.enqueue(d, f.control ? { control: f.control } : { intent: f.intent }, undefined);
      }
    }
    let applied = false;
    while (d.queue.length && d.queue[0].due <= t) {
      const m = d.queue.shift()!;
      const msg = (m.control ?? m.intent)!;
      if (msg.seq !== undefined && d.lastSeq !== null && msg.seq <= d.lastSeq) {
        d.dropped++;
        continue;
      }
      if (msg.seq !== undefined) d.lastSeq = msg.seq;
      const seq = msg.seq === undefined ? {} : { seq: msg.seq };
      if (m.control) {
        const logged: Record<string, number | boolean> = {};
        for (let i = 0; i < 4; i++) {
          const v = m.control[CHANNELS[i]];
          if (v === undefined) continue;
          d.val[i] = Number(v);
          d.at[i] = t;
          logged[CHANNELS[i]] = v;
        }
        this.inputs.push({ tick: t, seat: rt.seat, control: { ...logged, ...seq } });
      } else {
        const i = m.intent!;
        d.intent = { maneuver: i.maneuver, ...(i.target != null ? { target: i.target } : {}), ...(i.danger !== undefined ? { danger: i.danger } : {}), ...(i.note !== undefined ? { note: i.note } : {}) };
        d.fresh = true;
        this.inputs.push({ tick: t, seat: rt.seat, intent: { ...d.intent, ...seq } });
      }
      applied = true;
      d.appliedTick = d.lastInputTick = t;
      d.inputs++;
      if (m.late) d.late++;
      bump(d.delay, t - m.sent);
      if (msg.basedOnTick !== undefined) bump(d.staleness, t - msg.basedOnTick);
    }

    // Who drives is a question only while the fight is on and the bot is still in it.
    const bot = this.driver.world.bots[rt.seat];
    if (!fighting || !bot.alive) return;
    const level = d.cfg.level;
    const bell = this.bellTick!;
    const taken = d.takeoverTicks > 0 && t - Math.max(d.lastInputTick ?? bell, bell) >= d.takeoverTicks;
    let fresh = false;
    let held = false;
    if (level !== "intent") {
      for (let i = 0; i < 4; i++) {
        if (d.at[i] === t) fresh = true;
        else if (d.at[i] >= 0 && t - d.at[i] < d.cfg.holdTicks) held = true;
      }
    }
    const active = fresh || held;
    let link: Link;
    if (taken) link = "fallback";
    else if (level === "intent" || active) link = "live";
    else if (level === "direct") link = "lapsed";
    // A hybrid seat lapses when its overrides run out and is live again on its next input of either kind.
    else link = applied || d.link === "fallback" ? "live" : d.link === "live" && d.hadActive ? "lapsed" : d.link;
    if (link !== d.link) {
      d.link = link;
      this.events.push({ tick: t, type: link === "live" ? "seat_resumed" : link === "lapsed" ? "seat_hold" : "seat_fallback", seat: rt.seat, bot: rt.id });
      // The fallback takes an intent or hybrid seat by deciding now, not at the bot's next decision point.
      // (A direct seat's fallback has been deciding all along.)
      if (link === "fallback" && level !== "direct" && d.intentBy === "controller") this.driver.decide(bot);
    }
    d.hadActive = active;
    d.channelled = active && !taken;
    if (level === "direct") d.driver = taken ? "fallback" : fresh ? "controller" : "hold";
    else d.driver = !d.channelled ? d.intentBy : fresh ? "controller" : "hold";
    if (d.driver === "fallback") d.fallbackTicks++;
    else if (d.driver === "hold" && held) d.holdTicks++;
    else if (d.driver === "hold") d.lapsedTicks++;
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* The tick                                                                                         */
  /* ---------------------------------------------------------------------------------------------- */

  /** Simulate one tick. Does nothing once the match has ended. */
  advance(): void {
    if (this.result) return;
    const w = this.driver.world;
    const t = (this.now = this.tick + 1);
    // The step about to run calls control() and the seam only if the fight is already on.
    const fighting = w.phase === "fighting";
    for (const rt of this.rt) if (rt.drive) this.arrive(rt, rt.drive, t, fighting);
    const sim = this.driver.step();
    this.tick = t;
    for (const e of sim) {
      this.events.push({ tick: t, ...e });
      if (e.type === "match_start") this.bellTick = t;
      this.kills.onEvent(e, w);
      for (const b of w.bots) if (b.alive && isUrgent(e, b)) this.rt[this.seatOf.get(b.id)!].urgent = true;
    }
    if (this.late.length) {
      for (const e of this.late) this.events.push(e);
      this.late = [];
    }
    if (this.frames) {
      this.frames.push(this.frame());
      if (this.frames.length > this.span + 1) this.frames.shift();
    }
    if (w.phase === "ended") this.finish();
  }

  /** The seam: runs for each bot after control() on every fighting tick (see the header). */
  private afterControl(b: Bot, w: World) {
    const rt = this.rt[this.seatOf.get(b.id)!];
    const d = rt.drive;
    if (d) {
      const level = d.cfg.level;
      if (level !== "intent" && d.link !== "fallback" && b.controllable) {
        const direct = level === "direct";
        const t = this.now;
        const hold = d.cfg.holdTicks;
        const at = d.at;
        if (at[0] >= 0 && t - at[0] < hold) b.throttle = d.val[0] * (b.holding ? DRAG_FACTOR : 1);
        else if (direct) b.throttle = 0;
        if (at[1] >= 0 && t - at[1] < hold) b.steer = d.val[1];
        else if (direct) b.steer = 0;
        if (at[2] >= 0 && t - at[2] < hold) b.trigger = d.val[2] === 1;
        else if (direct) b.trigger = false;
        if (at[3] >= 0 && t - at[3] < hold) b.wantRelease = d.val[3] === 1;
        else if (direct) b.wantRelease = false;
        if (direct && d.cfg.assists.autoFire && !b.trigger) b.trigger = reflexFire(b, w.bots);
      }
      const c = d.controls;
      c.throttle = b.throttle;
      c.steer = b.steer;
      c.trigger = b.trigger;
      c.release = b.wantRelease;
      return;
    }
    if (!rt.brain) {
      b.throttle = 0;
      b.steer = 0;
      b.trigger = false;
      b.wantRelease = false;
      return;
    }
    if (rt.delayTicks > 0) {
      // Swap this tick's outputs for the ones from `delayTicks` ago; the ring starts out neutral.
      const r = rt.ring;
      const i = rt.ringAt * 4;
      const then = [r[i], r[i + 1], r[i + 2], r[i + 3]];
      r[i] = b.throttle;
      r[i + 1] = b.steer;
      r[i + 2] = Number(b.trigger);
      r[i + 3] = Number(b.wantRelease);
      rt.ringAt = (rt.ringAt + 1) % rt.delayTicks;
      if (!b.controllable) return;
      b.throttle = then[0];
      b.steer = then[1];
      b.trigger = then[2] === 1;
      b.wantRelease = then[3] === 1;
    }
  }

  /** A seat's decision point: the Driver calls this through the seat's policy. */
  private decide(rt: SeatRuntime, bot: Bot, w: World): Intent {
    rt.urgent = false;
    if (!rt.brain) return IDLE;
    const d = rt.drive;
    let intent: Intent | null = null;
    let source: DecisionSource = d ? "fallback" : rt.brain === "trained" ? "trained" : "baseline";
    if (d && d.cfg.level !== "direct") {
      // The last intent sent is weighed at every decision point. A new one is always weighed once, even on
      // a seat the fallback has taken; a standing one is passed over while the seat is silent.
      const inp = d.intent;
      if (inp && (d.fresh || d.link !== "fallback")) {
        const s = sense(bot, w.bots, w.fightTime, w.timeLeft);
        if (availableManeuvers(bot.def.build, s).includes(inp.maneuver)) intent = toIntent(inp, bot, s);
        else if (d.fresh) {
          d.rejected++;
          const installed = bot.def.build.techniques.includes(inp.maneuver);
          const reason = installed ? `${inp.maneuver} is not available to ${rt.id} at this decision point` : `${inp.maneuver} is not installed on ${rt.id}`;
          this.late.push({ tick: this.now, type: "input_rejected", seat: rt.seat, bot: rt.id, code: installed ? "not_available" : "not_installed", reason });
        }
      }
      d.fresh = false;
      d.intentBy = intent ? "controller" : "fallback";
      // `you` is read after the tick, beside the new intent: name its author now, unless a channel is driving.
      if (!d.channelled) d.driver = d.intentBy;
      if (intent) source = "remote";
    }
    intent ??= think(rt.brain, bot, w, rt.brainRng);
    this.onDecision?.(rt.seat, this.now, intent, source);
    // The log gets a line when a seat changes its mind, not at every decision; a direct seat's warm
    // fallback is reported only while it is actually driving.
    if (!d || d.cfg.level !== "direct" || d.link === "fallback") {
      const key = `${intent.maneuver}|${intent.target}|${source}`;
      if (key !== rt.lastDecision) {
        rt.lastDecision = key;
        this.late.push({ tick: this.now, type: "decision", bot: rt.id, seat: rt.seat, maneuver: intent.maneuver, target: intent.target, note: intent.note, source });
      }
    }
    return intent;
  }

  private finish() {
    const w = this.driver.world;
    const o = outcomeFromWorld(w, this.kills.kills);
    this.result = { winner: o.winner, reason: o.reason, duration: o.duration, rows: scoreOutcome(o), kills: o.kills, resultHash: resultHash(w, this.tick) };
    this.frames = null;
  }

  /** A copy at this tick that can be stepped on its own: the same inputs replay the original exactly. */
  fork(): MatchSession {
    if (this.result) throw new MatchError(409, "wrong_phase", "the match has ended");
    return new MatchSession(this.config, this);
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Observation                                                                                      */
  /* ---------------------------------------------------------------------------------------------- */

  /** The tick a bot will next decide on, as things stand (an urgent event can pull it forward). */
  nextDecisionTick(seat: number): number | null {
    const w = this.driver.world;
    const b = w.bots[seat];
    if (!b.alive || w.phase === "ended") return null;
    // Count the Driver's own subtractions rather than divide, so the answer is the tick it will pick.
    let timer = this.driver.timers.get(b.id)!;
    let k = 0;
    do {
      timer -= DT;
      k++;
    } while (timer > 0);
    // Timers start running on the tick of the bell.
    return w.phase === "fighting" ? this.tick + k : this.bellAt() + k - 1;
  }

  /** The tick the fight starts on: known once it has, counted out of the countdown until then. */
  bellAt(): number {
    if (this.bellTick !== null) return this.bellTick;
    let c = this.driver.world.countdown;
    let n = 0;
    do {
      c -= DT;
      n++;
    } while (c > 0);
    return this.tick + n;
  }

  private status(seat: number): SeatStatus | null {
    const d = this.rt[seat].drive;
    if (!d) return null;
    const direct = d.cfg.level === "direct";
    const it = this.driver.world.bots[seat].intent;
    return {
      seat,
      lastSeq: d.lastSeq,
      appliedTick: d.appliedTick,
      driver: d.driver,
      controls: { ...d.controls },
      // The intent the bot is acting on, whoever chose it. A direct seat has none unless its fallback drives.
      intent: direct && d.link !== "fallback" ? null : { maneuver: it.maneuver, target: it.target, danger: it.danger, note: it.note },
      nextDecisionTick: direct ? null : this.nextDecisionTick(seat),
    };
  }

  private frame(): Frame {
    const seats = this.config.seats;
    return {
      tick: this.tick,
      world: this.driver.world.clone(),
      status: seats.map((s, i) => (conditionsDownlink(s.net) ? this.status(i) : null)),
      deadline: seats.map((s, i) => (conditionsDownlink(s.net) ? this.nextDecisionTick(i) : null)),
    };
  }

  /** The past moment `seat` is looking at, or null when it sees the present. */
  private seen(seat: number | null): Frame | null {
    const frames = this.frames;
    if (seat === null || !frames || this.result) return null;
    const net = this.config.seats[seat].net;
    if (!conditionsDownlink(net) || !this.rt[seat].drive) return null;
    const oldest = frames[0].tick;
    for (let k = this.tick; k > oldest; k--) {
      const [u, j] = downlinkDraws(net, seat, k);
      if (u * 100 < net.lossPct) continue;
      if (k + msToTicks(Math.max(0, net.downlinkMs + (j * 2 - 1) * net.jitterMs)) <= this.tick) return frames[k - oldest];
    }
    return frames[0];
  }

  /** The world as `seat` sees it (its downlink applied, `you` filled in), or as a spectator does (null). */
  stateFor(seat: number | null): WorldState {
    const f = this.seen(seat);
    if (f) return { ...snapshot(f.world, f.tick), you: f.status[seat!]! };
    const s = snapshot(this.driver.world, this.tick);
    const you = seat === null ? null : this.status(seat);
    return you ? { ...s, you } : s;
  }

  /** One bot's decision-level view, through its seat's downlink. */
  senseFor(seat: number, reason?: Sense["reason"]): Sense {
    if (this.result) throw new MatchError(409, "wrong_phase", "the match has ended");
    const f = this.seen(seat);
    const w = f ? f.world : this.driver.world;
    const b = w.bots[seat];
    const s = sense(b, w.bots, w.fightTime, w.timeLeft);
    return {
      tick: f ? f.tick : this.tick,
      seat,
      reason: reason ?? (this.rt[seat].urgent ? "urgent" : "cadence"),
      deadlineTick: f ? f.deadline[seat] : this.nextDecisionTick(seat),
      available: availableManeuvers(b.def.build, s),
      perception: s.perception,
      facts: s.facts,
    };
  }

  /**
   * Events after `sinceTick`, oldest first, optionally of some types only. At most `limit`, but never half a
   * tick: `tick` in the answer is how far the answer is complete, so it is the next `sinceTick`.
   */
  eventsAfter(sinceTick: number, types: string[] | null, limit: number): { tick: number; events: TickedEvent[] } {
    const all = this.events;
    let lo = 0;
    let hi = all.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (all[mid].tick <= sinceTick) lo = mid + 1;
      else hi = mid;
    }
    const want = types && new Set(types);
    const out: TickedEvent[] = [];
    for (let i = lo; i < all.length; i++) {
      const e = all[i];
      if (out.length >= limit && e.tick !== all[i - 1].tick) return { tick: all[i - 1].tick, events: out };
      if (!want || want.has(e.type)) out.push(e);
    }
    return { tick: this.tick, events: out };
  }

  /** Per driven seat, what happened between its controller and the simulation. */
  timing(): SeatTiming[] {
    const out: SeatTiming[] = [];
    for (const rt of this.rt) {
      const d = rt.drive;
      if (!d) continue;
      out.push({
        seat: rt.seat,
        ...(d.net ? { net: { ...d.net } } : {}),
        inputs: d.inputs,
        late: d.late,
        dropped: d.dropped,
        rejected: d.rejected,
        holdTicks: d.holdTicks,
        lapsedTicks: d.lapsedTicks,
        fallbackTicks: d.fallbackTicks,
        // Round trips are measured by ping on the seat's socket; a seat driven over HTTP has none.
        rttMs: distribution(d.rtt),
        stalenessTicks: distribution(d.staleness),
        inputDelayTicks: distribution(d.delay),
      });
    }
    return out;
  }
}
