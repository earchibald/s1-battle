/** The Tote's screen: the board in the Grandstand, the slip, open slips, results and records. DOM only here. */
import type { Ctx, Fixture } from "../../core/types";
import type { Fighter } from "../../engine/api";
import { button, facts, fmt, h, modal, note, panel, para, tag, toast } from "../../ui/kit";
import { ERA_END, ID, board, dayName, now, placeSlip, poolShare, purse, quoteSlip, settleAll, slice, whoName } from "./model";
import {
  RULES, earlyOpen, formKey, fracText, offer, poolImplied, poolReturn, punterBets, returnAt, sideChance,
  type Frac, type ResultRec, type Side, type Slip, type SlipRequest, type ToteState,
} from "./rules";

// Transient UI state: the slip being built.
interface Sel { fid: string; side: Side; pool: boolean }
let draft: Sel[] = [];
let stakes: Record<string, number> = {};
let multiple = false;
let multiStake = 10;
let lastError = "";
let watchedFor = "";

const WH = ["06.00", "14.00", "22.00"];
const when = (shift: number) => `${dayName(shift).slice(0, 3)} ${WH[shift % 3]}`;
const selKey = (s: Sel) => `${s.fid}|${s.side}|${s.pool ? "pool" : "fixed"}`;
const pct = (p: number) => `${Math.round(p * 100)}%`;

const CSS = `
.tote-wrap { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 14px; align-items: start; }
@media (max-width: 960px) { .tote-wrap { grid-template-columns: minmax(0, 1fr); } }
.tote-wrap > * { min-width: 0; }
.tote-tabs { display: flex; gap: 6px; margin: 8px 0 14px; flex-wrap: wrap; }
.tote-tabs .btn.on { border-color: var(--amber); color: var(--amber); }
.tote-board td { vertical-align: middle; }
.tote-scroll { overflow-x: auto; max-width: 100%; }
.tote-narrow-show { display: none; }
@media (max-width: 640px) { .tote-narrow-hide { display: none; } .tote-narrow-show { display: block; } .tote-board td, .tote-board th { padding: 5px 4px; } }
.tote-board tr.tote-first td { border-top: 1px solid var(--line); }
.tote-board tr.tote-hl td { background: rgba(240, 182, 58, 0.08); }
.tote-m { font: 500 13.5px var(--mono); }
.tote-sub { color: var(--dim); font-size: 12.5px; }
.tote-form { font: 12.5px var(--mono); letter-spacing: 0.12em; white-space: nowrap; }
.tote-form .w { color: var(--good); } .tote-form .l { color: var(--red); } .tote-form .d { color: var(--dim); }
.tote-board .btn { min-width: 64px; }
.tote-board .btn.tote-on { border-color: var(--amber); color: var(--amber); }
.tote-slip input { width: 64px; font: 13px var(--mono); background: #0c1a16; color: var(--ink); border: 1px solid var(--line); border-radius: 3px; padding: 4px 6px; }
.tote-sel { border-bottom: 1px dashed var(--line); padding: 6px 0; }
.tote-err { color: var(--red); font-size: 13px; }
.tote-rows h4 { font: 12px var(--mono); text-transform: uppercase; letter-spacing: 0.1em; color: var(--amber); margin: 12px 0 4px; }
.tote-replay { min-height: 380px; background: #0c1a16; border: 1px solid var(--line); border-radius: 4px; padding: 8px; }
`;
function ensureCss(): void {
  if (document.getElementById("tote-css")) return;
  document.head.append(h("style", { id: "tote-css" }, CSS));
}

function formLine(t: ToteState, key: string): HTMLElement {
  const marks = t.form[key] ?? [];
  const cells = [...marks];
  while (cells.length < 5) cells.unshift(".");
  return h("span.tote-form", { title: "Last five results, oldest first" }, cells.map((m) => h(`span.${m === "W" ? "w" : m === "L" ? "l" : "d"}`, m === "." ? "-" : m)));
}
function machine(ctx: Ctx, f: Fighter): HTMLElement {
  const owner = f.owner === "company" ? "The Company" : whoName(ctx, f.owner);
  const crew = f.owner && f.owner !== "company" ? ctx.crew((f.owner === "you" ? ctx.state.player.crewId : ctx.resident(f.owner)?.crewId) ?? "")?.name : undefined;
  return h("div",
    h("div.tote-m", f.name, f.owner === "you" ? " " : null, f.owner === "you" ? tag("yours", "note") : null),
    h("div.tote-sub", `${f.kind}, ${owner}${crew ? ` (${crew})` : ""}${f.grade ? `, Class ${f.grade}` : ""}`));
}

function toggle(ctx: Ctx, sel: Sel): void {
  const k = selKey(sel);
  const i = draft.findIndex((s) => selKey(s) === k);
  if (i >= 0) draft.splice(i, 1);
  else {
    // One selection a fight on the slip.
    draft = draft.filter((s) => s.fid !== sel.fid);
    draft.push(sel);
    stakes[k] ??= 10;
  }
  lastError = "";
  ctx.redraw();
}

// ---------------------------------------------------------------- the board

function boardPanel(ctx: Ctx, t: ToteState, focus?: string): HTMLElement {
  const fx = board(ctx);
  if (!fx.length) return panel("The board", para("Nothing on the board. The town ground posts its card each morning."));
  const n = now(ctx);
  const rows: HTMLElement[] = [];
  for (const f of fx) {
    const m = t.markets[f.id]!;
    const early = earlyOpen(f, n);
    const barred = f.a.owner === "you" && f.b.owner !== "you" ? "b" : f.b.owner === "you" && f.a.owner !== "you" ? "a" : null;
    const total = m.pool.a + m.pool.b;
    (["a", "b"] as Side[]).forEach((side, i) => {
      const fighter = side === "a" ? f.a : f.b;
      const fr = early ? offer(m, side) : null;
      const onFixed = draft.some((s) => s.fid === f.id && s.side === side && !s.pool);
      const onPool = draft.some((s) => s.fid === f.id && s.side === side && s.pool);
      const no = barred === side ? "You may back your own machine, never bet against it." : undefined;
      const priceBtn = fr
        ? button(fracText(fr), () => toggle(ctx, { fid: f.id, side, pool: false }), { disabled: !!no, title: no ?? `Early price: 10 returns ${returnAt(10, [fr])} cr` })
        : h("span.tote-sub", early ? "not offered" : "closed");
      if (onFixed) priceBtn.classList.add("tote-on");
      const imp = poolImplied(m, side);
      const poolBtn = button(imp ? `${fmt.odds(imp)}` : "pool", () => toggle(ctx, { fid: f.id, side, pool: true }), { disabled: !!no, title: no ?? "Pool: paid from what is in it at the bell" });
      if (onPool) poolBtn.classList.add("tote-on");
      const cls = `${i === 0 ? "tote-first" : ""} ${focus === f.id ? "tote-hl" : ""}`.trim();
      rows.push(h("tr", { class: cls },
        i === 0 ? h("td", { rowSpan: 2 }, h("div.tote-m", when(f.shift)), h("div.tote-sub", f.shift - n === 1 ? "next whistle" : `in ${f.shift - n} whistles`), h("div.tote-narrow-show", f.title)) : null,
        i === 0 ? h("td.tote-narrow-hide", { rowSpan: 2, style: { maxWidth: "260px" } }, h("div", f.title), h("div.tote-sub", f.stake)) : null,
        h("td", machine(ctx, fighter)),
        h("td", formLine(t, formKey(fighter))),
        h("td", priceBtn),
        h("td", poolBtn, h("div.tote-sub", `${m.pool[side]} cr on${poolReturn(m, side, 10) ? `, 10 pays ${poolReturn(m, side, 10)}` : ""}`)),
        i === 0 ? h("td.tote-narrow-hide", { rowSpan: 2 }, h("div.tote-sub", `Pool ${total} cr`), h("div.tote-sub", `Chance ${pct(sideChance(m, "a"))} : ${pct(sideChance(m, "b"))}`)) : null,
      ));
    });
  }
  return panel("The board",
    h("div.tote-scroll", h("table.tbl.tote-board",
      h("thead", h("tr", ["When", "Fight", "Machine", "Form", "Early price", "Pool", ""].map((x, i) => h(i === 6 || i === 1 ? "th.tote-narrow-hide" : "th", x)))),
      h("tbody", rows))),
    note(`Early prices are fixed when you take them and close at the whistle before the fight. The pool takes money until the bell. Form is the last five results the Tote has recorded, oldest first.`));
}

// ---------------------------------------------------------------- the slip

function requests(): { req: SlipRequest; label: string }[] {
  const fixed = draft.filter((s) => !s.pool);
  if (multiple && fixed.length >= 2 && fixed.length === draft.length) {
    return [{ req: { who: "you", legs: fixed.map((s) => ({ fid: s.fid, side: s.side })), stake: multiStake }, label: fixed.length === 2 ? "Double" : "Treble" }];
  }
  return draft.map((s) => ({ req: { who: "you", legs: [{ fid: s.fid, side: s.side, pool: s.pool }], stake: stakes[selKey(s)] ?? 10 }, label: s.pool ? "Pool single" : "Single" }));
}

function slipPanel(ctx: Ctx, t: ToteState): HTMLElement {
  const fx = new Map(ctx.state.fixtures.map((f) => [f.id, f]));
  draft = draft.filter((s) => { const f = fx.get(s.fid); return f && t.markets[s.fid] && !f.result; });
  if (!draft.length) {
    return panel("Your slip", para("Pick a price on the board to put it on the slip. One selection a fight; up to three make a double or a treble."), note(`Limit ${RULES.fightLimit} cr a fight.`));
  }
  const canMulti = draft.length >= 2 && draft.every((s) => !s.pool);
  if (!canMulti) multiple = false;
  const stakeInput = (value: number, set: (n: number) => void) => {
    const inp = h("input", { type: "number", min: "1", max: String(RULES.fightLimit), step: "1", value: String(value) }) as HTMLInputElement;
    inp.addEventListener("change", () => { set(Math.max(0, Math.floor(Number(inp.value) || 0))); lastError = ""; ctx.redraw(); });
    return inp;
  };
  const selRows = draft.map((s) => {
    const f = fx.get(s.fid)!, m = t.markets[s.fid]!;
    const fr = s.pool ? null : offer(m, s.side);
    return h("div.tote-sel",
      h("div.row", h("span.tote-m", s.side === "a" ? f.a.name : f.b.name), h("span.tote-sub", `${when(f.shift)}, ${f.title}`)),
      h("div.row",
        h("span", s.pool ? `Pool, about ${poolImplied(m, s.side) ? fmt.odds(poolImplied(m, s.side)!) : "no price yet"}` : `Early price ${fr ? fracText(fr) : "gone"}`),
        multiple ? null : [h("span.tote-sub", "stake"), stakeInput(stakes[selKey(s)] ?? 10, (n) => { stakes[selKey(s)] = n; })],
        button("Take off", () => toggle(ctx, s))));
  });
  const reqs = requests();
  const lines: string[] = [];
  let total = 0, allOk = true;
  for (const { req, label } of reqs) {
    const q = quoteSlip(ctx, req);
    total += req.stake;
    if (!q.ok) { allOk = false; lines.push(`${label}, ${req.stake} cr: refused. ${q.why}`, ""); continue; }
    const price = q.pool ? "the pool" : q.prices.map((p) => fracText(p as Frac)).join(" x ");
    lines.push(`${label}, ${req.stake} cr at ${price}`);
    if (q.pool && q.returns === 0) lines.push(`  The other side of this pool is empty. If it stays so, your stake comes back.`);
    else lines.push(q.pool ? `  Returns about ${q.returns} cr if it closed now` : `  Returns ${q.returns} cr if it comes in`);
    lines.push(`  Chance ${pct(q.chance)}`, "");
  }
  lines.push(`Total stake ${total} cr. You hold ${ctx.state.player.credits} cr.`);
  const confirm = () => {
    if (total > ctx.state.player.credits) { lastError = "Not enough credits for the whole slip."; ctx.redraw(); return; }
    const placed: Slip[] = [];
    for (const { req } of reqs) {
      const r = placeSlip(ctx, req);
      if (!r.ok) { lastError = r.why ?? "Refused."; break; }
      placed.push(r.slip!);
    }
    if (placed.length) {
      toast(`Slip taken: ${placed.reduce((n, s) => n + s.stake, 0)} cr in escrow until the whistle.`, "good");
      draft = []; stakes = {}; multiple = false;
    }
    ctx.redraw();
  };
  return panel("Your slip",
    h("div.tote-slip",
      selRows,
      canMulti ? h("div.row",
        button("Singles", () => { multiple = false; ctx.redraw(); }, { tone: multiple ? "plain" : "go" }),
        button(draft.length === 2 ? "As a double" : "As a treble", () => { multiple = true; ctx.redraw(); }, { tone: multiple ? "go" : "plain" }),
        multiple ? [h("span.tote-sub", "stake"), stakeInput(multiStake, (n) => { multiStake = n; })] : null) : null,
      h("div.screen-title", "Before you confirm"),
      h("div.paper", lines.join("\n")),
      lastError ? h("p.tote-err", lastError) : null,
      h("div.row", button(`Confirm slip, ${total} cr`, confirm, { tone: "go", disabled: !allOk || total <= 0 }), button("Clear", () => { draft = []; lastError = ""; ctx.redraw(); })),
      note(`Limit ${RULES.fightLimit} cr a fight, multiples counted against each fight. The early price shown is the price paid. The chance is the Tote's own reckoning from trial fights.`)));
}

function weekPanel(ctx: Ctx, t: ToteState): HTMLElement {
  const me = t.week.tally.you ?? { staked: 0, returned: 0, slips: 0, won: 0 };
  const last = t.lastWeek?.tally.you;
  const open = t.slips.filter((s) => s.who === "you" && s.status === "open");
  return panel("Your book this week",
    facts([
      ["Staked", fmt.credits(me.staked)],
      ["Returned", fmt.credits(me.returned)],
      ["Up or down", `${me.returned - me.staked >= 0 ? "+" : ""}${me.returned - me.staked} cr`],
      ["Slips", `${me.slips} taken, ${me.won} came in`],
      ["In escrow", `${open.reduce((n, s) => n + s.stake, 0)} cr on ${open.length} open slip${open.length === 1 ? "" : "s"}`],
      ["Last week", last ? `${last.staked} staked, ${last.returned} returned` : "nothing"],
    ]),
    note("The Tote is a side interest. Nothing in the Works needs a bet, and leaving it alone costs nothing."));
}

function howPanel(): HTMLElement {
  return panel("How the Tote works",
    para("Bets are placed ahead and settle at the whistle the fight is fought, whether you are here or not. The Shift Report says what came in, and the money is in your purse when you look."),
    para(`The early price is fixed when you take it. The pool pays out what is in it, less ${RULES.rakePct}% (a third of that to the town chest); with money on one side only, every stake comes back. A draw, or a fight not fought, returns stakes.`),
    para("You may back your own machine. You may not bet against it."));
}

// ---------------------------------------------------------------- open slips

function slipLine(ctx: Ctx, t: ToteState, s: Slip): HTMLElement {
  const fx = new Map(ctx.state.fixtures.map((f) => [f.id, f]));
  const legs = s.legs.map((l) => {
    const f = fx.get(l.fid);
    const d = t.done[l.fid];
    const mark = d ? (d.o === "void" ? " (void)" : d.o === l.side ? " (won)" : " (lost)") : "";
    return `${f ? when(f.shift) + " " : ""}${l.label} ${l.price ? fracText(l.price) : "pool"}${mark}`;
  }).join("; ");
  const pool = s.legs[0]!.price === null;
  let right: string;
  if (s.status === "open") right = pool ? `${s.stake} on, about ${poolShare(t, s)} back if it comes in` : `${s.stake} on, returns ${returnAt(s.stake, s.legs.map((l) => l.price!))}`;
  else if (s.status === "won") right = `paid ${s.paid}, ${s.paid - s.stake >= 0 ? "+" : ""}${s.paid - s.stake}`;
  else if (s.status === "void") right = `void, ${s.paid} back`;
  else if (s.status === "cleared") right = `written off at the Audit`;
  else right = `lost ${s.stake}`;
  const rec = s.legs.length === 1 ? t.results.find((r) => r.fid === s.legs[0]!.fid) : undefined;
  return h("div.row", h("span.tote-m", legs), h("span.tote-sub", `|  ${right}`), rec && rec.outcome !== "void" ? button("Watch", () => watch(ctx, rec)) : null);
}

function slipsTab(ctx: Ctx, t: ToteState): HTMLElement {
  const n = now(ctx);
  const fx = new Map(ctx.state.fixtures.map((f) => [f.id, f]));
  const mine = t.slips.filter((s) => s.who === "you");
  const open = mine.filter((s) => s.status === "open");
  const pending = (s: Slip) => s.legs.filter((l) => !t.done[l.fid]).map((l) => fx.get(l.fid)).filter((f): f is Fixture => !!f);
  const running = open.filter((s) => s.legs.some((l) => t.done[l.fid]));
  const closed = open.filter((s) => !running.includes(s) && pending(s).some((f) => !earlyOpen(f, n)));
  const opened = open.filter((s) => !running.includes(s) && !closed.includes(s));
  const settled = mine.filter((s) => s.status !== "open").slice(-12).reverse();
  const rowsOf = (title: string, list: Slip[], empty: string) => [h("h4", title), list.length ? list.map((s) => slipLine(ctx, t, s)) : h("div.tote-sub", empty)];
  return panel("Open slips",
    h("div.tote-rows",
      rowsOf("Open", opened, "None."),
      rowsOf("Closed: settles at the next whistle", closed, "None."),
      rowsOf("Running: a multiple part settled", running, "None."),
      rowsOf("Settled", settled, "Nothing settled yet.")),
    note("A bet moves down the rows: open, closed at the whistle before its fight, running while a multiple is part settled, and settled."));
}

// ---------------------------------------------------------------- results and records

function watch(ctx: Ctx, r: ResultRec): void {
  const el = h("div.tote-replay");
  let handle: { stop(): void } | null = null;
  const status = h("p.note", `${r.title}, ${when(r.shift)}. The result is printed here when the fight ends.`);
  modal(`Watch: ${r.a.name} against ${r.b.name}`, [el, status], { wide: true, onclose: () => handle?.stop() });
  try {
    const hd = ctx.engine.mountReplay(el, [r.a, r.b], r.seed);
    handle = hd;
    hd.done.then((res) => { status.textContent = `${r.title}, ${when(r.shift)}. ${res.summary.join(" ")}`; }).catch(() => {});
  } catch (e) {
    el.textContent = `The replay could not be shown: ${String(e)}`;
  }
}

function recordsTab(ctx: Ctx, t: ToteState): HTMLElement {
  const results = [...t.results].reverse().slice(0, 15);
  const resRows = results.map((r) => {
    const winner = r.outcome === "a" ? r.a.name : r.outcome === "b" ? r.b.name : null;
    return h("tr",
      h("td", when(r.shift)),
      h("td", r.title),
      h("td", h("span.tote-m", r.a.name), " against ", h("span.tote-m", r.b.name)),
      h("td", winner ? `${winner}${r.seconds ? `, ${r.seconds}s` : ""}` : r.summary.startsWith("Not fought") ? "not fought" : "drawn"),
      h("td.tote-sub", `${r.closeA ? fracText(r.closeA) : "-"} / ${r.closeB ? fracText(r.closeB) : "-"}`),
      h("td.tote-sub", `${r.poolA + r.poolB} cr`),
      h("td", winner ? button("Watch", () => watch(ctx, r)) : null));
  });
  const tip = Object.entries(t.week.tally).map(([who, x]) => ({ who, ...x, net: x.returned - x.staked })).sort((a, b) => b.net - a.net);
  const tipRows = tip.slice(0, 10).map((x, i) => h("tr", h("td", String(i + 1)), h("td", whoName(ctx, x.who), x.who === "you" ? " " : null, x.who === "you" ? tag("you", "note") : null), h("td", String(x.slips)), h("td", `${x.staked}`), h("td", `${x.returned}`), h("td", `${x.net >= 0 ? "+" : ""}${x.net}`)));
  const machines = Object.keys(t.form).slice(-16).reverse();
  return h("div",
    panel("Results", results.length
      ? h("div.tote-scroll", h("table.tbl", h("thead", h("tr", ["When", "Fight", "Machines", "Winner", "Early price at the close", "Pool", ""].map((x) => h("th", x)))), h("tbody", resRows)))
      : para("No results yet. The first bouts are fought at the next whistles.")),
    h("div.grid",
      panel(`The tipsters' table, Week ${t.week.n}`, tip.length
        ? h("table.tbl", h("thead", h("tr", ["", "Name", "Slips", "Staked", "Returned", "Up or down"].map((x) => h("th", x)))), h("tbody", tipRows))
        : para("Nobody has a slip in this week yet.")),
      panel("Form book", machines.length ? facts(machines.map((key) => {
        const [owner, name] = key.split("|");
        return [`${name} (${owner === "company" ? "Company" : whoName(ctx, owner)})`, formLine(t, key)] as [string, HTMLElement];
      })) : para("No form yet."),
        note("Last five results, oldest first, for the machines that fought most recently.")),
      panel("Records",
        facts([
          ["Biggest return this era", t.best ? `${t.best.amount} cr, ${whoName(ctx, t.best.who)}, on ${t.best.what}` : "none over 100 cr yet"],
          ["The Tote's book", `${t.bank.house >= 0 ? "+" : ""}${t.bank.house} cr to the house`],
          ["Rake to the town chest", `${t.bank.chest} cr`],
          ["Residents' purse", `${t.bank.punters >= 0 ? "+" : ""}${t.bank.punters} cr on the era`],
        ]),
        note("Records of the era go into the Register."))));
}

// ---------------------------------------------------------------- mount

export function mountTote(el: HTMLElement, ctx: Ctx, sub?: string): void {
  ensureCss();
  const t = slice(ctx);
  // The demo strikes a slip on a bout already fought: only on an unsaved ?fresh visit (screenshots), never in a saved game.
  if (sub?.startsWith("demo") && /[?&]fresh/.test(location.search)) setupDemo(ctx);
  const tab = sub === "slips" || sub === "demo-slips" ? "slips" : sub === "records" || sub === "demo-records" ? "records" : "board";
  const focus = sub?.startsWith("fixture:") ? sub.slice("fixture:".length) : undefined;
  const openN = t.slips.filter((s) => s.who === "you" && s.status === "open").length;
  const tabBtn = (id: string, label: string) => {
    const b = button(label, () => ctx.go(ID, id === "board" ? undefined : id));
    if (tab === id) b.classList.add("on");
    return b;
  };
  el.append(
    h("h2", "The Tote"),
    note("The totalisator in the Grandstand. Stakes are your credits and nothing else: nothing here is bought or sold for money, and credits are cleared at the Audit like the rest."),
    h("div.tote-tabs", tabBtn("board", "The board"), tabBtn("slips", `Open slips (${openN})`), tabBtn("records", "Results and records")),
  );
  // #tote/watch:<fixture id> (or "watch:last") opens a recorded fight's replay over the results, once per visit.
  if (sub?.startsWith("watch:")) {
    const fid = sub.slice("watch:".length);
    const rec = fid === "last" ? [...t.results].reverse().find((r) => r.outcome !== "void") : t.results.find((r) => r.fid === fid);
    el.append(recordsTab(ctx, t));
    if (rec && watchedFor !== sub) { watchedFor = sub; watch(ctx, rec); }
    return;
  }
  watchedFor = "";
  if (tab === "slips") { el.append(h("div.tote-wrap", slipsTab(ctx, t), h("div", weekPanel(ctx, t), howPanel()))); return; }
  if (tab === "records") { el.append(recordsTab(ctx, t)); return; }
  el.append(h("div.tote-wrap", boardPanel(ctx, t, focus), h("div", slipPanel(ctx, t), weekPanel(ctx, t), howPanel())));
  if (focus) requestAnimationFrame(() => el.querySelector(".tote-hl")?.scrollIntoView({ block: "center" }));
}

/** #tote/demo: a full board, a slip being built with two selections, two open slips and one settled. */
function setupDemo(ctx: Ctx): void {
  const t = slice(ctx);
  const n = now(ctx);
  if (!t.demo) {
    t.demo = true;
    // The closest-priced bouts first, so the demo slips are on fights worth backing.
    const open = () => board(ctx).filter((f) => earlyOpen(f, n) && f.a.owner !== "you" && f.b.owner !== "you" && offer(t.markets[f.id]!, "a") && offer(t.markets[f.id]!, "b"))
      .sort((p, q) => Math.abs(t.markets[p.id]!.pA - 0.5) - Math.abs(t.markets[q.id]!.pA - 0.5));
    // A few whistles' worth of the residents' money first, so the pools have something in them.
    for (let k = 0; k < 3; k++) punterBets(t, ctx.state.fixtures, ctx.state.residents, ctx.rng(`tote.demo.${k}`), n, ERA_END, purse(ctx, t));
    // One settled: a slip on a bout fought there and then for the showing (on the side that wins it, to show a return).
    const first = open()[0];
    if (first) {
      const r = ctx.engine.runFight([first.a, first.b], first.seed);
      const side: Side = r.winner === first.b.id ? "b" : "a";
      placeSlip(ctx, { who: "you", legs: [{ fid: first.id, side }], stake: 20 });
      first.result = { winner: r.winner, seconds: r.seconds, summary: r.summary.join(" ") };
      settleAll(ctx);
    }
    const rest = open();
    const under = (f: Fixture): Side => (t.markets[f.id]!.pA >= 0.5 ? "b" : "a");
    if (rest[0]) placeSlip(ctx, { who: "you", legs: [{ fid: rest[0].id, side: under(rest[0]) }], stake: 15 });
    if (rest[1]) placeSlip(ctx, { who: "you", legs: [{ fid: rest[1].id, side: "a", pool: true }], stake: 10 });
    draft = [];
    if (rest[2]) draft.push({ fid: rest[2].id, side: "a", pool: false });
    if (rest[3]) draft.push({ fid: rest[3].id, side: "b", pool: false });
    multiple = draft.length === 2;
    multiStake = 10;
    setTimeout(() => ctx.redraw(), 0);
  }
}
