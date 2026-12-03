// Scouts exhibition matches for moments worth filming. Plays each (roster, seed) to the end off camera on
// trained brains and writes the notable events with their fight-clock times to out/scout/<roster>-<seed>.json.
//   PROMO_DRAFT=1 node promo/dev/scout.mjs <rosterIndex> <seedFrom> <seedTo>
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Stage, OUT } from "../lib/stage.mjs";
import { startExhibition } from "../lib/game.mjs";

export const ROSTERS = [
  ["saw", "hammer", "grabber", "flipper"],
  ["spinner", "torch", "ram", "saw"],
  ["hammer", "spinner", "flipper", "torch"],
  ["grabber", "ram", "torch", "spinner"],
  ["ram", "flipper", "saw", "hammer"],
  ["torch", "grabber", "spinner", "flipper"],
];

if (import.meta.url === `file://${process.argv[1]}`) {
  const [ri = 0, from = 1, to = 6] = process.argv.slice(2).map(Number);
  const kinds = ROSTERS[ri];
  mkdirSync(path.join(OUT, "scout"), { recursive: true });
  const stage = await Stage.open({ id: `scout-${ri}`, draft: true });
  try {
    for (let seed = from; seed <= to; seed++) {
      await stage.goto("/", { reset: true, settle: 0.8 });
      await startExhibition(stage, { kinds, seed });
      await stage.skipUntil(() => window.__s1.world.phase === "ended", { max: 200, every: 2 });
      const res = await stage.js(() => {
        const w = window.__s1.world;
        const keep = window.__promoEvents.filter(
          (e) =>
            (e.type === "hit" && (e.crit ? e.amount >= 12 : e.amount >= 22)) ||
            (e.type === "hit" && e.weapon === "saws" && e.power > 0) ||
            ["pitted", "destroyed", "trapped", "grab", "match_end", "pit_open"].includes(e.type) ||
            ((e.type === "pad_fire" || e.type === "shock_fire") && e.caught > 0),
        );
        return { duration: w.fightTime, bots: w.bots.map((b) => ({ id: b.id, kind: b.kind, hp: Math.round(b.hp), out: b.eliminated ?? null })), events: keep.map((e) => ({ ...e, t: +e.t.toFixed(2), amount: e.amount ? +e.amount.toFixed(1) : undefined, at: undefined, power: undefined })) };
      });
      writeFileSync(path.join(OUT, "scout", `r${ri}-s${seed}.json`), JSON.stringify({ roster: ri, kinds, seed, ...res }, null, 1));
      const n = (f) => res.events.filter(f).length;
      console.log(`r${ri} s${seed}: ${res.duration.toFixed(0)}s  crits ${n((e) => e.type === "hit" && e.crit)}  big ${n((e) => e.type === "hit" && e.amount >= 30)}  pitted ${n((e) => e.type === "pitted")}  trapped ${n((e) => e.type === "trapped")}`);
    }
  } finally {
    await stage.finish();
  }
}
