// One tiny speech request per TTS model, printing the full error if it is refused (which quota, retry delay).
import { loadEnv } from "../lib/env.mjs";

const key = loadEnv().GEMINI_API_KEY;
for (const model of process.argv.slice(2).length ? process.argv.slice(2) : ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"]) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: "[upbeat] Ready." }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Fenrir" } } } } }),
  });
  if (res.ok) {
    console.log(model, "OK");
    continue;
  }
  const j = await res.json().catch(() => ({}));
  const e = j.error ?? {};
  console.log(model, res.status, (e.message ?? "").replace(/\s+/g, " ").slice(0, 500));
  for (const d of e.details ?? []) {
    if (d.violations) for (const v of d.violations) console.log("   quota:", v.quotaMetric, v.quotaId, "limit", v.quotaValue, JSON.stringify(v.quotaDimensions ?? {}));
    if (d.retryDelay) console.log("   retry after:", d.retryDelay);
  }
}
