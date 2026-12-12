/**
 * The Offices: commissioned lines for the stage, read from stage-words.json. A slot with no text yet gives "", and the screen
 * shows nothing in its place. DOM-free.
 */
import raw from "./stage-words.json";
import type { RoomKind, TraceEv } from "./model";

interface Slot { id: string; text: string[] }
const slots = new Map<string, string[]>(((raw as { slots: Slot[] }).slots ?? []).map((s) => [s.id, (s.text ?? []).filter((t) => typeof t === "string" && t.trim())]));
const pick = (xs: string[], seed: number): string => (xs.length ? xs[Math.abs(seed) % xs.length]! : "");
const fill = (t: string, v: Record<string, string | number | undefined | null>): string =>
  t.replace(/\{(\w+)\}/g, (m, k: string) => (v[k] === undefined || v[k] === null ? m : String(v[k])));

/** The caption for one traced event, or "" when its slot is not written. A neighbour's event uses its `.mate` slot. */
export function caption(e: TraceEv, seed: number, tender: string): string {
  const id = `beat.${e.k}${e.who && !e.you ? ".mate" : ""}`;
  const t = pick(slots.get(id) ?? [], seed);
  if (!t) return "";
  const out = fill(t, { thing: e.thing ?? "", machine: e.machine ?? "", tender: e.tender ?? tender, name: e.who ?? "", room: e.room ?? "", n: e.n ?? "", of: e.of ?? "" });
  return /\{\w+\}/.test(out) ? "" : out;
}
/** The line when you walk into a room of this kind, or "". */
export function roomLine(kind: RoomKind, seed: number, room: number, name: string): string {
  const t = pick(slots.get(`room.${kind === "back office" ? "back-office" : kind}`) ?? [], seed);
  return t ? fill(t, { room, name }) : "";
}
