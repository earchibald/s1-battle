/**
 * The Company's Audit: weeks 7 and 8 of an era. DOM-free.
 *
 * The Audit is posted (Monday of week 7, or a week sooner by resolution), Company units come up from No. 1 Gate and file
 * a claim against a held line at every whistle, a class higher every few whistles, in an order of march set by the
 * stores conveyor. The claims are fixtures on the calendar (by "audit"), fought here by the holding crew's keeper. In
 * week 8 the town passes one resolution for the next era. At the last whistle the town's picture is taken and kept.
 */
import { CLASSES, type ClassLetter, type Fighter, type Kind } from "../../engine/api";
import { EV, MOD } from "../../core/keys";
import { GOOD_LABEL, SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type DocketLine, type Fixture, type WorksLine } from "../../core/types";

export const ID = "audit";
/** The Audit has no screen of its own: its picture is drawn at the yard, `#lines/picture`. */
export const ID_YARD = "lines";
/** Monday 06.00 of week 7: the Company starts up from the gate. */
export const MARCH_FROM = SHIFTS_PER_WEEK * 6;
/** Monday 06.00 of week 8: the resolution opens. */
export const VOTE_FROM = SHIFTS_PER_WEEK * 7;
/** A claim is heard this many whistles after it is filed. */
export const CLAIM_AHEAD = 3;
/**
 * The march's figures. The Company reads each keeper's record and sends the unit (kind, and class within two of the
 * day's) whose fight with that keeper stands nearest a figure: `match` in 100, `matchLow` while the town holds `ease`
 * lines or fewer, `matchHigh` while it holds `press` or more (`matchBand` switches the town's count in). The day's class
 * rises every `classEvery` whistles from `classStart` (2 is Class C) to `classTop`. The Company files `week7` claims a
 * whistle in week 7 and `week8` in week 8. `escalate`, `counter`, `few`, `many`, `rest`, `per7`/`per8`, `easeCrew`/
 * `pressCrew` and `salt` are other shapes of the march kept for the measuring scripts, off.
 *
 * Keeper three (R3: the verdict's "a climax from Monday of week 7 to Thursday of week 8", then nine whistles of waiting)
 * retuned it from a class every 6 whistles to Class I, two claims a whistle to the end. With a line the Audit took
 * answering a claim at any whistle (lines/rules.ts, heardDaily), shapes were played over ten towns of 24 with the
 * Audit's fights drawn four ways (salt 0 to 3). A fixed ladder leaves the count to which keeper kinds the town has: a
 * keeper no unit of its line's gang can touch holds any class (seed 1234 held 8 with keepers that had held off 6 to 8
 * claims each), and with those gone the same towns ended on 0 or 1. Matching the fight to the keeper takes the kinds'
 * luck out: every Audit hearing is a contest at a known figure, the count at the gates follows the figure, and a
 * resident's stand-in, of another kind than the keeper, is often the better machine against a unit chosen for the
 * keeper. A hard band at six lines made a resident's saved lines cost the other crews (their saves held the town in
 * it: seed 2026 ended on one line, six left alone), so `press` stands at eight, where only a town that has kept most of
 * its lines meets it, and the card offers no line to take back that would lift the town into it (lines/rules.ts).
 * Measured with these figures over four draws of the Audit's fights (salt 0 to 3): the gates held 2 to 6 in 9, 10, 8
 * and 10 towns of 10, the count changed in the last three whistles in 9, 6, 8 and 7, and a docket-following resident
 * kept 2.9, 1.6, 2.2 and 1.2 more lines, as many or more in 10, 8, 10 and 10. Where the resident ended worse (seed 5
 * and 2026 in the second draw) the other three draws of the same town end better: their own lines taken back stood in
 * for lines another crew would have taken back with a better keeper, and the rest is how one fight cascades.
 * scripts/works-audit-check.ts prints the table for the first two draws and bars them together.
 */
export const TUNE = { classEvery: 12, classStart: 2, week7: 1, week8: 2, classTop: 7, rest: 0, few: 0, many: 0, press: 8, ease: 3, easeCrew: 0, pressCrew: 0, counter: 0, match: 0.72, matchBand: 1, matchLow: 0.95, matchHigh: 0.6, escalate: 0, per7: 0, per8: 0, salt: 0 };
export const CLASS_EVERY = TUNE.classEvery;
/**
 * Claims the Company files at a given shift's whistle. With `per7`/`per8` set, one claim a whistle for every so many lines
 * the town holds, rounded up; otherwise `week7`/`week8` a whistle, and in week 8 the week 7 rate once the town holds `few`
 * lines or fewer.
 */
export function claimsAt(shift: number, held = Infinity): number {
  const w8 = shift >= VOTE_FROM, per = w8 ? TUNE.per8 : TUNE.per7;
  if (per > 0) return Number.isFinite(held) ? Math.max(1, Math.ceil(held / per)) : w8 ? TUNE.week8 : TUNE.week7;
  if (!w8 || held <= TUNE.few) return TUNE.week7;
  return TUNE.many > 0 && held >= TUNE.many ? TUNE.week8 + 1 : TUNE.week8;
}

export interface ResolutionDef { id: "saturday" | "notice" | "train"; name: string; does: string; wired: string }
export const RESOLUTIONS: ResolutionDef[] = [
  { id: "saturday", name: "A fourth whistle on Saturdays", does: "A second issue of charge at Saturday 22.00, and every held line makes a fourth shift's output over Saturday's three whistles, every week of the era.", wired: "In force: the charge for a resident, the output for every crew's lines, and a second turn at 22.00 for the town's residents at the wall, the sidings and the board." },
  { id: "notice", name: "A longer notice before the Audit", does: "The Audit is posted on Monday of week 6, a week sooner. The Company still starts up from the gate in week 7.", wired: "In force." },
  { id: "train", name: "A second scarce good on the train", does: "The goods train takes a second export order on Tuesdays, every week of the era.", wired: "In force through the town's second export order." },
];
const HABIT_VOTE: Record<string, ResolutionDef["id"][]> = {
  hauler: ["train", "train", "saturday"], builder: ["train", "notice", "train"], keeper: ["notice", "notice", "saturday"],
  delver: ["saturday", "saturday", "notice"], clerk: ["saturday", "notice", "train"], punter: ["saturday", "train", "notice"],
};

export interface Deed { text: string; weight: number }
/** What the march did at one line: whose machines stood for it against the Audit, and how it ended. */
export interface LineLog {
  /** Each machine that stood for the line against an Audit claim: owner id, machine, crew it stood for, claims held and lost. */
  stood: { who: string; machine: string; crewId: string; held: number; lost: number }[];
  /** When the Audit took it, by which unit. */
  lost?: { at: number; unit: string; cls: string };
  /** When a crew took it back from the Audit, and whose claim it was. */
  back?: { at: number; who: string; crewId: string };
}
/** The last three days of the march: a line taken back from the Audit then and held to the gates stands twice in the picture. */
export const LAST_DAYS = 3 * SHIFTS_PER_DAY;
export interface PictureLine {
  lineId: string; good: string;
  /** The crew holding it at the gates, or null for the Company. */
  crew: string | null; crewId: string | null;
  /** "mara's BRADAWL held 3, lost 0", one entry a machine. */
  stood: { name: string; machine: string; crew: string; held: number; lost: number; you: boolean }[];
  lost?: { when: string; unit: string; cls: string };
  back?: { when: string; by: string; crew: string; late: boolean };
}
export interface Picture {
  era: number;
  /** Lines the town held when the Audit was posted, and at the gates. */
  goingIn: number;
  held: { lineId: string; good: string; crew: string }[];
  claims: { filed: number; held: number; lost: number };
  wall: { crates: number; topped: string[] };
  chairs: { what: string; who: string }[];
  firsts: { what: string; who: string }[];
  residents: { name: string; crew: string; deed: string }[];
  resolution: { name: string; votes: number; of: number } | null;
  /** Every line as the gates found it, with who stood for it (absent in a picture taken before keeper three). */
  lines?: PictureLine[];
  /** The town's tally: lines held, with a line taken back in the last three days counted twice. */
  tally?: number;
  /** The monument's courses, by name, as the town had them at the gates; null when the town keeps no monument. */
  monument?: { courses: { n: number; title?: string; names: string[] }[]; crates: number; total: number; hands: string[] } | null;
  /** The person at the gates: what is cancelled and what is kept. */
  you?: { name: string; crew: string; crewId: string; deed: string; credits: number; crates: number; brass: number; tape: number; tickets: number; articles: number; kit: number };
}
export interface AuditState {
  era: number;
  posted: boolean;
  goingIn: Record<string, number>;
  filed: number; held: number; lost: number;
  /** Claims not heard because the line had already gone back to the Company. */
  voided: number;
  /** Where the order of march has got to. */
  cursor: number;
  votes: Record<string, string>;
  deeds: Record<string, Deed>;
  wall: { crates: number; topped: string[] };
  chairs: { what: string; who: string }[];
  /** The resolution in force this era, and the era that passed it. */
  inForce: { id: string; passedIn: number; votes: number; of: number } | null;
  pictures: Picture[];
  /** Shift of this era at which the carried-over notice was posted (-1 until then). */
  told: number;
  /** Claims heard, newest last: who held the line and how the fight ended. The yard reads it for its result slips. */
  heard: { id: string; crewId: string; reason: string }[];
  /** Residents who have opened the Secretary's strongroom on the Board floor this era: their turn on the resolution counts double. */
  drafts: string[];
  /** Claims a resident's machine stood for on another crew's line: held and lost. */
  stood: { held: number; lost: number };
  /** Hooter lines held back until the end of the whistle, so that the Audit's word is the newest on the strip. */
  say: { rank: number; text: string; cause: string; place: string }[];
  /**
   * Lines the Audit has taken back, by line id, with the gang's plate as it stood before: the Audit's unit stays on the
   * line for the rest of the era, at its own class, and the plate goes back up at the gates.
   */
  plates: Record<string, { grade: ClassLetter; name: string }>;
  /** The march at each line, by line id: for the picture. */
  log: Record<string, LineLog>;
  /** Audit claims each line has held off since its crew last took it: with `TUNE.escalate`, the next unit stands higher. */
  def?: Record<string, number>;
}
/** A founding as print names it. The town's event carries its key ("clerk"); the picture and the deeds print the name. */
const FOUNDING_WORDS: Record<string, string> = { clerk: "the Clerk of Works", treasurer: "the Treasurer", marshal: "the Marshal", mayoralty: "the mayoralty", school: "the school" };
export const foundingWords = (what: string): string => FOUNDING_WORDS[what] ?? what;
/** Queue a hooter line. The higher the rank, the later it sounds, and the strip shows the latest first. */
function hoot(s: AuditState, rank: number, text: string, cause: string, place = "knockon"): void { s.say.push({ rank, text, cause, place }); }
/** Sound what the Audit has to say this whistle. State of the Works calls it last of all; alone, the Audit calls it itself. */
export function soundAudit(ctx: Ctx): void {
  const s = A(ctx);
  for (const x of s.say.splice(0).sort((a, b) => a.rank - b.rank)) ctx.notice(x.text, { kind: "hooter", cause: x.cause, place: x.place });
}
function fresh(era: number): AuditState {
  return {
    era, posted: false, goingIn: {}, filed: 0, held: 0, lost: 0, voided: 0, cursor: 0, votes: {}, deeds: {}, wall: { crates: 0, topped: [] }, chairs: [],
    inForce: null, pictures: [], told: -1, heard: [], drafts: [], stood: { held: 0, lost: 0 }, say: [], plates: {}, log: {},
  };
}
export function A(ctx: Ctx): AuditState {
  const s = ctx.place<AuditState>(ID, () => fresh(ctx.state.clock.era));
  s.heard ??= []; s.drafts ??= []; s.stood ??= { held: 0, lost: 0 }; s.say ??= []; s.plates ??= {}; s.log ??= {};
  return s;
}

const now = (ctx: Ctx) => ctx.state.clock.shift;
const crewName = (ctx: Ctx, id: string | null) => (id ? ctx.crew(id)?.name ?? id : "the Company");
const nameOf = (ctx: Ctx, id: string) => ctx.resident(id)?.name ?? id;
export const heldLines = (ctx: Ctx): WorksLine[] => ctx.state.lines.filter((l) => l.holder);
export const whistlesLeft = (ctx: Ctx) => SHIFTS_PER_ERA - now(ctx);
/** "12 whistles to the gates", or "1 whistle". */
export const toGates = (ctx: Ctx) => `${whistlesLeft(ctx)} ${whistlesLeft(ctx) === 1 ? "whistle" : "whistles"} to the gates`;
export function resolutionDef(id: string | undefined): ResolutionDef | undefined { return RESOLUTIONS.find((r) => r.id === id); }
export function inForce(ctx: Ctx, id: ResolutionDef["id"]): boolean { return A(ctx).inForce?.id === id; }
/** The shift at which the Audit is posted this era. */
export function postAt(ctx: Ctx): number { return inForce(ctx, "notice") ? MARCH_FROM - SHIFTS_PER_WEEK : MARCH_FROM; }
export function phase(ctx: Ctx): "before" | "posted" | "march" | "last" {
  const n = now(ctx);
  if (n < postAt(ctx)) return "before";
  if (n < MARCH_FROM) return "posted";
  return n >= SHIFTS_PER_ERA - 1 ? "last" : "march";
}

/** What the mains do to the march, read from State of the Works (absent or a stub is the Company's own setting). */
function mainSetting(ctx: Ctx, main: string): string {
  const m = (ctx.state.places.knockon as { mains?: Record<string, { voted?: string; thrown?: { setting: string }; order?: { setting: string } }> } | undefined)?.mains?.[main];
  return m?.thrown?.setting ?? m?.order?.setting ?? m?.voted ?? "";
}
/** The order of march: from the far end of the works with the conveyor to the lines, from the gate end with it to the gate. */
export function marchOrder(ctx: Ctx): WorksLine[] {
  const lines = [...ctx.state.lines];
  return mainSetting(ctx, "conveyor") === "gate" ? lines : lines.reverse();
}
export function marchText(ctx: Ctx): string {
  const gate = mainSetting(ctx, "conveyor") === "gate";
  const open = mainSetting(ctx, "shutters") === "open";
  return `${gate ? "The conveyor runs to the gate, so the Company starts with the lines nearest the yard" : "The conveyor runs to the lines, so the Company starts with the lines farthest from the yard"}${open ? ", and with the shutters open its units stand a class higher" : ""}.`;
}
/** Every `TUNE.escalate` claims a line holds off, the next the Company files on it stands a class higher. */
export function lineStep(ctx: Ctx, lineId?: string): number {
  return TUNE.escalate > 0 && lineId ? Math.floor((A(ctx).def?.[lineId] ?? 0) / TUNE.escalate) : 0;
}
/** Class of the unit the Company sends at a given shift, against a given line when one is named. */
export function unitClass(ctx: Ctx, shift = now(ctx), lineId?: string): ClassLetter {
  const steps = Math.max(0, Math.floor((shift - MARCH_FROM) / TUNE.classEvery));
  const extra = (mainSetting(ctx, "shutters") === "open" ? 1 : 0) + Math.round(ctx.mod(MOD.gangClass, 0));
  return CLASSES[Math.max(0, Math.min(CLASSES.length - 1, Math.min(TUNE.classTop, TUNE.classStart + steps) + lineStep(ctx, lineId) + extra))]!;
}
/**
 * The class an Audit claim is fought at, read at its hearing: as filed, save that a town holding `ease` lines or fewer
 * meets the day's plain unit (no step for what the line has held off) a class lower, and one holding `press` or more
 * meets the filed unit a class higher. Null when the claim's unit has no class.
 */
export function hearingGrade(ctx: Ctx, fx: Fixture): ClassLetter | null {
  if (!fx.a.grade) return null;
  if (TUNE.match > 0 && TUNE.matchBand > 0) return fx.a.grade;
  const n = heldLines(ctx).length, filed = CLASSES.indexOf(fx.a.grade);
  // By the crew: what the crew holding this line holds, so that one crew's lines kept never harden another crew's.
  const holder = ctx.state.lines.find((l) => l.id === fxLine(fx))?.holder ?? null;
  const c = holder ? ctx.state.lines.filter((l) => l.holder === holder).length : 0;
  const easy = (TUNE.ease > 0 && n <= TUNE.ease) || (TUNE.easeCrew > 0 && !!holder && c <= TUNE.easeCrew);
  const hard = (TUNE.press > 0 && n >= TUNE.press) || (TUNE.pressCrew > 0 && !!holder && c >= TUNE.pressCrew);
  let g = filed;
  if (easy) g = Math.min(filed, CLASSES.indexOf(unitClass(ctx, fx.shift))) - 1;
  else if (hard) g = filed + 1;
  return CLASSES[Math.max(0, Math.min(CLASSES.length - 1, g))]!;
}

/**
 * Who stands for a held line: the machine that keeps it, as the yard has it (`places.lines.keptBy[lineId]`, a resident
 * id, and `places.lines.machines[id]` for an understudy's machine). The yard refreshes the entry until the seal; this is
 * only the first posting. Never the person's machine unless the yard says it keeps the line.
 */
function keeperOf(ctx: Ctx, line: WorksLine): Fighter {
  const st = ctx.state, crewId = line.holder ?? "", id = `${crewId}-keeper`;
  const yard = st.places.lines as { keptBy?: Record<string, string>; machines?: Record<string, { name: string; kind: Kind }> } | undefined;
  const members = st.residents.filter((r) => r.crewId === crewId);
  const k = yard?.keptBy?.[line.id];
  // A keeper stood down by its owner is nobody's machine: no other is put in without its owner's press.
  if (k === "") { const f = ctx.engine.stock(line.gang.kind, { id, name: "NO MACHINE STOOD" }); delete f.owner; return f; }
  const who = k !== undefined && members.some((r) => r.id === k) ? k : members.find((r) => !r.isPlayer)?.id;
  if (who === "you") return ctx.engine.stock(st.player.bot.kind as Kind, { id, name: st.player.bot.name, owner: "you" });
  const m = who ? yard?.machines?.[who] : undefined;
  return ctx.engine.stock(m?.kind ?? ("saw" as Kind), { id, name: m?.name ?? "STOCK NO. 1", owner: who ?? crewId });
}
/** The yard's entry for a line nobody keeps (a keeper stood down): the Audit's unit walks over. */
const unkept = (f: Fighter) => f.name === "NO MACHINE STOOD" && !f.owner;
const fxLine = (fx: Fixture) => fx.id.split(".")[1] ?? "";
export const auditFixtures = (ctx: Ctx): Fixture[] => ctx.state.fixtures.filter((f) => f.by === ID);

function deed(s: AuditState, who: unknown, text: string, weight: number): void {
  const id = String(who ?? "");
  if (!id || id === "company") return;
  const cur = s.deeds[id];
  if (!cur || weight > cur.weight) s.deeds[id] = { text, weight };
}

/** Post the Audit: a hooter line, a standing notice, and what each crew holds going in. */
function post(ctx: Ctx, s: AuditState): void {
  s.posted = true;
  s.goingIn = {};
  for (const l of heldLines(ctx)) s.goingIn[l.holder!] = (s.goingIn[l.holder!] ?? 0) + 1;
  const n = heldLines(ctx).length;
  const start = ctx.when(MARCH_FROM).split(", ").slice(1).join(", ");
  hoot(s, 6, `The Audit is posted. ${whistlesLeft(ctx)} whistles to the gates. Company units come up from No. 1 Gate from ${start} and file against a held line at every whistle. The town holds ${n} of ${ctx.state.lines.length} lines.`, "The Company");
  ctx.emit(EV.auditPosted, { era: ctx.state.clock.era, marchFrom: MARCH_FROM, held: n });
  ctx.notice("Notice of Audit. Cleared at the gates: credits and crates. Kept: tickets, kit, articles and what the town built. Every crew in town answers the same claims until then.", { kind: "board", cause: "The Company", place: "knockon" });
}

/** Fight the Company's claims that are due. A line lost goes back to the Company. */
function fightDue(ctx: Ctx, s: AuditState): void {
  const n = now(ctx);
  for (const fx of auditFixtures(ctx)) {
    if (fx.result || fx.shift > n) continue;
    const line = ctx.state.lines.find((l) => l.id === fxLine(fx));
    if (!line || !line.holder) { s.voided++; fx.result ={ winner: null, seconds: 0, summary: "Not heard. The line was already the Company's." }; continue; }
    // With the yard in play the entry is the one it last put up: the holder's keeper as fitted, or a machine a resident stood for the line.
    const crewId = line.holder, keeper = ctx.state.places.lines ? fx.b : keeperOf(ctx, line);
    // The march answers the town as it stands at the hearing (keeper three, R3): a town down to its last `ease` lines
    // meets the day's plain unit a class lower, whatever the line has held off (the Company's best are on the lines it
    // has taken); a town still holding `press` or more meets a unit a class higher than was filed.
    const graded = hearingGrade(ctx, fx);
    if (graded && graded !== fx.a.grade) fx.a = ctx.engine.company(fx.a.kind, graded, { id: fx.a.id, name: fx.a.name });
    fx.b = keeper;
    const res = unkept(keeper) ? { winner: fx.a.id, seconds: 0, reason: "judges" } : ctx.engine.runFight([fx.a, fx.b], fx.seed);
    const lost = res.winner === fx.a.id, cls = fx.a.grade ?? "?";
    const me = ctx.state.player, mine = crewId === me.crewId, standIn = keeper.owner === "you" && !mine;
    const stoodBy = standIn ? `${me.name}'s ${keeper.name}, standing for ${crewName(ctx, crewId)},` : crewName(ctx, crewId);
    fx.result = { winner: res.winner === fx.a.id ? fx.a.id : res.winner === fx.b.id ? fx.b.id : null, seconds: res.seconds, summary: lost ? `${fx.a.name} took Line ${line.id} back for the Company.` : `${keeper.name} held Line ${line.id} for ${crewName(ctx, crewId)}.` };
    s.heard.push({ id: fx.id, crewId, reason: res.reason });
    if (s.heard.length > 40) s.heard.splice(0, s.heard.length - 40);
    if (standIn) { if (lost) s.stood.lost++; else s.stood.held++; }
    // The picture's account of the line: whose machine stood for it, and how each claim went.
    const lg = (s.log[line.id] ??= { stood: [] });
    if (!unkept(keeper)) {
      const owner = keeper.owner ?? crewId;
      let e = lg.stood.find((x) => x.who === owner && x.machine === keeper.name && x.crewId === crewId);
      if (!e) { e = { who: owner, machine: keeper.name, crewId, held: 0, lost: 0 }; lg.stood.push(e); }
      if (lost) e.lost++; else e.held++;
    }
    if (lost) { lg.lost = { at: fx.shift, unit: fx.a.name, cls }; delete lg.back; }
    ctx.emit(EV.auditHeard, { lineId: line.id, crewId, held: !lost, who: keeper.owner ?? crewId, classLetter: fx.a.grade });
    if (lost) {
      s.lost++; delete (s.def ??= {})[line.id];
      line.holder = null;
      delete line.heldSince;
      // The unit that took the line stays on it until the gates: the line is held at the Audit's class, not the plate's.
      keepUnit(ctx, s, line, fx.a);
      // A line lost is the whole town's loss, and every crew hears it.
      hoot(s, mine || standIn ? 4 : 2, `The Audit, Line ${line.id}: ${fx.a.name} (Class ${cls}) took the line back from ${stoodBy.replace(/,$/, "")}. The town holds ${heldLines(ctx).length} of ${ctx.state.lines.length}.`, "The Company", "lines");
      ctx.emit(EV.lineTaken, { lineId: line.id, crewId: "company", fromCrewId: crewId, who: "company" });
    } else {
      s.held++; (s.def ??= {})[line.id] = (s.def[line.id] ?? 0) + 1;
      if (standIn) {
        deed(s, "you", `Stood ${keeper.name} for ${crewName(ctx, crewId)} at Line ${line.id} and held it against a Class ${cls} unit of the Audit`, 68 + CLASSES.indexOf(fx.a.grade ?? "A"));
        ctx.enter("First to stand for another crew's line against the Audit and hold it", `${me.name} (for ${crewName(ctx, crewId)})`, { place: "lines" });
      } else deed(s, keeper.owner, `Held Line ${line.id} against a Class ${cls} unit of the Audit`, 60 + CLASSES.indexOf(fx.a.grade ?? "A"));
      const heldText = `The Audit, Line ${line.id}: ${stoodBy} held the line against ${fx.a.name} (Class ${cls}). The town holds ${heldLines(ctx).length} of ${ctx.state.lines.length}.`;
      if (mine || standIn) hoot(s, 4, heldText, nameOf(ctx, keeper.owner ?? crewId), "lines");
      else ctx.notice(heldText, { cause: nameOf(ctx, keeper.owner ?? crewId), place: "lines", kind: "board" });
      ctx.enter("First to hold a line against the Audit", `${nameOf(ctx, keeper.owner ?? crewId)} (${crewName(ctx, crewId)})`, { place: "lines" });
    }
  }
}

/**
 * A line the Audit takes back is held by the unit that took it, for the rest of the era. The gang's grade on the line is
 * the unit's class less the class shift in force now (the yard adds the shift back when it posts the class), and its
 * name is the unit's. The plate as it stood is kept the first time, and put back at the gates.
 */
function keepUnit(ctx: Ctx, s: AuditState, line: WorksLine, unit: Fighter): void {
  if (!unit.grade) return;
  s.plates[line.id] ??= { grade: line.gang.grade, name: line.gang.name };
  const i = CLASSES.indexOf(unit.grade) - Math.round(ctx.mod(MOD.gangClass, 0));
  line.gang.grade = CLASSES[Math.max(0, Math.min(CLASSES.length - 1, i))]!;
  line.gang.name = unit.name;
}
/** The gates: every line the Audit held goes back to its gang's plate. */
function restorePlates(ctx: Ctx, s: AuditState): void {
  for (const [id, p] of Object.entries(s.plates)) {
    const line = ctx.state.lines.find((l) => l.id === id);
    if (line) { line.gang.grade = p.grade; line.gang.name = p.name; }
  }
  s.plates = {};
}

/**
 * Lines the Company passes over this whistle: those with a claim standing, and those that held one off within the last
 * `TUNE.rest` whistles (the unit that lost goes back to the gate and the next is a day coming up).
 */
function passOver(ctx: Ctx): Set<string> {
  const n = now(ctx), out = new Set<string>();
  for (const f of auditFixtures(ctx)) {
    if (!f.result) out.add(fxLine(f));
    else if (TUNE.rest > 0 && f.result.winner !== f.a.id && n - f.shift < TUNE.rest) out.add(fxLine(f));
  }
  return out;
}
/** The held lines the Company files against next, in the order of march, passing over any with a claim standing. */
export function nextInMarch(ctx: Ctx, k: number): WorksLine[] {
  const s = A(ctx), order = marchOrder(ctx), open = passOver(ctx), out: WorksLine[] = [];
  for (let i = 0; i < order.length && out.length < k; i++) {
    const l = order[(s.cursor + i) % order.length]!;
    if (l.holder && !open.has(l.id)) out.push(l);
  }
  return out;
}
/**
 * The kind of unit the Company sends against a line: the line's own gang's kind, until the line has held off
 * `TUNE.counter` claims; then the Company has read its keeper's record and sends the kind that stands best against it.
 * A keeper whose kind no unit of the line's gang can touch would otherwise hold any class to the gates (seed 1234 held
 * 8, keepers that had held off 6 to 8 claims each). Each line by its own record, so one crew's lines kept never harden
 * another crew's.
 */
/**
 * The keeper's chance the Company matches its unit to (`TUNE.match`). With `matchBand`, it answers the town as it
 * stands: a fairer fight while the town holds `ease` lines or fewer, a harder one while it holds `press` or more.
 */
export function matchTarget(ctx: Ctx): number {
  if (!(TUNE.matchBand > 0)) return TUNE.match;
  const n = heldLines(ctx).length;
  if (TUNE.ease > 0 && n <= TUNE.ease) return TUNE.matchLow > 0 ? TUNE.matchLow : Math.min(0.95, TUNE.match + TUNE.matchBand);
  if (TUNE.press > 0 && n >= TUNE.press) return TUNE.matchHigh > 0 ? TUNE.matchHigh : Math.max(0.05, TUNE.match - TUNE.matchBand);
  return TUNE.match;
}
function unitFor(ctx: Ctx, s: AuditState, line: WorksLine, grade: ClassLetter): { kind: Kind; grade: ClassLetter } {
  const match = TUNE.match > 0, counter = TUNE.counter > 0 && (s.def?.[line.id] ?? 0) >= TUNE.counter;
  if (!match && !counter) return { kind: line.gang.kind, grade };
  const keeper = keeperOf(ctx, line), target = matchTarget(ctx), g0 = CLASSES.indexOf(grade);
  // `match` looks a class or two either side of the day's for the nearest fair fight; `counter` stays at the day's class.
  const grades = match ? [g0, g0 - 1, g0 + 1, g0 - 2, g0 + 2].filter((g) => g >= 0 && g < CLASSES.length) : [g0];
  let best = { kind: line.gang.kind, grade }, score = Infinity;
  for (const g of grades) for (const k of ctx.engine.kinds) {
    const p = ctx.engine.winChance(keeper, ctx.engine.company(k, CLASSES[g]!, { id: "audit-read", name: "AUDIT UNIT" }), 24);
    // `match`: the unit whose fight with the keeper stands nearest the figure set; `counter`: the keeper's worst.
    const x = match ? Math.abs(p - target) : p;
    if (x < score - 0.02) { score = x; best = { kind: k, grade: CLASSES[g]! }; }
  }
  return best;
}
/** File this whistle's claim against the next held line in the order of march. */
function file(ctx: Ctx, s: AuditState): void {
  const n = now(ctx), at = n + CLAIM_AHEAD;
  if (at >= SHIFTS_PER_ERA) return;
  const open = passOver(ctx);
  const order = marchOrder(ctx);
  const filing = claimsAt(n, heldLines(ctx).length);
  for (let k = 0; k < filing; k++) {
    let line: WorksLine | undefined;
    for (let i = 0; i < order.length; i++) {
      const l = order[(s.cursor + i) % order.length]!;
      if (l.holder && !open.has(l.id)) { line = l; s.cursor = (s.cursor + i + 1) % order.length; break; }
    }
    if (!line) return;
    open.add(line.id);
    s.filed++;
    const unit = unitFor(ctx, s, line, unitClass(ctx, at, line.id)), grade = unit.grade;
    const a = ctx.engine.company(unit.kind, grade, { id: `audit-${line.id}-${at}`, name: `AUDIT UNIT ${s.filed}` });
    // The Tote draws a fight's seed from its fixture id; `salt` (measuring scripts only) draws the Audit's fights afresh.
    const fxId = `au${ctx.state.clock.era}.${line.id}.${at}${TUNE.salt ? `.s${TUNE.salt}` : ""}`;
    ctx.emit(EV.auditClaim, { lineId: line.id, crewId: line.holder, shift: at, classLetter: grade, fixtureId: fxId });
    ctx.state.fixtures.push({
      id: fxId, shift: at, title: `The Audit, Line ${line.id}`, by: ID, a, b: keeperOf(ctx, line),
      // `salt` is for the measuring scripts only: the same town with its Audit fights drawn afresh.
      seed: ctx.seedFor(`audit.fx.${line.id}.${at}${TUNE.salt ? `.${TUNE.salt}` : ""}`), stake: `Line ${line.id} (${GOOD_LABEL[line.good]}): the Company claims from ${crewName(ctx, line.holder)}`,
    });
    if (line.holder === ctx.state.player.crewId) hoot(s, 3, `The Company has filed against your crew's Line ${line.id}: a Class ${grade} unit, heard ${ctx.when(at).split(", ").slice(2).join(", ")}.`, "The Company", "lines");
  }
}

/* ------------------------------------------------------------------ the resolution */

/** A turn counts once, or twice for a resident who has opened the Secretary's strongroom on the Board floor and read the drafts. */
export function turnWeight(s: AuditState, who: string): number { return s.drafts.includes(who) ? 2 : 1; }
export function turnsGiven(s: AuditState): number { return Object.keys(s.votes).reduce((a, who) => a + turnWeight(s, who), 0); }
export function tally(s: AuditState): Record<string, number> {
  const t: Record<string, number> = Object.fromEntries(RESOLUTIONS.map((r) => [r.id, 0]));
  for (const [who, v] of Object.entries(s.votes)) t[v] = (t[v] ?? 0) + turnWeight(s, who);
  return t;
}
export function canVote(ctx: Ctx, who = "you"): { ok: boolean; why: string } {
  if (now(ctx) < VOTE_FROM) return { ok: false, why: "The resolution opens on Monday of week 8." };
  if (A(ctx).votes[who]) return { ok: false, why: "Your say is given." };
  return { ok: true, why: "" };
}
export function giveVote(ctx: Ctx, who: string, id: string): boolean {
  const s = A(ctx);
  if (!canVote(ctx, who).ok || !resolutionDef(id)) return false;
  s.votes[who] = id;
  ctx.emit(EV.townMeeting, { who });
  return true;
}
/** Chance an understudy who looks in during week 8 gives their turn at that whistle. Nobody's turn is given for them. */
export const VOTE_WHEN_PRESENT = 0.6;
function simulateVotes(ctx: Ctx, s: AuditState): void {
  const rnd = ctx.rng("audit.votes");
  const waiting = ctx.state.residents.filter((r) => !r.isPlayer && !s.votes[r.id] && ctx.present(r.id));
  for (const r of waiting) {
    if (rnd() > VOTE_WHEN_PRESENT) continue;
    const pick = HABIT_VOTE[r.habit] ?? ["saturday"];
    s.votes[r.id] = pick[Math.floor(rnd() * pick.length)]!;
  }
}
/** The resolution that leads. A tie goes to the one moved first on the paper. */
export function leading(s: AuditState): { def: ResolutionDef; votes: number; of: number } {
  const t = tally(s), of = turnsGiven(s);
  let best = RESOLUTIONS[0]!;
  for (const r of RESOLUTIONS) if ((t[r.id] ?? 0) > (t[best.id] ?? 0)) best = r;
  return { def: best, votes: t[best.id] ?? 0, of };
}

/** Put this era's resolution in force. Called every whistle: setting a modifier twice is harmless. */
function applyResolution(ctx: Ctx, s: AuditState): void {
  const r = s.inForce;
  if (!r) return;
  const cause = `Resolution of Era ${r.passedIn}`;
  if (r.id === "train") ctx.setMod(MOD.secondExport, 1, cause);
  if (r.id === "saturday" && ctx.day() === 5 && ctx.whistle() === 0) {
    // The fourth shift's work, for every crew: each held line makes a third more at each of Saturday's three whistles.
    ctx.setMod(MOD.fourthWhistle, 1, cause, now(ctx) + SHIFTS_PER_DAY);
    ctx.setMod(MOD.lineOutput, 4 / 3, cause, now(ctx) + SHIFTS_PER_DAY);
    ctx.notice("Saturday, by the town's resolution: a fourth whistle. Every held line makes a third more at each whistle today, and a second issue of charge is drawn at 22.00.", { cause, place: "trade", kind: "board" });
  }
  if (r.id === "saturday" && ctx.day() === 5 && ctx.whistle() === 2) {
    const p = ctx.state.player, before = p.charge;
    p.charge = Math.min(p.chargeMax, p.charge + p.chargePerShift);
    ctx.notice(`The fourth whistle, Saturday. A second issue of charge: ${p.charge - before} drawn.`, { cause, place: "knockon", kind: "board" });
  }
}

/* ------------------------------------------------------------------ the gates and the picture */

/** "Thursday 14.00 of week 8", for the picture, which is read in the next era. */
function whenIn(ctx: Ctx, shift: number): string {
  const [, wk, day] = ctx.when(shift).split(", ");
  return `${day} of ${(wk ?? "").toLowerCase()}`;
}
/** Every line as the gates find it: the person's crew's first, then the other held lines, then the Company's. */
function pictureLines(ctx: Ctx, s: AuditState): PictureLine[] {
  const st = ctx.state, mine = st.player.crewId, gatesFrom = SHIFTS_PER_ERA - LAST_DAYS;
  const rank = (l: WorksLine) => (l.holder === mine ? 0 : l.holder ? 1 : s.log[l.id]?.stood.some((x) => x.crewId === mine) ? 2 : 3);
  return [...st.lines].sort((a, b) => rank(a) - rank(b)).map((l) => {
    const lg = s.log[l.id];
    return {
      lineId: l.id, good: GOOD_LABEL[l.good], crew: l.holder ? crewName(ctx, l.holder) : null, crewId: l.holder,
      stood: (lg?.stood ?? []).map((x) => ({ name: x.who === "you" ? st.player.name : nameOf(ctx, x.who), machine: x.machine, crew: crewName(ctx, x.crewId), held: x.held, lost: x.lost, you: x.who === "you" })),
      ...(lg?.lost && !l.holder ? { lost: { when: whenIn(ctx, lg.lost.at), unit: lg.lost.unit, cls: lg.lost.cls } } : {}),
      ...(lg?.back && l.holder ? { back: { when: whenIn(ctx, lg.back.at), by: lg.back.who === "you" ? st.player.name : nameOf(ctx, lg.back.who), crew: crewName(ctx, lg.back.crewId), late: lg.back.at >= gatesFrom } } : {}),
    };
  });
}
/**
 * The monument's courses by name, as the town keeps them (`places.town.monument`), read defensively: a list of courses
 * with their givers where the town keeps one, or else the era's crates and the hands that laid them.
 */
function monumentOf(ctx: Ctx): Picture["monument"] {
  const m = (ctx.state.places.town as { monument?: Record<string, unknown> } | undefined)?.monument;
  if (!m || typeof m !== "object") return null;
  const era = ctx.state.clock.era, num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const who = (raw: unknown): string[] => {
    const ids = Array.isArray(raw) ? raw.map((x) => (x && typeof x === "object" ? String((x as { who?: unknown; name?: unknown }).who ?? (x as { name?: unknown }).name ?? "") : String(x)))
      : raw && typeof raw === "object" ? Object.entries(raw as Record<string, unknown>).sort((a, b) => num(b[1]) - num(a[1])).map(([k]) => k)
        : typeof raw === "string" ? [raw] : [];
    return [...new Set(ids.filter(Boolean).map((id) => (id === "you" ? ctx.state.player.name : nameOf(ctx, id))))];
  };
  const courses: { n: number; title?: string; names: string[] }[] = [];
  if (Array.isArray(m.courses)) {
    (m.courses as unknown[]).forEach((c, i) => {
      if (!c || typeof c !== "object") return;
      const x = c as Record<string, unknown>;
      if (typeof x.era === "number" && x.era !== era) return;
      const title = typeof x.name === "string" ? x.name : typeof x.title === "string" ? x.title : undefined;
      courses.push({ n: num(x.n ?? x.course) || i + 1, ...(title ? { title } : {}), names: who(x.names ?? x.givers ?? x.hands ?? x.by ?? x.who) });
    });
  }
  return { courses, crates: num(m.eraCrates), total: num(m.total), hands: who(m.eraHands) };
}
function takePicture(ctx: Ctx, s: AuditState): Picture {
  const st = ctx.state, era = st.clock.era, win = Object.keys(s.votes).length ? leading(s) : null;
  const lines = pictureLines(ctx, s), p = st.player;
  return {
    lines,
    tally: lines.filter((l) => l.crewId).length + lines.filter((l) => l.crewId && l.back?.late).length,
    monument: monumentOf(ctx),
    you: {
      name: p.name, crew: crewName(ctx, p.crewId), crewId: p.crewId, deed: s.deeds.you?.text ?? "On the books. No deed entered.",
      credits: p.credits, crates: Object.values(p.store ?? {}).reduce((a, b) => a + (b ?? 0), 0), brass: p.brass ?? 0, tape: p.punchTape ?? 0,
      tickets: (p.tickets ?? []).length, articles: (p.articles ?? []).length, kit: (p.kit ?? []).length,
    },
    era,
    goingIn: Object.values(s.goingIn).reduce((a, b) => a + b, 0),
    held: heldLines(ctx).map((l) => ({ lineId: l.id, good: GOOD_LABEL[l.good], crew: crewName(ctx, l.holder) })),
    claims: { filed: s.filed, held: s.held, lost: s.lost },
    wall: { crates: s.wall.crates, topped: [...s.wall.topped] },
    chairs: [...s.chairs],
    firsts: st.register.filter((e) => e.era === era && e.rank === 1).slice(0, 14).map((e) => ({ what: e.what, who: e.who })),
    // The person's own line first, then their crew, then the town.
    residents: [...st.residents].sort((a, b) => Number(!!b.isPlayer || b.id === "you") - Number(!!a.isPlayer || a.id === "you") || Number(b.crewId === p.crewId) - Number(a.crewId === p.crewId))
      .map((r) => ({ name: r.isPlayer || r.id === "you" ? p.name : r.name, crew: crewName(ctx, r.crewId), deed: s.deeds[r.id]?.text ?? "On the books. No deed entered." })),
    resolution: win ? { name: win.def.name, votes: win.votes, of: win.of } : null,
  };
}
/** The flag the shell reads to open the town's picture over whatever screen the resident is on: the era just closed. */
export const PICTURE_FLAG = "audit.picture";

/** The gates shut. Runs before the yard hands the lines back, so the picture shows them as they stood. */
function onAudit(ctx: Ctx): void {
  const s = A(ctx), st = ctx.state, era = st.clock.era;
  const pic = takePicture(ctx, s);
  const total = st.lines.length;
  ctx.enter(`Lines held at the gates, Era ${era}`, `${pic.held.length} of ${total}`, { record: true, place: "knockon" });
  for (const l of heldLines(ctx)) {
    const crew = ctx.crew(l.holder!);
    ctx.enter(`Held Line ${l.id} at the gates, Era ${era}`, `${crew?.name ?? l.holder} (${(crew?.members ?? []).map((m) => nameOf(ctx, m)).join(", ")})`, { record: true, place: "lines" });
  }
  const win = pic.resolution ? leading(s) : null;
  ctx.notice(`The gates are shut on Era ${era}. The town held ${pic.held.length} of ${total} lines against ${s.filed} Company claims. The town's picture is taken.`, { kind: "hooter", cause: "The Company", place: "knockon" });
  // The shell opens the picture over any screen at the next look, and clears the flag when it is closed.
  st.flags[PICTURE_FLAG] = era;
  if (win) ctx.notice(`Resolved by the town, ${win.votes} of the ${win.of} given: ${win.def.name}. It is in force for the whole of Era ${era + 1}.`, { kind: "hooter", cause: "The town's resolution", place: "knockon" });
  if (win) ctx.emit(EV.resolved, { era, id: win.def.id, name: win.def.name, votes: win.votes, of: win.of });
  ctx.clearMod(MOD.secondExport, `Resolution of Era ${s.inForce?.passedIn ?? 0}`);
  ctx.clearMod(MOD.auditMarch, "The Audit");
  restorePlates(ctx, s);
  st.fixtures = st.fixtures.filter((f) => f.by !== ID);
  const pictures = [...s.pictures, pic].slice(-2);
  Object.assign(s, fresh(era + 1), { pictures, inForce: win ? { id: win.def.id, passedIn: era, votes: win.votes, of: win.of } : null });
}

/* ------------------------------------------------------------------ wiring */

export function subscribe(ctx: Ctx): void {
  A(ctx);
  ctx.on(EV.audit, () => onAudit(ctx));
  const s = () => A(ctx);
  ctx.on(EV.lineTaken, (p) => {
    if (!p?.crewId || p.crewId === "company") return;
    const st = s(), id = String(p.lineId ?? ""), n = now(ctx);
    // A line taken back from the Audit's unit in the march: the picture says who, and the last three days count most.
    if (n >= MARCH_FROM && !p.fromCrewId && st.plates[id]) {
      const who = String(p.entrant ?? p.who ?? ""), late = n >= SHIFTS_PER_ERA - LAST_DAYS;
      (st.log[id] ??= { stood: [] }).back = { at: n, who, crewId: String(p.crewId) };
      deed(st, who, `Took Line ${id} back from the Audit for ${crewName(ctx, p.crewId)}${late ? ` on ${ctx.when(n).split(", ")[2]?.split(" ")[0] ?? "the last day"}, in its last three days` : ""}`, late ? 78 : 66);
      return;
    }
    deed(st, p.who, `Took Line ${p.lineId} for ${crewName(ctx, p.crewId)}`, p.fromCrewId ? 40 : 50);
  });
  // The Deep prints names in capitals on the plan ("THE PUMPMAN"); in running text he is "the Pumpman".
  const plain = (name: unknown) => String(name ?? "").replace(/^THE /, "the ").replace(/\b([A-Z])([A-Z']+)\b/g, (_, a: string, b: string) => a + b.toLowerCase());
  const title = (t: unknown) => { const x = String(t ?? ""); return x ? x[0]!.toUpperCase() + x.slice(1) : x; };
  ctx.on(EV.boss, (p) => deed(s(), p?.who, `Beat ${plain(p?.name) || "the post"} at the foot of horizon ${p?.horizon ?? ""}`.trim(), 70 + (Number(p?.horizon) || 0)));
  ctx.on(EV.official, (p) => deed(s(), p?.who, `Beat a pit official on Level ${p?.level}`, 30 + (Number(p?.level) || 0)));
  ctx.on(EV.inset, (p) => deed(s(), p?.who, `Threw the inset on Level ${p?.level}`, 10 + (Number(p?.level) || 0)));
  ctx.on(EV.strongroom, (p) => {
    deed(s(), p?.who, `Opened the strongroom in ${title(p?.dept) || "the Offices"}`, 35);
    // The Secretary's strongroom on the Board floor holds the resolutions in draft: whoever has read them speaks with two turns.
    const who = String(p?.who ?? "");
    if (who && /secretary/i.test(String(p?.dept ?? "")) && !s().drafts.includes(who)) {
      s().drafts.push(who);
      ctx.notice(`${nameOf(ctx, who)} opened the Secretary's strongroom and read the resolutions in draft. Their say on the resolution counts double.`, { cause: nameOf(ctx, who), place: "knockon", kind: ctx.resident(who)?.isPlayer || who === "you" ? "hooter" : "board" });
    }
  });
  ctx.on(EV.strayCleared, (p) => deed(s(), p?.who, `Cleared the stray ${p?.name ?? ""}`.trim(), 45));
  ctx.on(EV.oldHand, (p) => deed(s(), p?.who, "Brought an old hand up", 28));
  ctx.on(EV.founded, (p) => { const what = String(p?.what ?? ""); if (what) { s().chairs.push({ what, who: nameOf(ctx, String(p?.who ?? "the town")) }); deed(s(), p?.who, `Moved a founding at the town meeting: ${foundingWords(what)}`, 55); } });
  ctx.on(EV.toppedOut, (p) => { const name = String(p?.name ?? p?.schemeId ?? ""); if (name && !s().wall.topped.includes(name)) s().wall.topped.push(name); });
  ctx.on(EV.placed, (p) => { const n = Number(p?.crates) || 0; s().wall.crates += n; if (n > 0) deed(s(), p?.who, `Placed ${n} crates on the wall at one visit`, Math.min(27, 5 + n)); });
  ctx.on(EV.wantFilled, (p) => deed(s(), p?.who, "Filled a neighbour's want", 9));
  ctx.on(EV.runSold, (p) => { const c = Number(p?.credits) || 0; deed(s(), p?.who, `Carried a hold on a posting for ${c} cr`, Math.min(8, c / 10)); });
}

export function onWhistle(ctx: Ctx): void {
  const s = A(ctx), n = now(ctx), st = ctx.state;
  if (s.era !== st.clock.era) s.era = st.clock.era;
  applyResolution(ctx, s);
  if (st.clock.era > 1 && s.told < 0) {
    s.told = n;
    const r = resolutionDef(s.inForce?.id);
    hoot(s, 7, `Era ${st.clock.era} opens.${r ? ` In force by the town's resolution: ${r.name}.` : ""} Carried over: tickets, kit, articles and what the town built. Cleared: credits and crates.${r ? ` ${r.does}` : ""}`, r ? `Resolution of Era ${s.inForce!.passedIn}` : "The Company");
  }
  if (!s.posted && n >= postAt(ctx)) post(ctx, s);
  if (n >= MARCH_FROM) {
    ctx.setMod(MOD.auditMarch, 1, "The Audit");
    fightDue(ctx, s);
    file(ctx, s);
    if (n >= VOTE_FROM) simulateVotes(ctx, s);
    // The town's crews are told together, at each morning whistle, what the town still holds.
    if (n % SHIFTS_PER_DAY === 0) {
      const lead = n >= VOTE_FROM && Object.keys(s.votes).length ? ` The resolution stands at ${RESOLUTIONS.map((r) => `${r.name}, ${tally(s)[r.id]}`).join("; ")}.` : "";
      hoot(s, 1, `The Audit, to every crew. The town holds ${heldLines(ctx).length} of ${st.lines.length} lines. Company units stand at Class ${unitClass(ctx)}. ${whistlesLeft(ctx)} whistles to the gates.${lead}`, "The Company");
    }
    if (n === SHIFTS_PER_ERA - 1) hoot(s, 8, `The last whistle of Era ${st.clock.era}. The town stands on ${heldLines(ctx).length} of ${st.lines.length} lines. The gates shut at the next whistle.`, "The Company");
  }
  // With State of the Works in play it sounds these at the end of the whistle; alone, the Audit sounds them now.
  if (!st.places.knockon) soundAudit(ctx);
}

export function docket(ctx: Ctx): DocketLine[] {
  const s = A(ctx), st = ctx.state, n = now(ctx), out: DocketLine[] = [], mine = st.player.crewId;
  // The picture of the era just closed stays one press away for the whole of the next.
  const last = s.pictures.find((p) => p.era === st.clock.era - 1);
  if (last) {
    const own = last.lines?.filter((l) => l.crewId === mine).length ?? 0;
    out.push({ span: "era", mark: n < SHIFTS_PER_DAY, text: `The town's picture of Era ${last.era}. The town held ${last.held.length} of ${st.lines.length} lines at the gates${own ? `, ${own} of them your crew's` : ""}.`, pay: "Who stood for which line, the wall and the monument by name", go: { place: ID_YARD, sub: "picture" } });
  }
  if (st.clock.era > 1 && n < SHIFTS_PER_WEEK) {
    const r = resolutionDef(s.inForce?.id);
    out.push({ span: "era", mark: n < SHIFTS_PER_DAY, text: `Carried over from Era ${st.clock.era - 1}: tickets, kit, articles and what the town built. Cleared: credits and crates.`, pay: "Kept at the gates: tickets, kit, articles, what the town built", go: { place: ID_YARD, sub: "picture" } });
    if (r) out.push({ span: "era", mark: n < SHIFTS_PER_DAY, text: `In force by resolution of Era ${s.inForce!.passedIn} (${s.inForce!.votes} of the ${s.inForce!.of} given): ${r.name}. ${r.does}`, pay: r.wired, go: { place: "knockon", sub: "audit" } });
  }
  if (!s.posted) return out;
  const held = heldLines(ctx).length, total = st.lines.length;
  if (n < MARCH_FROM) {
    out.push({ span: "era", mark: true, text: `The Audit is posted. ${whistlesLeft(ctx)} whistles to the gates. The Company starts up from No. 1 Gate on Monday of week 7. The town holds ${held} of ${total} lines.`, pay: "Kept at the gates: tickets, kit, articles, what the town built", go: { place: "knockon", sub: "audit" } });
    return out;
  }
  // The count is the era's band: the strip over the docket leads with it, so any job the Audit has comes before it.
  const queue = nextInMarch(ctx, 3);
  out.push({ span: "era", mark: true, text: `The Audit. ${toGates(ctx)}. The town holds ${held} of ${total} lines. Company units stand at Class ${unitClass(ctx)}.${queue.length ? ` Next in the order of march: ${queue.map((l) => `Line ${l.id} (${crewName(ctx, l.holder)})`).join(", ")}.` : ""}`, pay: "Each line held at the gates is entered in the Register with its crew by name", go: { place: "knockon", sub: "audit" } });
  const next = auditFixtures(ctx).filter((f) => !f.result && st.lines.find((l) => l.id === fxLine(f))?.holder === mine).sort((a, b) => a.shift - b.shift)[0];
  // With the yard in play this line is the yard's, with the form and where to stand a machine.
  if (next && !st.places.lines) out.push({ span: "tonight", mark: true, text: `The Company claims your crew's Line ${fxLine(next)}: ${next.a.name}, Class ${next.a.grade ?? "?"}, heard ${ctx.when(next.shift).split(", ").slice(2).join(", ")}. ${next.b.name} stands for the line.`, pay: "Hold it and the line stays the town's", go: { place: "lines" } });
  if (n >= VOTE_FROM && canVote(ctx).ok) {
    const lead = leading(s);
    out.push({ span: "week", mark: true, text: `One resolution for Era ${st.clock.era + 1}. Your say is unspent. ${lead.of ? `${lead.def.name} leads with ${lead.votes} of the ${lead.of} given.` : "Nobody has given a say yet."}`, pay: "A say in the rule the next era is run under. It costs no charge.", go: { place: "knockon", sub: "audit" } });
  }
  return out;
}
