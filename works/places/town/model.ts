/**
 * The town: the slice's shape and the fixed catalogue (the wall's plan, charters, the Mayor's prize list, house rooms).
 * DOM-free. Numbers marked {model} come from scripts/works-models/town_model.py; the rest are prototype guesses.
 */
import type { Good } from "../../core/types";

export type RowName = "Footings" | "Frame" | "Fit-out";
/** One slot on a scheme: the good it takes and who placed the crate ("chest" for the Treasurer's commission). */
export interface Slot { g: Good; by: string | null }
export interface Row { name: RowName; slots: Slot[] }

export interface Scheme {
  key: string;
  /** Scheme number in the town's history: "Scheme 6". */
  no: number;
  rows: Row[];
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
export interface Named { key: string; by: string; at: number; eligible: string[]; refusers: string[]; struck: string[]; asked?: boolean; followed?: boolean; final?: boolean }
/**
 * The monument. It takes any crate and has no top: T.course crates make a course. It is open in the Audit's last
 * fortnight, when schemes stop, and every week once the wall is finished. `eras` keeps what each era's course came to.
 */
export interface Monument {
  crates: Record<string, number>; total: number; week: number; weekCrates: number;
  eraCrates: number; eraHands: Record<string, number>;
  eras: { era: number; crates: number; hands: number; top?: string }[];
}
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
}
export interface TrainRecord { shift: number; label: string; full: boolean; loaded: number; need: number; paid: number; top?: string }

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
}
export interface Founding { shift: number; era: number; raisedBy: string; founders: [string, number][] }
export type ChairKey = "clerk" | "treasurer" | "marshal" | "mayor";
export interface ChairTerm { holder: string; from: number; until: number }
export interface Election { candidates: string[]; votes: Record<string, string>; at: number }
export interface Bond { id: number; who: string; amount: number; repay: number; due: number }
export interface BondIssue { rate: number; due: number; left: number; by: string }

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
  stock: Record<string, Partial<Record<Good, number>>>;
  purse: Record<string, number>;
  /** Conservation ledger: external credits in (src) and out (sink), crates in and out by tag. */
  ledger: { src: Record<string, number>; sink: Record<string, number>; gSrc: Record<string, number>; gSink: Record<string, number> };
  /** Counts for this fortnight's chair holders. */
  fort: { shares: Record<string, number>; fullLoad: Record<string, number>; wins: Record<string, number>; placed: Record<string, number> };
  /** Totals for the whole town's history, for the street and the roll. */
  totals: { placed: Record<string, number>; stars: Record<string, number>; loaded: Record<string, number> };
  /** The player placed a crate this week / last week (for the Baths). */
  placedWeek: number;
  /** Week the Marshal last posted a bounty. */
  bountyWeek: number;
  house: { rooms: string[] };
  memorial: { name: string; fight: string; shift: number }[];
  minutes: { shift: number; text: string }[];
  dividends: { shift: number; scheme: string; total: number; yours: number }[];
  demoDone?: boolean;
  /** The monument: open once the wall is finished. Any crate adds to it; a course is T.course crates. */
  /** The shift each article on the mantelpiece was first seen at home, by article id. */
  arrived?: Record<string, number>;
  /** The last meeting as the Clerk's book has it: one line an item. */
  lastMeeting?: { shift: number; lines: string[] };
  monument?: Monument;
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
  { key: "tramShed", name: "Tram Shed", width: 6, terrace: 0, bay: 0, mix: [F, ["plate", "windings"], ["cells", "windings", "coolant"]], takings: 300, roof: "saw", tone: "brick",
    effect: "Fares from the gate. A charted hall in the home district costs a fifth less charge." },
  { key: "marketHall", name: "Market Hall", width: 6, terrace: 0, bay: 6, mix: [F, ["plate", "toolsteel"], ["lenses", "coolant"]], takings: 360, roof: "gable", tone: "stone",
    effect: "Stalls let on Saturdays. Takings paid weekly to holders." },
  { key: "terrace", name: "Terrace of four houses", width: 4, terrace: 0, bay: 12, mix: [F, ["plate", "windings"], ["coolant", "lenses"]], takings: 240, roof: "chimneys", tone: "brick",
    effect: "Four houses let to Company hands. Rents paid weekly to holders." },
  { key: "railwayHalt", name: "Railway Halt", width: 4, terrace: 0, bay: 16, mix: [F, ["plate", "toolsteel"], ["cells", "windings"]], takings: 120, roof: "flat", tone: "timber",
    effect: "A second export order leaves on Tuesdays." },
  { key: "gasHolder", name: "Gas Holder", width: 4, terrace: 0, bay: 20, mix: [F, ["plate", "toolsteel"], ["coolant", "cells"]], takings: 160, roof: "tank", tone: "iron",
    effect: "Gas in the mains. A scheme's fit-out row needs about a sixth fewer crates." },
  // Middle terrace
  { key: "baths", name: "Baths", width: 5, terrace: 1, bay: 0, mix: [F, ["plate", "windings"], ["coolant", "lenses"]], takings: 200, roof: "lantern", tone: "stone",
    effect: "The roll is read at the Baths each Monday: every crate placed on the wall last week, by name." },
  { key: "schoolhouse", name: "School", width: 5, terrace: 1, bay: 5, mix: [F, ["windings", "plate"], ["lenses", "cells"]], takings: 0, roof: "gable", tone: "brick",
    effect: "A ticket holder may sit beside a newcomer's practical once a week." },
  { key: "lampRoom", name: "Lamp Room annexe", width: 3, terrace: 1, bay: 10, mix: [F, ["plate", "windings"], ["lenses", "cells"]], takings: 0, roof: "lantern", tone: "brick",
    effect: "Every lamp sees one spot farther, in the Deep and in the Offices." },
  { key: "memorial", name: "Memorial", width: 2, terrace: 1, bay: 13, mix: [["grit", "toolsteel"], ["plate", "toolsteel"], ["lenses", "plate"]], takings: 0, roof: "spire", tone: "stone",
    effect: "Once the memorial is founded, every machine wrecked in a hearing is cut into the stone." },
  { key: "clockTower", name: "Clock Tower", width: 3, terrace: 1, bay: 15, mix: [F, ["plate", "toolsteel"], ["lenses", "windings"]], takings: 0, roof: "clock", tone: "stone",
    effect: "Meetings start on time. A charter's fee is a tenth lower." },
  { key: "readingRoom", name: "Reading Room", width: 3, terrace: 1, bay: 18, mix: [F, ["plate", "windings"], ["lenses", "coolant"]], takings: 60, roof: "gable", tone: "timber",
    effect: "The Clerk posts next week's rates early, on Sunday." },
  { key: "weighbridge", name: "Weighbridge", width: 3, terrace: 1, bay: 21, mix: [F, ["toolsteel", "plate"], ["windings", "cells"]], takings: 80, roof: "flat", tone: "iron",
    effect: "Every wagon weighed. A full train pays 1.35 times the best bin on the schedule, not 1.25." },
  // Upper terrace
  { key: "ropeWalk", name: "Rope Walk", width: 5, terrace: 2, bay: 0, mix: [F, ["windings", "plate"], ["windings", "coolant"]], takings: 100, roof: "flat", tone: "timber",
    effect: "New rope for the cage. It starts two levels lower." },
  { key: "windingHouse", name: "Winding House", width: 4, terrace: 2, bay: 5, mix: [F, ["plate", "toolsteel"], ["windings", "cells"]], takings: 0, roof: "gable", tone: "brick",
    effect: "Opens the first floor of the Offices." },
  { key: "pumpHouse", name: "Pump House", width: 4, terrace: 2, bay: 9, mix: [F, ["plate", "toolsteel"], ["coolant", "cells"]], takings: 0, roof: "chimneys", tone: "brick",
    effect: "Takes a notch off every tide in the Wet Levels." },
  { key: "fireStation", name: "Fire Station", width: 4, terrace: 2, bay: 13, mix: [F, ["plate", "windings"], ["coolant", "toolsteel"]], takings: 0, roof: "clock", tone: "brick",
    effect: "A fire at a line is put out before it spreads." },
  { key: "signalBox", name: "Signal Box", width: 2, terrace: 2, bay: 17, mix: [F, ["toolsteel", "windings"], ["lenses", "windings"]], takings: 0, roof: "gable", tone: "timber",
    effect: "The Despatch Office posts the export order on Sunday night, a day early." },
  { key: "bandstand", name: "Bandstand", width: 2, terrace: 2, bay: 19, mix: [F, ["toolsteel", "plate"], ["windings", "lenses"]], takings: 40, roof: "arch", tone: "iron",
    effect: "Saturday's bout in public. The Marshal's bounty is half as much again." },
  { key: "footbridge", name: "Footbridge", width: 3, terrace: 2, bay: 21, mix: [F, ["toolsteel", "plate"], ["windings", "coolant"]], takings: 0, roof: "arch", tone: "iron",
    effect: "Stands between two streets. On later schemes a bond earns two shares each, not one." },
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
  clerk: "Picks the next scheme from three drawn. Goes to whoever holds most shares in the scheme just topped out, the sitting Clerk excepted.",
  treasurer: "Opens Monday's bond issue and commissions crates from the chest. Goes to whoever loaded most onto full trains this fortnight.",
  marshal: "Posts a bounty from the chest on a stray at the lines each Monday. Goes to whoever won most hearings this fortnight.",
  mayor: "Elected by the streets for four weeks. Picks one benefit from the prize list.",
};

export interface PrizeDef { key: string; name: string; does: string }
export const PRIZES: PrizeDef[] = [
  { key: "wallMoney", name: "Wall money", does: "The chest pays 20 cr for every crate placed on the wall." },
  { key: "trainBonus", name: "Full-train bonus", does: "The chest adds 30 cr a crate to every loader when the train leaves full." },
  { key: "lampsLit", name: "Lamps lit", does: "Every lamp sees one spot farther, in the Deep and the Offices." },
  { key: "fares", name: "Fares cut", does: "A charted hall in the home district costs a tenth less charge." },
  { key: "bondsHigh", name: "Dear money", does: "Bonds issued in the Mayor's term pay 12 in the hundred." },
  { key: "dividendDay", name: "Dividend day", does: "The chest adds a tenth to every dividend." },
];
export const PRIZE_BY_KEY = Object.fromEntries(PRIZES.map((p) => [p.key, p])) as Record<string, PrizeDef>;

export interface RoomDef { key: string; name: string; goods: Partial<Record<Good, number>>; credits: number; gives: string }
export const ROOMS: RoomDef[] = [
  { key: "kitchen", name: "Back kitchen", goods: { coolant: 6, plate: 4 }, credits: 600, gives: "A range and a dresser. What you bring home has a second room to stand in, where anyone who knocks can see it." },
  { key: "attic", name: "Attic", goods: { plate: 8, windings: 6 }, credits: 800, gives: "Boarded and shelved. Your store holds twenty more crates." },
  { key: "shed", name: "Shed", goods: { toolsteel: 4, plate: 4 }, credits: 600, gives: "Your machine stands at the shed door where the street can see it." },
];

/**
 * By-laws. One is adopted in the first week of each era, by a vote of the streets, from three the seed draws, and holds
 * until the Audit. Each changes a rule of the town's own competition and leaves private property alone.
 */
export interface BylawDef { key: string; name: string; does: string; likes: Partial<Record<string, number>> }
export const BYLAWS: BylawDef[] = [
  { key: "quarterDown", name: "Quarter down", does: "A quarter of the last scheme's builders strike the Clerk's choice, where a third did.", likes: { builder: 1, keeper: 2, punter: 1 } },
  { key: "sidingsTithe", name: "The sidings tithe", does: "A twentieth of what a full train pays its loaders goes to the chest.", likes: { clerk: 2, builder: 1 } },
  { key: "terraceTurn", name: "Terrace by turn", does: "The Clerk may not name a scheme on the terrace of the one just topped out while the draw holds one on another.", likes: { builder: 2, delver: 1 } },
  { key: "workingShares", name: "Working shares", does: "A dividend is paid only to holders who placed a crate on the wall in the last two weeks. The rest stays in the chest.", likes: { builder: 3, hauler: -1, clerk: -1 } },
  { key: "carefulChest", name: "A careful chest", does: "The Treasurer commissions no more than six crates a week, and buys no town works.", likes: { clerk: 2, hauler: 1 } },
  { key: "haulsPosted", name: "Hauls posted", does: "When a train leaves, what each street loaded on it is posted with it.", likes: { hauler: 2, punter: 1 } },
];
export const BYLAW_BY_KEY = Object.fromEntries(BYLAWS.map((b) => [b.key, b])) as Record<string, BylawDef>;

/** Town works the chest can buy: once each, bought by the Treasurer for up to half the balance, standing for good. */
export interface WorkDef { key: string; name: string; price: number; does: string }
export const WORKS: WorkDef[] = [
  { key: "bench", name: "The bench in the square", price: 1200, does: "Every hearing won is carved on it with the fight, and the carving stays." },
  { key: "lamps", name: "Street lamps", price: 1600, does: "A lamp at every fourth door on all five streets, lit from the 22.00 whistle." },
  { key: "boxes", name: "Window boxes", price: 900, does: "A box of geraniums under the front window of every house in the town." },
  { key: "fountain", name: "A drinking fountain", price: 700, does: "Cast iron, at the end of every street, with the town's name on the bowl." },
];
export const WORK_BY_KEY = Object.fromEntries(WORKS.map((w) => [w.key, w])) as Record<string, WorkDef>;

/** The gate price the train pays on, when the trade system posts none. */
export const GATE: Record<Good, number> = { grit: 18, coolant: 20, plate: 28, windings: 30, cells: 32, lenses: 38, toolsteel: 42 };
/** What each street's residents mostly bring in (by street index). */
export const STREET_GOODS: Good[][] = [
  ["plate", "grit", "coolant"], ["windings", "cells", "grit"], ["plate", "windings", "lenses"], ["grit", "coolant", "toolsteel"], ["cells", "plate", "windings"],
];
export const STREET_COLOURS = ["#f0b63a", "#7fd4a0", "#e2694f", "#7fb0e6", "#d6c9a6"];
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
  bondUnit: 500,
  bondRate: 0.1,
  bondWeeks: 2,
  bondIssue: 4000,
  commissionMax: 12,
  bounty: 400,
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
