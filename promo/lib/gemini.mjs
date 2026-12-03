// Thin Gemini API helpers for the video build: speech, music, and a reviewer that can watch/listen.
import { readFileSync, statSync } from "node:fs";
import { loadEnv } from "./env.mjs";

const BASE = "https://generativelanguage.googleapis.com";
const key = () => {
  const k = loadEnv().GEMINI_API_KEY;
  if (!k) throw new Error("GEMINI_API_KEY is not set in .env");
  return k;
};

export async function generate(model, body, { retries = 4 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key(), "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const text = await res.text();
    lastErr = new Error(`${model}: HTTP ${res.status} ${text.slice(0, 400)}`);
    // A spent daily quota will not come back in the next minute: say so instead of backing off.
    lastErr.daily = res.status === 429 && /per_day|PerDay/.test(text);
    if (lastErr.daily || ![429, 500, 502, 503, 504].includes(res.status)) throw lastErr;
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
  throw lastErr;
}

/** All inline audio parts of a response, concatenated, with their mime type. */
function audioOf(json) {
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const chunks = parts.filter((p) => p.inlineData?.data).map((p) => ({ mime: p.inlineData.mimeType, data: Buffer.from(p.inlineData.data, "base64") }));
  if (!chunks.length) throw new Error("no audio in response: " + JSON.stringify(json).slice(0, 400));
  return { mime: chunks[0].mime, data: Buffer.concat(chunks.map((c) => c.data)), text: parts.filter((p) => p.text).map((p) => p.text).join("") };
}

/**
 * Speech for one line. Returns { mime, data } (a 24 kHz mono WAV from the 3.8 model).
 * `style` is a short list of delivery tags ("upbeat, confident, brisk"). It goes in square brackets before
 * the text, which this model performs; a prose instruction placed before the text is read out loud instead.
 */
export async function tts(text, { voice = "Fenrir", style = "", model = "gemini-3.8-flash-tts" } = {}) {
  const json = await generate(model, {
    contents: [{ parts: [{ text: style ? `[${style}] ${text}` : text }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
  });
  return audioOf(json);
}

/** Instrumental music from a prompt. */
export async function music(prompt, { model = "lyria-3.5" } = {}) {
  const json = await generate(model, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["AUDIO"] } }, { retries: 2 });
  return audioOf(json);
}

/** Upload a local file through the Files API and wait until it is ready. Returns { uri, mimeType }. */
export async function upload(file, mimeType) {
  const size = statSync(file).size;
  const start = await fetch(`${BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key(),
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(size),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "content-type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: "promo-review" } }),
  });
  const url = start.headers.get("x-goog-upload-url");
  if (!url) throw new Error("upload start failed: " + start.status + " " + (await start.text()).slice(0, 300));
  const done = await fetch(url, {
    method: "POST",
    headers: { "Content-Length": String(size), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: readFileSync(file),
  });
  let info = (await done.json()).file;
  while (info.state === "PROCESSING") {
    await new Promise((r) => setTimeout(r, 3000));
    info = await (await fetch(`${BASE}/v1beta/${info.name}`, { headers: { "x-goog-api-key": key() } })).json();
  }
  if (info.state !== "ACTIVE") throw new Error("upload not active: " + JSON.stringify(info).slice(0, 300));
  return { uri: info.uri, mimeType: info.mimeType, name: info.name };
}

export async function removeUpload(name) {
  await fetch(`${BASE}/v1beta/${name}`, { method: "DELETE", headers: { "x-goog-api-key": key() } }).catch(() => {});
}

/** Ask a model about media (inline for small files, by upload reference otherwise). */
export async function ask(prompt, { media = [], model = "gemini-3.8-flash", json = false } = {}) {
  const parts = media.map((m) => (m.uri ? { fileData: { fileUri: m.uri, mimeType: m.mimeType } } : { inlineData: { mimeType: m.mimeType, data: m.data.toString("base64") } }));
  parts.push({ text: prompt });
  const res = await generate(model, { contents: [{ parts }], generationConfig: json ? { responseMimeType: "application/json" } : {} });
  return (res.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
}
