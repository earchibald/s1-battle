// Download takes listed as "name<TAB>session/generation<TAB>signature" lines (the short signed media URL's parts).
// usage: node scripts/works-sound/fetch-tsv.mjs <rawDir> <list.tsv> [workspace] [expires]
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [rawDir, list, ws = "5e08c0e7e537447a88147130e48716f6", exp = "1797062400"] = process.argv.slice(2);
let got = 0, had = 0, bad = 0;
for (const line of readFileSync(list, "utf8").split("\n")) {
  if (!line.trim()) continue;
  const [name, path, sig] = line.split("\t");
  const gen = path.split("/")[1];
  const out = join(rawDir, name, `${gen}.mp3`);
  if (existsSync(out)) { had++; continue; }
  const url = `https://elevenlabsusercontent.com/database/workspace/${ws}/content_generation/${path}/content.mp3?Expires=${exp}&KeyName=assets-cdn-key-1&Signature=${encodeURIComponent(sig).replace(/%3D/g, "=")}`;
  const r = await fetch(url);
  if (!r.ok) { console.log("failed", name, gen, r.status); bad++; continue; }
  mkdirSync(join(rawDir, name), { recursive: true });
  writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  got++;
}
console.log(JSON.stringify({ got, had, bad }));
