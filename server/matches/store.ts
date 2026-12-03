import { randomBytes } from "node:crypto";
import { stockBuild } from "../../shared/bots/index";
import { cloneBuild, normalizeBuild, validateBuild, type BotBuild } from "../../shared/build";
import { ENGINE_VERSION, type Caller, type MatchDeps } from "../ports";
import { trainedNet } from "./brains";
import { MatchSession } from "./engine";
import { replayOf } from "./replay";
import { MatchError, bad, type Controller, type MatchResult, type ObservationConfig, type Replay, type SeatSpec, type Sense, type TickedEvent, type WorldState } from "./types";
import type { MatchRequest, Observe, SeatRequest, StepRequest } from "./validate";

/**
 * The matches the server is holding, and the lockstep clock that advances them. This is everything about a
 * match that is not the simulation: who made it, who holds which seat, when it was last touched, and the
 * limits. Nothing is persisted; a restart forgets every match.
 *
 * LOCKSTEP   A match steps when every user holding a remote seat has asked it to. With one such user (the
 *            usual harness) a step runs inside the request. With several, each request waits for the others;
 *            the inputs are then applied in seat order and the match advances by the smallest `ticks` asked
 *            for, so the outcome does not depend on whose request arrived first.
 * LIMITS     Per user: a few matches in progress, and a budget of simulated ticks per wall-clock second.
 *            Forks do not count as matches in progress, but a match may only have so many live forks. A
 *            match nobody has stepped for ten minutes, or whose seats nobody claimed in two, is aborted.
 *            Finished matches are kept until newer ones push them out.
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
}
export const DEFAULT_LIMITS: MatchLimits = { maxConcurrent: 4, maxForks: 64, idleMs: 600_000, lobbyMs: 120_000, keepFinished: 200, ticksPerSecond: 20_000, burstTicks: 60_000 };

export interface MatchOptions {
  limits?: Partial<MatchLimits>;
  /** The `rulesVersion` replays are stamped with (the one GET /rules reports). */
  rulesVersion?: string;
  /** Wall clock, for bookkeeping only. */
  now?: () => number;
}

type Phase = "lobby" | "countdown" | "fighting" | "ended" | "aborted";
interface Holder {
  id: string;
  handle: string;
}
interface Waiter {
  req: StepRequest;
  from: number;
  resolve(out: StepResult): void;
  reject(err: MatchError): void;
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
  clock: { mode: "lockstep" | "realtime"; stepTicks: number; stepTimeoutMs: number };
  seats: { holder: Holder | null; invite: string | null; observation: ObservationConfig }[];
  session: MatchSession;
  aborted: boolean;
  /** When it was last created, stepped or sent an input, and when it ended or was aborted. */
  touchedAt: number;
  endedAt: number | null;
  /** Step requests waiting for the other seats' holders, by user id. */
  waiting: Map<string, Waiter>;
  timer: ReturnType<typeof setTimeout> | null;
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
  private sweptAt = 0;

  constructor(
    private readonly deps: MatchDeps,
    opts: MatchOptions = {},
  ) {
    this.limits = { ...DEFAULT_LIMITS, ...opts.limits };
    this.rulesVersion = opts.rulesVersion ?? `engine-${ENGINE_VERSION}`;
    this.now = opts.now ?? Date.now;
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

  phaseOf(rec: MatchRecord): Phase {
    if (rec.aborted) return "aborted";
    if (rec.session.done) return "ended";
    if (rec.seats.some((s, i) => rec.session.config.seats[i].controller.type === "remote" && !s.holder)) return "lobby";
    return rec.session.phase;
  }

  /** The remote seats `userId` holds. */
  seatsOf(rec: MatchRecord, userId: string): number[] {
    const out: number[] = [];
    rec.seats.forEach((s, i) => {
      if (s.holder?.id === userId && rec.session.config.seats[i].controller.type === "remote") out.push(i);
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
          // There is no connection in lockstep: a remote seat is ready as soon as somebody holds it.
          connected: !remote || !!seat.holder,
          ready: !remote || !!seat.holder,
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
    const holder = { id: caller.id, handle: caller.handle };
    if (driven && this.inProgress(caller.id) >= this.limits.maxConcurrent) {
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
      seats: req.seats.map((s) => {
        const c = s.controller;
        return { holder: c.type === "remote" && c.claim === "owner" ? holder : null, invite: c.type === "remote" && c.claim === "invite" ? randomBytes(8).toString("hex") : null, observation: s.observation };
      }),
      session: new MatchSession({ seed: req.seed ?? randomBytes(4).readUInt32BE(0), seats }),
      aborted: false,
      touchedAt: now,
      endedAt: null,
      waiting: new Map(),
      timer: null,
    };
    // Nobody to wait for: the match is decided already, so play it out.
    if (!driven) this.run(rec, Infinity, [caller.id]);
    this.byId.set(id, rec);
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
    const fork: MatchRecord = { ...rec, id: this.newId(), createdAt: now, forkOf: rec.id, seats: rec.seats.map((s) => ({ ...s })), session: rec.session.fork(), touchedAt: now, waiting: new Map(), timer: null };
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
    if (this.phaseOf(rec) === "lobby") throw new MatchError(409, "wrong_phase", "the match is waiting for its seats to be claimed");
  }

  /** Simulate up to `ticks` ticks and charge them to `payers`. */
  private run(rec: MatchRecord, ticks: number, payers: string[]): void {
    const s = rec.session;
    const from = s.tick;
    while (!s.done && s.tick - from < ticks) s.advance();
    const now = this.now();
    rec.touchedAt = now;
    if (s.done) rec.endedAt = now;
    for (const id of payers) this.spend(id, s.tick - from);
  }

  touch(rec: MatchRecord): void {
    rec.touchedAt = this.now();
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

  /** One lockstep step for `caller`: their inputs, then the ticks, once every other holder has stepped too. */
  step(rec: MatchRecord, caller: Caller, req: StepRequest): Promise<StepResult> | StepResult {
    this.playable(rec);
    if (rec.clock.mode !== "lockstep") throw new MatchError(409, "not_lockstep", "this match runs on the wall clock; it cannot be stepped");
    const mine = this.seatsOf(rec, caller.id);
    if (!mine.length) throw new MatchError(403, "not_your_seat", "you hold no seat in this match");
    for (const { seat, input } of req.inputs) {
      if (!mine.includes(seat)) throw new MatchError(403, "not_your_seat", `you do not hold seat ${seat}`);
      const problem = rec.session.vet(seat, input);
      if (problem) throw bad(problem);
    }
    this.budget(caller.id);
    const holders = new Set<string>();
    for (const s of rec.seats) if (s.holder) holders.add(s.holder.id);
    if (holders.size === 1) {
      const from = rec.session.events.length;
      this.apply(rec, req);
      this.run(rec, req.ticks ?? rec.clock.stepTicks, [caller.id]);
      return this.observed(rec, caller.id, req.observe, from);
    }
    if (rec.waiting.has(caller.id)) throw new MatchError(409, "wrong_phase", "you have already stepped; the match advances when the other seats have");
    const waited = new Promise<StepResult>((resolve, reject) => rec.waiting.set(caller.id, { req, from: rec.session.events.length, resolve, reject }));
    if (rec.waiting.size === holders.size) this.release(rec);
    else if (rec.clock.stepTimeoutMs > 0 && !rec.timer) {
      rec.timer = setTimeout(() => this.release(rec), rec.clock.stepTimeoutMs);
      rec.timer.unref();
    }
    return waited;
  }

  private apply(rec: MatchRecord, req: StepRequest): void {
    for (const { seat, input } of req.inputs) {
      if (input.intent) rec.session.submitIntent(seat, input.intent);
      if (input.control) rec.session.submitControl(seat, input.control);
    }
  }

  /** Run the step everyone (or, after `stepTimeoutMs`, everyone who made it) has asked for. */
  private release(rec: MatchRecord): void {
    if (rec.timer) clearTimeout(rec.timer);
    rec.timer = null;
    const waiters = [...rec.waiting].sort((a, b) => a[0].localeCompare(b[0]));
    rec.waiting.clear();
    if (rec.aborted || rec.session.done) return;
    // Seats are disjoint between users, so applying user by user is applying in a fixed order per seat.
    for (const [, w] of waiters) this.apply(rec, w.req);
    this.run(rec, Math.min(...waiters.map(([, w]) => w.req.ticks ?? rec.clock.stepTicks)), waiters.map(([id]) => id));
    for (const [id, w] of waiters) w.resolve(this.observed(rec, id, w.req.observe, w.from));
  }

  abort(rec: MatchRecord): void {
    if (rec.session.done) throw new MatchError(409, "wrong_phase", "the match has already ended");
    if (rec.aborted) return;
    rec.aborted = true;
    rec.endedAt = this.now();
    if (rec.timer) clearTimeout(rec.timer);
    rec.timer = null;
    for (const w of rec.waiting.values()) w.reject(new MatchError(409, "wrong_phase", "the match was aborted"));
    rec.waiting.clear();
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
        const lobby = this.phaseOf(rec) === "lobby";
        if (lobby ? now - rec.createdAt >= this.limits.lobbyMs : now - rec.touchedAt >= this.limits.idleMs) this.abort(rec);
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
