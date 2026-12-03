// ElevenLabs text-to-speech. The key in .env only needs the text-to-speech permission.
import { loadEnv } from "./env.mjs";

const key = () => {
  const k = loadEnv().ELEVENLABS_API_KEY;
  if (!k) throw new Error("ELEVENLABS_API_KEY is not set in .env");
  return k;
};

/** Premade voices that suit a narrator, by name. Any voice id works in VOICE.voice as well. */
export const VOICES = {
  Brian: "nPczCjzI2devNBz1zQrb",
  George: "JBFqnCBsd6RMkjVDRZzb",
  Adam: "pNInz6obpgDQGcFmaJgB",
  Callum: "N2lVS1w4EtoT3dr4eOWO",
  Liam: "TX3LPaxmHKxFdv7VOQHJ",
  Daniel: "onwK4e9ZLuTAKqWW03F9",
  Bill: "pqHfZKP75CvOlQylNhV4",
  Eric: "cjVigY5qzO86Huf0OWal",
};

/** Speech for one line. Returns { mime, data } (MP3). Throws with .quota = true when the account is out of characters. */
export async function tts(text, { voice = "Brian", model = "eleven_multilingual_v2", settings = {} } = {}) {
  const id = VOICES[voice] ?? voice;
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key(), "content-type": "application/json" },
      body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true, ...settings } }),
    });
    if (res.ok) return { mime: "audio/mpeg", data: Buffer.from(await res.arrayBuffer()), cost: Number(res.headers.get("character-cost") ?? text.length) };
    const body = await res.text();
    lastErr = new Error(`elevenlabs ${voice}: HTTP ${res.status} ${body.slice(0, 300)}`);
    lastErr.quota = /quota_exceeded/.test(body);
    if (lastErr.quota || ![429, 500, 502, 503].includes(res.status)) throw lastErr;
    await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
  }
  throw lastErr;
}
