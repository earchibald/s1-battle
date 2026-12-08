/**
 * A new operator's first face. DOM-free.
 *
 * `advise` reads the coming beat the way the lamp does: it steps a copy of the fight once under each order that costs
 * nothing (a call, or an item of plant) and names the one that plainly betters saying nothing. Nothing is guessed.
 * `pickLesson` picks, from the seeds that follow the one the descent gave, a fight in which the first order is plainly
 * right, the machine still wins if the operator says nothing all through, and comes off the floor in visibly worse
 * condition for it. `adviser` is the operator that does as the strip says, for the check script.
 */
import { tryOrder, type Operator, type SavedBeat } from "./operators";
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
    // The strip weighs calls and levers only, and says so: the end card of this face judges by the same orders.
    text: `This beat no call and no lever betters leaving ${own} to itself: say nothing (Space). The fusees and the weld gun are kept for the descent.`,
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

const DID: Partial<Record<ActKey, string>> = { wait: "said nothing", press: "called press", tome: "called to me", hold: "called hold", switch: "called switch", weld: "used the weld gun", fusee: "threw a fusee", pump: "threw the pump lever", draw: "showed the flag" };
const SAY: Partial<Record<ActKey, string>> = { wait: "say nothing", press: "call press", tome: "call to me", hold: "call hold" };
const didWord = (a: ActKey) => DID[a] ?? `worked the ${PLANT_NAME[a as PlantKey] ?? a}`;
const sayWord = (a: ActKey) => SAY[a] ?? `work the ${PLANT_NAME[a as PlantKey] ?? a}`;

/**
 * The end card's line on the first face. The verdict's fault (R7): the strip said "say nothing", the resident did, and
 * the general after-fight line (operators.ts, `fightLesson`) then marked that beat for a fusee, since it weighs every
 * order and the strip leaves the tools out. On the taught face the card judges by the strip's own orders: a beat where
 * the resident did as the strip said is never marked, and a beat they went their own way is set against the strip's
 * order there. Returns the beat it marks (0 for none) with the line.
 */
export function taughtLine(saved: SavedBeat[]): { beat: number; followed: number; line: string } {
  let top: { beat: number; did: ActKey; card: ActKey; gain: number; wins: boolean; saves: boolean } | null = null;
  let followed = 0;
  saved.forEach((s, i) => {
    const card = advise(s.before).act;
    const did = s.before.resolve(s.order.act);
    if (did === card) { followed++; return; }
    const got = tryOrder(s.before, s.order);
    const r = tryOrder(s.before, { lamp: s.before.markIndex(), act: card });
    if (!got || !r) return;
    const gain = r.score - got.score;
    if (!top || gain > top.gain) top = { beat: i + 1, did, card, gain, wins: r.wins && !got.wins, saves: got.loses && !r.loses };
  });
  const n = saved.length;
  if (followed === n) return { beat: 0, followed, line: `The report marks no beat: at each of the ${n} beats you gave the order the card named.` };
  const t = top as { beat: number; did: ActKey; card: ActKey; gain: number; wins: boolean; saves: boolean } | null;
  if (!t || t.gain < 0.05) return { beat: 0, followed, line: `The report marks no beat. You gave the card's order at ${followed} of ${n}, and where you gave another it made little odds.` };
  const own = saved[0]!.before.name(0);
  const effect = t.wins ? "the face was yours on that beat" : t.saves ? `${own} would have stayed on the floor` : `the beat would have gone better by about ${Math.round(t.gain * 100)} in 100 of a machine's condition`;
  return { beat: t.beat, followed, line: `The report marks beat ${t.beat}. You ${didWord(t.did)}. The card said to ${sayWord(t.card)}: had you done so, ${effect}.` };
}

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
