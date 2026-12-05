/**
 * A new operator's first face. DOM-free.
 *
 * `advise` reads the coming beat the way the lamp does: it steps a copy of the fight once under each order that costs
 * nothing (a call, or an item of plant) and names the one that plainly betters saying nothing. Nothing is guessed.
 * `pickLesson` picks, from the seeds that follow the one the descent gave, a fight in which the first order is plainly
 * right, the machine still wins if the operator says nothing all through, and comes off the floor in visibly worse
 * condition for it. `adviser` is the operator that does as the strip says, for the check script.
 */
import type { Operator } from "./operators";
import { Face, PLANT_NAME, REFUGES, type ActKey, type FaceSetup, type PlantKey } from "./rules";
import { forecast } from "./words";

export interface Advice {
  act: ActKey;
  /** The button's name and its key. */
  label: string;
  key: string;
  /** Condition the player's machine loses and takes off the lamped unit in the beat, in points, saying nothing. */
  quiet: { own: number; unit: number };
  /** The same under the order advised. */
  with: { own: number; unit: number };
  /** The order ends the fight in the player's favour this beat. */
  wins: boolean;
  /** One sentence, for the strip. */
  text: string;
}

const CALLS: ActKey[] = ["press", "tome", "hold"];
const CALL_LABEL: Partial<Record<ActKey, [string, string]>> = { press: ["Press", "P"], tome: ["To me", "T"], hold: ["Hold", "H"] };
/** How much better than saying nothing an order must be before it is called plainly right: a share of full condition. */
const PLAIN = 0.08;

interface Read { own: number; unit: number; score: number; wins: boolean; loses: boolean }
function read(face: Face, lamp: number, act: ActKey): Read | null {
  const f = face.clone();
  if (f.illegal({ lamp, act })) return null;
  const u = f.markIndex();
  const own0 = f.own.hp;
  const unit0 = f.bot(u).hp;
  f.runBeat({ lamp, act });
  const own = own0 - f.own.hp;
  const unit = unit0 - f.bot(u).hp;
  const wins = !!f.outcome?.win;
  const loses = !!f.outcome && !f.outcome.win;
  return { own, unit, wins, loses, score: unit / f.bot(u).def.stats.hp - own / f.own.def.stats.hp + (wins ? 1 : 0) - (loses ? 2 : 0) };
}

const about = (n: number) => (n < 0.5 ? "nothing" : `about ${Math.round(n)}`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The order to try this beat. Tools are left out: they are counted across the descent and a new operator should not be
 * told to spend them at a Class A face. The pit lever is left out too: a unit down the pit pays nothing.
 */
export function advise(face: Face): Advice {
  const lamp = face.markIndex();
  const own = face.name(0);
  const quiet = read(face, lamp, "wait") ?? { own: 0, unit: 0, score: 0, wins: false, loses: false };
  const plant = REFUGES[face.refuge].plant.filter((k) => k !== "pit" && !face.spent.includes(k));
  let best: { act: ActKey; r: Read } | null = null;
  // Calls first: when a call and an item of plant do as well as each other, the call is the one to learn.
  for (const act of [...CALLS, ...plant] as ActKey[]) {
    const r = read(face, lamp, act);
    if (r && (!best || r.score > best.r.score + 0.02)) best = { act, r };
  }
  const unit = face.name(lamp);
  const nothing: Advice = {
    act: "wait", label: "Say nothing", key: "Space", quiet, with: quiet, wins: quiet.wins,
    text: `This beat no order betters leaving ${own} to itself: say nothing (Space).`,
  };
  if (!best || best.r.score - quiet.score < PLAIN) return nothing;
  const { act, r } = best;
  const isPlant = !CALL_LABEL[act];
  const label = CALL_LABEL[act]?.[0] ?? capital(PLANT_NAME[act as PlantKey]);
  const key = CALL_LABEL[act]?.[1] ?? String(REFUGES[face.refuge].plant.indexOf(act as PlantKey) + 1);
  const said = `say nothing and ${own} loses ${about(quiet.own)}${quiet.own >= 0.5 ? " points of condition" : ""} and takes ${about(quiet.unit)} off ${unit}`;
  const done = r.wins ? `${unit} is out before the beat ends` : `it loses ${about(r.own)} and takes ${about(r.unit)}`;
  return {
    act, label, key, quiet, with: r, wins: r.wins,
    text: `This beat, try ${label} (${key}): ${said}; ${isPlant ? `work the ${PLANT_NAME[act as PlantKey]}` : `call ${label.toLowerCase()}`} and ${done}.`,
  };
}

/** The operator who does what the strip says, every beat. */
export const adviser: Operator = { name: "the strip", pick: (face) => ({ lamp: face.markIndex(), act: advise(face).act }) };

function playSilent(face: Face): void {
  while (!face.outcome) face.runBeat({ lamp: face.markIndex(), act: "wait" });
}

export interface LessonPick { seed: number; tried: number; found: boolean }
/**
 * The seed of the set piece. Deterministic for the setup: the same descent gets the same fight if the page is loaded
 * again. Falls back to the seed given when none of the `tries` that follow it will do.
 */
export function pickLesson(setup: FaceSetup, tries = 40): LessonPick {
  // Should no set piece turn up: the first fight a silent operator wins, so that the first face is not lost to saying nothing.
  let spare: number | null = null;
  for (let i = 0; i < tries; i++) {
    const seed = setup.seed + i * 101;
    const mk = () => new Face({ ...setup, seed });
    const start = mk();
    const first = advise(start);
    const full = start.own.def.stats.hp;
    // Beat one: a call that plainly saves the machine a blow, and the lamp on the unit can be seen to forecast the blow.
    const struck = (forecast(start, start.markIndex(), "wait")?.dealt ?? 0) * start.bot(start.markIndex()).def.stats.hp;
    const plain = !!CALL_LABEL[first.act] && !first.wins && struck >= 0.06 * full
      && first.quiet.own >= 0.08 * full && first.with.own <= 0.35 * first.quiet.own && first.with.unit >= first.quiet.unit - 0.03 * full;
    if (!plain && (spare !== null || i >= 8)) continue;
    // Saying nothing all through still wins, and comes off the floor visibly the worse for it.
    const silent = mk();
    playSilent(silent);
    if (!silent.outcome?.win) continue;
    if (spare === null) spare = seed;
    if (!plain || silent.own.hpFrac < 0.3) continue;
    const told = mk();
    while (!told.outcome) told.runBeat(adviser.pick(told, null));
    if (!told.outcome.win || told.own.hpFrac < silent.own.hpFrac + 0.15) continue;
    return { seed, tried: i + 1, found: true };
  }
  return { seed: spare ?? setup.seed, tried: tries, found: false };
}
