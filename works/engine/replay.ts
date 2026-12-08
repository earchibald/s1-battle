/**
 * A fight drawn from above on a 2D canvas: the arena floor with its pit, kill saws, flame vents, launch pad and shock
 * plates, each machine as an oriented chassis with its weapon, a plate and condition bar for each, the clock, blows
 * flashing. It steps the same Bout that runFight runs, so the result it resolves with is runFight's result.
 *
 * Touches the DOM only inside mountReplay.
 */
import { ARENA, padCharge, padSinceFire, pitCountdown, pitOpenAmount, pitPhase, sawPhase, sawRaise, shockCharge, shockPhase, ventLevel, ventPhase } from "../../src/sim/arena";
import type { Bot } from "../../src/sim/bot";
import type { SimEvent } from "../../src/sim/events";
import { makeRng } from "../../src/sim/math";
import type { Fighter, FightResult, ReplayHandle } from "./api";
import { Bout, type Seat } from "./fight";

export interface ReplayOptions {
  /** Fight seconds per real second. Default 2. */
  speed?: number;
  /** Open at this many seconds into the fight (for a replay that opens on the decisive second). */
  startAt?: number;
  /** Start paused. */
  paused?: boolean;
  /**
   * Draw only the first machine, large, nose up, on a bare floor with a one-metre grid: no plates, no controls, no
   * fight. For a bench that shows a build as it is put together. Nothing is simulated and `done` never resolves.
   */
  portrait?: boolean;
}

const C = {
  bg: "#0c1a16", floor: "#1b2f29", floor2: "#20372f", seam: "#2a473d", wall: "#3c5a4e", wallHi: "#6f9484",
  ink: "#e6eee3", dim: "#9db3a6", line: "#3c5a4e", amber: "#f0b63a", red: "#e2694f", good: "#7fd4a0", steel: "#c9d6cd", dark: "#07110e", arc: "#a9e2ff",
};
/** One colour a seat: the machine's body, its plate and its bar. */
const SEAT = ["#f0b63a", "#6fc3e6", "#e2694f", "#b9a2f2"];
const FONT = { head: `"Bebas Neue", "Oswald", "Arial Narrow", sans-serif`, mono: `"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace`, sans: `"IBM Plex Sans", system-ui, sans-serif` };
const SPEEDS = [1, 2, 4, 8];
const REASON: Record<FightResult["reason"], string> = { knockout: "Knockout", pit: "Into the pit", judges: "Judges' decision", draw: "No decision" };
const TAU = Math.PI * 2;

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }
interface Ring { x: number; y: number; life: number; max: number; r: number; color: string }
interface Floater { x: number; y: number; life: number; max: number; text: string; color: string; size: number }

export function mountReplay(el: HTMLElement, fighters: Fighter[], seed: number, opts: ReplayOptions = {}): ReplayHandle {
  // A portrait shows the sheet as it stands, legal or not; nothing is fought in it.
  const bout = new Bout(opts.portrait ? fighters.slice(0, 1) : fighters, seed, !!opts.portrait);
  const seats = bout.seats;
  const world = bout.world;
  let resolveDone!: (r: FightResult) => void;
  const done = new Promise<FightResult>((res) => (resolveDone = res));
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    resolveDone(bout.runToEnd());
  };

  /* ---------------------------------------------- DOM ---------------------------------------------- */
  const root = document.createElement("div");
  root.className = "works-replay";
  root.style.cssText = `position:relative;margin:0 auto;max-width:100%;background:${C.bg};border:1px solid ${C.line};border-radius:6px;overflow:hidden;user-select:none;`;
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;";
  const bar = document.createElement("div");
  bar.style.cssText = `display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 10px;border-top:1px solid ${C.line};font:12px ${FONT.mono};color:${C.dim};`;
  const mkBtn = (label: string, title: string, on: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = title;
    b.style.cssText = `font:12px ${FONT.mono};text-transform:uppercase;letter-spacing:0.06em;color:${C.ink};background:#223b33;border:1px solid ${C.line};border-radius:4px;padding:5px 9px;cursor:pointer;`;
    b.addEventListener("click", on);
    return b;
  };
  let speed = Math.max(0.25, Math.min(16, opts.speed ?? 2));
  const portrait = !!opts.portrait;
  let paused = !!opts.paused || portrait;
  const speedBtns = SPEEDS.map((s) => mkBtn(`${s}x`, `Play at ${s} times speed`, () => { speed = s; paused = false; syncBar(); kick(); }));
  const pauseBtn = mkBtn("Hold", "Hold or resume the replay", () => { paused = !paused; syncBar(); kick(); });
  const skipBtn = mkBtn("Skip to end", "Go straight to the result", () => skip());
  const label = document.createElement("span");
  label.textContent = "Speed";
  const spacer = document.createElement("span");
  spacer.style.cssText = "flex:1 1 auto;";
  bar.append(label, ...speedBtns, pauseBtn, spacer, skipBtn);
  if (portrait) root.append(canvas);
  else root.append(canvas, bar);
  el.append(root);
  function syncBar() {
    speedBtns.forEach((b, i) => {
      const on = SPEEDS[i] === speed && !paused;
      b.style.borderColor = on ? C.amber : C.line;
      b.style.color = on ? C.amber : C.ink;
    });
    pauseBtn.textContent = paused ? "Resume" : "Hold";
    pauseBtn.style.borderColor = paused ? C.amber : C.line;
    const over = bout.over;
    for (const b of [...speedBtns, pauseBtn, skipBtn]) { b.disabled = over; b.style.opacity = over ? "0.45" : "1"; b.style.cursor = over ? "default" : "pointer"; }
  }

  /* -------------------------------------------- layout --------------------------------------------- */
  const g = canvas.getContext("2d")!;
  const many = seats.length > 2;
  let W = 640, H = 760, hudH = 74, capH = 34, A = 640, ox = 0, oy = 0, sc = 32, dpr = 1;
  /** Size the canvas to its host. Returns false when nothing changed. */
  function layout(): boolean {
    const was = `${W}:${H}:${dpr}:${canvas.width}`;
    const avail = Math.max(300, Math.min(900, el.clientWidth || 640));
    const vh = typeof window !== "undefined" && window.innerHeight ? window.innerHeight : 900;
    hudH = many ? 122 : 74;
    capH = 34;
    // Keep the whole thing (plates, floor, caption, controls) inside the window, with room for a modal's own frame.
    A = Math.round(Math.max(280, Math.min(avail, vh - hudH - capH - 220)));
    if (portrait) {
      hudH = 0;
      capH = 0;
      A = Math.round(Math.max(200, Math.min(360, el.clientWidth || 320)));
    }
    W = A;
    H = hudH + A + capH;
    root.style.width = `${W}px`;
    dpr = Math.min(2.5, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
    const cw = Math.round(W * dpr), chh = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== chh) { canvas.width = cw; canvas.height = chh; }
    canvas.style.height = `${H}px`;
    const wall = Math.max(6, A * 0.016);
    sc = (A - wall * 2) / (ARENA.half * 2);
    ox = wall + ARENA.half * sc;
    oy = hudH + wall + ARENA.half * sc;
    return was !== `${W}:${H}:${dpr}:${canvas.width}`;
  }
  const sx = (x: number) => ox + x * sc;
  const sy = (y: number) => oy - y * sc;

  /* --------------------------------------------- state --------------------------------------------- */
  const fx = makeRng(0x51ed + (seed >>> 0));
  let sparks: Spark[] = [];
  let rings: Ring[] = [];
  let floaters: Floater[] = [];
  let shake = 0;
  /** Visual-only angles and ghost bars, by seat. */
  const spinAngle = seats.map(() => 0);
  const ghost = seats.map(() => 1);
  const flash = seats.map(() => 0);
  let visT = 0; // seconds of drawn time, for flicker
  let endedFor = 0; // real seconds since the result
  let caption: { t: number; text: string; age: number }[] = [];
  let beatSeen = 0;

  const seatBySim = (id: string | null | undefined) => bout.seatOf(id);

  function absorb(events: SimEvent[], quiet: boolean) {
    while (beatSeen < bout.beats.length) {
      const b = bout.beats[beatSeen++]!;
      if (b.kind === "start") continue;
      caption.unshift({ t: b.t, text: b.text, age: 0 });
      if (caption.length > 2) caption.length = 2;
    }
    if (quiet) return;
    for (const e of events) {
      switch (e.type) {
        case "hit": {
          const v = seatBySim(e.victim);
          if (v) flash[v.index] = Math.min(1, 0.45 + e.amount / 30);
          const big = e.amount >= 14;
          const n = Math.min(26, 3 + Math.round(e.amount * (e.weapon === "torch" || e.weapon === "vent" ? 0.5 : 1.1)));
          const col = e.weapon === "torch" || e.weapon === "vent" ? C.red : e.weapon === "shock" ? C.arc : C.amber;
          burst(e.at.x, e.at.y, n, 2.5 + e.amount * 0.18, col);
          if (e.amount >= 3) floaters.push({ x: e.at.x + fx.range(-0.3, 0.3), y: e.at.y + 0.4, life: 0, max: e.crit ? 1.3 : 0.95, text: `${Math.round(e.amount)}`, color: e.crit ? C.amber : C.ink, size: e.crit ? 1.35 : big ? 1.15 : 0.9 });
          if (big) { rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.35, r: 0.6 + e.amount * 0.035, color: e.crit ? C.amber : C.ink }); shake = Math.max(shake, Math.min(1, e.amount / 40)); }
          break;
        }
        case "strike":
          if (!e.landed) rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.3, r: 0.7, color: C.dim });
          break;
        case "flip":
          rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.3, r: 1.0, color: C.ink });
          break;
        case "slam":
          rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.3, r: 0.6 + e.speed * 0.08, color: C.ink });
          break;
        case "wall":
          if (e.speed > 2.5) burst(e.at.x, e.at.y, 5, 2, C.dim);
          break;
        case "destroyed":
          burst(e.at.x, e.at.y, 40, 7, C.amber);
          burst(e.at.x, e.at.y, 20, 4, C.red);
          rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.7, r: 2.6, color: C.amber });
          shake = 1;
          break;
        case "pitted":
          rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.8, r: 2.4, color: C.red });
          shake = Math.max(shake, 0.7);
          break;
        case "pad_fire":
          rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.35, r: 1.8, color: C.amber });
          break;
        case "shock_fire":
          rings.push({ x: e.at.x, y: e.at.y, life: 0, max: 0.3, r: 2.2, color: C.arc });
          burst(e.at.x, e.at.y, 12, 4, C.arc);
          break;
        default:
          break;
      }
    }
  }
  function burst(x: number, y: number, n: number, v: number, color: string) {
    for (let i = 0; i < n; i++) {
      const a = fx.range(0, TAU);
      const s = fx.range(0.3, 1) * v;
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: fx.range(0.2, 0.55), color, size: fx.range(0.04, 0.09) });
    }
    if (sparks.length > 500) sparks.splice(0, sparks.length - 500);
  }
  /** Advance everything that is only for show by `dt` fight seconds. */
  function tickVisuals(dt: number) {
    visT += dt;
    for (const s of seats) {
      const b = s.bot;
      if (b.kind === "spinner" || b.kind === "saw") spinAngle[s.index]! += b.weapon.spin * dt * (b.kind === "spinner" ? 26 : 40);
      const hp = b.hpFrac;
      if (ghost[s.index]! > hp) ghost[s.index] = Math.max(hp, ghost[s.index]! - dt * 0.22);
      else ghost[s.index] = hp;
      flash[s.index] = Math.max(0, flash[s.index]! - dt * 5);
      if (b.alive && b.burn > 0 && fx.next() < dt * 30) sparks.push({ x: b.p.x + fx.range(-0.4, 0.4), y: b.p.y + fx.range(-0.4, 0.4), vx: fx.range(-0.4, 0.4), vy: fx.range(0.3, 1.2), life: 0, max: 0.45, color: fx.next() < 0.5 ? C.amber : C.red, size: 0.11 });
      if (!b.alive && b.eliminated === "destroyed" && fx.next() < dt * 6) sparks.push({ x: b.p.x + fx.range(-0.3, 0.3), y: b.p.y + fx.range(-0.3, 0.3), vx: fx.range(-0.2, 0.2), vy: fx.range(0.2, 0.7), life: 0, max: 1.1, color: "#55655d", size: 0.16 });
    }
    for (const p of sparks) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; }
    sparks = sparks.filter((p) => p.life < p.max);
    for (const r of rings) r.life += dt;
    rings = rings.filter((r) => r.life < r.max);
    for (const f of floaters) { f.life += dt; f.y += dt * 1.1; }
    floaters = floaters.filter((f) => f.life < f.max);
    for (const c of caption) c.age += dt;
    shake = Math.max(0, shake - dt * 4);
  }

  /* ------------------------------------------- drawing --------------------------------------------- */
  /** Draw in arena metres, y up. */
  function inWorld(fn: () => void) {
    g.save();
    g.translate(ox, oy);
    g.scale(sc, -sc);
    fn();
    g.restore();
  }
  function rr(x: number, y: number, w: number, h: number, r: number) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function stripes(x: number, y: number, w: number, h: number, step: number, color: string) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.strokeStyle = color;
    g.lineWidth = step * 0.5;
    g.beginPath();
    for (let d = -h; d < w + h; d += step) { g.moveTo(x + d, y); g.lineTo(x + d + h, y + h); }
    g.stroke();
    g.restore();
  }

  function drawFloor(t: number) {
    const half = ARENA.half;
    // Wall and floor.
    g.fillStyle = C.wall;
    g.fillRect(0, hudH, A, A);
    g.fillStyle = C.wallHi;
    g.fillRect(sx(-half) - 2, sy(half) - 2, half * 2 * sc + 4, half * 2 * sc + 4);
    g.fillStyle = C.floor;
    g.fillRect(sx(-half), sy(half), half * 2 * sc, half * 2 * sc);
    inWorld(() => {
      // Floor plates: a checker of two close greens with seams.
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        if ((i + j) % 2) continue;
        g.fillStyle = C.floor2;
        g.fillRect(-half + i * 2.5, -half + j * 2.5, 2.5, 2.5);
      }
      g.strokeStyle = C.seam;
      g.lineWidth = 0.035;
      g.beginPath();
      for (let i = 1; i < 8; i++) { g.moveTo(-half + i * 2.5, -half); g.lineTo(-half + i * 2.5, half); g.moveTo(-half, -half + i * 2.5); g.lineTo(half, -half + i * 2.5); }
      g.stroke();
      // Centre ring and the start marks.
      g.strokeStyle = rgba(C.ink, 0.1);
      g.lineWidth = 0.07;
      g.beginPath(); g.arc(0, 0, 2.6, 0, TAU); g.stroke();
      seats.forEach((s) => {
        const st = ARENA.starts[s.index % ARENA.starts.length]!;
        g.strokeStyle = rgba(SEAT[s.index]!, 0.28);
        g.lineWidth = 0.07;
        g.beginPath(); g.arc(st.x, st.y, 1.25, 0, TAU); g.stroke();
      });

      // Kill saws.
      const raise = sawRaise(t);
      const sph = sawPhase(t);
      for (const s of ARENA.saws.slots) {
        const x = s.center.x - s.halfX, y = s.center.y - s.halfY, w = s.halfX * 2, h = s.halfY * 2;
        g.fillStyle = C.dark;
        g.fillRect(x, y, w, h);
        if (sph !== "down") { g.fillStyle = rgba(sph === "up" ? C.red : C.amber, sph === "up" ? 0.3 : 0.12 + 0.2 * Math.abs(Math.sin(t * 14))); g.fillRect(x, y, w, h); }
        g.strokeStyle = sph === "up" ? C.red : sph === "rising" ? C.amber : C.seam;
        g.lineWidth = 0.07;
        g.strokeRect(x, y, w, h);
        // Three blade slits, and the blades when they are out.
        for (let k = -1; k <= 1; k++) {
          const cy = s.center.y + k * 1.9;
          g.strokeStyle = "#31443c";
          g.lineWidth = 0.1;
          g.beginPath(); g.moveTo(s.center.x, cy - 0.75); g.lineTo(s.center.x, cy + 0.75); g.stroke();
          if (raise > 0) {
            const r = 0.72 * raise;
            g.save();
            g.translate(s.center.x, cy);
            g.rotate(t * 22 + k);
            g.fillStyle = C.steel;
            g.beginPath();
            for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; const rad = i % 2 ? r : r * 0.74; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
            g.closePath();
            g.fill();
            g.fillStyle = C.dark;
            g.beginPath(); g.arc(0, 0, r * 0.25, 0, TAU); g.fill();
            g.restore();
          }
        }
      }

      // Flame vents.
      ARENA.vents.slots.forEach((v, i) => {
        const ph = ventPhase(i, t);
        const lv = ventLevel(i, t);
        g.fillStyle = C.dark;
        g.beginPath(); g.arc(v.x, v.y, ARENA.vents.radius * 0.62, 0, TAU); g.fill();
        g.strokeStyle = ph === "idle" ? C.seam : ph === "warning" ? C.amber : C.red;
        g.lineWidth = 0.07;
        g.beginPath(); g.arc(v.x, v.y, ARENA.vents.radius * 0.62, 0, TAU); g.stroke();
        g.strokeStyle = "#31443c";
        g.lineWidth = 0.06;
        g.beginPath();
        for (let k = -1; k <= 1; k++) { g.moveTo(v.x - 0.4, v.y + k * 0.22); g.lineTo(v.x + 0.4, v.y + k * 0.22); }
        g.stroke();
        if (lv > 0) {
          const r = ARENA.vents.radius * (ph === "erupting" ? 1.05 + 0.12 * Math.sin(t * 40 + i) : 0.7);
          const grad = g.createRadialGradient(v.x, v.y, 0, v.x, v.y, r);
          if (ph === "erupting") { grad.addColorStop(0, rgba("#fff3c4", 0.95 * lv)); grad.addColorStop(0.4, rgba(C.amber, 0.85 * lv)); grad.addColorStop(1, rgba(C.red, 0)); }
          else { grad.addColorStop(0, rgba(C.amber, 0.55)); grad.addColorStop(1, rgba(C.amber, 0)); }
          g.fillStyle = grad;
          g.beginPath(); g.arc(v.x, v.y, r, 0, TAU); g.fill();
        }
      });

      // Launch pad.
      {
        const P = ARENA.pad;
        const ch = padCharge(t);
        const since = padSinceFire(t);
        const x = P.center.x - P.half, y = P.center.y - P.half, w = P.half * 2;
        g.fillStyle = "#16261f";
        g.fillRect(x, y, w, w);
        if (ch > 0) { g.fillStyle = rgba(C.amber, 0.18 + 0.4 * ch); g.fillRect(x, y, w, w * ch); }
        if (since < 0.3) { g.fillStyle = rgba("#fff3c4", 0.8 * (1 - since / 0.3)); g.fillRect(x, y, w, w); }
        g.strokeStyle = ch > 0 ? C.amber : C.seam;
        g.lineWidth = 0.07;
        g.strokeRect(x, y, w, w);
        g.strokeStyle = ch > 0 ? C.amber : "#3a5248";
        g.lineWidth = 0.13;
        g.beginPath();
        for (let k = 0; k < 2; k++) { const yy = P.center.y - 0.5 + k * 0.6; g.moveTo(P.center.x - 0.55, yy); g.lineTo(P.center.x, yy + 0.45); g.lineTo(P.center.x + 0.55, yy); }
        g.stroke();
      }

      // Shock plates.
      ARENA.shock.plates.forEach((p, i) => {
        const S = ARENA.shock;
        const ph = shockPhase(i, t);
        const ch = shockCharge(i, t);
        const x = p.center.x - S.half, y = p.center.y - S.half, w = S.half * 2;
        g.fillStyle = "#16252a";
        g.fillRect(x, y, w, w);
        if (ph !== "idle") { g.fillStyle = rgba(C.arc, ph === "live" ? 0.6 : 0.1 + 0.2 * ch); g.fillRect(x, y, w, w); }
        g.strokeStyle = ph === "idle" ? "#2f4a52" : C.arc;
        g.lineWidth = 0.07;
        g.strokeRect(x, y, w, w);
        g.strokeStyle = ph === "idle" ? "#2f4a52" : C.arc;
        g.lineWidth = 0.1;
        g.beginPath(); g.moveTo(p.center.x + 0.25, p.center.y + 0.7); g.lineTo(p.center.x - 0.3, p.center.y); g.lineTo(p.center.x + 0.2, p.center.y); g.lineTo(p.center.x - 0.25, p.center.y - 0.7); g.stroke();
        if (ph !== "idle") {
          // Arcs: jagged lines between rim points, reseeded a dozen times a second.
          const r = makeRng(Math.floor(t * 12) * 31 + i);
          g.strokeStyle = rgba("#ffffff", ph === "live" ? 0.95 : 0.5 * ch + 0.2);
          g.lineWidth = 0.05;
          const n = ph === "live" ? 6 : 1 + Math.floor(ch * 3);
          for (let k = 0; k < n; k++) {
            let px = x + r.next() * w, py = y + r.next() * w;
            g.beginPath(); g.moveTo(px, py);
            for (let j = 0; j < 4; j++) { px = Math.max(x, Math.min(x + w, px + r.range(-0.7, 0.7))); py = Math.max(y, Math.min(y + w, py + r.range(-0.7, 0.7))); g.lineTo(px, py); }
            g.stroke();
          }
        }
      });

      // The pit.
      {
        const P = ARENA.pit;
        const ph = pitPhase(t);
        const open = pitOpenAmount(t);
        const x = P.center.x - P.half, y = P.center.y - P.half, w = P.half * 2;
        const b = 0.22;
        g.fillStyle = C.dark;
        g.fillRect(x - b, y - b, w + 2 * b, w + 2 * b);
        const warn = ph === "warning" && Math.sin(t * 12) > 0;
        stripes(x - b, y - b, w + 2 * b, w + 2 * b, 0.42, ph === "open" ? C.red : warn ? "#fff0b8" : C.amber);
        // The doors, sliding apart from the middle.
        g.fillStyle = "#020605";
        g.fillRect(x, y, w, w);
        const door = (w / 2) * (1 - open);
        g.fillStyle = "#233a32";
        g.fillRect(x, y, door, w);
        g.fillRect(x + w - door, y, door, w);
        if (door > 0.05) {
          g.strokeStyle = "#35554a";
          g.lineWidth = 0.05;
          g.strokeRect(x, y, door, w);
          g.strokeRect(x + w - door, y, door, w);
        }
        if (open > 0) {
          const grad = g.createRadialGradient(P.center.x, P.center.y, 0.2, P.center.x, P.center.y, P.half * 1.3);
          grad.addColorStop(0, "rgba(0,0,0,0)");
          grad.addColorStop(1, rgba(C.red, 0.22 * open));
          g.fillStyle = grad;
          g.fillRect(x + door, y, w - 2 * door, w);
        }
      }
    });
    // Labels on the floor, upright.
    g.textAlign = "center";
    g.textBaseline = "middle";
    const ph = pitPhase(t);
    const fs = Math.max(9, sc * 0.42);
    g.font = `500 ${fs}px ${FONT.mono}`;
    if (ph !== "open") {
      g.fillStyle = ph === "warning" ? C.amber : rgba(C.ink, 0.5);
      g.fillText(world.phase === "ended" ? "PIT" : ph === "warning" ? "PIT OPENING" : `PIT ${Math.ceil(pitCountdown(t))}`, sx(ARENA.pit.center.x), sy(ARENA.pit.center.y));
    }
    g.fillStyle = rgba(C.ink, 0.28);
    g.font = `500 ${Math.max(8, sc * 0.3)}px ${FONT.mono}`;
    g.fillText("PAD", sx(ARENA.pad.center.x), sy(ARENA.pad.center.y - ARENA.pad.half - 0.3));
    g.fillText("VENTS", sx(0), sy(ARENA.vents.slots[0]!.y - 1.25));
    for (const s of ARENA.saws.slots) g.fillText("SAWS", sx(s.center.x), sy(s.center.y - s.halfY - 0.35));
  }

  function chassisPath(fr: number, bk: number, hf: number, kind: string) {
    const c = 0.16;
    const n = kind === "ram" ? 0.06 : kind === "flipper" ? 0.34 : 0.24;
    g.beginPath();
    g.moveTo(-bk, -hf + c);
    g.lineTo(-bk + c, -hf);
    g.lineTo(fr - n, -hf);
    g.lineTo(fr, -hf + n);
    g.lineTo(fr, hf - n);
    g.lineTo(fr - n, hf);
    g.lineTo(-bk + c, hf);
    g.lineTo(-bk, hf - c);
    g.closePath();
  }

  function drawWeapon(b: Bot, seat: Seat, t: number) {
    const fp = b.footprint;
    const R = b.radius;
    const w = b.weapon;
    const dead = !b.alive;
    const metal = dead ? "#6c7a73" : C.steel;
    const hot = dead ? metal : C.ink;
    switch (b.kind) {
      case "saw": {
        // A vertical disc seen edge-on, running out past the nose.
        const x0 = fp.front - 0.5, x1 = R + 0.62;
        g.fillStyle = "#26352f";
        g.fillRect(x0 - 0.1, -0.2, 0.55, 0.4);
        g.fillStyle = w.spin > 0.6 ? hot : metal;
        g.fillRect(x0, -0.07, x1 - x0, 0.14);
        // Teeth sliding along the edge with the spin.
        g.fillStyle = C.dark;
        const off = (spinAngle[seat.index]! * 0.05) % 0.22;
        for (let x = x0 + off; x < x1 - 0.05; x += 0.22) g.fillRect(x, -0.07, 0.06, 0.14);
        if (w.spin > 0.6 && !dead) { g.strokeStyle = rgba(C.amber, 0.35 + 0.3 * w.spin); g.lineWidth = 0.05; g.strokeRect(x0, -0.11, x1 - x0, 0.22); }
        break;
      }
      case "spinner": {
        const cx = R * 0.5, len = R * 0.6 + 0.45;
        if (w.spin > 0.25 && !dead) { g.fillStyle = rgba(C.ink, 0.07 + 0.1 * w.spin); g.beginPath(); g.arc(cx, 0, len, 0, TAU); g.fill(); g.strokeStyle = rgba(C.ink, 0.18 + 0.3 * w.spin); g.lineWidth = 0.04; g.beginPath(); g.arc(cx, 0, len, 0, TAU); g.stroke(); }
        g.save();
        g.translate(cx, 0);
        g.rotate(spinAngle[seat.index]!);
        g.fillStyle = w.spin > 0.6 ? hot : metal;
        g.fillRect(-len, -0.11, len * 2, 0.22);
        g.fillStyle = C.dark;
        g.fillRect(-len, -0.11, 0.14, 0.22);
        g.fillRect(len - 0.14, -0.11, 0.14, 0.22);
        g.restore();
        g.fillStyle = C.dark;
        g.beginPath(); g.arc(cx, 0, 0.17, 0, TAU); g.fill();
        break;
      }
      case "hammer": {
        // The head rides out along the arm: cocked back in the windup, out at full reach on the strike.
        const reach = R + 0.95;
        let head = 0.3;
        if (w.hammerPhase === "windup") head = -0.15;
        else if (w.hammerPhase === "strike") head = reach;
        else if (w.hammerPhase === "recover") head = 0.3 + (reach - 0.3) * Math.max(0, Math.min(1, w.timer / b.def.tuning.hammer.recover));
        g.strokeStyle = metal;
        g.lineWidth = 0.16;
        g.beginPath(); g.moveTo(-0.25, 0); g.lineTo(head, 0); g.stroke();
        g.fillStyle = w.hammerPhase === "strike" ? hot : w.cooldown <= 0 && !dead ? C.ink : metal;
        g.fillRect(head - 0.24, -0.34, 0.48, 0.68);
        g.strokeStyle = C.dark;
        g.lineWidth = 0.05;
        g.strokeRect(head - 0.24, -0.34, 0.48, 0.68);
        g.fillStyle = "#26352f";
        g.beginPath(); g.arc(-0.25, 0, 0.2, 0, TAU); g.fill();
        break;
      }
      case "grabber": {
        const shut = !!b.holding;
        const spread = shut ? 0.16 : 0.5;
        g.strokeStyle = shut ? hot : metal;
        g.lineWidth = 0.15;
        g.lineCap = "round";
        for (const sgn of [-1, 1]) {
          g.beginPath();
          g.moveTo(fp.front - 0.15, sgn * fp.half * 0.6);
          g.lineTo(fp.front + 0.55, sgn * (fp.half * 0.6 + spread * 0.5));
          g.lineTo(fp.front + 1.0, sgn * spread * (shut ? 1 : 0.9));
          g.stroke();
        }
        g.lineCap = "butt";
        break;
      }
      case "flipper": {
        const a = w.flipAnim;
        const ext = 0.28 + a * 0.75;
        g.fillStyle = a > 0 ? hot : w.cooldown <= 0 && !dead ? C.steel : "#8b9a92";
        g.beginPath();
        g.moveTo(fp.front - 0.45, -fp.half * 0.82);
        g.lineTo(fp.front + ext, -fp.half * 0.68);
        g.lineTo(fp.front + ext, fp.half * 0.68);
        g.lineTo(fp.front - 0.45, fp.half * 0.82);
        g.closePath();
        g.fill();
        g.strokeStyle = C.dark;
        g.lineWidth = 0.05;
        g.stroke();
        break;
      }
      case "torch": {
        const T = b.def.tuning.torch;
        const nx = R * 0.8;
        if (w.firing) {
          const len = T.range * (0.9 + 0.1 * Math.sin(t * 50));
          const grad = g.createLinearGradient(nx, 0, nx + len, 0);
          grad.addColorStop(0, "rgba(255,246,205,0.95)");
          grad.addColorStop(0.35, rgba(C.amber, 0.85));
          grad.addColorStop(1, rgba(C.red, 0));
          g.fillStyle = grad;
          g.beginPath();
          g.moveTo(nx, 0);
          g.arc(nx, 0, len, -T.halfAngle, T.halfAngle);
          g.closePath();
          g.fill();
        }
        g.fillStyle = metal;
        g.fillRect(fp.front - 0.25, -0.13, nx - fp.front + 0.4, 0.26);
        g.fillStyle = "#26352f";
        g.fillRect(-0.45, -0.3, 0.5, 0.6);
        break;
      }
      case "ram": {
        if (w.boosting) {
          const len = 0.9 + 0.3 * Math.sin(t * 60);
          for (const sgn of [-1, 1]) {
            const grad = g.createLinearGradient(-fp.back, 0, -fp.back - len, 0);
            grad.addColorStop(0, "rgba(255,246,205,0.95)");
            grad.addColorStop(1, rgba(C.amber, 0));
            g.fillStyle = grad;
            g.beginPath(); g.moveTo(-fp.back, sgn * fp.half * 0.5 - 0.16); g.lineTo(-fp.back - len, sgn * fp.half * 0.5); g.lineTo(-fp.back, sgn * fp.half * 0.5 + 0.16); g.closePath(); g.fill();
          }
        }
        g.fillStyle = w.boosting ? hot : metal;
        g.fillRect(fp.front - 0.08, -fp.half - 0.12, 0.3, fp.half * 2 + 0.24);
        g.strokeStyle = C.dark;
        g.lineWidth = 0.05;
        g.strokeRect(fp.front - 0.08, -fp.half - 0.12, 0.3, fp.half * 2 + 0.24);
        break;
      }
    }
  }

  function drawBot(seat: Seat, t: number) {
    const b = seat.bot;
    if (b.eliminated === "pitted" && (b.pitFall >= 1 || skipped)) return;
    const col = SEAT[seat.index]!;
    const fp = b.footprint;
    const fall = b.eliminated === "pitted" ? b.pitFall : 0;
    const lift = 1 + Math.min(1.2, b.z) * 0.16;
    const dead = !b.alive && b.eliminated === "destroyed";
    // Shadow, thrown further the higher the machine is.
    if (!fall) {
      g.save();
      g.translate(b.p.x + 0.12 + b.z * 0.35, b.p.y - 0.14 - b.z * 0.45);
      g.rotate(b.heading);
      g.fillStyle = `rgba(0,0,0,${0.38 - Math.min(0.2, b.z * 0.08)})`;
      chassisPath(fp.front, fp.back, fp.half + 0.1, b.kind);
      g.fill();
      g.restore();
    }
    g.save();
    g.translate(b.p.x, b.p.y);
    g.rotate(b.heading);
    const k = lift * (1 - fall * 0.75);
    g.scale(k, k);
    g.globalAlpha = 1 - fall * 0.85;
    // What the build sheet bought shows on the machine: wider tracks for traction, a skirt at the nose for the
    // wedge, a heavier edge and plate seams for armour. The frame already sets the size of the chassis.
    const L = b.def.build.levels;
    // Tracks.
    const tread = 0.2 + 0.03 * L.traction;
    g.fillStyle = "#0a1512";
    g.fillRect(-fp.back + 0.08, -fp.half - tread + 0.17, fp.front + fp.back - 0.42, tread);
    g.fillRect(-fp.back + 0.08, fp.half - 0.17, fp.front + fp.back - 0.42, tread);
    if (L.wedge > 0) {
      const out = 0.1 + 0.05 * L.wedge;
      g.fillStyle = dead ? "#4a5651" : "#93a39a";
      g.beginPath();
      g.moveTo(fp.front - 0.3, -fp.half * 0.92);
      g.lineTo(fp.front + out, -fp.half * 0.7);
      g.lineTo(fp.front + out, fp.half * 0.7);
      g.lineTo(fp.front - 0.3, fp.half * 0.92);
      g.closePath();
      g.fill();
    }
    // Body.
    const body = dead ? "#3a4742" : col;
    chassisPath(fp.front, fp.back, fp.half, b.kind);
    g.fillStyle = body;
    g.fill();
    g.strokeStyle = dead ? "#1c2622" : shade(col, -0.55);
    g.lineWidth = 0.07 + 0.022 * L.armor;
    g.stroke();
    if (L.armor > 0) {
      // Plate seams across the hull, one for each level of armour.
      g.strokeStyle = dead ? "#1c2622" : shade(col, -0.42);
      g.lineWidth = 0.035;
      g.beginPath();
      for (let i = 1; i <= L.armor; i++) {
        const x = -fp.back + ((fp.front + fp.back) * i) / (L.armor + 1);
        g.moveTo(x, -fp.half + 0.06); g.lineTo(x, fp.half - 0.06);
      }
      g.stroke();
    }
    // Deck: a darker panel with a chevron pointing forward.
    g.fillStyle = dead ? "#2c3833" : shade(col, -0.3);
    g.fillRect(-fp.back + 0.22, -fp.half + 0.3, (fp.front + fp.back) * 0.5, fp.half * 2 - 0.6);
    g.strokeStyle = dead ? "#1c2622" : shade(col, 0.55);
    g.lineWidth = 0.09;
    g.beginPath(); g.moveTo(-0.05, -0.2); g.lineTo(0.2, 0); g.lineTo(-0.05, 0.2); g.stroke();
    drawWeapon(b, seat, t);
    // A blow just landed: the whole machine goes white for a moment.
    const fl = flash[seat.index]!;
    if (fl > 0 && b.alive) {
      chassisPath(fp.front, fp.back, fp.half, b.kind);
      g.fillStyle = `rgba(255,255,255,${0.75 * fl})`;
      g.fill();
    }
    if (dead) {
      g.strokeStyle = C.dark;
      g.lineWidth = 0.12;
      g.beginPath(); g.moveTo(-0.35, -0.35); g.lineTo(0.35, 0.35); g.moveTo(-0.35, 0.35); g.lineTo(0.35, -0.35); g.stroke();
    }
    g.restore();
    // Stunned: a broken ring turning over the machine.
    if (b.alive && b.stun > 0) {
      g.save();
      g.translate(b.p.x, b.p.y);
      g.rotate(-t * 7);
      g.strokeStyle = C.arc;
      g.lineWidth = 0.08;
      g.setLineDash([0.3, 0.26]);
      g.beginPath(); g.arc(0, 0, b.radius + 0.28, 0, TAU); g.stroke();
      g.setLineDash([]);
      g.restore();
    }
  }

  function drawTags() {
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    seats.forEach((s) => {
      const b = s.bot;
      if (b.eliminated === "pitted") return;
      const above = s.index % 2 === 0;
      const x = sx(b.p.x);
      let y = sy(b.p.y) + (above ? -1 : 1) * (b.radius * sc + 15);
      const fs = Math.max(9.5, Math.min(12, sc * 0.4));
      g.font = `500 ${fs}px ${FONT.mono}`;
      const text = s.name.toUpperCase();
      const tw = g.measureText(text).width;
      const w = tw + 12, h = fs + 7;
      const cx = Math.max(sx(-ARENA.half) + w / 2 + 2, Math.min(sx(ARENA.half) - w / 2 - 2, x));
      // Machines in a clinch: move a tag further out rather than print it over another.
      for (let tries = 0; tries < 3 && placed.some((q) => Math.abs(q.x - cx) < (q.w + w) / 2 && Math.abs(q.y - y) < (q.h + h) / 2 + 5); tries++) y += (above ? -1 : 1) * (h + 6);
      placed.push({ x: cx, y, w, h });
      g.fillStyle = "rgba(7,17,14,0.78)";
      rr(cx - w / 2, y - h / 2, w, h, 3);
      g.fill();
      g.fillStyle = b.alive ? SEAT[s.index]! : C.dim;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, cx, y + 0.5);
      if (b.alive) {
        const bw = w - 6;
        const by = above ? y + h / 2 + 1 : y - h / 2 - 4;
        g.fillStyle = "rgba(7,17,14,0.78)";
        g.fillRect(cx - bw / 2, by, bw, 3);
        g.fillStyle = SEAT[s.index]!;
        g.fillRect(cx - bw / 2, by, bw * b.hpFrac, 3);
      }
    });
  }

  function subLabel(s: Seat): string {
    const f = s.fighter;
    const bits = [s.resolved.kind.toUpperCase()];
    if (f.grade) bits.push(`CLASS ${f.grade}`);
    else bits.push(s.resolved.brain === "net" ? "TRAINED BRAIN" : "RULE TREE");
    return bits.join("  ");
  }

  function drawHud(t: number) {
    g.fillStyle = "#12241f";
    g.fillRect(0, 0, W, hudH);
    g.fillStyle = C.line;
    g.fillRect(0, hudH - 1, W, 1);
    const clockW = Math.max(74, Math.min(110, W * 0.15));
    const pad = 10;
    const rows = many ? 2 : 1;
    const rowH = (hudH - 10) / rows;
    seats.forEach((s, i) => {
      const right = i % 2 === 1;
      const row = many ? Math.floor(i / 2) : 0;
      const x0 = right ? W / 2 + clockW / 2 + pad : pad;
      const x1 = right ? W - pad : W / 2 - clockW / 2 - pad;
      const y0 = 6 + row * rowH;
      const w = x1 - x0;
      const b = s.bot;
      const col = SEAT[s.index]!;
      // Name.
      const nameSize = Math.max(15, Math.min(24, w * 0.085));
      g.font = `${nameSize}px ${FONT.head}`;
      g.textBaseline = "alphabetic";
      g.textAlign = right ? "right" : "left";
      g.fillStyle = b.alive ? C.ink : C.dim;
      let name = s.name.toUpperCase();
      while (name.length > 4 && g.measureText(name).width > w - 4) name = name.slice(0, -2);
      if (name !== s.name.toUpperCase()) name = `${name.trimEnd()}.`;
      g.fillText(name, right ? x1 : x0, y0 + nameSize * 0.92);
      // Kind and class, opposite the name when there is room.
      g.font = `500 10.5px ${FONT.mono}`;
      g.fillStyle = C.dim;
      const sub = subLabel(s);
      const nameW = (() => { g.font = `${nameSize}px ${FONT.head}`; const m = g.measureText(name).width; g.font = `500 10.5px ${FONT.mono}`; return m; })();
      if (nameW + g.measureText(sub).width + 14 < w) {
        g.textAlign = right ? "left" : "right";
        g.fillText(sub, right ? x0 : x1, y0 + nameSize * 0.9);
      }
      // Condition bar: the ghost shows what the last blows took.
      const by = y0 + nameSize + 6;
      const bh = many ? 12 : 15;
      g.fillStyle = C.bg;
      g.fillRect(x0, by, w, bh);
      const frac = b.hpFrac, gh = ghost[s.index]!;
      const fill = (f: number, color: string) => { g.fillStyle = color; if (right) g.fillRect(x1 - w * f, by, w * f, bh); else g.fillRect(x0, by, w * f, bh); };
      fill(gh, C.red);
      fill(frac, b.alive ? col : "#55655d");
      g.strokeStyle = C.line;
      g.lineWidth = 1;
      g.strokeRect(x0 + 0.5, by + 0.5, w - 1, bh - 1);
      g.font = `500 ${many ? 10 : 11}px ${FONT.mono}`;
      g.textBaseline = "middle";
      g.textAlign = right ? "left" : "right";
      const pctText = b.eliminated === "pitted" ? "IN THE PIT" : b.eliminated === "destroyed" ? "WRECKED" : `${Math.round(frac * 100)}%`;
      const inside = frac > 0.3 && b.alive;
      g.fillStyle = inside ? C.dark : C.ink;
      const tx = right ? (inside ? x1 - w * frac + 5 : x0 + 5) : inside ? x0 + w * frac - 5 : x1 - 5;
      g.fillText(pctText, tx, by + bh / 2 + 0.5);
      // Weapon charge: a thin line under the bar.
      if (b.alive) {
        const ch = Math.max(0, Math.min(1, b.weaponCharge));
        g.fillStyle = "#1f352e";
        g.fillRect(x0, by + bh + 3, w, 3);
        g.fillStyle = b.weaponReady ? C.ink : C.dim;
        if (right) g.fillRect(x1 - w * ch, by + bh + 3, w * ch, 3); else g.fillRect(x0, by + bh + 3, w * ch, 3);
      }
    });
    // The clock: seconds since the bell.
    const cx = W / 2;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = C.ink;
    const big = Math.min(40, hudH * 0.5);
    g.font = `${big}px ${FONT.head}`;
    const secsNow = world.phase === "countdown" ? 0 : bout.over ? Math.max(1, Math.round(t)) : Math.floor(t);
    g.fillText(String(secsNow).padStart(3, "0"), cx, 8 + big * 0.86);
    g.font = `500 9.5px ${FONT.mono}`;
    g.fillStyle = C.dim;
    g.fillText(clockW > 90 ? `OF ${ARENA.matchSeconds} SECONDS` : `OF ${ARENA.matchSeconds}`, cx, 8 + big * 0.86 + 13);
    if (paused && !bout.over) { g.fillStyle = C.amber; g.fillText("HELD", cx, hudH - 7); }
    else if (!bout.over && speed !== 1) { g.fillStyle = C.dim; g.fillText(`${speed}x`, cx, hudH - 7); }
  }

  function drawCaption() {
    const y0 = hudH + A;
    g.fillStyle = "#12241f";
    g.fillRect(0, y0, W, capH);
    g.fillStyle = C.line;
    g.fillRect(0, y0, W, 1);
    g.textBaseline = "middle";
    const c = caption[0];
    if (!c) {
      g.font = `500 12px ${FONT.mono}`;
      g.fillStyle = C.dim;
      g.textAlign = "left";
      g.fillText(world.phase === "countdown" ? "Machines to their marks." : "The bell.", 12, y0 + capH / 2 + 1);
      return;
    }
    g.textAlign = "left";
    g.font = `500 12px ${FONT.mono}`;
    g.fillStyle = C.amber;
    const stamp = `${String(Math.max(0, Math.round(c.t))).padStart(3, "0")}s`;
    g.fillText(stamp, 12, y0 + capH / 2 + 1);
    g.fillStyle = C.ink;
    g.font = `13px ${FONT.sans}`;
    let text = c.text;
    const room = W - 64;
    while (text.length > 8 && g.measureText(text).width > room) text = text.slice(0, -2);
    if (text !== c.text) text = `${text.trimEnd()}...`;
    g.fillText(text, 52, y0 + capH / 2 + 1);
  }

  function wrap(text: string, maxW: number): string[] {
    const out: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > maxW && line) { out.push(line); line = word; } else line = next;
    }
    if (line) out.push(line);
    return out;
  }

  function drawBanner() {
    const r = bout.result();
    const a = Math.max(0, Math.min(1, (endedFor - 0.9) / 0.4));
    if (a <= 0) return;
    const win = seats.find((s) => s.id === r.winner);
    g.textAlign = "center";
    const bodySize = Math.max(11.5, Math.min(13.5, A * 0.021));
    g.font = `${bodySize}px ${FONT.sans}`;
    const lines = r.summary.flatMap((l) => wrap(l, A * 0.8));
    const titleSize = Math.max(26, Math.min(54, A * 0.085));
    const bh = titleSize + 30 + lines.length * (bodySize + 5) + 26;
    // Lay the banner across whichever band of the floor is furthest from the machines still on it.
    const ys = seats.filter((s) => s.bot.eliminated !== "pitted").map((s) => sy(s.bot.p.y));
    let cy = hudH + A * 0.46;
    let bestGap = -1;
    for (const f of [0.5, 0.27, 0.73]) {
      const c = hudH + A * f;
      const gap = ys.length ? Math.min(...ys.map((y) => Math.abs(y - c))) : 1e9;
      if (gap > bestGap + 1) { bestGap = gap; cy = c; }
    }
    cy = Math.max(hudH + bh / 2 + 4, Math.min(hudH + A - bh / 2 - 4, cy));
    g.fillStyle = `rgba(7,17,14,${0.5 * a})`;
    g.fillRect(sx(-ARENA.half), sy(ARENA.half), ARENA.half * 2 * sc, ARENA.half * 2 * sc);
    g.globalAlpha = a;
    g.fillStyle = "rgba(18,36,31,0.95)";
    g.fillRect(0, cy - bh / 2, W, bh);
    g.fillStyle = win ? SEAT[win.index]! : C.dim;
    g.fillRect(0, cy - bh / 2, W, 3);
    g.fillRect(0, cy + bh / 2 - 3, W, 3);
    g.textBaseline = "alphabetic";
    g.font = `500 11px ${FONT.mono}`;
    g.fillStyle = C.dim;
    let y = cy - bh / 2 + 22;
    g.fillText(`${REASON[r.reason].toUpperCase()}  ${Math.round(r.seconds)} SECONDS`, W / 2, y);
    y += titleSize * 0.95;
    g.font = `${titleSize}px ${FONT.head}`;
    g.fillStyle = win ? SEAT[win.index]! : C.ink;
    let title = win ? win.name.toUpperCase() : "NO DECISION";
    while (title.length > 4 && g.measureText(title).width > W - 30) title = title.slice(0, -1);
    g.fillText(title, W / 2, y);
    y += 12;
    g.font = `${bodySize}px ${FONT.sans}`;
    g.fillStyle = C.ink;
    for (const l of lines) { y += bodySize + 5; g.fillText(l, W / 2, y); }
    g.globalAlpha = 1;
  }

  /** The first machine alone, nose up, five metres of floor across. */
  function drawPortrait() {
    const b = seats[0]!.bot;
    const m = A / 5;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.floor;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = C.seam;
    g.lineWidth = 1;
    g.beginPath();
    for (let k = -3; k <= 3; k++) {
      g.moveTo(Math.round(W / 2 + (k + 0.5) * m) + 0.5, 0); g.lineTo(Math.round(W / 2 + (k + 0.5) * m) + 0.5, H);
      g.moveTo(0, Math.round(H / 2 + (k + 0.5) * m) + 0.5); g.lineTo(W, Math.round(H / 2 + (k + 0.5) * m) + 0.5);
    }
    g.stroke();
    g.save();
    // The weapon runs out past the nose, so the machine sits a little below the middle.
    g.translate(W / 2, H / 2 + m * 0.45);
    g.scale(m, -m);
    g.rotate(Math.PI / 2 - b.heading);
    g.translate(-b.p.x, -b.p.y);
    drawBot(seats[0]!, 0);
    g.restore();
    // A one-metre rule in the corner.
    g.strokeStyle = C.dim;
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(12, H - 14); g.lineTo(12 + m, H - 14); g.moveTo(12, H - 18); g.lineTo(12, H - 10); g.moveTo(12 + m, H - 18); g.lineTo(12 + m, H - 10); g.stroke();
    g.fillStyle = C.dim;
    g.font = `11px ${FONT.mono}`;
    g.textAlign = "left";
    g.textBaseline = "bottom";
    g.fillText("1 m", 12 + m + 6, H - 8);
  }

  function draw() {
    if (portrait) { drawPortrait(); return; }
    const t = world.fightTime;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.bg;
    g.fillRect(0, 0, W, H);
    g.save();
    if (shake > 0) g.translate(Math.sin(visT * 90) * shake * 3.5, Math.cos(visT * 77) * shake * 3.5);
    g.save();
    g.beginPath();
    g.rect(0, hudH, W, A);
    g.clip();
    drawFloor(t);
    // Wrecks and machines in the pit first, the airborne last.
    const order = seats.slice().sort((p, q) => Number(p.bot.alive) - Number(q.bot.alive) || p.bot.z - q.bot.z);
    inWorld(() => {
      for (const s of order) drawBot(s, t);
      for (const p of sparks) { g.globalAlpha = 1 - p.life / p.max; g.fillStyle = p.color; g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
      g.globalAlpha = 1;
      for (const r of rings) { const k = r.life / r.max; g.strokeStyle = rgba(r.color, 1 - k); g.lineWidth = 0.09 * (1 - k) + 0.02; g.beginPath(); g.arc(r.x, r.y, r.r * (0.25 + 0.75 * k), 0, TAU); g.stroke(); }
    });
    drawTags();
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const f of floaters) {
      const k = f.life / f.max;
      g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      g.font = `600 ${Math.max(10, sc * 0.5 * f.size)}px ${FONT.mono}`;
      g.lineWidth = 3;
      g.strokeStyle = "rgba(7,17,14,0.85)";
      g.strokeText(f.text, sx(f.x), sy(f.y));
      g.fillStyle = f.color;
      g.fillText(f.text, sx(f.x), sy(f.y));
    }
    g.globalAlpha = 1;
    if (world.phase === "countdown") {
      const n = Math.max(1, Math.ceil(world.countdown));
      const frac = world.countdown - Math.floor(world.countdown);
      g.font = `${A * 0.3}px ${FONT.head}`;
      g.fillStyle = rgba(C.ink, 0.25 + 0.6 * frac);
      g.fillText(String(n), W / 2, hudH + A / 2);
    }
    g.restore();
    g.restore();
    drawHud(t);
    drawCaption();
    if (bout.over) drawBanner();
  }

  /* ---------------------------------------------- loop ---------------------------------------------- */
  let raf = 0;
  let timer = 0;
  let skipped = false;
  let everConnected = false;
  let needLayout = false;
  let waited = 0;
  let last = 0;
  let acc = 0;
  let stopped = false;
  const DT = 1 / 60;

  function finishIfOver() {
    if (bout.over && !settled) { settle(); syncBar(); }
  }
  const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  function frame() {
    // One clock for both ways in: an animation frame's own timestamp need not agree with it.
    let now = clock();
    if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
    raf = 0;
    timer = 0;
    if (stopped) return;
    // A caller may build its screen first and attach it after: wait for that, and stop for good once the canvas is
    // taken out of the page again (a redraw of the place that mounted it).
    if (!canvas.isConnected) {
      if (everConnected || ++waited > 900) stop();
      else kick();
      return;
    }
    if (!everConnected) { everConnected = true; needLayout = true; now = 0; }
    if (needLayout) { needLayout = false; layout(); }
    if (portrait) { draw(); return; }
    const real = last && now ? Math.max(0, Math.min(0.1, (now - last) / 1000)) : 0;
    if (now) last = now;
    if (!bout.over && !paused) {
      acc += real * speed * 60;
      let n = Math.min(Math.floor(acc), 120);
      acc -= n;
      while (n-- > 0 && !bout.over) { absorb(bout.step(), false); tickVisuals(DT); }
      finishIfOver();
    } else if (bout.over) {
      // The result is in; let the machines roll to a stop (and the loser finish falling) before the banner.
      endedFor += real;
      acc += real * Math.min(speed, 2) * 60;
      let n = Math.min(Math.floor(acc), 12);
      acc -= n;
      while (n-- > 0) { if (endedFor < 3) bout.coast(); tickVisuals(DT); }
    }
    draw();
    // After the result the picture settles in a couple of seconds; then there is nothing left to animate.
    if (!(bout.over && endedFor > 4) && !(paused && !bout.over)) kick();
  }
  /**
   * Ask for the next frame. The animation frame is backed by a timer, so the fight still runs where frames are not
   * being produced (a hidden tab, a headless screenshot); whichever comes first cancels the other.
   */
  function kick() {
    if (raf || timer || stopped) return;
    if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(frame);
    timer = setTimeout(frame, 70) as unknown as number;
  }
  function skip() {
    if (bout.over) return;
    while (!bout.over) absorb(bout.step(), true);
    for (const s of seats) ghost[s.index] = s.bot.hpFrac;
    skipped = true;
    sparks = []; rings = []; floaters = [];
    endedFor = 1.5;
    finishIfOver();
    draw();
    kick();
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
    raf = 0;
    timer = 0;
    ro?.disconnect();
    if (!portrait) settle();
  }

  layout();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { needLayout = true; kick(); }) : null;
  ro?.observe(el);
  // Open part-way through if asked: play up to there without the show, but for the last second or so.
  if (opts.startAt && opts.startAt > 0) {
    const show = opts.startAt - 1.2;
    while (!bout.over && world.fightTime < show) absorb(bout.step(), true);
    for (const s of seats) ghost[s.index] = s.bot.hpFrac;
    while (!bout.over && world.fightTime < opts.startAt) { absorb(bout.step(), false); tickVisuals(DT); }
    finishIfOver();
  }
  syncBar();
  draw();
  if (typeof document !== "undefined" && document.fonts?.ready) void document.fonts.ready.then(() => { if (!stopped) draw(); });
  kick();

  return { stop, done };
}
