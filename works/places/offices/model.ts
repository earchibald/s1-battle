/**
 * The Offices at night: the rules. DOM-free, plain JSON state.
 *
 * A port of the sixth paper model, scripts/works-models/offices6.py (rules for a player: OFFICES-RULES-6.md).
 * The numbers are the playtested ones: do not retune them here. What differs from the paper model is marked ADDED:
 *   - the generator takes a department (what is filed there) and two seeds, one for the layout (fixed for the era)
 *     and one for the night (rounds, drawers);
 *   - `memo`: a form stamped at the department head's desk (the book's Memos);
 *   - options a night can set from the wider game: rounds posted on the briefing sheet, how often machines run rough,
 *     a lamp bonus, a stocked shelf.
 * Python's random.Random is not reproduced, so a seed here does not give the paper model's department of the same seed;
 * the distributions are the same.
 */

export const COST = [0, 1, 3, 6, 10, 15];
export const CARD = 12, CLOCK_ADDS = 5, TUBE = 3, HANDS = 2, POCKETS = 2, SHELF = 4;
export const LIFTS = [0, 3];
export const LISTEN = 1, HORN_LISTEN = 2;
export const CH_IN = 6, CH_ROOM = 2, CH_AGAIN = 1;
/** What a charge earns hauling: the benchmark. */
export const HAUL = 25;
export const VALUE = 0.75;
export const WAGE = 0.7;
export const ROUGH = 1 / 3;
/**
 * ADDED (visit.md): the gatehouse hatch pays a tenth of a valuation, and a wage packet is drawn at a tenth of the figure on
 * its envelope. The rules play at valuation, as the paper model does; every figure a resident reads is what is paid (`paid`).
 */
export const HATCH = 0.1;
export const paid = (valuation: number): number => Math.round(valuation * HATCH);
/** A figure as the hatch pays it: "8 cr", or "under 1 cr" for what the hatch rounds to nothing. */
export const cr = (valuation: number): string => { const v = paid(valuation); return v ? `${v} cr` : "under 1 cr"; };
export const LAMP_ROUGH = 2, LAMP_FIRST = 3, LAMP_ALL = 4, LAMP_NEXT = 5;

export type Tool = "saw" | "jack" | "horn";
export interface TenderSpec { frame: number; plating: number; motors: number; lamp: number; tread: number; fitting: number; tool: Tool | null }
export const TENDERS: Record<string, TenderSpec> = {
  trolley: { frame: 2, plating: 1, motors: 1, lamp: 1, tread: 1, fitting: 0, tool: null },
  porter: { frame: 4, plating: 2, motors: 3, lamp: 1, tread: 1, fitting: 1, tool: "jack" },
  sneak: { frame: 1, plating: 1, motors: 1, lamp: 4, tread: 3, fitting: 2, tool: "saw" },
  fixer: { frame: 2, plating: 1, motors: 2, lamp: 2, tread: 2, fitting: 3, tool: "saw" },
  lantern: { frame: 2, plating: 2, motors: 1, lamp: 5, tread: 1, fitting: 1, tool: "horn" },
  shover: { frame: 1, plating: 3, motors: 4, lamp: 1, tread: 0, fitting: 2, tool: "jack" },
  herald: { frame: 2, plating: 1, motors: 2, lamp: 2, tread: 2, fitting: 3, tool: "horn" },
};
export const USES: Record<Tool, string> = { saw: "cuts", jack: "lifts", horn: "blasts" };
export const VERBS = ["read", "search", "operate", "stamp", "sign", "take", "shoulder", "feed", "hide", "stay", "help", "memo"] as const;
export const BOT_VERBS = ["shield", "hold", "force", "tool", "carry", "lift"] as const;
export type Verb = (typeof VERBS)[number];
export type BotVerb = (typeof BOT_VERBS)[number];
export type Act = [Verb, string | null];
export type BotAct = [number, BotVerb, string | null];
export interface Plan { me: Act[]; bot: BotAct | null }

export type MemoKind = "retiming" | "stocktake" | "survey" | "worksOrder" | "mainsOrder";
export const FORMS: Record<MemoKind, string> = {
  retiming: "form T-4 (re-timing)", stocktake: "form A-9 (stocktake)", survey: "form S-1 (survey)",
  worksOrder: "form W-2 (works order)", mainsOrder: "form M-7 (mains order)",
};

export interface Art {
  id: number; name: string; value: number; hands: number; tube: boolean; paper: boolean;
  /** A door key: the room whose far door it opens. */
  door?: number;
  /** Where on the floor it lies. */
  spot?: number;
  /** ADDED: a form names the memo it makes, and is stamped at the head's desk. */
  memo?: MemoKind; stamped?: boolean;
  /** ADDED: put down on the floor by this visitor, to make room; picked up again, it loses the mark. */
  putBy?: string;
  /** ADDED: found by this visitor with no hand, pocket or place on the tender free, or knocked out of their hands: left on the floor. */
  left?: string;
}
export interface Machine { t: "machine"; name: string; kind: "knock" | "take" | "shut"; round: number[]; push: number; gone: boolean; off?: boolean }
export interface Record_ { t: "read"; name: string; spot: number; of: string; read: boolean }
export interface TimeClock { t: "clock"; name: string; spot: number; punched: string[] }
export interface Box {
  t: "box"; name: string; spot: number; layers: Art[][]; searched: number; wants: string[]; brute: { cut?: number; force?: number };
  open: boolean; sigs: string[]; stamped: string | null; by: string[]; cuts: number; wage: number; paid: boolean;
  /** ADDED: a seal for two visitors. Its two signatures are two names on tonight's docket: no stamp stands for one, and no tool opens it. */
  pair?: boolean;
}
export type Thing = Machine | Record_ | TimeClock | Box;
export type RoomKind = "landing" | "corridor" | "office" | "store" | "back office";
/**
 * `dark`: drawn with the layout (the draw is kept so that layouts stay as they were), and of no effect in the rules: every
 * tender carries a lamp of 1 or more, so no room is ever dark to a visitor.
 */
export interface Room {
  kind: RoomKind; name: string; spots: string[]; things: Thing[]; floor: Art[]; exits: number[]; back: number | null;
  door: { force: number; elsewhere: number | null } | null; dark: boolean; cover: { name: string; spot: number }[];
  rough: string | null; shelf: Art[] | null; listed: number; shoulders: string[];
}
export interface Tender extends TenderSpec { name: string; took: number; load: Art[]; uses: number; silent: number }
export interface Person {
  name: string; you: boolean; room: number; spot: number; cover: string | null; hands: Art[]; pockets: Art[]; sent: Art[];
  wages: number; charge: number; boxes: number; out: null | "walked out" | "shown out"; tender: Tender; entered: number[];
  tubed: Record<string, number>; clocked: number[]; turnsIn: Record<string, number>; turns: number; walks: number;
  over: boolean; overWalks: number; fell: Art[];
  /** ADDED: times this visitor was knocked flat tonight (the visit's stats count everyone's). */
  knocks?: number;
  /** ADDED: credits drawn on wage packets, each share at the hatch's tenth as it is paid, so the figure printed is the figure credited. */
  drawn: number;
  /**
   * ADDED: the visit so far, in order: each room walked into (its number), and after it each turn played there: TRAIL_WORK for a
   * turn worked, TRAIL_WATCHED for one worked with the watchman in the room, TRAIL_HID for one spent only hiding. Read by the
   * careful visitor (policy.ts) to know where it is in its night. Absent on a person made before it was kept.
   */
  trail?: number[];
}
export const TRAIL_WORK = -1, TRAIL_HID = -2, TRAIL_WATCHED = -3;
export interface Visit {
  seed: number; rooms: Room[]; people: Person[]; ring: Art[]; passkeys: number;
  watch: number; dir: number; rest: number; divert: number | null; wait: number; wmRound: number[]; book: boolean;
  known: Record<string, number>; rc: number; seen: number[]; hunt: string[]; home: { room: number; dir: number } | null;
  rough: number; lampBonus: number;
  /** The watchman is doubling his round: he does not sit down in his cubby. */
  noRest?: boolean;
  /** ADDED, a department's one thing: its tubes take this many, its landing clock adds this many, he listens this long, cash is checked at the lift. */
  tube?: number; clockAdds?: number; listen?: number; auditCash?: boolean;
  /** ADDED, a floor's one ask: the landings that have a lift (both, unless said), and the room his round turns at (the lift landing, unless said). */
  lifts?: number[]; roundFrom?: number;
  /** ADDED: rooms standing in water (walking in is a noise), and a watchman who keeps no book (his torch is never known beforehand). */
  wet?: number[]; noBook?: boolean;
  stats: { wmPersonTurns: number; hideFail: number; caught: number; overtime: number; overCaught: number; knocks: number; loud: number };
}
/** What a department files, for the generator. */
export interface DeptGen { docs: string[]; forms: MemoKind[]; prizes: string[]; mult: number }
export const PAPER_DEPT: DeptGen = {
  docs: ["timetable fragment", "routing slip", "sign table", "ledger page"], forms: ["retiming", "stocktake", "survey"],
  prizes: ["Chairman's portrait", "great ledger", "boardroom clock"], mult: 1,
};
/** `noRest`: the watchman doubles his round. `openShelves`: two of this department's files wait on the shelf by the lift. */
export interface NightOpts { rough?: number; lampBonus?: number; publicRounds?: boolean; book?: boolean; shelf?: boolean; noRest?: boolean; openShelves?: DeptGen;
  tube?: number; clockAdds?: number; listen?: number; auditCash?: boolean; lifts?: number[]; roundFrom?: number; wet?: number[]; noBook?: boolean }
export const liftsOf = (s: Visit): number[] => s.lifts ?? LIFTS;
export const tubeOf = (s: Visit): number => s.tube ?? TUBE;
export const clockAddsOf = (s: Visit): number => s.clockAdds ?? CLOCK_ADDS;

// ---- random numbers

export interface Rng { random(): number; randint(lo: number, hi: number): number; randrange(n: number): number; choice<T>(xs: readonly T[]): T }
export function hash32(a: number, b = 0): number {
  let h = ((a | 0) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = (h ^ ((b | 0) + 0x7f4a7c15 + (h << 6) + (h >>> 2))) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
export function mkRng(seed: number): Rng {
  let a = hash32(seed, 77);
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random: next,
    randint: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    randrange: (n) => Math.floor(next() * n),
    choice: (xs) => xs[Math.floor(next() * xs.length)]!,
  };
}
function rngFor(s: Visit): Rng { s.rc += 1; return mkRng(hash32(s.seed, 7919 + s.rc)); }

// ---- the department

const ROOM_NAMES: Record<string, string> = {
  "landing:0": "lift landing", "landing:3": "second landing", "corridor:1": "post corridor", "office:1": "general office",
  "office:2": "accounts office", "corridor:4": "long corridor", "office:4": "typing office", "office:5": "drawing office",
  "back office:6": "back office", "store:7": "stationery store",
};
const COVERS: Record<RoomKind, [string, number][]> = {
  landing: [["coat cupboard", 1], ["parcel hamper", 2]], corridor: [["broom cupboard", 1], ["laundry hamper", 2]],
  office: [["kneehole desk", 2], ["stationery cupboard", 1]], store: [["packing case", 2], ["dust sheet", 1]],
  "back office": [["window curtains", 4], ["leather settee", 1]],
};
type Tier = "cash" | "small" | "stamp" | "card" | "document" | "blueprint" | "furniture" | "form" | "prize";

export function art(rng: Rng, tier: Tier, mult = 1, dept: DeptGen = PAPER_DEPT): Art {
  const v = (a: number, b: number) => Math.trunc(rng.randint(a, b) * mult * dept.mult * VALUE);
  let a: Omit<Art, "id">;
  switch (tier) {
    case "cash": a = { name: "petty cash", value: v(12, 28), hands: 1, tube: false, paper: false }; break;
    case "small": a = { name: rng.choice(["stationery", "punch tape", "tin of tea"]), value: v(15, 35), hands: 1, tube: true, paper: false }; break;
    case "stamp": a = { name: "stamp", value: 5, hands: 0, tube: true, paper: false }; break;
    case "card": a = { name: "punch card", value: 5, hands: 0, tube: true, paper: false }; break;
    case "document": a = { name: rng.choice(dept.docs), value: v(75, 125), hands: 1, tube: true, paper: true }; break;
    case "blueprint": a = { name: "blueprint", value: v(110, 170), hands: 1, tube: true, paper: true }; break;
    case "furniture": a = { name: rng.choice(["desk lamp", "hat stand", "wall clock", "brass inkstand"]), value: v(85, 135), hands: 1, tube: false, paper: false }; break;
    case "form": { const k = rng.choice(dept.forms.length ? dept.forms : PAPER_DEPT.forms); a = { name: FORMS[k], value: v(60, 90), hands: 1, tube: true, paper: true, memo: k }; break; }
    default: a = { name: rng.choice(dept.prizes), value: v(600, 800), hands: 2, tube: false, paper: false };
  }
  return { ...a, id: rng.randrange(1_000_000) };
}
function machine(rng: Rng, name: string, kind: Machine["kind"], beat: number[], push: number): Machine {
  return { t: "machine", name, kind, round: [rng.choice(beat), rng.choice(beat), rng.choice(beat)], push, gone: false };
}
function box(name: string, spot: number, layers: Art[][], wants: string[] = [], brute: Box["brute"] = {}, wage = 0): Box {
  return { t: "box", name, spot, layers, searched: 0, wants, brute, open: !wants.length, sigs: [], stamped: null, by: [], cuts: 0, wage: wants.includes("two") ? wage : 0, paid: false };
}
/** L decides the layout (what the era fixes), C the night's rounds and drawers. */
function genRoom(L: Rng, C: Rng, kind: RoomKind, wing: number, slot: number, dept: DeptGen): Room {
  const m = 1.0 + 0.5 * wing;
  const r: Room = { kind, name: ROOM_NAMES[`${kind}:${slot}`] ?? kind, spots: [], things: [], floor: [], exits: [], back: null, door: null, dark: false, cover: [], rough: null, shelf: null, listed: 0, shoulders: [] };
  const T = r.things;
  const key = (): Art => ({ name: "door key", value: 0, hands: 0, tube: false, paper: false, id: C.randrange(1_000_000), door: slot });
  if (kind === "landing") {
    r.spots = ["stairhead", "lobby", "tube"]; r.shelf = [];
  } else if (kind === "corridor") {
    r.spots = ["near end", "middle", "far end"];
    T.push(machine(C, "mail cart", "knock", [0, 1, 2], 2));
    T.push({ t: "read", name: "cart timetable", spot: 0, of: "mail cart", read: false });
    const pigeon = box("pigeonholes", 1, [[art(C, C.choice(["small", "cash", "stamp", "card"] as Tier[]), m, dept)]]);
    T.push(pigeon);
    T.push(box("mail sack", 2, [[art(C, C.choice(["document", "form", "small"] as Tier[]), m, dept)]]));
    if (L.random() < 0.5) { r.door = { force: L.randint(2, 3), elsewhere: null }; pigeon.layers[0]!.push(key()); }
  } else if (kind === "office") {
    r.spots = ["door", "aisle", "desks", "far wall"];
    r.dark = L.random() < 0.25;
    T.push(machine(C, "floor polisher", "knock", [1, 2, 3], 2));
    T.push({ t: "read", name: "desk diary", spot: 2, of: "floor polisher", read: false });
    T.push(box("desks", 2, [[art(C, C.choice(["cash", "small", "stamp", "card"] as Tier[]), m, dept)]]));
    const cabinet = box("filing cabinet", 3, [[art(C, "small", m, dept)], [art(C, C.choice(["document", "document", "blueprint", "form"] as Tier[]), m, dept)]]);
    T.push(cabinet);
    if (L.random() < 0.5) {
      T.push(machine(C, "shredder", "take", [2, 3], 3));
      T.push({ t: "read", name: "shredder log", spot: 1, of: "shredder", read: false });
    }
    if (L.random() < 0.6) {
      const wants = L.choice([["stamp"], ["two"], ["two"]]);
      const brute: Box["brute"] = L.random() < 0.5 ? { cut: 1 } : { force: L.randint(3, 4) };
      const wage = Math.trunc(C.randint(40, 70) * m * WAGE);
      T.push(box("strongbox", 3, [[art(C, C.choice(["document", "blueprint", "furniture"] as Tier[]), m, dept)]], [...wants], brute, wage));
    }
    T.push(box("side cabinet", 1, [[art(C, C.choice(["small", "furniture", "document"] as Tier[]), m, dept)]]));
    if (L.random() < 0.5) { r.door = { force: L.randint(2, 4), elsewhere: null }; cabinet.layers[1]!.push(key()); }
  } else if (kind === "store") {
    r.spots = ["door", "shelves", "back"];
    T.push(machine(C, "franking machine", "knock", [1, 2], 3));
    T.push({ t: "read", name: "service card", spot: 0, of: "franking machine", read: false });
    T.push(box("shelves", 1, [[art(C, "stamp"), art(C, "card")]]));
    T.push(box("crate", 2, [[art(C, "small", m, dept)], [art(C, C.choice(["furniture", "document", "form"] as Tier[]), m, dept)]]));
  } else {
    r.spots = ["door", "aisle", "desk", "strongroom", "window"];
    T.push(machine(C, "floor polisher", "knock", [1, 2], 2));
    T.push(machine(C, "commissionaire", "shut", [3, 3, 4], 4));
    T.push({ t: "read", name: "desk diary", spot: 2, of: "floor polisher", read: false });
    T.push({ t: "read", name: "duty roster", spot: 1, of: "commissionaire", read: false });
    T.push({ t: "clock", name: "time clock", spot: 1, punched: [] });
    T.push(box("strongroom", 3, [[art(C, "prize", 1, dept), art(C, C.choice(["blueprint", "form"] as Tier[]), 2.0, dept)]], ["clock", "stamp", "two"], { cut: 2 }, Math.trunc(C.randint(160, 240) * WAGE)));
    T.push(box("director's desk", 2, [[art(C, "cash", m, dept)], [art(C, C.choice(["document", "blueprint"] as Tier[]), m, dept)]]));
    T.push(box("plan chest", 4, [[art(C, "blueprint", m, dept)]]));
  }
  const two = L.random() < 0.5;
  if (slot !== 0) r.cover = COVERS[kind].slice(0, two ? 2 : 1).map(([name, spot]) => ({ name, spot }));
  return r;
}
export function boxesOf(room: Room): Box[] { return room.things.filter((t): t is Box => t.t === "box"); }
export function genDepartment(layoutSeed: number, nightSeed: number, dept: DeptGen = PAPER_DEPT): Room[] {
  const L = mkRng(layoutSeed), C = mkRng(nightSeed);
  const plan: [RoomKind, number][] = [["landing", 0], [L.choice(["corridor", "office"] as RoomKind[]), 0], ["office", 0], ["landing", 1],
    [L.choice(["corridor", "office"] as RoomKind[]), 1], ["office", 1], ["back office", 2], ["store", 0]];
  const rooms = plan.map(([k, w], i) => genRoom(L, C, k, w, i, dept));
  for (let i = 0; i < 6; i++) rooms[i]!.exits.push(i + 1);
  rooms[2]!.exits.push(7);
  for (let i = 1; i < 7; i++) rooms[i]!.back = i - 1;
  rooms[7]!.back = 2;
  // A key may be kept in the room before its door, or in the store if that room is a landing; never beyond its own door.
  rooms.forEach((room, i) => {
    if (!room.door) return;
    for (const b of boxesOf(room)) for (const layer of b.layers) {
      const k = layer.find((a) => a.name === "door key");
      if (!k) continue;
      if (L.random() < 0.5 && i !== 1) {
        layer.splice(layer.indexOf(k), 1);
        const pi = rooms[i - 1]!.kind !== "landing" ? i - 1 : 7;
        const target = boxesOf(rooms[pi]!)[0]!;
        target.layers[target.layers.length - 1]!.push(k);
        room.door!.elsewhere = pi;
      }
      return;
    }
  });
  for (const r of rooms) {
    let tot = 0;
    for (const b of boxesOf(r)) for (const layer of b.layers) for (const a of layer) tot += a.value;
    r.listed = Math.round(tot / 50) * 50;
  }
  return rooms;
}

export function newPerson(name: string, tender: string, you = false, lampBonus = 0): Person {
  const spec = TENDERS[tender] ?? TENDERS.trolley!;
  const t: Tender = { ...spec, lamp: Math.min(5, spec.lamp + lampBonus), name: tender, took: 0, load: [], uses: spec.fitting, silent: spec.tread };
  return { name, you, room: 0, spot: 0, cover: null, hands: [], pockets: [], sent: [], wages: 0, charge: CH_IN, boxes: CARD, out: null, tender: t,
    entered: [0], tubed: {}, clocked: [], turnsIn: {}, turns: 0, walks: 0, over: false, overWalks: 0, fell: [], drawn: 0, trail: [0] };
}
export function newVisit(seed: number, rooms: Room[], party: Person[], opts: NightOpts = {}): Visit {
  const s: Visit = { seed, rooms, people: party, ring: [], passkeys: 0, watch: 6, dir: -1, rest: 0, divert: null, wait: 0, wmRound: [0, 0, 0],
    book: !!opts.book, known: {}, rc: 0, seen: [0], hunt: [], home: null, rough: Math.min(0.9, opts.rough ?? ROUGH), lampBonus: opts.lampBonus ?? 0,
    stats: { wmPersonTurns: 0, hideFail: 0, caught: 0, overtime: 0, overCaught: 0, knocks: 0, loud: 0 } };
  for (let i = 0; i < rooms.length; i++) rollRough(s, i);
  if (opts.shelf) {
    const r = rngFor(s);
    rooms[0]!.shelf = [art(r, "stamp"), art(r, "card"), art(r, "small")];
  }
  if (opts.noRest) s.noRest = true;
  if (opts.tube) s.tube = opts.tube;
  if (opts.clockAdds) s.clockAdds = opts.clockAdds;
  if (opts.listen) s.listen = opts.listen;
  if (opts.auditCash) s.auditCash = true;
  if (opts.lifts) s.lifts = [...opts.lifts];
  if (opts.roundFrom) s.roundFrom = opts.roundFrom;
  if (opts.wet?.length) s.wet = [...opts.wet];
  if (opts.noBook) { s.noBook = true; s.book = false; }
  if (opts.openShelves) {
    // Its own dice, so that the rest of the night is thrown as it would have been.
    const r = mkRng(hash32(seed, 7741)), shelf = rooms[0]!.shelf ?? (rooms[0]!.shelf = []);
    for (let i = 0; i < 2 && shelf.length < SHELF; i++) shelf.push(art(r, "document", 1, opts.openShelves));
  }
  if (opts.publicRounds) postRounds(s);
  lampSees(s, 0);
  return s;
}
/** ADDED: the night's rounds as posted on the briefing sheet. A noise still puts a room's rounds out of date. */
export function postRounds(s: Visit): void {
  s.rooms.forEach((room, j) => { for (const m of liveMachines(room)) m.round.forEach((sp, c) => { s.known[`${j}:${m.name}:c${c}`] = sp; }); });
}
/**
 * Another visitor arrives at the lift (the crew relay, or a neighbour who signed in to work the visit beside the person): the
 * rooms stay as the last one left them, and the newcomer starts at the lift landing.
 */
export function join(s: Visit, p: Person): void { s.people.push(p); lampSees(s, p.room); }

// ---- small queries

export function P(s: Visit, name: string): Person { return s.people.find((p) => p.name === name)!; }
export function here(s: Visit, idx: number): Person[] { return s.people.filter((p) => p.out === null && p.room === idx); }
export function lampIn(s: Visit, idx: number): number { return Math.max(0, ...here(s, idx).map((p) => p.tender.lamp)); }
export function wmIn(s: Visit, idx: number): boolean { return s.watch === idx && idx !== 0; }
/** While the watchman is in a room with somebody, the next thing to happen is a turn in that room. */
export function heldUp(s: Visit, idx: number): string | null {
  const w = s.watch;
  if (w === 0 || w === idx || !here(s, w).length) return null;
  return `The watchman is in room ${w} with ${here(s, w).map((p) => p.name).join(" and ")}. Nothing else moves until a turn has been played in that room.`;
}
export function atThe(room: Room, i: number): string { return "the " + room.spots[Math.max(0, Math.min(i, room.spots.length - 1))]; }
export function liveMachines(room: Room): Machine[] { return room.things.filter((m): m is Machine => m.t === "machine" && !m.gone); }
export function clockOf(room: Room): TimeClock | null { return room.things.find((t): t is TimeClock => t.t === "clock") ?? null; }
export function thing(room: Room, name: string | null): Thing | null { return room.things.find((t) => t.name === name) ?? null; }
/** Rooms from a to b along the row; the store (7) hangs off room 2. */
export function path(a: number, b: number): number[] {
  const out = [a];
  let cur = a;
  while (cur !== b) {
    if (cur === 7) cur = 2;
    else if (b === 7 && cur === 2) cur = 7;
    else { const tgt = b === 7 ? 2 : b; cur += tgt > cur ? 1 : -1; }
    out.push(cur);
  }
  return out;
}
export function hasKey(s: Visit, room: number): boolean { return s.ring.some((k) => k.door === room); }
function shutOn(s: Visit, a: number, b: number): boolean { return s.rooms[a]!.door !== null && s.rooms[a]!.exits.includes(b) && b !== 7 && !hasKey(s, a); }
/** Walks from room idx to each lift, nearest open way first. */
export function liftWalks(s: Visit, idx: number): { walks: number; lift: number; open: boolean; shutAt: number | null }[] {
  const out = liftsOf(s).map((L) => {
    const pth = path(idx, L);
    let shutAt: number | null = null;
    for (let i = 0; i + 1 < pth.length; i++) if (shutOn(s, pth[i]!, pth[i + 1]!)) { shutAt = pth[i]!; break; }
    return { walks: pth.length - 1, lift: L, open: shutAt === null, shutAt };
  });
  return out.sort((x, y) => (Number(!x.open) - Number(!y.open)) || (x.walks - y.walks));
}
export function walksOut(s: Visit, idx: number): number { return liftWalks(s, idx).find((w) => w.open)?.walks ?? 99; }
/** The person on overtime the watchman is walking to: the one whose card filled first and who is still inside. */
export function hunted(s: Visit): Person | null {
  for (const n of s.hunt) { const p = s.people.find((q) => q.name === n && q.out === null); if (p) return p; }
  return null;
}
export function mark(a: Art): string { const k = kindOf(a); return a.paper ? ", paper" : a.tube ? ", fits the tube" : k === "the prize" ? ", the prize, kept" : k === "furniture" ? ", kept" : k === "cash" ? ", cash" : ""; }
/** A thing and what it pays: the hatch's tenth for paper and small things; for furniture and the prize, what it is entered at on the mantelpiece. */
export function worth(a: Art): string { return a.value ? `${a.name}${a.stamped ? ", stamped" : ""} (${cr(a.value)}${mark(a)})` : a.name; }
export function held(p: Person): number { return p.hands.reduce((n, a) => n + Math.max(1, a.hands), 0); }
export function carried(p: Person): Art[] { return [...p.hands, ...p.pockets, ...p.tender.load]; }
export function kindOf(a: Art): string {
  if (a.hands === 2) return "the prize";
  if (a.name === "petty cash") return "cash";
  if (a.name === "door key") return "a key";
  return !a.tube ? "furniture" : a.paper ? "paper" : "a small thing";
}
/** Where an article would go if this person took it. */
export function roomFor(p: Person, a: Art): "pockets" | "hands" | "tender" | null {
  if (a.hands === 0) return p.pockets.length < POCKETS ? "pockets" : held(p) < HANDS ? "hands" : null;
  if (held(p) + a.hands <= HANDS) return "hands";
  if (a.hands === 1 && p.tender.load.length < p.tender.frame) return "tender";
  return null;
}
function pocketThing(p: Person, name: string): [Art[], Art] | null {
  for (const src of [p.pockets, p.hands]) { const a = src.find((x) => x.name === name); if (a) return [src, a]; }
  return null;
}
export function stampsOf(p: Person): number { return [...p.pockets, ...p.hands].filter((a) => a.name === "stamp").length; }
export function cardsOf(p: Person): number { return [...p.pockets, ...p.hands].filter((a) => a.name === "punch card").length; }
/** By "#id", or by name: of two articles a bare name fits, the dearer. */
export function findNamed(pool: Art[], nm: string | null): Art | null {
  if (!nm) return null;
  if (nm.startsWith("#")) return pool.find((a) => a.id === Number(nm.slice(1))) ?? null;
  const fits = pool.filter((a) => a.name === nm);
  return fits.length ? fits.reduce((x, y) => (y.value > x.value ? y : x)) : null;
}
export function num(n: number, word: string): string { return n === 1 ? `1 ${word}` : `${n} ${word}${word === "box" ? "es" : "s"}`; }
/** Second person for the player, third for anyone else. */
export function say(p: Person, t: string): string {
  const y = p.you;
  return t.replace(/\{(\w+)\}/g, (_m, k: string) => {
    switch (k) {
      case "N": return y ? "You" : p.name;
      case "n": return y ? "you" : p.name;
      case "s": return y ? "" : "s";
      case "es": return y ? "" : "es";
      case "is": return y ? "are" : "is";
      case "has": return y ? "have" : "has";
      case "was": return y ? "were" : "was";
      case "Ns": return y ? "Your" : `${p.name}'s`;
      case "ns": return y ? "your" : `${p.name}'s`;
      default: return k;
    }
  });
}
export function roundText(room: Room, m: Machine): string { return m.round.map((sp, c) => `beat ${c + 1} ${room.spots[sp]}`).join(", "); }
export function knownRound(s: Visit, idx: number, m: Machine): (number | null)[] { return [0, 1, 2].map((c) => s.known[`${idx}:${m.name}:c${c}`] ?? null); }

function rollRough(s: Visit, idx: number): void {
  const room = s.rooms[idx]!, ms = liveMachines(room), r = rngFor(s);
  // The choice is drawn first, as in the paper model, so the stream is spent the same way whether or not one runs rough.
  const pick = ms.length ? r.choice(ms).name : null;
  room.rough = pick !== null && r.random() < s.rough ? pick : null;
}
function learnRounds(s: Visit, j: number, onlyFirst: boolean): number {
  let n = 0;
  liveMachines(s.rooms[j]!).forEach((m, nm) => { if (nm === 0 || !onlyFirst) { n += 1; m.round.forEach((sp, cc) => { s.known[`${j}:${m.name}:c${cc}`] = sp; }); } });
  return n;
}
/** The rooms next door to idx: the ways on and the way back. */
export function nextDoor(s: Visit, idx: number): number[] {
  const r = s.rooms[idx]!;
  return [...r.exits, ...(r.back !== null && !r.exits.includes(r.back) ? [r.back] : [])];
}
/** What the best lamp in the room shows is written down for the crew: lamp 3 the first machine's round, 4 all, 5 the rooms next door. */
export function lampSees(s: Visit, idx: number): void {
  const lamp = lampIn(s, idx);
  if (lamp >= LAMP_FIRST) learnRounds(s, idx, lamp < LAMP_ALL);
  if (lamp >= LAMP_NEXT) for (const j of nextDoor(s, idx)) learnRounds(s, j, false);
}
/**
 * After a noise has put room idx's rounds out of date, the lamps show them again as the book has it: a lamp of 3 in the room
 * shows the first machine's new round, 4 every machine's, and a lamp of 5 in a room next door shows them all. Returns a line
 * for the night book, or null when no lamp reaches.
 */
export function relight(s: Visit, idx: number): string | null {
  const best = (j: number) => here(s, j).map((p) => p.tender).sort((a, b) => b.lamp - a.lamp)[0] ?? null;
  const inRoom = best(idx);
  if ((inRoom && inRoom.lamp >= LAMP_ALL) || nextDoor(s, idx).some((j) => (best(j)?.lamp ?? 0) >= LAMP_NEXT)) {
    const by = inRoom && inRoom.lamp >= LAMP_ALL ? inRoom : nextDoor(s, idx).map(best).find((t) => (t?.lamp ?? 0) >= LAMP_NEXT)!;
    return learnRounds(s, idx, false) ? `(The ${by.name}'s lamp, ${by.lamp}, shows every machine's new round in room ${idx}.)` : null;
  }
  if (inRoom && inRoom.lamp >= LAMP_FIRST) return learnRounds(s, idx, true) ? `(The ${inRoom.name}'s lamp, ${inRoom.lamp}, shows the first machine's new round.)` : null;
  return null;
}
export function wmWhere(s: Visit): string {
  if (s.watch === 0) return hunted(s) !== null || s.home ? "on the lift landing" : "in his cubby by the lift";
  return `in room ${s.watch}`;
}

// ---- the trace: what happened on each beat, for the screen's play-through

/**
 * ADDED: a beat-by-beat account of a turn, for a screen that wants to show it happening. Written only while `resolve` is
 * given a trace to fill (and `go` likewise); it reads the visit and never writes it, and it throws no die, so a turn played
 * with a trace ends exactly as one played without. Event kinds are listed in TRACE_KINDS.
 */
export const TRACE_KINDS = [
  // a person (you, or the neighbour beside you)
  "hide.in", "hide.none", "caught.torch", "caught.cover", "read.ok", "clock.punched", "stamp.ok", "stamp.counter", "stamp.nostamp", "stamp.nouse",
  "sign.ok", "sign.already", "sign.full", "sign.nosig", "seal.notsealed", "search.sealed", "search.empty", "pick.pocket", "pick.hand", "pick.tender",
  "pick.floor", "pick.key", "shoulder.push", "memo.ok", "memo.fail", "feed.ok", "feed.nocard", "act.nothing", "turn.free",
  // a Company machine meeting a person
  "knock.flat", "take.paper", "take.nopaper", "shut.blocked", "machine.rough",
  // the tender
  "shield.took", "shield.stood", "shield.spent", "hold.ok", "hold.just", "hold.shoved", "hold.spent", "lift.ok", "lift.jingle", "lift.none",
  "force.ok", "force.held", "force.nothing", "saw.door", "saw.cut", "saw.through", "saw.nouse", "jack.ok", "jack.short", "jack.nouse",
  "horn.ok", "horn.hunted", "tool.none", "carry.ok", "carry.no",
  // seals and the far door
  "seal.open", "seal.wage", "seal.broken", "door.gave", "door.held",
  // noise and the watchman
  "noise.quiet", "noise.torch", "noise.coming", "noise.already", "noise.hunted", "watch.walk", "watch.doorway", "overtime.on", "overtime.caught",
  // walking between rooms
  "walk.in", "walk.wade",
] as const;
export type TraceKind = (typeof TRACE_KINDS)[number];
export interface TraceEv {
  k: TraceKind;
  /** The person it happened to or who did it ("you" is the player's name in the model). */
  who?: string; you?: boolean;
  /** A tender's pattern name, when the tender did it. */
  tender?: string;
  /** The Company machine in it, and what kind of machine that is. */
  machine?: string; mkind?: Machine["kind"];
  /** The spot of the room it happened at, when it has one. */
  spot?: number | null;
  /** The thing it was done to (a box, a record, a cover), or the article found. */
  thing?: string | null;
  /** Articles in it (found, scattered, taken), as the screen names them. */
  items?: string[];
  /** A count or a figure: force against a door, plating used, ticks he listens, a room number. */
  n?: number; of?: number; room?: number;
}
export interface TraceMachine { name: string; kind: Machine["kind"]; spot: number | null; held: boolean; off: boolean; fed: boolean }
export interface TracePerson { name: string; you: boolean; spot: number; cover: string | null; verb: Verb; target: string | null; out: Person["out"]; bot: BotAct | null; tender: string }
export interface TraceCarry { hands: string[]; pockets: string[]; load: string[]; boxes: number }
export interface TraceBeat {
  c: number;
  /** Where his torch falls on this beat (null: he is not in the room), as the beat began and as it ended. */
  torch0: number | null; torch: number | null;
  machines: TraceMachine[];
  /** Where each person in the turn stands when the beat is over, and what they did. */
  people: TracePerson[];
  ev: TraceEv[];
  carry: Record<string, TraceCarry>;
  ring: number; passkeys: number;
}
export interface Trace {
  room: number;
  /** Where each person stood, and in what cover, as the turn began. */
  start: Record<string, { spot: number; cover: string | null }>;
  watchFrom: number; watchTo: number;
  pre: TraceEv[]; beats: TraceBeat[]; post: TraceEv[];
  /** The events of the beat being played (internal). */
  cur?: TraceEv[];
}
export const newTrace = (): Trace => ({ room: -1, start: {}, watchFrom: 0, watchTo: 0, pre: [], beats: [], post: [] });
let TR: Trace | null = null;
const artNames = (xs: Art[]): string[] => xs.map((a) => a.name);
function ev(e: TraceEv): void { if (TR) (TR.cur ?? TR.pre).push(e); }
const evP = (p: Person, k: TraceKind, more: Omit<TraceEv, "k" | "who" | "you"> = {}): void => { if (TR) ev({ k, who: p.name, you: p.you, ...more }); };
function trCarry(s: Visit, crew: Person[]): Pick<TraceBeat, "carry" | "ring" | "passkeys"> {
  const carry: Record<string, TraceCarry> = {};
  for (const p of crew) carry[p.name] = { hands: artNames(p.hands), pockets: artNames(p.pockets), load: artNames(p.tender.load), boxes: p.boxes };
  return { carry, ring: s.ring.length, passkeys: s.passkeys };
}

// ---- time and the watchman

interface Beat { wm: number[] | null; c: number }

/** A loud thing in room idx. A tender's tread swallows some. The rest turns the watchman toward it and puts the machines out of step. */
function noise(s: Visit, idx: number, out: string[], live: Beat | null, tender: Tender | null = null, spot: number | null = null): void {
  if (tender !== null && tender.silent > 0) {
    tender.silent -= 1; out.push(`(Quietly: the ${tender.name} has tread ${tender.silent} left.)`); ev({ k: "noise.quiet", tender: tender.name, n: tender.silent, spot }); return;
  }
  s.stats.loud += 1;
  const room = s.rooms[idx]!;
  for (const m of liveMachines(room)) {
    m.round = [m.round[m.round.length - 1]!, ...m.round.slice(0, -1)];
    for (const k of Object.keys(s.known)) if (k.startsWith(`${idx}:${m.name}:`)) delete s.known[k];
    for (const t of room.things) if (t.t === "read" && t.of === m.name) t.read = false;
  }
  const lit = relight(s, idx);
  const after = hunted(s);
  if (live !== null && live.wm !== null && s.watch === idx) {
    if (spot !== null) for (let cc = live.c + 1; cc < 3; cc++) live.wm[cc] = spot;
    out.push("LOUD, with the watchman in the room. His torch swings to where the noise came from. The machines here change step.");
    ev({ k: "noise.torch", spot, room: idx });
  } else if (after !== null) {
    out.push(`LOUD. The watchman (${wmWhere(s)}) is looking for ${after.you ? "you" : after.name} and does not turn for it. The machines here change step: what was known of their rounds is out of date.`);
    ev({ k: "noise.hunted", who: after.name, you: after.you, spot, room: s.watch });
  } else if (s.divert === idx && s.watch !== idx) {
    s.wait = LISTEN;
    out.push(`LOUD. The watchman (${wmWhere(s)}) is already on his way here. The machines here change step: what was known of their rounds is out of date.`);
    ev({ k: "noise.already", spot, room: s.watch });
  } else {
    s.divert = idx; s.wait = s.listen ?? LISTEN;
    out.push(`LOUD${s.listen ? ", and the dictaphone has it on the cylinder" : ""}. The watchman (${wmWhere(s)}) leaves his round and heads this way, to listen for ${num(s.wait, "tick")}. The machines here change step: what was known of their rounds is out of date.`);
    ev({ k: "noise.coming", spot, room: s.watch, n: s.wait });
  }
  if (lit) out.push(lit);
}
function overOut(s: Visit, p: Person, out: string[], how: string): void {
  const room = s.rooms[p.room]!;
  p.out = "shown out"; p.cover = null; s.stats.caught += 1; s.stats.overCaught += 1;
  evP(p, "overtime.caught", { spot: p.spot, room: p.room, items: artNames(p.hands) });
  for (const a of p.hands) a.spot = p.spot;
  const n = p.hands.length;
  p.fell.push(...p.hands); room.floor.push(...p.hands); p.hands = [];
  out.push(`${how} ${say(p, "{N} {is} shown out, keeping only wages and what went up the tube.")}` + (n ? say(p, ` What {n} held is on the floor of room ${p.room}.`) : ""));
}
/**
 * Time passes: one tick for every turn played and every move between rooms. The watchman walks a room a tick: on his round,
 * or to a noise, or (before anything else) to the person whose card has been full longest. moved: {name: the room walked from}.
 */
export function tick(s: Visit, out: string[], moved: Record<string, number> = {}): void {
  const before = s.watch, tgt = hunted(s), home = s.home;
  let word = ".";
  if (tgt !== null) {
    s.divert = null; s.wait = 0;
    if (s.watch !== tgt.room) s.watch = path(s.watch, tgt.room)[1]!;
    const d = path(s.watch, tgt.room).length - 1;
    word = `, looking for ${tgt.you ? "you" : tgt.name}` + (d ? ` (${num(d, "room")} off).` : ".");
  } else if (s.divert !== null) {
    if (s.watch !== s.divert) {
      s.watch = path(s.watch, s.divert)[1]!;
      word = s.watch !== s.divert ? `, coming toward the noise in room ${s.divert}.` : `, and listens here for ${num(s.wait, "tick")}.`;
    } else if (s.wait > 1) s.wait -= 1;
    else { s.divert = null; s.wait = 0; }
  }
  if (tgt === null && s.divert === null && s.watch === before) {
    if (home !== null && s.watch !== home.room) {
      s.watch = path(s.watch, home.room)[1]!;
      if (s.watch === home.room) { s.dir = home.dir; s.home = null; word = ", back on his round."; }
      else word = `, walking back to room ${home.room} to take up his round.`;
    } else {
      if (home !== null) { s.dir = home.dir; s.home = null; }
      if (s.watch === 7) s.watch = 2;
      else if (s.watch === 0 && s.rest > 0) s.rest -= 1;
      else {
        const lo = s.roundFrom ?? 0;                       // a short round turns at the second landing, and he walks back to it if called away
        let nxt = s.watch + s.dir;
        if (s.watch < lo) { s.dir = 1; nxt = s.watch + 1; }
        else {
          if (nxt > 6) { s.dir = -1; nxt = 5; }
          if (nxt < lo) { s.dir = 1; nxt = lo + 1; }
        }
        s.watch = nxt;
        if (nxt === 0) s.rest = s.noRest ? 0 : 2;
      }
    }
  }
  if (s.watch !== before) {
    const r = rngFor(s), n = s.rooms[s.watch]!.spots.length;
    s.wmRound = [r.randrange(n), r.randrange(n), r.randrange(n)];
    out.push(`The watchman walks on: now ${wmWhere(s)}${word}`);
    ev({ k: "watch.walk", room: s.watch, n: before });
  }
  const live = s.people.filter((q) => q.out === null);
  for (const q of live.filter((x) => x.over)) {
    if (q.room === s.watch) overOut(s, q, out, say(q, `The watchman has come for {n}, whose card is full, and finds {n} in room ${q.room}.`));
    else if (moved[q.name] === s.watch && q.room === before) overOut(s, q, out, say(q, "{N}, on overtime, met the watchman in the doorway. He was looking for just such a person."));
  }
  for (const q of live.filter((x) => x.out === null && x.boxes <= 0 && !x.over)) {
    q.over = true; s.hunt.push(q.name); s.stats.overtime += 1;
    evP(q, "overtime.on", { room: q.room });
    if (s.home === null && hunted(s) === q) { s.home = { room: s.watch, dir: s.dir }; s.rest = 0; }
    if (wmIn(s, q.room)) overOut(s, q, out, say(q, "{Ns} card is full, and the watchman is in the room."));
    else {
      const d = path(s.watch, q.room).length - 1, w = walksOut(s, q.room);
      out.push(say(q, `{Ns} card is full: {n} {is} ON OVERTIME, and can walk but not play a turn. The watchman (${wmWhere(s)}) leaves his round to look for {n}: `)
        + (d ? `he needs ${num(d, "tick")} to arrive. ` : say(q, "he is on this landing, and has {n} at the next tick. "))
        + (w === 0 ? "The lift is here: leave." : `The nearest lift is ${num(w, "walk")} away.`));
    }
  }
  if (hunted(s) === null) s.hunt = [];
}
/** Where the watchman will be after each of the next n ticks if nobody makes a noise and nobody's card fills. Does not disturb the visit. */
export function projectWatch(s: Visit, n: number): number[] {
  const out: number[] = [];
  const tgt = hunted(s);
  if (tgt) {                                          // on overtime he walks straight to his man
    const pth = path(s.watch, tgt.room);
    for (let i = 1; i <= n; i++) out.push(pth[Math.min(i, pth.length - 1)]!);
    return out;
  }
  const c: Visit = { ...s, people: [], hunt: [], home: s.home ? { ...s.home } : null, wmRound: [...s.wmRound], stats: { ...s.stats } };
  for (let i = 0; i < n; i++) { tick(c, []); out.push(c.watch); }
  return out;
}

// ---- seals

export function namesOn(s: Visit, idx: number, bx: Box): string[] {
  const ck = clockOf(s.rooms[idx]!), out = [...bx.by];
  if (bx.wants.includes("clock") && ck) for (const n of ck.punched) if (!out.includes(n)) out.push(n);
  return out;
}
export function missing(s: Visit, idx: number, bx: Box): string[] {
  const m: string[] = [], ck = clockOf(s.rooms[idx]!);
  if (bx.wants.includes("clock") && !(ck && ck.punched.length)) m.push("this room's time clock punched");
  if (bx.wants.includes("stamp") && !bx.stamped) m.push("a stamp");
  if (bx.wants.includes("two") && bx.sigs.length < 2) m.push(bx.pair ? `two visitors' signatures (has ${bx.sigs.length}; no stamp stands for one)` : `two signatures (has ${bx.sigs.length}; a stamp can stand for one of the two)`);
  return m;
}
function checkOpen(s: Visit, idx: number, bx: Box, out: string[]): void {
  if (bx.open || missing(s, idx, bx).length) return;
  bx.open = true; out.push(`The seal on the ${bx.name} has everything it needs. It opens.`);
  ev({ k: "seal.open", thing: bx.name, spot: bx.spot });
  if (bx.wage && !bx.paid) {
    const who = namesOn(s, idx, bx), share = Math.floor(bx.wage / Math.max(1, who.length)), drawn = paid(share);
    bx.paid = true;
    for (const n of who) { P(s, n).wages += share; P(s, n).drawn += drawn; }
    const names = who.map((n) => (P(s, n).you ? "you" : n));
    // What is printed is what is credited: the packet is drawn at the hatch's tenth, a share to each name.
    out.push(`Inside is a wage packet of ${drawn * who.length} cr: ${drawn} cr to ${names.length < 3 ? names.join(" and ") : "each of " + names.join(", ")}, paid at once and safe whatever happens next.`);
    ev({ k: "seal.wage", thing: bx.name, spot: bx.spot, n: drawn, of: drawn * who.length, items: who });
  }
}
function brokenOpen(bx: Box, out: string[]): void {
  bx.open = true;
  if (bx.wage && !bx.paid) { bx.paid = true; out.push(`The wage packet in the ${bx.name} was made out to the names on a finished seal. With the seal broken it pays nobody.`); ev({ k: "seal.broken", thing: bx.name, spot: bx.spot, n: paid(bx.wage) }); }
}
function shownOut(s: Visit, p: Person, room: Room, sp: number, out: string[], doing = ""): void {
  evP(p, doing ? "caught.cover" : "caught.torch", { spot: sp, thing: p.cover, items: artNames(p.hands) });
  p.out = "shown out"; p.cover = null; s.stats.caught += 1;
  for (const a of p.hands) a.spot = sp;
  p.fell.push(...p.hands); room.floor.push(...p.hands); p.hands = [];
  out.push(say(p, `The watchman's torch found {n} at ${atThe(room, sp)}${doing}. {N} {is} shown out, keeping only wages and what went up the tube.`));
}
function pickUp(s: Visit, p: Person, a: Art, out: string[], room: Room): boolean {
  delete a.putBy; delete a.left;
  const got = (k: TraceKind) => evP(p, k, { spot: a.spot ?? p.spot, thing: a.name, n: paid(a.value), room: a.door, tender: k === "pick.tender" ? p.tender.name : undefined });
  if (a.name === "door key") { s.ring.push(a); out.push(say(p, `{N} found the key to the far door of room ${a.door}. It goes on the ring.`)); got("pick.key"); return true; }
  const where = roomFor(p, a), t = p.tender;
  if (where === "pockets") { p.pockets.push(a); out.push(say(p, `{N} pocketed a ${a.name}.`)); got("pick.pocket"); return true; }
  if (where === "hands" && a.hands === 0) { p.hands.push(a); out.push(say(p, `{N} found a ${a.name} with both pockets full, and hold{s} it in a hand.`)); got("pick.hand"); return true; }
  if (where === "hands") { p.hands.push(a); out.push(say(p, `{N} picked up ${worth(a)}.`)); got("pick.hand"); return true; }
  if (where === "tender") { t.load.push(a); out.push(say(p, `{N} found ${worth(a)} with no hand free; the ${t.name} carries it.`)); got("pick.tender"); return true; }
  got("pick.floor");
  a.left = p.name; room.floor.push(a);
  out.push(say(p, "{N} found ") + (a.hands === 0 ? `a ${a.name} with both pockets and both hands full` : say(p, `${worth(a)} and {has} no room for it`)) + ". It is on the floor.");
  return false;
}

// ---- a turn

/** What is wrong with a plan before it is played; a plan with mistakes is not played and costs nothing. */
export function checkPlans(s: Visit, plans: Record<string, Plan>): string[] {
  const errs: string[] = [];
  for (const [n, pl] of Object.entries(plans)) {
    const p = s.people.find((q) => q.name === n);
    if (!p || p.out) { errs.push(`There is nobody called ${n} inside.`); continue; }
    if (p.boxes <= 0) { errs.push(say(p, "{Ns} card is full. Nobody plays a turn on a full card.")); continue; }
    const room = s.rooms[p.room]!;
    pl.me.forEach(([verb, target], c) => {
      const t = thing(room, target), where = `Beat ${c + 1}`;
      if (!(VERBS as readonly string[]).includes(verb)) errs.push(`${where}: '${verb}' is not something a person can do.`);
      else if (["read", "search", "operate", "stamp", "sign"].includes(verb) && !(t && t.t !== "machine")) errs.push(`${where}: there is no '${target}' here to ${verb}.`);
      else if (verb === "feed" && !(t && t.t === "machine" && !t.gone)) errs.push(`${where}: there is no machine called '${target}' here.`);
      else if (verb === "take" && !findNamed(room.floor, target)) errs.push(`${where}: there is no such thing on the floor.`);
      else if (verb === "hide" && target && !room.cover.some((cv) => cv.name === target)) errs.push(`${where}: there is no cover called '${target}' here.`);
      else if (verb === "stay" && target && !room.spots.includes(target)) errs.push(`${where}: '${target}' is not a spot on this floor.`);
      else if (verb === "memo" && !(findNamed(carried(p), target)?.memo)) errs.push(`${where}: that is not a form you carry.`);
    });
    if (pl.bot && !(BOT_VERBS as readonly string[]).includes(pl.bot[1])) errs.push(`The tender cannot '${pl.bot[1]}'.`);
  }
  return errs;
}
/**
 * A turn spent only hiding: every beat hides or keeps still, and the tender does nothing. The book: "A turn spent only hiding
 * costs nothing", wherever the watchman is. It still fills a box of the card, and it does not count as a turn worked in the room,
 * so the first turn worked there afterwards is still the free first one.
 */
export function onlyHiding(pl: Plan): boolean { return !pl.bot && pl.me.every(([v]) => v === "hide" || v === "stay"); }
/** Charge a turn would cost this person: nothing for a first turn in a room, or for a turn spent only hiding. */
export function turnCharge(_s: Visit, p: Person, pl: Plan): number {
  if (onlyHiding(pl)) return 0;
  return (p.turnsIn[String(p.room)] ?? 0) >= 1 ? CH_AGAIN : 0;
}
const HIDE3: Act[] = [["hide", null], ["hide", null], ["hide", null]];
/** A shoulder's force against a door. */
export const SHOULDER = 1;
/** What a jack adds to a tender's motors. */
export const JACK = 2;
/**
 * The force on the far door on one beat, everyone's together: SHOULDER for each person at the shoulder, a tender's motors for
 * each tender forcing it (its motors and JACK for a jack), and SHOULDER more for each person helping one of them. `parts`
 * says who gave what, first letter up, for the night book.
 */
function doorPush(shoulders: Person[], tenders: { p: Person; jack: boolean }[], helping: (names: string[]) => Person[]): { force: number; parts: string[] } {
  const parts: string[] = [], who = (q: Person) => (q.you ? "you" : q.name);
  let force = 0;
  const helped = new Set<string>();
  for (const q of shoulders) { force += SHOULDER; parts.push(`${who(q)} at the shoulder (${SHOULDER})`); }
  for (const { p, jack } of tenders) { const m = p.tender.motors + (jack ? JACK : 0); force += m; parts.push(jack ? `the ${p.tender.name}'s jack (${m})` : `the ${p.tender.name} forcing (${m})`); }
  const names = [...shoulders.map((q) => q.name), ...tenders.flatMap(({ p }) => [p.name, p.tender.name])];
  for (const q of helping(names)) if (!helped.has(q.name)) { helped.add(q.name); force += SHOULDER; parts.push(`${who(q)} helping (${SHOULDER})`); }
  if (parts.length) parts[0] = parts[0]!.charAt(0).toUpperCase() + parts[0]!.slice(1);
  return { force, parts };
}
/**
 * For the screen before a turn: the force the plans would put on the far door of their room on beat c, everyone's together,
 * against the force it needs. Null when the room has no shut door or nobody's plan works at it on that beat. It cannot know
 * who a machine will knock flat first, so it is what the plans give if nothing stops them.
 */
export function doorForceOn(s: Visit, plans: Record<string, Plan>, c: number): { force: number; needs: number; parts: string[] } | null {
  const first = Object.keys(plans)[0];
  if (first === undefined) return null;
  const idx = P(s, first).room, room = s.rooms[idx]!;
  if (!room.door || hasKey(s, idx)) return null;
  const crew = Object.keys(plans).map((n) => P(s, n)).filter((q) => q.out === null && q.room === idx);
  const act = (q: Person): Act => plans[q.name]!.me[c] ?? ["stay", null];
  const shoulders = crew.filter((q) => act(q)[0] === "shoulder");
  const tenders = crew.flatMap((q) => {
    const b = plans[q.name]!.bot, t = q.tender;
    if (!b || b[0] !== c || b[2] !== "door") return [];
    if (b[1] === "force") return [{ p: q, jack: false }];
    if (b[1] === "tool" && t.tool === "jack" && t.uses > 0) return [{ p: q, jack: true }];
    return [];
  });
  if (!shoulders.length && !tenders.length) return null;
  const e = doorPush(shoulders, tenders, (names) => crew.filter((q) => { const a = act(q); return a[0] === "help" && a[1] !== null && names.includes(a[1]); }));
  return { force: e.force, needs: room.door.force, parts: e.parts };
}
/** Whom p's tender may shield on a turn: p, and anyone else inside in the same room. The model takes any of these names as the shield's target. */
export function shieldable(s: Visit, p: Person): string[] {
  return [p.name, ...here(s, p.room).filter((q) => q !== p && q.boxes > 0).map((q) => q.name)];
}
/**
 * The rooms p's horn may send the watchman to, by number (the target of a ["tool", n] act): every room of the department.
 * None when p's tender has no horn or no blast left, or when he is looking for somebody on overtime and nothing turns him.
 */
export function hornRooms(s: Visit, p: Person): number[] {
  if (p.tender.tool !== "horn" || p.tender.uses <= 0 || hunted(s) !== null) return [];
  return s.rooms.map((_r, j) => j);
}

/**
 * Play one turn in a room. Everyone there takes part; anyone not named hides. Returns what happened, a line at a time.
 * `trace` (ADDED), when given, is filled with the turn beat by beat for a screen; it changes nothing that happens.
 */
export function resolve(s: Visit, plans: Record<string, Plan>, trace?: Trace): string[] {
  const was = TR;
  TR = trace ?? null;
  try { return resolveTurn(s, plans); } finally { TR = was; }
}
function resolveTurn(s: Visit, plans: Record<string, Plan>): string[] {
  const idx = P(s, Object.keys(plans)[0]!).room, room = s.rooms[idx]!, things = room.things, out: string[] = [];
  const hu = heldUp(s, idx);
  if (hu) return [hu];
  if (TR) {
    TR.room = idx; TR.watchFrom = s.watch;
    for (const q of here(s, idx)) TR.start[q.name] = { spot: q.spot, cover: q.cover };
  }
  for (const q of here(s, idx)) if (!(q.name in plans)) plans[q.name] = { me: [...HIDE3], bot: null };
  let crew = Object.keys(plans).map((n) => P(s, n));
  const aside = crew.filter((p) => p.boxes <= 0);
  crew = crew.filter((p) => p.boxes > 0);
  if (!crew.length) return ["The card is full, and nobody plays a turn on a full card. No turn was played."];
  if (aside.length) out.push(`(${aside.map((p) => p.name).join(", ")}, on overtime, cannot play and stands aside.)`);
  for (const p of crew) {
    const pl = plans[p.name]!;
    pl.me = [...pl.me, ["stay", null] as Act, ["stay", null] as Act, ["stay", null] as Act].slice(0, 3);
  }
  const by = (name: string | null): Thing | null => things.find((t) => t.name === name) ?? null;
  const wmHere = wmIn(s, idx), free: string[] = [];
  for (const p of crew) {
    const pl = plans[p.name]!;
    const cost = turnCharge(s, p, pl);
    p.boxes -= 1; p.turns += 1;                      // every turn fills a box, the free ones too
    p.trail?.push(onlyHiding(pl) ? TRAIL_HID : wmHere ? TRAIL_WATCHED : TRAIL_WORK);
    if (onlyHiding(pl)) { free.push(p.name); continue; }
    p.charge += cost;
    p.turnsIn[String(idx)] = (p.turnsIn[String(idx)] ?? 0) + 1;
  }
  const live: Beat = { wm: null, c: 0 };
  if (wmHere) {
    live.wm = s.wmRound.slice(0, 3).map((x) => Math.min(x, room.spots.length - 1));
    s.stats.wmPersonTurns += crew.length;
    out.push("THE NIGHT WATCHMAN IS IN THE ROOM.");
  }
  const wm = live.wm;
  const roughT = by(room.rough);
  const rough = roughT && roughT.t === "machine" && !roughT.gone ? roughT : null;
  let roughBeat = -1, roughDir = 0;
  if (rough) { const r = rngFor(s); roughBeat = r.randrange(3); roughDir = r.choice([-1, 1]); }
  const failedHide = new Set<string>();
  for (let c = 0; c < 3; c++) {
    live.c = c;
    out.push(`Beat ${c + 1}.` + (wm ? ` The watchman's torch is on ${atThe(room, wm[c]!)}.` : ""));
    if (TR) { TR.cur = []; TR.beats.push({ c, torch0: wm ? wm[c]! : null, torch: null, machines: [], people: [], ev: TR.cur, carry: {}, ring: 0, passkeys: 0 }); }
    const heldM = new Set<string>(), shield = new Map<string, Tender>(), stood = new Map<string, Tender>(), tookAny = new Set<string>();
    for (const p of crew) {                           // tenders whose act is in place as the beat starts
      const b = plans[p.name]!.bot, t = p.tender;
      if (!b || b[0] !== c) continue;
      if (b[1] === "lift") {
        if (!wm) { out.push(`The ${t.name} has nobody to lift a key from: the watchman is not in the room.`); evP(p, "lift.none", { tender: t.name }); }
        else if (t.silent > 0) {
          t.silent -= 1; s.passkeys += 1;
          out.push(`The ${t.name} slipped a key off the watchman's ring as he turned (tread ${t.silent} left). It is a pass key: it opens any one door, once.`);
          evP(p, "lift.ok", { tender: t.name, spot: p.spot, n: s.passkeys });
        } else {
          for (let cc = c; cc < 3; cc++) wm[cc] = p.spot;
          out.push(`The ${t.name} reached for the watchman's keys with no tread left, and they jingled. His torch comes round to ${atThe(room, p.spot)}.`);
          evP(p, "lift.jingle", { tender: t.name, spot: p.spot });
        }
      }
      if (b[1] === "shield") {
        const who = b[2] || p.name;
        if (!crew.some((q) => q.name === who && q.out === null)) out.push(`(The ${t.name} has nobody of that name to shield.)`);
        else if (t.took < t.plating) { shield.set(who, t); stood.set(who, t); }
        else { out.push(`The ${t.name} has no plating left and will not stand in front of anything else.`); evP(p, "shield.spent", { tender: t.name, spot: p.spot }); }
      }
      if (b[1] === "hold") {
        const m = by(b[2]);
        if (m && m.t === "machine") {
          const hev = (k: TraceKind) => evP(p, k, { tender: t.name, machine: m.name, mkind: m.kind, n: t.took, of: t.plating });
          if (t.took >= t.plating && t.motors <= m.push) { out.push(`The ${t.name} has no plating left and cannot hold the ${m.name}.`); hev("hold.spent"); }
          else if (t.motors > m.push) { heldM.add(m.name); out.push(`The ${t.name} held the ${m.name} where it stood.`); hev("hold.ok"); }
          else if (t.motors === m.push) { heldM.add(m.name); t.took += 1; out.push(`The ${t.name} held the ${m.name} where it stood, only just (plating ${t.took} of ${t.plating} used).`); hev("hold.just"); }
          else { t.took += 1; out.push(`The ${t.name} tried to hold the ${m.name} (push ${m.push}) and was shoved aside (plating ${t.took} of ${t.plating} used).`); hev("hold.shoved"); }
        }
      }
    }
    const at = new Map<number, Machine[]>(), where = new Map<string, number>();
    for (const m of things) {                         // machines move
      if (m.t !== "machine" || m.gone || heldM.has(m.name)) continue;
      let spM = m.round[c]!; m.off = false;
      if (m === rough && c === roughBeat) {
        spM += roughDir;
        if (spM < 0 || spM >= room.spots.length) spM -= 2 * roughDir;
        m.off = true;
      }
      at.set(spM, [...(at.get(spM) ?? []), m]);
      where.set(m.name, spM);
      if (m.off) ev({ k: "machine.rough", machine: m.name, mkind: m.kind, spot: spM, n: m.round[c] });
    }
    if (TR) {
      const prevB = TR.beats[TR.beats.length - 2];
      TR.beats[TR.beats.length - 1]!.machines = things.filter((m): m is Machine => m.t === "machine" && !m.gone).map((m) => ({
        name: m.name, kind: m.kind, held: heldM.has(m.name), off: !!m.off, fed: false,
        spot: where.get(m.name) ?? prevB?.machines.find((x) => x.name === m.name)?.spot ?? m.round[Math.max(0, c - 1)] ?? null,
      }));
    }
    const acts = new Map<string, Act>();
    for (const p of crew) if (p.out === null) acts.set(p.name, plans[p.name]!.me[c]!);
    // A punch card is fed from beside the machine as the beat starts, and the card stops it: it knocks nobody this beat and
    // leaves for another floor. The feeder stands at its spot, where any other machine there acts as it would.
    const fedNow = new Set<string>();
    for (const p of crew) {
      const [v, tg] = acts.get(p.name) ?? ["stay", null];
      const m = v === "feed" ? by(tg) : null;
      if (!m || m.t !== "machine" || m.gone) continue;
      const cd = pocketThing(p, "punch card");
      if (!cd) continue;
      const sp = where.get(m.name) ?? m.round[c]!;
      cd[0].splice(cd[0].indexOf(cd[1]), 1); m.gone = true; fedNow.add(p.name);
      if (at.has(sp)) at.set(sp, at.get(sp)!.filter((x) => x !== m));
      p.spot = sp;
      out.push(say(p, `{N} fed a punch card to the ${m.name} at ${atThe(room, sp)}, from beside it. The card stopped it, and it trundled off to another floor.`));
      evP(p, "feed.ok", { machine: m.name, mkind: m.kind, spot: sp });
      if (TR) { const tm = TR.beats[TR.beats.length - 1]!.machines.find((x) => x.name === m.name); if (tm) tm.fed = true; }
    }
    const occ = new Set<string>(), gettingIn = new Set<string>();   // cover: whoever is in one keeps it; then first choices; then any free
    for (const p of crew) {
      if (p.out) continue;
      const [v, tg] = acts.get(p.name)!;
      if (v === "hide" && p.cover && (tg === null || tg === p.cover)) occ.add(p.cover);
      else p.cover = null;
    }
    for (const pas of [1, 2]) for (const p of crew) {
      if (p.out) continue;
      const [v, tg] = acts.get(p.name)!;
      if (v !== "hide" || p.cover) continue;
      const opts = room.cover.filter((x) => !occ.has(x.name) && (pas === 2 || x.name === tg));
      if (opts.length) {
        const cv = opts[0]!; occ.add(cv.name); p.cover = cv.name; p.spot = cv.spot; gettingIn.add(p.name);
      } else if (pas === 2) {
        if (!failedHide.has(p.name)) { failedHide.add(p.name); if (wm) s.stats.hideFail += 1; }
        out.push(say(p, `{N} looked for cover and none was free. {N} {is} standing at ${atThe(room, p.spot)} in plain view.`));
        evP(p, "hide.none", { spot: p.spot, thing: tg });
      }
    }
    for (const p of crew) {                           // people act
      if (p.out) continue;
      let [verb, target] = acts.get(p.name)!;
      if (verb === "hide") {
        const isNew = gettingIn.has(p.name);
        if (p.cover && isNew && wm && wm[c] === p.spot) { shownOut(s, p, room, p.spot, out, `, getting into the ${p.cover}`); continue; }
        if (p.cover) { if (isNew) { out.push(say(p, `{N} got into the ${p.cover} at ${atThe(room, p.spot)}.`)); evP(p, "hide.in", { spot: p.spot, thing: p.cover }); } continue; }   // in cover: nothing can knock, rob or find you
        verb = "stay"; target = null;
      }
      let sp: number | null = null;
      const tt = by(target);
      if (!(VERBS as readonly string[]).includes(verb)) { verb = "stay"; target = null; }
      if (["read", "search", "operate", "stamp", "sign"].includes(verb)) {
        if (tt && tt.t !== "machine") sp = tt.spot;
        else { out.push(`(There is no '${target}' here to ${verb}. Nothing happened.)`); evP(p, "act.nothing", { thing: target }); verb = "stay"; target = null; }
      }
      if (verb === "memo") {
        const desk = by("director's desk");
        if (desk && desk.t === "box") sp = desk.spot;
        else { out.push("(There is no department head's desk in this room to stamp a form at.)"); evP(p, "act.nothing", { thing: target }); verb = "stay"; target = null; }
      }
      if (verb === "take") {
        const a = findNamed(room.floor, target);
        if (a) sp = a.spot ?? 1;
        else { out.push("(There is no such thing on the floor.)"); evP(p, "act.nothing", { thing: target }); verb = "stay"; target = null; }
      }
      if (verb === "shoulder") sp = room.spots.length - 1;
      if (verb === "feed" && !fedNow.has(p.name)) {
        out.push(tt && tt.t === "machine" && !tt.gone ? say(p, "{N} {has} no punch card.") : tt && tt.t === "machine" ? `(The ${tt.name} has gone already.)` : "(There is no such machine here.)");
        evP(p, "feed.nocard", { machine: tt && tt.t === "machine" ? tt.name : undefined, spot: p.spot });
        verb = "stay"; target = null;
      }
      if (verb === "stay" && target !== null && room.spots.includes(target)) sp = room.spots.indexOf(target);
      if (sp !== null) p.spot = sp;
      sp = p.spot;
      if (wm && wm[c] === sp) { shownOut(s, p, room, sp, out); continue; }
      let stopped = false;
      for (const m of at.get(sp) ?? []) {
        if (!m.off) s.known[`${idx}:${m.name}:c${c}`] = sp;
        const g = shield.get(p.name);
        if (m.kind === "shut") {
          if (["search", "stamp", "sign", "shoulder", "memo"].includes(verb)) { out.push(say(p, `The ${m.name} was standing at ${atThe(room, sp)}. {N} could not get near it.`)); evP(p, "shut.blocked", { machine: m.name, mkind: m.kind, spot: sp, thing: target }); stopped = true; }
          continue;
        }
        if (m.kind === "take" && !p.hands.some((a) => a.paper)) { out.push(say(p, `The ${m.name} was running at ${atThe(room, sp)}. {N} had no paper in hand for it to take.`)); evP(p, "take.nopaper", { machine: m.name, mkind: m.kind, spot: sp }); continue; }
        if (g) {
          g.took += 1; tookAny.add(p.name);
          out.push(say(p, `The ${m.name} came through ${atThe(room, sp)}. The ${g.name} was in front of {n} and took it (plating ${g.took} of ${g.plating} used).`));
          evP(p, "shield.took", { machine: m.name, mkind: m.kind, spot: sp, tender: g.name, n: g.took, of: g.plating });
          if (g.took >= g.plating) shield.delete(p.name);
          continue;
        }
        if (m.kind === "take") {
          const paper = p.hands.find((a) => a.paper)!;
          p.hands.splice(p.hands.indexOf(paper), 1);
          out.push(say(p, `The ${m.name} was running at ${atThe(room, sp)} and took ${worth(paper)} out of {ns} hand. It is gone.`));
          evP(p, "take.paper", { machine: m.name, mkind: m.kind, spot: sp, thing: paper.name, items: [paper.name], n: paid(paper.value) });
          continue;
        }
        evP(p, "knock.flat", { machine: m.name, mkind: m.kind, spot: sp, items: artNames(p.hands) });
        for (const a of p.hands) { a.spot = sp; a.left = p.name; }
        const n = p.hands.length;
        room.floor.push(...p.hands); p.hands = [];
        s.stats.knocks += 1; p.knocks = (p.knocks ?? 0) + 1;
        out.push(say(p, `The ${m.name} came through ${atThe(room, sp)}` + (m.off ? ", running rough and a spot off its round," : "") + " and knocked {n} flat" + (n ? ", scattering everything in hand." : ".") + " {N} lost this beat."));
        noise(s, idx, out, live, null, sp); stopped = true;
      }
      if (stopped || verb === "stay") continue;
      if (verb === "read" && tt && tt.t === "read") {
        tt.read = true;
        const m = by(tt.of) as Machine;
        m.round.forEach((s2, cc) => { s.known[`${idx}:${m.name}:c${cc}`] = s2; });
        out.push(say(p, `{N} read the ${target}: the ${m.name} is at ${roundText(room, m)}.`));
        evP(p, "read.ok", { thing: target, machine: m.name, mkind: m.kind, spot: tt.spot });
      } else if (verb === "operate" && tt && tt.t === "clock") {
        if (!tt.punched.includes(p.name)) tt.punched.push(p.name);
        out.push(say(p, "{N} punched the time clock."));
        evP(p, "clock.punched", { thing: tt.name, spot: tt.spot });
        for (const bx of boxesOf(room)) checkOpen(s, idx, bx, out);
      } else if ((verb === "stamp" || verb === "sign") && tt && tt.t === "box") {
        const bx = tt;
        if (bx.open) { out.push(say(p, `The ${target} is not sealed. {N} did nothing.`)); evP(p, "seal.notsealed", { thing: bx.name, spot: bx.spot }); continue; }
        if (verb === "stamp") {
          const st = pocketThing(p, "stamp");
          if (!st) { out.push(say(p, "{N} {has} no stamp.")); evP(p, "stamp.nostamp", { thing: bx.name, spot: bx.spot }); continue; }
          if (bx.wants.includes("stamp") && !bx.stamped) {
            st[0].splice(st[0].indexOf(st[1]), 1); bx.stamped = p.name; out.push(say(p, `{N} stamped the seal on the ${target}.`)); evP(p, "stamp.ok", { thing: bx.name, spot: bx.spot });
          } else if (bx.wants.includes("two") && !bx.pair && bx.sigs.length < 2 && !bx.sigs.includes("a counter-stamp")) {
            st[0].splice(st[0].indexOf(st[1]), 1); bx.sigs.push("a counter-stamp"); out.push(say(p, `{N} counter-stamped the ${target} in place of a second signature.`)); evP(p, "stamp.counter", { thing: bx.name, spot: bx.spot });
          } else { out.push(say(p, `The seal on the ${target} has no use for a stamp now. {N} keep{s} it.`)); evP(p, "stamp.nouse", { thing: bx.name, spot: bx.spot }); continue; }
        } else {
          if (!bx.wants.includes("two")) { out.push(`The seal on the ${target} does not ask for signatures.`); evP(p, "sign.nosig", { thing: bx.name, spot: bx.spot }); continue; }
          if (bx.sigs.includes(p.name)) { out.push(say(p, `{N} {has} already signed for the ${target}. It needs a second ${bx.pair ? "visitor's signature on tonight's docket" : "person, or a stamp"}.`)); evP(p, "sign.already", { thing: bx.name, spot: bx.spot }); continue; }
          if (bx.sigs.length >= 2) { out.push(`The ${target} has both its signatures.`); evP(p, "sign.full", { thing: bx.name, spot: bx.spot }); continue; }
          bx.sigs.push(p.name); out.push(say(p, `{N} signed for the ${target}.`)); evP(p, "sign.ok", { thing: bx.name, spot: bx.spot, n: bx.sigs.length, of: 2 });
        }
        if (!bx.by.includes(p.name)) bx.by.push(p.name);
        checkOpen(s, idx, bx, out);
      } else if (verb === "search" && tt && tt.t === "box") {
        const bx = tt;
        checkOpen(s, idx, bx, out);
        if (!bx.open) { out.push(say(p, `{N} tried the ${target}. Its seal still needs: ${missing(s, idx, bx).join(", ")}.`)); evP(p, "search.sealed", { thing: bx.name, spot: bx.spot, items: missing(s, idx, bx) }); continue; }
        if (bx.searched >= bx.layers.length) { out.push(say(p, `{N} searched the ${target}: empty.`)); evP(p, "search.empty", { thing: bx.name, spot: bx.spot }); continue; }
        const layer = bx.layers[bx.searched]!; bx.searched += 1;
        for (const a of [...layer].sort((x, y) => y.value - x.value)) { a.spot = bx.spot; pickUp(s, p, a, out, room); }
      } else if (verb === "take") {
        const a = findNamed(room.floor, target);
        if (a) { room.floor.splice(room.floor.indexOf(a), 1); pickUp(s, p, a, out, room); }
      } else if (verb === "shoulder" && room.door) {
        room.shoulders.push(p.name);
        evP(p, "shoulder.push", { spot: sp, n: room.door.force });
      } else if (verb === "memo") {                   // ADDED: the book's Memos. A form, a stamp, the head's desk.
        const form = findNamed(carried(p), target);
        const st = pocketThing(p, "stamp");
        if (!form || !form.memo) { out.push(say(p, "{N} {has} no such form.")); evP(p, "memo.fail", { spot: sp }); }
        else if (form.stamped) { out.push(`The ${form.name} is stamped already.`); evP(p, "memo.fail", { spot: sp, thing: form.name }); }
        else if (!st) { out.push(say(p, "{N} {has} no stamp.")); evP(p, "memo.fail", { spot: sp, thing: form.name }); }
        else {
          st[0].splice(st[0].indexOf(st[1]), 1); form.stamped = true;
          out.push(say(p, `{N} stamped the ${form.name} at the director's desk. It is a memo once it reaches the out-tray: send it up a tube or carry it out.`));
          evP(p, "memo.ok", { spot: sp, thing: form.name });
        }
      }
    }
    for (const [who, t] of stood) {                   // a shield that was in place and had nothing to take
      if (!tookAny.has(who) && P(s, who).out === null) { out.push(say(P(s, who), `The ${t.name} stood in front of {n} on this beat. Nothing came, and no plating was used.`)); evP(P(s, who), "shield.stood", { tender: t.name, spot: P(s, who).spot }); }
    }
    /**
     * Who helps a tender (named by its own name or its owner's) or a person at the shoulder on this beat: anyone whose act is
     * help, naming them. As in the paper model, a helper knocked flat on that beat still counts. Unsettled: a knock loses the beat, so perhaps it should not.
     */
    const helping = (names: string[]) => crew.filter((q) => { const a = plans[q.name]!.me[c]!; return q.out === null && a[0] === "help" && a[1] !== null && names.includes(a[1]); });
    // The far door takes everyone's force on a beat together: shoulders, tenders forcing or jacking it, and those helping them.
    const atDoor: { p: Person; jack: boolean }[] = [];
    for (const p of crew) {                           // tenders that act after the people
      const b = plans[p.name]!.bot, t = p.tender;
      if (!b || b[0] !== c || b[1] === "shield" || b[1] === "hold" || b[1] === "lift") continue;
      const verb = b[1], target = b[2], tb = by(target);
      const helpers = helping([t.name, p.name]).length;
      if (verb === "force") {
        if (target === "door" && room.door) atDoor.push({ p, jack: false });
        else if (tb && tb.t === "box" && !tb.open && tb.brute.force !== undefined) {
          noise(s, idx, out, live, t, p.spot);
          if (t.motors + helpers >= tb.brute.force) { out.push(`The ${t.name} forced the ${target}.`); evP(p, "force.ok", { tender: t.name, thing: tb.name, spot: tb.spot, n: t.motors + helpers, of: tb.brute.force }); brokenOpen(tb, out); }
          else { out.push(`The ${t.name} heaved at the ${target} (force ${tb.brute.force}) and it held.`); evP(p, "force.held", { tender: t.name, thing: tb.name, spot: tb.spot, n: t.motors + helpers, of: tb.brute.force }); }
        } else { out.push(`The ${t.name} found nothing there that force would open.`); evP(p, "force.nothing", { tender: t.name, thing: target, spot: p.spot }); }
      } else if (verb === "tool") {
        if (t.uses <= 0 || !t.tool) { out.push(`The ${t.name} has no tool to use.`); evP(p, "tool.none", { tender: t.name, spot: p.spot }); continue; }
        if (t.tool === "saw") {
          if (target === "door" && room.door) {
            evP(p, "saw.door", { tender: t.name, spot: room.spots.length - 1, n: t.uses - 1 });
            t.uses -= 1; noise(s, idx, out, live, t, p.spot); room.door = null; out.push(`The ${t.name} sawed the lock out of the far door.`);
          } else if (tb && tb.t === "box" && tb.brute.cut !== undefined && !tb.open) {
            t.uses -= 1; noise(s, idx, out, live, t, p.spot); tb.cuts += 1;
            if (tb.cuts >= tb.brute.cut) { out.push(`The ${t.name} sawed through the ${target}. It is open.`); evP(p, "saw.through", { tender: t.name, thing: tb.name, spot: tb.spot, n: tb.cuts, of: tb.brute.cut }); brokenOpen(tb, out); }
            else { out.push(`The ${t.name} sawed at the ${target}. One more cut will do it.`); evP(p, "saw.cut", { tender: t.name, thing: tb.name, spot: tb.spot, n: tb.cuts, of: tb.brute.cut }); }
          } else { out.push("A saw is no use on that."); evP(p, "saw.nouse", { tender: t.name, thing: target, spot: p.spot }); }
        } else if (t.tool === "jack") {
          if (target === "door" && room.door) { t.uses -= 1; atDoor.push({ p, jack: true }); }
          else if (tb && tb.t === "box" && tb.brute.force !== undefined && !tb.open) {
            t.uses -= 1;
            if (t.motors + 2 + helpers >= tb.brute.force) { out.push(`The ${t.name} jacked the ${target} open without a sound.`); evP(p, "jack.ok", { tender: t.name, thing: tb.name, spot: tb.spot, n: t.motors + 2 + helpers, of: tb.brute.force }); brokenOpen(tb, out); }
            else { out.push(`The ${t.name}'s jack was not enough for the ${target}.`); evP(p, "jack.short", { tender: t.name, thing: tb.name, spot: tb.spot, n: t.motors + 2 + helpers, of: tb.brute.force }); }
          } else { out.push("A jack is no use on that."); evP(p, "jack.nouse", { tender: t.name, thing: target, spot: p.spot }); }
        } else {
          const after = hunted(s);
          if (after) { out.push(`The ${t.name} did not sound its horn: the watchman is looking for ${after.you ? "you" : after.name} and nothing turns him.`); evP(p, "horn.hunted", { tender: t.name, spot: p.spot }); continue; }
          t.uses -= 1;
          const n = target !== null && /^\d+$/.test(target) ? Number(target) : 0;
          const tgt = n < s.rooms.length ? n : 0;
          s.divert = tgt; s.wait = HORN_LISTEN;
          out.push(`The ${t.name} threw its voice down the corridor. The watchman (${wmWhere(s)}) will go to room ${tgt} and listen there for ${HORN_LISTEN} ticks.`);
          evP(p, "horn.ok", { tender: t.name, spot: p.spot, room: tgt, n: HORN_LISTEN });
        }
      } else if (verb === "carry") {
        const a = findNamed(room.floor, target);
        if (a && a.hands === 1 && t.load.length < t.frame) { room.floor.splice(room.floor.indexOf(a), 1); delete a.putBy; delete a.left; t.load.push(a); out.push(`The ${t.name} picked up ${worth(a)}.`); evP(p, "carry.ok", { tender: t.name, thing: a.name, spot: a.spot ?? p.spot, n: paid(a.value) }); }
        else { out.push(`The ${t.name} could not pick that up` + (a && a.hands !== 1 ? ": it carries one-hand articles only." : a ? ": its frame is full." : ": there is no such thing on the floor.")); evP(p, "carry.no", { tender: t.name, thing: a?.name ?? null, spot: a?.spot ?? p.spot }); }
      }
    }
    if (room.door && (room.shoulders.length || atDoor.length)) {
      const e = doorPush(crew.filter((q) => room.shoulders.includes(q.name)), atDoor, (names) => helping(names));
      const f = room.door.force;
      // Loud unless the only force is tenders whose tread takes it (a jack makes no sound).
      const forcers = atDoor.filter((x) => !x.jack).map((x) => x.p.tender);
      if (room.shoulders.length || forcers.some((t) => t.silent <= 0)) noise(s, idx, out, live, null, room.shoulders.length ? room.spots.length - 1 : atDoor[0]!.p.spot);
      else for (const t of forcers) noise(s, idx, out, live, t, null);
      if (e.force >= f) room.door = null;
      out.push(`${e.parts.join(", ")}: force ${e.force} against the far door's ${f}, ` + (e.force >= f ? "and it gave. The door is open." : "and it held."));
      ev({ k: e.force >= f ? "door.gave" : "door.held", spot: room.spots.length - 1, n: e.force, of: f, items: e.parts });
    }
    room.shoulders = [];
    if (TR) {
      const b = TR.beats[TR.beats.length - 1]!;
      b.torch = wm ? wm[c]! : null;
      b.people = crew.map((q) => {
        const a = plans[q.name]!.me[c] ?? (["stay", null] as Act), bt = plans[q.name]!.bot;
        return { name: q.name, you: q.you, spot: q.spot, cover: q.cover, verb: a[0], target: a[1], out: q.out, bot: bt && bt[0] === c ? bt : null, tender: q.tender.name };
      });
      Object.assign(b, trCarry(s, crew));
      TR.cur = TR.post;
    }
  }
  for (const m of things) if (m.t === "machine") delete m.off;
  for (const n of free) { const q = P(s, n); if (q.out === null) { out.push(say(q, "({N} did nothing but keep out of sight: no charge, but it was a turn and filled a box of {ns} card.)")); evP(q, "turn.free"); } }
  rollRough(s, idx);
  tick(s, out);
  if (TR) { TR.watchTo = s.watch; TR.cur = undefined; }
  return out;
}

// ---- walking

export interface Done { ok: boolean; text: string[] }
const no = (t: string): Done => ({ ok: false, text: [t] });

export function doorText(s: Visit, idx: number): string {
  const d = s.rooms[idx]!.door!;
  const key = hasKey(s, idx) ? "its key is on the ring" : d.elsewhere !== null ? `its key is kept in room ${d.elsewhere}` : "its key is somewhere in this room";
  return `door shut: force ${d.force}; ${key}; or a saw, a jack, or a pass key`;
}
/** Charge a walk into room j would cost: 2 for a room this person has not been in. */
export function walkCharge(p: Person, j: number): number { return p.entered.includes(j) ? 0 : CH_ROOM; }
/**
 * Walk one room: `to` is a room in this room's exits, or "back". `useKey` spends a pass key on a shut door. `trace` (ADDED), when
 * given, is filled with what the walk did (its events in `pre`, the watchman's rooms in watchFrom and watchTo); it changes nothing.
 */
export function go(s: Visit, names: string[], to: number | "back", useKey = false, trace?: Trace): Done {
  const was = TR;
  TR = trace ?? null;
  if (TR) TR.watchFrom = s.watch;
  try { const d = goOn(s, names, to, useKey); if (TR) TR.watchTo = s.watch; return d; } finally { TR = was; }
}
function goOn(s: Visit, names: string[], to: number | "back", useKey: boolean): Done {
  const ps = names.map((n) => P(s, n)), idx = ps[0]!.room, room = s.rooms[idx]!;
  if (ps.some((p) => p.room !== idx || p.out)) return no("Those people are not together.");
  if (wmIn(s, idx)) return no("The watchman is in this room, and nobody walks out of a room he is in. Play a turn here; he moves on when it is over.");
  const hu = heldUp(s, idx);
  if (hu) return no(hu);
  let j: number, msg = "";
  if (to === "back") {
    if (room.back === null) return no("Nowhere to go back to.");
    j = room.back;
  } else {
    j = to;
    if (!room.exits.includes(j)) return no("No such way on from here.");
    if (j !== 7 && room.door !== null) {
      if (hasKey(s, idx)) { room.door = null; msg = "Its key is on the ring. The door is open and stays open. "; }
      else if (useKey) {
        if (s.passkeys <= 0) return no("There is no pass key on the ring.");
        s.passkeys -= 1; room.door = null; msg = `A pass key opens the door and stays in the lock (${s.passkeys} left). The door stays open. `;
      } else return no("The far " + doorText(s, idx) + ".");
    }
  }
  const was = s.watch, back = to === "back";
  // Walking on, you come in at the first spot; walking back, at the door you came through.
  const door = !back ? 0 : idx === 7 ? 1 : s.rooms[j]!.spots.length - 1;
  for (const p of ps) {
    p.room = j; p.spot = door; p.cover = null;
    p.trail?.push(j);
    if (!p.entered.includes(j)) { p.entered.push(j); p.charge += CH_ROOM; }
    if (p.boxes > 0) { p.boxes -= 1; p.walks += 1; }       // every room walked into fills a box
    else p.overWalks += 1;
  }
  if (!s.seen.includes(j)) s.seen.push(j);
  if (TR) { TR.room = j; for (const p of ps) { TR.start[p.name] = { spot: door, cover: null }; evP(p, "walk.in", { room: j, n: idx, spot: door }); } }
  const note: string[] = [];
  if (s.wet?.includes(j)) {                              // ADDED: standing water. Wading in is a noise, unless a tender's tread takes it.
    note.push(say(ps[0]!, `Room ${j} stands in water, and {n} wade{s} in.`));
    evP(ps[0]!, "walk.wade", { room: j });
    noise(s, j, note, null, ps[0]!.tender);
  }
  lampSees(s, j);
  const moved: Record<string, number> = {};
  for (const p of ps) moved[p.name] = idx;
  tick(s, note, moved);
  const left = ps.filter((p) => p.out === null);
  const text = [msg + `Room ${j}, the ${s.rooms[j]!.name}.`];
  if (was === j && j !== 0 && s.watch === idx && left.length) { text.push(say(left[0]!, "{N} passed the watchman in the doorway. He took no notice.")); evP(left[0]!, "watch.doorway", { room: j }); }
  text.push(...note);
  if (wmIn(s, j) && left.length) text.push("THE WATCHMAN IS IN THIS ROOM. Nobody walks out until a turn has been played here.");
  return { ok: true, text };
}

/** What a walk would leave a visitor with, before it is taken. */
export interface WalkPreview {
  /** Whether the walk can be taken now, and if not, why (the refusal `go` would give). */
  ok: boolean; why: string | null;
  /** The room walked into, and the charge the walk takes from this visitor (2 for a room not been in before). */
  to: number; charge: number;
  /** Boxes left on the card after the walk. */
  boxes: number;
  /** Walks from the room walked into to the nearest lift by an open way (99 if every way is shut). */
  walksOut: number;
  /** After the walk the watchman is in that room, so a turn must be played there before anyone leaves it. */
  watchman: boolean;
  /** A turn can be played there: the card is not full. */
  turn: boolean;
  /** Boxes left after walking straight out from there, less a turn if he is there: the time card's "turns to spare". Below 0, too few to walk out. */
  spare: number;
  /**
   * Certain overtime: the walk fills the card, or there are too few boxes left to walk out from there. Not said of a walk that
   * ends on a lift landing the visitor can leave by at once (leaving takes no box), whatever the card has left.
   */
  overtime: boolean;
  /** The walk leaves only the boxes to walk out from there and none for a turn (and it does not end in overtime). */
  noTurn: boolean;
  /** The walk ends in being shown out: the card fills under his eye, or one on overtime meets him. */
  shownOut: boolean;
  /** What the walk would print, for a screen that wants to show it. */
  text: string[];
}
/**
 * Before a walk: what it would leave visitor p with. It plays the walk on a copy of the visit (so a wade, a key, the doorway and
 * the watchman's tick are all as they would be) and leaves the visit untouched. `names` is everyone walking (p by default; a
 * pair on KEEP WITH ME walk together on one tick).
 */
export function walkPreview(s: Visit, p: Person, to: number | "back", useKey = false, names: string[] = [p.name]): WalkPreview {
  const c = JSON.parse(JSON.stringify(s)) as Visit, q = P(c, p.name);
  const j = to === "back" ? s.rooms[p.room]!.back ?? p.room : to;
  const charge = walkCharge(p, j);
  const d = go(c, names.includes(p.name) ? names : [p.name, ...names], to, useKey);
  if (!d.ok) return { ok: false, why: d.text[0] ?? null, to: j, charge: 0, boxes: p.boxes, walksOut: walksOut(s, p.room), watchman: wmIn(s, p.room), turn: p.boxes > 0, spare: p.boxes - walksOut(s, p.room), overtime: p.over, noTurn: false, shownOut: false, text: d.text };
  const w = walksOut(c, q.room), there = q.out === null && wmIn(c, q.room), spare = q.boxes - w - (there ? 1 : 0);
  // A lift landing with the watchman elsewhere is left at once, for no box: a card that fills on the walk there is no overtime.
  const outAtOnce = q.out === null && liftsOf(c).includes(q.room) && !there;
  const overtime = (q.over || spare < 0) && !outAtOnce;
  return { ok: true, why: null, to: j, charge, boxes: q.boxes, walksOut: w, watchman: there, turn: q.out === null && q.boxes > 0, spare,
    overtime, noTurn: q.out === null && !overtime && spare <= 0, shownOut: q.out === "shown out", text: d.text };
}

// ---- free things

function mine(p: Person, id: string, only?: (a: Art) => boolean): [Art[], Art] | null {
  for (const src of [p.hands, p.pockets, p.tender.load]) {
    const a = findNamed(only ? src.filter(only) : src, id);
    if (a) return [src, a];
  }
  return null;
}
/** Leave something on the landing shelf, or on the floor where you stand. */
export function drop(s: Visit, p: Person, id: string): Done {
  const room = s.rooms[p.room]!, m = mine(p, id);
  if (!m) return no("You are not carrying that.");
  const [src, a] = m;
  if (room.shelf) {
    if (room.shelf.length >= SHELF) return no(`The shelf is full (${SHELF} things). Take something off it first.`);
    src.splice(src.indexOf(a), 1); room.shelf.push(a);
    return { ok: true, text: [say(p, `{N} left ${worth(a)} on the landing shelf (${room.shelf.length} of ${SHELF} places used).`)] };
  }
  src.splice(src.indexOf(a), 1); a.spot = p.spot; a.putBy = p.name; room.floor.push(a);
  return { ok: true, text: [say(p, `{N} put down ${worth(a)} at ${atThe(room, p.spot)}, to make room. It stays in the room.`)] };
}
/** Move something between hands and the tender (or a stamp from a hand to a pocket). */
export function load(s: Visit, p: Person, id: string): Done {
  const t = p.tender, a = findNamed(p.hands, id);
  if (a && a.hands === 0) {
    if (p.pockets.length >= POCKETS) return no("Both pockets are full, so it stays in your hand.");
    p.hands.splice(p.hands.indexOf(a), 1); p.pockets.push(a);
    return { ok: true, text: [say(p, `{N} pocket{s} the ${a.name}.`)] };
  }
  if (a && a.hands === 1 && t.load.length < t.frame) { p.hands.splice(p.hands.indexOf(a), 1); t.load.push(a); return { ok: true, text: [`The ${t.name} takes ${worth(a)}.`] }; }
  const b = findNamed(t.load, id);
  if (b && held(p) + 1 <= HANDS) { t.load.splice(t.load.indexOf(b), 1); p.hands.push(b); return { ok: true, text: [say(p, `{N} take{s} ${worth(b)} back in hand.`)] }; }
  if (a && a.hands === 2) return no("The prize does not go on a tender.");
  if (a) return no(`The ${t.name} is carrying all it can (${t.load.length} of ${t.frame}).`);
  if (b) return no("You have no hand free to take it back.");
  return no("You are not holding that, and it is not on your tender.");
}
/** The chore after every turn, in one command: stamps to pockets, hands onto the tender, dearest first. */
export function stow(s: Visit, p: Person): Done {
  const text: string[] = [];
  for (const a of p.hands.filter((x) => x.hands === 0)) { const d = load(s, p, `#${a.id}`); if (d.ok) text.push(...d.text); }
  for (const a of p.hands.filter((x) => x.hands === 1).sort((x, y) => y.value - x.value)) { const d = load(s, p, `#${a.id}`); if (d.ok) text.push(...d.text); }
  return text.length ? { ok: true, text } : no("Nothing in hand that the tender has room for.");
}
export function leave(s: Visit, p: Person): Done {
  const room = s.rooms[p.room]!;
  if (!liftsOf(s).includes(p.room)) {
    const ways = liftWalks(s, p.room).map((w) => `${num(w.walks, "walk")} to room ${w.lift}` + (w.open ? "" : " (a door on the way is shut)")).join(", or ");
    return no(liftsOf(s).length === 1 ? `You leave by the lift, and there is one lift on this floor: ${ways}.` : `You leave by a lift, and the lifts are on the landings: ${ways}.`);
  }
  if (wmIn(s, p.room)) return no("The watchman is on this landing. Play a turn here first; he moves on when it is over.");
  p.out = "walked out"; p.cover = null;
  const text = [say(p, "{N} walk{s} out by the lift.")];
  if (s.auditCash) {
    // ADDED: the book's Audit clerk. Cash in a hand is taken at the lift; cash on the tender passes.
    const cash = p.hands.filter((a) => a.name === "petty cash");
    if (cash.length) {
      p.hands = p.hands.filter((a) => a.name !== "petty cash");
      text.push(say(p, `The Audit clerk at the lift counted the cash in {ns} hand, ${cr(cash.reduce((n, a) => n + a.value, 0))}, and kept it. Cash on a tender is not his business.`));
    }
  }
  return { ok: true, text };
}
/** Up the tube: 3 a person from each landing. What is marked p or t goes, nothing else. */
export function tube(s: Visit, p: Person, ids: string[]): Done {
  const room = s.rooms[p.room]!;
  if (room.kind !== "landing") return no("The tubes are on the landings.");
  const used = p.tubed[String(p.room)] ?? 0, sent: string[] = [], not: string[] = [];
  for (const id of ids) {
    const m = mine(p, id, (x) => x.tube);
    if (!m) { const x = mine(p, id); not.push(x ? `${worth(x[1])} (${kindOf(x[1])} does not fit the tube)` : "something not carried"); }
    else if (used + sent.length >= tubeOf(s)) not.push(`${worth(m[1])} (this landing's tube has had its ${tubeOf(s)})`);
    else { m[0].splice(m[0].indexOf(m[1]), 1); p.sent.push(m[1]); sent.push(worth(m[1])); }
  }
  p.tubed[String(p.room)] = used + sent.length;
  const text = (sent.length ? `Sent up the tube: ${sent.join(", ")}.` : "Nothing went up the tube.") + (not.length ? ` Did not go: ${not.join("; ")}.` : "")
    + ` ${tubeOf(s) - p.tubed[String(p.room)]!} more will go from this landing.`;
  return { ok: sent.length > 0, text: [text] };
}
/**
 * The landing clock: CLOCK_ADDS (or the department's figure) more boxes on this visitor's own card, once for each visitor. In a
 * pair each has a card, each may punch it once, and a punch adds to the puncher's card only. Every line names whose card.
 */
export function punchClock(s: Visit, p: Person): Done {
  if (s.rooms[p.room]!.kind !== "landing") return no("The clock is on the second landing.");
  if (p.room === 0) return no(say(p, "The clock by the lift is the one {n} clocked in on."));
  if (p.clocked.includes(p.room)) return no(say(p, "{N} {has} already punched this clock: it adds to {ns} card once."));
  if (p.boxes <= 0) return no(say(p, "{Ns} card is full, and a full card cannot be punched. {N} {is} on overtime: leave."));
  p.clocked.push(p.room); p.boxes += clockAddsOf(s);
  return { ok: true, text: [say(p, `{N} punched the landing clock: ${clockAddsOf(s)} more boxes on {ns} card, which has ${num(p.boxes, "box")} left.`)] };
}
/** The board on a landing: the watchman's book. From then on his torch is shown before you plan. */
export function board(s: Visit, p: Person): Done {
  if (s.rooms[p.room]!.kind !== "landing") return no("The board is on a landing.");
  if (s.noBook) return no("The relief watchman keeps no book. Where his torch falls is not known beforehand.");
  s.book = true;
  return { ok: true, text: ["The watchman's book hangs by the board. From now on, when he is in a room with you, you see which spot his torch falls on at each beat."] };
}
/** Take something off the landing shelf. (Putting something on it is `drop` on a landing.) */
export function offShelf(s: Visit, p: Person, id: string): Done {
  const room = s.rooms[p.room]!;
  if (!room.shelf) return no("The shelf is on a landing.");
  const a = findNamed(room.shelf, id);
  if (!a) return no("Not on the shelf.");
  if (roomFor(p, a) === null) return no(`No room for ${worth(a)}. It stays on the shelf.`);
  room.shelf.splice(room.shelf.indexOf(a), 1);
  const out: string[] = [];
  pickUp(s, p, a, out, room);
  return { ok: true, text: out };
}
/** One thing that may (or may not) be handed from one visitor to another, and where it would go. */
export interface Handable { art: Art; from: "hands" | "pockets"; to: "hands" | "pockets" | null; ok: boolean; why: string }
/**
 * Where `to` would put `a` if handed it: a pocket for a stamp, punch card or key, else a free hand; a hand for anything else;
 * both hands for the prize. Never onto the tender (the receiver can stow it after).
 */
function handRoom(to: Person, a: Art): "hands" | "pockets" | null {
  if (a.hands === 0) return to.pockets.length < POCKETS ? "pockets" : held(to) < HANDS ? "hands" : null;
  return held(to) + a.hands <= HANDS ? "hands" : null;
}
/** Why nothing at all can pass between the two just now, or null when they can hand things over. */
function handBar(s: Visit, from: Person, to: Person): string | null {
  if (from === to) return "Nobody hands a thing to themselves.";
  if (from.out !== null) return say(from, "{N} {is} not inside.");
  if (to.out !== null) return say(to, "{N} {is} not inside.");
  if (from.room !== to.room) return say(to, `{N} {is} in room ${to.room}, not here: a thing is handed over in the same room.`);
  return null;
}
/**
 * For the screen: everything `from` holds in hand or pocket, each with whether it may be handed to `to` now, where it would
 * go, and why not. Empty when `from` carries nothing in hand or pocket. Between turns, free, and no tick.
 */
export function handable(s: Visit, from: Person, to: Person): Handable[] {
  const bar = handBar(s, from, to);
  const name = to.you ? "you" : to.name;
  return [...from.hands.map((a) => [a, "hands"] as const), ...from.pockets.map((a) => [a, "pockets"] as const)].map(([a, src]) => {
    const where = handRoom(to, a);
    const why = bar ?? (where === null
      ? a.hands === 2 ? `the prize takes both hands, and ${name} ${to.you ? "have" : "has"} ${num(held(to), "hand")} full`
        : a.hands === 0 ? `${name} ${to.you ? "have" : "has"} no free pocket or hand`
        : `${name} ${to.you ? "have" : "has"} no free hand`
      : where === "pockets" ? `into ${to.you ? "your" : `${to.name}'s`} pocket` : `into ${to.you ? "your" : `${to.name}'s`} ${a.hands === 2 ? "hands" : "hand"}`);
    return { art: a, from: src, to: bar ? null : where, ok: !bar && where !== null, why };
  });
}
/**
 * Hand one thing (by "#id" or name, as `drop` takes it) from `from`'s hands or pockets to `to`'s, between turns. Both must be
 * inside and in the same room, and `to` must have room of the right kind: a pocket or hand for a stamp, a card or a key, a hand
 * for anything else, both hands for the prize. Free, and no tick passes. Whoever carries a thing out keeps it.
 */
export function handOver(s: Visit, from: Person, to: Person, id: string): Done {
  const bar = handBar(s, from, to);
  if (bar) return no(bar);
  const m = pocketOrHand(from, id);
  if (!m) return no(say(from, "{N} {is} not holding that in hand or pocket.") + (findNamed(from.tender.load, id) ? say(from, ` It is on {ns} tender: take it back in hand first.`) : ""));
  const [src, a] = m, h = handable(s, from, to).find((x) => x.art === a)!;
  if (!h.ok) return no(`${worth(a)} cannot be handed over: ${h.why}.`);
  src.splice(src.indexOf(a), 1);
  (h.to === "pockets" ? to.pockets : to.hands).push(a);
  const toName = to.you ? "you" : to.name;
  return { ok: true, text: [say(from, `{N} handed ${worth(a)} to ${toName}, ${h.why}.`)] };
}
function pocketOrHand(p: Person, id: string): [Art[], Art] | null {
  for (const src of [p.hands, p.pockets]) { const a = findNamed(src, id); if (a) return [src, a]; }
  return null;
}

// ---- pay and the paperwork

export function pay(p: Person): number {
  let v = p.sent.reduce((n, a) => n + a.value, 0) + p.wages;
  if (p.out === "walked out") v += carried(p).reduce((n, a) => n + a.value, 0);
  return v;
}
/** Everything this person has brought out: up the tube, and (if they walked out) what they carried. */
export function broughtOut(p: Person): Art[] { return [...p.sent, ...(p.out === "walked out" ? carried(p) : [])]; }
export function howLeft(p: Person): string { return p.out === "walked out" ? (p.over ? "walked out on overtime" : "walked out") : p.out === "shown out" ? "shown out by the watchman" : "still inside"; }
export function strongroomOf(s: Visit): Box { return boxesOf(s.rooms[6]!).find((b) => b.name === "strongroom")!; }
export function prizeIn(s: Visit): Art | null {
  const sr = strongroomOf(s);
  for (const layer of sr.layers.slice(sr.searched)) for (const a of layer) if (a.hands === 2) return a;
  return null;
}
/** What the watchman is doing, and when he next moves. */
export function watchText(s: Visit): string {
  const tgt = hunted(s), home = s.home;
  if (tgt) {
    const d = path(s.watch, tgt.room).length - 1;
    return `off his round, looking for ${tgt.you ? "you" : tgt.name} (room ${tgt.room}). He walks a room nearer every tick, turns for no noise, and needs ${num(d, "tick")} to arrive`;
  }
  if (s.divert !== null) {
    if (s.watch === s.divert) return `listening; he goes back to his round after ${num(s.wait, "more tick")}`;
    return `heading for the noise in room ${s.divert}, where he will listen for ${num(s.wait, "tick")}`;
  }
  if (home !== null && s.watch !== home.room) return `walking back to room ${home.room}, where he takes up his round again`;
  const way = home !== null ? home.dir : s.dir;
  if (s.watch === 0) return `sitting down in his cubby; he walks in again after ${num(s.rest + 1, "more tick")}`;
  if (s.watch === 7) return "going back to room 2 and his round";
  return "on his round, walking " + (way > 0 && s.watch < 6 ? "inward (toward the back office)" : s.roundFrom ? "outward (as far as the second landing, where he turns)" : "outward (toward the lift)");
}
/** The pending file on a landing board: what is left undone in the rooms anyone has been in. */
export function pending(s: Visit): string[] {
  const L: string[] = [];
  for (const j of [...s.seen].sort((a, b) => a - b)) {
    const r = s.rooms[j]!, bits: string[] = [];
    if (r.kind === "landing") continue;
    for (const t of boxesOf(r)) {
      const left = t.layers.length - t.searched;
      if (!t.open) bits.push(`${t.name} SEALED, still needs ${missing(s, j, t).join(", ")}` + (t.wage ? `, wage packet ${cr(t.wage)}` : ""));
      else if (left > 0) bits.push(`${t.name} ${num(left, "drawer")} unsearched`);
    }
    if (r.floor.length) bits.push("on the floor: " + r.floor.map(worth).join(", "));
    if (r.door !== null && j !== 7) bits.push(`far door shut (force ${r.door.force})`);
    L.push(`Room ${j}, ${r.name}: ` + (bits.length ? bits.join("; ") : "nothing left"));
  }
  return L;
}
/** The directory at the lift: every room by name with roughly what it holds, the sealed things, and (from the book's list of things to do next) its shut door and where the key is kept. */
export function directory(s: Visit): { room: number; name: string; note: string }[] {
  return [1, 2, 7, 3, 4, 5, 6].map((j) => {
    const r = s.rooms[j]!;
    if (r.kind === "landing") return { room: j, name: r.name, note: `${liftsOf(s).includes(j) ? "lift" : "NO LIFT"}, tube, shelf, clock (${clockAddsOf(s)} more boxes)` };
    const note = [`about ${cr(r.listed)}`, ...boxesOf(r).filter((t) => t.wants.length).map((t) => `${t.name}${t.open ? " (open)" : " (sealed)"}`)];
    if (j === 7) note.push("stamps and punch cards; off room 2");
    // The Minutes: the folio left in this department is said where it lies, as the briefing sheet says it.
    const fb = boxesOf(r).find((b) => b.layers.slice(b.searched).some((l) => l.some((a) => a.name.startsWith("Minutes of the Board"))));
    if (fb) note.push(`a folio of the Minutes, in the ${fb.name}`);
    if (r.door !== null && j !== 7) note.push(hasKey(s, j) ? "far door shut, key on the ring" : `far door shut (force ${r.door.force}), key kept in room ${r.door.elsewhere ?? j}`);
    return { room: j, name: r.name, note: note.join(", ") };
  });
}
