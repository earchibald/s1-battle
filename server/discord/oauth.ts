import { Router, type Request, type Response } from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { AppContext } from "../app";
import { SESSION_COOKIE, readCookie, writeCookie } from "../auth";
import { limiter } from "../betting";
import { fail, ok } from "../ports";
import { discordStatus, userForDiscord, type DiscordConfig, type DiscordUser } from "./config";

/**
 * Sign in with Discord, two ways, ending in the same place: a house user and a session.
 *
 *   A browser    GET /auth/discord/login sends the person to Discord; Discord sends them back to
 *                /auth/discord/callback with a code; the server swaps the code for the person's identity and
 *                sets the session cookie. Someone already signed in another way gets Discord linked to the
 *                account they have.
 *   An Activity  The page runs inside Discord. The Embedded App SDK's authorize() hands the page a code; the
 *                page posts it to /auth/discord/activity and gets back the session (as a bearer credential,
 *                because cookies are unreliable in Discord's frame) and Discord's access token, which the SDK
 *                needs for authenticate().
 *
 * The client secret never leaves the server. Only `identify` is requested: the server learns a Discord id and
 * a display name, nothing else, and keeps no Discord token.
 */

const STATE_COOKIE = "s1_oauth";
const safeReturn = (v: unknown) => (typeof v === "string" && /^\/(?!\/)[\x21-\x7e]*$/.test(v) && v.length < 200 ? v : "/");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function discordAuthRouter(ctx: AppContext, cfg: DiscordConfig): Router {
  const r = Router();
  const status = discordStatus(cfg);
  const exchangeLimit = limiter(10, 0.2);

  /** The address this server is reached at, as the person's browser sees it. */
  const origin = (req: Request) => cfg.publicUrl || `${req.protocol}://${req.get("host")}`;
  const callbackUrl = (req: Request) => `${origin(req)}/api/v1/auth/discord/callback`;

  /** Swap an authorization code for the Discord user it stands for. Returns a sentence when it cannot. */
  async function identify(code: string, redirectUri: string | null): Promise<{ user: DiscordUser; accessToken: string } | string> {
    const form = new URLSearchParams({ client_id: cfg.appId, client_secret: cfg.clientSecret, grant_type: "authorization_code", code });
    if (redirectUri) form.set("redirect_uri", redirectUri);
    try {
      const t = await fetch(`${cfg.api}/oauth2/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(10_000) });
      const token = (await t.json().catch(() => ({}))) as { access_token?: string };
      if (!t.ok || typeof token.access_token !== "string") return "Discord did not accept the sign-in code";
      const u = await fetch(`${cfg.api}/users/@me`, { headers: { authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10_000) });
      if (!u.ok) return "Discord did not say who signed in";
      return { user: (await u.json()) as DiscordUser, accessToken: token.access_token };
    } catch {
      return "Discord could not be reached";
    }
  }

  r.get("/auth/providers", (_req, res) => ok(res, { discord: { enabled: status.signIn, clientId: status.signIn ? cfg.appId : null } }));

  r.get("/auth/discord/login", (req, res) => {
    if (!status.signIn) return fail(res, 503, "not_configured", "Discord sign-in is not set up on this server");
    const state = randomBytes(16).toString("hex");
    const back = safeReturn(req.query.return);
    writeCookie(res, STATE_COOKIE, `${state}|${back}`, { maxAgeSeconds: 600, secure: req.protocol === "https" });
    const q = new URLSearchParams({ client_id: cfg.appId, response_type: "code", scope: "identify", redirect_uri: callbackUrl(req), state, prompt: "none" });
    res.redirect(`${cfg.authorizeUrl}?${q}`);
  });

  r.get("/auth/discord/callback", async (req, res) => {
    if (!status.signIn) return fail(res, 503, "not_configured", "Discord sign-in is not set up on this server");
    const [state, back = "/"] = (readCookie(req, STATE_COOKIE) ?? "").split("|");
    writeCookie(res, STATE_COOKIE, null);
    const done = (error?: string) => res.redirect(`${origin(req)}${safeReturn(back)}${error ? `${back.includes("?") ? "&" : "?"}auth_error=${encodeURIComponent(error)}` : ""}`);
    // The state cookie ties the answer to the browser that asked, so a code cannot be planted on someone else.
    if (!state || typeof req.query.state !== "string" || !same(state, req.query.state)) return done("the sign-in did not start in this browser; try again");
    if (typeof req.query.code !== "string") return done(typeof req.query.error === "string" ? "sign-in was cancelled" : "Discord sent no code");
    if (!exchangeLimit(req.ip ?? "?")) return done("too many sign-ins from this address; wait a moment");
    const who = await identify(req.query.code, callbackUrl(req));
    if (typeof who === "string") return done(who);
    const already = ctx.auth.caller(req);
    const user = userForDiscord(ctx, who.user, already && already.via !== "key" ? already.id : undefined);
    if (typeof user === "string") return done(user);
    const session = ctx.auth.startSession(user.id, "discord");
    writeCookie(res, SESSION_COOKIE, session.token, { secure: req.protocol === "https" });
    done();
  });

  r.post("/auth/discord/activity", async (req: Request, res: Response) => {
    if (!status.signIn) return fail(res, 503, "not_configured", "Discord sign-in is not set up on this server");
    const code = (req.body as { code?: unknown })?.code;
    if (typeof code !== "string" || !code || code.length > 200) return fail(res, 400, "bad_request", "expected { code } from the Embedded App SDK's authorize()");
    if (!exchangeLimit(req.ip ?? "?")) {
      res.set("Retry-After", "5");
      return fail(res, 429, "rate_limited", "slow down");
    }
    const who = await identify(code, null);
    if (typeof who === "string") return fail(res, 401, "unauthorized", who);
    const user = userForDiscord(ctx, who.user);
    if (typeof user === "string") return fail(res, 409, "conflict", user);
    const session = ctx.auth.startSession(user.id, "discord-activity");
    // Best effort for requests the page cannot put a header on (images, the first socket).
    writeCookie(res, SESSION_COOKIE, session.token, { embedded: true });
    ok(res, {
      session: session.token,
      expiresAt: session.expiresAt,
      access_token: who.accessToken,
      user: { userId: user.id, handle: user.handle, balance: ctx.house().book.balance(user.id) },
      discord: { id: who.user.id, username: who.user.username, name: who.user.global_name ?? who.user.username },
    });
  });

  r.post("/auth/logout", (req, res) => {
    const bearer = (req.get("authorization") ?? "").match(/^Bearer (\S+)$/)?.[1];
    for (const t of [bearer, readCookie(req, SESSION_COOKIE)]) if (t) ctx.auth.endSession(t);
    // A partitioned cookie is a different cookie from the plain one, so both are cleared.
    writeCookie(res, SESSION_COOKIE, null);
    writeCookie(res, SESSION_COOKIE, null, { embedded: true });
    ok(res);
  });

  return r;
}
