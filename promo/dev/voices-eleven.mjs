// ElevenLabs voice audition: one short line in several premade voices, ranked by a listening model.
//   node promo/dev/voices-eleven.mjs [Brian,George,…]
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { tts } from "../lib/eleven.mjs";
import { ask } from "../lib/gemini.mjs";
import { OUT } from "../lib/stage.mjs";

const dir = path.join(OUT, "voices");
mkdirSync(dir, { recursive: true });
const names = (process.argv[2] ?? "Brian,George,Adam,Callum,Liam,Daniel").split(",");
const LINE = "Four robots. One arena. Press G for the Garage: this is where you build the machine, and write the mind.";
const got = [];
let cost = 0;
for (const name of names) {
  const file = path.join(dir, `eleven-${name}.mp3`);
  try {
    if (!existsSync(file)) {
      const a = await tts(LINE, { voice: name });
      writeFileSync(file, a.data);
      cost += a.cost;
    }
    got.push(name);
  } catch (e) {
    console.log(name, "FAILED", e.message.slice(0, 200));
  }
}
console.log(`voiced ${got.join(", ")} (${cost} characters)`);
if (!got.length) process.exit(1); // nothing to judge (and a judge with nothing to hear makes a verdict up)
const media = got.map((n) => ({ mimeType: "audio/mpeg", data: readFileSync(path.join(dir, `eleven-${n}.mp3`)) }));
const fenrir = path.join(OUT, "narration", "arena-rules.wav");
if (existsSync(fenrir)) media.push({ mimeType: "audio/wav", data: readFileSync(fenrir) });
const verdict = await ask(
  `You will hear ${got.length} clips of the same line read by different synthetic voices, in this order: ${got.join(", ")}.${existsSync(fenrir) ? ` A final extra clip, "Current", is the narrator used so far (a different line).` : ""}
The line is: "${LINE}"
They are candidates for the single narrator of a video that is both an exciting trailer and a clear step-by-step tutorial for a robot-combat video game. Judge by listening. For each: "exact" (every word right, nothing added), clarity 1-10, energy 1-10, naturalness 1-10 (does it sound like a human voice actor), suitability 1-10, seconds, and a one-sentence note (accent, age, character, any flaw).
Then "top3", "pick" and "why". ${existsSync(fenrir) ? `Also "better_than_current": would your pick be a clear improvement over the "Current" narrator, about the same, or worse, and why.` : ""}
Answer as JSON.`,
  { media, json: true, model: "gemini-pro-latest" },
);
writeFileSync(path.join(dir, "eleven-verdict.json"), verdict);
console.log(verdict);
