/**
 * The face: one fight in the Deep, with an operator. The player's machine fights on its own rule tree; the
 * operator sits in a refuge at the edge of the floor and does ONE thing per beat (300 ticks, five seconds):
 * a free call to the machine, a scarce tool, or an item of the chamber's plant. A lamp, aimed at one
 * machine each beat, is free and gives information. This script is the whole operator layer; nothing under
 * src/ or shared/ knows about it.
 *
 *   npx tsx scripts/delve-face.ts new <statefile> [--seed N] [--scenario aisle|hall|pair] [--bot saw|torch|...] [--lamp stores|deputy]
 *   npx tsx scripts/delve-face.ts refuge <statefile> A|B
 *   npx tsx scripts/delve-face.ts show <statefile>
 *   npx tsx scripts/delve-face.ts beat <statefile> --lamp own|unit|unit2 --do <action>
 *   npx tsx scripts/delve-face.ts measure [--scenario S] [--bot K] [--policies a,b] [--n 400] [--refuge A|B]
 *                                         [--budget B] [--enemies saw:40,hammer:40] [--beat 300] [--json file]
 *                                         [--call-seconds S] [--fusee-seconds S]
 *   npx tsx scripts/delve-face.ts tables <json file>...
 *   npx tsx scripts/delve-face.ts verify [--n 40]
 *   npx tsx scripts/delve-face.ts stagger [--scenario S] [--bot K] [--n 400]
 *
 * THE FIGHT. The existing arena floor with its own hazard cycle left running (src/sim/arena.ts), the player's
 * stock build on its stock rule tree, and:
 *   aisle  one Company unit: the stock saw raised to 80 points (see `raise`).
 *   hall   one Company unit: the stock hammer raised to 90 points.
 *   pair   two units flattened to 40 points each (saw and hammer), both told to go for the player: their rule
 *          trees are shown a floor with only the player on it. The engine has no sides, so their weapons
 *          still hit whatever is in the arc, each other included; `measure` reports how much.
 * Over-budget builds need no bypass: defFromBuild does not validate. Fight number N plays on engine seed
 * 5000 + floor(N / orders) in seat order N % orders (2 orders for a duel, 6 for the pair). Driver.start
 * staggers first decisions by (seed * 7 + seat * 13) % 10, so the last digit of the seed is a setting of the
 * fight; any multiple of orders * 10 fights meets every seating with every stagger equally often.
 *
 * WHAT THE OPERATOR CAN DO, one per beat.
 *   Calls (free). press: Engage on the marked unit. back: Retreat. hold: Hold, facing the marked unit.
 *     switch (pair only): mark the other unit and press it. A call is put on the machine at once and pinned
 *     with Driver.pins for the beat; the rule tree takes over again at its first decision after that. A call
 *     can ask for a manoeuvre the build never bought (Hold on a saw): the controller does not check.
 *   wait: nothing; the machine's own brain drives. same: last beat's call again if it was a call, else wait.
 *   Tools. weld gun, 2: +8% of full condition to your machine, capped at full. fusee, 2: the lamped machine
 *     is stalled for the beat through Bot.stunFor, so its gyro shortens it as it shortens any stun; it only
 *     reaches a machine within 12 m of the refuge.
 *   Plant, each item once a fight, live for the beat it is worked, on whatever is there, your machine
 *   included. Each applies the arena's own effect, copied from World.hazards / World.traps, off its cycle:
 *     burners      all five flame vents: 12 a second and set alight, to any machine on a vent.
 *     west cutter  the west kill-saw slot is up: 14 a second, jostle and hop. east cutter: the east slot.
 *     pit lever    the trapdoor is open: a machine whose centre is over it is gone.
 *     kick plate   the launch pad is armed: it throws the first machine onto it (north) and is then spent.
 *     live plates  both shock plates are armed: each discharges once on the first machine onto it
 *                  (8 damage, 1.6 s stall before gyro).
 *   Refuge A, the south gallery (0, -10), reaches burners and both cutters. Refuge B, the north gallery
 *   (0, 10), reaches pit lever, kick plate and live plates.
 *   The lamp. stores: the exact condition of the lamped machine; unlamped machines read as one of four
 *   words. Deputy's: what the lamped machine does in the coming beat if the operator waits, found by
 *   stepping a fork of the fight (Driver.fork) one beat and putting what happened into words.
 *
 * WHAT IS FAKED. Plant worked off its cycle is invisible to both drivers: the controller's hazard avoidance
 * reads the cycle in arena.ts, so nothing steers round a cutter the operator raised. Plant effects run after
 * World.step, so a machine put out by plant ends the fight one tick late (the script notices at once).
 * Welding writes hp directly; the engine has no repair.
 *
 * MEASURE. Operator policies, each over the same fights: none (the machine alone), random (any legal order,
 * any refuge), careless (weld, weld, fusee, fusee, each item of plant, then press for ever), heuristic and
 * heuristic-deputy (a hand-written operator reading only the screen, with either lamp), heuristic-press and
 * heuristic-hold (the same with a standing call in place of wait), always-press / -hold / -back, look1 and
 * look3 (the order whose fork scores best after 1 or 3 beats, the operator waiting after the first; score is
 * the difference in condition, plus or minus one once the fight is decided), look3-blind (the same scored on
 * forks with other dice), look3-fog and calls-fog (scored on three forks with other dice and with every
 * machine's next decision redrawn, so the choice cannot lean on fine timing nobody could see; look3-fog5 uses
 * five such forks and counts how often one order beats another in all five), calls / tools /
 * plant (look3 confined to one family), saboteur (look3 choosing the worst). look3 also counts how often the choice mattered ("decision density").
 *
 * The trained network is not used: its policy samples from its own closure-held random stream, which a fork
 * cannot copy, and the lookahead and the Deputy's lamp both need forks that replay exactly.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import type { BotDef } from "../shared/bots/common";
import { stockBuild } from "../shared/bots/index";
import { LEVEL_COST, PART_KEYS, TECHNIQUE_BY_M, cloneBuild, costOf, type BotBuild } from "../shared/build";
import { defFromBuild } from "../shared/logic";
import { BOT_KINDS, type BotKind, type Intent, type Maneuver } from "../shared/types";
import { ARENA, insidePit, onPad, onShockPlate, onVent, padFireCount, pitPhase, sawPhase, shockPulseCount, ventPhase } from "../src/sim/arena";
import type { Bot } from "../src/sim/bot";
import { DT, Driver, baselinePolicy, type Policy } from "../src/sim/driver";
import type { HitWeapon, SimEvent } from "../src/sim/events";
import { makeRng, type Rng } from "../src/sim/math";
import { sense } from "../src/sim/perception";
import { quickSim, runMatch } from "../src/sim/quicksim";
import { applyDamage, releaseHold, type WeaponContext } from "../src/sim/weapons";

/* ------------------------------------------------------------------------------------------------ */
/* Builds and scenarios                                                                              */
/* ------------------------------------------------------------------------------------------------ */

/** Over budget: while a step fits, add one level to the part whose level is lowest (ties: earliest in PART_KEYS). */
function raise(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  for (;;) {
    const left = budget - costOf(b).total;
    let pick: (typeof PART_KEYS)[number] | null = null;
    for (const k of PART_KEYS) {
      if (b.levels[k] >= 5) continue;
      if (LEVEL_COST[b.levels[k] + 1] - LEVEL_COST[b.levels[k]] > left) continue;
      if (pick === null || b.levels[k] < b.levels[pick]) pick = k;
    }
    if (pick === null) break;
    b.levels[pick]++;
  }
  return b;
}

/** Under budget: the "flatten" rule of scripts/companion-fights.ts, copied (importing would run it). */
function flatten(stock: BotBuild, budget: number): BotBuild {
  const b = cloneBuild(stock);
  while (costOf(b).total > budget) {
    let pick: (typeof PART_KEYS)[number] | null = null;
    for (const k of PART_KEYS) if (b.levels[k] > 0 && (pick === null || b.levels[k] >= b.levels[pick])) pick = k;
    if (pick === null) break;
    b.levels[pick]--;
  }
  while (costOf(b).total > budget) {
    let pick = -1;
    for (let i = 0; i < b.techniques.length; i++) {
      const m = b.techniques[i];
      const c = TECHNIQUE_BY_M[m]?.cost ?? 0;
      if (m === "engage" || c === 0) continue;
      if (pick < 0 || c >= (TECHNIQUE_BY_M[b.techniques[pick]]?.cost ?? 0)) pick = i;
    }
    if (pick < 0) break;
    const gone = b.techniques[pick];
    b.techniques.splice(pick, 1);
    b.logic.rules = b.logic.rules.filter((r) => r.maneuver !== gone);
  }
  return b;
}

/** 60 is the stock build untouched, whatever it costs (58 to 60). */
function buildAt(kind: BotKind, budget: number): BotBuild {
  const stock = stockBuild(kind);
  return budget === 60 ? stock : budget > 60 ? raise(stock, budget) : flatten(stock, budget);
}

interface EnemySpec {
  kind: BotKind;
  budget: number;
}
interface Scenario {
  key: string;
  title: string;
  enemies: EnemySpec[];
  /** Enemies see only the player. */
  told: boolean;
}
const SCENARIOS: Record<string, Scenario> = {
  aisle: { key: "aisle", title: "stores aisle", enemies: [{ kind: "saw", budget: 80 }], told: false },
  hall: { key: "hall", title: "winding hall", enemies: [{ kind: "hammer", budget: 90 }], told: false },
  pair: {
    key: "pair",
    title: "lamp room",
    enemies: [
      { kind: "saw", budget: 40 },
      { kind: "hammer", budget: 40 },
    ],
    told: true,
  },
};

const SEED0 = 5000;

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const out: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

interface Setup {
  scenario: Scenario;
  bot: BotKind;
  fight: number;
  seed: number;
  lineup: BotDef[];
  /** Machine ids: [0] is the player's, the rest are the units. */
  ids: string[];
  policyFor: (b: Bot) => Policy;
}

function makeSetup(scenario: Scenario, bot: BotKind, fight: number): Setup {
  const own = defFromBuild(stockBuild(bot));
  const taken = new Set([own.name]);
  const enemies = scenario.enemies.map((e) => {
    const b = buildAt(e.kind, e.budget);
    // Same length keeps the circling direction, which the controller reads off the id's length.
    for (const c of ["X", "Y", "Z"]) {
      if (!taken.has(b.name)) break;
      b.name = b.name.slice(0, -1) + c;
    }
    taken.add(b.name);
    return defFromBuild(b);
  });
  const cast = [own, ...enemies];
  const perms = permutations(cast.length);
  const seats = perms[fight % perms.length];
  const lineup: BotDef[] = [];
  cast.forEach((def, role) => (lineup[seats[role]] = def));
  const ownId = own.name;
  const told: Policy = (b, w) => {
    const pl = w.bot(ownId);
    if (!pl || !pl.alive) return baselinePolicy(b, w);
    return b.def.baseline(sense(b, [b, pl], w.fightTime, w.timeLeft));
  };
  const policyFor = (b: Bot): Policy => (scenario.told && b.id !== ownId ? told : baselinePolicy);
  return { scenario, bot, fight, seed: SEED0 + Math.floor(fight / perms.length), lineup, ids: cast.map((d) => d.name), policyFor };
}

/* ------------------------------------------------------------------------------------------------ */
/* The operator layer                                                                                */
/* ------------------------------------------------------------------------------------------------ */

let BEAT_TICKS = 300;
const beatSeconds = () => BEAT_TICKS / 60;
/** Sensitivity settings for `measure`: how long a call is pinned and how long a fusee stalls. Null: the beat. */
let CALL_SECONDS: number | null = null;
let FUSEE_SECONDS: number | null = null;
const WELD_FRAC = 0.08;
const WELDS = 2;
const FUSEES = 2;
const FUSEE_REACH = 12;

type RefugeKey = "A" | "B";
type PlantKey = "burners" | "cutw" | "cute" | "pit" | "kick" | "plates";
type CallKey = "press" | "back" | "hold" | "switch";
type ActKey = "wait" | "same" | CallKey | "weld" | "fusee" | PlantKey;
const PLANT_KEYS: PlantKey[] = ["burners", "cutw", "cute", "pit", "kick", "plates"];
const CALL_KEYS: CallKey[] = ["press", "back", "hold", "switch"];
const PLANT_NAME: Record<PlantKey, string> = { burners: "burners", cutw: "west cutter", cute: "east cutter", pit: "pit lever", kick: "kick plate", plates: "live plates" };
const REFUGES: Record<RefugeKey, { name: string; at: { x: number; y: number }; plant: PlantKey[] }> = {
  A: { name: "south gallery", at: { x: 0, y: -10 }, plant: ["burners", "cutw", "cute"] },
  B: { name: "north gallery", at: { x: 0, y: 10 }, plant: ["pit", "kick", "plates"] },
};

interface Order {
  /** Machine index the lamp is on this beat: 0 the player's, 1.. the units. */
  lamp: number;
  act: ActKey;
}

interface Hit {
  a: string;
  v: string;
  w: HitWeapon;
  amt: number;
  /** Came from plant the operator worked, not from the chamber's own cycle or a weapon. */
  plant: boolean;
  /** A burn tick, not a direct flame hit. */
  burn: boolean;
}
interface BeatReport {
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
}

interface Outcome {
  win: boolean;
  reason: "last_standing" | "judges" | "draw";
  fightTime: number;
}

const HAZARD_WEAPONS: HitWeapon[] = ["saws", "vent", "shock"];

function inArea(b: Bot, k: PlantKey): boolean {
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
/** arena.ts onSaws, for one slot. */
function onSlot(b: Bot, i: number): boolean {
  const s = ARENA.saws.slots[i];
  return Math.abs(b.p.x - s.center.x) < s.halfX + b.radius * 0.5 && Math.abs(b.p.y - s.center.y) < s.halfY + b.radius * 0.5;
}

class Face {
  d: Driver;
  ids: string[];
  refuge: RefugeKey;
  welds = WELDS;
  fusees = FUSEES;
  spent: PlantKey[] = [];
  /** Machine index of the unit calls are aimed at. */
  mark = 1;
  lastCall: CallKey | null = null;
  lamp = 1;
  beats = 0;
  outcome: Outcome | null = null;
  /** Plant live during the beat being stepped. */
  private live: PlantKey[] = [];
  private kickArmed = false;
  private plateArmed = [false, false];
  /** Running damage tallies for `measure`. */
  tally = { ownToUnit: 0, unitToOwn: 0, unitToUnit: 0, plantToUnit: 0, plantToOwn: 0, cycleToUnit: 0, cycleToOwn: 0, plantPitUnit: 0, plantPitOwn: 0 };

  constructor(setup: Setup, refuge: RefugeKey) {
    this.d = Driver.start(setup.lineup, setup.seed, setup.policyFor);
    this.ids = setup.ids;
    this.refuge = refuge;
    while (this.d.world.phase === "countdown") this.d.step();
  }

  clone(): Face {
    const f = Object.assign(Object.create(Face.prototype) as Face, this);
    f.d = this.d.fork();
    f.spent = [...this.spent];
    f.live = [...this.live];
    f.plateArmed = [...this.plateArmed];
    f.tally = { ...this.tally };
    return f;
  }
  /** Give this copy different dice (critical rolls, saw jostle) from here on. */
  reseed(seed: number) {
    (this.d.world as unknown as { rng: Rng }).rng = makeRng(seed);
  }

  /** Different dice and different decision timing: every machine's next decision is redrawn within its cadence. */
  fog(seed: number) {
    this.reseed(seed);
    const r = mulberry(seed ^ 0x9e3779b9);
    for (const b of this.world.bots) this.d.timers.set(b.id, r() * this.d.cadenceOf(b));
  }

  get world() {
    return this.d.world;
  }
  bot(i: number): Bot {
    return this.d.world.bot(this.ids[i])!;
  }
  get own(): Bot {
    return this.bot(0);
  }
  get units(): Bot[] {
    return this.ids.slice(1).map((id) => this.d.world.bot(id)!);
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
    return b.alive && Math.hypot(b.p.x - r.x, b.p.y - r.y) <= FUSEE_REACH;
  }
  plantReady(): PlantKey[] {
    return REFUGES[this.refuge].plant.filter((k) => !this.spent.includes(k));
  }
  resolve(act: ActKey): ActKey {
    if (act !== "same") return act;
    if (!this.lastCall) return "wait";
    return this.lastCall === "switch" ? "press" : this.lastCall;
  }
  /** Why this order cannot be given now, or null. */
  illegal(o: Order): string | null {
    if (this.outcome) return "the fight is over";
    if (!(o.lamp >= 0 && o.lamp < this.ids.length)) return "no such machine to lamp";
    const act = this.resolve(o.act);
    if (act === "switch" && this.unitsAlive().length < 2) return "there is no second unit to switch to";
    if (act === "weld" && this.welds <= 0) return "the weld gun is empty";
    if (act === "fusee") {
      if (this.fusees <= 0) return "no fusees left";
      if (!this.bot(o.lamp).alive) return "the lamped machine is out";
      if (!this.inReach(o.lamp)) return `the lamped machine is more than ${FUSEE_REACH} m from the refuge: the fusee will not reach`;
    }
    if ((PLANT_KEYS as string[]).includes(act)) {
      const k = act as PlantKey;
      if (!REFUGES[this.refuge].plant.includes(k)) return `the ${PLANT_NAME[k]} cannot be worked from refuge ${this.refuge}`;
      if (this.spent.includes(k)) return `the ${PLANT_NAME[k]} ${k === "burners" || k === "plates" ? "are" : "is"} spent`;
    }
    return null;
  }

  private call(k: CallKey, notes: string[]) {
    const own = this.own;
    if (k === "switch") {
      const others = this.unitsAlive().filter((i) => i !== this.markIndex());
      if (others.length) this.mark = others[0];
    }
    const target = this.ids[this.markIndex()];
    const maneuver: Maneuver = k === "back" ? "retreat" : k === "hold" ? "hold" : "engage";
    const intent: Intent = {
      target,
      maneuver,
      danger: k === "back" ? 0.8 : 0.2,
      source: "baseline",
      confidence: 1,
      probabilities: { [maneuver]: 1 },
      targetProbabilities: { [target]: 1 },
      latencyMs: 0,
      note: `operator: ${k}`,
      ruleId: "operator",
    };
    own.intent = intent;
    this.d.pins.set(own.id, { intent, until: this.world.fightTime + (CALL_SECONDS ?? beatSeconds()) - 1e-6 });
    this.lastCall = k;
    notes.push(k === "press" ? "You called press." : k === "back" ? "You called fall back." : k === "hold" ? "You called hold." : `You called switch: ${this.label(this.mark)} is marked.`);
  }

  /** How a machine is named in a sentence. */
  label(i: number): string {
    if (i === 0) return "your machine";
    return this.ids.length > 2 ? (i === 1 ? "the first unit" : "the second unit") : "the unit";
  }
  labelOf(id: string): string {
    const i = this.ids.indexOf(id);
    return i < 0 ? "the chamber" : this.label(i);
  }

  /** One beat. Throws on an order `illegal` would refuse. */
  runBeat(o: Order): BeatReport {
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
    };
    if (act === "wait") {
      rep.notes.push("You waited.");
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
      rep.notes.push(own.hp - before < 0.5 ? "You used the weld gun: there was nothing to repair." : `You used the weld gun: your machine is repaired by about ${Math.round(own.hp - before)}.`);
    } else if (act === "fusee") {
      const t = this.bot(o.lamp);
      t.stunFor(FUSEE_SECONDS ?? beatSeconds());
      this.fusees--;
      this.lastCall = null;
      rep.notes.push(`You threw a fusee at ${this.label(o.lamp)}: it stalls for about ${t.stun.toFixed(1)} s.`);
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
      for (const e of this.d.step()) this.note(rep, e, false);
      if (w.phase === "fighting" && this.live.length) this.plantTick(rep);
    }
    this.live = [];
    this.kickArmed = false;
    this.plateArmed = [false, false];
    this.beats++;
    this.lamp = o.lamp;
    this.settle();
    for (let i = 0; i < n; i++) {
      rep.hp1.push(this.bot(i).hp);
      rep.pos1.push({ ...this.bot(i).p });
    }
    return rep;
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

  private note(rep: BeatReport, e: SimEvent, plant: boolean) {
    if (e.type === "hit") {
      rep.hits.push({ a: e.attacker, v: e.victim, w: e.weapon, amt: e.amount, plant, burn: e.weapon === "torch" && e.power === 0.2 });
      const hazard = HAZARD_WEAPONS.includes(e.weapon);
      const toOwn = e.victim === this.ids[0];
      const T = this.tally;
      if (hazard) {
        if (plant) toOwn ? (T.plantToOwn += e.amount) : (T.plantToUnit += e.amount);
        else toOwn ? (T.cycleToOwn += e.amount) : (T.cycleToUnit += e.amount);
      } else if (toOwn) T.unitToOwn += e.amount;
      else if (e.attacker === this.ids[0]) T.ownToUnit += e.amount;
      else if (e.attacker !== "arena") T.unitToUnit += e.amount;
    } else if (e.type === "pitted") {
      rep.marks.push(`pitted:${e.bot}:${plant ? "plant" : "cycle"}`);
      if (plant) e.bot === this.ids[0] ? this.tally.plantPitOwn++ : this.tally.plantPitUnit++;
    } else if (e.type === "destroyed") rep.marks.push(`destroyed:${e.bot}`);
    else if (e.type === "trapped" && e.trap === "pad") rep.marks.push(`kicked:${e.bot}:${plant ? "plant" : "cycle"}`);
    else if (e.type === "trapped" && e.trap === "shock") rep.marks.push(`stalled:${e.bot}:${plant ? "plant" : "cycle"}`);
  }

  /** Plant the operator worked this beat, applied to whoever is there. Effects are World.hazards / World.traps, copied. */
  private plantTick(rep: BeatReport) {
    const w = this.world;
    const t = w.fightTime;
    const ctx: WeaponContext = { bots: w.bots, time: t, emit: (e) => this.note(rep, e, true), rng: () => w.rng.next() };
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
          ctx.emit({ type: "pitted", bot: b.id, by, at: { ...b.p } });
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
          ctx.emit({ type: "trapped", trap: "pad", bot: b.id, by: by?.id ?? null, at: { ...b.p } });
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
            ctx.emit({ type: "trapped", trap: "shock", bot: b.id, by: by?.id ?? null, at: { ...b.p } });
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
  /** The lookahead's score: condition difference, plus or minus one once the fight is decided. */
  score(): number {
    const units = this.units;
    const s = this.own.hpFrac - units.reduce((a, b) => a + b.hpFrac, 0) / units.length;
    return this.outcome ? s + (this.outcome.win ? 1 : -1) : s;
  }
  hash(): string {
    const w = this.world;
    return `${w.fightTime.toFixed(4)}|${w.rng.state()}|${w.bots.map((b) => `${b.hp.toFixed(4)},${b.p.x.toFixed(4)},${b.p.y.toFixed(4)},${b.heading.toFixed(4)}`).join("|")}|${this.welds}${this.fusees}${this.spent.join("")}`;
  }
}

/* ------------------------------------------------------------------------------------------------ */
/* Words and the screen                                                                              */
/* ------------------------------------------------------------------------------------------------ */

const clock = (s: number) => `${Math.floor((s + 0.01) / 60)}:${String(Math.floor((s + 0.01) % 60)).padStart(2, "0")}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

function conditionWord(frac: number): string {
  if (frac > 0.75) return "sound";
  if (frac > 0.5) return "marked";
  if (frac > 0.25) return "damaged";
  return "failing";
}
function zoneWord(p: { x: number; y: number }): string {
  const ns = p.y > 3.3 ? "north" : p.y < -3.3 ? "south" : "";
  const ew = p.x > 3.3 ? "east" : p.x < -3.3 ? "west" : "";
  return ns && ew ? `${ns}-${ew}` : ns || ew || "centre";
}
function standingOn(b: Bot): PlantKey[] {
  return PLANT_KEYS.filter((k) => inArea(b, k));
}

/** What happened in a beat, as sentences. `only` keeps the sentences that concern one machine (the Deputy's lamp). */
function beatWords(face: Face, rep: BeatReport, only?: number): string[] {
  const out: string[] = [];
  const ids = face.ids;
  const about = (id: string) => only === undefined || ids[only] === id;
  // Weapon blows, attacker to victim.
  for (const a of ids) {
    for (const v of ids) {
      if (a === v || !(about(a) || about(v))) continue;
      const hs = rep.hits.filter((h) => h.a === a && h.v === v && !h.burn && !HAZARD_WEAPONS.includes(h.w) && h.w !== "wall" && h.w !== "landing");
      if (!hs.length) continue;
      const sum = hs.reduce((s, h) => s + h.amt, 0);
      out.push(`${cap(face.labelOf(a))} struck ${face.labelOf(v)} ${times(hs.length)} for about ${Math.round(sum)}.`);
    }
  }
  for (const v of ids) {
    if (!about(v)) continue;
    const thrown = rep.hits.filter((h) => h.v === v && (h.w === "wall" || h.w === "landing")).reduce((s, h) => s + h.amt, 0);
    if (thrown >= 0.5) out.push(`${cap(face.labelOf(v))} was thrown about and took about ${Math.round(thrown)}.`);
    const burn = rep.hits.filter((h) => h.v === v && h.burn).reduce((s, h) => s + h.amt, 0);
    if (burn >= 0.5) out.push(`${cap(face.labelOf(v))} burned for about ${Math.round(burn)}.`);
    for (const [w, name] of [
      ["saws", "cutters"],
      ["vent", "burners"],
      ["shock", "live plates"],
    ] as [HitWeapon, string][]) {
      for (const plant of [true, false]) {
        const sum = rep.hits.filter((h) => h.v === v && h.w === w && h.plant === plant).reduce((s, h) => s + h.amt, 0);
        if (sum >= 0.5) out.push(`The ${name}${plant ? ", on your working," : ", on the chamber's own cycle,"} caught ${face.labelOf(v)} for about ${Math.round(sum)}.`);
      }
    }
  }
  for (const m of rep.marks) {
    const [what, id, src] = m.split(":");
    if (!about(id)) continue;
    const who = cap(face.labelOf(id));
    const how = src === "plant" ? "on your working" : "on the chamber's own cycle";
    if (what === "pitted") out.push(`${who} went down the pit, ${how}.`);
    else if (what === "kicked") out.push(`The kick plate threw ${face.labelOf(id)}, ${how}.`);
    else if (what === "stalled") out.push(`A live plate stalled ${face.labelOf(id)}, ${how}.`);
    else if (what === "destroyed") out.push(`${who} is destroyed.`);
  }
  return out;
}

/** The Deputy's lamp: step a fork one beat with the operator waiting and say what machine `i` did. */
function forecast(face: Face, i: number): string {
  if (face.outcome || !face.bot(i).alive) return "nothing to read";
  const f = face.clone();
  const rep = f.runBeat({ lamp: i, act: "wait" });
  const other = i === 0 ? f.markIndex() : 0;
  const gap = (ps: { x: number; y: number }[]) => Math.hypot(ps[i].x - ps[other].x, ps[i].y - ps[other].y);
  const g0 = gap(rep.pos0);
  const g1 = gap(rep.pos1);
  const move = g1 - g0 < -1.5 ? "closes in" : g1 - g0 > 1.5 ? "backs off" : g1 < 3.5 ? "stays in close" : "keeps its distance";
  const words = beatWords(f, rep, i);
  const b = f.bot(i);
  const on = b.alive ? standingOn(b) : [];
  const end = b.alive ? ` It ends the beat in the ${zoneWord(b.p)}${on.length ? `, on the ${on.map((k) => PLANT_NAME[k]).join(" and ")}` : ""}.` : "";
  return `if you wait, ${face.label(i)} ${move}. ${words.length ? words.join(" ") : "No blows land on it or from it."}${end}`;
}

/** What the chamber's own cycle will do during the coming beat. */
function cycleWords(face: Face): string {
  const t0 = face.world.fightTime;
  const out: string[] = [];
  let saws = -1;
  let vents = -1;
  let pad = -1;
  let pit = pitPhase(t0) === "open" ? 0 : -1;
  const plates: string[] = [];
  for (let k = 1; k <= BEAT_TICKS; k++) {
    const t = t0 + k * DT;
    if (saws < 0 && sawPhase(t) === "up") saws = t;
    if (vents < 0 && ARENA.vents.slots.some((_, i) => ventPhase(i, t) === "erupting")) vents = t;
    if (pad < 0 && padFireCount(t) !== padFireCount(t - DT)) pad = t;
    if (pit < 0 && pitPhase(t) === "open") pit = t;
    if (shockPulseCount(t) !== shockPulseCount(t - DT)) plates.push(`${(shockPulseCount(t) - 1) % 2 === 0 ? "west" : "east"} live plate at ${clock(t)}`);
  }
  if (saws >= 0) out.push(`cutters up from ${clock(saws)}`);
  if (vents >= 0) out.push(`burners from ${clock(vents)}`);
  if (pad >= 0) out.push(`kick plate at ${clock(pad)}`);
  out.push(...plates);
  if (pit === 0) out.push("pit open");
  else if (pit > 0) out.push(`pit opens at ${clock(pit)}`);
  return out.length ? out.join(", ") : "nothing due";
}

function sketch(face: Face): string[] {
  const rows: string[] = [];
  const mid = (s: string) => `+${"-".repeat(9)}${s}${"-".repeat(10)}+`;
  rows.push(mid(face.refuge === "B" ? "B" : "-"));
  for (let r = 0; r < 10; r++) {
    let line = "|";
    for (let c = 0; c < 20; c++) {
      const x = -10 + c + 0.5;
      const y = 10 - (r + 0.5) * 2;
      let ch = ".";
      if (Math.abs(x) < 2.1 && y > 5.5) ch = "H";
      else if (Math.abs(Math.abs(x) - 5.4) < 1.5 && Math.abs(y - 7) < 1.5) ch = "P";
      else if (Math.abs(x) < 1.1 && Math.abs(y - 1.8) < 1.1) ch = "K";
      else if (Math.abs(Math.abs(x) - 5.6) < 0.9 && Math.abs(y) < 3) ch = "C";
      else if (ARENA.vents.slots.some((v) => Math.hypot(x - v.x, y - v.y) < 0.95)) ch = "b";
      const here: number[] = [];
      for (let i = 0; i < face.ids.length; i++) {
        const b = face.bot(i);
        if (!b.alive) continue;
        const bc = Math.min(19, Math.max(0, Math.floor(b.p.x + 10)));
        const br = Math.min(9, Math.max(0, Math.floor((10 - b.p.y) / 2)));
        if (bc === c && br === r) here.push(i);
      }
      if (here.length > 1) ch = "*";
      else if (here.length === 1) ch = here[0] === 0 ? "Y" : face.ids.length > 2 ? String(here[0]) : "U";
      line += ch;
    }
    rows.push(line + "|");
  }
  rows.push(mid(face.refuge === "A" ? "A" : "-"));
  return rows;
}

interface ScreenConfig {
  title: string;
  lampKind: "stores" | "deputy";
}

function screen(face: Face, last: BeatReport | null, cfg: ScreenConfig): string {
  const L: string[] = [];
  const t = face.world.fightTime;
  L.push(`THE FACE  |  ${cfg.title}  |  beat ${face.beats + 1}  |  ${clock(t)} gone of 3:00  |  refuge ${face.refuge} (${REFUGES[face.refuge].name})`);
  const two = face.ids.length > 2;
  const side = [
    "north",
    "",
    `Y yours, ${two ? "1 2 the units" : "U the unit"}, * two together`,
    "H pit   P live plates   K kick plate",
    "C cutters   b burners",
    "one square: 1 m across, 2 m down",
    "",
    "",
    "",
    "",
    "",
    "south",
  ];
  sketch(face).forEach((row, i) => L.push(`${row}   ${side[i] ?? ""}`.trimEnd()));
  for (let i = 0; i < face.ids.length; i++) {
    const b = face.bot(i);
    const name = i === 0 ? "YOURS" : two ? `UNIT ${i}` : "COMPANY UNIT";
    const what = `${name}, ${b.kind}${i === face.markIndex() && two ? ", marked" : ""}`;
    if (!b.alive) {
      L.push(`${what}  |  out`);
      continue;
    }
    const exact = cfg.lampKind === "stores" && face.lamp === i;
    const cond = exact ? `condition ${Math.round(b.hpFrac * 100)}% (${Math.round(b.hp)}/${b.def.stats.hp})` : `condition ${conditionWord(b.hpFrac)}`;
    const on = standingOn(b);
    const gapTo = i === 0 ? face.markIndex() : 0;
    const gap = Math.hypot(b.p.x - face.bot(gapTo).p.x, b.p.y - face.bot(gapTo).p.y);
    const state = b.stun > 0.5 ? ", stalled" : b.airborne ? ", in the air" : b.heldBy ? ", held" : "";
    L.push(
      `${what}  |  ${zoneWord(b.p)}${on.length ? `, on the ${on.map((k) => PLANT_NAME[k]).join(" and ")}` : ""}${state}  |  ${cond}  |  ${Math.round(gap)} m from ${face.label(gapTo)}  |  fusee ${face.inReach(i) ? "reaches" : "does not reach"}`,
    );
  }
  const lampName = face.lamp === 0 ? "YOURS" : two ? `UNIT ${face.lamp}` : "COMPANY UNIT";
  if (cfg.lampKind === "stores") {
    const b = face.bot(face.lamp);
    L.push(`LAMP  stores lamp on ${lampName}: ${b.alive ? `condition ${Math.round(b.hpFrac * 100)}%` : "nothing to read"}`);
  } else L.push(`LAMP  Deputy's lamp on ${lampName}: ${forecast(face, face.lamp)}`);
  const who = (k: PlantKey) => {
    const on: string[] = [];
    for (let i = 0; i < face.ids.length; i++) if (inArea(face.bot(i), k)) on.push(i === 0 ? "YOURS" : two ? `UNIT ${i}` : "UNIT");
    return on.length ? on.join(" and ") + " on it" : "clear";
  };
  L.push(
    `PLANT  ${REFUGES[face.refuge].plant.map((k) => `${PLANT_NAME[k]}: ${face.spent.includes(k) ? "spent" : `ready, ${who(k)}`}`).join("  |  ")}`,
  );
  L.push(`KIT  weld gun ${face.welds}/${WELDS}  |  fusee ${face.fusees}/${FUSEES}  |  ${cfg.lampKind === "stores" ? "stores lamp" : "Deputy's lamp"}`);
  if (!face.outcome) L.push(`CHAMBER  own cycle this coming beat: ${cycleWords(face)}`);
  L.push(`LAST BEAT  ${last ? [...last.notes, ...beatWords(face, last)].join(" ") : "The bell has gone. Nothing has happened yet."}`);
  if (face.outcome) L.push(resultLine(face));
  else {
    const acts = ["wait", "same", "press", "back", "hold", ...(face.unitsAlive().length > 1 ? ["switch"] : []), "weld", "fusee", ...REFUGES[face.refuge].plant];
    L.push(`NEXT  beat <statefile> --lamp ${two ? "own|unit1|unit2" : "own|unit"} --do ${acts.join("|")}`);
  }
  return L.join("\n");
}

function resultLine(face: Face): string {
  const o = face.outcome!;
  const at = `${clock(o.fightTime)}, beat ${face.beats}`;
  if (o.reason === "judges") {
    const conds = face.ids.map((_, i) => `${face.label(i)} ${Math.round(face.frac(i) * 100)}%`).join(", ");
    return `RESULT  Time at ${at}. Judged on condition: ${conds}. The face is ${o.win ? "yours" : "lost"}.`;
  }
  if (o.reason === "draw") return `RESULT  Every machine is out at ${at}. The face is lost.`;
  return o.win ? `RESULT  The Company's machines are out at ${at}. The face is yours.` : `RESULT  Your machine is out at ${at}. The face is lost.`;
}

/* ------------------------------------------------------------------------------------------------ */
/* Operator policies                                                                                 */
/* ------------------------------------------------------------------------------------------------ */

function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Family = "calls" | "tools" | "plant";
const familyOf = (a: ActKey): Family | "wait" =>
  a === "wait" || a === "same" ? "wait" : (CALL_KEYS as string[]).includes(a) ? "calls" : a === "weld" || a === "fusee" ? "tools" : "plant";

/** Every order worth scoring, free ones first. The fusee is only ever aimed at a unit. */
function candidates(face: Face, family?: Family): Order[] {
  const lamp = face.markIndex();
  const out: Order[] = [{ lamp, act: "wait" }];
  if (!family || family === "calls") {
    out.push({ lamp, act: "press" }, { lamp, act: "back" }, { lamp, act: "hold" });
    if (face.unitsAlive().length > 1) out.push({ lamp, act: "switch" });
  }
  if (!family || family === "tools") {
    if (face.welds > 0) out.push({ lamp, act: "weld" });
    if (face.fusees > 0) for (const i of face.unitsAlive()) if (face.inReach(i)) out.push({ lamp: i, act: "fusee" });
  }
  if (!family || family === "plant") for (const k of face.plantReady()) out.push({ lamp, act: k });
  return out;
}

/** Score of giving `o` now and waiting for the rest of `k` beats. */
function rollScore(face: Face, o: Order, k: number, reseed?: number, fog = false): number {
  const f = face.clone();
  if (reseed !== undefined) fog ? f.fog(reseed) : f.reseed(reseed);
  f.runBeat(o);
  for (let j = 1; j < k && !f.outcome; j++) f.runBeat({ lamp: o.lamp, act: "wait" });
  return f.score();
}

const MEANINGFUL = 0.05;
const HAIR = 0.01;

interface Density {
  beats: number;
  spreadAll: number;
  spreadCalls: number;
  callBeatsWait: number;
  waitNearBest: number;
  waitNearBestNoWeld: number;
  sameNearBest: number;
  badAvailable: number;
  ruinAvailable: number;
  noiseFloor: number;
  bestFamily: Record<string, number>;
  plantBeats: number;
  plantBest: number;
  plantWorst: number;
  plantNoop: number;
  plantBackfire: number;
  /** Per order: beats it was on offer, beats it scored within MEANINGFUL of the best order, and of the best free order. */
  near: Record<string, { offered: number; best: number; bestFree: number }>;
  /** Beats (after the first) on which the best free order was not the one that was best the beat before. */
  freeChanged: number;
  freeBeats: number;
}
const newDensity = (): Density => ({
  beats: 0,
  spreadAll: 0,
  spreadCalls: 0,
  callBeatsWait: 0,
  waitNearBest: 0,
  waitNearBestNoWeld: 0,
  sameNearBest: 0,
  badAvailable: 0,
  ruinAvailable: 0,
  noiseFloor: 0,
  bestFamily: { wait: 0, calls: 0, tools: 0, plant: 0 },
  plantBeats: 0,
  plantBest: 0,
  plantWorst: 0,
  plantNoop: 0,
  plantBackfire: 0,
  near: {},
  freeChanged: 0,
  freeBeats: 0,
});

/**
 * Decision density with the noise taken out. Each order is scored on the same five fogged forks; "in every
 * fork" means order X did better than order Y in all five, which two equivalent orders do about one beat
 * in thirty-two.
 */
interface Robust {
  beats: number;
  /** Some call beats wait in every fork and by MEANINGFUL on average. */
  callBeatsWait: number;
  /** Some call loses to wait in every fork and by MEANINGFUL on average. */
  callLosesToWait: number;
  /** Some call loses to wait in every fork and by 0.25 on average. */
  callRuins: number;
  /** The best free order beats every other free order in every fork. */
  clearBestFree: number;
  /** Which free order had the best average. */
  bestFree: Record<string, number>;
  /** Beats after the first on which that was a different order from the beat before. */
  bestFreeChanged: number;
  bestFreeBeats: number;
  fuseeOffered: number;
  fuseeBeatsWait: number;
  fuseeLosesToWait: number;
  plantOffered: number;
  plantBeatsWait: number;
  plantLosesToWait: number;
}
const newRobust = (): Robust => ({
  beats: 0,
  callBeatsWait: 0,
  callLosesToWait: 0,
  callRuins: 0,
  clearBestFree: 0,
  bestFree: {},
  bestFreeChanged: 0,
  bestFreeBeats: 0,
  fuseeOffered: 0,
  fuseeBeatsWait: 0,
  fuseeLosesToWait: 0,
  plantOffered: 0,
  plantBeatsWait: 0,
  plantLosesToWait: 0,
});

interface Mem {
  rng: () => number;
  last: BeatReport | null;
  /** look3's best free order on the previous beat, for the density count. */
  bestFree?: ActKey;
}
interface OpPolicy {
  name: string;
  refuge(fight: number, rng: () => number): RefugeKey;
  pick(face: Face, mem: Mem): Order;
}

interface LookOptions {
  k: number;
  family?: Family;
  /** Pick the worst instead of the best. */
  worst?: boolean;
  /** Score on forks with different dice (this many), so the choice cannot read the critical rolls. */
  blind?: number;
  /** With `blind`: the forks also get different decision timing, so the choice cannot read who thinks first. */
  fog?: boolean;
  density?: Density;
  robust?: Robust;
}

function lookahead(name: string, refuge: RefugeKey, opt: LookOptions): OpPolicy {
  return {
    name,
    refuge: () => refuge,
    pick(face, mem) {
      const cands = candidates(face, opt.family);
      const forks: number[][] = [];
      const scores = cands.map((o) => {
        if (!opt.blind) return rollScore(face, o, opt.k);
        const per: number[] = [];
        for (let r = 0; r < opt.blind; r++) per.push(rollScore(face, o, opt.k, 9001 + face.beats * 131 + r * 7919, opt.fog));
        forks.push(per);
        return per.reduce((a, b) => a + b, 0) / opt.blind;
      });
      if (opt.robust && opt.blind) {
        const R = opt.robust;
        const fam = cands.map((o) => familyOf(o.act));
        const every = (i: number, j: number) => forks[i].every((v, r) => v > forks[j][r] + 1e-9);
        const idx = (f: string) => cands.map((_, i) => i).filter((i) => fam[i] === f);
        const calls = idx("calls");
        const free = [0, ...calls];
        R.beats++;
        if (calls.some((i) => every(i, 0) && scores[i] - scores[0] >= MEANINGFUL)) R.callBeatsWait++;
        if (calls.some((i) => every(0, i) && scores[0] - scores[i] >= MEANINGFUL)) R.callLosesToWait++;
        if (calls.some((i) => every(0, i) && scores[0] - scores[i] >= 0.25)) R.callRuins++;
        const top = free.reduce((a, b) => (scores[b] > scores[a] ? b : a));
        if (free.every((j) => j === top || every(top, j))) R.clearBestFree++;
        const act = cands[top].act;
        R.bestFree[act] = (R.bestFree[act] ?? 0) + 1;
        if (mem.bestFree !== undefined) {
          R.bestFreeBeats++;
          if (mem.bestFree !== act) R.bestFreeChanged++;
        }
        mem.bestFree = act;
        const fusees = cands.map((_, i) => i).filter((i) => cands[i].act === "fusee");
        if (fusees.length) {
          R.fuseeOffered++;
          if (fusees.some((i) => every(i, 0) && scores[i] - scores[0] >= MEANINGFUL)) R.fuseeBeatsWait++;
          if (fusees.some((i) => every(0, i) && scores[0] - scores[i] >= MEANINGFUL)) R.fuseeLosesToWait++;
        }
        const plant = idx("plant");
        if (plant.length) {
          R.plantOffered++;
          if (plant.some((i) => every(i, 0) && scores[i] - scores[0] >= MEANINGFUL)) R.plantBeatsWait++;
          if (plant.some((i) => every(0, i) && scores[0] - scores[i] >= MEANINGFUL)) R.plantLosesToWait++;
        }
      }
      const best = Math.max(...scores);
      const worst = Math.min(...scores);
      if (opt.density) {
        const D = opt.density;
        const fam = cands.map((o) => familyOf(o.act));
        const wait = scores[0];
        const of = (f: string) => scores.filter((_, i) => fam[i] === f);
        const calls = of("calls");
        const plant = of("plant");
        const free = [wait, ...calls];
        D.beats++;
        if (best - worst >= MEANINGFUL) D.spreadAll++;
        if (Math.max(...free) - Math.min(...free) >= MEANINGFUL) D.spreadCalls++;
        if (Math.max(...calls) - wait >= MEANINGFUL) D.callBeatsWait++;
        if (best - wait <= HAIR) D.waitNearBest++;
        const noWeld = Math.max(...scores.filter((_, i) => cands[i].act !== "weld"));
        if (noWeld - wait <= HAIR) D.waitNearBestNoWeld++;
        const sameAct = face.resolve("same");
        const same = scores[cands.findIndex((o) => o.act === sameAct)] ?? wait;
        if (best - same <= HAIR) D.sameNearBest++;
        if (wait - worst >= MEANINGFUL) D.badAvailable++;
        if (wait - worst >= 0.25) D.ruinAvailable++;
        if (Math.abs(rollScore(face, cands[0], opt.k, 4409 + face.beats * 17) - wait) >= MEANINGFUL) D.noiseFloor++;
        const bestFree = Math.max(...free);
        cands.forEach((o, i) => {
          const key = fam[i] === "plant" ? "plant" : o.act;
          const n = (D.near[key] ??= { offered: 0, best: 0, bestFree: 0 });
          n.offered++;
          if (scores[i] >= best - MEANINGFUL) n.best++;
          if (scores[i] >= bestFree - MEANINGFUL) n.bestFree++;
        });
        const freeAct = cands[scores.findIndex((s2, i) => (fam[i] === "wait" || fam[i] === "calls") && s2 >= bestFree - 0.005)].act;
        if (mem.bestFree !== undefined) {
          D.freeBeats++;
          if (mem.bestFree !== freeAct) D.freeChanged++;
        }
        mem.bestFree = freeAct;
        // Free options win ties, as in the choice below.
        const pickI = scores.findIndex((s) => s >= best - 0.005);
        D.bestFamily[fam[pickI]]++;
        if (plant.length) {
          const rest = scores.filter((_, i) => fam[i] !== "plant");
          D.plantBeats++;
          if (Math.max(...plant) > Math.max(...rest) + HAIR) D.plantBest++;
          if (Math.min(...plant) < Math.min(...rest) - HAIR) D.plantWorst++;
          if (plant.every((s) => Math.abs(s - wait) < HAIR)) D.plantNoop++;
          if (Math.min(...plant) < wait - MEANINGFUL) D.plantBackfire++;
        }
      }
      if (opt.worst) {
        for (let i = cands.length - 1; i >= 0; i--) if (scores[i] <= worst + 1e-9) return cands[i];
        return cands[0];
      }
      // Free options first: a scarce thing is spent only when it beats them by more than half a point.
      return cands[scores.findIndex((s) => s >= best - 0.005)];
    },
  };
}

const POLICY_NONE: OpPolicy = { name: "none", refuge: () => "A", pick: (face) => ({ lamp: face.markIndex(), act: "wait" }) };

const POLICY_RANDOM: OpPolicy = {
  name: "random",
  refuge: (_f, rng) => (rng() < 0.5 ? "A" : "B"),
  pick(face, mem) {
    const alive = [0, ...face.unitsAlive()];
    const lamp = alive[Math.floor(mem.rng() * alive.length)];
    const acts: ActKey[] = ["wait", "same", "press", "back", "hold", "switch", "weld", "fusee", ...PLANT_KEYS];
    const legal = acts.filter((a) => !face.illegal({ lamp, act: a }));
    return { lamp, act: legal[Math.floor(mem.rng() * legal.length)] };
  },
};

/** Always press; every tool and item of plant as soon as it can be used, in menu order. */
function careless(refuge: RefugeKey): OpPolicy {
  return {
    name: "careless",
    refuge: () => refuge,
    pick(face) {
      const lamp = face.markIndex();
      if (face.welds > 0) return { lamp, act: "weld" };
      if (face.fusees > 0 && face.inReach(lamp)) return { lamp, act: "fusee" };
      const ready = face.plantReady();
      if (ready.length) return { lamp, act: ready[0] };
      return { lamp, act: "press" };
    },
  };
}

/**
 * A sensible hand-written operator that reads only what the screen shows: where the machines are and what
 * plant they stand on, the condition words, last beat's log, and the lamp.
 */
function heuristic(refuge: RefugeKey, lampKind: "stores" | "deputy", drill?: CallKey): OpPolicy {
  return {
    name: drill ? `heuristic-${drill}` : lampKind === "stores" ? "heuristic" : "heuristic-deputy",
    refuge: () => refuge,
    pick(face, mem) {
      const own = face.own;
      const u = face.markIndex();
      const unit = face.bot(u);
      const ownId = face.ids[0];
      const full = own.def.stats.hp;
      const last = mem.last;
      const took = last ? last.hits.filter((h) => h.v === ownId).reduce((s, h) => s + h.amt, 0) / full : 0;
      const dealt = last ? last.hits.filter((h) => h.a === ownId && h.v !== ownId).reduce((s, h) => s + h.amt, 0) / full : 0;
      const gap = Math.hypot(own.p.x - unit.p.x, own.p.y - unit.p.y);
      // The stores lamp sits on your own machine (the weld gun wants the number), the Deputy's on the unit.
      const lamp = lampKind === "stores" ? 0 : u;
      // 1. Plant: only with a unit on it and your machine off it.
      const order: PlantKey[] = ["pit", "plates", "kick", "cutw", "cute", "burners"];
      for (const k of order) {
        if (!face.plantReady().includes(k)) continue;
        if (face.unitsAlive().some((i) => inArea(face.bot(i), k)) && !inArea(own, k)) return { lamp, act: k };
      }
      // 2. Fusee when the unit is about to hurt you.
      if (face.fusees > 0 && face.inReach(u) && unit.stun <= 0.5) {
        let danger: boolean;
        if (lampKind === "deputy" && face.lamp === u) {
          const f = face.clone();
          const rep = f.runBeat({ lamp: u, act: "wait" });
          danger = rep.hits.filter((h) => h.v === ownId && h.a === face.ids[u]).reduce((s, h) => s + h.amt, 0) / full >= 0.08 || !f.own.alive;
        } else danger = took >= 0.08 && gap <= 4.5;
        if (danger) return { lamp: u, act: "fusee" };
      }
      // 3. Weld once a full charge will take.
      if (face.welds > 0) {
        const known = lampKind === "stores" && face.lamp === 0 ? own.hpFrac <= 1 - WELD_FRAC : conditionWord(own.hpFrac) !== "sound";
        if (known) return { lamp, act: "weld" };
      }
      // 4. Calls: back off a beat when taking much more than giving; press when nothing is happening.
      // Drilled: an operator who has learned which standing call suits this pairing gives it instead.
      if (drill) return { lamp, act: drill };
      if (last && took >= 0.1 && dealt < took * 0.5 && last.act !== "back") return { lamp, act: "back" };
      if (last && took + dealt < 0.01 && gap > 4 && face.beats >= 2) return { lamp, act: "press" };
      return { lamp, act: "wait" };
    },
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* Measurement                                                                                       */
/* ------------------------------------------------------------------------------------------------ */

interface Played {
  face: Face;
  orders: Order[];
  refuge: RefugeKey;
}

function playFight(setup: Setup, pol: OpPolicy): Played {
  const rng = mulberry(977 + setup.fight * 7919);
  const refuge = pol.refuge(setup.fight, rng);
  const face = new Face(setup, refuge);
  const mem: Mem = { rng, last: null };
  const orders: Order[] = [];
  while (!face.outcome) {
    const o = pol.pick(face, mem);
    orders.push(o);
    mem.last = face.runBeat(o);
  }
  return { face, orders, refuge };
}

interface Rec {
  scenario: string;
  bot: string;
  enemies: string;
  refuge: string;
  beatTicks: number;
  /** Non-default settings, "" when none. */
  variant: string;
  n: number;
  policy: string;
  wins: number;
  ko: number;
  judged: number;
  draws: number;
  medBeats: number;
  meanBeats: number;
  p10Beats: number;
  p90Beats: number;
  distinct: number;
  acts: Record<string, number>;
  tally: Face["tally"];
  density?: Density;
  robust?: Robust;
}

function scenarioWith(base: Scenario, budget: number | null, enemies: string | null): Scenario {
  const sc: Scenario = { ...base, enemies: base.enemies.map((e) => ({ ...e })) };
  if (enemies) sc.enemies = enemies.split(",").map((s) => ({ kind: s.split(":")[0] as BotKind, budget: Number(s.split(":")[1]) }));
  if (budget !== null) for (const e of sc.enemies) e.budget = budget;
  return sc;
}

function policyByName(name: string, refuge: RefugeKey, density: Density | null, robust: Robust | null = null): OpPolicy {
  switch (name) {
    case "none":
      return POLICY_NONE;
    case "random":
      return POLICY_RANDOM;
    case "careless":
      return careless(refuge);
    case "heuristic":
      return heuristic(refuge, "stores");
    case "heuristic-deputy":
      return heuristic(refuge, "deputy");
    case "heuristic-press":
      return heuristic(refuge, "stores", "press");
    case "heuristic-hold":
      return heuristic(refuge, "stores", "hold");
    case "look1":
      return lookahead("look1", refuge, { k: 1 });
    case "look3":
      return lookahead("look3", refuge, { k: 3, density: density ?? undefined });
    case "look3-blind":
      return lookahead("look3-blind", refuge, { k: 3, blind: 2 });
    case "look3-fog":
      return lookahead("look3-fog", refuge, { k: 3, blind: 3, fog: true });
    case "look3-fog5":
      return lookahead("look3-fog5", refuge, { k: 3, blind: 5, fog: true, robust: robust ?? undefined });
    case "calls-fog":
      return lookahead("calls-fog", refuge, { k: 3, blind: 3, fog: true, family: "calls" });
    case "calls":
      return lookahead("calls", refuge, { k: 3, family: "calls" });
    case "tools":
      return lookahead("tools", refuge, { k: 3, family: "tools" });
    case "plant":
      return lookahead("plant", refuge, { k: 3, family: "plant" });
    case "saboteur":
      return lookahead("saboteur", refuge, { k: 3, worst: true });
    case "always-press":
    case "always-back":
    case "always-hold": {
      const act = name.slice(7) as CallKey;
      return { name, refuge: () => refuge, pick: (face) => ({ lamp: face.markIndex(), act }) };
    }
  }
  throw new Error(`no policy called ${name}`);
}
const ALL_POLICIES = ["none", "random", "careless", "heuristic", "heuristic-deputy", "look1", "look3", "look3-blind", "calls", "tools", "plant", "saboteur", "always-press", "always-hold", "always-back", "heuristic-press", "heuristic-hold"];

function measureCell(sc: Scenario, bot: BotKind, policy: string, refuge: RefugeKey, n: number): Rec {
  const density = policy === "look3" ? newDensity() : null;
  const robust = policy === "look3-fog5" ? newRobust() : null;
  const pol = policyByName(policy, refuge, density, robust);
  const beats: number[] = [];
  const acts: Record<string, number> = {};
  const distinct = new Set<string>();
  const rec: Rec = {
    scenario: sc.key,
    bot,
    enemies: sc.enemies.map((e) => `${e.kind}:${e.budget}`).join(","),
    refuge: policy === "none" ? "-" : policy === "random" ? "any" : refuge,
    beatTicks: BEAT_TICKS,
    variant: [CALL_SECONDS !== null ? `call pinned ${CALL_SECONDS} s` : "", FUSEE_SECONDS !== null ? `fusee stalls ${FUSEE_SECONDS} s` : ""].filter(Boolean).join(", "),
    n,
    policy,
    wins: 0,
    ko: 0,
    judged: 0,
    draws: 0,
    medBeats: 0,
    meanBeats: 0,
    p10Beats: 0,
    p90Beats: 0,
    distinct: 0,
    acts,
    tally: { ownToUnit: 0, unitToOwn: 0, unitToUnit: 0, plantToUnit: 0, plantToOwn: 0, cycleToUnit: 0, cycleToOwn: 0, plantPitUnit: 0, plantPitOwn: 0 },
  };
  for (let i = 0; i < n; i++) {
    const { face, orders } = playFight(makeSetup(sc, bot, i), pol);
    const o = face.outcome!;
    if (o.win) rec.wins++;
    if (o.win && o.reason === "last_standing") rec.ko++;
    if (o.reason === "judges") rec.judged++;
    if (o.reason === "draw") rec.draws++;
    beats.push(face.beats);
    distinct.add(`${o.win}|${o.fightTime.toFixed(4)}|${face.ids.map((_, k) => face.bot(k).hp.toFixed(2)).join("|")}`);
    for (const ord of orders) acts[ord.act] = (acts[ord.act] ?? 0) + 1;
    for (const k of Object.keys(rec.tally) as (keyof Face["tally"])[]) rec.tally[k] += face.tally[k];
  }
  beats.sort((a, b) => a - b);
  rec.medBeats = beats[Math.floor(n / 2)];
  rec.meanBeats = beats.reduce((s, x) => s + x, 0) / n;
  rec.p10Beats = beats[Math.floor(n * 0.1)];
  rec.p90Beats = beats[Math.floor(n * 0.9)];
  rec.distinct = distinct.size;
  if (density) rec.density = density;
  if (robust) rec.robust = robust;
  return rec;
}

const pc = (x: number, of: number) => (of ? ((100 * x) / of).toFixed(1) : "-");

function recLine(r: Rec): string {
  return `| ${r.policy} | ${r.refuge} | ${pc(r.wins, r.n)} | ${pc(r.ko, r.n)} | ${pc(r.judged, r.n)} | ${r.medBeats} | ${r.meanBeats.toFixed(1)} | ${r.p10Beats} to ${r.p90Beats} |`;
}

function robustLines(r: Rec): string[] {
  const R = r.robust;
  if (!R) return [];
  const b = R.beats;
  return [
    `decision density with the noise taken out (${r.scenario}, ${r.bot} vs ${r.enemies}, refuge ${r.refuge}, ${b} beats; each order scored on the same five forks with other dice and other decision timing):`,
    `  some call beats wait in every fork (and by ${MEANINGFUL} on average): ${pc(R.callBeatsWait, b)}%  |  some call loses to wait in every fork: ${pc(R.callLosesToWait, b)}%  |  and by 0.25: ${pc(R.callRuins, b)}%`,
    `  one free order beats every other free order in every fork: ${pc(R.clearBestFree, b)}%  |  best free order on average: ${Object.entries(R.bestFree).map(([k, v]) => `${k} ${pc(v, b)}%`).join(", ")}  |  differs from the beat before: ${pc(R.bestFreeChanged, R.bestFreeBeats)}%`,
    `  fusee (on offer ${R.fuseeOffered} beats): beats wait in every fork ${pc(R.fuseeBeatsWait, R.fuseeOffered)}%, loses in every fork ${pc(R.fuseeLosesToWait, R.fuseeOffered)}%  |  plant (on offer ${R.plantOffered} beats): some item beats wait in every fork ${pc(R.plantBeatsWait, R.plantOffered)}%, some item loses in every fork ${pc(R.plantLosesToWait, R.plantOffered)}%`,
  ];
}

function densityLines(r: Rec): string[] {
  const D = r.density;
  if (!D) return robustLines(r);
  const b = D.beats;
  return [
    `decision density (${r.scenario}, ${r.bot} vs ${r.enemies}, refuge ${r.refuge}, ${b} beats on the look3 operator's own path, scores after 3 beats):`,
    `  best and worst order differ by ${MEANINGFUL} or more: ${pc(D.spreadAll, b)}%  |  among wait and the calls only: ${pc(D.spreadCalls, b)}%  |  a call beats wait by ${MEANINGFUL} or more: ${pc(D.callBeatsWait, b)}%`,
    `  noise floor (wait against wait with other dice differs by ${MEANINGFUL} or more): ${pc(D.noiseFloor, b)}%`,
    `  wait within ${HAIR} of the best: ${pc(D.waitNearBest, b)}%  |  the same leaving out the weld gun: ${pc(D.waitNearBestNoWeld, b)}%  |  "same" within ${HAIR} of the best: ${pc(D.sameNearBest, b)}%`,
    `  an order at least ${MEANINGFUL} worse than wait is on offer: ${pc(D.badAvailable, b)}%  |  at least 0.25 worse: ${pc(D.ruinAvailable, b)}%`,
    `  best order is: wait ${pc(D.bestFamily.wait, b)}%, a call ${pc(D.bestFamily.calls, b)}%, a tool ${pc(D.bestFamily.tools, b)}%, plant ${pc(D.bestFamily.plant, b)}%`,
    `  within ${MEANINGFUL} of the best order, when on offer: ${Object.entries(D.near).map(([k, v]) => `${k} ${pc(v.best, v.offered)}%`).join(", ")}`,
    `  within ${MEANINGFUL} of the best free order (wait or a call): ${Object.entries(D.near).filter(([k]) => ["wait", "press", "back", "hold", "switch"].includes(k)).map(([k, v]) => `${k} ${pc(v.bestFree, v.offered)}%`).join(", ")}  |  the best free order is a different one from the beat before: ${pc(D.freeChanged, D.freeBeats)}%`,
    `  plant (beats with an item ready: ${D.plantBeats}): an item is the best order ${pc(D.plantBest, D.plantBeats)}%  |  an item is the worst order ${pc(D.plantWorst, D.plantBeats)}%  |  every item changes nothing ${pc(D.plantNoop, D.plantBeats)}%  |  an item is ${MEANINGFUL} or more worse than wait ${pc(D.plantBackfire, D.plantBeats)}%`,
  ];
}

/* ------------------------------------------------------------------------------------------------ */
/* Command line                                                                                      */
/* ------------------------------------------------------------------------------------------------ */

const argv = process.argv.slice(2);
function flag(name: string): string | null {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
}
function positional(): string[] {
  const out: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    if (argv[i].startsWith("--")) i++;
    else out.push(argv[i]);
  }
  return out;
}

interface StateFile {
  v: 1;
  seed: number;
  scenario: string;
  bot: BotKind;
  lamp: "stores" | "deputy";
  refuge: RefugeKey | null;
  orders: Order[];
}

function replay(st: StateFile): { face: Face; last: BeatReport | null } {
  const sc = SCENARIOS[st.scenario];
  const face = new Face(makeSetup(sc, st.bot, st.seed), st.refuge ?? "A");
  let last: BeatReport | null = null;
  for (const o of st.orders) last = face.runBeat(o);
  return { face, last };
}

function refugeScreen(st: StateFile): string {
  const sc = SCENARIOS[st.scenario];
  const face = new Face(makeSetup(sc, st.bot, st.seed), "A");
  const L: string[] = [];
  L.push(`THE FACE  |  ${sc.title}  |  before the bell`);
  for (let i = 0; i < face.ids.length; i++) {
    const b = face.bot(i);
    L.push(`${i === 0 ? "YOURS" : face.ids.length > 2 ? `UNIT ${i}` : "COMPANY UNIT"}, ${b.kind}  |  starts in the ${zoneWord(b.p)}`);
  }
  for (const k of ["A", "B"] as RefugeKey[]) {
    const r = REFUGES[k];
    L.push(`REFUGE ${k}, ${r.name}  |  plant in reach: ${r.plant.map((p) => PLANT_NAME[p]).join(", ")}  |  fusee reaches ${FUSEE_REACH} m from the ${k === "A" ? "south" : "north"} wall's middle`);
  }
  L.push(`KIT  weld gun ${WELDS}/${WELDS}  |  fusee ${FUSEES}/${FUSEES}  |  ${st.lamp === "stores" ? "stores lamp" : "Deputy's lamp"}`);
  L.push(`NEXT  refuge <statefile> A|B`);
  return L.join("\n");
}

function lampIndex(s: string | null, face: Face): number | null {
  if (s === null) return face.lamp;
  if (s === "own" || s === "yours") return 0;
  if (s === "unit" || s === "unit1") return 1;
  if (s === "unit2" && face.ids.length > 2) return 2;
  return null;
}

async function main() {
  const mode = argv[0];
  if (flag("beat")) BEAT_TICKS = Number(flag("beat"));
  if (flag("call-seconds")) CALL_SECONDS = Number(flag("call-seconds"));
  if (flag("fusee-seconds")) FUSEE_SECONDS = Number(flag("fusee-seconds"));

  if (mode === "new") {
    const [file] = positional();
    if (!file) throw new Error("new <statefile>");
    const st: StateFile = {
      v: 1,
      seed: Number(flag("seed") ?? 1),
      scenario: flag("scenario") ?? "aisle",
      bot: (flag("bot") ?? "saw") as BotKind,
      lamp: (flag("lamp") ?? "stores") as "stores" | "deputy",
      refuge: null,
      orders: [],
    };
    if (!SCENARIOS[st.scenario]) throw new Error(`scenario must be one of ${Object.keys(SCENARIOS).join(", ")}`);
    if (!BOT_KINDS.includes(st.bot)) throw new Error(`bot must be one of ${BOT_KINDS.join(", ")}`);
    if (st.lamp !== "stores" && st.lamp !== "deputy") throw new Error("lamp must be stores or deputy");
    writeFileSync(file, JSON.stringify(st, null, 1));
    console.log(refugeScreen(st));
    return;
  }
  if (mode === "refuge" || mode === "show" || mode === "beat") {
    const [file, arg] = positional();
    if (!file || !existsSync(file)) throw new Error(`${mode} <statefile>: no such state file`);
    const st = JSON.parse(readFileSync(file, "utf8")) as StateFile;
    const cfg: ScreenConfig = { title: SCENARIOS[st.scenario].title, lampKind: st.lamp };
    if (mode === "refuge") {
      if (arg !== "A" && arg !== "B") throw new Error("refuge <statefile> A|B");
      if (st.orders.length) throw new Error("the refuge is chosen before the first beat");
      st.refuge = arg;
      writeFileSync(file, JSON.stringify(st, null, 1));
    }
    if (!st.refuge) {
      console.log(refugeScreen(st));
      return;
    }
    const { face, last } = replay(st);
    if (mode !== "beat") {
      console.log(screen(face, last, cfg));
      return;
    }
    const act = flag("do") as ActKey | null;
    const acts: string[] = ["wait", "same", ...CALL_KEYS, "weld", "fusee", ...PLANT_KEYS];
    const lamp = lampIndex(flag("lamp"), face);
    let why = !act || !acts.includes(act) ? `--do must be one of ${acts.join(", ")}` : lamp === null ? "--lamp must be own, unit or (with two units) unit2" : null;
    if (!why) why = face.illegal({ lamp: lamp!, act: act! });
    if (why) {
      console.log(`REFUSED  ${cap(why)}. Nothing has happened; choose again.`);
      process.exitCode = 1;
      return;
    }
    const rep = face.runBeat({ lamp: lamp!, act: act! });
    st.orders.push({ lamp: lamp!, act: act! });
    writeFileSync(file, JSON.stringify(st, null, 1));
    console.log(screen(face, rep, cfg));
    return;
  }

  if (mode === "measure") {
    const n = Number(flag("n") ?? 400);
    const scenarios = (flag("scenario") ?? "aisle").split(",");
    const bots = (flag("bot") ?? "saw,torch,spinner").split(",") as BotKind[];
    const policies = (flag("policies") ?? ALL_POLICIES.join(",")).split(",");
    const refuge = (flag("refuge") ?? "A") as RefugeKey;
    const budget = flag("budget") ? Number(flag("budget")) : null;
    const json = flag("json");
    for (const s of scenarios) {
      const sc = scenarioWith(SCENARIOS[s], budget, flag("enemies"));
      const orders = permutations(sc.enemies.length + 1).length * 10;
      if (n % orders) throw new Error(`--n must be a multiple of ${orders} for ${s}: every seating with every stagger`);
      for (const bot of bots) {
        console.log(`\n${s}: ${bot} (60) against ${sc.enemies.map((e) => `${e.kind} at ${e.budget} (cost ${costOf(buildAt(e.kind, e.budget)).total})`).join(" and ")}, ${n} fights a policy, beat ${BEAT_TICKS} ticks`);
        if (sc.enemies.length > 1) console.log("(the last column is damage the units did to each other as a share of all damage the units took)");
        console.log("| policy | refuge | win % | win by knockout % | judged % | median beats | mean beats | beats p10 to p90 |");
        console.log("|---|---|---|---|---|---|---|---|");
        for (const p of policies) {
          const t0 = Date.now();
          const rec = measureCell(sc, bot, p, refuge, n);
          const T = rec.tally;
          const ff = sc.enemies.length > 1 ? `, unit on unit ${pc(T.unitToUnit, T.unitToUnit + T.ownToUnit + T.plantToUnit + T.cycleToUnit)}%` : "";
          console.log(recLine(rec) + `   (${((Date.now() - t0) / 1000).toFixed(0)} s, ${rec.distinct} different fights${ff})`);
          for (const l of densityLines(rec)) console.log(l);
          if (json) appendFileSync(json, JSON.stringify(rec) + "\n");
        }
      }
    }
    return;
  }

  if (mode === "tables") {
    const recs: Rec[] = [];
    for (const f of positional()) for (const line of readFileSync(f, "utf8").split("\n")) if (line.trim()) recs.push(JSON.parse(line) as Rec);
    const groups = new Map<string, Rec[]>();
    for (const r of recs) {
      const k = `${r.scenario}: ${r.bot} against ${r.enemies}, beat ${r.beatTicks} ticks${r.variant ? `, ${r.variant}` : ""}, ${r.n} fights`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(r);
    }
    for (const [k, rs] of groups) {
      console.log(`\n${k}`);
      console.log("| policy | refuge | win % | win by knockout % | judged % | median beats | mean beats | beats p10 to p90 |");
      console.log("|---|---|---|---|---|---|---|---|");
      for (const r of rs) console.log(recLine(r));
      for (const r of rs) for (const l of densityLines(r)) console.log(l);
      for (const r of rs) {
        const T = r.tally;
        const total = Object.values(r.acts).reduce((s, x) => s + x, 0);
        console.log(
          `  ${r.policy}/${r.refuge}: orders ${Object.entries(r.acts).map(([a, c]) => `${a} ${pc(c, total)}%`).join(", ")}  |  per fight: plant to units ${(T.plantToUnit / r.n).toFixed(1)}, plant to own ${(T.plantToOwn / r.n).toFixed(1)}, pit lever took a unit ${pc(T.plantPitUnit, r.n)}%, took your own ${pc(T.plantPitOwn, r.n)}%, unit on unit ${(T.unitToUnit / r.n).toFixed(1)}, own on units ${(T.ownToUnit / r.n).toFixed(1)}, units on own ${(T.unitToOwn / r.n).toFixed(1)}, cycle to units ${(T.cycleToUnit / r.n).toFixed(1)}, cycle to own ${(T.cycleToOwn / r.n).toFixed(1)}`,
        );
      }
    }
    return;
  }

  if (mode === "stagger") {
    const n = Number(flag("n") ?? 400);
    const sc = scenarioWith(SCENARIOS[flag("scenario") ?? "aisle"], flag("budget") ? Number(flag("budget")) : null, flag("enemies"));
    for (const bot of (flag("bot") ?? "saw,torch,spinner").split(",") as BotKind[]) {
      const orders = permutations(sc.enemies.length + 1).length;
      const wins = Array.from({ length: orders }, () => Array(10).fill(0) as number[]);
      const played = Array.from({ length: orders }, () => Array(10).fill(0) as number[]);
      for (let i = 0; i < n; i++) {
        const setup = makeSetup(sc, bot, i);
        const { face } = playFight(setup, POLICY_NONE);
        played[i % orders][setup.seed % 10]++;
        if (face.outcome!.win) wins[i % orders][setup.seed % 10]++;
      }
      console.log(`\n${sc.key}: ${bot}, no operator. Wins out of fights played, by seat order (rows) and last digit of the seed (columns 0 to 9).`);
      for (let o = 0; o < orders; o++) console.log(`  order ${o}: ${wins[o].map((w, d) => `${w}/${played[o][d]}`).join("  ")}`);
    }
    return;
  }

  if (mode === "verify") {
    const n = Number(flag("n") ?? 40);
    let ok = true;
    const say = (name: string, good: boolean, detail: string) => {
      if (!good) ok = false;
      console.log(`${good ? "ok  " : "FAIL"}  ${name}: ${detail}`);
    };
    for (const s of Object.keys(SCENARIOS)) {
      const sc = SCENARIOS[s];
      for (const bot of ["saw", "torch", "spinner"] as BotKind[]) {
        // 1. No operator is the plain engine.
        let same = 0;
        let wins = 0;
        for (let i = 0; i < n; i++) {
          const setup = makeSetup(sc, bot, i);
          const { face } = playFight(setup, POLICY_NONE);
          const w = runMatch(setup.lineup, setup.seed, undefined, undefined, setup.policyFor);
          const engineWin = w.result!.winner === setup.ids[0];
          if (face.outcome!.win) wins++;
          const exact = sc.told ? engineWin === face.outcome!.win : engineWin === face.outcome!.win && Math.abs(w.fightTime - face.outcome!.fightTime) < 1e-9 && w.bots.every((b) => Math.abs(b.hp - face.world.bot(b.id)!.hp) < 1e-9);
          if (exact) same++;
        }
        say(`${s}/${bot} no operator against runMatch`, same === n, `${same} of ${n} fights ${sc.told ? "agree on the winner" : "identical (winner, length, final hp)"}; operator-less win rate ${pc(wins, n)}%`);
        // 2. Same seed and same order log twice. 3. A fork continues exactly as the original does.
        let twice = 0;
        let forks = 0;
        let lamps = 0;
        for (let i = 0; i < Math.min(n, 20); i++) {
          const setup = makeSetup(sc, bot, i);
          const a = playFight(setup, POLICY_RANDOM);
          const b = new Face(makeSetup(sc, bot, i), a.refuge);
          let fork: Face | null = null;
          let lampOk = true;
          a.orders.forEach((o, k) => {
            if (k === 2) fork = b.clone();
            // 4. The Deputy's lamp says what then happens when the operator does wait.
            const pre = o.act === "wait" || (o.act === "same" && b.resolve("same") === "wait") ? beatWords(b.clone(), b.clone().runBeat({ lamp: o.lamp, act: "wait" })).join(" ") : null;
            const rep = b.runBeat(o);
            if (pre !== null && pre !== beatWords(b, rep).join(" ")) lampOk = false;
          });
          if (a.face.hash() === b.hash()) twice++;
          if (lampOk) lamps++;
          if (fork) {
            const f = fork as Face;
            for (const o of a.orders.slice(2)) f.runBeat(o);
            if (f.hash() === b.hash()) forks++;
          } else forks++;
        }
        const m = Math.min(n, 20);
        say(`${s}/${bot} replay`, twice === m, `${twice} of ${m} random-operator fights end identically when replayed from the seed and the order log`);
        say(`${s}/${bot} fork`, forks === m, `${forks} of ${m} forks taken at beat 3 end identically to the original`);
        say(`${s}/${bot} lamp`, lamps === m, `${lamps} of ${m} fights: a one-beat forecast of a waited beat matches what happened`);
      }
    }
    // quickSim's own seating for the main pairings, for comparison "within noise".
    for (const bot of ["saw", "torch", "spinner"] as BotKind[]) {
      const setup = makeSetup(SCENARIOS.aisle, bot, 0);
      const defs = [setup.lineup.find((d) => d.name === setup.ids[0])!, setup.lineup.find((d) => d.name === setup.ids[1])!];
      const res = await quickSim(defs, { matches: 400, seed: SEED0 });
      let wins = 0;
      for (let i = 0; i < 400; i++) if (playFight(makeSetup(SCENARIOS.aisle, bot, i), POLICY_NONE).face.outcome!.win) wins++;
      console.log(`info  aisle/${bot}: quickSim (its own seat rotation, seeds ${SEED0}..) gives ${pc(res.wins[setup.ids[0]] ?? 0, 400)}%; this script's balanced deal with no operator gives ${pc(wins, 400)}%`);
    }
    console.log(ok ? "verify: all checks passed" : "verify: FAILED");
    if (!ok) process.exitCode = 1;
    return;
  }

  console.log("usage: delve-face.ts new|refuge|show|beat|measure|tables|verify|stagger ... (see the header of the file)");
  process.exitCode = 1;
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
