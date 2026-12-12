/**
 * The Deep: the screen. The pit top (cage, lamp room, who is below, mains, hatches), the kit locker, and a descent:
 * the section through the twelve levels on the left, the level's plan on the right, and the fork under it.
 * Rules live in rules.ts; this file only draws and calls them.
 */
import { DEED, EV } from "../../core/keys";
import type { Ctx } from "../../core/types";
import { bar, button, facts, fold, grid, h, note, panel, para, row, screen, table, tag, toast } from "../../ui/kit";
import { BOSSES, HORIZONS, LOCKER_HOLDS, MAINS, OFFICIALS, OLD_HANDS, PLACES, TUNE, bossOn, horizonOf, mainOn, officialOn } from "./data";
import * as R from "./rules";
import { icon, s } from "./glyphs";
import { deepAmbience, drawCrawl, glAvailable, leaveDeep, planWanted, publishMode, resetCrawlView, setPlanMode } from "./crawl/view";
import { crawlDemo, crawlDemoOf } from "./crawl/demo";
import { pitHead } from "./crawl/pittop";

let tab: "top" | "locker" = "top";
let picked = 0;
/** The shed's machine rides in the cab in place of the bench machine (the person's choice at the pit top). */
let rideShed = false;
let faceToken = 0;
/** The printed answer to the last ask at the pit top, and the whistle it was had at. */
let askSaid: { line: string; at: number; good: boolean } | null = null;
let lastSub: string | undefined;

const CSS = `
.deep-cols { display: grid; grid-template-columns: 268px minmax(0, 1fr); gap: 14px; align-items: start; margin-bottom: 14px; }
@media (max-width: 880px) { .deep-cols { grid-template-columns: minmax(0, 1fr); } .deep-cols > * { min-width: 0; } }
.deep-head { font: 13px var(--mono); letter-spacing: 0.05em; color: var(--ink); background: var(--green); padding: 6px 10px; border-radius: 4px; margin: 6px 0 12px; display: flex; gap: 6px 18px; flex-wrap: wrap; }
.deep-head b { color: var(--amber); font-weight: 500; }
.deep-svg { width: 100%; height: auto; display: block; background: #0c1a16; border: 1px solid var(--line); border-radius: 5px; margin-bottom: 12px; }
.deep-svg text { font: 10px var(--mono); fill: var(--dim); }
.deep-svg .t-h { font: 12px var(--mono); fill: var(--ink); letter-spacing: 0.08em; }
.deep-svg .t-ink { fill: var(--ink); }
.deep-svg .t-amber { fill: var(--amber); }
.deep-svg .t-red { fill: var(--red); }
.deep-svg .band { fill: var(--bg2); stroke: var(--line); }
.deep-svg .band-shut { fill: #0f1f1a; stroke: var(--line); stroke-dasharray: 4 3; }
.deep-svg .lvl { fill: transparent; }
.deep-svg .lvl-stop { cursor: pointer; }
.deep-svg .lvl-stop:hover { fill: rgba(240, 182, 58, 0.12); }
.deep-svg .lvl-pick { fill: rgba(240, 182, 58, 0.2); stroke: var(--amber); }
.deep-svg .lvl-you { fill: rgba(240, 182, 58, 0.28); stroke: var(--amber); }
.deep-svg .shaft { fill: var(--ink); }
.deep-svg .lit { fill: var(--amber); stroke: var(--ink); }
.deep-svg .unlit { fill: #0c1a16; stroke: var(--dim); }
.deep-svg .plate { fill: var(--paper); stroke: var(--paper-ink); }
.deep-svg .plate-t { fill: var(--paper-ink); font: 600 10px var(--mono); }
.deep-svg .road { stroke: var(--ink); stroke-width: 3; }
.deep-svg .road-dim { stroke: var(--dim); stroke-width: 2; stroke-dasharray: 5 4; }
.deep-svg .road-wet { stroke: #6fb6d9; stroke-width: 3; }
.deep-svg .road-shut { stroke: #6fb6d9; stroke-width: 2; stroke-dasharray: 2 5; }
.deep-svg .fog { fill: #1b302a; }
.deep-svg .node rect { stroke-width: 1.5; }
.deep-svg .n-chart rect { fill: var(--paper); stroke: var(--ink); }
.deep-svg .n-chart { color: var(--paper-ink); }
.deep-svg .n-lit rect { fill: var(--bg3); stroke: var(--ink); }
.deep-svg .n-lit { color: var(--ink); }
.deep-svg .n-front rect { fill: #10221d; stroke: var(--dim); stroke-dasharray: 4 3; }
.deep-svg .n-front { color: var(--dim); }
.deep-svg .n-here rect { fill: var(--amber); stroke: var(--ink); stroke-width: 2.5; }
.deep-svg .n-here { color: #201a05; }
.deep-svg .n-go { cursor: pointer; }
.deep-svg .n-go rect { stroke: var(--amber); stroke-width: 2.5; }
.deep-svg .n-go:hover rect { filter: brightness(1.25); }
.deep-svg .n-done rect { fill: #9aa69a; }
.deep-svg .n-lit.n-done rect, .deep-svg .n-front.n-done rect { fill: #2a3a34; }
.deep-svg .ico { stroke: currentColor; fill: none; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.deep-svg .ico-fill { fill: currentColor; stroke: none; }
.deep-svg .ico-t { fill: currentColor; font: 700 11px var(--mono); }
.deep-svg .n-name { fill: var(--ink); font: 10px var(--mono); paint-order: stroke; stroke: #0c1a16; stroke-width: 4px; }
.deep-svg .n-tell { fill: var(--dim); font: italic 9.5px var(--mono); paint-order: stroke; stroke: #0c1a16; stroke-width: 4px; }
.deep-status { margin-bottom: 14px; }
.deep-status .screen { margin-bottom: 6px; }
.deep-svg .you-t { fill: #201a05; font: 700 9px var(--mono); }
.deep-acts td:first-child { white-space: nowrap; }
.deep-slate { font: 12.5px/1.5 var(--mono); color: var(--paper-ink); background: var(--paper); padding: 10px 12px; border-radius: 3px; }
.deep-slate div:last-child { font-weight: 600; }
.deep-face { background: #0c1a16; border: 1px solid var(--line); border-radius: 6px; padding: 12px; min-height: 240px; }
.deep-force { font: 12.5px/1.5 var(--mono); color: var(--ink); margin: 6px 0 12px; }
.deep-head + .deep-force { margin-top: -6px; }
.deep-force .cause { color: var(--dim); }
#place.deep-top { padding-bottom: 0; }
body:has(#place.deep-top) #foot { display: none; }
.dp-grid { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px; min-height: 0; }
.dp-grid .dp-col { min-height: 0; overflow-y: auto; padding-right: 4px; }
.dp-grid .dp-col > * { margin-bottom: 12px; }
@media (max-width: 880px) { .dp-grid { grid-template-columns: minmax(0, 1fr); height: auto !important; } .dp-grid .dp-col { overflow: visible; } body:has(#place.deep-top) #foot { display: block; } }
.deep-legend { display: flex; gap: 4px 14px; flex-wrap: wrap; font: 11px var(--mono); color: var(--dim); margin: -6px 0 12px; }
/* A phone: the cab's sheet wraps instead of scrolling sideways, the ways and acts tables fit, the face has the width. */
@media (max-width: 700px) {
  .deep-status .screen pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  .deep-acts td:first-child { white-space: normal; }
  .deep-acts td .btn { white-space: normal; text-align: left; }
  .deep-face { padding: 4px; }
}
`;
function injectStyle(): void {
  if (document.getElementById("deep-style")) return;
  const st = document.createElement("style"); st.id = "deep-style"; st.textContent = CSS; document.head.append(st);
}
const cap = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);
/** The pin (R1b): one want at a time; goals keeps it and gives it a row on every day sheet. Pressed again, it comes down. */
function pinButton(ctx: Ctx, id: string, what: string): HTMLElement {
  const on = ctx.pinOf("you") === id;
  return button(on ? "Pinned" : "Pin", () => { ctx.emit(EV.pin, { who: "you", id: on ? "" : id }); toast(on ? `${what}: taken down.` : `${what}: pinned. Your day sheet carries a row for it.`, "good"); ctx.redraw(); },
    { tone: on ? "go" : "plain", title: on ? "Your pin. Press to take it down." : "Pin this as the one thing you are working toward. One pin at a time." });
}
const fail = (ctx: Ctx, why: string | null) => { if (why) toast(why, "bad"); ctx.redraw(); };
/** Faces begun on this page, by descent, chamber and seed: these resume when drawn again; any other begun face is settled. */
const begunHere = new Set<string>();
const faceKey = (ctx: Ctx): string => { const d = R.slice(ctx).descent; return d?.pending ? `${d.id}:${d.pending.chamber}:${d.pending.seed}` : ""; };

export function mount(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  injectStyle();
  el.classList.remove("deep-top");
  if (sub !== lastSub) {
    lastSub = sub;
    // A demo descent is free, so it is set up only on an unsaved ?fresh visit (screenshots), never in a saved game.
    // mate-demo and face-mate-demo: the same, with a neighbour riding with the person.
    const demoSub = sub === "demo" || sub === "face-demo" || sub === "mate-demo" || sub === "face-mate-demo";
    if (demoSub && /[?&]fresh/.test(location.search)) {
      const face = sub === "face-demo" || sub === "face-mate-demo";
      R.demo(ctx, face ? "face" : "demo", sub.includes("mate"));
      const pd = R.slice(ctx).descent?.pending; if (pd && face) pd.sent = true;
    }
    if (sub === "locker") tab = "locker";
    // The first-person view's set pieces (crawl/demo.ts): on an unsaved ?fresh visit only, as the demos above.
    const cd = crawlDemoOf(sub);
    if (cd && /[?&]fresh/.test(location.search)) { crawlDemo(ctx, cd.level, cd.kind, cd.steps); setPlanMode(false); resetCrawlView(); }
  }
  // A begun face that was begun on this page (the resident went to another screen and came back) carries on where the
  // orders stopped. One begun before the page was loaded is settled from the saved orders: the machine fights the rest
  // alone, so a reload never offers the same face again from the bell.
  const pd = R.slice(ctx).descent?.pending;
  const left = pd?.orders && !begunHere.has(faceKey(ctx)) ? R.settleLeft(ctx) : null;
  if (left) {
    ctx.save();
    const st0 = R.slice(ctx);
    const lead = left === "stood" ? "The face was over before you came back to it, and its result stands" : "You were away with a face begun, and the machine fought it out alone";
    toast(st0.descent ? `${lead}: see the slate.` : st0.last?.how === "wrecked" ? `${lead}. It was wrecked.` : `${lead}. The cage brings you up.`, st0.descent ? "note" : "bad");
  }
  const st = R.slice(ctx);
  el.append(h("h2", "The Deep"));
  const d = st.descent;
  let crawlDone: (() => void) | null = null;
  let planKey: ((e: KeyboardEvent) => void) | null = null;
  if (d) {
    // `sent` is saved with the descent: a page loaded again before the bell comes back to the floor.
    if (d.pending && (d.pending.sent || d.pending.ambush)) drawFace(el, ctx);
    // The descent is walked in the first person (crawl/); the whole plan is the Plan toggle, and what shows without WebGL.
    else if (!planWanted()) crawlDone = drawCrawl(el, ctx, { plan: (onMove) => planSvg(ctx, onMove) });
    if (!el.querySelector(".dc") && !(d.pending && (d.pending.sent || d.pending.ambush))) {
      drawDescent(el, ctx);
      if (glAvailable()) {
        planKey = (e: KeyboardEvent) => {
          if ((e.key === "v" || e.key === "V") && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector(".modal-wrap") && !(e.target as HTMLElement | null)?.closest?.("input, textarea, select")) { e.preventDefault(); setPlanMode(false); ctx.redraw(); }
        };
        window.addEventListener("keydown", planKey);
      }
    }
  } else {
    if (tab === "locker") drawLocker(el, ctx); else drawTop(el, ctx);
  }
  deepAmbience(ctx);
  if (!crawlDone) publishMode(ctx, !d ? "top" : d.pending && (d.pending.sent || d.pending.ambush) ? "face" : "plan");
  const mine = ++deepMounts;
  return () => {
    faceToken++;
    el.classList.remove("deep-top");
    crawlDone?.();
    if (planKey) window.removeEventListener("keydown", planKey);
    // Leaving the Deep for another place (the shell sets the address before it draws the next place): the bed stops
    // here, before that place starts its own. A redraw of the Deep keeps it.
    if (deepMounts === mine && !/^#?deep(\/|$)/.test(location.hash)) leaveDeep();
  };
}
let deepMounts = 0;

// ---------------------------------------------------------------------------------------------------------------------
// The section: twelve levels in four horizons, the shaft down one side

function sectionSvg(ctx: Ctx, onPick?: (level: number) => void): SVGElement {
  const st = R.slice(ctx); const d = st.descent; const stops = R.cageStops(ctx); const town = Math.max(1, ctx.lampsLit().length);
  const ROW = 27, HEAD = 20, GAP = 8, W = 268;
  const svg = s("svg", { class: "deep-svg", viewBox: `0 0 ${W} ${34 + 4 * (HEAD + 3 * ROW + GAP) + 18}`, role: "img", "aria-label": "Section through the twelve levels of the Deep" });
  svg.append(s("text", { class: "t-h", x: 10, y: 18 }, "SECTION, No. 2 SHAFT"));
  svg.append(s("rect", { class: "shaft", x: 17, y: 26, width: 6, height: 4 * (HEAD + 3 * ROW + GAP) }));
  HORIZONS.forEach((H, hi) => {
    const y0 = 28 + hi * (HEAD + 3 * ROW + GAP); const open = H.opensWeek <= ctx.week();
    svg.append(s("rect", { class: open ? "band" : "band-shut", x: 32, y: y0, width: W - 40, height: HEAD + 3 * ROW, rx: 3 }));
    svg.append(s("text", { class: "t-ink", x: 38, y: y0 + 14 }, H.name.toUpperCase()));
    if (!open) svg.append(s("text", { x: W - 14, y: y0 + 14, "text-anchor": "end" }, `sealed to Week ${H.opensWeek}`));
    H.levels.forEach((level, li) => {
      const y = y0 + HEAD + li * ROW; const cy = y + ROW / 2;
      const you = d?.level === level; const stop = !d && stops.includes(level); const pick = !d && picked === level;
      svg.append(s("rect", { class: `lvl${you ? " lvl-you" : pick ? " lvl-pick" : ""}${stop && onPick ? " lvl-stop" : ""}`, x: 33, y: y + 1, width: W - 42, height: ROW - 2, rx: 2, onclick: stop && onPick ? () => onPick(level) : undefined },
        s("title", {}, stop ? `The cage stops at Level ${level}` : `Level ${level}`)));
      svg.append(s("circle", { class: st.insets.includes(level) ? "lit" : "unlit", cx: 20, cy, r: 7 }));
      svg.append(s("text", { class: "t-ink", x: 40, y: cy + 4 }, String(level).padStart(2, " ")));
      svg.append(s("rect", { class: "plate", x: 58, y: cy - 8, width: 15, height: 16, rx: 2 }), s("text", { class: "plate-t", x: 65.5, y: cy + 4, "text-anchor": "middle" }, R.classOf(ctx, level)));
      const marks: string[] = [];
      const thrown = (ctx.state.counts[DEED.inset(level)] ?? []).length;
      if (thrown) marks.push(`${thrown}/${town}`);
      const stray = ctx.state.strays.find((x) => x.level === level);
      const hand = OLD_HANDS.find((x) => x.level === level && R.hatchOpen(ctx, x.id));
      const o = officialOn(level), b = bossOn(level);
      const tail = stray ? stray.name : hand ? hand.name : b && o ? `${o.title}, ${b.title}` : b ? b.title : "";
      // A neighbour riding with the person: their lamp beside the person's, with you.
      const mate = d?.mate && you ? (d.mate.name.split(" ")[0] ?? d.mate.name) : "";
      if (you) svg.append(s("text", { class: "t-amber", x: 80, y: cy + 4 }, mate ? `YOU + ${mate.length > 8 ? `${mate.slice(0, 7)}.` : mate}, with you` : "YOU"));
      svg.append(s("text", { x: (you ? (mate ? 200 : 104) : 80), y: cy + 4 }, mate ? "" : marks.join("  ")));
      // The neighbour's name takes the row's room: who holds the level is on the head line below the section.
      if (tail && !mate) svg.append(s("text", { class: stray ? "t-red" : hand ? "t-amber" : "", x: W - 14, y: cy + 4, "text-anchor": "end" }, tail.length > 20 ? `${tail.slice(0, 19)}.` : tail));
    });
  });
  const yb = 28 + 4 * (HEAD + 3 * ROW + GAP) + 6;
  svg.append(s("text", { x: 10, y: yb }, `lit: your insets.  n/${town}: thrown in town`));
  svg.append(s("text", { x: 10, y: yb + 13 }, "plate: class posted. Below 12: no plan."));
  return svg;
}

// ---------------------------------------------------------------------------------------------------------------------
// The plan of a level

const LEGEND: [string, string][] = [["foot", "shaft foot"], ["inset", "inset switch"], ["face", "face, with its class plate"], ["cache", "cache"], ["refuge", "refuge"], ["hatch", "hatch"], ["office", "official"], ["main", "main"], ["shaft", "shaft down"]];
function legend(): HTMLElement {
  return h("div.deep-legend", LEGEND.map(([k, label]) => {
    const svg = s("svg", { class: "deep-svg", viewBox: "-17 -17 34 34", style: "width:22px;height:22px;display:inline-block;margin:0 4px 0 0;vertical-align:middle;border:none;background:none;color:var(--ink)" }, icon(k, 0, 0, { letter: k === "face" ? "C" : k === "refuge" ? "A" : undefined }));
    const span = h("span"); span.append(svg as unknown as Node, label); return span;
  }));
}

function planSvg(ctx: Ctx, onMove: (to: number) => void): SVGElement {
  const st = R.slice(ctx); const d = st.descent!; const plan = R.planOf(ctx, d.level); const v = d.visit; const sg = R.sight(ctx);
  const CW = 108, CH = 88, X0 = 8, Y0 = 26, NW = 80, NH = 38;
  const W = X0 * 2 + plan.cols * CW, Ht = Y0 + plan.rows * CH + 4;
  const svg = s("svg", { class: "deep-svg", viewBox: `0 0 ${W} ${Ht}`, role: "img", "aria-label": `Plan of Level ${d.level}` });
  svg.append(s("text", { class: "t-h", x: 10, y: 17 }, `LEVEL ${d.level}  |  PLAN`));
  svg.append(s("text", { x: W - 10, y: 17, "text-anchor": "end" }, `${sg.charted.size}/${plan.chambers.length} charted  |  lamp shows ${sg.reach} ${sg.reach === 1 ? "chamber" : "chambers"} ahead`));
  const cx = (c: R.Chamber) => X0 + c.x * CW + CW / 2, cy = (c: R.Chamber) => Y0 + c.y * CH + 28;
  const shown = (id: number) => sg.charted.has(id) || sg.frontier.has(id);
  const taken = new Set(plan.chambers.filter((c) => shown(c.id)).map((c) => `${c.x},${c.y}`));
  for (let x = 0; x < plan.cols; x++) for (let y = 0; y < plan.rows; y++) if (!taken.has(`${x},${y}`)) svg.append(s("circle", { class: "fog", cx: X0 + x * CW + CW / 2, cy: Y0 + y * CH + 28, r: 3 }));
  // Roadways.
  for (const a of plan.chambers) for (const bId of a.ways) {
    if (a.id >= bId) continue;
    const b = plan.chambers[bId]!;
    // A road is drawn where one end is charted, or where the lamp lights both ends (the lamp follows the road).
    if (!shown(a.id) || !shown(b.id) || !(sg.charted.has(a.id) || sg.charted.has(b.id) || (sg.lit.has(a.id) && sg.lit.has(b.id)))) continue;
    const key = R.edgeKey(a.id, b.id);
    const wet = plan.wet.includes(key) || plan.flood.includes(key); const shut = R.wetShut(ctx, plan, a.id, b.id); const fallen = R.fallShut(ctx, a.id, b.id);
    const low = plan.wet.includes(key);
    const cls = shut || fallen ? "road-shut" : low ? "road-wet" : sg.charted.has(a.id) && sg.charted.has(b.id) ? "road" : "road-dim";
    svg.append(s("line", { class: cls, x1: cx(a), y1: cy(a), x2: cx(b), y2: cy(b), style: fallen ? "stroke:var(--red)" : undefined }));
    const label = fallen ? "roof down" : shut ? "under water" : low ? (R.sluiceWorked(ctx, plan.level) ? "drained" : "low tide") : "";
    if ((wet || fallen) && label) svg.append(s("text", { x: (cx(a) + cx(b)) / 2 + 7, y: (cy(a) + cy(b)) / 2 + (a.x === b.x ? 14 : -6), "text-anchor": a.x === b.x ? "start" : "middle", style: fallen ? "fill:var(--red)" : "fill:#6fb6d9" }, label));
  }
  const Hn = horizonOf(d.level).n;
  const here = plan.chambers[v.at]!;
  for (const c of plan.chambers) {
    if (!shown(c.id)) continue;
    const isHere = c.id === v.at; const chart = sg.charted.has(c.id); const lit = sg.lit.has(c.id);
    const adj = here.ways.includes(c.id) && !d.pending; const why = adj ? R.canMove(ctx, c.id) : "x";
    const f = v.faces[c.id]; const seenNow = v.seen.includes(c.id);
    const knowKind = chart || lit;
    const knowPlate = !!f && (lit || seenNow || d.pending?.chamber === c.id || f.done > 0 || !!d.issue.flags.plates || c.kind === "boss" || c.kind === "office");
    const week = ctx.week();
    const spent = (f && f.done > 0) || (c.kind === "cache" && st.cachesTaken[R.cacheKey(d.level, c.id)] === week);
    const g = s("g", { class: `node ${isHere ? "n-here" : chart ? "n-chart" : lit ? "n-lit" : "n-front"}${!why ? " n-go" : ""}${spent && !isHere ? " n-done" : ""}`, onclick: !why ? () => onMove(c.id) : undefined });
    g.append(s("title", {}, knowKind ? c.name : `Not charted: ${R.tellsFor(ctx, c.id)}`));
    g.append(s("rect", { x: cx(c) - NW / 2, y: cy(c) - NH / 2, width: NW, height: NH, rx: 4 }));
    const letter = f ? (knowPlate ? (f.units.length > 1 ? `${f.units[0]!.grade}${f.units[1]!.grade}` : f.units[0]!.grade) : "?") : c.letter;
    const kind = !knowKind ? "unknown" : f && f.role === "ambush" ? "face" : c.kind === "office" && f && f.done === 0 ? "office" : c.kind;
    g.append(icon(kind, cx(c) + (isHere ? 14 : 0), cy(c), { letter, on: c.kind === "inset" && st.insets.includes(d.level) }));
    if (isHere) g.append(s("text", { class: "you-t", x: cx(c) - 20, y: cy(c) + 3, "text-anchor": "middle" }, "CAB"));
    if (v.worst === c.id && f && f.done === 0) g.append(s("circle", { cx: cx(c) + NW / 2 - 6, cy: cy(c) - NH / 2 + 6, r: 4, style: "fill:var(--red)" }, s("title", {}, "The canary marks this face as the worst on the level")));
    // Hot plate as the damper wheel stands, and in a fainter hand the plates that would be hot were it turned.
    if (knowKind && R.hotNow(v, c)) g.append(s("text", { class: "t-red", x: cx(c) - NW / 2 + 4, y: cy(c) - NH / 2 + 10, style: "font-weight:700" }, "HOT"));
    else if (knowKind && (c.hot || c.hot2)) g.append(s("text", { x: cx(c) - NW / 2 + 4, y: cy(c) - NH / 2 + 10, style: isHere || chart ? "fill:#7a6a55" : undefined }, "hot if turned"));
    const ty = cy(c) + NH / 2 + 12;
    if (knowKind) {
      const named = f && f.done === 0 && (f.role === "stray" || f.role === "woken" || f.role === "official" || f.role === "boss") && knowPlate ? f.name : c.name;
      g.append(s("text", { class: "n-name", x: cx(c), y: ty, "text-anchor": "middle" }, named.length > 18 ? `${named.slice(0, 17)}.` : named));
      const plant = (c.kind === "foot" || c.kind === "inset") && (Hn === 2 ? (v.sluice ? "sluice: worked" : "sluice wheel") : Hn === 3 ? (v.damper ? "damper: turned" : "damper wheel") : "");
      if (plant) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, plant));
      else if (f && f.done === 1) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, "beaten"));
      else if (f && f.done === 2) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, v.props === c.id ? "under the fall" : "quiet"));
      else if (c.kind === "cache" && !spent && R.isNamed(ctx, d.level, c) && !(v.locked.includes(c.id) && seenNow)) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, "named cache"));
      else if (c.kind === "cache" && spent) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, "emptied this week"));
      else if (c.kind === "cache" && v.locked.includes(c.id) && seenNow) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, "locked"));
      else if (f && f.done === 0 && knowPlate) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, f.units.map((u) => u.kind).join(" and ")));
    } else {
      const parts = R.tellsFor(ctx, c.id).split(", ");
      const l1 = parts.slice(0, parts.length > 2 ? 2 : 1).join(", "), l2 = parts.slice(parts.length > 2 ? 2 : 1).join(", ");
      g.append(s("text", { class: "n-tell", x: cx(c), y: ty, "text-anchor": "middle" }, l1));
      if (l2) g.append(s("text", { class: "n-tell", x: cx(c), y: ty + 11, "text-anchor": "middle" }, l2));
    }
    svg.append(g);
  }
  return svg;
}

// ---------------------------------------------------------------------------------------------------------------------
// A descent

/** Who holds a level, in a few words, for the head line. Empty when nobody of name is posted or all are beaten. */
function holdsLine(ctx: Ctx, level: number): string {
  const st = R.slice(ctx); const o = officialOn(level); const b = bossOn(level); const out: string[] = [];
  if (o && !st.beaten.officials.includes(level)) out.push(`${o.name} keeps ${o.post}`);
  if (b && !R.houseOpen(ctx, b.horizon)) out.push(`${b.name} holds ${mainOn(level)?.house ?? "the house"}`);
  return out.join("; ");
}
/** The notice of who holds a level, read at the pit top before the ride: who, where, and what beating them does for the town. */
function holdsNotice(ctx: Ctx, level: number): [string, string][] {
  const st = R.slice(ctx); const o = officialOn(level); const b = bossOn(level); const m = mainOn(level); const rows: [string, string][] = [];
  // A count's tenth and half are of the lamps lit, as the core takes them.
  const town = Math.max(1, ctx.lampsLit().length); const tenth = Math.max(2, Math.ceil(town / 10)); const half = Math.ceil(town / 2);
  const tally = (n: number) => (n ? `${n} ${n === 1 ? "resident has" : "residents have"} beaten him, with ${town} ${town === 1 ? "lamp" : "lamps"} lit in the town.` : "Nobody in the town has beaten him yet.");
  if (o) {
    const n = (ctx.state.counts[DEED.official(level)] ?? []).length; const relief = R.reliefOn(ctx, level);
    rows.push(["Pit official", st.beaten.officials.includes(level)
      ? `${o.name} has been beaten by you this era, and it is in the Register. ${cap(o.post)} stands empty for you until the Audit. ${tally(n)}`
      : `${relief ? `A relief, ${R.reliefKind(o.kind)}, keeps ${o.post} in place of ${o.name}` : `${o.name}, Class ${R.classOf(ctx, level, 2)} ${o.kind}, keeps ${o.post}`}, two classes over the level. ${o.line} Beaten, he pays ${R.facePays(ctx, { units: [], role: "official", name: o.name, done: 0, open: false, attempts: 0 }, level).replace(/^About/, "about")} Your name goes in the Register and his lamp to the Museum. For the town: the first to beat him stands every Company gang on the lines a class lower for three shifts; at ${tenth} residents his office in the Offices stands open to every visitor; at ${half} he is recalled and a relief takes the level. ${tally(n)}`]);
  }
  if (b && m) {
    const n = (ctx.state.counts[DEED.boss(b.horizon)] ?? []).length; const lever = m.name.replace(/^The/, "the");
    rows.push(["Holds the main", R.noBossIn(ctx, b.horizon)
      ? `The post is abandoned: ${b.name} is gone for the era and ${m.house} stands open. ${cap(lever)} may be thrown by hand, once a week.`
      : st.beaten.bosses.includes(b.horizon)
        ? `${b.name} has been beaten by you this era, and it is in the Register. He lets you through to ${m.house}: ${lever} may be thrown by hand, once a week. ${tally(n)}`
        : `${b.name}, Class ${R.classOf(ctx, level, 3)} ${b.kind}, three classes over the level, holds ${m.house} from ${b.post}. ${b.line} Beaten, he pays ${R.facePays(ctx, { units: [], role: "boss", name: b.name, done: 0, open: false, attempts: 0 }, level).replace(/^About/, "about")} Your name goes in the Register and on the house, and the lever is yours to throw by hand once a week. For the town: the first to beat him frees ${lever} to the town's vote and quiets ${HORIZONS[b.horizon - 1]!.name.replace(/^The /, "the ")} for three shifts; at ${tenth} residents the town's says on that main count double against the Company's setting; at ${half} the post is abandoned for the era. ${tally(n)}${R.houseOpen(ctx, b.horizon) ? ` ${cap(m.house)} already stands open to the town.` : ""}`]);
  }
  return rows;
}
function headLine(ctx: Ctx): HTMLElement {
  const d = R.slice(ctx).descent!; const H = horizonOf(d.level); const bits: (string | HTMLElement)[] = [];
  bits.push(h("span", h("b", `LEVEL ${d.level}`)), h("span", H.name.toUpperCase()), h("span", `inhabitants posted Class ${R.classOf(ctx, d.level)}`));
  // The horizon's rule in a line, and how it stands at this moment.
  const take = Math.round(R.hotTake(ctx) * 100);
  if (H.n === 2) bits.push(h("span", `${H.short}: ${R.tideLow(ctx, d.level) ? (ctx.mod("deep.lowTide", 0) >= 1 ? "low tide all week (pumps on the levels), low galleries open" : "low tide this shift, low galleries open") : d.visit.sluice ? "tide in, sluice worked: low galleries drained, refuge roads under water" : "tide in, low galleries under water until the sluice is worked"}`));
  if (H.n === 3) bits.push(h("span", `${H.short}: hot plate takes ${take}% a crossing, ${take * 2}% hot on hot${R.hotPlateHalf(ctx) ? " (dampers off the lines)" : ""}; damper wheel ${d.visit.damper ? "turned" : "as found"}`));
  if (H.n === 4) bits.push(h("span", `${H.short}: ${R.planKept(ctx) ? "the survey office is keeping your chart this week" : "the chart is this descent's only"}; props ${d.visit.props !== undefined ? "knocked out" : "standing"}`));
  if (H.n > 1) bits.push(h("span", `salvage pays ${R.depthPay(d.level)} times the Old Stores' rate`));
  const holds = holdsLine(ctx, d.level);
  if (holds) bits.push(h("span", holds));
  if (d.mate) bits.push(h("span", `with you: ${d.mate.name} and ${d.mate.machine?.name ?? "their machine"}, a second lamp in the cab`));
  if (R.straysWalk(ctx)) bits.push(h("span", "shutters open: every stray walks"));
  if (R.lampBonus(ctx)) bits.push(h("span", `lamps one spot farther (${ctx.state.mods.find((m) => m.key === "lamp.bonus")?.cause ?? "the town"})`));
  // What the town has put in force on this level, each with whoever caused it.
  return h("div", h("div.deep-head", bits), inForceLines(ctx, d.level));
}
function inForceLines(ctx: Ctx, level?: number): HTMLElement | null {
  const rows = R.inForce(ctx, level);
  return rows.length ? h("div.deep-force", rows.map((r) => h("div", tag("in force", "note"), ` ${r.text} `, h("span.cause", `(${r.cause})`)))) : null;
}
function statusBlock(ctx: Ctx): HTMLElement {
  const d = R.slice(ctx).descent!; const bot = R.machineOf(ctx);
  const fit = R.fitForFace(d);
  const jobs = OLD_HANDS.filter((x) => d.job[x.id]).map((x) => x.load ?? (x.kind === "read" ? `the reading of ${x.store}` : "the board lit"));
  return h("div.deep-status",
    screen([
      `CAB       cells ${d.cells}/${d.cellsMax}  |  ${d.issue.lampName}  |  weld gun ${d.tools.weld}  |  fusees ${d.tools.fusee}  |  spent ${d.charge} charge`,
      `MACHINE   ${bot.name}  |  condition ${R.pct(d.condition)}${fit ? "" : "  NOT FIT FOR A FACE"}  |  faces won ${d.facesWon}`,
      ...(d.mate ? [`WITH YOU  ${d.mate.name}, ${d.mate.machine?.name ?? "machine"}  |  condition ${R.pct(d.mate.condition ?? 1)}${R.mateFights(d) ? "" : "  RIDES IN THE CAB"}  |  faces won ${d.mate.faces ?? 0}  |  took ${d.mate.took ?? 0} cr`] : []),
      `CARRIED   ${R.carryText(d.carried)}${R.carryEmpty(d.carried) ? "" : "     (lost if the machine is wrecked)"}`,
      `BANKED    ${R.carryText(d.banked)}${R.carryEmpty(d.banked) ? "" : "     (safe)"}`,
      ...(jobs.length ? [`ABOARD    ${jobs.join(", ")}`] : []),
      // A practical being earned below (the ticket office's flag): how near it is, where the descent's tallies are.
      ...(typeof ctx.state.flags["progress.practical.live"] === "string" && ctx.state.flags["progress.practical.live"] ? [`PRACTICAL ${ctx.state.flags["progress.practical.live"]}`] : []),
    ]),
    bar(Math.round(d.condition * 100), 100, `${bot.name} ${R.pct(d.condition)}`));
}
function dirWord(a: R.Chamber, b: R.Chamber): string { return b.x > a.x ? "East" : b.x < a.x ? "West" : b.y < a.y ? "North" : "South"; }

function drawDescent(el: HTMLElement, ctx: Ctx): void {
  const st = R.slice(ctx); const d = st.descent!; const plan = R.planOf(ctx, d.level); const here = plan.chambers[d.visit.at]!; const sg = R.sight(ctx);
  const doMove = (to: number) => {
    const r = R.move(ctx, to);
    if (!r.ok) toast(r.why, "bad");
    else if (r.what === "ambush") toast("Ambush.", "bad");
    ctx.redraw();
  };
  const right = h("div");
  right.append(planSvg(ctx, doMove) as unknown as Node, legend(), statusBlock(ctx));

  const pend = R.pendingFace(ctx);
  if (pend) {
    const { face, chamber, named } = pend;
    const who = officialOn(d.level), boss = bossOn(d.level);
    const lineText = face.role === "official" ? who?.line : face.role === "boss" ? boss?.line : face.role === "stray" ? "A stray with a history. Met and left, it is woken and walks up to your branch's lines." : face.role === "woken" ? "Woken, with a bounty on it." : face.role === "units" && face.units[0]?.name === R.GANGER.name ? R.GANGER.line : "";
    const fit = R.fitForFace(d); const H4 = horizonOf(d.level).n === 4;
    const btns: HTMLElement[] = [
      button("Send the machine in", () => { if (d.pending) d.pending.sent = true; ctx.redraw(); }, { tone: "go", disabled: !fit, title: fit ? undefined : "The machine is not fit for a face. Mend it or signal the winder." }),
    ];
    if (face.open) btns.push(button("Walk through to the house", () => fail(ctx, R.slipPast(ctx, "open"))));
    if (!named) btns.push(button(`Throw a fusee and slip past (${d.tools.fusee})`, () => fail(ctx, R.slipPast(ctx, "fusee")), { disabled: d.tools.fusee < 1, title: "Past unfought and unpaid. Quiet for the rest of the descent." }));
    if (!named && d.issue.flags.shot && !d.used.shot) btns.push(button("Fire the battery", () => fail(ctx, R.slipPast(ctx, "shot")), { title: "Roof down on the face: half salvage, no fight." }));
    if (H4 && !named) { const why = R.propsWhy(ctx); btns.push(button("Knock out the props", () => fail(ctx, R.slipPast(ctx, "props")), { disabled: !!why, title: why ?? "Past unfought and unpaid. The road behind the cab is shut for the rest of the descent. Once a level." })); }
    if (face.role !== "boss" && d.issue.flags.noentry && !d.used.noentry) btns.push(button("Post NO ENTRY", () => fail(ctx, R.slipPast(ctx, "noentry"))));
    btns.push(button("Stand off", () => fail(ctx, R.standOff(ctx)), { title: "Stay where you are. The cell is spent." }));
    right.append(panel(`The face  |  ${chamber.name}`,
      facts([
        ["On the lintel", R.unitsText(face)],
        ...(lineText ? [["Posted", lineText] as [string, string]] : []),
        ["Pays", R.facePays(ctx, face, d.level)],
        ["If it is lost", R.carryEmpty(d.carried) ? "The machine is winched home and the cage brings you up. You carry nothing to lose." : `The machine is winched home, the cage brings you up, and you lose what you carry: ${R.carryText(d.carried)}.`],
        ["Your machine", `${R.machineName(ctx)}, condition ${R.pct(d.condition)}${fit ? "" : ". Not fit for a face."}`],
        ...(d.mate ? [["With you", R.mateFights(d)
          ? `${d.mate.name}'s ${d.mate.machine?.name ?? "machine"}, condition ${R.pct(d.mate.condition ?? 1)}. It goes in beside yours, on its own card, and goes for the unit your lamp is on. If the face is won, ${d.mate.name} is paid its own salvage and yours is what it would be alone.`
          : `${d.mate.name}'s ${d.mate.machine?.name ?? "machine"} is at ${R.pct(d.mate.condition ?? 1)}: not fit for a face. Yours goes in alone.`] as [string, string]] : []),
      ]),
      row(...btns),
      named ? note("You may withdraw from a named machine once the fight has begun. The machine keeps its wear.") : null,
      H4 && !named && !R.propsWhy(ctx) ? note("The Old Workings stand on props. Knocked out here, the roof comes down on this face: the cab goes past unfought and unpaid, and the road it came by is shut for the rest of the descent. Once a level.") : null,
      R.firstFace(ctx) ? note(`Your first face. ${R.machineName(ctx)} fights by itself; you sit in a refuge at the edge of the floor and may give it one order every five seconds. The card headed Your first face says which to try.`) : null));
  } else {
    const ways = here.ways.map((w) => plan.chambers[w]!).sort((a, b) => a.x - b.x || a.y - b.y);
    const wayRows = ways.map((c) => {
      const why = R.canMove(ctx, c.id); const known = sg.charted.has(c.id) || sg.lit.has(c.id); const f = d.visit.faces[c.id];
      const what = known ? `${c.name}${f && f.done === 0 ? `: ${sg.lit.has(c.id) || d.visit.seen.includes(c.id) || c.kind !== "face" ? R.unitsText(f) : "a face"}` : f && f.done ? " (quiet)" : ""}` : `not charted: ${R.tellsFor(ctx, c.id)}`;
      return [button(dirWord(here, c), () => doMove(c.id), { disabled: !!why, title: why ?? "One cell", tone: d.visit.seen.includes(c.id) ? "plain" : "go" }), what];
    });
    const acts = R.actions(ctx).map((a) => [
      button(a.label, () => { const before = st.descent; const why = R.act(ctx, a.id); if (why) toast(why, "bad"); else if (before && !st.descent) toast("The cage brings you up.", "good"); ctx.redraw(); }, { tone: a.tone, disabled: !!a.off, title: a.off }),
      a.off ? h("span.note", a.off) : a.pays ?? "",
    ]);
    right.append(panel(`${cap(here.name)}  |  the fork`,
      d.cells <= 0 ? para(tag("cells flat", "bad"), " The cab will not move again. Signal the winder.") : null,
      table(["Go on", "What the lamp shows"], wayRows, { class: "deep-acts" }),
      table(["Here", "What it pays"], acts, { class: "deep-acts" }),
      // Until the first inset of the era is thrown, say how to read the lamp and what moving costs.
      st.insets.length ? null : note(`Each chamber entered spends one of the cab's cells (${d.cells} left) and no charge. The lamp gives a sign for a chamber it cannot see into: cable hum is the inset switch, a chalk arrow a refuge, score marks a face, dust a cache, a draught the shaft.`)));
  }
  const back = glAvailable() ? row(button("First-person view", () => { setPlanMode(false); ctx.redraw(); }, { tone: "go", title: "Back to the view from the cab (V)" }), h("span.note", "The whole plan of the level. Press V for the view from the cab.")) : null;
  el.append(back ?? "", headLine(ctx), h("div.deep-cols", h("div", sectionSvg(ctx) as unknown as Node, panel("The slate", h("div.deep-slate", d.log.map((l) => h("div", l))))), right));
}

function drawFace(el: HTMLElement, ctx: Ctx): void {
  const d = R.slice(ctx).descent!; const cfg = R.faceConfig(ctx);
  // A pending face with nothing standing at it cannot be fought or stood off from: clear it so the cab can move.
  if (!cfg) { d.pending = null; drawDescent(el, ctx); return; }
  const host = h("div.deep-face");
  el.append(headLine(ctx), h("p.note", `At stake if ${R.machineName(ctx)} is wrecked here: ${R.carryText(d.carried)}. Banked and safe: ${R.carryText(d.banked)}. Machine at ${R.pct(d.condition)} for the descent. Once the bell has gone the orders are kept as you give them. Go to another place and the fight waits here. Leave the Works or let the whistle go, and the machine fights the rest alone.`), host);
  const token = ++faceToken;
  const key = faceKey(ctx);
  if (d.pending?.orders && begunHere.has(key)) cfg.resume = { refuge: d.pending.refuge ?? "B", orders: [...d.pending.orders] };
  cfg.onOrders = (refuge, orders) => { if (token !== faceToken) return; begunHere.add(key); R.keepOrders(ctx, refuge, orders); ctx.save(); };
  const settle = (o: Parameters<typeof R.resolveFace>[1]) => {
    if (token !== faceToken) return;
    const before = R.slice(ctx).descent;
    R.resolveFace(ctx, o);
    if (before && !R.slice(ctx).descent) toast(R.slice(ctx).last?.how === "wrecked" ? "Wrecked. The cage brings you up." : "The cage brings you up.", "bad");
    ctx.redraw();
  };
  import("./face/index").then(({ mountFace }) => mountFace(host, cfg, ctx.engine)).then(settle).catch((e) => {
    console.error(e);
    if (token !== faceToken) return;
    host.append(para("The face cannot be drawn. The machine will fight it out alone."), button("Let it fight", () => settle(R.autoFace(ctx.engine, cfg)), { tone: "go" }));
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The pit top

/** While no main is open to the town's vote: what opens the first, and who has thrown which inset so far. */
function mainsWaiting(ctx: Ctx): HTMLElement | null {
  const counts = ctx.state.counts ?? {}; const by = (l: number) => counts[DEED.inset(l)] ?? [];
  if (MAINS.some((m) => by(m.level).length || (counts[DEED.boss(horizonOf(m.level).n)] ?? []).length)) return null;
  const names = (ids: string[]) => {
    if (!ids.length) return "nobody";
    const shown = ids.slice(0, 3).map((id) => ctx.resident(id)?.name ?? id); const more = ids.length - shown.length;
    return more > 0 ? `${shown.join(", ")} and ${more} ${more === 1 ? "other" : "others"}` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown[0]!;
  };
  const first = [...MAINS].sort((a, b) => a.level - b.level)[0]!;
  const above = Array.from({ length: first.level - 1 }, (_, i) => i + 1).filter((l) => by(l).length);
  return para(tag("no main open", "dim"), ` ${cap(first.name)} opens to the town's vote when the Level ${first.level} inset is thrown. Thrown so far by: ${names(by(first.level))}.`,
    above.length ? ` Insets thrown above it: ${above.map((l) => `Level ${l} by ${names(by(l))}`).join("; ")}.` : " No inset has been thrown on any level yet.");
}

/** What a level pays, said at the pit top before the ride: the rate, the grades of kit, and the named cache with its article. */
function paysRow(ctx: Ctx, level: number): string {
  const H = horizonOf(level);
  if (H.n === 1) return "Salvage at the Old Stores' rate. Stores issue kit, now and then Works-modified. Nothing of the Pattern shop's is kept this high, and no article.";
  const art = R.articleOf(ctx, level); const have = !!art && R.articleHeld(ctx, art.id);
  const kit = H.n === 2 ? "Works-modified kit in two wrecks in five, and the first Pattern-shop pieces." : H.n === 3 ? "Pattern-shop kit in one wreck in four." : "Pattern-shop kit in nearly half the wrecks.";
  const where = H.n === 2 ? "in a low gallery" : H.n === 3 ? "always locked" : "somewhere off the plan";
  return `Salvage at ${R.depthPay(level)} times the Old Stores' rate, and ${R.cacheScrap(level, false)} cr of scrap in every cache. ${kit} The named cache, ${H.named.replace(/^The /, "the ")} (${where}), holds half as much again, ${R.cacheScrap(level, true)} cr of scrap, a ${H.n === 2 ? "Works-modified" : "Pattern-shop"} piece or better${art ? (have ? `. Its article, the ${art.name.split(",")[0]!.toLowerCase()}, is on your mantelpiece already` : `, and an article for the mantelpiece: ${art.name} (${art.worth} cr)`) : ""}.`;
}

/** Who is at the pit top this shift and may be asked to share the cage: one press each, a printed line for the answer. */
function pitTop(ctx: Ctx): HTMLElement | null {
  const now = R.absWhistle(ctx);
  const said = askSaid && askSaid.at === now ? para(tag(askSaid.good ? "comes" : "not this shift", askSaid.good ? "good" : "dim"), ` ${askSaid.line}`) : null;
  const here = R.atPitTop(ctx);
  if (!here.length) return said;
  return h("div",
    h("p", { style: { margin: "10px 0 4px" } }, h("b", "At the pit top this shift")),
    table(["Resident", "Machine", ""], here.map((x) => [
      `${x.name}${x.crew ? " (your branch)" : ""}`, x.machine,
      x.asked ? h("span.note", "asked this shift") : button("Ask to share the cage", () => {
        const r = R.askToRide(ctx, x.id);
        if (typeof r === "string") toast(r, "bad");
        else { askSaid = { line: r.line, at: now, good: r.came }; toast(r.line, r.came ? "good" : "note"); }
        ctx.redraw();
      }, { title: x.crew ? "Your branch: a crew-mate comes." : "Comes or not, about one time in two. One ask a shift." }),
    ]), { class: "deep-acts" }),
    note("One who comes pays half the ride, gives their next box to it, and their machine goes down beside yours. A crew-mate comes; anyone else about one time in two."),
    said);
}

function drawTop(el: HTMLElement, ctx: Ctx): void {
  const st = R.slice(ctx); const p = ctx.state.player; const stops = R.cageStops(ctx);
  if (!stops.includes(picked)) picked = stops[stops.length - 1] ?? 1;
  const issue = R.lampRoom(ctx);
  const shedM = R.shedMachine(ctx);
  if (!shedM) rideShed = false;
  const H = horizonOf(picked); const cost = R.descentCost(ctx, picked); const why = R.canStart(ctx, picked, { shed: rideShed });
  const cr = R.checkCredits(ctx, picked); const shared = R.sharedRide(ctx); const box = R.belowPlan(ctx, { shed: rideShed });
  const today = R.cageToday(ctx);
  const boxAt = ctx.when(box.at - R.absWhistle(ctx, 0)).replace(/^Era \d+, Week \d+, /, "");
  const bonus = R.lampBonus(ctx);
  // A resident's first days (R6): the pit top shows what can be done now (go down, the check, the box it takes), and the
  // rest stands behind one closed row each. Nothing is taken away; it is folded.
  const nc = ctx.newcomer();
  const about: [string, string][] = [
    ["Posted there", `Class ${R.classOf(ctx, picked)} inhabitants.`],
    [`The rule of ${H.name.replace(/^The /, "the ")}`, H.rule],
    ["Pays", paysRow(ctx, picked)],
    ...holdsNotice(ctx, picked),
  ];
  const howItEnds = "Throw a level's inset switch and the cage starts you there until the Audit. Wrecked at a face, you come up with only what you banked at a refuge or sent up in the bucket.";
  // The next inset as a want to pin (R1b), with how far along it is.
  const insetWant = R.wants(ctx, "you").find((w) => w.id.startsWith("deep.inset."));
  const insetPin = insetWant ? row(pinButton(ctx, insetWant.id, insetWant.title), h("span.note", ctx.pinOf("you") === insetWant.id ? `${insetWant.title} is your pin: every day sheet carries a row for it until it is thrown.` : `${insetWant.title}: pin it, and every day sheet carries a row for it until it is thrown.`)) : null;
  const belowRow: [string, string] = ["Below", `A face won pays brass and a little salvage; a cache pays crates and brass. A descent pays in brass more than in credits. The cab has ${issue.cells} cells, one for each chamber entered: signal the winder before they are flat. At the whistle the cage brings you up with what you carry.`];

  const cage = panel(nc ? "The cage" : "The cage, No. 2 Shaft",
    stops.length > 1 || !nc ? row(...stops.map((l) => button(`Level ${l}`, () => { picked = l; ctx.redraw(); }, { tone: l === picked ? "go" : "plain" }))) : null,
    facts([
      ["Rides to", nc ? `Level ${picked}.` : `Level ${picked}, ${H.name}. ${st.insets.includes(picked) ? "You start at the inset." : "You start at the shaft foot: the inset is not thrown."}`],
      ...(nc ? [] : about),
      [nc ? "The ride costs" : "The winder wants", cost === 0 ? "Nothing: the cage rides to this level free, by notice. The notice is good for one ride a shift." : `${cr} cr for the winder's check${shared ? `, half of it: one check for you and ${shared.name}` : today ? `, the whole of it: ${today.name} has not come for the place booked with you` : ""}, and ${cost} charge for the ride.${R.freeRideUsed(ctx) && R.freeCageLevels(ctx).includes(picked) ? " You have had this shift's free ride." : ""}${nc ? "" : ` A shaft on foot is ${TUNE.shaft} charge more a level.`}`],
      ["You have", `${p.charge} charge and ${p.credits} cr`],
      ["Day sheet", box.why ? box.why : box.held && box.held.kind !== "below" ? `A visit below takes your ${boxAt} box: ${box.held.label} would be given up. A machine does one job a shift.` : `A visit below takes your ${boxAt} box.`],
      ...(shedM ? [["In the cab", box.shed ? `The shed's ${box.machine.name}, ${box.machine.kind}. ${p.bot.name} stands idle in the yard: the box is spent below either way.` : `${p.bot.name}, your bench machine. The shed's ${shedM.name} may ride in its place; the box is spent below either way.`] as [string, string]] : []),
      ...(H.n === 2 ? [["Tide", R.tideLow(ctx, picked) ? (ctx.mod("deep.lowTide", 0) >= 1 ? "Low all week (the pumps are on the levels): the low galleries are open." : "Low this shift: the low galleries are open.") : `In this shift: the low galleries and the sump store are under water unless you work the sluice. Low water on Level ${picked} ${R.nextLowTide(ctx, picked) === 1 ? "next shift" : `in ${R.nextLowTide(ctx, picked)} shifts`}.`] as [string, string]] : []),
      ...(H.n === 4 && R.planKept(ctx) ? [["Plan", "The survey office is keeping a plan this week: what you chart stays charted."] as [string, string]] : []),
      // Until the first inset of the era is thrown, say what a descent is for and how it ends.
      ...(st.insets.length || nc ? [] : [belowRow]),
    ]),
    shedM ? row(h("span.note", "Machine in the cab:"),
      button(p.bot.name, () => { rideShed = false; ctx.redraw(); }, { tone: rideShed ? "plain" : "go" }),
      button(`${shedM.name} (shed)`, () => { rideShed = true; ctx.redraw(); }, { tone: rideShed ? "go" : "plain" })) : null,
    row(button(`Go down to Level ${picked}`, () => { const w = R.startDescent(ctx, picked, { shed: rideShed }); if (w) toast(w, "bad"); ctx.redraw(); }, { tone: "go", disabled: !!why, title: why ?? undefined }), why && why !== box.why ? h("span.note", why) : null),
    shared ? para(tag("with you", "good"), ` ${shared.name} is at the cage with ${R.machineFor(ctx, R.cageToday(ctx)?.mate ?? "").name}. Ride now and ${shared.name} rides down with you, stays with you the whole descent, and that machine fights beside yours at every face.`) : null,
    pitTop(ctx),
    nc ? null : insetPin,
    nc ? fold(R.TOP_FOLDS.about.replace("{n}", String(picked)), [facts([...about, ...(st.insets.length ? [] : [belowRow])]), insetPin, note(howItEnds)]) : null,
    nc ? (R.inForce(ctx).length ? fold(R.TOP_FOLDS.inForce, inForceLines(ctx)) : null) : inForceLines(ctx),
    nc ? null : note(howItEnds));

  const fitted = R.fittedKit(ctx);
  const lampRoom = panel("The lamp room issues",
    facts([
      ["Lamp", `${cap(issue.lampName)}. At a face: ${issue.lamp === "stores" ? "forecasts the lamped machine" : issue.lamp === "deputy" ? "adds the floor's timer on your machine" : "adds what one call would do"}.`],
      ["On the plan", `${issue.reach + bonus} ${issue.reach + bonus === 1 ? "chamber" : "chambers"} ahead${bonus ? ` (${bonus} from ${ctx.state.mods.find((m) => m.key === "lamp.bonus")?.cause ?? "the town"})` : ""}`],
      ["Tools", `weld gun charges ${issue.weld}, fusees ${issue.fusee}`],
      ["Cab", `${issue.cells} cells: one for each chamber entered`],
      ["Fitted", fitted.length ? fitted.map((k) => k.name).join(", ") : "nothing"],
      ["Machine", box.shed ? `The shed's ${box.machine.name}, ${box.machine.kind}, on its own rule tree at the face` : `${p.bot.name}, ${p.bot.kind}, on its own rule tree at the face`],
    ]),
    row(button(`Kit locker (${p.kit.length}/${LOCKER_HOLDS})`, () => { tab = "locker"; ctx.redraw(); }), h("span.note", `brass ${p.brass}`)));

  const strays = ctx.state.strays;
  const booked = R.cageBooked(ctx);
  const rodeNow = st.last && st.last.shift === ctx.state.clock.shift ? st.last : null;
  const below = panel("Below now",
    st.belowNow.length || rodeNow ? table(["Resident", "Level", ""], [
      ...(rodeNow ? [[`${p.name} (you)`, String(rodeNow.level), "came up"]] : []),
      ...st.belowNow.map((b) => { const r = ctx.resident(b.who); return [`${r?.name ?? b.who}${r && r.crewId === p.crewId ? " (your branch)" : ""}`, String(b.level), b.note]; }),
    ]) : note("Nobody has signed the cage list this shift."),
    shared ? para(tag("booked", "good"), ` ${shared.name} has come to the cage for the place booked with you. Ride now and the winder takes one check for the two of you, half each.`)
      : today ? para(tag("not come", "bad"), ` ${today.name} has not come to the cage for the place booked with you at this whistle. Ride now and you ride alone, on the full check.`) : null,
    booked.filter((b) => b.at !== R.absWhistle(ctx)).slice(0, 2).map((b) => para(`A place in the cage booked with ${b.with}, ${ctx.when(b.at - R.absWhistle(ctx, 0)).replace(/^Era \d+, /, "")}. If they come, the check is shared.`)),
    note("The cage list carries only those who came to the pit head this shift."),
    strays.length ? table(["Stray", "Class", "Where", "Woken by", "Bounty"], strays.map((x) => [x.name, `${x.grade} ${x.kind}`, x.level > 0 ? `Level ${x.level}, walking up` : x.lineId ? `Line ${x.lineId}` : "at the pit top, waiting", ctx.crew(x.wokenBy)?.name ?? x.wokenBy, `${x.bounty} cr`])) : note("No stray is abroad."),
    R.straysWalk(ctx) ? para(tag("shutters open", "bad"), " Every stray walks. A named stray is twice as likely at a face.") : null);

  const mains = panel("The mains",
    mainsWaiting(ctx),
    table(["Main", "Level", "Setting", "Below", "House"], MAINS.map((m) => {
      const cur = R.mainSetting(ctx, m); const open = R.houseOpen(ctx, horizonOf(m.level).n); const t = st.threw[m.id];
      const mine = t && t.shift > ctx.state.clock.shift - 3 ? ` Lever thrown ${m.label[t.setting]} by you.` : "";
      // The cause as the State of the Works words it repeats the main and its setting, which the row says already.
      const why = cur.cause.startsWith(`${m.name} ${m.label[cur.setting] ?? cur.setting}: `) ? cur.cause.slice(`${m.name} ${m.label[cur.setting] ?? cur.setting}: `.length) : cur.cause;
      return [m.name, String(m.level), h("span", tag(m.label[cur.setting] ?? cur.setting, cur.company ? "dim" : "note"), ` ${why}`), `${m.below[cur.setting] ?? ""}${mine}`, open ? tag("open", "good") : tag(`held by ${bossOn(m.level)!.name}`, "dim")];
    })),
    row(button("The mains vote", () => ctx.go("knockon")), h("span.note", "A main's house is where its lever is thrown by hand. The post on that level holds it until a resident beats the post. A lever thrown by hand holds for three shifts, and you have one throw a week on each main.")));

  const hatches = panel("Hatches",
    table(["Old hand", "Level", "Its job", "Pays", ""], R.openHatches(ctx).map((x) => [x.name, String(x.level), x.id === "checkweigher" ? `${x.job}: ${R.weighbridgeWeight(ctx)} crates aboard, no more and no fewer` : x.job, x.pays, R.jobDoneThisWeek(ctx, x.id) ? tag(`closed by ${st.hatchBy[x.id] ?? "a resident"}`, "good") : tag("open", "note")])),
    note(R.openHatches(ctx).every((x) => horizonOf(x.level).n === 1) ? "Both hatches of the Old Stores stand open until the Wet Levels are unsealed." : "One hatch stands open in each horizon that is unsealed, taken in turn by the week."),
    st.named ? para(`Level 1's road is painted ${st.named}.`) : null);

  const town = Math.max(1, ctx.lampsLit().length);
  const cast = panel("Pit officials and posts",
    table(["Name", "Level", "Class", "Standing", "Posted"], [...OFFICIALS.map((o) => ({ o, boss: false })), ...BOSSES.map((o) => ({ o, boss: true }))].sort((a, b) => a.o.level - b.o.level || Number(a.boss) - Number(b.boss)).map(({ o, boss }) => {
      const n = (ctx.state.counts[boss ? DEED.boss(o.horizon) : DEED.official(o.level)] ?? []).length;
      const mine = boss ? st.beaten.bosses.includes(o.horizon) : st.beaten.officials.includes(o.level);
      return [o.name, String(o.level), `${R.classOf(ctx, o.level, boss ? 3 : 2)} ${o.kind}`, mine ? tag("beaten by you", "good") : n ? tag(`beaten by ${n}, ${town} lamps lit`, "note") : tag(boss ? `holds ${mainOn(o.level)?.house ?? "the post"}` : "at his desk", "dim"), o.line];
    })));

  const slip = st.last;
  const slipPanel = slip ? panel("Return slip", h("div.paper", [
    `RETURN SLIP  |  ${ctx.when(slip.shift)}`,
    `${slip.how === "wrecked" ? "BROUGHT UP BY THE CAGE, MACHINE ON THE WINCH" : slip.how === "cable" ? "HAULED UP ON THE BANKSMAN'S CABLE" : slip.how === "whistle" ? "WOUND UP AT THE WHISTLE" : "SIGNALLED THE WINDER"} from Level ${slip.level}`,
    `Faces won ${slip.faces}  |  chambers and acts ${slip.turns}  |  charge spent ${slip.charge}`,
    `CAME UP    ${R.carryText(slip.up)}`,
    ...(slip.how === "wrecked" ? [`LEFT BELOW ${R.carryText(slip.lost)}`] : []),
    ...slip.notes,
  ].join("\n"))) : null;

  const page = ctx.state.flags["hatch.registerDesk"] ? note(`Your page at the Register's desk: descents ${st.stats.descents}, wrecked ${st.stats.wrecks}, deepest Level ${st.stats.deepest}, best tally ${st.stats.bestTally} faces.`) : null;
  const intro = nc ? para("Twelve levels down. You ride behind your machine a stop at a time, and at every stop choose: go on, or come up.") : para("Twelve levels under the working floors. You ride a cab behind your machine, cross each level a chamber at a time, and at every chamber choose: go on, or signal the winder.");
  const section = () => sectionSvg(ctx, (l) => { picked = l; ctx.redraw(); }) as unknown as Node;
  // The heading and the line under it go on the headframe's plate. Under it, one window: the cage and what it costs
  // on the left with the Go Down button, everything else in a column of its own on the right that scrolls by itself.
  el.querySelector(":scope > h2")?.remove();
  el.append(pitHead("The Deep", intro));
  const leftCol = h("div.dp-col", cage, slipPanel, page);
  let rightParts: (Node | null)[];
  if (nc) {
    // A place in the cage booked with you is something to act on, and stays out of the fold (R.pitTopLayout).
    const lay = R.pitTopLayout(ctx);
    const parts: Partial<Record<R.TopPart, () => Node | null>> = { section, lampRoom: () => lampRoom, below: () => below, hatches: () => hatches, mains: () => mains, cast: () => cast };
    rightParts = [
      ...lay.open.filter((k) => parts[k]).map((k) => parts[k]!()),
      ...lay.folded.filter((k) => parts[k]).map((k) => fold(R.TOP_FOLDS[k as keyof typeof R.TOP_FOLDS], parts[k]!() as HTMLElement)),
    ];
  } else {
    leftCol.append(lampRoom);
    rightParts = [section(), below, hatches, mains, cast];
  }
  const grid2 = h("div.dp-grid", leftCol, h("div.dp-col", rightParts.filter((x): x is Node => !!x)));
  el.append(grid2);
  el.classList.add("deep-top");
  const fitTop = () => {
    if (!grid2.isConnected) { window.removeEventListener("resize", fitTop); return; }
    const top = grid2.getBoundingClientRect().top + window.scrollY;
    grid2.style.height = `${Math.max(320, Math.floor(window.innerHeight - top - 8))}px`;
  };
  requestAnimationFrame(fitTop); window.addEventListener("resize", fitTop);
}

// ---------------------------------------------------------------------------------------------------------------------
// The kit locker

function drawLocker(el: HTMLElement, ctx: Ctx): void {
  const st = R.slice(ctx); const p = ctx.state.player; const issue = R.lampRoom(ctx);
  const gradeTone = (g: string) => (g === "Stores issue" ? "dim" : g === "Works-modified" ? "note" : "good") as "dim" | "note" | "good";
  const rows = PLACES.flatMap(({ place, label, holds }) => {
    const list = p.kit.filter((k) => k.place === place);
    const fittedN = list.filter((k) => st.fitted.includes(k.id)).length;
    const head = [h("b", `${label} (${fittedN}/${holds} fitted)`), "", "", ""];
    return [head, ...list.map((k) => {
      const on = st.fitted.includes(k.id);
      return [
        h("span", on ? tag("fitted", "good") : null, ` ${k.name}`),
        h("span", tag(k.grade, gradeTone(k.grade)), k.registered ? tag("Registered", "bad") : null),
        k.rule,
        row(on ? button("Take off", () => fail(ctx, R.unfit(ctx, k.id))) : button("Fit", () => fail(ctx, R.fit(ctx, k.id)), { tone: "go" }),
          k.registered ? null : R.breakValue(k) ? button(`Break: ${R.breakValue(k)} brass`, () => fail(ctx, R.breakForBrass(ctx, k.id)), { tone: "warn" })
            : button("Return to stores", () => fail(ctx, R.breakForBrass(ctx, k.id)), { title: "Issued or bought, not found below: it goes back for nothing." })),
      ];
    })];
  });
  el.append(
    row(button("Back to the pit top", () => { tab = "top"; ctx.redraw(); }), h("span.note", `Locker ${p.kit.length}/${LOCKER_HOLDS}  |  brass ${p.brass}`)),
    panel("Kit locker", table(["Piece", "Grade", "What it does", ""], rows),
      note("One lamp, one line, three tools, two pocket pieces. Kit works only where you are present with it. It cannot be sold for credits: break it for brass or keep it. Stores issue breaks for brass only when it was found below; issued or bought, it goes back to the stores for nothing. Registered pieces go back to the Company at the Audit.")),
    panel("What the lamp room will issue", facts([
      ["Lamp", cap(issue.lampName)], ["Lamp on the plan", `${issue.reach + R.lampBonus(ctx)} chambers ahead`], ["Weld gun charges", String(issue.weld)], ["Fusees", String(issue.fusee)], ["Cells", String(issue.cells)],
      ["To Level 1", `${R.checkCredits(ctx, 1)} cr for the winder's check and ${R.descentCost(ctx, 1)} charge for the ride`],
    ])),
    panel("Stores hatch", table(["Stores issue", "Place", "What it does", "Price", ""], R.storesList(ctx).map((r) => {
      const want = R.wants(ctx, "you").find((w) => w.id === R.wantKit(r.def.key));
      return [r.def.name, r.def.place, r.def.rule, `${r.price} brass`,
        row(button("Draw", () => fail(ctx, R.drawFromStores(ctx, r.def.key)), { disabled: !r.ok, title: r.why || undefined }), want && !r.ok ? pinButton(ctx, want.id, want.title) : null)];
    })),
      note(`Stores issue more as your pit check is stamped below each horizon. Stamps: ${st.below.length}.`)));
}
