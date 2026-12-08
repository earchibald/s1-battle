/**
 * STATE OF THE WORKS: the screen. It is how a resident learns that the places are joined, so every row says what is
 * different, on which place, who caused it and until when, and links to the place.
 */
import type { MainId } from "../../core/keys";
import type { Ctx } from "../../core/types";
import { button, fold, h, note, para, screen, table, tag, toast } from "../../ui/kit";
// The Audit's panels and the town's picture are the audit system's (yard5 is moving the picture to a sheet of its own at
// the gates). Read through the module so that a panel renamed or gone there leaves this screen standing.
import * as AV from "../audit/view";
import {
  COLUMN_LABEL, FIRSTS, FIRST_IN_TOWN_CREDITS, MAINS, MAIN_IDS, MARK_AT, MARK_NAMES, MARK_WHAT, MARK_WIN, ON_THE_CARD, PLACE_LABEL, lower,
  type Column, type PlaceId, type SettingDef,
} from "./model";
import {
  S, available, canTurn, countRows, crewLabel, digest, effective, firstsTaken, giveTurn, hatchRows, inductionEra, leadingCrew, liveRows, mainStanding,
  markText, setupDemo, shares, strayRows, tally, waiting,
} from "./rules";

const AUDIT = AV as unknown as {
  auditPanel?: (ctx: Ctx) => HTMLElement | null;
  picturePanel?: (ctx: Ctx) => HTMLElement | null;
  mountPicture?: (el: HTMLElement, ctx: Ctx, sub?: string) => unknown;
};

const CSS = `
.ko-lede { color: var(--dim); max-width: 92ch; margin-bottom: 12px; }
.ko-main { border-top: 1px solid var(--line); padding: 12px 0 8px; }
.ko-main:first-child { border-top: none; padding-top: 0; }
.ko-main-head { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; margin-bottom: 4px; }
.ko-main-head h4 { font: 21px/1.1 var(--head); letter-spacing: 0.04em; text-transform: uppercase; margin: 0; font-weight: 400; }
.ko-where { font: 12px var(--mono); color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em; }
.ko-how { margin: 0 0 4px; max-width: none; }
.ko-settings td { font-size: 13px; }
.ko-settings td.ko-set { white-space: nowrap; font-weight: 600; }
.ko-settings td.ko-set .tag { display: inline-block; margin-top: 3px; font-weight: 400; }
.ko-settings tr.ko-on td { background: rgba(127, 212, 160, 0.07); }
.ko-settings .ko-none { color: var(--dim); }
.ko-turn { background: var(--bg3); border: 1px solid var(--amber); border-radius: 5px; padding: 8px 12px; margin: 8px 0 0; }
.ko-turn p { max-width: none; margin: 0 0 6px; }
.ko-count { display: grid; grid-template-columns: minmax(180px, 1.1fr) minmax(160px, 1fr) auto; gap: 4px 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.ko-count:last-child { border-bottom: none; }
.ko-count .ko-next { grid-column: 1 / -1; color: var(--dim); font-size: 13px; }
.ko-meter { position: relative; height: 20px; background: #0c1a16; border: 1px solid var(--line); border-radius: 3px; overflow: hidden; }
.ko-meter .fill { position: absolute; inset: 0 auto 0 0; background: var(--green2); }
.ko-meter .tick { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--amber); }
.ko-meter .lbl { position: absolute; right: 6px; top: 0; font: 11.5px/18px var(--mono); text-shadow: 0 0 3px #0c1a16, 0 0 3px #0c1a16; }
.ko-sub { font: 12px var(--mono); color: var(--dim); text-transform: uppercase; letter-spacing: 0.08em; margin: 14px 0 4px; }
.ko-ticks { position: relative; height: 14px; font: 10.5px var(--mono); color: var(--dim); }
.ko-ticks span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
.ko-ticks span:last-child { transform: translateX(-100%); }
.ko-mark { border-top: 1px solid var(--line); padding: 8px 0; }
.ko-mark:first-of-type { border-top: none; }
.ko-mark h4 { font: 13px var(--mono); text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 3px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.ko-mark p { margin: 0 0 3px; font-size: 13.5px; }
.ko-fresh { color: var(--amber); font: 11px var(--mono); text-transform: uppercase; letter-spacing: 0.06em; margin-left: 6px; }
.ko-link { white-space: nowrap; }
.ko-say { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 8px; }
#ko-strays .panel-body, #ko-effects .panel-body { overflow-x: auto; }
#ko-strays td { font-size: 13px; }
.ko-card li { margin-bottom: 6px; }
.ko-card ul { margin: 0; padding-left: 18px; }
details.ko-more summary { cursor: pointer; font: 12px var(--mono); color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em; margin: 4px 0; }
@media (max-width: 760px) { .ko-count { grid-template-columns: 1fr; } .ko-settings { display: block; overflow-x: auto; } }
`;

function css(): void {
  if (document.getElementById("ko-css")) return;
  document.head.append(h("style", { id: "ko-css" }, CSS));
}
function link(ctx: Ctx, place: PlaceId, label?: string): HTMLElement {
  if (place === "knockon") return h("span.ko-where", label ?? PLACE_LABEL[place]);
  return h("span.ko-link", button(label ?? PLACE_LABEL[place], () => ctx.go(place), { title: `Go to ${PLACE_LABEL[place].replace(/^The /, "the ").replace(/^Working/, "the working")}` }));
}

function meter(n: number, max: number, ticks: [number, string][], label: string): HTMLElement {
  const pct = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / Math.max(1, max)))}%`;
  return h("div",
    h("div.ko-meter", h("div.fill", { style: { width: pct(n) } }), ticks.map(([v]) => h("div.tick", { style: { left: `calc(${pct(v)} - 1px)` } })), h("span.lbl", label)),
    h("div.ko-ticks", ticks.map(([v, t]) => h("span", { style: { left: pct(v) } }, t))));
}

function cellsFor(set: SettingDef, col: Column): HTMLElement {
  const cells = set.cells.filter((c) => c.col === col);
  return cells.length ? h("span", cells.map((c) => c.text).join(" ")) : h("span.ko-none", "No change.");
}

function mainBlock(ctx: Ctx, id: MainId): HTMLElement {
  const s = S(ctx), m = s.mains[id], def = MAINS[id], cur = effective(m), st = mainStanding(ctx, id), can = canTurn(ctx);
  const t = tally(s, id), total = Object.values(t).reduce((a, b) => a + b, 0), mine = s.turns.you;
  const cols: Column[] = ["floors", "town", "offices", "deep"];
  const head = ["Setting", ...cols.map((c) => COLUMN_LABEL[c])];
  if (m.unlocked) head.push("The count for Monday");
  // The say buttons sit under the table, not in a column of it, so that on a phone they are not scrolled off to the side.
  const sayRow: (HTMLElement | string)[] = [];
  const rows = available(s, id).map((set) => {
    const on = set.id === cur;
    const name = h("div", set.label, h("br"),
      on ? tag("in force", "good") : null, on ? " " : null,
      set.company ? tag("the Company's", "dim") : null,
      set.third ? tag("third setting, new this era", "note") : null,
      !on && set.id === m.voted ? tag("the town's vote", "dim") : null);
    const row: (HTMLElement | string | null)[] = [name, ...cols.map((c) => cellsFor(set, c))];
    if (m.unlocked) {
      const n = t[set.id] ?? 0;
      row.push(h("div", meter(n, Math.max(total, 1), [], `${n} ${n === 1 ? "resident" : "residents"}`), m.double && !set.company ? h("span.ko-fresh", "counts double") : null));
      if (mine) { if (mine.main === id && mine.setting === set.id) sayRow.push(tag(`your say, counted: ${set.label}`, "good")); }
      else if (!can.ok) { if (!sayRow.length) sayRow.push(h("span.ko-none", can.why)); }
      // One press gives the say and it is counted at once (the verdict's fault: a second press on a second button was
      // needed, nothing said so, and the say given on Thursday had not counted).
      else sayRow.push(button(`Give my say: ${set.label}`, () => {
        const ok = giveTurn(ctx, "you", id, set.id);
        toast(ok ? `Your say is given and counted: ${lower(def.name)} ${set.label}.` : "Your say was not taken.", ok ? "good" : "bad");
        ctx.redraw();
      }, { tone: "go", title: "One press gives it, and it is counted at once. One say a week, on any one main; it cannot be taken back, and it costs no charge." }));
    }
    return { row, on };
  });
  const tbl = table(head, rows.map((r) => r.row), { class: "ko-settings" });
  tbl.querySelectorAll("tbody tr").forEach((tr, i) => { if (rows[i]?.on) tr.classList.add("ko-on"); tr.firstElementChild?.classList.add("ko-set"); });

  const body = m.unlocked || m.thrown || m.order ? tbl : fold("What each setting does, once the main is open", tbl);
  return h("div.ko-main", { id: `ko-main-${id}` },
    h("div.ko-main-head", h("h4", def.name), h("span.ko-where", `Level ${def.level}, ${def.horizon}`), tag(st.setting, m.unlocked || m.thrown || m.order ? "note" : "dim")),
    h("p.ko-how", st.how, m.thrown || m.order ? ` Voted setting: ${st.voted}.` : ""),
    note(def.divides),
    m.unlocked && sayRow.length ? h("div.row.ko-say", sayRow) : null,
    body);
}

function mainsPanel(ctx: Ctx): HTMLElement {
  const s = S(ctx), can = canTurn(ctx), mine = s.turns.you, open = MAIN_IDS.filter((id) => s.mains[id].unlocked), wait = waiting(ctx);
  const say = mine && mine.main ? `Your say this week is given and counted: ${lower(MAINS[mine.main as MainId].name)}, ${MAINS[mine.main as MainId].settings.find((x) => x.id === mine.setting)?.label ?? mine.setting}.`
    : can.ok ? "Your say this week is not given. One press below gives it, and it counts at once." : can.why;
  return h("section.panel", { id: "ko-mains" }, h("h3.panel-title", "The mains"), h("div.panel-body",
    para("Four mains in the Deep still feed the works above. Once a main is open, every resident has one say a week on any one main, given here at the pit top. The count closes Sunday 22.00, and each main takes the winning setting at Monday 06.00. A tie leaves it where it was. A resident who reaches a main in person can throw it by hand for three shifts."),
    wait
      ? h("div.ko-turn", para(h("strong", say), ` ${wait.opens}`), para("You have no say to give until then. Any resident's throw opens it, yours included."))
      : h("div.ko-turn", para(h("strong", say), ` ${open.length} of 4 mains open. Your say given in ${s.ambition.weeks} of 6 weeks this era, ${s.ambition.won} of 3 on the winning side.`)),
    mainsBlocks(ctx)));
}
/** Each main; for a newcomer, the mains still with the Company (nothing to give a say on) are behind one closed row. */
function mainsBlocks(ctx: Ctx): HTMLElement[] {
  const s = S(ctx), live = (id: MainId) => s.mains[id].unlocked || !!s.mains[id].thrown || !!s.mains[id].order;
  if (!ctx.newcomer()) return MAIN_IDS.map((id) => mainBlock(ctx, id));
  const shut = MAIN_IDS.filter((id) => !live(id));
  return [...MAIN_IDS.filter(live).map((id) => mainBlock(ctx, id)),
    ...(shut.length ? [fold(shut.length === MAIN_IDS.length ? "The four mains, all with the Company" : `The ${shut.length === 1 ? "main" : "mains"} still with the Company`, shut.map((id) => mainBlock(ctx, id)))] : [])];
}

/**
 * Until the first main opens there is nothing on this screen for a resident to do. Say so, and say what each part of the
 * board will show and what brings it.
 */
function earlyPanel(ctx: Ctx): HTMLElement | null {
  const wait = waiting(ctx);
  if (!wait) return null;
  return h("section.panel", { id: "ko-early" }, h("h3.panel-title", "Nothing to do here yet"), h("div.panel-body",
    para(`${wait.opens} Go below and throw an inset yourself: your first throw on each level pays 1 brass. `, link(ctx, "deep"))));
}

/** The old hands' hatches open in town: off the board's face, behind a closed row (the hooter said each when it opened). */
function hatchPanel(ctx: Ctx): HTMLElement | null {
  const rows = hatchRows(ctx);
  if (!rows.length) return null;
  return h("section.panel", { id: "ko-hatches" }, h("h3.panel-title", "Hatches open in town"), h("div.panel-body",
    table(["Hatch", "What it does", "Open to", "Brought up by"], rows.map((x) => [x.name, x.what.split(":").slice(1).join(":").trim() || x.what, x.until, x.by]))));
}

function effectsPanel(ctx: Ctx): HTMLElement {
  const rows = liveRows(ctx).filter((r) => !r.group.startsWith("hatch:")), passing = rows.filter((r) => !r.era), standing = rows.filter((r) => r.era);
  const what = (r: (typeof rows)[number]) => h("span", r.what, r.fresh ? h("span.ko-fresh", "new") : null);
  return h("section.panel", { id: "ko-effects" }, h("h3.panel-title", `In force now (${rows.length})`), h("div.panel-body",
    note("Each line names the resident or order that caused it. Press the place to go there."),
    passing.length ? table(["Where", "What is different", "Because", "Until"], passing.map((r) => [link(ctx, r.place), what(r), r.cause, r.until]))
      : note("Nothing is in force beyond the Company's own settings."),
    standing.length ? [
      h("h4.ko-sub", `Standing until the Audit (${standing.length})`),
      table(["Where", "What is different", "Because"], standing.map((r) => [link(ctx, r.place), what(r), r.cause])),
    ] : null));
}

function countsPanel(ctx: Ctx): HTMLElement {
  const rows = countRows(ctx), sh = shares(ctx);
  return h("section.panel", { id: "ko-counts" }, h("h3.panel-title", "Town counts"), h("div.panel-body",
    note(`Each deed counts once for each resident. The town is ${sh.town}: the first to do it brings one change, a tenth of the town (${sh.tenth}) a second, and half the town (${sh.half}) a third that lasts the era. Your own first pays you whether or not you were the town's first.`),
    rows.map((c) => h("div.ko-count",
      h("div", h("strong", c.label), h("br"), h("span.ko-where", c.first ? `first: ${c.first}` : "nobody yet"), " ", c.closed ? tag("closed", "dim") : c.you ? tag("you have", "good") : tag("you have not", "dim")),
      meter(c.n, c.half, [[1, "1"], [c.tenth, `${c.tenth}`], [c.half, `${c.half}`]], `${c.n} ${c.n === 1 ? "resident" : "residents"}`),
      link(ctx, c.place),
      h("div.ko-next", c.next ? `Next, at ${c.next.need}: ${c.next.brings}.` : "Closed: half the town has done it. Nothing more to move here this era.")))));
}

function straysPanel(ctx: Ctx): HTMLElement {
  const rows = strayRows(ctx);
  return h("section.panel", { id: "ko-strays" }, h("h3.panel-title", "Abroad"), h("div.panel-body",
    note("A named stray met in the Deep and left unbeaten is woken. It walks up a level a shift toward the lines of the crew that woke it and dens beside one. The line still runs; the stray takes half of each shift's output and keeps it. Whoever clears it takes the bounty and everything it has taken."),
    rows.length ? table(["Stray", "Where it is", "Whose doing", "Hoard", "Bounty", "Go"], rows.map((y) => [
      h("span", h("strong", y.name), h("br"), y.party ? tag("Head Office", "bad") : tag(`Class ${y.grade}`, "note"), y.yours ? [" ", tag("yours to mind", "bad")] : null),
      y.where, y.woke, y.hoard, `${y.bounty} cr`,
      link(ctx, y.place),
    ])) : note("No stray is abroad.")));
}

function headPanel(ctx: Ctx): HTMLElement {
  const s = S(ctx), lead = leadingCrew(ctx), top = MARK_AT[2]!;
  const tones = { pending: "dim", announced: "note", live: "bad", done: "good" } as const;
  const words = { pending: "not reached", announced: "announced", live: "in force", done: "closed" } as const;
  return h("section.panel", { id: "ko-head" }, h("h3.panel-title", "Head Office"), h("div.panel-body",
    note("Head Office keeps a file on the town. Lines taken, pit officials beaten, mains opened and strongrooms opened add to it. It has three marks. Each answer is posted ahead and falls on the crew that holds the most lines, not on the town. Each carries something to be won."),
    meter(Math.min(s.head.file, top), top, MARK_AT.map((v, i) => [v, `${["first", "second", "third"][i]} mark, ${v}`] as [number, string]), `file ${s.head.file}`),
    para(lead ? `${crewLabel(ctx, lead.crewId)} holds the most lines (${lead.count}). The next answer is aimed there.` : "No crew holds a line yet, so Head Office has nobody to aim at."),
    [0, 1, 2].map((i) => {
      const mk = s.head.marks[i]!;
      return h("div.ko-mark",
        h("h4", `${["First", "Second", "Third"][i]} mark: ${MARK_NAMES[i]}`, tag(words[mk.state], tones[mk.state])),
        h("p", markText(ctx, i)),
        h("p.note", MARK_WHAT[i]!, " ", h("em", `To be won: ${MARK_WIN[i]}`)));
    })));
}

function cardPanel(ctx: Ctx): HTMLElement {
  const s = S(ctx);
  return h("section.panel.ko-card", { id: "ko-card" }, h("h3.panel-title", `Era card, Era ${ctx.state.clock.era}`), h("div.panel-body",
    note(ctx.state.clock.era > 1
      ? "Drawn at the Audit from what the town did last era. It stands for all eight weeks."
      : "The first era's card, drawn at the founding of the Works. It stands for all eight weeks; later cards are drawn at each Audit from what the town did."),
    h("ul", s.card.map((c) => h("li", c.text, " ", c.place === "knockon" ? null : link(ctx, c.place)))),
    h("h4.ko-where", { style: { margin: "12px 0 4px" } }, "Your own firsts this era"),
    note(`The first time you do each of these you are paid on the spot. Being the first in the whole town pays ${FIRST_IN_TOWN_CREDITS} cr on top.`),
    table(["Your first time", "Pays", "Taken", ""], FIRSTS.map((f) => {
      const n = firstsTaken(s, f.id), card = f.card && inductionEra(ctx);
      return [f.label, card ? cap(`${ON_THE_CARD} ${f.pays}`) : `${cap(f.pays)}${f.per === "once" ? "" : `, ${f.per}`}`,
        n ? tag(card ? "on the card" : f.per === "once" ? "paid" : `${n} paid`, "good") : tag("open", "dim"), link(ctx, f.place)];
    }))));
}
function cap(t: string): string { return t ? t[0]!.toUpperCase() + t.slice(1) : t; }

export function mount(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  css();
  // The demo hands your crew a line: only on an unsaved ?fresh visit (screenshots), never in a saved game.
  if (sub === "demo" && /[?&]fresh/.test(location.search)) setupDemo(ctx);
  const st = ctx.state;
  if (sub === "audit" || sub === "picture") return auditView(el, ctx, sub);
  const audit = AUDIT.auditPanel?.(ctx) ?? null;
  const strays = strayRows(ctx).length ? straysPanel(ctx) : null;
  const hatches = hatchPanel(ctx);
  const opened = (id: string) => ({ open: sub === id });
  // A newcomer sees what they can act on; the rest of the board is behind one closed row each (keeper three, R6).
  const newcomer = ctx.newcomer();
  const reading: HTMLElement[] = newcomer
    ? [fold("What is in force, and who caused it", effectsPanel(ctx), opened("effects")), ...(strays ? [fold("Strays abroad", strays, opened("strays"))] : []), fold("The era card, and your own firsts", cardPanel(ctx), opened("card"))]
    : [effectsPanel(ctx), ...(strays ? [strays] : []), cardPanel(ctx)];
  // The counts, the hatches and Head Office's file are never on the board's face: the hooter tells each when it happens.
  const folded: HTMLElement[] = [
    fold("Town counts", countsPanel(ctx), opened("counts")),
    ...(hatches ? [fold("Hatches open in town", hatches, opened("hatches"))] : []),
    fold("Head Office's file", headPanel(ctx), opened("head")),
  ];
  const board: HTMLElement[] = [
    h("p.ko-lede", "The pit-top board. Whatever one resident does that changes another place is posted here, with their name."),
    screen(digest(ctx), { title: `State of the Works  |  Era ${st.clock.era}, Week ${ctx.week()}` }),
    ...(audit ? [audit] : []),
    ...[earlyPanel(ctx), pictureLine(ctx)].filter((x): x is HTMLElement => !!x),
    mainsPanel(ctx),
    ...reading,
    ...folded,
  ];
  // The first week of the first era: one line, and the board behind one closed row, unless a say can be given.
  if (st.clock.era === 1 && ctx.week() < 2 && !canTurn(ctx).ok && !sub && !audit) {
    const given = !!S(ctx).turns.you?.main;
    el.append(h("h2", "State of the Works"),
      h("p.ko-lede", given ? "Your say on the mains this week is given and counted. Nothing else here is yours to do this week."
        : "Nothing here is yours to do yet. The mains stay with the Company until a resident throws the Level 3 inset; then you have one say a week on them, given here."),
      fold("The pit-top board", board));
    return;
  }
  el.append(h("h2", "State of the Works"), ...board);
  const target = sub && sub !== "demo" ? el.querySelector(`#ko-${sub}`) : null;
  if (!target) return;
  const timer = setTimeout(() => target.scrollIntoView({ block: "start" }), 0);
  return () => clearTimeout(timer);
}

const pictures = (ctx: Ctx): { era: number }[] => {
  const p = (ctx.state.places.audit as { pictures?: unknown } | undefined)?.pictures;
  return Array.isArray(p) ? (p as { era: number }[]) : [];
};
/** The town's picture hangs at the gates now: one line here pointing to it. */
function pictureLine(ctx: Ctx): HTMLElement | null {
  const last = pictures(ctx).at(-1);
  if (!last) return null;
  return h("p.ko-turn", `The town's picture of Era ${last.era} hangs at the gates. `, button("The town's picture", () => ctx.go("knockon", "picture")));
}
/**
 * #knockon/audit and #knockon/picture: the Audit's panel and the town's picture, as the audit system draws them. Where it
 * has a sheet of its own for the picture (`mountPicture`) that is drawn; else its panel; else a line saying none is taken.
 */
function auditView(el: HTMLElement, ctx: Ctx, sub: string): void | (() => void) {
  el.append(h("h2", "State of the Works"), h("p.ko-lede", button("The pit-top board", () => ctx.go("knockon"))));
  const audit = AUDIT.auditPanel?.(ctx) ?? null;
  if (audit && sub === "audit") el.append(audit);
  const host = h("div", { id: "ko-picture-sheet" });
  let done: unknown = null;
  if (typeof AUDIT.mountPicture === "function") {
    done = AUDIT.mountPicture(host, ctx, sub);
    if (done instanceof Node) host.append(done);
  } else {
    const panel = AUDIT.picturePanel?.(ctx) ?? null;
    if (panel) host.append(panel);
  }
  if (!host.childNodes.length) host.append(h("p.ko-lede", "No picture has been taken yet. The town's picture is taken at the gates when the Audit closes an era."));
  el.append(host);
  if (audit && sub === "picture") el.append(audit);
  return typeof done === "function" ? (done as () => void) : undefined;
}
