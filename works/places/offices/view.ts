/**
 * The Offices: the screen. A briefing sheet before clocking in, the visit (the department as a plan, the room as a floor and a
 * timetable of three beats, the time card, what you carry, the turn's actions), and a debrief after.
 * Touches the DOM; the rules are in model.ts and night.ts.
 */
import { EV } from "../../core/keys";
import { possessive, type Ctx } from "../../core/types";
import { button, fold, h, note, panel, table, tag, toast } from "../../ui/kit";
import * as E from "./model";
import type { Act, Art, BotAct, Box, Machine, Person, Room, Visit } from "./model";
import * as N from "./night";
import { advise, adviseNext, blindSpots, follows, ORDERS, type NextStep } from "./policy";

// ---- transient screen state (not saved)
/** The beats pencilled in, the tender's act, and the beat chosen for the tender before its act is. */
interface Draft { me: (Act | null)[]; bot: BotAct | null; botBeat: number | null }
let draft: Draft = { me: [null, null, null], bot: null, botBeat: null };
let sel = 0;
/** The last act letter pressed, so that the same letter again at once moves on to the next of its kind. */
let lastPress: { k: string; beat: number | "bot"; i: number; at: number } | null = null;
/** The partner's order last given, said under the orders until the next turn or walk. */
let orderNote: { key: string; text: string } | null = null;
let draftKey = "";
let briefDept: string | null = null;
let memoOpen = -1;

const NS = "http://www.w3.org/2000/svg";
type Kid = Node | string | number | null | undefined | false | Kid[];
function sv(tagName: string, attrs: Record<string, unknown> = {}, ...kids: Kid[]): SVGElement {
  const el = document.createElementNS(NS, tagName);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "onclick" && typeof v === "function") { el.addEventListener("click", v as EventListener); el.classList.add("ofc-click"); }
    else if (k === "class") el.setAttribute("class", `${el.getAttribute("class") ?? ""} ${String(v)}`.trim());
    else el.setAttribute(k, String(v));
  }
  const add = (ks: Kid[]) => { for (const c of ks) { if (c === null || c === undefined || c === false) continue; if (Array.isArray(c)) add(c); else el.append(c instanceof Node ? c : String(c)); } };
  add(kids);
  return el;
}
/** SVG text. A `fill` in `extra` goes in as a style, since the class sets a fill and a bare attribute would lose to it. */
const txt = (x: number, y: number, s: string | number, cls = "ofc-t", extra: Record<string, unknown> = {}) => {
  const { fill, ...rest } = extra;
  return sv("text", { x, y, class: cls, style: fill ? `fill:${String(fill)}` : undefined, ...rest }, s);
};

const CSS = `
.ofc-head { font: 13px var(--mono); letter-spacing: 0.06em; color: var(--ink); background: var(--green); padding: 6px 10px; border-radius: 4px 4px 0 0; display: flex; gap: 18px; flex-wrap: wrap; text-transform: uppercase; }
.ofc-sub { font: 12.5px var(--mono); color: var(--dim); padding: 5px 10px 7px; background: var(--bg2); border: 1px solid var(--line); border-top: none; border-radius: 0 0 4px 4px; margin-bottom: 10px; }
.ofc-sub b { color: var(--ink); font-weight: 600; } .ofc-sub .bad { color: var(--red); } .ofc-sub .warn { color: var(--amber); }
.ofc-svg { display: block; width: 100%; height: auto; background: #0e1e19; border: 1px solid var(--line); border-radius: 5px; margin-bottom: 10px; }
.ofc-t { font: 11px var(--mono); fill: var(--ink); } .ofc-s { font: 9.5px var(--mono); fill: var(--dim); } .ofc-dim { font: 11px var(--mono); fill: var(--dim); }
.ofc-hd { font: 15px var(--head); fill: var(--ink); letter-spacing: 0.06em; } .ofc-amb { font: 11px var(--mono); fill: var(--amber); } .ofc-red { font: 11px var(--mono); fill: var(--red); font-weight: 600; }
.ofc-good { font: 11px var(--mono); fill: var(--good); } .ofc-ink { font: 9px var(--mono); fill: #1b1405; font-weight: 700; }
.ofc-room { fill: #1b332c; stroke: var(--line); stroke-width: 1.5; } .ofc-landing { fill: #25463c; } .ofc-here { stroke: var(--amber); stroke-width: 3; } .ofc-unseen { fill: #15261f; stroke-dasharray: 5 4; }
.ofc-tile { fill: #1b332c; stroke: var(--line); } .ofc-lane { fill: #132720; stroke: #2c463c; } .ofc-lane.sel { fill: #1d3a30; stroke: var(--ink); }
.ofc-torch { fill: #f0d36a; opacity: 0.2; } .ofc-danger { fill: none; stroke: var(--red); stroke-width: 2.5; }
.ofc-click { cursor: pointer; } .ofc-click:hover > rect:first-child { stroke: var(--ink); }
.ofc-card { display: flex; gap: 3px; flex-wrap: wrap; align-items: center; margin: 2px 0 6px; }
.ofc-box { width: 26px; height: 30px; border: 1.5px solid var(--dim); border-radius: 2px; font: 11px/28px var(--mono); text-align: center; color: var(--paper-ink); }
.ofc-box.t { background: var(--paper); border-color: var(--paper); } .ofc-box.w { background: #b9c9bd; border-color: #b9c9bd; }
.ofc-box.out { border-color: var(--amber); border-style: dashed; color: var(--amber); } .ofc-box.clock { border-style: dotted; opacity: 0.55; color: var(--dim); }
.ofc-cols { display: grid; grid-template-columns: minmax(0, 2.15fr) minmax(250px, 1fr); gap: 12px; align-items: start; }
@media (max-width: 900px) { .ofc-cols { grid-template-columns: minmax(0, 1fr); } }
.ofc-cols > div { min-width: 0; }
.ofc-slots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; }
.ofc-slot { border: 1px solid var(--line); border-radius: 4px; padding: 5px 8px; background: #132720; cursor: pointer; min-height: 54px; font: 12px var(--mono); }
.ofc-slot.sel { border-color: var(--amber); background: #22382f; } .ofc-slot .k { color: var(--dim); font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; display: block; }
.ofc-slot .warn { color: var(--red); display: block; font-size: 11px; } .ofc-slot .ok { color: var(--good); display: block; font-size: 11px; } .ofc-slot .unsure { color: var(--amber); display: block; font-size: 11px; }
.ofc-acts { display: flex; flex-wrap: wrap; gap: 5px; margin: 4px 0 8px; } .ofc-acts .btn { padding: 4px 6px; font-size: 12px; }
.ofc-acts .btn b { color: var(--amber); font-weight: 600; margin-right: 5px; } .ofc-lab { font: 10.5px var(--mono); letter-spacing: 0.1em; color: var(--dim); text-transform: uppercase; margin: 8px 0 2px; }
.ofc-cost { font: 11.5px var(--mono); color: var(--dim); margin-left: 6px; }
.ofc-carry { font: 12.5px var(--mono); } .ofc-carry .it { display: flex; gap: 6px; align-items: center; justify-content: space-between; padding: 2px 0; border-bottom: 1px solid rgba(255,255,255,0.05); }
.ofc-carry .it .btn { padding: 1px 5px; font-size: 11px; } .ofc-carry .empty { color: var(--dim); }
.ofc-log { font: 12.5px/1.5 var(--mono); max-height: 260px; overflow-y: auto; background: #0c1a16; border: 1px solid var(--line); border-radius: 4px; padding: 8px 10px; }
.ofc-log div { padding-left: 14px; text-indent: -14px; } .ofc-log .turn { color: var(--amber); margin-top: 5px; } .ofc-log .beat { color: var(--dim); }
.ofc-log .bad { color: var(--red); } .ofc-log .good { color: var(--good); }
.ofc-banner { font: 13px var(--mono); padding: 7px 10px; border-radius: 4px; margin-bottom: 10px; border: 1px solid var(--amber); color: var(--amber); background: rgba(240,182,58,0.08); }
.ofc-banner.bad { border-color: var(--red); color: var(--red); background: rgba(226,105,79,0.1); }
.ofc-sheet { background: var(--paper); color: var(--paper-ink); font: 13px/1.5 var(--mono); padding: 14px 18px; border-radius: 3px; margin-bottom: 14px; }
.ofc-sheet h3 { color: var(--paper-ink); font-size: 24px; border-bottom: 2px solid var(--paper-ink); margin-bottom: 8px; padding-bottom: 2px; }
.ofc-sheet h4 { font: 700 11.5px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; margin: 14px 0 3px; color: #7a2f1c; }
.ofc-sheet table { border-collapse: collapse; width: 100%; } .ofc-sheet td, .ofc-sheet th { text-align: left; padding: 2px 10px 2px 0; vertical-align: top; border-bottom: 1px dotted #9a927a; font-size: 12.5px; }
.ofc-sheet th { font-weight: 600; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; }
.ofc-sheet .stamp { display: inline-block; border: 2px solid #9b2c1c; color: #9b2c1c; padding: 1px 8px; transform: rotate(-3deg); font-weight: 700; letter-spacing: 0.1em; margin-left: 10px; }
.ofc-sheet .btn { background: #dcd5bd; color: var(--paper-ink); border-color: #7d765f; } .ofc-sheet .btn-go { background: var(--green); color: var(--ink); border-color: var(--paper-ink); }
.ofc-sheet .on { background: var(--paper-ink); color: var(--paper); } .ofc-sheet .num { text-align: right; padding-right: 0; }
.ofc-group { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 2px 8px; align-items: start; padding: 3px 0; border-top: 1px solid rgba(255,255,255,0.06); }
.ofc-group:first-of-type { border-top: none; } .ofc-group .ofc-lab { margin: 7px 0 0; } .ofc-group .ofc-acts { margin: 2px 0; }
.ofc-acts .btn.ofc-sug { border-color: var(--amber); } .ofc-acts .btn.ofc-sug.now { box-shadow: 0 0 0 2px rgba(240,182,58,0.35); }
.ofc-acts .btn i { font-style: normal; color: var(--amber); margin-left: 6px; font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; }
.ofc-careful { font: 12.5px var(--mono); border: 1px solid var(--amber); border-radius: 4px; padding: 6px 9px; margin: 2px 0 8px; background: rgba(240,182,58,0.06); display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
.ofc-careful b { color: var(--amber); font-weight: 600; } .ofc-careful .btn { padding: 3px 7px; font-size: 12px; }
.ofc-first { border: 1px solid var(--amber); border-radius: 4px; padding: 8px 12px; margin-bottom: 10px; background: var(--bg2); }
.ofc-first p { margin: 0 0 4px; max-width: none; font-size: 13.5px; } .ofc-first p:last-child { margin: 0; } .ofc-first b { color: var(--amber); font-weight: 600; }
.ofc-first .ofc-lab { margin: 0 0 4px; color: var(--amber); }
@media (max-width: 700px) { .ofc-group { grid-template-columns: 1fr; } .ofc-group .ofc-lab { margin: 4px 0 0; } }
.ofc-sheet .ofc-three td:first-child { font-weight: 700; white-space: nowrap; text-transform: uppercase; font-size: 11.5px; letter-spacing: 0.08em; color: #7a2f1c; }
.ofc-sheet .ofc-three td { font-size: 13.5px; padding: 5px 12px 5px 0; }
.ofc-folded { padding: 2px 18px; }
.ofc-folded details.ofc-fold + details.ofc-fold { border-top: 1px dotted #9a927a; }
.ofc-folded details.ofc-fold > summary { cursor: pointer; font: 700 12.5px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; padding: 9px 0; color: #7a2f1c; }
.ofc-folded details.ofc-fold[open] > summary { border-bottom: 2px solid var(--paper-ink); margin-bottom: 6px; }
.ofc-folded details.ofc-fold > .fold-body { padding-bottom: 10px; }
.ofc-folded.ofc-dark { background: var(--bg2); border: 1px solid var(--line); border-radius: 4px; margin-bottom: 14px; padding: 2px 12px; }
.ofc-folded.ofc-dark details.ofc-fold > summary { color: var(--amber); } .ofc-folded.ofc-dark details.ofc-fold[open] > summary { border-bottom-color: var(--line); }
.ofc-folded.ofc-dark details.ofc-fold + details.ofc-fold { border-top-color: var(--line); }
.ofc-sigs div { padding: 2px 0; border-bottom: 1px dotted #9a927a; }
@media (max-width: 700px) { .ofc-sheet .ofc-three td { display: block; padding: 1px 0; border-bottom: none; } .ofc-sheet .ofc-three td:first-child { padding-top: 7px; } .ofc-sheet .ofc-three tr { display: block; border-bottom: 1px dotted #9a927a; } }
.ofc-keys { font: 11px var(--mono); color: var(--dim); margin-top: 6px; } .ofc-keys b { color: var(--amber); font-weight: 600; }
.ofc-scroll { overflow-x: auto; max-width: 100%; } .ofc-scroll .btn { white-space: nowrap; }
.ofc-mate { border: 1px solid #6fb7e6; border-radius: 4px; padding: 7px 10px; margin-bottom: 10px; background: rgba(111,183,230,0.07); font: 12.5px var(--mono); }
.ofc-mate .hd { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; } .ofc-mate .hd b { color: #8fc8ee; font-weight: 600; letter-spacing: 0.04em; }
.ofc-mate .orders { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; } .ofc-mate .orders .btn { padding: 3px 7px; font-size: 12px; }
.ofc-mate .carry { color: var(--dim); margin-top: 3px; }
.ofc-matebeats { font: 12.5px var(--mono); border: 1px dashed #6fb7e6; border-radius: 4px; padding: 6px 9px; margin: 2px 0 8px; display: flex; flex-wrap: wrap; gap: 4px 12px; }
.ofc-matebeats b { color: #8fc8ee; font-weight: 600; }
.ofc-hall div.row { margin: 3px 0; } .ofc-why { color: #7a2f1c; font-size: 12px; }
.ofc-sheet .ofc-line { color: #4d4636; }
.ofc-fresh .fold-body > .ofc-sheet { padding: 0; margin: 0; } .ofc-door { font-size: 13.5px; }
@media (max-width: 700px) { .ofc-sheet { padding: 12px 10px; } .ofc-sheet td, .ofc-sheet th { padding-right: 6px; } }
.ofc-yours { font: 700 10.5px var(--mono); letter-spacing: 0.1em; color: var(--ground, #10231d); background: var(--amber); padding: 2px 6px; border-radius: 2px; margin-right: 8px; }
.ofc-cost.warn, .ofc-line.warn { color: var(--red); } .ofc-cost.ok, .ofc-line.ok { color: var(--good); } .ofc-cost.amb, .ofc-line.amb { color: var(--amber); }
.ofc-line { font: 12px var(--mono); color: var(--dim); }
.ofc-walk { margin: 0 0 6px; } .ofc-walk .ofc-cost { display: block; margin: 2px 0 0 4px; }
.ofc-acts .btn.ofc-hopeless { border-color: var(--red); color: var(--red); }
.ofc-acts .btn small { font-size: 10.5px; color: var(--dim); margin-left: 6px; text-transform: none; letter-spacing: 0; }
.ofc-acts .btn.btn-go small, .ofc-acts .btn.btn-go b { color: inherit; }
.ofc-acts .btn b { text-transform: none; }
.ofc-beatpick { display: inline-flex; gap: 4px; align-items: center; font: 11px var(--mono); color: var(--dim); }
.ofc-beatpick .btn { padding: 2px 7px; white-space: nowrap; min-width: 40px; }
.ofc-visits table { font-size: 12px; } .ofc-visits td, .ofc-visits th { padding-left: 4px; padding-right: 4px; vertical-align: top; }
.ofc-mate .mcard { color: #8fc8ee; margin-top: 3px; } .ofc-mate .mcard b { letter-spacing: 0.06em; }
.ofc-orders { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 10px; align-items: center; margin-top: 6px; }
.ofc-orders .btn { padding: 3px 7px; font-size: 12px; text-align: left; } .ofc-orders .now { color: #8fc8ee; font-weight: 600; } .ofc-orders .why { color: var(--amber); }
.ofc-log .mate { color: #8fc8ee; } .ofc-log .mate.bad { color: var(--red); }
.ofc-tenders { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 10px; align-items: center; margin: 4px 0 8px; font-size: 12.5px; }
.ofc-tenders .btn { text-align: left; }
.ofc-strip { display: none; }
.ofc-sroom { border: 1px solid var(--line); border-radius: 4px; padding: 5px 7px; background: #1b332c; font: 12px/1.35 var(--mono); color: var(--dim); }
.ofc-sroom.landing { background: #25463c; } .ofc-sroom.here { border: 2px solid var(--amber); } .ofc-sroom.unseen { border-style: dashed; background: #15261f; }
.ofc-sroom b { color: var(--ink); font-weight: 600; display: block; } .ofc-sroom.here b { color: var(--amber); }
.ofc-sroom .due { color: #8fb0dc; } .ofc-sroom .door { color: var(--red); } .ofc-sroom .who { display: flex; flex-wrap: wrap; gap: 3px; margin: 2px 0; }
.ofc-sroom .who span { font: 700 10.5px var(--mono); padding: 1px 5px; border-radius: 8px; }
.ofc-sroom .you { background: #f0b63a; color: #1b1405; } .ofc-sroom .pal { background: #6fb7e6; color: #1b1405; } .ofc-sroom .wm { background: #27456f; color: #e6eee3; }
.ofc-roomwrap { margin-bottom: 10px; } .ofc-roomwrap .ofc-svg { margin-bottom: 0; }
.ofc-root .tbl-wrap { overflow-x: auto; max-width: 100%; }
.ofc-roomsvg .ofc-s, .ofc-svg .ofc-ink, .ofc-dept .ofc-s { font-size: 10.5px; }
.ofc-root .btn.ofc-next { border-color: var(--amber); box-shadow: 0 0 0 2px rgba(240,182,58,0.45); }
.ofc-root .btn.ofc-next:not(.btn-go):not(.btn-warn) { color: var(--amber); }
.ofc-nextline { font: 12.5px/1.5 var(--mono); border-left: 3px solid var(--amber); padding: 2px 0 2px 8px; margin: 0 0 8px; }
.ofc-nextline b { color: var(--amber); font-weight: 600; } .ofc-nextline .what { color: var(--amber); } .ofc-nextline .btn { padding: 0 6px; font-size: 12px; margin-left: 6px; min-height: 0; }
.ofc-root .btn.ofc-refused { opacity: 0.55; }
.ofc-flash { animation: ofc-flash 1.2s ease-out; } @keyframes ofc-flash { 0%, 30% { background: rgba(240,182,58,0.35); } 100% { background: transparent; } }
@media (max-width: 700px) {
  .ofc-svg.ofc-dept { display: none; }
  .ofc-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin-bottom: 10px; }
  .ofc-lab, .ofc-slot .k, .ofc-acts .btn i, .ofc-acts .btn small, .ofc-yours, .ofc-sroom .who span, .ofc-root th, .ofc-root .tag { font-size: 11px; }
  .ofc-sheet table.ofc-doors, .ofc-doors tbody, .ofc-doors tr, .ofc-doors td { display: block; width: auto; }
  .ofc-sheet .ofc-doors td { border-bottom: none; padding: 1px 0; } .ofc-sheet .ofc-doors tr { border-bottom: 1px dotted #9a927a; padding: 5px 0; }
  .ofc-doors td:nth-child(2) { display: inline-block; } .ofc-doors td:first-child { display: inline-block; margin-right: 6px; } .ofc-doors .btn { white-space: normal; }
  .ofc-slots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ofc-root .btn { min-height: 40px; }
  .ofc-acts .btn, .ofc-walk .btn { text-align: left; }
  .ofc-orders { grid-template-columns: 1fr; } .ofc-orders .ofc-line { margin: -2px 0 6px 4px; } .ofc-tenders { font-size: 12px; }
  .ofc-card { gap: 2px; } .ofc-box { width: 22px; height: 26px; line-height: 24px; }
  .ofc-head { gap: 4px 12px; font-size: 12px; }
}
`;
/**
 * The night on one screen. Amber is what you have chosen and what the pointer is over; the cream paper of a docket slip is
 * advice, and nothing else; red is harm; the torch is pale yellow. The shell's footer is put away while a night is on, so that
 * the visit fits the window: it comes back with the docket.
 */
const NIGHT_CSS = `
#place:has(> .ofc-root .ofc-night) { padding: 6px 14px 0; max-width: 1480px; }
body:has(.ofc-night) #foot { display: none; }
.ofc-night { --adv: #efe6c8; --adv-ink: #2a2414; --hot: rgba(226,105,79,0.22); --torch: rgba(240,211,106,0.2);
  display: flex; flex-direction: column; gap: 5px; height: calc(100vh - var(--ofc-top, 160px) - 6px); min-height: 560px; font: 12px/1.35 var(--mono); }
.ofc-night button { font-family: var(--mono); }
.ofc-night .ofc-ico { display: inline-block; vertical-align: -3px; flex: none; }
/* the fixed line: where, what stage, the aim, what last happened, and the drawers */
.ofc-status { border: 1px solid var(--line); background: var(--bg2); border-radius: 4px; padding: 4px 9px 5px; flex: none; }
.ofc-status .st-top { display: flex; gap: 6px 14px; align-items: center; flex-wrap: wrap; color: var(--dim); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; }
.ofc-status .st-top .where { flex: 1 1 auto; min-width: 0; } .ofc-status .st-top .where b { color: var(--ink); font-weight: 600; }
.ofc-tabs { display: flex; gap: 4px; flex-wrap: wrap; }
.ofc-tab { font: 600 11px var(--mono); letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink); background: transparent; border: 1px solid var(--line); border-radius: 3px; padding: 3px 7px; cursor: pointer; }
.ofc-tab:hover, .ofc-tab.on { border-color: var(--amber); color: var(--amber); } .ofc-tab .dot { display: inline-block; width: 6px; height: 6px; border-radius: 3px; background: var(--adv); margin-left: 5px; vertical-align: 1px; }
.ofc-status .st-stage { font: 600 15px/1.3 var(--mono); color: var(--ink); text-transform: none; letter-spacing: 0; flex: 1 1 400px; } .ofc-status .st-stage.bad { color: var(--red); }
.ofc-status .st-where { font-size: 11px; color: var(--dim); letter-spacing: 0.04em; } .ofc-status .st-where b { color: var(--ink); letter-spacing: 0.08em; }
.ofc-status .st-line { font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-status .st-line b { color: var(--ink); font-weight: 600; letter-spacing: 0.06em; margin-right: 6px; } .ofc-status .st-line .good { color: var(--good); } .ofc-status .st-line .bad { color: var(--red); }
.ofc-status .st-warn { font-size: 12px; color: var(--red); }
/* the floor as a strip of rooms */
.ofc-floor { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; flex: none; }
.fl-room { position: relative; border: 1px solid var(--line); border-radius: 3px; background: #1b332c; padding: 3px 6px 3px; font-size: 11px; line-height: 1.3; color: var(--dim); cursor: pointer; min-width: 0; text-align: left; }
.fl-room:hover { border-color: var(--amber); }
.fl-room.landing { background: #22423a; } .fl-room.unseen { border-style: dashed; background: #15261f; } .fl-room.here { border: 2px solid var(--amber); padding: 2px 5px 2px; }
.fl-room.shut { border-right: 5px solid #e2694f; }
.fl-room .fl-name { display: flex; gap: 4px; align-items: center; color: var(--ink); font-weight: 600; white-space: nowrap; min-width: 0; }
.fl-room .fl-name .nm { overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; }
.fl-room.here .fl-name { color: var(--amber); }
.fl-room .fl-line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .fl-room .due { color: #8fb0dc; } .fl-room .door { color: #ff9a73; }
.fl-chips { display: flex; gap: 3px; flex-wrap: nowrap; flex: none; } .fl-chips .ofc-pill { padding: 0 4px; }
.ofc-pill { display: inline-flex; align-items: center; gap: 3px; font: 700 11px/1.25 var(--mono); padding: 0 5px; border-radius: 8px; white-space: nowrap; }
.ofc-pill.you { background: #f0b63a; color: #1b1405; } .ofc-pill.you.bad { background: #e2694f; color: #fff; } .ofc-pill.pal { background: #6fb7e6; color: #1b1405; }
.ofc-pill.wm { background: #27456f; color: #e6eee3; } .ofc-pill.tnd { background: #2f6e56; color: #e6eee3; border: 1px solid #7fd4a0; } .ofc-pill.torch { background: #f0d36a; color: #1b1405; }
/* the two halves */
.ofc-main { position: relative; flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 8px; }
.ofc-left, .ofc-right { min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 5px; scrollbar-width: thin; }
/* the room as a board: a column a spot, acts on top, the three beats below */
.ofc-board { display: grid; grid-template-columns: 146px var(--cols, repeat(var(--n), minmax(0, 1fr))); gap: 3px; flex: none; }
.b-corner { font-size: 11px; color: var(--dim); padding: 2px 4px; display: flex; flex-direction: column; justify-content: flex-end; }
.b-corner b { font: 15px/1 var(--head); color: var(--ink); letter-spacing: 0.05em; }
.b-corner.b-aim { grid-row: span 2; justify-content: flex-start; gap: 5px; line-height: 1.3; padding-top: 4px; } .b-corner.b-aim b { font: 700 11px var(--mono); letter-spacing: 0.08em; }
.b-corner.b-aim b.rn { font: 15px/1 var(--head); letter-spacing: 0.05em; margin: -3px 0 3px; }
.b-corner .b-hint { color: var(--dim); margin-top: 4px; }
.ofc-chip.tnd { border-color: #4f9f7e; background: #173a2d; color: #c8f0da; } .ofc-chip.tnd:hover { border-color: var(--amber); }
.ofc-tstrip .ts-any { font-size: 11.5px; }
.ofc-tstrip .ts-stats { font-size: 11px; color: var(--dim); white-space: nowrap; }
.ofc-tstrip .ts-you { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; font-size: 11px; color: var(--dim); }
.ofc-night .ofc-yourcard { color: var(--ink); letter-spacing: 0.08em; font-size: 11px; }
.b-head { background: #22423a; border-radius: 3px 3px 0 0; padding: 3px 6px; min-width: 0; }
.b-head .sp { display: flex; align-items: center; gap: 4px; font: 600 12px var(--mono); letter-spacing: 0.08em; color: var(--ink); text-transform: uppercase; flex-wrap: wrap; }
.b-head .way { font-size: 11px; color: var(--dim); } .b-head .way.bad { color: #ff9a73; } .b-head .way.good { color: var(--good); }
.b-acts { background: #16302a; border: 1px solid #2c463c; border-top: 0; padding: 3px; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ofc-thing { border: 1px solid #3c5a4e; border-radius: 3px; background: #10231d; padding: 2px 4px 3px; }
.ofc-thing .tn { font-weight: 600; color: var(--ink); margin-right: 2px; } .ofc-thing .tl { font-size: 11px; line-height: 1.25; color: var(--dim); } .ofc-thing .tl.ofc-amb { color: #e6c07a; } .ofc-thing .tl.ofc-good { color: var(--good); }
.ofc-thing.cover { border-style: dashed; border-color: #7a9a8c; } .ofc-thing.cover .tn { color: #cfe3d6; } .ofc-thing.cover.in { background: #1f3a30; }
.ofc-thing.door { border-color: #e2694f; }
.ofc-thing .tc { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
.ofc-chip { position: relative; font: 600 11.5px/1.2 var(--mono); color: var(--ink); background: #1d3b32; border: 1px solid #5d7f70; border-radius: 3px; padding: 2px 5px; cursor: pointer; text-align: left; }
.ofc-chip .k { color: var(--amber); margin-right: 4px; } .ofc-chip small { font-size: 11px; font-weight: 400; color: var(--dim); margin-left: 5px; }
.ofc-thing .ofc-chip small { display: block; margin-left: 0; }
.ofc-chip:hover { border-color: var(--amber); background: #26473c; }
.ofc-chip.on { border-color: var(--amber); } .ofc-chip.now { background: var(--amber); color: #1b1405; border-color: var(--amber); } .ofc-chip.now .k, .ofc-chip.now small { color: #1b1405; }
.ofc-chip.hopeless { border-color: #e2694f; color: #ff9a73; }
.ofc-night .ontag { display: inline-block; font-size: 11px; font-weight: 700; color: var(--amber); margin-left: 5px; } .ofc-chip.now .ontag, .ofc-stand.now .ontag { color: #1b1405; }
.ofc-advtag { display: inline-block; font: 700 11px/1.2 var(--mono); letter-spacing: 0.04em; background: var(--adv); color: var(--adv-ink); border-radius: 2px; padding: 0 4px; margin-left: 5px; white-space: nowrap; }
.ofc-stand { font: 600 11.5px/1.25 var(--mono); text-align: left; color: var(--ink); background: transparent; border: 1px dashed #5d7f70; border-radius: 3px; padding: 2px 5px; cursor: pointer; margin-top: auto; }
.ofc-stand .k { color: var(--amber); margin-right: 4px; } .ofc-stand small { font-size: 11px; font-weight: 400; color: var(--dim); margin-left: 4px; }
.ofc-stand.safe { border: 1px solid var(--good); } .ofc-stand.safe small { color: var(--good); }
.ofc-stand.bad small { color: #ff9a73; } .ofc-stand.bad { border-color: #e2694f; } .ofc-stand.risk small { color: #e6c07a; }
.ofc-stand.idle { opacity: 0.62; } .ofc-stand:hover { border-color: var(--amber); opacity: 1; }
.ofc-stand.on { border: 1px solid var(--amber); } .ofc-stand.now { background: var(--amber); color: #1b1405; } .ofc-stand.now small, .ofc-stand.now .k { color: #1b1405; }
.b-beatlab { border: 1px solid #2c463c; border-radius: 3px; background: #132720; padding: 3px 6px; cursor: pointer; min-width: 0; }
.b-beatlab .bl-top { display: flex; justify-content: space-between; align-items: baseline; } .b-beatlab .bl-top b { font: 600 12px var(--mono); letter-spacing: 0.08em; color: var(--dim); }
.b-beatlab .bl-key { font-size: 11px; color: var(--dim); } .b-beatlab .bl-now { font-size: 11px; font-weight: 700; color: var(--amber); }
.b-beatlab .bl-act { color: var(--ink); } .b-beatlab .bl-act.asis { color: var(--dim); } .b-beatlab .bl-door { font-size: 11px; } .b-beatlab .ok { color: var(--good); } .b-beatlab .warn { color: #ff9a73; }
.b-beatlab .bl-clear { font: 11px var(--mono); color: var(--dim); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.b-beatlab.sel { border: 2px solid var(--amber); padding: 2px 5px; } .b-beatlab.sel .bl-top b { color: var(--amber); }
.b-cell { border: 1px solid #2c463c; border-radius: 3px; background: #132720; padding: 3px; display: flex; flex-wrap: wrap; align-content: flex-start; gap: 2px 4px; min-height: 36px; cursor: pointer; min-width: 0; }
.b-cell.sel { border-color: #6f8f80; background: #172e27; }
.b-cell.hot { background: var(--hot); } .b-cell.warm { background: rgba(181,140,240,0.14); } .b-cell.torch { background: var(--torch); }
.b-cell.maybe { background-image: repeating-linear-gradient(135deg, rgba(226,105,79,0.16) 0 6px, transparent 6px 12px); }
.b-cell.youbad { border: 2px solid #e2694f; padding: 2px; }
.b-cell .n { display: none; width: 100%; font-size: 11px; color: var(--dim); }
.b-cell .z { font-size: 11px; font-weight: 700; color: #ff9a73; } .b-cell .z.unsure, .b-cell .z.ok { font-weight: 400; } .b-cell .z.unsure { color: #e6c07a; } .b-cell .z.ok { color: var(--good); }
.ofc-mach { display: inline-flex; align-items: flex-start; gap: 3px; font-size: 11px; line-height: 1.2; color: #ecdffa; max-width: 100%; }
.ofc-mach span b { font-weight: 600; } .ofc-mach.guess { opacity: 0.7; } .ofc-mach.held { color: var(--good); }
/* the tender's strip, and Play */
.ofc-tstrip { border: 1px solid #2f6e56; border-radius: 3px; background: #12281f; padding: 4px 6px; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; flex: none; }
.ofc-tstrip .ts-head { display: flex; gap: 6px; align-items: center; } .ofc-tstrip .ts-head b { color: #9fe0bd; letter-spacing: 0.06em; display: block; } .ofc-tstrip .ts-head small { color: var(--dim); font-size: 11px; }
.ofc-tstrip .ts-beat { display: inline-flex; gap: 3px; align-items: center; color: var(--dim); font-size: 11px; }
.ofc-tstrip .ts-beat button { font: 600 11.5px var(--mono); padding: 0 7px; border-radius: 3px; border: 1px solid #5d7f70; background: transparent; color: var(--ink); cursor: pointer; }
.ofc-tstrip .ts-beat button.on { background: var(--amber); color: #1b1405; border-color: var(--amber); }
.ofc-tstrip .ts-acts { display: flex; flex-wrap: wrap; gap: 3px; flex: 1 1 300px; align-items: center; }
.ofc-tstrip .ofc-chip { background: #183a2e; } .ofc-tstrip .ofc-chip.now { background: var(--amber); }
.ofc-tstrip .ts-any { width: 100%; display: flex; flex-wrap: wrap; gap: 3px; align-items: center; font-size: 11px; color: var(--dim); }
.ofc-playrow { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; flex: none; }
.ofc-playrow .btn { padding: 5px 12px; } .ofc-playrow .ofc-cost { margin: 0; }
.ofc-legend { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: center; font-size: 11px; color: var(--dim); flex: 1 1 400px; justify-content: flex-end; }
.ofc-legend .lg-h { font-weight: 700; letter-spacing: 0.08em; color: var(--ink); }
.ofc-legend .lg { display: inline-flex; gap: 4px; align-items: center; }
/* the right-hand column: your card, the advice, the free things, what you carry */
.ofc-r-sec { border: 1px solid var(--line); border-radius: 3px; background: var(--bg2); padding: 4px 7px 5px; }
.ofc-r-sec > .hd { font: 700 11px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); margin-bottom: 3px; display: flex; justify-content: space-between; gap: 6px; }
.ofc-night .ofc-card { margin: 0; gap: 2px; } .ofc-night .ofc-box { width: 15px; height: 19px; font: 11px/17px var(--mono); }
.ofc-night .ofc-card .ofc-cost { display: block; width: 100%; margin: 2px 0 0; font-size: 11.5px; }
.ofc-advice { background: var(--adv); color: var(--adv-ink); border-radius: 2px; padding: 6px 9px 7px; box-shadow: 0 2px 0 rgba(0,0,0,0.35); font: 12px/1.4 var(--mono); position: relative; }
.ofc-advice::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: repeating-linear-gradient(90deg, #cbbf9a 0 5px, transparent 5px 9px); }
.ofc-advice .adv-h { font: 700 11px var(--mono); letter-spacing: 0.16em; color: #fff; background: #7a2f1c; padding: 1px 5px; border-radius: 2px; float: left; margin: 2px 8px 0 0; }
.ofc-advice .adv-do { font-weight: 700; font-size: 13px; margin: 1px 0 2px; } .ofc-advice ol { clear: left; } .ofc-advice .adv-why { color: #4d4636; }
.ofc-advice ol { margin: 2px 0 3px; padding-left: 0; list-style: none; } .ofc-advice li { margin: 0; } .ofc-advice li b { display: inline-block; width: 1.6em; }
.ofc-advice .adv-note { color: #7a2f1c; font-size: 11.5px; }
.ofc-advice .btn { background: #2a2414; color: var(--adv); border-color: #2a2414; padding: 3px 9px; font-size: 12px; margin-top: 4px; }
.ofc-advice .btn:hover:not(:disabled) { background: #000; color: #fff; border-color: #000; }
.ofc-night .ofc-walk { margin: 0 0 3px; } .ofc-night .ofc-walk .btn, .ofc-night .ofc-r-sec .btn { padding: 2px 6px; font-size: 11.5px; text-align: left; }
.ofc-night .ofc-walk .ofc-cost { font-size: 11px; margin: 1px 0 0 2px; line-height: 1.3; }
.ofc-night .ofc-walk .ofc-cost.clamp { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.ofc-night .ofc-r-sec .row { margin: 0 0 3px; gap: 4px 6px; } .ofc-night .ofc-r-sec .ofc-cost { font-size: 11px; }
.ofc-night .ofc-r-sec .ofc-lab { margin: 4px 0 1px; font-size: 11px; }
.ofc-root .btn.ofc-next::after { content: "ADVISED"; display: inline-block; margin-left: 6px; background: var(--adv); color: var(--adv-ink); font: 700 11px/1.2 var(--mono); padding: 0 4px; border-radius: 2px; letter-spacing: 0.04em; }
.ofc-root .btn.ofc-next { border-color: var(--adv); box-shadow: none; } .ofc-root .btn.ofc-next:not(.btn-go):not(.btn-warn) { color: var(--ink); }
.ofc-ncarry .it { display: flex; gap: 4px; align-items: center; justify-content: space-between; font-size: 11.5px; } .ofc-ncarry .it .btn { padding: 0 4px; font-size: 11px; }
.ofc-ncarry .it .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; } .ofc-ncarry .it .bt { flex: none; display: flex; gap: 2px; }
.ofc-ncarry .lab.w { flex: none; width: 92px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: 0.04em; } .ofc-ncarry .it .btn { text-transform: lowercase; }
@media (max-height: 860px) and (min-width: 701px) {
  .ofc-status .st-where { display: none; }
  /* A short window: the same screen, packed closer. */
  .ofc-night { gap: 4px; line-height: 1.22; } .ofc-status { padding: 3px 8px 4px; } .ofc-status .st-stage { font-size: 14px; }
  .ofc-chip, .ofc-stand { padding: 1px 4px; line-height: 1.15; } .ofc-thing { padding: 2px 3px; } .b-acts { gap: 2px; padding: 2px; } .ofc-thing .tc { gap: 2px; }
  .b-cell { min-height: 30px; padding: 2px; gap: 1px 4px; } .b-beatlab { padding: 2px 5px; } .b-beatlab.sel { padding: 1px 4px; } .b-head { padding: 2px 5px; }
  .ofc-r-sec { padding: 3px 6px 4px; } .ofc-advice { padding: 4px 8px 5px; line-height: 1.3; } .ofc-advice .btn { margin-top: 2px; padding: 2px 8px; }
  .ofc-tstrip { padding: 3px 5px; gap: 3px 8px; } .ofc-right, .ofc-left { gap: 4px; } .ofc-night .ofc-walk .ofc-cost { line-height: 1.2; }
  .fl-room { padding: 2px 5px; line-height: 1.2; } .ofc-night .ofc-mate { padding: 3px 6px; line-height: 1.25; } .ofc-r-sec > .hd { margin-bottom: 1px; }
}
.ofc-ncarry .lab { color: var(--dim); font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; } .ofc-ncarry .row2 { font-size: 11.5px; color: var(--dim); }
.ofc-ncarry .row2.one { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-night .ofc-mate { margin: 0; padding: 4px 7px; font-size: 11.5px; }
.ofc-night .ofc-mate .ords { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 3px; } .ofc-night .ofc-mate .ords .btn { padding: 1px 4px; font-size: 11px; letter-spacing: 0.02em; }
.ofc-night .ofc-mate .said { font-size: 11px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-night .ofc-mate .mcard, .ofc-night .ofc-mate .carry { font-size: 11px; } .ofc-night .ofc-mate .carry .btn { padding: 0 4px; font-size: 11px; }
/* the drawers: the night book, the directory, the notes and the keys, over the board */
.ofc-drawer { position: absolute; inset: 0; z-index: 6; background: var(--bg); border: 1px solid var(--amber); border-radius: 4px; display: flex; flex-direction: column; }
.ofc-drawer .dr-h { display: flex; justify-content: space-between; align-items: center; padding: 5px 9px; background: var(--bg2); border-bottom: 1px solid var(--line); font: 700 12px var(--mono); letter-spacing: 0.1em; }
.ofc-drawer .dr-b { padding: 8px 12px; overflow-y: auto; flex: 1 1 auto; font: 12.5px/1.5 var(--mono); }
.ofc-drawer .ofc-log { max-height: none; } .ofc-drawer p { max-width: 90ch; margin: 0 0 8px; } .ofc-drawer p b { color: var(--amber); }
.ofc-dock { display: none; }
.ofc-tender-pic { display: block; }
.ofc-pattern { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 6px; margin: 4px 0 8px; }
.ofc-pcard { display: flex; gap: 9px; align-items: flex-start; text-align: left; font: 12px/1.35 var(--mono); color: var(--paper-ink); background: #e2d9bd; border: 1.5px solid #9a927a; border-radius: 3px; padding: 6px 8px; cursor: pointer; }
.ofc-pcard:hover { border-color: var(--paper-ink); } .ofc-pcard.mine { border: 2.5px solid var(--paper-ink); background: #f6efd9; padding: 5px 7px; }
.ofc-pcard .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; } .ofc-pcard .nm b { font-size: 13px; letter-spacing: 0.06em; text-transform: uppercase; }
.ofc-pcard .on-t { font-size: 11px; font-weight: 700; color: #7a2f1c; margin-left: 8px; letter-spacing: 0.06em; }
.ofc-pcard .ln { font-size: 11.5px; } .ofc-pcard .ln.st { color: #5d5846; } .ofc-pcard .pic { flex: none; background: #1b332c; border-radius: 3px; padding: 4px; line-height: 0; }
@media (max-height: 640px) and (min-width: 701px) { .ofc-night { height: auto; } .ofc-left, .ofc-right { overflow: visible; } }
@media (max-width: 1100px) and (min-width: 701px) { .ofc-main { grid-template-columns: minmax(0, 1fr) 290px; } .ofc-board { grid-template-columns: 104px var(--cols, repeat(var(--n), minmax(0, 1fr))); } }
@media (max-width: 700px) {
  #place:has(> .ofc-root .ofc-night) { padding: 6px 8px 0; }
  .ofc-night { height: auto; min-height: 0; padding-bottom: 104px; font-size: 12px; }
  .ofc-status .st-line { white-space: normal; }
  .ofc-floor { display: flex; overflow-x: auto; gap: 4px; padding-bottom: 2px; } .fl-room { flex: 0 0 148px; }
  .ofc-main { display: flex; flex-direction: column; gap: 6px; } .ofc-left, .ofc-right { display: contents; }
  .ofc-main .cardsec { order: 1; } .ofc-main .ofc-advice { order: 2; } .ofc-main .ofc-board { order: 3; } .ofc-main .ofc-tstrip { order: 4; } .ofc-main .ofc-playrow { order: 5; }
  .ofc-main .ofc-mate { order: 6; } .ofc-main .ofc-r-sec.free { order: 7; } .ofc-main .ofc-r-sec.carry { order: 8; }
  .ofc-board { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ofc-board > * { order: var(--o); } .b-corner, .b-beatlab { display: none; }
  .b-head { grid-column: 1 / -1; margin-top: 6px; border-radius: 3px 3px 0 0; } .b-acts { grid-column: 1 / -1; }
  .b-cell .n { display: block; } .b-cell { min-height: 40px; }
  .ofc-chip, .ofc-stand { padding: 6px 8px; font-size: 12px; } .ofc-tstrip .ts-beat button { padding: 6px 10px; }
  .ofc-dock { display: block; position: fixed; left: 0; right: 0; bottom: calc(var(--navbar-h, 56px) + var(--foot-safe, 0px)); z-index: 60; background: var(--bg2); border-top: 2px solid var(--amber); padding: 5px 8px 6px; }
  .ofc-dock .dk-stage { font: 600 12.5px/1.3 var(--mono); color: var(--ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .ofc-dock .dk-adv { font: 12px/1.3 var(--mono); background: var(--adv); color: var(--adv-ink); padding: 2px 6px; margin: 3px 0; border-radius: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ofc-dock .dk-row { display: flex; gap: 6px; } .ofc-dock .dk-row .btn { flex: 1 1 0; min-height: 38px; font-size: 12px; padding: 4px 6px; }
  .ofc-dock .dk-row .dk-a { background: var(--adv); color: var(--adv-ink); border-color: var(--adv); }
  .ofc-drawer { position: fixed; inset: 8px 8px calc(var(--navbar-h, 56px) + 8px) 8px; z-index: 70; }
  .ofc-pattern { grid-template-columns: 1fr; }
}
`;
function style(): void {
  // Set again when the module is reloaded under the dev server, so a changed sheet is never left stale.
  const st = (document.getElementById("ofc-style") as HTMLStyleElement | null) ?? document.head.appendChild(Object.assign(document.createElement("style"), { id: "ofc-style" }));
  if (st.textContent !== CSS + NIGHT_CSS) st.textContent = CSS + NIGHT_CSS;
}

// ---- tokens

const M_COL: Record<string, string> = { "floor polisher": "#e2694f", "mail cart": "#f09a4a", "franking machine": "#d96fa8", shredder: "#b58cf0", commissionaire: "#6fb7e6" };
const M_DOES: Record<string, string> = { knock: "knocks you flat", take: "takes a paper from your hand", shut: "blocks what it stands by" };
function machineToken(name: string, x: number, y: number, r: number, faint = false): SVGElement {
  const c = M_COL[name] ?? "#ccc", g = sv("g", { opacity: faint ? 0.45 : 1 });
  if (name === "floor polisher") g.append(sv("circle", { cx: x, cy: y, r, fill: c, stroke: "#1b1405" }), sv("circle", { cx: x, cy: y, r: r * 0.5, fill: "none", stroke: "#1b1405", "stroke-dasharray": "2 2" }));
  else if (name === "mail cart") g.append(sv("rect", { x: x - r, y: y - r * 0.7, width: 2 * r, height: r * 1.2, rx: 2, fill: c, stroke: "#1b1405" }), sv("circle", { cx: x - r * 0.55, cy: y + r * 0.7, r: r * 0.3, fill: "#1b1405" }), sv("circle", { cx: x + r * 0.55, cy: y + r * 0.7, r: r * 0.3, fill: "#1b1405" }));
  else if (name === "franking machine") g.append(sv("rect", { x: x - r * 0.85, y: y - r * 0.85, width: r * 1.7, height: r * 1.7, fill: c, stroke: "#1b1405" }), sv("path", { d: `M${x - r * 0.45} ${y - r * 0.3} H${x + r * 0.45} L${x} ${y + r * 0.5} Z`, fill: "#1b1405" }));
  else if (name === "shredder") g.append(sv("rect", { x: x - r, y: y - r * 0.8, width: 2 * r, height: r * 1.1, fill: c, stroke: "#1b1405" }), sv("path", { d: `M${x - r} ${y + r * 0.3} l${r * 0.33} ${r * 0.55} l${r * 0.33} -${r * 0.55} l${r * 0.33} ${r * 0.55} l${r * 0.33} -${r * 0.55} l${r * 0.33} ${r * 0.55} l${r * 0.33} -${r * 0.55}`, fill: "none", stroke: c, "stroke-width": 1.6 }));
  else g.append(sv("path", { d: `M${x} ${y - r} L${x + r} ${y - r * 0.3} L${x + r * 0.7} ${y + r} H${x - r * 0.7} L${x - r} ${y - r * 0.3} Z`, fill: c, stroke: "#1b1405" }), sv("rect", { x: x - r * 0.5, y: y - r * 0.25, width: r, height: r * 0.28, fill: "#1b1405" }));
  return g;
}
function watchToken(x: number, y: number, r: number): SVGElement {
  return sv("g", {}, sv("circle", { cx: x, cy: y, r, fill: "#27456f", stroke: "#e6eee3", "stroke-width": 1.5 }),
    sv("path", { d: `M${x - r * 0.8} ${y - r * 0.35} Q${x} ${y - r * 1.5} ${x + r * 0.8} ${y - r * 0.35} L${x + r * 1.15} ${y - r * 0.2} H${x - r * 0.8} Z`, fill: "#e6eee3" }),
    sv("circle", { cx: x + r * 0.2, cy: y + r * 0.35, r: r * 0.28, fill: "#f0d36a" }));
}
function youToken(x: number, y: number, r: number, hidden = false): SVGElement {
  return sv("g", { opacity: hidden ? 0.55 : 1 }, sv("circle", { cx: x, cy: y, r, fill: "#f0b63a", stroke: "#1b1405", "stroke-width": 1.5 }), txt(x, y + 3, "YOU", "ofc-ink", { "text-anchor": "middle", "font-size": Math.max(6, r * 0.62) }));
}
/** The neighbour signed in with you: a blue disc with their initial. */
function mateToken(x: number, y: number, r: number, name: string, hidden = false): SVGElement {
  return sv("g", { opacity: hidden ? 0.55 : 1 }, sv("circle", { cx: x, cy: y, r, fill: "#6fb7e6", stroke: "#1b1405", "stroke-width": 1.5 }), txt(x, y + 3.5, name.slice(0, 1).toUpperCase(), "ofc-ink", { "text-anchor": "middle", "font-size": Math.max(7, r * 0.9) }));
}
function tenderToken(x: number, y: number, r: number): SVGElement {
  return sv("g", {}, sv("rect", { x: x - r, y: y - r * 0.7, width: 2 * r, height: r * 1.3, rx: 3, fill: "#3f8a6d", stroke: "#e6eee3" }), sv("circle", { cx: x - r * 0.5, cy: y + r * 0.75, r: r * 0.3, fill: "#e6eee3" }), sv("circle", { cx: x + r * 0.5, cy: y + r * 0.75, r: r * 0.3, fill: "#e6eee3" }));
}
/**
 * Your tender, drawn: a squat green body on a track, a lamp on a stalk (bigger for a stronger lamp), and its tool at the front:
 * a saw's blade, a jack's screw, a horn's bell, or for the trolley a rack on top. Nothing of the Company's is built like it.
 */
function tenderPic(pattern: string, w = 40): SVGElement {
  const t = E.TENDERS[pattern] ?? E.TENDERS.trolley!, lr = 1.6 + t.lamp * 0.55;
  const tool = t.tool === "saw"
    ? sv("g", {}, sv("circle", { cx: 33, cy: 17, r: 5.2, fill: "#cfd8d2", stroke: "#1b1405", "stroke-width": 0.8 }),
      sv("path", { d: "M33 10.8 l1 2 M38.6 14.2 l-2 0.8 M38.6 19.8 l-2 -0.8 M33 23.2 l1 -2 M27.6 19.8 l2 -0.8", stroke: "#cfd8d2", "stroke-width": 1.6 }), sv("circle", { cx: 33, cy: 17, r: 1.3, fill: "#1b1405" }))
    : t.tool === "jack" ? sv("g", {}, sv("rect", { x: 31, y: 9, width: 4, height: 13, fill: "#cfd8d2", stroke: "#1b1405", "stroke-width": 0.7 }),
      sv("path", { d: "M31 12 h4 M31 15 h4 M31 18 h4", stroke: "#1b1405", "stroke-width": 0.8 }), sv("rect", { x: 29, y: 6.5, width: 8, height: 2.5, fill: "#cfd8d2" }))
    : t.tool === "horn" ? sv("path", { d: "M28 15.5 L34 12.5 Q37 8 39 7 V24 Q37 23 34 19.5 L28 18.5 Z", fill: "#e6c07a", stroke: "#1b1405", "stroke-width": 0.8 })
    : sv("path", { d: "M8 9.5 V5 H27 V9.5 M12 5 V9.5 M17.5 5 V9.5 M23 5 V9.5", fill: "none", stroke: "#cfd8d2", "stroke-width": 1.3 });
  return sv("svg", { class: "ofc-ico ofc-tender-pic", width: w, height: (w * 32) / 42, viewBox: "0 0 42 32", "aria-hidden": "true" },
    sv("rect", { x: 3, y: 22.5, width: 27, height: 7.5, rx: 3.7, fill: "#16221d", stroke: "#cfe3d6", "stroke-width": 1 }),
    [7, 12.5, 18, 23.5, 27].map((x) => sv("circle", { cx: x, cy: 26.2, r: 1.6, fill: "#cfe3d6" })),
    sv("rect", { x: 5, y: 10, width: 23, height: 12.5, rx: 2.5, fill: "#3f8a6d", stroke: "#e6eee3", "stroke-width": 1 }),
    sv("rect", { x: 8, y: 13, width: 8, height: 4, rx: 1, fill: "#16221d" }),
    sv("line", { x1: 22, y1: 10, x2: 22, y2: 4.5, stroke: "#e6eee3", "stroke-width": 1.2 }), sv("circle", { cx: 22, cy: 4.5 - lr / 3, r: lr, fill: "#f0d36a", stroke: "#1b1405", "stroke-width": 0.6 }),
    tool);
}
/** A Company machine, or the watchman, as a small picture for a line of text. */
const machIcon = (name: string, size = 15): SVGElement => sv("svg", { class: "ofc-ico", width: size, height: size, viewBox: "0 0 20 20", "aria-hidden": "true" }, machineToken(name, 10, 10, 8.2));
const watchIcon = (size = 15): SVGElement => sv("svg", { class: "ofc-ico", width: size, height: size, viewBox: "0 0 20 20", "aria-hidden": "true" }, watchToken(9, 11, 7));
function arrowDefs(): SVGElement {
  const mk = (id: string, col: string) => sv("marker", { id, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, sv("path", { d: "M0 0 L10 5 L0 10 z", fill: col }));
  return sv("defs", {}, mk("ofc-arr", "#e6eee3"), ...Object.entries(M_COL).map(([n, c]) => mk("ofc-arr-" + n.replace(/\W/g, ""), c)), mk("ofc-arr-w", "#f0d36a"));
}
/** Text for a box n 11px characters wide: a little over is squeezed to the box, far over is cut at a word, never mid-word. */
const fit = (x: number, y: number, s: string, n: number, cls: string, extra: Record<string, unknown> = {}) => {
  const cw = cls === "ofc-s" ? 6.35 : cls === "ofc-ink" ? 6.3 : 6.6, box = n * 6.7, most = Math.floor((box * 1.3) / cw);
  const t = s.length > most ? s.slice(0, most + 1).replace(/[\s,;:]+\S*$/, "") : s;
  return txt(x, y, t, cls, t.length * cw > box ? { ...extra, textLength: box, lengthAdjust: "spacingAndGlyphs" } : extra);
};

// ---- the department as a plan

/** When the watchman is next due in room j, as "due in 5 to 7 ticks", from his projected rooms; "" if not in the next nine. */
function dueText(proj: number[], j: number): string {
  const when = proj.map((room, i) => (room === j ? i + 1 : 0)).filter((t) => t > 0);
  // Ticks that follow one another are written as a run ("5 to 7"), so the line fits under the narrowest room.
  const runs: string[] = [];
  for (let i = 0; i < Math.min(when.length, 4); i++) {
    let k = i;
    while (k + 1 < Math.min(when.length, 4) && when[k + 1] === when[k]! + 1) k++;
    runs.push(k > i ? `${when[i]} to ${when[k]}` : String(when[i]));
    i = k;
  }
  return when.length ? `due in ${runs.join(", ")} ${when.length === 1 && when[0] === 1 ? "tick" : "ticks"}` : "";
}
/** What a room holds, in one short line: the same words the plan prints in the room. */
function roomLine(s: Visit, p: Person | null, j: number): string {
  const r = s.rooms[j]!;
  if (r.kind === "landing") return `${E.liftsOf(s).includes(j) ? "lift" : "NO LIFT"}, tube, shelf${j === 0 && !s.roundFrom ? ", cubby" : ""}${j === 3 ? `, clock +${E.clockAddsOf(s)} boxes` : ""}`;
  const bxs = E.boxesOf(r), sealed = bxs.filter((b) => !b.open), left = bxs.reduce((a, b) => a + (b.open ? b.layers.length - b.searched : 0), 0);
  return s.seen.includes(j) && p ? `${left} drawers left${sealed.length ? `, ${sealed.length} sealed` : ""}` : `about ${E.cr(r.listed)}${sealed.length ? `, ${sealed.length} sealed` : ""}`;
}
/** The plan as a strip of rooms, for a narrow screen: each room's number, name, what is left, who is there, and when he is due. */
function deptStrip(s: Visit, p: Person | null, q: Person | null = null): HTMLElement {
  const proj = E.projectWatch(s, 9), over = E.hunted(s);
  return h("div.ofc-strip", { "aria-hidden": "true" }, [0, 1, 2, 7, 3, 4, 5, 6].map((j) => {
    const r = s.rooms[j]!, here = !!p && p.out === null && p.room === j, due = over ? "" : dueText(proj, j);
    const who = [here ? h("span.you", "YOU") : null, q && q.out === null && q.room === j ? h("span.pal", q.name.split(" ")[0]!) : null, s.watch === j ? h("span.wm", "WATCHMAN") : null].filter(Boolean);
    const door = r.door && j < 6 ? (E.hasKey(s, j) ? "far door shut: key on your ring" : `far door shut: force ${r.door.force}, key in room ${r.door.elsewhere ?? j}`) : "";
    return h(`div.ofc-sroom${r.kind === "landing" ? ".landing" : ""}${here ? ".here" : ""}${p && !p.entered.includes(j) ? ".unseen" : ""}`,
      h("b", `${j}  ${r.name.toUpperCase()}`), who.length ? h("div.who", who) : null, h("div", roomLine(s, p, j)),
      p && !p.entered.includes(j) ? h("div", `${E.CH_ROOM} charge to walk in`) : null, j === 7 ? h("div", "off room 2") : null,
      door ? h("div.door", door) : null, due ? h("div.due", due) : null);
  }));
}
/** The plan, drawn for a wide screen and as a strip of rooms for a narrow one: CSS shows one. */
function deptView(s: Visit, p: Person | null, q: Person | null = null): (HTMLElement | SVGElement)[] { return [deptPlan(s, p, q), deptStrip(s, p, q)]; }

function deptPlan(s: Visit, p: Person | null, q: Person | null = null): SVGElement {
  const W = 1180, x0 = 10, gap = 18, top = 30, H = 128;
  const main = [0, 1, 2, 3, 4, 5, 6];
  const units = main.reduce((a, j) => a + s.rooms[j]!.spots.length, 0), u = (W - 2 * x0 - gap * 6) / units;
  const X: number[] = [], Wd: number[] = [], Y: number[] = [];
  let x = x0;
  for (const j of main) { X[j] = x; Wd[j] = s.rooms[j]!.spots.length * u; Y[j] = top; x += Wd[j]! + gap; }
  X[7] = X[2]!; Wd[7] = Math.min(Wd[2]!, 3 * u); Y[7] = top + H + 34;
  const svg = sv("svg", { class: "ofc-svg ofc-dept", viewBox: `0 0 ${W} ${Y[7]! + 56}`, role: "img", "aria-label": "Plan of the department: the rooms in a row from the lift landing to the back office, with the watchman and the machines" }, arrowDefs());
  const proj = E.projectWatch(s, 9), over = E.hunted(s);
  for (const j of [...main, 7]) {
    const r = s.rooms[j]!, rx = X[j]!, ry = Y[j]!, rw = Wd[j]!, rh = j === 7 ? 50 : H;
    const here = p !== null && p.room === j;
    svg.append(sv("rect", { x: rx, y: ry, width: rw, height: rh, rx: 3, class: `ofc-room${r.kind === "landing" ? " ofc-landing" : ""}${here ? " ofc-here" : ""}${p && !p.entered.includes(j) ? " ofc-unseen" : ""}` }));
    if (j !== 7) svg.append(txt(rx + 2, top - 8, `${j}  ${r.name.toUpperCase()}`, here ? "ofc-amb" : "ofc-dim"));
    else svg.append(txt(rx + rw + 8, ry + 16, `7  ${r.name.toUpperCase()}`, here ? "ofc-amb" : "ofc-dim"), txt(rx + rw + 8, ry + 31, "off room 2: stamps and punch cards", "ofc-s"));
    if (r.kind === "landing") {
      if (E.liftsOf(s).includes(j)) svg.append(sv("rect", { x: rx + 6, y: ry + 8, width: 30, height: 30, fill: "#0e1e19", stroke: "#e6eee3" }), sv("path", { d: `M${rx + 14} ${ry + 21} l7 -8 l7 8 M${rx + 14} ${ry + 26} l7 8 l7 -8`, fill: "none", stroke: "#e6eee3", "stroke-width": 1.5 }), txt(rx + 6, ry + 50, "LIFT", "ofc-s"));
      else svg.append(txt(rx + 6, ry + 26, "NO LIFT", "ofc-s", { fill: "#e2694f" }));
      svg.append(txt(rx + 6, ry + rh - 22, j === 0 && !s.roundFrom ? "tube, shelf, cubby" : "tube, shelf", "ofc-s"), txt(rx + 6, ry + rh - 8, j === 3 ? `CLOCK +${E.clockAddsOf(s)} boxes` : "", "ofc-s"));
    } else {
      const bxs = E.boxesOf(r);
      svg.append(fit(rx + 6, ry + rh - 8, roomLine(s, p, j), Math.floor((rw - 10) / 6.7), "ofc-s"));
      // A seal for two callers with a neighbour's name on it already: the second signature, shown where it waits.
      const pairBox = bxs.find((b) => b.pair && !b.open && b.sigs.length);
      if (pairBox) svg.append(fit(rx + 6, ry + rh - 22, `${pairBox.sigs.join(" and ")} signed the ${pairBox.name}`, Math.floor(rw / 6.7), "ofc-good"));
      E.liveMachines(r).forEach((m, i) => {
        const k = s.known[`${j}:${m.name}:c0`], mx = rx + ((k ?? (i + 1)) + 0.5) * u * (j === 7 ? Wd[7]! / (3 * u) : 1);
        svg.append(machineToken(m.name, Math.min(mx, rx + rw - 12), ry + (j === 7 ? 20 : 58), 8, k === undefined));
      });
    }
    if (p && !p.entered.includes(j)) svg.append(j === 7 ? txt(rx + rw + 8, ry + 46, `${E.CH_ROOM} charge to walk in`, "ofc-s") : txt(rx + rw - 6, ry + 14, `${E.CH_ROOM} charge`, "ofc-s", { "text-anchor": "end" }));
    // When the watchman will be in this room, in ticks from now: under room 2, clear of the way down to the store.
    const due = dueText(proj, j);
    if (due && !over) svg.append(txt(j === 2 ? rx + 1.5 * u + 16 : rx + 2, ry + rh + 13, due, "ofc-s", { fill: "#8fb0dc" }));
    // The far door.
    if (j < 6) {
      const dx = rx + rw, dy = ry + H / 2;
      if (r.door) {
        svg.append(sv("rect", { x: dx + 5, y: dy - 20, width: 8, height: 40, fill: "#e2694f" }));
        // Room 2's door is over the store, which is drawn below it: its label starts at the door and runs right, clear of the store's.
        const ly = ry + H + (j % 2 || j === 2 ? 27 : 39);
        svg.append(sv("path", { d: `M${dx + 9} ${dy + 20} V${ly - 9}`, stroke: "#e2694f", "stroke-width": 1, opacity: 0.6 }));
        svg.append(txt(j === 2 ? dx + 3 : dx + 9, ly, E.hasKey(s, j) ? "door shut: its key is on your ring" : `door shut: force ${r.door.force}, key in room ${r.door.elsewhere ?? j}`, "ofc-s", { "text-anchor": j >= 5 ? "end" : j === 2 ? "start" : "middle", fill: E.hasKey(s, j) ? "#7fd4a0" : "#e2694f" }));
      } else svg.append(sv("path", { d: `M${dx} ${dy - 14} h${gap} M${dx} ${dy + 14} h${gap}`, stroke: "#3c5a4e", "stroke-width": 1.5 }));
    }
  }
  svg.append(sv("path", { d: `M${X[2]! + 1.5 * u - 10} ${top + H} v34 M${X[2]! + 1.5 * u + 10} ${top + H} v34`, stroke: "#3c5a4e", "stroke-width": 1.5 }));
  // The watchman and his next move.
  const wj = s.watch, wx = X[wj]! + Wd[wj]! - 20, wy = Y[wj]! + (wj === 7 ? 30 : 36);
  const nxt = proj[0]!;
  if (nxt !== wj) {
    const tx = nxt === 7 || wj === 7 ? wx : nxt > wj ? X[nxt]! + 14 : X[nxt]! + Wd[nxt]! - 14, ty = nxt === 7 || wj === 7 ? Y[nxt]! + 20 : wy;
    svg.append(sv("line", { x1: wx, y1: wy, x2: tx, y2: ty, stroke: "#f0d36a", "stroke-width": 2, "stroke-dasharray": "5 3", "marker-end": "url(#ofc-arr-w)" }));
  }
  svg.append(watchToken(wx, wy, 11));
  if (p && p.out === null) {
    const r = s.rooms[p.room]!, sc = p.room === 7 ? Wd[7]! / r.spots.length : u;
    const px = Math.max(X[p.room]! + 14, X[p.room]! + (p.spot + 0.5) * sc - 10), py = Y[p.room]! + (p.room === 7 ? 34 : 82);
    svg.append(tenderToken(px + 22, py - 2, 7), youToken(px, py - 4, 11, p.cover !== null));
  }
  if (q && q.out === null) {
    const r = s.rooms[q.room]!, sc = q.room === 7 ? Wd[7]! / r.spots.length : u;
    // Beside you on the same row, clear of your token and its tender; above you in the store, which is shallow.
    let qx = Math.max(X[q.room]! + 12, X[q.room]! + (q.spot + 0.5) * sc - 10);
    const qy = Y[q.room]! + (q.room === 7 ? 16 : 78);
    if (p && p.out === null && p.room === q.room && q.room !== 7 && Math.abs(qx - Math.max(X[p.room]! + 14, X[p.room]! + (p.spot + 0.5) * sc - 10)) < 48) qx = Math.max(X[p.room]! + 14, X[p.room]! + (p.spot + 0.5) * sc - 10) + 48;
    qx = Math.min(qx, X[q.room]! + Wd[q.room]! - 34);
    svg.append(mateToken(qx, qy, 9, q.name, q.cover !== null), txt(qx + 13, qy + 4, q.name.split(" ")[0]!, "ofc-s", { fill: "#8fc8ee" }));
  }
  return svg;
}

// ---- the turn being planned

function resolved(p: Person, d: Draft): Act[] {
  const out: Act[] = [];
  for (let c = 0; c < 3; c++) {
    const prevHide = c === 0 ? p.cover !== null : out[c - 1]![0] === "hide";
    out.push(d.me[c] ?? [prevHide ? "hide" : "stay", null]);
  }
  return out;
}
interface Step { act: Act; spot: number; cover: string | null; entering: boolean }
/** Where each beat's act puts you, as far as the screen can know. */
function project(s: Visit, p: Person, acts: Act[]): Step[] {
  const room = s.rooms[p.room]!;
  let spot = p.spot, cover = p.cover;
  return acts.map((act, c) => {
    const [v, tg] = act, t = E.thing(room, tg);
    let entering = false;
    if (v === "hide") {
      const cv = cover && (tg === null || tg === cover) ? room.cover.find((x) => x.name === cover) : (room.cover.find((x) => x.name === tg) ?? room.cover[0]);
      if (cv) { entering = cover !== cv.name; cover = cv.name; spot = cv.spot; } else cover = null;
    } else {
      cover = null;
      if (["read", "search", "operate", "stamp", "sign"].includes(v) && t && t.t !== "machine") spot = t.spot;
      else if (v === "memo") spot = E.boxesOf(room).find((b) => b.name === "director's desk")?.spot ?? spot;
      else if (v === "take") spot = E.findNamed(room.floor, tg)?.spot ?? 1;
      else if (v === "shoulder") spot = room.spots.length - 1;
      else if (v === "feed" && t && t.t === "machine") spot = s.known[`${p.room}:${t.name}:c${c}`] ?? spot;
      else if (v === "stay" && tg !== null && room.spots.includes(tg)) spot = room.spots.indexOf(tg);
    }
    return { act, spot, cover, entering };
  });
}
interface Hazard { text: string; bad: boolean; unsure?: boolean }
function hazards(s: Visit, p: Person, steps: Step[], bot: BotAct | null): Hazard[][] {
  const room = s.rooms[p.room]!, wm = E.wmIn(s, p.room) && s.book ? s.wmRound.map((x) => Math.min(x, room.spots.length - 1)) : null;
  return steps.map((st, c) => {
    const out: Hazard[] = [];
    if (wm && wm[c] === st.spot && (st.cover === null || st.entering)) out.push({ text: st.entering ? "torch on that cover as you get in: SHOWN OUT" : "under his torch: SHOWN OUT", bad: true });
    if (st.cover !== null) return out;
    for (const m of E.liveMachines(room)) {
      const k = s.known[`${p.room}:${m.name}:c${c}`];
      // A round not known: the knocking machines are warned of below, spot by spot, as the careful caller reckons them.
      if (k === undefined) { if (m.kind === "take" && p.hands.some((a) => a.paper)) out.push({ text: `${m.name}: round not known, it may take a paper`, bad: false, unsure: true }); continue; }
      // A machine running rough is one spot off its round on one beat of the three: the spots beside it are not safe.
      if (k !== undefined && Math.abs(k - st.spot) === 1 && room.rough === m.name && E.lampIn(s, p.room) >= E.LAMP_ROUGH && !(bot && bot[1] === "hold" && bot[2] === m.name && bot[0] === c)) {
        if (m.kind === "knock" || (m.kind === "take" && p.hands.some((a) => a.paper))) out.push({ text: `${m.name} running rough: it may come through here`, bad: false, unsure: true });
        continue;
      }
      if (k === undefined || k !== st.spot) continue;
      if (bot && bot[0] === c && bot[1] === "hold" && bot[2] === m.name && p.tender.motors >= m.push) { out.push({ text: `tender holds the ${m.name}`, bad: false }); continue; }
      if (m.kind === "shut") { if (["search", "stamp", "sign", "shoulder", "memo"].includes(st.act[0])) out.push({ text: "commissionaire in the way: BLOCKED", bad: true }); continue; }
      if (bot && bot[0] === c && bot[1] === "shield" && (bot[2] ?? p.name) === p.name && p.tender.took < p.tender.plating) { out.push({ text: `tender takes the ${m.name}`, bad: false }); continue; }
      if (m.kind === "take") { if (p.hands.some((a) => a.paper)) out.push({ text: "shredder takes a paper from your hand", bad: true }); continue; }
      out.push({ text: `${m.name}: KNOCKED FLAT`, bad: true });
    }
    // After a noise, or on a floor with nothing posted: where a knocking machine may be standing unseen on this beat.
    let blind: number[] = [];
    try { blind = blindSpots(s, p.room, c); } catch { blind = []; }
    if (blind.includes(st.spot) && !(bot && bot[0] === c && (bot[1] === "hold" || (bot[1] === "shield" && (bot[2] ?? p.name) === p.name)))) out.push({ text: "a unit may be here: its round is not known", bad: false, unsure: true });
    return out;
  });
}
const actText = (a: Act, room: Room, p: Person): string => {
  const [v, tg] = a, named = tg && tg.startsWith("#") ? (E.findNamed([...room.floor, ...E.carried(p)], tg)?.name ?? "it") : tg;
  if (v === "stay") return tg ? `stand at the ${tg}` : "stand where you are";
  if (v === "hide") return tg ? `hide: ${tg}` : "hide";
  if (v === "operate") return "punch the clock";
  if (v === "shoulder") return "shoulder the far door";
  if (v === "memo") return `stamp ${named} at the desk`;
  if (v === "help") return tg === "you" || tg === p.name ? "help your tender" : `help ${tg}'s tender`;
  return `${v} ${named}`;
};
const botText = (b: BotAct, p: Person, room: Room): string => {
  const [, v, tg] = b, named = tg && tg.startsWith("#") ? (E.findNamed(room.floor, tg)?.name ?? "it") : tg;
  if (v === "shield") return !tg || tg === p.name ? "shield you" : `shield ${tg}`;
  if (v === "hold") return `hold the ${tg}`;
  if (v === "lift") return "lift a pass key off his belt";
  if (v === "tool") return p.tender.tool === "horn" ? `horn: send him to room ${tg}` : `${p.tender.tool} the ${named === "door" ? "far door" : named}`;
  if (v === "force") return `force the ${named === "door" ? "far door" : named}`;
  return `carry ${named}`;
};

type Group = "take" | "seal" | "move" | "hide";
const GROUPS: [Group, string][] = [["take", "Search and take"], ["seal", "Seals"], ["move", "Move, and clear the way"], ["hide", "Wait and hide"]];
const GROUP_OF: Record<string, Group> = { search: "take", read: "take", take: "take", sign: "seal", stamp: "seal", operate: "seal", memo: "seal", stay: "move", shoulder: "move", feed: "move", help: "move", hide: "hide" };
/**
 * One letter for each kind of act, the same all night and every night (W is the whistle, and is never one). Where a room has
 * two of a kind, the letter pressed again at once moves that beat on to the next of them: the second is shown "ss".
 */
const ACT_KEY: Record<E.Verb, string> = { search: "s", read: "r", take: "t", sign: "g", stamp: "m", operate: "p", memo: "d", feed: "f", shoulder: "o", help: "e", hide: "h", stay: "a" };
const BOT_KEY: Record<E.BotVerb, string> = { shield: "i", hold: "l", force: "x", tool: "u", carry: "c", lift: "k" };
/** How soon the same letter again counts as "the next of that kind" rather than a fresh press. */
const CYCLE_MS = 1600;
/** The n-th of a kind is its letter with n written small after it: press the letter n times running. */
const SUP = ["", "", "\u00b2", "\u00b3", "\u2074", "\u2075", "\u2076", "\u2077", "\u2078", "\u2079"];
const keyLabel = (k: string, n: number): string => (n <= 1 ? k : `${k}${SUP[n] ?? `^${n}`}`);
interface Keyed { key: string; letter: string; nth: number }
function numberKeys<T extends Keyed>(xs: T[]): T[] {
  const seen: Record<string, number> = {};
  for (const o of xs) { o.nth = seen[o.letter] = (seen[o.letter] ?? 0) + 1; o.key = keyLabel(o.letter, o.nth); }
  return xs;
}
interface Opt extends Keyed { label: string; hint?: string; act: Act; group: Group; hopeless?: boolean }
function personOptions(s: Visit, p: Person, q: Person | null = null): Opt[] {
  const room = s.rooms[p.room]!, out: Opt[] = [];
  const add = (label: string, act: Act, hint?: string) => out.push({ key: "", letter: ACT_KEY[act[0]], nth: 0, label, act, hint, group: GROUP_OF[act[0]] ?? "move" });
  for (const t of room.things) {
    if (t.t === "box") {
      const left = t.layers.length - t.searched;
      if (!t.open) {
        if (t.wants.includes("two") && !t.sigs.includes(p.name) && t.sigs.length < 2) add(`sign ${t.name}`, ["sign", t.name], t.pair ? (t.sigs.length ? `${t.sigs[0]}'s signature is on it: yours opens it` : q ? `${q.name} signs it beside you` : "it wants a second name on the docket as well") : q && !t.sigs.includes(q.name) ? `your signature; ${q.name} signs it beside you` : "your signature on the seal");
        const stampUse = (t.wants.includes("stamp") && !t.stamped) || (t.wants.includes("two") && !t.pair && t.sigs.length < 2 && !t.sigs.includes("a counter-stamp"));
        if (stampUse) add(`stamp ${t.name}`, ["stamp", t.name], E.stampsOf(p) ? "uses a stamp" : "you have no stamp yet");
      }
      if (left > 0) add(`search ${t.name}`, ["search", t.name], t.open ? E.num(left, "drawer") : "sealed: opens only if the seal is finished first");
    } else if (t.t === "read") add(`read ${t.name}`, ["read", t.name], `the ${t.of}'s round`);
    else if (t.t === "clock") add("punch the time clock", ["operate", t.name], "the strongroom's seal wants it");
  }
  for (const a of room.floor) add(`take ${E.worth(a)}`, ["take", `#${a.id}`], `on the floor at ${E.atThe(room, a.spot ?? 1)}`);
  if (room.kind === "back office") for (const a of E.carried(p).filter((x) => x.memo && !x.stamped)) add(`stamp ${a.name} at the desk`, ["memo", `#${a.id}`], `${N.MEMO[a.memo!].title}: uses a stamp`);
  if (E.cardsOf(p)) for (const m of E.liveMachines(room)) add(`feed the ${m.name}`, ["feed", m.name], "uses a punch card: it leaves for good");
  // With a neighbour in the room, a shoulder is two shoulders, and a beat spent helping their tender is a beat they help too.
  const withQ = q && q.out === null && q.room === p.room ? q : null;
  if (room.door && !E.hasKey(s, p.room)) add(withQ ? `shoulder the far door with ${withQ.name}` : "shoulder the far door", ["shoulder", "door"], `LOUD: adds ${withQ ? 2 : 1} against force ${room.door.force}`);
  const forceable = (room.door && !E.hasKey(s, p.room)) || E.boxesOf(room).some((b) => !b.open && b.brute.force !== undefined && !b.wants.includes("two"));
  if (forceable && p.tender.motors > 0) add("help your tender", ["help", "you"], "adds 1 to your tender's force or jack on that beat");
  if (forceable && withQ) {
    const t = withQ.tender, base = t.tool === "jack" && t.uses > 0 ? t.motors + 2 : t.motors, against = room.door && !E.hasKey(s, p.room) ? `the far door, force ${room.door.force}` : "the strongbox";
    add(`help ${withQ.name}'s ${t.name}`, ["help", withQ.name], `${withQ.name}'s ${t.name} ${t.tool === "jack" && t.uses > 0 ? "jacks" : "forces"} ${against} on that beat, ${withQ.name} helping too: ${base + 2} in all`);
  }
  for (const cv of room.cover) add(`hide: ${cv.name}`, ["hide", cv.name], `cover at ${E.atThe(room, cv.spot)}`);
  for (const sp of room.spots) add(`stand at the ${sp}`, ["stay", sp]);
  // Shown a group at a time; within a kind, numbered in that order.
  const order = GROUPS.map(([g]) => g);
  out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  return numberKeys(out);
}
/** What a machine running rough means for this turn, in this room and the rooms next door. The lamp has to be strong enough to show it. */
function roughLines(s: Visit, p: Person): string[] {
  const room = s.rooms[p.room]!, lamp = E.lampIn(s, p.room), out: string[] = [];
  if (lamp < E.LAMP_ROUGH) {
    if (E.liveMachines(room).length) out.push(`The ${p.tender.name}'s lamp (${lamp}) does not show which unit is running rough on this visit; that takes lamp ${E.LAMP_ROUGH}. Any unit here may be one spot off its posted round on one beat of the turn, so a spot next to a unit is a risk.`);
    return out;
  }
  if (room.rough && E.liveMachines(room).some((m) => m.name === room.rough)) {
    out.push(`RUNNING ROUGH THIS TURN: the ${room.rough} in this room, marked "rough" in the beats. On one beat of the three it will be one spot to either side of its posted round. Keep two spots clear of it on every beat, or be in cover. Your tender can hold it or shield you for one beat only.`);
  }
  for (const j of [...room.exits, ...(room.back !== null ? [room.back] : [])]) {
    const r = s.rooms[j]!;
    if (r.rough && E.liveMachines(r).some((m) => m.name === r.rough)) out.push(`Next door, in room ${j}, the ${r.name}, the ${r.rough} is running rough: the same holds for your first turn there.`);
  }
  return out;
}
interface BotOpt extends Keyed { label: string; hint?: string; verb: E.BotVerb; target: string | null; hopeless?: boolean }
function tenderOptions(s: Visit, p: Person): BotOpt[] {
  const room = s.rooms[p.room]!, t = p.tender, out: BotOpt[] = [];
  const add = (o: Omit<BotOpt, keyof Keyed>) => out.push({ ...o, key: "", letter: BOT_KEY[o.verb], nth: 0 });
  const loud = t.silent > 0 ? `quiet (tread ${t.silent})` : "LOUD";
  const plating = t.took < t.plating ? `plating ${t.plating - t.took} left` : "no plating left";
  for (const name of E.shieldable(s, p)) add({ label: name === p.name ? "shield you" : `shield ${name}`, verb: "shield", target: name, hint: plating, hopeless: t.took >= t.plating });
  for (const m of E.liveMachines(room)) add({ label: `hold the ${m.name}`, verb: "hold", target: m.name, hint: t.motors > m.push ? "holds it, no plating used" : t.motors === m.push ? "holds it, uses a plating" : `force ${t.motors} against push ${m.push}: shoved aside`, hopeless: t.motors < m.push });
  const door = room.door && !E.hasKey(s, p.room) ? room.door : null;
  if (door) add({ label: "force the far door", verb: "force", target: "door", hint: `force ${t.motors} against ${door.force}, ${loud}` });
  for (const b of E.boxesOf(room)) if (!b.open && b.brute.force !== undefined) add({ label: `force the ${b.name}`, verb: "force", target: b.name, hint: `force ${t.motors} against ${b.brute.force}, ${loud}; the packet pays nobody`, hopeless: t.motors < b.brute.force });
  if (t.tool && t.uses > 0) {
    if (t.tool === "saw") {
      if (door) add({ label: "saw the far door", verb: "tool", target: "door", hint: `1 of ${t.uses} cuts, ${loud}` });
      for (const b of E.boxesOf(room)) if (!b.open && b.brute.cut !== undefined) add({ label: `saw the ${b.name}`, verb: "tool", target: b.name, hint: `cut ${b.cuts + 1} of ${b.brute.cut}, ${loud}` + (b.wage ? "; the packet pays nobody" : "") });
    } else if (t.tool === "jack") {
      if (door) add({ label: "jack the far door", verb: "tool", target: "door", hint: `force ${t.motors + E.JACK} against ${door.force}, silent` });
      for (const b of E.boxesOf(room)) if (!b.open && b.brute.force !== undefined) add({ label: `jack the ${b.name}`, verb: "tool", target: b.name, hint: `force ${t.motors + E.JACK} against ${b.brute.force}, silent`, hopeless: t.motors + E.JACK < b.brute.force });
    }
  }
  for (const r of E.hornRooms(s, p)) add({ label: `horn: send him to room ${r}`, verb: "tool", target: String(r), hint: `he goes to room ${r}, the ${s.rooms[r]!.name}, and listens there ${E.num(E.HORN_LISTEN, "tick")}; ${E.num(t.uses, "blast")} left` });
  for (const a of room.floor.filter((x) => x.hands === 1)) add({ label: `carry ${E.worth(a)}`, verb: "carry", target: `#${a.id}`, hint: `frame ${t.load.length} of ${t.frame}`, hopeless: t.load.length >= t.frame });
  // Offered only with the watchman in the room: there is nobody else to lift a key from.
  if (E.wmIn(s, p.room)) add({ label: "lift a pass key off his belt", verb: "lift", target: null, hopeless: t.silent <= 0,
    hint: `a pass key opens any one shut door, once. ${t.silent > 0 ? `Quiet: uses 1 of ${t.silent} tread` : "No tread left: the keys jingle and his torch comes to your spot"}` });
  return numberKeys(out);
}

// ---- the room: a board of spots, and the three beats under them

/** One thing standing at a spot: its name, its state in a line or two, and the target its acts name (a floor article by `#id`). */
interface SpotThing { kind: "box" | "read" | "clock" | "floor"; name: string; target: string; lines: [string, string][]; tip: string }
function spotThings(s: Visit, p: Person, idx: number, sp: number): SpotThing[] {
  const room = s.rooms[idx]!, out: SpotThing[] = [];
  for (const t of room.things) {
    if (t.t === "machine" || t.spot !== sp) continue;
    if (t.t === "box") {
      const left = t.layers.length - t.searched, lines: [string, string][] = [];
      let more = "";
      if (!t.open) {
        const need = E.missing(s, idx, t).map((m) => (m.startsWith("this room") ? "clock" : m.startsWith("two") ? `names ${t.sigs.length}/2` : "stamp"));
        lines.push([`SEALED: wants ${need.join(", ")}`, "ofc-amb"]);
        const alt = [t.brute.cut !== undefined ? `saw ${t.cuts}/${t.brute.cut}` : "", t.brute.force !== undefined ? `force ${t.brute.force}` : ""].filter(Boolean).join(", ");
        more = `${t.wage ? `wage packet ${E.cr(t.wage)}; ` : ""}${t.pair ? (t.sigs.length ? `${t.sigs[0] === p.name ? "you have" : `${t.sigs[0]} has`} signed: one more name opens it` : "two names on the docket only") : alt ? `or ${alt}` : "no tool opens it"}`;
        lines.push([more, "ofc-s"]);
      } else lines.push([left > 0 ? `${E.num(left, "drawer")} left` : "empty", left > 0 ? "ofc-good" : "ofc-s"]);
      out.push({ kind: "box", name: t.name, target: t.name, lines, tip: `The ${t.name}: ${lines.map(([l]) => l).join("; ")}.` });
    } else if (t.t === "read") out.push({ kind: "read", name: t.name, target: t.name, lines: [[`${SHORT_NAME[t.of] ?? t.of}'s round${t.read ? ", read" : ""}`, "ofc-s"]], tip: `The ${t.name}: read, it shows the ${t.of}'s round.` });
    else out.push({ kind: "clock", name: "time clock", target: t.name, lines: [[t.punched.length ? "punched" : "not punched", t.punched.length ? "ofc-good" : "ofc-amb"]], tip: "The room's time clock: the strongroom's seal wants it punched." });
  }
  for (const a of room.floor.filter((f) => (f.spot ?? 1) === sp)) out.push({ kind: "floor", name: E.worth(a), target: `#${a.id}`, lines: [["on the floor", "ofc-s"]], tip: `On the floor: ${E.worth(a)}.` });
  return out;
}
/** Who and what stands on each spot on each beat: [spot][beat] -> the things there. */
interface BeatCell { who: "you" | "tnd" | "pal" | "torch" | "maybe" | "mach"; text: string; bad?: boolean; name?: string; kind?: Machine["kind"]; guess?: boolean; held?: boolean; rough?: boolean }
function beatCells(s: Visit, p: Person, steps: Step[], hz: Hazard[][], bot: BotAct | null, mate: { q: Person; steps: Step[] | null } | null): BeatCell[][][] {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
  const cells: BeatCell[][][] = room.spots.map(() => [[], [], []]);
  const at = (sp: number, c: number, x: BeatCell) => { if (sp >= 0 && sp < n) cells[sp]![c]!.push(x); };
  const wm = E.wmIn(s, idx) && s.book ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  const prior: Record<string, number[]> = { "mail cart": [0, 1, 2], "floor polisher": room.kind === "back office" ? [1, 2] : [1, 2, 3], shredder: [2, 3], "franking machine": [1, 2], commissionaire: [3, 4] };
  for (let c = 0; c < 3; c++) {
    const st = steps[c]!, bad = hz[c]!.some((z) => z.bad);
    at(st.spot, c, { who: "you", text: st.cover && !st.entering ? `YOU, in the ${st.cover}` : "YOU", bad });
    const ms = mate?.steps?.[c];
    // The partner, and what they do on the beat: "pim: sign", "pim, hid".
    if (mate && ms) at(ms.spot, c, { who: "pal", text: `${mate.q.name.split(" ")[0]}${ms.cover && !ms.entering ? ", hid" : ms.act[0] === "stay" || ms.act[0] === "hide" ? "" : `: ${ms.act[0] === "operate" ? "punch" : ms.act[0]}`}` });
    if (wm) at(wm[c]!, c, { who: "torch", text: "TORCH" });
    let blind: number[] = [];
    try { blind = blindSpots(s, idx, c); } catch { blind = []; }
    for (const sp of blind) at(sp, c, { who: "maybe", text: "unit?" });
  }
  for (const m of E.liveMachines(room)) {
    const k = E.knownRound(s, idx, m), rough = room.rough === m.name && E.lampIn(s, idx) >= E.LAMP_ROUGH;
    for (let c = 0; c < 3; c++) {
      const held = bot !== null && bot[0] === c && bot[1] === "hold" && bot[2] === m.name;
      if (k[c] === null) { if (m.kind !== "knock") for (const sp of new Set(prior[m.name] ?? [])) at(sp, c, { who: "mach", text: m.name, name: m.name, kind: m.kind, guess: true }); continue; }
      at(k[c]!, c, { who: "mach", text: m.name, name: m.name, kind: m.kind, held, rough });
    }
  }
  // Your tender, on the beat it acts: beside you, or at the unit it holds.
  if (bot) {
    const c = bot[0], tn = p.tender.name.toUpperCase();
    if (bot[1] === "hold") { const m = E.liveMachines(room).find((x) => x.name === bot[2]); const k = m ? E.knownRound(s, idx, m)[c] : null; at(k ?? steps[c]!.spot, c, { who: "tnd", text: `${tn} holds it` }); }
    else at(steps[c]!.spot, c, { who: "tnd", text: tn });
  }
  return cells;
}
/** What a unit does to you if it meets you, in a few words. */
const DOES_SHORT: Record<Machine["kind"], string> = { knock: "knocks flat", take: "takes paper", shut: "blocks work" };
/** A unit's name where a beat's cell is narrow; its picture and the legend give the rest. */
const SHORT_NAME: Record<string, string> = { "floor polisher": "polisher", "franking machine": "franker" };
/** What harms you on a beat, in two words: "his torch", "the floor polisher". */
const cause = (z: Hazard): string => { const m = Object.keys(M_COL).find((x) => z.text.includes(x)); return /torch/.test(z.text) ? "his torch" : `the ${m ? SHORT_NAME[m] ?? m : "unit"}`; };
/** The floor as a strip of rooms: number and name, who is there, what is left, when the watchman is due, a shut door. */
function floorStrip(s: Visit, p: Person, q: Person | null, rough: Record<number, string>, open: () => void): HTMLElement {
  const proj = E.projectWatch(s, 9), over = E.hunted(s), nx = proj[0], order = [0, 1, 2, 7, 3, 4, 5, 6];
  return h("div.ofc-floor", { "aria-label": "The department, room by room" }, order.map((j) => {
    const r = s.rooms[j]!, here = p.out === null && p.room === j, wm = s.watch === j, unseen = !p.entered.includes(j);
    const due = over ? "" : dueText(proj, j), shut = !!r.door && j < 6 && !E.hasKey(s, j), keyed = !!r.door && j < 6 && !shut;
    const qHere = !!q && q.out === null && q.room === j, what = roomLine(s, p, j);
    const dir = wm && nx !== undefined && nx !== j ? (order.indexOf(nx) > order.indexOf(j) ? " →" : " ←") : "";
    const tip = [`Room ${j}, the ${r.name}: ${what}.`, unseen ? `${E.CH_ROOM} charge to walk in.` : "", j === 7 ? "Off room 2." : "",
      shut ? `Far door shut: force ${r.door!.force}, its key kept in room ${r.door!.elsewhere ?? j}.` : keyed ? "Far door shut; its key is on your ring." : "",
      wm ? `The watchman is here, ${E.watchText(s)}.` : due ? `The watchman is ${due}.` : "", rough[j] ? `The ${rough[j]} there is running rough: on one beat it is a spot off its round.` : "", "Press for the directory."].filter(Boolean).join(" ");
    return h(`button.fl-room${r.kind === "landing" ? ".landing" : ""}${here ? ".here" : ""}${unseen ? ".unseen" : ""}${shut ? ".shut" : ""}`, { type: "button", title: tip, onclick: open },
      h("div.fl-name", h("span.nm", `${j} ${r.name.toUpperCase()}`), h("span.fl-chips", here ? h("span.ofc-pill.you", "YOU") : null, qHere ? h("span.ofc-pill.pal", q!.name.split(" ")[0]!.slice(0, 4)) : null,
        wm ? h("span.ofc-pill.wm", watchIcon(12), `WATCH${dir}`) : null)),
      h("div.fl-line", due && !wm ? [h("span.due", due.replace(/^due in /, "due ").replace(/ ticks?$/, "")), " "] : null, shut ? [h("span.door", `shut f${r.door!.force}`), " "] : keyed ? "key on ring " : null,
        rough[j] ? [h("span.door", `${rough[j]} rough`), " "] : null, unseen && !due ? `${E.CH_ROOM} charge, ` : null, what));
  }));
}

// ---- panels

function timeCard(ctx: Ctx, s: Visit, p: Person): HTMLElement {
  const S = N.sl(ctx), card = S.night?.card ?? "", w = E.walksOut(s, p.room), total = card.length + p.boxes;
  const boxes: HTMLElement[] = [];
  for (let i = 0; i < total; i++) {
    const done = card[i];
    if (done) boxes.push(h(`div.ofc-box.${done === "T" ? "t" : "w"}`, { title: done === "T" ? "A turn played" : "A room walked into" }, done));
    else if (i >= total - w) boxes.push(h("div.ofc-box.out", { title: "Kept for the walk to the nearest lift" }, "w"));
    else boxes.push(h("div.ofc-box", { title: "A box to spend: a turn, or a room walked into" }));
  }
  const canClock = !p.clocked.includes(3) && p.boxes > 0;
  if (canClock) for (let i = 0; i < E.clockAddsOf(s); i++) boxes.push(h("div.ofc-box.clock", { title: "More boxes from the clock on the second landing, once" }, "+"));
  const spare = p.boxes - w;
  return h("div.ofc-card", { title: "Your own time card. A turn fills a box, and so does each room you walk into. The boxes marked w are your walk back to the nearest lift." }, boxes,
    h(`span.ofc-cost${spare <= 0 ? ".warn" : ""}`, h("b.ofc-yourcard", "YOUR TIME CARD "), p.over ? "FULL: ON OVERTIME" : `${p.boxes} left, ${E.num(w, "walk")} out: ${spare > 0 ? `${spare} to spare` : spare === 0 ? "none to spare" : "TOO FEW TO WALK OUT"}`));
}
type Mark = (b: HTMLElement, act: string, id?: number | string, to?: number) => HTMLElement;
/** What you carry, in as few lines as it will go: hands, pockets, the tender's frame, then the tender, the ring and the sums. */
function carryPanel(ctx: Ctx, s: Visit, p: Person, doFree: (what: N.FreeAct, id?: string) => void, mark: Mark = (b) => b, give: (a: Art) => HTMLElement | null = () => null): HTMLElement {
  const room = s.rooms[p.room]!, t = p.tender, landing = room.kind === "landing";
  const small = (label: string, f: () => void) => { const b = button(label, f); b.textContent = label; return b; };
  const row = (a: Art, where: "hand" | "pocket" | "tender", lab: HTMLElement | null) => h("div.it", lab, h("span.nm", { title: E.worth(a) }, E.worth(a)), h("span.bt",
    where === "hand" && a.hands < 2 ? small(a.hands === 0 ? "pocket" : "to tender", () => doFree("load", `#${a.id}`)) : null,
    where === "tender" ? small("to hand", () => doFree("load", `#${a.id}`)) : null,
    where !== "tender" ? give(a) : null,
    landing && a.tube ? mark(small("tube", () => doFree("tube", `#${a.id}`)), "tube", a.id) : null,
    mark(small(landing ? "shelf" : "drop", () => doFree("drop", `#${a.id}`)), landing ? "shelf" : "drop", a.id)));
  const all: [string, Art[], number, number, "hand" | "pocket" | "tender"][] = [["Hands", p.hands, E.held(p), E.HANDS, "hand"], ["Pockets", p.pockets, p.pockets.length, E.POCKETS, "pocket"], [t.name, t.load, t.load.length, t.frame, "tender"]];
  // Each place with something in it: its label on its first thing's line. The empty ones share one line.
  const empty = all.filter(([, items]) => !items.length);
  const safe = N.homeText(N.takeHome(p, false));
  return h("div.ofc-ncarry",
    all.filter(([, items]) => items.length).map(([label, items, have, cap, where]) => items.map((a, i) => row(a, where, h("span.lab.w", { title: where === "tender" ? `On your tender, the ${t.name}` : "" }, i ? "" : `${label} ${have}/${cap}`)))),
    empty.length ? h("div", empty.map(([label, , have, cap], i) => [i ? ", " : "", h("span.lab", `${label} ${have}/${cap}`)]), h("span.row2", " empty")) : null,
    h("div.row2.one", { title: `Safe whatever happens: ${E.num(p.sent.length, "thing")} up the tube, ${p.drawn} cr drawn on wage packets. If you walk out now you keep all you carry: ${N.homeText(N.takeHome(p, true))}.` }, h("span.lab", "Ring "), s.ring.length ? s.ring.map((k) => `room ${k.door}`).join(", ") : "none", s.passkeys ? `, ${E.num(s.passkeys, "pass key")}` : "",
      h("span.lab", "  Safe "), safe, h("span.lab", "  Out now "), N.homeText(N.takeHome(p, true))));
}
/** The five orders' keys, with shift held as for the free things between turns: none of W B D S T C L O. */
const ORDER_KEY: Record<(typeof ORDERS)[number], string> = { with: "M", work: "R", watch: "K", wait: "H", home: "G" };
/** What each order has the partner do: the book's table of orders. */
const ORDER_LINE: Record<(typeof ORDERS)[number], string> = {
  with: "walks with you and works the same room", work: "stays to finish the room when you walk on, then follows",
  watch: "walks with you and calls the watchman's torch", wait: "stays on the landing", home: "makes for the lift",
};
/** The orders on their buttons, short; the printed order is on the pointer and in the "now" line. */
const ORDER_SHORT: Record<(typeof ORDERS)[number], string> = { with: "WITH ME", work: "WORK", watch: "WATCH", wait: "WAIT", home: "HOME" };
/** Whether an order's button is live: the same test for the press and the key. */
const orderLive = (ctx: Ctx, q: Person, o: (typeof ORDERS)[number]): boolean => q.out === null && (!N.orderRefused(ctx, o) || N.orderOf(ctx) === o);
/** The order last pressed, said under the orders: why it was refused, or that it was given. Flashed for a moment after the press. */
let orderFlash: { key: string; o: (typeof ORDERS)[number]; ok: boolean; text: string; at: number } | null = null;
function giveOrder(ctx: Ctx, o: (typeof ORDERS)[number]): void {
  const d = N.setOrder(ctx, o), text = d.text[0] ?? (d.ok ? `${N.ORDER_LABEL[o]}.` : "That cannot be given now.");
  orderFlash = { key: draftKey, o, ok: d.ok, text, at: Date.now() };
  if (d.ok) orderNote = { key: draftKey, text };
  ctx.redraw();
}
/**
 * The partner signed in with you: who, where, their own card as one labelled line (yours is the row of boxes), what they
 * carry, the five printed orders (a refused one says why when pressed, and on hover), and what they do beside you this turn.
 */
function mateStrip(ctx: Ctx, s: Visit, p: Person, q: Person, beside: HTMLElement | null, takeBtn: (a: Art) => HTMLElement | null): HTMLElement {
  const order = N.orderOf(ctx), w = E.walksOut(s, q.room), carry = E.carried(q).filter((a) => a.name !== "door key");
  const where = q.out !== null ? `${E.howLeft(q)}` : q.room === p.room ? `beside you${q.cover ? `, in the ${q.cover}` : ""}`
    : `${order === "wait" ? "waiting" : "now"} in room ${q.room}: things are handed over in the same room`;
  const btns = ORDERS.map((o) => {
    const why = N.orderRefused(ctx, o), live = orderLive(ctx, q, o), now = order === o;
    // A refused order stays pressable: the press says why, under the orders, where the eye is.
    const b = button(`${ORDER_KEY[o]} ${ORDER_SHORT[o]}`, () => giveOrder(ctx, o), { tone: now ? "go" : "plain", title: `${N.ORDER_LABEL[o]}. Shift ${ORDER_KEY[o]}. ${q.name} ${ORDER_LINE[o]}. One press, no charge.${!live && why ? ` Not now: ${why}` : ""}` });
    b.textContent = `${ORDER_KEY[o]} ${ORDER_SHORT[o]}`;
    if (!live) { b.classList.add("ofc-refused"); b.setAttribute("aria-disabled", "true"); }
    return b;
  });
  const f = orderFlash && orderFlash.key === draftKey ? orderFlash : null, fresh = !!f && Date.now() - f.at < 1500;
  const told = orderNote && orderNote.key === draftKey ? orderNote.text : null;
  const card = q.out === null ? `own card ${E.num(q.boxes, "box")} left, ${E.num(w, "walk")} out${q.over ? ", ON OVERTIME" : ""}${q.clocked.includes(3) ? "; clock punched" : ""}` : "";
  return h("div.ofc-mate", { title: `${q.name}'s ${card}. Not yours: yours is the row of boxes above. Safe whatever happens: ${N.homeText(N.takeHome(q, false))}. Each of you takes home what you carry.${beside ? ` ${beside.textContent}` : ""}` },
    h("div.hd", h("b", `PARTNER: ${q.name.toUpperCase()}`), h("span", `the ${q.tender.name}, ${where}`)),
    h("div.carry", card ? `${q.name}'s ${card.replace(/^own card /, "card: ").replace(/ boxes? left/, " left").replace(/ walks? out/, " out")}. ` : "",
      carry.length ? ["Carries ", carry.map((a, i) => [i ? ", " : "", E.worth(a), takeBtn(a) ? [" ", takeBtn(a)] : null]), "."] : "Carries nothing yet."),
    q.out === null ? [h("div.ords", btns), h("div.said.ofc-line", { title: `${q.name} ${ORDER_LINE[order]}.` }, h("span.now", `NOW ${N.ORDER_LABEL[order]}. `),
      f ? h(`span.${f.ok ? "ok" : "why"}${fresh ? ".ofc-flash" : ""}`, ` ${f.ok ? `${N.ORDER_LABEL[f.o]} GIVEN.` : `${N.ORDER_LABEL[f.o]} NOT GIVEN. ${f.text}`}`) : `${q.name} ${ORDER_LINE[order]}.`)] : null,
    told && !(f && !f.ok) && told !== `${N.ORDER_LABEL[order]}.` ? h("div.said.ofc-line.ok", told) : null);
}
const logClass = (l: string): string => (/^TURN /.test(l) ? "turn" : /^Beat \d/.test(l) ? "beat" : /shown out|knocked|LOUD|OVERTIME|WATCHMAN IS|took .* out of|could not get near|held\.$|it held/i.test(l) ? "bad"
  : /picked up|pocketed|wage packet|It opens|Sent up|found the key|punched|sawed through|forced the|jacked|slipped a key|more boxes/.test(l) ? "good" : "");
/** The night book. In a pair, the partner's lines are in their colour, so that "punched the landing clock" is never read as yours. */
function logPanel(lines: string[], q: Person | null = null, mine: Person | null = null): HTMLElement {
  const first = q ? q.name.split(" ")[0]! : null;
  const theirs = (l: string) => !!q && (l.startsWith(`${q.name} `) || l.startsWith(`${q.name}'s `) || l.startsWith(`${first} `) || l.startsWith("ORDER CHANGED")
    || (!!mine && mine.tender.name !== q.tender.name && l.startsWith(`The ${q.tender.name} `)));
  const box = h("div.ofc-log", lines.slice(-60).map((l) => {
    const cls = logClass(l), m = theirs(l) ? (cls === "bad" ? "mate.bad" : "mate") : cls;
    return h(`div${m ? "." + m : ""}`, l);
  }));
  setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
  return box;
}
const logPush = (ctx: Ctx, lines: string[]) => { const S = N.sl(ctx); S.log.push(...lines); if (S.log.length > 60) S.log.splice(0, S.log.length - 60); };

// ---- the visit

/** The drawers over the board: the night book, the directory and pending file, the notes, the keys. One open at a time. */
type Drawer = "book" | "dir" | "notes" | "keys";
let drawer: Drawer | null = null;
const DRAWERS: [Drawer, string][] = [["book", "Night book"], ["dir", "Directory"], ["notes", "Notes"], ["keys", "Keys"]];
/** An act's word on its button, where the thing it is done to is already written above it. */
const VERB_WORD: Partial<Record<E.Verb, string>> = { search: "search", read: "read", sign: "sign", stamp: "stamp", operate: "punch it", take: "take", hide: "hide here", shoulder: "shoulder it" };
/** Running rough, in a line: the full account is in the notes. */
function roughShort(s: Visit, p: Person): string[] {
  const room = s.rooms[p.room]!, lamp = E.lampIn(s, p.room), out: string[] = [];
  if (lamp < E.LAMP_ROUGH) { if (E.liveMachines(room).length) out.push(`The ${p.tender.name}'s lamp (${lamp}) cannot show which unit runs rough: any may be a spot off its round on one beat.`); return out; }
  // A unit running rough here is said in the beats (", rough") and on the strip of rooms; the whole account is in the notes.
  return out;
}
/** The rooms next door (and this one) with a unit your lamp shows running rough: said on the strip of rooms. */
function roughNear(s: Visit, p: Person): Record<number, string> {
  const room = s.rooms[p.room]!, out: Record<number, string> = {};
  if (E.lampIn(s, p.room) < E.LAMP_ROUGH) return out;
  for (const j of [p.room, ...room.exits, ...(room.back !== null ? [room.back] : [])]) {
    const r = s.rooms[j]!;
    if (r.rough && E.liveMachines(r).some((m) => m.name === r.rough)) out[j] = r.rough;
  }
  return out;
}

function visitScreen(el: HTMLElement, ctx: Ctx, s: Visit, p: Person): () => void {
  const S = N.sl(ctx), dept = N.deptById(S.night!.dept), room = s.rooms[p.room]!, wmHere = E.wmIn(s, p.room);
  const key = `${S.night!.shift}:${p.room}:${p.turns}:${p.walks}:${p.overWalks}`;
  if (key !== draftKey) { draft = { me: [null, null, null], bot: null, botBeat: null }; sel = 0; draftKey = key; lastPress = null; }
  const bots = tenderOptions(s, p);
  if (draft.bot && !bots.some((o) => o.verb === draft.bot![1] && o.target === draft.bot![2])) draft.bot = null;
  // The neighbour signed in with you: under KEEP WATCH, in your room, they call the torch, so you see it as the book would show it.
  const q = N.mateOf(ctx), called = N.torchCalled(ctx), tv: Visit = called && !s.book ? { ...s, book: true } : s;
  const qIn = q && q.out === null && q.room === p.room ? q : null;
  const acts = resolved(p, draft), steps = project(s, p, acts), hz = hazards(tv, p, steps, draft.bot);
  const plan: E.Plan = { me: acts, bot: draft.bot };
  let qPlan: E.Plan | null = null;
  try { qPlan = q ? N.matePlan(ctx, plan) : null; } catch { qPlan = null; }
  const qSteps = q && qPlan ? project(s, q, qPlan.me) : null;
  const redraw = () => ctx.redraw();
  const tell = (d: E.Done) => { if (!d.ok) toast(d.text[0] ?? "That cannot be done.", "bad"); redraw(); };
  const pick = (a: Act) => { if (p.over) return; const c = sel; draft.me[c] = a; sel = c < 2 ? c + 1 : c; redraw(); };
  const pickBeat = (c: number) => { sel = c; redraw(); };
  const play = () => tell(N.playTurn(ctx, plan));
  const doFree = (what: N.FreeAct, id?: string) => tell(N.free(ctx, what, id));
  const doWalk = (to: number | "back", useKey = false) => tell(N.walk(ctx, to, useKey));
  const bookUnread = room.kind === "landing" && !s.book && !s.noBook;
  const readBook = () => tell(N.readBook(ctx));
  const hand = (give: boolean, id: number) => tell(N.handOver(ctx, give, `#${id}`));

  // The advice: what a careful visitor would do with this turn, marked on the acts and offered whole.
  let careful: ReturnType<typeof advise> = null;
  if (!p.over) { try { careful = advise(s, p, q, called, q ? N.orderOf(ctx) : undefined) ?? null; } catch { careful = null; } }
  // The advised press between turns: said in the advice, its button tagged, N to press it.
  let next: NextStep | null = null;
  try { next = adviseNext(s, p, q, q ? N.orderOf(ctx) : undefined) ?? null; } catch { next = null; }
  // An advised turn is always shown with its beats, a turn kept in cover too (the relief watchman due, a unit running
  // rough): never "not worth a box" while the step advised is a turn.
  const showCareful = careful !== null && (careful.worth || wmHere || next?.act === "turn");
  const idOf = (x: number | string | undefined) => (x === undefined ? "" : String(x).replace(/^#/, ""));
  const isNext = (act: string, id?: number | string, to?: number) => !!next && next.act === act && idOf(next.id) === idOf(id) && (next.to === undefined || to === undefined || next.to === to);
  const mark: Mark = (b, act, id, to?: number) => { if (isNext(act, id, to)) { b.classList.add("ofc-next"); b.title = `${b.title ? `${b.title} ` : ""}The advised step: N.`; } return b; };
  const artBy = (id?: string): Art | undefined => (id ? [...E.carried(p), ...(room.shelf ?? []), ...(qIn ? E.carried(qIn) : [])].find((a) => `#${a.id}` === id || String(a.id) === id) : undefined);
  const nextWalk = (): number | "back" | null => {
    if (!next) return null;
    if (next.act === "back") return room.back !== null ? "back" : null;
    if (next.act === "side") return room.exits.includes(7) ? 7 : null;
    if (next.act === "walk") { const j = next.to ?? room.exits.find((x) => x !== 7); return j !== undefined && room.exits.includes(j) ? j : room.back === j ? "back" : null; }
    return null;
  };
  const nextLabel = (): string => {
    const a = artBy(next?.id), nm = a ? `the ${a.name}` : "it";
    switch (next?.act) {
      case "turn": return "play a turn here";
      case "book": return "read the watchman's book";
      case "clock": return "punch the clock";
      case "stow": return "stow hands on the tender";
      case "tube": return next.id ? `tube ${nm}` : "tube the dearest that will go";
      case "drop": return `leave ${nm} here`;
      case "give": return q ? `give ${q.name} ${nm}` : `hand over ${nm}`;
      case "shelf": return a && room.shelf?.includes(a) ? `take ${nm} off the shelf` : `put ${nm} on the shelf`;
      case "walk": return `walk on to room ${next.to ?? room.exits.find((x) => x !== 7) ?? ""}${next.key ? " with a pass key" : ""}`;
      case "back": return `walk back to room ${room.back ?? ""}`;
      case "side": return "walk into the store, room 7";
      case "leave": return "leave by the lift";
      case "order": return q && next.order ? `tell ${q.name}: ${N.ORDER_LABEL[next.order]}` : "give the order";
      default: return "";
    }
  };
  /** N: press the step, when it is a free act or a walk. A turn is pencilled in instead (see the keys). */
  const doNext = (): boolean => {
    if (!next || next.act === "turn") return false;
    const w = nextWalk(), id = next.id ? `#${idOf(next.id)}` : undefined, a = artBy(id);
    if (w !== null) doWalk(w, !!next.key);
    else if (next.act === "book") readBook();
    else if (next.act === "clock" || next.act === "stow" || next.act === "leave") doFree(next.act);
    else if (next.act === "tube") doFree(id ? "tube" : "tubeBest", id);
    else if (next.act === "drop" && id) doFree("drop", id);
    else if (next.act === "shelf" && id) doFree(a && room.shelf?.includes(a) ? "offShelf" : "drop", id);
    else if (next.act === "give" && id && a) hand(true, a.id);
    else if (next.act === "order" && next.order && q) giveOrder(ctx, next.order);
    else return false;
    return true;
  };
  const nextKey = !!next && next.act !== "turn";

  // A shut far door: what opens it, in full, and which of those can be done from here now.
  const doorWhy = (): string => {
    const d = room.door!, t = p.tender, out: string[] = ["Door shut."];
    out.push(d.elsewhere !== null ? `Its key is kept in room ${d.elsewhere}, the ${s.rooms[d.elsewhere]!.name}.` : "Its key is in a drawer in this room.");
    const push = (x: Person) => E.SHOULDER + x.tender.motors + (x.tender.tool === "jack" && x.tender.uses > 0 ? E.JACK : 0);
    const mine = push(p), both = qIn ? mine + push(qIn) : mine;
    out.push(`Or force ${d.force}: you and the ${t.name} have ${mine}${qIn ? `, with ${qIn.name} and the ${qIn.tender.name} ${both}` : ""}.`);
    const saws = [p, ...(qIn ? [qIn] : [])].filter((x) => x.tender.tool === "saw" && x.tender.uses > 0);
    for (const x of saws) out.push(`Or one saw cut: ${x === p ? "the" : `${x.name}'s`} ${x.tender.name} has ${x.tender.uses} left.`);
    if (s.passkeys > 0) out.push(`Or a pass key: you have ${s.passkeys}.`);
    const now = [mine >= d.force ? "force it" : both >= d.force ? `force it with ${qIn!.name}` : "", saws.length ? "saw it" : "", s.passkeys > 0 ? "use a pass key" : ""].filter(Boolean);
    // What can be done now comes first, after "Door shut.": the line is cut short under the walk, and the whole is on the pointer.
    out.splice(1, 0, now.length ? `Now: ${now.join(", or ")}${now.some((x) => x !== "use a pass key") ? ", on a turn here" : ""}.` : "Nothing here opens it now: fetch the key.");
    return out.join(" ");
  };
  // The tender's beat: the one chosen, else the advised beat for that act, else the first beat on which you stand in harm.
  const hz0 = hazards(tv, p, steps, null);
  const cb = showCareful ? careful!.plan.bot : null;
  const botBeatFor = (o?: BotOpt): number => {
    if (draft.botBeat !== null) return draft.botBeat;
    if (draft.bot) return draft.bot[0];
    if (cb && o && cb[1] === o.verb && (cb[2] ?? p.name) === (o.target ?? p.name)) return cb[0];
    // Shielding and holding answer harm: the first beat you stand in it (from that unit, for a hold).
    if (!o || o.verb === "shield" || o.verb === "hold") {
      const i = hz0.findIndex((x) => x.some((z) => z.bad && (!o || o.verb !== "hold" || z.text.startsWith(`${o.target}:`))));
      if (i >= 0) return i;
    }
    // Forcing or jacking a door goes with your shoulder or your help, on the same beat.
    if (o && o.target === "door") { const i = acts.findIndex((a) => a[0] === "shoulder" || a[0] === "help"); if (i >= 0) return i; }
    return cb ? cb[0] : 0;
  };
  const pickBot = (o: BotOpt) => { draft.bot = [botBeatFor(o), o.verb, o.target]; redraw(); };
  const setBotBeat = (c: number) => { draft.botBeat = c; if (draft.bot) draft.bot[0] = c; redraw(); };

  // The far door: the force everyone's plans put on it, the partner's part included, against what it needs.
  const plansWith = (me: Act[], bot: BotAct | null): Record<string, E.Plan> => {
    const o: Record<string, E.Plan> = { [p.name]: { me, bot } };
    if (qIn && qPlan) o[qIn.name] = qPlan;
    return o;
  };
  const doorOn = (me: Act[], bot: BotAct | null, c: number): { text: string; ok: boolean } | null => {
    let f: ReturnType<typeof E.doorForceOn> = null;
    try { f = E.doorForceOn(s, plansWith(me, bot), c); } catch { f = null; }
    if (!f) return null;
    const parts = f.parts.length > 1 ? ` (${f.parts.join(", ")})` : "";
    return { text: `force ${f.force} against the door's ${f.needs}${parts}: ${f.force >= f.needs ? "it gives" : "it holds"}`, ok: f.force >= f.needs };
  };
  const opts = personOptions(s, p, q);
  for (const o of opts) if (o.act[0] === "shoulder") {
    const me2 = [...acts]; me2[sel] = o.act;
    const f = doorOn(me2, draft.bot, sel);
    if (f) { o.hint = `LOUD. Beat ${sel + 1}: ${f.text}`; o.hopeless = !f.ok; }
  }
  for (const o of bots) if (o.target === "door" && (o.verb === "force" || (o.verb === "tool" && p.tender.tool === "jack"))) {
    const c = botBeatFor(o), f = doorOn(acts, [c, o.verb, "door"], c);
    if (f) { o.hint = `beat ${c + 1}: ${f.text}; ${o.verb === "tool" ? "silent" : p.tender.silent > 0 ? `quiet (tread ${p.tender.silent})` : "LOUD"}`; o.hopeless = !f.ok; }
  }

  // ---- what is pencilled, what is advised, and the marks for each
  const n = room.spots.length, cost = E.turnCharge(s, p, plan), bad = hz.some((x) => x.some((z) => z.bad)), hideOnly = E.onlyHiding(plan);
  const same = (a: Act, b: Act) => a[0] === b[0] && (a[1] ?? null) === (b[1] ?? null);
  const adv = showCareful ? careful!.plan : null;
  const advOn = (a: Act) => (adv ? [0, 1, 2].filter((c) => same(adv.me[c]!, a)) : []);
  const onBeats = (a: Act) => [0, 1, 2].filter((c) => !!draft.me[c] && same(draft.me[c]!, a));
  const beatList = (cs: number[]) => cs.map((c) => c + 1).join(", ");
  const advTag = (cs: number[]) => (cs.length ? h("span.ofc-advtag", `ADVISED ${beatList(cs)}`) : null);
  const keyTip = (o: Keyed) => `Key ${o.letter}${o.nth > 1 ? `, pressed ${o.nth} times running` : ""}.`;
  const draftIsAdv = !!adv && adv.me.every((a, c) => !!draft.me[c] && same(a, draft.me[c]!)) && JSON.stringify(adv.bot) === JSON.stringify(draft.bot);
  const pencil = () => { if (!careful) return; draft.me = [...careful.plan.me]; draft.bot = careful.plan.bot ? [...careful.plan.bot] as BotAct : null; draft.botBeat = null; sel = 0; redraw(); };
  const reads = !!careful && careful.plan.me.some((a) => a[0] === "read");

  /** An act's button: its key, its word, the beats it is pencilled on (amber), the beats it is advised on (paper). */
  const chip = (o: Opt, label: string, sub?: string | null) => {
    const av = advOn(o.act), on = onBeats(o.act);
    const b = h("button.ofc-chip", { type: "button", title: `${o.label[0]!.toUpperCase()}${o.label.slice(1)}. ${o.hint ? `${o.hint}. ` : ""}${av.length ? `Advised on beat ${beatList(av)}. ` : ""}Pencils it in on beat ${sel + 1}. ${keyTip(o)}`, onclick: () => pick(o.act) },
      h("span.k", o.key), label, on.length ? h("span.ontag", `beat ${beatList(on)}`) : null, advTag(av), sub ? h("small", sub) : null);
    if (on.length) b.classList.add("on");
    if (on.includes(sel)) b.classList.add("now");
    if (o.hopeless) b.classList.add("hopeless");
    return b;
  };
  // Standing: what stepping to a spot on the beat being chosen does for you, against what is pencilled there now.
  const badCount = (zz: Hazard[][]) => zz.filter((z) => z.some((x) => x.bad)).length;
  const standWhy = (sp: number): { text: string; cls: string } => {
    const me2 = [...draft.me]; me2[sel] = ["stay", room.spots[sp]!];
    const st2 = project(s, p, resolved(p, { ...draft, me: me2 })), hz2 = hazards(tv, p, st2, draft.bot);
    const z = hz2[sel]!, b = z.find((x) => x.bad), r = z.find((x) => x.unsure), nowBad = hz[sel]!.find((x) => x.bad), nowRisk = hz[sel]!.find((x) => x.unsure);
    if (b) return { text: b.text.includes("torch") ? `under his torch, beat ${sel + 1}` : `in ${cause(b)}'s way, beat ${sel + 1}`, cls: "bad" };
    if (nowBad) return { text: `clear of ${cause(nowBad)}, beat ${sel + 1}`, cls: "safe" };
    const was = badCount(hz), will = badCount(hz2);
    if (will < was) { const c = hz.findIndex((zz, i) => zz.some((x) => x.bad) && !hz2[i]!.some((x) => x.bad)); return { text: `clear of ${cause(hz[c]!.find((x) => x.bad)!)}, beat ${c + 1}`, cls: "safe" }; }
    if (will > was) { const c = hz2.findIndex((zz, i) => zz.some((x) => x.bad) && !hz[i]!.some((x) => x.bad)); return { text: `puts you in harm's way, beat ${c + 1}`, cls: "bad" }; }
    if (r) return { text: "a unit may come through", cls: "risk" };
    if (nowRisk) return { text: `clear of a unit that may come, beat ${sel + 1}`, cls: "safe" };
    return { text: steps[sel]!.spot === sp && !steps[sel]!.cover ? "you are here anyway" : "gains nothing", cls: "idle" };
  };
  const standBtn = (o: Opt, sp: number) => {
    const why = standWhy(sp), av = advOn(o.act), on = onBeats(o.act);
    const b = h(`button.ofc-stand.${why.cls}`, { type: "button", title: `Stand at the ${room.spots[sp]} on beat ${sel + 1}: ${why.text}. You do nothing else that beat. ${keyTip(o)}`, onclick: () => pick(o.act) },
      h("span.k", o.key), "stand", on.length ? h("span.ontag", `beat ${beatList(on)}`) : null, advTag(av), h("small", why.text));
    if (on.length) b.classList.add("on");
    if (on.includes(sel)) b.classList.add("now");
    return b;
  };

  // ---- the night's aim, and where the watchman is: in the board's corner on a wide screen, in the fixed lines on a telephone
  const listed = s.rooms.reduce((a, r) => a + r.listed, 0), prize = E.prizeIn(s), sr = E.strongroomOf(s), dWm = E.path(s.watch, p.room).length - 1;
  const known = N.KNOWN[dept.id];
  const aim = `${dept.name} holds about ${E.cr(listed)} at the hatch. ${prize ? `The prize, the ${prize.name} (${E.cr(prize.value)}), is in the strongroom, room 6${sr.open ? ", now open" : ""}.` : "The prize is out of the strongroom."}${known ? ` ${known.label}: see the notes.` : ""}`;
  const watchLine = wmHere ? "HERE, in this room." : `in room ${s.watch}${E.wmWhere(s).includes("cubby") ? " (his cubby)" : ""}, ${E.num(dWm, "room")} from you, ${E.watchText(s)}.`;
  const aimShort = `about ${E.cr(listed)} here. ${prize ? `The prize, the ${prize.name}, is in room 6.` : "The prize is out."}`;
  const wNext = E.projectWatch(s, 1)[0] ?? s.watch, dNext = E.path(wNext, p.room).length - 1;
  const watchShort = wmHere ? "HERE." : `room ${s.watch}, ${E.num(dWm, "room")} off, ${E.hunted(s) ? "coming for you" : dNext < dWm ? "coming this way" : dNext > dWm ? "going away" : "staying put"}.`;

  // ---- your tender's acts: the beat it acts on, and its buttons (amber when chosen, paper when advised, green as yours)
  const bb = draft.bot ? draft.bot[0] : botBeatFor();
  const botOn = (o: BotOpt) => !!draft.bot && draft.bot[1] === o.verb && draft.bot[2] === o.target;
  const botChip = (o: BotOpt, label: string | HTMLElement = o.label, withHint = true) => {
    const av = cb && cb[1] === o.verb && (cb[2] ?? p.name) === (o.target ?? p.name) ? [cb[0]] : [];
    const b = h("button.ofc-chip.tnd", { type: "button", title: `Your tender, the ${p.tender.name}: ${o.label}. ${o.hint ? `${o.hint}. ` : ""}${av.length ? `Advised, on beat ${av[0]! + 1}. ` : ""}${keyTip(o)}`, onclick: () => pickBot(o) },
      h("span.k", o.key), label, advTag(av), withHint && o.hint ? h("small", o.hint) : null);
    if (botOn(o)) b.classList.add("now");
    else if (o.hopeless) b.classList.add("hopeless");
    return b;
  };
  const BOT_WORDS: Partial<Record<E.BotVerb, string>> = { force: "force", carry: "carry" };
  const botWord = (o: BotOpt): HTMLElement => h("span", tenderPic(p.tender.name, 18), ` ${o.verb === "tool" ? p.tender.tool ?? "tool" : BOT_WORDS[o.verb] ?? o.verb}`);
  const placedBots = new Set<BotOpt>();
  const botsOn = (target: string) => bots.filter((o) => !placedBots.has(o) && o.target === target && (o.verb === "force" || o.verb === "carry" || (o.verb === "tool" && p.tender.tool !== "horn"))).map((o) => { placedBots.add(o); return botChip(o, botWord(o), false); });

  // ---- the board: a column a spot. On top, what stands at the spot, each with its acts, and standing there; below, the beats.
  const placed = new Set<Opt>();
  const take = (pred: (o: Opt) => boolean) => opts.filter((o) => !placed.has(o) && pred(o)).map((o) => { placed.add(o); return o; });
  let doorChips: HTMLElement[] = [];
  const shutHere = room.door !== null && !E.hasKey(s, p.room);
  const colActs = room.spots.map((name, sp) => {
    const cards: HTMLElement[] = [];
    for (const t of spotThings(tv, p, p.room, sp)) {
      const mine = take((o) => (o.act[1] === t.target && o.act[0] !== "hide" && o.act[0] !== "stay") || (o.act[0] === "memo" && t.name === "director's desk"));
      // The first line of its state is printed; the rest (a seal's wage packet, what else opens it) is on the pointer.
      cards.push(h(`div.ofc-thing.${t.kind}`, { title: t.tip }, h("div.tc", h("span.tn", t.name), mine.map((o) => chip(o, o.act[0] === "memo" ? o.label.replace(/ at the desk$/, "") : VERB_WORD[o.act[0]] ?? o.act[0])), botsOn(t.target)),
        t.kind === "box" || t.kind === "floor" || !mine.length ? t.lines.slice(0, 1).map(([l, c]) => h(`div.tl.${c}`, l)) : null));
    }
    for (const cv of room.cover.filter((c) => c.spot === sp)) {
      const mine = take((o) => o.act[0] === "hide" && o.act[1] === cv.name), inIt = p.cover === cv.name;
      cards.push(h(`div.ofc-thing.cover${inIt ? ".in" : ""}`, { title: `Cover: the ${cv.name}. In cover the units pass you by, and so does his torch, unless it falls on the cover as you get in.${inIt ? " You are in it." : ""}` },
        h("div.tc", h("span.tn", cv.name), mine.map((o) => chip(o, inIt ? "stay in" : "hide")))));
    }
    if (sp === n - 1) {
      const sh = take((o) => o.act[0] === "shoulder");
      const said = (o: Opt) => { const m = (o.hint ?? "").match(/force (\d+) against the door's (\d+).*: (it \w+)$/); return m ? `LOUD: ${m[1]} of ${m[2]}, ${m[3]}` : "LOUD"; };
      // Shouldering the far door is done at the far wall: its button is with the door, at the head of that column.
      if (room.door) doorChips = [...sh.map((o) => chip(o, "shoulder", said(o))), ...botsOn("door")];
      if (doorChips.length) cards.unshift(h("div.ofc-thing.door", { title: shutHere ? doorWhy() : "" }, h("div.tc", h("span.tn", "far door"), doorChips)));
    }
    const st = take((o) => o.act[0] === "stay" && o.act[1] === name)[0];
    return [cards, st ? standBtn(st, sp) : null] as [HTMLElement[], HTMLElement | null];
  });
  const anywhere = opts.filter((o) => !placed.has(o));
  const cells = beatCells(tv, p, steps, hz, draft.bot, qIn ? { q: qIn, steps: qSteps } : null);
  const ord = <T extends HTMLElement>(e: T, o: number): T => { e.style.setProperty("--o", String(o)); return e; };
  const head = (name: string, sp: number) => {
    const ways: (HTMLElement | null)[] = [];
    if (sp === 0) {
      if (room.back !== null) ways.push(h("div.way", `back to room ${room.back}`));
      if (E.liftsOf(s).includes(p.room)) ways.push(h("div.way.good", "the lift is here"));
    }
    if (sp === 1 && room.exits.includes(7)) ways.push(h("div.way", "side door: the store, room 7"));
    if (sp === n - 1 && room.exits.some((j) => j !== 7)) ways.push(h(`div.way${shutHere ? ".bad" : ".good"}`, shutHere ? `far door SHUT, force ${room.door!.force}` : room.door ? "far door: key on your ring" : `far door open: room ${p.room + 1}`));
    const now = [p.spot === sp ? h("span.ofc-pill.you", { title: `You are here${p.cover ? `, in the ${p.cover}` : ""}, with your tender.` }, p.cover ? "YOU, hid" : "YOU") : null,
      qIn && qIn.spot === sp ? h("span.ofc-pill.pal", qIn.name.split(" ")[0]!) : null];
    return ord(h("div.b-head", { title: `The ${name}. Now: ${p.spot === sp ? "you are here." : "nobody of yours."}` }, h("div.sp", name, now), ways), sp * 10);
  };
  const beatLab = (c: number) => {
    const door = doorOn(acts, draft.bot, c), st = steps[c]!;
    return h(`div.b-beatlab${sel === c ? ".sel" : ""}`, { onclick: () => pickBeat(c), title: `Beat ${c + 1}. Key ${c + 1} chooses it; Backspace clears it.` },
      h("div.bl-top", h("b", `BEAT ${c + 1}`), sel === c ? h("span.bl-now", "CHOOSING") : draft.me[c] ? h("button.bl-clear", { type: "button", title: "Clear this beat: you stand as you are. Backspace.", onclick: (e: MouseEvent) => { e.stopPropagation(); draft.me[c] = null; sel = c; redraw(); } }, "clear") : h("span.bl-key", `key ${c + 1}`)),
      h(`div.bl-act${draft.me[c] ? "" : ".asis"}`, st.cover && !st.entering ? `stay in the ${st.cover}` : draft.me[c] ? actText(acts[c]!, room, p) : "as you are"),
      door ? h(`div.bl-door.${door.ok ? "ok" : "warn"}`, `door: ${door.text}`) : null);
  };
  const cellItem = (x: BeatCell): HTMLElement => x.who === "mach"
    ? h(`span.ofc-mach${x.guess ? ".guess" : ""}${x.held ? ".held" : ""}`, { title: `The ${x.name}: ${M_DOES[x.kind!]}.${x.guess ? " Its round is not known: it may be here on this beat." : ""}` }, machIcon(x.name!, 14), h("span", h("b", `${SHORT_NAME[x.name!] ?? x.name}${x.guess ? "?" : ""}`), x.held ? " HELD" : x.guess ? "" : ` ${DOES_SHORT[x.kind!]}${x.rough ? ", rough" : ""}`))
    : x.who === "pal" ? h("span.ofc-pill.pal", { title: "Your partner, on this beat." }, x.text)
    : x.who === "maybe" ? h("span.ofc-mach.guess", { title: "A unit that knocks may be here on this beat: its round is not known since the noise. Its record shows it again." }, h("span", h("b", "unit?")))
    : x.who === "tnd" ? h("span.ofc-pill.tnd", tenderPic(p.tender.name, 16), x.text)
    : h(`span.ofc-pill.${x.who}${x.bad ? ".bad" : ""}`, x.text);
  const cellEl = (sp: number, c: number) => {
    const xs = cells[sp]![c]!, live = xs.filter((x) => x.who === "mach" && !x.held && !x.guess);
    const hot = live.some((x) => x.kind === "knock"), warm = !hot && live.length > 0, torch = xs.some((x) => x.who === "torch"), maybe = xs.some((x) => x.who === "maybe");
    const you = xs.find((x) => x.who === "you");
    const cls = [sel === c ? "sel" : "", hot ? "hot" : "", warm ? "warm" : "", torch ? "torch" : "", maybe ? "maybe" : "", you?.bad ? "youbad" : ""].filter(Boolean).map((x) => `.${x}`).join("");
    const tip = `Beat ${c + 1}, the ${room.spots[sp]}: ${hot ? "a unit knocks flat anyone standing here" : torch ? "his torch falls here: anyone not in cover is shown out" : warm ? "a unit works here" : maybe ? "a unit may be here: its round is not known" : "clear"}.`;
    return ord(h(`div.b-cell${cls}`, { onclick: () => pickBeat(c), title: tip }, h("span.n", `beat ${c + 1}`), xs.map(cellItem),
      you ? hz[c]!.map((z) => h(`span.z${z.bad ? "" : z.unsure ? ".unsure" : ".ok"}`, { title: z.text }, z.bad ? z.text.replace(/^.*: /, "") : z.unsure ? "at risk" : z.text)) : null), sp * 10 + 2 + c);
  };
  const board = h("div.ofc-board", { "aria-label": `The ${room.name}: its spots, what stands at each, and the three beats` },
    h("div.b-corner.b-aim", h("span", `ROOM ${p.room}`), h("b.rn", room.name.toUpperCase()), h("div.b-hint", "At each spot, its acts. Press one to pencil it in.")),
    room.spots.map(head), room.spots.map((_, sp) => ord(h("div.b-acts", colActs[sp]), sp * 10 + 1)),
    [0, 1, 2].map((c) => [beatLab(c), room.spots.map((_, sp) => cellEl(sp, c))]));
  board.style.setProperty("--n", String(n));
  // A spot with more to do there is given more width, so that its column is no taller than it must be.
  const weight = colActs.map(([cards, st]) => 1.6 + 0.3 * (cards.reduce((a, c) => a + c.querySelectorAll("button").length, 0) + (st ? 1 : 0)));
  board.style.setProperty("--cols", weight.map((w) => `minmax(0, ${w.toFixed(2)}fr)`).join(" "));

  // ---- your tender's strip: which beat, which act. Its acts on a thing are on that thing, in the columns; the rest are here.
  const horn = bots.filter((o) => o.verb === "tool" && p.tender.tool === "horn");
  const loose = bots.filter((o) => !placedBots.has(o) && !horn.includes(o));
  const chosen = draft.bot ? bots.find(botOn) : undefined;
  const tstrip = p.over ? null : h("div.ofc-tstrip",
    h("div.ts-head", { title: "Your tender is your own machine. It goes where you go, carries for you, and does one act a turn, on the beat you choose." }, tenderPic(p.tender.name, 40),
      h("div", h("b", `YOUR TENDER: ${p.tender.name.toUpperCase()}`),
        h("div.ts-stats", { title: "Force pushes doors and holds units; lamp shows rounds, and which unit runs rough; tread makes a loud act quiet; plating takes a knock for you." },
          `force ${p.tender.motors} lamp ${p.tender.lamp} tread ${p.tender.silent} plating ${p.tender.plating - p.tender.took}/${p.tender.plating}${p.tender.tool ? `; ${p.tender.tool} ${p.tender.uses}` : ""}`),
        h("div.ts-beat", "one act, on beat", [0, 1, 2].map((c) => h(`button${bb === c ? ".on" : ""}`, { type: "button", title: `Your tender acts on beat ${c + 1}.${cb && cb[0] === c ? " The advised beat." : ""}`, onclick: () => setBotBeat(c) }, String(c + 1)))))),
    h("div.ts-acts", loose.map((o) => botChip(o)),
      horn.length ? [h("span", { style: { fontSize: "11px", color: "var(--dim)", alignSelf: "center" } }, `horn, ${E.num(p.tender.uses, "blast")} left: send him to room`), horn.map((o) => botChip(o, o.target!, false))] : null,
      draft.bot ? h("button.ofc-chip", { type: "button", title: "Your tender does nothing this turn.", onclick: () => { draft.bot = null; draft.botBeat = null; redraw(); } }, "nothing") : null,
      !bots.length ? h("span", { style: { fontSize: "11px", color: "var(--dim)", alignSelf: "center" } }, "nothing for it to do in this room") : null),
    anywhere.length ? h("div.ts-you", h("span", "you, at any spot:"), anywhere.map((o) => chip(o, o.label, o.hint))) : null,
    chosen && placedBots.has(chosen) ? h("div.ts-any", h("b", { style: { color: "var(--amber)" } }, `CHOSEN, BEAT ${draft.bot![0] + 1}: `), `${botText(draft.bot!, p, room)}${chosen.hint ? `: ${chosen.hint}` : ""}.`) : null);

  // ---- Play, and the legend of whose is whose
  const ms = E.liveMachines(room);
  const legend = h("div.ofc-legend", h("span.lg-h", "YOURS"), h("span.ofc-pill.you", "YOU"), h("span.lg", { title: `Your tender, the ${p.tender.name}: your own machine.` }, tenderPic(p.tender.name, 24), p.tender.name), q ? h("span.ofc-pill.pal", { title: `${q.name}, your partner tonight.` }, q.name.split(" ")[0]!) : null,
    h("span.lg-h", "THE COMPANY'S"), ms.length ? ms.map((m) => h("span.lg", { title: `The ${m.name}, a Company unit: ${M_DOES[m.kind]} (push ${m.push}).` }, machIcon(m.name), SHORT_NAME[m.name] ?? m.name)) : h("span", "no unit here,"),
    h("span.lg", { title: "The night watchman: anyone his torch falls on, not in cover, is shown out." }, watchIcon(), "watchman"));
  const playRow = h("div.ofc-playrow",
    p.over ? h("span.ofc-cost.warn", "No turn can be played on a full card. Walk for a lift.") : [
      button(wmHere && hideOnly ? "Keep out of his sight" : "Play the turn", play, { tone: bad ? "warn" : "go", title: "Play these three beats. Key Enter." }),
      h(`span.ofc-cost${bad ? ".warn" : ""}`, { title: bad ? "As pencilled, something goes wrong: see the beat marked in red." : "" }, `Enter. 1 box, ${cost} charge${hideOnly ? " (only hiding: no charge)" : ""}${bad ? ". HARM: see the red beat" : ""}`)], legend);

  // ---- the advice: always here, on paper, never amber
  const advBeatsEl = (pl: E.Plan) => h("ol", pl.me.map((a, c) => h("li", h("b", `${c + 1}`), actText(a, room, p))),
    pl.bot ? h("li", h("b", "T"), `${p.tender.name}, beat ${pl.bot[0] + 1}: ${botText(pl.bot, p, room)}`) : null);
  const nextBtn = () => h("button.btn", { type: "button", "data-adv": "next", title: "Do the advised step. Key N.", onclick: () => { doNext(); } }, "[ N  Do it ]");
  const stepPart = next && nextKey ? [h("div.adv-do", `${careful?.first && showCareful ? "First, between turns: " : "Next: "}${nextLabel().toUpperCase()}.`), h("div.adv-why", next.why), nextBtn()] : null;
  const turnPart = showCareful ? [h("div.adv-do", wmHere && !careful!.worth ? "With the watchman here, keep out of sight:" : !careful!.worth ? "Keep out of sight this turn:" : "Play a turn here:"),
    advBeatsEl(careful!.plan), reads ? h("div.adv-note", "It reads a record first: a round here is not known.") : null] : null;
  let advBody: Kid;
  if (p.over) advBody = stepPart ?? h("div.adv-do", `Walk for a lift: ${E.num(E.walksOut(s, p.room), "walk")} away.`);
  else if (stepPart && careful?.first && showCareful) advBody = [stepPart, h("div.adv-note", "Then this turn, once that is done:"), advBeatsEl(careful.plan)];
  else if (turnPart) advBody = [turnPart, next?.act === "turn" ? h("div.adv-why", next.why) : null,
    draftIsAdv ? h("div.adv-note", "Pencilled in. Play it: Enter.") : h("button.btn", { type: "button", "data-adv": "pencil", title: "Fill the three beats and the tender's act with these. Change any of them before you play. Key N.", onclick: pencil }, "[ N  Pencil it in ]"),
    stepPart ? [h("div.adv-note", "Or first, between turns:"), stepPart] : null];
  else if (stepPart) advBody = [careful ? h("div.adv-why", "Not worth a box on this room now: nothing in reach is worth one.") : null, stepPart];
  else if (careful) advBody = h("div.adv-do", "Not worth a box on this room now: nothing in reach is worth one.");
  else if (wmHere) advBody = h("div.adv-why", `With the watchman in the room: ${room.cover.length ? `hide in cover (${room.cover.map((c) => `the ${c.name}`).join(" or ")}), or ` : ""}stand off the spot his torch falls on${s.book || called ? "" : ", once the book on a landing has shown it"}. A turn of only hiding or standing costs no charge.`);
  else advBody = h("div.adv-why", "Nothing to advise here.");
  const adviceEl = h("div.ofc-advice", { role: "note", title: "ADVICE: what a careful visitor would do now." }, h("span.adv-h", "ADVICE"), advBody);

  // ---- free things: walking, the landing, the tender's frame, handing over
  const walkBtn = (to: number | "back", j: number, keyName: string): HTMLElement[] => {
    const r = s.rooms[j]!, on = to !== "back";
    const shut = on && j !== 7 && room.door !== null && !E.hasKey(s, p.room);
    const names = q && follows(N.orderOf(ctx), q, p, s, to) ? [p.name, q.name] : [p.name];
    const one = (useKey: boolean): HTMLElement => {
      let pv: E.WalkPreview | null = null;
      try { pv = E.walkPreview(s, p, to, useKey, names); } catch { pv = null; }
      const label = useKey ? `Use a pass key (${s.passkeys}) and walk on to room ${j}` : `${keyName}  ${j === 7 ? "Side door" : on ? "Walk on" : "Walk back"}: room ${j}, ${r.name}`;
      if (!pv) return h("div.ofc-walk", button(label, () => doWalk(to, useKey)));
      const warns = [pv.shownOut ? "you are SHOWN OUT" : "", !pv.shownOut && pv.watchman ? "he will be there: you must play a turn there before you leave" : "",
        !pv.shownOut && !p.over && pv.overtime ? (pv.boxes <= 0 ? "it fills your card: overtime" : "too few boxes to walk out from there: overtime") : "",
        !pv.shownOut && !pv.overtime && !pv.turn ? "no turn can be played there" : ""].filter(Boolean);
      // A walk that leaves no turn to spare, said of a walk away from the lift. A step on the way out (one walk nearer a lift, or
      // onto a lift landing, which is left for no box) is the walk out itself and loses nothing.
      const noTurn = pv.ok && !pv.shownOut && !pv.overtime && pv.noTurn && pv.walksOut > 0 && pv.walksOut >= E.walksOut(s, p.room);
      if (noTurn) warns.push("you could walk in and walk out, and nothing more");
      const lift = pv.walksOut >= 99 ? "no open way to a lift" : `${E.num(pv.walksOut, "walk")} to a lift`;
      const spare = pv.spare > 0 ? `${E.num(pv.spare, "turn")} to spare` : pv.spare === 0 ? "none to spare" : "too few to walk out";
      const leaves = pv.ok ? `${p.boxes > 0 ? "1 box" : "no box: overtime"}, ${pv.charge} charge. Then ${E.num(Math.max(0, pv.boxes), "box")}, ${pv.walksOut >= 99 ? lift : `${E.num(pv.walksOut, "walk")} out`}: ${spare}` : shut && !useKey ? doorWhy() : pv.why ?? "It cannot be walked now.";
      const along = names.length > 1 && q ? `. ${q.name} walks with you` : "";
      const warn = pv.ok && warns.length > 0;
      const b = button(label, () => doWalk(to, useKey), { disabled: !pv.ok, tone: warn ? "warn" : "plain", title: pv.ok ? undefined : leaves });
      const said = warn ? `WARNING: ${warns.join("; ")}. ${leaves}${along}.` : leaves + along + (pv.ok ? "." : "");
      return h("div.ofc-walk", useKey === !!next?.key ? mark(b, j === 7 ? "side" : on ? "walk" : "back", undefined, j) : b, h(`span.ofc-cost.clamp${!pv.ok ? ".amb" : warn ? ".warn" : ""}`, { title: said }, said));
    };
    return shut && s.passkeys > 0 ? [one(false), one(true)] : [one(false)];
  };
  const freeBody: Kid[] = [
    room.exits.flatMap((j) => walkBtn(j, j, j === 7 ? "D" : "W")), room.back !== null ? walkBtn("back", room.back, "B") : null,
    p.hands.some((a) => a.hands < 2) || next?.act === "stow" ? h("div.row", mark(button("S  Stow hands on the tender", () => doFree("stow")), "stow")) : null,
  ];
  if (room.kind === "landing") {
    const tubeLeft = E.tubeOf(s) - (p.tubed[String(p.room)] ?? 0);
    freeBody.push(h("div.ofc-lab", "On this landing, free"),
      bookUnread ? h("div.ofc-walk", mark(button("O  Read the watchman's book", readBook, { tone: "go" }), "book"), h("span.ofc-cost.amb", "Free: shows where his torch falls, before you plan."))
        : s.noBook ? h("div.ofc-line", "The relief watchman keeps no book: where his torch falls is not known.") : null,
      h("div.row", mark(button("T  Tube the dearest that will go", () => doFree("tubeBest"), { disabled: tubeLeft <= 0 || !E.carried(p).some((a) => a.tube && a.hands === 1) }), next?.act === "tube" && !next.id ? "tube" : "-"), h("span.ofc-cost", { title: "Paper and small things go up the tube, and are yours whatever happens afterwards." }, `${tubeLeft} of ${E.tubeOf(s)} left`)),
      p.room === 3 ? h("div.row", mark(button(p.clocked.includes(3) ? "C  Clock punched" : `C  Punch the clock: ${E.clockAddsOf(s)} more boxes`, () => doFree("clock"), { disabled: p.clocked.includes(3) || p.boxes <= 0, tone: "go", title: p.clocked.includes(3) ? "You have punched it: its boxes are on your card." : p.boxes <= 0 ? "Your card is full, and a full card cannot be punched." : `${E.clockAddsOf(s)} more boxes on your card, once.` }), "clock"),
        p.boxes <= 0 && !p.clocked.includes(3) ? h("span.ofc-cost.amb", "a full card cannot be punched") : null,
        q && q.out === null ? h("span.ofc-cost", `${q.name}'s own card: ${q.clocked.includes(3) ? "punched" : "not punched"}`) : null) : null,
      room.shelf && room.shelf.length ? h("div", h("div.ofc-lab", `Shelf  ${room.shelf.length} of ${E.SHELF}`), room.shelf.map((a) => h("div.row", h("span", { style: { fontSize: "11.5px" } }, E.worth(a)), mark(button("take", () => doFree("offShelf", `#${a.id}`)), "shelf", a.id)))) : null,
      E.liftsOf(s).includes(p.room) ? h("div.row", mark(button("L  Leave by the lift", () => doFree("leave"), { disabled: wmHere, tone: "go" }), "leave"), h("span.ofc-cost", `you keep all you carry: ${N.homeText(N.takeHome(p, true))}`))
        : h("div.row", h("span.ofc-cost", `No lift on this landing. The lift is ${E.num(E.walksOut(s, p.room), "walk")} back, at room 0.`)));
  }
  // Handing over, free, in the same room: a button on each thing, yours in what you carry, theirs in the partner's line.
  const giveList = qIn ? E.handable(s, p, qIn) : [], takeList = qIn ? E.handable(s, qIn, p) : [];
  const giveBtn = (a: Art): HTMLElement | null => {
    const x = giveList.find((g) => g.art.id === a.id);
    return x && q ? mark(button(`to ${q.name}`, () => hand(true, a.id), { disabled: !x.ok, title: x.ok ? `Give ${q.name} the ${a.name}, free: ${x.why}.` : `Cannot: ${x.why}.` }), "give", a.id) : null;
  };
  const takeBtn = (a: Art): HTMLElement | null => {
    const x = takeList.find((g) => g.art.id === a.id);
    return x && q ? button("take", () => hand(false, a.id), { disabled: !x.ok, title: x.ok ? `Take the ${a.name} from ${q.name}, free: ${x.why}.` : `Cannot: ${x.why}.` }) : null;
  };

  // ---- the partner, beside you this turn
  const beside = q && qPlan ? h("div.said", h("b", { style: { color: "#8fc8ee" } }, "Beside you this turn: "), qPlan.me.map((a, c) => `${c + 1} ${qSteps?.[c]?.cover && !qSteps[c]!.entering ? `stays in the ${qSteps[c]!.cover}` : actText(a, room, q)}`).join("; "),
    qPlan.bot ? `; ${q.tender.name}, beat ${qPlan.bot[0] + 1}: ${botText(qPlan.bot, q, room).replace("shield you", `shield ${q.name}`)}` : "", called ? ". Calling the torch." : ".")
    : q && q.out === null && q.room !== p.room ? h("div.said.ofc-line", `${q.name} is in room ${q.room}, not in this turn.`) : null;

  // ---- the fixed lines at the top: where, the stage and what to do, the aim, the watchman, and what last happened
  const allIn = draft.me.every(Boolean), anyIn = draft.me.some(Boolean) || !!draft.bot;
  const planning = allIn ? "Turn pencilled: play it (Enter), or press a beat to change it." : anyIn ? `Planning beat ${sel + 1} of 3: pick an act in a column, or stand somewhere.` : "";
  const stage = p.over ? "OVERTIME: your card is full. No turn can be played: walk for a lift, and keep everything if you reach it first."
    : wmHere ? `THE WATCHMAN IS IN THIS ROOM: play a turn here before you leave, off his torch or in cover. ${planning || "Plan beat 1 of 3."}`
    : planning || "Between turns: walk, stow or tube for free, or plan a turn here.";
  const warns = [...(p.over ? [] : roughShort(s, p)),
    !wmHere && E.hunted(s) === null && E.projectWatch(s, 1)[0] === p.room && p.room !== 0 ? "The watchman walks into this room on the next tick: be gone, or in cover." : ""].filter(Boolean);
  const last = S.log.slice(-2);
  const tabs = h("div.ofc-tabs", DRAWERS.map(([k, label]) => h(`button.ofc-tab${drawer === k ? ".on" : ""}`, { type: "button", title: drawer === k ? "Close it. Esc." : `Open the ${label.toLowerCase()}.`, onclick: () => { drawer = drawer === k ? null : k; redraw(); } },
    label, k === "notes" && S.history.length === 0 ? h("span.dot", { title: "Read these on a first visit." }) : null)));
  const status = h("div.ofc-status",
    h("div.st-top", h(`div.st-stage${p.over || wmHere ? ".bad" : ""}`, { "aria-live": "polite" }, stage), tabs),
    h("div.st-where", h("b", "THE OFFICES"), `  ${dept.name}, ${dept.floor.toLowerCase()}  ·  room ${p.room}, the ${room.name}  ·  turn ${p.turns + 1}  ·  charge spent ${p.charge}`),
    warns.map((w) => h("div.st-warn", w)),
    h("div.st-line", { title: last.join(" ") }, h("b", "LAST"), last.length ? last.map((l, i) => h(`span${logClass(l) ? `.${logClass(l)}` : ""}`, `${i ? " " : ""}${l}`)) : "Nothing yet."),
    h("div.st-line", { title: `${aim} The watchman: ${watchLine}` }, h("b", "TONIGHT"), `${dept.name}: ${aimShort}`, h("b", { style: { marginLeft: "14px" } }, "WATCHMAN"), watchShort));

  // ---- the drawers
  const dirRows = E.directory(s).map((r) => [String(r.room), r.name, r.note]);
  const kinds = (xs: Keyed[], words: Record<string, string>) => [...new Set(xs.map((o) => o.letter))].map((l) => [h("b", l), ` ${words[l] ?? ""}  `]);
  const ACT_WORD: Record<string, string> = { s: "search", r: "read", t: "take", g: "sign", m: "stamp", p: "punch", d: "desk", f: "feed", o: "shoulder", e: "help", h: "hide", a: "stand" };
  const BOT_WORD: Record<string, string> = { i: "shield", l: "hold", x: "force", u: "tool", c: "carry", k: "pass key" };
  const drawerBody = (k: Drawer): Kid => {
    if (k === "book") return [q ? h("div.ofc-line", { style: { marginBottom: "4px" } }, h("span", { style: { color: "#8fc8ee" } }, `Lines in blue are ${q.name}'s.`), " The rest are yours.") : null, logPanel(S.log, q, p)];
    if (k === "dir") return [h("div.tbl-wrap", table(["Room", "", "Holds, and what is left"], dirRows)),
      note(sr.open ? "The strongroom is open." : `The strongroom's seal needs: ${E.missing(s, 6, sr).join(", ")}. It holds a wage packet of ${E.cr(sr.wage)}. ${sr.brute.cut === undefined ? "It is sealed with the Company press and no saw will open it." : `Otherwise saw it, ${E.num(sr.brute.cut - sr.cuts, "cut")}, and the packet pays nobody.`}`, prize ? ` The prize in it, the ${prize.name}, goes on your mantelpiece at ${E.cr(prize.value)}: it takes both hands and has to be walked out.` : " The prize has been taken out of it."),
      E.pending(s).length ? h("div.paper", E.pending(s).join("\n")) : null];
    if (k === "notes") return [
      h("p", h("b", "You and your tender. "), `You go in on foot. The small machine that comes with you is your tender, the ${p.tender.name}: it carries for you, and on one beat of each turn it does one act for you (shield you, hold a unit still, force a door, use its tool). The floor polisher, the shredder and the rest are the Company's units, working their rounds; the watchman walks the rooms with a torch.`),
      h("p", h("b", "The time card. "), "Every turn you play fills a box and so does every room you walk into, and the boxes marked w are your walk back to the nearest lift: stop before you spend into them."),
      h("p", h("b", "The watchman. "), "He moves a room for each box you fill, which is a tick. The strip of rooms says, in blue, in how many ticks he is due in each room: be out of that room by then, or in cover."),
      h("p", h("b", "A turn. "), "Three beats, one act a beat. Choose a beat (1, 2, 3), then press an act in a column: it fills that beat and moves you to the next. The rows under the columns show where each unit and his torch will be on that beat, and where you will be. A red cell is harm; standing at a clear spot keeps you out of it."),
      h("p", h("b", "The tube. "), `On a landing, paper and small things go up the tube at no cost, ${E.tubeOf(s)} a landing, and what goes up is yours whatever happens afterwards.`),
      known ? h("p", h("b", `${known.label}. `), known.text) : h("p", h("b", "Filed here. "), dept.filed),
      dept.floor === "Ground floor" ? null : h("p", h("b", `${dept.floor}: ${N.FLOOR[dept.floor]!.ask.label}. `), N.FLOOR[dept.floor]!.ask.text),
      roughLines(s, p).map((l) => h("p", l))];
    return h("div", { style: { lineHeight: "1.9" } }, h("b", "1 2 3"), " beat  ", kinds(opts, ACT_WORD), "(again at once: the next of that kind)", h("br"), "tender: ", kinds(bots, BOT_WORD), h("br"),
      h("b", "N"), " the advised step, or pencil in the advised turn  ", h("b", "Enter"), " play  ", h("b", "Backspace"), " clear the beat", h("br"),
      h("b", "shift W B D"), " walk on, back, side door  ", h("b", "shift S T C L"), " stow, tube, clock, leave  ", h("b", "shift O"), " the watchman's book", h("br"),
      q && q.out === null ? [h("b", "shift M R K H G"), ` ${q.name.split(" ")[0]}'s orders`, h("br")] : null, h("b", "Esc"), " close a drawer");
  };
  const drawerEl = drawer ? h("div.ofc-drawer", { role: "dialog", "aria-label": DRAWERS.find(([k]) => k === drawer)![1] },
    h("div.dr-h", h("span", DRAWERS.find(([k]) => k === drawer)![1].toUpperCase()), button("Close", () => { drawer = null; redraw(); }, { title: "Esc" })), h("div.dr-b", drawerBody(drawer))) : null;

  // ---- on a telephone, the stage, the advice and Play stay at the foot of the screen
  const dockAdv = p.over ? null : nextKey ? button("N  Do it", () => { doNext(); }) : showCareful && !draftIsAdv ? button("Pencil it in", pencil) : null;
  if (dockAdv) dockAdv.classList.add("dk-a");
  const dock = h("div.ofc-dock", h("div.dk-stage", stage),
    h("div.dk-adv", next && nextKey ? `ADVICE: ${nextLabel()}` : showCareful ? `ADVICE: ${careful!.plan.me.map((a, c) => `${c + 1} ${actText(a, room, p)}`).join(", ")}` : "ADVICE: nothing to add"),
    h("div.dk-row", dockAdv, p.over ? null : button("Play the turn", play, { tone: bad ? "warn" : "go" })));

  const right = h("div.ofc-right",
    h("div.ofc-r-sec.cardsec", timeCard(ctx, s, p)),
    adviceEl,
    q ? mateStrip(ctx, s, p, q, beside, takeBtn) : null,
    h("div.ofc-r-sec.free", h("div.hd", h("span", "Between turns: free"), nextKey ? h("span", "N: the advised step") : null), freeBody),
    h("div.ofc-r-sec.carry", h("div.hd", h("span", "What you carry")), carryPanel(ctx, s, p, doFree, mark, giveBtn)));
  const night = h("div.ofc-night", { "data-own-keys": "" }, status, floorStrip(s, p, q, roughNear(s, p), () => { drawer = "dir"; redraw(); }),
    h("div.ofc-main", h("div.ofc-left", board, tstrip, playRow), right, drawerEl), dock);
  el.append(night);
  // The night fills the window under the shell's strip, whatever that strip's height: measured, and again on a resize.
  const fitTop = () => { night.style.setProperty("--ofc-top", `${Math.round(night.getBoundingClientRect().top + window.scrollY)}px`); };
  fitTop();
  window.addEventListener("resize", fitTop);
  // When the free things crowd the right-hand column (a landing, a partner) and the board leaves room on the left, what you
  // carry, and then the partner, go under Play: everything stays on the one screen.
  if (window.innerWidth > 700) {
    const L = night.querySelector<HTMLElement>(".ofc-left"), R = night.querySelector<HTMLElement>(".ofc-right");
    for (const sel2 of [".ofc-r-sec.carry", ".ofc-mate", ".ofc-r-sec.free"]) {
      if (!L || !R || R.scrollHeight <= R.clientHeight + 1) break;
      const sec = R.querySelector<HTMLElement>(sel2), lastKid = L.lastElementChild as HTMLElement | null;
      if (!sec || !lastKid) continue;
      const used = lastKid.getBoundingClientRect().bottom - L.getBoundingClientRect().top, need = sec.getBoundingClientRect().height + 6;
      if (L.clientHeight - used >= need) L.append(sec);
    }
  }

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) || document.querySelector(".modal-wrap")) return;
    const k = e.key;
    let used = true;
    if (k === "Escape") { if (drawer) { drawer = null; redraw(); } else used = false; }
    // N: the advised step, with or without shift; with a turn advised and no step before it, the turn pencilled in. Never an act letter.
    else if (k === "n" || k === "N") { if (!doNext() && showCareful && !nextKey && !p.over) pencil(); }
    else if (e.shiftKey && k.length === 1 && /[A-Z]/i.test(k)) {
      const K = k.toUpperCase();
      if (K === "W") { const j = room.exits.find((x) => x !== 7); if (j !== undefined) doWalk(j); }
      else if (K === "D") { if (room.exits.includes(7)) doWalk(7); }
      else if (K === "B") { if (room.back !== null) doWalk("back"); }
      else if (K === "S") doFree("stow");
      else if (K === "T") doFree("tubeBest");
      else if (K === "C") doFree("clock");
      else if (K === "L") doFree("leave");
      else if (K === "O") { if (bookUnread) readBook(); }
      else {
        // The neighbour's orders, live only where their buttons are.
        const o = q ? ORDERS.find((x) => ORDER_KEY[x] === K) : undefined;
        // A refused order is still pressed, so that its reason is said where the player is looking.
        if (o && q && q.out === null) giveOrder(ctx, o);
        else used = false;
      }
    } else if (k === "1" || k === "2" || k === "3") pickBeat(Number(k) - 1);
    else if (k === "Enter") { if (!p.over) play(); }
    else if (k === "Backspace" || k === "Delete") { draft.me[sel] = null; redraw(); }
    // Caps lock sends the capital with no shift held: it is the same act.
    else if (/^[a-zA-Z]$/.test(k) && !p.over) {
      const L = k.toLowerCase(), now = Date.now();
      const mine = opts.filter((o) => o.letter === L), theirs = bots.filter((o) => o.letter === L);
      const again = lastPress && lastPress.k === L && now - lastPress.at < CYCLE_MS ? lastPress : null;
      if (mine.length) {
        if (again && again.beat !== "bot" && mine.length > 1) {
          const i = (again.i + 1) % mine.length;
          draft.me[again.beat] = mine[i]!.act; lastPress = { ...again, i, at: now }; redraw();
        } else { lastPress = { k: L, beat: sel, i: 0, at: now }; pick(mine[0]!.act); }
      } else if (theirs.length) {
        const i = again && again.beat === "bot" ? (again.i + 1) % theirs.length : 0;
        lastPress = { k: L, beat: "bot", i, at: now }; pickBot(theirs[i]!);
      } else used = false;
    } else used = false;
    // W is the whistle in the shell, and the whistle shows out anyone inside: a slip of the finger must not end the visit.
    if (k === "w" || k === "W") used = true;
    if (used) e.preventDefault();
  };
  document.addEventListener("keydown", onKey);
  return () => { document.removeEventListener("keydown", onKey); window.removeEventListener("resize", fitTop); };
}

// ---- before: the briefing sheet

/** Closed rows (works/ui/kit.ts `fold`) that stay as the resident left them across redraws: the briefing redraws on every press. */
const foldsOpen = new Set<string>();
function keptFold(title: string, kids: (HTMLElement | null)[]): HTMLElement {
  const f = fold(title, kids, { open: foldsOpen.has(title), class: "ofc-fold" });
  f.addEventListener("toggle", () => { if ((f as HTMLDetailsElement).open) foldsOpen.add(title); else foldsOpen.delete(title); });
  return f;
}
/**
 * What the person's signature slips did, their side, newest first (keeper three, ruling R2): an answer is seen here as well as
 * in the Shift Report, so a resident who comes to the Offices the morning after finds what changed.
 */
function signatures(ctx: Ctx, live: boolean): HTMLElement | null {
  // While the banner above says what stands this shift, the list keeps to what came before.
  const log = (N.sl(ctx).sigLog ?? []).filter((x) => !live || x.at < ctx.now());
  if (!log.length) return null;
  return h("div.ofc-sheet.ofc-sigs", h("h4", { style: { marginTop: "0" } }, "Second signatures"),
    log.slice(-4).reverse().map((x) => h("div", `${N.nightName(ctx, x.at)}. ${x.text}`)));
}
/** Each tender pattern's note, as the book's table of tenders gives it. */
const BOOK_NOTE: Record<string, string> = {
  trolley: "The issue sack truck. Stops at a shut door.", porter: "Opens one door or strongbox without a sound.",
  sneak: "A strong lamp and three quiet acts.", fixer: "Two cuts for the strongroom and one to spare.",
  lantern: "The strongest lamp, and a horn to send the watchman elsewhere.", shover: "Holds any unit still. Not quiet.",
  herald: "Three chances to send the watchman elsewhere.",
};
function briefing(el: HTMLElement, ctx: Ctx, sub?: string): void {
  const S = N.sl(ctx), open = N.openTonight(ctx), pl = ctx.state.player;
  if (sub && open.some((d) => d.id === sub)) briefDept = sub;
  const dept = open.find((d) => d.id === briefDept) ?? open[0]!;
  const s = N.preview(ctx, dept), sr = E.strongroomOf(s), prize = E.prizeIn(s);
  // A resident's first days, or a first visit: one screen to clock in from, and the rest behind closed rows (ruling R6).
  const firstVisit = S.history.length === 0, short = firstVisit || ctx.newcomer();
  // A newcomer who has never clocked in sees only what they can act on: what a visit is, what it costs, the press, and who
  // is about to ask. The briefing sheet and the papers are closed rows until the first visit is made.
  const fresh = firstVisit && ctx.newcomer();
  const at = ctx.boxes()[0], hour = at === undefined ? "" : N.hourOf(at);
  el.append(h("h2", "The Offices"));
  if (fresh) el.append(note("The administration block behind the gatehouse stands empty after hours but for the Company's units, and you may go in with your own machine to bring out what the Company filed in the desks. You walk from room to room while your time lasts, take what you can carry, and walk out with it. There is no fighting in here."));
  if (!short) el.append(note("The administration block, behind the gatehouse. The Company's units are still at work and the night watchman still walks the floor. You go in with a tender to bring out what the Company filed. There is no fighting in the Offices. Your time card says how long you may stay."));
  // At the door: every floor, open or shut, why, and who caused it.
  const doors = h("div.ofc-sheet", { style: { marginBottom: "10px" } }, h("h4", { style: { marginTop: "0" } }, "At the door"),
    h("div.ofc-scroll", h("table.ofc-doors", h("tbody", N.floors(ctx).map((f) => h("tr",
      h("td", f.open ? button(`${f.floor}: ${f.dept.name}`, () => { briefDept = f.dept.id; ctx.redraw(); }, { tone: f.dept.id === dept.id ? "go" : "plain" }) : `${f.floor}: ${f.dept.name}`),
      h("td", f.open ? tag("open", "good") : tag("shut", "bad")),
      h("td", h("div", f.why), h("div", h("b", `${f.ask.label}. `), f.ask.text, f.floor === "Ground floor" ? "" : ` ${possessive(f.dept.name, true)} articles are valued at ${N.valuedAt(f.dept)} for each 100 on the ground floor.`)),
      h("td", f.cause)))))));
  if (!short) el.append(doors);
  // Two signatures: a neighbour booked by slip to sign with you, now or later, and what their name does in the rooms.
  const ahead = N.pairsAhead(ctx)[0];
  if (ahead) {
    const now = ahead.at === ctx.now(), mate = N.partnerOf(ctx, "you", ahead.at), came = now && !!mate && N.signedIn(ctx, mate);
    el.append(h(`div.ofc-banner${now && !came ? ".bad" : ""}`, h("b", "TWO SIGNATURES. "), now
      ? (came ? `${ahead.with} signed the gatehouse docket at the ${N.hourOf(ahead.at)} whistle and waits on you until the next. Clock in and ${ahead.with} comes in with you and works the visit beside you, on your orders: a seal that asks for two opens when you have both signed it, the ${N.SAFE} in room 6 opens to the two of you, and each of you takes home what you carry. The visit takes ${N.visitBox(ctx)}.`
        : `${ahead.with} was booked to sign with you at the ${N.hourOf(ahead.at)} whistle and did not come in. The docket has your name alone.`)
      : `${ahead.with} is booked to sign with you after the ${N.nightName(ctx, ahead.at)} whistle. If they come in, that visit has two signatures and takes your ${N.hourOf(ahead.at + 1)} box.`));
  }
  const sigs = signatures(ctx, !!ahead && ahead.at === ctx.now());
  if (sigs && !fresh) el.append(sigs);
  // Asking on the spot: the neighbours who looked in at this whistle, at the lift before you clock in. One list, one wording,
  // and the reason printed by any button that cannot be pressed.
  const hall = N.liftHall(ctx), noes = (S.asked ?? []).filter((x) => x.at === ctx.now() && !x.came);
  const ask = (id: string) => { const d = N.askNow(ctx, id); toast(d.text[0] ?? "", d.ok && !/not tonight/.test(d.text[0] ?? "") ? "good" : "bad"); ctx.redraw(); };
  const asking = [...hall.map((r) => ({ id: r.id, name: r.name, crewMate: r.crewMate, no: false })),
    ...noes.filter((x) => !hall.some((r) => r.id === x.who)).map((x) => ({ id: x.who, name: ctx.resident(x.who)?.name ?? x.who, crewMate: false, no: true }))];
  // One who said yes is off the list: say so where the list was, until you clock in.
  const yes = (S.asked ?? []).filter((x) => x.at === ctx.now() && x.came && N.signedIn(ctx, x.who)).map((x) => ctx.resident(x.who)?.name ?? x.who);
  const yesEl = yes.length ? h("div.ofc-sheet.ofc-hall", h("h4", { style: { marginTop: "0" } }, "In the lift hall this shift"),
    yes.map((n) => h("div.ofc-line.ok", `${n} signed the docket and comes in with you tonight.`))) : null;
  const hallEl = !asking.length ? yesEl : h("div.ofc-sheet.ofc-hall", h("h4", { style: { marginTop: "0" } }, "In the lift hall this shift"),
    yes.map((n) => h("div.ofc-line.ok", `${n} signed the docket and comes in with you tonight.`)),
    h("div", "Neighbours who looked in this shift, lamp lit, machine free. Ask one for a second signature: one press, once a shift for each. A crew-mate comes. Anyone else may say not tonight, about one in two. One who comes works the visit beside you."),
    asking.map((r) => {
      const why = N.askRefused(ctx, r.id);
      return h("div.row", h("span", `${r.name}${r.crewMate ? ", of your crew" : ""}, with the ${N.tenderFor(ctx, r.id)}.`),
        button("Ask for a second signature", () => ask(r.id), { disabled: !!why }),
        r.no || why ? h("span.ofc-why", `${r.no ? `${r.name} said not tonight. ` : ""}${why && !r.no ? why : ""}`) : null);
    }));
  const sheet = h("div.ofc-sheet");
  const known = N.KNOWN[dept.id];
  sheet.append(h("h3", `Briefing sheet: ${dept.name}`, h("span.stamp", hour ? `${hour} BOX` : "NEXT BOX")));
  const out9 = E.walksOut(s, 6) + 6, relief = !!s.roundFrom;
  const short2 = pl.charge < E.CH_IN, box = N.nextBoxFree(ctx, "you");
  // The strongroom, as a want a resident may pin (ruling R1b): what it is and the one press.
  const wantId = N.strongroomWant(dept), pinned = ctx.pinOf("you") === wantId, mineOpen = S.opened.includes(dept.id);
  const pinRow = dept.id === N.rotaDept(ctx).id && !mineOpen ? h("div.row", { style: { marginTop: "6px" } },
    h("span", `The strongroom in ${dept.name}: not yet opened by you this era. It pays 2 punch tape, its wage packet and the prize.`),
    button(pinned ? "Pinned" : "Pin", () => { ctx.emit(EV.pin, { who: "you", id: pinned ? "" : wantId }); ctx.redraw(); }, { title: pinned ? "Your pin. Press to take it down." : "Pin this as the one thing you are working toward. One pin at a time." })) : null;

  // The clock-in panel: the night in three lines, the tender chosen, what clocking in costs, and the press.
  const listed = s.rooms.reduce((n, r) => n + r.listed, 0), rich = [...s.rooms.keys()].filter((j) => s.rooms[j]!.kind !== "landing").sort((a, b) => s.rooms[b]!.listed - s.rooms[a]!.listed)[0]!;
  const three = h("table.ofc-three", h("tbody",
    h("tr", h("td", "What you are after"), h("td", `About ${E.cr(listed)} at the hatch in all, the most in room ${rich}, the ${s.rooms[rich]!.name}. Furniture and the prize go on your mantelpiece.`)),
    h("tr", h("td", "Your time card"), h("td", `${N.cardOf(dept)} boxes. A turn fills one, and so does each room you walk into. Keep enough to walk back to the lift.`)),
    h("tr", h("td", "The watchman"), h("td", "He walks his round a room a tick. Under each room the plan says, in blue, when he is due there."))));
  // Each pattern of tender as a card: its drawing, what it carries, its own act (its tool), and the book's note on it.
  const OWN_ACT: Record<string, (n: number) => string> = {
    saw: (n) => `saws a far door or a seal, ${E.num(n, "cut")}`, jack: (n) => `jacks a door or a box open without a sound, ${E.num(n, "lift")}`,
    horn: (n) => `sends the watchman to another room, ${E.num(n, "blast")}`,
  };
  const tenders = h("div.ofc-pattern", Object.entries(E.TENDERS).map(([name, t]) => {
    const on = S.tender === name;
    return h(`button.ofc-pcard${on ? ".mine" : ""}`, { type: "button", "aria-pressed": on ? "true" : "false", title: `Take the ${name}. Plating ${t.plating}, force ${t.motors}, lamp ${t.lamp}, tread ${t.tread}.`, onclick: () => { S.tender = name; ctx.redraw(); } },
      h("span.pic", tenderPic(name, 48)), h("span.txt", h("span.nm", h("b", name), on ? h("span.on-t", "YOURS TONIGHT") : null),
        h("span.ln", `Carries ${t.frame}. Its own act: ${t.tool ? OWN_ACT[t.tool]!(t.fitting) : "none; it shields, holds and forces"}.`),
        h("span.ln", BOOK_NOTE[name] ?? ""), h("span.ln.st", `force ${t.motors}, lamp ${t.lamp}, tread ${t.tread}, plating ${t.plating}`)));
  }));
  const cost = `Clocking in costs ${E.CH_IN} charge, and each room you go into after that a little more: about ${N.TYPICAL.charge} charge for a whole visit. Your machine goes in with you, so it works ${N.visitBox(ctx)} here and nowhere else${box.displaces ? `, and what is posted there is struck off: ${box.displaces}` : ""}.`;
  const can = !box.ok ? box.why : short2 ? `You have ${pl.charge} charge: not enough to clock in. More arrives at the whistle.` : `You have ${pl.charge} charge: enough to clock in now, with the ${S.tender}.`;
  const clockPanel = h("div.ofc-sheet.ofc-door", h("h4", { style: { marginTop: "0" } }, `A night in ${dept.name}`), three,
    h("h4", "You go in on foot. One small machine of yours goes with you: your tender"),
    h("div", { style: { marginBottom: "4px" } }, "It carries for you, and on one beat of each turn it does one act for you. Choose which pattern to take."), tenders, h("div.ofc-line", { style: { color: "inherit", marginBottom: "6px" } }, "Lamp 2 shows which unit is running rough. Tread is that many loud acts made silent. Force above a unit's push holds it still."),
    h("div", cost), h("div", { style: { marginTop: "4px" } }, h("b", can)),
    h("div.row", { style: { marginTop: "10px" } }, button(`Clock in at ${dept.name}: ${E.CH_IN} charge`, () => { const d = N.clockIn(ctx, dept.id); if (!d.ok) toast(d.text[0]!, "bad"); ctx.redraw(); }, { tone: "go", disabled: short2 || !box.ok })),
    pinRow);

  // The rest of the sheet: the department, its floor, the plan, the rounds, the costs. Nothing above is said again.
  const plan = () => h("div", deptView(s, null));
  const full: (HTMLElement | null)[] = [];
  const knownRow = h("div", h("b", `${known?.label ?? dept.name}. `), known?.text ?? dept.filed);
  const floorRow = dept.floor !== "Ground floor" ? h("div", h("b", `${dept.floor.toUpperCase()}: ${N.FLOOR[dept.floor]!.ask.label}. `), N.FLOOR[dept.floor]!.ask.text) : null;
  const deptRow = h("div", `${dept.floor}, card of ${N.cardOf(dept)} boxes. Department head: ${dept.head}. ${ctx.when()}. One department a floor each week; the next takes its place on Monday.`);
  const resRow = dept.id === "secretary" ? h("div", h("b", "THE RESOLUTION. "), N.resolutionLine(ctx)) : null;
  sheet.append(knownRow);
  if (floorRow) sheet.append(floorRow);
  sheet.append(deptRow);
  if (resRow) sheet.append(resRow);
  sheet.append(h("h4", "The department"), plan(),
    h("div", sr.open ? "The strongroom is open already." : `Strongroom, room 6. Its seal needs the room's time clock punched, a stamp, and two signatures; alone, a second stamp stands for the second signature. Wage packet ${E.cr(sr.wage)} to the names on the finished seal. ${sr.brute.cut === undefined ? "It is sealed with the Company press and no saw will open it." : `Otherwise saw it, ${E.num(sr.brute.cut - sr.cuts, "cut")}, and the packet pays nobody.`}`,
      prize ? ` The prize, the ${prize.name}, goes on your mantelpiece at ${E.cr(prize.value)}: both hands, and it has to be walked out.` : ""),
    h("div", `The ${N.SAFE}, room 6, by the window. Its seal wants two signatures, two names on the gatehouse docket: no stamp stands for one and no tool opens it, so you cannot open it alone. It holds two reels of punch tape and a wage packet for the two names.`));
  full.push(h("h4", "Filed here"), h("div", dept.filed), h("div", dept.gen.forms.map((k) => `${E.FORMS[k]}: stamped at the head's desk in the back office (a beat and a stamp) and brought out, it is a memo. ${N.MEMO[k].title}: ${N.MEMO[k].does}`).join(" ")));
  const rounds: HTMLElement[] = [];
  s.rooms.forEach((r, j) => { for (const m of E.liveMachines(r)) rounds.push(h("tr", h("td", `Room ${j}`), h("td", m.name), h("td", M_DOES[m.kind]), h("td", E.knownRound(s, j, m).map((k, c) => `${c + 1} ${k === null ? "?" : r.spots[k]}`).join(", ")))); });
  const posted = rounds.length > 0 && s.rooms.some((r, j) => E.liveMachines(r).some((m) => E.knownRound(s, j, m).some((k) => k !== null)));
  full.push(h("h4", posted ? "The rounds, as posted for this shift" : "The rounds: none posted on this floor"),
    h("div", `${relief ? "The night watchman walks from the back office out to the second landing and back, a room a tick, and does not sit down." : `The night watchman walks from the back office out to his cubby by the lift and back, a room a tick. ${s.noRest ? "He is doubling his round and does not sit down." : "He sits two ticks in the cubby."}`} A loud noise brings him to listen for ${E.num(s.listen ?? 1, "tick")}. In a room with you his torch falls on one spot a beat. His book hangs on each landing: read, it shows where his torch will fall before you plan.`),
    h("div.ofc-scroll", h("table", h("thead", h("tr", h("th", "Room"), h("th", "Machine"), h("th", "At your spot it"), h("th", "Spot on beat 1, 2, 3"))), h("tbody", rounds))),
    h("div", "A loud noise holds every unit in the room back a beat, and what was posted for that room is then out of date until its record is read again."));
  full.push(h("h4", "This shift"), ...N.conditions(ctx, dept).filter((c) => !(c.on && known && c.label === known.label)).map((c) => h("div", `${c.on ? "[x]" : "[ ]"} ${c.label}: ${c.text}`)));
  full.push(h("h4", "The walk"), h("div", `The clock on the second landing adds ${E.clockAddsOf(s)} boxes, once. Straight to the back office and out by the ${out9 === 9 ? "second landing" : "one lift"} is ${out9} walks, which leaves ${N.cardOf(dept) + E.clockAddsOf(s) - out9} turns: every detour comes out of those. On a full card the watchman leaves his round and comes for you, a room a tick. Shown out, you keep wage packets and what you sent up a tube, and nothing you carry. The whistle shows out anyone still inside.`));
  full.push(h("h4", "What it costs, and what it pays"),
    h("div", `${E.CH_IN} charge to clock in, ${E.CH_ROOM} for each room you have not been in, ${E.CH_AGAIN} for each turn after the first in a room. A turn of only hiding costs nothing. Walking costs no charge in a room you have been in.`),
    h("div", `Left open, ${N.visitBox(ctx)} would have been paid the best waybill at the call, never under 40 cr. What a visit pays is mostly what you keep. Each reel of punch tape brought out is 1 punch tape, and a strongroom opened is 2 more and your name in the Register, once a department an era. Furniture and the prize go on your mantelpiece; the hatch does not buy them. Paper and small things are bought at the hatch, and every figure on this sheet and in the rooms is what the hatch pays. A careful visit alone is credited ${N.TYPICAL.credits[0]} to ${N.TYPICAL.credits[1]} cr${firstVisit ? ", and a first visit less" : ""}.`));
  el.append(clockPanel);
  if (hallEl) el.append(hallEl);
  if (short) el.append(h(`div.ofc-sheet.ofc-folded${fresh ? ".ofc-fresh" : ""}`, keptFold("Tonight's department", [sheet]), keptFold("The full sheet", full), keptFold("Other floors", [doors])));
  else { sheet.append(...full.filter((x): x is HTMLElement => !!x)); el.append(sheet); }

  const side: HTMLElement[] = [];
  if (S.outTray.length || S.posted.length) {
    side.push(panel("Out-tray", S.outTray.length ? S.outTray.map((f, i) => h("div", h("div.row", h("span", `${E.FORMS[f.kind]}, stamped in ${f.from}. `), tag(N.MEMO[f.kind].title), button(memoOpen === i ? "Not now" : "Post it", () => { memoOpen = memoOpen === i ? -1 : i; ctx.redraw(); })),
      note(N.MEMO[f.kind].does),
      memoOpen === i ? (N.memoTargets(ctx, f.kind).length ? h("div.ofc-acts", N.memoTargets(ctx, f.kind).map((t) => button(t.label, () => { const d = N.postMemo(ctx, i, t); toast(d.text[0]!, d.ok ? "good" : "bad"); memoOpen = -1; ctx.redraw(); })))
        : note("No main is open to the town yet, so there is nothing for the order to hold. It keeps in the out-tray until a resident throws the inset on Level 3.")) : null))
      : S.posted.length ? null : note("A form stamped at a department head's desk and brought out lands here."),
    S.posted.length ? [h("div.ofc-lab", "Posted"), S.posted.slice(-4).map((m) => h("div", { style: { font: "12.5px var(--mono)", marginBottom: "4px" } }, `${N.MEMO[m.kind].title}: ${m.target} (${ctx.when(m.shift)}).`, m.seen ? h("div", m.seen) : null))] : null));
  }
  const papers: HTMLElement[] = [];
  papers.push(panel("Pending files", note("Unfinished business of clerks no longer with the Company. A closed file puts up a plaque in town and releases one article for the mantelpiece."),
    h("div.ofc-line", "A record: any paper brought out of the department named, up a tube or by the lift, a form too. A stamp: a seal finished there with all it asks for and your name on it, never one sawn or forced."),
    N.fileStatus(ctx).map((f) => h("div", { style: { marginBottom: "8px" } },
      h("div", h("b", `${f.file.ref}. ${f.file.title}. `), f.closed ? tag("closed", "good") : tag("pending")),
      h("div", { style: { font: "12.5px var(--mono)" } }, f.file.body),
      f.needs.map((n) => h("div", { style: { font: "12.5px var(--mono)" } }, `${n.have ? "[x]" : "[ ]"} ${n.text}${n.have ? (n.by ? `: ${n.by === pl.name ? "yours" : n.by}` : "") : n.tonight ? ": open this week" : ": not open this week"}`)),
      f.closed ? h("div", { style: { font: "12.5px var(--mono)" } }, `Plaque: ${f.file.plaque}`) : null))));
  const mn = N.minutes(ctx), bf = N.floors(ctx)[4]!;
  papers.push(panel("The Minutes", note(`The Minutes of the last Board were left a folio to a department: room 5 of each, in the desks. Brought out by the tube or the lift, a folio is the town's. With all ${N.MINUTES.length} in, the Board floor opens without waiting for the Audit.`),
    N.MINUTES.map((id) => { const got = mn.have.find((x) => x.dept.id === id), d = N.deptById(id);
      return h("div", { style: { font: "12.5px var(--mono)" } }, `${got ? "[x]" : "[ ]"} ${d.name}, ${d.floor.toLowerCase()}${got ? `: ${got.who === pl.name ? "yours" : got.who}` : open.some((o) => o.id === id) ? ": open this week" : ""}`); }),
    h("div", { style: { font: "12.5px var(--mono)", marginTop: "6px" } }, bf.open ? `The Board floor is open. ${N.resolutionLine(ctx)}` : `${mn.have.length} of ${N.MINUTES.length} in. The Board floor is shut.`)));
  const yours: HTMLElement[] = [];
  const mine = pl.articles.filter((a) => a.id.startsWith("ofc-"));
  if (mine.length) yours.push(panel("On the mantelpiece, from the Offices", note("Articles are kept, through the Audit as well. The hatch buys paper, not articles."),
    mine.slice(-8).map((a) => h("div", { style: { font: "12.5px var(--mono)", marginBottom: "3px" } }, a.docket))));
  const callers = panel("Other visits", S.callers.length ? S.callers.slice(-6).reverse().map((c) => h("div", { style: { font: "12.5px var(--mono)", marginBottom: "4px" } }, `${ctx.when(c.shift).split(", ").slice(1).join(", ")}: ${c.text}`)) : note("Nobody else has called yet. A neighbour who looks in at night may call, a clerk most times, and each visit is listed here."));
// Three columns, so the panel's narrow width never cuts the last one off.
  if (S.history.length) yours.push(panel("Your visits", h("div.tbl-wrap.ofc-visits", table(["When", "Brought out", "Cost"], S.history.slice(-6).reverse().map((v) => [
    h("div", h("div", ctx.when(v.shift).split(", ").slice(1).join(", ")), h("div", N.deptById(v.dept).name)),
    h("div", h("div", `${v.credits ?? 0} cr`), h("div", `${v.tape ?? 0} tape, ${v.kept ?? 0} kept`)),
    h("div", h("div", `${v.charge} charge`), v.shownOut ? tag("shown out", "bad") : tag("walked out", "good"))])))));
  if (fresh) {
    // Before a first visit nothing here is the newcomer's to act on: the out-tray, the signatures and the town's papers are one row.
    el.append(h("div.ofc-folded.ofc-dark", keptFold("Other papers", [sigs, side.length ? h("div.grid", side) : null, h("div.grid", papers, callers, ...yours)])));
  } else if (short) {
    // What a newcomer can act on stays open (the out-tray); the town's papers and the other callers are one closed row each.
    if (side.length) el.append(h("div.grid", side));
    el.append(h("div.ofc-folded.ofc-dark", keptFold("The town's papers", [h("div.grid", papers)]), keptFold("Other visits", [h("div.grid", callers, ...yours)])));
  } else el.append(h("div.grid", [...side, ...papers, ...yours, callers]));
}

// ---- after: the debrief

function debrief(el: HTMLElement, ctx: Ctx, d: N.Debrief): void {
  const S = N.sl(ctx), dept = N.deptById(d.dept), kept = d.items.filter((it) => it.fate === "kept").length;
  el.append(h("h2", "The Offices"));
  // The Offices open on this until it is signed: say what it is, and give the one way on.
  const when = d.shift === ctx.state.clock.shift ? "the visit you have just made" : `your visit of ${ctx.when(d.shift).split(", ").slice(1).join(", ")}`;
  el.append(h("div.ofc-banner", { style: { display: "flex", flexWrap: "wrap", gap: "8px 14px", alignItems: "center" } },
    h("span", `This is the gatehouse docket for ${when}. The next briefing sheet is issued when it is signed.`),
    button("Sign the docket and go to the briefing sheet", () => { S.debrief = null; ctx.redraw(); }, { tone: "go" })));
  const sheet = h("div.ofc-sheet");
  sheet.append(h("h3", `Gatehouse docket: ${dept.name}`, h("span.stamp", d.shownOut ? "SHOWN OUT" : "PASSED OUT")),
    h("div", `${ctx.when(d.shift)}. You ${d.shownOut ? "were " : ""}${d.how}. ${d.shownOut ? "Wage packets and what went up the tube are yours. What you carried stayed in the building." : "Everything you carried is yours."}`));
  const rows = d.items.map((it) => h("tr", h("td", it.name), h("td", it.via === "tube" ? "up the tube" : "walked out"), h("td", it.fate === "sold" ? "bought in at the hatch" : it.fate === "kept" ? "to your mantelpiece" : "to your out-tray"), h("td.num", it.fate === "sold" ? String(it.value) : "")));
  if (d.wages) rows.push(h("tr", h("td", "wage packets"), h("td", "paid on the seal"), h("td", "credited"), h("td.num", String(d.wages))));
  sheet.append(h("h4", "Brought out"), d.items.length || d.wages ? h("table", h("thead", h("tr", h("th", "Article"), h("th", "How"), h("th", "Disposal"), h("th.num", "Credited"))), h("tbody", rows, h("tr", h("th", "Total"), h("th"), h("th"), h("th.num", `${d.credits} cr`)))) : h("div", "Nothing."));
  // The second signature first: what the neighbour's name did, the safe or the seal it opened (ruling R2).
  if (d.two) sheet.append(h("h4", "Two signatures"), h("div", d.two));
  const pt = d.partner;
  if (pt && pt.credits !== undefined) sheet.append(h("h4", "What each of you took"),
    h("div", `You: ${N.homeText({ credits: d.credits, tape: d.tape, kept })}.`),
    h("div", `${pt.name}: ${pt.how ?? "left"}, with ${N.homeText({ credits: pt.credits, tape: pt.tape ?? 0, kept: pt.kept ?? 0 })}, into ${pt.name}'s own purse and onto ${pt.name}'s own mantelpiece.`
      + (pt.items?.length ? ` Brought out: ${pt.items.join(", ")}.` : "") + (pt.share ? ` Of that, ${pt.share} cr was ${pt.name}'s share of the wage packets.` : "")
      + ` ${pt.name}'s card shows ${pt.charge ?? 0} charge, ${pt.name}'s own tally: none of it was yours.`));
  if (d.advice?.length) sheet.append(h("h4", "Another time"), ...d.advice.map((a, i) => h("div", `${i + 1}. ${a}`)));
  if (d.files?.length) sheet.append(h("h4", "The town's papers: pending files, the Minutes, the resolution"), ...d.files.map((a) => h("div", a)));
  if (d.fell.length) sheet.append(h("h4", "Left on the floor"), h("div", d.fell.map((a) => `${a.name} (${E.cr(a.value)})`).join(", ") + `: ${E.cr(d.fell.reduce((n, a) => n + a.value, 0))} that stayed behind.`));
  if (d.put?.length) sheet.append(h("h4", "Put down to make room"), h("div", d.put.map((a) => `${a.name} (${E.cr(a.value)})`).join(", ") + ": left in the building by choice, for what was worth more."));
  sheet.append(h("h4", "What it paid"),
    h("div", `${N.homeText({ credits: d.credits, tape: d.tape, kept })}.` + (d.memos.length ? ` ${E.num(d.memos.length, "stamped form")} in the out-tray.` : "")),
    ...d.register.map((r) => h("div", `Entered in the Register: ${r}.`)),
    ...d.memos.map((k) => h("div", `${E.FORMS[k]} is in your out-tray. ${N.MEMO[k].title}: ${N.MEMO[k].does} ${N.MEMO_WHERE[k]} Post it from the out-tray on the briefing sheet: it goes on every board under your Branch, once.`)),
    h("h4", "What it cost"),
    h("div", `${d.charge} charge: ${E.CH_IN} to clock in, the rest on rooms and further turns. Your machine came in with you, so the box on your day sheet for the next whistle went with the visit.`),
    h("div", `Time card: ${E.num(d.turns, "box")} on turns, ${d.walks} on walking, ${d.boxesLeft} unused.`));
  el.append(sheet, panel("The night book", logPanel(S.log)));
}

export function mountOffices(host: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  style();
  // Everything the Offices draw sits in one box of their own, so their styles reach no other place.
  const el = h("div.ofc-root");
  host.append(el);
  const S = N.sl(ctx);
  // The demo states pay out, so they are set up only on an unsaved ?fresh visit (screenshots), never in a saved game.
  const demoOk = /[?&]fresh/.test(location.search);
  if (sub === "demo-out" && demoOk) N.demoOut(ctx);
  if (sub === "demo-two" && demoOk) N.demoTwo(ctx);
  if (sub === "pair-demo" && demoOk && !S.inside) {
    N.demoPair(ctx);
    const p0 = N.me(ctx);
    if (p0) {
      draftKey = `${S.night!.shift}:${p0.room}:${p0.turns}:${p0.walks}:${p0.overWalks}`;
      draft = { me: [["operate", "time clock"], ["sign", "strongroom"], ["search", "director's desk"]], bot: [1, "hold", "floor polisher"], botBeat: null };
      sel = 2;
    }
  }
  if (sub === "demo" && demoOk && !S.inside) {
    N.demo(ctx);
    const p0 = N.me(ctx);
    if (p0) {
      const room = S.night!.visit.rooms[p0.room]!;
      draftKey = `${S.night!.shift}:${p0.room}:${p0.turns}:${p0.walks}:${p0.overWalks}`;
      draft = { me: [["operate", "time clock"], ["search", "director's desk"], ["hide", room.cover[0]?.name ?? null]], bot: [1, "hold", "floor polisher"], botBeat: null };
      sel = 2;
    }
  }
  const p = N.me(ctx);
  if (p && S.night) return visitScreen(el, ctx, S.night.visit, p);
  if (S.debrief) { debrief(el, ctx, S.debrief); return; }
  briefing(el, ctx, sub);
}
