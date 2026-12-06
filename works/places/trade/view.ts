/**
 * The Trade screen under the day sheet: the sheet with your row and your crew's, three offers for the open box, the
 * whole board one press away, what your last postings did, the works plan, wants, favours and gifts, the schedule.
 */
import { GOODS, GOOD_LABEL, SHIFTS_PER_ERA, type Ctx, type Good, type WorksLine } from "../../core/types";
import { button, facts, grid, h, note, panel, table, tag, toast } from "../../ui/kit";
import {
  BIN_CAP, CARTER_WAIT, DOCK_CAP, EAT_EVERY, FAVOURS_HELD_MAX, FAVOURS_OWED_MAX, FEED, FEED_ADDS, NTH, OUT_FED, OUT_UNFED, GATE_CARRIAGE, GIFT_WEEK, HOLD, PREMIUM_START, RATE_MAX, RATE_MIN, RECIPE, RAW, SHORT_PREMIUMS, STEP, TOLL, WELLS_CAP,
  boxHead, callIn, callPlace, callText, companyOffers, crewName, crewNeighbour, districts, gateBuy, gatePay, giftRoom, givenThisWeek, giveCrates, guardOffers,
  heldBy, homeDistrict, junctions, mayCarry, nameOf, open, ordinal, owedBy, postOffer, postWant, rate, ratesEarly, setupDemo, sheetRows, slice, standingBy, stocktakeOn, stockText,
  storeCap, storeTotal, threeOffers, townOffer, wantPriceFor, wellsDistrict, whoName, alight, hoardOf,
  type Offer, type Service, type TradeSlice,
} from "./rules";

let box: number | null = null;
let board = false;
let lastSub: string | undefined = "\u0000";
const giftTo: { who?: string; good?: Good } = {};

const CSS = `
.tr-sheet{font:13px/1.45 var(--mono);background:var(--paper);color:var(--paper-ink);padding:12px 14px;border-radius:3px;overflow-x:auto}
.tr-sheet .hd{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-weight:600;margin-bottom:8px}
.tr-sheet table{border-collapse:collapse;width:100%;min-width:420px}
.tr-sheet th{text-align:left;font-weight:600;padding:2px 8px 4px 0;letter-spacing:.04em}
.tr-sheet td{padding:3px 8px 3px 0;vertical-align:top;white-space:nowrap}
.tr-sheet td.who{width:70px;font-weight:600}
.tr-box{font:13px var(--mono);background:none;border:1px dashed var(--paper-ink);color:var(--paper-ink);border-radius:2px;padding:0 6px;cursor:pointer}
.tr-box.on{background:var(--paper-ink);color:var(--paper)}
.tr-off{font:11px var(--mono);background:none;border:1px solid var(--paper-ink);border-radius:2px;color:var(--paper-ink);opacity:.6;cursor:pointer;padding:0 4px;margin-left:6px}
.tr-offers{margin-top:10px;border-top:1px solid var(--paper-ink);padding-top:8px}
.tr-offers .o{display:grid;grid-template-columns:110px 1fr auto;gap:4px 10px;align-items:start;margin:4px 0}
.tr-offers .o b{letter-spacing:.06em}
.tr-offers .btn{padding:2px 10px;font-size:12px;background:var(--paper-ink);color:var(--paper);border-color:var(--paper-ink)}
.tr-offers .btn:disabled{opacity:.35}
.tr-link{font:13px var(--mono);background:none;border:none;color:var(--paper-ink);text-decoration:underline;cursor:pointer;padding:0 4px}
@media (max-width:700px){.tr-offers .o{grid-template-columns:1fr}}
.tr-map{display:flex;gap:0;overflow-x:auto;align-items:stretch;padding-bottom:4px}
.tr-col{flex:1 1 0;min-width:170px;background:#0c1a16;border:1px solid var(--line);border-radius:5px;padding:8px}
.tr-col h4{margin:0 0 4px;font:13px var(--mono);letter-spacing:.08em;text-transform:uppercase;display:flex;gap:6px;align-items:center;justify-content:space-between}
.tr-junc{flex:0 0 54px;display:flex;flex-direction:column;align-items:center;justify-content:center;font:10.5px/1.3 var(--mono);color:var(--dim);text-align:center;position:relative}
.tr-junc:before{content:"";position:absolute;left:0;right:0;top:50%;border-top:2px dashed var(--line);z-index:0}
.tr-junc span{background:var(--bg2);position:relative;z-index:1;padding:2px 3px;border-radius:3px}
.tr-junc.held span{color:var(--amber)}
.tr-line{border:1px solid var(--line);border-radius:4px;padding:5px 6px;margin:6px 0}
.tr-line.mine{border-color:var(--good)} .tr-line.theirs{border-style:dashed}
.tr-line .hd{display:flex;justify-content:space-between;gap:6px;font:12px var(--mono);margin-bottom:3px}
.tr-mini{display:grid;grid-template-columns:62px 1fr 34px;gap:5px;align-items:center;font:10.5px var(--mono);color:var(--dim);margin:2px 0}
.tr-mbar{height:8px;background:#203a31;border-radius:2px;overflow:hidden}
.tr-mbar>i{display:block;height:100%;background:var(--green2)}
.tr-mbar.low>i{background:var(--red)} .tr-mbar.full>i{background:var(--amber)}
.tr-up{color:var(--good)} .tr-down{color:var(--red)} .tr-dim{color:var(--dim)} .tr-red{color:var(--red)}
.tr-strike{text-decoration:line-through;color:var(--dim)}
.tr-sel{font:13px var(--mono);background:var(--bg3);color:var(--ink);border:1px solid var(--line);border-radius:4px;padding:3px 6px;max-width:100%}
.tr-rates td{font:12.5px var(--mono);white-space:nowrap}
.tr-make{font-size:10px;color:var(--dim);margin-left:3px}
.tr-rep{font:12.5px/1.5 var(--mono)}
`;
function ensureCss(): void {
  if (document.getElementById("trade-css")) return;
  const st = document.createElement("style");
  st.id = "trade-css"; st.textContent = CSS;
  document.head.append(st);
}
function mini(label: string, v: number, max: number): HTMLElement {
  const pct = Math.max(0, Math.min(100, (100 * v) / max));
  const cls = v < max / 4 ? ".low" : v >= max ? ".full" : "";
  return h("div.tr-mini", h("span", label), h(`div.tr-mbar${cls}`, { title: `${v}/${max}` }, h("i", { style: { width: `${pct}%` } })), h("span", `${v}/${max}`));
}
function sel(value: string, opts: [string, string][], on: (v: string) => void): HTMLSelectElement {
  const s = h("select.tr-sel", { onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, opts.map(([v, label]) => h("option", { value: v }, label))) as HTMLSelectElement;
  s.value = value;
  return s;
}

export function mountTrade(el: HTMLElement, ctx: Ctx, sub?: string): void {
  ensureCss();
  const st = ctx.state, s = slice(ctx);
  if (sub !== lastSub) {
    lastSub = sub;
    if (sub === "demo" && s.demoAt === undefined && /[?&]fresh/.test(location.search)) { setupDemo(ctx); ctx.save(); }
    if (sub === "board") board = true;
    if (sub === "favours" || sub === "rates") setTimeout(() => document.getElementById(`trade-${sub}`)?.scrollIntoView({ behavior: "smooth" }), 60);
  }
  const boxes = ctx.boxes();
  if (box === null || !boxes.includes(box)) box = boxes.find((at) => !ctx.posting("you", at)) ?? boxes[0]!;
  const redo = () => ctx.redraw();
  el.append(
    h("h2", "Trade"),
    note(`${ctx.when()}. Your machine does one job a shift. Each box on the day sheet holds one posting, settled at its whistle with everyone else's in the order of call. A posting costs no charge.`),
    ...(s.stocktakes ?? []).filter((t) => stocktakeOn(s, t.lineId, st.clock.shift) === t).map((t) => note(`STOCKTAKE posted by ${crewName(ctx, t.crew)} until ${ctx.when(t.until)}. ${stockText(ctx, t.lineId)}`)),
    daySheet(ctx, s, redo),
    lastPostings(ctx, s) ?? "",
    panel("Works plan", worksPlan(ctx, s)),
    grid(h("div", { id: "trade-favours" }, panel("Wants, favours and gifts", favoursPanel(ctx, s, redo))), h("div", panel("Your store", storePanel(ctx)), panel("The gate", gatePanel(ctx, s)))),
    h("div", { id: "trade-rates" }, panel("Schedule of rates", ratesTable(ctx, s))),
  );
}

// ---------------------------------------------------------------- the day sheet

function daySheet(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state, boxes = ctx.boxes(), at = box!;
  // The sheet is headed by the day of its first box (at 22.00 that is tomorrow), so the bare times under it read right.
  const day = ctx.when(Math.min(st.clock.shift + 1, SHIFTS_PER_ERA - 1)).split(", ");
  const c = callPlace(ctx, "you", at);
  const rows = sheetRows(ctx, "you").map((r) => h("tr",
    h("td.who", r.name),
    ...r.boxes.map((b) => h("td", r.who === "you"
      ? (b.posting
        ? h("span", b.posting.label, b.posting.by === "trade" || b.posting.by === "town" ? h("button.tr-off", { title: "Take it off the sheet", onclick: () => { ctx.unpost("you", b.at); box = b.at; redo(); } }, "x") : null)
        : h(`button.tr-box${b.at === at ? ".on" : ""}`, { onclick: () => { box = b.at; redo(); } }, "open"))
      : (b.posting ? b.posting.label : ".")))));
  const open = !ctx.posting("you", at);
  const three = threeOffers(ctx);
  const post = (o: Offer | undefined) => o ? button("Post", () => { const r = postOffer(ctx, "you", at, o); toast(r.ok ? `Posted for ${boxHead(ctx, at)}: ${o.posting.label}.` : r.why ?? "Refused", r.ok ? "good" : "bad"); if (r.ok) box = null; redo(); }, { disabled: !open }) : h("span", "");
  const line = (who: string, o: Offer | undefined, none: string) => h("div.o", h("b", who), h("span", o ? o.text : none), post(o));
  const offers = h("div.tr-offers",
    h("div", h("b", `FOR ${boxHead(ctx, at)}, ${open ? "ONE OF" : "THE BOX IS TAKEN"}`)),
    line("THE COMPANY", three.company, "No waybill within reach."),
    line("THE TOWN", three.town, "The town asks nothing of this whistle."),
    line(three.crew?.asker === "neighbour" ? "A NEIGHBOUR" : "YOUR CREW", three.crew, "Your crew and your neighbours ask nothing."),
    h("div.o", h("b", "OR"), h("span",
      h("button.tr-link", { onclick: () => { board = !board; redo(); } }, board ? "close the whole board" : "the whole board"), " | ",
      h("button.tr-link", { onclick: () => ctx.go("deep") }, "go below"), " | ",
      h("button.tr-link", { onclick: () => ctx.go("offices") }, "the Offices")), h("span", "")),
    board ? wholeBoard(ctx, at, open, redo) : null,
  );
  return h("div.tr-sheet",
    h("div.hd", h("span", `DAY SHEET | ${day[2]?.split(" ")[0] ?? ""}, ${day[1] ?? ""}`), h("span", `You are ${ordinal(c.place)} of ${c.of} on the call at ${boxHead(ctx, at)}`)),
    h("table", h("tr", h("th", ""), ...boxes.map((b) => h("th", boxHead(ctx, b)))), ...rows),
    offers,
  );
}
function wholeBoard(ctx: Ctx, at: number, open: boolean, redo: () => void): HTMLElement {
  const groups: [string, Offer[]][] = [
    ["THE COMPANY", companyOffers(ctx)],
    ["YOUR CREW AND NEIGHBOURS", crewNeighbour(ctx, "you")],
    ["THE TOWN", [...(townOffer(ctx) ? [townOffer(ctx)!] : []), ...guardOffers(ctx, "you")]],
  ];
  return h("div", ...groups.map(([title, list]) => h("div", { style: { marginTop: "8px" } }, h("div", h("b", title)),
    list.length ? list.map((o) => h("div.o", h("span", ""), h("span", o.text), button("Post", () => { const r = postOffer(ctx, "you", at, o); toast(r.ok ? `Posted: ${o.posting.label}.` : r.why ?? "Refused", r.ok ? "good" : "bad"); if (r.ok) box = null; redo(); }, { disabled: !open })))
      : h("div.o", h("span", ""), h("span", "Nothing."), h("span", "")))));
}
function lastPostings(ctx: Ctx, s: TradeSlice): HTMLElement | null {
  if (!s.mine.length) return null;
  const st = ctx.state;
  const rows = s.mine.slice(0, 6).map((d) => [ctx.when(((d.at % 168) + 168) % 168).split(", ").slice(2).join(" "), `${st.player.bot.name} ${d.label}${d.note ? ` (${d.note})` : ""}`, `${ordinal(d.place)}`, d.net ? `${d.net} cr` : ""]);
  return panel("Your postings, as settled", table(["Whistle", "What it did", "Call", "Paid"], rows), note(`The roll is called one name further down at each whistle: a contested waybill goes to the earlier name and the other is paid the bin's next waybill, or ${GATE_CARRIAGE} cr of carriage at the gate.`));
}

// ---------------------------------------------------------------- the works plan

function worksPlan(ctx: Ctx, s: TradeSlice): HTMLElement {
  const st = ctx.state, me = st.player.crewId, ds = districts(st), js = junctions(st), home = homeDistrict(st, me);
  const cols: HTMLElement[] = [h("div.tr-col", h("h4", "The gate", tag("crusher", "dim")), RAW.map((g) => mini(GOOD_LABEL[g], s.gate[g] ?? 0, 60)),
    h("div.tr-mini", h("span", "made"), h("span", GOODS.filter((g) => !RAW.includes(g)).map((g) => `${GOOD_LABEL[g].slice(0, 4)} ${s.gate[g] ?? 0}`).join("  ")), h("span", "")))];
  ds.forEach((d, i) => {
    if (i > 0) { const j = js[i - 1]!; cols.push(h(`div.tr-junc${j.holder ? ".held" : ""}`, h("span", `${j.a}|${j.b}`, h("br"), j.holder ? crewName(ctx, j.holder) : "open", h("br"), j.holder ? `${TOLL} cr a crate` : "no toll"))); }
    else cols.push(h("div.tr-junc", h("span", "gate", h("br"), "road")));
    cols.push(h("div.tr-col", h("h4", `District ${d}`, d === home ? tag("your yard", "good") : null),
      st.lines.filter((l) => l.district === d).map((l) => lineCard(ctx, s, l)),
      d === wellsDistrict(st) ? h("div.tr-line", h("div.hd", h("span", "Brine wells"), tag("Company", "dim")), mini("coolant", s.wells, WELLS_CAP)) : null));
  });
  return h("div", h("div.tr-map", cols), note(`A line makes ${OUT_FED} crates a shift fed and ${OUT_UNFED} unfed, and eats a crate of each input every ${NTH[EAT_EVERY] ? `${NTH[EAT_EVERY]} ` : ""}shift fed: a hold of feed keeps it fed ${(EAT_EVERY * HOLD) / FEED} shifts and adds ${FEED_ADDS} crates. A dock holds ${DOCK_CAP} and a full dock stops its line; a bin holds ${BIN_CAP}. A crate on your crew's dock belongs to whoever's machine carries it off, and only a member whose lamp is lit carries from it.`));
}
function lineCard(ctx: Ctx, s: TradeSlice, l: WorksLine): HTMLElement {
  const st = ctx.state, me = st.player.crewId, ls = s.lines[l.id]!, mine = l.holder === me;
  const stray = (st.strays ?? []).find((x) => x.lineId === l.id && x.level === 0);
  return h(`div.tr-line${mine ? ".mine" : l.holder ? ".theirs" : ""}`,
    h("div.hd", h("span", `${l.id} ${GOOD_LABEL[l.good]}`), mine ? tag("yours", "good") : l.holder ? tag(crewName(ctx, l.holder), "note") : tag("Company", "dim")),
    mini("dock", ls.dock, DOCK_CAP),
    RECIPE[l.good].map((g) => mini(`bin ${GOOD_LABEL[g].slice(0, 7)}`, ls.bin[g] ?? 0, BIN_CAP)),
    stray ? h("div.tr-mini", h("span.tr-red", "stray"), h("span", `${stray.name} ${(ls.guardUntil ?? -1) > st.clock.shift ? "kept off by a guard" : "eats half"}, holds ${hoardOf(stray)}`), h("span", "")) : null,
    alight(st, l.id) ? h("div.tr-mini", h("span.tr-red", "fire"), h("span", "alight after a hearing: makes half"), h("span", "")) : null,
    mine && !mayCarry(ctx, l, "you") ? h("div.tr-mini", h("span", ""), h("span", "your lamp is out"), h("span", "")) : null,
  );
}

// ---------------------------------------------------------------- wants, favours, gifts

function favoursPanel(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state, me = st.player.crewId, shift = st.clock.shift;
  const held = s.favours.filter((f) => f.heldBy === "you" && open(f));
  const owe = s.favours.filter((f) => open(f) && (f.owedBy === "you" || (f.owedBy !== "you" && ctx.resident(f.owedBy)?.crewId === me)) && f.heldBy !== "you");
  const heldRows = held.map((f) => [whoName(ctx, f.owedBy), f.earned,
    f.call ? h("span", `Called: ${callText(ctx, f)}, by ${ctx.when(f.call.due)}`, f.red ? [" ", tag("in red", "bad")] : null, f.frozen !== undefined ? [" ", tag("frozen", "dim")] : null)
      : f.frozen !== undefined ? h("span.tr-dim", `Frozen: ${nameOf(ctx, f.owedBy)}'s lamp is out`)
      : h("span", (["haul", "guard"] as Service[]).map((sv) => button(sv === "haul" ? "Call: a hold of feed" : "Call: a guard", () => { const e = callIn(ctx, f.id, sv); toast(e ?? `Called in. ${nameOf(ctx, f.owedBy)} has a week, and it takes one posting.`, e ? "bad" : "good"); redo(); })))]);
  const oweRows = owe.map((f) => [f.owedBy === "you" ? "you" : nameOf(ctx, f.owedBy), whoName(ctx, f.heldBy), f.earned,
    f.call ? h("span", `${callText(ctx, f)}, by ${ctx.when(f.call.due)}`, f.red ? [" ", tag("in red", "bad")] : null, f.frozen !== undefined ? [" ", tag("frozen", "dim")] : null) : h("span.tr-dim", "not called")]);
  const holding = st.lines.filter((l) => l.holder === me);
  const mineWants = s.wants.filter((w) => w.who === "you" && w.got < w.qty && w.until > shift);
  const ask = holding.flatMap((l) => RECIPE[l.good].map((g) => h("div", `${l.id} ${GOOD_LABEL[g]} (bin ${s.lines[l.id]!.bin[g] ?? 0} of ${BIN_CAP}): `,
    button("for a favour", () => { const e = postWant(ctx, l.id, g, true); toast(e ?? "Posted at the gate. Whoever carries it, you owe a posting.", e ? "bad" : "good"); redo(); }),
    " ", button(`for ${wantPriceFor(s, l, g)} cr`, () => { const e = postWant(ctx, l.id, g, false); toast(e ?? "Posted. The credits are put up with the Company and come back if it lapses.", e ? "bad" : "good"); redo(); }))));
  // A gift: up to three holds a week to residents outside your crew, and no limit to a crew-mate.
  const outside = st.residents.filter((r) => !r.isPlayer);
  const goods = GOODS.filter((g) => (st.player.store[g] ?? 0) > 0);
  const left = GIFT_WEEK - givenThisWeek(ctx, "you");
  if (!giftTo.who || !outside.some((r) => r.id === giftTo.who)) giftTo.who = outside.find((r) => r.crewId !== me)?.id ?? outside[0]?.id;
  if (!giftTo.good || !goods.includes(giftTo.good)) giftTo.good = goods[0];
  const room = giftTo.who ? Math.min(giftRoom(ctx, "you", giftTo.who), st.player.store[giftTo.good ?? "grit"] ?? 0) : 0;
  const gifts = s.gifts.slice(-6).reverse().map((x) => h("div", { style: { font: "12px var(--mono)" } }, `${x.from === "you" ? st.player.name : nameOf(ctx, x.from)} gave ${x.to === "you" ? st.player.name : nameOf(ctx, x.to)} ${x.n} ${GOOD_LABEL[x.good]}`));
  const ledger = s.favours.slice(-10).reverse().map((f) => h(`div${!open(f) ? ".tr-strike" : f.red ? ".tr-red" : ""}`, { style: { font: "12px var(--mono)" } },
    `${f.owedBy === "you" ? (st.player.name === "you" ? "You owe" : `${st.player.name} owes`) : `${nameOf(ctx, f.owedBy)} owes`} ${f.heldBy === "you" ? st.player.name : nameOf(ctx, f.heldBy)}: ${f.earned}${f.call ? `; called for ${callText(ctx, f)}` : ""}${f.paid ? `; paid by ${f.paidBy === "you" ? st.player.name : nameOf(ctx, f.paidBy ?? "")}${f.gift ? ", a gift" : ""}` : ""}${f.lapsed ? `; lapsed at the Audit of Era ${f.lapsed}` : ""}`));
  return h("div",
    facts([["You hold", `${heldBy(s, "you")} of ${FAVOURS_HELD_MAX}`], ["You owe", `${owedBy(s, "you", shift)} of ${FAVOURS_OWED_MAX}`]]),
    h("h4", "Held by you"), heldRows.length ? table(["Owed by", "For", ""], heldRows) : note("None. Carry on a neighbour's want marked for a favour."),
    h("h4", "Owed by you and your crew"), oweRows.length ? table(["Owed by", "To", "For", ""], oweRows) : note("Nothing owed."),
    owe.some((f) => f.call) ? note("A called favour is one posting: it is among your crew's offers on the day sheet. A crew-mate's you may pay for them, as a gift.") : null,
    holding.length ? h("div", h("h4", "Post a want"), ...ask, mineWants.length ? note(`Open: ${mineWants.map((w) => `${w.lineId} ${GOOD_LABEL[w.good]}, ${w.favour ? "a favour" : `${w.price} cr`}, to ${ctx.when(w.until).split(", ").slice(2).join(" ")}`).join("; ")}.`) : null) : null,
    h("h4", "Give"),
    outside.length && goods.length ? h("div", sel(giftTo.who ?? "", outside.map((r) => [r.id, whoName(ctx, r.id)]), (v) => { giftTo.who = v; redo(); }), " ",
      sel(giftTo.good ?? "", goods.map((g) => [g, `${GOOD_LABEL[g]} (${st.player.store[g]})`]), (v) => { giftTo.good = v as Good; redo(); }), " ",
      button(`Give ${Math.max(1, Math.min(HOLD, room))}`, () => { const e = giveCrates(ctx, "you", giftTo.who!, giftTo.good!, Math.min(HOLD, room)); toast(e ?? "Given. The docket records it.", e ? "bad" : "good"); redo(); }, { disabled: room <= 0 }))
      : note(goods.length ? "Nobody else lives in town." : "Your store is empty."),
    note(`You may give ${GIFT_WEEK} crates a week, three holds, to residents outside your crew, ${Math.max(0, left)} left this week, and any number to a crew-mate. A crates slip answered is a gift by the same rule. Credits are never given.`),
    gifts.length ? h("div", gifts) : null,
    h("h4", "The ledger"), ledger.length ? h("div", ledger) : note("Empty."),
    note(`A favour is a posting owed by the resident who asked for the help. You owe ${FAVOURS_OWED_MAX} at most, counting any asked for and not yet answered, and hold ${FAVOURS_HELD_MAX}. A called favour is due within a week; a missed one stands in red and its debtor may ask no favour until it is paid. While a debtor's lamp is out the debt is frozen, and it lapses at the Audit if the lamp is still out. A debt is never signed over to a third resident. A stamp is thanks and buys nothing. The Company's carters fill a want for credits that has stood ${CARTER_WAIT} whistles untaken, never sooner.`),
  );
}

// ---------------------------------------------------------------- store, gate, schedule

function storePanel(ctx: Ctx): HTMLElement {
  const st = ctx.state, cap = storeCap(st), tot = storeTotal(st);
  const rows = GOODS.filter((g) => (st.player.store[g] ?? 0) > 0).map((g) => [GOOD_LABEL[g], String(st.player.store[g])]);
  return h("div", note(`${tot} of ${cap} crates.`), rows.length ? table(["Good", "Crates"], rows) : note("Empty."),
    note("The wall and the train take their crates from this store. A crew posting can carry your crew's crates home to it; the town's posting buys a hold at the gate."));
}
function gatePanel(ctx: Ctx, s: TradeSlice): HTMLElement {
  const st = ctx.state;
  return h("div", table(["Good", "Stock", "Pays", "Sells"], GOODS.map((g) => [GOOD_LABEL[g], String(s.gate[g] ?? 0), String(gatePay(st, s, g)), String(gateBuy(st, s, g))])),
    note(`The Company buys any good at the gate and sells grit and coolant from the crusher and the wells. Carriage at the gate is always open, at ${GATE_CARRIAGE} cr a hold.`));
}
function ratesTable(ctx: Ctx, s: TradeSlice): HTMLElement {
  const st = ctx.state, ds = districts(st);
  const rows = GOODS.map((g) => [h("b", GOOD_LABEL[g]), ...ds.map((d) => {
    const now = rate(s, d, g), next = rate(s, d, g, "next"), why = s.rates.why[`${d}:${g}`];
    return h("span", { title: why ? `Next week: ${why}` : "" }, String(now), next !== now ? h(next > now ? "span.tr-up" : "span.tr-down", ` to ${next}`) : h("span.tr-dim", " ="), st.lines.some((l) => l.district === d && l.good === g) ? h("span.tr-make", "m") : null);
  }), h("span", `${gatePay(st, s, g)}/${gateBuy(st, s, g)}`)]);
  const early = s.rates.early;
  return h("div", table(["Good", ...ds, "Gate"], rows, { class: "tr-rates" }),
    note(`A crate's rate in each district this week, then next week's where it moves. A Company waybill pays a hold's rate at its bin and the premium, ${s.premium} cr a crate (${s.premiumWhy}), less what the Company reckons the crates cost where they are taken from; a bin with less than a hold in it prints a short waybill at ${SHORT_PREMIUMS === 2 ? "two" : SHORT_PREMIUMS} premiums. The gate column is what it pays, then what it sells at.`),
    early ? note(`In force: ${standingBy(st, "Reading Room")}. Week ${early.week}'s rates were posted a day early: ${early.moves.length ? early.moves.join("; ") : "no moves"}.`) : ratesEarly(st) ? note(`In force: ${standingBy(st, "Reading Room")}. The Clerk of Works posts the week after next's rates on Sunday at 06.00.`) : null,
    note(`A rate moves one step (${STEP} cr) at most once a fortnight, between ${RATE_MIN} and ${RATE_MAX} cr. Premium from ${PREMIUM_START} cr at the start of the era.`));
}
