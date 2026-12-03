// Contact sheets from review stills: node promo/dev/sheet.mjs <sceneId> [cols=2] [rows=3]
// Writes out/sheets/<sceneId>-NN.jpg, each a grid of consecutive stills (labelled by file order).
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OUT } from "../lib/stage.mjs";

const [id, cols = 2, rows = 3] = process.argv.slice(2);
const shots = readdirSync(path.join(OUT, "shots")).filter((f) => f.startsWith(id + "-")).sort();
const dir = path.join(OUT, "sheets");
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.startsWith(id + "-")) rmSync(path.join(dir, f));
const per = cols * rows;
for (let i = 0, n = 1; i < shots.length; i += per, n++) {
  const group = shots.slice(i, i + per);
  const list = path.join(dir, `${id}-list.txt`);
  writeFileSync(list, group.map((f) => `file '${path.join(OUT, "shots", f)}'\nduration 1`).join("\n"));
  const out = path.join(dir, `${id}-${String(n).padStart(2, "0")}.jpg`);
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-vf", `scale=800:-1,tile=${cols}x${rows}:padding=6:color=white`, "-frames:v", "1", "-q:v", "3", out], { encoding: "utf8" });
  if (r.status !== 0) console.error(r.stderr);
  else console.log(out, "::", group.map((f) => f.replace(id + "-", "").replace(".jpg", "")).join("  "));
  rmSync(list);
}
