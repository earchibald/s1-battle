import type { Request, Response } from "express";
import { readFileSync } from "node:fs";
import type { BotBuild } from "../shared/build";

/**
 * The seams between the parts of the server. The betting house, the match engine and the Discord integration
 * meet only through these, so each can be built and tested without the others.
 */

/** What an API key may be minted with. `admin` cannot be minted (docs/api: Authentication). */
export type Scope = "account" | "bets" | "bots" | "drive";
export const SCOPES: Scope[] = ["account", "bets", "bots", "drive"];

/** Whoever is behind a request. */
export interface Caller {
  /** `u-` + 12 hex. */
  id: string;
  handle: string;
  /** "all" for a registration token or a signed-in session; a set for an API key. */
  scopes: ReadonlySet<Scope> | "all";
  /** How they proved it. */
  via: "token" | "key" | "session";
}

export function hasScope(c: Caller, scope: Scope): boolean {
  return c.scopes === "all" || c.scopes.has(scope);
}

export interface AuthPort {
  /** The caller behind a request's `Authorization: Bearer ...` header or session cookie, or null. */
  caller(req: Request): Caller | null;
  /** The caller behind a bare credential (socket tickets, tests), or null. */
  callerOf(credential: string): Caller | null;
}

/** What the match engine needs from the rest of the server. */
export interface MatchDeps {
  auth: AuthPort;
  /** The build a user has entered with the house (`bot: { entry: "mine" }`), or null. */
  entryOf(userId: string): BotBuild | null;
  /** A current-season entrant's build by callsign (`bot: { season, bot }`), or null. */
  seasonBuild(seasonId: string, botId: string): BotBuild | null;
}

/** `{ ok: true, ...body }`. */
export function ok(res: Response, body: Record<string, unknown> = {}): void {
  res.json({ ok: true, ...body });
}

/** `{ ok: false, code, error }` with the given status. Every v1 error goes through here. */
export function fail(res: Response, status: number, code: string, error: string, extra: Record<string, unknown> = {}): void {
  res.status(status).json({ ok: false, code, error, ...extra });
}

/**
 * Require a caller with a scope. Answers 401 or 403 itself and returns null when the request may not proceed.
 * `scope` null means any valid credential.
 */
export function need(auth: AuthPort, req: Request, res: Response, scope: Scope | null): Caller | null {
  const c = auth.caller(req);
  if (!c) {
    fail(res, 401, "unauthorized", "send Authorization: Bearer <token or API key>");
    return null;
  }
  if (scope && !hasScope(c, scope)) {
    fail(res, 403, "forbidden", `this key lacks the ${scope} scope`);
    return null;
  }
  return c;
}

/** The simulation build, as replays record it. Bump when anything under src/sim or shared/ changes behaviour. */
export const ENGINE_VERSION: string = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
