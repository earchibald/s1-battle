/**
 * The Offices: the screen. The briefing sheet before clocking in, the visit (visit.ts: the room as a stage, played on and
 * played out in play.ts), and the debrief after. Touches the DOM; the rules are in model.ts and night.ts.
 */
import { EV } from "../../core/keys";
import { possessive, type Ctx } from "../../core/types";
import { button, fold, h, note, panel, table, tag, toast } from "../../ui/kit";
import * as E from "./model";
import type { Person, Visit } from "./model";
import * as N from "./night";
import { advise } from "./policy";
import { M_DOES } from "./plan";
import { arrowDefs, fit, machineToken, mateToken, sv, tenderPic, tenderToken, txt, watchToken, youToken } from "./draw";
import { logPanel } from "./panels";
import { CSS, NIGHT_CSS, STAGE_CSS } from "./css";
import { ui, resetDraft } from "./ui";
import { ambience, sfx } from "../../sound";
import { buildStage, EDGE, figure, fitStage, FRONT, lampPool, W } from "./stage";
import { corridor } from "./scene";
import { visitScreen } from "./visit";
import { mountPlay } from "./play";

function style(): void {
  // Set again when the module is reloaded under the dev server, so a changed sheet is never left stale.
  const st = (document.getElementById("ofc-style") as HTMLStyleElement | null) ?? document.head.appendChild(Object.assign(document.createElement("style"), { id: "ofc-style" }));
  const all = CSS + NIGHT_CSS + STAGE_CSS;
  if (st.textContent !== all) st.textContent = all;
}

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
/**
 * The lift landing before clocking in: you under your lamp by the lift, and every pattern of tender standing on the boards in a
 * row, to be picked. The one picked is lit and labelled; pressing another picks it.
 */
function landingStage(ctx: Ctx, s: Visit, mine: string): { box: HTMLElement; layout: () => void; dispose: () => void } {
  const S = N.sl(ctx), st = buildStage(s, 0), names = Object.keys(E.TENDERS);
  const you = figure(st, "you", "you", "YOU");
  you.set(EDGE + 70);
  lampPool(st, EDGE + 90, 160);
  const x0 = EDGE + 200, step = (W - EDGE - 60 - x0) / Math.max(1, names.length - 1);
  names.forEach((name, i) => {
    const on = name === mine, x = x0 + step * i;
    const f = figure(st, "tender", name, on ? `${name.toUpperCase()}: YOURS` : name.toUpperCase(), { front: FRONT + 30 });
    f.set(x);
    f.g.classList.add("pick");
    if (on) { f.g.classList.add("mine"); lampPool(st, x, 70, "stg-lamp", FRONT - 10); }
    f.g.setAttribute("role", "button"); f.g.setAttribute("tabindex", "0");
    f.g.setAttribute("aria-pressed", on ? "true" : "false");
    f.g.append(sv("title", {}, `The ${name}: ${BOOK_NOTE[name] ?? ""} Press to take it tonight.`));
    const pickIt = () => { if (S.tender !== name) { S.tender = name; sfx("ui-tick", { gain: 0.5 }); ctx.redraw(); } };
    f.g.addEventListener("click", pickIt);
    f.g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickIt(); } });
  });
  return { box: st.box, layout: () => fitStage(st), dispose: () => st.dispose() };
}
type BriefDrawer = "sheet" | "floors" | "papers" | "tray";
let briefDrawer: BriefDrawer | null = null;
function briefing(el: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  const S = N.sl(ctx), open = N.openTonight(ctx), pl = ctx.state.player;
  if (sub && open.some((d) => d.id === sub)) ui.briefDept = sub;
  const dept = open.find((d) => d.id === ui.briefDept) ?? open[0]!;
  const s = N.preview(ctx, dept), sr = E.strongroomOf(s), prize = E.prizeIn(s);
  const firstVisit = S.history.length === 0;
  const at = ctx.boxes()[0], hour = at === undefined ? "" : N.hourOf(at);
  const redraw = () => ctx.redraw();
  // At the door: every floor, open or shut, why, and who caused it.
  const doors = h("div.ofc-sheet", h("h4", { style: { marginTop: "0" } }, "At the door"),
    h("div.ofc-scroll", h("table.ofc-doors", h("tbody", N.floors(ctx).map((f) => h("tr",
      h("td", f.open ? button(`${f.floor}: ${f.dept.name}`, () => { ui.briefDept = f.dept.id; briefDrawer = null; redraw(); }, { tone: f.dept.id === dept.id ? "go" : "plain" }) : `${f.floor}: ${f.dept.name}`),
      h("td", f.open ? tag("open", "good") : tag("shut", "bad")),
      h("td", h("div", f.why), h("div", h("b", `${f.ask.label}. `), f.ask.text, f.floor === "Ground floor" ? "" : ` ${possessive(f.dept.name, true)} articles are valued at ${N.valuedAt(f.dept)} for each 100 on the ground floor.`)),
      h("td", f.cause)))))));
  // Two signatures: a neighbour booked by slip to sign with you, now or later, and what their name does in the rooms.
  const ahead = N.pairsAhead(ctx)[0];
  let banner: HTMLElement | null = null;
  if (ahead) {
    const now = ahead.at === ctx.now(), mate = N.partnerOf(ctx, "you", ahead.at), came = now && !!mate && N.signedIn(ctx, mate);
    banner = h(`div.ofc-banner${now && !came ? ".bad" : ""}`, h("b", "TWO SIGNATURES. "), now
      ? (came ? `${ahead.with} signed the gatehouse docket at the ${N.hourOf(ahead.at)} whistle and waits on you until the next. Clock in and ${ahead.with} comes in with you and works the visit beside you, on your orders: a seal that asks for two opens when you have both signed it, the ${N.SAFE} in room 6 opens to the two of you, and each of you takes home what you carry. The visit takes ${N.visitBox(ctx)}.`
        : `${ahead.with} was booked to sign with you at the ${N.hourOf(ahead.at)} whistle and did not come in. The docket has your name alone.`)
      : `${ahead.with} is booked to sign with you after the ${N.nightName(ctx, ahead.at)} whistle. If they come in, that visit has two signatures and takes your ${N.hourOf(ahead.at + 1)} box.`);
  }
  const sigs = signatures(ctx, !!ahead && ahead.at === ctx.now());
  // Asking on the spot: the neighbours who looked in at this whistle, at the lift before you clock in.
  const hall = N.liftHall(ctx), noes = (S.asked ?? []).filter((x) => x.at === ctx.now() && !x.came);
  const ask = (id: string) => { const d = N.askNow(ctx, id); toast(d.text[0] ?? "", d.ok && !/not tonight/.test(d.text[0] ?? "") ? "good" : "bad"); redraw(); };
  const asking = [...hall.map((r) => ({ id: r.id, name: r.name, crewMate: r.crewMate, no: false })),
    ...noes.filter((x) => !hall.some((r) => r.id === x.who)).map((x) => ({ id: x.who, name: ctx.resident(x.who)?.name ?? x.who, crewMate: false, no: true }))];
  const yes = (S.asked ?? []).filter((x) => x.at === ctx.now() && x.came && N.signedIn(ctx, x.who)).map((x) => ctx.resident(x.who)?.name ?? x.who);
  const hallEl = !asking.length && !yes.length ? null : h("div.ofc-hall.ofc-r-sec", h("div.hd", h("span", "In the lift hall this shift")),
    yes.map((n) => h("div.ofc-line.ok", `${n} signed the docket and comes in with you tonight.`)),
    asking.length ? h("div.ofc-line", "Neighbours who looked in, lamp lit, machine free. Ask one for a second signature: one press, once a shift for each. A crew-mate comes; anyone else may say not tonight, about one in two.") : null,
    asking.map((r) => {
      const why = N.askRefused(ctx, r.id);
      return h("div.row", h("span", `${r.name}${r.crewMate ? ", of your crew" : ""}, with the ${N.tenderFor(ctx, r.id)}.`),
        button("Ask for a second signature", () => ask(r.id), { disabled: !!why }),
        r.no || why ? h("span.ofc-why", `${r.no ? `${r.name} said not tonight. ` : ""}${why && !r.no ? why : ""}`) : null);
    }));
  // The strongroom, as a want a resident may pin.
  const wantId = N.strongroomWant(dept), pinned = ctx.pinOf("you") === wantId, mineOpen = S.opened.includes(dept.id);
  const pinRow = dept.id === N.rotaDept(ctx).id && !mineOpen ? h("div.ofc-r-sec", h("div.row",
    h("span", `The strongroom in ${dept.name}: not yet opened by you this era. It pays 2 punch tape, its wage packet and the prize.`),
    button(pinned ? "Pinned" : "Pin", () => { ctx.emit(EV.pin, { who: "you", id: pinned ? "" : wantId }); redraw(); }, { title: pinned ? "Your pin. Press to take it down." : "Pin this as the one thing you are working toward. One pin at a time." }))) : null;

  // What clocking in costs, and the press, beside the fixed line.
  const short2 = pl.charge < E.CH_IN, box = N.nextBoxFree(ctx, "you"), t = E.TENDERS[S.tender] ?? E.TENDERS.trolley!;
  const can = !box.ok ? box.why : short2 ? `You have ${pl.charge} charge: not enough to clock in. More arrives at the whistle.` : `You have ${pl.charge} charge. Your machine goes in with you, so it works ${N.visitBox(ctx)} here and nowhere else${box.displaces ? `, and what is posted there is struck off: ${box.displaces}` : ""}.`;
  const clockBtn = button(`Clock in at ${dept.name}: ${E.CH_IN} charge`, () => { const d = N.clockIn(ctx, dept.id); if (!d.ok) toast(d.text[0]!, "bad"); redraw(); }, { tone: "go", disabled: short2 || !box.ok, title: `Clocking in costs ${E.CH_IN} charge, and each room you go into after that a little more: about ${N.TYPICAL.charge} charge for a whole visit. Key Enter.` });
  const tabsEl = h("div.ofc-tabs", ([["sheet", "Briefing sheet"], ["floors", "Other floors"], ["papers", "Papers"], ...(S.outTray.length || S.posted.length ? [["tray", `Out-tray ${S.outTray.length || ""}`.trim()]] : [])] as [BriefDrawer, string][]).map(([k, label]) =>
    h(`button.ofc-tab${briefDrawer === k ? ".on" : ""}`, { type: "button", title: briefDrawer === k ? "Close it. Esc." : `Open ${label.toLowerCase()}.`, onclick: () => { briefDrawer = briefDrawer === k ? null : k; redraw(); } }, label)));
  const head = short2 || !box.ok ? `BRIEFING: ${dept.name}. You cannot clock in now.` : "BRIEFING: pick a tender on the landing, then clock in (Enter).";
  const status = h("div.ofc-status.brief", h("div.st-top", h("div.st-stage", { "aria-live": "polite", "data-stage": "briefing", title: head }, head), clockBtn, tabsEl),
    h(`div.st-line${short2 || !box.ok ? ".st-warn" : ""}`, { title: can }, can));
  // Which department, when more than one floor is open tonight.
  const deptRow = open.length > 1 ? h("div.ofc-depts", h("span.lab", "Tonight:"), open.map((d) => h(`button.ofc-tab${d.id === dept.id ? ".on" : ""}`, { type: "button", onclick: () => { ui.briefDept = d.id; redraw(); } }, `${d.floor}: ${d.name}`))) : null;
  const ls = landingStage(ctx, s, S.tender);
  const OWN_ACT: Record<string, (n: number) => string> = {
    saw: (n) => `saws a far door or a seal, ${E.num(n, "cut")}`, jack: (n) => `jacks a door or a box open without a sound, ${E.num(n, "lift")}`,
    horn: (n) => `sends the watchman to another room, ${E.num(n, "blast")}`,
  };
  const listed = s.rooms.reduce((a, r) => a + r.listed, 0), rich = [...s.rooms.keys()].filter((j) => s.rooms[j]!.kind !== "landing").sort((a, b) => s.rooms[b]!.listed - s.rooms[a]!.listed)[0]!;
  const picked = h("div.ofc-picked", tenderPic(S.tender, 40), h("div",
    h("div", h("b", `YOUR TENDER TONIGHT: THE ${S.tender.toUpperCase()}. `), `Carries ${t.frame}. Its own act: ${t.tool ? OWN_ACT[t.tool]!(t.fitting) : "none; it shields, holds and forces"}. ${BOOK_NOTE[S.tender] ?? ""}`),
    h("div.dim", `force ${t.motors}, lamp ${t.lamp}, tread ${t.tread}, plating ${t.plating}. Lamp 2 shows which unit is running rough; tread is that many loud acts made silent; force above a unit's push holds it still.`)));
  const three = h("div.ofc-three-row",
    h("div", h("b", "WHAT YOU ARE AFTER "), `About ${E.cr(listed)} at the hatch, the most in room ${rich}, the ${s.rooms[rich]!.name}. Furniture and the prize go on your mantelpiece.`),
    h("div", h("b", "YOUR TIME CARD "), `${N.cardOf(dept)} boxes. A turn fills one, and so does each room you walk into. Keep enough to walk back to the lift.`),
    h("div", h("b", "THE WATCHMAN "), "walks his round a room a tick. The corridor says when he is due in each room."));
  const intro = firstVisit ? h("div.ofc-r-sec.intro", "The administration block behind the gatehouse stands empty after hours but for the Company's units. You go in with your own small machine, your tender, to bring out what the Company filed in the desks: walk from room to room while your time lasts, take what you can carry, and walk out with it. There is no fighting in here.") : null;
  const tray = S.outTray.length ? h("div.ofc-r-sec", h("div.row", h("span", `Out-tray: ${E.num(S.outTray.length, "stamped form")} to post.`), button("Open it", () => { briefDrawer = "tray"; redraw(); }))) : null;
  const left = h("div.ofc-left.brief", ls.box, picked, three);
  const right = h("div.ofc-right.brief", intro, banner, hallEl, sigs ? h("div.ofc-r-sec.sigs", sigs) : null, pinRow, tray);

  // Behind the drawers: the full briefing sheet, the other floors, the town's papers, the out-tray.
  const known = N.KNOWN[dept.id], out9 = E.walksOut(s, 6) + 6, relief = !!s.roundFrom;
  const drawerBody = (k: BriefDrawer): (HTMLElement | null)[] => {
    if (k === "floors") return [doors];
    if (k === "tray") return [outTray(ctx)];
    if (k === "papers") return [h("div.grid", townPapers(ctx), otherVisits(ctx))];
    const sheet = h("div.ofc-sheet");
    sheet.append(h("h3", `Briefing sheet: ${dept.name}`, h("span.stamp", hour ? `${hour} BOX` : "NEXT BOX")),
      h("div", h("b", `${known?.label ?? dept.name}. `), known?.text ?? dept.filed),
      dept.floor !== "Ground floor" ? h("div", h("b", `${dept.floor.toUpperCase()}: ${N.FLOOR[dept.floor]!.ask.label}. `), N.FLOOR[dept.floor]!.ask.text) : "",
      h("div", `${dept.floor}, card of ${N.cardOf(dept)} boxes. Department head: ${dept.head}. ${ctx.when()}. One department a floor each week; the next takes its place on Monday.`),
      dept.id === "secretary" ? h("div", h("b", "THE RESOLUTION. "), N.resolutionLine(ctx)) : "",
      h("h4", "The department"), h("div", deptView(s, null)),
      h("div", sr.open ? "The strongroom is open already." : `Strongroom, room 6. Its seal needs the room's time clock punched, a stamp, and two signatures; alone, a second stamp stands for the second signature. Wage packet ${E.cr(sr.wage)} to the names on the finished seal. ${sr.brute.cut === undefined ? "It is sealed with the Company press and no saw will open it." : `Otherwise saw it, ${E.num(sr.brute.cut - sr.cuts, "cut")}, and the packet pays nobody.`}`,
        prize ? ` The prize, the ${prize.name}, goes on your mantelpiece at ${E.cr(prize.value)}: both hands, and it has to be walked out.` : ""),
      h("div", `The ${N.SAFE}, room 6, by the window. Its seal wants two signatures, two names on the gatehouse docket: no stamp stands for one and no tool opens it, so you cannot open it alone. It holds two reels of punch tape and a wage packet for the two names.`),
      h("h4", "Filed here"), h("div", dept.filed), h("div", dept.gen.forms.map((f) => `${E.FORMS[f]}: stamped at the head's desk in the back office (a beat and a stamp) and brought out, it is a memo. ${N.MEMO[f].title}: ${N.MEMO[f].does}`).join(" ")));
    const rounds: HTMLElement[] = [];
    s.rooms.forEach((r, j) => { for (const m of E.liveMachines(r)) rounds.push(h("tr", h("td", `Room ${j}`), h("td", m.name), h("td", M_DOES[m.kind]), h("td", E.knownRound(s, j, m).map((k2, c) => `${c + 1} ${k2 === null ? "?" : r.spots[k2]}`).join(", ")))); });
    const posted = rounds.length > 0 && s.rooms.some((r, j) => E.liveMachines(r).some((m) => E.knownRound(s, j, m).some((k2) => k2 !== null)));
    sheet.append(h("h4", posted ? "The rounds, as posted for this shift" : "The rounds: none posted on this floor"),
      h("div", `${relief ? "The night watchman walks from the back office out to the second landing and back, a room a tick, and does not sit down." : `The night watchman walks from the back office out to his cubby by the lift and back, a room a tick. ${s.noRest ? "He is doubling his round and does not sit down." : "He sits two ticks in the cubby."}`} A loud noise brings him to listen for ${E.num(s.listen ?? 1, "tick")}. In a room with you his torch falls on one spot a beat. His book hangs on each landing: read, it shows where his torch will fall before you plan.`),
      h("div.ofc-scroll", h("table", h("thead", h("tr", h("th", "Room"), h("th", "Machine"), h("th", "At your spot it"), h("th", "Spot on beat 1, 2, 3"))), h("tbody", rounds))),
      h("div", "A loud noise holds every unit in the room back a beat, and what was posted for that room is then out of date until its record is read again."),
      h("h4", "This shift"), ...N.conditions(ctx, dept).filter((c) => !(c.on && known && c.label === known.label)).map((c) => h("div", `${c.on ? "[x]" : "[ ]"} ${c.label}: ${c.text}`)),
      h("h4", "The walk"), h("div", `The clock on the second landing adds ${E.clockAddsOf(s)} boxes, once. Straight to the back office and out by the ${out9 === 9 ? "second landing" : "one lift"} is ${out9} walks, which leaves ${N.cardOf(dept) + E.clockAddsOf(s) - out9} turns: every detour comes out of those. On a full card the watchman leaves his round and comes for you, a room a tick. Shown out, you keep wage packets and what you sent up a tube, and nothing you carry. The whistle shows out anyone still inside.`),
      h("h4", "What it costs, and what it pays"),
      h("div", `${E.CH_IN} charge to clock in, ${E.CH_ROOM} for each room you have not been in, ${E.CH_AGAIN} for each turn after the first in a room. A turn of only hiding costs nothing. Walking costs no charge in a room you have been in.`),
      h("div", `Left open, ${N.visitBox(ctx)} would have been paid the best waybill at the call, never under 40 cr. What a visit pays is mostly what you keep. Each reel of punch tape brought out is 1 punch tape, and a strongroom opened is 2 more and your name in the Register, once a department an era. Furniture and the prize go on your mantelpiece; the hatch does not buy them. Paper and small things are bought at the hatch, and every figure on this sheet and in the rooms is what the hatch pays. A careful visit alone is credited ${N.TYPICAL.credits[0]} to ${N.TYPICAL.credits[1]} cr${firstVisit ? ", and a first visit less" : ""}.`));
    return [sheet];
  };
  const DR: Record<BriefDrawer, string> = { sheet: "Briefing sheet", floors: "Other floors", papers: "The town's papers", tray: "Out-tray" };
  const drawerEl = briefDrawer ? h("div.ofc-drawer.brief", { role: "dialog", "aria-label": DR[briefDrawer] },
    h("div.dr-h", h("span", DR[briefDrawer].toUpperCase()), button("Close", () => { briefDrawer = null; redraw(); }, { title: "Esc" })), h("div.dr-b", drawerBody(briefDrawer))) : null;
  const night = h("div.ofc-night.ofc-brief", status, deptRow, corridor(s, null, null, {}, () => { briefDrawer = "sheet"; redraw(); }), h("div.ofc-main", left, right, drawerEl));
  el.append(night);
  const fitTop = () => night.style.setProperty("--ofc-top", `${Math.round(night.getBoundingClientRect().top + window.scrollY)}px`);
  fitTop();
  requestAnimationFrame(() => { ls.layout(); requestAnimationFrame(ls.layout); });
  const onResize = () => { fitTop(); requestAnimationFrame(ls.layout); };
  window.addEventListener("resize", onResize);
  const onKey = (e: KeyboardEvent) => {
    const tg = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (tg && /INPUT|TEXTAREA|SELECT|BUTTON/.test(tg.tagName)) || document.querySelector(".modal-wrap")) return;
    if (e.key === "Escape" && briefDrawer) { briefDrawer = null; e.preventDefault(); redraw(); }
    else if (e.key === "Enter" && !clockBtn.disabled) { e.preventDefault(); clockBtn.click(); }
  };
  document.addEventListener("keydown", onKey);
  return () => { document.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); ls.dispose(); };
}
/** The out-tray: stamped forms brought out, each to be posted once. */
function outTray(ctx: Ctx): HTMLElement {
  const S = N.sl(ctx);
  return panel("Out-tray", S.outTray.length ? S.outTray.map((f, i) => h("div", h("div.row", h("span", `${E.FORMS[f.kind]}, stamped in ${f.from}. `), tag(N.MEMO[f.kind].title), button(ui.memoOpen === i ? "Not now" : "Post it", () => { ui.memoOpen = ui.memoOpen === i ? -1 : i; ctx.redraw(); })),
    note(N.MEMO[f.kind].does),
    ui.memoOpen === i ? (N.memoTargets(ctx, f.kind).length ? h("div.ofc-acts", N.memoTargets(ctx, f.kind).map((t) => button(t.label, () => { const d = N.postMemo(ctx, i, t); toast(d.text[0]!, d.ok ? "good" : "bad"); ui.memoOpen = -1; ctx.redraw(); })))
      : note("No main is open to the town yet, so there is nothing for the order to hold. It keeps in the out-tray until a resident throws the inset on Level 3.")) : null))
    : S.posted.length ? null : note("A form stamped at a department head's desk and brought out lands here."),
  S.posted.length ? [h("div.ofc-lab", "Posted"), S.posted.slice(-4).map((m) => h("div", { style: { font: "12.5px var(--mono)", marginBottom: "4px" } }, `${N.MEMO[m.kind].title}: ${m.target} (${ctx.when(m.shift)}).`, m.seen ? h("div", m.seen) : null))] : null);
}
/** The pending files and the Minutes: the town's papers. */
function townPapers(ctx: Ctx): HTMLElement {
  const pl = ctx.state.player, open = N.openTonight(ctx), mn = N.minutes(ctx), bf = N.floors(ctx)[4]!;
  return h("div", panel("Pending files", note("Unfinished business of clerks no longer with the Company. A closed file puts up a plaque in town and releases one article for the mantelpiece."),
    h("div.ofc-line", "A record: any paper brought out of the department named, up a tube or by the lift, a form too. A stamp: a seal finished there with all it asks for and your name on it, never one sawn or forced."),
    N.fileStatus(ctx).map((f) => h("div", { style: { marginBottom: "8px" } },
      h("div", h("b", `${f.file.ref}. ${f.file.title}. `), f.closed ? tag("closed", "good") : tag("pending")),
      h("div", { style: { font: "12.5px var(--mono)" } }, f.file.body),
      f.needs.map((n) => h("div", { style: { font: "12.5px var(--mono)" } }, `${n.have ? "[x]" : "[ ]"} ${n.text}${n.have ? (n.by ? `: ${n.by === pl.name ? "yours" : n.by}` : "") : n.tonight ? ": open this week" : ": not open this week"}`)),
      f.closed ? h("div", { style: { font: "12.5px var(--mono)" } }, `Plaque: ${f.file.plaque}`) : null))),
  panel("The Minutes", note(`The Minutes of the last Board were left a folio to a department: room 5 of each, in the desks. Brought out by the tube or the lift, a folio is the town's. With all ${N.MINUTES.length} in, the Board floor opens without waiting for the Audit.`),
    N.MINUTES.map((id) => { const got = mn.have.find((x) => x.dept.id === id), d = N.deptById(id);
      return h("div", { style: { font: "12.5px var(--mono)" } }, `${got ? "[x]" : "[ ]"} ${d.name}, ${d.floor.toLowerCase()}${got ? `: ${got.who === pl.name ? "yours" : got.who}` : open.some((o) => o.id === id) ? ": open this week" : ""}`); }),
    h("div", { style: { font: "12.5px var(--mono)", marginTop: "6px" } }, bf.open ? `The Board floor is open. ${N.resolutionLine(ctx)}` : `${mn.have.length} of ${N.MINUTES.length} in. The Board floor is shut.`)));
}
/** Other callers' visits, your own, and what the Offices have put on your mantelpiece. */
function otherVisits(ctx: Ctx): HTMLElement {
  const S = N.sl(ctx), pl = ctx.state.player, mine = pl.articles.filter((a) => a.id.startsWith("ofc-"));
  return h("div", panel("Other visits", S.callers.length ? S.callers.slice(-6).reverse().map((c) => h("div", { style: { font: "12.5px var(--mono)", marginBottom: "4px" } }, `${ctx.when(c.shift).split(", ").slice(1).join(", ")}: ${c.text}`)) : note("Nobody else has called yet. A neighbour who looks in at night may call, a clerk most times, and each visit is listed here.")),
    S.history.length ? panel("Your visits", h("div.tbl-wrap.ofc-visits", table(["When", "Brought out", "Cost"], S.history.slice(-6).reverse().map((v) => [
      h("div", h("div", ctx.when(v.shift).split(", ").slice(1).join(", ")), h("div", N.deptById(v.dept).name)),
      h("div", h("div", `${v.credits ?? 0} cr`), h("div", `${v.tape ?? 0} tape, ${v.kept ?? 0} kept`)),
      h("div", h("div", `${v.charge} charge`), v.shownOut ? tag("shown out", "bad") : tag("walked out", "good"))])))) : null,
    mine.length ? panel("On the mantelpiece, from the Offices", note("Articles are kept, through the Audit as well. The hatch buys paper, not articles."), mine.slice(-8).map((a) => h("div", { style: { font: "12.5px var(--mono)", marginBottom: "3px" } }, a.docket))) : null);
}

// ---- after: the debrief

/**
 * The gatehouse docket, on one window: the fixed line with the press that signs it, the haul reckoned line by line on the docket
 * (a running sum beside each, the stamp landing last), what it paid and cost beside it, and the rest (another time, the town's
 * papers, the night book) folded or in a drawer.
 */
let debriefDrawer = false;
function debrief(el: HTMLElement, ctx: Ctx, d: N.Debrief): void | (() => void) {
  const S = N.sl(ctx), dept = N.deptById(d.dept), kept = d.items.filter((it) => it.fate === "kept").length;
  const when = d.shift === ctx.state.clock.shift ? "the visit you have just made" : `your visit of ${ctx.when(d.shift).split(", ").slice(1).join(", ")}`;
  const sign = () => { S.debrief = null; debriefDrawer = false; ctx.redraw(); };
  const signBtn = button("Sign the docket and go to the briefing sheet", sign, { tone: "go", title: "Sign it, and the next briefing sheet is issued." });
  const tabs = h("div.ofc-tabs", h(`button.ofc-tab${debriefDrawer ? ".on" : ""}`, { type: "button", onclick: () => { debriefDrawer = !debriefDrawer; ctx.redraw(); } }, "Night book"));
  const head = `GATEHOUSE DOCKET: ${dept.name}. ${d.shownOut ? "You were shown out." : "You walked out."} Read it, then sign it to go on.`;
  const status = h("div.ofc-status.brief", h("div.st-top", h(`div.st-stage${d.shownOut ? ".bad" : ""}`, { "data-stage": "debrief", title: head }, head), signBtn, tabs),
    h("div.st-line", `This is the gatehouse docket for ${when}. The next briefing sheet is issued when it is signed.`));
  // The haul is reckoned line by line, the running total beside each, and the docket stamped when the sum is done.
  const sheet = h("div.ofc-sheet.docket");
  sheet.append(h("h3", `Gatehouse docket: ${dept.name}`, h("span.stamp", d.shownOut ? "SHOWN OUT" : "PASSED OUT")),
    h("div", `${ctx.when(d.shift)}. You ${d.shownOut ? "were " : ""}${d.how}. ${d.shownOut ? "Wage packets and what went up the tube are yours. What you carried stayed in the building." : "Everything you carried is yours."}`));
  let run = 0;
  const rows = d.items.map((it) => { if (it.fate === "sold") run += it.value; return h("tr.rk", h("td", it.name), h("td", it.via === "tube" ? "up the tube" : "walked out"), h("td", it.fate === "sold" ? "bought in at the hatch" : it.fate === "kept" ? "to your mantelpiece" : "to your out-tray"), h("td.num", it.fate === "sold" ? String(it.value) : ""), h("td.num.run", it.fate === "sold" ? `${run}` : "")); });
  if (d.wages) { run += d.wages; rows.push(h("tr.rk", h("td", "wage packets"), h("td", "paid on the seal"), h("td", "credited"), h("td.num", String(d.wages)), h("td.num.run", `${run}`))); }
  const first = ui.reckoned !== d.shift;
  if (first) { ui.reckoned = d.shift; ui.reckonAt = performance.now(); }
  const gone = (performance.now() - ui.reckonAt) / 1000;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || /[?&]still=1/.test(location.search) || gone > 0.45 * (rows.length + 2) + 1;
  rows.forEach((r, i) => r.style.setProperty("--i", String(i)));
  sheet.style.setProperty("--gone", `${gone.toFixed(2)}s`);
  const total = h("tr.rk.total", h("th", "Total"), h("th"), h("th"), h("th.num", `${d.credits} cr`), h("th"));
  total.style.setProperty("--i", String(rows.length));
  sheet.append(h("h4", "Brought out"), d.items.length || d.wages ? h("div.rk-wrap", h(`table.reckon${still ? ".still" : ""}`, h("thead", h("tr", h("th", "Article"), h("th", "How"), h("th", "Disposal"), h("th.num", "Credited"), h("th.num", "So far"))), h("tbody", rows, total))) : h("div", "Nothing."));
  const stampEl = sheet.querySelector<HTMLElement>(".stamp");
  if (stampEl && !still) { stampEl.classList.add("late"); stampEl.style.setProperty("--i", String(rows.length + 1)); }
  if (!still && first) {
    rows.forEach((r, i) => { if (r.querySelector(".run")?.textContent) sfx("brass", { delay: 0.45 * i + 0.2, gain: 0.5 }); });
    sfx("stamp", { delay: 0.45 * (rows.length + 1) + 0.1, gain: 0.8 });
  }
  sheet.append(h("h4", "What it paid"),
    h("div", `${N.homeText({ credits: d.credits, tape: d.tape, kept })}.` + (d.memos.length ? ` ${E.num(d.memos.length, "stamped form")} in the out-tray.` : "")),
    ...d.register.map((r) => h("div", `Entered in the Register: ${r}.`)),
    h("h4", "What it cost"),
    h("div", `${d.charge} charge: ${E.CH_IN} to clock in, the rest on rooms and further turns. Time card: ${E.num(d.turns, "box")} on turns, ${d.walks} on walking, ${d.boxesLeft} unused. Your machine came in with you, so the box on your day sheet for the next whistle went with the visit.`));
  // Beside it: what the second signature did, what each took, what was left, and the rest folded.
  const side: (HTMLElement | null)[] = [];
  const sec = (title: string, ...kids: (HTMLElement | string | null)[]) => h("div.ofc-r-sec", h("div.hd", h("span", title)), ...kids);
  if (d.two) side.push(sec("Two signatures", h("div", d.two)));
  const pt = d.partner;
  if (pt && pt.credits !== undefined) side.push(sec("What each of you took",
    h("div", `You: ${N.homeText({ credits: d.credits, tape: d.tape, kept })}.`),
    h("div", `${pt.name}: ${pt.how ?? "left"}, with ${N.homeText({ credits: pt.credits, tape: pt.tape ?? 0, kept: pt.kept ?? 0 })}, into ${pt.name}'s own purse and onto ${pt.name}'s own mantelpiece.`
      + (pt.items?.length ? ` Brought out: ${pt.items.join(", ")}.` : "") + (pt.share ? ` Of that, ${pt.share} cr was ${pt.name}'s share of the wage packets.` : "")
      + ` ${pt.name}'s card shows ${pt.charge ?? 0} charge, ${pt.name}'s own tally: none of it was yours.`)));
  if (d.memos.length) side.push(sec("To post", ...d.memos.map((k) => h("div", `${E.FORMS[k]} is in your out-tray. ${N.MEMO[k].title}: ${N.MEMO[k].does} ${N.MEMO_WHERE[k]} Post it from the out-tray on the briefing sheet: it goes on every board under your Branch, once.`))));
  if (d.fell.length) side.push(sec("Left on the floor", h("div", d.fell.map((a) => `${a.name} (${E.cr(a.value)})`).join(", ") + `: ${E.cr(d.fell.reduce((n, a) => n + a.value, 0))} that stayed behind.`)));
  if (d.put?.length) side.push(sec("Put down to make room", h("div", d.put.map((a) => `${a.name} (${E.cr(a.value)})`).join(", ") + ": left in the building by choice, for what was worth more.")));
  const folds: HTMLElement[] = [];
  if (d.advice?.length) folds.push(keptFold(`Another time: ${E.num(d.advice.length, "note")}`, d.advice.map((a, i) => h("div", `${i + 1}. ${a}`))));
  if (d.files?.length) folds.push(keptFold("The town's papers", d.files.map((a) => h("div", a))));
  if (folds.length) side.push(h("div.ofc-folded.ofc-dark", folds));
  const drawerEl = debriefDrawer ? h("div.ofc-drawer.brief", { role: "dialog", "aria-label": "The night book" }, h("div.dr-h", h("span", "THE NIGHT BOOK"), button("Close", () => { debriefDrawer = false; ctx.redraw(); }, { title: "Esc" })), h("div.dr-b", logPanel(S.log))) : null;
  const night = h("div.ofc-night.ofc-brief.ofc-debrief", status, h("div.ofc-main", h("div.ofc-left.brief.dk", sheet), h("div.ofc-right.brief", side), drawerEl));
  el.append(night);
  night.style.setProperty("--ofc-top", `${Math.round(night.getBoundingClientRect().top + window.scrollY)}px`);
  const onKey = (e: KeyboardEvent) => {
    const tg = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (tg && /INPUT|TEXTAREA|SELECT|BUTTON/.test(tg.tagName)) || document.querySelector(".modal-wrap")) return;
    // No key signs it: an Enter left over from the last turn must not sign a docket nobody has read.
    if (e.key === "Escape" && debriefDrawer) { debriefDrawer = false; e.preventDefault(); ctx.redraw(); }
  };
  document.addEventListener("keydown", onKey);
  return () => document.removeEventListener("keydown", onKey);
}

/** The demo visit's key for the draft, so that what a demo pencils is kept by the screen. */
const demoKey = (ctx: Ctx, p: Person): string => `${N.sl(ctx).night!.shift}:${p.room}:${p.turns}:${p.walks}:${p.overWalks}`;
/**
 * `#offices/stage-demo`: the demo visit a few turns in, the watchman gone on along his round, with the careful visitor's turn
 * pencilled for two beats and, on the third, a stand in the path of a Company machine, so that the harm shows. `play`: the same,
 * and the turn plays by itself after a second (`#offices/play-demo`).
 */
function stageDemo(ctx: Ctx, play: boolean): void {
  const S = N.sl(ctx);
  N.demo(ctx);
  const p0 = N.me(ctx);
  if (!p0 || !S.night) return;
  const s = S.night.visit, room = s.rooms[p0.room]!;
  s.watch = 4; s.dir = 1; s.divert = null;
  E.postRounds(s);
  ui.draftKey = demoKey(ctx, p0);
  let adv: ReturnType<typeof advise> = null;
  try { adv = advise(s, p0); } catch { adv = null; }
  const me: (E.Act | null)[] = adv ? [adv.plan.me[0]!, adv.plan.me[1]!, null] : [["operate", "time clock"], ["search", "director's desk"], null];
  // The third beat: stand where a knocking machine's known round puts it on beat 3, if there is such a spot.
  const knocker = E.liveMachines(room).find((m) => m.kind === "knock" && E.knownRound(s, p0.room, m)[2] !== null);
  me[2] = knocker ? ["stay", room.spots[E.knownRound(s, p0.room, knocker)[2]!]!] : ["hide", room.cover[0]?.name ?? null];
  ui.draft = { me, bot: adv?.plan.bot ? [...adv.plan.bot] as E.BotAct : null, botBeat: null };
  ui.sel = 2;
  ui.autoplay = play;
}
let ofcDefined = false;
let ofcMounts = 0;
export function mountOffices(host: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  const done = mountOfficesIn(host, ctx, sub);
  const mine = ++ofcMounts;
  return () => {
    done?.();
    // Leaving the Offices for another place (the shell sets the address before it draws the next one): the night's bed
    // stops here. A redraw of the Offices keeps it.
    if (ofcMounts === mine && !/^#?offices(\/|$)/.test(location.hash)) ambience(null, { fade: 1.2 });
  };
}
function mountOfficesIn(host: HTMLElement, ctx: Ctx, sub?: string): void | (() => void) {
  style();
  if (!ofcDefined && typeof window !== "undefined") {
    // A small read-only handle for scripts and the follower: the stage of play, whether a turn is being played out, the beat.
    ofcDefined = true;
    Object.defineProperty(window, "__ofc", { configurable: true, get: () => Object.freeze({ stage: ui.stage, playing: ui.playing, beat: ui.beat, seq: N.lastPlay?.seq ?? 0, shown: ui.shown }) });
  }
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
    if (p0) { ui.draftKey = demoKey(ctx, p0); ui.draft = { me: [["operate", "time clock"], ["sign", "strongroom"], ["search", "director's desk"]], bot: [1, "hold", "floor polisher"], botBeat: null }; ui.sel = 2; }
  }
  if (sub === "demo" && demoOk && !S.inside) {
    N.demo(ctx);
    const p0 = N.me(ctx);
    if (p0) {
      const room = S.night!.visit.rooms[p0.room]!;
      ui.draftKey = demoKey(ctx, p0);
      ui.draft = { me: [["operate", "time clock"], ["search", "director's desk"], ["hide", room.cover[0]?.name ?? null]], bot: [1, "hold", "floor polisher"], botBeat: null };
      ui.sel = 2;
    }
  }
  if ((sub === "stage-demo" || sub === "play-demo") && demoOk && !S.inside) stageDemo(ctx, sub === "play-demo");
  // A turn that ended the visit (shown out) is still played out before the docket.
  const lp = N.lastPlay;
  if (lp && lp.kind === "turn" && ui.pending === lp.seq && ui.shown !== lp.seq && !N.me(ctx)) return mountPlay(el, ctx, lp, () => { ui.shown = lp.seq; ui.pending = 0; ctx.redraw(); });
  const p = N.me(ctx);
  if (p && S.night) return visitScreen(el, ctx, S.night.visit, p);
  ui.stage = S.debrief ? "debrief" : "briefing"; ui.playing = false; ui.beat = null;
  if (!p) resetDraft();
  if (S.debrief) return debrief(el, ctx, S.debrief);
  return briefing(el, ctx, sub);
}
