/**
 * The shell's rules that need no page: which places are tabs, which open as a sheet over another place, where an address
 * lands, which figures the strip prints, and when the town's picture is due. DOM-free so the shell check can run them
 * headless. OWNED BY THE SHELL.
 *
 * Seven places, not nine (keeper three, ruling R5). Trade and the Tote are no longer tabs. Their screens open as a sheet
 * over the place the resident is on: Trade's whole board from the day sheet and from a line on the yard, the Tote's
 * Grandstand from a hearing on the yard and from the betting strip along the foot. The old addresses (#trade,
 * #trade/demo, #tote, #tote/slips and the rest) still resolve: they open the same sheet over the place it now belongs to.
 */
import type { System, WorldState } from "../core/types";

export interface SheetPlace {
  /** The place drawn under the sheet when the address is opened cold (a link, a reload, a script). */
  host: string;
  /** The sheet's title, as the Company would head the paper. */
  title: string;
}
export const SHEET_PLACES: Record<string, SheetPlace> = {
  trade: { host: "goals", title: "The whole board" },
  tote: { host: "lines", title: "The Grandstand" },
  // The rule book a hand is issued. Its title is the book's own (the system's), so none is given here.
  handbook: { host: "goals", title: "" },
};
export const isSheetPlace = (id: string): boolean => Object.prototype.hasOwnProperty.call(SHEET_PLACES, id);

/** The places that are tabs, in their order: the keys 1 to 7 follow it. */
export function tabs(systems: System[]): System[] {
  return [...systems].sort((a, b) => (a.order ?? 50) - (b.order ?? 50)).filter((s) => s.nav && !isSheetPlace(s.id));
}

/**
 * Where an address lands: the place drawn on the page and its sub-view, and the sheet over it if any. `on` is the place
 * the resident is on now (a sheet opened from the yard keeps the yard under it); with none, a sheet's own host.
 */
export function land(id: string, sub: string | undefined, on?: { id: string; sub?: string }): { place: string; sub?: string; sheet?: { id: string; sub?: string } } {
  if (!id) return { place: "goals" };
  if (!isSheetPlace(id)) return { place: id, sub };
  const host = on && !isSheetPlace(on.id) ? on : { id: SHEET_PLACES[id]!.host };
  return { place: host.id, sub: host.sub, sheet: { id, sub } };
}

/**
 * The strip's figures. Credits always. Brass and punch tape only once the resident holds some or is past their first
 * days (R6: in three sittings tape read 0 at every whistle, and a newcomer meets neither in the first week). Charge
 * stays, as a figure the size of the others: it never stopped anything (the verdict).
 */
export function stripFigures(st: WorldState, newcomer: boolean): { brass: boolean; tape: boolean } {
  const p = st.player;
  return { brass: !newcomer || (p.brass ?? 0) > 0, tape: !newcomer || (p.punchTape ?? 0) > 0 };
}

/** The flag the yard sets to the era just closed when the gates shut (works/systems/audit/rules.ts PICTURE_FLAG). */
export const PICTURE_FLAG = "audit.picture";
/** The era whose picture is waiting to be shown over the screen, or null. */
export function pictureDue(st: WorldState): number | null {
  const v = st.flags?.[PICTURE_FLAG];
  return typeof v === "number" && v > 0 ? v : null;
}
/** Close on the picture: it is not shown again by itself. It stays on the docket's line and the yard's picture. */
export function putPictureAway(st: WorldState): void {
  if (st.flags) delete st.flags[PICTURE_FLAG];
}
