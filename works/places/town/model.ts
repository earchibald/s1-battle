/**
 * The town: the slice's shape and the fixed catalogue (the wall's plan, charters, the Mayor's prize list, house rooms).
 * DOM-free. Numbers marked {model} come from scripts/works-models/town_model.py; the rest are prototype guesses.
 */
import type { Good } from "../../core/types";

export type RowName = "Footings" | "Frame" | "Fit-out";
/** One slot on a scheme: the good it takes and who placed the crate ("chest" for the Treasurer's commission). */
export interface Slot { g: Good; by: string | null }
export interface Row { name: RowName; slots: Slot[] }

/**
 * How a town job is cut (neighbours.md, "Sized to hands"): its plan, the hands it was cut for by name, how many hands
 * were counted (never under a third of the lamps lit), its size and the share each hand may give.
 */
export interface Cut { plan: number; size: number; hands: string[]; counted: number; share: number; at: number; week: number }

export interface Scheme {
  key: string;
  /** Scheme number in the town's history: "Scheme 6". */
  no: number;
  rows: Row[];
  /** Monday's cut. A scheme that carries over is cut again on the next Monday. */
  cut?: Cut;
  /** Shares by resident id. One a crate, one more each for a bond with another street {model}. */
  shares: Record<string, number>;
  crates: Record<string, number>;
  bonds: Record<string, number>;
  opened: number;
  /** "lot" or the Clerk's resident id. */
  chosenBy: string;
  toppedOut?: number;
  /** Era in which it topped out, for the plaque. */
  era?: number;
  /** The resident who placed the last crate (a star, no share). */
  lastBy?: string;
  /** Largest shareholder at topping out. */
  topHolder?: string;
  /** Dividends paid so far, credits. */
  paid: number;
}

export interface Bylaw { key: string; era: number; adopted: number; carried: string }
/** The era's by-law vote: three drafts drawn at the gates' opening, one vote a resident, one vote a street. */
export interface BylawVote { era: number; drafts: string[]; votes: Record<string, string>; closes: number }
/**
 * The Mayor's order for the week: a public payment from the chest toward one thing on the town's docket. "wall" and
 * "train" pay `rate` a crate of `good` placed or loaded while it stands, until `amount` is spent; "relief" buys feed for
 * a crew that holds no line. Nothing is paid to the Mayor's own crew.
 */
export interface MayorOrder {
  week: number; era: number; kind: "wall" | "train" | "relief"; by: string; crewId: string; amount: number; spent: number;
  good?: Good; rate?: number; target?: string; reason: string; paid: Record<string, number>;
}
export interface OrderOption { kind: MayorOrder["kind"]; good?: Good; rate?: number; target?: string; reason: string; does: string }
export interface Named { key: string; by: string; at: number; eligible: string[]; refusers: string[]; struck: string[]; asked?: string[]; followed?: boolean; final?: boolean }
/** Footings of the next scheme, laid after topping out by residents who had not placed that week: one share each. */
export interface Footings { share: number; lays: { who: string; g: Good; n: number; at: number }[] }
/**
 * What each resident has given this week, for the held shares: crates on the wall (footings included), crates on each
 * train, credits to the charter, and the whistle of their last crate on the wall.
 */
export interface WeekBook { idx: number; wall: Record<string, number>; at: Record<string, number>; train: Record<string, Record<string, number>>; charter: Record<string, number> }
/**
 * The monument. It takes any crate and has no top: T.course crates make a course. It is open in the Audit's last
 * fortnight, when schemes stop, and every week once the wall is finished. `eras` keeps what each era's course came to.
 */
export interface Monument {
  crates: Record<string, number>; total: number; week: number; weekCrates: number;
  eraCrates: number; eraHands: Record<string, number>;
  /** Credits given on the monument's list, by giver: each crateWorth is a crate's worth of height under their name. */
  listed?: Record<string, number>;
  eras: { era: number; crates: number; hands: number; top?: string }[];
  /** Who has given to the course now rising, by resident id, in crates or a crate's worth on the list. Cleared when it closes. */
  rising?: Record<string, number>;
  /**
   * Every course closed, newest last (the last 60): its number, when, who closed it, and every giver by id and by name
   * with the crates' worth they gave to it. The town's picture at the gates reads the courses and their givers here.
   */
  courses?: MonumentCourse[];
}
export interface MonumentCourse { n: number; era: number; shift: number; closedBy: string; closedByName: string; givers: { who: string; name: string; n: number }[] }
export interface Lot { g: Good; need: number }
export interface TrainOrder {
  id: string;
  /** "Friday" or "Tuesday". */
  label: string;
  leaves: number;
  posted: number;
  goods: { g: Good; need: number; loaded: number }[];
  /** Crates loaded by resident id and good. */
  loaders: Record<string, Partial<Record<Good, number>>>;
  /** The order's cut: crates in all at plan, hands counted, and the share a hand may load. */
  plan?: number; hands?: number; share?: number;
}
export interface TrainRecord { shift: number; label: string; full: boolean; loaded: number; need: number; paid: number; top?: string; era?: number; id?: string }

export type CharterKey = "clerk" | "treasurer" | "marshal" | "mayoralty" | "school" | "relief" | "memorial";
export interface Charter {
  what: CharterKey;
  raisedBy: string;
  raised: number;
  fee: number;
  /** Credits subscribed by resident id (crates are counted at the gate price). */
  subs: Record<string, number>;
  /** Credits subscribed by resident id, held until the meeting. */
  cash: Record<string, number>;
  /** Crates subscribed, kept so a lapsed charter can hand them back. */
  crateSubs: { who: string; g: Good; n: number }[];
  /** The fee at plan, the lamps it was cut for, and a share. */
  plan?: number; hands?: number; share?: number;
}
export interface Founding { shift: number; era: number; raisedBy: string; founders: [string, number][] }
export type ChairKey = "clerk" | "treasurer" | "marshal" | "mayor";
export interface ChairTerm { holder: string; from: number; until: number }
export interface Election { candidates: string[]; votes: Record<string, string>; at: number }
/** A bond is lent to one named scheme and repaid with a tenth from the chest when that scheme stands, and not before. */
export interface Bond { id: number; who: string; amount: number; repay: number; due: number; scheme?: string }
export interface BondIssue { rate: number; due: number; left: number; by: string; scheme?: string }
/** The town's offer for a resident's day sheet: what a hold carried home would do. Read by whoever draws the sheet. */
export interface TownOffer { good: Good; for: "train" | "wall" | "footings" | "room"; ref: string; label: string; text: string; cost: number }

export interface TownSlice {
  v: 1;
  /** Every scheme opened, in order. The one without `toppedOut` is under scaffold. */
  schemes: Scheme[];
  /** Three unbuilt scheme keys drawn for the next choice; `pickBy` is the shift by which a choice falls to the lot. */
  draw: string[];
  pickBy: number;
  /**
   * The scheme named for next Monday, and who may refuse it. A scheme a week: its scaffold goes up at Monday 06.00.
   * `eligible` placed a crate on the scheme just topped out; `refusers` have downed tools; `struck` are keys refused this round.
   */
  named: Named | null;
  /** Era in which the notice of the Company's march (schemes stopped, the monument course open) was last posted. */
  marchTold: number;
  /** Scheme keys the builders have struck by downing tools, in this round of naming. */
  struck?: string[];
  /** The notice that the wall is finished has been posted. */
  wallDoneTold?: boolean;
  /** The by-law in force this era, and the vote that adopts it in the era's first week. */
  bylaw?: Bylaw | null;
  bylawVote?: BylawVote | null;
  /** Crates each understudy carried home for the wall and has not yet placed, by good, keyed "<id>:wall": kept from the train while the wall wants them. */
  meant?: Record<string, Partial<Record<Good, number>>>;
  /** The draw (its keys joined) the person was told, as Clerk, to name from: told once a draw. */
  clerkAsked?: string;
  /** The era whose by-law vote has closed, adopted or tied: a tie leaves things as they were (neighbours.md). */
  bylawEra?: number;
  /** The Mayor's order this week. */
  mayorOrder?: MayorOrder | null;
  /** Town works the chest has bought, by key, with the shift and who commissioned them. */
  works?: Record<string, { shift: number; by: string }>;
  /** Crates placed on the wall and the monument since Monday, by resident: the roll the Baths read. */
  weekHands?: Record<string, number>;
  /** Hearings won, carved on the bench once the chest has bought it. */
  bench?: { shift: number; text: string }[];
  /** Week in which each resident last placed a crate, for the by-law on working shares. */
  lastPlaced?: Record<string, number>;
  /** The player's best run sold and best slip paid, credits: an article on the mantelpiece is rewritten when one is beaten. */
  records?: { sale?: number; slip?: number };
  orders: TrainOrder[];
  trains: TrainRecord[];
  founded: Partial<Record<CharterKey, Founding>>;
  charter: Charter | null;
  chairs: Partial<Record<ChairKey, ChairTerm>>;
  chairLog: { chair: ChairKey; who: string; from: number; until: number }[];
  election: Election | null;
  prizeDraw: string[];
  prize: { key: string; by: string; until: number } | null;
  bonds: Bond[];
  bondNext: number;
  issue: BondIssue | null;
  /** The player's choice as Treasurer for Monday's commission, crates. */
  commission: number;
  /**
   * Conservation ledger: external credits in (src) and out (sink), crates in and out by tag. Every understudy's purse
   * and store (the core's) count among the town's holdings; the person's store does not, so crates crossing it are booked.
   */
  ledger: { src: Record<string, number>; sink: Record<string, number>; gSrc: Record<string, number>; gSink: Record<string, number> };
  /** Counts for this fortnight's chair holders. */
  fort: { shares: Record<string, number>; fullLoad: Record<string, number>; wins: Record<string, number>; placed: Record<string, number> };
  /** Totals for the whole town's history, for the street and the roll. */
  totals: { placed: Record<string, number>; stars: Record<string, number>; loaded: Record<string, number> };
  /** The player placed a crate this week / last week (for the Baths). */
  placedWeek: number;
  /** Week the Marshal last posted a bounty. */
  bountyWeek: number;
  /** The person's house. */
  house: { rooms: string[] };
  /** Every understudy's fitted rooms, by resident id (the person's are `house.rooms`). */
  homes?: Record<string, string[]>;
  memorial: { name: string; fight: string; shift: number }[];
  minutes: { shift: number; text: string; era?: number }[];
  dividends: { shift: number; scheme: string; total: number; yours: number; era?: number }[];
  demoDone?: boolean;
  /** The monument: open once the wall is finished. Any crate adds to it; a course is T.course crates. */
  /** The shift each article on the mantelpiece was first seen at home, by article id. */
  arrived?: Record<string, number>;
  /** The last meeting as the Clerk's book has it: one line an item. */
  lastMeeting?: { shift: number; lines: string[]; era?: number };
  monument?: Monument;
  /** Footings laid for the next scheme while none stands under scaffold. */
  footings?: Footings | null;
  /** This week's book of shares given. */
  wk?: WeekBook;
  /** Who loaded the last Friday train: the train's hands. */
  lastLoaders?: string[];
  /** The week index in which each chair's weekly business was last done ("treasurer", "marshal", "mayor"). */
  chairWeek?: Record<string, number>;
  /** The town's offer for the day sheet, refreshed at every whistle: `{kind: "town", by: "town", data: {good, for}}`. */
  offer?: TownOffer | null;
  /** The last town postings settled for the person, for the report: "2 plate carried home, 54 cr out". */
  carried?: { at: number; who: string; good: Good; n: number; cost: number }[];
}

export interface SchemeDef {
  key: string;
  name: string;
  width: number;
  terrace: 0 | 1 | 2;
  bay: number;
  mix: [Good[], Good[], Good[]];
  /** Credits a week the standing building takes in; three quarters go to holders by share, the rest to the chest. */
  takings: number;
  effect: string;
  roof: "gable" | "flat" | "saw" | "lantern" | "spire" | "chimneys" | "clock" | "arch" | "tank";
  tone: "brick" | "stone" | "timber" | "iron";
}

const F: Good[] = ["grit", "plate"];
/** The wall's plan: three terraces of 24 bays, 72 in all, every bay already allotted to a scheme. */
export const SCHEMES: SchemeDef[] = [
  // Lower terrace
  { key: "tramShed", name: "Tram Shed", width: 6, terrace: 0, bay: 0, mix: [F, ["plate", "windings"], ["cells", "windings", "coolant"]], takings: 30, roof: "saw", tone: "brick",
    effect: "Fares from the gate. Takings paid weekly to holders. It changes no other rule." },
  { key: "marketHall", name: "Market Hall", width: 6, terrace: 0, bay: 6, mix: [F, ["plate", "toolsteel"], ["lenses", "coolant"]], takings: 36, roof: "gable", tone: "stone",
    effect: "Stalls let on Saturdays. Takings paid weekly to holders." },
  { key: "terrace", name: "Terrace of four houses", width: 4, terrace: 0, bay: 12, mix: [F, ["plate", "windings"], ["coolant", "lenses"]], takings: 24, roof: "chimneys", tone: "brick",
    effect: "Four houses let to Company hands. Rents paid weekly to holders." },
  { key: "railwayHalt", name: "Railway Halt", width: 4, terrace: 0, bay: 16, mix: [F, ["plate", "toolsteel"], ["cells", "windings"]], takings: 12, roof: "flat", tone: "timber",
    effect: "A second export order leaves on Tuesdays." },
  { key: "gasHolder", name: "Gas Holder", width: 4, terrace: 0, bay: 20, mix: [F, ["plate", "toolsteel"], ["coolant", "cells"]], takings: 16, roof: "tank", tone: "iron",
    effect: "Gas in the mains. A scheme's fit-out row needs about a sixth fewer crates." },
  // Middle terrace
  { key: "baths", name: "Baths", width: 5, terrace: 1, bay: 0, mix: [F, ["plate", "windings"], ["coolant", "lenses"]], takings: 20, roof: "lantern", tone: "stone",
    effect: "The roll is read at the Baths each Monday: every crate placed on the wall last week, by name." },
  { key: "schoolhouse", name: "School", width: 5, terrace: 1, bay: 5, mix: [F, ["windings", "plate"], ["lenses", "cells"]], takings: 0, roof: "gable", tone: "brick",
    effect: "A ticket holder may sit beside a newcomer's practical once a week." },
  { key: "lampRoom", name: "Lamp Room annexe", width: 3, terrace: 1, bay: 10, mix: [F, ["plate", "windings"], ["lenses", "cells"]], takings: 0, roof: "lantern", tone: "brick",
    effect: "Every lamp below and in the Offices sees one spot farther." },
  { key: "memorial", name: "Memorial", width: 2, terrace: 1, bay: 13, mix: [["grit", "toolsteel"], ["plate", "toolsteel"], ["lenses", "plate"]], takings: 0, roof: "spire", tone: "stone",
    effect: "Once the memorial is founded, every machine wrecked in a hearing is cut into the stone." },
  { key: "clockTower", name: "Clock Tower", width: 3, terrace: 1, bay: 15, mix: [F, ["plate", "toolsteel"], ["lenses", "windings"]], takings: 0, roof: "clock", tone: "stone",
    effect: "Meetings start on time. A charter's fee is a tenth lower." },
  { key: "readingRoom", name: "Reading Room", width: 3, terrace: 1, bay: 18, mix: [F, ["plate", "windings"], ["lenses", "coolant"]], takings: 6, roof: "gable", tone: "timber",
    effect: "The Clerk posts next week's rates early, on Sunday." },
  { key: "weighbridge", name: "Weighbridge", width: 3, terrace: 1, bay: 21, mix: [F, ["toolsteel", "plate"], ["windings", "cells"]], takings: 8, roof: "flat", tone: "iron",
    effect: "Every wagon weighed. A full train pays 1.35 times the best bin on the schedule, not 1.25." },
  // Upper terrace
  { key: "ropeWalk", name: "Rope Walk", width: 5, terrace: 2, bay: 0, mix: [F, ["windings", "plate"], ["windings", "coolant"]], takings: 10, roof: "flat", tone: "timber",
    effect: "New rope for the cage. It starts two levels lower." },
  { key: "windingHouse", name: "Winding House", width: 4, terrace: 2, bay: 5, mix: [F, ["plate", "toolsteel"], ["windings", "cells"]], takings: 0, roof: "gable", tone: "brick",
    effect: "Opens the first floor of the Offices." },
  { key: "pumpHouse", name: "Pump House", width: 4, terrace: 2, bay: 9, mix: [F, ["plate", "toolsteel"], ["coolant", "cells"]], takings: 0, roof: "chimneys", tone: "brick",
    effect: "Takes a notch off every tide in the Wet Levels." },
  { key: "fireStation", name: "Fire Station", width: 4, terrace: 2, bay: 13, mix: [F, ["plate", "windings"], ["coolant", "toolsteel"]], takings: 0, roof: "clock", tone: "brick",
    effect: "A fire at a line is put out before it spreads." },
  { key: "signalBox", name: "Signal Box", width: 2, terrace: 2, bay: 17, mix: [F, ["toolsteel", "windings"], ["lenses", "windings"]], takings: 0, roof: "gable", tone: "timber",
    effect: "The Despatch Office posts the export order on Sunday night, a day early." },
  { key: "bandstand", name: "Bandstand", width: 2, terrace: 2, bay: 19, mix: [F, ["toolsteel", "plate"], ["windings", "lenses"]], takings: 4, roof: "arch", tone: "iron",
    effect: "Saturday's bout in public. The Marshal's bounty is half as much again." },
  { key: "footbridge", name: "Footbridge", width: 3, terrace: 2, bay: 21, mix: [F, ["toolsteel", "plate"], ["windings", "coolant"]], takings: 0, roof: "arch", tone: "iron",
    effect: "Stands between two streets. On later schemes a bond adds two to each holding, not one." },
];
export const SCHEME_BY_KEY: Record<string, SchemeDef> = Object.fromEntries(SCHEMES.map((s) => [s.key, s]));
export const TERRACES = ["Lower terrace", "Middle terrace", "Upper terrace"];
export const BAYS_PER_TERRACE = 24;
/** Crates a row takes for each bay of width: the Tram Shed's three rows of 24 {book}. */
export const SLOTS_PER_BAY = 4;

export interface CharterDef { key: CharterKey; name: string; fee: number; gives: string; chair?: ChairKey }
/** In founding order. The three chairs come first and in this order; the rest in any order after. */
export const CHARTERS: CharterDef[] = [
  { key: "clerk", name: "the Clerk of Works", fee: 2400, chair: "clerk", gives: "A chair. The Clerk picks the next scheme from the three drawn. Until then the lot picks." },
  { key: "treasurer", name: "the Treasurer", fee: 3200, chair: "treasurer", gives: "A chair. The Treasurer opens a bond issue each Monday and commissions crates from the chest. Until then the chest only fills." },
  { key: "marshal", name: "the Marshal", fee: 3200, chair: "marshal", gives: "A chair. The Marshal posts a bounty from the chest on a stray at the lines each Monday." },
  { key: "mayoralty", name: "the mayoralty", fee: 4800, chair: "mayor", gives: "A Mayor elected by the streets for four weeks, who picks one benefit for the town from a short prize list." },
  { key: "school", name: "the school", fee: 4000, gives: "A ticket holder may sit beside a newcomer's practical and work one item of plant for them, once a week for each teacher." },
  { key: "relief", name: "the relief", fee: 4000, gives: "A crew that holds no line draws two crates of feed a week from the chest. Ends when it takes a line." },
  { key: "memorial", name: "the memorial", fee: 2400, gives: "Every machine wrecked in a hearing is cut into the memorial, with the fight." },
];
export const CHARTER_BY_KEY = Object.fromEntries(CHARTERS.map((c) => [c.key, c])) as Record<CharterKey, CharterDef>;

export const CHAIR_NAME: Record<ChairKey, string> = { clerk: "Clerk of Works", treasurer: "Treasurer", marshal: "Marshal", mayor: "Mayor" };
export const CHAIR_DOES: Record<ChairKey, string> = {
  clerk: "Picks the next scheme from three drawn. Goes to the largest holder in the scheme just topped out, the sitting Clerk excepted.",
  treasurer: "Opens Monday's bond issue and commissions crates from the chest. Goes to whoever loaded most onto full trains this fortnight.",
  marshal: "Posts a bounty from the chest on a stray at the lines each Monday. Goes to whoever won most hearings this fortnight.",
  mayor: "Elected by the streets for four weeks. Picks one benefit from the prize list.",
};

export interface PrizeDef { key: string; name: string; does: string }
export const PRIZES: PrizeDef[] = [
  { key: "wallMoney", name: "Wall money", does: "The chest pays 2 cr for every crate placed on the wall." },
  { key: "trainBonus", name: "Full-train bonus", does: "The chest adds 3 cr a crate to every loader when the train leaves full." },
  { key: "lampsLit", name: "Lamps trimmed", does: "Every lamp below and in the Offices sees one spot farther." },
  { key: "fares", name: "Fares cut", does: "Tram fares are cut for the Mayor's term. It moves no figure on any sheet." },
  { key: "bondsHigh", name: "Dear money", does: "Bonds issued in the Mayor's term pay 12 in the hundred." },
  { key: "dividendDay", name: "Dividend day", does: "The chest adds a tenth to every dividend." },
];
export const PRIZE_BY_KEY = Object.fromEntries(PRIZES.map((p) => [p.key, p])) as Record<string, PrizeDef>;

export interface RoomDef { key: string; name: string; goods: Partial<Record<Good, number>>; credits: number; gives: string }
/**
 * What a house may be fitted with, each once, with crates and credits, kept through the Audit. Keeper four, ruling R8:
 * a room is built in kind, from several hands. Each asks three or four holds of two or three goods and about a third of
 * keeper three's credits. At most one of its goods is grit or coolant, the two the gate always sells; the others come off
 * docks (a crew's own, or the Company's at the call), from a want posted for a hold home, or from a neighbour on a slip.
 * No two rooms share two goods, so no two ask the same pair. The front door and the glasshouse are town5's.
 */
export const ROOMS: RoomDef[] = [
  { key: "door", name: "Front door and step", goods: { grit: 2, plate: 4 }, credits: 110, gives: "Your door painted in your street's colour, a scrubbed step and a cast number. Anyone walking the street sees it." },
  { key: "kitchen", name: "Back kitchen", goods: { coolant: 2, cells: 2, windings: 2 }, credits: 250, gives: "A range and a dresser. What you bring home has a second room to stand in, where anyone who knocks can see it." },
  { key: "attic", name: "Attic", goods: { plate: 4, windings: 2, toolsteel: 2 }, credits: 330, gives: "Boarded and shelved. Your store holds twenty more crates." },
  { key: "shed", name: "Shed", goods: { toolsteel: 4, cells: 2, grit: 2 }, credits: 250, gives: "Your machine stands at the shed door where the street can see it." },
  { key: "glasshouse", name: "Glasshouse", goods: { lenses: 4, coolant: 2, plate: 2 }, credits: 290, gives: "A lean-to of glass against the back wall, with tomatoes in it by the summer. It shows from the street." },
];
/**
 * R8: a course of the monument laid by one resident, in kind: crates of three goods and a third of the 960 cr the list
 * takes for a course in credits. Laid, it raises the monument a whole course under that resident's name.
 */
export const COURSE_BILL: { goods: Partial<Record<Good, number>>; credits: number } = { goods: { windings: 4, lenses: 2, grit: 2 }, credits: 320 };
export const ROOM_BY_KEY = Object.fromEntries(ROOMS.map((r) => [r.key, r])) as Record<string, RoomDef>;

/**
 * By-laws. One is adopted in the first week of each era, by a vote of the streets, from three the seed draws, and holds
 * until the Audit. Each changes a rule of the town's own competition and leaves private property alone.
 */
export interface BylawDef { key: string; name: string; does: string; likes: Partial<Record<string, number>> }
export const BYLAWS: BylawDef[] = [
  { key: "quarterDown", name: "Quarter down", does: "A quarter of the last scheme's builders strike the Clerk's choice, where a third did.", likes: { builder: 1, keeper: 2, punter: 1 } },
  { key: "sidingsTithe", name: "The sidings tithe", does: "A twentieth of what a full train pays its loaders goes to the chest.", likes: { clerk: 2, builder: 1 } },
  { key: "terraceTurn", name: "Terraces in rotation", does: "The Clerk may not name a scheme on the terrace of the one just topped out while the draw holds one on another.", likes: { builder: 2, delver: 1 } },
  { key: "workingShares", name: "Working holders", does: "A dividend is paid only to holders who placed a crate on the wall in the last two weeks. The rest stays in the chest.", likes: { builder: 3, hauler: -1, clerk: -1 } },
  { key: "carefulChest", name: "A careful chest", does: "The Treasurer commissions no more than six crates a week, and buys no town works.", likes: { clerk: 2, hauler: 1 } },
  { key: "haulsPosted", name: "Hauls posted", does: "When a train leaves, what each street loaded on it is posted with it.", likes: { hauler: 2, punter: 1 } },
];
export const BYLAW_BY_KEY = Object.fromEntries(BYLAWS.map((b) => [b.key, b])) as Record<string, BylawDef>;

/** Town works the chest can buy: once each, bought by the Treasurer for up to half the balance, standing for good. */
export interface WorkDef { key: string; name: string; price: number; does: string }
export const WORKS: WorkDef[] = [
  { key: "bench", name: "The bench in the square", price: 120, does: "Every hearing won is carved on it with the fight, and the carving stays." },
  { key: "lamps", name: "Street lamps", price: 160, does: "A lamp at every fourth door on every street, lit from the 22.00 whistle." },
  { key: "boxes", name: "Window boxes", price: 90, does: "A box of geraniums under the front window of every house in the town." },
  { key: "fountain", name: "A drinking fountain", price: 70, does: "Cast iron, at the end of every street, with the town's name on the bowl." },
];
export const WORK_BY_KEY = Object.fromEntries(WORKS.map((w) => [w.key, w])) as Record<string, WorkDef>;

/** The gate price the train pays on, when the trade system posts none. */
export const GATE: Record<Good, number> = { grit: 18, coolant: 20, plate: 28, windings: 30, cells: 32, lenses: 38, toolsteel: 42 };
/** What each street's residents mostly bring in (by street index). */
export const STREET_GOODS: Good[][] = [
  ["plate", "grit", "coolant"], ["windings", "cells", "grit"], ["plate", "windings", "lenses"], ["grit", "coolant", "toolsteel"], ["cells", "plate", "windings"],
  ["coolant", "grit", "windings"],
];
export const STREET_COLOURS = ["#f0b63a", "#7fd4a0", "#e2694f", "#7fb0e6", "#d6c9a6", "#c99ae0"];

/**
 * Held shares (neighbours.md, "Sized to hands" and "Your share is held"). Every town job is cut into equal shares, one
 * a hand. A job's size is its plan times hands over `townOf`; a share is the size over the hands, rounded up. A second
 * design may change the plans and crate counts; the arithmetic lives here.
 */
export const SHARES = {
  /** A job's size is its plan size times hands over this many houses. */
  townOf: 24,
  /**
   * A scheme is never cut under this many crates, which is four a hand for the three hands the floor assumes. A town
   * with fewer hands counted than three is cut four crates a hand (town4's reading of "never under 12": a floor that is
   * not itself cut to hands made a share of 6 or 12 crates in a town of three, against 2 or 3 in a town of 24).
   */
  schemeMin: 12,
  schemeHand: 4,
  /** Hands are never counted at fewer than this part of the lamps lit (rounded up). */
  handsFloor: 1 / 3,
  /** Shares of one job a resident may give before the release, and in the whole week. */
  early: 1,
  week: 2,
  /** The release: from Friday 06.00 (day 4 of the week, its first whistle) any resident may give one share more. */
  releaseDay: 4,
  /** A charter takes this many shares a week from one resident, and never more than this part of its fee in all. */
  charterWeek: 2,
  charterPart: 1 / 3,
  /** Chairs open with the town: one for every this many lamps lit (Clerk at 3, Treasurer at 6, Marshal at 9, Mayor at 12). */
  lampsPerChair: 3,
  /** Credits a charter's fee is rounded up to. */
  feeRound: 10,
};

/**
 * An understudy's visit, when it looks in (ctx.present): it brings crates home, pays itself for the run, and then does
 * what a resident may do, under the same limits. Prototype guesses, tuned so an idle era tops out about five schemes.
 */
export const VISIT = {
  /**
   * Credits an understudy's purse is paid at a visit for the postings it worked since the last: the town keeps only
   * this stand-in for its wage, by habit, about two shifts at SHIFT_WAGE.
   */
  pay: { hauler: 100, clerk: 90, other: 90 } as Record<string, number>,
  /** Chance a visitor with credits to spare in the Audit's fortnight puts a crate's worth or more on the monument's list. */
  list: 0.3,
  /** Chance a visitor gives its share at the wall: a builder, anyone else. Then a second share once released. */
  place: { builder: 1, other: 1 } as Record<string, number>,
  second: { builder: 0.9, other: 0.7 } as Record<string, number>,
  /**
   * Chance a visitor loads its share on the train. Crates reach an understudy's store only by a posting it chose for the
   * train or the wall, so one that holds what the train wants loads it, as a person who carried for the train would.
   */
  load: { hauler: 1, builder: 1, other: 1 } as Record<string, number>,
  /** Chance a visitor subscribes its share to the charter on the table: a clerk, a builder, anyone else. */
  subscribe: { clerk: 0.6, builder: 0.5, other: 0.3 } as Record<string, number>,
  /** Chance a builder or clerk raises the next charter at a visit when none is on the table. */
  raise: 0.4,
};

/**
 * The town posting (visit.md): a machine carries a hold home for the wall or the train, bought at the gate. Settled by
 * the town at its whistle. `crateWorth` is what the monument's list takes for a crate's worth of height, open all era.
 */
export const POSTING = {
  /** The monument's list: credits for a crate's worth of height; a course is T.course of them (960 cr). */
  crateWorth: 40,
};

/** How the scheme's roll speaks of each resident: "held for him", "open to her". */
export const PRONOUN: Record<string, "him" | "her"> = {
  mara: "her", ox: "him", len: "him", dot: "her", pim: "him", greta: "her", sol: "him", wren: "her", tab: "her", ida: "her", bram: "him",
  nell: "her", fitch: "him", ada: "her", col: "him", june: "her", rook: "him", hal: "him", vi: "her", mott: "him", enid: "her", gus: "him", peg: "her",
};
export const CHEST_COLOUR = "#8c9a93";

/** Tuned numbers. */
export const T = {
  /** Train pays this many times the gate price a crate when it leaves full, and SHORT when it leaves short {book}. */
  full: 1.5,
  short: 0.8,
  /** With trade's schedule posted, a full train pays this many times the best bin for the good; more with the Weighbridge. */
  export: 1.25,
  exportWeighed: 1.35,
  /** Share of a full train's value the Despatch Office adds to the chest. */
  chestLevy: 0.1,
  /** Order size: crates of each of three goods. */
  orderBase: 26,
  orderSpread: 14,
  tuesdayNeed: 20,
  /** An era's first export order is planned at this part of an ordinary one, of two common goods (town5's call). */
  firstOrder: 0.6,
  bondUnit: 500,
  bondRate: 0.1,
  bondWeeks: 2,
  bondIssue: 4000,
  commissionMax: 12,
  /** What the chest pays out falls to a tenth (visit.md): the Marshal's bounty, the prizes, takings, town works. */
  bounty: 40,
  wallMoney: 2,
  trainBonus: 3,
  takingsToHolders: 0.75,
  /** Sim residents keep at most this many crates of a good; the rest go to the gate. */
  stockCap: 8,
  /**
   * The region makes no lenses or tool steel. A simulated resident brings one such crate home from beyond the gates
   * about once in this many shifts, and the wall waits on them: at 1 in 22 an unattended town takes about three eras.
   */
  scarceEvery: 22,
  /** A resident whose crew holds a line that makes lenses or tool steel has one to give about once in this many shifts. */
  scarceHeldEvery: 6,
  /** Crates a simulated builder places at a visit, and any other resident. */
  builderHands: 2,
  otherHands: 1,
  /** Chance at a whistle that a simulated resident goes to the wall, by habit. */
  placeP: { builder: 0.7, hauler: 0.1, other: 0.12, scarce: 0.6 },
  /** A simulated resident keeps this many crates of lenses or tool steel, and sells one the wall has no slot for at about this chance a shift. */
  scarceCap: 1,
  scarceSell: 0.34,
  /** Extra crates a visit for the Clerk who named the scheme and the builders of that Clerk's street: a street turns out for its own choice. */
  turnout: 0,
  /** Share of a scheme's last builders who must down tools to strike the Clerk's choice {book}. */
  strike: 1 / 3,
  /** Crates in one course of the monument. */
  course: 24,
  /** The Mayor's order spends up to this share of the chest's balance in a week {book}. */
  orderShare: 1 / 20,
  /** The sidings tithe (a by-law): this share of a full train's pay goes to the chest. */
  tithe: 1 / 20,
  /** Crates a week the Treasurer may commission under the careful-chest by-law. */
  carefulCap: 6,
  /** The wall order (a Foreman's standing order) puts at most this many crates on the wall at a whistle. */
  wallOrder: 4,
};
/** Goods the region does not produce: the train's third good, and what a scheme's frame and fit-out wait for. */
export const SCARCE: Good[] = ["lenses", "toolsteel"];
