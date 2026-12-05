/** The docket screen, the Shift Report, the ambition and Induction cards, the Register, the notice board, the letter. */
import type { Ctx, DocketLine } from "../../core/types";
import { bar, button, h, note, toast } from "../../ui/kit";
import { applyDemo } from "./demo";
import { letter } from "./letter";
import {
  AMB_PAY_TAPE, INDUCTION, STAMPS, absShift, allTime, ambDef, ambPay, ambProgress, assemble, board, checkAmbition, countByGroup,
  SIGN_MAX, cleanName, giveUpAmbition, inductionDone, inductionFromState, isSigned, isYou, keysOf, nameFault, pending, pickAmbition, putStamp,
  registerByEra, shortWhen, shownWho, signLetter, slice, stepsFor, suggestedName, titleFor, toYou,
  weekWhen, whose, type GLine, type Group, type Report, type ReportItem, type Stamp,
} from "./rules";

// Transient UI state (not world state).
let lastSub: string | undefined = "\u0000";
let reportBack = 0;
let sheet = 0;
let confirmGiveUp = false;
/** What is written on the letter's dotted line so far (null: the pencilled name is still there). */
let signDraft: string | null = null;
let signFault = "";
let visit: { abs: number; seen: string[] | null } = { abs: -1, seen: null };

const TABS: [string, string | undefined][] = [["Docket", undefined], ["Register", "register"], ["Notice board", "board"], ["Letter of engagement", "letter"]];
const PLACE_NAME: Record<string, string> = { lines: "the yard", trade: "Trade", town: "the town", deep: "the Deep", offices: "the Offices", tote: "the Tote", knockon: "the State of the Works", goals: "the docket" };
const GROUP_HEAD: Record<Group, string> = { hooter: "HOOTER", yours: "YOURS", crew: "YOUR CREW", town: "THE TOWN", company: "THE COMPANY" };

export function mount(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  ensureStyle();
  const st = ctx.state, s = slice(ctx);
  if (sub !== lastSub) { lastSub = sub; reportBack = 0; sheet = 0; confirmGiveUp = false; }

  if (sub === "demo" && !s.demo) {
    // Deferred: the shell sets window.works after its first draw, and the demo sounds the whistle through it.
    el.append(note("Setting up the demonstration..."));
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
  const tab = firstVisit ? "letter" : sub === "register" || sub === "board" || sub === "letter" ? sub : "docket";

  el.append(h("div.g-head", h("h2", tab === "letter" ? "Personnel" : "Docket"), h("span.g-when", ctx.when())));
  if (!firstVisit) el.append(h("div.g-tabs", TABS.map(([label, to]) => {
    const on = (to ?? "docket") === tab;
    return h(`button.g-tab${on ? ".on" : ""}`, { type: "button", onclick: () => ctx.go("goals", to) }, label);
  })));

  if (tab === "letter") el.append(drawLetter(ctx, firstVisit));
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

  const shiftsLeft = Math.floor(p.charge / 9);
  el.append(h("div.g-charge",
    h("div.g-charge-n", h("b", `CHARGE ${p.charge}/${p.chargeMax}`), bar(p.charge, p.chargeMax, `${p.charge}/${p.chargeMax}`)),
    h("div.g-charge-t",
      `${p.chargePerShift} arrives at each whistle; the bank holds ${p.chargeMax}. A shift's charge covers one of these: a descent of a few faces, an Offices visit, three or four runs, or a claim and a watch.`,
      shiftsLeft === 0 ? " You have less than a claim's worth left; the next whistle brings more." : ""),
  ));

  el.append(drawReport(ctx, s.reports));

  const bands = h("div.g-bands");
  const band = (label: string, intro: Node | string | null, lines: GLine[], extra?: Node[]) => {
    bands.append(h("div.g-band",
      h("div.g-band-label", label),
      h("div.g-band-body", intro ? h("div.g-band-intro", intro) : null, extra ?? [], lines.length ? lines.map((l) => drawLine(ctx, l)) : extra?.length ? null : h("div.g-empty", "Nothing on."))));
  };
  band("YOURS", null, by.yours, standing(ctx, s, ext));
  band("TONIGHT", `Within this shift's charge, best pay first. You have ${p.charge} charge.`, by.tonight);
  band("THIS WEEK", null, by.week);
  band("THIS ERA", null, by.era);
  el.append(bands);

  el.append(h("div.g-cards", drawAmbition(ctx, s), drawInduction(ctx, s)));
  el.append(h("div.g-foot", button("Read the letter of engagement again", () => ctx.go("goals", "letter"))));
}

function standing(ctx: Ctx, s: ReturnType<typeof slice>, ext: DocketLine[]): Node[] {
  const st = ctx.state, p = st.player;
  const crates = Object.values(p.store).reduce((a, b) => a + b, 0);
  const held = st.lines.filter((l) => l.holder === p.crewId);
  const out: Node[] = [];
  out.push(h("div.g-stand", h("span.g-k", "HOLDING"), `${p.credits} cr, ${crates} ${crates === 1 ? "crate" : "crates"}, ${p.brass} brass, ${p.punchTape} punch tape, ${p.articles.length} article${p.articles.length === 1 ? "" : "s"} on the mantelpiece.`));
  out.push(h("div.g-stand", h("span.g-k", "LINES"), held.length
    ? `Your crew holds ${held.map((l) => `${l.id} (${l.good}${l.heldSince !== undefined ? `, since ${shortWhen(l.heldSince)}` : ""})`).join(", ")}.`
    : "Your crew holds no line. Every line is still with the Company or another crew."));
  // Fights on the calendar with your crew's machines in them. A hearing the yard lists below is not said twice.
  const fights = pending(ctx, ext);
  if (fights.length) out.push(h("div.g-stand", h("span.g-k", "FIGHTS DUE"), `${fights.slice(0, 3).join("; ")}${fights.length > 3 ? `; and ${fights.length - 3} more` : ""}. ${fights.length === 1 ? "It is fought at its whistle without you; the Tote takes stakes on it." : "They are fought at their whistle without you; the Tote takes stakes on them."}`));
  const recent = s.cameIn.filter((c) => c.era === st.clock.era && st.clock.shift - c.shift <= 21).slice(-3).reverse();
  if (recent.length) out.push(h("div.g-stand.g-came", h("span.g-k", "CAME IN"), h("span", recent.map((c, i) => [i ? h("br") : null, h(`span.g-stamp.g-stamp-${c.stamp.toLowerCase()}`, c.stamp), ` ${c.who} stamped "${toYou(st, c.text)}" (${shortWhen(c.shift)})`]))));
  return out;
}

function chargeText(l: GLine): string {
  if (l.charge === undefined) return "charge as posted there";
  if (l.charge === 0) return "no charge";
  return `${l.about ? "about " : ""}${l.charge} charge`;
}
function drawLine(ctx: Ctx, l: GLine): HTMLElement {
  const short = l.charge !== undefined && l.charge > ctx.state.player.charge;
  const meta = [l.pay ? `pays ${l.pay}` : null, l.span === "tonight" || l.charge !== undefined ? chargeText(l) : null].filter(Boolean).join(" | ");
  const go = l.go;
  return h(`div.g-line${l.mark ? ".marked" : ""}`,
    h("span.g-mark", l.mark ? ">" : ""),
    h("div.g-line-t", h("div", l.text), meta ? h("div.g-meta", meta, short ? h("span.g-short", " | short of charge") : null) : null),
    go && !(go.place === "goals" && !go.sub) ? button(go.place === "goals" && go.sub === "letter" ? "Open the letter" : `Go to ${PLACE_NAME[go.place] ?? go.place}`, () => ctx.go(go.place, go.sub)) : null);
}

// ---------------------------------------------------------------------------------------------------------------
// The Shift Report

function drawReport(ctx: Ctx, reports: Report[]): HTMLElement {
  const st = ctx.state;
  if (!reports.length) {
    return h("section.g-report", h("div.g-report-head", h("b", "SHIFT REPORT")),
      h("div.g-report-body", note("No whistle has sounded since you were engaged. The first Shift Report comes with the first whistle.")));
  }
  reportBack = Math.max(0, Math.min(reportBack, reports.length - 1));
  const rep = reports[reports.length - 1 - reportBack]!;
  const when = rep.era === st.clock.era ? weekWhen(rep.shift) : `Era ${rep.era}, ${weekWhen(rep.shift)}`;
  const counts = countByGroup(rep);
  const head = h("div.g-report-head",
    h("b", `SHIFT REPORT | ${when}`),
    h("span.g-report-sum", `${counts.yours} yours, ${counts.crew} your crew's, ${counts.town} the town's, ${counts.company} the Company's`),
    h("span.g-report-nav",
      button("Earlier", () => { reportBack++; ctx.redraw(); }, { disabled: reportBack >= reports.length - 1 }),
      button("Later", () => { reportBack--; ctx.redraw(); }, { disabled: reportBack === 0 }),
    ));
  const delta: string[] = [];
  const d = (label: string, a: number, b: number, unit = "") => { if (a !== b) delta.push(`${label} ${a}${unit} to ${b}${unit}`); };
  d("credits", rep.prev.credits, rep.now.credits, " cr"); d("crates", rep.prev.crates, rep.now.crates); d("brass", rep.prev.brass, rep.now.brass); d("punch tape", rep.prev.tape, rep.now.tape);
  d("charge", rep.prev.charge, rep.now.charge);
  const body = h("div.g-report-body");
  if (delta.length) body.append(h("div.g-delta", `Since the whistle before: ${delta.join(", ")}.`));
  const crewName = st.crews.find((c) => c.id === st.player.crewId)?.name ?? "";
  for (const g of ["hooter", "yours", "crew", "town", "company"] as Group[]) {
    const items = rep.items.filter((i) => i.g === g);
    if (!items.length) continue;
    body.append(h(`div.g-group.g-group-${g}`,
      h("div.g-group-head", g === "crew" ? `${GROUP_HEAD[g]} (${crewName})` : GROUP_HEAD[g]),
      items.map((it) => reportRow(ctx, it))));
  }
  if (!rep.items.length) body.append(note("A quiet shift. Nothing was posted."));
  return h("section.g-report", head, body);
}

function reportRow(ctx: Ctx, it: { t: string; c: string; key: string; who?: string; g?: Group }): HTMLElement {
  // Under YOURS a notice of your own deed is read back to you ("You filed a claim"), and its cause, which is you, is
  // left off. Everywhere else the notice stands as it was posted, with your signed name in it.
  const st = ctx.state, yours = it.g === "yours";
  const cause = yours && isYou(st, it.c) ? null : h("span.g-cause", ` (${shownWho(st, it.c)})`);
  return h("div.g-row", h("div.g-row-t", yours ? toYou(st, it.t) : it.t.replace(/(^|[.:] )you /g, "$1You "), cause), stampsFor(ctx, it));
}
function stampsFor(ctx: Ctx, it: { key: string; who?: string }): HTMLElement | null {
  if (!it.who) return null;
  const put = slice(ctx).stamps[it.key] ?? [];
  return h("div.g-stamps", STAMPS.map((sp: Stamp) => put.includes(sp)
    ? h(`span.g-stamp.g-stamp-${sp.toLowerCase()}`, { title: "You stamped this" }, sp)
    : h("button.g-stamp-btn", { type: "button", title: `Stamp it ${sp}. A stamp pays nothing; it goes on their docket with your name.`, onclick: () => { if (putStamp(ctx, it, sp)) { toast(`Stamped ${sp}.`); ctx.redraw(); } } }, sp)));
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
      button(`Go to ${PLACE_NAME[d.go.place] ?? d.go.place}`, () => ctx.go(d.go.place, d.go.sub), { tone: "go" }),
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
      h("div.g-ind-pay", at !== undefined ? `paid ${r.pay} cr` : `${r.pay} cr once`, at !== undefined ? h("div.g-meta", whenAbs(ctx, at)) : null),
      at === undefined ? button(`Go to ${PLACE_NAME[r.place] ?? r.place}`, () => ctx.go(r.place, r.sub), { title: `Go to ${PLACE_NAME[r.place] ?? r.place}` }) : h("span"),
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
    return at < 0 ? [h("span.g-reg-who", shown), mark(who)] : [h("span.g-reg-who", shown.slice(0, at + n.length)), h("span.g-who-you", " (you)"), shown.slice(at + n.length)];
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
      h("div.g-row-t", h("span.g-meta", `${d.era === st.clock.era ? shortWhen(d.n.shift) : `Era ${d.era}`}  `), d.n.text, h("span.g-cause", ` (${shownWho(st, d.c)})`)),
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
    ctx.go("goals");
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
@media (max-width: 640px) {
  .g-band { grid-template-columns: 1fr; }
  .g-band-label { border-right: none; border-bottom: 1px dashed var(--line); padding: 6px 10px; }
  .g-band-body { padding: 4px 8px 8px; }
  .g-line { grid-template-columns: 16px 1fr; }
  .g-line > .btn { grid-column: 2; justify-self: start; }
  .g-stand, .g-band-intro, .g-empty { padding-left: 0; }
  .g-row { flex-direction: column; gap: 2px; }
  .g-ind-row { grid-template-columns: 26px minmax(0, 1fr) 70px; }
  .g-ind-row > :last-child { grid-column: 2; justify-self: start; }
  .g-ind-row > .btn { white-space: normal; text-align: left; }
  .g-cards { grid-template-columns: minmax(0, 1fr); }
  .g-letter { padding: 18px 16px 12px; font-size: 13px; }
  .g-report-nav { margin-left: 0; }
}`;
  document.head.append(h("style", { id: "goals-css" }, css));
}

export type { ReportItem };
