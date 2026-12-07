/**
 * The book of rules, as it is used: the hand a newcomer is put with turns down the corner of one rule at a time, as the
 * newcomer's situation calls for it; twice the hand shows by doing (a place in the cage, a second signature); when the
 * Induction card is stamped the Company pays the hand an instructing allowance, and from then on any crew-mate who looks
 * in may turn down a corner of the later rules, one a week across the crew. DOM-free; runs under Node.
 *
 * Every word a player reads comes from content.json (book.ts). Other systems' state is read defensively, never imported.
 */
import { EV } from "../../core/keys";
import { SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type DocketLine } from "../../core/types";
import { pickMentor } from "../../core/world";
import { RULE, fill, form, ruleHome, words, type RuleDef } from "./book";

export const ID = "handbook";
/** The instructing allowance the Company pays the hand when the newcomer's Induction card is stamped. */
export const ALLOWANCE = 80;
/** The Register's line for the hand, and what passes between them and the person (ctx.did weight). */
export const REGISTER_LINE = "Brought on a new hand";
export const SHOWED_WEIGHT = 2;
/** How many times a slip the hand sends is tried again when goals refuses it (its limits). */
export const SLIP_TRIES = 3;
/** A place in the cage is asked for one of the next this-many whistles. */
export const CAGE_AHEAD = 6;
/** A signature is asked for a 22.00 no further ahead than this (the Offices honour nothing past a week). */
export const SIGNATURE_AHEAD = 21;
/** A dock this full, at a line the crew holds, wants carrying off. */
export const DOCK_FULL = 6;
/** Turned corners on the docket at once. */
const DOCKET_CORNERS = 3;

// ---------------------------------------------------------------------------------------------------------------
// The slice

export interface Corner {
  /** Rule id. */
  id: string;
  /** Resident id of the hand who turned it down. */
  by: string;
  /** Absolute whistle it was turned. */
  at: number;
  /** Absolute whistle the person opened the rule, once they have. */
  read?: number;
  /** Turned by a crew-mate after induction (a later rule). */
  later?: boolean;
}
export interface SlipTry {
  /** The corner that sends it has been turned. */
  due: boolean;
  /** Times goals refused it. */
  tries: number;
  /** Sent and kept by goals. */
  sent: boolean;
  /** The whistle it asks for, and its id, once sent. */
  at?: number;
  id?: string;
}
export interface HandbookSlice {
  v: 1;
  corners: Corner[];
  /** Personnel's notice that the person is put with the hand has been posted. */
  told: boolean;
  /** The allowance has been paid (or there was nobody to pay it to). */
  inducted: boolean;
  /** Absolute week (whistle / SHIFTS_PER_WEEK) a crew-mate last turned down a later corner. */
  laterWeek: number;
  slips: { cage: SlipTry; signature: SlipTry };
  /** Whistles running that the person's charge has stood at the bank's maximum. */
  atMax: number;
  /** What the person has done, kept here because other slices reset at the Audit or may be absent. */
  did: {
    posted: boolean; openBox: boolean; filed: boolean; lostHearing: boolean; below: boolean; lostFace: boolean;
    inset: boolean; clocked: boolean; bet: boolean; placed: boolean;
  };
  /** Places the person has acted in (by a press or a posting), for the rules drawn closed to a newcomer. */
  acted: string[];
}
const freshTry = (): SlipTry => ({ due: false, tries: 0, sent: false });
function fresh(done: boolean): HandbookSlice {
  return {
    v: 1, corners: [], told: false, inducted: done, laterWeek: -1, slips: { cage: freshTry(), signature: freshTry() }, atMax: 0,
    did: { posted: false, openBox: false, filed: false, lostHearing: false, below: false, lostFace: false, inset: false, clocked: false, bet: false, placed: false },
    acted: [],
  };
}
export function slice(ctx: Ctx): HandbookSlice {
  // A town whose card was stamped before the book came is not paid again for it.
  const s = ctx.place<HandbookSlice>(ID, () => fresh(!!ctx.state.tutorial?.done));
  const f = fresh(false);
  for (const k of Object.keys(f) as (keyof HandbookSlice)[]) if (s[k] === undefined) (s as any)[k] = f[k];
  for (const k of Object.keys(f.did) as (keyof HandbookSlice["did"])[]) if (s.did[k] === undefined) s.did[k] = false;
  return s;
}

// ---------------------------------------------------------------------------------------------------------------
// Small readers

const any = (x: unknown): any => (x && typeof x === "object" ? x : {});
const P = (ctx: Ctx, id: string): any => any((ctx.state.places as Record<string, unknown>)[id]);
export const mentorOf = (ctx: Ctx): string | null => {
  const m = ctx.state.flags["you.mentor"];
  return typeof m === "string" && !!ctx.resident(m) ? m : null;
};
export const nameOf = (ctx: Ctx, id: string): string => (id === "you" ? ctx.state.player.name : ctx.resident(id)?.name ?? id);
const arrived = (ctx: Ctx): number | null => { const a = ctx.state.flags["you.arrived"]; return typeof a === "number" ? a : null; };
/** Calendar days since the person arrived: 0 on the day of arrival. */
const daysIn = (ctx: Ctx): number => { const a = arrived(ctx); return a === null ? -1 : Math.floor(ctx.now() / SHIFTS_PER_DAY) - Math.floor(a / SHIFTS_PER_DAY); };
const crewId = (ctx: Ctx) => ctx.state.player.crewId;
const heldLines = (ctx: Ctx) => (ctx.state.lines ?? []).filter((l) => l && l.holder === crewId(ctx));
const branchOf = (ctx: Ctx) => ctx.crew(crewId(ctx))?.name ?? "";
const noteAct = (s: HandbookSlice, place: string) => { if (place && !s.acted.includes(place)) s.acted.push(place); };

/** The words a corner's notice and docket line are filled with. */
export function cornerVars(ctx: Ctx, c: Corner): Record<string, string | number> {
  const r = RULE(c.id), who = nameOf(ctx, c.by);
  return { mentor: who, mate: who, n: r?.n ?? 0, title: words(c.id).title };
}

// ---------------------------------------------------------------------------------------------------------------
// The trigger table: each a situation the person is in. First that holds, in this order, and whose corner is unturned.

type Pred = (ctx: Ctx, s: HandbookSlice) => boolean;
/** 1. Reads state.player.name and flags["you.arrived"]: the letter of engagement is unsigned. */
const letterUnsigned: Pred = (ctx) => ctx.state.player.name === "you" && arrived(ctx) !== null;
/** 2. Reads this slice (did.posted, kept from state.sheets.you at every whistle): no box ever filled. */
const neverPosted: Pred = (_ctx, s) => !s.did.posted;
/** 3. Reads this slice (did.openBox, kept from ctx.posting("you", now) at every whistle since arrival). */
const boxLeftOpen: Pred = (_ctx, s) => s.did.openBox;
/** 4. Reads ctx.pinOf("you") and flags["you.arrived"]: nothing pinned on the second day or later. */
const nothingPinned: Pred = (ctx) => ctx.pinOf("you") === null && daysIn(ctx) >= 1;
/** 5. Reads ctx.pinOf("you"), ctx.wants("you") and the person's store: the pinned want is short of a good they hold none of. */
const pinShortNoStock: Pred = (ctx) => {
  const pin = ctx.pinOf("you");
  if (!pin) return false;
  const w = ctx.wants("you").find((x) => x.id === pin);
  return !!w && !w.met && w.needs.some((n) => n.of === "crates" && !!n.good && n.have < n.need && ctx.held("you", n.good) === 0);
};
/** 6. Reads state.lines (holder) and state.places.trade.lines[id].dock: a held line's dock is full. */
const dockFull: Pred = (ctx) => {
  const t = any(P(ctx, "trade").lines);
  return heldLines(ctx).some((l) => Number(any(t[l.id]).dock ?? 0) >= DOCK_FULL);
};
/** 7. Reads state.lines, places.lines.stats.filed / claims and this slice (did.filed): no line and no claim ever, day two on. */
const noLineNoClaim: Pred = (ctx, s) => {
  const L = P(ctx, "lines");
  const filed = s.did.filed || Number(any(L.stats).filed ?? 0) > 0 || (Array.isArray(L.claims) && L.claims.some((c: any) => c?.who === "you"));
  return !heldLines(ctx).length && !filed && daysIn(ctx) >= 1;
};
/** 8. Reads places.lines.claims (who, entrant, hearing as a shift of the era): a claim of the person's still to be heard. */
const claimPending: Pred = (ctx) => {
  const L = P(ctx, "lines");
  return Array.isArray(L.claims) && L.claims.some((c: any) => (c?.who === "you" || c?.entrant === "you") && Number(c?.hearing) >= ctx.state.clock.shift);
};
/** 9. Reads this slice (did.lostHearing, from EV.hearing's loser) and places.lines.stats.lost / fell. */
const lostHearing: Pred = (ctx, s) => {
  const st = any(P(ctx, "lines").stats);
  return s.did.lostHearing || Number(st.lost ?? 0) > 0 || Number(st.fell ?? 0) > 0;
};
/** 10. Reads this slice (did.below, atMax) and places.deep.stats.descents: never below, and charge full two whistles. */
const idleCharge: Pred = (_ctx, s) => !s.did.below && s.atMax >= 2;
/** 11. Reads this slice (did.lostFace, kept from places.deep.stats.wrecks and places.deep.last.how). */
const lostFace: Pred = (_ctx, s) => s.did.lostFace;
/** 12. Reads this slice (did.below, did.inset, kept from places.deep and EV.inset): been below, no inset thrown. */
const belowNoInset: Pred = (_ctx, s) => s.did.below && !s.did.inset;
/** 13. Reads this slice (did.clocked, from EV.visit) and goals' Induction row "offices": never in, fourth day on. */
const neverClockedIn: Pred = (ctx, s) => !s.did.clocked && P(ctx, "goals").ind?.offices === undefined && daysIn(ctx) >= 3;
/** 14. Reads places.trade.wants (who, got, qty) and places.goals.ind.want: a neighbour's want open, the row undone. */
const wantOpen: Pred = (ctx) => {
  const w = P(ctx, "trade").wants;
  if (P(ctx, "goals").ind?.want !== undefined || !Array.isArray(w)) return false;
  return w.some((x: any) => x && x.who !== "you" && Number(x.got ?? 0) < Number(x.qty ?? 0));
};
/** 15. Reads places.town.schemes (toppedOut), places.town.totals.placed.you and this slice (did.placed). */
const wallNoCrate: Pred = (ctx, s) => {
  const T = P(ctx, "town");
  const up = Array.isArray(T.schemes) && T.schemes.some((x: any) => x && typeof x.key === "string" && x.toppedOut === undefined);
  return up && !s.did.placed && !(Number(any(any(T.totals).placed).you ?? 0) > 0);
};
/** 16. Reads state.fixtures (shift, result), places.tote.slips (who) and this slice (did.bet). */
const fightSoonNoBet: Pred = (ctx, s) => {
  const now = ctx.state.clock.shift;
  const soon = (ctx.state.fixtures ?? []).some((f) => f && !f.result && f.shift > now && f.shift <= now + 3);
  const slips = P(ctx, "tote").slips;
  return soon && !s.did.bet && !(Array.isArray(slips) && slips.some((x: any) => x?.who === "you"));
};
/** 17. Reads places.goals.nb.slips (to, status, shut, sent as an absolute whistle): a slip to the person two whistles old. */
const slipStanding: Pred = (ctx) => {
  const sl = any(P(ctx, "goals").nb).slips;
  return Array.isArray(sl) && sl.some((x: any) => x?.to === "you" && x?.status === "open" && !x?.shut && Number(x?.sent) <= ctx.now() - 2);
};
/** 18. Reads state.strays (lineId) and state.lines (holder): a stray denned beside a line the crew holds. */
const strayAtLine: Pred = (ctx) => {
  const held = new Set(heldLines(ctx).map((l) => l.id));
  return (ctx.state.strays ?? []).some((x) => !!x?.lineId && held.has(x.lineId));
};
/** 19. Reads places.knockon.mains (unlocked), turns.you and turnsWeek: a main open to the town's say, no turn given this week. */
const mainUnsaid: Pred = (ctx) => {
  const K = P(ctx, "knockon");
  const open = Object.values(any(K.mains)).some((m: any) => m?.unlocked === true);
  const t = any(K.turns).you;
  const given = K.turnsWeek === ctx.week() && !!t && typeof t.main === "string" && t.main !== "";
  return open && !given;
};
/**
 * 20. Reads places.town (present) and places.goals.ind.meeting, and the town's calendar (a meeting the last Sunday of each
 * fortnight at 14.00, weeks 2, 4, 6, 8; town/rules.ts isMeeting): a meeting within the next three whistles, row undone.
 */
const meetingOn: Pred = (ctx) => {
  if (!Object.keys(P(ctx, "town")).length || P(ctx, "goals").ind?.meeting !== undefined) return false;
  const now = ctx.state.clock.shift;
  for (let sh = now; sh <= now + 3 && sh < SHIFTS_PER_ERA; sh++) if (ctx.day(sh) === 6 && ctx.whistle(sh) === 1 && ctx.week(sh) % 2 === 0) return true;
  return false;
};
/** 21. Reads places.lines.claims (crewId, who, lineId, hearing) and state.lines: another crew has filed on a held line. */
const rivalFiled: Pred = (ctx) => {
  const L = P(ctx, "lines"), held = new Set(heldLines(ctx).map((l) => l.id));
  return Array.isArray(L.claims) && L.claims.some((c: any) => c && held.has(c.lineId) && c.crewId !== crewId(ctx) && c.crewId !== "company" && c.who !== "company" && Number(c.hearing) >= ctx.state.clock.shift);
};
/** 22. Reads the clock: week 7 has begun. */
const auditWeek: Pred = (ctx) => ctx.week() >= 7;

/** The trigger table, in order. */
export const TRIGGERS: [rule: string, holds: Pred][] = [
  ["letter", letterUnsigned], ["one-job", neverPosted], ["open-box", boxLeftOpen], ["pin", nothingPinned], ["hold", pinShortNoStock],
  ["dock", dockFull], ["claim", noLineNoClaim], ["stand", claimPending], ["bench", lostHearing], ["cage", idleCharge], ["face", lostFace],
  ["inset", belowNoInset], ["clock-in", neverClockedIn], ["want", wantOpen], ["wall", wallNoCrate], ["tote", fightSoonNoBet],
  ["slips", slipStanding], ["strays", strayAtLine], ["mains", mainUnsaid], ["meetings", meetingOn], ["rival", rivalFiled], ["audit", auditWeek],
];

/** The first rule in the table whose situation holds and whose corner is unturned; `laterOnly` for a crew-mate's. */
export function nextCorner(ctx: Ctx, laterOnly = false): string | null {
  const s = slice(ctx), turned = new Set(s.corners.map((c) => c.id));
  for (const [id, holds] of TRIGGERS) {
    if (turned.has(id)) continue;
    if (laterOnly && !RULE(id)?.later) continue;
    try { if (holds(ctx, s)) return id; } catch { /* a neighbour's slice mid-change: the situation is not read */ }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// The whistle

/** What the person did, read off the state at every whistle (other slices may reset at the Audit; this keeps it). */
function watch(ctx: Ctx, s: HandbookSlice): void {
  const st = ctx.state, now = ctx.now(), a = arrived(ctx);
  const sheet = st.sheets?.you ?? {};
  for (const p of Object.values(sheet)) { s.did.posted = true; if (p?.by) noteAct(s, p.by); }
  if (a !== null && now > a && !ctx.posting("you", now)) s.did.openBox = true;
  s.atMax = st.player.charge >= st.player.chargeMax ? s.atMax + 1 : 0;
  const D = P(ctx, "deep");
  if (Number(any(D.stats).descents ?? 0) > 0 || (Array.isArray(D.below) && D.below.length > 0)) { s.did.below = true; noteAct(s, "deep"); }
  if (Number(any(D.stats).wrecks ?? 0) > 0 || D.last?.how === "wrecked" || D.last?.how === "cable") s.did.lostFace = true;
  if (Array.isArray(D.insets) && D.insets.length > 0) s.did.inset = true;
  const ind = any(P(ctx, "goals").ind);
  const ROW_PLACE: Record<string, string> = { claim: "lines", want: "trade", crate: "town", inset: "deep", offices: "offices", slip: "tote", main: "knockon", meeting: "town" };
  for (const [row, place] of Object.entries(ROW_PLACE)) if (ind[row] !== undefined) noteAct(s, place);
  if (ind.offices !== undefined) s.did.clocked = true;
  if (a !== null) noteAct(s, "goals");
}

/** Turn down a corner: the notice, and the corner kept (the docket line reads it). */
function turn(ctx: Ctx, s: HandbookSlice, id: string, by: string, later: boolean): Corner {
  const c: Corner = { id, by, at: ctx.now(), ...(later ? { later: true } : {}) };
  s.corners.push(c);
  const v = cornerVars(ctx, c);
  ctx.notice(fill(form(later ? "laterMarked" : "marked"), v), { cause: nameOf(ctx, by), place: ID });
  if (id === "cage") s.slips.cage.due = true;
  if (id === "clock-in") s.slips.signature.due = true;
  return c;
}

/** "Tuesday 22.00", or "Tuesday 22.00, Week 3" in another week: an absolute whistle of this era, as the slip book prints it. */
function dayHour(ctx: Ctx, at: number): string {
  const sh = at - (ctx.now() - ctx.state.clock.shift);
  const [, wk, rest] = ctx.when(sh).split(", ");
  return ctx.week(sh) === ctx.week() ? rest! : `${rest}, ${wk}`;
}
/** Slip ids goals answered as lapsed the moment they were posted (refused by its limits), while the emit runs. */
const refused = new Set<string>();

/**
 * Show by doing: the hand sends the person an ordinary slip. Returns true once goals keeps it. The slip's print is the
 * slip book's own printed line (goals' askText and firstDay), so that it reads as every other slip of its kind.
 */
function sendSlip(ctx: Ctx, s: HandbookSlice, kind: "cage" | "signature", mentor: string): boolean {
  const t = s.slips[kind];
  if (!t.due || t.sent || t.tries >= SLIP_TRIES) return false;
  const now = ctx.now(), eraEnd = now - ctx.state.clock.shift + SHIFTS_PER_ERA;
  let at: number | null = null;
  if (kind === "cage") {
    for (let x = now + 1; x <= now + CAGE_AHEAD && x < eraEnd; x++) if (ctx.willLookIn(mentor, x)) { at = x; break; }
  } else {
    let x = now + 1;
    while (x % SHIFTS_PER_DAY !== 2) x++;
    for (; x <= now + SIGNATURE_AHEAD && x < eraEnd; x += SHIFTS_PER_DAY) if (ctx.willLookIn(mentor, x)) { at = x; break; }
  }
  if (at === null) return false;
  const id = `${ID}.${kind}.${t.tries + 1}`;
  const payload = kind === "cage"
    ? { id, from: mentor, to: "you", kind, text: `A place in the cage at ${dayHour(ctx, at)}.`, ref: `cage:${at}`, until: at + 1, by: ID }
    : { id, from: mentor, to: "you", kind, text: `A second signature wanted at the Offices, ${dayHour(ctx, at)}.`, ref: `sig:${at}`, until: at + 1, by: ID };
  refused.delete(id);
  ctx.emit(EV.ask, payload);
  if (refused.has(id)) { refused.delete(id); t.tries += 1; return false; }
  t.sent = true; t.at = at; t.id = id;
  return true;
}

/** The card is stamped: the Company pays the hand, the Register and the hand's card say so. Once. */
function inducted(ctx: Ctx, s: HandbookSlice): void {
  if (s.inducted || !ctx.state.tutorial?.done) return;
  s.inducted = true;
  const m = mentorOf(ctx);
  if (!m) return;
  const name = nameOf(ctx, m);
  ctx.credit(m, ALLOWANCE, `${ID}.allowance`);
  ctx.notice(fill(form("inducted"), { mentor: name, cr: `${ALLOWANCE} cr` }), { cause: name, place: ID });
  ctx.enter(REGISTER_LINE, name, { place: ID });
  ctx.did(m, "you", SHOWED_WEIGHT, form("showedRound"));
}

export function onWhistle(ctx: Ctx): void {
  const s = slice(ctx);
  watch(ctx, s);
  inducted(ctx, s);
  if (arrived(ctx) === null) return;
  const mentor = mentorOf(ctx);
  if (!s.told) {
    s.told = true;
    if (mentor) ctx.notice(fill(form("putWith"), { mentor: nameOf(ctx, mentor), branch: branchOf(ctx) }), { cause: nameOf(ctx, mentor), place: ID });
  }
  if (!ctx.state.tutorial?.done) {
    // The hand looks in: one corner, the first the person's situation calls for; then any slip owed is tried.
    if (!mentor || !ctx.present(mentor)) return;
    const id = nextCorner(ctx);
    if (id) turn(ctx, s, id, mentor, false);
    sendSlip(ctx, s, "cage", mentor);
    sendSlip(ctx, s, "signature", mentor);
    return;
  }
  // After the card is stamped: any crew-mate who looks in, a later rule only, one corner a week across the crew.
  const week = Math.floor(ctx.now() / SHIFTS_PER_WEEK);
  if (s.laterWeek === week) return;
  const crew = ctx.state.residents.filter((r) => !r.isPlayer && r.crewId === crewId(ctx))
    .sort((a, b) => (a.id === mentor ? -1 : b.id === mentor ? 1 : a.id.localeCompare(b.id)));
  const mate = crew.find((r) => ctx.present(r.id));
  if (!mate) return;
  const id = nextCorner(ctx, true);
  if (!id) return;
  turn(ctx, s, id, mate.id, true);
  s.laterWeek = week;
}

export function init(ctx: Ctx): void {
  slice(ctx);
  // A town saved before Personnel put newcomers with a hand: put the person with one now.
  if (ctx.state.flags["you.mentor"] === undefined) {
    const m = pickMentor(ctx.state);
    if (m) ctx.state.flags["you.mentor"] = m;
  }
  ctx.on(EV.answered, (p) => { if (typeof p?.id === "string" && p.id.startsWith(`${ID}.`) && p.answer === "lapsed") refused.add(p.id); });
  const mine = (p: any) => p?.who === "you";
  ctx.on(EV.lineFiled, (p) => { if (mine(p)) { slice(ctx).did.filed = true; noteAct(slice(ctx), "lines"); } });
  ctx.on(EV.hearing, (p) => { if (p?.loser && p.loser === ctx.state.player.bot?.name) slice(ctx).did.lostHearing = true; });
  ctx.on(EV.horizon, (p) => { if (mine(p)) { slice(ctx).did.below = true; noteAct(slice(ctx), "deep"); } });
  ctx.on(EV.inset, (p) => { if (mine(p)) { slice(ctx).did.inset = true; noteAct(slice(ctx), "deep"); } });
  ctx.on(EV.visit, (p) => { if (mine(p)) { slice(ctx).did.clocked = true; noteAct(slice(ctx), "offices"); } });
  ctx.on(EV.totePlaced, (p) => { if (mine(p)) { slice(ctx).did.bet = true; noteAct(slice(ctx), "tote"); } });
  ctx.on(EV.placed, (p) => { if (mine(p)) { slice(ctx).did.placed = true; noteAct(slice(ctx), "town"); } });
  ctx.on(EV.townMeeting, (p) => { if (mine(p)) noteAct(slice(ctx), "town"); });
  ctx.on(EV.wantFilled, (p) => { if (mine(p)) noteAct(slice(ctx), "trade"); });
  ctx.on(EV.runSold, (p) => { if (mine(p)) noteAct(slice(ctx), "trade"); });
  ctx.on(EV.mainThrown, (p) => { if (mine(p)) noteAct(slice(ctx), "knockon"); });
  ctx.on(EV.ticket, (p) => { if (mine(p)) noteAct(slice(ctx), "progress"); });
  // A card stamped during a whistle is paid at that whistle, once every place has had it.
  ctx.on(EV.whistle, () => inducted(ctx, slice(ctx)));
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the book

/** Corners turned and not yet opened, newest first. */
export const unread = (ctx: Ctx): Corner[] => [...slice(ctx).corners].filter((c) => c.read === undefined).reverse();
/** The person opens a rule: its corner, if turned, is smoothed. Returns true when that changed anything. */
export function openRule(ctx: Ctx, id: string): boolean {
  let changed = false;
  for (const c of slice(ctx).corners) if (c.id === id && c.read === undefined) { c.read = ctx.now(); changed = true; }
  return changed;
}
/** Has the person acted in this place yet (a newcomer sees the rules of places they have not as closed)? */
export const actedIn = (ctx: Ctx, place: string): boolean => slice(ctx).acted.includes(place);
export const closedTo = (ctx: Ctx, r: RuleDef): boolean => ctx.newcomer() && !actedIn(ctx, ruleHome(r));

export function docket(ctx: Ctx): DocketLine[] {
  return unread(ctx).slice(0, DOCKET_CORNERS).map((c) => ({
    span: "yours" as const, text: fill(form("markedDocket"), cornerVars(ctx, c)), mark: true, go: { place: ID, sub: c.id },
    // What reading it costs, in the book's own words (content.json); a docket line always says.
    ...(form("cornerPay") ? { pay: form("cornerPay") } : {}),
  }));
}
export function badge(ctx: Ctx): string | undefined {
  const n = unread(ctx).length;
  return n ? String(n) : undefined;
}
