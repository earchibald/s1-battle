// An outside pair of eyes and ears: a model watches a small proxy of a cut and reports on the sound mix,
// narration against picture, and anything that looks wrong. Whoever builds the film may not be able to listen.
//   node promo/review.mjs out/s1-arena-film.mp4 [--from=120 --to=240] [--model=gemini-pro-latest] [--focus="…"]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OUT, PROMO } from "./lib/stage.mjs";
import { ask, upload, removeUpload } from "./lib/gemini.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt = null) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : dflt;
};
const file = path.resolve(PROMO, args.find((a) => !a.startsWith("--")) ?? "out/s1-arena-film.mp4");
if (!existsSync(file)) throw new Error("no such file: " + file);
const from = Number(opt("from", 0));
const to = opt("to") ? Number(opt("to")) : null;
const model = opt("model", "gemini-pro-latest");
const dir = path.join(OUT, "review");
mkdirSync(dir, { recursive: true });
const tag = `${path.basename(file, ".mp4")}${from || to ? `-${from}-${to ?? "end"}` : ""}`;
const proxy = path.join(dir, `${tag}.mp4`);

// 720p at 15 fps with good audio: small to upload, and the model samples about a frame a second anyway.
const r = spawnSync("ffmpeg", ["-nostdin", "-y", "-v", "error", "-ss", String(from), ...(to ? ["-to", String(to)] : []), "-i", file, "-map", "0:v", "-map", "0:a", "-vf", "fps=15,scale=1280:720", "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-c:a", "aac", "-b:a", "160k", proxy], { encoding: "utf8" });
if (r.status !== 0) throw new Error(r.stderr);

const srt = file.replace(/\.mp4$/, ".srt");
const script = existsSync(srt) ? readFileSync(srt, "utf8") : "";
const prompt = `You are reviewing a cut of a narrated promotional and tutorial video for a robot-combat browser game, "S1 Arena", before release. Watch all of it and LISTEN to all of it. ${from || to ? `This excerpt starts ${from} seconds into the full film; give timestamps relative to the excerpt.` : ""}
The audio has three layers: a male narrator, music, and the game's own sound effects (motors, saws, impacts, crowd).
${script ? `The narration script with timings for the full film (SRT):\n${script.slice(0, 12000)}\n` : ""}
${opt("focus") ? `Pay particular attention to: ${opt("focus")}\n` : ""}
Report as JSON with these keys:
- "narration_intelligible": 1-10, can every word of the narrator be understood without effort?
- "voice_vs_music": "voice too quiet" | "balanced" | "music too quiet", plus "voice_vs_music_note": one sentence.
- "voice_vs_effects": "effects drown voice" | "balanced" | "effects inaudible", plus a one-sentence note.
- "music_fit": 1-10 with a one-sentence note on whether the music suits the picture and stays out of the way.
- "audio_problems": [{"at": "m:ss", "what": "..."}] clicks, cut-off words, abrupt music cuts, narration lines that overlap or collide, silence gaps longer than ~3 s, distortion, anything jarring. Empty if none.
- "narration_vs_picture": [{"at": "m:ss", "line": "first words of the line", "matches": true|false, "note": "what is on screen while it is said"}] for every narration line.
- "visual_problems": [{"at": "m:ss", "what": "..."}] overlays covering what they describe, unreadable text, a cursor that jumps, glitches, black frames mid-scene, dead air where nothing happens. Empty if none.
- "pacing": one or two sentences.
- "top_fixes": the three changes that would most improve this cut, most important first.
Be specific and critical; do not praise.`;

const up = await upload(proxy, "video/mp4");
try {
  const out = await ask(prompt, { media: [up], model, json: true });
  writeFileSync(path.join(dir, `${tag}.json`), out);
  console.log(out);
} finally {
  await removeUpload(up.name);
}
