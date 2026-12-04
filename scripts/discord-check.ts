/**
 * End-to-end check of the Discord integration (server/discord) without Discord: a local stand-in answers the
 * token exchange, the user lookup, channel posts and interaction callbacks; a generated Ed25519 key signs the
 * HTTP interactions; and a fake socket plays the gateway. Nothing here reaches the network.
 *
 *   npx tsx scripts/discord-check.ts        (about ten seconds)
 *
 * What this cannot prove is that the real Developer Portal settings are right; that needs the real application.
 */
import express from "express";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "s1-discord-"));
process.env.BET_DATA_DIR = dir;
process.env.BET_POOL = "24";
process.env.BET_ROLLOUTS = "160";
for (const k of ["BET_MATCH_EVERY", "BET_ADMIN_TOKEN", "NODE_ENV", "PUBLIC_URL"]) delete process.env[k];
const { createApp } = await import("../server/app");
const { House } = await import("../server/betting");
const { Store } = await import("../server/db");
const { SESSION_COOKIE } = await import("../server/auth");
const { discord } = await import("../server/discord/index");
const { commandDefinition, handleInteraction } = await import("../server/discord/commands");
const { discordConfig } = await import("../server/discord/config");
const { Gateway } = await import("../server/discord/gateway");
type SocketLike = import("../server/discord/gateway").SocketLike;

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
const sleep = (ms: number) => new Promise((go) => setTimeout(go, ms));
const listen = async (app: express.Express) => {
  const server = app.listen(0);
  await new Promise((go) => server.once("listening", go));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
};

/* ---- the stand-in for Discord's REST API ---- */

const people: Record<string, Json> = {
  "code-zoe": { id: "100000000000000001", username: "zoe.b", global_name: "Zoë B" },
  "code-max": { id: "100000000000000002", username: "max", global_name: null },
};
const seen: { tokenForms: Json[]; messages: Json[]; callbacks: Json[] } = { tokenForms: [], messages: [], callbacks: [] };
const fake = express();
fake.post("/oauth2/token", express.urlencoded({ extended: false }), (req, res) => {
  seen.tokenForms.push(req.body);
  const b = req.body as Json;
  if (b.client_id !== "4242" || b.client_secret !== "shh" || b.grant_type !== "authorization_code" || !people[b.code]) return void res.status(400).json({ error: "invalid_grant" });
  res.json({ access_token: `at-${b.code}`, token_type: "Bearer", expires_in: 604800, scope: "identify" });
});
fake.get("/users/@me", (req, res) => {
  const p = people[(req.get("authorization") ?? "").replace("Bearer at-", "")];
  if (!p) return void res.status(401).json({ message: "401: Unauthorized" });
  res.json(p);
});
fake.post("/channels/:id/messages", express.json(), (req, res) => {
  seen.messages.push({ channel: req.params.id, auth: req.get("authorization"), body: req.body });
  res.json({ id: "1" });
});
fake.post("/interactions/:id/:token/callback", express.json(), (req, res) => {
  seen.callbacks.push({ id: req.params.id, token: req.params.token, auth: req.get("authorization") ?? null, body: req.body });
  res.status(204).end();
});
const discordApi = await listen(fake);

/* ---- the server under test: one house and one store, seen through differently configured apps ---- */

const keys = generateKeyPairSync("ed25519");
const publicKey = (keys.publicKey.export({ format: "der", type: "spki" }) as Buffer).subarray(-32).toString("hex");
const env = {
  DISCORD_APP_ID: "4242",
  DISCORD_CLIENT_SECRET: "shh",
  DISCORD_BOT_TOKEN: "bot-token",
  DISCORD_PUBLIC_KEY: publicKey,
  DISCORD_CHANNEL_ID: "777",
  DISCORD_API_BASE: discordApi.url,
  DISCORD_AUTHORIZE_URL: `${discordApi.url}/authorize`,
  DISCORD_GATEWAY: "0",
} as NodeJS.ProcessEnv;
const house = new House();
const store = new Store(":memory:");
const d = discord(env);
const { app, ctx } = createApp({ house: () => house, store, ...d.options });
const main = await listen(app);
d.start(ctx);
const cfg = d.config;

async function call(method: string, p: string, opts: { body?: unknown; cred?: string; headers?: Record<string, string>; base?: string } = {}) {
  const res = await fetch((opts.base ?? main.url) + (p.startsWith("/api") ? p : `/api/v1${p}`), {
    method,
    redirect: "manual",
    headers: { ...(opts.body === undefined ? {} : { "content-type": "application/json" }), ...(opts.cred ? { authorization: `Bearer ${opts.cred}` } : {}), ...opts.headers },
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let body: Json = {};
  try {
    body = text ? (JSON.parse(text) as Json) : {};
  } catch {
    body = { raw: text };
  }
  return { status: res.status, body, headers: res.headers, cookies: res.headers.getSetCookie() };
}
const cookieOf = (cookies: string[], name: string) => cookies.map((c) => c.split(";")[0]).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;
async function priced() {
  for (;;) {
    const s = (await call("GET", "/seasons/current")).body;
    if (!s.pricing && s.markets.length) return s;
    await sleep(40);
  }
}

await group("off by default, and never the old token", async () => {
  const off = discord({ DISCORD_TOKEN: "some-other-bot" } as NodeJS.ProcessEnv);
  ok(Object.values(off.status).every((v) => v === false) && off.config.botToken === "", "DISCORD_TOKEN alone switches nothing on");
  const bare = await listen(createApp({ house: () => house, store, ...off.options }).app);
  ok((await call("GET", "/auth/providers", { base: bare.url })).body.discord.enabled === false, "a server without settings says sign-in is off");
  ok((await call("GET", "/auth/discord/login", { base: bare.url })).status === 503 && (await call("POST", "/auth/discord/activity", { base: bare.url, body: { code: "x" } })).body.code === "not_configured", "and its sign-in routes answer 503");
  ok((await call("POST", "/api/discord/interactions", { base: bare.url, body: {} })).status === 404, "and it has no interactions endpoint");
  bare.server.close();
  ok(JSON.stringify(d.status) === JSON.stringify({ signIn: true, gateway: true, httpInteractions: true, announcements: true }), "with settings, every part is on");
  const p = (await call("GET", "/auth/providers")).body;
  ok(p.discord.enabled === true && p.discord.clientId === "4242" && !JSON.stringify(p).includes("shh"), "providers names the client id and no secret");
});

let zoeSession = "";
await group("signing in from a browser", async () => {
  const start = await call("GET", "/auth/discord/login?return=/season%3Ftab%3Dbets");
  const to = new URL(start.headers.get("location")!);
  const state = to.searchParams.get("state")!;
  const jar = cookieOf(start.cookies, "s1_oauth")!;
  ok(start.status === 302 && to.href.startsWith(`${discordApi.url}/authorize?`) && to.searchParams.get("client_id") === "4242" && to.searchParams.get("scope") === "identify" && to.searchParams.get("response_type") === "code", "login sends the browser to Discord asking only for identify");
  ok(to.searchParams.get("redirect_uri") === `${main.url}/api/v1/auth/discord/callback` && /^[0-9a-f]{32}$/.test(state) && !!jar && start.cookies[0].includes("HttpOnly"), "with this server's callback, a state, and the state in an HttpOnly cookie");
  const forged = await call("GET", `/auth/discord/callback?code=code-zoe&state=${"0".repeat(32)}`, { headers: { cookie: `s1_oauth=${jar}` } });
  ok(forged.status === 302 && forged.headers.get("location")!.includes("auth_error=") && !cookieOf(forged.cookies, SESSION_COOKIE) && seen.tokenForms.length === 0, "a callback with the wrong state signs nobody in and spends no code");
  ok((await call("GET", `/auth/discord/callback?code=code-zoe&state=${state}`)).headers.get("location")!.includes("auth_error="), "nor does one from a browser without the cookie");
  const back = await call("GET", `/auth/discord/callback?code=code-zoe&state=${state}`, { headers: { cookie: `s1_oauth=${jar}` } });
  zoeSession = cookieOf(back.cookies, SESSION_COOKIE) ?? "";
  ok(back.status === 302 && back.headers.get("location") === `${main.url}/season?tab=bets` && /^ss_[0-9a-f]{64}$/.test(zoeSession), "the right state signs in and returns to where the person was");
  ok(seen.tokenForms[0].redirect_uri === `${main.url}/api/v1/auth/discord/callback` && seen.tokenForms[0].client_secret === "shh", "the code is exchanged server-side with the same redirect address");
  const me = (await call("GET", "/me", { headers: { cookie: `${SESSION_COOKIE}=${zoeSession}` } })).body;
  ok(me.handle === "zoeb" && me.balance === 1000 && me.identities.length === 1 && me.identities[0].provider === "discord" && me.identities[0].name === "Zoë B", "a first sign-in makes a user with a wallet, named from Discord");
  ok((await call("GET", "/auth/discord/login?return=//evil.example/x")).cookies[0].includes(encodeURIComponent("|/")) && !(await call("GET", "/auth/discord/login?return=https://evil.example")).cookies[0].includes("evil"), "the return address can only be a path on this server");
  const bad = await call("GET", "/auth/discord/login");
  const jar2 = cookieOf(bad.cookies, "s1_oauth")!;
  const st2 = new URL(bad.headers.get("location")!).searchParams.get("state")!;
  ok((await call("GET", `/auth/discord/callback?code=nope&state=${st2}`, { headers: { cookie: `s1_oauth=${jar2}` } })).headers.get("location")!.includes("auth_error="), "a code Discord rejects signs nobody in");
});

await group("signing in from the Activity, linking and signing out", async () => {
  const a = await call("POST", "/auth/discord/activity", { body: { code: "code-zoe" } });
  ok(a.status === 200 && /^ss_[0-9a-f]{64}$/.test(a.body.session) && a.body.access_token === "at-code-zoe" && a.body.user.handle === "zoeb" && a.body.discord.name === "Zoë B", "the Activity gets a session, Discord's access token and the same user as the browser did");
  ok(!("redirect_uri" in seen.tokenForms[seen.tokenForms.length - 1]) && a.cookies.some((c) => c.includes("Partitioned") && c.includes("SameSite=None") && c.includes("Secure")), "exchanged without a redirect address; the cookie is fit for an embedded frame");
  ok((await call("GET", "/me", { cred: a.body.session })).body.handle === "zoeb" && house.users.filter((u) => u.handle.startsWith("zoe")).length === 1, "the session works as a bearer credential and no second user was made");
  ok((await call("POST", "/auth/discord/activity", { body: { code: "wrong" } })).body.code === "unauthorized" && (await call("POST", "/auth/discord/activity", { body: {} })).body.code === "bad_request", "a bad or missing code is refused");

  const ann = (await call("POST", "/users", { body: { handle: "ann" } })).body;
  const annSession = ctx.auth.startSession(ann.userId, "test").token;
  const go = await call("GET", "/auth/discord/login", { headers: { cookie: `${SESSION_COOKIE}=${annSession}` } });
  const jar = cookieOf(go.cookies, "s1_oauth")!;
  const st = new URL(go.headers.get("location")!).searchParams.get("state")!;
  const linked = await call("GET", `/auth/discord/callback?code=code-max&state=${st}`, { headers: { cookie: `s1_oauth=${jar}; ${SESSION_COOKIE}=${annSession}` } });
  ok(!linked.headers.get("location")!.includes("auth_error") && (await call("GET", "/me", { cred: ann.token })).body.identities[0]?.name === "max" && !house.users.some((u) => u.handle === "max"), "someone already signed in gets Discord linked to the account they have");
  ok((await call("POST", "/auth/discord/activity", { body: { code: "code-max" } })).body.user.handle === "ann", "and that Discord account now signs in as them");
  const go2 = await call("GET", "/auth/discord/login", { headers: { cookie: `${SESSION_COOKIE}=${annSession}` } });
  const clash = await call("GET", `/auth/discord/callback?code=code-zoe&state=${new URL(go2.headers.get("location")!).searchParams.get("state")}`, { headers: { cookie: `s1_oauth=${cookieOf(go2.cookies, "s1_oauth")}; ${SESSION_COOKIE}=${annSession}` } });
  ok(clash.headers.get("location")!.includes("auth_error=") && (await call("GET", "/me", { cred: ann.token })).body.identities.length === 1, "a Discord account that is someone else's cannot be taken over");

  const out = await call("POST", "/auth/logout", { cred: a.body.session });
  ok(out.body.ok && out.cookies.length === 2 && out.cookies.every((c) => c.includes("Max-Age=0")) && (await call("GET", "/me", { cred: a.body.session })).status === 401, "signing out ends the session and clears both cookies");
});

/* ---- commands ---- */

const zoe = people["code-zoe"];
let n = 0;
const cmd = (sub: string, options: Json[] = [], extra: Json = {}): Json => ({ id: `i${++n}`, type: 2, token: `tok${n}`, guild_id: "9", member: { user: zoe, permissions: "0" }, data: { name: cfg.command, options: [{ type: 1, name: sub, options }] }, ...extra });
const run = async (i: Json) => (await handleInteraction(ctx, cfg, i as any)) as Json;
const opt = (name: string, value: unknown, focused = false) => ({ name, type: typeof value === "number" ? 4 : 3, value, ...(focused ? { focused } : {}) });

await group("slash commands", async () => {
  await priced();
  const def = commandDefinition(cfg.command);
  ok(/^[a-z0-9_-]{1,32}$/.test(def.name) && def.description.length <= 100 && def.options.length === 9 && def.options.every((o) => /^[a-z0-9_-]{1,32}$/.test(o.name) && o.description.length <= 100), "the definition fits Discord's limits");
  ok((await run({ id: "p", type: 1 })).type === 1, "a ping is answered with a pong");
  const season = await run(cmd("season"));
  ok(season.type === 4 && !season.data.flags && season.data.embeds[0].title.startsWith("Season 1") && season.data.embeds[0].description.includes("PTS") && season.data.embeds[0].fields[0].name === "Open for betting" && season.data.allowed_mentions.parse.length === 0, "season shows the table and the open round to everyone, with mentions off");
  const od = await run(cmd("odds"));
  ok(od.data.embeds[0].fields.length === 3 && /\*\*\d+\.\d\d\*\*/.test(od.data.embeds[0].fields[0].value), "odds shows three markets with decimal prices");
  ok((await run(cmd("odds", [opt("fixture", "w4b")]))).data.flags === 64, "a match outside the open round gets a private explanation");
  const ac = await run({ ...cmd("bet", [opt("market", "week 1 · match a · w", true)]), type: 4 });
  ok(ac.type === 8 && ac.data.choices.length === 1 && ac.data.choices[0].value === "s1/w1a/win", "typing narrows the market list");
  const openNow = [...house.book.markets.values()].filter((m) => m.status === "open").length;
  ok(openNow > 10 && (await run({ ...cmd("bet", [opt("market", "", true)]), type: 4 })).data.choices.length === Math.min(25, openNow), "an empty box offers the open markets, at most 25");
  const sel = await run({ ...cmd("bet", [opt("market", "s1/w1a/win"), opt("selection", "", true)]), type: 4 });
  const offered = house.book.quote("s1/w1a/win").filter((q) => q.price > 0).length;
  ok(offered >= 2 && sel.data.choices.length === offered && / at \d+\.\d\d$/.test(sel.data.choices[0].name), "selections on offer come with their live price");
  // The favourite, so the stake cannot run into a long shot's liability cap.
  const pick = house.book.quote("s1/w1a/win").filter((q) => q.price > 0).sort((a, b) => a.price - b.price)[0].selectionId;
  const bet = cmd("bet", [opt("market", "s1/w1a/win"), opt("selection", pick), opt("stake", 40)]);
  const placed = await run(bet);
  const zoeUser = house.users.find((u) => u.handle === "zoeb")!;
  ok(placed.data.flags === 64 && placed.data.content.startsWith("Bet placed: 40 on") && house.book.balance(zoeUser.id) === 960, "a bet is placed from the same wallet the sign-in created, and answered privately");
  await run(bet);
  ok(house.book.balance(zoeUser.id) === 960 && house.book.betsOf(zoeUser.id).length === 1, "the same interaction delivered twice places one bet");
  ok((await run(cmd("bet", [opt("market", "s1/w1a/win"), opt("selection", "NOBODY"), opt("stake", 5)]))).data.content.startsWith("Not placed:"), "a refusal says why");
  const wallet = await run(cmd("wallet"));
  ok(wallet.data.flags === 64 && wallet.data.embeds[0].title === "zoeb · 960 credits" && wallet.data.embeds[0].fields[0].name === "Open bets (1)", "wallet is private and shows the balance and the bet");
  const stranger = { id: "100000000000000009", username: "new_guy" };
  const first = await run(cmd("wallet", [], { member: { user: stranger, permissions: "0" } }));
  ok(first.data.embeds[0].title === "new_guy · 1000 credits" && store.identity("discord", stranger.id) !== null, "a first command from someone new makes their account");
  ok((await run(cmd("enter", [opt("weapon", "hammer"), opt("callsign", "RIPSAW")]))).data.content.startsWith("Not entered:"), "a house callsign is refused");
  ok((await run(cmd("enter", [opt("weapon", "hammer"), opt("callsign", "door knocker")]))).data.content.startsWith("**DOOR KNOCKER** is entered") && house.entryOf(zoeUser.id)?.build.kind === "hammer", "entering a bot by weapon and callsign");
  ok((await run(cmd("withdraw"))).data.content.startsWith("Withdrawn") && (await run(cmd("withdraw"))).data.content === "You have no bot entered.", "withdrawing it, once");
  const key = await run(cmd("key", [opt("can", "account,bets")]));
  const secret = String(key.data.content).match(/s1_[0-9a-f]{64}/)?.[0] ?? "";
  ok(key.data.flags === 64 && !!secret && (await call("GET", "/me", { cred: secret })).body.handle === "zoeb" && (await call("PUT", "/me/bot", { cred: secret, body: {} })).status === 403, "a key minted in Discord works on the API with exactly its scopes");
  const board = await run(cmd("board"));
  ok(!board.data.flags && board.data.embeds[0].description.includes("**zoeb** · 960"), "the board is public");
  ok((await run(cmd("advance"))).data.content.startsWith("Only someone who can manage"), "advance is refused without Manage Server");
  ok((await run({ ...cmd("season"), data: { name: "something-else", options: [] } })).data.flags === 64, "another command name is declined politely");
});

await group("results in the channel, and advance", async () => {
  const before = seen.messages.length;
  const adv = await run(cmd("advance", [], { member: { user: zoe, permissions: String(0x20) } }));
  await house.idle();
  await sleep(50);
  const posted = seen.messages[before];
  ok(adv.data.flags === 64 && adv.data.content.includes("<#777>"), "with a results channel, the command answers briefly");
  ok(seen.messages.length === before + 1 && posted.channel === "777" && posted.auth === "Bot bot-token" && posted.body.embeds[0].title === "Week 1 · Match A" && posted.body.embeds[0].description.split("\n").length === 4 && posted.body.allowed_mentions.parse.length === 0, "and the result is posted there once, as the bot, with mentions off");
  const zoeUser = house.users.find((u) => u.handle === "zoeb")!;
  ok(house.book.betsOf(zoeUser.id)[0].status !== "open", "the bet placed in Discord settled with the match");
  const noChannel = discordConfig({ ...env, DISCORD_CHANNEL_ID: "" } as NodeJS.ProcessEnv);
  const shown = (await handleInteraction(ctx, noChannel, cmd("advance", [], { member: { user: zoe, permissions: String(0x8) } }) as any)) as Json;
  ok(shown.data.embeds?.[0].title === "Week 1 · Match B" && !shown.data.flags, "without a channel, the command itself shows the result");
  await house.idle();
});

await group("interactions over HTTP", async () => {
  const post = (body: string, opts: { sig?: string; ts?: string } = {}) => {
    const ts = opts.ts ?? String(Math.floor(Date.now() / 1000));
    const sig = opts.sig ?? sign(null, Buffer.from(ts + body), keys.privateKey).toString("hex");
    return call("POST", "/api/discord/interactions", { body, headers: { "x-signature-ed25519": sig, "x-signature-timestamp": ts } });
  };
  ok((await post(JSON.stringify({ id: "1", type: 1 }))).body.type === 1, "a signed ping is answered");
  ok((await post(JSON.stringify({ id: "1", type: 1 }), { sig: "00".repeat(64) })).status === 401, "a wrong signature is 401");
  const ts = String(Math.floor(Date.now() / 1000));
  const good = sign(null, Buffer.from(ts + JSON.stringify({ id: "1", type: 1 })), keys.privateKey).toString("hex");
  ok((await post(JSON.stringify({ id: "2", type: 1 }), { sig: good, ts })).status === 401, "a signature for a different body is 401");
  ok((await call("POST", "/api/discord/interactions", { body: { id: "1", type: 1 } })).status === 401, "an unsigned request is 401");
  const other = generateKeyPairSync("ed25519");
  ok((await post("{}", { sig: sign(null, Buffer.from(ts + "{}"), other.privateKey).toString("hex"), ts })).status === 401, "a signature from another key is 401");
  const season = await post(JSON.stringify(cmd("season")));
  ok(season.status === 200 && season.body.type === 4 && season.body.data.embeds[0].title.startsWith("Season 1"), "a signed command is run and answered in the response");
});

await group("interactions over the gateway", async () => {
  const sockets: (SocketLike & { sent: Json[]; url: string; closed: number | null })[] = [];
  const timers: { fn: () => void; ms: number; live: boolean }[] = [];
  const logs: string[] = [];
  const gw = new Gateway({
    token: "bot-token",
    url: "wss://gateway.test",
    log: (l) => logs.push(l),
    random: () => 0.5,
    setTimer: (fn, ms) => {
      const t = { fn, ms, live: true };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => void ((t as { live: boolean }).live = false),
    open: (url) => {
      const s: any = { url, sent: [], closed: null, onopen: null, onmessage: null, onclose: null, onerror: null };
      s.send = (data: string) => s.sent.push(JSON.parse(data));
      s.close = (code?: number) => {
        if (s.closed !== null) return;
        s.closed = code ?? 1000;
        s.onclose?.({ code: s.closed });
      };
      sockets.push(s);
      return s;
    },
    onDispatch: (type, data) => {
      if (type !== "INTERACTION_CREATE") return;
      const i = data as Json;
      void handleInteraction(ctx, cfg, i as any).then((r) =>
        fetch(`${cfg.api}/interactions/${i.id}/${i.token}/callback`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }),
      );
    },
  });
  const say = (s: (typeof sockets)[number], p: Json) => s.onmessage?.({ data: JSON.stringify(p) });
  const fire = () => {
    const t = timers.filter((x) => x.live).pop()!;
    t.live = false;
    t.fn();
  };
  gw.start();
  let s = sockets[0];
  ok(s.url === "wss://gateway.test/?v=10&encoding=json" && gw.state === "connecting", "it dials the gateway");
  say(s, { op: 10, d: { heartbeat_interval: 40000 } });
  ok(s.sent[0].op === 2 && s.sent[0].d.token === "bot-token" && s.sent[0].d.intents === 0, "on hello it identifies, asking for no intents");
  ok(timers[0].ms === 20000, "and schedules a jittered first heartbeat");
  say(s, { op: 0, t: "READY", s: 1, d: { session_id: "sess", resume_gateway_url: "wss://resume.test", user: { username: "house" } } });
  ok(gw.state === "ready", "ready");
  fire();
  ok(s.sent[1].op === 1 && s.sent[1].d === 1, "a heartbeat carries the last sequence number");
  say(s, { op: 11 });
  const before = seen.callbacks.length;
  say(s, { op: 0, t: "INTERACTION_CREATE", s: 2, d: cmd("season") });
  await sleep(80);
  const cb = seen.callbacks[before];
  ok(seen.callbacks.length === before + 1 && cb.token === `tok${n}` && cb.auth === null && cb.body.type === 4 && cb.body.data.embeds[0].title.startsWith("Season 1"), "a command pushed down the socket is answered through its callback, without the bot token");
  fire();
  fire();
  ok(s.closed === 4000 && sockets.length === 1 && timers.some((t) => t.live && t.ms === 1000), "a heartbeat that is never acknowledged drops the link and schedules a reconnect");
  fire();
  s = sockets[1];
  ok(s.url.startsWith("wss://resume.test/"), "it reconnects to the resume address");
  say(s, { op: 10, d: { heartbeat_interval: 40000 } });
  ok(s.sent[0].op === 6 && s.sent[0].d.session_id === "sess" && s.sent[0].d.seq === 2, "and resumes from the last sequence number");
  say(s, { op: 9, d: false });
  fire();
  s = sockets[2];
  say(s, { op: 10, d: { heartbeat_interval: 40000 } });
  ok(s.url.startsWith("wss://gateway.test/") && s.sent[0].op === 2, "a session Discord calls invalid is identified afresh");
  s.onclose?.({ code: 4004 });
  ok(gw.state === "stopped" && !timers.some((t) => t.live) && logs.some((l) => l.includes("token is not valid")), "a refused token stops the client for good");
  gw.start();
  ok(sockets.length === 3, "and it stays stopped");
});

main.server.close();
discordApi.server.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
