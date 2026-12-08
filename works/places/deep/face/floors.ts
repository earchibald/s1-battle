/**
 * The floors a face is fought on, the posts that are fought as set pieces, and what the Company's ground is worth to its
 * units. Tables only: no code from ./rules.ts is run here, and nothing touches the DOM.
 *
 * The chamber is the arena's and cannot be rebuilt, so a floor is made by racking part of it off. The open ground is
 * one rectangle, which keeps a straight run between any two machines clear, and the machines are kept inside it by
 * ./rules.ts after every tick. What differs from floor to floor is the ground, where the machines stand at the bell,
 * the plant in reach and how often it works, and where "to me" brings the machine.
 */
import type { PlantKey, RefugeKey } from "./rules";

export type Spot = { x: number; y: number };
export interface Ground { x0: number; x1: number; y0: number; y1: number }
export interface FloorRefuge {
  plant: PlantKey[];
  /** Where "to me" brings the machine. */
  spot: Spot;
  /** That place in words, for the call's button: "to the west end". */
  toMe: string;
}
export type FloorKey = "aisle" | "bench" | "trap" | "switch";
export interface FloorDef {
  name: string;
  /** What the floor is, in one or two sentences, for the operator. */
  ask: string;
  /** The open ground. Null: the whole chamber. */
  ground: Ground | null;
  /** The refuges that look onto it. One only: there is no choice before the bell. */
  refuges: Partial<Record<RefugeKey, FloorRefuge>>;
  /** Times an item of plant can be worked in a fight. One when left out. */
  charges: Partial<Record<PlantKey, number>>;
  /** Where the machines stand at the bell: the player's, a neighbour's beside it, the units. Left out: the chamber's own marks. */
  starts?: { own: Spot; mate: Spot; units: Spot[] };
  /**
   * The floor itself is live. In beat `from` and every `every`th beat after it, `at` seconds in, it discharges once and
   * stalls for `stall` seconds every machine that is driving faster than `still` metres a second. A machine standing
   * still is passed over.
   */
  live?: { from: number; every: number; at: number; stall: number; still: number };
  /**
   * A cutter raised by a lever takes the first machine onto its slot and holds it there until the beat is over, cutting
   * this share of that machine's full condition a second. It touches nothing else that beat.
   */
  holds?: number;
  /** The Company's condition on this floor, on top of its class's. */
  edge: number;
}

export const FLOORS: Record<FloorKey, FloorDef> = {
  aisle: {
    name: "open floor",
    ask: "The whole chamber. Each item of plant works once, and each refuge reaches its own.",
    ground: null,
    refuges: {
      A: { plant: ["burners", "cutw", "cute"], spot: { x: 0, y: -7.6 }, toMe: "under the refuge" },
      B: { plant: ["pit", "kick", "plates"], spot: { x: 0, y: 4.0 }, toMe: "under the refuge" },
    },
    charges: {},
    edge: 0.9,
  },
  bench: {
    name: "saw bench",
    ask: "A gallery six metres wide with a cutter across it at each third. A machine cannot pass from one bay to the next without crossing a slot. Each cutter can be raised three times. Raised, it takes the first machine onto its slot, holds it until the beat is over and cuts 4 in 100 of its condition a second.",
    ground: { x0: -10, x1: 10, y0: -3.2, y1: 3.2 },
    holds: 0.04,
    refuges: {
      A: { plant: ["cutw", "cute"], spot: { x: -8.3, y: 0 }, toMe: "to the west bay" },
      B: { plant: ["cutw", "cute"], spot: { x: 8.3, y: 0 }, toMe: "to the east bay" },
    },
    charges: { cutw: 3, cute: 3 },
    starts: { own: { x: -2.4, y: 0 }, mate: { x: -3.9, y: -2.1 }, units: [{ x: 8.2, y: 0 }, { x: 8.2, y: -1.9 }] },
    edge: 1.2,
  },
  trap: {
    name: "trapdoor road",
    ask: "A road seven metres wide that ends on the trapdoor, with the kick plate halfway along it. The pit lever works more than once, and the kick plate too: the count is on each lever. A unit that goes down pays nothing.",
    ground: { x0: -3.4, x1: 3.4, y0: -1.8, y1: 10 },
    refuges: {
      B: { plant: ["pit", "kick"], spot: { x: 0, y: -0.7 }, toMe: "to the foot of the road" },
    },
    charges: { pit: 3, kick: 2 },
    starts: { own: { x: 0, y: -0.7 }, mate: { x: -1.9, y: -0.7 }, units: [{ x: 0, y: 4.4 }, { x: 1.9, y: 4.4 }] },
    edge: 1.2,
  },
  switch: {
    name: "switch room",
    ask: "A room five metres by seven with a live floor and no levers. On every second beat, a second and a half in, the floor discharges and stalls for three seconds every machine that is driving. A machine standing still is passed over. Hold is the call for that beat.",
    ground: { x0: -10, x1: -4.5, y0: -10, y1: -3.2 },
    refuges: {
      A: { plant: [], spot: { x: -7.3, y: -8.4 }, toMe: "under the refuge window" },
    },
    charges: {},
    live: { from: 2, every: 2, at: 1.4, stall: 3, still: 0.8 },
    starts: { own: { x: -8.4, y: -8.2 }, mate: { x: -8.6, y: -5.4 }, units: [{ x: -5.8, y: -4.6 }, { x: -5.8, y: -8.4 }] },
    edge: 0.9,
  },
};

/** The floors in the order the seed deals them. */
const DEAL: FloorKey[] = ["bench", "aisle", "trap", "switch"];
/** The floor of an ordinary face: fixed by the level and the seed. Level 1 is all open floor, where the orders are taught. */
export function floorFor(level: number, seed: number): FloorKey {
  if (level <= 1) return "aisle";
  return DEAL[(Math.abs(Math.floor(seed)) + level) % DEAL.length]!;
}

/**
 * The condition a Company unit carries at a face, as a multiple of its build's, by class. Set so that the issue saw
 * against one unit of the level's class, with the rule-of-thumb operator, wins about two faces in three at every level
 * (scripts/works-face-check.ts prints the table; 60 fights a level gave 57 to 70 in 100 over the twelve levels). The low
 * classes drive badly enough that a machine left alone beats them at even condition, so they are plated up the most.
 * Each floor's own `edge` evens the floors out: the cutters and the trapdoor give an operator more than the open floor
 * and the switch room do.
 */
export const EDGE: Record<string, number> = { A: 4.4, B: 3.2, C: 3.2, D: 2.7, E: 1.8, F: 1.45, G: 1.3, H: 1.3, I: 1.15 };
/** Two units together are a much harder face than their classes say: each carries this share of what it would alone. */
export const EDGE_PAIR = 0.25;
/**
 * A neighbour's machine fighting beside the player's makes a face much easier than two machines' worth of the issue
 * saw would say. Against two, each unit carries this multiple of its condition (on top of the rest), so that a face with
 * a neighbour is easier than alone but not given away: scripts/works-face-check.ts measures it against the bands.
 */
export const EDGE_MATE = 1.4;
/**
 * The same against two units (each already at EDGE_PAIR). Two units share their blows between two machines and the
 * neighbour's makes much more of a pair than of one: at EDGE_MATE the rule of thumb won 89 in 100 and no orders 82
 * (Levels 4, 5, 6, 8, 9 at 60 fights a level). At this multiple: 81 and 47, in the bands a single unit is held to.
 */
export const EDGE_MATE_TWO = 2.05;

/* ------------------------------------------------------------------------------------------------------------------ */
/* Posts: the pit officials and the horizons' bosses, fought as set pieces                                             */
/* ------------------------------------------------------------------------------------------------------------------ */

export type PieceKey = "deputy" | "overman" | "onsetter" | "storekeeper" | "pumpman" | "furnace" | "item";
export interface PieceDef {
  /** Found in the unit's name, so a relief official fights as the official does. */
  match: string;
  rank: "official" | "boss";
  floor: FloorKey;
  /** Plant charges on this post's floor, where they differ from the floor's own. */
  charges?: Partial<Record<PlantKey, number>>;
  /** The second manner begins when the post's condition is down to this share, or at this beat, whichever is first. */
  half: number;
  byBeat: number;
  /** What is known of the first manner, and of the second. `%` is the post's name. */
  one: string;
  two: string;
  /** The notice in the beat report, a beat ahead of the change. */
  turn: string;
  /** The Company's condition for this post, on top of its class's. */
  edge: number;
}

export const PIECES: Record<PieceKey, PieceDef> = {
  deputy: {
    match: "DEPUTY", rank: "official", floor: "bench", half: 0.55, byBeat: 8, edge: 0.85,
    one: "% fights as posted until he rings for his inspection.",
    two: "The inspection: both cutters are up on every second beat, on his order. They cut him as they cut any machine.",
    turn: "% rings for his inspection. From the beat after next both cutters are up on every second beat, on his order.",
  },
  overman: {
    match: "OVERMAN", rank: "official", floor: "aisle", half: 0.55, byBeat: 8, edge: 1,
    one: "% holds the high ground at the north end and lets a machine come to him.",
    two: "He is off the high ground and charges on every beat. A ram in water is a slow ram.",
    turn: "% has had enough. From the beat after next he comes down off the high ground and charges on every beat.",
  },
  onsetter: {
    match: "ONSETTER", rank: "official", floor: "trap", half: 0.55, byBeat: 9, edge: 1.1,
    one: "% rings three on every third beat. On his ring the kick plate is live and throws the first machine onto it at the trapdoor.",
    two: "He rings on every second beat. On his ring the kick plate is live and the trapdoor stands open.",
    turn: "% changes the signal. From the beat after next he rings on every second beat, and on his ring the trapdoor stands open.",
  },
  storekeeper: {
    match: "STOREKEEPER", rank: "boss", floor: "aisle", half: 0.5, byBeat: 9, edge: 2.1,
    one: "Nothing is issued without a chit: the weld gun and the fusees stay in the cab.",
    two: "The kit is issued. What he grips he carries to the pit.",
    turn: "% is coming round the counter. From the beat after next the kit is yours again, and what he grips he carries to the pit.",
  },
  pumpman: {
    match: "PUMPMAN", rank: "boss", floor: "aisle", half: 0.5, byBeat: 9, edge: 0.7,
    one: "% keeps the tide: the water comes on four metres a beat, and it does not slow him.",
    two: "The sluice is open: sixteen metres of water whenever the pumps are off, and the pump lever holds two beats. The water does not slow him.",
    turn: "% goes to the sluice. From the beat after next the water stands at sixteen metres whenever the pumps are off, and the pump lever holds two beats.",
  },
  furnace: {
    match: "FURNACE MASTER", rank: "boss", floor: "aisle", half: 0.5, byBeat: 9, edge: 1.35,
    one: "% has the burners lit on every second beat. They do not burn him.",
    two: "The burners are lit on every beat. A beat he begins within three metres of them mends him 5 in 100.",
    turn: "% opens the dampers. From the beat after next the burners are lit on every beat, and he mends at the fire.",
  },
  item: {
    match: "PLANT ITEM", rank: "boss", floor: "trap", charges: { pit: 4, kick: 2 }, half: 0.5, byBeat: 5, edge: 2.3,
    one: "Stores hold no card for it: the lamp reads nothing of it.",
    two: "It answers the shutter bell: when the pit lever is thrown it makes for the trapdoor at once and stands on it until the following beat is over. The lamp reads nothing of it.",
    turn: "The shutter bell is wired in. From the beat after next % answers it: throw the pit lever and it makes for the trapdoor and stands on it until the following beat is over.",
  },
};

/** The post a unit of this name is, if it is one. */
export function pieceOf(name: string): PieceKey | null {
  const n = name.toUpperCase();
  for (const k of Object.keys(PIECES) as PieceKey[]) if (n.includes(PIECES[k].match)) return k;
  return null;
}
