/**
 * The Works prototype: shared contract. Every place and system builds against this file.
 * OWNED BY THE COORDINATOR. Do not edit from a place's directory; ask for a change in your report instead.
 *
 * World state is plain JSON (it is saved to localStorage and must survive JSON.parse(JSON.stringify(state))).
 */
import type { ClassLetter, Engine, Fighter, Kind } from "../engine/api";

export type Good = "grit" | "coolant" | "plate" | "windings" | "cells" | "lenses" | "toolsteel";
export const GOODS: Good[] = ["grit", "coolant", "plate", "windings", "cells", "lenses", "toolsteel"];
export const GOOD_LABEL: Record<Good, string> = {
  grit: "grit", coolant: "coolant", plate: "plate", windings: "windings", cells: "cells", lenses: "lenses", toolsteel: "tool steel",
};

/** Three whistles a day, seven days a week, eight weeks an era. `shift` counts from 0 at Monday 06.00 of week 1. */
export interface Clock { era: number; shift: number }
export const SHIFTS_PER_DAY = 3;
export const SHIFTS_PER_WEEK = 21;
export const WEEKS_PER_ERA = 8;
export const SHIFTS_PER_ERA = SHIFTS_PER_WEEK * WEEKS_PER_ERA;

export interface Resident {
  id: string;
  name: string;
  crewId: string;
  street: string;
  /** What this resident mostly does: hauler, keeper (fights), builder (the wall), delver, clerk (Offices), punter. */
  habit: "hauler" | "keeper" | "builder" | "delver" | "clerk" | "punter";
  isPlayer?: boolean;
}
export interface Crew { id: string; name: string; branch: number; members: string[]; isPlayers?: boolean }

/** A thing carried home: from the Offices, the Deep or a sale. `docket` is the line the game wrote when it left the factory. */
export interface Article {
  id: string; name: string; worth: number; from: string; docket: string;
  /** Set by the core at the Audit: the era it was carried over from. A kept article stays on the mantelpiece and is not sold. */
  kept?: number;
}
/** Operator gear for the Deep. Grades map to common / uncommon / rare / exclusive, and `registered` is the unique flag. */
export type Grade = "Stores issue" | "Works-modified" | "Pattern-shop" | "Presentation";
export interface KitPiece { id: string; name: string; place: "lamp" | "line" | "tool" | "pocket"; grade: Grade; registered?: boolean; rule: string; uses?: number; data?: Record<string, number | string> }

export interface Player {
  id: "you";
  name: string;
  crewId: string;
  credits: number;
  /** Charge to spend now. Refilled each whistle up to `chargeMax` (the bank holds a full day's charge). */
  charge: number;
  chargeMax: number;
  chargePerShift: number;
  store: Record<Good, number>;
  brass: number;
  punchTape: number;
  articles: Article[];
  kit: KitPiece[];
  tickets: string[];
  /** The player's 60-point hearing bot: kind plus an engine-defined build blob. */
  bot: { name: string; kind: string; build?: unknown };
}

/**
 * A production line on the working floors. Shared between systems: "lines" owns who holds it and its hearings,
 * "trade" owns what it makes, eats and where its dock and bin are.
 */
export interface WorksLine {
  /** "17-A": district number and a letter. */
  id: string;
  district: string;
  /** What it makes. */
  good: Good;
  /** Crew id of the holder, or null while a Company gang holds it. */
  holder: string | null;
  /** The Company gang's unit on this line (also what files a claim to take it back). */
  gang: { kind: Kind; grade: ClassLetter; name: string };
  /** Its weekly hearing: day 0..6 (Monday = 0) and whistle 0..2. */
  hearing: { day: number; whistle: number };
  heldSince?: number;
}
/** A fight on the calendar that anyone can watch or back. Places post them; the Tote reads them. */
export interface Fixture {
  id: string;
  /** Shift at which it is fought. */
  shift: number;
  /** "Hearing, Line 9" */
  title: string;
  /** Which system posted it ("lines", "town", "deep"). */
  by: string;
  a: Fighter;
  b: Fighter;
  seed: number;
  /** What rides on it, in a line. */
  stake: string;
  /** Filled by the posting system when fought: winner's fighter id (null for a draw) and seconds. */
  result?: { winner: string | null; seconds: number; summary: string };
}
/** A named stray from the Deep. "knockon" moves it and applies its effect; "deep" wakes it; "lines" lets a crew clear it. */
export interface Stray {
  name: string;
  kind: Kind;
  grade: ClassLetter;
  /** Crew whose resident woke it. */
  wokenBy: string;
  /** Level it is on (12..1), or 0 once it has come up to the lines. */
  level: number;
  /** Line it has denned beside, once up. */
  lineId?: string;
  /** Crates it has eaten, by good; whoever clears it takes them. */
  hoard: Partial<Record<Good, number>>;
  bounty: number;
}

export interface Notice {
  shift: number;
  text: string;
  /** Who or what caused it, for the board. */
  cause?: string;
  place?: string;
  /** "hooter" notices are shown on every screen's top strip for a shift. */
  kind?: "report" | "board" | "hooter";
}
export interface RegisterEntry { shift: number; era: number; what: string; who: string; place?: string; rank?: 1 | 2 | 3; record?: boolean }
export interface Modifier { key: string; value: number; cause: string; untilShift?: number }

export interface WorldState {
  version: number;
  seed: number;
  clock: Clock;
  player: Player;
  residents: Resident[];
  crews: Crew[];
  town: { name: string; chest: number; streets: string[] };
  /** World modifiers set mostly by knock-on effects and read by places. See core/keys.ts. */
  mods: Modifier[];
  flags: Record<string, number | string | boolean>;
  notices: Notice[];
  register: RegisterEntry[];
  /** Counted deeds for the town, keyed by a deed id (see keys.ts), each a list of resident ids. */
  counts: Record<string, string[]>;
  /** Every line on the working floors. Created with the world; see WorksLine for who owns which fields. */
  lines: WorksLine[];
  /** Fights on the calendar. Posted by places, read by the Tote and the docket. Old ones may be pruned after a week. */
  fixtures: Fixture[];
  strays: Stray[];
  /** One namespaced slice per system, keyed by system id. Each system owns its own slice's shape. */
  places: Record<string, unknown>;
  tutorial: { step: number; done: boolean };
}

export interface DocketLine {
  span: "yours" | "tonight" | "week" | "era";
  text: string;
  /** What it pays, stated before you commit. */
  pay?: string;
  /** Close to done, or changed since last visit. */
  mark?: boolean;
  go?: { place: string; sub?: string };
  /** System id that wrote the line. Filled in by ctx.docket(). */
  from?: string;
  /** Charge it costs to do, when the line is something to do tonight. */
  charge?: number;
}

export type Handler = (payload: any, ctx: Ctx) => void;

/** Services handed to every system. */
export interface Ctx {
  state: WorldState;
  engine: Engine;
  /** This system's own slice of state, created by `init` on first use. */
  place<T>(id: string, init: () => T): T;
  /** A deterministic random stream for (seed, era, shift, tag). Same tag in the same shift gives the same stream. */
  rng(tag: string): () => number;
  /** A fresh integer seed for a fight or a generated thing, deterministic for (seed, era, shift, tag). */
  seedFor(tag: string): number;

  spendCharge(n: number, why: string): boolean;
  addCredits(n: number, why: string): void;
  spendCredits(n: number, why: string): boolean;
  addGoods(g: Good, n: number): void;
  takeGoods(g: Good, n: number): boolean;

  /** Post to the Shift Report and the notice board. */
  notice(text: string, opts?: Partial<Notice>): void;
  /** Enter something in the Register (firsts and records). */
  enter(what: string, who: string, opts?: Partial<RegisterEntry>): void;
  /** Count a deed for the town once per resident; returns how many residents have now done it. */
  count(deed: string, residentId: string): number;

  emit(event: string, payload?: any): void;
  on(event: string, h: Handler): void;

  /** Read a world modifier (product of all live modifiers with this key; `fallback` when none). */
  mod(key: string, fallback?: number): number;
  setMod(key: string, value: number, cause: string, untilShift?: number): void;
  clearMod(key: string, cause?: string): void;

  resident(id: string): Resident | undefined;
  crew(id: string): Crew | undefined;
  /** Human label for the clock: "Era 1, Week 3, Tuesday 14.00". */
  when(shift?: number): string;
  week(shift?: number): number;
  day(shift?: number): number;
  whistle(shift?: number): number;

  /** Every system's docket lines, each tagged with `from`. Do not call it from inside your own `docket()`. */
  docket(): DocketLine[];
  /** The systems in play (id, title, blurb), for menus and guides. */
  systems(): { id: string; title: string; blurb?: string; nav?: boolean }[];

  /** UI: go to a place, redraw the current place, persist. No-ops when headless. */
  go(place: string, sub?: string): void;
  redraw(): void;
  save(): void;
  headless: boolean;
}

/** A place (has a screen) or a system (may have none). */
export interface System {
  id: string;
  title: string;
  /** Shown in the navigation when true. */
  nav?: boolean;
  /** Position in the navigation. */
  order?: number;
  /** One line on what you do here, for the tutorial and the nav tooltip. */
  blurb?: string;
  /** Called once per session after state is loaded or created: create your slice, subscribe to events. Must not touch the DOM. */
  init?(ctx: Ctx): void;
  /** Draw this place into `el`. May return a cleanup function. Called again on ctx.redraw(). */
  mount?(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void);
  /** Advance one shift: simulate the other residents, pay out, post notices. Must not touch the DOM. */
  onWhistle?(ctx: Ctx): void;
  /** Lines for the docket. Must not touch the DOM. */
  docket?(ctx: Ctx): DocketLine[];
  /** A short badge beside the nav entry ("2 hearings"). */
  badge?(ctx: Ctx): string | undefined;
}
