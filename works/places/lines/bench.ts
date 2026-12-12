/**
 * The bench's rules: the build on the bench (a draft for each machine, the bench machine's and the shed's), fitting it,
 * a watched trial bout and fifty unwatched, and each machine's record, which the yard keeps without the resident
 * writing anything. DOM-free.
 */
import { SHIFTS_PER_ERA, type Ctx, type DocketLine } from "../../core/types";
import type { Fighter, Kind } from "../../engine/api";
import { NOTE_ALONE, NOTE_BEAT_SECONDS, Series, benchOf, fit, stockBench, trial, validateBench, yardNote, type BenchBuild, type SeriesReport, type TrialReport, type YardNote } from "../../engine/bench";
import { ID, PRACTICE_CHARGE, unpackF, certify, crewName, fighterLabel, machineOf, mmss, playerFighter, refitSince, refreshOpen, residentFighter, residentMachine, slice, unkept, type Bout, type Machine } from "./rules";

/** Charge to fit a changed build: a decision, not a slider to fiddle with between bouts. */
export const FIT_CHARGE = 6;
/** Unwatched trials to a figure, as the book has it. They cost nothing: the bench is for long sittings. */
export const SERIES_N = 50;
/** Entries kept in a machine's record. */
export const RECORD_KEEP = 40;

/**
 * Keep the yard's seams in step: tell the engine which build the resident has fitted, so every place that asks for
 * their machine gets it, and copy any bout their machines fought since the last look into the record. Called at load,
 * at every whistle and whenever the yard is drawn.
 */
export function syncFitted(ctx: Ctx): void {
  const bot = ctx.state.player.bot;
  fit("you", bot.kind as Kind, bot.build ?? null);
  harvestRecord(ctx);
}

/** A copy of the build a machine carries, to work on. */
export function fittedBuild(ctx: Ctx, m: Machine = "bench"): BenchBuild {
  const mm = machineOf(ctx, m);
  return benchOf(mm.kind, mm.build);
}

export interface Trial { a: Fighter; b: Fighter; seed: number; report: TrialReport; against: string; certified?: string; m?: Machine }
export interface Fifty { sheet: string; against: string; report: SeriesReport; fitted: number | null; m?: Machine }

/** One line of a machine's record: a hearing, a stray at the lines, or a trial watched at the bench. */
export interface FormEntry {
  id: string;
  shift: number;
  era: number;
  m: Machine;
  what: "hearing" | "stray" | "trial" | "face";
  /** At a hearing: whether it stood as claimant or as keeper. */
  stood?: "claimant" | "keeper";
  lineId?: string;
  against: string;
  result: "won" | "lost" | "drawn";
  how: string;
  seconds: number;
  /** A claim that won and took the line. */
  took?: boolean;
  /** The yard's note: the beat it lost most condition in and the rule it was obeying then. Not on a trial. */
  note?: YardNote;
  /** The machine it met, for the bench: the bout on the yard's board (by id) while it is there, or the face's unit as met. */
  bout?: string;
  vs?: Fighter;
  /** Who owned the machine it met (a resident id or "company"), for when the bout has left the board. */
  vsOwner?: string;
}

/**
 * The sheet being worked on, kept with the game so that a half-built machine is still on the bench after the tab is
 * shut, with the last trial and the last fifty. It is the fitted build until something is changed. `draft` is the
 * bench machine's sheet, `shedDraft` the shed machine's.
 */
type BenchSlice = {
  draft?: BenchBuild | null; shedDraft?: BenchBuild | null; inHand?: Machine; trial?: Trial | null; fifty?: Fifty | null; record?: FormEntry[];
  fifties?: Partial<Record<Machine, { against: string; won: number; n: number; shift: number }>>;
  /** The record entry whose yard's note the docket carries, until the bench is next opened. */
  noteOpen?: string;
};
const bs = (ctx: Ctx) => slice(ctx) as unknown as BenchSlice;

export function hasShed(ctx: Ctx): boolean { return !!slice(ctx).shed; }
/** Which machine's sheet is on the bench. It stays there, like the sheet, when the tab is shut. */
export function inHand(ctx: Ctx): Machine { return bs(ctx).inHand === "shed" && hasShed(ctx) ? "shed" : "bench"; }
export function takeInHand(ctx: Ctx, m: Machine): void { if (m === "shed" && hasShed(ctx)) bs(ctx).inHand = "shed"; else delete bs(ctx).inHand; }

export function benchDraft(ctx: Ctx, m: Machine = "bench"): BenchBuild {
  const sl = bs(ctx);
  if (m === "shed" && hasShed(ctx)) {
    if (!sl.shedDraft || !validateBench(sl.shedDraft).shaped) sl.shedDraft = fittedBuild(ctx, "shed");
    return sl.shedDraft;
  }
  if (!sl.draft || !validateBench(sl.draft).shaped) sl.draft = fittedBuild(ctx);
  return sl.draft;
}
export function setDraft(ctx: Ctx, d: BenchBuild, m: Machine = "bench"): void {
  if (m === "shed") bs(ctx).shedDraft = d; else bs(ctx).draft = d;
}
export function lastTrial(ctx: Ctx): Trial | null { return bs(ctx).trial ?? null; }
export function lastFifty(ctx: Ctx): Fifty | null { return bs(ctx).fifty ?? null; }

export function sameBuild(a: BenchBuild, b: BenchBuild): boolean { return JSON.stringify(a) === JSON.stringify(b); }

export function draftFighter(ctx: Ctx, draft: BenchBuild, m: Machine = "bench"): Fighter {
  const f = playerFighter(ctx, m);
  return { ...f, id: `you-${m}`, kind: draft.kind, build: JSON.parse(JSON.stringify(draft)) };
}

/** Fit the draft to a machine. Refused, with every reason, if it is not legal for a hearing. */
export function fitBuild(ctx: Ctx, draft: BenchBuild, m: Machine = "bench"): { ok: boolean; why: string[] } {
  const v = validateBench(draft);
  if (!v.ok) return { ok: false, why: v.reasons };
  const sl = slice(ctx);
  if (m === "shed" && !sl.shed) return { ok: false, why: ["The shed is empty."] };
  if (sameBuild(draft, fittedBuild(ctx, m))) return { ok: false, why: ["This is the build already fitted."] };
  if (!ctx.spendCharge(FIT_CHARGE, "Refit at the bench")) return { ok: false, why: [`A refit takes ${FIT_CHARGE} charge.`] };
  const machine = (m === "shed" ? sl.shed : ctx.state.player.bot) as { kind: Kind; build?: unknown };
  machine.kind = draft.kind;
  machine.build = JSON.parse(JSON.stringify(draft));
  sl.cert[m] = -1;
  syncFitted(ctx);
  refreshOpen(ctx);
  return { ok: true, why: [] };
}

/** The town's other machines, as fielded in public, that can be met in a trial: every understudy's own. */
export function sparringCrews(ctx: Ctx): { id: string; label: string }[] {
  return Object.keys(slice(ctx).machines).filter((id) => !!ctx.resident(id)).map((id) => {
    const m = residentMachine(ctx, id), r = ctx.resident(id)!;
    return { id, label: `${r.name}'s ${m.name} (${m.kind}), ${crewName(ctx, r.crewId)}${refitSince(ctx, id) ? ", refitted since it last fought" : ""}` };
  });
}
export function keeperOf(ctx: Ctx, who: string): Fighter { return residentFighter(ctx, who); }

/**
 * A pattern given to the person (neighbours.md, "A pattern", and slip 5, "Cut me your card"): a copy of a neighbour's
 * machine, build and rule card as they stood when it was cut. It is read and fought in trials on the bench and never
 * fielded. Two places give them: `goals` keeps the patterns cut on a slip (`places.goals.nb.patterns`, {from, to, name,
 * kind, build, abs}), and the ticket office the ones given for tape (`places.progress.patterns.you`, {id, from, era,
 * shift, machine}). Both are read defensively; the latest of each giver's is kept.
 */
export interface HeldPattern { id: string; from: string; name: string; kind: Kind; build?: unknown; when: string; how: string }
export const PATTERN_PREFIX = "pattern:";
export function patternsGiven(ctx: Ctx): HeldPattern[] {
  const st = ctx.state, kinds = ctx.engine.kinds as string[], out: HeldPattern[] = [];
  const kindOf = (k: unknown): Kind => (typeof k === "string" && kinds.includes(k) ? k : "saw") as Kind;
  const goals = (st.places as Record<string, unknown>).goals as { nb?: { patterns?: unknown } } | undefined;
  const cut = Array.isArray(goals?.nb?.patterns) ? (goals!.nb!.patterns as Record<string, unknown>[]) : [];
  for (const p of cut) {
    if (!p || p.to !== "you" || typeof p.from !== "string") continue;
    const abs = Number(p.abs) || 0;
    out.push({ id: `nb.${p.from}.${abs}`, from: p.from, name: String(p.name ?? "A MACHINE"), kind: kindOf(p.kind), build: p.build, when: ctx.when(abs % SHIFTS_PER_ERA), how: "cut on a slip" });
  }
  const prog = (st.places as Record<string, unknown>).progress as { patterns?: Record<string, unknown> } | undefined;
  const given = prog?.patterns?.you;
  for (const p of Array.isArray(given) ? (given as Record<string, unknown>[]) : []) {
    const m = p?.machine as { name?: unknown; kind?: unknown; build?: unknown } | undefined;
    if (!p || !m || typeof p.from !== "string") continue;
    out.push({ id: `pr.${String(p.id ?? p.from)}`, from: p.from, name: String(m.name ?? "A MACHINE"), kind: kindOf(m.kind), build: m.build, when: ctx.when(Number(p.shift) || 0), how: "given for tape" });
  }
  return out;
}
/** A pattern as a sparring partner on the bench. It has no owner, so nothing can enter it at a hearing. */
export function patternFighter(ctx: Ctx, p: HeldPattern): Fighter {
  const f = ctx.engine.stock(p.kind, { id: `pattern-${p.id}`, name: p.name });
  delete f.owner;
  if (p.build !== undefined && p.build !== null && validateBench(p.build as BenchBuild).ok && (p.build as BenchBuild).kind === p.kind) f.build = p.build as BenchBuild;
  else delete f.build;
  return f;
}
export function patternLabel(ctx: Ctx, p: HeldPattern): string {
  const who = ctx.resident(p.from)?.name ?? p.from;
  return `${who}'s pattern of ${p.name} (${p.kind}), ${p.how}, as it stood ${p.when}`;
}
export function againstLabel(b: Fighter): string { return b.grade ? `Class ${b.grade} ${b.kind}` : `${b.name} (${b.kind})`; }

/**
 * A watched trial bout of the build on the bench, fitted or not. Costs the practice charge. When the sheet is the
 * fitted build and it beats a Company class, the machine is certified to that class, as a practice bout always did.
 */
export function tryOut(ctx: Ctx, draft: BenchBuild, b: Fighter, m: Machine = "bench"): Trial | null {
  if (!validateBench(draft).ok) return null;
  if (m === "shed" && !hasShed(ctx)) return null;
  if (!ctx.spendCharge(PRACTICE_CHARGE, "Trial bout")) return null;
  const sl = slice(ctx);
  const a = draftFighter(ctx, draft, m);
  const seed = ctx.seedFor(`lines.trial.${sl.bouts++}`);
  const t: Trial = { a, b, seed, report: trial([a, b], seed), against: againstLabel(b), m };
  if (t.report.outcome === "won" && b.grade && sameBuild(draft, fittedBuild(ctx, m))) {
    const before = sl.cert[m];
    certify(ctx, a, b);
    if (sl.cert[m] > before) t.certified = b.grade;
  }
  bs(ctx).trial = t;
  note(ctx, {
    id: `t${sl.bouts}`, shift: ctx.state.clock.shift, era: ctx.state.clock.era, m, what: "trial", against: t.against,
    result: t.report.outcome, how: t.report.result.reason, seconds: Math.round(t.report.result.seconds),
  });
  return t;
}

/** Fifty unwatched trials of the sheet against an opponent, to be stepped by the screen a few bouts at a time. */
export function startFifty(ctx: Ctx, draft: BenchBuild, b: Fighter, m: Machine = "bench"): Series | null {
  if (!validateBench(draft).ok) return null;
  return new Series(draftFighter(ctx, draft, m), b, SERIES_N);
}
/** Keep a finished fifty with the game. `fitted` is the fitted build's figure against the same opponent, if it differs from the sheet. */
export function keepFifty(ctx: Ctx, draft: BenchBuild, s: Series, fitted: number | null, m: Machine = "bench"): Fifty {
  const f: Fifty = { sheet: JSON.stringify(draft), against: againstLabel(s.b), report: s.report(), fitted, m };
  bs(ctx).fifty = f;
  // The fitted machine's last fifty goes on its record, as the docket's "Trials: 31/50 v Class D saw".
  if (sameBuild(draft, fittedBuild(ctx, m))) (bs(ctx).fifties ??= {})[m] = { against: f.against, won: f.report.won, n: f.report.n, shift: ctx.state.clock.shift };
  return f;
}

/* ------------------------------------------------------------------------------------------------ */
/* The record: what each machine has fought, kept by the yard                                        */
/* ------------------------------------------------------------------------------------------------ */

function note(ctx: Ctx, e: FormEntry): void {
  const rec = (bs(ctx).record ??= []);
  if (rec.some((x) => x.id === e.id)) return;
  rec.push(e);
  // A fight with a note goes on the docket until the bench is next opened: the latest one.
  if (e.note && e.what !== "trial") {
    const open = rec.find((x) => x.id === bs(ctx).noteOpen);
    if (!open || open.era < e.era || (open.era === e.era && open.shift <= e.shift)) bs(ctx).noteOpen = e.id;
  }
  rec.sort((p, q) => p.shift - q.shift);
  if (rec.length > RECORD_KEEP) rec.splice(0, rec.length - RECORD_KEEP);
}

/** Which of the resident's machines a fighter on the board was, or null if it was not theirs. */
function whose(ctx: Ctx, f: Fighter): Machine | null {
  if (f.owner !== "you") return null;
  const shed = slice(ctx).shed;
  if (shed && f.name === shed.name) return "shed";
  if (f.name === ctx.state.player.bot.name) return "bench";
  return f.id.startsWith("you-shed") ? "shed" : "bench";
}

/** Copy every bout of the resident's machines on the yard's board (hearings, the Audit's, strays) into the record. */
export function harvestRecord(ctx: Ctx): number {
  const sl = slice(ctx);
  let added = 0;
  const have = new Set((bs(ctx).record ?? []).map((e) => e.id));
  for (const b of sl.board as Bout[]) {
    if (b.kind === "practice" || have.has(`b.${b.id}`)) continue;
    const side = whose(ctx, b.a) ? "a" : whose(ctx, b.b) ? "b" : null;
    if (!side) continue;
    const me = side === "a" ? b.a : b.b, them = side === "a" ? b.b : b.a;
    const result = b.winner === null ? "drawn" : b.winner === side ? "won" : "lost";
    // The yard's note: the fight run again with the tally (the same fight), unless nothing stood to fight it.
    const walked = unkept(b.b) || (b.seconds === 0 && b.reason === "judges");
    note(ctx, {
      id: `b.${b.id}`, shift: b.shift, era: b.era, m: whose(ctx, me)!, what: b.kind === "stray" ? "stray" : "hearing",
      stood: b.kind === "stray" ? undefined : side === "a" ? "claimant" : "keeper", lineId: b.lineId || undefined,
      against: fighterLabel(them), result, how: b.reason, seconds: Math.round(b.seconds), took: side === "a" && b.took ? true : undefined,
      ...(walked ? {} : { note: yardNote([unpackF(b.a), unpackF(b.b)], b.seed, side === "a" ? 0 : 1), bout: b.id, vsOwner: them.owner ?? "company" }),
    });
    added++;
  }
  // JSON has no undefined: drop the empty fields so a save reads back the same.
  for (const e of bs(ctx).record ?? []) for (const k of Object.keys(e) as (keyof FormEntry)[]) if (e[k] === undefined) delete e[k];
  return added;
}

/** A machine's record, newest first. */
export function recordOf(ctx: Ctx, m: Machine): FormEntry[] {
  return (bs(ctx).record ?? []).filter((e) => e.m === m).slice().reverse();
}

const RESULT_WORD: Record<FormEntry["result"], string> = { won: "won", lost: "lost", drawn: "no decision" };

/**
 * A machine's form in one line, for a card: its record at hearings, then the last five bouts of any kind, newest first,
 * and its last fifty trials if they were run on the build it carries.
 */
export function formLine(ctx: Ctx, m: Machine): string {
  const rec = recordOf(ctx, m);
  const hearings = rec.filter((e) => e.what === "hearing");
  const won = hearings.filter((e) => e.result === "won").length, lost = hearings.filter((e) => e.result === "lost").length;
  const parts: string[] = [];
  parts.push(hearings.length ? `At hearings won ${won}, lost ${lost}${hearings.length - won - lost ? `, no decision ${hearings.length - won - lost}` : ""}.` : "No hearing yet.");
  if (rec.length) parts.push(`Last ${Math.min(5, rec.length) === 1 ? "bout" : `${Math.min(5, rec.length)} bouts`}: ${rec.slice(0, 5).map((e) => RESULT_WORD[e.result]).join(", ")}.`);
  const f = bs(ctx).fifties?.[m];
  if (f) parts.push(`Trials: ${f.won}/${f.n} v ${f.against}.`);
  return parts.join(" ");
}

const WON_HOW: Record<string, string> = { knockout: " by wrecking it", pit: " by putting it in the pit", judges: " on the judges' cards" };
const LOST_HOW: Record<string, string> = { knockout: ", wrecked", pit: " in the pit", judges: " on the judges' cards" };

/** One entry in the Company's words, for the record's table. */
export function entryWords(e: FormEntry): string {
  const res = e.result === "won" ? `${e.what === "stray" ? "Cleared" : "Won"}${WON_HOW[e.how] ?? ""}` : e.result === "lost" ? `Lost${LOST_HOW[e.how] ?? ""}` : "No decision";
  if (e.what === "trial") return `Trial at the bench against ${e.against}. ${res}.`;
  if (e.what === "face") return `${e.lineId ?? "A face in the Deep"}, against ${e.against}. ${e.result === "won" ? "Won" : e.result === "lost" ? "Lost" : "Came away"}.`;
  if (e.what === "stray") return `Stray at Line ${e.lineId ?? "?"}, ${e.against}. ${res}.`;
  if (e.stood === "keeper") return `Hearing, Line ${e.lineId ?? "?"}: kept the line against ${e.against}. ${res}; ${e.result === "lost" ? "the line went" : "the line held"}.`;
  const tail = e.result !== "won" ? "" : e.took ? "; line taken" : "; a faster claimant took the line";
  return `Hearing, Line ${e.lineId ?? "?"}: claimed it from ${e.against}. ${res}${tail}.`;
}

/** A half-edited build for the demo route: a saw with the frame built up, one rule added and the sheet over its allowance. */
export function demoDraft(): BenchBuild {
  const d = stockBench("saw");
  d.levels.frame = 4;
  d.levels.armor = 2;
  d.logic.rules.splice(1, 0, {
    id: "pit", when: [{ s: "arena.pitOpen", op: "is", v: true }, { s: "arena.pitDist", op: "<", v: 3 }], maneuver: "retreat", target: "policy", danger: 0.6, dangerIfThreat: 0.8, note: "",
  });
  return d;
}

/* ------------------------------------------------------------------------------------------------ */
/* The yard's note: one line on each fight, and the press that takes it to the bench                 */
/* ------------------------------------------------------------------------------------------------ */

const pc = (x: number) => `${Math.round(Math.min(1, Math.max(0, x)) * 100)}%`;
/** "the beat from 0:15 to 0:20" */
export function beatWords(beat: number): string { return `the beat from ${mmss((beat - 1) * NOTE_BEAT_SECONDS)} to ${mmss(beat * NOTE_BEAT_SECONDS)}`; }
/** The note in one line of the Company's words, or "" for a fight with none. */
export function noteText(n: YardNote | undefined): string {
  if (!n) return "";
  if (n.beat === 0) return "It lost no condition.";
  const head = `It lost most in ${beatWords(n.beat)}, ${pc(n.lost)} of its condition`;
  // The pace: the named rule's share of the loss beside its share of the fight (left out when it held all fight).
  const lostIt = `${pc(n.share)} of all it lost${n.time !== undefined && n.time < NOTE_ALONE ? `, in force for ${pc(n.time)} of the fight` : ""}`;
  if (!n.blame) {
    const why = n.rule?.id === "operator" ? ", under your order from the refuge" : "";
    const none = n.why === "thin" ? "no rule lost as much as a third of it" : "it lost at much the same pace whatever rule it obeyed";
    return `${head}${why}. No one rule lost it: ${none}.`;
  }
  if (n.then) {
    const then = n.then.n > 0 ? `obeying rule ${n.then.n}` : n.then.id === "operator" ? "under your order from the refuge" : "with no rule holding";
    const who = n.rule!.n > 0 ? `rule ${n.rule!.n}, ${lostIt}: ${n.rule!.words}` : `the time with no rule holding, ${lostIt}: it closed and attacked.`;
    return `${head}, ${then}. Over the whole fight what lost it was ${who}`;
  }
  if (n.rule?.n === 0) return `${head}, with no rule holding: it closed and attacked. That lost it ${lostIt}.`;
  return `${head}, obeying rule ${n.rule!.n}: ${n.rule!.words} That rule lost it ${lostIt}.`;
}
/** The fight a record entry was, in a few words for the docket: "your hearing at Line 7-B". */
export function fightWords(e: FormEntry): string {
  if (e.what === "face") return `your face, ${e.lineId ?? "in the Deep"}`;
  if (e.what === "stray") return `your fight with the stray at Line ${e.lineId ?? "?"}`;
  return `your hearing at Line ${e.lineId ?? "?"}`;
}
/** The entry whose note the docket carries, if the bench has not been opened since. */
export function openNote(ctx: Ctx): FormEntry | null {
  const id = bs(ctx).noteOpen;
  return id ? (bs(ctx).record ?? []).find((e) => e.id === id && !!e.note) ?? null : null;
}
/** The newest entry with a note, for the bench when it is opened from one. */
export function latestNote(ctx: Ctx): FormEntry | null {
  return (bs(ctx).record ?? []).filter((e) => !!e.note && e.what !== "trial").slice(-1)[0] ?? null;
}
/** The bench was opened: the docket's line goes. */
export function noteRead(ctx: Ctx): void { delete bs(ctx).noteOpen; }
/** The record entry of that id. */
export function entryById(ctx: Ctx, id: string): FormEntry | null { return (bs(ctx).record ?? []).find((e) => e.id === id) ?? null; }

/**
 * The machine a noted fight was against, for a trial: as it fought (the bout on the board, or the face's unit as met),
 * or, once the bout has left the board, the owner's machine as it stands now.
 */
export function noteOpponent(ctx: Ctx, e: FormEntry): Fighter | null {
  if (e.vs) return e.vs;
  const b = e.bout ? (slice(ctx).board as Bout[]).find((x) => x.id === e.bout) : undefined;
  if (b) return unpackF(whose(ctx, b.a) ? b.b : b.a);
  if (e.vsOwner && e.vsOwner !== "company" && ctx.resident(e.vsOwner)) return residentFighter(ctx, e.vsOwner);
  return null;
}

/** The docket's line for the note, until the bench is next opened. */
export function noteDocket(ctx: Ctx): DocketLine[] {
  const e = openNote(ctx);
  if (!e?.note) return [];
  return [{
    span: "yours", mark: true, advice: true, charge: 0, go: { place: ID, sub: "note" },
    text: `On ${fightWords(e)} (${e.result === "won" ? "won" : e.result === "lost" ? "lost" : "no decision"}, against ${e.against}). ${noteText(e.note)}`,
    pay: `The bench opens${e.note.blame ? " at that rule," : ""} with that machine chosen and fifty trials set against it. No charge.`,
  }];
}

/** A unit at a face by name, with its class and kind unless the name is no more than those ("Class A hammer"). */
function unitWords(u: Fighter): string {
  const plain = `Class ${u.grade ?? "?"} ${u.kind}`;
  return u.name.toLowerCase() === plain.toLowerCase() ? plain : `${u.name} (${plain})`;
}
/** A face fought in the Deep (EV "deep.faceFought" from the descent): it goes on the machine's record with its note. */
export function onFaceFought(ctx: Ctx, p: { title?: string; level?: number; seed?: number; player?: Fighter; units?: Fighter[]; won?: boolean; how?: string; beats?: number; note?: YardNote } | undefined): void {
  if (!p?.note || !p.player || !Array.isArray(p.units) || !p.units[0]) return;
  const unit = p.units[0];
  const m = whose(ctx, { ...p.player, owner: "you" }) ?? "bench";
  note(ctx, {
    id: `f.${ctx.state.clock.era}.${ctx.state.clock.shift}.${p.seed ?? 0}`, shift: ctx.state.clock.shift, era: ctx.state.clock.era, m, what: "face",
    lineId: `Level ${p.level ?? "?"}`, against: `${unitWords(unit)}${p.units.length > 1 ? ` and ${p.units.length - 1} more` : ""}`,
    result: p.won ? "won" : p.how === "withdrew" ? "drawn" : "lost", how: p.how ?? "", seconds: Math.round((p.beats ?? 0) * NOTE_BEAT_SECONDS),
    note: p.note, vs: { id: unit.id, name: unit.name, kind: unit.kind, points: unit.points, brain: unit.brain, ...(unit.grade ? { grade: unit.grade } : {}), owner: "company" }, vsOwner: "company",
  });
}
