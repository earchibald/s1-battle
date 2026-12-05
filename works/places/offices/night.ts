/**
 * The Offices in the town: which department is open tonight, what the mains have done to it, clocking in and out, what a visit
 * pays, memos, and what the other residents brought out. DOM-free: the view calls these and redraws.
 */
import { DEED, EV, MOD } from "../../core/keys";
import type { Article, Ctx, DocketLine } from "../../core/types";
import * as E from "./model";
import type { DeptGen, Done, MemoKind, Person, Plan, Visit } from "./model";

export interface Dept { id: string; name: string; floor: string; head: string; filed: string; gen: DeptGen; basement?: boolean }
/**
 * Each floor is richer than the ground floor and asks one thing more of the plan, stated at the door. The ground floor is the
 * ported game with its numbers; the others change one rule each and leave the rest alone.
 */
export interface FloorDef { mult: number; short: number; rough: number; ask: { label: string; text: string } }
export const FLOOR: Record<string, FloorDef> = {
  "Ground floor": { mult: 1, short: 0, rough: 1, ask: { label: "AS POSTED", text: "Every machine's round is on the briefing sheet and both landings have a lift. The floor to learn on." } },
  "First floor": { mult: 1.3, short: 0, rough: 1.5, ask: { label: "NOTHING POSTED", text: "The machines' rounds are not on the sheet, and one runs rough in half of all turns. A round is learnt from its record in the room, a beat to read, or shown by the tender's lamp: 3 for the first machine in a room, 4 for every one." } },
  "Second floor": { mult: 1.3, short: 0, rough: 1, ask: { label: "THE RELIEF WATCHMAN", text: "A younger man has the second floor. He keeps to the back, second landing to back office and round again, six ticks the circuit, and does not sit down. He writes nothing in the book: where his torch will fall is not known, so when he is in the room you are in cover or you are lucky. Rooms 1 and 2 never see him." } },
  Basement: { mult: 1.4, short: 0, rough: 1, ask: { label: "ONE WAY OUT, AND WATER", text: "There is one lift, at the landing you come in by: the back office and out is 12 walks, not 9. Rooms 4 and 5 stand in water unless the pumps are on the levels: wading into either is a noise, which brings the watchman and puts that room's machines out of step, unless your tender's tread takes it." } },
  "Board floor": { mult: 1.5, short: 3, rough: 1, ask: { label: "A SHORT CARD", text: "A caller is given 9 boxes on the Board floor, not 12. The back office and out is 9 walks: the clock on the second landing pays for the turns." } },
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
export const HATCH = 0.1;
export const paidOf = (valuation: number): number => Math.round(valuation * HATCH);
/** Is this resident's next box free for a visit? A hearing at the next whistle keeps the machine in the yard. */
export function nextBoxFree(ctx: Ctx, who: string): { ok: boolean; why: string } {
  const at = ctx.boxes()[0];
  const p = at === undefined ? null : ctx.posting(who, at);
  if (p?.kind === "hearing") return { ok: false, why: `Your machine is entered at a hearing at the next whistle (${p.label}). It cannot come into the Offices tonight.` };
  return { ok: true, why: "" };
}
/** A visit to the Offices takes the next box on the sheet: the machine goes in with its resident. */
function takeBox(ctx: Ctx, who: string, dept: Dept): void {
  const at = ctx.boxes()[0];
  if (at !== undefined) ctx.post(who, at, { kind: "offices", by: "offices", label: `THE OFFICES, ${dept.name}`, ref: dept.id }, { force: true });
}
/** The one thing each department has that no other has: the first line of its briefing sheet. */
export const KNOWN: Record<string, { label: string; text: string }> = {
  enquiries: { label: "LOST PROPERTY", text: "Lost Property is kept here: a stamp waits on the shelf by the lift every night, whatever the mains are doing. The place to learn a seal." },
  post: { label: "THE TUBES", text: "The Post Room's tubes are the big-bore pattern: four articles go up from each landing, not three. Less need be carried past the watchman." },
  timekeeper: { label: "THE MASTER CLOCK", text: "The clock on the second landing is the master clock: punching it adds 6 boxes to your card, not 5. The card is short at the lift and long at the back." },
  accounts: { label: "THE WAGES FLOAT", text: `Petty cash here is the wages float, valued at ${CASH_X} times the usual. The Audit clerk sits at each lift and keeps any cash carried in a hand: it passes only on the tender.` },
  personnel: { label: "THE DICTAPHONE", text: "A dictaphone records every noise on this floor: the watchman listens two ticks where a noise was made, not one. Quiet treads earn their keep." },
  drawing: { label: "PLAN CHESTS", text: "A plan chest stands in room 2 and in room 5, a blueprint in each and no seal on either. The best-paid paper in the building, and all of it fits a tube." },
  registry: { label: "THE SEAL PRESS", text: "The strongroom is sealed with the Company press: no saw will open it. It wants the clock, a stamp and two signatures, or it stays shut." },
  secretary: { label: "THE RESOLUTIONS IN DRAFT", text: "The strongroom holds the town's resolutions in draft. Whoever opens it has read them, and their turn on the resolution counts double. A copy of every form the Company prints is filed here besides." },
  boiler: { label: "THE MAINS' FILES", text: "Form M-7 is filed here and nowhere else: stamped at the Chief Engineer's desk and brought out, it holds one main the town has opened at a setting for three shifts, and counts as your turn in that week's count." },
};
/**
 * A department, its papers, forms and prizes, and what its articles are valued at against the ground floor. The floor's
 * figure is the default; a department whose own rule already pays (the plan chests, the wages float, the master clock)
 * is set lower, so that a careful caller with the fixer brings out 28 to 35 cr a charge on every floor, measured over 150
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
  survey: { title: "Survey", does: "Three uncharted halls beside a hall you choose go on your crew's chart." },
  worksOrder: { title: "Works order", does: "A sealed door stands open for six shifts, for every crew." },
  mainsOrder: { title: "Mains order", does: "One main open to the town holds a setting for three shifts, and the form is your turn in the week's count." },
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
  turns: number; walks: number; boxesLeft: number; fell: { name: string; value: number }[]; tape: number; strongroom: boolean; memos: MemoKind[]; register: string[];
  /** Up to three lines on what to do differently, from what happened. */
  advice: string[];
  /** What the visit did for the pending files. */
  files: string[];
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
/** Where each pending file stands: what is in, what is wanted, and whether the wanted department takes callers tonight. */
export function fileStatus(ctx: Ctx): { file: PendingFile; closed: boolean; needs: { text: string; have: boolean; by: string; tonight: boolean }[] }[] {
  const S = sl(ctx), open = openTonight(ctx).map((d) => d.id);
  return FILES.map((file) => ({ file, closed: S.filesClosed.includes(file.id),
    needs: file.needs.map((n) => ({ text: needText(n), have: (S.files[file.id] ?? []).includes(`${n.dept}:${n.what}`), by: S.fileBy[`${file.id}/${n.dept}:${n.what}`] ?? "", tonight: open.includes(n.dept) })) }));
}
/**
 * Put what a caller supplied on every open file that wants it from this department. Returns a line for each file touched.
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
      else if (tellMissing) out.push(`${f.ref}, ${f.title}: still wants ${needText(n)}. Tonight's visit did not supply it.`);
    }
    if (!touched || !f.needs.every((n) => have.includes(`${n.dept}:${n.what}`))) continue;
    S.filesClosed.push(f.id);
    const names = [...new Set(f.needs.map((n) => S.fileBy[`${f.id}/${n.dept}:${n.what}`] ?? who.name))], mine = names.includes(pl.name);
    const by = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]!;
    ctx.state.flags[`offices.plaque.${f.id}`] = true;
    ctx.enter(`Closed pending file ${f.ref}: ${f.title}`, by, { place: "offices" });
    ctx.notice(`PENDING FILE CLOSED. ${f.ref}, ${f.title}, open since 19${f.ref.slice(3, 5)}, was closed by ${by}. A plaque has gone up in town: ${f.plaque}`, { place: "offices", cause: by, kind: "board" });
    if (mine) pl.articles.push({ id: `ofc-pf-${ctx.state.clock.era}-${f.id}`, name: f.article, worth: paidOf(f.worth), from: "The Offices, pending files",
      docket: `${f.article}. Released to ${pl.name} on the closing of ${f.ref}, ${ctx.when()}. For the mantelpiece. The hatch would pay ${paidOf(f.worth)} cr.` });
    out.push(`${f.ref} is CLOSED${names.length > 1 ? `, by ${by}` : ""}. A plaque goes up in town: ${f.plaque}${mine ? ` Released to you: ${f.article}.` : ""}`);
    if (mine && !who.you) ctx.notice(`Pending file ${f.ref} is closed, and your name is on it. Released to you for the mantelpiece: ${f.article}.`, { place: "offices", cause: by });
  }
  return out;
}
export interface Slice {
  tender: string;
  /** Tonight's department as callers have left it. Cleared at the whistle. */
  night: { shift: number; dept: string; visit: Visit; card: string; opened: boolean } | null;
  inside: boolean;
  log: string[];
  debrief: Debrief | null;
  outTray: { kind: MemoKind; from: string; shift: number }[];
  posted: { kind: MemoKind; target: string; shift: number }[];
  /** Departments whose strongroom you have opened this era. */
  opened: string[];
  history: { shift: number; dept: string; pay: number; charge: number; shownOut: boolean }[];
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
    files: {}, filesClosed: [], fileBy: {}, minutes: {}, minutesAt: -1 }));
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
  const stands = r.given ? `The resolution stands at ${r.tally.map((x) => `${x.name}, ${x.turns}`).join("; ")}.` : r.open ? "No turn has been given on the resolution yet." : `The town's turns on the resolution are given from Monday of week ${AUDIT_WEEK}.`;
  const you = r.doubled ? (r.yours ? ` Your turn is given, for ${r.yours}, and counts double.` : " You have read the drafts: your turn will count double. Give it at the State of the Works.")
    : r.yours ? ` Your turn is given, for ${r.yours}, and counts once.` : " Open the Secretary's strongroom and your turn counts double.";
  return `${stands}${you}${r.drafts ? ` ${E.num(r.drafts, "resident")} ${r.drafts === 1 ? "has" : "have"} read the drafts.` : ""}`;
}
/** Every floor at the door: open or shut, the reason, who caused it, and the one thing the floor asks. One department a floor a week. */
export function floors(ctx: Ctx): FloorState[] {
  const S = sl(ctx), w = ctx.week(), ff = !!ctx.state.flags["offices.firstFloor"], dry = ctx.mod(MOD.basementDry, 0) > 0;
  const charter = ctx.state.notices.find((n) => /winding house/i.test(n.text))?.cause ?? "the town's subscribers";
  const mn = minutes(ctx), open = (floor: string) => floor === "Ground floor" || (floor === "First floor" ? ff : floor === "Second floor" ? w >= SECOND_FROM : basementOpen(ctx));
  const wanting = mn.want.map((d) => `${d.name}${!open(d.floor) ? " (floor shut)" : d.floor === "Basement" || [rotaDept(ctx).id, turnOf("Second floor", Math.max(0, w - SECOND_FROM)).id].includes(d.id) ? " (open tonight)" : ""}`);
  const count = `Minutes: ${mn.have.length} of ${MINUTES.length} folios in${mn.want.length ? `; wanting ${listOf(wanting)}` : ""}.`;
  const byMinutes = mn.done && S.minutesAt >= 0 && ctx.week(S.minutesAt) < AUDIT_WEEK;
  const boardOpen = mn.done || w >= AUDIT_WEEK;
  const out = [
    { floor: "Ground floor", open: true, dept: rotaDept(ctx), why: "Open from day one, every night.", cause: "The Company" },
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
  if (modOn(ctx, k("shelves"))) out.push({ id: "shelves", label: "OPEN SHELVES", text: `Two of ${dept.name}'s files wait on the shelf by the lift.`, cause: causeOf(ctx, k("shelves")) });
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
    ...(dept && FLOOR[dept.floor] ? [{ on: dept.floor !== "Ground floor", label: `${dept.floor.toUpperCase()}, ${FLOOR[dept.floor]!.ask.label}`, text: FLOOR[dept.floor]!.ask.text + (dept.basement && dry ? " The basement is dry tonight: no water stands in rooms 4 and 5." : "") }] : []),
    ...(dept ? knockOns(ctx, dept).map((x) => ({ on: true, label: x.label, text: `${x.text} (${x.cause})` })) : []),
    { on: lamp > 0, label: "LIGHTS", text: lamp > 0 ? `The lights are on: your tender's lamp counts ${lamp} higher tonight.` : "The lights are off: you see by the tender's lamp alone." },
    { on: rough * fr > 1, label: "MACHINES", text: rough > 1 ? `The shutters are open: a machine runs rough in ${Math.round(Math.min(0.9, E.ROUGH * rough * fr) * 100)} turns in 100 on this floor, not ${Math.round(Math.min(0.9, E.ROUGH * fr) * 100)}.`
      : fr > 1 ? `The machines on this floor are not looked after: one runs rough in ${Math.round(Math.min(0.9, E.ROUGH * fr) * 100)} turns in 100, not 33.` : "Machines keep their rounds: one runs rough in a third of turns." },
    { on: basementOpen(ctx), label: "BASEMENT", text: floors(ctx)[3]!.why + (dry ? ` (${causeOf(ctx, MOD.basementDry)})` : "") },
    { on: lost, label: "LOST PROPERTY", text: lost ? "Lost Property is full: a stamp, a punch card and one other thing wait on the shelf by the lift." : "Lost Property is empty: the shelf by the lift is bare." },
  ];
}
function nightOpts(ctx: Ctx, dept?: Dept): E.NightOpts {
  const ko = dept ? knockOns(ctx, dept).map((x) => x.id) : [], floor = dept?.floor;
  return { rough: E.ROUGH * ctx.mod(MOD.machinesRough, 1) * (dept ? FLOOR[dept.floor]?.rough ?? 1 : 1), lampBonus: Math.max(0, Math.round(ctx.mod(MOD.lamp, 0))), publicRounds: floor !== "First floor", book: true, shelf: ctx.mod(MOD.lostProperty, 0) > 0,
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
}

// ---- a visit

export function clockIn(ctx: Ctx, deptId: string): Done {
  const S = sl(ctx), dept = deptById(deptId);
  if (S.inside) return { ok: false, text: ["You are clocked in already."] };
  if (!openTonight(ctx).some((d) => d.id === dept.id)) return { ok: false, text: [`${dept.name} is not open tonight.`] };
  const free = nextBoxFree(ctx, "you");
  if (!free.ok) return { ok: false, text: [free.why] };
  if (!ctx.spendCharge(E.CH_IN, "Offices: clocking in")) return { ok: false, text: [`Clocking in takes ${E.CH_IN} charge.`] };
  takeBox(ctx, "you", dept);
  const opts = nightOpts(ctx, dept), you = E.newPerson("you", S.tender, true, opts.lampBonus);
  const audit = knockOns(ctx, dept).some((x) => x.id === "auditClerk");
  you.boxes = cardOf(dept);
  if (audit) you.boxes = Math.max(4, you.boxes - AUDIT_BOXES);
  if (S.night && S.night.shift === ctx.state.clock.shift && S.night.dept === dept.id) {
    // The relay: the rooms are as the last caller left them, and the watchman is where he had got to.
    const s = S.night.visit;
    s.people = []; s.hunt = []; s.home = null;
    E.join(s, you);
    S.night.card = "";
  } else {
    S.night = { shift: ctx.state.clock.shift, dept: dept.id, visit: newNight(ctx, dept, [you]), card: "", opened: false };
  }
  S.inside = true; S.debrief = null;
  S.log = [`${ctx.when()}. Clocked in at ${dept.name}, ${dept.floor.toLowerCase()}, with the ${S.tender}. Card of ${you.boxes} boxes issued${audit ? ", by the Audit clerk" : ""}.`,
    opts.publicRounds ? "The watchman's book hangs by the lift, and tonight's rounds are on the briefing sheet." : "The watchman's book hangs by the lift. No machine's round is posted on this floor: read its record in the room.",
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
  ctx.enter(`Opened the strongroom in ${dept.name}`, ctx.state.player.name, { place: "offices" });
}
/** Bring the place up to date with a visit played on the model directly (the scripted caller in the check). */
export function sync(ctx: Ctx): void {
  const S = sl(ctx);
  if (!S.inside || !S.night) return;
  watchStrongroom(ctx);
  if (S.night.visit.people.some((q) => q.you && q.out !== null)) settle(ctx);
}
function after(ctx: Ctx, boxesBefore: number, kind: "T" | "W"): void {
  const S = sl(ctx), n = S.night!, p = n.visit.people.find((q) => q.you)!;
  if (boxesBefore > 0 && p.boxes < boxesBefore) n.card += kind;
  watchStrongroom(ctx);
  if (p.out !== null) settle(ctx);
}
export function playTurn(ctx: Ctx, plan: Plan): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit, plans = { [p.name]: { me: plan.me.map((a) => [a[0], a[1]] as E.Act), bot: plan.bot ? ([...plan.bot] as E.BotAct) : null } };
  const errs = E.checkPlans(s, plans);
  if (errs.length) return { ok: false, text: errs };
  const cost = E.turnCharge(s, p, plans[p.name]!);
  if (ctx.state.player.charge < cost) return { ok: false, text: [`A further turn in this room takes ${cost} charge, and you have none.`] };
  const boxes = p.boxes, turn = p.turns + 1, where = s.rooms[p.room]!.name;
  const out = E.resolve(s, plans);
  if (p.boxes === boxes) return { ok: false, text: out };
  ctx.spendCharge(cost, "Offices: a further turn");
  say(ctx, [`TURN ${turn}, ${where}.`, ...out]);
  after(ctx, boxes, "T");
  return { ok: true, text: out };
}
export function walk(ctx: Ctx, to: number | "back", useKey = false): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit, j = to === "back" ? s.rooms[p.room]!.back : to;
  const cost = j === null ? 0 : E.walkCharge(p, j);
  if (ctx.state.player.charge < cost) return { ok: false, text: [`A room you have not been in takes ${cost} charge.`] };
  const boxes = p.boxes;
  const d = E.go(s, [p.name], to, useKey);
  if (!d.ok) return d;
  ctx.spendCharge(cost, "Offices: a new room");
  say(ctx, d.text);
  after(ctx, boxes, "W");
  return d;
}
export type FreeAct = "stow" | "load" | "drop" | "tube" | "tubeBest" | "clock" | "offShelf" | "leave";
export function free(ctx: Ctx, what: FreeAct, id?: string): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit;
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
  if (d.ok) { say(ctx, d.text); if (p.out !== null) settle(ctx); }
  return d;
}

const keeper = (a: E.Art) => a.hands === 2 || E.kindOf(a) === "furniture";

/** Three lines for the docket on what to do differently, taken from what happened, the dearest mistake first. */
export function advise3(s: Visit, p: Person, dept: Dept): string[] {
  const out: string[] = [], shown = p.out === "shown out";
  const lost = p.fell.reduce((n, a) => n + a.value, 0) + (shown ? [...p.pockets, ...p.tender.load].reduce((n, a) => n + a.value, 0) : 0);
  const tubed = Object.values(p.tubed).reduce((n, x) => n + x, 0);
  if (shown && lost > 0) out.push(`You were shown out with ${lost} cr in hand and on the tender, and ${tubed ? `only ${E.num(tubed, "article")} had` : "nothing had"} gone up a tube. A tube takes ${E.tubeOf(s)} from each landing, and what goes up is yours whatever happens after.`);
  if (p.over && !shown) out.push(`Your card filled ${p.overWalks ? "before you reached a lift" : "as you reached the lift"}, and you got out ahead of the watchman. Count the walks to a lift before the last turn: the time card shows them.`);
  if (!p.entered.includes(6)) out.push(`You did not reach the back office, room 6, where about half of what ${dept.name} holds is kept. Straight in and out is ${E.walksOut(s, 6) + 6} walks.`);
  if (p.entered.includes(3) && !p.clocked.length) out.push(`You passed the second landing and did not punch its clock: ${E.clockAddsOf(s)} boxes not drawn. It costs no turn.`);
  for (const j of p.entered) for (const b of E.boxesOf(s.rooms[j]!)) {
    const m = E.missing(s, j, b);
    if (!b.open && m.length === 1 && (b.by.length || b.stamped || j === 6)) out.push(`The seal on the ${b.name} in room ${j} was left one short: it still wanted ${m[0]}.` + (b.wage ? ` Its wage packet of ${b.wage} cr stayed inside.` : "") + " The store off room 2 keeps stamps.");
  }
  if (s.stats.knocks > 0) out.push(`A machine knocked you flat ${s.stats.knocks === 1 ? "once" : `${s.stats.knocks} times`}. Each knock cost a beat, dropped what you held and turned the watchman. ` +
    (dept.floor === "First floor" ? "Nothing is posted on this floor: read a machine's record in the room before working near it, a beat well spent, or bring a tender with a lamp of 3." : "The rounds are posted: keep off the marked spot, or have the tender hold the machine."));
  if (!shown && p.boxes >= 3) {
    const left = E.pending(s).filter((l) => !l.endsWith("nothing left"))[0];
    out.push(`You left with ${p.boxes} boxes unused, each one a turn.` + (left ? ` Still there: ${left}.` : ""));
  }
  if (!shown && !tubed && E.carried(p).some((a) => a.tube && a.hands === 1)) out.push("The tube was not used. Nothing was lost by it tonight, because you walked out; paper sent up from the second landing would also have left your hands free for the back office.");
  const sr = E.strongroomOf(s);
  if (p.entered.includes(6) && sr.open && E.prizeIn(s)) out.push("The strongroom stood open and the prize stayed in it. It takes both hands: empty them onto the tender or up the tube before the last turn.");
  // Then what stayed sealed in rooms walked through, the back office first.
  for (const j of [...p.entered].sort((a, b) => b - a)) for (const b of E.boxesOf(s.rooms[j]!)) {
    const m = E.missing(s, j, b);
    if (b.open || (m.length === 1 && (b.by.length || b.stamped || j === 6))) continue;
    const prize = j === 6 ? E.prizeIn(s) : null;
    out.push(`The ${b.name} in room ${j} stayed sealed, wanting ${m.join(", ")}.` + (b.wage ? ` Its wage packet is ${b.wage} cr.` : "") + (prize ? ` The prize behind it is valued at ${prize.value} cr.` : ""));
  }
  if (!out.length) out.push("Nothing to mark against this visit.");
  return out.slice(0, 3);
}

/** The visit is over: value what came out, pay it, and write the docket. */
export function settle(ctx: Ctx): void {
  const S = sl(ctx), n = S.night;
  if (!n) return;
  const s = n.visit, p = s.people.find((q) => q.you)!, dept = deptById(n.dept), pl = ctx.state.player;
  const shownOut = p.out === "shown out";
  const items: DebriefItem[] = [], memos: MemoKind[] = [], register: string[] = [];
  // The Company pays a tenth of the directory's valuation, item by item, and a tenth of each wage packet.
  const wages = paidOf(p.wages);
  let credits = wages, tape = 0;
  const each = (a: E.Art, via: "tube" | "carried") => {
    if (a.name === "door key") return;
    const value = paidOf(a.value);
    if (a.memo && a.stamped) { S.outTray.push({ kind: a.memo, from: dept.name, shift: ctx.state.clock.shift }); memos.push(a.memo); items.push({ name: `${a.name}, stamped`, value, via, fate: "out-tray" }); return; }
    if (a.name === "punch tape") tape += 1;
    if (keeper(a)) {
      const art: Article = { id: `ofc-${ctx.state.clock.era}-${ctx.state.clock.shift}-${a.id}`, name: a.name, worth: value, from: `The Offices, ${dept.name}`,
        docket: `${a.name}. Out of ${dept.name} by the lift, ${ctx.when()}. Valued at ${a.value} cr in the directory; the hatch pays ${value} cr.` };
      pl.articles.push(art);
      items.push({ name: a.name, value, via, fate: "kept" });
    } else { credits += value; items.push({ name: a.name, value, via, fate: "sold" }); }
  };
  for (const a of p.sent) each(a, "tube");
  if (!shownOut) for (const a of E.carried(p)) each(a, "carried");
  const strongroom = n.opened && !S.opened.includes(dept.id) && E.strongroomOf(s).open;
  if (strongroom) { S.opened.push(dept.id); tape += 2; register.push(`Opened the strongroom in ${dept.name}`); }
  const pay = items.reduce((x, it) => x + it.value, 0) + wages;
  ctx.addCredits(credits, "Offices: a visit");
  pl.punchTape += tape;
  if (pay > S.best && !shownOut) {
    S.best = pay;
    ctx.enter("Most brought out of the Offices in one visit", `${pl.name}, ${pay} cr`, { record: true, place: "offices" });
    register.push(`Most brought out in one visit: ${pay} cr`);
  }
  // Pending files: a paper out of this department is its record; a seal finished here with your name on it is its stamp.
  const out = [...p.sent, ...(shownOut ? [] : E.carried(p))];
  const gotRecord = out.some((a) => a.paper && !a.memo);
  const gotStamp = s.rooms.some((r, j) => E.boxesOf(r).some((b) => b.wants.length > 0 && b.open && !E.missing(s, j, b).length && E.namesOn(s, j, b).includes(p.name)));
  const closedBefore = S.filesClosed.length;
  const files = fileIn(ctx, dept.id, { record: gotRecord, stamp: gotStamp }, { name: pl.name, you: true }, true);
  for (const id of S.filesClosed.slice(closedBefore)) { const f = FILES.find((x) => x.id === id)!; register.push(`Closed pending file ${f.ref}: ${f.title}`); }
  // The Minutes: this department's folio, out by the tube or the lift, is the town's from now on.
  if (out.some(isFolio) && !S.minutes[dept.id]) files.push(...folioIn(ctx, dept, pl.name, true));
  // The Secretary's strongroom: the Audit doubles the turn of whoever opened it. Say so on the docket.
  if (dept.id === "secretary" && n.opened) files.push(`You opened the Secretary's strongroom and read the resolutions in draft. ${resolutionLine(ctx)}`);
  S.debrief = { shift: ctx.state.clock.shift, dept: dept.id, how: E.howLeft(p), shownOut, items, wages, pay, credits, charge: p.charge, turns: p.turns, walks: p.walks,
    boxesLeft: p.boxes, fell: p.fell.map((a) => ({ name: a.name, value: a.value })), tape, strongroom, memos, register, advice: advise3(s, p, dept), files };
  S.history.push({ shift: ctx.state.clock.shift, dept: dept.id, pay, charge: p.charge, shownOut });
  if (S.history.length > 20) S.history.splice(0, S.history.length - 20);
  S.inside = false;
  say(ctx, [shownOut ? `Shown out of ${dept.name}. Wages and what went up the tube are yours: ${pay} cr for ${p.charge} charge.` : `Clocked out of ${dept.name}: ${pay} cr for ${p.charge} charge.`]);
  ctx.notice(shownOut ? `You were shown out of ${dept.name} by the night watchman, keeping ${pay} cr of wages and tubed paper.` : `You brought ${pay} cr out of ${dept.name} for ${p.charge} charge.`, { place: "offices", cause: pl.name });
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
    ctx.notice(`THE MINUTES ARE COMPLETE. The last folio came out of ${dept.name} with ${who}. ${early ? "The Board floor is open from tonight, ahead of the Audit" : "The Board floor has its Minutes"}: the Secretary's Office holds the resolutions in draft.`, { place: "offices", cause: by, kind: "board" });
    ctx.enter("Completed the town's Minutes", by, { place: "offices" });
    lines.push(early ? "The Minutes are complete. The Board floor is open from tonight." : "The Minutes are complete.");
  } else if (!you) ctx.notice(lines[0]!, { place: "offices", cause: who, kind: "board" });
  return lines;
}
/** Sell something carried home from the Offices at the gatehouse hatch, for its valuation. */
export function sell(ctx: Ctx, id: string): boolean {
  const pl = ctx.state.player, i = pl.articles.findIndex((a) => a.id === id);
  if (i < 0 || pl.articles[i]!.kept) return false;
  const [a] = pl.articles.splice(i, 1);
  ctx.addCredits(a!.worth, "Offices: sold at the hatch");
  return true;
}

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
  if (book.turned(who)) return who === "you" ? "Your turn on the mains this week is given, and the order counts as your turn. Post it from Monday." : "Their turn on the mains this week is given.";
  if (ctx.state.clock.shift % 21 === 20) return "The count closed at Sunday 22.00, and the order counts as a turn. Post it from Monday.";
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
  S.posted.push({ kind: form.kind, target: target.label, shift: ctx.state.clock.shift });
  if (S.posted.length > 12) S.posted.splice(0, S.posted.length - 12);
  const crew = ctx.crew(ctx.state.player.crewId)?.name ?? "your Branch";
  ctx.notice(`MEMO, ${MEMO[form.kind].title}: ${target.label}. Stamped in ${form.from} and posted by ${crew}. ${MEMO[form.kind].does}`, { place: "offices", cause: ctx.state.player.name, kind: "board" });
  const [main, setting] = target.id.split(":");
  ctx.emit(EV.memo, { who: "you", kind: form.kind, target: target.id, label: target.label, main: form.kind === "mainsOrder" ? main : undefined, setting: form.kind === "mainsOrder" ? setting : undefined, crewId: ctx.state.player.crewId });
  return { ok: true, text: [`Posted: ${MEMO[form.kind].title}, ${target.label}.`] };
}

// ---- the whistle

/** How often a clerk's visit leaves something for the town: in a visit that was not cut short, the chance of each. Set against scripts/works-offices-check.ts. */
export const CLERK = { record: 0.07, seal: 0.25, folio: 0.1, memo: 0.3 };
/**
 * Who calls at night. Only an understudy who looks in at this whistle (ctx.present) calls, and then as a person would: one
 * visit at most, on the floors open to anyone tonight, for one whistle's charge or less. A clerk who looks in calls most
 * times; anyone else now and then. Set so that a town of 24 sees about the callers it saw before presence was counted.
 */
export const CALLER = { clerk: 0.9, other: 0.2, chargeFrom: 17, chargeSpread: 6 };
const FOUND = ["a ledger page", "two routing slips", "a blueprint", "a desk lamp", "a tin of tea and a timetable fragment", "a hat stand", "a brass inkstand", "three reels of punch tape", "a wall clock"];
/** The shift a Branch last posted a memo: the board has one frame for each Branch, one memo a whistle. */
function frames(S: Slice): Record<string, number> { return (S.frames ??= {}); }

export function whistle(ctx: Ctx): void {
  const S = sl(ctx), st = ctx.state;
  if (S.era !== st.clock.era) { S.era = st.clock.era; S.opened = []; S.best = 0; S.files = {}; S.filesClosed = []; S.fileBy = {}; S.minutes = {}; S.minutesAt = -1; }
  // Anyone still inside at the whistle is shown out with the day shift: wages and the tube are kept, hands are not.
  if (S.inside && S.night) {
    const p = S.night.visit.people.find((q) => q.you && q.out === null);
    if (p) {
      p.out = "shown out"; p.fell.push(...p.hands); p.hands = [];
      say(ctx, ["The whistle. The day shift came in and you were shown out with what the tube had taken."]);
      settle(ctx);
      if (S.debrief) S.debrief.how = "shown out at the whistle, with the day shift";
    }
    S.inside = false;
  }
  S.night = null;
  // The other callers: the neighbours who look in at this whistle and choose the Offices. The die says how it went.
  const rnd = ctx.rng("offices.callers"), open = openTonight(ctx);
  let went = 0;
  for (const r of st.residents) {
    if (r.isPlayer || !ctx.present(r.id)) continue;
    if (rnd() > (r.habit === "clerk" ? CALLER.clerk : CALLER.other)) continue;
    // The visit takes the caller's next box, as the person's does, and not when their machine is at a hearing then.
    if (!nextBoxFree(ctx, r.id).ok) continue;
    went += 1;
    // Two callers in three keep to the ground floor; the rest go wherever is open.
    const dept = rnd() < 0.67 ? open[0]! : open[Math.floor(rnd() * open.length)]!;
    takeBox(ctx, r.id, dept);
    const die = 1 + Math.floor(rnd() * 6), charge = CALLER.chargeFrom + Math.floor(rnd() * CALLER.chargeSpread);
    // What came out, valued as the directory values it; the Company pays a tenth of that, as it pays the person.
    let pay: number, text: string, shownOut = false;
    if (die === 1) {
      shownOut = true; pay = paidOf(30 + Math.floor(rnd() * 90));
      text = `${r.name} was shown out of ${dept.name} by the night watchman, with ${pay} cr of paper already up the tube.`;
    } else if (die <= 4) {
      pay = paidOf(280 + Math.floor(rnd() * 260));
      text = `${r.name} brought ${FOUND[Math.floor(rnd() * FOUND.length)]} out of ${dept.name}: ${pay} cr for ${charge} charge.`;
    } else if (die === 5) {
      pay = paidOf(460 + Math.floor(rnd() * 220));
      text = `${r.name} finished a seal in ${dept.name} and drew the wage packet: ${pay} cr in all for ${charge} charge.`;
    } else {
      pay = paidOf(720 + Math.floor(rnd() * 280));
      const prize = dept.gen.prizes[Math.floor(rnd() * dept.gen.prizes.length)]!;
      text = `${r.name} opened the strongroom in ${dept.name} and walked the ${prize} out by the lift: ${pay} cr for ${charge} charge.`;
      const n = ctx.count(DEED.strongroom(dept.id), r.id);
      ctx.enter(`Opened the strongroom in ${dept.name}`, r.name, { place: "offices" });
      ctx.emit(EV.strongroom, { who: r.id, dept: dept.id });
      if (n === 1) text += " The first this era.";
    }
    // The board carries the first caller of the shift and every strongroom; the rest are on the Offices' own list.
    if (went === 1 || die === 6) ctx.notice(text, { cause: r.name, place: "offices", kind: "board" });
    ctx.emit(EV.visit, { who: r.id, pay, charge, shownOut, dept: dept.id });
    // What a clerk's visit does for the town's paperwork, by name: a record or a seal for a pending file, a folio of the Minutes, a memo.
    const aside = [rnd(), rnd(), rnd(), rnd()];
    if (!shownOut) {
      const lines = fileIn(ctx, dept.id, { record: aside[0]! < CLERK.record, stamp: die >= 5 && aside[0]! < CLERK.seal }, { name: r.name, you: false });
      if (lines.length) text += ` ${lines.filter((l) => !/CLOSED/.test(l)).join(" ")}`.trimEnd();
      if (MINUTES.includes(dept.id) && !S.minutes[dept.id] && aside[1]! < CLERK.folio) { folioIn(ctx, dept, r.name, false); text += ` With it, a folio of the Minutes.`; }
      // A memo goes up in the caller's Branch's frame, which takes one a whistle, as the person's does.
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
  if (S.callers.length > 12) S.callers.splice(0, S.callers.length - 12);
  if (ctx.day() === 0 && ctx.whistle() === 0) {
    const ds = openTonight(ctx);
    ctx.notice(`The Offices open at night this week: ${ds.map((d) => `${d.name} (${d.floor.toLowerCase()})`).join(", ")}. ${KNOWN[ds[0]!.id]?.text ?? ""}`, { place: "offices", cause: "The Company", kind: "board" });
  }
}

// ---- the docket

/**
 * What a careful caller alone brings out, from scripts/works-offices-check.ts: about 500 cr valued, for 21 charge, which the
 * Company pays at a tenth. Printed on the briefing sheet and the docket.
 */
export const TYPICAL = { valued: 500, pay: paidOf(500), most: paidOf(700), charge: 21, perCharge: 30 * HATCH };
/** A strongroom's wage packet and prize, valued, for the docket. */
const STRONGROOM_VALUED = { wage: 140, prize: 520 };

export function docket(ctx: Ctx): DocketLine[] {
  const S = sl(ctx), out: DocketLine[] = [], dept = rotaDept(ctx), p = me(ctx);
  if (p && S.night) {
    const w = E.walksOut(S.night.visit, p.room);
    out.push({ span: "tonight", text: `You are clocked in at ${deptById(S.night.dept).name}: ${E.num(p.boxes, "box")} left, ${E.num(w, "walk")} to a lift.`, pay: `${paidOf(E.pay(p))} cr safe so far at the hatch`, mark: p.boxes <= w + 1, go: { place: "offices" } });
  } else {
    // What the department holds tonight and what a visit has brought this caller, not a rate: a first visit brings out little of it.
    const listed = preview(ctx, dept).rooms.reduce((n, r) => n + r.listed, 0), last = S.history[S.history.length - 1];
    out.push({
      span: "tonight", go: { place: "offices" },
      text: `The Offices: ${dept.name} is open tonight. ${E.CH_IN} charge to clock in and ${E.CH_ROOM} for each room you have not been in: about ${TYPICAL.charge} charge to reach the back office and come out.`,
      pay: `The directory lists about ${listed} cr, and the hatch pays a tenth of a valuation: about ${paidOf(listed)} cr for the lot. You keep what you carry out or send up a tube. ${last ? `Your last visit brought out ${last.pay} cr for ${last.charge} charge.` : "Expect little of it on a first visit."}`,
    });
  }
  if (!S.opened.includes(dept.id)) {
    const first = (ctx.state.counts[DEED.strongroom(dept.id)] ?? []).length === 0;
    out.push({ span: "week", text: `Open the strongroom in ${dept.name} before Monday` + (first ? ": nobody has yet." : "."), pay: `its wage packet (about ${paidOf(STRONGROOM_VALUED.wage)} cr), the prize (about ${paidOf(STRONGROOM_VALUED.prize)} cr at the hatch), 2 punch tape, the Register`, go: { place: "offices" } });
  }
  if (basementOpen(ctx) && !p) out.push({ span: "tonight", text: "The basement is open: the Boiler House holds the mains' files.", pay: `articles valued at ${valuedAt(BASEMENT)} for each 100 on the ground floor, by one lift only; form M-7 (mains order)`, go: { place: "offices", sub: "boiler" } });
  if (!p) {
    const mn = minutes(ctx), fl = floors(ctx), openIds = fl.filter((f) => f.open).map((f) => f.dept.id), w = mn.want.find((d) => openIds.includes(d.id));
    if (!fl[4]!.open && w) out.push({ span: "week", text: `The Minutes want the folio in ${w.name}, open tonight. The town has ${mn.have.length} of ${MINUTES.length}.`, pay: "With all six in, the Board floor opens ahead of the Audit", go: { place: "offices", sub: w.id } });
    if (fl[4]!.open && !resolution(ctx).doubled) out.push({ span: "week", mark: true, text: "The Board floor is open. The Secretary's strongroom holds the resolutions in draft.", pay: `Your turn on the resolution counts double; articles valued at ${valuedAt(deptById("secretary"))} for each 100 on the ground floor`, go: { place: "offices", sub: "secretary" } });
  }
  if (!p) {
    const next = fileStatus(ctx).find((f) => !f.closed && f.needs.some((n) => !n.have && n.tonight));
    if (next) out.push({ span: "week", text: `Pending file ${next.file.ref}, ${next.file.title}: wants ${next.needs.filter((n) => !n.have).map((n) => n.text).join(", and ")}.`, pay: `a plaque in town, the ${next.file.article}, the Register`, go: { place: "offices" } });
  }
  for (const f of S.outTray.slice(0, 2)) out.push({ span: "yours", text: `A stamped ${E.FORMS[f.kind]} is in your out-tray.`, pay: MEMO[f.kind].does, mark: true, go: { place: "offices", sub: "out-tray" } });
  return out;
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

/** `#offices/demo`: a visit in progress on turn 4, in the back office, with the watchman and two machines in the room. Spends nothing. */
export function demo(ctx: Ctx): void {
  const S = sl(ctx);
  if (S.inside) return;
  const dept = rotaDept(ctx), [layout, night] = seeds(ctx, dept), opts = nightOpts(ctx);
  const you = E.newPerson("you", "fixer", true, opts.lampBonus);
  const s = E.newVisit(night, E.genDepartment(layout, night, dept.gen), [you], opts);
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
