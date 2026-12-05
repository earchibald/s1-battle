/**
 * The fight engine as the rest of the prototype sees it. OWNED BY THE COORDINATOR (the interface) and the engine agent
 * (the implementation in ./index.ts). It wraps the arena's deterministic simulator in src/sim.
 */
export type Kind = "saw" | "hammer" | "grabber" | "flipper" | "spinner" | "torch" | "ram";
export const KINDS: Kind[] = ["saw", "hammer", "grabber", "flipper", "spinner", "torch", "ram"];
/** Company opponent classes, weakest to strongest (the measured difficulty ladder). */
export type ClassLetter = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I";
export const CLASSES: ClassLetter[] = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];

/** A machine entered in a fight. Plain JSON. */
export interface Fighter {
  id: string;
  name: string;
  kind: Kind;
  /** Build budget; 60 for a hearing bot. Company units in the Deep may be over. */
  points: number;
  /** "tree" = the rule tree; "net" = the trained brain. */
  brain: "tree" | "net";
  /** A Company class: sets the handicap (temperature on the net, build points) from the ladder. */
  grade?: ClassLetter;
  /** Engine-defined custom build (parts and rules). Stock when absent. */
  build?: unknown;
  /** Resident id of the owner, or "company". */
  owner?: string;
}

export interface FightResult {
  seed: number;
  /** Winner's fighter id, or null for a draw. */
  winner: string | null;
  reason: "knockout" | "pit" | "judges" | "draw";
  seconds: number;
  /** Share of condition left, 0..1, by fighter id. */
  condition: Record<string, number>;
  damage: Record<string, number>;
  /** A few plain lines on what happened, for a report. */
  summary: string[];
}

export interface ReplayHandle { stop(): void; done: Promise<FightResult> }

export interface Engine {
  kinds: Kind[];
  classes: ClassLetter[];
  /** A stock machine of a kind at 60 points (or `points`), on its rule tree. */
  stock(kind: Kind, opts?: { id?: string; name?: string; points?: number; owner?: string; brain?: "tree" | "net" }): Fighter;
  /** A Company unit of a class. */
  company(kind: Kind, grade: ClassLetter, opts?: { id?: string; name?: string }): Fighter;
  classInfo(grade: ClassLetter): { label: string; blurb: string; elo: number };
  /** Run a whole fight headless. Deterministic for (fighters, seed). Works without a DOM. */
  runFight(fighters: Fighter[], seed: number): FightResult;
  /** Chance that `a` beats `b` one against one, by playing `n` seeded fights (default 24). Cached. Works without a DOM. */
  winChance(a: Fighter, b: Fighter, n?: number): number;
  /**
   * winChance worked out a slice at a time, for a screen that must stay usable meanwhile: plays trial fights for about
   * `budgetMs` and returns the chance once all `n` are in, null until then. Call it again (from an idle callback or a
   * timer) until it answers. The answer is exactly winChance's and shares its cache.
   */
  chanceSlice(a: Fighter, b: Fighter, n?: number, budgetMs?: number): number | null;
  /**
   * One line on a machine for a card or a head line, naming its weapon and whose pattern it is, for example
   * "TIN OPENER, vertical saw, own pattern, 57 of 60 points" or "GANGER 7A, pneumatic flipper, Class C".
   */
  brief(f: Fighter): string;
  /** Play the fight in `el` (a top-down view is enough) and resolve with the same result runFight would give. */
  mountReplay(el: HTMLElement, fighters: Fighter[], seed: number, opts?: { speed?: number; startAt?: number; paused?: boolean; portrait?: boolean }): ReplayHandle;
  /** Build points spent by a fighter's build, and whether it is legal for a hearing (60). */
  describe(f: Fighter): { points: number; legal: boolean; lines: string[] };
}
