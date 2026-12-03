// Cuts the film together from filmed scenes: video concatenated in running order; one sound mix of
// narration (at each scene's cues), the game's own audio and music, with music and game ducked under the voice;
// subtitles from the narration text; chapters from the scene titles.
//   node promo/assemble.mjs                         -> out/s1-arena-film.mp4 (+ .srt .vtt, and a 720p copy)
//   node promo/assemble.mjs --only=01-trailer --name=s1-arena-trailer
//   --no-music   --no-720
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { OUT } from "./lib/stage.mjs";
import { normalize } from "./lib/lines.mjs";
import { SCENES } from "./scenes/index.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt = null) => {
  const a = args.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  return a ? (a.includes("=") ? a.slice(a.indexOf("=") + 1) : true) : dflt;
};
const only = opt("only") ? String(opt("only")).split(",") : null;
const name = opt("name", "s1-arena-film");
const SR = 48000;
const work = path.join(OUT, "work", name);
mkdirSync(work, { recursive: true });

function run(cmd, a, o = {}) {
  const r = spawnSync(cmd, a, { encoding: o.binary ? "buffer" : "utf8", maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`${cmd} failed:\n${String(r.stderr).slice(-1500)}`);
  return r;
}
/** Decode any audio file to interleaved stereo float32 at 48 kHz. */
function decode(file) {
  const r = run("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", "2", "-ar", String(SR), "-"], { binary: true });
  return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.length / 4));
}
/** Integrated loudness (LUFS) of a file. */
function loudness(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  const m = [...String(r.stderr).matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
  return m ? Number(m[1]) : -16;
}
const db = (x) => Math.pow(10, x / 20);

/* ------------------------------------------------------------------ timeline ------------------ */
const scenes = [];
let t = 0;
for (const scene of SCENES) {
  if (only && !only.some((o) => scene.id === o || scene.id.startsWith(o))) continue;
  const metaFile = path.join(OUT, "scenes", `${scene.id}.json`);
  if (!existsSync(metaFile)) throw new Error(`${scene.id} has not been filmed (no ${metaFile})`);
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  const lines = normalize(scene);
  scenes.push({ id: scene.id, title: scene.title, start: t, duration: meta.duration, cues: meta.cues, marks: meta.marks ?? [], lines, video: path.join(OUT, "scenes", `${scene.id}.mp4`), audio: path.join(OUT, "scenes", `${scene.id}.wav`) });
  t += meta.duration;
}
const total = t;
const N = Math.ceil(total * SR);
console.log(`${scenes.length} scenes, ${(total / 60).toFixed(2)} min`);

/* ------------------------------------------------------------------ voice --------------------- */
const voice = new Float32Array(N); // mono
const subs = [];
for (const s of scenes) {
  for (const cue of s.cues) {
    const file = path.join(OUT, "narration", `${cue.id}.wav`);
    if (!existsSync(file)) throw new Error(`narration ${cue.id} has not been voiced`);
    const pcm = decode(file);
    const at = Math.round((s.start + cue.t) * SR);
    for (let i = 0; i < pcm.length / 2 && at + i < N; i++) voice[at + i] += pcm[i * 2];
    subs.push({ from: s.start + cue.t, to: s.start + cue.t + pcm.length / 2 / SR, text: s.lines[cue.id]?.text ?? "" });
  }
}

// Presence of the voice, 0..1, smoothed: opens a little before each line and closes gently after it.
const BLOCK = SR / 100;
const blocks = Math.ceil(N / BLOCK);
const active = new Float32Array(blocks);
for (let b = 0; b < blocks; b++) {
  let sum = 0;
  const end = Math.min(N, (b + 1) * BLOCK);
  for (let i = b * BLOCK; i < end; i++) sum += voice[i] * voice[i];
  active[b] = Math.sqrt(sum / BLOCK) > db(-48) ? 1 : 0;
}
const held = new Float32Array(blocks);
{
  const ahead = 18; // 180 ms of warning
  const hold = 45; // bridge the gaps between words and short pauses
  let last = -1e9;
  for (let b = 0; b < blocks; b++) {
    for (let k = 0; k <= ahead && b + k < blocks; k++) if (active[b + k]) last = b + k;
    held[b] = b - last <= hold && last >= b - hold ? 1 : 0;
    if (last >= b) held[b] = 1;
  }
}
const presence = new Float32Array(blocks);
{
  let v = 0;
  for (let b = 0; b < blocks; b++) {
    const target = held[b];
    v += (target - v) * (target > v ? 0.18 : 0.045); // ~60 ms attack, ~250 ms release
    presence[b] = v;
  }
}
const envAt = (env) => (i) => {
  const x = i / BLOCK;
  const b = Math.min(blocks - 1, Math.floor(x));
  const n = Math.min(blocks - 1, b + 1);
  return env[b] + (env[n] - env[b]) * (x - b);
};
const presenceAt = envAt(presence);

// A lull, 0..1: a long stretch with nobody talking (a fight left to play out). It rises once the voice has
// been away for a couple of seconds and is back down before the voice returns, so music and effects can
// come forward to fill the space instead of sitting at "just stopped talking" level.
const lull = new Float32Array(blocks);
{
  const clear = 220; // 2.2 s free of speech on both sides
  const since = new Float32Array(blocks);
  let last = -1e9;
  for (let b = 0; b < blocks; b++) {
    if (held[b]) last = b;
    since[b] = b - last;
  }
  let next = 1e9;
  let v = 0;
  const target = new Uint8Array(blocks);
  for (let b = blocks - 1; b >= 0; b--) {
    if (held[b]) next = b;
    target[b] = Math.min(since[b], next - b) > clear ? 1 : 0;
  }
  for (let b = 0; b < blocks; b++) {
    v += (target[b] - v) * 0.012; // ~0.8 s either way
    lull[b] = v;
  }
}
const lullAt = envAt(lull);

/* ------------------------------------------------------------------ mix ----------------------- */
const mix = new Float32Array(N * 2);
const isTrailer = (s) => s.id.startsWith("01-");
const isOutro = (s) => s.id.startsWith("12-");

// The game's own sound: louder in the trailer, tucked under the voice everywhere.
for (const s of scenes) {
  if (!existsSync(s.audio)) continue;
  const pcm = decode(s.audio);
  const at = Math.round(s.start * SR);
  // In the chapters that sit in a full-screen UI a match is still fighting behind it: keep that further back.
  const ui = /^(07|08|09|10|11)-/.test(s.id) ? -7 : 0;
  // ...except in the season chapters, where the long lulls are matches played on camera: full level there.
  const onCamera = /^(10|11)-/.test(s.id);
  const open = isTrailer(s) ? db(-5) : db(-8);
  const under = isTrailer(s) ? db(-11) : db(-15);
  const frames = Math.min(pcm.length / 2, Math.round(s.duration * SR));
  // Fades at scene edges so a cut never clicks; chapters ease in, and the outro's fight eases in slowly
  // because it follows a quiet screen.
  const fadeIn = (isTrailer(s) ? 0.05 : isOutro(s) ? 1.5 : 0.4) * SR;
  const fadeOut = (isTrailer(s) ? 0.05 : 0.4) * SR;
  for (let i = 0; i < frames && at + i < N; i++) {
    const p = presenceAt(at + i);
    const l = isTrailer(s) ? 0 : lullAt(at + i);
    const edge = Math.min(1, i / fadeIn, (frames - i) / fadeOut);
    const g = (open + (under - open) * p) * db((onCamera ? ui * (1 - l) : ui) + 2 * l) * edge;
    mix[(at + i) * 2] += pcm[i * 2] * g;
    mix[(at + i) * 2 + 1] += pcm[i * 2 + 1] * g;
  }
}

// Music.
if (!opt("no-music")) {
  const dir = path.join(OUT, "music");
  const notes = existsSync(path.join(dir, "notes.json")) ? JSON.parse(readFileSync(path.join(dir, "notes.json"), "utf8")) : {};
  const tracks = {};
  const load = (n) => {
    if (!tracks[n]) {
      const file = path.join(dir, `${n}.mp3`);
      if (!existsSync(file)) throw new Error(`no music: ${file} (run node promo/music.mjs, or pass --no-music)`);
      tracks[n] = { pcm: decode(file), gain: db(-16 - loudness(file)) }; // every track brought to -16 LUFS first
    }
    return tracks[n];
  };
  /** Lay `track` from its offset `from` (s) at film time `at` (s) for `len` s, with fades, at open/under levels. */
  const lay = (n, { at, from = 0, len, fadeIn = 0.05, fadeOut = 1.5, open, under, lift = 0 }) => {
    const tr = load(n);
    const a = Math.round(at * SR);
    const f = Math.round(from * SR);
    const frames = Math.min(Math.round(len * SR), tr.pcm.length / 2 - f, N - a);
    for (let i = 0; i < frames; i++) {
      if (a + i < 0) continue;
      const p = presenceAt(a + i);
      const fade = Math.min(1, i / (fadeIn * SR), (frames - i) / (fadeOut * SR));
      const g = tr.gain * (open + (under - open) * p) * fade * (lift ? db(lift * lullAt(a + i)) : 1); // `lift` dB more in a lull
      mix[(a + i) * 2] += tr.pcm[(f + i) * 2] * g;
      mix[(a + i) * 2 + 1] += tr.pcm[(f + i) * 2 + 1] * g;
    }
    return frames / SR;
  };

  const trailer = scenes.find(isTrailer);
  if (trailer) lay("trailer", { at: trailer.start, len: trailer.duration + 0.6, fadeOut: 1.6, open: db(-4), under: db(-10) });

  // Beds under the chapters, alternating, cross-faded; they give way to the trailer cue's last bars in the outro.
  const body = scenes.filter((s) => !isTrailer(s));
  if (body.length) {
    const outro = scenes.find(isOutro);
    const final = outro?.marks.find((m) => m.name === "final-card");
    const tg = notes.trailer ?? {};
    const bar = (60 / (tg.bpm ?? 128)) * 4;
    const hit = (tg.sections ?? []).findLast((x) => /outro|tail|fad/i.test(x.what))?.from ?? null;
    // The reprise: four bars of drive, then the track's final hit on the end card.
    const reprise = outro && final && hit ? { at: outro.start + final.t - bar * 4, from: hit - bar * 4 } : null;
    const bedStart = body[0].start + (trailer ? 0.2 : 0);
    const bedEnd = reprise ? reprise.at + 1.2 : total;
    const order = ["bed-b", "bed-a"];
    const X = 4; // seconds of cross-fade between beds
    let at = bedStart;
    for (let k = 0; at < bedEnd - X - 2; k++) {
      const n = order[k % order.length];
      const tr = load(n);
      // Skip a bed's quiet intro after the first, and stop before its ring-out.
      const from = k === 0 ? 0 : 8;
      const usable = tr.pcm.length / 2 / SR - from - 10;
      const len = Math.min(usable, bedEnd - at);
      if (len <= X * 2) break; // too short to be worth a cross-fade (and the loop must always advance)
      lay(n, { at, from, len, fadeIn: k === 0 ? 1.5 : X, fadeOut: at + len >= bedEnd - 0.01 ? 1.6 : X, open: db(-11), under: db(-19), lift: 3 });
      at += len - X;
    }
    if (reprise) lay("trailer", { at: reprise.at, from: reprise.from, len: total - reprise.at, fadeIn: 1.2, fadeOut: 1.8, open: db(-5), under: db(-12) });
  }
}

// Voice on top, centred.
for (let i = 0; i < N; i++) {
  mix[i * 2] += voice[i];
  mix[i * 2 + 1] += voice[i];
}

const rawMix = path.join(work, "mix.f32");
writeFileSync(rawMix, Buffer.from(mix.buffer, mix.byteOffset, mix.byteLength));
// Master: a limiter for the peaks, then loudness to -14 LUFS (two passes, so the gain is one fixed number).
const mixWav = path.join(work, "mix.wav");
const inArgs = ["-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", rawMix];
const LIM = "alimiter=limit=0.89:attack=4:release=60:level=false";
const NORM = "loudnorm=I=-14:TP=-1.2:LRA=14";
const stats = String(spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...inArgs, "-af", `${LIM},${NORM}:print_format=json`, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 }).stderr).match(/\{[\s\S]*?"target_offset"[\s\S]*?\}/);
const j = stats ? JSON.parse(stats[0]) : null;
const norm = j ? `${NORM}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true` : NORM;
run("ffmpeg", ["-y", "-v", "error", ...inArgs, "-af", `${LIM},${norm},aresample=${SR}`, "-c:a", "pcm_s16le", mixWav]);
console.log(`mix: ${j ? `${j.input_i} LUFS before mastering` : "mastered"}`);

/* ------------------------------------------------------------------ subtitles, chapters -------- */
/** Break a narration line into subtitle cards of at most ~84 characters, timed by their share of the text. */
function cards(sub) {
  const parts = [];
  let cur = "";
  for (const piece of sub.text.split(/(?<=[.!?:;,])\s+/)) {
    if (cur && (cur + " " + piece).length > 84) {
      parts.push(cur);
      cur = piece;
    } else cur = cur ? cur + " " + piece : piece;
  }
  if (cur) parts.push(cur);
  const chars = parts.reduce((s, p) => s + p.length, 0);
  let at = sub.from;
  return parts.map((p) => {
    const len = ((sub.to - sub.from) * p.length) / chars;
    const c = { from: at, to: at + len, text: p };
    at += len;
    return c;
  });
}
/** Two lines at most, split near the middle at a space. */
const wrap = (s) => {
  if (s.length <= 44) return s;
  const mid = s.length / 2;
  let best = -1;
  for (let i = 0; i < s.length; i++) if (s[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best < 0 ? s : s.slice(0, best) + "\n" + s.slice(best + 1);
};
const stamp = (x, sep) => {
  const ms = Math.round(x * 1000);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};
const all = subs.sort((a, b) => a.from - b.from).flatMap(cards);
const srt = path.join(OUT, `${name}.srt`);
writeFileSync(srt, all.map((c, i) => `${i + 1}\n${stamp(c.from, ",")} --> ${stamp(c.to, ",")}\n${wrap(c.text)}\n`).join("\n"));
writeFileSync(path.join(OUT, `${name}.vtt`), "WEBVTT\n\n" + all.map((c) => `${stamp(c.from, ".")} --> ${stamp(c.to, ".")}\n${wrap(c.text)}\n`).join("\n"));

const meta = path.join(work, "chapters.txt");
writeFileSync(
  meta,
  ";FFMETADATA1\ntitle=S1 Arena\n" +
    scenes.map((s) => `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(s.start * 1000)}\nEND=${Math.round((s.start + s.duration) * 1000)}\ntitle=${s.title}\n`).join(""),
);

/* ------------------------------------------------------------------ picture ------------------- */
const list = path.join(work, "scenes.txt");
writeFileSync(list, scenes.map((s) => `file '${s.video}'`).join("\n"));
const out = path.join(OUT, `${name}.mp4`);
const common = ["-map", "0:v", "-map", "1:a", "-map", "2:s", "-map_metadata", "3", "-map_chapters", "3", "-c:a", "aac", "-b:a", "192k", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng", "-metadata:s:a:0", "language=eng", "-movflags", "+faststart", "-t", total.toFixed(3)];
// -nostdin and an explicit -t rather than -shortest: with a sparse subtitle stream, -shortest leaves ffmpeg
// waiting at the end of the file forever.
const inputs = ["-nostdin", "-f", "concat", "-safe", "0", "-i", list, "-i", mixWav, "-i", srt, "-i", meta];
const color = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-pix_fmt", "yuv420p"];
console.log("encoding 1080p60…");
run("ffmpeg", ["-y", "-v", "error", ...inputs, "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-g", "120", ...color, ...common, out]);
if (!opt("no-720")) {
  console.log("encoding 720p30…");
  run("ffmpeg", ["-y", "-v", "error", ...inputs, "-vf", "fps=30,scale=1280:720:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-g", "60", ...color, ...common, path.join(OUT, `${name}-720p.mp4`)]);
}
writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify({ duration: total, scenes: scenes.map((s) => ({ id: s.id, title: s.title, start: +s.start.toFixed(2), duration: +s.duration.toFixed(2) })) }, null, 1));
console.log(`${out}  ${(total / 60).toFixed(2)} min`);
for (const s of scenes) console.log(`  ${stamp(s.start, ".").slice(3, 8)}  ${s.title}`);
