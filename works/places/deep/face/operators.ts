/**
 * Scripted operators, for the headless check and the demo page. DOM-free.
 * `ruleOfThumb` reads only what the screen shows a player: where machines stand, condition, last beat's report and the
 * lamp's forecast of the coming beat. It is the "rule of thumb" operator of scripts/delve-face.ts with "to me" for
 * "fall back".
 */
import { WELD_FRAC, inArea, type BeatReport, type Face, type Order, type PlantKey } from "./rules";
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
    // 1. Plant: only with a unit on it and your own machine off it.
    const order: PlantKey[] = ["pit", "plates", "kick", "cutw", "cute", "burners"];
    for (const k of order) {
      if (!face.plantReady().includes(k)) continue;
      if (face.unitsAlive().some((i) => inArea(face.bot(i), k)) && !inArea(own, k)) return { lamp, act: k };
    }
    // The lamp, when it is on the marked unit: what that unit does to your machine if you say nothing.
    const read = face.lamp === u ? forecast(face, u, "wait") : null;
    // 2. A fusee when the unit is about to hurt your machine.
    if (face.fusees > 0 && face.inReach(u) && unit.stun <= 0.5) {
      const danger = read ? read.dealt * unit.def.stats.hp / full >= 0.08 || !read.ownSurvives : took >= 0.08 && gap <= 4.5;
      if (danger) return { lamp: u, act: "fusee" };
    }
    // 3. The weld gun once a full charge will take.
    if (face.welds > 0 && own.hpFrac <= 1 - WELD_FRAC) return { lamp, act: "weld" };
    // 4. Calls: come away for a beat when taking much more than giving; press when nothing is happening.
    if (last && took >= 0.1 && dealt < took * 0.5 && last.act !== "tome") return { lamp, act: "tome" };
    if (last && took + dealt < 0.01 && gap > 4 && face.beats >= 2) return { lamp, act: "press" };
    return { lamp, act: "wait" };
  },
};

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
