// Scouts seasons for the film: plays each season seed from start to champion off camera, exactly as the scenes
// do (Ana's field and bets, the first fixture and the Grand Final fought in the arena on trained brains, the
// rest simulated), and prints how it went. Pick a seed and put it in SEASON.seed (_season.mjs).
//   node promo/scenes/_season-scout.mjs <seedFrom> <seedTo>      one line per season, details in out/season/scout-<seed>.json
//   node promo/scenes/_season-scout.mjs 29,33,54                 just those seeds
//   node promo/scenes/_season-scout.mjs <seed> <seed> twice      play it twice and compare (the determinism check)
// Not a scene (the film ignores files that start with "_").
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Stage, OUT } from "../lib/stage.mjs";
import { SEASON, openArena, seasonAfter, seasonState, wideFrame } from "./_season.mjs";

const [from = String(SEASON.seed), to = from, mode = ""] = process.argv.slice(2);
const seeds = String(from).includes(",") ? String(from).split(",").map(Number) : Array.from({ length: Number(to) - Number(from) + 1 }, (_, i) => Number(from) + i);

async function play(stage, seed) {
  const season = { ...SEASON, seed: Number(seed) };
  const t0 = Date.now();
  await openArena(stage, { season });
  const { bets, fights, hooks } = await seasonAfter(stage, 10, season);
  const s = await seasonState(stage);
  const errors = await stage.js(() => window.__promo.errors);
  return { seed: Number(seed), real: Math.round((Date.now() - t0) / 1000), bets, fights, hooks, ...s, errors };
}

const line = (r) => {
  const w1 = r.records[0];
  const lc = r.records.find((x) => x.id === "lastchance");
  const fin = r.records.find((x) => x.id === "final");
  const bet = (b) => (b ? `${b.selection}@${(b.price / 100).toFixed(2)} ${b.status}${b.payout ? " +" + b.payout : ""}` : "none");
  return [
    `seed ${r.seed} (${r.real}s)`,
    `  w1a ${w1.order.join(" > ")}  ${w1.duration}s ${w1.reason}`,
    `  w2a hook: ${r.hooks.w2a}`,
    `  lc  ${lc?.order.join(" > ")}`,
    `  fin ${fin?.order.join(" > ")}  ${fin?.duration}s ${fin?.reason}   champion ${r.champion}`,
    `  bets: match ${bet(r.bets.find((b) => b.kind === "match_win"))} · champion ${bet(r.bets.find((b) => b.kind === "season_champion"))}   Ana ends on ${r.balance}, prize ${r.designer?.prize}, wins ${r.designer?.wins}/${r.designer?.matches}`,
    r.errors.length ? `  PAGE ERRORS ${JSON.stringify(r.errors)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
};

mkdirSync(path.join(OUT, "season"), { recursive: true });
const stage = await Stage.open({ id: "season-scout", draft: true });
try {
  await wideFrame(stage);
  for (const seed of seeds) {
    const a = await play(stage, seed);
    writeFileSync(path.join(OUT, "season", `scout-${seed}.json`), JSON.stringify(a, null, 1));
    console.log(line(a));
    if (mode === "twice") {
      const b = await play(stage, seed);
      const strip = ({ real, ...rest }) => JSON.stringify(rest);
      console.log(strip(a) === strip(b) ? "  REPEATS EXACTLY: results, seeds, bets, ledger" : "  DIFFERS on a second play");
      if (strip(a) !== strip(b)) {
        writeFileSync(path.join(OUT, "season", `scout-${seed}-b.json`), JSON.stringify(b, null, 1));
        for (const k of Object.keys(a)) if (k !== "real" && JSON.stringify(a[k]) !== JSON.stringify(b[k])) console.log(`    ${k}: ${JSON.stringify(a[k]).slice(0, 300)}\n    vs ${JSON.stringify(b[k]).slice(0, 300)}`);
      }
    }
  }
} finally {
  await stage.abort();
}
