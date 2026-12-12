/**
 * The neighbours' paper on the docket and the card: the day sheet and its offers, slips (FROM forms and the slip book),
 * the crew's lamps, the peg board, the carriage clock, the return report, and what is sent from a resident's card.
 */
import { GOODS, GOOD_LABEL, HOLD, LAMP_WHISTLES, type Ctx, type DocketLine, type Good, type Want } from "../../core/types";
import { postHomeWant, postOffer } from "../../places/trade/rules";
import { askForCrates, pinYours, placeWords, progressText, setPin, wantsOf, yoursRow } from "./pin";
import { button, h, note, toast } from "../../ui/kit";
import {
  ASKS_OPEN_MAX, CRATES_ASKED, DOOR_PLATES, PATTERN_TAPE, PEG_HEADS, PEG_UNDERS, PRESS, PRINTED, answerSlip, askText, awaySoFar, cannotAnswer, cannotSend, clockEligible,
  dayHour, dayOnly, doorShut, hangPeg, lampOutSince, leaveSlip, mayOblige, nameOf, nb, nowAbs, obligedBy, offerClock, openFrom, openTo, pegBoard, refuseClock,
  sendAsk, setDoor, setPlate, slipLines, slipPosting, spanWords, takeClock, takeDownPeg, type AskKind, type PegUnder, type Slip,
} from "./neighbours";
import { boxHead, callPlace, noteOffers, offers, openBox, ordinal, sheetRows, takeOffer, type Offer } from "./sheet";
import { answersLine, putStamp, slice, stampFault } from "./rules";

type Names = (text: string) => (Node | string)[];

// Transient choices on the forms (not world state).
let crateGood: Good = "plate";
let crateTerms: "favour" | "nothing" = "nothing";
let cageAt = 0;
let pegAt = 0;
let pegUnder: PegUnder = "below";
let clockTo = "";

const fromLine = (ctx: Ctx, id: string) => {
  const st = ctx.state, r = st.residents.find((x) => x.id === id);
  if (!r) return nameOf(st, id);
  return `${r.name}, ${r.crewId === st.player.crewId ? "your crew" : st.crews.find((c) => c.id === r.crewId)?.name ?? ""}`;
};

/** A slip as it arrives: FROM, how long it is open, the printed ask, and the two presses. */
export function slipForm(ctx: Ctx, sl: Slip, nm: Names): HTMLElement {
  const st = ctx.state;
  const why = cannotAnswer(ctx, sl, "you");
  const lines = slipLines(ctx, sl);
  // The posting the slip names, one press into the first open box: the crates come home at that whistle, then Send.
  const posting = sl.status === "open" ? slipPosting(ctx, sl, "you") : null;
  const postPress = posting ? button(`Post it for ${boxHead(ctx, posting.box)}`, () => {
    const r = postOffer(ctx, "you", posting.box, posting.offer);
    if (!r.ok) toast(r.why ?? "The box is taken.", "bad");
    ctx.redraw();
  }, { tone: "go", title: posting.offer.text }) : null;
  return h("div.n-slip",
    h("div.n-slip-head", h("b", "FROM"), h("span", ...nm(fromLine(ctx, sl.from))), h("span.n-slip-until", `open to ${dayHour(st, sl.until)}`)),
    lines.map((t) => h("div.n-slip-t", ...nm(t))),
    sl.kind === "card" ? h("div.n-slip-note", `A pattern of your card costs ${PATTERN_TAPE} punch tape. They can read it and fight it on their bench, never field it.`) : null,
    sl.kind === "bout" ? h("div.n-slip-note", "Nothing rides on it and the Tote takes no money. The result goes on your two cards, where only the two of you see it.") : null,
    sl.kind === "signature" ? h("div.n-slip-note", ((at: number) => `Signing costs nothing now. It books the two of you for the Offices after the ${dayHour(st, at)} whistle. If ${nameOf(st, sl.from)} comes in, you clock in yourself (6 charge) and the visit takes your ${dayHour(st, at + 1)} box on the day sheet, a posting not made. The head's safe in the back office opens only to two names.`)(Math.max(Number((sl.ref ?? "").split(":")[1]) || 0, nowAbs(st)))) : null,
    h("div.n-slip-foot",
      postPress,
      button(PRESS[sl.kind], () => { const f = answerSlip(ctx, sl.id, "you"); toast(f ?? "Done.", f ? "bad" : "good"); ctx.redraw(); }, { tone: postPress ? "plain" : "go", disabled: !!why, title: why ?? undefined }),
      button("LEAVE IT", () => { leaveSlip(ctx, sl.id, "you"); ctx.redraw(); }),
      why ? h("span.n-why", why) : null));
}

// ---------------------------------------------------------------------------------------------------------------
// The day sheet

/** The day sheet: the three boxes for you and your crew, then the three offers for the open box. */
export function daySheet(ctx: Ctx, ext: DocketLine[], nm: Names): HTMLElement {
  void ext;
  const st = ctx.state;
  const rows = sheetRows(ctx), boxes = rows[0]?.cells.map((c) => c.at) ?? ctx.boxes();
  const at = openBox(ctx);
  const list = offers(ctx);
  noteOffers(ctx, list);
  const call = at !== null ? callPlace(ctx, at) : null;
  const grid = h("div.n-sheet-grid", { style: { gridTemplateColumns: `minmax(52px, auto) repeat(${boxes.length}, minmax(0, 1fr))` } },
    h("span.n-sheet-k", ""), boxes.map((b) => h(`span.n-sheet-h${b === at ? ".on" : ""}`, boxHead(ctx, b))),
    rows.map((r) => [
      h(`span.n-sheet-who${r.you ? ".you" : ""}`, r.you ? "YOU" : nm(r.name)),
      r.cells.map((c) => {
        if (!r.you) return h("span.n-sheet-cell", c.label ?? ".");
        if (!c.label) return h(`span.n-sheet-cell.open${c.at === at ? ".on" : ""}`, { title: "Left open, the box is worked on the Company's waybill at the call." }, "Open: the Company's waybill");
        return h("span.n-sheet-cell.mine", c.label, c.kind && c.kind !== "hearing" ? h("button.n-x", { type: "button", title: "Take it out of the box", onclick: () => { ctx.unpost("you", c.at); ctx.seen("you"); ctx.redraw(); } }, "clear") : null);
      }),
    ]));
  const body = h("div.n-offers");
  // YOURS leads: the one thing pinned, how far along it is, and the posting that advances it most (R1b).
  body.append(yoursEl(ctx, at, nm));
  if (at === null) body.append(h("div.n-offers-none", "Every box is filled. The next opens at the whistle."));
  else {
    body.append(h("div.n-offers-head", `FOR ${boxHead(ctx, at)}, ONE OF`));
    for (const o of list) body.append(offerRow(ctx, o, nm));
    body.append(h("div.n-offer.n-or", h("span.n-asker", "OR"), h("span.n-or-links",
      h("button.g-name", { type: "button", onclick: () => ctx.go("trade") }, "the whole board"), " | ",
      h("button.g-name", { type: "button", onclick: () => ctx.go("deep") }, "go below"), " | ",
      h("button.g-name", { type: "button", onclick: () => ctx.go("offices") }, "the Offices"))));
  }
  // The order of call is one short line at the foot, saying what it does (the verdict: at the head it explained nothing).
  return h("section.n-sheet",
    h("div.n-sheet-top", h("b", `DAY SHEET | ${dayOnly(st, nowAbs(st) + 1)}`)),
    grid, body,
    h("div.n-sheet-foot", "A machine does one job a shift. A posting costs no charge. Your crew sees this sheet, and nobody else until the whistle.",
      call ? h("span.n-call", ` ${ordinal(call.n)} of ${call.of} on the call at ${boxHead(ctx, at!)}: where two ask for one waybill, the earlier name has it.`) : null));
}

/** Which want list is open under YOURS (transient). */
let pickOpen = false;
/** The YOURS row above the three offers: the pinned want and its posting, or one line and a press to pin. */
function yoursEl(ctx: Ctx, at: number | null, nm: Names): HTMLElement {
  let row: ReturnType<typeof yoursRow> = null;
  try { row = yoursRow(ctx, at); } catch { row = null; }
  const picker = (): HTMLElement | null => {
    if (!pickOpen) return null;
    let list: Want[] = [];
    try { list = wantsOf(ctx, "you").filter((w) => !w.met && w.id !== row?.want.id); } catch { list = []; }
    return h("div.n-pick", list.length ? list.slice(0, 8).map((w) => h("div.n-pick-row",
      h("div.n-pick-t", h("b", ...nm(w.title)), progressText(w) ? h("div.g-meta", progressText(w)) : null),
      button("Pin", () => { pinYours(ctx, w); pickOpen = false; ctx.redraw(); }, { tone: "go" })))
      : h("div.g-empty", "Nothing is open to pin yet. A room, a step of your ambition or a neighbour's slip each comes here when it is."));
  };
  if (!row) {
    return h("div.n-offer.n-yours", h("span.n-asker", "YOURS"),
      h("div.n-offer-body", h("div", "Nothing pinned."), picker()),
      button(pickOpen ? "Close the list" : "Pin one", () => { pickOpen = !pickOpen; ctx.redraw(); }, { tone: pickOpen ? "plain" : "go" }));
  }
  const canPost = at !== null && !row.ready && (row.trade || row.post);
  const wantPress = (g: Good, tone: "go" | "plain") => button(`Post the want, ${GOOD_LABEL[g]}`, () => {
    const f = postHomeWant(ctx, "you", g);
    toast(f ?? `Want posted: ${HOLD} ${GOOD_LABEL[g]} carried home. No box taken.`, f ? "bad" : "good");
    ctx.redraw();
  }, { tone });
  // A pinned slip that is ready is answered here, with the slip's own press: the YOURS row is on the docket already.
  const slip = row.ready && row.want.id.startsWith("goals.slip.") ? nb(ctx).slips.find((s) => `goals.slip.${s.id}` === row!.want.id && s.status === "open") : undefined;
  const act = row.side && !row.ready ? null
    : row.postWant && !row.ready ? wantPress(row.postWant, "go")
    : canPost
      ? button(row.anyPaid ? `Post the best for ${boxHead(ctx, at!)}` : `Post it for ${boxHead(ctx, at!)}`, () => {
        const r = row!.trade ? postOffer(ctx, "you", at!, row!.trade) : ctx.post("you", at!, row!.post!);
        if (!r.ok) toast(r.why ?? "The box is taken.", "bad");
        ctx.redraw();
      }, { tone: "go" })
      : slip ? button(PRESS[slip.kind], () => { const f = answerSlip(ctx, slip.id, "you"); toast(f ?? "Done.", f ? "bad" : "good"); ctx.redraw(); }, { tone: "go", disabled: !!cannotAnswer(ctx, slip, "you") })
        : row.ready && row.want.go && row.want.go.place !== "goals" ? button(`Go to ${placeWords(row.want.go.place)}`, () => ctx.go(row!.want.go!.place, row!.want.go!.sub), { tone: "go" }) : null;
  // R8: the other ways to the same crates, each one press: a carry in the open box, a want posted, or a slip to the
  // neighbour who holds them.
  const take = (w: NonNullable<typeof row.ways>[number]) => () => {
    let f: string | null = null;
    if (w.want) f = postHomeWant(ctx, "you", w.want);
    else if (w.slip) f = askForCrates(ctx, w.slip, row!.want.title.replace(/^Your\b/, "my").replace(/^(The|A)\b/, (m) => m.toLowerCase()));
    else if (at !== null && (w.trade || w.post)) { const r = w.trade ? postOffer(ctx, "you", at, w.trade) : ctx.post("you", at, w.post!); f = r.ok ? null : r.why ?? "The box is taken."; }
    toast(f ?? (w.want ? "Want posted. No box taken." : w.slip ? `Slip sent to ${w.slip.name}.` : `Posted for ${boxHead(ctx, at!)}.`), f ? "bad" : "good");
    ctx.redraw();
  };
  const ways = (row.ways ?? []).filter((w) => w.want || w.slip || ((w.trade || w.post) && at !== null));
  // After the first fortnight the ways stand side by side, one press each, and none is put first as the one to take.
  const side = row.side && !row.ready && ways.length ? h("ol.n-yours-ways", { style: { margin: "4px 0 2px 20px", padding: "0" } }, ways.map((w) => h("li",
    h("button.g-name", { type: "button", onclick: take(w) }, w.short)))) : null;
  const more = !row.side && !row.ready && ways.length ? h("div.n-yours-change", "Or: ",
    ways.map((w, i) => [i ? " | " : null, h("button.g-name", { type: "button", onclick: take(w) }, w.short)])) : null;
  return h("div.n-offer.n-yours", h("span.n-asker", "YOURS"),
    h("div.n-offer-body",
      h("div.n-yours-head", ...nm(stop(row.head))),
      h("div", ...nm(row.side ? `${row.text}:` : stop(row.text))),
      // A want's own posting may state what it brings rather than what it pays ("2 of 2 plate in store").
      row.pay ? h("div.g-meta", /^\d[\d,]* cr\b/.test(row.pay) ? `Pays: ${row.pay}` : `After it: ${row.pay}`) : null,
      side, more,
      h("div.n-yours-change", h("button.g-name", { type: "button", onclick: () => { pickOpen = !pickOpen; ctx.redraw(); } }, pickOpen ? "keep it" : "pin another"), " | ",
        h("button.g-name", { type: "button", onclick: () => { setPin(ctx, "you", null); ctx.seen("you"); pickOpen = false; ctx.redraw(); } }, "take it down")),
      picker()),
    act);
}
function offerRow(ctx: Ctx, o: Offer, nm: Names): HTMLElement {
  if (o.slip) return h("div.n-offer.n-offer-slip", h("span.n-asker", o.label), h("div.n-offer-body", slipForm(ctx, o.slip, nm)));
  const act = o.post
    ? button(`Post it for ${boxHead(ctx, o.at)}`, () => {
      const r = takeOffer(ctx, o);
      if (!r.ok) toast(r.why ?? "The box is taken.", "bad");
      ctx.redraw();
    }, { tone: "go" })
    : null;
  return h("div.n-offer", h("span.n-asker", o.label), h("div.n-offer-body", h("div", ...nm(stop(o.text))), o.pay ? h("div.g-meta", `Pays: ${o.pay}`) : null), act);
}
/** A row's text with one full stop at its end, whether or not the text brought its own. */
const stop = (s: string) => /[.:;?]$/.test(s.trimEnd()) ? s.trimEnd() : `${s.trimEnd()}.`;

// ---------------------------------------------------------------------------------------------------------------
// The slip book on the docket

/** One line for the SLIPS row. */
export function slipsSummary(ctx: Ctx): string {
  const n = nb(ctx), mine = openFrom(n, "you").length, to = openTo(n, "you").length;
  const clock = n.clock.offer?.to === "you" ? " The carriage clock is offered to you." : "";
  return `${to ? `${to} to you` : "None to you"}, ${mine} of yours open (two at a time).${clock}`;
}
export function slipsBody(ctx: Ctx, nm: Names): Node[] {
  const st = ctx.state, n = nb(ctx), out: Node[] = [];
  if (n.clock.offer?.to === "you") out.push(clockOfferForm(ctx, nm));
  const to = openTo(n, "you").sort((a, b) => a.until - b.until);
  for (const sl of to) out.push(slipForm(ctx, sl, nm));
  if (!to.length && n.clock.offer?.to !== "you") out.push(h("div.g-empty", "No slip waits for you."));
  const mine = openFrom(n, "you");
  out.push(h("div.g-k.n-sub", "YOURS, OPEN"));
  if (mine.length) for (const sl of mine) out.push(h("div.g-stand", ...nm(`To ${nameOf(st, sl.to)}, open to ${dayHour(st, sl.until)}: ${sl.text.split("\n")[0]}`)));
  else out.push(h("div.g-stand.g-dim", "None. Send one from a neighbour's card: press a name anywhere on the docket."));
  const now = nowAbs(st), news = n.news.filter((x) => now - x.abs <= 21).slice(-5).reverse();
  if (news.length) {
    out.push(h("div.g-k.n-sub", "COME BACK"));
    for (const x of news) {
      const sl = n.slips.find((s) => s.status === "done" && s.from === "you" && x.text.startsWith(`${nameOf(st, s.to)} answered`) && s.closed === x.abs);
      const key = sl ? `slip.${sl.id}` : "";
      out.push(h("div.g-stand.n-news", h("span", ...nm(x.text)), key && sl ? stampBtn(ctx, { key, who: sl.to }, "OBLIGED") : null));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Stamps

/**
 * A press for one stamp, or the stamp itself once put. Nothing when the stamp may not go on this deed. OBLIGED goes on
 * a deed once from a crew: once you or a crew-mate has put it, the stamp shows with who put it, and there is no press.
 */
export function stampBtn(ctx: Ctx, it: { key: string; who?: string; p?: string; t?: string }, sp: "OBLIGED" | "COMMENDED"): HTMLElement | null {
  const put = slice(ctx).put[it.key] ?? [];
  if (put.includes(sp)) return h(`span.g-stamp.g-stamp-${sp.toLowerCase()}`, { title: "You stamped this" }, sp);
  const by = sp === "OBLIGED" && mayOblige(ctx, it.key, "you") ? obligedBy(ctx, it.key, "you") : null;
  if (by) {
    const who = by === "you" ? "you" : nameOf(ctx.state, by);
    return h("span.g-stamped", { title: `Stamped OBLIGED by ${who}. One OBLIGED from a crew on a deed.` }, h("span.g-stamp.g-stamp-obliged", sp), h("span.g-stamped-by", `by ${who}`));
  }
  const fault = stampFault(ctx, it, sp);
  if (fault) return null;
  return h("button.g-stamp-btn", { type: "button", title: sp === "OBLIGED" ? "Thanks for a deed done for you or your crew. It buys nothing." : "Three a week, on any deed in the log. It buys nothing.", onclick: () => { if (putStamp(ctx, it, sp)) { toast(`Stamped ${sp}.`); ctx.redraw(); } } }, sp);
}

// ---------------------------------------------------------------------------------------------------------------
// The crew's lamps

export function crewLamps(ctx: Ctx): { summary: string; rows: { id: string; name: string; text: string }[] } {
  const st = ctx.state;
  const mates = st.residents.filter((r) => r.crewId === st.player.crewId && r.id !== "you");
  const rows = mates.map((r) => { const out = lampOutSince(ctx, r.id); return { id: r.id, name: r.name, text: out === null ? "lamp lit" : out ? `lamp out since ${out}` : "lamp out" }; });
  const lit = rows.filter((x) => x.text === "lamp lit").map((x) => x.name), outs = rows.filter((x) => x.text !== "lamp lit");
  const crew = st.crews.find((c) => c.id === st.player.crewId)?.name ?? "Your crew";
  // Your own lamp leads: it is lit by a press that changes state, not by reading this.
  const own = lampOutSince(ctx, "you");
  const yours = own === null ? "Your lamp is lit." : `Your lamp is out${own ? ` since ${own}` : ""}; the first thing you do in person lights it.`;
  const summary = `${yours} ${!mates.length ? `${crew}: nobody else in your street. Three houses to let.`
    : `${crew}: ${lit.length ? `${lit.join(", ")} ${lit.length === 1 ? "has a lamp" : "have lamps"} lit` : "no other lamp lit"}${outs.length ? `; ${outs.map((x) => `${x.name}'s ${x.text}`).join("; ")}` : ""}.`}`;
  return { summary, rows };
}

// ---------------------------------------------------------------------------------------------------------------
// The return report

export function returnReport(ctx: Ctx, nm: Names): HTMLElement | null {
  const st = ctx.state, n = nb(ctx), r = n.returned;
  if (!r) {
    // The lamp is out and the person is reading: what has been done for them so far. Reading does not light it.
    const so = awaySoFar(ctx);
    if (!so) return null;
    const since = lampOutSince(ctx, "you");
    return h("section.g-report.n-return",
      h("div.g-report-head", h("b", `YOUR LAMP IS OUT${since ? ` | since ${since}` : ""}`)),
      h("div.g-report-body",
        so.lines.length ? so.lines.map((d) => h("div.g-row", h("div.g-row-t", ...nm(d.text)), h("div.g-stamps", stampBtn(ctx, { key: d.key, who: d.by }, "OBLIGED"))))
          : note("Nobody has done anything for you or your crew since it went out. Nothing was taken either."),
        note("The lamp is lit again by the first thing you do in person: a posting, a stamp, a spend. Reading the docket does not light it.")));
  }
  const sec = h("section.g-report.n-return",
    // From the whistle the lamp went out (a week after the last press) to the press that lit it again.
    h("div.g-report-head", h("b", `WHILE YOUR LAMP WAS OUT | ${spanWords(Math.min(r.to, r.from + LAMP_WHISTLES), r.to)}`)),
    h("div.g-report-body",
      r.lines.length ? r.lines.map((d) => h("div.g-row", h("div.g-row-t", ...nm(d.text)), h("div.g-stamps", stampBtn(ctx, { key: d.key, who: d.by }, "OBLIGED"))))
        : note("Nobody did anything for you or your crew while you were away. Nothing was taken either."),
      h("div.row", button("Put it away", () => { n.returned = null; ctx.redraw(); }))));
  return sec;
}

// ---------------------------------------------------------------------------------------------------------------
// The peg board at the pit head

export function pegSummary(ctx: Ctx): string {
  const st = ctx.state, n = nb(ctx);
  const mine = n.pegs.find((p) => p.who === "you");
  const others = n.pegs.filter((p) => p.who !== "you" && p.at > nowAbs(st)).length;
  return `${mine ? `Your peg: ${PEG_HEADS[mine.under]}, ${dayHour(st, mine.at)}.` : "No peg of yours up."} ${others} ${others === 1 ? "peg" : "pegs"} of neighbours on the board.`;
}
export function pegBoardEl(ctx: Ctx, nm: Names): HTMLElement {
  const st = ctx.state, board = pegBoard(ctx);
  if (!board.some((b) => b.at === pegAt)) pegAt = board[0]?.at ?? 0;
  const table = h("div.n-pegs", { style: { gridTemplateColumns: `minmax(96px, auto) repeat(${board.length}, minmax(0, 1fr))` } },
    h("span"), board.map((b) => h("span.n-peg-h", b.when.replace(/, Week \d+$/, ""))),
    PEG_UNDERS.map((u) => [h("span.n-peg-k", PEG_HEADS[u]), board.map((b) => h("span.n-peg-cell", b.rows[u].length ? b.rows[u].map((w, i) => [i ? ", " : "", w === "you" ? h("b", "you") : nm(nameOf(st, w))]) : "."))]));
  const mine = nb(ctx).pegs.find((p) => p.who === "you");
  const form = h("div.row.n-peg-form",
    h("select", { "aria-label": "Heading", onchange: (e: Event) => { pegUnder = (e.target as HTMLSelectElement).value as PegUnder; } }, PEG_UNDERS.map((u) => h("option", { value: u, selected: u === pegUnder }, PEG_HEADS[u]))),
    h("select", { "aria-label": "Whistle", onchange: (e: Event) => { pegAt = Number((e.target as HTMLSelectElement).value); } }, board.map((b) => h("option", { value: String(b.at), selected: b.at === pegAt }, b.when))),
    button("Hang your peg", () => { const f = hangPeg(ctx, "you", pegAt, pegUnder); if (f) toast(f, "bad"); ctx.redraw(); }, { tone: "go" }),
    mine ? button("Take it down", () => { takeDownPeg(ctx, "you"); ctx.redraw(); }) : null);
  return h("div", note("At the pit head. One peg each, against one of the next six whistles, so that others can come at the same hour. A peg binds nobody."), table, form);
}

// ---------------------------------------------------------------------------------------------------------------
// The carriage clock

export function clockSummary(ctx: Ctx): string {
  const st = ctx.state, c = nb(ctx).clock;
  const held = c.holder === "lost" ? "At Lost Property" : c.holder === "you" ? "With you" : `With ${nameOf(st, c.holder)}`;
  return `A carriage clock, not working. ${held}${c.holder !== "lost" ? ` since ${dayOnly(st, c.since)}` : ""}.${c.offer ? ` Offered to ${c.offer.to === "you" ? "you" : nameOf(st, c.offer.to)}.` : ""}`;
}
function clockOfferForm(ctx: Ctx, nm: Names): HTMLElement {
  const st = ctx.state, c = nb(ctx).clock, o = c.offer!;
  return h("div.n-slip",
    h("div.n-slip-head", h("b", "FROM"), h("span", ...(o.from === "lost" ? ["Lost Property"] : nm(fromLine(ctx, o.from)))), h("span.n-slip-until", `open to ${dayHour(st, o.until)}`)),
    h("div.n-slip-t", "A carriage clock, not working. It cannot be sold or kept, only handed on, and never to the same resident twice in an era."),
    h("div.n-slip-foot",
      button("TAKE IT", () => { takeClock(ctx, "you"); ctx.redraw(); }, { tone: "go" }),
      button("REFUSE IT", () => { refuseClock(ctx, "you"); ctx.redraw(); })));
}
export function clockEl(ctx: Ctx, nm: Names): HTMLElement {
  const st = ctx.state, c = nb(ctx).clock;
  const docket = h("div.n-clock-docket", h("div.g-k", "ITS DOCKET"),
    c.holders.length ? c.holders.map((x) => h("div.g-stand", ...nm(`${x.who === "you" ? st.player.name : nameOf(st, x.who)}, from ${x.from === "lost" ? "Lost Property" : x.from === "you" ? st.player.name : nameOf(st, x.from)}, Era ${x.era}, Week ${Math.floor(x.shift / 21) + 1}.`)))
      : h("div.g-stand.g-dim", "Issued from Lost Property. Nobody has held it yet."));
  const out = h("div", note("One a town, from Lost Property. It cannot be sold or kept, only handed on. It cannot go to the same resident twice in an era, and it may be refused."), docket);
  if (c.offer?.to === "you") out.append(clockOfferForm(ctx, nm));
  if (c.holder === "you" && !c.offer) {
    const can = clockEligible(ctx);
    if (!can.some((r) => r.id === clockTo)) clockTo = can[0]?.id ?? "";
    out.append(can.length ? h("div.row",
      h("select", { "aria-label": "Hand it on to", onchange: (e: Event) => { clockTo = (e.target as HTMLSelectElement).value; } }, can.map((r) => h("option", { value: r.id, selected: r.id === clockTo }, r.name))),
      button("Hand it on", () => { const f = offerClock(ctx, "you", clockTo); toast(f ?? "Offered. It stays with you until it is taken.", f ? "bad" : "good"); ctx.redraw(); }, { tone: "go" }))
      : note("Everyone has had it this era. It stays with you until the Audit."));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// From a resident's card: send a slip, shut or open your door

export function sendFromCard(ctx: Ctx, id: string): HTMLElement {
  const st = ctx.state, n = nb(ctx), name = nameOf(st, id), now = nowAbs(st);
  if (cageAt <= now || cageAt > now + 6) cageAt = now + 1;
  const send = (kind: AskKind) => {
    const opt = kind === "crates" ? { good: crateGood, terms: crateTerms } : kind === "cage" ? { at: cageAt } : {};
    const made = askText(ctx, kind, opt);
    const r = sendAsk(ctx, { from: "you", to: id, kind, text: made.text, ref: made.ref });
    toast(typeof r === "string" ? r : `Sent to ${name}. Open to ${dayHour(st, r.until)}.`, typeof r === "string" ? "bad" : "good");
    ctx.redraw();
  };
  // Why no slip can go now (two open, or one open to them already) is said once, above the asks.
  const blocked = cannotSend(ctx, "you", id, "bout");
  const pickTo = (set: (v: string) => void) => (e: Event) => { set((e.target as HTMLSelectElement).value); ctx.redraw(); };
  const rows = PRINTED.map((p, i) => {
    const why = p.kind === "stand" ? p.note! : cannotSend(ctx, "you", id, p.kind);
    const extra = p.kind === "crates" ? [
      h("select", { "aria-label": "Good", onchange: pickTo((v) => { crateGood = v as Good; }) }, GOODS.map((g) => h("option", { value: g, selected: g === crateGood }, GOOD_LABEL[g]))),
      h("select", { "aria-label": "For", onchange: pickTo((v) => { crateTerms = v as "favour" | "nothing"; }) }, h("option", { value: "nothing", selected: crateTerms === "nothing" }, "for nothing"), h("option", { value: "favour", selected: crateTerms === "favour" }, "for a favour")),
    ] : p.kind === "cage" ? [
      h("select", { "aria-label": "Whistle", onchange: pickTo((v) => { cageAt = Number(v); }) }, [1, 2, 3, 4, 5, 6].map((k) => h("option", { value: String(now + k), selected: now + k === cageAt }, dayHour(st, now + k)))),
    ] : [];
    const text = p.kind === "crates" ? `Crates wanted: ${CRATES_ASKED} ${GOOD_LABEL[crateGood]}, ${crateTerms === "favour" ? "for a favour" : "for nothing"}.` : p.kind === "cage" ? `A place in the cage at ${dayHour(st, cageAt)}.` : p.line;
    const own = why && why !== blocked ? why : null;
    return h("div.n-ask", h("span.n-ask-no", `${i + 1}.`), h("div.n-ask-t", h("div", text), extra.length && !blocked ? h("div.n-ask-opt", extra) : null, own ? h("div.n-why", own) : null),
      p.kind === "stand" ? h("span") : button("Send", () => send(p.kind), { disabled: !!why, title: why ?? `Send to ${name}` }));
  });
  const shut = doorShut(n, "you", id);
  return h("div.g-who-sec.n-send",
    h("div.g-k", `A SLIP TO ${name.toUpperCase()}`),
    // How they answer you, before you ask: the line at the head of BETWEEN YOU.
    h("div.g-who-line.n-send-answers", answersLine(ctx, id)),
    h("div.g-who-line.g-dim","Printed slips only. Two open at a time, and one to any one neighbour. A slip lapses after six whistles, and you are told only that it lapsed."),
    blocked ? h("div.g-who-line.n-blocked", blocked) : null,
    rows,
    h("div.n-door", h("span.g-k", "YOUR DOOR"),
      shut ? `Shut to ${name}. Their slips lapse unseen, and they are not told. ` : `Open to ${name}. `,
      h("button.g-name", { type: "button", onclick: () => { setDoor(ctx, "you", id, !shut); ctx.redraw(); } }, shut ? "Open it" : "Shut it to them")));
}
/** Your own door plate, chosen from the Company's stock. */
export function plateEl(ctx: Ctx): HTMLElement {
  const mine = nb(ctx).plates.you ?? "";
  return h("div.g-stand", h("span.g-k", "ON YOUR DOOR"),
    h("select", { "aria-label": "Door plate", onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) { setPlate(ctx, "you", v); ctx.redraw(); } } },
      h("option", { value: "", selected: !mine }, "nothing fixed"), DOOR_PLATES.map((p) => h("option", { value: p, selected: p === mine }, p))),
    h("span.g-dim", " One door plate from the Company's stock. Your neighbours see it on your card."));
}

export const NEIGHBOURS_CSS = `
.g-stamped { display: inline-flex; gap: 4px; align-items: baseline; white-space: nowrap; }
.g-stamped-by { font: 10.5px var(--mono); color: #6c6650; }
.n-sheet { background: var(--bg2); border: 1px solid var(--line); border-top: 4px solid var(--amber); border-radius: 6px; padding: 10px 12px 10px; margin-bottom: 14px; }
.n-sheet-top { display: flex; gap: 12px; flex-wrap: wrap; align-items: baseline; font: 13px var(--mono); letter-spacing: 0.06em; margin-bottom: 8px; }
.n-sheet-top b { color: var(--amber); }
.n-call { color: var(--dim); font-size: 12px; margin-left: auto; }
.n-sheet-grid { display: grid; gap: 2px 10px; font: 12.5px/1.35 var(--mono); margin-bottom: 10px; align-items: baseline; }
.n-sheet-h { color: var(--dim); font-size: 11.5px; letter-spacing: 0.06em; border-bottom: 1px solid var(--line); padding-bottom: 2px; }
.n-sheet-h.on { color: var(--amber); }
.n-sheet-who { color: var(--dim); }
.n-sheet-who.you { color: var(--ink); font-weight: 700; }
.n-sheet-cell { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dim); }
.n-sheet-cell.open { color: var(--dim); }
.n-sheet-cell.open.on { color: var(--amber); font-weight: 700; }
.n-sheet-cell.mine { color: #fff6dd; white-space: normal; }
.n-x { font: 10px var(--mono); color: var(--dim); background: none; border: 1px solid var(--line); border-radius: 2px; margin-left: 6px; padding: 0 4px; cursor: pointer; text-transform: uppercase; }
.n-offers-head { font: 12px var(--mono); letter-spacing: 0.1em; color: var(--amber); margin: 4px 0 4px; }
.n-offer { display: grid; grid-template-columns: 112px minmax(0, 1fr) auto; gap: 4px 10px; align-items: start; padding: 7px 0; border-top: 1px solid rgba(255,255,255,0.06); font-size: 14px; }
.n-offer .btn { white-space: nowrap; }
.n-asker { font: 11.5px var(--mono); letter-spacing: 0.08em; color: var(--dim); padding-top: 2px; }
.n-offer-slip .n-offer-body { grid-column: 2 / -1; }
.n-or { grid-template-columns: 112px 1fr; font-size: 13px; }
.n-or-links { color: var(--dim); }
.n-offers-none { color: var(--dim); font-size: 13px; padding: 4px 0; }
.n-yours { border-top: none; border-left: 3px solid var(--amber); padding-left: 8px; margin: 0 0 6px -11px; }
.n-yours .n-asker { color: var(--amber); }
.n-yours-head { font-weight: 700; }
.n-yours-change { font: 11.5px var(--mono); color: var(--dim); margin-top: 2px; }
.n-pick { margin-top: 6px; border-top: 1px dashed var(--line); }
.n-pick-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 4px 0; border-bottom: 1px dotted var(--line); }
.n-sheet-foot { font-size: 11.5px; color: var(--dim); margin-top: 6px; }
.n-slip { background: var(--paper); color: var(--paper-ink); border-radius: 2px; padding: 8px 10px; margin: 4px 0 8px; font: 13px/1.45 var(--mono); box-shadow: 0 2px 0 rgba(0,0,0,0.35); }
.n-slip-head { display: flex; gap: 6px; flex-wrap: wrap; align-items: baseline; border-bottom: 1px dashed #9a927a; padding-bottom: 3px; margin-bottom: 4px; }
.n-slip-until { margin-left: auto; color: #6c6650; font-size: 12px; }
.n-slip-note { color: #6c6650; font-size: 12px; }
.n-slip-foot { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 6px; }
.n-slip .btn { background: #e2dcc6; color: var(--paper-ink); border-color: #9a927a; }
.n-why { font: 12px var(--mono); color: var(--dim); }
.n-slip .n-why { color: #8a3a12; }
.n-sub { margin-top: 8px; }
.n-news { display: flex; gap: 10px; justify-content: space-between; align-items: baseline; }
.n-return { border-left: 5px solid var(--good); }
.n-pegs { display: grid; gap: 2px 8px; font: 12px/1.35 var(--mono); margin: 6px 0 8px; overflow-x: auto; }
.n-peg-h { color: var(--dim); font-size: 11px; border-bottom: 1px solid var(--line); }
.n-peg-k { color: var(--amber); font-size: 11px; letter-spacing: 0.06em; }
.n-peg-cell { color: var(--ink); min-width: 0; }
.n-peg-form select, .n-ask-opt select, .n-clock select, .g-stand select { font: 12.5px var(--mono); }
.n-ask { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 6px; align-items: start; padding: 4px 0; border-top: 1px dotted #c9c1a6; }
.n-ask .btn { background: #e2dcc6; color: var(--paper-ink); border-color: #9a927a; }
.n-ask .n-why { color: #6c6650; }
.n-ask-opt { display: flex; gap: 6px; margin-top: 3px; flex-wrap: wrap; }
.n-door { margin-top: 8px; }
.n-blocked { color: #8a3a12; }
.g-who select, .n-slip select { background: #f3ecd4; color: var(--paper-ink); border: 1px solid #9a927a; border-radius: 2px; padding: 2px 4px; }
.g-who .g-who-between { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 1px 8px; }
.g-who-lamp { font: 13px var(--mono); color: #3d4a40; }
@media (max-width: 640px) {
  .n-sheet { padding: 8px 10px; }
  .n-offer { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .n-offer .btn { justify-self: start; }
  .n-or { grid-template-columns: minmax(0, 1fr); }
  .n-offer-slip .n-offer-body { grid-column: 1; }
  .n-yours { margin-left: -9px; }
  .n-sheet-grid { font-size: 11.5px; gap: 2px 6px; }
  .g-who .g-who-between { grid-template-columns: 76px minmax(0, 1fr); }
}`;
