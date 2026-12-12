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
import { BUDGET, PART_INFO, PART_KEYS, costOf, normalizeBuild, type BotBuild } from "../../shared/build";
import { CLASSES, KINDS, type ClassLetter, type Engine, type Fighter, type Kind } from "./api";
import { LADDER, describeFighter, kindWord, resolve } from "./builds";
import { chanceSlice, runFight, useBakedChances, winChance } from "./fight";
import { BAKED, BAKED_N } from "./odds";
import { printedTable } from "./printed";
import { mountReplay } from "./replay";
import { briefOf, fittedFor, validateBench } from "./bench";
export * from "./api";
export * as bench from "./bench";
export * as printed from "./printed";
export { Bout, playChance } from "./fight";
export type { ReplayOptions } from "./replay";

// The printed patterns a neighbour may fit at the bench (./printed.ts) are kept beside the stock ones, at the same count.
useBakedChances({ ...BAKED, ...printedTable() }, BAKED_N);

export const engine: Engine = {
  kinds: KINDS,
  classes: CLASSES,
  stock(kind: Kind, opts = {}) {
    const f: Fighter = { id: opts.id ?? `stock-${kind}`, name: opts.name ?? `Stock ${kindWord(kind)}`, kind, points: opts.points ?? BUDGET, brain: opts.brain ?? "tree" };
    if (opts.owner !== undefined) f.owner = opts.owner;
    // A resident who has fitted a build of this kind at the bench fights with it wherever their machine is asked for.
    if (f.brain === "tree" && f.points === BUDGET) {
      const own = fittedFor(opts.owner, kind);
      if (own !== undefined) f.build = own;
    }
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
  chanceSlice,
  brief: briefOf,
  mountReplay,
  describe(f) {
    const d = describeFighter(f);
    // A resident's own build is held to the bench's rules, which name every fault the simulator would quietly mend.
    if (f.build === undefined || f.build === null) return d;
    const v = validateBench(f.build);
    if (v.ok) return d;
    // The lines above describe what would fight in its place (the stock pattern); the points are the sheet's own.
    return { points: v.shaped ? v.points : d.points, legal: false, lines: [...v.reasons.map((r) => `Not legal for a hearing. ${r}`), "Until it is put right the machine fights as the stock pattern:", ...d.lines.filter((l) => !/^Not legal/.test(l))] };
  },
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
  /** Points a build sheet spends as written, legal or not. */
  cost(build: unknown): number {
    return costOf(normalizeBuild(build, stockBuild, "works")).total;
  },
  /** Whether the bench would pass a build, and each reason it would not. */
  validate(build: unknown): { ok: boolean; points: number; reasons: string[] } {
    const v = validateBench(build);
    return { ok: v.ok, points: v.points, reasons: v.reasons };
  },
};
