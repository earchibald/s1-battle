/**
 * The ticket office's screen: your book, the examiner's list, the tape readers and the town's book.
 * Transient state (which tab) lives in module variables; everything else is in the slice (rules.ts).
 */
import { EV } from "../../core/keys";
import type { Ctx } from "../../core/types";
import { button, facts, fold, grid, h, note, panel, table, tag, toast } from "../../ui/kit";
import * as R from "./rules";
import type { TicketDef, TradeDef } from "./rules";

const CSS = `
.pg-lede { max-width: 72ch; }
.pg-tabs { display: flex; gap: 6px; margin: 8px 0 14px; flex-wrap: wrap; }
.pg-tabs .btn.on { border-color: var(--amber); color: var(--amber); }
.pg-t { border-top: 1px dashed var(--line); padding: 10px 0 8px; }
.pg-t:first-child { border-top: 0; padding-top: 2px; }
.pg-head { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: baseline; }
.pg-name { font-weight: 700; }
.pg-t p { margin: 4px 0; }
.pg-dim { color: var(--dim); }
.pg-conds { list-style: none; margin: 6px 0; padding: 0; }
.pg-conds li { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
.pg-conds li .tag { flex: none; min-width: 5.2em; text-align: center; }
.pg-btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.pg-readers { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); gap: 12px; }
.pg-reader { border: 1.5px solid var(--line); border-radius: 3px; padding: 10px 12px; min-width: 0; }
.pg-reader.empty { border-style: dashed; color: var(--dim); }
.pg-reader h4 { margin: 0 0 4px; }
.pg-opts { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0; }
.pg-opts .btn.on { border-color: var(--amber); color: var(--amber); }
.pg-scroll { overflow-x: auto; }
.pg-form { white-space: normal; }
.pg-form-title { font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 8px; }
.pg-opts .btn.pg-out { opacity: 0.6; }
.pg-deeds { list-style: none; margin: 6px 0; padding: 0; }
.pg-deeds li { padding: 4px 0; border-top: 1px dotted var(--line); }
.pg-deeds li:first-child { border-top: 0; }
.pg-card { margin: 6px 0; padding-left: 18px; font: 12.5px var(--mono); }
`;
function css(): void {
  if (document.getElementById("pg-css")) return;
  document.head.append(h("style", { id: "pg-css" }, CSS));
}

type Tab = "book" | "orders" | "town" | "given";
let tab: Tab = "book";
let lastSub: string | undefined = "\u0000";

const cap = (t: string): string => (t ? t[0]!.toUpperCase() + t.slice(1) : t);
const nameOf = (ctx: Ctx, who: string): string => (who === "you" ? ctx.state.player.name : ctx.resident(who)?.name ?? who);
/** Run a rule; a refusal is shown as a slip, anything else redraws. */
function act(ctx: Ctx, f: () => string | null | void, ok?: string): void {
  const why = f();
  if (typeof why === "string" && why) { toast(why, "bad"); return; }
  if (ok) toast(ok, "good");
  ctx.redraw();
}
function when(ctx: Ctx, era: number, shift: number): string {
  const w = ctx.when(shift).replace(/^Era \d+, /, "");
  return era === ctx.state.clock.era ? w : `Era ${era}, ${w}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// One ticket

function status(ctx: Ctx, t: TicketDef): "held" | "entered" | "open" | "locked" {
  const st = ctx.state, s = R.slice(ctx);
  if (R.holds(st, t.id)) return "held";
  if (R.entered(s, t.id) >= 0) return "entered";
  const prev = R.before(t);
  return prev && !R.holds(st, prev.id) ? "locked" : "open";
}
function conditions(ctx: Ctx, t: TicketDef, best: R.Attempt | null): HTMLElement {
  const nr = R.nearness(ctx, t);
  let k = 0;
  return h("ul.pg-conds", t.practical.conds.map((c, i) => {
    const met = best?.ok[i], got = best?.got[i];
    // A condition that is a number says how near you have come, entered or not: "Ten chambers entered: 7 of 10".
    const n = c.count ? nr.counts[k++] : undefined;
    const near = n && nr.entered ? h("b.pg-near", `  ${n.have} of ${n.need}`) : null;
    return h("li", best ? tag(met ? "met" : "not met", met ? "good" : "bad") : tag("to do", "dim"), h("span", c.say, near, got ? h("span.pg-dim", `  (${got})`) : null));
  }));
}
/** [ PIN ]: one want at a time, kept by goals, whose row then heads every day sheet. */
function pinButton(ctx: Ctx, t: TicketDef): HTMLElement {
  const id = R.wantId(t.id);
  if (ctx.pinOf("you") === id) {
    return h("span.pg-pin", tag("pinned", "good"), " ", button("Take it down", () => { ctx.emit(EV.pin, { who: "you", id: "" }); ctx.redraw(); }, { title: "Your pin. Press to take it down: the YOURS row on the day sheet goes with it." }));
  }
  return button("Pin", () => { ctx.emit(EV.pin, { who: "you", id }); ctx.redraw(); }, { title: "Pin this as the one thing you are working toward. One pin at a time." });
}
function neighbourButton(ctx: Ctx, t: TicketDef): HTMLElement | null {
  const can = R.canAsk(ctx, t.id);
  if (!can.ok || !can.who) return null;
  const eases = R.schoolOpen(ctx.state) && t.rung <= 2 && !!t.practical.eased && R.entered(R.slice(ctx), t.id) >= 0;
  return button(`Ask ${can.who.name} to stand by`, () => act(ctx, () => R.askStandBy(ctx, t.id)), {
    title: eases ? `Until the whistle ${can.who.name}'s ticket is in force for you, and they may sit beside the practical: ${t.practical.eased}. One who stands well with you is the likelier to.` : `Until the whistle ${can.who.name}'s ticket is in force for you, as if it were on your book. Once a week for each neighbour.`,
  });
}
function practicalBlock(ctx: Ctx, t: TicketDef): HTMLElement[] {
  const s = R.slice(ctx), i = R.entered(s, t.id), e = i >= 0 ? s.slots[i]! : null;
  const out: HTMLElement[] = [
    facts([
      ["Practical", t.practical.task],
      ["Sat at", t.practical.where],
      ["Fee", t.fee.brass || t.fee.tape ? `${R.feeText(t.fee)}, paid on entering and not returned` : "None"],
      ...(t.practical.eased && t.rung <= 2 ? [["With a holder beside", `${t.practical.eased} Only where the town has a school.`] as [string, string]] : []),
    ]),
  ];
  if (e) {
    out.push(h("p.pg-dim", e.best
      ? `Nearest attempt so far, ${when(ctx, e.best.era, e.best.shift)}${e.best.eased ? ", with a holder beside" : ""}: ${e.best.ok.filter(Boolean).length} of ${t.practical.conds.length} conditions met. ${e.tries} ${e.tries === 1 ? "attempt" : "attempts"} judged.`
      : `Entered ${when(ctx, e.era, e.shift)}. No attempt judged yet.`));
    const nr = R.nearness(ctx, t);
    if (nr.now?.length) out.push(h("p.go-text", `The descent standing now: ${R.nearText(nr.now)}.`));
  }
  out.push(conditions(ctx, t, e?.best ?? null));
  const by = R.standing(ctx);
  if (by && by.ticket === t.id) out.push(h("p.go-text", `${nameOf(ctx, by.who)} stands by you as ${R.short(t)} until the whistle${R.easedFor(ctx, t) ? ", and sits beside the practical" : ""}.`));
  const btns: (HTMLElement | null)[] = [];
  if (e) btns.push(button("Withdraw", () => act(ctx, () => R.withdraw(ctx, i), `Withdrawn from ${R.short(t)}.`), { tone: "warn", title: "The fee is not returned." }));
  else {
    const can = R.canEnter(ctx, t.id);
    btns.push(button(`Enter for it, ${R.feeText(t.fee)}`, () => act(ctx, () => R.enter(ctx, t.id), `Entered for ${R.short(t)}.`), { tone: "go", disabled: !can.ok, title: can.ok ? can.warn ?? "The examiner judges the next attempt you make." : can.why }));
    if (!can.ok) btns.push(h("span.pg-dim", can.why));
    else if (can.warn) btns.push(h("span.warn-text", can.warn));
  }
  btns.push(neighbourButton(ctx, t));
  btns.push(pinButton(ctx, t));
  out.push(h("div.pg-btns", btns));
  return out;
}
function ticketBlock(ctx: Ctx, t: TicketDef): HTMLElement {
  const s = R.slice(ctx), st = ctx.state, stat = status(ctx, t);
  const label = t.trade === "foreman" ? `${R.ROMAN[t.rung]}. ${t.name}` : t.fork ? `IV. ${t.name}${t.name === t.branch ? "" : ` (${t.branch})`}` : `${R.ROMAN[t.rung]}. ${t.name}`;
  const head = h("div.pg-head", h("span.pg-name", label), h("span.pg-dim", cap(t.kind)),
    stat === "held" ? tag(t.given ? "issued" : "held", "good") : stat === "entered" ? tag("entered", "note") : stat === "locked" ? tag("not yet", "dim") : tag("open", "note"),
    t.fork ? h("span.pg-dim", "fork: one branch is held") : null);
  if (stat === "locked") {
    return h("div.pg-t", head, h("p.pg-dim", `${t.opens} Wants ${R.short(R.before(t)!)} first.`));
  }
  if (stat === "entered") {
    const e = s.slots[R.entered(s, t.id)]!;
    const met = e.best ? `${e.best.ok.filter(Boolean).length} of ${t.practical.conds.length} conditions met at best` : "no attempt judged yet";
    const nr = R.nearness(ctx, t);
    return h("div.pg-t", head, h("p", t.opens), h("p.pg-dim", `On the examiner's list, above: ${t.practical.task} ${cap(met)}${nr.counts.length ? `; ${R.nearText(nr.counts)}` : ""}.`));
  }
  const body: HTMLElement[] = [h("p", t.opens)];
  if (stat === "held") {
    const p = s.passed[t.id];
    const live = R.inForce(ctx).includes(t.id);
    const bits = [t.given ? "Issued with the letter of engagement." : p ? `Struck ${when(ctx, p.era, p.shift)}${p.eased ? `, with ${p.eased} sitting beside` : ""}.` : "Held."];
    if (!live && t.trade !== "foreman") bits.push("Left at home: not in force until the trade is carried.");
    else if (t.fitted) bits.push(t.fitted);
    else if (t.wants) bits.push(`On the book, but ${t.wants.place} does not yet honour it.`);
    if (R.lockerFull(st, t)) bits.push("The locker is full, so the lamp room is holding the piece back.");
    body.push(h("p.pg-dim", bits.join(" ")));
    const other = R.otherBranch(t);
    if (other) body.push(h("p.pg-dim", `The other branch, ${other.name}, may be sat; passing it surrenders this one.`));
    if (t.order) body.push(h("p.pg-dim", R.slice(ctx).readers.includes(t.id) ? "Loaded in a tape reader." : "Not loaded. See the tape readers."));
  } else body.push(...practicalBlock(ctx, t));
  return h("div.pg-t", { id: `pg-t-${t.id.replace(/\./g, "-")}` }, head, ...body);
}

// ---------------------------------------------------------------------------------------------------------------------
// The book

function bookForm(ctx: Ctx): HTMLElement {
  const st = ctx.state, s = R.slice(ctx), p = st.player;
  const carriedNames = s.book.map((id) => R.trade(id).name);
  const foreman = R.heldIn(st, "foreman").map((t) => t.name);
  const by = R.standing(ctx);
  const total = p.tickets.filter((id) => !R.ticket(id)?.given).length;
  const rows: [string, string][] = [
    ["Holder", `${p.name}, ${ctx.crew(p.crewId)?.name ?? ""}`],
    [`Carried, ${s.book.length} of ${R.BOOK_HOLDS}`, carriedNames.length ? carriedNames.join(", ") : "nothing yet"],
    ["Held beside", `Foreman (${foreman.join(", ") || "none"})`],
    ["Tickets struck", String(total)],
    ["Examiner's list", `${s.slots.filter(Boolean).length} of ${R.SLOTS} entries`],
    ["In hand", `${p.brass} brass, ${p.punchTape} tape`],
  ];
  if (by) { const t = R.ticket(by.ticket); if (t) rows.push(["Standing by", `${nameOf(ctx, by.who)}, as ${R.short(t)}, until the whistle`]); }
  return h("div.paper.pg-form", h("div.pg-form-title", "Book of tickets. Form T.1, kept through the Audit"), facts(rows));
}
function tradePanel(ctx: Ctx, tr: TradeDef): HTMLElement {
  const s = R.slice(ctx), st = ctx.state, on = s.book.includes(tr.id);
  const held = R.heldIn(st, tr.id).length;
  const why = R.busy(st);
  const ctl = tr.id === "foreman" ? null
    : on ? button("Leave at home", () => act(ctx, () => R.setBook(ctx, tr.id, false)), { disabled: !!why, title: why ?? "Its tickets stop until it is carried again. They are not lost." })
      : button("Carry on the book", () => act(ctx, () => R.setBook(ctx, tr.id, true)), { tone: "go", disabled: !!why || (s.book.length >= R.BOOK_HOLDS), title: why ?? (s.book.length >= R.BOOK_HOLDS ? `The book carries ${R.BOOK_HOLDS} trades. Leave one at home first.` : "Its tickets are in force wherever you go.") });
  const head = h("div.pg-head",
    tr.id === "foreman" ? tag("held beside", "note") : on ? tag("carried", "good") : held ? tag("at home", "dim") : null,
    h("span.pg-dim", `${tr.covers} Works in ${tr.works.replace(/^The /, "the ")}.`), ctl);
  const tickets = R.ladder(tr.id);
  const body: (HTMLElement | null)[] = [head];
  if (tr.id === "foreman") {
    for (const b of R.BRANCHES) {
      const list = tickets.filter((t) => t.branch === b.id);
      body.push(h("h4", { style: { margin: "12px 0 2px" } }, `${b.name}  `, h("span.pg-dim", b.place)), h("div", list.map((t) => ticketBlock(ctx, t))));
      if (b.id === "bench") body.push(h("p.pg-dim", "No order enters a machine at a hearing: that takes its owner's press."));
    }
    if (tickets.length) body.push(note("No order fills a box on your day sheet: that takes your own press."));
  } else body.push(h("div", tickets.map((t) => ticketBlock(ctx, t))));
  return h("section.panel", { id: `pg-${tr.id}` }, h("h3.panel-title", tr.name), h("div.panel-body", body));
}
function entriesPanel(ctx: Ctx): HTMLElement | null {
  const s = R.slice(ctx);
  const list = s.slots.map((e) => (e ? R.ticket(e.id) : undefined)).filter((t): t is TicketDef => !!t);
  if (!list.length) return null;
  return panel("The examiner's list", note("Your next attempt at the task is judged from what the place records. An attempt that fails leaves the entry standing."),
    list.map((t) => h("div.pg-t", h("div.pg-head", h("span.pg-name", R.title(t)), tag("entered", "note")), ...practicalBlock(ctx, t))));
}
function logPanel(ctx: Ctx): HTMLElement | null {
  const s = R.slice(ctx);
  if (!s.log.length) return null;
  return panel("The examiner's slips", h("ul", s.log.slice(-8).reverse().map((l) => h("li", h("span.pg-dim", `${when(ctx, l.era, l.shift)}.  `), l.text))));
}
function bookTab(ctx: Ctx): HTMLElement[] {
  const st = ctx.state, why = R.busy(st);
  const out: (HTMLElement | null)[] = [
    grid(bookForm(ctx), h("div",
      note("A ticket gives a new action or an exception to a rule. You earn it by passing its practical, a set task done in the place itself, the same for every resident and as often as you like. The fee enters you for it."),
      note(`You carry ${R.BOOK_HOLDS} of the four operator trades. A trade left at home keeps its tickets, and they come back into force when it is carried again. Past a trade's third ticket there is a fork, and holding one branch means giving up the other.`),
      why ? h("p.warn-text", why) : null)),
    entriesPanel(ctx),
  ];
  for (const id of [...R.OPERATOR, "foreman"] as R.TradeId[]) out.push(tradePanel(ctx, R.trade(id)));
  out.push(logPanel(ctx));
  return out.filter((x): x is HTMLElement => !!x);
}

// ---------------------------------------------------------------------------------------------------------------------
// The tape readers

function settingsRow(ctx: Ctx, t: TicketDef): HTMLElement[] {
  return (t.order?.settings ?? []).map((set) => {
    const cur = R.setting(ctx, t.id, set.name);
    return h("div", h("span.pg-dim", `${set.label}: `), h("div.pg-opts", set.options.map((o) => {
      const b = button(`${o}${set.unit ? ` ${set.unit}` : ""}`, () => { R.setSetting(ctx, t.id, set.name, o); ctx.redraw(); });
      if (o === cur) b.classList.add("on");
      return b;
    })));
  });
}
function readersTab(ctx: Ctx): HTMLElement[] {
  const st = ctx.state, s = R.slice(ctx);
  const slots: HTMLElement[] = [];
  for (const id of s.readers) {
    const t = R.ticket(id);
    if (!t) continue;
    slots.push(h("div.pg-reader", h("h4", t.name), h("p", t.opens), h("p.pg-dim", (t.order?.charge ?? "None: ").startsWith("None: ") ? `No charge. ${cap((t.order?.charge ?? "None: ").slice(6))}.` : `Charge: ${t.order!.charge}.`), ...settingsRow(ctx, t),
      t.wants ? h("p.pg-dim", `${cap(t.wants.place)} does not yet carry it out. The order is loaded and waits on it.`) : null,
      h("div.pg-btns", button("Take it off", () => act(ctx, () => R.unloadOrder(ctx, id)), { tone: "warn" }))));
  }
  while (slots.length < R.READERS) slots.push(h("div.pg-reader.empty", h("h4", `Reader ${slots.length + 1}`), h("p", "Empty.")));
  const rows = R.orders().map((t) => {
    const held = R.holds(st, t.id), loaded = s.readers.includes(t.id), can = R.canLoad(ctx, t.id);
    const ctl = loaded ? tag("loaded", "good") : held
      ? button("Load", () => act(ctx, () => R.loadOrder(ctx, t.id)), { tone: "go", disabled: !can.ok, title: can.ok ? "It takes a tape reader." : can.why })
      : h("span.pg-dim", `Wants ${R.short(t)}`);
    return [h("span", h("b", t.name), h("br"), h("span.pg-dim", R.BRANCHES.find((b) => b.id === t.branch)?.name ?? "")), h("span", t.opens), ctl];
  });
  return [
    panel(`Three tape readers (${R.readersUsed(ctx)} of ${R.READERS} turning)`,
      note(`Every yard has ${R.READERS} readers, reissued empty at each Audit, and nothing buys a fourth. An order costs the charge the task costs by hand. It rides only on a press or a posting of yours at that whistle, never runs while you are away, and never fills a box on your day sheet.`),
      h("div.pg-readers", slots)),
    panel("Orders", h("div.pg-scroll", table(["Order", "What it does", ""], rows))),
    panel("Kept in your hands",
      note("Whatever tickets you hold: the first clear of any chamber or level, the signal to the winder, a fight at a face apart from the one tool on a governor, a practical, fitting your kit, and any bet but the standing bet on your own keeper.")),
    ...(s.orderLog.length ? [panel("What the readers did", h("ul", s.orderLog.slice(-8).reverse().map((l) => h("li", h("span.pg-dim", `${when(ctx, l.era, l.shift)}.  `), l.text))))] : []),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The town's book

function townTab(ctx: Ctx): HTMLElement[] {
  const st = ctx.state, s = R.slice(ctx);
  const book = R.townBook(ctx);
  const n = book.reduce((a, x) => a + x.held.length, 0);
  const asks = s.asks.filter((a) => a.era === st.clock.era);
  const out: HTMLElement[] = [];
  if (asks.length || R.schoolOpen(st)) {
    out.push(panel("Asks to sit beside",
      R.schoolOpen(st) ? note("The school's rule: a holder may sit beside a neighbour's practical for one of a trade's first two tickets, once a week. They pass it. It pays you nothing; your name goes beside theirs in the Register.")
        : note("The town has no school. A holder sits beside a practical only under its rule."),
      asks.length ? h("ul", asks.map((a) => {
        const t = R.ticket(a.ticket);
        return h("li", `${nameOf(ctx, a.who)} sits ${t ? R.short(t) : a.ticket} this week and asks you to sit beside. `,
          button("Sit beside", () => act(ctx, () => R.sitBeside(ctx, a.who), `${nameOf(ctx, a.who)} passed.`), { tone: "go", disabled: !R.schoolOpen(st) || !t || !R.holds(st, t.id) }));
      })) : h("p.pg-dim", "Nobody has asked this week.")));
  }
  const standable = R.TICKETS.filter((t) => !t.given && R.holders(ctx, t.id).length && !(R.holds(st, t.id) && R.carried(s, t.trade)));
  out.push(panel("Standing by",
    note("A neighbour who holds a ticket can stand by you for a shift. Until the whistle their ticket is in force for you as if it were on your book. One neighbour a shift, each neighbour once a week. It costs nothing and pays them nothing."),
    standable.length ? h("ul", standable.slice(0, 12).map((t) => {
      const hs = R.holders(ctx, t.id);
      return h("li", h("b", R.short(t)), `: held by ${hs.slice(0, 4).map((r) => r.name).join(", ")}${hs.length > 4 ? ` and ${hs.length - 4} more` : ""}. `, neighbourButton(ctx, t) ?? h("span.pg-dim", R.canAsk(ctx, t.id).why));
    })) : h("p.pg-dim", "Nobody in the town holds a ticket you do not carry.")));
  out.push(panel(`The town's book (${n} ${n === 1 ? "ticket" : "tickets"} among ${book.length} residents)`,
    h("div.pg-scroll", table(["Resident", "Crew", "Held", "Working toward"], book.map(({ r, held, toward }) => [
      r.name, ctx.crew(r.crewId)?.name ?? "", held.length ? held.map((t) => R.short(t)).join(", ") : h("span.pg-dim", "none"), toward ? R.short(toward) : h("span.pg-dim", "nothing"),
    ])))));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Plates, patterns and entries: what you bring up from below, given to a neighbour

let chosen: string | null = null;
function neighbourList(ctx: Ctx): { id: string; name: string; mate: boolean; lit: boolean }[] {
  const st = ctx.state;
  return st.residents.filter((r) => !r.isPlayer && r.id !== "you").map((r) => ({ id: r.id, name: r.name, mate: r.crewId === st.player.crewId, lit: ctx.lampLit(r.id) }))
    .sort((a, b) => Number(b.mate) - Number(a.mate) || Number(b.lit) - Number(a.lit) || a.name.localeCompare(b.name));
}
function giftForms(ctx: Ctx, to: string): HTMLElement[] {
  const st = ctx.state, p = st.player, name = nameOf(ctx, to);
  const out: HTMLElement[] = [];
  // A plate.
  // The deeds to cast for, only while a plate can be cast: once one is cast the list goes and the form says so.
  const pc = R.plateChoices(ctx, "you", to);
  const plateBody: (HTMLElement | null)[] = [
    note(`${R.PLATE_BRASS} brass, one a week. Cast for a deed of ${name}'s in this era's log and fixed on ${name}'s mantelpiece with both names and the deed. A crew-mate has one from you once an era at most. It pays nothing and buys nothing.`),
  ];
  if (pc.cast) plateBody.push(h("p.go-text", `Cast ${when(ctx, pc.cast.era, pc.cast.shift)} for ${nameOf(ctx, pc.cast.to)}, for the deed: ${pc.cast.deed}`));
  if (pc.why) plateBody.push(h("p.pg-dim", pc.why));
  else if (!pc.deeds.length) plateBody.push(h("p.pg-dim", `Nothing of ${name}'s is in this era's log yet.`));
  else plateBody.push(h("ul.pg-deeds", pc.deeds.map((d) => h("li", h("span.pg-dim", `${when(ctx, st.clock.era, d.shift)}.  `), d.text, " ",
    button("Cast a plate for this", () => act(ctx, () => R.castPlate(ctx, "you", to, d.key), `A brass plate is cast for ${name}.`), { title: `${R.PLATE_BRASS} brass` })))));
  out.push(h("div.pg-t", h("div.pg-head", h("span.pg-name", "A brass plate"), tag(`${R.PLATE_BRASS} brass`, "note")), ...plateBody));
  // A pattern.
  const patWhy = R.canPattern(ctx, "you", to);
  const already = R.patternsHeld(ctx, to).find((x) => x.from === "you");
  out.push(h("div.pg-t", h("div.pg-head", h("span.pg-name", "A pattern"), tag(`${R.PATTERN_TAPE} tape`, "note")),
    note(`A copy of ${p.bot.name}'s build and rule card as they stand now. ${name} may read it and fight it in trials at the bench, and may never field it. Whoever holds it can learn your machine at the bench.`),
    already ? h("p.pg-dim", `${name} holds your pattern of ${already.machine.name}, cut ${when(ctx, already.era, already.shift)}. A new one replaces it.`) : null,
    h("div.pg-btns", button(`Cut a pattern of ${p.bot.name} for ${name}`, () => act(ctx, () => R.givePattern(ctx, "you", to), `A pattern is cut for ${name}.`), { disabled: !!patWhy, title: patWhy ?? `${R.PATTERN_TAPE} tape` }),
      patWhy ? h("span.pg-dim", patWhy) : null)));
  // An entry.
  const t = R.entryFor(ctx, to), entWhy = R.canEntry(ctx, "you", to), rb = R.resBook(ctx, to);
  const entered = rb.entry ? R.ticket(rb.entry.ticket) : undefined;
  out.push(h("div.pg-t", h("div.pg-head", h("span.pg-name", "An entry"), tag(t ? R.feeText(t.fee) : "brass", "note")),
    note(`The brass fee for ${name}'s first or second practical in a trade, one a week. The ticket records "entered by ${p.name}". Nothing else passes between you.`),
    entered ? h("p.pg-dim", `${name} is entered for ${R.short(entered)}${rb.entry!.by === to ? ", on a fee of their own" : `, by ${nameOf(ctx, rb.entry!.by)}`}.`) : null,
    t ? h("p", `${name} works toward ${R.title(t)}. ${t.practical.task}`) : null,
    h("div.pg-btns", t ? button(`Enter ${name} for ${R.short(t)}, ${R.feeText(t.fee)}`, () => act(ctx, () => R.payEntry(ctx, "you", to), `${name} is entered for ${R.short(t)}.`), { tone: "go", disabled: !!entWhy, title: entWhy ?? R.feeText(t.fee) }) : null,
      entWhy ? h("span.pg-dim", entWhy) : null)));
  return out;
}
function patternCard(ctx: Ctx, pt: R.Pattern): HTMLElement {
  return h("div.pg-t", h("div.pg-head", h("span.pg-name", `${pt.machine.name}, ${nameOf(ctx, pt.from)}'s pattern`), h("span.pg-dim", `cut ${when(ctx, pt.era, pt.shift)}`), tag("never fielded", "dim")),
    h("ul.pg-card", pt.card.map((l) => h("li", l))),
    h("div.pg-btns", button(`Run a trial against it, ${R.TRIAL_CHARGE} charge`, () => {
      const r = R.trialPattern(ctx, pt.id);
      if (typeof r === "string") { toast(r, "bad"); return; }
      toast(r.text, "good"); ctx.redraw();
    }, { title: "One bout at the bench. Nothing is posted and nothing rides on it." }), pt.trials ? h("span.pg-dim", `${pt.trials} ${pt.trials === 1 ? "trial" : "trials"} run`) : null));
}
function givenTab(ctx: Ctx): HTMLElement[] {
  const st = ctx.state, s = R.slice(ctx), p = st.player;
  R.seenGiven(ctx);
  const list = neighbourList(ctx);
  if (chosen && !list.some((x) => x.id === chosen)) chosen = null;
  chosen ??= list.find((x) => x.lit)?.id ?? list[0]?.id ?? null;
  const wk = st.clock.era * 100 + ctx.week();
  const out: HTMLElement[] = [
    grid(h("div.paper.pg-form", h("div.pg-form-title", "Given from below. Form T.4"), facts([
      ["In hand", `${p.brass} brass, ${p.punchTape} tape`],
      ["A brass plate this week", s.lastWeek["plate:you"] === wk ? "cast" : "not yet"],
      ["An entry this week", s.lastWeek["entry:you"] === wk ? "paid" : "not yet"],
      ["On your mantelpiece", String(R.mantelpiece(ctx, "you").length)],
      ["Patterns you hold", String(R.patternsHeld(ctx, "you").length)],
    ])), h("div",
      note("What you bring up from below you may spend on the town or on a neighbour, never against one: a brass plate, a pattern or a neighbour's entry. Nothing bought with brass or tape goes into a hearing."),
      note("Credits never pass from purse to purse."))),
  ];
  if (!list.length) { out.push(panel("A neighbour", h("p.pg-dim", "Every other house in the town is to let."))); return out; }
  const pick = h("div.pg-opts", list.map((x) => {
    const b = button(`${x.name}${x.mate ? ", your crew" : ""}`, () => { chosen = x.id; ctx.redraw(); }, { title: x.lit ? "Lamp lit." : "Lamp out." });
    if (x.id === chosen) b.classList.add("on");
    if (!x.lit) b.classList.add("pg-out");
    return b;
  }));
  out.push(panel("A neighbour", pick));
  if (chosen) out.push(panel(`For ${nameOf(ctx, chosen)}`, giftForms(ctx, chosen)));
  const mine = R.mantelpiece(ctx, "you"), pats = R.patternsHeld(ctx, "you");
  out.push(panel("Your mantelpiece",
    mine.length ? h("ul", mine.map((pl) => h("li", h("b", "A brass plate. "), `Cast by ${nameOf(ctx, pl.from)}, ${when(ctx, pl.era, pl.shift)}. For the deed: ${cap(pl.deed)}`)))
      : h("p.pg-dim", "No brass plates yet. A neighbour casts one for a deed of yours in the log."),
    note("A brass plate is an article on the mantelpiece. It is kept, and the Offices hatch does not buy it.")));
  out.push(panel("Patterns you hold", pats.length ? h("div", pats.map((pt) => patternCard(ctx, pt))) : h("p.pg-dim", "None. A neighbour may cut you a pattern of their machine.")));
  const mineLog = s.gifts.filter((g) => g.from === "you" || g.to === "you").slice(-10).reverse();
  if (mineLog.length) out.push(panel("Given and received", h("ul", mineLog.map((g) => h("li", h("span.pg-dim", `${when(ctx, g.era, g.shift)}.  `), cap(g.text))))));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------

export function mount(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  css();
  if (sub === "demo" && /[?&]fresh/.test(location.search)) R.setupDemo(ctx);
  const arrived = sub !== lastSub;
  if (arrived) {
    lastSub = sub;
    tab = sub === "orders" ? "orders" : sub === "town" ? "town" : sub === "given" ? "given" : "book";
    // "#progress/given.<resident id>" opens the page with that neighbour chosen.
    if (sub?.startsWith("given.")) { tab = "given"; chosen = sub.slice(6); }
  }
  R.poll(ctx);
  if (tab === "book") R.seen(ctx);
  const tabBtn = (id: Tab, label: string) => {
    const b = button(label, () => { tab = id; ctx.redraw(); });
    if (tab === id) b.classList.add("on");
    return b;
  };
  const office = [
    h("p.pg-lede", "Tickets are certificates of competency, kept through the Audit. Each is struck when you pass its practical in the place itself. Standing orders run from the tape readers in your yard."),
    h("div.pg-tabs", tabBtn("book", "Your book"), tabBtn("orders", `Tape readers (${R.readersUsed(ctx)} of ${R.READERS})`), tabBtn("town", "The town's book"),
      tabBtn("given", `Brass plates, patterns, entries${R.slice(ctx).news.length ? ` (${R.slice(ctx).news.length} new)` : ""}`)),
    ...(tab === "book" ? bookTab(ctx) : tab === "orders" ? readersTab(ctx) : tab === "town" ? townTab(ctx) : givenTab(ctx)),
  ];
  // Until the resident has something here (their first brass or tape), the office is one line and one closed row.
  if (!R.anythingHere(ctx) && !sub) {
    el.append(h("h2", "The ticket office"),
      h("p.pg-lede", "A ticket is entered for with brass, and you hold none yet. Brass comes up from the Deep."),
      fold("The tickets, and what each practical asks", office));
    return;
  }
  el.append(h("h2", "The ticket office"), ...office);
  const target = arrived && tab === "book" && sub && (R.OPERATOR as string[]).concat("foreman").includes(sub) ? el.querySelector(`#pg-${sub}`) : null;
  if (!target) return;
  const timer = setTimeout(() => target.scrollIntoView({ block: "start" }), 0);
  return () => clearTimeout(timer);
}
