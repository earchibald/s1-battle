// Check each ambience bed for a click where it loops: decode the published mp3, take the loop window the player uses
// (loopStart..loopEnd from the manifest), and compare the sample jump and the 5 ms level across the wrap with the
// same figures everywhere else in the bed.
// usage: node scripts/works-sound/seamcheck.mjs
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "works", "sound");
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
const SR = 44100;
let bad = 0;
for (const [name, e] of Object.entries(manifest)) {
  if (!e.loop) continue;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", join(dir, e.takes[0]), "-f", "f32le", "-ac", "2", "-ar", String(SR), "-"], { maxBuffer: 1 << 28 });
  const pcm = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4);
  const a = Math.round((e.loopStart ?? 0) * SR), b = Math.round((e.loopEnd ?? pcm.length / 2 / SR) * SR);
  const n = b - a;
  const at = (i) => { const k = a + (((i % n) + n) % n); return [pcm[2 * k], pcm[2 * k + 1]]; };
  // Typical sample step and the worst 99.9th percentile step inside the window.
  const steps = [];
  for (let i = 1; i < n; i++) { const [l0, r0] = at(i - 1), [l1, r1] = at(i); steps.push(Math.abs(l1 - l0) + Math.abs(r1 - r0)); }
  const sorted = [...steps].sort((x, y) => x - y);
  const typical = sorted[Math.floor(sorted.length / 2)], p999 = sorted[Math.floor(sorted.length * 0.999)];
  const [le, re] = at(n - 1), [ls, rs] = at(0);
  const jump = Math.abs(ls - le) + Math.abs(rs - re);
  // 5 ms RMS on each side of the wrap against the bed's spread of 5 ms RMS changes.
  const W = Math.round(0.005 * SR);
  const rms = (from) => { let s = 0; for (let i = 0; i < W; i++) { const [l, rr] = at(from + i); s += l * l + rr * rr; } return Math.sqrt(s / W); };
  const dbs = [];
  for (let i = W; i + W < n; i += W) dbs.push(Math.abs(20 * Math.log10((rms(i) + 1e-9) / (rms(i - W) + 1e-9))));
  dbs.sort((x, y) => x - y);
  const seamDb = Math.abs(20 * Math.log10((rms(0) + 1e-9) / (rms(-W) + 1e-9)));
  const p99db = dbs[Math.floor(dbs.length * 0.99)];
  const ok = jump <= p999 * 1.2 && seamDb <= p99db * 1.2;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "BAD "} ${name}: period ${(n / SR).toFixed(2)} s, wrap jump ${(jump / typical).toFixed(1)}x typical (99.9% of steps under ${(p999 / typical).toFixed(1)}x), level change at wrap ${seamDb.toFixed(1)} dB (99% of 5 ms changes under ${p99db.toFixed(1)} dB)`);
}
process.exit(bad ? 1 : 0);
