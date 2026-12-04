import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { stockBuild } from "../../shared/bots/index";
import { cloneBuild, normalizeBuild, validateBuild, type BotBuild } from "../../shared/build";
import { ENGINE_VERSION, type Caller, type MatchDeps } from "../ports";
import { trainedNet } from "./brains";
import { MatchSession } from "./engine";
import { replayOf } from "./replay";
import { MatchError, TICK_RATE, bad, type Accepted, type ClockConfig, type Controller, type MatchResult, type ObservationConfig, type Replay, type SeatInput, type SeatSpec, type Sense, type TickedEvent, type WorldState } from "./types";
import type { MatchRequest, Observe, SeatRequest, StepRequest } from "./validate";

/**
 * The matches the server is holding, and the two clocks that advance them. This is everything about a match
 * that is not the simulation: who made it, who holds which seat, who is connected and ready, when it was last
 * touched, and the limits. Nothing is persisted; a restart forgets every match.
 *
 * LOCKSTEP   A match steps when every remote seat has committed: a POST /step commits all the seats its
 *            caller holds, a `commit` on a seat socket commits that seat. With one holder over HTTP (the
 *            usual harness) a step runs inside the request. Otherwise the inputs are applied in seat order
 *            once everyone is in, and the match advances by the smallest `ticks` asked for, so the outcome
 *            does not depend on whose request arrived first.
 * REALTIME   One 60 Hz beat serves every running realtime match. On each beat a match is owed
 *            `elapsed × 60 × speed` ticks since it started and is stepped up to that. After a stall it
 *            catches up at most `catchUpMs` of play and forgets the rest, so a suspended process resumes
 *            where the players left it instead of fast-forwarding. A match starts when every remote seat is
 *            held and ready (a socket's `ready`, or a first input over HTTP); one with no remote seat starts
 *            at once. Inputs are delivered as they arrive, after the seat's `net` delay in real milliseconds.
 * LIMITS     Per user: a few matches in progress, and a budget of simulated ticks per wall-clock second for
 *            lockstep. Per seat of a realtime match: so many input messages a second. Forks do not count as
 *            matches in progress, but a match may only have so many live forks. A lockstep match nobody has
 *            stepped for ten minutes, or any match still in its lobby after two, is aborted. Finished matches
 *            are kept until newer ones push them out.
 */

export interface MatchLimits {
  /** Matches in progress per user. */
  maxConcurrent: number;
  /** Live forks descended from one match. */
  maxForks: number;
  idleMs: number;
  lobbyMs: number;
  /** Finished (ended or aborted) matches kept, newest first. */
  keepFinished: number;
  /** Simulated ticks per wall-clock second per user, and how many may be spent at once. */
  ticksPerSecond: number;
  burstTicks: number;
  /** Input messages per second per seat of a realtime match. */
  inputsPerSecond: number;
  /** How much play a realtime match makes up after a stall, in wall-clock milliseconds. */
  catchUpMs: number;
}
export const DEFAULT_LIMITS: MatchLimits = { maxConcurrent: 4, maxForks: 64, idleMs: 600_000, lobbyMs: 120_000, keepFinished: 200, ticksPerSecond: 20_000, burstTicks: 60_000, inputsPerSecond: 120, catchUpMs: 250 };

export interface MatchOptions {
  limits?: Partial<MatchLimits>;
  /** The `rulesVersion` replays are stamped with (the one GET /rules reports). */
  rulesVersion?: string;
  /** Wall clock, for bookkeeping only. */
  now?: () => number;
}

export type Phase = "lobby" | "countdown" | "fighting" | "ended" | "aborted";
/** What the sockets need to hear from the store. */
export interface MatchListener {
  /** Ticks were simulated; `from` is where their events start in the session's log. */
  advanced?(rec: MatchRecord, from: number): void;
  /** Something about the match other than its tick changed: created, a seat readied, started, aborted. */
  changed?(rec: MatchRecord): void;
}
interface Holder {
  id: string;
  handle: string;
}
interface Slot {
  holder: Holder | null;
  invite: string | null;
  observation: ObservationConfig;
  /** Realtime: a seat socket is open, and the seat has said it is ready. */
  connected: boolean;
  ready: boolean;
  /** The seat's input allowance: messages left, and when that was last topped up. */
  allowance: number;
  allowanceAt: number;
}
interface Waiter {
  userId: string;
  req: StepRequest;
  from: number;
  done?: StepResult;
  resolve?(out: StepResult): void;
  reject?(err: MatchError): void;
}
interface Held {
  at: number;
  seat: number;
  input: SeatInput;
  sent: number;
}
export interface MatchRecord {
  id: string;
  kind: "sandbox" | "exhibition";
  public: boolean;
  createdAt: number;
  createdBy: Holder;
  forkOf: string | null;
  /** The match this one descends from by forking (itself, if it is not a fork). */
  root: string;
  clock: ClockConfig;
  seats: Slot[];
  session: MatchSession;
  aborted: boolean;
  /** Who aborted it: its creator, or a timeout (which closes its sockets with 4408). */
  abortedBy: "creator" | "timeout" | null;
  /** When it was last created, stepped or sent an input, and when it ended or was aborted. */
  touchedAt: number;
  endedAt: number | null;
  /** Lockstep: the remote seats that have committed this step, and the HTTP requests waiting on it. */
  committed: Set<number>;
  waiting: Waiter[];
  /** A seat socket has committed this step, which asks for `stepTicks`. */
  socketStep: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  /** Realtime: the wall clock is running (or has run) for this match. */
  started: boolean;
  /** Realtime: when it started on the beat's clock and at which tick, and inputs still on their way up. */
  epoch: number;
  base: number;
  held: Held[];
  lastHeldAt: number[];
}
export interface StepResult {
  tick: number;
  done: boolean;
  state?: WorldState;
  events?: TickedEvent[];
  senses?: Record<string, Sense>;
  result: MatchResult | null;
}

const CALLSIGN = /^[A-Z0-9][A-Z0-9 -]{1,14}[A-Z0-9]$/;
const NUMERALS = ["", " II", " III", " IV"];
const BEAT_MS = 1000 / TICK_RATE;
/** The beat's clock: monotonic, so a change to the system time cannot move a match. */
const mono = (): number => performance.now();

/** An inline build, normalised and checked the way the house checks an entry. */
function inlineBuild(raw: unknown, what: string): BotBuild {
  const r = (raw && typeof raw === "object" ? raw : null) as Partial<BotBuild> | null;
  if (!r || typeof r.name !== "string" || typeof r.kind !== "string") throw bad(`${what}.build needs at least a name and a kind`);
  const build = normalizeBuild({ ...r, name: r.name.trim().toUpperCase() }, stockBuild, "");
  build.tagline = build.tagline.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (build.kind !== r.kind) throw bad(`${what}.build: unknown weapon system "${r.kind.slice(0, 24)}"`);
  if (!CALLSIGN.test(build.name)) throw bad(`${what}.build: the callsign must be 3 to 16 capitals, digits, spaces or hyphens`);
  const errors = validateBuild(build).filter((p) => p.level === "error");
  if (errors.length) throw bad(`${what}.build: ${errors.map((p) => p.text).join("; ")}`);
  return build;
}

export class Matches {
  readonly limits: MatchLimits;
  readonly rulesVersion: string;
  private readonly now: () => number;
  private readonly byId = new Map<string, MatchRecord>();
  private readonly budgets = new Map<string, { ticks: number; at: number }>();
  private readonly listeners: MatchListener[] = [];
  private sweptAt = 0;
  /** Realtime matches whose clock is running, and the one timer that beats for all of them. */
  private readonly running = new Set<MatchRecord>();
  private beat: ReturnType<typeof setTimeout> | null = null;
  private beatAt = 0;

  constructor(
    private readonly deps: MatchDeps,
    opts: MatchOptions = {},
  ) {
    this.limits = { ...DEFAULT_LIMITS, ...opts.limits };
    this.rulesVersion = opts.rulesVersion ?? `engine-${ENGINE_VERSION}`;
    this.now = opts.now ?? Date.now;
  }

  listen(l: MatchListener): void {
    this.listeners.push(l);
  }
  /** Tell the listeners. One that throws is logged and does not stop the match or the others. */
  private advanced(rec: MatchRecord, from: number): void {
    for (const l of this.listeners) {
      try {
        l.advanced?.(rec, from);
      } catch (err) {
        console.error("[matches] listener failed:", err);
      }
    }
  }
  private changed(rec: MatchRecord): void {
    for (const l of this.listeners) {
      try {
        l.changed?.(rec);
      } catch (err) {
        console.error("[matches] listener failed:", err);
      }
    }
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Reading                                                                                          */
  /* ---------------------------------------------------------------------------------------------- */

  get(id: string): MatchRecord {
    this.tidy();
    const rec = this.byId.get(id);
    if (!rec) throw new MatchError(404, "not_found", "no such match");
    return rec;
  }
  /** The same without sweeping or throwing, for a socket's upgrade. */
  find(id: string): MatchRecord | undefined {
    return this.byId.get(id);
  }

  private remote(rec: MatchRecord, seat: number): boolean {
    return rec.session.config.seats[seat].controller.type === "remote";
  }

  phaseOf(rec: MatchRecord): Phase {
    if (rec.aborted) return "aborted";
    if (rec.session.done) return "ended";
    if (rec.clock.mode === "realtime" ? !rec.started : rec.seats.some((s, i) => this.remote(rec, i) && !s.holder)) return "lobby";
    return rec.session.phase;
  }

  /** The remote seats a match in its lobby is still waiting for: unclaimed, or (realtime) not yet ready. */
  waitingFor(rec: MatchRecord): number[] {
    const out: number[] = [];
    rec.seats.forEach((s, i) => {
      if (this.remote(rec, i) && (!s.holder || (rec.clock.mode === "realtime" && !s.ready))) out.push(i);
    });
    return out;
  }

  /** The remote seats `userId` holds. */
  seatsOf(rec: MatchRecord, userId: string): number[] {
    const out: number[] = [];
    rec.seats.forEach((s, i) => {
      if (s.holder?.id === userId && this.remote(rec, i)) out.push(i);
    });
    return out;
  }

  /** The caller's matches (made by them or with a seat of theirs), or the public exhibitions; newest first. */
  list(caller: Caller, scope: "mine" | "public", phase: Phase | null): MatchRecord[] {
    this.tidy();
    const out = [...this.byId.values()].filter((rec) => {
      if (scope === "public" ? !(rec.kind === "exhibition" && rec.public) : !(rec.createdBy.id === caller.id || rec.seats.some((s) => s.holder?.id === caller.id))) return false;
      return !phase || this.phaseOf(rec) === phase;
    });
    // Insertion order is creation order; reversing it keeps matches made in the same millisecond newest first.
    return out.reverse();
  }

  view(rec: MatchRecord, viewer: Caller | null) {
    const s = rec.session;
    const phase = this.phaseOf(rec);
    const owner = viewer?.id === rec.createdBy.id;
    const realtime = rec.clock.mode === "realtime";
    return {
      id: rec.id,
      kind: rec.kind,
      phase,
      tick: s.tick,
      seed: rec.kind === "sandbox" || phase === "ended" ? s.config.seed : null,
      clock: rec.clock,
      seats: s.config.seats.map((x, i) => {
        const seat = rec.seats[i];
        const remote = x.controller.type === "remote";
        return {
          seat: i,
          botId: x.build.name,
          kind: x.build.kind,
          controller: x.controller,
          ...(x.net ? { net: x.net } : {}),
          holder: seat.holder?.handle ?? null,
          ...(owner && seat.invite ? { invite: seat.invite } : {}),
          // Lockstep has no connection to speak of: a remote seat is ready as soon as somebody holds it.
          connected: !remote || (realtime ? seat.connected : !!seat.holder),
          ready: !remote || (realtime ? seat.ready : !!seat.holder),
        };
      }),
      createdAt: rec.createdAt,
      createdBy: rec.createdBy.handle,
      forkOf: rec.forkOf,
      engineVersion: ENGINE_VERSION,
      bettable: false,
      result: rec.aborted ? null : s.result,
    };
  }

  replay(rec: MatchRecord): Replay {
    if (rec.aborted) throw new MatchError(409, "wrong_phase", "the match was aborted; it has no replay");
    return replayOf(rec.id, rec.session, this.rulesVersion);
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Creating                                                                                         */
  /* ---------------------------------------------------------------------------------------------- */

  /** Each seat's build. Stock bots that would share a callsign are numbered in seat order: RIPSAW, RIPSAW II, RIPSAW III. */
  private builds(req: MatchRequest, caller: Caller): BotBuild[] {
    const builds = req.seats.map((seat, i): BotBuild => {
      const src = seat.bot;
      const what = `seats[${i}].bot`;
      if ("stock" in src) return stockBuild(src.stock);
      if ("entry" in src) {
        const b = this.deps.entryOf(caller.id);
        if (!b) throw bad(`${what}: you have not entered a bot (PUT /me/bot)`);
        return cloneBuild(b);
      }
      if ("season" in src) {
        const b = this.deps.seasonBuild(src.season, src.bot);
        if (!b) throw bad(`${what}: no bot called ${src.bot.slice(0, 24)} in season ${src.season.slice(0, 24)}`);
        return cloneBuild(b);
      }
      return inlineBuild(src.build, what);
    });
    const taken = new Set<string>();
    builds.forEach((b, i) => {
      if ("stock" in req.seats[i].bot) return;
      if (taken.has(b.name)) throw bad(`two seats share the callsign ${b.name}; a bot's callsign is its id in the match`);
      taken.add(b.name);
    });
    builds.forEach((b, i) => {
      b.id = `seat-${i}`;
      if (!("stock" in req.seats[i].bot)) return;
      const name = NUMERALS.map((n) => b.name + n).find((n) => !taken.has(n));
      if (!name) throw bad(`seats[${i}].bot: no free callsign left for another ${b.name}`);
      taken.add((b.name = name));
    });
    return builds;
  }

  /** A seat's controller with everything filled in; a replay seat takes its configuration and inputs from the recorded one. */
  private controllerOf(seat: SeatRequest, i: number, caller: Caller): Pick<SeatSpec, "controller" | "feed"> {
    const c = seat.controller;
    if (c.type !== "replay") return { controller: c };
    const what = `seats[${i}].controller`;
    const src = this.byId.get(c.matchId);
    if (!src || (src.kind === "sandbox" && src.createdBy.id !== caller.id)) throw bad(`${what}: no such match ${c.matchId.slice(0, 24)}`);
    if (src.aborted || !src.session.done) throw bad(`${what}: ${src.id} has not ended; only a finished match can be replayed`);
    const from = src.session.config.seats[c.seat]?.controller;
    if (!from) throw bad(`${what}: ${src.id} has no seat ${c.seat}`);
    if (from.type !== "remote" && from.type !== "replay") throw bad(`${what}: seat ${c.seat} of ${src.id} was not driven, so it has no inputs to replay`);
    const { level, fallback, assists, holdTicks, takeoverMs, maxLeadTicks } = from;
    return {
      controller: { type: "replay", matchId: src.id, seat: c.seat, level, fallback, assists: { ...assists }, holdTicks, takeoverMs, maxLeadTicks },
      feed: src.session.inputs.filter((x) => x.seat === c.seat).map((x) => ({ ...x, seat: i })),
    };
  }

  create(caller: Caller, req: MatchRequest): MatchRecord {
    this.tidy();
    const builds = this.builds(req, caller);
    const seats: SeatSpec[] = req.seats.map((s, i) => ({ build: builds[i], net: s.net, ...this.controllerOf(s, i, caller) }));
    const usesTrained = (c: Controller) => (c.type === "builtin" ? c.brain : c.type === "idle" ? null : c.fallback) === "trained";
    if (seats.some((s) => usesTrained(s.controller))) trainedNet();
    const driven = seats.some((s) => s.controller.type === "remote");
    const realtime = req.clock.mode === "realtime";
    const holder = { id: caller.id, handle: caller.handle };
    // A lockstep match of built-in brains is over before the request returns; anything else stays in progress.
    if ((driven || realtime) && this.inProgress(caller.id) >= this.limits.maxConcurrent) {
      throw new MatchError(429, "rate_limited", `you have ${this.limits.maxConcurrent} matches in progress; finish one or DELETE it`, 1);
    }
    this.budget(caller.id);
    const now = this.now();
    const id = this.newId();
    const rec: MatchRecord = {
      id,
      kind: req.kind,
      public: req.public,
      createdAt: now,
      createdBy: holder,
      forkOf: null,
      root: id,
      clock: req.clock,
      seats: req.seats.map((s): Slot => {
        const c = s.controller;
        return {
          holder: c.type === "remote" && c.claim === "owner" ? holder : null,
          invite: c.type === "remote" && c.claim === "invite" ? randomBytes(8).toString("hex") : null,
          observation: s.observation,
          connected: false,
          ready: false,
          allowance: this.limits.inputsPerSecond,
          allowanceAt: mono(),
        };
      }),
      session: new MatchSession({ seed: req.seed ?? randomBytes(4).readUInt32BE(0), seats, ...(realtime ? { wallClock: true } : {}) }),
      aborted: false,
      abortedBy: null,
      touchedAt: now,
      endedAt: null,
      committed: new Set(),
      waiting: [],
      socketStep: false,
      timer: null,
      started: false,
      epoch: 0,
      base: 0,
      held: [],
      lastHeldAt: [],
    };
    this.byId.set(id, rec);
    // Nobody to wait for: a lockstep match is decided already, so play it out; a realtime one starts its clock.
    if (realtime) this.maybeStart(rec);
    else if (!driven) this.run(rec, Infinity, [caller.id]);
    this.changed(rec);
    return rec;
  }

  private newId(): string {
    for (;;) {
      const id = `m-${randomBytes(6).toString("hex")}`;
      if (!this.byId.has(id)) return id;
    }
  }
  private inProgress(userId: string): number {
    let n = 0;
    for (const rec of this.byId.values()) if (rec.createdBy.id === userId && !rec.forkOf && !rec.aborted && !rec.session.done) n++;
    return n;
  }

  fork(rec: MatchRecord): MatchRecord {
    if (rec.kind !== "sandbox") throw new MatchError(409, "not_sandbox", "only sandbox matches can be forked");
    if (rec.clock.mode !== "lockstep") throw new MatchError(409, "not_lockstep", "only lockstep matches can be forked");
    this.live(rec);
    let forks = 0;
    for (const x of this.byId.values()) if (x.root === rec.root && x.forkOf && !x.aborted && !x.session.done) forks++;
    if (forks >= this.limits.maxForks) throw new MatchError(429, "rate_limited", `this match has ${forks} live forks; DELETE the ones you are done with`, 1);
    const now = this.now();
    const fork: MatchRecord = { ...rec, id: this.newId(), createdAt: now, forkOf: rec.id, seats: rec.seats.map((s) => ({ ...s, connected: false })), session: rec.session.fork(), touchedAt: now, committed: new Set(), waiting: [], socketStep: false, timer: null };
    this.byId.set(fork.id, fork);
    return fork;
  }

  /** Take a remote seat that was left for someone to claim. Claiming a seat you already hold changes nothing. */
  claim(rec: MatchRecord, seat: number, caller: Caller, invite: unknown): void {
    this.live(rec);
    const c = rec.session.config.seats[seat]?.controller;
    if (!c) throw new MatchError(404, "not_found", `this match has no seat ${seat}`);
    if (c.type !== "remote") throw bad(`seat ${seat} is not a remote seat`);
    const s = rec.seats[seat];
    if (s.holder) {
      if (s.holder.id === caller.id) return;
      throw new MatchError(409, "seat_taken", c.claim === "owner" ? `seat ${seat} belongs to the match's creator` : `seat ${seat} is already taken`);
    }
    if (c.claim === "invite" && (typeof invite !== "string" || invite !== s.invite)) throw new MatchError(403, "forbidden", "that is not this seat's invite code");
    s.holder = { id: caller.id, handle: caller.handle };
    rec.touchedAt = this.now();
    this.changed(rec);
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Seats: connection, readiness, inputs                                                             */
  /* ---------------------------------------------------------------------------------------------- */

  /** A seat's socket opened or closed. A seat that drops out of a lobby is no longer ready. */
  connected(rec: MatchRecord, seat: number, on: boolean): void {
    const s = rec.seats[seat];
    s.connected = on;
    if (!on && !rec.started) s.ready = false;
    this.changed(rec);
  }

  /** A seat says it is ready. When every remote seat of a realtime match has, its clock starts. */
  ready(rec: MatchRecord, seat: number): void {
    if (rec.seats[seat].ready) return;
    rec.seats[seat].ready = true;
    if (!this.maybeStart(rec)) this.changed(rec);
  }

  /**
   * An input for a seat, from HTTP or a socket. Lockstep: queued for the next step. Realtime: delivered on
   * arrival, or after the seat's uplink delay; in a lobby it also stands for the seat's `ready`.
   */
  input(rec: MatchRecord, seat: number, input: SeatInput): Accepted {
    this.live(rec);
    const s = rec.session;
    if (rec.clock.mode !== "realtime") {
      this.playable(rec);
      const accepted = input.intent ? s.submitIntent(seat, input.intent) : s.submitControl(seat, input.control!);
      rec.touchedAt = this.now();
      return accepted;
    }
    const problem = s.vet(seat, input);
    if (problem) throw bad(problem.message, problem.code);
    const slot = rec.seats[seat];
    const now = mono();
    const rate = this.limits.inputsPerSecond;
    slot.allowance = Math.min(rate, slot.allowance + ((now - slot.allowanceAt) / 1000) * rate);
    slot.allowanceAt = now;
    if (slot.allowance < 1) {
      s.noteDropped(seat);
      throw new MatchError(429, "rate_limited", `a seat takes at most ${rate} input messages a second`, 1);
    }
    slot.allowance--;
    if (!rec.started) this.ready(rec, seat);
    const fate = s.uplink(seat);
    const at = Math.max(now + fate.delayMs, rec.lastHeldAt[seat] ?? 0);
    const estimate = { tick: s.tick, effectiveTick: s.tick + 1 + Math.ceil(((at - now) * TICK_RATE * (rec.clock.speed ?? 1)) / 1000), late: false };
    if (fate.lost) return estimate;
    if (at <= now) return s.deliver(seat, input, s.tick) ?? estimate;
    // Messages on one seat's link are never reordered; the queue is kept in order of arrival.
    rec.lastHeldAt[seat] = at;
    let i = rec.held.length;
    while (i > 0 && rec.held[i - 1].at > at) i--;
    rec.held.splice(i, 0, { at, seat, input, sent: s.tick });
    return estimate;
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Running                                                                                          */
  /* ---------------------------------------------------------------------------------------------- */

  /** Refuse unless the match can still be played. */
  live(rec: MatchRecord): void {
    if (rec.aborted) throw new MatchError(409, "wrong_phase", "the match was aborted");
    if (rec.session.done) throw new MatchError(409, "wrong_phase", "the match has ended");
  }
  /** Refuse unless inputs and steps are being taken. */
  playable(rec: MatchRecord): void {
    this.live(rec);
    if (this.phaseOf(rec) === "lobby") throw new MatchError(409, "wrong_phase", rec.clock.mode === "realtime" ? "the match is waiting for its seats to be ready" : "the match is waiting for its seats to be claimed");
  }

  /** Simulate up to `ticks` ticks and charge them to `payers`. */
  private run(rec: MatchRecord, ticks: number, payers: string[]): void {
    const s = rec.session;
    const from = s.tick;
    const events = s.events.length;
    while (!s.done && s.tick - from < ticks) s.advance();
    const now = this.now();
    rec.touchedAt = now;
    if (s.done) rec.endedAt = now;
    for (const id of payers) this.spend(id, s.tick - from);
    this.advanced(rec, events);
  }

  /** What one user gets back from a step: the events of the step, and the state and senses of the seats they hold. */
  private observed(rec: MatchRecord, userId: string, observe: Observe[], from: number): StepResult {
    const s = rec.session;
    const mine = this.seatsOf(rec, userId);
    const out: StepResult = { tick: s.tick, done: s.done, result: s.result };
    // One seat: its own view, with `you`. Several: the plain world; each seat's view is at GET /state?seat=.
    if (observe.includes("state")) out.state = s.stateFor(mine.length === 1 ? mine[0] : null);
    if (observe.includes("events")) out.events = s.events.slice(from);
    if (observe.includes("sense") && !s.done) {
      out.senses = {};
      for (const seat of mine) out.senses[seat] = s.senseFor(seat);
    }
    return out;
  }

  private lockstep(rec: MatchRecord): void {
    if (rec.clock.mode !== "lockstep") throw new MatchError(409, "not_lockstep", "this match runs on the wall clock; it cannot be stepped");
    this.playable(rec);
  }

  /** One lockstep step for `caller`: their inputs, then the ticks, once every other remote seat has committed too. */
  step(rec: MatchRecord, caller: Caller, req: StepRequest): Promise<StepResult> | StepResult {
    this.lockstep(rec);
    const mine = this.seatsOf(rec, caller.id);
    if (!mine.length) throw new MatchError(403, "not_your_seat", "you hold no seat in this match");
    for (const { seat, input } of req.inputs) {
      if (!mine.includes(seat)) throw new MatchError(403, "not_your_seat", `you do not hold seat ${seat}`);
      const problem = rec.session.vet(seat, input);
      if (problem) throw bad(problem.message, problem.code);
    }
    this.budget(caller.id);
    if (rec.waiting.some((w) => w.userId === caller.id)) throw new MatchError(409, "wrong_phase", "you have already stepped; the match advances when the other seats have");
    const w: Waiter = { userId: caller.id, req, from: rec.session.events.length };
    rec.waiting.push(w);
    for (const seat of mine) rec.committed.add(seat);
    this.maybeRelease(rec);
    // The usual harness holds every remote seat, so its step has already run.
    return (
      w.done ??
      new Promise<StepResult>((resolve, reject) => {
        w.resolve = resolve;
        w.reject = reject;
      })
    );
  }

  /** A seat socket's `commit`: this seat has sent what it will send for the step that starts at `tick`. */
  commit(rec: MatchRecord, seat: number, tick: number): void {
    this.lockstep(rec);
    if (tick !== rec.session.tick) throw bad(`the match is at tick ${rec.session.tick}; commit that tick`, "wrong_tick");
    const holder = rec.seats[seat].holder;
    if (holder) this.budget(holder.id);
    rec.committed.add(seat);
    rec.socketStep = true;
    this.maybeRelease(rec);
  }

  private maybeRelease(rec: MatchRecord): void {
    if (rec.seats.every((_, i) => !this.remote(rec, i) || rec.committed.has(i))) return this.release(rec);
    if ((rec.clock.stepTimeoutMs ?? 0) > 0 && !rec.timer) {
      rec.timer = setTimeout(() => this.release(rec), rec.clock.stepTimeoutMs);
      rec.timer.unref();
    }
  }

  /** Run the step every seat (or, after `stepTimeoutMs`, every seat that made it) has committed. */
  private release(rec: MatchRecord): void {
    if (rec.timer) clearTimeout(rec.timer);
    rec.timer = null;
    const waiters = rec.waiting.sort((a, b) => a.userId.localeCompare(b.userId));
    const stepTicks = rec.clock.stepTicks ?? 1;
    // A request over HTTP may ask for its own number of ticks; a socket's commit asks for the match's.
    const asked = waiters.map((w) => w.req.ticks ?? stepTicks);
    if (rec.socketStep || !asked.length) asked.push(stepTicks);
    rec.waiting = [];
    rec.committed.clear();
    rec.socketStep = false;
    if (rec.aborted || rec.session.done) return;
    // Seats are disjoint between users, so applying user by user is applying in a fixed order per seat.
    for (const w of waiters) {
      for (const { seat, input } of w.req.inputs) {
        if (input.intent) rec.session.submitIntent(seat, input.intent);
        if (input.control) rec.session.submitControl(seat, input.control);
      }
    }
    const payers = new Set<string>();
    rec.seats.forEach((s, i) => {
      if (s.holder && this.remote(rec, i)) payers.add(s.holder.id);
    });
    this.run(rec, Math.min(...asked), [...payers]);
    for (const w of waiters) {
      w.done = this.observed(rec, w.userId, w.req.observe, w.from);
      w.resolve?.(w.done);
    }
  }

  /** Start a realtime match's clock if nothing holds it back. Says whether it did. */
  private maybeStart(rec: MatchRecord): boolean {
    if (rec.clock.mode !== "realtime" || rec.started || rec.aborted || this.waitingFor(rec).length) return false;
    rec.started = true;
    rec.epoch = mono();
    rec.base = rec.session.tick;
    this.running.add(rec);
    if (!this.beat) {
      this.beatAt = rec.epoch;
      this.arm();
    }
    this.changed(rec);
    return true;
  }

  private arm(): void {
    this.beatAt += BEAT_MS;
    const now = mono();
    // Far behind (the process was suspended): start a fresh rhythm rather than firing a burst of beats.
    if (this.beatAt < now - this.limits.catchUpMs) this.beatAt = now;
    this.beat = setTimeout(() => this.pulse(), Math.max(0, this.beatAt - now));
    this.beat.unref();
  }

  /** One beat: deliver the inputs that have arrived, and step every running match up to the wall clock. */
  private pulse(): void {
    const now = mono();
    for (const rec of this.running) {
      try {
        this.catchUp(rec, now);
      } catch (err) {
        // One match failing must not stop the beat for the rest.
        console.error(`[matches] ${rec.id} failed and was aborted:`, err);
        this.abort(rec, "timeout");
      }
    }
    this.beat = null;
    if (this.running.size) this.arm();
  }

  private catchUp(rec: MatchRecord, now: number): void {
    const s = rec.session;
    while (rec.held.length && rec.held[0].at <= now) {
      const h = rec.held.shift()!;
      s.deliver(h.seat, h.input, h.sent);
    }
    const perMs = (TICK_RATE * (rec.clock.speed ?? 1)) / 1000;
    let owed = Math.floor((now - rec.epoch) * perMs) - (s.tick - rec.base);
    const most = Math.max(1, Math.ceil(this.limits.catchUpMs * perMs));
    if (owed > most) {
      // Forgive what cannot be made up: move the start forward so the match is owed only `most`.
      rec.epoch += (owed - most) / perMs;
      owed = most;
    }
    if (owed <= 0) return;
    const from = s.events.length;
    for (let i = 0; i < owed && !s.done; i++) s.advance();
    if (s.done) {
      rec.endedAt = this.now();
      this.running.delete(rec);
    }
    this.advanced(rec, from);
  }

  /** How many realtime matches are on the beat right now. */
  runningCount(): number {
    return this.running.size;
  }

  abort(rec: MatchRecord, by: "creator" | "timeout" = "creator"): void {
    if (rec.session.done) throw new MatchError(409, "wrong_phase", "the match has already ended");
    if (rec.aborted) return;
    rec.aborted = true;
    rec.abortedBy = by;
    rec.endedAt = this.now();
    this.running.delete(rec);
    rec.held = [];
    if (rec.timer) clearTimeout(rec.timer);
    rec.timer = null;
    for (const w of rec.waiting) w.reject?.(new MatchError(409, "wrong_phase", "the match was aborted"));
    rec.waiting = [];
    this.changed(rec);
  }

  /** `sweep`, at most once a second: it walks every match, and a harness may step thousands of times a second. */
  private tidy(): void {
    if (this.now() - this.sweptAt >= 1000) this.sweep();
  }

  /** Abort what has been left alone too long, and forget the oldest finished matches beyond the cap. */
  sweep(): void {
    const now = (this.sweptAt = this.now());
    const finished: MatchRecord[] = [];
    for (const rec of this.byId.values()) {
      if (!rec.aborted && !rec.session.done) {
        // A realtime match that has started cannot idle: its clock ends it.
        const stale = this.phaseOf(rec) === "lobby" ? now - rec.createdAt >= this.limits.lobbyMs : rec.clock.mode === "lockstep" && now - rec.touchedAt >= this.limits.idleMs;
        if (stale) this.abort(rec, "timeout");
      }
      if (rec.aborted || rec.session.done) finished.push(rec);
    }
    if (finished.length <= this.limits.keepFinished) return;
    finished.sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0));
    for (const rec of finished.slice(0, finished.length - this.limits.keepFinished)) this.byId.delete(rec.id);
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* The tick budget                                                                                  */
  /* ---------------------------------------------------------------------------------------------- */

  private bucket(userId: string) {
    const now = this.now();
    let b = this.budgets.get(userId);
    if (!b) this.budgets.set(userId, (b = { ticks: this.limits.burstTicks, at: now }));
    b.ticks = Math.min(this.limits.burstTicks, b.ticks + ((now - b.at) / 1000) * this.limits.ticksPerSecond);
    b.at = now;
    return b;
  }
  /** Refuse a user who has overdrawn their budget. A step is charged after it runs, so the last one may overdraw. */
  private budget(userId: string): void {
    const b = this.bucket(userId);
    if (b.ticks <= 0) throw new MatchError(429, "rate_limited", `the lockstep budget is ${this.limits.ticksPerSecond} simulated ticks per second`, Math.max(1, Math.ceil(-b.ticks / this.limits.ticksPerSecond)));
  }
  private spend(userId: string, ticks: number): void {
    this.bucket(userId).ticks -= ticks;
  }
}
