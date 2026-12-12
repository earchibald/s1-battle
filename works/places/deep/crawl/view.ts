/**
 * The descent as a first-person crawl: the screen around the three.js view (scene.ts). One window, no page scroll: a
 * fixed line saying where you are and what to do next (with what the next step costs), the view with its pad, chips for
 * the lamp and the horizon's rule, one notice lane and one caption lane; the acts here as keyed buttons that say what
 * each costs and gains; and down the side the section strip, the automap, the cab's sheet and the slate (which also
 * takes the town's notices while the view is up, so nothing lands on the view or the pad).
 *
 * Every move goes through the rules exactly as the chart's click does (R.move, R.act, R.slipPast, R.standOff); the view
 * only animates what the rules decided. Facing is view state. Motion finishes before the next input is taken, and one
 * input pressed during motion is kept and played after it.
 */
import type { Ctx } from "../../../core/types";
import { h, toast } from "../../../ui/kit";
import { ambience, sfx } from "../../../sound/index";
import { HORIZONS, horizonOf, officialOn, bossOn } from "../data";
import * as R from "../rules";
import { icon, s } from "../glyphs";
import { CrawlScene, S, webglOK, yawOf } from "./scene";
import { DIR_WORD, DX, DY, about, crawlModel, dirTo, left, right, stepCost, stepTarget, type Cell, type CrawlModel, type Dir } from "./model";
import WORDS from "./words.json";

// ---------------------------------------------------------------------------------------------------------------------
// View state (module variables: none of it is world state)

let scene: CrawlScene | null = null;
let glFailed = false;
let planMode = false;
let facing: Dir = 1;
/** What the camera shows: the descent, level and chamber, and whether it stands at the threshold of a face. */
let viewAt: { descent: number; level: number; at: number; threshold: number } | null = null;
let busy = false;
let queued: (() => void) | null = null;
let lastSig = "";
/** The line for the chamber the cab has just come into, while it is fresh; then the caption goes to what is ahead. */
let seeLine: { text: string; until: number; at: number } | null = null;
let lastSee: { text: string; at: number } | null = null;
let flashLine: { text: string; tone: "bad" | "note" | "good"; at: number } | null = null;
let lastInput = 0;
let idleTimer = 0;
let mounts = 0;
let stopKeys: (() => void) | null = null;
let shownCond = -1;
/** The town's notices, taken off the view while it is up and set at the foot of the slate. */
let notes: { text: string; tone: string; at: number }[] = [];
let lastChip = "";
let chipAt = 0;

const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const STILL = params.get("still") === "1" || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
const NOTE_MS = 2600;

export function planWanted(): boolean { return glFailed || !webglOK(); }
export function setPlanMode(on: boolean): void { planMode = on; }
export function glAvailable(): boolean { return !glFailed && webglOK(); }

// ---------------------------------------------------------------------------------------------------------------------
// Words: commissioned lines from words.json, chosen by a seed; nothing (or a terse label) while a slot is empty

interface Slot { id: string; text: string[] }
const SLOTS = new Map<string, string[]>(((WORDS as { slots: Slot[] }).slots ?? []).map((x) => [x.id, x.text ?? []]));
function word(id: string, seed: number, vars: Record<string, string> = {}): string {
  const list = (SLOTS.get(id) ?? []).filter((t) => t && t.trim());
  if (!list.length) return "";
  const t = list[Math.abs(seed) % list.length]!.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
}
/** A chamber's name as the fixed line says it: "the lamp passage", but "Refuge A" and "No. 1 Gate" as they stand. */
const named = (n: string) => (/^(the |No\.|Refuge )/i.test(n) ? n.replace(/^The /, "the ") : `the ${n}`);

// ---------------------------------------------------------------------------------------------------------------------
// The acts: their keys, what each costs, what it gains, how it sounds and moves

const ACT_KEY: Record<string, string> = {
  inset: "I", bank: "B", mend: "M", cache: "O", cut: "O", passkey: "K", shaft: "D", main: "L", load: "L", light: "F", read: "R",
  sluice: "S", damper: "D", setdown: "X", job: "J", weld: "G", patcher: "P", watch: "C", ring: "U",
  send: "E", open: "O", fusee: "F", shot: "B", props: "P", noentry: "N", standoff: "S",
};
function actCost(id: string): string {
  switch (id) {
    case "sluice": case "damper": return "1 cell";
    case "patcher": return "2 cells";
    case "cut": case "weld": return "1 weld charge";
    case "light": case "fusee": return "1 fusee";
    case "shaft": return "4 charge";
    case "passkey": return "the pass-key";
    case "shot": return "the battery";
    case "noentry": return "the board";
    case "props": return "once a level";
    case "standoff": return "1 cell spent";
    case "send": return "the machine's wear";
    default: return "no cell";
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Style

const CSS = `
#place.deep-crawl { max-width: 1480px; padding: 8px 14px 6px; }
body:has(#place.deep-crawl) #foot { display: none; }
body:has(#place.deep-crawl) #toasts { display: none; }
#place.deep-crawl > h2 { display: none; }
.dc { --adv: #8fd6a8; --adv-ink: #0d2a1b; --ground: #0f211b; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 8px; height: var(--dc-h, 640px); min-height: 380px; }
.dc-line { display: flex; align-items: center; gap: 6px 14px; flex-wrap: nowrap; background: var(--bg2); border: 1px solid var(--line); border-left: 6px solid var(--amber); border-radius: 4px; padding: 5px 8px 5px 10px; font: 13px/1.3 var(--mono); min-width: 0; }
.dc-line .dc-title { font: 400 22px/1 var(--head); letter-spacing: 0.05em; text-transform: uppercase; white-space: nowrap; margin: 0; padding: 0; border: 0; }
.dc-line .dc-where { color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 3 auto; }
.dc-line .dc-next { color: var(--adv); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; }
.dc-line .dc-next b { color: var(--adv); font-weight: 600; letter-spacing: 0.06em; margin-right: 6px; }
.dc-line .dc-next kbd { border-color: var(--adv); color: var(--adv); }
.dc-tag { display: inline-block; font: 600 11px/1.3 var(--mono); padding: 0 5px; border-radius: 3px; border: 1px solid currentColor; margin-left: 6px; color: var(--adv); }
.dc-tag.hot { color: #ff7a52; }
.dc-line .btn { padding: 4px 8px; font-size: 11px; white-space: nowrap; }
.dc kbd { display: inline-block; min-width: 1.4em; text-align: center; font: 600 10.5px/1.35 var(--mono); padding: 0 3px; border: 1px solid currentColor; border-radius: 3px; opacity: 0.9; }
.dc-body { display: grid; grid-template-columns: minmax(0, 1fr) 336px; grid-template-rows: minmax(0, 1fr) var(--dc-acts, 108px); gap: 8px 10px; min-height: 0; }
.dc-view { position: relative; grid-column: 1; grid-row: 1; min-height: 0; background: #000; border: 1px solid var(--line); border-radius: 5px; overflow: hidden; }
.dc-canvas { position: absolute; inset: 0; width: 100% !important; height: 100% !important; display: block; }
.dc-ov { position: absolute; pointer-events: none; }
.dc-pool { inset: 0; background: radial-gradient(ellipse 68% 74% at 50% 50%, rgba(15,33,27,0) 42%, rgba(15,33,27,0.5) 74%, rgba(15,33,27,0.9) 100%); }
.dc-under { inset: 0; opacity: 0; transition: opacity 0.6s; background: linear-gradient(0deg, rgba(255,58,18,0.38) 0%, rgba(255,58,18,0.12) 22%, rgba(255,58,18,0) 42%); mix-blend-mode: screen; }
.dc-under.on { opacity: 1; animation: dc-heat 2.4s ease-in-out infinite; }
@keyframes dc-heat { 50% { opacity: 0.75; } }
.dc-compass { top: 8px; left: 50%; transform: translateX(-50%); font: 600 11px var(--mono); letter-spacing: 0.18em; color: var(--ink); background: rgba(6,14,11,0.72); border: 1px solid var(--line); border-radius: 3px; padding: 2px 9px; text-transform: uppercase; white-space: nowrap; }
.dc-compass span { color: var(--dim); font-weight: 400; margin: 0 6px; }
.dc-chips { top: 8px; left: 10px; display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
.dc-chip { font: 11px/1.4 var(--mono); color: var(--dim); background: rgba(6,14,11,0.78); border: 1px solid var(--line); border-radius: 3px; padding: 1px 7px; white-space: nowrap; }
.dc-chip b { color: var(--amber); font-weight: 500; }
.dc-chip.rule { color: var(--ink); }
.dc-chip.rule.wet { border-color: #6fb6d9; } .dc-chip.rule.wet b { color: #6fb6d9; }
.dc-chip.rule.hot { border-color: #ff7a52; } .dc-chip.rule.hot b { color: #ff7a52; }
.dc-chip.rule.old { border-color: var(--amber); }
.dc-chip.flash { animation: dc-chipflash 1.4s ease-out; }
@keyframes dc-chipflash { 0% { background: var(--amber); color: #201a05; transform: scale(1.12); } 100% { background: rgba(6,14,11,0.78); transform: scale(1); } }
.dc-note { top: 40px; left: 50%; transform: translateX(-50%); font: 600 13.5px/1.35 var(--mono); padding: 6px 12px; border-radius: 4px; background: rgba(6,14,11,0.9); border: 1px solid var(--line); color: var(--ink); max-width: min(560px, 64%); text-align: center; animation: dc-note ${NOTE_MS}ms ease forwards; }
.dc-view.has-card .dc-note { top: 64px; left: 10px; transform: none; text-align: left; max-width: calc(100% - min(320px, 46%) - 34px); animation-name: dc-note-l; }
.dc-note.bad { border-color: var(--signal); color: var(--signal); }
.dc-note.good { border-color: var(--good); color: var(--good); }
@keyframes dc-note { 0% { opacity: 0; transform: translate(-50%, -6px); } 7% { opacity: 1; transform: translate(-50%, 0); } 82% { opacity: 1; } 100% { opacity: 0; } }
@keyframes dc-note-l { 0% { opacity: 0; } 7% { opacity: 1; } 82% { opacity: 1; } 100% { opacity: 0; } }
.dc-cap { left: 12px; right: 166px; bottom: 10px; font: 13.5px/1.4 var(--type); color: var(--bone-2); background: rgba(6,14,11,0.8); border-left: 3px solid var(--amber); padding: 5px 10px; border-radius: 2px; }
.dc-cap.ahead { font: italic 13px/1.4 var(--mono); color: rgba(228,237,228,0.86); border-left-color: var(--dim); }
.dc-cap:empty { display: none; }
.dc-fade { inset: 0; background: #000; opacity: 0; transition: opacity 0.5s; }
.dc-fade.on { opacity: 1; }
.dc-vign { inset: 0; box-shadow: inset 0 0 90px 30px rgba(255, 58, 18, 0.0); transition: box-shadow 0.25s; }
.dc-vign.on { box-shadow: inset 0 0 120px 40px rgba(255, 58, 18, 0.55); }
.dc-pad { position: absolute; right: 10px; bottom: 10px; display: grid; grid-template-columns: repeat(3, 40px); grid-template-rows: auto 36px 36px; gap: 4px; }
.dc-pad .btn { padding: 0; font: 600 15px/1 var(--mono); background: rgba(6,14,11,0.8); display: flex; align-items: center; justify-content: center; }
.dc-pad .btn.dc-advised { border-color: var(--adv); color: var(--adv); box-shadow: 0 0 0 2px rgba(143,214,168,0.35); }
.dc-pad .btn.dc-advised:hover:not(:disabled) { background: var(--ink); color: var(--ground); border-color: var(--ink); box-shadow: none; }
.dc-pad .dc-up { grid-column: 2; grid-row: 2; }
.dc-pad .dc-l { grid-column: 1; grid-row: 3; }
.dc-pad .dc-dn { grid-column: 2; grid-row: 3; }
.dc-pad .dc-r { grid-column: 3; grid-row: 3; }
.dc-padcost { grid-column: 1 / 4; grid-row: 1; justify-self: center; font: 600 10.5px/1.3 var(--mono); color: var(--dim); background: rgba(6,14,11,0.85); border: 1px solid var(--line); border-radius: 3px; padding: 1px 5px; white-space: nowrap; }
.dc-padcost.adv { color: var(--adv); border-color: var(--adv); }
.dc-padcost .hot { color: #ff7a52; }
.dc-face { top: 38px; right: 10px; width: min(320px, 46%); pointer-events: auto; background: rgba(13, 22, 18, 0.92); border: 1px solid var(--signal); border-radius: 5px; padding: 8px 10px; font: 12.5px/1.4 var(--sans); color: var(--ink); }
.dc-face h4 { margin: 0 0 4px; font: 400 19px/1.05 var(--head); letter-spacing: 0.05em; text-transform: uppercase; color: var(--signal); }
.dc-face p { margin: 0 0 4px; }
.dc-face .k { font: 10.5px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); margin-right: 5px; }
.dc-planhost { position: absolute; inset: 56px 0 0 0; background: #0c1a16; display: flex; flex-direction: column; }
.dc-planhost .deep-svg { flex: 1 1 auto; min-height: 0; width: 100%; height: 100%; border: 0; margin: 0; border-radius: 0; }
.dc-acts { grid-column: 1; grid-row: 2; display: flex; flex-wrap: wrap; gap: 6px; overflow-y: auto; align-content: stretch; min-height: 0; }
.dc-act { flex: 1 1 0; min-width: 170px; display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto 1fr; gap: 1px 8px; align-items: start; text-align: left; font: 12px/1.3 var(--sans); padding: 5px 8px 6px; border: 1px solid var(--line); border-radius: 4px; background: var(--bg2); color: var(--ink); cursor: pointer; }
.dc-act:hover:not(:disabled) { background: var(--ink); color: var(--ground); border-color: var(--ink); }
.dc-act:hover:not(:disabled) .dc-gain, .dc-act:hover:not(:disabled) .dc-cost { color: var(--ground); }
.dc-act kbd { grid-row: 1 / 3; margin-top: 2px; }
.dc-act .dc-lab { font: 600 12.5px/1.25 var(--sans); }
.dc-act .dc-cost { font: 10.5px var(--mono); color: var(--amber); margin-left: 6px; white-space: nowrap; }
.dc-act .dc-gain { grid-column: 2; color: var(--dim); font-size: 11.5px; line-height: 1.3; }
.dc-act.warn .dc-lab { color: var(--signal); }
.dc-act.dc-advised { flex-grow: 1.7; border-color: var(--adv); box-shadow: inset 4px 0 0 var(--adv); }
.dc-act.dc-advised .dc-gain { color: var(--ink); }
.dc-act.dc-advised .dc-lab::after { content: "advised"; font: 600 9.5px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--adv-ink); background: var(--adv); border-radius: 2px; padding: 0 4px; margin-left: 7px; vertical-align: 1px; }
.dc-act:disabled { opacity: 0.6; cursor: not-allowed; border-style: dashed; }
.dc-act.small { flex: 0 1 190px; }
.dc-side { grid-column: 2; grid-row: 1 / 3; display: flex; flex-direction: column; gap: 6px; min-height: 0; overflow: hidden; }
.dc-box { background: var(--bg2); border: 1px solid var(--line); border-radius: 4px; padding: 5px 8px; flex: none; }
.dc-capt { font: 10.5px var(--mono); letter-spacing: 0.09em; text-transform: uppercase; color: var(--dim); margin: 0 0 3px; display: flex; justify-content: space-between; gap: 8px; }
.dc-capt b { color: var(--ink); font-weight: 500; }
.dc-here { font: 11px/1.3 var(--mono); color: var(--amber); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dc-svg { width: 100%; height: auto; display: block; }
.dc-svg text { font: 9px var(--mono); fill: var(--dim); }
.dc-svg .ico { stroke: currentColor; fill: none; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.dc-svg .ico-fill { fill: currentColor; stroke: none; }
.dc-svg .ico-t { fill: currentColor; font: 700 11px var(--mono); }
.dc-svg .rd { stroke: var(--ink); stroke-width: 2.4; }
.dc-svg .rd-dim { stroke: var(--dim); stroke-width: 1.6; stroke-dasharray: 3 3; }
.dc-svg .rd-wet { stroke: #6fb6d9; stroke-width: 2.4; }
.dc-svg .rd-shut { stroke: #6fb6d9; stroke-width: 1.8; stroke-dasharray: 2 3; }
.dc-svg .rd-fall { stroke: var(--signal); stroke-width: 1.8; stroke-dasharray: 2 3; }
.dc-svg .nd rect { stroke-width: 1.3; }
.dc-svg .nd-chart rect { fill: var(--paper); stroke: var(--ink); }
.dc-svg .nd-chart { color: var(--paper-ink); }
.dc-svg .nd-lit rect { fill: var(--bg3); stroke: var(--ink); }
.dc-svg .nd-lit { color: var(--ink); }
.dc-svg .nd-tell rect { fill: #10221d; stroke: var(--dim); stroke-dasharray: 3 2; }
.dc-svg .nd-tell { color: var(--dim); }
.dc-svg .nd-here rect { fill: var(--amber); stroke: var(--ink); stroke-width: 2; }
.dc-svg .nd-here { color: #201a05; }
.dc-svg .nd-go { cursor: pointer; }
.dc-svg .nd-go rect { stroke: var(--amber); stroke-width: 2; }
.dc-svg .nd-go:hover rect { filter: brightness(1.3); }
.dc-svg .nd-done rect { fill: #9aa69a; }
.dc-svg .nd-lit.nd-done rect { fill: #2a3a34; }
.dc-svg .hot { fill: #ff7a52; font: 700 8px var(--mono); }
.dc-svg .you { fill: var(--amber); stroke: #201a05; stroke-width: 1; }
.dc-svg .lv { fill: var(--bg3); stroke: var(--line); }
.dc-svg .lv-shut { fill: #0f1f1a; stroke: var(--line); stroke-dasharray: 2 2; }
.dc-svg .lv-you { fill: var(--amber); stroke: var(--ink); }
.dc-svg .lv-t { font: 600 9px var(--mono); fill: var(--ink); }
.dc-svg .lv-you-t { font: 700 9px var(--mono); fill: #201a05; }
.dc-svg .lv-h { font: 8px var(--mono); fill: var(--dim); letter-spacing: 0.06em; }
.dc-svg .ins { fill: var(--amber); }
.dc-sheet { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; font: 11.5px/1.35 var(--mono); }
.dc-sheet dt { color: var(--dim); text-transform: uppercase; font-size: 10px; letter-spacing: 0.06em; padding-top: 1px; }
.dc-sheet dd { margin: 0; color: var(--ink); min-width: 0; }
.dc-pips { display: flex; gap: 2px; flex-wrap: wrap; align-items: center; }
.dc-pips i { width: 8px; height: 10px; border: 1px solid var(--amber); border-radius: 1px; }
.dc-pips i.on { background: var(--amber); }
.dc-pips i.low { border-color: var(--signal); background: var(--signal); }
.dc-pips span { margin-left: 5px; }
.dc-condrow { display: flex; align-items: center; gap: 8px; }
.dc-cond { position: relative; flex: 1 1 auto; height: 10px; background: #0c1a16; border: 1px solid var(--line); border-radius: 2px; overflow: hidden; }
.dc-cond i { position: absolute; inset: 0 auto 0 0; background: var(--good); transition: width 0.8s ease; }
.dc-cond i.mid { background: var(--amber); } .dc-cond i.low { background: var(--signal); }
.dc-condrow span { font: 11.5px var(--mono); color: var(--ink); white-space: nowrap; }
.dc-condrow span.bad { color: var(--signal); }
.dc-notes { flex: none; display: flex; flex-direction: column; gap: 3px; }
.dc-notes div { font: italic 11px/1.35 var(--type); color: var(--ink); background: var(--bg2); border: 1px solid var(--line); border-left: 3px solid var(--amber); border-radius: 3px; padding: 3px 7px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.dc-notes div.good { border-left-color: var(--good); } .dc-notes div.bad { border-left-color: var(--signal); }
.dc-slate { flex: 1 1 0; min-height: 48px; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; font: 11.5px/1.4 var(--type); color: var(--paper-ink); background: var(--paper); padding: 5px 8px; border-radius: 3px; }
.dc-slate > div { flex: none; }
.dc-slate > div + div { margin-top: 2px; }
.dc-slate > div.last { font-weight: 700; }
.dc-slate > div.note { font-style: italic; border-left: 3px solid #8f866d; padding-left: 5px; }
.dc-slate > div.note.good { border-left-color: #3f7a52; } .dc-slate > div.note.bad { border-left-color: #a33a1c; }
@media (max-width: 900px) {
  .dc-line .dc-title, .dc-chips { display: none; }
  #place.deep-crawl > h2 { display: block; }
  body:has(#place.deep-crawl) #foot { display: block; }
  .dc { height: auto; }
  .dc-line { flex-wrap: wrap; }
  .dc-line .dc-where, .dc-line .dc-next { white-space: normal; }
  .dc-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; }
  .dc-view { grid-row: auto; height: 56vw; min-height: 240px; }
  .dc-acts, .dc-side { grid-column: 1; grid-row: auto; max-height: none; }
  .dc-slate { flex: none; max-height: 9em; }
}
`;
function injectStyle(): void {
  let st = document.getElementById("deep-crawl-style");
  if (!st) { st = document.createElement("style"); st.id = "deep-crawl-style"; document.head.append(st); }
  if (st.textContent !== CSS) st.textContent = CSS;
}

// ---------------------------------------------------------------------------------------------------------------------
// Advice: the one next thing, said in the fixed line with what it costs, and marked on its button in the advice colour

interface Advice { kind: "act" | "step" | "turn" | "none"; id?: string; dir?: Dir; text: string; cost?: { cells: number; take: number } }
const STEP_SOUND = ["step", "step", "step-wet", "step-plate", "step-grit"];

/** The cheapest way over what the lamp shows: a step is one, a step onto hot plate four, so advice goes round heat when it can. */
function knownPath(ctx: Ctx, m: CrawlModel, to: number): Dir[] | null {
  const cost = new Map<number, number>([[m.at, 0]]); const prev = new Map<number, [number, Dir]>(); const open = [m.at]; const done = new Set<number>();
  while (open.length) {
    open.sort((a, b) => cost.get(a)! - cost.get(b)!);
    const a = open.shift()!; if (done.has(a)) continue; done.add(a);
    if (a === to) { const out: Dir[] = []; for (let c = to; c !== m.at;) { const [p, d] = prev.get(c)!; out.unshift(d); c = p; } return out; }
    const c = m.byId[a]; if (!c || c.known === "tell") continue;
    for (let k = 0; k < 4; k++) {
      const n = c.next[k]!; const road = c.roads[k];
      if (n < 0 || c.sides[k] !== "open" || road === "flooded" || road === "fallen" || !m.byId[n]) continue;
      const w = cost.get(a)! + 1 + (m.byId[n]!.hot === "now" ? 3 : 0);
      if (w < (cost.get(n) ?? Infinity)) { cost.set(n, w); prev.set(n, [a, k as Dir]); open.push(n); }
    }
  }
  void ctx;
  return null;
}
function costText(c: { cells: number; take: number }): string { return `${c.cells} ${c.cells === 1 ? "cell" : "cells"}${c.take > 0 ? `, ${Math.round(c.take * 100)}% off the machine on hot plate` : ""}`; }
function advise(ctx: Ctx, m: CrawlModel): Advice {
  const st = R.slice(ctx); const d = st.descent!;
  const pend = R.pendingFace(ctx);
  if (pend) {
    if (pend.face.open) return { kind: "act", id: "open", text: "Walk through to the house: the post lets you by." };
    if (R.fitForFace(d)) return { kind: "act", id: "send", text: "Send the machine in, or slip past it." };
    if (!pend.named && d.tools.fusee > 0) return { kind: "act", id: "fusee", text: "The machine is not fit for a face: throw a fusee and slip past." };
    return { kind: "act", id: "standoff", text: "The machine is not fit for a face: stand off." };
  }
  if (d.cells <= 0) return { kind: "act", id: "ring", text: "The cells are flat: signal the winder." };
  const acts = R.actions(ctx).filter((a) => !a.off);
  const has = (id: string) => acts.some((a) => a.id === id);
  for (const id of ["inset", "job", "load", "light", "read", "cache", "cut", "passkey"]) if (has(id)) return { kind: "act", id, text: `${acts.find((a) => a.id === id)!.label.replace(/ \(.*\)$/, "")}.` };
  if (has("bank")) return { kind: "act", id: "bank", text: "Bank what you carry: it comes up whatever happens." };
  if (has("mend") && d.condition < 0.7) return { kind: "act", id: "mend", text: "Mend at the bench before the next face." };
  if (has("weld") && d.condition < 0.4) return { kind: "act", id: "weld", text: "The machine is worn: use the weld gun." };
  if (d.cells <= 2) return { kind: "act", id: "ring", text: "Two cells or fewer: signal the winder while you can." };
  // Where to go: the inset until it is thrown, then a cache, then the shaft or the dark.
  const plan = R.planOf(ctx, d.level);
  const goals: number[] = [];
  if (!st.insets.includes(d.level)) goals.push(plan.inset);
  for (const c of m.cells) if (c.kind === "cache" && !c.spent && c.known !== "tell") goals.push(c.id);
  // A face that stands in the lamp is worth a fight while the machine is sound.
  if (d.condition >= 0.55) for (const c of m.cells) if (c.units.length && c.done === 0 && c.known !== "tell" && c.dist <= 2 && c.role !== "boss" && c.role !== "official") goals.push(c.id);
  if (has("shaft")) return { kind: "act", id: "shaft", text: `${acts.find((a) => a.id === "shaft")!.label.replace(/ \(.*\)$/, "")}, or signal the winder.` };
  goals.push(plan.exit);
  const unseen = m.cells.filter((c) => (c.known === "lit" || c.known === "tell") && c.id !== m.at).sort((a, b) => b.x - a.x || a.dist - b.dist).map((c) => c.id);
  goals.push(...unseen);
  for (const g of goals) {
    if (!m.byId[g] || g === m.at) continue;
    const path = knownPath(ctx, m, g);
    if (!path || !path.length) continue;
    const dir = path[0]!; const target = m.byId[m.byId[m.at]!.next[dir]!];
    const where = target && target.known !== "tell" ? `into ${named(target.name)}` : "into the dark";
    const face = m.byId[g]?.units.length && m.byId[g]?.done === 0 && g === target?.id;
    const why = g === plan.inset && !st.insets.includes(d.level) && target?.id !== g ? " toward the inset" : face ? ": the face pays" : "";
    const cost = target ? stepCost(ctx, m, m.at, target.id) : { cells: 1, take: 0 };
    if (dir === facing) return { kind: "step", dir, text: `Step on ${where}${why}.`, cost };
    const turnWord = dir === left(facing) ? "Turn left" : dir === right(facing) ? "Turn right" : "Turn about";
    return { kind: "turn", dir, text: `${turnWord}, then step on ${where}${why}.`, cost };
  }
  return { kind: "act", id: "ring", text: "Nothing more the lamp can find: signal the winder." };
}

// ---------------------------------------------------------------------------------------------------------------------
// Mounting

export interface CrawlHooks { plan?: (onMove: (to: number) => void) => SVGElement }

export function drawCrawl(el: HTMLElement, ctx: Ctx, hooks: CrawlHooks = {}): () => void {
  injectStyle();
  const myMount = ++mounts;
  ctxRef = ctx;
  const st = R.slice(ctx); const d = st.descent!;
  if (!scene) {
    try { scene = new CrawlScene(STILL); }
    catch (e) { console.error(e); glFailed = true; toast("The view cannot be drawn on this machine: the plan is shown instead.", "note"); return () => {}; }
  }
  const sc = scene;
  (window as unknown as { __crawlScene: unknown }).__crawlScene = sc;
  sc.loadPlates().then(() => { if (ctxRef) publish(ctxRef); });
  el.classList.add("deep-crawl");
  const m = crawlModel(ctx)!;
  const Hn = m.horizon;
  // A new descent or level: the cab faces along the road, and the cage (or the shaft) brings it down.
  const fresh = !viewAt || viewAt.descent !== m.descent || viewAt.level !== m.level;
  if (fresh) { facing = m.travel; notes = []; lastChip = chipText(ctx, m); }
  const sig = JSON.stringify(m);
  if (sig !== lastSig || fresh) { sc.setModel(m); lastSig = sig; }
  sc.flicker = d.cells <= 3 && d.cells > 0;
  const plan = R.planOf(ctx, d.level); const here = plan.chambers[m.at]!;
  const want = { descent: m.descent, level: m.level, at: m.at, threshold: m.pending && !m.pending.sent ? m.pending.chamber : -1 };
  if (!busy && (!viewAt || viewAt.descent !== want.descent || viewAt.level !== want.level || viewAt.at !== want.at || viewAt.threshold !== want.threshold)) {
    if (want.threshold >= 0) facing = dirTo(here, plan.chambers[want.threshold]!);
    const stand = sc.placeFor(here, want.threshold >= 0 ? facing : undefined);
    sc.snap(stand, facing);
    // The cage only when it has just set the cab down (a page loaded again mid-level simply shows where the cab is).
    const cell = m.byId[m.at]!;
    const landed = (cell.kind === "foot" || cell.kind === "inset") && d.visit.seen.length <= 1;
    if (fresh && landed && !planMode) {
      busy = true;
      const recess = cell.kind === "foot" && cell.cageSide >= 0;
      if (recess) sc.cageTop(cell);
      // The cage comes down once the plates are in, so the ride is seen and not lost to the first load.
      const ride = () => { sfx("cage-run", { gain: 0.7 }); return recess ? sc.cageDown(cell, stand, facing, 1500, () => { sfx("cage-land"); sfx("cage-gate", { delay: 0.1, gain: 0.8 }); }) : sc.cage("down", 1400); };
      const down = sc.platesReady ? ride() : sc.loadPlates().then(() => new Promise((r) => setTimeout(r, 120))).then(ride);
      down.then(() => { if (!(cell.kind === "foot" && cell.cageSide >= 0)) { sfx("cage-land"); sfx("cage-gate", { delay: 0.25, gain: 0.8 }); } busy = false; enter(ctx); if (ctxRef) ctxRef.redraw(); runQueued(); });
    } else enter(ctx);
    viewAt = want;
  }
  ambience(`deep-${["", "stores", "wet", "hot", "old"][Hn]}`, { fade: 1.5 });

  // ---- the layout
  const view = h("div.dc-view");
  const side = sideEl(ctx, m);
  const root = h("div.dc", lineEl(ctx, m), h("div.dc-body", view, actsEl(ctx, m), side));
  el.append(root);
  if (planMode && hooks.plan) {
    // The whole plan of the level in the same frame as the view: press a lit neighbour to step there.
    const host = h("div.dc-planhost");
    host.append(hooks.plan((to) => input(() => planStep(ctx, to))) as unknown as Node);
    view.append(host);
    sc.detach();
  } else sc.attach(view);
  sc.onDraw = () => publish(ctx);
  overlays(view, ctx, m);
  const fit = () => {
    if (!root.isConnected) return;
    const top = root.getBoundingClientRect().top + window.scrollY;
    const hgt = Math.max(380, Math.floor(window.innerHeight - top - 8));
    root.style.setProperty("--dc-h", `${hgt}px`);
    root.style.setProperty("--dc-acts", `${hgt < 560 ? 96 : 112}px`);
    // The side column never runs past the window: the automap gives up height first, so the slate's newest line shows.
    const map = side.querySelector<SVGElement>(".dc-map"); const col = side.getBoundingClientRect();
    if (map) {
      map.style.height = "";
      const used = [...side.children].reduce((a, c) => a + (c as HTMLElement).getBoundingClientRect().height, 0) + 6 * (side.children.length - 1);
      const slate = side.querySelector(".dc-slate")?.getBoundingClientRect().height ?? 0;
      const over = used - slate + 64 - col.height;
      if (over > 0) map.style.height = `${Math.max(96, map.getBoundingClientRect().height - over)}px`;
    }
    sc.touch();
  };
  fit();
  requestAnimationFrame(fit);
  window.addEventListener("resize", fit);

  // ---- the town's notices go to the slate while the view is up
  const host = document.getElementById("toasts");
  const take = (n: Node) => {
    if (!(n instanceof HTMLElement) || !n.classList.contains("toast")) return;
    const tone = n.classList.contains("toast-good") ? "good" : n.classList.contains("toast-bad") ? "bad" : "note";
    notes.push({ text: n.textContent ?? "", tone, at: performance.now() }); notes = notes.slice(-3);
    n.remove();
    const put = () => { const el2 = document.querySelector(".dc-notes"); if (el2) el2.replaceWith(notesEl()); };
    put(); setTimeout(put, NOTES_MS + 50);
  };
  host?.querySelectorAll(".toast").forEach(take);
  const mo = new MutationObserver((recs) => { for (const r of recs) r.addedNodes.forEach(take); });
  if (host) mo.observe(host, { childList: true });
  const hostWatch = new MutationObserver(() => { const t = document.getElementById("toasts"); if (t && !host) { t.querySelectorAll(".toast").forEach(take); mo.observe(t, { childList: true }); } });
  if (!host) hostWatch.observe(document.body, { childList: true });

  // ---- keys
  stopKeys?.();
  const onKey = (e: KeyboardEvent) => onKeyDown(e, ctx);
  window.addEventListener("keydown", onKey);
  stopKeys = () => window.removeEventListener("keydown", onKey);
  // A line now and then while standing still.
  clearInterval(idleTimer);
  if (!STILL) idleTimer = window.setInterval(() => {
    if (busy || performance.now() - lastInput < 24000 || (seeLine && seeLine.until > performance.now())) return;
    const t = word(`idle.${Hn}`, Math.floor(performance.now() / 25000));
    if (t) { seeLine = { text: t, until: performance.now() + 9000, at: -1 }; refreshCap(); lastInput = performance.now(); }
  }, 5000);
  publish(ctx);
  return () => {
    window.removeEventListener("resize", fit);
    mo.disconnect(); hostWatch.disconnect();
    stopKeys?.(); stopKeys = null;
    clearInterval(idleTimer);
    el.classList.remove("deep-crawl");
    // A redraw mounts again at once; leaving the Deep does not, and then the view rests.
    setTimeout(() => { if (mounts === myMount) { sc.detach(); notes = []; } }, 0);
  };
}

/** The pit top and any other screen of the Deep: the bed for it. Called by the place's mount. */
export function deepAmbience(ctx: Ctx): void {
  const d = R.slice(ctx).descent;
  ambience(d ? `deep-${["", "stores", "wet", "hot", "old"][horizonOf(d.level).n]}` : "pit-top", { fade: 1.5 });
}
export function leaveDeep(): void { ambience(null, { fade: 1.2 }); }

/** What the Deep is showing when it is not the view: the face, the plan, the pit top. For scripts that wait on __crawl. */
export function publishMode(ctx: Ctx, mode: "face" | "plan" | "top"): void {
  const d = R.slice(ctx).descent;
  (window as unknown as { __crawl: unknown }).__crawl = Object.freeze({ mode, chamber: d?.visit.at ?? -1, level: d?.level ?? 0, facing: DIR_WORD[facing], tween: false, queued: false, draws: scene?.draws ?? 0, plates: true, threshold: -1, still: STILL });
}
function publish(ctx: Ctx): void {
  if (!document.querySelector(".dc")) return; // the Deep is showing something else: its mount said what
  const d = R.slice(ctx).descent;
  (window as unknown as { __crawl: unknown }).__crawl = Object.freeze({ mode: planMode ? "plan" : "crawl",
    chamber: d?.visit.at ?? -1, level: d?.level ?? 0, facing: DIR_WORD[facing], tween: busy || !!scene?.busy, queued: !!queued,
    draws: scene?.draws ?? 0, plates: planMode || !!scene?.platesReady, threshold: d?.pending && !d.pending.sent ? d.pending.chamber : -1, still: STILL,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The fixed line

function lineEl(ctx: Ctx, m: CrawlModel): HTMLElement {
  const d = R.slice(ctx).descent!; const H = horizonOf(d.level);
  const here = m.byId[m.at]!;
  const adv = advise(ctx, m);
  const key = adv.kind === "step" ? "↑" : adv.kind === "turn" ? (adv.dir === left(facing) ? "←" : adv.dir === right(facing) ? "→" : "↓") : adv.id ? ACT_KEY[adv.id] ?? "" : "";
  const hz = H.name.replace(/^The /, "the ");
  const where = m.pending && !m.pending.sent
    ? `Level ${d.level}, ${hz}. At the threshold of ${named(m.byId[m.pending.chamber]?.name ?? "face")}.`
    : `Level ${d.level}, ${hz}. In ${named(here.name)}, facing ${DIR_WORD[facing]}.`;
  const cost = adv.cost ? h(`span.dc-tag${adv.cost.take > 0 ? ".hot" : ""}`, costText(adv.cost)) : null;
  return h("div.dc-line",
    h("h3.dc-title", "The Deep"),
    h("span.dc-where", { title: where }, where),
    h("span.dc-next", { title: `${adv.text}${adv.cost ? ` ${costText(adv.cost)}.` : ""}` }, h("b", "NEXT"), adv.text, " ", key ? h("kbd", key) : null, cost),
    h("button.btn", { type: "button", title: planMode ? "Back to the view from the cab (V)" : "Swap the view for the whole plan of the level (V)", onclick: () => togglePlan(ctx) }, planMode ? "View " : "Plan ", h("kbd", "V")));
}
function togglePlan(ctx: Ctx): void { planMode = !planMode; sfx("paper", { gain: 0.6 }); ctx.redraw(); }

// ---------------------------------------------------------------------------------------------------------------------
// The acts

interface ActBtn { id: string; label: string; cost: string; gain: string; tone?: "go" | "warn" | "plain"; off?: string; run: () => void }
function actList(ctx: Ctx, m: CrawlModel): ActBtn[] {
  const d = R.slice(ctx).descent!;
  const pend = R.pendingFace(ctx);
  if (pend) {
    const { face, named: isNamed } = pend; const H4 = horizonOf(d.level).n === 4; const fit = R.fitForFace(d);
    const out: ActBtn[] = [];
    out.push({ id: "send", label: "Send the machine in", cost: actCost("send"), gain: R.facePays(ctx, face, d.level), tone: "go", off: fit ? undefined : "The machine is not fit for a face. Mend it or signal the winder.", run: () => faceAct(ctx, "send") });
    if (face.open) out.push({ id: "open", label: "Walk through to the house", cost: "no cell", gain: "The post was beaten this era and lets you by.", run: () => faceAct(ctx, "open") });
    if (!isNamed) out.push({ id: "fusee", label: `Throw a fusee and slip past (${d.tools.fusee} left)`, cost: actCost("fusee"), gain: "Past unfought and unpaid. Quiet for the rest of the descent.", off: d.tools.fusee < 1 ? "No fusee left." : undefined, run: () => faceAct(ctx, "fusee") });
    if (!isNamed && d.issue.flags.shot && !d.used.shot) out.push({ id: "shot", label: "Fire the battery", cost: actCost("shot"), gain: "Roof down on the face: half salvage, no fight.", run: () => faceAct(ctx, "shot") });
    if (H4 && !isNamed) { const why = R.propsWhy(ctx); out.push({ id: "props", label: "Knock out the props", cost: actCost("props"), gain: "Past unfought and unpaid. The road behind the cab is shut for the rest of the descent.", off: why ?? undefined, run: () => faceAct(ctx, "props") }); }
    if (face.role !== "boss" && d.issue.flags.noentry && !d.used.noentry) out.push({ id: "noentry", label: "Post NO ENTRY", cost: actCost("noentry"), gain: "Its inhabitants stay out for the rest of the descent.", run: () => faceAct(ctx, "noentry") });
    out.push({ id: "standoff", label: "Stand off", cost: actCost("standoff"), gain: "Back into the chamber you came from. The face stays where it is.", off: face.role === "ambush" ? "It is on you already." : undefined, run: () => faceAct(ctx, "standoff") });
    return out;
  }
  const list: ActBtn[] = R.actions(ctx).map((a) => {
    let gain = a.pays || (a.id === "weld" ? "Condition back on the machine, here and now." : a.id === "patcher" ? "Condition back on the machine." : a.id === "watch" ? "Six cells back in the cab." : "");
    // The damper's gain when nothing of the level is charted yet: said plainly.
    if (a.id === "damper" && /none you have charted.*none you have charted/.test(gain)) gain = "The heat goes to the other set of plates. None you have charted changes.";
    const label = a.label.replace(/ \((\d+ cells?|1 weld charge|\d+ charge)\)$/, "");
    return { id: a.id, label, cost: actCost(a.id), gain, tone: a.tone, off: a.off, run: () => doAct(ctx, a.id) };
  });
  // A refuge with nothing to bank and the machine sound still shows its bench and its banking, and why not now.
  const here = m.byId[m.at];
  if (here?.kind === "refuge") {
    if (!list.some((a) => a.id === "bank")) list.unshift({ id: "bank", label: "Bank what you carry", cost: "no cell", gain: "", off: "Nothing carried to bank.", run: () => {} });
    if (!list.some((a) => a.id === "mend")) {
      const d0 = R.slice(ctx).descent!;
      const why = d0.condition >= 1 ? `${R.machineName(ctx)} is at 100%: nothing to mend.` : "Mended here once already on this visit.";
      list.splice(1, 0, { id: "mend", label: "Mend at the bench", cost: "no cell", gain: "", off: why, run: () => {} });
    }
  }
  return list;
}
function actsEl(ctx: Ctx, m: CrawlModel): HTMLElement {
  const adv = advise(ctx, m);
  const list = actList(ctx, m);
  // The advised act leads; signalling the winder comes last; what cannot be done now sits after what can.
  const rank = (a: ActBtn) => (adv.kind === "act" && adv.id === a.id ? 0 : a.id === "ring" ? 3 : a.off ? 2 : 1);
  list.sort((a, b) => rank(a) - rank(b));
  return h("div.dc-acts", list.map((a) => {
    const isAdv = adv.kind === "act" && adv.id === a.id;
    const warn = a.tone === "warn" && (a.id !== "ring" || isAdv || R.slice(ctx).descent!.cells <= 3);
    const b = h(`button.dc-act${warn ? ".warn" : ""}${isAdv ? ".dc-advised" : ""}${a.id === "ring" && !isAdv ? ".small" : ""}`, { type: "button", title: a.off ?? a.gain, onclick: () => input(a.run) },
      h("kbd", ACT_KEY[a.id] ?? ""),
      h("span.dc-lab", a.label, h("span.dc-cost", a.cost)),
      h("span.dc-gain", a.off ?? a.gain)) as HTMLButtonElement;
    if (a.off) b.disabled = true;
    return b;
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// The side: the section, the automap, the cab's sheet, the slate

function sideEl(ctx: Ctx, m: CrawlModel): HTMLElement {
  const d = R.slice(ctx).descent!;
  const here = m.byId[m.at]!;
  return h("div.dc-side",
    h("div.dc-box", h("div.dc-capt", h("span", "Section, No. 2 Shaft"), h("b", `Class ${R.classOf(ctx, d.level)} posted`)), sectionStrip(ctx) as unknown as Node),
    h("div.dc-box", h("div.dc-capt", h("span", `Level ${d.level} plan`), h("span", `lamp shows ${m.reach} ${m.reach === 1 ? "chamber" : "chambers"} ahead`)), miniMap(ctx, m) as unknown as Node,
      h("div.dc-here", `You: ${named(here.name)}, facing ${DIR_WORD[facing]}`)),
    sheetEl(ctx),
    notesEl(),
    slateEl(ctx));
}
/** The town's notices while the view is up: a short stack over the slate, each for twenty seconds. */
const NOTES_MS = 20000;
function notesEl(): HTMLElement {
  const now = performance.now(); const fresh = notes.filter((n) => now - n.at < NOTES_MS).slice(-2);
  return h("div.dc-notes", fresh.map((n) => h(`div.${n.tone}`, n.text)));
}
function slateEl(ctx: Ctx): HTMLElement {
  const d = R.slice(ctx).descent;
  const log = (d?.log ?? []).slice(-14);
  return h("div.dc-slate", log.map((l, i) => h(`div${i === log.length - 1 ? ".last" : ""}`, l)));
}

function sectionStrip(ctx: Ctx): SVGElement {
  const st = R.slice(ctx); const d = st.descent!;
  const W = 316, CW = 24, GAP = 6, X0 = 2;
  const svg = s("svg", { class: "dc-svg", viewBox: `0 0 ${W} 34`, role: "img", "aria-label": "Section through the twelve levels" });
  HORIZONS.forEach((H, hi) => {
    const x0 = X0 + hi * (3 * CW + GAP + 3); const open = H.opensWeek <= ctx.week();
    svg.append(s("text", { class: "lv-h", x: x0 + 1, y: 8 }, H.short.length > 0 ? H.name.replace(/^The /, "").toUpperCase().slice(0, 13) : ""));
    H.levels.forEach((level, li) => {
      const x = x0 + li * CW; const you = d.level === level;
      svg.append(s("rect", { class: you ? "lv-you" : open ? "lv" : "lv-shut", x, y: 12, width: CW - 2, height: 20, rx: 2 }, s("title", {}, `Level ${level}${open ? `, Class ${R.classOf(ctx, level)}` : `: sealed until Week ${H.opensWeek}`}${st.insets.includes(level) ? ", your inset thrown" : ""}`)));
      svg.append(s("text", { class: you ? "lv-you-t" : "lv-t", x: x + (CW - 2) / 2, y: 25, "text-anchor": "middle" }, String(level)));
      if (st.insets.includes(level)) svg.append(s("circle", { class: "ins", cx: x + CW - 6, cy: 15.5, r: 2.2 }));
    });
  });
  return svg;
}

function miniMap(ctx: Ctx, m: CrawlModel): SVGElement {
  const d = R.slice(ctx).descent!;
  // Cropped to what the chart shows (at least four chambers by three), so the cells are large in the panel.
  const xs = m.cells.map((c) => c.x), ys = m.cells.map((c) => c.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  while (x1 - x0 < 3) { if (x0 > 0) x0--; else x1++; if (x1 - x0 < 3) x1++; }
  while (y1 - y0 < 2) { if (y0 > 0) y0--; else y1++; if (y1 - y0 < 2) y1++; }
  const CW = 56, CH = 46, NW = 44, NH = 32, P = 3;
  const W = P * 2 + (x1 - x0 + 1) * CW, Ht = P * 2 + (y1 - y0 + 1) * CH;
  const svg = s("svg", { class: "dc-svg dc-map", viewBox: `0 0 ${W} ${Ht}`, role: "img", "aria-label": `Plan of Level ${d.level}` });
  const cx = (c: { x: number }) => P + (c.x - x0) * CW + CW / 2, cy = (c: { y: number }) => P + (c.y - y0) * CH + CH / 2;
  // Roads as the chart draws them.
  for (const c of m.cells) for (let k = 0; k < 4; k++) {
    const n = c.next[k]!; const road = c.roads[k];
    if (n < c.id || !road || c.sides[k] !== "open") continue;
    const o = m.byId[n]; if (!o) continue;
    const cls = road === "fallen" ? "rd-fall" : road === "flooded" ? "rd-shut" : road === "low" ? "rd-wet" : (c.known === "here" || c.known === "charted") && (o.known === "here" || o.known === "charted") ? "rd" : "rd-dim";
    svg.append(s("line", { class: cls, x1: cx(c), y1: cy(c), x2: cx(o), y2: cy(o) }));
  }
  const here = m.byId[m.at]!;
  for (const c of m.cells) {
    const isHere = c.id === m.at;
    const adj = here.next.includes(c.id) && !m.pending;
    const why = adj ? R.canMove(ctx, c.id) : "x";
    const cls = isHere ? "nd-here" : c.known === "charted" ? "nd-chart" : c.known === "lit" ? "nd-lit" : "nd-tell";
    const spent = c.spent || c.done > 0;
    const g = s("g", { class: `nd ${cls}${!why ? " nd-go" : ""}${spent && !isHere ? " nd-done" : ""}`, onclick: !why ? () => input(() => stepTo(ctx, c.id)) : undefined });
    g.append(s("title", {}, c.known === "tell" ? `Not charted: ${c.tell}` : `${c.name}${c.units.length && c.done === 0 ? `: ${c.plate === "?" ? "a face" : c.units.map((u) => `Class ${u.grade} ${u.kind}`).join(" and ")}` : ""}${!why ? ". Press to step there." : ""}`));
    g.append(s("rect", { x: cx(c) - NW / 2, y: cy(c) - NH / 2, width: NW, height: NH, rx: 3 }));
    const kind = c.kind === "office" && c.done !== 0 ? "office" : c.kind;
    if (!isHere) g.append(icon(kind, cx(c), cy(c), { letter: c.plate || (c.kind === "refuge" ? R.planOf(ctx, d.level).chambers[c.id]!.letter : undefined), on: c.thrown, scale: 0.95 }));
    if (c.hot === "now") g.append(s("text", { class: "hot", x: cx(c) - NW / 2 + 2, y: cy(c) - NH / 2 + 8 }, "HOT"));
    if (isHere) {
      // You, and which way the cab faces.
      const a = ["0,-11 7,6 -7,6", "11,0 -6,7 -6,-7", "0,11 -7,-6 7,-6", "-11,0 6,-7 6,7"][facing]!;
      g.append(s("polygon", { class: "you", points: a, transform: `translate(${cx(c)},${cy(c)})`, style: "fill:#201a05;stroke:none" }));
    }
    svg.append(g);
  }
  return svg;
}

function sheetEl(ctx: Ctx): HTMLElement {
  const d = R.slice(ctx).descent!; const bot = R.machineOf(ctx);
  const pips = h("div.dc-pips", Array.from({ length: d.cellsMax }, (_, i) => h(`i${i < d.cells ? (d.cells <= 3 ? ".low" : ".on") : ""}`)), h("span", `${d.cells}/${d.cellsMax}`));
  const pc = Math.round(d.condition * 100);
  // The bar runs from what it last showed to where the machine stands now, so a loss is seen being taken.
  const from = shownCond >= 0 && !STILL ? shownCond : pc; shownCond = pc;
  const fill = h(`i${pc < 35 ? ".low" : pc < 65 ? ".mid" : ""}`, { style: { width: `${from}%` } });
  if (from !== pc) requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${pc}%`; }));
  const fit = R.fitForFace(d);
  const cond = h("div.dc-condrow", h("div.dc-cond", fill), h(`span${fit ? "" : ".bad"}`, `${pc}%${fit ? "" : ", not fit for a face"}`));
  const rows: [string, Node | string][] = [
    ["Cells", pips],
    ["Lamp", `${d.issue.lampName}, ${R.sight(ctx).reach} ahead`],
    ["Tools", `weld gun ${d.tools.weld}, fusees ${d.tools.fusee}`],
    [bot.name.length > 12 ? "Machine" : bot.name, cond],
    ["Carried", R.carryText(d.carried)],
    ["Banked", R.carryText(d.banked)],
  ];
  if (d.mate) rows.push(["With you", `${d.mate.name}, ${R.pct(d.mate.condition ?? 1)}${R.mateFights(d) ? "" : ", in the cab"}`]);
  const dl = h("dl.dc-sheet");
  for (const [k, v] of rows) dl.append(h("dt", k), h("dd", v));
  return h("div.dc-box", h("div.dc-capt", h("span", "The cab"), h("span", `faces won ${d.facesWon}`)), dl);
}

// ---------------------------------------------------------------------------------------------------------------------
// Overlays on the view: the chips, the compass, one notice lane, one caption lane, the pad, the face card

/** The horizon's rule as it stands now, for the chip beside the lamp. Empty in the Old Stores. */
function chipText(ctx: Ctx, m: CrawlModel): string {
  const d = R.slice(ctx).descent!;
  if (m.horizon === 2) return `${m.tideLow ? "Low tide" : "Tide in"}, sluice ${m.sluice ? "worked" : "shut"}`;
  if (m.horizon === 3) { const n = m.cells.filter((c) => c.hot === "now").length; return `Damper ${m.damper ? "turned" : "as found"}, ${n} hot ${n === 1 ? "plate" : "plates"} known`; }
  if (m.horizon === 4) return `Props ${d.visit.props !== undefined ? "knocked out on this level" : "standing"}`;
  return "";
}
let capEl: HTMLElement | null = null;
let capAhead = "";
function captionNow(): { text: string; ahead: boolean } {
  if (seeLine && seeLine.until > performance.now()) return { text: seeLine.text, ahead: false };
  if (capAhead) return { text: capAhead, ahead: true };
  return { text: lastSee?.text ?? "", ahead: false };
}
function refreshCap(): void {
  if (!capEl) return;
  const c = captionNow();
  capEl.textContent = c.text; capEl.classList.toggle("ahead", c.ahead);
}
function overlays(view: HTMLElement, ctx: Ctx, m: CrawlModel): void {
  const d = R.slice(ctx).descent!; const here = m.byId[m.at]!;
  const threshold = !!m.pending && !m.pending.sent;
  if (!planMode) {
    view.append(h("div.dc-ov.dc-pool"), h(`div.dc-ov.dc-under${here.hot === "now" ? ".on" : ""}`));
    view.append(h("div.dc-ov.dc-compass", DIR_WORD[left(facing)].slice(0, 1).toUpperCase(), h("span", "‹"), `facing ${DIR_WORD[facing]}`, h("span", "›"), DIR_WORD[right(facing)].slice(0, 1).toUpperCase()));
  }
  // The lamp, and beside it the horizon's rule as it stands: it flashes when the plant is worked or the tide turns.
  const chip = chipText(ctx, m);
  if (chip !== lastChip) { lastChip = chip; chipAt = performance.now(); }
  const cls = ["", "", "wet", "hot", "old"][m.horizon];
  view.append(h("div.dc-ov.dc-chips",
    h("span.dc-chip", h("b", d.issue.lampName), ` shows ${m.reach} ahead`),
    chip ? h(`span.dc-chip.rule.${cls}${performance.now() - chipAt < 1400 ? ".flash" : ""}`, chip) : null));
  // One caption: the line for the chamber just come into, then what is down the road ahead; nothing at a threshold.
  capAhead = threshold || planMode ? "" : aheadLine(m, here);
  capEl = h("div.dc-ov.dc-cap");
  if (!threshold && !planMode) { view.append(capEl); refreshCap(); }
  // A notice still showing when the page is drawn again carries on from where its fade had got to.
  if (flashLine && performance.now() - flashLine.at < NOTE_MS - 100) view.append(h(`div.dc-ov.dc-note.${flashLine.tone}`, { style: { animationDelay: `-${Math.round(performance.now() - flashLine.at)}ms` } }, flashLine.text));
  view.append(h("div.dc-ov.dc-vign"), h("div.dc-ov.dc-fade"));
  if (planMode) return;
  // The pad, with what the step ahead costs over it.
  const adv = advise(ctx, m);
  const pb = (cls: string, glyph: string, title: string, fn: () => void, advised: boolean) => {
    const b = h(`button.btn.${cls}${advised ? ".dc-advised" : ""}`, { type: "button", title, onclick: () => input(fn) }, glyph) as HTMLButtonElement;
    if (threshold) b.disabled = true;
    return b;
  };
  const stepWhy = stepTarget(ctx, facing);
  const nextCell = here.next[facing]! >= 0 ? m.byId[here.next[facing]!] : undefined;
  const sc = !stepWhy.why && nextCell ? stepCost(ctx, m, m.at, nextCell.id) : null;
  const costEl = threshold ? null : h(`div.dc-padcost${adv.kind === "step" ? ".adv" : ""}`, sc ? ["↑ 1 cell", sc.take > 0 ? h("span.hot", `, ${Math.round(sc.take * 100)}% hot plate`) : null] : stepWhy.to < 0 ? "↑ rock" : "↑ shut");
  view.append(h("div.dc-pad", costEl,
    pb("dc-up", "↑", stepWhy.why ?? `Step on${nextCell && nextCell.known !== "tell" ? ` into ${named(nextCell.name)}` : ""}: ${sc ? costText(sc) : "1 cell"} (↑)`, () => doStep(ctx), adv.kind === "step"),
    pb("dc-l", "←", "Turn left (←)", () => doTurn(ctx, left(facing)), adv.kind === "turn" && adv.dir === left(facing)),
    pb("dc-dn", "↓", "Turn about (↓)", () => doTurn(ctx, about(facing)), adv.kind === "turn" && adv.dir === about(facing)),
    pb("dc-r", "→", "Turn right (→)", () => doTurn(ctx, right(facing)), adv.kind === "turn" && adv.dir === right(facing))));
  // At the threshold of a face: who stands there and what it pays, beside the machines themselves.
  const pend = R.pendingFace(ctx);
  if (pend && !m.pending?.sent) {
    view.classList.add("has-card");
    const { face } = pend; const who = officialOn(d.level), boss = bossOn(d.level);
    const posted = face.role === "official" ? who?.line : face.role === "boss" ? boss?.line : face.role === "stray" ? "A stray with a history. Met and left, it is woken and walks up to your branch's lines." : face.role === "woken" ? "Woken, with a bounty on it." : face.role === "units" && face.units[0]?.name === R.GANGER.name ? R.GANGER.line : "";
    view.append(h("div.dc-ov.dc-face",
      h("h4", R.unitsText(face)),
      posted ? h("p", posted) : null,
      h("p", h("span.k", "Pays"), R.facePays(ctx, face, d.level)),
      h("p", h("span.k", "If lost"), R.carryEmpty(d.carried) ? "The machine is winched home and the cage brings you up." : `The machine is winched home, the cage brings you up, and you lose ${R.carryText(d.carried)}.`),
      R.firstFace(ctx) ? h("p", h("span.k", "First face"), `${R.machineName(ctx)} fights by itself; you give it one order every five seconds from a refuge.`) : null));
  }
}
function aheadLine(m: CrawlModel, here: Cell): string {
  let c: Cell | undefined = here;
  for (let i = 0; i < 4 && c; i++) {
    const n: number = c.next[facing]!;
    if (n < 0 || c.sides[facing] !== "open") return "";
    const road = c.roads[facing];
    const o: Cell | undefined = m.byId[n];
    if (!o) return "";
    if (road === "flooded") return "Under water down this road.";
    if (road === "fallen") return "The roof is down on this road.";
    if (o.known === "tell") return `In the dark ahead: ${o.tell}.`;
    const said = word(`ahead.${o.kind}`, o.id, { name: o.name });
    if (o.units.length && o.done === 0) return said || `Ahead, ${named(o.name)}: ${o.plate === "?" ? "a face, its plate unread" : o.units.map((u) => `Class ${u.grade} ${u.kind}`).join(" and ")}.`;
    if (o.hot === "now") return `Ahead, ${named(o.name)}: hot plate.`;
    if (o.kind !== "passage") return said || `Ahead, ${named(o.name)}${o.kind === "cache" && o.spent ? ", emptied this week" : ""}.`;
    c = o;
  }
  return "";
}

// ---------------------------------------------------------------------------------------------------------------------
// Input: one at a time, one kept while the view moves

function input(fn: () => void): void {
  lastInput = performance.now();
  if (busy || scene?.busy) { queued = fn; publish(ctxRef!); return; }
  fn();
}
function runQueued(): void {
  const q = queued; queued = null;
  if (ctxRef) publish(ctxRef);
  if (q) setTimeout(q, 0);
}
let ctxRef: Ctx | null = null;

function onKeyDown(e: KeyboardEvent, ctx: Ctx): void {
  ctxRef = ctx;
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (document.querySelector(".modal-wrap")) return;
  const t = e.target as HTMLElement | null;
  if (t && t.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return;
  if (document.querySelector("[data-own-keys]")) return;
  const d = R.slice(ctx).descent; if (!d) return;
  const m = crawlModel(ctx); if (!m) return;
  const k = e.key;
  const go = (fn: () => void) => { e.preventDefault(); input(fn); };
  const threshold = !!m.pending && !m.pending.sent;
  if (k === "v" || k === "V") { e.preventDefault(); togglePlan(ctx); return; }
  if (k.startsWith("Arrow")) {
    e.preventDefault();
    if (threshold || planMode) return;
    // The turn is worked out when it is played, from the facing then: left then right comes back to where it began.
    if (k === "ArrowUp") go(() => doStep(ctx));
    else if (k === "ArrowLeft") go(() => doTurn(ctx, left(facing)));
    else if (k === "ArrowRight") go(() => doTurn(ctx, right(facing)));
    else if (k === "ArrowDown") go(() => doTurn(ctx, about(facing)));
    return;
  }
  if (k === "Enter" || k === " ") {
    // A focused button takes its own Enter and Space (the shell puts focus back on the last pressed after a redraw).
    if (t && t.closest?.("button, a, summary")) return;
    const a = advise(ctx, m);
    if (a.kind === "step" && !planMode) go(() => doStep(ctx));
    else if (a.kind === "turn" && a.dir !== undefined && !planMode) go(() => doTurn(ctx, a.dir!));
    else if (a.kind === "act" && a.id) { const b = actList(ctx, m).find((x) => x.id === a.id); if (b && !b.off) go(b.run); }
    return;
  }
  if (k.length === 1) {
    const up = k.toUpperCase();
    if (up === "W" || up === "T") return; // the shell's: the whistle and the clock
    const b = actList(ctx, m).find((x) => ACT_KEY[x.id] === up && !x.off) ?? actList(ctx, m).find((x) => ACT_KEY[x.id] === up);
    if (b) { if (b.off) { e.preventDefault(); refuse(ctx, b.off); } else go(b.run); }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Moves

/** One notice at a time in the lane under the compass, for about two and a half seconds. */
function flash(text: string, tone: "bad" | "note" | "good" = "note"): void {
  flashLine = { text, tone, at: performance.now() };
  const view = document.querySelector(".dc-view");
  if (!view) return;
  view.querySelectorAll(".dc-note").forEach((x) => x.remove());
  view.append(h(`div.dc-ov.dc-note.${tone}`, text));
}
function refuse(ctx: Ctx, why: string): void {
  sfx("ui-deny", { gain: 0.6 });
  flash(why, "bad");
  void ctx;
}
function enter(ctx: Ctx): void {
  const m = crawlModel(ctx); if (!m) return;
  const c = m.byId[m.at]!;
  const t = word(`see.${m.horizon}.${c.kind}`, c.id + m.descent * 13, { name: c.name });
  seeLine = t ? { text: t, until: performance.now() + 7000, at: c.id } : null;
  lastSee = t ? { text: t, at: c.id } : null;
  refreshCap();
  // When the line has had its time, the caption goes over to what is ahead.
  if (t && !STILL) setTimeout(() => refreshCap(), 7050);
}
function setOverlay(cls: string, on: boolean): void { document.querySelector(`.dc-view .${cls}`)?.classList.toggle("on", on); }

async function doTurn(ctx: Ctx, to: Dir): Promise<void> {
  ctxRef = ctx;
  if (!scene || to === facing) return;
  busy = true;
  const delta = to === left(facing) ? Math.PI / 2 : to === right(facing) ? -Math.PI / 2 : Math.PI;
  const target = scene.yaw + delta;
  facing = to;
  if (seeLine) seeLine.until = 0; // looking round: the caption goes to what is ahead now
  sfx("turn", { gain: 0.45 });
  await scene.turn(target, delta === Math.PI ? 380 : 250);
  scene.yaw = yawOf(facing) + Math.round((scene.yaw - yawOf(facing)) / (2 * Math.PI)) * 2 * Math.PI;
  busy = false;
  ctx.redraw();
  runQueued();
}

async function stepTo(ctx: Ctx, to: number): Promise<void> {
  const d = R.slice(ctx).descent; if (!d) return;
  const plan = R.planOf(ctx, d.level); const dir = dirTo(plan.chambers[d.visit.at]!, plan.chambers[to]!);
  if (dir !== facing) { await doTurn(ctx, dir); }
  await doStep(ctx);
}
/** A step from the plan: the rules' move, no animation (the view is not showing); the cab faces the way it went. */
function planStep(ctx: Ctx, to: number): void {
  const d = R.slice(ctx).descent; if (!d) return;
  const plan = R.planOf(ctx, d.level); const dir = dirTo(plan.chambers[d.visit.at]!, plan.chambers[to]!);
  const r = R.move(ctx, to);
  if (!r.ok) { refuse(ctx, r.why); return; }
  facing = dir; sfx(STEP_SOUND[horizonOf(d.level).n]!, { gain: 0.7 });
  if (r.what === "ambush") flash("Ambush. They are out of the dark and on you.", "bad");
  // The view is put where the cab now stands (and the line for the chamber is set) when it is drawn again.
  ctx.redraw();
}

async function doStep(ctx: Ctx): Promise<void> {
  ctxRef = ctx;
  const sc = scene; if (!sc) return;
  const st = R.slice(ctx); const d = st.descent; if (!d) return;
  const tgt = stepTarget(ctx, facing);
  if (tgt.why) {
    busy = true;
    sfx("bump", { gain: 0.8 });
    flash(tgt.why, "bad");
    await sc.bump(facing);
    busy = false; runQueued();
    return;
  }
  const plan = R.planOf(ctx, d.level); const from = plan.chambers[d.visit.at]!;
  const cond0 = d.condition;
  const r = R.move(ctx, tgt.to);
  if (!r.ok) { busy = true; sfx("bump"); flash(r.why, "bad"); await sc.bump(facing); busy = false; runQueued(); return; }
  busy = true;
  const m = crawlModel(ctx)!;
  lastSig = JSON.stringify(m); sc.setModel(m);
  sc.flicker = d.cells <= 3 && d.cells > 0;
  const Hn = horizonOf(d.level).n;
  sfx(STEP_SOUND[Hn]!, { gain: 0.8 });
  sfx(STEP_SOUND[Hn]!, { gain: 0.6, delay: 0.17 });
  if (r.what === "moved") {
    await sc.glide(sc.placeFor(plan.chambers[tgt.to]!), 350);
    viewAt = { descent: d.id, level: d.level, at: tgt.to, threshold: -1 };
    const took = cond0 - d.condition;
    if (took > 0.001) {
      // Hot plate: the condition it took, shown as it is taken.
      sfx("weld", { gain: 0.5, rate: 0.6 });
      setOverlay("dc-vign", true); setOverlay("dc-under", true);
      flash(`Hot plate: ${Math.round(took * 100)}% off the machine. It stands at ${Math.round(d.condition * 100)}%.`, "bad");
      sc.heat = 0.8;
      await sc.jolt(0.025, 420);
      setOverlay("dc-vign", false);
      sc.heat = 0;
    } else if (d.cells === 3) { sfx("lamp-gutter", { gain: 0.7 }); flash("Three cells left. The lamp is guttering.", "bad"); }
    enter(ctx);
  } else {
    // A face: the cab stops at the threshold. An ambush does not wait.
    await sc.glide(sc.placeFor(from, facing), 420);
    viewAt = { descent: d.id, level: d.level, at: from.id, threshold: tgt.to };
    if (r.what === "ambush") {
      sfx("caught"); sfx("alarm-face", { delay: 0.2 });
      flash("Ambush. They are out of the dark and on you.", "bad");
      await sc.jolt(0.07, 600);
    } else {
      sfx("alarm-face", { gain: 0.7 });
    }
  }
  busy = false;
  ctx.redraw();
  runQueued();
}

/** What a face's choice does, animated after the rules have settled it. */
async function faceAct(ctx: Ctx, id: string): Promise<void> {
  ctxRef = ctx;
  const sc = scene; const d = R.slice(ctx).descent; if (!sc || !d || !d.pending) return;
  const plan = R.planOf(ctx, d.level); const from = plan.chambers[d.visit.at]!; const to = plan.chambers[d.pending.chamber]!;
  if (id === "send") {
    sfx("horn", { gain: 0.7 });
    d.pending.sent = true;
    ctx.redraw();
    return;
  }
  const why = id === "standoff" ? R.standOff(ctx) : R.slipPast(ctx, id as "fusee" | "shot" | "noentry" | "open" | "props");
  if (why) { refuse(ctx, why); ctx.redraw(); return; }
  busy = true;
  if (id === "standoff") {
    sfx("turn", { gain: 0.5 });
    await sc.glide(sc.placeFor(from), 380);
    viewAt = { descent: d.id, level: d.level, at: from.id, threshold: -1 };
  } else if (id === "props") {
    // The props kicked out and the roof down on the machines; then the cab through, the road behind it shut, and a
    // beat facing the fall before anything else is asked.
    document.querySelector(".dc-view .dc-face")?.remove();
    sfx("timber-creak"); sfx("props-out", { delay: 0.22 });
    await sc.knockProps(to.id, from.id);
    sfx(STEP_SOUND[4]!, { gain: 0.7 });
    await sc.glide(sc.placeFor(to), 620, 0.03);
    const m = crawlModel(ctx)!; lastSig = JSON.stringify(m); sc.setModel(m);
    viewAt = { descent: d.id, level: d.level, at: to.id, threshold: -1 };
    flash("The roof is down on the face, and on the road behind you.", "note");
    await sc.wait(900);
    enter(ctx);
  } else {
    if (id === "fusee") { sfx("fusee"); await sc.sparks(sc.ahead(facing, 2.4, 0.8), 0xff7040, 800); }
    else if (id === "shot") { sfx("props-out"); await sc.jolt(0.08, 700); }
    else if (id === "noentry") { sfx("sign"); sfx("stamp", { delay: 0.3 }); }
    else sfx("door-open");
    const m = crawlModel(ctx)!; lastSig = JSON.stringify(m); sc.setModel(m);
    sfx(STEP_SOUND[horizonOf(d.level).n]!, { gain: 0.7 });
    await sc.glide(sc.placeFor(to), 520);
    viewAt = { descent: d.id, level: d.level, at: to.id, threshold: -1 };
    enter(ctx);
  }
  busy = false;
  ctx.redraw();
  runQueued();
}

async function doAct(ctx: Ctx, id: string): Promise<void> {
  ctxRef = ctx;
  const sc = scene; const st = R.slice(ctx); const d = st.descent; if (!sc || !d) return;
  const level0 = d.level; const at = d.visit.at; const did = d.id;
  // The plant is worked where it can be seen: the cab turns to face its wheel first.
  if ((id === "sluice" || id === "damper") && !planMode) {
    const m0 = crawlModel(ctx)!; const side = sc.plantSide(m0.byId[m0.at]!);
    if (side >= 0 && side !== facing && !R.actions(ctx).find((a) => a.id === id)?.off) { await doTurnQuiet(side as Dir); }
  }
  const before = crawlModel(ctx)!;
  const why = R.act(ctx, id);
  if (why) { refuse(ctx, why); ctx.redraw(); return; }
  busy = true;
  const after = R.slice(ctx).descent;
  try {
    switch (id) {
      case "inset": sfx("lever"); await sc.work(at, "lever"); sfx("brass", { gain: 0.8 }); flash("The inset is thrown. The cage stops here for you until the Audit.", "good"); break;
      case "bank": sfx("haul", { gain: 0.6 }); sfx("brass", { delay: 0.3 }); await sc.jolt(0.012, 300); flash("Banked. It comes up whatever happens.", "good"); break;
      case "mend": case "weld": case "patcher": sfx("weld"); await sc.sparks(sc.ahead(facing), 0xffd070, 750); break;
      case "cut": sfx("weld"); await sc.sparks(sc.ahead(facing, 1.0, 0.9), 0xffd070, 600); sfx("crate-open"); await sc.work(at, "open"); break;
      case "passkey": sfx("key"); sfx("crate-open", { delay: 0.35 }); await sc.work(at, "open"); break;
      case "cache": sfx("crate-open"); await sc.work(at, "open"); sfx("brass", { gain: 0.7 }); break;
      case "main": sfx("lever"); sfx("wheel", { delay: 0.3 }); await sc.work(at, "lever"); sfx("horn", { gain: 0.5 }); break;
      case "sluice": case "damper": {
        // The wheel turned, then what it did, in the same frame: water falls or rises, or the heat moves.
        sfx("wheel"); sfx(id, { delay: 0.35 });
        await sc.turnWheel(at, id === "sluice" && !after?.visit.sluice ? -1 : 1);
        const m = crawlModel(ctx)!; lastSig = JSON.stringify(m); sc.setModel(m);
        refreshChip(ctx, m);
        flash(plantSaid(before, m), "note");
        await sc.wait(1500);
        break;
      }
      case "load": sfx("haul"); await sc.jolt(0.015, 300); break;
      case "light": sfx("fusee"); await sc.sparks(sc.ahead(facing, 1.2, 1.2), 0xff9040, 700); break;
      case "read": sfx("paper"); sfx("ui-pencil", { delay: 0.3 }); break;
      case "job": sfx("hatch"); sfx("stamp", { delay: 0.4 }); sfx("brass", { delay: 0.7 }); flash("OBLIGED. Brass up in the bucket.", "good"); break;
      case "setdown": sfx("bump", { gain: 0.6 }); break;
      case "watch": sfx("ui-tick"); sfx("lamp-up", { delay: 0.2 }); break;
      case "shaft": {
        sfx("timber-creak", { gain: 0.6 }); sfx("step-grit", { delay: 0.2 }); sfx("step-grit", { delay: 0.6 });
        setOverlay("dc-fade", true);
        await sc.glide(sc.pos.clone().setY(sc.pos.y - 2.6), 900, 0.02);
        break;
      }
      case "ring": {
        sfx("whistle", { gain: 0.35 }); sfx("cage-run", { delay: 0.3 });
        await sc.cage("up", 1100);
        setOverlay("dc-fade", true);
        await new Promise((r) => setTimeout(r, STILL ? 0 : 450));
        viewAt = null;
        break;
      }
    }
  } catch (e) { console.error(e); }
  if (after && (after.level !== level0 || after.id !== did)) viewAt = null; // a new level: the mount brings the cage down
  else if (after) { const m = crawlModel(ctx)!; lastSig = JSON.stringify(m); sc.setModel(m); }
  busy = false;
  ctx.redraw();
  runQueued();
}
/** A turn inside an act: the view's facing changes, no redraw until the act is done. */
async function doTurnQuiet(to: Dir): Promise<void> {
  if (!scene || to === facing) return;
  busy = true;
  const delta = to === left(facing) ? Math.PI / 2 : to === right(facing) ? -Math.PI / 2 : Math.PI;
  facing = to; sfx("turn", { gain: 0.45 });
  await scene.turn(scene.yaw + delta, delta === Math.PI ? 380 : 260);
  scene.yaw = yawOf(facing);
  document.querySelector(".dc-compass")?.replaceChildren(DIR_WORD[left(facing)].slice(0, 1).toUpperCase(), h("span", "‹"), `facing ${DIR_WORD[facing]}`, h("span", "›"), DIR_WORD[right(facing)].slice(0, 1).toUpperCase());
}
function refreshChip(ctx: Ctx, m: CrawlModel): void {
  const t = chipText(ctx, m); const el = document.querySelector(".dc-chip.rule");
  if (!el || t === lastChip) return;
  lastChip = t; chipAt = performance.now();
  el.textContent = t; el.classList.remove("flash"); void (el as HTMLElement).offsetWidth; el.classList.add("flash");
}
/** What working the plant changed, from the model before and after: roads under water or open, plates hot or cooled. */
function plantSaid(a: CrawlModel, b: CrawlModel): string {
  if (b.horizon === 2) {
    let opened = 0, shut = 0;
    for (const c of b.cells) for (let k = 0; k < 4; k++) {
      const n = c.next[k]!; if (n < c.id) continue;
      const was = a.byId[c.id]?.roads[k]; const now = c.roads[k];
      if (was === "flooded" && now !== "flooded") opened++; else if (was !== "flooded" && now === "flooded") shut++;
    }
    const bits = [opened ? `${opened} ${opened === 1 ? "road" : "roads"} drained` : "", shut ? `${shut} ${shut === 1 ? "road" : "roads"} under water` : ""].filter(Boolean);
    return `${b.sluice ? "The sluice is worked: the water drops." : "The sluice is shut: the water rises."}${bits.length ? ` Of what the lamp shows, ${bits.join(", ")}.` : ""}`;
  }
  const hot = b.cells.filter((c) => c.hot === "now" && a.byId[c.id]?.hot !== "now").length;
  const cool = b.cells.filter((c) => c.hot !== "now" && a.byId[c.id]?.hot === "now").length;
  return `The damper wheel is turned${b.damper ? "" : " back"}: the heat moves.${hot || cool ? ` Of what the lamp shows, ${hot} hot now, ${cool} cooled.` : ""}`;
}

export function resetCrawlView(): void { viewAt = null; lastSig = ""; }
export { S as GRID };
void DX; void DY;
