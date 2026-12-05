/**
 * The smallest gateway client that can receive slash commands. Interactions need no intents, so the bot asks
 * for none: it cannot read messages, members or presence, and it does not need to.
 *
 * The gateway is the way to run commands without a public address: the server dials out and Discord pushes
 * each interaction down the socket. (With an Interactions Endpoint URL set in the Developer Portal, Discord
 * posts them over HTTP instead and sends none here; server/discord/interactions.ts handles that.)
 *
 * Protocol, briefly: Discord says HELLO with a heartbeat interval; we IDENTIFY (or RESUME after a drop) and
 * heartbeat on that interval; a heartbeat that is not acknowledged before the next one means the link is
 * dead, so we reconnect and resume from the last sequence number. A handful of close codes mean "do not
 * come back" (a bad token above all) and stop the client for good.
 */

/** The part of a WebSocket this client uses, so a check can drive it with a fake. */
export interface SocketLike {
  send(data: string): void;
  close(code?: number): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface GatewayOptions {
  token: string;
  url: string;
  onDispatch(type: string, data: unknown): void;
  open?: (url: string) => SocketLike;
  log?: (line: string) => void;
  /** Timers, replaceable in checks. */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
  random?: () => number;
}

/** Authentication failed, or the bot asked for something it may not have. Reconnecting cannot fix these. */
const FATAL = new Set([4004, 4010, 4011, 4012, 4013, 4014]);

export class Gateway {
  private ws: SocketLike | null = null;
  private seq: number | null = null;
  private sessionId: string | null = null;
  private resumeUrl: string | null = null;
  private beat: unknown = null;
  private retry: unknown = null;
  private acked = true;
  private attempts = 0;
  /** "stopped" is final: stop() was called or Discord refused the bot. */
  state: "idle" | "connecting" | "ready" | "stopped" = "idle";

  constructor(private o: GatewayOptions) {}

  private get timers() {
    return {
      set: this.o.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms)),
      clear: this.o.clearTimer ?? ((t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>)),
    };
  }
  private log(line: string) {
    (this.o.log ?? ((l) => console.log(`[discord] ${l}`)))(line);
  }

  start() {
    if (this.state === "stopped") return;
    this.connect();
  }

  stop() {
    this.state = "stopped";
    this.quiet();
    this.ws?.close(1000);
    this.ws = null;
  }

  private quiet() {
    if (this.beat) this.timers.clear(this.beat);
    if (this.retry) this.timers.clear(this.retry);
    this.beat = this.retry = null;
  }

  private connect() {
    this.quiet();
    this.state = "connecting";
    const base = this.sessionId && this.resumeUrl ? this.resumeUrl : this.o.url;
    const ws = (this.o.open ?? ((u) => new WebSocket(u) as unknown as SocketLike))(`${base.replace(/\/$/, "")}/?v=10&encoding=json`);
    this.ws = ws;
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let p: { op: number; d?: any; s?: number | null; t?: string | null };
      try {
        p = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      this.receive(ws, p);
    };
    ws.onerror = () => {};
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.dropped(ev.code);
    };
  }

  private send(ws: SocketLike, op: number, d: unknown) {
    try {
      ws.send(JSON.stringify({ op, d }));
    } catch {
      /* the close handler deals with a dead socket */
    }
  }

  private receive(ws: SocketLike, p: { op: number; d?: any; s?: number | null; t?: string | null }) {
    if (typeof p.s === "number") this.seq = p.s;
    switch (p.op) {
      case 10: {
        // HELLO. The first heartbeat is jittered so a fleet of reconnecting bots does not beat in step.
        const every = Number(p.d?.heartbeat_interval) || 41_250;
        this.acked = true;
        const tick = () => {
          if (this.ws !== ws) return;
          if (!this.acked) {
            this.log("heartbeat not acknowledged; reconnecting");
            ws.close(4000);
            return;
          }
          this.acked = false;
          this.send(ws, 1, this.seq);
          this.beat = this.timers.set(tick, every);
        };
        this.beat = this.timers.set(tick, every * (this.o.random ?? Math.random)());
        if (this.sessionId) this.send(ws, 6, { token: this.o.token, session_id: this.sessionId, seq: this.seq });
        else this.send(ws, 2, { token: this.o.token, intents: 0, properties: { os: process.platform, browser: "arena-house", device: "arena-house" } });
        break;
      }
      case 11:
        this.acked = true;
        break;
      case 1:
        this.send(ws, 1, this.seq);
        break;
      case 7:
        // Discord asks for a reconnect; the session can be resumed.
        ws.close(4000);
        break;
      case 9:
        // Invalid session. `d` says whether it can be resumed; if not, identify afresh.
        if (!p.d) {
          this.sessionId = null;
          this.seq = null;
        }
        ws.close(4000);
        break;
      case 0:
        if (p.t === "READY") {
          this.sessionId = p.d?.session_id ?? null;
          this.resumeUrl = p.d?.resume_gateway_url ?? null;
          this.state = "ready";
          this.attempts = 0;
          this.log(`gateway ready as ${p.d?.user?.username ?? "?"}`);
        } else if (p.t === "RESUMED") {
          this.state = "ready";
          this.attempts = 0;
        }
        if (p.t) {
          try {
            this.o.onDispatch(p.t, p.d);
          } catch (e) {
            this.log(`handler failed on ${p.t}: ${(e as Error).message}`);
          }
        }
        break;
    }
  }

  private dropped(code: number) {
    this.quiet();
    if (this.state === "stopped") return;
    if (FATAL.has(code)) {
      this.state = "stopped";
      this.log(`gateway refused the bot (close code ${code}${code === 4004 ? ": the token is not valid" : ""}); not reconnecting`);
      return;
    }
    this.state = "connecting";
    this.attempts++;
    // 1 s, 2 s, 4 s … capped at a minute, so an outage at Discord is not hammered.
    const wait = Math.min(60_000, 1000 * 2 ** Math.min(6, this.attempts - 1));
    this.retry = this.timers.set(() => this.connect(), wait);
  }
}
