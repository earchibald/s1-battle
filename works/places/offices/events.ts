/**
 * The Offices: how each traced event (model.ts, TRACE_KINDS) is shown in a play-through: the word stamped on its slip over the
 * bay, the slip's tone, the sound from the Works kit, and the small effect drawn at the thing. DOM-free. The slips are
 * functional text, the screen's own; the caption under the stage is commissioned (stage-words.json) and drawn from `words.ts`.
 */
import { cr, type TraceEv, type TraceKind } from "./model";

export type Tone = "good" | "bad" | "warn" | "plain";
export type Fx = "paper" | "stamp" | "spark" | "shake" | "flash" | "pulse" | "punch" | "curtain" | "key" | "none";
export interface Look { slip: (e: TraceEv) => string; tone: Tone | ((e: TraceEv) => Tone); sfx?: string[]; fx?: Fx; at?: "thing" | "who" | "machine" | "door" | "none" }

const up = (s: string | null | undefined): string => (s ?? "").toUpperCase();
const crOf = (e: TraceEv): string => (e.n ? `${e.n} cr` : "");
/** Everything a beat can hold, and how it looks. */
export const LOOK: Record<TraceKind, Look> = {
  "hide.in": { slip: () => "IN COVER", tone: "good", sfx: ["curtain"], fx: "curtain", at: "who" },
  "hide.none": { slip: () => "NO COVER FREE", tone: "bad", sfx: ["ui-deny"], at: "who" },
  "caught.torch": { slip: () => "SEEN: SHOWN OUT", tone: "bad", sfx: ["torch-click", "caught"], fx: "flash", at: "who" },
  "caught.cover": { slip: () => "SEEN GETTING IN", tone: "bad", sfx: ["torch-click", "caught"], fx: "flash", at: "who" },
  "read.ok": { slip: (e) => `ROUND READ: ${up(e.machine)}`, tone: "good", sfx: ["paper"], fx: "pulse", at: "thing" },
  "clock.punched": { slip: () => "CLOCK PUNCHED", tone: "good", sfx: ["punch-clock"], fx: "punch", at: "thing" },
  "stamp.ok": { slip: () => "STAMPED", tone: "good", sfx: ["stamp"], fx: "stamp", at: "thing" },
  "stamp.counter": { slip: () => "COUNTER-STAMPED", tone: "good", sfx: ["stamp"], fx: "stamp", at: "thing" },
  "stamp.nostamp": { slip: () => "NO STAMP", tone: "warn", sfx: ["ui-deny"], at: "thing" },
  "stamp.nouse": { slip: () => "NO USE FOR A STAMP", tone: "warn", at: "thing" },
  "sign.ok": { slip: (e) => `SIGNED ${e.n ?? 1} OF 2`, tone: "good", sfx: ["sign"], fx: "pulse", at: "thing" },
  "sign.already": { slip: () => "SIGNED ALREADY", tone: "warn", at: "thing" },
  "sign.full": { slip: () => "BOTH NAMES ON IT", tone: "plain", at: "thing" },
  "sign.nosig": { slip: () => "WANTS NO NAMES", tone: "warn", at: "thing" },
  "seal.notsealed": { slip: () => "NOT SEALED", tone: "plain", at: "thing" },
  "search.sealed": { slip: () => "STILL SEALED", tone: "warn", sfx: ["drawer"], fx: "shake", at: "thing" },
  "search.empty": { slip: () => "EMPTY", tone: "plain", sfx: ["drawer"], fx: "shake", at: "thing" },
  "pick.pocket": { slip: (e) => `GAINED: ${up(e.thing)}`, tone: "good", sfx: ["drawer", "paper"], fx: "paper", at: "thing" },
  "pick.hand": { slip: (e) => `GAINED: ${up(e.thing)}`, tone: "good", sfx: ["drawer", "paper"], fx: "paper", at: "thing" },
  "pick.tender": { slip: (e) => `GAINED: ${up(e.thing)}`, tone: "good", sfx: ["drawer", "haul"], fx: "paper", at: "thing" },
  "pick.key": { slip: (e) => `KEY: ROOM ${e.room ?? ""}`.trim(), tone: "good", sfx: ["drawer", "key"], fx: "key", at: "thing" },
  "pick.floor": { slip: (e) => `NO ROOM: ${up(e.thing)} ON THE FLOOR`, tone: "bad", sfx: ["drawer", "ui-deny"], fx: "paper", at: "thing" },
  "shoulder.push": { slip: () => "SHOULDER TO IT", tone: "plain", sfx: ["bump"], fx: "shake", at: "door" },
  "memo.ok": { slip: () => "FORM STAMPED: A MEMO", tone: "good", sfx: ["stamp"], fx: "stamp", at: "thing" },
  "memo.fail": { slip: () => "NOT STAMPED", tone: "warn", sfx: ["ui-deny"], at: "thing" },
  "feed.ok": { slip: (e) => `CARD FED: ${up(e.machine)} LEAVES`, tone: "good", sfx: ["machine-roll"], fx: "pulse", at: "machine" },
  "feed.nocard": { slip: () => "NO PUNCH CARD", tone: "warn", sfx: ["ui-deny"], at: "who" },
  "act.nothing": { slip: () => "NOTHING THERE", tone: "warn", at: "who" },
  "turn.free": { slip: () => "KEPT OUT OF SIGHT: NO CHARGE", tone: "plain", at: "who" },
  "knock.flat": { slip: (e) => (e.items?.length ? `KNOCKED FLAT: DROPPED ${e.items.length}` : "KNOCKED FLAT"), tone: "bad", sfx: ["knock-flat"], fx: "flash", at: "who" },
  "take.paper": { slip: (e) => `LOST: ${up(e.thing)}`, tone: "bad", sfx: ["paper", "ui-deny"], fx: "paper", at: "who" },
  "take.nopaper": { slip: () => "NO PAPER IN HAND: SAFE", tone: "plain", at: "who" },
  "shut.blocked": { slip: () => "BLOCKED", tone: "bad", sfx: ["bump"], fx: "shake", at: "who" },
  "machine.rough": { slip: () => "RUNNING ROUGH: A SPOT OFF", tone: "warn", sfx: ["machine-roll"], at: "machine" },
  "shield.took": { slip: (e) => `SHIELDED: PLATING ${e.n ?? ""} OF ${e.of ?? ""}`, tone: "good", sfx: ["bump"], fx: "spark", at: "who" },
  "shield.stood": { slip: () => "SHIELD: NOTHING CAME", tone: "plain", at: "who" },
  "shield.spent": { slip: () => "NO PLATING LEFT", tone: "warn", at: "who" },
  "hold.ok": { slip: () => "HELD", tone: "good", sfx: ["bump"], fx: "shake", at: "machine" },
  "hold.just": { slip: (e) => `HELD: PLATING ${e.n ?? ""} OF ${e.of ?? ""}`, tone: "good", sfx: ["bump"], fx: "shake", at: "machine" },
  "hold.shoved": { slip: () => "SHOVED ASIDE", tone: "bad", sfx: ["bump"], fx: "spark", at: "machine" },
  "hold.spent": { slip: () => "NO PLATING LEFT", tone: "warn", at: "machine" },
  "lift.ok": { slip: () => "PASS KEY LIFTED", tone: "good", sfx: ["key"], fx: "key", at: "who" },
  "lift.jingle": { slip: () => "KEYS JINGLE: TORCH TURNS", tone: "bad", sfx: ["key", "torch-click"], fx: "flash", at: "who" },
  "lift.none": { slip: () => "NOBODY TO LIFT FROM", tone: "plain", at: "who" },
  "force.ok": { slip: () => "FORCED OPEN", tone: "good", sfx: ["jack-lift", "safe-open"], fx: "shake", at: "thing" },
  "force.held": { slip: (e) => `IT HELD: ${e.n ?? ""} OF ${e.of ?? ""}`, tone: "warn", sfx: ["bump"], fx: "shake", at: "thing" },
  "force.nothing": { slip: () => "NOTHING TO FORCE", tone: "warn", at: "who" },
  "saw.door": { slip: () => "LOCK SAWN OUT", tone: "good", sfx: ["saw-cut"], fx: "spark", at: "door" },
  "saw.cut": { slip: (e) => `CUT ${e.n ?? ""} OF ${e.of ?? ""}`, tone: "plain", sfx: ["saw-cut"], fx: "spark", at: "thing" },
  "saw.through": { slip: () => "SAWN OPEN", tone: "good", sfx: ["saw-cut", "safe-open"], fx: "spark", at: "thing" },
  "saw.nouse": { slip: () => "A SAW IS NO USE THERE", tone: "warn", at: "who" },
  "jack.ok": { slip: () => "JACKED OPEN, SILENT", tone: "good", sfx: ["jack-lift", "safe-open"], fx: "shake", at: "thing" },
  "jack.short": { slip: (e) => `JACK SHORT: ${e.n ?? ""} OF ${e.of ?? ""}`, tone: "warn", sfx: ["jack-lift"], fx: "shake", at: "thing" },
  "jack.nouse": { slip: () => "A JACK IS NO USE THERE", tone: "warn", at: "who" },
  "horn.ok": { slip: (e) => `HORN: HE GOES TO ROOM ${e.room ?? ""}`, tone: "good", sfx: ["horn"], fx: "pulse", at: "who" },
  "horn.hunted": { slip: () => "HORN: HE TURNS FOR NOTHING", tone: "warn", at: "who" },
  "tool.none": { slip: () => "NO TOOL LEFT", tone: "warn", at: "who" },
  "carry.ok": { slip: (e) => `TENDER CARRIES: ${up(e.thing)}`, tone: "good", sfx: ["haul"], fx: "paper", at: "who" },
  "carry.no": { slip: () => "TENDER CANNOT CARRY IT", tone: "warn", at: "who" },
  "seal.open": { slip: () => "SEAL OPEN", tone: "good", sfx: ["safe-open"], fx: "pulse", at: "thing" },
  "seal.wage": { slip: (e) => `WAGE PACKET: ${e.n ?? 0} CR EACH`, tone: "good", sfx: ["brass"], fx: "paper", at: "thing" },
  "seal.broken": { slip: (e) => `PACKET PAYS NOBODY${e.n ? `: ${e.n} CR` : ""}`, tone: "bad", at: "thing" },
  "door.gave": { slip: (e) => `DOOR GIVES: ${e.n ?? ""} OF ${e.of ?? ""}`, tone: "good", sfx: ["door-open"], fx: "shake", at: "door" },
  "door.held": { slip: (e) => `DOOR HOLDS: ${e.n ?? ""} OF ${e.of ?? ""}`, tone: "warn", sfx: ["bump"], fx: "shake", at: "door" },
  "noise.quiet": { slip: (e) => `QUIET: TREAD ${e.n ?? 0} LEFT`, tone: "good", at: "who" },
  "noise.torch": { slip: () => "LOUD: HIS TORCH TURNS", tone: "bad", sfx: ["torch-click"], fx: "pulse", at: "who" },
  "noise.coming": { slip: (e) => `LOUD: HE COMES TO LISTEN`, tone: "bad", sfx: ["watch-step"], fx: "pulse", at: "who" },
  "noise.already": { slip: () => "LOUD: HE IS ON HIS WAY", tone: "warn", fx: "pulse", at: "who" },
  "noise.hunted": { slip: () => "LOUD: HE DOES NOT TURN", tone: "warn", fx: "pulse", at: "who" },
  "watch.walk": { slip: (e) => `WATCHMAN TO ROOM ${e.room ?? ""}`, tone: "plain", sfx: ["watch-step"], at: "none" },
  "watch.doorway": { slip: () => "PASSED HIM IN THE DOORWAY", tone: "warn", sfx: ["watch-step"], at: "who" },
  "overtime.on": { slip: () => "CARD FULL: OVERTIME", tone: "bad", sfx: ["punch-clock", "ui-deny"], at: "who" },
  "overtime.caught": { slip: () => "FOUND: SHOWN OUT", tone: "bad", sfx: ["caught"], fx: "flash", at: "who" },
  "walk.in": { slip: () => "", tone: "plain", sfx: ["door-open"], at: "none" },
  "walk.wade": { slip: () => "WADING IN: LOUD", tone: "warn", sfx: ["step-wet"], at: "who" },
};
export const toneOf = (e: TraceEv): Tone => { const t = LOOK[e.k].tone; return typeof t === "function" ? t(e) : t; };
/** The small line under a slip: what a find is worth at the hatch, or who it happened to. */
export function slipSmall(e: TraceEv): string {
  if (e.k.startsWith("pick.") && e.k !== "pick.key" && e.n) return crOf(e);
  if (e.k === "take.paper" && e.n) return `${e.n} cr gone`;
  if (e.k === "knock.flat" && e.items?.length) return e.items.join(", ");
  return "";
}
/** The pay of a find, for the digest. */
export const findCr = (e: TraceEv): number => (e.k === "pick.pocket" || e.k === "pick.hand" || e.k === "pick.tender" || e.k === "carry.ok" ? e.n ?? 0 : 0);
export { cr };
