/** The docket screen, the Shift Report, the ambition and Induction cards, the Register, the notice board, the letter. */
import type { Ctx, DocketLine } from "../../core/types";
import { bar, button, fold as kitFold, h, note, toast } from "../../ui/kit";
import { applyDemo } from "./demo";
import { letter } from "./letter";
import {
  AMB_PAY_TAPE, INDUCTION, STAMPS, rowPay, rowPaid, absShift, allTime, ambDef, ambPay, ambProgress, assemble, board, checkAmbition, countByGroup,
  SIGN_MAX, cleanName, giveUpAmbition, inductionDone, inductionFromState, isSigned, isYou, keysOf, nameFault, notePress, pending, pickAmbition, putStamp,
  registerByEra, shortWhen, shownWho, signLetter, slice, stepsFor, suggestedName, titleFor, toYou,
  brief, machineWords, neighbours, reportView, residentCard, weekStrip,
  weekWhen, whose, auditJob, auditOn, viewReport, type GLine, type Group, type PersonNews, type Report, type ReportItem, type Stamp, type TonightCard,
} from "./rules";
import { nb, openTo, watchLamp } from "./neighbours";
import {
  NEIGHBOURS_CSS, clockEl, clockSummary, crewLamps, daySheet, pegBoardEl, pegSummary, plateEl, returnReport, sendFromCard, slipsBody, slipsSummary, stampBtn,
} from "./neighbours-view";

// Transient UI state (not world state).
let lastSub: string | undefined = "\u0000";
let reportBack = 0;
/** Which report is shown: `back` before the newest, and the newest seen, so that a whistle brings the screen back to it. */
const reportNav = { back: 0, latest: "" };
let sheet = 0;
let confirmGiveUp = false;
/** What is written on the letter's dotted line so far (null: the pencilled name is still there). */
let signDraft: string | null = null;
let signFault = "";
let visit: { abs: number; seen: string[] | null } = { abs: -1, seen: null };

const TABS: [string, string | undefined][] = [["Docket", undefined], ["Register", "register"], ["Notice board", "board"], ["Letter of engagement", "letter"]];
const PLACE_NAME: Record<string, string> = { lines: "the yard", trade: "the whole board", town: "the town", deep: "the Deep", offices: "the Offices", tote: "the Grandstand", knockon: "the State of the Works", goals: "the docket", audit: "the Audit", progress: "the ticket office" };
/** A place as print names it. A system this screen was written without is named by its own title. */
let systemTitles: Record<string, string> = {};
const placeName = (id: string) => PLACE_NAME[id] ?? systemTitles[id] ?? id;
const GROUP_HEAD: Record<Group, string> = { hooter: "HOOTER", yours: "YOURS", crew: "YOUR CREW", town: "THE TOWN", company: "THE COMPANY" };

export function mount(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  ensureStyle();
  const st = ctx.state, s = slice(ctx);
  try { systemTitles = Object.fromEntries(ctx.systems().map((x) => [x.id, x.title])); } catch { systemTitles = {}; }
  if (sub !== lastSub) { lastSub = sub; reportNav.back = 0; reportBack = 0; sheet = 0; confirmGiveUp = false; }

  if (sub === "demo" && !s.demo) {
    // Deferred: the shell sets window.works after its first draw, and the demo sounds the whistle through it.
    el.append(note("The demonstration is being laid out."));
    const t = setTimeout(() => {
      if (s.demo) return;
      const world = (window as any).works;
      applyDemo(ctx, world?.soundWhistle ? () => world.soundWhistle() : undefined);
      if (st.tutorial.step === 0) st.tutorial.step = 1;
      ctx.redraw();
    }, 0);
    return () => clearTimeout(t);
  }
  const firstVisit = st.tutorial.step === 0 && (sub === undefined || sub === "");
  const whoId = sub?.startsWith("who-") ? sub.slice(4) : null;
  const tab = firstVisit ? "letter" : whoId ? "who" : sub === "register" || sub === "board" || sub === "letter" ? sub : "docket";

  // On a narrow screen the docket's own heading is left off: the strip above has the place and the hour.
  el.append(h(`div.g-head${tab === "docket" ? ".g-head-docket" : ""}`, h("h2", tab === "letter" ? "Personnel" : "Docket"), h("span.g-when", ctx.when())));
  if (!firstVisit) {
    const tabBtn = ([label, to]: [string, string | undefined]) => {
      const on = (to ?? "docket") === tab;
      return h(`button.g-tab${on ? ".on" : ""}`, { type: "button", onclick: () => ctx.go("goals", to) }, label);
    };
    // In a newcomer's first days (R6) the Register and the notice board are read, not acted on: one closed row holds them.
    const nc = (() => { try { return ctx.newcomer(); } catch { return false; } })();
    const papers = nc && tab !== "register" && tab !== "board";
    el.append(h(`div.g-tabs${tab === "docket" ? ".g-tabs-docket" : ""}`,
      TABS.filter(([, to]) => !papers || (to !== "register" && to !== "board")).map(tabBtn),
      papers ? h("details.g-papers", h("summary.g-tab", "Other papers"), h("span.g-papers-body", TABS.filter(([, to]) => to === "register" || to === "board").map(tabBtn))) : null));
  }

  if (whoId && tab === "who") el.append(drawResident(ctx, whoId));
  else if (tab === "letter") el.append(drawLetter(ctx, firstVisit));
  else if (tab === "register") el.append(drawRegister(ctx));
  else if (tab === "board") el.append(drawBoard(ctx));
  else drawDocket(el, ctx, s);
}

// ---------------------------------------------------------------------------------------------------------------

function drawDocket(el: HTMLElement, ctx: Ctx, s: ReturnType<typeof slice>): void {
  const st = ctx.state, p = st.player;
  inductionFromState(ctx);
  checkAmbition(ctx);
  // Marks: a line not on the docket at the last visit is marked for the whole of this visit.
  const abs = absShift(st);
  if (visit.abs !== abs) { visit = { abs, seen: s.seenAt >= 0 ? [...s.seen] : null }; }
  const ext = ((ctx as any).docket?.() ?? []) as DocketLine[];
  const by = assemble(ctx, ext, visit.seen);
  s.seen = keysOf(by); s.seenAt = abs;

  // Three sizes of thing. Large: tonight's two or three jobs. Middle: one-line rows (yours, the week, the ambition,
  // the Induction card, the report when it is quiet). Small: everything else, folded under the rows it belongs to.
  const last = s.reports[s.reports.length - 1];
  // The report leads only when it has news about you. Monday's, with the week in it, and one with a hooter come
  // straight after tonight's jobs. A dull shift's report is two lines at the foot.
  const lv = last ? reportView(st, last) : null;
  const lead = !!lv && (lv.touches.length > 0 || !!last?.passed?.length || !!last?.notes?.length);
  const after = !lead && !!lv && !lv.dull;
  // The person back after their lamp went out: who did what for them, with OBLIGED beside each line.
  watchLamp(ctx);
  notePress(ctx);
  const back = returnReport(ctx, (t) => names(ctx, t));
  if (back) el.append(back);
  // In weeks 7 and 8 the Audit's most urgent job comes before the sheet.
  const audit = auditOn(st) ? auditJob(by) : undefined;
  if (audit) {
    const parts = audit.text.split(/(?<=\.) /);
    el.append(h("div.g-jobs.g-audit-job", jobCard(ctx, { line: audit, head: parts[0]!.replace(/\.$/, ""), more: parts.slice(1).join(" "), kicker: "THE AUDIT", urgent: true }, true)));
  }
  // THE DAY SHEET: three boxes and three offers, one from each asker, never sorted by pay.
  el.append(daySheet(ctx, ext, (t) => names(ctx, t)));
  // Advice (the yard's note on a fight): on the advice paper, under the sheet, never folded away.
  for (const l of by.yours.filter((x) => x.advice)) el.append(adviceLine(ctx, l));
  const cards: TonightCard[] = audit ? [{ line: audit, head: "", more: "" }] : [];
  // Then the Shift Report, when it has news of you: YOURS, what was passed over, the rest.
  if (lead) el.append(drawReport(ctx, s.reports, true));

  // YOURS, the ambition, the Induction card: one line each, opening to the whole of it.
  const crates = Object.values(p.store).reduce((a, b) => a + b, 0);
  const held = st.lines.filter((l) => l.holder === p.crewId);
  const isAmb = (l: GLine) => l.src === "goals" && (l.text.startsWith("Ambition:") || /^Pick your (next )?ambition/.test(l.text));
  const yours = by.yours.filter((l) => !isAmb(l) && !l.advice);
  const mw = machineWords(ctx, "you", p.bot);
  // In the person's first days (R6) the docket shows what they can act on, the day sheet, the ambition and the Induction
  // card, and a slip waiting for them; everything else is behind one closed row each.
  const newcomer = (() => { try { return ctx.newcomer(); } catch { return false; } })();
  const rows = h("div.g-rows");
  const holding = newcomer ? h("div.g-rows") : rows;
  holding.append(fold("yours", [h("span.g-k", "YOURS"), h("span.g-row-sum",
    `${p.credits} cr, ${crates} ${crates === 1 ? "crate" : "crates"}, ${p.brass} brass, ${p.punchTape} punch tape. ${held.length ? `Your crew holds ${held.map((l) => l.id).join(", ")}.` : "Your crew holds no line."} `,
    h("span.g-wide", `${mw.text}.`)),
    yours.some((l) => l.mark) ? h("span.g-new", `${yours.filter((l) => l.mark).length} new`) : null],
    () => [...standing(ctx, s, ext, mw.text), ...yours.map((l) => drawLine(ctx, l))], yours.some((l) => l.mark)));
  const prog = ambProgress(st, s.amb);
  const offers = s.amb.offered.filter((id) => !s.amb.kept.includes(id)).length;
  rows.append(fold("amb", [h("span.g-k", "AMBITION"),
    prog ? h("span.g-row-sum", `${titleFor(st, prog.def)}. ${prog.done} of ${prog.total}. Next: ${prog.next}.`)
      : h("span.g-row-sum", offers ? `None taken for Era ${st.clock.era}. ${offers} on offer, ${newcomer ? "each paid when its last step is done" : `each paying ${AMB_PAY_TAPE} punch tape and an article`}.` : `Every ambition on offer this era is kept.`),
    !prog && offers ? h("span.g-new", "pick one") : null],
    () => [drawAmbition(ctx, s)]));
  const n = inductionDone(s);
  const nextRow = INDUCTION.find((r) => s.ind[r.id] === undefined);
  rows.append(fold("ind", [h("span.g-k", "INDUCTION"), h("span.g-pips", INDUCTION.map((r) => h(`i${s.ind[r.id] !== undefined ? ".on" : ""}`))),
    h("span.g-row-sum", s.inducted ? "Stamped INDUCTED. All eight rows signed off." : `${n} of ${INDUCTION.length}. ${nextRow ? `Next: ${nextRow.title.charAt(0).toLowerCase()}${nextRow.title.slice(1)}, ${rowPay(nextRow)}.` : ""}`)],
    () => [drawInduction(ctx, s)]));
  // Neighbours: slips, the crew's lamps, the peg board at the pit head, the carriage clock.
  const nm = (t: string) => names(ctx, t);
  // The carriage clock offered to a newcomer waits with the rest of the neighbours' paper: a slip to them is what they can act on.
  const N = nb(ctx), waiting = openTo(N, "you").length + (N.clock.offer?.to === "you" && !newcomer ? 1 : 0);
  // A newcomer sees the slips row only when one waits for them; the rest of the neighbours' paper is folded.
  const town = newcomer ? h("div.g-rows") : rows;
  (newcomer && waiting ? rows : town).append(fold("slips", [h("span.g-k", "SLIPS"), h("span.g-row-sum", slipsSummary(ctx)), waiting ? h("span.g-new", `${waiting} for you`) : null], () => slipsBody(ctx, nm), waiting > 0));
  const lamps = crewLamps(ctx);
  town.append(fold("crew", [h("span.g-k", "YOUR CREW"), h("span.g-row-sum", lamps.summary)],
    () => lamps.rows.length ? lamps.rows.map((r) => h("div.g-stand", nameBtn(ctx, r.id, r.name), `: ${r.text}.`)) : [h("div.g-empty", "Nobody else lives in your street.")]));
  town.append(fold("pegs", [h("span.g-k", "PEG BOARD"), h("span.g-row-sum", pegSummary(ctx))], () => [pegBoardEl(ctx, nm)]));
  town.append(fold("clock", [h("span.g-k", "THE CLOCK"), h("span.g-row-sum", clockSummary(ctx))], () => [clockEl(ctx, nm)]));
  el.append(rows);

  if (after) el.append(drawReport(ctx, s.reports, false));

  // THIS WEEK: the dated things, in time order. Once the Audit is posted, the count to the gates leads.
  const strip = weekStrip(ctx);
  const week = strip.length ? h("section.g-week", h("div.g-k", "THIS WEEK"),
    h("div.g-chips", strip.map((d) => h(`button.g-chip${d.gates ? ".gates" : ""}${d.yours ? ".yours" : ""}`, { type: "button", disabled: !d.go, onclick: () => d.go && ctx.go(d.go.place, d.go.sub) },
      h("b", d.when), h("span", names(ctx, d.what)))))) : null;
  if (week && !newcomer) el.append(week);

  // Everything else that could be done, in its three bands, folded.
  const shown = new Set(cards.map((c) => c.line));
  const more = { tonight: by.tonight.filter((l) => !shown.has(l)), week: by.week.filter((l) => !shown.has(l)), era: by.era.filter((l) => !isAmb(l) && !shown.has(l)) };
  const fresh = [...more.tonight, ...more.week, ...more.era].filter((l) => l.mark).length;
  const moreEl = h("div.g-rows", fold("more", [h("span.g-k", "MORE"), h("span.g-row-sum", `More you could do: ${more.tonight.length} this shift, ${more.week.length} this week, ${more.era.length} this era.`), fresh && visit.seen ? h("span.g-new", `${fresh} new`) : null],
    () => {
      const bands = h("div.g-bands");
      const band = (label: string, intro: string | null, lines: GLine[]) => bands.append(h("div.g-band", h("div.g-band-label", label),
        h("div.g-band-body", intro ? h("div.g-band-intro", intro) : null, lines.length ? lines.map((l) => drawLine(ctx, l)) : h("div.g-empty", "Nothing more."))));
      band("THIS SHIFT", "Best pay for the charge first.", more.tonight);
      band("THIS WEEK", null, more.week);
      band("THIS ERA", null, more.era);
      return [bands];
    }));
  if (newcomer) {
    // One closed row each, titled in a plain phrase; nothing inside is met until it is opened.
    el.append(h("div.g-newfolds",
      kitFold("Yours in hand", holding, { class: "g-nf" }),
      kitFold("Your neighbours", town, { class: "g-nf" }),
      week ? kitFold("The week ahead", week, { class: "g-nf" }) : null,
      kitFold("More you could do", moreEl, { class: "g-nf" })));
  } else el.append(moreEl);

  // Before the first whistle a newcomer has no report to read, and the letter is one tab away.
  if (!lead && !after && !(newcomer && !s.reports.length)) el.append(drawReport(ctx, s.reports, false));
  if (!newcomer) el.append(h("div.g-foot", button("Read the letter of engagement again", () => ctx.go("goals", "letter"))));
}

/** Go to a sheet of the docket and read it from its head (the shell goes to the top only when the place changes). */
function turnTo(ctx: Ctx, sub?: string): void {
  ctx.go("goals", sub);
  if (typeof window !== "undefined") window.scrollTo(0, 0);
}

/** Which folds are open, kept across redraws. */
const open: Record<string, boolean> = {};
function fold(id: string, summary: (Node | null)[], body: () => Node[], openFirst = false): HTMLElement {
  const isOpen = open[id] ?? openFirst;
  const d = h(`details.g-fold.g-fold-${id}`, h("summary", summary, h("span.g-fold-cue", isOpen ? "close" : "open")), isOpen ? h("div.g-fold-body", body()) : null) as HTMLDetailsElement;
  d.open = isOpen;
  d.addEventListener("toggle", () => {
    if (d.open === (open[id] ?? openFirst)) return;
    open[id] = d.open;
    const old = d.querySelector(".g-fold-body");
    if (d.open && !old) d.append(h("div.g-fold-body", body()));
    const cue = d.querySelector(".g-fold-cue"); if (cue) cue.textContent = d.open ? "close" : "open";
  });
  return d;
}

/** Which of tonight's cards are opened out on a narrow screen (on a wide one they are always whole). */
const jobOpen: Record<string, boolean> = {};
function jobCard(ctx: Ctx, c: TonightCard, first: boolean): HTMLElement {
  const l = c.line, go = l.go!;
  const place = placeName(go.place);
  const dest = go.sub === "bench" || go.sub?.startsWith("unit:") ? "the bench" : go.place === "knockon" && go.sub === "audit" ? "the Audit" : place;
  const id = `${go.place}/${go.sub ?? ""}/${c.head}`;
  const extra = !!c.more || !!c.induction;
  const goBtn = button(go.place === "lines" && go.sub === "note" ? goLabel(go) : `Go to ${dest}`, () => ctx.go(go.place, go.sub), { tone: first ? "go" : "plain" });
  goBtn.classList.add("g-job-go");
  const card = h(`div.g-job${first ? ".first" : ""}${c.urgent ? ".urgent" : ""}${jobOpen[id] ? ".open" : ""}`,
    h("div.g-job-place", h("span", c.kicker ?? place.replace(/^the /, "").toUpperCase()),
      l.charge !== undefined ? h("span.g-job-charge", l.charge === 0 ? "no charge" : `${l.about ? "about " : ""}${l.charge} charge`) : null),
    h("div.g-job-head", names(ctx, c.head)),
    c.more ? h("div.g-job-more", names(ctx, c.more)) : null,
    l.pay ? h("div.g-job-pay", h("span", "pays "), l.pay) : null,
    c.induction ? h("div.g-job-ind", `Induction: ${c.induction.pay} cr more, once, for the first.`) : null,
    h("div.g-job-foot", goBtn,
      extra ? h("button.g-job-toggle", { type: "button", "aria-expanded": jobOpen[id] ? "true" : "false", onclick: () => { jobOpen[id] = !jobOpen[id]; card.classList.toggle("open", jobOpen[id]); (card.querySelector(".g-job-toggle") as HTMLElement).textContent = jobOpen[id] ? "less" : "more"; } }, jobOpen[id] ? "less" : "more") : null));
  return card;
}

/** A line of print with every neighbour's name in it made something to press: it opens their card. */
function names(ctx: Ctx, text: string): (Node | string)[] {
  const list = neighbours(ctx.state);
  if (!list.length) return [text];
  const re = new RegExp(`(?<![A-Za-z0-9])(${list.map((r) => r.name).join("|")})(?![A-Za-z0-9])`, "g");
  const out: (Node | string)[] = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    const r = list.find((x) => x.name === m[1])!;
    if (m.index! > at) out.push(text.slice(at, m.index));
    out.push(nameBtn(ctx, r.id, r.name));
    at = m.index! + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
function nameBtn(ctx: Ctx, id: string, name: string): HTMLElement {
  return h("button.g-name", { type: "button", title: `Open ${name}'s card`, onclick: (e: Event) => { e.stopPropagation(); turnTo(ctx, `who-${id}`); } }, name);
}

// ---------------------------------------------------------------------------------------------------------------
// The resident card

function drawResident(ctx: Ctx, id: string): HTMLElement {
  const st = ctx.state;
  const c = residentCard(ctx, id);
  if (!c) return h("div", note("Personnel has no card under that name."), button("Back to the docket", () => ctx.go("goals")));
  const sec = (label: string, lines: (Node | string)[][], empty: string) => h("div.g-who-sec", h("div.g-k", label), lines.length ? lines.map((l) => h("div.g-who-line", l)) : h("div.g-who-line.g-dim", empty));
  const era: (Node | string)[][] = [
    ...c.era.map((t) => [t]),
    ...(c.entries.length ? [[h("span.g-who-when", "Register"), `${c.entries.join("; ")}${c.moreEntries ? `; and ${c.moreEntries} more` : ""}.`]] : []),
  ];
  // BETWEEN YOU leads: what stands between the reader and them, which no other reader sees.
  const between = h("div.g-who-sec.g-who-first",
    h("div.g-who-sec-head", h("span.g-k", "BETWEEN YOU"), h("span.g-dim", "seen by the two of you. The Audit does not clear it.")),
    // How they answer you, in words, and the latest deeds between you that put it there.
    h("div.g-who-answers", h("div.g-who-answers-line", ...names(ctx, c.answers)),
      c.answersWhy.length ? c.answersWhy.map((t) => h("div.g-who-answers-why", ...names(ctx, t))) : h("div.g-who-answers-why", "Nothing has passed between you yet.")),
    h("div.g-who-between", c.betweenRows.map((x) => [h("span.g-k", x.k), h("span", ...names(ctx, x.t))])));
  return h("div.g-who-wrap",
    h("section.g-who",
      h("div.g-who-co", `PERSONNEL | RESIDENT'S CARD | ${st.town.name.toUpperCase()}`),
      h("div.g-who-head", h("div.g-who-name", c.r.name), h("span.g-who-lamp", c.lamp), c.commended ? h("span.g-stamp.g-stamp-commended", { title: "Entered by you this era" }, c.commended > 1 ? `COMMENDED x${c.commended}` : "COMMENDED") : null,
        c.mate ? h("span.g-who-mate", "YOUR CREW") : null),
      between,
      h("div.g-who-facts",
        h("div", h("span.g-k", "MACHINE"), c.machine),
        // The mark a neighbour's machine carries when it was refitted at the bench since it last fought in public.
        c.refit ? h("div.g-who-refit", h("span.g-k.g-refit", "REFITTED"), h("span", h("b", "Since it last fought. "), ...names(ctx, c.refit))) : null,
        c.known ? h("div", h("span.g-k", "KNOWN FOR"), c.known) : null,
        h("div", h("span.g-k", "CREW"), `${c.crew}, ${c.r.street}`),
        h("div", h("span.g-k", "TRADE"), c.trade),
        h("div", h("span.g-k", "MANNER"), c.manner),
        h("div", h("span.g-k", "ON THE DOOR"), c.plate ?? "Nothing fixed."),
        h("div", h("span.g-k", "PINNED"), c.pin ? names(ctx, c.pin) : "Nothing pinned.")),
      c.standing.length ? sec("AMONG YOUR NEIGHBOURS", c.standing.map((t) => [...names(ctx, t)]), "") : null,
      sec("FIGHTS AND BETS", c.fights.map((t) => [...names(ctx, t)]), "No fight of theirs in the form book and no bet at the Tote this era."),
      sec(`THIS ERA`, era, "Nothing counted under this name yet."),
      c.deeds.length ? sec("LATELY", c.deeds.map((d) => [h("span.g-who-when", d.when), ...names(ctx, d.t)]), "") : null,
      c.past.length ? sec("BEFORE", c.past.map((t) => [t]), "") : null,
      sec("HOLDS", c.holds.map((t) => [t]), ""),
      sendFromCard(ctx, id),
      h("div.g-who-foot", "OBLIGED goes on a deed done for you or your crew, one from the crew; COMMENDED, three a week, on any deed in the log. A stamp buys nothing.")),
    h("div.row", button("Back to the docket", () => turnTo(ctx), { tone: "go" }), button("Notice board", () => turnTo(ctx, "board"))));
}

function standing(ctx: Ctx, s: ReturnType<typeof slice>, ext: DocketLine[], machine: string): Node[] {
  const st = ctx.state, p = st.player;
  const crates = Object.values(p.store).reduce((a, b) => a + b, 0);
  const held = st.lines.filter((l) => l.holder === p.crewId);
  const out: Node[] = [];
  out.push(h("div.g-stand", h("span.g-k", "HOLDING"), `${p.credits} cr, ${crates} ${crates === 1 ? "crate" : "crates"}, ${p.brass} brass, ${p.punchTape} punch tape, ${p.articles.length} article${p.articles.length === 1 ? "" : "s"} on the mantelpiece.`));
  out.push(h("div.g-stand", h("span.g-k", "MACHINE"), `${machine}. `, h("button.g-name", { type: "button", onclick: () => ctx.go("lines", "bench") }, "The bench")));
  out.push(h("div.g-stand", h("span.g-k", "LINES"), held.length
    ? `Your crew holds ${held.map((l) => `${l.id} (${l.good}${l.heldSince !== undefined ? `, since ${shortWhen(l.heldSince)}` : ""})`).join(", ")}.`
    : "Your crew holds no line. Every line is still with the Company or another crew."));
  // Fights on the calendar with your crew's machines in them. A hearing the yard lists below is not said twice.
  const fights = pending(ctx, ext);
  if (fights.length) out.push(h("div.g-stand", h("span.g-k", "FIGHTS DUE"), names(ctx, `${fights.slice(0, 3).join("; ")}${fights.length > 3 ? `; and ${fights.length - 3} more` : ""}. `), fights.length === 1 ? "It is fought at its whistle without you; the Tote takes stakes on it." : "They are fought at their whistle without you; the Tote takes stakes on them."));
  out.push(plateEl(ctx));
  const recent = s.cameIn.filter((c) => c.era === st.clock.era && st.clock.shift - c.shift <= 21).slice(-3).reverse();
  if (recent.length) out.push(h("div.g-stand.g-came", h("span.g-k", "CAME IN"), h("span", recent.map((c, i) => [i ? h("br") : null, h(`span.g-stamp.g-stamp-${c.stamp.toLowerCase()}`, c.stamp), " ", names(ctx, c.who), ` stamped "${toYou(st, c.text)}" (${shortWhen(c.shift)})`]))));
  return out;
}

function chargeText(l: GLine): string {
  if (l.charge === undefined) return "charge as posted at the place";
  if (l.charge === 0) return "no charge";
  return `${l.about ? "about " : ""}${l.charge} charge`;
}
/** The press on a docket line: where it goes, in a few words. */
function goLabel(go: NonNullable<GLine["go"]>): string {
  if (go.place === "lines" && go.sub === "note") return "Take it to the bench";
  if (go.place === "goals" && go.sub === "letter") return "Open the letter";
  return `Go to ${go.sub === "bench" || go.sub?.startsWith("unit:") ? "the bench" : placeName(go.place)}`;
}
/** A line of advice, on the advice paper: the yard's note on a fight, with the press that takes it to the bench. */
function adviceLine(ctx: Ctx, l: GLine): HTMLElement {
  const [head, ...rest] = l.text.split(/(?<=\)\.) /);
  return h("div.g-advice",
    h("div.g-advice-t", h("span.g-advice-h", "THE YARD'S NOTE"), h("b", names(ctx, head ?? "")), rest.length ? h("div", names(ctx, rest.join(" "))) : null,
      // Advice pays nothing: its last line says what the press does, under no "Pays:" label.
      l.pay ? h("div.g-advice-pay", l.pay) : null),
    l.go ? button(goLabel(l.go), () => ctx.go(l.go!.place, l.go!.sub), { tone: "go" }) : null);
}
function drawLine(ctx: Ctx, l: GLine): HTMLElement {
  const short = l.charge !== undefined && l.charge > ctx.state.player.charge;
  const meta = [l.pay ? `Pays: ${l.pay}` : null, l.span === "tonight" || l.charge !== undefined ? chargeText(l) : null].filter(Boolean).join(" | ");
  const go = l.go;
  return h(`div.g-line${l.mark ? ".marked" : ""}`,
    h("span.g-mark", l.mark ? ">" : ""),
    h("div.g-line-t", h("div", names(ctx, l.text)), meta ? h("div.g-meta", meta, short ? h("span.g-short", " | short of charge") : null) : null),
    go && !(go.place === "goals" && !go.sub) ? button(goLabel(go), () => ctx.go(go.place, go.sub)) : null);
}

// ---------------------------------------------------------------------------------------------------------------
// The Shift Report

function drawReport(ctx: Ctx, reports: Report[], lead: boolean): HTMLElement {
  const st = ctx.state;
  if (!reports.length) {
    return h("section.g-report.g-quiet", h("div.g-report-head", h("b", "SHIFT REPORT"), h("span.g-report-sum", "No report yet. No whistle has sounded since you were engaged.")));
  }
  // A new report since the screen last looked: back to the newest (R7: after EARLIER and a whistle, the visit opened two whistles old).
  const rep = viewReport(reports, reportNav)!;
  reportBack = reportNav.back;
  const when = rep.era === st.clock.era ? weekWhen(rep.shift) : `Era ${rep.era}, ${weekWhen(rep.shift)}`;
  const v = reportView(st, rep);
  const posted = `${rep.items.length} ${rep.items.length === 1 ? "line" : "lines"} posted`;
  const head = h("div.g-report-head",
    h("b", `SHIFT REPORT | ${when}`),
    h("span.g-report-sum", `${rep.yours ? `your posting${rep.passed?.length ? `, ${rep.passed.length} passed over` : ""}, ` : ""}${v.touches.length ? `${v.touches.length} about you` : "nothing else about you"}, ${v.hooters.length ? `${v.hooters.length} on the hooter, ` : ""}${posted}`),
    h("span.g-report-nav.g-nav-small",
      h("button.g-nav-btn", { type: "button", title: "The report before", disabled: reportBack >= reports.length - 1, onclick: () => { reportNav.back++; ctx.redraw(); } }, "Earlier"),
      h("button.g-nav-btn", { type: "button", title: "The report after", disabled: reportBack === 0, onclick: () => { reportNav.back--; ctx.redraw(); } }, "Later"),
    ));
  // What changed in your own holding. Charge arrives at every whistle and is said only when the bank was full and it spilled.
  const delta: string[] = [];
  const d = (label: string, a: number, b: number, unit = "") => { if (a !== b) delta.push(`${label} ${a}${unit} to ${b}${unit}`); };
  d("credits", rep.prev.credits, rep.now.credits, " cr"); d("crates", rep.prev.crates, rep.now.crates); d("brass", rep.prev.brass, rep.now.brass); d("punch tape", rep.prev.tape, rep.now.tape);
  const p = st.player;
  const spilled = false; // The spill warning went with the posting (visit.md): charge is spent in person.
  if (v.dull) return dullReport(ctx, rep, v, when, delta, spilled ? p.chargePerShift : 0, reports.length, lead);
  const body = h("div.g-report-body");
  // What the posting did leads; then one plain line on each offer passed over, without comment.
  // Then what a slip did, that one lapsed or was declined, a pinned want met: each in its own words, under YOURS.
  if (rep.yours || rep.notes?.length) body.append(h("div.g-group.g-group-yours", h("div.g-pair", h("span.g-pair-k", "YOURS"),
    h("div", rep.yours ? h("div.g-row-t", rep.yours) : null, (rep.notes ?? []).map((t) => h("div.g-row-t", names(ctx, t)))))));
  if (rep.passed?.length) body.append(h("div.g-group.g-group-passed", h("div.g-pair", h("span.g-pair-k", "PASSED"), h("div", rep.passed.map((t) => h("div.g-row-t", names(ctx, t)))))));
  if (delta.length) body.append(h("div.g-delta", `Since the whistle before: ${delta.join(", ")}.`));
  if (spilled) body.append(h("div.g-delta.g-spill", `The bank was full at the whistle: ${p.chargePerShift} charge spilled.`));
  if (rep.week?.length) body.append(h("div.g-group.g-group-week",
    h("div.g-group-head", "THE WEEK IN THE TOWN"), rep.week.map((w) => h("div.g-row", h("div.g-row-t", names(ctx, w.t))))));
  if (v.touches.length) body.append(h("div.g-group.g-group-yours",
    h("div.g-group-head", "ABOUT YOU"), v.touches.map((it) => reportRow(ctx, it))));
  // In a newcomer's first days (R6) the report is what happened to them and the hooter, without stamps; the neighbours,
  // the town and the rest of the shift are one closed row, stamps and all.
  const nc = (() => { try { return ctx.newcomer(); } catch { return false; } })();
  // A hooter is read out by its head. The whole of it is on the notice board and on the hooter line above.
  if (v.hooters.length) body.append(h("div.g-group.g-group-hooter",
    h("div.g-group-head", GROUP_HEAD.hooter), v.hooters.map((it) => nc ? h("div.g-row", h("div.g-row-t", names(ctx, brief(it.t)))) : reportRow(ctx, { ...it, t: brief(it.t) }, true))));
  const people = () => v.people.length ? [h("div.g-group.g-group-people", h("div.g-group-head", "NEIGHBOURS"), v.people.map((pn) => personRow(ctx, pn)))] : [];
  const town = () => v.town ? [h("div.g-group.g-group-town", h("div.g-group-head", "THE TOWN"), reportRow(ctx, v.town))] : [];
  if (!nc) body.append(...people(), ...town());
  if (!rep.items.length) body.append(note("Nothing was posted."));
  const restN = v.rest.length + (nc ? v.people.reduce((n, pn) => n + pn.items.length, 0) + (v.town ? 1 : 0) : 0);
  if (restN) body.append(fold(`rest${reportBack}`, [h("span.g-row-sum", nc ? `Your neighbours and the town: ${restN} ${restN === 1 ? "line" : "lines"}.` : `The rest of the shift: ${restN} ${restN === 1 ? "line" : "lines"}.`)],
    () => [...(nc ? [...people(), ...town()] : []), ...restGroups(ctx, v.rest)]));
  return h(`section.g-report${lead ? ".g-lead" : ""}`, head, body);
}
const cap1 = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);
function personRow(ctx: Ctx, pn: PersonNews, stamps = true): HTMLElement {
  return h("div.g-row", h("div.g-row-t", nameBtn(ctx, pn.who, pn.name), h("span.g-cause", ` ${pn.crew}${pn.mate ? ", your crew" : ""}: `),
    names(ctx, pn.deeds.join("; ")), pn.more ? `; and ${pn.more} more` : "", "."), stamps ? stampsFor(ctx, pn.items[0]!) : null);
}
function restGroups(ctx: Ctx, rest: ReportItem[]): Node[] {
  const out: Node[] = [];
  for (const g of ["town", "company"] as Group[]) {
    const items = rest.filter((i) => (g === "town" ? i.g !== "company" : i.g === "company"));
    if (items.length) out.push(h(`div.g-group.g-group-${g}`, h("div.g-group-head", GROUP_HEAD[g]), items.map((it) => reportRow(ctx, it))));
  }
  return out;
}

/** Which dull reports are opened out, by era and shift. */
const dullOpen: Record<string, boolean> = {};
/**
 * A whistle with nothing in it for you and nothing on the hooter is two lines: the first says so, with anything that
 * changed in your holding; the second is the one thing of most note in the town, and how many more were posted.
 * Pressing "more" lays the whole shift out under it, with the stamps.
 */
function dullReport(ctx: Ctx, rep: Report, v: ReturnType<typeof reportView>, when: string, delta: string[], spilled: number, count: number, lead: boolean): HTMLElement {
  const key = `${rep.era}.${rep.shift}`, isOpen = !!dullOpen[key];
  const yours = [delta.length ? `${cap1(delta.join(", "))}.` : "", spilled ? `${spilled} charge spilled.` : ""].filter(Boolean).join(" ");
  const nav = h("span.g-report-nav.g-nav-small",
    h("button.g-nav-btn", { type: "button", title: "The report before", disabled: reportBack >= count - 1, onclick: () => { reportNav.back++; ctx.redraw(); } }, "Earlier"),
    h("button.g-nav-btn", { type: "button", title: "The report after", disabled: reportBack === 0, onclick: () => { reportNav.back--; ctx.redraw(); } }, "Later"));
  // On a telephone the first line is the hour and the word, and the Earlier and Later buttons wait until it is opened.
  const first = h("div.g-dull-1", h("b", h("span.g-wide", `SHIFT REPORT | ${when}`), h("span.g-narrow", `REPORT ${rep.era === ctx.state.clock.era ? shortWhen(rep.shift) : when}`)),
    h("span.g-report-sum", h("span.g-wide", " Quiet. Nothing about you, nothing on the hooter."), h("span.g-narrow", " Quiet."), yours ? ` ${yours}` : ""), nav);
  const best: PersonNews | ReportItem | null = v.people[0] ?? v.town ?? null;
  const others = rep.items.length - (v.people[0] ? v.people[0].items.length : v.town ? 1 : 0);
  const toggle = others > 0 || best ? h("button.g-dull-more", { type: "button", "aria-expanded": isOpen ? "true" : "false", onclick: () => { dullOpen[key] = !isOpen; ctx.redraw(); } },
    isOpen ? "less" : others > 0 ? `${others} more` : "stamp") : null;
  const line = isOpen ? h("span.g-dull-t", `The whole shift, ${rep.items.length} ${rep.items.length === 1 ? "line" : "lines"} as posted.`) : !best ? h("span.g-dull-t", rep.items.length ? `${rep.items.length} ${rep.items.length === 1 ? "line" : "lines"} posted, none of much note.` : "Nothing was posted.")
    : "who" in best && "deeds" in best ? h("span.g-dull-t", nameBtn(ctx, best.who, best.name), ` ${best.deeds.join("; ")}${best.more ? `; and ${best.more} more` : ""}.`)
      : h("span.g-dull-t", ...names(ctx, (best as ReportItem).t));
  const second = h("div.g-dull-2", line, toggle);
  const body = isOpen ? h("div.g-report-body",
    v.people[0] ? h("div.g-group.g-group-people", h("div.g-group-head", "NEIGHBOURS"), personRow(ctx, v.people[0])) : null,
    v.town ? h("div.g-group.g-group-town", h("div.g-group-head", "THE TOWN"), reportRow(ctx, v.town)) : null,
    ...restGroups(ctx, v.rest)) : null;
  return h(`section.g-report.g-dull${lead ? ".g-lead" : ""}${isOpen ? ".open" : ""}`, first, second, body);
}

function reportRow(ctx: Ctx, it: { t: string; c: string; key: string; who?: string; g?: Group }, plain = false): HTMLElement {
  // Under YOURS a notice of your own deed is read back to you ("You filed a claim"), and its cause, which is you, is
  // left off. Everywhere else the notice stands as it was posted, with your signed name in it.
  const st = ctx.state, yours = it.g === "yours";
  const cause = plain || (yours && isYou(st, it.c)) || it.t.startsWith(`${it.c} `) || it.t.includes(it.c) ? null : h("span.g-cause", " (", names(ctx, shownWho(st, it.c)), ")");
  return h("div.g-row", h("div.g-row-t", yours ? toYou(st, it.t) : names(ctx, it.t.replace(/(^|[.:] )you /g, "$1You ")), cause), stampsFor(ctx, it));
}
/** OBLIGED where the deed was done for you or your crew (shown stamped, with who put it, once one of the crew has); COMMENDED while you have one left this week. */
function stampsFor(ctx: Ctx, it: { key: string; who?: string; p?: string; t?: string }): HTMLElement | null {
  if (!it.who) return null;
  const btns = STAMPS.map((sp: Stamp) => stampBtn(ctx, it, sp)).filter((x): x is HTMLElement => !!x);
  return btns.length ? h("div.g-stamps", btns) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// The ambition and the Induction card

function drawAmbition(ctx: Ctx, s: ReturnType<typeof slice>): HTMLElement {
  const st = ctx.state, a = s.amb;
  const card = h("section.g-card", h("div.g-card-head", h("b", `AMBITION | ERA ${st.clock.era}`)));
  const body = h("div.g-card-body");
  card.append(body);
  const prog = ambProgress(st, a);
  if (prog) {
    const d = prog.def;
    body.append(h("div.g-amb-title", titleFor(st, d)), note(d.about));
    body.append(h("ol.g-steps", prog.steps.map((label, i) => h(`li${i < prog.done ? ".done" : i === prog.done ? ".next" : ""}`,
      h("span.g-box", i < prog.done ? "x" : ""), label, i === prog.done ? h("span.g-next", "  next") : null))));
    body.append(bar(prog.done, prog.total, `${prog.done}/${prog.total} steps`), h("div.g-meta", prog.count));
    body.append(h("div.g-meta", `Pays ${ambPay(st, d)}. Takes ${d.days}.`));
    body.append(h("div.row",
      button(`Go to ${placeName(d.go.place)}`, () => ctx.go(d.go.place, d.go.sub), { tone: "go" }),
      confirmGiveUp
        ? [h("span.g-meta", "Giving it up loses its steps. Nothing already paid is taken back."), button("Give it up", () => { giveUpAmbition(ctx); confirmGiveUp = false; ctx.redraw(); }, { tone: "warn" }), button("Keep it", () => { confirmGiveUp = false; ctx.redraw(); })]
        : button("Give it up", () => { confirmGiveUp = true; ctx.redraw(); }, { tone: "warn" })));
  } else {
    const left = a.offered.filter((id) => !a.kept.includes(id));
    if (left.length) {
      body.append(note(`${a.kept.length ? "Pick the next." : "Pick one for the era."} It is measured against you and nobody else. Each pays ${AMB_PAY_TAPE} punch tape, a named article for your mantelpiece and a line in the Register.`));
      for (const id of left) {
        const d = ambDef(id)!;
        body.append(h("div.g-offer",
          h("div", h("b", titleFor(st, d)), h("div.g-meta", `${d.about} ${stepsFor(st, d).length} steps, ${d.days}.`)),
          button("Take this one", () => { if (pickAmbition(ctx, id)) { toast(`Ambition taken: ${titleFor(st, d)}.`); ctx.redraw(); } })));
      }
    } else body.append(note(`Every ambition on offer this era is kept. The next list comes with Era ${st.clock.era + 1}.`));
  }
  if (a.kept.length) body.append(h("div.g-kept", h("span.g-k", "KEPT THIS ERA"), a.kept.map((id) => ambDef(id) ? titleFor(st, ambDef(id)!) : id).join("; ")));
  return card;
}

function drawInduction(ctx: Ctx, s: ReturnType<typeof slice>): HTMLElement {
  const n = inductionDone(s);
  const card = h("section.g-card.g-ind", h("div.g-card-head", h("b", `INDUCTION | ${n} of ${INDUCTION.length}`), s.inducted ? h("span.g-big-stamp", "INDUCTED") : null));
  const body = h("div.g-card-body", note("First jobs, one or two in each place. Each pays its sum once, when it is done."));
  for (const r of INDUCTION) {
    const at = s.ind[r.id];
    body.append(h(`div.g-ind-row${at !== undefined ? ".done" : ""}`,
      h("span.g-box", at !== undefined ? "x" : ""),
      h("div.g-ind-t", h("b", r.title), h("div.g-meta", r.about)),
      h("div.g-ind-pay", at !== undefined ? rowPaid(r, s) : rowPay(r), at !== undefined ? h("div.g-meta", whenAbs(ctx, at)) : null),
      at === undefined ? button(`Go to ${placeName(r.place)}`, () => ctx.go(r.place, r.sub), { title: `Go to ${placeName(r.place)}` }) : h("span"),
    ));
  }
  card.append(body);
  return card;
}
function whenAbs(ctx: Ctx, abs: number): string {
  const per = 168, era = Math.floor(abs / per) + 1, shift = abs % per;
  return era === ctx.state.clock.era ? shortWhen(shift) + `, week ${Math.floor(shift / 21) + 1}` : `Era ${era}`;
}

// ---------------------------------------------------------------------------------------------------------------
// The Register and the notice board

function drawRegister(ctx: Ctx): HTMLElement {
  const st = ctx.state;
  const wrap = h("div.g-register");
  wrap.append(note("The town's book of firsts and records, kept in the square. A first is entered once an era, with second and third in smaller type. Your entries and your crew's are marked."));
  const pages = registerByEra(st);
  if (!pages.some((pg) => pg.era === st.clock.era)) wrap.append(h("section.g-reg-era", h("div.g-card-head", h("b", `ERA ${st.clock.era}`)), h("div.g-card-body", note("The page for this era is blank. Every line of it is open."))));
  // Your entries carry your signed name with "(you)" after it; an unsigned hand is plain "you", which needs no mark.
  const mark = (who: string) => { const w = whose(st, who); return w === "you" ? (isSigned(st) ? h("span.g-who-you", " (you)") : null) : w === "crew" ? h("span.g-who-crew", " (your crew)") : null; };
  // In a joint entry ("sol made the number; mara was first") the mark goes straight after your name, not at the end.
  const named = (who: string) => {
    const shown = shownWho(st, who), n = st.player.name;
    const at = isSigned(st) && shown !== n ? shown.search(new RegExp(`(?<![a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "i")) : -1;
    return at < 0 ? [h("span.g-reg-who", names(ctx, shown)), mark(who)] : [h("span.g-reg-who", shown.slice(0, at + n.length)), h("span.g-who-you", " (you)"), shown.slice(at + n.length)];
  };
  for (const pg of pages) {
    const sec = h("section.g-reg-era", h("div.g-card-head", h("b", `ERA ${pg.era}`)));
    const body = h("div.g-card-body");
    if (pg.firsts.length) {
      body.append(h("table.tbl.g-reg-tbl", h("thead", h("tr", h("th", "First"), h("th", "1st"), h("th", "2nd"), h("th", "3rd"))),
        h("tbody", pg.firsts.map((f) => h("tr", h("td", f.what), [0, 1, 2].map((i) => {
          const e = f.entries[i];
          if (!e) return h("td.g-open", "open");
          return h(`td.g-rank${i + 1}${whose(st, e.who) ? ".g-mine" : ""}`, named(e.who), h("div.g-meta", e.era === st.clock.era ? weekWhen(e.shift) : `Week ${Math.floor(e.shift / 21) + 1}`));
        }))))));
    }
    if (pg.records.length) {
      body.append(h("div.g-k", "RECORDS"), ...pg.records.map((r) => h(`div.g-rec${whose(st, r.who) ? ".g-mine" : ""}`, `${r.what}: `, named(r.who), h("span.g-meta", `  ${weekWhen(r.shift)}`))));
    }
    sec.append(body);
    wrap.append(sec);
  }
  const all = allTime(st);
  if (all.length) {
    wrap.append(h("section.g-reg-era", h("div.g-card-head", h("b", "ALL TIME"), h("span.g-meta", "  The Audit leaves this page alone.")),
      h("div.g-card-body", all.map((e) => h(`div.g-rec${whose(st, e.who) ? ".g-mine" : ""}`, `${e.what}: `, named(e.who), h("span.g-meta", `  Era ${e.era}`))))));
  }
  return wrap;
}

function drawBoard(ctx: Ctx): HTMLElement {
  const st = ctx.state;
  const list = board(st);
  const wrap = h("section.g-report", h("div.g-report-head", h("b", `NOTICE BOARD | ${st.town.name}`), h("span.g-report-sum", "Board notices and hooters from the last week")));
  const body = h("div.g-report-body");
  if (!list.length) body.append(note("Nothing pinned up this week."));
  for (const d of list) {
    body.append(h(`div.g-row${d.n.kind === "hooter" ? ".g-hoot" : ""}`,
      h("div.g-row-t", h("span.g-meta", `${d.era === st.clock.era ? shortWhen(d.n.shift) : `Era ${d.era}`}  `), names(ctx, d.n.text), h("span.g-cause", " (", names(ctx, shownWho(st, d.c)), ")")),
      stampsFor(ctx, d)));
  }
  wrap.append(body);
  return wrap;
}

// ---------------------------------------------------------------------------------------------------------------
// The letter of engagement

function drawLetter(ctx: Ctx, firstVisit: boolean): HTMLElement {
  const st = ctx.state;
  const sheets = letter(st);
  sheet = Math.max(0, Math.min(sheet, sheets.length - 1));
  const sh = sheets[sheet]!;
  const signed = isSigned(st), last = sheets.length - 1;
  const putAway = () => {
    if (st.tutorial.step === 0) st.tutorial.step = 1;
    sheet = 0;
    ctx.save();
    turnTo(ctx);
  };
  // The button that puts an unsigned letter away signs it with what is on the dotted line.
  const signAndPutAway = () => {
    const fault = signLetter(ctx, signDraft ?? suggestedName(st));
    if (fault) { signFault = fault; ctx.redraw(); return; }
    signFault = ""; signDraft = null;
    toast(`Signed: ${st.player.name}.`, "good");
    putAway();
  };
  // The dotted line. Unsigned: a box with a name pencilled in, to keep or write over. Signed: the name, for good.
  let line: HTMLElement | null = null;
  if (sh.sign && signed) {
    line = h("div.g-sign", h("span.g-sign-k", "Signed"), h("span.g-sign-name", st.player.name), h("span.g-sign-note", `${st.residents.find((r) => r.id === "you")?.street ?? ""}, ${st.town.name}`));
  } else if (sh.sign) {
    const box: HTMLInputElement = h("input.g-sign-in", {
      type: "text", value: signDraft ?? suggestedName(st), maxLength: SIGN_MAX, size: SIGN_MAX + 1, spellcheck: false,
      autocomplete: "off", autocapitalize: "off", "aria-label": "Sign here: your name, up to twelve letters",
      oninput: () => { const v = cleanName(box.value); if (v !== box.value) box.value = v; signDraft = v; const f = nameFault(st, v); faultEl.textContent = f ?? ""; },
      onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); signAndPutAway(); } },
    }) as HTMLInputElement;
    const faultEl = h("div.g-sign-fault", { role: "alert" }, signFault);
    line = h("div.g-sign", h("label.g-sign-k", { htmlFor: "g-sign-in" }, "Sign here"), box, h("span.g-sign-note", `up to ${SIGN_MAX} letters, lower case as the town writes names`), faultEl);
    box.id = "g-sign-in";
  }
  return h("div.g-letter-wrap",
    h("div.g-letter",
      h("div.g-letter-co", "THE COMPANY | PERSONNEL DEPARTMENT"),
      h("div.g-letter-head", sh.head),
      sh.body.map((para) => h("p", para)),
      line,
      h("div.g-letter-foot", `Sheet ${sheet + 1} of ${sheets.length}`)),
    h("div.row.g-letter-nav",
      button("Previous sheet", () => { sheet--; ctx.redraw(); }, { disabled: sheet === 0 }),
      sheet < last ? button("Next sheet", () => { sheet++; ctx.redraw(); }, { tone: "go" }) : null,
      signed
        ? button(firstVisit ? "Put the letter away and see the docket" : "Back to the docket", putAway, { tone: sheet === last ? "go" : "plain" })
        : sheet === last
          ? button(firstVisit ? "Sign, put the letter away and see the docket" : "Sign the letter and go back to the docket", signAndPutAway, { tone: "go" })
          : button("Turn to the last sheet and sign", () => { sheet = last; ctx.redraw(); })));
}

// ---------------------------------------------------------------------------------------------------------------

function ensureStyle(): void {
  if (document.getElementById("goals-css")) return;
  const css = `
.g-head { display: flex; align-items: baseline; gap: 14px; flex-wrap: wrap; }
.g-when { font: 13px var(--mono); color: var(--dim); }
.g-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0 14px; border-bottom: 1px solid var(--line); }
#place details.g-papers { display: inline-flex; align-items: flex-end; gap: 6px; border: 0; padding: 0; margin: 0; }
#place details.g-papers > summary { list-style: none; color: var(--dim); }
#place details.g-papers > summary::-webkit-details-marker { display: none; }
#place details.g-papers[open] > summary { color: var(--ink); }
.g-papers-body { display: inline-flex; gap: 6px; }
.g-tab { font: 12.5px var(--mono); text-transform: uppercase; letter-spacing: 0.06em; color: var(--dim); background: none; border: 1px solid transparent; border-bottom: none; padding: 6px 10px; cursor: pointer; border-radius: 4px 4px 0 0; }
.g-tab.on { color: var(--ink); border-color: var(--line); background: var(--bg2); }
.g-charge { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; background: var(--bg2); border: 1px solid var(--line); border-left: 4px solid var(--amber); border-radius: 5px; padding: 8px 12px; margin-bottom: 14px; }
.g-charge-n { display: flex; flex-direction: column; gap: 4px; min-width: 170px; font: 13px var(--mono); color: var(--amber); }
.g-charge-t { flex: 1; min-width: 240px; font-size: 13.5px; color: var(--dim); }
.g-report { background: var(--paper); color: var(--paper-ink); border-radius: 4px; margin-bottom: 16px; box-shadow: 0 2px 0 rgba(0,0,0,0.35); }
.g-report-head { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; padding: 8px 12px; border-bottom: 1px dashed #9a927a; font: 13px var(--mono); }
.g-report-sum { color: #5e6a5f; font-size: 12px; }
.g-report-nav { margin-left: auto; display: flex; gap: 6px; }
.g-report .btn { background: #e2dcc6; color: var(--paper-ink); border-color: #9a927a; }
.g-report-body { padding: 8px 12px 10px; font: 13px/1.45 var(--mono); }
.g-report .note { color: #5e6a5f; }
.g-delta { margin-bottom: 6px; color: #3d4a40; }
.g-group { margin: 6px 0 8px; }
.g-group-head { font-size: 11.5px; letter-spacing: 0.12em; color: #6c6650; border-bottom: 1px solid #d3ccb3; margin-bottom: 3px; }
.g-group-hooter .g-row { background: #f6d27e; padding: 3px 6px; border-radius: 2px; }
.g-group-yours .g-row-t { font-weight: 600; }
.g-row { display: flex; gap: 10px; align-items: flex-start; justify-content: space-between; padding: 2px 0; }
.g-row.g-hoot { background: #f6d27e; padding: 3px 6px; }
.g-row-t { flex: 1; }
.g-cause { color: #6c6650; }
.g-stamps { display: flex; gap: 4px; flex-shrink: 0; }
.g-stamp-btn { font: 10.5px var(--mono); letter-spacing: 0.05em; color: #6c6650; background: none; border: 1px dashed #9a927a; border-radius: 2px; padding: 0 4px; cursor: pointer; }
.g-stamp-btn:hover { color: var(--paper-ink); border-style: solid; }
.g-stamp { display: inline-block; font: 700 10.5px var(--mono); letter-spacing: 0.08em; padding: 0 4px; border: 2px solid; border-radius: 2px; transform: rotate(-4deg); }
.g-stamp-noted { color: #3f5f9a; } .g-stamp-obliged { color: #2f7a52; } .g-stamp-commended { color: #b33a2a; }
.g-bands { border: 1px solid var(--line); border-radius: 6px; background: var(--bg2); margin-bottom: 16px; }
.g-band { display: grid; grid-template-columns: 112px 1fr; border-top: 1px solid var(--line); }
.g-band:first-child { border-top: none; }
.g-band-label { font: 12.5px var(--mono); letter-spacing: 0.1em; color: var(--amber); padding: 10px 12px; border-right: 1px solid var(--line); }
.g-band-body { padding: 6px 10px 8px 0; min-width: 0; }
.g-band-intro { font-size: 12.5px; color: var(--dim); padding: 4px 0 4px 26px; }
.g-empty { color: var(--dim); font-size: 13px; padding: 4px 0 4px 26px; }
.g-line { display: grid; grid-template-columns: 22px 1fr auto; gap: 8px; align-items: center; padding: 5px 0; border-bottom: 1px solid rgba(255,255,255,0.05); }
.g-line:last-child { border-bottom: none; }
.g-who-facts > .g-who-refit .g-refit { color: #7a2f1c; font-weight: 700; }
/* Advice: the Offices' cream paper, and nothing else is drawn on it. */
.g-advice { display: flex; gap: 12px; align-items: center; justify-content: space-between; background: #efe6c8; color: #2a2414; border-radius: 2px; padding: 9px 12px 9px; margin: 0 0 14px; box-shadow: 0 2px 0 rgba(0,0,0,0.35); position: relative; font-size: 13.5px; line-height: 1.4; }
.g-advice::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: repeating-linear-gradient(90deg, #cbbf9a 0 5px, transparent 5px 9px); }
.g-advice-h { font: 700 11px var(--mono); letter-spacing: 0.16em; color: #fff; background: #7a2f1c; padding: 1px 5px; border-radius: 2px; margin-right: 8px; }
.g-advice-pay { font: 12px var(--mono); color: #4d4636; margin-top: 2px; }
.g-advice .g-name { color: #2a2414; }
.g-advice .btn { background: #2a2414; color: #efe6c8; border-color: #2a2414; white-space: nowrap; }
.g-advice .btn:hover:not(:disabled) { background: #000; color: #fff; border-color: #000; }
.g-mark { font: 700 14px var(--mono); color: var(--amber); text-align: center; }
.g-line.marked .g-line-t > div:first-child { color: #fff6dd; }
.g-line.marked { background: linear-gradient(90deg, rgba(240,182,58,0.10), transparent 60%); }
.g-meta { font: 12px var(--mono); color: var(--dim); }
.g-short { color: var(--red); }
.g-stand { font-size: 13.5px; padding: 3px 0 3px 26px; }
.g-k { display: inline-block; min-width: 82px; font: 11.5px var(--mono); letter-spacing: 0.08em; color: var(--dim); margin-right: 6px; }
.g-came { display: flex; }
.g-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; align-items: start; }
.g-card, .g-reg-era { background: var(--bg2); border: 1px solid var(--line); border-radius: 6px; margin-bottom: 14px; }
.g-card-head { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-bottom: 1px solid var(--line); font: 13px var(--mono); letter-spacing: 0.06em; }
.g-card-body { padding: 10px 12px; }
.g-amb-title { font: 20px var(--head); letter-spacing: 0.04em; text-transform: uppercase; }
.g-steps { list-style: none; padding: 0; margin: 6px 0 10px; font-size: 14px; }
.g-steps li { padding: 2px 0; color: var(--dim); }
.g-steps li.done { color: var(--ink); }
.g-steps li.next { color: var(--amber); }
.g-next { font: 11px var(--mono); letter-spacing: 0.08em; }
.g-box { display: inline-block; width: 18px; height: 18px; line-height: 16px; text-align: center; border: 1px solid var(--line); border-radius: 2px; margin-right: 8px; font: 700 12px var(--mono); color: var(--good); vertical-align: middle; flex-shrink: 0; }
.g-offer { display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 7px 0; border-top: 1px solid rgba(255,255,255,0.06); }
.g-kept { margin-top: 8px; font-size: 13px; }
.g-ind-row { display: grid; grid-template-columns: 26px 1fr 92px; gap: 6px; align-items: center; padding: 6px 0; border-top: 1px solid rgba(255,255,255,0.06); }
.g-ind-row > :last-child { grid-column: 2; justify-self: start; }
.g-ind-row > .btn, .g-line > .btn { white-space: nowrap; }
.g-ind-row.done .g-ind-t b { color: var(--dim); text-decoration: line-through; text-decoration-color: var(--line); }
.g-ind-pay { font: 12.5px var(--mono); color: var(--amber); }
.g-ind-row.done .g-ind-pay { color: var(--good); }
.g-big-stamp { margin-left: auto; font: 700 15px var(--mono); letter-spacing: 0.12em; color: var(--red); border: 3px double var(--red); padding: 1px 8px; transform: rotate(-5deg); }
.g-foot { margin: 4px 0 20px; }
.g-newfolds { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 6px; margin-bottom: 14px; }
.g-newfolds > details.fold { margin: 0; padding: 5px 10px; }
.g-newfolds > details.fold[open] { grid-column: 1 / -1; }
.g-newfolds > details.fold > summary { cursor: pointer; font: 12.5px var(--mono); letter-spacing: 0.06em; text-transform: uppercase; color: var(--dim); }
.g-newfolds .fold-body { margin-top: 8px; }
.g-reg-tbl td { font-size: 13px; }
.g-open { color: var(--dim); font-style: italic; }
.g-rank1 .g-reg-who { font: 600 15px var(--sans); }
.g-rank2 .g-reg-who, .g-rank3 .g-reg-who { font-size: 12.5px; }
.g-mine { background: rgba(240,182,58,0.10); }
.g-who-you { color: var(--amber); font: 11.5px var(--mono); }
.g-who-crew { color: var(--good); font: 11.5px var(--mono); }
.g-rec { font-size: 13.5px; padding: 2px 0; }
.g-letter-wrap { max-width: 680px; margin: 10px auto; }
.g-letter { background: var(--paper); color: var(--paper-ink); padding: 26px 30px 18px; border-radius: 2px; box-shadow: 0 6px 24px rgba(0,0,0,0.45); font: 14px/1.6 var(--mono); }
.g-letter p { max-width: none; }
.g-letter-co { font-size: 11.5px; letter-spacing: 0.14em; color: #6c6650; border-bottom: 2px solid var(--paper-ink); padding-bottom: 6px; margin-bottom: 14px; }
.g-letter-head { font: 24px var(--head); letter-spacing: 0.06em; margin-bottom: 10px; }
.g-letter-foot { font-size: 11.5px; color: #6c6650; text-align: right; margin-top: 10px; }
.g-letter-nav { justify-content: center; margin-top: 12px; }
.g-sign { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; margin: 16px 0 4px; padding-top: 12px; border-top: 1px dashed #9a927a; }
.g-sign-k { font-size: 11.5px; letter-spacing: 0.14em; text-transform: uppercase; color: #6c6650; }
.g-letter input.g-sign-in { font: italic 600 20px var(--sans); color: #1d2f5e; background: rgba(255,255,255,0.35); border: none; border-bottom: 2px dotted var(--paper-ink); border-radius: 0; padding: 2px 6px; width: 13ch; text-transform: lowercase; box-shadow: none; }
.g-letter input.g-sign-in:focus { outline: 2px solid #b7791f; outline-offset: 2px; border-color: var(--paper-ink); box-shadow: none; }
.g-sign-name { font: italic 600 20px var(--sans); color: #1d2f5e; border-bottom: 2px solid var(--paper-ink); padding: 2px 10px; }
.g-sign-note { font-size: 11.5px; color: #6c6650; }
.g-sign-fault { flex-basis: 100%; min-height: 1.2em; font-size: 12.5px; color: #a02a1c; }
.g-report.g-quiet .g-report-head { border-bottom: none; }
.g-report.g-lead { border-left: 5px solid var(--amber); }
.g-group-week .g-row-t { font-weight: 600; }
.g-group-week { background: #f3ecd4; padding: 4px 8px; border-radius: 2px; }
.g-tonight { margin-bottom: 14px; }
.g-tonight-head { display: flex; align-items: baseline; gap: 14px; flex-wrap: wrap; margin-bottom: 8px; }
.g-tonight-head h3 { font: 26px var(--head); letter-spacing: 0.05em; text-transform: uppercase; margin: 0; color: var(--amber); }
.g-tonight-charge { font-size: 13px; color: var(--dim); }
.g-tonight-charge b { font: 600 14px var(--mono); color: var(--amber); }
.g-jobs { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
.g-job { display: flex; flex-direction: column; gap: 6px; background: var(--bg2); border: 1px solid var(--line); border-top: 4px solid var(--line); border-radius: 6px; padding: 10px 12px 12px; min-width: 0; }
.g-job.first { border-top-color: var(--amber); }
.g-job-place { display: flex; justify-content: space-between; gap: 8px; font: 11.5px var(--mono); letter-spacing: 0.1em; color: var(--dim); }
.g-job-charge { color: var(--amber); letter-spacing: 0.04em; }
.g-job-head { font: 600 17px/1.25 var(--sans); color: #fff6dd; }
.g-job-more { font-size: 12.5px; color: var(--dim); }
.g-job-pay { font: 13px/1.4 var(--mono); color: var(--ink); }
.g-job-pay span { color: var(--dim); }
.g-job-ind { font: 12px var(--mono); color: var(--good); }
.g-job.urgent { border-top-color: var(--red); background: linear-gradient(180deg, rgba(200,70,50,0.14), var(--bg2) 46px); }
.g-job.urgent .g-job-place > span:first-child { color: #ff9c86; font-weight: 700; }
.g-job-foot { margin-top: auto; display: flex; gap: 8px; align-items: center; padding-top: 2px; }
.g-narrow { display: none; }
.g-job-toggle { display: none; font: 11px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); background: none; border: 1px solid var(--line); border-radius: 3px; padding: 1px 6px; cursor: pointer; }
.g-chip.gates { border-color: var(--red); border-left: 3px solid var(--red); background: rgba(200,70,50,0.12); max-width: 330px; }
.g-chip.gates b { color: #ff9c86; font-size: 13px; }
.g-delta.g-spill { color: #8a3a12; }
.g-nav-small { display: inline-flex; gap: 4px; }
.g-nav-btn, .g-dull-more { font: 11px var(--mono); letter-spacing: 0.06em; text-transform: uppercase; color: #5e6a5f; background: none; border: 1px solid #9a927a; border-radius: 2px; padding: 1px 6px; cursor: pointer; white-space: nowrap; }
.g-nav-btn:hover:not(:disabled), .g-dull-more:hover { color: var(--paper-ink); border-color: var(--paper-ink); }
.g-nav-btn:disabled { opacity: 0.4; cursor: default; }
.g-dull-1, .g-dull-2 { display: flex; align-items: baseline; gap: 8px; padding: 5px 12px; font: 13px/1.4 var(--mono); }
.g-dull-1 { border-bottom: 1px dashed #d3ccb3; }
.g-dull-1 .g-report-sum { flex: 1; min-width: 0; }
.g-dull-1 .g-report-nav { margin-left: auto; }
.g-dull-t { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #3d4a40; }
.g-dull-more { flex: none; }
.g-report.g-dull .g-report-body { border-top: 1px dashed #d3ccb3; }
.g-who-known { font: 600 15px/1.35 var(--sans); margin: 4px 0 8px; }
.g-who-known .g-k { font-weight: 400; }
.g-rows { border: 1px solid var(--line); border-radius: 6px; background: var(--bg2); margin-bottom: 14px; }
details.g-fold { border: 0; border-top: 1px solid var(--line); border-radius: 0; margin: 0; padding: 0; background: none; }
details.g-fold:first-child { border-top: none; }
details.g-fold > summary { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; padding: 8px 12px; cursor: pointer; list-style: none; font: 14px/1.4 var(--sans); text-transform: none; letter-spacing: 0; color: var(--ink); border: 0; margin: 0; }
.g-report details.g-fold > summary { color: #5e6a5f; }
.g-fold > summary::-webkit-details-marker { display: none; }
.g-fold > summary:hover { background: rgba(255,255,255,0.03); }
.g-row-sum { flex: 1; min-width: 200px; }
.g-fold-cue { font: 11px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); border: 1px solid var(--line); border-radius: 3px; padding: 0 6px; }
.g-fold-body { padding: 4px 12px 10px; }
.g-fold-body .g-card, .g-fold-body .g-bands { margin-bottom: 0; border: none; background: none; }
.g-fold-body .g-card-head { padding-left: 0; }
.g-fold-body .g-card-body { padding: 8px 0 0; }
.g-fold-body .g-stand { padding-left: 0; }
.g-new { font: 700 11px var(--mono); letter-spacing: 0.06em; color: #1a1a12; background: var(--amber); border-radius: 3px; padding: 0 6px; }
.g-pips { display: inline-flex; gap: 3px; align-self: center; }
.g-pips i { width: 9px; height: 9px; border: 1px solid var(--dim); border-radius: 1px; }
.g-pips i.on { background: var(--good); border-color: var(--good); }
.g-report details.g-fold { border-top: 1px dashed #9a927a; margin-top: 6px; }
.g-report details.g-fold > summary { padding: 6px 0 2px; font: 12.5px var(--mono); color: #5e6a5f; }
.g-group-hooter .g-row { margin-bottom: 2px; }
.g-report .g-fold-cue { color: #5e6a5f; border-color: #9a927a; }
.g-report .g-fold-body { padding: 2px 0 0; }
.g-week { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 14px; }
.g-week > .g-k { min-width: 0; padding-top: 7px; white-space: nowrap; }
.g-chips { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; min-width: 0; }
.g-chip { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; text-align: left; max-width: 230px; background: var(--bg2); color: var(--ink); border: 1px solid var(--line); border-radius: 4px; padding: 4px 9px; cursor: pointer; font: 12.5px/1.3 var(--sans); }
.g-chip b { font: 600 11.5px var(--mono); color: var(--dim); letter-spacing: 0.04em; }
.g-chip.yours { border-left: 3px solid var(--amber); }
.g-chip.yours b { color: var(--amber); }
.g-chip:disabled { cursor: default; }
.g-name { font: inherit; color: inherit; background: none; border: none; border-bottom: 1px dotted currentColor; padding: 0; cursor: pointer; font-weight: 600; }
.g-name:hover { border-bottom-style: solid; }
.g-who-wrap { max-width: 640px; margin: 10px auto; }
.g-who { background: var(--paper); color: var(--paper-ink); padding: 20px 24px 14px; border-radius: 2px; box-shadow: 0 6px 24px rgba(0,0,0,0.45); font: 13.5px/1.5 var(--mono); margin-bottom: 12px; }
.g-who-co { font-size: 11px; letter-spacing: 0.14em; color: #6c6650; border-bottom: 2px solid var(--paper-ink); padding-bottom: 6px; margin-bottom: 10px; }
.g-who-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.g-who-name { font: 34px var(--head); letter-spacing: 0.05em; text-transform: uppercase; }
.g-who-mate { font: 700 11px var(--mono); letter-spacing: 0.1em; border: 1px solid var(--paper-ink); padding: 0 6px; }
.g-who .g-k { color: #6c6650; }
.g-who-facts { margin: 6px 0 10px; }
.g-who-facts > div, .g-who-known { display: grid; grid-template-columns: 96px minmax(0, 1fr); align-items: baseline; }
.g-who-sec { border-top: 1px dashed #9a927a; padding: 8px 0; }
.g-who-line { padding: 1px 0; }
.g-who-when { color: #6c6650; margin-right: 8px; }
.g-dim { color: #6c6650; }
.g-who-foot { border-top: 1px dashed #9a927a; padding-top: 8px; font-size: 11.5px; color: #6c6650; }
.g-who .g-stamp { font-size: 13px; padding: 1px 6px; }
@media (max-width: 640px) {
  .g-week { flex-direction: column; gap: 4px; }
  .g-chip { max-width: none; flex: 1 1 46%; }
  .g-chip.gates { max-width: none; flex: 1 1 100%; }
  .g-who { padding: 14px 14px 10px; }
  /* The first screen on a telephone: no second heading, the tabs on one line, and tonight's jobs as a stack of
     three short cards (place and charge, the job, what it pays), each opening out on "more". */
  .g-head-docket { display: none; }
  .g-tabs-docket { flex-wrap: nowrap; overflow-x: auto; margin: 0 0 8px; scrollbar-width: none; }
  .g-tabs-docket .g-tab { flex: none; padding: 5px 8px; font-size: 11.5px; white-space: nowrap; }
  .g-wide { display: none; }
  .g-narrow { display: inline; }
  .g-tonight { margin-bottom: 10px; }
  .g-tonight-head { margin-bottom: 5px; gap: 10px; }
  .g-tonight-head h3 { font-size: 21px; }
  .g-jobs { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .g-job { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 10px; padding: 6px 10px 7px; border-top-width: 1px; border-left: 4px solid var(--line); }
  .g-job.first { border-left-color: var(--amber); }
  .g-job.urgent { border-left-color: var(--red); background: rgba(200,70,50,0.10); }
  .g-job-place { grid-column: 1; justify-content: flex-start; gap: 10px; font-size: 10.5px; }
  .g-job-head { grid-column: 1; font-size: 14.5px; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .g-job-pay { grid-column: 1; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--dim); }
  .g-job-more, .g-job-ind { grid-column: 1 / -1; display: none; }
  .g-job-foot { grid-column: 2; grid-row: 1 / span 3; flex-direction: column; align-items: stretch; justify-content: center; margin: 0; padding: 0; gap: 5px; max-width: 124px; }
  .g-job-foot .btn { white-space: normal; font-size: 11px; padding: 6px 7px; line-height: 1.2; }
  .g-job-toggle { display: block; }
  .g-job.open .g-job-head { display: block; }
  .g-job.open .g-job-pay { white-space: normal; }
  .g-job.open .g-job-more, .g-job.open .g-job-ind { display: block; }
  /* A row on a telephone: its name in a narrow column, the one-line summary beside it, the cue at the right. */
  details.g-fold > summary { display: grid; grid-template-columns: 66px minmax(0, 1fr) auto; align-items: baseline; gap: 2px 8px; padding: 6px 10px; font-size: 13px; line-height: 1.35; }
  details.g-fold > summary > .g-k { grid-column: 1; grid-row: 1; min-width: 0; margin: 0; font-size: 10.5px; }
  details.g-fold > summary > .g-row-sum, details.g-fold > summary > .g-pips { grid-column: 2; min-width: 0; }
  details.g-fold > summary > .g-new { grid-column: 2; justify-self: start; }
  details.g-fold > summary > .g-fold-cue { grid-column: 3; grid-row: 1; font-size: 10px; padding: 0 4px; }
  .g-report details.g-fold > summary { grid-template-columns: minmax(0, 1fr) auto; }
  .g-report details.g-fold > summary > .g-row-sum { grid-column: 1; }
  .g-report details.g-fold > summary > .g-fold-cue { grid-column: 2; }
  .g-report-head { gap: 4px 10px; padding: 7px 10px; }
  .g-report-head .g-report-sum { flex-basis: 100%; order: 3; }
  .g-report-nav { margin-left: auto; }
  .g-report-body { padding: 6px 10px 8px; font-size: 12.5px; }
  .g-dull-1, .g-dull-2 { padding: 5px 10px; font-size: 12.5px; }
  .g-dull-1 .g-report-sum { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .g-dull:not(.open) .g-dull-1 .g-report-nav { display: none; }
  .g-row .g-stamps { align-self: flex-start; }
  .g-stamp-btn { font-size: 9.5px; }
  .g-week > .g-k { padding-top: 0; }
  .g-band { grid-template-columns: 1fr; }
  .g-band-label { border-right: none; border-bottom: 1px dashed var(--line); padding: 6px 10px; }
  .g-band-body { padding: 4px 8px 8px; }
  .g-line { grid-template-columns: 16px 1fr; }
  .g-line > .btn { grid-column: 2; justify-self: start; }
  .g-advice { flex-direction: column; align-items: flex-start; }
  .g-stand, .g-band-intro, .g-empty { padding-left: 0; }
  .g-row { flex-direction: column; gap: 2px; }
  .g-ind-row { grid-template-columns: 26px minmax(0, 1fr) 70px; }
  .g-ind-row > :last-child { grid-column: 2; justify-self: start; }
  .g-ind-row > .btn { white-space: normal; text-align: left; }
  .g-cards { grid-template-columns: minmax(0, 1fr); }
  .g-letter { padding: 18px 16px 12px; font-size: 13px; }
}`;
  document.head.append(h("style", { id: "goals-css" }, css + NEIGHBOURS_CSS + `
.g-pair { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 0 8px; align-items: baseline; }
.g-pair-k { font-size: 11.5px; letter-spacing: 0.12em; color: #6c6650; }
.g-group-passed .g-row-t { color: #3d4a40; }
.g-who-first { border-top: 2px solid var(--paper-ink); }
.g-who-sec-head { display: flex; gap: 10px; flex-wrap: wrap; align-items: baseline; margin-bottom: 2px; }
.g-who-answers { margin: 2px 0 6px; }
.g-who-answers-line { font-weight: 600; }
.g-who-answers-why { font-size: 12.5px; color: #5d5844; padding-left: 12px; }
.n-send-answers { font-weight: 600; margin: 2px 0; }
.g-audit-job { margin-bottom: 10px; }`));
}

export type { ReportItem };
