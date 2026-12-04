/**
 * End-to-end check of the public API, version 1 (server/api/v1.ts, server/auth.ts, server/db.ts) over real
 * HTTP, on a throwaway data directory: the read side, registration, API keys and their scopes, sessions,
 * socket tickets, design checks, bets, the wallet, the admin routes, and that /api/v1 and the older /api/bet
 * routes are two faces of one house.
 *
 *   npx tsx scripts/api-check.ts        (about fifteen seconds)
 *
 * The house's own behaviour is scripts/house-check.ts; matches are scripts/match-check.ts.
 */
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { stockBuild, STOCK_ORDER } from "../shared/bots/index";

const dir = mkdtempSync(path.join(tmpdir(), "s1-api-"));
process.env.BET_DATA_DIR = dir;
process.env.BET_POOL = "24";
process.env.BET_ROLLOUTS = "160";
delete process.env.BET_MATCH_EVERY;
delete process.env.BET_ADMIN_TOKEN;
delete process.env.NODE_ENV;
const { createApp } = await import("../server/app");
const { House } = await import("../server/betting");
const { Store } = await import("../server/db");
const { SESSION_COOKIE } = await import("../server/auth");
const { resimulate } = await import("../server/matches/replay");

let failed = 0;
let checks = 0;
function ok(cond: unknown, what: string) {
  checks++;
  if (!cond) {
    failed++;
    console.error(`  FAIL: ${what}`);
  }
}
async function group(name: string, fn: () => Promise<void>) {
  const t = performance.now();
  const before = failed;
  await fn();
  console.log(`${failed === before ? "PASS" : "FAIL"}  ${name}  (${Math.round(performance.now() - t)} ms)`);
}

type Json = Record<string, any>;
const { app, ctx } = createApp({ house: () => new House(), store: new Store(":memory:") });
const server = app.listen(0);
await new Promise((go) => server.once("listening", go));
const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
async function call(method: string, p: string, body?: unknown, cred?: string, headers: Record<string, string> = {}) {
  const res = await fetch(root + (p.startsWith("/api") ? p : `/api/v1${p}`), {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(cred ? { authorization: `Bearer ${cred}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json: Json = {};
  try {
    json = text ? (JSON.parse(text) as Json) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json, headers: res.headers };
}
const get = (p: string, cred?: string, headers?: Record<string, string>) => call("GET", p, undefined, cred, headers);
const sleep = (ms: number) => new Promise((go) => setTimeout(go, ms));
/** Wait for the round's markets to be priced and open. */
async function priced(): Promise<Json> {
  for (;;) {
    const s = (await get("/seasons/current")).body;
    if (!s.pricing && s.markets.length) return s;
    await sleep(40);
  }
}
const isErr = (r: { status: number; body: Json }, status: number, code: string) => r.status === status && r.body.ok === false && r.body.code === code && typeof r.body.error === "string";

let ann = "";
let bob = "";
let annId = "";

await group("meta and the envelope", async () => {
  const h = await get("/health");
  ok(h.status === 200 && h.body.ok === true && h.body.jev === false && typeof h.body.engineVersion === "string", "health reports the engine version and no Jev");
  const rules = await get("/rules");
  const b = rules.body;
  ok(b.ok && b.tickRate === 60 && b.design.budget === 60 && b.design.weapons.length === 7 && b.design.parts.length === 10, "rules carry the design catalog");
  ok(b.arena.half === 10 && b.arena.starts.length === 4 && b.season.leagueSize === 8 && b.betting.startGrant === 1000 && b.betting.limits.match.maxStake === 100, "rules carry arena, season and betting constants");
  ok(b.drive.maxConcurrentMatches === 4 && typeof b.rulesVersion === "string", "rules carry the drive limits and a version");
  const etag = rules.headers.get("etag")!;
  ok(!!etag && (await get("/rules", undefined, { "if-none-match": etag })).status === 304, "rules revalidate with If-None-Match");
  const t = (await get("/time")).body;
  ok(Math.abs(t.serverTime - Date.now()) < 2000 && t.tickRate === 60, "time");
  ok(isErr(await get("/nope"), 404, "not_found"), "an unknown route answers in the envelope");
  ok(isErr(await call("POST", "/users", "{not json"), 400, "bad_request"), "a body that is not JSON answers in the envelope");
});

await group("registration and the profile", async () => {
  const a = await call("POST", "/users", { handle: "ann" });
  ok(a.status === 200 && /^u-[0-9a-f]{12}$/.test(a.body.userId) && /^[0-9a-f]{64}$/.test(a.body.token) && a.body.balance === 1000, "register returns id, token and the starting grant");
  ann = a.body.token;
  annId = a.body.userId;
  bob = (await call("POST", "/users", { handle: "bob" })).body.token;
  ok(isErr(await call("POST", "/users", { handle: "x" }), 400, "bad_request"), "a malformed handle is refused");
  ok(isErr(await call("POST", "/users", { handle: "ANN" }), 400, "bad_request"), "a taken handle is refused");
  const me = await get("/me", ann);
  ok(me.body.ok && me.body.handle === "ann" && me.body.balance === 1000 && me.body.bot === null && Array.isArray(me.body.bets) && me.body.identities.length === 0, "the profile");
  ok(isErr(await get("/me"), 401, "unauthorized") && isErr(await get("/me", "f".repeat(64)), 401, "unauthorized"), "no credential, or a wrong one, is 401");
  const w = (await get("/me/wallet", ann)).body;
  ok(w.balance === 1000 && w.items.length === 1 && w.items[0].kind === "grant" && w.items[0].delta === 1000 && w.nextCursor === null, "the wallet shows the grant");
});

let betsKey = "";
let driveKey = "";
await group("API keys and scopes", async () => {
  const made = await call("POST", "/me/keys", { name: "betting bot", scopes: ["bets", "account"] }, ann);
  ok(made.body.ok && /^s1_[0-9a-f]{64}$/.test(made.body.secret) && /^k-[0-9a-f]{6}$/.test(made.body.key.id), "a key is minted and its secret shown");
  ok(JSON.stringify(made.body.key.scopes) === JSON.stringify(["account", "bets"]) && made.body.key.lastUsedAt === null && made.body.key.expiresAt === null && !("userId" in made.body.key) && !("hash" in made.body.key), "the key row has scopes in canonical order and no secrets");
  betsKey = made.body.secret;
  driveKey = (await call("POST", "/me/keys", { name: "harness", scopes: ["drive"] }, ann)).body.secret;
  ok((await get("/me", betsKey)).body.handle === "ann", "a key with account reads the profile");
  ok(isErr(await get("/me", driveKey), 403, "forbidden"), "a key without account does not");
  ok(isErr(await call("PUT", "/me/bot", { build: { name: "TIN OPENER", kind: "saw" } }, betsKey), 403, "forbidden"), "a key without bots cannot enter a bot");
  ok(isErr(await call("POST", "/me/keys", { name: "more", scopes: ["bets"] }, betsKey), 403, "forbidden"), "a key cannot mint keys");
  ok(isErr(await call("POST", "/me/keys", { name: "bad", scopes: ["admin"] }, ann), 400, "bad_request") && isErr(await call("POST", "/me/keys", { name: "", scopes: ["bets"] }, ann), 400, "bad_request"), "admin cannot be minted; a key needs a name");
  ok(isErr(await call("POST", "/me/keys", { name: "old", scopes: ["bets"], expiresAt: Date.now() - 1 }, ann), 400, "bad_request"), "an expiry in the past is refused");
  const short = (await call("POST", "/me/keys", { name: "short", scopes: ["account"], expiresAt: Date.now() + 250 }, ann)).body.secret;
  ok((await get("/me", short)).status === 200, "a key works until it expires");
  await sleep(300);
  ok(isErr(await get("/me", short), 401, "unauthorized"), "and not after");
  const list = (await get("/me/keys", ann)).body.items;
  ok(list.length === 2 && list.some((k: Json) => k.name === "betting bot" && typeof k.lastUsedAt === "number"), "keys are listed, with last use, without the expired one");
  ok((await get("/me/keys", bob)).body.items.length === 0, "another user sees none of them");
  const harness = list.find((k: Json) => k.name === "harness").id;
  ok(isErr(await call("DELETE", `/me/keys/${harness}`, undefined, bob), 404, "not_found"), "another user cannot revoke it");
  ok((await call("DELETE", `/me/keys/${harness}`, undefined, ann)).body.ok && isErr(await get("/seasons/simulate", driveKey), 404, "not_found"), "the owner can");
  ok(isErr(await call("POST", "/seasons/simulate", {}, driveKey), 401, "unauthorized"), "a revoked key is no credential at all");
  driveKey = (await call("POST", "/me/keys", { name: "harness 2", scopes: ["drive"] }, ann)).body.secret;
});

await group("sessions and socket tickets", async () => {
  const s = ctx.auth.startSession(annId, "test");
  ok(/^ss_[0-9a-f]{64}$/.test(s.token) && (await get("/me", s.token)).body.handle === "ann", "a session works as a bearer credential");
  ok((await get("/me", undefined, { cookie: `other=1; ${SESSION_COOKIE}=${s.token}` })).body.handle === "ann", "and as a cookie");
  ok((await call("POST", "/me/keys", { name: "from session", scopes: ["account"] }, s.token)).body.ok, "a session may mint keys");
  ctx.auth.endSession(s.token);
  ok(isErr(await get("/me", s.token), 401, "unauthorized"), "an ended session is refused");
  const t = await call("POST", "/ws-tickets", undefined, driveKey);
  ok(t.body.ok && typeof t.body.ticket === "string" && t.body.expiresAt > Date.now(), "a ticket is issued to any credential");
  const who = ctx.auth.redeemTicket(t.body.ticket);
  ok(who?.handle === "ann" && who.scopes !== "all" && who.scopes.has("drive") && ctx.auth.redeemTicket(t.body.ticket) === null, "it carries the caller and its scopes, once");
  const h = ctx.house();
  const p1 = h.provision("Ann");
  const p2 = h.provision("Zoë the 1st!! of Somewhere Far");
  const p3 = h.provision("!!");
  ok(p1.handle === "Ann2" && p2.handle === "Zoethe1stofSomew" && p3.handle === "pilot" && h.book.balance(p2.id) === 1000, "a signed-in user gets a legal, unused handle and the starting grant");
  ok(h.provision("Zoë the 1st!! of Somewhere Far").handle === "Zoethe1stofSome2", "a long handle makes room for its number");
});

let season: Json = {};
await group("seasons", async () => {
  season = await priced();
  ok(season.seasonId === "s1" && season.table.length === 8 && season.entrants.length === 8 && season.round.length === 2 && season.markets.length > 10, "the season view");
  ok(season.table[0].form !== undefined && season.table[0].elims === 0 && !("build" in season.entrants[0]), "standings are full rows; the view's entrants have no builds");
  ok((await get("/seasons/s1")).body.seasonId === "s1" && isErr(await get("/seasons/s9"), 404, "not_found"), "a season by id; an unknown one is 404");
  const list = (await get("/seasons")).body;
  ok(list.items.length === 1 && list.items[0].seasonId === "s1" && list.items[0].matchesPlayed === 0 && list.nextCursor === null, "the season list");
  const ent = (await get("/seasons/current/entrants")).body.entrants;
  ok(ent.length === 8 && ent.every((e: Json) => e.build.name === e.id && e.build.levels && e.build.logic), "entrants carry their frozen builds");
  const fx = (await get("/seasons/current/fixtures")).body.fixtures;
  ok(fx.length === 8 && fx.every((f: Json) => f.record === null && f.matchId === null && f.locked === false), "eight league fixtures, none played");
  ok(fx.filter((f: Json) => f.fairness).length === 2 && fx.find((f: Json) => f.id === "w1a").fairness.secret === null, "the open round has commitments and no secrets");
  ok((await get("/seasons/current/fixtures?played=true")).body.fixtures.length === 0 && (await get("/seasons/current/fixtures?stage=final")).body.fixtures.length === 0, "fixture filters");
  ok((await get("/seasons/current/fixtures/w1a")).body.fixture.id === "w1a" && isErr(await get("/seasons/current/fixtures/final"), 404, "not_found"), "one fixture; the final does not exist yet");
  ok((await get("/seasons/current/standings")).body.standings.length === 8 && (await get("/seasons/current/fairness")).body.fairness.length === 2, "standings and fairness");
});

await group("design", async () => {
  const stock = (await get("/builds/stock")).body.builds;
  ok(stock.length === 7 && stock.map((b: Json) => b.kind).join() === STOCK_ORDER.join(), "seven stock builds");
  const good = (await call("POST", "/builds/check", { build: { name: "tin opener", kind: "saw", levels: { motor: 4 } } })).body;
  ok(good.ok && good.legal === true && good.build.name === "TIN OPENER" && good.cost.total <= 60 && good.derived.maxSpeed > 0 && Array.isArray(good.problems), "a legal build is normalised, costed and derived");
  const fat = (await call("POST", "/builds/check", { build: { name: "FAT", kind: "ram", levels: { armor: 5, motor: 5, frame: 5, steering: 5, power: 5 } } })).body;
  ok(fat.ok && fat.legal === false && fat.cost.over > 0 && fat.problems.some((p: Json) => p.level === "error"), "an over-budget build is reported, not refused");
  ok(isErr(await call("POST", "/builds/check", { build: { name: "X", kind: "laser" } }), 400, "bad_request"), "an unknown weapon system is a bad request");
  const put = await call("PUT", "/me/bot", { build: { name: "TIN OPENER", kind: "saw", levels: { motor: 4, steering: 3 } } }, ann);
  ok(put.body.ok && put.body.bot.name === "TIN OPENER" && put.body.bot.playing === null && put.body.bot.lastSeason === null, "a bot is entered for the next season");
  const bad = await call("PUT", "/me/bot", { build: { name: "RIPSAW", kind: "saw" } }, ann);
  ok(isErr(bad, 400, "bad_request") && Array.isArray(bad.body.problems), "a house callsign is refused, with the list of problems");
  ok((await get("/me/bot", ann)).body.bot.name === "TIN OPENER" && (await get("/me", ann)).body.bot.name === "TIN OPENER", "the entry reads back");
  ok((await call("DELETE", "/me/bot", undefined, bob)).body.withdrawn === false, "withdrawing nothing says so");
});

let betId = "";
await group("betting", async () => {
  const all = (await get("/markets")).body.markets;
  ok(all.length === season.markets.length && all.every((m: Json) => m.selections.every((s: Json) => s.maxStake === 0)), "markets without a credential quote no stake");
  const win = (await get("/markets?id=s1/w1a/win", ann)).body.markets;
  ok(win.length === 1 && win[0].kind === "match_win" && win[0].selections.length === 4 && win[0].selections.some((s: Json) => s.maxStake > 0), "one market by id, personalised");
  ok((await get("/markets?fixtureId=w1a")).body.markets.every((m: Json) => m.fixtureId === "w1a") && (await get("/markets?scope=season")).body.markets.every((m: Json) => m.scope === "season"), "filters by fixture and scope");
  ok((await get("/markets?kind=match_time&fixtureId=w1b")).body.markets.length === 1 && (await get("/markets?status=settled")).body.markets.length === 0 && (await get("/markets?seasonId=s7")).body.markets.length === 0, "filters by kind, status and season");
  // The favourite: a bot the simulations never saw win is not offered (price 0), and a long shot's liability
  // cap can be smaller than the stake.
  const favourite = (m: Json) => m.selections.filter((s: Json) => s.price > 0).sort((a: Json, b: Json) => a.price - b.price)[0];
  const sel = favourite(win[0]);
  const bet = await call("POST", "/bets", { key: "k1", marketId: "s1/w1a/win", selectionId: sel.id, stake: 25, minPrice: sel.price }, betsKey);
  ok(bet.status === 200 && bet.body.ok && bet.body.duplicate === false && bet.body.balance === 975 && bet.body.bet.price === sel.price, "a key with bets places a bet");
  betId = bet.body.bet.id;
  const again = await call("POST", "/bets", { key: "k1", marketId: "s1/w1a/win", selectionId: sel.id, stake: 25, minPrice: sel.price }, ann);
  ok(again.body.duplicate === true && again.body.balance === 975, "the same key again moves no money");
  const rej = await call("POST", "/bets", { key: "k2", marketId: "s1/w1a/win", selectionId: sel.id, stake: 25, minPrice: 99999 }, ann);
  ok(rej.status === 409 && rej.body.ok === false && rej.body.code === "price_changed" && typeof rej.body.message === "string" && rej.body.price > 0, "a rejection keeps the book's shape");
  ok((await call("POST", "/bets", { key: "k3" }, ann)).status === 400, "a malformed bet is 400");
  ok(isErr(await call("POST", "/bets", { key: "k4", marketId: "s1/w1a/win", selectionId: sel.id, stake: 5 }, driveKey), 403, "forbidden") && (await call("POST", "/bets", {})).status === 401, "betting needs the bets scope");
  await call("POST", "/bets", { key: "k5", marketId: "s1/w1b/win", selectionId: favourite((await get("/markets?id=s1/w1b/win")).body.markets[0]).id, stake: 10 }, ann);
  const mine = (await get("/bets", ann)).body;
  ok(mine.items.length === 2 && mine.items[0].key === "k5" && mine.nextCursor === null, "my bets, newest first");
  const p1 = (await get("/bets?limit=1", ann)).body;
  ok(p1.items.length === 1 && p1.nextCursor === "1" && (await get(`/bets?limit=1&cursor=${p1.nextCursor}`, ann)).body.items[0].key === "k1", "pagination");
  ok((await get("/bets?marketId=s1/w1a/win&status=open", ann)).body.items.length === 1 && (await get("/bets?status=won", ann)).body.items.length === 0, "bet filters");
  ok((await get(`/bets/${encodeURIComponent(betId)}`, ann)).body.bet.id === betId && isErr(await get(`/bets/${encodeURIComponent(betId)}`, bob), 404, "not_found"), "one bet; someone else's is not found");
  const w = (await get("/me/wallet", ann)).body;
  ok(w.items.reduce((n: number, x: Json) => n + x.delta, 0) === w.balance && w.balance === 965 && w.items[0].kind === "stake", "the wallet's rows add up to the balance");
  const board = (await get("/leaderboard")).body.board;
  ok(board[0].balance >= board[board.length - 1].balance && board.find((x: Json) => x.handle === "ann").bets === 2, "the leaderboard");
  ok((await get("/audit")).body.ok === true, "audit");
});

await group("one house behind both paths", async () => {
  const old = (await get("/api/bet/season", ann)).body;
  ok(old.seasonId === "s1" && old.markets.length === season.markets.length, "the older route shows the same season");
  ok((await get("/api/bet/me", ann)).body.balance === 965 && (await get("/api/bet/me", ann)).body.bets.length === 2, "and the same wallet and bets");
  const legacy = await call("POST", "/api/bet/register", { handle: "cat" });
  ok((await get("/me", legacy.body.token)).body.handle === "cat", "a user registered on the older route is a v1 user");
});

await group("admin, results and simulation", async () => {
  const adv = await call("POST", "/admin/season/advance?wait=1");
  ok(adv.body.ok && adv.body.played === "w1a" && adv.body.order.length === 4, "advance plays the next match");
  const f = (await get("/seasons/current/fixtures/w1a")).body.fixture;
  ok(f.record.rows.length === 4 && f.matchId === "s1.w1a" && f.locked && typeof f.fairness.seed === "number" && typeof f.fairness.secret === "string", "the fixture now has a record, a match id and a revealed seed");
  // The fixture as a match anyone can re-run: the revealed seed and the frozen builds must give the recorded result.
  const sm = (await get("/matches/s1.w1a")).body.match;
  ok(sm.kind === "season" && sm.phase === "ended" && sm.bettable === true && sm.seed === f.fairness.seed && sm.seats.length === 4 && sm.seats.every((s: Json) => s.controller.type === "builtin" && s.controller.brain === "rules"), "the fixture reads as a finished match of rule-tree brains on the revealed seed");
  ok(JSON.stringify(sm.result.rows.map((r: Json) => [r.id, r.place, r.points])) === JSON.stringify(f.record.rows.map((r: Json) => [r.id, r.place, r.points])) && sm.result.winner === f.record.rows[0].id, "re-running it from seed and builds gives the classification the house recorded");
  const rep = (await get("/matches/s1.w1a/replay")).body.replay;
  ok(rep.seed === f.fairness.seed && rep.inputs.length === 0 && rep.resultHash === sm.result.resultHash && /^[0-9a-f]{64}$/.test(rep.resultHash) && rep.rulesVersion === (await get("/rules")).body.rulesVersion, "its replay carries the seed, no inputs, the result hash and the rules version");
  ok(resimulate(rep)?.resultHash === rep.resultHash, "and the replay re-simulates to the same hash");
  ok(isErr(await get("/matches/s1.w4b"), 409, "wrong_phase") && isErr(await get("/matches/s1.zzz/replay"), 404, "not_found") && isErr(await get("/matches/s9.w1a"), 404, "not_found"), "an unplayed fixture is 409; an unknown one is 404");
  const made = await call("POST", "/matches", { seed: 5, seats: [{ bot: { entry: "mine" }, controller: { type: "builtin", brain: "trained" } }, { bot: { season: "current", bot: f.bots[0] }, controller: { type: "builtin", brain: "rules" } }] }, driveKey);
  ok(made.body.ok && made.body.match.phase === "ended" && made.body.match.seats[0].botId === "TIN OPENER" && made.body.match.seats[1].botId === f.bots[0] && typeof made.body.match.result.resultHash === "string", "a created match takes the caller's entry and a season entrant, on the trained and rules brains");
  ok(isErr(await call("POST", "/matches", { seats: [] }, betsKey), 403, "forbidden") && (await get(`/matches/${made.body.match.id}/replay`, driveKey)).body.replay.seed === 5, "matches need the drive scope; the creator can fetch the replay");
  const settled = (await get(`/bets/${encodeURIComponent(betId)}`, ann)).body.bet;
  ok(settled.status !== "open" && typeof settled.settledAt === "number", "the bet on it is settled");
  ok((await get("/seasons")).body.items[0].matchesPlayed === 1 && (await get("/audit")).body.ok, "the list and the audit follow");
  const c0 = (await get("/admin/season/clock")).body;
  ok(c0.ok && c0.matchEverySeconds === 0 && c0.nextMatchAt === null, "no clock by default");
  ok(isErr(await call("PUT", "/admin/season/clock", { matchEverySeconds: 1 }), 400, "bad_request"), "a clock faster than five seconds is refused");
  const c1 = (await call("PUT", "/admin/season/clock", { matchEverySeconds: 600, seasonGapSeconds: 900 })).body;
  ok(c1.matchEverySeconds === 600 && c1.seasonGapSeconds === 900 && c1.nextMatchAt > Date.now() && (await get("/seasons/current")).body.nextMatchAt === c1.nextMatchAt, "the clock can be set while running");
  const c2 = (await call("PUT", "/admin/season/clock", { matchEverySeconds: 0 })).body;
  ok(c2.matchEverySeconds === 0 && c2.nextMatchAt === null, "and stopped");
  process.env.BET_ADMIN_TOKEN = "s3cret";
  ok(isErr(await call("POST", "/admin/season/advance"), 403, "forbidden") && isErr(await get("/admin/season/clock", ann), 403, "forbidden"), "with an admin token set, nothing passes without it");
  ok((await get("/admin/season/clock", undefined, { "x-admin-token": "s3cret" })).body.ok, "and the token passes");
  delete process.env.BET_ADMIN_TOKEN;

  const eight = [...STOCK_ORDER.map((k) => ({ stock: k })), { build: { ...stockBuild("saw"), name: "SECOND SAW" } }];
  const sim = await call("POST", "/seasons/simulate", { entrants: eight, seed: 42 }, driveKey);
  ok(sim.body.ok && sim.body.season.records.length === 10 && typeof sim.body.season.champion === "string" && sim.body.season.seed === 42, "a whole season simulates");
  const sim2 = await call("POST", "/seasons/simulate", { entrants: eight, seed: 42 }, driveKey);
  ok(JSON.stringify(sim2.body.season.records) === JSON.stringify(sim.body.season.records), "and the same seed gives the same season");
  ok(isErr(await call("POST", "/seasons/simulate", { entrants: eight.slice(1) }, driveKey), 400, "bad_request") && isErr(await call("POST", "/seasons/simulate", { entrants: eight }, betsKey), 403, "forbidden"), "it needs eight bots and the drive scope");
  ok(isErr(await call("POST", "/seasons/simulate", { entrants: [...eight.slice(0, 7), { stock: "saw" }] }, driveKey), 400, "bad_request"), "two bots may not share a callsign");
  ok(isErr(await call("POST", "/seasons/simulate", { entrants: eight, brain: "jev" }, driveKey), 400, "bad_request"), "Jev is not offered");
  const mineIn = await call("POST", "/seasons/simulate", { entrants: [...eight.slice(0, 7), { entry: "mine" }], seed: 7 }, driveKey);
  ok(mineIn.body.ok && mineIn.body.season.entrants.some((e: Json) => e.id === "TIN OPENER"), "the caller's entered bot can be one of the eight");
});

server.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
