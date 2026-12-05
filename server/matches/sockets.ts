import { performance } from "node:perf_hooks";
import type { RawData, WebSocket } from "ws";
import { derive } from "../../shared/build";
import { ENGINE_VERSION, type Caller } from "../ports";
import type { MatchRecord, Matches, Phase } from "./store";
import { MatchError, TICK_RATE, type ControlFrame, type SeatInput } from "./types";
import { controlFrame, intentInput } from "./validate";

/**
 * The seat and watch sockets of docs/api/asyncapi.yaml: what flows between a match in the store and the
 * WebSockets attached to it. server/sockets.ts decides who may open one; this file speaks the protocol.
 *
 * A seat socket drives one seat: `ready`, control frames (JSON or the 5-byte binary form), intents, `commit`
 * on a lockstep match, `ping`. It is sent `welcome`, `phase`, `state` at its seat's `observation.rateHz`,
 * `sense` whenever the bot's next decision point changes, `events`, `rejected`, and `result` at the end. A
 * watch socket is sent the same without `you`, `sense` or any conditioning, and may only `ping`.
 *
 * RATE       `state` goes out on the ticks that are multiples of 60 / rateHz, so a seat gets rateHz of them
 *            per second of simulated time. A beat that simulates several ticks (speed above 1) sends the
 *            newest state once, never a stale one. A lockstep match sends one per step.
 * DOWNLINK   On a realtime match a seat's `net` block delays what it is sent by real milliseconds and loses
 *            states (never events, senses or results, which a client cannot do without). On a lockstep
 *            match the session itself shows the seat an older tick.
 * RTT        Every `ping` is answered at once with `pong`. To time the round trip the server also sends a
 *            WebSocket protocol ping, which every client answers by itself; the time to that answer is one
 *            sample of the seat's `timing.rttMs`.
 * LIMITS     Input messages over the seat's allowance are dropped and counted; a connection that has had
 *            `dropsBeforeClose` of them dropped is closed with 4429. A socket silent for `idleMs` is closed
 *            with 4408. A second connection to a seat replaces the first, which is closed with 4409.
 */

export const CLOSE = { normal: 1000, tryLater: 1013, malformed: 4400, unauthorized: 4401, forbidden: 4403, notFound: 4404, timeout: 4408, replaced: 4409, rateLimited: 4429 } as const;

export interface SocketLimits {
  /** A socket that sends nothing for this long is closed with 4408. */
  idleMs: number;
  /** Dropped input messages after which a seat's connection is closed with 4429. */
  dropsBeforeClose: number;
  /** Spectators per match. */
  maxWatchers: number;
  /** How often idle sockets and stale matches are looked for. */
  housekeepingMs: number;
  /** A client this far behind on reading is not sent further states until it catches up. */
  maxBufferedBytes: number;
}
export const SOCKET_LIMITS: SocketLimits = { idleMs: 30_000, dropsBeforeClose: 120, maxWatchers: 64, housekeepingMs: 1000, maxBufferedBytes: 1 << 20 };

const OPEN = 1;
const mono = (): number => performance.now();

interface Conn {
  ws: WebSocket;
  /** The seat this socket drives; null for a spectator. */
  seat: number | null;
  /** Ticks between states. */
  every: number;
  stateTick: number;
  heard: number;
  drops: number;
  /** The `deadlineTick` of the last sense sent. */
  deadline: number | null;
  /** The last number given to a binary frame, which carries no `seq` of its own. */
  binarySeq: number;
  pings: Map<number, number>;
  pingId: number;
  /** When the last delayed message is due to leave, so later ones do not overtake it. */
  lastSendAt: number;
}
interface Room {
  rec: MatchRecord;
  seats: (Conn | null)[];
  watchers: Set<Conn>;
  /** The phase (and, in a lobby, the seats waited for) last announced. */
  announced: string;
  /** The spectators' state for one tick, serialised once for all of them. */
  shared: { tick: number; json: string } | null;
}

/** The 5-byte control frame (asyncapi.yaml, ControlBinary). */
function decodeBinary(b: Buffer, tick: number): ControlFrame {
  const flags = b[2];
  const f: ControlFrame = {};
  if (flags & 0x10) f.throttle = Math.max(-1, b.readInt8(0) / 127);
  if (flags & 0x20) f.steer = Math.max(-1, b.readInt8(1) / 127);
  if (flags & 0x40) f.trigger = (flags & 0x01) !== 0;
  if (flags & 0x80) f.release = (flags & 0x02) !== 0;
  // Only the low 16 bits of basedOnTick travel: it is the newest tick with those bits that is not in the future.
  let based = (tick & ~0xffff) | b.readUInt16LE(3);
  if (based > tick) based -= 0x10000;
  if (based >= 0) f.basedOnTick = based;
  return f;
}

export class MatchSockets {
  readonly limits: SocketLimits;
  private readonly rooms = new Map<string, Room>();
  private readonly keeper: ReturnType<typeof setInterval>;

  constructor(
    private readonly matches: Matches,
    limits: Partial<SocketLimits> = {},
  ) {
    this.limits = { ...SOCKET_LIMITS, ...limits };
    matches.listen({ advanced: (rec, from) => this.advanced(rec, from), changed: (rec) => this.changed(rec) });
    this.keeper = setInterval(() => this.housekeeping(), this.limits.housekeepingMs);
    this.keeper.unref();
  }

  close(): void {
    clearInterval(this.keeper);
    for (const room of this.rooms.values()) for (const c of this.all(room)) c.ws.close(1001, "the server is closing");
    this.rooms.clear();
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Attaching                                                                                        */
  /* ---------------------------------------------------------------------------------------------- */

  private room(rec: MatchRecord): Room {
    let room = this.rooms.get(rec.id);
    if (!room) this.rooms.set(rec.id, (room = { rec, seats: rec.seats.map(() => null), watchers: new Set(), announced: this.phaseKey(rec), shared: null }));
    return room;
  }
  private all(room: Room): Conn[] {
    return [...(room.seats.filter(Boolean) as Conn[]), ...room.watchers];
  }
  private conn(ws: WebSocket, seat: number | null, rateHz: number): Conn {
    return { ws, seat, every: Math.max(1, Math.round(TICK_RATE / rateHz)), stateTick: -1, heard: mono(), drops: 0, deadline: null, binarySeq: -1, pings: new Map(), pingId: 0, lastSendAt: 0 };
  }

  /** A socket for a seat its caller holds. Whatever was driving the seat before is closed with 4409. */
  seat(ws: WebSocket, rec: MatchRecord, seat: number, caller: Caller): void {
    const room = this.room(rec);
    const old = room.seats[seat];
    const c = this.conn(ws, seat, rec.seats[seat].observation.rateHz);
    room.seats[seat] = c;
    if (old) this.fatal(old, CLOSE.replaced, "replaced", "a newer connection has taken this seat");
    if (!rec.session.done && !rec.aborted) this.matches.connected(rec, seat, true);
    const spec = rec.session.config.seats[seat];
    this.greet(room, c, { match: this.matches.view(rec, caller), seat, botId: spec.build.name, build: spec.build, derived: derive(spec.build) });
    if (this.over(room, c)) return;
    ws.on("message", (data, binary) => {
      try {
        this.fromSeat(room, c, data, binary);
      } catch (err) {
        console.error("[sockets]", err);
        ws.close(1011, "the server failed");
      }
    });
    ws.on("pong", (data) => {
      const sent = data.length === 4 ? c.pings.get(data.readUInt32BE(0)) : undefined;
      if (sent === undefined) return;
      c.pings.delete(data.readUInt32BE(0));
      rec.session.recordRtt(seat, mono() - sent);
    });
    ws.on("close", () => {
      if (room.seats[seat] !== c) return;
      room.seats[seat] = null;
      if (!rec.session.done && !rec.aborted) this.matches.connected(rec, seat, false);
      this.forget(room);
    });
    ws.on("error", () => ws.terminate());
  }

  /** A spectator's socket. */
  watch(ws: WebSocket, rec: MatchRecord, rateHz: number, viewer: Caller | null): void {
    const room = this.room(rec);
    const c = this.conn(ws, null, rateHz);
    if (room.watchers.size >= this.limits.maxWatchers) {
      this.forget(room);
      return this.fatal(c, CLOSE.tryLater, "full", `this match already has ${this.limits.maxWatchers} spectators`);
    }
    room.watchers.add(c);
    this.greet(room, c, { match: this.matches.view(rec, viewer) });
    if (this.over(room, c)) return;
    ws.on("message", (data, binary) => {
      c.heard = mono();
      const msg = binary ? null : this.parse(data);
      if (!msg || msg.type !== "ping" || typeof msg.t !== "number") return this.fatal(c, CLOSE.malformed, "malformed", "a spectator may only send { type: \"ping\", t }");
      this.send(c, { type: "pong", t: msg.t, serverTime: Date.now(), tick: rec.session.tick });
    });
    ws.on("close", () => {
      room.watchers.delete(c);
      this.forget(room);
    });
    ws.on("error", () => ws.terminate());
  }

  /** `welcome`, where the match stands, and the world as it is: enough for a client to draw its first frame. */
  private greet(room: Room, c: Conn, about: Record<string, unknown>): void {
    const rec = room.rec;
    this.send(c, { type: "welcome", ...about, tickRate: TICK_RATE, tick: rec.session.tick, serverTime: Date.now(), engineVersion: ENGINE_VERSION, rulesVersion: this.matches.rulesVersion });
    this.send(c, this.phaseMessage(rec));
    this.state(room, c, true);
    if (c.seat !== null) this.sense(room, c);
  }

  /** A socket opened on a match that is already over is told so and closed. */
  private over(room: Room, c: Conn): boolean {
    const rec = room.rec;
    if (!rec.session.done && !rec.aborted) return false;
    if (rec.session.result && !rec.aborted) this.result(room, c);
    else c.ws.close(CLOSE.normal, "the match was aborted");
    if (c.seat !== null) room.seats[c.seat] = null;
    else room.watchers.delete(c);
    this.forget(room);
    return true;
  }

  private forget(room: Room): void {
    if (!room.watchers.size && room.seats.every((s) => !s)) this.rooms.delete(room.rec.id);
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Sending                                                                                          */
  /* ---------------------------------------------------------------------------------------------- */

  private send(c: Conn, msg: Record<string, unknown> | string): void {
    if (c.ws.readyState === OPEN) c.ws.send(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  /** Send after `delayMs` of real time, behind anything already on its way to this socket. */
  private later(c: Conn, json: string, delayMs: number): void {
    const now = mono();
    const at = Math.max(now + delayMs, c.lastSendAt);
    c.lastSendAt = at;
    if (at - now < 0.5) return this.send(c, json);
    setTimeout(() => this.send(c, json), at - now).unref();
  }
  /** Say what is wrong and close. */
  private fatal(c: Conn, code: number, name: string, message: string): void {
    this.send(c, { type: "error", code: name, message, fatal: true });
    c.ws.close(code, message.slice(0, 120));
  }

  /**
   * A realtime seat's fixed downlink delay; what is not a state is delayed by this and never lost. Once a
   * match is over nothing is delayed: the socket is about to close, and the last word has to get out first.
   */
  private lag(room: Room, c: Conn): number {
    const rec = room.rec;
    if (c.seat === null || rec.clock.mode !== "realtime" || rec.session.done || rec.aborted) return 0;
    return rec.session.config.seats[c.seat].net?.downlinkMs ?? 0;
  }
  /** Send to a seat through its downlink delay, or at once when there is none (or no time left for one). */
  private toSeat(room: Room, c: Conn, json: string): void {
    const lag = this.lag(room, c);
    if (lag > 0) this.later(c, json, lag);
    else this.send(c, json);
  }

  private phaseKey(rec: MatchRecord): string {
    const phase = this.matches.phaseOf(rec);
    return phase === "lobby" ? `lobby:${this.matches.waitingFor(rec).join()}` : phase;
  }
  private phaseMessage(rec: MatchRecord): Record<string, unknown> {
    const phase: Phase = this.matches.phaseOf(rec);
    return { type: "phase", phase, tick: rec.session.tick, ...(phase === "countdown" ? { bellTick: rec.session.bellAt() } : {}), ...(phase === "lobby" ? { waitingFor: this.matches.waitingFor(rec) } : {}) };
  }
  /** Tell everyone in the room if the phase, or who the lobby is waiting for, is not what they last heard. */
  private announce(room: Room): void {
    const key = this.phaseKey(room.rec);
    if (key === room.announced) return;
    room.announced = key;
    const json = JSON.stringify(this.phaseMessage(room.rec));
    for (const c of this.all(room)) this.toSeat(room, c, json);
  }

  /** One state for one socket, if one is due (or `force`d): the seat's view with `you`, or the shared world. */
  private state(room: Room, c: Conn, force = false): void {
    const rec = room.rec;
    const s = rec.session;
    const realtime = rec.clock.mode === "realtime";
    if (!force && realtime && Math.floor(s.tick / c.every) <= Math.floor(c.stateTick / c.every)) return;
    c.stateTick = s.tick;
    if (c.ws.bufferedAmount > this.limits.maxBufferedBytes) return;
    if (c.seat === null) {
      if (room.shared?.tick !== s.tick) room.shared = { tick: s.tick, json: JSON.stringify({ type: "state", serverTime: Date.now(), ...this.phased(rec, s.stateFor(null)) }) };
      return this.send(c, room.shared.json);
    }
    const json = JSON.stringify({ type: "state", serverTime: Date.now(), ...this.phased(rec, s.stateFor(c.seat)) });
    if (!realtime || s.done) return this.send(c, json);
    const fate = s.downlink(c.seat);
    if (!fate.lost || force) this.later(c, json, fate.delayMs);
  }
  /**
   * The simulation counts down from the moment it exists and knows nothing of being called off; the match
   * knows when it is still a lobby and when it was aborted, and the state says so (as GET /state does).
   */
  private phased<T extends { phase: string }>(rec: MatchRecord, state: T): T {
    const phase = this.matches.phaseOf(rec);
    return phase === "lobby" || phase === "aborted" ? { ...state, phase } : state;
  }

  /** A `sense` for a seat that wants them, whenever the decision point it should answer for has moved. */
  private sense(room: Room, c: Conn): void {
    const rec = room.rec;
    const seat = c.seat!;
    const spec = rec.session.config.seats[seat].controller;
    if (rec.session.done || !((spec.type === "remote" && spec.level === "intent") || rec.seats[seat].observation.sense)) return;
    const next = rec.session.nextDecisionTick(seat);
    if (next === null || next === c.deadline) return;
    c.deadline = next;
    this.toSeat(room, c, JSON.stringify({ type: "sense", ...rec.session.senseFor(seat) }));
  }

  private result(room: Room, c: Conn): void {
    const rec = room.rec;
    const timing = c.seat === null ? undefined : rec.session.timing().find((t) => t.seat === c.seat);
    this.send(c, { type: "result", matchId: rec.id, result: rec.session.result, ...(timing ? { timing } : {}) });
    c.ws.close(CLOSE.normal, "the match is over");
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* From the store                                                                                   */
  /* ---------------------------------------------------------------------------------------------- */

  /** Ticks were simulated: pass on what happened, and a state to whoever is due one. */
  private advanced(rec: MatchRecord, from: number): void {
    const room = this.rooms.get(rec.id);
    if (!room) return;
    const s = rec.session;
    this.announce(room);
    const events = s.events.length > from ? s.events.slice(from) : null;
    const eventsJson = events && JSON.stringify({ type: "events", events });
    for (const c of this.all(room)) {
      if (c.seat === null) {
        if (eventsJson) this.send(c, eventsJson);
      } else {
        if (events) {
          for (const e of events) if (e.type === "input_rejected" && e.seat === c.seat) this.toSeat(room, c, JSON.stringify({ type: "rejected", code: e.code, message: e.reason }));
          if (eventsJson && rec.seats[c.seat].observation.events) this.toSeat(room, c, eventsJson);
        }
        this.sense(room, c);
      }
      this.state(room, c, s.done);
      if (s.done) this.result(room, c);
    }
    if (s.done) this.rooms.delete(rec.id);
  }

  /** Something else changed: a seat readied, the clock started, the match was aborted. */
  private changed(rec: MatchRecord): void {
    const room = this.rooms.get(rec.id);
    if (!room) return;
    this.announce(room);
    if (!rec.aborted) return;
    // An abort by timeout is 4408; one by the match's creator is a normal close.
    const timeout = rec.abortedBy === "timeout";
    for (const c of this.all(room)) c.ws.close(timeout ? CLOSE.timeout : CLOSE.normal, timeout ? "the match timed out" : "the match was aborted");
    this.rooms.delete(rec.id);
  }

  private housekeeping(): void {
    this.matches.sweep();
    const now = mono();
    for (const room of this.rooms.values()) {
      for (const c of this.all(room)) if (now - c.heard > this.limits.idleMs) this.fatal(c, CLOSE.timeout, "idle", "nothing was heard from this socket; send a ping every second or two");
    }
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* From a seat                                                                                      */
  /* ---------------------------------------------------------------------------------------------- */

  private parse(data: RawData): Record<string, unknown> | null {
    try {
      const msg: unknown = JSON.parse(data.toString());
      return msg !== null && typeof msg === "object" && !Array.isArray(msg) && typeof (msg as { type?: unknown }).type === "string" ? (msg as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  private fromSeat(room: Room, c: Conn, data: RawData, binary: boolean): void {
    const rec = room.rec;
    const seat = c.seat!;
    c.heard = mono();
    if (binary) {
      const b = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
      if (b.length !== 5) return this.fatal(c, CLOSE.malformed, "malformed", "a binary control frame is exactly 5 bytes");
      // Binary frames are numbered in arrival order, after whatever the seat has already had applied.
      c.binarySeq = Math.max(c.binarySeq, rec.session.lastSeq(seat) ?? -1) + 1;
      return this.input(room, c, { control: { ...decodeBinary(b, rec.session.tick), seq: c.binarySeq } });
    }
    const msg = this.parse(data);
    if (!msg) return this.fatal(c, CLOSE.malformed, "malformed", "every message is a JSON object with a type");
    const { type, ...body } = msg;
    switch (type) {
      case "ping": {
        if (typeof body.t !== "number") return this.fatal(c, CLOSE.malformed, "malformed", "ping needs a number t");
        this.send(c, { type: "pong", t: body.t, serverTime: Date.now(), tick: rec.session.tick });
        // The round trip is timed by a protocol ping, which the client's WebSocket answers on its own.
        if (c.pings.size > 16) c.pings.clear();
        const id = Buffer.alloc(4);
        id.writeUInt32BE(c.pingId);
        c.pings.set(c.pingId++, mono());
        if (c.ws.readyState === OPEN) c.ws.ping(id);
        return;
      }
      case "ready":
        if (!rec.session.done && !rec.aborted) this.matches.ready(rec, seat);
        return;
      case "control":
      case "intent": {
        let input: SeatInput;
        try {
          input = type === "control" ? { control: controlFrame(body, "control") } : { intent: intentInput(body, "intent") };
        } catch (err) {
          if (!(err instanceof MatchError)) throw err;
          return this.send(c, { type: "rejected", ...(typeof body.seq === "number" ? { seq: body.seq } : {}), code: "out_of_range", message: err.message });
        }
        return this.input(room, c, input);
      }
      case "commit":
        if (!Number.isInteger(body.tick)) return this.fatal(c, CLOSE.malformed, "malformed", "commit needs a whole number tick");
        try {
          this.matches.commit(rec, seat, body.tick as number);
        } catch (err) {
          if (!(err instanceof MatchError)) throw err;
          if (err.rejected) this.send(c, { type: "rejected", code: err.rejected, message: err.message });
          else this.send(c, { type: "error", code: err.code, message: err.message, fatal: false });
        }
        return;
      default:
        return this.fatal(c, CLOSE.malformed, "malformed", `a seat does not take ${String(type).slice(0, 24)} messages`);
    }
  }

  private input(room: Room, c: Conn, input: SeatInput): void {
    const rec = room.rec;
    const seq = (input.control ?? input.intent)!.seq;
    const refuse = (code: string, message: string) => this.send(c, { type: "rejected", ...(seq === undefined ? {} : { seq }), code, message });
    const phase = this.matches.phaseOf(rec);
    if (phase !== "countdown" && phase !== "fighting") return refuse("not_fighting", phase === "lobby" ? "the match has not started; send ready" : "the match is over");
    try {
      this.matches.input(rec, c.seat!, input);
    } catch (err) {
      if (!(err instanceof MatchError)) throw err;
      if (err.status === 429) {
        // Over the seat's allowance: the frame is dropped without a word, and enough of those ends the connection.
        if (++c.drops >= this.limits.dropsBeforeClose) this.fatal(c, CLOSE.rateLimited, "rate_limited", err.message);
      } else if (err.rejected) refuse(err.rejected, err.message);
      else this.send(c, { type: "error", code: err.code, message: err.message, fatal: false });
    }
  }
}
