/**
 * Plates for the first-person view while the deep art set is not generated: each deep id resolves to its own plate if
 * it exists, else to a proof plate that fits, else to a plate drawn here in the same manner (black line and hatching on
 * white, alpha for things that stand), so the view is never a field of hatched stand-in boxes.
 * Grey plates only: the scene tints them through the horizon's ramp. DOM (canvas) only when called.
 */
import { has, mulberry32, hashString } from "../../../art/index";

/** A deep id's best plate: another art id, or a procedural drawing. */
export type Resolved = { art: string } | { draw: string; kind: "sprite" | "texture" } | { compose: string; over: string };

const PROOF: [RegExp, string][] = [
  [/^deep\/h[1-3]-wall$|^deep\/dead-end$/, "proof/brick-wall"],
  [/^deep\/h[1-4]-floor$|^deep\/hot-plate$/, "proof/stone-floor"],
  [/^deep\/h[1-3]-roof$/, "proof/brick-wall"],
  [/^deep\/(foot-cage|gate)$/, "proof/cage-gate"],
  [/^deep\/(cache-bonded|cache-sump|cache-crib|h1-crates|h4-tub|h3-slag)$/, "proof/crate"],
];
const PROC: Record<string, string> = {
  "deep/inset-lever": "lever", "deep/main-wheel": "wheel", "deep/main-damper": "wheel", "deep/main-sluice": "wheel", "deep/main-conveyor": "wheel", "deep/h2-pump": "wheel",
  "deep/refuge-door": "door", "deep/office-door": "office", "deep/main-shutter": "door", "deep/h3-furnace-door": "door", "deep/cache-magazine": "door",
  "deep/hatch": "trap", "deep/shaft-down": "shaft", "deep/h1-racking": "racking", "deep/h2-pipes": "pipes", "deep/h4-props": "props", "deep/store-counter": "counter",
  "deep/h4-wall": "rock", "deep/h4-roof": "timber", "deep/water": "water",
  "deep/grain": "grain", "deep/iron": "iron", "deep/handwheel": "handwheel",
};
export function resolvePlate(id: string): Resolved {
  if (has(id)) return { art: id };
  // A machine at a face: the proof set's tracked machine with its weapon drawn in by kind, so the plate and the name agree.
  const u = /^deep\/unit-(\w+)$/.exec(id);
  if (u && has("proof/tracked-machine")) return { compose: "proof/tracked-machine", over: u[1]! };
  for (const [re, alt] of PROOF) if (re.test(id) && has(alt)) return { art: alt };
  const p = PROC[id];
  if (p) return { draw: p, kind: p === "rock" || p === "timber" || p === "water" || p === "grain" || p === "iron" ? "texture" : "sprite" };
  return { art: id };
}

// ---------------------------------------------------------------------------------------------------------------------
// Drawing

const cache = new Map<string, HTMLCanvasElement>();
export function drawPlate(name: string): HTMLCanvasElement {
  let c = cache.get(name);
  if (c) return c;
  c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const g = c.getContext("2d")!;
  g.lineCap = "round"; g.lineJoin = "round";
  const rnd = mulberry32(hashString(name));
  (DRAW[name] ?? DRAW.lever!)(g, rnd);
  cache.set(name, c);
  return c;
}

type G = CanvasRenderingContext2D;
/** Parallel hatching clipped to the current path. */
function hatch(g: G, x: number, y: number, w: number, h: number, step = 7, angle = 0.8, width = 1.6): void {
  g.save(); g.clip();
  g.strokeStyle = "#000"; g.lineWidth = width;
  const d = Math.hypot(w, h); const cx = x + w / 2, cy = y + h / 2; const ca = Math.cos(angle), sa = Math.sin(angle);
  g.beginPath();
  for (let t = -d; t <= d; t += step) { g.moveTo(cx + ca * t - sa * d, cy + sa * t + ca * d); g.lineTo(cx + ca * t + sa * d, cy + sa * t - ca * d); }
  g.stroke(); g.restore();
}
function shape(g: G, path: () => void, opts: { fill?: string; line?: number; hatch?: number[] } = {}): void {
  g.beginPath(); path();
  g.fillStyle = opts.fill ?? "#fff"; g.fill();
  if (opts.hatch) { const [x, y, w, h, st, an, wd] = opts.hatch; g.beginPath(); path(); hatch(g, x!, y!, w!, h!, st, an, wd); }
  g.beginPath(); path(); g.strokeStyle = "#000"; g.lineWidth = opts.line ?? 7; g.stroke();
}
const rect = (g: G, x: number, y: number, w: number, h: number) => () => g.rect(x, y, w, h);
function rivets(g: G, x0: number, y0: number, x1: number, y1: number, n: number): void {
  g.fillStyle = "#000";
  for (let i = 0; i <= n; i++) { const t = i / n; g.beginPath(); g.arc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 3.6, 0, 7); g.fill(); }
}

const DRAW: Record<string, (g: G, rnd: () => number) => void> = {
  lever(g) {
    // A signal lever in a cast quadrant frame, a notched rack, a catch, and a bell on a bracket.
    shape(g, () => { g.moveTo(130, 470); g.lineTo(382, 470); g.lineTo(382, 440); g.lineTo(130, 440); g.closePath(); }, { hatch: [130, 440, 252, 30, 6, -0.7] });
    shape(g, () => { g.moveTo(150, 440); g.arc(256, 440, 120, Math.PI, 2 * Math.PI); g.lineTo(316, 440); g.arc(256, 440, 60, 0, Math.PI, true); g.closePath(); }, { hatch: [136, 320, 240, 120, 7, 0.8] });
    g.strokeStyle = "#000"; g.lineWidth = 4;
    for (let a = 0; a <= 12; a++) { const t = Math.PI + (a / 12) * Math.PI; g.beginPath(); g.moveTo(256 + Math.cos(t) * 112, 440 + Math.sin(t) * 112); g.lineTo(256 + Math.cos(t) * 124, 440 + Math.sin(t) * 124); g.stroke(); }
    shape(g, () => { g.moveTo(248, 440); g.lineTo(206, 70); g.lineTo(224, 66); g.lineTo(264, 440); g.closePath(); }, { line: 6 });
    shape(g, () => { g.ellipse(214, 62, 20, 30, -0.1, 0, 7); }, { hatch: [190, 30, 50, 64, 5, 0.6] });
    shape(g, () => { g.rect(224, 300, 34, 22); }, { line: 5 });
    shape(g, () => { g.arc(256, 440, 22, 0, 7); }, { hatch: [234, 418, 44, 44, 5, -0.8] });
    // The bell.
    g.lineWidth = 6; g.beginPath(); g.moveTo(372, 330); g.lineTo(372, 210); g.lineTo(420, 210); g.stroke();
    shape(g, () => { g.moveTo(398, 214); g.quadraticCurveTo(398, 262, 386, 272); g.lineTo(454, 272); g.quadraticCurveTo(442, 262, 442, 214); g.closePath(); }, { hatch: [386, 214, 68, 58, 6, 0.9] });
  },
  wheel(g) {
    // A valve handwheel on an upright body, flanged pipe going off each side.
    shape(g, rect(g, 40, 330, 432, 70), { hatch: [40, 330, 432, 70, 8, 0] });
    for (const x of [100, 412]) shape(g, rect(g, x - 14, 316, 28, 98), { line: 6 });
    shape(g, () => { g.moveTo(206, 470); g.lineTo(306, 470); g.lineTo(290, 250); g.lineTo(222, 250); g.closePath(); }, { hatch: [206, 250, 100, 220, 7, 0.7] });
    shape(g, rect(g, 190, 462, 132, 22), { line: 6 });
    g.lineWidth = 8; g.beginPath(); g.moveTo(256, 250); g.lineTo(256, 190); g.stroke();
    g.beginPath(); g.arc(256, 150, 112, 0, 7); g.lineWidth = 22; g.strokeStyle = "#000"; g.stroke();
    g.beginPath(); g.arc(256, 150, 112, 0, 7); g.lineWidth = 12; g.strokeStyle = "#fff"; g.stroke();
    g.strokeStyle = "#000"; g.lineWidth = 3; g.beginPath(); g.arc(256, 150, 118, 0, 7); g.stroke(); g.beginPath(); g.arc(256, 150, 106, 0, 7); g.stroke();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.3; shape(g, () => { g.moveTo(256 + Math.cos(a - 0.05) * 22, 150 + Math.sin(a - 0.05) * 22); g.lineTo(256 + Math.cos(a - 0.02) * 106, 150 + Math.sin(a - 0.02) * 106); g.lineTo(256 + Math.cos(a + 0.02) * 106, 150 + Math.sin(a + 0.02) * 106); g.lineTo(256 + Math.cos(a + 0.05) * 22, 150 + Math.sin(a + 0.05) * 22); g.closePath(); }, { line: 4 }); }
    shape(g, () => g.arc(256, 150, 26, 0, 7), { hatch: [230, 124, 52, 52, 5, -0.7] });
  },
  handwheel(g) {
    // The plant's handwheel by itself, seen square on: a heavy rim, six spokes, a boss; it turns about its middle.
    g.beginPath(); g.arc(256, 256, 236, 0, 7); g.lineWidth = 44; g.strokeStyle = "#000"; g.stroke();
    g.beginPath(); g.arc(256, 256, 236, 0, 7); g.lineWidth = 26; g.strokeStyle = "#fff"; g.stroke();
    g.save(); g.beginPath(); g.arc(256, 256, 249, 0, 7); g.arc(256, 256, 223, 0, 7, true); hatch(g, 0, 0, 512, 512, 6, 0.8, 1.3); g.restore();
    g.strokeStyle = "#000"; g.lineWidth = 4; g.beginPath(); g.arc(256, 256, 250, 0, 7); g.stroke(); g.beginPath(); g.arc(256, 256, 222, 0, 7); g.stroke();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.3; shape(g, () => { g.moveTo(256 + Math.cos(a - 0.09) * 50, 256 + Math.sin(a - 0.09) * 50); g.lineTo(256 + Math.cos(a - 0.035) * 224, 256 + Math.sin(a - 0.035) * 224); g.lineTo(256 + Math.cos(a + 0.035) * 224, 256 + Math.sin(a + 0.035) * 224); g.lineTo(256 + Math.cos(a + 0.09) * 50, 256 + Math.sin(a + 0.09) * 50); g.closePath(); }, { line: 6, hatch: [0, 0, 512, 512, 5, a + 1.2, 1.1] }); }
    shape(g, () => g.arc(256, 256, 58, 0, 7), { hatch: [198, 198, 116, 116, 5, -0.7, 1.4], line: 8 });
    shape(g, () => g.arc(256, 256, 18, 0, 7), { fill: "#000" });
    // A knob on the rim, so a turn is seen.
    shape(g, () => g.arc(256 + 236, 256, 22, 0, 7), { fill: "#000" });
  },
  door(g) {
    shape(g, rect(g, 96, 30, 320, 460), { hatch: [96, 30, 320, 460, 11, 0.25, 1.2] });
    shape(g, rect(g, 140, 70, 232, 420), { line: 8 });
    shape(g, rect(g, 152, 82, 208, 400), { hatch: [306, 82, 54, 400, 6, 0.9] });
    rivets(g, 168, 98, 344, 98, 8); rivets(g, 168, 466, 344, 466, 8); rivets(g, 168, 98, 168, 466, 14); rivets(g, 344, 98, 344, 466, 14);
    shape(g, () => g.arc(256, 280, 34, 0, 7), { line: 6 });
    g.lineWidth = 5; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; g.beginPath(); g.moveTo(256, 280); g.lineTo(256 + Math.cos(a) * 34, 280 + Math.sin(a) * 34); g.stroke(); }
    shape(g, rect(g, 226, 140, 60, 36), { fill: "#000" });
  },
  office(g) {
    shape(g, rect(g, 110, 40, 292, 450), { hatch: [110, 40, 292, 450, 12, 0, 1.2] });
    shape(g, rect(g, 146, 70, 220, 420), { hatch: [146, 70, 220, 420, 9, 1.57, 1.0] });
    shape(g, rect(g, 168, 92, 176, 150), { hatch: [168, 92, 176, 150, 5, 0.8, 1.2] });
    for (const [y, hgt] of [[268, 90], [376, 96]] as const) shape(g, rect(g, 168, y, 176, hgt), { line: 5 });
    shape(g, () => g.arc(334, 300, 10, 0, 7), { fill: "#000" });
    // The caged bulkhead lamp over the door.
    shape(g, () => g.ellipse(256, 26, 34, 20, 0, 0, 7), { line: 6 });
    g.lineWidth = 4; for (const x of [236, 256, 276]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x, 44); g.stroke(); }
  },
  trap(g) {
    shape(g, () => { g.moveTo(60, 400); g.lineTo(452, 400); g.lineTo(400, 476); g.lineTo(112, 476); g.closePath(); }, { fill: "#000" });
    shape(g, () => { g.moveTo(40, 400); g.lineTo(472, 400); g.lineTo(472, 420); g.lineTo(40, 420); g.closePath(); }, { line: 6 });
    shape(g, () => { g.moveTo(96, 400); g.lineTo(150, 110); g.lineTo(362, 110); g.lineTo(416, 400); g.closePath(); }, { hatch: [96, 110, 320, 290, 9, 0.2, 1.4] });
    rivets(g, 120, 380, 392, 380, 9); rivets(g, 156, 130, 356, 130, 7);
    g.lineWidth = 8; g.beginPath(); g.ellipse(256, 200, 34, 22, 0, 0, 7); g.stroke();
    g.lineWidth = 9; g.beginPath(); g.moveTo(380, 400); g.lineTo(420, 260); g.stroke();
  },
  shaft(g) {
    shape(g, () => { g.moveTo(40, 300); g.lineTo(472, 300); g.lineTo(512 - 70, 470); g.lineTo(70, 470); g.closePath(); }, { hatch: [40, 300, 432, 170, 10, 0.1, 1.3] });
    shape(g, () => { g.moveTo(130, 330); g.lineTo(382, 330); g.lineTo(360, 440); g.lineTo(152, 440); g.closePath(); }, { fill: "#000" });
    g.strokeStyle = "#fff"; g.lineWidth = 7;
    for (const x of [214, 298]) { g.beginPath(); g.moveTo(x, 240); g.lineTo(x - 6, 440); g.stroke(); }
    for (let y = 262; y < 330; y += 22) { g.beginPath(); g.moveTo(214, y); g.lineTo(298, y); g.stroke(); }
    g.strokeStyle = "#000"; g.lineWidth = 4;
    for (const x of [214, 298]) { g.beginPath(); g.moveTo(x, 240); g.lineTo(x - 2, 330); g.stroke(); }
    for (let y = 262; y < 330; y += 22) { g.beginPath(); g.moveTo(214, y); g.lineTo(298, y); g.stroke(); }
  },
  racking(g, rnd) {
    for (const x of [60, 440]) shape(g, rect(g, x, 30, 22, 460), { line: 6 });
    for (const y of [120, 250, 380]) shape(g, rect(g, 60, y, 402, 16), { line: 5 });
    for (const y of [120, 250, 380]) {
      let x = 90;
      while (x < 420) { const w = 40 + rnd() * 60, hh = 40 + rnd() * 60; if (x + w > 436) break; shape(g, rect(g, x, y - hh, w, hh), { hatch: [x, y - hh, w, hh, 6 + rnd() * 4, rnd() < 0.5 ? 0.8 : -0.8, 1.2], line: 4 }); x += w + 6 + rnd() * 10; }
    }
  },
  pipes(g) {
    for (const y of [130, 250, 370]) {
      shape(g, rect(g, 20, y - 34, 472, 68), { hatch: [20, y + 6, 472, 28, 5, 0, 1.2] });
      for (const x of [140, 330]) shape(g, rect(g, x - 10, y - 44, 20, 88), { line: 5 });
    }
    for (const x of [80, 430]) shape(g, rect(g, x - 8, 60, 16, 400), { hatch: [x - 8, 60, 16, 400, 5, 0.8] });
    g.lineWidth = 9; g.beginPath(); g.arc(240, 250, 46, 0, 7); g.stroke();
  },
  props(g) {
    for (const x of [96, 382]) shape(g, () => { g.moveTo(x, 486); g.lineTo(x + 6, 104); g.lineTo(x + 40, 104); g.lineTo(x + 36, 486); g.closePath(); }, { hatch: [x, 104, 40, 382, 6, 1.45, 1.2] });
    shape(g, rect(g, 50, 64, 412, 44), { hatch: [50, 64, 412, 44, 7, 0.05, 1.2] });
    for (const x of [96, 382]) shape(g, () => { g.moveTo(x - 2, 108); g.lineTo(x + 44, 108); g.lineTo(x + 34, 132); g.lineTo(x + 6, 132); g.closePath(); }, { line: 4 });
  },
  counter(g) {
    shape(g, rect(g, 40, 300, 432, 190), { hatch: [40, 300, 432, 190, 12, 1.57, 1.0] });
    shape(g, rect(g, 28, 284, 456, 22), { line: 6 });
    shape(g, rect(g, 100, 40, 312, 244), { hatch: [100, 40, 312, 244, 9, 0, 1.0] });
    shape(g, rect(g, 150, 80, 212, 170), { fill: "#fff" });
    g.lineWidth = 3; g.strokeStyle = "#000";
    for (let k = -170; k < 212; k += 18) { g.beginPath(); g.moveTo(150 + k, 80); g.lineTo(150 + k + 170, 250); g.moveTo(150 + k + 170, 80); g.lineTo(150 + k, 250); g.stroke(); }
    g.lineWidth = 7; g.strokeRect(150, 80, 212, 170);
  },
  rock(g, rnd) {
    // Hewn rock in its beds, as a section is engraved: dark shale beds shaded close with level strokes and crossed,
    // pale sandstone beds left nearly white with a stipple and a few short dashes, one coal band in solid black. The
    // bedding planes waver and break; a few joints run down through two or three beds; pick marks are small gouges.
    // Tiles both ways.
    g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512);
    const beds: number[] = []; let y = 0; while (y < 512) { beds.push(y); y += 26 + Math.floor(rnd() * 46); }
    const n = beds.length; const coal = 1 + Math.floor(rnd() * (n - 2));
    const ps = beds.map(() => [rnd() * 7, 2 + rnd() * 4, rnd() * 7] as const);
    const edge = (i: number) => (x: number) => { const j = ((i % n) + n) % n; const base = beds[j]! + (i >= n ? 512 : 0); const [ph, amp, ph2] = ps[j]!; return base + Math.sin((x / 512) * Math.PI * 2 + ph) * amp + Math.sin((x / 512) * Math.PI * 8 + ph2) * amp * 0.3; };
    const clipBed = (i: number) => { const top = edge(i), bot = edge(i + 1); g.beginPath(); g.moveTo(0, top(0)); for (let x = 0; x <= 512; x += 8) g.lineTo(x, top(x)); for (let x = 512; x >= 0; x -= 8) g.lineTo(x, bot(x)); g.closePath(); };
    for (let i = 0; i < n; i++) {
      const top = edge(i), bot = edge(i + 1);
      if (i === coal) { clipBed(i); g.fillStyle = "#000"; g.fill(); continue; }
      const kind = rnd(); // < 0.4 shale (dark), < 0.75 mid, else sandstone (pale)
      g.save(); clipBed(i); g.clip();
      g.strokeStyle = "#000";
      if (kind < 0.75) {
        const step = kind < 0.4 ? 3.2 : 5.5; g.lineWidth = kind < 0.4 ? 1.5 : 1.1;
        for (let yy = top(0) - 40; yy < 552; yy += step) {
          let x = -rnd() * 30;
          while (x < 512) { const len = 30 + rnd() * 120; g.beginPath(); g.moveTo(x, yy + Math.sin(x / 60) * 1.5); g.lineTo(x + len, yy + Math.sin((x + len) / 60) * 1.5 + (rnd() - 0.5) * 2); g.stroke(); x += len + 2 + rnd() * 8; }
        }
        if (kind < 0.4) { g.lineWidth = 0.9; for (let k = -560; k < 560; k += 7) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 512 * 0.35, 512); g.stroke(); } }
      } else {
        g.fillStyle = "#000";
        for (let k = 0; k < 260; k++) { const x = rnd() * 512, yy = top(x) + rnd() * (bot(x) - top(x)); g.fillRect(x, yy, 1.6, 1.6); }
        g.lineWidth = 1;
        for (let k = 0; k < 14; k++) { const x = rnd() * 512, yy = top(x) + 4 + rnd() * Math.max(2, bot(x) - top(x) - 8); g.beginPath(); g.moveTo(x, yy); g.lineTo(x + 10 + rnd() * 20, yy + (rnd() - 0.5) * 2); g.stroke(); }
      }
      g.restore();
      // The bedding plane: a firm wavering line that breaks off here and there.
      g.strokeStyle = "#000"; g.lineWidth = 2.6;
      let x = 0;
      while (x < 512) { const len = 60 + rnd() * 160; g.beginPath(); g.moveTo(x, top(x)); for (let xx = x; xx <= Math.min(512, x + len); xx += 8) g.lineTo(xx, top(xx)); g.stroke(); x += len + (rnd() < 0.5 ? 6 + rnd() * 14 : 0); }
    }
    // Joints: down through a bed or two, a little off the vertical.
    g.lineWidth = 2;
    for (let k = 0; k < 7; k++) { const x = rnd() * 512, b0 = Math.floor(rnd() * n), y0 = edge(b0)(x), y1 = edge(b0 + 1 + Math.floor(rnd() * 2))(x); g.beginPath(); g.moveTo(x, y0); g.lineTo(x + (rnd() - 0.5) * 16, (y0 + y1) / 2); g.lineTo(x + (rnd() - 0.5) * 22, y1); g.stroke(); }
    // Pick marks: a few small curved gouges.
    g.lineWidth = 1.6;
    for (let k = 0; k < 9; k++) { const x = rnd() * 512, yy = rnd() * 512; for (let j = 0; j < 3; j++) { g.beginPath(); g.arc(x + j * 6, yy + j * 3, 7, 0.4, 1.9); g.stroke(); } }
  },
  grain(g, rnd) {
    // Sawn timber along its length (U runs along the beam): long wavering grain, a knot or two, a split.
    g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = "#000";
    for (let y = 3; y < 512; y += 5 + rnd() * 4) {
      g.lineWidth = 0.9 + rnd() * 1.6; const ph = rnd() * 6; const amp = 1 + rnd() * 2.5;
      g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + Math.sin((x / 512) * Math.PI * 4 + ph) * amp); g.stroke();
    }
    for (let k = 0; k < 5; k++) {
      const x = rnd() * 512, y = rnd() * 512;
      g.lineWidth = 2; for (let r = 4; r < 22; r += 4) { g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.7, 0, 0, 7); g.stroke(); }
      g.fillStyle = "#000"; g.beginPath(); g.ellipse(x, y, 5, 2.5, 0, 0, 7); g.fill();
    }
    g.lineWidth = 3; for (let k = 0; k < 3; k++) { const y = rnd() * 512, x = rnd() * 400; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 60 + rnd() * 80, y + (rnd() - 0.5) * 4); g.stroke(); }
  },
  iron(g, rnd) {
    // Riveted iron plate, rust in hatching.
    g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512);
    g.save(); g.beginPath(); g.rect(0, 0, 512, 512); hatch(g, 0, 0, 512, 512, 7, 0.9, 1.1); g.restore();
    g.strokeStyle = "#000"; g.lineWidth = 5;
    for (const x of [0, 256]) { g.beginPath(); g.moveTo(x + 2, 0); g.lineTo(x + 2, 512); g.stroke(); }
    for (const y of [0, 256]) { g.beginPath(); g.moveTo(0, y + 2); g.lineTo(512, y + 2); g.stroke(); }
    g.fillStyle = "#000";
    for (const x of [16, 240, 272, 496]) for (let y = 16; y < 512; y += 30) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    for (let k = 0; k < 14; k++) { const x = rnd() * 512, y = rnd() * 512; g.save(); g.beginPath(); g.ellipse(x, y, 20 + rnd() * 30, 8 + rnd() * 12, rnd() * 3, 0, 7); hatch(g, x - 50, y - 50, 100, 100, 3.5, -0.6, 1.3); g.restore(); }
  },
  timber(g, rnd) {
    // Timber bars laid side by side, split lagging between, grain in hatching; tiles both ways.
    g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 64) {
      g.fillStyle = "#000"; g.fillRect(x + 52, 0, 12, 512);
      g.strokeStyle = "#000"; g.lineWidth = 1.4;
      for (let k = 0; k < 7; k++) { const gx = x + 6 + k * 7 + rnd() * 3; g.beginPath(); g.moveTo(gx, 0); for (let yy = 0; yy <= 512; yy += 32) g.lineTo(gx + Math.sin(yy / 40 + k) * 2, yy); g.stroke(); }
      g.lineWidth = 3.5; g.strokeRect(x + 2, -4, 50, 520);
    }
  },
  water(g) {
    g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = "#000";
    for (let y = 4; y < 512; y += 9) {
      g.lineWidth = 1 + ((y * 7) % 5) / 3;
      g.beginPath();
      for (let x = 0; x <= 512; x += 8) { const yy = y + Math.sin((x / 512) * Math.PI * 4 + y * 0.3) * 2.2; if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy); }
      g.stroke();
    }
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// The machines at a face: the proof tracked machine with its weapon by kind

/** Draw the weapon for `kind` over a copy of the tracked machine (512 by 417, claw at the front left). */
export function drawUnitOver(g: CanvasRenderingContext2D, kind: string, W: number, H: number): void {
  const sx = W / 512, sy = H / 417;
  g.save(); g.scale(sx, sy);
  g.lineCap = "round"; g.lineJoin = "round";
  if (kind !== "grabber") {
    // Take the claw off: the front left, clear of the body.
    g.save(); g.globalCompositeOperation = "destination-out";
    g.beginPath(); g.moveTo(0, 170); g.lineTo(150, 170); g.lineTo(150, 205); g.lineTo(140, 320); g.lineTo(0, 330); g.closePath(); g.fill();
    g.restore();
  }
  const rnd = mulberry32(hashString(kind));
  switch (kind) {
    case "spinner": {
      // A heavy toothed disc on a vertical spindle, low across the front.
      shape(g, () => g.rect(140, 232, 30, 46), { line: 5, hatch: [140, 232, 30, 46, 5, 0.8] });
      shape(g, () => g.ellipse(92, 270, 92, 30, -0.05, 0, 7), { hatch: [0, 240, 184, 60, 5, 0.1, 1.2], line: 6 });
      g.fillStyle = "#000";
      for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; const x = 92 + Math.cos(a) * 92, y = 270 + Math.sin(a) * 30; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + 0.5) * 14, y + Math.sin(a + 0.5) * 6); g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 2); g.fill(); }
      shape(g, () => g.ellipse(92, 266, 22, 9, 0, 0, 7), { fill: "#000" });
      break;
    }
    case "saw": {
      shape(g, () => g.rect(118, 222, 40, 26), { line: 5, hatch: [118, 222, 40, 26, 5, 0.8] });
      shape(g, () => g.arc(78, 240, 74, 0, 7), { hatch: [4, 166, 148, 148, 7, 0.6, 1.1], line: 6 });
      g.fillStyle = "#000";
      for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; g.beginPath(); g.moveTo(78 + Math.cos(a) * 72, 240 + Math.sin(a) * 72); g.lineTo(78 + Math.cos(a + 0.12) * 86, 240 + Math.sin(a + 0.12) * 86); g.lineTo(78 + Math.cos(a + 0.2) * 72, 240 + Math.sin(a + 0.2) * 72); g.fill(); }
      shape(g, () => g.arc(78, 240, 18, 0, 7), { fill: "#000" });
      break;
    }
    case "hammer": {
      // An arm up off the body's shoulder and a square hammer head held high over the front.
      shape(g, () => { g.moveTo(178, 210); g.lineTo(196, 196); g.lineTo(92, 46); g.lineTo(72, 58); g.closePath(); }, { line: 6, hatch: [72, 46, 124, 164, 6, 1.2] });
      shape(g, () => g.arc(186, 204, 16, 0, 7), { fill: "#000" });
      shape(g, () => { g.rect(20, 20, 96, 58); }, { line: 7, hatch: [20, 20, 96, 58, 5, -0.8, 1.3] });
      rivets(g, 30, 30, 106, 30, 5); rivets(g, 30, 68, 106, 68, 5);
      shape(g, () => g.rect(118, 214, 36, 40), { line: 5, hatch: [118, 214, 36, 40, 5, 0.8] });
      break;
    }
    case "ram": {
      // A riveted wedge of plate carried low and forward.
      shape(g, () => { g.moveTo(150, 196); g.lineTo(14, 236); g.lineTo(6, 300); g.lineTo(150, 322); g.closePath(); }, { line: 7, hatch: [6, 196, 144, 126, 6, 0.4, 1.2] });
      rivets(g, 30, 244, 140, 212, 6); rivets(g, 26, 292, 140, 312, 6);
      break;
    }
    case "flipper": {
      // A broad lifting plate on the floor in front, hinged at the body, its ram behind.
      shape(g, () => { g.moveTo(150, 296); g.lineTo(4, 336); g.lineTo(4, 352); g.lineTo(150, 322); g.closePath(); }, { line: 6, hatch: [4, 296, 146, 56, 5, 0.2, 1.2] });
      shape(g, () => { g.moveTo(146, 250); g.lineTo(156, 258); g.lineTo(92, 320); g.lineTo(80, 312); g.closePath(); }, { line: 5 });
      shape(g, () => g.rect(128, 236, 30, 30), { line: 5, hatch: [128, 236, 30, 30, 5, 0.8] });
      break;
    }
    case "torch": {
      // A nozzle on a bracket and a tongue of flame in hatching.
      shape(g, () => g.rect(60, 236, 96, 22), { line: 6, hatch: [60, 236, 96, 22, 4, 0, 1.0] });
      shape(g, () => g.rect(46, 230, 18, 34), { line: 6, fill: "#000" });
      shape(g, () => { g.moveTo(46, 247); g.quadraticCurveTo(20, 222, 2, 236); g.quadraticCurveTo(14, 246, 4, 260); g.quadraticCurveTo(22, 272, 46, 250); g.closePath(); }, { line: 4, hatch: [0, 222, 46, 52, 4, 0.2, 0.9] });
      break;
    }
    default: break;
  }
  void rnd;
  g.restore();
}

/** A contact shadow: a flat ellipse of close hatching, black on clear, densest at the middle. */
export function shadowCanvas(): HTMLCanvasElement {
  let c = cache.get("shadow");
  if (c) return c;
  c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  g.strokeStyle = "#000";
  for (let x = -128; x < 384; x += 5) {
    for (let y = 0; y < 128; y += 2) {
      const ex = ((x + y * 0.9) - 128) / 124, ey = (y - 64) / 58;
      const r = ex * ex + ey * ey; if (r > 1) continue;
      g.globalAlpha = Math.min(1, (1 - r) * 1.6);
      g.lineWidth = 1 + (1 - r) * 2.2;
      g.beginPath(); g.moveTo(x + y * 0.9, y); g.lineTo(x + y * 0.9 + 1.8, y + 2); g.stroke();
    }
  }
  g.globalAlpha = 1;
  cache.set("shadow", c);
  return c;
}
