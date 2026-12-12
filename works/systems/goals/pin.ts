/**
 * The pin (keeper three, ruling R1b). A resident pins ONE want at a time: a room, a step of their ambition, a ticket's
 * practical, a share at the wall or the train, a course of the monument, a mate's open slip. Every day sheet carries a
 * fourth offer above the other three, YOURS: the want, how far along it is, and the one posting that advances it most.
 * Goals keeps each resident's pin in `state.flags["pin.<who>"]` (the core's `ctx.pinOf` reads it), counts a want met
 * while pinned, and clears a pin whose want is met or gone. Understudies pin by temperament. DOM-free.
 *
 * Wants come from every system through `ctx.wants(who)`, and several are being written while this is: a want that is
 * missing, malformed or throws is left out and never breaks the sheet.
 */
import { EV } from "../../core/keys";
import { GOOD_LABEL, HOLD, SHIFTS_PER_WEEK, type Ctx, type Good, type Posting, type Resident, type Want, type WantNeed } from "../../core/types";
import {
  bestPaidOffer, callPlace, cartersBring, DAY_TUNE, freeHeld, GATE_CARRIAGE, HOME_WANT_STANDS, homeOffers, homeWantPrice, neighbourOffers, ordinal, pendingHome, pendingOutlay, postingOutlay, postOffer, slice as tradeSlice, townOffer, type Offer as TradeOffer,
} from "../../places/trade/rules";
import { cannotSend, nameOf, nb, nowAbs, openTo, sendAsk } from "./neighbours";
import { ambProgress, slice } from "./rules";

// ---------------------------------------------------------------------------------------------------------------
// State, in the goals slice

export interface PinState {
  /** Wants completed while pinned, by resident id. scripts/works-pin-check.ts reads it. */
  met: Record<string, number>;
  /** The last wants met under a pin, newest last (40 kept). */
  log: { who: string; id: string; title: string; abs: number }[];
  /** The pinned want's title, so that a want that has gone can still be named. */
  titles: Record<string, string>;
  /** Slips each understudy sent, by absolute week: about one a week, by temperament. */
  sent: Record<string, { week: number; n: number }>;
}
/** What waits for the person's next Shift Report: lines under YOURS, and PASSED consequences. */
export interface Inbox {
  /** Under YOURS: what a slip did, that one lapsed or was declined, a pinned want met or gone. `id` lets a slip's own sentence replace a stand-in. */
  yours: { text: string; id?: string; stand?: boolean; pin?: boolean }[];
  /** Under PASSED: something that happened because of an offer passed. */
  passed: string[];
  /** Town offers for a train passed since the last train left: the absolute whistle of each box. */
  train: number[];
}
export function pins(ctx: Ctx): PinState {
  const s = slice(ctx) as ReturnType<typeof slice> & { pin?: PinState };
  const p = (s.pin ??= { met: {}, log: [], titles: {}, sent: {} });
  p.met ??= {}; p.log ??= []; p.titles ??= {}; p.sent ??= {};
  return p;
}
export function inbox(ctx: Ctx): Inbox {
  const s = slice(ctx) as ReturnType<typeof slice> & { inbox?: Inbox };
  const b = (s.inbox ??= { yours: [], passed: [], train: [] });
  b.yours ??= []; b.passed ??= []; b.train ??= [];
  if (b.yours.length > 20) b.yours.splice(0, b.yours.length - 20);
  if (b.passed.length > 12) b.passed.splice(0, b.passed.length - 12);
  return b;
}
/** Put a line under YOURS in the person's next report. */
export function tellYou(ctx: Ctx, text: string, id?: string, stand?: boolean): void { inbox(ctx).yours.push({ text, ...(id ? { id } : {}), ...(stand ? { stand } : {}) }); }
/**
 * A pinned want met or gone, under YOURS. What is pinned now is said when the report is made, not when the want went
 * (fix5, play5: "Nothing is pinned now" printed after the shed had been pinned in the same visit).
 */
export function tellPinEnded(ctx: Ctx, text: string): void { inbox(ctx).yours.push({ text, pin: true }); }
/** A pin line as the report prints it: what is pinned at the time the report is made. */
export function pinNote(ctx: Ctx, text: string): string {
  const w = pinnedWant(ctx, "you");
  const id = pinOf(ctx, "you");
  if (w) return `${text} Pinned now: ${w.title}.`;
  if (id) return `${text} Pinned now: ${pins(ctx).titles.you ?? "something else"}.`;
  return `${text} Nothing is pinned now.`;
}
/** Put a PASSED line in the person's next report: something that happened because of an offer passed. */
export function tellPassed(ctx: Ctx, text: string): void { const b = inbox(ctx); if (!b.passed.includes(text)) b.passed.push(text); }

// ---------------------------------------------------------------------------------------------------------------
// Reading wants defensively

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : NaN);
function cleanNeed(n: unknown): WantNeed | null {
  const x = n as Partial<WantNeed> | null;
  if (!x || typeof x !== "object" || !["crates", "cr", "brass", "tape", "count"].includes(String(x.of))) return null;
  const have = num(x.have), need = num(x.need);
  if (Number.isNaN(have) || Number.isNaN(need) || need <= 0) return null;
  if (x.of === "crates" && !(x.good && x.good in GOOD_LABEL)) return null;
  return { of: x.of!, have: Math.max(0, Math.floor(have)), need: Math.ceil(need), ...(x.good ? { good: x.good } : {}), ...(typeof x.label === "string" ? { label: x.label } : {}) };
}
/** Every want open to `who`, from every system, each checked: a malformed one is left out. */
export function wantsOf(ctx: Ctx, who: string): Want[] {
  let raw: unknown[] = [];
  try { raw = (ctx.wants?.(who) ?? []) as unknown[]; } catch { raw = []; }
  const out: Want[] = [], seen = new Set<string>();
  for (const w of Array.isArray(raw) ? raw : []) {
    const x = w as Partial<Want> | null;
    if (!x || typeof x !== "object" || typeof x.id !== "string" || !x.id || typeof x.title !== "string" || seen.has(x.id)) continue;
    seen.add(x.id);
    const needs = (Array.isArray(x.needs) ? x.needs : []).map(cleanNeed).filter((n): n is WantNeed => !!n);
    out.push({ ...(x as Want), needs });
  }
  return out;
}
export const pinOf = (ctx: Ctx, who: string): string | null => { try { return ctx.pinOf(who); } catch { const p = ctx.state.flags[`pin.${who}`]; return typeof p === "string" && p ? p : null; } };
export function pinnedWant(ctx: Ctx, who: string, list = wantsOf(ctx, who)): Want | null {
  const id = pinOf(ctx, who);
  return id ? list.find((w) => w.id === id) ?? null : null;
}
/** Pin a want (or unpin, with null or ""). Its title is kept so that the sheet can name it if it goes. */
export function setPin(ctx: Ctx, who: string, id: string | null, title?: string): void {
  const p = pins(ctx);
  if (id) { ctx.state.flags[`pin.${who}`] = id; if (title) p.titles[who] = title; }
  else { delete ctx.state.flags[`pin.${who}`]; delete p.titles[who]; }
}
/** The person pins from the docket's list: a press that changes state. */
export function pinYours(ctx: Ctx, w: Want): void { setPin(ctx, "you", w.id, w.title); ctx.seen("you"); }

// ---------------------------------------------------------------------------------------------------------------
// How far along a want is, in print

const needWords = (n: WantNeed) => {
  const have = Math.min(n.have, n.need);
  if (n.of === "crates") return `${have} of ${n.need} ${GOOD_LABEL[n.good as Good]}`;
  if (n.of === "cr") return `${have} of ${n.need} cr`;
  if (n.of === "brass") return `${have} of ${n.need} brass`;
  if (n.of === "tape") return `${have} of ${n.need} punch tape`;
  return `${have} of ${n.need} ${n.label ?? "done"}`;
};
/** "7 of 12 plate, 2 of 6 windings in store, 340 of 700 cr". Empty when the want names no needs. */
export function progressText(w: Want): string {
  const crates = w.needs.filter((n) => n.of === "crates").map(needWords);
  const rest = w.needs.filter((n) => n.of !== "crates").map(needWords);
  return [crates.length ? `${crates.join(", ")} in store` : "", ...rest].filter(Boolean).join(", ");
}
export const inHand = (w: Want) => w.needs.every((n) => n.have >= n.need);
/** How near done, 0 to 1: the mean of each need's share in hand. */
export const nearness = (w: Want) => (w.needs.length ? w.needs.reduce((a, n) => a + Math.min(1, n.have / n.need), 0) / w.needs.length : 1);
/** The good a want is most short of, in crates, or undefined. */
export function mostShort(w: Want): Good | undefined {
  const short = w.needs.filter((n) => n.of === "crates" && n.have < n.need).sort((a, b) => (b.need - b.have) - (a.need - a.have));
  return short[0]?.good;
}

// ---------------------------------------------------------------------------------------------------------------
// The YOURS row: the pinned want and the one posting that advances it most

export interface YoursRow {
  want: Want;
  /** "The attic: 7 of 12 plate in store, 340 of 700 cr". */
  head: string;
  /** What the posting is, or what to do instead. */
  text: string;
  pay?: string;
  /** The posting: trade's offer (posted with postOffer) or a plain posting. Absent when no posting advances it. */
  trade?: TradeOffer;
  post?: Posting;
  /** Everything is in hand: it is bought or done at `want.go`. */
  ready: boolean;
  /** Only credits are wanted: `trade` is the best-paid posting, offered as one of any paid row. */
  anyPaid?: boolean;
  /** R8: the lead is a want posted for a hold of this good carried home (no box). */
  postWant?: Good;
  /** R8: the other ways to the same crates, with what each costs: "2 lenses: ...; or ask tab, who holds 4; or ...". */
  alts?: string;
  /** R8: the other ways, each with what one press takes it. With `side`, every way, none leading. */
  ways?: { short: string; sure?: boolean; trade?: TradeOffer; post?: Posting; want?: Good; slip?: YoursRow["slip"] }[];
  /**
   * After the person's first fortnight a row short of crates lists the ways side by side and leads with none. `trade`
   * or `post` is then the first listed way that takes a box (the stand-in's), not advice.
   */
  side?: boolean;
  /** R8: a neighbour who holds the crates, to ask on a slip. */
  slip?: { to: string; name: string; good: Good; n: number; holds: number };
  /** R8: a want for a hold home is one of the other ways (the lead is a posting). */
  wantGood?: Good;
}
/** R8: one way to a hold of a good for a pinned want. `cost` counts a box at what it would otherwise earn. */
interface Way { text: string; short: string; cost: number; out: number; sure: boolean; trade?: TradeOffer; post?: Posting; want?: Good; slip?: YoursRow["slip"] }
/** R8: crates of `g` that `who` has wanted home on a posted want and not yet had. */
export function wantedHome(ctx: Ctx, who: string, g: Good): number {
  const now = ctx.state.clock.shift;
  return (tradeSlice(ctx).wants ?? []).filter((w) => w.home && w.who === who && w.good === g && w.got < w.qty && w.until > now).reduce((a, w) => a + w.qty - w.got, 0);
}
/**
 * R8: every way to a hold of `g` for `w`, as the YOURS row lays them out. Postings need the open box `at`; a want posted
 * for a hold home and a slip to a neighbour need none. `spare` is the purse after what the other boxes lay out.
 */
function waysFor(ctx: Ctx, who: string, at: number | null, g: Good, w: Want, spare: number): Way[] {
  const st = ctx.state, out: Way[] = [];
  const label = GOOD_LABEL[g];
  // A box is reckoned at what it would otherwise earn: the best paid row for it, and never under the Company's day rate,
  // which a box left open is paid (R9).
  const boxWorth = at === null ? GATE_CARRIAGE : Math.max(GATE_CARRIAGE, safe(() => bestPaidOffer(ctx, who, at)?.pay ?? 0, 0));
  if (at !== null) {
    for (const o of safe(() => homeOffers(ctx, who, at, g), [] as TradeOffer[])) {
      const laid = Math.max(0, -o.pay), from = String(o.posting.data?.from ?? "");
      const line = from.startsWith("dock:") ? from.slice(5) : "";
      const own = o.asker === "crew";
      const call = safe(() => callPlace(ctx, who, at), { place: 0, of: 0 });
      const onCall = `${ordinal(call.place)} of ${call.of}`;
      const short = own ? `your crew's ${line} dock, ${laid ? `${laid} cr in tolls` : "nothing laid out"}, a box`
        : line ? `the ${line} dock at the call, ${onCall}, ${laid} cr out and a box`
          : `the gate${GATE_BACKED.includes(g) ? "" : ` (${tradeSlice(ctx).gate?.[g] ?? 0} in stock, at the call)`}, ${laid} cr out and a box`;
      out.push({ text: o.text.replace(/\.$/, ""), short, cost: laid + boxWorth, out: laid, sure: true, trade: o });
    }
    // The want's own town posting (grit or coolant for a room, from the gate) when the purse can pay for it.
    const pg = w.posting?.p?.data?.good as Good | undefined;
    if (w.posting?.p && (!pg || pg === g)) {
      const laid = safe(() => postingOutlay(ctx, who, w.posting!.p), 0);
      if (laid <= spare) out.push({ text: w.posting.text.replace(/\.$/, ""), short: `the town's posting from the gate, ${laid} cr out and a box`, cost: laid + boxWorth, out: laid, sure: true, post: w.posting.p });
    }
  }
  // A want posted for a hold home: credits put up, no box. Grit and coolant: a neighbour carries it or the Company's
  // carters bring it in five whistles. A made good: only a neighbour, within nine whistles, or the credits come back.
  const price = safe(() => homeWantPrice(ctx, who, g), 0);
  if (price > 0 && price <= spare) {
    const raw = cartersBring(g);
    out.push({ text: raw ? `Post a want for ${HOLD} ${label} carried home, ${price} cr put up and no box. A neighbour carries it at the call, or the Company's carters bring it in five whistles`
      : `Post a want for ${HOLD} ${label} carried home, ${price} cr put up and no box. It stands ${HOME_WANT_STANDS} whistles for a neighbour to carry; the ${price} cr come back if nobody does`,
    short: raw ? `a want posted, ${price} cr put up and no box` : `a want posted, ${price} cr put up and no box, for a neighbour to carry within ${HOME_WANT_STANDS} whistles`, cost: price, out: price, sure: raw, want: g });
  }
  // A neighbour who holds them: a slip, no box, no certainty. A crew-mate first (no limit on gifts in a crew), then whoever holds most.
  const short = Math.max(HOLD, (w.needs.find((n) => n.of === "crates" && n.good === g)?.need ?? HOLD) - (w.needs.find((n) => n.of === "crates" && n.good === g)?.have ?? 0));
  const n = Math.min(short, 2 * HOLD);
  const mate = (id: string) => st.residents.find((r) => r.id === id)?.crewId === st.residents.find((r) => r.id === who)?.crewId;
  // Never a resident whose open slip asks `who` for this good, nor one `who` gave it to this week: those crates are for them.
  const wk = Math.floor(nowAbs(st) / SHIFTS_PER_WEEK);
  const asksUs = (id: string) => safe(() => nb(ctx).slips.some((s) => s.status === "open" && s.from === id && s.to === who && (s.ref ?? "").startsWith(`crates:${g}:`)), false);
  const gaveThem = (id: string) => safe(() => (tradeSlice(ctx).gifts ?? []).some((x) => x.from === who && x.to === id && x.good === g && x.week === wk), false);
  // The town's crates in a neighbour's store are not theirs to send.
  const own = (id: string) => safe(() => freeHeld(ctx, id, g), 0);
  const holders = st.residents.filter((r) => r.id !== who && !r.isPlayer && safe(() => ctx.lampLit(r.id), false) && own(r.id) >= n
    && !safe(() => cannotSend(ctx, who, r.id, "crates"), "x") && !asksUs(r.id) && !gaveThem(r.id))
    .sort((a, b) => Number(mate(b.id)) - Number(mate(a.id)) || own(b.id) - own(a.id));
  const h = holders[0];
  if (h) {
    const holds = own(h.id);
    out.push({ text: `Ask ${h.name}, who holds ${holds} ${label}, on a slip: no box, and it is ${h.name}'s to answer`, short: `ask ${h.name}, who holds ${holds}`, cost: 0, out: 0, sure: false,
      slip: { to: h.id, name: h.name, good: g, n, holds } });
  }
  return out;
}
const GATE_BACKED: Good[] = ["grit", "coolant"];
/** The person's first fortnight from their first act in person (flags["you.arrived"]): the YOURS row leads with one way. */
export function firstFortnight(ctx: Ctx): boolean {
  const a = ctx.state.flags?.["you.arrived"];
  return typeof a !== "number" || nowAbs(ctx.state) - a < 2 * SHIFTS_PER_WEEK;
}
/** R8: send the slip the YOURS row names: crates of a good for the pinned want, for nothing. */
export function askForCrates(ctx: Ctx, s: NonNullable<YoursRow["slip"]>, forWhat: string): string | null {
  const st = ctx.state, now = nowAbs(st);
  const by = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][Math.floor(((now + 6) % SHIFTS_PER_WEEK) / 3)]!;
  const r = sendAsk(ctx, { from: "you", to: s.to, kind: "crates", text: `Crates wanted: ${s.n} ${GOOD_LABEL[s.good]} for ${forWhat}, by ${by}, for nothing.`, ref: `crates:${s.good}:${s.n}:home`, by: "goals" });
  return typeof r === "string" ? r : null;
}
const money = (n: number) => (n > 0 ? `${n} cr` : n < 0 ? `${-n} cr out` : undefined);
/** The least a box pays: left open, it is worked on the best waybill at the call, and no waybill pays under the day rate. */
export const PAID_BOX = GATE_CARRIAGE;
const safe = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };
/** Goals' own wants say which posting helps them: the town's for the wall, any paid posting for holds, a neighbour's want. */
function goalsPosting(ctx: Ctx, w: Want, at: number): TradeOffer | null {
  const m = w.id.match(/^goals\.ambition\.(\w+)\./);
  if (!m) return null;
  if (m[1] === "crates60" || m[1] === "topout") return safe(() => townOffer(ctx) ?? null, null);
  if (m[1] === "road30") return safe(() => bestPaidOffer(ctx, "you", at), null);
  if (m[1] === "wants5") return safe(() => neighbourOffers(ctx, "you").find((o) => o.posting.kind === "want") ?? null, null);
  return null;
}
export function yoursRow(ctx: Ctx, at: number | null, who = "you"): YoursRow | null {
  let w = pinnedWant(ctx, who);
  if (!w) return null;
  const head = `${w.title}${progressText(w) ? `: ${progressText(w)}` : ""}`;
  const ready = inHand(w);
  const where = w.go?.place ? placeWords(w.go.place) : null;
  if (ready) return { want: w, head, ready, text: w.id.startsWith("goals.slip.") ? "Everything it asks is in hand. Answer it here or on the slip" : `Everything it needs is in hand${where ? `. It is done at ${where}` : ""}` };
  // Crates already on their way home from boxes filled earlier count as in hand: the second and third box are not
  // offered the first box's carry again (keeper three). What those boxes lay out comes off the want's credits (fix5,
  // play5: "the door has all it needs" while the carry already posted, 36 cr out, put it 17 cr short again). A want
  // posted for a hold home is on its way too (keeper four, R8).
  const box = at ?? -1;
  // Crates asked of a neighbour on a slip still open count as on their way too: the row moves on to the next good, and
  // the slip says when it is answered or lapses.
  const asked = (g: Good) => safe(() => nb(ctx).slips.filter((sl) => sl.status === "open" && sl.from === who && sl.kind === "crates" && (sl.ref ?? "").startsWith(`crates:${g}:`)).reduce((a, sl) => a + Number((sl.ref ?? "").split(":")[2] ?? 0), 0), 0);
  const pend = (g: Good) => safe(() => pendingHome(ctx, who, box, g), 0) + safe(() => wantedHome(ctx, who, g), 0) + asked(g);
  const purse = safe(() => ctx.purse(who), 0);
  const spare = purse - safe(() => pendingOutlay(ctx, who, box), 0);
  const credits = (x: Want, out: number) => ({ ...x, needs: x.needs.map((n) => (n.of === "cr" ? { ...n, have: Math.max(0, Math.min(n.need, spare - out)) } : n)) });
  const ahead: Want = credits({ ...w, needs: w.needs.map((n) => (n.of === "crates" && n.good ? { ...n, have: n.have + pend(n.good) } : n)) }, 0);
  if (inHand(ahead)) return { want: w, head, ready, text: "What it needs is in hand or on its way home. The next box is free for other work" };
  const crCut = (x: Want) => x.needs.find((n) => n.of === "cr");
  /** "After it: 2 of 2 grit in store, 303 of 320 cr": what the posting brings, less what it lays out. */
  const after = (good: Good | undefined, out: number): string | undefined => {
    const x = credits({ ...ahead, needs: ahead.needs.map((n) => (n.of === "crates" && n.good === good ? { ...n, have: n.have + HOLD } : n)) }, out);
    const cr = crCut(x), was = crCut(ahead);
    const t = progressText(x);
    // "short again": said when the credits were in hand before the posting and its outlay takes them under.
    return t ? `${t}${cr && was && was.have >= was.need && cr.have < cr.need ? `: ${cr.need - cr.have} cr short again` : ""}` : undefined;
  };
  w = ahead;
  const g = mostShort(w);
  if (g) {
    // Keeper four, ruling R8: crates short. Every way to get a hold of the good is laid out with what it costs, a box
    // counted at what this box would otherwise earn, never under the day rate: the crew's own dock, a Company dock at the call,
    // the gate (grit and coolant always, other goods from its stock), the want's own town posting, a want posted for a
    // hold home (no box), and a neighbour who holds them (a slip, no box, no certainty). The cheapest sure way leads.
    const ways = waysFor(ctx, who, at, g, w, spare);
    // The cheapest sure way leads. With none (a made good no dock in reach holds), a want posted for it.
    const sure = ways.filter((x) => x.sure).sort((a, b) => a.cost - b.cost);
    const lead = sure[0] ?? ways.find((x) => x.want);
    // After the first fortnight the row stops leading: every way side by side, the sure ones cheapest first, then a want
    // a neighbour may carry and a slip. The first that takes a box is the one the stand-in posts.
    if (who === "you" && DAY_TUNE.made && !firstFortnight(ctx) && ways.length > 1) {
      const listed = [...sure, ...ways.filter((x) => !x.sure)].slice(0, 5);
      const first = listed.find((x) => x.trade || x.post);
      // Each way says for itself when what it lays out would put the want's credits short again.
      const tail = (x: Way) => { const cr = crCut(credits(ahead, x.out)); return cr && cr.have < cr.need ? `, then ${cr.need - cr.have} cr short` : ""; };
      return { want: w, head, ready, side: true, text: `${HOLD} ${GOOD_LABEL[g]} needed, ${listed.length} ways`,
        ...(first?.trade ? { trade: first.trade } : first?.post ? { post: first.post } : {}),
        ways: listed.map((x) => ({ short: `${x.short}${tail(x)}`, sure: x.sure, ...(x.trade ? { trade: x.trade } : {}), ...(x.post ? { post: x.post } : {}), ...(x.want ? { want: x.want } : {}), ...(x.slip ? { slip: x.slip } : {}) })),
        ...(ways.find((x) => x.slip)?.slip ? { slip: ways.find((x) => x.slip)!.slip! } : {}) };
    }
    const others = ways.filter((x) => x !== lead).slice(0, 3);
    const alts = others.length ? `${HOLD} ${GOOD_LABEL[g]}: ${[lead ? lead.short : null, ...others.map((x) => x.short)].filter(Boolean).join("; or ")}` : undefined;
    const slip = ways.find((x) => x.slip)?.slip;
    const homeWant = ways.find((x) => x.want)?.want;
    const extra = { ...(alts ? { alts, ways: others.map((x) => ({ short: x.short, ...(x.trade ? { trade: x.trade } : {}), ...(x.post ? { post: x.post } : {}), ...(x.want ? { want: x.want } : {}), ...(x.slip ? { slip: x.slip } : {}) })) } : {}), ...(slip ? { slip } : {}), ...(homeWant && lead?.want === undefined ? { wantGood: homeWant } : {}) };
    if (lead?.trade) return { want: w, head, ready, text: lead.text, ...(after(g, lead.out) ? { pay: after(g, lead.out) } : {}), trade: lead.trade, ...extra };
    if (lead?.post) return { want: w, head, ready, text: lead.text, ...(after(g, lead.out) ? { pay: after(g, lead.out) } : {}), post: lead.post, ...extra };
    if (lead?.want) return { want: w, head, ready, text: lead.text, ...(after(g, lead.out) ? { pay: after(g, lead.out) } : {}), postWant: lead.want, ...extra };
    if (slip) return { want: w, head, ready, text: `No posting brings ${GOOD_LABEL[g]} home this shift. ${others[0]?.text ?? ""}`.trim(), ...extra };
  } else if (w.posting?.p && !w.needs.some((n) => n.of === "crates") && at !== null) {
    // A want counted in crates placed or loaded (a share of the wall, of the train): the town's own posting.
    const out = safe(() => postingOutlay(ctx, who, w!.posting!.p), 0);
    if (out <= spare) return { want: w, head, ready, text: w.posting.text.replace(/\.$/, ""), ...(w.posting.pays ? { pay: w.posting.pays } : {}), post: w.posting.p };
  }
  // Printed without its last stop, as every row text is: the sheet adds it (fixer2: "at the whistle..").
  if (at === null) return { want: w, head, ready, text: "Every box is filled. The next opens at the whistle" };
  const own = goalsPosting(ctx, w, at);
  if (own) return { want: w, head, ready, text: own.text.replace(/\.$/, ""), ...(money(own.pay) ? { pay: money(own.pay) } : {}), trade: own };
  const cr = crCut(w);
  if (!g && cr && cr.have < cr.need) {
    // Only credits are wanted now (the lead designer's call, from play5): the row says how far, in paid boxes. Under R9
    // a box left open is paid the Company's waybill at the call, so no press is needed for it; the best-paid row is
    // offered for whoever wants a little more than the open box.
    const paid = safe(() => bestPaidOffer(ctx, who, at), null);
    const left = cr.need - cr.have;
    // Counted at the day rate, the least a box pays, not at this box's best, which moves from one box to the next.
    const boxes = Math.max(1, Math.ceil(left / PAID_BOX));
    const head2 = `Only credits now: ${left} cr to go, at most ${boxes} paid ${boxes === 1 ? "box" : "boxes"} at the day rate of ${PAID_BOX} cr. A box left open earns them at the call`;
    if (paid && paid.pay > 0) return { want: w, head, ready, anyPaid: true, trade: paid, text: `${head2}; the best offer for this box pays about ${paid.pay} cr` };
    return { want: w, head, ready, text: head2 };
  }
  if (g) {
    // Crates short and no way the purse can pay for yet: the open boxes earn it.
    const room = Math.max(0, spare);
    return { want: w, head, ready, text: `The purse cannot yet pay to bring ${GOOD_LABEL[g]} home: ${room} cr in it${spare < purse ? " after the boxes posted" : ""}. Boxes left open earn it at the call` };
  }
  return { want: w, head, ready, text: `No posting does it. It is done in person${where ? ` at ${where}` : ""}` };
}
const PLACE_WORDS: Record<string, string> = { lines: "the yard", trade: "the whole board", town: "the town", deep: "the Deep", offices: "the Offices", tote: "the Grandstand", knockon: "the State of the Works", goals: "the docket", progress: "the ticket office", audit: "the Audit" };
export const placeWords = (id: string) => PLACE_WORDS[id] ?? id;

// ---------------------------------------------------------------------------------------------------------------
// Goals' own wants: a step of the person's ambition, and a neighbour's open slip to the resident

export function goalWants(ctx: Ctx, who: string): Want[] {
  const st = ctx.state, out: Want[] = [];
  if (who === "you") {
    const s = slice(ctx), a = s.amb;
    const p = a.era === st.clock.era ? ambProgress(st, a) : null;
    if (p && p.done < p.total) {
      const step = p.done, label = p.steps[step] ?? p.next;
      const n = (k: string) => a.n[k] ?? 0;
      const need: WantNeed = p.def.id === "crates60" ? { of: "count", have: n("crates"), need: 5 * (step + 1), label: "crates on the wall" }
        : p.def.id === "road30" ? { of: "count", have: n("holds"), need: 10 * (step + 1), label: "holds carried" }
          : p.def.id === "wants5" ? { of: "count", have: (a.sets.wantCrews ?? []).length, need: step + 1, label: "crews' wants filled" }
            : { of: "count", have: step, need: step + 1, label: "steps" };
      out.push({ id: `goals.ambition.${p.def.id}.${step + 1}`, title: `Your ambition, step ${step + 1} of ${p.total}: ${label}`, needs: [need], go: p.def.go });
    }
  }
  for (const sl of openTo(nb(ctx), who)) {
    // One label and one colon in the title ("len's slip, 2 grit for the front door and step"): the YOURS row adds its
    // progress after a colon of its own. The printed form's label ("Crates wanted:") and its terms (", by Wednesday,
    // for a favour") stay on the slip.
    const what = sl.text.split("\n")[0]!.split(/(?<=\.) /)[0]!.replace(/\.$/, "")
      .replace(/^[A-Z][a-z]+(?: [a-z]+)?: /, "").replace(/,? by \w+day\b.*$/, "").replace(/^(A|The|Stand|Cut)\b/, (m) => m.toLowerCase()).replace(/:/g, ",");
    const m = sl.kind === "crates" ? (sl.ref ?? "").match(/^crates:(\w+):(\d+)/) : null;
    const needs: WantNeed[] = m && m[1]! in GOOD_LABEL ? [{ of: "crates", good: m[1] as Good, have: safe(() => ctx.held(who, m[1] as Good), 0), need: Number(m[2]) }] : [];
    out.push({ id: `goals.slip.${sl.id}`, title: `${nameOf(st, sl.from)}'s slip, ${what}`, needs, go: { place: "goals" } });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Keeping the pins: met, gone, and the understudies' choice

/** A want met. Counted when it was the resident's pin, and the pin is cleared for the next. */
export function wantMet(ctx: Ctx, who: string, id: string, title?: string): boolean {
  if (!who || !id || pinOf(ctx, who) !== id) return false;
  const p = pins(ctx);
  const name = title ?? p.titles[who] ?? id;
  p.met[who] = (p.met[who] ?? 0) + 1;
  p.log.push({ who, id, title: name, abs: nowAbs(ctx.state) });
  if (p.log.length > 40) p.log.splice(0, p.log.length - 40);
  setPin(ctx, who, null);
  if (who === "you") tellPinEnded(ctx, `Done: ${name}.`);
  return true;
}
const TEMPER_SEND: Record<string, number> = { keen: 0.07, steady: 0.2, weekly: 0.5 };
/** Which want an understudy pins, by temperament: the keen go for what is nearest done, the steady for their own trade, the weekly for the smallest. */
export function chooseFor(ctx: Ctx, r: Resident, list: Want[], rnd: () => number): Want | undefined {
  if (!list.length) return undefined;
  const short = (w: Want) => w.needs.reduce((a, n) => a + Math.max(0, n.need - n.have) / (n.of === "cr" ? 50 : 1), 0);
  const HABIT_SYS: Record<string, string> = { hauler: "trade", keeper: "lines", builder: "town", delver: "deep", clerk: "offices", punter: "tote" };
  const best = (key: (w: Want) => number) => {
    const scored = list.map((w) => ({ w, k: key(w) })).sort((a, b) => b.k - a.k);
    const top = scored.filter((x) => x.k === scored[0]!.k);
    return top[Math.floor(rnd() * top.length)]!.w;
  };
  if (r.temper === "keen") return best(nearness);
  if (r.temper === "weekly") return best((w) => -short(w));
  const own = list.filter((w) => w.id.startsWith(`${HABIT_SYS[r.habit] ?? ""}.`) || w.id.startsWith("goals.slip."));
  return own.length ? best((w) => (own.includes(w) ? 1 : 0) + nearness(w) / 2) : best(nearness);
}
/**
 * At each whistle, after the places: every pin whose want is met is counted and cleared, every pin whose want is gone is
 * cleared, and each understudy who looked in and has no pin chooses one by temperament.
 */
export function sweepPins(ctx: Ctx): void {
  const st = ctx.state, p = pins(ctx);
  for (const r of st.residents) {
    const id = pinOf(ctx, r.id);
    const present = r.id !== "you" && !r.isPlayer && ctx.present(r.id);
    if (!id && !present) continue;
    const list = wantsOf(ctx, r.id);
    if (id) {
      const w = list.find((x) => x.id === id);
      if (w?.met) wantMet(ctx, r.id, id, w.title);
      else if (!w) {
        const name = p.titles[r.id] ?? "What you pinned";
        setPin(ctx, r.id, null);
        if (r.id === "you") tellPinEnded(ctx, `${name} is no longer open.`);
      } else if (w.title !== p.titles[r.id]) p.titles[r.id] = w.title;
    }
    if (present && !pinOf(ctx, r.id)) {
      const pick = chooseFor(ctx, r, list.filter((w) => !w.met), ctx.rng(`goals.pin.${r.id}`));
      if (pick) setPin(ctx, r.id, pick.id, pick.title);
    }
  }
}
/** May this understudy send a slip at this whistle: about one a week, by temperament. Counts it when it says yes. */
export function sendsSlip(ctx: Ctx, r: Resident, rnd: () => number): boolean {
  const p = pins(ctx), wk = Math.floor(nowAbs(ctx.state) / SHIFTS_PER_WEEK);
  const sent = p.sent[r.id];
  if (sent?.week === wk && sent.n >= 1) return false;
  if (rnd() >= (TEMPER_SEND[r.temper ?? "steady"] ?? 0.2)) return false;
  p.sent[r.id] = { week: wk, n: (sent?.week === wk ? sent.n : 0) + 1 };
  return true;
}
/**
 * The person's stand-in (StandIn "sheet"), before a whistle they are not at the page for: each open box takes the posting
 * the YOURS row leads with (after the first fortnight, when the row lists its ways side by side, the first listed that
 * takes a box: the cheapest sure one), as the row's press would post it (trade's postOffer, or ctx.post), and lays out from the purse
 * what that posting lays out when it is worked. A box the row has no posting for is left open, and is worked on the
 * Company's waybill at the call. It never posts a want, never buys or does the pinned thing, never answers a slip and
 * never spends charge. Returns the boxes filled.
 */
export function standIn(ctx: Ctx): number[] {
  const filled: number[] = [];
  if (!pinOf(ctx, "you")) return filled;
  for (const at of ctx.boxes()) {
    if (ctx.posting("you", at)) continue;
    let row: YoursRow | null = null;
    try { row = yoursRow(ctx, at); } catch { row = null; }
    if (!row || row.ready || row.postWant || !(row.trade || row.post)) continue;
    let r: { ok: boolean } = { ok: false };
    try { r = row.trade ? postOffer(ctx, "you", at, row.trade) : ctx.post("you", at, row.post!); } catch { r = { ok: false }; }
    if (r.ok) filled.push(at);
  }
  return filled;
}
/** What an understudy's pinned want is most short of, in crates, for a crates slip. */
export function pinnedShort(ctx: Ctx, who: string): Good | undefined {
  const w = pinnedWant(ctx, who);
  return w ? mostShort(w) : undefined;
}
/** Listen for the pin presses and wants met that any place reports. */
export function subscribePins(ctx: Ctx): void {
  ctx.on(EV.pin, (x) => {
    const who = String(x?.who ?? ""), id = String(x?.id ?? "");
    if (!who || !ctx.state.residents.some((r) => r.id === who)) return;
    if (!id) { setPin(ctx, who, null); return; }
    const w = wantsOf(ctx, who).find((y) => y.id === id);
    setPin(ctx, who, id, w?.title ?? (typeof x?.title === "string" ? x.title : undefined));
    if (who === "you") ctx.seen("you");
  });
  ctx.on(EV.wantMet, (x) => { wantMet(ctx, String(x?.who ?? ""), String(x?.id ?? ""), typeof x?.title === "string" ? x.title : undefined); });
}
