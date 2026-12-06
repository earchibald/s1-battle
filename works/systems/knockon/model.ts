/**
 * Knock-on effects: the tables (mains, counts, first-time payoffs, Head Office, the era card) and the shape of the
 * slice. DOM-free. The figures are the book's where it gives them (knockon.md) and small guesses where it does not.
 */
import { MOD, type MainId } from "../../core/keys";
import type { Resident } from "../../core/types";

export const MAIN_IDS: MainId[] = ["conveyor", "pumps", "dampers", "shutters"];

/** The system a row links to with ctx.go. */
export type PlaceId = "lines" | "trade" | "town" | "deep" | "offices" | "knockon";
export const PLACE_LABEL: Record<PlaceId, string> = {
  lines: "The yard", trade: "Working floors", town: "The town", deep: "The Deep", offices: "The Offices", knockon: "The pit top",
};
/** Column of the mains table a cell sits in (the book's four places). */
export type Column = "floors" | "town" | "offices" | "deep";
export const COLUMN_LABEL: Record<Column, string> = { floors: "Working floors", town: "The town", offices: "The Offices", deep: "The Deep" };

export interface Cell { col: Column; place: PlaceId; text: string; mods?: [string, number][] }
export interface SettingDef {
  id: string;
  /** "to the gate" */
  label: string;
  /** One word for a tally: "gate". */
  short: string;
  company?: boolean;
  /** Only on offer when the era card grants this main a third setting. */
  third?: boolean;
  cells: Cell[];
}
export interface MainDef {
  id: MainId;
  /** "The stores conveyor" */
  name: string;
  /** "Conveyor" */
  short: string;
  level: number;
  horizon: string;
  /** Who it divides, in a line. */
  divides: string;
  settings: SettingDef[];
}

export const MAINS: Record<MainId, MainDef> = {
  conveyor: {
    id: "conveyor", name: "The stores conveyor", short: "Conveyor", level: 3, horizon: "the Old Stores",
    divides: "Haulers want full docks. Crews that take and hold lines want the gangs unserviced.",
    settings: [
      { id: "lines", label: "to the lines", short: "lines", company: true, cells: [
        { col: "floors", place: "trade", text: "Company lines make double, so docks stay full and rates fall. Gangs are serviced and stand at their posted class.", mods: [[MOD.companyOutput, 2]] },
        { col: "deep", place: "deep", text: "Caches in the Old Stores are full." },
      ] },
      { id: "gate", label: "to the gate", short: "gate", cells: [
        { col: "floors", place: "trade", text: "Company lines make half, and rates rise.", mods: [[MOD.companyOutput, 0.5]] },
        { col: "floors", place: "lines", text: "Gangs go unserviced: every Company gang stands a class lower.", mods: [[MOD.gangClass, -1]] },
        { col: "town", place: "town", text: "A Stores hatch in town sells winder's checks and Stores issue kit for brass.", mods: [[MOD.storesHatch, 1]] },
        { col: "offices", place: "offices", text: "Lost Property fills with what the belt brings up.", mods: [[MOD.lostProperty, 1]] },
        { col: "deep", place: "deep", text: "Caches in the Old Stores are thin: half what they held.", mods: [[MOD.cache, 0.5]] },
      ] },
      { id: "split", label: "split at the sorting floor", short: "split", third: true, cells: [
        { col: "floors", place: "trade", text: "Company lines and gangs as posted: neither double nor half." },
        { col: "town", place: "town", text: "The Stores hatch in town is open.", mods: [[MOD.storesHatch, 1]] },
        { col: "deep", place: "deep", text: "Caches in the Old Stores are thin: half what they held.", mods: [[MOD.cache, 0.5]] },
      ] },
    ],
  },
  pumps: {
    id: "pumps", name: "The pumps", short: "Pumps", level: 6, horizon: "the Wet Levels",
    divides: "Whoever feeds a cell line wants the wells. Whoever goes below or into the basement wants the levels.",
    settings: [
      { id: "wells", label: "on the wells", short: "wells", company: true, cells: [
        { col: "floors", place: "trade", text: "The brine wells make double coolant.", mods: [[MOD.wellsOutput, 2]] },
        { col: "offices", place: "offices", text: "The basement is ankle-deep and shut." },
        { col: "deep", place: "deep", text: "The Wet Levels keep their full tide table." },
      ] },
      { id: "levels", label: "on the levels", short: "levels", cells: [
        { col: "floors", place: "trade", text: "The wells make half, and cell lines go short of coolant.", mods: [[MOD.wellsOutput, 0.5]] },
        { col: "town", place: "town", text: "A barge takes a second export order on Tuesdays.", mods: [[MOD.secondExport, 1]] },
        { col: "offices", place: "offices", text: "The basement is dry and open.", mods: [[MOD.basementDry, 1]] },
        { col: "deep", place: "deep", text: "Low tide all week on Levels 4 to 6.", mods: [[MOD.lowTide, 1]] },
      ] },
      { id: "sump", label: "on the basement sump", short: "sump", third: true, cells: [
        { col: "floors", place: "trade", text: "The wells make their plain output." },
        { col: "offices", place: "offices", text: "The basement is dry and open.", mods: [[MOD.basementDry, 1]] },
        { col: "deep", place: "deep", text: "The Wet Levels keep their full tide table." },
      ] },
    ],
  },
  dampers: {
    id: "dampers", name: "The dampers", short: "Dampers", level: 9, horizon: "the Hot End",
    divides: "Whoever hauls lenses and tool steel wants the lines. Builders and anyone who carries a lamp want the town.",
    settings: [
      { id: "lines", label: "on the lines", short: "lines", company: true, cells: [
        { col: "floors", place: "trade", text: "Glass and steel lines (lenses, tool steel) make full output." },
        { col: "deep", place: "deep", text: "The Hot End is at full heat." },
      ] },
      { id: "town", label: "on the town", short: "town", cells: [
        { col: "floors", place: "trade", text: "Glass and steel lines (lenses, tool steel) make two thirds.", mods: [[MOD.glassSteelOutput, 0.67]] },
        { col: "town", place: "town", text: "Gas in the mains: a scheme's fit-out row needs a quarter fewer crates.", mods: [[MOD.fitOut, 0.75]] },
        { col: "offices", place: "offices", text: "The lights are on: your lamp sees one spot farther, and so does the watchman's.", mods: [[MOD.lamp, 1]] },
        { col: "deep", place: "deep", text: "Hot plate in the Hot End heats a machine half as fast, and your lamp sees one spot farther below as well." },
      ] },
      { id: "banked", label: "banked", short: "banked", third: true, cells: [
        { col: "floors", place: "trade", text: "Glass and steel lines make seventeen parts in twenty.", mods: [[MOD.glassSteelOutput, 0.85]] },
        { col: "town", place: "town", text: "Some gas in the mains: a fit-out row needs a tenth fewer crates.", mods: [[MOD.fitOut, 0.9]] },
        { col: "deep", place: "deep", text: "Hot plate in the Hot End heats a machine half as fast." },
      ] },
    ],
  },
  shutters: {
    id: "shutters", name: "The shutters on No. 4 Seam", short: "Shutters", level: 12, horizon: "the Old Workings",
    divides: "Shut, the seam stays quiet. Open, it sends up more goods, and every stray walks.",
    settings: [
      { id: "shut", label: "shut", short: "shut", company: true, cells: [
        { col: "floors", place: "lines", text: "No stray walks unless a resident wakes it." },
        { col: "offices", place: "offices", text: "Machines keep their rounds." },
        { col: "deep", place: "deep", text: "Inhabitants stand at their posted class. Head Office's file cannot reach its third mark." },
      ] },
      { id: "open", label: "open", short: "open", cells: [
        { col: "floors", place: "trade", text: "Every line makes a quarter more.", mods: [[MOD.lineOutput, 1.25]] },
        { col: "floors", place: "lines", text: "Every stray in the Deep walks, woken or not.", mods: [[MOD.straysWalk, 1]] },
        { col: "offices", place: "offices", text: "Machines leave their rounds twice as often.", mods: [[MOD.machinesRough, 2]] },
        { col: "deep", place: "deep", text: "Every inhabitant stands a class higher.", mods: [[MOD.deepClass, 1]] },
      ] },
      { id: "ajar", label: "ajar", short: "ajar", third: true, cells: [
        { col: "floors", place: "trade", text: "Every line makes a tenth more.", mods: [[MOD.lineOutput, 1.1]] },
        { col: "floors", place: "lines", text: "Every stray in the Deep walks, woken or not.", mods: [[MOD.straysWalk, 1]] },
        { col: "deep", place: "deep", text: "Inhabitants stand at their posted class." },
      ] },
    ],
  },
};

/** A main's name inside a sentence: "the shutters on No. 4 Seam". */
export function lower(name: string): string { return name ? name[0]!.toLowerCase() + name.slice(1) : name; }

export const HORIZONS =["the Old Stores", "the Wet Levels", "the Hot End", "the Old Workings"];
export function horizonOfLevel(level: number): number { return Math.max(1, Math.min(4, Math.ceil(level / 3))); }
export function mainOfLevel(level: number): MainId | null {
  return level >= 3 && level <= 12 && level % 3 === 0 ? MAIN_IDS[level / 3 - 1]! : null;
}
export function mainOfHorizon(h: number): MainId | null { return h >= 1 && h <= 4 ? MAIN_IDS[h - 1]! : null; }
export function settingDef(main: MainId, id: string): SettingDef | undefined { return MAINS[main].settings.find((x) => x.id === id); }
export function companySetting(main: MainId): SettingDef { return MAINS[main].settings.find((x) => x.company)!; }

/**
 * What each habit wants from each main, and how much it cares (the weight picks which main the one turn goes on).
 * From the book: the conveyor divides haulers (full docks) from crews that hold lines; the pumps divide whoever feeds a
 * cell line from whoever goes below or into the basement; shut shutters are quiet, open ones bring goods and trouble.
 */
export const WANTS: Record<Resident["habit"], Partial<Record<MainId, { setting: string; weight: number }>>> = {
  hauler: { conveyor: { setting: "lines", weight: 3 }, pumps: { setting: "wells", weight: 2 }, dampers: { setting: "lines", weight: 2 }, shutters: { setting: "open", weight: 1 } },
  keeper: { conveyor: { setting: "gate", weight: 3 }, pumps: { setting: "wells", weight: 1 }, dampers: { setting: "lines", weight: 1 }, shutters: { setting: "shut", weight: 2 } },
  builder: { conveyor: { setting: "gate", weight: 1 }, pumps: { setting: "levels", weight: 2 }, dampers: { setting: "town", weight: 3 }, shutters: { setting: "open", weight: 1 } },
  delver: { conveyor: { setting: "lines", weight: 2 }, pumps: { setting: "levels", weight: 3 }, dampers: { setting: "town", weight: 2 }, shutters: { setting: "shut", weight: 2 } },
  clerk: { conveyor: { setting: "gate", weight: 1 }, pumps: { setting: "levels", weight: 3 }, dampers: { setting: "town", weight: 2 }, shutters: { setting: "shut", weight: 2 } },
  punter: {},
};

/** How long an at-once effect lasts, and how long a hand throw holds. */
export const THREE_SHIFTS = 3;

/** First-time payoffs for the player. `per` says whether each level, horizon or department pays, or only the first of the era. */
export interface FirstDef { id: string; label: string; pays: string; per: "each level" | "each horizon" | "each department" | "once"; place: PlaceId; /** The Induction card pays this deed in the resident's first era. */ card?: boolean }
/**
 * What the Company pays out against what it paid before the visit (visit.md: what the Company or the chest pays out falls
 * to a tenth, and what a resident pays stands). Every sum below that the Company pays is set from it.
 */
export const COMPANY_PAYS = 0.1;
const tenth = (cr: number): number => Math.round(cr * COMPANY_PAYS);
/** The Company's payments for the player's firsts, in credits, and the official's key as an article. */
export const FIRST_PAY = { line: tenth(300), run: tenth(100), wall: tenth(100), key: tenth(20) };
export const FIRSTS: FirstDef[] = [
  { id: "inset", label: "Throw the switch at a level's inset", pays: "1 brass from the banksman", per: "each level", place: "deep" },
  { id: "horizon", label: "Go below a horizon you have not been under", pays: "2 brass, and your pit check is stamped", per: "each horizon", place: "deep" },
  { id: "official", label: "Beat a pit official", pays: `his key, to carry home (worth ${FIRST_PAY.key} cr)`, per: "each level", place: "deep" },
  { id: "boss", label: "Beat the post at the foot of a horizon", pays: "3 brass, and your name on the main's house", per: "each horizon", place: "deep" },
  { id: "strongroom", label: "Open a department's strongroom", pays: "2 punch tape, and the files are yours to read", per: "each department", place: "offices" },
  { id: "line", label: "Take a line at a hearing", pays: `${FIRST_PAY.line} cr, the new keeper's allowance from the Company`, per: "once", place: "lines" },
  { id: "run", label: "Carry a hold on a posting", pays: `${FIRST_PAY.run} cr, a carman's first-load allowance`, per: "once", place: "trade", card: true },
  { id: "wall", label: "Place crates on the wall", pays: `${FIRST_PAY.wall} cr against the Clerk's receipt`, per: "once", place: "town", card: true },
];
/** What a `card` first pays in the resident's first era: the Induction card has the row, and pays it once. */
export const ON_THE_CARD = "on the Induction card in your first era; from Era 2,";
/** Paid on top when the player is the first in the whole town at a counted deed. */
export const FIRST_IN_TOWN_CREDITS = tenth(200);

/** Head Office: points on the file for each deed, and the file's three marks. */
export const FILE_POINTS = { lineFromCompany: 2, lineFromCrew: 1, official: 2, boss: 3, mainOpened: 3, strongroom: 2, mondayPerLine: 1 };
/** A busy town adds about forty points a week (measured with the simulated residents), so the marks fall about weeks 2, 4 and 6. */
export const MARK_AT = [40, 120, 220];
/** No mark is announced before this shift, however fast the file grows: the starts of weeks 2, 4 and 6. */
export const MARK_FROM = [21, 63, 105];
export const MARK_NOTICE_SHIFTS = 3;
export const MARK_NAMES = ["The Inspector's party", "The posted reward", "The order of march"];
export const MARK_WHAT = [
  "An Inspector's party enters at No. 1 Gate and walks up a level a shift toward the crew that holds the most lines. If it arrives it sits beside that crew's line for a week and takes half of what the line makes.",
  "For a week the Company pays a reward for any line taken from the crew that holds the most, and files its own claim, a class higher, on that crew's longest-held line.",
  "The Audit's order of march is fixed by the mains. Its advance party stands on every Company line for a week, a class higher; a further class with the shutters open; unserviced, a class lower, with the conveyor to the gate; and it lands a day sooner with the pumps on the levels.",
];
export const MARK_WIN = [
  "the sealed crates the party carries, and the bounty, by whoever stops it on the way.",
  "the reward, to a rival who takes the line; to a holder who keeps it, a kill plate from a class it could not otherwise meet.",
  "nothing. The mains alone decide what it brings.",
];
export const PARTY_NAME = "INSPECTOR'S PARTY";
/** Head Office's payments, at the Company's tenth: the party's bounty and its sealed crates (a hold, where it was twelve), the second mark's reward. */
export const PARTY_BOUNTY = tenth(600);
export const PARTY_CRATES = 2;
export const MARK2_REWARD = tenth(800);
/** A stray's bounty, at the Company's tenth: a base by its class, what it rises by a shift abroad and beside a neighbour's line, and the most it reaches. */
export const BOUNTY = { base: tenth(30), perClass: tenth(15), walking: Math.max(1, tenth(4)), denned: Math.max(1, tenth(8)), most: tenth(400) };
/** The kill plate from a Head Office claim seen off, as an article. */
export const KILL_PLATE_WORTH = tenth(60);

/** Named strays that walk by themselves while the shutters stand open. */
export const SEAM_STRAYS = ["LAST ORDERS", "SHORT WEIGHT", "DOUBLE SHIFT", "NIGHT SOIL", "KNOCK OFF", "SPARE LAD"];
export const MAX_ABROAD = 4;

/* ---- the slice ---- */

export interface MainState {
  unlocked: boolean;
  /** Resident id who opened it to the town, and the shift. */
  unlockedBy: string;
  unlockedAt: number;
  /** The setting the town last voted (the Company's until a vote moves it). */
  voted: string;
  /** How the voted setting came about, for the screen: "the Company" or "the town's vote, 9 turns to 4". */
  votedHow: string;
  /** A hand throw in force. */
  thrown: { setting: string; by: string; crewId: string; at: number; until: number } | null;
  /** A mains order from the Offices in force. */
  order: { setting: string; by: string; at: number; until: number } | null;
  /** The era card gave this main a third setting. */
  third: boolean;
  /** A tenth of the town has beaten the horizon's boss: turns against the Company's setting count double. */
  double: boolean;
  /** Weeks this era spent at a setting other than the Company's, for next era's card. */
  weeksAway: number;
}

export interface Effect {
  id: string;
  /** What is different, in a sentence a newcomer can read. */
  what: string;
  place: PlaceId;
  /** Why, naming whoever caused it. */
  cause: string;
  /** Resident id, when one resident caused it. */
  by: string;
  from: number;
  /** Shift at which it lapses; -1 for the rest of the era. */
  until: number;
  /** Shown in place of a date when `until` is -1 and the Audit is not what ends it ("Monday's count"). */
  untilNote: string;
  /** True when the modifiers are cleared by hand (a main's setting) and not left to lapse at `until`. */
  held: boolean;
  /** Modifiers it holds, set under `cause`. */
  mods: [string, number][];
  /** "main:pumps", "mark:1", "count:inset.3:half". Effects of a group are replaced together. */
  group: string;
}

export interface StrayNote {
  /** Resident id who woke it, "" when it walked by itself. */
  who: string;
  crewId: string;
  wokenAt: number;
  dennedAt: number;
  /** Head Office's party is carried in state.strays too; it is recalled at this shift (-1 otherwise). */
  recallAt: number;
  party: boolean;
  /** Set when the waking was announced before the stray was on the list: knock-on adds it at the next whistle if nobody has. */
  pending: { grade: string; level: number } | null;
  /** Optional. The shift it reached the pit top with no line to den beside. It waits there three shifts and no longer. */
  topAt?: number;
}

export interface Ganger { name: string; kind: string; grade: string; crewId: string; level: number; district: string }

export interface MarkState {
  state: "pending" | "announced" | "live" | "done";
  announcedAt: number;
  landsAt: number;
  until: number;
  /** Crew it is aimed at ("" for the third). */
  crewId: string;
  lineId: string;
  /** Fixture id of the Company's own claim (second mark). */
  fixtureId: string;
  /** How it ended, for the screen. */
  outcome: string;
}

export interface CardLine { id: string; text: string; place: PlaceId }

export interface KnockonState {
  era: number;
  mains: Record<MainId, MainState>;
  /** This week's turns: resident id to main and setting ("" main for a resident who let the turn go). */
  turns: Record<string, { main: string; setting: string }>;
  /** Week (1..8) the turns belong to. */
  turnsWeek: number;
  /** Last Monday's result per main, for the screen. */
  lastVote: Record<string, { week: number; setting: string; tally: Record<string, number>; moved: boolean }>;
  /** "crewId:main" to the week that crew last threw that main by hand. */
  throws: Record<string, number>;
  effects: Effect[];
  /** Names learnt from events, keyed by deed ("official.2": "the Overman"). */
  names: Record<string, string>;
  /** The player's firsts paid this era: "inset.3", "line". */
  firsts: string[];
  /** An understudy's firsts paid this era, by resident id, under the person's rule (the credit ones; see payFirst). */
  usFirsts?: Record<string, string[]>;
  /** The mains ambition: weeks in which the player gave a turn, and weeks on the winning side. */
  ambition: { weeks: number; won: number };
  strays: Record<string, StrayNote>;
  gangers: Ganger[];
  /** District to the week a ganger last went below. */
  gangerWeek: Record<string, number>;
  head: { file: number; marks: MarkState[]; shuttersOpened: boolean };
  card: CardLine[];
  /** Counter for effect ids. */
  seq: number;
  /** False until the era's card is drawn and the Company's settings are in force. */
  started: boolean;
  demo: boolean;
}

function freshMain(main: MainId): MainState {
  return { unlocked: false, unlockedBy: "", unlockedAt: -1, voted: companySetting(main).id, votedHow: "the Company", thrown: null, order: null, third: false, double: false, weeksAway: 0 };
}
export function freshMark(): MarkState {
  return { state: "pending", announcedAt: -1, landsAt: -1, until: -1, crewId: "", lineId: "", fixtureId: "", outcome: "" };
}
export function freshState(era: number): KnockonState {
  return {
    era,
    mains: { conveyor: freshMain("conveyor"), pumps: freshMain("pumps"), dampers: freshMain("dampers"), shutters: freshMain("shutters") },
    turns: {}, turnsWeek: 1, lastVote: {}, throws: {}, effects: [], names: {}, firsts: [], usFirsts: {}, ambition: { weeks: 0, won: 0 },
    strays: {}, gangers: [], gangerWeek: {}, head: { file: 0, marks: [freshMark(), freshMark(), freshMark()], shuttersOpened: false },
    card: [], seq: 0, started: false, demo: false,
  };
}
