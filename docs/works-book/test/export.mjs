// Proves the export: serves docs/works-book from a small local server, opens the built book in headless
// Chrome, presses the button under each condition the page can meet, and checks every EPUB that comes out
// with check_epub.py. Writes build/The-Works-design-book.epub from the plain run. Then checks the glossary:
// a build with test/glossary-fixture.md proves the linker's rules, the hover card on mouse, keyboard and
// touch, the routing to an entry and Back, and the glossary chapter and pop-up note markup in the EPUB.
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
// A third build whose glossary is the small fixture in test/, so the linker and the card meet known cases.
const fixtureBuild = run("python3", [path.join(ROOT, "src", "build.py"), "--blobs", path.join(TMP, "none.json"), "--out", path.join(TMP, "fixture.html"),
  "--glossary", path.join(ROOT, "test", "glossary-fixture.md"), "--glossary-report", path.join(TMP, "fixture-report.txt")]);
console.log(fixtureBuild.out.split("\n").filter((l) => !/removed tags/.test(l)).join("\n"));
if (!plainBuild.ok || !blobBuild.ok || !fixtureBuild.ok) process.exit(1);
const PARTS_N = (fs.readFileSync(path.join(ROOT, "build", "works-book-local.html"), "utf8").match(/<section class="part"/g) ?? []).length;
const PARTS_RE = new RegExp(` ${PARTS_N} parts\\.$`);

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let file;
  if (url === "/_t/blobs.html") file = path.join(TMP, "blobs.html");
  else if (url === "/_t/fixture.html") file = path.join(TMP, "fixture.html");  else if (url.startsWith("/_blob/")) file = blobFile[url.slice(7)];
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
  { name: "plain page, no window.claude", via: "link", keep: path.join(ROOT, "build", "The-Works-design-book.epub"), status: PARTS_RE, shots: true, glossary: true },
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
  { name: "one clip cannot be fetched", block: /clip-whistle\.mp4/, via: "link", status: /Left out, could not be fetched: clip-whistle\.mp4/ },
  { name: "media behind /_blob/ addresses", page: "/_t/blobs.html", via: "link", status: PARTS_RE, sameAsPlain: true },
  { name: "the fixture glossary, as pop-up notes", page: "/_t/fixture.html", via: "link", status: PARTS_RE, glossary: true, fixture: true },
];

// The glossary inside an exported EPUB: the chapter is in the spine, the nav and the landmarks; every term
// is a noteref to an entry that exists in it; the entries carry the types chosen; nothing of the page's
// card, filter or script came along.
async function checkGlossaryEpub(page, file, fixture) {
  const dir = fs.mkdtempSync(path.join(TMP, "gl-"));
  if (!run("unzip", ["-q", file, "-d", dir]).ok) return ["could not unzip"];
  const O = path.join(dir, "OEBPS");
  const opf = fs.readFileSync(path.join(O, "package.opf"), "utf8");
  const xhtml = Object.fromEntries(fs.readdirSync(O).filter((f) => f.endsWith(".xhtml")).map((f) => [f, fs.readFileSync(path.join(O, f), "utf8")]));
  return page.evaluate(({ opf, xhtml, fixture }) => {
    const bad = [];
    const EP = "http://www.idpf.org/2007/ops";
    const type = (n) => n.getAttributeNS(EP, "type") || "";
    const docs = {};
    for (const [f, s] of Object.entries(xhtml)) {
      const d = new DOMParser().parseFromString(s, "application/xhtml+xml");
      if (d.getElementsByTagName("parsererror").length) bad.push(f + " does not parse"); else docs[f] = d;
    }
    const gfile = Object.keys(docs).find((f) => /-glossary\.xhtml$/.test(f));
    if (!gfile) return ["no glossary chapter"];
    const id = (opf.match(new RegExp(`<item id="([^"]+)" href="${gfile}"`)) || [])[1];
    const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1]);
    if (!id || !spine.includes(id)) bad.push("the glossary chapter is not in the spine");
    if (spine[spine.length - 1] !== id) bad.push("the glossary is not the last chapter");
    const nav = docs["nav.xhtml"];
    if (![...nav.querySelectorAll("#toc a")].some((a) => a.getAttribute("href") === gfile)) bad.push("the glossary is not in the contents");
    if (![...nav.querySelectorAll("#landmarks a")].some((a) => a.getAttribute("href") === gfile && type(a) === "glossary")) bad.push("no glossary landmark");
    const g = docs[gfile];
    if (type(g.body) !== "backmatter") bad.push("glossary body epub:type is " + type(g.body));
    const sec = g.querySelector("section.part");
    if (!sec || type(sec) !== "glossary" || sec.getAttribute("role") !== "doc-glossary") bad.push("the glossary section lacks epub:type glossary or role doc-glossary");
    const notes = [...g.querySelectorAll(".gl-note")];
    const ids = new Set(notes.map((n) => n.id));
    for (const n of notes) {
      if (n.localName !== "div" || type(n) !== "footnote") bad.push(`entry ${n.id} is not a div with epub:type footnote`);
      const dfn = n.querySelector("dfn");
      if (!dfn || type(dfn) !== "glossterm") bad.push(`entry ${n.id} has no dfn of type glossterm`);
      const def = n.querySelector(".gl-def");
      if (!def || type(def) !== "glossdef") bad.push(`entry ${n.id} has no glossdef`);
    }
    let links = 0;
    for (const [f, d] of Object.entries(docs)) {
      for (const a of d.querySelectorAll("a.gl")) {
        links++;
        const [target, frag] = (a.getAttribute("href") || "").split("#");
        if (target !== gfile || !ids.has(frag)) bad.push(`${f}: a term links to ${a.getAttribute("href")}, which is not an entry`);
        if (type(a) !== "noteref") bad.push(`${f}: a term without epub:type noteref`);
        if (a.getAttribute("role") !== "doc-glossref") bad.push(`${f}: a term without role doc-glossref`);
        for (const k of ["aria-describedby", "data-g", "data-manual"]) if (a.hasAttribute(k)) bad.push(`${f}: a term still carries ${k}`);
      }
      if (d.querySelector(".gl-card,.gl-filter,[data-page-only],script,input")) bad.push(`${f}: the page's card, filter or script leaked into the book`);
      if (d.querySelector("h1 a.gl,h2 a.gl,h3 a.gl,code a.gl,figcaption a.gl,svg a.gl")) bad.push(`${f}: a term was linked inside a heading, code, caption or svg`);
    }
    if (fixture) {
      if (notes.length !== 6) bad.push(`expected the fixture's 6 entries, found ${notes.length}`);
      if (links < 50) bad.push(`only ${links} terms linked in the book`);
      const own = g.querySelector("#g-charge");
      if (own && own.querySelector('a.gl[href$="#g-charge"]')) bad.push("the entry for charge links to itself");
      if (bad.length > 40) bad.splice(40, bad.length, "and more");
    }
    if (bad.length > 40) bad.splice(40);
    return bad.length ? bad : [];
  }, { opf, xhtml, fixture });
}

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
    if (s.glossary) for (const p of await checkGlossaryEpub(page, file, s.fixture)) problems.push("glossary in the EPUB: " + p);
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
// ---------------------------------------------------------------- the glossary in the page
// Each check opens the fixture build afresh and reports like a scenario above.
const FIX = BASE + "/_t/fixture.html";
const glossChecks = [];
const check = (name, fn, opts = {}) => glossChecks.push({ name, fn, opts });
const cardState = (page) => page.evaluate(() => {
  const c = document.getElementById("gl-card");
  if (!c || c.hidden) return null;
  const r = c.getBoundingClientRect();
  return { head: c.querySelector(".gl-card-head").textContent, def: c.querySelector(".gl-card-def").textContent.trim(), go: c.querySelector(".gl-card-go").getAttribute("href"),
    left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: document.documentElement.clientWidth, anim: getComputedStyle(c).animationName, links: c.querySelectorAll(".gl-card-def a").length };
});

check("the linker: first in each section, longest form, case, manual links, never in code, screens or headings", async (page, problems) => {
  const raw = fs.readFileSync(path.join(TMP, "fixture.html"), "utf8");
  if (!raw.includes('Tom &amp; Jerry\'s "<a class="gl" href="#g-whistle" data-g="g-whistle">whistles</a>", and a &lt;<a class="gl" href="#g-charge" data-g="g-charge">charge</a>&gt; in angle brackets.'))
    problems.push("entities around a linked term were not kept as written");
  const r = await page.evaluate(() => {
    const out = [];
    const G = document.getElementById("glossary");
    const gl = (root, id) => [...root.querySelectorAll(`a.gl[data-g="${id}"]`)];
    const lede = G.querySelector(".lede");
    if (gl(lede, "g-charge").length !== 1) out.push(`the lede has ${gl(lede, "g-charge").length} links for charge, not 1`);
    const p = G.querySelector("#the-charge-and-the-whistle").nextElementSibling;
    if (gl(p, "g-charge").length !== 1) out.push("the second charge in a section was linked too");
    const co = gl(p, "g-the-company");
    if (co.length !== 1 || co[0].textContent !== "Company") out.push("=Company did not link Company exactly once");
    if (/company of residents/.test(p.innerHTML) === false || /<a[^>]*>company<\/a>/.test(p.innerHTML)) out.push("lower-case company was linked");
    const held = gl(p, "g-held-line");
    if (held.length !== 1 || held[0].textContent !== "held line") out.push("the longer form held line did not win over line");
    if (gl(p, "g-line").length !== 1 || gl(p, "g-line")[0].textContent !== "line") out.push("the line after held line was not linked to line");
    const dk = gl(p, "g-docket");
    if (dk.length !== 1 || dk[0].textContent !== "the docket") out.push("[[the docket|docket]] did not link to the match: - entry");
    if (!/nothing here is shown as plain text/.test(p.textContent) || p.querySelector('a.gl[href="#g-no-such-entry"]')) out.push("an unknown [[target]] did not fall back to plain text");
    const head = G.querySelector("#in-a-heading-charge");
    const sec = []; for (let n = head.nextElementSibling; n && n.tagName !== "H3"; n = n.nextElementSibling) sec.push(n);
    if (head.querySelector("a.gl")) out.push("a term inside a heading was linked");
    if (sec.some((n) => n.querySelector("code a.gl, pre a.gl, .mock a.gl, a a.gl") || (n.matches("pre,[data-nogloss]") && n.querySelector("a.gl")))) out.push("a term in code, a screen, a mock or a data-nogloss block was linked");
    if (!sec.some((n) => n.querySelector('a[href="#page"]') && !n.querySelector("a.gl"))) out.push("the existing link was disturbed");
    if (!sec.some((n) => n.querySelector('a.gl[data-g="g-whistle"]'))) out.push("the paragraph after the screen did not link whistle");
    // entries: each its own section, linking others and never itself
    const def = (id) => document.getElementById(id + "-def");
    if (!def("g-charge") || gl(def("g-charge"), "g-charge").length || gl(def("g-charge"), "g-whistle").length !== 1) out.push("the definition of charge does not link whistle once and itself never");
    if (!def("g-whistle") || gl(def("g-whistle"), "g-charge")[0]?.textContent !== "charges") out.push("the default plural charges was not linked from whistle's definition");
    if (document.querySelector("dfn a.gl")) out.push("a headword was linked");
    if (document.getElementById("g-broken")) out.push("the unterminated entry was built");
    if (document.querySelectorAll(".gl-entry").length !== 6) out.push("expected 6 entries");
    if (!document.querySelector('#g-charge ~ .gl-used a[href="#page"], .gl-entry[data-entry="g-charge"] .gl-used a[href="#page"]')) out.push("the entry has no Used in line pointing at the Overview");
    // across the whole book: at most one automatic link per entry per section, none in forbidden places
    let dup = 0, forbidden = 0;
    for (const part of document.querySelectorAll("section.part")) {
      let seen = new Set();
      for (const n of part.querySelectorAll("h3, .gl-entry, a.gl:not([data-manual])")) {
        if (n.matches("h3, .gl-entry")) { seen = new Set(); continue; }
        const e = n.closest(".gl-entry");
        const key = (e ? e.dataset.entry + ":" : "") + n.dataset.g;
        if (seen.has(key)) dup++; seen.add(key);
      }
    }
    forbidden = document.querySelectorAll("h1 a.gl, h2 a.gl, h3 a.gl, h4 a.gl, code a.gl, pre a.gl, svg a.gl, figcaption a.gl, th a.gl, button a.gl, a a.gl").length;
    if (dup) out.push(dup + " terms linked twice in one section");
    if (forbidden) out.push(forbidden + " terms linked inside a heading, code, screen, svg, caption, table head, button or link");
    if (document.querySelectorAll("#page a.gl").length < 3) out.push("the Overview has fewer than 3 linked terms");
    return out;
  });
  problems.push(...r);
});

check("hover opens the card after a pause, it can be moved onto, and closes on leaving", async (page, problems) => {
  await page.goto(FIX + "#page"); await page.waitForTimeout(300);
  const term = page.locator('#page a.gl[data-g="g-whistle"]').first();
  await term.scrollIntoViewIfNeeded();
  await term.hover();
  await page.waitForTimeout(60);
  if (await cardState(page)) problems.push("the card opened before the pause");
  await page.waitForTimeout(300);
  const c = await cardState(page);
  if (!c) { problems.push("hover did not open the card"); return; }
  if (c.head !== "whistle" || !/three a day/.test(c.def) || c.go !== "#g-whistle") problems.push("the card shows " + JSON.stringify(c));
  if (c.links !== 1) problems.push("the card's definition lost its own link");
  await page.screenshot({ path: path.join(SHOTS, "r3-glosslink-card-light.png") });
  const box = await page.locator("#gl-card").boundingBox();
  await page.mouse.move(box.x + 20, box.y + 10, { steps: 4 });
  await page.waitForTimeout(400);
  if (!(await cardState(page))) problems.push("the card closed when the pointer moved onto it");
  await page.mouse.move(5, 5, { steps: 3 });
  await page.waitForTimeout(500);
  if (await cardState(page)) problems.push("the card stayed open after the pointer left");
  await page.emulateMedia({ colorScheme: "dark" });
  await term.hover(); await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, "r3-glosslink-card-dark.png") });
  await page.waitForTimeout(1300);
  await page.mouse.wheel(0, 400); await page.waitForTimeout(400);
  if (await cardState(page)) problems.push("the card stayed open after the page scrolled 400 px");
  const colours = await term.evaluate((a) => ({ a: getComputedStyle(a).color, p: getComputedStyle(a.parentElement).color }));
  if (colours.a !== colours.p) problems.push(`a term is coloured ${colours.a} in text coloured ${colours.p}`);
});

check("keyboard focus opens the card, the link is described by the definition, Escape closes", async (page, problems) => {
  await page.goto(FIX + "#page"); await page.waitForTimeout(300);
  await page.evaluate(() => { const a = document.querySelector('#page a.gl[data-g="g-charge"]'); a.scrollIntoView({ block: "center", behavior: "instant" }); a.focus(); });
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
  await page.waitForTimeout(100);
  const c = await cardState(page);
  if (!c || c.head !== "charge") problems.push("focus from the keyboard did not open the card for charge");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  if (outline === "none") problems.push("a focused term shows no outline");
  const handle = await page.evaluateHandle(() => document.activeElement);
  const ax = await page.accessibility.snapshot({ root: handle, interestingOnly: false });
  if (!ax || !/refills at every whistle/.test(ax.description ?? "")) problems.push("the accessible description is " + JSON.stringify(ax && ax.description));
  await page.keyboard.press("Escape"); await page.waitForTimeout(100);
  if (await cardState(page)) problems.push("Escape did not close the card");
  if (!(await page.evaluate(() => document.activeElement && document.activeElement.matches("a.gl")))) problems.push("Escape moved the focus off the term");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); await page.waitForTimeout(100);
  const r = await cardState(page);
  if (r && r.anim !== "none") problems.push("the card animates under reduced motion");
});

check("a click goes to the entry in the Glossary part, and Back returns to the same place", async (page, problems) => {
  await page.goto(FIX + "#page"); await page.waitForTimeout(300);
  const term = page.locator('#page a.gl[data-g="g-the-company"]').nth(0);
  await term.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(200);
  const y0 = await page.evaluate(() => window.scrollY);
  await term.click();
  await page.waitForTimeout(900);
  const at = await page.evaluate(() => ({ hash: location.hash, shown: [...document.querySelectorAll("section.part")].filter((p) => !p.hidden).map((p) => p.id), flash: !!document.querySelector(".gl-entry.gl-flash"),
    top: document.getElementById("g-the-company").getBoundingClientRect().top, vh: innerHeight }));
  if (at.hash !== "#g-the-company" || at.shown.join() !== "glossary") problems.push("after the click: " + JSON.stringify(at));
  if (!(at.top >= 0 && at.top < at.vh / 2)) problems.push("the entry is not near the top of the view: " + at.top);
  if (!at.flash) problems.push("the entry was not marked");
  await page.screenshot({ path: path.join(SHOTS, "r3-glosslink-entry.png") });
  await page.goBack(); await page.waitForTimeout(600);
  const back = await page.evaluate(() => ({ hash: location.hash, shown: [...document.querySelectorAll("section.part")].filter((p) => !p.hidden).map((p) => p.id), y: window.scrollY }));
  if (back.hash !== "#page" || back.shown.join() !== "page") problems.push("Back went to " + JSON.stringify(back));
  if (Math.abs(back.y - y0) > 3) problems.push(`Back returned to scroll ${back.y}, not ${y0}`);
  await page.goForward(); await page.waitForTimeout(600);
  if ((await page.evaluate(() => location.hash)) !== "#g-the-company") problems.push("Forward did not return to the entry");
  await page.locator(".gl-btn").first().scrollIntoViewIfNeeded();
  await page.click(".gl-btn"); await page.waitForTimeout(300);
  if ((await page.evaluate(() => [...document.querySelectorAll("section.part")].filter((p) => !p.hidden).map((p) => p.id).join())) !== "glossary") problems.push("the header's Glossary control did not open the Glossary");
});

check("the filter narrows the entries as you type", async (page, problems) => {
  await page.goto(FIX + "#glossary"); await page.waitForTimeout(300);
  await page.fill("#gl-filter-input", "docket");
  const r = await page.evaluate(() => ({ shown: [...document.querySelectorAll(".gl-entry")].filter((e) => !e.hidden).map((e) => e.dataset.entry), count: document.querySelector(".gl-count").textContent }));
  if (r.shown.join() !== "g-docket" || r.count !== "1 of 6 entries") problems.push("the filter left " + JSON.stringify(r));
  await page.fill("#gl-filter-input", "");
  if ((await page.locator(".gl-entry:visible").count()) !== 6) problems.push("clearing the filter did not bring every entry back");
  await page.screenshot({ path: path.join(SHOTS, "r3-glosslink-glossary.png"), fullPage: false });
  await page.emulateMedia({ media: "print" });
  const deco = await page.evaluate(() => getComputedStyle(document.querySelector("a.gl")).textDecorationLine);
  if (deco !== "none") problems.push("in print a term is still underlined: " + deco);
});

check("at 390 px on a touch screen: a first tap shows the card inside the screen, its link goes on", async (page, problems) => {
  await page.goto(FIX + "#page"); await page.waitForTimeout(300);
  const terms = page.locator("#page a.gl");
  // the term furthest to the right in its line, so the card has to be pulled back into the screen
  const idx = await terms.evaluateAll((as) => { let b = 0, x = -1; as.slice(0, 40).forEach((a, i) => { const r = a.getBoundingClientRect(); if (r.right > x) { x = r.right; b = i; } }); return b; });
  const term = terms.nth(idx);
  await term.evaluate((a) => a.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(200);
  const id = await term.getAttribute("data-g");
  await term.tap(); await page.waitForTimeout(250);
  const c = await cardState(page);
  if (!c) { problems.push("a first tap did not open the card"); return; }
  if ((await page.evaluate(() => location.hash)) !== "#page") problems.push("a first tap navigated");
  if (c.vw !== 390) problems.push(`the page is laid out ${c.vw} px wide on a 390 px phone`);
  if (c.left < 0 || c.right > c.vw || c.right - c.left > c.vw - 30) problems.push(`the card runs from ${c.left} to ${c.right} in a ${c.vw} px screen`);
  await page.screenshot({ path: path.join(SHOTS, "r3-glosslink-phone-card.png") });
  await page.tap("body", { position: { x: 5, y: 300 } }); await page.waitForTimeout(150);
  if (await cardState(page)) problems.push("a tap elsewhere did not close the card");
  await term.tap(); await page.waitForTimeout(250);
  await page.tap("#gl-card .gl-card-go"); await page.waitForTimeout(800);
  if ((await page.evaluate(() => location.hash)) !== "#" + id) problems.push("the card's Glossary link did not go to the entry");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 0) problems.push(`the page scrolls sideways by ${overflow} px`);
  await page.screenshot({ path: path.join(SHOTS, "r3-glosslink-phone-entry.png") });
}, { phone: true });

for (const g of glossChecks) {
  const problems = [];
  const ctx = await browser.newContext(g.opts.phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(FIX + "#glossary"); await page.waitForTimeout(300);
  try { await g.fn(page, problems); } catch (e) { problems.push("threw: " + e.message.split("\n")[0]); }
  if (errors.length) problems.push("page errors: " + errors.join(" | "));
  console.log(`${problems.length ? "FAIL" : "ok  "}  glossary: ${g.name}`);
  for (const p of problems) console.log("      - " + p);
  if (problems.length) failed++;
  await ctx.close();
}
const total = scenarios.length + glossChecks.length;

await browser.close();
server.close();
console.log(failed ? `${failed} of ${total} scenarios failed` : `all ${total} scenarios pass; EPUB written to ${path.join(ROOT, "build", "The-Works-design-book.epub")}`);
console.log("other copies are in", TMP);
process.exit(failed ? 1 : 0);
