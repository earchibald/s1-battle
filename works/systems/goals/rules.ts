/**
 * Goals: the docket, the Shift Report, the personal ambition, the Induction card, stamps and the Register.
 * DOM-free. Everything here runs under Node (scripts/works-goals-check.ts drives it through a real World).
 */
import { EV, MOD, deedNotice } from "../../core/keys";
import {
  GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, WEEKS_PER_ERA,
  type Ctx, type DocketLine, type Notice, type Resident, type WorldState,
} from "../../core/types";
// The one thing taken from the kit: toast, which returns at once when there is no page.
import { toast } from "../../ui/kit";
import { printedWords, type Printed } from "../../engine/printed";
import type { Kind } from "../../engine/api";
import {
  ASK_KINDS, COMMENDED_A_WEEK, DID, answerCratesFirst, boutsBetween, machineFor, commendedThisWeek, countCommended, dayHour, dayOnly, did, doneForOf, doorShut, lampOutSince, lapse, markObliged, mayOblige, nb, nameOf, obligedBy,
  nowAbs, openFrom, openTo, recordDone, sendAsk, understudiesAct, watchLamp, whose as possessive, type AskKind, type Slip, type YourDeed,
} from "./neighbours";
import { noteOffers, offers, settleOffers, type OfferNote } from "./sheet";
import { PAID_BOX, inbox, pinNote, pinOf, pins, progressText, subscribePins, sweepPins, tellPassed, tellYou, wantsOf } from "./pin";

/**
 * Two stamps (neighbours.md). OBLIGED goes on a deed only from the resident it was done for or one of their crew, and
 * once from that crew: when one of them has put it, the others may not. COMMENDED, three a week, on any deed in the log. A stamp is thanks and buys nothing. NOTED is cut.
 */
export const STAMPS = ["OBLIGED", "COMMENDED"] as const;
export type Stamp = (typeof STAMPS)[number];
/** Where a line of the Shift Report goes. Hooters lead, then yours, your crew's, the town's, the Company's. */
export type Group = "hooter" | "yours" | "crew" | "town" | "company";
export const GROUP_ORDER: Group[] = ["hooter", "yours", "crew", "town", "company"];

export interface ReportItem {
  /** Text, cause (as printed), place, kind. */
  t: string; c: string; p?: string; k?: string;
  g: Group;
  /** Stable key for stamping: era.shift.hash(text). */
  key: string;
  /** Resident id when a resident other than the player caused it (it can then be stamped). */
  who?: string;
  /** Resident or crew id the deed was done for, when it was done for someone: who may put OBLIGED on it. */
  for?: string;
}
export interface Snap { credits: number; brass: number; tape: number; crates: number; charge: number }
export interface Report {
  era: number; shift: number; items: ReportItem[]; prev: Snap; now: Snap;
  /** Monday 06.00 only: the week in the town. */ week?: { t: string; who?: string }[];
  /** What the person's posting for this whistle was (the place's own notice says what it did). */
  yours?: string;
  /** One line for each thing that happened because of an offer passed over (keeper three, R4). No line, no heading. */
  passed?: string[];
  /** Under YOURS after the posting: what a slip did (its place's own sentence), that one lapsed or was declined, a pinned want met or gone. */
  notes?: string[];
}
/** Stamps counted by kind. Lower case, so that another system reads `stamps[id].given.obliged` without this file's types. */
export interface Exchanged { obliged: number; commended: number }
/** What has passed between you and one neighbour in stamps, since the town began. The Audit does not clear it. */
export interface StampBook { given: Exchanged; got: Exchanged }
/** The person's stamps in one era, both ways, counted as they are put: the log keeps only its last entries. */
export interface EraStamps { era: number; given: Exchanged; got: Exchanged }
/** One neighbour's era, counted from the events they cause. Reset when the era turns; `past` keeps a line of each. */
export interface Tally {
  /** Holds carried on postings (EV.runSold, the old name), and what they paid. */ runs: number; runCr: number; /** Kept for old tallies; the day sheet has one road. */ roads: Record<string, number>; wants: number;
  crates: number; tops: string[];
  insets: number[]; officials: number; bosses: string[]; hands: number; woke: string[]; cleared: string[];
  visits: number; shown: number; paper: number; rooms: Record<string, number>; strong: string[];
  bets: number; staked: number; back: number;
  claims: number; took: string[]; stood: number; held: number;
  founded: string[];
  /** Commended stamps you put on their lines this era: entered on their card. */
  commended: number;
}
export interface Person {
  era: number; t: Tally;
  /** One line for each era gone by, newest last (three kept). */
  past: string[];
  /** The machine last seen under their name on the calendar. */
  machine?: { name: string; kind: string; points?: number };
  /** Between you, since the town began: fights with your crew's machine on the other side, and your slips on their fights. */
  met: { fights: number; won: number; slips: number; paid: number; /** The last few hearings between you, for the card. */ list?: MetFight[] };
}
export interface MetFight { era: number; shift: number; title: string; ours: string; theirs: string; won: boolean; seconds: number; mine: boolean }

export interface AmbState {
  era: number;
  /** Ids offered this era, in order. */
  offered: string[];
  pick: string | null;
  /** Ids kept (finished) this era. */
  kept: string[];
  /** Absolute shift the current pick was taken. */
  started: number;
  /** Steps done on the current pick; never goes down. */
  stepsDone: number;
  n: Record<string, number>;
  sets: Record<string, string[]>;
}
export interface CameIn { era: number; shift: number; who: string; stamp: Stamp; text: string }
/** One stamp put by one resident on another's line, as other systems read it. */
export interface StampEntry { to: string; from: string; kind: Stamp; era: number; shift: number; /** The deed it went on. */ key?: string }
export interface GoalsSlice {
  v: 2;
  marker: { len: number; shift: number; text: string } | null;
  snap: Snap | null;
  reports: Report[];
  amb: AmbState;
  /** Induction row id -> absolute shift it was done (and paid). */
  ind: Record<string, number>;
  /** The claim fee the claim row refunded when it was ticked: 0 when the claim was filed free. */
  claimRefund?: number;
  inducted: boolean;
  /** Notice key -> stamps you put on it (so that a line is stamped once with each). */
  put: Record<string, Stamp[]>;
  /**
   * Resident id -> stamps exchanged with them: `given` are yours on their lines, `got` are theirs on yours.
   * Other systems may read this (`state.places.goals.stamps[residentId].given.obliged`); only this one writes it.
   */
  stamps: Record<string, StampBook>;
  /**
   * Every stamp put, one entry each, oldest first, the last 120 kept: `{ to, from, kind, era, shift }`. `to` and `from`
   * are resident ids ("you" for the player); `kind` is "OBLIGED" | "COMMENDED"; `shift` is the shift of the
   * era it was put in. Other systems may read it (`state.places.goals.stampLog`); only this one writes it.
   * It is a window, not a count: the count is `stamps` (by resident, since the town began) and `stampsByEra`.
   */
  stampLog: StampEntry[];
  /** The person's stamps counted by era, given and got, never trimmed by the log's window; the last four eras kept. */
  stampsByEra?: EraStamps[];
  cameIn: CameIn[];
  /** Resident id -> their era as the events told it, their machine, and what stands between you. */
  people: Record<string, Person>;
  /** Fixture ids and slip ids already counted into `people[..].met`. */
  seenFx: string[];
  seenSlips: string[];
  /** Docket lines seen at the last visit, for the marks, and the absolute shift of that visit. */
  seen: string[];
  seenAt: number;
  demo?: boolean;
  /**
   * The absolute whistle of the person's first act in person: the first press that lit their lamp (signing the letter,
   * a posting, a spend). The Induction card runs from it, not from the calendar. A look at a screen is not a visit.
   */
  firstVisit?: number;
  /** What the day sheet offered for each box, kept until its whistle for the report's PASSED lines. */
  offers?: Record<string, OfferNote[]>;
}

// ---------------------------------------------------------------------------------------------------------------
// Small helpers

const noStamps = (): Exchanged => ({ obliged: 0, commended: 0 });
const stampKey = (k: Stamp) => k.toLowerCase() as keyof Exchanged;

export function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export const absShift = (st: WorldState, era = st.clock.era, shift = st.clock.shift) => (era - 1) * SHIFTS_PER_ERA + shift;
export const isYou = (st: WorldState, who: unknown) => who === "you" || (typeof who === "string" && who === st.player.name);

// ---------------------------------------------------------------------------------------------------------------
// The player's name. A new hand is "you" on the books until the letter of engagement is signed; the id stays "you".

export const SIGN_MAX = 12;
const SIGN_NAMES = ["kit", "joss", "alba", "ned", "wyn"];
/** Words a notice or a cause may open with: signed as a name they would file other people's news under YOURS. */
const SIGN_TAKEN = ["you", "your", "yours", "the", "a", "an", "no", "none", "nobody", "town", "company", "chest", "crew", "gang", "line", "level", "mains", "lot"];
export const isSigned = (st: WorldState) => st.player.name !== "you";
/** What a typed name is cut down to: letters only, lower case like every other resident, twelve at most. */
export function cleanName(raw: string): string { return raw.toLowerCase().replace(/[^a-z]/g, "").slice(0, SIGN_MAX); }
/** The name already written on the dotted line: one of a short list, picked by the town's seed. */
export function suggestedName(st: WorldState): string {
  const free = SIGN_NAMES.filter((n) => !st.residents.some((r) => r.id !== "you" && r.name === n));
  return free[Math.abs(Math.floor(st.seed)) % Math.max(1, free.length)] ?? "kit";
}
/** Why a name cannot be signed, or null when it can. */
export function nameFault(st: WorldState, name: string): string | null {
  if (!name) return "Sign with a name of one to twelve letters.";
  if (SIGN_TAKEN.includes(name)) return `The Company cannot file a hand under "${name}". Sign another name.`;
  if (st.residents.some((r) => r.id !== "you" && r.name.toLowerCase() === name)) return `There is a ${name} on the books of ${st.town.name} already. Sign another name.`;
  return null;
}
/** Sign the letter: the name goes on the player's record and on the resident whose id is "you". Once only. */
export function signLetter(ctx: Ctx, raw: string): string | null {
  const st = ctx.state;
  if (isSigned(st)) return `The letter is signed: ${st.player.name}.`;
  const name = cleanName(raw);
  const fault = nameFault(st, name);
  if (fault) return fault;
  st.player.name = name;
  const me = st.residents.find((r) => r.id === "you");
  if (me) me.name = name;
  // Signing is a press that changes state: it lights the lamp, and it is the first act in person.
  ctx.seen("you");
  notePress(ctx, true);
  return null;
}
/**
 * A notice about the player's own deed, as it is read back to them: "kit filed a claim" reads "You filed a claim" and
 * "kit's Induction card" reads "Your Induction card". Only a past tense is turned ("kit raises a charter" is left).
 */
const PAST = /^(\w+ed|came|kept|took|threw|met|put|gave|rode|rang|held|made|drew|stood|beat|sent|paid|bought|got|ran|sold|won|lost|went|brought|hit|cut|left|lit|rose|saw|found|broke|wore|were|have)$/;
const WERE: Record<string, string> = { was: "were", has: "have" };
export function toYou(st: WorldState, text: string): string {
  let out = text.replace(/(^|[.:] )you /g, "$1You ");
  if (!isSigned(st)) return out;
  const n = st.player.name.replace(/[^a-z]/gi, "");
  if (!n) return out;
  out = out.replace(new RegExp(`(^|[.:] )${n}'s `, "g"), "$1Your ");
  return out.replace(new RegExp(`(^|[.:] )${n} (\\w+)`, "g"), (all: string, lead: string, verb: string) => {
    const v = WERE[verb] ?? verb;
    return PAST.test(v) ? `${lead}You ${v}` : all;
  });
}
/** A name from the Register or a list as a reader sees it: an entry made before the letter was signed says "you". */
export function shownWho(st: WorldState, who: string): string {
  return isSigned(st) ? who.replace(/\byou\b/g, st.player.name) : who;
}
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WHISTLE_AT = ["06.00", "14.00", "22.00"];
/** "Tue 14.00" for a shift in the current era. */
export function shortWhen(shift: number): string {
  const d = Math.floor((shift % SHIFTS_PER_WEEK) / 3), w = shift % 3;
  return `${DAY_SHORT[d]} ${WHISTLE_AT[w]}`;
}
/** "Week 3, Tue 14.00" */
export function weekWhen(shift: number): string { return `Week ${Math.floor(shift / SHIFTS_PER_WEEK) + 1}, ${shortWhen(shift)}`; }
/** "Tue 14.00" for a shift in the week now running; "Mon 14.00, Week 2" for one in another, so that next Monday is not read as today. */
export function whenFrom(st: WorldState, shift: number): string {
  const wk = Math.floor(shift / SHIFTS_PER_WEEK);
  return wk === Math.floor(st.clock.shift / SHIFTS_PER_WEEK) ? shortWhen(shift) : `${shortWhen(shift)}, Week ${wk + 1}`;
}
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
export function crates(st: WorldState): number { return GOODS.reduce((a, g) => a + (st.player.store[g] ?? 0), 0); }
function snap(st: WorldState): Snap {
  return { credits: st.player.credits, brass: st.player.brass, tape: st.player.punchTape, crates: crates(st), charge: st.player.charge };
}

export function newSlice(st: WorldState): GoalsSlice {
  const last = st.notices[st.notices.length - 1];
  return {
    v: 2,
    marker: last ? { len: st.notices.length, shift: last.shift, text: last.text } : { len: 0, shift: 0, text: "" },
    snap: snap(st),
    reports: [],
    amb: freshAmb(st),
    ind: {}, inducted: false, put: {}, stamps: {}, stampLog: [], cameIn: [], people: {}, seenFx: [], seenSlips: [], seen: [], seenAt: -1,
  };
}
export function slice(ctx: Ctx): GoalsSlice {
  const s = ctx.place<GoalsSlice>("goals", () => newSlice(ctx.state));
  // A slice from the stub ({}) or another shape is begun again.
  if (s.v !== 2) Object.assign(s, newSlice(ctx.state));
  if (!Array.isArray(s.stampLog)) s.stampLog = [];
  if (!Array.isArray(s.stampsByEra)) s.stampsByEra = [];
  return s;
}
/** Enter a stamp in the log other systems read, keeping the last 120, and count it in the era's tally. */
function logStamp(ctx: Ctx, to: string, from: string, kind: Stamp, key?: string): void {
  const s = slice(ctx), st = ctx.state;
  s.stampLog.push({ to, from, kind, era: st.clock.era, shift: st.clock.shift, ...(key ? { key } : {}) });
  if (s.stampLog.length > 120) s.stampLog.splice(0, s.stampLog.length - 120);
  const eras = (s.stampsByEra ??= []);
  let e = eras.find((x) => x.era === st.clock.era);
  if (!e) { e = { era: st.clock.era, given: noStamps(), got: noStamps() }; eras.push(e); if (eras.length > 4) eras.splice(0, eras.length - 4); }
  if (isYou(st, from)) e.given[stampKey(kind)]++;
  else if (isYou(st, to)) e.got[stampKey(kind)]++;
  // A stamp is thanks, and stands between the two: the stamper did something for the deed's doer.
  did(ctx, from, to, DID.stamp, `stamped ${possessive(st, to)} deed ${kind}`);
}
/** The stamps exchanged with one resident (made on first use). */
export function stampBook(ctx: Ctx, id: string): StampBook { return (slice(ctx).stamps[id] ??= { given: noStamps(), got: noStamps() }); }
const sumOf = (e: Exchanged) => (e.obliged || 0) + (e.commended || 0);

// ---------------------------------------------------------------------------------------------------------------
// Notices, dated by era (a Notice carries only its shift, which restarts at each Audit)

export interface Dated { n: Notice; era: number; idx: number; age: number }
/** Notices newest first, each with the era it was posted in and its age in shifts. */
export function dated(st: WorldState, limit = Infinity): Dated[] {
  const out: Dated[] = [];
  let era = st.clock.era, prev = Infinity;
  for (let i = st.notices.length - 1; i >= 0 && out.length < limit; i--) {
    const n = st.notices[i]!;
    if (n.shift > prev) era -= 1;
    prev = n.shift;
    out.push({ n, era, idx: i, age: (st.clock.era - era) * SHIFTS_PER_ERA + st.clock.shift - n.shift });
  }
  return out;
}
export const noticeKey = (era: number, n: Notice) => `${era}.${n.shift}.${hash(n.text)}`;

/** Who a notice names as its cause, and which group of the Shift Report it belongs in. */
export function classify(st: WorldState, n: Notice): { g: Group; c: string; who?: string } {
  const raw = (n.cause ?? "").trim();
  const youCrew = st.player.crewId;
  const byWord = (s: string): Resident | undefined => {
    const low = s.toLowerCase();
    const exact = st.residents.find((r) => r.id === s || r.name.toLowerCase() === low);
    if (exact) return exact;
    // "sol of Branch 31", "mott, Branch 12": the name leads. The player's signed name must match as written, so that a
    // cause such as "The lot" is never read as a hand who signed "the".
    const first = s.split(/[\s,]+/)[0] ?? "";
    return st.residents.find((r) => (r.isPlayer || r.id === "you" ? r.name === first : r.name.toLowerCase() === first.toLowerCase()));
  };
  let label = raw, g: Group = "company", who: string | undefined;
  if (!raw) {
    const first = n.text.split(" ")[0] ?? "";
    const r = byWord(first);
    // A notice that names nobody and opens by addressing the reader ("You are Mayor.", "Your kitchen is fitted out.") is theirs.
    if ((r && isYou(st, r.id)) || /^(you|your)$/i.test(first)) { label = st.player.name; g = "yours"; }
    else label = "The Company";
  } else {
    const r = byWord(raw);
    const crew = st.crews.find((c) => c.id === raw || c.name.toLowerCase() === raw.toLowerCase());
    if (r) {
      if (r.isPlayer || r.id === "you") g = "yours";
      else { g = r.crewId === youCrew ? "crew" : "town"; who = r.id; }
    } else if (crew) g = crew.id === youCrew ? "crew" : "town";
    else if (/town|clerk of works|treasurer|marshal|mayor|street|meeting|chest|gatehouse|subscri/i.test(raw) && !/company/i.test(raw)) g = "town";
    else g = "company";
    // A result from the Tote or the town ground that is about the player's slip or machine is the player's news.
    const shed = (st.places as Record<string, any>).lines?.shed?.name as string | undefined;
    const mine = [st.player.bot?.name, shed].filter((x): x is string => !!x);
    if (!r && !crew && (/\byour (bets?|slip|double|treble|stake|claim|machine)\b/i.test(n.text) || mine.some((m) => n.text.includes(m)))) g = "yours";
  }
  if (n.kind === "hooter") g = "hooter";
  return { g, c: label, who };
}

/** Index in state.notices of the first notice not yet reported. */
function startIndex(st: WorldState, s: GoalsSlice): number {
  const m = s.marker;
  if (!m || m.len === 0) return 0;
  const at = st.notices[m.len - 1];
  if (at && at.text === m.text && at.shift === m.shift) return m.len;
  for (let i = st.notices.length - 1; i >= 0; i--) {
    const n = st.notices[i]!;
    if (n.text === m.text && n.shift === m.shift) return i + 1;
  }
  return 0;
}
function setMarker(st: WorldState, s: GoalsSlice): void {
  const last = st.notices[st.notices.length - 1];
  s.marker = last ? { len: st.notices.length, shift: last.shift, text: last.text } : { len: 0, shift: 0, text: "" };
}

/** Build the Shift Report for the shift just ended: every notice since the last report, grouped. Call after a whistle. */
export function buildReport(ctx: Ctx): Report {
  const st = ctx.state, s = slice(ctx);
  const start = startIndex(st, s);
  const eraOf = new Map<number, number>();
  for (const d of dated(st, st.notices.length - start)) eraOf.set(d.idx, d.era);
  const items: ReportItem[] = [];
  for (let i = start; i < st.notices.length; i++) {
    const n = st.notices[i]!;
    const era = eraOf.get(i) ?? st.clock.era;
    const k = classify(st, n);
    const key = noticeKey(era, n);
    // A deed done for someone is entered as such: they or their crew may put OBLIGED on it, and the return report reads it.
    const by = k.who ?? (k.g === "yours" ? "you" : undefined);
    const forId = n.place === "goals" || !deedNotice(n.place, n.text) ? undefined : doneForOf(st, n, by);
    if (forId && by) recordDone(ctx, { key, by, for: forId, text: n.text, abs: absShift(st, era, n.shift) });
    items.push({ t: n.text, c: k.c, p: n.place, k: n.kind, g: k.g, key, who: k.who, ...(forId ? { for: forId } : {}) });
  }
  // The day sheet: what the posting for this whistle did, and what came of the offers passed. Trade's own notice of
  // your posting is that same YOURS line: it is said once, as YOURS. What trade's notice says went to others ("the 7-C
  // short waybill went to peg") is not a consequence of anything the person passed, and is not printed (R4).
  const settled = settleOffers(ctx, nowAbs(st));
  const bot = st.player.bot.name;
  const echo = items.findIndex((it) => it.p === "trade" && it.g === "yours" && it.t.startsWith(`${bot} `) && settled.yours.startsWith(`${bot} `));
  if (echo >= 0) items.splice(echo, 1);
  // A posting another place settled (the town's carry home, a hearing) has only its box's label to go on; where that
  // place said what the machine did, its line is the YOURS line, said once.
  else if (settled.yours.startsWith(`${bot}: `)) {
    const said = items.findIndex((it) => it.g === "yours" && it.t.startsWith(`${bot} `));
    if (said >= 0) { settled.yours = items[said]!.t; items.splice(said, 1); }
  }
  const box = inbox(ctx);
  settled.passed.push(...box.passed.splice(0));
  const notes = box.yours.splice(0).map((x) => (x.pin ? pinNote(ctx, x.text) : x.text));
  items.sort((a, b) => GROUP_ORDER.indexOf(a.g) - GROUP_ORDER.indexOf(b.g));
  // A long report keeps every hooter and every line of yours and your crew's; the town and the Company are trimmed.
  const kept: ReportItem[] = [];
  const per: Record<string, number> = {};
  for (const it of items) {
    per[it.g] = (per[it.g] ?? 0) + 1;
    if ((it.g === "town" || it.g === "company") && per[it.g]! > 14) continue;
    kept.push(it);
  }
  const now = snap(st);
  const rep: Report = { era: st.clock.era, shift: st.clock.shift, items: kept, prev: s.snap ?? now, now };
  rep.yours = settled.yours;
  if (settled.passed.length) rep.passed = [...new Set(settled.passed)];
  if (notes.length) rep.notes = notes;
  if (st.clock.shift % SHIFTS_PER_WEEK === 0 && (st.clock.shift > 0 || st.clock.era > 1)) { const wk = weekInTown(st); if (wk.length) rep.week = wk; }
  s.reports.push(rep);
  if (s.reports.length > 8) s.reports.splice(0, s.reports.length - 8);
  s.snap = now;
  setMarker(st, s);
  return rep;
}
/**
 * Which report the screen shows: `nav.back` reports before the newest. When a new report has come since the screen last
 * looked (a whistle was sounded), the screen goes back to the newest: a visit always opens on the report just made.
 */
export function viewReport(reports: Report[], nav: { back: number; latest: string }): Report | undefined {
  const last = reports[reports.length - 1];
  if (!last) return undefined;
  const key = `${last.era}.${last.shift}`;
  if (nav.latest !== key) { nav.latest = key; nav.back = 0; }
  nav.back = Math.max(0, Math.min(nav.back, reports.length - 1));
  return reports[reports.length - 1 - nav.back];
}
export function countByGroup(rep: Report): Record<Group, number> {
  const out = { hooter: 0, yours: 0, crew: 0, town: 0, company: 0 } as Record<Group, number>;
  for (const it of rep.items) out[it.g]++;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Stamps

/**
 * Why the person may not put this stamp on this deed, or null. OBLIGED only on a deed done for them or their crew;
 * COMMENDED on any neighbour's deed in the log, three a week. Once per stamp per deed; never on their own. One OBLIGED
 * a crew a deed: once a crew-mate has put it, the person may not.
 */
export function stampFault(ctx: Ctx, item: { key: string; who?: string; p?: string; t?: string }, stamp: Stamp): string | null {
  const s = slice(ctx);
  if (!STAMPS.includes(stamp)) return "The Company issues two stamps, OBLIGED and COMMENDED.";
  if (!isDeed(item)) return item.p === "tote" ? "A stamp goes on a deed. A bet is not one." : "A stamp goes on a deed. An entry or a booking is not one.";
  if (!item.who || isYou(ctx.state, item.who)) return "A stamp goes on a neighbour's deed.";
  if ((s.put[item.key] ?? []).includes(stamp)) return `It is stamped ${stamp} already.`;
  if (stamp === "OBLIGED" && !mayOblige(ctx, item.key, "you")) return "OBLIGED goes on a deed done for you or your crew.";
  if (stamp === "OBLIGED") { const by = obligedBy(ctx, item.key, "you"); if (by) return isYou(ctx.state, by) ? "You have stamped it OBLIGED already." : `${nameOf(ctx.state, by)} has stamped it OBLIGED for your crew.`; }
  if (stamp === "COMMENDED" && commendedThisWeek(ctx, "you") >= COMMENDED_A_WEEK) return `You have put ${COMMENDED_A_WEEK} COMMENDED this week. The next goes on Monday.`;
  return null;
}
/** The person stamps a neighbour's deed. A stamp is thanks and buys nothing. */
export function putStamp(ctx: Ctx, item: { key: string; who?: string; p?: string; t?: string }, stamp: Stamp): boolean {
  const s = slice(ctx);
  if (stampFault(ctx, item, stamp)) return false;
  const who = item.who!;
  (s.put[item.key] ??= []).push(stamp);
  stampBook(ctx, who).given[stampKey(stamp)]++;
  logStamp(ctx, who, "you", stamp, item.key);
  if (stamp === "OBLIGED") markObliged(ctx, item.key, "you");
  if (stamp === "COMMENDED") { person(ctx, who).t.commended++; countCommended(ctx, "you"); }
  ctx.seen("you");
  const keys = Object.keys(s.put);
  if (keys.length > 80) for (const k of keys.slice(0, keys.length - 80)) delete s.put[k];
  return true;
}

/**
 * An understudy, at a whistle it looks in, stamps a deed of the person's: OBLIGED on one done for it or its crew,
 * COMMENDED (three a week) on one that concerned it or its crew or sounded on the hooter (neighbours.ts commendWeight),
 * never on routine Company work. Under the rules the person stamps under. It comes in on the docket with
 * the resident's name, and as a small line in the Shift Report.
 */
export function understudyStamp(ctx: Ctx, to: string, from: string, kind: Stamp, key: string, text: string): void {
  const st = ctx.state, s = slice(ctx);
  const r = st.residents.find((x) => x.id === from);
  // One stamp a resident a deed (fix5, play5: one carry stamped two or three times). A carry is printed more than once
  // (the yard's or trade's notice, the want it filled), each under a key of its own: a deed is known by the whistle it
  // was done at, and a resident who has stamped one of the person's deeds at that whistle stamps nothing more of it.
  const at = deedWhistle(ctx, key);
  if (!r || to !== "you" || s.stampLog.some((e) => e.from === from && e.to === "you" && (e.key === key || (at !== null && !!e.key && deedWhistle(ctx, e.key) === at)))) return;
  // One OBLIGED a crew a deed: once one of its crew has put it, the others do not.
  if (kind === "OBLIGED" && (!mayOblige(ctx, key, from) || obligedBy(ctx, key, from))) return;
  if (kind === "COMMENDED") { if (commendedThisWeek(ctx, from) >= COMMENDED_A_WEEK) return; countCommended(ctx, from); }
  const short = text.length > 70 ? `${text.slice(0, 67).replace(/\s+\S*$/, "")}...` : text;
  ctx.notice(`${r.name} stamped it ${kind}: ${short}`, { cause: r.name, place: "goals", kind: "report" });
  s.cameIn.push({ era: st.clock.era, shift: st.clock.shift, who: r.name, stamp: kind, text: short });
  if (s.cameIn.length > 30) s.cameIn.splice(0, s.cameIn.length - 30);
  stampBook(ctx, from).got[stampKey(kind)]++;
  logStamp(ctx, "you", from, kind, key);
  if (kind === "OBLIGED") markObliged(ctx, key, from);
}
/** The whistle a deed was done at, "era.shift", from its key: a notice's key carries it; a done record's is looked up. */
function deedWhistle(ctx: Ctx, key: string): string | null {
  const m = key.match(/^(\d+)\.(\d+)\./);
  if (m) return `${m[1]}.${m[2]}`;
  const d = nb(ctx).done.find((x) => x.key === key);
  return d ? `${Math.floor(d.abs / SHIFTS_PER_ERA) + 1}.${d.abs % SHIFTS_PER_ERA}` : null;
}
/**
 * The person's own deeds in the last three reports, for neighbours to commend. A stamp goes on a deed: the Tote's
 * notices are bets struck and settled, and a bet is nobody's deed (fixer2: a lost bet came back COMMENDED).
 */
export function yourRecentDeeds(ctx: Ctx): YourDeed[] {
  const st = ctx.state, s = slice(ctx), bot = st.player.bot?.name ?? "";
  const mine: { who?: string; at?: number; kind?: string }[] = Array.isArray((st.places as Record<string, any>).trade?.mine) ? (st.places as Record<string, any>).trade.mine : [];
  // A deed that sounded on the hooter is the person's when they caused it or it opens with them.
  const yoursOnHooter = (it: ReportItem) => it.g === "hooter" && !it.who && (it.c === st.player.name || /^(You|Your)\b/.test(it.t) || it.t.startsWith(`${st.player.name} `) || (!!bot && it.t.startsWith(`${bot} `)));
  // Routine Company work: the person's own posting worked on a Company waybill, or a hold of carriage at the gate.
  const routine = (it: ReportItem) => {
    if (it.p !== "trade" || /\b(want|favour|slip)\b/.test(it.t)) return false;
    const m = it.key.match(/^(\d+)\.(\d+)\./), at = m ? absShift(st, Number(m[1]), Number(m[2])) : -1;
    return /carriage at the gate|the Company's waybill|\bCompany\b/.test(it.t) || (!!bot && it.t.startsWith(`${bot} `) && mine.some((d) => d?.who === "you" && d.at === at && d.kind === "company"));
  };
  return s.reports.slice(-3).flatMap((r) => r.items
    .filter((it) => it.p !== "goals" && isDeed(it) && (it.g === "yours" || yoursOnHooter(it)))
    .map((it): YourDeed => ({ key: it.key, t: it.t, ...(it.who ? { who: it.who } : {}), ...(it.for ? { for: it.for } : {}), ...(it.k ? { k: it.k } : {}), ...(it.p ? { p: it.p } : {}), hooter: it.g === "hooter", routine: routine(it) })));
}
/**
 * Whether a line of the log is a deed a stamp may go on. A bet at the Tote, won or lost, is not, nor is a notice of
 * what is booked or asked, such as a machine entered at a hearing (core/keys `deedNotice`, which the plates read too).
 */
export const isDeed = (it: { p?: string; t?: string }): boolean => deedNotice(it.p, it.t);

// ---------------------------------------------------------------------------------------------------------------
// The personal ambition

export interface Progress { done: number; total: number; count: string }
export interface AmbDef {
  id: string;
  title: string;
  about: string;
  steps: string[];
  go: { place: string; sub?: string };
  days: string;
  article: (st: WorldState) => string;
  progress(st: WorldState, a: AmbState): Progress;
}
const HORIZONS = [
  { name: "the Old Stores", levels: [1, 2, 3], opensWeek: 1 },
  { name: "the Wet Levels", levels: [4, 5, 6], opensWeek: 3 },
  { name: "the Hot End", levels: [7, 8, 9], opensWeek: 5 },
  { name: "the Old Workings", levels: [10, 11, 12], opensWeek: 6 },
];
const horizonFor = (era: number) => HORIZONS[Math.min(HORIZONS.length - 1, era - 1)]!;
const horizonOf = (level: number) => HORIZONS.find((hz) => hz.levels.includes(level)) ?? HORIZONS[HORIZONS.length - 1]!;
/**
 * The week a level's horizon is unsealed. The Deep keeps that calendar; the table above is the book's copy of it, and
 * where the Deep's own docket line says otherwise ("The Wet Levels open in Week 3: the inset on Level 4 is next") the
 * Deep is believed. `ext` is every system's docket lines, when the caller has them.
 */
export function opensWeek(level: number, ext: DocketLine[] = []): number {
  for (const l of ext) {
    if ((l as { from?: string }).from !== "deep") continue;
    const m = l.text.match(/\bopens? in Week (\d+)\b.*\bLevel (\d+)\b/i);
    if (m && horizonOf(Number(m[2])) === horizonOf(level)) return Number(m[1]);
  }
  return horizonOf(level).opensWeek;
}
/** Whether the Deep lets anyone onto this level this week. A docket line never offers a level that is still sealed. */
export const levelOpen = (ctx: Ctx, level: number, ext: DocketLine[] = []) => opensWeek(level, ext) <= ctx.week();
const has = (st: WorldState, deed: string) => (st.counts[deed] ?? []).includes("you");
const setOf = (a: AmbState, k: string) => (a.sets[k] ??= []);
const num = (a: AmbState, k: string) => a.n[k] ?? 0;

export const AMBITIONS: AmbDef[] = [
  {
    id: "hold3", title: "Hold a line for three weeks",
    about: "Your crew takes a line at its hearing and keeps it through three of its weekly hearings.",
    steps: ["Take a line at its hearing", "Hold it one week", "Hold it two weeks", "Hold it three weeks"],
    go: { place: "lines" }, days: "about four weeks",
    article: (st) => `Line plate, held three weeks (${st.crews.find((c) => c.id === st.player.crewId)?.name ?? "your crew"})`,
    progress(st, a) {
      const held = st.lines.filter((l) => l.holder === st.player.crewId);
      const startShift = a.started - absShift(st, st.clock.era, 0);
      let best = 0;
      for (const l of held) best = Math.max(best, st.clock.shift - Math.max(l.heldSince ?? st.clock.shift, startShift));
      a.n.bestHold = Math.max(num(a, "bestHold"), best);
      const took = held.length > 0 || num(a, "took") > 0;
      const weeks = Math.floor(num(a, "bestHold") / SHIFTS_PER_WEEK);
      const done = took ? 1 + Math.min(3, weeks) : 0;
      const count = !took ? "No line held yet." : `Held ${best} of ${SHIFTS_PER_WEEK * Math.min(3, weeks + 1)} shifts on the current holding.`;
      return { done, total: 4, count };
    },
  },
  {
    id: "horizon", title: "Throw every inset in a horizon",
    about: "Ride to each level of the horizon open this era and throw its inset switch yourself.",
    steps: [1, 2, 3].map((i) => `Throw the inset on level ${i}`), // relabelled per era by stepsFor()
    go: { place: "deep" }, days: "about three evenings",
    article: (st) => `Inset key, ${horizonFor(st.clock.era).name}`,
    progress(st, a) {
      const hz = horizonFor(st.clock.era);
      const thrown = hz.levels.filter((l) => has(st, `inset.${l}`) || setOf(a, "inset").includes(String(l)));
      return { done: thrown.length, total: 3, count: `${thrown.length} of 3 insets in ${hz.name}.` };
    },
  },
  {
    id: "strong2", title: "Open two strongrooms",
    about: "Open the strongroom of two different departments of the Offices.",
    steps: ["Open a strongroom", "Open a second, in another department"],
    go: { place: "offices" }, days: "about two weeks of visits",
    article: () => "Strongroom tally, two departments",
    progress(st, a) {
      const depts = new Set(setOf(a, "strong"));
      for (const k of Object.keys(st.counts)) if (k.startsWith("strongroom.") && has(st, k)) depts.add(k.slice(11));
      return { done: Math.min(2, depts.size), total: 2, count: `${depts.size} of 2 departments.` };
    },
  },
  {
    id: "topout", title: "Top out a scheme as its largest holder",
    about: "Hold more of one scheme than anyone else, crates and bonds together, and be leading when it tops out.",
    steps: ["Place a crate on the scheme", "Place six crates on one scheme", "Have the largest holding in it", "See it top out with the largest holding"],
    go: { place: "town", sub: "scheme" }, days: "about two weeks",
    article: (st) => `Topping-out trowel, ${st.town.name}`,
    progress(st, a) {
      let best = 0, leads = false;
      const town = townSchemes(st) ?? [];
      for (const k of Object.keys(a.n).filter((x) => x.startsWith("sh.") && x.endsWith(".you"))) {
        const scheme = k.slice(3, -4);
        const v = a.n[k]!;
        best = Math.max(best, v);
        // The town keeps the shares (a bond earns more than a crate), so its book decides who leads the scheme under
        // scaffold. The crates counted here decide only when the town has no such scheme open.
        const sc = town.find((x) => x.key === scheme && x.toppedOut === undefined && Number(x.shares?.you ?? 0) > 0);
        if (sc) {
          const other = Math.max(0, ...Object.entries(sc.shares ?? {}).filter(([who]) => who !== "you").map(([, n]) => Number(n) || 0));
          if (Number(sc.shares!.you) > other) leads = true;
        } else if (v > 0 && v > topOther(a, scheme)) leads = true;
      }
      const topped = num(a, "toppedLead") > 0;
      const done = topped ? 4 : leads && best >= 6 ? 3 : best >= 6 ? 2 : best > 0 ? 1 : 0;
      return { done, total: 4, count: best ? `${best} crates on one scheme${leads ? ", the largest holding" : ""}.` : "No crate placed yet." };
    },
  },
  {
    id: "mains3", title: "Be on the winning side of the mains in three weeks",
    about: "Give your say on a main, and see the main set the way you gave it, in three different weeks.",
    steps: ["Carried in one week", "Carried in a second week", "Carried in a third week"],
    go: { place: "knockon" }, days: "three weeks at least",
    article: () => "Mains say book, three weeks carried",
    progress(_st, a) {
      const won = setOf(a, "mainsWon").length;
      return { done: Math.min(3, won), total: 3, count: `${won} of 3 weeks carried.` };
    },
  },
  {
    // A hold is two crates and a share of a scheme about three, two shares a week at most: twenty crates is a month.
    id: "crates60", title: "Place 20 crates on the wall",
    about: "Twenty crates of any good, on any scheme, each with your name on it.",
    steps: ["5 crates", "10 crates", "15 crates", "20 crates"],
    go: { place: "town" }, days: "about four weeks",
    article: () => "Hod, twenty crates",
    progress(_st, a) {
      const n = num(a, "crates");
      return { done: Math.min(4, Math.floor(n / 5)), total: 4, count: `${n} of 20 crates.` };
    },
  },
  {
    id: "wants5", title: "Fill a want for five different crews",
    about: "Fill a want posted at the gate by five crews other than your own.",
    steps: ["One crew", "Two crews", "Three crews", "Four crews", "Five crews"],
    go: { place: "trade" }, days: "about three weeks",
    article: () => "Gate ledger page, five crews",
    progress(_st, a) {
      const n = setOf(a, "wantCrews").length;
      return { done: Math.min(5, n), total: 5, count: `${n} of 5 crews.` };
    },
  },
  {
    // Trade emits EV.runSold for every hold carried on a posting: the old road is one road now, so the ambition counts holds.
    id: "road30", title: "Carry thirty holds",
    about: "Thirty holds carried on postings of your day sheet, for the Company, your crew, a neighbour or the town.",
    steps: ["10 holds", "20 holds", "30 holds"],
    go: { place: "trade" }, days: "about two weeks",
    article: () => "Carman's badge, thirty holds",
    progress(_st, a) {
      const n = num(a, "holds");
      return { done: Math.min(3, Math.floor(n / 10)), total: 3, count: `${n} of 30 holds carried.` };
    },
  },
];
export const AMB_PAY_TAPE = 3;
export const ambPay = (st: WorldState, d: AmbDef) => `${AMB_PAY_TAPE} punch tape, the ${d.article(st).split(",")[0]!.toLowerCase()} for your mantelpiece, a line in the Register`;
export function ambDef(id: string | null | undefined): AmbDef | undefined { return AMBITIONS.find((a) => a.id === id); }
/** Step labels, with the horizon named for this era. */
export function stepsFor(st: WorldState, d: AmbDef): string[] {
  if (d.id !== "horizon") return d.steps;
  const hz = horizonFor(st.clock.era);
  return hz.levels.map((l) => `Throw the inset on Level ${l}`);
}
export function titleFor(st: WorldState, d: AmbDef): string {
  return d.id === "horizon" ? `Throw every inset in ${horizonFor(st.clock.era).name}` : d.title;
}
/** The town's schemes as the town keeps them (`state.places.town.schemes`), when the town is in play. */
function townSchemes(st: WorldState): { key: string; toppedOut?: number; shares?: Record<string, number>; crates?: Record<string, number> }[] | null {
  const l = (st.places as Record<string, any>).town?.schemes;
  return Array.isArray(l) ? l : null;
}
function topOther(a: AmbState, scheme: string): number {
  let top = 0;
  for (const [k, v] of Object.entries(a.n)) if (k.startsWith(`sh.${scheme}.`) && !k.endsWith(".you")) top = Math.max(top, v);
  return top;
}

/** Five ambitions offered for an era. Era 1 always offers the first five. */
export function offerFor(st: WorldState, era: number): string[] {
  if (era <= 1) return AMBITIONS.slice(0, 5).map((a) => a.id);
  const ids = AMBITIONS.map((a) => a.id);
  return ids
    .map((id) => ({ id, k: hash(`${st.seed}:${era}:${id}`) }))
    .sort((a, b) => (a.k < b.k ? -1 : 1))
    .slice(0, 5)
    .map((x) => x.id);
}
function freshAmb(st: WorldState): AmbState {
  return { era: st.clock.era, offered: offerFor(st, st.clock.era), pick: null, kept: [], started: 0, stepsDone: 0, n: {}, sets: {} };
}
/** Start a new era's ambition list if the era has turned. Returns true when it did. */
export function rollAmbition(ctx: Ctx): boolean {
  const s = slice(ctx), st = ctx.state;
  if (s.amb.era === st.clock.era) return false;
  const old = s.amb, d = ambDef(old.pick);
  if (d) {
    const p = d.progress(st, old);
    ctx.notice(`Ambition lapsed at the Audit: ${d.title}, ${Math.max(old.stepsDone, p.done)} of ${p.total} steps. Nothing earned is taken back.`, { cause: st.player.name, place: "goals" });
  }
  s.amb = freshAmb(st);
  return true;
}
export function pickAmbition(ctx: Ctx, id: string): boolean {
  const s = slice(ctx), st = ctx.state;
  rollAmbition(ctx);
  const a = s.amb;
  if (a.pick || !a.offered.includes(id) || a.kept.includes(id)) return false;
  a.pick = id; a.started = absShift(st); a.stepsDone = 0;
  // Tallies count from the pick. Insets and strongrooms read the town's counts, which run all era.
  a.n = {}; a.sets = {};
  checkAmbition(ctx);
  return true;
}
export function giveUpAmbition(ctx: Ctx): void {
  const a = slice(ctx).amb;
  a.pick = null; a.stepsDone = 0; a.n = {}; a.sets = {};
}
export function ambProgress(st: WorldState, a: AmbState): (Progress & { def: AmbDef; next: string; steps: string[] }) | null {
  const d = ambDef(a.pick);
  if (!d) return null;
  const p = d.progress(st, a);
  const done = Math.max(a.stepsDone, p.done);
  const steps = stepsFor(st, d);
  return { ...p, done, def: d, steps, next: steps[Math.min(done, steps.length - 1)]! };
}
/** Advance the stored steps and pay out when finished. Returns true when it was kept just now. */
export function checkAmbition(ctx: Ctx): boolean {
  const s = slice(ctx), st = ctx.state;
  rollAmbition(ctx);
  const a = s.amb;
  const p = ambProgress(st, a);
  if (!p) return false;
  // Each step done is a want met (the pin): the step's want is `goals.ambition.<id>.<step>`.
  const was = a.stepsDone;
  a.stepsDone = p.done;
  for (let k = was; k < p.done; k++) ctx.emit(EV.wantMet, { who: "you", id: `goals.ambition.${p.def.id}.${k + 1}` });
  if (p.done < p.total) return false;
  const d = p.def;
  const title = titleFor(st, d);
  st.player.punchTape += AMB_PAY_TAPE;
  const name = d.article(st);
  st.player.articles.push({
    id: `amb-${st.clock.era}-${d.id}`, name, worth: 40, from: "goals",
    docket: `Presented to ${st.player.name}, ${st.crews.find((c) => c.id === st.player.crewId)?.name ?? ""}, Era ${st.clock.era}, ${weekWhen(st.clock.shift)}. ${title}.`,
  });
  ctx.enter(`Kept an ambition: ${title}`, st.player.name, { place: "goals" });
  ctx.notice(`${st.player.name} kept an ambition: ${title}. Paid ${AMB_PAY_TAPE} punch tape and the ${name.split(",")[0]!.toLowerCase()}.`, { cause: st.player.name, place: "goals" });
  a.kept.push(d.id);
  a.pick = null; a.stepsDone = 0; a.n = {}; a.sets = {};
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// The Induction card: first-time deeds across the places, each paying a small sum once

export interface InductionRow { id: string; title: string; place: string; /** The view of the place where the deed is done. */ sub?: string; pay: number; about: string; events: string[] }
/**
 * The Induction card (visit.md, "A newcomer's week"): 40 cr for each of seven first deeds, and the fee of the first claim
 * refunded whenever it is filed (a claim filed free, as a crew with no line may file one a week, refunds nothing and
 * still ticks the row). With the purse of 100 cr that is about 680 cr, an ordinary week's pay. It runs from the
 * resident's first act in person (`firstVisit`), not from the calendar: nothing on it lapses.
 */
export const INDUCTION_ROW_PAY = 40;
/** The claim fee the first claim's row refunds (the yard's fee, which a resident pays and which stands). */
export const CLAIM_FEE_REFUND = 300;
export const INDUCTION: InductionRow[] = [
  { id: "claim", title: "File a claim on a line", place: "lines", pay: CLAIM_FEE_REFUND, events: ["lines.claim", "lines.filed", "lines.claimFiled"],
    about: "The yard keeps your machine. Every line starts the era with a Company gang on it; a crew takes one by filing a claim and winning the hearing. The fee of your first claim is refunded." },
  { id: "want", title: "Carry on a neighbour's want", place: "trade", pay: INDUCTION_ROW_PAY, events: [EV.wantFilled],
    about: "A crew that cannot carry what its line makes posts a want. Put a box of your day sheet to it and your machine carries a hold for them at the whistle." },
  { id: "crate", title: "Place a crate on the wall", place: "town", sub: "scheme", pay: INDUCTION_ROW_PAY, events: [EV.placed],
    about: "The town builds one scheme at a time from its residents' crates. Each crate carries your name and adds to your holding." },
  { id: "inset", title: "Ride to Level 1 and throw the inset", place: "deep", pay: INDUCTION_ROW_PAY, events: [EV.inset],
    about: "The Deep is twelve levels under the works, reached by the cage. A thrown inset opens the level and is counted for the town. The machine goes with you and the box is spent." },
  { id: "offices", title: "Clock in at the Offices", place: "offices", pay: INDUCTION_ROW_PAY, events: [EV.visit],
    about: "At night the Offices hold what the Company filed. A visit is a few turns past the night watchman. What you bring out is yours." },
  { id: "slip", title: "Put on a bet", place: "tote", pay: INDUCTION_ROW_PAY, events: ["tote.placed", "tote.bet", "tote.staked", EV.bet],
    about: "The Tote in the Grandstand takes a stake on any fight on the calendar. It pays in credits only." },
  { id: "main", title: "Give your say on a main", place: "knockon", sub: "mains", pay: INDUCTION_ROW_PAY, events: ["knockon.turn", "knockon.vote", "knockon.voted", EV.mainThrown],
    about: "Four mains under the works are set each week by the town's say. The setting changes rates, rooms and levels for everyone. A main takes a say once any resident has thrown the inset on its level: the first is on Level 3, and it costs no charge." },
  { id: "meeting", title: "Attend a meeting", place: "town", sub: "hall", pay: INDUCTION_ROW_PAY, events: ["town.meeting", "town.attended", "town.subscribed", EV.founded],
    about: "The streets meet on the last Sunday of each fortnight to found chairs and public works by charter. Put your name to a charter's subscription or a ballot and you are counted present." },
];
export const INDUCTION_TOTAL = INDUCTION.reduce((a, r) => a + r.pay, 0);
/** What a row pays, as the card prints it: "40 cr, once", or for the first claim "its 300 cr fee refunded, once". */
/** The claim row refunds the fee paid; a crew with no line files its first claim free of it (neighbours.md). */
export const rowPay = (r: InductionRow) => (r.id === "claim" ? `the ${r.pay} cr fee refunded, once, if one was paid; a crew with no line files one claim a week free` : `${r.pay} cr, once`);
/** What a done row prints in place of its pay: what was in fact paid, or for a claim filed free that nothing was. */
export function rowPaid(r: InductionRow, s: GoalsSlice): string {
  if (r.id !== "claim") return `paid ${r.pay} cr`;
  const fee = s.claimRefund ?? r.pay;
  return fee > 0 ? `${fee} cr fee refunded` : "filed free, no fee to refund";
}
export function inductionDone(s: GoalsSlice): number { return INDUCTION.filter((r) => s.ind[r.id] !== undefined).length; }

/**
 * Note the person's first act in person. `pressed` when the caller is that press; otherwise it is read off the lamp,
 * which only a press lights (the house is seen on the first morning at whistle 0, so 0 is not taken for a press).
 */
export function notePress(ctx: Ctx, pressed = false): void {
  const s = slice(ctx), at = ctx.state.lamps?.you;
  if (s.firstVisit !== undefined) return;
  if (pressed) s.firstVisit = absShift(ctx.state);
  else if (typeof at === "number" && at > 0) s.firstVisit = at;
}
/**
 * Tick an Induction row and pay it, once. Returns true if it was ticked now. For the claim row `feePaid` is the fee the
 * first claim actually cost (0 for a claim filed free), and that is what is refunded; unknown, the usual fee.
 */
export function tickInduction(ctx: Ctx, id: string, feePaid?: number): boolean {
  const s = slice(ctx), st = ctx.state;
  const row = INDUCTION.find((r) => r.id === id);
  if (!row || s.ind[id] !== undefined) return false;
  s.ind[id] = absShift(st);
  s.firstVisit ??= absShift(st);
  const pay = id === "claim" && typeof feePaid === "number" && Number.isFinite(feePaid) ? Math.max(0, Math.min(row.pay, Math.round(feePaid))) : row.pay;
  if (id === "claim") s.claimRefund = pay;
  ctx.addCredits(pay, `Induction: ${row.title}`);
  const paid = id === "claim" ? (pay > 0 ? `The ${pay} cr fee is refunded.` : "It was filed free, so there is no fee to refund.") : `${row.pay} cr paid.`;
  ctx.notice(`Induction card: ${row.title.charAt(0).toLowerCase()}${row.title.slice(1)}, done. ${paid}`, { cause: st.player.name, place: "goals" });
  // Said at once, wherever the player is standing: the Shift Report repeats it at the whistle. (toast does nothing without a page.)
  if (!ctx.headless) toast(`Induction card, row ${inductionDone(s)} of ${INDUCTION.length} signed off: ${row.title.charAt(0).toLowerCase()}${row.title.slice(1)}. ${paid}`, "good");
  if (!s.inducted && inductionDone(s) === INDUCTION.length) {
    s.inducted = true;
    st.tutorial.done = true;
    st.player.articles.push({
      id: `induction-${st.clock.era}`, name: "Induction card, stamped INDUCTED", worth: 5, from: "goals",
      docket: `Eight rows signed off, Era ${st.clock.era}, ${weekWhen(st.clock.shift)}. Keep it dry.`,
    });
    ctx.enter("Inducted", st.player.name, { place: "goals" });
    ctx.notice(`${st.player.name === "you" ? "Your" : `${st.player.name}'s`} Induction card stamped INDUCTED. Personnel has no further instructions.`, { cause: st.player.name, place: "goals", kind: "board" });
  }
  return true;
}
/** Rows that can be read off shared state rather than events (a claim on the calendar, an inset on the counts). */
export function inductionFromState(ctx: Ctx): void {
  const st = ctx.state;
  const mine = (o?: string) => o === "you";
  const P = st.places as Record<string, any>;
  const lines = P.lines, tote = P.tote, town = P.town;
  // A hearing with your machine in it is not proof: a crew-mate's claim is fought by your machine too. Only your own filing counts.
  if ((!lines && st.fixtures.some((f) => f.by === "lines" && (mine(f.a.owner) || mine(f.b.owner))))
    || (Array.isArray(lines?.claims) && lines.claims.some((c: any) => c?.who === "you"))
    || (lines?.stats?.filed ?? 0) > 0) tickInduction(ctx, "claim", claimFee(lines));
  if (has(st, "inset.1")) tickInduction(ctx, "inset");
  if (Array.isArray(tote?.slips) && tote.slips.some((x: any) => x?.who === "you")) tickInduction(ctx, "slip");
  // At a meeting you are counted present if your name is on a subscription list or a ballot.
  if (town && hasYouUnder(town, ["subs", "votes"], 3)) tickInduction(ctx, "meeting");
}
/** The fee the person's first claim on the yard's list cost (0 when filed free), or undefined when the yard does not say. */
function claimFee(lines: any, lineId?: unknown): number | undefined {
  const list: any[] = Array.isArray(lines?.claims) ? lines.claims.filter((c: any) => c?.who === "you") : [];
  const c = (lineId !== undefined ? list.find((x) => x?.lineId === lineId) : undefined) ?? list[0];
  return typeof c?.fee === "number" ? c.fee : undefined;
}
function hasYouUnder(o: unknown, keys: string[], depth: number): boolean {
  if (!o || typeof o !== "object" || depth < 0) return false;
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (keys.includes(k) && v && typeof v === "object" && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, "you")) return true;
    if (v && typeof v === "object" && hasYouUnder(v, keys, depth - 1)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Events: subscribe once in init

export function subscribe(ctx: Ctx): void {
  const amb = () => slice(ctx).amb;
  const you = (p: any) => isYou(ctx.state, p?.who);
  for (const row of INDUCTION) {
    for (const ev of row.events) {
      ctx.on(ev, (p) => {
        if (!you(p)) return;
        if (row.id === "inset" && p?.level !== undefined && Number(p.level) !== 1) return;
        // The claim row refunds what the claim cost: the payload's fee, else the claim's on the yard's list.
        if (row.id === "claim") { tickInduction(ctx, row.id, typeof p?.fee === "number" ? p.fee : claimFee((ctx.state.places as Record<string, any>).lines, p?.lineId)); return; }
        tickInduction(ctx, row.id);
      });
    }
  }
  ctx.on(EV.inset, (p) => { if (you(p)) { const a = amb(); const l = setOf(a, "inset"); if (!l.includes(String(p.level))) l.push(String(p.level)); checkAmbition(ctx); } });
  ctx.on(EV.strongroom, (p) => { if (you(p)) { const l = setOf(amb(), "strong"); if (!l.includes(String(p.dept))) l.push(String(p.dept)); checkAmbition(ctx); } });
  ctx.on(EV.placed, (p) => {
    const a = amb(), n = Number(p?.crates) || 1;
    const scheme = String(p?.schemeId ?? "wall");
    const who = you(p) ? "you" : String(p?.who ?? "?");
    // The town says a scheme is topped out before it says who placed the last crates; a finished scheme's count is not reopened.
    const topped = townSchemes(ctx.state)?.some((x) => x.key === scheme && x.toppedOut !== undefined);
    if (!topped) a.n[`sh.${scheme}.${who}`] = (a.n[`sh.${scheme}.${who}`] ?? 0) + n;
    if (who === "you") a.n.crates = (a.n.crates ?? 0) + n;
    checkAmbition(ctx);
  });
  ctx.on(EV.toppedOut, (p) => {
    const a = amb(), scheme = String(p?.schemeId ?? "wall");
    const mine = a.n[`sh.${scheme}.you`] ?? 0;
    // The town names the top holder when it has one; otherwise the shares counted here decide.
    const lead = p?.topHolder !== undefined ? isYou(ctx.state, p.topHolder) : mine > 0 && mine > topOther(a, scheme);
    if (lead && a.pick === "topout") a.n.toppedLead = 1;
    checkAmbition(ctx);
    // The shares of a finished scheme are no longer needed.
    for (const k of Object.keys(amb().n)) if (k.startsWith(`sh.${scheme}.`)) delete amb().n[k];
  });
  ctx.on(EV.lineTaken, (p) => { if (p?.crewId === ctx.state.player.crewId) { amb().n.took = 1; checkAmbition(ctx); } });
  ctx.on(EV.wantFilled, (p) => {
    if (!you(p) || !p?.crewId || p.crewId === ctx.state.player.crewId) return;
    const l = setOf(amb(), "wantCrews"); if (!l.includes(String(p.crewId))) l.push(String(p.crewId));
    checkAmbition(ctx);
  });
  ctx.on(EV.runSold, (p) => { if (you(p)) { amb().n.holds = (amb().n.holds ?? 0) + 1; checkAmbition(ctx); } });
  // Mains: a turn given (by vote or by a hand on the main) is remembered for its week, and carried when the main is set that way.
  const turn = (p: any) => {
    if (!you(p) || !p?.main) return;
    const l = setOf(amb(), `turn.w${ctx.week()}`);
    const k = `${p.main}:${p.setting ?? ""}`;
    if (!l.includes(k)) l.push(k);
  };
  for (const ev of ["knockon.turn", "knockon.vote", "knockon.voted", EV.mainThrown]) ctx.on(ev, turn);
  ctx.on(EV.mainSet, (p) => {
    const a = amb(), w = ctx.week();
    for (const week of [w, w - 1]) {
      const l = a.sets[`turn.w${week}`] ?? [];
      if (l.includes(`${p?.main}:${p?.setting ?? ""}`) || (p?.setting === undefined && l.some((k) => k.startsWith(`${p?.main}:`)))) {
        const won = setOf(a, "mainsWon");
        if (!won.includes(String(week))) won.push(String(week));
      }
    }
    for (const k of Object.keys(a.sets)) if (k.startsWith("turn.w") && Number(k.slice(6)) < w - 1) delete a.sets[k];
    checkAmbition(ctx);
  });
  ctx.on(EV.audit, () => { /* the era turns after this event; rollAmbition runs at the next whistle */ });
  // An ask posted by a place (the yard's stand when a claim is filed). One that breaks the limits is answered at once
  // as lapsed, so that the place carries on as if nobody had answered.
  ctx.on(EV.ask, (p) => {
    const kind = String(p?.kind ?? "") as AskKind;
    const made = ASK_KINDS.includes(kind)
      ? sendAsk(ctx, { id: p?.id ? String(p.id) : undefined, from: String(p?.from ?? ""), to: String(p?.to ?? ""), kind, text: p?.text ? String(p.text) : undefined, until: Number(p?.until), ref: p?.ref ?? undefined, by: String(p?.by ?? "place") })
      : "not a printed ask";
    if (typeof made === "string") ctx.emit(EV.answered, { id: p?.id ?? null, from: p?.from ?? null, to: p?.to ?? null, kind: p?.kind ?? null, ref: p?.ref ?? null, answer: "lapsed" });
  });
  // A want filled is a deed done for the crew that posted it.
  ctx.on(EV.wantFilled, (p) => {
    const who = String(p?.who ?? ""), crewId = String(p?.crewId ?? "");
    if (!who || !crewId || !ctx.state.crews.some((c) => c.id === crewId) || !ctx.state.residents.some((r) => r.id === who)) return;
    const cname = ctx.state.crews.find((c) => c.id === crewId)?.name ?? crewId;
    recordDone(ctx, { key: `want.${p?.wantId ?? `${crewId}.${nowAbs(ctx.state)}`}`, by: who, for: crewId, text: `${ctx.state.residents.find((r) => r.id === who)?.name ?? who} filled a want for ${cname}.`, abs: nowAbs(ctx.state) });
  });
  // After every system's onWhistle: the Shift Report, ambition checks read off the lines, induction rows read off state;
  // then the understudies who looked in answer their slips, hand on the clock, peg, ask and stamp.
  subscribePeople(ctx);
  subscribePins(ctx);
  // What an answered slip did, in its place's own words (R2): the asker's sentence in the asker's next report, the
  // answerer's in theirs. The stand-in line goals wrote when the slip was answered gives way to it.
  ctx.on(EV.slipDone, (p) => {
    const id = p?.id ? String(p.id) : undefined;
    const box = inbox(ctx);
    for (const [side, text] of [[p?.from, p?.asker], [p?.to, p?.answerer]] as [unknown, unknown][]) {
      if (side !== "you" || typeof text !== "string" || !text) continue;
      const at = id ? box.yours.findIndex((x) => x.id === id && x.stand) : -1;
      if (at >= 0) box.yours.splice(at, 1);
      tellYou(ctx, text, id);
      if (p?.from === "you" && side === p.from) { const n = nb(ctx); n.news.push({ abs: nowAbs(ctx.state), to: String(p?.to ?? ""), text }); if (n.news.length > 12) n.news.splice(0, n.news.length - 12); }
    }
  });
  // PASSED (R4): the train left short after the person passed a carry for it.
  ctx.on(EV.train, (p) => {
    const box = inbox(ctx), passed = box.train.splice(0);
    if (p?.full || !passed.length) return;
    const short = Number.isFinite(Number(p?.short)) ? Number(p.short) : Math.max(0, (Number(p?.need) || 0) - (Number(p?.loaded) || 0));
    if (short <= 0) return;
    tellPassed(ctx, `The train left ${short} ${short === 1 ? "crate" : "crates"} short. You passed a hold for it at ${listOf(passed.slice(-2).map((a) => shortWhen(a % SHIFTS_PER_ERA)))}.`);
  });
  ctx.on(EV.whistle, () => {
    rollAmbition(ctx);
    inductionFromState(ctx);
    checkAmbition(ctx);
    recordMet(ctx);
    sweepPins(ctx);
    buildReport(ctx);
    understudiesAct(ctx, yourRecentDeeds(ctx), (to, from, kind, key, text) => understudyStamp(ctx, to, from, kind, key, text));
    watchLamp(ctx);
    notePress(ctx);
    // The offers for the next open box are noted now, as the sheet will show them, for the next report's PASSED lines.
    noteOffers(ctx, offers(ctx));
  });
}
/**
 * At the start of each whistle, before the places: slips whose time has come lapse, old pegs come down, and the
 * understudies who look in answer the crates slips to them before their own postings move their crates (R10).
 */
export function startOfWhistle(ctx: Ctx): void { lapse(ctx); answerCratesFirst(ctx); }

// ---------------------------------------------------------------------------------------------------------------
// The docket

export interface GLine extends DocketLine {
  /** Charge it costs, when known. 0 means none. */
  charge?: number;
  /** True when the charge is the usual cost rather than a posted one. */
  about?: boolean;
  /** A rough worth in credits, used only to sort tonight's lines by pay per charge. */
  worth?: number;
  /** Which system wrote it ("goals" for this one, "docket" for lines read off shared state). */
  src?: string;
  /** The place a line is about when it sends you nowhere (a sealed level, say). */
  of?: string;
}

/** Unspent build points at which the bench goes on the docket. */
export const BENCH_SPARE = 3;
/** What this system puts on the docket for everyone (ambition's next step, the next Induction row, points unspent on the bench). */
export function ownLines(ctx: Ctx): GLine[] {
  const st = ctx.state, s = slice(ctx);
  const out: GLine[] = [];
  const a = s.amb;
  const p = a.era === st.clock.era ? ambProgress(st, a) : null;
  // A game begun before letters were signed, or one that left the letter unread: the dotted line is still blank.
  if (!isSigned(st) && st.tutorial.step > 0) {
    out.push({
      span: "yours", src: "goals",
      text: "Your letter of engagement is not signed. Until it is, the books have no name for you.",
      pay: "your name on the docket, in the Register and on the wall", mark: true, go: { place: "goals", sub: "letter" }, charge: 0,
    });
  }
  if (p) {
    // An ambition in a horizon the Deep has not unsealed yet says so, and does not send you to the cage.
    const hzWeek = p.def.id === "horizon" ? opensWeek(horizonFor(st.clock.era).levels[0]!) : 0;
    const sealed = hzWeek > ctx.week();
    out.push({
      span: "yours", src: "goals",
      text: `Ambition: ${titleFor(st, p.def)}. ${p.done}/${p.total}. Next: ${p.next}. ${p.count}${sealed ? ` Sealed until Week ${hzWeek}.` : ""}`,
      pay: ambPay(st, p.def), mark: p.done >= p.total - 1, ...(sealed ? {} : { go: p.def.go }),
    });
  } else {
    const left = a.era === st.clock.era ? a.offered.filter((id) => !a.kept.includes(id)).length : 5;
    if (left > 0) out.push({
      span: "era", src: "goals",
      text: a.kept.length ? `Pick your next ambition: ${left} still on offer for Era ${st.clock.era}, on the card below.` : `Pick your ambition for Era ${st.clock.era} from ${left} on offer, on the card below.`,
      pay: `${AMB_PAY_TAPE} punch tape, an article, a line in the Register`, mark: true, go: { place: "goals" },
    });
  }
  // Points left unfitted on the bench are a job for tonight: it costs no charge and every hearing is fought with what is fitted.
  // The stock saw a new hand is issued leaves two over, which is not worth a line.
  const mw = machineWords(ctx, "you", st.player.bot);
  const spare = mw.budget - mw.points;
  if (spare >= BENCH_SPARE) {
    out.push({
      span: "yours", src: "goals",
      text: `${st.player.bot.name} has ${spare} of its ${mw.budget} points unspent on the bench. A hearing is fought with what is fitted.`,
      pay: "a stronger machine wherever yours stands", charge: 0, go: { place: "lines", sub: "bench" },
    });
  }
  // The mains row cannot be done until the town has opened a main; until then the docket offers the next row that can be.
  const koMains = (st.places as Record<string, any>).knockon?.mains;
  const noMain = !!koMains && !Object.values(koMains as Record<string, any>).some((m) => m?.unlocked);
  const undone = INDUCTION.filter((r) => s.ind[r.id] === undefined);
  const next = undone.find((r) => !(r.id === "main" && noMain));
  if (!next && undone.length) {
    out.push({
      span: "week", src: "goals",
      text: `Induction, ${inductionDone(s)}/${INDUCTION.length}: ${undone[0]!.title}. Not yet: no main is open to the town's say. The first opens when any resident throws the inset on Level 3.`,
      pay: rowPay(undone[0]!), go: { place: "knockon", sub: "mains" }, charge: 0,
    });
  }
  if (next) {
    out.push({
      span: "tonight", src: "goals",
      text: `Induction, ${inductionDone(s)}/${INDUCTION.length}: ${next.title}.`,
      pay: rowPay(next), mark: inductionDone(s) === INDUCTION.length - 1, go: next.sub ? { place: next.place, sub: next.sub } : { place: next.place },
      charge: USUAL[next.place]?.charge, about: true, worth: next.pay + (USUAL[next.place]?.worth ?? 0),
    });
  }
  return out;
}

/** The usual charge and rough worth of a piece of play in each place, for lines this system writes from shared state. */
export const USUAL: Record<string, { charge: number; worth: number }> = {
  // A sealed claim costs 12 charge at the yard; a posting and town business cost none.
  lines: { charge: 12, worth: 60 }, trade: { charge: 0, worth: 45 }, town: { charge: 0, worth: 15 },
  deep: { charge: 20, worth: 90 }, offices: { charge: 18, worth: 70 }, tote: { charge: 0, worth: 0 }, knockon: { charge: 0, worth: 0 },
};

/**
 * Lines read off shared state (lines, fixtures, strays, counts, the store). The screen uses these for any place that
 * put nothing on the docket itself, so the docket reads well while the other places are still being built.
 */
export function stateLines(ctx: Ctx, ext: DocketLine[] = []): GLine[] {
  const st = ctx.state, cur = st.clock.shift, out: GLine[] = [];
  const crewIds = new Set(st.crews.find((c) => c.id === st.player.crewId)?.members ?? ["you"]);
  const L = (l: GLine) => out.push({ src: "docket", ...l });

  // Hearings: yours and your crew's first, then the rest for the Tote.
  const ahead = st.fixtures.filter((f) => !f.result && f.shift >= cur).sort((a, b) => a.shift - b.shift);
  for (const f of ahead.slice(0, 12)) {
    const ours = [f.a.owner, f.b.owner].some((o) => o && crewIds.has(o));
    const soon = f.shift <= cur + 1;
    if (ours) {
      L({ span: soon ? "tonight" : "week", text: `${f.title}, ${whenFrom(st, f.shift)}. ${f.a.name} against ${f.b.name}.`, pay: f.stake, charge: 0, mark: soon, go: { place: "lines" }, worth: 80 });
    }
  }
  const watch = ahead.find((f) => f.shift <= cur + 3 && ![f.a.owner, f.b.owner].some((o) => o && crewIds.has(o)));
  if (watch) L({ span: "tonight", text: `Back a machine: ${watch.title}, ${shortWhen(watch.shift)}. ${watch.a.name} against ${watch.b.name}.`, pay: "the Tote's price on your stake", charge: 0, go: { place: "tote" } });

  // Claims: the easiest Company lines.
  const classIdx = (g: string) => "ABCDEFGHI".indexOf(g);
  const company = st.lines.filter((l) => !l.holder).sort((a, b) => classIdx(a.gang.grade) - classIdx(b.gang.grade));
  for (const l of company.slice(0, 2)) {
    L({ span: "tonight", text: `File a claim on Line ${l.id} (${l.good}), held by ${l.gang.name}, Class ${l.gang.grade} ${l.gang.kind}.`, pay: `the line's ${l.good} each shift while you hold it`, charge: USUAL.lines!.charge, about: true, go: { place: "lines" }, worth: 120 - 12 * classIdx(l.gang.grade) });
  }
  const held = st.lines.filter((l) => l.holder === st.player.crewId);
  // While the Audit marches no hearing between crews is held: the Audit's own docket lines name the units that file.
  for (const l of ctx.mod(MOD.auditMarch, 0) >= 1 ? [] : held.slice(0, 2)) {
    const at = nextLineHearing(l, cur), hr = { day: Math.floor((at % SHIFTS_PER_WEEK) / 3), whistle: at % 3 };
    const today = ctx.day(at) === ctx.day() && at - cur < 3;
    L({ span: "week", text: `Line ${l.id} hearing ${today ? "today" : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][hr.day]} ${WHISTLE_AT[hr.whistle]}. Your crew keeps it or loses it there.`, pay: `${l.good} each shift while held`, go: { place: "lines" }, mark: today });
  }

  // Strays: denned ones can be cleared from the yard; ones below are walking up.
  for (const sy of st.strays.filter((x) => x.level === 0 && x.lineId).slice(0, 2)) {
    const hoard = Object.values(sy.hoard).reduce((a, b) => a + (b ?? 0), 0);
    L({ span: "tonight", text: `Clear ${sy.name}, a Class ${sy.grade} stray denned at ${sy.lineId}, eating half its output.`, pay: `${hoard} crates of hoard and ${sy.bounty} cr bounty`, charge: USUAL.lines!.charge, about: true, go: { place: "lines" }, worth: sy.bounty + hoard * 10, mark: true });
  }
  for (const sy of st.strays.filter((x) => x.level > 0).slice(0, 1)) {
    L({ span: "week", text: `${sy.name}, a Class ${sy.grade} stray, is on Level ${sy.level} and walking up a level a shift.`, pay: `${sy.bounty} cr bounty to whoever clears it`, go: { place: "knockon" } });
  }

  // Trade and the wall, from the store.
  const store = GOODS.filter((g) => (st.player.store[g] ?? 0) > 0).sort((a, b) => st.player.store[b] - st.player.store[a]);
  const n = crates(st);
  // A posting costs no charge: the day sheet's box is the whole of it (visit.md).
  L({ span: "tonight", text: "Put a posting in an open box of your day sheet: a hold of two crates for the Company, your crew, a neighbour or the town.", pay: `the printed price; a box left open is paid the best waybill at the call, never under ${PAID_BOX} cr`, charge: 0, go: { place: "trade" }, worth: USUAL.trade!.worth });
  if (n > 0) L({ span: "tonight", text: `Place a crate on the wall. You hold ${n} crates.`, pay: "a holding in the scheme and your name on the crate", charge: USUAL.town!.charge, about: true, go: { place: "town" }, worth: USUAL.town!.worth });

  // The Deep: the shallowest inset you have not thrown.
  const s = slice(ctx);
  const thrown = (l: number) => has(st, `inset.${l}`) || (s.amb.sets.inset ?? []).includes(String(l)) || (l === 1 && s.ind.inset !== undefined);
  const next = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((l) => !thrown(l));
  if (next && !levelOpen(ctx, next, ext)) {
    // Not offered: the horizon is sealed. Said once, under the week, with nowhere to go.
    L({ span: "week", of: "deep", text: `The next inset is on Level ${next}, in ${horizonOf(next).name}: sealed until Week ${opensWeek(next, ext)}.`, pay: "brass, and your name on the level's count" });
  } else if (next) {
    const nobody = !(st.counts[`inset.${next}`]?.length);
    L({ span: "tonight", text: `Ride the cage to Level ${next} and throw the inset.${nobody ? " Nobody has yet this era." : ""}`, pay: nobody ? "brass, and the first line in the Register" : "brass, and your name on the level's count", charge: USUAL.deep!.charge, about: true, go: { place: "deep" }, worth: USUAL.deep!.worth + (nobody ? 30 : 0) });
  }
  L({ span: "tonight", text: "Clock in at the Offices for a night visit.", pay: "punch tape, and what you bring out past the watchman", charge: USUAL.offices!.charge, about: true, go: { place: "offices" }, worth: USUAL.offices!.worth });

  // The week: the mains and the train.
  const dayN = ctx.day();
  // A turn can be given only on a main the town has opened (a resident has thrown the inset on its level). Read defensively.
  const ko = (st.places as Record<string, any>).knockon;
  const mainsOpen = ko?.mains ? Object.values(ko.mains as Record<string, any>).filter((m) => m?.unlocked).length : -1;
  if (mainsOpen === 0) L({ span: "week", text: "Mains: none is open to the town's say yet. The stores conveyor opens when any resident throws the inset on Level 3.", pay: "a say a week on the open mains, for every resident", go: { place: "knockon", sub: "mains" } });
  else if (!ko?.turns?.you) L({ span: "week", text: `Mains: give your say before Sunday 22.00 (${6 - dayN === 0 ? "today" : `${6 - dayN} days`}). It sets next week's rates and rooms for everyone.`, pay: "a say in the town's week", go: { place: "knockon", sub: "mains" } });
  if (dayN <= 4) L({ span: "week", text: `The goods train leaves Friday 22.00. A town posting carries a hold home for it, to load by hand.`, pay: "what the train's order pays, more if it leaves full", go: { place: "town" } });
  return out;
}

/** Lines for the era band that only this screen shows: the Audit, open firsts. */
export function eraLines(ctx: Ctx, ext: DocketLine[] = []): GLine[] {
  const st = ctx.state, out: GLine[] = [];
  const left = SHIFTS_PER_ERA - st.clock.shift;
  const weeks = Math.floor(left / SHIFTS_PER_WEEK), days = Math.floor((left % SHIFTS_PER_WEEK) / 3);
  const span = [weeks ? `${weeks} week${weeks === 1 ? "" : "s"}` : "", days ? `${days} day${days === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
  out.push({ span: "era", src: "docket", text: `The Audit closes Era ${st.clock.era} ${span ? `in ${span}` : "today"}. Credits and crates are cleared; tickets, kit, articles and what the town has built are kept.`, mark: weeks === 0 });
  const open = [1, 2, 3, 4, 5, 6].filter((l) => !(st.counts[`inset.${l}`]?.length)).slice(0, 1);
  for (const l of open) {
    // A first on a level the Deep has not unsealed is named with its week, and is not offered as something to go and do.
    if (levelOpen(ctx, l, ext)) out.push({ span: "era", src: "docket", text: `Nobody has thrown the inset on Level ${l} this era. The first to throw it is entered in the Register.`, pay: "your name first in the Register", go: { place: "deep" } });
    else out.push({ span: "era", src: "docket", of: "deep", text: `First to throw the inset on Level ${l}: nobody can yet. ${cap(horizonOf(l).name)}: sealed until Week ${opensWeek(l, ext)}.`, pay: "your name first in the Register" });
  }
  return out;
}

/**
 * Fights on the calendar with the player's crew in them, for the docket's PENDING line, soonest first. A hearing is one
 * entry however many claims are heard at it (same line, same whistle), and a hearing the yard has already put on the
 * docket as a line of its own is left to the yard.
 */
export function pending(ctx: Ctx, ext: DocketLine[] = []): string[] {
  const st = ctx.state;
  const crewIds = new Set(st.crews.find((c) => c.id === st.player.crewId)?.members ?? ["you"]);
  const claims = (st.places as Record<string, any>).lines?.claims;
  const yard = ext.filter((l) => (l as { from?: string }).from === "lines");
  const seen = new Set<string>();
  const out: string[] = [];
  const mine = st.fixtures.filter((f) => !f.result && f.shift >= st.clock.shift && [f.a.owner, f.b.owner].some((o) => o && crewIds.has(o))).sort((a, b) => a.shift - b.shift);
  for (const f of mine) {
    const lineId = f.by === "lines" ? (f.title.match(/Line (\S+?)[,.:]?$/)?.[1] ?? f.id.split(".")[1] ?? "") : "";
    const key = lineId ? `${lineId}|${f.shift}` : `${f.title}|${f.shift}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (lineId) {
      const named = yard.some((l) => new RegExp(`\\bLine ${lineId.replace(/[^\w-]/g, "")}(?![\\w-])`).test(l.text));
      const heardThen = !Array.isArray(claims) || claims.some((c: any) => c?.lineId === lineId && c?.hearing === f.shift);
      if (named && heardThen) continue;
    }
    const side = [f.a, f.b].find((x) => x.owner && crewIds.has(x.owner));
    const entry = !side ? "" : side.owner === "you" ? `your ${side.name}` : `${st.residents.find((r) => r.id === side.owner)?.name ?? "a crew-mate"}'s ${side.name}`;
    out.push(`${f.title}, ${whenFrom(st, f.shift)}${entry && !lineId ? ` (${entry})` : ""}`);
  }
  return out;
}

const parseCharge = (l: DocketLine): number | undefined => {
  const m = `${l.text} ${l.pay ?? ""}`.match(/(\d+)\s*charge/i) ?? `${l.text} ${l.pay ?? ""}`.match(/charge\s*(\d+)/i);
  return m ? Number(m[1]) : undefined;
};
const parseWorth = (l: DocketLine): number | undefined => {
  const m = (l.pay ?? "").match(/(\d[\d,]*)\s*cr\b/);
  return m ? Number(m[1]!.replace(/,/g, "")) : undefined;
};
const lineKey = (l: DocketLine) => `${l.span}|${l.text}`;

/**
 * Every line for the screen: this system's own, the other systems' (from ctx.docket when the core provides it),
 * and lines read off shared state for any place that put nothing up itself. Marked when the line says so, or when it
 * was not on the docket at the last visit.
 */
export function assemble(ctx: Ctx, ext: DocketLine[], seen: string[] | null): Record<DocketLine["span"], GLine[]> {
  const mine = ownLines(ctx);
  const mineKeys = new Set(mine.map((l) => l.text));
  const fromOf = (l: DocketLine) => (l as { from?: string }).from;
  // A stray at a line is one job: where two systems name the same stray and send you to the same place, the place's own line stands.
  const doubled = new Set<DocketLine>();
  for (const y of ctx.state.strays ?? []) {
    const same = ext.filter((l) => l.text.includes(y.name) && l.go?.place);
    for (const l of same) if (fromOf(l) !== l.go!.place && same.some((o) => o !== l && fromOf(o) === l.go!.place && o.go?.place === l.go!.place)) doubled.add(l);
    // Where the place itself says nothing yet (the shift a stray dens), the first of the others stands alone.
    for (const l of same) if (!doubled.has(l) && same.some((o) => o !== l && !doubled.has(o) && o.go?.place === l.go!.place && same.indexOf(o) < same.indexOf(l))) doubled.add(l);
  }
  const others: GLine[] = ext.filter((l) => fromOf(l) !== "goals" && !mineKeys.has(l.text) && !doubled.has(l))
    .map((l) => ({ ...l, charge: (l as GLine).charge ?? parseCharge(l), worth: (l as GLine).worth ?? parseWorth(l) }));
  // A place that put up lines of its own replaces the lines this system reads off shared state for it.
  const covered = new Set<string>();
  for (const l of others) { if (fromOf(l)) covered.add(fromOf(l)!); if (l.go?.place) covered.add(l.go.place); }
  const fill = stateLines(ctx, ext).filter((l) => !covered.has(l.go?.place ?? l.of ?? ""));
  const all = [...mine, ...others, ...fill, ...eraLines(ctx, ext)];
  const seenSet = seen ? new Set(seen) : null;
  for (const l of all) if (seenSet && !seenSet.has(lineKey(l))) l.mark = true;
  const by: Record<DocketLine["span"], GLine[]> = { yours: [], tonight: [], week: [], era: [] };
  // A system this screen does not know may use a band it does not know either: its lines go under the era, not nowhere.
  for (const l of all) (by[l.span] ?? by.era).push(l);
  by.tonight.sort((a, b) => rate(b) - rate(a));
  return by;
}
/** Pay per charge, for sorting: known rates first, then free things, then lines that state no charge. */
export function rate(l: GLine): number {
  if (l.charge === undefined) return -2;
  if (l.charge === 0) return -1 + (l.worth ? 0.5 : 0);
  return (l.worth ?? 0) / l.charge;
}
export function keysOf(by: Record<string, GLine[]>): string[] { return Object.values(by).flat().map(lineKey); }

/** Marked lines, for the nav badge. */
export function markedCount(ctx: Ctx): number {
  const s = slice(ctx);
  const ext = ((ctx as any).docket?.() ?? []) as DocketLine[];
  const by = assemble(ctx, ext, s.seenAt >= 0 ? s.seen : null);
  return Object.values(by).flat().filter((l) => l.mark).length;
}

// ---------------------------------------------------------------------------------------------------------------
// The Register

export interface RegisterView {
  era: number;
  firsts: { what: string; entries: WorldState["register"] }[];
  records: WorldState["register"];
}
export function registerByEra(st: WorldState): RegisterView[] {
  const eras = [...new Set(st.register.map((e) => e.era))].sort((a, b) => b - a);
  return eras.map((era) => {
    const list = st.register.filter((e) => e.era === era);
    const whats: string[] = [];
    for (const e of list) if (!e.record && !whats.includes(e.what)) whats.push(e.what);
    return {
      era,
      firsts: whats.map((what) => ({ what, entries: list.filter((e) => e.what === what && !e.record).sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9)).slice(0, 3) })),
      records: list.filter((e) => e.record),
    };
  });
}
/** The all-time page: the earliest first of each deed across every era. */
export function allTime(st: WorldState): WorldState["register"] {
  const out = new Map<string, WorldState["register"][number]>();
  for (const e of st.register) {
    if (e.record || e.rank !== 1) continue;
    const old = out.get(e.what);
    if (!old || e.era < old.era || (e.era === old.era && e.shift < old.shift)) out.set(e.what, e);
  }
  return [...out.values()];
}
/** "you" for the player, "crew" for a crewmate or the crew, else null. */
export function whose(st: WorldState, who: string): "you" | "crew" | null {
  if (isYou(st, who)) return "you";
  const crew = st.crews.find((c) => c.id === st.player.crewId);
  if (!crew) return null;
  if (who === crew.name || who === crew.id) return "crew";
  const r = st.residents.find((x) => x.name === who || x.id === who);
  if (r) return r.crewId === crew.id ? "crew" : null;
  // Several names ("mara, june, hal") or a name with its branch ("mott (Branch 12)").
  const tokens = who.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.includes(st.player.name.toLowerCase()) || tokens.includes("you")) return "you";
  if (who.toLowerCase().includes(crew.name.toLowerCase())) return "crew";
  const mates = st.residents.filter((x) => x.crewId === crew.id).map((x) => x.name.toLowerCase());
  return tokens.some((t) => mates.includes(t)) ? "crew" : null;
}

/** Board and hooter notices from the last week, newest first, each with its key and who may be stamped. */
export function board(st: WorldState): (Dated & { key: string; c: string; who?: string; p?: string; t: string })[] {
  return dated(st)
    .filter((d) => d.age <= SHIFTS_PER_WEEK && (d.n.kind === "board" || d.n.kind === "hooter"))
    .map((d) => { const k = classify(st, d.n); return { ...d, key: noticeKey(d.era, d.n), c: k.c, who: k.who, p: d.n.place, t: d.n.text }; });
}

export const ERA_WEEKS = WEEKS_PER_ERA;

// ---------------------------------------------------------------------------------------------------------------
// Neighbours: the resident card, the report read as news about people, the week in the town

/** Where each habit does its work, and what the Company's books call it. */
export const HABIT_PLACE: Record<Resident["habit"], string> = { hauler: "trade", keeper: "lines", builder: "town", delver: "deep", clerk: "offices", punter: "tote" };
const HABIT_NOUN: Record<Resident["habit"], string> = { hauler: "carman", keeper: "machine keeper", builder: "hod carrier", delver: "cageman", clerk: "night clerk", punter: "Grandstand regular" };
const HABIT_IDLE: Record<Resident["habit"], string> = {
  hauler: "on the working floors", keeper: "at the yard for the hearings", builder: "on the wall", delver: "below most evenings", clerk: "in the Offices after hours", punter: "at the rail most fight days",
};
const DEPT_NAME: Record<string, string> = { enquiries: "Enquiries", post: "the Post Room", personnel: "Personnel", drawing: "the Drawing Office", boiler: "the Boiler House", registry: "the Registry", lost: "Lost Property" };
const deptName = (d: string) => DEPT_NAME[d] ?? cap(d);
const CHAIR_NAME: Record<string, string> = { clerk: "the Clerk of Works", treasurer: "the Treasurer", marshal: "the Marshal", mayoralty: "the mayoralty", school: "the school", relief: "the relief fund", memorial: "the memorial" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listOf = (xs: (string | number)[]) => (xs.length <= 1 ? String(xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const thousands = (n: number) => Math.round(n).toLocaleString("en-GB");
/** Levels in print: "Level 3", "Levels 1 and 2", "Levels 1 to 11", "Levels 1 to 4 and 7". */
function levelsOf(levels: number[]): string {
  const ls = [...new Set(levels)].sort((a, b) => a - b);
  if (ls.length === 1) return `Level ${ls[0]}`;
  const runs: string[] = [];
  for (let i = 0; i < ls.length; ) {
    let j = i;
    while (j + 1 < ls.length && ls[j + 1] === ls[j]! + 1) j++;
    if (j - i >= 2) runs.push(`${ls[i]} to ${ls[j]}`); else for (let k = i; k <= j; k++) runs.push(String(ls[k]));
    i = j + 1;
  }
  return `Levels ${listOf(runs)}`;
}
/** "THE STOREKEEPER" as a sentence has it: "the Storekeeper". */
const plainName = (name: unknown) => String(name ?? "").replace(/^THE /, "the ").replace(/\b([A-Z])([A-Z']+)\b/g, (_, a: string, b: string) => a + b.toLowerCase());

const newTally = (): Tally => ({
  runs: 0, runCr: 0, roads: {}, wants: 0, crates: 0, tops: [], insets: [], officials: 0, bosses: [], hands: 0, woke: [], cleared: [],
  visits: 0, shown: 0, paper: 0, rooms: {}, strong: [], bets: 0, staked: 0, back: 0, claims: 0, took: [], stood: 0, held: 0, founded: [], commended: 0,
});
/** The other residents, for turning a name in a line of print into something to press. */
export function neighbours(st: WorldState): Resident[] { return st.residents.filter((r) => !r.isPlayer && r.id !== "you"); }
const named = (text: string, name: string) => new RegExp(`(?<![A-Za-z0-9])${name}(?![A-Za-z0-9])`).test(text);

/** A neighbour's record (made on first use). When the era has turned, the old era is put by as one line and the count begins again. */
export function person(ctx: Ctx, id: string): Person {
  const s = slice(ctx), era = ctx.state.clock.era;
  const p = (s.people[id] ??= { era, t: newTally(), past: [], met: { fights: 0, won: 0, slips: 0, paid: 0 } });
  if (p.era !== era) {
    const best = knownFor(p.t);
    if (best) { p.past.push(`Era ${p.era}: ${best}.`); if (p.past.length > 3) p.past.splice(0, p.past.length - 3); }
    p.era = era; p.t = newTally();
  }
  return p;
}
/** What a neighbour is best known for in an era, from their count: the rarest thing first. */
export function knownFor(t: Tally): string | null {
  if (t.bosses.length) return `beat ${plainName(t.bosses[t.bosses.length - 1])} at the foot of a horizon`;
  if (t.took.length) return `took ${t.took.length === 1 ? `Line ${t.took[0]}` : `Lines ${listOf(t.took.slice(0, 3))}`} for the crew`;
  if (t.founded.length) return `moved the founding of ${CHAIR_NAME[t.founded[0]!] ?? t.founded[0]}`;
  if (t.held) return `stood for the crew's line against the Audit and held it${t.held > 1 ? ` ${t.held} times` : ""}`;
  if (t.tops.length) return `had the largest holding when the ${t.tops[0]} topped out`;
  if (t.cleared.length) return `cleared the stray ${t.cleared[0]}`;
  if (t.strong.length) return `opened the strongroom in ${listOf(t.strong.slice(0, 2).map(deptName))}`;
  if (t.officials) return `beat ${plural(t.officials, "pit official")}`;
  // The first four levels are thrown by half the town; below them an inset is something to be known for.
  if (t.insets.length && Math.max(...t.insets) >= 5) return `threw the inset on Level ${Math.max(...t.insets)}`;
  if (t.crates >= 20) return `placed ${t.crates} crates on the wall`;
  if (t.bets >= 5 && t.back > t.staked) return `finished ${thousands(t.back - t.staked)} cr up at the Tote over ${plural(t.bets, "bet")}`;
  if (t.bets >= 20) return `finished ${thousands(t.staked - t.back)} cr down at the Tote over ${plural(t.bets, "bet")}`;
  if (t.runs >= 30) return `carried ${plural(t.runs, "hold")} for ${thousands(t.runCr)} cr`;
  if (t.insets.length) return `threw the inset on Level ${Math.max(...t.insets)}`;
  if (t.runs) return `carried ${plural(t.runs, "hold")} on postings`;
  if (t.visits) return `clocked in at the Offices ${plural(t.visits, "night")}`;
  return null;
}
/** What they have mostly been at this era, by the charge it takes: "trade" | "deep" | "offices" | "tote" | "town" | "lines", or null. */
function mostly(t: Tally): string | null {
  const w: [string, number][] = [
    ["trade", t.runs * 7], ["deep", t.insets.length * 20 + t.officials * 20 + t.bosses.length * 30 + t.hands * 15], ["offices", t.visits * 18],
    ["tote", t.bets * 2], ["town", t.crates * 2 + t.founded.length * 20], ["lines", t.claims * 12 + t.stood * 6],
  ];
  w.sort((a, b) => b[1] - a[1]);
  return w[0]![1] > 0 ? w[0]![0] : null;
}
const topKey = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0];
/** Their trade in the Company's words: what the books have them down as, and what this era's count says they do. */
function tradeWords(r: Resident, t: Tally): string {
  const at = mostly(t), noun = HABIT_NOUN[r.habit];
  const room = topKey(t.rooms);
  const doing: Record<string, string> = {
    trade: `${plural(t.runs, "hold")} carried on postings`,
    deep: t.insets.length ? `down to Level ${Math.max(...t.insets)}` : "below most evenings",
    offices: room ? `mostly in ${deptName(room)}` : "in the Offices after hours",
    tote: `${plural(t.bets, "bet")} at the Grandstand rail`,
    town: `${plural(t.crates, "crate")} on the wall`,
    lines: `${plural(t.claims, "claim")} heard at the yard`,
  };
  if (!at) return `${noun}, ${HABIT_IDLE[r.habit]}`;
  return at === HABIT_PLACE[r.habit] ? `${noun}, ${doing[at]}` : `${noun} on the books; this era ${doing[at]}`;
}
/** Their era in a few sentences, one to a place they have been seen in, the busiest first. */
export function eraSentences(t: Tally): string[] {
  const out: [number, string][] = [];
  if (t.runs) {
    out.push([t.runs * 7, `Carried ${plural(t.runs, "hold")} on postings for ${thousands(t.runCr)} cr${t.wants ? `, and filled ${plural(t.wants, "want")}` : ""}.`]);
  }
  const deep: string[] = [];
  if (t.insets.length) deep.push(`threw the inset on ${levelsOf(t.insets)}`);
  if (t.officials) deep.push(`beat ${plural(t.officials, "pit official")}`);
  if (t.bosses.length) deep.push(`beat ${listOf(t.bosses.map(plainName))}`);
  if (t.hands) deep.push(`brought up ${plural(t.hands, "old hand")}`);
  if (t.woke.length) deep.push(`woke ${listOf(t.woke)}`);
  if (t.cleared.length) deep.push(`cleared ${listOf(t.cleared)}`);
  if (deep.length) out.push([t.insets.length * 20 + t.officials * 20 + t.bosses.length * 30 + t.hands * 15 + 5, `Below: ${listOf(deep)}.`]);
  if (t.visits) out.push([t.visits * 18, `Clocked in at the Offices ${plural(t.visits, "night")}${t.shown ? `, shown out ${t.shown === 1 ? "once" : t.shown === 2 ? "twice" : `${t.shown} times`}` : ""}: ${thousands(t.paper)} cr brought out${t.strong.length ? `, and the strongroom opened in ${listOf(t.strong.map(deptName))}` : ""}.`]);
  if (t.bets) out.push([t.bets * 2, `Had ${plural(t.bets, "bet")} settled at the Tote: ${thousands(t.staked)} cr staked, ${thousands(t.back)} cr back.`]);
  if (t.crates || t.founded.length || t.tops.length) {
    const town: string[] = [];
    if (t.crates) town.push(`placed ${plural(t.crates, "crate")} on the wall`);
    if (t.tops.length) town.push(`had the largest holding when the ${listOf(t.tops)} topped out`);
    if (t.founded.length) town.push(`moved the founding of ${listOf(t.founded.map((f) => CHAIR_NAME[f] ?? f))}`);
    out.push([t.crates * 2 + t.founded.length * 20 + t.tops.length * 10, `In the town: ${listOf(town)}.`]);
  }
  if (t.claims || t.took.length || t.stood) {
    const yard: string[] = [];
    if (t.claims) yard.push(`had ${plural(t.claims, "claim")} heard`);
    if (t.took.length) yard.push(`took ${t.took.length === 1 ? `Line ${t.took[0]}` : `Lines ${listOf(t.took)}`} for the crew`);
    if (t.stood) yard.push(`stood against ${plural(t.stood, "Audit claim")} and held ${t.held}`);
    out.push([t.claims * 12 + t.stood * 6 + t.took.length * 20, `At the yard: ${listOf(yard)}.`]);
  }
  return out.sort((a, b) => b[0] - a[0]).map(([, s]) => cap(s));
}

/** Count a neighbour's era from the events they cause. Called once, from subscribe(). */
function subscribePeople(ctx: Ctx): void {
  const st = () => ctx.state;
  const on = (ev: string, f: (t: Tally, p: any, who: string) => void) => ctx.on(ev, (p) => {
    const who = String(p?.who ?? "");
    if (!who || who === "you" || who === "company" || !st().residents.some((r) => r.id === who && !r.isPlayer)) return;
    f(person(ctx, who).t, p, who);
  });
  const add = (list: (string | number)[], x: unknown, max = 12) => { if (x !== undefined && x !== null && x !== "" && !list.includes(x as never) && list.length < max) list.push(x as never); };
  on(EV.runSold, (t, p) => {
    t.runs++; t.runCr += Number(p?.credits) || 0;
    const road = String(p?.road ?? ""), m = road.match(/to the (\d+)-[A-Z] bin/);
    const key = m ? m[1]! : /gate/.test(road.split(" to ").pop() ?? "") ? "gate" : "";
    if (key) t.roads[key] = (t.roads[key] ?? 0) + 1;
  });
  on(EV.wantFilled, (t) => { t.wants++; });
  on(EV.placed, (t, p) => { t.crates += Number(p?.crates) || 0; });
  on(EV.inset, (t, p) => add(t.insets, Number(p?.level)));
  on(EV.official, (t) => { t.officials++; });
  on(EV.boss, (t, p) => add(t.bosses, String(p?.name ?? "the post")));
  on(EV.oldHand, (t) => { t.hands++; });
  on(EV.strayWoken, (t, p) => add(t.woke, p?.name, 4));
  on(EV.strayCleared, (t, p) => add(t.cleared, p?.name, 4));
  on(EV.visit, (t, p) => {
    t.visits++; if (p?.shownOut) t.shown++; t.paper += Number(p?.pay) || 0;
    if (p?.dept) t.rooms[String(p.dept)] = (t.rooms[String(p.dept)] ?? 0) + 1;
  });
  on(EV.strongroom, (t, p) => add(t.strong, p?.dept ? String(p.dept) : undefined));
  on(EV.bet, (t, p) => { t.bets++; t.staked += Number(p?.stake) || 0; t.back += Number(p?.returned) || 0; });
  on(EV.hearing, (t) => { t.claims++; });
  on(EV.lineTaken, (t, p) => { if (p?.crewId && p.crewId !== "company") add(t.took, String(p?.lineId ?? "")); });
  on(EV.auditHeard, (t, p) => { t.stood++; if (p?.held) t.held++; });
  on(EV.founded, (t, p) => add(t.founded, String(p?.what ?? "")));
  // The town names the largest holder when a scheme tops out; it is theirs to be known for.
  ctx.on(EV.toppedOut, (p) => {
    const who = String(p?.topHolder ?? "");
    if (who && who !== "you" && st().residents.some((r) => r.id === who && !r.isPlayer)) add(person(ctx, who).t.tops, String(p?.name ?? p?.schemeId ?? "scheme"), 4);
  });
}

/**
 * What the calendar and the Tote's book say about you and each neighbour, kept here because both are cleared after a
 * week or two: the machine each was last seen with, fights with your crew's machine on the other side, and your slips
 * on their fights. Called at each whistle, after the places have settled the shift.
 */
export function recordMet(ctx: Ctx): void {
  const st = ctx.state, s = slice(ctx);
  const mine = new Set(st.crews.find((c) => c.id === st.player.crewId)?.members ?? ["you"]);
  const isNb = (o?: string): o is string => !!o && o !== "you" && st.residents.some((r) => r.id === o && !r.isPlayer);
  const seen = new Set(s.seenFx);
  const done: string[] = [];
  for (const f of st.fixtures) {
    for (const x of [f.a, f.b]) if (isNb(x.owner)) person(ctx, x.owner).machine = { name: x.name, kind: x.kind, ...(Number.isFinite(x.points) ? { points: x.points } : {}) };
    if (!f.result) continue;
    done.push(f.id);
    if (seen.has(f.id)) continue;
    const ours = [f.a, f.b].find((x) => x.owner && mine.has(x.owner)), other = [f.a, f.b].find((x) => x !== ours);
    if (!ours || !other || !isNb(other.owner) || mine.has(other.owner)) continue;
    const m = person(ctx, other.owner).met;
    m.fights++;
    if (f.result.winner === ours.id) m.won++;
    (m.list ??= []).push({ era: st.clock.era, shift: f.shift, title: f.title, ours: ours.name, theirs: other.name, won: f.result.winner === ours.id, seconds: Math.round(f.result.seconds), mine: ours.owner === "you" });
    if (m.list.length > 3) m.list.splice(0, m.list.length - 3);
  }
  s.seenFx = done;
  const slips: any[] = (st.places as Record<string, any>).tote?.slips;
  if (!Array.isArray(slips)) return;
  const seenSlip = new Set(s.seenSlips), settled: string[] = [];
  for (const sl of slips) {
    if (sl?.who !== "you" || (sl.status !== "won" && sl.status !== "lost") || !Array.isArray(sl.legs)) continue;
    settled.push(String(sl.id));
    if (seenSlip.has(String(sl.id))) continue;
    const owners = new Set<string>();
    for (const leg of sl.legs) { const f = st.fixtures.find((x) => x.id === leg?.fid); for (const x of f ? [f.a, f.b] : []) if (isNb(x.owner)) owners.add(x.owner); }
    for (const o of owners) { const m = person(ctx, o).met; m.slips++; if (sl.status === "won") m.paid++; }
  }
  s.seenSlips = settled;
}

/**
 * Where a neighbour stands among the other 23 this era, on the counts that a resident would talk about. Each metric
 * says the first and, where it reads well, the second. A clause in lower case, with no full stop.
 */
interface Metric { key: string; min: number; of: (t: Tally) => number; first: (n: number) => string; second?: (n: number, lead: string) => string; level: (n: number, with_: string) => string }
const METRICS: Metric[] = [
  { key: "deep", min: 2, of: (t) => (t.insets.length ? Math.max(...t.insets) : 0), first: (n) => `went deeper than any of your neighbours this era, to Level ${n}`, second: (n, l) => `went down to Level ${n} this era, second only to ${l}`, level: (n, w) => `went down to Level ${n} this era, as deep as ${w}` },
  { key: "runs", min: 5, of: (t) => t.runs, first: (n) => `carried more holds than any of your neighbours this era, ${n}`, second: (n, l) => `carried ${n} holds this era, second only to ${l}`, level: (n, w) => `carried ${n} holds this era, level with ${w} for the most` },
  { key: "paper", min: 1000, of: (t) => t.paper, first: (n) => `brought more out of the Offices than any of your neighbours, ${thousands(n)} cr`, second: (n, l) => `brought ${thousands(n)} cr out of the Offices, second only to ${l}`, level: (n, w) => `brought ${thousands(n)} cr out of the Offices, level with ${w}` },
  { key: "visits", min: 4, of: (t) => t.visits, first: (n) => `clocked in at the Offices more nights than any of your neighbours, ${n}`, second: (n, l) => `clocked in at the Offices ${n} nights, second only to ${l}`, level: (n, w) => `clocked in at the Offices ${n} nights, as many as ${w}` },
  { key: "shown", min: 3, of: (t) => t.shown, first: (n) => `was shown out of the Offices more often than any of your neighbours, ${n} times`, level: (n, w) => `was shown out of the Offices ${n} times, as often as ${w}` },
  { key: "crates", min: 5, of: (t) => t.crates, first: (n) => `placed more crates on the wall than any of your neighbours, ${n}`, second: (n, l) => `placed ${n} crates on the wall, second only to ${l}`, level: (n, w) => `placed ${n} crates on the wall, level with ${w} for the most` },
  { key: "up", min: 200, of: (t) => t.back - t.staked, first: (n) => `kept the best book at the Tote of your neighbours, ${thousands(n)} cr up`, second: (n, l) => `finished ${thousands(n)} cr up at the Tote, second only to ${l}`, level: (n, w) => `finished ${thousands(n)} cr up at the Tote, level with ${w}` },
  { key: "down", min: 200, of: (t) => t.staked - t.back, first: (n) => `lost more at the Tote than any of your neighbours, ${thousands(n)} cr`, level: (n, w) => `lost ${thousands(n)} cr at the Tote, as much as ${w}` },
  { key: "bets", min: 10, of: (t) => t.bets, first: (n) => `had more bets settled at the Tote than any of your neighbours, ${n}`, second: (n, l) => `had ${n} bets settled at the Tote, second only to ${l}`, level: (n, w) => `had ${n} bets settled at the Tote, as many as ${w}` },
  { key: "claims", min: 2, of: (t) => t.claims, first: (n) => `had more claims heard at the yard than any of your neighbours, ${n}`, second: (n, l) => `had ${n} claims heard at the yard, second only to ${l}`, level: (n, w) => `had ${n} claims heard at the yard, as many as ${w}` },
  { key: "wants", min: 2, of: (t) => t.wants, first: (n) => `filled more wants at the gate than any of your neighbours, ${n}`, level: (n, w) => `filled ${n} wants at the gate, as many as ${w}` },
  { key: "hands", min: 2, of: (t) => t.hands, first: (n) => `brought up more old hands than any of your neighbours, ${n}`, level: (n, w) => `brought up ${n} old hands, as many as ${w}` },
];
export interface Standing { key: string; rank: 1 | 2; text: string }
/** Every neighbour's standing this era: firsts, ties for first and clear seconds, by resident id. */
export function standings(ctx: Ctx): Record<string, Standing[]> {
  const nb = neighbours(ctx.state), out: Record<string, Standing[]> = {};
  for (const r of nb) out[r.id] = [];
  for (const m of METRICS) {
    const vals = nb.map((r) => ({ r, n: m.of(person(ctx, r.id).t) })).filter((x) => x.n >= m.min).sort((a, b) => b.n - a.n);
    if (!vals.length) continue;
    const top = vals[0]!.n, firsts = vals.filter((x) => x.n === top);
    for (const x of firsts) {
      const others = firsts.filter((y) => y !== x).map((y) => y.r.name);
      out[x.r.id]!.push({ key: m.key, rank: 1, text: others.length ? m.level(x.n, listOf(others)) : m.first(x.n) });
    }
    const next = vals.find((x) => x.n < top);
    if (firsts.length === 1 && next && m.second && vals.filter((x) => x.n === next.n).length === 1) out[next.r.id]!.push({ key: m.key, rank: 2, text: m.second(next.n, firsts[0]!.r.name) });
  }
  return out;
}
/** What a neighbour might be known for, rarest kind first: deeds few do, then where they stand, then the ordinary. */
function knownCands(t: Tally, mine: Standing[]): { key: string; tier: number; text: string }[] {
  const c: { key: string; tier: number; text: string }[] = [];
  if (t.bosses.length) c.push({ key: `boss.${t.bosses[t.bosses.length - 1]}`, tier: 0, text: `beat ${plainName(t.bosses[t.bosses.length - 1])} at the foot of a horizon` });
  if (t.took.length) c.push({ key: `took.${t.took[0]}`, tier: 0, text: `took ${t.took.length === 1 ? `Line ${t.took[0]}` : `Lines ${listOf(t.took.slice(0, 3))}`} for the crew` });
  if (t.founded.length) c.push({ key: `founded.${t.founded[0]}`, tier: 0, text: `moved the founding of ${CHAIR_NAME[t.founded[0]!] ?? t.founded[0]}` });
  if (t.held) c.push({ key: "held", tier: 0, text: `stood for the crew's line against the Audit and held it${t.held > 1 ? ` ${t.held} times` : ""}` });
  if (t.tops.length) c.push({ key: `top.${t.tops[0]}`, tier: 0, text: `had the largest holding when the ${t.tops[0]} topped out` });
  if (t.cleared.length) c.push({ key: `cleared.${t.cleared[0]}`, tier: 0, text: `cleared the stray ${t.cleared[0]}` });
  for (const s of mine) c.push({ key: `${s.rank}.${s.key}`, tier: s.rank, text: s.text });
  if (t.strong.length) c.push({ key: `strong.${t.strong[t.strong.length - 1]}`, tier: 3, text: `opened the strongroom in ${deptName(t.strong[t.strong.length - 1]!)}` });
  if (t.officials) c.push({ key: "officials", tier: 3, text: `beat ${t.officials === 1 ? "a pit official" : plural(t.officials, "pit official")} below` });
  if (t.woke.length) c.push({ key: `woke.${t.woke[0]}`, tier: 3, text: `woke the stray ${t.woke[0]} below` });
  if (t.insets.length) c.push({ key: `inset.${Math.max(...t.insets)}`, tier: 3, text: `threw the inset on Level ${Math.max(...t.insets)}` });
  if (t.bets >= 10) c.push({ key: "tote", tier: 3, text: `had ${plural(t.bets, "bet")} settled at the Tote, ${t.back >= t.staked ? `${thousands(t.back - t.staked)} cr up` : `${thousands(t.staked - t.back)} cr down`}` });
  if (t.runs) c.push({ key: "runs", tier: 3, text: `carried ${plural(t.runs, "hold")} for ${thousands(t.runCr)} cr` });
  if (t.visits) c.push({ key: "visits", tier: 3, text: `clocked in at the Offices ${plural(t.visits, "night")}` });
  return c;
}
/**
 * What each neighbour is best known for this era, chosen so that the town does not read as one person: a deed few
 * have done first, then a first or second place among the neighbours, then the rarest of the ordinary.
 */
export function knownAll(ctx: Ctx): Record<string, string | null> {
  const nb = neighbours(ctx.state), st = standings(ctx);
  const cands = new Map(nb.map((r) => [r.id, knownCands(person(ctx, r.id).t, st[r.id] ?? [])]));
  const count: Record<string, number> = {};
  for (const list of cands.values()) for (const c of list) count[c.key] = (count[c.key] ?? 0) + 1;
  const out: Record<string, string | null> = {};
  for (const r of nb) {
    const list = cands.get(r.id)!;
    const best = list.map((c, i) => ({ c, i })).sort((a, b) => a.c.tier - b.c.tier || (a.c.tier >= 3 ? count[a.c.key]! - count[b.c.key]! : 0) || a.i - b.i)[0];
    out[r.id] = best ? `${cap(best.c.text)}.` : null;
  }
  return out;
}

/** "beat GANGER 7B in 0:39" for one row of the Tote's form book. */
function formRow(row: { r?: string; h?: string; t?: number; o?: string }): string {
  // The book writes the other machine as "LOOSE CHANGE, flipper"; in a sentence that is "LOOSE CHANGE (flipper)".
  const t = Number(row.t) || 0, at = `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`, o = String(row.o ?? "the other machine").replace(/, ([a-z ]+)$/, " ($1)");
  if (row.r === "W") return row.h === "pit" ? `put ${o} in the pit at ${at}` : row.h === "judges" ? `beat ${o} on the judges' cards` : `beat ${o} in ${at}`;
  if (row.r === "L") return row.h === "pit" ? `went into the pit against ${o} at ${at}` : row.h === "judges" ? `lost to ${o} on the judges' cards` : `lost to ${o} in ${at}`;
  return `drew with ${o}`;
}
/**
 * A neighbour's fights and slips: their machines' record from the Tote's form book (or, with no Tote, the results on
 * the calendar), the next fight on the calendar, and their slips this era with what is open now. Read defensively.
 */
export function fightsAndSlips(ctx: Ctx, r: Resident): string[] {
  const st = ctx.state, P = st.places as Record<string, any>, tote = P.tote, out: string[] = [];
  const forms: any[] = tote?.form && typeof tote.form === "object" ? Object.values(tote.form).filter((f: any) => f && f.owner === r.id && Number(f.n) > 0) : [];
  forms.sort((a, b) => (Number(b.last) || 0) - (Number(a.last) || 0));
  for (const f of forms.slice(0, 2)) {
    const n = Number(f.n) || 0, w = Number(f.w) || 0, l = Number(f.l) || 0;
    const last = Array.isArray(f.rows) ? f.rows[f.rows.length - 1] : undefined;
    out.push(`${f.name} has ${plural(n, "fight")} in the Tote's form book: won ${w}, lost ${l}${n - w - l > 0 ? `, drawn ${n - w - l}` : ""}.${last ? ` Last, ${formRow(last)}.` : ""}`);
  }
  if (!forms.length) {
    const fought = st.fixtures.filter((f) => f.result && [f.a, f.b].some((x) => x.owner === r.id));
    const won = fought.filter((f) => [f.a, f.b].some((x) => x.owner === r.id && x.id === f.result!.winner)).length;
    if (fought.length) out.push(`${plural(fought.length, "fight")} on the calendar lately, ${won === fought.length ? (fought.length === 1 ? "won" : "all won") : won === 0 ? "none won" : `${won} won`}.`);
  }
  const next = st.fixtures.filter((f) => !f.result && f.shift >= st.clock.shift && [f.a, f.b].some((x) => x.owner === r.id)).sort((a, b) => a.shift - b.shift)[0];
  if (next) out.push(`Next: ${next.title}, ${whenFrom(st, next.shift)}. ${next.a.name} against ${next.b.name}.`);
  const tally = tote?.era?.tally?.[r.id];
  const slips: any[] = Array.isArray(tote?.slips) ? tote.slips.filter((x: any) => x?.who === r.id) : [];
  if (tally && Number(tally.slips) > 0) {
    const n = Number(tally.slips), won = Number(tally.won) || 0, back = (Number(tally.returned) || 0) + (Number(tally.back) || 0), staked = Number(tally.staked) || 0;
    out.push(`${plural(n, "bet")} struck at the Tote this era, ${won} won: ${thousands(staked)} cr staked, ${thousands(back)} cr back.`);
  } else {
    const t = person(ctx, r.id).t;
    if (t.bets) out.push(`${plural(t.bets, "bet")} settled at the Tote this era: ${thousands(t.staked)} cr staked, ${thousands(t.back)} cr back.`);
  }
  const open = slips.filter((x) => x.status === "open").sort((a, b) => (Number(b.stake) || 0) - (Number(a.stake) || 0));
  if (open[0]) {
    const leg = Array.isArray(open[0].legs) ? open[0].legs[0] : undefined;
    out.push(`${open.length === 1 ? "One bet" : `${open.length} bets`} open now${leg?.label ? `, ${open.length === 1 ? "" : "the largest "}${Number(open[0].stake) || 0} cr on ${leg.label}${open[0].legs.length > 1 ? ` and ${plural(open[0].legs.length - 1, "more leg")}` : ""}` : ""}.`);
  }
  if (tote?.follow === r.id) out.push("You follow their bets at the Tote.");
  return out;
}

export interface ResidentCard {
  r: Resident; crew: string; mate: boolean;
  /** Where they stand among the neighbours this era (firsts and seconds), less the one they are known for. */
  standing: string[];
  /** Their machines' record, the next fight, their slips. */
  fights: string[];
  /** Their trade in the Company's words, and their machine with its build. */
  trade: string; machine: string;
  /** Their machine refitted at the bench since it last fought in public, in words, or null. */
  refit: string | null;
  /** What they are best known for this era, or null before they have done anything. */
  known: string | null;
  /** Their era in sentences; Register entries (the first few, and how many more); their latest notices; eras gone by. */
  era: string[]; entries: string[]; moreEntries: number; deeds: { when: string; t: string }[]; past: string[];
  holds: string[];
  /** BETWEEN YOU, as labelled rows: what stands between the reader and them. Seen by the two of you only. */
  betweenRows: { k: string; t: string }[];
  /** The same rows as sentences, for a check or a narrow screen. */
  between: string[];
  /** Commended stamps you have entered on this card this era. */
  commended: number;
  /** "Branch 19. Lamp lit." A crew-mate's lamp says the day it went out; nobody's card says an hour. */
  lamp: string;
  /** The door plate they picked from the Company's stock, or null before they have. */
  plate: string | null;
  /** Your door is shut to them. Only you see this, on your own side of the card. */
  shutByYou: boolean;
  /** What they have pinned and how far along it is ("The attic: 3 of 8 plate in store, 300 of 800 cr"), or null. */
  pin: string | null;
  /** At the head of BETWEEN YOU: how they answer you, in words ("mara has time for you."). */
  answers: string;
  /** Under it, up to three of the latest deeds between you, either way, each a sentence with its day. */
  answersWhy: string[];
  /** Their manner, on the public part of the card: Open-handed, Even or Close. */
  manner: string;
}
/** How a resident answers the person, by its regard for them: four bands, in words, never a number. */
export const ANSWER_BANDS: { min: number; words: string }[] = [
  { min: 4, words: "answers you readily" },
  { min: 1.5, words: "has time for you" },
  { min: -1, words: "answers you as anybody" },
  { min: -Infinity, words: "is slow to answer you" },
];
export const MANNER_WORDS: Record<string, string> = { open: "Open-handed", even: "Even", close: "Close" };
const safeManner = (ctx: Ctx, id: string): string => { try { return ctx.manner(id); } catch { return "even"; } };
/** "mara has time for you.": the one line the card and the slip form print of how a neighbour answers the person. */
export function answersLine(ctx: Ctx, id: string): string {
  let reg = 0;
  try { reg = ctx.regard(id, "you"); } catch { reg = 0; }
  const band = ANSWER_BANDS.find((b) => (Number.isFinite(reg) ? reg : 0) >= b.min) ?? ANSWER_BANDS[2]!;
  return `${ctx.state.residents.find((r) => r.id === id)?.name ?? id} ${band.words}.`;
}
/**
 * Why, in short sentences with a day, newest first: the latest deeds between the person and a neighbour in both
 * directions, as ctx.did was given them ("mara sent you 2 grit on a slip, Tuesday." "You left mara's slip, Monday.").
 */
export function answersWhy(ctx: Ctx, id: string, n = 3): string[] {
  const st = ctx.state, name = st.residents.find((r) => r.id === id)?.name ?? id;
  const get = (by: string, to: string) => { try { return ctx.betweenWhy(by, to) ?? []; } catch { return []; } };
  const all = [...get(id, "you").map((x) => ({ ...x, by: id })), ...get("you", id).map((x) => ({ ...x, by: "you" }))]
    .filter((x) => typeof x.t === "string" && x.t.trim() && Number.isFinite(x.at))
    .sort((a, b) => b.at - a.at);
  return all.slice(0, n).map((x) => `${x.by === "you" ? "You" : name} ${x.t.trim().replace(/[.\s]+$/, "")}, ${dayOnly(st, x.at)}.`);
}
/** A resident's pin in print, for their card: the want's title and how far along it is. */
export function pinWords(ctx: Ctx, who: string): string | null {
  const id = pinOf(ctx, who);
  if (!id) return null;
  const w = wantsOf(ctx, who).find((x) => x.id === id);
  if (!w) return pins(ctx).titles[who] ?? null;
  const p = progressText(w);
  return `${w.title}${p ? `: ${p}` : ""}.`;
}
/**
 * A machine in one line, as the bench describes the build fitted: "TIN OPENER, saw, own pattern, 58 of 60 points".
 * The player's machine carries the build on `state.player.bot`; a neighbour's is what was last seen on the calendar.
 */
export function machineWords(ctx: Ctx, owner: string, m: { name: string; kind: string; build?: unknown; points?: number }): { text: string; points: number; budget: number; own: boolean } {
  try {
    const f = ctx.engine.stock(m.kind as never, { owner, name: m.name, ...(m.points !== undefined && owner !== "you" ? { points: m.points } : {}) });
    if (m.build !== undefined && m.build !== null) f.build = m.build;
    const d = ctx.engine.describe(f);
    const budget = Number((d.lines[0] ?? "").match(/of (\d+) points/)?.[1]) || 60;
    const text = typeof ctx.engine.brief === "function" ? ctx.engine.brief(f) : `${m.name}, ${m.kind}, ${d.points} of ${budget} points`;
    return { text, points: d.points, budget, own: /own pattern/.test(text) };
  } catch { return { text: `${m.name}, ${m.kind}`, points: 60, budget: 60, own: false }; }
}
/**
 * A neighbour's machine refitted at the bench since it last fought in public (the yard keeps the refit and the last
 * fight, `state.places.lines.refits` and `.fought`, read here defensively): what it is now, what it was tried against.
 */
export function refitLine(ctx: Ctx, id: string): string | null {
  const L = (ctx.state.places as Record<string, any>).lines;
  const r = L?.refits?.[id] as { abs: number; kind: Kind; was: Kind; pattern: Printed; against: string; p0: number; p1: number } | undefined;
  if (!r || typeof r.abs !== "number" || typeof r.kind !== "string") return null;
  const fought = Number(L?.fought?.[id]);
  if (Number.isFinite(fought) && fought > r.abs) return null;
  let what = `${r.kind}`;
  try { what = printedWords(r.kind, r.pattern); } catch { /* a pattern this build does not know */ }
  const day = shortWhen(((r.abs % SHIFTS_PER_ERA) + SHIFTS_PER_ERA) % SHIFTS_PER_ERA).split(" ")[0];
  return `Now ${what}${r.was !== r.kind ? `, in place of a ${r.was}` : ""}, fitted ${day}. Tried against ${r.against}: ${Math.round(r.p1 * 100)} in 100, from ${Math.round(r.p0 * 100)}.`;
}
export function residentCard(ctx: Ctx, id: string): ResidentCard | null {
  const st = ctx.state, era = st.clock.era;
  const r = neighbours(st).find((x) => x.id === id);
  if (!r) return null;
  const crew = st.crews.find((c) => c.id === r.crewId), myCrew = st.crews.find((c) => c.id === st.player.crewId);
  const mine = new Set(myCrew?.members ?? ["you"]);
  const P = st.places as Record<string, any>;
  const p = person(ctx, id), t = p.t;
  const keeper = P.lines?.keepers?.[r.crewId] as { name: string; kind: string } | undefined;
  const stands = !!keeper && !!p.machine && keeper.name === p.machine.name;
  const seenM = p.machine ?? machineFor(ctx, r.id);
  const machine = seenM ? `${machineWords(ctx, r.id, seenM).text}.${stands ? ` It stands for ${crew?.name ?? "the crew"} at hearings.` : ""}` : "None seen on the calendar yet.";
  const all = st.register.filter((e) => e.era === era && named(e.who, r.name));
  // "First to throw the inset on Level 1 (third, Week 1, Tue 06.00)": the place is said only when it is not the first.
  const entries = all.slice(-4).reverse().map((e) => `${e.what} (${e.record ? "a record, " : e.rank === 2 ? "second, " : e.rank === 3 ? "third, " : ""}${weekWhen(e.shift)})`);
  const deeds: ResidentCard["deeds"] = [];
  for (const d of dated(st)) {
    if (d.era !== era || deeds.length >= 4) break;
    // A hooter is said again on the board; the board's line is the one kept.
    if (d.n.place === "goals" || d.n.kind === "hooter" || classify(st, d.n).who !== r.id) continue;
    // On their own card the name is left off: "fitch (Branch 19) carried 20 coolant" reads "Carried 20 coolant".
    const text = d.n.text.startsWith(`${r.name} `) ? cap(d.n.text.slice(r.name.length + 1).replace(/^(\(Branch \d+\)|of Branch \d+) /, "")) : d.n.text;
    // The day only: a card never shows the hour a resident was about.
    deeds.push({ when: `Week ${Math.floor(d.n.shift / SHIFTS_PER_WEEK) + 1}, ${shortWhen(d.n.shift).split(" ")[0]}`, t: text });
  }
  const holds: string[] = [];
  const held = st.lines.filter((l) => l.holder === r.crewId);
  holds.push(held.length ? `${crew?.name ?? "The crew"} holds ${held.map((l) => `Line ${l.id} (${l.good})`).join(", ")}.` : `${crew?.name ?? "The crew"} holds no line.`);
  const favours: any[] = Array.isArray(P.trade?.favours) ? P.trade.favours.filter((f: any) => f && !f.paid && !f.lapsed) : [];
  const fHeld = favours.filter((f) => f.heldBy === r.id).length;
  if (fHeld) holds.push(`${plural(fHeld, "favour")} in the ledger at the gate.`);
  if (all.length) holds.push(`${plural(all.length, "line")} in the Register this era.`);

  // BETWEEN YOU: what stands between the reader and them, labelled as the part's card has it. Never an hour last seen,
  // a slip let lapse or a door shut.
  const rows: { k: string; t: string }[] = [];
  const row = (k: string, t: string) => rows.push({ k, t });
  const N = nb(ctx), them = `${r.name}'s`;
  if (r.crewId === st.player.crewId) row("Crew", `A crew-mate, ${crew?.name ?? "your crew"}. A machine goes into a hearing on its owner's press and no other way.`);
  const list = p.met.list ?? [];
  if (p.met.fights) {
    const n = p.met.fights, w = p.met.won;
    const said = list.slice(-2).map((m, i, a) => `${n - a.length + i + 1}. ${m.title.replace(/^Hearing, /, "")}, ${m.era === st.clock.era ? shortWhen(m.shift) : `Era ${m.era}`}: ${m.won ? `${m.mine ? "your" : "your crew's"} ${m.ours} beat ${them} ${m.theirs}` : `${them} ${m.theirs} beat ${m.mine ? "your" : "your crew's"} ${m.ours}`}${m.seconds ? ` in ${m.seconds} s` : ""}.`);
    row("Hearings", said.length ? said.join(" ") : n === 1 ? `1 fight with your crew's machine against ${them}: ${w ? "your side won it" : `${them} side won it`}.`
      : `${n} fights with your crew's machine against ${them}: your side won ${w === n ? (n === 2 ? "both" : `all ${n}`) : w === 0 ? "none" : w}.`);
  }
  const bouts = boutsBetween(N, "you", r.id);
  if (bouts.length) {
    const said = bouts.slice(-2).map((b, i, a) => {
      const yoursA = b.a === "you", ym = yoursA ? b.am : b.bm, tm = yoursA ? b.bm : b.am;
      const youWon = b.winner !== null && (b.winner === "a") === yoursA;
      const when = b.era === st.clock.era ? shortWhen(b.shift) : `Era ${b.era}`;
      return `${bouts.length - a.length + i + 1}. ${when}: ${b.winner === null ? `your ${ym} and ${them} ${tm} drew` : youWon ? `your ${ym} beat ${them} ${tm}` : `${them} ${tm} beat your ${ym}`}.`;
    });
    row("Bouts", said.join(" "));
  }
  const given: string[] = [];
  const pats = N.patterns.filter((x) => (x.from === "you" && x.to === r.id) || (x.from === r.id && x.to === "you"));
  for (const x of pats.slice(-2)) given.push(x.from === "you" ? `${r.name} holds your pattern of ${x.name}.` : `You hold ${them} pattern of ${x.name}.`);
  const handed = N.clock.holders.filter((h) => (h.from === "you" && h.who === r.id) || (h.from === r.id && h.who === "you"));
  for (const h of handed.slice(-1)) given.push(h.from === "you" ? `You handed ${r.name} the carriage clock.` : `${r.name} handed you the carriage clock.`);
  // Brass plates from the ticket office (state.places.progress.plates, {from, to, deed}): cast between the two of you.
  for (const x of ((P.progress?.plates ?? []) as { from: string; to: string; deed: string }[]).filter((x) => (x.from === "you" && x.to === r.id) || (x.from === r.id && x.to === "you")).slice(-2)) given.push(x.from === "you" ? `You cast ${r.name} a brass plate, for: ${x.deed}` : `${r.name} cast you a brass plate, for: ${x.deed}`);
  if (given.length) row("Given", given.join(" "));
  const owesYou = favours.filter((f) => f.heldBy === "you" && f.owedBy === r.id).length;
  const youOwe = favours.filter((f) => f.heldBy === r.id && f.owedBy === "you").length;
  row("Owed", owesYou || youOwe ? [owesYou ? `${r.name} owes you ${plural(owesYou, "favour")}.` : "", youOwe ? `You owe ${r.name} ${plural(youOwe, "favour")}.` : ""].filter(Boolean).join(" ") : "Nothing either way.");
  const book = slice(ctx).stamps[r.id];
  const say = (e: Exchanged) => STAMPS.filter((k) => (e[stampKey(k)] ?? 0) > 0).map((k) => `${e[stampKey(k)]} ${cap(k.toLowerCase())}`).join(", ");
  const stampsSaid = [book && sumOf(book.given) ? `Yours on ${them} deeds: ${say(book.given)}.` : "", book && sumOf(book.got) ? `${them} on yours: ${say(book.got)}.` : ""].filter(Boolean);
  if (stampsSaid.length) row("Stamps", stampsSaid.join(" "));
  // Slips open between you. A lapsed one is not said, nor one sent to a shut door.
  const yourOpen = openFrom(N, "you").filter((x) => x.to === r.id), theirOpen = openTo(N, "you").filter((x) => x.from === r.id);
  const answered = N.slips.filter((x) => x.status === "done" && ((x.from === "you" && x.to === r.id) || (x.from === r.id && x.to === "you")));
  const slipSaid = [
    ...yourOpen.map((x) => `Yours to ${r.name} is open to ${dayHour(st, x.until)}: ${x.text.split("\n")[0]}`),
    ...theirOpen.map((x) => `${them} to you is open to ${dayHour(st, x.until)}: ${x.text.split("\n")[0]}`),
    answered.length ? `${plural(answered.length, "slip")} answered between you.` : "",
  ].filter(Boolean);
  if (slipSaid.length) row("Slips", slipSaid.join(" "));
  // On the wall: a scheme where their crates stand beside yours.
  const schemes = townSchemes(st) ?? [];
  const wall = schemes.filter((x) => (x.crates?.you ?? 0) > 0 && (x.crates?.[r.id] ?? 0) > 0).map((x) => `${x.key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase())}`);
  if (wall.length) row("On the wall", `${listOf(wall.slice(-2))}: ${them} crates stand beside yours.`);
  const due = st.fixtures.filter((f) => !f.result && [f.a, f.b].some((x) => x.owner === r.id) && [f.a, f.b].some((x) => x.owner && mine.has(x.owner) && x.owner !== r.id)).sort((a, b) => a.shift - b.shift);
  if (due[0]) row("To come", `${due[0].title}, ${whenFrom(st, due[0].shift)}. ${due[0].a.name} against ${due[0].b.name}.`);
  const tote: string[] = [];
  if (p.met.slips) tote.push(`${plural(p.met.slips, "bet")} of yours settled on ${them} fights: ${p.met.paid === 0 ? "none paid" : p.met.paid === p.met.slips ? (p.met.slips === 1 ? "it paid" : "every one paid") : `${p.met.paid} paid`}.`);
  const open: any[] = Array.isArray(P.tote?.slips) ? P.tote.slips.filter((x: any) => x?.who === "you" && x.status === "open" && Array.isArray(x.legs) && x.legs.some((l: any) => st.fixtures.some((f) => f.id === l?.fid && [f.a, f.b].some((y) => y.owner === r.id)))) : [];
  if (open.length) tote.push(`${plural(open.length, "bet")} riding on a fight of ${them}.`);
  if (tote.length) row("The Tote", tote.join(" "));
  const between = rows.map((x) => `${x.k}: ${x.t}`);
  const out = lampOutSince(ctx, r.id);
  const lamp = `${crew?.name ?? ""}. ${out === null ? "Lamp lit." : r.crewId === st.player.crewId && out ? `Lamp out since ${out}.` : "Lamp out."}`;
  // Known for: what sets them apart from the other 23 this era. The Audit's picture keeps a best deed of its own; the
  // card uses it only where the count here has nothing.
  const pic = P.audit?.deeds?.[r.id]?.text as string | undefined;
  const known = knownAll(ctx)[r.id] ?? (pic ? `${pic}.`.replace(/\.\.$/, ".") : null);
  const standing = (standings(ctx)[r.id] ?? []).map((x) => `${cap(x.text)}.`).filter((x) => x !== known).slice(0, 3);
  const fights = fightsAndSlips(ctx, r);
  // The Tote's line in the era is said under fights and slips when there is one there.
  const eraLines = eraSentences(t).filter((x) => !(fights.some((f) => /at the Tote/.test(f)) && /^Had \d+ bets? settled at the Tote/.test(x)));
  return {
    r, crew: crew?.name ?? "", mate: r.crewId === st.player.crewId, trade: tradeWords(r, t), machine, refit: refitLine(ctx, r.id), known, standing, fights,
    era: eraLines, entries, moreEntries: Math.max(0, all.length - entries.length), deeds, past: [...p.past].reverse(), holds, between, betweenRows: rows, commended: t.commended,
    lamp, plate: N.plates[r.id] ?? null, shutByYou: doorShut(N, "you", r.id), pin: pinWords(ctx, r.id),
    answers: answersLine(ctx, r.id), answersWhy: answersWhy(ctx, r.id), manner: MANNER_WORDS[safeManner(ctx, r.id)] ?? "Even",
  };
}

/** How much a notice matters to the town, for choosing the one line of town news and the week's lines. */
const WEIGH: [RegExp, number][] = [
  [/topped out|took Line|takes Line|lost Line|holds Line|founded|elected|Mayor|Audit/i, 5], [/Register|first to|record/i, 4],
  [/main\b.*\bset|mains|stray|train (left|leaves)|charter|strongroom/i, 3], [/hearing|claim|inset|favour/i, 2],
];
export function consequence(it: { t: string; k?: string }): number {
  let n = it.k === "hooter" ? 6 : it.k === "board" ? 2 : 0;
  for (const [re, w] of WEIGH) if (re.test(it.t)) { n += w; break; }
  return n;
}

export interface PersonNews { who: string; name: string; crew: string; mate: boolean; items: ReportItem[]; /** The two deeds that matter most, and how many more there were. */ deeds: string[]; more: number }
export interface ReportView {
  /** Lines about you, your machine or your crew's business. */
  touches: ReportItem[];
  hooters: ReportItem[];
  people: PersonNews[];
  town: ReportItem | null;
  /** Everything else that was posted, kept and folded. */
  rest: ReportItem[];
  /** Nothing about you and nothing on the hooter: the report is one line and a fold. */
  dull: boolean;
}
/** What a hooter is about, so that the board's notice of the same deed by the same hand is not read out twice. */
const TOPICS = [/inset/i, /strongroom/i, /stray|woken|bounty/i, /official|deputy|onsetter|beaten|beat /i, /found/i, /topp/i, /conveyor|pumps|dampers|shutters|\bmain/i];
/** A hooter in the report is its head: sentences until there is enough to say who did what. The board keeps the whole of it. */
export function brief(t: string, enough = 40): string {
  let acc = "";
  // "No. 3" and "Ref. 12" are not the end of a sentence.
  for (const sn of t.split(/(?<!\b(?:No|Ref|Mr|Mrs|St)\.)(?<=\.) /)) { acc = acc ? `${acc} ${sn}` : sn; if (acc.length >= enough) break; }
  return acc;
}
/**
 * A report read as news about people. What touches you leads: your own lines, any line that names you, your machine or
 * your crew, and your crew-mates' business at the yard and the gate (their own errands are theirs, and go with the
 * neighbours). Then the hooters, cut to their heads. Then up to three residents, one row each however much they did,
 * and one line of town news, each only when it is of some consequence. The rest is kept, folded. A shift with nothing
 * for you and nothing on the hooter is said in one line.
 */
export function reportView(st: WorldState, rep: Report): ReportView {
  const crewName = st.crews.find((c) => c.id === st.player.crewId)?.name ?? "";
  const mineWords = [isSigned(st) ? st.player.name : "", crewName, st.player.bot?.name ?? ""].filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const aboutYou = (it: ReportItem) => it.g === "yours" || /\byou(r|rs)?\b/i.test(it.t) || mineWords.some((w) => named(it.t, w))
    || (it.g === "crew" && /claim|hearing|\bLine \d|favour|\bwant\b/i.test(it.t));
  const hooters = rep.items.filter((it) => it.g === "hooter");
  const touches = rep.items.filter((it) => it.g !== "hooter" && aboutYou(it));
  // Said already by a hooter: the same hand on the same matter.
  const echo = (it: ReportItem) => hooters.some((hz) => { const re = TOPICS.find((x) => x.test(hz.t)); return !!re && re.test(it.t) && (it.who ? it.who === hz.who : !hz.who || hz.t.includes(it.c)); });
  const left = rep.items.filter((it) => it.g !== "hooter" && !aboutYou(it) && !echo(it));
  const dull = !rep.week && !touches.length && !hooters.length && !rep.passed?.length && !rep.notes?.length;
  const byWho = new Map<string, ReportItem[]>();
  for (const it of left) if (it.who) byWho.set(it.who, [...(byWho.get(it.who) ?? []), it]);
  const all: (PersonNews & { best: number; score: number })[] = [...byWho.entries()].map(([who, list]) => {
    const r = st.residents.find((x) => x.id === who);
    const name = r?.name ?? who, mate = r?.crewId === st.player.crewId;
    const items = [...list].sort((a, b) => consequence(b) - consequence(a));
    // "mara sold a run of 14 cells" under mara's name reads "sold a run of 14 cells".
    // Each deed is said by its head, so that a neighbour's row stays a row.
    const strip = (it: ReportItem) => brief(it.t.startsWith(`${name} `) ? it.t.slice(name.length + 1).replace(/^(\(Branch \d+\)|of Branch \d+) /, "") : it.t, 30).replace(/[.:;,]$/, "");
    return {
      who, name, crew: st.crews.find((c) => c.id === r?.crewId)?.name ?? "", mate, items, deeds: items.slice(0, 2).map(strip), more: Math.max(0, items.length - 2),
      best: consequence(items[0]!), score: items.reduce((a, it) => a + 1 + consequence(it), 0) + (mate ? 3 : 0),
    };
  });
  all.sort((a, b) => b.score - a.score);
  const people: PersonNews[] = all.filter((p) => p.best >= 2).slice(0, dull ? 1 : 3).map(({ best: _b, score: _s, ...p }) => p);
  const shown = new Set<ReportItem>([...touches, ...hooters, ...people.flatMap((p) => p.items)]);
  let town: ReportItem | null = null;
  if (!dull || !people.length) for (const it of left) if (!shown.has(it) && !it.who && consequence(it) >= 3 && consequence(it) > (town ? consequence(town) : 0)) town = it;
  if (town) shown.add(town);
  return { touches, hooters, people, town, rest: rep.items.filter((it) => !shown.has(it)), dull };
}

/** Monday's first whistle: the three or four things of the week just gone that mattered, each with a name on it. */
export function weekInTown(st: WorldState): { t: string; who?: string }[] {
  const era = st.clock.era, from = st.clock.shift - SHIFTS_PER_WEEK;
  const cands: { t: string; who?: string; n: number; at: number }[] = [];
  for (const e of st.register) {
    if (e.record || e.rank !== 1 || (e.era === era ? e.shift < from : !(e.era === era - 1 && st.clock.shift === 0 && e.shift >= SHIFTS_PER_ERA - SHIFTS_PER_WEEK))) continue;
    cands.push({ t: `${shownWho(st, e.who) === "you" ? "You" : shownWho(st, e.who)} went into the Register: ${e.what.charAt(0).toLowerCase()}${e.what.slice(1)}.`, who: st.residents.find((r) => r.name === e.who)?.id, n: 7, at: e.shift });
  }
  for (const d of dated(st)) {
    if (d.age > SHIFTS_PER_WEEK) break;
    if (d.n.place === "goals") continue;
    const k = classify(st, d.n), n = consequence({ t: d.n.text, k: d.n.kind });
    if (n >= 4 && (k.who || k.g === "yours" || k.g === "crew" || k.g === "town")) cands.push({ t: d.n.text, who: k.who, n: n + (k.who ? 1 : 0), at: d.n.shift });
  }
  cands.sort((a, b) => b.n - a.n);
  const out: typeof cands = [], per: Record<string, number> = {};
  for (const c of cands) {
    if (out.length >= 4) break;
    const key = c.who ?? "town";
    // One line a resident, and no deed told twice (a first is in the Register and on the board).
    const topic = c.t.split(/\s+/).slice(0, 3).join(" ");
    if ((per[key] ?? 0) >= (c.who ? 1 : 2) || per[topic] || out.some((o) => o.t === c.t)) continue;
    per[key] = (per[key] ?? 0) + 1; per[topic] = 1;
    out.push(c);
  }
  // A week's line is the head of its notice.
  return out.sort((a, b) => a.at - b.at).map(({ t, who }) => ({ t: brief(t), who }));
}

// ---------------------------------------------------------------------------------------------------------------
// The docket's first screen leads with the day sheet (visit.md). The Tonight cards chosen by place and by unsigned
// Induction rows are gone; in weeks 7 and 8 the Audit's most urgent job is the one card printed above the sheet.

/** The one card the docket prints above the day sheet: the Audit's most urgent job in weeks 7 and 8. */
export interface TonightCard { line: GLine; head: string; more: string; induction?: InductionRow; /** Printed over the card in place of the place's name. */ kicker?: string; urgent?: boolean }
const fromOf = (l: DocketLine) => (l as { from?: string }).from;
/** Weeks 7 and 8: the Company is up from the gate. */
export const auditOn = (st: WorldState) => st.clock.shift >= SHIFTS_PER_ERA - 2 * SHIFTS_PER_WEEK;
/**
 * The most urgent Audit job on the docket, from whichever band the Audit put it in: a Company claim on your crew's line,
 * then your unspent turn on the resolution, then the standing notice of the march.
 */
export function auditJob(by: Record<DocketLine["span"], GLine[]>): GLine | undefined {
  const lines = [...by.tonight, ...by.week, ...by.era].filter((l) => fromOf(l) === "audit" && l.go);
  const urgency = (l: GLine) => (l.span === "tonight" ? 3 : /(turn|say) is unspent/i.test(l.text) ? 2 : l.span === "week" ? 1 : 0);
  return lines.sort((a, b) => urgency(b) - urgency(a))[0];
}
/** A line's next weekly hearing after shift `s`: its hour, or the hour its keeper has set once that is in force (lines owns both). */
function nextLineHearing(l: { hearing: { day: number; whistle: number }; hearingNext?: { day: number; whistle: number; from: number } }, s: number): number {
  const after = (hr: { day: number; whistle: number }, x: number) => { let H = x - (x % SHIFTS_PER_WEEK) + hr.day * 3 + hr.whistle; if (H <= x) H += SHIFTS_PER_WEEK; return H; };
  const H = after(l.hearing, s), p = l.hearingNext;
  return p && (H >= p.from || s >= p.from - 1) ? after(p, Math.max(s, p.from - 1)) : H;
}
export interface Dated2 { shift: number; when: string; what: string; go?: { place: string; sub?: string }; yours?: boolean; /** The countdown to the gates, which leads the strip. */ gates?: boolean }
/**
 * The dated things of the week ahead, in time order: your crew's fights, your lines' hearings, the train, the mains,
 * the meeting. Once the Audit is posted the strip opens with the count of whistles to the gates.
 */
export function weekStrip(ctx: Ctx): Dated2[] {
  const st = ctx.state, cur = st.clock.shift, wk = Math.floor(cur / SHIFTS_PER_WEEK), w0 = wk * SHIFTS_PER_WEEK;
  const crewIds = new Set(st.crews.find((c) => c.id === st.player.crewId)?.members ?? ["you"]);
  const out: Dated2[] = [], seen = new Set<string>();
  const add = (shift: number, what: string, go?: Dated2["go"], yours?: boolean) => {
    const k = `${shift}|${what}`;
    // The whistle `cur` has been settled: whatever fell on it (a hearing, the train) has happened and is not to come.
    if (shift <= cur || shift > cur + SHIFTS_PER_WEEK || shift >= SHIFTS_PER_ERA || seen.has(k)) return;
    seen.add(k);
    out.push({ shift, when: whenFrom(st, shift), what, go, yours });
  };
  for (const f of st.fixtures) {
    if (f.result || ![f.a.owner, f.b.owner].some((o) => o && crewIds.has(o))) continue;
    const side = [f.a, f.b].find((x) => x.owner && crewIds.has(x.owner))!, other = side === f.a ? f.b : f.a;
    const whose = side.owner === "you" ? "your" : `${st.residents.find((r) => r.id === side.owner)?.name ?? "a crew-mate"}'s`;
    const title = f.title.replace(/^Company exhibition, the town ground$/, "Exhibition").replace(/^Exhibition, the town ground$/, "Exhibition");
    add(f.shift, `${title}: ${whose} ${side.name} against ${other.name}`, { place: f.by === "lines" || f.by === "audit" ? "lines" : "tote" }, true);
  }
  // While the Audit marches the gangs' weekly claims stand down: a held line is heard only when a unit files on it.
  const marching = ctx.mod(MOD.auditMarch, 0) >= 1;
  for (const l of marching ? [] : st.lines.filter((x) => x.holder === st.player.crewId)) {
    const at = nextLineHearing(l, cur);
    if (!out.some((o) => o.shift === at && o.what.includes(`Line ${l.id}`))) add(at, `Line ${l.id} hearing: your crew keeps it or loses it`, { place: "lines" }, true);
  }
  for (const base of [w0, w0 + SHIFTS_PER_WEEK]) {
    add(base + 14, "The goods train leaves", { place: "town" });
    add(base + 20, "The mains are set by the town's say", { place: "knockon", sub: "mains" });
    if ((Math.floor(base / SHIFTS_PER_WEEK) + 1) % 2 === 0) add(base + 19, "The streets meet", { place: "town", sub: "hall" });
  }
  out.sort((a, b) => a.shift - b.shift);
  const strip = out.slice(0, 7);
  const audit = (st.places as Record<string, any>).audit;
  if (audit?.posted || auditOn(st)) {
    const left = SHIFTS_PER_ERA - cur, held = st.lines.filter((l) => l.holder).length;
    strip.unshift({
      shift: SHIFTS_PER_ERA, gates: true, when: `${left} ${left === 1 ? "whistle" : "whistles"}`,
      what: `to the gates. The Audit closes Era ${st.clock.era} after Sunday 22.00, Week ${WEEKS_PER_ERA}. The town holds ${held} of ${st.lines.length} lines.`,
      go: { place: "knockon", sub: "audit" },
    });
  }
  return strip;
}
