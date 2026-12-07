/**
 * Progression: tickets and their practicals, the book of three trades, standing by, and standing orders on tape
 * readers. DOM-free; runs under Node.
 *
 * The design book's part is docs/works-book/src/progress.md. What it fixes, and what this file keeps to:
 *  - A ticket gives a new action or an exception to a rule. No ticket here carries a percentage.
 *  - A ticket is earned by its practical: one set task, done in the place itself and judged from what the place
 *    recorded. The fee enters you for it and buys nothing else. Nothing is sold for credits.
 *  - Tickets are kept through the Audit (`state.player.tickets`, which the core leaves alone).
 *  - Three of the four operator trades are carried on the book; the Foreman's tickets are held beside it.
 *  - Past a trade's third ticket there is a fork, and taking one branch surrenders the other.
 *  - A standing order needs its Foreman's ticket and a tape reader. Everyone has three readers, reissued each era, and
 *    an order costs the charge the task costs by hand.
 *
 * How a ticket changes what a place does, without this system touching the place:
 *  - a world modifier the place already reads (`lamp.bonus`, `deep.planKept`, `deep.express.L<n>`), set with this
 *    system's own cause and cleared when the trade comes off the book;
 *  - a piece of kit the lamp room already understands, issued into `state.player.kit` as Registered to the holder;
 *  - a flag `ticket.<id>` in `state.flags`, for the privileges no place reads yet (see `wants` on each ticket).
 */
import { EV, MOD, TICKET, deedNotice } from "../../core/keys";
import { SHIFTS_PER_WEEK, possessive, type Ctx, type DocketLine, type Grade, type KitPiece, type Resident, type Want, type WantNeed, type WorldState } from "../../core/types";

export const ID = "progress";
/** Operator trades carried on the book at one time. */
export const BOOK_HOLDS = 3;
/** Practicals a resident may be entered for at one time. */
export const SLOTS = 2;
/** Tape readers in every yard. */
export const READERS = 3;
/** What a trial bout costs at the bench by hand (the yard's PRACTICE_CHARGE), and so on a standing order. */
export const TRIAL_CHARGE = 3;
const LOCKER_HOLDS = 24;
const CLASSES = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
export const ROMAN = ["", "I", "II", "III", "IV"];

// ---------------------------------------------------------------------------------------------------------------------
// The trades

export type TradeId = "lampman" | "fitter" | "shotfirer" | "signalman" | "foreman";
export interface TradeDef { id: TradeId; name: string; covers: string; works: string; fee: string }
export const TRADES: TradeDef[] = [
  { id: "lampman", name: "Lampman", covers: "What the lamp shows: on the plan, at a face, and in a room of the Offices.", works: "The Deep and the Offices",
    fee: "Struck in brass." },
  { id: "fitter", name: "Fitter", covers: "Keeping the machine going below, and getting it home.", works: "The Deep", fee: "Struck in brass." },
  { id: "shotfirer", name: "Shot-firer", covers: "The ground: charges, stacks, props, sluices and the pit.", works: "The Deep", fee: "Struck in brass." },
  { id: "signalman", name: "Signalman", covers: "Calls, the winder and the cage.", works: "The Deep", fee: "Struck in brass." },
  { id: "foreman", name: "Foreman", covers: "Standing orders: which tasks a machine may do without you.", works: "The yard, trade, the town, the Tote and the Deep",
    fee: "Punched on tape." },
];
export const OPERATOR: TradeId[] = ["lampman", "fitter", "shotfirer", "signalman"];
export const BRANCHES: { id: string; name: string; place: string }[] = [
  { id: "bench", name: "The bench", place: "The yard" },
  { id: "town", name: "The town", place: "The town and the Tote" },
  { id: "deep", name: "The Deep", place: "The Deep" },
];
export function trade(id: string): TradeDef { return TRADES.find((t) => t.id === id) ?? TRADES[0]!; }

// ---------------------------------------------------------------------------------------------------------------------
// Feats: what a place recorded of one deed, as the examiner reads it

export type FeatKind = "up" | "face" | "official" | "stray" | "main" | "visit" | "run" | "placed" | "train" | "hearing" | "taken" | "bet" | "slip" | "trial" | "loaded";
export interface Feat { k: FeatKind; byHand?: boolean; [key: string]: number | string | boolean | undefined }
/**
 * `count`: a condition that is a number reached ("ten chambers entered"), so that how near a resident is can be shown where
 * the practical is earned and on the want they pin: `have` of `need` `of`, as "7 of 10 chambers entered".
 */
export interface Cond { say: string; ok(f: Feat, eased: boolean): boolean; got?(f: Feat): string; count?: { of: string; need: number; eased?: number; have(f: Feat): number } }
export interface Practical {
  /** Where it is sat. */
  where: string;
  /** The task, stated exactly. */
  task: string;
  /** The kind of deed that is judged. */
  on: FeatKind[];
  conds: Cond[];
  /** What a holder sitting beside you allows (the school), in words. */
  eased?: string;
  /** Judged at the whistle as well (a hearing, a train, a settled slip are not in your hands at the moment they fall). */
  auto?: boolean;
  /** Deeds done by hand since entering that the conditions read as `mark.<kind>`. */
  marks?: FeatKind[];
}
const N = (f: Feat, k: string): number => { const v = f[k]; return typeof v === "number" ? v : 0; };
const B = (f: Feat, k: string): boolean => f[k] === true;
const pc = (x: number): string => `${Math.round(x * 100)}%`;
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const HOW: Record<string, string> = { rang: "the winder was signalled", wrecked: "the machine was wrecked", cable: "hauled up on the cable", whistle: "brought up at the whistle" };
const rang: Cond = { say: "The winder signalled, and the cage rode up", ok: (f) => f.how === "rang", got: (f) => HOW[String(f.how)] ?? String(f.how) };
const onLevels = (lo: number, hi: number, say: string): Cond => ({ say, ok: (f) => N(f, "start") >= lo && N(f, "deepest") <= hi, got: (f) => (N(f, "start") === N(f, "deepest") ? `Level ${N(f, "start")}` : `Level ${N(f, "start")} to Level ${N(f, "deepest")}`) });
const facesWon = (n: number): Cond => ({ say: `${n === 1 ? "A face" : n === 2 ? "Two faces" : "Three faces"} won`, ok: (f) => N(f, "faces") >= n, got: (f) => `${N(f, "faces")} won`,
  count: { of: n === 1 ? "face won in the descent" : "faces won in the descent", need: n, have: (f) => N(f, "faces") } });
/** A count kept since entering, as the examiner marks deeds done by hand (`mark.<kind>`). */
const marked = (k: string, of: string, need: number, eased?: number): Cond["count"] => ({ of, need, ...(eased !== undefined ? { eased } : {}), have: (f) => N(f, `mark.${k}`) });

// ---------------------------------------------------------------------------------------------------------------------
// The tickets

export type Opens = "an action" | "a view" | "a route" | "an exception" | "an order";
export interface KitIssue { name: string; place: KitPiece["place"]; grade: Grade; rule: string; data: Record<string, number | string> }
export interface OrderSetting { name: string; label: string; options: (string | number)[]; unit?: string }
export interface TicketDef {
  id: string; trade: TradeId; rung: number; name: string;
  /** A fork's branch name (rung 4 of an operator trade), or a Foreman's branch id. */
  branch?: string; fork?: boolean;
  opens: string; kind: Opens;
  /** The place where the privilege works. */
  works: string;
  fee: { brass?: number; tape?: number };
  /** Issued with the letter of engagement: no practical, no fee. */
  given?: boolean;
  practical: Practical;
  /** World modifiers set while the ticket is in force. */
  mods?: [string, number][];
  /** A piece the lamp room issues while the ticket is in force. */
  kit?: KitIssue;
  /** How the privilege works today, in a sentence. Absent when no place reads it yet. */
  fitted?: string;
  /** The place that does not read it yet, and the exact read it needs. */
  wants?: { place: string; read: string };
  /** A Foreman's ticket: the order it allows. `runs` when this system carries the order out itself at the whistle. */
  order?: { charge: string; runs?: boolean; settings?: OrderSetting[] };
  /** How a simulated resident comes to pass it: the deeds that count, and the level a descent must reach. */
  sim: { deeds: string[]; level?: number };
}
/** Whistles at which crates go on the wall by hand, for the Wall order's practical (a hold is two crates now). */
export const WALL_PRACTICAL = 3;
/** The standing bet's stakes, inside the Tote's limit of 100 cr a fight (visit.md). */
export const STANDING_STAKES = [25, 50, 100];
/** Credits brought out of one Offices visit for Lampman II: the Company's pay fell to a tenth (visit.md). */
export const OFFICES_PRACTICAL = 50, OFFICES_PRACTICAL_EASED = 40;
const F1 = { brass: 2 }, F2 = { brass: 5 }, F3 = { brass: 8, tape: 2 }, F4 = { brass: 12, tape: 4 };
const P1 = { tape: 2 }, P2 = { tape: 5 }, P3 = { tape: 8, brass: 2 };
const flag = (id: string) => `ctx.state.flags["${TICKET.flag(id)}"]`;
const GOOD_OPTIONS = ["grit", "coolant", "plate", "windings", "cells", "lenses", "toolsteel"];

export const TICKETS: TicketDef[] = [
  // ---- Lampman
  { id: "lampman.1", trade: "lampman", rung: 1, name: "Trimming", kind: "a view", works: "The Deep and the Offices", fee: F1,
    opens: "Your lamp reads one chamber farther on the plan and one spot farther at a face. In the Offices your tender's lamp counts one higher.",
    mods: [[MOD.lamp, 1]], fitted: "In force wherever the lamp is read: the plan, the face and the Offices.",
    practical: { where: "Level 1", task: "In one descent on Level 1, enter ten chambers, win a face and signal the winder.", on: ["up"], eased: "Eight chambers will do.",
      conds: [onLevels(1, 1, "The whole descent on Level 1"),
        { say: "Ten chambers entered", ok: (f, e) => N(f, "seen") >= (e ? 8 : 10), got: (f) => `${N(f, "seen")} entered`, count: { of: "chambers entered in the descent", need: 10, eased: 8, have: (f) => N(f, "seen") } }, facesWon(1), rang] },
    sim: { deeds: ["below"], level: 1 } },
  { id: "lampman.2", trade: "lampman", rung: 2, name: "Reading plates", kind: "a view", works: "The Deep", fee: F2,
    opens: "The lamp room issues you a report book. The class plate of every face on a level shows on the plan, charted or not. The book takes a pocket.",
    kit: { name: "Lampman's report book", place: "pocket", grade: "Works-modified", rule: "Shows the class plate of every face on a level, charted or not. Drawn on the Lampman's second ticket.", data: { plates: 1 } },
    fitted: "The book is in your locker at the pit top. Fit it in a pocket before you ride.",
    practical: { where: "The Offices", task: `In one visit to the Offices, bring out ${OFFICES_PRACTICAL} cr or more and clock out by the lift with a box of your card unspent.`, on: ["visit"], eased: `${OFFICES_PRACTICAL_EASED} cr will do.`,
      conds: [{ say: `${OFFICES_PRACTICAL} cr or more brought out`, ok: (f, e) => N(f, "pay") >= (e ? OFFICES_PRACTICAL_EASED : OFFICES_PRACTICAL), got: (f) => `${N(f, "pay")} cr`,
        count: { of: "cr brought out of one visit", need: OFFICES_PRACTICAL, eased: OFFICES_PRACTICAL_EASED, have: (f) => N(f, "pay") } },
        { say: "Out by the lift, not shown out", ok: (f) => !B(f, "shownOut"), got: (f) => (B(f, "shownOut") ? "shown out" : "by the lift") },
        { say: "A box of the card unspent", ok: (f) => N(f, "boxes") >= 1, got: (f) => `${N(f, "boxes")} unspent` }] },
    sim: { deeds: ["visit", "below"], level: 2 } },
  { id: "lampman.3", trade: "lampman", rung: 3, name: "Dark working", kind: "an exception", works: "The Deep, Levels 10 to 12", fee: F3,
    opens: "The Company holds no plan of the Old Workings, and a chart made there is lost when you ride up. Yours is kept between descents.",
    mods: [["deep.planKept", 1]], fitted: "In force on Levels 10 to 12: what you chart there stays charted.",
    practical: { where: "Levels 4 to 6", task: "In one descent on the Wet Levels, enter ten chambers of one level and signal the winder.", on: ["up"],
      conds: [onLevels(4, 6, "The whole descent on Levels 4 to 6"), { say: "Ten chambers of one level entered", ok: (f) => N(f, "seen") >= 10, got: (f) => `${N(f, "seen")} entered`, count: { of: "chambers entered on one level", need: 10, have: (f) => N(f, "seen") } }, rang] },
    sim: { deeds: ["below"], level: 4 } },
  { id: "lampman.4a", trade: "lampman", rung: 4, fork: true, branch: "Surveyor", name: "Surveyor", kind: "a view", works: "The Deep", fee: F4,
    opens: "The lamp room issues you a canary cage. On arriving at a level, its worst face is marked on the plan. The cage takes a pocket.",
    kit: { name: "Surveyor's canary cage", place: "pocket", grade: "Works-modified", rule: "On arriving at a level, marks its worst face on the plan. Drawn on the Surveyor's ticket.", data: { canary: 1 } },
    fitted: "The cage is in your locker at the pit top. Fit it in a pocket before you ride.",
    practical: { where: "Any level", task: "In one descent go down a shaft and signal the winder from the level below, having won at no face on the way.", on: ["up"],
      conds: [{ say: "A shaft gone down", ok: (f) => N(f, "shafts") >= 1, got: (f) => many(N(f, "shafts"), "shaft") },
        { say: "No face won: by the low galleries, a fusee, or standing off", ok: (f) => N(f, "faces") === 0, got: (f) => `${N(f, "faces")} won` }, rang] },
    sim: { deeds: ["below"], level: 5 } },
  { id: "lampman.4b", trade: "lampman", rung: 4, fork: true, branch: "Spotter", name: "Spotter", kind: "a view", works: "The Deep, at a face", fee: F4,
    opens: "At a face the lamp shows the lamped machine's target as well as its next move.",
    fitted: "In force at a face: the lamp line names the lamped machine's target as well as its next move.",
    practical: { where: "Level 3, 6 or 9", task: "Beat a pit official in a descent in which no fusee is spent.", on: ["official"],
      conds: [{ say: "A pit official beaten", ok: () => true }, { say: "No fusee spent in the descent", ok: (f) => N(f, "fusee") === 0, got: (f) => `${N(f, "fusee")} spent` }] },
    sim: { deeds: ["official"] } },

  // ---- Fitter
  { id: "fitter.1", trade: "fitter", rung: 1, name: "Running repairs", kind: "an action", works: "The Deep", fee: F1,
    opens: "The lamp room issues you a boiler patcher. Once a descent it gives the machine a heavy mend on the plan, at the cost of two cells. It takes a tool place.",
    kit: { name: "Fitter's patcher", place: "tool", grade: "Pattern-shop", rule: "Once a descent, a heavy mend on the plan. The machine stands still for it: two cells. Drawn on the Fitter's first ticket.", data: { patcher: 1 } },
    fitted: "The patcher is in your locker at the pit top. Fit it in a tool place before you ride.",
    practical: { where: "Level 1", task: "In one descent on Level 1, win two faces with the weld gun unused and signal the winder.", on: ["up"], eased: "One weld charge may be spent.",
      conds: [onLevels(1, 1, "The whole descent on Level 1"), facesWon(2),
        { say: "The weld gun unused", ok: (f, e) => N(f, "weld") <= (e ? 1 : 0), got: (f) => `${many(N(f, "weld"), "charge")} spent` }, rang] },
    sim: { deeds: ["below"], level: 1 } },
  { id: "fitter.2", trade: "fitter", rung: 2, name: "Bench hand", kind: "an exception", works: "The Deep, at a refuge", fee: F2,
    opens: "A refuge's bench mends a machine once on a visit to a level. For you it mends twice.",
    fitted: "In force below: a refuge's bench mends your machine twice on a visit to a level.",
    practical: { where: "Level 2 or 3", task: "In one descent on Levels 2 and 3, win three faces and signal the winder with the machine at 70% or better.", on: ["up"], eased: "60% will do.",
      conds: [onLevels(2, 3, "The whole descent on Levels 2 and 3"), facesWon(3),
        { say: "The machine at 70% or better at the signal", ok: (f, e) => N(f, "cond") >= (e ? 0.6 : 0.7) - 1e-9, got: (f) => pc(N(f, "cond")) }, rang] },
    sim: { deeds: ["below"], level: 2 } },
  { id: "fitter.3", trade: "fitter", rung: 3, name: "Slinging", kind: "an exception", works: "The Deep", fee: F3,
    opens: "The lamp room issues you a banksman's cable. Once a descent a beaten machine is hauled back short of wrecked, and you ride up with what you carry. It takes the line place.",
    kit: { name: "Fitter's cable", place: "line", grade: "Pattern-shop", rule: "Once a descent, hauls a beaten machine back just short of wrecked. The descent ends there and you ride up with what you carry. Drawn on the Fitter's third ticket.", data: { cable: 1 } },
    fitted: "The cable is in your locker at the pit top. It takes the one line place, so the whistle or bell comes off.",
    practical: { where: "Level 4 or below", task: "Win a face on Level 4 or below with the machine under 50% when it went in.", on: ["face"],
      conds: [{ say: "A face on Level 4 or below", ok: (f) => N(f, "level") >= 4, got: (f) => `Level ${N(f, "level")}` },
        { say: "Under 50% when it went in", ok: (f) => N(f, "condBefore") < 0.5, got: (f) => `${pc(N(f, "condBefore"))} when it went in` }] },
    sim: { deeds: ["below"], level: 4 } },
  { id: "fitter.4a", trade: "fitter", rung: 4, fork: true, branch: "Field fitter", name: "Field fitter", kind: "an action", works: "The Deep, at a face", fee: F4,
    opens: "At a face a weld charge also re-arms one spent item of plant.",
    fitted: "In force at a face: a weld charge also re-arms one item of plant that has been worked.",
    practical: { where: "Level 3, 6 or 9", task: "Beat a pit official in a descent in which no refuge bench is used.", on: ["official"],
      conds: [{ say: "A pit official beaten", ok: () => true }, { say: "No refuge bench used in the descent", ok: (f) => N(f, "mended") === 0, got: (f) => `${many(N(f, "mended"), "bench", "benches")} used` }] },
    sim: { deeds: ["official"] } },
  { id: "fitter.4b", trade: "fitter", rung: 4, fork: true, branch: "Salvor", name: "Salvor", kind: "an exception", works: "The Deep", fee: F4,
    opens: "The lamp room issues you a tally tin. If the machine is wrecked, the brass you carried comes up all the same. It takes a pocket.",
    kit: { name: "Salvor's tally tin", place: "pocket", grade: "Stores issue", rule: "If the machine is wrecked, the brass you carried comes up anyway. Drawn on the Salvor's ticket.", data: { keepBrass: 1 } },
    fitted: "The tin is in your locker at the pit top. Fit it in a pocket before you ride.",
    practical: { where: "Level 4 or below", task: "Signal the winder from Level 4 or below with 12 brass or more from the one descent.", on: ["up"],
      conds: [{ say: "Signalled from Level 4 or below", ok: (f) => N(f, "level") >= 4, got: (f) => `Level ${N(f, "level")}` },
        { say: "12 brass or more brought up", ok: (f) => N(f, "brass") >= 12, got: (f) => `${N(f, "brass")} brass`, count: { of: "brass brought up from one descent", need: 12, have: (f) => N(f, "brass") } }, rang] },
    sim: { deeds: ["below"], level: 5 } },

  // ---- Shot-firer
  { id: "shotfirer.1", trade: "shotfirer", rung: 1, name: "Firing", kind: "an action", works: "The Deep", fee: F1,
    opens: "The lamp room issues you a shot-firer's battery. Once a descent it brings the roof down on an ordinary face: half salvage, no brass, no fight. It takes a tool place.",
    kit: { name: "Shot-firer's battery", place: "tool", grade: "Pattern-shop", rule: "Once a descent, brings the roof down on an ordinary face. Half salvage, no brass, no fight. Drawn on the Shot-firer's first ticket.", data: { shot: 1 } },
    fitted: "The battery is in your locker at the pit top. Fit it in a tool place before you ride.",
    practical: { where: "Level 1", task: "Win a face on Level 1 by the pit: the unit goes down the trap and not to your machine.", on: ["face"], eased: "Any level of the Old Stores will do.",
      conds: [{ say: "A face on Level 1", ok: (f, e) => N(f, "level") === 1 || (e && N(f, "level") <= 3), got: (f) => `Level ${N(f, "level")}` },
        { say: "Won by the pit", ok: (f) => B(f, "pit"), got: (f) => (B(f, "pit") ? "down the trap" : "beaten on the floor") }] },
    sim: { deeds: ["below"], level: 1 } },
  { id: "shotfirer.2", trade: "shotfirer", rung: 2, name: "Handling", kind: "an action", works: "The Deep, at a face", fee: F2,
    opens: "At a face you may work two items of plant in one beat, if both are within reach of your refuge.",
    fitted: "In force at a face: a beat takes a second order when both are plant within reach of your refuge.",
    practical: { where: "Level 2 or 3", task: "Win a face on Level 2 or 3 by the pit, in a descent in which no fusee is spent.", on: ["face"], eased: "One fusee may be spent.",
      conds: [{ say: "A face on Level 2 or 3", ok: (f) => N(f, "level") === 2 || N(f, "level") === 3, got: (f) => `Level ${N(f, "level")}` },
        { say: "Won by the pit", ok: (f) => B(f, "pit"), got: (f) => (B(f, "pit") ? "down the trap" : "beaten on the floor") },
        { say: "No fusee spent in the descent", ok: (f, e) => N(f, "fusee") <= (e ? 1 : 0), got: (f) => `${N(f, "fusee")} spent` }] },
    sim: { deeds: ["below"], level: 2 } },
  { id: "shotfirer.3", trade: "shotfirer", rung: 3, name: "Reading the roof", kind: "a view", works: "The Deep, at a face", fee: F3,
    opens: "Aiming the lamp at an item of plant shows what it will fall on, flood or burn.",
    fitted: "In force at a face: with the lamp on an item of plant, the patch of floor it acts on is drawn.",
    practical: { where: "Level 4 or below", task: "Win a face of two units on Level 4 or below with one of them put down the pit.", on: ["face"],
      conds: [{ say: "A face on Level 4 or below", ok: (f) => N(f, "level") >= 4, got: (f) => `Level ${N(f, "level")}` },
        { say: "Two units at the face", ok: (f) => N(f, "units") >= 2, got: (f) => many(N(f, "units"), "unit") },
        { say: "One put down the pit", ok: (f) => B(f, "pit"), got: (f) => (B(f, "pit") ? "down the trap" : "none") }] },
    sim: { deeds: ["below"], level: 4 } },
  { id: "shotfirer.4a", trade: "shotfirer", rung: 4, fork: true, branch: "Chargeman", name: "Heavy charge", kind: "an exception", works: "The Deep, at a face", fee: F4,
    opens: "Plant you work also acts on the adjoining patch of floor.",
    fitted: "In force at a face: plant you work strikes one patch wider than it would.",
    practical: { where: "Level 3, 6 or 9", task: "Beat a pit official by the pit.", on: ["official"],
      conds: [{ say: "A pit official beaten", ok: () => true }, { say: "He went down the trap", ok: (f) => B(f, "pit"), got: (f) => (B(f, "pit") ? "down the trap" : "beaten on the floor") }] },
    sim: { deeds: ["official"] } },
  { id: "shotfirer.4b", trade: "shotfirer", rung: 4, fork: true, branch: "Fuse-setter", name: "Delay firing", kind: "an action", works: "The Deep, at a face", fee: F4,
    opens: "Once a fight, an item of plant you have worked is reset and may be worked again.",
    fitted: "In force at a face: once a fight, an item of plant you have worked may be reset and worked again.",
    practical: { where: "Level 7 or below", task: "In one descent on Level 7 or below, win three faces with the weld gun and the fusees unused, and signal the winder.", on: ["up"],
      conds: [{ say: "The whole descent on Level 7 or below", ok: (f) => N(f, "start") >= 7, got: (f) => `from Level ${N(f, "start")}` }, facesWon(3),
        { say: "No weld charge and no fusee spent", ok: (f) => N(f, "weld") === 0 && N(f, "fusee") === 0, got: (f) => `${N(f, "weld")} weld, ${N(f, "fusee")} fusee` }, rang] },
    sim: { deeds: ["below"], level: 7 } },

  // ---- Signalman
  { id: "signalman.1", trade: "signalman", rung: 1, name: "Bell code", kind: "an action", works: "The Deep", fee: F1,
    opens: "The lamp room issues you a signal bell. You may withdraw from any face, named or not; the machine keeps the wear. It takes the line place.",
    kit: { name: "Signalman's bell", place: "line", grade: "Works-modified", rule: "You may withdraw from any face, named or not. The machine keeps the wear. Drawn on the Signalman's first ticket.", data: { withdraw: 1 } },
    fitted: "The bell is in your locker at the pit top. It takes the one line place, so the pea whistle comes off.",
    practical: { where: "Level 1", task: "In one descent on Level 1, win a face, send what you carry up in the bucket, and signal the winder with nothing unbanked.", on: ["up"],
      conds: [onLevels(1, 1, "The whole descent on Level 1"), facesWon(1),
        { say: "Something sent up in the bucket, at a refuge or the inset", ok: (f) => B(f, "banked"), got: (f) => (B(f, "banked") ? "banked" : "nothing banked") },
        { say: "Nothing carried unbanked at the signal", ok: (f) => !B(f, "unbanked"), got: (f) => (B(f, "unbanked") ? "something still in the cab" : "the cab empty") }, rang] },
    sim: { deeds: ["below"], level: 1 } },
  { id: "signalman.2", trade: "signalman", rung: 2, name: "Winder's code", kind: "a route", works: "The Deep, at the cage", fee: F2,
    opens: "The winder sets you down at the head of any open horizon, Levels 4, 7 and 10, whether or not you have thrown an inset there. The ride costs what it costs anyone.",
    mods: [["deep.express.L4", 1], ["deep.express.L7", 1], ["deep.express.L10", 1]], fitted: "In force at the cage: Levels 4, 7 and 10 are stops for you once their horizon is open.",
    practical: { where: "Levels 1 to 3", task: "In one descent go down two shafts, from Level 1 to Level 3, and signal the winder from Level 3.", on: ["up"], eased: "One shaft will do.",
      conds: [{ say: "Two shafts gone down", ok: (f, e) => N(f, "shafts") >= (e ? 1 : 2), got: (f) => many(N(f, "shafts"), "shaft"), count: { of: "shafts gone down in the descent", need: 2, eased: 1, have: (f) => N(f, "shafts") } },
        { say: "From Level 1", ok: (f) => N(f, "start") === 1, got: (f) => `from Level ${N(f, "start")}` }, rang] },
    sim: { deeds: ["below"], level: 3 } },
  { id: "signalman.3", trade: "signalman", rung: 3, name: "Calling on", kind: "an action", works: "The Deep, at a face", fee: F3,
    opens: "At a face a call no longer takes the beat. You may call, and work plant or use a tool, in the same beat.",
    fitted: "In force at a face: a beat takes a call and one other order.",
    practical: { where: "A level with an old hand's cabin", task: "Close an old hand's job and signal the winder in the same descent.", on: ["up"],
      conds: [{ say: "An old hand's job closed in the descent", ok: (f) => N(f, "jobs") >= 1, got: (f) => many(N(f, "jobs"), "job"), count: { of: "old hand's job closed in the descent", need: 1, have: (f) => N(f, "jobs") } }, rang] },
    sim: { deeds: ["job", "below"], level: 5 } },
  { id: "signalman.4a", trade: "signalman", rung: 4, fork: true, branch: "Yardmaster", name: "Yardmaster", kind: "an action", works: "The Deep, in a party", fee: F4,
    opens: "One call a beat may go to a crew-mate's machine.",
    wants: { place: "the Deep, in a party", read: `There are no parties below in the prototype, so there is no second machine to call. When there are: works/places/deep/face/rules.ts, where a call picks its machine, allows a crew-mate's when ${flag("signalman.4a")} is set.` },
    practical: { where: "Level 3, 6, 9 or 12", task: "Throw a main by hand at its house.", on: ["main"], conds: [{ say: "A main thrown by hand", ok: () => true }] },
    sim: { deeds: ["main", "below"], level: 6 } },
  { id: "signalman.4b", trade: "signalman", rung: 4, fork: true, branch: "Flagman", name: "Flagman", kind: "an action", works: "The Deep, at a face", fee: F4,
    opens: "Once a fight, every machine on the floor is drawn on to your refuge for one beat.",
    fitted: "In force at a face: once a fight, every machine on the floor is drawn on to your refuge for a beat.",
    practical: { where: "Below, or at the lines", task: "Clear a woken stray with your own machine.", on: ["stray"], conds: [{ say: "A woken stray cleared", ok: () => true }] },
    sim: { deeds: ["stray"] } },

  // ---- Foreman: runs. The branch is withdrawn whole (visit.md): the day sheet's three boxes do the work Same run and
  // Conditions did, and an order may never fill a box unseen. Its third ticket, Schedules, went earlier for that reason.

  // ---- Foreman: the bench. Its second ticket, the Keeper list, is withdrawn: a machine enters a hearing on its owner's
  // press and no other way (neighbours.md), so no order may choose what is sealed. Entries by rule follows Trials.
  { id: "foreman.bench.1", trade: "foreman", rung: 1, branch: "bench", name: "Trials", kind: "an order", works: "The yard", fee: P1,
    opens: `When a claim stands against a line you hold, one trial bout is run against the claimant on the first thing you do in person after it is filed, at the ${TRIAL_CHARGE} charge it costs by hand, and its result is on the Shift Report.`,
    fitted: "Carried out by the ticket office from a tape reader, riding on the first press of yours once a claim stands. Charge is spent only in person, so a trial never runs while you are away.",
    order: { charge: `${TRIAL_CHARGE} charge a trial`, runs: true },
    practical: { where: "The yard", task: "Run a bout at the bench by hand, then have your keeper hold a line of yours at its hearing.", on: ["hearing"], auto: true, marks: ["trial"],
      conds: [{ say: "A bout run at the bench since you entered", ok: (f) => N(f, "mark.trial") >= 1, got: (f) => many(N(f, "mark.trial"), "bout"), count: marked("trial", "bout at the bench since entering", 1) },
        { say: "Your keeper stood for a line your crew holds", ok: (f) => B(f, "defence"), got: (f) => (B(f, "defence") ? `Line ${f.line}` : "it stood as claimant") },
        { say: "It held the line", ok: (f) => B(f, "won"), got: (f) => (B(f, "won") ? "held" : "lost") }] },
    sim: { deeds: ["hearing"] } },
  { id: "foreman.bench.3", trade: "foreman", rung: 2, branch: "bench", name: "Entries by rule", kind: "an order", works: "The yard", fee: P3,
    opens: "One press in the yard files a claim with your own machine on the first line whose posted class is at or under one you name, until the docket closes.",
    fitted: "In the yard: one press files a claim for you on the first line at or under the class you set, at the usual charge and fee. It is a press and never runs on its own, so that it spends no charge unseen.",
    order: { charge: "12 charge and the transfer fee, as by hand", settings: [{ name: "class", label: "File at or under Class", options: ["A", "B", "C", "D", "E"] }] },
    practical: { where: "The yard", task: "File a claim by hand and take the line at its hearing from a gang or keeper of Class C or better.", on: ["taken"], auto: true,
      conds: [{ say: "The claim was filed by you", ok: (f) => B(f, "mine"), got: (f) => (B(f, "mine") ? "yours" : "a crew-mate's") },
        { say: "From Class C or better", ok: (f) => N(f, "cls") >= 2, got: (f) => (N(f, "cls") >= 0 ? `Class ${CLASSES[N(f, "cls")]}` : "no class posted") }] },
    sim: { deeds: ["hearing"] } },

  // ---- Foreman: the town
  { id: "foreman.town.1", trade: "foreman", rung: 1, branch: "town", name: "Standing bet", kind: "an order", works: "The Tote", fee: P1,
    opens: "A stake you set goes on your own machine, once a fight, when you press something of yours or a box of yours settles: never by itself. Inside the Tote's limit of 100 cr. Every other bet stays in your hands.",
    fitted: "At the Tote: the stake rides on a press of yours (a claim filed, a Stand, an entry, a bet struck) or on a box of yours settled at the whistle, and then goes on every fight of your machine still taking money. It never goes on by itself.",
    order: { charge: "None: a bet costs no charge", settings: [{ name: "stake", label: "Stake", options: STANDING_STAKES, unit: "cr" }] },
    practical: { where: "The Tote", task: "Put a bet on by hand and be paid more than you staked.", on: ["bet"], auto: true, marks: ["slip"],
      conds: [{ say: "A bet put on by hand since you entered", ok: (f) => N(f, "mark.slip") >= 1, got: (f) => many(N(f, "mark.slip"), "bet"), count: marked("slip", "bet put on by hand since entering", 1) },
        { say: "Paid more than was staked", ok: (f) => N(f, "returned") > N(f, "stake"), got: (f) => `${N(f, "returned")} cr on ${N(f, "stake")} cr` }] },
    sim: { deeds: ["bet"] } },
  { id: "foreman.town.2", trade: "foreman", rung: 2, branch: "town", name: "Wall order", kind: "an order", works: "The town", fee: P2,
    opens: "When you put the town's posting in a box yourself, up to four spare crates of a good you choose go on the wall with the hold. The order never fills a box.",
    fitted: "In the town: at a whistle where you posted for the town, up to four of your crates of the good you set go on the wall under your name, within your shares, or on the footings or the monument when the wall takes none. Never at a whistle with no posting of yours.",
    order: { charge: "None: it rides on a posting of yours", settings: [{ name: "good", label: "Good", options: GOOD_OPTIONS }] },
    practical: { where: "The wall", task: `By hand, place crates on the wall at ${WALL_PRACTICAL} whistles since entering.`, on: ["placed"], eased: `${WALL_PRACTICAL - 1} will do.`, marks: ["placed"],
      conds: [{ say: `Crates placed by hand at ${WALL_PRACTICAL} whistles`, ok: (f, e) => N(f, "mark.placed") >= (e ? WALL_PRACTICAL - 1 : WALL_PRACTICAL), got: (f) => many(N(f, "mark.placed"), "whistle"),
        count: marked("placed", "whistles with crates placed by hand", WALL_PRACTICAL, WALL_PRACTICAL - 1) }] },
    sim: { deeds: ["placed"] } },
  { id: "foreman.town.3", trade: "foreman", rung: 3, branch: "town", name: "Train order", kind: "an order", works: "The town", fee: P3,
    opens: "When you put the train's posting in a box yourself, your crates of a good you choose above a number you set are loaded with the hold. The order never fills a box.",
    fitted: "At the sidings: at a whistle where you posted for the train, your crates of the good you set above the number kept back are loaded on the next train that wants them. Never at a whistle with no posting of yours.",
    order: { charge: "None: it rides on a posting of yours", settings: [{ name: "good", label: "Good", options: GOOD_OPTIONS }, { name: "keep", label: "Keep back", options: [0, 2, 4, 8], unit: "crates" }] },
    practical: { where: "The sidings", task: "Load the goods train by hand and be its largest loader when it leaves full.", on: ["train"], auto: true, marks: ["loaded"],
      conds: [{ say: "Crates loaded by hand since you entered", ok: (f) => N(f, "mark.loaded") >= 1, got: (f) => (N(f, "mark.loaded") >= 1 ? "loaded" : "none loaded"), count: marked("loaded", "loading by hand since entering", 1) },
        { say: "The train left full", ok: (f) => B(f, "full"), got: (f) => (B(f, "full") ? "full" : "short") },
        { say: "You were its largest loader", ok: (f) => B(f, "top"), got: (f) => (B(f, "top") ? "the largest" : "another loaded more") }] },
    sim: { deeds: ["train"] } },

  // ---- Foreman: the Deep
  { id: "foreman.deep.1", trade: "foreman", rung: 1, branch: "deep", name: "Governor", kind: "an order", works: "The Deep, at a face", fee: P1,
    opens: "One tool fires by a rule you set: the weld gun when the machine falls under a mark you choose. The fight is still yours to run.",
    fitted: "In force at a face: when the machine falls under your mark, a weld charge is spent at the head of the beat before your order.",
    order: { charge: "A weld charge, as by hand", settings: [{ name: "below", label: "Weld when under", options: [30, 40, 50], unit: "%" }] },
    practical: { where: "Any face", task: "Win a face having spent a weld charge in the fight, and bring the machine out of it at 40% or better.", on: ["face"],
      conds: [{ say: "A weld charge spent in the fight", ok: (f) => N(f, "weldIn") >= 1, got: (f) => `${N(f, "weldIn")} spent` },
        { say: "The machine at 40% or better after it", ok: (f) => N(f, "cond") >= 0.4 - 1e-9, got: (f) => pc(N(f, "cond")) }] },
    sim: { deeds: ["below"], level: 2 } },
  { id: "foreman.deep.2", trade: "foreman", rung: 2, branch: "deep", name: "Same again", kind: "an order", works: "The Deep, at a face", fee: P2,
    opens: "At a face, Same again may stand for up to three beats without a press.",
    fitted: "In force at a face: Same again stands for up to three beats without a press.",
    order: { charge: "None: an order at a face costs no charge" },
    practical: { where: "Any level", task: "In one descent win three faces and signal the winder.", on: ["up"], conds: [facesWon(3), rang] },
    sim: { deeds: ["below"], level: 3 } },
];
const BY_ID: Record<string, TicketDef> = Object.fromEntries(TICKETS.map((t) => [t.id, t]));
export function ticket(id: string): TicketDef | undefined { return BY_ID[id]; }
/** "Lampman I", "Lampman IV, Surveyor", "Foreman, Trials". */
export function short(t: TicketDef): string {
  const tr = trade(t.trade).name;
  if (t.trade === "foreman") return `${tr}, ${t.name}`;
  return t.fork ? `${tr} IV, ${t.branch}` : `${tr} ${ROMAN[t.rung]}`;
}
/** "Lampman I. Trimming" */
export function title(t: TicketDef): string {
  if (t.trade === "foreman") return `Foreman's ticket, ${BRANCHES.find((b) => b.id === t.branch)?.name.toLowerCase() ?? ""} ${ROMAN[t.rung]}. ${t.name}`;
  return t.fork ? `${trade(t.trade).name} IV. ${t.name}${t.name === t.branch ? "" : ` (${t.branch})`}` : `${trade(t.trade).name} ${ROMAN[t.rung]}. ${t.name}`;
}
export function feeText(fee: TicketDef["fee"]): string {
  const parts = [fee.brass ? `${fee.brass} brass` : "", fee.tape ? `${fee.tape} tape` : ""].filter(Boolean);
  return parts.length ? parts.join(" and ") : "no fee";
}
/** The tickets of a trade in ladder order (a Foreman's by branch). */
export function ladder(tradeId: TradeId): TicketDef[] { return TICKETS.filter((t) => t.trade === tradeId); }
/** The ticket that must be held first. */
export function before(t: TicketDef): TicketDef | undefined {
  if (t.rung <= 1) return undefined;
  return TICKETS.find((x) => x.trade === t.trade && x.rung === t.rung - 1 && (t.trade !== "foreman" || x.branch === t.branch));
}
/** The other branch of a fork. */
export function otherBranch(t: TicketDef): TicketDef | undefined { return t.fork ? TICKETS.find((x) => x.trade === t.trade && x.fork && x.id !== t.id) : undefined; }

// ---------------------------------------------------------------------------------------------------------------------
// State

/** `n`: for each condition with a count, the number the attempt reached (0 for the others). */
export interface Attempt { shift: number; era: number; ok: boolean[]; got: string[]; eased: boolean; n?: number[] }
/** `by`: the resident id of a neighbour who paid the fee (neighbours.md, "An entry"), absent when you paid it yourself. */
export interface Entry { id: string; shift: number; era: number; tries: number; marks: Record<string, number>; best: Attempt | null; by?: string }
export interface DeepWatch {
  id: number; start: number; level: number; faces: number; dropped: number; weld: number; fusee: number; weld0: number; fusee0: number;
  cond: number; cells: number; seen: number; mended: number; mendBase: number; unbanked: boolean; banked: boolean; pit: number; shafts: number; jobs: number; done: string[];
}
/**
 * An understudy's book. `wk`: era and week of their last ticket (the examiner passes a resident once a week at most).
 * `brass` and `tape`: what they have brought up from below and out of the Offices and not yet spent, as a person's purse
 * of them would be. `entry`: the practical they are entered for, and who paid (their own id when they did). `by`: for
 * each ticket struck on someone else's fee, that resident's name.
 */
export interface ResBook {
  held: string[]; toward: string | null; wk?: number;
  brass?: number; tape?: number;
  /** `sat`: times sat without passing, on an entry a neighbour paid. */
  entry?: { ticket: string; by: string; era: number; shift: number; sat?: number } | null;
  by?: Record<string, string>;
}

/**
 * What a resident brings up from below, given to a neighbour (neighbours.md, "Hours and fights"). Plain JSON that other
 * systems may read from `state.places.progress`; only this one writes it.
 */
export type GiftKind = "plate" | "pattern" | "entry";
export interface Gift { id: string; kind: GiftKind; from: string; to: string; era: number; shift: number; text: string; ticket?: string; deed?: string }
/** A brass plate on a resident's mantelpiece: cast by `from` for a deed in the log that `to` did. */
export interface Plate { id: string; from: string; to: string; deed: string; deedKey: string; era: number; shift: number }
/**
 * A pattern: a copy of the giver's machine, build and rule card, as they stood when it was cut. The holder may read it
 * and fight it in trials at their bench. It is never fielded: no hearing, claim, stand or keeper may carry it.
 * `machine.build` is the engine's build blob exactly as the giver's bench held it (absent for a stock machine).
 * `card` is the engine's own description of the machine, a line a part and rule, for reading.
 */
export interface Pattern { id: string; from: string; to: string; era: number; shift: number; machine: { name: string; kind: string; build?: unknown }; card: string[]; trials: number }
export interface Slice {
  v: 1; era: number;
  /** Era and shift of the last whistle this system finished: a deed that falls at any other moment is not by hand. */
  at: number;
  /** Operator trades carried on the book, three at most. */
  book: TradeId[];
  slots: (Entry | null)[];
  /** When and how each of the player's tickets was struck. */
  passed: Record<string, { shift: number; era: number; eased?: string; by?: string }>;
  /** Tickets struck since the book was last opened. */
  fresh: string[];
  /** Standing orders loaded in tape readers, in the order they were loaded. */
  readers: string[];
  settings: Record<string, string | number>;
  orderLog: { shift: number; era: number; order: string; text: string }[];
  /** Fixtures a trial has been run against. */
  trialled: Record<string, number>;
  /** Simulated residents' tickets. */
  res: Record<string, ResBook>;
  /** What each simulated resident did this whistle, as the bus reported it. Emptied at the whistle. */
  deeds: Record<string, string[]>;
  /**
   * A neighbour standing by the player this shift, on one ticket. `beside`: false when, asked under the school's rule,
   * they stood by and did not sit beside the practical (the die is leaned by how they stand toward the person).
   */
  stand: { who: string; ticket: string; era: number; shift: number; beside?: boolean } | null;
  /** Resident id to the era and week they last stood by. */
  stoodWeek: Record<string, number>;
  /** Neighbours who have asked the player to sit beside their practical (the school). */
  asks: { who: string; ticket: string; era: number; until: number }[];
  /** Whom the player has sat beside. */
  taught: { who: string; ticket: string; shift: number; era: number }[];
  taughtWeek: number;
  log: { shift: number; era: number; text: string }[];
  watch: { deep: DeepWatch | null; bouts?: number; loaded?: number; roads: string[]; roadsAt: number; cls: Record<string, number> };
  /** Every plate, pattern and entry given, oldest first, the last GIFT_LOG kept. */
  gifts: Gift[];
  /** Every plate on every mantelpiece, oldest first. The person's are also articles in `state.player.articles`. */
  plates: Plate[];
  /** Resident id ("you" for the person) to the patterns they hold, one from each giver, the latest cut. */
  patterns: Record<string, Pattern[]>;
  /** "plate:<giver>", "entry:<giver>", "pattern:<giver>" to era*100+week of their last: a plate and an entry once a week. */
  lastWeek: Record<string, number>;
  /** "from>to" to the era of the last plate between two crew-mates: once an era. "us:<id>": an understudy's one plate an era. */
  plateEra: Record<string, number>;
  /** era*100+week the person was last entered by an understudy. */
  gotEntry: number;
  /** Gifts to the person not yet seen on the Tickets screen. */
  news: string[];
  demo?: boolean;
}
function fresh(era: number): Slice {
  return {
    v: 1, era, at: -1, book: [], slots: Array.from({ length: SLOTS }, () => null), passed: {}, fresh: [], readers: [], settings: {}, orderLog: [], trialled: {},
    res: {}, deeds: {}, stand: null, stoodWeek: {}, asks: [], taught: [], taughtWeek: -1, log: [],
    watch: { deep: null, roads: [], roadsAt: -1, cls: {} },
    gifts: [], plates: [], patterns: {}, lastWeek: {}, plateEra: {}, gotEntry: -1, news: [],
  };
}
export function slice(ctx: Ctx): Slice {
  const s = ctx.place<Slice>(ID, () => fresh(ctx.state.clock.era));
  if (s.v !== 1) Object.assign(s, fresh(ctx.state.clock.era));
  s.gifts ??= []; s.plates ??= []; s.patterns ??= {}; s.lastWeek ??= {}; s.plateEra ??= {}; s.gotEntry ??= -1; s.news ??= [];
  return s;
}
const stamp = (st: WorldState): number => st.clock.era * 1000 + st.clock.shift;
const weekKey = (ctx: Ctx): number => ctx.state.clock.era * 100 + ctx.week();
type J = Record<string, unknown>;
const obj = (x: unknown): J | undefined => (x && typeof x === "object" && !Array.isArray(x) ? (x as J) : undefined);
const num = (x: unknown, d = 0): number => (typeof x === "number" && Number.isFinite(x) ? x : d);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const nameOf = (ctx: Ctx, who: string): string => (who === "you" ? ctx.state.player.name : ctx.resident(who)?.name ?? who);
function say(ctx: Ctx, s: Slice, text: string): void {
  s.log.push({ shift: ctx.state.clock.shift, era: ctx.state.clock.era, text });
  if (s.log.length > 16) s.log.splice(0, s.log.length - 16);
}

// ---------------------------------------------------------------------------------------------------------------------
// What is held, what is carried, what is in force

export function holds(st: WorldState, id: string): boolean { return st.player.tickets.includes(id); }
export function heldIn(st: WorldState, tradeId: TradeId): TicketDef[] { return TICKETS.filter((t) => t.trade === tradeId && holds(st, t.id)); }
/** True while a trade's tickets are in force: the Foreman's always, an operator's when the trade is on the book. */
export function carried(s: Slice, tradeId: TradeId): boolean { return tradeId === "foreman" || s.book.includes(tradeId); }
export function standing(ctx: Ctx): Slice["stand"] {
  const s = slice(ctx), x = s.stand;
  return x && x.era === ctx.state.clock.era && x.shift === ctx.state.clock.shift ? x : null;
}
/** The tickets whose privileges are in force for the player now: held and carried, and a neighbour's while they stand by. */
export function inForce(ctx: Ctx): string[] {
  const st = ctx.state, s = slice(ctx);
  const out = TICKETS.filter((t) => holds(st, t.id) && carried(s, t.trade)).map((t) => t.id);
  const by = standing(ctx);
  if (by && !out.includes(by.ticket)) out.push(by.ticket);
  return out;
}
/** Why the book cannot be touched just now, or null. */
export function busy(st: WorldState): string | null {
  if (obj(obj(st.places.deep)?.descent)) return "You are below. The book is kept at the pit top.";
  if (obj(st.places.offices)?.inside === true) return "You are clocked in at the Offices. The book is kept at the gate.";
  return null;
}
const causeOf = (t: TicketDef): string => `${short(t)}, your ticket`;
const kitId = (t: TicketDef): string => `ticket-${t.id}`;

/**
 * Put the book into force: modifiers, issued kit and the flags a place may read. Idempotent; called after every change
 * and at every whistle, so that a privilege another system cleared comes back and one no longer carried goes.
 */
export function sync(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), p = st.player, on = new Set(inForce(ctx));
  for (const t of TICKETS) {
    const live = on.has(t.id), key = TICKET.flag(t.id);
    if (live) st.flags[key] = true; else delete st.flags[key];
    for (const [k, v] of t.mods ?? []) {
      const have = st.mods.find((m) => m.key === k && m.cause === causeOf(t));
      if (live && (!have || have.value !== v)) ctx.setMod(k, v, causeOf(t));
      if (!live && have) ctx.clearMod(k, causeOf(t));
    }
    if (t.kit) {
      const id = kitId(t), have = p.kit.some((k) => k.id === id);
      if (live && !have && p.kit.length < LOCKER_HOLDS) p.kit.push({ id, name: t.kit.name, place: t.kit.place, grade: t.kit.grade, registered: true, rule: t.kit.rule, data: { ...t.kit.data } });
      if (!live && have) p.kit = p.kit.filter((k) => k.id !== id);
    }
  }
  for (const t of TICKETS) {
    if (!t.order) continue;
    const loaded = s.readers.includes(t.id) && holds(st, t.id), key = TICKET.order(t.id);
    if (loaded) st.flags[key] = true; else delete st.flags[key];
    for (const set of t.order.settings ?? []) {
      const sk = TICKET.setting(t.id, set.name);
      if (loaded) st.flags[sk] = s.settings[sk] ?? set.options[0]!; else delete st.flags[sk];
    }
  }
}
/** A ticket's issued piece is waiting on a place in the locker. */
export function lockerFull(st: WorldState, t: TicketDef): boolean { return !!t.kit && !st.player.kit.some((k) => k.id === kitId(t)) && st.player.kit.length >= LOCKER_HOLDS; }

/** Take a trade on to the book or leave it at home. Three trades are carried. */
export function setBook(ctx: Ctx, tradeId: TradeId, on: boolean): string | null {
  const st = ctx.state, s = slice(ctx);
  if (!OPERATOR.includes(tradeId)) return "The Foreman's tickets are held beside the book and are always in force.";
  const why = busy(st);
  if (why) return why;
  if (on) {
    if (s.book.includes(tradeId)) return null;
    if (s.book.length >= BOOK_HOLDS) return `The book carries ${BOOK_HOLDS} trades. Leave one at home first.`;
    s.book.push(tradeId);
  } else s.book = s.book.filter((x) => x !== tradeId);
  sync(ctx);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Entering for a practical, and the examiner

export function entered(s: Slice, id: string): number { return s.slots.findIndex((e) => e?.id === id); }
export function canEnter(ctx: Ctx, id: string): { ok: boolean; why: string; warn?: string } {
  const st = ctx.state, s = slice(ctx), t = ticket(id), p = st.player;
  if (!t) return { ok: false, why: "No such ticket." };
  if (holds(st, id)) return { ok: false, why: "Held." };
  if (t.given) return { ok: false, why: "Issued with the letter of engagement." };
  if (entered(s, id) >= 0) return { ok: false, why: "You are entered." };
  const prev = before(t);
  if (prev && !holds(st, prev.id)) return { ok: false, why: `Wants ${short(prev)} first.` };
  const why = busy(st);
  if (why) return { ok: false, why };
  if (!s.slots.some((e) => !e)) return { ok: false, why: `The examiner's list carries ${SLOTS} names of yours at a time. Withdraw from one first.` };
  if ((t.fee.brass ?? 0) > p.brass || (t.fee.tape ?? 0) > p.punchTape) return { ok: false, why: `The fee is ${feeText(t.fee)}. You have ${p.brass} brass and ${p.punchTape} tape.` };
  const other = otherBranch(t);
  return { ok: true, why: "", warn: other && holds(st, other.id) ? `Passing it surrenders ${short(other)}.` : undefined };
}
/** Enter for a practical. The fee is paid now and is not returned. */
export function enter(ctx: Ctx, id: string): string | null {
  const st = ctx.state, s = slice(ctx), can = canEnter(ctx, id), t = ticket(id);
  if (!can.ok || !t) return can.why;
  st.player.brass -= t.fee.brass ?? 0;
  st.player.punchTape -= t.fee.tape ?? 0;
  const i = s.slots.findIndex((e) => !e);
  s.slots[i] = { id, shift: st.clock.shift, era: st.clock.era, tries: 0, marks: {}, best: null };
  say(ctx, s, `Entered for ${short(t)}. Fee ${feeText(t.fee)}, paid. ${t.practical.task}`);
  return null;
}
/** Withdraw an entry. The fee stays with the examiner. */
export function withdraw(ctx: Ctx, i: number): string | null {
  const s = slice(ctx), e = s.slots[i];
  if (!e) return "No entry there.";
  const why = busy(ctx.state);
  if (why) return why;
  const t = ticket(e.id);
  s.slots[i] = null;
  say(ctx, s, `Withdrawn from ${t ? short(t) : e.id}. The fee is not returned.`);
  return null;
}
export function schoolOpen(st: WorldState): boolean { return !!st.flags["town.founded.school"] || !!st.flags["town.schoolhouse"]; }
/** A holder sits beside a newcomer's practical: the school's rule, for a trade's first two tickets. */
export function easedFor(ctx: Ctx, t: TicketDef): boolean {
  const by = standing(ctx);
  return !!by && by.ticket === t.id && by.beside !== false && t.rung <= 2 && !!t.practical.eased && schoolOpen(ctx.state);
}

/** Strike a ticket for a resident: they passed its practical. Exported for the check; places never call it. */
export function strike(ctx: Ctx, who: string, t: TicketDef, opts: { eased?: boolean; beside?: string } = {}): void {
  const st = ctx.state, s = slice(ctx), name = nameOf(ctx, who);
  const firstThisEra = !st.register.some((e) => e.what === `First ${short(t)}` && e.era === st.clock.era);
  if (who === "you") {
    if (holds(st, t.id)) return;
    st.player.tickets.push(t.id);
    const other = otherBranch(t);
    if (other && holds(st, other.id)) {
      st.player.tickets = st.player.tickets.filter((x) => x !== other.id);
      delete s.passed[other.id];
      ctx.notice(`${short(other)} is surrendered: a trade's fork carries one branch.`, { cause: name, place: ID });
    }
    const by = opts.eased ? standing(ctx) : null;
    const i = entered(s, t.id), payer = i >= 0 ? s.slots[i]!.by : undefined;
    s.passed[t.id] = { shift: st.clock.shift, era: st.clock.era, ...(by ? { eased: nameOf(ctx, by.who) } : {}), ...(payer ? { by: nameOf(ctx, payer) } : {}) };
    if (i >= 0) s.slots[i] = null;
    if (!s.fresh.includes(t.id)) s.fresh.push(t.id);
    let left = "";
    if (OPERATOR.includes(t.trade) && !s.book.includes(t.trade)) {
      if (s.book.length < BOOK_HOLDS) s.book.push(t.trade);
      else left = ` Your book carries ${BOOK_HOLDS} trades, so ${trade(t.trade).name} is left at home until you take one off.`;
    }
    ctx.notice(`TICKET STRUCK. ${title(t)}. ${name} passed the practical${by ? `, with ${nameOf(ctx, by.who)} sitting beside` : ""}.${payer ? ` Entered by ${nameOf(ctx, payer)}.` : ""} It is kept through the Audit.${left}`, { cause: name, place: ID, kind: "hooter" });
    say(ctx, s, `Passed: ${short(t)}. The ticket is struck.`);
  } else {
    const rb = (s.res[who] ??= { held: [], toward: null });
    if (rb.held.includes(t.id)) return;
    rb.held.push(t.id);
    const other = otherBranch(t);
    if (other) rb.held = rb.held.filter((x) => x !== other.id);
    const payer = rb.entry?.ticket === t.id && rb.entry.by !== who ? nameOf(ctx, rb.entry.by) : undefined;
    if (payer) (rb.by ??= {})[t.id] = payer;
    if (rb.entry?.ticket === t.id) rb.entry = null;
    rb.toward = null;
    rb.wk = weekKey(ctx);
    const crew = ctx.crew(ctx.resident(who)?.crewId ?? "")?.name ?? "the town";
    ctx.notice(`${name} of ${crew} passed the practical for ${short(t)}${opts.beside ? `, with ${opts.beside} sitting beside` : ""}. The ticket is struck.${payer ? ` Entered by ${payer}.` : ""}${firstThisEra ? " The first in the town this era." : ""}`,
      { cause: name, place: ID, kind: firstThisEra || !!opts.beside ? "board" : "report" });
  }
  ctx.enter(`First ${short(t)}`, name, { place: ID });
  ctx.emit(EV.ticket, { who, ticket: t.id, trade: t.trade, rung: t.rung, name: short(t), eased: !!opts.eased });
  ctx.emit(EV.wantMet, { who, id: wantId(t.id) });
  if (who === "you") { sync(ctx); ctx.save(); }
}

/** Put a deed before the examiner: every practical the player is entered for that reads this kind of deed is judged. */
export function observe(ctx: Ctx, f: Feat): void {
  const st = ctx.state, s = slice(ctx);
  if (f.byHand === undefined) f.byHand = s.at === stamp(st);
  for (const e of s.slots) {
    const t = e && ticket(e.id);
    if (e && t && f.byHand && t.practical.marks?.includes(f.k)) e.marks[f.k] = (e.marks[f.k] ?? 0) + 1;
  }
  for (const e of [...s.slots]) {
    const t = e && ticket(e.id);
    if (!e || !t) continue;
    const pr = t.practical;
    if (!pr.on.includes(f.k) || (!pr.auto && !f.byHand)) continue;
    const eased = easedFor(ctx, t);
    const g: Feat = { ...f };
    for (const [k, v] of Object.entries(e.marks)) g[`mark.${k}`] = v;
    const ok = pr.conds.map((c) => c.ok(g, eased));
    const att: Attempt = { shift: st.clock.shift, era: st.clock.era, ok, got: pr.conds.map((c) => c.got?.(g) ?? ""), eased, n: pr.conds.map((c) => (c.count ? c.count.have(g) : 0)) };
    e.tries += 1;
    const met = (a: Attempt | null) => (a ? a.ok.filter(Boolean).length : -1);
    // The nearest attempt so far; on equal conditions met, the one that came nearer on its counts.
    const nearer = (a: Attempt, b: Attempt | null) => !b || (a.n ?? []).reduce((x, v, i) => x + Math.min(1, v / Math.max(1, pr.conds[i]?.count?.need ?? 1)), 0) >= (b.n ?? []).reduce((x, v, i) => x + Math.min(1, v / Math.max(1, pr.conds[i]?.count?.need ?? 1)), 0);
    if (met(att) > met(e.best) || (met(att) === met(e.best) && nearer(att, e.best))) e.best = att;
    if (ok.every(Boolean)) strike(ctx, "you", t, { eased });
    else say(ctx, s, `${short(t)}: not passed. ${pr.conds.filter((_, i) => !ok[i]).map((c, i2) => { const idx = pr.conds.indexOf(c); void i2; return `${c.say}${att.got[idx] ? ` (${att.got[idx]})` : ""}`; }).join("; ")}.`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// How near a practical is, and what a resident may pin (keeper three, ruling R1b)

/** A practical's want id: stable while the ticket is not held. */
export const wantId = (ticketId: string): string => `progress.practical.${ticketId}`;
/** "7 of 10 chambers entered in the descent". */
export interface Near { of: string; have: number; need: number }
/** The place a practical is sat in, as a place id. */
export function placeOf(t: TicketDef): string {
  const k = t.practical.on[0];
  if (k === "visit") return "offices";
  if (k === "hearing" || k === "taken" || k === "trial") return "lines";
  if (k === "placed" || k === "train" || k === "loaded") return "town";
  if (k === "bet" || k === "slip") return "tote";
  return "deep";
}
const readsDescent = (t: TicketDef): boolean => t.practical.on.some((k) => k === "up" || k === "face");
/** The descent standing now, as the examiner would read it if the winder were signalled this moment. */
function liveFeat(s: Slice): Feat | null {
  const w = s.watch.deep;
  return w ? { k: "up", seen: w.seen, faces: w.faces, shafts: w.shafts, jobs: w.jobs, start: w.start, deepest: w.level, level: w.level } : null;
}
/**
 * How near the person is to a practical. `counts`: each condition that is a number, at the furthest of the nearest
 * attempt, the descent standing now and the deeds marked since entering. `now`: the same for the descent standing now
 * alone, while one stands. `met`: conditions the nearest attempt met, of `of`. Nothing counts before entering.
 */
export function nearness(ctx: Ctx, t: TicketDef): { counts: Near[]; now: Near[] | null; met: number; of: number; entered: boolean } {
  const s = slice(ctx), i = entered(s, t.id), e = i >= 0 ? s.slots[i]! : null;
  const eased = !!e && easedFor(ctx, t);
  const live = e && readsDescent(t) ? liveFeat(s) : null;
  const marks: Feat = { k: "up" };
  for (const [k, v] of Object.entries(e?.marks ?? {})) marks[`mark.${k}`] = v;
  const counts: Near[] = [], now: Near[] = [];
  t.practical.conds.forEach((c, j) => {
    if (!c.count) return;
    const need = eased && c.count.eased !== undefined ? c.count.eased : c.count.need;
    const have = e ? Math.max(e.best?.n?.[j] ?? 0, live ? c.count.have(live) : 0, c.count.have(marks)) : 0;
    counts.push({ of: c.count.of, have: Math.min(have, need), need });
    if (live) now.push({ of: c.count.of, have: Math.min(c.count.have(live), need), need });
  });
  return { counts, now: live ? now : null, met: e?.best ? e.best.ok.filter(Boolean).length : 0, of: t.practical.conds.length, entered: !!e };
}
export function nearText(n: Near[]): string { return n.map((x) => `${x.have} of ${x.need} ${x.of}`).join(", "); }
/**
 * Set while a descent stands and the person is entered for a practical the descent is judged on: how far this descent has
 * gone toward it ("Lampman I: 7 of 10 chambers entered in the descent, 1 of 1 face won in the descent."), for the Deep to
 * print where the practical is earned. A plain string flag; absent otherwise.
 */
export const LIVE_FLAG = "progress.practical.live";
function liveFlag(ctx: Ctx): void {
  const s = slice(ctx), parts: string[] = [];
  if (s.watch.deep) for (const e of s.slots) {
    const t = e && ticket(e.id);
    if (!t || !readsDescent(t)) continue;
    const nr = nearness(ctx, t);
    if (nr.now?.length) parts.push(`${short(t)}: ${nearText(nr.now)}`);
  }
  if (parts.length) ctx.state.flags[LIVE_FLAG] = `${parts.join(". ")}.`;
  else delete ctx.state.flags[LIVE_FLAG];
}
/** The practicals a resident could sit now: each ladder's next ticket (both branches at a fork), its prerequisite held. */
export function sittable(ctx: Ctx, who: string): TicketDef[] {
  const held = who === "you" ? ctx.state.player.tickets : (slice(ctx).res[who]?.held ?? []);
  return TICKETS.filter((t) => {
    if (t.given || held.includes(t.id)) return false;
    const prev = before(t), other = otherBranch(t);
    return (!prev || held.includes(prev.id)) && !(other && held.includes(other.id));
  });
}
/**
 * What a resident could pin at the ticket office: each practical they could sit, with what it needs (the fee in brass and
 * tape until they are entered, then each count the practical asks, as near as they have come). Read only and cheap: it is
 * called for every understudy at a whistle.
 */
export function wants(ctx: Ctx, who: string): Want[] {
  const s = slice(ctx);
  if (who !== "you") {
    if (!ctx.resident(who)) return [];
    const rb = s.res[who], purse = purseOf(ctx, who), first = rb?.entry?.ticket ?? rb?.toward ?? null;
    const list = sittable(ctx, who).sort((a, b) => Number(b.id === first) - Number(a.id === first));
    return list.map((t) => {
      const entered = rb?.entry?.ticket === t.id;
      const needs: WantNeed[] = [];
      if (!entered && t.fee.brass) needs.push({ of: "brass", have: Math.min(purse.brass, t.fee.brass), need: t.fee.brass });
      if (!entered && t.fee.tape) needs.push({ of: "tape", have: Math.min(purse.tape, t.fee.tape), need: t.fee.tape });
      needs.push({ of: "count", have: 0, need: 1, label: "practical passed" });
      return { id: wantId(t.id), title: `${possessive(short(t), true)} practical`, needs, go: entered ? { place: placeOf(t) } : { place: ID, sub: t.trade } };
    });
  }
  const p = ctx.state.player;
  return sittable(ctx, "you").map((t) => {
    const nr = nearness(ctx, t), needs: WantNeed[] = [];
    if (!nr.entered && t.fee.brass) needs.push({ of: "brass", have: Math.min(p.brass, t.fee.brass), need: t.fee.brass });
    if (!nr.entered && t.fee.tape) needs.push({ of: "tape", have: Math.min(p.punchTape, t.fee.tape), need: t.fee.tape });
    for (const c of nr.counts) needs.push({ of: "count", have: c.have, need: c.need, label: c.of });
    if (!nr.counts.length) needs.push({ of: "count", have: nr.met, need: nr.of, label: `conditions met${nr.entered ? " at the nearest attempt" : ""}` });
    return { id: wantId(t.id), title: `${possessive(short(t), true)} practical`, needs, go: nr.entered ? { place: placeOf(t) } : { place: ID, sub: t.trade } };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading the places: the Deep's descent, the bench, the sidings. Defensive: every slice may be absent or mid-change.

const carries = (c: unknown): boolean => {
  const o = obj(c);
  if (!o) return false;
  return num(o.salvage) > 0 || num(o.brass) > 0 || arr(o.kit).length > 0 || arr(o.articles).length > 0 || Object.values(obj(o.goods) ?? {}).some((n) => num(n) > 0);
};
const doneFaces = (visit: J | undefined): string[] => Object.entries(obj(visit?.faces) ?? {}).filter(([, f]) => num(obj(f)?.done) === 1).map(([id]) => id);

function watchDescent(ctx: Ctx, d: J): DeepWatch {
  const s = slice(ctx), level = num(d.level, 1), issue = obj(d.issue) ?? {}, visit = obj(d.visit);
  let w = s.watch.deep;
  if (!w || w.id !== d.id) {
    if (w) endWatch(ctx, w);
    w = s.watch.deep = {
      id: num(d.id), start: num(d.startLevel, level), level, faces: 0, dropped: 0, weld0: num(issue.weld), fusee0: num(issue.fusee), weld: num(issue.weld), fusee: num(issue.fusee),
      cond: 1, cells: num(d.cells), seen: 0, mended: 0, mendBase: 0, unbanked: false, banked: false, pit: 0, shafts: 0, jobs: 0, done: num(d.facesWon) === 0 ? doneFaces(visit) : [],
    };
  }
  if (level !== w.level) {
    w.shafts += Math.max(0, level - w.level); w.level = level; w.dropped = 0; w.mendBase = w.mended;
    w.done = doneFaces(visit).filter(() => num(d.facesWon) === w!.faces);
  }
  return w;
}
function pollDeep(ctx: Ctx): void {
  const s = slice(ctx), dp = obj(ctx.state.places.deep), d = obj(dp?.descent);
  if (!d || typeof d.id !== "number") { if (s.watch.deep) endWatch(ctx, s.watch.deep); return; }
  const w = watchDescent(ctx, d), tools = obj(d.tools) ?? {}, visit = obj(d.visit);
  const faces = num(d.facesWon), dropped = arr(d.dropped).length, weld = num(tools.weld), fusee = num(tools.fusee), cond = num(d.condition, 1);
  if (faces > w.faces) {
    const newly = doneFaces(visit).filter((id) => !w.done.includes(id));
    const units = Math.max(1, ...newly.map((id) => arr(obj(obj(visit?.faces)?.[id])?.units).length));
    const pit = dropped > w.dropped;
    if (pit) w.pit += 1;
    const feat: Feat = { k: "face", level: w.level, pit, units, weldIn: Math.max(0, w.weld - weld), fuseeIn: Math.max(0, w.fusee - fusee), condBefore: w.cond, cond, weld: w.weld0 - weld, fusee: w.fusee0 - fusee, faces };
    w.done.push(...newly); w.faces = faces; w.dropped = dropped; w.weld = weld; w.fusee = fusee; w.cond = cond;
    observe(ctx, feat);
  }
  w.faces = faces; w.dropped = dropped; w.weld = weld; w.fusee = fusee; w.cond = cond; w.cells = num(d.cells);
  w.seen = Math.max(w.seen, arr(visit?.seen).length);
  w.mended = w.mendBase + arr(visit?.mended).length;
  w.unbanked = carries(d.carried);
  w.banked = w.banked || carries(d.banked);
}
/** The descent is over: read the slip the Deep wrote and put the whole descent before the examiner. */
function endWatch(ctx: Ctx, w: DeepWatch): void {
  const s = slice(ctx), slip = obj(obj(ctx.state.places.deep)?.last);
  s.watch.deep = null;
  if (!slip) return;
  const up = obj(slip.up) ?? {};
  observe(ctx, {
    k: "up", how: String(slip.how ?? ""), level: num(slip.level, w.level), deepest: num(slip.deepest, w.level), start: w.start, faces: num(slip.faces, w.faces), pit: w.pit,
    weld: w.weld0 - w.weld, fusee: w.fusee0 - w.fusee, cond: w.cond, cells: w.cells, seen: w.seen, brass: num(up.brass), salvage: num(up.salvage), kit: arr(up.kit).length,
    unbanked: w.unbanked, banked: w.banked, shafts: w.shafts, jobs: w.jobs, mended: w.mended,
  });
}
/** A deed below that the bus reports while the descent stands: the descent's figures as they are at that moment. */
function below(ctx: Ctx): Partial<Feat> {
  const s = slice(ctx), d = obj(obj(ctx.state.places.deep)?.descent);
  if (!d || typeof d.id !== "number") return {};
  const w = watchDescent(ctx, d), tools = obj(d.tools) ?? {};
  return { level: num(d.level, w.level), start: w.start, pit: arr(d.dropped).length > w.dropped, weld: w.weld0 - num(tools.weld), fusee: w.fusee0 - num(tools.fusee),
    mended: w.mendBase + arr(obj(d.visit)?.mended).length, cond: num(d.condition, 1), faces: num(d.facesWon) };
  void s;
}
function pollYard(ctx: Ctx): void {
  const s = slice(ctx), bouts = obj(ctx.state.places.lines)?.bouts;
  if (typeof bouts !== "number") return;
  if (s.watch.bouts !== undefined && bouts > s.watch.bouts) observe(ctx, { k: "trial" });
  s.watch.bouts = bouts;
}
function pollSidings(ctx: Ctx): void {
  const s = slice(ctx), orders = arr(obj(ctx.state.places.town)?.orders);
  let n = 0;
  for (const o of orders) for (const v of Object.values(obj(obj(obj(o)?.loaders)?.you) ?? {})) n += num(v);
  if (s.watch.loaded !== undefined && n > s.watch.loaded) observe(ctx, { k: "loaded", crates: n - s.watch.loaded });
  s.watch.loaded = n;
}
/** Bring the examiner up to date with what the places hold. Cheap and idempotent: the shell calls it at every draw through the badge. */
export function poll(ctx: Ctx): void {
  try { pollDeep(ctx); pollYard(ctx); pollSidings(ctx); liveFlag(ctx); } catch (e) { console.error("systems/progress poll failed", e); }
}

// ---------------------------------------------------------------------------------------------------------------------
// The bus

export function subscribe(ctx: Ctx): void {
  const st = ctx.state;
  const you = (p: any): boolean => p?.who === "you";
  const deed = (who: unknown, what: string): void => {
    // Only an understudy who looks in at this whistle does anything; a deed reported for one who does not is not theirs.
    if (typeof who !== "string" || who === "you" || !ctx.resident(who) || !ctx.present(who)) return;
    const s = slice(ctx), list = (s.deeds[who] ??= []);
    list.push(what);
    if (list.length > 24) list.splice(0, list.length - 24);
  };
  // The Deep.
  ctx.on(EV.official, (p) => { if (you(p)) { const b = below(ctx); observe(ctx, { k: "official", ...b, level: num(p?.level, num(b.level)) } as Feat); } else deed(p?.who, "official"); });
  ctx.on(EV.strayCleared, (p) => { if (you(p)) observe(ctx, { k: "stray", name: String(p?.name ?? "") }); else deed(p?.who, "stray"); });
  ctx.on(EV.mainThrown, (p) => { if (you(p)) observe(ctx, { k: "main", main: String(p?.main ?? "") }); else deed(p?.who, "main"); });
  ctx.on(EV.oldHand, (p) => {
    if (!you(p)) { deed(p?.who, "job"); return; }
    const d = obj(obj(st.places.deep)?.descent);
    if (d && typeof d.id === "number") watchDescent(ctx, d).jobs += 1;
  });
  ctx.on(EV.inset, (p) => { if (you(p)) poll(ctx); else deed(p?.who, `below:${num(p?.level, 1)}`); });
  // The Offices.
  ctx.on(EV.visit, (p) => {
    if (!you(p)) { deed(p?.who, "visit"); return; }
    const db = obj(obj(st.places.offices)?.debrief);
    observe(ctx, { k: "visit", dept: String(p?.dept ?? ""), pay: num(p?.pay), charge: num(p?.charge), shownOut: !!p?.shownOut, boxes: num(db?.boxesLeft),
      tube: arr(db?.items).filter((x) => obj(x)?.via === "tube").length, strongroom: db?.strongroom === true, tape: num(db?.tape) });
  });
  ctx.on(EV.strongroom, (p) => { if (!you(p)) deed(p?.who, "visit"); });
  // Trade.
  ctx.on(EV.runSold, (p) => {
    if (!you(p)) { deed(p?.who, "run"); return; }
    const s = slice(ctx), crates = num(p?.crates), road = String(p?.road ?? "");
    if (s.watch.roadsAt !== stamp(st)) { s.watch.roadsAt = stamp(st); s.watch.roads = []; }
    if (crates >= 15 && s.at === stamp(st) && !s.watch.roads.includes(road)) s.watch.roads.push(road);
    observe(ctx, { k: "run", good: String(p?.good ?? ""), crates, credits: num(p?.credits), road, roads: s.watch.roads.length });
  });
  ctx.on(EV.wantFilled, (p) => { if (!you(p)) deed(p?.who, "want"); });
  // The town.
  ctx.on(EV.placed, (p) => { if (you(p)) observe(ctx, { k: "placed", crates: num(p?.crates), scheme: String(p?.schemeId ?? "") }); else deed(p?.who, "placed"); });
  ctx.on(EV.train, (p) => { poll(ctx); observe(ctx, { k: "train", full: !!p?.full, top: p?.top === "you" }); if (p?.full) deed(p?.top, "train"); });
  // The yard.
  ctx.on(EV.hearing, (p) => {
    const s = slice(ctx), lineId = String(p?.lineId ?? ""), line = st.lines.find((l) => l.id === lineId);
    const cls = CLASSES.indexOf(String(p?.classLetter ?? ""));
    s.watch.cls[lineId] = cls;
    const claimant = String(p?.who ?? ""), mineHeld = line?.holder === st.player.crewId;
    const claimantMine = claimant === "you" || ctx.resident(claimant)?.crewId === st.player.crewId;
    if (p?.winnerWho === "you" || mineHeld || claimant === "you") {
      poll(ctx);
      observe(ctx, { k: "hearing", won: p?.winnerWho === "you", defence: mineHeld && !claimantMine, cls, line: lineId, shed: !!obj(st.places.lines)?.shed, filed: claimant === "you" });
    }
    deed(p?.winnerWho, "hearing");
  });
  ctx.on(EV.lineTaken, (p) => {
    if (p?.crewId !== st.player.crewId) return;
    observe(ctx, { k: "taken", line: String(p?.lineId ?? ""), mine: p?.who === "you", cls: slice(ctx).watch.cls[String(p?.lineId ?? "")] ?? -1 });
  });
  // The Tote.
  ctx.on(EV.totePlaced, (p) => { if (you(p)) observe(ctx, { k: "slip", stake: num(p?.stake) }); });
  ctx.on(EV.bet, (p) => { if (you(p)) observe(ctx, { k: "bet", stake: num(p?.stake), returned: num(p?.returned) }); else if (num(p?.returned) > num(p?.stake)) deed(p?.who, "bet"); });
  // The Audit: tickets stand, tape readers are reissued empty.
  ctx.on(EV.audit, () => atAudit(ctx));
  // A plate, a pattern or an entry asked for from another screen (the neighbour's card).
  ctx.on(GIVE_EV, (p) => onGive(ctx, p));
  // Every system has had its whistle: from now until the next one, a deed is done by hand.
  ctx.on(EV.whistle, () => { slice(ctx).at = stamp(ctx.state); });
}

function atAudit(ctx: Ctx): void {
  const s = slice(ctx), st = ctx.state;
  if (s.watch.deep) s.watch.deep = null;
  const had = s.readers.length;
  s.readers = []; s.trialled = {}; s.stand = null; s.asks = []; s.deeds = {}; s.watch.cls = {}; s.watch.roads = [];
  const n = st.player.tickets.length;
  ctx.notice(`The ticket office at the Audit: ${many(n, "ticket")} of ${st.player.name}'s stand. The three tape readers are reissued empty${had ? `, and ${many(had, "standing order")} came off them` : ""}.`,
    { cause: "The Company", place: ID });
}

// ---------------------------------------------------------------------------------------------------------------------
// Neighbours: who holds what, standing by, sitting beside

export function resBook(ctx: Ctx, who: string): ResBook { const s = slice(ctx); return (s.res[who] ??= { held: [], toward: null }); }
/** Residents who hold a ticket, crew-mates first. */
export function holders(ctx: Ctx, id: string): Resident[] {
  const s = slice(ctx), st = ctx.state;
  return st.residents.filter((r) => !r.isPlayer && s.res[r.id]?.held.includes(id)).sort((a, b) => Number(b.crewId === st.player.crewId) - Number(a.crewId === st.player.crewId));
}
export function canAsk(ctx: Ctx, id: string): { ok: boolean; why: string; who?: Resident } {
  const st = ctx.state, s = slice(ctx), t = ticket(id);
  if (!t) return { ok: false, why: "No such ticket." };
  if (holds(st, id) && carried(s, t.trade)) return { ok: false, why: "It is on your own book." };
  const hs = holders(ctx, id);
  if (!hs.length) return { ok: false, why: "Nobody in the town holds it yet." };
  const why = busy(st);
  if (why) return { ok: false, why };
  const by = standing(ctx);
  if (by) return { ok: false, why: `${nameOf(ctx, by.who)} stands by you this shift already. One neighbour a shift.` };
  const free = hs.find((r) => s.stoodWeek[r.id] !== weekKey(ctx));
  if (!free) return { ok: false, why: `${hs.map((r) => r.name).join(" and ")} ${hs.length === 1 ? "has" : "have"} stood by once this week already.` };
  return { ok: true, why: "", who: free };
}
/**
 * Ask a neighbour who holds a ticket to stand by for the shift. Until the next whistle its privilege is in force for you
 * as if it were on your book. Where the town has a school and you are entered for that ticket's practical, they sit
 * beside it. One neighbour a shift; each neighbour once a week. It costs nothing and pays them nothing.
 */
export function askStandBy(ctx: Ctx, id: string): string | null {
  const st = ctx.state, s = slice(ctx), can = canAsk(ctx, id), t = ticket(id);
  if (!can.ok || !can.who || !t) return can.why;
  s.stand = { who: can.who.id, ticket: id, era: st.clock.era, shift: st.clock.shift };
  s.stoodWeek[can.who.id] = weekKey(ctx);
  // Under the school's rule the holder may also sit beside the practical: a die leaned by how they stand toward you.
  const could = easedFor(ctx, t);
  if (could && ctx.rng("progress.beside")() >= ctx.lean(US_P_SIT, can.who.id, "you")) s.stand.beside = false;
  const sits = could && s.stand.beside !== false && entered(s, id) >= 0;
  const declined = could && s.stand.beside === false;
  ctx.notice(`${can.who.name} stands by ${st.player.name} until the whistle as ${short(t)}${sits ? `, and sits beside the practical: ${t.practical.eased}` : declined ? `, and does not sit beside the practical this shift` : ""}.`, { cause: can.who.name, place: ID });
  ctx.did(can.who.id, "you", 1, sits ? `sat beside your practical for ${short(t)}` : `stood by you as ${short(t)}`);
  sync(ctx);
  return null;
}
/** Sit beside a neighbour's practical (the school): they pass it at once. Once a week for each teacher. */
export function sitBeside(ctx: Ctx, who: string): string | null {
  const st = ctx.state, s = slice(ctx), ask = s.asks.find((a) => a.who === who && a.era === st.clock.era), t = ask && ticket(ask.ticket);
  if (!ask || !t) return "They have not asked.";
  if (!schoolOpen(st)) return "The town has no school. A holder sits beside a practical only under its rule.";
  if (!holds(st, t.id)) return `You do not hold ${short(t)}.`;
  if (s.taughtWeek === weekKey(ctx)) return "You have sat beside a practical once this week. The school allows each teacher one.";
  s.taughtWeek = weekKey(ctx);
  s.asks = s.asks.filter((a) => a !== ask);
  s.taught.push({ who, ticket: t.id, shift: st.clock.shift, era: st.clock.era });
  if (s.taught.length > 30) s.taught.splice(0, s.taught.length - 30);
  ctx.did("you", who, 1, `sat beside your practical for ${short(t)}`);
  strike(ctx, who, t, { beside: st.player.name });
  ctx.enter("Sat beside a neighbour's practical", st.player.name, { place: ID });
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Simulated residents: tickets by habit

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const TRACKS: Record<Resident["habit"], string[]> = {
  delver: ["op", "op2", "foreman.deep"],
  clerk: ["lampman", "foreman.town"],
  hauler: ["signalman", "foreman.town"],
  keeper: ["foreman.bench", "fitter"],
  builder: ["foreman.town", "shotfirer"],
  punter: ["foreman.town", "lampman"],
};
/** The ladders a resident works, by habit, as lists of ticket ids in order. */
export function tracksOf(st: WorldState, r: Resident): string[][] {
  const h = hash(`${st.seed}:${r.id}:trade`);
  return (TRACKS[r.habit] ?? []).map((key) => {
    const tr = key === "op" ? OPERATOR[h % 4]! : key === "op2" ? OPERATOR[(h + 1 + ((h >>> 4) % 3)) % 4]! : key;
    if (tr.startsWith("foreman.")) return TICKETS.filter((t) => t.trade === "foreman" && t.branch === tr.slice(8) && !t.given).map((t) => t.id);
    const lad = ladder(tr as TradeId), forks = lad.filter((t) => t.fork);
    return [...lad.filter((t) => !t.fork).map((t) => t.id), ...(forks.length ? [forks[(h >>> 8) % forks.length]!.id] : [])];
  });
}
function nextToward(st: WorldState, r: Resident, rb: ResBook): string | null {
  let best: { id: string; n: number } | null = null;
  for (const track of tracksOf(st, r)) {
    const next = track.find((id) => !rb.held.includes(id));
    if (!next) continue;
    const n = track.filter((id) => rb.held.includes(id)).length;
    if (!best || n < best.n) best = { id: next, n };
  }
  return best?.id ?? null;
}
/** Chance a simulated resident passes on one qualifying deed, by rung. A keen delver takes about three tickets an era. */
/**
 * Chance an understudy passes, by rung, at a whistle it looks in having done a deed the practical reads (times the
 * deed's weight). Sized to the measured pace with every resident present at every whistle (19 to 24 tickets by week 4
 * in a town of 24), now that only a present understudy is judged and it must be entered first.
 */
export const SIM_PASS = [0, 0.5, 0.34, 0.22, 0.15];
const SIM_PASS_MAX = 0.8;
/**
 * The weight of sitting a practical a neighbour paid for: the understudy goes to sit it, so that the first rung passes
 * at the cap (8 in 10 a sitting) and the second about two in three. A guess; the verdict saw mara stamp an entry and never sit.
 */
export const SIT_WEIGHT = 2;
const DEED_WEIGHT: Record<string, number> = { below: 1, visit: 0.8, run: 0.22, want: 0.5, placed: 0.3, hearing: 2.5, bet: 0.6, official: 6, stray: 6, main: 6, job: 3, train: 4 };
/**
 * What an understudy brings up, by deed, into its own purse of brass and tape: brass from below (more from deeper), tape
 * from the Offices, and a little tape from the gangs on the working floors. A guess, sized so that a delver who goes
 * below on most days can pay a first fee in its first week, as a person can.
 */
export const US_BRASS_BELOW = (level: number): number => 1 + Math.floor(level / 3);
export const US_TAPE: Record<string, number> = { visit: 1.5, run: 0.4, want: 0.4, hearing: 0.75, placed: 0.25, bet: 0.25, train: 0.75 };

function earn(rb: ResBook, deed: string): void {
  const [kind, lv] = deed.split(":");
  if (kind === "below") rb.brass = (rb.brass ?? 0) + US_BRASS_BELOW(Number(lv) || 1);
  else if (kind === "official" || kind === "stray" || kind === "main" || kind === "job") rb.brass = (rb.brass ?? 0) + 2;
  else if (US_TAPE[kind!]) rb.tape = (rb.tape ?? 0) + US_TAPE[kind!]!;
}
const affords = (have: { brass: number; tape: number }, fee: TicketDef["fee"], keep = 0): boolean =>
  have.brass >= (fee.brass ?? 0) + keep && have.tape >= (fee.tape ?? 0);
export function purseOf(ctx: Ctx, who: string): { brass: number; tape: number } {
  if (who === "you") return { brass: ctx.state.player.brass, tape: ctx.state.player.punchTape };
  const rb = resBook(ctx, who);
  return { brass: Math.floor(rb.brass ?? 0), tape: Math.floor(rb.tape ?? 0) };
}
function pay(ctx: Ctx, who: string, fee: { brass?: number; tape?: number }): void {
  if (who === "you") { ctx.state.player.brass -= fee.brass ?? 0; ctx.state.player.punchTape -= fee.tape ?? 0; return; }
  const rb = resBook(ctx, who);
  rb.brass = (rb.brass ?? 0) - (fee.brass ?? 0);
  rb.tape = (rb.tape ?? 0) - (fee.tape ?? 0);
}

/**
 * The understudies' tickets. Only one who looks in at this whistle acts, and then as a person would: it enters for the
 * practical it works toward, paying the fee from what it has brought up, unless a neighbour has entered it; and the
 * examiner judges the deeds it did while present. Deeds wait while it is away.
 */
function simResidents(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), rnd = ctx.rng("progress.sim");
  // Who was below this whistle, and how deep, from the Deep's own list.
  for (const b of arr(obj(st.places.deep)?.belowNow)) {
    const o = obj(b), who = o?.who;
    if (typeof who === "string" && ctx.resident(who) && ctx.present(who)) (s.deeds[who] ??= []).push(`below:${num(o?.level, 1)}`);
  }
  for (const r of st.residents) {
    if (r.isPlayer || !ctx.present(r.id)) continue;
    const rb = (s.res[r.id] ??= { held: [], toward: null }), deeds = s.deeds[r.id] ?? [];
    for (const d of deeds) earn(rb, d);
    if (rb.entry && rb.held.includes(rb.entry.ticket)) rb.entry = null;
    if (rb.entry) rb.toward = rb.entry.ticket;
    else if (!rb.toward || rb.held.includes(rb.toward)) rb.toward = nextToward(st, r, rb);
    const t = rb.toward ? ticket(rb.toward) : undefined;
    if (t && !rb.entry) {
      const prev = before(t);
      if ((!prev || rb.held.includes(prev.id)) && affords(purseOf(ctx, r.id), t.fee)) {
        pay(ctx, r.id, t.fee);
        rb.entry = { ticket: t.id, by: r.id, era: st.clock.era, shift: st.clock.shift };
      }
    }
    // A neighbour paid the fee: the understudy goes and sits the practical at the first whistle it looks in, and again at
    // each one after until it passes (the examiner still passes it once a week at most), whatever else it did.
    const gift = !!t && rb.entry?.ticket === t.id && rb.entry.by !== r.id;
    if (!t || rb.entry?.ticket !== t.id || (!deeds.length && !gift) || rb.wk === weekKey(ctx)) { delete s.deeds[r.id]; continue; }
    let weight = gift ? SIT_WEIGHT : 0;
    for (const d of deeds) {
      const [kind, lv] = d.split(":");
      if (!t.sim.deeds.includes(kind!)) continue;
      if (kind === "below" && Number(lv) < (t.sim.level ?? 1)) continue;
      weight = Math.max(weight, DEED_WEIGHT[kind!] ?? 1);
    }
    if (weight > 0 && rnd() < Math.min(SIM_PASS_MAX, SIM_PASS[t.rung]! * weight)) strike(ctx, r.id, t);
    else if (gift) {
      const e = rb.entry!;
      e.sat = (e.sat ?? 0) + 1;
      ctx.notice(`${r.name} sat the practical for ${short(t)} at ${t.practical.where} and did not pass. ${nameOf(ctx, e.by)} paid the entry; it stands, and ${r.name} sits again at the next whistle in.`,
        { cause: r.name, place: ID, kind: "report" });
    }
    delete s.deeds[r.id];
  }
}
/**
 * Chance an understudy working toward a ticket the person holds asks them to sit beside its practical, and chance a
 * holder the person asks to stand by also sits beside theirs. Both are leaned by regard and manner (ctx.lean). Guesses.
 */
export const US_P_ASK = 0.5, US_P_SIT = 0.7;
/**
 * Monday, with a school in the town: a neighbour working toward a ticket the player holds may ask them to sit beside,
 * one a week. Each in turn, in a drawn order, asks on a die leaned by how it stands toward the person.
 */
function postAsks(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  s.asks = s.asks.filter((a) => a.era === st.clock.era && a.until > st.clock.shift && !s.res[a.who]?.held.includes(a.ticket));
  if (!schoolOpen(st) || ctx.day() !== 0 || ctx.whistle() !== 0 || s.asks.length) return;
  const rnd = ctx.rng("progress.asks");
  const want = st.residents.filter((r) => !r.isPlayer && ctx.present(r.id) && s.res[r.id]?.toward && holds(st, s.res[r.id]!.toward!) && (ticket(s.res[r.id]!.toward!)?.rung ?? 9) <= 2)
    .map((r) => ({ r, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.r);
  const r = want.find((x) => rnd() < ctx.lean(US_P_ASK, x.id, "you"));
  if (!r) return;
  const t = ticket(s.res[r.id]!.toward!)!;
  s.asks.push({ who: r.id, ticket: t.id, era: st.clock.era, until: st.clock.shift + SHIFTS_PER_WEEK });
  ctx.notice(`${r.name} sits the practical for ${short(t)} this week and asks ${st.player.name}, who holds it, to sit beside. The school allows it once a week.`, { cause: r.name, place: ID, kind: "board" });
}

// ---------------------------------------------------------------------------------------------------------------------
// What you bring up from below you may spend on the town or on a neighbour, never against one (neighbours.md).
//
//  - A plate: 2 brass, one a week, cast for a named deed in the log that another resident did, fixed on their
//    mantelpiece with both names and the deed. Never for the same crew-mate twice in an era.
//  - A pattern: 1 tape, a copy of your machine's build and rule card as they stand, for one named resident. They may
//    read it and fight it in trials at their bench. It is never fielded.
//  - An entry: the brass fee for another resident's first or second practical in a trade, one a week. The ticket
//    records who entered them.
//
// Any resident may give these, the person by a press and an understudy only while it looks in, under the same limits.
// Another system may ask for one on the person's behalf with the event GIVE_EV (see onGive below).

export const PLATE_BRASS = 2;
export const PATTERN_TAPE = 1;
/** An entry pays the fee for a trade's first or second practical: the brass rungs. */
export const ENTRY_RUNGS = 2;
/** Gifts kept in the log, plates kept on mantelpieces, patterns one resident holds. */
const GIFT_LOG = 80, PLATE_LOG = 160, PATTERNS_HELD = 6;
/** An understudy keeps this much brass back for its own fees before it gives any away. */
export const US_KEEP_BRASS = 2;
/** Chance a present understudy with the means gives each kind at a whistle. Guesses, sized to a few a week in a town of 24. */
export const US_P_PLATE = 0.05, US_P_ENTRY = 0.05, US_P_PATTERN = 0.015;
/** Events: another system asks for a gift on the person's behalf, and hears how it went. */
export const GIVE_EV = "progress.give";
export const GIVEN_EV = "progress.given";

const crewOf = (ctx: Ctx, who: string): string | undefined => (who === "you" ? ctx.state.player.crewId : ctx.resident(who)?.crewId);
export const crewMates = (ctx: Ctx, a: string, b: string): boolean => { const x = crewOf(ctx, a); return !!x && x === crewOf(ctx, b); };
const isResident = (ctx: Ctx, who: string): boolean => who === "you" || !!ctx.resident(who);
const hashKey = (s: string): string => hash(s).toString(36);

/** A deed in the log: a notice this era whose cause names one resident. `hooter`: it sounded on the hooter. */
export interface Deed { key: string; text: string; shift: number; who: string; hooter: boolean }
/** A notice that names a resident's machine or hand without naming them as its cause: "fought by ox's TIN OPENER". */
function mentions(ctx: Ctx, text: string, who: string): boolean {
  const name = nameOf(ctx, who);
  if (!name) return false;
  const n = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w])${n}'s\\b|\\bby ${n}\\b`, who === "you" ? "" : "i").test(text);
}
/** Who a notice's cause names, as a resident id, or null. "mara", "mara of Branch 07", "mara, Branch 07" all name mara. */
function causeWho(ctx: Ctx, cause: string | undefined): string | null {
  const raw = (cause ?? "").trim();
  if (!raw) return null;
  const st = ctx.state, first = raw.split(/[\s,]+/)[0] ?? "";
  if (raw === st.player.name || first === st.player.name) return "you";
  const low = first.toLowerCase();
  const r = st.residents.find((x) => !x.isPlayer && (x.id === raw || x.name.toLowerCase() === raw.toLowerCase() || x.name.toLowerCase() === low));
  return r ? r.id : null;
}
/** The deeds in this era's log, newest first, optionally of one resident and since a shift. Gifts and stamps are not deeds. */
/**
 * fix5 (play5: an understudy cast a brass plate for "entered at Line 17-B"): a notice that says what is booked or asked
 * (a machine entered for a hearing, a box struck off for it, a claim filed and not yet heard, a hearing re-timed, an ask)
 * sounds on the hooter but is not a deed done, and no plate is cast for it. Nor is a bet at the Tote, won or lost
 * (fixer3): the list is `deedNotice` in core/keys, which the stamps read too.
 */
export function deeds(ctx: Ctx, opts: { who?: string; since?: number; limit?: number } = {}): Deed[] {
  const st = ctx.state, out: Deed[] = [];
  let prev = Infinity;
  for (let i = st.notices.length - 1; i >= 0 && out.length < (opts.limit ?? 8); i--) {
    const n = st.notices[i]!;
    if (n.shift > prev) break; // an earlier era
    prev = n.shift;
    if (opts.since !== undefined && n.shift < opts.since) break;
    if (n.place === "goals" || (n.place === ID && !/passed the practical|TICKET STRUCK/.test(n.text))) continue;
    if (!deedNotice(n.place, n.text)) continue;
    let who = causeWho(ctx, n.cause);
    // A deed done for someone with their machine is theirs too: the line won by a mate's machine on your claim.
    if (opts.who && who !== opts.who && mentions(ctx, n.text, opts.who)) who = opts.who;
    if (!who || (opts.who && who !== opts.who)) continue;
    const key = `${st.clock.era}.${n.shift}.${hashKey(n.text)}`;
    if (out.some((d) => d.key === key)) continue;
    out.push({ key, text: n.text.length > 140 ? `${n.text.slice(0, 137)}...` : n.text, shift: n.shift, who, hooter: n.kind === "hooter" });
  }
  return out;
}
function record(ctx: Ctx, g: Omit<Gift, "id" | "era" | "shift">): Gift {
  const st = ctx.state, s = slice(ctx);
  const gift: Gift = { id: `${g.kind}-${st.clock.era}-${st.clock.shift}-${g.from}-${g.to}`, era: st.clock.era, shift: st.clock.shift, ...g };
  s.gifts.push(gift);
  if (s.gifts.length > GIFT_LOG) s.gifts.splice(0, s.gifts.length - GIFT_LOG);
  if (g.to === "you") { s.news.push(gift.id); if (s.news.length > 6) s.news.splice(0, s.news.length - 6); }
  ctx.emit(GIVEN_EV, { ok: true, ...gift });
  return gift;
}

// ---- A plate

/** Why `from` may not cast a plate for `to` now (for that deed, when one is named), or null. */
export function canPlate(ctx: Ctx, from: string, to: string, deedKey?: string): string | null {
  const st = ctx.state, s = slice(ctx);
  if (!isResident(ctx, from) || !isResident(ctx, to)) return "No such resident.";
  if (from === to) return "A brass plate is cast for another resident's deed.";
  if (from === "you") { const why = busy(st); if (why) return why; }
  if (s.lastWeek[`plate:${from}`] === weekKey(ctx)) return "A brass plate has been cast this week. One a week.";
  if (crewMates(ctx, from, to) && s.plateEra[`${from}>${to}`] === st.clock.era) return `${nameOf(ctx, to)} is a crew-mate and has had a plate from ${from === "you" ? "you" : nameOf(ctx, from)} this era. Once an era.`;
  if (purseOf(ctx, from).brass < PLATE_BRASS) return `A brass plate costs ${PLATE_BRASS} brass. ${from === "you" ? "You hold" : `${nameOf(ctx, from)} holds`} ${purseOf(ctx, from).brass}.`;
  // An understudy casts one an era, and only for a deed that sounded on the hooter (keeper three, ruling R2): a person
  // would pick the deed, and the hooter is the nearest a rule comes to what a person would pick.
  if (from !== "you" && s.plateEra[`us:${from}`] === st.clock.era) return `${nameOf(ctx, from)} has cast a brass plate this era.`;
  const deed = deedKey !== undefined ? deeds(ctx, { who: to, limit: 60 }).find((d) => d.key === deedKey) : undefined;
  if (deedKey !== undefined && !deed) return "That deed is not in this era's log.";
  if (from !== "you" && deed && !deed.hooter) return "Only a deed that sounded on the hooter.";
  if (deedKey === undefined && !deeds(ctx, { who: to, limit: 1 }).length) return `Nothing of ${nameOf(ctx, to)}'s is in this era's log yet.`;
  return null;
}
/** Cast a plate. The brass goes to the pattern shop; the plate goes on the mantelpiece of the resident who did the deed. */
export function castPlate(ctx: Ctx, from: string, to: string, deedKey: string): string | null {
  const why = canPlate(ctx, from, to, deedKey);
  if (why) return why;
  const st = ctx.state, s = slice(ctx), deed = deeds(ctx, { who: to, limit: 60 }).find((d) => d.key === deedKey)!;
  pay(ctx, from, { brass: PLATE_BRASS });
  s.lastWeek[`plate:${from}`] = weekKey(ctx);
  if (crewMates(ctx, from, to)) s.plateEra[`${from}>${to}`] = st.clock.era;
  if (from !== "you") s.plateEra[`us:${from}`] = st.clock.era;
  const plate: Plate = { id: `plate-${st.clock.era}-${st.clock.shift}-${from}-${to}`, from, to, deed: deed.text, deedKey, era: st.clock.era, shift: st.clock.shift };
  s.plates.push(plate);
  if (s.plates.length > PLATE_LOG) s.plates.splice(0, s.plates.length - PLATE_LOG);
  const fn = nameOf(ctx, from), tn = nameOf(ctx, to), when = ctx.when(deed.shift).replace(/^Era \d+, /, "");
  if (to === "you") {
    // On the person's mantelpiece as an article. It is kept: the Offices hatch does not buy a kept article.
    st.player.articles.push({ id: plate.id, name: "A brass plate", worth: 0, from: ID, kept: st.clock.era,
      docket: `A brass plate, cast by ${fn} for ${tn}, ${ctx.when()}. For the deed of ${when}: ${deed.text}` });
  }
  record(ctx, { kind: "plate", from, to, deed: deed.text, text: `${fn} cast a brass plate for ${tn}, for the deed of ${when}.` });
  ctx.did(from, to, 2, `cast you a brass plate for the deed of ${when}`);
  ctx.notice(`${fn} cast a brass plate for ${tn}, for the deed of ${when}: ${deed.text.length > 90 ? `${deed.text.slice(0, 87)}...` : deed.text} It is fixed on ${tn === "you" ? "your" : `${tn}'s`} mantelpiece with both names.`,
    { cause: fn, place: ID, kind: to === "you" ? "hooter" : "board" });
  return null;
}
/**
 * What the plate form offers `from` for `to`: the deeds to cast for, or nothing and why not. Once a plate is cast this
 * week the list is gone and the form says which plate it was (the verdict's fault: the list stayed up after casting).
 */
export function plateChoices(ctx: Ctx, from: string, to: string): { deeds: Deed[]; why: string | null; cast: Plate | null } {
  const s = slice(ctx);
  const why = canPlate(ctx, from, to);
  if (s.lastWeek[`plate:${from}`] === weekKey(ctx)) {
    const cast = [...s.plates].reverse().find((p) => p.from === from) ?? null;
    return { deeds: [], why: `${cast ? `A brass plate was cast this week, for ${nameOf(ctx, cast.to)}. ` : ""}One a week: the next may be cast from Monday 06.00.`, cast };
  }
  if (why) return { deeds: [], why, cast: null };
  return { deeds: deeds(ctx, { who: to, limit: 6 }).filter((d) => from === "you" || d.hooter), why: null, cast: null };
}
/** The plates on a resident's mantelpiece, newest first. */
export function mantelpiece(ctx: Ctx, who: string): Plate[] { return slice(ctx).plates.filter((p) => p.to === who).reverse(); }

// ---- A pattern

/** A resident's machine as a pattern would copy it: the person's bench machine, or an understudy's as the yard holds it. */
export function machineOfResident(ctx: Ctx, who: string): { name: string; kind: string; build?: unknown } | null {
  const st = ctx.state;
  if (who === "you") { const b = st.player.bot; return b ? { name: b.name, kind: b.kind, ...(b.build !== undefined ? { build: b.build } : {}) } : null; }
  const ln = obj(st.places.lines);
  // A machine of their own, if the yard holds one by resident; else their crew's keeper, if they are the one who keeps it.
  const own = obj(obj(ln?.machines)?.[who]);
  if (own && typeof own.kind === "string") return { name: String(own.name ?? "STOCK NO. 1"), kind: own.kind, ...(own.build !== undefined ? { build: own.build } : {}) };
  const r = ctx.resident(who), crew = r && ctx.crew(r.crewId);
  const keeperId = crew?.members.find((id) => ctx.resident(id)?.habit === "keeper") ?? crew?.members.find((id) => id !== "you");
  const k = r && keeperId === who ? obj(obj(ln?.keepers)?.[r.crewId]) : undefined;
  return k && typeof k.kind === "string" ? { name: String(k.name ?? "STOCK NO. 1"), kind: k.kind, ...(k.build !== undefined ? { build: k.build } : {}) } : null;
}
function fighterOf(ctx: Ctx, m: { name: string; kind: string; build?: unknown }, id: string, owner: string): import("../../engine/api").Fighter {
  const kind = (ctx.engine.kinds as string[]).includes(m.kind) ? m.kind : "saw";
  const f = ctx.engine.stock(kind as never, { id, name: m.name, owner });
  if (m.build !== undefined && m.build !== null) f.build = JSON.parse(JSON.stringify(m.build));
  return f;
}
export function canPattern(ctx: Ctx, from: string, to: string): string | null {
  if (!isResident(ctx, from) || !isResident(ctx, to)) return "No such resident.";
  if (from === to) return "A pattern is cut for another resident.";
  if (from === "you") { const why = busy(ctx.state); if (why) return why; }
  if (!machineOfResident(ctx, from)) return "There is no machine on the bench to copy.";
  if (purseOf(ctx, from).tape < PATTERN_TAPE) return `A pattern costs ${PATTERN_TAPE} tape. ${from === "you" ? "You hold" : `${nameOf(ctx, from)} holds`} ${purseOf(ctx, from).tape}.`;
  return null;
}
/** Cut a pattern of `from`'s machine as it stands, for `to`. A later pattern from the same giver replaces the earlier. */
export function givePattern(ctx: Ctx, from: string, to: string): string | null {
  const why = canPattern(ctx, from, to);
  if (why) return why;
  const st = ctx.state, s = slice(ctx), m = machineOfResident(ctx, from)!;
  pay(ctx, from, { tape: PATTERN_TAPE });
  s.lastWeek[`pattern:${from}`] = weekKey(ctx);
  const copy = { name: m.name, kind: m.kind, ...(m.build !== undefined ? { build: JSON.parse(JSON.stringify(m.build)) } : {}) };
  let card: string[] = [];
  try { card = ctx.engine.describe(fighterOf(ctx, copy, "pattern", from)).lines; } catch { card = [`${m.name}, a ${m.kind}.`]; }
  const p: Pattern = { id: `pattern-${st.clock.era}-${st.clock.shift}-${from}-${to}`, from, to, era: st.clock.era, shift: st.clock.shift, machine: copy, card, trials: 0 };
  const list = (s.patterns[to] ??= []).filter((x) => x.from !== from);
  list.push(p);
  if (list.length > PATTERNS_HELD) list.splice(0, list.length - PATTERNS_HELD);
  s.patterns[to] = list;
  const fn = nameOf(ctx, from), tn = nameOf(ctx, to);
  record(ctx, { kind: "pattern", from, to, text: `${fn} cut a pattern of ${m.name} for ${tn}.` });
  ctx.did(from, to, 1, `cut you a pattern of ${m.name}`);
  ctx.notice(`${fn} cut a pattern of ${m.name} for ${tn}: its build and rule card as they stand. ${tn} may read it and fight it in trials at the bench, and may not field it.`,
    { cause: fn, place: ID, kind: to === "you" ? "hooter" : "report" });
  return null;
}
export function patternsHeld(ctx: Ctx, who: string): Pattern[] { return slice(ctx).patterns[who] ?? []; }
/** A trial at the bench against a pattern you hold: one bout, at the charge a bench bout costs. Nothing is posted. */
export function trialPattern(ctx: Ctx, patternId: string): { text: string } | string {
  const st = ctx.state, p = patternsHeld(ctx, "you").find((x) => x.id === patternId);
  if (!p) return "You hold no such pattern.";
  const why = busy(st);
  if (why) return why;
  if (!ctx.spendCharge(TRIAL_CHARGE, "a trial against a pattern")) return `A trial costs ${TRIAL_CHARGE} charge.`;
  const mine = fighterOf(ctx, machineOfResident(ctx, "you")!, "you-bench", "you");
  const theirs = fighterOf(ctx, p.machine, `pattern-${p.from}`, `pattern:${p.from}`);
  theirs.name = `${p.machine.name} (pattern)`;
  let mineLegal = true;
  try { mineLegal = ctx.engine.describe(mine).legal; } catch { /* the engine will fight it as it can */ }
  if (!mineLegal) delete mine.build;
  const res = ctx.engine.runFight([mine, theirs], ctx.seedFor(`progress.pattern.${p.id}.${p.trials}`));
  p.trials += 1;
  const won = res.winner === mine.id, left = Math.max(0, Math.min(1, res.condition?.[won ? mine.id : theirs.id] ?? 0));
  const text = `Trial at the bench: ${mine.name} ${won ? `beat ${nameOf(ctx, p.from)}'s pattern of ${p.machine.name} in ${mmss(res.seconds)} with ${pc(left)} left` : res.winner === null ? `drew with ${nameOf(ctx, p.from)}'s pattern of ${p.machine.name}` : `lost to ${nameOf(ctx, p.from)}'s pattern of ${p.machine.name} in ${mmss(res.seconds)}, which had ${pc(left)} left`}. ${TRIAL_CHARGE} charge.`;
  say(ctx, slice(ctx), text);
  return { text };
}

// ---- An entry

/** The practical an entry would pay for: a trade's first or second ticket, brass only, its prerequisite held. */
export function entryFor(ctx: Ctx, who: string): TicketDef | undefined {
  const st = ctx.state, s = slice(ctx);
  const ok = (t: TicketDef | undefined, held: string[]): t is TicketDef => !!t && OPERATOR.includes(t.trade) && t.rung <= ENTRY_RUNGS && !held.includes(t.id) && (!before(t) || held.includes(before(t)!.id));
  if (who === "you") {
    if (s.slots.some(Boolean)) return undefined;
    const held = st.player.tickets;
    const order = [...s.book, ...OPERATOR.filter((x) => !s.book.includes(x))];
    for (const tr of order) { const t = ladder(tr).find((x) => ok(x, held)); if (t) return t; }
    return undefined;
  }
  const r = ctx.resident(who);
  if (!r) return undefined;
  const rb = resBook(ctx, who);
  if (rb.entry) return undefined;
  const cand = [rb.toward, ...tracksOf(st, r).map((tr) => tr.find((id) => !rb.held.includes(id)) ?? null)];
  for (const id of cand) { const t = id ? ticket(id) : undefined; if (ok(t, rb.held)) return t; }
  return undefined;
}
export function canEntry(ctx: Ctx, from: string, to: string): string | null {
  const st = ctx.state, s = slice(ctx);
  if (!isResident(ctx, from) || !isResident(ctx, to)) return "No such resident.";
  if (from === to) return "An entry is paid for another resident.";
  if (from === "you") { const why = busy(st); if (why) return why; }
  if (s.lastWeek[`entry:${from}`] === weekKey(ctx)) return "An entry has been paid this week. One a week.";
  const t = entryFor(ctx, to);
  if (!t) return to === "you" ? "You are entered already, or hold every first and second ticket." : `${nameOf(ctx, to)} is entered already, or has no first or second practical to sit.`;
  if (purseOf(ctx, from).brass < (t.fee.brass ?? 0)) return `The fee for ${short(t)} is ${feeText(t.fee)}. ${from === "you" ? "You hold" : `${nameOf(ctx, from)} holds`} ${purseOf(ctx, from).brass} brass.`;
  return null;
}
/** Pay a neighbour's fee. They are entered for the practical, and the ticket, when struck, records who entered them. */
export function payEntry(ctx: Ctx, from: string, to: string): string | null {
  const why = canEntry(ctx, from, to);
  if (why) return why;
  const st = ctx.state, s = slice(ctx), t = entryFor(ctx, to)!;
  pay(ctx, from, t.fee);
  s.lastWeek[`entry:${from}`] = weekKey(ctx);
  const fn = nameOf(ctx, from), tn = nameOf(ctx, to);
  if (to === "you") {
    const i = s.slots.findIndex((e) => !e);
    s.slots[i] = { id: t.id, shift: st.clock.shift, era: st.clock.era, tries: 0, marks: {}, best: null, by: from };
    s.gotEntry = weekKey(ctx);
    say(ctx, s, `Entered for ${short(t)} by ${fn}, who paid the fee of ${feeText(t.fee)}. ${t.practical.task}`);
  } else {
    const rb = resBook(ctx, to);
    rb.entry = { ticket: t.id, by: from, era: st.clock.era, shift: st.clock.shift };
    rb.toward = t.id;
  }
  record(ctx, { kind: "entry", from, to, ticket: t.id, text: `${fn} entered ${tn} for ${short(t)}, paying ${feeText(t.fee)}.` });
  ctx.did(from, to, 2, `paid your entry for ${short(t)}`);
  ctx.notice(`${fn} paid ${feeText(t.fee)} and entered ${tn} for the practical for ${short(t)}. The ticket will record "entered by ${fn}".`,
    { cause: fn, place: ID, kind: to === "you" ? "hooter" : "report" });
  return null;
}

// ---- Asked for from another screen

/**
 * Another system (the neighbour's card) asks for a gift on the person's behalf:
 *   ctx.emit("progress.give", { from: "you", to: "<resident id>", kind: "plate" | "pattern" | "entry", deed?: "<deed key>" })
 * A plate with no deed named is cast for the newest deed of theirs in the log. The answer comes back at once as
 * "progress.given": { ok: true, ...Gift } or { ok: false, kind, from, to, why }.
 */
function onGive(ctx: Ctx, p: unknown): void {
  const o = obj(p);
  const from = String(o?.from ?? "you"), to = String(o?.to ?? ""), kind = String(o?.kind ?? "");
  if (from !== "you") return; // an understudy gives only at its own whistle
  let why: string | null;
  if (kind === "plate") {
    const key = typeof o?.deed === "string" ? o.deed : deeds(ctx, { who: to, limit: 1 })[0]?.key;
    why = key ? castPlate(ctx, from, to, key) : canPlate(ctx, from, to);
  } else if (kind === "pattern") why = givePattern(ctx, from, to);
  else if (kind === "entry") why = payEntry(ctx, from, to);
  else why = "No such gift.";
  if (why) ctx.emit(GIVEN_EV, { ok: false, kind, from, to, why });
  else ctx.save();
}

// ---- The understudies' gifts

/**
 * How much a giver leans toward a neighbour, as a weight for whom it gives to: 1, plus how it stands toward them
 * (ctx.regard: a crew-mate starts at 2, and it rises with what they have done for the giver), never below 1.
 */
export function leaning(ctx: Ctx, giver: string, to: string): number {
  return 1 + Math.max(0, ctx.regard(giver, to));
}
/** An understudy's choice of whom to give to among `xs`, weighted by leaning (exported for the check). */
export function giftTo<T>(ctx: Ctx, giver: string, rnd: () => number, xs: T[], who: (x: T) => string): T | undefined {
  return pickBy(rnd, xs, (x) => leaning(ctx, giver, who(x)));
}
function pickBy<T>(rnd: () => number, xs: T[], w: (x: T) => number): T | undefined {
  const total = xs.reduce((a, x) => a + w(x), 0);
  let r = rnd() * total;
  for (const x of xs) if ((r -= w(x)) < 0) return x;
  return xs[xs.length - 1];
}
/** Present understudies give as a person might: a plate for a deed this week, an entry for one short of a fee, now and then a pattern. */
function simGifts(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), rnd = ctx.rng("progress.gifts"), wk = weekKey(ctx);
  const weekStart = st.clock.shift - (st.clock.shift % SHIFTS_PER_WEEK);
  const others = (giver: string) => ["you", ...st.residents.filter((r) => !r.isPlayer).map((r) => r.id)].filter((id) => id !== giver && ctx.lampLit(id));
  for (const r of st.residents) {
    if (r.isPlayer || !ctx.present(r.id)) continue;
    const purse = purseOf(ctx, r.id);
    if (s.lastWeek[`plate:${r.id}`] !== wk && purse.brass >= PLATE_BRASS + US_KEEP_BRASS && rnd() < US_P_PLATE) {
      // Only a deed that sounded on the hooter, and one plate an era (canPlate holds both).
      const list = deeds(ctx, { since: weekStart, limit: 40 }).filter((d) => d.hooter && d.who !== r.id && ctx.lampLit(d.who) && !canPlate(ctx, r.id, d.who, d.key));
      const d = giftTo(ctx, r.id, rnd, list, (x) => x.who);
      if (d) castPlate(ctx, r.id, d.who, d.key);
    }
    if (s.lastWeek[`entry:${r.id}`] !== wk && rnd() < US_P_ENTRY) {
      const list = others(r.id).filter((id) => {
        const t = entryFor(ctx, id);
        if (!t || canEntry(ctx, r.id, id)) return false;
        if (purseOf(ctx, r.id).brass < (t.fee.brass ?? 0) + US_KEEP_BRASS) return false;
        // Paid for one who is short of the fee; the person at most once a week from the town.
        if (id === "you" && s.gotEntry === wk) return false;
        return !affords(purseOf(ctx, id), t.fee);
      });
      const to = giftTo(ctx, r.id, rnd, list, (id) => id);
      if (to) payEntry(ctx, r.id, to);
    }
    if (s.lastWeek[`pattern:${r.id}`] !== wk && rnd() < US_P_PATTERN && machineOfResident(ctx, r.id)) {
      const list = others(r.id).filter((id) => !canPattern(ctx, r.id, id) && !patternsHeld(ctx, id).some((p) => p.from === r.id && p.era === st.clock.era));
      const to = giftTo(ctx, r.id, rnd, list, (id) => id);
      if (to) givePattern(ctx, r.id, to);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Standing orders and the three tape readers

export function readersUsed(ctx: Ctx): number { return slice(ctx).readers.length; }
export function orders(): TicketDef[] { return TICKETS.filter((t) => !!t.order); }
export function canLoad(ctx: Ctx, id: string): { ok: boolean; why: string } {
  const st = ctx.state, s = slice(ctx), t = ticket(id);
  if (!t?.order) return { ok: false, why: "No such order." };
  if (!holds(st, id)) return { ok: false, why: `Wants ${short(t)}.` };
  if (s.readers.includes(id)) return { ok: false, why: "Loaded." };
  if (readersUsed(ctx) >= READERS) return { ok: false, why: `All ${READERS} tape readers are turning. Take an order off first.` };
  return { ok: true, why: "" };
}
export function loadOrder(ctx: Ctx, id: string): string | null {
  const can = canLoad(ctx, id), s = slice(ctx);
  if (!can.ok) return can.why;
  s.readers.push(id);
  sync(ctx);
  return null;
}
export function unloadOrder(ctx: Ctx, id: string): void {
  const s = slice(ctx);
  s.readers = s.readers.filter((x) => x !== id);
  sync(ctx);
}
export function setting(ctx: Ctx, id: string, name: string): string | number | undefined {
  const t = ticket(id), set = t?.order?.settings?.find((x) => x.name === name);
  return slice(ctx).settings[TICKET.setting(id, name)] ?? set?.options[0];
}
export function setSetting(ctx: Ctx, id: string, name: string, value: string | number): void {
  const t = ticket(id), set = t?.order?.settings?.find((x) => x.name === name);
  if (!set || !set.options.includes(value)) return;
  slice(ctx).settings[TICKET.setting(id, name)] = value;
  sync(ctx);
}
function orderSaid(ctx: Ctx, s: Slice, order: string, text: string): void {
  s.orderLog.push({ shift: ctx.state.clock.shift, era: ctx.state.clock.era, order, text });
  if (s.orderLog.length > 20) s.orderLog.splice(0, s.orderLog.length - 20);
}
const mmss = (sec: number): string => { const x = Math.round(sec); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`; };

/** Claims standing against a line the player's keeper holds, not yet heard. */
export function claimsAgainst(st: WorldState): WorldState["fixtures"] {
  return (st.fixtures ?? []).filter((f) => !f.result && f.shift > st.clock.shift && f.b?.owner === "you" && f.a?.owner !== "you");
}
/**
 * Trials (the Foreman's first bench ticket): one trial bout against each new claimant, at the charge it costs by hand.
 * The trial has its own seed, so it tells the resident what a bench bout would and not how the hearing will go.
 * Charge is spent only in person (visit.md), and a standing order rides only on a press of the person's at that whistle
 * (the coordinator's ruling), so this runs at a draw of the game once the person has pressed something at this whistle,
 * which the lamp records, and never at a whistle or on a mere visit to a screen. The shell draws the badge at every
 * draw; a headless script calls it itself.
 */
export function pressedNow(ctx: Ctx): boolean {
  const at = ctx.lastSeen("you");
  return !!at && at.era === ctx.state.clock.era && at.shift === ctx.state.clock.shift;
}
/** Claims against your lines that the Trials order has not yet run a bout against. */
export function trialsWaiting(ctx: Ctx): WorldState["fixtures"] {
  const st = ctx.state, s = slice(ctx), id = "foreman.bench.1";
  if (!s.readers.includes(id) || !holds(st, id)) return [];
  return claimsAgainst(st).filter((f) => s.trialled[f.id] === undefined);
}
export function visitTrials(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx), id = "foreman.bench.1";
  for (const k of Object.keys(s.trialled)) if (!st.fixtures.some((f) => f.id === k)) delete s.trialled[k];
  if (!s.readers.includes(id) || !holds(st, id) || !pressedNow(ctx)) return;
  let ran = 0;
  for (const fx of claimsAgainst(st)) {
    if (s.trialled[fx.id] !== undefined || ran >= 2) continue;
    if (!ctx.spendCharge(TRIAL_CHARGE, "a trial on standing order")) {
      orderSaid(ctx, s, id, `Held: a trial against ${fx.a.name} wants ${TRIAL_CHARGE} charge and the bank is short.`);
      break;
    }
    const res = ctx.engine.runFight([fx.a, fx.b], ctx.seedFor(`progress.trial.${fx.id}`));
    s.trialled[fx.id] = st.clock.shift; ran += 1;
    const won = res.winner === fx.b.id, left = Math.max(0, Math.min(1, res.condition?.[fx.b.id] ?? 0));
    const text = `Trial ahead of ${fx.title}, ${ctx.when(fx.shift).split(", ").slice(1).join(", ")}: ${fx.b.name} ${won ? `beat ${fx.a.name} in ${mmss(res.seconds)} with ${pc(left)} left` : res.winner === null ? `drew with ${fx.a.name}` : `lost to ${fx.a.name} in ${mmss(res.seconds)}`}. One bench bout for ${TRIAL_CHARGE} charge; the hearing is its own fight.`;
    orderSaid(ctx, s, id, text);
    ctx.notice(`Standing order, trials. ${text}`, { cause: st.player.name, place: ID });
    ctx.emit(EV.orderRan, { order: id, text, charge: TRIAL_CHARGE });
  }
}
function runOrders(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  s.readers = s.readers.filter((id) => holds(st, id) && !!ticket(id)?.order).slice(0, READERS);
}

// ---------------------------------------------------------------------------------------------------------------------
// The whistle, the docket, the badge

export function init(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  // Tickets issued with the letter of engagement (none since Same run was withdrawn; the rule stands for any that come).
  for (const t of TICKETS) if (t.given && !holds(st, t.id)) st.player.tickets.push(t.id);
  // A ticket the office no longer issues (Same run, Conditions) is taken off the book.
  st.player.tickets = st.player.tickets.filter((id) => !!ticket(id));
  // A book made up before this system kept one: carry the first three trades a ticket is held in.
  for (const tr of OPERATOR) if (heldIn(st, tr).length && !s.book.includes(tr) && s.book.length < BOOK_HOLDS && !s.passed[heldIn(st, tr)[0]!.id]) s.book.push(tr);
  s.at = stamp(st);
  subscribe(ctx);
  sync(ctx);
}
export function onWhistle(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  if (s.era !== st.clock.era) { s.era = st.clock.era; s.readers = []; s.trialled = {}; s.asks = []; }
  poll(ctx);
  if (s.stand && !(s.stand.era === st.clock.era && s.stand.shift === st.clock.shift)) s.stand = null;
  simResidents(ctx);
  simGifts(ctx);
  postAsks(ctx);
  runOrders(ctx);
  sync(ctx);
}
const firstSentence = (x: string): string => { const i = x.indexOf(". "); return i < 0 ? x : x.slice(0, i + 1); };
export function docket(ctx: Ctx): DocketLine[] {
  poll(ctx);
  const st = ctx.state, s = slice(ctx), out: DocketLine[] = [];
  const waiting = trialsWaiting(ctx).length;
  if (waiting) out.push({ span: "yours", text: `Trials on tape: ${many(waiting, "claim stands", "claims stand")} against your lines. A trial bout runs on the first thing you do in person`, pay: `What a bench bout says of the claimant, ${TRIAL_CHARGE} charge a trial`, charge: TRIAL_CHARGE, go: { place: ID, sub: "orders" } });
  for (const e of s.slots) {
    const t = e && ticket(e.id);
    if (!e || !t) continue;
    const met = e.best ? e.best.ok.filter(Boolean).length : 0;
    out.push({ span: "yours", text: `Entered for ${short(t)}${e.by ? ` by ${nameOf(ctx, e.by)}, who paid the fee` : ""}. ${t.practical.task}${e.best ? ` Nearest so far: ${met} of ${t.practical.conds.length} conditions.` : ""}`,
      pay: `The ticket, kept through the Audit. ${firstSentence(t.opens)}`, go: { place: ID, sub: t.trade }, mark: !!e.best && met === t.practical.conds.length - 1 });
  }
  for (const id of s.fresh.slice(0, 1)) {
    const t = ticket(id);
    if (t) out.push({ span: "yours", text: `Ticket struck: ${title(t)}`, pay: firstSentence(t.fitted ?? t.opens), go: { place: ID, sub: t.trade }, mark: true });
  }
  for (const id of s.news.slice(-1)) {
    const g = s.gifts.find((x) => x.id === id);
    if (g && g.kind !== "entry") out.push({ span: "yours", text: g.text, pay: g.kind === "plate" ? "On your mantelpiece. It is not sold." : "Read it, and fight it in trials at the bench. It cannot be fielded.", go: { place: ID, sub: "given" }, mark: true });
  }
  for (const a of s.asks.slice(0, 1)) {
    const t = ticket(a.ticket);
    if (t && a.era === st.clock.era) out.push({ span: "week", text: `${nameOf(ctx, a.who)} sits ${short(t)} this week and asks you to sit beside`, pay: "Nothing to you. Their ticket, and your name beside it in the Register", go: { place: ID, sub: "town" } });
  }
  if (!s.slots.some(Boolean) && !busy(st)) {
    const open = TICKETS.find((t) => canEnter(ctx, t.id).ok);
    if (open) out.push({ span: "week", text: `A practical is open to you: ${short(open)}, fee ${feeText(open.fee)}. ${open.practical.task}`, pay: `The ticket, kept through the Audit. ${firstSentence(open.opens)}`, go: { place: ID, sub: open.trade } });
    else {
      // Nothing can be entered yet, most often for want of the fee: say what the first practical costs and where it comes from.
      const first = TICKETS.find((t) => t.rung === 1 && !t.given && !holds(st, t.id) && t.trade !== "foreman");
      if (first) out.push({ span: "week", text: `The ticket office enters you for a practical before the deed is done. ${short(first)}: fee ${feeText(first.fee)}, and you hold ${st.player.brass} brass. Brass comes up from the Deep.`,
        pay: `The ticket, kept through the Audit. ${firstSentence(first.opens)}`, go: { place: ID, sub: first.trade } });
    }
  }
  return out.slice(0, 4);
}
export function badge(ctx: Ctx): string | undefined {
  poll(ctx);
  // A draw is the person looking in: a trial on standing order that waited for them runs now.
  if (!ctx.headless) { try { visitTrials(ctx); } catch (e) { console.error("systems/progress trials failed", e); } }
  const s = slice(ctx), st = ctx.state;
  if (s.fresh.length) return "struck";
  if (s.news.length) return "given";
  const sitting = s.slots.filter(Boolean).length;
  if (sitting) return `${sitting} entered`;
  const n = st.player.tickets.filter((id) => !ticket(id)?.given).length;
  return n ? `${n} held` : undefined;
}
/**
 * The person has something at the ticket office: brass or tape in hand, a ticket, an entry, or a plate, pattern or entry
 * given either way. Until then the office opens on one line (keeper three, ruling R6).
 */
export function anythingHere(ctx: Ctx): boolean {
  const st = ctx.state, p = st.player, s = slice(ctx);
  return p.brass > 0 || p.punchTape > 0 || p.tickets.some((id) => !ticket(id)?.given) || s.slots.some(Boolean)
    || s.gifts.some((g) => g.from === "you" || g.to === "you") || s.asks.length > 0;
}
/** The book has been opened: nothing on it is new any more. */
export function seen(ctx: Ctx): void { slice(ctx).fresh = []; }
/** The gifts page has been opened. */
export function seenGiven(ctx: Ctx): void { slice(ctx).news = []; }

/** Everyone's tickets, most first, for the town's page. */
export function townBook(ctx: Ctx): { r: Resident; held: TicketDef[]; toward: TicketDef | undefined }[] {
  const s = slice(ctx);
  return ctx.state.residents.filter((r) => !r.isPlayer).map((r) => ({
    r, held: (s.res[r.id]?.held ?? []).map((id) => ticket(id)).filter((t): t is TicketDef => !!t), toward: ticket(s.res[r.id]?.toward ?? ""),
  })).sort((a, b) => b.held.length - a.held.length || a.r.name.localeCompare(b.r.name));
}

// ---------------------------------------------------------------------------------------------------------------------
// A set piece for screenshots: #progress/demo

export function setupDemo(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  if (s.demo) return;
  s.demo = true;
  for (const id of ["lampman.1", "fitter.1", "shotfirer.1", "foreman.bench.1", "foreman.town.1"]) {
    const t = ticket(id)!;
    if (holds(st, id)) continue;
    st.player.tickets.push(id);
    s.passed[id] = { shift: Math.max(0, st.clock.shift - 9), era: st.clock.era };
    if (OPERATOR.includes(t.trade) && !s.book.includes(t.trade) && s.book.length < BOOK_HOLDS) s.book.push(t.trade);
  }
  st.player.brass = Math.max(st.player.brass, 9);
  st.player.punchTape = Math.max(st.player.punchTape, 6);
  if (!s.slots.some(Boolean)) {
    enter(ctx, "fitter.2");
    const e = s.slots[entered(s, "fitter.2")];
    if (e) { e.tries = 2; e.best = { shift: st.clock.shift, era: st.clock.era, ok: [true, true, false, true], got: ["Level 2", "3 won", "58%", "the winder was signalled"], eased: false, n: [0, 3, 0, 0] }; }
    enter(ctx, "signalman.1");
  }
  const names = st.residents.filter((r) => !r.isPlayer);
  const give = (i: number, ids: string[]) => { const r = names[i]; if (r) { const rb = resBook(ctx, r.id); for (const id of ids) if (!rb.held.includes(id)) rb.held.push(id); } };
  give(1, ["lampman.1", "lampman.2"]); give(2, ["signalman.1", "signalman.2"]); give(4, ["fitter.1", "fitter.2"]); give(7, ["foreman.town.1"]);
  for (const id of ["foreman.bench.1", "foreman.town.1"]) if (!s.readers.includes(id) && readersUsed(ctx) < READERS) s.readers.push(id);
  s.settings[TICKET.setting("foreman.town.1", "stake")] = 100;
  // A neighbour's plate on the mantelpiece and another's pattern on the bench, for the gifts page.
  const a = names[2], b = names[4];
  if (a && b) {
    // An understudy casts only for a deed that sounded on the hooter.
    ctx.notice(`${st.player.name} topped out the Baths with the last 2 crates.`, { cause: st.player.name, place: "town", kind: "hooter" });
    const key = deeds(ctx, { who: "you", limit: 1 })[0]?.key;
    resBook(ctx, a.id).brass = Math.max(resBook(ctx, a.id).brass ?? 0, 4);
    if (key) castPlate(ctx, a.id, "you", key);
    const m = { name: "DOORSTOP", kind: "ram" };
    let card: string[] = [];
    try { card = ctx.engine.describe(fighterOf(ctx, m, "pattern", b.id)).lines; } catch { card = ["A ram."]; }
    (s.patterns.you ??= []).push({ id: `pattern-demo-${b.id}`, from: b.id, to: "you", era: st.clock.era, shift: st.clock.shift, machine: m, card, trials: 0 });
    record(ctx, { kind: "pattern", from: b.id, to: "you", text: `${b.name} cut a pattern of DOORSTOP for ${st.player.name}.` });
    ctx.notice(`${b.name} placed 3 crates on the Baths, the share open to them.`, { cause: b.name, place: "town" });
  }
  sync(ctx);
}
