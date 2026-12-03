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

const words = (s) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);
/** Share of the script's words that appear, in order, in what was heard; and how many words were added. */
function overlap(script, heard) {
  const a = words(script);
  const b = words(heard);
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return { score: dp[a.length][b.length] / Math.max(1, a.length), extra: Math.max(0, b.length - a.length) };
}

async function voice(id, line, prev) {
  // `take` on a line forces a fresh reading when one came out wrong.
  const hash = createHash("sha1").update(JSON.stringify([VOICE.backend, VOICE.model, VOICE.voice, line.style, line.say, line.take ?? 0])).digest("hex").slice(0, 16);
  const raw = path.join(cache, `${hash}.wav`);
  const out = path.join(dir, `${id}.wav`);
  let made = false;
  if (!existsSync(raw)) {
    const a = await tts(line.say, { voice: VOICE.voice, style: line.style, model: VOICE.model });
    writeFileSync(raw, a.data);
    made = true;
  }
  if (made || !existsSync(out) || prev?.hash !== hash) master(raw, out);
  let heard = prev?.hash === hash ? prev.heard : undefined;
  if (heard === undefined || recheck) heard = (await ask("Transcribe this audio exactly, word for word. Output only the transcript.", { media: [{ mimeType: "audio/wav", data: readFileSync(raw) }] })).trim();
  const o = overlap(line.say, heard);
  return { text: line.text, say: line.say, style: line.style, take: line.take ?? 0, hash, duration: seconds(out), heard, score: +o.score.toFixed(3), extra: o.extra, file: path.relative(OUT, out) };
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
      const flag = m.score < 0.92 || m.extra > 2;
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
console.log(`${jobs.length} lines voiced (${bad} to check), ${total.toFixed(0)}s of narration`);
