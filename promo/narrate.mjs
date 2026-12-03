// Voices every narration line in the scenes: text -> speech -> trimmed, loudness-matched 48 kHz WAV, and
// checks each take by transcribing it back. Takes are cached by (voice, style, words), so re-running only
// voices what changed.
//   node promo/narrate.mjs [sceneId...]        --check re-transcribes everything
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OUT } from "./lib/stage.mjs";
import { tts, ask } from "./lib/gemini.mjs";
import { tts as eleven } from "./lib/eleven.mjs";
import { VOICE, normalize, readManifest, writeManifest } from "./lib/lines.mjs";
import { SCENES } from "./scenes/index.mjs";

const dir = path.join(OUT, "narration");
const cache = path.join(dir, "takes");
mkdirSync(cache, { recursive: true });
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--"));
const recheck = args.includes("--check");

function ffmpeg(a) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", ...a], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("ffmpeg failed: " + (r.stderr ?? "").slice(-400));
  return r.stderr ?? "";
}
const seconds = (file) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout.trim());

const TRIM = "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.10,areverse";
const NORM = "loudnorm=I=-17:TP=-1.5:LRA=11";

/** Trim silence at both ends and match loudness (two-pass, linear) so every line sits at the same level. */
function master(raw, out) {
  const stats = ffmpeg(["-i", raw, "-af", `${TRIM},${NORM}:print_format=json`, "-f", "null", "-"]).match(/\{[\s\S]*?"target_offset"[\s\S]*?\}/);
  let norm = NORM;
  if (stats) {
    const j = JSON.parse(stats[0]);
    norm = `${NORM}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
  }
  ffmpeg(["-y", "-i", raw, "-af", `${TRIM},${norm},aresample=48000`, "-ac", "1", "-c:a", "pcm_s16le", out]);
}

// Compare on letters and digits only, with number words folded to digits, so "Thirty" vs "30" and
// "kill-saw" vs "killsaw" count as the same thing.
const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000 };
const squash = (s) =>
  s
    .replace(/<[^>]*>/g, " ") // pause tags are not spoken
    .toLowerCase()
    .replace(/[a-z]+/g, (w) => (w in NUM ? String(NUM[w]) : w))
    .replace(/[^a-z0-9]+/g, "");
/** Share of the script's characters that appear, in order, in what was heard; and how much was added (in words, roughly). */
function overlap(script, heard) {
  const a = squash(script);
  const b = squash(heard);
  let prev = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Uint16Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return { score: prev[b.length] / Math.max(1, a.length), extra: Math.max(0, Math.round((b.length - a.length) / 5)) };
}

const spent = new Set(); // models whose daily quota ran out during this run
let made = 0; // speech requests actually sent
let characters = 0; // ElevenLabs characters billed
const passes = (m) => m.score >= 0.92 && m.extra <= 2;
const ATTEMPTS = 4;

/**
 * Voice one line. The speech model occasionally adds words or reads its delivery tags aloud, so every reading
 * is transcribed and compared with the script; a reading that does not match is thrown away and the line is
 * read again (up to ATTEMPTS). `take` on a line forces a fresh reading of one that passed but sounds wrong.
 */
const sha = (parts) => createHash("sha1").update(JSON.stringify(parts)).digest("hex").slice(0, 16);

/** One reading from ElevenLabs: the take's cache hash. Delivery comes from voice settings (scene or line `voice`). */
async function readEleven(line, attempt) {
  const settings = { ...VOICE.settings, ...(line.voice ?? {}) };
  const hash = sha(["elevenlabs", VOICE.model, VOICE.voice, settings, line.say, line.take ?? 0, attempt]);
  const file = path.join(cache, `${hash}.mp3`);
  if (!existsSync(file)) {
    const a = await eleven(line.say, { voice: VOICE.voice, model: VOICE.model, settings });
    writeFileSync(file, a.data);
    made++;
    characters += a.cost;
  }
  return { hash, raw: file, mime: "audio/mpeg" };
}

/** One reading from Gemini: reuse this attempt from any model, otherwise voice it on the first model with quota left. */
async function readGemini(line, attempt) {
  const key = (model) => sha(["gemini", model, VOICE.voice, line.style, line.say, line.take ?? 0, attempt]);
  // (First readings made before retries existed were keyed without the attempt number.)
  const legacy = (model) => sha(["gemini", model, VOICE.voice, line.style, line.say, line.take ?? 0]);
  const known = [...VOICE.models.map(key), ...(attempt === 0 ? VOICE.models.map(legacy) : [])];
  let hash = known.find((h) => existsSync(path.join(cache, `${h}.wav`)));
  while (!hash) {
    const model = VOICE.models.find((m) => !spent.has(m));
    if (!model) throw new Error("every speech model's daily quota is spent");
    try {
      const a = await tts(line.say, { voice: VOICE.voice, style: line.style, model });
      hash = key(model);
      writeFileSync(path.join(cache, `${hash}.wav`), a.data);
      made++;
    } catch (e) {
      if (!e.daily) throw e;
      spent.add(model);
      console.log(`      (${model}: daily quota spent, moving on)`);
    }
  }
  return { hash, raw: path.join(cache, `${hash}.wav`), mime: "audio/wav" };
}

async function voice(id, line, prev) {
  const out = path.join(dir, `${id}.wav`);
  let best = null;
  for (let attempt = 0; attempt < (VOICE.backend === "elevenlabs" ? 2 : ATTEMPTS); attempt++) {
    const { hash, raw, mime } = VOICE.backend === "elevenlabs" ? await readEleven(line, attempt) : await readGemini(line, attempt);
    const txt = path.join(cache, `${hash}.txt`);
    let heard = existsSync(txt) && !recheck ? readFileSync(txt, "utf8") : null;
    if (heard === null) {
      heard = (await ask("Transcribe this audio exactly, word for word. Output only the transcript.", { media: [{ mimeType: mime, data: readFileSync(raw) }] })).trim();
      writeFileSync(txt, heard);
    }
    const o = overlap(line.say, heard);
    const m = { hash, raw, heard, score: +o.score.toFixed(3), extra: o.extra, attempt };
    if (!best || m.score - m.extra * 0.05 > best.score - best.extra * 0.05) best = m;
    if (passes(m)) break;
  }
  if (!existsSync(out) || prev?.hash !== best.hash) master(best.raw, out);
  return { backend: VOICE.backend, text: line.text, say: line.say, style: line.style, take: line.take ?? 0, hash: best.hash, attempt: best.attempt, duration: seconds(out), heard: best.heard, score: best.score, extra: best.extra, file: path.relative(OUT, out) };
}

const manifests = {};
const jobs = [];
for (const scene of SCENES) {
  if (only.length && !only.some((o) => scene.id === o || scene.id.startsWith(o))) continue;
  // Start from what is on disk but keep only lines the scene still has.
  const disk = readManifest(scene.id);
  manifests[scene.id] = {};
  for (const [id, line] of Object.entries(normalize(scene))) jobs.push({ id, line, scene: scene.id, prev: disk[id] });
}
let next = 0;
let bad = 0;
async function worker() {
  while (next < jobs.length) {
    const job = jobs[next++];
    try {
      const m = await voice(job.id, job.line, job.prev);
      manifests[job.scene][job.id] = m;
      const flag = !passes(m);
      if (flag) bad++;
      console.log(`${flag ? "CHECK" : "ok   "} ${job.id.padEnd(16)} ${m.duration.toFixed(1)}s  match ${(m.score * 100).toFixed(0)}%${flag ? `\n      script: ${m.say}\n      heard:  ${m.heard}` : ""}`);
    } catch (e) {
      bad++;
      console.log(`FAIL  ${job.id}: ${e.message.slice(0, 300)}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
let total = 0;
for (const [sceneId, manifest] of Object.entries(manifests)) {
  writeManifest(sceneId, manifest);
  total += Object.values(manifest).reduce((s, m) => s + m.duration, 0);
}
console.log(`${jobs.length} lines (${bad} to check), ${total.toFixed(0)}s of narration, ${made} speech requests sent${characters ? ` (${characters} characters)` : ""}, narrator: ${VOICE.backend} ${VOICE.voice}`);
