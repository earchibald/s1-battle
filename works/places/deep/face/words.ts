/**
 * What a beat was, and what the lamp says the next one will be, in plain words. DOM-free.
 * The lamp's forecast is not a guess: it steps a copy of the fight one beat with the operator saying nothing.
 */
import { ARENA, padFireCount, pitPhase, sawPhase, shockPulseCount, ventPhase } from "../../../../src/sim/arena";
import { DT } from "../../../../src/sim/driver";
import type { HitWeapon } from "../../../../src/sim/events";
import { BEAT_TICKS, FACE_TICKETS, FLOORS, HEAVY_REACH, PLANT_DOES, PLANT_FLOOR, PLANT_NAME, PLANT_PLURAL, PIT_BRASS_TO_LEVEL, isHazard, patchOf, standingOn, zoneWord, type ActKey, type BeatReport, type Face, type Hit, type PlantKey, type Side } from "./rules";

/**
 * The Shot-firer's third ticket (Reading the roof): the lamp aimed at an item of plant says what it acts on, as it
 * stands, and the patch of floor it covers (widened on the Chargeman's ticket). Null without the ticket.
 */
export function plantReading(face: Face, k: PlantKey): { text: string; patch: { x: number; y: number; hx: number; hy: number }[] } | null {
  if (!face.flag(FACE_TICKETS.readPlant)) return null;
  const heavy = face.flag(FACE_TICKETS.heavy);
  const patch = patchOf(k, heavy ? HEAVY_REACH : 0);
  const on: string[] = [], by: string[] = [];
  for (let i = 0; i < face.ids.length; i++) {
    const b = face.bot(i);
    if (!b.alive) continue;
    const d = Math.min(...patch.map((a) => Math.max(0, Math.abs(b.p.x - a.x) - a.hx, Math.abs(b.p.y - a.y) - a.hy)));
    if (d <= 0) on.push(face.name(i));
    else by.push(`${face.name(i)} ${Math.max(1, Math.round(d))} m off`);
  }
  const name = PLANT_NAME[k];
  const is = PLANT_PLURAL[k] ? "are" : "is";
  const what = `The ${name}: ${PLANT_DOES[k]}${heavy ? `, and ${HEAVY_REACH} m round it on your heavy charge` : ""}.`;
  const who = on.length ? `${on.join(" and ")} ${on.length > 1 ? "are" : "is"} on it now.` : `Nobody is on it now${by.length ? `: ${by.join(", ")}` : ""}.`;
  const spent = face.spent.includes(k) ? ` The ${name} ${is} spent.` : "";
  return { text: `${what} ${who}${spent}`, patch };
}

/** The floor clock, as the Company writes a time: 0.15 is fifteen seconds after the bell. */
export const clock = (s: number) => `${Math.floor((s + 0.01) / 60)}:${String(Math.floor((s + 0.01) % 60)).padStart(2, "0")}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export function conditionWord(frac: number): string {
  if (frac > 0.75) return "sound";
  if (frac > 0.5) return "marked";
  if (frac > 0.25) return "damaged";
  return "failing";
}

const WEAPON_WORD: Partial<Record<HitWeapon, string>> = { saw: "saw", hammer: "hammer", crush: "jaws", flip: "flipper", spinner: "bar", torch: "flame", ram: "ram plate" };
const SIDE_WORD: Record<Side, string> = { front: "from the front", rear: "from the rear", left: "on its left flank", right: "on its right flank" };

function most<T extends string>(hits: Hit[], key: (h: Hit) => T | null): { top: T | null; share: number } {
  const sums = new Map<T, number>();
  let total = 0;
  for (const h of hits) {
    const k = key(h);
    if (k === null) continue;
    sums.set(k, (sums.get(k) ?? 0) + h.amt);
    total += h.amt;
  }
  let top: T | null = null;
  for (const [k, v] of sums) if (top === null || v > sums.get(top)!) top = k;
  return { top, share: top === null || total <= 0 ? 0 : sums.get(top)! / total };
}

export interface WordOptions {
  /** Keep only the sentences that concern this machine (the lamp). */
  only?: number;
  /** "past" for the log, "coming" for a forecast. */
  tense?: "past" | "coming";
}

/** What happened in a beat, as sentences: who struck whom, with what, where on the floor and from which side. */
export function beatWords(face: Face, rep: BeatReport, opt: WordOptions = {}): string[] {
  const out: string[] = [];
  const ids = face.ids;
  const past = (opt.tense ?? "past") === "past";
  const about = (id: string) => opt.only === undefined || ids[opt.only] === id;
  for (const a of ids) {
    for (const v of ids) {
      if (a === v || !(about(a) || about(v))) continue;
      const hs = rep.hits.filter((h) => h.a === a && h.v === v && !h.burn && !isHazard(h.w) && h.w !== "wall" && h.w !== "landing");
      if (!hs.length) continue;
      const sum = hs.reduce((s, h) => s + h.amt, 0);
      if (sum < 0.5) continue;
      const weapon = most(hs, (h) => (WEAPON_WORD[h.w] ?? null) as string | null).top;
      const side = most(hs, (h) => h.side);
      const zone = most(hs, (h) => h.zone).top;
      const where = zone ? (zone === "centre" ? ", in the centre" : `, in the ${zone}`) : "";
      const from = side.top ? `, ${side.share < 0.8 ? "mostly " : ""}${SIDE_WORD[side.top]}` : "";
      out.push(`${face.nameOf(a)} ${past ? "struck" : "strikes"} ${face.nameOf(v)} ${times(hs.length)}${weapon ? ` with the ${weapon}` : ""} for about ${Math.round(sum)}${where}${from}.`);
    }
  }
  for (const v of ids) {
    if (!about(v)) continue;
    const who = face.nameOf(v);
    const thrown = rep.hits.filter((h) => h.v === v && (h.w === "wall" || h.w === "landing")).reduce((s, h) => s + h.amt, 0);
    if (thrown >= 0.5) out.push(`${who} ${past ? "was thrown about and took" : "is thrown about and takes"} about ${Math.round(thrown)}.`);
    const burn = rep.hits.filter((h) => h.v === v && h.burn).reduce((s, h) => s + h.amt, 0);
    if (burn >= 0.5) out.push(`${who} ${past ? "burned" : "burns"} for about ${Math.round(burn)}.`);
    for (const [w, name] of [
      ["saws", "cutters"],
      ["vent", "burners"],
      ["shock", "live plates"],
    ] as [HitWeapon, string][]) {
      for (const plant of [true, false]) {
        const sum = rep.hits.filter((h) => h.v === v && h.w === w && h.plant === plant).reduce((s, h) => s + h.amt, 0);
        if (sum >= 0.5) out.push(`The ${name}${plant ? ", on your working," : ", on the floor's own timer,"} ${past ? "caught" : "catch"} ${who} for about ${Math.round(sum)}.`);
      }
    }
  }
  for (const m of rep.marks) {
    const [what, id, src] = m.split(":") as [string, string, string | undefined];
    if (!about(id)) continue;
    const who = face.nameOf(id);
    const how = src === "plant" ? "on your working" : "on the floor's own timer";
    if (what === "pitted") out.push(`${who} ${past ? "went" : "goes"} down the pit, ${how}.`);
    else if (what === "kicked") out.push(`The kick plate ${past ? "threw" : "throws"} ${who}, ${how}.`);
    else if (what === "stalled") out.push(`A live plate ${past ? "stalled" : "stalls"} ${who}, ${how}.`);
    else if (what === "shocked") {
      const s = FLOORS[face.floor].live?.stall ?? 3;
      out.push(past ? `The floor discharged under ${who} while it was driving and stalled it for ${s} seconds.` : `The floor discharges under ${who} while it is driving and stalls it for ${s} seconds.`);
    } else if (what === "spared") out.push(past ? `${who} was standing still when the floor discharged and was passed over.` : `${who} is standing still when the floor discharges and is passed over.`);
    else if (what === "destroyed") out.push(`${who} is destroyed.`);
  }
  return out;
}

export interface Forecast {
  /** Machine index it is about. */
  about: number;
  /** The order the copy was given. */
  act: ActKey;
  text: string;
  /** Where the machine goes during the beat, for the chalk line on the floor. */
  path: { x: number; y: number }[];
  /** Condition it takes and deals in the beat, as shares of its own and its target's full condition. */
  taken: number;
  dealt: number;
  /** Deputy's lamp: what the floor's own timer does to the player's machine. */
  floor: string;
  /** Does the player's machine last the beat? */
  ownSurvives: boolean;
  /** The machine it goes for most of the beat, by name, or null. */
  target: string | null;
}

const LEAD: Partial<Record<ActKey, string>> = { wait: "If you say nothing", press: "If you call press", tome: "If you call to me", hold: "If you call hold" };

/** Step a copy of the fight one beat under `act` and say what machine `i` does. */
export function forecast(face: Face, i: number, act: ActKey = "wait"): Forecast | null {
  if (face.outcome || !face.bot(i).alive) return null;
  const f = face.clone();
  if (f.illegal({ lamp: face.lamp, act })) return null;
  const path: { x: number; y: number }[] = [{ ...f.bot(i).p }];
  let k = 0;
  // What the machine is going for: the target its brain holds most of the beat.
  const aims = new Map<string, number>();
  const rep = f.runBeat({ lamp: face.lamp, act }, () => {
    if (++k % 10 === 0 && f.bot(i).eliminated !== "pitted") path.push({ ...f.bot(i).p });
    const tg = f.bot(i).intent?.target;
    if (tg && f.bot(i).alive) aims.set(tg, (aims.get(tg) ?? 0) + 1);
  });
  const aimId = [...aims.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  if (f.bot(i).eliminated !== "pitted") path.push({ ...f.bot(i).p });
  // Gaps are read against the other side: the player's machine against the marked unit, a neighbour's against the unit
  // it goes for, a unit against the player's machine (or the neighbour's once the player's is out).
  const other = i === 0 ? f.markIndex() : f.isUnit(i) ? (f.oursAlive()[0] ?? 0) : Math.max(0, f.ids.indexOf(f.mateTarget(f.bot(i))));
  const gap = (ps: { x: number; y: number }[]) => Math.hypot(ps[i]!.x - ps[other]!.x, ps[i]!.y - ps[other]!.y);
  const g0 = gap(rep.pos0);
  const g1 = gap(rep.pos1);
  const move = g1 - g0 < -1.5 ? "closes in" : g1 - g0 > 1.5 ? "backs off" : g1 < 3.5 ? "stays in close" : "keeps its distance";
  const words = beatWords(f, rep, { only: i, tense: "coming" });
  const b = f.bot(i);
  const on = b.alive ? standingOn(b) : [];
  const end = b.alive ? ` It ends the beat in the ${zoneWord(b.p)}${on.length ? `, on ${on.map((x) => PLANT_FLOOR[x]).join(" and ")}` : ""}.` : "";
  const id = face.ids[i]!;
  const ownId = face.ids[0]!;
  const full = face.bot(i).def.stats.hp;
  const taken = rep.hits.filter((h) => h.v === id).reduce((s, h) => s + h.amt, 0) / full;
  const dealt = rep.hits.filter((h) => h.a === id && h.v !== id).reduce((s, h) => s + h.amt, 0) / full;
  // The floor's own timer on the player's machine.
  const fl: string[] = [];
  for (const [w, name] of [
    ["saws", "cutters"],
    ["vent", "burners"],
    ["shock", "live plates"],
  ] as [HitWeapon, string][]) {
    const sum = rep.hits.filter((h) => h.v === ownId && h.w === w && !h.plant).reduce((s, h) => s + h.amt, 0);
    if (sum >= 0.5) fl.push(`the ${name} catch it for about ${Math.round(sum)}`);
  }
  for (const m of rep.marks) {
    const [what, mid, src] = m.split(":");
    if (mid !== ownId || src !== "cycle") continue;
    if (what === "pitted") fl.push("it goes down the pit");
    else if (what === "kicked") fl.push("the kick plate throws it");
    else if (what === "stalled") fl.push("a live plate stalls it");
    else if (what === "shocked") fl.push("the floor discharges while it is driving and stalls it");
    else if (what === "spared") fl.push("it is standing still when the floor discharges and is passed over");
  }
  return {
    about: i,
    act,
    text: `${LEAD[act] ?? "If you do that"}, ${face.name(i)} ${move}. ${words.length ? words.join(" ") : "No blows land on it or from it."}${end}`,
    path,
    taken,
    dealt,
    floor: fl.length ? `${cap(fl.join(", "))}.` : "The floor's own timer does not touch it this beat.",
    target: aimId && aimId !== id ? face.nameOf(aimId) : null,
    ownSurvives: f.own.alive,
  };
}

/** What the chamber's own cycle will do during the coming beat. */
export function cycleWords(face: Face): string {
  const t0 = face.world.fightTime;
  const out: string[] = [];
  let saws = -1;
  let vents = -1;
  let pad = -1;
  let pit = pitPhase(t0) === "open" ? 0 : -1;
  const plates: string[] = [];
  for (let k = 1; k <= BEAT_TICKS; k++) {
    const t = t0 + k * DT;
    if (saws < 0 && sawPhase(t) === "up") saws = t;
    if (vents < 0 && ARENA.vents.slots.some((_, i) => ventPhase(i, t) === "erupting")) vents = t;
    if (pad < 0 && padFireCount(t) !== padFireCount(t - DT)) pad = t;
    if (pit < 0 && pitPhase(t) === "open") pit = t;
    if (shockPulseCount(t) !== shockPulseCount(t - DT)) plates.push(`${(shockPulseCount(t) - 1) % 2 === 0 ? "west" : "east"} live plate at ${clock(t)}`);
  }
  // A racked floor: only what stands on the open ground is worth saying.
  const L = FLOORS[face.floor].live;
  if (L && face.dischargeIn(face.beats)) out.push(`the floor discharges at ${clock(t0 + L.at)}`);
  if (saws >= 0 && (face.onGround("cutw") || face.onGround("cute"))) out.push(`cutters up from ${clock(saws)}`);
  if (vents >= 0 && face.onGround("burners")) out.push(`burners from ${clock(vents)}`);
  if (pad >= 0 && face.onGround("kick")) out.push(`kick plate at ${clock(pad)}`);
  if (face.onGround("plates")) out.push(...plates);
  if (face.onGround("pit")) {
    if (pit === 0) out.push("pit open");
    else if (pit > 0) out.push(`pit opens at ${clock(pit)}`);
  }
  return out.length ? out.join(", ") : "nothing due";
}

/** The Company's line on how it ended. */
export function resultWords(face: Face): { head: string; lines: string[] } {
  const o = face.outcome!;
  const at = `${clock(o.fightTime)} on the floor clock, beat ${face.beats}`;
  const lines: string[] = [];
  let head: string;
  if (o.reason === "withdrew") {
    head = "Withdrawn";
    lines.push(`You signalled the winder at ${at}. The cab is pulled back to the inset and the face is left standing. It is entered in the report.`);
  } else if (o.reason === "judges") {
    head = o.win ? "The face is yours, on the clock" : "The face is lost, on the clock";
    lines.push(`Time at ${at}. Judged on condition: ${face.ids.map((_, i) => `${face.name(i)} ${Math.round(face.frac(i) * 100)}%`).join(", ")}.`);
  } else if (o.reason === "draw") {
    head = "The face is lost";
    lines.push(`Every machine is out at ${at}.`);
  } else if (o.win) {
    head = "The face is yours";
    const by = face.mates().find((i) => face.bot(i).alive);
    lines.push(!face.own.alive && by !== undefined ? `The Company's machines are out at ${at}. ${face.name(0)} was out before the end: ${face.name(by)} finished the face.` : `The Company's machines are out at ${at}.`);
  } else {
    head = "The face is lost";
    const mates = face.mates().map((i) => face.name(i));
    lines.push(mates.length ? `${face.name(0)} and ${mates.join(" and ")} are both out at ${at}. Both are winched home for repair and the cab is pulled back to the inset.` : `${face.name(0)} is out at ${at}. It is winched home for repair and the cab is pulled back to the inset.`);
  }
  for (const i of face.units()) {
    const b = face.bot(i);
    if (b.eliminated === "pitted") lines.push(`${face.name(i)} went down the pit. A unit down the trapdoor leaves no salvage and no plate on the floor. It will turn up a level lower.${o.win && face.level <= PIT_BRASS_TO_LEVEL ? ` On Level ${face.level} the face's brass is paid all the same.` : ""}`);
    else if (b.eliminated === "destroyed") lines.push(`${face.name(i)} was beaten on the floor. Its salvage is yours.`);
    else if (o.win && o.reason === "judges") lines.push(`${face.name(i)} stood down on the clock. Its salvage is yours.`);
  }
  if (face.own.alive) lines.push(`${face.name(0)} leaves the floor at ${Math.round(face.own.hpFrac * 100)}% condition. Weld gun ${face.welds} left, fusees ${face.fusees} left.`);
  for (const i of face.mates()) {
    const b = face.bot(i);
    const paid = o.win ? " Its own salvage for the face goes to its keeper." : "";
    lines.push(b.alive ? `${face.name(i)}, with you, leaves the floor at ${Math.round(b.hpFrac * 100)}% condition.${paid}` : `${face.name(i)}, with you, is out${b.eliminated === "pitted" ? ", down the pit" : ""}. It is winched back to the cab.${paid}`);
  }
  return { head, lines };
}
