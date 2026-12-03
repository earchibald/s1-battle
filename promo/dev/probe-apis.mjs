// What do the configured ElevenLabs and Gemini keys give us? Prints capabilities only, never the keys.
import { loadEnv } from "../lib/env.mjs";

const env = loadEnv();
const el = env.ELEVENLABS_API_KEY;
const gm = env.GEMINI_API_KEY;

if (el) {
  const h = { "xi-api-key": el };
  const get = async (p) => {
    const r = await fetch("https://api.elevenlabs.io" + p, { headers: h });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const sub = await get("/v1/user/subscription");
  if (sub.status === 200) {
    const s = sub.body;
    console.log("elevenlabs tier:", s.tier, "| chars", s.character_count, "/", s.character_limit, "| status", s.status);
  } else console.log("elevenlabs subscription:", sub.status, JSON.stringify(sub.body).slice(0, 200));
  const models = await get("/v1/models");
  if (models.status === 200) console.log("elevenlabs models:", models.body.map((m) => `${m.model_id}${m.can_do_text_to_speech ? "" : "(no tts)"}`).join(", "));
  else console.log("elevenlabs models:", models.status, JSON.stringify(models.body).slice(0, 200));
  const voices = await get("/v2/voices?page_size=100");
  if (voices.status === 200) {
    for (const v of voices.body.voices) {
      const l = v.labels ?? {};
      console.log(`  voice ${v.voice_id} ${v.name} [${v.category}] ${[l.gender, l.age, l.accent, l.descriptive ?? l.description, l.use_case].filter(Boolean).join(", ")}`);
    }
  } else console.log("elevenlabs voices:", voices.status, JSON.stringify(voices.body).slice(0, 200));
} else console.log("no ELEVENLABS_API_KEY");

if (gm) {
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": gm } });
  const b = await r.json().catch(() => null);
  if (r.status === 200) {
    for (const m of b.models) console.log(`  gemini ${m.name.replace("models/", "")} :: ${(m.supportedGenerationMethods ?? []).join(",")}`);
  } else console.log("gemini models:", r.status, JSON.stringify(b).slice(0, 300));
} else console.log("no GEMINI_API_KEY");
