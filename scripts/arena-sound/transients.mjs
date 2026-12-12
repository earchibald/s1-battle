#!/usr/bin/env node
/**
 * Lists strong transients in each processed one-shot, to catch "one hit" takes that actually hit twice.
 *   node scripts/arena-sound/transients.mjs [dir] [prefix...]
 * A transient: the 5 ms envelope jumps by 10 dB or more within 25 ms and peaks within 8 dB of the file's maximum.
 */
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] ?? join(here, "..", "..", "public", "audio", "arena");
const prefixes = process.argv.slice(3);
const SR = 22050;
for (const f of readdirSync(dir).filter((n) => n.endsWith(".mp3")).sort()) {
  if (prefixes.length && !prefixes.some((p) => f.startsWith(p))) continue;
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", join(dir, f), "-f", "f32le", "-ac", "1", "-ar", String(SR), "pipe:1"], { maxBuffer: 1 << 26 });
  const x = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const hop = Math.round(0.005 * SR);
  const env = [];
  for (let i = 0; i + hop <= x.length; i += hop) {
    let s = 0;
    for (let j = i; j < i + hop; j++) s += x[j] * x[j];
    env.push(10 * Math.log10(s / hop + 1e-12));
  }
  const max = Math.max(...env);
  const hits = [];
  let last = -1e9;
  for (let k = 5; k < env.length; k++) {
    const before = Math.min(...env.slice(Math.max(0, k - 5), k));
    if (env[k] - before >= 10 && env[k] >= max - 8 && k * 0.005 - last > 0.08) {
      hits.push((k * 0.005).toFixed(2));
      last = k * 0.005;
    }
  }
  const dur = (x.length / SR).toFixed(2);
  console.log(`${f.padEnd(24)} ${dur}s  hits@ ${hits.join(" ") || "-"}`);
}
