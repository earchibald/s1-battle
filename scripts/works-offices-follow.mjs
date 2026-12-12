// A person in the real screen who presses only what the ADVICE note says: its N button for a step between turns, its Pencil it
// in and then Enter for a turn, until the night ends. Scrapes the night book and the docket. Fails on any loss line, and on any
// moment the advice offers nothing while the night is not over.
// A played turn is shown happening on the stage (window.__ofc.playing): by default the follower skips it with a key, as a
// person may; with --watch it waits for each play-through to finish by itself.
//   node scripts/works-offices-follow.mjs [--phone] [--watch] [--port 5273] seed[:pair] seed@3w/drawing ...
// Needs the dev server (npx vite --port 5273), Chrome, and playwright-core: set WORKS_PLAYWRIGHT to the folder that holds
// its node_modules. Per-night logs go to WORKS_FOLLOW_OUT (default the system temp folder).
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
const require = createRequire((process.env.WORKS_PLAYWRIGHT ?? process.cwd()).replace(/\/?$/, "/"));
const { chromium } = require("playwright-core");

const args = process.argv.slice(2);
const phone = args.includes("--phone");
const watch = args.includes("--watch");
/** After a press: a play-through, if one started, is skipped (or watched to its end); then the screen is the visit's again. */
async function settled(page) {
  await page.waitForTimeout(60);
  const playing = await page.evaluate(() => !!window.__ofc?.playing).catch(() => false);
  if (playing && !watch) await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__ofc?.playing, null, { timeout: watch ? 20000 : 5000 });
  await page.waitForTimeout(30);
}
const port = args.includes("--port") ? args[args.indexOf("--port") + 1] : "5273";
// seed, seed:pair, seed@3w/drawing (a whistle skip and a department), seed@3w/drawing:pair
const runs = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--port").map((a) => { const m = a.match(/^(\d+)(?:@(\w+)\/(\w+))?(:pair)?$/); return { seed: Number(m[1]), skip: m[2] ?? "", dept: m[3] ?? "", pair: !!m[4] }; });
const OUT = process.env.WORKS_FOLLOW_OUT ?? tmpdir();
const BAD = /no room for it|It is on the floor|out of (your|\w+'s) hand|knocked|KNOCKED|shown out|Shown out|SHOWN OUT/;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const rows = [];
let failed = 0;
for (const run of runs) {
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 900 }, ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}) });
  const errors = [], faults = [], steps = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${port}/works.html?fresh=1&seed=${run.seed}${run.skip ? `&skip=${run.skip}` : ""}#offices${run.dept ? `/${run.dept}` : ""}`);
  await page.waitForSelector("text=/Clock in at/i", { timeout: 15000 });
  let mate = "";
  if (run.pair) {
    // Ask a crew-mate from the lift-hall list (a crew-mate always comes); else the first who says yes.
    const rowsInHall = page.locator(".ofc-hall .row");
    const n = await rowsInHall.count();
    const order = [];
    for (let i = 0; i < n; i++) order.push({ i, crew: /of your crew/.test(await rowsInHall.nth(i).innerText()) });
    order.sort((a, b) => Number(b.crew) - Number(a.crew));
    for (const { i } of order) {
      const row = page.locator(".ofc-hall .row").nth(i);
      const name = (await row.innerText()).split(",")[0].trim();
      await row.locator("button", { hasText: /Ask for a second signature/i }).click();
      await page.waitForTimeout(150);
      const said = await page.locator(".ofc-hall").innerText().catch(() => "");
      if (new RegExp(`${name} signed the docket and comes in with you tonight`).test(said)) { mate = name; steps.push(`asked ${name}: ${said.split("\n").find((l) => /signed the docket/.test(l))}`); break; }
    }
    if (!mate) faults.push("nobody in the lift hall came, or no confirmation line was printed");
  }
  await page.locator("button", { hasText: /Clock in at/i }).first().click();
  await page.waitForSelector(".ofc-advice", { timeout: 10000 });
  const book = [];
  let seenLog = 0, idle = 0, shot = false;
  for (let guard = 0; guard < 160; guard++) {
    // The night is over when the docket is up.
    if (await page.locator("text=/Gatehouse docket:/").count()) break;
    // The advice is the one paper note on the screen, headed ADVICE: a step between turns (its N button), or a turn to
    // pencil in (its Pencil it in button), or a turn already pencilled to play.
    const careful = page.locator(".ofc-advice");
    const has = await careful.count();
    const text = has ? (await careful.first().innerText()).replace(/\s+/g, " ") : "";
    const nBtn = careful.first().locator("[data-adv=next]");
    const pencil = careful.first().locator("[data-adv=pencil]");
    const before = await page.evaluate(() => { const p = window.works.state.places.offices.night?.visit.people.find((q) => q.you); return p ? `${p.room}:${p.turns}:${p.walks}:${p.boxes}:${p.hands.length}:${p.pockets.length}:${p.tender.load.length}:${p.sent.length}` : "out"; });
    if (!shot && /First, between turns/.test(text)) { shot = true; await careful.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${OUT}/pending-${run.seed}${phone ? "-phone" : ""}.png` }); }
    if (has && await pencil.count()) {
      steps.push(`turn: ${text.slice(0, 160)}`);
      await pencil.first().click();
      await page.keyboard.press("Enter");
      await settled(page);
    } else if (has && await nBtn.count()) {
      steps.push(`step: ${text.slice(0, 160)}`);
      await page.keyboard.press("n");
      await settled(page);
    } else if (has && /Pencilled in\. Play it/.test(text)) {
      steps.push(`turn (already pencilled): ${text.slice(0, 160)}`);
      await page.keyboard.press("Enter");
      await settled(page);
    } else if (await page.evaluate(() => window.__ofc?.stage === "briefing").catch(() => false)) {
      // The dev server reloaded the page (an edit somewhere in the tree): a fresh game is at its briefing. Not the screen's fault.
      faults.push("the page reloaded under the run (the dev server picked up an edit): rerun this seed");
      break;
    } else {
      faults.push(`the advice offers nothing with the night not over: "${text.slice(0, 200)}"`);
      await page.screenshot({ path: `${OUT}/fault-${run.seed}${phone ? "-phone" : ""}.png` }).catch(() => undefined);
      faults.push(`screen: ${(await page.evaluate(() => JSON.stringify(window.__ofc ?? null) + " " + (document.querySelector("#place")?.textContent ?? "").replace(/\s+/g, " ").slice(0, 300)).catch(() => ""))}`);
      break;
    }
    await page.waitForTimeout(60);
    const after = await page.evaluate(() => { const p = window.works.state.places.offices.night?.visit.people.find((q) => q.you); return p ? `${p.room}:${p.turns}:${p.walks}:${p.boxes}:${p.hands.length}:${p.pockets.length}:${p.tender.load.length}:${p.sent.length}` : "out"; });
    if (after === before && !(await page.locator("text=/Gatehouse docket:/").count())) {
      if (++idle >= 2) { faults.push(`a press did nothing twice running: ${steps[steps.length - 1]}`); break; }
    } else idle = 0;
    // The night book as the screen shows it.
    const log = await page.evaluate(() => window.works.state.places.offices.log.slice());
    for (const l of log.slice(Math.max(0, seenLog - (log.length >= 60 ? 60 : 0)))) {}
    book.splice(0, book.length, ...log);
    seenLog = log.length;
    for (const l of log) if (BAD.test(l) && !faults.some((f) => f.endsWith(l))) faults.push(`night book: ${l}`);
  }
  const docketEl = page.locator(".ofc-sheet", { hasText: "Gatehouse docket:" });
  const docket = (await docketEl.count()) ? await docketEl.first().innerText() : "";
  if (!docket) faults.push("the night did not end in a docket");
  for (const l of docket.split("\n")) if (/no room for it|LEFT ON THE FLOOR|Left on the floor|shown out|SHOWN OUT|knocked/.test(l)) faults.push(`docket: ${l}`);
  const st = await page.evaluate(() => {
    const S = window.works.state.places.offices, v = S.night?.visit, p = v?.people.find((q) => q.you), sr = v?.rooms[6].things.find((t) => t.name === "strongroom");
    const d = S.debrief;
    return { rooms: p ? [...new Set(p.entered)].sort((a, b) => a - b) : [], sr: sr?.open ? (sr.cuts >= (sr.brute.cut ?? 99) ? "saw" : "seal") : "shut",
      prize: !!d?.items.some((it) => it.fate === "kept" && it.value >= 30 && !/lamp|stand|clock$|inkstand/.test(it.name)) || !!p && [...p.sent, ...p.hands].some((a) => a.hands === 2),
      memo: d?.memos.length ?? 0, folio: !!d?.files.some((l) => /folio/.test(l)), cr: d?.credits ?? 0, tape: d?.tape ?? 0,
      lost: [...(d?.fell ?? []).map((a) => a.name)], mate: S.night?.partner?.name ?? "", log: S.log.slice() };
  });
  // The full night book, as kept (the screen keeps the last 60 lines; this is all of them from the press log).
  writeFileSync(`${OUT}/night-${run.seed}${run.dept ? `-${run.dept}` : ""}${run.pair ? "-pair" : ""}${phone ? "-phone" : ""}.txt`, [`seed ${run.seed}${run.pair ? ` with ${mate}` : ""}`, "", "STEPS", ...steps, "", "NIGHT BOOK (last 60)", ...st.log, "", "DOCKET", docket, "", "FAULTS", ...faults, ...errors.map((e) => `page error: ${e}`)].join("\n"));
  if (errors.length) faults.push(...errors.map((e) => `page error: ${e}`));
  const row = { seed: `${run.seed}${run.dept ? ` ${run.dept}` : ""}`, pair: run.pair ? mate || "?" : "", rooms: st.rooms.join(""), strongroom: st.sr, prize: st.prize, memo: st.memo, folio: st.folio, cr: st.cr, tape: st.tape, lost: st.lost.join(", ") || "none", faults: faults.length };
  rows.push(row);
  if (faults.length) { failed++; console.error(`seed ${run.seed}${run.pair ? " pair" : ""}: ${faults.length} faults\n  ${faults.join("\n  ")}`); }
  await page.close();
}
await browser.close();
console.log(`\n${phone ? "Phone 390x844" : "Desktop 1400x900"}: a person pressing only what the ADVICE note says${watch ? ", watching every turn played out" : ", skipping each turn's play-through"}`);
console.log("seed         partner  rooms     strongroom  prize  memo  folio  cr   tape  lost   faults");
for (const r of rows) console.log(`${String(r.seed).padEnd(12)} ${(r.pair || "alone").padEnd(8)} ${r.rooms.padEnd(9)} ${r.strongroom.padEnd(11)} ${(r.prize ? "out" : "-").padEnd(6)} ${String(r.memo).padEnd(5)} ${(r.folio ? "out" : "-").padEnd(6)} ${String(r.cr).padEnd(4)} ${String(r.tape).padEnd(5)} ${r.lost.padEnd(6)} ${r.faults}`);
console.log(failed ? `FAILED on ${failed} of ${rows.length} nights` : `all ${rows.length} nights clean`);
process.exit(failed ? 1 : 0);
