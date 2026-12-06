/**
 * STATE OF THE WORKS: the screen. It is how a resident learns that the places are joined, so every row says what is
 * different, on which place, who caused it and until when, and links to the place.
 */
import type { MainId } from "../../core/keys";
import type { Ctx } from "../../core/types";
import { button, facts, grid, h, note, para, screen, table, tag, toast } from "../../ui/kit";
import { auditPanel, picturePanel } from "../audit/view";
import {
  COLUMN_LABEL, FIRSTS, FIRST_IN_TOWN_CREDITS, MAINS, MAIN_IDS, MARK_AT, MARK_NAMES, MARK_WHAT, MARK_WIN, ON_THE_CARD, PLACE_LABEL, lower,
  type Column, type PlaceId, type SettingDef,
} from "./model";
import {
  S, available, canTurn, countRows, crewLabel, digest, effective, firstsTaken, giveTurn, inductionEra, leadingCrew, liveRows, mainStanding,
  markText, setupDemo, shares, strayRows, tally, waiting,
} from "./rules";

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
#ko-strays .panel-body, #ko-effects .panel-body { overflow-x: auto; }
#ko-strays td { font-size: 13px; }
.ko-card li { margin-bottom: 6px; }
.ko-card ul { margin: 0; padding-left: 18px; }
details.ko-more summary { cursor: pointer; font: 12px var(--mono); color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em; margin: 4px 0; }
@media (max-width: 760px) { .ko-count { grid-template-columns: 1fr; } .ko-settings { display: block; overflow-x: auto; } }
`;

/** Which setting the player is about to give a turn to (a two-step, since a turn cannot be taken back). */
let pending: { main: MainId; setting: string } | null = null;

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
  if (m.unlocked) head.push("Turns for Monday", "Your turn");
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
      row.push(h("div", meter(n, Math.max(total, 1), [], `${n} ${n === 1 ? "turn" : "turns"}`), m.double && !set.company ? h("span.ko-fresh", "counts double") : null));
      if (mine) row.push(mine.main === id && mine.setting === set.id ? tag("your turn, given", "good") : "");
      else if (!can.ok) row.push(h("span.ko-none", can.why));
      else row.push(button(`Give my turn: ${set.short}`, () => { pending = { main: id, setting: set.id }; ctx.redraw(); }, { tone: pending?.main === id && pending.setting === set.id ? "go" : "plain", title: "One turn a week, on any one main. It costs no charge." }));
    }
    return { row, on };
  });
  const tbl = table(head, rows.map((r) => r.row), { class: "ko-settings" });
  tbl.querySelectorAll("tbody tr").forEach((tr, i) => { if (rows[i]?.on) tr.classList.add("ko-on"); tr.firstElementChild?.classList.add("ko-set"); });

  const confirm = pending && pending.main === id ? (() => {
    const set = def.settings.find((x) => x.id === pending!.setting)!;
    return h("div.ko-turn",
      para(`Your one turn this week goes on ${lower(def.name)}, ${set.label}. It cannot be taken back, and it costs no charge. If this setting wins the count, it is in force for the whole town from Monday 06.00.`),
      h("div.row",
        button("Give my turn", () => {
          const ok = giveTurn(ctx, "you", id, set.id);
          pending = null;
          toast(ok ? `Turn given: ${def.short.toLowerCase()} ${set.label}.` : "The turn was not taken.", ok ? "good" : "bad");
          ctx.redraw();
        }, { tone: "go" }),
        button("Not yet", () => { pending = null; ctx.redraw(); })));
  })() : null;

  const body = m.unlocked || m.thrown || m.order ? tbl : h("details.ko-more", h("summary", "What each setting does, once the main is open"), tbl);
  return h("div.ko-main", { id: `ko-main-${id}` },
    h("div.ko-main-head", h("h4", def.name), h("span.ko-where", `Level ${def.level}, ${def.horizon}`), tag(st.setting, m.unlocked || m.thrown || m.order ? "note" : "dim")),
    h("p.ko-how", st.how, m.thrown || m.order ? ` Voted setting: ${st.voted}.` : ""),
    note(def.divides),
    body, confirm);
}

function mainsPanel(ctx: Ctx): HTMLElement {
  const s = S(ctx), can = canTurn(ctx), mine = s.turns.you, open = MAIN_IDS.filter((id) => s.mains[id].unlocked), wait = waiting(ctx);
  const turn = mine && mine.main ? `Your turn this week is given: ${lower(MAINS[mine.main as MainId].name)}, ${MAINS[mine.main as MainId].settings.find((x) => x.id === mine.setting)?.label ?? mine.setting}.`
    : can.ok ? "Your turn this week is unspent." : can.why;
  return h("section.panel", { id: "ko-mains" }, h("h3.panel-title", "The mains"), h("div.panel-body",
    para("Four mains in the Deep still feed the works above. Once a main is open, every resident has one turn a week on any one main, given here at the pit top. The count closes Sunday 22.00, and each main takes the winning setting at Monday 06.00. A tie leaves it where it was. A resident who reaches a main in person can throw it by hand for three shifts."),
    wait
      ? h("div.ko-turn", para(h("strong", turn), ` ${wait.opens}`), wait.above.length ? para(`Insets thrown above it: ${wait.aboveText}`) : null, para("You have no turn to give until then. Any resident's throw opens it, yours included."))
      : h("div.ko-turn", para(h("strong", turn), ` ${open.length} of 4 mains open. Turns given in ${s.ambition.weeks} of 6 weeks this era, ${s.ambition.won} of 3 on the winning side.`)),
    MAIN_IDS.map((id) => mainBlock(ctx, id))));
}

/**
 * Until the first main opens there is nothing on this screen for a resident to do. Say so, and say what each part of the
 * board will show and what brings it.
 */
function earlyPanel(ctx: Ctx): HTMLElement | null {
  const wait = waiting(ctx);
  if (!wait) return null;
  const s = S(ctx), thrown = wait.above.filter((a) => a.n > 0);
  return h("section.panel", { id: "ko-early" }, h("h3.panel-title", "Nothing to do here yet"), h("div.panel-body",
    para("This board is for reading until the first main opens. It fills as residents go below, and this is what each part will show."),
    facts([
      ["The mains", `${wait.opens} From then every resident has one turn a week on it, given here.`],
      ["Insets so far", thrown.length ? `${thrown.map((a) => `Level ${a.level} by ${a.names}`).join("; ")}. The cage starts a resident at the deepest inset they have thrown themselves.` : "None thrown yet, on any level."],
      ["In force now", "A line is entered when a count is crossed, an old hand is brought up or a main moves. Each names who caused it."],
      ["Town counts", "A line is entered the first time any resident does a deed: an inset thrown, a pit official beaten, a strongroom opened. The four insets that open a main are listed from the start."],
      ["Abroad", "Empty until somebody meets a named stray in the Deep and leaves it standing."],
      ["Head Office", `The file stands at ${s.head.file}. Nothing is answered before it reaches ${MARK_AT[0]}.`],
      ["Yours to do", h("span", "Go below and throw an inset. Your first throw on each level pays 1 brass, and it is counted here under your name. ", link(ctx, "deep"))],
    ])));
}

function effectsPanel(ctx: Ctx): HTMLElement {
  const rows = liveRows(ctx), passing = rows.filter((r) => !r.era), standing = rows.filter((r) => r.era);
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
  el.append(
    h("h2", "State of the Works"),
    h("p.ko-lede", "The pit-top board. Whatever one resident does that changes another place is posted here, with their name."),
    screen(digest(ctx), { title: `State of the Works  |  Era ${st.clock.era}, Week ${ctx.week()}` }),
    auditPanel(ctx) ?? "",
    earlyPanel(ctx) ?? "",
    picturePanel(ctx) ?? "",
    mainsPanel(ctx),
    effectsPanel(ctx),
    grid(countsPanel(ctx), h("div", straysPanel(ctx), headPanel(ctx))),
    cardPanel(ctx),
  );
  const target = sub && sub !== "demo" ? el.querySelector(`#ko-${sub}`) : null;
  if (!target) return;
  const timer = setTimeout(() => target.scrollIntoView({ block: "start" }), 0);
  return () => clearTimeout(timer);
}
