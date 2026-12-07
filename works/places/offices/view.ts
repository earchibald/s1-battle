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
import { advise, follows, ORDERS } from "./policy";

// ---- transient screen state (not saved)
interface Draft { me: (Act | null)[]; bot: BotAct | null }
let draft: Draft = { me: [null, null, null], bot: null };
let sel: number | "bot" = 0;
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
@media (max-width: 900px) { .ofc-cols { grid-template-columns: 1fr; } }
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
.ofc-hall div.row { margin: 3px 0; }
.ofc-fresh .fold-body > .ofc-sheet { padding: 0; margin: 0; } .ofc-door { font-size: 13.5px; }
@media (max-width: 700px) { .ofc-sheet { padding: 12px 10px; } .ofc-sheet td, .ofc-sheet th { padding-right: 6px; } }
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
  const cw = cls === "ofc-s" ? 5.75 : cls === "ofc-ink" ? 5.4 : 6.6, box = n * 6.7, most = Math.floor((box * 1.3) / cw);
  const t = s.length > most ? s.slice(0, most + 1).replace(/[\s,;:]+\S*$/, "") : s;
  return txt(x, y, t, cls, t.length * cw > box ? { ...extra, textLength: box, lengthAdjust: "spacingAndGlyphs" } : extra);
};

// ---- the department as a plan

function deptPlan(s: Visit, p: Person | null, q: Person | null = null): SVGElement {
  const W = 1180, x0 = 10, gap = 18, top = 30, H = 98;
  const main = [0, 1, 2, 3, 4, 5, 6];
  const units = main.reduce((a, j) => a + s.rooms[j]!.spots.length, 0), u = (W - 2 * x0 - gap * 6) / units;
  const X: number[] = [], Wd: number[] = [], Y: number[] = [];
  let x = x0;
  for (const j of main) { X[j] = x; Wd[j] = s.rooms[j]!.spots.length * u; Y[j] = top; x += Wd[j]! + gap; }
  X[7] = X[2]!; Wd[7] = Math.min(Wd[2]!, 3 * u); Y[7] = top + H + 34;
  const svg = sv("svg", { class: "ofc-svg", viewBox: `0 0 ${W} ${Y[7]! + 56}`, role: "img", "aria-label": "Plan of the department: the rooms in a row from the lift landing to the back office, with the watchman and the machines" }, arrowDefs());
  const proj = E.projectWatch(s, 9), over = E.hunted(s);
  for (const j of [...main, 7]) {
    const r = s.rooms[j]!, rx = X[j]!, ry = Y[j]!, rw = Wd[j]!, rh = j === 7 ? 50 : H;
    const here = p !== null && p.room === j, seen = s.seen.includes(j);
    svg.append(sv("rect", { x: rx, y: ry, width: rw, height: rh, rx: 3, class: `ofc-room${r.kind === "landing" ? " ofc-landing" : ""}${here ? " ofc-here" : ""}${p && !p.entered.includes(j) ? " ofc-unseen" : ""}` }));
    if (j !== 7) svg.append(txt(rx + 2, top - 8, `${j}  ${r.name.toUpperCase()}`, here ? "ofc-amb" : "ofc-dim"));
    else svg.append(txt(rx + rw + 8, ry + 16, `7  ${r.name.toUpperCase()}`, here ? "ofc-amb" : "ofc-dim"), txt(rx + rw + 8, ry + 31, "off room 2: stamps and punch cards", "ofc-s"));
    if (r.kind === "landing") {
      if (E.liftsOf(s).includes(j)) svg.append(sv("rect", { x: rx + 6, y: ry + 8, width: 30, height: 30, fill: "#0e1e19", stroke: "#e6eee3" }), sv("path", { d: `M${rx + 14} ${ry + 21} l7 -8 l7 8 M${rx + 14} ${ry + 26} l7 8 l7 -8`, fill: "none", stroke: "#e6eee3", "stroke-width": 1.5 }), txt(rx + 6, ry + 50, "LIFT", "ofc-s"));
      else svg.append(txt(rx + 6, ry + 26, "NO LIFT", "ofc-s", { fill: "#e2694f" }));
      svg.append(txt(rx + 6, ry + rh - 20, j === 0 && !s.roundFrom ? "tube, shelf, cubby" : "tube, shelf", "ofc-s"), txt(rx + 6, ry + rh - 8, j === 3 ? `CLOCK +${E.clockAddsOf(s)} boxes` : "", "ofc-s"));
    } else {
      const bxs = E.boxesOf(r), sealed = bxs.filter((b) => !b.open), left = bxs.reduce((a, b) => a + (b.open ? b.layers.length - b.searched : 0), 0);
      svg.append(txt(rx + 6, ry + rh - 8, seen && p ? `${left} drawers left${sealed.length ? `, ${sealed.length} sealed` : ""}` : `about ${E.cr(r.listed)}${sealed.length ? `, ${sealed.length} sealed` : ""}`, "ofc-s"));
      // A seal for two callers with a neighbour's name on it already: the second signature, shown where it waits.
      const pairBox = bxs.find((b) => b.pair && !b.open && b.sigs.length);
      if (pairBox) svg.append(fit(rx + 6, ry + rh - 22, `${pairBox.sigs.join(" and ")} signed the ${pairBox.name}`, Math.floor(rw / 6.7), "ofc-good"));
      E.liveMachines(r).forEach((m, i) => {
        const k = s.known[`${j}:${m.name}:c0`], mx = rx + ((k ?? (i + 1)) + 0.5) * u * (j === 7 ? Wd[7]! / (3 * u) : 1);
        svg.append(machineToken(m.name, Math.min(mx, rx + rw - 12), ry + (j === 7 ? 20 : 40), 8, k === undefined));
      });
    }
    if (p && !p.entered.includes(j)) svg.append(txt(j === 7 ? rx + 6 : rx + rw - 6, ry + 14, `${E.CH_ROOM} charge`, "ofc-s", j === 7 ? {} : { "text-anchor": "end" }));
    // When the watchman will be in this room, in ticks from now.
    const when = proj.map((room, i) => (room === j ? i + 1 : 0)).filter((t) => t > 0);
    // Ticks that follow one another are written as a run ("5 to 7"), so the line fits under the narrowest room.
    const runs: string[] = [];
    for (let i = 0; i < Math.min(when.length, 4); i++) {
      let k = i;
      while (k + 1 < Math.min(when.length, 4) && when[k + 1] === when[k]! + 1) k++;
      runs.push(k > i ? `${when[i]} to ${when[k]}` : String(when[i]));
      i = k;
    }
    if (when.length && !over) svg.append(txt(rx + 2, ry + rh + 13, `due in ${runs.join(", ")} ${when.length === 1 && when[0] === 1 ? "tick" : "ticks"}`, "ofc-s", { fill: "#8fb0dc" }));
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
  const wj = s.watch, wx = X[wj]! + Wd[wj]! - 20, wy = Y[wj]! + (wj === 7 ? 30 : 20);
  const nxt = proj[0]!;
  if (nxt !== wj) {
    const tx = nxt === 7 || wj === 7 ? wx : nxt > wj ? X[nxt]! + 14 : X[nxt]! + Wd[nxt]! - 14, ty = nxt === 7 || wj === 7 ? Y[nxt]! + 20 : wy;
    svg.append(sv("line", { x1: wx, y1: wy, x2: tx, y2: ty, stroke: "#f0d36a", "stroke-width": 2, "stroke-dasharray": "5 3", "marker-end": "url(#ofc-arr-w)" }));
  }
  svg.append(watchToken(wx, wy, 11));
  if (p && p.out === null) {
    const r = s.rooms[p.room]!, sc = p.room === 7 ? Wd[7]! / r.spots.length : u;
    const px = X[p.room]! + (p.spot + 0.5) * sc - 10, py = Y[p.room]! + (p.room === 7 ? 34 : 70);
    svg.append(tenderToken(px + 22, py - 2, 7), youToken(px, py - 4, 11, p.cover !== null));
  }
  if (q && q.out === null) {
    const r = s.rooms[q.room]!, sc = q.room === 7 ? Wd[7]! / r.spots.length : u;
    const qx = X[q.room]! + (q.spot + 0.5) * sc - 10, qy = Y[q.room]! + (q.room === 7 ? 16 : 46);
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
      // After a noise a machine's round is out of date: say so, or the plan looks safe when nobody knows.
      if (k === undefined && m.kind !== "shut") { out.push({ text: `${m.name}: round not known, read its record`, bad: false, unsure: true }); continue; }
      // A machine running rough is one spot off its round on one beat of the three: the spots beside it are not safe.
      if (k !== undefined && Math.abs(k - st.spot) === 1 && room.rough === m.name && E.lampIn(s, p.room) >= E.LAMP_ROUGH && !(bot && bot[1] === "hold" && bot[2] === m.name && bot[0] === c)) {
        if (m.kind === "knock" || (m.kind === "take" && p.hands.some((a) => a.paper))) out.push({ text: `${m.name} running rough: it may come through here`, bad: false, unsure: true });
        continue;
      }
      if (k === undefined || k !== st.spot) continue;
      if (bot && bot[0] === c && bot[1] === "hold" && bot[2] === m.name && p.tender.motors >= m.push) { out.push({ text: `tender holds the ${m.name}`, bad: false }); continue; }
      if (m.kind === "shut") { if (["search", "stamp", "sign", "shoulder", "memo"].includes(st.act[0])) out.push({ text: "commissionaire in the way: BLOCKED", bad: true }); continue; }
      if (bot && bot[0] === c && bot[1] === "shield" && p.tender.took < p.tender.plating) { out.push({ text: `tender takes the ${m.name}`, bad: false }); continue; }
      if (m.kind === "take") { if (p.hands.some((a) => a.paper)) out.push({ text: "shredder takes a paper from your hand", bad: true }); continue; }
      out.push({ text: `${m.name}: KNOCKED FLAT`, bad: true });
    }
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
  if (v === "shield") return "shield you";
  if (v === "hold") return `hold the ${tg}`;
  if (v === "lift") return "lift a key off his ring";
  if (v === "tool") return p.tender.tool === "horn" ? `horn: send him to room ${tg}` : `${p.tender.tool} the ${named === "door" ? "far door" : named}`;
  if (v === "force") return `force the ${named === "door" ? "far door" : named}`;
  return `carry ${named}`;
};

type Group = "take" | "seal" | "move" | "hide";
const GROUPS: [Group, string][] = [["take", "Search and take"], ["seal", "Seals"], ["move", "Move, and clear the way"], ["hide", "Wait and hide"]];
const GROUP_OF: Record<string, Group> = { search: "take", read: "take", take: "take", sign: "seal", stamp: "seal", operate: "seal", memo: "seal", stay: "move", shoulder: "move", feed: "move", help: "move", hide: "hide" };
interface Opt { key: string; label: string; hint?: string; act: Act; group: Group }
function personOptions(s: Visit, p: Person, q: Person | null = null): Opt[] {
  const room = s.rooms[p.room]!, out: Opt[] = [];
  const add = (label: string, act: Act, hint?: string) => out.push({ key: "", label, act, hint, group: GROUP_OF[act[0]] ?? "move" });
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
  // Lettered in the order the planner shows them: a group at a time.
  const order = GROUPS.map(([g]) => g);
  out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  out.forEach((o, i) => { o.key = i < 26 ? String.fromCharCode(97 + i) : ""; });
  return out;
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
interface BotOpt { label: string; hint?: string; verb: E.BotVerb; target: string | null }
function tenderOptions(s: Visit, p: Person): BotOpt[] {
  const room = s.rooms[p.room]!, t = p.tender, out: BotOpt[] = [];
  const loud = t.silent > 0 ? `quiet (tread ${t.silent})` : "LOUD";
  out.push({ label: "shield you", verb: "shield", target: p.name, hint: t.took < t.plating ? `plating ${t.plating - t.took} left` : "no plating left" });
  for (const m of E.liveMachines(room)) out.push({ label: `hold the ${m.name}`, verb: "hold", target: m.name, hint: t.motors > m.push ? "holds it, no plating used" : t.motors === m.push ? "holds it, uses a plating" : `force ${t.motors} against push ${m.push}: shoved aside` });
  const door = room.door && !E.hasKey(s, p.room) ? room.door : null;
  if (door) out.push({ label: "force the far door", verb: "force", target: "door", hint: `force ${t.motors} against ${door.force}, ${loud}` });
  for (const b of E.boxesOf(room)) if (!b.open && b.brute.force !== undefined) out.push({ label: `force the ${b.name}`, verb: "force", target: b.name, hint: `force ${t.motors} against ${b.brute.force}, ${loud}; the packet pays nobody` });
  if (t.tool && t.uses > 0) {
    if (t.tool === "saw") {
      if (door) out.push({ label: "saw the far door", verb: "tool", target: "door", hint: `1 of ${t.uses} cuts, ${loud}` });
      for (const b of E.boxesOf(room)) if (!b.open && b.brute.cut !== undefined) out.push({ label: `saw the ${b.name}`, verb: "tool", target: b.name, hint: `cut ${b.cuts + 1} of ${b.brute.cut}, ${loud}` + (b.wage ? "; the packet pays nobody" : "") });
    } else if (t.tool === "jack") {
      if (door) out.push({ label: "jack the far door", verb: "tool", target: "door", hint: `force ${t.motors + 2} against ${door.force}, silent` });
      for (const b of E.boxesOf(room)) if (!b.open && b.brute.force !== undefined) out.push({ label: `jack the ${b.name}`, verb: "tool", target: b.name, hint: `force ${t.motors + 2} against ${b.brute.force}, silent` });
    } else for (const r of [0, 3, 6]) out.push({ label: `horn: send him to room ${r}`, verb: "tool", target: String(r), hint: "he listens there for 2 ticks" });
  }
  for (const a of room.floor.filter((x) => x.hands === 1)) out.push({ label: `carry ${E.worth(a)}`, verb: "carry", target: `#${a.id}`, hint: `frame ${t.load.length} of ${t.frame}` });
  if (E.wmIn(s, p.room)) out.push({ label: "lift a key off his ring", verb: "lift", target: null, hint: t.silent > 0 ? `a pass key; uses tread (${t.silent})` : "no tread: the keys jingle" });
  return out;
}

// ---- the room: a floor, and a timetable of three beats

function roomPlan(s: Visit, p: Person, steps: Step[], hz: Hazard[][], bot: BotAct | null, pick: (a: Act) => void, pickBeat: (c: number) => void, mate: { q: Person; steps: Step[] | null } | null = null): SVGElement {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
  const W = 860, gx = 62, fw = W - gx - 30, sw = fw / n, fy = 30, fh = 200, ly = fy + fh + 26, lh = 54;
  const chars = Math.floor((sw - 30) / 6.7);
  const wrap = (text: string): string[] => { const out: string[] = []; let cur = ""; for (const w of text.split(" ")) { if (cur && (cur + " " + w).length > chars) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; } if (cur) out.push(cur); return out; };
  const svg = sv("svg", { class: "ofc-svg", viewBox: `0 0 ${W} ${ly + 3 * (lh + 4) + 24}`, role: "img", "aria-label": `Plan of the ${room.name}: its spots, fittings and cover, and where each machine, the torch and you will be on each of the three beats` }, arrowDefs());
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
      if (c === 0) svg.append(txt(tx, fy + fh - 34, "TORCH, BEAT 1", "ofc-s", { "text-anchor": "middle", fill: "#f0d36a" }));
    });
  }
  // Spots and what stands at each.
  room.spots.forEach((name, sp) => {
    const x = gx + sp * sw;
    const g = sv("g", { onclick: () => pick(["stay", name]) }, sv("rect", { x, y: fy, width: sw, height: fh, class: "ofc-tile", "fill-opacity": wm ? 0.55 : 1 }));
    g.append(sv("title", {}, `Stand at the ${name}`));
    svg.append(g, txt(x + 6, fy + 14, name.toUpperCase(), "ofc-dim"));
    let y = fy + 30;
    const item = (lines: [string, string][], click: (() => void) | null, icon: SVGElement | null, tip: string) => {
      const hgt = lines.length * 12 + 6;
      const gi = sv("g", { onclick: click ?? undefined }, sv("rect", { x: x + 4, y: y - 11, width: sw - 8, height: hgt, rx: 2, fill: "#10231d", stroke: "#3c5a4e" }), sv("title", {}, tip));
      if (icon) gi.append(icon);
      lines.forEach(([t, cls], i) => gi.append(fit(x + 24, y + i * 12, t, chars, cls)));
      svg.append(gi);
      y += hgt + 4;
    };
    for (const t of room.things) {
      if (t.t === "machine" || t.spot !== sp) continue;
      if (t.t === "box") {
        const left = t.layers.length - t.searched;
        const ic = sv("g", {}, sv("rect", { x: x + 8, y: y - 8, width: 12, height: 14, fill: t.open ? "#3f8a6d" : "#8a6a2a", stroke: "#e6eee3" }), sv("line", { x1: x + 8, y1: y - 1, x2: x + 20, y2: y - 1, stroke: "#e6eee3" }));
        const lines: [string, string][] = [[t.name, "ofc-t"]];
        if (!t.open) {
          const need = E.missing(s, idx, t).map((m) => (m.startsWith("this room") ? "clock" : m.startsWith("two") ? `signatures ${t.sigs.length}/2` : "stamp"));
          for (const l of wrap(`SEALED: needs ${need.join(", ")}`)) lines.push([l, "ofc-amb"]);
          const alt = [t.brute.cut !== undefined ? `saw ${t.cuts}/${t.brute.cut}` : "", t.brute.force !== undefined ? `force ${t.brute.force}` : ""].filter(Boolean).join(", ");
          for (const l of wrap(`${t.wage ? `wage packet ${E.cr(t.wage)}; ` : ""}${t.pair ? (t.sigs.length ? `${t.sigs[0] === p.name ? "you have" : `${t.sigs[0]} has`} signed: one more name opens it` : "two callers only") : alt ? `or ${alt}` : "no tool opens it"}`)) lines.push([l, "ofc-s"]);
        } else lines.push([left > 0 ? `${E.num(left, "drawer")} to search` : "empty", left > 0 ? "ofc-good" : "ofc-s"]);
        const act: Act = !t.open && t.wants.includes("two") && !t.sigs.includes(p.name) ? ["sign", t.name] : ["search", t.name];
        item(lines, () => pick(act), ic, `${act[0]} the ${t.name}`);
      } else if (t.t === "read") {
        const ic = sv("path", { d: `M${x + 8} ${y - 8} h10 v12 h-10 z M${x + 11} ${y - 4} h4 M${x + 11} ${y - 1} h4`, fill: "#efe9d6", stroke: "#1d2a25" });
        item([[t.name, "ofc-t"], [`the ${t.of}'s round${t.read ? ", read" : ""}`, "ofc-s"]], () => pick(["read", t.name]), ic, `Read the ${t.name}`);
      } else {
        const ic = sv("g", {}, sv("circle", { cx: x + 14, cy: y - 2, r: 6.5, fill: "#efe9d6", stroke: "#1d2a25" }), sv("path", { d: `M${x + 14} ${y - 2} v-4 M${x + 14} ${y - 2} h3`, stroke: "#1d2a25" }));
        item([["time clock", "ofc-t"], [t.punched.length ? "punched" : "not punched", t.punched.length ? "ofc-good" : "ofc-amb"]], () => pick(["operate", t.name]), ic, "Punch the time clock");
      }
    }
    for (const a of room.floor.filter((f) => (f.spot ?? 1) === sp)) {
      item([[E.worth(a), "ofc-good"], ["on the floor", "ofc-s"]], () => pick(["take", `#${a.id}`]), sv("path", { d: `M${x + 14} ${y - 9} l6 6 l-6 6 l-6 -6 z`, fill: "#7fd4a0" }), `Take ${a.name}`);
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
  if (wm) svg.append(watchToken(gx - 32, fy + 22, 13), txt(gx - 32, fy + 50, "watchman", "ofc-s", { "text-anchor": "middle", fill: "#f0d36a" }), txt(gx + 8, fy + 28, s.book ? "" : "torch not known", "ofc-amb"));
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
  ms.forEach((m, mi) => {
    const k = E.knownRound(s, idx, m), off = (mi - (ms.length - 1) / 2) * 22 - sw * 0.18;
    const rough = room.rough === m.name && E.lampIn(s, idx) >= E.LAMP_ROUGH;
    for (let c = 0; c < 3; c++) {
      const held = bot !== null && bot[0] === c && bot[1] === "hold" && bot[2] === m.name;
      if (k[c] === null) { for (const sp of new Set(prior[m.name] ?? [])) if (sp < n) svg.append(machineToken(m.name, cx(sp) + off, lcy(c), 8, true), txt(cx(sp) + off + 10, lcy(c) - 6, "?", "ofc-s")); continue; }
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
    if (st.spot !== steps[c]!.spot) svg.append(fit(x, y + 20, st.cover ? `in ${st.cover}` : actText(st.act, room, mate.q).replace(/^stand at the .*|^stand where you are$/, "stands"), Math.floor(sw * 0.5 / 6.7), "ofc-s", { "text-anchor": "middle", fill: "#8fc8ee" }));
  });
  steps.forEach((st, c) => {
    const x = cx(st.spot) + sw * 0.2, y = lcy(c), bad = hz[c]!.some((z) => z.bad);
    if (bad) svg.append(sv("rect", { x: gx + st.spot * sw + 2, y: y - lh / 2 + 3, width: sw - 4, height: lh - 6, class: "ofc-danger" }));
    svg.append(youToken(x, y - 8, 10, st.cover !== null && !st.entering));
    if (bot && bot[0] === c && bot[1] !== "hold") svg.append(tenderToken(x + 24, y - 8, 7));
    svg.append(fit(Math.min(x, W - 34 - (sw * 0.3)), y + 20, st.cover ? `in ${st.cover}` : actText(st.act, room, p), Math.floor(sw * 0.95 / 6.7), bad ? "ofc-red" : "ofc-amb", { "text-anchor": "middle" }));
  });
  const legendY = ly + 3 * (lh + 4) + 14;
  let lx = gx;
  for (const m of ms) {
    svg.append(machineToken(m.name, lx + 8, legendY - 4, 7), txt(lx + 20, legendY, `${m.name}: ${M_DOES[m.kind]} (push ${m.push})`, "ofc-s"));
    lx += 36 + (m.name.length + M_DOES[m.kind]!.length + 12) * 5.9;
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
  return h("div", h("div.ofc-card", h("span.ofc-lab", { style: { margin: "0 8px 0 0" } }, "Time card"), boxes,
    h("span.ofc-cost", p.over ? "FULL: ON OVERTIME" : `${E.num(p.boxes, "box")} left, ${E.num(w, "walk")} to a lift: ${spare > 0 ? `${E.num(spare, "turn")} to spare` : spare === 0 ? "none to spare" : "TOO FEW TO WALK OUT"}`)));
}
function carryPanel(ctx: Ctx, s: Visit, p: Person, doFree: (what: N.FreeAct, id?: string) => void): HTMLElement {
  const room = s.rooms[p.room]!, t = p.tender, landing = room.kind === "landing";
  const row = (a: Art, where: "hand" | "pocket" | "tender") => h("div.it", h("span", E.worth(a)), h("span",
    where === "hand" && a.hands < 2 ? button(a.hands === 0 ? "pocket" : "to tender", () => doFree("load", `#${a.id}`)) : null,
    where === "tender" ? button("to hand", () => doFree("load", `#${a.id}`)) : null,
    landing && a.tube ? button("tube", () => doFree("tube", `#${a.id}`)) : null,
    button(landing ? "shelf" : "drop", () => doFree("drop", `#${a.id}`))));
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
/** The five orders' keys, with shift held as for the free things between turns: none of W B D S T C L. */
const ORDER_KEY: Record<(typeof ORDERS)[number], string> = { with: "M", work: "R", watch: "K", wait: "H", home: "G" };
/** Whether an order's button is live: the same test for the press and the key. */
const orderLive = (ctx: Ctx, q: Person, o: (typeof ORDERS)[number]): boolean => q.out === null && (!N.orderRefused(ctx, o) || N.orderOf(ctx) === o);
function giveOrder(ctx: Ctx, o: (typeof ORDERS)[number]): void {
  const d = N.setOrder(ctx, o);
  if (!d.ok) toast(d.text[0] ?? "That cannot be done.", "bad");
  ctx.redraw();
}
/** The neighbour signed in with you: who, their card, where, what they carry, and the five printed orders. */
function mateStrip(ctx: Ctx, s: Visit, p: Person, q: Person): HTMLElement {
  const order = N.orderOf(ctx), w = E.walksOut(s, q.room), carry = E.carried(q).filter((a) => a.name !== "door key");
  const where = q.out !== null ? `${E.howLeft(q)}` : q.room === p.room ? `beside you in room ${q.room}${q.cover ? `, in the ${q.cover}` : ""}` : `in room ${q.room}, the ${s.rooms[q.room]!.name}`;
  const btns = ORDERS.map((o) => {
    const why = N.orderRefused(ctx, o);
    return button(`${ORDER_KEY[o]}  ${N.ORDER_LABEL[o]}`, () => giveOrder(ctx, o),
      { tone: order === o ? "go" : "plain", disabled: !orderLive(ctx, q, o), title: `${why || `${q.name} ${N.ORDER_TEXT[o]}. One press, no charge.`} Shift ${ORDER_KEY[o]}.` });
  });
  return h("div.ofc-mate",
    h("div.hd", h("b", `SIGNED IN WITH YOU: ${q.name.toUpperCase()}`), h("span", `the ${q.tender.name}`),
      q.out === null ? h("span", `${E.num(q.boxes, "box")} left, ${E.num(w, "walk")} to a lift${q.over ? ", ON OVERTIME" : ""}`) : null, h("span", where), h("span", `order: ${N.ORDER_LABEL[order]}`)),
    h("div.carry", carry.length ? `Carries ${carry.map(E.worth).join(", ")}. ` : "Carries nothing yet. ", `Safe whatever happens: ${N.homeText(N.takeHome(q, false))}. Each of you takes home what you carry; a seal that asks for two opens when you have both signed it.`),
    q.out === null ? h("div.orders", btns) : null);
}
function logPanel(lines: string[]): HTMLElement {
  const box = h("div.ofc-log", lines.slice(-40).map((l) => {
    const cls = /^TURN /.test(l) ? "turn" : /^Beat \d/.test(l) ? "beat" : /shown out|knocked|LOUD|OVERTIME|WATCHMAN IS|took .* out of|could not get near|held\.$|it held/i.test(l) ? "bad" : /picked up|pocketed|wage packet|It opens|Sent up|found the key|punched|sawed through|forced the|jacked|slipped a key|more boxes/.test(l) ? "good" : "";
    return h(`div${cls ? "." + cls : ""}`, l);
  }));
  setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
  return box;
}

// ---- the visit

function visitScreen(el: HTMLElement, ctx: Ctx, s: Visit, p: Person): () => void {
  const S = N.sl(ctx), dept = N.deptById(S.night!.dept), room = s.rooms[p.room]!, wmHere = E.wmIn(s, p.room);
  const key = `${S.night!.shift}:${p.room}:${p.turns}:${p.walks}:${p.overWalks}`;
  if (key !== draftKey) { draft = { me: [null, null, null], bot: null }; sel = 0; draftKey = key; }
  if (draft.bot && !tenderOptions(s, p).some((o) => o.verb === draft.bot![1] && o.target === draft.bot![2])) draft.bot = null;
  // The neighbour signed in with you: under KEEP WATCH, in your room, they call the torch, so you see it as the book would show it.
  const q = N.mateOf(ctx), called = N.torchCalled(ctx), tv: Visit = called && !s.book ? { ...s, book: true } : s;
  const acts = resolved(p, draft), steps = project(s, p, acts), hz = hazards(tv, p, steps, draft.bot);
  const plan: E.Plan = { me: acts, bot: draft.bot };
  let qPlan: E.Plan | null = null;
  try { qPlan = q ? N.matePlan(ctx, plan) : null; } catch { qPlan = null; }
  const qSteps = q && qPlan ? project(s, q, qPlan.me) : null;
  const redraw = () => ctx.redraw();
  const tell = (d: E.Done) => { if (!d.ok) toast(d.text[0] ?? "That cannot be done.", "bad"); redraw(); };
  const pick = (a: Act) => { if (p.over) return; const c = sel === "bot" ? 0 : sel; draft.me[c] = a; sel = c < 2 ? c + 1 : c; redraw(); };
  const pickBeat = (c: number) => { sel = c; redraw(); };
  const pickBot = (o: BotOpt) => { const beat = draft.bot ? draft.bot[0] : 0; draft.bot = [beat, o.verb, o.target]; redraw(); };
  const play = () => tell(N.playTurn(ctx, plan));
  const doFree = (what: N.FreeAct, id?: string) => tell(N.free(ctx, what, id));
  const doWalk = (to: number | "back", useKey = false) => tell(N.walk(ctx, to, useKey));

  const d = E.path(s.watch, p.room).length - 1, hunt = E.hunted(s);
  el.append(h("h2", "The Offices"));
  el.append(h("div.ofc-head", h("span", dept.name), h("span", dept.floor), h("span", room.name), h("span", `room ${p.room} of 7`), h("span", `turn ${p.turns + 1}`), h("span", `charge spent ${p.charge}`)),
    h("div.ofc-sub", h("b", "WATCHMAN  "), wmHere ? h("span.bad", "HERE, in this room") : `${E.wmWhere(s)}, ${E.num(d, "room")} from you`, `, ${E.watchText(s)}. A tick is any turn played or room walked.`),
    h("div.ofc-sub", h("b", `${N.KNOWN[dept.id]?.label ?? "FILED HERE"}  `), N.KNOWN[dept.id]?.text ?? dept.filed,
      dept.floor === "Ground floor" ? null : [h("br"), h("b", `${dept.floor.toUpperCase()}: ${N.FLOOR[dept.floor]!.ask.label}  `), N.FLOOR[dept.floor]!.ask.text]));
  if (q) el.append(mateStrip(ctx, s, p, q));
  if (p.over) el.append(h("div.ofc-banner.bad", `CARD FULL: ON OVERTIME. You can walk and do free things, but not play a turn. The watchman needs ${E.num(d, "tick")} to reach you; the nearest lift is ${E.num(E.walksOut(s, p.room), "walk")} away. Reach it first and you keep everything.`));
  else if (wmHere) el.append(h("div.ofc-banner.bad", "THE NIGHT WATCHMAN IS IN THE ROOM. Nobody walks out until a turn has been played here. Anyone on the spot his torch falls on, and not in cover, is shown out. A turn of only hiding or standing costs no charge, and fills a box."));
  else if (hunt === null && E.projectWatch(s, 1)[0] === p.room && p.room !== 0) el.append(h("div.ofc-banner", "The watchman walks into this room on the next tick. If you are still here he will stand over the turn after this one."));
  // A first visit: the three things the card, the plan and the landing are for. Gone once a visit has been settled.
  if (S.history.length === 0) el.append(h("div.ofc-first",
    h("div.ofc-lab", "Your first visit"),
    h("p", h("b", "The time card. "), "Every turn you play fills a box and so does every room you walk into, and the boxes marked w are your walk back to the nearest lift: stop before you spend into them."),
    h("p", h("b", "The watchman. "), "His round is posted and he moves a room for each box you fill, which is a tick: under each room the plan says, in blue, in how many ticks he is due there, so be out of that room by then, or in cover."),
    h("p", h("b", "The tube. "), `On a landing, paper and small things go up the tube at no cost, ${E.tubeOf(s)} a landing, and what goes up is yours whatever happens afterwards.`)));
  if (!p.over) for (const line of roughLines(s, p)) el.append(h("div.ofc-banner", line));
  el.append(deptPlan(s, p, q), timeCard(ctx, s, p));

  // The plan for this turn.
  const cost = E.turnCharge(s, p, plan), bad = hz.some((x) => x.some((z) => z.bad));
  const slot = (c: number) => h(`div.ofc-slot${sel === c ? ".sel" : ""}`, { onclick: () => pickBeat(c) }, h("span.k", `Beat ${c + 1}${draft.me[c] ? "" : " (as you are)"}`), steps[c]!.cover && !steps[c]!.entering ? `stay in the ${steps[c]!.cover}` : actText(acts[c]!, room, p),
    hz[c]!.map((z) => h(`span.${z.bad ? "warn" : z.unsure ? "unsure" : "ok"}`, z.text)));
  const botSlot = h(`div.ofc-slot${sel === "bot" ? ".sel" : ""}`, { onclick: () => { sel = "bot"; redraw(); } }, h("span.k", `Tender: one act${draft.bot ? `, on beat ${draft.bot[0] + 1}` : ""}`), draft.bot ? botText(draft.bot, p, room) : "nothing");
  const opts = personOptions(s, p, q), bots = tenderOptions(s, p);
  // What a careful caller would do with this turn: marked on the acts, and offered whole.
  let careful: ReturnType<typeof advise> = null;
  if (!p.over) { try { careful = advise(s, p, q, called); } catch { careful = null; } }
  const same = (a: Act, b: Act) => a[0] === b[0] && (a[1] ?? null) === (b[1] ?? null);
  const showCareful = careful !== null && (careful.worth || wmHere);
  const beatsFor = (o: Opt) => (showCareful ? [0, 1, 2].filter((c) => same(careful!.plan.me[c]!, o.act)) : []);
  const actBtn = (o: Opt) => {
    const on = beatsFor(o), b = button("", () => pick(o.act), { title: on.length ? `${o.hint ? `${o.hint}. ` : ""}A careful caller would do this on beat ${on.map((c) => c + 1).join(" and ")}.` : o.hint });
    b.replaceChildren("[ ", h("b", o.key), o.label, on.length ? h("i", `beat ${on.map((c) => c + 1).join(", ")}`) : "", " ]");
    if (on.length) b.classList.add("ofc-sug");
    if (sel !== "bot" && on.includes(sel)) b.classList.add("now");
    return b;
  };
  const pencil = () => { if (!careful) return; draft.me = [...careful.plan.me]; draft.bot = careful.plan.bot ? [...careful.plan.bot] as BotAct : null; sel = 0; redraw(); };
  // A search with nowhere to put what it finds puts it on the floor: say so, and offer to leave the cheapest thing carried.
  const finds = showCareful && careful ? careful.plan.me.filter((a) => a[0] === "search") : [];
  const space = E.HANDS - E.held(p) + (p.tender.frame - p.tender.load.length);
  const srAt = showCareful && careful ? careful.plan.me.findIndex((a) => a[0] === "search" && a[1] === "strongroom") : -1;
  const findsFirst = srAt > 0 && careful!.plan.me.slice(0, srAt).some((a) => a[0] === "search" || a[0] === "take");
  const bothHands = srAt >= 0 && (E.held(p) > 0 || findsFirst);
  // For the prize anything in hand may go; to make room for a drawer, only what is worth less than a drawer usually holds.
  const cheapest = (space === 0 ? [...p.hands, ...p.tender.load] : p.hands).filter((a) => a.hands === 1 && (bothHands || a.value < 50)).sort((x, y) => x.value - y.value)[0];
  const makeRoom = finds.length && (space === 0 || bothHands)
    ? h("span", bothHands ? `The prize takes both hands, and ${E.held(p) > 0 ? "yours are not empty" : "this turn finds something before it"}: search the strongroom with nothing in hand, or the prize goes on the floor.`
      : "Hands and tender are full: what a search finds goes on the floor.",
      cheapest ? button(`Leave the ${cheapest.name} (${E.cr(cheapest.value)}) here`, () => { const d = N.free(ctx, "drop", `#${cheapest.id}`); if (!d.ok) toast(d.text[0]!, "bad"); ctx.redraw(); }, { title: "Put it down on this spot. It stays in the room, and anyone may pick it up." }) : null)
    : null;
  const carefulLine = careful === null ? null
    : !showCareful ? h("div.ofc-careful", h("b", "A careful caller"), "would not spend a box on this room now: nothing in reach is worth one. Walk on, or back to a lift.")
    : h("div.ofc-careful", h("b", wmHere && !careful.worth ? "With the watchman in the room a careful caller would" : "A careful caller would"),
      careful.plan.me.map((a, c) => h("span", `${c + 1} ${actText(a, room, p)}`)),
      careful.plan.bot ? h("span", `tender, beat ${careful.plan.bot[0] + 1}: ${botText(careful.plan.bot, p, room)}`) : null,
      button("Pencil it in", pencil, { title: "Fill the three beats and the tender's act with these. You can change any of them before you play the turn." }), makeRoom);
  const groupRows = GROUPS.map(([g, label]) => {
    const mine = opts.filter((o) => o.group === g);
    if (!mine.length && g !== "hide") return null;
    return h("div.ofc-group", h("div.ofc-lab", label), h("div.ofc-acts", mine.map(actBtn),
      g === "hide" ? button("as you are", () => { draft.me[sel as number] = null; redraw(); }, { title: "Clear this beat: stand where you are, or stay in the cover you are in. Backspace." }) : null));
  });
  const tenderRow = h("div.ofc-group", h("div.ofc-lab", "Tender"), h("div.ofc-acts",
    h("span", { style: { font: "12px var(--mono)", alignSelf: "center" } }, draft.bot ? `${botText(draft.bot, p, room)}, on beat ${draft.bot[0] + 1}` : "nothing planned"),
    (() => { const b = button("", () => { sel = "bot"; redraw(); }, { title: `${E.num(bots.length, "act")} on offer here` }); b.replaceChildren("[ ", h("b", "4"), "choose its one act ]"); return b; })()));
  const planBody = p.over ? [note("No turn can be played on a full card. Walk for a lift.")] : [
    h("div.ofc-slots", slot(0), slot(1), slot(2), botSlot),
    q && qPlan ? h("div.ofc-matebeats", h("b", `${q.name}, beside you:`), qPlan.me.map((a, c) => h("span", `${c + 1} ${qSteps?.[c]?.cover && !qSteps[c]!.entering ? `stays in the ${qSteps[c]!.cover}` : actText(a, room, q)}`)),
      qPlan.bot ? h("span", `${q.tender.name}, beat ${qPlan.bot[0] + 1}: ${botText(qPlan.bot, q, room).replace("shield you", `shield ${q.name}`)}`) : null,
      called ? h("span", { style: { color: "#f0d36a" } }, "calling the torch") : null)
      : q && q.out === null && q.room !== p.room ? h("div.ofc-matebeats", h("b", `${q.name}`), `is in room ${q.room}, not in this turn.`) : null,
    sel === "bot" ? [
      h("div.ofc-lab", "The tender's one act this turn"),
      h("div.ofc-acts", bots.map((o) => button(o.label + (o.hint ? `: ${o.hint}` : ""), () => pickBot(o), { tone: draft.bot && draft.bot[1] === o.verb && draft.bot[2] === o.target ? "go" : "plain" })), button("nothing", () => { draft.bot = null; redraw(); })),
      draft.bot ? h("div.ofc-acts", h("span.ofc-lab", { style: { margin: "4px 6px 0 0" } }, "on beat"), [0, 1, 2].map((c) => button(String(c + 1), () => { draft.bot![0] = c; redraw(); }, { tone: draft.bot![0] === c ? "go" : "plain" }))) : null,
    ] : [
      carefulLine,
      h("div.ofc-lab", `Your act on beat ${(sel as number) + 1}: one beat each${showCareful ? ". Amber marks the careful caller's turn" : ""}`),
      groupRows, tenderRow,
    ],
    h("div.row", button(wmHere && cost === 0 && !draft.bot && acts.every(([v]) => v === "hide" || v === "stay") ? "Keep out of his sight" : "Play the turn", play, { tone: bad ? "warn" : "go", title: "Enter" }),
      h("span.ofc-cost", `3 beats, 1 box, ${cost} charge${bad ? ". As planned, something goes wrong: see the beats" : ""}`)),
  ];

  // Free things: walking, the landing, the tender's frame.
  const w1 = E.projectWatch(s, 1)[0];
  const walkBtn = (to: number | "back", j: number, keyName: string): HTMLElement[] => {
    const r = s.rooms[j]!, on = to !== "back", shut = on && j !== 7 && room.door !== null && !E.hasKey(s, p.room), ch = E.walkCharge(p, j);
    const warn = w1 === j && j !== 0 ? (p.over ? "he will be there: SHOWN OUT" : "he will be in that room") : s.watch === j && w1 === p.room ? (p.over ? "you meet him in the doorway: SHOWN OUT" : "you pass him in the doorway") : "";
    const b = button(`${keyName}  ${on ? "Walk on" : "Walk back"} to room ${j}, ${r.name}`, () => doWalk(to), { disabled: wmHere || shut, tone: warn.includes("SHOWN") ? "warn" : "plain", title: shut ? E.doorText(s, p.room) : undefined });
    const along = q && follows(N.orderOf(ctx), q, p, s, to) ? `; ${q.name} walks with you` : "";
    const out = [h("div.row", b, h("span.ofc-cost", shut ? E.doorText(s, p.room) : `${p.boxes > 0 ? "1 box" : "no box: overtime"}, ${ch} charge${warn ? `; ${warn}` : ""}${along}`))];
    if (shut && s.passkeys > 0) out.push(h("div.row", button(`Use a pass key on the far door (${s.passkeys})`, () => doWalk(to, true), { disabled: wmHere })));
    return out;
  };
  const freeBody: (HTMLElement | HTMLElement[] | null)[] = [
    room.exits.flatMap((j) => walkBtn(j, j, j === 7 ? "D" : "W")), room.back !== null ? walkBtn("back", room.back, "B") : null,
    h("div.row", button("S  Stow hands on the tender", () => doFree("stow"), { disabled: !p.hands.some((a) => a.hands < 2) })),
  ];
  if (room.kind === "landing") {
    const tubeLeft = E.tubeOf(s) - (p.tubed[String(p.room)] ?? 0);
    freeBody.push(h("div.ofc-lab", "On this landing, free"),
      h("div.row", button("T  Tube the dearest that will go", () => doFree("tubeBest"), { disabled: tubeLeft <= 0 || !E.carried(p).some((a) => a.tube && a.hands === 1) }), h("span.ofc-cost", `${tubeLeft} of ${E.tubeOf(s)} left here; paper (p) and small things (t) only`)),
      p.room === 3 ? h("div.row", button(`C  Punch the clock: ${E.clockAddsOf(s)} more boxes`, () => doFree("clock"), { disabled: p.clocked.includes(3) || p.boxes <= 0, tone: "go" }), h("span.ofc-cost", p.clocked.includes(3) ? "punched" : "once")) : null,
      room.shelf && room.shelf.length ? h("div", h("div.ofc-lab", `Shelf  ${room.shelf.length} of ${E.SHELF}`), room.shelf.map((a) => h("div.row", h("span", { style: { font: "12.5px var(--mono)" } }, E.worth(a)), button("take", () => doFree("offShelf", `#${a.id}`))))) : null,
      E.liftsOf(s).includes(p.room) ? h("div.row", button("L  Leave by the lift", () => doFree("leave"), { disabled: wmHere, tone: "go" }), h("span.ofc-cost", `you keep all you carry: ${N.homeText(N.takeHome(p, true))}`))
        : h("div.row", h("span.ofc-cost", `No lift on this landing. The lift is ${E.num(E.walksOut(s, p.room), "walk")} back, at room 0.`)));
  }
  const dirRows = E.directory(s).map((r) => [String(r.room), r.name, r.note]);
  const sr = E.strongroomOf(s), prize = E.prizeIn(s);
  el.append(h("div.ofc-cols",
    h("div", roomPlan(tv, p, steps, hz, draft.bot, pick, pickBeat, q && q.out === null && q.room === p.room ? { q, steps: qSteps } : null), panel("This turn", planBody),
      h("div.ofc-keys", h("b", "1 2 3"), " beat  ", h("b", "4"), " tender  ", h("b", "a to z"), " the act  ", h("b", "Enter"), " play  ", h("b", "Backspace"), " clear  ", h("b", "shift W B D"), " walk on, back, side door  ", h("b", "shift S T C L"), " stow, tube, clock, leave", q && q.out === null ? ["  ", h("b", "shift M R K H G"), ` ${q.name.split(" ")[0]}'s orders`] : null)),
    h("div", panel("Between turns: free", freeBody), panel("What you carry", carryPanel(ctx, s, p, doFree)))));
  el.append(panel("The night book", logPanel(S.log)));
  el.append(panel("Directory and pending file", table(["Room", "", "Holds, and what is left"], dirRows),
    note(sr.open ? "The strongroom is open." : `The strongroom's seal needs: ${E.missing(s, 6, sr).join(", ")}. It holds a wage packet of ${E.cr(sr.wage)}. ${sr.brute.cut === undefined ? "It is sealed with the Company press and no saw will open it." : `Otherwise saw it, ${E.num(sr.brute.cut - sr.cuts, "cut")}, and the packet pays nobody.`}`, prize ? ` The prize in it, the ${prize.name}, goes on your mantelpiece at ${E.cr(prize.value)}: it takes both hands and has to be walked out.` : " The prize has been taken out of it."),
    E.pending(s).length ? h("div.paper", E.pending(s).join("\n")) : null));

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) || document.querySelector(".modal-wrap")) return;
    const k = e.key;
    let used = true;
    if (e.shiftKey && k.length === 1) {
      const K = k.toUpperCase();
      if (K === "W") { const j = room.exits.find((x) => x !== 7); if (j !== undefined) doWalk(j); }
      else if (K === "D") { if (room.exits.includes(7)) doWalk(7); }
      else if (K === "B") { if (room.back !== null) doWalk("back"); }
      else if (K === "S") doFree("stow");
      else if (K === "T") doFree("tubeBest");
      else if (K === "C") doFree("clock");
      else if (K === "L") doFree("leave");
      else {
        // The neighbour's orders, live only where their buttons are.
        const o = q ? ORDERS.find((x) => ORDER_KEY[x] === K) : undefined;
        if (o && q && orderLive(ctx, q, o)) giveOrder(ctx, o);
        else used = false;
      }
    } else if (k === "1" || k === "2" || k === "3") pickBeat(Number(k) - 1);
    else if (k === "4") { sel = "bot"; redraw(); }
    else if (k === "Enter") { if (!p.over) play(); }
    else if (k === "Backspace" || k === "Delete") { if (sel === "bot") draft.bot = null; else draft.me[sel] = null; redraw(); }
    // Caps lock sends the capital with no shift held: it is the same act.
    else if (/^[a-zA-Z]$/.test(k) && sel !== "bot") { const o = opts.find((x) => x.key === k.toLowerCase()); if (o) pick(o.act); else used = false; }
    else used = false;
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
    h("div.ofc-scroll", h("table", h("tbody", N.floors(ctx).map((f) => h("tr",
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
  // Asking on the spot: the neighbours who looked in at this whistle and are free, at the lift before you clock in.
  const hall = N.liftHall(ctx), noes = (S.asked ?? []).filter((x) => x.at === ctx.now() && !x.came);
  const ask = (id: string) => { const d = N.askNow(ctx, id); toast(d.text[0] ?? "", d.ok && !/not tonight/.test(d.text[0] ?? "") ? "good" : "bad"); ctx.redraw(); };
  // A newcomer's list says the same in plain words, and is put below the one press it goes with.
  const hallFresh = hall.length || noes.length ? h("div.ofc-sheet.ofc-hall", h("h4", { style: { marginTop: "0" } }, "Neighbours at the door this shift"),
    h("div", "They looked in this shift and their machine is free. Ask one to come in with you: one press, once a shift for each. A crew-mate comes; anyone else may say not tonight, about one in two. One who comes works the visit beside you."),
    hall.map((r) => h("div.row", h("span", `${r.name}${r.crewMate ? ", of your crew" : ""}.`), button("Ask to come in with you", () => ask(r.id)))),
    noes.map((x) => h("div", `${ctx.resident(x.who)?.name ?? x.who} said not tonight.`))) : null;
  if (!fresh && (hall.length || noes.length)) el.append(h("div.ofc-sheet.ofc-hall", h("h4", { style: { marginTop: "0" } }, "In the lift hall this evening"),
    h("div", "Neighbours who looked in this shift, lamp lit, machine free. Ask one for a second signature: one press, once a night for each. A crew-mate comes. Anyone else may say not tonight, about one in two. One who comes signs the gatehouse docket, their machine is in for the shift, and they work the visit beside you."),
    hall.map((r) => h("div.row", h("span", `${r.name}${r.crewMate ? ", of your crew" : ""}, with the ${N.tenderFor(ctx, r.id)}.`),
      button("Ask for a second signature", () => ask(r.id)))),
    noes.map((x) => h("div", `${ctx.resident(x.who)?.name ?? x.who} said not tonight.`))));
  const sheet = h("div.ofc-sheet");
  const known = N.KNOWN[dept.id];
  sheet.append(h("h3", `Briefing sheet: ${dept.name}`, h("span.stamp", hour ? `${hour} BOX` : "NEXT BOX")));
  const out9 = E.walksOut(s, 6) + 6, relief = !!s.roundFrom;
  const short2 = pl.charge < E.CH_IN, box = N.nextBoxFree(ctx, "you");
  const clockRow = () => h("div.row", { style: { marginTop: "10px" } }, button(`Clock in at ${dept.name}: ${E.CH_IN} charge`, () => { const d = N.clockIn(ctx, dept.id); if (!d.ok) toast(d.text[0]!, "bad"); ctx.redraw(); }, { tone: "go", disabled: short2 || !box.ok }),
    h("span", !box.ok ? box.why : short2 ? `You have ${pl.charge} charge.` : `You have ${pl.charge} charge. With the ${S.tender}. `
      + (box.displaces ? `The visit takes ${N.visitBox(ctx)}, and strikes off what is posted there: ${box.displaces}.` : `The visit takes ${N.visitBox(ctx)}.`)));
  const plan = () => { const d = h("div"); d.append(deptPlan(s, null)); return d; };
  // The strongroom, as a want a resident may pin (ruling R1b): what it is and the one press.
  const wantId = N.strongroomWant(dept), pinned = ctx.pinOf("you") === wantId, mineOpen = S.opened.includes(dept.id);
  const pinRow = dept.id === N.rotaDept(ctx).id && !mineOpen ? h("div.row", { style: { marginTop: "6px" } },
    h("span", `The strongroom in ${dept.name}: not yet opened by you this era. It pays 2 punch tape, its wage packet and the prize.`),
    button(pinned ? "Pinned" : "Pin", () => { ctx.emit(EV.pin, { who: "you", id: pinned ? "" : wantId }); ctx.redraw(); }, { title: pinned ? "Your pin. Press to take it down." : "Pin this as the one thing you are working toward. One pin at a time." })) : null;
  // The full sheet: the department's one thing, its floor, the directory, the rounds, the costs, the tenders.
  const full: (HTMLElement | null)[] = [];
  const knownRow = h("div", h("b", `${known?.label ?? dept.name}. `), known?.text ?? dept.filed);
  const floorRow = dept.floor !== "Ground floor" ? h("div", h("b", `${dept.floor.toUpperCase()}: ${N.FLOOR[dept.floor]!.ask.label}. `), N.FLOOR[dept.floor]!.ask.text) : null;
  const deptRow = h("div", `${dept.floor}, card of ${N.cardOf(dept)} boxes. Department head: ${dept.head}. ${ctx.when()}. One department a floor each week; the next takes its place on Monday.`);
  const resRow = dept.id === "secretary" ? h("div", h("b", "THE RESOLUTION. "), N.resolutionLine(ctx)) : null;
  if (short) {
    const listed = s.rooms.reduce((n, r) => n + r.listed, 0), rich = [...s.rooms.keys()].filter((j) => s.rooms[j]!.kind !== "landing").sort((a, b) => s.rooms[b]!.listed - s.rooms[a]!.listed)[0]!;
    sheet.append(h("table.ofc-three", h("tbody",
      h("tr", h("td", "What you are after"), h("td", `About ${E.cr(listed)} at the hatch in all, the most in room ${rich}, the ${s.rooms[rich]!.name}. Furniture and the prize go on your mantelpiece.`)),
      h("tr", h("td", "Your time card"), h("td", `${N.cardOf(dept)} boxes. A turn fills one, and so does each room you walk into. Keep enough to walk back to the lift.`)),
      h("tr", h("td", "The watchman"), h("td", `He walks his round a room a tick. Under each room the plan says, in blue, when he is due there.`)))),
      plan());
    if (!fresh) sheet.append(clockRow());
    if (pinRow) sheet.append(pinRow);
    full.push(knownRow, floorRow, deptRow, resRow);
  } else {
    sheet.append(knownRow);
    if (floorRow) sheet.append(floorRow);
    sheet.append(deptRow);
    if (resRow) sheet.append(resRow);
  }
  full.push(h("h4", "Filed here"), h("div", dept.filed), h("div", dept.gen.forms.map((k) => `${E.FORMS[k]}: stamped at the head's desk in the back office (a beat and a stamp) and brought out, it is a memo. ${N.MEMO[k].title}: ${N.MEMO[k].does}`).join(" ")));
  if (!short) full.push(h("h4", "The department"), plan());
  full.push(h("h4", "Directory"), h("table", h("tbody", E.directory(s).map((r) => h("tr", h("td", `Room ${r.room}`), h("td", r.name), h("td", r.note))))),
    h("div", sr.open ? "The strongroom is open already." : `Strongroom, room 6. Its seal needs the room's time clock punched, a stamp, and two signatures; alone, a second stamp stands for the second signature. Wage packet ${E.cr(sr.wage)} to the names on the finished seal. ${sr.brute.cut === undefined ? "It is sealed with the Company press and no saw will open it." : `Otherwise saw it, ${E.num(sr.brute.cut - sr.cuts, "cut")}, and the packet pays nobody.`}`,
      prize ? ` The prize, the ${prize.name}, goes on your mantelpiece at ${E.cr(prize.value)}: both hands, and it has to be walked out.` : ""),
    h("div", `The ${N.SAFE}, room 6, by the window. Its seal wants two callers' signatures on the gatehouse docket: no stamp stands for one and no tool opens it, so a caller alone cannot open it. It holds two reels of punch tape and a wage packet for the two names. A neighbour's signature is asked for by slip, from their card.`));
  const rounds: HTMLElement[] = [];
  s.rooms.forEach((r, j) => { for (const m of E.liveMachines(r)) rounds.push(h("tr", h("td", `Room ${j}`), h("td", m.name), h("td", M_DOES[m.kind]), h("td", E.knownRound(s, j, m).map((k, c) => `${c + 1} ${k === null ? "?" : r.spots[k]}`).join(", ")))); });
  const posted = rounds.length > 0 && s.rooms.some((r, j) => E.liveMachines(r).some((m) => E.knownRound(s, j, m).some((k) => k !== null)));
  full.push(h("h4", posted ? "The rounds, as posted for this shift" : "The rounds: none posted on this floor"),
    h("div", `${relief ? "The night watchman walks from the back office out to the second landing and back, a room a tick, and does not sit down." : `The night watchman walks from the back office out to his cubby by the lift and back, a room a tick. ${s.noRest ? "He is doubling his round and does not sit down." : "He sits two ticks in the cubby."}`} A tick is any turn you play or room you walk into. A loud noise brings him to listen for ${E.num(s.listen ?? 1, "tick")}. In a room with you his torch falls on one spot a beat. His round is written in the book by the lift.`),
    h("table", h("thead", h("tr", h("th", "Room"), h("th", "Machine"), h("th", "At your spot it"), h("th", "Spot on beat 1, 2, 3"))), h("tbody", rounds)),
    h("div", "A loud noise holds every machine in the room back a beat, and what was posted for that room is then out of date until its record is read again."));
  full.push(h("h4", "This shift"), ...N.conditions(ctx, dept).map((c) => h("div", `${c.on ? "[x]" : "[ ]"} ${c.label}: ${c.text}`)));
  full.push(h("h4", "Your time card"), h("div", `${N.cardOf(dept)} boxes. Every turn you play fills one, and so does every room you walk into. The clock on the second landing adds ${E.clockAddsOf(s)}, once. Straight to the back office and out by the ${out9 === 9 ? "second landing" : "one lift"} is ${out9} walks, which leaves ${N.cardOf(dept) + E.clockAddsOf(s) - out9} turns: every detour comes out of those. On a full card the watchman leaves his round and comes for you, a room a tick. Shown out, you keep wage packets and what you sent up a tube, and nothing you carry. The whistle shows out anyone still inside.`));
  full.push(h("h4", "What it costs, and what it pays"),
    h("div", `${E.CH_IN} charge to clock in, ${E.CH_ROOM} for each room you have not been in, ${E.CH_AGAIN} for each turn after the first in a room: about ${N.TYPICAL.charge} charge for a visit to the back office. Walking and hiding from the watchman cost no charge.`),
    h("div", `The visit takes your machine with you, and with it ${N.visitBox(ctx)}: a posting not made. Left open, that box would have been paid the best waybill at the call, never under 40 cr. What it pays is mostly what you keep. Each reel of punch tape brought out is 1 punch tape, and a strongroom opened is 2 more and your name in the Register, once a department an era. Furniture and the prize go on your mantelpiece; the hatch does not buy them. Paper and small things are bought at the hatch, and every figure on this sheet and in the rooms is what the hatch pays. A careful visit alone is credited ${N.TYPICAL.credits[0]} to ${N.TYPICAL.credits[1]} cr${firstVisit ? ", and a first visit less" : ""}.`));
  const tRows = Object.entries(E.TENDERS).map(([name, t]) => {
    const on = S.tender === name;
    return h("tr", h("td", button(on ? `${name}: yours` : name, () => { S.tender = name; ctx.redraw(); }, { tone: on ? "go" : "plain" })), h("td", String(t.frame)), h("td", String(t.plating)), h("td", String(t.motors)), h("td", String(t.lamp)), h("td", String(t.tread)), h("td", t.tool ? `${t.tool}, ${t.fitting}` : "none"), h("td", N.TENDER_NOTE[name] ?? ""));
  });
  full.push(h("h4", "Your tender: one act a turn"), h("div.ofc-scroll", h("table", h("thead", h("tr", ["Pattern", "Carries", "Plating", "Force", "Lamp", "Tread", "Tool", ""].map((x) => h("th", x)))), h("tbody", tRows))),
    h("div", "Lamp 2 shows which machine is running rough, 3 and over shows rounds again after a noise. Tread is that many loud acts made silent. Force above a machine's push holds it still."));
  if (fresh) {
    // What clocking in costs, whether it can be done now, and the one press; the briefing sheet itself is a closed row.
    const cost = `Clocking in costs ${E.CH_IN} charge, and each room you go into after that a little more: about ${N.TYPICAL.charge} charge for a whole visit. Your machine goes in with you, so it works ${N.visitBox(ctx)} here and nowhere else${box.displaces ? `, and what is posted there is struck off: ${box.displaces}` : ""}.`;
    const can = !box.ok ? box.why : short2 ? `You have ${pl.charge} charge: not enough to clock in. More arrives at the whistle.` : `You have ${pl.charge} charge: enough to clock in now.`;
    el.append(h("div.ofc-sheet.ofc-door", h("div", cost), h("div", { style: { marginTop: "4px" } }, h("b", can)),
      h("div.row", { style: { marginTop: "10px" } }, button(`Clock in at ${dept.name}: ${E.CH_IN} charge`, () => { const d = N.clockIn(ctx, dept.id); if (!d.ok) toast(d.text[0]!, "bad"); ctx.redraw(); }, { tone: "go", disabled: short2 || !box.ok }))));
    if (hallFresh) el.append(hallFresh);
    el.append(h("div.ofc-sheet.ofc-folded.ofc-fresh", keptFold("Tonight's department", [sheet]), keptFold("The full sheet", full), keptFold("Other floors", [doors])));
  } else if (short) el.append(sheet, h("div.ofc-sheet.ofc-folded", keptFold("The full sheet", full), keptFold("Other floors", [doors])));
  else { sheet.append(...full.filter((x): x is HTMLElement => !!x), clockRow()); if (pinRow) sheet.append(pinRow); el.append(sheet); }

  const side: HTMLElement[] = [];
  if (S.outTray.length || S.posted.length) {
    side.push(panel("Out-tray", S.outTray.length ? S.outTray.map((f, i) => h("div", h("div.row", h("span", `${E.FORMS[f.kind]}, stamped in ${f.from}. `), tag(N.MEMO[f.kind].title), button(memoOpen === i ? "Not now" : "Post it", () => { memoOpen = memoOpen === i ? -1 : i; ctx.redraw(); })),
      note(N.MEMO[f.kind].does),
      memoOpen === i ? (N.memoTargets(ctx, f.kind).length ? h("div.ofc-acts", N.memoTargets(ctx, f.kind).map((t) => button(t.label, () => { const d = N.postMemo(ctx, i, t); toast(d.text[0]!, d.ok ? "good" : "bad"); memoOpen = -1; ctx.redraw(); })))
        : note("No main is open to the town yet, so there is nothing for the order to hold. It keeps in the out-tray until a resident throws the inset on Level 3.")) : null)) : note("Empty. A form stamped at a department head's desk and brought out lands here."),
    S.posted.length ? [h("div.ofc-lab", "Posted"), S.posted.slice(-4).map((m) => h("div", { style: { font: "12.5px var(--mono)" } }, `${N.MEMO[m.kind].title}: ${m.target} (${ctx.when(m.shift)})`))] : null));
  }
  const papers: HTMLElement[] = [];
  papers.push(panel("Pending files", note("Unfinished business of clerks no longer with the Company. A record is any paper brought out of the department named; a seal finished there with your name on it serves as its stamp. A closed file puts up a plaque in town and releases one article for the mantelpiece."),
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
  if (S.history.length) yours.push(panel("Your visits", table(["When", "Department", "Credited", "Tape", "Kept", "Charge", ""], S.history.slice(-6).reverse().map((v) => [ctx.when(v.shift).split(", ").slice(1).join(", "), N.deptById(v.dept).name, `${v.credits ?? 0} cr`, String(v.tape ?? 0), String(v.kept ?? 0), String(v.charge), v.shownOut ? tag("shown out", "bad") : tag("walked out", "good")]))));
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
  sheet.append(h("h4", "What it paid"),
    h("div", `${N.homeText({ credits: d.credits, tape: d.tape, kept })}.` + (d.memos.length ? ` ${E.num(d.memos.length, "stamped form")} in the out-tray.` : "")),
    ...d.register.map((r) => h("div", `Entered in the Register: ${r}.`)),
    ...d.memos.map((k) => h("div", `${E.FORMS[k]} is in your out-tray. ${N.MEMO[k].title}: ${N.MEMO[k].does} ${N.MEMO_WHERE[k]} Post it from the out-tray on the briefing sheet: it goes on every board under your Branch, once.`)),
    h("h4", "What it cost"),
    h("div", `${d.charge} charge: ${E.CH_IN} to clock in, the rest on rooms and further turns. Your machine came in with you, so the box on your day sheet for the next whistle went with the visit.`),
    h("div", `Time card: ${E.num(d.turns, "box")} on turns, ${d.walks} on walking, ${d.boxesLeft} unused.`));
  el.append(sheet, panel("The night book", logPanel(S.log)));
}

export function mountOffices(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  style();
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
      draft = { me: [["operate", "time clock"], ["sign", "strongroom"], ["search", "director's desk"]], bot: [1, "hold", "floor polisher"] };
      sel = 2;
    }
  }
  if (sub === "demo" && demoOk && !S.inside) {
    N.demo(ctx);
    const p0 = N.me(ctx);
    if (p0) {
      const room = S.night!.visit.rooms[p0.room]!;
      draftKey = `${S.night!.shift}:${p0.room}:${p0.turns}:${p0.walks}:${p0.overWalks}`;
      draft = { me: [["operate", "time clock"], ["search", "director's desk"], ["hide", room.cover[0]?.name ?? null]], bot: [1, "hold", "floor polisher"] };
      sel = 2;
    }
  }
  const p = N.me(ctx);
  if (p && S.night) return visitScreen(el, ctx, S.night.visit, p);
  if (S.debrief) { debrief(el, ctx, S.debrief); return; }
  briefing(el, ctx, sub);
}
