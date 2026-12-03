// Contact sheets from a filmed take (or any video): node promo/dev/take-sheet.mjs <sceneId|file.mp4> [every=3] [cols=4] [rows=4]
// One frame every `every` seconds, each stamped with its time. Writes out/sheets/take-<name>-NN.jpg.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { OUT } from "../lib/stage.mjs";

const [what, every = 3, cols = 4, rows = 4] = process.argv.slice(2);
const file = existsSync(what) ? what : path.join(OUT, "scenes", `${what}.mp4`);
const name = path.basename(file, ".mp4");
const dir = path.join(OUT, "sheets");
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.startsWith(`take-${name}-`)) rmSync(path.join(dir, f));
// (This ffmpeg build has no drawtext, so times are printed instead of stamped: frames read left to right, top to bottom.)
const r = spawnSync(
  "ffmpeg",
  ["-y", "-nostdin", "-loglevel", "error", "-i", file, "-vf", `fps=1/${every},scale=640:-1,tile=${cols}x${rows}:padding=4:color=white`, "-q:v", "4", path.join(dir, `take-${name}-%02d.jpg`)],
  { encoding: "utf8" },
);
if (r.status !== 0) console.error(r.stderr);
const per = cols * rows;
readdirSync(dir)
  .filter((f) => f.startsWith(`take-${name}-`))
  .sort()
  .forEach((f, i) => console.log(path.join(dir, f), `:: ${(i * per * every + every / 2).toFixed(1)}s to ${((i + 1) * per * every - every / 2).toFixed(1)}s, one frame per ${every}s`));
