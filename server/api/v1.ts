import { Router, type Request, type Response } from "express";
import { createHash, randomBytes } from "node:crypto";
import { stockBuild, STOCK_ORDER } from "../../shared/bots/index";
import { BUDGET, LEVEL_COST, MAX_LEVEL, PART_INFO, PART_KEYS, STYLE_KEYS, SUBJECTS, TARGET_SELS, TECHNIQUES, WEAPONS, costOf, derive, normalizeBuild, validateBuild, type BotBuild } from "../../shared/build";
import { PRIZES } from "../../src/account/prizes";
import { DEFAULT_LIMITS, MIN_PRICE, type Bet, type Market, type MarketStatus } from "../../src/betting/book";
import { simulateNext } from "../../src/season/runner";
import { DIRECT_FINALISTS, LAST_CHANCE_CUT, LEAGUE_SIZE, LEAGUE_WEEKS, POINTS, SEASON_MATCHES, createSeason, isComplete, recordFor, seasonPhase, standings, type Fixture, type Origin, type SeasonState } from "../../src/season/season";
import { ARENA } from "../../src/sim/arena";
import { Auth, MAX_KEYS, isAdmin } from "../auth";
import { HOUSE_RULES, limiter, openHouse, type House } from "../betting";
import { builtinReplay } from "../matches/replay";
import { DEFAULT_LIMITS as MATCH_LIMITS } from "../matches/store";
import type { MatchResult, Replay } from "../matches/types";
import { ENGINE_VERSION, SCOPES, fail, need, ok, type Scope } from "../ports";

/**
 * The public API, version 1 (docs/api/openapi.yaml): accounts, API keys, seasons, design and betting. It is a
 * second face on the same house the older /api/bet routes use, so the two can never disagree about a wallet
 * or a market. Matches are a separate router (server/matches), mounted beside this one.
 *
 * Every error is `{ ok: false, code, error }`. Bet rejections keep the book's own shape (`message`, with
 * `price` or `maxStake` where that helps), as the spec says.
 */

/** Limits on driven matches, published in /rules: the match engine's own numbers (server/matches/store.ts). */
export const DRIVE_LIMITS = {
  maxConcurrentMatches: MATCH_LIMITS.maxConcurrent,
  maxInputsPerSecond: 120,
  lobbyTimeoutSeconds: MATCH_LIMITS.lobbyMs / 1000,
  lockstepIdleSeconds: MATCH_LIMITS.idleMs / 1000,
  lockstepTicksPerSecond: MATCH_LIMITS.ticksPerSecond,
  maxForksPerMatch: MATCH_LIMITS.maxForks,
};

/** `?limit=&cursor=` in, a slice and the next cursor out. The cursor is an offset, opaque to clients. */
function page<T>(req: Request, items: T[], dflt = 50, max = 200): { items: T[]; nextCursor: string | null } {
  const limit = Math.min(max, Math.max(1, Math.floor(Number(req.query.limit)) || dflt));
  const from = Math.max(0, Math.floor(Number(req.query.cursor)) || 0);
  const next = from + limit;
  return { items: items.slice(from, next), nextCursor: next < items.length ? String(next) : null };
}

/** A repeated query parameter as a list (`?id=a&id=b`), or null when absent. */
function many(v: unknown): string[] | null {
  if (v === undefined) return null;
  return (Array.isArray(v) ? v : [v]).map(String);
}

/** The static half of the rules catalog. It changes only when the code does, so it is built once. */
function rulesBody() {
  const body = {
    engineVersion: ENGINE_VERSION,
    tickRate: 60,
    design: {
      budget: BUDGET,
      maxLevel: MAX_LEVEL,
      levelCost: [...LEVEL_COST],
      parts: PART_KEYS.map((key) => ({ key, ...PART_INFO[key] })),
      weapons: STOCK_ORDER.map((k) => WEAPONS[k]),
      techniques: TECHNIQUES,
      subjects: SUBJECTS,
      targetSelectors: TARGET_SELS.map((t) => t.key),
      styleKeys: [...STYLE_KEYS],
    },
    arena: ARENA,
    season: { leagueSize: LEAGUE_SIZE, leagueWeeks: LEAGUE_WEEKS, matches: SEASON_MATCHES, directFinalists: DIRECT_FINALISTS, lastChanceCut: LAST_CHANCE_CUT, points: POINTS },
    prizes: PRIZES,
    betting: { startGrant: HOUSE_RULES.startGrant, seasonStipend: HOUSE_RULES.seasonStipend, minPrice: MIN_PRICE, limits: DEFAULT_LIMITS },
    drive: DRIVE_LIMITS,
  };
  const rulesVersion = createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 12);
  return { rulesVersion, ...body };
}
const RULES = rulesBody();
/** Changes whenever any published constant does. Replays are stamped with it. */
export const RULES_VERSION = RULES.rulesVersion;

/** Where a bot comes from (`BotSource` in the spec), turned into a build, or a sentence saying why not. */
export function resolveBot(house: House, src: unknown, userId: string | null, id: string): BotBuild | string {
  const s = (src && typeof src === "object" ? src : null) as Record<string, unknown> | null;
  if (!s) return "a bot is one of { stock }, { entry: \"mine\" }, { season, bot } or { build }";
  if (typeof s.stock === "string") {
    if (!(STOCK_ORDER as string[]).includes(s.stock)) return `unknown weapon system "${s.stock.slice(0, 24)}"`;
    return stockBuild(s.stock as BotBuild["kind"]);
  }
  if (s.entry !== undefined) {
    if (s.entry !== "mine") return "entry must be \"mine\"";
    const e = userId ? house.entryOf(userId) : undefined;
    return e ? e.build : "you have not entered a bot";
  }
  if (typeof s.season === "string" && typeof s.bot === "string") {
    if (s.season !== "current" && s.season !== house.sb.seasonId) return "only the season in play keeps its builds";
    const e = house.sb.season.entrants.find((x) => x.id === s.bot);
    return e ? e.build : `no bot called ${String(s.bot).slice(0, 24)} in ${house.sb.seasonId}`;
  }
  if (s.build !== undefined) {
    const checked = checkBuild(s.build, id);
    if (typeof checked === "string") return checked;
    const errors = checked.problems.filter((p) => p.level === "error");
    return errors.length ? errors[0].text : checked.build;
  }
  return "a bot is one of { stock }, { entry: \"mine\" }, { season, bot } or { build }";
}

/** Normalise a submitted build exactly as entry does and say what is wrong with it. */
function checkBuild(raw: unknown, id: string) {
  const r = (raw && typeof raw === "object" ? raw : null) as Partial<BotBuild> | null;
  if (!r || typeof r.name !== "string" || typeof r.kind !== "string") return "expected { build } with at least a name and a kind";
  const build = normalizeBuild({ ...r, name: r.name.trim().toUpperCase() }, stockBuild, id);
  if (build.kind !== r.kind) return `unknown weapon system "${String(r.kind).slice(0, 24)}"`;
  return { build, cost: costOf(build), derived: derive(build), problems: validateBuild(build) };
}

export function v1Router(auth: Auth, house: () => House = openHouse): Router {
  const r = Router();
  const rules = RULES;
  const etag = `"${rules.rulesVersion}"`;
  const regLimit = limiter(5, 0.05);
  const betLimit = limiter(20, 2);
  const botLimit = limiter(20, 0.2);
  const simLimit = limiter(10, 0.2);

  const limited = (res: Response, perSecond: number) => {
    res.set("Retry-After", String(Math.ceil(1 / perSecond)));
    fail(res, 429, "rate_limited", "slow down");
  };

  /** The season a path names, or an answer already sent. Only the season in play is kept in full. */
  const seasonOf = (req: Request, res: Response): House | null => {
    const h = house();
    const id = req.params.seasonId;
    if (id === "current" || id === h.sb.seasonId) return h;
    if (h.past.some((p) => p.seasonId === id)) fail(res, 404, "not_found", `${id} has finished; only its summary is kept (GET /seasons)`);
    else fail(res, 404, "not_found", "no such season");
    return null;
  };

  const entrantView = (h: House, withBuild: boolean) =>
    h.sb.season.entrants.map((e) => ({ id: e.id, kind: e.build.kind, tagline: e.build.tagline, origin: e.origin, designer: e.owner?.name ?? null, ...(withBuild ? { build: e.build } : {}) }));

  const fixtureView = (h: House, f: Fixture) => {
    const record = recordFor(h.sb.season, f.id) ?? null;
    return {
      id: f.id,
      stage: f.stage,
      week: f.week,
      label: f.label,
      bots: f.bots,
      locked: !!record || h.sb.isLocked(f.id),
      record,
      fairness: h.sb.fairness().find((x) => x.fixtureId === f.id) ?? null,
      matchId: record ? `${h.sb.seasonId}.${f.id}` : null,
    };
  };

  const seasonMarkets = (h: House): Market[] => [...h.book.markets.values()].filter((m) => m.id.startsWith(`${h.sb.seasonId}/`));

  /* ---- meta ---- */

  r.get("/health", (_req, res) => ok(res, { jev: false, model: "", engineVersion: ENGINE_VERSION }));

  r.get("/rules", (req, res) => {
    res.set("ETag", etag);
    res.set("Cache-Control", "public, max-age=60");
    if (req.get("if-none-match") === etag) return void res.status(304).end();
    ok(res, rules);
  });

  r.get("/time", (_req, res) => void res.json({ serverTime: Date.now(), tickRate: 60 }));

  /* ---- account ---- */

  r.post("/users", (req, res) => {
    if (!regLimit(req.ip ?? "?")) return limited(res, 0.05);
    const out = house().register((req.body as { handle?: string })?.handle ?? "");
    if (typeof out === "string") return fail(res, 400, "bad_request", out);
    ok(res, { userId: out.user.id, handle: out.user.handle, token: out.token, balance: house().book.balance(out.user.id) });
  });

  r.get("/me", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    const h = house();
    const e = h.entryOf(c.id);
    ok(res, {
      userId: c.id,
      handle: c.handle,
      balance: h.book.balance(c.id),
      bot: e ? h.entryView(e) : null,
      bets: h.book.betsOf(c.id).slice(-200),
      identities: auth.store.identitiesOf(c.id).map((i) => ({ provider: i.provider, name: i.name })),
    });
  });

  r.get("/me/wallet", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    const h = house();
    const account = `user:${c.id}`;
    const rows: { seq: number; t: number; kind: string; ref: string; delta: number }[] = [];
    for (const e of h.book.ledger.entries) for (const l of e.legs) if (l.account === account) rows.push({ seq: e.seq, t: e.t, kind: e.kind, ref: e.ref, delta: l.delta });
    ok(res, { balance: h.book.balance(c.id), ...page(req, rows.reverse()) });
  });

  r.get("/me/keys", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    ok(res, { items: auth.keysOf(c.id).map(({ userId: _u, ...k }) => k) });
  });

  r.post("/me/keys", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    if (c.via === "key") return fail(res, 403, "forbidden", "an API key cannot mint keys; use your registration token or sign in");
    const b = (req.body ?? {}) as { name?: unknown; scopes?: unknown; expiresAt?: unknown };
    if (typeof b.name !== "string" || !b.name.trim() || b.name.length > 40) return fail(res, 400, "bad_request", "name must be 1 to 40 characters");
    const scopes = Array.isArray(b.scopes) ? [...new Set(b.scopes as unknown[])] : [];
    if (!scopes.length || scopes.some((s) => !(SCOPES as unknown[]).includes(s))) return fail(res, 400, "bad_request", `scopes must be one or more of ${SCOPES.join(", ")}`);
    const expiresAt = b.expiresAt === undefined || b.expiresAt === null ? null : Number(b.expiresAt);
    if (expiresAt !== null && (!Number.isInteger(expiresAt) || expiresAt <= Date.now())) return fail(res, 400, "bad_request", "expiresAt must be a time in the future, in milliseconds since 1970");
    if (auth.keysOf(c.id).length >= MAX_KEYS) return fail(res, 409, "too_many_keys", `you already hold ${MAX_KEYS} keys; revoke one first`);
    const { key, secret } = auth.mintKey(c.id, b.name.trim(), scopes as Scope[], expiresAt);
    const { userId: _u, ...view } = key;
    ok(res, { key: view, secret });
  });

  r.delete("/me/keys/:keyId", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    if (c.via === "key") return fail(res, 403, "forbidden", "an API key cannot revoke keys; use your registration token or sign in");
    if (!auth.revokeKey(c.id, req.params.keyId)) return fail(res, 404, "not_found", "no such key");
    ok(res);
  });

  r.post("/ws-tickets", (req, res) => {
    const c = need(auth, req, res, null);
    if (!c) return;
    ok(res, auth.ticketFor(c));
  });

  /* ---- seasons ---- */

  r.get("/seasons", (req, res) => {
    const h = house();
    ok(res, page(req, [h.summary(), ...h.past.slice().reverse()]));
  });

  r.post("/seasons/simulate", (req, res) => {
    const c = need(auth, req, res, "drive");
    if (!c) return;
    if (!simLimit(c.id)) return limited(res, 0.2);
    const b = (req.body ?? {}) as { entrants?: unknown; seed?: unknown; brain?: unknown };
    if (!Array.isArray(b.entrants) || b.entrants.length !== LEAGUE_SIZE) return fail(res, 400, "bad_request", `entrants must list exactly ${LEAGUE_SIZE} bots`);
    if (b.brain !== undefined && b.brain !== "rules") return fail(res, 400, "bad_request", b.brain === "jev" ? "Jev is retired from the API; seasons simulate on rules" : "seasons simulate on the rules brain only for now");
    const seed = b.seed === undefined ? randomBytes(4).readUInt32BE(0) % 1_000_000 : Number(b.seed);
    if (!Number.isInteger(seed) || seed < 0 || seed > 999_999) return fail(res, 400, "bad_request", "seed must be a whole number from 0 to 999999");
    const h = house();
    const entrants: { build: BotBuild; origin: Origin; mine: boolean }[] = [];
    for (let i = 0; i < b.entrants.length; i++) {
      const build = resolveBot(h, b.entrants[i], c.id, `sim-${i}`);
      if (typeof build === "string") return fail(res, 400, "bad_request", `entrant ${i}: ${build}`);
      entrants.push({ build, origin: "library", mine: false });
    }
    if (new Set(entrants.map((e) => e.build.name)).size !== entrants.length) return fail(res, 400, "bad_request", "every bot in a season needs its own callsign");
    let s: SeasonState = createSeason(entrants, seed, Date.now());
    while (!isComplete(s)) s = simulateNext(s);
    ok(res, { season: s });
  });

  r.get("/seasons/:seasonId", (req, res) => {
    const h = seasonOf(req, res);
    if (!h) return;
    const u = auth.caller(req);
    const sb = h.sb;
    const live = seasonMarkets(h);
    ok(res, {
      seasonId: sb.seasonId,
      phase: seasonPhase(sb.season),
      champion: sb.season.champion,
      table: standings(sb.season),
      entrants: entrantView(h, false),
      pricing: h.pricing,
      nextMatchAt: h.nextMatchAt,
      round: sb.round().map((f) => ({ id: f.id, label: f.label, bots: f.bots, locked: sb.isLocked(f.id) })),
      fairness: sb.fairness(),
      markets: live.filter((m) => m.status === "open" || m.status === "suspended").map((m) => h.marketView(m, u?.id)),
      settled: live.filter((m) => m.status === "settled" || m.status === "void").length,
    });
  });

  r.get("/seasons/:seasonId/standings", (req, res) => {
    const h = seasonOf(req, res);
    if (h) ok(res, { seasonId: h.sb.seasonId, standings: standings(h.sb.season) });
  });

  r.get("/seasons/:seasonId/entrants", (req, res) => {
    const h = seasonOf(req, res);
    if (h) ok(res, { seasonId: h.sb.seasonId, entrants: entrantView(h, true) });
  });

  r.get("/seasons/:seasonId/fixtures", (req, res) => {
    const h = seasonOf(req, res);
    if (!h) return;
    let list = h.sb.season.fixtures.map((f) => fixtureView(h, f));
    if (typeof req.query.stage === "string") list = list.filter((f) => f.stage === req.query.stage);
    if (req.query.played === "true" || req.query.played === "false") list = list.filter((f) => !!f.record === (req.query.played === "true"));
    ok(res, { seasonId: h.sb.seasonId, fixtures: list });
  });

  r.get("/seasons/:seasonId/fixtures/:fixtureId", (req, res) => {
    const h = seasonOf(req, res);
    if (!h) return;
    const f = h.sb.season.fixtures.find((x) => x.id === req.params.fixtureId);
    if (!f) return fail(res, 404, "not_found", "no such fixture (the Last Chance and the Grand Final appear once their line-ups are known)");
    ok(res, { fixture: fixtureView(h, f) });
  });

  r.get("/seasons/:seasonId/fairness", (req, res) => {
    const h = seasonOf(req, res);
    if (h) ok(res, { seasonId: h.sb.seasonId, fairness: h.sb.fairness() });
  });

  /* ---- season fixtures as matches ---- */

  /**
   * A played fixture is a match of rule-tree brains from the seed the house revealed and the builds frozen at
   * season start, so anyone can run it again. `GET /matches/s12.w1a` and its `/replay` are answered here by
   * doing exactly that; ids of created matches (`m-…`) fall through to the match router. Replays are worked
   * out once per fixture and kept for the season.
   */
  const fixtureRuns = new Map<string, { replay: Replay; result: MatchResult }>();
  const fixtureRun = (req: Request, res: Response): { h: House; fx: Fixture; run: { replay: Replay; result: MatchResult } } | null => {
    const key = String(req.params.matchId);
    const [seasonId, fixtureId] = key.split(".");
    const h = house();
    if (seasonId !== h.sb.seasonId) {
      fail(res, 404, "not_found", h.past.some((p) => p.seasonId === seasonId) ? `${seasonId} has finished; its builds are no longer kept, so its matches cannot be replayed` : "no such match");
      return null;
    }
    const fx = h.sb.season.fixtures.find((f) => f.id === fixtureId);
    if (!fx) return fail(res, 404, "not_found", "no such match"), null;
    if (!recordFor(h.sb.season, fx.id)) return fail(res, 409, "wrong_phase", "that fixture has not been played yet"), null;
    if (!fixtureRuns.has(key)) {
      for (const k of fixtureRuns.keys()) if (!k.startsWith(`${h.sb.seasonId}.`)) fixtureRuns.delete(k);
      fixtureRuns.set(key, builtinReplay(key, fx.seed, fx.bots.map((id) => h.sb.season.entrants.find((e) => e.id === id)!.build), RULES_VERSION));
    }
    return { h, fx, run: fixtureRuns.get(key)! };
  };
  const SEASON_MATCH = /^s[1-9][0-9]*\.[a-z0-9]+$/;

  r.get("/matches/:matchId", (req, res, next) => {
    if (!SEASON_MATCH.test(req.params.matchId)) return next();
    const x = fixtureRun(req, res);
    if (!x) return;
    ok(res, {
      match: {
        id: req.params.matchId,
        kind: "season",
        phase: "ended",
        tick: x.run.replay.ticks,
        seed: x.fx.seed,
        clock: { mode: "lockstep" },
        seats: x.run.replay.seats.map((s) => ({ seat: s.seat, botId: s.build.name, kind: s.build.kind, controller: s.controller, holder: null, connected: true, ready: true })),
        createdAt: x.h.sb.season.startedAt,
        createdBy: null,
        forkOf: null,
        engineVersion: ENGINE_VERSION,
        bettable: true,
        result: x.run.result,
      },
    });
  });

  r.get("/matches/:matchId/replay", (req, res, next) => {
    if (!SEASON_MATCH.test(req.params.matchId)) return next();
    const x = fixtureRun(req, res);
    if (x) ok(res, { replay: x.run.replay });
  });

  /* ---- design ---- */

  r.get("/builds/stock", (_req, res) => ok(res, { builds: STOCK_ORDER.map((k) => stockBuild(k)) }));

  r.post("/builds/check", (req, res) => {
    const out = checkBuild((req.body as { build?: unknown })?.build, "check");
    if (typeof out === "string") return fail(res, 400, "bad_request", out);
    ok(res, { legal: !out.problems.some((p) => p.level === "error"), ...out });
  });

  r.get("/me/bot", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    const e = house().entryOf(c.id);
    ok(res, { bot: e ? house().entryView(e) : null });
  });

  r.put("/me/bot", (req, res) => {
    const c = need(auth, req, res, "bots");
    if (!c) return;
    if (!botLimit(c.id)) return limited(res, 0.2);
    const h = house();
    const out = h.submit(h.userById(c.id)!, (req.body as { build?: unknown })?.build);
    if (Array.isArray(out)) return fail(res, 400, "bad_request", out[0], { problems: out });
    ok(res, { bot: h.entryView(out) });
  });

  r.delete("/me/bot", (req, res) => {
    const c = need(auth, req, res, "bots");
    if (!c) return;
    const h = house();
    ok(res, { withdrawn: h.withdraw(h.userById(c.id)!) });
  });

  /* ---- betting ---- */

  r.get("/markets", (req, res) => {
    const h = house();
    const u = auth.caller(req);
    const ids = many(req.query.id);
    const statuses = (many(req.query.status) ?? ["open", "suspended"]) as MarketStatus[];
    const q = req.query;
    if (typeof q.seasonId === "string" && q.seasonId !== h.sb.seasonId) return ok(res, { markets: [] });
    const list = seasonMarkets(h).filter(
      (m) =>
        (ids ? ids.includes(m.id) : statuses.includes(m.status)) &&
        (typeof q.fixtureId !== "string" || m.fixtureId === q.fixtureId) &&
        (typeof q.scope !== "string" || m.scope === q.scope) &&
        (typeof q.kind !== "string" || m.kind === q.kind),
    );
    ok(res, { markets: list.map((m) => h.marketView(m, u?.id)) });
  });

  r.post("/bets", (req, res) => {
    const c = auth.caller(req);
    // A missing credential or scope is answered like anywhere else (`error`). Rejections by the book, and the
    // rate limit that stands in front of it, keep the book's shape (`message`).
    if (!c) return fail(res, 401, "unauthorized", "send Authorization: Bearer <token or API key>");
    if (c.scopes !== "all" && !c.scopes.has("bets")) return fail(res, 403, "forbidden", "this key lacks the bets scope");
    if (!betLimit(c.id)) {
      res.set("Retry-After", "1");
      return void res.status(429).json({ ok: false, code: "rate_limited", message: "slow down" });
    }
    const h = house();
    const b = (req.body ?? {}) as Record<string, unknown>;
    const result = h.book.placeBet({ userId: c.id, key: b.key as string, marketId: b.marketId as string, selectionId: b.selectionId as string, stake: b.stake as number, minPrice: b.minPrice as number | undefined });
    if (result.ok && !result.duplicate) h.save();
    res.status(result.ok ? 200 : result.code === "bad_request" ? 400 : 409).json(result.ok ? { ...result, balance: h.book.balance(c.id) } : result);
  });

  r.get("/bets", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    let list: Bet[] = house().book.betsOf(c.id).slice().reverse();
    if (typeof req.query.status === "string") list = list.filter((b) => b.status === req.query.status);
    if (typeof req.query.marketId === "string") list = list.filter((b) => b.marketId === req.query.marketId);
    ok(res, page(req, list));
  });

  r.get("/bets/:betId", (req, res) => {
    const c = need(auth, req, res, "account");
    if (!c) return;
    const bet = house().book.bet(req.params.betId);
    // Someone else's bet is answered exactly like a bet that does not exist.
    if (!bet || bet.userId !== c.id) return fail(res, 404, "not_found", "no such bet");
    ok(res, { bet });
  });

  r.get("/leaderboard", (_req, res) => {
    const h = house();
    ok(res, { board: h.users.map((u) => ({ handle: u.handle, balance: h.book.balance(u.id), bets: h.book.betsOf(u.id).length })).sort((a, b) => b.balance - a.balance) });
  });

  r.get("/audit", (_req, res) => {
    const h = house();
    const violations = h.sb.verify();
    res.json({ ok: violations.length === 0, violations, ledgerHead: h.book.ledger.head, ledgerEntries: h.book.ledger.entries.length, bets: h.book.bets.length, houseBalance: h.book.houseBalance });
  });

  /* ---- admin ---- */

  const admin = (req: Request, res: Response): boolean => {
    if (isAdmin(req)) return true;
    fail(res, 403, "forbidden", process.env.BET_ADMIN_TOKEN ? "bad admin token" : "set BET_ADMIN_TOKEN on the server to drive the season in production");
    return false;
  };
  const clock = (h: House) => ({ matchEverySeconds: h.matchEvery, seasonGapSeconds: h.seasonGap, nextMatchAt: h.nextMatchAt });

  r.post("/admin/season/advance", async (req, res) => {
    if (!admin(req, res)) return;
    try {
      const h = house();
      const out = await h.advance();
      if (req.query.wait) await h.idle();
      ok(res, { ...out });
    } catch (e) {
      fail(res, 500, "server_error", (e as Error).message);
    }
  });

  r.get("/admin/season/clock", (req, res) => {
    if (admin(req, res)) ok(res, clock(house()));
  });

  r.put("/admin/season/clock", (req, res) => {
    if (!admin(req, res)) return;
    const b = (req.body ?? {}) as { matchEverySeconds?: unknown; seasonGapSeconds?: unknown };
    const every = Number(b.matchEverySeconds);
    const gap = b.seasonGapSeconds === undefined ? 0 : Number(b.seasonGapSeconds);
    if (!Number.isFinite(every) || every < 0 || !Number.isFinite(gap) || gap < 0) return fail(res, 400, "bad_request", "matchEverySeconds and seasonGapSeconds must be numbers of seconds, 0 or more");
    // Anything faster than a pricing run would only queue matches behind their own markets.
    if (every > 0 && every < 5) return fail(res, 400, "bad_request", "matchEverySeconds must be 0 (stopped) or at least 5");
    const h = house();
    h.schedule(every, gap);
    ok(res, clock(h));
  });

  return r;
}
