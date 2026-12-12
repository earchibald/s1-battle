#!/usr/bin/env node
/**
 * Headless check of the arena sound: runs dev/soundboard.html?auto=1 (every engine method in both modes, output levels
 * measured) and loads the arena page, clicks to unlock audio, and lets a match run. Fails on any console error or page
 * exception. Screenshots go to the directory given.
 *
 *   node scripts/arena-sound/check.mjs <screenshotDir> [baseUrl]
 * Needs playwright-core (set PLAYWRIGHT_CORE to its path) and Chrome.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] ?? ".";
const base = process.argv[3] ?? "http://localhost:5273";
const pw = await import(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const chromium = pw.chromium ?? pw.default.chromium;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--autoplay-policy=no-user-gesture-required", "--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist"],
});
let failed = false;

async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const problems = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
  page.on("requestfailed", (r) => problems.push(`request failed: ${r.url()}`));
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`);
  });
  await page.goto(url, { waitUntil: "load" });
  return { page, problems };
}

// 1. Soundboard, automatic run.
{
  const { page, problems } = await open(`${base}/dev/soundboard.html?auto=1`);
  await page.waitForFunction(() => window.__soundboardDone, null, { timeout: 180000 });
  const done = await page.evaluate(() => window.__soundboardDone);
  await page.screenshot({ path: join(out, "soundboard.png"), fullPage: true });
  writeFileSync(join(out, "soundboard-report.json"), JSON.stringify(done, null, 1));
  console.log(`soundboard: ok=${done.ok} fired=${done.fired} decoded=${done.load.decoded}/${done.load.expected} failed=${done.load.failed.length} muted=${done.mutedLevel.toFixed(4)}`);
  console.log(`  baseline new=${done.report.new.baseline.toFixed(3)} old=${done.report.old.baseline.toFixed(3)}; continuous new=${done.report.new.continuous.toFixed(3)} old=${done.report.old.continuous.toFixed(3)}`);
  console.log(`  quiet shots: ${done.quiet.join(", ") || "none"}`);
  for (const s of done.report.new.shots) {
    const o = done.report.old.shots.find((x) => x.label === s.label);
    console.log(`  ${s.label.padEnd(26)} new ${s.peak.toFixed(3)}  old ${o ? o.peak.toFixed(3) : "-"}`);
  }
  if (!done.ok || problems.length || done.errors.length) failed = true;
  for (const p of [...problems, ...done.errors, ...done.load.failed]) console.log("  PROBLEM", p);
  await page.close();
}

// 2. Arena page: loads clean, audio unlocks on a click, a match runs with sound.
{
  const { page, problems } = await open(`${base}/index.html`);
  let audioFiles = 0;
  page.on("response", (r) => {
    if (r.url().includes("/audio/arena/") && r.status() < 300) audioFiles++;
  });
  await page.waitForTimeout(2500);
  await page.mouse.click(700, 450);
  await page.waitForTimeout(15000);
  await page.screenshot({ path: join(out, "arena.png") });
  // Not audio and not ours: the API proxy (no API server running in dev) and the missing favicon.
  const unrelated = (p) => p.includes("/api/") || p.includes("status of 500") || p.includes("status of 404");
  const mine = problems.filter((p) => !unrelated(p));
  console.log(`arena: ${audioFiles} arena audio files fetched after the unlock click`);
  if (audioFiles < 100) failed = true;
  console.log(`arena: ${mine.length} problems (${problems.length - mine.length} unrelated: api proxy / favicon)`);
  for (const p of mine) console.log("  PROBLEM", p);
  if (mine.length) failed = true;
  await page.close();
}

await browser.close();
process.exit(failed ? 1 : 0);
