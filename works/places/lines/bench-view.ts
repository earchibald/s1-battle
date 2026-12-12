/** The bench's screen: parts within 60 points, the rule tree one rule at a time, a watched trial and fifty unwatched. */
import type { Ctx } from "../../core/types";
import { CLASSES, type ClassLetter, type Fighter, type Kind } from "../../engine/api";
import {
  BENCH_BUDGET, BENCH_LEVEL_COST, BENCH_MAX_LEVEL, BENCH_MAX_RULES, DRIVING, actionWords, benchCost, benchFigures, benchParts, benchSubjects, benchTechniques,
  conditionChoices, conditionWords, drivingOf, partFigure, ruleWords, stockBench, targetChoices, targetingWords, validateBench,
  type BenchBuild, type RuleTally, type Series,
} from "../../engine/bench";
import { button, grid, h, modal, note, panel, para, row, screen, table, tag, toast } from "../../ui/kit";
import {
  FIT_CHARGE, SERIES_N, againstLabel, benchDraft, demoDraft, draftFighter, entryWords, fitBuild, fittedBuild, formLine, inHand, keepFifty, keeperOf, lastFifty, lastTrial,
  recordOf, sameBuild, setDraft, sparringCrews, startFifty, takeInHand, tryOut, type Fifty, type Trial,
  PATTERN_PREFIX, patternFighter, patternLabel, patternsGiven,
  entryById, fightWords, latestNote, noteOpponent, noteText, openNote, type FormEntry,
} from "./bench";
import { KIND_NOTE, PRACTICE_CHARGE, SHED_BRASS, hourLabel, machineOf, mmss, slice, type Machine } from "./rules";
import { auditLine, canStand, chance, crewName, keeperOf as keeperIdOf, playerFighter, residentMachine, auditSealed, standFor, unkept, whoName } from "./rules";
import { filedAt, sealsAt } from "../../systems/audit/rules";
import { PRINTED, printedPattern, printedWords, type Printed } from "../../engine/printed";
import type { Fixture } from "../../core/types";

type Rule = BenchBuild["logic"]["rules"][number];
type Cond = Rule["when"][number];

let editing = -1;
let against: string = "A";
let againstKind: Kind = "saw";
let demoDone = false;
/** An opponent from the yard's note: the machine a noted fight was against, by the record entry's id. */
const NOTE_PREFIX = "note:";
/** The bench is to open at a note (the entry's id, or null for the one the docket carries); undefined when not. */
let atNote: string | null | undefined;
/** The note the bench was last opened at, shown at its head while it is the sheet's opponent. */
let shownNote: string | null = null;
/** Open the bench at a note's rule, with its opponent chosen and the fifty run against it, at the next draw. */
export function benchAtNote(entryId: string | null): void { atNote = entryId; }
/** An opponent from the Audit: the unit posted on a claim, by the claim's fixture id. */
const UNIT_PREFIX = "unit:";
let atUnit: string | undefined;
/** Open the bench with the Audit's unit on a claim chosen as the opponent and the fifty run against it, at the next draw. */
export function benchAtUnit(fixtureId: string): void { atUnit = fixtureId; }
/** The Audit's claim by its fixture id, heard or not (it stays on the calendar until the gates). */
const auditFx = (ctx: Ctx, id: string): Fixture | undefined => ctx.state.fixtures.find((f) => f.by === "audit" && f.id === id);

/** A share as a percentage. A last blow can be worth more condition than was left, so shares are capped at the whole. */
const pct = (x: number) => `${Math.round(Math.min(1, Math.max(0, x)) * 100)}%`;
const list = (xs: (string | number)[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Run `fn` when the page has nothing better to do (or shortly, where the browser cannot say). Returns a cancel. */
export function whenIdle(fn: () => void): () => void {
  const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (typeof w.requestIdleCallback === "function") {
    const id = w.requestIdleCallback(fn, { timeout: 300 });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = setTimeout(fn, 25);
  return () => clearTimeout(id);
}

/** Draw the bench into `el`. Returns a cleanup. `demo` loads a half-edited build once. */
export function drawWorkbench(el: HTMLElement, ctx: Ctx, demo = false): () => void {
  const eng = ctx.engine;
  if (demo && !demoDone) { demoDone = true; takeInHand(ctx, "bench"); setDraft(ctx, demoDraft()); editing = 1; }
  const root = h("div");
  el.append(root);
  // Taken to the bench from the yard's note: the rule it names is open, the machine it met is the opponent, and the
  // fifty trials start at once.
  let runFifty = false, scrollTo = false;
  if (atNote !== undefined) {
    const e = atNote ? entryById(ctx, atNote) : openNote(ctx) ?? latestNote(ctx);
    atNote = undefined;
    if (e?.note) {
      takeInHand(ctx, e.m);
      shownNote = e.id;
      against = NOTE_PREFIX + e.id;
      const d0 = benchDraft(ctx, e.m);
      editing = e.note.blame && e.note.rule ? d0.logic.rules.findIndex((r) => r.id === e.note!.rule!.id) : -1;
      runFifty = !!noteOpponent(ctx, e);
      scrollTo = true;
    }
  }
  // Sent from the Audit's posted unit: the bench machine on the sheet, the unit as the opponent, the fifty at once.
  if (atUnit !== undefined) {
    const fx = auditFx(ctx, atUnit);
    atUnit = undefined;
    if (fx) { takeInHand(ctx, "bench"); against = UNIT_PREFIX + fx.id; editing = -1; runFifty = true; scrollTo = true; }
  }
  let handle: { stop(): void } | null = null;
  let cancelJob: (() => void) | null = null;
  const stop = () => {
    try { handle?.stop(); } catch { /* already stopped */ }
    handle = null;
    cancelJob?.();
    cancelJob = null;
  };

  let first = true;
  const paint = () => {
    stop();
    root.replaceChildren();
    const m = inHand(ctx);
    const mach = machineOf(ctx, m);
    const d = benchDraft(ctx, m);
    // Every later paint follows a change to the sheet: keep it with the game.
    if (!first) ctx.save();
    first = false;
    const fitted = fittedBuild(ctx, m);
    const changed = !sameBuild(d, fitted);
    const cost = benchCost(d);
    const v = validateBench(d);
    const left = BENCH_BUDGET - cost.total;

    // ---------------------------------------------------------------- which machine, and its record
    const sl = slice(ctx);
    const sheetOf = (x: Machine) => (sameBuild(benchDraft(ctx, x), fittedBuild(ctx, x)) ? "" : ", sheet changed");
    // The note the bench was opened at, on the advice paper, while its machine is the sheet's opponent.
    const shown = shownNote && against === NOTE_PREFIX + shownNote ? entryById(ctx, shownNote) : null;
    if (shown?.note) root.append(noteHead(ctx, shown, d));
    // The Audit's unit the bench was opened at, while it is the sheet's opponent.
    const unitFx = against.startsWith(UNIT_PREFIX) ? auditFx(ctx, against.slice(UNIT_PREFIX.length)) : undefined;
    if (unitFx && m === "bench") root.append(unitHead(ctx, unitFx, (b) => { setDraft(ctx, b, "bench"); editing = -1; runFifty = true; paint(); }));
    root.append(panel(`Sheet in hand: ${mach.name}`,
      sl.shed
        ? row(h("span", "Work on "),
          ...(["bench", "shed"] as Machine[]).map((x) => button(`${machineOf(ctx, x).name} (${x === "bench" ? "bench machine" : "from the shed"}${sheetOf(x)})`,
            () => { takeInHand(ctx, x); editing = -1; paint(); }, { tone: x === m ? "go" : "plain" })),
          h("span.dim", ` Only ${machineOf(ctx, "bench").name} goes into a hearing.`))
        : note(`One machine. A second for the shed costs ${SHED_BRASS} brass (below); it is built here on the same 60 points, works below and on the floors, and never goes into a hearing.`),
      recordPanel(ctx, m, (id) => { benchAtNote(id); paint(); }),
    ));

    // ---------------------------------------------------------------- parts and techniques
    const presets = row(h("span", "Stock patterns: "), ...eng.kinds.map((k) => button(k, () => { setDraft(ctx, stockBench(k), m); editing = -1; paint(); }, { tone: d.kind === k ? "go" : "plain", title: KIND_NOTE[k] ?? "" })));
    const partRows = benchParts().map((p) => {
      const lv = d.levels[p.key] ?? 0;
      const up = lv < BENCH_MAX_LEVEL ? BENCH_LEVEL_COST[lv + 1]! - BENCH_LEVEL_COST[lv]! : 0;
      return [
        h("b", p.label),
        h("span", h("span.dim", p.does), h("br"), h("span", `Now: ${partFigure(d, p.key)}.`)),
        h("span", { style: { whiteSpace: "nowrap" } }, button("-", () => { d.levels[p.key] = lv - 1; paint(); }, { disabled: lv <= 0, title: "One notch off" }), h("b", ` ${lv} `),
          button("+", () => { d.levels[p.key] = lv + 1; paint(); }, { disabled: lv >= BENCH_MAX_LEVEL, title: lv < BENCH_MAX_LEVEL ? `The next notch costs ${up} more` : "The highest notch" })),
        `${BENCH_LEVEL_COST[lv]}`, lv < BENCH_MAX_LEVEL ? `+${up}` : "",
      ];
    });
    const techRows = benchTechniques(d.kind).map((t) => {
      const on = d.techniques.includes(t.m);
      const used = d.logic.rules.filter((r) => r.maneuver === t.m).length;
      return [
        h("b", t.label), h("span.dim", t.does), `${t.cost}`,
        t.required ? tag("always fitted", "dim") : on
          ? button("Take off", () => { d.techniques = d.techniques.filter((m) => m !== t.m); paint(); }, { title: used ? `${used} rule${used > 1 ? "s order" : " orders"} it` : "" })
          : button("Fit", () => { d.techniques.push(t.m); paint(); }),
        on ? tag(used ? `fitted, in ${used} rule${used > 1 ? "s" : ""}` : "fitted, no rule orders it", used ? "good" : "note") : "",
      ];
    });
    const total = h("p", h("b", `${cost.total} of ${BENCH_BUDGET} points spent`), ` (${cost.parts} on parts, ${cost.techniques} on techniques). `,
      left >= 0 ? tag(`${left} to spend`, left ? "note" : "good") : tag(`${-left} over the allowance`, "bad"));
    const stage = h("div.replay", { style: { minHeight: "200px", width: "100%" } });
    root.append(panel(`Parts and techniques: ${mach.name}, ${d.kind}`,
      presets, total,
      grid(
        h("div", table(["Part", "Does", "Notch", "Points", "Next"], partRows)),
        h("div", stage, para(h("b", benchFigures(d))),
          note("The machine as the sheet stands, seen from above, nose up. The frame sets its size; armour shows as plate seams, traction as wider tracks, the wedge as a skirt at the nose. Weight comes from armour, frame, weapon power and the wedge, and slows the machine and its turning.")),
      ),
      table(["Technique", "Does", "Points", "", ""], techRows),
      note("A rule may order the machine to use any technique fitted. A technique no rule orders still costs its points."),
    ));
    try { handle = eng.mountReplay(stage, [draftFighter(ctx, d, m)], 1, { portrait: true }); }
    catch (e) { stage.textContent = `The drawing would not run: ${String(e)}`; }

    // ---------------------------------------------------------------- the rule tree
    const rules = d.logic.rules;
    const named = shown?.note?.blame ? shown.note.rule?.id : undefined;
    const ruleRows = rules.map((r, i) => {
      const missing = !d.techniques.includes(r.maneuver);
      return [
        `${i + 1}`,
        h("span", ruleWords(r), missing ? h("span", " ", tag("technique not fitted", "bad")) : null, drivingOf(r) !== "steady" ? h("span", " ", tag("weaving", "dim")) : null,
          named && r.id === named ? h("span", " ", h("span.yard-note-tag", "the yard's note")) : null),
        h("span", { style: { whiteSpace: "nowrap" } },
          button("Up", () => { [rules[i - 1], rules[i]] = [rules[i]!, rules[i - 1]!]; editing = editing === i ? i - 1 : -1; paint(); }, { disabled: i === 0 }), " ",
          button("Down", () => { [rules[i + 1], rules[i]] = [rules[i]!, rules[i + 1]!]; editing = editing === i ? i + 1 : -1; paint(); }, { disabled: i === rules.length - 1 }), " ",
          button(editing === i ? "Done" : "Edit", () => { editing = editing === i ? -1 : i; paint(); }, { tone: editing === i ? "go" : "plain" }), " ",
          button("Strike out", () => { rules.splice(i, 1); editing = -1; paint(); }, { tone: "warn" })),
      ];
    });
    const lastOpen = rules.length > 0 && rules[rules.length - 1]!.when.length === 0;
    root.append(panel("The rule tree",
      para("The machine reads its card from the top several times a second and obeys the first rule whose conditions all hold. Order matters: a rule below one that always holds is never reached."),
      rules.length ? table(["", "Rule", ""], ruleRows) : para("The card is blank. A machine with no rule closes and attacks."),
      editing >= 0 && rules[editing] ? ruleEditor(d, rules[editing]!, editing, paint) : null,
      row(button("Add a rule", () => {
        let n = rules.length + 1;
        while (rules.some((x) => x.id === `own${n}`)) n++;
        const at = lastOpen ? rules.length - 1 : rules.length;
        rules.splice(at, 0, { id: `own${n}`, when: [{ s: "target.dist", op: "<", v: 3 }], maneuver: "engage", target: "policy", danger: 0.2, dangerIfThreat: 0.5, note: "" });
        editing = at; paint();
      }, { disabled: rules.length >= BENCH_MAX_RULES }),
        button("Stock card for this kind", () => { d.logic = stockBench(d.kind).logic; d.techniques = [...new Set([...d.techniques, ...stockBench(d.kind).techniques])]; editing = -1; paint(); })),
      lastOpen ? null : note("No rule at the foot of the card holds always. When nothing matches, the machine closes and attacks."),
      note(`The card holds ${BENCH_MAX_RULES} rules of up to four conditions each.`),
      standingOrder(d, paint),
    ));

    // ---------------------------------------------------------------- fitting
    root.append(panel(`Fit this build to ${mach.name}`,
      !changed ? para(tag("fitted", "good"), ` This is the build ${mach.name} carries now.`)
        : v.ok ? para(tag("legal for a hearing", "good"), ` ${cost.total} of ${BENCH_BUDGET} points. Not yet fitted: ${mach.name} still carries the old build.`)
          : h("div", para(tag("not legal for a hearing", "bad")), screen(v.reasons, { title: "REFUSED BY THE YARD CLERK" })),
      row(
        button(`Fit this build to ${mach.name} (${FIT_CHARGE} charge)`, () => {
          const r = fitBuild(ctx, d, m);
          if (!r.ok) { toast(r.why[0] ?? "Refused.", "bad"); return; }
          toast(`${mach.name} refitted. Its certificate starts again.`, "good");
          ctx.redraw();
        }, { tone: "go", disabled: !changed || !v.ok || ctx.state.player.charge < FIT_CHARGE }),
        button("Put it back as fitted", () => { setDraft(ctx, fittedBuild(ctx, m), m); editing = -1; paint(); }, { disabled: !changed }),
      ),
      note(m === "bench"
        ? `A refit takes ${FIT_CHARGE} charge and the machine's certificate starts again. The bench machine's fitted build is the one that fights: at every hearing whose docket is still open, on every line it keeps, at a face in the Deep. An entry already sealed fights as it was sealed.`
        : `A refit takes ${FIT_CHARGE} charge and the machine's certificate starts again. The shed's machine works below and on the floors: it may take your one posting or go below in place of the bench machine. It never files a claim, keeps a line or goes into a hearing.`),
    ));

    // ---------------------------------------------------------------- trials
    const crews = sparringCrews(ctx);
    const pats = patternsGiven(ctx);
    const oppSel = h("select", { onchange: (e: Event) => { against = (e.target as HTMLSelectElement).value; } },
      CLASSES.map((c) => h("option", { value: c, selected: c === against }, `Company Class ${c}`)),
      pats.map((p) => h("option", { value: PATTERN_PREFIX + p.id, selected: PATTERN_PREFIX + p.id === against }, `Pattern: ${patternLabel(ctx, p)}`)),
      crews.map((c) => h("option", { value: c.id, selected: c.id === against }, c.label)));
    const kindSel = h("select", { onchange: (e: Event) => { againstKind = (e.target as HTMLSelectElement).value as Kind; } },
      eng.kinds.map((k) => h("option", { value: k, selected: k === againstKind }, k)));
    if (unitFx) oppSel.prepend(h("option", { value: against, selected: true }, `The Audit's ${unitFx.a.name}, Class ${unitFx.a.grade ?? "?"} ${unitFx.a.kind}, Line ${auditLine(ctx, unitFx)?.id ?? ""}`));
    const noted = against.startsWith(NOTE_PREFIX) ? entryById(ctx, against.slice(NOTE_PREFIX.length)) : null;
    const notedOpp = noted ? noteOpponent(ctx, noted) : null;
    if (noted && notedOpp) oppSel.prepend(h("option", { value: against, selected: true }, `As it met you: ${notedOpp.grade ? `Class ${notedOpp.grade} ${notedOpp.kind}` : `${notedOpp.name} (${notedOpp.kind})`}, ${fightWords(noted).replace(/^your /, "")}`));
    const opponent = (): Fighter => {
      if (unitFx) return unitFx.a;
      if (noted && notedOpp) return notedOpp;
      if ((CLASSES as string[]).includes(against)) return eng.company(againstKind, against as ClassLetter, { id: `trial-${againstKind}-${against}`, name: `Class ${against} ${againstKind}` });
      const p = against.startsWith(PATTERN_PREFIX) ? pats.find((x) => PATTERN_PREFIX + x.id === against) : undefined;
      return p ? patternFighter(ctx, p) : keeperOf(ctx, against);
    };
    const progress = h("p.note", "");
    progress.hidden = true;
    const fifty = lastFifty(ctx), one = lastTrial(ctx);
    const fiftyBtn = button(`${SERIES_N} trials, unwatched (no charge)`, () => {
      const opp = opponent();
      const job = startFifty(ctx, d, opp, m);
      if (!job) return;
      cancelJob?.();
      fiftyBtn.disabled = true;
      progress.hidden = false;
      const fitMe = changed ? draftFighter(ctx, fitted, m) : null;
      const tick = () => {
        cancelJob = null;
        if (!job.done) {
          job.step(14);
          progress.textContent = `The clerk is running the trials against ${againstLabel(opp)}: ${job.played} of ${job.n}.`;
          cancelJob = whenIdle(tick);
          return;
        }
        // The fitted build's figure against the same opponent, from the same fifty fights, for comparison.
        let fittedP: number | null = null;
        if (fitMe) {
          fittedP = eng.chanceSlice(fitMe, opp, SERIES_N, 14);
          if (fittedP === null) { progress.textContent = "And the same trials for the build now fitted."; cancelJob = whenIdle(tick); return; }
        }
        keepFifty(ctx, d, job, fittedP, m);
        paint();
      };
      cancelJob = whenIdle(tick);
    }, { disabled: !v.ok, title: "The same trial fights the form guide is worked out from. A bout with no decision counts as half a win." });
    root.append(panel("Trials",
      row(h("label", "Against ", oppSel), h("label", " kind, for a Company unit ", kindSel), fiftyBtn,
        button(`Watch one trial (${PRACTICE_CHARGE} charge)`, () => {
          const t = tryOut(ctx, d, opponent(), m);
          if (!t) { toast(`Needs ${PRACTICE_CHARGE} charge.`, "bad"); return; }
          if (t.certified) toast(`${mach.name} is certified to Class ${t.certified}.`, "good");
          ctx.redraw();
          watchTrial(ctx, t);
        }, { tone: "go", disabled: !v.ok || ctx.state.player.charge < PRACTICE_CHARGE })),
      progress,
      note(`Both are fought by the build on the sheet, fitted or not, so a change can be tried before the charge is spent on fitting it. ${SERIES_N} unwatched trials give a figure and a table to set against the fitted build. One watched trial shows a single bout. A watched win over a Company class by the fitted build certifies the machine to that class.`),
      fifty && fifty.sheet === JSON.stringify(d) && (fifty.m ?? "bench") === m ? fiftyTable(d, fifty, changed) : fifty ? note("The last fifty trials were run on a different sheet. Run them again for this one.") : null,
      one && (one.m ?? "bench") === m ? trialTable(ctx, one) : null,
    ));
    if (runFifty && v.ok) { runFifty = false; fiftyBtn.click(); }
    if (scrollTo) {
      scrollTo = false;
      setTimeout(() => (editing >= 0 ? root.querySelector(".claim") : root.querySelector(".bench-note"))?.scrollIntoView({ block: "center" }), 0);
    }

    // ---------------------------------------------------------------- patterns given to you
    root.append(panel(`Patterns given to you (${pats.length})`,
      pats.length
        ? table(["From", "Machine", "Given", "Its build and card", ""], pats.map((p) => {
          const f = patternFighter(ctx, p);
          const desc = eng.describe(f);
          return [
            h("b", ctx.resident(p.from)?.name ?? p.from), `${p.name} (${p.kind})`, h("span", p.how, h("br"), h("span.dim", p.when)),
            h("details", h("summary", `${desc.points} of 60 points${f.build ? "" : ", the stock pattern"}`), screen(desc.lines, { title: `PATTERN OF ${p.name}` })),
            button("Spar against it", () => { against = PATTERN_PREFIX + p.id; paint(); }, { tone: PATTERN_PREFIX + p.id === against ? "go" : "plain", title: "Picks it as the opponent for the trials above" }),
          ];
        }))
        : para("None. A neighbour cuts you their card when you ask on a slip (Cut me your card), or gives you their pattern for a punch tape at the ticket office."),
      note("A pattern is a copy of a neighbour's machine and rule card as they stood when it was cut. It is read here and fought in trials on the bench. It is never fielded: no hearing, claim or stand takes it."),
    ));
  };
  paint();
  return stop;
}

/**
 * The Audit's posted unit the bench was opened at: which line it files against, when it is heard and when entries seal,
 * what stands for the line and your machine as fitted, the Company's printed patterns that do best against it (one press
 * puts one on the sheet), and the press that stands your machine for the line.
 */
function unitHead(ctx: Ctx, fx: Fixture, load: (b: BenchBuild) => void): HTMLElement {
  const st = ctx.state, eng = ctx.engine, line = auditLine(ctx, fx), unit = fx.a, now = st.clock.shift;
  const heard = !!fx.result || fx.shift <= now, sealed = heard || auditSealed(ctx, fx);
  const me = playerFighter(ctx, "bench"), mine = chance(ctx, me, unit);
  const own = !!line && line.holder === st.player.crewId;
  const k = line?.holder ? keeperIdOf(ctx, line) : null;
  const stands = !line?.holder ? "The line is the Company's again." : unkept(fx.b) ? "No machine stands for the line." : `${fx.b.owner === "you" ? "Your" : fx.b.owner ? `${whoName(ctx, fx.b.owner)}'s` : "The"} ${fx.b.name} (${fx.b.kind}) stands for it, form ${pc(chance(ctx, fx.b, unit))}.`;
  // The Company's printed patterns, every kind, best first: the three that do best against this unit.
  const tries: { kind: Kind; p: Printed; b: BenchBuild; x: number }[] = [];
  for (const kind of eng.kinds) for (const p of PRINTED) {
    const b = printedPattern(kind, p);
    if (!b) continue;
    const f = { ...eng.stock(kind, { id: "you-bench", name: me.name, owner: "you" }), build: b };
    tries.push({ kind, p, b, x: chance(ctx, f, unit) });
  }
  const best = tries.sort((x, y) => y.x - x.x).slice(0, 3);
  let press: HTMLElement | null = null;
  if (line?.holder && !heard && fx.b.owner !== "you") {
    const can = canStand(ctx, fx, "bench", true);
    press = button(own ? `Put ${me.name} in for this claim (no charge)` : `Stand ${me.name} for ${crewName(ctx, line.holder)}${can.charge ? ` (${can.charge} charge)` : ""}`, () => {
      const r = standFor(ctx, fx.id, "bench");
      toast(r.ok ? `${me.name} stands for Line ${line.id} at ${hourLabel(ctx, fx.shift)}.` : r.why, r.ok ? "good" : "bad");
      ctx.redraw();
    }, { disabled: !can.ok, title: can.ok ? "Your machine as fitted fights the unit in place of the line's keeper" : can.why });
    if (!can.ok) press = h("span", press, " ", h("span", can.why));
  } else if (fx.b.owner === "you" && !heard) press = h("span", h("b", `${me.name} stands for the line at the hearing.`), own && k !== "you" ? ` ${k ? `${whoName(ctx, k)}'s machine keeps it after this claim.` : ""}` : "");
  return h("div.yard-note.bench-note", h("span.yard-note-h", "THE AUDIT'S UNIT"),
    h("b", `${unit.name}, a Class ${unit.grade ?? "?"} ${unit.kind}, against Line ${line?.id ?? "?"}${line?.holder ? ` (${crewName(ctx, line.holder)})` : ""}. `),
    heard ? `Heard ${hourLabel(ctx, fx.shift)}${fx.result ? `: ${fx.result.summary}` : "."} ` : `Filed ${hourLabel(ctx, filedAt(fx))}, heard ${hourLabel(ctx, fx.shift)}. ${sealed ? "The entry is sealed." : `Entries seal ${hourLabel(ctx, sealsAt(fx))}.`} `,
    stands, ` Your ${me.name} as fitted: ${pc(mine)}. The fifty trials below are against this unit.`,
    h("div", "The Company's printed patterns that do best against it: ", ...best.flatMap((t, i) => [
      i ? "; " : "", `${printedWords(t.kind, t.p).split(":")[0]} ${pc(t.x)} `,
      button("On the sheet", () => load(JSON.parse(JSON.stringify(t.b)) as BenchBuild), { title: `Puts ${printedWords(t.kind, t.p)} on the sheet. It is not fitted until you fit it (${FIT_CHARGE} charge).` }),
    ]), "."),
    press ? h("div", press) : null);
}
const pc = (x: number) => `${Math.round(Math.min(1, Math.max(0, x)) * 100)}%`;

/** The note the bench was opened at, on the advice paper: the fight, the beat and the rule, and what is set up below. */
function noteHead(ctx: Ctx, e: FormEntry, d: BenchBuild): HTMLElement {
  const n = e.note!, at = n.blame && n.rule ? d.logic.rules.findIndex((r) => r.id === n.rule!.id) : -1;
  const set = n.blame && n.rule
    ? at >= 0 ? `Rule ${at + 1} on the sheet is that rule, open below.` : n.rule.n === 0 ? "No rule held then: the card's foot is where a rule would go." : "That rule is no longer on the sheet."
    : "The card is open below as it stands.";
  return h("div.yard-note.bench-note", h("span.yard-note-h", "THE YARD'S NOTE"),
    h("b", `On ${fightWords(e)}, against ${e.against}. `), noteText(n), h("div", `${set} The fifty trials below are against the machine it met.`));
}

/** A machine's record, as the yard keeps it: hearings, strays, faces and watched trials, newest first, each fight with its note. */
function recordPanel(ctx: Ctx, m: Machine, onNote: (id: string) => void): HTMLElement {
  const rec = recordOf(ctx, m);
  const shown = rec.slice(0, 8);
  const mark = (r: string) => tag(r === "won" ? "won" : r === "lost" ? "lost" : "no decision", r === "won" ? "good" : r === "lost" ? "bad" : "dim");
  return h("div",
    para(h("b", "Form: "), formLine(ctx, m)),
    shown.length
      ? table(["When", "", "Bout", "Lasted"], shown.map((e) => [hourLabel(ctx, e.shift), mark(e.result),
        h("span", entryWords(e), e.note ? h("div.yard-note-line", h("span", noteText(e.note)), " ", button("Take it to the bench", () => onNote(e.id))) : null),
        mmss(e.seconds)]))
      : null,
    note(`The yard enters every hearing, stray and watched trial this machine fights, without being asked${rec.length > shown.length ? `; ${rec.length - shown.length} older entries are on file` : ""}. The last fifty trials of the build it carries are entered beside them.`),
  );
}

/** The standing order at the head of the card: which machine to go for when there is more than one. */
function standingOrder(d: BenchBuild, paint: () => void): HTMLElement {
  const t = d.logic.targeting;
  const prefer = h("select", { onchange: (e: Event) => { t.prefer = (e.target as HTMLSelectElement).value as "nearest" | "weakest"; paint(); } },
    h("option", { value: "nearest", selected: t.prefer === "nearest" }, "the nearest machine"), h("option", { value: "weakest", selected: t.prefer === "weakest" }, "the weakest machine"));
  const belowChoices = [...new Set([0.2, 0.35, 0.5, 0.75, t.finishBelow])].sort((a, b) => a - b);
  const below = h("select", { onchange: (e: Event) => { t.finishBelow = Number((e.target as HTMLSelectElement).value); paint(); } },
    belowChoices.map((x) => h("option", { value: String(x), selected: x === t.finishBelow }, `below ${Math.round(x * 100)} per cent condition`)));
  const withinChoices = [...new Set([2, 4, 6, 8, t.finishWithin])].sort((a, b) => a - b);
  const within = h("select", { onchange: (e: Event) => { t.finishWithin = Number((e.target as HTMLSelectElement).value); paint(); } },
    withinChoices.map((x) => h("option", { value: String(x), selected: x === t.finishWithin }, `${x} m further off`)));
  return h("div.claim",
    para(h("b", "Standing order: "), targetingWords(t)),
    row(h("label", "Go for ", prefer), t.prefer === "nearest" ? h("label", " a weaker one once ", below) : null, h("label", t.prefer === "nearest" ? " and no more than " : " unless more than ", within)),
    note("With one machine against you, as at a hearing, this changes nothing. It matters at a face in the Deep, where there may be several."),
  );
}

function ruleEditor(d: BenchBuild, r: Rule, i: number, paint: () => void): HTMLElement {
  const subjects = benchSubjects();
  const condRows = r.when.map((c, ci) => {
    const subjSel = h("select", { onchange: (e: Event) => {
      const key = (e.target as HTMLSelectElement).value as Cond["s"];
      r.when[ci] = conditionChoices(key)[0]!; paint();
    } }, subjects.map((s) => h("option", { value: s.key, selected: s.key === c.s }, s.words)));
    const choices = conditionChoices(c.s, c);
    const valSel = h("select", { onchange: (e: Event) => { r.when[ci] = choices[Number((e.target as HTMLSelectElement).value)]!; paint(); } },
      choices.map((x, xi) => h("option", { value: String(xi), selected: x.op === c.op && x.v === c.v }, conditionWords(x))));
    return [ci === 0 ? "When" : "and", subjSel, valSel, button("Drop", () => { r.when.splice(ci, 1); paint(); })];
  });
  const actSel = h("select", { onchange: (e: Event) => { r.maneuver = (e.target as HTMLSelectElement).value as Rule["maneuver"]; paint(); } },
    benchTechniques(d.kind).filter((t) => d.techniques.includes(t.m) || t.m === r.maneuver).map((t) => h("option", { value: t.m, selected: t.m === r.maneuver }, actionWords(t.m))));
  const aimSel = h("select", { onchange: (e: Event) => { r.target = (e.target as HTMLSelectElement).value as Rule["target"]; paint(); } },
    targetChoices().map((t) => h("option", { value: t.key, selected: t.key === r.target }, t.words)));
  const drive = drivingOf(r);
  const driveSel = h("select", { onchange: (e: Event) => {
    const pick = DRIVING.find((x) => x.key === (e.target as HTMLSelectElement).value);
    if (pick) { r.danger = pick.danger; r.dangerIfThreat = pick.dangerIfThreat; }
    paint();
  } }, DRIVING.map((x) => h("option", { value: x.key, selected: x.key === drive }, x.words)));
  return h("div.claim",
    para(h("b", `Rule ${i + 1}`), `: ${ruleWords(r)}`),
    condRows.length ? table(["", "Looks at", "Holds when", ""], condRows) : para("No condition: this rule always holds. Keep it at the foot of the card."),
    row(button("Add a condition", () => { r.when.push({ s: "me.hp", op: "<", v: 0.5 }); paint(); }, { disabled: r.when.length >= 4 }),
      h("label", " then ", actSel)),
    row(h("label", "Aimed at ", aimSel), h("label", " and ", driveSel)),
    note("Only fitted techniques can be ordered. Fit another among the techniques above and it appears here."),
  );
}

const ruleCells = (r: RuleTally, i: number, mark: boolean): (Node | string)[] => [
  r.id === "default" ? "" : `${i + 1}`,
  h("span", r.words, mark ? h("span", " ", tag("never reached", "bad")) : null),
];

function fiftyTable(d: BenchBuild, f: Fifty, changed: boolean): HTMLElement {
  const rep = f.report;
  const p = Math.round(rep.chance * 100);
  const head = h("p", h("b", `${rep.n} trials against ${f.against}: `), `won ${rep.won}, lost ${rep.lost}${rep.drawn ? `, no decision ${rep.drawn}` : ""}. The sheet wins ${p} in 100`);
  if (changed && f.fitted !== null) {
    const up = rep.chance - f.fitted;
    head.append(`; the build now fitted wins ${Math.round(f.fitted * 100)} in 100. `,
      tag(Math.abs(up) < 0.07 ? "no clear difference" : up > 0 ? "the sheet is better" : "the fitted build is better", Math.abs(up) < 0.07 ? "dim" : up > 0 ? "good" : "bad"));
  } else head.append(".");
  // What the table says, in two or three plain lines a tinkerer can act on.
  const reading: string[] = [];
  const never = rep.rules.map((r, i) => ({ r, i })).filter((x) => x.r.bouts === 0 && x.r.id !== "default");
  if (never.length) {
    reading.push(`Rule${never.length > 1 ? "s" : ""} ${list(never.map((x) => x.i + 1))} never came up in ${rep.n} bouts against this opponent.`);
    for (const x of never) {
      const rule = d.logic.rules.find((q) => q.id === x.r.id);
      const tech = rule ? benchTechniques(d.kind).find((t) => t.m === rule.maneuver) : undefined;
      if (rule && tech && tech.cost > 0 && d.logic.rules.filter((q) => q.maneuver === rule.maneuver).length === 1) {
        reading.push(`Rule ${x.i + 1} is the only one that orders the machine to ${tech.label}, a technique that costs ${tech.cost} point${tech.cost > 1 ? "s" : ""}.`);
      }
    }
  }
  const lostHow = rep.endings.filter((e) => e.how.startsWith("lost"))[0];
  if (rep.lost > 0 && lostHow) {
    const tail = /pit/.test(lostHow.how) ? "ended with it in the pit" : /judges/.test(lostHow.how) ? "went to the judges" : "ended with it wrecked";
    reading.push(lostHow.n === rep.lost ? `${rep.lost === 1 ? "The one bout it lost" : `All ${rep.lost} bouts it lost`} ${tail}.` : `${lostHow.n} of the ${rep.lost} bouts it lost ${tail}.`);
  }
  const worst = rep.where[0];
  if (worst) reading.push(`Most of what it loses goes to ${worst.where.charAt(0).toLowerCase()}${worst.where.slice(1)}: ${pct(worst.share)} of its condition a bout.`);
  const costly = [...rep.rules].filter((r) => r.lost >= 0.1).sort((a, b) => (b.lost - b.taken) - (a.lost - a.taken))[0];
  if (costly && costly.lost > costly.taken) {
    const at = rep.rules.indexOf(costly);
    reading.push(`${costly.id === "default" ? "With no rule holding" : `Under rule ${at + 1}`} it loses more than it takes: ${pct(costly.lost)} of its own condition a bout for ${pct(costly.taken)} of the other machine's.`);
  }
  return h("div",
    head,
    reading.length ? screen(reading, { title: "THE CLERK'S READING" }) : null,
    h("h4", "What each rule did, a bout"),
    table(["", "Rule", "Came up in", "In force", "Lost under it", "Took under it"], rep.rules.map((r, i) => [...ruleCells(r, i, r.bouts === 0 && r.id !== "default"), `${r.bouts} of ${rep.n}`, pct(r.share), pct(r.lost), pct(r.taken)])),
    note("Lost and took are shares of a machine's full condition, averaged over the bouts. In force is the share of the fighting time. A fall into the pit is laid to the rule in force for most of the two seconds before it."),
    grid(
      h("div", h("h4", "How the bouts ended"), table(["", "Bouts"], rep.endings.map((e) => [e.how.charAt(0).toUpperCase() + e.how.slice(1), `${e.n}`]))),
      h("div", h("h4", "Where its condition went, a bout"), table(["Lost to", "Of full condition"], rep.where.length ? rep.where.map((l) => [l.where, pct(l.share)]) : [["Nothing", "0%"]]),
        note(`A bout lasted ${mmss(rep.seconds)} on average and left the machine ${pct(rep.left)} of its condition. The pit takes whatever condition a machine had left when it fell.`)),
    ),
  );
}

function trialTable(ctx: Ctx, t: Trial): HTMLElement {
  const rep = t.report, res = rep.result;
  const head = `${rep.outcome === "won" ? "WON" : rep.outcome === "lost" ? "LOST" : "NO DECISION"} against ${t.against}, ${res.reason}, ${mmss(res.seconds)}. Condition left ${pct(rep.left)}; taken off the other machine ${pct(Math.min(1, rep.dealt))}.`;
  const lostRows = rep.lost.length ? rep.lost.map((l) => [l.where, pct(l.share)]) : [["Nothing", "0%"]];
  return h("div",
    screen([head, ...res.summary, ...(t.certified ? [`Certified to Class ${t.certified}.`] : [])], { title: "TRIAL SLIP, THE LAST WATCHED BOUT" }),
    h("h4", "What each rule did in that bout"),
    table(["", "Rule", "Took over", "In force", "Lost under it", "Took under it"], rep.rules.map((r, i) => [...ruleCells(r, i, r.fired === 0), `${r.fired}`, pct(r.share), pct(r.lost), pct(r.taken)])),
    h("h4", "Where its condition went in that bout"), table(["Lost to", "Of full condition"], lostRows),
    row(button("Watch it again", () => watchTrial(ctx, t))),
  );
}

function watchTrial(ctx: Ctx, t: Trial): void {
  const stage = h("div.replay", { style: { minHeight: "360px", width: "100%" } });
  let handle: { stop(): void } | null = null;
  modal(`Trial against ${t.against}`, stage, { wide: true, onclose: () => handle?.stop() });
  try { handle = ctx.engine.mountReplay(stage, [t.a, t.b], t.seed); } catch (e) { stage.textContent = `The replay would not run: ${String(e)}`; }
}
