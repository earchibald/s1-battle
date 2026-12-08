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
.ofc-list { display: none; }
.ofc-lhead { display: flex; flex-direction: column; gap: 2px; font: 12px/1.4 var(--mono); color: var(--dim); margin-bottom: 6px; }
.ofc-lhead b { font: 15px var(--head); color: var(--ink); letter-spacing: 0.06em; } .ofc-lhead .bad { color: var(--red); } .ofc-lhead .torchl { color: #f0d36a; }
.ofc-lcols { display: flex; justify-content: space-between; font: 11px var(--mono); color: var(--dim); text-transform: uppercase; letter-spacing: 0.06em; margin: 2px 0 3px; }
.ofc-lspot { border: 1px solid var(--line); border-radius: 4px; background: #1b332c; padding: 5px 6px 6px; margin-bottom: 5px; }
.ofc-lspot.here { border-color: var(--amber); }
.ofc-lname { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
.ofc-lstand { font: 600 12px var(--mono); letter-spacing: 0.08em; color: var(--dim); background: none; border: 1px dashed #3c5a4e; border-radius: 3px; padding: 6px 8px; cursor: pointer; min-height: 32px; }
.ofc-lspot.here .ofc-lstand { color: var(--amber); }
.ofc-lname .who, .ofc-lcell { display: flex; flex-wrap: wrap; gap: 3px; }
.ofc-lname .who span, .ofc-lcell span:not(.n) { font: 600 11px/1.3 var(--mono); padding: 1px 5px; border-radius: 8px; }
.ofc-list .you { background: #f0b63a; color: #1b1405; } .ofc-list .you.bad { background: var(--red); color: #fff; } .ofc-list .pal { background: #6fb7e6; color: #1b1405; }
.ofc-list .tnd { background: #3f8a6d; color: #e6eee3; } .ofc-list .torch { background: #f0d36a; color: #1b1405; }
.ofc-list .mach { background: #2b2140; color: #e6dcfa; border: 1px solid #b58cf0; } .ofc-list .mach.guess { opacity: 0.7; border-style: dashed; } .ofc-list .mach.held { border-color: var(--good); }
.ofc-list .unsure { border: 1px dashed var(--amber); color: var(--amber); }
.ofc-lthings { display: flex; flex-direction: column; gap: 3px; margin: 5px 0; }
.ofc-lthing { display: flex; flex-direction: column; align-items: flex-start; text-align: left; background: #10231d; border: 1px solid #3c5a4e; border-radius: 3px; padding: 4px 7px; font: 12px/1.35 var(--mono); color: var(--ink); cursor: pointer; width: 100%; }
.ofc-lthing.cover { border: 1px dashed #f0b63a; } .ofc-lthing.cover.in { background: #2a2a12; }
.ofc-lthing b { font-weight: 600; } .ofc-lthing .l-s { color: var(--dim); } .ofc-lthing .l-amb { color: var(--amber); } .ofc-lthing .l-good { color: var(--good); }
.ofc-lbeats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; margin-top: 4px; }
.ofc-lcell { align-content: flex-start; min-height: 30px; border: 1px solid #2c463c; border-radius: 3px; padding: 3px; background: #132720; cursor: pointer; }
.ofc-lcell .n { font: 11px var(--mono); color: var(--dim); width: 100%; }
.ofc-lcell.sel { border-color: var(--ink); } .ofc-lcell.sel .n { color: var(--amber); } .ofc-lcell.torch { background: rgba(240,211,106,0.18); } .ofc-lcell.bad { border: 2px solid var(--red); }
.ofc-llegend { font: 11.5px/1.45 var(--mono); color: var(--dim); margin: 4px 0 10px; } .ofc-llegend .mach { font-size: 11px; padding: 0 4px; border-radius: 6px; }
@media (max-width: 700px) {
  .ofc-svg.ofc-dept { display: none; }
  .ofc-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin-bottom: 10px; }
  .ofc-roomwrap { display: none; }
  .ofc-list { display: block; background: #0e1e19; border: 1px solid var(--line); border-radius: 5px; padding: 8px 7px 2px; margin: 4px 0 10px; }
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
function style(): void {
  if (document.getElementById("ofc-style")) return;
  const st = document.createElement("style");
  st.id = "ofc-style"; st.textContent = CSS;
  document.head.append(st);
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
    if (blind.includes(st.spot) && !(bot && bot[0] === c && (bot[1] === "hold" || (bot[1] === "shield" && (bot[2] ?? p.name) === p.name)))) out.push({ text: "a machine may be here: its round is not known", bad: false, unsure: true });
    return out;
  });
}
const actText = (a: Act, room: Room, p: Person): string => {
  const [v, tg] = a, named = tg && tg.startsWith("#") ? (E.findNamed([...room.floor, ...E.carried(p)], tg)?.name ?? "it") : tg;
  if (v === "stay") return tg ? `stand at the ${tg}` : "stand where you are";
  if (v === "hide") return tg ? `hide: ${tg}` : "hide";
  if (v === "operate") return "punch the time clock";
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
        if (t.wants.includes("two") && !t.sigs.includes(p.name) && t.sigs.length < 2) add(`sign ${t.name}`, ["sign", t.name], t.pair ? (t.sigs.length ? `${t.sigs[0]}'s signature is on it: yours opens it` : q ? `${q.name} signs it beside you` : "it wants a second caller's signature as well") : q && !t.sigs.includes(q.name) ? `your signature; ${q.name} signs it beside you` : "your signature on the seal");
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
    if (E.liveMachines(room).length) out.push(`The ${p.tender.name}'s lamp (${lamp}) does not show which machine is running rough on this visit; that takes lamp ${E.LAMP_ROUGH}. Any machine here may be one spot off its posted round on one beat of the turn, so a spot next to a machine is a risk.`);
    return out;
  }
  if (room.rough && E.liveMachines(room).some((m) => m.name === room.rough)) {
    out.push(`RUNNING ROUGH THIS TURN: the ${room.rough} in this room, ringed on the plan. On one beat of the three it will be one spot to either side of its posted round. Keep two spots clear of it on every beat, or be in cover. The tender can hold it or shield you for one beat only.`);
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
  for (const name of E.shieldable(s, p)) add({ label: name === p.name ? "shield you" : `shield ${name}`, verb: "shield", target: name, hint: name === p.name ? plating : `takes a knock meant for ${name}; ${plating}`, hopeless: t.took >= t.plating });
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

// ---- the room: a floor, and a timetable of three beats

/** One thing standing at a spot, as the room prints it: its lines (text, class, and whether a long one may wrap), the act a press pencils in, and a tip. */
interface SpotThing { kind: "box" | "read" | "clock" | "floor"; open?: boolean; lines: [string, string, boolean][]; act: Act; tip: string }
function spotThings(s: Visit, p: Person, idx: number, sp: number): SpotThing[] {
  const room = s.rooms[idx]!, out: SpotThing[] = [];
  for (const t of room.things) {
    if (t.t === "machine" || t.spot !== sp) continue;
    if (t.t === "box") {
      const left = t.layers.length - t.searched;
      const lines: [string, string, boolean][] = [[t.name, "ofc-t", false]];
      if (!t.open) {
        const need = E.missing(s, idx, t).map((m) => (m.startsWith("this room") ? "clock" : m.startsWith("two") ? `signatures ${t.sigs.length}/2` : "stamp"));
        lines.push([`SEALED: needs ${need.join(", ")}`, "ofc-amb", true]);
        const alt = [t.brute.cut !== undefined ? `saw ${t.cuts}/${t.brute.cut}` : "", t.brute.force !== undefined ? `force ${t.brute.force}` : ""].filter(Boolean).join(", ");
        lines.push([`${t.wage ? `wage packet ${E.cr(t.wage)}; ` : ""}${t.pair ? (t.sigs.length ? `${t.sigs[0] === p.name ? "you have" : `${t.sigs[0]} has`} signed: one more name opens it` : "two callers only") : alt ? `or ${alt}` : "no tool opens it"}`, "ofc-s", true]);
      } else lines.push([left > 0 ? `${E.num(left, "drawer")} to search` : "empty", left > 0 ? "ofc-good" : "ofc-s", false]);
      const act: Act = !t.open && t.wants.includes("two") && !t.sigs.includes(p.name) ? ["sign", t.name] : ["search", t.name];
      out.push({ kind: "box", open: t.open, lines, act, tip: `${act[0]} the ${t.name}` });
    } else if (t.t === "read") out.push({ kind: "read", lines: [[t.name, "ofc-t", false], [`${t.of}'s round${t.read ? ", read" : ""}`, "ofc-s", false]], act: ["read", t.name], tip: `Read the ${t.name}` });
    else out.push({ kind: "clock", lines: [["time clock", "ofc-t", false], [t.punched.length ? "punched" : "not punched", t.punched.length ? "ofc-good" : "ofc-amb", false]], act: ["operate", t.name], tip: "Punch the time clock" });
  }
  for (const a of room.floor.filter((f) => (f.spot ?? 1) === sp)) out.push({ kind: "floor", lines: [[E.worth(a), "ofc-good", false], ["on the floor", "ofc-s", false]], act: ["take", `#${a.id}`], tip: `Take ${a.name}` });
  return out;
}
/** Who and what stands on each spot on each beat, for the room drawn as a list: the same reckoning the drawing makes. */
interface BeatCell { text: string; cls: string; col?: string }
function beatCells(s: Visit, p: Person, steps: Step[], hz: Hazard[][], bot: BotAct | null, mate: { q: Person; steps: Step[] | null } | null): BeatCell[][][] {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
  const cells: BeatCell[][][] = room.spots.map(() => [[], [], []]);
  const at = (sp: number, c: number, x: BeatCell) => { if (sp >= 0 && sp < n) cells[sp]![c]!.push(x); };
  const wm = E.wmIn(s, idx) && s.book ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  const prior: Record<string, number[]> = { "mail cart": [0, 1, 2], "floor polisher": room.kind === "back office" ? [1, 2] : [1, 2, 3], shredder: [2, 3], "franking machine": [1, 2], commissionaire: [3, 4] };
  for (let c = 0; c < 3; c++) {
    const st = steps[c]!, bad = hz[c]!.some((z) => z.bad);
    at(st.spot, c, { text: st.cover && !st.entering ? "YOU, hid" : "YOU", cls: bad ? "you bad" : "you" });
    if (bot && bot[0] === c && bot[1] !== "hold") at(st.spot, c, { text: "tender", cls: "tnd" });
    const ms = mate?.steps?.[c];
    if (mate && ms) at(ms.spot, c, { text: `${mate.q.name.split(" ")[0]}${ms.cover && !ms.entering ? ", hid" : ""}`, cls: "pal" });
    if (wm) at(wm[c]!, c, { text: "TORCH", cls: "torch" });
    let blind: number[] = [];
    try { blind = blindSpots(s, idx, c); } catch { blind = []; }
    for (const sp of blind) at(sp, c, { text: "machine?", cls: "unsure" });
  }
  for (const m of E.liveMachines(room)) {
    const k = E.knownRound(s, idx, m), rough = room.rough === m.name && E.lampIn(s, idx) >= E.LAMP_ROUGH;
    for (let c = 0; c < 3; c++) {
      const held = bot !== null && bot[0] === c && bot[1] === "hold" && bot[2] === m.name;
      if (k[c] === null) { if (m.kind !== "knock") for (const sp of new Set(prior[m.name] ?? [])) at(sp, c, { text: `${m.name}?`, cls: "mach guess", col: M_COL[m.name] }); continue; }
      at(k[c]!, c, { text: `${m.name}${held ? ", HELD" : rough ? ", rough" : ""}`, cls: `mach${held ? " held" : ""}`, col: held ? undefined : M_COL[m.name] });
    }
  }
  return cells;
}
/**
 * The room for a narrow screen: its spots top to bottom, each with what stands there and three cells for the beats saying who
 * and what is on that spot on beat 1, 2 and 3. The same presses as the drawing: a thing pencils in its act, a spot's name
 * pencils in standing there, a cell picks its beat.
 */
function roomList(s: Visit, p: Person, steps: Step[], hz: Hazard[][], bot: BotAct | null, pick: (a: Act) => void, pickBeat: (c: number) => void, mate: { q: Person; steps: Step[] | null } | null): HTMLElement {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length, wmHere = E.wmIn(s, idx);
  const cells = beatCells(s, p, steps, hz, bot, mate);
  const shut = room.door !== null && !E.hasKey(s, idx);
  const ways = [room.back !== null ? `Back to room ${room.back} by the door.` : "The lift is by the door.",
    room.exits.includes(7) ? "The store, room 7, is off the aisle." : "",
    room.exits.some((j) => j !== 7) ? (shut ? `Far door SHUT, force ${room.door!.force}.` : room.door ? "Far door: key on your ring." : "Far door open.") : ""].filter(Boolean).join(" ");
  const head = h("div.ofc-lhead", h("b", `ROOM ${idx}  ${room.name.toUpperCase()}`),
    room.dark && E.lampIn(s, idx) < 1 ? h("span.bad", "DARK: nothing can be read") : null,
    h("span", ways),
    wmHere ? h("span.torchl", s.book ? "THE WATCHMAN is in the doorway. TORCH marks the spot his torch falls on each beat." : s.noBook ? "THE WATCHMAN is here. Where his torch falls is not known: he keeps no book." : "THE WATCHMAN is here. Where his torch falls is not known: his book is on a landing.") : null);
  const rows = room.spots.map((name, sp) => {
    const here = p.spot === sp, qHere = mate && mate.q.spot === sp;
    const things = spotThings(s, p, idx, sp).map((t) => {
      const b = h("button.ofc-lthing", { type: "button", title: t.tip, onclick: () => pick(t.act) }, t.lines.map(([l, cls], i) => h(`span.${cls.replace("ofc-", "l-")}`, i === 0 ? h("b", l) : l)));
      return b;
    });
    const covers = room.cover.filter((cv) => cv.spot === sp).map((cv) => h(`button.ofc-lthing.cover${p.cover === cv.name ? ".in" : ""}`, { type: "button", title: `Hide in the ${cv.name}`, onclick: () => pick(["hide", cv.name]) },
      h("span.l-amb", h("b", `COVER: ${cv.name}`)), p.cover === cv.name ? h("span.l-s", "you are in it") : null));
    const now = [here ? h("span.you", p.cover ? "YOU, hid" : "YOU") : null, here ? h("span.tnd", "tender") : null, qHere ? h("span.pal", mate!.q.name.split(" ")[0]!) : null].filter(Boolean);
    const beats = h("div.ofc-lbeats", [0, 1, 2].map((c) => {
      const xs = cells[sp]![c]!, torch = xs.some((x) => x.cls === "torch"), bad = xs.some((x) => x.cls === "you bad");
      return h(`div.ofc-lcell${sel === c ? ".sel" : ""}${torch ? ".torch" : ""}${bad ? ".bad" : ""}`, { onclick: () => pickBeat(c), title: `Beat ${c + 1}` },
        h("span.n", String(c + 1)), xs.map((x) => h(`span.${x.cls.replace(/ /g, ".")}`, x.col ? { style: { borderColor: x.col } } : {}, x.text)));
    }));
    return h(`div.ofc-lspot${here ? ".here" : ""}`,
      h("div.ofc-lname", h("button.ofc-lstand", { type: "button", title: `Stand at the ${name}`, onclick: () => pick(["stay", name]) }, name.toUpperCase()), now.length ? h("span.who", now) : null),
      things.length || covers.length ? h("div.ofc-lthings", things, covers) : null, beats);
  });
  const ms = E.liveMachines(room);
  const legend = h("div.ofc-llegend", ms.length ? ms.map((m) => h("div", h("span.mach", m.name), `: ${M_DOES[m.kind]} (push ${m.push})`)) : "No machine works this room.",
    h("div", "Each spot's three cells are beats 1, 2 and 3. Press a cell to choose that beat, a thing to pencil in its act."));
  return h("div.ofc-list", { "aria-label": `The ${room.name}, spot by spot` }, head, h("div.ofc-lcols", h("span", "Spot, and what stands there"), h("span", `${n} spots`)), rows, legend);
}

function roomPlan(s: Visit, p: Person, steps: Step[], hz: Hazard[][], bot: BotAct | null, pick: (a: Act) => void, pickBeat: (c: number) => void, mate: { q: Person; steps: Step[] | null } | null = null): SVGElement {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
  const W = 860, gx = 62, fw = W - gx - 30, sw = fw / n, fy = 30, fh = 200, ly = fy + fh + 26, lh = 54;
  const chars = Math.floor((sw - 30) / 6.7);
  const wrap = (text: string): string[] => { const out: string[] = []; let cur = ""; for (const w of text.split(" ")) { if (cur && (cur + " " + w).length > chars) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; } if (cur) out.push(cur); return out; };
  const svg = sv("svg", { class: "ofc-svg ofc-roomsvg", viewBox: `0 0 ${W} ${ly + 3 * (lh + 4) + 24}`, role: "img", "aria-label": `Plan of the ${room.name}: its spots, fittings and cover, and where each machine, the torch and you will be on each of the three beats` }, arrowDefs());
  const wm = E.wmIn(s, idx) ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  const cx = (sp: number) => gx + (sp + 0.5) * sw;
  svg.append(txt(gx, 18, `ROOM ${idx}  ${room.name.toUpperCase()}`, "ofc-hd"), txt(W - 26, 18, room.dark && E.lampIn(s, idx) < 1 ? "DARK: nothing can be read" : "", "ofc-red", { "text-anchor": "end" }));
  // Walls and doors.
  svg.append(sv("rect", { x: gx - 6, y: fy - 6, width: fw + 12, height: fh + 12, fill: "none", stroke: "#e6eee3", "stroke-width": 3 }));
  if (room.back !== null) svg.append(sv("rect", { x: gx - 9, y: fy + fh - 58, width: 6, height: 44, fill: "#0e1e19" }), txt(gx - 14, fy + fh - 30, `room ${room.back}`, "ofc-s", { "text-anchor": "end" }), txt(gx - 14, fy + fh - 42, "back to", "ofc-s", { "text-anchor": "end" }));
  else svg.append(txt(gx - 14, fy + fh - 30, "LIFT", "ofc-s", { "text-anchor": "end" }));
  for (const j of room.exits) {
    if (j === 7) { svg.append(sv("rect", { x: cx(1) - 24, y: fy + fh + 3, width: 48, height: 6, fill: "#0e1e19" }), txt(cx(1) + 30, fy + fh + 16, "store, room 7", "ofc-s")); continue; }
    const shut = room.door !== null && !E.hasKey(s, idx);
    svg.append(sv("rect", { x: gx + fw + 3, y: fy + fh - 58, width: 6, height: 44, fill: shut ? "#e2694f" : "#0e1e19" }));
    svg.append(txt(W - 2, fy + fh - 64, shut ? "SHUT" : room.door ? "key" : "", shut ? "ofc-red" : "ofc-good", { "text-anchor": "end" }));
    if (shut) svg.append(txt(W - 2, fy + fh - 4, `f.${room.door!.force}`, "ofc-s", { "text-anchor": "end" }));
  }
  // The torch cone on the floor, beat 1 strongest.
  if (wm) {
    const ox = gx - 22, oy = fy + 22;
    if (s.book) [2, 1, 0].forEach((c) => {
      const tx = cx(wm[c]!), half = sw * 0.42;
      svg.append(sv("path", { d: `M${ox} ${oy} L${tx - half} ${fy + fh - 4} L${tx + half} ${fy + fh - 4} Z`, fill: "#f0d36a", opacity: c === 0 ? 0.28 : 0.07 }));
      // Under the spot's name, clear of the things listed and of the tokens at the foot of the floor.
      if (c === 0) svg.append(txt(gx + wm[0]! * sw + 6, fy + 27, "TORCH, BEAT 1", "ofc-s", { fill: "#f0d36a" }));
    });
  }
  // Spots and what stands at each.
  room.spots.forEach((name, sp) => {
    const x = gx + sp * sw;
    const g = sv("g", { onclick: () => pick(["stay", name]) }, sv("rect", { x, y: fy, width: sw, height: fh, class: "ofc-tile", "fill-opacity": wm ? 0.55 : 1 }));
    g.append(sv("title", {}, `Stand at the ${name}`));
    svg.append(g, txt(x + 6, fy + 14, name.toUpperCase(), "ofc-dim"));
    let y = fy + 42;
    for (const t of spotThings(s, p, idx, sp)) {
      const lines = t.lines.flatMap(([l, cls, w]) => (w ? wrap(l) : [l]).map((x) => [x, cls] as const));
      const hgt = lines.length * 12 + 6;
      const gi = sv("g", { onclick: () => pick(t.act) }, sv("rect", { x: x + 4, y: y - 11, width: sw - 8, height: hgt, rx: 2, fill: "#10231d", stroke: "#3c5a4e" }), sv("title", {}, t.tip));
      gi.append(t.kind === "box" ? sv("g", {}, sv("rect", { x: x + 8, y: y - 8, width: 12, height: 14, fill: t.open ? "#3f8a6d" : "#8a6a2a", stroke: "#e6eee3" }), sv("line", { x1: x + 8, y1: y - 1, x2: x + 20, y2: y - 1, stroke: "#e6eee3" }))
        : t.kind === "read" ? sv("path", { d: `M${x + 8} ${y - 8} h10 v12 h-10 z M${x + 11} ${y - 4} h4 M${x + 11} ${y - 1} h4`, fill: "#efe9d6", stroke: "#1d2a25" })
        : t.kind === "clock" ? sv("g", {}, sv("circle", { cx: x + 14, cy: y - 2, r: 6.5, fill: "#efe9d6", stroke: "#1d2a25" }), sv("path", { d: `M${x + 14} ${y - 2} v-4 M${x + 14} ${y - 2} h3`, stroke: "#1d2a25" }))
        : sv("path", { d: `M${x + 14} ${y - 9} l6 6 l-6 6 l-6 -6 z`, fill: "#7fd4a0" }));
      lines.forEach(([l, cls], i) => gi.append(fit(x + 24, y + i * 12, l, chars, cls)));
      svg.append(gi);
      y += hgt + 4;
    }
    for (const cv of room.cover.filter((c) => c.spot === sp)) {
      const cy = fy + fh - 30, inIt = p.cover === cv.name;
      const gc = sv("g", { onclick: () => pick(["hide", cv.name]) }, sv("rect", { x: x + 4, y: cy, width: sw - 8, height: 26, rx: 5, fill: inIt ? "#2a2a12" : "#0e1e19", stroke: "#f0b63a", "stroke-dasharray": "5 3" }), sv("title", {}, `Hide in the ${cv.name}`),
        txt(x + 10, cy + 11, "COVER", "ofc-s", { fill: "#f0b63a" }), fit(x + 10, cy + 22, cv.name, chars, "ofc-amb"));
      svg.append(gc);
    }
  });
  // Who is on the floor now.
  const px = cx(p.spot) - 14, py = fy + fh - 48 + (room.cover.some((c) => c.spot === p.spot) ? 0 : 22);
  svg.append(tenderToken(px + 26, py - 2, 9), youToken(px, py - 4, 13, p.cover !== null));
  if (mate) {
    const qx = cx(mate.q.spot) + 14, qy = fy + fh - 78;
    svg.append(mateToken(qx, qy, 11, mate.q.name, mate.q.cover !== null), txt(qx, qy - 15, mate.q.name.split(" ")[0]!, "ofc-s", { "text-anchor": "middle", fill: "#8fc8ee" }));
  }
  if (wm) svg.append(watchToken(gx - 32, fy + 22, 13), txt(gx - 32, fy + 50, "watchman", "ofc-s", { "text-anchor": "middle", fill: "#f0d36a" }), txt(W - 26, 18, s.book ? "" : s.noBook ? "torch not known: he keeps no book" : "torch not known: his book is on a landing", "ofc-amb", { "text-anchor": "end" }));
  // The timetable: a lane a beat.
  const prior: Record<string, number[]> = { "mail cart": [0, 1, 2], "floor polisher": room.kind === "back office" ? [1, 2] : [1, 2, 3], shredder: [2, 3], "franking machine": [1, 2], commissionaire: [3, 4] };
  const ms = E.liveMachines(room);
  for (let c = 0; c < 3; c++) {
    const y = ly + c * (lh + 4), isSel = sel === c;
    const lane = sv("g", { onclick: () => pickBeat(c) }, sv("rect", { x: 2, y, width: W - 4, height: lh, rx: 3, class: `ofc-lane${isSel ? " sel" : ""}` }));
    lane.append(txt(8, y + 22, `BEAT ${c + 1}`, isSel ? "ofc-amb" : "ofc-dim"), txt(8, y + 37, `key ${c + 1}`, "ofc-s"));
    svg.append(lane);
    for (let sp = 0; sp < n; sp++) svg.append(sv("rect", { x: gx + sp * sw + 1, y: y + 2, width: sw - 2, height: lh - 4, fill: "none", stroke: "#2c463c" }));
    if (wm && s.book) {
      const tx = gx + wm[c]! * sw;
      svg.append(sv("rect", { x: tx + 1, y: y + 2, width: sw - 2, height: lh - 4, class: "ofc-torch" }), txt(tx + sw - 6, y + 13, "TORCH", "ofc-s", { "text-anchor": "end", fill: "#f0d36a" }));
    }
  }
  const lcy = (c: number) => ly + c * (lh + 4) + lh / 2;
  // Where a knocking machine may be standing unseen on each beat: the same spots the warnings and the careful caller use.
  for (let c = 0; c < 3; c++) {
    let blind: number[] = [];
    try { blind = blindSpots(s, idx, c); } catch { blind = []; }
    for (const sp of blind) if (sp < n) svg.append(sv("rect", { x: gx + sp * sw + 4, y: lcy(c) - lh / 2 + 5, width: sw - 8, height: lh - 10, fill: "none", stroke: "#f0b63a", "stroke-dasharray": "3 3", opacity: 0.7 }),
      fit(gx + sp * sw + 9, lcy(c) - lh / 2 + 16, "? a machine may be here", Math.floor((sw - 16) / 6.7), "ofc-s", { fill: "#f0b63a" }));
  }
  ms.forEach((m, mi) => {
    const k = E.knownRound(s, idx, m), off = (mi - (ms.length - 1) / 2) * 22 - sw * 0.18;
    const rough = room.rough === m.name && E.lampIn(s, idx) >= E.LAMP_ROUGH;
    for (let c = 0; c < 3; c++) {
      const held = bot !== null && bot[0] === c && bot[1] === "hold" && bot[2] === m.name;
      // A knocking machine's unknown round is drawn spot by spot below, as the careful caller reckons it; the others at a guess.
      if (k[c] === null) { if (m.kind !== "knock") for (const sp of new Set(prior[m.name] ?? [])) if (sp < n) svg.append(machineToken(m.name, cx(sp) + off, lcy(c), 8, true), txt(cx(sp) + off + 10, lcy(c) - 6, "?", "ofc-s")); continue; }
      const x = cx(k[c]!) + off, y = lcy(c);
      if (rough) svg.append(sv("circle", { cx: x, cy: y, r: 15, fill: "none", stroke: M_COL[m.name], "stroke-dasharray": "3 3" }));
      svg.append(machineToken(m.name, x, y, 10));
      if (held) svg.append(sv("rect", { x: x - 14, y: y - 14, width: 28, height: 28, fill: "none", stroke: "#7fd4a0", "stroke-width": 2 }), txt(x + 17, y + 14, "HELD", "ofc-good"));
      if (c < 2 && k[c + 1] !== null) {
        const x2 = cx(k[c + 1]!) + off, y2 = lcy(c + 1);
        svg.append(sv("line", { x1: x + (x2 > x ? 9 : x2 < x ? -9 : 0), y1: y + 11, x2: x2 + (x2 > x ? -9 : x2 < x ? 9 : 0), y2: y2 - 12, stroke: M_COL[m.name], "stroke-width": 2, "marker-end": `url(#ofc-arr-${m.name.replace(/\W/g, "")})` }));
      }
    }
  });
  // The partner's beats, as Play would resolve them beside yours.
  mate?.steps?.forEach((st, c) => {
    const x = cx(st.spot) - sw * 0.28, y = lcy(c);
    svg.append(mateToken(x, y - 8, 8, mate.q.name, st.cover !== null && !st.entering));
    if (st.spot !== steps[c]!.spot) svg.append(fit(x, y - 18, st.cover ? `in ${st.cover}` : actText(st.act, room, mate.q).replace(/^stand at the .*|^stand where you are$/, "stands"), Math.floor(sw * 0.62 / 6.7), "ofc-s", { "text-anchor": "middle", fill: "#8fc8ee" }));
  });
  steps.forEach((st, c) => {
    const x = cx(st.spot) + sw * 0.2, y = lcy(c), bad = hz[c]!.some((z) => z.bad);
    if (bad) svg.append(sv("rect", { x: gx + st.spot * sw + 2, y: y - lh / 2 + 3, width: sw - 4, height: lh - 6, class: "ofc-danger" }));
    svg.append(youToken(x, y - 8, 11, st.cover !== null && !st.entering));
    if (bot && bot[0] === c && bot[1] !== "hold") svg.append(tenderToken(x + 24, y - 8, 7));
    svg.append(fit(Math.min(x, W - 34 - (sw * 0.3)), y + 20, st.cover ? `in ${st.cover}` : actText(st.act, room, p), Math.floor(sw * 0.95 / 6.7), bad ? "ofc-red" : "ofc-amb", { "text-anchor": "middle" }));
  });
  const legendY = ly + 3 * (lh + 4) + 14;
  let lx = gx;
  for (const m of ms) {
    svg.append(machineToken(m.name, lx + 8, legendY - 4, 7), txt(lx + 20, legendY, `${m.name}: ${M_DOES[m.kind]} (push ${m.push})`, "ofc-s"));
    lx += 36 + (m.name.length + M_DOES[m.kind]!.length + 12) * 6.4;
  }
  if (!ms.length) svg.append(txt(gx, legendY, "No machine works this room.", "ofc-s"));
  return svg;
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
  if (canClock) for (let i = 0; i < E.clockAddsOf(s); i++) boxes.push(h("div.ofc-box.clock", { title: "Five more boxes from the clock on the second landing" }, "+"));
  const spare = p.boxes - w;
  return h("div", h("div.ofc-card", { title: "Your own time card. A partner's card is the line in their panel." }, h("span.ofc-lab", { style: { margin: "0 6px 0 0" } }, "Time card"), h("span.ofc-yours", "YOURS"), boxes,
    h("span.ofc-cost", p.over ? "FULL: ON OVERTIME" : `${E.num(p.boxes, "box")} left, ${E.num(w, "walk")} to a lift: ${spare > 0 ? `${E.num(spare, "turn")} to spare` : spare === 0 ? "none to spare" : "TOO FEW TO WALK OUT"}`)));
}
type Mark = (b: HTMLElement, act: string, id?: number | string, to?: number) => HTMLElement;
function carryPanel(ctx: Ctx, s: Visit, p: Person, doFree: (what: N.FreeAct, id?: string) => void, mark: Mark = (b) => b): HTMLElement {
  const room = s.rooms[p.room]!, t = p.tender, landing = room.kind === "landing";
  const row = (a: Art, where: "hand" | "pocket" | "tender") => h("div.it", h("span", E.worth(a)), h("span",
    where === "hand" && a.hands < 2 ? button(a.hands === 0 ? "pocket" : "to tender", () => doFree("load", `#${a.id}`)) : null,
    where === "tender" ? button("to hand", () => doFree("load", `#${a.id}`)) : null,
    landing && a.tube ? mark(button("tube", () => doFree("tube", `#${a.id}`)), "tube", a.id) : null,
    mark(button(landing ? "shelf" : "drop", () => doFree("drop", `#${a.id}`)), landing ? "shelf" : "drop", a.id)));
  const slots = (label: string, items: Art[], cap: number, where: "hand" | "pocket" | "tender") => [
    h("div.ofc-lab", `${label}  ${where === "hand" ? E.held(p) : items.length} of ${cap}`), items.length ? items.map((a) => row(a, where)) : h("div.empty", "empty")];
  const tool = t.tool ? `${t.tool}, ${t.uses} ${E.USES[t.tool]}` : "no tool";
  const safe = p.sent.reduce((n, a) => n + a.value, 0);
  return h("div.ofc-carry",
    slots("Hands", p.hands, E.HANDS, "hand"), slots("Pockets", p.pockets, E.POCKETS, "pocket"), slots(`Tender (${t.name})`, t.load, t.frame, "tender"),
    h("div.ofc-lab", "Tender"), h("div", `force ${t.motors}, lamp ${t.lamp}, tread ${t.silent}, plating ${t.plating - t.took} of ${t.plating}`), h("div", tool),
    h("div.ofc-lab", "Ring"), h("div", s.ring.length ? s.ring.map((k) => `far door of room ${k.door}`).join(", ") : "no keys", s.passkeys ? `; ${E.num(s.passkeys, "pass key")}` : ""),
    h("div.ofc-lab", "Safe whatever happens"), h("div", `${N.homeText(N.takeHome(p, false))}: ${E.num(p.sent.length, "thing")} up the tube, ${p.drawn} cr drawn on wage packets.`),
    h("div.ofc-lab", "If you walk out now"), h("div", `${N.homeText(N.takeHome(p, true))}, for ${p.charge} charge`));
}
/** The five orders' keys, with shift held as for the free things between turns: none of W B D S T C L O. */
const ORDER_KEY: Record<(typeof ORDERS)[number], string> = { with: "M", work: "R", watch: "K", wait: "H", home: "G" };
/** What each order has the partner do: the book's table of orders. */
const ORDER_LINE: Record<(typeof ORDERS)[number], string> = {
  with: "walks with you and works the same room", work: "stays to finish the room when you walk on, then follows",
  watch: "walks with you and calls the watchman's torch", wait: "stays on the landing", home: "makes for the lift",
};
/** Whether an order's button is live: the same test for the press and the key. */
const orderLive = (ctx: Ctx, q: Person, o: (typeof ORDERS)[number]): boolean => q.out === null && (!N.orderRefused(ctx, o) || N.orderOf(ctx) === o);
/** The order last pressed, said on its own row: why it was refused, or that it was given. Flashed for a moment after the press. */
let orderFlash: { key: string; o: (typeof ORDERS)[number]; ok: boolean; text: string; at: number } | null = null;
function giveOrder(ctx: Ctx, o: (typeof ORDERS)[number]): void {
  const d = N.setOrder(ctx, o), text = d.text[0] ?? (d.ok ? `${N.ORDER_LABEL[o]}.` : "That cannot be given now.");
  orderFlash = { key: draftKey, o, ok: d.ok, text, at: Date.now() };
  if (d.ok) orderNote = { key: draftKey, text };
  ctx.redraw();
}
/**
 * The partner signed in with you: who, where, their own card as one labelled line (yours is the row of boxes), what they
 * carry, and the five printed orders, each with what it does and, when it cannot be given, why.
 */
function mateStrip(ctx: Ctx, s: Visit, p: Person, q: Person): HTMLElement {
  const order = N.orderOf(ctx), w = E.walksOut(s, q.room), carry = E.carried(q).filter((a) => a.name !== "door key");
  const where = q.out !== null ? `${E.howLeft(q)}` : q.room === p.room ? `beside you in room ${q.room}${q.cover ? `, in the ${q.cover}` : ""}`
    : `${order === "wait" ? "waiting" : "now"} in room ${q.room}, the ${s.rooms[q.room]!.name}`;
  const rows = ORDERS.flatMap((o) => {
    const why = N.orderRefused(ctx, o), live = orderLive(ctx, q, o), now = order === o;
    // A refused order stays pressable: the press says why on this row, where the eye is.
    const b = button(`${ORDER_KEY[o]}  ${N.ORDER_LABEL[o]}`, () => giveOrder(ctx, o), { tone: now ? "go" : "plain", title: `Shift ${ORDER_KEY[o]}. One press, no charge.${!live && why ? ` Not now: ${why}` : ""}` });
    if (!live) { b.classList.add("ofc-refused"); b.setAttribute("aria-disabled", "true"); }
    const f = orderFlash && orderFlash.key === draftKey && orderFlash.o === o ? orderFlash : null, fresh = !!f && Date.now() - f.at < 1500;
    const said = f ? h(`span.${f.ok ? "ok" : "why"}${fresh ? ".ofc-flash" : ""}`, ` ${f.ok ? "GIVEN." : `NOT GIVEN. ${f.text}`}`) : !live && why ? h("span.why", ` ${why}`) : null;
    return [b, h("span.ofc-line", now ? h("span.now", "NOW. ") : null, `${q.name} ${ORDER_LINE[o]}.`, said)];
  });
  const told = orderNote && orderNote.key === draftKey ? orderNote.text : null;
  return h("div.ofc-mate",
    h("div.hd", h("b", `PARTNER: ${q.name.toUpperCase()}`), h("span", `with the ${q.tender.name}`), h("span", where)),
    q.out === null ? h("div.mcard", h("b", `${q.name.toUpperCase()}'S TIME CARD  `), `${E.num(q.boxes, "box")} left, ${E.num(w, "walk")} to a lift${q.over ? ", ON OVERTIME" : ""}${q.clocked.includes(3) ? "; has punched the landing clock" : ""}. Not yours: yours is the row of boxes above.`) : null,
    h("div.carry", carry.length ? `Carries ${carry.map(E.worth).join(", ")}. ` : "Carries nothing yet. ", `Safe whatever happens: ${N.homeText(N.takeHome(q, false))}. Each of you takes home what you carry.`),
    q.out === null ? [h("div.ofc-lab", "Orders: one press, no charge"), h("div.ofc-orders", rows)] : null,
    told ? h("div.ofc-line.ok", { style: { marginTop: "4px" } }, told) : null);
}
/** The night book. In a pair, the partner's lines are in their colour, so that "punched the landing clock" is never read as yours. */
function logPanel(lines: string[], q: Person | null = null, mine: Person | null = null): HTMLElement {
  const first = q ? q.name.split(" ")[0]! : null;
  const theirs = (l: string) => !!q && (l.startsWith(`${q.name} `) || l.startsWith(`${q.name}'s `) || l.startsWith(`${first} `) || l.startsWith("ORDER CHANGED")
    || (!!mine && mine.tender.name !== q.tender.name && l.startsWith(`The ${q.tender.name} `)));
  const box = h("div.ofc-log", lines.slice(-40).map((l) => {
    const cls = /^TURN /.test(l) ? "turn" : /^Beat \d/.test(l) ? "beat" : /shown out|knocked|LOUD|OVERTIME|WATCHMAN IS|took .* out of|could not get near|held\.$|it held/i.test(l) ? "bad" : /picked up|pocketed|wage packet|It opens|Sent up|found the key|punched|sawed through|forced the|jacked|slipped a key|more boxes/.test(l) ? "good" : "";
    const m = theirs(l) ? (cls === "bad" ? "mate.bad" : "mate") : cls;
    return h(`div${m ? "." + m : ""}`, l);
  }));
  setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
  return box;
}
const logPush = (ctx: Ctx, lines: string[]) => { const S = N.sl(ctx); S.log.push(...lines); if (S.log.length > 60) S.log.splice(0, S.log.length - 60); };

// ---- the visit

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

  // What a careful caller would do with this turn: marked on the acts, and offered whole.
  let careful: ReturnType<typeof advise> = null;
  if (!p.over) { try { careful = advise(s, p, q, called, q ? N.orderOf(ctx) : undefined) ?? null; } catch { careful = null; } }

  // The careful caller's next press between turns: one line at the head of the free things, its button marked, N to press it.
  let next: NextStep | null = null;
  try { next = adviseNext(s, p, q, q ? N.orderOf(ctx) : undefined) ?? null; } catch { next = null; }
  // A turn the careful caller would play is always shown with its beats, a turn kept in cover too (the relief watchman due, a
  // machine running rough): never "not worth a box" while the step it gives is a turn.
  const showCareful = careful !== null && (careful.worth || wmHere || next?.act === "turn");
  const idOf = (x: number | string | undefined) => (x === undefined ? "" : String(x).replace(/^#/, ""));
  const isNext = (act: string, id?: number | string, to?: number) => !!next && next.act === act && idOf(next.id) === idOf(id) && (next.to === undefined || to === undefined || next.to === to);
  const mark: Mark = (b, act, id, to?: number) => { if (isNext(act, id, to)) { b.classList.add("ofc-next"); b.title = `${b.title ? `${b.title} ` : ""}The careful caller's next step: N.`; } return b; };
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
  /** N: press the step, when it is a free act or a walk. A turn is planned in the beats. */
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
  // A turn is advised under This turn, with its beats: the line here is only for a step taken between turns.
  const nextLine = next && nextKey ? h("div.ofc-nextline", h("b", "A careful caller would now: "), h("span.what", `${nextLabel().toUpperCase()}.`), ` ${next.why}`,
    button("N", () => { doNext(); }, { title: "Do the careful caller's next step. Key N." })) : null;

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
    out.push(now.length ? `Now: ${now.join(", or ")}${now.some((x) => x !== "use a pass key") ? ", on a turn here" : ""}.` : "None of these can be done from here now: fetch the key.");
    return out.join(" ");
  };
  // The tender's beat: the one chosen, else the careful caller's for that act, else the first beat on which you stand in harm.
  const hz0 = hazards(tv, p, steps, null);
  const cb = showCareful ? careful!.plan.bot : null;
  const botBeatFor = (o?: BotOpt): number => {
    if (draft.botBeat !== null) return draft.botBeat;
    if (draft.bot) return draft.bot[0];
    if (cb && o && cb[1] === o.verb && (cb[2] ?? p.name) === (o.target ?? p.name)) return cb[0];
    // Shielding and holding answer harm: the first beat you stand in it (from that machine, for a hold).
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

  const d = E.path(s.watch, p.room).length - 1, hunt = E.hunted(s);
  el.append(h("h2", "The Offices"));
  el.append(h("div.ofc-head", h("span", dept.name), h("span", dept.floor), h("span", room.name), h("span", `room ${p.room} of 7`), h("span", `turn ${p.turns + 1}`), h("span", `charge spent ${p.charge}`)),
    h("div.ofc-sub", h("b", "WATCHMAN  "), wmHere ? h("span.bad", "HERE, in this room") : `${E.wmWhere(s)}, ${E.num(d, "room")} from you`, `, ${E.watchText(s)}. A tick is any turn played or room walked.`),
    h("div.ofc-sub", h("b", `${N.KNOWN[dept.id]?.label ?? "FILED HERE"}  `), N.KNOWN[dept.id]?.text ?? dept.filed,
      dept.floor === "Ground floor" ? null : [h("br"), h("b", `${dept.floor.toUpperCase()}: ${N.FLOOR[dept.floor]!.ask.label}  `), N.FLOOR[dept.floor]!.ask.text]));
  if (p.over) el.append(h("div.ofc-banner.bad", `YOUR CARD IS FULL: YOU ARE ON OVERTIME. You can walk and do free things, but not play a turn. The watchman needs ${E.num(d, "tick")} to reach you; the nearest lift is ${E.num(E.walksOut(s, p.room), "walk")} away. Reach it first and you keep everything.`));
  else if (wmHere) el.append(h("div.ofc-banner.bad", "THE NIGHT WATCHMAN IS IN THE ROOM. Nobody walks out until a turn has been played here. Anyone on the spot his torch falls on, and not in cover, is shown out. A turn of only hiding or standing costs no charge, and fills a box."));
  else if (hunt === null && E.projectWatch(s, 1)[0] === p.room && p.room !== 0) el.append(h("div.ofc-banner", "The watchman walks into this room on the next tick. If you are still here he will stand over the turn after this one."));
  // A first visit: the three things the card, the plan and the landing are for. Gone once a visit has been settled.
  if (S.history.length === 0) el.append(h("div.ofc-first",
    h("div.ofc-lab", "Your first visit"),
    h("p", h("b", "The time card. "), "Every turn you play fills a box and so does every room you walk into, and the boxes marked w are your walk back to the nearest lift: stop before you spend into them."),
    h("p", h("b", "The watchman. "), "His round is posted and he moves a room for each box you fill, which is a tick: under each room the plan says, in blue, in how many ticks he is due there, so be out of that room by then, or in cover."),
    h("p", h("b", "The tube. "), `On a landing, paper and small things go up the tube at no cost, ${E.tubeOf(s)} a landing, and what goes up is yours whatever happens afterwards.`)));
  if (!p.over) for (const line of roughLines(s, p)) el.append(h("div.ofc-banner", line));
  el.append(...deptView(s, p, q), timeCard(ctx, s, p));
  if (q) el.append(mateStrip(ctx, s, p, q));

  // The plan for this turn.
  const cost = E.turnCharge(s, p, plan), bad = hz.some((x) => x.some((z) => z.bad)), hideOnly = E.onlyHiding(plan);
  const slot = (c: number) => {
    const door = doorOn(acts, draft.bot, c);
    return h(`div.ofc-slot${sel === c ? ".sel" : ""}`, { onclick: () => pickBeat(c) }, h("span.k", `Beat ${c + 1}${draft.me[c] ? "" : " (as you are)"}`), steps[c]!.cover && !steps[c]!.entering ? `stay in the ${steps[c]!.cover}` : actText(acts[c]!, room, p),
      hz[c]!.map((z) => h(`span.${z.bad ? "warn" : z.unsure ? "unsure" : "ok"}`, z.text)), door ? h(`span.${door.ok ? "ok" : "warn"}`, `door: ${door.text}`) : null);
  };
  const botSlot = h("div.ofc-slot", h("span.k", `Tender: one act${draft.bot ? `, on beat ${draft.bot[0] + 1}` : ""}`), draft.bot ? botText(draft.bot, p, room) : "nothing");
  const same = (a: Act, b: Act) => a[0] === b[0] && (a[1] ?? null) === (b[1] ?? null);
  const beatsFor = (o: Opt) => (showCareful ? [0, 1, 2].filter((c) => same(careful!.plan.me[c]!, o.act)) : []);
  const keyTip = (o: Keyed) => `Key ${o.letter}${o.nth > 1 ? `, pressed ${o.nth} times running` : ""}.`;
  const actBtn = (o: Opt) => {
    const on = beatsFor(o), b = button("", () => pick(o.act), { title: `${o.hint ? `${o.hint}. ` : ""}${on.length ? `A careful caller would do this on beat ${on.map((c) => c + 1).join(" and ")}. ` : ""}${keyTip(o)}` });
    b.replaceChildren("[ ", h("b", o.key), o.label, on.length ? h("i", `beat ${on.map((c) => c + 1).join(", ")}`) : "", o.act[0] === "shoulder" && o.hint ? h("small", o.hint) : "", " ]");
    if (on.length) b.classList.add("ofc-sug");
    if (on.includes(sel)) b.classList.add("now");
    if (o.hopeless) b.classList.add("ofc-hopeless");
    return b;
  };
  const pencil = () => { if (!careful) return; draft.me = [...careful.plan.me]; draft.bot = careful.plan.bot ? [...careful.plan.bot] as BotAct : null; draft.botBeat = null; sel = 0; redraw(); };
  // The careful caller, read through the policy: what it would do, and plainly when it would not spend a box. A free step it
  // takes first (stow, the tube, putting a thing down, the book) is said first, with its key: the turn after it is planned for
  // the hands and pockets as that step leaves them, so it is shown but not offered to pencil in until the step is done.
  const reads = !!careful && careful.plan.me.some((a) => a[0] === "read");
  const pending = !!next && next.act !== "turn";
  const stepEl = pending ? h("span.ofc-step", h("b", `${careful?.first ? "First, between turns" : "Next"}: ${nextLabel().toUpperCase()}.`), ` ${next!.why}`,
    nextKey ? button("N", () => { doNext(); }, { title: "Do the careful caller's next step. Key N." }) : null) : null;
  const beatsEl = careful ? [careful.plan.me.map((a, c) => h("span", `${c + 1} ${actText(a, room, p)}`)),
    careful.plan.bot ? h("span", `tender, beat ${careful.plan.bot[0] + 1}: ${botText(careful.plan.bot, p, room)}`) : null] : null;
  const carefulLine = careful === null ? (stepEl ? h("div.ofc-careful", h("b", "A careful caller would"), stepEl)
      : wmHere && !p.over ? h("div.ofc-careful", h("b", "With the watchman in the room"), `a careful caller would ${room.cover.length ? `hide in cover (${room.cover.map((c) => `the ${c.name}`).join(" or ")}) or ` : ""}stand off the spot his torch falls on${s.book || called ? "" : ", once the book on a landing has shown it"}. A turn of only hiding or standing costs no charge.`) : null)
    : careful.first && showCareful ? h("div.ofc-careful", h("b", "A careful caller would"), stepEl,
      h("span.ofc-line", " Then, with that done, this turn:"), beatsEl,
      h("span.ofc-line.amb", " Not ready to pencil in until the step above is done."))
    : !showCareful ? h("div.ofc-careful", h("b", "A careful caller"), "would not spend a box on this room now: nothing in reach is worth one.", stepEl)
    : h("div.ofc-careful", h("b", wmHere && !careful.worth ? "With the watchman in the room a careful caller would" : !careful.worth ? "A careful caller would keep out of sight this turn:" : "A careful caller would"),
      beatsEl,
      reads ? h("span.ofc-line.amb", "It reads a record first: a round here is not known.") : null,
      next?.act === "turn" ? h("span.ofc-line", ` ${next.why}`) : null,
      button("Pencil it in", pencil, { title: "Fill the three beats and the tender's act with these. You can change any of them before you play the turn." }));
  const groupRows = GROUPS.map(([g, label]) => {
    const mine = opts.filter((o) => o.group === g);
    if (!mine.length && g !== "hide") return null;
    return h("div.ofc-group", h("div.ofc-lab", label), h("div.ofc-acts", mine.map(actBtn),
      g === "hide" ? button("as you are", () => { draft.me[sel] = null; redraw(); }, { title: "Clear this beat: stand where you are, or stay in the cover you are in. Backspace." }) : null));
  });
  // The tender: its acts and the beat for them, shown together from the start. The horn's rooms are one row of their own.
  const bb = draft.bot ? draft.bot[0] : botBeatFor();
  const botOn = (o: BotOpt) => !!draft.bot && draft.bot[1] === o.verb && draft.bot[2] === o.target;
  const botBtn = (o: BotOpt) => {
    const b = button("", () => pickBot(o), { tone: botOn(o) ? "go" : "plain", title: `${o.hint ?? ""}. ${keyTip(o)}` });
    b.replaceChildren("[ ", h("b", o.key), o.label, o.hint ? h("small", o.hint) : "", " ]");
    if (o.hopeless && !botOn(o)) b.classList.add("ofc-hopeless");
    return b;
  };
  const horn = bots.filter((o) => o.verb === "tool" && p.tender.tool === "horn");
  const tenderRows = [
    h("div.ofc-group", h("div.ofc-lab", "Tender, on beat"), h("div.ofc-acts", h("span.ofc-beatpick",
      [0, 1, 2].map((c) => button(String(c + 1), () => setBotBeat(c), { tone: bb === c ? "go" : "plain", title: `The tender acts on beat ${c + 1}.${cb && cb[0] === c ? " The careful caller's beat." : ""}` })),
      draft.bot ? `${botText(draft.bot, p, room)}, on beat ${draft.bot[0] + 1}` : cb ? `careful caller: beat ${cb[0] + 1}` : "nothing planned"),
      draft.bot ? button("nothing", () => { draft.bot = null; redraw(); }, { title: "The tender does nothing this turn." }) : null)),
    h("div.ofc-group", h("div.ofc-lab", `Its one act (${p.tender.name})`), h("div.ofc-acts", bots.filter((o) => !horn.includes(o)).map(botBtn),
      horn.length ? h("span.ofc-beatpick", h("b", { style: { color: "var(--amber)" } }, "u"), `horn, ${E.num(p.tender.uses, "blast")} left: send him to room`,
        horn.map((o) => button(o.target!, () => pickBot(o), { tone: botOn(o) ? "go" : "plain", title: `${o.hint}. ${keyTip(o)}` }))) : null)),
  ];
  const planBody = p.over ? [note("No turn can be played on a full card. Walk for a lift.")] : [
    h("div.ofc-slots", slot(0), slot(1), slot(2), botSlot),
    q && qPlan ? h("div.ofc-matebeats", h("b", `${q.name}, beside you:`), qPlan.me.map((a, c) => h("span", `${c + 1} ${qSteps?.[c]?.cover && !qSteps[c]!.entering ? `stays in the ${qSteps[c]!.cover}` : actText(a, room, q)}`)),
      qPlan.bot ? h("span", `${q.tender.name}, beat ${qPlan.bot[0] + 1}: ${botText(qPlan.bot, q, room).replace("shield you", `shield ${q.name}`)}`) : null,
      called ? h("span", { style: { color: "#f0d36a" } }, "calling the torch") : null)
      : q && q.out === null && q.room !== p.room ? h("div.ofc-matebeats", h("b", `${q.name}`), `is in room ${q.room}, not in this turn.`) : null,
    carefulLine,
    h("div.ofc-lab", `Your act on beat ${sel + 1}: one beat each${showCareful ? ". Amber marks the careful caller's turn" : ""}`),
    groupRows, tenderRows,
    h("div.row", button(wmHere && hideOnly ? "Keep out of his sight" : "Play the turn", play, { tone: bad ? "warn" : "go", title: "Enter" }),
      h("span.ofc-cost", `3 beats, 1 box, ${cost} charge${hideOnly ? ": a turn of only hiding costs no charge" : ""}${bad ? ". As planned, something goes wrong: see the beats" : ""}`)),
  ];

  // Free things: walking, the landing, the tender's frame, handing over.
  const walkBtn = (to: number | "back", j: number, keyName: string): HTMLElement[] => {
    const r = s.rooms[j]!, on = to !== "back";
    const shut = on && j !== 7 && room.door !== null && !E.hasKey(s, p.room);
    const names = q && follows(N.orderOf(ctx), q, p, s, to) ? [p.name, q.name] : [p.name];
    const one = (useKey: boolean): HTMLElement => {
      let pv: E.WalkPreview | null = null;
      try { pv = E.walkPreview(s, p, to, useKey, names); } catch { pv = null; }
      const label = useKey ? `Use a pass key (${s.passkeys}) and walk on to room ${j}` : `${keyName}  ${on ? "Walk on" : "Walk back"} to room ${j}, ${r.name}`;
      if (!pv) return h("div.ofc-walk", button(label, () => doWalk(to, useKey)));
      const warns = [pv.shownOut ? "you are SHOWN OUT" : "", !pv.shownOut && pv.watchman ? "he will be in that room: a turn must be played there before you leave it" : "",
        !pv.shownOut && !p.over && pv.overtime ? (pv.boxes <= 0 ? "it fills your card: overtime starts" : "too few boxes to walk out from there: overtime") : "",
        !pv.shownOut && !pv.overtime && !pv.turn ? "no turn can be played there" : ""].filter(Boolean);
      // A walk that leaves no turn to spare, said of a walk away from the lift. A step on the way out (one walk nearer a lift, or
      // onto a lift landing, which is left for no box) is the walk out itself and loses nothing.
      const noTurn = pv.ok && !pv.shownOut && !pv.overtime && pv.noTurn && pv.walksOut > 0 && pv.walksOut >= E.walksOut(s, p.room);
      if (noTurn) warns.push("you could walk in and walk out, and nothing more");
      const lift = pv.walksOut >= 99 ? "no open way to a lift" : `${E.num(pv.walksOut, "walk")} to a lift`;
      const spare = pv.spare > 0 ? `${E.num(pv.spare, "turn")} to spare` : pv.spare === 0 ? "none to spare" : "too few to walk out";
      const leaves = pv.ok ? `${p.boxes > 0 ? "1 box" : "no box: overtime"}, ${pv.charge} charge. Leaves ${E.num(Math.max(0, pv.boxes), "box")}, ${lift}: ${spare}` : shut && !useKey ? doorWhy() : pv.why ?? "It cannot be walked now.";
      const along = names.length > 1 && q ? `. ${q.name} walks with you` : "";
      const warn = pv.ok && warns.length > 0;
      const b = button(label, () => doWalk(to, useKey), { disabled: !pv.ok, tone: warn ? "warn" : "plain", title: pv.ok ? undefined : leaves });
      return h("div.ofc-walk", useKey === !!next?.key ? mark(b, j === 7 ? "side" : on ? "walk" : "back", undefined, j) : b, h(`span.ofc-cost${!pv.ok ? ".amb" : warn ? ".warn" : ""}`, leaves + along + (warn ? `. WARNING: ${warns.join("; ")}.` : pv.ok ? "." : "")));
    };
    return shut && s.passkeys > 0 ? [one(false), one(true)] : [one(false)];
  };
  const freeBody: (HTMLElement | HTMLElement[] | null)[] = [
    nextLine,
    room.exits.flatMap((j) => walkBtn(j, j, j === 7 ? "D" : "W")), room.back !== null ? walkBtn("back", room.back, "B") : null,
    h("div.row", mark(button("S  Stow hands on the tender", () => doFree("stow"), { disabled: !p.hands.some((a) => a.hands < 2) }), "stow")),
  ];
  if (room.kind === "landing") {
    const tubeLeft = E.tubeOf(s) - (p.tubed[String(p.room)] ?? 0);
    freeBody.push(h("div.ofc-lab", "On this landing, free"),
      bookUnread ? h("div.ofc-walk", mark(button("O  Read the watchman's book", readBook, { tone: "go" }), "book"), h("span.ofc-cost.amb", "No box, no charge. You will see where his torch falls before you plan."))
        : s.noBook ? h("div.ofc-line", "The relief watchman keeps no book: where his torch falls is not known.") : null,
      h("div.row", mark(button("T  Tube the dearest that will go", () => doFree("tubeBest"), { disabled: tubeLeft <= 0 || !E.carried(p).some((a) => a.tube && a.hands === 1) }), next?.act === "tube" && !next.id ? "tube" : "-"), h("span.ofc-cost", `${tubeLeft} of ${E.tubeOf(s)} left here; paper (p) and small things (t) only`)),
      p.room === 3 ? h("div.ofc-walk", mark(button(`C  Punch the clock: ${E.clockAddsOf(s)} more boxes`, () => doFree("clock"), { disabled: p.clocked.includes(3) || p.boxes <= 0, tone: "go" }), "clock"),
        h(`span.ofc-cost${p.clocked.includes(3) ? "" : ".amb"}`, p.clocked.includes(3) ? "You have punched it: its boxes are on your card." : p.boxes <= 0 ? "Your card is full, and a full card cannot be punched." : `You have not punched it: ${E.clockAddsOf(s)} more boxes on your card, once.`,
          q && q.out === null ? ` ${q.name}'s card is ${q.name}'s own: ${q.clocked.includes(3) ? "punched" : "not punched"}.` : "")) : null,
      room.shelf && room.shelf.length ? h("div", h("div.ofc-lab", `Shelf  ${room.shelf.length} of ${E.SHELF}`), room.shelf.map((a) => h("div.row", h("span", { style: { font: "12.5px var(--mono)" } }, E.worth(a)), mark(button("take", () => doFree("offShelf", `#${a.id}`)), "shelf", a.id)))) : null,
      E.liftsOf(s).includes(p.room) ? h("div.row", mark(button("L  Leave by the lift", () => doFree("leave"), { disabled: wmHere, tone: "go" }), "leave"), h("span.ofc-cost", `you keep all you carry: ${N.homeText(N.takeHome(p, true))}`))
        : h("div.row", h("span.ofc-cost", `No lift on this landing. The lift is ${E.num(E.walksOut(s, p.room), "walk")} back, at room 0.`)));
  }
  if (q && q.out === null) {
    if (qIn) {
      const give = E.handable(s, p, qIn), take = E.handable(s, qIn, p);
      freeBody.push(h("div.ofc-lab", `Hand over, free: you and ${q.name}`),
        give.map((x) => h("div.ofc-walk", mark(button(`Give ${q.name} the ${x.art.name}`, () => hand(true, x.art.id), { disabled: !x.ok }), "give", x.art.id), h(`span.ofc-cost${x.ok ? "" : ".amb"}`, x.ok ? `${x.why}.` : `Cannot: ${x.why}.`))),
        take.map((x) => h("div.ofc-walk", button(`Take the ${x.art.name} from ${q.name}`, () => hand(false, x.art.id), { disabled: !x.ok }), h(`span.ofc-cost${x.ok ? "" : ".amb"}`, x.ok ? `${x.why}.` : `Cannot: ${x.why}.`))),
        !give.length && !take.length ? h("div.ofc-line", "Neither of you holds anything in hand or pocket. A thing on a tender is taken back in hand first.") : null);
    } else freeBody.push(h("div.ofc-lab", "Hand over"), h("div.ofc-line", `${q.name} is in room ${q.room}: a thing is handed over in the same room.`));
  }
  const dirRows = E.directory(s).map((r) => [String(r.room), r.name, r.note]);
  const sr = E.strongroomOf(s), prize = E.prizeIn(s);
  // The key line: only the letters this room offers.
  const kinds = (xs: Keyed[], words: Record<string, string>) => [...new Set(xs.map((o) => o.letter))].map((l) => [h("b", l), ` ${words[l] ?? ""}  `]);
  const ACT_WORD: Record<string, string> = { s: "search", r: "read", t: "take", g: "sign", m: "stamp", p: "punch", d: "desk", f: "feed", o: "shoulder", e: "help", h: "hide", a: "stand" };
  const BOT_WORD: Record<string, string> = { i: "shield", l: "hold", x: "force", u: "tool", c: "carry", k: "pass key" };
  el.append(h("div.ofc-cols",
    h("div", h("div.ofc-roomwrap", roomPlan(tv, p, steps, hz, draft.bot, pick, pickBeat, qIn ? { q: qIn, steps: qSteps } : null)),
      roomList(tv, p, steps, hz, draft.bot, pick, pickBeat, qIn ? { q: qIn, steps: qSteps } : null), panel("This turn", planBody),
      h("div.ofc-keys", h("b", "1 2 3"), " beat  ", kinds(opts, ACT_WORD), "(again at once: the next of that kind)  tender ", kinds(bots, BOT_WORD), h("b", "Enter"), " play  ", h("b", "Backspace"), " clear  ",
        h("b", "shift W B D"), " walk on, back, side door  ", h("b", "shift S T C L"), " stow, tube, clock, leave", bookUnread ? ["  ", h("b", "shift O"), " the watchman's book"] : null,
        nextKey ? ["  ", h("b", "N"), " the careful caller's next step"] : null,
        q && q.out === null ? ["  ", h("b", "shift M R K H G"), ` ${q.name.split(" ")[0]}'s orders`] : null)),
    h("div", panel("Between turns: free", freeBody), panel("What you carry", carryPanel(ctx, s, p, doFree, mark)))));
  el.append(panel("The night book", q ? h("div.ofc-line", { style: { marginBottom: "4px" } }, h("span", { style: { color: "#8fc8ee" } }, `Lines in blue are ${q.name}'s.`), " The rest are yours.") : null, logPanel(S.log, q, p)));
  el.append(panel("Directory and pending file", h("div.tbl-wrap", table(["Room", "", "Holds, and what is left"], dirRows)),
    note(sr.open ? "The strongroom is open." : `The strongroom's seal needs: ${E.missing(s, 6, sr).join(", ")}. It holds a wage packet of ${E.cr(sr.wage)}. ${sr.brute.cut === undefined ? "It is sealed with the Company press and no saw will open it." : `Otherwise saw it, ${E.num(sr.brute.cut - sr.cuts, "cut")}, and the packet pays nobody.`}`, prize ? ` The prize in it, the ${prize.name}, goes on your mantelpiece at ${E.cr(prize.value)}: it takes both hands and has to be walked out.` : " The prize has been taken out of it."),
    E.pending(s).length ? h("div.paper", E.pending(s).join("\n")) : null));

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) || document.querySelector(".modal-wrap")) return;
    const k = e.key;
    let used = true;
    // N: the careful caller's next step, with or without shift. Never an act letter.
    if (k === "n" || k === "N") doNext();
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
  // The digits pick beats in here, so the shell must not read the others as a change of place.
  el.querySelector(".ofc-head")?.setAttribute("data-own-keys", "");
  document.addEventListener("keydown", onKey);
  return () => document.removeEventListener("keydown", onKey);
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
  lantern: "The strongest lamp, and a horn to send the watchman elsewhere.", shover: "Holds any machine still. Not quiet.",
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
  if (fresh) el.append(note("The administration block behind the gatehouse stands empty after hours but for its machines, and you may go in with your own machine to bring out what the Company filed in the desks. You walk from room to room while your time lasts, take what you can carry, and walk out with it. There is no fighting in here."));
  if (!short) el.append(note("The administration block, behind the gatehouse. Its machines are still at work and the night watchman still walks the floor. You go in with a tender to bring out what the Company filed. There is no fighting in the Offices. Your time card says how long you may stay."));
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
  const tenders = h("div.ofc-tenders", Object.entries(E.TENDERS).flatMap(([name, t]) => {
    const on = S.tender === name;
    return [button(on ? `${name}: yours` : name, () => { S.tender = name; ctx.redraw(); }, { tone: on ? "go" : "plain", title: `Plating ${t.plating}, force ${t.motors}, lamp ${t.lamp}, tread ${t.tread}.` }),
      h("span.ofc-line", `Carries ${t.frame}. ${t.tool ? `${t.tool.charAt(0).toUpperCase()}${t.tool.slice(1)}, ${E.num(t.fitting, E.USES[t.tool].replace(/s$/, ""))}.` : "No tool."} ${BOOK_NOTE[name] ?? ""}`)];
  }));
  const cost = `Clocking in costs ${E.CH_IN} charge, and each room you go into after that a little more: about ${N.TYPICAL.charge} charge for a whole visit. Your machine goes in with you, so it works ${N.visitBox(ctx)} here and nowhere else${box.displaces ? `, and what is posted there is struck off: ${box.displaces}` : ""}.`;
  const can = !box.ok ? box.why : short2 ? `You have ${pl.charge} charge: not enough to clock in. More arrives at the whistle.` : `You have ${pl.charge} charge: enough to clock in now, with the ${S.tender}.`;
  const clockPanel = h("div.ofc-sheet.ofc-door", h("h4", { style: { marginTop: "0" } }, `A night in ${dept.name}`), three,
    h("h4", "Your tender: one act a turn"), tenders, h("div.ofc-line", { style: { color: "inherit", marginBottom: "6px" } }, "Lamp 2 shows which machine is running rough. Tread is that many loud acts made silent. Force above a machine's push holds it still."),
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
    h("div", `The ${N.SAFE}, room 6, by the window. Its seal wants two callers' signatures on the gatehouse docket: no stamp stands for one and no tool opens it, so a caller alone cannot open it. It holds two reels of punch tape and a wage packet for the two names.`));
  full.push(h("h4", "Filed here"), h("div", dept.filed), h("div", dept.gen.forms.map((k) => `${E.FORMS[k]}: stamped at the head's desk in the back office (a beat and a stamp) and brought out, it is a memo. ${N.MEMO[k].title}: ${N.MEMO[k].does}`).join(" ")));
  const rounds: HTMLElement[] = [];
  s.rooms.forEach((r, j) => { for (const m of E.liveMachines(r)) rounds.push(h("tr", h("td", `Room ${j}`), h("td", m.name), h("td", M_DOES[m.kind]), h("td", E.knownRound(s, j, m).map((k, c) => `${c + 1} ${k === null ? "?" : r.spots[k]}`).join(", ")))); });
  const posted = rounds.length > 0 && s.rooms.some((r, j) => E.liveMachines(r).some((m) => E.knownRound(s, j, m).some((k) => k !== null)));
  full.push(h("h4", posted ? "The rounds, as posted for this shift" : "The rounds: none posted on this floor"),
    h("div", `${relief ? "The night watchman walks from the back office out to the second landing and back, a room a tick, and does not sit down." : `The night watchman walks from the back office out to his cubby by the lift and back, a room a tick. ${s.noRest ? "He is doubling his round and does not sit down." : "He sits two ticks in the cubby."}`} A loud noise brings him to listen for ${E.num(s.listen ?? 1, "tick")}. In a room with you his torch falls on one spot a beat. His book hangs on each landing: read, it shows where his torch will fall before you plan.`),
    h("div.ofc-scroll", h("table", h("thead", h("tr", h("th", "Room"), h("th", "Machine"), h("th", "At your spot it"), h("th", "Spot on beat 1, 2, 3"))), h("tbody", rounds))),
    h("div", "A loud noise holds every machine in the room back a beat, and what was posted for that room is then out of date until its record is read again."));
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
  const callers = panel("Other callers", S.callers.length ? S.callers.slice(-6).reverse().map((c) => h("div", { style: { font: "12.5px var(--mono)", marginBottom: "4px" } }, `${ctx.when(c.shift).split(", ").slice(1).join(", ")}: ${c.text}`)) : note("Nobody else has called yet. A neighbour who looks in at night may call, a clerk most times, and each visit is listed here."));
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
    el.append(h("div.ofc-folded.ofc-dark", keptFold("The town's papers", [h("div.grid", papers)]), keptFold("Other callers", [h("div.grid", callers, ...yours)])));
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
