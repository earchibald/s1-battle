/** The Tote's screen: the board in the Grandstand with its form cards, the slip and its four rows, the neighbours, results. DOM only here. */
import { GOOD_LABEL, type Ctx, type Fixture, type Good } from "../../core/types";
import { CLASSES, type Fighter } from "../../engine/api";
import { button, facts, fmt, h, modal, note, panel, para, tag, toast } from "../../ui/kit";
import { mmss } from "./form";
import {
  BIG_RETURN, CHALLENGE_CLOSE, ID, STANDING, auditCard, backers, barredWhy, board, certOf, challengeBar, crewOf, dayName, desk, enterChallenge, fileRead, follow,
  myBook, myMachine, mySlips, neighbourSlips, now, openChallenges, placeSlip, quoteSlip, rowOf, settleAll, slice, tipsters, when, whoName, wouldReturn, type Row,
} from "./model";
import { scheduleStrip } from "./strip";
import {
  RULES, earlyOpen, fairFrac, formKey, isSealed, fracText, ladderFloor, legName, legTitle, mostAt, net, offer, poolImplied, poolReturn, punterBets, returnAt, stakedOn,
  type FormRow, type Frac, type MachineForm, type ResultRec, type Side, type Slip, type SlipRequest, type Tally, type ToteState,
} from "./rules";

// Transient UI state: the slip being built, and which form card is open.
interface Sel { fid: string; side: Side; pool: boolean }
let draft: Sel[] = [];
let stakes: Record<string, number> = {};
let lastError = "";
let watchedFor = "";
let formOpen = "";

const selKey = (s: Sel) => `${s.fid}|${s.side}|${s.pool ? "pool" : "fixed"}`;
const signed = (n: number) => `${n >= 0 ? "+" : ""}${n} cr`;
const slipsN = (n: number) => `${n} bet${n === 1 ? "" : "s"}`;
const KIND_NOTE: Record<string, string> = {
  saw: "A blade on an arm. It wears the other machine down in contact.",
  hammer: "One heavy blow and a stun, then a long wind-up.",
  grabber: "Jaws that take hold and drag. It wins at the pit.",
  flipper: "A pneumatic plate. The landing and the walls do its work.",
  spinner: "A whole-body spinner. Hardest on first contact, unsteady after.",
  torch: "A flame lance. It burns from a distance and is poor at close quarters.",
  ram: "A wedge on a heavy chassis. It shoves and pins.",
};

const CSS = `
.tote-wrap { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 14px; align-items: start; }
@media (max-width: 1040px) { .tote-wrap { grid-template-columns: minmax(0, 1fr); } }
.tote-wrap > * { min-width: 0; }
.tote-tabs { display: flex; gap: 6px; margin: 8px 0 14px; flex-wrap: wrap; }
.tote-tabs .btn.on { border-color: var(--amber); color: var(--amber); }
.tote-scroll { overflow-x: auto; max-width: 100%; }
.tote-m { font: 500 13.5px var(--mono); }
.tote-sub { color: var(--dim); font-size: 12.5px; }
.tote-fight { border: 1px solid var(--line); border-radius: 3px; margin: 0 0 12px; background: rgba(0, 0, 0, 0.12); }
.tote-fight.tote-hl { border-color: var(--amber); box-shadow: 0 0 0 1px var(--amber); }
.tote-fhead { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; padding: 7px 10px 6px; border-bottom: 1px solid var(--line); background: var(--bg3); }
.tote-fhead .tote-when { font: 700 13px var(--mono); color: var(--amber); }
.tote-fhead .tote-title { font-weight: 600; }
.tote-side { display: grid; grid-template-columns: minmax(150px, 1.5fr) minmax(170px, 1fr) 92px minmax(120px, 0.9fr); gap: 4px 10px; align-items: center; padding: 7px 10px; border-bottom: 1px dotted var(--line); }
@media (max-width: 640px) { .tote-side { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .tote-form .c { min-width: 0; padding: 1px 2px; } .tote-form .c small { display: none; } .tote-form { flex-wrap: wrap; } }
.tote-side .btn { min-width: 66px; padding: 5px 8px 4px; font-size: 12px; }
.tote-side .btn.tote-on { border-color: var(--amber); color: var(--amber); }
.tote-foot { padding: 6px 10px 8px; }
.tote-foot .row { margin: 4px 0 0; }
.tote-form { font: 11.5px var(--mono); white-space: nowrap; display: inline-flex; gap: 3px; }
.tote-form .c { display: inline-block; min-width: 34px; text-align: center; padding: 1px 3px; border: 1px solid var(--line); border-radius: 2px; }
.tote-form .c small { font-size: 9.5px; margin-left: 2px; opacity: 0.85; }
.tote-form .w { color: var(--good); border-color: var(--good); } .tote-form .l { color: var(--red); border-color: var(--red); } .tote-form .d, .tote-form .n { color: var(--dim); }
.tote-card { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 12px; padding: 10px; border-top: 1px solid var(--line); }
.tote-card h4 { font: 700 13px var(--mono); letter-spacing: 0.06em; margin: 0 0 4px; color: var(--amber); }
.tote-card ul { margin: 4px 0 6px; padding: 0; list-style: none; font: 12.5px/1.45 var(--mono); }
.tote-card li { padding: 1px 0; }
.tote-card .w { color: var(--good); } .tote-card .l { color: var(--red); }
.tote-slip input { width: 64px; font: 13px var(--mono); background: #0c1a16; color: var(--ink); border: 1px solid var(--line); border-radius: 3px; padding: 4px 6px; }
.tote-sel { border-bottom: 1px dashed var(--line); padding: 6px 0; }
.tote-err { color: var(--red); font-size: 13px; }
.tote-rows .tote-rowhead { display: flex; gap: 10px; align-items: baseline; margin: 14px 0 4px; border-bottom: 1px solid var(--line); padding-bottom: 3px; }
.tote-rows .tote-rowhead b { font: 700 12px var(--mono); text-transform: uppercase; letter-spacing: 0.12em; color: var(--amber); min-width: 70px; }
.tote-ticket { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding: 6px 0 6px 10px; border-left: 3px solid var(--line); margin: 6px 0; }
.tote-ticket.won { border-left-color: var(--good); } .tote-ticket.lost { border-left-color: var(--red); } .tote-ticket.void { border-left-color: var(--dim); }
.tote-ticket .tote-why { grid-column: 1 / -1; font-size: 13.5px; }
.tote-replay { min-height: 380px; background: #0c1a16; border: 1px solid var(--line); border-radius: 4px; padding: 8px; }
.tote-on-list { font: 12.5px var(--mono); }
`;
export function ensureCss(): void {
  if (document.getElementById("tote-css")) return;
  document.head.append(h("style", { id: "tote-css" }, CSS));
}

// ---------------------------------------------------------------- form

const HOW_SHORT: Record<string, string> = { ko: "wrk", pit: "pit", judges: "crd", draw: "" };
/** One line of form in words, from the machine's own side. */
function rowWords(r: FormRow): string {
  const o = /^Class /.test(r.o) ? `a ${r.o}` : r.o;
  if (r.r === "D") return `no decision against ${o}`;
  if (r.r === "W") return r.h === "pit" ? `put ${o} in the pit at ${mmss(r.t)}` : r.h === "judges" ? `beat ${o} on the judges' cards` : `wrecked ${o} at ${mmss(r.t)}`;
  return r.h === "pit" ? `went into the pit at ${mmss(r.t)} against ${o}` : r.h === "judges" ? `lost to ${o} on the judges' cards` : `was wrecked at ${mmss(r.t)} by ${o}`;
}
function chips(fm: MachineForm | undefined): HTMLElement {
  const rows: (FormRow | null)[] = [...(fm?.rows ?? [])];
  while (rows.length < 5) rows.unshift(null);
  return h("span.tote-form", rows.map((r) => (r
    ? h(`span.c.${r.r.toLowerCase()}`, { title: `${when(r.s)}: ${rowWords(r)}` }, r.r, HOW_SHORT[r.h] ? h("small", HOW_SHORT[r.h]) : null)
    : h("span.c.n", { title: "No fight recorded" }, "-"))));
}
function ownerWords(ctx: Ctx, f: Fighter): string {
  if (f.owner === "company" || f.grade) return "The Company";
  const crew = f.owner ? ctx.crew(crewOf(ctx, f.owner) ?? "")?.name : undefined;
  return `${whoName(ctx, f.owner)}${crew ? `, ${crew}` : ""}`;
}
function classWords(ctx: Ctx, f: Fighter): string {
  if (f.owner === "company" || f.grade) return `Class ${f.grade ?? "?"} as posted`;
  const c = certOf(ctx, f);
  return c >= 0 ? `certified to Class ${CLASSES[c]}` : "not yet certified";
}
function machine(ctx: Ctx, f: Fighter): HTMLElement {
  const mine = f.owner === "you", crew = !mine && !!f.owner && f.owner !== "company" && crewOf(ctx, f.owner) === ctx.state.player.crewId;
  return h("div",
    h("div.tote-m", f.name, mine ? " " : null, mine ? tag("yours", "note") : crew ? [" ", tag("your crew", "note")] : null),
    h("div.tote-sub", `${f.kind}, ${classWords(ctx, f)}. ${ownerWords(ctx, f)}`));
}
const times = (n: number) => (n === 0 ? "never" : n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/** The form card for one machine: public facts only, and no chance for the fight in hand. */
export function formCard(ctx: Ctx, t: ToteState, f: Fighter): HTMLElement {
  const fm = t.form[formKey(f)];
  const company = f.owner === "company" || !!f.grade;
  const record = !fm || !fm.n ? "No fight recorded by the Tote."
    : company ? `Won ${fm.w} of ${fm.n}. A Company unit fights to its class.`
    : `Won ${fm.w} of ${fm.n}. At the Tote's prices it was expected to win ${fm.exp.toFixed(1)}.`;
  const floor = !fm || !fm.n ? "Nothing recorded."
    : `In the pit ${times(fm.pit)} in ${fm.n} fight${fm.n === 1 ? "" : "s"}. Put the other machine in ${times(fm.put)}. Caught by the flame vents ${times(fm.vents)}, a shock plate ${times(fm.shock)}, the launch pad ${times(fm.pad)}.`;
  return h("div",
    h("h4", f.name),
    h("div.tote-sub", `${f.kind}, ${classWords(ctx, f)}. ${ownerWords(ctx, f)}.`),
    h("div.tote-sub", KIND_NOTE[f.kind] ?? ""),
    facts([["Record", record], ["This floor", floor]]),
    h("div.tote-sub", "Last five, newest first"),
    fm?.rows.length
      ? h("ul", [...fm.rows].reverse().map((r) => h("li", h(`span.${r.r.toLowerCase()}`, r.r), ` ${when(r.s)}  ${rowWords(r)}`)))
      : h("ul", h("li", "None.")));
}

function toggle(ctx: Ctx, sel: Sel): void {
  const k = selKey(sel);
  const i = draft.findIndex((s) => selKey(s) === k);
  if (i >= 0) draft.splice(i, 1);
  else {
    // One selection a fight on the slip; at a long price the stake starts at the most the slip may carry.
    draft = draft.filter((s) => s.fid !== sel.fid);
    draft.push(sel);
    const m = slice(ctx).markets[sel.fid], fr = !sel.pool && m ? offer(m, sel.side) : null;
    stakes[k] ??= fr ? Math.min(50, mostAt([fr])) : 50;
  }
  lastError = "";
  ctx.redraw();
}

// ---------------------------------------------------------------- the board

function onList(ctx: Ctx, f: Fixture, on: Record<Side, [string, number, number][]>, followed: string | null): HTMLElement {
  const part = (side: Side) => {
    const list = on[side];
    const name = side === "a" ? f.a.name : f.b.name;
    if (!list.length) return [`On ${name}: nobody. `];
    return [`On ${name}: `, list.map(([who, stake, pool], i) => [i ? ", " : "", who === followed || who === "you" ? h("strong", whoName(ctx, who)) : whoName(ctx, who), ` ${stake}${pool ? " pool" : ""}`]), ". "];
  };
  return h("div.tote-on-list", part("a"), part("b"));
}

function fightBlock(ctx: Ctx, t: ToteState, f: Fixture, focus?: string): HTMLElement {
  const n = now(ctx), m = t.markets[f.id]!;
  const early = earlyOpen(f, n), sealed = isSealed(f, n);
  const total = m.pool.a + m.pool.b;
  const sides = (["a", "b"] as Side[]).map((side) => {
    const fighter = side === "a" ? f.a : f.b;
    const fr = early ? offer(m, side) : null;
    const no = sealed ? "The entries are sealed. The Tote takes no more money on this fight." : barredWhy(ctx, f, side);
    const onFixed = draft.some((s) => s.fid === f.id && s.side === side && !s.pool);
    const onPool = draft.some((s) => s.fid === f.id && s.side === side && s.pool);
    const priceBtn = fr
      ? button(fracText(fr), () => toggle(ctx, { fid: f.id, side, pool: false }), { disabled: !!no, title: no ?? `Early price: ${Math.min(RULES.fightLimit, mostAt([fr]))} cr returns ${returnAt(Math.min(RULES.fightLimit, mostAt([fr])), [fr])} cr` })
      : h("span.tote-sub", early ? "no early price" : "early price shut");
    if (onFixed) priceBtn.classList.add("tote-on");
    const imp = poolImplied(m, side);
    const poolBtn = button(sealed ? "pool shut" : imp ? `pool ${fmt.odds(imp)}` : "pool", () => toggle(ctx, { fid: f.id, side, pool: true }), { disabled: !!no, title: no ?? (f.by === ID ? "Pool: paid from what is in it at the bell" : "Pool: paid from what is in it when the entries are sealed") });
    if (onPool) poolBtn.classList.add("tote-on");
    return h("div.tote-side",
      machine(ctx, fighter),
      chips(t.form[formKey(fighter)]),
      h("div", priceBtn),
      h("div", poolBtn, h("div.tote-sub", `${m.pool[side]} cr in${poolReturn(m, side, 100) ? `; 100 cr pays ${poolReturn(m, side, 100)}` : ""}`)));
  });
  const on = backers(ctx, f);
  const open = formOpen === f.id;
  return h("div", { class: `tote-fight${focus === f.id ? " tote-hl" : ""}`, "data-fid": f.id },
    h("div.tote-fhead",
      h("span.tote-when", `${when(f.shift)}`),
      h("span.tote-sub", f.shift - n === 1 ? "next whistle" : `in ${f.shift - n} whistles`),
      h("span.tote-title", f.title),
      h("span.tote-sub", f.stake)),
    sides,
    h("div.tote-foot",
      h("div.tote-sub", sealed
        ? `The entries are sealed and the Tote takes no more money on this fight. It is fought ${when(f.shift)}.${total ? ` Pool ${total} cr.` : ""}`
        : `Early price made from: ${m.basis}. ${f.by === "lines" ? `The yard's docket closes ${when(f.shift - RULES.hearingSeal)}: entries are sealed then, and the early price and the pool shut with them.` : f.by === ID ? "Entries are sealed until the bell." : "Entries are sealed a whistle before the fight, and the pool shuts with them."}${total ? ` Pool ${total} cr.` : ""}`),
      on ? onList(ctx, f, on, t.follow) : h("div.tote-sub", "Who is on what is posted when the early price shuts."),
      h("div.row", button(open ? "Shut the form card" : "Form card", () => { formOpen = open ? "" : f.id; ctx.redraw(); }, { tone: open ? "go" : "plain" }))),
    open ? h("div.tote-card", formCard(ctx, t, f.a), formCard(ctx, t, f.b)) : null);
}

function auditPanel(ctx: Ctx, t: ToteState, focus?: string): HTMLElement | null {
  const card = auditCard(ctx);
  if (!card) return null;
  const lines = card.atStake.map((x) => `Line ${x.lineId}${x.good ? ` (${GOOD_LABEL[x.good as Good] ?? x.good})` : ""}, ${x.crew}, ${when(x.shift)}`);
  return h("section.panel", { id: "tote-audit" }, h("h3.panel-title", "The Audit: the Company's claims"), h("div.panel-body",
    para(h("strong", `The town holds ${card.held} of ${card.total} lines.`), ` The Company has filed ${card.filed} claim${card.filed === 1 ? "" : "s"} since it came up from the gate: ${card.heldOff} held off, ${card.lost} lost.`,
      card.fixtures.length ? ` ${card.fixtures.length} stand${card.fixtures.length === 1 ? "s" : ""} on the calendar. At stake: ${lines.join("; ")}.` : " None stands on the calendar at this whistle."),
    card.fixtures.map((f) => fightBlock(ctx, t, f, focus)),
    note("A line lost at the Audit goes back to the Company. A claim on a line that has already gone back is not heard, and every stake on it is returned.")));
}

/** Saturday's open challenge while it waits for a machine: the one place on the board a resident enters their own. */
function challengePanel(ctx: Ctx, focus?: string): HTMLElement | null {
  const open = openChallenges(ctx);
  if (!open.length) return null;
  const bot = myMachine(ctx);
  return h("section.panel", h("h3.panel-title", "The open challenge"), h("div.panel-body",
    open.map((c) => {
      const bar = challengeBar(ctx, c.fid, "you");
      return h("div", { class: `tote-fight${focus === c.fid ? " tote-hl" : ""}`, "data-fid": c.fid },
        h("div.tote-fhead",
          h("span.tote-when", when(c.shift)),
          h("span.tote-sub", `in ${c.shift - now(ctx)} whistles`),
          h("span.tote-title", "Saturday card, the open challenge"),
          h("span.tote-sub", "Waiting for a machine")),
        h("div.tote-foot",
          para(`The Company sends a unit down to the town ground against the first machine a resident enters, matched by its class to the machine entered. No line rides on it and there is no purse. Once a machine is entered the fight goes on the board and the Tote prices it. The owner may back it and may not bet against it.`),
          para(h("strong", `${bot.name}, a ${bot.kind}`), `, as it stands at the bench. Until the early price shuts it fights as it stands at the bench, so a refit before then goes in with it; a bet of yours on it is void if it is refitted after the bet is struck. An entry cannot be taken back.`),
          h("div.row",
            button(`Enter ${bot.name}`, () => {
              const r = enterChallenge(ctx, c.fid, "you");
              if (r.ok) toast(`${bot.name} is entered in the open challenge, ${when(c.shift)}, against the Company's Class ${r.fixture!.b.grade} ${r.fixture!.b.kind}.`, "good");
              else toast(r.why ?? "Not entered.", "bad");
              ctx.go(ID, `fixture:${c.fid}`);
              ctx.redraw();
            }, { tone: "go", disabled: !!bar, title: bar ?? `Entries close ${when(c.shift - CHALLENGE_CLOSE)}` }),
            h("span.tote-sub", bar ?? `Entries close ${when(c.shift - CHALLENGE_CLOSE)}. Nothing is entered unless you press.`))));
    })));
}

function boardPanel(ctx: Ctx, t: ToteState, focus?: string): HTMLElement {
  const fx = board(ctx).filter((f) => f.by !== "audit");
  if (!fx.length) return panel("The board", para("Nothing on the board. The town ground posts its card each morning."));
  return panel("The board",
    fx.map((f) => fightBlock(ctx, t, f, focus)),
    note("The early price is the Company's book, made from what anyone may read: 24 trial fights between each machine as it last fought in public, a Company unit as its plate says, and a machine never yet seen as issued, with its certificate. Nobody outside the crew has seen an entry, so a machine refitted since its last fight is priced as it was. The record shows where the trials have sold a machine short; reading it is the punter's business. The price is fixed when you take it and shuts a whistle before the fight. The pool takes money until the bell. On a hearing both shut when the yard's docket closes, three whistles before, and on an Audit claim a whistle before: the entries are sealed then and nothing moves the fight."),
    note("Last five, oldest first. W won, L lost, D no decision; pit: ended in the pit, wrk: wrecked, crd: on the judges' cards."));
}

// ---------------------------------------------------------------- the slip being built

/** Every selection is struck as a single: doubles and trebles are off the slip until there is a server. */
function requests(): { req: SlipRequest; label: string }[] {
  return draft.map((s) => ({ req: { who: "you", legs: [{ fid: s.fid, side: s.side, pool: s.pool }], stake: stakes[selKey(s)] ?? 50 }, label: s.pool ? "Pool single" : "Single" }));
}

function slipPanel(ctx: Ctx, t: ToteState): HTMLElement {
  const fx = new Map(ctx.state.fixtures.map((f) => [f.id, f]));
  draft = draft.filter((s) => { const f = fx.get(s.fid); return f && t.markets[s.fid] && !f.result; });
  const book = myBook(ctx);
  if (!draft.length) {
    return panel("Betting slip", para("Pick a price on the board to put it on the betting slip. One selection a fight, each struck as a single bet."),
      note(`Limits: ${fmt.credits(RULES.fightLimit)} a fight and ${fmt.credits(RULES.weekLimit)} a week. ${fmt.credits(book.room)} of this week's is left. The Tote takes singles only: no doubles and no trebles.`));
  }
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
        h("span.tote-sub", "stake"), stakeInput(stakes[selKey(s)] ?? 50, (n) => { stakes[selKey(s)] = n; }),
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
    if (q.pool && q.returns === 0) lines.push("  The other side of this pool is empty. If it stays so, the stake comes back.");
    else lines.push(q.pool ? `  Returns about ${q.returns} cr if it closed now` : `  Returns ${q.returns} cr if it comes in`);
    for (const l of req.legs) lines.push(`  ${fx.get(l.fid)?.title ?? "This fight"}: ${stakedOn(t, "you", l.fid) + req.stake} of ${RULES.fightLimit} cr`);
    lines.push("");
  }
  lines.push(`Total stake ${total} cr. You hold ${ctx.state.player.credits} cr.`, `This week: ${RULES.weekLimit - book.room + total} of ${fmt.credits(RULES.weekLimit)}.`);
  const confirm = () => {
    if (total > ctx.state.player.credits) { lastError = "Not enough credits for the whole betting slip."; ctx.redraw(); return; }
    const placed: Slip[] = [];
    for (const { req } of reqs) {
      const r = placeSlip(ctx, req);
      if (!r.ok) { lastError = r.why ?? "Refused."; break; }
      placed.push(r.slip!);
    }
    if (placed.length) {
      toast(`Struck: ${placed.reduce((n, s) => n + s.stake, 0)} cr held by the Tote until the fight is fought.`, "good");
      draft = []; stakes = {};
    }
    ctx.redraw();
  };
  return panel("Betting slip",
    h("div.tote-slip",
      selRows,
      h("div.screen-title", "Before it is struck"),
      h("div.paper", { style: { whiteSpace: "pre-wrap" } }, lines.join("\n")),
      lastError ? h("p.tote-err", lastError) : null,
      h("div.row", button(`Strike the betting slip, ${total} cr`, confirm, { tone: "go", disabled: !allOk || total <= 0 }), button("Clear", () => { draft = []; lastError = ""; ctx.redraw(); })),
      note(`The early price shown is the price paid. The Tote gives no chance for a fight still open: the chance is the price, and the form card is there to be read. No bet returns more than ${fmt.credits(RULES.maxReturn)}.`)));
}

function weekPanel(ctx: Ctx, t: ToteState): HTMLElement {
  const b = myBook(ctx);
  const tally = (x: Tally) => `${x.staked - x.back} cr staked on ${x.slips} bet${x.slips === 1 ? "" : "s"}, ${x.returned} cr returned, ${x.won} came in`;
  // Against a neighbour by name: the one you follow, or failing that whoever stands furthest ahead on the era.
  const tips = tipsters(ctx).filter((x) => x.who !== "you");
  const rival = tips.find((x) => x.who === t.follow) ?? tips[0];
  const rows: [string, string | HTMLElement][] = [
    ["Staked", `${b.week.staked - b.week.back} cr of the week's ${fmt.credits(RULES.weekLimit)}`],
    ["Returned", fmt.credits(b.week.returned)],
    ["Up or down", signed(net(b.week))],
    ["Bets", `${b.week.slips} struck, ${b.week.won} came in`],
    ["Held by the Tote", `${b.held} cr on ${b.openN} open bet${b.openN === 1 ? "" : "s"}`],
    ["Room this week", `${b.room} cr`],
    ["Last week", b.last ? `${tally(b.last)}: ${signed(net(b.last))}` : "nothing"],
    ["This era", b.era.slips ? `${tally(b.era)}: ${signed(net(b.era))}` : "nothing"],
  ];
  if (rival) rows.push([`Against ${whoName(ctx, rival.who)}`, `${whoName(ctx, rival.who)} is ${signed(net(rival.era))} on the era over ${slipsN(rival.era.slips)}. You are ${signed(net(b.era))} over ${slipsN(b.era.slips)}.`]);
  return panel("Your book this week",
    facts(rows),
    note(`Up or down counts every bet struck this week, with stakes still held by the Tote counted as down until their fights are fought. Over time the early price keeps a few credits in every 100 staked at random. Nothing else in the Works needs a bet.`));
}

function howPanel(ctx: Ctx): HTMLElement {
  const flags = ctx.state.flags ?? {};
  const standing = flags[STANDING] ? Math.min(RULES.fightLimit, Math.floor(Number(flags[`${STANDING}.stake`]) || 0)) : 0;
  return panel("How the Tote works",
    standing ? para(h("strong", `Your standing bet: ${standing} cr on your own machine in each fight it stands in.`), " It goes on only with something you do: a claim filed, Stand pressed, an entry in the open challenge, a bet struck here, or a box of yours on the day sheet when its whistle sounds. It never goes on by itself, and once a fight.") : null,
    para("A bet is struck ahead and settles at the whistle its fight is fought, whether you are here or not. The stake is held by the Tote until then. A fight not fought, or drawn, returns every stake on it, at the Audit as at any other whistle."),
    para(`The early price is the Company's book: the Company takes the other side of every bet struck at it, and the price is fixed when you take it. The pool is residents' stakes and nothing else, and its list names only those who staked. It pays out what is in it, less ${RULES.rakePct}% (a third of that to the town chest, and never more than the losing side put in); with money on one side only, every stake comes back.`),
    para("You may back a machine of your own crew and may never bet against one. A bet on your own crew's machine is a bet on the machine the public has seen: the Tote refuses it if the machine has been refitted since it last fought, and returns the stake if it is refitted before the bell."),
    para(`Limits: ${fmt.credits(RULES.fightLimit)} a fight, ${fmt.credits(RULES.weekLimit)} a week, and no bet returns more than ${fmt.credits(RULES.maxReturn)}, so ${fmt.credits(RULES.fightLimit)} goes on at up to ${fracText(ladderFloor(RULES.maxReturn / RULES.fightLimit) ?? [1, 1])} and a longer price takes less. Every resident is held to the same limits and stakes from their own purse. The Tote is not a living.`),
    para("The Tote takes singles only: no doubles and no trebles."),
    para("No fight is settled before its entries are sealed. A bout on the town ground is drawn at its bell, from the town as that whistle left it. A hearing is sealed when the yard's docket closes, three whistles before the bell, and an Audit claim a whistle before. Until the seal, every bet struck and every whistle sounded changes how the fight will fall. From the seal nothing changes it, and the Tote takes no money on it. A fight already fought is kept as it was fought, and the replay shows it."));
}

// ---------------------------------------------------------------- the slip's four rows

function ticket(ctx: Ctx, t: ToteState, s: Slip, row: Row): HTMLElement {
  const legs = s.legs.map((l) => {
    const d = t.done[l.fid];
    const mark = s.legs.length > 1 && d ? (l.x || d.o === "void" ? " (void)" : d.o === l.side ? " (won)" : " (lost)") : "";
    return `${when(l.at)}  ${legName(l)} ${l.price ? fracText(l.price) : "pool"}${mark}`;
  }).join("  +  ");
  const what = s.legs.length > 1 ? (s.legs.length === 2 ? "Double" : "Treble") : legTitle(s.legs[0]!);
  const pool = s.legs[0]!.price === null;
  let right: string;
  if (s.status === "open") right = `${s.stake} cr on, ${pool ? "about " : ""}${wouldReturn(t, s)} cr back if it comes in`;
  else if (s.status === "won") right = `paid ${s.paid} cr, ${signed(s.paid - s.stake)}`;
  else if (s.status === "void") right = `void, ${s.paid} cr back`;
  else right = `lost ${s.stake} cr`;
  const lastLeg = [...s.legs].reverse().find((l) => t.results.some((r) => r.fid === l.fid));
  const rec = lastLeg ? t.results.find((r) => r.fid === lastLeg.fid) : undefined;
  const why = s.status !== "open" ? s.why
    : row === "closed" ? `Closed. The Tote takes no more money on the fight, which is fought ${when(s.legs[0]!.at)}. It settles then, whether you are here or not.`
    : s.legs.some((l) => t.done[l.fid]) ? "One fight on it is fought. The rest are still to come." : undefined;
  return h("div", { class: `tote-ticket ${s.status}` },
    h("div", h("span.tote-m", legs), h("div.tote-sub", what)),
    h("div.tote-sub", right, rec && rec.outcome !== "void" && s.status !== "open" ? [" ", button("Watch", () => watch(ctx, rec))] : null),
    why ? h("div.tote-why", why) : null);
}

function slipsTab(ctx: Ctx, t: ToteState): HTMLElement {
  const mine = mySlips(ctx);
  const by = (row: Row) => mine.filter((s) => rowOf(ctx, s) === row);
  const open = by("open"), closed = by("closed"), fought = by("fought").reverse(), paid = by("paid").slice(-12).reverse();
  const head = (label: string, says: string, extra?: HTMLElement | null) => h("div.tote-rowhead", h("b", label), h("span.tote-sub", says), extra ?? null);
  const list = (row: Row, slips: Slip[], empty: string) => (slips.length ? slips.map((s) => ticket(ctx, t, s, row)) : h("div.tote-sub", empty));
  return panel("Your bets",
    h("div.tote-rows",
      head("Open", "Struck, and more than a whistle from the fight."), list("open", open, "None."),
      head("Closed", "The fight is at the next whistle, or its entries are sealed. Nothing more can be done to the bet."), list("closed", closed, "None."),
      head("Fought", "The result is in and any return is in your purse. Read it here, then file it.",
        fought.length ? button(`File ${fought.length === 1 ? "it" : `all ${fought.length}`} under Paid`, () => { fileRead(ctx); ctx.redraw(); }, { tone: "go" }) : null),
      list("fought", fought, "None."),
      head("Paid", "Read and filed. The last twelve."), list("paid", paid, "None yet.")),
    note("A bet moves down the sheet: open, closed a whistle before its fight (a hearing when its docket closes), fought at the whistle, paid once you have read it. A bet not read in two days is filed for you."));
}

// ---------------------------------------------------------------- neighbours

function neighboursTab(ctx: Ctx, t: ToteState): HTMLElement {
  const tips = tipsters(ctx);
  const rows = tips.slice(0, 14).map((x, i) => {
    const me = x.who === "you";
    const r = ctx.resident(x.who);
    return h("tr",
      h("td", String(i + 1)),
      h("td", whoName(ctx, x.who), me ? [" ", tag("you", "note")] : x.who === t.follow ? [" ", tag("followed", "good")] : null, h("div.tote-sub", me ? "" : `${ctx.crew(r?.crewId ?? "")?.name ?? ""}`)),
      h("td", `${x.era.slips}`), h("td", `${x.era.won}`), h("td", `${x.era.staked - x.era.back}`), h("td", signed(net(x.era))), h("td", signed(net(x.week))),
      h("td", me ? null : x.who === t.follow
        ? button("Stop", () => { follow(ctx, null); ctx.redraw(); })
        : button("Follow", () => { follow(ctx, x.who); ctx.redraw(); }, { title: "Follow one neighbour's bets. It costs nothing and they are not told." })));
  });
  const closed = board(ctx).filter((f) => backers(ctx, f));
  const followed = t.follow ? neighbourSlips(ctx, t.follow) : [];
  const fName = whoName(ctx, t.follow ?? undefined);
  const fTip = tips.find((x) => x.who === t.follow);
  return h("div",
    h("div.grid",
      panel(`The tipsters' table, Era ${ctx.state.clock.era}`, tips.length
        ? h("div.tote-scroll", h("table.tbl", h("thead", h("tr", ["", "Name", "Bets", "Came in", "Staked", "Era", `Week ${t.week.n}`, ""].map((x) => h("th", x)))), h("tbody", rows)))
        : para("Nobody has struck a bet this era."),
        note("Every bet is struck by name. The table is the era's record, with the week beside it. It pays nothing.")),
      panel(t.follow ? `You follow ${fName}` : "Follow a neighbour",
        t.follow
          ? [
            para(fTip ? `${fName} has struck ${slipsN(fTip.era.slips)} this era, ${fTip.era.won} came in: ${signed(net(fTip.era))}.` : `${fName} has struck no bet this era.`),
            followed.length ? followed.slice(0, 8).map((x) => h("div.row",
              h("span.tote-m", when(x.when)), h("span", x.text),
              x.closed ? button("See the fight", () => ctx.go(ID, `fixture:${x.fid}`)) : x.result && x.result.outcome !== "void" ? button("Watch", () => watch(ctx, x.result!)) : null))
              : para("Nothing of theirs is on a closed fight, and none has been fought since you followed."),
            note("You see a neighbour's bet when its fight closes, as anyone at the board does, and the Shift Report says how it went. Their open bets on fights still taking early money are not shown to anyone."),
          ]
          : [para("Follow one neighbour from the table. Their bets are picked out on the board once a fight closes, the docket says when they are on a fight, and the Shift Report says how it went."), note("One at a time. It costs nothing.")])),
    panel("Who is on what: fights now closed",
      closed.length ? closed.map((f) => h("div", { style: { margin: "0 0 10px" } },
        h("div", h("span.tote-m", `${when(f.shift)}  ${f.a.name} against ${f.b.name}`), h("span.tote-sub", `  ${f.title}`)),
        onList(ctx, f, backers(ctx, f)!, t.follow)))
        : para("No fight is closed at this whistle. Names go up when a fight's early price shuts, a whistle before it is fought.")));
}

// ---------------------------------------------------------------- results

/** After the bell the entries are open: trial fights on them say what a price made from the truth would have been. */
function openEntries(ctx: Ctx, r: ResultRec): number | undefined {
  if (r.trueA === undefined && r.outcome !== "void" || r.trueA === undefined && r.how === "draw") {
    try { r.trueA = Math.round(ctx.engine.winChance(r.a, r.b) * 1000) / 1000; } catch { /* leave it unopened */ }
  }
  return r.trueA;
}
function pricesWords(r: ResultRec): string {
  const pub = `The early price at the close: ${r.a.name} ${r.closeA ? fracText(r.closeA) : "not offered"}, ${r.b.name} ${r.closeB ? fracText(r.closeB) : "not offered"}.`;
  if (r.trueA === undefined) return pub;
  const gap = Math.round(Math.abs(r.pubA - r.trueA) * 100);
  const fav = r.trueA >= r.pubA ? r.a.name : r.b.name;
  return `${pub} On the entries as fought, trial fights make it ${r.a.name} ${fracText(fairFrac(r.trueA))}, ${r.b.name} ${fracText(fairFrac(1 - r.trueA))}. ${gap < 4 ? "The early price was right." : `The early price sold ${fav} short by ${gap} in 100.`}`;
}

function watch(ctx: Ctx, r: ResultRec): void {
  const el = h("div.tote-replay");
  let handle: { stop(): void } | null = null;
  const status = h("p.note", `${r.title}, ${when(r.shift)}. The result is printed here when the fight ends.`);
  const prices = h("p.tote-sub", "");
  modal(`Watch: ${r.a.name} against ${r.b.name}`, [el, status, prices], { wide: true, onclose: () => handle?.stop() });
  try {
    const hd = ctx.engine.mountReplay(el, [r.a, r.b], r.seed);
    handle = hd;
    hd.done.then(() => { status.textContent = `${r.title}, ${when(r.shift)}. ${r.line}`; openEntries(ctx, r); prices.textContent = pricesWords(r); ctx.save(); }).catch(() => {});
  } catch (e) {
    el.textContent = `The replay could not be shown: ${String(e)}`;
  }
}

function resultsTab(ctx: Ctx, t: ToteState): HTMLElement {
  const results = [...t.results].reverse().slice(0, 16);
  const resRows = results.map((r) => {
    const fought = r.outcome !== "void" || r.how === "draw";
    const names = (side: Side) => r.on[side].slice(0, 4).map(([who, stake]) => `${whoName(ctx, who)} ${stake}`).join(", ") || "nobody";
    return h("tr",
      h("td", when(r.shift)),
      h("td", h("div", r.title), h("div.tote-sub", h("span.tote-m", r.a.name), " against ", h("span.tote-m", r.b.name))),
      h("td", r.line, h("div.tote-sub", `On ${r.a.name}: ${names("a")}. On ${r.b.name}: ${names("b")}.`)),
      h("td.tote-sub", pricesWords(r), fought && r.trueA === undefined ? h("div", button("Open the entries", () => { openEntries(ctx, r); ctx.redraw(); }, { title: "24 trial fights on the entries as they fought" })) : null),
      h("td.tote-sub", `${r.poolA + r.poolB} cr`),
      h("td", fought && r.outcome !== "void" ? button("Watch", () => watch(ctx, r)) : null));
  });
  const machines = Object.keys(t.form).slice(-14).reverse();
  return h("div",
    panel("Results", results.length
      ? h("div.tote-scroll", h("table.tbl", h("thead", h("tr", ["When", "Fight", "How it went, and who was on it", "The early price and the entries as fought", "Pool", ""].map((x) => h("th", x)))), h("tbody", resRows)))
      : para("No results yet. The first bouts are fought at the next whistles."),
      note("Entries are sealed until the bell and open after it. The Tote's price is made without them; after the fight you may open them and see how far out the early price was.")),
    h("div.grid",
      panel("Form book", machines.length ? facts(machines.map((key) => {
        const fm = t.form[key]!;
        return [`${fm.name} (${fm.owner === "company" ? `Class ${fm.grade ?? "?"} ${fm.kind}` : `${fm.kind}, ${whoName(ctx, fm.owner)}`})`, chips(fm)] as [string, HTMLElement];
      })) : para("No form yet."),
        note("Last five results, oldest first, for the machines that fought most recently.")),
      panel("Records",
        facts([
          ["Biggest return this era", t.best ? `${t.best.amount} cr, ${whoName(ctx, t.best.who)}, on ${t.best.what}` : `none of ${BIG_RETURN} cr or more yet`],
          ["The Company's book", `${signed(t.bank.house)} to the Company, on the early price and the rake`],
          ["Rake to the town chest", `${t.bank.chest} cr`],
          ["Your neighbours at the rail", `${signed(Object.entries(t.era.tally).filter(([w]) => w !== "you").reduce((n, [, x]) => n + net(x), 0))} between them this era, from their own purses`],
          ["Held by the Tote", `${t.bank.escrow} cr on ${t.slips.filter((s) => s.status === "open").length} open bets`],
        ]),
        note("Records of the era go into the Register."))));
}

// ---------------------------------------------------------------- mount

export function mountTote(el: HTMLElement, ctx: Ctx, sub?: string): void {
  ensureCss();
  const t = slice(ctx);
  // The demo strikes slips on bouts fought there and then: only on an unsaved ?fresh visit (screenshots), never in a saved game.
  if (sub?.startsWith("demo") && /[?&]fresh/.test(location.search)) setupDemo(ctx);
  const tab = sub === "slips" || sub === "demo-slips" ? "slips" : sub === "records" || sub === "results" || sub === "demo-records" ? "records"
    : sub === "neighbours" || sub === "demo-neighbours" ? "neighbours" : "board";
  const focus = sub?.startsWith("fixture:") ? sub.slice("fixture:".length) : undefined;
  const mine = mySlips(ctx);
  const openN = mine.filter((s) => s.status === "open").length, unread = mine.filter((s) => s.status !== "open" && !s.read).length;
  const tabBtn = (id: string, label: string) => {
    const b = button(label, () => ctx.go(ID, id === "board" ? undefined : id));
    if (tab === id) b.classList.add("on");
    return b;
  };
  // The Grandstand is a sheet over the yard or the docket (R5): the sheet's head names it, so the screen has no heading.
  el.append(
    note("The Tote's whole board: every fight on the card, your bets, the neighbours at the rail and the results. Each hearing's price is also on its row in the yard. Stakes are in credits only, and credits are cleared at the Audit."),
    h("div.tote-tabs", tabBtn("board", "The board"), tabBtn("slips", `Your bets (${openN} open${unread ? `, ${unread} to read` : ""})`), tabBtn("neighbours", "Neighbours"), tabBtn("records", "Results")),
  );
  scheduleStrip(ctx);
  // #tote/watch:<fixture id> (or "watch:last") opens a recorded fight's replay over the results, once per visit.
  if (sub?.startsWith("watch:")) {
    const fid = sub.slice("watch:".length);
    const rec = fid === "last" ? [...t.results].reverse().find((r) => r.outcome !== "void") : t.results.find((r) => r.fid === fid);
    el.append(resultsTab(ctx, t));
    if (rec && watchedFor !== sub) { watchedFor = sub; watch(ctx, rec); }
    return;
  }
  watchedFor = "";
  if (tab === "slips") { el.append(h("div.tote-wrap", slipsTab(ctx, t), h("div", weekPanel(ctx, t), howPanel(ctx)))); return; }
  if (tab === "neighbours") { el.append(neighboursTab(ctx, t)); return; }
  if (tab === "records") { el.append(resultsTab(ctx, t)); return; }
  if (focus) formOpen = focus;
  el.append(h("div.tote-wrap", h("div", auditPanel(ctx, t, focus), challengePanel(ctx, focus), boardPanel(ctx, t, focus)), h("div", slipPanel(ctx, t), weekPanel(ctx, t), howPanel(ctx))));
  if (focus) requestAnimationFrame(() => el.querySelector(".tote-hl")?.scrollIntoView({ block: "center" }));
}

/** #tote/demo: a full board, a slip being built with two selections, and a slip on each of the four rows. */
function setupDemo(ctx: Ctx): void {
  const t = slice(ctx);
  const n = now(ctx);
  if (t.demo) return;
  t.demo = true;
  // The closest-priced bouts first, so the demo slips are on fights worth backing.
  const open = () => board(ctx).filter((f) => earlyOpen(f, n) && f.a.owner !== "you" && f.b.owner !== "you" && offer(t.markets[f.id]!, "a") && offer(t.markets[f.id]!, "b"))
    .sort((p, q) => Math.abs(t.markets[p.id]!.pA - 0.5) - Math.abs(t.markets[q.id]!.pA - 0.5));
  // A few whistles' worth of the residents' money first, so the pools have something in them.
  for (let k = 0; k < 3; k++) punterBets(t, desk(ctx), ctx.state.residents.filter((r) => !r.isPlayer && ctx.present(r.id)), ctx.rng(`tote.demo.${k}`));
  // Two fought there and then for the showing: one read and filed (Paid), one still to read (Fought).
  for (let k = 0; k < 2; k++) {
    const f = open()[0];
    if (!f) break;
    const r = ctx.engine.runFight([f.a, f.b], f.seed);
    const side: Side = (r.winner === f.b.id) === (k === 0) ? "b" : "a";
    const seed = f.seed;
    placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side }], stake: Math.min(k === 0 ? 100 : 60, mostAt([offer(t.markets[f.id]!, side) ?? [1, 1]])) });
    // Striking the slip moved the tape. For the showing the bout is fought on the seed it was tried on.
    f.seed = seed;
    f.result = { winner: r.winner, seconds: r.seconds, summary: r.summary.join(" ") };
    settleAll(ctx);
    if (k === 0) fileRead(ctx);
  }
  // One closed (a pool stake on a fight at the next whistle), one open, and two singles on the slip being built.
  const soon = board(ctx).find((f) => f.shift === n + 1 && f.a.owner !== "you" && f.b.owner !== "you");
  if (soon) placeSlip(ctx, { who: "you", legs: [{ fid: soon.id, side: "a", pool: true }], stake: 40 });
  const rest = open();
  const under = (f: Fixture): Side => (t.markets[f.id]!.pA >= 0.5 ? "b" : "a");
  if (rest[0]) placeSlip(ctx, { who: "you", legs: [{ fid: rest[0].id, side: under(rest[0]) }], stake: Math.min(80, mostAt([offer(t.markets[rest[0].id]!, under(rest[0])) ?? [1, 1]])) });
  draft = [];
  if (rest[1]) draft.push({ fid: rest[1].id, side: "a", pool: false });
  if (rest[2]) draft.push({ fid: rest[2].id, side: "b", pool: false });
  const lead = tipsters(ctx).find((x) => x.who !== "you");
  if (lead) follow(ctx, lead.who);
  setTimeout(() => ctx.redraw(), 0);
}
