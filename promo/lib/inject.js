// Injected into the page before any of its scripts run (the stage prepends `window.__promoCfg = {...}`).
//
// 1. A virtual clock. performance.now, Date, requestAnimationFrame, setTimeout and setInterval all follow a
//    clock that only moves when the stage calls __promo.step(ms), so every captured frame is exactly 1/fps
//    apart no matter how long the screenshot took. CSS animations and transitions are paused and seeked to it.
// 2. Seeded Math.random, so a take is repeatable.
// 3. Game audio rendered offline: `AudioContext` becomes an OfflineAudioContext whose currentTime is the
//    virtual clock. The sound engine schedules as usual; __promo.renderAudio() renders the whole timeline
//    afterwards, sample-accurate to the frames.
// 4. Honest Jev latency: /api/decide answers are held until the virtual clock has advanced by the time the
//    request really took, so latency on screen is the real figure even though capture runs slower than life.
// 5. The overlay: cursor, click ripples, key badges, labels, spotlights and title cards drawn over the page.
//    All overlay DOM is built with createElement/textContent; no markup strings.
(() => {
  if (window.__promo) return;
  const cfg = Object.assign({ seed: 1, epoch: 1796212800000, audioSeconds: 0, sampleRate: 48000 }, window.__promoCfg || {});

  /* ------------------------------------------------------------------ clock ---------------- */
  let vnow = 0;
  const realNow = performance.now.bind(performance);
  // Inside one step the clock creeps forward with real time (never past the next frame), so code that
  // works in time slices ("yield after 12 ms") still yields instead of running as one endless task.
  let stepReal = realNow();
  performance.now = () => vnow + Math.min(15, Math.max(0, realNow() - stepReal));
  const RealDate = Date;
  let seedOnce = null;
  class VDate extends RealDate {
    constructor(...a) {
      if (a.length === 0) super(cfg.epoch + vnow);
      else super(...a);
    }
    static now() {
      if (seedOnce !== null) {
        const s = seedOnce;
        seedOnce = null;
        return s;
      }
      return cfg.epoch + Math.floor(vnow);
    }
  }
  window.Date = VDate;

  const timers = new Map();
  let timerId = 1;
  const realSetTimeout = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms = 0, ...args) => {
    const id = timerId++;
    timers.set(id, { at: vnow + Math.max(0, Number(ms) || 0), fn, args, every: null });
    return id;
  };
  window.setInterval = (fn, ms = 0, ...args) => {
    const id = timerId++;
    const every = Math.max(1, Number(ms) || 0);
    timers.set(id, { at: vnow + every, fn, args, every });
    return id;
  };
  window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);

  let rafQueue = [];
  let rafId = 1;
  // The real one is still needed: Chrome delivers mouse input on the next frame, and with the page's own
  // requestAnimationFrame replaced nothing would ever ask for one (a mouse move then hangs for minutes
  // unless a screenshot happens to force a frame). Every step asks for a real frame; see step().
  const realRaf = window.requestAnimationFrame.bind(window);
  const noop = () => {};
  window.requestAnimationFrame = (fn) => {
    const id = rafId++;
    rafQueue.push({ id, fn });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafQueue = rafQueue.filter((r) => r.id !== id);
  };

  /* ------------------------------------------------------------------ random --------------- */
  let rngState = cfg.seed >>> 0 || 1;
  Math.random = () => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ------------------------------------------------------------------ audio ---------------- */
  const audio = { ctx: null, chunks: [] };
  if (cfg.audioSeconds > 0 && window.OfflineAudioContext) {
    const Offline = window.OfflineAudioContext;
    class VirtualAudioContext extends Offline {
      constructor() {
        super({ numberOfChannels: 2, length: Math.ceil(cfg.audioSeconds * cfg.sampleRate), sampleRate: cfg.sampleRate });
        audio.ctx = this;
      }
      get currentTime() {
        return vnow / 1000;
      }
      get state() {
        return "running";
      }
      resume() {
        return Promise.resolve();
      }
      suspend() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    window.AudioContext = VirtualAudioContext;
    window.webkitAudioContext = VirtualAudioContext;
    // start()/stop() with no time mean "now"; on an offline context "now" would be zero.
    for (const C of [window.AudioScheduledSourceNode, window.AudioBufferSourceNode, window.OscillatorNode, window.ConstantSourceNode]) {
      if (!C) continue;
      for (const m of ["start", "stop"]) {
        if (!Object.prototype.hasOwnProperty.call(C.prototype, m)) continue;
        const orig = C.prototype[m];
        C.prototype[m] = function (when, ...rest) {
          const t = Math.max(Number(when) || 0, vnow / 1000);
          return orig.call(this, t, ...rest);
        };
      }
    }
  }

  /** Render the timeline and keep the requested [start, end] second ranges as one 16-bit stereo PCM, base64 in chunks. */
  async function renderAudio(ranges) {
    if (!audio.ctx) return null;
    const buf = await audio.ctx.startRendering();
    const sr = buf.sampleRate;
    const L = buf.getChannelData(0);
    const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
    let total = 0;
    const spans = ranges.map(([a, b]) => {
      const s = Math.max(0, Math.round(a * sr));
      const e = Math.min(buf.length, Math.round(b * sr));
      total += Math.max(0, e - s);
      return [s, e];
    });
    const pcm = new Int16Array(total * 2);
    let o = 0;
    let peak = 0;
    for (const [s, e] of spans) {
      for (let i = s; i < e; i++) {
        const l = Math.max(-1, Math.min(1, L[i]));
        const r = Math.max(-1, Math.min(1, R[i]));
        peak = Math.max(peak, Math.abs(l), Math.abs(r));
        pcm[o++] = l * 32767;
        pcm[o++] = r * 32767;
      }
    }
    const bytes = new Uint8Array(pcm.buffer);
    const chunks = [];
    const CH = 3 * 1024 * 512;
    for (let i = 0; i < bytes.length; i += CH) {
      let s = "";
      const part = bytes.subarray(i, Math.min(bytes.length, i + CH));
      for (let j = 0; j < part.length; j += 0x8000) s += String.fromCharCode.apply(null, part.subarray(j, j + 0x8000));
      chunks.push(btoa(s));
    }
    audio.chunks = chunks;
    return { sampleRate: sr, frames: total, chunks: chunks.length, peak };
  }

  /* ------------------------------------------------------------------ Jev latency ---------- */
  const waiters = [];
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    if (!/\/api\/decide/.test(url)) return realFetch(input, init);
    // Only a take that is about Jev may call it. Everywhere else the page's boot match would otherwise spend
    // API calls off camera and drag the server's latency statistics (shown in the HUD) with whatever load
    // the capture machine is under. A refused call makes the bot fall back to its baseline for that decision.
    if (!window.__promoAllowJev) throw new TypeError("Jev is off for this take");
    const r0 = realNow();
    const v0 = vnow;
    let res;
    let err;
    try {
      res = await realFetch(input, init);
    } catch (e) {
      err = e;
    }
    const took = realNow() - r0;
    if (vnow < v0 + took) await new Promise((resolve) => waiters.push({ at: v0 + took, resolve }));
    if (err) throw err;
    return res;
  };

  /* ------------------------------------------------------------------ CSS animations ------- */
  const animStart = new WeakMap();
  function syncAnimations() {
    let list;
    try {
      list = document.getAnimations();
    } catch {
      return;
    }
    for (const a of list) {
      let v0 = animStart.get(a);
      if (v0 === undefined) {
        v0 = vnow - (Number(a.currentTime) || 0);
        animStart.set(a, v0);
      }
      const t = vnow - v0;
      try {
        const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
        if (Number.isFinite(end) && t >= end) a.finish();
        else {
          if (a.playState !== "paused") a.pause();
          a.currentTime = t;
        }
      } catch {
        /* an animation that went away mid-loop */
      }
    }
  }

  /* ------------------------------------------------------------------ step ----------------- */
  const errors = [];
  window.addEventListener("error", (e) => errors.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push("unhandled: " + String(e.reason && e.reason.message ? e.reason.message : e.reason)));

  function step(ms) {
    vnow += ms;
    stepReal = realNow();
    realRaf(noop);
    // Timers that were due before this step started (a zero-delay timer set during the step waits for the next).
    const due = [...timers.entries()].filter(([, t]) => t.at <= vnow).sort((a, b) => a[1].at - b[1].at);
    for (const [id, t] of due) {
      if (!timers.has(id)) continue;
      if (t.every) t.at = Math.max(vnow, t.at + t.every);
      else timers.delete(id);
      try {
        if (typeof t.fn === "function") t.fn(...t.args);
      } catch (e) {
        errors.push("timer: " + (e && e.message));
      }
    }
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].at <= vnow) waiters.splice(i, 1)[0].resolve();
    }
    const q = rafQueue;
    rafQueue = [];
    for (const r of q) {
      try {
        r.fn(vnow);
      } catch (e) {
        errors.push("raf: " + (e && e.message));
      }
    }
    overlay.tick();
    syncAnimations();
    return vnow;
  }

  /* ------------------------------------------------------------------ overlay -------------- */
  /** h("div", "cls", "text" | [children]) */
  function h(tag, cls, content) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (typeof content === "string") el.textContent = content;
    else if (Array.isArray(content)) for (const c of content) if (c) el.appendChild(c);
    return el;
  }

  const overlay = (() => {
    let root = null;
    let cursor = null;
    let fadeEl = null;
    let cursorPos = { x: 640, y: 420 };
    let move = null;
    const CSS = `
      #promo-ov { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; font-family: Inter, system-ui, sans-serif; color: #fff; overflow: hidden; }
      #promo-ov * { box-sizing: border-box; }
      .pv-cursor { position: absolute; left: 0; top: 0; width: 26px; height: 26px; margin: -3px 0 0 -5px; opacity: 0; transition: opacity .2s; filter: drop-shadow(0 2px 4px rgba(0,0,0,.6)); z-index: 50; }
      .pv-cursor.on { opacity: 1; }
      .pv-ripple { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; border: 3px solid #ffd23f; animation: pv-ripple .55s ease-out forwards; z-index: 49; }
      @keyframes pv-ripple { from { transform: scale(.4); opacity: 1; } to { transform: scale(4.2); opacity: 0; } }
      .pv-keys { position: absolute; left: 50%; bottom: 86px; transform: translateX(-50%); display: flex; gap: 10px; align-items: center; animation: pv-pop .28s cubic-bezier(.2,1.4,.4,1) both; z-index: 40; }
      .pv-keys.out { animation: pv-out .25s ease-in both; }
      .pv-key { min-width: 46px; height: 46px; padding: 0 14px; border-radius: 9px; background: linear-gradient(#fdfdfd,#d9dde6); color: #10131a; font: 800 22px/46px "JetBrains Mono", ui-monospace, monospace; text-align: center; box-shadow: 0 4px 0 #8a90a0, 0 8px 18px rgba(0,0,0,.55); }
      .pv-keytext { font: 800 20px Inter, sans-serif; letter-spacing: .02em; padding: 8px 14px; border-radius: 9px; background: rgba(10,12,18,.82); border: 1px solid rgba(255,255,255,.14); text-shadow: 0 1px 2px #000; }
      @keyframes pv-pop { from { opacity: 0; transform: translateX(-50%) translateY(14px) scale(.9); } to { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); } }
      @keyframes pv-out { from { opacity: 1; } to { opacity: 0; transform: translateX(-50%) translateY(8px); } }
      .pv-label { position: absolute; padding: 9px 16px 10px; border-radius: 10px; background: rgba(8,10,16,.9); border: 1px solid rgba(255,210,63,.55); box-shadow: 0 8px 26px rgba(0,0,0,.55); max-width: 430px; animation: pv-fadeup .3s ease-out both; z-index: 30; }
      .pv-label.out { animation: pv-fade-out .25s ease-in both; }
      .pv-label b { display: block; font: 800 12px Inter, sans-serif; letter-spacing: .16em; text-transform: uppercase; color: #ffd23f; margin-bottom: 3px; }
      .pv-label span { font: 600 17px/1.3 Inter, sans-serif; color: #f1f4fa; }
      @keyframes pv-fadeup { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
      @keyframes pv-fade-out { from { opacity: 1; } to { opacity: 0; } }
      .pv-spot { position: absolute; border-radius: 12px; border: 3px solid #ffd23f; box-shadow: 0 0 0 9999px rgba(4,6,10,.5), 0 0 26px rgba(255,210,63,.75); animation: pv-fade-in .3s ease-out both; z-index: 20; }
      .pv-spot.nodim { box-shadow: 0 0 22px rgba(255,210,63,.8); }
      .pv-spot.out { animation: pv-fade-out .25s ease-in both; }
      @keyframes pv-fade-in { from { opacity: 0; } to { opacity: 1; } }
      .pv-chapter { position: absolute; left: 340px; top: 112px; animation: pv-chap-in .45s cubic-bezier(.2,.9,.3,1) both; z-index: 35; }
      .pv-chapter.out { animation: pv-chap-out .35s ease-in both; }
      .pv-chapter i { display: inline-block; font: 800 13px Inter, sans-serif; font-style: normal; letter-spacing: .22em; color: #10131a; background: #ffd23f; padding: 4px 10px; border-radius: 4px; }
      .pv-chapter h2 { margin: 8px 0 0; font: 400 64px/0.95 Bangers, Inter, sans-serif; letter-spacing: .03em; text-shadow: 0 3px 0 #000, 0 0 28px rgba(0,0,0,.8); }
      .pv-chapter p { margin: 6px 0 0; font: 600 19px Inter, sans-serif; color: #dfe5f0; text-shadow: 0 1px 3px #000, 0 0 12px #000; max-width: 560px; }
      @keyframes pv-chap-in { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      @keyframes pv-chap-out { from { opacity: 1; } to { opacity: 0; transform: translateX(-24px); } }
      .pv-card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: radial-gradient(ellipse at 50% 40%, #1b2130 0%, #0a0c12 62%, #050608 100%); z-index: 60; animation: pv-fade-in .4s ease-out both; }
      .pv-card.clear { background: radial-gradient(ellipse at 50% 50%, rgba(5,6,10,.35) 0%, rgba(5,6,10,.82) 100%); }
      .pv-card.out { animation: pv-fade-out .4s ease-in both; }
      .pv-card .kick { font: 800 16px Inter, sans-serif; letter-spacing: .34em; text-transform: uppercase; color: #ffd23f; animation: pv-fadeup .5s .1s ease-out both; }
      .pv-card h1 { margin: 10px 0 0; font: 400 150px/0.92 Bangers, Inter, sans-serif; letter-spacing: .04em; color: #fff; text-shadow: 0 6px 0 #c2261b, 0 12px 0 #000, 0 0 60px rgba(255,90,40,.45); animation: pv-slam .5s cubic-bezier(.2,1.5,.4,1) both; }
      .pv-card h1.mid { font-size: 96px; text-shadow: 0 4px 0 #c2261b, 0 8px 0 #000; }
      .pv-card .sub { margin-top: 18px; font: 600 26px/1.35 Inter, sans-serif; color: #dfe5f0; max-width: 900px; animation: pv-fadeup .5s .25s ease-out both; text-shadow: 0 2px 6px #000; }
      .pv-card .mono { margin-top: 22px; font: 700 22px/1.5 "JetBrains Mono", ui-monospace, monospace; color: #7cf0c8; background: rgba(0,0,0,.55); border: 1px solid rgba(124,240,200,.35); padding: 12px 20px; border-radius: 10px; text-align: left; white-space: pre; animation: pv-fadeup .5s .4s ease-out both; }
      .pv-card ul { list-style: none; padding: 0; margin: 22px 0 0; display: grid; grid-template-columns: repeat(2, auto); gap: 9px 48px; text-align: left; animation: pv-fadeup .5s .3s ease-out both; }
      .pv-card li { font: 600 21px Inter, sans-serif; color: #e8ecf5; display: flex; align-items: center; gap: 10px; }
      .pv-card kbd { display: inline-block; min-width: 34px; padding: 3px 9px; border-radius: 6px; background: #e9ecf3; color: #10131a; font: 800 16px "JetBrains Mono", monospace; text-align: center; box-shadow: 0 3px 0 #8a90a0; }
      @keyframes pv-slam { from { opacity: 0; transform: scale(1.7); } to { opacity: 1; transform: scale(1); } }
      .pv-flash { position: absolute; inset: 0; background: #fff; z-index: 70; animation: pv-fade-out .35s ease-out both; }
      .pv-fade { position: absolute; inset: 0; background: #000; z-index: 80; opacity: 0; transition: opacity var(--d, .5s) linear; }
      .pv-fade.on { opacity: 1; }
      .pv-tag { position: absolute; left: 44px; bottom: 150px; animation: pv-chap-in .4s cubic-bezier(.2,.9,.3,1) both; z-index: 35; }
      .pv-tag.out { animation: pv-chap-out .3s ease-in both; }
      .pv-tag h3 { margin: 0; font: 400 72px/0.9 Bangers, Inter, sans-serif; letter-spacing: .04em; text-shadow: 0 4px 0 #000, 0 0 30px rgba(0,0,0,.85); }
      .pv-tag p { margin: 4px 0 0; font: 800 15px Inter, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: #10131a; background: var(--c, #ffd23f); display: inline-block; padding: 4px 10px; border-radius: 4px; }
      .pv-tag em { display: block; margin-top: 8px; font: 600 19px Inter, sans-serif; font-style: normal; color: #eef2f8; text-shadow: 0 1px 3px #000, 0 0 14px #000; max-width: 520px; }
      .pv-bars::before, .pv-bars::after { content: ""; position: absolute; left: 0; right: 0; height: 0; background: #000; z-index: 55; transition: height .5s ease; }
      .pv-bars::before { top: 0; } .pv-bars::after { bottom: 0; }
      .pv-bars.on::before, .pv-bars.on::after { height: 62px; }
    `;
    function ensure() {
      if (root && root.isConnected) return root;
      if (!document.body) return null;
      const style = document.createElement("style");
      style.textContent = CSS;
      document.head.appendChild(style);
      root = h("div", "pv-bars");
      root.id = "promo-ov";
      const NS = "http://www.w3.org/2000/svg";
      cursor = document.createElementNS(NS, "svg");
      cursor.setAttribute("class", "pv-cursor");
      cursor.setAttribute("viewBox", "0 0 24 24");
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", "M5 3l14 9-6 1.5 3.5 7-2.6 1.3-3.5-7L6 19z");
      path.setAttribute("fill", "#fff");
      path.setAttribute("stroke", "#10131a");
      path.setAttribute("stroke-width", "1.6");
      path.setAttribute("stroke-linejoin", "round");
      cursor.appendChild(path);
      fadeEl = h("div", "pv-fade");
      root.append(cursor, fadeEl);
      document.documentElement.appendChild(root);
      placeCursor();
      return root;
    }
    function placeCursor() {
      if (cursor) cursor.style.transform = `translate(${cursorPos.x}px, ${cursorPos.y}px)`;
    }
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    function tick() {
      if (!ensure()) return;
      if (move) {
        const k = Math.min(1, (vnow - move.t0) / move.ms);
        const e = ease(k);
        // A slight arc reads as a hand, not a robot.
        const arc = Math.sin(Math.PI * k) * move.arc;
        cursorPos = { x: move.from.x + (move.to.x - move.from.x) * e + move.nx * arc, y: move.from.y + (move.to.y - move.from.y) * e + move.ny * arc };
        placeCursor();
        if (k >= 1) move = null;
      }
      for (const el of [...root.querySelectorAll("[data-until]")]) {
        const until = Number(el.dataset.until);
        if (vnow >= until + 400) el.remove();
        else if (vnow >= until) el.classList.add("out");
      }
    }
    function add(el, style, ms) {
      if (!ensure()) return null;
      if (style) for (const [k, v] of Object.entries(style)) k.startsWith("--") ? el.style.setProperty(k, v) : (el.style[k] = v);
      if (ms) el.dataset.until = String(vnow + ms);
      root.appendChild(el);
      return el;
    }
    function drop(cls) {
      if (root) for (const el of root.querySelectorAll("." + cls)) el.remove();
    }
    function rectOf(sel) {
      const el = typeof sel === "string" ? find(sel) : sel;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    return {
      tick,
      ensure,
      rectOf,
      cursorTo(x, y, ms) {
        ensure();
        cursor.classList.add("on");
        const dx = x - cursorPos.x;
        const dy = y - cursorPos.y;
        const d = Math.hypot(dx, dy) || 1;
        move = { from: { ...cursorPos }, to: { x, y }, t0: vnow, ms: Math.max(1, ms), nx: -dy / d, ny: dx / d, arc: Math.min(26, d * 0.06) };
      },
      cursorPos: () => cursorPos,
      cursorShow(on) {
        ensure();
        cursor.classList.toggle("on", on);
      },
      ripple() {
        add(h("div", "pv-ripple"), { left: cursorPos.x + "px", top: cursorPos.y + "px" }, 600);
      },
      keys(keys, text, ms = 1400) {
        drop("pv-keys");
        add(h("div", "pv-keys", [...keys.map((k) => h("div", "pv-key", k)), text ? h("div", "pv-keytext", text) : null]), null, ms);
      },
      label(title, text, pos, ms = 3000) {
        return add(h("div", "pv-label", [title ? h("b", "", title) : null, h("span", "", text)]), pos, ms);
      },
      spot(sel, pad = 8, ms = 3000, dim = true) {
        const r = rectOf(sel);
        if (!r) return false;
        add(h("div", "pv-spot" + (dim ? "" : " nodim")), { left: r.x - pad + "px", top: r.y - pad + "px", width: r.w + pad * 2 + "px", height: r.h + pad * 2 + "px" }, ms);
        return true;
      },
      chapter(n, title, sub, ms = 3600, pos = null) {
        drop("pv-chapter");
        add(h("div", "pv-chapter", [h("i", "", n), h("h2", "", title), sub ? h("p", "", sub) : null]), pos, ms);
      },
      tag(name, kind, text, color, ms = 3200) {
        drop("pv-tag");
        add(h("div", "pv-tag", [h("h3", "", name), h("p", "", kind), text ? h("em", "", text) : null]), color ? { "--c": color } : null, ms);
      },
      /** spec: { kick, title, mid, sub, mono, keys: [[key, label]...], clear } */
      card(spec, ms) {
        drop("pv-card");
        const kids = [
          spec.kick ? h("div", "kick", spec.kick) : null,
          spec.title ? h("h1", spec.mid ? "mid" : "", spec.title) : null,
          spec.sub ? h("div", "sub", spec.sub) : null,
          spec.keys ? h("ul", "", spec.keys.map(([k, label]) => h("li", "", [h("kbd", "", k), h("span", "", label)]))) : null,
          spec.mono ? h("div", "mono", spec.mono) : null,
        ];
        return add(h("div", "pv-card" + (spec.clear ? " clear" : ""), kids), null, ms);
      },
      flash() {
        add(h("div", "pv-flash"), null, 400);
      },
      fade(on, seconds = 0.5) {
        ensure();
        fadeEl.style.setProperty("--d", seconds + "s");
        fadeEl.classList.toggle("on", on);
      },
      bars(on) {
        ensure();
        root.classList.toggle("on", on);
      },
      clear() {
        if (!root) return;
        for (const el of [...root.children]) if (el !== cursor && el !== fadeEl) el.remove();
      },
    };
  })();

  /** querySelector with two extras: `text=Label` (smallest visible element whose text is/contains it) and `sel >> text=Label`. */
  function find(sel) {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    let scopes = [document];
    let q = sel;
    const m = sel.match(/^(.*?)\s*>>\s*(.*)$/);
    if (m) {
      scopes = [...document.querySelectorAll(m[1])].filter(visible);
      q = m[2];
    }
    if (q.startsWith("text=")) {
      const want = q.slice(5).trim().toLowerCase();
      let best = null;
      for (const s of scopes) {
        for (const el of s.querySelectorAll("*")) {
          if (el.closest("#promo-ov") || !visible(el)) continue;
          const t = (el.textContent || "").trim().toLowerCase();
          if (!t) continue;
          const exact = t === want;
          if (!exact && !t.includes(want)) continue;
          const score = (exact ? 0 : 1000) + t.length + (/^(BUTTON|A|LABEL|SUMMARY)$/.test(el.tagName) ? -0.5 : 0);
          if (!best || score < best.score) best = { el, score };
        }
      }
      return best ? best.el : null;
    }
    for (const s of scopes) for (const el of s.querySelectorAll(q)) if (visible(el)) return el;
    return null;
  }

  /* ------------------------------------------------------------------ fast-forward --------- */
  // Off camera nobody sees the frame, and drawing it is nearly all of a step's cost. While skipping, the
  // arena's render call is a no-op; the sim, camera, effects and audio scheduling all still advance.
  let skipping = false;
  function hookRender() {
    const sc = window.__s1 && window.__s1.scene;
    if (!sc || sc.__promoHooked) return;
    const render = sc.render.bind(sc);
    sc.render = () => {
      if (!skipping) render();
    };
    sc.__promoHooked = true;
  }
  /** Run n steps in one go (no rendering). Real async work (fetches) cannot land inside the batch. */
  function steps(n, ms) {
    hookRender();
    skipping = true;
    try {
      for (let i = 0; i < n; i++) step(ms);
    } finally {
      skipping = false;
    }
    return vnow;
  }

  window.__promo = {
    cfg,
    step,
    steps,
    now: () => vnow,
    realNow,
    realSetTimeout,
    overlay,
    find,
    errors,
    renderAudio,
    audioChunk: (i) => audio.chunks[i],
    hasAudio: () => !!audio.ctx,
    /** The next Date.now() returns this (the arena seeds an exhibition match from Date.now()). */
    seedNext(seed) {
      seedOnce = seed;
    },
    /** Restart Math.random from a known state, so everything after this call is repeatable. */
    reseed(seed) {
      rngState = seed >>> 0 || 1;
    },
    pendingDecides: () => waiters.length,
    /** Ask the browser for a frame (flushes pending input) without moving the clock. */
    kick: () => (realRaf(noop), true),
  };
})();
