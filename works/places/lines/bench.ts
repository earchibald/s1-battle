/** The bench's rules: the build on the bench (a draft), fitting it, a watched trial bout and fifty unwatched. DOM-free. */
import type { Ctx } from "../../core/types";
import type { Fighter, Kind } from "../../engine/api";
import { Series, benchOf, fit, stockBench, trial, validateBench, type BenchBuild, type SeriesReport, type TrialReport } from "../../engine/bench";
import { PRACTICE_CHARGE, certify, crewFighter, crewName, playerFighter, refreshOpen, slice } from "./rules";

/** Charge to fit a changed build: a decision, not a slider to fiddle with between bouts. */
export const FIT_CHARGE = 6;
/** Unwatched trials to a figure, as the book has it. They cost nothing: the bench is for long sittings. */
export const SERIES_N = 50;

/** Tell the engine which build the resident has fitted, so every place that asks for their machine gets it. */
export function syncFitted(ctx: Ctx): void {
  const bot = ctx.state.player.bot;
  fit("you", bot.kind as Kind, bot.build ?? null);
}

/** A copy of the fitted build to work on. */
export function fittedBuild(ctx: Ctx): BenchBuild {
  const bot = ctx.state.player.bot;
  return benchOf(bot.kind as Kind, bot.build);
}

export interface Trial { a: Fighter; b: Fighter; seed: number; report: TrialReport; against: string; certified?: string }
export interface Fifty { sheet: string; against: string; report: SeriesReport; fitted: number | null }

/**
 * The sheet being worked on, kept with the game so that a half-built machine is still on the bench after the tab is
 * shut, with the last trial and the last fifty. It is the fitted build until something is changed.
 */
type BenchSlice = { draft?: BenchBuild | null; trial?: Trial | null; fifty?: Fifty | null };
const bs = (ctx: Ctx) => slice(ctx) as unknown as BenchSlice;
export function benchDraft(ctx: Ctx): BenchBuild {
  const sl = bs(ctx);
  if (!sl.draft || !validateBench(sl.draft).shaped) sl.draft = fittedBuild(ctx);
  return sl.draft;
}
export function setDraft(ctx: Ctx, d: BenchBuild): void { bs(ctx).draft = d; }
export function lastTrial(ctx: Ctx): Trial | null { return bs(ctx).trial ?? null; }
export function lastFifty(ctx: Ctx): Fifty | null { return bs(ctx).fifty ?? null; }

export function sameBuild(a: BenchBuild, b: BenchBuild): boolean { return JSON.stringify(a) === JSON.stringify(b); }

export function draftFighter(ctx: Ctx, draft: BenchBuild): Fighter {
  const f = playerFighter(ctx, "bench");
  return { ...f, id: "you-bench", kind: draft.kind, build: JSON.parse(JSON.stringify(draft)) };
}

/** Fit the draft as the resident's machine. Refused, with every reason, if it is not legal for a hearing. */
export function fitBuild(ctx: Ctx, draft: BenchBuild): { ok: boolean; why: string[] } {
  const v = validateBench(draft);
  if (!v.ok) return { ok: false, why: v.reasons };
  if (sameBuild(draft, fittedBuild(ctx))) return { ok: false, why: ["This is the build already fitted."] };
  if (!ctx.spendCharge(FIT_CHARGE, "Refit at the bench")) return { ok: false, why: [`A refit takes ${FIT_CHARGE} charge.`] };
  const bot = ctx.state.player.bot;
  bot.kind = draft.kind;
  bot.build = JSON.parse(JSON.stringify(draft));
  slice(ctx).cert.bench = -1;
  syncFitted(ctx);
  refreshOpen(ctx);
  return { ok: true, why: [] };
}

/** The crews whose keepers can be asked to a trial. */
export function sparringCrews(ctx: Ctx): { id: string; label: string }[] {
  const sl = slice(ctx);
  return Object.keys(sl.keepers).filter((id) => id !== ctx.state.player.crewId).map((id) => ({ id, label: `${crewName(ctx, id)}: ${sl.keepers[id]!.name} (${sl.keepers[id]!.kind})` }));
}
export function keeperOf(ctx: Ctx, crewId: string): Fighter { return crewFighter(ctx, crewId); }
export function againstLabel(b: Fighter): string { return b.grade ? `Class ${b.grade} ${b.kind}` : `${b.name} (${b.kind})`; }

/**
 * A watched trial bout of the build on the bench, fitted or not. Costs the practice charge. When the sheet is the
 * fitted build and it beats a Company class, the machine is certified to that class, as a practice bout always did.
 */
export function tryOut(ctx: Ctx, draft: BenchBuild, b: Fighter): Trial | null {
  if (!validateBench(draft).ok) return null;
  if (!ctx.spendCharge(PRACTICE_CHARGE, "Trial bout")) return null;
  const sl = slice(ctx);
  const a = draftFighter(ctx, draft);
  const seed = ctx.seedFor(`lines.trial.${sl.bouts++}`);
  const t: Trial = { a, b, seed, report: trial([a, b], seed), against: againstLabel(b) };
  if (t.report.outcome === "won" && b.grade && sameBuild(draft, fittedBuild(ctx))) {
    const before = sl.cert.bench;
    certify(ctx, a, b);
    if (sl.cert.bench > before) t.certified = b.grade;
  }
  bs(ctx).trial = t;
  return t;
}

/** Fifty unwatched trials of the sheet against an opponent, to be stepped by the screen a few bouts at a time. */
export function startFifty(ctx: Ctx, draft: BenchBuild, b: Fighter): Series | null {
  if (!validateBench(draft).ok) return null;
  return new Series(draftFighter(ctx, draft), b, SERIES_N);
}
/** Keep a finished fifty with the game. `fitted` is the fitted build's figure against the same opponent, if it differs from the sheet. */
export function keepFifty(ctx: Ctx, draft: BenchBuild, s: Series, fitted: number | null): Fifty {
  const f: Fifty = { sheet: JSON.stringify(draft), against: againstLabel(s.b), report: s.report(), fitted };
  bs(ctx).fifty = f;
  return f;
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
