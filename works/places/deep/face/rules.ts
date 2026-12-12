/**
 * The face: one fight in the Deep with an operator. DOM-free, so a script can play it (scripts/works-face-check.ts).
 *
 * A port of the operator layer of scripts/delve-face.ts onto the arena simulator (src/sim), with the changes the
 * playtest proposed in the design book:
 *   1. A call is pinned for a second and a half, then the machine's own brain resumes.
 *   2. "Fall back" is "to me": the machine comes to a marked place on the floor.
 *   3. Every lamp forecasts (see ./words.ts); condition is always shown for every machine.
 *   4. A unit dropped down a pit is reported apart from one beaten on the floor.
 *   5. Tools are counted across the descent: the fight starts with what the config carries and hands back the rest.
 *   6. Every blow records which side of the machine it landed on and where on the floor.
 *
 * One beat is 300 ticks (five seconds). The operator gives one order a beat: a free call, a scarce tool, or an item of
 * the floor's plant. The lamp is aimed with the order.
 *
 * What a face is fought on is in ./floors.ts: the floor (the chamber with part of it racked off), the horizon's hazard
 * (water, heat, the dark) and, where the unit is a pit official or a horizon's boss, the post's two manners. All of it
 * is stepped here, inside the beat, so the lamp's copy of the fight forecasts it with everything else.
 */
import type { BotDef } from "../../../../shared/bots/common";
import type { Intent, Maneuver } from "../../../../shared/types";
import type { TrainedNet } from "../../../../src/brain/trained/net";
import { ARENA, insidePit, liveTraps, onPad, onShockPlate, onVent, pitPhase, sawPhase, ventPhase } from "../../../../src/sim/arena";
import type { Bot } from "../../../../src/sim/bot";
import { DT, Driver, type Policy } from "../../../../src/sim/driver";
import type { HitWeapon, SimEvent } from "../../../../src/sim/events";
import { applyDamage, releaseHold, type WeaponContext } from "../../../../src/sim/weapons";
import { World } from "../../../../src/sim/world";
import type { Fighter } from "../../../engine/api";
import { noteFrom } from "../../../engine/bench";
import { EDGE, EDGE_MATE, EDGE_MATE_TWO, EDGE_PAIR, FLOORS, PIECES, type FloorKey, type FloorRefuge, type Ground, type PieceDef, type PieceKey, type Spot } from "./floors";
import { machineFor, policyOf, theNet, type Machine, type Sees } from "./machines";
import type { FaceOutcome } from "./types";

export { EDGE, EDGE_MATE, EDGE_MATE_TWO, EDGE_PAIR, FLOORS, PIECES, floorFor, pieceOf, type FloorDef, type FloorKey, type Ground, type PieceDef, type PieceKey } from "./floors";

/** Which face a world belongs to, for the brains, which are made once and shared with the lamp's copies of the fight. */
const FACES = new WeakMap<World, Face>();

export const BEAT_TICKS = 300;
export const BEAT_SECONDS = BEAT_TICKS / 60;
export const MAX_BEATS = Math.round(ARENA.matchSeconds / BEAT_SECONDS);
/** How long a call is pinned on the machine before its own brain resumes. */
export const CALL_SECONDS = 1.5;
/** Plant worked by the floor's own timer or on a post's order comes live this many seconds into its beat. */
export const AUTO_AFTER = 2;
export const WELD_FRAC = 0.08;
export const FUSEE_REACH = 12;
/**
 * A face won by the pit pays no salvage and no plate, and the unit turns up a level lower. On levels up to this one it
 * pays the face's brass all the same. The verdict found every ordinary Level 1 face against a plated unit end on the
 * pit's timer and pay nothing, five of five; in a 120-fight table about half of Level 1's wins go down the pit.
 */
export const PIT_BRASS_TO_LEVEL = 1;

export type RefugeKey = "A" | "B";
export type PlantKey = "burners" | "cutw" | "cute" | "pit" | "kick" | "plates";
export type CallKey = "press" | "tome" | "hold" | "switch";
/** "draw": the Flagman's draw (ticket signalman.4b), every machine on the floor brought on to the refuge for a beat. */
export type ActKey = "wait" | "same" | CallKey | "weld" | "fusee" | "pump" | "draw" | PlantKey;
/**
 * The Wet Levels: from the third beat water comes over the floor from the south wall, two metres more a beat, to twelve.
 * A machine standing in it drives at a little over half speed. The pump lever, from either refuge, clears the floor and
 * keeps it dry for four beats.
 */
export const WATER = { dryBeats: 2, step: 2, max: 12, slow: 0.55, pumpBeats: 4 };
/** The Pumpman's water: faster in his first manner, and in his second all of it at once with the pump holding less. */
export const TIDE = { step: 4, sluice: 16, pumpBeats: 2 };
export const PLANT_KEYS: PlantKey[] = ["burners", "cutw", "cute", "pit", "kick", "plates"];
export const CALL_KEYS: CallKey[] = ["press", "tome", "hold", "switch"];
export const PLANT_NAME: Record<PlantKey, string> = { burners: "burners", cutw: "west cutter", cute: "east cutter", pit: "pit lever", kick: "kick plate", plates: "live plates" };
/** What a machine standing there is standing on. */
export const PLANT_FLOOR: Record<PlantKey, string> = { burners: "a burner", cutw: "the west cutter's slot", cute: "the east cutter's slot", pit: "the pit's trapdoor", kick: "the kick plate", plates: "a live plate" };
export const PLANT_PLURAL: Record<PlantKey, boolean> = { burners: true, cutw: false, cute: false, pit: false, kick: false, plates: true };
export const PLANT_DOES: Record<PlantKey, string> = {
  burners: "12 a second and alight, to any machine on a burner",
  cutw: "14 a second to any machine on the west slot",
  cute: "14 a second to any machine on the east slot",
  pit: "the trapdoor is open for the beat: a machine over it goes down",
  kick: "throws the first machine onto it at the north wall",
  plates: "8 and a stall to the first machine onto each",
};
/** Where the two cabs stand. The plant and the "to me" mark here are the open floor's: other floors have their own. */
export const REFUGES: Record<RefugeKey, { name: string; at: Spot; spot: Spot; plant: PlantKey[] }> = {
  A: { name: "south gallery", at: { x: 0, y: -10 }, spot: { x: 0, y: -7.6 }, plant: ["burners", "cutw", "cute"] },
  B: { name: "north gallery", at: { x: 0, y: 10 }, spot: { x: 0, y: 4.0 }, plant: ["pit", "kick", "plates"] },
};

/** What the horizon does to a fight. */
export interface Horizon {
  key: "upper" | "wet" | "hot" | "old";
  /** For the head line. */
  note: string;
  weldFrac: number;
  burnMul: number;
}
export function horizonFor(level: number): Horizon {
  if (level >= 10) return { key: "old", note: "no lighting: the lamp reads no floor timer", weldFrac: WELD_FRAC, burnMul: 1 };
  if (level >= 7) return { key: "hot", note: "heat: weld gun mends 5 in 100, burners half as hard again", weldFrac: 0.05, burnMul: 1.5 };
  if (level >= 4) return { key: "wet", note: "water rising from the south wall", weldFrac: WELD_FRAC, burnMul: 1 };
  return { key: "upper", note: "", weldFrac: WELD_FRAC, burnMul: 1 };
}
/** The level a face is on, read from its title ("Level 5, ...") when the config does not carry it. */
export function levelOf(cfg: { level?: number; title?: string }): number {
  if (cfg.level !== undefined) return cfg.level;
  const m = (cfg.title ?? "").match(/Level (\d+)/);
  return m ? Number(m[1]) : 1;
}

export interface Order {
  /** Machine index the lamp is on this beat: 0 the player's, 1.. the units. */
  lamp: number;
  act: ActKey;
  /**
   * A second order in the same beat, where a ticket allows one: two items of plant (ticket shotfirer.2, Handling), or a
   * call with one other order (ticket signalman.3, Calling on).
   */
  also?: ActKey;
  /** The spent item a weld charge re-arms (ticket fitter.4a, Field fitter). Left out: the one spent last. */
  plant?: PlantKey;
  /** Once a fight, an item already worked is reset at the head of the beat (ticket shotfirer.4b, Delay firing). */
  reset?: PlantKey;
}
/** The ticket office's flags read at the face, by key (FaceConfig.flags). */
export const FACE_TICKETS = {
  twoPlant: "ticket.shotfirer.2",
  readPlant: "ticket.shotfirer.3",
  heavy: "ticket.shotfirer.4a",
  reset: "ticket.shotfirer.4b",
  callOn: "ticket.signalman.3",
  draw: "ticket.signalman.4b",
  rearm: "ticket.fitter.4a",
  sameRun: "order.foreman.deep.2",
} as const;
/** Metres the Chargeman's heavy charge (shotfirer.4a) widens a worked item's patch of floor by, on every side. */
export const HEAVY_REACH = 1.5;
/** Beats one Same again stands for on the Foreman's order (foreman.deep.2). */
export const SAME_RUN = 3;
export const isCall = (a: ActKey) => (CALL_KEYS as string[]).includes(a);
export const isPlant = (a: ActKey) => (PLANT_KEYS as string[]).includes(a);

export type Side = "front" | "rear" | "left" | "right";
/** Whose doing a blow from the floor was: the chamber's own timer, the operator's lever, or the post's order. */
export type Source = "cycle" | "plant" | "post";
export interface Hit {
  a: string;
  v: string;
  w: HitWeapon;
  amt: number;
  /** Came from plant the operator worked, not from the chamber's own cycle or a weapon. */
  plant: boolean;
  /** Came from plant the post had worked. */
  post: boolean;
  /** A burn tick, not a direct flame hit. */
  burn: boolean;
  /** Which side of the struck machine it landed on, when a machine dealt it. */
  side: Side | null;
  /** Where on the floor the struck machine stood. */
  zone: string;
}
export interface BeatReport {
  beat: number;
  act: ActKey;
  /** The second order of the beat, on a ticket that allows one. */
  also?: ActKey;
  lamp: number;
  /** What the operator's own action did, in words, and what the floor and the post gave notice of. */
  notes: string[];
  hits: Hit[];
  /** "pitted:<id>:<source>", "destroyed:<id>", "kicked:<id>:<source>", "stalled:<id>:<source>". */
  marks: string[];
  hp0: number[];
  hp1: number[];
  pos0: { x: number; y: number }[];
  pos1: { x: number; y: number }[];
  t0: number;
  t1: number;
}

export interface FaceEnd {
  win: boolean;
  reason: "last_standing" | "judges" | "draw" | "withdrew";
  fightTime: number;
}

export interface FaceSetup {
  seed: number;
  player: Fighter;
  units: Fighter[];
  /** A neighbour's machine on the player's side, at most one, cast after the units (FaceConfig.mates). */
  mates?: Fighter[];
  tools: { weld: number; fusee: number };
  refuge: RefugeKey;
  /** Metres added to the fusee's reach. */
  reachBonus?: number;
  /** The trained net, for machines whose brain is "net". Left out: the engine's. Null: every machine runs its rule tree. */
  net?: TrainedNet | null;
  /** The floor. Left out: the post's own, or the open floor. */
  floor?: FloorKey;
  /** The level, for the horizon's hazard and the Company's condition. Left out: a plain fight at even condition. */
  level?: number;
  /** The post the first unit is, when it is a pit official or a boss. */
  piece?: PieceKey | null;
  /** Every unit's condition multiplied by this, in place of what its class and the floor give. */
  edge?: number;
  /** The foreman's governor: at the head of each beat with the machine under this percent, a weld charge is spent. 0 or left out: none. */
  govern?: number;
  /** The resident's flags, for the ticket office's privileges at the face (read by key: see FaceConfig.flags). */
  flags?: Record<string, unknown>;
}

const HAZARD_WEAPONS: HitWeapon[] = ["saws", "vent", "shock"];
export const isHazard = (w: HitWeapon) => HAZARD_WEAPONS.includes(w);

export function zoneWord(p: { x: number; y: number }): string {
  const ns = p.y > 3.3 ? "north" : p.y < -3.3 ? "south" : "";
  const ew = p.x > 3.3 ? "east" : p.x < -3.3 ? "west" : "";
  return ns && ew ? `${ns}-${ew}` : ns || ew || "centre";
}

/** arena.ts onSaws, for one slot. */
function onSlot(b: Bot, i: number): boolean {
  const s = ARENA.saws.slots[i]!;
  return Math.abs(b.p.x - s.center.x) < s.halfX + b.radius * 0.5 && Math.abs(b.p.y - s.center.y) < s.halfY + b.radius * 0.5;
}
export function inArea(b: Bot, k: PlantKey): boolean {
  if (!b.alive) return false;
  switch (k) {
    case "burners":
      return onVent(b.p, b.radius) >= 0;
    case "cutw":
      return onSlot(b, 0);
    case "cute":
      return onSlot(b, 1);
    case "pit":
      return insidePit(b.p, b.radius * 0.35);
    case "kick":
      return onPad(b.p, b.radius * 0.3);
    case "plates":
      return onShockPlate(b.p, b.radius, 0) || onShockPlate(b.p, b.radius, 1);
  }
}
export function standingOn(b: Bot): PlantKey[] {
  return PLANT_KEYS.filter((k) => inArea(b, k));
}
/** The floor a point of plant covers, as a rectangle: for reading a track against it. */
export function areaOf(k: PlantKey): { x: number; y: number; hx: number; hy: number }[] {
  switch (k) {
    case "burners":
      return ARENA.vents.slots.map((s) => ({ x: s.x, y: s.y, hx: ARENA.vents.radius, hy: ARENA.vents.radius }));
    case "cutw":
    case "cute": {
      const s = ARENA.saws.slots[k === "cutw" ? 0 : 1]!;
      return [{ x: s.center.x, y: s.center.y, hx: s.halfX, hy: s.halfY }];
    }
    case "pit":
      return [{ x: ARENA.pit.center.x, y: ARENA.pit.center.y, hx: ARENA.pit.half, hy: ARENA.pit.half }];
    case "kick":
      return [{ x: ARENA.pad.center.x, y: ARENA.pad.center.y, hx: ARENA.pad.half, hy: ARENA.pad.half }];
    case "plates":
      return ARENA.shock.plates.map((p) => ({ x: p.center.x, y: p.center.y, hx: ARENA.shock.half, hy: ARENA.shock.half }));
  }
}

/** The patch an item of plant acts on, widened on every side by `pad` metres (the heavy charge). */
export function patchOf(k: PlantKey, pad = 0): { x: number; y: number; hx: number; hy: number }[] {
  return areaOf(k).map((a) => ({ x: a.x, y: a.y, hx: a.hx + pad, hy: a.hy + pad }));
}
/** Is the machine's middle on the widened patch (the heavy charge reaching the adjoining floor)? */
function onWide(b: Bot, rects: { x: number; y: number; hx: number; hy: number }[]): boolean {
  return b.alive && rects.some((a) => Math.abs(b.p.x - a.x) < a.hx && Math.abs(b.p.y - a.y) < a.hy);
}

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const out: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

/** A Driver in which a machine may have its own decision cadence (a Company class thinks once a second). */
class SeatDriver extends Driver {
  cad = new Map<string, number>();
  override cadenceOf(b: Bot): number {
    return this.cad.get(b.id) ?? b.def.stats.cadence;
  }
}

const wrapAngle = (a: number): number => {
  a = a % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/** controller.ts driveTo: set a machine's throttle and steering for a place on the floor. */
function driveTo(b: Bot, nav: Spot): void {
  const to = { x: nav.x - b.p.x, y: nav.y - b.p.y };
  const d = Math.hypot(to.x, to.y);
  b.navTarget = nav;
  if (d < 0.35) {
    b.throttle = 0;
    return;
  }
  const rel = wrapAngle(Math.atan2(to.y, to.x) - b.heading);
  if (Math.abs(rel) > 2.3 && d < 3.5) {
    b.throttle = -0.8;
    b.steer = clamp(-wrapAngle(rel + Math.PI) * 2.5, -1, 1);
    return;
  }
  const align = Math.cos(rel);
  b.steer = clamp(rel * 2.6, -1, 1);
  b.throttle = align > 0.35 ? clamp(align + 0.25, 0.3, 1) : 0.15;
}

/** Where the Overman keeps station in his first manner: the dry ground just south of the trapdoor. */
const HIGH_GROUND: Spot = { x: 0, y: 4.2 };
/** How near the player's machine must come before he leaves it. */
const HIGH_GROUND_LET = 5;
/** The Furnace Master mends within this of the burner row, and by this share. */
const FIRE_REACH = 3;
const FIRE_MEND = 0.05;

export class Face {
  /**
   * The yard's tally (works/engine/bench.ts, the yard's note): condition the player's own machine lost in each beat, as
   * a share of its full condition, by the rule on its card it was obeying ("operator" while an order from the refuge
   * held it). Plain numbers, so a copy of the fight carries it too.
   */
  noteBeats: { lost: number; by: Record<string, number> }[] = [];
  /** Ticks each rule (or "operator") held the player's machine, for the note's pace. */
  noteTime: Record<string, number> = {};
  private noteLast = "";
  d: SeatDriver;
  machines: Machine[];
  /** World ids: [0] is the player's machine, then the units, then a neighbour's machine if one rides with the player. */
  ids: string[];
  /** Each machine's side: 0 the player's (its own machine and a neighbour's), 1 the Company's. */
  side: number[] = [];
  /** The machine the player's lamp is on during the beat being stepped: a neighbour's machine goes for it if it is a unit. */
  aim = -1;
  refuge: RefugeKey;
  reach: number;
  welds: number;
  fusees: number;
  /** Plant that cannot be worked again this fight. */
  spent: PlantKey[] = [];
  /** Times each item has been worked. */
  used: Partial<Record<PlantKey, number>> = {};
  floor: FloorKey = "aisle";
  /** The level the face is on (1 for a fight made with none). */
  level = 1;
  horizon: Horizon = horizonFor(1);
  /** Each machine's condition as a multiple of its build's: 1 for the player's. */
  edges: number[] = [];
  /** Metres of the floor under water, from the south wall, in the beat last played. */
  water = 0;
  /** The beat count before which no water comes on. */
  dryUntil = WATER.dryBeats;
  /** The post unit 1 is, when it is one, the manner it is in, and the beat count at which its second begins. */
  piece: PieceKey | null = null;
  phase: 1 | 2 = 1;
  turnAt = Infinity;
  /** Plant live this beat without a lever: on the floor's own timer ("cycle") or on the post's order ("post"). */
  auto: [PlantKey, Source][] = [];
  /** Plant Item 4/S: the beat count through which it answers the shutter bell, and from which. */
  bellFrom = Infinity;
  /** Machine index of the unit calls are aimed at. */
  mark = 1;
  lastCall: CallKey | null = null;
  lamp = 1;
  beats = 0;
  outcome: FaceEnd | null = null;
  /** Plant live during the beat being stepped. */
  live: PlantKey[] = [];
  kickArmed = false;
  plateArmed = [false, false];
  /** The bench: the machines each raised cutter has taken this beat, west and east. */
  cutHeld: string[][] = [[], []];
  /** Fight time until which the machine is coming to its mark on a "to me". */
  toMeUntil = -1;
  /** Fight time of the live floor's last discharge, for the picture. */
  shockedAt = -1;
  /** The governor's threshold, a share of full condition: 0 for none. */
  govern = 0;
  /** The resident's flags, for the tickets read at the face (FACE_TICKETS). */
  flags: Record<string, unknown> = {};
  /** The Flagman's draw and the Fuse-setter's reset, each once a fight; and the fight time the draw holds until. */
  drawUsed = false;
  resetUsed = false;
  drawUntil = -1;
  tally = { ownToUnit: 0, unitToOwn: 0, plantToUnit: 0, plantToOwn: 0, cycleToUnit: 0, cycleToOwn: 0 };

  constructor(setup: FaceSetup) {
    this.level = setup.level ?? 1;
    const seed = Math.abs(Math.floor(setup.seed)) % 2147483647;
    const units = setup.units.slice(0, 2);
    const mates = (setup.mates ?? []).slice(0, 1);
    const cast = [setup.player, ...units, ...mates];
    this.side = cast.map((_, i) => (i >= 1 && i <= units.length ? 1 : 0));
    const net = setup.net === undefined ? theNet() : setup.net;
    this.machines = cast.map((f, i) => machineFor(f, i, net));
    this.piece = setup.piece ?? null;
    this.floor = setup.floor ?? (this.piece ? PIECES[this.piece].floor : "aisle");
    this.horizon = horizonFor(setup.level ?? 1);
    // The Company's ground: what its units carry by class, by number and by floor, and against two machines. A fight
    // made with no level is even. The player's side fights at its own build's condition.
    this.edges = cast.map((f, i) => {
      if (this.side[i] === 0) return 1;
      if (setup.edge !== undefined) return setup.edge;
      if (setup.level === undefined && !this.piece) return 1;
      const post = this.piece && i === 1 ? PIECES[this.piece].edge : 1;
      return (EDGE[f.grade ?? ""] ?? 1) * (units.length > 1 ? EDGE_PAIR : 1) * (mates.length ? (units.length > 1 ? EDGE_MATE_TWO : EDGE_MATE) : 1) * FLOORS[this.floor].edge * post;
    });
    this.machines.forEach((m, i) => {
      const e = this.edges[i]!;
      if (e !== 1) m.def = { ...m.def, stats: { ...m.def.stats, hp: Math.max(40, Math.round(m.def.stats.hp * e)) } };
    });
    this.ids = this.machines.map((m) => m.id);
    const refs = FLOORS[this.floor].refuges;
    this.refuge = refs[setup.refuge] ? setup.refuge : ((Object.keys(refs) as RefugeKey[])[0] ?? setup.refuge);
    this.reach = FUSEE_REACH + (setup.reachBonus ?? 0);
    this.welds = Math.max(0, Math.floor(setup.tools.weld));
    this.govern = Math.max(0, Math.min(100, setup.govern ?? 0)) / 100;
    this.flags = setup.flags ?? {};
    this.fusees = Math.max(0, Math.floor(setup.tools.fusee));
    const perms = permutations(cast.length);
    const seats = perms[seed % perms.length]!;
    const lineup: BotDef[] = [];
    this.machines.forEach((m, role) => (lineup[seats[role]!] = m.def));
    // The engine has no sides. Alone, two units are both shown only the player's machine. With a neighbour's machine on
    // the floor each side is shown only the other's machines, and the neighbour's only the unit it is going for.
    const policies = new Map<string, Policy>();
    const unitIds = this.ids.filter((_, i) => this.side[i] === 1);
    const ourIds = this.ids.filter((_, i) => this.side[i] === 0);
    const sees = (role: number): Sees | undefined => {
      if (!mates.length) return units.length > 1 && role > 0 ? this.ids[0] : undefined;
      if (this.side[role] === 1) return () => ourIds;
      if (role === 0) return () => unitIds;
      return (b, w) => [(FACES.get(w) ?? this).mateTarget(b)];
    };
    this.machines.forEach((m, role) => policies.set(m.id, policyOf(m, role, seed, net, sees(role))));
    const w = new World(lineup, seed);
    this.d = new SeatDriver(w, (b) => policies.get(b.id)!, { nudges: true });
    for (const m of this.machines) if (m.cadence !== undefined) this.d.cad.set(m.id, m.cadence);
    w.bots.forEach((b, i) => this.d.timers.set(b.id, (((seed * 7 + i * 13) % 10) / 10) * this.d.cadenceOf(b)));
    // A racked floor has its own marks for the bell: the machines face one another across it. A neighbour's machine
    // starts beside the player's.
    const st = FLOORS[this.floor].starts;
    if (st) {
      this.ids.forEach((id, i) => {
        const b = w.bot(id)!;
        const ours = this.side[i] === 0;
        const p = i === 0 ? st.own : ours ? st.mate : st.units[i - 1] ?? st.units[0]!;
        const to = ours ? st.units[0]! : st.own;
        b.p = { ...p };
        b.heading = Math.atan2(to.y - p.y, to.x - p.x);
      });
    }
    this.install();
    while (w.phase === "countdown") this.d.step();
  }

  private install() {
    FACES.set(this.d.world, this);
    this.d.world.seam = (b, w) => {
      this.steer(b, w);
      this.postSteer(b, w);
      // The Flagman's draw: for its beat every machine on the floor drives for the refuge's mark.
      if (w.fightTime < this.drawUntil && b.controllable && b.alive) driveTo(b, this.spot);
      if (this.water > 0 && !b.airborne && this.inWater(b) && !(this.piece === "pumpman" && b.id === this.ids[1])) b.throttle *= WATER.slow;
    };
  }

  /** An independent copy that replays exactly: the lamp steps one of these to read the coming beat. */
  clone(): Face {
    const f = Object.assign(Object.create(Face.prototype) as Face, this);
    const src = this.d;
    const d = new SeatDriver(src.world.clone(), src.policyFor, { ...src.opts }, new Map(src.timers));
    d.pins = new Map(src.pins);
    d.steps = src.steps;
    d.cad = src.cad;
    f.d = d;
    f.spent = [...this.spent];
    f.used = { ...this.used };
    f.live = [...this.live];
    f.auto = this.auto.map(([k, s]): [PlantKey, Source] => [k, s]);
    f.plateArmed = [...this.plateArmed];
    f.cutHeld = this.cutHeld.map((x) => [...x]);
    f.tally = { ...this.tally };
    f.noteBeats = this.noteBeats.map((b) => ({ lost: b.lost, by: { ...b.by } }));
    f.noteTime = { ...this.noteTime };
    f.outcome = this.outcome ? { ...this.outcome } : null;
    f.install();
    return f;
  }

  get world(): World {
    return this.d.world;
  }
  bot(i: number): Bot {
    return this.d.world.bot(this.ids[i]!)!;
  }
  get own(): Bot {
    return this.bot(0);
  }
  name(i: number): string {
    return this.machines[i]!.fighter.name;
  }
  nameOf(id: string): string {
    const i = this.ids.indexOf(id);
    return i < 0 ? "the chamber" : this.name(i);
  }
  /** Is machine i one of the Company's? */
  isUnit(i: number): boolean {
    return this.side[i] === 1;
  }
  /** The Company's machines, standing or not. */
  units(): number[] {
    return this.ids.map((_, i) => i).filter((i) => this.side[i] === 1);
  }
  unitsAlive(): number[] {
    return this.units().filter((i) => this.bot(i).alive);
  }
  /** A neighbour's machine on the player's side, if one is on the floor (at most one). */
  mates(): number[] {
    return this.ids.map((_, i) => i).filter((i) => i > 0 && this.side[i] === 0);
  }
  /** The player's side still standing: its own machine and a neighbour's. */
  oursAlive(): number[] {
    return this.ids.map((_, i) => i).filter((i) => this.side[i] === 0 && this.bot(i).alive);
  }
  /** The machine a unit is told to go for this moment: the player's while it stands, else the neighbour's. */
  private ourTarget(): string {
    return this.ids[this.oursAlive()[0] ?? 0]!;
  }
  /**
   * What a neighbour's machine goes for: the unit the player's lamp is on in this beat, or with the lamp on no standing
   * unit, the nearest standing unit to it.
   */
  mateTarget(b: Bot): string {
    if (this.isUnit(this.aim) && this.bot(this.aim).alive) return this.ids[this.aim]!;
    let best = "", far = Infinity;
    for (const i of this.unitsAlive()) {
      const u = this.bot(i);
      const d = Math.hypot(u.p.x - b.p.x, u.p.y - b.p.y);
      if (d < far) { far = d; best = this.ids[i]!; }
    }
    return best;
  }
  /** The marked unit if it stands, else the first that does. */
  markIndex(): number {
    if (this.bot(this.mark).alive) return this.mark;
    return this.unitsAlive()[0] ?? this.mark;
  }
  inReach(i: number): boolean {
    const b = this.bot(i);
    const r = REFUGES[this.refuge].at;
    return b.alive && Math.hypot(b.p.x - r.x, b.p.y - r.y) <= this.reach;
  }

  /* ------------------------------------------------ the floor ------------------------------------------------ */

  /** The open ground, or null for the whole chamber. */
  get ground(): Ground | null {
    return FLOORS[this.floor].ground;
  }
  private get seat(): FloorRefuge {
    return FLOORS[this.floor].refuges[this.refuge]!;
  }
  /** The plant in reach of the refuge on this floor. A post may have the levers locked off. */
  get plant(): PlantKey[] {
    const lock = this.piece ? PIECES[this.piece].charges : undefined;
    return lock ? this.seat.plant.filter((k) => lock[k] !== 0) : this.seat.plant;
  }
  /** Where "to me" brings the machine on this floor. */
  get spot(): Spot {
    return this.seat.spot;
  }
  /** That place in words. */
  get toMeWords(): string {
    return this.seat.toMe;
  }
  /** Times an item can still be worked. */
  chargesLeft(k: PlantKey): number {
    const all = (this.piece ? PIECES[this.piece].charges?.[k] : undefined) ?? FLOORS[this.floor].charges[k] ?? 1;
    return Math.max(0, all - (this.used[k] ?? 0));
  }
  plantReady(): PlantKey[] {
    return this.plant.filter((k) => !this.spent.includes(k));
  }
  /** Is this plant on the open ground at all? Racked-off plant is left off the screen. */
  onGround(k: PlantKey): boolean {
    const g = this.ground;
    if (!g) return true;
    return areaOf(k).some((a) => a.x + a.hx > g.x0 && a.x - a.hx < g.x1 && a.y + a.hy > g.y0 && a.y - a.hy < g.y1);
  }
  /** Keep every machine on the open ground: the racking stops it as a wall does, without the hurt. */
  private fence() {
    const g = this.ground;
    if (!g) return;
    const H = ARENA.half - 1e-6;
    for (const b of this.world.bots) {
      if (b.eliminated === "pitted" || b.heldBy) continue;
      const m = b.radius * 0.8;
      if (g.x0 > -H && b.p.x < g.x0 + m) {
        b.p.x = g.x0 + m;
        if (b.vel.x < 0) b.vel.x *= -0.2;
        if (b.knock.x < 0) b.knock.x *= -0.35;
      }
      if (g.x1 < H && b.p.x > g.x1 - m) {
        b.p.x = g.x1 - m;
        if (b.vel.x > 0) b.vel.x *= -0.2;
        if (b.knock.x > 0) b.knock.x *= -0.35;
      }
      if (g.y0 > -H && b.p.y < g.y0 + m) {
        b.p.y = g.y0 + m;
        if (b.vel.y < 0) b.vel.y *= -0.2;
        if (b.knock.y < 0) b.knock.y *= -0.35;
      }
      if (g.y1 < H && b.p.y > g.y1 - m) {
        b.p.y = g.y1 - m;
        if (b.vel.y > 0) b.vel.y *= -0.2;
        if (b.knock.y > 0) b.knock.y *= -0.35;
      }
    }
  }

  /* ------------------------------------------------ the water ------------------------------------------------ */

  get wet(): boolean {
    return this.horizon.key === "wet";
  }
  inWater(b: Bot): boolean {
    return b.alive && b.p.y < -ARENA.half + this.water;
  }
  /** Metres under water in the coming beat if the pump lever is left alone. */
  waterNext(): number {
    if (!this.wet) return 0;
    if (this.beats < this.dryUntil) return this.water;
    if (this.piece === "pumpman") return this.phaseIn(this.beats) === 2 ? TIDE.sluice : Math.min(WATER.max, this.water + TIDE.step);
    return Math.min(WATER.max, this.water + WATER.step);
  }
  /** Beats the floor stays dry after the pump lever. */
  pumpBeats(): number {
    return this.piece === "pumpman" && this.phaseIn(this.beats) === 2 ? TIDE.pumpBeats : WATER.pumpBeats;
  }

  /* ------------------------------------------------ the post ------------------------------------------------- */

  get post(): PieceDef | null {
    return this.piece ? PIECES[this.piece] : null;
  }
  /** The post's sentence about itself, with its name in. */
  postWords(s: string): string {
    return s.replace("%", this.name(1));
  }
  /** The manner the post is in during the beat played after `done` beats. */
  phaseIn(done: number): 1 | 2 {
    return this.phase === 2 || done >= this.turnAt ? 2 : 1;
  }
  /** Does a live floor discharge in the beat played after `done` beats? */
  dischargeIn(done: number): boolean {
    const L = FLOORS[this.floor].live;
    const n = done + 1;
    return !!L && n >= L.from && (n - L.from) % L.every === 0;
  }
  /** The live floor's discharge: every machine that is driving is stalled, and one standing still is passed over. */
  private discharge(rep: BeatReport, tick: SimEvent[]) {
    const L = FLOORS[this.floor].live!;
    const w = this.world;
    const ctx: WeaponContext = { bots: w.bots, time: w.fightTime, emit: (e) => { this.note(rep, e, "cycle"); tick.push(e); }, rng: () => w.rng.next() };
    this.shockedAt = w.fightTime;
    for (const b of w.bots) {
      if (!b.alive || b.airborne) continue;
      if (Math.hypot(b.vel.x, b.vel.y) < L.still) {
        rep.marks.push(`spared:${b.id}:cycle`);
        continue;
      }
      if (b.holding) releaseHold(ctx, b, "stunned");
      b.stunFor(L.stall);
      rep.marks.push(`shocked:${b.id}:cycle`);
    }
  }
  /** The plant the post has worked in the beat played after `done` beats. */
  postPlan(done: number): PlantKey[] {
    if (!this.piece || !this.bot(1).alive) return [];
    const n = done + 1;
    const two = this.phaseIn(done) === 2;
    switch (this.piece) {
      case "deputy":
        return two && (done - this.turnAt) % 2 === 0 ? ["cutw", "cute"] : [];
      case "onsetter":
        return two ? ((done - this.turnAt) % 2 === 0 ? ["kick", "pit"] : []) : n % 3 === 0 ? ["kick"] : [];
      case "furnace":
        return two || n % 2 === 0 ? ["burners"] : [];
      default:
        return [];
    }
  }
  /** What the post has given notice of for the coming beat, as a sentence, or "". */
  postNotice(): string {
    if (!this.piece || this.outcome || !this.bot(1).alive) return "";
    const plan = this.postPlan(this.beats);
    const who = this.name(1);
    if (this.piece === "deputy" && plan.length) return `${who} has both cutters up next beat.`;
    if (this.piece === "onsetter" && plan.length) return plan.includes("pit") ? `${who} rings: next beat the kick plate is live and the trapdoor stands open.` : `${who} rings three: the kick plate is live next beat.`;
    if (this.piece === "furnace" && plan.length) return `${who} has the burners lit next beat.`;
    if (this.piece === "item" && this.answering(this.beats)) return `${who} is answering the bell: it stands on the trapdoor through the coming beat.`;
    return "";
  }
  /** Plant Item 4/S, in the beat played after `done` beats: is it answering the shutter bell? From the beat the lever is thrown to the end of the next. */
  answering(done: number): boolean {
    return this.piece === "item" && (done === this.bellFrom || done === this.bellFrom - 1) && this.bot(1).alive;
  }
  /** The lamp reads nothing of this machine. */
  lampBlind(i: number): boolean {
    return this.piece === "item" && i === 1;
  }

  /** The post's own driving, over its brain's: the Overman on his high ground, Plant Item 4/S answering the bell. */
  private postSteer(b: Bot, w: World) {
    if (!this.piece || b.id !== this.ids[1] || !b.controllable) return;
    if (this.piece === "overman" && this.phase === 1) {
      if (this.oursAlive().some((i) => Math.hypot(this.bot(i).p.x - b.p.x, this.bot(i).p.y - b.p.y) <= HIGH_GROUND_LET)) return;
      driveTo(b, HIGH_GROUND);
    } else if (this.piece === "item" && this.answering(this.beats)) {
      driveTo(b, ARENA.pit.center);
    } else if ((this.piece === "onsetter" || this.piece === "item") && this.phase === 1) {
      // A post on the trapdoor road knows its own trapdoor: in its first manner it keeps clear of it, on the road side.
      const P = ARENA.pit;
      const clear = P.half + 0.5;
      if (Math.abs(b.p.x - P.center.x) < clear && Math.abs(b.p.y - P.center.y) < clear) driveTo(b, { x: clamp(b.p.x, -2, 2), y: P.center.y - clear - 0.6 });
    }
    void w;
  }

  /** What the post does at the top of a beat. */
  private postBegin(rep: BeatReport) {
    if (this.piece && this.phase === 1 && this.beats >= this.turnAt) this.phase = 2;
    this.auto = this.postPlan(this.beats).map((k): [PlantKey, Source] => [k, "post"]);
    if (this.auto.some(([k]) => k === "kick")) this.kickArmed = true;
    if (this.auto.some(([k]) => k === "plates")) this.plateArmed = [true, true];
    if (!this.piece) return;
    const unit = this.bot(1);
    if (!unit.alive) return;
    const who = this.name(1);
    if (this.piece === "overman" && this.phase === 2) {
      this.pin(unit, this.ourTarget(), "engage", BEAT_SECONDS, "the Overman charges");
    } else if (this.piece === "storekeeper" && this.phase === 2 && unit.holding) {
      this.pin(unit, unit.holding.id, "drag_to_pit", BEAT_SECONDS, "the Storekeeper carries it to the pit");
      rep.notes.push(`${who} has ${this.nameOf(unit.holding.id)} in his grip and is carrying it to the pit.`);
    } else if (this.piece === "furnace" && this.phase === 2) {
      const row = ARENA.vents.slots;
      const near = Math.abs(unit.p.y - row[0]!.y) <= FIRE_REACH && unit.p.x >= row[0]!.x - FIRE_REACH && unit.p.x <= row[row.length - 1]!.x + FIRE_REACH;
      const full = unit.def.stats.hp;
      if (near && unit.hp < full) {
        const before = unit.hp;
        unit.hp = Math.min(full, unit.hp + FIRE_MEND * full);
        rep.notes.push(`${who} mended about ${Math.round(unit.hp - before)} at the fire.`);
      }
    }
  }
  /** What the post gives notice of when a beat is over. */
  private postEnd(rep: BeatReport) {
    const P = this.post;
    if (!P || this.outcome || !this.bot(1).alive) return;
    if (this.phase === 1 && this.turnAt === Infinity && (this.bot(1).hpFrac <= P.half || this.beats >= P.byBeat - 2)) {
      // Notice in this report, one whole beat to act on it, and the second manner from the beat after.
      this.turnAt = this.beats + 1;
      rep.notes.push(this.postWords(P.turn));
    }
    const note = this.postNotice();
    if (note) rep.notes.push(note);
  }
  private pin(b: Bot, target: string, maneuver: Maneuver, seconds: number, note: string) {
    const intent: Intent = {
      target,
      maneuver,
      danger: 0.2,
      source: "baseline",
      confidence: 1,
      probabilities: { [maneuver]: 1 },
      targetProbabilities: { [target]: 1 },
      latencyMs: 0,
      note,
      ruleId: "operator",
    };
    b.intent = intent;
    this.d.pins.set(b.id, { intent, until: this.world.fightTime + seconds - 1e-6 });
  }

  /* ------------------------------------------------ orders --------------------------------------------------- */

  resolve(act: ActKey): ActKey {
    if (act !== "same") return act;
    if (!this.lastCall) return "wait";
    return this.lastCall === "switch" ? "press" : this.lastCall;
  }
  /** A ticket's flag, read from the resident's flags. */
  flag(key: string): boolean {
    return !!this.flags[key];
  }
  /** Beats one Same again stands for: three on the Foreman's order (foreman.deep.2), else one. */
  sameRun(): number {
    return this.flag(FACE_TICKETS.sameRun) ? SAME_RUN : 1;
  }
  /** May a second order go with this one in the same beat, on a ticket? Which ticket allows it, or null. */
  pairs(a: ActKey, b: ActKey): "twoPlant" | "callOn" | null {
    if (isPlant(a) && isPlant(b) && this.flag(FACE_TICKETS.twoPlant)) return "twoPlant";
    const other = (x: ActKey) => x !== "wait" && x !== "same" && x !== "draw" && !isCall(x);
    if (this.flag(FACE_TICKETS.callOn) && ((isCall(a) && other(b)) || (isCall(b) && other(a)))) return "callOn";
    return null;
  }
  /** The spent item a weld charge re-arms on the Field fitter's ticket, or null. */
  rearmable(want?: PlantKey): PlantKey | null {
    if (!this.flag(FACE_TICKETS.rearm) || !this.spent.length) return null;
    return want && this.spent.includes(want) ? want : this.spent[this.spent.length - 1]!;
  }
  /** Why this order cannot be given now, or null. An order that cannot be carried out is refused and costs nothing. */
  illegal(o: Order): string | null {
    if (this.outcome) return "the fight is over";
    if (!(o.lamp >= 0 && o.lamp < this.ids.length)) return "no such machine to lamp";
    if (o.reset) {
      if (!this.flag(FACE_TICKETS.reset)) return "a reset wants the Fuse-setter's ticket";
      if (this.resetUsed) return "the plant has been reset once this fight already";
      if (!this.plant.includes(o.reset) || !this.used[o.reset]) return `the ${PLANT_NAME[o.reset]} has not been worked`;
    }
    const act = this.resolve(o.act);
    const why = this.illegalAct(act, o);
    if (why || !o.also) return why;
    const also = o.also;
    if (also === "same" || also === act) return "the second order must be another order";
    if (!this.pairs(act, also)) return "one order a beat";
    return this.illegalAct(also, o);
  }
  private illegalAct(act: ActKey, o: Order): string | null {
    if (act === "draw") {
      if (!this.flag(FACE_TICKETS.draw)) return "the draw wants the Flagman's ticket";
      if (this.drawUsed) return "the floor has been drawn on once this fight already";
    }
    // With a neighbour's machine still fighting, the face goes on after the player's is out: calls and the weld gun
    // were for the player's own machine only.
    if ((isCall(act) || act === "weld") && !this.own.alive) return `${this.name(0)} is out: ${act === "weld" ? "the weld gun has nothing of yours to mend" : "there is no machine of yours to call"}`;
    if (act === "switch" && this.unitsAlive().length < 2) return "there is no second unit to switch to";
    if ((act === "weld" || act === "fusee") && this.piece === "storekeeper" && this.phaseIn(this.beats) === 1 && this.bot(1).alive) return `${this.name(1)} issues nothing without a chit: the kit stays in the cab until he comes round the counter`;
    if (act === "weld" && this.welds <= 0) return "the weld gun is empty";
    if (act === "pump") {
      if (!this.wet) return "there is no pump on this level";
      if (this.waterNext() <= 0) return "the floor is dry: there is nothing to pump";
    }
    if (act === "fusee") {
      if (this.fusees <= 0) return "no fusees left";
      if (!this.bot(o.lamp).alive) return "the lamped machine is out";
      if (!this.inReach(o.lamp)) return `the lamped machine is more than ${this.reach} m from the refuge: the fusee will not reach`;
    }
    if ((PLANT_KEYS as string[]).includes(act)) {
      const k = act as PlantKey;
      if (!this.plant.includes(k)) return `the ${PLANT_NAME[k]} cannot be worked from refuge ${this.refuge} on this floor`;
      if (this.spent.includes(k) && o.reset !== k) return `the ${PLANT_NAME[k]} ${PLANT_PLURAL[k] ? "are" : "is"} spent`;
    }
    return null;
  }

  private call(k: CallKey, notes: string[]) {
    const own = this.own;
    if (k === "switch") {
      const others = this.unitsAlive().filter((i) => i !== this.markIndex());
      if (others.length) this.mark = others[0]!;
    }
    const target = this.ids[this.markIndex()]!;
    // "To me" is driven by the seam below; the pinned intent only keeps the machine's own brain quiet meanwhile.
    const maneuver: Maneuver = k === "hold" || k === "tome" ? "hold" : "engage";
    this.pin(own, target, maneuver, CALL_SECONDS, `operator: ${k}`);
    if (k === "tome") this.toMeUntil = this.world.fightTime + CALL_SECONDS - 1e-6;
    this.lastCall = k;
    notes.push(k === "press" ? "You called press." : k === "tome" ? "You called to me." : k === "hold" ? "You called hold." : `You called switch: ${this.name(this.mark)} is marked.`);
  }

  /** The seam: while a "to me" holds, drive the player's machine to its mark, stopping short of anything live. */
  private steer(b: Bot, w: World) {
    if (b.id !== this.ids[0] || w.fightTime >= this.toMeUntil || !b.controllable) return;
    const t = w.fightTime;
    const spot = this.spot;
    const pad = b.radius * 0.5 + 0.4;
    const zones: { x: number; y: number; hx: number; hy: number }[] = [];
    if (pitPhase(t) !== "closed") zones.push({ x: ARENA.pit.center.x, y: ARENA.pit.center.y, hx: ARENA.pit.half + pad, hy: ARENA.pit.half + pad });
    if (sawPhase(t) !== "down") for (const s of ARENA.saws.slots) zones.push({ x: s.center.x, y: s.center.y, hx: s.halfX + pad, hy: s.halfY + pad });
    for (const z of liveTraps(t)) zones.push({ x: z.center.x, y: z.center.y, hx: z.halfX + pad, hy: z.halfY + pad });
    // What the post has given notice of is known to the operator, and so to the call.
    for (const [k] of this.auto) for (const a of areaOf(k)) zones.push({ x: a.x, y: a.y, hx: a.hx + pad, hy: a.hy + pad });
    const inside = (p: { x: number; y: number }) => zones.some((z) => Math.abs(p.x - z.x) < z.hx && Math.abs(p.y - z.y) < z.hy);
    let nav = spot;
    const dx = spot.x - b.p.x;
    const dy = spot.y - b.p.y;
    const dist = Math.hypot(dx, dy);
    if (zones.length && dist > 0.5 && !inside(b.p)) {
      const steps = Math.ceil(dist / 0.5);
      for (let i = 1; i <= steps; i++) {
        const p = { x: b.p.x + (dx * i) / steps, y: b.p.y + (dy * i) / steps };
        if (!inside(p)) continue;
        nav = { x: b.p.x + (dx * (i - 1)) / steps, y: b.p.y + (dy * (i - 1)) / steps };
        break;
      }
    }
    driveTo(b, nav);
  }

  /** One beat. Throws on an order `illegal` would refuse. `onTick` is called after every tick with that tick's events. */
  runBeat(o: Order, onTick?: (events: SimEvent[]) => void): BeatReport {
    const why = this.illegal(o);
    if (why) throw new Error(why);
    const w = this.world;
    const act = this.resolve(o.act);
    const n = this.ids.length;
    this.aim = o.lamp;
    const rep: BeatReport = {
      beat: this.beats + 1,
      act,
      lamp: o.lamp,
      notes: [],
      hits: [],
      marks: [],
      hp0: Array.from({ length: n }, (_, i) => this.bot(i).hp),
      hp1: [],
      pos0: Array.from({ length: n }, (_, i) => ({ ...this.bot(i).p })),
      pos1: [],
      t0: w.fightTime,
      t1: w.fightTime,
    };
    // The Fuse-setter's reset comes first, so that the item reset may be worked in the same beat.
    if (o.reset) {
      const k = o.reset;
      this.used[k] = Math.max(0, (this.used[k] ?? 0) - 1);
      this.spent = this.spent.filter((x) => x !== k);
      this.resetUsed = true;
      rep.notes.push(`You reset the ${PLANT_NAME[k]}: it may be worked again.`);
    }
    // Two orders in a beat on a ticket: the call goes last, so that Same again repeats it.
    const acts: ActKey[] = o.also ? [act, o.also].sort((a, b) => Number(isCall(a)) - Number(isCall(b))) : [act];
    if (o.also) rep.also = o.also;
    for (const a of acts) this.apply(a, o, rep);
    // The Wet Levels: the water for this beat.
    if (this.wet && !acts.includes("pump")) {
      this.water = this.waterNext();
      if (this.water > 0) rep.notes.push(`Water over the south ${this.water} m of the floor.`);
    }
    this.postBegin(rep);

    const L = FLOORS[this.floor].live;
    let toFire = !!L && this.dischargeIn(this.beats);
    for (let k = 0; k < BEAT_TICKS && !this.settle(); k++) {
      const tick: SimEvent[] = [];
      const own = this.own, hp0 = own.alive ? own.hp : 0, inForce = this.noteLast;
      for (const e of this.d.step()) {
        this.note(rep, e, "cycle");
        tick.push(e);
      }
      if (toFire && w.phase === "fighting" && w.fightTime - rep.t0 >= L!.at) {
        toFire = false;
        this.discharge(rep, tick);
      }
      if (w.phase === "fighting" && (this.live.length || this.auto.length)) this.plantTick(rep, tick);
      this.fence();
      this.noteTick(hp0, inForce);
      onTick?.(tick);
    }
    this.live = [];
    this.auto = [];
    this.kickArmed = false;
    this.plateArmed = [false, false];
    this.cutHeld = [[], []];
    this.beats++;
    this.lamp = o.lamp;
    this.settle();
    this.postEnd(rep);
    this.governor(rep);
    rep.t1 = w.fightTime;
    for (let i = 0; i < n; i++) {
      rep.hp1.push(this.bot(i).hp);
      rep.pos1.push({ ...this.bot(i).p });
    }
    return rep;
  }

  /** The yard's tally for one tick: what the player's machine lost in it, laid to the rule in force going into it. */
  private noteTick(hp0: number, inForce: string) {
    const own = this.own;
    const id = own.alive ? own.intent?.ruleId ?? "" : "";
    const lost = hp0 - (own.alive ? own.hp : 0);
    this.noteLast = id && id !== "none" ? id : "";
    if (this.noteLast) this.noteTime[this.noteLast] = (this.noteTime[this.noteLast] ?? 0) + 1;
    if (!(lost > 1e-6)) return;
    const blame = inForce || this.noteLast;
    const full = Math.max(1, own.def.stats.hp);
    while (this.noteBeats.length <= this.beats) this.noteBeats.push({ lost: 0, by: {} });
    const b = this.noteBeats[this.beats]!;
    b.lost += lost / full;
    b.by[blame] = (b.by[blame] ?? 0) + lost / full;
  }

  /** One order of a beat, carried out at its head. */
  private apply(act: ActKey, o: Order, rep: BeatReport) {
    if (act === "wait") {
      rep.notes.push(o.lamp !== this.lamp ? `You moved the lamp to ${this.name(o.lamp)} and said nothing.` : "You said nothing.");
      this.lastCall = null;
    } else if ((CALL_KEYS as string[]).includes(act)) {
      this.call(act as CallKey, rep.notes);
    } else if (act === "draw") {
      this.drawUsed = true;
      this.drawUntil = this.world.fightTime + BEAT_SECONDS - 1e-6;
      this.lastCall = null;
      rep.notes.push(`You showed the flag: every machine on the floor is drawn on to refuge ${this.refuge} for the beat.`);
    } else if (act === "weld") {
      const own = this.own;
      const full = own.def.stats.hp;
      const before = own.hp;
      own.hp = Math.min(full, own.hp + this.horizon.weldFrac * full);
      this.welds--;
      this.lastCall = null;
      rep.notes.push(own.hp - before < 0.5 ? "You used the weld gun: there was nothing to mend." : `You used the weld gun: about ${Math.round(own.hp - before)} mended.`);
      // The Field fitter's ticket: the same charge re-arms one spent item of plant.
      const k = this.rearmable(o.plant);
      if (k) {
        this.spent = this.spent.filter((x) => x !== k);
        this.used[k] = Math.max(0, (this.used[k] ?? 0) - 1);
        rep.notes.push(`The same charge re-armed the ${PLANT_NAME[k]}.`);
      }
    } else if (act === "fusee") {
      const t = this.bot(o.lamp);
      t.stunFor(BEAT_SECONDS);
      this.fusees--;
      this.lastCall = null;
      rep.notes.push(`You threw a fusee at ${this.name(o.lamp)}: stalled for about ${t.stun.toFixed(1)} seconds.`);
    } else if (act === "pump") {
      const beats = this.pumpBeats();
      this.water = 0;
      this.dryUntil = this.beats + beats;
      this.lastCall = null;
      rep.notes.push(`You threw the pump lever: the floor is dry for ${beats} beats.`);
    } else {
      const k = act as PlantKey;
      this.used[k] = (this.used[k] ?? 0) + 1;
      const left = this.chargesLeft(k);
      if (left <= 0) this.spent.push(k);
      this.live.push(k);
      if (k === "kick") this.kickArmed = true;
      if (k === "plates") this.plateArmed = [true, true];
      this.lastCall = null;
      rep.notes.push(left > 0 ? `You worked the ${PLANT_NAME[k]}: ${left} more in it.` : `You worked the ${PLANT_NAME[k]}.`);
      // Plant Item 4/S answers the shutter bell through the beat that follows.
      if (k === "pit" && this.piece === "item" && this.phaseIn(this.beats) === 2) this.bellFrom = this.beats + 1;
    }
  }

  /**
   * The foreman's governor, at the head of the coming beat: with the machine under its threshold and a weld charge in
   * the gun, one charge is spent on it before the order is taken. The Storekeeper's counter stops it as it stops the gun.
   */
  private governor(rep: BeatReport) {
    const own = this.own;
    if (!this.govern || this.outcome || !own.alive || this.welds <= 0 || own.hpFrac >= this.govern) return;
    if (this.piece === "storekeeper" && this.phaseIn(this.beats) === 1 && this.bot(1).alive) return;
    const full = own.def.stats.hp;
    const before = own.hp;
    own.hp = Math.min(full, own.hp + this.horizon.weldFrac * full);
    this.welds--;
    rep.notes.push(`The governor spent a weld charge at ${Math.round((before / full) * 100)}%: about ${Math.round(own.hp - before)} mended.`);
  }

  /** Signal the winder: the cab is pulled out and the face is left. */
  withdraw() {
    if (!this.outcome) this.outcome = { win: false, reason: "withdrew", fightTime: this.world.fightTime };
  }

  /** Is the fight decided? Sets `outcome`. */
  private settle(): boolean {
    if (this.outcome) return true;
    const w = this.world;
    // Won when no unit is left, whichever of the player's side is standing; lost when the player's side is all out.
    const ours = this.ids.filter((_, i) => this.side[i] === 0);
    if (w.result) this.outcome = { win: w.result.winner !== null && ours.includes(w.result.winner), reason: w.result.reason, fightTime: w.fightTime };
    else if (!this.oursAlive().length) this.outcome = { win: false, reason: this.unitsAlive().length ? "last_standing" : "draw", fightTime: w.fightTime };
    else if (!this.unitsAlive().length) this.outcome = { win: true, reason: "last_standing", fightTime: w.fightTime };
    return this.outcome !== null;
  }

  private sideOf(victim: Bot | undefined, attackerId: string): Side | null {
    const a = this.world.bot(attackerId);
    if (!victim || !a || a === victim) return null;
    const rel = wrapAngle(Math.atan2(a.p.y - victim.p.y, a.p.x - victim.p.x) - victim.heading);
    const abs = Math.abs(rel);
    return abs < Math.PI / 4 ? "front" : abs > (3 * Math.PI) / 4 ? "rear" : rel > 0 ? "left" : "right";
  }

  private note(rep: BeatReport, e: SimEvent, src: Source) {
    if (e.type === "hit") {
      const v = this.world.bot(e.victim);
      const hazard = isHazard(e.weapon);
      rep.hits.push({
        a: e.attacker,
        v: e.victim,
        w: e.weapon,
        amt: e.amount,
        plant: src === "plant",
        post: src === "post",
        burn: e.weapon === "torch" && e.power === 0.2,
        side: hazard ? null : this.sideOf(v, e.attacker),
        zone: zoneWord(v?.p ?? e.at),
      });
      const toOwn = e.victim === this.ids[0];
      const T = this.tally;
      if (hazard) {
        if (src === "plant") toOwn ? (T.plantToOwn += e.amount) : (T.plantToUnit += e.amount);
        else toOwn ? (T.cycleToOwn += e.amount) : (T.cycleToUnit += e.amount);
      } else if (toOwn) T.unitToOwn += e.amount;
      else if (e.attacker === this.ids[0]) T.ownToUnit += e.amount;
    } else if (e.type === "pitted") rep.marks.push(`pitted:${e.bot}:${src}`);
    else if (e.type === "destroyed") rep.marks.push(`destroyed:${e.bot}`);
    else if (e.type === "trapped" && e.trap === "pad") rep.marks.push(`kicked:${e.bot}:${src}`);
    else if (e.type === "trapped" && e.trap === "shock") rep.marks.push(`stalled:${e.bot}:${src}`);
  }

  /** Plant worked this beat, by the operator or on the post's order, applied to whoever is there. Effects are World.hazards / World.traps, copied. */
  private plantTick(rep: BeatReport, tick: SimEvent[]) {
    const w = this.world;
    const t = w.fightTime;
    const credit = (b: Bot, window: number): Bot | null => b.heldBy ?? (t - b.lastHitAt < window ? w.bot(b.lastHitBy ?? "") ?? null : null);
    // Plant on a post's order comes live two seconds into its beat: time for one call to be obeyed.
    const F = FLOORS[this.floor];
    const late = t - rep.t0 >= AUTO_AFTER;
    const work: [PlantKey, Source][] = [...this.live.map((k): [PlantKey, Source] => [k, "plant"]), ...(late ? this.auto.filter(([k]) => !this.live.includes(k)) : [])];
    for (const [k, src] of work) {
      const emit = (e: SimEvent) => {
        this.note(rep, e, src);
        tick.push(e);
      };
      const ctx: WeaponContext = { bots: w.bots, time: t, emit, rng: () => w.rng.next() };
      // The Chargeman's heavy charge: plant the operator works acts on the adjoining patch of floor as well.
      const wide = src === "plant" && this.flag(FACE_TICKETS.heavy) ? patchOf(k, HEAVY_REACH) : null;
      const near = (b: Bot) => !!wide && onWide(b, wide);
      if (k === "cutw" || k === "cute") {
        const slot = k === "cutw" ? 0 : 1;
        if (F.holds) {
          // The bench: the cutter takes the first machine onto its slot, holds it for the beat, and touches nothing else.
          let held = this.cutHeld[slot]!;
          if (!held.length) {
            held = w.bots.filter((b) => b.alive && !b.airborne && !b.heldBy && (onSlot(b, slot) || near(b))).map((b) => b.id);
            this.cutHeld[slot] = held;
            for (const id of held) rep.marks.push(`caught:${id}:${src}`);
          }
          for (const id of held) {
            const b = w.bot(id);
            if (!b || !b.alive) continue;
            if (b.holding) releaseHold(ctx, b, "stunned");
            b.stun = Math.max(b.stun, 0.2);
            b.vel = { x: 0, y: 0 };
            b.knock = { x: 0, y: 0 };
            applyDamage(ctx, b, null, F.holds * b.def.stats.hp * DT, "saws", b.p, 0);
          }
          continue;
        }
        // When the slot is already up on the chamber's own cycle the world is doing the cutting itself.
        if (sawPhase(t) === "up") continue;
        for (const b of w.bots) {
          if (!b.alive || b.airborne || !(onSlot(b, slot) || near(b))) continue;
          const by = credit(b, 2.5);
          applyDamage(ctx, b, by, ARENA.saws.dps * DT, "saws", b.p, 0);
          b.knock.x += w.rng.range(-1, 1) * 6 * DT;
          b.knock.y += w.rng.range(-1, 1) * 6 * DT;
          if (!b.airborne && w.rng.next() < DT * 0.6 && b.alive && !b.heldBy) {
            b.airborne = true;
            b.vz = 3.5;
            b.launchedBy = by?.id ?? null;
          }
        }
      } else if (k === "burners") {
        const V = ARENA.vents;
        for (const b of w.bots) {
          if (!b.alive || b.airborne) continue;
          // The Furnace Master's own fire does not burn him.
          if (src === "post" && b.id === this.ids[1]) continue;
          let i = onVent(b.p, b.radius);
          // Widened, the nearest burner reaches a machine beside the row.
          if (i < 0 && near(b)) i = V.slots.reduce((best, s, j) => (Math.hypot(b.p.x - s.x, b.p.y - s.y) < Math.hypot(b.p.x - V.slots[best]!.x, b.p.y - V.slots[best]!.y) ? j : best), 0);
          if (i < 0 || ventPhase(i, t) === "erupting") continue;
          const by = credit(b, 3);
          b.ventedAt = t;
          if (b.burn <= 0) b.burnBy = by?.id ?? null;
          b.burn = Math.max(b.burn, V.burnTime);
          applyDamage(ctx, b, by, V.dps * DT * this.horizon.burnMul, "vent", b.p, 0);
        }
      } else if (k === "pit") {
        if (pitPhase(t) === "open") continue;
        for (const b of w.bots) {
          if (!b.alive || b.airborne || !(insidePit(b.p, b.radius * 0.35) || near(b))) continue;
          const by = b.heldBy?.id ?? (t - b.lastHitAt < 3 ? b.lastHitBy : null);
          if (b.heldBy) releaseHold(ctx, b.heldBy, "chosen");
          if (b.holding) releaseHold(ctx, b, "stunned");
          b.alive = false;
          b.eliminated = "pitted";
          b.vel = { x: 0, y: 0 };
          b.knock = { x: 0, y: 0 };
          const killer = by ? w.bot(by) : undefined;
          if (killer) killer.stats.damageDealt += b.hp;
          b.hp = 0;
          emit({ type: "pitted", bot: b.id, by, at: { ...b.p } });
        }
      } else if (k === "kick") {
        if (!this.kickArmed) continue;
        const P = ARENA.pad;
        const on = w.bots.filter((b) => b.alive && !b.airborne && (onPad(b.p, b.radius * 0.3) || near(b)));
        if (!on.length) continue;
        this.kickArmed = false;
        for (const b of on) {
          const by = credit(b, 3);
          if (b.heldBy) releaseHold(ctx, b.heldBy, "stunned");
          if (b.holding) releaseHold(ctx, b, "stunned");
          const massFactor = Math.min(1, 1.25 / b.mass);
          b.airborne = true;
          b.vz = P.launchVz * massFactor;
          b.launchedBy = by?.id ?? null;
          b.vel = { x: 0, y: 0 };
          b.knock.x += P.dir.x * P.launchForward * massFactor;
          b.knock.y += P.dir.y * P.launchForward * massFactor;
          emit({ type: "trapped", trap: "pad", bot: b.id, by: by?.id ?? null, at: { ...b.p } });
        }
      } else if (k === "plates") {
        const S = ARENA.shock;
        for (let plate = 0; plate < S.plates.length; plate++) {
          if (!this.plateArmed[plate]) continue;
          const P = S.plates[plate]!;
          const on = w.bots.filter((b) => b.alive && !b.airborne && (onShockPlate(b.p, b.radius, plate) || (!!wide && onWide(b, [{ x: P.center.x, y: P.center.y, hx: S.half + HEAVY_REACH, hy: S.half + HEAVY_REACH }]))));
          if (!on.length) continue;
          this.plateArmed[plate] = false;
          for (const b of on) {
            const by = credit(b, 3);
            emit({ type: "trapped", trap: "shock", bot: b.id, by: by?.id ?? null, at: { ...b.p } });
            b.stunFor(S.stun);
            applyDamage(ctx, b, by, S.damage, "shock", b.p, 1);
          }
        }
      }
    }
  }

  frac(i: number): number {
    return this.bot(i).hpFrac;
  }
  /** Everything that decides how the fight goes from here, as text. Two fights with equal hashes are the same fight. */
  hash(): string {
    const w = this.world;
    return `${w.fightTime.toFixed(4)}|${w.rng.state()}|${w.bots.map((b) => `${b.hp.toFixed(4)},${b.p.x.toFixed(4)},${b.p.y.toFixed(4)},${b.heading.toFixed(4)}`).join("|")}|${this.welds}${this.fusees}${this.spent.join("")}|${this.floor}${this.refuge}${this.plant.map((k) => this.used[k] ?? 0).join("")}|${this.water},${this.dryUntil}|${this.piece ?? ""}${this.phase},${this.turnAt},${this.bellFrom}|${+this.drawUsed}${+this.resetUsed},${this.drawUntil.toFixed(3)}`;
  }

  /**
   * What the descent is told. A unit that went down a pit is not beaten: it pays nothing and turns up a level lower.
   * A face taken on the clock counts the units still standing as beaten on the floor.
   */
  result(fighterIds: string[]): FaceOutcome {
    const o = this.outcome;
    const beaten: string[] = [];
    const pitted: string[] = [];
    for (const i of this.units()) {
      const b = this.bot(i);
      const id = fighterIds[i] ?? this.machines[i]!.fighter.id;
      if (b.eliminated === "pitted") pitted.push(id);
      else if (b.eliminated === "destroyed" || (o?.win && o.reason === "judges")) beaten.push(id);
    }
    const won = !!o?.win;
    const how: FaceOutcome["how"] = !o || o.reason === "withdrew" ? "withdrew" : o.reason === "judges" ? "clock" : !won ? "lost" : beaten.length ? "knockout" : "pit";
    const out: FaceOutcome = { won, how, beats: this.beats, toolsLeft: { weld: this.welds, fusee: this.fusees }, condition: this.own.alive ? this.own.hpFrac : 0, beaten, pitted };
    // The yard's note on the player's machine: the beat it lost most in, and the rule on its card it was obeying then.
    out.note = noteFrom(this.noteBeats, this.machines[0]!.build.logic.rules, { operator: "your order from the refuge" }, this.noteTime);
    const mates = this.mates();
    if (mates.length) {
      out.mateCondition = mates.map((i) => (this.bot(i).alive ? this.bot(i).hpFrac : 0));
      const by = mates.find((i) => this.bot(i).alive);
      if (won && !this.own.alive && by !== undefined) out.finishedBy = this.name(by);
    }
    return out;
  }
}
