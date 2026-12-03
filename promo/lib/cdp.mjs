// Minimal Chrome DevTools Protocol client: launches the system Chrome headless and talks to one page over the
// browser websocket (flat sessions). No dependencies; Node's built-in WebSocket does the transport.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// Without these a screenshot waits out several display refreshes (~150 ms a frame instead of ~55).
const EXTRA_FLAGS = ["--disable-gpu-vsync", "--disable-frame-rate-limit"];

export async function launchChrome({ width = 1280, height = 720 } = {}) {
  const userDataDir = mkdtempSync(path.join(process.env.PROMO_TMP ?? tmpdir(), "promo-chrome-"));
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "--use-angle=metal",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--hide-scrollbars",
    "--mute-audio",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--autoplay-policy=no-user-gesture-required",
    "--force-color-profile=srgb",
    `--window-size=${width},${height}`,
    ...(process.env.PROMO_CHROME_FLAGS ? process.env.PROMO_CHROME_FLAGS.split(" ") : EXTRA_FLAGS),
    "about:blank",
  ];
  const proc = spawn(CHROME, args, { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chrome did not report a DevTools URL:\n" + buf)), 20000);
    proc.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on("exit", (code) => reject(new Error(`Chrome exited (${code}):\n${buf}`)));
  });
  const browser = new CDP(wsUrl);
  await browser.ready;
  const close = async () => {
    try {
      await browser.send("Browser.close");
    } catch {
      /* already gone */
    }
    await new Promise((r) => setTimeout(r, 300));
    try {
      proc.kill("SIGKILL");
    } catch {
      /* ignore */
    }
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  };
  return { browser, close };
}

export class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(new Error("CDP websocket error: " + (e.message ?? ""))));
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}${msg.error.data ? " — " + msg.error.data : ""}`));
        else p.resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params, msg.sessionId);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      // A call that never answers would hang a take silently; name it after 30 s so the log says where.
      const slow = setTimeout(() => console.error(`[cdp] no answer after 30s: ${method} ${JSON.stringify(params).slice(0, 160)}`), 30000);
      slow.unref?.();
      const settle = (fn) => (v) => (clearTimeout(slow), fn(v));
      this.pending.set(id, { resolve: settle(resolve), reject: settle(reject), method });
      this.ws.send(JSON.stringify(payload));
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
}

/** One attached page. `send` is scoped to the page session. */
export async function openPage(browser) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const on = (method, fn) => browser.on(method, (params, sid) => sid === sessionId && fn(params));
  await send("Page.enable");
  await send("Runtime.enable");
  return { send, on, targetId, sessionId };
}
