/**
 * A face set up from its config, and a face settled without the screen. DOM-free.
 *
 * The screen (./view.ts) and the descent build a face the same way, from `setupOf`. The descent saves the refuge and
 * every order as it is given (FaceConfig.onOrders). A face the screen is no longer showing, because the page was loaded
 * again or the resident went elsewhere, is settled by `fightOn`: the saved orders are given again in turn, which
 * replays the fight exactly, and the machine fights the rest alone. A machine sent in with no orders is the same call
 * with none saved, so "the machine alone" means one thing everywhere.
 */
import { pickLesson } from "./lesson";
import { playOut, sayNothing } from "./operators";
import { Face, PIECES, floorFor, levelOf, pieceOf, type ActKey, type FaceSetup, type FloorKey, type Order, type PlantKey, type RefugeKey } from "./rules";
import type { FaceConfig, FaceOutcome } from "./types";

/** The face the screen fights for this config. `refuge` is where the operator sits; a floor with one refuge overrides it. */
export function setupOf(cfg: FaceConfig, refuge?: RefugeKey): FaceSetup {
  const lesson = !!cfg.firstTime && cfg.units.length === 1;
  const level = levelOf(cfg);
  // A pit official or a horizon's boss is a set piece on its own floor. Otherwise the floor is fixed by the level and
  // the seed, and a first face is always the open floor.
  const piece = cfg.firstTime ? null : pieceOf(cfg.units[0]?.name ?? "");
  const floor: FloorKey = cfg.firstTime ? "aisle" : cfg.faceFloor ?? (piece ? PIECES[piece].floor : floorFor(level, cfg.seed));
  const f = cfg.flags ?? {};
  const setup: FaceSetup = {
    seed: cfg.seed, player: cfg.player, units: cfg.units, tools: { ...cfg.tools },
    ...(cfg.mates?.length ? { mates: cfg.mates.slice(0, 1) } : {}),
    refuge: refuge ?? cfg.refuge ?? (lesson ? "A" : "B"), reachBonus: cfg.lampBonus, floor, level, piece,
    govern: f["order.foreman.deep.1"] ? Number(f["order.foreman.deep.1.below"] ?? 0) : 0,
    flags: f,
    ...(cfg.firstTime ? { edge: 1 } : {}),
  };
  if (lesson) setup.seed = pickLesson(setup).seed;
  return setup;
}

/**
 * An order as it is kept in the save: "lamp:act", then "+also" for a second order in the beat, "/plant" for the item a
 * weld re-arms, "^plant" for an item reset first; and "q" for a withdrawal.
 */
export const orderCode = (o: Order | "withdraw"): string =>
  o === "withdraw" ? "q" : `${o.lamp}:${o.act}${o.also ? `+${o.also}` : ""}${o.plant ? `/${o.plant}` : ""}${o.reset ? `^${o.reset}` : ""}`;
export function orderOf(code: string): Order | "withdraw" | null {
  if (code === "q") return "withdraw";
  const m = code.match(/^(\d+):([a-z]+)(?:\+([a-z]+))?(?:\/([a-z]+))?(?:\^([a-z]+))?$/);
  if (!m) return null;
  const o: Order = { lamp: Number(m[1]), act: m[2] as ActKey };
  if (m[3]) o.also = m[3] as ActKey;
  if (m[4]) o.plant = m[4] as PlantKey;
  if (m[5]) o.reset = m[5] as PlantKey;
  return o;
}

/**
 * The face as it stood after these orders: built from the config, the refuge taken, each order given again. An order
 * the fight would now refuse is taken as saying nothing (on the same save it cannot be; it is a guard).
 */
export function replay(cfg: FaceConfig, refuge: RefugeKey | undefined, codes: string[]): Face {
  const face = new Face(setupOf(cfg, refuge));
  for (const c of codes) {
    if (face.outcome) break;
    const o = orderOf(c);
    if (!o) continue;
    if (o === "withdraw") { face.withdraw(); break; }
    face.runBeat(face.illegal(o) ? { lamp: face.markIndex(), act: "wait" } : o);
  }
  return face;
}

/** Settle a face: the saved orders in turn, then the machine alone to the end. `ordered` is the beats the orders covered. */
export function fightOn(cfg: FaceConfig, refuge?: RefugeKey, codes: string[] = []): FaceOutcome & { ordered: number } {
  const face = replay(cfg, refuge, codes);
  const ordered = face.beats;
  playOut(face, sayNothing);
  return { ...face.result(castIds(cfg)), ordered };
}
/** The fighters' ids in the order the face casts them: the player's, the units', the mates'. */
export const castIds = (cfg: FaceConfig): string[] => [cfg.player.id, ...cfg.units.slice(0, 2).map((u) => u.id), ...(cfg.mates ?? []).slice(0, 1).map((m) => m.id)];
