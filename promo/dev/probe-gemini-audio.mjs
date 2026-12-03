// Tries Gemini speech and music once each and reports what comes back (format, length).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tts, music } from "../lib/gemini.mjs";
import { OUT } from "../lib/stage.mjs";

const dir = path.join(OUT, "probe");
mkdirSync(dir, { recursive: true });
const what = process.argv[2] ?? "tts";
if (what === "tts") {
  for (const model of ["gemini-3.8-flash-tts", "gemini-2.5-pro-preview-tts"]) {
    try {
      const a = await tts("Four robots. One arena. Every decision made in a tenth of a second.", { voice: "Charon", model, style: "Read this as a confident, energetic robot-combat arena announcer:" });
      writeFileSync(path.join(dir, `tts-${model}.raw`), a.data);
      console.log(model, a.mime, a.data.length, "bytes");
    } catch (e) {
      console.log(model, "FAILED", e.message);
    }
  }
} else {
  for (const model of ["lyria-3.5", "lyria-3-pro-preview"]) {
    try {
      const a = await music("Instrumental only, no vocals. Driving industrial synthwave for a robot combat arena trailer: punchy four-on-the-floor kick, distorted bass, metallic percussion, heroic synth lead, 128 BPM, builds to a big finish.", { model });
      writeFileSync(path.join(dir, `music-${model}.bin`), a.data);
      console.log(model, a.mime, a.data.length, "bytes", a.text.slice(0, 200));
    } catch (e) {
      console.log(model, "FAILED", e.message);
    }
  }
}
