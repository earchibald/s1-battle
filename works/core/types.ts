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
/**
 * A name's possessive in the Company's style. A resident's name always takes 's ("len's", "gus's"). The name of a thing
 * that is a plural (a department, a scheme, a ticket's trade) takes the apostrophe alone when it ends in s ("Accounts'",
 * "Enquiries'", "the Baths'"): pass `plural` for those. Never build "'s" by hand on a name that may end in s.
 */
export function possessive(name: string, plural = false): string { return plural && /s$/.test(name) ? `${name}'` : `${name}'s`; }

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
  /** An understudy's temperament: how often it looks in (see Ctx.present). Absent for the person. */
  temper?: Temper;
}
export interface Crew { id: string; name: string; branch: number; members: string[]; isPlayers?: boolean }

/**
 * The town's houses: six streets of four (a crew is the residents of one street, four at most). An empty house is TO
 * LET and has no card. `?people=3|6|12|24` sets how many are occupied; the person's is one of them and the others are
 * understudies, who act under exactly the rules a person does. See docs/works-book/src/neighbours.md.
 */
export interface House { id: string; street: string; crewId: string; residentId: string | null }
export const HOUSES_PER_STREET = 4;
export const PEOPLE_SIZES = [3, 6, 12, 24] as const;
export const PEOPLE_DEFAULT = 24;
/** A house's lamp is lit while its resident has been seen in the last 21 whistles. */
export const LAMP_WHISTLES = 21;
/** How often an understudy looks in: a keen one most whistles, a steady one once most days, a weekly one twice a week. */
export type Temper = "keen" | "steady" | "weekly";

/**
 * The day sheet (docs/works-book/src/visit.md): a machine does one job a shift. Each resident has a box for each of the
 * next three whistles, and a box holds one posting. Every posting in the town is settled at its whistle by the system
 * that owns its kind (`by`), in that system's onWhistle. A posting costs no charge.
 */
export type PostingKind =
  | "company"   // carry a hold on a Company ticket
  | "crew"      // feed a crew line, or carry off its dock
  | "want"      // carry on a neighbour's want
  | "town"      // carry home for the wall or the train
  | "guard"     // stand guard at a line a stray is near
  | "hearing"   // the machine is entered at a hearing at that whistle
  | "below"     // a visit below: the machine goes with you
  | "offices";  // a visit to the Offices
export interface Posting {
  kind: PostingKind;
  /** The system that settles it at the whistle. */
  by: string;
  /** What the sheet shows in the box ("Company, 7-C", "HEARING, Line 7-B"). */
  label: string;
  /** What it is about (a ticket id, a line id, a want id, a fixture id). */
  ref?: string;
  data?: Record<string, number | string | boolean>;
}
/** The boxes a sheet shows: the next three whistles. */
export const SHEET_BOXES = 3;
/** What the Company pays for one shift of a machine, about; every price is reckoned against it. */
export const SHIFT_WAGE = 45;
/** A hold is two crates. */
export const HOLD = 2;
/** A newcomer's purse, and what the Audit leaves in every purse for the next era. */
export const STARTING_PURSE = 100;
/**
 * A resident's first days (keeper three, ruling R6): the 21 whistles from their first act in person. While
 * `ctx.newcomer()` is true a place shows only what the resident can act on, with the rest behind one closed row each
 * (`fold` in works/ui/kit.ts).
 */
export const NEWCOMER_WHISTLES = 21;

/**
 * The pin (keeper three, ruling R1b). A resident pins ONE want at a time: a room, a step of their ambition, a ticket's
 * practical, a share at the wall or the train, a course of the monument, or a mate's open slip. Any system offers what
 * may be pinned through `System.wants(ctx, who)`; `goals` keeps each resident's pin in `state.flags["pin.<who>"]` (read
 * it with `ctx.pinOf(who)`), prints the YOURS row above the day sheet's three offers and counts wants met.
 */
export interface Want {
  /** Stable while the want stands, prefixed by the offering system: "town.room.attic", "goals.ambition", "progress.practical.lampman.1", "town.wall", "town.train", "town.monument", "goals.slip.<id>". */
  id: string;
  /** What the sheet calls it: "The attic", "Lampman I's practical", "Your share of the Baths". */
  title: string;
  /** What it takes, each with how much is in hand. Goals prints them: "7 of 12 plate in store, 340 of 700 cr". */
  needs: WantNeed[];
  /** True once met (bought, struck, placed, closed). Places may instead emit EV.wantMet. */
  met?: boolean;
  /** Where it is bought or done once the needs are in hand. */
  go?: { place: string; sub?: string };
  /** A posting the offering place knows advances this want most (e.g. the town's own posting for a share). Optional: goals finds carry-home and paid postings itself. */
  posting?: { at: number; p: Posting; text: string; pays?: string };
}
export interface WantNeed {
  /** Crates of a good in store, credits in purse, brass, punch tape, or a count the place names ("faces fought"). */
  of: "crates" | "cr" | "brass" | "tape" | "count";
  good?: Good;
  have: number;
  need: number;
  /** For "count": what is counted, as the sheet prints it ("hearings won"). */
  label?: string;
}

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
  /**
   * A new weekly hour the keeper has set (lines owns it): in force for hearings at or after shift `from`, the Monday of
   * the first week with nothing filed on the line. `hearing` takes it when that week opens.
   */
  hearingNext?: { day: number; whistle: number; from: number };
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

/**
 * How the whistle is sounded in this town. Read and written by the shell only: no rule reads it, so the town stays
 * deterministic whatever sounds the whistle.
 *   hand  nothing moves until the person presses (the default).
 *   pace  a whistle every `minutes` while the page is open.
 *   real  a whistle at 06.00, 14.00 and 22.00 by the person's own clock; those missed while the page was shut are
 *         sounded on return, with the person away.
 * `due` is the time (ms since 1970) the next whistle is owed, or null by hand.
 */
export interface Clockwork { mode: "hand" | "pace" | "real"; minutes: number; due: number | null }
/**
 * What the person's house does while time is moved on for them (a test's jump, or whistles missed under the real clock).
 *   away   nothing is pressed: after LAMP_WHISTLES the lamp goes out and the machine stands idle.
 *   lamp   the person is seen at every whistle and leaves every box open.
 *   sheet  the person is seen, and every system's `standIn` fills their boxes as their pin asks. Nothing is bought.
 */
export type StandIn = "away" | "lamp" | "sheet";

/** One side of what lies between two residents: the tally, and the latest deeds as the card prints them. */
export interface Between { n: number; why: { t: string; w: number; at: number }[] }
/** How freely an understudy gives: drawn with the town, shown on its card. The person has none ("even"). */
export type Manner = "open" | "even" | "close";

export interface WorldState {
  version: number;
  seed: number;
  clock: Clock;
  /** How the whistle is sounded (see Clockwork). Absent in a town that has only ever been sounded by hand. */
  clockwork?: Clockwork;
  /**
   * What has passed between residents, keyed "by>for": a running tally of what `by` has done for (or against) `for`, and
   * the last few deeds in words. Written through ctx.did, read through ctx.regard. The Audit does not clear it; it fades
   * by a fifth each Monday.
   */
  between?: Record<string, Between>;
  player: Player;
  /** The occupied houses' residents only (the person and the understudies). Empty houses are in `houses`, not here. */
  residents: Resident[];
  /** Crews with at least one occupied house. */
  crews: Crew[];
  /** Every house in town, occupied or TO LET. */
  houses: House[];
  /** How many houses are occupied (`?people=`). */
  people: number;
  /** Absolute whistle (era * SHIFTS_PER_ERA + shift) each resident was last seen. Read through ctx.lampLit and ctx.lastSeen. */
  lamps: Record<string, number>;
  /** The day sheets: resident id to absolute whistle to that whistle's posting. Read and write through ctx.post and friends. */
  sheets: Record<string, Record<string, Posting>>;
  /**
   * Every understudy's purse of credits (the person's is `player.credits`). An understudy earns by postings and pays
   * fees, gate prices, shares and stakes from it, as a person does. Read and write through ctx.purse/credit/debit.
   */
  purses: Record<string, number>;
  /** Every understudy's store of crates (the person's is `player.store`). Through ctx.held/stock/unstock. */
  stores: Record<string, Partial<Record<Good, number>>>;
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
  /** Advice (the yard's note): drawn on the advice paper, apart from the hover colour. */
  advice?: boolean;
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

  /**
   * Any resident's purse and store, the person's and every understudy's alike (a name is a person: an understudy earns
   * and pays by the person's rules). For "you" these are exactly addCredits/spendCredits/addGoods/takeGoods.
   */
  purse(who: string): number;
  credit(who: string, n: number, why: string): void;
  /** Take credits from a resident's purse; false (and nothing taken) if they are short. */
  debit(who: string, n: number, why: string): boolean;
  /** Crates of a good in a resident's store. */
  held(who: string, g: Good): number;
  stock(who: string, g: Good, n: number): void;
  /** Take crates from a resident's store; false (and nothing taken) if they are short. */
  unstock(who: string, g: Good, n: number): boolean;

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

  /**
   * The lamp. `seen(who)` marks a resident seen now. The core marks the person on any spend of charge or credits and on
   * every visit to a place, and marks each understudy at the whistles it looks in. A place need not call it.
   */
  seen(who: string): void;
  /** True while a resident has been seen in the last LAMP_WHISTLES whistles. */
  lampLit(who: string): boolean;
  /** Ids of the residents whose lamps are lit, the person included when theirs is. */
  lampsLit(): string[];
  /** When a resident was last seen, as {era, shift}, or null if never. "Lamp out since Tuesday" reads this. */
  lastSeen(who: string): { era: number; shift: number } | null;
  /** True in the person's first days: until NEWCOMER_WHISTLES whistles after their first act in person (and before it). */
  newcomer(): boolean;
  /** The id of the want a resident has pinned (see Want), or null. Kept by `goals`. */
  pinOf(who: string): string | null;
  /**
   * Record that `by` did something for `forWho` (weight above 0) or against them (below 0), in a few words the card can
   * print after the doer's name ("sent 2 grit on a slip", "filed against Line 7-B"). Call it where the deed is done.
   * Usual weights: a hold of crates, a want carried, a slip answered, a card cut 1; a machine stood for a claim, a
   * favour paid, a plate cast, an entry paid 2; a stamp or a bout 0.5; a slip left -0.5; a claim filed against their
   * crew's line -1; a favour gone red -2. Ignored when either is not a resident or the two are the same.
   */
  did(by: string, forWho: string, weight: number, what: string): void;
  /**
   * How `of` stands toward `toward`, from what has passed between the two: about -3 (cold) to 8 (warm). A stranger is 0
   * and a crew-mate starts at 2. It rises with what `toward` has done for `of`, and falls when `of` has given much more
   * than it has had back.
   */
  regard(of: string, toward: string): number;
  /**
   * A chance `p` that `of` does something for `toward`, leaned by regard and by `of`'s manner, kept inside 0.03 to 0.97.
   * Every die an understudy throws over a named resident goes through this.
   */
  lean(p: number, of: string, toward: string): number;
  /** An understudy's manner (see Manner); "even" for the person. */
  manner(who: string): Manner;
  /** The latest deeds `by` did for or against `forWho`, newest first, as ctx.did was given them. */
  betweenWhy(by: string, forWho: string): { t: string; w: number; at: number }[];
  /**
   * Will this understudy look in at a whistle still to come (an absolute whistle)? Its hours are fixed with the town, so
   * a peg it hangs or an hour it names can be one it will keep. False for the person.
   */
  willLookIn(who: string, at: number): boolean;

  /**
   * Does this understudy look in at this whistle? Places act for an understudy only when it is present, and then under
   * exactly the rules a person does. Always false for the person ("you"), who is present when they act.
   */
  present(who: string): boolean;

  /** Absolute whistle number now: (era - 1) * SHIFTS_PER_ERA + shift. The whistle being settled in onWhistle is `now()`. */
  now(): number;
  /** The absolute whistles of a resident's open boxes: the next SHEET_BOXES whistles after now. */
  boxes(): number[];
  /** The posting in a resident's box at an absolute whistle, or null. */
  posting(who: string, at: number): Posting | null;
  /**
   * Fill a box. Refused (ok false) when the box already holds a posting (a machine does one job a shift), when `at` is
   * not one of the open boxes, or when `who` is not a resident. A place that posts "hearing", "below" or "offices"
   * takes the box whatever was in it with `force`, and says so in its own words.
   */
  post(who: string, at: number, p: Posting, opts?: { force?: boolean }): { ok: boolean; why?: string; displaced?: Posting };
  /** Empty a box before its whistle (a resident changes their mind). */
  unpost(who: string, at: number): void;
  /** Every resident's posting at an absolute whistle, optionally of one system: what a system settles in onWhistle. */
  postingsAt(at: number, by?: string): { who: string; p: Posting }[];
  resident(id: string): Resident | undefined;
  crew(id: string): Crew | undefined;
  /** Human label for the clock: "Era 1, Week 3, Tuesday 14.00". */
  when(shift?: number): string;
  week(shift?: number): number;
  day(shift?: number): number;
  whistle(shift?: number): number;

  /** Every system's docket lines, each tagged with `from`. Do not call it from inside your own `docket()`. */
  docket(): DocketLine[];
  /** Every system's wants for `who` (see Want). Do not call it from inside your own `wants()`. */
  wants(who: string): Want[];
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
  /** What `who` could pin here now (see Want). Must not touch the DOM; read only, never spend. */
  wants?(ctx: Ctx, who: string): Want[];
  /**
   * Act for the person before a whistle they are not at the page for (StandIn "sheet"): fill their open boxes as they
   * would by rule. Postings only: never spend credits, charge, brass or tape, and never answer a slip. No DOM.
   */
  standIn?(ctx: Ctx): void;
}
