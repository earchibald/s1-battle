import express, { Router, type NextFunction, type Request, type Response } from "express";
import { fail, need, ok, type AuthPort, type Caller, type MatchDeps } from "../ports";
import { Matches, type MatchOptions, type MatchRecord } from "./store";
import { MatchError, bad } from "./types";
import { controlFrame, intentInput, matchRequest, stepRequest } from "./validate";

/**
 * The Matches part of the public API (docs/api/openapi.yaml, `/matches...`), as a router to mount at /api/v1.
 * It only translates: requests into calls on the match store and engine, their refusals into
 * `{ ok: false, code, error }`. The sockets that drive and watch the same matches are server/sockets.ts.
 *
 *   POST   /matches                               create (a match with no remote seat is played out at once)
 *   GET    /matches                               the caller's matches, or public exhibitions
 *   GET    /matches/:id                           configuration, seats, phase, result
 *   DELETE /matches/:id                           abort (creator only)
 *   POST   /matches/:id/seats/:seat/claim         take an invite or open seat
 *   GET    /matches/:id/state[?seat=]             the world now, or as a seat sees it
 *   GET    /matches/:id/seats/:seat/sense         one bot's decision-level view
 *   PUT    /matches/:id/seats/:seat/intent        command a maneuver
 *   PUT    /matches/:id/seats/:seat/control       set the motors
 *   POST   /matches/:id/step                      inputs in, ticks simulated, observations out
 *   POST   /matches/:id/fork                      branch a sandbox match at its current tick
 *   GET    /matches/:id/events[?sinceTick=&type=] the event log
 *   GET    /matches/:id/replay                    everything needed to run a finished match again
 *   GET    /matches/:id/timing                    what the (simulated) network did to each driven seat
 *
 * WHO MAY READ  A sandbox match is private: every read needs its creator's credential. An exhibition's own
 *               record (seats, phase, result) is readable by anyone who knows its id, so an invited player can
 *               find the seat to claim. Its state, events and replay are public only when it was created with
 *               `public: true`; otherwise they are for its creator and seat holders, as on the watch socket.
 *               Driving, sensing and timing always need the `drive` scope.
 * REALTIME      A realtime match takes PUT intent and PUT control as they arrive (a first one in the lobby
 *               counts as the seat's `ready`); it refuses /step and /fork with `not_lockstep`. A state or
 *               sense read as a seat is answered after that seat's downlink delay.
 */

/** The store behind each router, by the auth layer it was built on, so the sockets can find the same matches. */
const stores = new WeakMap<AuthPort, Matches>();
export const matchesFor = (auth: AuthPort): Matches | undefined => stores.get(auth);
const sleep = (ms: number) => new Promise((go) => setTimeout(go, ms));

const PHASES = ["lobby", "countdown", "fighting", "ended", "aborted"] as const;

/** A whole number from a query string, or the default when it is absent. */
function queryInt(v: unknown, what: string, lo: number, hi: number, dflt: number): number {
  if (v === undefined) return dflt;
  const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  if (!(n >= lo && n <= hi)) throw bad(`${what} must be a whole number from ${lo} to ${hi}`);
  return n;
}

export function createMatches(deps: MatchDeps, opts: MatchOptions = {}): { router: Router; matches: Matches } {
  const r = Router();
  const matches = new Matches(deps, opts);
  stores.set(deps.auth, matches);
  // Idle matches are also swept when anyone asks for a match; this covers a server nobody is talking to.
  setInterval(() => matches.sweep(), 30_000).unref();

  r.use(express.json({ limit: "256kb" }));

  const refuse = (res: Response, err: unknown) => {
    if (!(err instanceof MatchError)) {
      console.error("[matches]", err);
      return fail(res, 500, "server_error", "the match engine failed");
    }
    if (err.retryAfter) res.set("Retry-After", String(err.retryAfter));
    fail(res, err.status, err.code, err.message);
  };
  /** Run a handler; whatever it throws, or the promise it returns rejects with, becomes the error envelope. */
  const route = (fn: (req: Request, res: Response) => void | Promise<void>) => (req: Request, res: Response) => {
    try {
      const p = fn(req, res);
      if (p) p.catch((err) => refuse(res, err));
    } catch (err) {
      refuse(res, err);
    }
  };

  /** The match a path names, for a caller allowed to read it. Sandbox matches are their creator's alone. */
  const readable = (req: Request): { rec: MatchRecord; caller: Caller | null } => {
    const rec = matches.get(String(req.params.matchId));
    const caller = deps.auth.caller(req);
    if (rec.kind === "sandbox") {
      if (!caller) throw new MatchError(401, "unauthorized", "this is a sandbox match; send its creator's credential");
      if (caller.id !== rec.createdBy.id) throw new MatchError(403, "forbidden", "a sandbox match is private to its creator");
    }
    return { rec, caller };
  };
  /**
   * The same, for a caller allowed to see inside the match (its state, events and replay). An exhibition that
   * is not public is for its creator and the holders of its seats, exactly as on the watch socket.
   */
  const watchable = (req: Request): { rec: MatchRecord; caller: Caller | null } => {
    const x = readable(req);
    const { rec, caller } = x;
    if (rec.kind === "exhibition" && !rec.public && !(caller && (caller.id === rec.createdBy.id || matches.seatsOf(rec, caller.id).length))) {
      if (!caller) throw new MatchError(401, "unauthorized", "this exhibition is not public; send the credential of its creator or of a seat holder");
      throw new MatchError(403, "forbidden", "this exhibition is not public; only its creator and its seat holders may watch it");
    }
    return x;
  };
  const seatParam =(req: Request, rec: MatchRecord): number => {
    const seat = /^[0-3]$/.test(String(req.params.seat)) ? Number(req.params.seat) : -1;
    if (seat < 0) throw bad("the seat is an index from 0 to 3");
    if (seat >= rec.session.seatCount()) throw new MatchError(404, "not_found", `this match has no seat ${seat}`);
    return seat;
  };
  /** The seat a path names, which must be a remote seat the caller holds. */
  const held = (req: Request, rec: MatchRecord, caller: Caller): number => {
    const seat = seatParam(req, rec);
    if (!matches.seatsOf(rec, caller.id).includes(seat)) throw new MatchError(403, "not_your_seat", `you do not hold seat ${seat} of this match`);
    return seat;
  };

  r.post(
    "/matches",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      ok(res, { match: matches.view(matches.create(caller, matchRequest(req.body)), caller) });
    }),
  );

  r.get(
    "/matches",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const { scope, phase } = req.query;
      if (scope !== undefined && scope !== "mine" && scope !== "public") throw bad("scope must be mine or public");
      if (phase !== undefined && !(PHASES as readonly unknown[]).includes(phase)) throw bad(`phase must be one of ${PHASES.join(", ")}`);
      const limit = queryInt(req.query.limit, "limit", 1, 200, 50);
      const from = queryInt(req.query.cursor, "cursor", 0, Number.MAX_SAFE_INTEGER, 0);
      const all = matches.list(caller, scope ?? "mine", (phase as (typeof PHASES)[number] | undefined) ?? null);
      ok(res, { items: all.slice(from, from + limit).map((rec) => matches.view(rec, caller)), nextCursor: from + limit < all.length ? String(from + limit) : null });
    }),
  );

  r.get(
    "/matches/:matchId",
    route((req, res) => {
      const { rec, caller } = readable(req);
      ok(res, { match: matches.view(rec, caller) });
    }),
  );

  r.delete(
    "/matches/:matchId",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      if (rec.createdBy.id !== caller.id) throw new MatchError(403, "forbidden", "only a match's creator may abort it");
      matches.abort(rec);
      ok(res);
    }),
  );

  r.post(
    "/matches/:matchId/seats/:seat/claim",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      const body: unknown = req.body ?? {};
      if (body === null || typeof body !== "object" || Array.isArray(body)) throw bad("the body must be an object, { invite } for an invite seat");
      matches.claim(rec, seatParam(req, rec), caller, (body as { invite?: unknown }).invite);
      ok(res, { match: matches.view(rec, caller) });
    }),
  );

  r.get(
    "/matches/:matchId/state",
    route(async (req, res) => {
      const { rec, caller } = watchable(req);
      let seat: number | null = null;
      if (req.query.seat !== undefined) {
        seat = queryInt(req.query.seat, "seat", 0, 3, 0);
        if (!caller) throw new MatchError(401, "unauthorized", "reading as a seat needs the credential of whoever holds it");
        if (!matches.seatsOf(rec, caller.id).includes(seat)) throw new MatchError(403, "not_your_seat", `you do not hold seat ${seat} of this match`);
      }
      // The simulation does not know about lobbies or aborts; the snapshot should not contradict the match.
      const phase = matches.phaseOf(rec);
      const state = rec.session.stateFor(seat);
      if (seat !== null && rec.clock.mode === "realtime") await sleep(rec.session.downlink(seat).delayMs);
      ok(res, { state: phase === "lobby" || phase === "aborted" ? { ...state, phase } : state });
    }),
  );

  r.get(
    "/matches/:matchId/seats/:seat/sense",
    route(async (req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      const seat = held(req, rec, caller);
      matches.live(rec);
      const sense = rec.session.senseFor(seat, "requested");
      if (rec.clock.mode === "realtime") await sleep(rec.session.downlink(seat).delayMs);
      ok(res, { sense });
    }),
  );

  r.put(
    "/matches/:matchId/seats/:seat/intent",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      const seat = held(req, rec, caller);
      ok(res, { ...matches.input(rec, seat, { intent: intentInput(req.body) }) });
    }),
  );

  r.put(
    "/matches/:matchId/seats/:seat/control",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      const seat = held(req, rec, caller);
      ok(res, { ...matches.input(rec, seat, { control: controlFrame(req.body) }) });
    }),
  );

  r.post(
    "/matches/:matchId/step",
    route(async (req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      ok(res, { ...(await matches.step(rec, caller, stepRequest(req.body))) });
    }),
  );

  r.post(
    "/matches/:matchId/fork",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      if (rec.createdBy.id !== caller.id) throw new MatchError(403, "forbidden", "only a match's creator may fork it");
      ok(res, { match: matches.view(matches.fork(rec), caller) });
    }),
  );

  r.get(
    "/matches/:matchId/events",
    route((req, res) => {
      const { rec } = watchable(req);
      const t = req.query.type;
      const types = t === undefined ? null : (Array.isArray(t) ? t : [t]).map(String);
      ok(res, rec.session.eventsAfter(queryInt(req.query.sinceTick, "sinceTick", 0, Number.MAX_SAFE_INTEGER, 0), types, queryInt(req.query.limit, "limit", 1, 200, 50)));
    }),
  );

  r.get(
    "/matches/:matchId/replay",
    route((req, res) => {
      const { rec } = watchable(req);
      ok(res, { replay: matches.replay(rec) });
    }),
  );

  r.get(
    "/matches/:matchId/timing",
    route((req, res) => {
      const caller = need(deps.auth, req, res, "drive");
      if (!caller) return;
      const rec = matches.get(String(req.params.matchId));
      if (rec.createdBy.id !== caller.id && !matches.seatsOf(rec, caller.id).length) throw new MatchError(403, "forbidden", "the timing report is for the match's creator and the holders of its seats");
      ok(res, { tick: rec.session.tick, seats: rec.session.timing() });
    }),
  );

  // A body the parser refuses never reaches a handler; answer it in the API's own envelope.
  r.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const type = (err as { type?: string } | null)?.type;
    if (type === "entity.too.large") return fail(res, 413, "too_large", "the body is over 256 kB");
    if (type === "entity.parse.failed") return fail(res, 400, "bad_request", "the body is not valid JSON");
    refuse(res, err);
  });

  return { router: r, matches };
}

/** The router to mount at /api/v1. */
export function matchesRouter(deps: MatchDeps, opts: MatchOptions = {}): Router {
  return createMatches(deps, opts).router;
}
