import type { Request, Response } from "express";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { House, User } from "./betting";
import type { KeyRow, Store } from "./db";
import { SCOPES, type AuthPort, type Caller, type Scope } from "./ports";

/**
 * One place that answers "who is this request from, and what may they do".
 *
 *   registration token   64 hex, from POST /users. Every scope. Checked against the house's own user list.
 *   API key              "s1_" + 64 hex, from POST /me/keys. Only the scopes it was minted with.
 *   session              "ss_" + 64 hex, issued after a provider sign-in. Every scope. Sent as a bearer
 *                        credential (the Discord Activity) or as the `s1_session` cookie (a browser).
 *   socket ticket        single use, 30 seconds, for opening a WebSocket from a browser.
 *
 * Only sha256 hashes of keys and sessions are stored. `admin` is none of these: it is the X-Admin-Token header
 * checked against BET_ADMIN_TOKEN, as before.
 */

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const KEY = /^s1_[0-9a-f]{64}$/;
const SESSION = /^ss_[0-9a-f]{64}$/;
const TOKEN = /^[0-9a-f]{64}$/;
export const SESSION_COOKIE = "s1_session";
const SESSION_DAYS = 30;
const TICKET_MS = 30_000;
export const MAX_KEYS = 20;

export class Auth implements AuthPort {
  private tickets = new Map<string, { caller: Caller; expiresAt: number }>();
  /** When each key was last written as used, so a busy key costs one write a minute. */
  private touched = new Map<string, number>();

  constructor(
    private house: () => House,
    readonly store: Store,
    private now: () => number = Date.now,
  ) {}

  private asCaller(u: User, scopes: Caller["scopes"], via: Caller["via"]): Caller {
    return { id: u.id, handle: u.handle, scopes, via };
  }

  callerOf(credential: string): Caller | null {
    const now = this.now();
    if (KEY.test(credential)) {
      const k = this.store.keyByHash(hash(credential), now);
      const u = k && this.house().userById(k.userId);
      if (!k || !u) return null;
      if (now - (this.touched.get(k.id) ?? 0) > 60_000) {
        this.touched.set(k.id, now);
        this.store.touchKey(k.id, now);
      }
      return this.asCaller(u, new Set(k.scopes), "key");
    }
    if (SESSION.test(credential)) {
      const s = this.store.session(hash(credential), now);
      const u = s && this.house().userById(s.userId);
      return u ? this.asCaller(u, "all", "session") : null;
    }
    if (TOKEN.test(credential)) {
      const u = this.house().byRegistrationToken(credential);
      return u ? this.asCaller(u, "all", "token") : null;
    }
    return null;
  }

  caller(req: Request): Caller | null {
    const m = (req.get("authorization") ?? "").match(/^Bearer (\S+)$/);
    if (m) return this.callerOf(m[1]);
    const cookie = readCookie(req, SESSION_COOKIE);
    return cookie ? this.callerOf(cookie) : null;
  }

  /* ---- API keys ---- */

  /** Mint a key. Returns the row and the secret, which is never stored and cannot be shown again. */
  mintKey(userId: string, name: string, scopes: Scope[], expiresAt: number | null): { key: KeyRow; secret: string } {
    const secret = `s1_${randomBytes(32).toString("hex")}`;
    const key = this.store.addKey({ id: `k-${randomBytes(3).toString("hex")}`, userId, name, hash: hash(secret), scopes: SCOPES.filter((s) => scopes.includes(s)), createdAt: this.now(), expiresAt });
    return { key, secret };
  }

  keysOf(userId: string): KeyRow[] {
    return this.store.keysOf(userId, this.now());
  }

  revokeKey(userId: string, id: string): boolean {
    return this.store.revokeKey(userId, id, this.now());
  }

  /* ---- sessions ---- */

  /** A new session for a user who has just proved who they are through `via` (a provider name). */
  startSession(userId: string, via: string): { token: string; expiresAt: number } {
    const token = `ss_${randomBytes(32).toString("hex")}`;
    const now = this.now();
    const expiresAt = now + SESSION_DAYS * 86_400_000;
    this.store.sweep(now);
    this.store.addSession(hash(token), userId, via, now, expiresAt);
    return { token, expiresAt };
  }

  endSession(token: string): void {
    if (SESSION.test(token)) this.store.dropSession(hash(token));
  }

  /* ---- socket tickets ---- */

  ticketFor(caller: Caller): { ticket: string; expiresAt: number } {
    const now = this.now();
    for (const [t, v] of this.tickets) if (v.expiresAt <= now) this.tickets.delete(t);
    const ticket = `wt_${randomBytes(24).toString("hex")}`;
    const expiresAt = now + TICKET_MS;
    this.tickets.set(ticket, { caller, expiresAt });
    return { ticket, expiresAt };
  }

  /** Spend a ticket. It works once. */
  redeemTicket(ticket: string): Caller | null {
    const t = this.tickets.get(ticket);
    if (!t) return null;
    this.tickets.delete(ticket);
    return t.expiresAt > this.now() ? t.caller : null;
  }
}

export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/**
 * Set or clear a cookie. Inside Discord the page is a third-party frame, where a browser only keeps a cookie
 * that is `SameSite=None; Secure; Partitioned`; everywhere else `Lax` is the safer default.
 */
export function writeCookie(res: Response, name: string, value: string | null, opts: { maxAgeSeconds?: number; embedded?: boolean; secure?: boolean } = {}): void {
  const parts = [`${name}=${value === null ? "" : encodeURIComponent(value)}`, "Path=/", "HttpOnly"];
  parts.push(`Max-Age=${value === null ? 0 : (opts.maxAgeSeconds ?? SESSION_DAYS * 86_400)}`);
  if (opts.embedded) parts.push("SameSite=None", "Secure", "Partitioned");
  else {
    parts.push("SameSite=Lax");
    if (opts.secure) parts.push("Secure");
  }
  res.append("Set-Cookie", parts.join("; "));
}

/** True when the request carries the admin token. In production the token must be set for anything to pass. */
export function isAdmin(req: Request): boolean {
  const admin = process.env.BET_ADMIN_TOKEN;
  if (!admin) return process.env.NODE_ENV !== "production";
  const sent = Buffer.from(req.get("x-admin-token") ?? "");
  const want = Buffer.from(admin);
  return sent.length === want.length && timingSafeEqual(sent, want);
}
