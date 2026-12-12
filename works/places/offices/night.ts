/**
 * The Offices in the town: which department is open tonight, what the mains have done to it, clocking in and out, what a visit
 * pays, memos, and what the other residents brought out. DOM-free: the view calls these and redraws.
 */
import { DEED, EV, MOD } from "../../core/keys";
import { possessive, type Article, type Ctx, type DocketLine, type Want } from "../../core/types";
import * as E from "./model";
import type { DeptGen, Done, MemoKind, Person, Plan, Visit } from "./model";
import * as Pol from "./policy";
import type { Order } from "./policy";

export interface Dept { id: string; name: string; floor: string; head: string; filed: string; gen: DeptGen; basement?: boolean }
/**
 * Each floor is richer than the ground floor and asks one thing more of the plan, stated at the door. The ground floor is the
 * ported game with its numbers; the others change one rule each and leave the rest alone.
 */
export interface FloorDef { mult: number; short: number; rough: number; ask: { label: string; text: string } }
export const FLOOR: Record<string, FloorDef> = {
  "Ground floor": { mult: 1, short: 0, rough: 1, ask: { label: "AS POSTED", text: "Every machine's round is on the briefing sheet and both landings have a lift. The floor to learn on." } },
  "First floor": { mult: 1.3, short: 0, rough: 1.5, ask: { label: "NOTHING POSTED", text: "The machines' rounds are not on the sheet, and one runs rough in half of all turns. A round is learnt from its record in the room, a beat to read, or shown by the tender's lamp: 3 for the first machine in a room, 4 for every one." } },
  "Second floor": { mult: 1.3, short: 0, rough: 1, ask: { label: "THE RELIEF WATCHMAN", text: "A younger man has the second floor. He keeps to the back, second landing to back office and round again, six ticks the circuit, and does not sit down. He writes nothing in the book: where his torch will fall is not known, so when he is in the room the only safe place is cover. Rooms 1 and 2 never see him." } },
  Basement: { mult: 1.4, short: 0, rough: 1, ask: { label: "ONE WAY OUT, AND WATER", text: "There is one lift, at the landing you come in by: the back office and out is 12 walks, not 9. Rooms 4 and 5 stand in water unless the pumps are on the levels: wading into either is a noise, which brings the watchman and puts that room's machines out of step, unless your tender's tread takes it." } },
  "Board floor": { mult: 1.5, short: 3, rough: 1, ask: { label: "A SHORT CARD", text: "A visitor is given 9 boxes on the Board floor, not 12. The back office and out is 9 walks: the clock on the second landing pays for the turns." } },
};
/** In how many turns in 100 a machine runs rough on a floor, before the shutters have their say. */
export const roughOn = (floor: string): number => Math.round(Math.min(0.9, E.ROUGH * (FLOOR[floor]?.rough ?? 1)) * 100);
/** What the wages float in Accounts is worth against petty cash anywhere else. */
export const CASH_X = 4;
/**
 * What the Company pays against the directory's valuation (visit.md: what the Company pays out falls to a tenth). The rooms,
 * the directory and the night book keep their valuations; the hatch pays a tenth of what is carried out to it, and a wage
 * packet is drawn at a tenth of the figure on its envelope. An article kept is entered at what the hatch would pay.
 */
export const HATCH = E.HATCH;
export const paidOf = E.paid;
/**
 * Is this resident's next box free for a visit? A machine does one job a shift: a hearing at the next whistle keeps it in
 * the yard, a visit below has it in the cage, and a visit already made this shift has spent the box. Any other posting
 * in that box is the resident's own, and a visit strikes it off (`displaces` names it).
 */
export function nextBoxFree(ctx: Ctx, who: string): { ok: boolean; why: string; displaces?: string } {
  const at = ctx.boxes()[0];
  const p = at === undefined ? null : ctx.posting(who, at);
  const yours = who === "you";
  if (p?.kind === "hearing") return { ok: false, why: `${yours ? "Your" : "Their"} machine is entered at a hearing at the next whistle (${p.label}). It cannot come into the Offices on that box.` };
  if (p?.kind === "below") return { ok: false, why: `${yours ? "Your" : "Their"} machine is below this shift (${p.label}). A machine does one job a shift.` };
  if (p?.kind === "offices") return { ok: false, why: `${yours ? "Your" : "Their"} machine has been in the Offices this shift: the box is spent. One visit a box; the next is after the whistle.` };
  return p ? { ok: true, why: "", displaces: p.label } : { ok: true, why: "" };
}
/** A visit to the Offices takes the next box on the sheet: the machine goes in with its resident. */
function takeBox(ctx: Ctx, who: string, dept: Dept, label = `THE OFFICES, ${dept.name}`): void {
  const at = ctx.boxes()[0];
  if (at !== undefined) ctx.post(who, at, { kind: "offices", by: "offices", label, ref: dept.id }, { force: true });
}
const HOURS = ["06.00", "14.00", "22.00"];
/** The hour of an absolute whistle: "06.00". */
export const hourOf = (at: number): string => HOURS[((at % 3) + 3) % 3]!;
/**
 * The box a visit made now takes, by its hour: "the 06.00 box on your day sheet". The Offices are at night in the book, but a
 * visit takes whichever box is next, which may be the 06.00 or the 14.00 (company.md: say the box, not "tonight").
 */
export function visitBox(ctx: Ctx, whose = "your"): string {
  const at = ctx.boxes()[0];
  return at === undefined ? `the next box on ${whose} day sheet` : `the ${hourOf(at)} box on ${whose} day sheet`;
}
/** The head's safe in every back office: it opens to two visitors' signatures and to nothing else. */
export const SAFE = "head's safe";

// ---- two signatures (neighbours.md, "Ask, by name": "A second signature wanted at the Offices tonight")

/** How far ahead a signature may be booked: the slip names tonight, and nothing past a week is honoured. */
const PAIR_AHEAD = 21;
/**
 * A signature slip answered: the two residents are booked for one night (an absolute whistle, the 22.00 the slip named).
 * At that whistle each understudy among them who looks in signs the gatehouse docket, which takes their box, and the
 * night is one visit with two signatures. Nothing else is done for anyone: the person still clocks in by their own press.
 *
 * An answer is never booked into a night already gone. Understudies answer after the places have had their whistle, so a
 * slip answered at the whistle of the booked night, or after it, would otherwise book nothing and show nothing (the
 * verdict's "I went to the Offices next morning and found nothing changed"). Such an answer takes this night if this is a
 * 22.00 whistle, signed at once, or the next 22.00.
 */
export function onSignature(ctx: Ctx, p: { id?: unknown; who?: unknown; kind?: unknown; ref?: unknown; from?: unknown } | undefined): Pair | null {
  if (!p || p.kind !== "signature") return null;
  const a = String(p.from ?? ""), b = String(p.who ?? ""), named = Number(String(p.ref ?? "").split(":")[1]), now = ctx.now();
  if (!a || !b || a === b || !ctx.resident(a) || !ctx.resident(b)) return null;
  const S = sl(ctx);
  const ran = S.ran === now;
  const next22 = (t: number) => { while (hourOf(t) !== "22.00") t++; return t; };
  const at = Number.isInteger(named) && named >= now ? named : next22(now);
  if (at > now + PAIR_AHEAD) {
    // Refused: said on the Offices' screen, the person's side, when the person is one of the two.
    if (a === "you" || b === "you") {
      const log = S.sigLog ?? (S.sigLog = []);
      log.push({ at: now, text: `The signature slip with ${nameOf(ctx, a === "you" ? b : a)} named ${nightName(ctx, at)}, more than a week ahead. The gatehouse books a second signature no more than a week ahead, and did not book this one.` });
      if (log.length > 8) log.splice(0, log.length - 8);
    }
    return null;
  }
  const id = String(p.id ?? `${a}:${b}:${at}`);
  S.pairs = (S.pairs ?? []).filter((x) => x.id !== id && x.at >= now);
  const pair: Pair = { id, at, a, b };
  S.pairs.push(pair);
  if (S.pairs.length > 24) S.pairs.splice(0, S.pairs.length - 24);
  // This whistle has been settled here already: the night is now, so it is kept now.
  if (at === now && ran) keepNight(ctx, pair, ctx.rng(`offices.pairs.late.${id}`), 1, new Set(), true);
  return pair;
}
/** The pair booked for `who` on the night of whistle `at`, if any. */
export function pairOf(ctx: Ctx, who: string, at = ctx.now()): Pair | undefined {
  return (sl(ctx).pairs ?? []).find((q) => q.at === at && (q.a === who || q.b === who));
}
/** The resident booked to sign with `who` on the night of whistle `at` (now, by default), or null. */
export function partnerOf(ctx: Ctx, who: string, at = ctx.now()): string | null {
  const x = (sl(ctx).pairs ?? []).find((q) => q.at === at && (q.a === who || q.b === who));
  return x ? (x.a === who ? x.b : x.a) : null;
}
/** Has this resident signed the gatehouse docket tonight (their box is the Offices')? */
export function signedIn(ctx: Ctx, who: string, at = ctx.now()): boolean { return (sl(ctx).signed ?? []).some((x) => x.at === at && x.who === who); }
/** The person's signature nights still to come, soonest first, with whom. */
export function pairsAhead(ctx: Ctx): { at: number; with: string }[] {
  const now = ctx.now();
  return (sl(ctx).pairs ?? []).filter((q) => q.at >= now && (q.a === "you" || q.b === "you")).sort((x, y) => x.at - y.at)
    .map((q) => ({ at: q.at, with: ctx.resident(q.a === "you" ? q.b : q.a)?.name ?? "a neighbour" }));
}
/** Whistle `at` as the clock shows it ("Tuesday 22.00"), from an absolute whistle. */
export function nightName(ctx: Ctx, at: number): string {
  const shift = at - (ctx.now() - ctx.state.clock.shift);
  return ctx.when(shift).split(", ").slice(2).join(", ");
}
const nameOf = (ctx: Ctx, id: string): string => (id === "you" ? ctx.state.player.name : ctx.resident(id)?.name ?? id);
/** "in Enquiries", "in the Post Room". */
const inDept = (d: Dept): string => `in ${d.name.replace(/^The /, "the ")}`;
/**
 * What a signature slip did, one sentence for each side (keeper three, ruling R2), at the whistle or the press it took
 * effect: EV.slipDone for the Shift Report, and the person's side kept for the Offices' own screen. `stage` says which
 * moment it is: "absent" (a signer did not come), "signed" (the docket is signed and waits on the person), "done" (the
 * visit on two signatures is over, and what came of it), "unused" (the docket was signed and the person did not come in).
 */
function slipDone(ctx: Ctx, pr: Pair, stage: "absent" | "signed" | "done" | "unused", asker: string, answerer: string): void {
  ctx.emit(EV.slipDone, { id: pr.id, kind: "signature", from: pr.a, to: pr.b, asker, answerer, stage });
  if (pr.a !== "you" && pr.b !== "you") return;
  const S = sl(ctx), log = S.sigLog ?? (S.sigLog = []);
  log.push({ at: ctx.now(), text: pr.a === "you" ? asker : answerer });
  if (log.length > 8) log.splice(0, log.length - 8);
}
/** `x` was booked and did not come to the gatehouse at the night's whistle (away, or their machine had another job). */
function noShow(ctx: Ctx, pr: Pair, x: string, busy: boolean): void {
  const y = x === pr.a ? pr.b : pr.a, X = nameOf(ctx, x), Y = nameOf(ctx, y), hr = hourOf(pr.at);
  const theirs = `You did not come to the gatehouse for ${Y} at the ${hr} whistle.`;
  const other = `${X} did not come to the gatehouse at the ${hr} whistle${busy ? `: ${X}'s machine had another job` : ""}.${y === "you" ? " The docket has your name alone." : ""}`;
  slipDone(ctx, pr, "absent", x === pr.a ? theirs : other, x === pr.a ? other : theirs);
}
/**
 * One booked night at its whistle: each understudy in the pair who looks in, and whose machine is free, signs the gatehouse
 * docket, which takes their box. With the person, the understudy waits on the person's own press; two understudies who
 * both came go in as one visit; one who came alone calls alone. Returns how many visits were made, for the board.
 */
function keepNight(ctx: Ctx, pr: Pair, rnd: () => number, went: number, done: Set<string>, late = false): number {
  const S = sl(ctx), st = ctx.state, now = ctx.now(), open = openTonight(ctx);
  S.signed = S.signed ?? [];
  const busy = (id: string) => done.has(id) || !nextBoxFree(ctx, id).ok;
  const came = [pr.a, pr.b].filter((id) => id !== "you" && ctx.present(id) && !busy(id));
  for (const id of came) { done.add(id); S.signed.push({ at: now, who: id }); }
  const absent = [pr.a, pr.b].filter((id) => id !== "you" && !came.includes(id));
  if (pr.a === "you" || pr.b === "you") {
    const x = pr.a === "you" ? pr.b : pr.a;
    if (!came.includes(x)) { noShow(ctx, pr, x, ctx.present(x)); return 0; }
    signFor(ctx, pr, x, late);
    return 0;
  }
  if (!came.length) { noShow(ctx, pr, pr.b, ctx.present(pr.b)); return 0; }
  if (absent.length) noShow(ctx, pr, absent[0]!, ctx.present(absent[0]!));
  call(ctx, S, came, rnd, went + 1, came.length === 2 ? "pair" : "alone", came.length === 2 ? pr : undefined);
  return 1;
}
/** An understudy `x` has signed the gatehouse docket for the person's night: their box, the notice, and both sides told. */
function signFor(ctx: Ctx, pr: Pair, x: string, late = false): void {
  const S = sl(ctx), st = ctx.state, now = ctx.now(), X = nameOf(ctx, x), you = st.player.name;
  takeBox(ctx, x, openTonight(ctx)[0]!, "THE OFFICES, two signatures");
  pr.signed = true;
  ctx.notice(`${X} has signed the gatehouse docket and waits on your signature: one visit, two signatures, until the next whistle. Their machine is in for the shift.`, { place: "offices", cause: X });
  S.callers.push({ shift: st.clock.shift, who: X, text: `${X} signed the gatehouse docket${late ? " on the answer" : ""}, to go in with you on two signatures.` });
  const open2 = `Until the next whistle ${X} waits to come in with you and work the visit beside you: every seal that wants two takes both your names when you both sign it, and the ${SAFE} in the back office opens to the two of you. Clock in: the visit takes ${visitBox(ctx)}.`;
  if (pr.a === "you") slipDone(ctx, pr, "signed", `${X} signed second at the gatehouse at the ${hourOf(now)} whistle. ${open2}`, `You signed second for ${you} at the gatehouse.`);
  else slipDone(ctx, pr, "signed", `You signed the gatehouse docket and wait on ${you}.`, `${X} signed the gatehouse docket at the ${hourOf(now)} whistle on your answer, and waits on you. ${open2}`);
}
/** `#offices/demo-two`: a neighbour has answered your signature slip and signed the gatehouse docket for this shift. Fresh games only. */
export function demoTwo(ctx: Ctx): void {
  const S = sl(ctx);
  if (S.inside || pairOf(ctx, "you")) return;
  const r = ctx.state.residents.find((x) => !x.isPlayer && nextBoxFree(ctx, x.id).ok);
  if (!r) return;
  const pr: Pair = { id: "demo-two", at: ctx.now(), a: "you", b: r.id };
  (S.pairs ??= []).push(pr);
  (S.signed ??= []).push({ at: ctx.now(), who: r.id });
  signFor(ctx, pr, r.id);
}
/** What a visit on two signatures came to, for the person's side and the neighbour's. */
function twoSigned(s: Visit, p: Person, mate: string, share: number): { you: string; them: string } {
  const mp = s.people.find((q) => !q.you && q.name === mate);
  const safe = E.boxesOf(s.rooms[6]!).find((b) => b.name === SAFE), out = [...E.broughtOut(p), ...(mp ? E.broughtOut(mp) : [])];
  const reels = safe?.open ? safe.layers.flat().filter((a) => a.name === "punch tape" && out.includes(a)).length : 0;
  const both = s.rooms.flatMap((r, j) => E.boxesOf(r).filter((b) => b.open && b.name !== SAFE && b.wants.includes("two") && E.namesOn(s, j, b).includes(mate)));
  const packets = share ? ` The packets on seals with both names paid ${share} cr to each of you.` : "";
  if (safe?.open) return {
    you: `The ${SAFE} opened on the two names${reels ? `: ${E.num(reels, "reel")} of punch tape came out of it with you` : ", and nothing was taken out of it"}.${packets}`,
    them: `The ${SAFE} opened on the two names.${share ? ` ${share} cr to you from the packets.` : ""}` };
  if (both.length) return {
    you: `The ${both.map((b) => b.name).join(" and the ")} took both names and opened. The ${SAFE} stayed shut.${packets}`,
    them: `The ${both.map((b) => b.name).join(" and the ")} took your name and opened.${share ? ` ${share} cr to you from the packets.` : ""}` };
  return { you: `No seal that wanted two names was finished, and the ${SAFE} stayed shut.`, them: "No seal with your name on it was finished." };
}
/** The one thing each department has that no other has: the first line of its briefing sheet. */
export const KNOWN: Record<string, { label: string; text: string }> = {
  enquiries: { label: "LOST PROPERTY", text: "Lost Property is kept here: a stamp waits on the shelf by the lift every night, whatever the mains are doing. The place to learn a seal." },
  post: { label: "THE TUBES", text: "The Post Room's tubes are the big-bore pattern: four articles go up from each landing, not three. Less need be carried past the watchman." },
  timekeeper: { label: "THE MASTER CLOCK", text: "The clock on the second landing is the master clock: punching it adds 6 boxes to your card, not 5. The card is short at the lift and long at the back." },
  accounts: { label: "THE WAGES FLOAT", text: `Petty cash here is the wages float, valued at ${CASH_X} times the usual. The Audit clerk sits at each lift and keeps any cash carried in a hand: it passes only on the tender.` },
  personnel: { label: "THE DICTAPHONE", text: "A dictaphone records every noise on this floor: the watchman listens two ticks where a noise was made, not one." },
  drawing: { label: "PLAN CHESTS", text: "A plan chest stands in room 2 and in room 5, a blueprint in each and no seal on either. The best-paid paper in the building, and all of it fits a tube." },
  registry: { label: "THE SEAL PRESS", text: "The strongroom is sealed with the Company press: no saw will open it. It wants the clock, a stamp and two signatures, or it stays shut." },
  secretary: { label: "THE RESOLUTIONS IN DRAFT", text: "The strongroom holds the town's resolutions in draft. Whoever opens it has read them, and their say on the resolution counts double. A copy of every form the Company prints is filed here besides." },
  boiler: { label: "THE MAINS' FILES", text: "Form M-7 is filed here and nowhere else: stamped at the Chief Engineer's desk and brought out, it holds one main the town has opened at a setting for three shifts, and counts as your say in that week's count." },
};
/**
 * A department, its papers, forms and prizes, and what its articles are valued at against the ground floor. The floor's
 * figure is the default; a department whose own rule already pays (the plan chests, the wages float, the master clock)
 * is set lower, so that a careful visitor with the fixer brings out 28 to 35 cr a charge on every floor, measured over 150
 * nights a department in scripts/works-offices-check.ts. A deeper floor asks more of the plan; it does not pay more a charge.
 */
const D = (id: string, name: string, floor: string, head: string, filed: string, docs: string[], forms: MemoKind[], prizes: string[], mult = FLOOR[floor]?.mult ?? 1): Dept =>
  ({ id, name, floor, head, filed, gen: { docs, forms, prizes, mult } });
/** One department a week, so there is a new strongroom to open every Monday. */
export const ROTA: Dept[] = [
  D("enquiries", "Enquiries", "Ground floor", "the Head Commissionaire", "The visitors' book, Lost Property dockets and the out-tray for memos.",
    ["visitors' book page", "lost property docket", "routing slip", "sign table"], ["stocktake"], ["long-case clock", "bound visitors' book", "Company crest"], 0.93),
  D("post", "The Post Room", "Ground floor", "the Postmaster", "Routing slips for every hall, and the franking ledger.",
    ["routing slip", "franking ledger page", "postal order stub", "sign table"], ["stocktake"], ["sorting-frame nameboard", "great post ledger", "letter scales"], 0.95),
  D("timekeeper", "The Timekeeper's Office", "First floor", "the Timekeeper", "Timetables of the lines and of the tides.",
    ["timetable fragment", "tide table", "shift roster", "clocking sheet"], ["retiming"], ["master clock", "great time book", "brass hooter"], 1.15),
  D("accounts", "Accounts", "First floor", "the Chief Cashier", "Counter ledgers and the dock books.",
    ["ledger page", "dock book page", "counter ledger page", "cost sheet"], ["stocktake"], ["great ledger", "adding machine", "Chief Cashier's chair"], 1.15),
  D("personnel", "Personnel", "Second floor", "the Staff Officer", "Class plates and the records of Company units.",
    ["class plate record", "unit record card", "service sheet", "sign table"], ["worksOrder"], ["long-service board", "Chairman's portrait", "roll of honour"], 1.1),
  D("drawing", "The Drawing Office", "Second floor", "the Chief Draughtsman", "Floor plans and blueprints of every wing.",
    ["floor plan", "tracing", "survey sheet", "sign table"], ["survey"], ["master plan of the works", "drawing-office model", "brass theodolite"], 0.87),
  D("registry", "Registry", "Second floor", "the Registrar", "The Minutes, the works' files and the variation order.",
    ["page of the Minutes", "variation order", "works' file page", "deed copy"], ["worksOrder"], ["Minute book", "Company seal press", "deed box"]),
  D("secretary", "The Secretary's Office", "Board floor", "the Company Secretary", "The resolution, and a copy of every form the Company prints.",
    ["draft resolution", "board paper", "share register page", "page of the Minutes"], ["retiming", "stocktake", "survey", "worksOrder"], ["Chairman's portrait", "boardroom clock", "Company seal"], 1.1),
];
export const BASEMENT: Dept = {
  ...D("boiler", "The Boiler House", "Basement", "the Chief Engineer", "The mains' files and the train's order book.",
    ["main's file page", "order book page", "boiler log", "pump chart"], ["mainsOrder"], ["vault ledger", "brass pressure gauge", "bound order book"], 1.2),
  basement: true,
};
export function deptById(id: string): Dept { return [...ROTA, BASEMENT].find((d) => d.id === id) ?? ROTA[0]!; }
/** A department's articles against the ground floor's, for each 100: "120". */
export function valuedAt(dept: Dept): number { return Math.round(dept.gen.mult * 100); }

export const MEMO: Record<MemoKind, { title: string; does: string }> = {
  retiming: { title: "Re-timing", does: "One line's hearing slips one shift for the rest of the week." },
  stocktake: { title: "Stocktake", does: "What is on one line's dock and in its bin is posted to every board for three shifts." },
  survey: { title: "Survey", does: "Three uncharted chambers of the Deep go on your crew's chart: those nearest the cage, on the first level of the named district's horizon with any left." },
  worksOrder: { title: "Works order", does: "A sealed door stands open for six shifts, for every crew." },
  mainsOrder: { title: "Mains order", does: "One main open to the town holds a setting for three shifts, and the form is your say in the week's count." },
};
/** Where each memo lands, for the docket. */
export const MEMO_WHERE: Record<MemoKind, string> = {
  retiming: "It acts in the yard, on the line you name.", stocktake: "It acts on the trade board, for the line you name.", survey: "It acts on your crew's chart of the district you name.",
  worksOrder: "It acts in the Deep, at the sealed door you name.", mainsOrder: "It acts on the main you name, and so wherever that main reaches.",
};
export const TENDER_NOTE: Record<string, string> = {
  trolley: "The issue sack truck. Carries two and shields once. Stops at a shut door.",
  porter: "Carries four. A jack for one door or strongbox, without a sound.",
  sneak: "Carries one. A strong lamp, three quiet acts, a saw with two cuts.",
  fixer: "Carries two. A saw with three cuts: two for the strongroom, one to spare.",
  lantern: "Carries two. The strongest lamp, and a horn to send the watchman elsewhere.",
  shover: "Carries one. Holds any machine still and jacks two locks. Not quiet.",
  herald: "Carries two. Three blasts of the horn.",
};

export interface DebriefItem { name: string; value: number; via: "tube" | "carried"; fate: "sold" | "kept" | "out-tray" }
export interface Debrief {
  shift: number; dept: string; how: string; shownOut: boolean; items: DebriefItem[]; wages: number; pay: number; credits: number; charge: number;
  turns: number; walks: number; boxesLeft: number; fell: { name: string; value: number }[];
  /** What the visitor put down to make room, and left in the building. */
  put?: { name: string; value: number }[]; tape: number; strongroom: boolean; memos: MemoKind[]; register: string[];
  /** Up to three lines on what to do differently, from what happened. */
  advice: string[];
  /** What the visit did for the pending files. */
  files: string[];
  /**
   * The neighbour who worked the visit with you: their share of the wage packets, and what they took home into their own
   * purse and to their own mantelpiece, how they left, and the charge their card shows (theirs, a tally, never yours).
   */
  partner?: { name: string; share: number; credits?: number; tape?: number; kept?: number; how?: string; items?: string[]; charge?: number };
  /** What the second signature did tonight, in one sentence from your side. */
  two?: string;
}
export interface FileNeed { dept: string; what: "record" | "stamp" }
export interface PendingFile { id: string; ref: string; title: string; body: string; needs: FileNeed[]; plaque: string; article: string; worth: number }
/**
 * The era's pending files: unfinished business of clerks no longer with the Company. They are the town's: a record is any paper
 * brought out of that department, a stamp is a seal finished there, and whoever supplies one has their name on the file.
 */
export const FILES: PendingFile[] = [
  { id: "spoons", ref: "PF 61/114", title: "Canteen spoons, insufficiency of",
    body: "Mr. A. Pym of Welfare wrote in March 1961 that the canteen held 31 teaspoons for 400 staff. The complaint was acknowledged the same week and has not been answered. Mr. Pym has since left the Company's service in the usual way. A reply cannot issue without the traveller's entry in the visitors' book, and cannot be posted unfranked.",
    needs: [{ dept: "enquiries", what: "record" }, { dept: "post", what: "stamp" }],
    plaque: "CANTEEN. THE SPOONS IN THIS ROOM ANSWER A COMPLAINT OF MARCH 1961.", article: "canteen teaspoon, Company pattern, one of a gross", worth: 40 },
  { id: "plaque", ref: "PF 58/007", title: "Long-service plaque, uncollected",
    body: "A brass plaque for forty years' service was struck in 1958 for Miss E. Hallam, Typing. Miss Hallam retired on the Friday before the presentation and did not call for it. Stores will not issue it without her service sheet, and will not scrap it without a signature. It has been on a shelf since.",
    needs: [{ dept: "personnel", what: "record" }, { dept: "enquiries", what: "stamp" }],
    plaque: "E. HALLAM, TYPING. FORTY YEARS. PRESENTED LATE.", article: "Miss Hallam's fountain pen, left with the file", worth: 60 },
  { id: "board", ref: "PF 49/302", title: "Board, unpainted",
    body: "The Signwriter was asked in 1949 for a board reading NO ADMITTANCE EXCEPT ON BUSINESS. He asked what size, and was told to refer to the drawing. There was no drawing. The paint was ordered through the Boiler House and delivered. The board has stood primed in the Drawing Office for the years since, and the Registrar will not close a file on an object that does not say anything.",
    needs: [{ dept: "drawing", what: "record" }, { dept: "boiler", what: "record" }, { dept: "registry", what: "stamp" }],
    plaque: "NO ADMITTANCE EXCEPT ON BUSINESS. (Painted at last, to drawing.)", article: "signwriter's mahl stick", worth: 80 },
  { id: "cat", ref: "PF 60/233", title: "Cat, Post Room, establishment of",
    body: "A cat was taken on in the Post Room in 1960 against mice in the sorting frames. Accounts would not pay for milk without an establishment number, and Personnel would not issue a number to a cat. The Postmaster has met the milk from the stamp float since, which he describes as a loan. The cat is believed to be the third to hold the post.",
    needs: [{ dept: "post", what: "record" }, { dept: "personnel", what: "stamp" }],
    plaque: "THE POST ROOM CAT. ESTABLISHMENT No. 4471. MOUSER, GRADE III.", article: "establishment card No. 4471, in the name of Cat", worth: 50 },
  { id: "hooter", ref: "PF 55/020", title: "Hooter, four minutes fast",
    body: "The Timekeeper reported in 1955 that the hooter sounded four minutes before the master clock. The Chief Engineer replied that the hooter was steam and steam was not late. The Timekeeper replied that time was his department. Neither has written since, and the town has gone to work four minutes early for the years between.",
    needs: [{ dept: "timekeeper", what: "record" }, { dept: "boiler", what: "record" }],
    plaque: "THIS HOOTER AGREES WITH THE MASTER CLOCK. BY ORDER, 1955.", article: "Timekeeper's stop-watch, stopped at four minutes", worth: 70 },
  { id: "chair", ref: "PF 52/118", title: "Chair, Chief Cashier's, height of",
    body: "The Chief Cashier asked in 1952 that his chair be raised two inches. Works required a drawing. The Drawing Office drew the chair and asked for the Cashier's dimensions, which Accounts declined to supply as personal. The Cashier of the day has retired. The chair has not, and three Cashiers since have sat low.",
    needs: [{ dept: "accounts", what: "record" }, { dept: "drawing", what: "stamp" }],
    plaque: "THIS CHAIR WAS RAISED TWO INCHES IN ANSWER TO A REQUEST OF 1952.", article: "oak block, two inches, one of four", worth: 60 },
];
/** The Minutes of the last Board: a folio was left in each of these departments, and the Board floor opens when the town has all of them. */
export const MINUTES = ["enquiries", "post", "personnel", "drawing", "registry", "boiler"];
const FOLIO = "Minutes of the Board, folio";
const isFolio = (a: E.Art) => a.name.startsWith(FOLIO);
/** Where the Minutes stand: which folios the town has and who brought each out, and which are wanted. */
export function minutes(ctx: Ctx): { have: { dept: Dept; who: string }[]; want: Dept[]; done: boolean } {
  const S = sl(ctx);
  const have = MINUTES.filter((d) => S.minutes[d]).map((d) => ({ dept: deptById(d), who: S.minutes[d]! }));
  return { have, want: MINUTES.filter((d) => !S.minutes[d]).map(deptById), done: have.length >= MINUTES.length };
}
export function needText(n: FileNeed): string { return n.what === "record" ? `a record brought out of ${deptById(n.dept).name}` : `a seal finished in ${deptById(n.dept).name}`; }
/** Where each pending file stands: what is in, what is wanted, and whether the wanted department takes visitors tonight. */
export function fileStatus(ctx: Ctx): { file: PendingFile; closed: boolean; needs: { text: string; have: boolean; by: string; tonight: boolean }[] }[] {
  const S = sl(ctx), open = openTonight(ctx).map((d) => d.id);
  return FILES.map((file) => ({ file, closed: S.filesClosed.includes(file.id),
    needs: file.needs.map((n) => ({ text: needText(n), have: (S.files[file.id] ?? []).includes(`${n.dept}:${n.what}`), by: S.fileBy[`${file.id}/${n.dept}:${n.what}`] ?? "", tonight: open.includes(n.dept) })) }));
}
/**
 * Put what a visitor supplied on every open file that wants it from this department. Returns a line for each file touched.
 * A file with everything in is closed: the plaque goes up, the Register has the names, and a resident named on it is sent the article.
 */
function fileIn(ctx: Ctx, deptId: string, got: { record: boolean; stamp: boolean }, who: { name: string; you: boolean }, tellMissing = false): string[] {
  const S = sl(ctx), pl = ctx.state.player, out: string[] = [];
  for (const f of FILES) {
    if (S.filesClosed.includes(f.id)) continue;
    const have = S.files[f.id] ?? (S.files[f.id] = []);
    let touched = false;
    for (const n of f.needs) {
      const key = `${n.dept}:${n.what}`;
      if (n.dept !== deptId || have.includes(key)) continue;
      if (got[n.what]) { have.push(key); S.fileBy[`${f.id}/${key}`] = who.name; touched = true; out.push(`${f.ref}, ${f.title}: ${needText(n)} is on the file${who.you ? "" : `, from ${who.name}`}.`); }
      else if (tellMissing) out.push(`${f.ref}, ${f.title}: still wants ${needText(n)}. This visit did not supply it.`);
    }
    if (!touched || !f.needs.every((n) => have.includes(`${n.dept}:${n.what}`))) continue;
    S.filesClosed.push(f.id);
    const names = [...new Set(f.needs.map((n) => S.fileBy[`${f.id}/${n.dept}:${n.what}`] ?? who.name))], mine = names.includes(pl.name);
    const by = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]!;
    ctx.state.flags[`offices.plaque.${f.id}`] = true;
    ctx.enter(`Closed pending file ${f.ref}: ${f.title}`, by, { place: "offices" });
    ctx.notice(`PENDING FILE CLOSED. ${f.ref}, ${f.title}, open since 19${f.ref.slice(3, 5)}, was closed by ${by}. A plaque has gone up in town: ${f.plaque}`, { place: "offices", cause: by, kind: "board" });
    if (mine) pl.articles.push({ id: `ofc-pf-${ctx.state.clock.era}-${f.id}`, name: f.article, worth: paidOf(f.worth), from: "The Offices, pending files", kept: ctx.state.clock.era,
      docket: `${f.article}. Released to ${pl.name} on the closing of ${f.ref}, ${ctx.when()}. For the mantelpiece.` });
    out.push(`${f.ref} is CLOSED${names.length > 1 ? `, by ${by}` : ""}. A plaque goes up in town: ${f.plaque}${mine ? ` Released to you: ${f.article}.` : ""}`);
    if (mine && !who.you) ctx.notice(`Pending file ${f.ref} is closed, and your name is on it. Released to you for the mantelpiece: ${f.article}.`, { place: "offices", cause: by });
  }
  return out;
}
/** Two residents booked to sign for one night: `a` asked, `b` pressed SIGN; `at` is the whistle of that night. */
export interface Pair { id: string; at: number; a: string; b: string; signed?: boolean; done?: boolean }
export interface Slice {
  tender: string;
  /**
   * Tonight's visit. Cleared at the whistle. `partner`: the neighbour who signed in and works the visit beside you, and the
   * standing order you gave them (KEEP WITH ME unless changed).
   */
  night: {
    shift: number; dept: string; visit: Visit; card: string; opened: boolean; partner?: { id: string; name: string; pair?: string; order?: Order };
    /** The strongroom opened tonight is the first in this department this era: 2 punch tape and a Register line (once each). */
    first?: boolean;
    /** Where the person's card ran out: the room, and the walks from it to a lift. Set on the press the card filled. */
    overAt?: { room: number; walks: number };
    /** What showed the person out, in one line for the docket's "Another time", the first line there. */
    why?: string;
  } | null;
  /** Residents asked at the lift for a second signature, and the whistle: one press a resident a night. */
  asked?: { at: number; who: string; came: boolean }[];
  inside: boolean;
  log: string[];
  debrief: Debrief | null;
  outTray: { kind: MemoKind; from: string; shift: number }[];
  posted: { kind: MemoKind; target: string; shift: number; seen?: string }[];
  /** Departments whose strongroom you have opened this era. */
  opened: string[];
  history: { shift: number; dept: string; pay: number; charge: number; shownOut: boolean; credits?: number; tape?: number; kept?: number }[];
  /** Signature nights booked by answered slips, and the understudies who signed the gatehouse docket at a whistle. */
  pairs?: Pair[];
  signed?: { at: number; who: string }[];
  /** The last whistle the Offices settled: an answer that comes after it is kept at once, not booked into the past. */
  ran?: number;
  /** What the person's signature slips did, their side, newest last: shown on the Offices' screen. */
  sigLog?: { at: number; text: string }[];
  callers: { shift: number; who: string; text: string }[];
  best: number;
  era: number;
  /** Pending files: what each has had put in it (`dept:what`), and which are closed this era. */
  files: Record<string, string[]>;
  filesClosed: string[];
  /** Who supplied each thing on a pending file: `file/dept:what` to a name. */
  fileBy: Record<string, string>;
  /** The Minutes: who brought out each department's folio this era, and the shift the last one came in (-1 until then). */
  minutes: Record<string, string>;
  minutesAt: number;
  /** The shift each Branch last posted a memo (one frame a Branch on the board, one memo a whistle). */
  frames?: Record<string, number>;
}
export function sl(ctx: Ctx): Slice {
  return ctx.place<Slice>("offices", () => ({ tender: "fixer", night: null, inside: false, log: [], debrief: null, outTray: [], posted: [], opened: [], history: [], callers: [], best: 0, era: ctx.state.clock.era,
    files: {}, filesClosed: [], fileBy: {}, minutes: {}, minutesAt: -1, pairs: [], signed: [] }));
}
/** Create the slice and listen for the signature slip. */
export function init(ctx: Ctx): void {
  sl(ctx);
  ctx.on(EV.answer, (p) => { if (p?.kind === "signature") onSignature(ctx, p); });
}

// ---- tonight

const modOn = (ctx: Ctx, key: string) => ctx.mod(key, 0) >= 1;
const causeOf = (ctx: Ctx, key: string) => ctx.state.mods.find((m) => m.key === key)?.cause ?? "the town";
const SECOND_FROM = 3, BASEMENT_FROM = 6, BASEMENT_DRY_FROM = 3, AUDIT_WEEK = 8;
/** The basement: week 6, or week 3 if the town has put the pumps on the levels (the book's Floors table). */
export function basementOpen(ctx: Ctx): boolean { return ctx.week() >= BASEMENT_FROM || (ctx.mod(MOD.basementDry, 0) > 0 && ctx.week() >= BASEMENT_DRY_FROM); }
const turnOf = (floor: string, n: number): Dept => { const ds = ROTA.filter((d) => d.floor === floor); return ds[((n % ds.length) + ds.length) % ds.length]!; };
/** The ground-floor department open in the week of a shift: the one door that is never shut. */
export function rotaDept(ctx: Ctx, shift?: number): Dept { return turnOf("Ground floor", ctx.week(shift) - 1); }
export interface FloorState { floor: string; open: boolean; dept: Dept; why: string; cause: string; ask: { label: string; text: string } }
const listOf = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");
/**
 * How far the town has got with its Winding house, for the first floor's door. Read from the town's slice, which is the town's
 * to change: anything not shaped as expected reads as "not known here".
 */
export function windingHouse(ctx: Ctx): string {
  const t = ctx.state.places.town as { schemes?: unknown; draw?: unknown } | undefined;
  const schemes = (Array.isArray(t?.schemes) ? t!.schemes : []) as { key?: unknown; rows?: unknown; toppedOut?: unknown }[];
  const crates = (sc: { rows?: unknown }): [number, number] => {
    let placed = 0, total = 0;
    for (const r of (Array.isArray(sc.rows) ? sc.rows : []) as { slots?: unknown }[]) for (const sl2 of (Array.isArray(r?.slots) ? r.slots : []) as { by?: unknown }[]) { total += 1; if (sl2 && sl2.by !== null && sl2.by !== undefined) placed += 1; }
    return [placed, total];
  };
  const wh = schemes.find((x) => x && x.key === "windingHouse");
  if (wh) {
    const [placed, total] = crates(wh);
    return wh.toppedOut !== undefined ? "Winding house: topped out." : total ? `Winding house: ${placed} of ${total} crates.` : "Winding house: under scaffold.";
  }
  const cur = schemes.find((x) => x && x.toppedOut === undefined), inDraw = Array.isArray(t?.draw) && (t!.draw as unknown[]).includes("windingHouse");
  if (!t || !Array.isArray(t.schemes)) return "Winding house: not begun. The scheme is on the wall in town.";
  const first = cur ? (() => { const [p2, tot] = crates(cur); return tot ? ` The town is on another scheme first, ${p2} of ${tot} crates.` : " The town is on another scheme first."; })() : "";
  return inDraw ? `Winding house: 0 crates. It is in the draw for the town's next scheme.${first}` : `Winding house: 0 crates, and not yet in the draw.${first}`;
}
const RES_NAME: Record<string, string> = { saturday: "a fourth whistle on Saturdays", notice: "a longer notice before the Audit", train: "a second scarce good on the train" };
/**
 * The resolution as it stands in the Secretary's tray, read from the Audit's slice (`votes`, and `drafts` for the turns that count
 * double). Nothing here writes to it: the Audit hears `EV.strongroom` for the Secretary's Office and does the doubling itself.
 */
export function resolution(ctx: Ctx): { open: boolean; tally: { id: string; name: string; turns: number }[]; given: number; yours: string | null; doubled: boolean; drafts: number } {
  const a = ctx.state.places.audit as { votes?: unknown; drafts?: unknown } | undefined;
  const votes = (a && typeof a.votes === "object" && a.votes !== null ? a.votes : {}) as Record<string, unknown>;
  const drafts = (Array.isArray(a?.drafts) ? a!.drafts : []) as unknown[];
  const t: Record<string, number> = {};
  let given = 0;
  for (const [who, v] of Object.entries(votes)) { const id = String(v), wgt = drafts.includes(who) ? 2 : 1; t[id] = (t[id] ?? 0) + wgt; given += wgt; }
  const ids = [...new Set([...Object.keys(RES_NAME), ...Object.keys(t)])];
  return { open: ctx.week() >= AUDIT_WEEK, tally: ids.map((id) => ({ id, name: RES_NAME[id] ?? id, turns: t[id] ?? 0 })), given,
    yours: typeof votes.you === "string" ? (RES_NAME[votes.you] ?? votes.you) : null, doubled: drafts.includes("you"), drafts: drafts.length };
}
/** One line on the resolution for the Board floor's door and the Secretary's sheet. */
export function resolutionLine(ctx: Ctx): string {
  const r = resolution(ctx);
  // A resident's vote on the resolution is a say (company.md); "turn" is kept for the Offices' turn of three beats.
  const stands = r.given ? `The resolution stands at ${r.tally.map((x) => `${x.name}, ${E.num(x.turns, "say")}`).join("; ")}.` : r.open ? "No say has been given on the resolution yet." : `The town's says on the resolution are given from Monday of week ${AUDIT_WEEK}.`;
  const you = r.doubled ? (r.yours ? ` Your say is given, for ${r.yours}, and counts double.` : " You have read the drafts: your say will count double. Give it at the State of the Works.")
    : r.yours ? ` Your say is given, for ${r.yours}, and counts once.` : " Open the Secretary's strongroom and your say counts double.";
  return `${stands}${you}${r.drafts ? ` ${E.num(r.drafts, "resident")} ${r.drafts === 1 ? "has" : "have"} read the drafts.` : ""}`;
}
/** Every floor at the door: open or shut, the reason, who caused it, and the one thing the floor asks. One department a floor a week. */
export function floors(ctx: Ctx): FloorState[] {
  const S = sl(ctx), w = ctx.week(), ff = !!ctx.state.flags["offices.firstFloor"], dry = ctx.mod(MOD.basementDry, 0) > 0;
  const charter = ctx.state.notices.find((n) => /winding house/i.test(n.text))?.cause ?? "the town's subscribers";
  const mn = minutes(ctx), open = (floor: string) => floor === "Ground floor" || (floor === "First floor" ? ff : floor === "Second floor" ? w >= SECOND_FROM : basementOpen(ctx));
  const wanting = mn.want.map((d) => `${d.name}${!open(d.floor) ? " (floor shut)" : d.floor === "Basement" || [rotaDept(ctx).id, turnOf("Second floor", Math.max(0, w - SECOND_FROM)).id].includes(d.id) ? " (open this week)" : ""}`);
  const count = `Minutes: ${mn.have.length} of ${MINUTES.length} folios in${mn.want.length ? `; wanting ${listOf(wanting)}` : ""}.`;
  const byMinutes = mn.done && S.minutesAt >= 0 && ctx.week(S.minutesAt) < AUDIT_WEEK;
  const boardOpen = mn.done || w >= AUDIT_WEEK;
  const out = [
    { floor: "Ground floor", open: true, dept: rotaDept(ctx), why: "Open every night, from the first.", cause: "The Company" },
    { floor: "First floor", open: ff, dept: turnOf("First floor", w - 1), cause: ff ? charter : "nobody yet",
      why: ff ? "Open: the town built a Winding house, and its charter carries the first floor." : `Shut until the town builds a Winding house. ${windingHouse(ctx)}` },
    { floor: "Second floor", open: w >= SECOND_FROM, dept: turnOf("Second floor", Math.max(0, w - SECOND_FROM)), cause: "The Company",
      why: w >= SECOND_FROM ? `Open since week ${SECOND_FROM}.` : `Shut until week ${SECOND_FROM}.` },
    { floor: "Basement", open: basementOpen(ctx), dept: BASEMENT, cause: basementOpen(ctx) && w < BASEMENT_FROM ? causeOf(ctx, MOD.basementDry) : dry ? causeOf(ctx, MOD.basementDry) : "The Company",
      why: basementOpen(ctx) ? (w < BASEMENT_FROM ? "Open early: the town voted the pumps onto the levels and the basement is dry." : `Open since week ${BASEMENT_FROM}${dry ? ", and dry: no water stands in rooms 4 and 5" : ", and wet: the pumps are not on the levels"}.`)
        : w < BASEMENT_DRY_FROM ? `Shut until week ${BASEMENT_FROM}, or week ${BASEMENT_DRY_FROM} if the town votes the pumps onto the levels.`
        : `Shut until week ${BASEMENT_FROM}: the pumps are not on the levels. The town's vote on the pumps main would open it now.` },
    { floor: "Board floor", open: boardOpen, dept: turnOf("Board floor", 0), cause: byMinutes ? listOf([...new Set(mn.have.map((x) => x.who))]) : "The Company",
      why: boardOpen ? `${byMinutes ? `Open since ${ctx.when(S.minutesAt).split(", ").slice(1).join(", ")}: the town's Minutes are complete.` : `Open for the Audit. ${count}`} ${resolutionLine(ctx)}`
        : `Shut until the town's Minutes are complete, or the Audit in week ${AUDIT_WEEK}. ${count} A folio lies in room 5 of each department named.` },
  ];
  return out.map((f) => ({ ...f, ask: FLOOR[f.floor]!.ask }));
}
/** The ground floor's department first and the basement last. */
export function openTonight(ctx: Ctx): Dept[] {
  const fs = floors(ctx).filter((f) => f.open).map((f) => f.dept);
  return [...fs.filter((d) => !d.basement), ...fs.filter((d) => d.basement)];
}
/** What the town's deeds below and in here have done to one department (set by the State of the Works), each with its cause. */
export function knockOns(ctx: Ctx, dept: Dept): { id: "shelves" | "watchDouble" | "auditClerk" | "officeOpen"; label: string; text: string; cause: string }[] {
  const out: ReturnType<typeof knockOns> = [];
  const k = (what: string) => `offices.${what}.${dept.id}`;
  if (modOn(ctx, k("shelves"))) out.push({ id: "shelves", label: "OPEN SHELVES", text: `Two of ${possessive(dept.name.replace(/^The /, "the "), true)} files wait on the shelf by the lift.`, cause: causeOf(ctx, k("shelves")) });
  if (modOn(ctx, k("watchDouble"))) out.push({ id: "watchDouble", label: "WATCHMAN", text: "He is doubling his round here: he does not sit down in his cubby.", cause: causeOf(ctx, k("watchDouble")) });
  if (modOn(ctx, k("auditClerk"))) out.push({ id: "auditClerk", label: "AUDIT CLERK", text: `The Audit clerk has moved in: your card here is ${AUDIT_BOXES} boxes short.`, cause: causeOf(ctx, k("auditClerk")) });
  const office = dept.floor === "Second floor" ? ctx.state.mods.find((m) => m.key.startsWith("offices.officeOpen.") && m.value >= 1) : undefined;
  if (office) out.push({ id: "officeOpen", label: "HEAD'S OFFICE", text: "The far door of room 5 stands open: the back office needs no key.", cause: office.cause });
  return out;
}
export const AUDIT_BOXES = 2;
export interface Condition { on: boolean; label: string; text: string }
/** What the mains have done to the Offices tonight, and what the town's deeds have done to one department. */
export function conditions(ctx: Ctx, dept?: Dept): Condition[] {
  const fr = dept ? FLOOR[dept.floor]?.rough ?? 1 : 1;
  const lamp = ctx.mod(MOD.lamp, 0), rough = ctx.mod(MOD.machinesRough, 1), dry = ctx.mod(MOD.basementDry, 0) > 0, lost = ctx.mod(MOD.lostProperty, 0) > 0;
  return [
    ...(dept && KNOWN[dept.id] ? [{ on: true, label: KNOWN[dept.id]!.label, text: KNOWN[dept.id]!.text }] : []),
    ...(dept && FLOOR[dept.floor] ? [{ on: dept.floor !== "Ground floor", label: `${dept.floor.toUpperCase()}, ${FLOOR[dept.floor]!.ask.label}`, text: FLOOR[dept.floor]!.ask.text + (dept.basement && dry ? " The basement is dry: no water stands in rooms 4 and 5." : "") }] : []),
    ...(dept ? knockOns(ctx, dept).map((x) => ({ on: true, label: x.label, text: `${x.text} (${x.cause})` })) : []),
    { on: lamp > 0, label: "LIGHTS", text: lamp > 0 ? `The lights are on: your tender's lamp counts ${lamp} higher.` : "The lights are off: you see by the tender's lamp alone." },
    { on: rough * fr > 1, label: "MACHINES", text: rough > 1 ? `The shutters are open: a machine runs rough in ${Math.round(Math.min(0.9, E.ROUGH * rough * fr) * 100)} turns in 100 on this floor, not ${Math.round(Math.min(0.9, E.ROUGH * fr) * 100)}.`
      : fr > 1 ? `The machines on this floor are not looked after: one runs rough in ${Math.round(Math.min(0.9, E.ROUGH * fr) * 100)} turns in 100, not 33.` : "Machines keep their rounds: one runs rough in a third of turns." },
    { on: basementOpen(ctx), label: "BASEMENT", text: floors(ctx)[3]!.why + (dry ? ` (${causeOf(ctx, MOD.basementDry)})` : "") },
    { on: lost, label: "LOST PROPERTY", text: lost ? "Lost Property is full: a stamp, a punch card and one other thing wait on the shelf by the lift." : "Lost Property is empty: the shelf by the lift is bare." },
  ];
}
function nightOpts(ctx: Ctx, dept?: Dept): E.NightOpts {
  const ko = dept ? knockOns(ctx, dept).map((x) => x.id) : [], floor = dept?.floor;
  return { rough: E.ROUGH * ctx.mod(MOD.machinesRough, 1) * (dept ? FLOOR[dept.floor]?.rough ?? 1 : 1), lampBonus: Math.max(0, Math.round(ctx.mod(MOD.lamp, 0))), publicRounds: floor !== "First floor", book: false, shelf: ctx.mod(MOD.lostProperty, 0) > 0,
    ...(ko.includes("watchDouble") ? { noRest: true } : {}), ...(ko.includes("shelves") && dept ? { openShelves: dept.gen } : {}),
    ...(floor === "Second floor" ? { roundFrom: 3, noBook: true } : {}), ...(floor === "Basement" ? { lifts: [0], wet: ctx.mod(MOD.basementDry, 0) > 0 ? [] : [4, 5] } : {}),
    ...(dept?.id === "post" ? { tube: 4 } : {}), ...(dept?.id === "timekeeper" ? { clockAdds: 6 } : {}), ...(dept?.id === "personnel" ? { listen: 2 } : {}), ...(dept?.id === "accounts" ? { auditCash: true } : {}) };
}
/** The department's furniture as the floor and the town have left it, before anybody is let in. `folio`: the Minutes still want this department's. */
export function furnish(rooms: E.Room[], night: number, dept: Dept, opts: { folio?: boolean } = {}): void {
  // Each department's one thing, where it is furniture. Its own dice, so the rest of the night is thrown as it would have been.
  const own = E.mkRng(E.hash32(night, 9101));
  if (dept.id === "accounts") for (const r of rooms) for (const b of E.boxesOf(r)) for (const layer of b.layers) for (const a of layer) if (a.name === "petty cash") a.value *= CASH_X;
  if (dept.id === "drawing") for (const j of [2, 5]) {
    rooms[j]!.things.push({ t: "box", name: "plan chest", spot: 1, layers: [[E.art(own, "blueprint", j === 5 ? 1.5 : 1, dept.gen)]], searched: 0, wants: [], brute: {}, open: true, sigs: [], stamped: null, by: [], cuts: 0, wage: 0, paid: false });
  }
  if (dept.id === "registry") { const sr = E.boxesOf(rooms[6]!).find((b) => b.name === "strongroom"); if (sr) sr.brute = {}; }
  if (dept.id === "secretary") {
    // The resolutions in draft lie on top in the strongroom: paper, and worth bringing out, but it is the opening that counts.
    const sr = E.boxesOf(rooms[6]!).find((b) => b.name === "strongroom"), a = E.art(own, "document", 1.5, dept.gen);
    a.name = "the resolutions in draft";
    if (sr) sr.layers[0]!.push(a);
  }
  // The head's safe: two visitors' signatures on tonight's docket, and nothing else, open it. Its own dice, as above.
  const safe = E.mkRng(E.hash32(night, 9103));
  const reel = () => { const a = E.art(safe, "small", 1, dept.gen); a.name = "punch tape"; return a; };
  rooms[6]!.things.push({ t: "box", name: SAFE, spot: 4, layers: [[reel(), reel()]], searched: 0, wants: ["two"], pair: true, brute: {}, open: false, sigs: [], stamped: null, by: [], cuts: 0,
    wage: Math.trunc(safe.randint(100, 140) * E.WAGE), paid: false });
  if (opts.folio) {
    const i = MINUTES.indexOf(dept.id), bx = E.boxesOf(rooms[5]!).find((b) => b.name === "desks") ?? E.boxesOf(rooms[5]!).find((b) => b.open);
    const a = E.art(own, "document", 1, dept.gen);
    a.name = `${FOLIO} ${i + 1} of ${MINUTES.length}`;
    if (bx) bx.layers[0]!.push(a);
  }
  for (const r of rooms) r.listed = Math.round(E.boxesOf(r).reduce((n, b) => n + b.layers.reduce((m, l) => m + l.reduce((k, a) => k + a.value, 0), 0), 0) / 50) * 50;
}
/** The night's options for a department with no town about it: for the check and the pay table. */
export function bareOpts(dept: Dept, dry = false): E.NightOpts {
  const floor = dept.floor;
  return { rough: E.ROUGH * (FLOOR[floor]?.rough ?? 1), publicRounds: floor !== "First floor", book: true,
    ...(floor === "Second floor" ? { roundFrom: 3, noBook: true } : {}), ...(floor === "Basement" ? { lifts: [0], wet: dry ? [] : [4, 5] } : {}),
    ...(dept.id === "post" ? { tube: 4 } : {}), ...(dept.id === "timekeeper" ? { clockAdds: 6 } : {}), ...(dept.id === "personnel" ? { listen: 2 } : {}), ...(dept.id === "accounts" ? { auditCash: true } : {}) };
}
/** The boxes a card has on this department's floor. */
export function cardOf(dept: Dept): number { return E.CARD - (FLOOR[dept.floor]?.short ?? 0); }
/** A department's rooms and its night, as the town's deeds have left them. */
function newNight(ctx: Ctx, dept: Dept, party: Person[]): Visit {
  const [layout, night] = seeds(ctx, dept);
  const rooms = E.genDepartment(layout, night, dept.gen);
  if (knockOns(ctx, dept).some((x) => x.id === "officeOpen")) rooms[5]!.door = null;
  furnish(rooms, night, dept, { folio: MINUTES.includes(dept.id) && !sl(ctx).minutes[dept.id] });
  const s = E.newVisit(night, rooms, party, nightOpts(ctx, dept));
  shelfStamp(s, night, dept);
  return s;
}
/** Lost Property: Enquiries keeps a stamp on the shelf by the lift every night. */
export function shelfStamp(s: Visit, night: number, dept: Dept): void {
  if (dept.id !== "enquiries") return;
  const shelf = s.rooms[0]!.shelf ?? (s.rooms[0]!.shelf = []);
  if (!shelf.some((a) => a.name === "stamp") && shelf.length < E.SHELF) shelf.push(E.art(E.mkRng(E.hash32(night, 9102)), "stamp"));
}
function seeds(ctx: Ctx, dept: Dept): [number, number] {
  const c = ctx.state.clock, di = [...ROTA, BASEMENT].indexOf(dept);
  return [E.hash32(ctx.state.seed, c.era * 100 + di), E.hash32(ctx.state.seed, c.era * 100000 + c.shift * 16 + di)];
}
/** A department as it stands tonight, with nobody in it: for the briefing sheet. Not stored. */
export function preview(ctx: Ctx, dept: Dept): Visit {
  const S = sl(ctx);
  if (S.night && S.night.shift === ctx.state.clock.shift && S.night.dept === dept.id) return S.night.visit;
  return newNight(ctx, dept, []);
}
export function me(ctx: Ctx): Person | null {
  const S = sl(ctx);
  if (!S.inside || !S.night) return null;
  return S.night.visit.people.find((p) => p.you && p.out === null) ?? null;
}
function say(ctx: Ctx, lines: string[]): void {
  const S = sl(ctx);
  S.log.push(...lines);
  if (S.log.length > 60) S.log.splice(0, S.log.length - 60);
  pressLines?.push(...lines);
}
/**
 * The lines said during one press of the person's, the partner's included, so that what showed the person out can be read
 * back off them. Begun by press() and ended by noteOut(), within the one call: never stored, so nothing hangs on it.
 */
let pressLines: string[] | null = null;
interface Pre { divert: number | null }
function press(ctx: Ctx): Pre {
  pressLines = [];
  return { divert: sl(ctx).night?.visit.divert ?? null };
}
/** After a press: where the card ran out, if it did, and what showed the person out, if anything did. */
function noteOut(ctx: Ctx, pre: Pre | null): void {
  const n = sl(ctx).night, lines = pressLines ?? [];
  pressLines = null;
  if (!n) return;
  const s = n.visit, p = s.people.find((q) => q.you);
  if (!p) return;
  if (p.over && !n.overAt) n.overAt = { room: p.room, walks: E.walksOut(s, p.room) };
  if (p.out === "shown out" && !n.why) n.why = whyOut(s, p, n.overAt, lines, pre?.divert ?? null);
}
/**
 * What showed the person out and how it could have been seen coming, in one line for the docket: the torch (on which beat, at
 * which spot, and what would have shown it), a full card (where it ran out and how far that was from a lift), or a noise that
 * brought the watchman or turned his torch. `lines` are the press's lines; `divert` is the room he was making for to listen
 * when the press began. The whistle is said by whistle() itself.
 */
/** "2 walks from a lift", "on a lift landing", or "with no open way to a lift". */
const fromLift = (w: number): string => (w >= 99 ? "with no open way to a lift" : w === 0 ? "on a lift landing" : `${E.num(w, "walk")} from a lift`);
export function whyOut(s: Visit, p: Person, overAt: { room: number; walks: number } | undefined, lines: string[], divert: number | null): string {
  const room = s.rooms[p.room]!, here = `room ${p.room}, the ${room.name}`;
  if (p.over) {
    const at = overAt ?? { room: p.room, walks: E.walksOut(s, p.room) };
    const found = at.room === p.room ? "and the watchman came for you there" : `and the watchman came for you and found you in room ${p.room}`;
    return `Your card ran out in room ${at.room}, ${fromLift(at.walks)}, ${found}. On a full card he leaves his round and comes a room a tick. The card shows the walks to a lift beside the boxes left: start back while the boxes still cover the walk.`;
  }
  const covers = room.cover.map((c) => c.name), theCover = covers.length ? `the ${covers.join(" or the ")}` : "";
  const i = lines.findIndex((l) => /torch found you at /.test(l));
  const m = i >= 0 ? lines[i]!.match(/torch found you at (the .+?)(?:, getting into the (.+?))?\. You are shown out/) : null;
  let beat = 0;
  for (let k = i; k >= 0; k--) { const b = lines[k]!.match(/^Beat (\d)\./); if (b) { beat = Number(b[1]); break; } }
  const spot = m?.[1] ?? "your spot", at = beat ? `at ${spot} on beat ${beat}` : `at ${spot}`;
  const earlier = i >= 0 ? lines.slice(0, i) : lines;
  if (earlier.some((l) => /knocked you flat/.test(l))) return `A machine knocked you flat in ${here}, and the noise turned the watchman's torch onto you: it found you ${at}. A machine's round is on the briefing sheet or on its record in the room: keep off its spot, or have the tender shield you or hold it.`;
  const hide = theCover ? `wait in ${theCover} until he has gone` : "walk on before he comes, since this room has no cover";
  if (earlier.some((l) => /^LOUD/.test(l))) return `A noise in ${here} turned the watchman's torch to where it was made, and it found you ${at}. With him in the room, make no noise: ${hide}.`;
  if (divert === p.room) return `A noise made in ${here} brought the watchman to listen there, and his torch found you ${at}. A noise holds him in its room for a tick or more: walk on before he comes${theCover ? `, or be in ${theCover} when he does` : ""}.`;
  const shown = s.noBook ? `The relief watchman keeps no book, so his torch is never shown: with him in the room only cover is safe${theCover ? `, and here that is ${theCover}` : ", and this room has none"}.`
    : s.book ? `His book showed the torch on that spot${beat ? ` for beat ${beat}` : ""} before you planned. ${theCover ? `A beat in ${theCover} would have kept you in.` : "This room has no cover: a beat on another spot would have kept you in."}`
    : `His book hangs on each landing. Looked at, it shows where his torch falls before you plan. ${theCover ? `Unread, only cover is safe with him in the room, and here that is ${theCover}.` : "Unread, nowhere in this room was safe with him in it, since it has no cover."}`;
  if (m?.[2]) return `The watchman's torch found you ${at} in ${here}, getting into the ${m[2]}: it was on that spot as you got in. ${shown}`;
  return `The watchman's torch found you ${at} in ${here}. ${shown}`;
}

// ---- a visit

export function clockIn(ctx: Ctx, deptId: string): Done {
  const S = sl(ctx), dept = deptById(deptId);
  if (S.inside) return { ok: false, text: ["You are clocked in already."] };
  if (!openTonight(ctx).some((d) => d.id === dept.id)) return { ok: false, text: [`${dept.name} is not open this week.`] };
  const free = nextBoxFree(ctx, "you");
  if (!free.ok) return { ok: false, text: [free.why] };
  if (!ctx.spendCharge(E.CH_IN, "Offices: clocking in")) return { ok: false, text: [`Clocking in takes ${E.CH_IN} charge.`] };
  const box = visitBox(ctx);
  takeBox(ctx, "you", dept);
  const opts = nightOpts(ctx, dept), you = E.newPerson("you", S.tender, true, opts.lampBonus);
  const audit = knockOns(ctx, dept).some((x) => x.id === "auditClerk");
  you.boxes = cardOf(dept);
  if (audit) you.boxes = Math.max(4, you.boxes - AUDIT_BOXES);
  // One visit a box: every visit is a fresh night in the rooms, and the box it took is spent.
  S.night = { shift: ctx.state.clock.shift, dept: dept.id, visit: newNight(ctx, dept, [you]), card: "", opened: false };
  // Two signatures: the neighbour booked with you for this whistle's night, if they came and signed the gatehouse docket.
  const mate = partnerOf(ctx, "you"), mateName = mate ? ctx.resident(mate)?.name ?? mate : "";
  const signedTonight = !!mate && signedIn(ctx, mate);
  const mateTender = mate ? tenderFor(ctx, mate) : "";
  if (mate && signedTonight) {
    // A neighbour who signed in acts with the person within the shift it looked in at. (The one place an understudy acts
    // between whistles: it comes in on its own signature, at the person's press, and works the visit beside them by rule.)
    const q = E.newPerson(mateName, mateTender, false, opts.lampBonus);
    q.boxes = you.boxes;
    E.join(S.night.visit, q);
    S.night.partner = { id: mate, name: mateName, pair: pairOf(ctx, "you")?.id, order: "with" };
  }
  S.inside = true; S.debrief = null;
  S.log = [`${ctx.when()}. Clocked in at ${dept.name}, ${dept.floor.toLowerCase()}, with the ${S.tender}, on ${box}. Card of ${you.boxes} boxes issued${audit ? ", by the Audit clerk" : ""}.`,
    ...(free.displaces ? [`Your posting for that box (${free.displaces}) is struck off the day sheet: the machine comes in with you.`] : []),
    ...(signedTonight ? [`${mateName} signed the gatehouse docket at the whistle and comes in with you, with the ${mateTender} and a card of ${you.boxes} boxes. ${mateName} works the visit beside you on your standing order, KEEP WITH ME until you change it. A seal that asks for two opens when you have both signed it, the ${SAFE} in the back office opens to the two of you, and each of you takes home what you carry.`]
      : mate ? [`${mateName} was booked to sign with you at the ${hourOf(ctx.now())} whistle and did not come in. The docket has your name alone.`] : []),
    opts.publicRounds ? "The watchman's book hangs by the lift, and this shift's rounds are on the briefing sheet." : "The watchman's book hangs by the lift. No machine's round is posted on this floor: read its record in the room.",
    `${dept.floor}, ${FLOOR[dept.floor]!.ask.label}. ${FLOOR[dept.floor]!.ask.text}`];
  return { ok: true, text: S.log };
}
/** Notes the strongroom the moment its seal gives, by whatever means. */
function watchStrongroom(ctx: Ctx): void {
  const S = sl(ctx), n = S.night;
  if (!n || n.opened || !E.strongroomOf(n.visit).open) return;
  n.opened = true;
  const dept = deptById(n.dept);
  ctx.emit(EV.strongroom, { who: "you", dept: dept.id });
  ctx.count(DEED.strongroom(dept.id), "you");
  ctx.emit(EV.wantMet, { who: "you", id: strongroomWant(dept) });
  // A strongroom opened is 2 punch tape and a line in the Register, once for each department in an era (offices.md, What a
  // visit pays). The tape is paid with the visit in settle(); this is the one place that decides it is owed.
  if (S.opened.includes(dept.id)) return;
  S.opened.push(dept.id);
  n.first = true;
  // A seal that bore a neighbour's signature was opened by the two of them, and the Register says so.
  const mate = n.partner && E.namesOn(n.visit, 6, E.strongroomOf(n.visit)).includes(n.partner.name) ? n.partner.name : null;
  ctx.enter(`Opened the strongroom in ${dept.name}`, mate ? `${ctx.state.player.name} and ${mate}` : ctx.state.player.name, { place: "offices" });
}
/** Punch tape for a strongroom opened, the first in its department this era. */
export const STRONGROOM_TAPE = 2;
/** Bring the place up to date with a visit played on the model directly (the scripted visitor in the check). */
export function sync(ctx: Ctx): void {
  const S = sl(ctx);
  if (!S.inside || !S.night) return;
  watchStrongroom(ctx);
  if (S.night.visit.people.some((q) => q.you && q.out !== null)) settle(ctx);
}
function after(ctx: Ctx, boxesBefore: number, kind: "T" | "W", walkedWith = false, pre: Pre | null = null): void {
  const S = sl(ctx), n = S.night!, p = n.visit.people.find((q) => q.you)!;
  if (boxesBefore > 0 && p.boxes < boxesBefore) n.card += kind;
  watchStrongroom(ctx);
  mateMoves(ctx, walkedWith);
  watchStrongroom(ctx);
  noteOut(ctx, pre);
  if (p.out !== null) settle(ctx);
}

// ---- the partner: a neighbour who signed in and works the visit beside you

/** The habit a neighbour has, and the tender pattern they bring to the Offices. */
const HABIT_TENDER: Record<string, string> = { clerk: "fixer", hauler: "porter", keeper: "shover", builder: "porter", delver: "sneak", punter: "lantern" };
export function tenderFor(ctx: Ctx, id: string): string { return HABIT_TENDER[ctx.resident(id)?.habit ?? ""] ?? "trolley"; }
/** The partner in tonight's visit, as a Person of the model, or null. */
export function mateOf(ctx: Ctx): Person | null {
  const n = sl(ctx).night;
  if (!n?.partner) return null;
  return n.visit.people.find((q) => !q.you && q.name === n.partner!.name) ?? null;
}
export function orderOf(ctx: Ctx): Order { return sl(ctx).night?.partner?.order ?? "with"; }
export const ORDER_LABEL: Record<Order, string> = { with: "KEEP WITH ME", work: "WORK THE ROOM", watch: "KEEP WATCH", wait: "WAIT HERE", home: "GO HOME" };
export const ORDER_TEXT: Record<Order, string> = {
  with: "works the room you are in, and walks where you walk",
  work: "works the room, and stays to work it when you walk on; then comes after you",
  watch: "hides every beat and calls the watchman's torch for you; walks where you walk",
  wait: "stays on this landing",
  home: "walks to the nearest lift and leaves with what they carry",
};
/** Why an order cannot be given now, or "". */
export function orderRefused(ctx: Ctx, o: Order): string {
  const q = mateOf(ctx), p = me(ctx), n = sl(ctx).night;
  if (!n || !p) return "You are not clocked in.";
  if (!q) return "There is nobody signed in with you.";
  if (q.out !== null) return `${q.name} has left the building.`;
  if (!Pol.ORDERS.includes(o)) return "There is no such order on the card.";
  if (o === "wait" && n.visit.rooms[q.room]!.kind !== "landing") {
    const landings = n.visit.rooms.map((r, j) => (r.kind === "landing" ? j : -1)).filter((j) => j >= 0);
    return `${q.name} is in room ${q.room}, the ${n.visit.rooms[q.room]!.name}, not on a landing. WAIT HERE is given on a landing: room ${landings.join(" or room ")}.`;
  }
  return "";
}
/** One press, no charge: the partner's standing order. A refusal says why, in a line the screen can print. */
export function setOrder(ctx: Ctx, o: Order): Done {
  const n = sl(ctx).night, why = orderRefused(ctx, o);
  if (why || !n?.partner) return { ok: false, text: [why || "There is nobody signed in with you."] };
  if (n.partner.order === o) return { ok: true, text: [`${n.partner.name} is on ${ORDER_LABEL[o]} already.`] };
  n.partner.order = o;
  const line = `You told ${n.partner.name}: ${ORDER_LABEL[o]}. ${n.partner.name} ${ORDER_TEXT[o]}.`;
  say(ctx, [line]);
  return { ok: true, text: [line] };
}
/** The partner's three beats for the turn you have planned: what Play would resolve beside yours. Null if they are not in it. */
export function matePlan(ctx: Ctx, plan: Plan): Plan | null {
  const n = sl(ctx).night, p = me(ctx), q = mateOf(ctx);
  if (!n || !p || !q) return null;
  return Pol.partnerPlan(n.visit, q, p, plan, orderOf(ctx));
}
/** Is the partner calling the torch for you (KEEP WATCH, in your room)? */
export function torchCalled(ctx: Ctx): boolean { const p = me(ctx); return !!p && Pol.torchCalled(orderOf(ctx), mateOf(ctx), p); }
/** After each press of yours: the partner's own moves, or, once you are out, its walk home. */
function mateMoves(ctx: Ctx, walkedWith = false): void {
  const n = sl(ctx).night, q = mateOf(ctx);
  if (!n?.partner || !q || q.out !== null) return;
  const you = n.visit.people.find((x) => x.you)!;
  if (you.out !== null) { say(ctx, Pol.sendHome(n.visit, you, q)); return; }
  const was = n.partner.order ?? "with", from = q.room, short = q.boxes - 1 <= E.walksOut(n.visit, q.room) + 1;
  const r = Pol.mateUpkeep(n.visit, you, q, was, walkedWith);
  n.partner.order = r.order;
  say(ctx, r.lines);
  // An order changed by rule, not by a press of yours, is said in the night book in so many words.
  if (r.order !== was) say(ctx, [orderChanged(q.name, was, r.order, from, short)]);
}
/** The line for an order the partner changed by rule: from what, to what, and the rule. `short`: the card could not pay for a turn and the walk out. */
export function orderChanged(name: string, was: Order, now: Order, room: number, short = false): string {
  const why = now === "home" ? `${name}'s card has only the walk to a lift left in it, and one box more.`
    : was === "work" && now === "with" ? (short ? `${name}'s card has not the boxes to work room ${room} and still walk out.` : `${name} found nothing more in room ${room} worth a box.`)
    : `${name} changed it by rule.`;
  return `ORDER CHANGED: ${name} is on ${ORDER_LABEL[now]} now, not ${ORDER_LABEL[was]}. ${why}`;
}

// ---- asking on the spot, at the lift

/**
 * The neighbours in the lift hall this evening: those who looked in at this whistle, whose lamp is lit and whose next box is
 * free, and who have not been asked tonight. Empty once you are inside, or with a second signature already standing.
 */
export function liftHall(ctx: Ctx): { id: string; name: string; crewMate: boolean; habit: string }[] {
  const S = sl(ctx), now = ctx.now(), pl = ctx.state.player;
  if (S.inside || (pairOf(ctx, "you") && signedIn(ctx, partnerOf(ctx, "you") ?? ""))) return [];
  if (!nextBoxFree(ctx, "you").ok) return [];
  const asked = new Set((S.asked ?? []).filter((x) => x.at === now).map((x) => x.who));
  return ctx.state.residents.filter((r) => !r.isPlayer && r.id !== "you" && !asked.has(r.id) && ctx.present(r.id) && ctx.lampLit(r.id) && nextBoxFree(ctx, r.id).ok && !signedIn(ctx, r.id))
    .map((r) => ({ id: r.id, name: r.name, crewMate: r.crewId === pl.crewId, habit: r.habit }));
}
/**
 * Ask one neighbour in the lift hall for a second signature, with one press. A crew-mate comes. Anyone else comes or not by
 * one die, at the chance a signature slip is answered (5 in 10), leaned by their regard for you. The press is spent on that
 * neighbour for the night either way. One who comes is booked as an answered slip books them, and signs at once: their box.
 */
/** Why this neighbour cannot be asked in the lift hall now, or "": the same tests as liftHall(), each with its reason. */
export function askRefused(ctx: Ctx, id: string): string {
  const S = sl(ctx), now = ctx.now(), r = ctx.resident(id);
  if (!r || r.isPlayer || id === "you") return "There is no such neighbour in the town.";
  if (S.inside) return "You are clocked in. The lift hall is asked before clocking in.";
  const mate = partnerOf(ctx, "you");
  if (pairOf(ctx, "you") && mate && signedIn(ctx, mate)) return `${nameOf(ctx, mate)} has signed the gatehouse docket with you already. One second signature a visit.`;
  const mine = nextBoxFree(ctx, "you");
  if (!mine.ok) return mine.why;
  if ((S.asked ?? []).some((x) => x.at === now && x.who === id)) return `You have asked ${r.name} at this whistle already. One ask a neighbour a whistle.`;
  if (signedIn(ctx, id)) return `${r.name} has signed the gatehouse docket at this whistle already.`;
  if (!ctx.present(id)) return `${r.name} has not looked in at this whistle, and is not in the lift hall.`;
  if (!ctx.lampLit(id)) return `${r.name}'s lamp is not lit. Only a neighbour whose lamp is lit can be asked.`;
  const theirs = nextBoxFree(ctx, id);
  if (!theirs.ok) return theirs.why;
  return "";
}
export function askNow(ctx: Ctx, id: string): Done {
  const S = sl(ctx), now = ctx.now(), r = ctx.resident(id);
  const refused = askRefused(ctx, id);
  if (!r || refused || !liftHall(ctx).some((x) => x.id === id)) return { ok: false, text: [refused || "That neighbour is not in the lift hall to be asked."] };
  const crewMate = r.crewId === ctx.state.player.crewId;
  const came = crewMate || ctx.rng(`offices.ask.${id}`)() < ctx.lean(0.5, id, "you");
  (S.asked ??= []).push({ at: now, who: id, came });
  S.asked = S.asked.filter((x) => x.at >= now - 3);
  if (!came) {
    say(ctx, [`You asked ${r.name} in the lift hall for a second signature. ${r.name} said not tonight.`]);
    return { ok: true, text: [`${r.name} said not tonight.`] };
  }
  const pr: Pair = { id: `ask:${id}:${now}`, at: now, a: "you", b: id };
  S.pairs = (S.pairs ?? []).filter((x) => !(x.at === now && (x.a === "you" || x.b === "you")));
  S.pairs.push(pr);
  (S.signed ??= []).push({ at: now, who: id });
  signFor(ctx, pr, id);
  return { ok: true, text: [`${r.name} signed the docket and comes in with you tonight.`] };
}
/**
 * The last press that played a turn or walked a room, for the screen's play-through: the visit as it stood before (a copy),
 * the trace the rules filled, and the night book's lines. Module memory only, never saved; null until a press.
 */
export interface LastPlay { kind: "turn" | "walk"; shift: number; seq: number; before: Visit; trace: E.Trace; lines: string[]; you: string; mate: string | null }
export let lastPlay: LastPlay | null = null;
let playSeq = 0;
export function clearLastPlay(): void { lastPlay = null; }
export function playTurn(ctx: Ctx, plan: Plan): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit, plans: Record<string, Plan> = { [p.name]: { me: plan.me.map((a) => [a[0], a[1]] as E.Act), bot: plan.bot ? ([...plan.bot] as E.BotAct) : null } };
  const errs = E.checkPlans(s, plans);
  if (errs.length) return { ok: false, text: errs };
  // The partner in the room plays the same turn, as the best answer to yours. Both plans are resolved together.
  const mp = matePlan(ctx, plans[p.name]!), mq = mateOf(ctx);
  if (mp && mq && !E.checkPlans(s, { [mq.name]: mp }).length) plans[mq.name] = mp;
  const cost = E.turnCharge(s, p, plans[p.name]!);
  if (ctx.state.player.charge < cost) return { ok: false, text: [`A further turn in this room takes ${cost} charge, and you have none.`] };
  const boxes = p.boxes, turn = p.turns + 1, where = s.rooms[p.room]!.name;
  const before = JSON.parse(JSON.stringify(s)) as Visit, trace = E.newTrace();
  const pre = press(ctx);
  const out = E.resolve(s, plans, trace);
  if (p.boxes === boxes) { pressLines = null; return { ok: false, text: out }; }
  ctx.spendCharge(cost, "Offices: a further turn");
  say(ctx, [`TURN ${turn}, ${where}.`, ...out]);
  lastPlay = { kind: "turn", shift: S.night.shift, seq: ++playSeq, before, trace, lines: [`TURN ${turn}, ${where}.`, ...out], you: p.name, mate: mq && plans[mq.name] ? mq.name : null };
  after(ctx, boxes, "T", false, pre);
  return { ok: true, text: out };
}
export function walk(ctx: Ctx, to: number | "back", useKey = false): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit, j = to === "back" ? s.rooms[p.room]!.back : to;
  const cost = j === null ? 0 : E.walkCharge(p, j);
  if (ctx.state.player.charge < cost) return { ok: false, text: [`A room you have not been in takes ${cost} charge.`] };
  const boxes = p.boxes, mq = mateOf(ctx);
  // KEEP WITH ME and KEEP WATCH walk where you walk, on the same tick. The partner's room charge is its own tally, never yours.
  const both = !!mq && Pol.follows(orderOf(ctx), mq, p, s, to);
  const pre = press(ctx);
  const before = JSON.parse(JSON.stringify(s)) as Visit, trace = E.newTrace();
  const d = E.go(s, both ? [p.name, mq!.name] : [p.name], to, useKey, trace);
  if (!d.ok) { pressLines = null; return d; }
  ctx.spendCharge(cost, "Offices: a new room");
  say(ctx, d.text);
  lastPlay = { kind: "walk", shift: S.night!.shift, seq: ++playSeq, before, trace, lines: d.text, you: p.name, mate: both ? mq!.name : null };
  after(ctx, boxes, "W", both, pre);
  return d;
}
export type FreeAct = "stow" | "load" | "drop" | "tube" | "tubeBest" | "clock" | "offShelf" | "leave";
export function free(ctx: Ctx, what: FreeAct, id?: string): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit, pre = press(ctx);
  let d: Done;
  if (what === "stow") d = E.stow(s, p);
  else if (what === "load") d = E.load(s, p, id!);
  else if (what === "drop") d = E.drop(s, p, id!);
  else if (what === "tube") d = E.tube(s, p, [id!]);
  else if (what === "tubeBest") {
    const best = E.carried(p).filter((a) => a.tube && a.hands === 1).sort((x, y) => y.value - x.value).slice(0, E.tubeOf(s) - (p.tubed[String(p.room)] ?? 0));
    d = best.length ? E.tube(s, p, best.map((a) => `#${a.id}`)) : { ok: false, text: ["Nothing you carry will go up this tube."] };
  } else if (what === "clock") d = E.punchClock(s, p);
  else if (what === "offShelf") d = E.offShelf(s, p, id!);
  else d = E.leave(s, p);
  if (d.ok) say(ctx, d.text);
  noteOut(ctx, pre);
  if (d.ok && p.out !== null) settle(ctx);
  return d;
}
/** Free, on a landing: look at the watchman's book. Said in the night book. */
export function readBook(ctx: Ctx): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const d = E.board(S.night.visit, p);
  if (d.ok) say(ctx, d.text);
  return d;
}
/** Free: hand a thing (by "#id") to the partner (`give`) or take it from them, in the same room. Said in the night book. */
export function handOver(ctx: Ctx, give: boolean, id: string): Done {
  const S = sl(ctx), p = me(ctx), q = mateOf(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  if (!q) return { ok: false, text: ["There is nobody signed in with you."] };
  const from = give ? p : q, a = [...from.hands, ...from.pockets].find((x) => `#${x.id}` === id);
  const d = E.handOver(S.night.visit, from, give ? q : p, id);
  if (d.ok) say(ctx, [give ? `You gave ${q.name} the ${a?.name ?? "thing"}.` : `You took the ${a?.name ?? "thing"} from ${q.name}.`]);
  return d;
}

const keeper = (a: E.Art) => a.hands === 2 || E.kindOf(a) === "furniture";

/** What this visitor left on a floor: found with no room or knocked out of a hand (`left`), or put down to make room (`putBy`). */
export function leftBehind(s: Visit, p: Person): { a: E.Art; room: number; how: "no room" | "put down" }[] {
  return s.rooms.flatMap((r, j) => r.floor.filter((a) => a.left === p.name || a.putBy === p.name).map((a) => ({ a, room: j, how: a.left === p.name ? "no room" as const : "put down" as const })))
    .sort((x, y) => y.a.value - x.a.value);
}
/** One line for the docket naming what was left on a floor and the step that would have kept it, or null. */
function leftLine(s: Visit, p: Person): string | null {
  const xs = leftBehind(s, p).filter((x) => x.a.value > 0 || x.a.name === "stamp");
  if (!xs.length) return null;
  const prize = xs.find((x) => x.a.hands === 2);
  if (prize) return `The ${prize.a.name}, the prize, was left on the floor of room ${prize.room}: it takes both hands, and ${prize.how === "no room" ? "yours were not empty when it was found" : "it was put down"}. Empty both hands before the turn that searches the strongroom: stow on the tender, send paper up the tube on the second landing, or put down the least you carry.`;
  const noRoom = xs.some((x) => x.how === "no room"), ys = noRoom ? xs.filter((x) => x.how === "no room") : xs;
  const named = ys.slice(0, 3).map((x) => `the ${x.a.name} (${E.cr(x.a.value)}, room ${x.room})`);
  const more = ys.length > 3 ? ` and ${E.num(ys.length - 3, "thing")} more` : "";
  return noRoom
    ? `Left on the floor: ${listOf(named)}${more}, found with no hand or place on the tender free. Stow your hands on the tender before a search, and send paper up the tube from a landing on the way in.`
    : `Put down to make room, and left in the building: ${listOf(named)}${more}. What goes up the tube from the second landing on the way in never has to be put down.`;
}
/** Three lines for the docket on what to do differently, taken from what happened, the dearest mistake first. */
export function advise3(s: Visit, p: Person, dept: Dept, why?: string): string[] {
  const out: string[] = [], shown = p.out === "shown out";
  // Shown out: the first line says what did it, and how it could have been seen coming.
  if (shown && why) out.push(why);
  const lost = p.fell.reduce((n, a) => n + a.value, 0) + (shown ? [...p.pockets, ...p.tender.load].reduce((n, a) => n + a.value, 0) : 0);
  const tubed = Object.values(p.tubed).reduce((n, x) => n + x, 0);
  if (shown && lost > 0) out.push(`You were shown out with ${E.cr(lost)} in hand and on the tender, and ${tubed ? `only ${E.num(tubed, "article")} had` : "nothing had"} gone up a tube. A tube takes ${E.tubeOf(s)} from each landing, and what goes up is yours whatever happens after.`);
  // What was found and left on a floor, for want of room or knocked out of a hand, and what was put down: named, with the step that would have kept it.
  const floorLine = leftLine(s, p), lostFound = leftBehind(s, p).some((x) => x.how === "no room" || x.a.hands === 2);
  if (floorLine && lostFound) out.push(floorLine);
  const sr0 = E.strongroomOf(s), prize0 = E.prizeIn(s);
  if (p.entered.includes(6) && sr0.open && prize0) out.push(`The strongroom stood open and the prize, the ${prize0.name}, stayed in it. It takes both hands: empty them before the turn that searches it, onto the tender, up the tube on the second landing on the way in, or by putting down the least you carry.`);
  if (p.over && !shown) out.push(`Your card filled ${p.overWalks ? "before you reached a lift" : "as you reached the lift"}, and you got out ahead of the watchman. Count the walks to a lift before the last turn: the time card shows them.`);
  if (!p.entered.includes(6)) out.push(`You did not reach the back office, room 6, where about half of what ${dept.name} holds is kept. Straight in and out is ${E.walksOut(s, 6) + 6} walks.`);
  if (p.entered.includes(3) && !p.clocked.length) out.push(`You passed the second landing and did not punch its clock: ${E.clockAddsOf(s)} boxes not drawn. It costs no turn.`);
  // The head's safe is not a mistake of a lone visit: it waits for two signatures, and the briefing says so.
  for (const j of p.entered) for (const b of E.boxesOf(s.rooms[j]!).filter((x) => !x.pair)) {
    const m = E.missing(s, j, b), mate = b.sigs.find((n) => n !== p.name && n !== "a counter-stamp" && s.people.some((q) => q.name === n && !q.you));
    if (!b.open && m.length === 1 && mate && !b.sigs.includes(p.name) && /signatures/.test(m[0]!)) { out.push(`The ${b.name} in room ${j} had ${mate}'s signature and wanted only yours, which costs nothing but a beat.` + (b.wage ? ` Its wage packet of ${E.cr(b.wage)}, shared with ${mate}, stayed inside.` : "")); continue; }
    if (!b.open && m.length === 1 && (b.by.length || b.stamped || j === 6)) out.push(`The seal on the ${b.name} in room ${j} was left one short: it still wanted ${m[0]}.` + (b.wage ? ` Its wage packet of ${E.cr(b.wage)} stayed inside.` : "") + " The store off room 2 keeps stamps.");
  }
  if ((p.knocks ?? 0) > 0) out.push(`A machine knocked you flat ${p.knocks === 1 ? "once" : `${p.knocks} times`}. Each knock cost a beat, dropped what you held and turned the watchman. ` +
    (dept.floor === "First floor" ? "Nothing is posted on this floor: read a machine's record in the room before working near it, which takes a beat, or bring a tender with a lamp of 3." : "The rounds are posted: keep off the marked spot, or have the tender hold the machine."));
  if (!shown && p.boxes >= 3) {
    const left = E.pending(s).filter((l) => !l.endsWith("nothing left"))[0];
    out.push(`You left with ${p.boxes} boxes unused, each one a turn.` + (left ? ` Still there: ${left}.` : ""));
  }
  if (!shown && !tubed && E.carried(p).some((a) => a.tube && a.hands === 1)) out.push("The tube was not used. Nothing was lost by it this time, because you walked out; paper sent up from the second landing would also have left your hands free for the back office.");
  // Then what stayed sealed in rooms walked through, the back office first.
  for (const j of [...p.entered].sort((a, b) => b - a)) for (const b of E.boxesOf(s.rooms[j]!).filter((x) => !x.pair)) {
    const m = E.missing(s, j, b);
    if (b.open || (m.length === 1 && (b.by.length || b.stamped || j === 6))) continue;
    const prize = j === 6 ? E.prizeIn(s) : null;
    out.push(`The ${b.name} in room ${j} stayed sealed, wanting ${m.join(", ")}.` + (b.wage ? ` Its wage packet is ${E.cr(b.wage)}.` : "") + (prize ? ` The prize behind it, the ${prize.name}, would have gone on your mantelpiece at ${E.cr(prize.value)}.` : ""));
  }
  if (floorLine && !lostFound) out.push(floorLine);
  if (!out.length) out.push("Nothing to mark against this visit.");
  return out.slice(0, 3);
}

/** The visit is over: value what came out, pay it, and write the docket. */
export function settle(ctx: Ctx): void {
  const S = sl(ctx), n = S.night;
  if (!n) return;
  // The partner is sent home the moment you are out, before anything is settled.
  mateMoves(ctx);
  const s = n.visit, p = s.people.find((q) => q.you)!, dept = deptById(n.dept), pl = ctx.state.player;
  const shownOut = p.out === "shown out";
  const items: DebriefItem[] = [], memos: MemoKind[] = [], register: string[] = [];
  // The Company pays a tenth of the directory's valuation, item by item, and each wage packet as it was drawn, at a tenth.
  const wages = p.drawn;
  let credits = wages, tape = 0;
  const each = (a: E.Art, via: "tube" | "carried") => {
    if (a.name === "door key") return;
    const value = paidOf(a.value);
    if (a.memo && a.stamped) { S.outTray.push({ kind: a.memo, from: dept.name, shift: ctx.state.clock.shift }); memos.push(a.memo); items.push({ name: `${a.name}, stamped`, value, via, fate: "out-tray" }); return; }
    if (a.name === "punch tape") tape += 1;
    if (keeper(a)) {
      // Furniture and the prize are articles: they go on the mantelpiece, in the kept column, and the hatch does not buy them (visit.md, three columns).
      const art: Article = { id: `ofc-${ctx.state.clock.era}-${ctx.state.clock.shift}-${a.id}`, name: a.name, worth: value, from: `The Offices, ${dept.name}`, kept: ctx.state.clock.era,
        docket: `${a.name}. Out of ${dept.name} by the lift, ${ctx.when()}. Entered at ${E.cr(a.value)}. For the mantelpiece.` };
      pl.articles.push(art);
      items.push({ name: a.name, value, via, fate: "kept" });
    } else { credits += value; items.push({ name: a.name, value, via, fate: "sold" }); }
  };
  for (const a of p.sent) each(a, "tube");
  if (!shownOut) for (const a of E.carried(p)) each(a, "carried");
  // The first strongroom in this department this era, as watchStrongroom() found it: its 2 punch tape are paid here, and
  // only here, so the docket's figure is what goes on the person's tape.
  const strongroom = !!n.first;
  const mate = n.partner, both = mate ? `${pl.name} and ${mate.name}` : pl.name;
  if (strongroom) { tape += STRONGROOM_TAPE; register.push(`Opened the strongroom in ${dept.name}`); }
  // The head's safe: only two signatures open it. Both names go in the Register.
  const safe = E.boxesOf(s.rooms[6]!).find((b) => b.name === SAFE);
  if (safe?.open && mate) {
    ctx.enter(`Opened the head's safe in ${dept.name}, on two signatures`, both, { place: "offices" });
    register.push(`Opened the head's safe in ${dept.name}, on two signatures, with ${mate.name}`);
    ctx.notice(`The head's safe in ${dept.name} was opened on two signatures: ${both}.`, { place: "offices", cause: both, kind: "board" });
  }
  // The partner takes home what the partner carried out and drew on packets, into their own purse. Nothing of yours is
  // spent by them and nothing of theirs by you: each column is the one who carried it.
  const mp = mate ? s.people.find((q) => !q.you && q.name === mate.name) ?? null : null;
  const mateShare = mp?.drawn ?? 0;
  let mateHome: Debrief["partner"] | undefined;
  if (mate && mp) {
    const home = takeHome(mp), items: string[] = [];
    for (const a of E.broughtOut(mp)) if (a.name !== "door key") items.push(`${a.name} (${keeper(a) ? "kept" : `${paidOf(a.value)} cr`})`);
    if (home.credits > 0) ctx.credit(mate.id, home.credits, "Offices: a visit");
    const mateShown = mp.out === "shown out";
    const sr = E.strongroomOf(s);
    if (sr.open && n.opened && E.namesOn(s, 6, sr).includes(mate.name)) {
      ctx.count(DEED.strongroom(dept.id), mate.id);
      ctx.emit(EV.strongroom, { who: mate.id, dept: dept.id });
      ctx.emit(EV.wantMet, { who: mate.id, id: strongroomWant(dept) });
    }
    ctx.emit(EV.visit, { who: mate.id, pay: home.credits, charge: mp.charge, shownOut: mateShown, dept: dept.id });
    ctx.notice(mateShown ? `${mate.name} was shown out of ${dept.name} by the night watchman, keeping wages and tubed paper: ${homeText(home)}.` : `${mate.name} came out of ${dept.name} with ${homeText(home)}.`,
      { place: "offices", cause: mate.name });
    ctx.did(mate.id, "you", 1, `signed in with you at ${dept.name}`);
    ctx.did("you", mate.id, 1, `signed in with them at ${dept.name}`);
    mateHome = { name: mate.name, share: mateShare, credits: home.credits, tape: home.tape, kept: home.kept, how: E.howLeft(mp), items, charge: mp.charge };
  }
  const pay = items.reduce((x, it) => x + it.value, 0) + wages;
  ctx.addCredits(credits, "Offices: a visit");
  pl.punchTape += tape;
  // The record is what was brought out as the rooms value it, at the figure printed on each thing: paper and small things
  // the hatch bought, articles for the mantelpiece at the figure they are entered at, and wage packets. Not what the hatch paid.
  if (pay > S.best && !shownOut) {
    S.best = pay;
    ctx.enter("Most brought out of the Offices in one visit", `${pl.name}, valued at ${pay} cr`, { record: true, place: "offices" });
    register.push(`Most brought out in one visit: valued at ${pay} cr, of which the hatch paid ${credits} cr`);
  }
  // Pending files: a paper out of this department is its record; a seal finished here with your name on it is its stamp.
  // Any paper brought out is a record: up a tube (kept even when shown out) or walked out by the lift, a form as well, blank or stamped.
  const out = [...p.sent, ...(shownOut ? [] : E.carried(p))];
  const gotRecord = out.some((a) => a.paper);
  const gotStamp = s.rooms.some((r, j) => E.boxesOf(r).some((b) => b.wants.length > 0 && b.open && !E.missing(s, j, b).length && E.namesOn(s, j, b).includes(p.name)));
  const closedBefore = S.filesClosed.length;
  const files = fileIn(ctx, dept.id, { record: gotRecord, stamp: gotStamp }, { name: pl.name, you: true }, true);
  for (const id of S.filesClosed.slice(closedBefore)) { const f = FILES.find((x) => x.id === id)!; register.push(`Closed pending file ${f.ref}: ${f.title}`); }
  // The Minutes: this department's folio, out by the tube or the lift, is the town's from now on.
  if (out.some(isFolio) && !S.minutes[dept.id]) files.push(...folioIn(ctx, dept, pl.name, true));
  // Brought out by anybody, a folio is the town's: the neighbour's counts too, in the neighbour's name.
  else if (mp && E.broughtOut(mp).some(isFolio) && !S.minutes[dept.id]) files.push(...folioIn(ctx, dept, mp.name, false));
  // The Secretary's strongroom: the Audit doubles the turn of whoever opened it. Say so on the docket.
  if (dept.id === "secretary" && n.opened) files.push(`You opened the Secretary's strongroom and read the resolutions in draft. ${resolutionLine(ctx)}`);
  const kept = items.filter((it) => it.fate === "kept").length;
  // The slip that booked the night: what came of it, in its own terms, for both sides' reports and the Offices' screen.
  let two: string | undefined;
  if (mate) {
    const pr = (S.pairs ?? []).find((x) => x.id === mate.pair), r = twoSigned(s, p, mate.name, mateShare);
    two = `${mate.name} signed second ${inDept(dept)}. ${r.you}`;
    if (pr && !pr.done) {
      pr.done = true;
      if (pr.a === "you") slipDone(ctx, pr, "done", two, `You signed second for ${pl.name} ${inDept(dept)}. ${r.them}`);
      else { two = `You signed second for ${mate.name} ${inDept(dept)}. ${r.you}`; slipDone(ctx, pr, "done", `${pl.name} signed second for you ${inDept(dept)}. ${r.them}`, two); }
    }
  }
  S.debrief = { shift: ctx.state.clock.shift, dept: dept.id, how: E.howLeft(p), shownOut, items, wages, pay, credits, charge: p.charge, turns: p.turns, walks: p.walks,
    boxesLeft: p.boxes, fell: [...p.fell, ...leftBehind(s, p).filter((x) => x.how === "no room").map((x) => x.a)].map((a) => ({ name: a.name, value: a.value })),
    put: leftBehind(s, p).filter((x) => x.how === "put down").map((x) => ({ name: x.a.name, value: x.a.value })), tape, strongroom, memos, register, advice: advise3(s, p, dept, shownOut ? n.why ?? whyOut(s, p, n.overAt, [], null) : undefined), files,
    ...(mateHome ? { partner: mateHome } : mate ? { partner: { name: mate.name, share: mateShare } } : {}), ...(two ? { two } : {}) };
  S.history.push({ shift: ctx.state.clock.shift, dept: dept.id, pay, charge: p.charge, shownOut, credits, tape, kept });
  if (S.history.length > 20) S.history.splice(0, S.history.length - 20);
  S.inside = false;
  const took = `${credits} cr credited${tape ? `, ${tape} punch tape` : ""}${kept ? `, ${E.num(kept, "article")} for the mantelpiece` : ""}`;
  say(ctx, [shownOut ? `Shown out of ${dept.name}. Wages and what went up the tube are yours: ${took}.` : `Clocked out of ${dept.name}: ${took}.`]);
  ctx.notice(shownOut ? `You were shown out of ${dept.name} by the night watchman, keeping wages and tubed paper: ${took}.` : `You came out of ${dept.name} with ${took}.`, { place: "offices", cause: pl.name });
  ctx.emit(EV.visit, { who: "you", pay, charge: p.charge, shownOut, dept: dept.id });
}
/** A folio of the Minutes has come out of a department: count it, and open the Board floor on the last. */
function folioIn(ctx: Ctx, dept: Dept, who: string, you: boolean): string[] {
  const S = sl(ctx);
  S.minutes[dept.id] = who;
  const mn = minutes(ctx), early = ctx.week() < AUDIT_WEEK;
  const lines = [`${FOLIO} ${MINUTES.indexOf(dept.id) + 1} of ${MINUTES.length}, out of ${dept.name}${you ? "" : `, by ${who}`}: the town has ${mn.have.length} of ${MINUTES.length}.` + (mn.want.length ? ` Wanting: ${listOf(mn.want.map((d) => d.name))}.` : "")];
  if (you) ctx.enter(`Brought out a folio of the Minutes: ${dept.name}`, who, { place: "offices" });
  if (mn.done) {
    S.minutesAt = ctx.state.clock.shift;
    const by = listOf([...new Set(mn.have.map((x) => x.who))]);
    ctx.notice(`THE MINUTES ARE COMPLETE. The last folio came out of ${dept.name} with ${who}. ${early ? "The Board floor is open from now, ahead of the Audit" : "The Board floor has its Minutes"}: the Secretary's Office holds the resolutions in draft.`, { place: "offices", cause: by, kind: "board" });
    ctx.enter("Completed the town's Minutes", by, { place: "offices" });
    lines.push(early ? "The Minutes are complete. The Board floor is open from now." : "The Minutes are complete.");
  } else if (!you) ctx.notice(lines[0]!, { place: "offices", cause: who, kind: "board" });
  return lines;
}
/**
 * The gatehouse hatch buys paper and small things as they come out of the building, and never an article: an article is in
 * the kept column, and nothing moves from it into credits (visit.md, three columns). Kept for visitors that still ask.
 */
export function sell(_ctx: Ctx, _id: string): boolean { return false; }

// ---- memos

export interface Target { id: string; label: string }
/** The mains as knock-on keeps them, read defensively: which are open to the town, and who has given a turn this week. */
function mainsBook(ctx: Ctx): { open: (m: string) => boolean; turned: (who: string) => boolean } | null {
  const k = (ctx.state.places as Record<string, any>).knockon;
  if (!k || typeof k !== "object" || !k.mains || typeof k.mains !== "object") return null;
  return { open: (m) => !!k.mains[m]?.unlocked, turned: (who) => !!k.turns?.[who] };
}
/**
 * Why a mains order on this target would be returned by the boiler house, or "". Knock-on holds the rule (an order only
 * for a main open to the town, and it is the stamper's one turn of the week); the Offices ask first so a form is not spent.
 */
export function mainsOrderRefused(ctx: Ctx, who: string, targetId: string): string {
  const book = mainsBook(ctx), main = targetId.split(":")[0] ?? "";
  if (!book) return "";
  if (!book.open(main)) return `That main is not open to the town. An order holds only a main the town has opened.`;
  if (book.turned(who)) return who === "you" ? "Your say on the mains this week is given, and the order counts as your say. Post it from Monday." : "Their say on the mains this week is given.";
  if (ctx.state.clock.shift % 21 === 20) return "The count closed at Sunday 22.00, and the order counts as a say. Post it from Monday.";
  return "";
}
export function memoTargets(ctx: Ctx, kind: MemoKind): Target[] {
  const lines = ctx.state.lines ?? [];
  if (kind === "retiming" || kind === "stocktake") return lines.map((l) => ({ id: l.id, label: `Line ${l.id}` }));
  if (kind === "survey") return [...new Set(lines.map((l) => l.district))].map((d) => ({ id: d, label: `District ${d}` }));
  if (kind === "worksOrder") return [3, 6, 9, 12].map((l) => ({ id: `level${l}`, label: `The sealed door on Level ${l}` }));
  const book = mainsBook(ctx);
  return [["conveyor", "lines", "Conveyor to the lines"], ["conveyor", "gate", "Conveyor to the gate"], ["pumps", "wells", "Pumps on the wells"], ["pumps", "levels", "Pumps on the levels"],
    ["dampers", "lines", "Dampers on the lines"], ["dampers", "town", "Dampers on the town"], ["shutters", "shut", "Shutters shut"], ["shutters", "open", "Shutters open"]]
    .filter(([m]) => !book || book.open(m!))
    .map(([m, st, label]) => ({ id: `${m}:${st}`, label: label! }));
}
/** Post a stamped form from the out-tray. One memo a whistle: the board has one frame for your Branch. */
export function postMemo(ctx: Ctx, index: number, target: Target): Done {
  const S = sl(ctx), form = S.outTray[index];
  if (!form) return { ok: false, text: ["No such form in the out-tray."] };
  if (S.posted.some((m) => m.shift === ctx.state.clock.shift) || frames(S)[ctx.state.player.crewId] === ctx.state.clock.shift) return { ok: false, text: ["Your Branch has a memo on the board this shift already. Post the next after the whistle."] };
  if (form.kind === "mainsOrder") {
    const why = !memoTargets(ctx, "mainsOrder").some((t) => t.id === target.id) ? "That main is not open to the town. An order holds only a main the town has opened." : mainsOrderRefused(ctx, "you", target.id);
    if (why) return { ok: false, text: [why] };
  }
  S.outTray.splice(index, 1);
  frames(S)[ctx.state.player.crewId] = ctx.state.clock.shift;
  const seen = memoSeen(ctx, form.kind, target);
  S.posted.push({ kind: form.kind, target: target.label, shift: ctx.state.clock.shift, seen });
  if (S.posted.length > 12) S.posted.splice(0, S.posted.length - 12);
  const crew = ctx.crew(ctx.state.player.crewId)?.name ?? "your Branch";
  ctx.notice(`MEMO, ${MEMO[form.kind].title}: ${target.label}. Stamped in ${form.from} and posted by ${crew}. ${MEMO[form.kind].does}`, { place: "offices", cause: ctx.state.player.name, kind: "board" });
  const [main, setting] = target.id.split(":");
  ctx.emit(EV.memo, { who: "you", kind: form.kind, target: target.id, label: target.label, main: form.kind === "mainsOrder" ? main : undefined, setting: form.kind === "mainsOrder" ? setting : undefined, crewId: ctx.state.player.crewId });
  return { ok: true, text: [`Posted: ${MEMO[form.kind].title}, ${target.label}. ${seen}`] };
}
/** How many shifts a memo of each kind acts for, where it has an end: the stocktake and the mains order three, the works order six. */
const MEMO_SHIFTS: Partial<Record<MemoKind, number>> = { stocktake: 3, mainsOrder: 3, worksOrder: 6 };
/** Where a memo posted now on this target is seen, and until when: one sentence for the out-tray. */
export function memoSeen(ctx: Ctx, kind: MemoKind, target: Target): string {
  const n = MEMO_SHIFTS[kind], until = n ? ctx.when(ctx.state.clock.shift + n).split(", ").slice(2).join(", ") : "";
  switch (kind) {
    case "stocktake": return `See it on the whole board (Trade, from the day sheet), where ${target.label}'s dock and bin are posted until ${until}.`;
    case "retiming": return `See it in the yard: ${target.label}'s next hearing slips one shift, for the rest of the week.`;
    case "survey": return `See it in the Deep, on your crew's chart of ${target.label}: three uncharted chambers are marked.`;
    case "worksOrder": return `See it in the Deep: ${target.label.replace(/^The/, "the")} stands open, for every crew, until ${until}.`;
    case "mainsOrder": return `See it on the mains board in town: ${target.label} holds until ${until}, and the order is your say in this week's count.`;
  }
}

// ---- the whistle

/** How often a clerk's visit leaves something for the town: in a visit that was not cut short, the chance of each. Set against scripts/works-offices-check.ts. */
export const CLERK = { record: 0.07, seal: 0.25, folio: 0.1, memo: 0.4 };
/**
 * Who calls at night. Only an understudy who looks in at this whistle (ctx.present) calls, and then as a person would: one
 * visit at most, on the floors open to anyone tonight, for one whistle's charge or less. A clerk who looks in calls most
 * times; anyone else now and then. Set so that a town of 24 sees about the visitors it saw before presence was counted.
 */
export const CALLER = { clerk: 0.9, other: 0.2, chargeFrom: 17, chargeSpread: 6 };
const FOUND = ["a ledger page", "two routing slips", "a blueprint", "a tin of tea and a timetable fragment", "three reels of punch tape", "a sheaf of cost sheets"];
/**
 * What a visitor's visit is credited, as a valuation the hatch pays a tenth of, by the die: shown out (what was up the tube),
 * paper brought out, a seal finished and its packet drawn, the strongroom opened. Only paper, small things and wage packets
 * are credited; the prize and any furniture go on the visitor's mantelpiece. Set beside the person's careful visit with the
 * fixer in scripts/works-offices-check.ts, which is credited about the same.
 */
export const CALLER_VALUED = { shown: [30, 90], found: [180, 380], seal: [300, 460], strongroom: [320, 520] } as const;
const roll = (rnd: () => number, [lo, hi]: readonly [number, number]) => paidOf(lo + Math.floor(rnd() * (hi - lo)));
/** The shift a Branch last posted a memo: the board has one frame for each Branch, one memo a whistle. */
function frames(S: Slice): Record<string, number> { return (S.frames ??= {}); }
/**
 * One visit by understudies who called tonight: one visitor, or two on one docket with two signatures. A pair throws the
 * better of two dice (two hands for the same boxes, and every seal that wants two has them), splits what is credited, and
 * opens the head's safe whenever they reach the back office. Pay goes into each visitor's own purse.
 */
function call(ctx: Ctx, S: Slice, ids: string[], rnd: () => number, went: number, how: "alone" | "pair", pr?: Pair): void {
  const st = ctx.state, open = openTonight(ctx), rs = ids.map((id) => ctx.resident(id)!).filter(Boolean);
  if (!rs.length) return;
  const r = rs[0]!, names = listOf(rs.map((x) => x.name)), two = how === "pair" && rs.length === 2;
  // Two visitors in three keep to the ground floor; the rest go wherever is open.
  const dept = rnd() < 0.67 ? open[0]! : open[Math.floor(rnd() * open.length)]!;
  for (const x of rs) takeBox(ctx, x.id, dept, two ? `THE OFFICES, ${dept.name}, two signatures` : undefined);
  const d1 = 1 + Math.floor(rnd() * 6), d2 = 1 + Math.floor(rnd() * 6), die = two ? Math.max(d1, d2) : d1;
  const charge = CALLER.chargeFrom + Math.floor(rnd() * CALLER.chargeSpread);
  let pay: number, text: string, shownOut = false;
  const who = two ? `${names}, on one docket with two signatures,` : r.name;
  if (die === 1) {
    shownOut = true; pay = roll(rnd, CALLER_VALUED.shown);
    text = `${who} ${two ? "were" : "was"} shown out of ${dept.name} by the night watchman, with ${pay} cr of paper already up the tube.`;
  } else if (die <= 4) {
    pay = roll(rnd, CALLER_VALUED.found);
    text = `${who} brought ${FOUND[Math.floor(rnd() * FOUND.length)]} out of ${dept.name}: ${pay} cr credited.`;
  } else if (die === 5) {
    pay = roll(rnd, CALLER_VALUED.seal);
    text = `${who} finished a seal in ${dept.name} and drew the wage packet: ${pay} cr credited in all.`;
  } else {
    pay = roll(rnd, CALLER_VALUED.strongroom);
    const prize = dept.gen.prizes[Math.floor(rnd() * dept.gen.prizes.length)]!;
    text = `${who} opened the strongroom in ${dept.name} and walked the ${prize} out by the lift for the mantelpiece: ${pay} cr credited besides.`;
    let first = false;
    // A line in the Register once for each department in an era, as the person's: only for a visitor new to this strongroom.
    const fresh = rs.filter((x) => !(ctx.state.counts[DEED.strongroom(dept.id)] ?? []).includes(x.id));
    for (const x of rs) { if (ctx.count(DEED.strongroom(dept.id), x.id) === 1) first = true; ctx.emit(EV.strongroom, { who: x.id, dept: dept.id }); ctx.emit(EV.wantMet, { who: x.id, id: strongroomWant(dept) }); }
    if (fresh.length) ctx.enter(`Opened the strongroom in ${dept.name}`, two ? names : r.name, { place: "offices" });
    if (first) text += " The first this era.";
  }
  // Two signatures open the head's safe, which no lone visitor can: its packet is shared, and both names are entered.
  let safe = 0;
  if (two && die >= 5) {
    safe = roll(rnd, [70, 98]);
    text += ` The head's safe opened to the two signatures: its packet of ${safe} cr was shared.`;
    ctx.enter(`Opened the head's safe in ${dept.name}, on two signatures`, names, { place: "offices" });
  }
  // The slip that booked them: what the second signature came to, for both sides.
  if (pr && two) {
    const where = inDept(dept), res = shownOut ? "The two of you were shown out by the night watchman." : safe ? `The ${SAFE} opened on the two names: ${Math.round(safe / 2)} cr to each from its packet.` : "No seal with both names on it was finished.";
    pr.done = true;
    slipDone(ctx, pr, "done", `${nameOf(ctx, pr.b)} signed second ${where}. ${res}`, `You signed second for ${nameOf(ctx, pr.a)} ${where}. ${res}`);
  }
  // A pair works one visit: what is credited is split between the two purses.
  const each = two ? Math.round(pay / 2) + Math.round(safe / 2) : pay;
  for (const x of rs) ctx.credit(x.id, each, "Offices: a visit");
  // The board carries the first visitor of the shift, every strongroom and every pair; the rest are on the Offices' own list.
  if (went === 1 || die === 6 || two) ctx.notice(text, { cause: two ? names : r.name, place: "offices", kind: "board" });
  for (const x of rs) ctx.emit(EV.visit, { who: x.id, pay: each, charge, shownOut, dept: dept.id });
  // What a clerk's visit does for the town's paperwork, by name: a record or a seal for a pending file, a folio of the Minutes, a memo.
  const aside = [rnd(), rnd(), rnd(), rnd()];
  if (!shownOut) {
    const lines = fileIn(ctx, dept.id, { record: aside[0]! < CLERK.record, stamp: die >= 5 && aside[0]! < CLERK.seal }, { name: r.name, you: false });
    if (lines.length) text += ` ${lines.filter((l) => !/CLOSED/.test(l)).join(" ")}`.trimEnd();
    if (MINUTES.includes(dept.id) && !S.minutes[dept.id] && aside[1]! < CLERK.folio) { folioIn(ctx, dept, r.name, false); text += ` With it, a folio of the Minutes.`; }
    // A memo goes up in the visitor's Branch's frame, which takes one a whistle, as the person's does.
    if (die === 5 && aside[2]! < CLERK.memo && frames(S)[r.crewId] !== st.clock.shift) {
      const kind = dept.gen.forms[Math.floor(aside[3]! * dept.gen.forms.length)]!, all = memoTargets(ctx, kind);
      // A clerk posts a stocktake on a line their own crew holds, to have its bin read by every hauler; with none, none.
      const targets = kind === "stocktake" ? all.filter((t) => ctx.state.lines.find((l) => l.id === t.id)?.holder === r.crewId) : all;
      const target = targets[Math.floor(aside[3]! * targets.length)];
      if (target && !(kind === "mainsOrder" && mainsOrderRefused(ctx, r.id, target.id))) {
        const crew = ctx.crew(r.crewId)?.name ?? "their crew", [main, setting] = target.id.split(":");
        ctx.notice(`MEMO, ${MEMO[kind].title}: ${target.label}. Stamped in ${dept.name} by ${r.name} and posted by ${crew}. ${MEMO[kind].does}`, { place: "offices", cause: r.name, kind: "board" });
        frames(S)[r.crewId] = st.clock.shift;
        ctx.emit(EV.memo, { who: r.id, kind, target: target.id, label: target.label, main: kind === "mainsOrder" ? main : undefined, setting: kind === "mainsOrder" ? setting : undefined, crewId: r.crewId });
        text += ` ${r.name} stamped ${E.FORMS[kind]} at the head's desk: ${MEMO[kind].title}, ${target.label}.`;
      }
    }
  }
  S.callers.push({ shift: st.clock.shift, who: r.name, text });
}

export function whistle(ctx: Ctx): void {
  const S = sl(ctx), st = ctx.state;
  if (S.era !== st.clock.era) { S.era = st.clock.era; S.opened = []; S.best = 0; S.files = {}; S.filesClosed = []; S.fileBy = {}; S.minutes = {}; S.minutesAt = -1; }
  // Anyone still inside at the whistle is shown out with the day shift: wages and the tube are kept, hands are not.
  if (S.inside && S.night) {
    const p = S.night.visit.people.find((q) => q.you && q.out === null);
    // The day shift shows out everyone still inside, the partner as well.
    for (const q of S.night.visit.people.filter((x) => !x.you && x.out === null)) { q.out = "shown out"; q.cover = null; q.fell.push(...q.hands); q.hands = []; }
    if (p) {
      p.out = "shown out"; p.fell.push(...p.hands); p.hands = [];
      S.night.why = `The whistle sounded with you still in room ${p.room}, ${fromLift(E.walksOut(S.night.visit, p.room))}, and the day shift showed you out. A visit lasts until the next whistle: be out by a lift before it.`;
      say(ctx, ["The whistle. The day shift came in and you were shown out with what the tube had taken."]);
      settle(ctx);
      if (S.debrief) S.debrief.how = "shown out at the whistle, with the day shift";
    }
    S.inside = false;
  }
  S.night = null;
  const now = ctx.now();
  S.ran = now;
  // A docket a neighbour signed on the person's slip, and the person never came in: say so, both sides, and let it go.
  for (const pr of (S.pairs ?? []).filter((x) => x.at < now && x.signed && !x.done && (x.a === "you" || x.b === "you"))) {
    const x = pr.a === "you" ? pr.b : pr.a, X = nameOf(ctx, x), you = st.player.name, when = nightName(ctx, pr.at);
    const yours = `${X} signed the gatehouse docket at ${when}${pr.a === "you" ? " on your slip" : " on your answer"} and waited, with their machine in for the shift. You did not clock in, and the night went by.`;
    const theirs = `${you} did not come in to sign. Your machine waited at the gatehouse for the shift.`;
    pr.done = true;
    slipDone(ctx, pr, "unused", pr.a === "you" ? yours : theirs, pr.a === "you" ? theirs : yours);
  }
  S.pairs = (S.pairs ?? []).filter((x) => x.at >= now);
  S.signed = (S.signed ?? []).filter((x) => x.at >= now);
  // Signature nights: each understudy booked for this night who looks in, and whose machine is free, signs the gatehouse docket.
  // That is their visit and it takes their box. Two understudies who both came go in as one visit; one who came alone calls alone.
  const prnd = ctx.rng("offices.pairs"), done = new Set<string>();
  let went = 0;
  for (const pr of S.pairs.filter((x) => x.at === now)) went += keepNight(ctx, pr, prnd, went, done);
  // The other visitors: the neighbours who look in at this whistle and choose the Offices. The die says how it went.
  const rnd = ctx.rng("offices.callers");
  for (const r of st.residents) {
    if (r.isPlayer || done.has(r.id) || !ctx.present(r.id)) continue;
    if (rnd() > (r.habit === "clerk" ? CALLER.clerk : CALLER.other)) continue;
    // The visit takes the visitor's next box, as the person's does: not when the machine is at a hearing, below, or in already.
    if (!nextBoxFree(ctx, r.id).ok) continue;
    went += 1;
    call(ctx, S, [r.id], rnd, went, "alone");
  }
  if (S.callers.length > 12) S.callers.splice(0, S.callers.length - 12);
  if (ctx.day() === 0 && ctx.whistle() === 0) {
    const ds = openTonight(ctx);
    ctx.notice(`The Offices open at night this week: ${ds.map((d) => `${d.name} (${d.floor.toLowerCase()})`).join(", ")}. ${KNOWN[ds[0]!.id]?.text ?? ""}`, { place: "offices", cause: "The Company", kind: "board" });
  }
}

// ---- the docket

/**
 * What a careful visitor alone brings out, from scripts/works-offices-check.ts: about 500 cr valued, for 21 charge, which the
 * Company pays at a tenth. Printed on the briefing sheet and the docket.
 */
export const TYPICAL = { credits: [30, 50] as const, charge: 21 };
/** A strongroom's wage packet, valued, for the docket. */
const STRONGROOM_VALUED = { wage: 140 };

/**
 * What a visitor takes home from what they have sent up and (if `out`) carry: credits at the hatch's tenth for paper, small
 * things and wage packets; punch tape; articles for the mantelpiece, which the hatch does not buy. Stamped forms go to the out-tray.
 */
export function takeHome(p: Person, out = p.out === "walked out"): { credits: number; tape: number; kept: number } {
  let credits = p.drawn, tape = 0, kept = 0;
  for (const a of [...p.sent, ...(out ? E.carried(p) : [])]) {
    if (a.name === "door key" || (a.memo && a.stamped)) continue;
    if (a.name === "punch tape") tape += 1;
    if (keeper(a)) kept += 1; else credits += paidOf(a.value);
  }
  return { credits, tape, kept };
}
/** "34 cr, 2 punch tape and 1 article for the mantelpiece". */
export function homeText(t: { credits: number; tape: number; kept: number }): string {
  return listOf([`${t.credits} cr`, ...(t.tape ? [`${t.tape} punch tape`] : []), ...(t.kept ? [`${E.num(t.kept, "article")} for the mantelpiece`] : [])]);
}

export function docket(ctx: Ctx): DocketLine[] {
  const S = sl(ctx), out: DocketLine[] = [], dept = rotaDept(ctx), p = me(ctx);
  if (p && S.night) {
    const w = E.walksOut(S.night.visit, p.room);
    out.push({ span: "tonight", text: `You are clocked in at ${deptById(S.night.dept).name}: ${E.num(p.boxes, "box")} left, ${E.num(w, "walk")} to a lift.`, pay: `${homeText(takeHome(p, false))} safe so far`, mark: p.boxes <= w + 1, go: { place: "offices" } });
  } else {
    // What a visit is: the machine's next box, which pays mostly in tape and articles and less than a posting in credits.
    const last = S.history[S.history.length - 1], spent = !nextBoxFree(ctx, "you").ok;
    out.push({
      span: "tonight", go: { place: "offices" },
      text: `The Offices: ${dept.name} is open this week. ${E.CH_IN} charge to clock in and ${E.CH_ROOM} for each room you have not been in: about ${TYPICAL.charge} charge to reach the back office and come out. The visit takes your machine and ${visitBox(ctx)}.${spent ? " That box is not free." : ""}`,
      pay: `A careful visit alone comes out with ${TYPICAL.credits[0]} to ${TYPICAL.credits[1]} cr, about a posting or less, and pays mostly in what you keep: the prize and furniture for the mantelpiece, any reels of punch tape, and 2 more for a strongroom new to you this era. ${last ? `Your last: ${homeText({ credits: last.credits ?? 0, tape: last.tape ?? 0, kept: last.kept ?? 0 })}.` : "A first visit brings out less."}`,
    });
  }
  // A signature night booked by slip: when, and with whom.
  const ahead = pairsAhead(ctx)[0];
  if (ahead && !p) {
    const now = ahead.at === ctx.now(), mate = partnerOf(ctx, "you", ahead.at), came = now && !!mate && signedIn(ctx, mate);
    out.push({ span: ahead.at - ctx.now() < 3 ? "tonight" : "week", mark: came, go: { place: "offices" },
      text: now ? (came ? `${ahead.with} has signed the gatehouse docket and waits on your signature at the Offices until the next whistle. The visit takes ${visitBox(ctx)}.` : `${ahead.with} was booked to sign with you at the ${hourOf(ahead.at)} whistle and did not come in.`)
        : `Two signatures at the Offices with ${ahead.with}, after the ${nightName(ctx, ahead.at)} whistle, if they come in. Signed, the visit takes your ${hourOf(ahead.at + 1)} box.`,
      pay: `${ahead.with} works the visit beside you on your orders and signs what wants two; the ${SAFE} opens to the two of you (2 punch tape); each takes home what they carry` });
  }
  // A resident's first days: the docket carries only what they can act on now (keeper three, ruling R6).
  if (ctx.newcomer()) return [...out, ...S.outTray.slice(0, 2).map((f): DocketLine => ({ span: "yours", text: `A stamped ${E.FORMS[f.kind]} is in your out-tray.`, pay: MEMO[f.kind].does, mark: true, go: { place: "offices", sub: "out-tray" } }))];
  if (!S.opened.includes(dept.id)) {
    const first = (ctx.state.counts[DEED.strongroom(dept.id)] ?? []).length === 0;
    out.push({ span: "week", text: `Open the strongroom in ${dept.name} before Monday` + (first ? ": nobody has yet." : "."), pay: `its wage packet (about ${paidOf(STRONGROOM_VALUED.wage)} cr), the prize for your mantelpiece, 2 punch tape, the Register`, go: { place: "offices" } });
  }
  if (basementOpen(ctx) && !p) out.push({ span: "tonight", text: "The basement is open: the Boiler House holds the mains' files.", pay: `articles valued at ${valuedAt(BASEMENT)} for each 100 on the ground floor, by one lift only; form M-7 (mains order)`, go: { place: "offices", sub: "boiler" } });
  if (!p) {
    const mn = minutes(ctx), fl = floors(ctx), openIds = fl.filter((f) => f.open).map((f) => f.dept.id), w = mn.want.find((d) => openIds.includes(d.id));
    if (!fl[4]!.open && w) out.push({ span: "week", text: `The Minutes want the folio in ${w.name}, open this week. The town has ${mn.have.length} of ${MINUTES.length}.`, pay: "With all six in, the Board floor opens ahead of the Audit", go: { place: "offices", sub: w.id } });
    if (fl[4]!.open && !resolution(ctx).doubled) out.push({ span: "week", mark: true, text: "The Board floor is open. The Secretary's strongroom holds the resolutions in draft.", pay: `Your say on the resolution counts double; articles valued at ${valuedAt(deptById("secretary"))} for each 100 on the ground floor`, go: { place: "offices", sub: "secretary" } });
  }
  if (!p) {
    const next = fileStatus(ctx).find((f) => !f.closed && f.needs.some((n) => !n.have && n.tonight));
    if (next) out.push({ span: "week", text: `Pending file ${next.file.ref}, ${next.file.title}: wants ${next.needs.filter((n) => !n.have).map((n) => n.text).join(", and ")}.`, pay: `a plaque in town, the ${next.file.article}, the Register`, go: { place: "offices" } });
  }
  for (const f of S.outTray.slice(0, 2)) out.push({ span: "yours", text: `A stamped ${E.FORMS[f.kind]} is in your out-tray.`, pay: MEMO[f.kind].does, mark: true, go: { place: "offices", sub: "out-tray" } });
  return out;
}
/**
 * What a resident could pin here (keeper three, ruling R1b): the strongroom of this week's ground-floor department, until they
 * have opened it this era. Met when it opens (EV.wantMet). Read only and cheap: called for every understudy at a whistle.
 */
export function strongroomWant(dept: Dept): string { return `offices.strongroom.${dept.id}`; }
export function wants(ctx: Ctx, who: string): Want[] {
  const dept = rotaDept(ctx);
  if ((ctx.state.counts[DEED.strongroom(dept.id)] ?? []).includes(who)) return [];
  return [{ id: strongroomWant(dept), title: `The strongroom in ${dept.name}`, needs: [{ of: "count", have: 0, need: 1, label: "strongroom opened" }],
    go: { place: "offices", sub: dept.id } }];
}
export function badge(ctx: Ctx): string | undefined {
  const S = sl(ctx), p = me(ctx);
  if (p) return `${p.boxes} boxes`;
  if (S.outTray.length) return S.outTray.length === 1 ? "1 memo" : `${S.outTray.length} memos`;
  return undefined;
}

// ---- for screenshots

/** `#offices/demo-out`: the demo visit, then a turn in cover, the walk to the second landing, the tube, and out: the debrief. */
export function demoOut(ctx: Ctx): void {
  const S = sl(ctx);
  if (S.inside || S.debrief) return;
  demo(ctx);
  const cover = S.night!.visit.rooms[6]!.cover[0]!.name;
  playTurn(ctx, { me: [["operate", "time clock"], ["search", "director's desk"], ["hide", cover]], bot: [1, "hold", "floor polisher"] });
  for (let i = 0; i < 3 && me(ctx); i++) walk(ctx, "back");
  if (me(ctx)) { free(ctx, "tubeBest"); free(ctx, "leave"); }
}

/**
 * `#offices/pair-demo`: the demo visit with a neighbour signed in and in the back office beside you, carrying what they found on
 * the way in, and the watchman two rooms off. Spends nothing.
 */
export function demoPair(ctx: Ctx): void {
  const S = sl(ctx);
  if (S.inside) return;
  const r = ctx.state.residents.find((x) => !x.isPlayer && x.id !== "you" && nextBoxFree(ctx, x.id).ok);
  demo(ctx);
  if (!r || !S.night) return;
  const s = S.night.visit, you = s.people[0]!, now = ctx.now();
  const pr: Pair = { id: "pair-demo", at: now, a: "you", b: r.id, signed: true };
  (S.pairs ??= []).push(pr);
  (S.signed ??= []).push({ at: now, who: r.id });
  takeBox(ctx, r.id, deptById(S.night.dept), "THE OFFICES, two signatures");
  const q = E.newPerson(r.name, tenderFor(ctx, r.id));
  // What they found in room 1 on the way in, and the store's stamp.
  const found = E.boxesOf(s.rooms[1]!).filter((b) => b.open && b.searched < b.layers.length).slice(0, 1);
  for (const b of found) { q.tender.load.push(...b.layers[b.searched]!.filter((a) => a.name !== "door key" && a.hands === 1).slice(0, q.tender.frame)); b.searched += 1; }
  Object.assign(q, { room: 6, spot: 1, entered: [...you.entered], clocked: [3], boxes: you.boxes, turns: you.turns, walks: you.walks, charge: E.CH_IN + 6 * E.CH_ROOM, turnsIn: { "1": 1 } });
  E.join(s, q);
  s.watch = 4; s.dir = 1; s.divert = null;
  S.night.partner = { id: r.id, name: r.name, pair: pr.id, order: "with" };
  S.log.push(`${r.name} signed the gatehouse docket and came in with you with the ${q.tender.name}.`);
}
/** `#offices/demo`: a visit in progress on turn 4, in the back office, with the watchman and two machines in the room. Spends nothing. */
export function demo(ctx: Ctx): void {
  const S = sl(ctx);
  // A demo is a visit like any other: it takes the next box, and one visit a box holds for it too.
  if (S.inside || !nextBoxFree(ctx, "you").ok) return;
  const dept = rotaDept(ctx), [layout, night] = seeds(ctx, dept), opts = nightOpts(ctx, dept);
  takeBox(ctx, "you", dept);
  const you = E.newPerson("you", "fixer", true, opts.lampBonus);
  // Furnished as a real night is (newNight): the department's one thing, the head's safe, the Minutes' folio, Lost Property.
  const rooms = E.genDepartment(layout, night, dept.gen);
  furnish(rooms, night, dept, { folio: MINUTES.includes(dept.id) && !S.minutes[dept.id] });
  const s = E.newVisit(night, rooms, [you], opts);
  shelfStamp(s, night, dept);
  for (const r of s.rooms) r.door = null;
  // Three turns on the way in: the drawers of rooms 2, 4 and 5 searched, two papers up the tube from the second landing.
  const loot: E.Art[] = [];
  for (const j of [2, 4, 5]) for (const b of E.boxesOf(s.rooms[j]!).filter((x) => x.open).slice(0, 2)) { loot.push(...b.layers[b.searched]!.filter((a) => a.name !== "door key")); b.searched += 1; }
  const papers = loot.filter((a) => a.tube && a.hands === 1).sort((x, y) => y.value - x.value);
  you.sent = papers.slice(0, 2);
  const rest = loot.filter((a) => !you.sent.includes(a));
  you.pockets = rest.filter((a) => a.hands === 0).slice(0, 2);
  if (!you.pockets.some((a) => a.name === "stamp")) you.pockets = [E.art(E.mkRng(night + 5), "stamp"), ...you.pockets].slice(0, 2);
  const ones = rest.filter((a) => a.hands === 1).sort((x, y) => y.value - x.value);
  you.tender.load = ones.slice(0, 2); you.hands = ones.slice(2, 3);
  Object.assign(you, { room: 6, spot: 0, entered: [0, 1, 2, 3, 4, 5, 6], clocked: [3], boxes: E.CARD + E.CLOCK_ADDS - 9, turns: 3, walks: 6, charge: E.CH_IN + 6 * E.CH_ROOM + 1, tubed: { "3": you.sent.length }, turnsIn: { "2": 1, "4": 1, "5": 1 } });
  s.seen = [0, 1, 2, 3, 4, 5, 6];
  s.watch = 6; s.dir = -1; s.wmRound = [2, 3, 1];
  S.night = { shift: ctx.state.clock.shift, dept: dept.id, visit: s, card: "WWTWWTWTW", opened: false };
  S.inside = true; S.debrief = null; S.tender = "fixer";
  S.log = [`${ctx.when()}. Clocked in at ${dept.name}, ${dept.floor.toLowerCase()}, with the fixer. Card of ${E.CARD} boxes issued.`,
    "TURN 3, drawing office.", "Beat 1.", "You picked up " + (ones[0] ? E.worth(ones[0]) : "a ledger page") + ".", "Beat 2.", "Beat 3.", "The watchman walks on: now in room 6.",
    "Room 6, the back office.", "THE WATCHMAN IS IN THIS ROOM. Nobody walks out until a turn has been played here."];
}
