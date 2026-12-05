/**
 * The fight engine: the arena's deterministic simulator (src/sim, 60 Hz) behind the interface in ./api.
 *
 *   builds.ts   a Fighter to a build and a handicap; the Company's class ladder; describe()
 *   fight.ts    one fight stepped a tick at a time (Bout), runFight, winChance      (no DOM)
 *   model.ts    the trained brain, imported synchronously
 *   odds.ts     chances for the common pairings, worked out ahead of time
 *   replay.ts   the same fight drawn top-down on a canvas                            (DOM, loaded only by mountReplay)
 */
import { stockBuild } from "../../shared/bots/index";
import { BUDGET, PART_INFO, PART_KEYS, costOf, type BotBuild } from "../../shared/build";
import { CLASSES, KINDS, type ClassLetter, type Engine, type Fighter, type Kind } from "./api";
import { LADDER, describeFighter, kindWord, resolve } from "./builds";
import { runFight, useBakedChances, winChance } from "./fight";
import { BAKED, BAKED_N } from "./odds";
import { mountReplay } from "./replay";
export * from "./api";
export { Bout, playChance } from "./fight";
export type { ReplayOptions } from "./replay";

useBakedChances(BAKED, BAKED_N);

export const engine: Engine = {
  kinds: KINDS,
  classes: CLASSES,
  stock(kind: Kind, opts = {}) {
    const f: Fighter = { id: opts.id ?? `stock-${kind}`, name: opts.name ?? `Stock ${kindWord(kind)}`, kind, points: opts.points ?? BUDGET, brain: opts.brain ?? "tree" };
    if (opts.owner !== undefined) f.owner = opts.owner;
    return f;
  },
  company(kind: Kind, grade: ClassLetter, opts = {}) {
    return { id: opts.id ?? `co-${kind}-${grade}`, name: opts.name ?? `Class ${grade} ${kindWord(kind)}`, kind, points: BUDGET, brain: "net", grade, owner: "company" };
  },
  classInfo(grade) {
    const c = LADDER[grade] ?? LADDER.F;
    return { label: c.label, blurb: c.blurb, elo: c.elo };
  },
  runFight,
  winChance,
  mountReplay,
  describe: describeFighter,
};

/**
 * For a place that lets the player rebuild a machine: the build blob a Fighter may carry in `build`, and the few
 * facts needed to edit one. Not part of the Engine interface; import it from "works/engine" if you want it.
 */
export const garage = {
  budget: BUDGET,
  parts: PART_KEYS.map((key) => ({ key, label: PART_INFO[key].label, blurb: PART_INFO[key].blurb })),
  /** A fresh copy of the stock build of a kind (levels 0..5 per part, techniques, rules). */
  stockBuild(kind: Kind): BotBuild {
    return stockBuild(kind);
  },
  /** The build a fighter takes into the arena, after points and class handicaps. */
  buildOf(f: Fighter): BotBuild {
    return JSON.parse(JSON.stringify(resolve(f).build)) as BotBuild;
  },
  cost(build: unknown): number {
    return costOf(resolve({ id: "x", name: "x", kind: "saw", points: BUDGET, brain: "tree", build }).build).total;
  },
};
