// The stage: one headless Chrome page filmed frame by frame on a virtual clock (see inject.js).
// A scene script drives it like a camera operator and a pair of hands:
//   await stage.goto("/")            load a page (optionally with seeded localStorage)
//   await stage.run(2.5)             film 2.5 s
//   await stage.skip(20)             let 20 s pass off camera
//   await stage.click(".dz-deploy")  glide the cursor there and click
//   await stage.key("g", "Garage")   press a key and show the keycap
//   const n = stage.say("garage-1")  start a narration line here; await stage.until(n) holds until it ends
// Output per scene: <id>.mp4 (video only), <id>.wav (the game's own audio, sample-aligned), <id>.json (cues).
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, openSync, writeSync, closeSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome, openPage } from "./cdp.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROMO = path.resolve(HERE, "..");
export const OUT = process.env.PROMO_OUT ?? path.join(PROMO, "out");
const INJECT = readFileSync(path.join(HERE, "inject.js"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KEYS = {
  Tab: { key: "Tab", code: "Tab", vk: 9 },
  Escape: { key: "Escape", code: "Escape", vk: 27 },
  Enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" },
  Backspace: { key: "Backspace", code: "Backspace", vk: 8 },
  " ": { key: " ", code: "Space", vk: 32, text: " " },
  "/": { key: "/", code: "Slash", vk: 191, text: "/" },
  "-": { key: "-", code: "Minus", vk: 189, text: "-" },
  "=": { key: "=", code: "Equal", vk: 187, text: "=" },
  "`": { key: "`", code: "Backquote", vk: 192, text: "`" },
  "?": { key: "?", code: "Slash", vk: 191, text: "?" },
};
function keyDef(k) {
  if (KEYS[k]) return KEYS[k];
  if (/^[a-z]$/i.test(k)) return { key: k, code: "Key" + k.toUpperCase(), vk: k.toUpperCase().charCodeAt(0), text: k };
  if (/^[0-9]$/.test(k)) return { key: k, code: "Digit" + k, vk: 48 + Number(k), text: k };
  throw new Error("no key definition for " + k);
}

export class Stage {
  static async open(opts = {}) {
    const s = new Stage(opts);
    await s.#init();
    return s;
  }

  constructor({ id = "scene", fps = 60, width = 1280, height = 720, scale = 1.5, seed = 1, base = process.env.PROMO_BASE ?? "http://localhost:5199", draft = !!process.env.PROMO_DRAFT, sheet = Number(process.env.PROMO_SHEET ?? 0), audioSeconds = 420, narration = {} } = {}) {
    Object.assign(this, { id, fps, width, height, scale, seed, base, draft, sheet, audioSeconds, narration });
    this.frameMs = 1000 / fps;
    this.frames = 0; // captured frames
    this.vnow = 0; // virtual ms in the current document
    this.docRanges = []; // captured [startSec, endSec] in the current document's virtual time
    this.cues = [];
    this.marks = [];
    this.pcmFrames = 0;
    // Set true (before goto) in a take that shows Jev: the page may then call the model, and off-camera time
    // is held to real time so the latency on screen is the real figure.
    this.jev = false;
    this.lastSheet = -1e9;
    this.shots = 0;
  }

  async #init() {
    mkdirSync(path.join(OUT, "scenes"), { recursive: true });
    mkdirSync(path.join(OUT, "shots"), { recursive: true });
    const { browser, close } = await launchChrome({ width: this.width, height: this.height });
    this.closeChrome = close;
    this.page = await openPage(browser);
    const { send } = this.page;
    await send("Emulation.setDeviceMetricsOverride", { width: this.width, height: this.height, deviceScaleFactor: this.scale, mobile: false });
    await send("Page.addScriptToEvaluateOnNewDocument", {
      // Drafts install the virtual audio clock too, so a draft and a take run the page identically.
      source: `window.__promoCfg = ${JSON.stringify({ seed: this.seed, audioSeconds: this.audioSeconds })};\n${INJECT}`,
    });
    this.page.on("Runtime.exceptionThrown", (p) => {
      const d = p.exceptionDetails;
      console.warn(`[${this.id}] page exception:`, d.exception?.description ?? d.text);
    });
    this.videoPath = path.join(OUT, "scenes", `${this.id}.mp4`);
    this.pcmPath = path.join(OUT, "scenes", `${this.id}.pcm`);
    if (!this.draft) {
      this.pcmFd = openSync(this.pcmPath, "w");
      this.ff = spawn(
        "ffmpeg",
        [
          "-y", "-loglevel", "error",
          "-f", "image2pipe", "-framerate", String(this.fps), "-c:v", "mjpeg", "-i", "pipe:0",
          "-vf", "scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p",
          "-c:v", "libx264", "-preset", "medium", "-crf", "15", "-g", String(this.fps), "-bf", "2",
          "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
          "-movflags", "+faststart", this.videoPath,
        ],
        { stdio: ["pipe", "inherit", "inherit"] },
      );
      this.ffDone = new Promise((resolve, reject) => {
        this.ff.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("ffmpeg exited " + code))));
      });
    }
    this.t0 = Date.now();
  }

  /** Seconds of film shot so far. */
  get time() {
    return this.frames / this.fps;
  }

  /** Run a function (or an expression string) in the page and return its JSON-serialisable result. */
  async js(fn, ...args) {
    const expression = typeof fn === "string" ? fn : `(${fn.toString()})(...${JSON.stringify(args)})`;
    const res = await this.page.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(`[${this.id}] page script failed: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}\n${expression.slice(0, 300)}`);
    return res.result.value;
  }

  /** Load a page. `storage` seeds localStorage before the app boots; `reset` clears it first. */
  async goto(urlPath = "/", { storage = null, reset = false, settle = 1.2 } = {}) {
    await this.#flushAudio();
    let scriptId = null;
    let jevId = null;
    if (this.jev) jevId = (await this.page.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__promoAllowJev = true;" })).identifier;
    if (storage || reset) {
      const src = `(() => { try { if (sessionStorage.getItem("__promoSeeded")) return; sessionStorage.setItem("__promoSeeded", "1");
        ${reset ? "localStorage.clear();" : ""}
        const kv = ${JSON.stringify(storage ?? {})};
        for (const k in kv) localStorage.setItem(k, typeof kv[k] === "string" ? kv[k] : JSON.stringify(kv[k]));
      } catch (e) {} })();`;
      // sessionStorage survives same-tab navigation; drop the marker so each goto can seed again.
      await this.js(`try { sessionStorage.removeItem("__promoSeeded") } catch (e) {}`).catch(() => {});
      scriptId = (await this.page.send("Page.addScriptToEvaluateOnNewDocument", { source: src })).identifier;
    }
    const loaded = new Promise((resolve) => {
      this.onLoad = resolve;
    });
    if (!this.loadHooked) {
      this.loadHooked = true;
      this.page.on("Page.loadEventFired", () => this.onLoad?.());
    }
    await this.page.send("Page.navigate", { url: this.base + urlPath });
    await Promise.race([loaded, sleep(20000)]);
    if (scriptId) await this.page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId });
    if (jevId) await this.page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: jevId });
    this.vnow = 0;
    this.docRanges = [];
    await this.js(`document.fonts.ready.then(() => true)`);
    // Let real async boot work (model fetch, health poll) land, flushing frames without moving the clock.
    const until = Date.now() + settle * 1000;
    while (Date.now() < until) {
      await this.#step(0);
      await sleep(40);
    }
    await this.js(`(window.__promo.overlay.ensure(), true)`);
  }

  async #step(ms = this.frameMs) {
    const r = await this.page.send("Runtime.evaluate", { expression: `__promo.step(${ms})`, returnByValue: true });
    if (r.exceptionDetails) throw new Error("step failed: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
    this.vnow = r.result.value;
  }

  async #grab() {
    const { data } = await this.page.send("Page.captureScreenshot", { format: "jpeg", quality: 93, optimizeForSpeed: true });
    const buf = Buffer.from(data, "base64");
    if (!this.ff.stdin.write(buf)) await new Promise((r) => this.ff.stdin.once("drain", r));
  }

  /** Film `seconds` of the page. */
  async run(seconds, each) {
    const n = Math.max(0, Math.round(seconds * this.fps));
    for (let i = 0; i < n; i++) {
      const real0 = Date.now();
      const v0 = this.vnow;
      if (each) await each(i, n);
      await this.#step();
      const last = this.docRanges[this.docRanges.length - 1];
      if (last && Math.abs(last[1] - v0 / 1000) < 1e-6) last[1] = this.vnow / 1000;
      else this.docRanges.push([v0 / 1000, this.vnow / 1000]);
      if (this.draft) {
        if (this.sheet && this.time - this.lastSheet >= this.sheet) {
          this.lastSheet = this.time;
          await this.shot(`t${this.time.toFixed(1).padStart(6, "0")}`);
        }
        if (this.jev) await sleep(Math.max(0, this.frameMs - (Date.now() - real0)));
      } else await this.#grab();
      this.frames++;
    }
  }

  /** Let `seconds` pass without filming. */
  async skip(seconds) {
    let n = Math.max(0, Math.round(seconds * this.fps));
    if (this.jev) {
      // Jev answers arrive in real time, so the clock may not outrun it.
      for (let i = 0; i < n; i++) {
        const real0 = Date.now();
        await this.#step();
        await sleep(Math.max(0, this.frameMs - (Date.now() - real0)));
      }
      return;
    }
    while (n > 0) {
      const k = Math.min(n, 20);
      const r = await this.page.send("Runtime.evaluate", { expression: `__promo.steps(${k}, ${this.frameMs})`, returnByValue: true });
      if (r.exceptionDetails) throw new Error("skip failed: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
      this.vnow = r.result.value;
      n -= k;
    }
  }

  /** Skip until `predicate` (a page function) returns truthy, checking every `every` seconds; gives up after `max`. */
  async skipUntil(predicate, { max = 240, every = 0.25, args = [] } = {}) {
    let waited = 0;
    while (waited < max) {
      if (await this.js(predicate, ...args)) return waited;
      await this.skip(every);
      waited += every;
    }
    throw new Error(`[${this.id}] skipUntil gave up after ${max}s: ${predicate.toString().slice(0, 120)}`);
  }

  /** Film until `predicate` holds (or `max` seconds). Returns seconds filmed. */
  async runUntil(predicate, { max = 60, every = 0.2, args = [] } = {}) {
    let waited = 0;
    while (waited < max) {
      if (await this.js(predicate, ...args)) return waited;
      await this.run(every);
      waited += every;
    }
    return waited;
  }

  /** Wait on something that takes real time (a fetch), without moving the clock. */
  async waitReal(predicate, { max = 30, args = [] } = {}) {
    const until = Date.now() + max * 1000;
    while (Date.now() < until) {
      if (await this.js(predicate, ...args)) return true;
      await sleep(50);
    }
    return false;
  }

  /* ----------------------------------------------------------------- hands ---------------- */

  /**
   * Send an input event and wait until the page has taken it. Chrome hands mouse input to the page on its
   * next frame; nothing here draws frames on its own, so keep asking for one until the event is acknowledged.
   */
  async input(method, params) {
    let done = false;
    const sent = this.page.send(method, params).finally(() => (done = true));
    while (!done) {
      await Promise.race([sent.catch(() => {}), sleep(12)]);
      if (!done) await this.page.send("Runtime.evaluate", { expression: "window.__promo && window.__promo.kick()" }).catch(() => {});
    }
    return sent;
  }

  async rect(sel) {
    const r = await this.js((s) => {
      const el = window.__promo.find(s);
      if (!el) return null;
      const v = el.getBoundingClientRect();
      if (v.top < 0 || v.bottom > innerHeight) el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const b = el.getBoundingClientRect();
      return { x: b.left, y: b.top, w: b.width, h: b.height };
    }, sel);
    if (!r) throw new Error(`[${this.id}] no visible element for ${sel}`);
    return r;
  }

  has(sel) {
    return this.js((s) => !!window.__promo.find(s), sel);
  }

  /** Glide the cursor to a selector or point. */
  async moveTo(target, seconds = 0.55, { dx = 0, dy = 0 } = {}) {
    let x, y;
    if (typeof target === "string") {
      const r = await this.rect(target);
      x = r.x + r.w / 2 + dx;
      y = r.y + r.h / 2 + dy;
    } else ({ x, y } = target);
    await this.js((x, y, ms) => window.__promo.overlay.cursorTo(x, y, ms), x, y, seconds * 1000);
    await this.run(seconds, async () => {
      const p = await this.js(() => window.__promo.overlay.cursorPos());
      await this.input("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
    });
    await this.input("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    return { x, y };
  }

  async click(target, { move = 0.55, hold = 0.12, after = 0.35, dx = 0, dy = 0 } = {}) {
    const { x, y } = await this.moveTo(target, move, { dx, dy });
    await this.js(() => window.__promo.overlay.ripple());
    await this.input("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
    await this.run(hold);
    await this.input("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
    await this.run(after);
  }

  /** Press-drag-release between two points (free camera orbit, sliders). */
  async drag(from, to, seconds = 1.2, { button = "left", modifiers = 0 } = {}) {
    const a = await this.moveTo(from, 0.5);
    const buttons = button === "right" ? 2 : 1;
    await this.input("Input.dispatchMouseEvent", { type: "mousePressed", x: a.x, y: a.y, button, buttons, clickCount: 1, modifiers });
    let b = to;
    if (typeof to === "string") {
      const r = await this.rect(to);
      b = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    }
    await this.js((x, y, ms) => window.__promo.overlay.cursorTo(x, y, ms), b.x, b.y, seconds * 1000);
    await this.run(seconds, async () => {
      const p = await this.js(() => window.__promo.overlay.cursorPos());
      await this.input("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, button, buttons, modifiers });
    });
    await this.input("Input.dispatchMouseEvent", { type: "mouseReleased", x: b.x, y: b.y, button, buttons: 0, clickCount: 1, modifiers });
  }

  async wheel(deltaY, at = null) {
    const p = at ?? (await this.js(() => window.__promo.overlay.cursorPos()));
    await this.input("Input.dispatchMouseEvent", { type: "mouseWheel", x: p.x, y: p.y, deltaX: 0, deltaY });
  }

  /** Press a key. `label` shows a keycap badge with that caption (pass false for a silent press). */
  async key(k, label = "", { cap = null, after = 0.4, ms = 1500 } = {}) {
    const d = keyDef(k);
    if (label !== false) await this.js((keys, text, ms) => window.__promo.overlay.keys(keys, text, ms), [cap ?? (d.key.length === 1 ? d.key.toUpperCase() : d.key === "Escape" ? "Esc" : d.key)], label, ms);
    const base = { key: d.key, code: d.code, windowsVirtualKeyCode: d.vk, nativeVirtualKeyCode: d.vk };
    await this.input("Input.dispatchKeyEvent", { type: d.text ? "keyDown" : "rawKeyDown", ...base, ...(d.text ? { text: d.text } : {}) });
    await this.run(0.08);
    await this.input("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    await this.run(after);
  }

  /** Type into the focused field, a character every few frames. */
  async type(text, { cps = 14 } = {}) {
    for (const ch of text) {
      await this.page.send("Input.insertText", { text: ch });
      await this.run(1 / cps);
    }
  }

  /** Click a text field, replace whatever is in it, and type `text`. */
  async fill(sel, text, { cps = 14 } = {}) {
    await this.click(sel, { after: 0.15 });
    await this.js((s) => {
      const el = window.__promo.find(s);
      el.focus();
      el.select?.();
      return true;
    }, sel);
    await this.run(0.15);
    await this.type(text, { cps });
  }

  /**
   * Drag a range slider to a value. The thumb is dragged with the real mouse; if the browser lands a step
   * off, the value is corrected and the input/change events are sent so the app sees the exact figure.
   */
  async slide(sel, value, seconds = 0.9) {
    const info = await this.js((s) => {
      const el = window.__promo.find(s);
      if (!el) return null;
      el.scrollIntoView({ block: "nearest" });
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, min: Number(el.min || 0), max: Number(el.max || 100), value: Number(el.value) };
    }, sel);
    if (!info) throw new Error(`[${this.id}] no slider for ${sel}`);
    const inset = 8; // half a thumb: the thumb's centre travels between the insets
    const xOf = (v) => info.x + inset + ((v - info.min) / (info.max - info.min || 1)) * (info.w - inset * 2);
    const y = info.y + info.h / 2;
    await this.drag({ x: xOf(info.value), y }, { x: xOf(value), y }, seconds);
    await this.js(
      (s, v) => {
        const el = window.__promo.find(s);
        if (Number(el.value) !== v) {
          el.value = String(v);
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      },
      sel,
      value,
    );
    await this.run(0.25);
  }

  /**
   * Pick an option in a native <select>. The popup is drawn by the OS and never reaches a screenshot, so
   * the cursor clicks the control for show and the value is set directly (with input/change events).
   */
  async choose(sel, value, { after = 0.5 } = {}) {
    await this.moveTo(sel, 0.5);
    await this.ov("ripple");
    await this.run(0.25);
    const ok = await this.js(
      (s, v) => {
        const el = window.__promo.find(s);
        const opt = [...el.options].find((o) => o.value === v || o.textContent.trim() === v);
        if (!opt) return false;
        el.value = opt.value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      },
      sel,
      value,
    );
    if (!ok) throw new Error(`[${this.id}] no option "${value}" in ${sel}`);
    await this.run(after);
  }

  /** Smoothly scroll a container (or the element's nearest scrolling ancestor) by `dy` CSS pixels. */
  async scroll(sel, dy, seconds = 0.8) {
    const n = Math.max(1, Math.round(seconds * this.fps));
    await this.js((s) => {
      let el = window.__promo.find(s);
      while (el && !(el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      window.__promoScroll = { el: el ?? document.scrollingElement, from: (el ?? document.scrollingElement).scrollTop };
      return true;
    }, sel);
    await this.run(seconds, async (i) => {
      const k = (i + 1) / n;
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      await this.js((dy, e) => ((window.__promoScroll.el.scrollTop = window.__promoScroll.from + dy * e), true), dy, e);
    });
  }

  /** Scroll so an element is comfortably in view (centred), smoothly. */
  async reveal(sel, seconds = 0.7) {
    const dy = await this.js((s) => {
      const el = window.__promo.find(s);
      if (!el) return null;
      let box = el.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      if (!box) return 0;
      const r = el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      return Math.round(r.top + r.height / 2 - (b.top + b.height / 2));
    }, sel);
    if (dy === null) throw new Error(`[${this.id}] nothing to reveal for ${sel}`);
    if (Math.abs(dy) > 24) await this.scroll(sel, dy, seconds);
  }

  /* ----------------------------------------------------------------- overlay -------------- */

  ov(method, ...args) {
    return this.js((m, a) => (window.__promo.overlay[m](...a), true), method, args);
  }
  /** Chapter title, top left of the arena by default; `pos` (CSS) moves it for full-screen UIs. */
  chapter(n, title, sub, seconds = 3.6, pos = null) {
    this.marks.push({ t: this.time, chapter: title });
    return this.ov("chapter", n, title, sub, seconds * 1000, pos);
  }
  label(title, text, pos, seconds = 3) {
    return this.ov("label", title, text, pos, seconds * 1000);
  }
  /** A label placed beside an element. side: "right" | "left" | "above" | "below". */
  async note(sel, title, text, { side = "right", seconds = 3, spot = true, pad = 8, dim = true, gap = 18 } = {}) {
    const r = await this.rect(sel);
    if (spot) await this.ov("spot", sel, pad, seconds * 1000, dim);
    const W = this.width;
    const H = this.height;
    let pos;
    if (side === "right") pos = { left: Math.min(W - 440, r.x + r.w + gap) + "px", top: Math.max(12, Math.min(H - 120, r.y)) + "px" };
    else if (side === "left") pos = { right: Math.min(W - 60, W - r.x + gap) + "px", top: Math.max(12, Math.min(H - 120, r.y)) + "px" };
    else if (side === "above") pos = { left: Math.max(12, Math.min(W - 440, r.x)) + "px", bottom: H - r.y + gap + "px" };
    else pos = { left: Math.max(12, Math.min(W - 440, r.x)) + "px", top: Math.min(H - 90, r.y + r.h + gap) + "px" };
    await this.ov("label", title, text, pos, seconds * 1000);
  }
  spot(sel, seconds = 3, { pad = 8, dim = true } = {}) {
    return this.ov("spot", sel, pad, seconds * 1000, dim);
  }
  tag(name, kind, text, color, seconds = 3.2) {
    return this.ov("tag", name, kind, text, color, seconds * 1000);
  }
  card(spec, seconds) {
    return this.ov("card", spec, seconds ? seconds * 1000 : 0);
  }
  async fadeOut(seconds = 0.5) {
    await this.ov("fade", true, seconds);
    await this.run(seconds + 0.05);
  }
  async fadeIn(seconds = 0.5) {
    await this.ov("fade", false, seconds);
    await this.run(seconds + 0.05);
  }
  /** Go black instantly (before a goto, so the cut lands on black). */
  async black(on = true) {
    await this.ov("fade", on, 0);
    await this.#step(0);
  }

  /* ----------------------------------------------------------------- narration ------------ */

  /** Start a narration line at this moment. Returns a handle for until(). */
  say(id) {
    const n = this.narration[id];
    if (!n) throw new Error(`[${this.id}] no narration line "${id}"`);
    const cue = { id, t: this.time, duration: n.duration, end: this.time + n.duration };
    // Lines must not overlap: push this one back if the previous is still talking.
    const prev = this.cues[this.cues.length - 1];
    if (prev && prev.end + 0.25 > cue.t) {
      cue.t = prev.end + 0.25;
      cue.end = cue.t + n.duration;
    }
    this.cues.push(cue);
    return cue;
  }
  /** Film until a narration line has finished (plus a breath). */
  async until(cue, pad = 0.35) {
    const left = cue.end + pad - this.time;
    if (left > 0) await this.run(left);
  }
  /** say + until. */
  async speak(id, pad = 0.35) {
    await this.until(this.say(id), pad);
  }
  mark(name) {
    this.marks.push({ t: this.time, name });
  }

  /** A still for review (JPEG at CSS-pixel size). Drafts only; a take ignores it. */
  async shot(name, { always = false } = {}) {
    if (!this.draft && !always) return null;
    const { data } = await this.page.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 80,
      clip: { x: 0, y: 0, width: this.width, height: this.height, scale: 1 / this.scale },
    });
    const file = path.join(OUT, "shots", `${this.id}-${String(++this.shots).padStart(2, "0")}-${name}.jpg`);
    writeFileSync(file, Buffer.from(data, "base64"));
    return file;
  }

  /* ----------------------------------------------------------------- audio ---------------- */

  async #flushAudio() {
    if (this.draft || !this.docRanges.length) return;
    const want = Math.round(this.docRanges.reduce((s, [a, b]) => s + (b - a), 0) * 48000);
    let got = 0;
    const has = await this.js(`!!(window.__promo && window.__promo.hasAudio())`).catch(() => false);
    if (has) {
      const t = Date.now();
      const info = await this.js((ranges) => window.__promo.renderAudio(ranges), this.docRanges);
      for (let i = 0; i < info.chunks; i++) {
        const b64 = await this.js((i) => window.__promo.audioChunk(i), i);
        const buf = Buffer.from(b64, "base64");
        writeSync(this.pcmFd, buf);
        got += buf.length / 4;
      }
      console.log(`[${this.id}] audio: ${(got / 48000).toFixed(1)}s rendered in ${((Date.now() - t) / 1000).toFixed(1)}s, peak ${info.peak.toFixed(2)}`);
    }
    if (got < want) writeSync(this.pcmFd, Buffer.alloc((want - got) * 4));
    this.pcmFrames += Math.max(got, want);
    this.docRanges = [];
  }

  async finish() {
    const errors = await this.js(`window.__promo ? window.__promo.errors : []`).catch(() => []);
    if (errors.length) console.warn(`[${this.id}] page errors:`, [...new Set(errors)].slice(0, 8));
    await this.#flushAudio();
    const meta = { id: this.id, fps: this.fps, frames: this.frames, duration: this.time, cues: this.cues, marks: this.marks };
    if (!this.draft) {
      this.ff.stdin.end();
      await this.ffDone;
      closeSync(this.pcmFd);
      const wav = path.join(OUT, "scenes", `${this.id}.wav`);
      await new Promise((resolve, reject) => {
        const p = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "s16le", "-ar", "48000", "-ac", "2", "-i", this.pcmPath, wav], { stdio: "inherit" });
        p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("pcm->wav failed"))));
      });
      writeFileSync(path.join(OUT, "scenes", `${this.id}.json`), JSON.stringify(meta, null, 2));
    } else writeFileSync(path.join(OUT, "scenes", `${this.id}.draft.json`), JSON.stringify(meta, null, 2));
    await this.closeChrome();
    const real = (Date.now() - this.t0) / 1000;
    console.log(`[${this.id}] ${this.draft ? "draft" : "filmed"} ${this.time.toFixed(1)}s (${this.frames} frames) in ${real.toFixed(0)}s`);
    return meta;
  }

  async abort() {
    try {
      this.ff?.stdin.destroy();
      this.ff?.kill("SIGKILL");
    } catch {
      /* ignore */
    }
    await this.closeChrome?.();
  }
}
