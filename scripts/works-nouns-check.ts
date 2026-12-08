/**
 * The first hour's named things: how many distinct terms a newcomer meets in a first walk of The Works.
 *
 *   npx tsx scripts/works-nouns-check.ts [url] [--out <dir>]
 *
 * [url] is the folder that holds works.html (default the dev server, http://localhost:5273/). It must be on this
 * machine: the walk reads only the local page, and every request the page makes off this machine (the web fonts) is
 * refused, so nothing leaves it. --out keeps what was read (texts/*.txt, count.txt, count.json) in <dir>.
 *
 * The walk (keeper three's noun counter, moved here unchanged). A fresh town of 24 at 1280x900. The newcomer reads
 * every sheet of the letter of engagement, types a name on the dotted line and signs, reads the docket, posts the first
 * offer on the day sheet, sounds one whistle (key "w"), reads the Shift Report, then presses every tab of the
 * navigation once in order, and the house (#town/house) after the town. At each stop the visible text of the page
 * (strip and place) is taken with innerText, so closed folds are not read and no fold is opened.
 *
 * The count. A term of works-nouns-lexicon.txt (beside this file) is met when any of its variants appears as a whole
 * word, case-insensitive (a plural s/es allowed). Each term is counted once, at the first stop where it is met, in the
 * verdict's grouping. A term met only in the letter is counted under the docket (the letter is a sheet of it). Terms
 * marked "~" (members of a set) are also left out in a second column.
 *
 * The bar: the first hour's count with set members (the "all" column, 87 at the end of keeper three, from 224 before)
 * is at most CEILING. The dev server's hot-reload socket is answered and kept silent, so the walk reads the code as
 * loaded; a walk that reloads or fails to sign is thrown away and tried again, up to four times.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CEILING = 90;
const PLAYWRIGHT = process.env.WORKS_PLAYWRIGHT ?? "/Users/earchibald/.claude/jobs/6d2e61c2/tmp/pw/node_modules/playwright-core";
const CHROMES = [
  process.env.WORKS_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter((p): p is string => !!p);

const HERE = dirname(fileURLToPath(import.meta.url));
const LEXICON = join(HERE, "works-nouns-lexicon.txt");

/** The verdict's grouping. A stop's group is looked up by its place id; anything unknown goes under its tab label. */
const GROUP: Record<string, string> = { letter: "Letter of engagement", goals: "Strip and docket", report: "Shift Report", lines: "Yard", trade: "Trade", town: "Town and house", house: "Town and house", deep: "Deep", offices: "Offices", tote: "Tote", progress: "Tickets", knockon: "State of the Works" };

interface Stop { id: string; label: string; text: string }
interface Walk { signedAs: string; posted: boolean; stops: Stop[]; letter: string; errors: string[]; notes: string[]; refused: number; when: string }

function fail(msg: string, code = 2): never {
  console.error(msg);
  process.exit(code);
}

// ---------------------------------------------------------------------------------------------------------------
// Arguments

const args = process.argv.slice(2);
let outDir: string | null = null;
let url = "http://localhost:5273/";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--out") outDir = args[++i] ?? fail("--out needs a folder");
  else url = args[i]!;
}
const base = url.replace(/works\.html.*$/, "").replace(/\/?$/, "/");
let host: string;
try { host = new URL(base).hostname; } catch { fail(`not an address: ${url}`); }
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/;
if (!LOCAL.test(host)) fail(`the noun check reads only a server on this machine (localhost); ${base} is not one`);

// ---------------------------------------------------------------------------------------------------------------
// A browser

type Page = any;
function loadPlaywright(): any {
  const req = createRequire(import.meta.url);
  try {
    return req(PLAYWRIGHT);
  } catch {
    try { return req("playwright-core"); } catch { /* below */ }
    fail(`no playwright-core: looked in ${PLAYWRIGHT} (set WORKS_PLAYWRIGHT to its folder) and in the repository's node_modules`);
  }
}

async function launch(pw: any) {
  const exe = CHROMES.find((p) => existsSync(p));
  if (!exe) fail(`no browser to drive: looked for ${CHROMES.join(", ")} (set WORKS_CHROME to a Chrome or Chromium)`);
  try {
    return await pw.chromium.launch({ executablePath: exe, headless: true });
  } catch (e) {
    fail(`the browser at ${exe} would not start: ${(e as Error).message.split("\n")[0]}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The walk

async function capture(): Promise<Walk> {
  const pw = loadPlaywright();
  const browser = await launch(pw);
  const page: Page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let errors: string[] = [];
  let loads = 0;
  let refused = 0;
  page.on("pageerror", (e: Error) => errors.push(`pageerror: ${e.message}`));
  // A dev server that hot-reloads mid-walk reloads works.html?fresh=1, which is a new town: such a walk is thrown away.
  page.on("load", () => { loads++; });
  // Nothing leaves this machine: any request off it (the web fonts) is refused. Text is read, not drawn, so it is the same.
  await page.route(/.*/, (route: any) => {
    let h = "";
    try { h = new URL(route.request().url()).hostname; } catch { /* data: and the like */ }
    if (h && !LOCAL.test(h)) { refused++; return route.abort(); }
    return route.continue();
  });
  // So the dev server's hot reload cannot reach the page: its socket is answered here and then kept silent.
  await page.routeWebSocket(/.*/, (ws: any) => { ws.send(JSON.stringify({ type: "connected" })); ws.onMessage(() => {}); });

  const settle = (ms = 900) => page.waitForTimeout(ms);
  const visible = (): Promise<string> => page.evaluate(() => document.body.innerText);
  const press = async (re: RegExp) => {
    const b = page.locator("button:visible", { hasText: re }).first();
    if (!(await b.count())) return false;
    if (await b.isDisabled()) return false;
    await b.click();
    await settle(400);
    return true;
  };

  const notes: string[] = [];
  let walk: Walk | null = null;
  try {
    for (let attempt = 1; attempt <= 4 && !walk; attempt++) {
      errors = []; loads = 0;
      const w = await once();
      if (!w) notes.push(`attempt ${attempt}: the letter did not sign (the docket did not open)`);
      else if (loads > 1) notes.push(`attempt ${attempt}: the page reloaded ${loads - 1} time(s) during the walk (dev server hot reload)`);
      else walk = w;
      if (!walk && attempt < 4) await settle(5000);
    }
  } catch (e) {
    await browser.close();
    fail(`the walk failed at ${base}works.html: ${(e as Error).message.split("\n")[0]} (is the dev server running?)`);
  }
  await browser.close();
  if (!walk) fail(notes.join("\n"), 1);
  walk.notes = notes;
  walk.refused = refused;
  return walk;

  async function once(): Promise<Walk | null> {
    const stops: Stop[] = [];
    const save = async (id: string, label: string, text?: string) => { stops.push({ id, label, text: text ?? (await visible()) }); };
    await page.goto(`${base}works.html?fresh=1&people=24`);
    await settle(1500);

    // The letter: read every sheet, write a name on the dotted line, sign.
    let letter = "";
    for (let i = 0; i < 12; i++) {
      letter += (await page.locator("#place").innerText().catch(() => "")) + "\n----\n";
      if (!(await press(/^\W*Next sheet\W*$/i))) break;
    }
    const box = page.locator("input.g-sign-in").first();
    let signedAs = "(no name box)";
    if (await box.count()) {
      await box.fill("");
      await box.type("pemberton");
      await settle(200);
      const fault = (await page.locator(".g-sign-fault").first().innerText().catch(() => "")).trim();
      if (fault) { await box.fill(""); signedAs = `(pencilled name kept: "pemberton" refused: ${fault})`; } else signedAs = "pemberton";
    }
    if (!(await press(/^\W*Sign\b/i))) if (!(await press(/Put the letter away/i))) await press(/Back to the docket/i);
    await settle();
    const toDocket = async () => {
      if (!/^#?goals/.test(await page.evaluate(() => location.hash))) { await page.evaluate(() => { location.hash = "#goals"; }); await settle(); }
    };
    await toDocket();
    if (await page.locator(".g-letter").count()) return null;

    // The docket as first seen, then with one offer posted.
    await save("goals", "Docket");
    const posted = await press(/^\W*Post it for/i);
    await settle();
    await save("goals", "Docket, one offer posted");

    // One whistle, then the Shift Report.
    await page.locator("#place").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await page.keyboard.press("w");
    await settle(2500);
    await toDocket();
    const report = ((await page.locator("section.g-report").allInnerTexts().catch(() => [])) as string[]).join("\n\n");
    await save("report", "Shift Report", report || "(no Shift Report found)");
    await save("goals", "Docket after the whistle");

    // Every tab of the navigation once, in its order; the house after the town.
    const tabs: { id: string; label: string }[] = await page.locator("#nav .navtab").evaluateAll((bs: HTMLElement[]) => bs.map((b) => ({ id: b.dataset.place ?? "", label: b.innerText.trim().replace(/\s+/g, " ") })));
    for (const t of tabs) {
      if (t.id === "goals") continue;
      await page.locator(`#nav .navtab[data-place="${t.id}"]`).first().click();
      await settle(1200);
      await save(t.id, t.label);
      if (t.id === "town") {
        await page.evaluate(() => { location.hash = "#town/house"; });
        await settle(1200);
        await save("house", "The house");
      }
    }
    return { signedAs, posted, stops, letter, errors: [...errors], notes: [], refused: 0, when: new Date().toISOString() };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The count

interface Term { name: string; re: RegExp; instance: boolean }

function lexicon(): Term[] {
  if (!existsSync(LEXICON)) fail(`no lexicon at ${LEXICON}`);
  const terms: Term[] = [];
  for (const raw of readFileSync(LEXICON, "utf8").split("\n")) {
    let line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    // "~ " marks one of a set (a horizon, a department, a kind, a piece of kit): counted, and also reported apart.
    const instance = line.startsWith("~ ");
    if (instance) line = line.slice(2).trim();
    // "name = variants" names a term whose variants are expressions.
    let name: string | null = null;
    const eq = line.indexOf(" = ");
    if (eq > 0) { name = line.slice(0, eq).trim(); line = line.slice(eq + 3).trim(); }
    const variants = line.split(/\s\|\s/).map((v) => v.trim()).filter(Boolean);
    // A variant is a word or phrase (plural s/es allowed), or /a regular expression/ for a word that needs context.
    const esc = (s: string) => s.replace(/[.*+?^${}()[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
    const one = (v: string) => (v.startsWith("/") && v.endsWith("/") ? `(?:${v.slice(1, -1)})` : `${esc(v)}(?:s|es)?`);
    const re = new RegExp(`(?<![\\p{L}\\p{N}'-])(?:${variants.map(one).join("|")})(?![\\p{L}\\p{N}-])`, "iu");
    terms.push({ name: name ?? variants[0]!, re, instance });
  }
  return terms;
}

function count(walk: Walk) {
  const terms = lexicon();
  const met = new Map<string, string>(); // term -> group
  const perGroup = new Map<string, string[]>();
  const order: string[] = [];
  for (const s of walk.stops) {
    const g = GROUP[s.id] ?? s.label;
    if (!perGroup.has(g)) { perGroup.set(g, []); order.push(g); }
    for (const t of terms) if (!met.has(t.name) && t.re.test(s.text)) { met.set(t.name, g); perGroup.get(g)!.push(t.name); }
  }
  // The letter is a sheet of the docket: a term met only in the letter is the docket's, marked (letter).
  const letterOnly = terms.filter((t) => !met.has(t.name) && t.re.test(walk.letter)).map((t) => t.name);
  const dk = GROUP.goals!;
  if (!perGroup.has(dk)) { perGroup.set(dk, []); order.unshift(dk); }
  for (const name of letterOnly) { met.set(name, dk); perGroup.get(dk)!.push(`${name} (letter)`); }
  const inLetter = terms.filter((t) => met.has(t.name) && t.re.test(walk.letter)).map((t) => t.name);
  const never = terms.filter((t) => !met.has(t.name)).map((t) => t.name);
  const isInst = new Set(terms.filter((t) => t.instance).map((t) => t.name));
  const bare = (n: string) => n.replace(/ \(letter\)$/, "");
  const kinds = (g: string) => perGroup.get(g)!.filter((n) => !isInst.has(bare(n))).length;
  const total = met.size;
  const totalKinds = order.reduce((a, g) => a + kinds(g), 0);

  const lines: string[] = [];
  lines.push(`Named things met in a first walk, ${walk.when}`, `Base: ${base}   lexicon: ${terms.length} terms (${isInst.size} marked ~ as one of a set)   signed as: ${walk.signedAs}   offer posted: ${walk.posted}`, "");
  lines.push(`${"".padEnd(24)} ${"all".padStart(5)} ${"no ~".padStart(5)}`);
  for (const g of order) lines.push(`${g.padEnd(24)} ${String(perGroup.get(g)!.length).padStart(5)} ${String(kinds(g)).padStart(5)}`);
  lines.push(`${"In all".padEnd(24)} ${String(total).padStart(5)} ${String(totalKinds).padStart(5)}`);
  lines.push(`${"(of these in the letter)".padEnd(24)} ${String(inLetter.length).padStart(5)} ${String(inLetter.filter((n) => !isInst.has(n)).length).padStart(5)}`, "");
  lines.push(`"no ~" leaves out the members of a set (each horizon, department, main, machine kind, grade, trade, house room, piece of kit), so a set counts only through the word that names it where the page uses one.`, "");
  for (const g of order) lines.push(`## ${g} (${perGroup.get(g)!.length})`, perGroup.get(g)!.map((n) => (isInst.has(bare(n)) ? `~${n}` : n)).join(", "), "");
  lines.push(`## In the letter only, met nowhere else on the walk (${letterOnly.length}; counted under ${dk})`, letterOnly.join(", "), "");
  lines.push(`## Lexicon terms not met at all (${never.length})`, never.join(", "), "");
  if (walk.errors.length) lines.push("## Page errors", ...walk.errors, "");
  if (walk.notes.length) lines.push("## Walks thrown away before this one", ...walk.notes, "");
  if (!walk.posted) lines.push("## WARNING: no offer could be posted on the day sheet; the Shift Report has no posting of yours", "");
  lines.push(`Requests off this machine refused: ${walk.refused}`);
  const out = lines.join("\n");
  console.log(out);

  if (outDir) {
    const texts = join(outDir, "texts");
    mkdirSync(texts, { recursive: true });
    writeFileSync(join(texts, "00-letter.txt"), walk.letter);
    walk.stops.forEach((s, i) => writeFileSync(join(texts, `${String(i + 1).padStart(2, "0")}-${s.id}.txt`), s.text));
    writeFileSync(join(outDir, "count.txt"), out + "\n");
    writeFileSync(join(outDir, "count.json"), JSON.stringify({ when: walk.when, base, total, kinds: totalKinds, inLetter: inLetter.length, groups: Object.fromEntries(order.map((g) => [g, perGroup.get(g)])), letterOnly, never }, null, 2));
  }
  return { total, kinds: totalKinds, posted: walk.posted, errors: walk.errors.length };
}

// ---------------------------------------------------------------------------------------------------------------

const walk = await capture();
const r = count(walk);
console.log("");
const faults: string[] = [];
if (r.total > CEILING) faults.push(`the first hour meets ${r.total} named things (set members included), over the ceiling of ${CEILING}`);
if (!r.posted) faults.push("no offer could be posted on the day sheet, so the walk is not a first hour");
if (faults.length) {
  for (const f of faults) console.log(`  FAIL  ${f}`);
  process.exit(1);
}
console.log(`  ok    the first hour meets ${r.total} named things (${r.kinds} without set members), at most ${CEILING}`);
console.log("ok");
