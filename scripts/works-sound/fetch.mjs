// Download completed ElevenLabs generations from saved creative_get_flow_run_status results.
// usage: node scripts/works-sound/fetch.mjs <rawDir> <status.json>...
// Each generation's prompt is matched to a name in wants.json; files land at <rawDir>/<name>/<generationId>.mp3.
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const wants = JSON.parse(readFileSync(join(here, "wants.json"), "utf8"));
const byPrompt = new Map(wants.map((w) => [w.prompt, w.name]));
const [rawDir, ...files] = process.argv.slice(2);
let got = 0, had = 0, pending = 0, failed = 0, unknown = 0;
for (const f of files) {
  let j = JSON.parse(readFileSync(f, "utf8"));
  if (Array.isArray(j)) j = JSON.parse(j[0].text); // tool-result wrapper
  const media = new Map((j.media ?? []).map((m) => [m.generation_id, m.url]));
  for (const g of j.generations ?? []) {
    if (g.status !== "completed") { if (g.status === "failed") failed++; else pending++; continue; }
    const name = byPrompt.get(g.prompt);
    if (!name) { unknown++; console.log("unknown prompt:", g.prompt.slice(0, 60)); continue; }
    const url = media.get(g.id) ?? g.thumbnail_url ?? g.content_url;
    const out = join(rawDir, name, `${g.id}.mp3`);
    if (existsSync(out)) { had++; continue; }
    mkdirSync(dirname(out), { recursive: true });
    const r = await fetch(url);
    if (!r.ok) { console.log("fetch failed", name, r.status); failed++; continue; }
    writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    got++;
  }
}
console.log(JSON.stringify({ got, had, pending, failed, unknown }));
