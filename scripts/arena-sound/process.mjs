#!/usr/bin/env node
/**
 * Arena sound set: raw ElevenLabs takes -> trimmed, loudness-matched mp3s + manifest.
 *
 *   node scripts/arena-sound/process.mjs <rawDir> [outDir]
 *
 * rawDir holds <name>_<take>.mp3 as downloaded (names from wants.json). outDir defaults to public/audio/arena.
 * One-shots: onset trimmed tight (hits land on the frame), short fade in, tail cut where it falls 50 dB under the
 * peak, cosine fade out, normalised so the loudest 300 ms window sits at the role's target, peak capped at -1 dBFS.
 * Loops: equal-power crossfade of the tail into the head so the loop point is seamless, then RMS-normalised.
 * Crowd and room stay stereo; everything else is mono. 128 kbps mp3.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const rawDir = process.argv[2];
const outDir = process.argv[3] ?? join(root, "public", "audio", "arena");
if (!rawDir) {
  console.error("usage: process.mjs <rawDir> [outDir]");
  process.exit(1);
}
const wants = JSON.parse(readFileSync(join(here, "wants.json"), "utf8"));
const SR = 44100;
const db = (x) => 20 * Math.log10(Math.max(1e-9, x));
const fromDb = (d) => Math.pow(10, d / 20);

/** Loudest-300ms-window RMS targets (dBFS) by role, and whole-file RMS targets for loops. */
const TARGET = { impact: -13, machine: -16, interface: -18, crowd: -17, room: -26 };
const LOOP_TARGET = { crowd_bed: -22, crowd_tense: -20, room_tone: -26, saw_loop: -18, motor_loop: -18, torch_loop: -18, grind_loop: -19, alarm_loop: -20 };
/** Takes rejected after measuring (too quiet, a double hit, or the hit buried late), by file stem. */
const REJECT = new Set(["recharge_hammer_3"]);
/** When a sound has more takes than this, only these are kept (after the regenerations), in this order. */
const PICK = { hammer_strike: [1, 4, 5, 6], ram_slam: [4, 5, 6], wall_hit: [4, 5, 6] };
/** Hits whose start is cut to the main transient, so a lead-in never delays the impact. */
const ALIGN_PEAK = new Set(["hammer_strike", "hammer_miss", "ram_slam", "wall_hit", "landing", "spinner_hit", "critical", "grab"]);

function decode(file, ch) {
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", String(ch), "-ar", String(SR), "pipe:1"], { maxBuffer: 1 << 28 });
  const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  return Float32Array.from(f);
}

function encode(samples, ch, file) {
  const tmp = join(tmpdir(), `arena-${process.pid}.f32`);
  writeFileSync(tmp, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(SR), "-ac", String(ch), "-i", tmp, "-c:a", "libmp3lame", "-b:a", "128k", file]);
  rmSync(tmp);
}

/** Per-frame absolute max across channels. */
function frameAbs(x, ch) {
  const n = x.length / ch;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let c = 0; c < ch; c++) m = Math.max(m, Math.abs(x[i * ch + c]));
    a[i] = m;
  }
  return a;
}

function peakOf(x) {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
  return p;
}

function rms(x) {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, x.length));
}

/** RMS of the loudest window (interleaved samples). */
function maxWindowRms(x, ch, winSec = 0.3) {
  const n = x.length / ch;
  const w = Math.min(n, Math.round(winSec * SR));
  let s = 0;
  const sq = (i) => {
    let t = 0;
    for (let c = 0; c < ch; c++) t += x[i * ch + c] ** 2;
    return t / ch;
  };
  for (let i = 0; i < w; i++) s += sq(i);
  let best = s;
  for (let i = w; i < n; i++) {
    s += sq(i) - sq(i - w);
    if (s > best) best = s;
  }
  return Math.sqrt(best / w);
}

function oneShot(x, ch, alignPeak) {
  const a = frameAbs(x, ch);
  const peak = peakOf(a);
  const on = peak * fromDb(-24);
  let start = 0;
  if (alignPeak) {
    // 5 ms envelope; start where it last sat 20 dB under its maximum before the maximum
    const hop = Math.round(0.005 * SR);
    const env = [];
    for (let i = 0; i < a.length; i += hop) {
      let m = 0;
      for (let j = i; j < Math.min(a.length, i + hop); j++) m = Math.max(m, a[j]);
      env.push(m);
    }
    let k = env.indexOf(Math.max(...env));
    const floor = env[k] * fromDb(-20);
    while (k > 0 && env[k - 1] > floor) k--;
    start = k * hop;
  } else {
    while (start < a.length && a[start] < on) start++;
  }
  start = Math.max(0, start - Math.round(0.003 * SR));
  const off = peak * fromDb(-50);
  let end = a.length - 1;
  while (end > start && a[end] < off) end--;
  end = Math.min(a.length, end + Math.round(0.03 * SR));
  const n = end - start;
  const y = x.slice(start * ch, end * ch);
  const fin = Math.round(0.002 * SR);
  const fout = Math.min(Math.round(0.12 * SR), Math.round(n * 0.25));
  for (let i = 0; i < n; i++) {
    let g = 1;
    if (i < fin) g *= i / fin;
    if (i > n - fout) g *= 0.5 + 0.5 * Math.cos((Math.PI * (i - (n - fout))) / fout);
    for (let c = 0; c < ch; c++) y[i * ch + c] *= g;
  }
  return { y, trimmedHead: start / SR };
}

function loopify(x, ch, fadeSec) {
  const n = x.length / ch;
  const f = Math.min(Math.round(fadeSec * SR), Math.floor(n / 4));
  const m = n - f;
  const y = new Float32Array(m * ch);
  for (let i = 0; i < m; i++) {
    for (let c = 0; c < ch; c++) {
      let v = x[i * ch + c];
      if (i < f) {
        const t = i / f;
        v = v * Math.sqrt(t) + x[(m + i) * ch + c] * Math.sqrt(1 - t);
      }
      y[i * ch + c] = v;
    }
  }
  return y;
}

mkdirSync(outDir, { recursive: true });
const manifest = { generated: new Date().toISOString().slice(0, 10), sampleRate: SR, sounds: {} };
let total = 0;
const report = [];
for (const w of wants) {
  const stereo = w.role === "crowd" || w.role === "room";
  const ch = stereo ? 2 : 1;
  const files = [];
  const takes = PICK[w.name] ?? [1, 2, 3, 4, 5, 6];
  for (const t of takes) {
    const stem = `${w.name}_${t}`;
    const src = join(rawDir, `${stem}.mp3`);
    if (!existsSync(src) || REJECT.has(stem)) continue;
    let x = decode(src, ch);
    if (db(peakOf(x)) < -40) {
      report.push(`${stem}: rejected, peak ${db(peakOf(x)).toFixed(1)} dBFS`);
      continue;
    }
    let y;
    let gain;
    if (w.loop) {
      y = loopify(x, ch, w.duration_seconds >= 8 ? 0.4 : 0.08);
      gain = fromDb((LOOP_TARGET[w.name] ?? -18) - db(rms(y)));
    } else {
      y = oneShot(x, ch, ALIGN_PEAK.has(w.name)).y;
      gain = fromDb(TARGET[w.role] - db(maxWindowRms(y, ch)));
    }
    const pk = peakOf(y) * gain;
    if (pk > fromDb(-1)) gain *= fromDb(-1) / pk;
    for (let i = 0; i < y.length; i++) y[i] *= gain;
    const out = `${w.name}_${files.length + 1}.mp3`;
    encode(y, ch, join(outDir, out));
    // MP3 can overshoot the PCM peak on broadband crackle; pull it back until the decoded file sits under -1 dBFS.
    for (let tries = 0; tries < 4; tries++) {
      const over = db(peakOf(decode(join(outDir, out), ch))) + 1;
      if (over <= 0) break;
      const k = fromDb(-over - 0.2);
      for (let i = 0; i < y.length; i++) y[i] *= k;
      gain *= k;
      encode(y, ch, join(outDir, out));
    }
    const size = statSync(join(outDir, out)).size;
    total += size;
    files.push(out);
    report.push(`${stem}: ${(y.length / ch / SR).toFixed(2)} s, gain ${db(gain).toFixed(1)} dB, peak ${db(peakOf(y)).toFixed(1)}, ${(size / 1024).toFixed(0)} KB`);
  }
  manifest.sounds[w.name] = { role: w.role, loop: !!w.loop, files };
}
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
console.log(report.join("\n"));
console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB in ${Object.values(manifest.sounds).reduce((s, v) => s + v.files.length, 0)} files`);
