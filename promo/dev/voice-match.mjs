// Does the narrator sound the same on other speech models? Voices one already-voiced line on each candidate
// model and has a listening model compare them with the reference take.
//   node promo/dev/voice-match.mjs
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { tts, ask } from "../lib/gemini.mjs";
import { OUT } from "../lib/stage.mjs";
import { VOICE } from "../lib/lines.mjs";

const dir = path.join(OUT, "voices");
mkdirSync(dir, { recursive: true });
const TEXT = "Up top are the match clock and the hazard timers. On the right, the ticker calls the action as it happens.";
const reference = path.join(OUT, "narration", "arena-top.wav"); // gemini-3.8-flash-tts
const MODELS = ["gemini-3.8-flash-lite-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"];

const media = [{ mimeType: "audio/wav", data: readFileSync(reference) }];
const ok = [];
for (const model of MODELS) {
  const file = path.join(dir, `match-${model}.wav`);
  try {
    if (!existsSync(file)) {
      const a = await tts(TEXT, { voice: VOICE.voice, style: VOICE.style, model });
      // Older models return bare 24 kHz PCM; give it a WAV header.
      let data = a.data;
      if (data.subarray(0, 4).toString() !== "RIFF") {
        const h = Buffer.alloc(44);
        h.write("RIFF", 0);
        h.writeUInt32LE(36 + data.length, 4);
        h.write("WAVEfmt ", 8);
        h.writeUInt32LE(16, 16);
        h.writeUInt16LE(1, 20);
        h.writeUInt16LE(1, 22);
        h.writeUInt32LE(24000, 24);
        h.writeUInt32LE(48000, 28);
        h.writeUInt16LE(2, 32);
        h.writeUInt16LE(16, 34);
        h.write("data", 36);
        h.writeUInt32LE(data.length, 40);
        data = Buffer.concat([h, data]);
      }
      writeFileSync(file, data);
    }
    media.push({ mimeType: "audio/wav", data: readFileSync(file) });
    ok.push(model);
  } catch (e) {
    console.log(model, "FAILED", e.message.slice(0, 160));
  }
}
const verdict = await ask(
  `You will hear ${ok.length + 1} audio clips of the same sentence. Clip 1 is the REFERENCE narrator. Clips 2..${ok.length + 1} come from: ${ok.join(", ")} (in that order).
The script is: "${TEXT}"
For each of clips 2 onward, judge by listening: does it sound like the SAME speaker as the reference (same voice identity, pitch, timbre)? Give similarity 1-10, whether a listener would notice a change of narrator if this clip followed the reference in one video ("noticeable": true/false), differences in pace, energy or audio quality, whether every word of the script is spoken with nothing added ("exact"), and duration in seconds.
Answer as JSON: {"reference_seconds": n, "clips": [{"model","similarity","noticeable","exact","seconds","differences"}], "best_match": "model"}`,
  { media, json: true },
);
console.log(verdict);
