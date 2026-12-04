/**
 * Self-check of the realtime clock and the three sockets (server/matches/store.ts, server/matches/sockets.ts,
 * server/sockets.ts), with real WebSockets against real servers on ephemeral ports:
 *
 *   the match server alone, with short timeouts, for the clock, the seat and watch sockets and the load figures;
 *   the whole app (createApp + attachSockets, as server/index.ts wires it) for tickets, API keys and the feed.
 *
 *   npx tsx scripts/realtime-check.ts        (about half a minute; most of it is waiting on the wall clock)
 *
 * Lockstep matches over HTTP are scripts/match-check.ts.
 */
import express from "express";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { resimulate } from "../server/matches/replay";
import { createMatches } from "../server/matches/router";
import type { ControlFrame, Replay, SeatTiming, WorldState } from "../server/matches/types";
import type { Caller, MatchDeps } from "../server/ports";
import { attachSockets } from "../server/sockets";

const dir = mkdtempSync(path.join(tmpdir(), "s1-realtime-"));
process.env.BET_DATA_DIR = dir;
// A pricing run this small takes a fraction of a second, so the feed can be followed through a whole season.
process.env.BET_POOL = "8";
process.env.BET_ROLLOUTS = "40";
delete process.env.BET_MATCH_EVERY;
delete process.env.BET_ADMIN_TOKEN;
delete process.env.NODE_ENV;
const { createApp } = await import("../server/app");
const { House } = await import("../server/betting");
const { Store } = await import("../server/db");

type Json = Record<string, any>;
type Ok = (cond: unknown, what: string) => void;
let failed = 0;
let checks = 0;
const notes: string[] = [];
const sleep = (ms: number) => new Promise((go) => setTimeout(go, ms));
/** One named group of checks. Groups may run side by side, so each counts its own failures. */
async function group(name: string, fn: (ok: Ok) => Promise<void>): Promise<void> {
  let mine = 0;
  const complaints: string[] = [];
  const ok: Ok = (cond, what) => {
    checks++;
    if (cond) return;
    failed++;
    mine++;
    complaints.push(`  FAIL: ${what}`);
  };
  const t = performance.now();
  try {
    await fn(ok);
  } catch (err) {
    failed++;
    mine++;
    complaints.push(`  FAIL: threw ${err instanceof Error ? err.stack : String(err)}`);
  }
  console.log(`${mine ? "FAIL" : "PASS"} ${name} (${Math.round(performance.now() - t)} ms)${complaints.length ? `\n${complaints.join("\n")}` : ""}`);
}

/* ------------------------------------------------------------------------------------------------ */
/* Clients                                                                                           */
/* ------------------------------------------------------------------------------------------------ */

/** A WebSocket as a test wants it: every message kept with when it came, and ways to wait. */
class Client {
  readonly got: { m: Json; at: number; wall: number; bytes: number }[] = [];
  closed: { code: number; reason: string } | null = null;
  closedAt = 0;
  onMessage: ((m: Json) => void) | null = null;
  private wake: (() => void)[] = [];
  private pinger: ReturnType<typeof setInterval> | null = null;

  constructor(readonly ws: WebSocket) {
    ws.on("message", (data, binary) => {
      if (binary) return;
      const text = data.toString();
      const m = JSON.parse(text) as Json;
      this.got.push({ m, at: performance.now(), wall: Date.now(), bytes: text.length });
      this.onMessage?.(m);
      this.stir();
    });
    ws.on("close", (code, reason) => {
      this.closed = { code, reason: reason.toString() };
      this.closedAt = performance.now();
      if (this.pinger) clearInterval(this.pinger);
      this.stir();
    });
    ws.on("error", () => {});
  }
  private stir() {
    const w = this.wake;
    this.wake = [];
    for (const f of w) f();
  }
  send(m: Json | string) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(typeof m === "string" ? m : JSON.stringify(m));
  }
  /** Ping now and then, so a socket that only listens is not closed as idle. */
  keepAlive(ms = 700): this {
    this.pinger = setInterval(() => this.send({ type: "ping", t: performance.now() }), ms);
    return this;
  }
  of(type: string): Json[] {
    return this.got.filter((x) => x.m.type === type).map((x) => x.m);
  }
  /** The first message (already here, or to come within `ms`) that fits, or null. */
  wait(fits: (m: Json) => boolean, ms = 4000): Promise<Json | null> {
    return new Promise((done) => {
      let i = 0;
      let over = false;
      const timer = setTimeout(() => finish(null), ms);
      const finish = (m: Json | null) => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        done(m);
      };
      const look = () => {
        for (; i < this.got.length; i++) if (fits(this.got[i].m)) return finish(this.got[i].m);
        if (this.closed) return finish(null);
        this.wake.push(look);
      };
      look();
    });
  }
  type(type: string, ms?: number): Promise<Json | null> {
    return this.wait((m) => m.type === type, ms);
  }
  /** How it closed, or null if it is still open after `ms`. */
  async ended(ms = 4000): Promise<{ code: number; reason: string } | null> {
    const until = performance.now() + ms;
    while (!this.closed && performance.now() < until) await new Promise<void>((go) => (this.wake.push(go), setTimeout(go, 50)));
    return this.closed;
  }
  close() {
    this.ws.close();
  }
}

interface Rig {
  http: string;
  ws: string;
  call(method: string, p: string, body?: unknown, token?: string, headers?: Record<string, string>): Promise<{ status: number; body: Json; ms: number; headers: Headers }>;
  get(p: string, token?: string): Promise<{ status: number; body: Json; ms: number; headers: Headers }>;
  post(p: string, body: unknown, token?: string): Promise<{ status: number; body: Json; ms: number; headers: Headers }>;
  /** Open a socket. Resolves once the handshake is done; rejects with the HTTP status if it was refused. */
  sock(p: string, cred?: { token?: string }): Promise<Client>;
}
function rig(port: number): Rig {
  const http = `http://127.0.0.1:${port}/api/v1`;
  const ws = `ws://127.0.0.1:${port}/api/v1`;
  const call: Rig["call"] = async (method, p, body, token, headers = {}) => {
    const t = performance.now();
    const res = await fetch(http + p, { method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? (JSON.parse(text) as Json) : {}, ms: performance.now() - t, headers: res.headers };
  };
  const sock: Rig["sock"] = (p, cred = {}) =>
    new Promise((done, fail) => {
      const socket = new WebSocket(ws + p, cred.token ? { headers: { authorization: `Bearer ${cred.token}` } } : {});
      const client = new Client(socket);
      socket.once("open", () => done(client));
      socket.once("unexpected-response", (_req, res) => fail(new Error(`handshake refused: ${res.statusCode}`)));
      socket.once("error", (err) => fail(err));
    });
  return { http, ws, call, get: (p, token) => call("GET", p, undefined, token), post: (p, body, token) => call("POST", p, body, token), sock };
}
/** Open a socket that is expected to be turned away: its fatal error message and its close code. */
async function turnedAway(r: Rig, p: string, cred?: { token?: string }): Promise<{ code: number; error: Json | null }> {
  const c = await r.sock(p, cred);
  const closed = await c.ended(3000);
  return { code: closed?.code ?? 0, error: c.of("error")[0] ?? null };
}

/** A hand on the sticks, as a pure function of what the seat sees: chase the nearest bot, fire when close. */
function chase(state: WorldState, seat: number): Required<Pick<ControlFrame, "throttle" | "steer" | "trigger" | "basedOnTick">> {
  const me = state.bots[seat];
  let best: WorldState["bots"][number] | null = null;
  let bd = Infinity;
  for (const o of state.bots) {
    const d = Math.hypot(o.x - me.x, o.y - me.y);
    if (o.seat === seat || !o.alive || d >= bd) continue;
    best = o;
    bd = d;
  }
  if (!best) return { throttle: 0, steer: 0, trigger: false, basedOnTick: state.tick };
  let rel = Math.atan2(best.y - me.y, best.x - me.x) - me.heading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  return { throttle: Math.abs(rel) < 1 ? 1 : 0.2, steer: Math.max(-1, Math.min(1, rel * 2.5)), trigger: bd < 3, basedOnTick: state.tick };
}
/** The 5-byte control frame of asyncapi.yaml: throttle, steer and trigger present. */
function binary(f: { throttle: number; steer: number; trigger: boolean; basedOnTick: number }): Buffer {
  const b = Buffer.alloc(5);
  b.writeInt8(Math.round(f.throttle * 127), 0);
  b.writeInt8(Math.round(f.steer * 127), 1);
  b[2] = 0x10 | 0x20 | 0x40 | (f.trigger ? 0x01 : 0);
  b.writeUInt16LE(f.basedOnTick & 0xffff, 3);
  return b;
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const quantile = (xs: number[], q: number) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] ?? 0;

/* ------------------------------------------------------------------------------------------------ */
/* The match server alone                                                                            */
/* ------------------------------------------------------------------------------------------------ */

const callers = new Map<string, Caller>();
/** Any short lowercase word is a user here; `dan` holds a key without the drive scope. */
function who(token: string): Caller | null {
  if (!/^[a-z]{3,8}$/.test(token)) return null;
  let c = callers.get(token);
  if (!c) callers.set(token, (c = { id: `u-${Buffer.from(token.padEnd(6, "x")).toString("hex").slice(0, 12)}`, handle: token, scopes: token === "dan" ? new Set(["bets"] as const) : "all", via: "token" }));
  return c;
}
const deps: MatchDeps = {
  auth: { caller: (req) => who((req.headers.authorization ?? "").replace(/^Bearer /, "")), callerOf: who },
  entryOf: () => null,
  seasonBuild: () => null,
};
const IDLE_MS = 3000;
const LOBBY_MS = 1500;
const solo = express();
const mounted = createMatches(deps, { rulesVersion: "check", limits: { maxConcurrent: 200, lobbyMs: LOBBY_MS } });
solo.use("/api/v1", mounted.router);
const soloServer = solo.listen(0);
await new Promise((go) => soloServer.once("listening", go));
const soloSockets = attachSockets(soloServer, { auth: deps.auth, matches: mounted.matches }, { limits: { idleMs: IDLE_MS, housekeepingMs: 100 } });
const S = rig((soloServer.address() as AddressInfo).port);

const direct = (over: Json = {}) => ({ type: "remote", level: "direct", ...over });
const builtin = { type: "builtin" };
const idle = { type: "idle" };
const stock = (kind: string, controller: Json, more: Json = {}) => ({ bot: { stock: kind }, controller, ...more });
const realtime = (seats: Json[], more: Json = {}, speed = 1) => ({ clock: { mode: "realtime", speed }, seats, ...more });
const make = async (body: Json, token = "ann") => (await S.post("/matches", body, token)).body.match as Json;
const abort = (id: string, token = "ann") => S.call("DELETE", `/matches/${id}`, undefined, token);

// A public exhibition of built-in bots that runs for the length of the check: something to watch, and a
// socket on it that never says a word, to be closed as idle three seconds from now.
const show = await make({ kind: "exhibition", public: true, clock: { mode: "realtime" }, seats: [stock("saw", builtin), stock("ram", builtin), stock("torch", builtin), stock("hammer", builtin)] });
const silent = await S.sock(`/matches/${show.id}/watch`);
const silentSince = performance.now();

await group("a realtime match on two seat sockets runs to its end, and its replay re-simulates", async (ok) => {
  const glass = (name: string, kind: string) => ({ build: { name, kind, levels: { armor: 0, frame: 0 } } });
  const made = await S.post(
    "/matches",
    {
      seed: 77,
      clock: { mode: "realtime", speed: 8 },
      seats: [
        { bot: glass("GLASS ONE", "hammer"), controller: direct({ assists: { autoFire: true } }), observation: { rateHz: 60 } },
        { bot: glass("GLASS TWO", "saw"), controller: direct(), observation: { rateHz: 30 } },
      ],
    },
    "ann",
  );
  const m = made.body.match as Json;
  ok(made.status === 200 && m.phase === "lobby" && m.clock.mode === "realtime" && m.clock.speed === 8 && m.seats[0].ready === false && m.seats[0].connected === false && m.seats[0].holder === "ann", "created in its lobby: nobody connected, nobody ready");
  const t0 = performance.now();
  const a = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
  const b = await S.sock(`/matches/${m.id}/seats/1`, { token: "ann" });
  const wa = (await a.type("welcome"))!;
  ok(wa && wa.seat === 0 && wa.botId === "GLASS ONE" && wa.build.kind === "hammer" && wa.build.levels.armor === 0 && typeof wa.derived.hp === "number" && wa.tickRate === 60 && wa.tick === 0, "welcome: the seat, its bot, its build and derived stats");
  ok(wa.rulesVersion === "check" && typeof wa.engineVersion === "string" && wa.match.id === m.id && wa.match.seats[0].connected === true && Math.abs(wa.serverTime - Date.now()) < 2000 && a.got[0].m.type === "welcome", "welcome comes first, with the match, the versions and the server's time");
  const lobby = (await a.type("phase"))!;
  ok(lobby.phase === "lobby" && lobby.tick === 0 && lobby.waitingFor.join() === "0,1", "then the phase: a lobby waiting for both seats");
  const first = (await a.type("state"))!;
  ok(first.phase === "lobby" && first.tick === 0 && first.you.seat === 0 && first.bots.length === 2 && typeof first.serverTime === "number", "and a first state, so there is something to draw");
  a.send({ type: "control", throttle: 1, seq: 0 });
  const early = (await a.type("rejected"))!;
  ok(early && early.code === "not_fighting" && early.seq === 0, "an input before the match has started is rejected: not_fighting");
  a.send({ type: "ready" });
  ok(await b.wait((x) => x.type === "phase" && x.phase === "lobby" && x.waitingFor.join() === "1"), "one seat ready: everyone hears the lobby now waits for seat 1 only");
  let seq = 1;
  a.onMessage = (x) => void (x.type === "state" && x.phase !== "lobby" && x.phase !== "ended" && a.send({ type: "control", ...chase(x as unknown as WorldState, 0), seq: seq++ }));
  // Seat 1 flies on the 5-byte binary frame.
  const flown: { tick: number; throttle: number; steer: number; trigger: boolean }[] = [];
  b.onMessage = (x) => {
    if (x.type !== "state" || x.phase === "lobby" || x.phase === "ended") return;
    const f = chase(x as unknown as WorldState, 1);
    flown.push({ tick: x.tick, throttle: Math.round(f.throttle * 127) / 127, steer: Math.round(f.steer * 127) / 127, trigger: f.trigger });
    b.ws.send(binary(f));
  };
  b.send({ type: "ready" });
  const count = (await a.wait((x) => x.type === "phase" && x.phase === "countdown"))!;
  ok(count && count.bellTick === 181 && count.tick === 0, "both ready: phase countdown, with the tick of the bell");
  const [ca, cb] = await Promise.all([a.ended(26_000), b.ended(26_000)]);
  const wall = performance.now() - t0;
  const ra = a.of("result")[0];
  const rb = b.of("result")[0];
  ok(ca?.code === 1000 && cb?.code === 1000 && ra && rb && a.got[a.got.length - 1].m.type === "result", "the match ends: result is the last message and both sockets close with 1000");
  if (!ra || !rb) return;
  ok(ra.matchId === m.id && ra.result.resultHash === rb.result.resultHash && ra.result.rows.length === 2 && ra.timing.seat === 0 && rb.timing.seat === 1, "result carries the match's result and the seat's own timing");
  const phases = a.of("phase").map((p) => p.phase).join();
  ok(/^lobby,(lobby,)+countdown,fighting,ended$/.test(phases), `phases in order (${phases})`);
  const events = a.of("events").flatMap((e) => e.events as Json[]);
  ok(events[0].type === "match_start" && events[0].tick === 181 && events[events.length - 1].type === "match_end" && events.every((e, i) => i === 0 || e.tick >= events[i - 1].tick), "events arrive in tick order, from match_start at 181 to match_end");
  const lastA = a.of("state").pop()!;
  const lastB = b.of("state").pop()!;
  ok(lastA.phase === "ended" && lastA.you.lastSeq > 20 && lastA.you.appliedTick > 181 && lastB.you.lastSeq > 10 && lastA.tick === lastB.tick, "the last state is the final one; `you` acknowledges JSON frames by their seq and binary frames by arrival number");
  const rp = (await S.get(`/matches/${m.id}/replay`, "ann")).body.replay as Replay;
  const one = rp.inputs.filter((x) => x.seat === 1);
  ok(rp.ticks === lastA.tick && resimulate(rp)?.resultHash === ra.result.resultHash, `the replay of the realtime match re-simulates to the same resultHash (${rp.inputs.length} inputs, ${rp.ticks} ticks)`);
  const same = (k: number) => one[k].control!.throttle === flown[k].throttle && one[k].control!.steer === flown[k].steer && one[k].control!.trigger === flown[k].trigger && one[k].control!.seq === k && one[k].tick > flown[k].tick;
  ok(rp.inputs.some((x) => x.seat === 0) && one.length > 10 && one.length <= flown.length && one.every((x, k) => same(k) && x.control!.release === undefined), `the ${one.length} binary frames are in the log exactly as flown: throttle and steer in 127ths, the trigger, numbered in arrival order`);
  const t = ra.timing as SeatTiming;
  ok(t.inputs > 20 && t.dropped === 0 && t.inputDelayTicks.max === 1 && t.stalenessTicks.n === t.inputs && t.stalenessTicks.p50 <= 10, `timing: ${t.inputs} inputs, each in effect on the tick after it arrived; staleness p50 ${t.stalenessTicks.p50} ticks at speed 8`);
  const view = (await S.get(`/matches/${m.id}`, "ann")).body.match as Json;
  ok(view.phase === "ended" && view.result.resultHash === ra.result.resultHash && Math.abs(wall - (rp.ticks / 480) * 1000) < 600, `${rp.ticks} ticks at speed 8 took ${Math.round(wall)} ms of wall clock (${Math.round((rp.ticks / 480) * 1000)} expected)`);
  const late = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
  ok((await late.ended(2000))?.code === 1000 && late.of("result")[0]?.result.resultHash === ra.result.resultHash && late.of("welcome").length === 1, "a seat socket opened after the end is given the result and closed");
});

await Promise.all([
  group("state rate, ping and RTT, sense, and an abort", async (ok) => {
    const m = await make(realtime([stock("saw", direct(), { observation: { rateHz: 10 } }), stock("grabber", { type: "remote", level: "intent" }), stock("hammer", builtin), stock("flipper", builtin)]));
    const a = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
    const i = await S.sock(`/matches/${m.id}/seats/1`, { token: "ann" });
    const w20 = (await S.sock(`/matches/${m.id}/watch?rateHz=20`, { token: "ann" })).keepAlive();
    const w30 = (await S.sock(`/matches/${m.id}/watch`, { token: "ann" })).keepAlive();
    const w60 = (await S.sock(`/matches/${m.id}/watch?rateHz=60`, { token: "ann" })).keepAlive();
    a.send({ type: "ready" });
    i.send({ type: "ready" });
    ok(await w30.wait((x) => x.type === "phase" && x.phase === "countdown"), "spectators hear the countdown start");
    for (let k = 0; k < 5; k++) {
      await sleep(300);
      a.send({ type: "ping", t: 1000 + k });
    }
    await sleep(1000);
    // Two seconds of simulated time early in the countdown: ticks 12 to 131.
    const within = (c: Client) => c.got.filter((x) => x.m.type === "state" && x.m.tick >= 12 && x.m.tick < 132);
    const [n10, n20, n30, n60] = [a, w20, w30, w60].map((c) => within(c).length);
    ok(Math.abs(n10 - 20) <= 1 && Math.abs(n20 - 40) <= 1 && Math.abs(n30 - 60) <= 1, `states per 2 s of simulated time: ${n10} at 10 Hz, ${n20} at 20 Hz, ${n30} at 30 Hz`);
    ok(n60 >= 100 && n60 <= 120, `and ${n60} at 60 Hz (a beat that had to simulate two ticks sends one state, the newest)`);
    ok(within(a).every((x) => x.m.you.seat === 0 && typeof x.m.serverTime === "number") && within(w20).every((x) => x.m.you === undefined), "a seat's states carry `you`; a spectator's do not");
    const bytes = within(w30).reduce((sum, x) => sum + x.bytes, 0) / 2;
    notes.push(`state stream, four bots: ${Math.round(bytes / 30)} bytes per state, ${Math.round(bytes / 1024)} kB per second at 30 Hz`);
    const pongs = a.of("pong");
    ok(pongs.length === 5 && pongs.every((p, k) => p.t === 1000 + k && Number.isInteger(p.tick) && Math.abs(p.serverTime - Date.now()) < 5000), "every ping is answered with its t, the server's time and the match's tick");
    const timing = (await S.get(`/matches/${m.id}/timing`, "ann")).body.seats as SeatTiming[];
    ok(timing[0].rttMs.n === 5 && timing[0].rttMs.max < 100 && timing[0].rttMs.mean >= 0 && timing[1].rttMs.n === 0, `the timing report has the five round trips (mean ${timing[0].rttMs.mean} ms, max ${timing[0].rttMs.max} ms on loopback)`);
    notes.push(`rtt on loopback, measured by protocol ping: mean ${timing[0].rttMs.mean} ms, max ${timing[0].rttMs.max} ms`);
    const senses = i.of("sense");
    ok(senses.length === 1 && senses[0].seat === 1 && senses[0].deadlineTick >= 181 && senses[0].available.includes("engage") && senses[0].perception.me.name === "CLAMP" && a.of("sense").length === 0, "an intent seat is sent a sense for its first decision point (at the bell); a direct seat that did not ask is not");
    const view = (await S.get(`/matches/${m.id}`, "ann")).body.match as Json;
    ok(view.phase === "countdown" && view.seats[0].connected && view.seats[0].ready && view.clock.speed === 1 && view.tick > 100, "GET /matches shows the seats connected and ready, and the tick moving");
    await abort(m.id);
    const ends = await Promise.all([a, i, w20, w30, w60].map((c) => c.ended(2000)));
    ok(ends.every((e) => e?.code === 1000) && [a, w30].every((c) => c.of("phase").pop()?.phase === "aborted"), "aborted by its creator: phase aborted, and every socket closes with 1000");
  }),

  group("intents over a socket: senses, refusals, the server driving", async (ok) => {
    const m = await make(realtime([stock("grabber", { type: "remote", level: "intent", takeoverMs: 0 }), stock("hammer", idle), stock("saw", idle)], {}, 4));
    const c = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
    const plan = ["drag_to_pit", "spin_up"];
    let answered = 0;
    c.onMessage = (x) => {
      if (x.type !== "sense") return;
      c.send({ type: "intent", maneuver: plan[answered] ?? "circle", seq: answered + 1, basedOnTick: x.tick });
      answered++;
    };
    c.send({ type: "ready" });
    await c.wait((x) => x.type === "phase" && x.phase === "countdown");
    c.send({ type: "intent", maneuver: "engage", target: "NOBODY", seq: 90 });
    c.send({ type: "control", throttle: 1, seq: 91 });
    c.send({ type: "intent", maneuver: "engage", danger: 5, seq: 92 });
    c.send({ type: "intent", maneuver: "dance", seq: 93 });
    const byCode = async (code: string) => c.wait((x) => x.type === "rejected" && x.code === code, 6000);
    const [target, level, range] = [await byCode("unknown_target"), await byCode("wrong_level"), await byCode("out_of_range")];
    ok(target?.seq === 90 && level?.seq === 91 && range?.seq === 92 && c.of("rejected").filter((r) => r.code === "out_of_range").length === 2, "refused at once, with their seq: an unknown target, a control frame on an intent seat, a number out of range, an unknown maneuver");
    const [unavailable, uninstalled] = [await byCode("not_available"), await byCode("not_installed")];
    ok(unavailable && /drag_to_pit/.test(unavailable.message) && uninstalled && /spin_up/.test(uninstalled.message), "refused at the decision point: a maneuver that is not available, and one that is not installed");
    const driven = await c.wait((x) => x.type === "state" && x.you.intent?.maneuver === "circle" && x.you.driver === "controller", 6000);
    ok(driven && driven.phase === "fighting" && typeof driven.you.nextDecisionTick === "number", "then a legal intent is what the bot runs, and `you` says the controller chose it");
    await sleep(700);
    const senses = c.of("sense");
    const deadlines = senses.map((x) => x.deadlineTick as number);
    ok(senses.length >= 6 && deadlines.every((d, k) => k === 0 || d > deadlines[k - 1]) && senses.every((x) => x.tick < x.deadlineTick), `a sense arrives for every decision point, ahead of it (${senses.length} so far)`);
    const refusals = c.of("events").flatMap((e) => e.events as Json[]).filter((e) => e.type === "input_rejected");
    ok(refusals.length === 2 && refusals.map((e) => e.code).join() === "not_available,not_installed", "the same two refusals are in the event stream");
    c.send("{ not json");
    ok((await c.ended(2000))?.code === 4400 && c.of("error")[0]?.fatal === true, "a message that is not JSON closes the socket with 4400");
    ok((await S.get(`/matches/${m.id}`, "ann")).body.match.seats[0].connected === false, "the match shows the seat disconnected");
    await abort(m.id);
  }),

  group("net conditioning in real time: delay each way, and loss", async (ok) => {
    const m = await make(
      realtime([
        stock("saw", direct(), { observation: { rateHz: 60 }, net: { uplinkMs: 120, downlinkMs: 80 } }),
        stock("hammer", direct(), { observation: { rateHz: 60 } }),
        stock("flipper", direct(), { observation: { rateHz: 60 }, net: { lossPct: 50, seed: 3 } }),
      ]),
    );
    const [slow, fast, lossy] = await Promise.all([0, 1, 2].map((k) => S.sock(`/matches/${m.id}/seats/${k}`, { token: "ann" })));
    for (const c of [slow, fast, lossy]) c.send({ type: "ready" });
    await fast.wait((x) => x.type === "phase" && x.phase === "countdown");
    await sleep(400);
    // One frame up each link, timed until a state comes back that acknowledges it.
    const acked = async (c: Client) => {
      const t = performance.now();
      c.send({ type: "control", throttle: 1, seq: 500 });
      await c.wait((x) => x.type === "state" && x.you.lastSeq === 500, 3000);
      return performance.now() - t;
    };
    const [loopSlow, loopFast] = await Promise.all([acked(slow), acked(fast)]);
    for (let k = 0; k < 40; k++) {
      lossy.send({ type: "control", steer: 0.5, seq: k });
      await sleep(20);
    }
    await sleep(300);
    const lag = (c: Client) => mean(c.got.filter((x) => x.m.type === "state" && x.m.tick > 6).map((x) => x.wall - x.m.serverTime));
    const [downSlow, downFast] = [lag(slow), lag(fast)];
    ok(downSlow > 75 && downSlow < 105 && downFast < 15, `80 ms of downlink: states reach the seat ${downSlow.toFixed(1)} ms after they were made (${downFast.toFixed(1)} ms without it)`);
    ok(loopSlow > 195 && loopSlow < 270 && loopFast < 60, `120 ms up and 80 ms down: an input is acknowledged ${Math.round(loopSlow)} ms after it was sent (${Math.round(loopFast)} ms without)`);
    const polled = await S.get(`/matches/${m.id}/state?seat=0`, "ann");
    const plain = await S.get(`/matches/${m.id}/state?seat=1`, "ann");
    ok(polled.ms > 75 && polled.ms < 130 && plain.ms < 30 && polled.body.state.you.seat === 0, `GET state as a seat is answered after its downlink delay too (${Math.round(polled.ms)} ms, against ${plain.ms.toFixed(1)} ms)`);
    const t = (await S.get(`/matches/${m.id}/timing`, "ann")).body.seats as SeatTiming[];
    ok(t[0].inputDelayTicks.max >= 8 && t[0].inputDelayTicks.max <= 10 && t[1].inputDelayTicks.max <= 2 && t[0].net?.uplinkMs === 120, `the timing report shows the uplink as ${t[0].inputDelayTicks.max} ticks of input delay at 60 ticks a second (${t[1].inputDelayTicks.max} without)`);
    notes.push(`added latency, unconditioned seat on loopback: state ${downFast.toFixed(1)} ms after it was made; input acknowledged in a state ${Math.round(loopFast)} ms after it was sent`);
    const share = lossy.of("state").length / fast.of("state").length;
    ok(share > 0.3 && share < 0.7 && t[2].dropped > 8 && t[2].dropped < 32 && t[2].inputs + t[2].dropped === 40, `50% loss: ${Math.round(share * 100)}% of states arrive, and ${t[2].dropped} of 40 inputs are lost`);
    ok(lossy.of("phase").length === fast.of("phase").length, "what a client cannot do without (phase, events, the result) is never lost");
    await abort(m.id);
  }),

  group("a seat disconnects: hold, fallback, reconnect; a second connection replaces the first", async (ok) => {
    const m = await make(realtime([stock("saw", direct({ holdTicks: 6, takeoverMs: 300 })), stock("hammer", idle)], {}, 4));
    const w = (await S.sock(`/matches/${m.id}/watch?rateHz=10`, { token: "ann" })).keepAlive();
    const seen = (type: string) => w.wait((x) => x.type === "events" && (x.events as Json[]).some((e) => e.type === type), 5000).then((x) => (x?.events as Json[] | undefined)?.find((e) => e.type === type) ?? null);
    const a = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
    let seq = 0;
    a.onMessage = (x) => void (x.type === "state" && a.send({ type: "control", throttle: 1, steer: 0.2, seq: seq++ }));
    a.send({ type: "ready" });
    await a.wait((x) => x.type === "phase" && x.phase === "fighting", 5000);
    await sleep(250);
    ok(w.of("events").flatMap((e) => e.events as Json[]).every((e) => e.type !== "seat_hold" && e.type !== "seat_fallback"), "while its socket sends frames the seat is never on hold");
    a.close();
    const [hold, fallback] = [await seen("seat_hold"), await seen("seat_fallback")];
    const lastInput = (await S.get(`/matches/${m.id}/state?seat=0`, "ann")).body.state.you.appliedTick as number;
    ok(hold && fallback && hold.seat === 0 && hold.tick === lastInput + 6 && fallback.tick === lastInput + 18, `the socket drops: seat_hold 6 ticks after its last input, seat_fallback 18 ticks after (300 ms of fight time), by the usual rules`);
    const gone = (await S.get(`/matches/${m.id}`, "ann")).body.match.seats[0] as Json;
    ok(gone.connected === false && gone.ready === true && (await S.get(`/matches/${m.id}/state?seat=0`, "ann")).body.state.you.driver === "fallback", "the match shows the seat disconnected and its fallback driving");
    const back = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
    const again = (await back.type("welcome"))!;
    ok(again.match.seats[0].connected === true && again.tick >= fallback!.tick && (await back.type("phase"))?.phase === "fighting", "reconnecting gets a welcome at the match's present tick and phase");
    back.onMessage = (x) => void (x.type === "state" && back.send({ type: "control", throttle: -1, seq: 1000 + seq++ }));
    const resumed = await seen("seat_resumed");
    const mine = await back.wait((x) => x.type === "state" && x.you.driver !== "fallback" && x.you.controls.throttle === -1, 3000);
    ok(resumed && resumed.tick > fallback!.tick && mine, "its first frame resumes the seat: seat_resumed, and the controls are the pilot's again");
    const third = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
    const replaced = await back.ended(2000);
    ok(replaced?.code === 4409 && back.of("error").pop()?.code === "replaced" && (await third.type("welcome")) !== null && (await S.get(`/matches/${m.id}`, "ann")).body.match.seats[0].connected === true, "a newer connection for the seat wins; the older is closed with 4409");
    await abort(m.id);
    ok((await third.ended(2000))?.code === 1000, "and an abort closes it");
  }),

  group("the lobby: who is waited for, and the timeout", async (ok) => {
    const made = await S.post("/matches", { kind: "exhibition", clock: { mode: "realtime" }, seats: [stock("saw", direct()), stock("ram", direct({ claim: "open" }))] }, "ann");
    const m = made.body.match as Json;
    const t0 = performance.now();
    const a = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
    ok((await a.type("phase"))?.waitingFor.join() === "0,1", "a lobby waits for an unclaimed seat as well as an unready one");
    a.send({ type: "ready" });
    ok(await a.wait((x) => x.type === "phase" && x.waitingFor?.join() === "1"), "ready is heard");
    const closed = await a.ended(LOBBY_MS + 1500);
    const took = performance.now() - t0;
    ok(closed?.code === 4408 && a.of("phase").pop()?.phase === "aborted" && took >= LOBBY_MS - 50 && took < LOBBY_MS + 600, `nobody takes the other seat: the match is aborted after the lobby timeout (${Math.round(took)} ms here) and the socket closed with 4408`);
    ok((await S.get(`/matches/${m.id}`)).body.match.phase === "aborted", "and the match says aborted");
  }),

  group("a lockstep match over a seat socket: commit", async (ok) => {
    const m = await make({ seed: 9, clock: { mode: "lockstep", stepTicks: 5 }, seats: [stock("saw", direct()), stock("hammer", builtin)] });
    const c = await S.sock(`/matches/${m.id}/seats/0`, { token: "ann" });
    ok((await c.type("phase"))?.phase === "countdown" && (await c.type("state"))?.tick === 0, "a lockstep match has no lobby to wait in: countdown, and the state at tick 0");
    c.send({ type: "control", throttle: 1, seq: 1 });
    c.send({ type: "commit", tick: 0 });
    const s5 = await c.wait((x) => x.type === "state" && x.tick === 5);
    ok(s5 && s5.you.lastSeq === 1 && s5.you.appliedTick === 1, "commit advances stepTicks and sends one state, acknowledging the input");
    c.send({ type: "commit", tick: 3 });
    const wrong = await c.type("rejected");
    ok(wrong?.code === "wrong_tick" && /tick 5/.test(wrong.message), "committing a tick that is not the current one is rejected: wrong_tick");
    let tick = 5;
    c.onMessage = (x) => {
      if (x.type !== "state" || x.tick <= tick || x.phase === "ended") return;
      tick = x.tick;
      c.send({ type: "control", ...chase(x as unknown as WorldState, 0), seq: tick });
      c.send({ type: "commit", tick });
    };
    c.send({ type: "commit", tick: 5 });
    const closed = await c.ended(20_000);
    const res = c.of("result")[0];
    const states = c.of("state");
    ok(closed?.code === 1000 && res && states.every((x, k) => k < 2 || x.tick === states[k - 1].tick + 5 || x.phase === "ended"), `driven by commit to its end: one state per step of 5 ticks (${states.length} states)`);
    const rp = (await S.get(`/matches/${m.id}/replay`, "ann")).body.replay as Replay;
    ok(res && resimulate(rp)?.resultHash === res.result.resultHash, "and its replay re-simulates");
    const rt = await make(realtime([stock("saw", direct()), stock("hammer", idle)]));
    const r = await S.sock(`/matches/${rt.id}/seats/0`, { token: "ann" });
    r.send({ type: "commit", tick: 0 });
    const no = await r.type("error");
    ok(no?.code === "not_lockstep" && no.fatal === false, "commit on a realtime match is an error, not a step");
    await abort(rt.id);
  }),
]);

await group("the input rate limit, over HTTP and on a socket", async (ok) => {
  const m = await make(realtime([stock("saw", direct()), stock("ram", direct()), stock("hammer", idle)]));
  const at = `/matches/${m.id}`;
  const p0 = await S.call("PUT", `${at}/seats/0/control`, { throttle: 1 }, "ann");
  const half = (await S.get(at, "ann")).body.match as Json;
  ok(p0.status === 200 && p0.body.tick === 0 && p0.body.effectiveTick === 1 && half.phase === "lobby" && half.seats[0].ready === true && half.seats[1].ready === false, "PUT control on a realtime match is taken; in the lobby it also readies the seat");
  await S.call("PUT", `${at}/seats/1/control`, { throttle: 1 }, "ann");
  ok((await S.get(at, "ann")).body.match.phase === "countdown", "every seat ready over HTTP: the clock starts");
  ok((await S.post(`${at}/step`, {}, "ann")).body.code === "not_lockstep" && (await S.post(`${at}/fork`, undefined, "ann")).body.code === "not_lockstep", "a realtime match cannot be stepped or forked: not_lockstep");
  const t0 = performance.now();
  const burst: Awaited<ReturnType<Rig["call"]>>[] = [];
  for (let wave = 0; wave < 11; wave++) burst.push(...(await Promise.all(Array.from({ length: 20 }, (_, k) => S.call("PUT", `${at}/seats/0/control`, { throttle: 1, seq: wave * 20 + k }, "ann")))));
  const elapsed = performance.now() - t0;
  const taken = burst.filter((r) => r.status === 200).length;
  const limited = burst.filter((r) => r.status === 429);
  ok(taken >= 100 && taken <= 119 + Math.ceil(elapsed * 0.12) + 1 && limited.length === 220 - taken && limited.every((r) => r.body.code === "rate_limited" && Number(r.headers.get("retry-after")) >= 1), `220 PUTs in ${Math.round(elapsed)} ms: ${taken} taken, ${limited.length} answered 429 rate_limited with Retry-After`);
  const c = await S.sock(`${at}/seats/1`, { token: "ann" });
  await c.type("welcome");
  for (let k = 0; k < 400; k++) c.send({ type: "control", throttle: 1, seq: 10 + k });
  const closed = await c.ended(3000);
  const err = c.of("error").pop();
  ok(closed?.code === 4429 && err?.code === "rate_limited" && err.fatal === true && c.of("rejected").length === 0, "400 frames at once on a socket: the excess is dropped without a word, then the socket is closed with 4429");
  // The frames that were taken take effect on the next tick.
  await sleep(60);
  const t = (await S.get(`${at}/timing`, "ann")).body.seats as SeatTiming[];
  ok(t[1].dropped >= 120 && t[1].inputs >= 100 && t[1].inputs <= 135 && t[0].dropped === limited.length, `the timing report counts them: seat 1 had ${t[1].inputs} applied and ${t[1].dropped} dropped; seat 0 had ${t[0].dropped} dropped`);
  await abort(m.id);
});

const isErrStatus = (r: { status: number; body: Json }, status: number) => r.status === status && r.body.ok === false;
await group("who may watch", async (ok) => {
  const w = await S.sock(`/matches/${show.id}/watch`);
  const hello = (await w.type("welcome"))!;
  const st = (await w.type("state"))!;
  ok(hello.seat === undefined && hello.build === undefined && hello.match.id === show.id && hello.match.seed === null && st.you === undefined && st.bots.length === 4 && st.tick > 0, "a public exhibition can be watched with no credential: welcome without a seat, the plain world");
  w.send({ type: "control", throttle: 1 });
  ok((await w.ended(2000))?.code === 4400, "a spectator that sends anything but ping is closed with 4400");
  const hidden = await make({ kind: "exhibition", clock: { mode: "realtime" }, seats: [stock("saw", builtin), stock("ram", direct({ claim: "open" }))] });
  await S.post(`/matches/${hidden.id}/seats/1/claim`, {}, "bob");
  const sandbox = await make(realtime([stock("saw", builtin), stock("ram", builtin)]));
  const watch = (id: string, token?: string, q = "") => turnedAway(S, `/matches/${id}/watch${q}`, token ? { token } : undefined);
  const [nobody, stranger, wrong] = [await watch(sandbox.id), await watch(sandbox.id, "bob"), await watch(sandbox.id, "ANN")];
  ok(nobody.code === 4401 && stranger.code === 4403 && stranger.error?.fatal === true && wrong.code === 4401, "a sandbox match: no credential 4401, a stranger 4403, a credential that is no good 4401");
  const own = await S.sock(`/matches/${sandbox.id}/watch`, { token: "ann" });
  ok((await own.type("welcome"))?.match.seed === sandbox.seed, "its creator may watch it");
  ok((await watch(hidden.id)).code === 4401 && (await watch(hidden.id, "cat")).code === 4403, "an exhibition that is not public is not open to strangers either");
  const holder = await S.sock(`/matches/${hidden.id}/watch`, { token: "bob" });
  ok((await holder.type("welcome")) !== null, "but the holder of one of its seats may watch");
  // HTTP follows the same rule for what is inside a match; the match's own record stays readable.
  const inside = async (id: string, token?: string) => [(await S.get(`/matches/${id}/state`, token)).status, (await S.get(`/matches/${id}/events`, token)).status].join();
  ok((await inside(hidden.id)) === "401,401" && (await inside(hidden.id, "cat")) === "403,403" && (await inside(hidden.id, "bob")) === "200,200" && (await inside(hidden.id, "ann")) === "200,200", "over HTTP its state and events are for its creator and seat holders too");
  ok((await S.get(`/matches/${hidden.id}`)).status === 200 && (await inside(show.id)) === "200,200", "its record can be read by anyone who knows the id; a public exhibition is open throughout");
  const late = await S.sock(`/matches/${sandbox.id}/watch`, { token: "ann" });
  await late.type("welcome");
  ok((await watch(sandbox.id, "ann", "?rateHz=25")).code === 4400 && (await watch("m-000000000000")).code === 4404, "a rate that is not offered is 4400; a match that does not exist is 4404");
  const seat = (id: string, n: string, token?: string) => turnedAway(S, `/matches/${id}/seats/${n}`, token ? { token } : undefined);
  ok((await seat(hidden.id, "1")).code === 4401 && (await seat(hidden.id, "1", "dan")).code === 4403 && (await seat(hidden.id, "1", "cat")).code === 4403 && (await seat(hidden.id, "0", "ann")).code === 4403, "a seat socket: no credential 4401; no drive scope 4403; someone else's seat 4403; a built-in seat is nobody's");
  ok((await seat(hidden.id, "7", "bob")).code === 4404 && (await seat(hidden.id, "x", "bob")).code === 4404, "a seat that does not exist is 4404");
  const elsewhere = await S.sock("/nope").then(
    () => "opened",
    (err: Error) => err.message,
  );
  ok(/404/.test(elsewhere), "an upgrade on any other path is refused with a plain 404");
  own.close();
  holder.close();
  await abort(hidden.id);
  await abort(sandbox.id);
  late.close();
  const after = await S.sock(`/matches/${sandbox.id}/watch`, { token: "ann" });
  await after.type("welcome");
  ok((await after.type("state"))?.phase === "aborted" && (await S.get(`/matches/${sandbox.id}/state`, "ann")).body.state.phase === "aborted", "a socket opened on an aborted match is sent a state that says aborted, as GET /state does");
  ok(isErrStatus(await S.get(`/matches/${hidden.id}/replay`), 401) && isErrStatus(await S.get(`/matches/${hidden.id}/replay`, "ann"), 409), "the replay of a match that is not public follows the same rule (and an aborted match has none)");
});

await group("a socket that says nothing is closed", async (ok) => {
  const closed = await silent.ended(IDLE_MS + 1500);
  const took = silent.closedAt - silentSince;
  ok(closed?.code === 4408 && silent.of("error").pop()?.code === "idle" && took > IDLE_MS - 100 && took < IDLE_MS + 500, `a socket silent for the idle limit (${IDLE_MS} ms here, 30 s in service) is closed with 4408`);
  ok(silent.of("state").length > 30, "it was being sent states the whole time; only its own silence counts");
});

/* ------------------------------------------------------------------------------------------------ */
/* Load: does the clock starve HTTP, and what does it cost                                           */
/* ------------------------------------------------------------------------------------------------ */

const four = () => realtime([stock("saw", builtin), stock("hammer", builtin), stock("grabber", builtin), stock("flipper", builtin)]);
/** Start `n` realtime matches of four built-in bots, each for a different user. */
async function start(n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let k = 0; k < n; k++) ids.push((await make(four(), "ann")).id);
  return ids;
}
async function stop(ids: string[]) {
  for (const id of ids) await abort(id, "ann");
}
await abort(show.id);

await group("realtime matches do not starve HTTP", async (ok) => {
  const probe = (await make({ seats: [stock("saw", builtin), stock("ram", builtin)] })).id;
  const sample = async (n: number) => {
    const ms: number[] = [];
    for (let k = 0; k < n; k++) {
      ms.push((await S.get(`/matches/${probe}`, "ann")).ms);
      await sleep(5);
    }
    return ms;
  };
  const quiet = await sample(120);
  const already = mounted.matches.runningCount();
  const ids = await start(20);
  await sleep(200);
  ok(already === 0 && mounted.matches.runningCount() === 20, "twenty realtime matches are on the beat");
  const busy = await sample(200);
  const ticks = await Promise.all(ids.map(async (id) => (await S.get(`/matches/${id}`, "ann")).body.match.tick as number));
  ok(quantile(busy, 0.95) < 15 && Math.max(...busy) < 100, `a plain GET with 20 realtime matches running: p50 ${quantile(busy, 0.5).toFixed(2)} ms, p95 ${quantile(busy, 0.95).toFixed(2)} ms, max ${Math.max(...busy).toFixed(2)} ms (idle: p50 ${quantile(quiet, 0.5).toFixed(2)}, p95 ${quantile(quiet, 0.95).toFixed(2)}, max ${Math.max(...quiet).toFixed(2)})`);
  ok(Math.max(...ticks) - Math.min(...ticks) <= 3 && Math.min(...ticks) > 60, `and the matches keep time with each other (ticks ${Math.min(...ticks)} to ${Math.max(...ticks)})`);
  notes.push(`GET /matches/{id} with 20 realtime matches running: p50 ${quantile(busy, 0.5).toFixed(2)} ms, p95 ${quantile(busy, 0.95).toFixed(2)} ms, max ${Math.max(...busy).toFixed(2)} ms; with none: p50 ${quantile(quiet, 0.5).toFixed(2)} ms, p95 ${quantile(quiet, 0.95).toFixed(2)} ms`);
  await stop(ids);
  ok(mounted.matches.runningCount() === 0, "aborted matches leave the beat");
});

await group("after a stall the clock catches up a quarter of a second of play, not all of it", async (ok) => {
  const tickOf = async (id: string) => (await S.get(`/matches/${id}`, "ann")).body.match.tick as number;
  const [slow, fast] = [await make(four()), await make(realtime(four().seats, {}, 4))];
  await sleep(300);
  const before = [await tickOf(slow.id), await tickOf(fast.id)];
  // The process stops for 700 ms, as when a laptop sleeps or a debugger holds it.
  const until = performance.now() + 700;
  while (performance.now() < until);
  await sleep(40);
  const after = [await tickOf(slow.id), await tickOf(fast.id)];
  const [d1, d4] = [after[0] - before[0], after[1] - before[1]];
  ok(d1 >= 15 && d1 <= 24 && d4 >= 60 && d4 <= 90, `700 ms frozen: a speed 1 match moved ${d1} ticks, not 42; a speed 4 match ${d4}, not 168 (the cap is 250 ms of play: 15 and 60 ticks, plus the beats since)`);
  await sleep(500);
  const later = [await tickOf(slow.id), await tickOf(fast.id)];
  ok(Math.abs(later[0] - after[0] - 30) <= 5 && Math.abs(later[1] - after[1] - 120) <= 16, "and it keeps its pace from there: the lost time is forgotten, not made up later");
  await stop([slow.id, fast.id]);
});

await group("what the clock costs: CPU for 1, 10 and 50 realtime matches", async (ok) => {
  /** Share of one core this process used over `ms`, with `n` matches running (and `watchers` spectators each). */
  const cost = async (n: number, ms: number, watchers = 0) => {
    // Let the last measurement's sockets and matches be cleared away first.
    await sleep(250);
    const ids = await start(n);
    const socks: Client[] = [];
    for (const id of ids) for (let k = 0; k < watchers; k++) socks.push((await S.sock(`/matches/${id}/watch`, { token: "ann" })).keepAlive());
    await sleep(150);
    const tick0 = n ? ((await S.get(`/matches/${ids[0]}`, "ann")).body.match.tick as number) : 0;
    const cpu = process.cpuUsage();
    const t = performance.now();
    await sleep(ms);
    const used = process.cpuUsage(cpu);
    const wall = performance.now() - t;
    const tick1 = n ? ((await S.get(`/matches/${ids[0]}`, "ann")).body.match.tick as number) : 0;
    for (const s of socks) s.close();
    await stop(ids);
    return { pct: ((used.user + used.system) / 1000 / wall) * 100, rate: ((tick1 - tick0) / wall) * 1000 };
  };
  await cost(1, 300);
  const none = await cost(0, 1500);
  const one = await cost(1, 1500);
  const ten = await cost(10, 1500);
  const fifty = await cost(50, 1500);
  const watched = await cost(10, 1500, 1);
  ok(one.rate > 57 && one.rate < 63 && fifty.rate > 57 && fifty.rate < 63, `the clock keeps 60 ticks a second: ${one.rate.toFixed(1)} with one match, ${fifty.rate.toFixed(1)} with fifty`);
  ok(fifty.pct < 25, `fifty matches use ${fifty.pct.toFixed(1)}% of one core`);
  notes.push(`CPU, share of one core (four built-in bots a match, speed 1, no sockets): idle ${none.pct.toFixed(2)}%, 1 match ${one.pct.toFixed(2)}%, 10 matches ${ten.pct.toFixed(2)}%, 50 matches ${fifty.pct.toFixed(2)}%: about ${((fifty.pct - none.pct) / 50).toFixed(3)}% a match`);
  notes.push(`CPU, 10 matches each with one 30 Hz spectator, client in the same process: ${watched.pct.toFixed(2)}%`);
});

soloSockets.close();
soloServer.close();

/* ------------------------------------------------------------------------------------------------ */
/* The whole app, wired as server/index.ts wires it                                                  */
/* ------------------------------------------------------------------------------------------------ */

const { app, ctx } = createApp({ house: () => new House(), store: new Store(":memory:") });
const appServer = app.listen(0);
await new Promise((go) => appServer.once("listening", go));
const appSockets = attachSockets(appServer, ctx, { feedPollMs: 50 });
const A = rig((appServer.address() as AddressInfo).port);
const ann = (await A.post("/users", { handle: "ann" })).body.token as string;
const bob = (await A.post("/users", { handle: "bob" })).body.token as string;

await group("the app: tickets work once, API keys keep their scopes", async (ok) => {
  ok(appSockets.sockets !== null, "attachSockets finds the match store behind the app's router by its auth layer");
  const m = (await A.post("/matches", realtime([stock("saw", direct()), stock("hammer", idle)], {}, 8), ann)).body.match as Json;
  const at = `/matches/${m.id}/seats/0`;
  const ticket = (await A.post("/ws-tickets", undefined, ann)).body.ticket as string;
  const c = await A.sock(`${at}?ticket=${ticket}`);
  const hello = await c.type("welcome");
  ok(hello?.seat === 0 && hello.rulesVersion === (await A.get("/rules")).body.rulesVersion, "a ticket from POST /ws-tickets opens the seat socket; the welcome carries the rules version of GET /rules");
  ok((await turnedAway(A, `${at}?ticket=${ticket}`)).code === 4401 && c.closed === null, "the same ticket a second time is refused with 4401, and the first socket is untouched");
  ok((await turnedAway(A, `${at}?ticket=wt_${"0".repeat(48)}`)).code === 4401 && (await turnedAway(A, at, { token: "f".repeat(64) })).code === 4401 && (await turnedAway(A, at)).code === 4401, "a made-up ticket, a made-up bearer credential and no credential at all: 4401");
  const reader = (await A.post("/me/keys", { name: "reader", scopes: ["account"] }, ann)).body.secret as string;
  const driver = (await A.post("/me/keys", { name: "driver", scopes: ["drive"] }, ann)).body.secret as string;
  const noScope = await turnedAway(A, at, { token: reader });
  ok(noScope.code === 4403 && noScope.error?.code === "forbidden", "an API key without the drive scope: 4403");
  ok((await turnedAway(A, at, { token: bob })).code === 4403 && (await turnedAway(A, `${at}?ticket=${(await A.post("/ws-tickets", undefined, bob)).body.ticket}`)).code === 4403, "someone else's credential or ticket on this seat: 4403");
  const d = await A.sock(at, { token: driver });
  ok((await d.type("welcome"))?.seat === 0 && (await c.ended(2000))?.code === 4409, "a key with the drive scope, as a bearer header, opens it (and replaces the ticket's socket)");
  d.close();
  await A.call("DELETE", `/matches/${m.id}`, undefined, ann);
});

await group("the feed: season, markets, account and matches, as the house does things", async (ok) => {
  const f = await A.sock("/feed", { token: ann });
  f.keepAlive(1000);
  f.send({ type: "subscribe", topics: ["season", "markets", "matches", "account"] });
  const sub = await f.type("subscribed");
  ok(sub && Object.keys(sub.topics).sort().join() === "account,markets,matches,season", "subscribe is acknowledged with each topic's seq");
  const anon = await A.sock("/feed");
  anon.keepAlive(1000);
  anon.send({ type: "subscribe", topics: ["account", "season"] });
  const denied = await anon.type("error");
  ok(denied?.code === "unauthorized" && denied.fatal === false && Object.keys((await anon.type("subscribed"))!.topics).join() === "season", "the account topic needs a credential; the others do not");
  const other = await A.sock("/feed", { token: bob });
  other.keepAlive(1000);
  other.send({ type: "subscribe", topics: ["account"] });
  anon.send({ type: "ping", t: 7 });
  const pong = await anon.wait((x) => x.type === "pong" && x.t === 7);
  ok(pong && pong.tick === undefined && typeof pong.serverTime === "number", "ping is answered, without a tick");

  // The house prices its first round on start-up; its markets open when that is done.
  const opened = await f.wait((x) => x.type === "market.opened" && x.market.id === "s1/w1a/win", 25_000);
  const priced = f.of("season.pricing");
  ok(opened && opened.market.selections.length === 4 && opened.market.status === "open" && opened.seq >= 1 && typeof opened.t === "number", "market.opened for each market of the round, as GET /markets shows it");
  ok(priced.length >= 1 && priced[priced.length - 1].progress === 1 && priced.every((p, k) => k === 0 || p.progress >= priced[k - 1].progress) && priced[0].seasonId === "s1", `season.pricing follows the pricing run to 1 (${priced.length} events)`);

  const sel = opened!.market.selections.find((s: Json) => s.price > 0) as Json;
  const before = (await A.get("/me", ann)).body.balance as number;
  const bet = (await A.post("/bets", { key: "feed-1", marketId: "s1/w1a/win", selectionId: sel.id, stake: 100, minPrice: sel.price }, ann)).body.bet as Json;
  const placed = await f.wait((x) => x.type === "bet.placed");
  const debit = await f.wait((x) => x.type === "wallet.changed" && x.row.kind === "stake");
  ok(placed !== null && debit !== null && placed.bet.id === bet.id && placed.bet.stake === 100 && debit.row.delta === -100 && debit.row.ref === bet.id && debit.balance === before - 100, "a bet: bet.placed, and wallet.changed with the ledger row and the new balance");
  const shaded = await f.wait((x) => x.type === "market.price" && x.marketId === "s1/w1a/win", 1500);
  const now = (await A.get("/markets?id=s1/w1a/win")).body.markets[0] as Json;
  ok(shaded ? shaded.selections.find((s: Json) => s.id === sel.id).price === now.selections.find((s: Json) => s.id === sel.id).price && shaded.version === now.version : now.selections.find((s: Json) => s.id === sel.id).price === sel.price, shaded ? "the bet shaded the price: market.price with the price GET /markets now shows" : "the bet did not move the price, and no market.price was sent");

  const adv = await A.post("/admin/season/advance", undefined);
  ok(adv.status === 200 && adv.body.played === "w1a", "the house plays the next match");
  const played = await f.wait((x) => x.type === "fixture.played", 8000);
  const locked = f.of("fixture.locked")[0];
  const settled = f.of("market.settled").find((x) => x.marketId === "s1/w1a/win");
  const closedMsg = f.of("market.status").find((x) => x.marketId === "s1/w1a/win");
  const betDone = f.of("bet.settled")[0];
  ok(locked?.fixtureId === "w1a" && typeof locked.fairness.seed === "number" && locked.fairness.secret && locked.seasonId === "s1", "fixture.locked, with the seed and secret revealed");
  ok(played?.fixtureId === "w1a" && played.matchId === "s1.w1a" && played.record.rows.length === 4 && Array.isArray(played.prizes) && played.seq > locked!.seq, "fixture.played after it, with the record, the match id and the prizes");
  ok(closedMsg?.status === "closed" && settled?.status === "settled" && settled.grades[sel.id] !== undefined && settled.seq > closedMsg.seq, "the match's markets: market.status closed, then market.settled with the grades");
  const after = (await A.get("/me", ann)).body.balance as number;
  ok(betDone?.bet.id === bet.id && ["won", "lost", "part"].includes(betDone.bet.status) && betDone.balance === after, `bet.settled with the bet as it ended (${betDone?.bet.status}) and the balance`);
  const paid = f.of("wallet.changed").filter((x) => x.row.kind === "settle");
  ok(betDone?.bet.payout > 0 ? paid.length === 1 && paid[0].row.delta === betDone.bet.payout : paid.length === 0, "and wallet.changed only if it paid");
  for (const topic of ["season", "markets", "account"]) {
    const prefix = topic === "season" ? /^(season|fixture)\./ : topic === "markets" ? /^market\./ : /^(bet|wallet)\./;
    const seqs = f.got.map((x) => x.m).filter((x) => prefix.test(x.type)).map((x) => x.seq as number);
    ok(seqs.length > 2 && seqs.every((s, k) => k === 0 || s === seqs[k - 1] + 1), `${topic}: seq rises by one per event (${seqs.length} events)`);
  }
  ok(anon.of("fixture.played").length === 1 && anon.got.every((x) => !/^(bet|wallet|market)\./.test(x.m.type)), "a socket gets only the topics it subscribed to");
  ok(other.of("subscribed").length === 1 && other.got.every((x) => !/^(bet|wallet)\./.test(x.m.type)), "and the account topic carries a user's own bets and wallet, nobody else's");

  // Resuming: everything after `since` is replayed; a gap that cannot be filled is a resync.
  const seasonSeqs = f.got.map((x) => x.m).filter((x) => /^(season|fixture)\./.test(x.type)).map((x) => x.seq as number);
  const again = await A.sock("/feed");
  again.send({ type: "subscribe", topics: ["season"], since: { season: seasonSeqs[1] } });
  await again.type("subscribed");
  await sleep(150);
  const replayed = again.got.map((x) => x.m).filter((x) => typeof x.seq === "number").map((x) => x.seq as number);
  ok(replayed[0] === seasonSeqs[1] + 1 && replayed.length >= seasonSeqs.length - 2 && replayed.every((s, k) => k === 0 || s === replayed[k - 1] + 1), `subscribe with since replays what was missed (${replayed.length} events)`);
  again.send({ type: "subscribe", topics: ["markets"], since: { markets: 999_999 } });
  ok((await again.type("resync"))?.topic === "markets", "a since that cannot be honoured is answered with resync");
  again.send({ type: "unsubscribe", topics: ["season"] });
  ok(Object.keys((await again.wait((x) => x.type === "subscribed" && x.topics.season === undefined))?.topics ?? { none: 1 }).join() === "markets", "unsubscribe is acknowledged with what is left");
  again.send({ type: "subscribe", topics: ["weather"] });
  ok((await again.ended(2000))?.code === 4400, "an unknown topic is a malformed message: 4400");

  // The matches topic: public exhibitions, from the match store.
  const pub = (await A.post("/matches", { kind: "exhibition", public: true, clock: { mode: "realtime" }, seats: [stock("saw", direct()), stock("ram", idle)] }, ann)).body.match as Json;
  const listed = await f.wait((x) => x.type === "match.phase" && x.match.id === pub.id);
  ok(listed?.match.phase === "lobby" && listed.match.seats[0].invite === undefined, "match.phase when a public exhibition is created");
  await A.call("PUT", `/matches/${pub.id}/seats/0/control`, { throttle: 1 }, ann);
  ok(await f.wait((x) => x.type === "match.phase" && x.match.id === pub.id && x.match.phase === "countdown"), "when it starts");
  await A.call("DELETE", `/matches/${pub.id}`, undefined, ann);
  ok(await f.wait((x) => x.type === "match.phase" && x.match.id === pub.id && x.match.phase === "aborted"), "and when it is over");
  const quiet = (await A.post("/matches", { clock: { mode: "realtime" }, seats: [stock("saw", direct()), stock("ram", idle)] }, ann)).body.match as Json;
  await sleep(150);
  ok(f.of("match.phase").every((x) => x.match.id !== quiet.id), "a sandbox match is nobody's news");
  await A.call("DELETE", `/matches/${quiet.id}`, undefined, ann);

  // The match clock, the rest of the season, and the start of the next.
  await A.call("PUT", "/admin/season/clock", { matchEverySeconds: 3600 });
  const armed = await f.wait((x) => x.type === "season.clock" && typeof x.nextMatchAt === "number");
  await A.call("PUT", "/admin/season/clock", { matchEverySeconds: 0 });
  const stopped = await f.wait((x) => x.type === "season.clock" && x.nextMatchAt === null);
  ok(armed && armed.nextMatchAt > Date.now() + 3_000_000 && stopped && stopped.seq === armed.seq + 1, "season.clock when the match clock is set and when it is stopped");
  let last: Json = {};
  for (let k = 0; k < 9; k++) last = (await A.post("/admin/season/advance", undefined)).body;
  const crowned = await f.wait((x) => x.type === "season.completed", 8000);
  const all = f.of("fixture.played");
  ok(crowned && typeof last.champion === "string" && crowned.champion === last.champion && crowned.seasonId === "s1", `season.completed with the champion (${crowned?.champion})`);
  ok(all.length === 10 && new Set(all.map((x) => x.fixtureId)).size === 10 && f.of("fixture.locked").length === 10 && all[9].fixtureId === "final", "ten fixtures locked and played, one event each, the Grand Final last");
  const statuses = f.of("market.status");
  const long = statuses.filter((x) => String(x.marketId).startsWith("s1/season/"));
  ok(long.some((x) => x.status === "suspended") && long.some((x) => x.status === "open") && f.of("market.price").some((x) => String(x.marketId).startsWith("s1/season/") && x.version >= 1), "season-long markets: suspended while a match is played, then reopened and repriced (market.status, market.price)");
  const next = (await A.post("/admin/season/advance", undefined)).body;
  const started = await f.wait((x) => x.type === "season.started", 8000);
  ok(next.started === "s2" && started?.seasonId === "s2" && started.entrants.length === 8 && started.entrants.every((e: Json) => typeof e.id === "string" && typeof e.kind === "string" && "designer" in e && e.build === undefined), "season.started for the next season, with its eight entrants");
  ok(await f.wait((x) => x.type === "market.opened" && String(x.market.id).startsWith("s2/"), 15_000), "and its markets open when they are priced");
  f.close();
  anon.close();
  other.close();
});

appSockets.close();
appServer.close();
rmSync(dir, { recursive: true, force: true });

console.log(`\n${notes.map((n) => `  ${n}`).join("\n")}`);
console.log(`\n${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
