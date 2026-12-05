import type { IncomingMessage, Server } from "node:http";
import { performance } from "node:perf_hooks";
import type { Duplex } from "node:stream";
import { WebSocketServer, type RawData, type WebSocket } from "ws";
import { recordFor } from "../src/season/season";
import type { Advance, House } from "./betting";
import { matchesFor } from "./matches/router";
import { CLOSE, MatchSockets, type SocketLimits } from "./matches/sockets";
import type { MatchRecord, Matches } from "./matches/store";
import { hasScope, type AuthPort, type Caller } from "./ports";

/**
 * The WebSocket half of the API (docs/api/asyncapi.yaml), attached to the HTTP server:
 *
 *   /api/v1/matches/{id}/seats/{seat}   drive a seat           (server/matches/sockets.ts)
 *   /api/v1/matches/{id}/watch          spectate a match       (server/matches/sockets.ts)
 *   /api/v1/feed                        season, market, match and account events (the Feed below)
 *
 * WHO        A credential is a one-time `?ticket=` from POST /ws-tickets, or `Authorization: Bearer` on the
 *            upgrade request. Cookies are not read, so a page on another site cannot open a socket as its
 *            visitor. The upgrade is always completed and a refusal is a close code (4401, 4403, 4404),
 *            because a browser cannot see the status of a refused handshake.
 * THE FEED   The house does not announce what it does, apart from `onStep` after a match or a new season. The
 *            rest is read off it a few times a second: the ledger is append-only, so its new entries are the
 *            bets struck and settled and every wallet movement; markets carry a version and a status; pricing
 *            progress and the match clock are two fields. An event can therefore trail its cause by one poll.
 */

export interface SocketContext {
  auth: AuthPort & { redeemTicket?(ticket: string): Caller | null };
  /** The house the feed reports on. Without one the feed carries only the `matches` topic. */
  house?: () => House;
  /** The match store. Default: the one behind the matches router built on `auth`. */
  matches?: Matches;
}
export interface SocketOptions {
  limits?: Partial<SocketLimits>;
  /** How often the feed reads the house, in milliseconds. */
  feedPollMs?: number;
  /** Where the API is mounted. */
  base?: string;
}

const TOPICS = ["season", "markets", "matches", "account"] as const;
type Topic = (typeof TOPICS)[number];
type FeedEvent = { type: string; seq: number; t: number } & Record<string, unknown>;
/** One topic's numbering and its recent past, for a client that reconnects with `since`. */
interface Channel {
  seq: number;
  recent: FeedEvent[];
}
interface Listener {
  ws: WebSocket;
  caller: Caller | null;
  topics: Set<Topic>;
  heard: number;
}
const KEEP = 256;
/** Feed sockets served at once; one more is asked to come back later. */
const MAX_LISTENERS = 1000;
const OPEN = 1;
const mono = (): number => performance.now();

function parse(data: RawData): Record<string, unknown> | null {
  try {
    const msg: unknown = JSON.parse(data.toString());
    return msg !== null && typeof msg === "object" && !Array.isArray(msg) && typeof (msg as { type?: unknown }).type === "string" ? (msg as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
function refuse(ws: WebSocket, code: number, name: string, message: string): void {
  ws.send(JSON.stringify({ type: "error", code: name, message, fatal: true }));
  ws.close(code, message.slice(0, 120));
}

export class Feed {
  private readonly listeners = new Set<Listener>();
  private readonly shared: Record<Exclude<Topic, "account">, Channel> = { season: { seq: 0, recent: [] }, markets: { seq: 0, recent: [] }, matches: { seq: 0, recent: [] } };
  private readonly accounts = new Map<string, Channel>();
  private readonly timer: ReturnType<typeof setInterval>;
  /** The house being followed, and what it looked like at the last reading. */
  private house: House | null = null;
  private pricing: number | null = null;
  private clock: number | null = null;
  private readonly locked = new Set<string>();
  private readonly markets = new Map<string, { status: string; version: number; prices: string }>();
  private ledgerAt = 0;
  private readonly phases = new Map<string, string>();

  constructor(
    private source: (() => House) | null,
    private readonly matches: Matches | null,
    private readonly idleMs: number,
    pollMs: number,
  ) {
    matches?.listen({ changed: (rec) => this.match(rec), advanced: (rec) => rec.public && this.match(rec) });
    // The first reading is taken now, so that nothing the house does from here on is missed.
    this.tick();
    this.timer = setInterval(() => this.tick(), pollMs);
    this.timer.unref();
  }

  close(): void {
    clearInterval(this.timer);
    for (const l of this.listeners) l.ws.close(1001, "the server is closing");
  }

  /* ---- publishing ---- */

  private channel(topic: Topic, userId?: string): Channel {
    if (topic !== "account") return this.shared[topic];
    let ch = this.accounts.get(userId!);
    if (!ch) this.accounts.set(userId!, (ch = { seq: 0, recent: [] }));
    return ch;
  }
  /** Number an event, remember it, and send it to whoever follows its topic (for `account`: that user only). */
  private publish(topic: Topic, type: string, body: Record<string, unknown>, userId?: string): void {
    const ch = this.channel(topic, userId);
    const event: FeedEvent = { type, seq: ++ch.seq, t: Date.now(), ...body };
    ch.recent.push(event);
    if (ch.recent.length > KEEP) ch.recent.shift();
    let json: string | null = null;
    for (const l of this.listeners) {
      if (!l.topics.has(topic) || (topic === "account" && l.caller?.id !== userId) || l.ws.readyState !== OPEN) continue;
      l.ws.send((json ??= JSON.stringify(event)));
    }
  }

  /* ---- reading the house ---- */

  /** Take the house as it stands for the starting point: what already exists is not news. */
  private bind(h: House): void {
    this.house = h;
    h.onStep((a) => this.stepped(a));
    this.pricing = h.pricing ? h.pricing.progress : null;
    this.clock = h.nextMatchAt;
    for (const r of h.sb.fairness()) if (r.seed !== null) this.locked.add(`${h.sb.seasonId}/${r.fixtureId}`);
    for (const m of h.book.markets.values()) this.markets.set(m.id, { status: m.status, version: m.version, prices: this.prices(h, m.id) });
    this.ledgerAt = h.book.ledger.entries.length;
  }
  private prices(h: House, marketId: string): string {
    return h.book.quote(marketId).map((q) => `${q.selectionId}:${q.price}`).join("|");
  }

  private tick(): void {
    const now = mono();
    for (const l of this.listeners) if (now - l.heard > this.idleMs) refuse(l.ws, CLOSE.timeout, "idle", "nothing was heard from this socket; send a ping every second or two");
    if (!this.source) return;
    if (!this.house) {
      try {
        this.bind(this.source());
      } catch (err) {
        // A house that will not open (its state file fails the audit) is the server's problem to report on
        // the first request; the feed just has nothing to follow.
        console.error("[feed] no house to follow:", err);
        this.source = null;
      }
      return;
    }
    try {
      this.read(this.house);
    } catch (err) {
      console.error("[feed]", err);
    }
  }

  /** Compare the house with the last reading and publish what changed. */
  private read(h: House): void {
    const seasonId = h.sb.seasonId;

    // Pricing progress in steps of a twentieth, and its end; the match clock when it moves.
    const p = h.pricing ? h.pricing.progress : null;
    if (p !== this.pricing && (p === null || this.pricing === null || Math.floor(p * 20) !== Math.floor(this.pricing * 20))) {
      this.publish("season", "season.pricing", { seasonId, progress: p === null ? 1 : Math.round(p * 1000) / 1000 });
      this.pricing = p;
    }
    if (h.nextMatchAt !== this.clock) this.publish("season", "season.clock", { nextMatchAt: (this.clock = h.nextMatchAt) });
    for (const r of h.sb.fairness()) {
      if (r.seed === null || this.locked.has(`${seasonId}/${r.fixtureId}`)) continue;
      this.locked.add(`${seasonId}/${r.fixtureId}`);
      this.publish("season", "fixture.locked", { seasonId, fixtureId: r.fixtureId, fairness: r });
    }

    // The ledger's new entries: bets struck, bets settled, and every movement on a user's wallet.
    const entries = h.book.ledger.entries;
    const moved = new Set<string>();
    for (; this.ledgerAt < entries.length; this.ledgerAt++) {
      const e = entries[this.ledgerAt];
      const bet = e.kind === "stake" || e.kind === "settle" || e.kind === "refund" ? h.book.bet(e.ref) : undefined;
      if (bet && e.kind === "stake") {
        this.publish("account", "bet.placed", { bet }, bet.userId);
        moved.add(bet.marketId);
      } else if (bet) this.publish("account", "bet.settled", { bet, balance: h.book.balance(bet.userId) }, bet.userId);
      for (const leg of e.legs) {
        if (!leg.account.startsWith("user:") || leg.delta === 0) continue;
        const userId = leg.account.slice(5);
        this.publish("account", "wallet.changed", { balance: h.book.balance(userId), row: { seq: e.seq, t: e.t, kind: e.kind, ref: e.ref, delta: leg.delta } }, userId);
      }
    }

    // Markets: new ones, a new status, and prices that are not what was last published.
    for (const m of h.book.markets.values()) {
      const was = this.markets.get(m.id);
      if (!was) {
        this.markets.set(m.id, { status: m.status, version: m.version, prices: this.prices(h, m.id) });
        this.publish("markets", "market.opened", { market: h.marketView(m) });
        continue;
      }
      if (m.status !== was.status) {
        // The house closes and settles a match's markets in one step, between two readings. A market cannot
        // be settled without having been closed, so the close is reported although it was never seen.
        if (m.status === "settled" && was.status !== "closed") this.publish("markets", "market.status", { marketId: m.id, status: "closed" });
        was.status = m.status;
        if (m.status === "settled" || m.status === "void") this.publish("markets", "market.settled", { marketId: m.id, status: m.status, grades: m.grades });
        else this.publish("markets", "market.status", { marketId: m.id, status: m.status });
      }
      if (m.version === was.version && !moved.has(m.id)) continue;
      was.version = m.version;
      const prices = this.prices(h, m.id);
      if (prices === was.prices) continue;
      was.prices = prices;
      this.publish("markets", "market.price", { marketId: m.id, version: m.version, selections: h.book.quote(m.id).map((q) => ({ id: q.selectionId, price: q.price })) });
    }
  }

  /** The house finished a season step. What it did to markets and wallets is read first, so it is told in order. */
  private stepped(a: Advance): void {
    const h = this.house;
    if (!h) return;
    try {
      if ("started" in a) {
        this.read(h);
        const entrants = h.sb.season.entrants.map((e) => ({ id: e.id, kind: e.build.kind, tagline: e.build.tagline, origin: e.origin, designer: e.owner?.name ?? null }));
        return this.publish("season", "season.started", { seasonId: a.started, entrants });
      }
      this.read(h);
      const seasonId = h.sb.seasonId;
      this.publish("season", "fixture.played", { seasonId, fixtureId: a.played, matchId: `${seasonId}.${a.played}`, record: recordFor(h.sb.season, a.played) ?? null, prizes: a.prizes });
      if (a.champion) this.publish("season", "season.completed", { seasonId, champion: a.champion });
    } catch (err) {
      console.error("[feed]", err);
    }
  }

  /** A public exhibition was created, started, or ended. */
  private match(rec: MatchRecord): void {
    if (!this.matches || rec.kind !== "exhibition" || !rec.public) return;
    const phase = this.matches.phaseOf(rec);
    if (this.phases.get(rec.id) === phase) return;
    if (phase === "ended" || phase === "aborted") this.phases.delete(rec.id);
    else this.phases.set(rec.id, phase);
    this.publish("matches", "match.phase", { match: this.matches.view(rec, null) });
  }

  /* ---- the socket ---- */

  connect(ws: WebSocket, caller: Caller | null): void {
    if (this.listeners.size >= MAX_LISTENERS) return refuse(ws, CLOSE.tryLater, "full", "the feed is full; try again shortly");
    const l: Listener = { ws, caller, topics: new Set(), heard: mono() };
    this.listeners.add(l);
    ws.on("close", () => this.listeners.delete(l));
    ws.on("error", () => ws.terminate());
    ws.on("message", (data, binary) => {
      try {
        this.heard(l, data, binary);
      } catch (err) {
        console.error("[feed]", err);
        ws.close(1011, "the server failed");
      }
    });
  }

  /** One message from a feed socket: subscribe, unsubscribe or ping. */
  private heard(l: Listener, data: RawData, binary: boolean): void {
    const { ws, caller } = l;
    l.heard = mono();
    const msg = binary ? null : parse(data);
    if (!msg) return refuse(ws, CLOSE.malformed, "malformed", "every message is a JSON object with a type");
    const topics = Array.isArray(msg.topics) && msg.topics.every((t) => (TOPICS as readonly unknown[]).includes(t)) ? (msg.topics as Topic[]) : null;
    if (msg.type === "ping" && typeof msg.t === "number") return ws.send(JSON.stringify({ type: "pong", t: msg.t, serverTime: Date.now() }));
    if (msg.type === "unsubscribe" && topics) {
      for (const t of topics) l.topics.delete(t);
      return this.acknowledge(l);
    }
    if (msg.type !== "subscribe" || !topics || !topics.length) return refuse(ws, CLOSE.malformed, "malformed", "the feed takes subscribe and unsubscribe with a list of topics (season, markets, matches, account), and ping");
    const since = msg.since !== null && typeof msg.since === "object" ? (msg.since as Record<string, unknown>) : {};
    const catchUp: string[] = [];
    for (const topic of topics) {
      if (topic === "account" && !(caller && hasScope(caller, "account"))) {
        ws.send(JSON.stringify({ type: "error", code: caller ? "forbidden" : "unauthorized", message: "the account topic needs a credential with the account scope", fatal: false }));
        continue;
      }
      l.topics.add(topic);
      const ch = this.channel(topic, caller?.id);
      const last = since[topic];
      if (typeof last !== "number" || last === ch.seq) continue;
      // Everything after `last` must still be in hand; otherwise the client has to read the state again.
      if (last > ch.seq || last < 0 || (ch.recent[0]?.seq ?? ch.seq + 1) > last + 1) catchUp.push(JSON.stringify({ type: "resync", topic }));
      else for (const e of ch.recent) if (e.seq > last) catchUp.push(JSON.stringify(e));
    }
    this.acknowledge(l);
    for (const json of catchUp) ws.send(json);
  }

  /** `subscribed`, with where each of the socket's topics now stands. */
  private acknowledge(l: Listener): void {
    const topics: Record<string, number> = {};
    for (const t of l.topics) topics[t] = this.channel(t, l.caller?.id).seq;
    l.ws.send(JSON.stringify({ type: "subscribed", topics }));
  }
}

/** Serve the API's sockets on an HTTP server. Returns the pieces, and a way to stop them. */
export function attachSockets(server: Server, ctx: SocketContext, opts: SocketOptions = {}): { sockets: MatchSockets | null; feed: Feed; close(): void } {
  const base = opts.base ?? "/api/v1";
  const matches = ctx.matches ?? matchesFor(ctx.auth) ?? null;
  const sockets = matches ? new MatchSockets(matches, opts.limits) : null;
  const feed = new Feed(ctx.house ?? null, matches, sockets?.limits.idleMs ?? 30_000, opts.feedPollMs ?? 250);
  // Messages are small (a control frame, an intent); nothing a client sends needs more than this.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: false });

  /** Who is asking: a ticket, a bearer credential, or nobody. `refused` when a credential was shown and is no good. */
  const identify = (req: IncomingMessage, url: URL): { caller: Caller | null; refused: boolean } => {
    const ticket = url.searchParams.get("ticket");
    if (ticket !== null) {
      const caller = ctx.auth.redeemTicket?.(ticket) ?? null;
      return { caller, refused: !caller };
    }
    const header = req.headers.authorization;
    if (header === undefined) return { caller: null, refused: false };
    const bearer = header.match(/^Bearer (\S+)$/);
    const caller = bearer ? ctx.auth.callerOf(bearer[1]) : null;
    return { caller, refused: !caller };
  };

  const open = (ws: WebSocket, req: IncomingMessage, url: URL, path: string): void => {
    const { caller, refused } = identify(req, url);
    if (refused) return refuse(ws, CLOSE.unauthorized, "unauthorized", "that ticket or credential is not valid; a ticket works once, for 30 seconds");
    if (path === "/feed") return feed.connect(ws, caller);
    const route = path.match(/^\/matches\/([^/]+)\/(?:seats\/([^/]+)|watch)$/);
    const rec = route && matches?.find(decodeURIComponent(route[1]));
    if (!route || !sockets || !matches || !rec) return refuse(ws, CLOSE.notFound, "not_found", "no such match");
    if (route[2] === undefined) {
      // A public exhibition is anyone's to watch; any other match is for its creator and the holders of its seats.
      const mine = !!caller && (rec.createdBy.id === caller.id || (rec.kind === "exhibition" && matches.seatsOf(rec, caller.id).length > 0));
      if (!(rec.kind === "exhibition" && rec.public) && !mine) {
        return caller ? refuse(ws, CLOSE.forbidden, "forbidden", "this match is not open to spectators") : refuse(ws, CLOSE.unauthorized, "unauthorized", "this match is not public; send a credential");
      }
      const rate = url.searchParams.get("rateHz") ?? "30";
      if (!["10", "20", "30", "60"].includes(rate)) return refuse(ws, CLOSE.malformed, "malformed", "rateHz must be 10, 20, 30 or 60");
      return sockets.watch(ws, rec, Number(rate), caller);
    }
    if (!caller) return refuse(ws, CLOSE.unauthorized, "unauthorized", "driving a seat needs a ticket or a bearer credential");
    if (!hasScope(caller, "drive")) return refuse(ws, CLOSE.forbidden, "forbidden", "this key lacks the drive scope");
    const seat = /^[0-3]$/.test(route[2]) ? Number(route[2]) : -1;
    if (seat < 0 || seat >= rec.seats.length) return refuse(ws, CLOSE.notFound, "not_found", "no such seat");
    if (!matches.seatsOf(rec, caller.id).includes(seat)) return refuse(ws, CLOSE.forbidden, "not_your_seat", `you do not hold seat ${seat} of this match`);
    sockets.seat(ws, rec, seat, caller);
  };

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith(`${base}/`)) {
      // Not ours. Anything else under /api has no sockets; other paths are left for whoever else listens.
      if (url.pathname.startsWith("/api/")) socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      return;
    }
    const path = url.pathname.slice(base.length);
    if (path !== "/feed" && !/^\/matches\/[^/]+\/(seats\/[^/]+|watch)$/.test(path)) return void socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    wss.handleUpgrade(req, socket, head, (ws) => {
      try {
        open(ws, req, url, path);
      } catch (err) {
        console.error("[sockets]", err);
        ws.close(1011, "the server failed");
      }
    });
  };
  server.on("upgrade", onUpgrade);

  return {
    sockets,
    feed,
    close() {
      server.off("upgrade", onUpgrade);
      sockets?.close();
      feed.close();
      wss.close();
    },
  };
}
