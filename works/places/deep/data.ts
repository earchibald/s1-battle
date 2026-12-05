/**
 * The Deep: fixed data. Horizons, the cast below, old hands, the mains as the pit top shows them, and the kit list.
 * No DOM and no state in here.
 */
import type { Kind } from "../../engine/api";
import type { Good, Grade, KitPiece } from "../../core/types";
import type { MainId } from "../../core/keys";

export interface Horizon {
  n: number;
  name: string;
  levels: [number, number, number];
  opensWeek: number;
  ground: string;
  rule: string;
  /** What a face's floor is called here (passed to the face). */
  floor: "aisle" | "gallery" | "apron" | "stall";
  goods: Good[];
  cache: string;
  faces: string[];
  passages: string[];
  /** The one-line form of the rule, for a level's head line. */
  short: string;
  /** The level's named cache: the fullest on the level, with a piece of kit and an article for the mantelpiece. "" in the Old Stores. */
  named: string;
  /** The article each level's named cache holds, top level first, and what the mantelpiece reckons it at. */
  articles: [string, string, string] | null;
  articleWorth: number;
}
export const HORIZONS: Horizon[] = [
  {
    n: 1, name: "The Old Stores", levels: [1, 2, 3], opensWeek: 1, ground: "Racking, crates, dust, dead conveyors",
    rule: "Caches are plentiful here and follow the stores conveyor.",
    floor: "aisle", goods: ["lenses", "toolsteel", "grit"], cache: "bonded store",
    faces: ["racking aisle", "packing bay", "crate stack", "goods-in bay"], passages: ["dead conveyor", "gangway", "sorting floor", "lamp passage"],
    short: "caches follow the stores conveyor", named: "", articles: null, articleWorth: 0,
  },
  {
    n: 2, name: "The Wet Levels", levels: [4, 5, 6], opensWeek: 3, ground: "Flooded galleries on a tide table, pumps, cable runs",
    rule: "The water decides the road. At low tide the low galleries are open: a cut round a face, and the sump store, the fullest cache on the level. With the tide in they are under water, unless you work the sluice at the shaft foot or the inset. That drains them and puts the water on the refuge roads instead.",
    floor: "gallery", goods: ["coolant", "cells", "windings"], cache: "sump store",
    faces: ["pump gallery", "cable run", "sluice chamber", "culvert"], passages: ["duckboards", "wet heading", "cable tunnel", "tide gate"],
    short: "the water decides the road", named: "sump store", articles: ["Brass float, sump gauge", "Sluice key, stamped W.L. 5", "Pump house tide table"], articleWorth: 40,
  },
  {
    n: 3, name: "The Hot End", levels: [7, 8, 9], opensWeek: 5, ground: "Furnace floors, slag channels, ash",
    rule: "The floor wears the machine. Hot plate takes condition each time it is crossed, double if the chamber before it was hot too, and a face on hot plate pays half as much again. The damper wheel at the shaft foot and the inset moves the heat to the other set of plates.",
    floor: "apron", goods: ["plate", "toolsteel", "grit"], cache: "tool crib",
    faces: ["furnace apron", "charging floor", "slag channel", "casting bay"], passages: ["ash road", "flue walk", "cinder bank", "tuyere passage"],
    short: "the floor wears the machine", named: "the Master's crib", articles: ["Furnace peep glass", "Tapping bar, cut short", "Damper chain, one link"], articleWorth: 80,
  },
  {
    n: 4, name: "The Old Workings", levels: [10, 11, 12], opensWeek: 6, ground: "Mine galleries in rock, timbered roof, no lighting",
    rule: "No plan and no lighting. The chart shows only what this descent has seen, the lamp reaches one chamber less, and nothing is heard beyond the next doorway. Every dead end holds a tally tin. Once on a level the props may be knocked out at an ordinary face: the cab goes past unfought and unpaid, and the road is shut behind it.",
    floor: "stall", goods: ["windings", "lenses", "cells"], cache: "powder magazine",
    faces: ["stall", "heading", "crosscut", "old face"], passages: ["timbered road", "drift", "airway", "manhole"],
    short: "no plan and no lighting", named: "No. 4 magazine", articles: ["Tallow lamp, unlit", "Miner's tally, No. 4 Seam", "Shot-firer's ticket"], articleWorth: 160,
  },
];
export const LEVELS = 12;
export function horizonOf(level: number): Horizon { return HORIZONS[Math.max(0, Math.min(3, Math.ceil(level / 3) - 1))]!; }

/** Posted class of a level's ordinary inhabitants, as an index into A..I. */
export const LEVEL_CLASS = [0, 0, 0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7];

export interface CastMember { level: number; horizon: number; name: string; title: string; kind: Kind; post: string; line: string; lamp: string }
/** Pit officials: one each on levels 3, 6 and 9, in an office off the road. Two classes over the level. */
export const OFFICIALS: CastMember[] = [
  { level: 3, horizon: 1, name: "THE DEPUTY", title: "Deputy", kind: "hammer", post: "the Deputy's office", lamp: "Deputy's lamp",
    line: "Inspects the racking twice a shift and has found it wanting since 1958." },
  { level: 6, horizon: 2, name: "THE OVERMAN", title: "Overman", kind: "ram", post: "the Overman's cabin", lamp: "Overman's lamp",
    line: "Holds the high ground and dislikes noise. Reports are to be made in writing." },
  { level: 9, horizon: 3, name: "THE ONSETTER", title: "Onsetter", kind: "flipper", post: "the Onsetter's box", lamp: "Onsetter's lamp",
    line: "Rings three for riding. Nothing has ridden since the notice went up, and he rings three." },
];
/** A boss at the bottom of each horizon, holding the main's house. Three classes over the level. */
export const BOSSES: CastMember[] = [
  { level: 3, horizon: 1, name: "THE STOREKEEPER", title: "Storekeeper", kind: "grabber", post: "the issue counter", lamp: "",
    line: "Issues nothing without a chit. The chits are kept behind the counter." },
  { level: 6, horizon: 2, name: "THE PUMPMAN", title: "Pumpman", kind: "saw", post: "the pump house floor", lamp: "",
    line: "Keeps the tide table to the minute and the gallery to himself." },
  { level: 9, horizon: 3, name: "THE FURNACE MASTER", title: "Furnace Master", kind: "torch", post: "the furnace stage", lamp: "",
    line: "Has not let the fire out in thirty years and has no instruction to." },
  { level: 12, horizon: 4, name: "PLANT ITEM 4/S", title: "unlisted plant", kind: "spinner", post: "the seam shutter road", lamp: "",
    line: "Not on the establishment. Stores deny issuing it. It answers the shutter bell." },
];
export function officialOn(level: number): CastMember | undefined { return OFFICIALS.find((o) => o.level === level); }
export function bossOn(level: number): CastMember | undefined { return BOSSES.find((o) => o.level === level); }

/** Names for strays with a history (the Company's register of unreturned units). */
export const STRAY_NAMES = ["LAST ORDERS", "LUMP HAMMER", "BUMP STOP", "WHITWORTH", "CLINKER", "SLACK WIRE", "TEA BREAK", "BRASS NECK", "WORK TO RULE", "COLD CHISEL"];

export interface MainView { id: MainId; level: number; name: string; house: string; settings: [string, string]; label: Record<string, string>; below: Record<string, string>; above: Record<string, string> }
/** The mains as the pit top shows them. Setting ids are the ones the State of the Works uses; index 0 is the Company's. */
export const MAINS: MainView[] = [
  { id: "conveyor", level: 3, name: "The stores conveyor", house: "the conveyor house", settings: ["lines", "gate"],
    label: { lines: "to the lines", gate: "to the gate", split: "split at the sorting floor" },
    below: { lines: "Caches in the Old Stores are full.", gate: "Caches in the Old Stores are thin.", split: "Caches in the Old Stores are thin." },
    above: { lines: "Company lines make double.", gate: "Company lines make half. A Stores hatch opens in town." } },
  { id: "pumps", level: 6, name: "The pumps", house: "the pump house", settings: ["wells", "levels"],
    label: { wells: "on the wells", levels: "on the levels", sump: "on the basement sump" },
    below: { wells: "The Wet Levels keep their full tide table.", levels: "Low tide all week on Levels 4 to 6.", sump: "The Wet Levels keep their full tide table." },
    above: { wells: "The brine wells make double.", levels: "The wells make half. The basement of the Offices is dry." } },
  { id: "dampers", level: 9, name: "The dampers", house: "the damper house", settings: ["lines", "town"],
    label: { lines: "on the lines", town: "on the town", banked: "banked" },
    below: { lines: "The Hot End is at full heat.", town: "Lamps see one spot farther. Hot plate takes half as much.", banked: "The Hot End is at full heat." },
    above: { lines: "Glass and steel lines make full output.", town: "Glass and steel lines make two thirds. Gas in the town's mains." } },
  { id: "shutters", level: 12, name: "The shutters on No. 4 Seam", house: "the shutter house", settings: ["shut", "open"],
    label: { shut: "shut", open: "open", ajar: "ajar" },
    below: { shut: "Inhabitants stand at their posted class.", open: "Every inhabitant stands a class higher. Every stray walks.", ajar: "Every stray walks." },
    above: { shut: "No stray walks unless woken.", open: "Every line makes a quarter more." } },
];
export function mainOn(level: number): MainView | undefined { return MAINS.find((m) => m.level === level); }

export interface OldHand {
  id: string; name: string; level: number; cabin: string; hatch: string;
  /** carry: fetch from the store chamber to the hatch. light: burn a fusee at the store chamber, then report. read: read what stands at the store chamber, then report. tally: bring a count. */
  kind: "carry" | "light" | "tally" | "read";
  store?: string; load?: string;
  /** The store chamber stands in a low gallery: under water except at low tide or with the sluice worked. */
  wet?: boolean;
  job: string; pays: string; brass: number; wound: Good;
}
export const OLD_HANDS: OldHand[] = [
  { id: "signwriter", name: "THE SIGNWRITER", level: 1, cabin: "the paint store", hatch: "The paint shop", kind: "light", store: "the unpainted board",
    job: "Light the unpainted board with a fusee so that it can be read, and report to the hatch",
    pays: "3 brass. The road on Level 1 carries your name on the plan and in the Register", brass: 3, wound: "coolant" },
  { id: "lampman", name: "LAMPMAN No. 3", level: 2, cabin: "the lamp cabin", hatch: "The lamp room", kind: "carry", store: "the glass racking", load: "six lamp glasses",
    job: "Six lamp glasses from the racking to the lamp cabin, unbroken",
    pays: "4 brass. Every lamp sees one spot farther for a week, below and in the Offices", brass: 4, wound: "lenses" },
  { id: "tallyclerk", name: "TALLY CLERK", level: 4, cabin: "the time office", hatch: "The Register's desk", kind: "tally",
    job: "Three faces won in one descent, and the tally brought to the time office",
    pays: "5 brass. A page of your own at the Register's desk, and your best tally entered", brass: 5, wound: "plate" },
  { id: "checkweigher", name: "CHECKWEIGHER", level: 5, cabin: "the weighbridge", hatch: "The weigh office", kind: "tally",
    job: "Cross the weighbridge at its exact weight",
    pays: "5 brass. Salvage is weighed true for a week: a tenth more at the pit top", brass: 5, wound: "grit" },
  { id: "gaugeman", name: "THE GAUGEMAN", level: 6, cabin: "the gauge house", hatch: "The tide office", kind: "read", store: "the low gauge", wet: true,
    job: "Read the low gauge, which stands in a low gallery, and bring the reading to the gauge house",
    pays: "6 brass. The tide table is corrected for a week: low water one shift more in three on Levels 4 to 6", brass: 6, wound: "coolant" },
  { id: "urn", name: "THE URN", level: 8, cabin: "the canteen", hatch: "The pit-top canteen", kind: "carry", store: "the coke bunker", load: "a hold of coke",
    job: "A hold of coke from the bunker to the canteen",
    pays: "6 brass. The winder's check costs 3 charge less for a week", brass: 6, wound: "cells" },
  { id: "dialler", name: "THE DIALLER", level: 10, cabin: "the dialling office", hatch: "The survey office", kind: "carry", store: "the back sight", load: "the miner's dial",
    job: "The miner's dial from the back sight to the dialling office. Neither is on any plan",
    pays: "7 brass. The survey office keeps a plan of the Old Workings for a week: what a descent charts there stays charted", brass: 7, wound: "lenses" },
];

/** Kit. `data` carries what the rules read; `rule` is what the locker prints. */
export interface KitDef { key: string; name: string; place: KitPiece["place"]; grade: Grade; registered?: boolean; rule: string; data: Record<string, number | string>; /** Drops from faces and caches. */ drops?: boolean; /** Price in brass at the Stores hatch, and the horizon stamp it needs. */ stores?: [number, number]; boss?: number }
export const KIT: KitDef[] = [
  { key: "stores-lamp", name: "Stores lamp", place: "lamp", grade: "Stores issue", rule: "At a face, forecasts the lamped machine's coming beat.", data: { lamp: "stores" }, stores: [2, 0] },
  { key: "bullseye", name: "Bull's-eye lamp", place: "lamp", grade: "Stores issue", rule: "On the plan, shows what is in every chamber next to yours.", data: { lamp: "stores", reach: 1 }, drops: true, stores: [4, 1] },
  { key: "deputy-lamp", name: "Deputy's lamp", place: "lamp", grade: "Works-modified", rule: "At a face, adds the floor's timer on your own machine. Needs a steady hand: one cell fewer.", data: { lamp: "deputy", cells: -1 }, drops: true },
  { key: "arc-flood", name: "Arc floodlamp", place: "lamp", grade: "Pattern-shop", rule: "Deputy's grade, and lights two chambers ahead on the plan. Heavy on the cells: four fewer.", data: { lamp: "deputy", reach: 2, cells: -4 }, drops: true },
  { key: "tell-tale", name: "Overman's tell-tale", place: "lamp", grade: "Presentation", registered: true, rule: "At a face, shows what one call of your choosing would do. One spot farther on the plan.", data: { lamp: "presentation", reach: 1 }, boss: 2 },

  { key: "pea-whistle", name: "Pea whistle", place: "line", grade: "Stores issue", rule: "Carries calls to your own machine.", data: {}, stores: [2, 0] },
  { key: "signal-bell", name: "Signal bell", place: "line", grade: "Works-modified", rule: "You may withdraw from any face, named or not. The machine keeps the wear.", data: { withdraw: 1 }, drops: true },
  { key: "banksman-cable", name: "Banksman's cable", place: "line", grade: "Pattern-shop", rule: "Once a descent, hauls a beaten machine back just short of wrecked. The descent ends there and you ride up with what you carry.", data: { cable: 1 }, drops: true },

  { key: "weld-gun", name: "Weld gun", place: "tool", grade: "Stores issue", rule: "Two charges. A charge mends 12% on the plan, or is spent at a face, or cuts a locked cache.", data: { weld: 2 }, drops: true, stores: [3, 0] },
  { key: "fusee", name: "Fusee", place: "tool", grade: "Stores issue", rule: "Two. Stalls a machine at a face, or gets you past an ordinary face unfought and unpaid.", data: { fusee: 2 }, drops: true, stores: [3, 0] },
  { key: "grit-box", name: "Grit box", place: "tool", grade: "Stores issue", rule: "Your machine keeps its feet: no wear from hot plate on the plan.", data: { grit: 1 }, drops: true, stores: [4, 2] },
  { key: "welders-bottle", name: "Welder's bottle", place: "tool", grade: "Works-modified", rule: "Three charges. The bottle rides in the cab: two cells fewer.", data: { weld: 3, cells: -2 }, drops: true },
  { key: "fusee-tin", name: "Fusee tin", place: "tool", grade: "Works-modified", rule: "Three fusees in a damp-proof tin. Two cells fewer.", data: { fusee: 3, cells: -2 }, drops: true },
  { key: "boiler-patcher", name: "Boiler patcher", place: "tool", grade: "Pattern-shop", rule: "Once a descent, mends 35% on the plan. The machine stands still for it: two cells.", data: { patcher: 1 }, drops: true },
  { key: "shot-battery", name: "Shot-firer's battery", place: "tool", grade: "Pattern-shop", rule: "Once a descent, brings the roof down on an ordinary face. Half salvage, no brass, no fight.", data: { shot: 1 }, drops: true },
  { key: "pass-key", name: "Works pass-key", place: "tool", grade: "Stores issue", registered: true, rule: "Opens one locked cache, then goes back to the Company.", data: { passkey: 1 } },

  { key: "tally-tin", name: "Tally tin", place: "pocket", grade: "Stores issue", rule: "If the machine is wrecked, the brass you carried comes up anyway.", data: { keepBrass: 1 }, drops: true, stores: [4, 1] },
  { key: "canary", name: "Canary cage", place: "pocket", grade: "Works-modified", rule: "On arriving at a level, marks its worst face on the plan.", data: { canary: 1 }, drops: true },
  { key: "report-book", name: "Deputy's report book", place: "pocket", grade: "Works-modified", rule: "Shows the class plate of every face on a level, charted or not.", data: { plates: 1 }, drops: true },
  { key: "spare-cells", name: "Spare cells", place: "pocket", grade: "Pattern-shop", rule: "Six more cells. The cab rides heavy: the winder's check costs 2 charge more.", data: { cells: 6, check: 2 }, drops: true },
  { key: "no-entry", name: "No-Entry board", place: "pocket", grade: "Presentation", registered: true, rule: "Once a descent, post one face off limits. Its inhabitants stay out and pay nothing. Not at a post that holds a main.", data: { noentry: 1 }, boss: 1 },
  { key: "fob-watch", name: "Chairman's fob watch", place: "pocket", grade: "Presentation", registered: true, rule: "Once a descent, holds the cab's clock: six cells back.", data: { watch: 1 }, boss: 3 },
  { key: "seam-sample", name: "Sample, No. 4 Seam", place: "pocket", grade: "Presentation", registered: true, rule: "Weld charges mend double on the plan. Reported to Stores as a fault.", data: { mend2: 1 }, boss: 4 },
];
export const KIT_BY_KEY: Record<string, KitDef> = Object.fromEntries(KIT.map((k) => [k.key, k]));
export const PLACES: { place: KitPiece["place"]; label: string; holds: number }[] = [
  { place: "lamp", label: "Lamp", holds: 1 }, { place: "line", label: "Line", holds: 1 }, { place: "tool", label: "Tool", holds: 3 }, { place: "pocket", label: "Pocket", holds: 2 },
];
export const GRADES: Grade[] = ["Stores issue", "Works-modified", "Pattern-shop", "Presentation"];
export const BREAK_BRASS: Record<Grade, number> = { "Stores issue": 1, "Works-modified": 3, "Pattern-shop": 6, Presentation: 10 };
/** Grade weights for a drop, by horizon: Stores issue, Works-modified, Pattern-shop. */
export const DROP_WEIGHTS: [number, number, number][] = [[80, 20, 0], [50, 40, 10], [30, 45, 25], [15, 40, 45]];
export const LOCKER_HOLDS = 24;

/** What an unvisited chamber gives away through the doorway. */
export const TELLS: Record<string, string> = {
  face: "score marks", boss: "score marks, a counter bell", office: "boot polish", cache: "dust", refuge: "a chalk arrow", inset: "cable hum",
  shaft: "a draught", gate: "cold air", hatch: "a lit hatch", store: "dust, a tarpaulin", main: "a hum in the floor", passage: "quiet", foot: "a draught",
};

/** Sizes of things. All guesses, tuned by scripts/works-deep-check.ts. */
export const TUNE = {
  check: 8,            // charge for the winder's check
  ridePerLevel: 1,     // charge for each level the cage rides below Level 1
  shaft: 4,            // charge to walk down a shaft to the next level
  cells: 18,           // moves a cab makes on a descent
  wear: 0.4,           // share of the condition lost at a face that stays lost for the descent
  unfit: 0.15,         // below this a machine is not sent to a face
  weldMend: 0.12,
  refugeMend: 0.35,
  patcherMend: 0.35,
  hotPlate: 0.06,
  salvageBase: 235, salvagePerLevel: 10,
  // The fixed sums (an official's desk 120, a post 200, a stray's plate 60) times this, at the level's depthPay: each
  // stays above what an ordinary unit on its level pays.
  sumScale: 2.5,
  // Salvage multiplied by horizon: what a face, an official, a post or a stray pays below the Old Stores. Set against the
  // face as the screen fights it (the Company's condition by class) with the rule-of-thumb operator, wrecks and all and
  // brass at its worth: about the rest of the works' rate a charge from Level 2 (trade 22 to 32), a little less on
  // Level 1, more with each horizon. A machine sent alone wins about a face in three and is mostly wrecked.
  depthPay: [1, 1.15, 1.28, 1.3],
  cacheScrap: 30,      // credits of scrap in a cache for each horizon down, the Old Stores' included (a named cache holds double)
  hotFace: 1.5,        // a face won on hot plate pays this much more salvage
  plantCell: 1,        // cells to work the sluice or turn the damper wheel
  namedHold: 1.5,      // a named cache holds this many times an ordinary one's crates, and double the scrap
  deskGrade: [1, 2, 2, 2], // the least grade of the piece in a pit official's desk, by horizon: Works-modified in the Old Stores, Pattern-shop below
  crateWorth: 12,      // credits a crate is reckoned at when the check script values a take
  brassWorth: 15,
  // The visit (visit.md): what the Company pays out falls to a tenth, and brass stands. Salvage, a desk's or a post's
  // sum, a stray's plate and bounty, and a cache's scrap are all taken at this share of the sums above.
  companyPays: 0.1,
  checkCr: 40,         // credits for the winder's check, on top of the charge for the ride; a free cage waives both
};
