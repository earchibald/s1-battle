// Run-time art for The Works: few engraved plates, many things.
//
// A plate is one luminance channel (ink black, paper white, alpha for sprites) made by scripts/works-art/. Colour is
// put back here through a ramp; seeded variation, lamp light and hatching are procedural. Ids are "<set>/<id>", e.g.
// "proof/brick-wall". Every function answers even for an id that has no plate yet: it draws a hatched stand-in, so a
// screen never breaks on a missing plate and shows the real one as soon as it exists.
//
// Safe to import under Node: nothing touches the DOM until a function is called.

export type Kind = "texture" | "sprite" | "backdrop";

export interface PlateEntry {
  id: string;
  kind: Kind;
  file: string;
  w: number;
  h: number;
  tile: boolean;
  subject?: string;
}

export interface PlateSet {
  set: string;
  items: PlateEntry[];
}

/**
 * Named colour ramps, from ink (luminance 0) to light (luminance 1). Colours come from the game's palette: deep green
 * ground #0f211b / #1b463a, ink #e4ede4, lamp amber #f0b63a, paper #e9e2cf, warning red, water blue #6fb6d9.
 */
export const RAMPS = {
  /** First horizon of the Deep: dry stores, dust, warm lamplight on stone. */
  stores: ["#0c1410", "#2b2a1d", "#6f6142", "#b89d62", "#e9d6a0"],
  /** Second horizon: wet workings, seep and standing water. */
  wet: ["#06121a", "#123341", "#2f6577", "#6fb6d9", "#cfeaf3"],
  /** Third horizon: heat, furnace glow. */
  hot: ["#140605", "#4a140b", "#9a3414", "#e07a22", "#f0b63a", "#fbe3a6"],
  /** Fourth horizon: the old workings, moss and verdigris. */
  old: ["#0a1612", "#0f211b", "#1b463a", "#5d8a72", "#c7d9c6"],
  /** The Offices at night: green-shaded lamp on dark panelling. */
  officesNight: ["#0a1612", "#0f211b", "#1b463a", "#8c7d45", "#f0b63a", "#fde6a8"],
  /** Printed plate: brown-black ink on paper. */
  paper: ["#211d15", "#4a4334", "#8f866d", "#e9e2cf"],
  /** Alarm: warning red. */
  alarm: ["#1a0504", "#5e140d", "#b0380f", "#ff9a73", "#ffe1d2"],
  /** Chalk on the deep green ground (scraperboard): ink lines come out pale, paper goes to the ground colour. */
  chalk: ["#e4ede4", "#9fb4a7", "#3b5b4e", "#1b463a", "#0f211b"],
  /** Plain grey, the plate as it is. */
  plate: ["#000000", "#ffffff"],
} as const satisfies Record<string, readonly string[]>;

export type RampName = keyof typeof RAMPS;
/** A ramp by name, or your own stops from ink to light (CSS hex colours). */
export type Ramp = RampName | readonly string[];

export interface LampOpts {
  /** Centre of the lamp in 0..1 of the image. */
  x: number;
  y: number;
  /** Radius of the lit pool in 0..1 of the image's longer side. */
  radius: number;
  /** Light left outside the pool, 0..1 (default 0.15). */
  floor?: number;
  /** Shade the falling-off light with engraved hatching rather than a smooth fade (default true). */
  hatch?: boolean;
}

export interface TintOpts {
  /** Read the plate the other way round (paper becomes the ramp's dark end). */
  invert?: boolean;
  /** Bend the plate's tones before the ramp: >1 darker, <1 lighter (default 1). */
  gamma?: number;
  /** A lamp pool: the plate darkens away from it. */
  lamp?: LampOpts;
  /** What to draw if the plate is missing (default: the manifest's kind, else "texture"). */
  kind?: Kind;
}

export interface VariantOpts extends TintOpts {
  /** Colour the result through this ramp; without it the variant is still a grey plate. */
  ramp?: Ramp;
  /** Allow mirroring (default true). Textures may mirror both ways, sprites and backdrops only left to right. */
  flip?: boolean;
  /** Roll a texture by a seeded amount (default true; textures only, tiling is kept). */
  offset?: boolean;
  /** Hatched grime patches and soot streaks, 0..1 (default 0.5 textures, 0.3 sprites, 0 backdrops). */
  grime?: number;
  /** Scratches and chipped paper showing through, 0..1 (default 0.35). */
  wear?: number;
}

// ---------------------------------------------------------------- loading

const BASE: string = (() => {
  try {
    return ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/") + "works/art/";
  } catch {
    return "/works/art/";
  }
})();

const sets = new Map<string, Promise<PlateSet>>();
const loaded = new Map<string, Map<string, PlateEntry>>();

/** Fetch a set's manifest (once). A set with no manifest loads as empty: every id in it gets a stand-in. */
export function loadSet(set: string): Promise<PlateSet> {
  let p = sets.get(set);
  if (!p) {
    p = fetch(`${BASE}${set}/manifest.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? (r.json() as Promise<PlateSet>) : { set, items: [] }))
      .catch(() => ({ set, items: [] }))
      .then((m) => {
        const items = Array.isArray(m.items) ? m.items : [];
        loaded.set(set, new Map(items.map((e) => [e.id, e])));
        return { set, items };
      });
    sets.set(set, p);
  }
  return p;
}

/** Load several sets at once. */
export function loadSets(names: string[]): Promise<PlateSet[]> {
  return Promise.all(names.map(loadSet));
}

function split(id: string): [string, string] {
  const i = id.indexOf("/");
  return i < 0 ? ["", id] : [id.slice(0, i), id.slice(i + 1)];
}

/** True when the id's set is loaded and has a real plate for it. */
export function has(id: string): boolean {
  const [set, name] = split(id);
  return loaded.get(set)?.has(name) ?? false;
}

/** The manifest entry for an id, if its set is loaded and has it. */
export function entry(id: string): PlateEntry | undefined {
  const [set, name] = split(id);
  return loaded.get(set)?.get(name);
}

/** Ids ("<set>/<id>") of every plate in the loaded sets, optionally of one kind. */
export function ids(kind?: Kind): string[] {
  const out: string[] = [];
  for (const [set, m] of loaded) for (const e of m.values()) if (!kind || e.kind === kind) out.push(`${set}/${e.id}`);
  return out;
}

async function lookup(id: string): Promise<PlateEntry | undefined> {
  const [set, name] = split(id);
  if (!set) return undefined;
  await loadSet(set);
  return loaded.get(set)?.get(name);
}

const images = new Map<string, Promise<HTMLImageElement>>();

/** The plate as an image (a stand-in drawn to an image when the plate is missing). */
export function image(id: string, opts: { kind?: Kind } = {}): Promise<HTMLImageElement> {
  const key = `${id}|${opts.kind ?? ""}`;
  let p = images.get(key);
  if (!p) {
    p = (async () => {
      const e = await lookup(id);
      if (e) {
        const [set] = split(id);
        try {
          return await loadImage(`${BASE}${set}/${e.file}`);
        } catch {
          /* fall through to a stand-in */
        }
      }
      return loadImage(standIn(id, e?.kind ?? opts.kind ?? "texture").toDataURL());
    })();
    images.set(key, p);
  }
  return p;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`could not load ${src.slice(0, 80)}`));
    img.src = src;
  });
}

/** The plate drawn to a fresh canvas, grey with alpha. Real plate or stand-in. */
async function plateCanvas(id: string, kind?: Kind): Promise<{ c: HTMLCanvasElement; kind: Kind; real: boolean }> {
  const e = await lookup(id);
  const k = e?.kind ?? kind ?? "texture";
  const img = await image(id, { kind: k });
  const c = canvas(img.naturalWidth, img.naturalHeight);
  c.getContext("2d")!.drawImage(img, 0, 0);
  return { c, kind: k, real: !!e };
}

// ---------------------------------------------------------------- tint

const tints = new Map<string, Promise<HTMLCanvasElement>>();

/**
 * The plate coloured through a ramp, alpha kept. The canvas is cached and shared between callers with the same
 * arguments: draw it, do not draw on it (copy it first if you must).
 */
export function tinted(id: string, ramp: Ramp, opts: TintOpts = {}): Promise<HTMLCanvasElement> {
  const key = `${id}|${rampKey(ramp)}|${JSON.stringify(opts)}`;
  let p = tints.get(key);
  if (!p) {
    p = plateCanvas(id, opts.kind).then(({ c }) => {
      applyTint(c, ramp, opts);
      return c;
    });
    tints.set(key, p);
  }
  return p;
}

function rampKey(r: Ramp): string {
  return typeof r === "string" ? r : r.join(",");
}

/** 256 RGB entries for a ramp. */
export function rampLUT(ramp: Ramp): Uint8ClampedArray {
  const stops = (typeof ramp === "string" ? RAMPS[ramp] ?? RAMPS.plate : ramp).map(hex);
  const lut = new Uint8ClampedArray(256 * 3);
  const n = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * n;
    const k = Math.min(n - 1, Math.floor(t));
    const f = n === 0 ? 0 : t - k;
    const a = stops[k], b = stops[Math.min(n, k + 1)];
    for (let ch = 0; ch < 3; ch++) lut[i * 3 + ch] = a[ch] + (b[ch] - a[ch]) * f;
  }
  return lut;
}

function hex(s: string): [number, number, number] {
  let h = s.replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Tint a grey canvas in place. Exported so screens can tint their own composed plates. */
export function applyTint(c: HTMLCanvasElement, ramp: Ramp, opts: TintOpts = {}): void {
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const im = ctx.getImageData(0, 0, c.width, c.height);
  const d = im.data;
  const lut = rampLUT(ramp);
  const g = opts.gamma ?? 1;
  const glut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    let v = i / 255;
    if (opts.invert) v = 1 - v;
    glut[i] = Math.round(255 * Math.pow(v, g));
  }
  const W = c.width, H = c.height;
  const lamp = opts.lamp;
  const big = Math.max(W, H);
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i += 4) {
      let v = glut[d[i]];
      if (lamp) v = lampShade(v, x, y, W, H, big, lamp);
      d[i] = lut[v * 3];
      d[i + 1] = lut[v * 3 + 1];
      d[i + 2] = lut[v * 3 + 2];
    }
  }
  ctx.putImageData(im, 0, 0);
}

/** Lamp falloff on one luminance value: dimmer away from the lamp, and in the dim part, engraved hatching. */
function lampShade(v: number, x: number, y: number, W: number, H: number, big: number, lamp: LampOpts): number {
  const dx = x - lamp.x * W, dy = y - lamp.y * H;
  const r = Math.sqrt(dx * dx + dy * dy) / (lamp.radius * big);
  const floor = lamp.floor ?? 0.15;
  const lit = 1 - smooth(0.55, 1.25, r); // 1 in the pool, 0 well outside
  const light = floor + (1 - floor) * lit;
  let out = v * light;
  if (lamp.hatch !== false) {
    const dark = 1 - lit;
    // two sets of lines, the second only where it is darker; widths swell with darkness
    const a = hatchLine(x + y, 7, dark * 2.6);
    const b = dark > 0.45 ? hatchLine(x - y + 4096, 7, (dark - 0.45) * 4) : 0;
    const ink = Math.max(a, b);
    out = out * (1 - ink);
  }
  return Math.max(0, Math.min(255, Math.round(out)));
}

function hatchLine(u: number, period: number, width: number): number {
  if (width <= 0.05) return 0;
  const m = ((u % period) + period) % period;
  const dist = Math.abs(m - period / 2);
  return 1 - smooth(width - 0.6, width + 0.6, dist);
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- variants

const variants = new Map<string, Promise<HTMLCanvasElement>>();

/**
 * A deterministic variation of one plate: mirroring, a roll (textures keep tiling), hatched grime, soot streaks and
 * wear, all from the seed. The same id and seed always give the same picture. Cached and shared like tinted().
 */
export function variant(id: string, seed: number, opts: VariantOpts = {}): Promise<HTMLCanvasElement> {
  const key = `${id}|${seed}|${opts.ramp ? rampKey(opts.ramp) : ""}|${JSON.stringify({ ...opts, ramp: undefined })}`;
  let p = variants.get(key);
  if (!p) {
    p = plateCanvas(id, opts.kind).then(({ c, kind }) => {
      const out = vary(c, kind, (hashString(id) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0, opts);
      if (opts.ramp) applyTint(out, opts.ramp, opts);
      return out;
    });
    variants.set(key, p);
  }
  return p;
}

function vary(src: HTMLCanvasElement, kind: Kind, seed: number, opts: VariantOpts): HTMLCanvasElement {
  const rnd = mulberry32(seed);
  const W = src.width, H = src.height;
  const tile = kind === "texture";
  const out = canvas(W, H);
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  // mirror and roll by drawing
  const fx = opts.flip !== false && rnd() < 0.5;
  const fy = opts.flip !== false && tile && rnd() < 0.5;
  const ox = tile && opts.offset !== false ? Math.floor(rnd() * W) : 0;
  const oy = tile && opts.offset !== false ? Math.floor(rnd() * H) : 0;
  const m = canvas(W, H);
  const mc = m.getContext("2d")!;
  mc.save();
  mc.translate(fx ? W : 0, fy ? H : 0);
  mc.scale(fx ? -1 : 1, fy ? -1 : 1);
  mc.drawImage(src, 0, 0);
  mc.restore();
  if (ox || oy) {
    for (const dx of [-W, 0]) for (const dy of [-H, 0]) ctx.drawImage(m, ox + dx, oy + dy);
  } else {
    ctx.drawImage(m, 0, 0);
  }
  const im = ctx.getImageData(0, 0, W, H);
  const d = im.data;
  const grime = clamp01(opts.grime ?? (kind === "backdrop" ? 0 : kind === "sprite" ? 0.3 : 0.5));
  const wear = clamp01(opts.wear ?? 0.35);
  // grime: patches of hatching where tileable value noise runs high
  if (grime > 0) {
    const noise = tileNoise(W, H, 6, rnd);
    const angle = [0.785, -0.785, 1.05, -1.05][Math.floor(rnd() * 4)];
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const period = 5 + Math.floor(rnd() * 3);
    const thresh = 0.72 - grime * 0.35;
    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i += 4) {
        if (d[i + 3] === 0) continue;
        const n = noise[y * W + x];
        if (n < thresh) continue;
        const u = x * ca + y * sa;
        const width = Math.min(period * 0.42, (n - thresh) * 9);
        const ink = hatchLine(u, period, width);
        if (ink > 0) {
          const v = d[i] * (1 - ink * 0.7);
          d[i] = d[i + 1] = d[i + 2] = v;
        }
      }
    }
    // soot streaks running down from a few points (wrap on textures)
    const streaks = Math.floor(grime * (tile ? 14 : 6));
    for (let s = 0; s < streaks; s++) {
      const x0 = Math.floor(rnd() * W), y0 = Math.floor(rnd() * H);
      const len = Math.floor(H * (0.08 + rnd() * 0.3));
      const w = 1 + Math.floor(rnd() * 2);
      for (let k = 0; k < len; k++) {
        const y = tile ? (y0 + k) % H : y0 + k;
        if (y >= H) break;
        const fade = 1 - k / len;
        const wob = Math.round(Math.sin(k * 0.11 + s) * 1.2);
        for (let j = 0; j < w; j++) {
          let x = x0 + j + wob;
          x = tile ? ((x % W) + W) % W : x;
          if (x < 0 || x >= W) continue;
          const i = (y * W + x) * 4;
          if (d[i + 3] === 0) continue;
          const v = d[i] * (1 - 0.7 * fade);
          d[i] = d[i + 1] = d[i + 2] = v;
        }
      }
    }
  }
  // wear: short pale scratches and chips where paper shows through the ink
  if (wear > 0) {
    const n = Math.floor(wear * (W * H) / 4000);
    for (let s = 0; s < n; s++) {
      const x0 = rnd() * W, y0 = rnd() * H;
      const a = rnd() * Math.PI;
      const len = 4 + rnd() * 18;
      const chip = rnd() < 0.3;
      for (let k = 0; k < len; k += 0.7) {
        let x = Math.round(x0 + Math.cos(a) * k), y = Math.round(y0 + Math.sin(a) * k);
        if (tile) { x = ((x % W) + W) % W; y = ((y % H) + H) % H; }
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = (y * W + x) * 4;
        if (d[i + 3] < 200) continue;
        const v = Math.min(255, d[i] + (255 - d[i]) * (chip ? 0.9 : 0.6));
        d[i] = d[i + 1] = d[i + 2] = v;
        if (chip && k > 3) break;
      }
    }
  }
  ctx.putImageData(im, 0, 0);
  return out;
}

/** Tileable value noise in 0..1 with a few octaves. */
function tileNoise(W: number, H: number, cells: number, rnd: () => number): Float32Array {
  const out = new Float32Array(W * H);
  let amp = 1, total = 0;
  for (let o = 0; o < 3; o++) {
    const gx = cells << o, gy = Math.max(1, Math.round((cells << o) * (H / W)));
    const g = new Float32Array(gx * gy);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    for (let y = 0; y < H; y++) {
      const fy = (y / H) * gy, iy = Math.floor(fy), ty = fy - iy;
      const sy = ty * ty * (3 - 2 * ty);
      const y0 = iy % gy, y1 = (iy + 1) % gy;
      for (let x = 0; x < W; x++) {
        const fx = (x / W) * gx, ix = Math.floor(fx), tx = fx - ix;
        const sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % gx, x1 = (ix + 1) % gx;
        const a = g[y0 * gx + x0] + (g[y0 * gx + x1] - g[y0 * gx + x0]) * sx;
        const b = g[y1 * gx + x0] + (g[y1 * gx + x1] - g[y1 * gx + x0]) * sx;
        out[y * W + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// ---------------------------------------------------------------- stand-ins

/**
 * A procedural plate for an id that has none yet, grey with alpha like a real plate, seeded by the id so different
 * ids look different. Textures tile.
 */
export function standIn(id: string, kind: Kind): HTMLCanvasElement {
  const rnd = mulberry32(hashString(id));
  if (kind === "sprite") {
    const W = 384, H = 384;
    const c = canvas(W, H);
    const g = c.getContext("2d")!;
    const bw = 200 + rnd() * 80, bh = 150 + rnd() * 70;
    const x = (W - bw) / 2, y = H - bh - 40;
    g.lineJoin = "round";
    // body
    g.fillStyle = "#fff";
    g.fillRect(x, y, bw, bh);
    hatchRect(g, x + bw * 0.55, y, bw * 0.45, bh, 6, 1.4);
    g.strokeStyle = "#000";
    g.lineWidth = 7;
    g.strokeRect(x, y, bw, bh);
    // rivets
    g.fillStyle = "#000";
    for (let k = 0; k < 6; k++) {
      g.beginPath(); g.arc(x + 14 + (k * (bw - 28)) / 5, y + 14, 3.5, 0, 7); g.fill();
      g.beginPath(); g.arc(x + 14 + (k * (bw - 28)) / 5, y + bh - 14, 3.5, 0, 7); g.fill();
    }
    // lamp on top
    g.fillStyle = "#fff";
    g.beginPath(); g.arc(W / 2, y - 26, 22, 0, 7); g.fill();
    g.lineWidth = 6; g.stroke();
    g.beginPath(); g.moveTo(W / 2 - 22, y - 26); g.lineTo(W / 2 + 22, y - 26); g.moveTo(W / 2, y - 48); g.lineTo(W / 2, y - 4); g.lineWidth = 3; g.stroke();
    return c;
  }
  if (kind === "backdrop") {
    const W = 1024, H = 576;
    const c = canvas(W, H);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    const horizon = H * (0.58 + rnd() * 0.1);
    // stacks and sheds as hatched silhouettes
    let x = 30;
    while (x < W - 40) {
      const w = 40 + rnd() * 120, h = 40 + rnd() * 160;
      const chimney = rnd() < 0.35;
      const ww = chimney ? 18 + rnd() * 14 : w;
      const hh = chimney ? h + 120 : h;
      hatchRect(g, x, horizon - hh, ww, hh, 5, 1.6);
      g.strokeStyle = "#000"; g.lineWidth = 3; g.strokeRect(x, horizon - hh, ww, hh);
      x += ww + 10 + rnd() * 50;
    }
    g.fillStyle = "#000"; g.fillRect(0, horizon, W, 4);
    hatchRect(g, 0, horizon + 4, W, H - horizon, 7, 1.2);
    return c;
  }
  // texture: hatched coursed blocks that tile at 512
  const S = 512;
  const c = canvas(S, S);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, S, S);
  const rows = [4, 8, 16][Math.floor(rnd() * 3)];
  const rh = S / rows;
  const cols = Math.max(2, Math.round(rows / 2));
  const cw = S / cols;
  g.strokeStyle = "#000"; g.lineWidth = 5;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? cw / 2 : 0;
    for (let k = -1; k <= cols; k++) {
      const bx = k * cw + off, by = r * rh;
      if (rnd() < 0.5) hatchRect(g, bx + 3, by + 3, cw - 6, rh - 6, 6, 1.2);
      g.strokeRect(bx + 2, by + 2, cw - 4, rh - 4);
    }
  }
  return c;
}

function hatchRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number, lw: number): void {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.strokeStyle = "#000"; g.lineWidth = lw;
  g.beginPath();
  for (let k = -h; k < w + h; k += step) { g.moveTo(x + k, y); g.lineTo(x + k + h, y + h); }
  g.stroke();
  g.restore();
}

// ---------------------------------------------------------------- small helpers

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** FNV-1a 32-bit. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
