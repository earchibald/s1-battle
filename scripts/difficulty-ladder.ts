/**
 * Which knobs make a graded opponent? The trained brain is tuned to be as strong as possible; this measures
 * how much weaker (or stronger) a bot gets under each handicap a difficulty ramp could use, one against one.
 *
 *   npx tsx scripts/difficulty-ladder.ts [--phase knobs|league|ladder|candidates|all|builds] [--pairs 80] [--seeds 7,11]
 *        [--knobs brain,cadence,delay,blunder,choice,repertoire,points,style,combo] [--kinds saw,hammer,...]
 *        [--full 1] [--field 0] [--field-pairs 10] [--rules-vs-net 1] [--league-pairs 1500]
 *        [--workers N] [--out results.json] [--models iter0=path,iter1=path]
 *
 * THE MEASUREMENT. A "setting" is a brain plus handicaps (a Spec below). Each setting drives one bot against
 * a fixed reference of the SAME weapon kind (a mirror, so the build cancels and what is left is the driver;
 * for the build-points knob the reference keeps the stock build). Two references: the stock build on its
 * rule tree ("rules"), and the stock build on the shipped network at its default style ("net"). A cell is
 * `--pairs` side-swapped pairs per seed argument: the same sim seed twice with the two bots swapping start
 * corners, so 80 pairs on two seed arguments is 320 matches. Every setting plays the same seeds (common
 * random numbers), and each `--seeds` argument owns a block of a million seeds, so two arguments never
 * replay a match. Win share counts a draw as half; Elo is the logistic transform of the share, with the
 * pair as the unit of variance (scripts/league/stats.ts). Pooled figures are the share over all seven
 * kinds, an opponent drawn evenly.
 *
 * A mirror is a narrow test (two hammers on their rule trees stand and stare for three minutes), so every
 * setting is also played against "the field": its bot of each kind against a stock rule-tree bot of every
 * kind, `--field-pairs` pairs a pairing, reported as Elo over what the stock rule-tree bot scores there.
 *
 * SEEDS. Driver.start staggers first decisions by (seed * 7 + seat * 13) % 10, so a seed's last digit is a
 * setting of the match. Here both seat orders of a pair share one seed and a cell is a run of consecutive
 * seeds, so with pair counts that are multiples of ten (enforced) every seating meets every stagger
 * equally often.
 *
 * The default run leaves out about a quarter of the catalogue (specs marked `extra`); `--full 1` plays
 * everything. Rule-tree settings are not played against the net reference unless `--rules-vs-net 1`.
 *
 * Matches run through the headless Driver with urgent-event nudges on, as the browser, the house server and
 * the improvement league do (quickSim, used by the balance scripts, leaves them off). Nothing in the engine
 * is edited: handicaps wrap the Policy, a Driver subclass gives one bot its own cadence, and delayed intents
 * are applied between ticks by this script's own match loop.
 *
 * THE KNOBS.
 *   brain       rule tree, shipped network, older checkpoints found on disk
 *   cadence     seconds between decisions (stock: 0.37 to 0.45 by sensors level); urgent nudges still land
 *               unless `reflex` is off
 *   delay       reaction delay: the intent chosen at time t takes effect at t + delay, so the bot always
 *               acts on the world as it was `delay` ago
 *   blunder     with probability p per decision, a uniformly random legal technique instead (legal: installed
 *               and its gate holds); `hold` keeps the blunder for that many seconds
 *   choice      a softer pick from the brain's own ranking: softmax over the network's values at temperature
 *               T (value units: 1.0 = 100 hp), or the second-best option with probability p; for the rule
 *               tree, the next matching rule that asks for a different technique
 *   repertoire  techniques removed from the build (points left unspent)
 *   points      the same build with N points shed by the "flatten" rule of scripts/companion-fights.ts.
 *               Stock builds cost 48 to 60, so the knob is points BELOW STOCK, not an absolute budget
 *   style       trained-brain style presets and single sliders
 *   combo       several of the above at once, against the sum of their separate effects
 *
 * SIGNS OF DEGENERATE PLAY, per setting: share of matches that went to the judges, median match length,
 * share in which the handicapped bot dealt under 5% of the reference's health, and share in which it went
 * into the pit with nobody having touched it in the last three seconds (the sim's own attribution rule).
 *
 * `--phase league` replays the improvement league's format (four bots, two per brain, mixed builds) for each
 * checkpoint against the rule trees, to compare tonight's numbers with the recorded ladder.
 * `--phase ladder` measures the proposed grades (LADDER below): against both references, each grade against
 * the one below it, and each grade against stock rule-tree bots of every other kind.
 * `--phase candidates` plays the settings tried on the way to the ladder (CANDIDATES below) against the field
 * only; `--match <regex>` picks some of them.
 * `--phase builds` prints the shrunken builds and plays nothing.
 *
 * The runs behind the write-up (an M5 Max, 14 workers; 36 min, 5 min and 1.5 min):
 *   npx tsx scripts/difficulty-ladder.ts --phase knobs  --pairs 80 --field-pairs 10 --seeds 7,11 --workers 14
 *   npx tsx scripts/difficulty-ladder.ts --phase ladder --pairs 80 --field-pairs 20 --seeds 7,11 --workers 14
 *   npx tsx scripts/difficulty-ladder.ts --phase league --league-pairs 2000
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import type { BotDef } from "../shared/bots/common";
import { stockBuild } from "../shared/bots/index";
import { DEFAULT_STYLE, PART_KEYS, STYLE_PRESETS, TECHNIQUE_BY_M, cloneBuild, costOf, derive, validateBuild, type BotBuild, type TrainedStyle } from "../shared/build";
import { availableManeuvers, defFromBuild, evalCondition, intentOf, makeContext, pickTarget } from "../shared/logic";
import { BOT_KINDS, type BotKind, type Intent, type Maneuver } from "../shared/types";
import { TrainedNet, type ModelFile } from "../src/brain/trained/net";
import { decideTrained, trainedPolicy, type Scored } from "../src/brain/trained/policy";
import type { Bot } from "../src/sim/bot";
import { Driver, baselinePolicy, isUrgent, type Policy } from "../src/sim/driver";
import { MANEUVERS, MANEUVER_INDEX } from "../src/sim/features";
import { makeRng } from "../src/sim/math";
import { sense } from "../src/sim/perception";
import { World } from "../src/sim/world";
import { Pool } from "./league/pool";
import { bradleyTerry, eloFromScore, emptyPenta, pentaIndex, summarize, type Penta, type Result } from "./league/stats";

/* ------------------------------------------------------------------------------------------------ */
/* Settings                                                                                          */
/* ------------------------------------------------------------------------------------------------ */

interface Spec {
  /** Unique name: table row, cell key and Bradley-Terry player. */
  label: string;
  /** "rules", or a key of the model table ("g3b", "iter0", ...). */
  brain: string;
  style?: Partial<TrainedStyle>;
  /** Seconds between decisions; default: the build's own (sensors). */
  cadence?: number;
  /** false: urgent events (a hit, a grab, the pit opening) do not make this bot rethink early. */
  reflex?: boolean;
  /** Seconds between choosing an intent and it taking effect. */
  delay?: number;
  blunder?: { p: number; kind: "random" | "second"; hold?: number };
  /** Softmax temperature over the network's values (trained only). */
  temp?: number;
  /** Techniques taken out of the build. */
  forbid?: Maneuver[];
  /** Build points below the stock build's cost. */
  shed?: number;
  shrink?: "flatten" | "shape";
  /** Left out of the default run (about a quarter of the catalogue); `--full 1` plays it. */
  extra?: boolean;
}

const RULES: Spec = { label: "rules", brain: "rules" };
const NET: Spec = { label: "net", brain: "g3b" };

interface Combo {
  label: string;
  base: string;
  parts: string[];
}
interface Group {
  key: string;
  title: string;
  specs: Spec[];
  combos?: Combo[];
}

const HAZARD_PLAY: Maneuver[] = ["drag_to_pit", "drag_to_saws", "shove_to_pit", "shove_to_saws"];
const WEAPON_CALLS: Maneuver[] = ["strike_now", "grab_now", "flip_now", "burn", "ram_now", "spin_up"];
const ALL_BUT_ENGAGE = MANEUVERS.filter((m) => m !== "engage");
const BEYOND_BASICS = MANEUVERS.filter((m) => !["engage", "retreat", "hold"].includes(m));
const preset = (key: string): Partial<TrainedStyle> => STYLE_PRESETS.find((p) => p.key === key)!.style;

function catalogue(models: string[], full: boolean): Group[] {
  const net = (label: string, more: Partial<Spec>): Spec => ({ ...NET, ...more, label: `net ${label}` });
  const rules = (label: string, more: Partial<Spec>): Spec => ({ ...RULES, ...more, label: `rules ${label}` });
  const both = (label: string, more: Partial<Spec>): Spec[] => [net(label, more), rules(label, more)];
  const older = models.filter((m) => m !== "g3b").map((m): Spec => ({ label: m, brain: m }));
  const x = (s: Spec): Spec => ({ ...s, extra: true });
  const groups: Group[] = [
    { key: "brain", title: "Brain", specs: [RULES, ...older, NET] },
    {
      key: "cadence",
      title: "Decision cadence (seconds between decisions; stock is 0.37 to 0.45)",
      specs: [
        ...[0.1, 0.5, 1.0, 2.0, 3.0].map((c) => net(`cadence ${c}s`, { cadence: c })),
        ...[0.25, 0.75, 1.5].map((c) => x(net(`cadence ${c}s`, { cadence: c }))),
        ...[1.5, 3.0].map((c) => rules(`cadence ${c}s`, { cadence: c })),
        ...[0.1, 0.75].map((c) => x(rules(`cadence ${c}s`, { cadence: c }))),
        net("no reflex", { reflex: false }),
        x(net("cadence 1s, no reflex", { cadence: 1.0, reflex: false })),
        net("cadence 2s, no reflex", { cadence: 2.0, reflex: false }),
        x(rules("no reflex", { reflex: false })),
        x(rules("cadence 1.5s, no reflex", { cadence: 1.5, reflex: false })),
      ],
    },
    {
      key: "delay",
      title: "Reaction delay (the intent chosen now takes effect this much later)",
      specs: [...[0.1, 0.2, 0.35, 0.5, 0.8, 1.2].map((d) => net(`delay ${Math.round(d * 1000)}ms`, { delay: d })), ...[0.2, 0.5].map((d) => rules(`delay ${Math.round(d * 1000)}ms`, { delay: d })), x(rules("delay 1200ms", { delay: 1.2 }))],
    },
    {
      key: "blunder",
      title: "Blunders: a uniformly random legal technique with probability p per decision",
      specs: [
        ...[0.1, 0.2, 0.35, 0.5, 0.75].map((p) => net(`blunder ${Math.round(p * 100)}%`, { blunder: { p, kind: "random" } })),
        ...[0.2, 0.5].map((p) => rules(`blunder ${Math.round(p * 100)}%`, { blunder: { p, kind: "random" } })),
        { label: "random driver (blunder 100%)", brain: "rules", blunder: { p: 1, kind: "random" } },
        ...[0.1, 0.2].map((p) => net(`blunder ${Math.round(p * 100)}% held 1s`, { blunder: { p, kind: "random", hold: 1 } })),
        x(net("blunder 5% held 1s", { blunder: { p: 0.05, kind: "random", hold: 1 } })),
        x(rules("blunder 10% held 1s", { blunder: { p: 0.1, kind: "random", hold: 1 } })),
      ],
    },
    {
      key: "choice",
      title: "Softer choice from the brain's own ranking (softmax temperature T in value units, 1.0 = 100 hp; or second-best with probability p)",
      specs: [
        ...[0.02, 0.05, 0.1, 0.2, 0.4, 1.0].map((t) => net(`T=${t}`, { temp: t })),
        ...[0.5, 1.0].map((p) => net(`second-best ${Math.round(p * 100)}%`, { blunder: { p, kind: "second" } })),
        x(net("second-best 25%", { blunder: { p: 0.25, kind: "second" } })),
        rules("second rule 100%", { blunder: { p: 1, kind: "second" } }),
        x(rules("second rule 30%", { blunder: { p: 0.3, kind: "second" } })),
      ],
    },
    {
      key: "repertoire",
      title: "Repertoire: techniques removed from the build",
      specs: [
        net("no flank", { forbid: ["flank"] }),
        net("no flank or circle", { forbid: ["flank", "circle"] }),
        net("no hazard play", { forbid: HAZARD_PLAY }),
        net("no weapon calls", { forbid: WEAPON_CALLS }),
        net("no retreat or hold", { forbid: ["retreat", "hold"] }),
        net("basics only (engage, retreat, hold)", { forbid: BEYOND_BASICS }),
        net("engage only", { forbid: ALL_BUT_ENGAGE }),
        x(rules("no flank", { forbid: ["flank"] })),
        rules("no flank or circle", { forbid: ["flank", "circle"] }),
        x(rules("no hazard play", { forbid: HAZARD_PLAY })),
        x(rules("no weapon calls", { forbid: WEAPON_CALLS })),
        x(rules("no retreat or hold", { forbid: ["retreat", "hold"] })),
        rules("basics only (engage, retreat, hold)", { forbid: BEYOND_BASICS }),
        rules("engage only", { forbid: ALL_BUT_ENGAGE }),
      ],
    },
    {
      key: "points",
      title: 'Build points below stock ("flatten" rule; stock builds cost 48 to 60)',
      specs: [
        ...[6, 12, 18, 24, 36].flatMap((s) => both(`-${s} pts`, { shed: s })),
        ...both("-30 pts", { shed: 30 }).map(x),
        x(net("-12 pts (shape)", { shed: 12, shrink: "shape" })),
        x(net("-24 pts (shape)", { shed: 24, shrink: "shape" })),
      ],
    },
    {
      key: "style",
      title: "Style (trained brain only): presets, then single sliders away from the default",
      specs: [
        ...STYLE_PRESETS.filter((p) => p.key !== "balanced").map((p) => net(`style ${p.key}`, { style: p.style })),
        x(net("aggression 0.5", { style: { aggression: 0.5 } })),
        x(net("aggression 2", { style: { aggression: 2 } })),
        x(net("caution 0", { style: { caution: 0 } })),
        net("caution 2", { style: { caution: 2 } }),
        net("survival 0", { style: { survival: 0 } }),
        net("survival 2", { style: { survival: 2 } }),
        x(net("nerves 0", { style: { nerves: 0 } })),
        net("nerves 2", { style: { nerves: 2 } }),
        x(net("commitment 0", { style: { commitment: 0 } })),
        net("commitment 1", { style: { commitment: 1 } }),
        x(net("decisiveness 0.5", { style: { decisiveness: 0.5 } })),
        net("decisiveness 0", { style: { decisiveness: 0 } }),
        net("bias: timid (retreat +1, engage -1)", { style: { bias: { retreat: 1, engage: -1 } } }),
        net("bias: bull (engage +1, retreat -1)", { style: { bias: { engage: 1, retreat: -1 } } }),
      ],
    },
  ];
  const combos: { spec: Spec; base: string; parts: string[] }[] = [
    { spec: net("cadence 1s + blunder 20%", { cadence: 1, blunder: { p: 0.2, kind: "random" } }), base: "net", parts: ["net cadence 1s", "net blunder 20%"] },
    { spec: net("T=0.1 + -12 pts", { temp: 0.1, shed: 12 }), base: "net", parts: ["net T=0.1", "net -12 pts"] },
    { spec: net("delay 350ms + -12 pts", { delay: 0.35, shed: 12 }), base: "net", parts: ["net delay 350ms", "net -12 pts"] },
    { spec: x(net("cadence 1.5s + T=0.2", { cadence: 1.5, temp: 0.2 })), base: "net", parts: ["net cadence 1.5s", "net T=0.2"] },
    { spec: net("delay 350ms + blunder 20% + -12 pts", { delay: 0.35, blunder: { p: 0.2, kind: "random" }, shed: 12 }), base: "net", parts: ["net delay 350ms", "net blunder 20%", "net -12 pts"] },
    { spec: net("turtle + cadence 0.1s", { style: preset("turtle"), cadence: 0.1 }), base: "net", parts: ["net style turtle", "net cadence 0.1s"] },
    { spec: rules("blunder 20% + -12 pts", { blunder: { p: 0.2, kind: "random" }, shed: 12 }), base: "rules", parts: ["rules blunder 20%", "rules -12 pts"] },
    { spec: rules("cadence 1.5s + -18 pts", { cadence: 1.5, shed: 18 }), base: "rules", parts: ["rules cadence 1.5s", "rules -18 pts"] },
    { spec: rules("delay 500ms + blunder 50% + -24 pts", { delay: 0.5, blunder: { p: 0.5, kind: "random" }, shed: 24 }), base: "rules", parts: ["rules delay 500ms", "rules blunder 50%", "rules -24 pts"] },
  ];
  groups.push({ key: "combo", title: "Combinations, against the sum of their separate effects", specs: combos.map((c) => c.spec), combos: combos.map((c) => ({ label: c.spec.label, base: c.base, parts: c.parts })) });
  if (!full) {
    for (const g of groups) {
      g.specs = g.specs.filter((s) => !s.extra);
      if (g.combos) g.combos = g.combos.filter((c) => g.specs.some((s) => s.label === c.label));
    }
  }
  return groups;
}

/**
 * The proposed ramp, weakest first; `--phase ladder` measures it. One brain (the shipped network) and two
 * handicaps that only ever move one way down the ladder, because both were monotone for every weapon kind in
 * the knob tables: softmax temperature (how often it settles for a worse option) and build points shed.
 * Every handicapped grade also thinks once a second instead of about three times: that costs no strength
 * (cadence is flat) and halves how often the bot changes technique, so a soft choice reads as a decision the
 * driver lives with and not as a flicker. The stock rule tree sits at 0 on the field scale, between grades 6
 * and 7. A first version that let T go back down while points fell (grades 4 and 2 at T=0.2) measured as
 * evenly on the pooled scale but put its grade 4 saw above its grade 5 saw.
 */
const LADDER: { grade: number; name: string; spec: Spec }[] = [
  { grade: 1, name: "Greenhorn", spec: { ...NET, label: "net T=0.4, cadence 1s, -15 pts", temp: 0.4, cadence: 1, shed: 15 } },
  { grade: 2, name: "Rookie", spec: { ...NET, label: "net T=0.4, cadence 1s, -12 pts", temp: 0.4, cadence: 1, shed: 12 } },
  { grade: 3, name: "Novice", spec: { ...NET, label: "net T=0.3, cadence 1s, -12 pts", temp: 0.3, cadence: 1, shed: 12 } },
  { grade: 4, name: "Amateur", spec: { ...NET, label: "net T=0.3, cadence 1s, -6 pts", temp: 0.3, cadence: 1, shed: 6 } },
  { grade: 5, name: "Journeyman", spec: { ...NET, label: "net T=0.3, cadence 1s", temp: 0.3, cadence: 1 } },
  { grade: 6, name: "Regular", spec: { ...NET, label: "net T=0.2, cadence 1s", temp: 0.2, cadence: 1 } },
  { grade: 7, name: "Veteran", spec: { ...NET, label: "net T=0.1, cadence 1s", temp: 0.1, cadence: 1 } },
  { grade: 8, name: "Contender", spec: { ...NET, label: "net T=0.06, cadence 1s", temp: 0.06, cadence: 1 } },
  { grade: 9, name: "Champion", spec: NET },
];

/**
 * Settings tried on the way to the ladder (`--phase candidates`: the field only, which is quick). Two knobs
 * the tables showed to be monotone for every weapon kind, softmax temperature and build points, with a one
 * second cadence where the bot should live with a choice instead of flickering between techniques.
 */
const CANDIDATES: Spec[] = [
  ...[0.06, 0.12, 0.2, 0.3, 0.5].map((t): Spec => ({ ...NET, label: `net T=${t}`, temp: t })),
  ...[0.06, 0.12, 0.2, 0.3].map((t): Spec => ({ ...NET, label: `net T=${t}, cadence 1s`, temp: t, cadence: 1 })),
  { ...NET, label: "net T=0.2, -12 pts", temp: 0.2, shed: 12 },
  { ...NET, label: "net T=0.2, -18 pts", temp: 0.2, shed: 18 },
  { ...NET, label: "net T=0.3, -24 pts", temp: 0.3, shed: 24 },
  { ...NET, label: "net T=0.3, -36 pts", temp: 0.3, shed: 36 },
  { ...NET, label: "net T=0.12, cadence 1s, -18 pts", temp: 0.12, cadence: 1, shed: 18 },
  { ...NET, label: "net T=0.2, cadence 1s, -24 pts", temp: 0.2, cadence: 1, shed: 24 },
  { ...NET, label: "net T=0.3, cadence 1s, -36 pts", temp: 0.3, cadence: 1, shed: 36 },
  { ...NET, label: "net T=0.5, -36 pts", temp: 0.5, shed: 36 },
  // Second round: both knobs moving one way only, to see whether the lower grades can avoid T going back down.
  { ...NET, label: "net T=0.3, cadence 1s, -6 pts", temp: 0.3, cadence: 1, shed: 6 },
  { ...NET, label: "net T=0.3, cadence 1s, -9 pts", temp: 0.3, cadence: 1, shed: 9 },
  { ...NET, label: "net T=0.3, cadence 1s, -15 pts", temp: 0.3, cadence: 1, shed: 15 },
  { ...NET, label: "net T=0.3, cadence 1s, -18 pts", temp: 0.3, cadence: 1, shed: 18 },
  { ...NET, label: "net T=0.4, cadence 1s, -12 pts", temp: 0.4, cadence: 1, shed: 12 },
  { ...NET, label: "net T=0.4, cadence 1s, -15 pts", temp: 0.4, cadence: 1, shed: 15 },
];

/* ------------------------------------------------------------------------------------------------ */
/* Builds                                                                                            */
/* ------------------------------------------------------------------------------------------------ */

/** Copied from scripts/companion-fights.ts ("flatten" and "shape"), which runs on import and cannot be imported. */
function dropTechniquesUntil(b: BotBuild, budget: number) {
  while (costOf(b).total > budget) {
    let pick = -1;
    for (let i = 0; i < b.techniques.length; i++) {
      const m = b.techniques[i];
      const c = TECHNIQUE_BY_M[m]?.cost ?? 0;
      if (m === "engage" || c === 0) continue;
      if (pick < 0 || c >= (TECHNIQUE_BY_M[b.techniques[pick]]?.cost ?? 0)) pick = i;
    }
    if (pick < 0) break;
    const gone = b.techniques[pick];
    b.techniques.splice(pick, 1);
    b.logic.rules = b.logic.rules.filter((r) => r.maneuver !== gone);
  }
}
function flatten(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  while (costOf(b).total > budget) {
    let pick: (typeof PART_KEYS)[number] | null = null;
    for (const k of PART_KEYS) if (b.levels[k] > 0 && (pick === null || b.levels[k] >= b.levels[pick])) pick = k;
    if (pick === null) break;
    b.levels[pick]--;
  }
  dropTechniquesUntil(b, budget);
  return b;
}
function shape(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  for (let s = 100; s >= 0; s--) {
    for (const k of PART_KEYS) b.levels[k] = Math.round((stock.levels[k] * s) / 100);
    if (costOf(b).total <= budget) break;
  }
  const COST = [0, 1, 3, 6, 10, 15];
  for (;;) {
    const left = budget - costOf(b).total;
    let pick: (typeof PART_KEYS)[number] | null = null;
    for (const k of PART_KEYS) {
      const gap = stock.levels[k] - b.levels[k];
      if (gap <= 0 || COST[b.levels[k] + 1] - COST[b.levels[k]] > left) continue;
      if (pick === null || gap > stock.levels[pick] - b.levels[pick]) pick = k;
    }
    if (pick === null) break;
    b.levels[pick]++;
  }
  dropTechniquesUntil(b, budget);
  return b;
}

/** The build a setting drives. `alt` changes the last letter of the name so a mirror has two ids of one length. */
function buildFor(spec: Spec, kind: BotKind, alt: boolean): BotBuild {
  const stock = stockBuild(kind);
  let b = stock;
  if (spec.shed) {
    const budget = costOf(stock).total - spec.shed;
    b = spec.shrink === "shape" ? shape(stock, budget) : flatten(stock, budget);
    if (costOf(b).total > budget) throw new Error(`${kind} at ${budget}: could not get under budget`);
  }
  if (spec.forbid) b.techniques = b.techniques.filter((m) => m === "engage" || !spec.forbid!.includes(m));
  const errors = validateBuild(b).filter((p) => p.level === "error");
  if (errors.length) throw new Error(`${spec.label}/${kind}: ${errors.map((e) => e.text).join("; ")}`);
  // The controller's circling direction reads the id's length, so the other name keeps the length.
  if (alt) b.name = b.name.slice(0, -1) + (b.name.endsWith("X") ? "Y" : "X");
  return b;
}
const forbidIsNoop = (spec: Spec, kind: BotKind) => !!spec.forbid && !stockBuild(kind).techniques.some((m) => m !== "engage" && spec.forbid!.includes(m));

/* ------------------------------------------------------------------------------------------------ */
/* Seats: a setting turned into a policy plus what the match loop must do for it                     */
/* ------------------------------------------------------------------------------------------------ */

let MODEL_PATHS: Record<string, string> = {};
const nets = new Map<string, TrainedNet>();
function netOf(key: string): TrainedNet {
  let n = nets.get(key);
  if (!n) {
    const path = MODEL_PATHS[key];
    if (!path) throw new Error(`no model file for "${key}"`);
    nets.set(key, (n = new TrainedNet(JSON.parse(readFileSync(path, "utf8")) as ModelFile)));
  }
  return n;
}

interface Seat {
  policy: Policy;
  cadence?: number;
  reflex: boolean;
  /** Intents waiting out the reaction delay, oldest first. */
  queue: { at: number; intent: Intent }[] | null;
}

const HOLDING: Maneuver[] = ["crush", "drag_to_pit", "drag_to_saws", "release"];

/** The rule tree's second choice: the next matching rule that asks for a different technique than the first. */
function secondRule(bot: Bot, world: World): Intent {
  const build = bot.def.build;
  const s = sense(bot, world.bots, world.fightTime, world.timeLeft);
  const c = makeContext(build.logic, s.facts);
  if (s.facts.opponents.length === 0) return intentOf(null, "hold", 0, "nobody left", "none");
  const installed = new Set(build.techniques);
  let first: Maneuver | null = null;
  for (const r of build.logic.rules) {
    if (!installed.has(r.maneuver) || !r.when.every((cond) => evalCondition(cond, c))) continue;
    if (first === null) {
      first = r.maneuver;
      continue;
    }
    if (r.maneuver === first) continue;
    const target = pickTarget(r.target, c);
    return intentOf(target?.name ?? c.target?.name ?? null, r.maneuver, c.threat ? r.dangerIfThreat : r.danger, `second choice: ${r.id}`, r.id);
  }
  return intentOf(c.target?.name ?? null, "engage", c.threat ? 0.5 : 0.1, "second choice: engage", "default");
}

function makeSeat(spec: Spec, seed: number): Seat {
  const rng = makeRng(seed);
  const net = spec.brain === "rules" ? null : netOf(spec.brain);
  const style: TrainedStyle = { ...DEFAULT_STYLE, ...spec.style };
  let pin: { intent: Intent; until: number } | null = null;

  const think: Policy = (bot, world) => {
    if (pin && world.fightTime < pin.until) return pin.intent;
    pin = null;
    let intent: Intent;
    let scored: Scored[] = [];
    if (net) {
      const d = decideTrained(net, bot, world, style, rng);
      intent = d.intent;
      scored = d.scored;
      if (spec.temp && scored.length > 1) {
        // Softmax over the style-weighted values, best first.
        const best = scored[0].value;
        const p = scored.map((c) => Math.exp((c.value - best) / spec.temp!));
        let r = rng.next() * p.reduce((a, b) => a + b, 0);
        let pick = 0;
        while (pick < p.length - 1 && r > p[pick]) r -= p[pick++];
        intent = swap(bot, intent, scored[pick].maneuver, scored[pick].target, `T=${spec.temp}`);
      }
    } else intent = baselinePolicy(bot, world);

    const bl = spec.blunder;
    if (bl && rng.next() < bl.p) {
      if (bl.kind === "random") {
        const legal = availableManeuvers(bot.def.build, sense(bot, world.bots, world.fightTime, world.timeLeft));
        intent = swap(bot, intent, legal[Math.floor(rng.next() * legal.length)], intent.target, "blunder");
      } else if (net) {
        if (scored.length > 1) intent = swap(bot, intent, scored[1].maneuver, scored[1].target, "second best");
      } else intent = secondRule(bot, world);
      if (bl.hold) pin = { intent, until: world.fightTime + bl.hold };
    }
    return intent;
  };

  const queue: Seat["queue"] = spec.delay ? [] : null;
  const policy: Policy = queue
    ? (bot, world) => {
        queue.push({ at: world.fightTime + spec.delay!, intent: think(bot, world) });
        return bot.intent; // unchanged until the match loop applies what is due
      }
    : think;
  return { policy, cadence: spec.cadence, reflex: spec.reflex !== false, queue };
}

function swap(bot: Bot, intent: Intent, maneuver: Maneuver, target: string | null, why: string): Intent {
  const t = bot.holding && HOLDING.includes(maneuver) ? bot.holding.id : target;
  return { ...intent, maneuver, target: t, probabilities: { [maneuver]: 1 }, note: `${why}: ${maneuver}` };
}

/** A Driver in which a bot may have its own decision cadence. */
class SeatDriver extends Driver {
  cad = new Map<string, number>();
  override cadenceOf(b: Bot): number {
    return this.cad.get(b.id) ?? b.def.stats.cadence;
  }
}

interface MatchOut {
  /** Side H's score: 1, 0.5 or 0. */
  score: number;
  length: number;
  judged: boolean;
  /** Judged with both bots above 90% health. */
  untouched: boolean;
  lowDmg: boolean;
  selfPit: boolean;
  refSelfPit: boolean;
  pitted: boolean;
  dmgH: number;
  dmgR: number;
  decisions: number;
  man: number[];
  ticks: number;
  /** Ticks on which the bot's technique differed from the tick before: how restless it looks. */
  switches: number;
  hp: number[];
}

/**
 * One match. Equivalent to `Driver.start(lineup, seed, policyFor, { nudges: true }).run()` when no seat has
 * a handicap (checked at startup); the nudges are done here so a seat can go without them.
 */
function playMatch(lineup: { def: BotDef; seat: Seat }[], seed: number, hId: string): MatchOut {
  const w = new World(
    lineup.map((x) => x.def),
    seed,
  );
  const seats = new Map(lineup.map((x) => [x.def.name, x.seat]));
  const d = new SeatDriver(w, (bot) => seats.get(bot.id)!.policy, {});
  for (const [id, s] of seats) if (s.cadence !== undefined) d.cad.set(id, s.cadence);
  w.bots.forEach((b, i) => d.timers.set(b.id, (((seed * 7 + i * 13) % 10) / 10) * d.cadenceOf(b)));
  const h = w.bot(hId)!;
  const r = w.bots.find((b) => b !== h)!;
  const man = new Array<number>(MANEUVERS.length).fill(0);
  let ticks = 0;
  let switches = 0;
  let last: Maneuver | null = null;
  let selfPit = false;
  let refSelfPit = false;
  while (!d.over) {
    const events = d.step();
    for (const e of events) {
      if (e.type === "pitted" && e.by === null) {
        if (e.bot === hId) selfPit = true;
        else refSelfPit = true;
      }
      if (w.phase === "fighting") {
        for (const b of w.bots) if (b.alive && seats.get(b.id)!.reflex && isUrgent(e, b)) d.timers.set(b.id, Math.min(d.timers.get(b.id)!, 0.08));
      }
    }
    for (const b of w.bots) {
      const q = seats.get(b.id)!.queue;
      if (!q) continue;
      while (q.length && q[0].at <= w.fightTime) {
        const due = q.shift()!;
        if (b.alive) b.intent = due.intent;
      }
    }
    if (w.phase === "fighting" && h.alive) {
      man[MANEUVER_INDEX[h.intent.maneuver] ?? 0]++;
      ticks++;
      if (last !== null && h.intent.maneuver !== last) switches++;
      last = h.intent.maneuver;
    }
  }
  const res = w.result;
  const judged = res?.reason === "judges";
  return {
    score: !res || res.winner === null ? 0.5 : res.winner === hId ? 1 : 0,
    length: w.fightTime,
    judged,
    untouched: judged && w.bots.every((b) => b.hpFrac > 0.9),
    lowDmg: h.stats.damageDealt < 0.05 * r.def.stats.hp,
    selfPit,
    refSelfPit,
    pitted: h.eliminated === "pitted",
    dmgH: h.stats.damageDealt,
    dmgR: r.stats.damageDealt,
    decisions: h.stats.decisions,
    man,
    ticks,
    switches,
    hp: w.bots.map((b) => b.hp),
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* Cells                                                                                             */
/* ------------------------------------------------------------------------------------------------ */

interface Cell {
  key: string;
  h: Spec;
  r: Spec;
  hKind: BotKind;
  rKind: BotKind;
  seedArg: number;
  pairs: number;
}
interface Agg {
  penta: Penta;
  n: number;
  score: number;
  judged: number;
  untouched: number;
  lowDmg: number;
  selfPit: number;
  refSelfPit: number;
  pitted: number;
  dmgH: number;
  dmgR: number;
  decisions: number;
  lengths: number[];
  man: number[];
  ticks: number;
  switches: number;
}
const emptyAgg = (): Agg => ({ penta: emptyPenta(), n: 0, score: 0, judged: 0, untouched: 0, lowDmg: 0, selfPit: 0, refSelfPit: 0, pitted: 0, dmgH: 0, dmgR: 0, decisions: 0, lengths: [], man: new Array<number>(MANEUVERS.length).fill(0), ticks: 0, switches: 0 });
function addMatch(a: Agg, m: MatchOut) {
  a.n++;
  a.score += m.score;
  a.judged += +m.judged;
  a.untouched += +m.untouched;
  a.lowDmg += +m.lowDmg;
  a.selfPit += +m.selfPit;
  a.refSelfPit += +m.refSelfPit;
  a.pitted += +m.pitted;
  a.dmgH += m.dmgH;
  a.dmgR += m.dmgR;
  a.decisions += m.decisions;
  a.lengths.push(m.length);
  for (let i = 0; i < a.man.length; i++) a.man[i] += m.man[i];
  a.ticks += m.ticks;
  a.switches += m.switches;
}
function merge(xs: Agg[]): Agg {
  const out = emptyAgg();
  for (const x of xs) {
    for (let i = 0; i < 5; i++) out.penta[i] += x.penta[i];
    out.n += x.n;
    out.score += x.score;
    out.judged += x.judged;
    out.untouched += x.untouched;
    out.lowDmg += x.lowDmg;
    out.selfPit += x.selfPit;
    out.refSelfPit += x.refSelfPit;
    out.pitted += x.pitted;
    out.dmgH += x.dmgH;
    out.dmgR += x.dmgR;
    out.decisions += x.decisions;
    out.lengths.push(...x.lengths);
    for (let i = 0; i < out.man.length; i++) out.man[i] += x.man[i];
    out.ticks += x.ticks;
    out.switches += x.switches;
  }
  return out;
}

const cellKey = (h: string, r: string, hKind: string, rKind: string, seedArg: number) => `${h}|${r}|${hKind}|${rKind}|${seedArg}`;
const mix32 = (a: number, b: number) => (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;

function playCell(c: Cell): Agg {
  const a = emptyAgg();
  const mirror = c.hKind === c.rKind;
  const hDef = defFromBuild({ ...buildFor(c.h, c.hKind, mirror), id: "slot-0" });
  const rDef = defFromBuild({ ...buildFor(c.r, c.rKind, false), id: "slot-1" });
  for (let p = 0; p < c.pairs; p++) {
    const seed = c.seedArg * 1_000_000 + p;
    const s: number[] = [];
    for (let half = 0; half < 2; half++) {
      const hs = { def: hDef, seat: makeSeat(c.h, mix32(seed, half * 2 + 1)) };
      const rs = { def: rDef, seat: makeSeat(c.r, mix32(seed, half * 2 + 2)) };
      const m = playMatch(half === 0 ? [hs, rs] : [rs, hs], seed, hDef.name);
      addMatch(a, m);
      s.push(m.score);
    }
    a.penta[pentaIndex(s[0], s[1])]++;
  }
  return a;
}

/* ------------------------------------------------------------------------------------------------ */
/* Worker pool                                                                                       */
/* ------------------------------------------------------------------------------------------------ */

if (!isMainThread && (workerData as { ladderWorker?: boolean } | null)?.ladderWorker) {
  MODEL_PATHS = (workerData as { models: Record<string, string> }).models;
  parentPort!.on("message", (job: { id: number; cell: Cell }) => parentPort!.postMessage({ id: job.id, out: playCell(job.cell) }));
}

async function runCells(cells: Cell[], workers: number, label: string): Promise<Map<string, Agg>> {
  const out = new Map<string, Agg>();
  if (!cells.length) return out;
  // Longest cells first, so the tail of the run is short jobs and no worker is left holding a big one.
  cells = cells.slice().sort((a, b) => b.pairs - a.pairs);
  const total = cells.reduce((a, c) => a + c.pairs * 2, 0);
  const t0 = Date.now();
  let next = 0;
  let done = 0;
  let matches = 0;
  let shown = 0;
  await new Promise<void>((resolve, reject) => {
    const pool: Worker[] = [];
    const feed = (w: Worker) => {
      if (next < cells.length) w.postMessage({ id: next, cell: cells[next++] });
    };
    for (let i = 0; i < Math.min(workers, cells.length); i++) {
      const w = new Worker(new URL(import.meta.url), { workerData: { ladderWorker: true, models: MODEL_PATHS } });
      w.on("message", (m: { id: number; out: Agg }) => {
        out.set(cells[m.id].key, m.out);
        done++;
        if (done === cells.length) {
          void Promise.all(pool.map((x) => x.terminate())).then(() => resolve());
          return;
        }
        matches += cells[m.id].pairs * 2;
        if (Math.floor((50 * matches) / total) > shown) {
          shown = Math.floor((50 * matches) / total);
          process.stderr.write(`  ${label}: ${matches}/${total} matches, ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
        }
        feed(w);
      });
      w.on("error", reject);
      pool.push(w);
      feed(w);
    }
  });
  return out;
}

/* ------------------------------------------------------------------------------------------------ */
/* Reporting                                                                                         */
/* ------------------------------------------------------------------------------------------------ */

const pct = (x: number, d = 0) => `${(100 * x).toFixed(d)}%`;
const sgn = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x))}`;
const CLAMP = 800;
/** Elo of a win share over n matches; a share at 0 or 1 is reported as beyond ±800. */
function eloText(score: number, n: number): string {
  if (!n) return "n/a";
  const e = eloFromScore(score);
  if (e > CLAMP || score >= 1 - 0.25 / n) return `>+${CLAMP}`;
  if (e < -CLAMP || score <= 0.25 / n) return `<−${CLAMP}`;
  return sgn(e);
}
function eloCI(a: Agg): string {
  const s = summarize(a.penta);
  const lo = Math.max(-CLAMP, Math.round(s.eloLo));
  const hi = Math.min(CLAMP, Math.round(s.eloHi));
  return `${eloText(s.score, a.n)} [${sgn(lo)}, ${sgn(hi)}]`;
}
const medianOf = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = xs.slice().sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};
function table(head: string[], rows: string[][]) {
  console.log(`| ${head.join(" | ")} |`);
  console.log(`|${head.map(() => " --- ").join("|")}|`);
  for (const r of rows) console.log(`| ${r.join(" | ")} |`);
  console.log("");
}
/** Technique changes per ten seconds of fighting. */
const restless = (a: Agg) => (a.ticks ? (a.switches / a.ticks) * 600 : 0);
function topManeuvers(a: Agg, k = 4): string {
  return a.man
    .map((t, i) => ({ m: MANEUVERS[i], t }))
    .filter((x) => x.t > 0)
    .sort((x, y) => y.t - x.t)
    .slice(0, k)
    .map((x) => `${x.m} ${pct(x.t / (a.ticks || 1))}`)
    .join(", ");
}

/* ------------------------------------------------------------------------------------------------ */
/* Main                                                                                              */
/* ------------------------------------------------------------------------------------------------ */

function discoverModels(extra: string): Record<string, string> {
  const here = fileURLToPath(new URL("..", import.meta.url));
  const out: Record<string, string> = {};
  const shipped = `${here}public/models/trained-brain.json`;
  if (existsSync(shipped)) out.g3b = shipped;
  for (const name of ["iter0", "iter1", "iter2"]) {
    // data/models is gitignored; the trained-brain worktree is where the manual iterations were made.
    for (const dir of [`${here}data/models`, `${here}../trained-brain/data/models`, `${here}../../../data/models`]) {
      if (!out[name] && existsSync(`${dir}/${name}.json`)) out[name] = `${dir}/${name}.json`;
    }
  }
  for (const kv of extra.split(",").filter(Boolean)) {
    const [k, v] = kv.split("=");
    out[k] = v;
  }
  for (const [k, p] of Object.entries(out)) {
    try {
      new TrainedNet(JSON.parse(readFileSync(p, "utf8")) as ModelFile);
    } catch (e) {
      console.log(`model ${k} at ${p} does not load: ${(e as Error).message}`);
      delete out[k];
    }
  }
  return out;
}

/** The match loop above must replay the stock Driver exactly when nobody is handicapped. */
function selfCheck() {
  let checked = 0;
  for (const kind of ["saw", "grabber", "ram", "torch"] as BotKind[]) {
    for (const seed of [3, 7_000_011]) {
      const hDef = defFromBuild({ ...buildFor(NET, kind, true), id: "slot-0" });
      const rDef = defFromBuild({ ...buildFor(RULES, kind, false), id: "slot-1" });
      const mine = playMatch(
        [
          { def: hDef, seat: makeSeat(NET, 1) },
          { def: rDef, seat: makeSeat(RULES, 2) },
        ],
        seed,
        hDef.name,
      );
      const pol = trainedPolicy(netOf("g3b"), { style: DEFAULT_STYLE, seed: 1 });
      const w = Driver.start([hDef, rDef], seed, (b) => (b.id === hDef.name ? pol : baselinePolicy), { nudges: true }).run();
      if (w.fightTime !== mine.length || w.bots.some((b, i) => b.hp !== mine.hp[i])) throw new Error(`self-check failed: ${kind} seed ${seed} does not replay the stock Driver`);
      checked++;
    }
  }
  console.log(`self-check: ${checked} matches replay the stock Driver (nudges on) tick for tick.`);
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (k: string, d: string) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d;
  };
  const phase = opt("phase", "knobs");
  const pairs = Number(opt("pairs", "80"));
  const seeds = opt("seeds", "7,11").split(",").map(Number);
  const kinds = (opt("kinds", BOT_KINDS.join(",")).split(",") as BotKind[]).filter((k) => BOT_KINDS.includes(k));
  const workers = Number(opt("workers", String(Math.max(1, cpus().length - 2))));
  const outPath = opt("out", "");
  MODEL_PATHS = discoverModels(opt("models", ""));
  const haveNet = !!MODEL_PATHS.g3b;
  const models = Object.keys(MODEL_PATHS);
  const t00 = Date.now();
  console.log(`difficulty-ladder: phase ${phase}, ${pairs} side-swapped pairs (${2 * pairs} matches) per cell and seed, seeds ${seeds.join(" and ")}, kinds ${kinds.join(" ")}, ${workers} workers.`);
  console.log(`models: ${models.map((m) => `${m} = ${MODEL_PATHS[m]}`).join("; ") || "none found"}`);
  if (!haveNet) console.log("the shipped network did not load: trained-brain settings and the net reference are skipped.");
  if (haveNet) selfCheck();
  const refs = haveNet ? [RULES, NET] : [RULES];
  const dump: Record<string, unknown> = { pairs, seeds, kinds, models: MODEL_PATHS };

  const cellsFor = (specs: Spec[], against: Spec[]): Cell[] => {
    const cells: Cell[] = [];
    for (const h of specs) for (const r of against) for (const k of kinds) for (const s of seeds) cells.push({ key: cellKey(h.label, r.label, k, k, s), h, r, hKind: k, rKind: k, seedArg: s, pairs });
    return cells;
  };
  const dedupe = (cells: Cell[]) => [...new Map(cells.map((c) => [c.key, c])).values()];
  // The field: a setting's bot of each kind against a stock rule-tree bot of every kind (its own included).
  const doField = opt("field", "1") !== "0";
  const fieldPairs = Number(opt("field-pairs", String(Math.max(10, Math.round(pairs / 80) * 10))));
  // Driver.start staggers first decisions by (seed * 7 + seat * 13) % 10, so the seed's last digit is a setting of
  // the match. Both seat orders of a pair share a seed, and a cell is a run of consecutive seeds: a multiple of ten
  // pairs gives every seating every stagger equally often.
  if (pairs % 10 || fieldPairs % 10) throw new Error("--pairs and --field-pairs must be multiples of 10 (see the stagger note in main)");
  const fieldCellsFor = (specs: Spec[]): Cell[] => {
    const cells: Cell[] = [];
    for (const h of specs) for (const hk of kinds) for (const rk of BOT_KINDS) for (const sd of seeds) cells.push({ key: cellKey(h.label, "field", hk, rk, sd), h, r: RULES, hKind: hk, rKind: rk, seedArg: sd, pairs: fieldPairs });
    return cells;
  };
  const fieldOf = (res: Map<string, Agg>, h: string, ks: BotKind[] = kinds) => merge(ks.flatMap((hk) => BOT_KINDS.flatMap((rk) => seeds.map((s) => res.get(cellKey(h, "field", hk, rk, s))!))).filter(Boolean));
  /** Elo against the field, minus what the stock rule-tree bot of the same kinds scores against it. */
  const fieldEloOf = (res: Map<string, Agg>, h: string, ks: BotKind[] = kinds) => {
    const a = fieldOf(res, h, ks);
    const b = fieldOf(res, "rules", ks);
    return a.n && b.n ? eloFromScore(a.score / a.n) - eloFromScore(b.score / b.n) : NaN;
  };

  /* ---------------------------------------------------------------------------------------------- */
  if (phase === "league" || phase === "all") {
    const t0 = Date.now();
    const n = Number(opt("league-pairs", "1500"));
    console.log(`\n## League format: four bots, two per brain, mixed stock and random builds, ${n} side-swapped pairs each (scripts/league/arena.ts playPair)\n`);
    const pool = new Pool(workers);
    const rows: string[][] = [];
    const league: Record<string, unknown> = {};
    for (const m of models) {
      const seedList = Array.from({ length: n }, (_, i) => 7_000_000 + i);
      const res = await pool.run(MODEL_PATHS[m], "baseline", seedList, "mixed");
      const penta = emptyPenta();
      for (const r of res) penta[pentaIndex(r.s[0], r.s[1])]++;
      const s = summarize(penta);
      const stock = res.filter((r) => r.stock);
      const rnd = res.filter((r) => !r.stock);
      const share = (xs: typeof res) => xs.reduce((a, r) => a + r.s[0] + r.s[1], 0) / (2 * xs.length || 1);
      rows.push([m, pct(s.score, 1), `${sgn(s.elo)} [${sgn(s.eloLo)}, ${sgn(s.eloHi)}]`, pct(share(stock), 1), pct(share(rnd), 1)]);
      league[m] = { score: s.score, elo: s.elo, lo: s.eloLo, hi: s.eloHi, stock: share(stock), random: share(rnd) };
    }
    await pool.close();
    table(["model", "win share vs rule trees", "Elo [95%]", "stock rosters", "random rosters"], rows);
    console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    dump.league = league;
  }

  /* ---------------------------------------------------------------------------------------------- */
  if (phase === "knobs" || phase === "all") {
    const t0 = Date.now();
    const want = opt("knobs", "").split(",").filter(Boolean);
    const full = opt("full", "0") === "1";
    const groups = catalogue(models, full)
      .filter((g) => !want.length || want.includes(g.key))
      .map((g) => ({ ...g, specs: g.specs.filter((s) => s.brain === "rules" || MODEL_PATHS[s.brain]) }));
    // Combinations are compared with their parts, so the parts are always measured.
    const all = catalogue(models, true).flatMap((g) => g.specs);
    const needed = new Map<string, Spec>([RULES, ...(haveNet ? [NET] : [])].map((s) => [s.label, s]));
    for (const g of groups) {
      for (const s of g.specs) needed.set(s.label, s);
      for (const c of g.combos ?? []) for (const p of [c.base, ...c.parts]) needed.set(p, all.find((s) => s.label === p)!);
    }
    const specs = [...needed.values()].filter((s) => s && (s.brain === "rules" || MODEL_PATHS[s.brain]));
    // Rule-tree settings skip the net reference unless asked: they lose to it heavily and cost the most to play.
    const netToo = (s: Spec) => s.brain !== "rules" || s.label === "rules" || opt("rules-vs-net", "0") === "1";
    const cells = dedupe([...cellsFor(specs, [RULES]), ...(haveNet ? cellsFor(specs.filter(netToo), [NET]) : []), ...(doField ? fieldCellsFor(specs) : [])]);
    const played = cells.reduce((a, c) => a + c.pairs * 2, 0);
    console.log(`\nknobs: ${specs.length} settings, ${cells.length} cells, ${played} matches.`);
    const res = await runCells(cells, workers, "knobs");
    const secs = (Date.now() - t0) / 1000;
    const get = (h: string, r: string, ks: BotKind[] = kinds, ss: number[] = seeds) => merge(ks.flatMap((k) => ss.map((s) => res.get(cellKey(h, r, k, k, s))!)).filter(Boolean));
    const netElo = haveNet ? summarize(get("net", "rules").penta).elo : 0;

    console.log(`\n# Knob tables\n`);
    console.log(
      `Win share is the handicapped bot's, a draw counting half, pooled over ${kinds.length} weapon kinds; one column per seed (${pairs * 2 * kinds.length} matches each). Elo is from the pooled share with a 95% interval. "implied" is the Elo against the net plus the net's own ${sgn(netElo)} over the rule tree: where it disagrees with the direct figure, strength is not one number. "field" is the same bot against stock rule-tree bots of all seven kinds (${fieldPairs * 2 * seeds.length} matches a pairing), as Elo over what the stock rule-tree bot scores there. Judged, median length, no-damage and self-pit are from the mirror matches against the rule-tree reference.\n`,
    );
    const pooledElo: Record<string, number> = {};
    const settingDump: Record<string, unknown> = {};
    for (const g of groups) {
      console.log(`## ${g.title}\n`);
      const rowsFor = g.key === "brain" ? g.specs : [RULES, ...(haveNet ? [NET] : []), ...g.specs.filter((s) => s.label !== "rules" && s.label !== "net")];
      const main: string[][] = [];
      const perKind: string[][] = [];
      for (const s of rowsFor) {
        const vr = get(s.label, "rules");
        const sr = summarize(vr.penta);
        pooledElo[s.label] = sr.elo;
        const row = [s.label, seeds.map((x) => pct(get(s.label, "rules", kinds, [x]).score / (get(s.label, "rules", kinds, [x]).n || 1), 1)).join(" / "), eloCI(vr)];
        let vn: Agg | null = null;
        if (haveNet) {
          vn = get(s.label, "net");
          const sn = summarize(vn.penta);
          if (vn.n) row.push(seeds.map((x) => pct(get(s.label, "net", kinds, [x]).score / (get(s.label, "net", kinds, [x]).n || 1), 1)).join(" / "), eloCI(vn), sgn(sn.elo + netElo));
          else row.push("not played", "", "");
        }
        const fa = doField ? fieldOf(res, s.label) : null;
        if (fa) row.push(sgn(fieldEloOf(res, s.label)));
        row.push(pct(vr.judged / vr.n), `${medianOf(vr.lengths).toFixed(0)} s`, pct(vr.lowDmg / vr.n), pct(vr.selfPit / vr.n, 1));
        main.push(row);
        const pk = [s.label];
        const kd: Record<string, unknown> = {};
        for (const k of kinds) {
          const a = get(s.label, "rules", [k]);
          const b = haveNet ? get(s.label, "net", [k]) : null;
          const noop = forbidIsNoop(s, k) ? " =" : "";
          const fk = doField ? fieldOf(res, s.label, [k]) : null;
          pk.push(`${eloText(a.score / a.n, a.n)}${b ? ` / ${b.n ? eloText(b.score / b.n, b.n) : "–"}` : ""}${fk ? ` / ${sgn(fieldEloOf(res, s.label, [k]))}` : ""}${noop}`);
          kd[k] = { vsRules: a.score / a.n, vsNet: b && b.n ? b.score / b.n : null, field: fk ? fk.score / fk.n : null, fieldElo: fk ? fieldEloOf(res, s.label, [k]) : null, fieldJudged: fk ? fk.judged / fk.n : null, fieldLowDmg: fk ? fk.lowDmg / fk.n : null, fieldSelfPit: fk ? fk.selfPit / fk.n : null, judged: a.judged / a.n, untouched: a.untouched / a.n, median: medianOf(a.lengths), lowDmg: a.lowDmg / a.n, selfPit: a.selfPit / a.n, n: a.n };
        }
        perKind.push(pk);
        settingDump[s.label] = {
          spec: s,
          vsRules: { score: sr.score, elo: sr.elo, lo: sr.eloLo, hi: sr.eloHi, se: sr.se, n: vr.n, bySeed: seeds.map((x) => get(s.label, "rules", kinds, [x]).score / (get(s.label, "rules", kinds, [x]).n || 1)) },
          vsNet: vn && vn.n ? { score: summarize(vn.penta).score, elo: summarize(vn.penta).elo, n: vn.n, judged: vn.judged / vn.n, median: medianOf(vn.lengths), lowDmg: vn.lowDmg / vn.n, selfPit: vn.selfPit / vn.n } : null,
          field: fa ? { score: fa.score / fa.n, elo: fieldEloOf(res, s.label), se: summarize(fa.penta).se, n: fa.n, judged: fa.judged / fa.n, median: medianOf(fa.lengths), lowDmg: fa.lowDmg / fa.n, selfPit: fa.selfPit / fa.n, pitted: fa.pitted / fa.n, maneuvers: topManeuvers(fa, 6) } : null,
          judged: vr.judged / vr.n,
          untouched: vr.untouched / vr.n,
          median: medianOf(vr.lengths),
          lowDmg: vr.lowDmg / vr.n,
          selfPit: vr.selfPit / vr.n,
          refSelfPit: vr.refSelfPit / vr.n,
          pitted: vr.pitted / vr.n,
          dmgH: vr.dmgH / vr.n,
          dmgR: vr.dmgR / vr.n,
          maneuvers: topManeuvers(vr, 6),
          kinds: kd,
        };
      }
      table(
        ["setting", `vs rules, seeds ${seeds.join(" / ")}`, "Elo vs rules [95%]", ...(haveNet ? [`vs net, seeds ${seeds.join(" / ")}`, "Elo vs net [95%]", "implied"] : []), ...(doField ? ["field"] : []), "judged", "median", "no damage", "self-pit"],
        main,
      );
      console.log(`Per weapon kind, Elo vs rules${haveNet ? " / vs net" : ""}${doField ? " / in the field" : ""} (${pairs * 2 * seeds.length} mirror matches a cell; "=" marks a kind the setting does not change):\n`);
      table(["setting", ...kinds], perKind);
      if (g.combos) {
        const rows: string[][] = [];
        for (const c of g.combos) {
          if (pooledElo[c.label] === undefined) continue;
          const e = (l: string) => summarize(get(l, "rules").penta).elo;
          const base = e(c.base);
          const predicted = base + c.parts.reduce((a, p) => a + (e(p) - base), 0);
          let vsNet = "";
          if (haveNet) {
            const en = (l: string) => summarize(get(l, "net").penta).elo;
            const bn = en(c.base);
            const pn = bn + c.parts.reduce((a, p) => a + (en(p) - bn), 0);
            vsNet = get(c.label, "net").n ? `${sgn(en(c.label))} measured, ${sgn(pn)} summed` : "not played";
          }
          const fe = (l: string) => fieldEloOf(res, l);
          const fld = doField ? `${sgn(fe(c.label))} measured, ${sgn(fe(c.base) + c.parts.reduce((a, p) => a + (fe(p) - fe(c.base)), 0))} summed` : "";
          rows.push([c.label, c.parts.map((p) => `${p} ${sgn(e(p) - base)}`).join("; "), sgn(predicted), sgn(e(c.label)), sgn(e(c.label) - predicted), ...(haveNet ? [vsNet] : []), ...(doField ? [fld] : [])]);
        }
        console.log("Additivity (Elo vs rules; each part's effect is its own Elo minus its base brain's):\n");
        table(["combination", "parts (effect each)", "sum of parts", "measured", "measured − sum", ...(haveNet ? ["vs net"] : []), ...(doField ? ["in the field"] : [])], rows);
      }
    }

    // One scale from both references: Bradley-Terry over every pairing, rule tree fixed at 0.
    const results: Result[] = [];
    for (const s of specs) for (const r of refs) if (s.label !== r.label && get(s.label, r.label).n) results.push({ a: s.label, b: r.label, penta: get(s.label, r.label).penta });
    const bt = bradleyTerry(results, "rules");
    console.log(`## One scale from both references (Bradley-Terry, rule tree = 0, pooled over kinds)\n`);
    table(
      ["setting", "Elo", "vs rules alone", ...(doField ? ["field", "field: judged", "field: no damage", "field: self-pit"] : []), "judged", "no damage", "self-pit", "time by technique"],
      Object.entries(bt)
        .sort((x, y) => y[1] - x[1])
        .map(([l, e]) => {
          const a = get(l, "rules");
          const f = doField ? fieldOf(res, l) : null;
          return [l, sgn(e), l === "rules" ? "0" : sgn(summarize(a.penta).elo), ...(f ? [sgn(fieldEloOf(res, l)), pct(f.judged / f.n), pct(f.lowDmg / f.n), pct(f.selfPit / f.n, 1)] : []), pct(a.judged / a.n), pct(a.lowDmg / a.n), pct(a.selfPit / a.n, 1), topManeuvers(f ?? a)];
        }),
    );
    console.log(`knobs phase: ${played} matches in ${secs.toFixed(0)} s on ${workers} workers.`);
    dump.knobs = { seconds: secs, settings: settingDump, bradleyTerry: bt, netElo };
  }

  /* ---------------------------------------------------------------------------------------------- */
  if (phase === "candidates" && haveNet) {
    const t0 = Date.now();
    const only = new RegExp(opt("match", "."));
    const cands = CANDIDATES.filter((c) => only.test(c.label));
    const cells = dedupe(fieldCellsFor([RULES, NET, ...cands]));
    console.log(`\ncandidates: ${cands.length} settings, ${cells.reduce((a, c) => a + c.pairs * 2, 0)} matches against the field.`);
    const res = await runCells(cells, workers, "candidates");
    table(
      ["setting", "field Elo [95%]", ...kinds, "judged", "no damage", "worst kind no damage", "self-pit", "changes / 10 s", "time by technique"],
      [RULES, NET, ...cands]
        .map((sp) => ({ sp, f: fieldOf(res, sp.label) }))
        .sort((x, y) => y.f.score / y.f.n - x.f.score / x.f.n)
        .map(({ sp, f }) => {
          const worst = kinds.map((k) => ({ k, a: fieldOf(res, sp.label, [k]) })).sort((x, y) => y.a.lowDmg / y.a.n - x.a.lowDmg / x.a.n)[0];
          return [sp.label, eloCI(f), ...kinds.map((k) => sgn(fieldEloOf(res, sp.label, [k]))), pct(f.judged / f.n), pct(f.lowDmg / f.n), `${worst.k} ${pct(worst.a.lowDmg / worst.a.n)}`, pct(f.selfPit / f.n, 1), restless(f).toFixed(1), topManeuvers(f)];
        }),
    );
    console.log(`candidates phase: ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
  }

  if ((phase === "ladder" || phase === "all") && LADDER.length) {
    const t0 = Date.now();
    const grades = LADDER.filter((g) => g.spec.brain === "rules" || MODEL_PATHS[g.spec.brain]);
    const cells: Cell[] = cellsFor(
      grades.map((g) => g.spec),
      refs,
    );
    // Each grade against the one below it, mirror.
    for (let i = 1; i < grades.length; i++) cells.push(...cellsFor([grades[i].spec], [grades[i - 1].spec]));
    cells.push(...fieldCellsFor([RULES, ...grades.map((g) => g.spec)]));
    const list = dedupe(cells);
    console.log(`\nladder: ${grades.length} grades, ${list.length} cells, ${list.reduce((a, c) => a + c.pairs * 2, 0)} matches.`);
    const res = await runCells(list, workers, "ladder");
    const secs = (Date.now() - t0) / 1000;
    const get = (h: string, r: string, ks: BotKind[] = kinds, ss: number[] = seeds) => merge(ks.flatMap((k) => ss.map((s) => res.get(cellKey(h, r, k, k, s))!)).filter(Boolean));
    const field = (h: string, ks: BotKind[] = kinds) => fieldOf(res, h, ks);
    const results: Result[] = [];
    for (const g of grades) for (const r of refs) if (g.spec.label !== r.label) results.push({ a: g.spec.label, b: r.label, penta: get(g.spec.label, r.label).penta });
    for (let i = 1; i < grades.length; i++) results.push({ a: grades[i].spec.label, b: grades[i - 1].spec.label, penta: get(grades[i].spec.label, grades[i - 1].spec.label).penta });
    const bt = bradleyTerry(results, "rules");
    const fieldElo = (h: string, ks: BotKind[] = kinds) => fieldEloOf(res, h, ks);

    console.log(`\n# The proposed ladder\n`);
    const rows: string[][] = [];
    const signs: string[][] = [];
    const ladderDump: unknown[] = [];
    grades.forEach((g, i) => {
      const l = g.spec.label;
      const vr = get(l, "rules");
      const vn = haveNet ? get(l, "net") : null;
      const below = i > 0 ? get(l, grades[i - 1].spec.label) : null;
      const f = field(l);
      const worst = kinds.map((k) => ({ k, a: field(l, [k]) })).sort((x, y) => y.a.lowDmg / y.a.n - x.a.lowDmg / x.a.n)[0];
      rows.push([
        String(g.grade),
        g.name,
        l,
        sgn(bt[l] ?? 0),
        eloCI(vr),
        vn ? eloCI(vn) : "",
        `${sgn(fieldElo(l))} [${sgn(summarize(f.penta).eloLo)}, ${sgn(summarize(f.penta).eloHi)}]`,
        below ? `${pct(below.score / below.n, 1)} (${eloText(below.score / below.n, below.n)})` : "",
        pct(f.judged / f.n),
        `${medianOf(f.lengths).toFixed(0)} s`,
        pct(f.lowDmg / f.n),
        `${worst.k} ${pct(worst.a.lowDmg / worst.a.n)}`,
        pct(f.selfPit / f.n, 1),
        restless(f).toFixed(1),
        topManeuvers(f, 4),
      ]);
      signs.push([String(g.grade), pct(vr.judged / vr.n), `${medianOf(vr.lengths).toFixed(0)} s`, pct(vr.lowDmg / vr.n), pct(vr.selfPit / vr.n, 1), ...(vn ? [pct(vn.judged / vn.n), `${medianOf(vn.lengths).toFixed(0)} s`, pct(vn.lowDmg / vn.n), pct(vn.selfPit / vn.n, 1)] : [])]);
      ladderDump.push({ grade: g.grade, name: g.name, spec: g.spec, bt: bt[l], vsRules: summarize(vr.penta), vsNet: vn ? summarize(vn.penta) : null, field: fieldElo(l), fieldShare: f.score / f.n, fieldByKind: Object.fromEntries(kinds.map((k) => [k, { elo: fieldElo(l, [k]), share: field(l, [k]).score / field(l, [k]).n, lowDmg: field(l, [k]).lowDmg / field(l, [k]).n }])), restless: restless(f), below: below ? below.score / below.n : null });
    });
    table(
      ["grade", "name", "setting", "Elo (one scale, mirrors)", "mirror Elo vs rules [95%]", "mirror Elo vs net [95%]", "Elo in the field [95%]", "share vs grade below (mirror)", "field: judged", "field: median", "field: no damage", "worst kind", "field: self-pit", "changes / 10 s", "time by technique (field)"],
      rows,
    );
    console.log(
      `"Elo in the field": the grade's bot against stock rule-tree bots of all seven kinds (${fieldPairs * 2 * seeds.length} matches a pairing), minus what the stock rule-tree bot of the same kind scores there. "Elo (one scale, mirrors)" is Bradley-Terry over the mirror matches only: against both references and against the grade below.\n`,
    );
    console.log("Signs of degenerate play in the mirror matches:\n");
    table(["grade", "vs rules: judged", "median", "no damage", "self-pit", ...(haveNet ? ["vs net: judged", "median", "no damage", "self-pit"] : [])], signs);
    console.log("Per weapon kind: win share against the field, not normalised (what a stock rule-tree opponent of a random kind meets):\n");
    table(
      ["grade", ...kinds, "all"],
      [{ grade: 0, name: "stock rule tree", spec: RULES }, ...grades].map((g) => [`${g.grade || "-"} ${g.name}`, ...kinds.map((k) => pct(field(g.spec.label, [k]).score / field(g.spec.label, [k]).n)), pct(field(g.spec.label).score / field(g.spec.label).n)]),
    );
    console.log(`Per weapon kind: Elo vs rules (mirror) / vs net (mirror) / in the field:\n`);
    table(
      ["grade", ...kinds],
      grades.map((g) => {
        const l = g.spec.label;
        return [
          `${g.grade} ${g.name}`,
          ...kinds.map((k) => {
            const a = get(l, "rules", [k]);
            const b = haveNet ? get(l, "net", [k]) : null;
            return `${eloText(a.score / a.n, a.n)} / ${b ? eloText(b.score / b.n, b.n) : "n/a"} / ${sgn(fieldElo(l, [k]))}`;
          }),
        ];
      }),
    );
    console.log(`Per weapon kind: win share against the grade below (mirror):\n`);
    table(
      ["grade", ...kinds, "all"],
      grades.slice(1).map((g, i) => [
        `${g.grade} over ${grades[i].grade}`,
        ...kinds.map((k) => {
          const a = get(g.spec.label, grades[i].spec.label, [k]);
          return pct(a.score / a.n);
        }),
        pct(get(g.spec.label, grades[i].spec.label).score / get(g.spec.label, grades[i].spec.label).n, 1),
      ]),
    );
    console.log(`ladder phase: ${list.reduce((a, c) => a + c.pairs * 2, 0)} matches in ${secs.toFixed(0)} s on ${workers} workers.`);
    dump.ladder = { seconds: secs, grades: ladderDump };
  }

  console.log(`\ntotal ${((Date.now() - t00) / 1000).toFixed(0)} s.`);
  if (phase === "builds") {
    for (const s of [6, 12, 18, 24, 30, 36]) {
      console.log(`-- ${s} points below stock (flatten)`);
      for (const k of kinds) {
        const b = buildFor({ label: "x", brain: "rules", shed: s }, k, false);
        const d = derive(b);
        console.log(`  ${k.padEnd(8)} ${PART_KEYS.map((p) => b.levels[p]).join(" ")}  cost ${costOf(b).total}  hp ${d.hp} speed ${d.maxSpeed} turn ${d.turnRate} armor ${Math.round(d.armor * 100)}% cadence ${d.cadence}  ${b.techniques.join(",")}`);
      }
    }
  }
  if (outPath) writeFileSync(outPath, JSON.stringify(dump, null, 1));
}

if (isMainThread) void main();
