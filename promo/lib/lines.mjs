// Narration lines. A scene declares `narration = { id: "text" | { text, say, style, voice, take } }`:
//   text  — what the subtitle shows
//   say   — what the voice is given, when spelling it out helps ("S One Arena"); defaults to text
//   voice — ElevenLabs voice settings for this line ({ stability, style, speed }); defaults to the scene's
//   style — delivery tags for the Gemini narrator ("upbeat, brisk"); defaults to the scene's or the global style
//   take  — bump (1, 2, ...) to get a fresh reading of a line that came out wrong
// Line ids are global: prefix them with the scene's subject ("garage-budget").
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { OUT } from "./stage.mjs";

// Two narrators. ElevenLabs is the film's voice. The Gemini narrator (PROMO_VOICE=gemini) needs only the
// Gemini key, but each of its models allows 100 requests a day on this key's tier; `models` are tried in
// order as quotas run out. The lite model was checked by ear (promo/dev/voice-match.mjs): same narrator.
// The 3.1 and 2.5 flash models give a different voice under the same name and must not be mixed in.
const NARRATORS = {
  elevenlabs: { backend: "elevenlabs", voice: "Brian", model: "eleven_multilingual_v2", settings: { stability: 0.5, similarity_boost: 0.8, style: 0.25, speed: 1.04 } },
  gemini: { backend: "gemini", voice: "Fenrir", models: ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"] },
};
export const VOICE = { style: "upbeat, confident, clear diction, brisk", ...NARRATORS[process.env.PROMO_VOICE ?? "elevenlabs"] };

/** Spoken-form fixes applied to every line unless it sets `say` itself. */
const SAY = [
  [/\bS1 Arena\b/g, "S One Arena"],
  [/\bS1\b/g, "S One"],
  [/\bnpm\b/g, "N P M"],
  [/\bA\/B\b/g, "A B"],
  [/\bHUD\b/g, "hud"],
];

export function normalize(scene) {
  const out = {};
  for (const [id, v] of Object.entries(scene.narration ?? {})) {
    const o = typeof v === "string" ? { text: v } : { ...v };
    o.style ??= scene.style ?? VOICE.style;
    o.voice ??= scene.voice ?? null;
    o.say ??= SAY.reduce((s, [re, to]) => s.replace(re, to), o.text);
    out[id] = o;
  }
  return out;
}

// One manifest per scene, so scenes can be voiced independently (and concurrently).
const manifestPath = (sceneId) => path.join(OUT, "narration", `${sceneId}.json`);
export const readManifest = (sceneId) => (existsSync(manifestPath(sceneId)) ? JSON.parse(readFileSync(manifestPath(sceneId), "utf8")) : {});
export function writeManifest(sceneId, manifest) {
  mkdirSync(path.join(OUT, "narration"), { recursive: true });
  writeFileSync(manifestPath(sceneId), JSON.stringify(manifest, null, 1));
}

/** Durations for the stage: measured when the line has been voiced as written by the current narrator, otherwise estimated. */
export function narrationFor(scene) {
  const manifest = readManifest(scene.id);
  const out = {};
  for (const [id, line] of Object.entries(normalize(scene))) {
    const m = manifest[id];
    const fresh = m && m.say === line.say && (m.backend ?? "gemini") === VOICE.backend && (m.take ?? 0) === (line.take ?? 0);
    out[id] = { ...line, duration: fresh ? m.duration : line.say.split(/\s+/).length / 3.2 + 0.3, measured: !!fresh };
  }
  return out;
}
