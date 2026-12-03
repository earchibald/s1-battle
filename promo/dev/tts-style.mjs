// How should style direction be given to the TTS model so it is performed, not spoken? Tries several
// request shapes and transcribes each result.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generate, ask } from "../lib/gemini.mjs";
import { OUT } from "../lib/stage.mjs";

const dir = path.join(OUT, "voices");
mkdirSync(dir, { recursive: true });
const TEXT = "Press G for the Garage. This is where you build the machine, and write the mind.";
const STYLE = "Speak as an upbeat, confident video-game trailer narrator with clear diction and a brisk pace.";
const model = process.argv[2] ?? "gemini-3.8-flash-tts";
const speech = { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Fenrir" } } } };
const variants = {
  plain: { contents: [{ parts: [{ text: TEXT }] }], generationConfig: speech },
  system: { systemInstruction: { parts: [{ text: STYLE }] }, contents: [{ parts: [{ text: TEXT }] }], generationConfig: speech },
  sayColon: { contents: [{ parts: [{ text: `Say in an upbeat, confident trailer-narrator voice: ${TEXT}` }] }], generationConfig: speech },
  preamble: { contents: [{ parts: [{ text: `${STYLE}\n\n${TEXT}` }] }], generationConfig: speech },
  tagged: { contents: [{ parts: [{ text: `[upbeat, confident, brisk] ${TEXT}` }] }], generationConfig: speech },
  transcript: { contents: [{ parts: [{ text: `# AUDIO PROFILE: a video-game trailer narrator\n## DIRECTOR'S NOTES\nStyle: upbeat, confident, clear diction, brisk pace.\n## TRANSCRIPT\n${TEXT}` }] }], generationConfig: speech },
};
for (const [name, body] of Object.entries(variants)) {
  try {
    const json = await generate(model, body, { retries: 1 });
    const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
    if (!part) throw new Error("no audio: " + JSON.stringify(json).slice(0, 200));
    let data = Buffer.from(part.inlineData.data, "base64");
    const mime = part.inlineData.mimeType;
    const isWav = data.subarray(0, 4).toString() === "RIFF";
    const seconds = (isWav ? data.length - 44 : data.length) / 48000;
    writeFileSync(path.join(dir, `style-${name}.${isWav ? "wav" : "raw"}`), data);
    let heard = "(not transcribed: raw pcm)";
    if (isWav) heard = await ask("Transcribe this audio exactly, word for word. Output only the transcript.", { media: [{ mimeType: "audio/wav", data }] });
    console.log(`${name.padEnd(10)} ${seconds.toFixed(1)}s ${mime} :: ${heard.trim()}`);
  } catch (e) {
    console.log(`${name.padEnd(10)} FAILED ${e.message.slice(0, 200)}`);
  }
}
