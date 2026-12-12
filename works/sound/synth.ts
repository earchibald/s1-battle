/**
 * Synthesised stand-ins for the sound kit: every name in the contract has a small physical-model recipe here (filtered
 * noise, struck modes, thumps), rendered once into plain sample arrays. They are what plays until a recorded take is in
 * the manifest, and what plays if a file fails to load. Pure functions, no DOM: safe under Node.
 */

export const SFX_NAMES = [
  "step", "step-wet", "step-grit", "step-plate", "turn", "bump", "cage-gate", "cage-run", "cage-land", "lever", "wheel",
  "sluice", "damper", "door-open", "door-shut", "hatch", "crate-open", "brass", "lamp-up", "lamp-gutter", "weld", "fusee",
  "drip", "timber-creak", "props-out", "alarm-face", "win", "loss",
  "drawer", "paper", "stamp", "sign", "punch-clock", "tube", "safe-open", "key", "curtain", "saw-cut", "jack-lift", "horn",
  "knock-flat", "machine-roll", "watch-step", "torch-click", "caught", "haul", "whistle", "ui-tick", "ui-pencil", "ui-play",
  "ui-deny",
] as const;

export const AMBIENCE_NAMES = ["deep-stores", "deep-wet", "deep-hot", "deep-old", "offices-night", "pit-top"] as const;

type Buf = Float32Array;

/** A small seeded generator so each name's stand-ins are the same every time. */
function prng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

class Kit {
  constructor(public sr: number, public r: () => number) {}
  buf(sec: number): Buf { return new Float32Array(Math.max(1, Math.floor(sec * this.sr))); }
  n(): number { return this.r() * 2 - 1; }
  /** Add `src` into `dst` at `at` seconds, scaled. */
  mix(dst: Buf, src: Buf, at = 0, g = 1): Buf {
    const o = Math.floor(at * this.sr);
    for (let i = 0; i < src.length && o + i < dst.length; i++) if (o + i >= 0) dst[o + i]! += src[i]! * g;
    return dst;
  }
  /** White noise through a state-variable filter. mode: lp, bp, hp. f may be a function of time 0..1. */
  noise(sec: number, f: number | ((t: number) => number), q = 0.7, mode: "lp" | "bp" | "hp" = "bp"): Buf {
    const out = this.buf(sec), len = out.length;
    let lo = 0, band = 0;
    const damp = 1 / Math.max(0.5, q);
    for (let i = 0; i < len; i++) {
      const fc = typeof f === "number" ? f : f(i / len);
      const k = 2 * Math.sin(Math.PI * Math.min(fc, this.sr / 6) / this.sr);
      const x = this.n();
      lo += k * band;
      const hi = x - lo - damp * band;
      band += k * hi;
      out[i] = mode === "lp" ? lo : mode === "hp" ? hi : band;
    }
    return out;
  }
  /** Multiply by an attack / exponential-decay envelope (seconds). */
  env(b: Buf, attack: number, decay: number, hold = 0): Buf {
    const a = attack * this.sr, h = hold * this.sr, d = decay * this.sr;
    for (let i = 0; i < b.length; i++) {
      const e = i < a ? i / a : i < a + h ? 1 : Math.exp(-(i - a - h) / Math.max(1, d / 4.6));
      b[i]! *= e;
    }
    return b;
  }
  /** A struck object: decaying sine partials (freq, decay seconds, amp). */
  modal(modes: [number, number, number][], sec: number, detune = 0.01): Buf {
    const out = this.buf(sec);
    for (const [f0, dec, amp] of modes) {
      const f = f0 * (1 + detune * this.n()), ph = this.r() * 6.283;
      const w = (2 * Math.PI * f) / this.sr, k = 4.6 / (dec * this.sr);
      for (let i = 0; i < out.length; i++) out[i]! += amp * Math.sin(ph + w * i) * Math.exp(-k * i);
    }
    // A strike has a click at the front.
    const c = this.env(this.noise(0.006, 4000, 0.8, "hp"), 0.0005, 0.005);
    return this.mix(out, c, 0, 0.5);
  }
  /** A low thump: a sine falling in pitch, under a dull noise knock. */
  thump(f = 80, dec = 0.12, knock = 0.6, knockF = 900): Buf {
    const out = this.buf(dec + 0.05);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / this.sr;
      ph += (2 * Math.PI * f * (1 + 1.2 * Math.exp(-t / 0.012))) / this.sr;
      out[i] = Math.sin(ph) * Math.exp(-t / (dec / 4.6));
    }
    return this.mix(out, this.env(this.noise(0.05, knockF, 0.6, "lp"), 0.001, 0.04), 0, knock);
  }
  /** A creak: a buzzy tone (a stick-slip train of pulses) wandering in pitch, through a resonance. */
  creak(sec: number, f0: number, f1: number, res = 900): Buf {
    const raw = this.buf(sec);
    let ph = 0;
    for (let i = 0; i < raw.length; i++) {
      const t = i / raw.length;
      const f = f0 + (f1 - f0) * t + 6 * Math.sin(t * 40 + this.r() * 0.3);
      ph += f / this.sr;
      if (ph >= 1) { ph -= 1; raw[i] = 1 * (0.6 + 0.4 * this.r()); }
    }
    // Resonate it.
    const out = this.buf(sec);
    let lo = 0, band = 0;
    const k = 2 * Math.sin((Math.PI * res) / this.sr);
    for (let i = 0; i < raw.length; i++) {
      lo += k * band; const hi = raw[i]! - lo - 0.15 * band; band += k * hi; out[i] = band;
    }
    for (let i = 0; i < out.length; i++) { const t = i / out.length; out[i]! *= Math.sin(Math.PI * Math.min(1, t * 1.1)) ** 0.7; }
    return out;
  }
  tone(sec: number, f: number, shape: "sine" | "saw" = "sine", vib = 0): Buf {
    const out = this.buf(sec);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      ph += (f * (1 + vib * Math.sin((2 * Math.PI * 5.5 * i) / this.sr))) / this.sr;
      const p = ph % 1;
      out[i] = shape === "sine" ? Math.sin(2 * Math.PI * p) : 2 * p - 1;
    }
    return out;
  }
  lowpass(b: Buf, f: number): Buf {
    const a = 1 - Math.exp((-2 * Math.PI * f) / this.sr);
    let y = 0;
    for (let i = 0; i < b.length; i++) { y += a * (b[i]! - y); b[i] = y; }
    return b;
  }
  /** Random little impulses (grit, crackle), filtered. */
  grains(sec: number, perSec: number, f: number, dec = 0.004): Buf {
    const out = this.buf(sec);
    const count = Math.floor(sec * perSec);
    for (let c = 0; c < count; c++) {
      const g = this.env(this.noise(dec * 3, f * (0.7 + 0.6 * this.r()), 1.2, "bp"), 0.0003, dec);
      this.mix(out, g, this.r() * sec, 0.3 + 0.7 * this.r());
    }
    return out;
  }
}

function normalize(b: Buf, peak = 0.7): Buf {
  let m = 0;
  for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]!));
  if (m > 0) for (let i = 0; i < b.length; i++) b[i]! *= peak / m;
  // Short fades so nothing clicks.
  const f = Math.min(64, b.length >> 2);
  for (let i = 0; i < f; i++) { b[i]! *= i / f; b[b.length - 1 - i]! *= i / f; }
  return b;
}

type Recipe = (k: Kit) => Buf;

const step = (k: Kit, low = 85, cut = 1500): Buf => {
  const b = k.buf(0.22);
  k.mix(b, k.thump(low, 0.07, 0.8, cut), 0, 0.8);                      // heel
  k.mix(b, k.env(k.noise(0.08, 2200, 0.8, "bp"), 0.002, 0.06), 0.004, 0.35);  // scuff
  k.mix(b, k.thump(low * 1.2, 0.05, 0.6, cut * 1.3), 0.045 + 0.02 * k.r(), 0.45);  // toe
  return b;
};

const RECIPES: Record<string, Recipe> = {
  step: (k) => step(k),
  "watch-step": (k) => { const b = step(k, 68, 900); k.mix(b, k.creak(0.12, 300, 260, 1400), 0.05, 0.08); return b; },
  "step-wet": (k) => { const b = step(k, 80, 1200); k.mix(b, k.env(k.noise(0.18, (t) => 2600 - 1200 * t, 2.5, "bp"), 0.004, 0.14), 0.01, 0.6); return b; },
  "step-grit": (k) => { const b = step(k, 85, 1600); k.mix(b, k.grains(0.12, 260, 3500, 0.003), 0.005, 0.7); return b; },
  "step-plate": (k) => { const b = step(k, 95, 1800); k.mix(b, k.modal([[310, 0.12, 0.5], [742, 0.09, 0.35], [1630, 0.06, 0.2]], 0.25), 0.002, 0.45); return b; },
  turn: (k) => k.env(k.noise(0.3, (t) => 900 + 600 * Math.sin(Math.PI * t), 1.5, "bp"), 0.08, 0.2),
  bump: (k) => { const b = k.thump(60, 0.18, 0.9, 700); k.mix(b, k.grains(0.2, 60, 2500), 0.03, 0.4); return b; },
  "cage-gate": (k) => {
    const b = k.buf(1.0);
    for (let i = 0; i < 7; i++) k.mix(b, k.modal([[420 + 90 * k.r(), 0.15, 0.5], [1130 + 200 * k.r(), 0.1, 0.3], [2410, 0.05, 0.15]], 0.25), 0.05 * i + 0.02 * k.r(), 0.4);
    k.mix(b, k.modal([[180, 0.4, 0.7], [520, 0.3, 0.5], [1310, 0.2, 0.3]], 0.6), 0.4, 0.9);
    k.mix(b, k.thump(70, 0.15, 0.5), 0.4, 0.6);
    return b;
  },
  "cage-run": (k) => {
    const b = k.env(k.noise(2.2, 160, 0.7, "lp"), 0.3, 0.6, 1.2);
    for (let t = 0.1; t < 2; t += 0.22 + 0.05 * k.r()) k.mix(b, k.modal([[600 + 200 * k.r(), 0.06, 0.4], [1500, 0.04, 0.2]], 0.1), t, 0.12);
    return b;
  },
  "cage-land": (k) => { const b = k.thump(48, 0.35, 1, 500); k.mix(b, k.modal([[150, 0.5, 0.6], [410, 0.35, 0.4], [990, 0.2, 0.25]], 0.6), 0.005, 0.6); k.mix(b, k.grains(0.3, 40, 1800), 0.05, 0.3); return b; },
  lever: (k) => { const b = k.buf(0.6); for (let i = 0; i < 5; i++) k.mix(b, k.modal([[2100, 0.02, 0.5], [3500, 0.015, 0.3]], 0.04), 0.05 * i, 0.3); k.mix(b, k.modal([[240, 0.2, 0.8], [690, 0.12, 0.4]], 0.3), 0.3, 0.9); k.mix(b, k.thump(90, 0.08), 0.3, 0.4); return b; },
  wheel: (k) => { const b = k.creak(0.9, 520, 440, 1300); k.mix(b, k.grains(0.9, 18, 2400, 0.006), 0, 0.4); return b; },
  sluice: (k) => k.env(k.noise(1.8, (t) => 700 + 900 * t, 0.6, "bp"), 0.25, 0.6, 0.8),
  damper: (k) => { const b = k.env(k.noise(0.5, (t) => 1500 - 900 * t, 2, "bp"), 0.05, 0.3); k.mix(b, k.modal([[130, 0.4, 0.8], [355, 0.3, 0.5], [870, 0.2, 0.3]], 0.6), 0.42, 0.9); return b; },
  "door-open": (k) => { const b = k.creak(0.8, 190, 330, 800); k.mix(b, k.modal([[1800, 0.03, 0.5]], 0.05), 0, 0.3); return b; },
  "door-shut": (k) => { const b = k.thump(70, 0.2, 0.9, 600); k.mix(b, k.modal([[1900, 0.04, 0.5], [3100, 0.03, 0.3]], 0.06), 0.06, 0.4); return b; },
  hatch: (k) => { const b = k.thump(65, 0.2, 0.8, 700); k.mix(b, k.modal([[260, 0.35, 0.6], [640, 0.25, 0.4], [1450, 0.15, 0.25]], 0.5), 0.003, 0.7); return b; },
  "crate-open": (k) => { const b = k.creak(0.35, 260, 200, 1100); k.mix(b, k.env(k.noise(0.08, 1300, 1, "bp"), 0.001, 0.06), 0.33, 1.2); k.mix(b, k.thump(110, 0.08), 0.38, 0.6); return b; },
  brass: (k) => { const b = k.modal([[1320, 0.6, 0.6], [3010, 0.4, 0.4], [5230, 0.25, 0.25]], 0.8); k.mix(b, k.modal([[1460, 0.4, 0.4], [3390, 0.3, 0.3]], 0.6), 0.09, 0.5); return b; },
  "lamp-up": (k) => { const b = k.modal([[2600, 0.02, 0.4]], 0.04); k.mix(b, k.env(k.noise(0.5, (t) => 400 + 900 * t, 0.8, "bp"), 0.12, 0.3), 0.03, 0.6); return b; },
  "lamp-gutter": (k) => { const b = k.noise(0.7, 700, 0.8, "bp"); for (let i = 0; i < b.length; i++) b[i]! *= Math.abs(Math.sin(i / 900 + Math.sin(i / 2300) * 3)) * Math.exp(-i / (0.5 * k.sr)); return b; },
  weld: (k) => { const b = k.grains(1.2, 900, 4500, 0.002); k.mix(b, k.env(k.noise(1.2, 6000, 0.7, "hp"), 0.02, 0.3, 0.8), 0, 0.15); return b; },
  fusee: (k) => { const b = k.env(k.noise(0.12, 3000, 0.9, "bp"), 0.003, 0.1); k.mix(b, k.env(k.noise(1.0, 2500, 0.5, "hp"), 0.1, 0.5, 0.3), 0.08, 0.35); k.mix(b, k.grains(1, 80, 3000), 0.08, 0.3); return b; },
  drip: (k) => { const b = k.buf(0.25); let ph = 0; for (let i = 0; i < b.length; i++) { const t = i / k.sr; ph += (900 + 1400 * Math.min(1, t / 0.03)) / k.sr; b[i] = Math.sin(2 * Math.PI * ph) * Math.exp(-t / 0.025); } return b; },
  "timber-creak": (k) => k.creak(1.1, 140, 95, 650),
  "props-out": (k) => { const b = k.env(k.noise(2.0, 120, 0.7, "lp"), 0.4, 0.8, 0.6); for (let i = 0; i < 4; i++) k.mix(b, k.env(k.noise(0.1, 900 + 500 * k.r(), 1, "bp"), 0.001, 0.08), 0.2 + 0.35 * i + 0.1 * k.r(), 1.2); k.mix(b, k.creak(0.6, 120, 80, 500), 0.05, 0.5); return b; },
  "alarm-face": (k) => { const bell = k.modal([[1050, 0.15, 0.6], [2520, 0.1, 0.3]], 0.15); const b = k.buf(1.4); for (let t = 0; t < 1.3; t += 0.045) k.mix(b, bell, t, 0.4); return b; },
  win: (k) => { const b = k.modal([[880, 1.2, 0.6], [2214, 0.8, 0.3], [3960, 0.5, 0.15]], 1.4); k.mix(b, k.modal([[1175, 1.1, 0.5], [2950, 0.7, 0.25]], 1.2), 0.22, 0.7); return b; },
  loss: (k) => { const b = k.thump(52, 0.5, 1, 400); k.mix(b, k.modal([[110, 0.9, 0.5], [262, 0.6, 0.3], [470, 0.4, 0.2]], 1.0), 0.01, 0.5); return b; },
  drawer: (k) => { const b = k.env(k.noise(0.4, 900, 0.7, "lp"), 0.04, 0.3, 0.1); k.mix(b, k.grains(0.35, 50, 1500), 0, 0.3); k.mix(b, k.thump(120, 0.08, 0.8, 1200), 0.38, 0.8); return b; },
  paper: (k) => { const b = k.noise(0.4, 4200, 0.6, "hp"); for (let i = 0; i < b.length; i++) b[i]! *= (0.3 + 0.7 * Math.abs(Math.sin(i / 700 + Math.sin(i / 1700) * 2))) * Math.sin(Math.PI * i / b.length); return b; },
  stamp: (k) => { const b = k.thump(140, 0.06, 1.1, 1800); k.mix(b, k.thump(90, 0.1, 0.5, 700), 0.012, 0.8); return b; },
  sign: (k) => { const b = k.noise(0.6, (t) => 3000 + 900 * Math.sin(t * 25), 3, "bp"); for (let i = 0; i < b.length; i++) b[i]! *= (0.4 + 0.6 * Math.abs(Math.sin(i / 1100))) * Math.sin(Math.PI * i / b.length); return b; },
  "punch-clock": (k) => { const b = k.thump(160, 0.06, 1, 2200); k.mix(b, k.modal([[340, 0.2, 0.6], [910, 0.1, 0.3]], 0.25), 0.002, 0.6); k.mix(b, k.modal([[1760, 0.5, 0.35], [4400, 0.2, 0.15]], 0.6), 0.09, 0.5); return b; },
  tube: (k) => { const b = k.env(k.noise(0.8, (t) => 300 + 1400 * t * t, 1.2, "bp"), 0.25, 0.15, 0.3); k.mix(b, k.thump(150, 0.08, 0.8, 1500), 0.72, 0.9); return b; },
  "safe-open": (k) => { const b = k.buf(0.9); for (let i = 0; i < 4; i++) k.mix(b, k.modal([[2400 + 300 * k.r(), 0.02, 0.4]], 0.04), 0.08 * i, 0.3); k.mix(b, k.modal([[160, 0.4, 0.8], [430, 0.3, 0.4]], 0.5), 0.4, 0.8); k.mix(b, k.creak(0.4, 230, 300, 900), 0.5, 0.3); return b; },
  key: (k) => { const b = k.buf(0.5); for (let i = 0; i < 4; i++) k.mix(b, k.modal([[3200 + 1200 * k.r(), 0.08, 0.4], [5100 + 800 * k.r(), 0.05, 0.2]], 0.12), 0.05 * i + 0.03 * k.r(), 0.4); k.mix(b, k.modal([[1900, 0.03, 0.5]], 0.05), 0.3, 0.5); return b; },
  curtain: (k) => k.env(k.noise(0.6, (t) => 1200 + 1500 * Math.sin(Math.PI * t), 0.6, "bp"), 0.1, 0.4),
  "saw-cut": (k) => { const b = k.buf(1.2); for (let i = 0; i < 4; i++) k.mix(b, k.env(k.noise(0.25, (t) => 1800 + 1200 * t, 4, "bp"), 0.08, 0.15), 0.3 * i, 0.7); return b; },
  "jack-lift": (k) => { const b = k.buf(0.9); for (let i = 0; i < 6; i++) k.mix(b, k.modal([[1600 + 120 * i, 0.03, 0.5], [2800, 0.02, 0.2]], 0.05), 0.13 * i, 0.4); k.mix(b, k.creak(0.8, 110, 150, 600), 0, 0.3); return b; },
  horn: (k) => { const b = k.tone(1.3, 175, "saw", 0.004); k.mix(b, k.tone(1.3, 262, "saw", 0.004), 0, 0.6); k.lowpass(b, 900); return k.env(b, 0.06, 0.3, 0.9); },
  "knock-flat": (k) => { const b = k.thump(42, 0.45, 1, 500); k.mix(b, k.modal([[95, 0.8, 0.5], [240, 0.5, 0.4], [610, 0.3, 0.3]], 0.9), 0.005, 0.8); k.mix(b, k.grains(0.6, 60, 2000), 0.05, 0.5); return b; },
  "machine-roll": (k) => { const b = k.tone(1.4, 118, "saw", 0.01); k.lowpass(b, 500); for (let i = 0; i < b.length; i++) b[i]! *= 0.25; k.mix(b, k.env(k.noise(1.4, 260, 0.6, "lp"), 0.2, 0.4, 0.8), 0, 0.8); k.mix(b, k.grains(1.4, 12, 1200, 0.006), 0, 0.4); return k.env(b, 0.15, 0.4, 0.8); },
  "torch-click": (k) => { const b = k.modal([[2900, 0.02, 0.6], [5200, 0.01, 0.3]], 0.04); k.mix(b, k.modal([[2300, 0.02, 0.5]], 0.04), 0.06, 0.6); return b; },
  caught: (k) => { const b = k.thump(75, 0.15, 0.9, 900); k.mix(b, k.modal([[700, 0.15, 0.5], [1750, 0.1, 0.3]], 0.2), 0.005, 0.5); k.mix(b, k.thump(60, 0.2, 0.8, 600), 0.18, 0.9); return b; },
  haul: (k) => { const b = k.env(k.noise(1.1, (t) => 300 + 200 * Math.sin(t * 9), 1.5, "bp"), 0.1, 0.3, 0.6); k.mix(b, k.grains(1.1, 70, 1600), 0, 0.5); return b; },
  whistle: (k) => {
    const b = k.buf(1.6);
    for (const [f, g] of [[466, 0.5], [587, 0.4], [698, 0.35], [932, 0.15]] as const) k.mix(b, k.tone(1.6, f, "sine", 0.002), 0, g);
    for (let i = 0; i < b.length; i++) { const t = i / k.sr; b[i]! *= Math.min(1, t / 0.12) * 0.8 * (1 + 0.05 * Math.sin(t * 31)); }
    k.mix(b, k.noise(1.6, 2400, 1.5, "bp"), 0, 0.25);
    return k.env(b, 0.08, 0.35, 1.1);
  },
  "ui-tick": (k) => k.modal([[2700, 0.012, 0.6], [4300, 0.008, 0.3]], 0.03),
  "ui-pencil": (k) => { const b = k.noise(0.12, 3600, 3, "bp"); return k.env(b, 0.01, 0.1); },
  "ui-play": (k) => { const b = k.modal([[420, 0.12, 0.6], [1150, 0.06, 0.3]], 0.18); k.mix(b, k.thump(150, 0.05, 0.5, 1500), 0, 0.4); return b; },
  "ui-deny": (k) => { const b = k.thump(95, 0.09, 0.8, 700); k.mix(b, k.thump(85, 0.1, 0.8, 600), 0.11, 1); return b; },
};

/** Two or three stand-in takes for a one-shot, each a mono channel array. */
export function synthTakes(name: string, sr: number): Buf[][] {
  const rec = RECIPES[name];
  if (!rec) return [];
  const out: Buf[][] = [];
  for (let t = 0; t < 3; t++) {
    const k = new Kit(sr, prng(hash(name) + t * 7919));
    out.push([normalize(rec(k), name.startsWith("ui-") ? 0.45 : 0.7)]);
  }
  return out;
}

/** A stand-in ambience bed: 10 seconds of stereo, its seam cross-faded so it loops cleanly. */
export function synthBed(name: string, sr: number): Buf[] {
  const L = 10, X = 1;
  const chans: Buf[] = [];
  for (let c = 0; c < 2; c++) {
    const k = new Kit(sr, prng(hash(name) + c * 104729));
    const sec = L + X;
    let b: Buf;
    switch (name) {
      case "deep-stores": {
        b = k.noise(sec, 90, 0.6, "lp");
        for (let t = 0.3; t < sec; t += 0.92) k.mix(b, k.modal([[900, 0.05, 0.5], [2300, 0.03, 0.2]], 0.08), t + 0.03 * k.r(), 0.5);
        break;
      }
      case "deep-wet": {
        b = k.noise(sec, 110, 0.6, "lp");
        const pump = k.tone(sec, 46); for (let i = 0; i < pump.length; i++) pump[i]! *= 0.5 + 0.5 * Math.sin((2 * Math.PI * 0.4 * i) / sr);
        k.mix(b, pump, 0, 0.25);
        for (let i = 0; i < 9; i++) k.mix(b, RECIPES.drip!(k), k.r() * (sec - 0.3), 0.5 + 0.5 * k.r());
        break;
      }
      case "deep-hot": {
        b = k.noise(sec, 180, 0.5, "lp");
        const air = k.noise(sec, 900, 0.7, "bp"); k.mix(b, air, 0, 0.25);
        k.mix(b, k.grains(sec, 25, 2500, 0.003), 0, 0.3);
        break;
      }
      case "deep-old": {
        b = k.noise(sec, (t) => 500 + 250 * Math.sin(t * 6.283 * 1.1), 1.2, "bp");
        k.mix(b, k.noise(sec, 70, 0.6, "lp"), 0, 1.5);
        k.mix(b, k.creak(1.0, 130, 100, 600), 2 + 5 * k.r(), 0.4);
        break;
      }
      case "offices-night": {
        b = k.noise(sec, 140, 0.6, "lp");
        for (let i = 0; i < b.length; i++) b[i]! *= 0.4;
        for (let t = 0.5; t < sec; t += 1) k.mix(b, k.modal([[3100, 0.015, 0.4], [1500, 0.02, 0.3]], 0.04), t, 0.12);
        k.mix(b, k.env(k.noise(0.8, 500, 2, "bp"), 0.2, 0.5), 3 + 4 * k.r(), 0.4);
        break;
      }
      default: { // pit-top
        b = k.noise(sec, (t) => 400 + 300 * Math.sin(t * 6.283 * 0.9 + 1), 0.9, "bp");
        k.mix(b, k.noise(sec, 80, 0.6, "lp"), 0, 1.2);
        for (let t = 1; t < sec - 1; t += 3.3) k.mix(b, k.modal([[220, 0.5, 0.5], [610, 0.3, 0.3]], 0.6), t, 0.15);
      }
    }
    // Loop seam: the extra second at the end is cross-faded into the start.
    const n = L * sr, x = X * sr, out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = b[i]!;
    for (let i = 0; i < x; i++) { const a = i / x; out[i] = b[i]! * Math.sqrt(a) + b[n + i]! * Math.sqrt(1 - a); }
    chans.push(out);
  }
  let m = 0;
  for (const ch of chans) for (let i = 0; i < ch.length; i++) m = Math.max(m, Math.abs(ch[i]!));
  for (const ch of chans) for (let i = 0; i < ch.length; i++) ch[i]! *= 0.22 / (m || 1);
  return chans;
}
