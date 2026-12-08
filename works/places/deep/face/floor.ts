/**
 * The face floor drawn from above on a 2D canvas: the floor and its plant, the refuges, the lamp, each machine as an
 * oriented chassis with its weapon, and what a beat throws up (sparks, figures, flares). North is up.
 *
 * It draws from snapshots taken tick by tick while a beat is stepped, so the same code shows a beat running and the
 * floor paused between beats. Touches the DOM only through the canvas it is handed.
 */
import { ARENA, padCharge, pitOpenAmount, pitPhase, sawRaise, shockCharge, shockPhase, ventLevel } from "../../../../src/sim/arena";
import type { Bot } from "../../../../src/sim/bot";
import type { SimEvent } from "../../../../src/sim/events";
import { makeRng } from "../../../../src/sim/math";
import { FLOORS, REFUGES, type Face, type Ground, type PlantKey, type RefugeKey } from "./rules";

export const C = {
  bg: "#0c1a16", floor: "#1b2f29", floor2: "#20372f", seam: "#2a473d", wall: "#3c5a4e", wallHi: "#6f9484",
  ink: "#e6eee3", dim: "#9db3a6", line: "#3c5a4e", amber: "#f0b63a", red: "#e2694f", good: "#7fd4a0", steel: "#c9d6cd", dark: "#07110e", arc: "#a9e2ff", lamp: "#fff3c4",
};
/** The player's machine, then the units. */
export const SEAT = ["#f0b63a", "#e2694f", "#b9a2f2"];
/** A neighbour's machine on the player's side: the friendly colour, not the player's own amber. */
export const FRIEND = "#6fd3b4";
/** The colour machine i is drawn and listed in: amber for the player's, the friendly green for a neighbour's, then the units'. */
export function seatColour(face: Face, i: number): string {
  if (i === 0) return SEAT[0]!;
  if (!face.isUnit(i)) return FRIEND;
  return SEAT[face.units().indexOf(i) + 1] ?? SEAT[1]!;
}
const MONO = `"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace`;
const HEAD = `"Bebas Neue", "Oswald", "Arial Narrow", sans-serif`;
const TAU = Math.PI * 2;

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

export interface BotSnap {
  x: number; y: number; h: number; z: number; hp: number; frac: number;
  alive: boolean; out: "destroyed" | "pitted" | null; pitFall: number;
  stun: number; burn: number; spin: number; firing: boolean; boosting: boolean; hammer: string; flip: number; holding: boolean;
}
export interface Snap {
  t: number;
  bots: BotSnap[];
  /** Plant the operator has live this tick, and what of it is still armed. */
  live: PlantKey[];
  kickArmed: boolean;
  plateArmed: boolean[];
  /** Fight time of the live floor's last discharge, or -1. */
  shockedAt: number;
  events: SimEvent[];
}

export function snapOf(face: Face, events: SimEvent[] = []): Snap {
  return {
    t: face.world.fightTime,
    bots: face.ids.map((_, i) => {
      const b = face.bot(i);
      return {
        x: b.p.x, y: b.p.y, h: b.heading, z: b.z, hp: b.hp, frac: b.hpFrac, alive: b.alive, out: b.eliminated, pitFall: b.pitFall,
        stun: b.stun, burn: b.burn, spin: b.weapon.spin, firing: b.weapon.firing, boosting: b.weapon.boosting, hammer: b.weapon.hammerPhase, flip: b.weapon.flipAnim, holding: !!b.holding,
      };
    }),
    live: [...face.live],
    kickArmed: face.kickArmed,
    plateArmed: [...face.plateArmed],
    shockedAt: face.shockedAt,
    events,
  };
}

interface Spark { x: number; y: number; vx: number; vy: number; t0: number; life: number; color: string }
interface Ring { x: number; y: number; t0: number; life: number; r: number; color: string }
interface Floater { x: number; y: number; t0: number; life: number; text: string; color: string; size: number; who: number; sum: number }
interface Shout { who: number; text: string; t0: number; life: number; to: { x: number; y: number } | null }
interface Flare { from: { x: number; y: number }; who: number; t0: number; until: number }

/** What is drawn on top of a snapshot when the floor is paused for an order. */
export interface Overlay {
  /** Where "to me" brings the machine on this floor. Left out: the refuge's own spot. */
  spot?: { x: number; y: number };
  /** Metres of the floor under water, from the south wall. */
  water?: number;
  refuge: RefugeKey | null;
  reach: number;
  /** Machine the lamp is on, and the one it will move to with the next order. */
  lamp: number;
  aim: number;
  /** Marked unit, when there are two. */
  mark: number | null;
  path: { x: number; y: number }[] | null;
  pathOf: number;
  /** Plant in reach with its key and whether it is spent. */
  plant: { key: PlantKey; hot: string; spent: boolean }[];
  /** The patch of floor an item of plant acts on, when the lamp is reading it (ticket shotfirer.3). */
  patch?: { x: number; y: number; hx: number; hy: number }[];
  caption: string;
  paused: boolean;
}

export class Floor {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private W = 620;
  private H = 648;
  /** How much larger the small lettering is drawn, set at each draw from the width the floor is shown at. */
  private grow = 1;
  /** The left and right edges lettering is kept within: the floor while it is clipped to the floor, else the canvas. */
  private edges: [number, number] = [0, 620];
  private S = 27.6;
  private dpr = 1;
  private names: string[];
  private cols: string[];
  private stat: { front: number; back: number; half: number; radius: number; kind: string; torchRange: number; torchHalf: number; full: number }[];
  private rng = makeRng(0xface);
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private floaters: Floater[] = [];
  private shout: Shout | null = null;
  private flare: Flare | null = null;
  /** The open ground on a racked floor, and whether the floor itself is live. */
  private ground: Ground | null;
  private liveFloor: boolean;

  constructor(canvas: HTMLCanvasElement, face: Face) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d")!;
    this.ground = face.ground;
    this.liveFloor = !!FLOORS[face.floor].live;
    this.names = face.ids.map((_, i) => face.name(i));
    this.cols = face.ids.map((_, i) => seatColour(face, i));
    this.stat = face.ids.map((_, i) => {
      const b: Bot = face.bot(i);
      const f = b.footprint;
      return { front: f.front, back: f.back, half: f.half, radius: b.radius, kind: b.kind, torchRange: b.def.tuning.torch.range, torchHalf: b.def.tuning.torch.halfAngle, full: b.def.stats.hp };
    });
    this.size();
  }

  size() {
    this.dpr = Math.min(2.5, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.canvas.style.aspectRatio = `${this.W} / ${this.H}`;
  }

  private sx = (x: number) => this.W / 2 + x * this.S;
  private sy = (y: number) => this.H / 2 - y * this.S;

  /* --------------------------------------------- effects --------------------------------------------- */

  clearFx() {
    this.sparks = [];
    this.rings = [];
    this.floaters = [];
    this.shout = null;
    this.flare = null;
  }
  /** A call, shown over the machine for as long as it holds. */
  say(who: number, text: string, t0: number, life: number, to: { x: number; y: number } | null) {
    this.shout = { who, text, t0, life, to };
  }
  fusee(from: { x: number; y: number }, who: number, t0: number, until: number) {
    this.flare = { from, who, t0, until };
  }
  weld(snap: Snap, amount: number) {
    const b = snap.bots[0]!;
    for (let i = 0; i < 18; i++) {
      const a = this.rng.next() * TAU;
      const v = 1.5 + this.rng.next() * 3;
      this.sparks.push({ x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: snap.t + this.rng.next() * 0.5, life: 0.5, color: C.arc });
    }
    if (amount >= 0.5) this.floaters.push({ x: b.x, y: b.y + 1, t0: snap.t, life: 1.6, text: `+${Math.round(amount)}`, color: C.good, size: 15, who: -1, sum: 0 });
  }

  /** Turn a tick's events into sparks, rings and figures. */
  feed(snap: Snap, idOf: (id: string) => number) {
    for (const e of snap.events) {
      if (e.type === "hit") {
        const who = idOf(e.victim);
        if (e.amount >= 0.8) {
          const n = Math.min(9, 2 + Math.floor(e.amount / 4));
          const color = e.weapon === "torch" || e.weapon === "vent" ? "#ff9a3c" : e.weapon === "shock" ? C.arc : "#ffe9a8";
          for (let i = 0; i < n; i++) {
            const a = this.rng.next() * TAU;
            const v = 2 + this.rng.next() * 5;
            this.sparks.push({ x: e.at.x, y: e.at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: snap.t, life: 0.28 + this.rng.next() * 0.2, color });
          }
        }
        if (who >= 0) {
          const old = this.floaters.find((f) => f.who === who && snap.t - f.t0 < 0.7);
          if (old) {
            old.sum += e.amount;
            old.text = `-${Math.round(old.sum)}`;
            old.size = Math.min(22, 12 + old.sum / 5);
          } else if (e.amount >= 0.25) {
            const b = snap.bots[who]!;
            // Beside the machine, clear of its name plate: on the side away from the nearer wall.
            const off = (this.stat[who]!.radius + 1.1) * (b.x > 6 ? -1 : 1);
            this.floaters.push({ x: b.x + off, y: b.y - 0.4, t0: snap.t, life: 1.5, text: `-${Math.round(e.amount)}`, color: who === 0 ? "#ffb4a2" : C.ink, size: 12, who, sum: e.amount });
          }
        }
      } else if (e.type === "destroyed") {
        this.rings.push({ x: e.at.x, y: e.at.y, t0: snap.t, life: 0.9, r: 3.2, color: C.red });
        this.floaters.push({ x: e.at.x, y: e.at.y + 1.6, t0: snap.t, life: 2.4, text: "OUT", color: C.red, size: 20, who: -1, sum: 0 });
      } else if (e.type === "pitted") {
        this.rings.push({ x: e.at.x, y: e.at.y, t0: snap.t, life: 0.9, r: 2.6, color: C.amber });
        this.floaters.push({ x: e.at.x, y: e.at.y - 2.6, t0: snap.t, life: 2.4, text: "DOWN THE PIT", color: C.amber, size: 17, who: -1, sum: 0 });
      } else if (e.type === "trapped") {
        this.rings.push({ x: e.at.x, y: e.at.y, t0: snap.t, life: 0.6, r: 1.8, color: e.trap === "shock" ? C.arc : C.amber });
      } else if (e.type === "flip" || e.type === "slam") {
        this.rings.push({ x: e.at.x, y: e.at.y, t0: snap.t, life: 0.4, r: 1.3, color: C.ink });
      } else if (e.type === "wall" && e.speed > 3.2) {
        this.rings.push({ x: e.at.x, y: e.at.y, t0: snap.t, life: 0.35, r: 1, color: C.dim });
      }
    }
  }
  /** Is anything still fading at fight time `t`? */
  busy(t: number): boolean {
    return this.sparks.some((s) => t - s.t0 < s.life) || this.rings.some((r) => t - r.t0 < r.life) || this.floaters.some((f) => t - f.t0 < f.life);
  }

  /* ----------------------------------------------- draw ---------------------------------------------- */

  /** `fxT` is the time effects are aged against: the snapshot's own while a beat runs, a little past it while they fade. */
  draw(snap: Snap, ov: Overlay, fxT = snap.t) {
    const g = this.g;
    const { W, H, S } = this;
    // On a narrow screen the floor is drawn at about half size: the small lettering is drawn larger to stay readable.
    const shown = this.canvas.clientWidth;
    this.grow = shown > 0 ? Math.max(1, Math.min(1.6, (W / shown) * 0.8)) : 1;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = C.bg;
    g.fillRect(0, 0, W, H);
    const t = snap.t;
    const x0 = this.sx(-ARENA.half);
    const y0 = this.sy(ARENA.half);
    const side = ARENA.half * 2 * S;

    // Floor plates.
    g.fillStyle = C.floor;
    g.fillRect(x0, y0, side, side);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) if ((i + j) % 2 === 0) {
      g.fillStyle = C.floor2;
      g.fillRect(x0 + i * 2 * S, y0 + j * 2 * S, 2 * S, 2 * S);
    }
    g.strokeStyle = rgba(C.seam, 0.9);
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < 10; i++) {
      g.moveTo(x0 + i * 2 * S, y0); g.lineTo(x0 + i * 2 * S, y0 + side);
      g.moveTo(x0, y0 + i * 2 * S); g.lineTo(x0 + side, y0 + i * 2 * S);
    }
    g.stroke();

    this.plant(snap, ov);
    // The lamp on an item of plant: the patch it acts on, hatched in the lamp's colour.
    if (ov.patch) {
      g.save();
      g.setLineDash([5, 4]);
      g.lineWidth = 2;
      g.strokeStyle = rgba(C.lamp, 0.95);
      g.fillStyle = rgba(C.lamp, 0.14);
      for (const a of ov.patch) {
        const x = this.sx(a.x - a.hx), y = this.sy(a.y + a.hy), w = a.hx * 2 * S, hgt = a.hy * 2 * S;
        g.fillRect(x, y, w, hgt);
        g.strokeRect(x, y, w, hgt);
      }
      g.restore();
    }
    this.racking(snap, t);

    // Walls.
    g.strokeStyle = C.wall;
    g.lineWidth = 7;
    g.strokeRect(x0 - 3.5, y0 - 3.5, side + 7, side + 7);
    g.strokeStyle = C.wallHi;
    g.lineWidth = 1;
    g.strokeRect(x0 - 7, y0 - 7, side + 14, side + 14);

    this.refuges(ov);

    g.save();
    g.beginPath();
    g.rect(x0, y0, side, side);
    g.clip();
    this.edges = [x0, x0 + side];

    // The Wet Levels: water over the floor from the south wall.
    if (ov.water && ov.water > 0) {
      const top = this.sy(-10 + ov.water), bottom = this.sy(-10);
      g.fillStyle = "rgba(70, 150, 215, 0.24)";
      g.fillRect(x0, Math.min(top, bottom), side, Math.abs(bottom - top));
      g.strokeStyle = "rgba(140, 200, 245, 0.75)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x0, top);
      g.lineTo(x0 + side, top);
      g.stroke();
      this.text(`water, ${ov.water} m`, x0 + 44, top + 12, 10, "rgba(170, 215, 250, 0.9)", "center");
    }
    // Fusee reach from the refuge.
    if (ov.refuge && ov.paused) {
      const r = REFUGES[ov.refuge].at;
      g.setLineDash([5, 6]);
      g.strokeStyle = rgba(C.amber, 0.45);
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(this.sx(r.x), this.sy(r.y), ov.reach * S, 0, TAU);
      g.stroke();
      g.setLineDash([]);
      const lab = { x: r.x + ov.reach * 0.72, y: r.y + (ov.refuge === "A" ? 1 : -1) * ov.reach * 0.66 };
      this.text("fusee reach", this.sx(lab.x), this.sy(lab.y), 10, rgba(C.amber, 0.7), "center");
      // Where "to me" brings the machine.
      const sp = ov.spot ?? REFUGES[ov.refuge].spot;
      g.strokeStyle = rgba(C.ink, 0.5);
      g.lineWidth = 1.5;
      const px = this.sx(sp.x), py = this.sy(sp.y);
      g.beginPath();
      g.moveTo(px - 6, py - 6); g.lineTo(px + 6, py + 6); g.moveTo(px - 6, py + 6); g.lineTo(px + 6, py - 6);
      g.stroke();
      this.text("to me", px + 10, py + 4, 10, rgba(C.ink, 0.6), "left");
    }

    // The lamp: a beam from the refuge to the machine it is on.
    if (ov.refuge) {
      const r = REFUGES[ov.refuge].at;
      const b = snap.bots[ov.lamp];
      if (b && b.out !== "pitted") this.beam(r, b, this.stat[ov.lamp]!.radius, 0.13, false);
      const a = snap.bots[ov.aim];
      if (ov.paused && ov.aim !== ov.lamp && a && a.out !== "pitted") this.beam(r, a, this.stat[ov.aim]!.radius, 0.06, true);
    }

    // The lamp's forecast: where the lamped machine goes if you say nothing.
    if (ov.paused && ov.path && ov.path.length > 1) {
      g.setLineDash([2, 5]);
      g.lineCap = "round";
      g.strokeStyle = rgba(C.lamp, 0.85);
      g.lineWidth = 2;
      g.beginPath();
      ov.path.forEach((p, i) => (i ? g.lineTo(this.sx(p.x), this.sy(p.y)) : g.moveTo(this.sx(p.x), this.sy(p.y))));
      g.stroke();
      g.setLineDash([]);
      g.lineCap = "butt";
      const end = ov.path[ov.path.length - 1]!;
      g.strokeStyle = rgba(C.lamp, 0.9);
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(this.sx(end.x), this.sy(end.y), this.stat[ov.pathOf]!.radius * S * 0.8, 0, TAU);
      g.stroke();
    }

    // Machines: wrecks first, the living on top.
    const order = snap.bots.map((_, i) => i).sort((a, b) => Number(snap.bots[a]!.alive) - Number(snap.bots[b]!.alive) || snap.bots[a]!.z - snap.bots[b]!.z);
    for (const i of order) this.machine(snap, i, ov, t);

    // Fusee: thrown from the refuge, then burning beside the machine it stalled.
    if (this.flare && t >= this.flare.t0 && t < this.flare.until) {
      const f = this.flare;
      const b = snap.bots[f.who]!;
      const k = Math.min(1, (t - f.t0) / 0.35);
      const fx = f.from.x + (b.x - f.from.x) * k;
      const fy = f.from.y + (b.y - f.from.y) * k;
      const flick = 0.75 + 0.25 * Math.sin(t * 47);
      const rad = (k < 1 ? 0.7 : 1.5) * S * flick;
      const gr = g.createRadialGradient(this.sx(fx), this.sy(fy), 0, this.sx(fx), this.sy(fy), rad);
      gr.addColorStop(0, "rgba(255,240,235,0.95)");
      gr.addColorStop(0.3, "rgba(255,90,90,0.7)");
      gr.addColorStop(1, "rgba(255,60,60,0)");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(this.sx(fx), this.sy(fy), rad, 0, TAU);
      g.fill();
    }

    // Sparks, rings, figures.
    for (const s of this.sparks) {
      const age = fxT - s.t0;
      if (age < 0 || age >= s.life) continue;
      const k = age / s.life;
      const px = this.sx(s.x + s.vx * age * (1 - k * 0.5));
      const py = this.sy(s.y + s.vy * age * (1 - k * 0.5));
      g.strokeStyle = rgba(s.color.startsWith("#") ? s.color : "#ffe9a8", 1 - k);
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px - s.vx * 1.6, py + s.vy * 1.6);
      g.stroke();
    }
    for (const r of this.rings) {
      const age = fxT - r.t0;
      if (age < 0 || age >= r.life) continue;
      const k = age / r.life;
      g.strokeStyle = rgba(r.color, 1 - k);
      g.lineWidth = 3 * (1 - k) + 0.5;
      g.beginPath();
      g.arc(this.sx(r.x), this.sy(r.y), r.r * S * (0.2 + 0.8 * k), 0, TAU);
      g.stroke();
    }
    g.restore();
    this.edges = [0, W];

    // Name plates and condition, over everything on the floor.
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < snap.bots.length; i++) this.plate(snap, i, placed);

    for (const f of this.floaters) {
      const age = fxT - f.t0;
      if (age < 0 || age >= f.life) continue;
      const k = age / f.life;
      g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      this.text(f.text, this.sx(f.x), this.sy(f.y + k * 1.4), f.size, f.color, "center", true, f.size >= 17 ? HEAD : MONO);
      g.globalAlpha = 1;
    }
    if (this.shout && t >= this.shout.t0 && t < this.shout.t0 + this.shout.life) {
      const b = snap.bots[this.shout.who]!;
      if (this.shout.to) {
        g.setLineDash([6, 5]);
        g.strokeStyle = rgba(C.amber, 0.7);
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(this.sx(b.x), this.sy(b.y));
        g.lineTo(this.sx(this.shout.to.x), this.sy(this.shout.to.y));
        g.stroke();
        g.setLineDash([]);
      }
      this.text(this.shout.text, this.sx(b.x), this.sy(b.y) + this.stat[this.shout.who]!.radius * S + 22, 17, C.amber, "center", true, HEAD);
    }

    // Caption strip along the bottom edge of the floor.
    if (ov.caption) {
      g.fillStyle = rgba(C.dark, 0.72);
      const band = 22 * this.grow;
      g.fillRect(x0, y0 + side - band, side, band);
      this.text(ov.caption, x0 + 8, y0 + side - 7 * this.grow, 11.5, ov.paused ? C.amber : C.ink, "left", false, MONO, side - 16);
    }
    this.text(`N`, x0 + side - 12, y0 + 16, 12, rgba(C.dim, 0.8), "center");
  }

  /** A racked floor: the chamber outside the open ground is shut off behind racking. A live floor shows its bus strips and flashes when it discharges. */
  private racking(snap: Snap, t: number) {
    const G = this.ground;
    if (!G && !this.liveFloor) return;
    const g = this.g;
    const { S } = this;
    const H = ARENA.half;
    const gx0 = this.sx(G ? G.x0 : -H), gx1 = this.sx(G ? G.x1 : H), gy0 = this.sy(G ? G.y1 : H), gy1 = this.sy(G ? G.y0 : -H);
    if (G) {
      g.save();
      g.beginPath();
      g.rect(this.sx(-H), this.sy(H), 2 * H * S, 2 * H * S);
      g.rect(gx0, gy0, gx1 - gx0, gy1 - gy0);
      g.clip("evenodd");
      g.fillStyle = rgba(C.dark, 0.84);
      g.fillRect(this.sx(-H), this.sy(H), 2 * H * S, 2 * H * S);
      g.strokeStyle = rgba(C.wall, 0.55);
      g.lineWidth = 1;
      g.beginPath();
      for (let k = -2 * H * S; k < 4 * H * S; k += 14) {
        g.moveTo(this.sx(-H) + k, this.sy(H));
        g.lineTo(this.sx(-H) + k - 2 * H * S, this.sy(-H));
      }
      g.stroke();
      g.restore();
      // The racking's edge, and a word on the largest stretch of it.
      g.strokeStyle = C.wallHi;
      g.lineWidth = 2;
      g.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
      const spans = [
        { w: G.x0 + H, x: (-H + G.x0) / 2, y: 0 },
        { w: H - G.x1, x: (G.x1 + H) / 2, y: 0 },
        { w: G.y0 + H, x: 0, y: (-H + G.y0) / 2 },
        { w: H - G.y1, x: 0, y: (G.y1 + H) / 2 },
      ].sort((a, b) => b.w - a.w);
      const big = spans[0]!;
      if (big.w > 2) this.text("RACKED OFF", this.sx(big.x), this.sy(big.y) + 5, 15, rgba(C.dim, 0.75), "center", true, HEAD);
    }
    if (this.liveFloor) {
      // Bus strips across the live floor, every metre.
      g.strokeStyle = rgba(C.arc, 0.2);
      g.lineWidth = 2;
      g.beginPath();
      for (let y = gy0 + S * 0.5; y < gy1; y += S) {
        g.moveTo(gx0 + 3, y);
        g.lineTo(gx1 - 3, y);
      }
      g.stroke();
      const age = snap.shockedAt >= 0 ? t - snap.shockedAt : -1;
      if (age >= 0 && age < 0.7) {
        const k = age / 0.7;
        g.fillStyle = rgba(C.arc, 0.42 * (1 - k));
        g.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
        // Over the racking above the room, clear of the machines.
        this.text("THE FLOOR DISCHARGES", (gx0 + gx1) / 2, gy0 > this.sy(H) + 30 ? gy0 - 10 : gy0 + 26, 21, rgba(C.lamp, 1 - k * 0.6), "center", true, HEAD);
      }
    }
  }

  private text(s: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = "left", outline = false, family = MONO, maxWidth?: number) {
    const g = this.g;
    if (px < 14) px *= this.grow;
    g.font = `${family === HEAD ? "" : "500 "}${px}px ${family}`;
    g.textAlign = align;
    g.textBaseline = "alphabetic";
    // Kept inside the canvas: a name or label near the edge is moved in rather than cut.
    const w = Math.min(maxWidth ?? Infinity, g.measureText(s).width);
    const [L, R] = this.edges;
    const lo = L + (align === "center" ? w / 2 + 2 : align === "right" || align === "end" ? w + 2 : 2);
    const hi = R - (align === "center" ? w / 2 + 2 : align === "right" || align === "end" ? 2 : w + 2);
    if (lo <= hi) x = Math.max(lo, Math.min(hi, x));
    if (outline) {
      g.lineWidth = 3;
      g.strokeStyle = rgba(C.dark, 0.85);
      g.lineJoin = "round";
      g.strokeText(s, x, y, maxWidth);
    }
    g.fillStyle = color;
    g.fillText(s, x, y, maxWidth);
  }

  private beam(from: { x: number; y: number }, b: BotSnap, radius: number, alpha: number, dashed: boolean) {
    const g = this.g;
    const { S } = this;
    const fx = this.sx(from.x), fy = this.sy(from.y), bx = this.sx(b.x), by = this.sy(b.y);
    const d = Math.hypot(bx - fx, by - fy) || 1;
    const nx = -(by - fy) / d, ny = (bx - fx) / d;
    const w = (radius + 0.9) * S;
    if (dashed) {
      g.setLineDash([4, 6]);
      g.strokeStyle = rgba(C.lamp, 0.5);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(fx, fy); g.lineTo(bx + nx * w, by + ny * w);
      g.moveTo(fx, fy); g.lineTo(bx - nx * w, by - ny * w);
      g.stroke();
      g.setLineDash([]);
    } else {
      const gr = g.createLinearGradient(fx, fy, bx, by);
      gr.addColorStop(0, rgba(C.lamp, alpha * 2.2));
      gr.addColorStop(1, rgba(C.lamp, alpha));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(fx - nx * 3, fy - ny * 3);
      g.lineTo(bx + nx * w, by + ny * w);
      g.lineTo(bx - nx * w, by - ny * w);
      g.lineTo(fx + nx * 3, fy + ny * 3);
      g.closePath();
      g.fill();
      const pool = g.createRadialGradient(bx, by, 0, bx, by, w * 1.25);
      pool.addColorStop(0, rgba(C.lamp, alpha * 1.6));
      pool.addColorStop(0.75, rgba(C.lamp, alpha));
      pool.addColorStop(1, rgba(C.lamp, 0));
      g.fillStyle = pool;
      g.beginPath();
      g.arc(bx, by, w * 1.25, 0, TAU);
      g.fill();
    }
  }

  private refuges(ov: Overlay) {
    const g = this.g;
    const { S } = this;
    for (const key of ["A", "B"] as RefugeKey[]) {
      const r = REFUGES[key];
      const on = ov.refuge === key;
      const w = 9.2 * S;
      const hgt = 30;
      const cx = this.sx(r.at.x);
      const top = key === "B" ? this.sy(ARENA.half) - 9 - hgt : this.sy(-ARENA.half) + 9;
      g.fillStyle = on ? "#2f6b55" : rgba(C.floor, 0.9);
      g.strokeStyle = on ? C.ink : C.line;
      g.lineWidth = on ? 2 : 1;
      g.fillRect(cx - w / 2, top, w, hgt);
      g.strokeRect(cx - w / 2, top, w, hgt);
      this.text(on ? `REFUGE ${key}, YOUR CAB` : `REFUGE ${key}`, cx - w / 2 + 10, top + 22, 18, on ? C.ink : C.dim, "left", false, HEAD);
      if (!on) this.text(r.name, cx + w / 2 - 10, top + 19, 10.5, C.dim, "right");
      if (on) {
        // The lamp on the sill.
        const ly = key === "B" ? top + hgt : top;
        g.fillStyle = C.lamp;
        g.beginPath();
        g.arc(cx, ly, 4.5, 0, TAU);
        g.fill();
      }
    }
  }

  /** The chamber's plant: its own cycle, and what the operator has worked this beat. */
  private plant(snap: Snap, ov: Overlay) {
    const g = this.g;
    const { S } = this;
    const t = snap.t;
    const worked = (k: PlantKey) => snap.live.includes(k);
    const tag = (k: PlantKey) => ov.plant.find((p) => p.key === k);
    const label = (k: PlantKey, name: string, x: number, y: number) => {
      const p = tag(k);
      if (!ov.paused || !p) return this.text(name, x, y, 9.5, rgba(C.dim, 0.75), "center");
      this.text(p.spent ? `${name} (spent)` : `[${p.hot}] ${name}`, x, y, 10.5, p.spent ? rgba(C.dim, 0.7) : C.amber, "center", true);
    };

    // Pit.
    {
      const P = ARENA.pit;
      const x = this.sx(P.center.x - P.half), y = this.sy(P.center.y + P.half), s = P.half * 2 * S;
      const open = worked("pit") ? 1 : pitOpenAmount(t);
      const phase = pitPhase(t);
      g.fillStyle = "#16241f";
      g.fillRect(x, y, s, s);
      g.save();
      g.beginPath();
      g.rect(x, y, s, s);
      g.clip();
      g.strokeStyle = rgba(C.amber, phase === "warning" ? 0.55 + 0.35 * Math.sin(t * 12) : 0.3);
      g.lineWidth = 5;
      g.beginPath();
      for (let k = -s; k < s * 2; k += 16) { g.moveTo(x + k, y); g.lineTo(x + k - s, y + s); }
      g.stroke();
      g.restore();
      if (open > 0) {
        const hw = (s / 2) * open;
        const gr = g.createRadialGradient(x + s / 2, y + s / 2, 0, x + s / 2, y + s / 2, s * 0.75);
        gr.addColorStop(0, "#000");
        gr.addColorStop(1, "#050b09");
        g.fillStyle = gr;
        g.fillRect(x + s / 2 - hw, y, hw * 2, s);
      }
      g.strokeStyle = open > 0 ? C.red : phase === "warning" ? C.amber : rgba(C.amber, 0.6);
      g.lineWidth = open > 0 ? 2.5 : 1.5;
      g.strokeRect(x, y, s, s);
      label("pit", open > 0 ? "pit, open" : "pit", x + s / 2, y + s / 2 + 4);
    }
    // Live plates.
    ARENA.shock.plates.forEach((pl, i) => {
      const hf = ARENA.shock.half;
      const x = this.sx(pl.center.x - hf), y = this.sy(pl.center.y + hf), s = hf * 2 * S;
      const armed = worked("plates") && snap.plateArmed[i];
      const charge = armed ? 0.75 + 0.25 * Math.sin(t * 30 + i) : shockCharge(i, t);
      const live = shockPhase(i, t) === "live";
      g.fillStyle = rgba(C.arc, 0.05 + 0.3 * charge + (live ? 0.3 : 0));
      g.fillRect(x, y, s, s);
      g.strokeStyle = rgba(C.arc, 0.3 + 0.6 * charge);
      g.lineWidth = 1;
      g.beginPath();
      for (let k = 1; k < 6; k++) { g.moveTo(x + (k * s) / 6, y + 3); g.lineTo(x + (k * s) / 6, y + s - 3); }
      g.stroke();
      g.lineWidth = charge > 0 ? 2 : 1.2;
      g.strokeRect(x, y, s, s);
      if (charge > 0.2) {
        g.strokeStyle = rgba("#ffffff", 0.5 * charge);
        g.lineWidth = 1.2;
        g.beginPath();
        let px = x + 4, py = y + s * (0.3 + 0.4 * this.rng.next());
        g.moveTo(px, py);
        while (px < x + s - 6) { px += 6 + this.rng.next() * 8; py = y + 5 + this.rng.next() * (s - 10); g.lineTo(Math.min(px, x + s - 3), py); }
        g.stroke();
      }
      if (i === 0) label("plates", "live plates", x + s / 2, y + s + 12);
      else this.text("live plate", x + s / 2, y + s + 12, 9.5, rgba(C.dim, 0.75), "center");
    });
    // Kick plate.
    {
      const P = ARENA.pad;
      const x = this.sx(P.center.x - P.half), y = this.sy(P.center.y + P.half), s = P.half * 2 * S;
      const charge = worked("kick") && snap.kickArmed ? 0.8 + 0.2 * Math.sin(t * 26) : padCharge(t);
      g.fillStyle = rgba(C.amber, 0.08 + 0.45 * charge);
      g.fillRect(x, y, s, s);
      g.strokeStyle = rgba(C.amber, 0.45 + 0.5 * charge);
      g.lineWidth = charge > 0 ? 2.2 : 1.3;
      g.strokeRect(x, y, s, s);
      g.beginPath();
      for (const o of [0.62, 0.36]) { g.moveTo(x + s * 0.25, y + s * (o + 0.14)); g.lineTo(x + s / 2, y + s * (o - 0.1)); g.lineTo(x + s * 0.75, y + s * (o + 0.14)); }
      g.stroke();
      label("kick", "kick plate", x + s / 2, y + s + 12);
    }
    // Cutters.
    ARENA.saws.slots.forEach((sl, i) => {
      const key: PlantKey = i === 0 ? "cutw" : "cute";
      const x = this.sx(sl.center.x - sl.halfX), y = this.sy(sl.center.y + sl.halfY), w = sl.halfX * 2 * S, hh = sl.halfY * 2 * S;
      const up = worked(key) ? 1 : sawRaise(t);
      g.fillStyle = "#101c18";
      g.fillRect(x, y, w, hh);
      g.strokeStyle = up > 0 ? rgba(C.red, 0.5 + 0.5 * up) : rgba(C.steel, 0.35);
      g.lineWidth = up > 0 ? 2 : 1.2;
      g.strokeRect(x, y, w, hh);
      g.strokeStyle = rgba(C.steel, 0.3);
      g.beginPath();
      g.moveTo(x + w / 2, y + 4); g.lineTo(x + w / 2, y + hh - 4);
      g.stroke();
      if (up > 0) {
        const n = 4;
        for (let k = 0; k < n; k++) {
          const cy = y + ((k + 0.5) * hh) / n;
          const r = (w / 2 - 2) * up;
          g.fillStyle = rgba(C.steel, 0.35 + 0.5 * up);
          g.beginPath();
          const teeth = 10;
          for (let q = 0; q <= teeth * 2; q++) {
            const a = (q / (teeth * 2)) * TAU + t * 22 * (k % 2 ? 1 : -1);
            const rr = q % 2 ? r : r * 0.72;
            const px = x + w / 2 + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
            q ? g.lineTo(px, py) : g.moveTo(px, py);
          }
          g.closePath();
          g.fill();
        }
      }
      label(key, i === 0 ? "west cutter" : "east cutter", x + w / 2, y + hh + 12);
    });
    // Burners.
    ARENA.vents.slots.forEach((v, i) => {
      const cx = this.sx(v.x), cy = this.sy(v.y), r = ARENA.vents.radius * S;
      const lvl = worked("burners") ? 0.8 + 0.2 * Math.sin(t * 40 + i * 2) : ventLevel(i, t);
      g.fillStyle = "#14211c";
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
      if (lvl > 0) {
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r * (0.7 + 0.7 * lvl));
        gr.addColorStop(0, rgba("#fff1b8", Math.min(1, 0.3 + lvl)));
        gr.addColorStop(0.45, rgba("#ff9a3c", 0.25 + 0.6 * lvl));
        gr.addColorStop(1, rgba("#ff5a1f", 0));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(cx, cy, r * (0.7 + 0.7 * lvl), 0, TAU);
        g.fill();
      }
      g.strokeStyle = lvl > 0 ? rgba("#ff9a3c", 0.9) : rgba("#ff9a3c", 0.4);
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.stroke();
      g.fillStyle = rgba("#ff9a3c", 0.5);
      g.beginPath();
      g.arc(cx, cy, 2.5, 0, TAU);
      g.fill();
      if (i === 2) label("burners", "burners", cx, cy + r + 13);
    });
  }

  private machine(snap: Snap, i: number, ov: Overlay, t: number) {
    const g = this.g;
    const { S } = this;
    const b = snap.bots[i]!;
    const st = this.stat[i]!;
    const col = this.cols[i] ?? SEAT[1]!;
    if (b.out === "pitted" && b.pitFall >= 1) return;
    const px = this.sx(b.x), py = this.sy(b.y);
    const lift = 1 + b.z * 0.14;
    const fall = b.out === "pitted" ? 1 - b.pitFall : 1;

    // Shadow when thrown.
    if (b.z > 0.05) {
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.beginPath();
      g.ellipse(px + b.z * 3, py + b.z * 5, st.radius * S, st.radius * S * 0.8, 0, 0, TAU);
      g.fill();
    }
    // Lamp ring and mark.
    if (b.alive && ov.lamp === i) {
      g.strokeStyle = rgba(C.lamp, 0.9);
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(px, py, (st.radius + 0.75) * S, 0, TAU);
      g.stroke();
    }
    if (b.alive && ov.mark === i) {
      g.strokeStyle = C.amber;
      g.lineWidth = 2;
      const r = (st.radius + 1.0) * S;
      for (let q = 0; q < 4; q++) {
        const a = q * (TAU / 4) + TAU / 8;
        g.beginPath();
        g.arc(px, py, r, a - 0.22, a + 0.22);
        g.stroke();
      }
    }

    g.save();
    g.translate(px, py);
    g.rotate(-b.h);
    g.scale(S * lift * fall, S * lift * fall);
    g.globalAlpha = b.out === "pitted" ? fall : 1;
    const dead = !b.alive;
    const body = dead ? "#3a4440" : col;
    const { front, back, half } = st;

    // Torch flame under the chassis line.
    if (!dead && st.kind === "torch" && b.firing) {
      const len = st.torchRange;
      const gr = g.createRadialGradient(front, 0, 0.1, front, 0, len);
      gr.addColorStop(0, "rgba(255,244,190,0.95)");
      gr.addColorStop(0.5, "rgba(255,150,50,0.7)");
      gr.addColorStop(1, "rgba(255,80,20,0)");
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(front, 0);
      g.arc(front, 0, len, -st.torchHalf, st.torchHalf);
      g.closePath();
      g.fill();
    }
    if (!dead && st.kind === "ram" && b.boosting) {
      g.fillStyle = "rgba(255,170,70,0.7)";
      g.beginPath();
      g.moveTo(-back, -half * 0.5); g.lineTo(-back - 1.3, 0); g.lineTo(-back, half * 0.5);
      g.closePath();
      g.fill();
    }
    // Treads.
    g.fillStyle = dead ? "#1c2522" : "#0d1512";
    g.fillRect(-back - 0.04, -half - 0.1, front + back + 0.08, 0.24);
    g.fillRect(-back - 0.04, half - 0.14, front + back + 0.08, 0.24);
    // Chassis.
    g.fillStyle = body;
    g.strokeStyle = dead ? "#222b28" : shade(col, -0.55);
    g.lineWidth = 0.07;
    g.beginPath();
    g.rect(-back, -half, front + back, half * 2);
    g.fill();
    g.stroke();
    g.fillStyle = dead ? "#2b3431" : shade(col, -0.25);
    g.fillRect(-back + 0.12, -half * 0.55, (front + back) * 0.42, half * 1.1);
    g.fillStyle = dead ? "#4a5450" : shade(col, 0.45);
    g.fillRect(front - 0.16, -half * 0.8, 0.1, half * 1.6);

    // Weapon.
    const steel = dead ? "#56605c" : C.steel;
    g.strokeStyle = steel;
    g.fillStyle = steel;
    g.lineCap = "round";
    switch (st.kind) {
      case "saw": {
        g.lineWidth = 0.14;
        g.beginPath();
        g.moveTo(front - 0.25, 0); g.lineTo(front + 0.75, 0);
        g.stroke();
        if (!dead) {
          g.lineWidth = 0.05;
          g.strokeStyle = rgba("#ffffff", 0.25 + 0.6 * b.spin);
          const wob = Math.sin(t * 60) * 0.06 * b.spin;
          g.beginPath();
          g.moveTo(front - 0.2, wob); g.lineTo(front + 0.72, -wob);
          g.stroke();
        }
        break;
      }
      case "spinner": {
        const r = st.radius * 0.6 + 0.45;
        const cx = st.radius * 0.5;
        if (!dead) {
          g.fillStyle = rgba(C.steel, 0.1 + 0.22 * b.spin);
          g.beginPath();
          g.arc(cx, 0, r, 0, TAU);
          g.fill();
        }
        const a = dead ? 0.6 : t * 34 * (0.2 + b.spin);
        g.lineWidth = 0.2;
        g.strokeStyle = steel;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r, Math.sin(a) * r); g.lineTo(cx - Math.cos(a) * r, -Math.sin(a) * r);
        g.stroke();
        break;
      }
      case "hammer": {
        const reach = b.hammer === "windup" ? 0.35 : b.hammer === "strike" ? 0.95 : b.hammer === "recover" ? 0.8 : 0.6;
        g.lineWidth = 0.14;
        g.beginPath();
        g.moveTo(0, 0); g.lineTo(front + reach - 0.2, 0);
        g.stroke();
        g.fillStyle = b.hammer === "strike" && !dead ? "#ffffff" : steel;
        g.fillRect(front + reach - 0.3, -0.36, 0.5, 0.72);
        break;
      }
      case "grabber": {
        const openA = b.holding ? 0.12 : 0.55;
        g.lineWidth = 0.14;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(front - 0.1, s * half * 0.55);
          g.lineTo(front + 0.55, s * (half * 0.55 + Math.sin(openA) * 0.5));
          g.lineTo(front + 1.0, s * Math.sin(openA) * 0.35);
          g.stroke();
        }
        break;
      }
      case "flipper": {
        const ext = b.flip * 0.5;
        g.fillStyle = b.flip > 0.3 && !dead ? "#ffffff" : steel;
        g.beginPath();
        g.moveTo(front - 0.05, -half * 0.85); g.lineTo(front + 0.6 + ext, -half * 0.6); g.lineTo(front + 0.6 + ext, half * 0.6); g.lineTo(front - 0.05, half * 0.85);
        g.closePath();
        g.fill();
        break;
      }
      case "torch": {
        g.fillRect(front - 0.05, -0.14, 0.42, 0.28);
        break;
      }
      case "ram": {
        g.fillRect(front - 0.02, -half - 0.16, 0.3, half * 2 + 0.32);
        break;
      }
    }
    g.lineCap = "butt";
    if (dead && b.out === "destroyed") {
      g.strokeStyle = "#11100f";
      g.lineWidth = 0.14;
      g.beginPath();
      g.moveTo(-back * 0.7, -half * 0.7); g.lineTo(front * 0.7, half * 0.7);
      g.moveTo(-back * 0.7, half * 0.7); g.lineTo(front * 0.7, -half * 0.7);
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;

    if (!b.alive) return;
    // Alight.
    if (b.burn > 0) {
      for (let k = 0; k < 4; k++) {
        const a = t * 9 + k * 1.7;
        const fx = px + Math.cos(a * 1.3) * st.radius * S * 0.5, fy = py + Math.sin(a) * st.radius * S * 0.5 - 3;
        const gr = g.createRadialGradient(fx, fy, 0, fx, fy, 9);
        gr.addColorStop(0, "rgba(255,230,150,0.9)");
        gr.addColorStop(1, "rgba(255,100,30,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(fx, fy, 9, 0, TAU);
        g.fill();
      }
    }
    // Stalled.
    if (b.stun > 0.05) {
      g.setLineDash([3, 4]);
      g.strokeStyle = C.arc;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(px, py, (st.radius + 0.35) * S, t * 3, t * 3 + TAU);
      g.stroke();
      g.setLineDash([]);
    }
  }

  private plate(snap: Snap, i: number, placed: { x: number; y: number }[]) {
    const g = this.g;
    const { S } = this;
    const b = snap.bots[i]!;
    const st = this.stat[i]!;
    if (b.out === "pitted") return;
    const col = this.cols[i] ?? SEAT[1]!;
    const px = this.sx(b.x);
    let py = this.sy(b.y) - (st.radius + 0.55) * S - b.z * 4;
    const below = this.sy(b.y) + (st.radius + 0.55) * S + 22;
    const clash = (y: number) => placed.some((q) => Math.abs(q.x - px) < 84 && Math.abs(q.y - y) < 24);
    if (py < this.sy(ARENA.half) + 26 || (clash(py) && !clash(below) && below < this.sy(-ARENA.half) - 30)) py = below;
    placed.push({ x: px, y: py });
    const name = this.names[i]!.toUpperCase();
    this.text(name, px, py - 7, 11, b.alive ? col : C.dim, "center", true);
    if (!b.alive) {
      this.text("out", px, py + 5, 10, C.dim, "center", true);
      return;
    }
    const w = 46;
    g.fillStyle = rgba(C.dark, 0.85);
    g.fillRect(px - w / 2 - 1, py - 4, w + 2, 6);
    g.fillStyle = b.frac > 0.5 ? C.good : b.frac > 0.25 ? C.amber : C.red;
    g.fillRect(px - w / 2, py - 3, w * b.frac, 4);
    if (b.stun > 0.05) this.text("stalled", px, py + 13, 10, C.arc, "center", true);
  }
}
