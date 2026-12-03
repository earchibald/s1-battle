// Voice audition: the same two lines in several voices, then a listening model ranks them.
//   node promo/dev/voices.mjs
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { tts, ask } from "../lib/gemini.mjs";
import { OUT } from "../lib/stage.mjs";

const dir = path.join(OUT, "voices");
mkdirSync(dir, { recursive: true });
const VOICES = (process.argv[2] ?? "Charon,Fenrir,Orus,Algenib,Alnilam,Puck,Iapetus,Sadaltager,Kore,Enceladus").split(",");
const STYLE = "upbeat, confident, clear diction, brisk";
const LINE = "Four robots. One arena. Every bot thinks for itself, choosing its target and its next move several times a second. Press G for the Garage: this is where you build the machine, and write the mind.";

const media = [];
await Promise.all(
  VOICES.map(async (voice) => {
    const file = path.join(dir, `${voice}.wav`);
    if (!existsSync(file)) {
      const a = await tts(LINE, { voice, style: STYLE });
      writeFileSync(file, a.data);
    }
  }),
);
for (const voice of VOICES) media.push({ mimeType: "audio/wav", data: readFileSync(path.join(dir, `${voice}.wav`)) });

const verdict = await ask(
  `You will hear ${VOICES.length} audio clips, in this order: ${VOICES.join(", ")}. Each is a different synthetic voice reading the same narration for a robot-combat video game trailer and tutorial video.
The script is: "${LINE}"
Judge each clip by listening. For each give: whether every word of the script is spoken correctly with nothing added ("exact": true/false), clarity (1-10), energy (1-10), naturalness (1-10), suitability as the single narrator for both an exciting trailer and a clear step-by-step tutorial (1-10), approximate duration in seconds, and a one-sentence note on anything wrong (artifacts, mispronounced words, odd pacing, shouting).
Then rank the top three and say which one you would pick and why. Answer as JSON: {"clips":[{"voice","clarity","energy","naturalness","suitability","seconds","note"}],"top3":[...],"pick":"...","why":"..."}`,
  { media, json: true },
);
writeFileSync(path.join(dir, "verdict.json"), verdict);
console.log(verdict);
