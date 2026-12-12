/**
 * The Offices: transient screen state, shared by the screen's modules. Not saved: a reload starts it afresh.
 */
import type { BotAct } from "./model";
import type { Draft } from "./plan";
import type { Order } from "./policy";

export type Drawer = "book" | "dir" | "notes" | "keys";
/** A slip left over a bay after a play-through, until the next press. */
export interface Slip { x: number; spot: number; word: string; tone: "good" | "bad" | "warn" | "plain" | "mate"; beat: number; small?: string }
export const ui = {
  draft: { me: [null, null, null], bot: null, botBeat: null } as Draft,
  /** The beat being chosen. */
  sel: 0,
  /** The last act letter pressed, so that the same letter again at once moves on to the next of its kind. */
  lastPress: null as { k: string; beat: number | "bot"; i: number; at: number } | null,
  /** The partner's order last given, said under the orders until the next turn or walk. */
  orderNote: null as { key: string; text: string } | null,
  orderFlash: null as { key: string; o: Order; ok: boolean; text: string; at: number } | null,
  draftKey: "",
  briefDept: null as string | null,
  memoOpen: -1,
  drawer: null as Drawer | null,
  /** The press whose play-through is to be shown next (its sequence number in N.lastPlay), and the last one shown. */
  pending: 0,
  shown: 0,
  /** What the last play-through left on the stage: slips over the bays and a line saying what the turn did. */
  rest: null as { seq: number; key: string; slips: Slip[]; digest: string; caption: string } | null,
  /** A walk just taken: the room walked from, for the walk-in on the next draw. */
  walkFrom: null as { from: number; seq: number } | null,
  /** The play-through under way, read by window.__ofc. */
  playing: false,
  beat: null as number | null,
  stage: "",
  /** The debrief already reckoned (its shift), so that a redraw does not reckon it again. */
  reckoned: -1,
  reckonAt: 0,
  /** Dev and screenshots: a play-through that starts by itself after a second (#offices/play-demo). */
  autoplay: false,
  /** The bay whose full card is open: the one under the pointer, else one pressed, else the chosen beat's. */
  hoverBay: null as number | null,
  pinBay: null as number | null,
  /** What you carry, opened from its one-line summary in a short window. */
  carryOpen: false,
  /** Play-throughs watched to their end this session: after a few, the panel beside a turn playing shrinks to a line. */
  watched: 0,
  /** When the play-through on screen began (performance.now), for the dev handle. */
  playT0: 0,
};
export const resetDraft = (bot: BotAct | null = null): void => { ui.draft = { me: [null, null, null], bot, botBeat: null }; ui.sel = 0; ui.lastPress = null; ui.pinBay = null; };
