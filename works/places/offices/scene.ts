/**
 * The Offices: what the visit and the play-through share, so that the screen keeps one shape between planning, playing and
 * rest: where each figure stands in its bay, the people and machines as they stand between turns, the corridor of doors, the
 * fixed line at the top, and the filled-in beat cards of a turn played. Touches the DOM.
 */
import { h } from "../../ui/kit";
import * as E from "./model";
import type { Person, TraceEv, Visit } from "./model";
import * as N from "./night";
import { LOOK, toneOf } from "./events";
import { SHORT_NAME } from "./plan";
import { watchIcon } from "./draw";
import { bayW, bayX, EDGE, figure, lampPool, TENDER_BACK, W, type Fig, type Stage } from "./stage";

export const BADGE: Record<string, string> = { knock: "KNOCKS FLAT", take: "TAKES PAPER", shut: "BLOCKS WORK" };
/** A figure's place across its bay, by role, as a fraction of the bay's width from its middle. */
export const ROLE_X: Record<string, number> = { you: -0.1, mate: -0.38, m0: 0.24, m1: 0.38, watchman: 0.1 };
export const roleX = (n: number, sp: number, role: string): number => bayX(n, sp) + (ROLE_X[role] ?? 0) * bayW(n);
/** Your tender, half a bay behind whoever it follows (ahead of them instead at the left wall). */
export const tenderX = (n: number, x: number): number => { const back = x - TENDER_BACK * bayW(n); return back < EDGE * 0.6 ? x + TENDER_BACK * bayW(n) : back; };
/** A Company unit's label on the stage. */
export const unitLabel = (name: string): string => (SHORT_NAME[name] ?? name).toUpperCase();

/** Where each machine stands between turns: its round's first beat if known, else where it was last seen, else parked. */
export function machineRest(s: Visit, idx: number): Map<string, { spot: number; known: boolean }> {
  const room = s.rooms[idx]!, out = new Map<string, { spot: number; known: boolean }>(), lp = N.lastPlay;
  E.liveMachines(room).forEach((m, i) => {
    const k = E.knownRound(s, idx, m)[0];
    if (k !== null) { out.set(m.name, { spot: k, known: true }); return; }
    const seen = lp && lp.kind === "turn" && lp.trace.room === idx ? lp.trace.beats[2]?.machines.find((x) => x.name === m.name)?.spot ?? null : null;
    out.set(m.name, { spot: seen ?? Math.min(room.spots.length - 1, 1 + i), known: false });
  });
  return out;
}

/** Put the people and machines of the room on the stage as they stand between turns. Returns the figures by key. */
export function restFigures(st: Stage, s: Visit, p: Person, q: Person | null): Map<string, Fig> {
  const idx = st.idx, n = st.n, room = s.rooms[idx]!, figs = new Map<string, Fig>();
  const you = figure(st, "you", "you", p.cover ? "YOU, IN COVER" : "YOU");
  you.set(roleX(n, p.spot, "you"), p.cover ? "hide" : "stand");
  if (p.cover) you.show(true, true);
  figs.set("you", you);
  const tn = figure(st, "tender", p.tender.name, null);
  tn.set(tenderX(n, you.x));
  figs.set("tender", tn);
  lampPool(st, you.x + 20, 150);
  lampPool(st, tn.x, 40 + p.tender.lamp * 14, "stg-lamp-g", tn.y - 30);
  if (q && q.out === null && q.room === idx) {
    const m = figure(st, "mate", "mate", q.name.split(" ")[0]!.toUpperCase());
    m.set(roleX(n, q.spot, "mate"), q.cover ? "hide" : "stand");
    if (q.cover) m.show(true, true);
    figs.set("mate", m);
    const mt = figure(st, "tender", q.tender.name, null);
    mt.set(tenderX(n, m.x));
    figs.set("mtender", mt);
    lampPool(st, m.x + 20, 110, "stg-lamp-b");
  }
  const rest = machineRest(s, idx);
  E.liveMachines(room).forEach((m, i) => {
    const r = rest.get(m.name)!;
    const f = figure(st, "machine", m.name, unitLabel(m.name), { badge: BADGE[m.kind], badgeCls: `b-${m.kind}` });
    f.set(roleX(n, r.spot, i ? "m1" : "m0"));
    if (!r.known) f.g.classList.add("unknown");
    figs.set(`m:${m.name}`, f);
  });
  if (E.wmIn(s, idx)) {
    const w = figure(st, "watchman", "watchman", "WATCHMAN");
    const sp = s.book ? Math.min(s.wmRound[0]!, n - 1) : 0;
    w.set(roleX(n, sp, "watchman"));
    figs.set("watchman", w);
  }
  return figs;
}

export const CORRIDOR = [0, 1, 2, 7, 3, 4, 5, 6];
export const corridorLeft = (j: number): string => `${((CORRIDOR.indexOf(j) + 0.5) / CORRIDOR.length) * 100}%`;
export function dueText(proj: number[], j: number): string {
  const when = proj.map((room, i) => (room === j ? i + 1 : 0)).filter((t) => t > 0);
  const runs: string[] = [];
  for (let i = 0; i < Math.min(when.length, 4); i++) {
    let k = i;
    while (k + 1 < Math.min(when.length, 4) && when[k + 1] === when[k]! + 1) k++;
    runs.push(k > i ? `${when[i]} to ${when[k]}` : String(when[i]));
    i = k;
  }
  return when.length ? `due in ${runs.join(", ")} ${when.length === 1 && when[0] === 1 ? "tick" : "ticks"}` : "";
}
/**
 * The department's floor as a corridor of doors: where you are, the watchman, your partner; click for the directory. Every room
 * keeps its "watch due" line, empty or not, so that the strip never changes height. Markers in one room stand side by side.
 */
export function corridor(s: Visit, p: Person | null, q: Person | null, rough: Record<number, string>, open: () => void, from: number | null = null): HTMLElement {
  const proj = E.projectWatch(s, 9), over = E.hunted(s);
  const cells = CORRIDOR.map((j) => {
    const r = s.rooms[j]!, here = !!p && p.out === null && p.room === j, wm = s.watch === j, unseen = !!p && !p.entered.includes(j);
    const shut = !!r.door && j < 6 && !E.hasKey(s, j), lift = E.liftsOf(s).includes(j);
    const dueT = over ? "" : dueText(proj, j);
    const tip = [`Room ${j}, the ${r.name}.`, unseen ? `${E.CH_ROOM} charge to walk in.` : "", j === 7 ? "Off room 2." : "", shut ? `Far door shut: force ${r.door!.force}.` : "",
      wm ? `The watchman is here, ${E.watchText(s)}.` : dueT ? `The watchman is ${dueT}.` : "", rough[j] ? `The ${rough[j]} there is running rough.` : "", "Press for the directory."].filter(Boolean).join(" ");
    return h(`button.cr-room${r.kind === "landing" ? ".landing" : ""}${here ? ".here" : ""}${wm ? ".wm" : ""}${unseen ? ".unseen" : ""}${shut ? ".shut" : ""}${j === 7 ? ".side" : ""}`, { type: "button", title: tip, onclick: open, "data-room": String(j) },
      h("span.cr-door", lift ? h("span.cr-lift", "LIFT") : String(j)), h("span.cr-nm", `${lift ? `${j} ` : ""}${r.name}`),
      h("span.cr-due", wm ? "watchman here" : dueT ? dueT.replace(/^due in /, "watch due ").replace(/ ticks?$/, "") : unseen ? `${E.CH_ROOM} charge` : " "));
  });
  // One set of markers a room, side by side: YOU, the partner, the watchman.
  const sets = new Map<number, HTMLElement>();
  const setAt = (j: number) => { let m = sets.get(j); if (!m) { m = h("span.cr-set", { "data-room": String(j) }); m.style.left = corridorLeft(j); sets.set(j, m); } return m; };
  if (p && p.out === null) {
    const m = h("span.cr-mark.you", "YOU");
    if (from !== null && from !== p.room) { const lone = h("span.cr-set.walking", { "data-room": String(from), "data-to": String(p.room) }, m); lone.style.left = corridorLeft(from); sets.set(-1, lone); }
    else setAt(p.room).append(m);
  }
  if (q && q.out === null) setAt(q.room).append(h("span.cr-mark.pal", q.name.split(" ")[0]!));
  setAt(s.watch).append(h("span.cr-mark.wm", watchIcon(11), " WATCHMAN"));
  return h("div.ofc-corr", { "aria-label": "The department: its rooms as doors along the corridor" }, h("div.cr-rooms", cells), h("div.cr-marks", [...sets.values()]));
}

/**
 * The fixed line: a headline that says the stage of play and what to do next, and under it one status line, which a red
 * warning replaces rather than adds to. Always two lines, so that nothing under it moves.
 */
export function statusBar(head: string, headCls: string, line2: (Node | string)[], warn: string | null, tabs: HTMLElement | null, stage: string): HTMLElement {
  return h("div.ofc-status",
    h("div.st-top", h(`div.st-stage${headCls ? `.${headCls}` : ""}`, { "aria-live": "polite", "data-stage": stage, title: head }, head), tabs),
    warn ? h("div.st-line.st-warn", { title: warn }, warn) : h("div.st-line", { title: line2.map((x) => (typeof x === "string" ? x : x.textContent ?? "")).join("") }, line2));
}

/** One event of a beat in a card: its stamped word, coloured by what it meant. */
export function eventLine(e: TraceEv, you: string): HTMLElement | null {
  const word = LOOK[e.k].slip(e);
  if (!word) return null;
  const mate = !!e.who && e.who !== you;
  return h(`span.tk-ev.${mate ? "mate" : toneOf(e)}`, mate ? `${e.who!.split(" ")[0]}: ${word}` : word);
}
/** The three beat cards of a turn played, filled in with what came of each beat: the play-through's, left as the last turn's row. */
export function outcomeCards(lp: N.LastPlay, label = "done"): HTMLElement[] {
  return [0, 1, 2].map((c) => {
    const b = lp.trace.beats[c], evs = (b?.ev ?? []).filter((e) => e.k !== "machine.rough").map((e) => eventLine(e, lp.you)).filter((x): x is HTMLElement => !!x);
    return h("div.tk.play.last", { "data-beat": String(c) }, h("div.tk-h", h("b", `BEAT ${c + 1}`), h("span.tk-key", label)),
      h("div.tk-out", evs.length ? evs : h("span.tk-ev.plain", "nothing came of it")));
  });
}
/** Centre of the stage, for things with no place of their own. */
export const MID = W / 2;

/** Figures' own tags (their names and what a unit does) never sit on one another: a later one is lifted clear of an earlier. */
export function unstackLabels(st: Stage): void {
  if (!st.k) return;
  const done: DOMRect[] = [];
  for (const g of st.svg.querySelectorAll<SVGGElement>(".fig")) {
    const labs = [...g.querySelectorAll<SVGGElement>(".fig-label, .fig-badge")];
    if (!labs.length || g.style.display === "none") continue;
    for (const l of labs) l.style.translate = "";
    let lift = 0;
    for (let guard = 0; guard < 6; guard++) {
      const rs = labs.map((l) => l.getBoundingClientRect());
      const hit = done.find((d) => rs.some((r) => r.left < d.right + 2 && r.right > d.left - 2 && r.top < d.bottom + 1 && r.bottom > d.top - 1));
      if (!hit) break;
      const low = Math.max(...rs.map((r) => r.bottom));
      lift += (low - hit.top + 3) / st.k;
      for (const l of labs) l.style.translate = `0 ${-lift}px`;
    }
    for (const l of labs) done.push(l.getBoundingClientRect());
  }
}
