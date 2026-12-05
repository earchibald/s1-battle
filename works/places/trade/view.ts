/** The Trade screen: the works plan, the run form, the board of wants, the schedule, the store, the run book, favours. */
import { GOODS, GOOD_LABEL, type Ctx, type Good, type WorksLine } from "../../core/types";
import { bar, button, facts, grid, h, note, panel, table, tag, toast } from "../../ui/kit";
import {
  BIN_CAP, CHARGE_BASE, DOCK_CAP, FAVOURS_HELD_MAX, FAVOURS_OWED_PER_MEMBER, GUARD_CHARGE, HOLD, PREMIUM_START, RATE_MAX, RATE_MIN, RECIPE, RAW, SERVICE_LABEL, STEP, TOLL, WELLS_CAP,
  HIST, OWN_LOAD, SHORT_PREMIUMS, STOCKED_CUT, FEED, READERS, WANT_OVER, backtest, conditionRate, roadKey, sameRun, setSameRun, standingVerdict, steered, binCratePay, binState, candidateSpecs, crateWays, guardable, payChance, serviceWorth, stampedNeighbours, wallGoods, wantAt, wantPrice,
  FAVOUR_FOR_YOU, FAVOUR_PER_STAMP, STAMPS_COUNTED, hoardOf, lineById, stocktakeOn, stockText,
  alight, boardWants, callIn, callText, crewName, districts, doJob, fareCauses, gateBuy, gatePay, heldBy, homeDistrict, jobText, junctions, owedBy, payOwed,
  postFavourWant, quoteRun, rate, ratesEarly, runWorth, sendRun, setOff, setupDemo, slice, specLabel, srcLabel, standingBy, storeBonus, storeCap, storeTotal, wellsDistrict, whoName,
  type RunSpec, type Service, type TradeSlice,
} from "./rules";

const WORDS = ["none", "one", "two", "three", "four", "five", "six"];
let form: RunSpec ={ from: "store", good: "plate", crates: HOLD, to: "gate" };
let lastSub: string | undefined = "\u0000";
const callPick: Record<string, Service> = {};
const wallPick: Record<string, Good> = {};

const CSS = `
.tr-map{display:flex;gap:0;overflow-x:auto;align-items:stretch;padding-bottom:4px}
.tr-col{flex:1 1 0;min-width:178px;background:#0c1a16;border:1px solid var(--line);border-radius:5px;padding:8px}
@media (max-width:700px){.tr-col{min-width:228px}.tr-junc{flex-basis:44px}}
.tr-col h4{margin:0 0 4px;font:13px var(--mono);letter-spacing:.08em;text-transform:uppercase;display:flex;gap:6px;align-items:center;justify-content:space-between}
.tr-junc{flex:0 0 58px;display:flex;flex-direction:column;align-items:center;justify-content:center;font:10.5px/1.3 var(--mono);color:var(--dim);text-align:center;position:relative}
.tr-junc:before{content:"";position:absolute;left:0;right:0;top:50%;border-top:2px dashed var(--line);z-index:0}
.tr-junc span{background:var(--bg2);position:relative;z-index:1;padding:2px 3px;border-radius:3px}
.tr-junc.held span{color:var(--amber)}
.tr-line{border:1px solid var(--line);border-radius:4px;padding:5px 6px;margin:6px 0}
.tr-line.mine{border-color:var(--good)} .tr-line.theirs{border-style:dashed}
.tr-line .hd{display:flex;justify-content:space-between;gap:6px;font:12px var(--mono);margin-bottom:3px}
.tr-mini{display:grid;grid-template-columns:58px 1fr 52px;gap:5px;align-items:center;font:10.5px var(--mono);color:var(--dim);margin:2px 0}
.tr-mini button{font:10.5px var(--mono);background:none;border:1px solid var(--line);color:var(--ink);border-radius:3px;padding:0 4px;cursor:pointer}
.tr-mini button:disabled{opacity:.35;cursor:default}
.tr-mini button.tr-hot{border-color:var(--amber);color:var(--amber)} .tr-mini button.tr-cold{color:var(--dim)}
.tr-mini.tr-pick{outline:1px solid var(--amber);outline-offset:2px;border-radius:2px;background:#23301f}
.tr-ways td:nth-child(2){font:600 13px var(--mono);white-space:nowrap}
.tr-quote .tbl{margin:6px 0} .tr-quote .tbl td,.tr-quote .tbl th{color:var(--paper-ink)}
.tr-mbar{height:8px;background:#203a31;border-radius:2px;overflow:hidden}
.tr-mbar>i{display:block;height:100%;background:var(--green2)}
.tr-mbar.low>i{background:var(--red)} .tr-mbar.full>i{background:var(--amber)}
.tr-up{color:var(--good)} .tr-down{color:var(--red)} .tr-dim{color:var(--dim)}
.tr-sel{font:13px var(--mono);background:var(--bg3);color:var(--ink);border:1px solid var(--line);border-radius:4px;padding:4px 6px;max-width:100%}
.tr-form{display:grid;grid-template-columns:70px 1fr;gap:6px 10px;align-items:center;font:12px var(--mono);margin-bottom:10px}
.tr-form label{color:var(--dim);text-transform:uppercase;letter-spacing:.06em}
.tr-quote{background:var(--paper);color:var(--paper-ink);font:13px/1.5 var(--mono);padding:10px 12px;border-radius:3px;margin-bottom:8px}
.tr-quote b{font-weight:600}
.tr-strike{text-decoration:line-through;color:var(--dim)} .tr-red{color:var(--red)}
.tbl td .btn{padding:2px 6px;font-size:12px}
.tr-rates td{font:12.5px var(--mono);white-space:nowrap}
.tr-make{font-size:10px;color:var(--dim);margin-left:3px}
`;
function ensureCss(): void {
  if (document.getElementById("trade-css")) return;
  const st = document.createElement("style");
  st.id = "trade-css"; st.textContent = CSS;
  document.head.append(st);
}

function mini(label: string, v: number, max: number, act?: HTMLElement | null): HTMLElement {
  const pct = Math.max(0, Math.min(100, (100 * v) / max));
  const cls = v < max / 6 ? ".low" : v >= max - 10 ? ".full" : "";
  return h("div.tr-mini", h("span", label), h(`div.tr-mbar${cls}`, { title: `${v}/${max}` }, h("i", { style: { width: `${pct}%` } })), act ?? h("span", `${v}/${max}`));
}
/** Mark a row of the works plan as one end of the run on the form. */
function pick(on: boolean, row: HTMLElement): HTMLElement { if (on) row.classList.add("tr-pick"); return row; }
function sel(value: string, opts: [string, string, boolean?][], on: (v: string) => void): HTMLSelectElement {
  const s = h("select.tr-sel", { onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, opts.map(([v, label, dis]) => h("option", { value: v, disabled: !!dis }, label))) as HTMLSelectElement;
  s.value = value;
  return s;
}

export function mountTrade(el: HTMLElement, ctx: Ctx, sub?: string): void {
  ensureCss();
  const st = ctx.state, s = slice(ctx);
  const me = st.player.crewId;
  if (sub !== lastSub) {
    lastSub = sub;
    // The demo hands out lines and crates: only on an unsaved ?fresh visit (screenshots), never in a saved game.
    if (sub === "demo" && s.demoAt === undefined && /[?&]fresh/.test(location.search)) {
      setupDemo(ctx);
      if (s.book[0]) form = { ...s.book[0] };
      ctx.save();
    } else if (sub?.startsWith("want-")) {
      const w = boardWants(ctx).find((b) => b.id === sub.slice(5));
      if (w?.best) form = { ...w.best.spec };
      else if (w) form = { from: "store", good: w.good, crates: Math.min(HOLD, w.left), to: `bin:${w.lineId}` };
    } else if (sub?.startsWith("dock-")) {
      const l = st.lines.find((x) => x.id === sub.slice(5));
      if (l) form = { from: `dock:${l.id}`, good: l.good, crates: HOLD, to: "gate" };
    } else if (sub?.startsWith("fetch-")) {
      // "#trade/fetch-grit-9": the run form loaded with nine grit into your store, from the cheapest place that sells it.
      const [, good, n] = sub.split("-");
      if (GOODS.includes(good as Good)) form = fetchSpec(ctx, good as Good, Math.max(1, Math.min(HOLD, Number(n) || HOLD)));
    }
    // A first visit with an empty store: the best run on the board goes on the form, so the quote reads true and Send is one press away.
    if (form.from === "store" && storeTotal(st) === 0 && !s.runs.length) {
      const first = boardWants(ctx).find((w) => w.best && w.best.q.charge <= st.player.charge) ?? boardWants(ctx).find((w) => w.best);
      if (first?.best) form = { ...first.best.spec };
    }
    if (sub === "favours" || sub === "rates" || sub === "book") setTimeout(() => document.getElementById(`trade-${sub}`)?.scrollIntoView({ behavior: "smooth" }), 60);
  }
  const redo = () => ctx.redraw();
  const fares = fareCauses(ctx);

  el.append(
    h("h2", "Trade"),
    note(`${ctx.when()}. A Company bin pays the district's rate and a premium of ${s.premium} cr (${s.premiumWhy}), more when it is short and less when it is stocked. Charge ${st.player.charge}/${st.player.chargeMax}; a run costs ${setOff(ctx)} charge to set off, 1 for each hall inside a district, and 3 for each district crossed.`),
    ...(fares.length && setOff(ctx) < CHARGE_BASE ? [note(`In force: ${fares.join(" and ")}. A run sets off from your yard for ${setOff(ctx)} charge, not ${CHARGE_BASE}.`)] : []),
    ...(s.stocktakes ?? []).filter((t) => stocktakeOn(s, t.lineId, st.clock.shift) === t).map((t) => note(`STOCKTAKE posted by ${crewName(ctx, t.crew)} until ${ctx.when(t.until)}. ${stockText(ctx, t.lineId)}${lineById(st, t.lineId)?.holder ? " Every hauler in the town reads this line's wants the shift they are posted while it stands." : ""}`)),
    panel("Works plan", worksPlan(ctx, s, redo)),
    grid(panel("Send a run", runForm(ctx, s, redo)), panel("Board of wants", wantsBoard(ctx, redo))),
    grid(h("div", { id: "trade-rates" }, panel("Schedule of rates", ratesTable(ctx, s))), h("div", panel("Your store", storePanel(ctx, redo)), panel("Gate market", gatePanel(ctx, s, redo)))),
    grid(h("div", { id: "trade-book" }, panel("Run book", runBook(ctx, s, redo))), h("div", { id: "trade-favours" }, panel("Favours", favoursPanel(ctx, s, redo)))),
  );
  void me;
}

// ---------------------------------------------------------------- the works plan

function worksPlan(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state, me = st.player.crewId;
  const ds = districts(st);
  const js = junctions(st);
  const home = homeDistrict(st, me);
  const cols: HTMLElement[] = [];
  cols.push(h("div.tr-col",
    h("h4", "The gate", tag("crusher", "dim")),
    RAW.map((g) => mini(GOOD_LABEL[g], s.gate[g] ?? 0, 300, h("button", { onclick: () => { form = { from: "gate", good: g, crates: HOLD, to: form.to.startsWith("bin:") ? form.to : "store" }; redo(); }, title: `Buy at ${gateBuy(st, s, g)} a crate` }, `buy ${gateBuy(st, s, g)}`))),
    h("div.tr-mini", h("span", "made"), h("span", GOODS.filter((g) => !RAW.includes(g)).map((g) => `${GOOD_LABEL[g].slice(0, 4)} ${s.gate[g] ?? 0}`).join("  ")), h("span", "")),
    note("Takes any of the goods at the gate rate. Company lines send their surplus here."),
  ));
  ds.forEach((d, i) => {
    if (i > 0) {
      const j = js[i - 1]!;
      cols.push(h(`div.tr-junc${j.holder ? ".held" : ""}`, h("span", `${j.a}|${j.b}`, h("br"), j.holder ? `${crewName(ctx, j.holder)}` : "open", h("br"), j.holder ? (j.holder === me ? "yours" : `${TOLL} cr a crate`) : "no toll")));
    } else cols.push(h("div.tr-junc", h("span", "gate", h("br"), "road")));
    const lines = st.lines.filter((l) => l.district === d);
    cols.push(h("div.tr-col",
      h("h4", `District ${d}`, d === home ? tag("your yard", "good") : null),
      lines.map((l) => lineCard(ctx, s, l, redo)),
      d === wellsDistrict(st) ? h("div.tr-line", h("div.hd", h("span", "Brine wells"), tag("Company", "dim")),
        mini("coolant", s.wells, WELLS_CAP, h("button", { onclick: () => { form = { from: "wells", good: "coolant", crates: HOLD, to: form.to.startsWith("bin:") ? form.to : "gate" }; redo(); }, title: `Buy at ${rate(s, d, "coolant")} a crate` }, `buy ${rate(s, d, "coolant")}`))) : null,
    ));
  });
  return h("div", h("div.tr-map", cols), note("Docks hold three shifts of output and a full dock stops its line. Bins hold three shifts of feed; a line short of a shift's feed makes half. A Company dock sells at the district's rate; a crew's dock serves that crew alone."));
}

function lineCard(ctx: Ctx, s: TradeSlice, l: WorksLine, redo: () => void): HTMLElement {
  const st = ctx.state, me = st.player.crewId, ls = s.lines[l.id]!;
  const mine = l.holder === me;
  const canDraw = l.holder === null || mine;
  const stray = (st.strays ?? []).find((x) => x.lineId === l.id && x.level === 0);
  const guarded = (ls.guardUntil ?? -1) > st.clock.shift;
  const stock = stocktakeOn(s, l.id, st.clock.shift);
  return h(`div.tr-line${mine ? ".mine" : l.holder ? ".theirs" : ""}`,
    h("div.hd", h("span", `${l.id} ${GOOD_LABEL[l.good]}`), mine ? tag("yours", "good") : l.holder ? tag(crewName(ctx, l.holder), "note") : tag("Company", "dim")),
    pick(form.from === `dock:${l.id}`, mini("dock", ls.dock, DOCK_CAP, h("button", { disabled: !canDraw || ls.dock <= 0, title: canDraw ? (l.holder ? "Your crew's dock" : `Buy at ${rate(s, l.district, l.good)} a crate`) : "Serves its crew alone", onclick: () => { form = { from: `dock:${l.id}`, good: l.good, crates: HOLD, to: form.good === l.good && form.to !== `bin:${l.id}` ? form.to : "gate" }; redo(); } }, l.holder === null ? `buy ${rate(s, l.district, l.good)}` : `${ls.dock} draw`))),
    RECIPE[l.good].map((g) => {
      const have = ls.bin[g] ?? 0, state = binState(have);
      const want = l.holder && !mine ? wantAt(s, l.id, g, me, st.clock.shift) : undefined;
      // What the bin pays a crate as it stands, on the button: the plan can be read before a run is sent.
      const pays = l.holder === null ? binCratePay(rate(s, l.district, g), s.premium, have) : want ? wantPrice(want, st.clock.shift) : 0;
      const label = mine ? "feed" : pays ? `${pays} cr` : "no want";
      const title = l.holder === null ? `Company bin, ${state}: ${have} of ${BIN_CAP}. Pays ${pays} cr a crate as it stands.` : mine ? "Your crew's bin: feed it" : want ? `${crewName(ctx, l.holder)} wants ${want.qty - want.got}${want.favour ? " for a favour" : ""}, ${pays} cr a crate now` : `${crewName(ctx, l.holder)} has posted no want`;
      const row = mini(`bin ${GOOD_LABEL[g].slice(0, 7)}`, have, BIN_CAP, h(`button${l.holder === null && state === "short" ? ".tr-hot" : l.holder === null && state === "stocked" ? ".tr-cold" : ""}`, { disabled: !!l.holder && !mine && !want, title, onclick: () => { form = { ...form, good: g, to: `bin:${l.id}`, from: form.good === g ? form.from : "store" }; redo(); } }, label));
      if (form.to === `bin:${l.id}` && form.good === g) row.classList.add("tr-pick");
      return row;
    }),
    stray ? h("div.tr-mini", h("span.tr-red", "stray"), h("span", `${stray.name} ${guarded ? "kept off by a guard" : "eats half"}, holds ${hoardOf(stray)} of ${DOCK_CAP}`), h("span", "")) : guarded ? h("div.tr-mini", h("span", "guard"), h("span", `until ${ctx.when(ls.guardUntil)}`), h("span", "")) : null,
    stock ? h("div.tr-mini", h("span", "A-9"), h("span", { title: `Stocktake posted by ${crewName(ctx, stock.crew)}, on every board until ${ctx.when(stock.until)}` }, `stocktake to ${ctx.when(stock.until).replace(/^Era \d+, Week \d+, /, "")}`), h("span", "")) : null,
    alight(st, l.id) ? h("div.tr-mini", h("span.tr-red", "fire"), h("span", "alight after a hearing: makes half"), h("span", "")) : null,
  );
}

// ---------------------------------------------------------------- the run form

/** A load of one good into your store, from the cheapest source that has it: the gate, the wells, your own dock or a Company dock. */
function fetchSpec(ctx: Ctx, g: Good, crates: number): RunSpec {
  const st = ctx.state, me = st.player.crewId;
  const froms = ["gate", ...(g === "coolant" ? ["wells"] : []), ...st.lines.filter((l) => l.good === g && (l.holder === null || l.holder === me)).map((l) => `dock:${l.id}`)];
  let best: RunSpec = { from: froms[0]!, good: g, crates, to: "store" }, bestCost = Infinity;
  for (const from of froms) {
    const spec: RunSpec = { from, good: g, crates, to: "store" };
    const q = quoteRun(ctx, spec, "you");
    if (!q.ok) continue;
    // A charge is reckoned at 25 cr here, about what a plain run earns with it.
    const cost = q.buy / Math.max(1, q.crates) + (25 * q.charge) / Math.max(1, q.crates);
    if (cost < bestCost) { best = spec; bestCost = cost; }
  }
  return best;
}

/**
 * Beside the quote: the two other places this load would pay best a charge; what a crate of it is worth each way it can
 * go (sold now, kept for the train, put on the wall), all in credits a crate; and how the run would have done as a
 * standing order at the last few whistles.
 */
function alternatives(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const g = form.good;
  const others = candidateSpecs(ctx, "you").filter((sp) => sp.from === form.from && sp.good === g && sp.to !== form.to)
    .map((spec) => ({ spec: { ...spec, crates: form.crates }, q: quoteRun(ctx, { ...spec, crates: form.crates }, "you") }))
    .filter((x) => x.q.ok && x.q.net > 0).sort((a, b) => b.q.perCharge - a.q.perCharge).slice(0, 2);
  const rows = others.map((o) => [dstName(o.spec.to), `${o.q.net} cr`, String(o.q.charge), o.q.perCharge.toFixed(1), button("Load", () => { form = { ...o.spec }; redo(); })]);
  const ways = crateWays(ctx, g, form.from, form.crates);
  const waysTbl = table(["A crate of it", "Worth", "How it stands"], ways.map((w) => [w.what, w.cr === null ? "nothing" : `${w.cr} cr`, w.words]), { class: "tr-ways" });
  const bt = backtest(ctx, form);
  let stand: HTMLElement | null = null;
  if (bt.n) {
    const why: Record<string, number> = {};
    for (const r of bt.rows) if (!r.go) { const k = r.why.split(". ")[0]!.replace(/\.$/, ""); why[k] = (why[k] ?? 0) + 1; }
    const held = Object.entries(why).map(([k, n]) => `${k}${n > 1 ? ` (${n} whistles)` : ""}`).join("; ");
    stand = h("div", h("b", "As your Same run: "), `pressed at ${bt.n === 1 ? "the last whistle" : `each of the last ${bt.n} whistles`}, after the town's hauliers had been, it would have gone ${bt.went} ${bt.went === 1 ? "time" : "times"}`,
      bt.went ? ` for ${bt.net} cr and ${bt.charge} charge at today's rates (${(bt.net / Math.max(1, bt.charge)).toFixed(1)} cr a charge)` : "",
      bt.went < bt.n ? `. Held ${bt.n - bt.went}: ${held}.` : ".");
  }
  return h("div", rows.length ? table(["Or carry it to", "Net", "Charge", "A charge", ""], rows) : h("div.tr-dim", "No other place pays for this load today."), waysTbl, stand);
}
function dstName(to: string): string { return to === "gate" ? "the gate" : to === "store" ? "your store" : `the ${to.slice(4)} bin`; }

function runForm(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state, me = st.player.crewId;
  const froms: [string, string, boolean?][] = [["store", `Your store (${storeTotal(st)} ${storeTotal(st) === 1 ? "crate" : "crates"})`], ["gate", "The gate (buy from the Company)"], ["wells", `The brine wells (${s.wells} coolant at ${rate(s, wellsDistrict(st), "coolant")} cr)`]];
  for (const l of st.lines) {
    if (l.holder !== null && l.holder !== me) continue;
    froms.push([`dock:${l.id}`, `Dock ${l.id} ${GOOD_LABEL[l.good]}: ${s.lines[l.id]!.dock}${l.holder ? " (yours)" : ` at ${rate(s, l.district, l.good)} cr`}`]);
  }
  const fixedGood = form.from.startsWith("dock:") ? st.lines.find((l) => l.id === form.from.slice(5))?.good : form.from === "wells" ? "coolant" : undefined;
  if (fixedGood) form.good = fixedGood;
  // From the store, a good you hold none of is no run: start on one you do hold.
  if (form.from === "store" && !(st.player.store[form.good] ?? 0)) { const held = GOODS.find((g) => (st.player.store[g] ?? 0) > 0); if (held) form.good = held; }
  const goods: [string, string, boolean?][] = (form.from === "gate" ? GOODS.filter((g) => (s.gate[g] ?? 0) > 0) : fixedGood ? [fixedGood] : GOODS)
    .map((g) => [g, `${GOOD_LABEL[g]}${form.from === "store" ? ` (${st.player.store[g] ?? 0})` : form.from === "gate" ? ` (${s.gate[g]} at ${gateBuy(st, s, g)} cr)` : ""}`]);
  if (form.from === "gate" && !goods.some(([g]) => g === form.good) && goods[0]) form.good = goods[0][0] as Good;
  const tos: [string, string, boolean?][] = [["gate", `The gate, at ${gatePay(st, s, form.good)} cr`], ["store", "Your store (for the wall, the train or later)"]];
  for (const l of st.lines) {
    if (!RECIPE[l.good].includes(form.good)) continue;
    const q = quoteRun(ctx, { ...form, to: `bin:${l.id}` }, "you");
    const have = s.lines[l.id]?.bin[form.good] ?? 0;
    // A Company bin's price for this load as quoted: your own crates are bought at the bare rate, a traced load earns the premium.
    const unit = q.ok && q.crates ? Math.round(q.pay / q.crates) : binCratePay(rate(s, l.district, form.good), s.premium, have);
    const what = l.holder === null ? `Company, ${binState(have)} at ${have} of ${BIN_CAP}, ${unit} cr` : l.holder === me ? "your line, feeds it" : q.ok || q.wantId ? `${crewName(ctx, l.holder)} want` : `${crewName(ctx, l.holder)}, no want`;
    tos.push([`bin:${l.id}`, `Bin ${l.id} ${GOOD_LABEL[l.good]} (${what})`, l.holder !== null && l.holder !== me && !q.wantId]);
  }
  if (!tos.some(([v, , dis]) => v === form.to && !dis)) form.to = "gate";
  const q = quoteRun(ctx, form, "you");
  const short = q.ok && (st.player.charge < q.charge ? `You have ${st.player.charge} charge` : st.player.credits < q.buy + q.toll ? `You have ${st.player.credits} cr` : "");
  const f = h("div.tr-form",
    h("label", "From"), sel(form.from, froms, (v) => { form = { ...form, from: v }; redo(); }),
    h("label", "Good"), sel(form.good, goods, (v) => { form = { ...form, good: v as Good }; redo(); }),
    h("label", "Crates"), h("input.tr-sel", { type: "number", min: 1, max: HOLD, value: String(form.crates), onchange: (e: Event) => { form = { ...form, crates: Math.max(1, Math.min(HOLD, Number((e.target as HTMLInputElement).value) || HOLD)) }; redo(); } }),
    h("label", "To"), sel(form.to, tos, (v) => { form = { ...form, to: v }; redo(); }),
  );
  const quote = h("div.tr-quote",
    h("div", h("b", q.ok ? q.label : "Not a run: "), q.ok ? "" : q.why ?? ""),
    q.ok ? h("div", `Charge ${q.charge}. ${q.buy ? `Buys for ${q.buy} cr. ` : ""}${q.toll ? `Tolls ${q.toll} cr. ` : ""}Pays ${q.pay} cr${q.favour ? " and a favour" : ""}${q.feeds ? " (feeds your line: no credits, more output)" : ""}.`) : null,
    q.ok ? h("div", h("b", `Net ${q.net} cr, ${q.perCharge.toFixed(1)} cr a charge.`), q.wantId ? " Fills a posted want." : "", q.sched !== q.net ? ` By the posted rate alone it would be ${q.sched} cr.` : "") : null,
    q.ok && form.from.startsWith("dock:") && st.lines.find((l) => l.id === form.from.slice(5))?.holder === me ? h("div", `The charge includes loading: a crew's dock has no Company dock hands, so one charge for every ${OWN_LOAD} crates.`) : null,
    q.ok && q.risk ? h("div", h("b", "Risk: "), q.risk) : null,
    q.ok ? alternatives(ctx, s, redo) : null,
    q.ok && q.crates < Math.min(form.crates, HOLD) ? h("div", `Carries ${q.crates} of the ${Math.min(form.crates, HOLD)} asked: ${q.buy > 0 && st.player.credits < (q.crates + 1) * (q.buy / q.crates + 3 * TOLL) ? `your ${st.player.credits} cr buys no more, with ${3 * TOLL} cr a crate kept back for tolls` : "that is all the source holds or the far end has room for"}.`) : null,
    short ? h("div.tr-red", short) : null,
  );
  const firstRun = !s.runs.length
    ? note("A run buys crates at the gate, the wells or a dock (or takes them from your store), carries them, and sells them at a bin or the gate. The board of wants lists the runs that pay best for the charge: press Load on one to fill this form, read the quote, then Send.")
    : null;
  const inBook = s.book.some((b) => JSON.stringify(b) === JSON.stringify(form));
  const byHand = steered(s, form);
  const isSame = !!s.standing && roadKey(s.standing.spec) === roadKey(form) && s.standing.spec.crates === form.crates;
  const handNote = "Carry this run by hand once first: a run is saved only after it has been steered.";
  return h("div", firstRun, f, quote,
    h("div.row",
      button("Send", () => { const r = sendRun(ctx, form, "you"); toast(r.ok ? `Sent: ${r.label}. Net ${r.net} cr.` : r.why ?? "Refused", r.ok ? "good" : "bad"); redo(); }, { tone: "go", disabled: !q.ok || !!short }),
      button("Save to run book", () => { s.book.unshift({ ...form }); if (s.book.length > 4) s.book.length = 4; redo(); }, { disabled: inBook || !byHand, title: byHand ? "Keep it in your crew's book of four" : handNote }),
      button("Make it your Same run", () => { const e = setSameRun(ctx, form); toast(e ?? "Saved as your Same run. It goes when you press it in the run book, and not before.", e ? "bad" : "good"); redo(); }, { disabled: !byHand || isSame, title: byHand ? "The Foreman's first ticket: this run, sent again with one press" : handNote }),
    ),
    q.ok && !byHand ? note("Send this run by hand once and it can go in the run book, or be made your Same run.") : null,
    note(`A Company bin pays by what it holds: under ${FEED} crates its line makes half and it pays ${SHORT_PREMIUMS} premiums a crate, under ${2 * FEED} the rate and one premium, above that ${STOCKED_CUT} cr under the rate. The premium is haulage money for the Company's own goods: it pays it on a load bought off a Company dock, at the gate or at the wells, and buys your crew's own crates, or any out of your store, at the bare rate. It pays the bare rate for a load from its own district. A crew's want opens at a Company bin's price and ${WANT_OVER} cr over, a premium more while its bin is under a shift's feed, and falls each whistle to the bare rate at its deadline.`),
    note(`A hauler carries a hold of ${HOLD}. Junction tolls are ${TOLL} cr a crate on a junction another crew holds. A toll taken at a junction your crew holds is paid into the town's chest; your crew keeps the tally.`),
  );
}

// ---------------------------------------------------------------- the board

function wantsBoard(ctx: Ctx, redo: () => void): HTMLElement {
  const ws = boardWants(ctx).slice(0, 12);
  if (!ws.length) return note("Nothing wanted. Every bin in the town is full.");
  const rows = ws.map((w) => {
    const b = w.best;
    return [
      h("span", `${w.left} ${GOOD_LABEL[w.good]}`, w.favour ? [" ", tag("favour", "note")] : null),
      `${w.lineId} ${w.company ? "Company" : crewName(ctx, w.by)}`,
      `${w.price || "-"}${w.until !== undefined ? ` to ${ctx.when(w.until).split(", ").slice(2).join(" ")}` : ""}`,
      b ? srcLabel(ctx, b.spec.from).replace(/^the /, "") : h("span.tr-dim", "none"),
      b ? String(b.q.charge) : "",
      b ? `${b.q.net}` : "",
      b ? h("span", (runWorth(ctx, b.spec, b.q) / b.q.charge).toFixed(1)) : "",
      b ? button("Load", () => { form = { ...b.spec }; redo(); }) : "",
    ];
  });
  return h("div", table(["Want", "Bin", "Pays", "From", "Charge", "Net", "A charge", ""], rows),
    note("Wants posted by crews, and every Company bin with room, in order of what each pays a charge by the best route. A favour is reckoned at 200 cr."));
}

// ---------------------------------------------------------------- the schedule

function ratesTable(ctx: Ctx, s: TradeSlice): HTMLElement {
  const st = ctx.state, ds = districts(st);
  const rows = GOODS.map((g) => [
    h("b", GOOD_LABEL[g]),
    ...ds.map((d) => {
      const now = rate(s, d, g), next = rate(s, d, g, "next");
      const makes = st.lines.some((l) => l.district === d && l.good === g);
      const why = s.rates.why[`${d}:${g}`];
      return h("span", { title: why ? `Next week: ${why}` : "" }, String(now),
        next !== now ? h(next > now ? "span.tr-up" : "span.tr-down", ` → ${next}`) : h("span.tr-dim", " ="),
        makes ? h("span.tr-make", "m") : null);
    }),
    h("span", `${gatePay(st, s, g)}/${gateBuy(st, s, g)}`),
  ]);
  const early = s.rates.early;
  const reading = standingBy(st, "Reading Room");
  return h("div", table(["Good", ...ds.map((d) => `${d}`), "Gate"], rows, { class: "tr-rates" }),
    note("Each district shows this week's rate, then next week's where it moves. The gate column is what it pays, then what it sells at, today."),
    early ? note(`In force: ${reading}. Week ${early.week}'s rates were posted a day early by ${early.by ?? "the Clerk of Works"}: ${early.moves.length ? early.moves.join("; ") : "no moves"}.`)
      : ratesEarly(st) ? note(`In force: ${reading}. The Clerk of Works posts the week after next's rates there on Sunday at 06.00, a day early.`) : null,
    note(`Posted on Monday and known a week ahead. A rate moves one step (${STEP} cr) at most once a fortnight, and stays between ${RATE_MIN} cr and ${RATE_MAX} cr: up where docks stood empty or bins ran short, down where they stood full. "m" marks a district whose lines make it. Point at a moving rate for its cause. Premium ${s.premium} cr, from ${PREMIUM_START} cr at the start of the era.`));
}

// ---------------------------------------------------------------- store and gate

function storePanel(ctx: Ctx, redo: () => void): HTMLElement {
  const st = ctx.state, cap = storeCap(st), tot = storeTotal(st);
  const rows = GOODS.filter((g) => (st.player.store[g] ?? 0) > 0).map((g) => [GOOD_LABEL[g], String(st.player.store[g]), button("Load", () => { form = { from: "store", good: g, crates: Math.min(HOLD, st.player.store[g]), to: form.good === g ? form.to : "gate" }; redo(); })]);
  return h("div", bar(tot, cap, `${tot} of ${cap} crates`),
    rows.length ? table(["Good", "Crates", ""], rows) : note("Empty."),
    note(`The yard's store holds 40 crates for each member of your crew. A line your crew holds leaves a quarter of what it makes on its dock for you to haul; the rest of the crew hauls the rest to the gate. The wall takes its crates from this store.`),
    storeBonus(st) ? note(`In force: your attic, fitted out at your house in the town. ${storeBonus(st)} more crates kept at home, counted in the ${cap}.`) : null);
}
function gatePanel(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state;
  const rows = GOODS.map((g) => [GOOD_LABEL[g], String(s.gate[g] ?? 0), String(gatePay(st, s, g)), String(gateBuy(st, s, g)),
    RAW.includes(g) ? button(`Buy ${HOLD}`, () => { form = { from: "gate", good: g, crates: HOLD, to: "store" }; redo(); }) : (st.player.store[g] ?? 0) > 0 ? button("Sell", () => { form = { from: "store", good: g, crates: Math.min(HOLD, st.player.store[g]), to: "gate" }; redo(); }) : ""]);
  return h("div", table(["Good", "Stock", "Pays", "Sells", ""], rows),
    note("The Company buys any of the goods at the gate for four fifths of the lowest dock rate on the schedule, never under 16 cr, and sells grit and coolant from the crusher and the wells. Stock moves both prices within the week: a full gate pays less."));
}

// ---------------------------------------------------------------- the run book

function runBook(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state;
  const so = s.standing;
  const standing = so ? sameRunCard(ctx, s, redo) : note(`No Same run. Send a run by hand, then make it your Same run from the form or from a saved run below: the Foreman's first ticket, which everyone holds. It is sent again with one press, at the charge it costs by hand, and takes one of your ${WORDS[READERS] ?? READERS} tape readers.`);
  const saved = s.book.map((spec, i) => {
    const q = quoteRun(ctx, spec, "you");
    const byHand = steered(s, spec), isSame = !!so && roadKey(so.spec) === roadKey(spec) && so.spec.crates === spec.crates;
    return [specLabel(ctx, spec), q.ok ? `${q.net} cr for ${q.charge}` : h("span.tr-dim", q.why ?? ""),
      h("span", button("Send", () => { const r = sendRun(ctx, spec, "you"); toast(r.ok ? `Sent: ${r.label}. Net ${r.net} cr.` : r.why ?? "Refused", r.ok ? "good" : "bad"); redo(); }, { tone: "go", disabled: !q.ok || st.player.charge < q.charge }),
        button(isSame ? "Same run" : "Make Same run", () => { const e = setSameRun(ctx, spec); toast(e ?? "Saved as your Same run.", e ? "bad" : "good"); redo(); }, { disabled: isSame || !byHand, title: byHand ? "" : "Carry it by hand once first" }),
        button("Edit", () => { form = { ...spec }; redo(); }),
        button("Strike", () => { s.book.splice(i, 1); redo(); }))];
  });
  const last = s.runs.slice(0, 8).map((r) => {
    // A road carried by hand can be made Same run from here, whatever today's board says of it.
    const make = r.spec && !r.standing && steered(s, r.spec) && !(so && roadKey(so.spec) === roadKey(r.spec))
      ? button("Make Same run", () => { const e = setSameRun(ctx, r.spec!); toast(e ?? "Saved as your Same run.", e ? "bad" : "good"); redo(); }) : null;
    return [ctx.when(r.shift).split(", ").slice(1).join(", "), h("span", r.label + (r.standing ? " (Same run)" : ""), r.why ? h("div.tr-dim", r.why) : null, make), String(r.charge), r.exp === undefined ? "" : String(r.exp), `${r.net}`];
  });
  return h("div", standing,
    h("h4", "Saved runs"), saved.length ? table(["Run", "Today", ""], saved) : note("None saved. Save a run from the form; your book keeps four."),
    h("h4", "Last runs"), last.length ? table(["When", "Run", "Charge", "Posted", "Paid"], last) : note("No runs yet."));
}

/**
 * Same run: the saved run, what the board pays it today, and one press to send it again. Nothing goes at the whistle;
 * the resident reads the line and presses, or leaves it.
 */
function sameRunCard(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state, so = s.standing!;
  const v = standingVerdict(ctx, so.spec), q = v.q;
  const floor = conditionRate(st);
  const unit = q.ok && q.crates ? Math.floor(q.pay / q.crates) : 0;
  const shortCharge = v.go && st.player.charge < q.charge;
  const today = v.go
    ? `Today: ${q.crates} crates, ${q.buy ? `bought for ${q.buy} cr, ` : ""}net ${q.net} cr for ${q.charge} charge, ${q.perCharge.toFixed(1)} cr a charge.`
    : `Today it would hold. ${v.why}`;
  const when = (shift: number) => ctx.when(shift).split(", ").slice(2).join(" ");
  const record = so.sent || so.missed
    ? `Since ${ctx.when(so.set).split(", ").slice(1).join(", ")}: sent ${so.sent} ${so.sent === 1 ? "time" : "times"} for ${so.earned ?? 0} cr${so.last !== undefined ? `, last on ${when(so.last)}` : ""}.${so.missed ? ` Held at ${so.missed} ${so.missed === 1 ? "press" : "presses"}${so.lost ? `, where a full hold at the posted rate would have made ${so.lost} cr` : ""}.` : ""}`
    : `Set ${ctx.when(so.set).split(", ").slice(1).join(", ")}. Not yet pressed.`;
  const lastHeld = so.held && so.heldAt === st.clock.shift ? h("div.tr-red", `Held at your last press. ${so.held} It spent no charge.`) : null;
  return h("div.tr-quote",
    h("div", h("b", "SAME RUN  "), specLabel(ctx, so.spec)),
    h("div", h("b", today)),
    floor ? h("div", `Condition, the Foreman's second ticket: it sells at ${floor} cr a crate or better.${v.go ? ` Today it sells at ${unit}.` : ""}`) : null,
    h("div", record),
    lastHeld,
    h("div.row",
      button(v.go ? `Send it again, ${q.charge} charge` : "Send it again", () => {
        const r = sameRun(ctx);
        toast(r.ok && r.q ? `Sent again: ${r.q.label}. Net ${r.q.net} cr.` : r.why, r.ok ? "good" : "bad");
        redo();
      }, { tone: "go", disabled: shortCharge, title: shortCharge ? `It needs ${q.charge} charge; you have ${st.player.charge}` : "" }),
      button("Take it off the reader", () => { s.standing = null; redo(); }, { tone: "warn" })),
    h("div", `The Foreman's first ticket. It goes when you press it and at no other time, at the charge it costs by hand, and it takes one of your ${WORDS[READERS] ?? READERS} tape readers. If today's board does not suit it, leave it.`),
  );
}

// ---------------------------------------------------------------- favours

function favoursPanel(ctx: Ctx, s: TradeSlice, redo: () => void): HTMLElement {
  const st = ctx.state, me = st.player.crewId;
  const crew = ctx.crew(me);
  const mine = s.favours.filter((f) => f.heldBy === "you" && !f.paid);
  const owe = s.favours.filter((f) => f.owedBy === me && !f.paid);
  const holding = st.lines.filter((l) => l.holder === me);
  const services: Service[] = ["haul", "wall", "guard"];
  const friends = stampedNeighbours(st).slice(0, 6);
  const heldRows = mine.map((f) => {
    if (f.call) return [crewName(ctx, f.owedBy), f.earned, h("span", `Called: ${callText(ctx, f)}, by ${ctx.when(f.call.due)}`, f.red ? [" ", tag("in red", "bad")] : null)];
    // Each service is priced as it stands today, so a favour is not spent on a guard with nothing to keep off.
    const worth = { haul: serviceWorth(ctx, f, "haul"), wall: serviceWorth(ctx, f, "wall"), guard: serviceWorth(ctx, f, "guard") };
    const best = [...services].sort((x, y) => worth[y].cr - worth[x].cr)[0]!;
    const asked = callPick[f.id];
    const svc: Service = asked && worth[asked].cr > 0 ? asked : best;
    const avail: [string, string, boolean?][] = services.map((x) => [x, `${SERVICE_LABEL[x]}: ${worth[x].cr > 0 ? `${worth[x].cr} cr` : "nothing today"}`, worth[x].cr <= 0]);
    const goods = wallGoods(ctx, f.owedBy);
    const wg = wallPick[f.id] && goods.includes(wallPick[f.id]!) ? wallPick[f.id]! : goods[0]!;
    const chance = Math.round(100 * payChance(ctx, f.owedBy));
    return [crewName(ctx, f.owedBy), f.earned, h("span", sel(svc, avail, (v) => { callPick[f.id] = v as Service; redo(); }), " ",
      svc === "wall" && goods.length > 1 ? sel(wg, goods.map((g) => [g, GOOD_LABEL[g]] as [string, string]), (v) => { wallPick[f.id] = v as Good; redo(); }) : null, " ",
      button("Call in", () => { const e = callIn(ctx, f.id, svc, undefined, wg); toast(e ?? `Called in. ${crewName(ctx, f.owedBy)} has a week.`, e ? "bad" : "good"); redo(); }),
      h("div.tr-dim", `Worth ${svc === "wall" && wg !== goods[0] ? `ten ${GOOD_LABEL[wg]}` : worth[svc].words}. ${crewName(ctx, f.owedBy)} pays at about ${chance} in 100 a whistle once called.`))];
  });
  const oweRows = owe.map((f) => [whoName(ctx, f.heldBy), f.earned,
    f.call ? h("span", `${callText(ctx, f)}, by ${ctx.when(f.call.due)} `, f.red ? tag("in red", "bad") : null, " ",
      button("Pay", () => { const e = payOwed(ctx, f.id); toast(e ?? "Paid and struck through.", e ? "bad" : "good"); redo(); }, { title: f.call.service === "guard" ? `${GUARD_CHARGE} charge` : f.call.service === "wall" ? "Ten crates of one good from your store" : `${HOLD} crates from your store and the run's charge` }))
      : h("span.tr-dim", "not called")]);
  const jobs = s.jobs.map((j) => [crewName(ctx, j.crewId), jobText(ctx, j), ctx.when(j.until).split(", ").slice(2).join(" "),
    button("Do it", () => { const e = doJob(ctx, j.id); toast(e ?? "Done. A favour is entered in your name.", e ? "bad" : "good"); redo(); }, { disabled: heldBy(s, "you") >= FAVOURS_HELD_MAX })]);
  const favWants = s.wants.filter((w) => w.favour && w.by !== me && w.got < w.qty && w.until > st.clock.shift)
    .map((w) => [crewName(ctx, w.by), `${w.qty - w.got} ${GOOD_LABEL[w.good]} to the ${w.lineId} bin, in one load`, `${w.price} cr a crate`, button("Load", () => { form = { from: "store", good: w.good, crates: w.qty - w.got, to: `bin:${w.lineId}` }; redo(); })]);
  const ask = holding.flatMap((l) => RECIPE[l.good].map((g) => button(`Ask: ${HOLD} ${GOOD_LABEL[g]} to ${l.id}`, () => { const e = postFavourWant(ctx, l.id, g); toast(e ?? "Posted at the gate. It pays a favour your crew will owe.", e ? "bad" : "good"); redo(); }, { title: "Pays a favour, no credits" })));
  const ledger = s.favours.slice(-10).reverse().map((f) => h(`div${f.paid ? ".tr-strike" : f.red ? ".tr-red" : ""}`, { style: { font: "12px var(--mono)" } },
    `${crewName(ctx, f.owedBy)} owes ${f.heldBy === "you" ? "you" : whoName(ctx, f.heldBy)}: ${f.earned}${f.call ? `; called for ${callText(ctx, f)}` : ""}${f.paid ? `; paid ${ctx.when(f.paid).split(", ").slice(1).join(", ")}` : ""}`));
  return h("div",
    facts([["You hold", `${mine.length} of ${FAVOURS_HELD_MAX}`], ["Your crew owes", `${owedBy(s, me)} of ${FAVOURS_OWED_PER_MEMBER * Math.max(1, crew?.members.length ?? 1)}`]]),
    h("h4", "Held by you"), heldRows.length ? table(["Owed by", "For", ""], heldRows) : note("None. Do a job below, or fill a want marked favour."),
    h("h4", "Owed by your crew"), oweRows.length ? table(["To", "For", ""], oweRows) : note("Your crew owes nothing."),
    h("h4", "Jobs posted at the gate"), jobs.length || favWants.length ? table(["Crew", "Job", "Until", ""], [...jobs, ...favWants]) : note("No jobs posted."),
    ask.length ? h("div", h("h4", "Ask for help"), h("div.row", ask)) : null,
    h("h4", "Stamps and favours"),
    note(friends.length ? `Stamps exchanged: ${friends.map((x) => `${x.name} (${crewName(ctx, x.crewId)}) ${[x.n ? `${x.n} Obliged or Commended` : "", x.noted ? `${x.noted} Noted` : ""].filter(Boolean).join(", ")}`).join("; ")}.` : "You have exchanged no stamps with anyone yet. A stamp is put on a neighbour's line in the Shift Report, at the Docket."),
    note(`A resident fills an ask of yours when your crew's favour is worth more to them than the load costs. A stranger reckons it at ${FAVOUR_FOR_YOU} cr, which covers a load from their own crew's dock and seldom one they must buy. Each Obliged or Commended stamp exchanged with that resident adds ${FAVOUR_PER_STAMP} cr, up to ${WORDS[STAMPS_COUNTED] ?? STAMPS_COUNTED} stamps. Anyone you have exchanged a stamp with, Noted included, reads your ask at the whistle it is posted, not two whistles later. A crew that owes you pays ten in a hundred sooner a whistle for each Obliged or Commended stamp exchanged with the member who sees to it.`),
    guardable(st).length ? note(`A stray is denned at ${guardable(st).join(" and ")}: a guard called in keeps it off for three shifts.`) : null,
    h("h4", "The ledger"), ledger.length ? h("div", ledger) : note("Empty."),
    note("A favour is a debt of work, recorded at the gate. A crew owes at most two for each member and a resident holds at most five. A called favour must be paid within a week; a missed one stands in red and the crew may post no wants for favours until it is paid. Favours survive the Audit."),
  );
}
