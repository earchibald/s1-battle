/**
 * The face: one fight in the Deep with an operator. DOM-free, so a script can play it (scripts/works-face-check.ts).
 *
 * A port of the operator layer of scripts/delve-face.ts onto the arena simulator (src/sim), with the changes the
 * playtest proposed in the design book:
 *   1. A call is pinned for a second and a half, then the machine's own brain resumes.
 *   2. "Fall back" is "to me": the machine comes to the floor under the refuge.
 *   3. Every lamp forecasts (see ./words.ts); condition is always shown for every machine.
 *   4. A unit dropped down a pit is reported apart from one beaten on the floor.
 *   5. Tools are counted across the descent: the fight starts with what the config carries and hands back the rest.
 *   6. Every blow records which side of the machine it landed on and where on the floor.
 *
 * The floor is the arena's own, with its hazard cycle left running. One beat is 300 ticks (five seconds). The operator
 * gives one order a beat: a free call, a scarce tool, or an item of the chamber's plant, each item once a fight and
 * only from the refuge that reaches it. The lamp is aimed with the order.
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
import { machineFor, policyOf, theNet, type Machine } from "./machines";
import type { FaceOutcome } from "./types";

export const BEAT_TICKS = 300;
export const BEAT_SECONDS = BEAT_TICKS / 60;
export const MAX_BEATS = Math.round(ARENA.matchSeconds / BEAT_SECONDS);
/** How long a call is pinned on the machine before its own brain resumes. */
export const CALL_SECONDS = 1.5;
export const WELD_FRAC = 0.08;
export const FUSEE_REACH = 12;

export type RefugeKey = "A" | "B";
export type PlantKey = "burners" | "cutw" | "cute" | "pit" | "kick" | "plates";
export type CallKey = "press" | "tome" | "hold" | "switch";
export type ActKey = "wait" | "same" | CallKey | "weld" | "fusee" | PlantKey;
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
export const REFUGES: Record<RefugeKey, { name: string; at: { x: number; y: number }; spot: { x: number; y: number }; plant: PlantKey[] }> = {
  A: { name: "south gallery", at: { x: 0, y: -10 }, spot: { x: 0, y: -7.6 }, plant: ["burners", "cutw", "cute"] },
  B: { name: "north gallery", at: { x: 0, y: 10 }, spot: { x: 0, y: 4.0 }, plant: ["pit", "kick", "plates"] },
};

export interface Order {
  /** Machine index the lamp is on this beat: 0 the player's, 1.. the units. */
  lamp: number;
  act: ActKey;
}

export type Side = "front" | "rear" | "left" | "right";
export interface Hit {
  a: string;
  v: string;
  w: HitWeapon;
  amt: number;
  /** Came from plant the operator worked, not from the chamber's own cycle or a weapon. */
  plant: boolean;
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
  lamp: number;
  /** What the operator's own action did, in words. */
  notes: string[];
  hits: Hit[];
  /** "pitted:<id>:plant|cycle", "destroyed:<id>", "kicked:<id>:plant|cycle", "stalled:<id>:plant|cycle". */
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
  tools: { weld: number; fusee: number };
  refuge: RefugeKey;
  /** Metres added to the fusee's reach. */
  reachBonus?: number;
  /** The trained net, for machines whose brain is "net". Left out: the engine's. Null: every machine runs its rule tree. */
  net?: TrainedNet | null;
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

export class Face {
  d: SeatDriver;
  machines: Machine[];
  /** World ids: [0] is the player's machine, the rest are the units. */
  ids: string[];
  refuge: RefugeKey;
  reach: number;
  welds: number;
  fusees: number;
  spent: PlantKey[] = [];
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
  /** Fight time until which the machine is coming to the refuge on a "to me". */
  toMeUntil = -1;
  tally = { ownToUnit: 0, unitToOwn: 0, plantToUnit: 0, plantToOwn: 0, cycleToUnit: 0, cycleToOwn: 0 };

  constructor(setup: FaceSetup) {
    const seed = Math.abs(Math.floor(setup.seed)) % 2147483647;
    const cast = [setup.player, ...setup.units.slice(0, 2)];
    const net = setup.net === undefined ? theNet() : setup.net;
    this.machines = cast.map((f, i) => machineFor(f, i, net));
    this.ids = this.machines.map((m) => m.id);
    this.refuge = setup.refuge;
    this.reach = FUSEE_REACH + (setup.reachBonus ?? 0);
    this.welds = Math.max(0, Math.floor(setup.tools.weld));
    this.fusees = Math.max(0, Math.floor(setup.tools.fusee));
    const perms = permutations(cast.length);
    const seats = perms[seed % perms.length]!;
    const lineup: BotDef[] = [];
    this.machines.forEach((m, role) => (lineup[seats[role]!] = m.def));
    const told = cast.length > 2;
    const policies = new Map<string, Policy>();
    this.machines.forEach((m, role) => policies.set(m.id, policyOf(m, role, seed, net, told && role > 0 ? this.ids[0] : undefined)));
    const w = new World(lineup, seed);
    this.d = new SeatDriver(w, (b) => policies.get(b.id)!, { nudges: true });
    for (const m of this.machines) if (m.cadence !== undefined) this.d.cad.set(m.id, m.cadence);
    w.bots.forEach((b, i) => this.d.timers.set(b.id, (((seed * 7 + i * 13) % 10) / 10) * this.d.cadenceOf(b)));
    this.install();
    while (w.phase === "countdown") this.d.step();
  }

  private install() {
    this.d.world.seam = (b, w) => this.steer(b, w);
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
    f.live = [...this.live];
    f.plateArmed = [...this.plateArmed];
    f.tally = { ...this.tally };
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
  unitsAlive(): number[] {
    const out: number[] = [];
    for (let i = 1; i < this.ids.length; i++) if (this.bot(i).alive) out.push(i);
    return out;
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
  plantReady(): PlantKey[] {
    return REFUGES[this.refuge].plant.filter((k) => !this.spent.includes(k));
  }
  resolve(act: ActKey): ActKey {
    if (act !== "same") return act;
    if (!this.lastCall) return "wait";
    return this.lastCall === "switch" ? "press" : this.lastCall;
  }
  /** Why this order cannot be given now, or null. An order that cannot be carried out is refused and costs nothing. */
  illegal(o: Order): string | null {
    if (this.outcome) return "the fight is over";
    if (!(o.lamp >= 0 && o.lamp < this.ids.length)) return "no such machine to lamp";
    const act = this.resolve(o.act);
    if (act === "switch" && this.unitsAlive().length < 2) return "there is no second unit to switch to";
    if (act === "weld" && this.welds <= 0) return "the weld gun is empty";
    if (act === "fusee") {
      if (this.fusees <= 0) return "no fusees left";
      if (!this.bot(o.lamp).alive) return "the lamped machine is out";
      if (!this.inReach(o.lamp)) return `the lamped machine is more than ${this.reach} m from the refuge: the fusee will not reach`;
    }
    if ((PLANT_KEYS as string[]).includes(act)) {
      const k = act as PlantKey;
      if (!REFUGES[this.refuge].plant.includes(k)) return `the ${PLANT_NAME[k]} cannot be worked from refuge ${this.refuge}`;
      if (this.spent.includes(k)) return `the ${PLANT_NAME[k]} ${PLANT_PLURAL[k] ? "are" : "is"} spent`;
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
    const intent: Intent = {
      target,
      maneuver,
      danger: 0.2,
      source: "baseline",
      confidence: 1,
      probabilities: { [maneuver]: 1 },
      targetProbabilities: { [target]: 1 },
      latencyMs: 0,
      note: `operator: ${k}`,
      ruleId: "operator",
    };
    own.intent = intent;
    const until = this.world.fightTime + CALL_SECONDS - 1e-6;
    this.d.pins.set(own.id, { intent, until });
    if (k === "tome") this.toMeUntil = until;
    this.lastCall = k;
    notes.push(k === "press" ? "You called press." : k === "tome" ? "You called to me." : k === "hold" ? "You called hold." : `You called switch: ${this.name(this.mark)} is marked.`);
  }

  /** The seam: while a "to me" holds, drive the player's machine to the floor under the refuge, stopping short of anything live. */
  private steer(b: Bot, w: World) {
    if (b.id !== this.ids[0] || w.fightTime >= this.toMeUntil || !b.controllable) return;
    const t = w.fightTime;
    const spot = REFUGES[this.refuge].spot;
    const pad = b.radius * 0.5 + 0.4;
    const zones: { x: number; y: number; hx: number; hy: number }[] = [];
    if (pitPhase(t) !== "closed") zones.push({ x: ARENA.pit.center.x, y: ARENA.pit.center.y, hx: ARENA.pit.half + pad, hy: ARENA.pit.half + pad });
    if (sawPhase(t) !== "down") for (const s of ARENA.saws.slots) zones.push({ x: s.center.x, y: s.center.y, hx: s.halfX + pad, hy: s.halfY + pad });
    for (const z of liveTraps(t)) zones.push({ x: z.center.x, y: z.center.y, hx: z.halfX + pad, hy: z.halfY + pad });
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
    // controller.ts driveTo.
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

  /** One beat. Throws on an order `illegal` would refuse. `onTick` is called after every tick with that tick's events. */
  runBeat(o: Order, onTick?: (events: SimEvent[]) => void): BeatReport {
    const why = this.illegal(o);
    if (why) throw new Error(why);
    const w = this.world;
    const act = this.resolve(o.act);
    const n = this.ids.length;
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
    if (act === "wait") {
      rep.notes.push(o.lamp !== this.lamp ? `You moved the lamp to ${this.name(o.lamp)} and said nothing.` : "You said nothing.");
      this.lastCall = null;
    } else if ((CALL_KEYS as string[]).includes(act)) {
      this.call(act as CallKey, rep.notes);
    } else if (act === "weld") {
      const own = this.own;
      const full = own.def.stats.hp;
      const before = own.hp;
      own.hp = Math.min(full, own.hp + WELD_FRAC * full);
      this.welds--;
      this.lastCall = null;
      rep.notes.push(own.hp - before < 0.5 ? "You used the weld gun: there was nothing to mend." : `You used the weld gun: about ${Math.round(own.hp - before)} mended.`);
    } else if (act === "fusee") {
      const t = this.bot(o.lamp);
      t.stunFor(BEAT_SECONDS);
      this.fusees--;
      this.lastCall = null;
      rep.notes.push(`You threw a fusee at ${this.name(o.lamp)}: stalled for about ${t.stun.toFixed(1)} seconds.`);
    } else {
      const k = act as PlantKey;
      this.spent.push(k);
      this.live.push(k);
      if (k === "kick") this.kickArmed = true;
      if (k === "plates") this.plateArmed = [true, true];
      this.lastCall = null;
      rep.notes.push(`You worked the ${PLANT_NAME[k]}.`);
    }

    for (let k = 0; k < BEAT_TICKS && !this.settle(); k++) {
      const tick: SimEvent[] = [];
      for (const e of this.d.step()) {
        this.note(rep, e, false);
        tick.push(e);
      }
      if (w.phase === "fighting" && this.live.length) this.plantTick(rep, tick);
      onTick?.(tick);
    }
    this.live = [];
    this.kickArmed = false;
    this.plateArmed = [false, false];
    this.beats++;
    this.lamp = o.lamp;
    this.settle();
    rep.t1 = w.fightTime;
    for (let i = 0; i < n; i++) {
      rep.hp1.push(this.bot(i).hp);
      rep.pos1.push({ ...this.bot(i).p });
    }
    return rep;
  }

  /** Signal the winder: the cab is pulled out and the face is left. */
  withdraw() {
    if (!this.outcome) this.outcome = { win: false, reason: "withdrew", fightTime: this.world.fightTime };
  }

  /** Is the fight decided? Sets `outcome`. */
  private settle(): boolean {
    if (this.outcome) return true;
    const w = this.world;
    const own = this.own;
    if (w.result) this.outcome = { win: w.result.winner === own.id, reason: w.result.reason, fightTime: w.fightTime };
    else if (!own.alive) this.outcome = { win: false, reason: this.unitsAlive().length ? "last_standing" : "draw", fightTime: w.fightTime };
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

  private note(rep: BeatReport, e: SimEvent, plant: boolean) {
    if (e.type === "hit") {
      const v = this.world.bot(e.victim);
      const hazard = isHazard(e.weapon);
      rep.hits.push({
        a: e.attacker,
        v: e.victim,
        w: e.weapon,
        amt: e.amount,
        plant,
        burn: e.weapon === "torch" && e.power === 0.2,
        side: hazard ? null : this.sideOf(v, e.attacker),
        zone: zoneWord(v?.p ?? e.at),
      });
      const toOwn = e.victim === this.ids[0];
      const T = this.tally;
      if (hazard) {
        if (plant) toOwn ? (T.plantToOwn += e.amount) : (T.plantToUnit += e.amount);
        else toOwn ? (T.cycleToOwn += e.amount) : (T.cycleToUnit += e.amount);
      } else if (toOwn) T.unitToOwn += e.amount;
      else if (e.attacker === this.ids[0]) T.ownToUnit += e.amount;
    } else if (e.type === "pitted") rep.marks.push(`pitted:${e.bot}:${plant ? "plant" : "cycle"}`);
    else if (e.type === "destroyed") rep.marks.push(`destroyed:${e.bot}`);
    else if (e.type === "trapped" && e.trap === "pad") rep.marks.push(`kicked:${e.bot}:${plant ? "plant" : "cycle"}`);
    else if (e.type === "trapped" && e.trap === "shock") rep.marks.push(`stalled:${e.bot}:${plant ? "plant" : "cycle"}`);
  }

  /** Plant the operator worked this beat, applied to whoever is there. Effects are World.hazards / World.traps, copied. */
  private plantTick(rep: BeatReport, tick: SimEvent[]) {
    const w = this.world;
    const t = w.fightTime;
    const emit = (e: SimEvent) => {
      this.note(rep, e, true);
      tick.push(e);
    };
    const ctx: WeaponContext = { bots: w.bots, time: t, emit, rng: () => w.rng.next() };
    const credit = (b: Bot, window: number): Bot | null => b.heldBy ?? (t - b.lastHitAt < window ? w.bot(b.lastHitBy ?? "") ?? null : null);
    for (const k of this.live) {
      if (k === "cutw" || k === "cute") {
        // The slot is already up on the chamber's own cycle: the world is doing this itself.
        if (sawPhase(t) === "up") continue;
        const slot = k === "cutw" ? 0 : 1;
        for (const b of w.bots) {
          if (!b.alive || b.airborne || !onSlot(b, slot)) continue;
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
          const i = onVent(b.p, b.radius);
          if (i < 0 || ventPhase(i, t) === "erupting") continue;
          const by = credit(b, 3);
          b.ventedAt = t;
          if (b.burn <= 0) b.burnBy = by?.id ?? null;
          b.burn = Math.max(b.burn, V.burnTime);
          applyDamage(ctx, b, by, V.dps * DT, "vent", b.p, 0);
        }
      } else if (k === "pit") {
        if (pitPhase(t) === "open") continue;
        for (const b of w.bots) {
          if (!b.alive || b.airborne || !insidePit(b.p, b.radius * 0.35)) continue;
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
        const on = w.bots.filter((b) => b.alive && !b.airborne && onPad(b.p, b.radius * 0.3));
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
          const on = w.bots.filter((b) => b.alive && !b.airborne && onShockPlate(b.p, b.radius, plate));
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
    return `${w.fightTime.toFixed(4)}|${w.rng.state()}|${w.bots.map((b) => `${b.hp.toFixed(4)},${b.p.x.toFixed(4)},${b.p.y.toFixed(4)},${b.heading.toFixed(4)}`).join("|")}|${this.welds}${this.fusees}${this.spent.join("")}`;
  }

  /**
   * What the descent is told. A unit that went down a pit is not beaten: it pays nothing and turns up a level lower.
   * A face taken on the clock counts the units still standing as beaten on the floor.
   */
  result(fighterIds: string[]): FaceOutcome {
    const o = this.outcome;
    const beaten: string[] = [];
    const pitted: string[] = [];
    for (let i = 1; i < this.ids.length; i++) {
      const b = this.bot(i);
      const id = fighterIds[i] ?? this.machines[i]!.fighter.id;
      if (b.eliminated === "pitted") pitted.push(id);
      else if (b.eliminated === "destroyed" || (o?.win && o.reason === "judges")) beaten.push(id);
    }
    const won = !!o?.win;
    const how: FaceOutcome["how"] = !o || o.reason === "withdrew" ? "withdrew" : o.reason === "judges" ? "clock" : !won ? "lost" : beaten.length ? "knockout" : "pit";
    return { won, how, beats: this.beats, toolsLeft: { weld: this.welds, fusee: this.fusees }, condition: this.own.alive ? this.own.hpFrac : 0, beaten, pitted };
  }
}
