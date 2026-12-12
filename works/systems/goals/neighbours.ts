/**
 * Neighbours (docs/works-book/src/neighbours.md): the ask slips, shut doors, door plates, the peg board at the pit head,
 * the carriage clock from Lost Property, bouts, the deeds done for a resident (what OBLIGED may go on), the lamp as
 * crew-mates see it, and the return report. DOM-free; runs under Node.
 *
 * Understudies act here only at a whistle they look in (ctx.present), and then under the rules a person does.
 */
import { EV } from "../../core/keys";
import { GOODS, GOOD_LABEL, HOLD, LAMP_WHISTLES, SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type Good, type Notice, type Resident, type Temper, type Want, type WorldState } from "../../core/types";
import type { Kind } from "../../engine/api";
import { printedPattern, type Printed } from "../../engine/printed";
import { looksIn } from "../../core/world";
import { firstOpenBox, homeOffers, pendingHome, type Offer as TradeOffer } from "../../places/trade/rules";
import { chooseFor, pinnedShort, pinnedWant, pins, sendsSlip, setPin, tellPassed, tellYou, wantsOf } from "./pin";
import { slice, type GoalsSlice } from "./rules";

// ---------------------------------------------------------------------------------------------------------------
// Figures. Every number the rules use is here, by name.

/** An ask lapses this many whistles after it is sent (a stand ask lasts until the docket closes, as the yard says). */
export const ASK_WHISTLES = 6;
/** A resident has at most this many slips open that they sent. */
export const ASKS_OPEN_MAX = 2;
/** A peg goes against one of the next this-many whistles. */
export const PEG_WHISTLES = 6;
/** The size of a crates-wanted slip: a hold or two now, not a train's worth (trade moves them on the answer). */
export const CRATES_ASKED = 2 * HOLD;
/** Commended stamps a resident may put in a week. */
export const COMMENDED_A_WEEK = 3;
/** A handing-on of the clock stands open this many whistles, then it stays where it was. */
export const CLOCK_OFFER_WHISTLES = 6;
/** Punch tape it costs the person to cut a pattern of their card for a neighbour who asked for it. */
export const PATTERN_TAPE = 1;
/** How much each list in the slice keeps. */
const KEEP = { slips: 20, bouts: 40, done: 40, news: 12, patterns: 24 };
/** A deed's print is kept to this length in the list of deeds done for someone. */
const DONE_TEXT = 140;

/**
 * How an understudy answers a slip at a whistle it looks in: the chance it does the thing, and the chance it leaves it,
 * both before what lies between it and the asker. The chance it does the thing is leaned by its regard for the asker
 * and its manner (ctx.lean); the chance it leaves it rises as that regard falls (leaveChance).
 */
export const ANSWER_CHANCE: Record<AskKind, number> = { stand: 0.7, crates: 0.3, signature: 0.5, cage: 0.5, card: 0.4, bout: 0.6 };
export const LEAVE_CHANCE = 0.15;
/** How much each point of regard moves the chance of a printed LEAVE IT: up as regard falls, down as it rises. */
const LEAVE_PER_REGARD = 0.15;
/**
 * A crates slip is answered by what the understudy holds, not by a flat chance (ANSWER_CHANCE.crates is left for a slip
 * whose terms cannot be read). With the crates to spare, held and not wanted by its own pinned want, it sends them at
 * CRATES_SEND by temperament; without, it says no at CRATES_REFUSE, with the reason, or lets the slip stand. So asking a
 * neighbour who holds spare crates is a fair bet, and one who needs them for their own want declines.
 */
export const CRATES_SEND: Record<Temper, number> = { keen: 0.95, steady: 0.85, weekly: 0.75 };
const CRATES_REFUSE: Record<Temper, number> = { keen: 0.7, steady: 0.5, weekly: 0.35 };
/**
 * R10, a neighbour on the first day: by this many whistles after the person arrives (`flags["you.arrived"]`), one of their
 * crew-mates has sent them a slip by name. The core has every crew-mate look in at the first of them (world.ts looksIn).
 */
export const FIRST_DAY_WHISTLES = 2;
/** Who comes round first on the newcomer's first day, when more than one crew-mate has a need they could help with. */
const TEMPER_ORDER: Record<Temper, number> = { keen: 0, steady: 1, weekly: 2 };
/**
 * At a whistle it looks in: the chance an understudy hangs a peg, offers on the clock, takes an offered clock. A delver
 * or a clerk with no peg up hangs one at PEG_CHANCE_TRADE, so the board under GOING BELOW and THE OFFICES has names on
 * it. A peg only ever goes against a whistle the understudy will look in at. How often it sends a slip is in pin.ts
 * (sendsSlip), about one a week by temperament.
 */
const PEG_CHANCE = 0.08;
const PEG_CHANCE_TRADE = 0.25;
const CLOCK_HAND_ON = 0.3;
const CLOCK_HOLD_MIN = 6;
const CLOCK_TAKE = 0.75;
/**
 * At a whistle it looks in: the chance an understudy puts OBLIGED on a deed done for it, and COMMENDED on a deed of the
 * person's that concerned it or its crew or sounded on the hooter. Both leaned by its regard for the person.
 */
const OBLIGE_CHANCE = 0.5;
export const COMMEND_CHANCE = 0.12;
/** An understudy asks for crates "for nothing" of a neighbour it stands this well with, "for a favour" of anyone else. */
export const ASK_FREE_REGARD = 3;
/** What passes between two residents on the deeds goals does (ctx.did weights, as the core's table has them). */
export const DID = { card: 1, bout: 0.5, stamp: 0.5, clock: 0.5, left: -0.5 };

// ---------------------------------------------------------------------------------------------------------------
// Types kept in the goals slice

export const ASK_KINDS = ["stand", "crates", "signature", "cage", "card", "bout"] as const;
export type AskKind = (typeof ASK_KINDS)[number];
/** The six printed asks, as the slip book numbers them. */
export const PRINTED: { kind: AskKind; line: string; note?: string }[] = [
  { kind: "stand", line: "Stand your machine for this claim.", note: "Crew-mates only. The yard writes it when a claim is filed." },
  { kind: "crates", line: `Crates wanted: ${CRATES_ASKED} of a good, by a day, for a favour or nothing.` },
  { kind: "signature", line: "A second signature wanted at the Offices tonight." },
  { kind: "cage", line: "A place in the cage at an hour." },
  { kind: "card", line: "Cut me your card." },
  { kind: "bout", line: "A bout on the town ground. Nothing on it." },
];
/** What the answering press says on each kind of slip. */
export const PRESS: Record<AskKind, string> = { stand: "STAND", crates: "SEND THE CRATES", signature: "SIGN", cage: "TAKE THE PLACE", card: "CUT THE CARD", bout: "ACCEPT" };

export interface Slip {
  id: string; from: string; to: string; kind: AskKind;
  /** The printed text, one line or more. */
  text: string;
  /** Absolute whistles: sent, and the whistle it lapses at. */
  sent: number; until: number;
  ref?: string;
  /** The system that posted it ("goals" for a slip sent from a card). */
  by: string;
  status: "open" | "done" | "left" | "lapsed";
  closed?: number;
  /** Sent to a door shut against the sender: the receiver never sees it, and it lapses at its time. */
  shut?: boolean;
}
export interface Bout { id: string; era: number; shift: number; a: string; b: string; am: string; bm: string; winner: "a" | "b" | null; seconds: number }
export type PegUnder = "below" | "offices" | "mains" | "train";
export const PEG_HEADS: Record<PegUnder, string> = { below: "GOING BELOW", offices: "THE OFFICES", mains: "THE MAINS", train: "THE TRAIN" };
export const PEG_UNDERS: PegUnder[] = ["below", "offices", "mains", "train"];
export interface Peg { who: string; at: number; under: PegUnder }
/** One line in the clock's docket. `from` is "lost" for Lost Property. */
export interface ClockHolder { who: string; from: string; era: number; shift: number }
export interface CarriageClock {
  /** Resident id, or "lost" while it is at Lost Property. */
  holder: string;
  since: number;
  holders: ClockHolder[];
  offer: { from: string; to: string; sent: number; until: number } | null;
}
/**
 * A deed done for a resident or a crew: what OBLIGED may go on, and what the return report reads. `obliged` is crew id
 * -> the resident of that crew who put OBLIGED on it: a deed carries one OBLIGED from each crew at most.
 */
export interface DoneFor { key: string; by: string; for: string; text: string; abs: number; obliged?: Record<string, string> }
export interface Pattern { from: string; to: string; name: string; kind: string; build?: unknown; abs: number }
/** What the person was told of their own slips: that one lapsed, that one was answered. */
export interface News { abs: number; text: string; to?: string }
export interface ReturnReport { from: number; to: number; lines: DoneFor[] }

export interface NeighbourState {
  slips: Slip[];
  slipN: number;
  /** Resident id -> the residents they have shut their door to. */
  doors: Record<string, string[]>;
  /** Resident id -> the door plate from the Company's stock. */
  plates: Record<string, string>;
  pegs: Peg[];
  clock: CarriageClock;
  bouts: Bout[];
  done: DoneFor[];
  patterns: Pattern[];
  news: News[];
  /** COMMENDED put this week, by resident: { week (absolute week number), n }. */
  commended: { week: number; n: Record<string, number> };
  /** The absolute whistle the person was last seen before their lamp went out, while it is out. */
  away: number | null;
  returned: ReturnReport | null;
  /** R10: the id of the slip a crew-mate sent the person on their first day; "" once the day went by without one; null before. */
  firstDay: string | null;
}
export function newNeighbours(): NeighbourState {
  return {
    slips: [], slipN: 0, doors: {}, plates: {}, pegs: [],
    clock: { holder: "lost", since: 0, holders: [], offer: null },
    bouts: [], done: [], patterns: [], news: [], commended: { week: -1, n: {} }, away: null, returned: null, firstDay: null,
  };
}
/** The neighbours' part of the goals slice (made on first use, and mended if a field is missing). */
export function nb(ctx: Ctx): NeighbourState {
  const s = slice(ctx) as GoalsSlice & { nb?: NeighbourState };
  const fresh = newNeighbours();
  if (!s.nb || typeof s.nb !== "object") s.nb = fresh;
  for (const k of Object.keys(fresh) as (keyof NeighbourState)[]) if (s.nb[k] === undefined) (s.nb as any)[k] = fresh[k];
  return s.nb;
}

/** The Company's stock of door plates. */
export const DOOR_PLATES = [
  "NO HAWKERS", "KNOCK AND WAIT", "NO CIRCULARS", "PLEASE WIPE YOUR FEET", "SHIFT WORKER SLEEPING", "TRADESMEN TO THE SIDE DOOR",
  "ALL ENQUIRIES TO THE BRANCH", "VISITORS WELCOME", "BELL OUT OF ORDER", "NO SLIPS UNDER THE DOOR",
];

// ---------------------------------------------------------------------------------------------------------------
// Small helpers

const abs = (st: WorldState) => (st.clock.era - 1) * SHIFTS_PER_ERA + st.clock.shift;
export const nowAbs = abs;
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HOURS = ["06.00", "14.00", "22.00"];
/**
 * The span a lamp was out, as the return report heads it, said of the two whistles themselves and not of today: "Monday
 * 14.00 to Thursday 06.00" within a week, with the week when it ran over one ("Saturday 22.00, Week 2 to Tuesday 06.00,
 * Week 3"), and with the era only when it crossed one.
 */
export function spanWords(from: number, to: number): string {
  const at = (x: number) => {
    const era = Math.floor(x / SHIFTS_PER_ERA) + 1, sh = ((x % SHIFTS_PER_ERA) + SHIFTS_PER_ERA) % SHIFTS_PER_ERA;
    return { era, wk: Math.floor(sh / SHIFTS_PER_WEEK) + 1, dh: `${DAYS[Math.floor((sh % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]!} ${HOURS[sh % SHIFTS_PER_DAY]!}` };
  };
  const a = at(from), b = at(to);
  if (a.era !== b.era) return `${a.dh}, Week ${a.wk} of Era ${a.era} to ${b.dh}, Week ${b.wk} of Era ${b.era}`;
  if (a.wk !== b.wk) return `${a.dh}, Week ${a.wk} to ${b.dh}, Week ${b.wk}`;
  return `${a.dh} to ${b.dh}`;
}
/** "Friday 22.00" for a whistle in this week; "Monday 06.00, Week 3" for one in another; the era is said when it differs. */
export function dayHour(st: WorldState, at: number): string {
  const era = Math.floor(at / SHIFTS_PER_ERA) + 1, sh = ((at % SHIFTS_PER_ERA) + SHIFTS_PER_ERA) % SHIFTS_PER_ERA;
  const d = DAYS[Math.floor((sh % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]!, h = HOURS[sh % SHIFTS_PER_DAY]!;
  const wk = Math.floor(sh / SHIFTS_PER_WEEK);
  if (era !== st.clock.era) return `${d} ${h}, Week ${wk + 1} of Era ${era}`;
  return wk === Math.floor(st.clock.shift / SHIFTS_PER_WEEK) ? `${d} ${h}` : `${d} ${h}, Week ${wk + 1}`;
}
/** A day without its hour: "Tuesday", "Tuesday of Week 3", "Era 1". */
export function dayOnly(st: WorldState, at: number): string {
  const era = Math.floor(at / SHIFTS_PER_ERA) + 1, sh = ((at % SHIFTS_PER_ERA) + SHIFTS_PER_ERA) % SHIFTS_PER_ERA;
  if (era !== st.clock.era) return `Era ${era}`;
  const d = DAYS[Math.floor((sh % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]!, wk = Math.floor(sh / SHIFTS_PER_WEEK);
  return wk === Math.floor(st.clock.shift / SHIFTS_PER_WEEK) ? d : `${d} of Week ${wk + 1}`;
}
export function nameOf(st: WorldState, id: string): string {
  if (id === "you") return st.player.name;
  if (id === "lost") return "Lost Property";
  return st.residents.find((r) => r.id === id)?.name ?? id;
}
/** A resident as the object of a deed's words, which only the person reads: "you" for the person, else the name. */
export const whom = (st: WorldState, id: string) => (id === "you" ? "you" : nameOf(st, id));
export const whose = (st: WorldState, id: string) => (id === "you" ? "your" : `${nameOf(st, id)}'s`);
/** Record a deed of goals' own between two residents (ctx.did), defensively: the core may not have it yet. */
export function did(ctx: Ctx, by: string, forWho: string, w: number, what: string): void {
  try { ctx.did?.(by, forWho, w, what); } catch { /* the core's service is missing or faulted: nothing is recorded */ }
}
const isResident = (st: WorldState, id: unknown): id is string => typeof id === "string" && st.residents.some((r) => r.id === id);
const crewOf = (st: WorldState, id: string) => st.residents.find((r) => r.id === id)?.crewId;
export const mates = (st: WorldState, a: string, b: string) => a !== b && !!crewOf(st, a) && crewOf(st, a) === crewOf(st, b);
const others = (st: WorldState, id: string) => st.residents.filter((r) => r.id !== id);
function pick<T>(rnd: () => number, list: T[], weight: (x: T) => number = () => 1): T | undefined {
  const total = list.reduce((a, x) => a + weight(x), 0);
  if (total <= 0) return undefined;
  let x = rnd() * total;
  for (const it of list) { x -= weight(it); if (x < 0) return it; }
  return list[list.length - 1];
}
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const prune = <T>(list: T[], n: number) => { if (list.length > n) list.splice(0, list.length - n); };
/** "the Tram Shed" from a scheme's key "tramShed". */
const schemeName = (key: string) => `the ${key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase())}`;

// ---------------------------------------------------------------------------------------------------------------
// Doors and plates

export const doorShut = (n: NeighbourState, who: string, against: string) => (n.doors[who] ?? []).includes(against);
/** Shut or open a resident's door to a named neighbour. Slips from them then lapse unseen, and they are not told. */
export function setDoor(ctx: Ctx, who: string, against: string, shut: boolean): void {
  const n = nb(ctx), list = (n.doors[who] ??= []);
  const at = list.indexOf(against);
  if (shut && at < 0) list.push(against);
  if (!shut && at >= 0) list.splice(at, 1);
  for (const sl of n.slips) if (sl.status === "open" && sl.to === who && sl.from === against) sl.shut = shut;
}
export function setPlate(ctx: Ctx, who: string, plate: string): boolean {
  if (!DOOR_PLATES.includes(plate)) return false;
  nb(ctx).plates[who] = plate;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// The slips

/** Open slips a resident has sent. */
export const openFrom = (n: NeighbourState, who: string) => n.slips.filter((s) => s.status === "open" && s.from === who);
/** Open slips addressed to a resident that they can see: none from behind a shut door. */
export const openTo = (n: NeighbourState, who: string) => n.slips.filter((s) => s.status === "open" && s.to === who && !s.shut);

/** Why a resident may not send this ask to that one, or null when they may. */
export function cannotSend(ctx: Ctx, from: string, to: string, kind: AskKind): string | null {
  const st = ctx.state, n = nb(ctx);
  if (!isResident(st, from) || !isResident(st, to)) return "There is nobody on the books under that name.";
  if (from === to) return "A slip goes to a neighbour.";
  if (!ASK_KINDS.includes(kind)) return "That is not one of the printed asks.";
  if (kind === "stand" && !mates(st, from, to)) return "A stand is asked of a crew-mate only.";
  if (openFrom(n, from).some((s) => s.to === to)) return `A slip is open to ${nameOf(st, to)} already. One at a time to any one neighbour.`;
  if (openFrom(n, from).length >= ASKS_OPEN_MAX) return `${ASKS_OPEN_MAX} slips are open. Two at a time: one must be answered or lapse first.`;
  return null;
}

/** Text for an ask, by kind. `opt` carries the good and terms for crates, the whistle for the cage. */
export function askText(ctx: Ctx, kind: AskKind, opt: { good?: Good; terms?: "favour" | "nothing"; at?: number } = {}): { text: string; ref?: string } {
  const st = ctx.state, now = abs(st);
  if (kind === "crates") {
    const good = opt.good ?? "plate";
    const open = openScheme(st);
    const where = open ? schemeName(open) : "the sidings";
    const by = DAYS[Math.floor(((now + ASK_WHISTLES) % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]!;
    return { text: `Crates wanted: ${CRATES_ASKED} ${GOOD_LABEL[good]} at ${where} by ${by}, for ${opt.terms === "favour" ? "a favour" : "nothing"}.`, ref: `crates:${good}:${CRATES_ASKED}:${open ?? "sidings"}` };
  }
  if (kind === "signature") return { text: "A second signature wanted at the Offices tonight.", ref: `sig:${nextTonight(now)}` };
  if (kind === "cage") { const at = opt.at && opt.at > now && opt.at <= now + PEG_WHISTLES ? opt.at : now + 1; return { text: `A place in the cage at ${dayHour(st, at)}.`, ref: `cage:${at}` }; }
  if (kind === "card") return { text: "Cut me your card." };
  if (kind === "bout") return { text: "A bout on the town ground. Nothing on it." };
  return { text: "Stand your machine for this claim." };
}
/** The next 22.00 whistle after this one. */
const nextTonight = (now: number) => { let t = now + 1; while (t % SHIFTS_PER_DAY !== 2) t++; return t; };
/** The scheme the town is building now, by key, when the town is in play. */
function openScheme(st: WorldState): string | null {
  const l = (st.places as Record<string, any>).town?.schemes;
  if (!Array.isArray(l)) return null;
  const open = l.find((x: any) => x && typeof x.key === "string" && x.toppedOut === undefined);
  return open ? open.key : null;
}

/** Send an ask: from a card, from an understudy, or posted by a place (EV.ask). Returns the slip, or why it was refused. */
export function sendAsk(ctx: Ctx, p: { id?: string; from: string; to: string; kind: AskKind; text?: string; until?: number; ref?: string; by?: string }): Slip | string {
  const st = ctx.state, n = nb(ctx), now = abs(st);
  const why = cannotSend(ctx, p.from, p.to, p.kind);
  if (why) return why;
  const id = p.id && !n.slips.some((s) => s.id === p.id) ? String(p.id) : `ask${st.clock.era}.${st.clock.shift}.${++n.slipN}`;
  const made = p.text ? { text: p.text, ref: p.ref } : askText(ctx, p.kind);
  let until = Number.isFinite(p.until) && (p.until as number) > now ? Math.floor(p.until as number) : now + ASK_WHISTLES;
  const ref = made.ref ?? p.ref;
  // A slip for an hour (a place in the cage, a second signature) stands until that hour's visit is over, never after it
  // (fix5, play5: a place asked for Monday 22.00 was answered on Wednesday and booked for Wednesday 06.00).
  const hour = Number((String(ref ?? "").match(/^cage:(\d+)$/) ?? [])[1]);
  if (Number.isInteger(hour) && hour >= now) until = Math.min(until, hour + 1);
  const sl: Slip = { id, from: p.from, to: p.to, kind: p.kind, text: made.text, sent: now, until, by: p.by ?? "goals", status: "open", ...(ref !== undefined && ref !== null ? { ref: String(ref) } : {}) };
  if (doorShut(n, p.to, p.from)) sl.shut = true;
  if (p.from === "you") ctx.seen("you");
  n.slips.push(sl);
  pruneSlips(n);
  return sl;
}
function pruneSlips(n: NeighbourState): void {
  const closed = n.slips.filter((s) => s.status !== "open");
  if (closed.length <= KEEP.slips) return;
  const drop = new Set(closed.slice(0, closed.length - KEEP.slips));
  n.slips = n.slips.filter((s) => !drop.has(s));
}
/** The printed line a slip carries in place of a priced posting: the posting is named and priced when the slip is read. */
export const POSTING_LINE = "One posting does it.";
/**
 * A slip's print as it reads now. A slip names the posting that would answer it, but the gate's price moves at every
 * whistle, so the posting is priced at the reading and never frozen into the slip: "One posting does it: 2 grit home
 * from the gate, 48 cr out." When no posting would bring the crates home in the reader's open box (or they hold them
 * already), the line is left off.
 */
export function slipLines(ctx: Ctx, sl: Slip, reader = sl.to): string[] {
  return sl.text.split("\n").flatMap((t) => {
    if (!t.startsWith(POSTING_LINE.replace(/\.$/, ""))) return [t];
    const p = slipPosting(ctx, sl, reader);
    return p ? [`One posting does it: ${p.offer.text}`] : [];
  });
}
/**
 * The posting a crates slip's print names, for the reader's first open box: the box and the offer, or null when the
 * reader holds the crates already, has no open box, or no posting brings them home. The slip's form carries the press
 * that posts it (fixer2: the slip said "One posting does it" and offered no way to make it).
 */
export function slipPosting(ctx: Ctx, sl: Slip, reader = sl.to): { box: number; offer: TradeOffer } | null {
  const m = (sl.ref ?? "").match(/^crates:(\w+):(\d+)/);
  const g = m?.[1] as Good | undefined;
  if (!g || !GOODS.includes(g) || ctx.held(reader, g) >= Number(m![2])) return null;
  if (!sl.text.split("\n").some((t) => t.startsWith(POSTING_LINE.replace(/\.$/, "")))) return null;
  try {
    const box = firstOpenBox(ctx, reader);
    // Crates already posted home in another box answer it: the slip does not ask for a second posting.
    if (box !== null && ctx.held(reader, g) + pendingHome(ctx, reader, box, g) >= Number(m![2])) return null;
    const offer = box === null ? null : homeOffers(ctx, reader, box, g)[0] ?? null;
    return box !== null && offer ? { box, offer } : null;
  } catch { return null; }
}
/** The head of a slip's print: its first sentence, without the stop. */
const slipHead = (sl: Slip) => sl.text.split("\n")[0]!.split(/(?<=\.) /)[0]!.replace(/\.$/, "");
/**
 * What came of an ask to the person that they let lapse or left (keeper three, R4): a crew-mate's claim goes in with the
 * filer's own machine, at its own form; a slip for crates lapses unfilled. Nothing for the other kinds, where nothing
 * happened because of it.
 */
export function slipConsequence(ctx: Ctx, sl: Slip, answer: "left" | "lapsed" = "lapsed"): string | null {
  const st = ctx.state, who = nameOf(st, sl.from);
  if (sl.kind === "stand") {
    const m = sl.text.match(/claim on Line ([\w-]+).*?Filed with (.+?), form (\d+)%\.\s*Yours stands at (\d+)%/s);
    if (m) return `${who}'s claim on Line ${m[1]} goes in with ${m[2]} at ${m[3]}%, where your machine stood at ${m[4]}%.`;
    return `${who}'s claim goes in with ${who}'s own machine.`;
  }
  if (sl.kind === "crates") {
    // R10: from the asker's side, where their want stands without the crates.
    const m = (sl.ref ?? "").match(/^crates:(\w+):(\d+)/);
    const what = m ? `${m[2]} ${GOOD_LABEL[m[1] as Good] ?? m[1]}` : "crates";
    const head = answer === "left" ? `You declined ${who}'s slip for ${what}.` : `${who}'s slip for ${what} lapsed unfilled.`;
    const stands = m ? wantStands(ctx, sl, m[1] as Good) : null;
    return stands ? `${head} ${who} has ${stands.have} of ${stands.need} ${GOOD_LABEL[m![1] as Good]} for ${stands.title}.` : head;
  }
  return null;
}
/** The asker's want a crates slip was sent for (named in its ref, else their pin), and how it stands in that good. */
function wantStands(ctx: Ctx, sl: Slip, g: Good): { have: number; need: number; title: string } | null {
  const forId = (sl.ref ?? "").match(/^crates:\w+:\d+:(.+)$/)?.[1];
  let w: Want | null | undefined = null;
  try { w = wantsOf(ctx, sl.from).find((x) => x.id === forId) ?? pinnedWant(ctx, sl.from); } catch { w = null; }
  const need = w?.needs.find((x) => x.of === "crates" && x.good === g);
  if (!w || !need) return null;
  return { have: Math.min(need.have, need.need), need: need.need, title: wantFor(ctx.state, w, sl.from) };
}
/** A want's title as said of its owner: "the front door and step"; "pim's share of the Baths" for "Your share of the Baths". */
export function wantFor(st: WorldState, w: Want, owner: string): string {
  if (/^your\b/i.test(w.title)) return w.title.replace(/^your\b/i, owner === "you" ? "your" : `${nameOf(st, owner)}'s`);
  return w.title.replace(/^(The|A)\b/, (m) => m.toLowerCase());
}
function close(ctx: Ctx, sl: Slip, answer: "done" | "left" | "lapsed", why?: string): void {
  const st = ctx.state, n = nb(ctx);
  sl.status = answer; sl.closed = abs(st);
  // The asker is told what came of it (R2). A lapse says only that it lapsed; a slip left reads as declined, never as a
  // lapse, with the reason when the one who declined gave one (a crates slip: "ox needs them for the attic").
  // An answer says what was done once the place that did it says so (EV.slipDone); until then, that it was answered.
  if (sl.from === "you") {
    const what = slipHead(sl), to = nameOf(st, sl.to);
    const text = answer === "done" ? `${to} answered your slip: ${what}.` : answer === "left" ? `${to} declined your slip: ${what}.${why ? ` ${why}` : ""}` : `Your slip to ${to} lapsed.`;
    n.news.push({ abs: abs(st), to: sl.to, text });
    prune(n.news, KEEP.news);
    tellYou(ctx, text, sl.id, answer === "done");
  }
  if (sl.to === "you" && answer === "done") tellYou(ctx, `You answered ${nameOf(st, sl.from)}'s slip: ${slipHead(sl)}.`, sl.id, true);
  if (sl.to === "you" && answer !== "done") {
    const c = slipConsequence(ctx, sl, answer);
    if (c) tellPassed(ctx, c);
  }
  ctx.emit(EV.answered, { id: sl.id, from: sl.from, to: sl.to, kind: sl.kind, ref: sl.ref ?? null, answer });
}
/** At each whistle: slips whose time has come lapse; pegs whose whistle has passed come down; the clock's offer lapses. */
export function lapse(ctx: Ctx): number {
  const st = ctx.state, n = nb(ctx), now = abs(st);
  let k = 0;
  for (const sl of n.slips) if (sl.status === "open" && now >= sl.until) { close(ctx, sl, "lapsed"); k++; }
  n.pegs = n.pegs.filter((p) => p.at >= now && isResident(st, p.who));
  if (n.clock.offer && now >= n.clock.offer.until) n.clock.offer = null;
  return k;
}

/** Why `who` cannot answer this slip, or null. */
export function cannotAnswer(ctx: Ctx, sl: Slip | undefined, who: string): string | null {
  const st = ctx.state;
  if (!sl || sl.status !== "open") return "That slip is closed.";
  if (sl.to !== who || sl.shut) return "That slip is not addressed to you.";
  const hour = Number((String(sl.ref ?? "").match(/^cage:(\d+)$/) ?? [])[1]);
  if (Number.isInteger(hour) && hour < abs(st)) return `The hour it asks for, ${dayHour(st, hour)}, has gone.`;
  if (who === "you" && sl.kind === "crates") {
    const m = (sl.ref ?? "").match(/^crates:(\w+):(\d+)/);
    if (m && (st.player.store[m[1] as Good] ?? 0) < Number(m[2])) return `You hold ${st.player.store[m[1] as Good] ?? 0} ${GOOD_LABEL[m[1] as Good] ?? m[1]}, short of ${m[2]}.`;
  }
  if (who === "you" && sl.kind === "card" && st.player.punchTape < PATTERN_TAPE) return `Cutting a pattern of your card takes ${PATTERN_TAPE} punch tape. You have none.`;
  return null;
}
/**
 * Answer a slip by doing the thing, with one press. The owning place does it on EV.answer (the yard stands the machine);
 * a bout, the pegs for a cage or a signature, and the pattern for a card are done here. Then EV.answered.
 */
export function answerSlip(ctx: Ctx, id: string, who: string): string | null {
  const st = ctx.state, n = nb(ctx);
  const sl = n.slips.find((s) => s.id === id);
  const why = cannotAnswer(ctx, sl, who);
  if (why || !sl) return why ?? "That slip is closed.";
  if (who === "you") ctx.seen("you");
  const now = abs(st);
  let said: { asker: string; answerer: string } | null = null;
  if (sl.kind === "bout") {
    said = boutWords(st, runBout(ctx, sl));
    // A bout taken up is a turn done each way: the asker offered it, the answerer took it up.
    did(ctx, who, sl.from, DID.bout, `took up ${whose(st, sl.from)} bout on the town ground`);
    did(ctx, sl.from, who, DID.bout, `offered ${whom(st, who)} a bout on the town ground`);
  }
  if (sl.kind === "cage" || sl.kind === "signature") {
    const at = Number((sl.ref ?? "").split(":")[1]);
    const when = Number.isFinite(at) && at > now ? at : now + 1;
    // Both are pegged for the hour, the person always, an understudy only for an hour it will be about (it answers only
    // then: understudiesAct).
    for (const r of [sl.from, sl.to]) if (r === "you" || willBeAbout(ctx, r, when)) hang(n, r, when, sl.kind === "cage" ? "below" : "offices");
  }
  if (sl.kind === "card") {
    if (who === "you") st.player.punchTape -= PATTERN_TAPE;
    const m = machineFor(ctx, who);
    n.patterns.push({ from: who, to: sl.from, name: m.name, kind: m.kind, ...(m.build !== undefined ? { build: m.build } : {}), abs: now });
    prune(n.patterns, KEEP.patterns);
    did(ctx, who, sl.from, DID.card, `cut ${whom(st, sl.from)} a pattern of ${m.name}`);
    said = {
      asker: `${nameOf(st, who)} cut you a pattern of ${m.name}. You can read it and fight it on your bench.`,
      answerer: `You cut ${nameOf(st, sl.from)} a pattern of ${m.name}${who === "you" ? `, for ${PATTERN_TAPE} punch tape` : ""}. They can read it and fight it on their bench, never field it.`,
    };
  }
  // Crates are moved by trade on EV.answer; goals counts what arrived and says it, for both sides (R10).
  const cg = sl.kind === "crates" ? ((sl.ref ?? "").match(/^crates:(\w+):\d+/)?.[1] as Good | undefined) : undefined;
  const crates = cg && GOODS.includes(cg) ? cg : undefined;
  const before = crates ? ctx.held(sl.from, crates) : 0;
  ctx.emit(EV.answer, { id: sl.id, who, kind: sl.kind, ref: sl.ref ?? null, from: sl.from });
  if (crates) said = crateWords(ctx, sl, who, crates, ctx.held(sl.from, crates) - before);
  recordDone(ctx, { key: `slip.${sl.id}`, by: who, for: sl.from, text: `${nameOf(st, who)} answered ${sl.from === "you" ? "your" : `${nameOf(st, sl.from)}'s`} slip: ${sl.text.split("\n")[0]}`, abs: now });
  close(ctx, sl, "done");
  // A neighbour's open slip may have been pinned: answering it meets that want.
  ctx.emit(EV.wantMet, { who, id: `goals.slip.${sl.id}` });
  // The bout and the card are done here, so goals says what they did (R2); the places that do the others say it themselves.
  if (said) ctx.emit(EV.slipDone, { id: sl.id, kind: sl.kind, from: sl.from, to: sl.to, ...said });
  return null;
}
/** Will a resident be about at an absolute whistle: the person always; an understudy when it will look in then. */
export function willBeAbout(ctx: Ctx, who: string, at: number): boolean {
  if (who === "you") return true;
  try { return ctx.willLookIn(who, at); } catch {
    const r = ctx.state.residents.find((x) => x.id === who);
    return !!r && looksIn(ctx.state, r, Math.floor(at / SHIFTS_PER_ERA) + 1, at % SHIFTS_PER_ERA);
  }
}
/** A bout's result in print, once from the asker's side and once from the answerer's. */
function boutWords(st: WorldState, b: Bout): { asker: string; answerer: string } {
  const say = (viewer: string) => {
    const mine = (id: string, m: string) => (id === viewer ? `your ${m}` : `${nameOf(st, id)}'s ${m}`);
    const a = mine(b.a, b.am), bb = mine(b.b, b.bm);
    const res = b.winner === null ? `${a} and ${bb} drew` : b.winner === "a" ? `${a} beat ${bb}` : `${bb} beat ${a}`;
    return `${res}${b.winner !== null && b.seconds ? ` in ${b.seconds} s` : ""}`;
  };
  return {
    asker: `${nameOf(st, b.b)} took up your bout on the town ground: ${say(b.a)}. Nothing rode on it.`,
    answerer: `You fought ${nameOf(st, b.a)}'s bout on the town ground: ${say(b.b)}. Nothing rode on it.`,
  };
}
/** A crates slip's answer in print: what arrived, and where the asker's want stands with it. */
function crateWords(ctx: Ctx, sl: Slip, who: string, g: Good, moved: number): { asker: string; answerer: string } {
  const st = ctx.state, G = GOOD_LABEL[g], by = nameOf(st, who), to = nameOf(st, sl.from);
  if (moved <= 0) return { asker: `${by} answered your slip and had no ${G} to send.`, answerer: `You answered ${to}'s slip and had no ${G} to send.` };
  const w = wantStands(ctx, sl, g);
  return {
    asker: `${by} sent you ${moved} ${G} on your slip.${w ? ` You have ${w.have} of ${w.need} ${G} for ${w.title}.` : ""}`,
    answerer: `You sent ${to} ${moved} ${G} on the slip.${w ? ` ${to} has ${w.have} of ${w.need} ${G} for ${w.title}.` : ""}`,
  };
}
/** Leave a slip: it closes, and the asker reads it as declined, with `why` when one is given. */
export function leaveSlip(ctx: Ctx, id: string, who: string, why?: string): boolean {
  const sl = nb(ctx).slips.find((s) => s.id === id);
  if (!sl || sl.status !== "open" || sl.to !== who) return false;
  if (who === "you") ctx.seen("you");
  // LEAVE IT with nothing said is a slight, and stands between the two. A slip declined with a reason (no crates to
  // spare, not about at that hour) is not held against the one who could not do it.
  if (!why) did(ctx, who, sl.from, DID.left, `left ${whose(ctx.state, sl.from)} slip`);
  close(ctx, sl, "left", why);
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Bouts: run with the engine, nothing on them, the result only on the two residents' cards

const STOCK_NAMES = ["DOORSTOP", "BRADAWL", "FLATIRON", "SLOW COACH", "TIN TACK", "BOOTJACK", "COAL HOD", "MANGLE", "OLD FAITHFUL", "TOASTING FORK", "BUCKET", "SPOKESHAVE"];
/** A resident's machine as it stands: the person's on the bench, a neighbour's as the yard or the calendar last showed it. */
export function machineFor(ctx: Ctx, id: string): { name: string; kind: Kind; build?: unknown } {
  const st = ctx.state, P = st.places as Record<string, any>;
  if (id === "you") return { name: st.player.bot.name, kind: st.player.bot.kind as Kind, ...(st.player.bot.build !== undefined ? { build: st.player.bot.build } : {}) };
  const own = P.lines?.machines?.[id];
  // A printed pattern the neighbour fitted at the bench (the yard keeps its name) is that machine's build.
  const printed = own && typeof own.pattern === "string" && own.pattern !== "stock" ? printedPattern(own.kind as Kind, own.pattern as Printed) : null;
  if (own && typeof own.name === "string" && typeof own.kind === "string") return { name: own.name, kind: own.kind, ...(printed ? { build: printed } : {}) };
  const seen = P.goals?.people?.[id]?.machine;
  if (seen && typeof seen.name === "string") return { name: seen.name, kind: seen.kind };
  const h = hash(`${st.seed}:${id}`);
  const kinds = ctx.engine.kinds;
  return { name: STOCK_NAMES[h % STOCK_NAMES.length]!, kind: kinds[(h >>> 8) % kinds.length]! };
}
function runBout(ctx: Ctx, sl: Slip): Bout {
  const st = ctx.state, n = nb(ctx);
  const am = machineFor(ctx, sl.from), bm = machineFor(ctx, sl.to);
  let winner: Bout["winner"] = null, seconds = 0;
  try {
    const fa = ctx.engine.stock(am.kind, { id: "a", name: am.name, owner: sl.from });
    const fb = ctx.engine.stock(bm.kind, { id: "b", name: bm.name, owner: sl.to });
    if (am.build !== undefined) fa.build = am.build;
    if (bm.build !== undefined) fb.build = bm.build;
    const r = ctx.engine.runFight([fa, fb], ctx.seedFor(`goals.bout.${sl.id}`));
    winner = r.winner === "a" ? "a" : r.winner === "b" ? "b" : null;
    seconds = Math.round(r.seconds);
  } catch { /* an engine fault leaves it a draw */ }
  const b: Bout = { id: sl.id, era: st.clock.era, shift: st.clock.shift, a: sl.from, b: sl.to, am: am.name, bm: bm.name, winner, seconds };
  n.bouts.push(b);
  prune(n.bouts, KEEP.bouts);
  return b;
}
/** Bouts between two residents, oldest first. */
export const boutsBetween = (n: NeighbourState, x: string, y: string) => n.bouts.filter((b) => (b.a === x && b.b === y) || (b.a === y && b.b === x));

// ---------------------------------------------------------------------------------------------------------------
// The peg board at the pit head

function hang(n: NeighbourState, who: string, at: number, under: PegUnder): void {
  n.pegs = n.pegs.filter((p) => p.who !== who);
  n.pegs.push({ who, at, under });
}
/** Hang one peg against one of the next six whistles. A resident has one peg; a new one takes the old one down. */
export function hangPeg(ctx: Ctx, who: string, at: number, under: PegUnder): string | null {
  const now = abs(ctx.state);
  if (!isResident(ctx.state, who)) return "There is nobody on the books under that name.";
  if (!PEG_UNDERS.includes(under)) return "The board has four headings.";
  if (!(at > now && at <= now + PEG_WHISTLES)) return `A peg goes against one of the next ${PEG_WHISTLES} whistles.`;
  if (who === "you") ctx.seen("you");
  hang(nb(ctx), who, Math.floor(at), under);
  return null;
}
export function takeDownPeg(ctx: Ctx, who: string): void { const n = nb(ctx); n.pegs = n.pegs.filter((p) => p.who !== who); }
/** The board: the next six whistles, and under each heading the residents pegged for it. */
export function pegBoard(ctx: Ctx): { at: number; when: string; rows: Record<PegUnder, string[]> }[] {
  const st = ctx.state, n = nb(ctx), now = abs(st);
  const out: { at: number; when: string; rows: Record<PegUnder, string[]> }[] = [];
  for (let at = now + 1; at <= now + PEG_WHISTLES; at++) {
    const rows = { below: [], offices: [], mains: [], train: [] } as Record<PegUnder, string[]>;
    for (const p of n.pegs) if (p.at === at) rows[p.under].push(p.who);
    out.push({ at, when: dayHour(st, at), rows });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The carriage clock: one a town, from Lost Property. Never sold, never kept, only handed on; not to the same resident
// twice an era; it may be refused.

/** Residents who may be offered the clock now: not its holder, not anyone who has held it this era. */
export function clockEligible(ctx: Ctx): Resident[] {
  const st = ctx.state, c = nb(ctx).clock;
  const had = new Set(c.holders.filter((h) => h.era === st.clock.era).map((h) => h.who));
  return st.residents.filter((r) => r.id !== c.holder && !had.has(r.id));
}
export function offerClock(ctx: Ctx, from: string, to: string): string | null {
  const st = ctx.state, n = nb(ctx), c = n.clock;
  if (c.holder !== from) return "The clock is not yours to hand on.";
  if (c.offer) return `The clock is offered to ${nameOf(st, c.offer.to)} already.`;
  if (!clockEligible(ctx).some((r) => r.id === to)) return `${nameOf(st, to)} has had the clock this era. It cannot go to the same resident twice in an era.`;
  if (from === "you") ctx.seen("you");
  c.offer = { from, to, sent: abs(st), until: abs(st) + CLOCK_OFFER_WHISTLES };
  return null;
}
export function takeClock(ctx: Ctx, who: string): boolean {
  const st = ctx.state, c = nb(ctx).clock;
  if (!c.offer || c.offer.to !== who) return false;
  // Checked again at the taking: the rule holds whatever happened since the offer.
  if (c.holders.some((h) => h.era === st.clock.era && h.who === who)) { c.offer = null; return false; }
  if (who === "you") ctx.seen("you");
  if (c.offer.from !== "lost") did(ctx, c.offer.from, who, DID.clock, `handed ${whom(st, who)} the carriage clock`);
  c.holders.push({ who, from: c.offer.from, era: st.clock.era, shift: st.clock.shift });
  if (c.holders.length > 60) c.holders.splice(0, c.holders.length - 60);
  c.holder = who; c.since = abs(st); c.offer = null;
  return true;
}
export function refuseClock(ctx: Ctx, who: string): boolean {
  const c = nb(ctx).clock;
  if (!c.offer || c.offer.to !== who) return false;
  if (who === "you") ctx.seen("you");
  c.offer = null;
  return true;
}
/** Lost Property sends it out: to the person first, then to whoever looks in. */
function lostProperty(ctx: Ctx, rnd: () => number): void {
  const st = ctx.state, c = nb(ctx).clock;
  if (c.holder !== "lost" || c.offer) return;
  const can = clockEligible(ctx);
  // `since` is nought until Lost Property first sends it out; while it waits there, it marks the last sending.
  const firstTime = !c.holders.length && c.since === 0 && can.some((r) => r.id === "you");
  // Keeper four: the clock waits at Lost Property through a person's first days, so that a newcomer's first hour is not
  // asked about a carriage clock (two names in the first-hour count).
  if (firstTime && typeof st.flags["you.arrived"] === "number" && ctx.newcomer()) return;
  const to = firstTime ? "you" : pick(rnd, can.filter((r) => r.id !== "you" && ctx.present(r.id)))?.id;
  if (to) { c.offer = { from: "lost", to, sent: abs(st), until: abs(st) + CLOCK_OFFER_WHISTLES }; c.since = Math.max(1, abs(st)); }
}

// ---------------------------------------------------------------------------------------------------------------
// Deeds done for a resident: what OBLIGED may go on, and what the return report reads

/** Verbs of a deed done for someone: fetching their share, standing for their line, paying their fee. */
const HELP = /\b(fetched|stood|paid|relieved|filled|entered|carried|hauled|gave|handed|cast|covered|loaded|answered|signed|kept|placed|took up)\b/i;
const AGAINST = /\b(filed (on|against)|against|beat|took Line|lost|claims?)\b/i;
export function recordDone(ctx: Ctx, d: DoneFor): void {
  const n = nb(ctx);
  if (n.done.some((x) => x.key === d.key && x.for === d.for)) return;
  // Cut at a word, never inside one: a word cut short can read as a name ("a charted hal...").
  n.done.push(d.text.length > DONE_TEXT ? { ...d, text: `${d.text.slice(0, DONE_TEXT - 3).replace(/\s+\S*$/, "")}...` } : d);
  prune(n.done, KEEP.done);
}
/**
 * Whom a posted deed was done for, read off its print: a deed by one resident that names another (or another's crew)
 * with a helping verb, and nothing against them. Undefined when it was done for nobody in particular.
 */
export function doneForOf(st: WorldState, n: Notice, causeId: string | undefined): string | undefined {
  if (!causeId || !HELP.test(n.text) || AGAINST.test(n.text)) return undefined;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // What a report says was passed over names others who did something else (keeper two: "The 23-B short ticket went
  // to ox" made a Company ticket read as done for ox, and ox's crew stamped it OBLIGED).
  const body = n.text.replace(new RegExp(`^${esc(nameOf(st, causeId))} `), "").replace(/\s*Passed:[\s\S]*$/, "");
  const hit = st.residents.filter((r) => r.id !== causeId && (r.id !== "you" || st.player.name !== "you") && new RegExp(`(?<![A-Za-z0-9])${esc(r.name)}(?![A-Za-z0-9])`, "i").test(body));
  if (hit.length === 1) return hit[0]!.id;
  if (/\byour crew\b/i.test(n.text)) return st.player.crewId;
  const crew = st.crews.find((c) => c.id !== crewOf(st, causeId) && new RegExp(`\\bfor ${esc(c.name)}\\b`).test(n.text));
  return crew?.id;
}
/**
 * May `who` put OBLIGED on this deed: they are the one it was done for, or one of their crew. (Whether one of that crew
 * has put it already is `obligedBy`.)
 */
export function mayOblige(ctx: Ctx, key: string, who: string): boolean {
  const st = ctx.state;
  return nb(ctx).done.some((d) => d.key === key && d.by !== who && (d.for === who || d.for === crewOf(st, who) || mates(st, d.for, who)));
}
/** The crew a deed was done for: the crew itself when it was done for a whole crew, else the resident's crew. */
const forCrew = (st: WorldState, f: string): string | undefined => (st.crews.some((c) => c.id === f) ? f : crewOf(st, f));
/**
 * The records of the deed under `key` that `who`'s crew may oblige, with the same deed printed under other keys: one
 * carry is entered as the want it filled for the crew and as the trade notice for the resident, at the one whistle.
 * A deed is known by its doer, its whistle and the crew it was done for.
 */
function deedFor(ctx: Ctx, key: string, who: string): DoneFor[] {
  const st = ctx.state, crew = crewOf(st, who);
  if (!crew) return [];
  const done = nb(ctx).done;
  const heads = done.filter((d) => d.key === key && forCrew(st, d.for) === crew);
  return done.filter((d) => heads.some((x) => x === d || (x.by === d.by && x.abs === d.abs && forCrew(st, d.for) === crew)));
}
/**
 * Who of `who`'s crew has put OBLIGED on this deed (`who` themselves included), or null. One OBLIGED a crew a deed,
 * for the person and for every resident worked by rule.
 */
export function obligedBy(ctx: Ctx, key: string, who: string): string | null {
  const crew = crewOf(ctx.state, who);
  if (!crew) return null;
  for (const d of deedFor(ctx, key, who)) { const by = d.obliged?.[crew]; if (by) return by; }
  return null;
}
/** Enter OBLIGED from `who` on the deed (each record of it), so that nobody else of their crew puts one. */
export function markObliged(ctx: Ctx, key: string, who: string): void {
  const crew = crewOf(ctx.state, who);
  if (!crew) return;
  for (const d of deedFor(ctx, key, who)) (d.obliged ??= {})[crew] = who;
}
/** COMMENDED put this week by a resident. */
export function commendedThisWeek(ctx: Ctx, who: string): number {
  const c = nb(ctx).commended, wk = Math.floor(abs(ctx.state) / SHIFTS_PER_WEEK);
  if (c.week !== wk) { c.week = wk; c.n = {}; }
  return c.n[who] ?? 0;
}
export function countCommended(ctx: Ctx, who: string): void { commendedThisWeek(ctx, who); const c = nb(ctx).commended; c.n[who] = (c.n[who] ?? 0) + 1; }

// ---------------------------------------------------------------------------------------------------------------
// The lamp as crew-mates see it, and the return report

/** The day a lamp went out ("Tuesday"), or null while it is lit. Only a day: a card never shows an hour last seen. */
export function lampOutSince(ctx: Ctx, id: string): string | null {
  if (ctx.lampLit(id)) return null;
  const ls = ctx.lastSeen(id);
  if (!ls) return "";
  return dayOnly(ctx.state, (ls.era - 1) * SHIFTS_PER_ERA + ls.shift + LAMP_WHISTLES);
}
/** Is a deed one done for the person: for them, or for their crew. */
const forYou = (st: WorldState, d: DoneFor) => d.by !== "you" && (d.for === "you" || d.for === st.player.crewId);
/**
 * Watch the person's lamp. When it goes out, note when they were last seen; when they are back, put together the return
 * report: who did what for them or their crew while it was out. The lamp is lit only by a press of theirs that changes
 * state (never by a visit to a screen, never by anything settled at a whistle), so "back" is their first act in person.
 */
/**
 * While the person's lamp is out: what neighbours have done for them or their crew since it went out, so far. Reading it
 * is not a press, so it does not light the lamp; the first press does, and the return report is then made whole.
 */
export function awaySoFar(ctx: Ctx): ReturnReport | null {
  const st = ctx.state, n = nb(ctx);
  // Only a lamp that was lit can go out: a resident who has not yet pressed anything was never here to be away.
  if (ctx.lampLit("you") || typeof st.flags["you.arrived"] !== "number") return null;
  const from = Math.max(0, n.away ?? st.lamps?.you ?? 0);
  return { from, to: abs(st), lines: n.done.filter((d) => d.abs >= from && forYou(st, d)).slice(-10) };
}
export function watchLamp(ctx: Ctx): ReturnReport | null {
  const st = ctx.state, n = nb(ctx);
  if (!ctx.lampLit("you")) {
    // A resident whose first press is still to come (a town opened by ?skip, a letter not yet signed) has no lamp to have
    // gone out, and their first press makes no return report.
    if (n.away === null && typeof st.flags["you.arrived"] === "number") n.away = st.lamps?.you ?? 0;
    return null;
  }
  if (n.away === null) return null;
  const from = Math.max(0, n.away), to = abs(st);
  n.away = null;
  const lines = n.done.filter((d) => d.abs >= from && forYou(st, d)).slice(-10);
  n.returned = { from, to, lines };
  return n.returned;
}

// ---------------------------------------------------------------------------------------------------------------
// Understudies, at a whistle they look in

/** What an understudy asks for, by its habit. */
const ASK_BY_HABIT: Record<Resident["habit"], AskKind[]> = {
  hauler: ["crates", "bout"], keeper: ["bout", "card"], builder: ["crates", "signature"], delver: ["cage", "bout"], clerk: ["signature", "card"], punter: ["bout", "cage"],
};
const PEG_BY_HABIT: Record<Resident["habit"], PegUnder> = { hauler: "train", keeper: "mains", builder: "train", delver: "below", clerk: "offices", punter: "mains" };

/** A stamp an understudy puts, through the goals stamp book. */
export type StampFn = (to: string, from: string, kind: "OBLIGED" | "COMMENDED", key: string, text: string) => void;

/**
 * A crates slip to an understudy, at a whistle it looks in: sent when it holds the crates to spare (what its own pinned
 * want needs of that good is kept back), declined with the reason when it does not, or left to stand, by temperament.
 */
function answerCratesSlip(ctx: Ctx, r: Resident, sl: Slip, x: number): void {
  const d = decide(ctx, r, sl, x);
  if (d.act === "answer") answerSlip(ctx, sl.id, r.id);
  else if (d.act === "leave") leaveSlip(ctx, sl.id, r.id, d.why);
}
/**
 * The chance of a printed LEAVE IT from `of` on a slip from `asker`, at a look-in: LEAVE_CHANCE at regard 0, more as
 * regard falls, less as it rises, never under 0.03.
 */
export function leaveChance(ctx: Ctx, of: string, asker: string): number {
  let reg = 0;
  try { reg = ctx.regard(of, asker); } catch { reg = 0; }
  return Math.max(0.03, Math.min(0.4, LEAVE_CHANCE * (1 - LEAVE_PER_REGARD * reg)));
}
/** A chance leaned by what lies between two residents (ctx.lean), or the chance itself when the core has no lean. */
export function leaned(ctx: Ctx, p: number, of: string, toward: string): number {
  try { const x = ctx.lean(p, of, toward); return Number.isFinite(x) ? x : p; } catch { return p; }
}
/** What an understudy does with a slip at a look-in, on the die `x`: what it would do, and why when it declines. */
export interface Decision { act: "answer" | "leave" | "wait"; why?: string; answer: number; leave: number }
/**
 * How an understudy answers a slip at a whistle it looks in, on one die. Every chance is leaned by its regard for the
 * asker (ctx.lean): it does the thing below `answer`, prints LEAVE IT below `answer + leave`, and otherwise lets it
 * stand. Crates go by what it holds: with them to spare (its own pinned want's share kept back) it sends at CRATES_SEND
 * by temperament, leaned; without, it says no with the reason at CRATES_REFUSE, whatever lies between them. A place in
 * the cage or a second signature for an hour it will not be about is declined, with that reason. DOM-free, no effects.
 */
export function decide(ctx: Ctx, r: Resident, sl: Slip, x: number): Decision {
  const st = ctx.state, asker = sl.from;
  const leave = leaveChance(ctx, r.id, asker);
  const plain = (base: number): Decision => {
    const a = leaned(ctx, base, r.id, asker), l = Math.min(leave, Math.max(0, 1 - a));
    return { act: x < a ? "answer" : x < a + l ? "leave" : "wait", answer: a, leave: l };
  };
  if (sl.kind === "crates") {
    const m = (sl.ref ?? "").match(/^crates:(\w+):(\d+)/);
    const g = m?.[1] as Good | undefined, asked = Number(m?.[2]);
    if (!g || !GOODS.includes(g) || !(asked > 0)) return plain(ANSWER_CHANCE.crates);
    const t: Temper = r.temper ?? "steady", held = ctx.held(r.id, g), G = GOOD_LABEL[g];
    let pin: Want | null = null;
    try { pin = pinnedWant(ctx, r.id); } catch { pin = null; }
    // Only a want of their own keeps crates back: a pin on a slip (this one, or another neighbour's ask for the same good)
    // is the want of answering it, and the slip that is answered first has them.
    if (pin?.id.startsWith("goals.slip.")) pin = null;
    const pn = pin?.needs.find((nd) => nd.of === "crates" && nd.good === g);
    const keep = pn ? Math.min(held, pn.need) : 0;
    if (held - keep >= asked) { const a = leaned(ctx, CRATES_SEND[t], r.id, asker); return { act: x < a ? "answer" : "wait", answer: a, leave: 0 }; }
    const why = held <= 0 ? `${r.name} holds no ${G}.`
      : keep > 0 ? `${r.name} holds ${held} ${G} and needs ${keep} for ${wantFor(st, pin!, r.id)}.`
        : `${r.name} holds ${held} ${G}, not ${asked}.`;
    return { act: x < CRATES_REFUSE[t] ? "leave" : "wait", why, answer: 0, leave: CRATES_REFUSE[t] };
  }
  // An hour it will not keep is not promised: it says so (the pegs it hangs are only for hours it is about).
  const hour = Number((String(sl.ref ?? "").match(/^(?:cage|sig):(\d+)$/) ?? [])[1]);
  if ((sl.kind === "cage" || sl.kind === "signature") && Number.isInteger(hour) && hour > abs(st) && !willBeAbout(ctx, r.id, hour)) {
    return { act: "leave", why: `${r.name} is not about at ${dayHour(st, hour)}.`, answer: 0, leave: 1 };
  }
  return plain(ANSWER_CHANCE[sl.kind]);
}
/**
 * At the start of a whistle, before the places act for anyone (goals runs first): each understudy who looks in answers
 * the crates slips addressed to them, so that the crates they held when asked are not first sold, placed or carried off
 * by their own postings at that whistle. The other slips are answered after the places, in understudiesAct.
 */
export function answerCratesFirst(ctx: Ctx): void {
  const st = ctx.state, n = nb(ctx);
  for (const r of st.residents) {
    if (r.id === "you" || r.isPlayer || !ctx.present(r.id)) continue;
    const rnd = ctx.rng(`goals.nb.crates.${r.id}`);
    for (const sl of openTo(n, r.id)) if (sl.kind === "crates") answerCratesSlip(ctx, r, sl, rnd());
  }
}

/**
 * R10, a neighbour on the first day. Within FIRST_DAY_WHISTLES of the person's arrival, one crew-mate who looked in sends
 * them a slip by name, for a real need of theirs that week: a claim they filed and want stood (the yard sends that slip
 * itself when an understudy files, and it counts), crates a want of theirs is short of, a place in the cage at an hour
 * they go below, or a second signature on a night they go to the Offices (the last two by habit, and only for an hour at
 * which they will look in). Which crew-mate goes by need and temperament: a pinned want short of crates first, then the
 * keen before the steady before the weekly; which of a mate's needs is drawn. Only a good the newcomer can bring home in
 * one posting is asked for, one hold at most, and the slip names that posting, priced when read. If no crew-mate has
 * such a need, the keenest offers a bout on the town ground, which anyone can answer. Returns the slip sent, or null.
 */
export function firstDay(ctx: Ctx): Slip | null {
  const st = ctx.state, n = nb(ctx), now = abs(st);
  const arrived = st.flags["you.arrived"];
  if (typeof arrived !== "number" || n.firstDay !== null || now <= arrived) return null;
  if (now - arrived > FIRST_DAY_WHISTLES) { n.firstDay = ""; return null; }
  // A slip from a crew-mate since the person arrived (the yard's ask to stand, sent when a mate filed) is the day's,
  // so long as it is still open and will be when the first day is over. A stand slip for a hearing whose docket closes
  // at the next whistle would lapse before a newcomer had read it, and is no first slip.
  const had = n.slips.find((s) => s.to === "you" && s.sent >= arrived && !s.shut && mates(st, s.from, "you")
    && s.status === "open" && s.until > arrived + FIRST_DAY_WHISTLES);
  if (had) { n.firstDay = had.id; return null; }
  const rnd = ctx.rng("goals.nb.firstday");
  const box = firstOpenBox(ctx, "you") ?? ctx.boxes()[0]!;
  const offer = (g: Good) => { try { return homeOffers(ctx, "you", box, g)[0] ?? null; } catch { return null; } };
  const shortOf = (w: Want) => w.needs.filter((nd) => nd.of === "crates" && !!nd.good && nd.have < nd.need && !!offer(nd.good));
  const can = st.residents.filter((r) => r.id !== "you" && !r.isPlayer && mates(st, r.id, "you") && ctx.present(r.id) && !doorShut(n, "you", r.id));
  // The first whistle, within the slip's time, at which a crew-mate is about and `fits` it: the hour they go below, or
  // the night they go to the Offices. A slip for an hour is only sent for an hour they will keep.
  const about = (r: Resident, fits: (at: number) => boolean): number | null => {
    for (let at = now + 1; at < now + ASK_WHISTLES; at++) {
      const era = Math.floor(at / SHIFTS_PER_ERA) + 1;
      if (era === st.clock.era && fits(at) && looksIn(st, r, era, at % SHIFTS_PER_ERA)) return at;
    }
    return null;
  };
  type Need = { r: Resident; kind: AskKind; text: string; ref: string; until?: number; w?: Want; pinned: boolean; tie: number };
  const needs: Need[] = [];
  for (const r of can) {
    const tie = rnd();
    const ways: Omit<Need, "r" | "tie">[] = [];
    // Crates their own want is short of: the pinned want's, or one they choose by temperament (and then pin).
    if (!cannotSend(ctx, r.id, "you", "crates")) {
      let pin: Want | null = null, list: Want[] = [];
      try { pin = pinnedWant(ctx, r.id); list = wantsOf(ctx, r.id).filter((w) => !w.met && !w.id.startsWith("goals.slip.") && shortOf(w).length); } catch { list = []; }
      const own = !!pin && shortOf(pin).length > 0;
      const w = own ? pin! : chooseFor(ctx, r, list, rnd);
      const short = w ? shortOf(w) : [];
      if (w && short.length) {
        // Any good the want is short of that one posting brings home, not always its first.
        const nd = short[Math.floor(rnd() * short.length)]!, g = nd.good as Good;
        const asked = Math.min(HOLD, nd.need - nd.have), until = now + ASK_WHISTLES;
        const by = DAYS[Math.floor(((until - 1) % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]!;
        // The posting that would answer it is named, and priced when the slip is read (slipLines): a price frozen here goes stale.
        ways.push({ kind: "crates", text: `Crates wanted: ${asked} ${GOOD_LABEL[g]} for ${wantFor(st, w, r.id)}, by ${by}, for a favour.\n${POSTING_LINE}`,
          ref: `crates:${g}:${asked}:${w.id}`, until, w, pinned: own });
      }
    }
    // A place in the cage at the hour they go below (a delver, a punter), or a second signature on a night they go to the
    // Offices (a clerk, a builder): the asks their habit makes, for an hour they will be about.
    const asks = ASK_BY_HABIT[r.habit] ?? [];
    if (asks.includes("cage") && !cannotSend(ctx, r.id, "you", "cage")) {
      const at = about(r, () => true);
      if (at !== null) { const m = askText(ctx, "cage", { at }); ways.push({ kind: "cage", text: m.text, ref: m.ref!, pinned: false }); }
    }
    if (asks.includes("signature") && !cannotSend(ctx, r.id, "you", "signature")) {
      const at = about(r, (x) => x % SHIFTS_PER_DAY === 2);
      if (at !== null) ways.push({ kind: "signature", text: `A second signature wanted at the Offices, ${dayHour(st, at)}.`, ref: `sig:${at}`, until: at + 1, pinned: false });
    }
    // One of the mate's real needs, drawn.
    for (const way of ways) needs.push({ ...way, r, tie });
  }
  // Who comes round, and with which need, is drawn: the keen are likelier than the steady, the steady than the weekly,
  // and a want already pinned likelier than one picked for the slip.
  const weight = (x: Need) => (3 - TEMPER_ORDER[x.r.temper ?? "steady"]) * (x.pinned ? 2 : 1);
  const pick = needs.length ? (() => {
    let roll = rnd() * needs.reduce((a, x) => a + weight(x), 0);
    for (const x of needs) { roll -= weight(x); if (roll < 0) return x; }
    return needs[needs.length - 1]!;
  })() : undefined;
  let made: Slip | string;
  let from: Resident;
  if (pick) {
    from = pick.r;
    // The crew-mate pins the want it asks crates for, as a person asking for it would.
    if (pick.w && !pick.pinned) setPin(ctx, from.id, pick.w.id, pick.w.title);
    made = sendAsk(ctx, { from: from.id, to: "you", kind: pick.kind, text: pick.text, ref: pick.ref, ...(pick.until !== undefined ? { until: pick.until } : {}), by: "goals" });
  } else {
    const keen = can.filter((r) => !cannotSend(ctx, r.id, "you", "bout")).sort((a, b) => TEMPER_ORDER[a.temper ?? "steady"] - TEMPER_ORDER[b.temper ?? "steady"])[0];
    if (!keen) return null;
    from = keen;
    made = sendAsk(ctx, { from: from.id, to: "you", kind: "bout", by: "goals" });
  }
  if (typeof made === "string") return null;
  n.firstDay = made.id;
  // It is the crew-mate's slip of the week (pin.ts sendsSlip: about one a week).
  pins(ctx).sent[from.id] = { week: Math.floor(now / SHIFTS_PER_WEEK), n: 1 };
  return made;
}

export function understudiesAct(ctx: Ctx, yourDeeds: YourDeed[], stamp: StampFn): void {
  const st = ctx.state, n = nb(ctx), now = abs(st);
  firstDay(ctx);
  for (const r of st.residents) {
    if (r.id === "you" || r.isPlayer || !ctx.present(r.id)) continue;
    const rnd = ctx.rng(`goals.nb.${r.id}`);
    // A door plate is picked from the stock on the first whistle they look in.
    if (!n.plates[r.id]) n.plates[r.id] = DOOR_PLATES[Math.floor(rnd() * DOOR_PLATES.length)]!;
    // Slips addressed to them: do the thing, leave it, or let it stand. Crates were answered at the start of the whistle
    // (answerCratesFirst); one sent since waits for their next look in.
    for (const sl of openTo(n, r.id)) {
      const x = rnd();
      if (sl.kind === "crates") continue;
      const d = decide(ctx, r, sl, x);
      if (d.act === "answer") answerSlip(ctx, sl.id, r.id);
      else if (d.act === "leave") leaveSlip(ctx, sl.id, r.id, d.why);
    }
    // The clock: take it or refuse it if it is offered; hand it on now and then, likelier to one it stands well with.
    if (n.clock.offer?.to === r.id) { if (rnd() < leaned(ctx, CLOCK_TAKE, r.id, n.clock.offer.from)) takeClock(ctx, r.id); else refuseClock(ctx, r.id); }
    else if (n.clock.holder === r.id && !n.clock.offer && now - n.clock.since >= CLOCK_HOLD_MIN && rnd() < CLOCK_HAND_ON) {
      const to = pick(rnd, clockEligible(ctx).filter((x) => ctx.lampLit(x.id)), (x) => standing(ctx, r.id, x.id));
      if (to) offerClock(ctx, r.id, to.id);
    }
    hangOwnPeg(ctx, r, rnd);
    // A slip to a neighbour, about one a week by temperament, under the limits a person sends under, of the kind the
    // week calls for: crates when their pinned want is short of a good, a place in the cage or a second signature when
    // they are going below or to the Offices, otherwise what their habit asks. (A stand is sent by the yard when they
    // file a claim.) Whom it asks is drawn by how it stands with each lamp lit, 1 + regard (the person counts as anybody
    // does); crates first of those who hold them. It asks for nothing of one it stands well with, for a favour of others.
    if (sendsSlip(ctx, r, rnd)) {
      const want = pinnedShort(ctx, r.id);
      const trip = ctx.boxes().map((at) => ({ at, p: ctx.posting(r.id, at) })).find((x) => x.p?.kind === "below" || x.p?.kind === "offices");
      const kinds = ASK_BY_HABIT[r.habit];
      const kind: AskKind = want ? "crates" : trip ? (trip.p!.kind === "below" ? "cage" : "signature") : kinds[Math.floor(rnd() * kinds.length)]!;
      const good = want ?? GOODS[Math.floor(rnd() * GOODS.length)]!;
      // A place in the cage at an hour it will be about: the trip's, or one of the next six it looks in at.
      const hours = Array.from({ length: PEG_WHISTLES }, (_, i) => now + 1 + i).filter((at) => willBeAbout(ctx, r.id, at));
      const at = trip?.at ?? (hours.length ? hours[Math.floor(rnd() * hours.length)]! : null);
      // A second signature tonight is asked only on a night it will be at the Offices itself.
      const away = (kind === "cage" && at === null) || (kind === "signature" && !trip && !willBeAbout(ctx, r.id, nextTonight(now)));
      const to = away ? undefined : askWhom(ctx, r, kind, good, rnd);
      if (to) {
        const terms = standing(ctx, r.id, to.id) - 1 >= ASK_FREE_REGARD ? "nothing" : "favour";
        const made = askText(ctx, kind, { good, terms, at: at ?? now + 1 });
        const ref = kind === "signature" && trip ? `sig:${trip.at}` : made.ref;
        const text = kind === "signature" && trip ? `A second signature wanted at the Offices, ${dayHour(st, trip.at)}.` : made.text;
        sendAsk(ctx, { from: r.id, to: to.id, kind, text, ref, by: "goals" });
      }
    }
    // OBLIGED on a deed the person did for them or their crew, unless one of the crew has stamped it already (one a crew
    // a deed); COMMENDED, three a week, on a deed of the person's that concerned them or their crew or sounded on the
    // hooter, never on routine work. Both leaned by their regard for the person.
    for (const d of n.done) {
      if (d.by !== "you" || !(d.for === r.id || d.for === r.crewId || mates(st, d.for, r.id))) continue;
      if (now - d.abs > SHIFTS_PER_WEEK || obligedBy(ctx, d.key, r.id) || rnd() >= leaned(ctx, OBLIGE_CHANCE, r.id, "you")) continue;
      stamp("you", r.id, "OBLIGED", d.key, d.text);
    }
    const worth = yourDeeds.map((d) => ({ d, w: commendWeight(ctx, r, d) })).filter((x) => x.w > 0);
    if (worth.length && commendedThisWeek(ctx, r.id) < COMMENDED_A_WEEK && rnd() < leaned(ctx, COMMEND_CHANCE, r.id, "you")) {
      const d = pick(rnd, worth, (x) => x.w)!.d;
      stamp("you", r.id, "COMMENDED", d.key, d.t);
    }
  }
  lostProperty(ctx, ctx.rng("goals.nb.lost"));
}

/** How an understudy stands with a neighbour, as a weight for whom it picks: 1 + regard, never under 1. */
export function standing(ctx: Ctx, of: string, toward: string): number {
  let reg = 0;
  try { reg = ctx.regard(of, toward); } catch { reg = 0; }
  return 1 + Math.max(0, Number.isFinite(reg) ? reg : 0);
}
/** Whom an understudy sends a slip of this kind: a lamp lit it may send to, by standing; crates first of those holding them. */
export function askWhom(ctx: Ctx, r: Resident, kind: AskKind, good: Good, rnd: () => number): Resident | undefined {
  const st = ctx.state;
  const can = others(st, r.id).filter((x) => ctx.lampLit(x.id) && !cannotSend(ctx, r.id, x.id, kind));
  const holding = kind === "crates" ? can.filter((x) => ctx.held(x.id, good) >= CRATES_ASKED) : [];
  return pick(rnd, holding.length ? holding : can, (x) => standing(ctx, r.id, x.id));
}
/**
 * Hang a peg, at a whistle it will look in at and no other: join an hour someone else has pegged that it will be about
 * for, or one of its own trade. A delver or a clerk with no peg up hangs one at PEG_CHANCE_TRADE, the rest at PEG_CHANCE.
 */
export function hangOwnPeg(ctx: Ctx, r: Resident, rnd: () => number): void {
  const n = nb(ctx), now = abs(ctx.state);
  const own = n.pegs.some((p) => p.who === r.id && p.at > now);
  const chance = (r.habit === "delver" || r.habit === "clerk") && !own ? PEG_CHANCE_TRADE : PEG_CHANCE;
  if (rnd() >= chance) return;
  const near = n.pegs.filter((p) => p.who !== r.id && p.at > now && p.at <= now + PEG_WHISTLES && willBeAbout(ctx, r.id, p.at));
  const join = near.length && rnd() < 0.5 ? near[Math.floor(rnd() * near.length)]! : null;
  if (join) { hang(n, r.id, join.at, join.under); return; }
  const hours = Array.from({ length: PEG_WHISTLES }, (_, i) => now + 1 + i).filter((at) => willBeAbout(ctx, r.id, at));
  if (hours.length) hang(n, r.id, hours[Math.floor(rnd() * hours.length)]!, PEG_BY_HABIT[r.habit]);
}
/** One of the person's deeds as the commending understudy reads it (rules.ts yourRecentDeeds). */
export interface YourDeed { key: string; t: string; who?: string; for?: string; k?: string; p?: string; hooter?: boolean; routine?: boolean }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const says = (text: string, word: string) => !!word && new RegExp(`(?<![A-Za-z0-9-])${esc(word)}(?![A-Za-z0-9-])`, "i").test(text);
/**
 * Whether, and how much, a deed of the person's is one this understudy would commend: 0 for routine Company work or a
 * deed that concerned nobody it knows; otherwise a weight, highest for one done for it or its crew. It concerned them
 * when it was done for them or their crew, or names them, their crew, a line their crew holds or a want of their own.
 * A deed that sounded on the hooter is the town's news, and any understudy may commend it.
 */
export function commendWeight(ctx: Ctx, r: Resident, d: YourDeed): number {
  const st = ctx.state;
  if (d.routine) return 0;
  if (d.for && (d.for === r.id || d.for === r.crewId || mates(st, d.for, r.id))) return 3;
  const crew = st.crews.find((c) => c.id === r.crewId);
  const touches = says(d.t, r.name) || (!!crew && says(d.t, crew.name)) || st.lines.some((l) => l.holder === r.crewId && says(d.t, l.id));
  // A deed against them or their crew (a claim on their line, a fight their machine lost) is not one they commend.
  if (touches) return AGAINST.test(d.t) ? 0 : 2;
  let w: Want | null = null;
  try { w = pinnedWant(ctx, r.id); } catch { w = null; }
  if (w && !w.id.startsWith("goals.slip.") && w.title.length > 6 && d.t.toLowerCase().includes(wantFor(st, w, r.id).toLowerCase())) return 2;
  return d.hooter ? 1 : 0;
}
