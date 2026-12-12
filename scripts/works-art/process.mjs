// Raw model output to game plate: one luminance channel, levelled so ink is black and ground is white.
// Textures are made seamless (minimum-error cut through an overlap band, then feathered), sprites are cut out
// to alpha (ground flood-filled from the border, so white inside the drawing stays opaque), backdrops resized.
//
//   node scripts/works-art/process.mjs <spec.json> [--only id,id]     re-process raw files without calling the API
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { PLATE_DIR, RAW_DIR, loadStyle } from "./lib.mjs";

// ---------- pixel helpers (single channel Uint8 / Float32 buffers) ----------

async function readGrey(input) {
  const { data, info } = await sharp(input).flatten({ background: "#ffffff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, C = info.channels;
  if (C === 1) return { px: new Uint8Array(data), W, H };
  const px = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) px[i] = data[i * C];
  return { px, W, H };
}

function percentile(px, p) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i++) hist[px[i]]++;
  const target = (p / 100) * px.length;
  let acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= target) return v; }
  return 255;
}

/** Stretch so the blackPct percentile goes to 0 and whitePct to 255, then gamma. */
function levels(px, { blackPct = 1, whitePct = 99, gamma = 1 }) {
  const lo = percentile(px, blackPct);
  let hi = percentile(px, whitePct);
  if (hi <= lo + 8) hi = Math.min(255, lo + 8);
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    lut[v] = Math.round(255 * Math.pow(t, gamma));
  }
  const out = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i++) out[i] = lut[px[i]];
  return { px: out, lo, hi };
}

function transpose(px, W, H) {
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[x * H + y] = px[y * W + x];
  return out;
}

/**
 * Make the image wrap horizontally. Output is W - b wide: the left b columns are cut between the image's right end
 * (continuing from the last column when tiled) and its own left columns, along the vertical path where the two
 * differ least, feathered a few pixels.
 */
function seamH(px, W, H, b, feather = 2.5) {
  const W2 = W - b;
  const cost = new Float32Array(b * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < b; x++) {
      const a = px[y * W + W2 + x], c = px[y * W + x];
      let d = (a - c) * (a - c);
      const edge = Math.min(x, b - 1 - x);
      if (edge < feather + 2) d += 1e6; // keep the cut clear of the band's ends so the feather fits
      cost[y * b + x] = d;
    }
  }
  // dynamic programming down the rows
  const E = new Float32Array(b * H);
  const from = new Int8Array(b * H);
  for (let x = 0; x < b; x++) E[x] = cost[x];
  for (let y = 1; y < H; y++) {
    for (let x = 0; x < b; x++) {
      let best = E[(y - 1) * b + x], k = 0;
      if (x > 0 && E[(y - 1) * b + x - 1] < best) { best = E[(y - 1) * b + x - 1]; k = -1; }
      if (x < b - 1 && E[(y - 1) * b + x + 1] < best) { best = E[(y - 1) * b + x + 1]; k = 1; }
      E[y * b + x] = cost[y * b + x] + best;
      from[y * b + x] = k;
    }
  }
  const cut = new Int32Array(H);
  let bx = 0;
  for (let x = 1; x < b; x++) if (E[(H - 1) * b + x] < E[(H - 1) * b + bx]) bx = x;
  for (let y = H - 1; y >= 0; y--) { cut[y] = bx; bx += from[y * b + bx]; }
  const out = new Uint8Array(W2 * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W2; x++) {
      if (x >= b) { out[y * W2 + x] = px[y * W + x]; continue; }
      const a = px[y * W + W2 + x], c = px[y * W + x];
      const t = Math.min(1, Math.max(0, (x - cut[y] + feather) / (2 * feather)));
      const s = t * t * (3 - 2 * t);
      out[y * W2 + x] = Math.round(a * (1 - s) + c * s);
    }
  }
  return { px: out, W: W2, H };
}

function makeSeamless(px, W, H, bandFrac) {
  const b = Math.max(16, Math.round(Math.min(W, H) * bandFrac));
  const h = seamH(px, W, H, b);
  const t = transpose(h.px, h.W, h.H); // now H rows of... width h.H
  const v = seamH(t, h.H, h.W, b);
  return { px: transpose(v.px, v.W, v.H), W: v.H, H: v.W };
}

// ---------- sprite cut-out ----------

function cutOut(px, W, H, { cutWhite = 232, pad = 12, closeR = 2, holes = true, holeMin = 0.0035 }) {
  const N = W * H;
  // ink, dilated a little so hairline gaps in the outline do not let the ground leak inside
  const ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) ink[i] = px[i] < cutWhite ? 1 : 0;
  const inkD = dilate(ink, W, H, closeR);
  // flood the ground from every border pixel through non-ink
  const bg = new Uint8Array(N);
  const stack = [];
  const push = (i) => { if (!bg[i] && !inkD[i]) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  const flood = () => {
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i / W) | 0;
      if (x > 0) push(i - 1); if (x < W - 1) push(i + 1);
      if (y > 0) push(i - W); if (y < H - 1) push(i + W);
    }
  };
  flood();
  // holes: large enclosed patches of plain paper (between a gate's bars, under a desk) are ground too; small ones
  // are highlights on the object and stay. Off with process.holes = false on the item.
  const holesCut = [];
  if (holes !== false) {
    const minArea = N * (holeMin ?? 0.0035);
    const seen = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (bg[i] || inkD[i] || seen[i]) continue;
      const comp = [i]; seen[i] = 1;
      for (let k = 0; k < comp.length; k++) {
        const j = comp[k], x = j % W, y = (j / W) | 0;
        const nb = [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1];
        for (const q of nb) if (q >= 0 && !seen[q] && !bg[q] && !inkD[q]) { seen[q] = 1; comp.push(q); }
      }
      if (comp.length >= minArea) { for (const j of comp) bg[j] = 1; holesCut.push(comp.length / N); }
    }
  }
  // give back the ring the dilation took: ground grows into near-white pixels next to it
  for (let r = 0; r < closeR + 1; r++) {
    const add = [];
    for (let i = 0; i < N; i++) {
      if (bg[i] || px[i] < cutWhite - 40) continue;
      const x = i % W, y = (i / W) | 0;
      if ((x > 0 && bg[i - 1]) || (x < W - 1 && bg[i + 1]) || (y > 0 && bg[i - W]) || (y < H - 1 && bg[i + W])) add.push(i);
    }
    for (const i of add) bg[i] = 1;
  }
  // drop specks: keep foreground components at least 1% the size of the largest
  const label = new Int32Array(N).fill(-1);
  const sizes = [];
  for (let i = 0; i < N; i++) {
    if (bg[i] || label[i] >= 0) continue;
    const id = sizes.length; let n = 0;
    const st = [i]; label[i] = id;
    while (st.length) {
      const j = st.pop(); n++;
      const x = j % W, y = (j / W) | 0;
      const nb = [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1];
      for (const k of nb) if (k >= 0 && !bg[k] && label[k] < 0) { label[k] = id; st.push(k); }
    }
    sizes.push(n);
  }
  const biggest = Math.max(1, ...sizes);
  const keep = sizes.map((n) => n >= biggest * 0.01);
  // alpha: foreground opaque; ground pixels take coverage from how dark they are (ink assumed black on white),
  // which gives a soft anti-aliased rim with no white halo
  const L = new Uint8Array(N), A = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!bg[i] && keep[label[i]]) { L[i] = px[i]; A[i] = 255; continue; }
    if (!bg[i]) { L[i] = 0; A[i] = 0; continue; }
    const a = Math.min(255, Math.max(0, Math.round(((255 - px[i]) / (255 - 150)) * 255)));
    const nearFg = touches(bg, label, keep, i, W, H);
    L[i] = 0; A[i] = nearFg ? a : 0;
  }
  // trim to the drawn part and pad
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A[y * W + x] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const w = x1 - x0 + 1 + 2 * pad, h = y1 - y0 + 1 + 2 * pad;
  const out = Buffer.alloc(w * h * 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x - pad + x0, sy = y - pad + y0;
    const o = (y * w + x) * 2;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) { out[o] = 0; out[o + 1] = 0; continue; }
    out[o] = L[sy * W + sx]; out[o + 1] = A[sy * W + sx];
  }
  return { buf: out, W: w, H: h, holesCut };
}

function touches(bg, label, keep, i, W, H) {
  const x = i % W, y = (i / W) | 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const j = yy * W + xx;
    if (!bg[j] && keep[label[j]]) return true;
  }
  return false;
}

function dilate(m, W, H, r) {
  let cur = m;
  for (let k = 0; k < r; k++) {
    const nx = new Uint8Array(cur.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      nx[i] = cur[i] || (x > 0 && cur[i - 1]) || (x < W - 1 && cur[i + 1]) || (y > 0 && cur[i - W]) || (y < H - 1 && cur[i + W]) ? 1 : 0;
    }
    cur = nx;
  }
  return cur;
}

// ---------- per kind ----------

const WEBP = { quality: 90, alphaQuality: 100, effort: 5 };

/** Process one raw image into its plate. Returns the manifest entry. */
export async function processItem(set, item, style, { rawPath, outDir } = {}) {
  rawPath ??= join(RAW_DIR, set, `${item.id}.png`);
  outDir ??= join(PLATE_DIR, set);
  mkdirSync(outDir, { recursive: true });
  const opt = { ...(style.process?.[item.kind] ?? {}), ...(item.process ?? {}) };
  const g = await readGrey(rawPath);
  const lv = levels(g.px, opt);
  const file = `${item.id}.webp`;
  const outPath = join(outDir, file);
  let w, h;
  if (item.kind === "texture") {
    let px = lv.px, W = g.W, H = g.H;
    if (item.tile !== false) ({ px, W, H } = makeSeamless(px, W, H, opt.seamBand ?? 0.14));
    const size = item.size ?? opt.size ?? 512;
    await sharp(Buffer.from(px), { raw: { width: W, height: H, channels: 1 } })
      .resize(size, size, { fit: "fill", kernel: "lanczos3" })
      .webp(WEBP).toFile(outPath);
    w = h = size;
  } else if (item.kind === "sprite") {
    const c = cutOut(lv.px, g.W, g.H, opt);
    if (c.holesCut.length) console.log(`  ${item.id}: cut ${c.holesCut.length} enclosed hole(s) to ground, largest ${(Math.max(...c.holesCut) * 100).toFixed(1)}% of the image; LOOK, and set "process": {"holes": false} on the item if a highlight was lost`);
    const size = item.size ?? opt.size ?? 512;
    const scale = size / Math.max(c.W, c.H);
    w = Math.max(1, Math.round(c.W * scale)); h = Math.max(1, Math.round(c.H * scale));
    // two channels (grey + alpha) widened to RGBA for webp
    const rgba = Buffer.alloc(c.W * c.H * 4);
    for (let i = 0; i < c.W * c.H; i++) { const v = c.buf[i * 2]; rgba[i * 4] = v; rgba[i * 4 + 1] = v; rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = c.buf[i * 2 + 1]; }
    await sharp(rgba, { raw: { width: c.W, height: c.H, channels: 4 } })
      .resize(w, h, { fit: "fill", kernel: "lanczos3" })
      .webp({ ...WEBP, lossless: false }).toFile(outPath);
  } else if (item.kind === "backdrop") {
    const width = item.size ?? opt.width ?? 1024;
    w = width; h = Math.round(g.H * (width / g.W));
    await sharp(Buffer.from(lv.px), { raw: { width: g.W, height: g.H, channels: 1 } })
      .resize(w, h, { fit: "fill", kernel: "lanczos3" })
      .webp(WEBP).toFile(outPath);
  } else {
    throw new Error(`unknown kind ${item.kind}`);
  }
  return { id: item.id, kind: item.kind, file, w, h, tile: item.kind === "texture" && item.tile !== false, subject: item.subject };
}

/** Merge entries into the set's manifest (entries for other ids are kept, so --only runs leave the rest alone). */
export function writeManifest(set, entries) {
  const dir = join(PLATE_DIR, set);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "manifest.json");
  let prev = { set, items: [] };
  if (existsSync(path)) { try { prev = JSON.parse(readFileSync(path, "utf8")); } catch { /* rewrite */ } }
  const byId = new Map((prev.items ?? []).map((e) => [e.id, e]));
  for (const e of entries) byId.set(e.id, e);
  const items = [...byId.values()].filter((e) => existsSync(join(dir, e.file))).sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(path, JSON.stringify({ set, items }, null, 1) + "\n");
  return items.length;
}

// ---------- CLI ----------

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const specPath = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--only");
  if (!specPath) { console.error("usage: node scripts/works-art/process.mjs <spec.json> [--only id,id]"); process.exit(2); }
  const only = args.includes("--only") ? new Set(args[args.indexOf("--only") + 1].split(",")) : null;
  const spec = JSON.parse(readFileSync(specPath, "utf8"));
  const style = loadStyle();
  const entries = [];
  for (const item of spec.items) {
    if (only && !only.has(item.id)) continue;
    const raw = join(RAW_DIR, spec.set, `${item.id}.png`);
    if (!existsSync(raw)) { console.log(`- ${item.id}: no raw yet`); continue; }
    const e = await processItem(spec.set, item, style);
    entries.push(e);
    console.log(`+ ${spec.set}/${item.id} ${e.kind} ${e.w}x${e.h}`);
  }
  const n = writeManifest(spec.set, entries);
  console.log(`manifest public/works/art/${spec.set}/manifest.json: ${n} items`);
}
