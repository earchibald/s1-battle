/**
 * The yard's rules: lines, claims, weekly hearings, Company counter-claims, the bench and strays at the lines.
 * DOM-free. Everything here runs headless under Node.
 */
import { EV, MOD } from "../../core/keys";
import { GOOD_LABEL, GOODS, SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type DocketLine, type Fixture, type Good, type Stray, type Want, type WorksLine } from "../../core/types";
import { DAYS, WHISTLES, absShift, hashStr } from "../../core/world";
import { CLASSES, type ClassLetter, type Fighter, type FightResult, type Kind } from "../../engine/api";
import { fit as fitEngine, legalBuild } from "../../engine/bench";
import { PRINTED, printedOf, printedPattern, printedWords, type Printed } from "../../engine/printed";
// The yard and the Audit are one owner's: the card reads the class of the Audit's next unit.
import { TUNE as AUDIT_TUNE, MARCH_FROM as AUDIT_MARCH_FROM, filedAt, sealsAt, unitClass } from "../../systems/audit/rules";

export const ID = "lines";
/** Charge to file a sealed claim. */
export const CLAIM_CHARGE = 12;
/** Credits to file a sealed claim: the Company's transfer fee. It goes back with the charge if the claim falls void. */
export const CLAIM_FEE = 300;
/** Charge for a practice bout at the bench. */
export const PRACTICE_CHARGE = 3;
/** Charge to fight a stray denned at a line. */
export const STRAY_CHARGE = 9;
/** The docket for a hearing closes this many shifts before its whistle; entries are sealed then. */
export const CLOSE = 3;
/**
 * The shed's machine (8 brass) works below and on the floors. It cannot file a claim or keep a line: a crew's second
 * machine at a hearing is a crew-mate's, got by asking (neighbours.md, "Hours and fights").
 */
export const SHED_BRASS = 8;
export const SCOUT_TAPE = 1;
/** A machine stands for this many crew-mates' claims a week (neighbours.md, "Filing"). */
export const STANDS_A_WEEK = 1;
/** Chance a present understudy files a claim at a whistle it looks in: one who keeps machines, and anyone else. */
export const FILE_KEEPER = 0.4;
export const FILE_OTHER = 0.12;
/** A present understudy asks a crew-mate to stand when the mate's machine is at least this much the better. */
export const ASK_MARGIN = 0.08;
/**
 * The neighbours go to the bench. An understudy that looks in after its machine lost a hearing, or with a claim standing
 * against a line its machine keeps (the Audit's posted unit among them, until its entries seal), tries the Company's printed patterns (works/engine/printed.ts: the three of its own
 * kind it does not carry, and the stock pattern of one other kind drawn by seed) against the opposing machine as it last
 * fought in public, and fits the best if that betters what it has by `margin` in the form guide's trial fights. One
 * refit a week each, and one understudy goes to the bench a whistle. `mode` is for the measuring scripts: "random" is the
 * rule this replaced (three times in ten after a loss, a random kind), "none" no refits at all.
 */
export const BENCH_TUNE: { mode: "bench" | "random" | "none"; margin: number } = { mode: "bench", margin: 0.08 };
/** The rule BENCH_TUNE replaced, kept for measuring against: the chance a sore understudy changed to a random kind. */
export const REFIT_AFTER_LOSS = 0.3;
/** An understudy's refit at the bench, kept on the slice by resident id: what it fitted, against what, and the figures. */
export interface Refit {
  /** Absolute shift it was fitted (era and shift), and the week key (one refit a week). */
  abs: number;
  week: string;
  /** The kind and printed pattern before and after. */
  was: Kind;
  wasPattern: Printed | null;
  kind: Kind;
  pattern: Printed;
  /** The opposing machine it was tried against, in words ("your TIN OPENER (saw)"), and its owner ("company" for a gang). */
  against: string;
  vsWho: string;
  /** The form guide's figure against that machine before and after. */
  p0: number;
  p1: number;
}
/** The entry for a line whose keeper was stood down and nobody put a machine in its place: a claim on it walks over. */
export const NO_MACHINE = "NO MACHINE STOOD";
/** {who, lineId, hearing} the player filed a sealed claim. Goals ticks its Induction row on it; the Tote prices the new hearing. */
export const EV_CLAIM = "lines.filed";
/** Chance a hearing fought with a flame lance leaves the line alight, and the shifts it then makes half. */
export const FIRE_CHANCE = 0.3;
export const FIRE_SHIFTS = 2;

export type Machine = "bench" | "shed";

/** An ask to one crew-mate to stand their machine in place of the filer's, open until the docket closes. */
export interface Ask {
  /** The slip's id, as posted with EV.ask. */
  id: string;
  /** The crew-mate asked. */
  to: string;
  /** Absolute whistle the ask lapses at: the docket's close. */
  until: number;
  /** The fixture id the slip names (`ref`). */
  ref: string;
  state: "open" | "done" | "left" | "lapsed";
}

export interface Claim {
  id: string;
  lineId: string;
  /** Crew id, or "company" for a counter-claim. */
  crewId: string;
  /** Resident id of whoever filed ("you" for the player), or "company". Their charge and fee paid for it. */
  who: string;
  /** Resident whose machine is the entry: the filer's own, or the crew-mate who pressed Stand. */
  entrant?: string;
  ask?: Ask;
  /** A Company counter-claim's class. */
  grade?: ClassLetter;
  hearing: number;
  filed: number;
  fixtureId?: string;
  /** Charge the player paid, refunded if the claim falls void. */
  paid?: number;
  /** Credits the filer (person or understudy) paid from their own purse as the transfer fee, 0 on the free claim; refunded to them if the claim falls void. */
  fee?: number;
}

/** One settled duel, kept for the board (results and replays). */
export interface Bout {
  id: string;
  lineId: string;
  shift: number;
  era: number;
  a: Fighter;
  b: Fighter;
  seed: number;
  aCrew: string;
  bCrew: string;
  winner: "a" | "b" | null;
  seconds: number;
  reason: string;
  /** The claimant won and took the line (fastest winner). */
  took: boolean;
  yours: boolean;
  kind: "hearing" | "practice" | "stray";
}

export interface Slice {
  claims: Claim[];
  board: Bout[];
  /**
   * Every understudy's own machine, by resident id, with the printed pattern of its kind it carries (works/engine/printed.ts;
   * none: the stock pattern). The person's is `state.player.bot`.
   */
  machines: Record<string, { name: string; kind: Kind; pattern?: Printed }>;
  /**
   * Who keeps each crew-held line, by line id: the resident whose machine took it, until its owner stands it down
   * ("" then) or a crew-mate puts their own machine in its place by their own press.
   */
  keptBy: Record<string, string>;
  /** The right of reply: a line a crew lost to another crew at a hearing, by line id, with when. */
  lost: Record<string, { crewId: string; to: string; at: number }>;
  /** The week (era.week) each resident's machine last stood for a crew-mate's claim. */
  stoodFor: Record<string, string>;
  /** Understudies whose machine lost its last hearing: they may go to the bench when next they look in. */
  sore: Record<string, number>;
  /** The machine that beat each sore understudy's, as it fought. */
  soreVs?: Record<string, Packed>;
  /** Each understudy's last refit at the bench. */
  refits?: Record<string, Refit>;
  /**
   * When each resident's machine last fought in public (absolute shift; a fight another place settles after the yard in
   * the same whistle, such as the Tote's on the town ground, counts half a shift later), and the machine as it fought:
   * its kind and the printed pattern it carried, or its own build (the person's).
   */
  fought?: Record<string, number>;
  seenAs?: Record<string, { name: string; kind: Kind; pattern?: Printed | null; build?: unknown }>;
  /** The question each understudy last put to the bench (its machine and the opposing one), so it is not put twice. */
  asked?: Record<string, string>;
  /** The residents whose day-sheet box a fixture has taken, by fixture id (visit.md: a machine at a hearing has that whistle's box). */
  boxed?: Record<string, string[]>;
  /** Cached win chances, by pair key. */
  form: Record<string, number>;
  shed: { name: string; kind: Kind } | null;
  /** Scouting reports on the crews' boards, by line id: the hearing it reads, the crew whose board it is on, who bought it. */
  scouted: Record<string, { H: number; crewId: string; by: string }>;
  /** Highest class index each machine has beaten (-1 none). */
  cert: Record<Machine, number>;
  bouts: number;
  /** Company counter-claim decided for line id at hearing shift. */
  counter: Record<string, number>;
  stats: { filed: number; won: number; lost: number; defended: number; fell: number };
  /** Lines alight, by line id: when it caught, when it is out, what lit it, and whether it has had its chance to spread. */
  fires?: Record<string, { from: number; until: number; by: string; spread: boolean }>;
  /** The Audit: which of your machines you have stood for a Company claim, by the claim's fixture id. */
  stands?: Record<string, Machine>;
  /** The era in which claims between crews were struck off for the Audit. */
  oneSide?: number;
  /** Hearings re-timed by a stamped form T-4, by line id: the weekly hearing at `from` is heard at `to`. */
  retimed?: Record<string, { from: number; to: number; by: string }>;
  /** The printed hour of each line whose keeper has set a new one, by line id: it goes back up when the line returns to its gang. */
  printedHour?: Record<string, { day: number; whistle: number }>;
  /** The week (era.week) each line's hour was last set, by line id: once a week. */
  hourSet?: Record<string, string>;
  /** The week (era.week) each crew with no line last filed its free claim, by crew id. */
  free?: Record<string, string>;
  /** Lines a crew has lost this era, by line id: the crew and when. A member may pin winning it back (a want). */
  gone?: Record<string, { crewId: string; at: number }>;
  demo?: boolean;
  graded?: boolean;
}

export const KIND_NOTE: Record<Kind, string> = {
  saw: "A blade on an arm. Steady damage in contact, and it throws both machines about. A sound first machine.",
  hammer: "One heavy blow and a stun, then a long wind-up before the next. Best against a machine already pinned.",
  grabber: "Jaws that take hold, crush and drag. Wins by hauling the other machine to the pit.",
  flipper: "A pneumatic plate. Little damage of its own; the landing and the walls do the work. Long recharge.",
  spinner: "A whole-body spinner. Hits hardest on first contact and is unsteady after it.",
  torch: "A flame lance. Burns from a distance and keeps burning. Poor at close quarters.",
  ram: "A wedge on a heavy chassis. Pushes the other machine about and pins it to the wall.",
};

const MACHINE_NAMES = ["BACK SCRATCHER", "SLOW KETTLE", "LANTERN JAW", "NIGHT SOIL", "OLD RELIABLE", "TALLY MAN", "FOUR BY TWO", "GREASE MONKEY", "BRASS NECK", "TIDE MARK",
  "COAL HOLE", "PIT PROP", "STAIR ROD", "WET WEEK", "MANGLE", "BOOT JACK", "SPARE KEY", "TOAST RACK", "COPPER KNOB", "DRAUGHT EXCLUDER", "OVEN DOOR", "CHIP PAN", "HOD", "DUMB WAITER"];
/** The machines the book's week in a town of six names (neighbours.md). */
const BOOK_MACHINES: Record<string, { name: string; kind?: Kind }> = { mara: { name: "BRADAWL" }, tab: { name: "DOORSTOP", kind: "ram" }, pim: { name: "SLOW COACH" }, len: { name: "FLATIRON" } };

export function slice(ctx: Ctx): Slice {
  const s = ctx.place<Slice>(ID, () => newSlice(ctx));
  // A stub slice: fill what is missing.
  s.claims ??= []; s.board ??= []; s.machines ??= {}; s.keptBy ??= {}; s.lost ??= {}; s.stoodFor ??= {}; s.sore ??= {}; s.form ??= {}; s.shed ??= null;
  s.scouted ??= {}; s.cert ??= { bench: -1, shed: -1 }; s.bouts ??= 0; s.counter ??= {};
  s.stats ??= { filed: 0, won: 0, lost: 0, defended: 0, fell: 0 };
  if (Object.keys(s.machines).length < (ctx.state.residents?.length ?? 1) - 1) s.machines = { ...newMachines(ctx), ...s.machines };
  if (!s.graded) { s.graded = true; regrade(ctx); }
  return s;
}
/**
 * Gangs by distance from the yard, as the book has them: A and B near the yard, C and D at a district's edge, E to G
 * further out, and one H on the far side, so some lines are plainly beyond a stock machine. Run once per town.
 */
function regrade(ctx: Ctx): void {
  const districts = [...new Set(ctx.state.lines.map((l) => l.district))];
  ctx.state.lines.forEach((l) => {
    const di = districts.indexOf(l.district), li = Math.max(0, ["A", "B", "C"].indexOf(l.id.split("-")[1] ?? "A"));
    l.gang.grade = CLASSES[Math.min(7, Math.round(di * 1.67) + li)];
  });
}
function newSlice(ctx: Ctx): Slice {
  return {
    claims: [], board: [], machines: newMachines(ctx), keptBy: {}, lost: {}, stoodFor: {}, sore: {}, form: {}, shed: null, scouted: {},
    cert: { bench: -1, shed: -1 }, bouts: 0, counter: {}, stats: { filed: 0, won: 0, lost: 0, defended: 0, fell: 0 },
  };
}
/** Every understudy's own 60-point machine: a stock pattern of a kind drawn for the house, under a name of its own. */
function newMachines(ctx: Ctx): Slice["machines"] {
  const out: Slice["machines"] = {};
  const st = ctx.state, used = new Set<string>();
  for (const r of st.residents ?? []) {
    if (r.isPlayer || r.id === "you") continue;
    const h = hashStr(`${st.seed}:machine:${r.id}`);
    const book = BOOK_MACHINES[r.name];
    let name = book?.name ?? MACHINE_NAMES[h % MACHINE_NAMES.length]!;
    for (let k = 1; used.has(name) && k < MACHINE_NAMES.length; k++) name = MACHINE_NAMES[(h + k) % MACHINE_NAMES.length]!;
    used.add(name);
    out[r.id] = { name, kind: book?.kind ?? ctx.engine.kinds[(h >>> 8) % ctx.engine.kinds.length]! };
  }
  return out;
}

// ---------------------------------------------------------------- time

/** The first shift after `s` at a weekly hour. */
function hourAfter(hour: { day: number; whistle: number }, s: number): number {
  const off = hour.day * SHIFTS_PER_DAY + hour.whistle;
  let H = s - (((s % SHIFTS_PER_WEEK) + SHIFTS_PER_WEEK) % SHIFTS_PER_WEEK) + off;
  if (H <= s) H += SHIFTS_PER_WEEK;
  return H;
}
/** The line's next hearing after shift `s` at its weekly hour, or at the hour its keeper has set once that is in force. */
export function hearingAfter(line: WorksLine, s: number): number {
  const H = hourAfter(line.hearing, s), p = line.hearingNext;
  return p && (H >= p.from || s >= p.from - 1) ? hourAfter(p, Math.max(s, p.from - 1)) : H;
}
/**
 * The march's answer in kind (keeper three, R3): while the Company is up from the gate, a line the Audit has taken back
 * answers a claim at any whistle, heard three whistles after it is filed, as the Audit's own claims are. Lines the gangs
 * have held all era keep their weekly hearing. `daily` is a switch for the measuring scripts.
 */
export const MARCH_TUNE = { daily: true };
export function heardDaily(ctx: Ctx, line: WorksLine): boolean {
  if (!MARCH_TUNE.daily || line.holder || !march(ctx)) return false;
  const plates = (ctx.state.places as Record<string, { plates?: Record<string, unknown> } | undefined>).audit?.plates;
  return !!plates && typeof plates === "object" && Object.prototype.hasOwnProperty.call(plates, line.id);
}
/** The line's next hearing after shift `s`, as the calendar has it: the weekly hour, or the hour a re-timing moved it to. */
export function nextHearing(ctx: Ctx, line: WorksLine, s: number): number {
  if (heardDaily(ctx, line)) return s + 1;
  const H = hearingAfter(line, s);
  const r = slice(ctx).retimed?.[line.id];
  if (r && s < r.to && (H === r.from || s >= r.from)) return r.to;
  return H;
}
/** The hearing a claim filed now would be heard at (the docket closes CLOSE shifts before it), or null past the era's end. */
export function fileableHearing(ctx: Ctx, line: WorksLine): number | null {
  const H = nextHearing(ctx, line, ctx.state.clock.shift + CLOSE - 1);
  return H < SHIFTS_PER_ERA ? H : null;
}
export function hourLabel(ctx: Ctx, s: number): string {
  const now = ctx.state.clock.shift;
  const dayName = DAYS[ctx.day(s)];
  const sameWeek = ctx.week(s) === ctx.week(now);
  const prefix = s >= now && s - now < SHIFTS_PER_DAY && ctx.day(s) === ctx.day(now) ? "today" : sameWeek ? dayName : `${dayName} wk ${ctx.week(s)}`;
  return `${prefix} ${WHISTLES[ctx.whistle(s)]}`;
}
export function lineHour(line: WorksLine): string { return `${DAYS[line.hearing.day]}s ${WHISTLES[line.hearing.whistle]}`; }
/** "Saturdays 22.00", or "Saturdays 22.00, then Thursdays 14.00 from Monday wk 4" while a new hour waits for its week. */
export function lineHourText(ctx: Ctx, line: WorksLine): string {
  const p = line.hearingNext;
  return p ? `${lineHour(line)}, then ${DAYS[p.day]}s ${WHISTLES[p.whistle]} from Monday wk ${ctx.week(p.from)}` : lineHour(line);
}

// ---------------------------------------------------------------- the hearing hour, set by the keeper (lines.md)

/**
 * The resident whose machine keeps a line sets the day and whistle of its weekly hearing (lines.md, "Keeping a line"). The
 * new hour is in force from the Monday after the week of the line's open hearing, the last one a claim can be filed on now,
 * so nothing already filed, scouted, re-timed or priced at the Tote moves. Once a week for each line, and not for a week of
 * the Audit's march, when no hearing between crews is held. When the line goes back to its gang, the printed hour goes back
 * up. Understudies keep the hour they find.
 */
export function hourFrom(ctx: Ctx, line: WorksLine): number {
  const now = ctx.state.clock.shift, H = fileableHearing(ctx, line);
  return (Math.floor(Math.max(now, H ?? now) / SHIFTS_PER_WEEK) + 1) * SHIFTS_PER_WEEK;
}
export function canSetHour(ctx: Ctx, line: WorksLine, who = "you"): { ok: boolean; why: string; from: number } {
  const from = hourFrom(ctx, line);
  const no = (why: string) => ({ ok: false, why, from });
  if (!line.holder || keeperOf(ctx, line) !== who) return no("The hour is set by the resident whose machine keeps the line.");
  if (march(ctx) || from >= AUDIT_MARCH_FROM) return no("No hearing between crews is held in the Audit's march, and the gates return every line to its gang.");
  if (slice(ctx).hourSet?.[line.id] === weekKey(ctx, ctx.state.clock.shift)) return no(`Line ${line.id}'s hour has been set once this week.`);
  return { ok: true, why: "", from };
}
export function setHour(ctx: Ctx, lineId: string, day: number, whistle: number, who = "you"): { ok: boolean; why: string } {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line) return { ok: false, why: "No such line." };
  if (!(day >= 0 && day < 7 && whistle >= 0 && whistle < 3)) return { ok: false, why: "No such hour." };
  const can = canSetHour(ctx, line, who);
  if (!can.ok) return can;
  const now = line.hearingNext ?? line.hearing;
  if (now.day === day && now.whistle === whistle) return { ok: false, why: `Line ${line.id} is heard ${DAYS[day]}s ${WHISTLES[whistle]} already.` };
  const sl = slice(ctx);
  (sl.printedHour ??= {})[line.id] ??= { ...line.hearing };
  (sl.hourSet ??= {})[line.id] = weekKey(ctx, ctx.state.clock.shift);
  line.hearingNext = { day, whistle, from: can.from };
  const by = whoName(ctx, who), H = fileableHearing(ctx, line);
  const open = H !== null && H < can.from ? ` Its hearing ${hourLabel(ctx, H)} stands as it is.` : "";
  ctx.notice(`${by} sets Line ${line.id}'s hearing to ${DAYS[day]}s ${WHISTLES[whistle]} from Monday wk ${ctx.week(can.from)}.${open}`, { cause: by, place: ID, kind: "board" });
  return { ok: true, why: "" };
}
/** At each whistle: a new hour whose week has opened becomes the line's hour; a line back with its gang has its printed hour. */
function tendHours(ctx: Ctx): void {
  const sl = slice(ctx), now = ctx.state.clock.shift;
  for (const line of ctx.state.lines) {
    const p = line.hearingNext;
    if (!line.holder) {
      delete line.hearingNext;
      const printed = sl.printedHour?.[line.id];
      if (printed) { line.hearing = { ...printed }; delete sl.printedHour![line.id]; }
    } else if (p && now >= p.from) {
      line.hearing = { day: p.day, whistle: p.whistle };
      delete line.hearingNext;
    }
  }
}
export function mmss(sec: number): string { const s = Math.round(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }

// ---------------------------------------------------------------- classes and entries

export function classIdx(c: ClassLetter): number { return CLASSES.indexOf(c); }
export function shiftClass(c: ClassLetter, n: number): ClassLetter { return CLASSES[Math.max(0, Math.min(CLASSES.length - 1, classIdx(c) + n))]; }
/** The shift applied to every gang's posted class, and the causes. */
export function classShift(ctx: Ctx): { n: number; causes: string[] } {
  const n = Math.round(ctx.mod(MOD.gangClass, 0));
  const causes = (ctx.state.mods ?? []).filter((m) => m.key === MOD.gangClass && m.value).map((m) => `${m.cause.replace(/\.$/, "")} (${m.value > 0 ? "+" : ""}${m.value})`);
  return { n, causes };
}
export function postedClass(ctx: Ctx, line: WorksLine): ClassLetter { return shiftClass(line.gang.grade, classShift(ctx).n); }

export function crewName(ctx: Ctx, crewId: string | null): string {
  if (!crewId || crewId === "company") return "the Company";
  return ctx.crew(crewId)?.name ?? crewId;
}
export function whoName(ctx: Ctx, who: string): string {
  if (who === "company") return "the Company";
  if (who === "you") return ctx.state.player.name;
  return ctx.resident(who)?.name ?? who;
}

export function machineOf(ctx: Ctx, m: Machine): { name: string; kind: Kind; build?: unknown } {
  const sl = slice(ctx);
  if (m === "shed" && sl.shed) return sl.shed;
  return ctx.state.player.bot as { name: string; kind: Kind; build?: unknown };
}
export function playerFighter(ctx: Ctx, m: Machine = "bench"): Fighter {
  const mm = machineOf(ctx, m);
  const kind = (ctx.engine.kinds.includes(mm.kind) ? mm.kind : "saw") as Kind;
  const f = ctx.engine.stock(kind, { id: `you-${m}`, name: mm.name, owner: "you" });
  // Only a sheet the yard clerk would pass goes to a fight; anything else stands as the stock pattern of its kind.
  if (mm.build !== undefined && mm.build !== null && legalBuild(mm.build)) f.build = mm.build;
  else delete f.build;
  return f;
}
export function gangFighter(ctx: Ctx, line: WorksLine, cls: ClassLetter, tag = "gang"): Fighter {
  return ctx.engine.company(line.gang.kind, cls, { id: `${tag}-${line.id}`, name: line.gang.name });
}

// ---------------------------------------------------------------- residents' machines

/** A resident's crew: the person's from the player record, an understudy's from their card. */
export function crewOf(ctx: Ctx, who: string): string | undefined {
  return who === "you" ? ctx.state.player.crewId : ctx.resident(who)?.crewId;
}
/** A resident's crew-mates, never themselves. */
export function matesOf(ctx: Ctx, who: string): string[] {
  const crew = crewOf(ctx, who);
  return (ctx.crew(crew ?? "")?.members ?? []).filter((id) => id !== who);
}
/** A resident's own machine: the person's on the bench, or an understudy's (its printed pattern's build put back). */
export function residentMachine(ctx: Ctx, who: string): { name: string; kind: Kind; build?: unknown } {
  if (who === "you") return ctx.state.player.bot as { name: string; kind: Kind; build?: unknown };
  const m = slice(ctx).machines[who];
  if (!m) return { name: "STOCK NO. 1", kind: "saw" };
  const b = m.pattern && m.pattern !== "stock" ? printedPattern(m.kind, m.pattern) : null;
  return b ? { name: m.name, kind: m.kind, build: b } : { name: m.name, kind: m.kind };
}
/**
 * A fighter as the board keeps it: a printed pattern's build is written as its name ("heavy"), and put back when the
 * bout is read (`unpackF`), so thirty bouts of refitted machines do not fill the save.
 */
export type Packed = Fighter & { printed?: Printed };
export function packF(f: Fighter): Packed {
  if (f.build === undefined || f.build === null || f.grade) return f;
  const p = printedOf(f.kind, f.build);
  if (!p || p === "stock") return f;
  const out: Packed = { ...f, printed: p };
  delete out.build;
  return out;
}
export function unpackF(f: Packed): Fighter {
  if (!f.printed) return f;
  const out: Packed = { ...f };
  const b = printedPattern(f.kind, f.printed);
  delete out.printed;
  if (b) out.build = b;
  return out;
}
/** A resident's machine as it would fight now. Only ever the resident's own: the person's bench machine, never the shed's. */
export function residentFighter(ctx: Ctx, who: string): Fighter {
  if (who === "you") return playerFighter(ctx, "bench");
  const m = residentMachine(ctx, who);
  const kind = (ctx.engine.kinds.includes(m.kind) ? m.kind : "saw") as Kind;
  const f = ctx.engine.stock(kind, { id: `${who}-m`, name: m.name, owner: who });
  // A printed pattern fitted at the bench goes to every fight the machine is asked for.
  if (m.build !== undefined && m.build !== null && legalBuild(m.build) && (m.build as { kind?: unknown }).kind === kind) f.build = m.build;
  return f;
}
/** "tab's DOORSTOP", or "your TIN OPENER" for the person. */
export function machineWords(ctx: Ctx, who: string, you = "your"): string {
  return `${who === "you" ? you : `${whoName(ctx, who)}'s`} ${residentMachine(ctx, who).name}`;
}

// ---------------------------------------------------------------- the crew across the way, and what is done between residents

/** The streets that face each other, fixed with the town: each crew's one rival, by branch number. */
export const ACROSS: Record<number, number> = { 7: 19, 19: 7, 12: 23, 23: 12, 31: 36, 36: 31 };
/** A crew's rival across the way, or null when nobody lives on that street. Worked out from `state.crews`; nothing kept. */
export function rivalOf(ctx: Ctx, crewId: string | null | undefined): string | null {
  const crews = ctx.state.crews ?? [];
  const me = crews.find((c) => c.id === crewId);
  const other = me ? ACROSS[me.branch] : undefined;
  return (other !== undefined && crews.find((c) => c.branch === other && c.members.length)?.id) || null;
}
/** "Across the way: Branch 19, 2 lines." for the yard, or "" when the street opposite is empty. */
export function acrossText(ctx: Ctx, crewId = ctx.state.player.crewId): string {
  const r = rivalOf(ctx, crewId);
  if (!r) return "";
  const n = linesHeld(ctx, r);
  return `Across the way: ${crewName(ctx, r)}, ${n === 0 ? "no line" : n === 1 ? "1 line" : `${n} lines`}.`;
}
/** How a resident stands toward a crew: the mean of their regard toward its members (0 for an empty crew). */
export function regardCrew(ctx: Ctx, who: string, crewId: string): number {
  if (typeof ctx.regard !== "function") return 0;
  const ms = (ctx.crew(crewId)?.members ?? []).filter((m) => m !== who);
  return ms.length ? ms.reduce((x, m) => x + ctx.regard(who, m), 0) / ms.length : 0;
}
/** Record a deed once, at the place that did it (core's ctx.did). Tolerates a core without the service. */
function deed(ctx: Ctx, by: string, forWho: string, weight: number, what: string): void {
  if (typeof ctx.did === "function" && by && forWho && by !== forWho && by !== "company") ctx.did(by, forWho, weight, what);
}
/** A deed done for or against every member of a crew. */
function deedCrew(ctx: Ctx, by: string, crewId: string, weight: number, what: string): void {
  for (const m of ctx.crew(crewId)?.members ?? []) deed(ctx, by, m, weight, what);
}

/** The resident whose machine keeps a crew-held line, or null when its keeper was stood down and nobody stood in. */
export function keeperOf(ctx: Ctx, line: WorksLine): string | null {
  if (!line.holder) return null;
  const sl = slice(ctx), k = sl.keptBy[line.id];
  if (k && crewOf(ctx, k) === line.holder) return k;
  if (k === "") return null;
  // A line put in a crew's hands without a hearing (a demo board, a check): its first understudy keeps it, never the person.
  return (ctx.crew(line.holder)?.members ?? []).find((id) => id !== "you") ?? null;
}
function noMachine(ctx: Ctx, line: WorksLine): Fighter {
  const f = ctx.engine.stock(line.gang.kind, { id: `${line.holder}-keeper`, name: NO_MACHINE });
  delete f.owner;
  return f;
}
export const unkept = (f: Fighter) => f.name === NO_MACHINE && !f.owner;
/** Who stands for the line at a hearing now: the gang's unit of its posted class, or the machine that keeps it. */
export function holderEntry(ctx: Ctx, line: WorksLine): Fighter {
  if (!line.holder) return gangFighter(ctx, line, postedClass(ctx, line));
  const k = keeperOf(ctx, line);
  return k ? residentFighter(ctx, k) : noMachine(ctx, line);
}
/** The entry on a claim: the gang's unit, or the machine of the resident who is entered (the filer's, or the mate who stood). */
export function claimantFighter(ctx: Ctx, c: Claim, line: WorksLine): Fighter {
  if (c.crewId === "company") return gangFighter(ctx, line, c.grade ?? line.gang.grade, "claim");
  return residentFighter(ctx, c.entrant ?? c.who);
}
export function fighterLabel(f: Fighter): string {
  return f.grade ? `${f.name} (Class ${f.grade} ${f.kind})` : `${f.name} (${f.kind})`;
}
export function holderLabel(ctx: Ctx, line: WorksLine): string {
  if (!line.holder) return `Company gang, Class ${postedClass(ctx, line)} ${line.gang.kind}`;
  const k = keeperOf(ctx, line);
  if (!k) return `${crewName(ctx, line.holder)}: no machine keeps it`;
  const f = residentFighter(ctx, k);
  return `${crewName(ctx, line.holder)}: ${k === "you" ? "your" : `${whoName(ctx, k)}'s`} ${f.name} (${f.kind})`;
}

// ---------------------------------------------------------------- the form guide

function fkey(f: Fighter): string {
  const b = f.build === undefined ? "" : String(hashStr(JSON.stringify(f.build)));
  return `${f.kind}.${f.grade ?? "s"}.${f.points}.${f.brain}.${b}`;
}
export function formKey(a: Fighter, b: Fighter, n = 24): string { return `${fkey(a)}|${fkey(b)}|${n}`; }
export function cachedChance(ctx: Ctx, a: Fighter, b: Fighter, n = 24): number | undefined { return slice(ctx).form[formKey(a, b, n)]; }
/** Chance that a beats b, from the engine's trial fights, cached in the slice. */
export function chance(ctx: Ctx, a: Fighter, b: Fighter, n = 24): number {
  const sl = slice(ctx);
  const k = formKey(a, b, n);
  const hit = sl.form[k];
  if (hit !== undefined) return hit;
  const p = ctx.engine.winChance(a, b, n);
  const keys = Object.keys(sl.form);
  if (keys.length > 240) for (const old of keys.slice(0, 60)) delete sl.form[old];
  sl.form[k] = Math.round(p * 1000) / 1000;
  return sl.form[k];
}
/** The same figure worked out a few trial fights at a time: undefined until all are in. For a screen that must stay usable. */
export function chanceStep(ctx: Ctx, a: Fighter, b: Fighter, n = 24, budgetMs = 10): number | undefined {
  const hit = cachedChance(ctx, a, b, n);
  if (hit !== undefined) return hit;
  if (ctx.engine.chanceSlice(a, b, n, budgetMs) === null) return undefined;
  return chance(ctx, a, b, n);
}

// ---------------------------------------------------------------- claims

export function claimsFor(ctx: Ctx, lineId: string, H?: number): Claim[] {
  return slice(ctx).claims.filter((c) => c.lineId === lineId && (H === undefined || c.hearing === H));
}
export function yourClaims(ctx: Ctx): Claim[] { return slice(ctx).claims.filter((c) => c.crewId === ctx.state.player.crewId); }

export function linesHeld(ctx: Ctx, crewId: string): number { return ctx.state.lines.filter((l) => l.holder === crewId).length; }

/**
 * The right of reply: a crew that lost this line to the crew now holding it may file for it at the line's next hearing
 * after the loss, whatever the count.
 */
export function mayReply(ctx: Ctx, crewId: string, line: WorksLine, H: number | null): boolean {
  const r = slice(ctx).lost[line.id];
  return !!r && H !== null && r.crewId === crewId && line.holder === r.to && H === nextHearing(ctx, line, r.at);
}

/**
 * Whether a crew may file on a line now, under neighbours.md: one claim a crew at a hearing, none on a line it holds, none
 * against a crew holding fewer lines than it does (save the right of reply), and none against a crew in the Audit's march.
 * `you` words the refusal for the person. The Company's gangs are not under it: they file against anyone.
 */
export function mayFile(ctx: Ctx, crewId: string, line: WorksLine, you = false): { ok: boolean; why: string; hearing: number | null; reply: boolean } {
  const H = fileableHearing(ctx, line);
  const no = (why: string) => ({ ok: false, why, hearing: H, reply: false });
  if (line.holder === crewId) return no("Your crew holds it.");
  if (line.holder && march(ctx)) return no("The town's. No claims between crews during the Audit.");
  const filed = claimsFor(ctx, line.id).find((c) => c.crewId === crewId);
  if (filed) return no(filed.who === "you" || !you ? "Your claim is filed." : `${whoName(ctx, filed.who)} has filed your crew's claim.`);
  if (H === null) return no("No hearing left this era.");
  const reply = !!line.holder && mayReply(ctx, crewId, line, H);
  if (line.holder && !reply && linesHeld(ctx, line.holder) < linesHeld(ctx, crewId)) return no(`${crewName(ctx, line.holder)} holds fewer lines than your crew.`);
  return { ok: true, why: "", hearing: H, reply };
}

/**
 * The free claim (neighbours.md and visit.md keep the first reader's rule): a crew that holds no line may file one claim a
 * week with the Company's fee waived. The filer still spends the charge in person. An understudy files under the same rule.
 */
export function freeClaim(ctx: Ctx, crewId: string): boolean {
  return linesHeld(ctx, crewId) === 0 && slice(ctx).free?.[crewId] !== weekKey(ctx, ctx.state.clock.shift);
}
/** What a claim filed now would cost the crew's filer in credits: the fee, or nothing on the free claim. */
export function feeFor(ctx: Ctx, crewId: string): number { return freeClaim(ctx, crewId) ? 0 : CLAIM_FEE; }
/** "Your crew holds no line: this week's claim is free of the fee." for the screens, or "". */
export function freeText(ctx: Ctx): string { return freeClaim(ctx, ctx.state.player.crewId) ? "Your crew holds no line: this week's claim is free of the fee." : ""; }
/** What a claim costs the person now, in a docket line's words. */
export function costWords(ctx: Ctx): string { return freeClaim(ctx, ctx.state.player.crewId) ? `${CLAIM_CHARGE} charge and no fee, your crew's free claim this week` : `${CLAIM_CHARGE} charge and ${CLAIM_FEE} cr`; }

/**
 * A machine does one job a shift (visit.md): the line whose hearing at shift H a resident's machine is already entered
 * at, as claimant, as keeper facing a claim, or stood for a line against the Audit; or null.
 */
export function busyAt(ctx: Ctx, who: string, H: number, except?: string): string | null {
  const sl = slice(ctx);
  for (const c of sl.claims) if (c.hearing === H && c.crewId !== "company" && (c.entrant ?? c.who) === who && c.lineId !== except) return c.lineId;
  for (const c of sl.claims) {
    if (c.hearing !== H || c.lineId === except) continue;
    const line = ctx.state.lines.find((l) => l.id === c.lineId);
    if (line?.holder && keeperOf(ctx, line) === who) return line.id;
  }
  for (const fx of ctx.state.fixtures) {
    if (fx.by !== "audit" || fx.result || fx.shift !== H || fx.b.owner !== who) continue;
    const id = lineOfFixture(fx);
    if (id !== except) return id;
  }
  return null;
}

export function canFile(ctx: Ctx, line: WorksLine): { ok: boolean; why: string; hearing: number | null; reply?: boolean } {
  const may = mayFile(ctx, ctx.state.player.crewId, line, true);
  if (!may.ok) return may;
  const busy = may.hearing !== null ? busyAt(ctx, "you", may.hearing, line.id) : null;
  if (busy) return { ...may, ok: false, why: `${residentMachine(ctx, "you").name} is entered at Line ${busy} at that whistle. A machine does one job a shift.` };
  if (ctx.state.player.charge < CLAIM_CHARGE) return { ...may, ok: false, why: `Needs ${CLAIM_CHARGE} charge.` };
  if (ctx.state.player.credits < feeFor(ctx, ctx.state.player.crewId)) return { ...may, ok: false, why: `Needs ${CLAIM_FEE} cr for the transfer fee.` };
  return may;
}

/**
 * The person files a sealed claim for their crew with their own machine, charge and fee, so it always stands. `opts.ask`
 * names one crew-mate to ask to stand their machine in its place. The shed's machine cannot file.
 */
export function fileClaim(ctx: Ctx, lineId: string, machine: Machine = "bench", opts: { free?: boolean; ask?: string } = {}): { ok: boolean; why: string } {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line) return { ok: false, why: "No such line." };
  if (machine === "shed") return { ok: false, why: "The shed's machine works below and on the floors. It cannot file a claim." };
  const can = canFile(ctx, line);
  if (!can.ok && !(opts.free && can.why.startsWith("Needs"))) return { ok: false, why: can.why };
  const crew = ctx.state.player.crewId, waived = !opts.free && freeClaim(ctx, crew);
  const fee = opts.free || waived ? 0 : CLAIM_FEE;
  if (!opts.free && !ctx.spendCharge(CLAIM_CHARGE, `Claim on Line ${line.id}`)) return { ok: false, why: `Needs ${CLAIM_CHARGE} charge.` };
  if (fee && !ctx.spendCredits(fee, `Transfer fee, Line ${line.id}`)) {
    ctx.state.player.charge = Math.min(ctx.state.player.chargeMax, ctx.state.player.charge + CLAIM_CHARGE);
    return { ok: false, why: `Needs ${CLAIM_FEE} cr for the transfer fee.` };
  }
  const sl = slice(ctx);
  if (waived) (sl.free ??= {})[crew] = weekKey(ctx, ctx.state.clock.shift);
  const c: Claim = {
    id: `c${ctx.state.clock.era}.${line.id}.${can.hearing}.${crew}`, lineId: line.id, crewId: crew,
    who: "you", entrant: "you", hearing: can.hearing!, filed: ctx.state.clock.shift, paid: opts.free ? 0 : CLAIM_CHARGE, fee,
  };
  sl.claims.push(c);
  sl.stats.filed++;
  // A claim on a line another crew holds is a deed against each of its members.
  if (line.holder) deedCrew(ctx, "you", line.holder, -1, `filed against Line ${line.id}`);
  postReady(ctx);
  // The Induction card listens for this, so its row ticks and pays as the claim is sealed and not a whistle later. `fee` is
  // what was paid (0 on the free claim), which is what the card refunds.
  ctx.emit(EV_CLAIM, { who: "you", lineId: line.id, hearing: can.hearing, fee });
  const asked = opts.ask ? askStand(ctx, c.id, opts.ask) : null;
  const cost = opts.free ? "" : waived ? ` ${CLAIM_CHARGE} charge. The crew holds no line, so this week's claim is free of the fee.` : ` ${CLAIM_CHARGE} charge and the ${CLAIM_FEE} cr transfer fee.`;
  ctx.notice(`${ctx.state.player.name} filed a claim on Line ${line.id} (${GOOD_LABEL[line.good]}) with ${residentMachine(ctx, "you").name}, heard ${hourLabel(ctx, can.hearing!)}.${can.reply ? " A reply for a line lost at its last hearing." : ""}${cost}${asked?.ok ? ` ${whoName(ctx, opts.ask!)} is asked to stand ${residentMachine(ctx, opts.ask!).name} in its place.` : ""}`, { cause: ctx.state.player.name, place: ID });
  return { ok: true, why: asked && !asked.ok ? `Filed. The slip was not sent: ${asked.why}` : "" };
}

// ---------------------------------------------------------------- the ask to stand

/** "Saturday 22.00", with the week when it is not this one: for a slip read later. */
export function slipHour(ctx: Ctx, s: number): string {
  const w = ctx.week(s) === ctx.week() ? "" : ` of week ${ctx.week(s)}`;
  return `${DAYS[ctx.day(s)]} ${WHISTLES[ctx.whistle(s)]}${w}`;
}
const weekKey = (ctx: Ctx, H: number) => `${ctx.state.clock.era}.${ctx.week(H)}`;
/** Whether a resident's machine is free to stand for a crew-mate's claim heard at H: one a week. */
export function freeToStand(ctx: Ctx, who: string, H: number, claimId?: string): boolean {
  const sl = slice(ctx), k = weekKey(ctx, H);
  if (sl.stoodFor[who] !== k) return true;
  return !!claimId && sl.claims.some((c) => c.id === claimId && c.entrant === who);
}
/** The crew-mates who could be asked to stand for a claim, with their machines' form against the line's keeper. */
export function standCandidates(ctx: Ctx, c: Claim): { who: string; free: boolean }[] {
  return matesOf(ctx, c.who).map((who) => ({ who, free: freeToStand(ctx, who, c.hearing) }));
}
function pct(p: number): number { return Math.round(p * 100); }
/** A stand-in replaces a keeper only where its form, as printed in whole per cent, is strictly the higher. */
export function standsHigher(yours: number, theirs: number): boolean { return pct(yours) > pct(theirs); }
/**
 * Ask one crew-mate to stand their machine for a claim. The ask is a slip (EV.ask, kind "stand") that `goals` keeps and
 * shows; it stays open until the docket closes. If the mate presses Stand (EV.answer), their machine as then fitted is the
 * entry, at no cost to them. If not, the filer's machine fights.
 */
export function askStand(ctx: Ctx, claimId: string, to: string): { ok: boolean; why: string } {
  const sl = slice(ctx), c = sl.claims.find((x) => x.id === claimId);
  if (!c || c.crewId === "company") return { ok: false, why: "No such claim." };
  const line = ctx.state.lines.find((l) => l.id === c.lineId);
  if (!line) return { ok: false, why: "No such line." };
  const now = ctx.state.clock.shift;
  if (c.hearing - now < CLOSE) return { ok: false, why: "The docket is closed." };
  if (c.ask) return { ok: false, why: `${whoName(ctx, c.ask.to)} was asked already.` };
  if (to === c.who || crewOf(ctx, to) !== c.crewId) return { ok: false, why: "Only a crew-mate may be asked." };
  if (!freeToStand(ctx, to, c.hearing)) return { ok: false, why: `${machineWords(ctx, to)} stands for a crew-mate's claim this week already.` };
  const holder = holderEntry(ctx, line);
  const mine = residentFighter(ctx, c.who), theirs = residentFighter(ctx, to);
  const until = absShift(ctx.state.clock.era, c.hearing - CLOSE);
  const ref = c.fixtureId ?? fixtureId(ctx, c);
  const id = `ask.${c.id}`;
  c.ask = { id, to, until, ref, state: "open" };
  const text = `Stand ${theirs.name} for the claim on Line ${line.id} (${GOOD_LABEL[line.good]}), heard ${slipHour(ctx, c.hearing)}. Filed with ${mine.name}, form ${pct(chance(ctx, mine, holder))}%. Yours stands at ${pct(chance(ctx, theirs, holder))}%. The fee and the charge are paid. It costs you nothing. If you leave it, ${mine.name} fights.`;
  ctx.emit(EV.ask, { id, from: c.who, to, kind: "stand", text, until, ref });
  // The slips are kept by `goals`, which answers at once as lapsed an ask that breaks its limits (two open at a time,
  // one to any one neighbour). Then nobody was asked, and another crew-mate may be.
  if (c.ask.state !== "open") { delete c.ask; return { ok: false, why: `The slip to ${whoName(ctx, to)} could not be sent: ${whoName(ctx, c.who)} has as many slips open as the rules allow.` }; }
  return { ok: true, why: "" };
}
/** A crew-mate pressed Stand (EV.answer from `goals`): their machine as now fitted is the claim's entry. */
export function onAnswer(ctx: Ctx, p: { id?: string; who?: string; kind?: string; ref?: string } | undefined): boolean {
  if (p?.kind !== "stand" || !p.who) return false;
  const sl = slice(ctx), who = p.who;
  const c = sl.claims.find((x) => x.ask && (x.ask.id === p.id || (x.ask.ref === p.ref && x.ask.to === who)));
  const by = whoName(ctx, who);
  const tell = (text: string, mine: boolean) => ctx.notice(text, { cause: by, place: ID, kind: mine ? "hooter" : "board" });
  if (!c?.ask) return false;
  const line = ctx.state.lines.find((l) => l.id === c.lineId);
  const yours = who === "you" || c.who === "you";
  if (!line || c.ask.to !== who) return false;
  if (c.hearing - ctx.state.clock.shift < CLOSE) { tell(`${by} pressed Stand for ${whoName(ctx, c.who)}'s claim on Line ${line.id} after the docket closed. ${residentMachine(ctx, c.who).name} fights.`, yours); return false; }
  if (crewOf(ctx, who) !== c.crewId) return false;
  if (!freeToStand(ctx, who, c.hearing, c.id)) { tell(`${machineWords(ctx, who, "Your")} stands for a crew-mate's claim this week already. ${residentMachine(ctx, c.who).name} fights for Line ${line.id}.`, yours); return false; }
  const again = c.entrant === who && c.ask.state === "done";
  c.entrant = who;
  c.ask.state = "done";
  sl.stoodFor[who] = weekKey(ctx, c.hearing);
  // A machine stood for a mate's claim is a deed done for the filer, once however often Stand is pressed.
  if (!again) deed(ctx, who, c.who, 2, `stood ${residentMachine(ctx, who).name} for your claim on ${line.id}`);
  refreshOpen(ctx);
  tell(`${by} stands ${residentMachine(ctx, who).name} for ${c.who === "you" ? "your" : `${whoName(ctx, c.who)}'s`} claim on Line ${line.id}, heard ${hourLabel(ctx, c.hearing)}, in place of ${residentMachine(ctx, c.who).name}. It costs ${who === "you" ? "you" : by} nothing.`, yours);
  // What the answer did, in the claim's own terms, for both Shift Reports: the entry changes at the press.
  const holder = holderEntry(ctx, line), m = residentMachine(ctx, who).name;
  const theirs = pct(chance(ctx, residentFighter(ctx, who), holder)), filer = pct(chance(ctx, residentFighter(ctx, c.who), holder));
  ctx.emit(EV.slipDone, {
    id: c.ask.id, kind: "stand", from: c.who, to: who,
    asker: `${by} stood ${m} for your claim on ${line.id}: form ${theirs}% to your ${filer}%.`,
    answerer: `You stood ${m} for ${whoName(ctx, c.who)}'s claim on ${line.id}, heard ${slipHour(ctx, c.hearing)}.`,
  });
  return true;
}
/**
 * A neighbour cut a pattern of their card on a slip (goals cuts it and keeps it; the bench lists it). The yard says what
 * the answer did, in the bench's terms, to both (EV.slipDone).
 */
export function onCardCut(ctx: Ctx, p: { id?: string; who?: string; kind?: string; from?: string } | undefined): void {
  if (p?.kind !== "card" || !p.who || !p.from) return;
  const m = residentMachine(ctx, p.who);
  ctx.emit(EV.slipDone, {
    id: p.id ?? null, kind: "card", from: p.from, to: p.who,
    asker: `${whoName(ctx, p.who)} cut you a pattern of ${m.name}, a ${m.kind}. It is on your bench to read and to fight in trials, never to field.`,
    answerer: `You cut ${whoName(ctx, p.from)} a pattern of ${m.name}.`,
  });
}

/** The want of winning a lost line back, by line id. */
export const wantId = (lineId: string) => `${ID}.back.${lineId}`;
/**
 * What a resident could pin at the yard (keeper three, R1b): winning back a line their crew lost this era, while their crew
 * may file on it. What it takes is the Company's fee in their own purse (none on the crew's free claim) and the claim
 * filed. Read only and cheap: no form is worked out here.
 */
export function lineWants(ctx: Ctx, who: string): Want[] {
  const crew = crewOf(ctx, who), sl = slice(ctx), out: Want[] = [];
  if (!crew) return out;
  for (const [lineId, g] of Object.entries(sl.gone ?? {})) {
    if (g.crewId !== crew) continue;
    const line = ctx.state.lines.find((l) => l.id === lineId);
    if (!line || line.holder === crew) continue;
    const filed = claimsFor(ctx, line.id).some((c) => c.crewId === crew);
    if (!filed && !mayFile(ctx, crew, line).ok) continue;
    const fee = feeFor(ctx, crew), purse = ctx.purse(who);
    out.push({
      id: wantId(line.id), title: `Line ${line.id} (${GOOD_LABEL[line.good]}) back for ${crewName(ctx, crew)}`,
      needs: [...(fee && !filed ? [{ of: "cr" as const, have: Math.min(purse, fee), need: fee }] : []), { of: "count", label: "claim filed", have: filed ? 1 : 0, need: 1 }],
      go: { place: ID, sub: "board" },
    });
  }
  return out;
}
/** A crew holds a line it had lost: the want is met for every member (goals counts it where it was pinned). */
function wonBack(ctx: Ctx, lineId: string, crewId: string): void {
  const sl = slice(ctx), g = sl.gone?.[lineId];
  if (!g || g.crewId !== crewId) return;
  delete sl.gone![lineId];
  for (const m of ctx.crew(crewId)?.members ?? []) ctx.emit(EV.wantMet, { who: m, id: wantId(lineId) });
}

/** `goals` says how an ask ended. Left or lapsed, the filer's machine fights; nothing else changes. */
export function onAnswered(ctx: Ctx, p: { id?: string; answer?: string } | undefined): void {
  const c = slice(ctx).claims.find((x) => x.ask?.id === p?.id);
  if (c?.ask && c.ask.state === "open" && (p?.answer === "left" || p?.answer === "lapsed")) c.ask.state = p.answer;
}

// ---------------------------------------------------------------- keeping a line

/**
 * Whether a resident may put their machine in place of the keeper of their crew's line (neighbours.md, "Keeping": a mate
 * relieves the keeper of a resident who is away). Where no machine keeps it, or the keeper's lamp is out, yes. A keeper
 * whose owner is about stays until the owner stands it down, save in the Audit: against a Company claim standing on the
 * line a crew-mate's machine may go in where its form against the Audit's unit is strictly the higher, the same floor a
 * stand-in for another crew meets.
 */
export function mayCover(ctx: Ctx, line: WorksLine, who = "you"): { ok: boolean; why: string; audit?: boolean } {
  const k = keeperOf(ctx, line);
  if (!k || k === who || !ctx.lampLit(k)) return { ok: true, why: "" };
  const fx = auditClaims(ctx).find((f) => lineOfFixture(f) === line.id && !auditSealed(ctx, f));
  if (fx) {
    const theirs = chance(ctx, residentFighter(ctx, k), fx.a), mine = chance(ctx, residentFighter(ctx, who), fx.a);
    if (standsHigher(mine, theirs)) return { ok: true, why: "", audit: true };
    return { ok: false, why: `${machineWords(ctx, k)} stands no worse against the Audit's unit: ${pct(theirs)}% to ${who === "you" ? "your" : `${whoName(ctx, who)}'s`} ${pct(mine)}%.` };
  }
  return { ok: false, why: `${whoName(ctx, k)}'s lamp is lit. ${residentMachine(ctx, k).name} keeps the line until ${whoName(ctx, k)} stands it down.` };
}
/** Put the person's machine in place of the line's keeper, by their own press. Free. Claims whose docket is open follow it. */
export function relieve(ctx: Ctx, lineId: string, who = "you"): { ok: boolean; why: string } {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line?.holder || line.holder !== crewOf(ctx, who)) return { ok: false, why: "Not your crew's line." };
  const was = keeperOf(ctx, line);
  if (was === who) return { ok: false, why: `${residentMachine(ctx, who).name} keeps it already.` };
  const cover = mayCover(ctx, line, who);
  if (!cover.ok) return { ok: false, why: cover.why };
  // A machine does one job a shift: not where the line's next hearing falls at a whistle it is entered elsewhere.
  const due = [...slice(ctx).claims.filter((c) => c.lineId === line.id).map((c) => c.hearing), ...auditClaims(ctx).filter((f) => lineOfFixture(f) === line.id).map((f) => f.shift)];
  const busy = due.map((H) => busyAt(ctx, who, H, line.id)).find((x) => !!x);
  if (busy) return { ok: false, why: `${residentMachine(ctx, who).name} is entered at Line ${busy} at the whistle this line is heard. A machine does one job a shift.` };
  slice(ctx).keptBy[line.id] = who;
  // Keeping a mate's line while their lamp is out is a deed done for them.
  if (was && !ctx.lampLit(was)) deed(ctx, who, was, 1, `kept Line ${line.id} for you while your lamp was out`);
  refreshOpen(ctx);
  const me = whoName(ctx, who);
  ctx.notice(`${me} put ${residentMachine(ctx, who).name} in to keep Line ${line.id} (${GOOD_LABEL[line.good]}) for ${crewName(ctx, line.holder)}${was ? `, in place of ${machineWords(ctx, was)}` : ""}.`,
    { cause: me, place: ID, kind: who === "you" || was === "you" ? "hooter" : "board" });
  return { ok: true, why: "" };
}
/** The person stands their machine down from a line it keeps. Until a crew-mate puts theirs in, a claim on it walks over. */
export function standDown(ctx: Ctx, lineId: string): { ok: boolean; why: string } {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line || keeperOf(ctx, line) !== "you") return { ok: false, why: "Your machine does not keep it." };
  slice(ctx).keptBy[line.id] = "";
  refreshOpen(ctx);
  ctx.notice(`${ctx.state.player.name} stood ${residentMachine(ctx, "you").name} down from Line ${line.id}. No machine keeps it until a crew-mate puts one in.`, { cause: ctx.state.player.name, place: ID, kind: "hooter" });
  return { ok: true, why: "" };
}

/**
 * Entries by rule (the Foreman's third bench ticket, loaded on a tape reader: flag "order.foreman.bench.3", and the
 * class the resident set in "order.foreman.bench.3.class"). The ticket office asked for it to file at the whistle. The
 * book's rule is that a standing order must not make the daily visit (progress.md), and a claim filed at the whistle
 * spends 12 charge and 300 cr with nobody there, so it is a press instead, like Same run: the yard names the first
 * Company line whose posted class is at or under the class set and whose docket is open, and one press files the claim
 * on it at the usual charge and fee. The whistle files nothing.
 */
export const BY_RULE = "order.foreman.bench.3";
export function byRuleClass(ctx: Ctx): ClassLetter | null {
  if (!ctx.state.flags?.[BY_RULE]) return null;
  const c = String(ctx.state.flags[`${BY_RULE}.class`] ?? "") as ClassLetter;
  return CLASSES.includes(c) ? c : null;
}
/** The line the rule would file on now, or null. */
export function byRuleLine(ctx: Ctx): WorksLine | null {
  const cap = byRuleClass(ctx);
  if (!cap) return null;
  return ctx.state.lines.find((l) => !l.holder && classIdx(postedClass(ctx, l)) <= classIdx(cap) && canFile(ctx, l).ok) ?? null;
}
/** One press: file the claim the rule names, at the usual charge and fee. */
export function fileByRule(ctx: Ctx): { ok: boolean; why: string; lineId?: string } {
  const cap = byRuleClass(ctx);
  if (!cap) return { ok: false, why: "No order for Entries by rule is loaded." };
  const line = byRuleLine(ctx);
  if (!line) return { ok: false, why: `No Company line at or under Class ${cap} has an open docket you can file on.` };
  const r = fileClaim(ctx, line.id, "bench");
  return { ...r, lineId: line.id };
}

/** Withdraw a claim you filed while its docket is open. The charge is not returned. */
export function withdraw(ctx: Ctx, claimId: string): void {
  const sl = slice(ctx);
  const c = sl.claims.find((x) => x.id === claimId);
  if (!c || c.who !== "you" || c.hearing - ctx.state.clock.shift < CLOSE) return;
  sl.claims = sl.claims.filter((x) => x !== c);
  if (c.fixtureId) ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.id !== c.fixtureId);
  syncBoxes(ctx);
}

function fixtureId(ctx: Ctx, c: Claim): string { return `ln${ctx.state.clock.era}.${c.lineId}.${c.hearing}.${c.crewId}`; }
/** A claim's own hearing, by its id, unfought; undefined until it is posted. Never by line and whistle: two crews may claim one line at one whistle. */
export function claimFixture(ctx: Ctx, c: Claim): Fixture | undefined {
  return c.fixtureId ? ctx.state.fixtures.find((f) => f.id === c.fixtureId && !f.result) : undefined;
}
function lineOfFixture(fx: Fixture): string { return fx.id.split(".")[1] ?? ""; }

/** Post a fixture for every claim whose hearing is now the line's next one (so the holder is known). */
export function postReady(ctx: Ctx): void {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  for (const c of [...sl.claims]) {
    if (c.fixtureId) continue;
    const line = ctx.state.lines.find((l) => l.id === c.lineId);
    if (!line) { sl.claims = sl.claims.filter((x) => x !== c); continue; }
    // A line heard at any whistle in the march posts its claim at once: the Tote has its three shifts.
    if (!heardDaily(ctx, line) && nextHearing(ctx, line, now) !== c.hearing) continue;
    if (line.holder === c.crewId || (c.crewId === "company" && !line.holder)) {
      // The claimant holds the line by now: the claim falls void.
      sl.claims = sl.claims.filter((x) => x !== c);
      if (c.paid) { ctx.state.player.charge = Math.min(ctx.state.player.chargeMax, ctx.state.player.charge + c.paid); }
      if (c.fee) ctx.credit(c.who, c.fee, "Transfer fee returned");
      continue;
    }
    const fx: Fixture = {
      id: fixtureId(ctx, c), shift: c.hearing, title: `Hearing, Line ${line.id}`, by: ID,
      a: claimantFighter(ctx, c, line), b: holderEntry(ctx, line), seed: ctx.seedFor(`lines.fx.${line.id}.${c.crewId}.${c.hearing}`),
      stake: `Line ${line.id} (${GOOD_LABEL[line.good]}): ${crewName(ctx, c.crewId)} claims from ${crewName(ctx, line.holder)}`,
    };
    ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.id !== fx.id);
    ctx.state.fixtures.push(fx);
    c.fixtureId = fx.id;
  }
}

/** Until a docket closes, its entries follow the machines as they stand now. */
export function refreshOpen(ctx: Ctx): void {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  for (const c of sl.claims) {
    if (!c.fixtureId || c.hearing - now < CLOSE) continue;
    const fx = ctx.state.fixtures.find((f) => f.id === c.fixtureId);
    const line = ctx.state.lines.find((l) => l.id === c.lineId);
    if (!fx || !line || fx.result) continue;
    // Fighter ids stay as posted, so a bet on a side still names that side.
    const a = claimantFighter(ctx, c, line), b = holderEntry(ctx, line);
    a.id = fx.a.id; b.id = fx.b.id;
    fx.a = a; fx.b = b;
  }
  refreshAudit(ctx);
}

// ---------------------------------------------------------------- the day sheet: a hearing takes its whistle's box

/**
 * A machine entered at a hearing (the yard's or the Audit's) has that whistle's box on its owner's day sheet: once the
 * hearing's whistle is one of the sheet's boxes, the yard posts kind "hearing" there with `force`, and says what it
 * displaced. If the entry changes before the seal (a mate stands, a keeper is relieved) the box moves with it.
 */
export function syncBoxes(ctx: Ctx): void {
  if (typeof ctx.boxes !== "function" || typeof ctx.post !== "function") return;
  const sl = slice(ctx), boxed = (sl.boxed ??= {});
  const open = new Set(ctx.boxes()), era = ctx.state.clock.era;
  const live = new Set<string>();
  for (const fx of ctx.state.fixtures) {
    if (fx.result || (fx.by !== ID && fx.by !== "audit")) continue;
    live.add(fx.id);
    const at = absShift(era, fx.shift);
    if (!open.has(at)) continue;
    const lineId = lineOfFixture(fx);
    const want = [fx.a.owner, fx.b.owner].filter((w): w is string => !!w && w !== "company" && !!ctx.resident(w));
    for (const w of boxed[fx.id] ?? []) if (!want.includes(w) && ctx.posting(w, at)?.ref === fx.id) ctx.unpost(w, at);
    for (const w of want) {
      const had = ctx.posting(w, at);
      // Already there, or already at another hearing at the same whistle: one box, one job.
      if (had?.kind === "hearing") continue;
      const r = ctx.post(w, at, { kind: "hearing", by: ID, label: `HEARING, Line ${lineId}`, ref: fx.id }, { force: true });
      if (!r.ok) continue;
      const m = residentMachine(ctx, w).name, who = whoName(ctx, w);
      if (r.displaced) ctx.notice(`${w === "you" ? "Your" : `${who}'s`} ${m} is entered at Line ${lineId}, ${hourLabel(ctx, fx.shift)}. The hearing takes that whistle's box, and ${r.displaced.label} is struck off the sheet.`,
        { cause: who, place: ID, kind: w === "you" ? "hooter" : "board" });
      else if (w === "you") ctx.notice(`Your ${m} is entered at Line ${lineId}, ${hourLabel(ctx, fx.shift)}. The hearing takes that whistle's box.`, { cause: who, place: ID, kind: "board" });
    }
    boxed[fx.id] = want;
  }
  // A claim withdrawn or struck off gives its whistle back; a hearing fought is cleared by the core with the sheet.
  for (const id of Object.keys(boxed)) {
    if (live.has(id)) continue;
    const gone = !ctx.state.fixtures.some((f) => f.id === id);
    if (gone) for (const w of boxed[id]!) for (const at of open) if (ctx.posting(w, at)?.ref === id) ctx.unpost(w, at);
    delete boxed[id];
  }
}

// ---------------------------------------------------------------- the Company's counter-claims

// ---------------------------------------------------------------- a line well kept (the depth report's fourth rule)

/** A held line whose every bin holds a crate and whose dock holds this many or fewer is well kept. */
export const KEPT_DOCK = 6;
/**
 * A held line with a bin empty, or this many or more on its dock, is kept poorly. 11, not 10: a box left open lets a
 * dock stand at 10 before it carries (trade's OPEN_DOCK_CALL), and that is not itself the fault.
 */
export const POOR_DOCK = 11;
/** How far the state of a line moves the gang's chance of filing at its weekly hearing, and its unit's class. */
export const KEPT_SWING = 0.1;
export const KEPT_CLASS = 1;
/** For the measuring scripts only: `on` false is the rule before (the state of a line moves nothing). */
export const KEPT_TUNE: { on: boolean } = { on: true };
/** The whistles before a hearing at which the gang decides whether to file (the first whistle of its window). */
export const COUNTER_AHEAD = 6;
/**
 * `away`: the keeper's lamp is out, so the line counts as well kept; `stands` is then what its dock and bins alone would
 * make of it, so a screen can say what lighting the lamp would change.
 */
export interface Kept { state: "well" | "neutral" | "poor"; dp: number; dc: number; why: string; away?: boolean; stands?: Kept }
/**
 * How a held line stands with the Company at a weekly hearing, read from trade's dock and bins (state.places.trade,
 * defensively): well kept (every bin holds a crate and the dock 6 or fewer), kept poorly (a bin empty, or 11 or more on the
 * dock), or neither. A line whose keeper's lamp is out (not seen for a week) counts as well kept. `why` names the bin, the
 * dock or the lamp.
 */
export function keptState(ctx: Ctx, line: WorksLine): Kept {
  if (!line.holder || !KEPT_TUNE.on) return { state: "neutral", dp: 0, dc: 0, why: "" };
  const stands = keptByDock(ctx, line);
  const k = keeperOf(ctx, line);
  if (k && !ctx.lampLit(k)) return { state: "well", dp: -KEPT_SWING, dc: -KEPT_CLASS, why: `${k === "you" ? "your" : `${whoName(ctx, k)}'s`} lamp is out`, away: true, stands };
  return stands;
}
/** The line judged on its dock and bins alone, as if its keeper were about. */
function keptByDock(ctx: Ctx, line: WorksLine): Kept {
  const neutral = (why: string): Kept => ({ state: "neutral", dp: 0, dc: 0, why });
  const tr = (ctx.state.places?.trade as { lines?: Record<string, { dock?: unknown; bin?: Record<string, unknown> }> } | undefined)?.lines?.[line.id];
  if (!tr || typeof tr !== "object") return neutral("");
  const dock = Number(tr.dock) || 0;
  const bins = Object.entries(tr.bin ?? {}).filter(([g]) => GOODS.includes(g as Good)).map(([g, n]) => ({ g: g as Good, n: Number(n) || 0 }));
  const empty = bins.filter((b) => b.n <= 0);
  if (empty.length) return { state: "poor", dp: KEPT_SWING, dc: KEPT_CLASS, why: `the ${empty.map((b) => GOOD_LABEL[b.g]).join(" and ")} bin${empty.length > 1 ? "s are" : " is"} empty` };
  if (dock >= POOR_DOCK) return { state: "poor", dp: KEPT_SWING, dc: KEPT_CLASS, why: `${dock} crates on the dock` };
  if (dock <= KEPT_DOCK) return { state: "well", dp: -KEPT_SWING, dc: -KEPT_CLASS, why: bins.length ? `no bin empty and ${dock} crates on the dock` : `${dock} crates on the dock` };
  return neutral(`${dock} crates on the dock`);
}
/** "Dock 8 of 12; grit bin 2, coolant bin 0", from trade's state, defensively. */
export function dockText(ctx: Ctx, line: WorksLine): string {
  const tr = (ctx.state.places?.trade as { lines?: Record<string, { dock?: unknown; bin?: Record<string, unknown> }> } | undefined)?.lines?.[line.id];
  if (!tr) return "";
  const bins = Object.entries(tr.bin ?? {}).filter(([g]) => GOODS.includes(g as Good)).map(([g, n]) => `${GOOD_LABEL[g as Good]} bin ${Number(n) || 0}`);
  return `Dock ${Number(tr.dock) || 0} of 12${bins.length ? `; ${bins.join(", ")} of 4` : ""}`;
}
/** The adjustment in the Company's words: "10 lower and a class lower", "10 higher and a class higher". */
export function keptWords(k: Kept): string {
  if (k.state === "neutral") return "no change";
  return k.state === "well" ? `chance ${Math.round(KEPT_SWING * 100)} lower, unit a class lower` : `chance ${Math.round(KEPT_SWING * 100)} higher, unit a class higher`;
}
/**
 * Whether the Company files against a crew-held line at hearing H, and at what class. Deterministic, so it can be scouted.
 * The chance grows with the weeks the line has been held (30 in 100 and 12 a week, to 85); a line well kept as the gang
 * decides takes 10 off it and its unit a class lower, a line kept poorly 10 on and a class higher (`kept`, the line as it
 * stands now unless given). The Audit's posted units are another path (systems/audit) and are never moved by this.
 */
export function counterRoll(ctx: Ctx, line: WorksLine, H: number, kept: Kept = keptState(ctx, line)): { files: boolean; grade: ClassLetter; weeks: number; p: number; kept: Kept; r: number } {
  const weeks = Math.max(1, Math.round((H - (line.heldSince ?? H - SHIFTS_PER_WEEK)) / SHIFTS_PER_WEEK));
  const p = Math.max(0.05, Math.min(0.95, Math.min(0.85, 0.3 + 0.12 * weeks) + kept.dp));
  const r = (hashStr(`${ctx.state.seed}:${ctx.state.clock.era}:counter:${line.id}:${H}`) % 10000) / 10000;
  return { files: !!line.holder && r < p, grade: shiftClass(line.gang.grade, weeks - 1 + classShift(ctx).n + kept.dc), weeks, p, kept, r };
}
/** " Kept poorly (the cells bin is empty): 10 higher and a class higher.", or " Neither well nor poorly kept (the dock holds 8, over 6)." */
export function keptHow(k: Kept): string {
  if (k.state === "neutral") return k.why ? ` Neither well nor poorly kept (${k.why}).` : "";
  if (k.away) return ` Counted well kept because ${k.why}: a line whose keeper is away a week counts as well kept, whatever its dock and bins (${keptWords(k)}).${k.stands && k.stands.state !== "well" && k.stands.why ? ` On its dock and bins alone it would be ${keptName(k.stands)} (${k.stands.why}).` : ""}`;
  return ` ${k.state === "well" ? "Well" : "Poorly"} kept (${k.why}): ${keptWords(k)}.`;
}
/** "well kept", "poorly kept", "neither well nor poorly kept". */
export function keptName(k: Kept): string {
  return k.state === "well" ? "well kept" : k.state === "poor" ? "poorly kept" : "neither well nor poorly kept";
}
/** "52 in 100, with a Class E unit." and how the line is kept. */
export function keptLine(roll: { p: number; grade: ClassLetter; kept: Kept }): string {
  return `${Math.round(roll.p * 100)} in 100, with a Class ${roll.grade} unit.${keptHow(roll.kept)}`;
}
/** The whistle at which the gang decides on the hearing at H (never later than the docket's close). */
export function counterAt(H: number): number { return H - COUNTER_AHEAD; }
/**
 * The gang's decision on `line`'s next hearing, as the line stands: null once it has decided, or with no hearing ahead.
 * The gang decides at the first whistle of its window (`counterAt`) on the line as the whistle before it left it, so `at`
 * is the last whistle whose boxes still count.
 */
export function counterPreview(ctx: Ctx, line: WorksLine): { H: number; at: number; roll: ReturnType<typeof counterRoll> } | null {
  if (!line.holder || march(ctx)) return null;
  const now = ctx.state.clock.shift, H = nextHearing(ctx, line, now);
  if (H >= SHIFTS_PER_ERA || slice(ctx).counter[line.id] === H || H - now < CLOSE) return null;
  return { H, at: Math.max(now, counterAt(H) - 1), roll: counterRoll(ctx, line, H) };
}

// ---------------------------------------------------------------- chalk on the dock (the depth report's sixth rule)

/**
 * The owner of a line's keeper chalks one instruction on its dock; a crew-mate may change it while the keeper's lamp is
 * out. Kept in the shared flags (`chalk.<line>` = "mark|crew|who|whistle"), where trade reads it: a box left open and an
 * understudy's carry off the dock obey it, and a posting made by hand overrides it.
 */
export type Chalk = "feed" | "sell" | "town" | "leave";
export const CHALKS: Chalk[] = ["feed", "sell", "town", "leave"];
export const CHALK_LABEL: Record<Chalk, string> = { feed: "FEED", sell: "SELL", town: "HOME FOR THE TOWN", leave: "LEAVE" };
/** What each mark does, in one line for the board. */
export const CHALK_DOES: Record<Chalk, string> = {
  feed: "a hold goes to the crew's emptiest bin that takes it, and is sold if no bin has room",
  sell: "a hold goes to the best Company bin or the gate",
  town: "a hold goes home to the carrier's store as the town's crates, for the scheme or the train",
  leave: "nothing comes off the dock unless someone posts it: a full dock stops the line",
};
export function chalkOf(ctx: Ctx, line: WorksLine): { mark: Chalk; by: string; at: number } | null {
  const raw = ctx.state.flags?.[`chalk.${line.id}`];
  if (typeof raw !== "string" || !line.holder) return null;
  const [mark, crew, by, at] = raw.split("|");
  if (!CHALKS.includes(mark as Chalk) || crew !== line.holder) return null;
  return { mark: mark as Chalk, by: by ?? "", at: Number(at) || 0 };
}
/** Whether `who` may chalk `line`'s dock: the owner of its keeper, or a crew-mate while the keeper's lamp is out. */
export function mayChalk(ctx: Ctx, line: WorksLine, who: string): { ok: boolean; why: string } {
  if (!line.holder || crewOf(ctx, who) !== line.holder) return { ok: false, why: "Only the crew that holds the line chalks its dock." };
  const k = keeperOf(ctx, line);
  if (k === who) return { ok: true, why: "" };
  if (!k || !ctx.lampLit(k)) return { ok: true, why: "" };
  return { ok: false, why: `${whoName(ctx, k)}'s machine keeps it and ${whoName(ctx, k)}'s lamp is lit: the chalk is theirs.` };
}
export function setChalk(ctx: Ctx, lineId: string, who: string, mark: Chalk): string | null {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line) return "No such line.";
  if (!CHALKS.includes(mark)) return "No such mark.";
  const may = mayChalk(ctx, line, who);
  if (!may.ok) return may.why;
  const was = chalkOf(ctx, line);
  if (was?.mark === mark) return null;
  ctx.state.flags[`chalk.${line.id}`] = `${mark}|${line.holder}|${who}|${absShift(ctx.state.clock.era, ctx.state.clock.shift)}`;
  if (who === "you") ctx.seen("you");
  if (line.holder === ctx.state.player.crewId && who !== "you")
    ctx.notice(`${whoName(ctx, who)} chalked ${CHALK_LABEL[mark]} on the Line ${line.id} dock${was ? `, where it read ${CHALK_LABEL[was.mark]}` : ""}.`, { cause: whoName(ctx, who), place: ID, kind: "board" });
  return null;
}
/**
 * An understudy's chalk, by habit (so the town is not uniform): a builder HOME FOR THE TOWN, a hauler SELL, anyone else
 * FEED where a line of its crew's eats the good, else SELL. Nobody chalks LEAVE by rule.
 */
export function chalkRule(ctx: Ctx, who: string, line: WorksLine): Chalk {
  const habit = ctx.resident(who)?.habit;
  if (habit === "builder") return "town";
  if (habit === "hauler") return "sell";
  const crew = crewOf(ctx, who);
  return ctx.state.lines.some((l) => l.holder === crew && l.id !== line.id && feedsOn(l.good, line.good)) ? "feed" : "sell";
}
const RECIPE_IN: Record<string, string[]> = { plate: ["grit"], windings: ["plate"], cells: ["windings", "coolant"], lenses: ["grit", "coolant"], toolsteel: ["plate", "cells"] };
/** Whether a line making `maker` eats `good` (the works plan's recipes, as trade has them). */
function feedsOn(maker: Good, good: Good): boolean { return (RECIPE_IN[maker] ?? []).includes(good); }
/**
 * At each whistle: an understudy whose machine keeps a line with nothing chalked chalks it by its rule when it looks in;
 * a crew-mate who looks in while the keeper's lamp is out and finds LEAVE chalked over a dock of 10 or more chalks its
 * own rule, so a dock does not stop for want of a hand.
 */
function simChalk(ctx: Ctx): void {
  const tr = ctx.state.places?.trade as { lines?: Record<string, { dock?: unknown }> } | undefined;
  for (const line of ctx.state.lines) {
    if (!line.holder) continue;
    const k = keeperOf(ctx, line), c = chalkOf(ctx, line);
    if (!c && k && k !== "you" && ctx.present(k)) { setChalk(ctx, line.id, k, chalkRule(ctx, k, line)); continue; }
    if (c?.mark === "leave" && k && !ctx.lampLit(k) && (Number(tr?.lines?.[line.id]?.dock) || 0) >= 10) {
      const mate = (ctx.crew(line.holder)?.members ?? []).find((m) => m !== "you" && m !== k && ctx.present(m));
      if (mate) setChalk(ctx, line.id, mate, chalkRule(ctx, mate, line));
    }
  }
}
function companyCounterClaims(ctx: Ctx): void {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  // During the Audit the Company's claims are the Audit's units, one a whistle; the gangs' weekly claims stand down.
  if (march(ctx)) return;
  for (const line of ctx.state.lines) {
    if (!line.holder) continue;
    const H = nextHearing(ctx, line, now);
    if (H >= SHIFTS_PER_ERA || H - now > 6 || H - now < CLOSE || sl.counter[line.id] === H) continue;
    sl.counter[line.id] = H;
    const roll = counterRoll(ctx, line, H);
    const mine = line.holder === ctx.state.player.crewId;
    const how = roll.kept.state === "neutral" ? "" : ` The line ${roll.kept.away ? "counted as well kept" : `was ${roll.kept.state === "well" ? "well" : "poorly"} kept`} (${roll.kept.why}): its chance was ${Math.round(KEPT_SWING * 100)} ${roll.kept.state === "well" ? "lower" : "higher"} and its unit a class ${roll.kept.state === "well" ? "lower" : "higher"}.`;
    if (!roll.files) {
      if (mine && roll.kept.state === "well") ctx.notice(`The gang on Line ${line.id} stands down for the ${hourLabel(ctx, H)} hearing.${how}`, { cause: line.gang.name, place: ID, kind: "board" });
      continue;
    }
    sl.claims.push({ id: `c${ctx.state.clock.era}.${line.id}.${H}.company`, lineId: line.id, crewId: "company", who: "company", grade: roll.grade, hearing: H, filed: now });
    ctx.notice(`The Company files a claim on Line ${line.id} (${GOOD_LABEL[line.good]}), held by ${crewName(ctx, line.holder)}: Class ${roll.grade} ${line.gang.kind}, heard ${hourLabel(ctx, H)}.${mine ? how : ""}`,
      { cause: line.gang.name, place: ID, kind: mine ? "hooter" : "board" });
  }
}

// ---------------------------------------------------------------- simulated crews

/**
 * The understudies at the board. Each acts only at a whistle it looks in (`ctx.present`), and then under the rules a
 * person does: it files with its own machine, may ask one crew-mate to stand theirs, and never files with anyone else's.
 */
export function presentUnderstudies(ctx: Ctx): string[] {
  return (ctx.state.residents ?? []).filter((r) => !r.isPlayer && r.id !== "you" && ctx.present(r.id)).map((r) => r.id);
}

/** Residents' claims (the person's or an understudy's, never the Company's) standing against a crew's lines, heard in week `wk`. */
export function facing(ctx: Ctx, crewId: string, wk: number): number {
  return slice(ctx).claims.filter((c) => c.crewId !== "company" && c.crewId !== crewId && ctx.week(c.hearing) === wk
    && ctx.state.lines.find((l) => l.id === c.lineId)?.holder === crewId).length;
}
/** How many lines an understudy weighs on a visit to the board. */
export const LOOK = 3;
/**
 * The lines an understudy weighs, in order: of the lines its crew may file on, the crew's across the way first, then the
 * lines of crews it bears a grudge against (its regard toward their members is under 0 on the mean, worst first), then
 * the rest. Within each, the order is the draw's. Three in all.
 */
export function weighs(ctx: Ctx, who: string, rnd: () => number, n = LOOK): WorksLine[] {
  const crewId = crewOf(ctx, who);
  if (!crewId) return [];
  const rival = rivalOf(ctx, crewId);
  const options = ctx.state.lines.filter((l) => mayFile(ctx, crewId, l).ok);
  const grudge: Record<string, number> = {};
  for (const l of options) if (l.holder && l.holder !== rival && grudge[l.holder] === undefined) grudge[l.holder] = regardCrew(ctx, who, l.holder);
  const shuffled: WorksLine[] = [];
  while (options.length) shuffled.push(options.splice(Math.floor(rnd() * options.length), 1)[0]!);
  // Nobody piles on: a crew whose lines already face a resident's claim heard that week is weighed last of all.
  const pressed = (l: WorksLine) => !!l.holder && facing(ctx, l.holder, ctx.week(fileableHearing(ctx, l)!)) > 0;
  const rank = (l: WorksLine) => (pressed(l) ? 3 : l.holder && l.holder === rival ? 0 : l.holder && grudge[l.holder]! < 0 ? 1 : 2);
  return shuffled
    .map((l, i) => ({ l, i, r: rank(l), g: l.holder && rank(l) === 1 ? grudge[l.holder]! : 0 }))
    .sort((x, y) => x.r - y.r || x.g - y.g || x.i - y.i)
    .slice(0, n).map((x) => x.l);
}

export function simFile(ctx: Ctx, maxNew = 2): number {
  const rnd = ctx.rng("lines.sim");
  const filers = presentUnderstudies(ctx);
  let filed = 0;
  for (let i = filers.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [filers[i], filers[j]] = [filers[j]!, filers[i]!]; }
  for (const who of filers) {
    if (filed >= maxNew) break;
    if (rnd() > (ctx.resident(who)?.habit === "keeper" ? FILE_KEEPER : FILE_OTHER)) continue;
    const crewId = crewOf(ctx, who);
    if (!crewId) continue;
    const mine = residentFighter(ctx, who);
    // Look at three lines, as a resident would on a visit to the board, with their own machine and their mates'.
    const look = weighs(ctx, who, rnd);
    let best: { line: WorksLine; p: number; own: number; mate: string | null } | null = null;
    for (const l of look) {
      const holder = holderEntry(ctx, l), H = fileableHearing(ctx, l)!;
      const own = chance(ctx, mine, holder);
      let p = own, mate: string | null = null;
      for (const m of matesOf(ctx, who)) {
        if (!freeToStand(ctx, m, H)) continue;
        const q = chance(ctx, residentFighter(ctx, m), holder);
        if (q > p + ASK_MARGIN) { p = q; mate = m; }
      }
      if (!best || p > best.p) best = { line: l, p, own, mate };
    }
    if (!best || best.p < 0.45 || rnd() > best.p) continue;
    if (understudyFile(ctx, who, best.line.id, best.mate)) filed++;
  }
  return filed;
}

/**
 * An understudy who is in town files a claim for their crew with their own machine, under the person's rules
 * (`mayFile`), and may ask one crew-mate to stand. Returns the claim, or null if the rules refuse it.
 */
export function understudyFile(ctx: Ctx, who: string, lineId: string, mate: string | null = null): Claim | null {
  const crewId = crewOf(ctx, who), line = ctx.state.lines.find((l) => l.id === lineId);
  if (!crewId || !line || who === "you" || !mayFile(ctx, crewId, line).ok) return null;
  const H = fileableHearing(ctx, line)!;
  if (busyAt(ctx, who, H, line.id)) return null;
  // The fee comes out of the filer's own purse, as the person's does, or the claim is not filed. A crew with no line has
  // its free claim of the week.
  const waived = freeClaim(ctx, crewId), fee = waived ? 0 : CLAIM_FEE;
  if (fee && !ctx.debit(who, fee, `Transfer fee, Line ${line.id}`)) return null;
  const sl = slice(ctx);
  if (waived) (sl.free ??= {})[crewId] = weekKey(ctx, ctx.state.clock.shift);
  const c: Claim = { id: `c${ctx.state.clock.era}.${line.id}.${H}.${crewId}`, lineId: line.id, crewId, who, entrant: who, hearing: H, filed: ctx.state.clock.shift, fee };
  sl.claims.push(c);
  if (line.holder) deedCrew(ctx, who, line.holder, -1, `filed against Line ${line.id}`);
  postReady(ctx);
  ctx.emit(EV_CLAIM, { who, lineId: line.id, hearing: H, fee });
  const asked = mate ? askStand(ctx, c.id, mate).ok : false;
  if (crewId === ctx.state.player.crewId) {
    ctx.notice(`${whoName(ctx, who)} filed a claim for your crew on Line ${line.id} (${GOOD_LABEL[line.good]}) with ${residentMachine(ctx, who).name}, heard ${hourLabel(ctx, H)}.${asked ? ` ${mate === "you" ? "You are" : `${whoName(ctx, mate!)} is`} asked to stand ${residentMachine(ctx, mate!).name} in its place.` : ""}`,
      { cause: whoName(ctx, who), place: ID, kind: asked && mate === "you" ? "hooter" : "board" });
  }
  return c;
}

/**
 * A present understudy keeps their crew's lines as a person would: where a line has no machine, or its keeper's lamp is
 * out and a claim against it is still open, they put their own machine in its place by their own press.
 */
function simRelieve(ctx: Ctx): void {
  const sl = slice(ctx), now = ctx.state.clock.shift;
  for (const who of presentUnderstudies(ctx)) {
    const crewId = crewOf(ctx, who);
    for (const line of ctx.state.lines) {
      if (!line.holder || line.holder !== crewId) continue;
      const k = keeperOf(ctx, line);
      if (k === who) continue;
      const open = sl.claims.filter((c) => c.lineId === line.id && c.crewId !== crewId && c.hearing - now >= CLOSE);
      if (k && (ctx.lampLit(k) || !open.length)) continue;
      // Only where their machine does at least as well against what is filed as the machine that stands there now.
      const vs = open[0] ? claimantFighter(ctx, open[0], line) : null;
      if (k && vs && chance(ctx, residentFighter(ctx, who), vs) < chance(ctx, residentFighter(ctx, k), vs)) continue;
      relieve(ctx, line.id, who);
    }
  }
}

/**
 * A resident's machine as it last fought in public: a hearing, the Audit's claim, a stray at the lines, or a fight
 * another place put on the calendar (the Tote's on the town ground). One that has never fought in public is known as
 * issued, the stock pattern of its kind.
 */
export function publicMachine(ctx: Ctx, who: string): Fighter {
  const m = residentMachine(ctx, who), seen = slice(ctx).seenAs?.[who];
  const kind = ((seen && ctx.engine.kinds.includes(seen.kind)) ? seen.kind : ctx.engine.kinds.includes(m.kind) ? m.kind : "saw") as Kind;
  const f = ctx.engine.stock(kind, { id: `${who}-seen`, name: seen?.name ?? m.name, owner: who });
  delete f.build;
  const b = seen ? (seen.pattern ? printedPattern(kind, seen.pattern) : seen.pattern === null ? seen.build : undefined) : undefined;
  if (b !== undefined && b !== null && legalBuild(b)) f.build = b;
  return f;
}
/** "your TIN OPENER (saw)", "mara's BRADAWL (ram)" or "the Company's Class D hammer": a machine named for a card. */
export function vsWords(ctx: Ctx, f: Fighter): string {
  if (f.owner === "company" || f.grade) return `the Company's Class ${f.grade ?? "?"} ${f.kind}`;
  return `${f.owner === "you" ? "your" : f.owner ? `${whoName(ctx, f.owner)}'s` : "a"} ${f.name} (${f.kind})`;
}
const absNow = (ctx: Ctx) => absShift(ctx.state.clock.era, ctx.state.clock.shift);
/** A resident's machine fought in public at `at` (absolute shift): a refit before it is no longer news. */
function seenFight(ctx: Ctx, f: Fighter, at: number): void {
  const o = f.owner;
  if (!o || o === "company" || f.grade || unkept(f) || (o !== "you" && !ctx.resident(o))) return;
  const sl = slice(ctx);
  if ((sl.fought?.[o] ?? -Infinity) > at) return;
  (sl.fought ??= {})[o] = at;
  const pattern = printedOf(f.kind, f.build);
  (sl.seenAs ??= {})[o] = { name: f.name, kind: f.kind, pattern, ...(pattern === null ? { build: f.build } : {}) };
}
/** Machines that fought at this whistle in a hearing of the yard's, the Audit's claim or a stray at the lines. */
function foughtNow(ctx: Ctx, ...fs: Fighter[]): void { for (const f of fs) seenFight(ctx, f, absNow(ctx)); }
/** Fights other places settled on the calendar (the Tote's on the town ground): after the yard's in their whistle. */
function seenElsewhere(ctx: Ctx): void {
  const era = ctx.state.clock.era;
  for (const fx of ctx.state.fixtures ?? []) {
    if (!fx.result || fx.by === ID || fx.by === "audit") continue;
    for (const f of [fx.a, fx.b]) seenFight(ctx, f, absShift(era, fx.shift) + 0.5);
  }
}
/** An understudy's refit at the bench, if its machine has not fought in public since: the mark the board and the card carry. */
export function refitSince(ctx: Ctx, who: string): Refit | null {
  const sl = slice(ctx), r = sl.refits?.[who];
  // The bench comes after the hearings at a whistle, so a refit at the whistle a machine fought is the later of the two.
  if (!r || (sl.fought?.[who] ?? -1) > r.abs) return null;
  return r;
}
/** "Refitted Tuesday as the stock ram; it was a spinner. Tried against your TIN OPENER (saw): 54 in 100, from 38." */
export function refitWords(ctx: Ctx, r: Refit): string {
  const day = DAYS[ctx.day(((r.abs % SHIFTS_PER_ERA) + SHIFTS_PER_ERA) % SHIFTS_PER_ERA)] ?? "";
  const was = r.was !== r.kind ? `; it was a ${r.was}` : "";
  return `Refitted ${day} as ${printedWords(r.kind, r.pattern)}${was}. Tried against ${r.against}: ${pct(r.p1)} in 100, from ${pct(r.p0)}.`;
}

/** The rule this replaced, for measuring against: three times in ten after a loss, a random kind. */
function simRefitRandom(ctx: Ctx): void {
  const sl = slice(ctx), rnd = ctx.rng("lines.refit");
  for (const who of presentUnderstudies(ctx)) {
    if (!sl.sore[who]) continue;
    delete sl.sore[who];
    const m = sl.machines[who];
    if (m && rnd() < REFIT_AFTER_LOSS) { m.kind = ctx.engine.kinds[Math.floor(rnd() * ctx.engine.kinds.length)]!; delete m.pattern; }
  }
}

/**
 * The neighbours go to the bench (BENCH_TUNE). Of the understudies who look in at this whistle, one whose machine keeps
 * a line with a claim standing against it (its docket still open) goes first, then one whose machine lost its last
 * hearing; ties by the draw. Returns who went, and whether they fitted anything.
 */
export function simBench(ctx: Ctx): { who: string; fitted: boolean } | null {
  if (BENCH_TUNE.mode === "none") { slice(ctx).sore = {}; return null; }
  if (BENCH_TUNE.mode === "random") { simRefitRandom(ctx); return null; }
  const sl = slice(ctx), now = ctx.state.clock.shift, wk = weekKey(ctx, now), rnd = ctx.rng("lines.bench");
  const cands: { who: string; vs: Fighter; urgent: boolean; r: number }[] = [];
  for (const who of presentUnderstudies(ctx)) {
    const m = sl.machines[who];
    if (!m) continue;
    const r = rnd();
    if (sl.refits?.[who]?.week === wk) { delete sl.sore[who]; continue; }
    // A claim standing against a line its machine keeps, while the entry can still change.
    let vs: Fighter | null = null;
    for (const line of ctx.state.lines) {
      if (!line.holder || keeperOf(ctx, line) !== who) continue;
      // The Audit's posted unit, named when it filed, while the entry can still change: the bench against that unit.
      const posted = auditClaims(ctx).find((f) => lineOfFixture(f) === line.id && !auditSealed(ctx, f));
      if (posted) { vs = posted.a; break; }
      const c = sl.claims.filter((x) => x.lineId === line.id && x.crewId !== line.holder && x.hearing - now >= CLOSE).sort((x, y) => x.hearing - y.hearing)[0];
      if (!c) continue;
      vs = c.crewId === "company" ? gangFighter(ctx, line, c.grade ?? line.gang.grade, "claim") : publicMachine(ctx, c.entrant ?? c.who);
      break;
    }
    if (vs) { cands.push({ who, vs, urgent: true, r }); continue; }
    const beat = sl.sore[who] && sl.soreVs?.[who] ? unpackF(sl.soreVs[who]!) : undefined;
    if (beat) cands.push({ who, vs: beat, urgent: false, r });
    else if (sl.sore[who]) delete sl.sore[who];
  }
  // The same question is not put to the bench twice: the machine and the one it is tried against as they were.
  const question = (c: { who: string; vs: Fighter }) => `${formKey(residentFighter(ctx, c.who), c.vs)}`;
  const open = cands.filter((c) => {
    if (sl.asked?.[c.who] !== question(c)) return true;
    delete sl.sore[c.who];
    return false;
  }).sort((x, y) => Number(y.urgent) - Number(x.urgent) || x.r - y.r);
  const go = open[0];
  if (!go) return null;
  delete sl.sore[go.who];
  if (sl.soreVs) delete sl.soreVs[go.who];
  (sl.asked ??= {})[go.who] = question(go);
  return { who: go.who, fitted: benchFor(ctx, go.who, go.vs, rnd) };
}

/** One understudy at the bench: its printed patterns tried against `vs`, and the best fitted if it is better by the margin. */
export function benchFor(ctx: Ctx, who: string, vs: Fighter, rnd: () => number): boolean {
  const sl = slice(ctx), m = sl.machines[who]!;
  const cur = residentFighter(ctx, who);
  const kind = cur.kind, carries = m.kind === kind ? m.pattern ?? "stock" : "stock";
  const tries: { kind: Kind; pattern: Printed }[] = PRINTED.filter((p) => p !== carries && !!printedPattern(kind, p)).map((p) => ({ kind, pattern: p }));
  const otherKinds = ctx.engine.kinds.filter((k) => k !== kind);
  tries.push({ kind: otherKinds[Math.floor(rnd() * otherKinds.length)]!, pattern: "stock" });
  const p0 = chance(ctx, cur, vs);
  let best: { kind: Kind; pattern: Printed; p: number } | null = null;
  for (const t of tries) {
    const f: Fighter = { ...ctx.engine.stock(t.kind, { id: cur.id, name: cur.name, owner: who }) };
    const b = t.pattern === "stock" ? null : printedPattern(t.kind, t.pattern);
    if (b) f.build = b; else delete f.build;
    const p = chance(ctx, f, vs);
    if (!best || p > best.p) best = { ...t, p };
  }
  if (!best || best.p - p0 < BENCH_TUNE.margin - 1e-9) return false;
  fitPattern(ctx, who, best.kind, best.pattern, vs, p0, best.p);
  return true;
}
/** An understudy fits a printed pattern at the bench, by its own press: the machine, the record of the refit and a notice. */
export function fitPattern(ctx: Ctx, who: string, kind: Kind, pattern: Printed, vs: Fighter, p0: number, p1: number): Refit | null {
  const sl = slice(ctx), m = sl.machines[who];
  if (!m) return null;
  const was = m.kind, wasPattern = m.pattern ?? "stock";
  m.kind = kind;
  if (pattern !== "stock" && printedPattern(kind, pattern)) m.pattern = pattern; else delete m.pattern;
  const vsWho = vs.owner ?? "company";
  const r: Refit = { abs: absNow(ctx), week: weekKey(ctx, ctx.state.clock.shift), was, wasPattern, kind, pattern, against: vsWords(ctx, vs), vsWho, p0, p1 };
  (sl.refits ??= {})[who] = r;
  refreshOpen(ctx);
  const name = whoName(ctx, who), crew = crewOf(ctx, who);
  const mine = vsWho === "you" || crew === ctx.state.player.crewId || ctx.state.lines.some((l) => l.holder === ctx.state.player.crewId && claimsFor(ctx, l.id).some((c) => c.entrant === who || c.who === who));
  ctx.notice(`${name} took ${m.name} to the bench. ${refitWords(ctx, r)}`, { cause: name, place: ID, kind: mine ? "hooter" : "board" });
  return r;
}

function simStrays(ctx: Ctx): void {
  const rnd = ctx.rng("lines.strays");
  const strays = ctx.state.strays ?? [];
  const here = presentUnderstudies(ctx);
  for (const s of [...strays]) {
    if (!s.lineId || rnd() > 0.12) continue;
    const line = ctx.state.lines.find((l) => l.id === s.lineId);
    const crewId = line?.holder;
    if (!line || !crewId || crewId === ctx.state.player.crewId) continue;
    // Someone of the holding crew who is in town fights it with their own machine.
    const who = here.find((id) => crewOf(ctx, id) === crewId);
    if (!who) continue;
    const a = residentFighter(ctx, who);
    const b = ctx.engine.company(s.kind, s.grade, { id: `stray-${s.name}`, name: s.name });
    if (rnd() < chance(ctx, a, b, 8)) {
      ctx.state.strays = ctx.state.strays.filter((x) => x !== s);
      ctx.emit(EV.strayCleared, { who, name: s.name });
      ctx.notice(`${crewName(ctx, crewId)} cleared the stray ${s.name} from beside Line ${line.id} and took its hoard.`, { cause: whoName(ctx, who), place: ID, kind: "board" });
      ctx.enter("First to clear a stray at the lines", `${whoName(ctx, who)} (${crewName(ctx, crewId)})`, { place: ID });
    }
  }
}

// ---------------------------------------------------------------- hearings

function slipText(ctx: Ctx, b: Bout): string {
  const line = ctx.state.lines.find((l) => l.id === b.lineId);
  const w = b.winner === "a" ? b.a : b.winner === "b" ? b.b : null;
  const l = b.winner === "a" ? b.b : b.a;
  const how = `${b.reason}, ${mmss(b.seconds)}`;
  const head = unkept(b.b) ? `No machine stood for the line. ${fighterLabel(b.a)} walked over.`
    : w ? `${fighterLabel(w)} beat ${fighterLabel(l)}, ${how}.` : `${fighterLabel(b.a)} and ${fighterLabel(b.b)} drawn, ${how}.`;
  if (b.kind !== "hearing") return head;
  const tail = b.took ? ` Line ${b.lineId} to ${crewName(ctx, b.aCrew)}.` : b.winner === "a" ? " The line went to a faster claimant." : ` Line ${b.lineId} stays with ${crewName(ctx, b.bCrew)}.`;
  return head + (line ? tail : "");
}
export function boutSlip(ctx: Ctx, b: Bout): string { return slipText(ctx, b); }

export function certify(ctx: Ctx, f: Fighter, beaten: Fighter): void {
  if (f.owner !== "you" || !beaten.grade) return;
  const sl = slice(ctx);
  const m: Machine = f.id === "you-shed" || (!!sl.shed && f.name === sl.shed.name && f.kind === sl.shed.kind) ? "shed" : "bench";
  const i = classIdx(beaten.grade);
  if (i > sl.cert[m]) sl.cert[m] = i;
}

/**
 * How the Register and the board name a claim: "pim (Branch 19)", or, when a crew-mate stood for it, "filed by pim,
 * fought by tab's DOORSTOP (Branch 19)".
 */
export function claimWords(ctx: Ctx, c: Claim, f?: Fighter): string {
  const crew = crewName(ctx, c.crewId);
  if (c.crewId === "company") return "the Company";
  const e = c.entrant ?? c.who;
  if (e === c.who) return `${whoName(ctx, c.who)} (${crew})`;
  return `filed by ${whoName(ctx, c.who)}, fought by ${whoName(ctx, e)}'s ${f?.name ?? residentMachine(ctx, e).name} (${crew})`;
}

/** Fight every due hearing. Returns the number of duels fought. */
export function fightDue(ctx: Ctx): number {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  const due = ctx.state.fixtures.filter((f) => f.by === ID && !f.result && f.shift <= now);
  const byLine: Record<string, Fixture[]> = {};
  for (const fx of due) (byLine[lineOfFixture(fx)] ??= []).push(fx);
  let fought = 0;
  for (const [lineId, fxs] of Object.entries(byLine)) {
    const line = ctx.state.lines.find((l) => l.id === lineId);
    let best: { c: Claim; secs: number; fx: Fixture } | null = null;
    const bouts: Bout[] = [];
    const holderCrew = line?.holder ?? "company";
    let companyClaimBeaten = false;
    for (const fx of fxs) {
      const c = sl.claims.find((x) => x.fixtureId === fx.id);
      // A line nobody kept is walked over: the claimant takes it without a fight.
      const res: Pick<FightResult, "winner" | "seconds" | "reason"> = unkept(fx.b) ? { winner: fx.a.id, seconds: 0, reason: "judges" } : ctx.engine.runFight([fx.a, fx.b], fx.seed);
      fought++;
      const winner: Bout["winner"] = res.winner === fx.a.id ? "a" : res.winner === fx.b.id ? "b" : null;
      const bout: Bout = {
        id: fx.id, lineId, shift: fx.shift, era: ctx.state.clock.era, a: fx.a, b: fx.b, seed: fx.seed,
        aCrew: c?.crewId ?? "company", bCrew: holderCrew, winner, seconds: res.seconds, reason: res.reason, took: false,
        yours: c?.crewId === ctx.state.player.crewId || holderCrew === ctx.state.player.crewId, kind: "hearing",
      };
      bouts.push(bout);
      const w = winner === "a" ? fx.a : winner === "b" ? fx.b : null;
      const l = winner === "a" ? fx.b : fx.a;
      if (w) certify(ctx, w, l);
      // `who` filed the claim; `entrant` owns the machine entered for it; `winnerWho` owns the machine that won (null for a
      // draw, "company" for a gang), which is what the town counts.
      const winnerWho = winner === "a" ? fx.a.owner ?? c?.who ?? "company" : winner === "b" ? fx.b.owner ?? "company" : null;
      ctx.emit(EV.hearing, { lineId, winner: w?.name ?? null, loser: w ? l.name : null, seed: fx.seed, who: c?.who ?? "company", entrant: c ? c.entrant ?? c.who : "company", winnerWho, classLetter: fx.a.grade ?? fx.b.grade });
      if (winner === "a" && c && (!best || res.seconds < best.secs)) best = { c, secs: res.seconds, fx };
      if (winner !== "a" && c?.crewId === "company") companyClaimBeaten = true;
      // An understudy whose machine lost may refit it when next they look in.
      const loserWho = winner === "a" ? fx.b.owner : winner === "b" ? fx.a.owner : undefined;
      if (loserWho && loserWho !== "you" && loserWho !== "company" && sl.machines[loserWho]) { sl.sore[loserWho] = 1; (sl.soreVs ??= {})[loserWho] = packF(winner === "a" ? fx.a : fx.b); }
      if (!unkept(fx.b)) foughtNow(ctx, fx.a, fx.b);
      if (c?.who === "you") { if (winner === "a") sl.stats.won++; else sl.stats.lost++; }
    }
    for (const fx of fxs) {
      const b = bouts.find((x) => x.id === fx.id)!;
      if (best && best.fx === fx) b.took = true;
      fx.result = { winner: b.winner === "a" ? fx.a.id : b.winner === "b" ? fx.b.id : null, seconds: b.seconds, summary: slipText(ctx, b) };
    }
    sl.claims = sl.claims.filter((c) => !fxs.some((f) => f.id === c.fixtureId));
    // The board keeps a printed pattern by its name (packF); a bout read back is unpacked.
    sl.board.push(...bouts.map((x) => ({ ...x, a: packF(x.a), b: packF(x.b) })));
    if (!line) continue;
    const mineHeld = line.holder === ctx.state.player.crewId;
    if (best) {
      const from = line.holder;
      const to = best.c.crewId === "company" ? null : best.c.crewId;
      line.holder = to;
      line.heldSince = now;
      delete sl.scouted[line.id];
      // The machine that took it keeps it.
      if (to) sl.keptBy[line.id] = best.c.entrant ?? best.c.who; else delete sl.keptBy[line.id];
      // A crew that lost the line to another crew may reply for it at its next hearing.
      if (from && to) sl.lost[line.id] = { crewId: from, to, at: now }; else delete sl.lost[line.id];
      // Winning a lost line back is a want its crew may pin; met when the crew holds it again.
      if (to) wonBack(ctx, line.id, to);
      if (from) (sl.gone ??= {})[line.id] = { crewId: from, at: now };
      // A line taken from another crew is a second deed against its members, by whoever filed for it.
      if (from && to) deedCrew(ctx, best.c.who, from, -1, `took Line ${line.id} from your crew`);
      const whoN = whoName(ctx, best.c.who), named = claimWords(ctx, best.c, best.fx.a);
      const fromText = from ? crewName(ctx, from) : `the Company's gang (${fighterLabel(best.fx.b)})`;
      const yours = best.c.crewId === ctx.state.player.crewId || mineHeld;
      if (to) {
        const by = (best.c.entrant ?? best.c.who) !== best.c.who ? ` Filed by ${whoN}, fought by ${whoName(ctx, best.c.entrant!)}'s ${best.fx.a.name}.` : "";
        ctx.notice(`Hearing, Line ${line.id}: ${crewName(ctx, to)} took the line (${GOOD_LABEL[line.good]}) from ${fromText}. ${unkept(best.fx.b) ? `No machine stood for it, and ${best.fx.a.name} walked over.` : `${best.fx.a.name} won in ${mmss(best.secs)}.`}${by}`,
          { cause: whoN, place: ID, kind: yours ? "hooter" : "board" });
        if (!from) ctx.enter("First crew to take a line from the Company", named, { place: ID });
        else ctx.enter("First to take a line from another crew", named, { place: ID });
        if (ctx.state.lines.filter((l) => l.holder === to).length >= 3) ctx.enter("First crew to hold three lines", crewName(ctx, to), { place: ID });
      } else {
        ctx.notice(`Hearing, Line ${line.id}: the Company took the line back from ${fromText}. ${best.fx.a.name} won in ${mmss(best.secs)}.`,
          { cause: line.gang.name, place: ID, kind: yours ? "hooter" : "board" });
      }
      if (mineHeld) sl.stats.fell++;
      ctx.emit(EV.lineTaken, { lineId: line.id, crewId: to ?? "company", fromCrewId: from, who: best.c.who, entrant: best.c.entrant ?? best.c.who, register: named });
    } else {
      const holder = line.holder ? crewName(ctx, line.holder) : "the Company's gang";
      ctx.notice(`Hearing, Line ${line.id}: ${holder} held the line against ${fxs.length} claim${fxs.length > 1 ? "s" : ""}.`,
        { cause: line.holder ? (keeperOf(ctx, line) ? whoName(ctx, keeperOf(ctx, line)!) : crewName(ctx, line.holder)) : line.gang.name, place: ID, kind: mineHeld || bouts.some((b) => b.yours) ? "hooter" : "board" });
      if (line.holder && companyClaimBeaten) {
        ctx.enter("First to hold a line against a Company claim", crewName(ctx, line.holder), { place: ID });
        if (mineHeld) sl.stats.defended++;
      }
    }
    // A flame lance on the floor may leave the line alight.
    const lance = bouts.map((b) => (b.a.kind === "torch" ? b.a : b.b.kind === "torch" ? b.b : null)).find((f) => !!f);
    if (lance && ctx.rng(`lines.fire.${lineId}`)() < FIRE_CHANCE) startFire(ctx, line.id, lance.name);
  }
  if (sl.board.length > 30) sl.board.splice(0, sl.board.length - 30);
  return fought;
}

// ---------------------------------------------------------------- fire at a line

/**
 * A fire at a line. The yard owns the fire; trade halves a burning line's output, reading the flag `lines.fire.<id>`
 * (the shift it is out). The town's Fire Station (flag `lines.fireStation`) puts a fire out before it spreads: it is
 * out by the next whistle and the next line along the district never catches.
 */
export const fireFlag = (lineId: string) => `lines.fire.${lineId}`;
export function fireStation(ctx: Ctx): boolean { return !!ctx.state.flags?.["lines.fireStation"]; }
/** The Fire Station and whoever topped it out, from the Register. */
export function fireStationCause(ctx: Ctx): string {
  const e = (ctx.state.register ?? []).find((x) => x.what === "Topped out the Fire Station");
  return e ? `the Fire Station, topped out by ${e.who}` : "the Fire Station";
}
export function burning(ctx: Ctx, lineId: string): boolean {
  return Number(ctx.state.flags?.[fireFlag(lineId)] ?? 0) > ctx.state.clock.shift;
}
/** Set a line alight. `by` is the machine whose lance lit it. */
export function startFire(ctx: Ctx, lineId: string, by: string): boolean {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line || burning(ctx, lineId)) return false;
  const sl = slice(ctx), now = ctx.state.clock.shift, station = fireStation(ctx);
  const until = now + (station ? 1 : FIRE_SHIFTS);
  (sl.fires ??= {})[lineId] = { from: now, until, by, spread: station };
  ctx.state.flags[fireFlag(lineId)] = until;
  const text = station
    ? `Fire at Line ${line.id} (${GOOD_LABEL[line.good]}), lit by ${by}'s flame lance. ${fireStationCause(ctx).replace(/^t/, "T")}, had it out before it spread: the line makes half at this whistle and no longer.`
    : `Fire at Line ${line.id} (${GOOD_LABEL[line.good]}), lit by ${by}'s flame lance. The line makes half until ${hourLabel(ctx, until)}. The town has no Fire Station, and the fire may spread along District ${line.district}.`;
  ctx.notice(text, { cause: by, place: ID, kind: line.holder === ctx.state.player.crewId ? "hooter" : "board" });
  return true;
}
/** Each whistle: a fire a shift old, with no Fire Station standing, catches the next line along its district. Spent fires are struck off. */
export function tendFires(ctx: Ctx): void {
  const sl = slice(ctx), now = ctx.state.clock.shift;
  for (const [id, f] of Object.entries(sl.fires ?? {})) {
    if (f.until <= now) { delete sl.fires![id]; delete ctx.state.flags[fireFlag(id)]; continue; }
    if (f.spread || f.from >= now) continue;
    f.spread = true;
    if (fireStation(ctx)) continue;
    const line = ctx.state.lines.find((l) => l.id === id);
    const row = ctx.state.lines.filter((l) => l.district === line?.district);
    const next = line ? row[(row.indexOf(line) + 1) % row.length] : undefined;
    if (!line || !next || next === line || burning(ctx, next.id)) continue;
    // A fire that has spread does not spread again.
    sl.fires![next.id] = { from: now, until: now + FIRE_SHIFTS, by: f.by, spread: true };
    ctx.state.flags[fireFlag(next.id)] = now + FIRE_SHIFTS;
    ctx.notice(`The fire at Line ${line.id} has spread to Line ${next.id} (${GOOD_LABEL[next.good]}), which makes half until ${hourLabel(ctx, now + FIRE_SHIFTS)}. A Fire Station on the wall would have had it out.`,
      { cause: f.by, place: ID, kind: next.holder === ctx.state.player.crewId ? "hooter" : "board" });
  }
}

// ---------------------------------------------------------------- the bench and strays

/** A practice bout at the bench against a Company class. Costs a little charge. */
export function practice(ctx: Ctx, grade: ClassLetter, kind: Kind, m: Machine = "bench"): Bout | null {
  if (!ctx.spendCharge(PRACTICE_CHARGE, "Practice bout")) return null;
  const sl = slice(ctx);
  const a = playerFighter(ctx, m);
  const b = ctx.engine.company(kind, grade, { id: `bench-${kind}-${grade}`, name: `Class ${grade} ${kind}` });
  const seed = ctx.seedFor(`lines.practice.${sl.bouts++}`);
  const res = ctx.engine.runFight([a, b], seed);
  const winner: Bout["winner"] = res.winner === a.id ? "a" : res.winner === b.id ? "b" : null;
  if (winner === "a") certify(ctx, a, b);
  return { id: `p${sl.bouts}`, lineId: "", shift: ctx.state.clock.shift, era: ctx.state.clock.era, a, b, seed, aCrew: ctx.state.player.crewId, bCrew: "company", winner, seconds: res.seconds, reason: res.reason, took: false, yours: true, kind: "practice" };
}

/**
 * What the yard pays out falls to a tenth of the old scale (visit.md: "what the Company or the chest pays out falls to a
 * tenth, and what a resident pays stands"). A stray's `bounty` is written at the old scale by whoever woke it; the yard
 * pays this share of it.
 */
export const YARD_PAY = 0.1;
export function strayPay(s: Stray): number { return Math.round((s.bounty ?? 0) * YARD_PAY); }
export function denned(ctx: Ctx): Stray[] { return (ctx.state.strays ?? []).filter((s) => !!s.lineId); }
export function strayFighter(ctx: Ctx, s: Stray): Fighter { return ctx.engine.company(s.kind, s.grade, { id: `stray-${s.name}`, name: s.name }); }
export function hoardText(s: Stray): string {
  const parts = GOODS.filter((g) => (s.hoard?.[g] ?? 0) > 0).map((g) => `${s.hoard[g]} ${GOOD_LABEL[g]}`);
  return parts.length ? parts.join(", ") : "nothing yet";
}

/** Fight a stray denned at a line with your machine. On a win it is cleared: bounty and hoard to your store. */
export function clearStray(ctx: Ctx, name: string, m: Machine = "bench"): { ok: boolean; why: string; bout?: Bout } {
  const s = denned(ctx).find((x) => x.name === name);
  if (!s) return { ok: false, why: "That stray has moved on." };
  if (!ctx.spendCharge(STRAY_CHARGE, `Stray ${s.name}`)) return { ok: false, why: `Needs ${STRAY_CHARGE} charge.` };
  const sl = slice(ctx);
  const a = playerFighter(ctx, m), b = strayFighter(ctx, s);
  const seed = ctx.seedFor(`lines.stray.${s.name}.${sl.bouts++}`);
  const res = ctx.engine.runFight([a, b], seed);
  const winner: Bout["winner"] = res.winner === a.id ? "a" : res.winner === b.id ? "b" : null;
  const bout: Bout = { id: `s${sl.bouts}`, lineId: s.lineId ?? "", shift: ctx.state.clock.shift, era: ctx.state.clock.era, a, b, seed, aCrew: ctx.state.player.crewId, bCrew: "company", winner, seconds: res.seconds, reason: res.reason, took: false, yours: true, kind: "stray" };
  foughtNow(ctx, a);
  if (winner === "a") {
    certify(ctx, a, b);
    ctx.state.strays = ctx.state.strays.filter((x) => x !== s);
    ctx.addCredits(strayPay(s), `Bounty on ${s.name}`);
    for (const g of GOODS) { const n = s.hoard?.[g as Good] ?? 0; if (n > 0) ctx.addGoods(g, n); }
    ctx.emit(EV.strayCleared, { who: "you", name: s.name });
    // Clearing a stray from beside another crew's line is a deed done for each of its members.
    const by = ctx.state.lines.find((l) => l.id === s.lineId)?.holder;
    if (by && by !== ctx.state.player.crewId) deedCrew(ctx, "you", by, 1, `cleared the stray ${s.name} from beside Line ${s.lineId}`);
    ctx.notice(`${ctx.state.player.name} cleared the stray ${s.name} from beside Line ${s.lineId}: bounty ${strayPay(s)} cr and its hoard (${hoardText(s)}).`, { cause: ctx.state.player.name, place: ID, kind: "hooter" });
    ctx.enter("First to clear a stray at the lines", `${ctx.state.player.name} (${crewName(ctx, ctx.state.player.crewId)})`, { place: ID });
  } else {
    ctx.notice(`${s.name} put ${a.name} out beside Line ${s.lineId}. The stray is still there.`, { cause: s.name, place: ID });
  }
  sl.board.push(bout);
  return { ok: true, why: "", bout };
}

// ---------------------------------------------------------------- what brass and tape buy

export function buyShed(ctx: Ctx, kind: Kind, name: string): boolean {
  const sl = slice(ctx);
  if (sl.shed || ctx.state.player.brass < SHED_BRASS) return false;
  ctx.state.player.brass -= SHED_BRASS;
  sl.shed = { kind, name: name.trim().toUpperCase().slice(0, 18) || "STOCK NO. 2" };
  return true;
}
/**
 * A scouting report on a gang (1 tape) is knowledge about the Company, so it stays. It is posted to the crew's board when
 * bought, and every member of the crew reads it: one resident's tape serves the crew.
 */
export function buyScout(ctx: Ctx, lineId: string): boolean {
  const sl = slice(ctx), crew = ctx.state.player.crewId;
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line || line.holder !== crew || ctx.state.player.punchTape < SCOUT_TAPE) return false;
  const H = nextHearing(ctx, line, ctx.state.clock.shift);
  if (sl.scouted[lineId]?.H === H && sl.scouted[lineId]?.crewId === crew) return false;
  ctx.state.player.punchTape -= SCOUT_TAPE;
  sl.scouted[lineId] = { H, crewId: crew, by: "you" };
  ctx.notice(`Posted to ${crewName(ctx, crew)}'s board by ${ctx.state.player.name}, Line ${line.id}: ${scoutReport(ctx, line)}`, { cause: ctx.state.player.name, place: ID, kind: "board" });
  return true;
}
/** The report on the crew's board for this line's next hearing, if anyone in the crew bought one. */
export function scoutReport(ctx: Ctx, line: WorksLine, crewId = ctx.state.player.crewId): string | null {
  const sl = slice(ctx);
  const H = nextHearing(ctx, line, ctx.state.clock.shift), s = sl.scouted[line.id];
  if (!s || s.H !== H || s.crewId !== crewId || !line.holder) return null;
  if (H >= SHIFTS_PER_ERA) return "No hearing left this era.";
  const r = counterRoll(ctx, line, H);
  const now = r.files ? `files at the hearing ${hourLabel(ctx, H)} with a Class ${r.grade} ${line.gang.kind}` : `stands down at the hearing ${hourLabel(ctx, H)}`;
  // What the state of the line would make of the same orders: the roll is fixed, the chance it is read against is not.
  const at = (state: Kept["state"]) => counterRoll(ctx, line, H, { state, dp: state === "well" ? -KEPT_SWING : state === "poor" ? KEPT_SWING : 0, dc: state === "well" ? -KEPT_CLASS : state === "poor" ? KEPT_CLASS : 0, why: "" });
  const well = at("well"), poor = at("poor");
  const turn = r.kept.state !== "well" && r.files && !well.files ? " Kept well when it decides, it would stand down."
    : r.kept.state !== "poor" && !r.files && poor.files ? ` Kept poorly when it decides, it would file, with a Class ${poor.grade}.` : "";
  return `The gang's standing orders: ${now}, as the line stands${r.kept.why ? ` (${r.kept.why})` : ""}.${turn}`;
}
/** Who bought the report on the crew's board for this line, if one is up. */
export function scoutedBy(ctx: Ctx, line: WorksLine): string | null {
  return scoutReport(ctx, line) ? slice(ctx).scouted[line.id]!.by : null;
}

/** Set the bench machine's kind and name. A new kind is a new machine: its build and certificate start again. */
export function setBench(ctx: Ctx, kind: Kind, name: string): void {
  const bot = ctx.state.player.bot;
  const nm = name.trim().toUpperCase().slice(0, 18) || bot.name;
  if (bot.kind !== kind) { delete (bot as { build?: unknown }).build; slice(ctx).cert.bench = -1; }
  bot.kind = kind;
  bot.name = nm;
  fitEngine("you", kind, (bot as { build?: unknown }).build ?? null);
  refreshOpen(ctx);
}
export function setShed(ctx: Ctx, kind: Kind, name: string): void {
  const sl = slice(ctx);
  if (!sl.shed) return;
  if (sl.shed.kind !== kind) sl.cert.shed = -1;
  sl.shed = { ...(sl.shed.kind === kind ? sl.shed : {}), kind, name: name.trim().toUpperCase().slice(0, 18) || sl.shed.name };
  refreshOpen(ctx);
}
export function certText(ctx: Ctx, m: Machine): string {
  const i = slice(ctx).cert[m];
  return i >= 0 ? `certified to Class ${CLASSES[i]}` : "not yet certified";
}

// ---------------------------------------------------------------- a hearing re-timed (form T-4 from the Offices)

/** {lineId, from, to, fixtureIds} a hearing was re-timed: the Tote moves the times on its slips with it. */
export const EV_RETIMED = "lines.retimed";

/**
 * A stamped re-timing (EV.memo, kind "retiming", target a line id) slips that line's next hearing whose docket is still
 * open by one shift. Its claims and their fixtures move with it, and claims filed later are heard at the new hour. A
 * hearing whose docket has closed is sealed and stays as it was sealed, so the form takes the line's next open one. One
 * re-timing a hearing: a second form on the same hearing is filed and does nothing.
 */
export function retime(ctx: Ctx, p: { who?: string; kind?: string; target?: string } | undefined): boolean {
  if (p?.kind !== "retiming") return false;
  const line = ctx.state.lines.find((l) => l.id === p.target);
  if (!line) return false;
  const sl = slice(ctx), crew = ctx.state.player.crewId;
  const by = whoName(ctx, String(p.who ?? "company"));
  const from = fileableHearing(ctx, line);
  if (from === null || from + 1 >= SHIFTS_PER_ERA) {
    ctx.notice(`Form T-4 for Line ${line.id}, posted by ${by}, is filed with nothing to act on: the line has no open hearing left this era.`, { cause: by, place: ID, kind: "board" });
    return false;
  }
  if (sl.retimed?.[line.id]?.to === from) {
    ctx.notice(`Form T-4 for Line ${line.id}, posted by ${by}, is filed with nothing to act on: its hearing ${hourLabel(ctx, from)} has been re-timed once already.`, { cause: by, place: ID, kind: "board" });
    return false;
  }
  const to = from + 1;
  (sl.retimed ??= {})[line.id] = { from, to, by };
  const moved: string[] = [];
  let mine = line.holder === crew;
  for (const c of sl.claims) {
    if (c.lineId !== line.id || c.hearing !== from) continue;
    c.hearing = to;
    if (c.crewId === crew) mine = true;
    const fx = c.fixtureId ? ctx.state.fixtures.find((f) => f.id === c.fixtureId) : undefined;
    if (fx && !fx.result) { fx.shift = to; moved.push(fx.id); }
  }
  if (sl.counter[line.id] === from) sl.counter[line.id] = to;
  if (sl.scouted[line.id]?.H === from) sl.scouted[line.id]!.H = to;
  ctx.emit(EV_RETIMED, { lineId: line.id, from, to, fixtureIds: moved });
  const claims = moved.length ? ` The ${moved.length === 1 ? "claim" : `${moved.length} claims`} on it ${moved.length === 1 ? "is" : "are"} heard then, and bets at the Tote move with ${moved.length === 1 ? "it" : "them"}.` : " A claim filed on it is heard at the new hour.";
  ctx.notice(`Line ${line.id}'s hearing is re-timed by form T-4, posted by ${by}: heard ${hourLabel(ctx, to)} in place of ${hourLabel(ctx, from)}.${claims}`,
    { cause: by, place: ID, kind: mine ? "hooter" : "board" });
  return true;
}

// ---------------------------------------------------------------- the Company's Audit at the lines

/** Charge to stand your machine for another crew's line against one of the Audit's claims. */
export const STAND_CHARGE = 9;
/** The Audit's card offers a line to take back where the resident's form against its holder is this or more... */
export const RETAKE_FORM = 0.5;
/** ...and against the unit the Audit would send for it next, this or more. */
export const RETAKE_HOLD = 0.45;
/** ...at the class the Audit would post with the line back in the town's hands, this many classes higher for a margin. */
export const RETAKE_STEP = 1;
/** True while Company units are up from the gate (weeks 7 and 8): the town's crews are on one side. */
export function march(ctx: Ctx): boolean { return ctx.mod(MOD.auditMarch, 0) >= 1; }
/** The Audit's claims on the calendar, soonest first. The Audit posts them and fights them at their whistle. */
export function auditClaims(ctx: Ctx): Fixture[] {
  return (ctx.state.fixtures ?? []).filter((f) => f.by === "audit" && !f.result).sort((a, b) => a.shift - b.shift || a.id.localeCompare(b.id));
}
export function auditLine(ctx: Ctx, fx: Fixture): WorksLine | undefined { return ctx.state.lines.find((l) => l.id === lineOfFixture(fx)); }
/** Who stands for a line against an Audit claim: the machine you stood for it, or the holder's keeper. */
export function auditEntry(ctx: Ctx, fx: Fixture, line: WorksLine): Fighter {
  const m = slice(ctx).stands?.[fx.id];
  return m ? playerFighter(ctx, m) : holderEntry(ctx, line);
}
/**
 * An Audit claim's entries are sealed this many shifts before it is heard: a whistle before. From then the machine
 * that stands for the line cannot be changed and the Tote takes no money on it, so a resident who reads the claim's
 * seed from the save can do nothing with it.
 */
export const AUDIT_SEAL = 2;
export const auditSealed = (ctx: Ctx, fx: Fixture) => fx.shift - ctx.state.clock.shift < AUDIT_SEAL;
/** The Audit gives a day's notice, so its claims follow the machines as they stand until the whistle before they are heard. */
export function refreshAudit(ctx: Ctx): void {
  for (const fx of auditClaims(ctx)) {
    const line = auditLine(ctx, fx);
    if (!line?.holder || auditSealed(ctx, fx)) continue;
    const b = auditEntry(ctx, fx, line);
    b.id = fx.b.id;
    fx.b = b;
  }
  syncBoxes(ctx);
}
/**
 * Whether the person may stand their machine for a line against an Audit claim. On their own crew's line it is keeping:
 * their machine goes in place of the keeper, free. On another crew's line it costs charge, and only where its form
 * against the Audit's unit is the better of the two (neighbours.md, "Crowding a neighbour out, or helping them into a
 * loss"). `quick` reads the form guide only as far as it is worked out, for a screen; the press itself works it out.
 */
export function canStand(ctx: Ctx, fx: Fixture, m: Machine, quick = false): { ok: boolean; why: string; charge: number } {
  const sl = slice(ctx), line = auditLine(ctx, fx);
  const own = line?.holder === ctx.state.player.crewId;
  const charge = own || sl.stands?.[fx.id] ? 0 : STAND_CHARGE;
  if (!line?.holder || fx.result) return { ok: false, why: "No claim stands on it.", charge };
  if (auditSealed(ctx, fx)) return { ok: false, why: "Sealed: the entry for this claim was fixed a whistle before it is heard.", charge };
  if (m === "shed") return { ok: false, why: "The shed's machine works below and on the floors. It cannot stand for a line.", charge };
  if (own && keeperOf(ctx, line) === "you") return { ok: false, why: `${residentMachine(ctx, "you").name} keeps it already.`, charge };
  // A machine does one job a shift: not two hearings at one whistle.
  const busy = busyAt(ctx, "you", fx.shift, line.id);
  if (busy) return { ok: false, why: `${residentMachine(ctx, "you").name} is entered at Line ${busy} at that whistle. A machine does one job a shift.`, charge };
  if (own) {
    const k = keeperOf(ctx, line);
    if (k && k !== "you" && ctx.lampLit(k)) {
      const theirs = unkept(fx.b) ? 0 : quick ? cachedChance(ctx, fx.b, fx.a) : chance(ctx, fx.b, fx.a);
      const yours = quick ? cachedChance(ctx, playerFighter(ctx, "bench"), fx.a) : chance(ctx, playerFighter(ctx, "bench"), fx.a);
      if (theirs !== undefined && yours !== undefined && !standsHigher(yours, theirs)) return { ok: false, why: `${machineWords(ctx, k)} stands no worse: ${pct(theirs)}% to your ${pct(yours)}%.`, charge };
    }
  }
  if (!own) {
    const keeper = holderEntry(ctx, line), me = playerFighter(ctx, "bench");
    const theirs = unkept(keeper) ? 0 : quick ? cachedChance(ctx, keeper, fx.a) : chance(ctx, keeper, fx.a);
    const yours = quick ? cachedChance(ctx, me, fx.a) : chance(ctx, me, fx.a);
    // Strictly higher, as the resident reads it: two forms that print alike are no reason to put a neighbour's keeper out.
    if (theirs !== undefined && yours !== undefined && !standsHigher(yours, theirs)) return { ok: false, why: `Their keeper stands no worse: ${pct(theirs)}% to your ${pct(yours)}%.`, charge };
  }
  if (ctx.state.player.charge < charge) return { ok: false, why: `Needs ${charge} charge.`, charge };
  return { ok: true, why: "", charge };
}
/** Stand your machine for a line against an Audit claim: keep your own crew's line, or stand in for another crew's for charge. */
export function standFor(ctx: Ctx, fixtureId: string, m: Machine = "bench"): { ok: boolean; why: string } {
  const fx = auditClaims(ctx).find((f) => f.id === fixtureId);
  if (!fx) return { ok: false, why: "That claim has been heard." };
  const can = canStand(ctx, fx, m);
  if (!can.ok) return can;
  const sl = slice(ctx), line = auditLine(ctx, fx)!;
  // On the crew's own line the resident's machine stands for this one claim and the keeper keeps the line after it.
  // Keeping it for good was what the card used to offer, and a machine that beats this unit may fold to the next, a
  // class higher for every claim the line holds off: on seed 1066 the card's keeper lost a line the crew-mate's kept.
  if (line.holder === ctx.state.player.crewId) {
    const cover = mayCover(ctx, line, "you");
    if (!cover.ok) return { ok: false, why: cover.why };
    (sl.stands ??= {})[fx.id] = "bench";
    const k = keeperOf(ctx, line);
    if (k && k !== "you" && !ctx.lampLit(k)) deed(ctx, "you", k, 1, `kept Line ${line.id} for you while your lamp was out`);
    refreshAudit(ctx);
    ctx.notice(`${ctx.state.player.name} stands ${residentMachine(ctx, "you").name} for the crew's Line ${line.id} against ${fighterLabel(fx.a)}, heard ${hourLabel(ctx, fx.shift)}. ${keeperOf(ctx, line) ? `${machineWords(ctx, keeperOf(ctx, line)!)} keeps the line after it.` : ""}`.trim(), { cause: ctx.state.player.name, place: ID, kind: "board" });
    return { ok: true, why: "" };
  }
  if (can.charge && !ctx.spendCharge(can.charge, `Standing for Line ${lineOfFixture(fx)}`)) return { ok: false, why: `Needs ${can.charge} charge.` };
  (sl.stands ??= {})[fx.id] = "bench";
  refreshAudit(ctx);
  if (can.charge) ctx.notice(`${ctx.state.player.name} stands ${residentMachine(ctx, "you").name} for ${crewName(ctx, line.holder)} at Line ${line.id} against ${fighterLabel(fx.a)}, heard ${hourLabel(ctx, fx.shift)}.`, { cause: ctx.state.player.name, place: ID, kind: "board" });
  return { ok: true, why: "" };
}
/** For an Audit claim on another crew's line: the form of its keeper and of your machine against the Audit's unit. */
export function standForm(ctx: Ctx, fx: Fixture, line: WorksLine): { keeper: Fighter; theirs: number; machine: Machine; yours: number } {
  const keeper = holderEntry(ctx, line), theirs = unkept(keeper) ? 0 : chance(ctx, keeper, fx.a);
  return { keeper, theirs, machine: "bench", yours: chance(ctx, playerFighter(ctx, "bench"), fx.a) };
}

/** When the Company comes up, claims standing against held lines are struck off: charge and fee go back. */
function strikeCrewClaims(ctx: Ctx): void {
  const sl = slice(ctx);
  if (!march(ctx)) return;
  const struck = sl.claims.filter((c) => !!ctx.state.lines.find((l) => l.id === c.lineId)?.holder);
  // A Company line a crew takes back in the march is the town's again: claims standing on it for a later hearing go too.
  if (sl.oneSide === ctx.state.clock.era) {
    if (!struck.length) return;
    const ids = new Set(struck.map((c) => c.fixtureId).filter((x): x is string => !!x));
    ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.result || !ids.has(f.id));
    sl.claims = sl.claims.filter((c) => !struck.includes(c));
    for (const c of struck) {
      if (c.paid) ctx.state.player.charge = Math.min(ctx.state.player.chargeMax, ctx.state.player.charge + c.paid);
      if (c.fee) ctx.credit(c.who, c.fee, "Transfer fee returned");
      const line = ctx.state.lines.find((l) => l.id === c.lineId)!;
      if (c.crewId === ctx.state.player.crewId) ctx.notice(`Your crew's claim on Line ${c.lineId} is struck off: ${crewName(ctx, line.holder)} took the line back for the town.${c.paid || c.fee ? " Charge and fee returned." : ""}`, { cause: crewName(ctx, line.holder), place: ID, kind: "board" });
    }
    return;
  }
  sl.oneSide = ctx.state.clock.era;
  const ids = new Set(struck.map((c) => c.fixtureId).filter((x): x is string => !!x));
  ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.result || !ids.has(f.id));
  sl.claims = sl.claims.filter((c) => !struck.includes(c));
  for (const c of struck) {
    if (c.paid) ctx.state.player.charge = Math.min(ctx.state.player.chargeMax, ctx.state.player.charge + c.paid);
    if (c.fee) ctx.credit(c.who, c.fee, "Transfer fee returned");
  }
  ctx.notice(`The Audit is up from No. 1 Gate. ${struck.length ? `${struck.length} ${struck.length === 1 ? "claim" : "claims"} against held lines ${struck.length === 1 ? "is" : "are"} struck off, charge and fee returned. ` : ""}Until the gates no crew files against another, and the gangs' weekly claims stand down. A line the Company holds may still be claimed.`,
    { cause: "The town's crews", place: ID, kind: "board" });
}

/** Put the Audit's results on the board with the hearings, so they can be watched, and settle what follows at the yard. */
function auditResults(ctx: Ctx): void {
  const sl = slice(ctx), crew = ctx.state.player.crewId, now = ctx.state.clock.shift;
  const heard = (ctx.state.places as Record<string, { heard?: { id: string; crewId: string; reason: string }[] } | undefined>).audit?.heard ?? [];
  for (const fx of ctx.state.fixtures) {
    if (fx.by !== "audit" || !fx.result || fx.shift !== now || sl.board.some((b) => b.id === fx.id)) continue;
    const rec = heard.find((x) => x.id === fx.id);
    if (sl.stands) delete sl.stands[fx.id];
    if (!rec) continue;
    const lineId = lineOfFixture(fx);
    const winner: Bout["winner"] = fx.result.winner === fx.a.id ? "a" : fx.result.winner === fx.b.id ? "b" : null;
    sl.board.push({
      id: fx.id, lineId, shift: fx.shift, era: ctx.state.clock.era, a: packF(fx.a), b: packF(fx.b), seed: fx.seed, aCrew: "company", bCrew: rec.crewId,
      winner, seconds: fx.result.seconds, reason: rec.reason, took: winner === "a", yours: rec.crewId === crew || fx.b.owner === "you", kind: "hearing",
    });
    if (winner === "b") certify(ctx, fx.b, fx.a);
    if (!unkept(fx.b)) foughtNow(ctx, fx.b);
    if (winner === "a") {
      delete sl.keptBy[lineId]; delete sl.lost[lineId];
      if (fx.b.owner && sl.machines[fx.b.owner]) { sl.sore[fx.b.owner] = 1; (sl.soreVs ??= {})[fx.b.owner] = packF(fx.a); }
      (sl.gone ??= {})[lineId] = { crewId: rec.crewId, at: now };
    }
    if (rec.crewId !== crew) continue;
    if (winner === "a") sl.stats.fell++; else sl.stats.defended++;
  }
}

/**
 * The yard's docket lines for the Audit: a claim on your own line, the claim where your machine would do most for a
 * neighbour, a Company line to take back for the town, and a machine already stood. They are signed as the Audit's (`from`), because the docket leads weeks 7 and 8 with the Audit's most urgent
 * job and reads that from the Audit's lines; the form and the stand are the yard's to work out.
 */
function auditDocket(ctx: Ctx): DocketLine[] {
  const AUDIT = "audit";
  const out: DocketLine[] = [], sl = slice(ctx), crew = ctx.state.player.crewId, now = ctx.state.clock.shift;
  const open = auditClaims(ctx);
  const span = (H: number): DocketLine["span"] => (H - now <= SHIFTS_PER_DAY ? "tonight" : "week");
  // The docket's Audit card is the first of these that is tonight's. A claim on your crew's line leads when its form is
  // under evens, because then there is something to do about it at the yard; otherwise it waits behind the jobs below,
  // and the week's strip still shows it.
  const own = open.find((f) => auditLine(ctx, f)?.holder === crew);
  let ownLine: DocketLine | null = null;
  if (own) {
    const line = auditLine(ctx, own)!, p = unkept(own.b) ? 0 : chance(ctx, own.b, own.a);
    const k = keeperOf(ctx, line), sealed = auditSealed(ctx, own);
    // Keeping: where a crew-mate's machine stands and yours does better against the unit, put yours in its place.
    const mine = k !== "you" && !sealed ? chance(ctx, playerFighter(ctx), own.a) : 0;
    const better = k !== "you" && !sealed && mine - p >= 0.05 && !busyAt(ctx, "you", own.shift, line.id);
    const stands = unkept(own.b) ? "No machine stands for the line" : `${own.b.owner === "you" ? "Your " : own.b.owner ? `${whoName(ctx, own.b.owner)}'s ` : ""}${own.b.name} stands for it, form ${pct(p)}%`;
    // The posted unit by name, class and kind, when it filed and when entries seal, and your machine as fitted against it.
    const posted = `${own.a.name}, a Class ${own.a.grade ?? "?"} ${own.a.kind}, filed ${hourLabel(ctx, filedAt(own))}; entries seal ${hourLabel(ctx, sealsAt(own))}`;
    const yours = sealed ? ". The entry is sealed" : k === "you" ? ". Try it against the unit at the bench" : better ? `. Your ${residentMachine(ctx, "you").name} as fitted stands at ${pct(mine)}%: stand it for this claim`
      : `. Your ${residentMachine(ctx, "you").name} as fitted: ${pct(mine)}%. Try it against the unit at the bench`;
    ownLine = { span: span(own.shift), text: `The Audit claims your crew's Line ${line.id}, heard ${hourLabel(ctx, own.shift)}: ${posted}. ${stands}${yours}`, pay: `keep Line ${line.id} (${GOOD_LABEL[line.good]}) to the gates`, mark: true, charge: 0, go: { place: ID, sub: sealed ? "board" : `unit:${own.id}` }, from: AUDIT };
    // It leads only where there is something to do about it (your machine stands better); a claim on your line you can do
    // nothing about waits behind a stand or a line to take back, which the card would otherwise hide (keeper three).
    if (better && !sealed) { out.push(ownLine); ownLine = null; }
  }
  // The claim heard within the day where one of your machines would do most for another crew.
  let best: { fx: Fixture; line: WorksLine; form: ReturnType<typeof standForm> } | null = null;
  if (ctx.state.player.charge >= STAND_CHARGE) {
    for (const fx of open) {
      const line = auditLine(ctx, fx);
      if (!line?.holder || line.holder === crew || sl.stands?.[fx.id] || fx.shift - now > SHIFTS_PER_DAY || auditSealed(ctx, fx) || busyAt(ctx, "you", fx.shift, line.id)) continue;
      const form = standForm(ctx, fx, line);
      if (standsHigher(form.yours, form.theirs) && (!best || form.yours - form.theirs > best.form.yours - best.form.theirs)) best = { fx, line, form };
    }
  }
  if (best) {
    const { fx, line, form } = best;
    const l: DocketLine & { worth: number } = {
      span: "tonight", text: `Stand ${residentMachine(ctx, "you").name} for ${crewName(ctx, line.holder)} at Line ${line.id}, heard ${hourLabel(ctx, fx.shift)}; entries seal ${hourLabel(ctx, sealsAt(fx))}. ${fx.a.name} is a Class ${fx.a.grade ?? "?"} ${fx.a.kind}: your form ${Math.round(form.yours * 100)}%, their ${form.keeper.name}'s ${Math.round(form.theirs * 100)}%`,
      pay: `Line ${line.id} stays the town's, and the stand is entered under your name`, mark: true, charge: STAND_CHARGE, go: { place: ID, sub: `unit:${fx.id}` }, worth: 1000, from: AUDIT,
    };
    out.push(l);
  }
  // A line the Company holds may still be claimed in the ordinary way. In the march that is taking it back for the town:
  // a line the Audit took first, then the soonest hearing. Filing that closes within the day is tonight's.
  // The card knows how the Company reckons the town (audit/rules.ts, townStep): at `press` lines or more every unit
  // files a class higher, against every crew. A line taken back that lifts the town into that band costs the other
  // crews more than it gains (seed 2026: the card's retakes held the town at six and it ended on one line, six left
  // alone), so the card does not offer it.
  const heldN = ctx.state.lines.filter((l) => l.holder).length;
  const pressed = AUDIT_TUNE.press > 0 && heldN + 1 >= AUDIT_TUNE.press;
  if (march(ctx) && !pressed) {
    const lostAt = new Map(ctx.state.fixtures.filter((f) => f.by === AUDIT && f.result?.winner === f.a.id).map((f) => [lineOfFixture(f), f.shift] as const));
    const cand = ctx.state.lines.filter((l) => !l.holder && canFile(ctx, l).ok)
      .sort((x, y) => Number(lostAt.has(y.id)) - Number(lostAt.has(x.id)) || fileableHearing(ctx, x)! - fileableHearing(ctx, y)!);
    for (const l of cand.slice(0, 4)) {
      const me = playerFighter(ctx), p = chance(ctx, me, holderEntry(ctx, l)), H = fileableHearing(ctx, l)!;
      if (p < RETAKE_FORM) continue;
      // Good advice looks one fight on: a line won back is kept by the machine that won it and meets the Audit's next
      // unit. A line taken back and lost again goes to that stronger unit and is harder for every crew to win (measured
      // on seed 314: the docket's weak retakes cost the town a line), so the card offers it only where the resident's
      // machine would likely hold it too.
      // The next unit's kind is drawn when it files; the line's own gang's kind stands for it here.
      if (H + CLOSE < SHIFTS_PER_ERA && chance(ctx, me, ctx.engine.company(l.gang.kind, shiftClass(unitClass(ctx, H + CLOSE, heldN + 1), RETAKE_STEP))) < RETAKE_HOLD) continue;
      const lost = lostAt.get(l.id);
      out.push({
        span: H - CLOSE - now < SHIFTS_PER_DAY ? "tonight" : "week", mark: true, charge: CLAIM_CHARGE, go: { place: ID, sub: "board" }, from: AUDIT,
        text: `Take Line ${l.id} back for the town. ${lost !== undefined ? `The Audit took it ${hourLabel(ctx, lost)}` : "The Company holds it"}, and it can be claimed in the ordinary way at its hearing, ${hourLabel(ctx, H)}: ${me.name} against the ${holderLabel(ctx, l)}, form ${Math.round(p * 100)}%. A claim costs ${costWords(ctx)}`,
        pay: `Line ${l.id} (${GOOD_LABEL[l.good]}) the town's again. Held at the gates, it is entered in the Register with your crew`,
      });
      break;
    }
  }
  if (ownLine) out.push(ownLine);
  // A machine already stood is a reminder, so it comes after the jobs still to do.
  const stood = open.find((f) => sl.stands?.[f.id] && auditLine(ctx, f)?.holder !== crew);
  if (stood) {
    const line = auditLine(ctx, stood);
    if (line) out.push({ span: span(stood.shift), text: `${stood.b.name} stands for ${crewName(ctx, line.holder)} at Line ${line.id}, heard ${hourLabel(ctx, stood.shift)}. Against a Class ${stood.a.grade ?? "?"} ${stood.a.kind}, form ${Math.round(chance(ctx, stood.b, stood.a) * 100)}%`, pay: `Line ${line.id} stays the town's`, charge: 0, go: { place: ID, sub: "board" }, from: AUDIT });
  }
  return out;
}

// ---------------------------------------------------------------- the Audit, the whistle

export function onAudit(ctx: Ctx): void {
  const sl = slice(ctx);
  for (const l of ctx.state.lines) { l.holder = null; delete l.heldSince; }
  tendHours(ctx);
  sl.claims = [];
  sl.stands = {};
  sl.counter = {};
  sl.scouted = {};
  sl.retimed = {};
  sl.keptBy = {};
  sl.lost = {};
  sl.stoodFor = {};
  sl.gone = {};
  for (const id of Object.keys(sl.fires ?? {})) delete ctx.state.flags[fireFlag(id)];
  sl.fires = {};
  ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.by !== ID);
  ctx.notice("At the Audit every line returns to its Company gang. Claims are struck off.", { cause: "The Company", place: ID });
}

export function whistle(ctx: Ctx): void {
  seenElsewhere(ctx);
  tendFires(ctx);
  strikeCrewClaims(ctx);
  fightDue(ctx);
  strikeCrewClaims(ctx);
  auditResults(ctx);
  const now = ctx.state.clock.shift;
  ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.by !== ID || f.shift >= now - SHIFTS_PER_WEEK);
  const sl = slice(ctx);
  for (const [id, r] of Object.entries(sl.retimed ?? {})) if (r.to < now) delete sl.retimed![id];
  tendHours(ctx);
  simBench(ctx);
  refreshOpen(ctx);
  simChalk(ctx);
  companyCounterClaims(ctx);
  simFile(ctx);
  // A fourth whistle on Saturdays, by the town's resolution: the residents in town look at the board a second time at 22.00.
  if (ctx.mod(MOD.fourthWhistle, 0) >= 1 && ctx.day() === 5 && ctx.whistle() === 2) simFile(ctx);
  postReady(ctx);
  simRelieve(ctx);
  simStrays(ctx);
  refreshAudit(ctx);
}

// ---------------------------------------------------------------- docket and badge

export function docket(ctx: Ctx): DocketLine[] {
  const out: DocketLine[] = [];
  const now = ctx.state.clock.shift;
  const crew = ctx.state.player.crewId;
  const span = (H: number): DocketLine["span"] => (H - now <= SHIFTS_PER_DAY ? "tonight" : "week");
  out.push(...auditDocket(ctx));
  for (const c of yourClaims(ctx).slice(0, 2)) {
    const line = ctx.state.lines.find((l) => l.id === c.lineId);
    if (!line) continue;
    const a = claimantFighter(ctx, c, line), b = holderEntry(ctx, line);
    const p = chance(ctx, a, b);
    const e = c.entrant ?? c.who;
    const fought = e === c.who ? "" : `, fought by ${e === "you" ? "your" : `${whoName(ctx, e)}'s`} ${a.name}`;
    const asked = c.ask?.state === "open" ? `. ${c.ask.to === "you" ? "You are" : `${whoName(ctx, c.ask.to)} is`} asked to stand ${residentMachine(ctx, c.ask.to).name}` : "";
    out.push({ span: span(c.hearing), text: `${c.who === "you" ? "Your claim" : `${whoName(ctx, c.who)}'s claim for your crew`} on Line ${line.id}${fought}, heard ${hourLabel(ctx, c.hearing)}: ${a.name} against ${fighterLabel(b)}, form ${Math.round(p * 100)}%${asked}`, pay: `Line ${line.id} makes ${GOOD_LABEL[line.good]}`, charge: 0, go: { place: ID, sub: "board" } });
  }
  for (const line of ctx.state.lines.filter((l) => l.holder === crew)) {
    const cs = claimsFor(ctx, line.id).filter((c) => c.crewId !== crew);
    const co = cs.find((c) => c.crewId === "company");
    if (!cs.length) continue;
    const H = cs[0]!.hearing, k = keeperOf(ctx, line);
    // Whose machine keeps it, and whether its keeper is about. The person may put their own machine in its place.
    const keeps = k ? `${k === "you" ? "Your" : `${whoName(ctx, k)}'s`} ${residentMachine(ctx, k).name} keeps it${k !== "you" && !ctx.lampLit(k) ? `, and ${whoName(ctx, k)}'s lamp is out` : ""}` : "No machine keeps it";
    out.push({ span: span(H), text: `${co ? `Line ${line.id} faces a Company claim, Class ${co.grade} ${line.gang.kind}, ${hourLabel(ctx, H)}` : `Line ${line.id} faces ${cs.length} claim${cs.length > 1 ? "s" : ""} at ${hourLabel(ctx, H)}`}. ${keeps}`, pay: `keep Line ${line.id} (${GOOD_LABEL[line.good]})`, mark: true, charge: 0, go: { place: ID, sub: "board" } });
    if (out.length >= 4) break;
  }
  // A line well kept draws less of the Company: within two days of the gang's decision, its chance and class as the line
  // stands, and the bin or the dock that moves them.
  for (const line of ctx.state.lines.filter((l) => l.holder === crew)) {
    if (out.length >= 5) break;
    const pv = counterPreview(ctx, line);
    if (!pv || pv.at - now > 2 * SHIFTS_PER_DAY) continue;
    // Within a day of the decision it is the crew's own business, with the dock and the bins: among YOURS.
    out.push({ span: pv.at - now <= SHIFTS_PER_DAY ? "yours" : "week", mark: pv.roll.kept.state === "poor", text: `Line ${line.id}'s hearing ${hourLabel(ctx, pv.H)}: the gang's chance of filing a claim is ${Math.round(pv.roll.p * 100)} in 100, with a Class ${pv.roll.grade} unit, judged as the line stands after ${hourLabel(ctx, pv.at)}.${keptHow(pv.roll.kept)}${pv.roll.kept.state === "neutral" && pv.roll.kept.why ? ` ${KEPT_DOCK} or fewer would cut the chance by ${Math.round(KEPT_SWING * 100)} and the unit by a class.` : ""}`, pay: `keep Line ${line.id} (${GOOD_LABEL[line.good]})`, charge: 0, go: { place: ID, sub: "board" } });
  }
  // Entries by rule: the claim the order names, one press at the yard.
  const rule = byRuleLine(ctx);
  if (rule) {
    const H = fileableHearing(ctx, rule)!;
    out.push({ span: span(H), mark: true, text: `Entries by rule: Line ${rule.id}, ${holderLabel(ctx, rule)}, is at or under Class ${byRuleClass(ctx)}. Heard ${hourLabel(ctx, H)}; one press at the yard files the claim for ${costWords(ctx)}`, pay: `Line ${rule.id} makes ${GOOD_LABEL[rule.good]}`, charge: CLAIM_CHARGE, go: { place: ID, sub: "board" } });
  }
  // In the march the Audit's line above offers the claim on a Company line, as taking it back for the town.
  if (!rule && !yourClaims(ctx).length && !march(ctx)) {
    const cand = ctx.state.lines.filter((l) => canFile(ctx, l).hearing !== null && l.holder !== crew && !claimsFor(ctx, l.id).some((c) => c.crewId === crew))
      .sort((x, y) => (fileableHearing(ctx, x) ?? 1e9) - (fileableHearing(ctx, y) ?? 1e9));
    let tries = 0;
    for (const l of cand) {
      if (tries++ >= 3) break;
      const p = chance(ctx, playerFighter(ctx), holderEntry(ctx, l));
      if (p < 0.4) continue;
      const H = fileableHearing(ctx, l)!;
      out.push({ span: span(H), text: `Line ${l.id} hearing ${hourLabel(ctx, H)}: ${holderLabel(ctx, l)}. Form guide ${Math.round(p * 100)}%; a claim costs ${costWords(ctx)}`, pay: `Line ${l.id} makes ${GOOD_LABEL[l.good]}`, charge: CLAIM_CHARGE, go: { place: ID, sub: "board" } });
      break;
    }
  }
  const s = denned(ctx)[0];
  if (s) out.push({ span: "tonight", text: `Stray ${s.name} (Class ${s.grade} ${s.kind}) denned by Line ${s.lineId}: clear it for ${STRAY_CHARGE} charge`, pay: `bounty ${strayPay(s)} cr and its hoard (${hoardText(s)})`, charge: STRAY_CHARGE, go: { place: ID, sub: "board" } });
  return out.slice(0, 6);
}

export function badge(ctx: Ctx): string | undefined {
  const now = ctx.state.clock.shift;
  const today = ctx.state.fixtures.filter((f) => f.by === ID && !f.result && f.shift > now && ctx.day(f.shift) === ctx.day(now) && f.shift - now < SHIFTS_PER_DAY);
  const n = new Set(today.map((f) => lineOfFixture(f))).size;
  return n ? `${n} today` : undefined;
}

// ---------------------------------------------------------------- a board mid-era, for #lines/demo

export function setupDemo(ctx: Ctx): void {
  const sl = slice(ctx);
  if (sl.demo) return;
  sl.demo = true;
  const now = ctx.state.clock.shift;
  const crews = (ctx.state.crews ?? []).filter((c) => !c.isPlayers).map((c) => c.id);
  // Some lines already in crews' hands, as if earlier hearings had gone their way.
  ["12-A", "17-B", "23-A", "7-C"].forEach((id, i) => {
    const l = ctx.state.lines.find((x) => x.id === id);
    const crew = crews[i % crews.length];
    if (l && !l.holder && crew) {
      l.holder = crew; l.heldSince = now - SHIFTS_PER_WEEK * (1 + (i % 2));
      const keeper = ctx.crew(crew)?.members[0];
      if (keeper) sl.keptBy[l.id] = keeper;
    }
  });
  // A finished hearing of yours: your machine against the gang on the easiest line, fought at this whistle.
  const easy = [...ctx.state.lines].filter((l) => l.holder !== ctx.state.player.crewId).sort((x, y) => classIdx(x.gang.grade) - classIdx(y.gang.grade))[0];
  if (easy) {
    // As if the gang had taken it back at its last hearing.
    easy.holder = null;
    delete easy.heldSince;
    const gone = new Set(sl.claims.filter((c) => c.lineId === easy.id).map((c) => c.fixtureId));
    sl.claims = sl.claims.filter((c) => c.lineId !== easy.id);
    ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.result || !gone.has(f.id));
    const c: Claim = { id: `c${ctx.state.clock.era}.${easy.id}.${now}.${ctx.state.player.crewId}`, lineId: easy.id, crewId: ctx.state.player.crewId, who: "you", entrant: "you", hearing: now, filed: now - 6 };
    const fx: Fixture = { id: fixtureId(ctx, c), shift: now, title: `Hearing, Line ${easy.id}`, by: ID, a: playerFighter(ctx), b: holderEntry(ctx, easy), seed: ctx.seedFor(`lines.demo.${easy.id}`), stake: `Line ${easy.id} (${GOOD_LABEL[easy.good]})` };
    c.fixtureId = fx.id;
    sl.claims.push(c);
    ctx.state.fixtures.push(fx);
    sl.stats.filed++;
    fightDue(ctx);
  }
  // A pending claim of yours on the next line you could take.
  const next = ctx.state.lines.filter((l) => canFile(ctx, l).hearing !== null && l.holder !== ctx.state.player.crewId && !l.holder)
    .sort((x, y) => classIdx(x.gang.grade) - classIdx(y.gang.grade))[0];
  if (next) fileClaim(ctx, next.id, "bench", { free: true });
  // The other crews at the board.
  for (let i = 0; i < 4; i++) simFile(ctx, 2);
  companyCounterClaims(ctx);
  postReady(ctx);
}
