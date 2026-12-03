// Capture-speed benchmark: which screenshot settings are fastest for this page.
import { launchChrome, openPage } from "../lib/cdp.mjs";
import { readFileSync } from "node:fs";

const INJECT = readFileSync(new URL("../lib/inject.js", import.meta.url), "utf8");
const { browser, close } = await launchChrome({ width: 1600, height: 900 });
const page = await openPage(browser);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1.2, mobile: false });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__promoCfg = {seed: 3};\n${INJECT}` });
  await page.send("Page.navigate", { url: "http://localhost:5199/" });
  await sleep(3000);
  const step = () => page.send("Runtime.evaluate", { expression: "__promo.step(16.6667)", returnByValue: true });
  for (let i = 0; i < 300; i++) await step();
  const variants = {
    "jpeg93 speed": { format: "jpeg", quality: 93, optimizeForSpeed: true },
    "jpeg93": { format: "jpeg", quality: 93 },
    "jpeg80 speed": { format: "jpeg", quality: 80, optimizeForSpeed: true },
    "png speed": { format: "png", optimizeForSpeed: true },
    "webp90": { format: "webp", quality: 90, optimizeForSpeed: true },
    "jpeg93 noSurface": { format: "jpeg", quality: 93, optimizeForSpeed: true, fromSurface: false },
  };
  for (const [name, params] of Object.entries(variants)) {
    let bytes = 0;
    let tStep = 0;
    let tShot = 0;
    const N = 40;
    try {
      for (let i = 0; i < N; i++) {
        let t = performance.now();
        await step();
        tStep += performance.now() - t;
        t = performance.now();
        const { data } = await page.send("Page.captureScreenshot", params);
        tShot += performance.now() - t;
        bytes += data.length * 0.75;
      }
      console.log(`${name.padEnd(20)} step ${(tStep / N).toFixed(1)} ms  shot ${(tShot / N).toFixed(1)} ms  ${(bytes / N / 1024).toFixed(0)} KB`);
    } catch (e) {
      console.log(`${name.padEnd(20)} failed: ${e.message}`);
    }
  }
  // Does the cost scale with pixels? Same page at 1x.
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 10; i++) await step();
  let tShot = 0;
  for (let i = 0; i < 40; i++) {
    await step();
    const t = performance.now();
    await page.send("Page.captureScreenshot", { format: "jpeg", quality: 93, optimizeForSpeed: true });
    tShot += performance.now() - t;
  }
  console.log(`1280x720@1 jpeg93    shot ${(tShot / 40).toFixed(1)} ms`);
} finally {
  await close();
}
