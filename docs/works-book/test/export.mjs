// Proves the export: serves docs/works-book from a small local server, opens the built book in headless
// Chrome, presses the button under each condition the page can meet, and checks every EPUB that comes out
// with check_epub.py. Writes build/The-Works-design-book.epub from the plain run.
//
//   PLAYWRIGHT_DIR=/folder/with/node_modules node docs/works-book/test/export.mjs
//
// PLAYWRIGHT_DIR is a folder where playwright-core is installed (the repo does not carry it); CHROME is
// the browser to drive; SHOTS is where screenshots go (default: the system temp folder).
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), "x.js"));
const { chromium } = require("playwright-core");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = process.env.SHOTS ?? os.tmpdir();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "works-epub-"));
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", json: "application/json", png: "image/png", jpg: "image/jpeg", mp4: "video/mp4", woff2: "font/woff2", svg: "image/svg+xml", epub: "application/epub+zip" };

// A second build whose media sits behind /_blob/<id> addresses, the shape the published artifact uses.
const mediaFiles = [...fs.readdirSync(path.join(ROOT, "media")).filter((f) => /\.(png|jpg|mp4)$/.test(f)).map((f) => [f, path.join(ROOT, "media", f)]),
  ...fs.readdirSync(path.join(ROOT, "media", "fonts")).filter((f) => f.endsWith(".woff2")).map((f) => [f, path.join(ROOT, "media", "fonts", f)])];
const blobFile = {}; const blobs = {};
mediaFiles.forEach(([name, file], i) => { const id = "t" + String(1000 + i); blobs[name] = "/_blob/" + id; blobFile[id] = file; });
fs.writeFileSync(path.join(TMP, "blobs.json"), JSON.stringify(blobs, null, 1));
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8" }); return { ok: r.status === 0, out: (r.stdout + r.stderr).trim() }; };
// The plain build ignores blobs.json (which holds the published artifact's addresses) and leaves build/works-book.html alone.
const plainBuild = run("python3", [path.join(ROOT, "src", "build.py"), "--blobs", path.join(TMP, "none.json"), "--out", path.join(ROOT, "build", "works-book-local.html")]);
console.log(plainBuild.out);
const blobBuild = run("python3", [path.join(ROOT, "src", "build.py"), "--blobs", path.join(TMP, "blobs.json"), "--out", path.join(TMP, "blobs.html")]);
console.log(blobBuild.out);
if (!plainBuild.ok || !blobBuild.ok) process.exit(1);

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let file;
  if (url === "/_t/blobs.html") file = path.join(TMP, "blobs.html");
  else if (url.startsWith("/_blob/")) file = blobFile[url.slice(7)];
  else { file = path.join(ROOT, url); if (!file.startsWith(ROOT)) file = null; }
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
  // blob addresses carry no extension, as on the artifact; the type comes from the file behind them
  res.writeHead(200, { "content-type": TYPES[file.split(".").pop()] ?? "application/octet-stream", "content-length": fs.statSync(file).size });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}`;

// What stands in for claude.ai: window.claude.use("downloads") answering as downloads.d.ts describes.
function fakeClaude(mode) {
  window.__saves = []; window.__used = [];
  let calls = 0;
  const downloads = Object.freeze({
    save(req) {
      calls++;
      window.__saves.push({ keys: Object.keys(req).sort().join(","), filename: req.filename, isBlob: req.data instanceof Blob, size: req.data ? req.data.size : 0 });
      window.__lastBlob = req.data;
      const refuse = (code) => new Promise((_, no) => setTimeout(() => no({ code, message: "test: " + code }), 150));
      if (mode === "saved") return new Promise((yes) => setTimeout(() => yes({ status: "saved" }), 150));
      if (mode === "too_large_once") return calls === 1 ? refuse("too_large") : Promise.resolve({ status: "saved" });
      return refuse(mode);
    },
  });
  window.claude = {
    use(name) {
      window.__used.push(name);
      if (mode === "throws") return Promise.reject(new Error("test: use failed"));
      return new Promise((yes) => setTimeout(() => yes(mode === "null" || name !== "downloads" ? null : downloads), 400));
    },
  };
}

const NAME = /^The-Works-design-book-\d{4}-\d\d-\d\d\.epub$/;
const scenarios = [
  { name: "plain page, no window.claude", via: "link", keep: path.join(ROOT, "build", "The-Works-design-book.epub"), status: /^Saved The-Works-design-book-.*18 parts\.$/, shots: true },
  { name: "downloads capability, viewer accepts", claude: "saved", via: "capability", status: /^Saved / },
  { name: "downloads capability, viewer declines", claude: "declined", via: "none", status: /declined/, button: "shown" },
  { name: "capability resolves null", claude: "null", via: "link", status: /^Saved / },
  { name: "use() rejects", claude: "throws", via: "link", status: /^Saved / },
  { name: "a prompt is already open", claude: "rate_limited", via: "none", status: /already open/, button: "shown" },
  { name: "view cannot save", claude: "unavailable", via: "none", status: /cannot save files/, button: "hidden" },
  { name: "a code this page does not know", claude: "something_new", via: "none", status: /cannot save files/, button: "hidden" },
  { name: "epub not allowed in this view", claude: "extension_not_enabled", via: "none", status: /EPUB files cannot be saved/, button: "hidden" },
  { name: "too large, then a copy without the clips", claude: "too_large_once", via: "capability", presses: 2, status: /^Saved .*without the clips/, lean: true },
  { name: "the zip library cannot be fetched", block: /cdnjs\.cloudflare\.com/, via: "none", status: /^The export failed: the zip library could not be fetched\.$/, button: "shown" },
  { name: "one clip cannot be fetched", block: /whistle\.mp4/, via: "link", status: /Left out, could not be fetched: whistle\.mp4/ },
  { name: "media behind /_blob/ addresses", page: "/_t/blobs.html", via: "link", status: /^Saved .*18 parts\.$/, sameAsPlain: true },
];

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
let failed = 0; let plainEntries = null;
const entries = (file) => run("unzip", ["-Z1", file]).out.split("\n").sort().join("\n");

for (const s of scenarios) {
  const problems = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  if (s.claude) await ctx.addInitScript(fakeClaude, s.claude);
  const page = await ctx.newPage();
  const errors = []; const lost = []; const early = [];
  let pressed = false;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (!pressed && /cdnjs|jszip/i.test(r.url())) early.push(r.url()); });
  page.on("response", (r) => { if (r.status() >= 400) lost.push(`${r.status()} ${r.url()}`); });
  if (s.block) await page.route(s.block, (route) => route.abort());
  let download = null;
  page.on("download", (d) => { download = d; });
  await page.goto(BASE + (s.page ?? "/build/works-book-local.html") + "#lines");
  await page.waitForTimeout(900);
  if (early.length) problems.push("the zip library was requested before the press: " + early.join(", "));
  if (s.shots) await page.screenshot({ path: path.join(SHOTS, "r3-epub-page-before.png") });
  for (let i = 0; i < (s.presses ?? 1); i++) {
    pressed = true;
    await page.click("#epub-export");
    await page.waitForFunction(() => !document.getElementById("epub-export").disabled && /Saved|Not saved|failed|cannot/.test(document.getElementById("epub-status").textContent), null, { timeout: 90000 });
    if (i + 1 < (s.presses ?? 1)) console.log("   after press", i + 1, "->", await page.locator("#epub-status").innerText());
  }
  await page.waitForTimeout(600);
  const status = (await page.locator("#epub-status").innerText()).trim();
  if (!s.status.test(status)) problems.push("status line was: " + status);
  const hidden = await page.locator("#epub-export").isHidden();
  if (s.button === "hidden" && !hidden) problems.push("the button should have been taken away");
  if (s.button === "shown" && hidden) problems.push("the button should still be there");
  const saves = s.claude ? await page.evaluate(() => ({ saves: window.__saves, used: window.__used })) : null;
  let file = null;
  if (s.via === "link") {
    if (!download) problems.push("no download happened");
    else {
      if (!NAME.test(download.suggestedFilename())) problems.push("file name was " + download.suggestedFilename());
      file = s.keep ?? path.join(TMP, s.name.replace(/[^a-z0-9]+/gi, "-") + ".epub");
      await download.saveAs(file);
    }
    if (saves && saves.saves.length) problems.push("save() was called although the capability was absent");
  } else {
    if (download) problems.push("a plain download happened when none should have");
    if (s.claude) {
      if (!saves.used.includes("downloads")) problems.push('claude.use("downloads") was not called');
      const last = saves.saves[saves.saves.length - 1];
      if (!last) problems.push("save() was not called");
      else {
        if (last.keys !== "data,filename") problems.push("save() was given: " + last.keys);
        if (!NAME.test(last.filename)) problems.push("file name was " + last.filename);
        if (!last.isBlob || !(last.size > 100000)) problems.push("save() data was not a Blob of a sensible size");
      }
      if (saves.saves.length !== (s.presses ?? 1)) problems.push(`save() was called ${saves.saves.length} times`);
    }
    if (s.via === "capability") {
      const b64 = await page.evaluate(() => new Promise((yes) => { const r = new FileReader(); r.onload = () => yes(String(r.result).split(",")[1]); r.readAsDataURL(window.__lastBlob); }));
      file = path.join(TMP, s.name.replace(/[^a-z0-9]+/gi, "-") + ".epub");
      fs.writeFileSync(file, Buffer.from(b64, "base64"));
    }
  }
  let size = "";
  if (file) {
    const c = run("python3", [path.join(ROOT, "check_epub.py"), file]);
    size = `${(fs.statSync(file).size / 1048576).toFixed(2)} MB`;
    if (!c.ok) problems.push("check_epub.py: " + c.out.split("\n").slice(-8).join(" / "));
    const list = entries(file);
    if (s.keep) { plainEntries = list; console.log(c.out); }
    if (s.sameAsPlain && list !== plainEntries) problems.push("the files inside differ from the plain run's");
    if (s.lean && /\.mp4/.test(list)) problems.push("the copy without clips still holds a clip");
    if (s.block && /whistle/.test(String(s.block)) && /whistle\.mp4/.test(list)) problems.push("the missing clip is in the book");
  }
  const expected404 = s.block ? 1 : 0;
  if (lost.length > 0 && !s.block) problems.push("requests failed: " + lost.join(", "));
  if (errors.length) problems.push("page errors: " + errors.join(" | "));
  if (s.shots) {
    await page.locator(".export").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "r3-epub-page-after.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, "r3-epub-page-phone.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.locator("#lines figure.media").first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, "r3-epub-page-phone-dark.png") });
  }
  void expected404;
  console.log(`${problems.length ? "FAIL" : "ok  "}  ${s.name}  [${s.via}${size ? ", " + size : ""}]  "${status}"`);
  for (const p of problems) console.log("      - " + p);
  if (problems.length) failed++;
  await ctx.close();
}
await browser.close();
server.close();
console.log(failed ? `${failed} of ${scenarios.length} scenarios failed` : `all ${scenarios.length} scenarios pass; EPUB written to ${path.join(ROOT, "build", "The-Works-design-book.epub")}`);
console.log("other copies are in", TMP);
process.exit(failed ? 1 : 0);
