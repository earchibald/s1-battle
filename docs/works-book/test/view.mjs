// Opens the exported EPUB's own files in headless Chrome. An .xhtml file is parsed as XML there, so a
// chapter that is not well formed shows a parser error instead of a page: that is the strict test.
// Every spine file must parse, every picture must load and every clip must be playable. Then it takes
// screenshots of a few chapters, as they come and with a dark page behind them the way a night theme sets it.
//
//   PLAYWRIGHT_DIR=/folder/with/node_modules node docs/works-book/test/view.mjs [book.epub]
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), "x.js"));
const { chromium } = require("playwright-core");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = process.env.SHOTS ?? os.tmpdir();
const EPUB = path.resolve(process.argv[2] ?? path.join(ROOT, "build", "The-Works-design-book.epub"));
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "works-epub-open-"));
const unz = spawnSync("unzip", ["-q", EPUB, "-d", DIR], { encoding: "utf8" });
if (unz.status !== 0) { console.log(unz.stderr); process.exit(1); }
const OEBPS = path.join(DIR, "OEBPS");
const opf = fs.readFileSync(path.join(OEBPS, "package.opf"), "utf8");
const href = Object.fromEntries([...opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => href[m[1]]);
const files = [...spine, "nav.xhtml"];

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let failed = 0; const tally = { img: 0, video: 0, svg: 0, screens: 0 };
for (const f of files) {
  await page.goto(pathToFileURL(path.join(OEBPS, f)).href);
  const r = await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll("img")];
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((y) => { i.onload = i.onerror = y; }))));
    const vids = [...document.querySelectorAll("video")];
    const meta = await Promise.all(vids.map((v) => new Promise((y) => {
      if (v.readyState >= 1) return y(true);
      v.onloadedmetadata = () => y(true); v.onerror = () => y(false); setTimeout(() => y(v.readyState >= 1), 6000); v.load();
    })));
    return {
      type: document.contentType,
      parseError: document.getElementsByTagName("parsererror").length > 0,
      root: document.documentElement.namespaceURI,
      title: document.title,
      imgs: imgs.length, broken: imgs.filter((i) => !(i.naturalWidth > 0)).map((i) => i.getAttribute("src")),
      noAlt: imgs.filter((i) => !i.hasAttribute("alt")).length,
      screens: document.querySelectorAll("figure.screen img").length,
      vids: vids.length, deadVids: vids.filter((v, i) => !meta[i]).map((v) => v.querySelector("source")?.getAttribute("src")),
      posters: vids.filter((v) => !v.getAttribute("poster")).length,
      svgs: document.querySelectorAll("svg").length,
      unresolved: [...document.querySelectorAll("svg *")].filter((e) => [...e.attributes].some((a) => a.value.includes("var("))).length,
      pre: document.querySelectorAll("pre").length,
      fonts: [...document.fonts].filter((x) => x.status === "error").map((x) => x.family),
    };
  });
  const bad = [];
  if (r.type !== "application/xhtml+xml") bad.push("served as " + r.type);
  if (r.parseError) bad.push("XML parser error");
  if (r.root !== "http://www.w3.org/1999/xhtml") bad.push("root namespace " + r.root);
  if (!r.title) bad.push("no title");
  if (r.broken.length) bad.push("pictures that do not load: " + r.broken.join(", "));
  if (r.noAlt) bad.push(r.noAlt + " pictures without alt");
  if (r.deadVids.length) bad.push("clips that do not open: " + r.deadVids.join(", "));
  if (r.posters) bad.push(r.posters + " clips without a poster");
  if (r.unresolved) bad.push(r.unresolved + " SVG attributes still hold a CSS variable");
  if (r.pre) bad.push(r.pre + " pre blocks left in the chapter");
  if (r.fonts.length) bad.push("fonts that failed to load: " + r.fonts.join(", "));
  tally.img += r.imgs; tally.video += r.vids; tally.svg += r.svgs; tally.screens += r.screens;
  console.log(`${bad.length ? "FAIL" : "ok  "}  ${f.padEnd(28)} ${String(r.imgs).padStart(2)} pictures (${r.screens} screens)  ${r.vids} clips  ${r.svgs} inline SVG  "${r.title}"`);
  for (const b of bad) console.log("      - " + b);
  if (bad.length) failed++;
}

const find = (re) => spine.find((f) => re.test(f));
const NIGHT = "html,body{background:#000 !important;color:#e6e6e6 !important} a{color:#8ab4ff}";
async function shot(file, selector, name, opts = {}) {
  if (!file) return;
  await page.setViewportSize(opts.phone ? { width: 390, height: 844 } : { width: 820, height: 1180 });
  await page.goto(pathToFileURL(path.join(OEBPS, file)).href);
  if (opts.night) await page.addStyleTag({ content: NIGHT });
  if (selector) { const l = page.locator(selector).first(); if (await l.count()) await l.evaluate((e, block) => e.scrollIntoView({ block }), opts.block ?? "center"); }
  if (opts.play) console.log("   clip:", await page.evaluate(async () => { const v = document.querySelector("video"); v.muted = true; try { await v.play(); } catch (e) { return "would not play: " + e.message; } await new Promise((y) => setTimeout(y, 1600)); v.pause(); return `played to ${v.currentTime.toFixed(2)} s of ${v.duration} s at ${v.videoWidth}x${v.videoHeight}`; }));
  await page.waitForTimeout(500);
  const out = path.join(SHOTS, `r3-epub-open-${name}.png`);
  await page.screenshot({ path: out });
  console.log("   shot", out);
}
await shot(find(/-trade\./), "figure.screen", "screen-and-table");
await shot(find(/-trade\./), "figure.screen", "screen-and-table-night", { night: true });
await shot(find(/-trade\./), "figure.screen", "screen-phone", { phone: true });
await shot(find(/-trade\./), ".tbl", "table-phone-night", { phone: true, night: true });
await shot(find(/-lines\./), "video", "clip", { play: true });
await shot(find(/-deep\./), "video", "clip-night", { night: true });
await shot(find(/-screens\./), ".mock", "wireframe");
await shot(find(/-screens\./), ".mock", "wireframe-night", { night: true });
await shot(find(/-deep\./), ".tbl", "tags-night", { night: true });
await shot(find(/-glossary\./), ".gl-entry", "glossary", { block: "start" });
await shot(find(/-glossary\./), ".gl-entry", "glossary-night", { night: true, block: "start" });
await shot(find(/-page\./), "a.gl", "terms-phone", { phone: true });
await shot("cover.xhtml", null, "cover");
await shot("nav.xhtml", null, "contents");
await browser.close();
if (errors.length) { console.log("console errors:\n  " + [...new Set(errors)].join("\n  ")); failed++; }
console.log(`${files.length} files opened as XML: ${tally.img} pictures (${tally.screens} of them screen mock-ups), ${tally.video} clips, ${tally.svg} inline wireframes.`);
console.log(failed ? "FAILED" : "All of them parse, and every picture and clip loads.");
console.log("unzipped at", DIR);
process.exit(failed ? 1 : 0);
