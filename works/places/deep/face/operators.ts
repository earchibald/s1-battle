/**
 * Scripted operators, for the headless check and the demo page. DOM-free.
 * `ruleOfThumb` reads only what the screen shows a player: where machines stand, condition, last beat's report and the
 * lamp's forecast of the coming beat. It is the "rule of thumb" operator of scripts/delve-face.ts with "to me" for
 * "fall back".
 */
import { FLOORS, PLANT_NAME, WELD_FRAC, areaOf, inArea, type BeatReport, type Face, type Order, type PlantKey } from "./rules";
import { forecast } from "./words";

export interface Operator {
  name: string;
  pick(face: Face, last: BeatReport | null): Order;
}

export const sayNothing: Operator = { name: "no orders", pick: (face) => ({ lamp: face.markIndex(), act: "wait" }) };

export const ruleOfThumb: Operator = {
  name: "rule of thumb",
  pick(face, last) {
    const own = face.own;
    const u = face.markIndex();
    const unit = face.bot(u);
    const ownId = face.ids[0]!;
    const full = own.def.stats.hp;
    const took = last ? last.hits.filter((h) => h.v === ownId).reduce((s, h) => s + h.amt, 0) / full : 0;
    const dealt = last ? last.hits.filter((h) => h.a === ownId && h.v !== ownId).reduce((s, h) => s + h.amt, 0) / full : 0;
    const gap = Math.hypot(own.p.x - unit.p.x, own.p.y - unit.p.y);
    const lamp = u;
    const can = (act: Order["act"], on = lamp) => !face.illegal({ lamp: on, act });
    // 1. Plant: only with a unit on it and your own machine, and a neighbour's, off it.
    const order: PlantKey[] = ["pit", "plates", "kick", "cutw", "cute", "burners"];
    const plant = (): Order | null => {
      for (const k of order) {
        if (!face.plantReady().includes(k)) continue;
        if (face.unitsAlive().some((i) => inArea(face.bot(i), k)) && !face.oursAlive().some((i) => inArea(face.bot(i), k))) return { lamp, act: k };
      }
      return null;
    };
    // Your machine out and a neighbour's still fighting: the levers and the fusee are all that is left to you.
    if (!own.alive) return plant() ?? (can("fusee", u) && unit.stun <= 0.5 ? { lamp: u, act: "fusee" } : { lamp, act: "wait" });
    // A live floor says so under the orders: on the beat it discharges, hold.
    if (face.dischargeIn(face.beats)) return { lamp, act: "hold" };
    const worked = plant();
    if (worked) return worked;
    // The lamp, when it is on the marked unit: what that unit does to your machine if you say nothing.
    const read = face.lamp === u && !face.lampBlind(u) ? forecast(face, u, "wait") : null;
    // 2. A fusee when the unit is about to hurt your machine.
    if (can("fusee", u) && unit.stun <= 0.5) {
      const danger = read ? read.dealt * unit.def.stats.hp / full >= 0.08 || !read.ownSurvives : took >= 0.08 && gap <= 4.5;
      if (danger) return { lamp: u, act: "fusee" };
    }
    // The Wet Levels: pump when your machine is about to be standing in water and the unit is not.
    if (face.wet && can("pump")) {
      const line = -10 + face.waterNext();
      if (own.p.y < line && unit.p.y >= line) return { lamp, act: "pump" };
    }
    // 3. The weld gun once a full charge will take.
    if (can("weld") && own.hpFrac <= 1 - WELD_FRAC) return { lamp, act: "weld" };
    // 4. Calls: come away for a beat when taking much more than giving; press when nothing is happening.
    if (last && took >= 0.1 && dealt < took * 0.5 && last.act !== "tome") return { lamp, act: "tome" };
    if (last && took + dealt < 0.01 && gap > 4 && face.beats >= 2) return { lamp, act: "press" };
    return { lamp, act: "wait" };
  },
};

/** The first sample of a track that lies on any of these rectangles, or -1. */
function firstOn(path: { x: number; y: number }[], areas: { x: number; y: number; hx: number; hy: number }[], pad: number): number {
  return path.findIndex((p) => areas.some((a) => Math.abs(p.x - a.x) < a.hx + pad && Math.abs(p.y - a.y) < a.hy + pad));
}

/**
 * The practised operator: the rule of thumb, and what a resident learns of each floor and each post from the head
 * line, the lamp's track and the beat reports. It reads nothing a screen does not show.
 *   The saw bench: raise a cutter in the beat the unit's track reaches its slot before the house machine's does.
 *   The switch room: on a live beat, come away to the corner unless the unit is already standing on the plate.
 *   Plant a post has given notice of: come away from it, and press a post it has caught.
 *   Water: keep the pump for when the house machine is the one standing in it.
 */
export const practised: Operator = {
  name: "practised",
  pick(face, last) {
    if (!face.own.alive) return ruleOfThumb.pick(face, last);
    const own = face.own;
    const u = face.markIndex();
    const unit = face.bot(u);
    const lamp = u;
    const can = (act: Order["act"]) => !face.illegal({ lamp, act });
    const fused = unit.stun > 1;
    // What is live in the coming beat without a lever: what the post has given notice of.
    const due = face.postPlan(face.beats);
    const tracks = () => ({ theirs: face.lampBlind(u) ? [] : forecast(face, u, "wait")?.path ?? [], ours: forecast(face, 0, "wait")?.path ?? [] });
    // Plant Item 4/S in its second manner answers the shutter bell: ring it with the pit lever, and throw the lever
    // again if it is standing on the trapdoor when the beat is up.
    if (face.piece === "item" && face.phaseIn(face.beats) === 2 && can("pit") && !inArea(own, "pit")) {
      if (face.answering(face.beats) ? inArea(unit, "pit") : face.chargesLeft("pit") >= 1) return { lamp, act: "pit" };
    }
    // A cutter that takes the first machine onto it: raise it when the track says that machine is the unit.
    if (FLOORS[face.floor].holds) {
      const t = tracks();
      for (const k of ["cutw", "cute"] as PlantKey[]) {
        if (!face.plantReady().includes(k) || due.includes(k)) continue;
        const a = firstOn(t.theirs, areaOf(k), unit.radius * 0.5);
        const b = firstOn(t.ours, areaOf(k), own.radius * 0.5 + 0.3);
        if (a >= 0 && a <= 18 && (b < 0 || a + 3 < b)) return { lamp, act: k };
      }
    }
    // Plant live on a timer or on the post's order takes the first machine onto it: let that be the unit.
    if (due.length && !fused) {
      const areas = due.flatMap((k) => areaOf(k));
      const t = tracks();
      // It comes live two seconds in: the tracks are sampled six times a second.
      const a = firstOn(t.theirs.slice(12), areas, unit.radius * 0.5);
      const b = firstOn(t.ours.slice(12), areas, own.radius * 0.5 + 0.3);
      if (b >= 0 && (a < 0 || b <= a + 3) && can("tome")) return { lamp, act: "tome" };
    }
    // A unit stalled on the floor is to be pressed while it lasts.
    if (last && unit.stun > 1.2 && own.stun <= 0.2 && Math.hypot(own.p.x - unit.p.x, own.p.y - unit.p.y) > 2.5) return { lamp, act: "press" };
    return ruleOfThumb.pick(face, last);
  },
};

/** What one order would do this beat, tried on a copy of the fight. Null when the order cannot be given. */
export function tryOrder(face: Face, o: Order): { score: number; wins: boolean; loses: boolean } | null {
  if (face.illegal(o)) return null;
  const f = face.clone();
  const full = f.own.def.stats.hp;
  const own0 = f.own.hp;
  const units0 = f.unitsAlive().reduce((s, i) => s + f.bot(i).hpFrac, 0);
  f.runBeat(o);
  const units1 = f.unitsAlive().reduce((s, i) => s + f.bot(i).hpFrac, 0);
  const wins = !!f.outcome?.win;
  const loses = !!f.outcome && !f.outcome.win;
  return { score: units0 - units1 - (own0 - f.own.hp) / full + (wins ? 1 : 0) - (loses ? 2 : 0), wins, loses };
}

/** What an order costs beyond the beat: tools are for the whole descent and plant has few charges. */
const PRICE: Partial<Record<Order["act"], number>> = { weld: 0.02, fusee: 0.07, pit: 0.05, kick: 0.04, plates: 0.04, cutw: 0.04, cute: 0.04, burners: 0.04 };

/** Every order worth trying this beat. */
export function ordersNow(face: Face): Order[] {
  const u = face.markIndex();
  const out: Order[] = [{ lamp: u, act: "wait" }, { lamp: u, act: "press" }, { lamp: u, act: "tome" }, { lamp: u, act: "hold" }];
  if (face.unitsAlive().length > 1) out.push({ lamp: u, act: "switch" });
  out.push({ lamp: u, act: "weld" }, { lamp: u, act: "fusee" }, { lamp: u, act: "pump" });
  for (const k of face.plantReady()) out.push({ lamp: u, act: k });
  return out.filter((o) => !face.illegal(o));
}

/**
 * The skilled operator: reads the coming beat under every order (as a resident with the Presentation lamp and practice
 * would) and gives the one that leaves the fight best, counting what a tool or a charge of plant is worth later.
 */
export const skilled: Operator = {
  name: "skilled",
  pick(face) {
    let best: Order = { lamp: face.markIndex(), act: "wait" };
    let top = -Infinity;
    for (const o of ordersNow(face)) {
      const r = tryOrder(face, o);
      if (!r) continue;
      let s = r.score - (r.wins ? 0 : PRICE[o.act] ?? 0);
      if (o.act === "weld" && face.own.hpFrac > 1 - face.horizon.weldFrac) s -= 1;
      if (s > top + 1e-9) {
        top = s;
        best = o;
      }
    }
    return best;
  },
};

/** A beat as it stood before its order was given, kept so the fight can be gone over afterwards. */
export interface SavedBeat { before: Face; order: Order }

const DID: Record<string, string> = { draw: "showed the flag", pump: "threw the pump lever", wait: "said nothing", press: "called press", tome: "called to me", hold: "called hold", switch: "called switch", weld: "used the weld gun", fusee: "threw a fusee" };
/** The same, after "had you": only the throws differ. */
const HAD: Record<string, string> = { ...DID, draw: "shown the flag", pump: "thrown the pump lever", fusee: "thrown a fusee" };
const didWords = (act: Order["act"], had = false) => (had ? HAD : DID)[act] ?? `worked the ${PLANT_NAME[act as PlantKey]}`;

/**
 * The after-fight line: the one beat where a different order would have changed most. Each saved beat is played again
 * on a copy under every order that could have been given, and the order given is set against the best of them.
 */
export function fightLesson(saved: SavedBeat[]): string {
  let top: { beat: number; did: Order["act"]; alt: Order["act"]; gain: number; wins: boolean; saves: boolean } | null = null;
  saved.forEach((s, i) => {
    const act = s.before.resolve(s.order.act);
    const got = tryOrder(s.before, s.order);
    if (!got) return;
    for (const o of ordersNow(s.before)) {
      if (o.act === act) continue;
      const r = tryOrder(s.before, o);
      if (!r) continue;
      const gain = r.score - got.score;
      if (!top || gain > top.gain) top = { beat: i + 1, did: act, alt: o.act, gain, wins: r.wins && !got.wins, saves: got.loses && !r.loses };
    }
  });
  const t = top as { beat: number; did: Order["act"]; alt: Order["act"]; gain: number; wins: boolean; saves: boolean } | null;
  if (!t || t.gain < 0.05) return "The report marks no beat: no single order would have changed one by much.";
  const own = saved[0]!.before.name(0);
  const effect = t.wins ? "the face was yours on that beat" : t.saves ? `${own} would have stayed on the floor` : `the beat would have gone better by about ${Math.round(t.gain * 100)} in 100 of a machine's condition`;
  return `The report marks beat ${t.beat}. You ${didWords(t.did)}. Had you ${didWords(t.alt, true)}, ${effect}.`;
}

/** Play a whole fight with one operator. */
export function playOut(face: Face, op: Operator): { orders: Order[]; reports: BeatReport[] } {
  const orders: Order[] = [];
  const reports: BeatReport[] = [];
  let last: BeatReport | null = null;
  while (!face.outcome) {
    const o = op.pick(face, last);
    orders.push(o);
    last = face.runBeat(o);
    reports.push(last);
  }
  return { orders, reports };
}
