import express, { type Express, type Router } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULES_VERSION, v1Router } from "./api/v1";
import { matchesRouter } from "./matches/router";
import { Auth } from "./auth";
import { House, bettingRouter, dataDir, openHouse } from "./betting";
import { Store } from "./db";
import { decide, getStats, jevConfigured, jevModel } from "./jev";
import { fail } from "./ports";
import type { BotSense } from "../shared/bots/common";
import type { BotKind } from "../shared/types";
import { BOT_KINDS } from "../shared/types";

const here = path.dirname(fileURLToPath(import.meta.url));

export interface AppOptions {
  /** Where the house comes from. Default: the process's one house. Tests pass their own. */
  house?: () => House;
  /** The identity store. Default: `identity.db` beside the house's state file. */
  store?: Store;
  /** Routers mounted under /api/v1 after the core ones (matches, sign-in). Each is given the auth layer. */
  v1?: ((ctx: AppContext) => Router)[];
  /** Routers mounted at the given absolute paths before the JSON body parser (they read the raw body). */
  raw?: { path: string; router: (ctx: AppContext) => Router }[];
}

export interface AppContext {
  auth: Auth;
  store: Store;
  house: () => House;
}

/** The whole HTTP surface as an express app, not yet listening. `server/index.ts` listens; checks boot their own. */
export function createApp(opts: AppOptions = {}): { app: Express; ctx: AppContext } {
  const app = express();
  // Behind a tunnel or a host's proxy the caller's address is in X-Forwarded-For; rate limits key on it.
  if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

  let own: House | undefined;
  const source = opts.house;
  const house = source ? () => (own ??= source()) : openHouse;
  /** Identities, API keys and sessions (server/db.ts). Wallets stay in the house's ledger. */
  const store = opts.store ?? new Store(path.join(dataDir(), "identity.db"));
  const ctx: AppContext = { auth: new Auth(house, store), store, house };

  for (const r of opts.raw ?? []) app.use(r.path, r.router(ctx));
  app.use(express.json({ limit: "256kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, jev: jevConfigured, model: jevModel });
  });

  app.get("/api/stats", (_req, res) => {
    res.json(getStats());
  });

  /** One bot, one moment, one Jev request. Body: { kind, sense: { perception, facts }, build? }. */
  app.post("/api/decide", async (req, res) => {
    const body = req.body as { kind?: BotKind; sense?: BotSense; build?: unknown };
    if (!body?.kind || !BOT_KINDS.includes(body.kind) || !body.sense?.perception || !body.sense?.facts) {
      res.status(400).json({ ok: false, error: "expected { kind, sense: { perception, facts }, build? }" });
      return;
    }
    const result = await decide(body.kind, body.sense, body.build);
    res.status(result.ok ? 200 : (result.status ?? 502)).json(result);
  });

  /** Season betting as it was first served (server/betting.ts). The same house answers /api/v1. */
  app.use("/api/bet", bettingRouter(house));

  /** The public API (docs/api/openapi.yaml). */
  app.use("/api/v1", v1Router(ctx.auth, house));
  for (const make of opts.v1 ?? []) app.use("/api/v1", make(ctx));

  /** Matches people and programs create and drive (server/matches). Season fixtures are answered by v1 above. */
  app.use(
    "/api/v1",
    matchesRouter(
      {
        auth: ctx.auth,
        entryOf: (userId) => house().entryOf(userId)?.build ?? null,
        seasonBuild: (seasonId, botId) => {
          const h = house();
          return seasonId === "current" || seasonId === h.sb.seasonId ? (h.sb.season.entrants.find((e) => e.id === botId)?.build ?? null) : null;
        },
      },
      { rulesVersion: RULES_VERSION },
    ),
  );

  /** The API specification and its browsable reference (docs/api, built by `npm run api:docs`). */
  app.use("/api/docs", express.static(path.resolve(here, "../docs/api"), { index: "index.html" }));

  /** Anything else under /api is a mistake in the caller's path, not a page of the game. */
  app.use("/api", (_req, res) => fail(res, 404, "not_found", "no such route; the reference is at /api/docs/"));

  if (process.env.NODE_ENV === "production") {
    const dist = path.resolve(here, "../dist");
    app.use(express.static(dist));
    app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }

  /** A body that is not JSON, or is too large, is the caller's error and gets the API's envelope. */
  app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    if (err.type === "entity.parse.failed") return fail(res, 400, "bad_request", "the body is not valid JSON");
    if (err.type === "entity.too.large") return fail(res, 413, "too_large", "the body is over 256 kB");
    console.error("[server]", err);
    fail(res, err.status && err.status >= 400 && err.status < 600 ? err.status : 500, "server_error", "the server failed");
  });

  return { app, ctx };
}
