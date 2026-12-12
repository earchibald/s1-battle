// Process raw ElevenLabs takes into the game's sound set.
// usage: node scripts/works-sound/process.mjs <rawDir> [--only name,name]
//
// One-shots: trim leading and trailing silence, 4 ms fade in and 30 ms fade out, mono, loudness to -16 LUFS (a gain,
// then a true-peak limiter at -1 dBTP that may take at most 6 dB off a transient), mp3 128 kbps at 44.1 kHz.
// Ambience: stereo, no trimming, loudness to -26 LUFS. The loop seam is checked; if it jumps, the last 0.6 s is
// cross-faded into the start (equal power) so the period loops cleanly. Then the period is padded with 0.25 s of its
// own wrap-around on each side and encoded at 96 kbps, and the manifest gives loopStart/loopEnd over the true period:
// any window one period long inside a periodic signal loops without a seam, so mp3 encoder delay cannot open a gap.
//
// Writes public/works/sound/<name>-<n>.mp3 and public/works/sound/manifest.json. Rejected takes are listed in
// scripts/works-sound/rejects.json ({ "name": ["generationId", ...] }) and skipped.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const outDir = join(root, "public", "works", "sound");
const rawDir = process.argv[2];
const onlyArg = process.argv.indexOf("--only");
const only = onlyArg > 0 ? new Set(process.argv[onlyArg + 1].split(",")) : null;
const wants = JSON.parse(readFileSync(join(here, "wants.json"), "utf8"));
const rejects = existsSync(join(here, "rejects.json")) ? JSON.parse(readFileSync(join(here, "rejects.json"), "utf8")) : {};
const mix = existsSync(join(here, "mix.json")) ? JSON.parse(readFileSync(join(here, "mix.json"), "utf8")) : {};
const SR = 44100;
const tmp = join(process.env.TMPDIR ?? "/tmp", `works-sound-${process.pid}`);
mkdirSync(tmp, { recursive: true });
mkdirSync(outDir, { recursive: true });

function ff(args, input) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-y", ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(" ")}\n${r.stderr}`);
  return r;
}
function measure(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { encoding: "utf8" });
  const m = r.stderr.match(/\{[\s\S]*?\}/g);
  const j = JSON.parse(m[m.length - 1]);
  return { I: Number(j.input_i), TP: Number(j.input_tp) };
}
function meanVolume(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  return { mean: Number(r.stderr.match(/mean_volume: (-?[\d.]+)/)?.[1]), max: Number(r.stderr.match(/max_volume: (-?[\d.]+)/)?.[1]) };
}
function decodeF32(file, ch) {
  const r = ff(["-i", file, "-f", "f32le", "-ac", String(ch), "-ar", String(SR), "-"]);
  const b = r.stdout;
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}
function duration(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(r.stdout.trim());
}
/** Gain to reach target loudness; short clips that the gate cannot read fall back on mean volume. */
function gainFor(file, target) {
  const { I, TP } = measure(file);
  // Never more than +30 dB: past that the take is mostly its own noise floor and should be regenerated instead.
  if (Number.isFinite(I) && I > -70) return { gain: Math.min(target - I, -1 - TP + 6, 30), I, TP };
  const v = meanVolume(file);
  const est = v.mean + 3; // a short transient reads about 3 dB under its mean as LUFS
  return { gain: Math.min(target - est, -1 - v.max + 6, 30), I: est, TP: v.max };
}

const manifest = {};
const report = [];
const names = readdirSync(rawDir).filter((n) => statSync(join(rawDir, n)).isDirectory()).sort();
for (const want of wants) {
  const name = want.name;
  if (!names.includes(name)) continue;
  if (only && !only.has(name)) continue;
  const takes = readdirSync(join(rawDir, name)).filter((f) => f.endsWith(".mp3")).sort()
    .filter((f) => !(rejects[name] ?? []).includes(f.replace(/\.mp3$/, "")));
  // Remove any earlier output for this name.
  for (const f of readdirSync(outDir)) if (f.startsWith(`${name}-`) && /^.+-\d+\.mp3$/.test(f) && f.slice(0, f.lastIndexOf("-")) === name) rmSync(join(outDir, f));
  if (!takes.length) continue;
  const files = [];
  if (!want.loop) {
    takes.forEach((t, i) => {
      const src = join(rawDir, name, t);
      const trimmed = join(tmp, `${name}-${i}.wav`);
      // Thresholds sit below the take's own peak, so a quiet take is not trimmed into its body.
      const peak = meanVolume(src).max;
      const head = Math.min(-48, peak - 42).toFixed(1), tail = Math.min(-56, peak - 50).toFixed(1);
      // Many takes are wide stereo with little in common between the sides: summing them thins the sound and can
      // cancel it. One channel, the stronger, is a truer mono.
      const st = decodeF32(src, 2);
      let eL = 0, eR = 0;
      for (let k = 0; k < st.length; k += 2) { eL += st[k] * st[k]; eR += st[k + 1] * st[k + 1]; }
      const ch = eL >= eR ? "c0" : "c1";
      ff(["-i", src, "-ar", String(SR), "-af",
        `pan=mono|c0=${ch},silenceremove=start_periods=1:start_threshold=${head}dB:start_silence=0.004:detection=peak,` +
        `areverse,silenceremove=start_periods=1:start_threshold=${tail}dB:start_silence=0.03:detection=peak,` +
        "afade=t=in:d=0.03,areverse,afade=t=in:d=0.004", trimmed]);
      const g = gainFor(trimmed, -16);
      const out = `${name}-${i + 1}.mp3`;
      ff(["-i", trimmed, "-af", `volume=${g.gain.toFixed(2)}dB,alimiter=limit=0.89:attack=1:release=40:level=false`,
        "-ac", "1", "-ar", String(SR), "-c:a", "libmp3lame", "-b:a", "128k", join(outDir, out)]);
      files.push(out);
      report.push({ name, take: t, out, dur: +duration(join(outDir, out)).toFixed(2), I: +g.I.toFixed(1), gain: +g.gain.toFixed(1) });
    });
    // Interface clicks stay dry: they belong to the paper, not the room.
    manifest[name] = { takes: files, gain: mix[name] ?? 1, loop: false, ...(name.startsWith("ui-") ? { wet: 0 } : {}) };
  } else {
    // One bed per name: the take whose seam is smoothest (or the first).
    let best = null;
    for (const t of takes) {
      const src = join(rawDir, name, t);
      const pcm = decodeF32(src, 2);
      const frames = pcm.length / 2;
      // Seam jump against the clip's typical sample-to-sample step.
      let typical = 0;
      for (let i = 1; i < frames; i++) typical += Math.abs(pcm[2 * i] - pcm[2 * i - 2]);
      typical /= frames;
      const jump = Math.abs(pcm[0] - pcm[2 * (frames - 1)]) + Math.abs(pcm[1] - pcm[2 * frames - 1]);
      const ratio = jump / Math.max(1e-6, typical);
      if (!best || ratio < best.ratio) best = { t, src, pcm, frames, ratio };
    }
    let { pcm, frames } = best;
    let xfaded = false;
    if (best.ratio > 6) {
      // Cross-fade the tail into the head: the result has period frames - X.
      const X = Math.floor(0.6 * SR), n = frames - X, out = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) out[2 * i + c] = pcm[2 * i + c];
      for (let i = 0; i < X; i++) {
        const a = i / X, gi = Math.sqrt(a), go = Math.sqrt(1 - a);
        for (let c = 0; c < 2; c++) out[2 * i + c] = pcm[2 * i + c] * gi + pcm[2 * (n + i) + c] * go;
      }
      pcm = out; frames = n; xfaded = true;
    }
    const P = Math.floor(0.25 * SR);
    const padded = new Float32Array((frames + 2 * P) * 2);
    for (let i = 0; i < frames + 2 * P; i++) {
      const s = ((i - P) % frames + frames) % frames;
      padded[2 * i] = pcm[2 * s]; padded[2 * i + 1] = pcm[2 * s + 1];
    }
    const wav = join(tmp, `${name}.f32`);
    writeFileSync(wav, Buffer.from(padded.buffer));
    const periodWav = join(tmp, `${name}-period.wav`);
    ff(["-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", wav, "-af", `atrim=start_sample=${P}:end_sample=${P + frames}`, periodWav]);
    const g = gainFor(periodWav, -26);
    const out = `${name}-1.mp3`;
    ff(["-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", wav, "-af", `volume=${g.gain.toFixed(2)}dB,alimiter=limit=0.89:level=false`,
      "-c:a", "libmp3lame", "-b:a", "96k", join(outDir, out)]);
    files.push(out);
    manifest[name] = { takes: files, gain: mix[name] ?? 1, loop: true, loopStart: +(P / SR).toFixed(5), loopEnd: +((P + frames) / SR).toFixed(5) };
    report.push({ name, take: best.t, out, period: +(frames / SR).toFixed(2), seam: +best.ratio.toFixed(1), xfaded, I: +g.I.toFixed(1), gain: +g.gain.toFixed(1) });
  }
}

// Merge with the existing manifest so a partial run keeps the other names.
const mPath = join(outDir, "manifest.json");
const prev = existsSync(mPath) ? JSON.parse(readFileSync(mPath, "utf8")) : {};
const merged = { ...prev, ...manifest };
for (const k of Object.keys(merged)) merged[k].gain = mix[k] ?? merged[k].gain ?? 1;
const ordered = Object.fromEntries(wants.map((w) => w.name).filter((n) => merged[n]).map((n) => [n, merged[n]]));
writeFileSync(mPath, JSON.stringify(ordered, null, 1) + "\n");
rmSync(tmp, { recursive: true, force: true });
let bytes = 0;
for (const f of readdirSync(outDir)) bytes += statSync(join(outDir, f)).size;
for (const r of report) console.log(JSON.stringify(r));
console.log(`names ${Object.keys(ordered).length}, files ${Object.values(ordered).reduce((a, e) => a + e.takes.length, 0)}, bytes ${bytes}`);
