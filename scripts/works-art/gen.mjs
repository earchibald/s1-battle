// Generate base art for The Works from a spec, then process it into plates.
//
//   node scripts/works-art/gen.mjs <spec.json> [--only id,id] [--force] [--model name] [--concurrency n] [--no-process]
//
// Raw model output: scripts/works-art/raw/<set>/<id>.png (+ <id>.json: the prompt, model, time and token use).
// Plates: public/works/art/<set>/<id>.webp and public/works/art/<set>/manifest.json (merged, one per set).
// An item whose raw file exists is not generated again unless --force; it is always re-processed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { RAW_DIR, aspectFor, buildPrompt, generateImage, loadKey, loadStyle, pool } from "./lib.mjs";
import { processItem, writeManifest } from "./process.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const valued = new Set(["--only", "--model", "--concurrency"]);
const specPath = args.find((a, i) => !a.startsWith("--") && !valued.has(args[i - 1]));
if (!specPath) {
  console.error("usage: node scripts/works-art/gen.mjs <spec.json> [--only id,id] [--force] [--model name] [--concurrency n] [--no-process]");
  process.exit(2);
}

const spec = JSON.parse(readFileSync(specPath, "utf8"));
const style = loadStyle();
const only = opt("--only") ? new Set(opt("--only").split(",").map((s) => s.trim())) : null;
const force = flag("--force");
const model = opt("--model") ?? style.model;
const concurrency = Number(opt("--concurrency") ?? style.concurrency ?? 3);

validate(spec);
const items = spec.items.filter((it) => !only || only.has(it.id));
if (only) for (const id of only) if (!spec.items.some((it) => it.id === id)) console.warn(`! --only ${id}: not in the spec`);
const rawDir = join(RAW_DIR, spec.set);
mkdirSync(rawDir, { recursive: true });

const todo = items.filter((it) => force || !existsSync(join(rawDir, `${it.id}.png`)));
console.log(`${spec.set}: ${items.length} items, ${todo.length} to generate with ${model}, ${concurrency} at a time`);

let key = null;
if (todo.length) key = loadKey();
const failures = [];
const t0 = Date.now();
await pool(todo, concurrency, async (item) => {
  const prompt = buildPrompt(style, item);
  try {
    // the chosen model first; the style file's fallbacks only if it gives up (not with an explicit --model)
    const chain = opt("--model") ? [model] : [model, ...(style.fallbackModels ?? [])];
    let r = null, lastErr = null;
    for (const m of chain) {
      try {
        r = await generateImage({
          prompt, model: m, key, aspect: aspectFor(style, item), imageSize: style.imageSize ?? "1K",
          log: (msg) => console.log(`${item.id}:${msg}`),
        });
        break;
      } catch (e) {
        lastErr = e;
        console.log(`  ${item.id}: ${m} failed (${e.message.slice(0, 120)})`);
      }
    }
    if (!r) throw lastErr;
    await sharp(r.buf).png().toFile(join(rawDir, `${item.id}.png`));
    writeFileSync(join(rawDir, `${item.id}.json`), JSON.stringify({
      id: item.id, set: spec.set, kind: item.kind, model: r.model, ms: r.ms, attempts: r.attempts,
      usage: r.usage, at: new Date().toISOString(), prompt,
    }, null, 1) + "\n");
    console.log(`  generated ${item.id} in ${(r.ms / 1000).toFixed(1)}s`);
  } catch (e) {
    failures.push(item.id);
    console.log(`  FAILED ${item.id}: ${e.message}`);
  }
});
if (todo.length) console.log(`generation took ${((Date.now() - t0) / 1000).toFixed(0)}s`);

if (!flag("--no-process")) {
  const entries = [];
  for (const item of items) {
    if (!existsSync(join(rawDir, `${item.id}.png`))) continue;
    try {
      const e = await processItem(spec.set, item, style);
      entries.push(e);
      console.log(`  plate ${spec.set}/${item.id} ${e.kind} ${e.w}x${e.h}`);
    } catch (err) {
      failures.push(item.id);
      console.log(`  PROCESS FAILED ${item.id}: ${err.message}`);
    }
  }
  const n = writeManifest(spec.set, entries);
  console.log(`manifest public/works/art/${spec.set}/manifest.json: ${n} items`);
}
if (failures.length) {
  console.log(`failed: ${failures.join(",")}  (rerun with --only ${failures.join(",")})`);
  process.exitCode = 1;
}

function validate(s) {
  if (!s || typeof s.set !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(s.set)) throw new Error("spec.set must be a lower-case name like \"deep\"");
  if (!Array.isArray(s.items)) throw new Error("spec.items must be an array");
  const seen = new Set();
  for (const it of s.items) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(it.id ?? "")) throw new Error(`bad id "${it.id}": lower-case letters, digits and hyphens`);
    if (seen.has(it.id)) throw new Error(`duplicate id ${it.id}`);
    seen.add(it.id);
    if (!["texture", "sprite", "backdrop"].includes(it.kind)) throw new Error(`${it.id}: kind must be texture, sprite or backdrop`);
    if (!it.subject) throw new Error(`${it.id}: subject is required`);
  }
}
