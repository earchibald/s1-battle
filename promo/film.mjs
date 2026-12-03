// Films scenes.
//   node promo/film.mjs [--draft] [--sheet=2] [--jobs=3] [sceneId...]
// --draft runs a scene without recording (fast), saving review stills to out/shots; --sheet=N adds a still
// every N seconds of film. With no scene ids, films them all. --jobs films several scenes at once.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Stage } from "./lib/stage.mjs";
import { narrationFor } from "./lib/lines.mjs";
import { SCENES } from "./scenes/index.mjs";

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const a = args.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  return a ? (a.includes("=") ? a.split("=")[1] : true) : dflt;
};
const ids = args.filter((a) => !a.startsWith("--"));
const draft = !!flag("draft", !!process.env.PROMO_DRAFT);
const sheet = Number(flag("sheet", process.env.PROMO_SHEET ?? 0));
const jobs = Number(flag("jobs", 1));
const wanted = ids.length ? ids.map((id) => SCENES.find((s) => s.id === id || s.id.startsWith(id)) ?? fail(`no scene "${id}"`)) : SCENES;

function fail(msg) {
  console.error(msg + "\nscenes: " + SCENES.map((s) => s.id).join(", "));
  process.exit(1);
}

async function film(scene) {
  const stage = await Stage.open({ id: scene.id, seed: scene.seed ?? 1, draft, sheet, narration: narrationFor(scene), audioSeconds: scene.audioSeconds ?? 420 });
  try {
    await scene.run(stage);
    const meta = await stage.finish();
    const unmeasured = Object.entries(stage.narration).filter(([, n]) => !n.measured).map(([id]) => id);
    if (unmeasured.length && !draft) console.warn(`[${scene.id}] narration not voiced yet (timed by estimate): ${unmeasured.join(", ")}`);
    return meta;
  } catch (e) {
    await stage.shot("error").catch(() => {});
    await stage.abort();
    throw e;
  }
}

if (jobs > 1 && wanted.length > 1) {
  const queue = [...wanted];
  let failed = 0;
  const self = fileURLToPath(import.meta.url);
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      while (queue.length) {
        const scene = queue.shift();
        const code = await new Promise((resolve) => {
          const p = spawn(process.execPath, [self, scene.id, ...(draft ? ["--draft"] : []), ...(sheet ? [`--sheet=${sheet}`] : [])], { stdio: "inherit" });
          p.on("exit", resolve);
        });
        if (code !== 0) failed++;
      }
    }),
  );
  process.exit(failed ? 1 : 0);
} else {
  for (const scene of wanted) await film(scene);
}
