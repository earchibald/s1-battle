// Is the ElevenLabs key usable at all? Tries the voices list and a five-character synthesis on each official host.
import { loadEnv } from "../lib/env.mjs";

const key = loadEnv().ELEVENLABS_API_KEY;
const hosts = ["api.elevenlabs.io", "api.us.elevenlabs.io", "api.eu.residency.elevenlabs.io", "api.in.residency.elevenlabs.io"];
for (const host of hosts) {
  try {
    const v = await fetch(`https://${host}/v1/voices`, { headers: { "xi-api-key": key } });
    const vb = await v.json().catch(() => ({}));
    const t = await fetch(`https://${host}/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text: "Fight.", model_id: "eleven_multilingual_v2" }),
    });
    const tb = t.ok ? `${(await t.arrayBuffer()).byteLength} bytes` : JSON.stringify(await t.json().catch(() => ({}))).slice(0, 160);
    console.log(host, "| voices", v.status, vb.detail?.status ?? `${vb.voices?.length ?? "?"} voices`, "| tts", t.status, tb);
  } catch (e) {
    console.log(host, "error", e.message);
  }
}
