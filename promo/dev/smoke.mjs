// Harness self-test: films a few seconds of an exhibition match and reports capture speed.
//   node promo/dev/smoke.mjs [width height scale]
import { Stage } from "../lib/stage.mjs";

const [w = 1600, h = 900, scale = 1.2] = process.argv.slice(2).map(Number);
const stage = await Stage.open({ id: "smoke", seed: 7, width: w, height: h, scale });
const timed = async (label, n, fn) => {
  const t = Date.now();
  await fn();
  console.log(`${label}: ${((Date.now() - t) / n).toFixed(1)} ms/frame`);
};
try {
  await stage.goto("/", { reset: true });
  await stage.js(() => (window.__s1.sound.unlock(), true));
  await stage.js(() => (window.dispatchEvent(new KeyboardEvent("keydown", { key: "9", code: "Digit9" })), true));
  await stage.chapter("TEST", "Smoke test", "Harness check");
  await timed("film", 120, () => stage.run(2));
  await stage.shot("a");
  await timed("skip", 1200, () => stage.skip(20));
  await stage.key("h", "Key list");
  await timed("film", 120, () => stage.run(2));
  await stage.shot("b");
  console.log(await stage.js(() => ({ t: window.__s1.world.fightTime, phase: window.__s1.world.phase, hp: window.__s1.world.bots.map((b) => [b.id, Math.round(b.hp)]) })));
} finally {
  await stage.finish();
}
