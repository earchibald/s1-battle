// The film, in running order: every scene file in this folder, sorted by name (01-…, 02-…).
// Files starting with "_" are helpers shared between scenes, not scenes.
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter((f) => /^\d.*\.mjs$/.test(f)).sort();

export const SCENES = [];
for (const f of files) {
  const scene = (await import(pathToFileURL(path.join(dir, f)).href)).default;
  if (!scene?.id || typeof scene.run !== "function") throw new Error(`${f}: a scene must default-export { id, title, narration, run }`);
  SCENES.push(scene);
}
