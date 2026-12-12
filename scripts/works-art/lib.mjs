// Shared pieces of the Works art pipeline: paths, the style file, prompt building and the Gemini image call.
// Node only. No key is ever printed or written anywhere.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "../..");
export const RAW_DIR = join(HERE, "raw");
export const PLATE_DIR = join(ROOT, "public/works/art");

export function loadStyle() {
  return JSON.parse(readFileSync(join(HERE, "style.json"), "utf8"));
}

/** GEMINI_API_KEY from the environment, else from the nearest .env walking up from the repository (worktrees included). */
export function loadKey(name = "GEMINI_API_KEY") {
  if (process.env[name]) return process.env[name];
  let dir = ROOT;
  for (let i = 0; i < 8; i++) {
    const f = join(dir, ".env");
    if (existsSync(f)) {
      for (const line of readFileSync(f, "utf8").split("\n")) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (m && m[1] === name) return m[2].replace(/^["']|["']$/g, "");
      }
    }
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  throw new Error(`${name} not found in the environment or any .env above ${ROOT}`);
}

/** The full prompt for one spec item: common preamble, the kind's preamble, the view, then the subject and notes. */
export function buildPrompt(style, item) {
  const kind = style.kinds[item.kind];
  if (!kind) throw new Error(`unknown kind "${item.kind}" for ${item.id}`);
  const parts = [style.common, kind.prompt];
  if (item.view && style.views[item.view]) parts.push(style.views[item.view]);
  if (item.kind === "texture" && item.tile === false) parts.push("This one need not tile.");
  parts.push(`Subject: ${item.subject.trim()}`);
  if (item.notes) parts.push(item.notes.trim());
  return parts.join("\n\n");
}

export function aspectFor(style, item) {
  return item.aspect ?? style.kinds[item.kind]?.aspect ?? "1:1";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One image from the Gemini image API. Retries rate limits and server errors with backoff (honouring the
 * server's retry delay when it gives one) and retries a reply that carries no image.
 * Returns { buf, mime, usage, ms, model, attempts }.
 */
export async function generateImage({ prompt, model, aspect = "1:1", imageSize = "1K", key, maxAttempts = 7, log = () => {} }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const imageConfig = { aspectRatio: aspect };
  if (imageSize && !/2\.5-flash-image/.test(model)) imageConfig.imageSize = imageSize;
  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseModalities: ["IMAGE"], imageConfig },
  };
  const t0 = Date.now();
  let lastErr = "";
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180_000),
      });
    } catch (e) {
      lastErr = `network: ${e.message}`;
      await sleep(backoff(attempt));
      continue;
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    if (res.status === 429 || res.status >= 500) {
      const hinted = retryDelayMs(json);
      const wait = Math.max(hinted ?? 0, backoff(attempt));
      lastErr = `${res.status} ${json?.error?.message?.slice(0, 160) ?? text.slice(0, 160)}`;
      log(`  ${res.status} from ${model}, waiting ${(wait / 1000).toFixed(1)}s (attempt ${attempt})`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      throw new Error(`${res.status} ${json?.error?.message ?? text.slice(0, 300)}`);
    }
    const parts = json?.candidates?.[0]?.content?.parts ?? [];
    const img = parts.find((p) => p.inlineData?.data);
    if (!img) {
      const why = json?.candidates?.[0]?.finishReason ?? json?.promptFeedback?.blockReason ?? "no image part";
      lastErr = `no image (${why})`;
      log(`  ${model} returned no image (${why}), retrying`);
      await sleep(backoff(attempt) / 2);
      continue;
    }
    return {
      buf: Buffer.from(img.inlineData.data, "base64"),
      mime: img.inlineData.mimeType,
      usage: json.usageMetadata ?? null,
      ms: Date.now() - t0,
      model,
      attempts: attempt,
    };
  }
  throw new Error(`gave up after ${maxAttempts} attempts: ${lastErr}`);
}

function backoff(attempt) {
  return Math.min(60_000, 2000 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 1000);
}

function retryDelayMs(json) {
  const d = json?.error?.details?.find?.((x) => x.retryDelay)?.retryDelay;
  if (!d) return null;
  const s = parseFloat(String(d));
  return Number.isFinite(s) ? s * 1000 : null;
}

/** Run fn over items with at most n in flight. */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}
