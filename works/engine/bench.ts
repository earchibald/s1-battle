/**
 * The bench's side of the engine: a resident's own build (parts, techniques and a rule tree within 60 points) as plain
 * data, why a build is illegal, the Company's words for a rule, and a trial bout that says which rules fired and where
 * condition was lost. No DOM.
 *
 * A build blob is { kind, levels, techniques, logic: { targeting, rules } }. Everything else (colours, the footprint,
 * prompts) comes from the stock pattern of its kind when the fight is set up, so the blob stays small in a save.
 */
import { stockBuild } from "../../shared/bots/index";
import { BUDGET, LEVEL_COST, MAX_LEVEL, PART_INFO, PART_KEYS, SUBJECTS, SUBJECT_BY_KEY, TECHNIQUES, TECHNIQUE_BY_M, WEAPONS, costOf, derive, normalizeBuild, techniqueAllowed, type Condition, type PartKey, type Rule, type SubjectKey, type TargetSel } from "../../shared/build";
import { BOT_KINDS, type BotKind, type Maneuver } from "../../shared/types";
import type { Fighter, FightResult, Kind } from "./api";
import { resolve } from "./builds";
import { Bout, CHANCE_SEED0, rememberChance } from "./fight";

export interface BenchBuild {
  kind: Kind;
  levels: Record<PartKey, number>;
  techniques: string[];
  logic: { targeting: { prefer: "nearest" | "weakest"; finishBelow: number; finishWithin: number }; rules: Rule[] };
}

export const BENCH_BUDGET = BUDGET;
export const BENCH_MAX_RULES = 10;
export const BENCH_LEVEL_COST = LEVEL_COST;
export const BENCH_MAX_LEVEL = MAX_LEVEL;

const PART_WORDS: Record<PartKey, { label: string; does: string }> = {
  armor: { label: "Armour plate", does: "Each notch turns away 9 per cent of every blow. Heavy, so it slows the machine." },
  motor: { label: "Drive motors", does: "Top speed and pick-up. A heavy build needs more of it." },
  frame: { label: "Frame", does: "Condition: 200 and 50 more a notch." },
  steering: { label: "Steering", does: "How fast it turns. Going round a machine, or keeping one in front, needs it." },
  power: { label: "Weapon power", does: "How hard the weapon bites, throws, grips, burns or shoves. Adds weight." },
  cycle: { label: "Weapon cycle", does: "How soon the weapon is ready again." },
  wedge: { label: "Wedge skirt", does: "A low front skirt. Flippers get less under it; walls, landings and rams hurt 7 per cent less a notch." },
  traction: { label: "Traction", does: "Grip. It is knocked 8 per cent less far a notch." },
  gyro: { label: "Gyro", does: "Stuns are 12 per cent shorter a notch." },
  sensors: { label: "Sensors", does: "It makes up its mind 40 thousandths of a second sooner a notch, and sees a threat from further off." },
};
const ACTION_WORDS: Record<string, string> = {
  engage: "close and attack", retreat: "back away to open floor", hold: "stand and face it", circle: "circle at a distance",
  flank: "go round to its side", spin_up: "keep clear until the weapon is at speed", strike_now: "strike at once",
  grab_now: "close the jaws at once", crush: "hold still and squeeze", drag_to_pit: "drag it to the pit",
  drag_to_saws: "drag it to the kill saws", release: "let go", flip_now: "fire the flipper at once", burn: "hold the flame on it",
  ram_now: "ram it", shove_to_pit: "shove it to the pit", shove_to_saws: "shove it to the kill saws",
};
const TECH_DOES: Record<string, string> = {
  engage: "Drive at the other machine, weapon first.",
  retreat: "Back away from the nearest threat to open floor.",
  hold: "Stop and keep turning to face the other machine.",
  circle: "Go round the other machine at middle distance.",
  flank: "Swing round to its side or rear, where a blow tells most.",
  spin_up: "Keep clear until the blade or bar is at speed.",
  strike_now: "Let the hammer go this instant.",
  grab_now: "Shut the jaws this instant.",
  crush: "Hold still and squeeze.",
  drag_to_pit: "Haul the machine it holds into the open pit.",
  drag_to_saws: "Haul the machine it holds on to the kill saws, or on to a trap about to fire.",
  release: "Let go, as a rule to get clear of a third machine.",
  flip_now: "Fire the flipper this instant.",
  burn: "Close in and hold the flame on the other machine while the fuel lasts.",
  ram_now: "Spend the boost on a run at the other machine.",
  shove_to_pit: "Get to the far side of the other machine and push it into the open pit.",
  shove_to_saws: "Get to the far side of the other machine and push it on to the kill saws, or on to a trap about to fire.",
};
const SUBJECT_WORDS: Record<SubjectKey, string> = {
  "me.hp": "your condition", "me.charge": "your weapon's reserve", "me.ready": "your weapon is ready", "me.holding": "you hold the other machine",
  "me.burning": "you are alight", "target.dist": "the other machine", "target.hp": "the other machine's condition",
  "target.facing": "the other machine", "target.ready": "its weapon is ready", "target.stunned": "it is stunned",
  "target.airborne": "it is off the floor", "target.helpless": "it is helpless", "target.inReach": "it is in reach of your weapon",
  "target.burning": "it is alight", "target.kind": "the other machine", "anyone.inReach": "any machine is in reach of your weapon",
  "nearest.dist": "the nearest machine", "threat.exists": "a machine is lining you up", "threat.dist": "the machine lining you up",
  "threat.kind": "the machine lining you up", "others.threatDist": "a threat other than the one you hold", "opponents.count": "machines left against you",
  "arena.pitOpen": "the pit is open", "arena.pitDist": "the pit", "arena.sawsUp": "the kill saws are up", "arena.sawsActive": "the kill saws are up or rising",
  "arena.sawsDist": "the nearest saw slot", "arena.trapLive": "a vent, pad or shock plate is live", "arena.trapDist": "the nearest live trap",
  "target.trapDist": "the nearest live trap to the other machine", "arena.timeLeft": "time left",
};
const NOT_WORDS: Partial<Record<SubjectKey, string>> = {
  "me.ready": "your weapon is not ready", "me.holding": "you hold nothing", "me.burning": "you are not alight", "target.ready": "its weapon is not ready",
  "target.stunned": "it is not stunned", "target.airborne": "it is on the floor", "target.helpless": "it is not helpless",
  "target.inReach": "it is out of reach of your weapon", "target.burning": "it is not alight", "anyone.inReach": "no machine is in reach",
  "threat.exists": "no machine is lining you up", "arena.pitOpen": "the pit is shut", "arena.sawsUp": "the kill saws are down",
  "arena.sawsActive": "the kill saws are down", "arena.trapLive": "no trap is live",
};

export const VALUE_CHOICES: Record<string, number[]> = {
  frac: [0.2, 0.35, 0.5, 0.6, 0.75, 0.9], meters: [1.5, 2, 3, 4, 5, 6, 8], facing: [0, 0.6], count: [1, 2, 3], seconds: [15, 30, 45, 60, 90],
};

/** The parts, as the bench lists them. */
export function benchParts(): { key: PartKey; label: string; does: string; group: string }[] {
  return PART_KEYS.map((key) => ({ key, label: PART_WORDS[key].label, does: PART_WORDS[key].does, group: PART_INFO[key].group }));
}
/** The techniques a machine of this kind may fit: what its rules may order. */
export function benchTechniques(kind: Kind): { m: string; label: string; cost: number; required: boolean; does: string }[] {
  return TECHNIQUES.filter((t) => techniqueAllowed(t.m, kind as BotKind)).map((t) => ({ m: t.m, label: ACTION_WORDS[t.m] ?? t.label, cost: t.cost, required: !!t.required, does: TECH_DOES[t.m] ?? t.blurb.replace(/\bbot\b/g, "machine") }));
}
const MENU_WORDS: Partial<Record<SubjectKey, string>> = {
  "target.dist": "distance to the other machine", "target.facing": "which way the other machine faces", "target.kind": "the other machine's kind",
  "nearest.dist": "distance to the nearest machine", "threat.dist": "distance to the machine lining you up", "threat.kind": "kind of the machine lining you up",
  "others.threatDist": "distance to a threat other than the one you hold", "arena.pitDist": "distance to the pit", "arena.sawsDist": "distance to the nearest saw slot",
  "arena.trapDist": "distance to the nearest live trap", "target.trapDist": "the other machine's distance to a live trap",
};
/** The conditions a rule may test, with the Company's words for each. */
export function benchSubjects(): { key: SubjectKey; type: string; words: string }[] {
  return SUBJECTS.map((s) => ({ key: s.key, type: s.type, words: MENU_WORDS[s.key] ?? SUBJECT_WORDS[s.key] ?? s.label }));
}
/** Every way a subject may be tested, each a whole condition, for a menu. `keep` is added if it is not among them. */
export function conditionChoices(key: SubjectKey, keep?: Condition): Condition[] {
  const s = SUBJECT_BY_KEY[key];
  if (!s) return [];
  let out: Condition[];
  if (s.type === "bool") out = [{ s: key, op: "is", v: true }, { s: key, op: "is", v: false }];
  else if (s.type === "kind") out = BOT_KINDS.flatMap((k) => [{ s: key, op: "is", v: k } as Condition, { s: key, op: "not", v: k } as Condition]);
  else if (s.type === "facing") out = [{ s: key, op: ">", v: 0.6 }, { s: key, op: "<", v: 0 }];
  else out = (["<", ">"] as const).flatMap((op) => (VALUE_CHOICES[s.type] ?? [1]).map((v) => ({ s: key, op, v }) as Condition));
  if (keep && keep.s === key && !out.some((c) => c.op === keep.op && c.v === keep.v)) out.unshift({ ...keep });
  return out;
}
export function actionWords(m: string): string { return ACTION_WORDS[m] ?? m; }

/** A fresh build blob: the stock pattern of a kind. */
export function stockBench(kind: Kind): BenchBuild {
  const b = stockBuild(kind as BotKind);
  return JSON.parse(JSON.stringify({ kind, levels: b.levels, techniques: b.techniques, logic: { targeting: b.logic.targeting, rules: b.logic.rules } })) as BenchBuild;
}
/** The blob a fighter's build holds, or the stock pattern when it has none or a broken one. */
export function benchOf(kind: Kind, build: unknown): BenchBuild {
  const v = validateBench(build);
  if (build && typeof build === "object" && v.shaped) return JSON.parse(JSON.stringify(build)) as BenchBuild;
  return stockBench(kind);
}

export function benchCost(b: BenchBuild): { parts: number; techniques: number; total: number } {
  let parts = 0, techniques = 0;
  for (const k of PART_KEYS) parts += LEVEL_COST[Math.max(0, Math.min(MAX_LEVEL, Math.round(b.levels?.[k] ?? 0)))] ?? 0;
  for (const m of b.techniques ?? []) techniques += TECHNIQUE_BY_M[m]?.cost ?? 0;
  return { parts, techniques, total: parts + techniques };
}

const unit = (x: unknown) => typeof x === "number" && x >= 0 && x <= 1;

/** Which machine a rule is aimed at. "policy" is the standing order at the head of the card. */
const TARGET_WORDS: Record<string, string> = {
  policy: "the machine the standing order picks", nearest: "the nearest machine", weakest: "the weakest machine",
  in_reach: "whichever machine is in reach", threat: "the machine lining you up", held: "the machine you hold",
};
export function targetChoices(): { key: TargetSel; words: string }[] {
  return (Object.keys(TARGET_WORDS) as TargetSel[]).map((key) => ({ key, words: TARGET_WORDS[key]! }));
}

/**
 * How a rule is driven. The simulator reads one thing from a rule's two danger figures: above 0.65 the machine weaves
 * and runs its motors a tenth harder. The second figure applies while another machine is lining it up.
 */
export type Driving = "steady" | "threat" | "always";
export const DRIVING: { key: Driving; words: string; danger: number; dangerIfThreat: number }[] = [
  { key: "steady", words: "driven straight", danger: 0.2, dangerIfThreat: 0.5 },
  { key: "threat", words: "weaving, motors a tenth harder, while a machine is lining you up", danger: 0.2, dangerIfThreat: 0.8 },
  { key: "always", words: "weaving, motors a tenth harder, the whole time", danger: 0.9, dangerIfThreat: 0.9 },
];
export function drivingOf(r: Rule): Driving { return r.danger > 0.65 ? "always" : r.dangerIfThreat > 0.65 ? "threat" : "steady"; }

/** The standing order on which machine to go for, in words. It only matters with more than one machine against you. */
export function targetingWords(t: BenchBuild["logic"]["targeting"]): string {
  return t.prefer === "weakest"
    ? `Go for the weakest machine, unless it is more than ${t.finishWithin} m further off than the nearest.`
    : `Go for the nearest machine. Turn on a weaker one once it is below ${pc(t.finishBelow)} condition and no more than ${t.finishWithin} m further off.`;
}

/** What a part at its present level gives this build, as a figure. */
export function partFigure(build: BenchBuild, key: PartKey): string {
  const full = normalizeBuild(build, stockBuild, "bench");
  const d = derive(full), t = d.tuning;
  const s = (x: number, places = 1) => (Math.round(x * 10 ** places) / 10 ** places).toString();
  switch (key) {
    case "armor": return `turns away ${pc(d.armor)} of a blow`;
    case "motor": return `${s(d.maxSpeed)} m a second`;
    case "frame": return `${d.hp} condition`;
    case "steering": return `turns ${Math.round((d.turnRate * 180) / Math.PI)} degrees a second`;
    case "wedge": return `${pc(d.impactResist)} off walls, landings and rams`;
    case "traction": return `knocked ${pc(d.knockResist)} less far`;
    case "gyro": return `stuns ${pc(d.stunResist)} shorter`;
    case "sensors": return `decides ${s(1 / d.cadence)} times a second`;
    case "power":
      switch (full.kind) {
        case "saw": return `${t.saw.baseDamage} to ${t.saw.baseDamage + t.saw.spinDamage} a bite`;
        case "hammer": return `${t.hammer.damage} a blow, stuns ${s(t.hammer.stun, 2)} s`;
        case "grabber": return `${t.grabber.crushDps} a second in the jaws, holds ${s(t.grabber.maxHold)} s`;
        case "flipper": return `${t.flipper.damage} a throw`;
        case "spinner": return `${s(t.spinner.baseDamage)} to ${s(t.spinner.baseDamage + t.spinner.spinDamage)} a hit`;
        case "torch": return `${t.torch.dps} a second, reaches ${s(t.torch.range)} m`;
        case "ram": return `slams ${s(t.ram.hitMul)} times as hard as a plain machine`;
      }
      return "";
    case "cycle":
      switch (full.kind) {
        case "saw": return `at speed in ${s(t.saw.spinUpSeconds)} s`;
        case "hammer": return `ready every ${s(t.hammer.cooldown)} s`;
        case "grabber": return `ready every ${s(t.grabber.cooldown)} s`;
        case "flipper": return `ready every ${s(t.flipper.cooldown)} s`;
        case "spinner": return `at speed in ${s(t.spinner.spinUpSeconds)} s`;
        case "torch": return `${s(t.torch.burnSeconds)} s of flame, refills in ${s(t.torch.refillSeconds)} s`;
        case "ram": return `${s(t.ram.burst)} s of boost, refills in ${s(t.ram.refill)} s`;
      }
      return "";
  }
}
/** The build in one line of figures: weight, condition, armour, speed. */
export function benchFigures(build: BenchBuild): string {
  const d = derive(normalizeBuild(build, stockBuild, "bench"));
  return `${d.weightClass[0]!.toUpperCase()}${d.weightClass.slice(1)}: ${d.hp} condition, armour ${pc(d.armor)}, ${d.maxSpeed.toFixed(1)} m a second.`;
}

/**
 * One line on any fighter, naming its weapon and whose pattern it is. A build of a resident's own is named as fitted:
 * its weight, the parts it has built up or cut back against the stock pattern of its kind, and whether its rule card is
 * its own. For a docket, a form card at the Tote or a hearing notice, for example
 * "TIN OPENER, vertical saw, own pattern, 58 of 60 points: heavyweight, frame and armour plate built up, steering cut back, its own card of 7 rules".
 */
export function briefOf(f: Fighter): string {
  const r = resolve(f);
  const weapon = WEAPONS[r.kind].label.toLowerCase();
  if (f.grade) return `${f.name}, ${weapon}, Class ${f.grade}`;
  const cost = costOf(r.build).total;
  const head = `${f.name}, ${weapon}, ${r.custom ? "own pattern" : "stock pattern"}, ${cost} of ${BUDGET} points`;
  return r.custom ? `${head}: ${buildWords(r.build)}` : head;
}

/** A fitted build in a few of the Company's words, against the stock pattern of its kind. */
export function buildWords(build: unknown): string {
  const full = normalizeBuild(build, stockBuild, "bench");
  const stock = stockBuild(full.kind);
  const name = (k: PartKey) => PART_WORDS[k].label.toLowerCase();
  const up = PART_KEYS.filter((k) => (full.levels[k] ?? 0) > (stock.levels[k] ?? 0)).sort((a, b) => (full.levels[b] - stock.levels[b]) - (full.levels[a] - stock.levels[a]));
  const down = PART_KEYS.filter((k) => (full.levels[k] ?? 0) < (stock.levels[k] ?? 0)).sort((a, b) => (full.levels[a] - stock.levels[a]) - (full.levels[b] - stock.levels[b]));
  const and = (ks: PartKey[]) => {
    const w = ks.slice(0, 2).map(name);
    return ks.length > 2 ? `${w.join(", ")} and ${ks.length - 2} other part${ks.length === 3 ? "" : "s"}` : w.join(" and ");
  };
  const parts = !up.length && !down.length ? "parts as the stock pattern"
    : [up.length ? `${and(up)} built up` : "", down.length ? `${and(down)} cut back` : ""].filter(Boolean).join(", ");
  const card = (rs: Rule[]) => JSON.stringify(rs.map((x) => [x.when, x.maneuver, x.target ?? "policy"]));
  const n = full.logic.rules.length;
  const rules = card(full.logic.rules) === card(stock.logic.rules) ? "the stock rule card" : `its own card of ${n} rule${n === 1 ? "" : "s"}`;
  return `${derive(full).weightClass}, ${parts}, ${rules}`;
}

const legalSeen = new WeakMap<object, string>();
/** Whether a build blob is legal, remembered for as long as that object is unchanged. */
export function legalBuild(build: unknown): boolean {
  if (!build || typeof build !== "object") return false;
  const text = JSON.stringify(build);
  const hit = legalSeen.get(build);
  if (hit === text) return true;
  const ok = validateBench(build).ok;
  if (ok) legalSeen.set(build, text);
  return ok;
}

/** Whether a build is legal for a hearing, and each reason it is not, in plain words. */
export function validateBench(build: unknown): { ok: boolean; shaped: boolean; points: number; reasons: string[] } {
  const reasons: string[] = [];
  const b = build as BenchBuild;
  if (!b || typeof b !== "object" || !b.levels || !Array.isArray(b.techniques) || !b.logic || !Array.isArray(b.logic.rules)) {
    return { ok: false, shaped: false, points: 0, reasons: ["The build sheet is not complete: it needs a kind, parts, techniques and a rule tree."] };
  }
  if (!(BOT_KINDS as string[]).includes(b.kind)) reasons.push(`"${String(b.kind)}" is not a kind of machine the yard passes.`);
  for (const k of PART_KEYS) {
    const lv = b.levels[k];
    if (!Number.isInteger(lv) || lv < 0 || lv > MAX_LEVEL) reasons.push(`${PART_WORDS[k].label} is at level ${String(lv)}: a part runs from 0 to ${MAX_LEVEL}.`);
  }
  for (const k of Object.keys(b.levels)) if (!(PART_KEYS as string[]).includes(k)) reasons.push(`"${k}" is not a part in the catalogue.`);
  const cost = benchCost(b);
  if (cost.total > BUDGET) reasons.push(`The build spends ${cost.total} points: ${cost.total - BUDGET} over the allowance of ${BUDGET}.`);
  if (!b.techniques.includes("engage")) reasons.push("Every machine must be able to close and attack: that technique cannot be left off.");
  const seenT = new Set<string>();
  for (const m of b.techniques) {
    if (!TECHNIQUE_BY_M[m]) reasons.push(`"${m}" is not a technique in the catalogue.`);
    else if (!techniqueAllowed(m as Maneuver, b.kind as BotKind)) reasons.push(`A ${b.kind} cannot ${ACTION_WORDS[m] ?? m}: that technique belongs to another weapon.`);
    if (seenT.has(m)) reasons.push(`The technique "${ACTION_WORDS[m] ?? m}" is fitted twice.`);
    seenT.add(m);
  }
  const tg = b.logic.targeting;
  if (!tg || (tg.prefer !== "nearest" && tg.prefer !== "weakest") || !unit(tg.finishBelow) || typeof tg.finishWithin !== "number" || tg.finishWithin < 0 || tg.finishWithin > 20) {
    reasons.push("The standing order on which machine to go for is not filled in.");
  }
  if (b.logic.rules.length > BENCH_MAX_RULES) reasons.push(`The rule tree has ${b.logic.rules.length} rules: the card holds ${BENCH_MAX_RULES}.`);
  const seenR = new Set<string>();
  b.logic.rules.forEach((r, i) => {
    if (!r || typeof r !== "object" || !Array.isArray(r.when) || typeof r.id !== "string") { reasons.push(`Rule ${i + 1} is not filled in.`); return; }
    if (seenR.has(r.id)) reasons.push(`Rule ${i + 1} carries the same number as a rule above it.`);
    seenR.add(r.id);
    if (!TARGET_WORDS[r.target]) reasons.push(`Rule ${i + 1} is aimed at "${String(r.target)}", which is not a machine it can pick out.`);
    if (!unit(r.danger) || !unit(r.dangerIfThreat)) reasons.push(`Rule ${i + 1} has no setting for how it is driven.`);
    if (!b.techniques.includes(r.maneuver)) reasons.push(`Rule ${i + 1} orders the machine to ${ACTION_WORDS[r.maneuver] ?? r.maneuver}, which is not fitted.`);
    if (r.when.length > 4) reasons.push(`Rule ${i + 1} has ${r.when.length} conditions: a rule holds four.`);
    for (const c of r.when) {
      const s = SUBJECT_BY_KEY[c?.s as string];
      if (!s) { reasons.push(`Rule ${i + 1} tests "${String(c?.s)}", which the machine cannot sense.`); continue; }
      const numeric = s.type !== "bool" && s.type !== "kind";
      if (numeric ? typeof c.v !== "number" || (c.op !== "<" && c.op !== ">") : c.op !== "is" && c.op !== "not") reasons.push(`Rule ${i + 1}: the test on ${SUBJECT_WORDS[s.key]} is not one the machine can make.`);
    }
  });
  return { ok: reasons.length === 0, shaped: true, points: cost.total, reasons };
}

/* ------------------------------------------------------------------------------------------------ */
/* The Company's words for a rule                                                                    */
/* ------------------------------------------------------------------------------------------------ */

const pc = (x: number) => `${Math.round(x * 100)} per cent`;
const metres = (x: number) => `${x} m`;

export function conditionWords(c: Condition): string {
  const s = SUBJECT_BY_KEY[c.s];
  if (!s) return String(c.s);
  const w = SUBJECT_WORDS[s.key];
  const v = c.v;
  switch (s.type) {
    case "bool": return (c.op === "is") === (v === true) ? w : NOT_WORDS[s.key] ?? `not: ${w}`;
    case "kind": return `${w} ${c.op === "is" ? "is" : "is not"} a ${String(v)}`;
    case "frac": return `${w} is ${c.op === "<" ? "below" : "above"} ${pc(Number(v))}`;
    case "meters": return `${w} is ${c.op === "<" ? "within" : "more than"} ${metres(Number(v))}${c.op === "<" ? "" : " off"}`;
    case "facing": return c.op === ">" ? `${w} is facing you` : `${w} is turned away from you`;
    case "count": return c.op === "<" ? `fewer than ${v} ${w}` : `more than ${v} ${w}`;
    case "seconds": return `${w} is ${c.op === "<" ? "under" : "over"} ${v} seconds`;
    default: return w;
  }
}
export function ruleWords(r: Rule): string {
  const aim = r.target && r.target !== "policy" && TARGET_WORDS[r.target] ? `, aimed at ${TARGET_WORDS[r.target]}` : "";
  const act = `${ACTION_WORDS[r.maneuver] ?? r.maneuver}${aim}`;
  if (!r.when.length) return `Otherwise, ${act}.`;
  return `When ${r.when.map(conditionWords).join(" and ")}, ${act}.`;
}

/* ------------------------------------------------------------------------------------------------ */
/* The resident's fitted machine: the seam other places come through                                 */
/* ------------------------------------------------------------------------------------------------ */

const fitted = new Map<string, { kind: Kind; build: unknown }>();
/** Record (or clear, with null) the build a resident has fitted. `engine.stock(kind, { owner })` then carries it. */
export function fit(owner: string, kind: Kind, build: unknown | null): void {
  // A sheet the bench would refuse is not carried anywhere: the owner's machine is then the stock pattern.
  if (build === null || build === undefined || !legalBuild(build)) fitted.delete(owner);
  else fitted.set(owner, { kind, build: JSON.parse(JSON.stringify(build)) });
}
export function fittedFor(owner: string | undefined, kind: Kind): unknown | undefined {
  if (!owner) return undefined;
  const hit = fitted.get(owner);
  return hit && hit.kind === kind ? JSON.parse(JSON.stringify(hit.build)) : undefined;
}

/* ------------------------------------------------------------------------------------------------ */
/* A trial bout, with what a tinkerer can act on                                                     */
/* ------------------------------------------------------------------------------------------------ */

export interface RuleTally {
  id: string;
  words: string;
  /** Times the rule took over from another. */
  fired: number;
  /** Share of the bout it was in force. */
  share: number;
  /** Condition the machine lost while it was in force, as a share of its full condition. */
  lost: number;
  /** Condition it took off the other machine while it was in force, as a share of the other's. */
  taken: number;
}
export interface TrialReport {
  result: FightResult;
  outcome: "won" | "lost" | "drawn";
  /** Share of its condition the machine had left. */
  left: number;
  /** Each rule of the machine's tree, in order, then a row for the time no rule held (if any). */
  rules: RuleTally[];
  /** Where the machine's condition went, as shares of its full condition, largest first. */
  lost: { where: string; share: number }[];
  /** Condition the machine took off the other, as a share of the other's. */
  dealt: number;
  /**
   * Five-second beats, as the Deep's faces count them: condition lost in each, as a share of the machine's full
   * condition, and by the rule in force when it was lost (rule id; "default" when no rule held).
   */
  beats?: { lost: number; by: Record<string, number> }[];
  /** Ticks each rule was in force (rule id; "default" when no rule held), for the yard's note's pace. */
  inForce?: Record<string, number>;
}

/** A beat: five seconds of a fight, as an operator at a face counts them. */
export const NOTE_BEAT_SECONDS = 5;
/** The yard's note names a rule only where it lost this share or more of all the condition the machine lost... */
export const NOTE_SHARE = 1 / 3;
/**
 * ...and lost it at least this many times as fast (condition lost for time in force) as the machine lost under the rest
 * of its card, so a rule that was in force for most of a fight and lost most of it at the same pace is not named. A rule
 * in force for `NOTE_ALONE` of the fight or more has nothing to be set against and is named on its share alone.
 * Measured over 600 trial fights like a hearing's (every kind, printed patterns, Company classes B to G and stock
 * machines): a third alone named a rule in 97 of 100; with the pace, in 60 (torch 46, grabber 74).
 */
export const NOTE_PACE = 2;
export const NOTE_ALONE = 0.95;
/**
 * The yard's note on one fight: the beat in which the machine lost most condition, the rule it was obeying then, and
 * whether one rule lost it (a third or more of everything lost, at twice the pace of the rest of the card). Plain JSON,
 * kept on the machine's record.
 */
export interface YardNote {
  /** The beat, counted from 1, and the condition lost in it, as a share of full condition. */
  beat: number;
  lost: number;
  /** Condition lost in the whole fight, as a share of full condition. */
  total: number;
  /** The rule in force for most of that beat's loss: its id, its place on the card as fought (1 up; 0 none), its words. */
  rule: { id: string; n: number; words: string } | null;
  /** That rule's share of everything lost in the fight. */
  share: number;
  /** One rule lost it (a third or more of the whole, at twice the pace of the rest of the card): the note names it. */
  blame: boolean;
  /** Where the rule named is not the one obeyed in that beat (which did not lose it, by that test): the one obeyed then. */
  then?: { id: string; n: number; words: string };
  /** The named rule's share of the fight's time in force. */
  time?: number;
  /** No rule named: "thin" when no rule on the card lost a third of the whole, "even" when the loss kept pace with the time. */
  why?: "thin" | "even";
}
/**
 * Read a fight's beats into the yard's note. `rules` is the card as fought (for the rule's place and words); a rule id
 * not on it ("operator", a call at a face) is named by `others`. `time` is how long each rule was in force (ticks, or any
 * unit), for the pace; without it a rule is named on its share alone.
 */
export function noteFrom(beats: { lost: number; by: Record<string, number> }[], rules: Rule[], others: Record<string, string> = {}, time?: Record<string, number>): YardNote {
  const total = beats.reduce((s, b) => s + b.lost, 0);
  let worst = -1;
  beats.forEach((b, i) => { if (b.lost > 0.0005 && (worst < 0 || b.lost > beats[worst]!.lost)) worst = i; });
  if (worst < 0) return { beat: 0, lost: 0, total: r3(total), rule: null, share: 0, blame: false };
  const top = (by: Record<string, number>) => Object.keys(by).filter((k) => k).sort((x, y) => by[y]! - by[x]! || x.localeCompare(y))[0] ?? "";
  const whole: Record<string, number> = {};
  for (const b of beats) for (const [k, v] of Object.entries(b.by)) whole[k] = (whole[k] ?? 0) + v;
  const shareOf = (id: string) => (total > 0 ? (whole[id] ?? 0) / total : 0);
  const allTime = time ? Object.values(time).reduce((s, t) => s + t, 0) : 0;
  const timeOf = (id: string) => (allTime > 0 ? (time![id] ?? 0) / allTime : NaN);
  // Only a rule on the card is named: an order given from the refuge at a face is not the card's doing.
  const onCard = (id: string) => rules.some((r) => r.id === id) || id === "default";
  // Its pace against the rest of the card's: condition lost for time in force, under it and under everything else.
  const fast = (id: string) => {
    const L = shareOf(id), T = timeOf(id);
    if (!Number.isFinite(T) || T >= NOTE_ALONE || T <= 0 || L >= 1 - 1e-9) return true;
    return L / T >= NOTE_PACE * ((1 - L) / (1 - T));
  };
  const lostIt = (id: string) => !!id && onCard(id) && shareOf(id) >= NOTE_SHARE - 1e-9 && fast(id);
  const ruleOf = (id: string) => {
    const at = rules.findIndex((r) => r.id === id);
    return { id, n: at + 1, words: at >= 0 ? ruleWords(rules[at]!) : id === "default" ? NO_RULE : others[id] ?? "" };
  };
  const id = top(beats[worst]!.by);
  const out: YardNote = { beat: worst + 1, lost: r3(beats[worst]!.lost), total: r3(total), rule: id ? ruleOf(id) : null, share: r3(shareOf(id)), blame: lostIt(id) };
  // The rule obeyed in that beat did not lose it, but another rule did: that one is named, and the beat's rule said.
  const most = top(Object.fromEntries(Object.entries(whole).filter(([k]) => lostIt(k))));
  if (!out.blame && most && most !== id) {
    out.then = out.rule ?? undefined;
    if (!out.then) delete out.then;
    out.rule = ruleOf(most); out.share = r3(shareOf(most)); out.blame = true;
  }
  if (out.blame && out.rule && Number.isFinite(timeOf(out.rule.id))) out.time = r3(timeOf(out.rule.id));
  if (!out.blame) out.why = Object.keys(whole).some((k) => onCard(k) && shareOf(k) >= NOTE_SHARE - 1e-9) ? "even" : "thin";
  return out;
}
/** The fight run again with the yard's tally, for one machine (`meIndex`): its note. The same fight runFight gives. */
export function yardNote(fighters: Fighter[], seed: number, meIndex = 0): YardNote {
  const rep = trial(fighters, seed, meIndex);
  const me = resolve(fighters[meIndex] ?? fighters[0]!);
  return noteFrom(rep.beats ?? [], me.build.logic.rules, {}, rep.inForce);
}

const LOSS_WORD: Record<string, string> = {
  saws: "The kill saws", vent: "Flame vents", shock: "Shock plates", wall: "Driven into a wall", landing: "Thrown and landed",
};
const NO_RULE = "No rule held: it closed and attacked.";
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Run the fight to its end (the same fight runFight gives) and tally one machine's rules and losses: the first
 * machine, or the one at `meIndex`.
 */
export function trial(fighters: Fighter[], seed: number, meIndex = 0): TrialReport {
  const bout = new Bout(fighters, seed);
  const me = bout.seats[meIndex] ?? bout.seats[0]!;
  const rules = me.resolved.build.logic.rules;
  const fired = new Map<string, number>(), ticks = new Map<string, number>(), lostBy = new Map<string, number>(), takenBy = new Map<string, number>();
  const lost = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string, x: number) => m.set(k, (m.get(k) ?? 0) + x);
  const full = Math.max(1, me.bot.def.stats.hp);
  let last = "", total = 0, before = me.bot.hpFrac, dealt = 0;
  const recent: string[] = [];
  const beats: { lost: number; by: Record<string, number> }[] = [];
  const inBeat = (id: string, x: number) => {
    const i = Math.max(0, Math.floor(bout.time / NOTE_BEAT_SECONDS));
    while (beats.length <= i) beats.push({ lost: 0, by: {} });
    const b = beats[i]!;
    b.lost += x;
    b.by[id] = (b.by[id] ?? 0) + x;
  };
  while (!bout.over) {
    before = me.bot.hpFrac;
    // The rule in force when a blow lands is the one that was being obeyed going into the tick.
    const inForce = last;
    const events = bout.step();
    const id = me.bot.alive ? me.bot.intent?.ruleId ?? "" : "";
    if (id && id !== "none") {
      bump(ticks, id, 1);
      if (id !== last) bump(fired, id, 1);
      total++;
    }
    last = id;
    if (id) { recent.push(id); if (recent.length > 120) recent.shift(); }
    const blame = inForce || id;
    for (const e of events) {
      if (e.type === "hit" && e.victim === me.simId) {
        bump(lost, LOSS_WORD[e.weapon] ?? "The other machine's weapon", e.amount / full);
        bump(lostBy, blame, e.amount / full);
        inBeat(blame, e.amount / full);
      } else if (e.type === "hit" && e.attacker === me.simId && e.victim !== me.simId) {
        const v = bout.seatOf(e.victim);
        if (!v) continue;
        const share = e.amount / Math.max(1, v.bot.def.stats.hp);
        dealt += share;
        bump(takenBy, blame, share);
      } else if (e.type === "pitted" && e.bot === me.simId) {
        // A machine is seldom in the pit through the rule of the instant it fell: the loss is laid to the rule
        // that was in force for most of the two seconds before.
        const votes = new Map<string, number>();
        let most = blame;
        for (const r of recent) { bump(votes, r, 1); if ((votes.get(r) ?? 0) > (votes.get(most) ?? 0)) most = r; }
        bump(lost, "The pit", before);
        bump(lostBy, most, before);
        inBeat(most, before);
      }
    }
  }
  const result = bout.result();
  const left = result.condition[me.id] ?? 0;
  const w = bout.winnerIndex();
  const row = (id: string, words: string): RuleTally => ({ id, words, fired: fired.get(id) ?? 0, share: total ? r3((ticks.get(id) ?? 0) / total) : 0, lost: r3(lostBy.get(id) ?? 0), taken: r3(takenBy.get(id) ?? 0) });
  const rows = rules.map((r) => row(r.id, ruleWords(r)));
  if (ticks.get("default")) rows.push(row("default", NO_RULE));
  return {
    result,
    outcome: w < 0 ? "drawn" : w === me.index ? "won" : "lost",
    left,
    rules: rows,
    lost: [...lost.entries()].map(([where, share]) => ({ where, share: r3(share) })).filter((x) => x.share >= 0.005).sort((a, b) => b.share - a.share),
    dealt: r3(dealt),
    beats: beats.map((b) => ({ lost: r3(b.lost), by: Object.fromEntries(Object.entries(b.by).map(([k, v]) => [k, r3(v)])) })),
    inForce: Object.fromEntries(ticks),
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* Fifty trials: the same fights the form guide plays, with the tallies added up                     */
/* ------------------------------------------------------------------------------------------------ */

export interface SeriesReport {
  n: number;
  won: number;
  lost: number;
  drawn: number;
  /** Wins and half the draws, over n: the figure the form guide shows for the same pairing and number. */
  chance: number;
  /** How the bouts ended, most common first, for example "lost in the pit". */
  endings: { how: string; n: number }[];
  /** Mean length of a bout in seconds, and mean condition left. */
  seconds: number;
  left: number;
  /** Per rule: bouts it came up in, then the mean per bout of the single-bout figures. */
  rules: (RuleTally & { bouts: number })[];
  /** Where condition went, mean share of full condition a bout, largest first. */
  where: { where: string; share: number }[];
  dealt: number;
}

const END_WORD: Record<string, string> = {
  "won.knockout": "won by wrecking the other machine", "won.pit": "won by putting it in the pit", "won.judges": "won on the judges' cards",
  "lost.knockout": "lost, wrecked", "lost.pit": "lost in the pit", "lost.judges": "lost on the judges' cards", drawn: "no decision",
};

/**
 * `n` trial bouts of `a` against `b`, played a few at a time so a screen can stay alive: call step() until it
 * returns true, then report(). The bouts are the ones winChance(a, b, n) plays (same seeds, sides swapped on the odd
 * ones), so `chance` is the form guide's figure for the pairing, and it is put in the same cache.
 */
export class Series {
  private i = 0;
  private reports: TrialReport[] = [];
  constructor(readonly a: Fighter, readonly b: Fighter, readonly n = 50) {
    this.n = Math.max(2, Math.min(200, Math.round(n)));
  }
  get played(): number { return this.i; }
  get done(): boolean { return this.i >= this.n; }
  step(budgetMs = 12): boolean {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    while (this.i < this.n) {
      const swap = this.i % 2 === 1;
      this.reports.push(trial(swap ? [this.b, this.a] : [this.a, this.b], CHANCE_SEED0 + (this.i >> 1), swap ? 1 : 0));
      this.i++;
      if ((typeof performance !== "undefined" ? performance.now() : 0) - t0 >= budgetMs) break;
    }
    if (this.done) rememberChance(this.a, this.b, this.n, this.report().chance);
    return this.done;
  }
  report(): SeriesReport {
    const rs = this.reports, k = Math.max(1, rs.length);
    const count = (o: TrialReport["outcome"]) => rs.filter((r) => r.outcome === o).length;
    const won = count("won"), lost = count("lost"), drawn = count("drawn");
    const endings = new Map<string, number>();
    for (const r of rs) {
      const how = END_WORD[r.outcome === "drawn" ? "drawn" : `${r.outcome}.${r.result.reason}`] ?? r.outcome;
      endings.set(how, (endings.get(how) ?? 0) + 1);
    }
    const rules = new Map<string, RuleTally & { bouts: number }>();
    const where = new Map<string, number>();
    let seconds = 0, left = 0, dealt = 0;
    for (const r of rs) {
      seconds += r.result.seconds;
      dealt += Math.min(1, r.dealt);
      for (const x of r.rules) {
        const t = rules.get(x.id) ?? { id: x.id, words: x.words, fired: 0, share: 0, lost: 0, taken: 0, bouts: 0 };
        t.fired += x.fired / k; t.share += x.share / k; t.lost += x.lost / k; t.taken += x.taken / k;
        if (x.fired > 0) t.bouts++;
        rules.set(x.id, t);
      }
      for (const l of r.lost) where.set(l.where, (where.get(l.where) ?? 0) + l.share / k);
      left += r.left;
    }
    return {
      n: rs.length, won, lost, drawn, chance: (won + drawn / 2) / k,
      endings: [...endings.entries()].map(([how, n]) => ({ how, n })).sort((p, q) => q.n - p.n),
      seconds: Math.round(seconds / k), left: r3(left / k),
      rules: [...rules.values()].map((t) => ({ ...t, fired: Math.round(t.fired * 10) / 10, share: r3(t.share), lost: r3(t.lost), taken: r3(t.taken) })),
      where: [...where.entries()].map(([w, share]) => ({ where: w, share: r3(share) })).filter((x) => x.share >= 0.005).sort((p, q) => q.share - p.share),
      dealt: r3(dealt / k),
    };
  }
}
