// Ask Gemini to listen to each processed take and say what it hears against the brief.
// usage: node scripts/works-sound/judge.mjs <out.json> [name,name,...]
// Reads GEMINI_API_KEY from the main checkout's .env (never printed). Sends only the audio and the sound brief.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
// The nearest .env walking up from the repository (a worktree finds the main checkout's).
let envPath = root;
while (!existsSync(join(envPath, ".env")) && dirname(envPath) !== envPath) envPath = dirname(envPath);
envPath = join(envPath, ".env");
const key = process.env.GEMINI_API_KEY ?? readFileSync(envPath, "utf8").match(/^GEMINI_API_KEY=(.*)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
if (!key) throw new Error("no GEMINI_API_KEY");
const [outPath, onlyList] = process.argv.slice(2);
const only = onlyList ? new Set(onlyList.split(",")) : null;
const wants = JSON.parse(readFileSync(join(here, "wants.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(root, "public/works/sound/manifest.json"), "utf8"));
const prev = existsSync(outPath) ? JSON.parse(readFileSync(outPath, "utf8")) : {};

async function pickModel() {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}&pageSize=200`);
  const j = await r.json();
  const ids = (j.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
  for (const pref of ["gemini-3.5-flash", "gemini-3-flash", "gemini-2.5-flash"]) {
    const hit = ids.find((id) => id === pref) ?? ids.find((id) => id.startsWith(pref) && !id.includes("lite") && !id.includes("image") && !id.includes("tts") && !id.includes("live"));
    if (hit) return hit;
  }
  return "gemini-2.5-flash";
}
const model = await pickModel();
console.error("model", model);

const out = { ...prev };
const jobs = [];
// RAW_DIR=<dir> judges the unprocessed takes in <dir>/<name>/*.mp3 instead of the published set.
const rawDir = process.env.RAW_DIR;
const { readdirSync } = await import("node:fs");
for (const w of wants) {
  if (only && !only.has(w.name)) continue;
  if (rawDir) { for (const f of readdirSync(join(rawDir, w.name)).filter((x) => x.endsWith(".mp3"))) jobs.push({ w, f: `${w.name}/${f}`, path: join(rawDir, w.name, f) }); }
  else for (const f of manifest[w.name]?.takes ?? []) jobs.push({ w, f, path: join(root, "public/works/sound", f) });
}
async function judge({ w, path }) {
  const b64 = readFileSync(path).toString("base64");
  const prompt = `You are checking a sound effect for a period industrial game (1950s mine and works offices). The brief was: "${w.prompt}". ` +
    `It should be dry, physical and realistic, with no music, no voices and nothing synthetic or game-like. ` +
    `Listen and answer as JSON only: {"heard": "what you actually hear, under 15 words", "match": 0-5 how well it fits the brief, ` +
    `"speech": true/false any voice or breath, "music": true/false any musical tone or melody, "synthetic": true/false sounds electronic or artificial, ` +
    `"problems": "clipping, noise, too quiet, cut off, or empty string"}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: "audio/mp3", data: b64 } }, { text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }),
    });
    if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 4000 * (attempt + 1))); continue; }
    const j = await r.json();
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    try { return JSON.parse(text); } catch { return { heard: text.slice(0, 120), match: -1 }; }
  }
  return { heard: "no answer", match: -1 };
}
let i = 0;
async function worker() {
  while (i < jobs.length) {
    const job = jobs[i++];
    out[job.f] = { name: job.w.name, ...(await judge(job)) };
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync(outPath, JSON.stringify(out, null, 1));
for (const [f, v] of Object.entries(out)) if (!only || only.has(v.name)) console.log(`${f}\t${v.match}\t${v.speech ? "SPEECH " : ""}${v.music ? "MUSIC " : ""}${v.synthetic ? "SYNTH " : ""}${v.heard}${v.problems ? ` | ${v.problems}` : ""}`);
