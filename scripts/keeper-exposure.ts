/**
 * How exposed is a public, unattended keeper? One against one, stock builds on their stock rule trees.
 * Every stock build challenges every other; the best challenger is what a crew that has read the keeper
 * would send. Both seat orders are played so the spawn side cancels. The second table is the value of a
 * rota: the defender registers several keepers, the seed draws one, and the challenger sees the rota
 * but not the draw.
 *
 *   npx tsx scripts/keeper-exposure.ts [matchesPerPairing=200] [seed=7]
 *
 * Feeds section 11 of the game concept (the clocked-out rules). Stock builds, one floor, no home clocks.
 */
import { BOT_DEFS, stockBuild } from "../shared/bots/index";
import { defFromBuild } from "../shared/logic";
import { BOT_KINDS, type BotKind } from "../shared/types";
import { median, quickSim } from "../src/sim/quicksim";

async function main() {
  const N = Number(process.argv[2] ?? 200);
  const seed = Number(process.argv[3] ?? 7);
  const kinds: BotKind[] = [...BOT_KINDS];
  const win: Record<string, Record<string, number>> = {};
  const lengths: number[] = [];
  let judged = 0;
  let total = 0;

  for (let i = 0; i < kinds.length; i++) {
    for (let j = i + 1; j < kinds.length; j++) {
      const a = kinds[i];
      const b = kinds[j];
      let aw = 0;
      let bw = 0;
      for (const order of [0, 1]) {
        const pair = order === 0 ? [a, b] : [b, a];
        const defs = pair.map((k, s) => defFromBuild({ ...stockBuild(k), id: `slot-${s}` }));
        const res = await quickSim(defs, { matches: N / 2, seed: seed + order * 1000 + i * 37 + j });
        aw += res.wins[BOT_DEFS[a].name] ?? 0;
        bw += res.wins[BOT_DEFS[b].name] ?? 0;
        lengths.push(...res.lengths);
        judged += res.reasons.judges ?? 0;
        total += N / 2;
      }
      (win[a] ??= {})[b] = aw / (aw + bw || 1);
      (win[b] ??= {})[a] = bw / (aw + bw || 1);
    }
  }

  const pct = (x: number) => `${Math.round(x * 100)}`.padStart(4);
  console.log(`${N} matches per pairing, seed ${seed}. Row keeper's win share against each challenger (%).`);
  console.log(`${"keeper".padEnd(9)}${kinds.map((k) => k.slice(0, 4).padStart(5)).join("")}   worst  best challenger`);
  const worsts: number[] = [];
  for (const k of kinds) {
    const row = kinds.map((c) => (c === k ? "    -" : ` ${pct(win[k][c])}`));
    const others = kinds.filter((c) => c !== k);
    const worst = others.reduce((m, c) => (win[k][c] < win[k][m] ? c : m), others[0]);
    worsts.push(win[k][worst]);
    const mean = others.reduce((s, c) => s + win[k][c], 0) / others.length;
    console.log(`${k.padEnd(9)}${row.join("")}   ${pct(win[k][worst])}%  ${worst} (mean against the field ${pct(mean).trim()}%)`);
  }
  console.log(
    `\nkeeper win share against its best stock counter: min ${pct(Math.min(...worsts)).trim()}%, median ${pct(median(worsts)).trim()}%, max ${pct(Math.max(...worsts)).trim()}%`,
  );
  console.log(`median match ${median(lengths).toFixed(0)} s; ${judged} of ${total} went to the judges`);

  // A mirror match is taken as even.
  const P = (k: string, c: string) => (k === c ? 0.5 : win[k][c]);
  const value = (mix: Record<string, number>) =>
    Math.min(...kinds.map((c) => Object.entries(mix).reduce((s, [k, w]) => s + w * P(k, c), 0)));
  const bestRota = (size: number) => {
    let top = { v: -1, names: [] as string[] };
    const go = (start: number, pick: string[]) => {
      if (pick.length === size) {
        const v = value(Object.fromEntries(pick.map((k) => [k, 1 / size])));
        if (v > top.v) top = { v, names: [...pick] };
        return;
      }
      for (let i = start; i < kinds.length; i++) go(i + 1, [...pick, kinds[i]]);
    };
    go(0, []);
    return top;
  };
  console.log("\nkeeper win share against the best challenger, who sees the rota and may also mirror:");
  for (const size of [1, 2, 3, 4]) {
    const b = bestRota(size);
    console.log(`  best rota of ${size}, drawn evenly: ${pct(b.v).trim()}%  (${b.names.join(", ")})`);
  }

  // The unrestricted mixture, by fictitious play.
  const kc: Record<string, number> = Object.fromEntries(kinds.map((k) => [k, 1]));
  const cc: Record<string, number> = Object.fromEntries(kinds.map((k) => [k, 1]));
  const sum = (r: Record<string, number>) => Object.values(r).reduce((x, y) => x + y, 0);
  for (let t = 0; t < 100000; t++) {
    const ct = sum(cc);
    const kt = sum(kc);
    const keeperPay = (k: string) => kinds.reduce((s, c) => s + (cc[c] / ct) * P(k, c), 0);
    const challengerPay = (c: string) => kinds.reduce((s, k) => s + (kc[k] / kt) * P(k, c), 0);
    kc[kinds.reduce((m, k) => (keeperPay(k) > keeperPay(m) ? k : m), kinds[0])]++;
    cc[kinds.reduce((m, c) => (challengerPay(c) < challengerPay(m) ? c : m), kinds[0])]++;
  }
  const kt = sum(kc);
  const mix = Object.fromEntries(kinds.map((k) => [k, kc[k] / kt]));
  const shown = kinds.filter((k) => mix[k] > 0.02).map((k) => `${k} ${Math.round(mix[k] * 100)}%`);
  console.log(`  any weighted mixture: ${pct(value(mix)).trim()}%  (${shown.join(", ")})`);
}

main();
