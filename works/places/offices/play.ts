/**
 * The Offices: a turn played, shown happening. Beat by beat from the trace the rules filled (model.ts, Trace): the figures walk
 * to their bays and the Company's machines roll their rounds, each act plays at its thing, each outcome is stamped on a slip
 * just above whoever or whatever it concerns, with its sound; one caption a beat, held, says the beat's chief event in words;
 * what you carry changes as it does, and the time card punches its box. A beat with something in it holds about two seconds,
 * an empty one half a second. When the next beat starts, the last beat's slips go down into their beat card.
 *
 * Space holds the show (and lets it go again), the right arrow steps on a beat, Escape skips to the end; nothing else does. With
 * reduced motion, or ?still=1, the end comes at once. The screen keeps the visit's shape exactly, so that nothing moves when the
 * show begins or ends. Touches the DOM.
 */
import type { Ctx } from "../../core/types";
import { h } from "../../ui/kit";
import { sfx } from "../../sound";
import * as E from "./model";
import type { Person, TraceBeat, TraceEv, Visit } from "./model";
import * as N from "./night";
import { LOOK, slipSmall, toneOf, findCr, type Tone } from "./events";
import { caption } from "./words";
import { DOOR, sv } from "./draw";
import { BACK, bayW, bayX, buildStage, figure, fitStage, FRONT, H, lampPool, placeAt, pctY, preloadFigs, setTorch, torchCone, W, type Fig, type Stage } from "./stage";
import { BADGE, corridor, corridorLeft, eventLine, roleX, statusBar, tenderX, unitLabel, unstackLabels } from "./scene";
import { drawerTabs, fitCap } from "./visit";
import { ui } from "./ui";
import { logClass } from "./panels";

const BEAT_MS = 2000, EMPTY_MS = 520, QUIET_MS = 340, MOVE_MS = 430;

/** Where an event's slip goes: just above the person, the machine or the thing it concerns. */
function anchor(st: Stage, e: TraceEv, figs: Map<string, Fig>, you: string): { x: number; y: number } {
  const look = LOOK[e.k], n = st.n;
  const who = e.who ? (e.who === you ? figs.get("you") : figs.get("mate")) : null;
  const above = (f: Fig, extra: number) => ({ x: f.x, y: f.y - f.ht - extra });
  if (look.at === "door") return { x: bayX(n, n - 1) + bayW(n) * 0.22, y: BACK - DOOR - 10 };
  if (look.at === "machine" && e.machine) { const f = figs.get(`m:${e.machine}`); if (f) return above(f, 54); }
  if (look.at === "thing" && e.thing) { const t = st.things.find((x) => x.name === e.thing); if (t) return { x: t.x, y: t.top - 10 }; }
  if (who) return above(who, 30);
  if (e.spot !== undefined && e.spot !== null) return { x: bayX(n, Math.min(n - 1, Math.max(0, e.spot))), y: BACK - 60 };
  return { x: W / 2, y: BACK - 60 };
}
/** The turn in a line: what was gained and lost, what opened, harm, and where the watchman went. Functional, the screen's own. */
export function digest(lp: N.LastPlay, turn: number): string {
  const tr = lp.trace, all = [...tr.pre, ...tr.beats.flatMap((b) => b.ev), ...tr.post], mine = (e: TraceEv) => !e.who || e.who === lp.you;
  const got = all.filter((e) => mine(e) && (e.k === "pick.pocket" || e.k === "pick.hand" || e.k === "pick.tender" || e.k === "carry.ok" || e.k === "pick.key"));
  const crs = got.reduce((a, e) => a + findCr(e), 0);
  const bits: string[] = [];
  if (got.length) bits.push(`gained ${got.map((e) => (e.k === "pick.key" ? `the key to room ${e.room}` : e.thing)).join(", ")}${crs ? ` (${crs} cr at the hatch)` : ""}`);
  const lost = all.filter((e) => mine(e) && (e.k === "take.paper" || e.k === "pick.floor" || (e.k === "knock.flat" && e.items?.length)));
  if (lost.length) bits.push(`lost ${lost.map((e) => (e.k === "knock.flat" ? `${e.items!.join(", ")} to the floor` : e.k === "pick.floor" ? `${e.thing} (no room, on the floor)` : e.thing)).join(", ")}`);
  for (const e of all) {
    if (e.k === "seal.open") bits.push(`the ${e.thing} is open`);
    if (e.k === "seal.wage" && e.n) bits.push(`a wage packet paid ${e.n} cr to each name`);
    if (e.k === "door.gave" || e.k === "saw.door") bits.push("the far door is open");
    if (e.k === "knock.flat" && mine(e)) bits.push(`knocked flat by the ${e.machine}`);
    if (e.k === "shut.blocked" && mine(e)) bits.push(`blocked by the ${e.machine}`);
    if ((e.k === "caught.torch" || e.k === "caught.cover" || e.k === "overtime.caught") && mine(e)) bits.push("shown out by the watchman");
    if (e.k === "lift.ok") bits.push("a pass key on the ring");
    if (e.k === "read.ok") bits.push(`the ${e.machine}'s round read`);
    if (e.k === "clock.punched" && mine(e)) bits.push("the clock punched");
    if ((e.k === "sign.ok" || e.k === "stamp.ok" || e.k === "stamp.counter") && mine(e)) bits.push(`${e.k === "sign.ok" ? "signed" : "stamped"} the ${e.thing}`);
    if (e.k === "memo.ok") bits.push(`stamped the ${e.thing}: a memo`);
    if (e.k === "noise.coming") bits.push("the noise brings the watchman");
    if (e.k === "hide.in" && mine(e)) bits.push(`in cover in the ${e.thing ?? "cover"}`);
  }
  const wm = tr.watchTo !== tr.watchFrom ? `The watchman walked on to room ${tr.watchTo}.` : "";
  const uniq = [...new Set(bits)];
  return `Turn ${turn}: ${uniq.length ? uniq.join("; ") : "nothing gained, nothing lost"}.${wm ? ` ${wm}` : ""}`;
}
const RANK: Record<Tone, number> = { bad: 0, good: 1, warn: 2, plain: 3 };
/** The one event a beat's caption is about: what went wrong first, then what was found, then the rest; yours before a partner's. */
function chief(b: TraceBeat, you: string): TraceEv | null {
  const evs = b.ev.filter((e) => e.k !== "machine.rough" && LOOK[e.k].slip(e));
  if (!evs.length) return null;
  return [...evs].sort((a, c) => RANK[toneOf(a)] - RANK[toneOf(c)] || Number(!!a.who && a.who !== you) - Number(!!c.who && c.who !== you))[0]!;
}
const sentence = (s: string): string => { const t = s.toLowerCase().replace(/^(.)/, (m) => m.toUpperCase()); return /[.]$/.test(t) ? t : `${t}.`; };

export function mountPlay(el: HTMLElement, ctx: Ctx, lp: N.LastPlay, done: () => void): () => void {
  const tr = lp.trace, before: Visit = lp.before, idx = tr.room, room = before.rooms[idx]!, n = room.spots.length;
  const p: Person = before.people.find((x) => x.name === lp.you)!, q = lp.mate ? before.people.find((x) => x.name === lp.mate) ?? null : null;
  const turn = p.turns + 1, line = digest(lp, turn);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || /[?&]still=1/.test(location.search);
  ui.playing = true; ui.stage = "playing"; ui.beat = null; ui.playT0 = performance.now();

  // ---- the same screen as the visit, with the stage playing
  const st = buildStage(before, idx, { wet: !!before.wet?.includes(idx) });
  const machines = tr.beats[0]?.machines.map((m) => m.name) ?? [];
  preloadFigs(p.tender.name, q?.tender.name ?? null, machines);
  const figs = new Map<string, Fig>();
  const start = (name: string) => tr.start[name] ?? { spot: 0, cover: null };
  const you = figure(st, "you", "you", "YOU"), s0 = start(p.name);
  you.set(roleX(n, s0.spot, "you"), s0.cover ? "hide" : "stand");
  if (s0.cover) you.show(true, true);
  figs.set("you", you);
  const tn = figure(st, "tender", p.tender.name, null);
  tn.set(tenderX(n, you.x));
  figs.set("tender", tn);
  you.g.prepend(sv("ellipse", { cx: 20, cy: -70, rx: 150, ry: 135, fill: "url(#stg-lamp)", class: "lamp" }));
  if (q && tr.start[q.name]) {
    const m = figure(st, "mate", "mate", q.name.split(" ")[0]!.toUpperCase()), sq = start(q.name);
    m.set(roleX(n, sq.spot, "mate"), sq.cover ? "hide" : "stand");
    if (sq.cover) m.show(true, true);
    figs.set("mate", m);
    const mt = figure(st, "tender", q.tender.name, null);
    mt.set(tenderX(n, m.x));
    figs.set("mtender", mt);
  }
  const startAt = new Map<string, number>();
  for (const [i, name] of machines.entries()) {
    const m = E.liveMachines(room).find((x) => x.name === name);
    if (!m) continue;
    const f = figure(st, "machine", name, unitLabel(name), { badge: BADGE[m.kind], badgeCls: `b-${m.kind}` });
    // Each unit starts where it stood as the turn began: its first beat's spot, unless it was held or running rough.
    const sp = tr.beats[0]?.machines.find((x) => x.name === name)?.spot ?? 0;
    f.set(roleX(n, sp, i ? "m1" : "m0"));
    startAt.set(name, sp);
    figs.set(`m:${name}`, f);
  }
  let torch: SVGElement | null = null;
  const wmIn = tr.beats[0] ? tr.beats[0].torch0 !== null : false;
  if (wmIn) {
    const w = figure(st, "watchman", "watchman", "WATCHMAN");
    w.set(roleX(n, tr.beats[0]!.torch0!, "watchman"));
    figs.set("watchman", w);
    torch = torchCone(st, w.x, tr.beats[0]!.torch0, "live");
  }
  lampPool(st, W / 2, 0);

  const hint = "Space holds it, the right arrow steps a beat, Esc skips to the end.";
  const status = statusBar(`PLAYING TURN ${turn}: watch it happen.`, "playing", [h("b", "ROOM"), `${idx}, the ${room.name}.  `, hint], null, drawerTabs(null, () => undefined, false, true), "playing");
  const headEl = status.querySelector<HTMLElement>(".st-stage")!;
  const cap = h("div.stg-cap.playing");
  const beatBig = h("div.stg-beat");
  st.root.append(beatBig);
  const cards = [0, 1, 2].map((c) => h("div.tk.play", { "data-beat": String(c) }, h("div.tk-h", h("b", `BEAT ${c + 1}`), h("span.tk-key", "to come")), h("div.tk-out")));
  const track = h("div.ofc-track", cards);
  // Your card as it stood, its box for this turn to be punched; what you carry, as it changes.
  const S = N.sl(ctx), card = S.night?.card ?? "", boxesBefore = p.boxes, used = card.length - (card.endsWith("T") && lp.kind === "turn" ? 1 : 0);
  const boxes = Array.from({ length: used + boxesBefore }, (_, i) => h(`div.ofc-box${i < used ? `.${card[i] === "T" ? "t" : "w"}` : ""}`, i < used ? card[i]! : ""));
  const cardEl = h("div.ofc-r-sec.cardsec", h("div.ofc-card", boxes, h("span.ofc-cost", h("b.ofc-yourcard", "YOUR TIME CARD "), `${boxesBefore} left`)));
  const carryBody = h("div.pl-carry");
  const showCarry = (c: E.TraceCarry | undefined, flash: string[] = []) => {
    const cc = c ?? { hands: p.hands.map((a) => a.name), pockets: p.pockets.map((a) => a.name), load: p.tender.load.map((a) => a.name), boxes: p.boxes };
    const row = (lab: string, xs: string[], cap2: number) => h("div.it", h("span.lab.w", `${lab} ${xs.length}/${cap2}`), h("span.nm", xs.length ? xs.map((x, i) => [i ? ", " : "", flash.includes(x) ? h("b.new", x) : x]) : "empty"));
    carryBody.replaceChildren(row("Hands", cc.hands, E.HANDS), row("Pockets", cc.pockets, E.POCKETS), row(p.tender.name, cc.load, p.tender.frame));
  };
  showCarry(undefined);
  // The panel beside the show: in full the first few times, then a line.
  const watching = ui.watched < 3 ? h("div.ofc-watching", h("b", "TURN BEING PLAYED"), h("div", "Three beats, one after another. The slips over the room say what came of each act, and go down into the beat cards as the next beat starts."), h("div.adv-why", hint))
    : h("div.ofc-watching.short", h("b", "TURN BEING PLAYED. "), hint);
  // The night book of this turn, written up beat by beat as the show reaches each one.
  const bookBody = h("div.ofc-log.live");
  const writeUp = (c: number) => {
    const stop = lp.lines.findIndex((l) => l.startsWith(`Beat ${c + 2}.`)), upto = c >= 2 || stop < 0 ? lp.lines.length : stop;
    if (bookBody.childElementCount >= upto) return;
    for (const l of lp.lines.slice(bookBody.childElementCount, upto)) { const k = logClass(l); bookBody.append(h(`div${k ? `.${k}` : ""}.fresh`, l)); }
    bookBody.scrollTop = bookBody.scrollHeight;
  };
  const right = h("div.ofc-right", watching, cardEl, h("div.ofc-r-sec.carry.open", h("div.hd", h("span", "What you carry")), carryBody),
    h("div.ofc-r-sec.book", h("div.hd", h("span", "The night book, this turn")), bookBody));
  // The row under the beats: in place of Play, the show's own controls.
  const holdBtn = h("button.btn.ctl", { type: "button", title: "Hold the show at the end of this beat, or let it go on. Space." }, h("span.k", "Space"), "hold");
  const stepBtn = h("button.btn.ctl", { type: "button", title: "On to the next beat now. Right arrow." }, h("span.k", "→"), "next beat");
  const skipBtn = h("button.btn.ctl", { type: "button", title: "Skip to the end of the turn. Esc." }, h("span.k", "Esc"), "skip to the end");
  const where = h("span.ofc-cost.ctl-where", `Turn ${turn}, about to begin.`);
  const ctl = h("div.ofc-playrow.ctl", holdBtn, stepBtn, skipBtn, where);
  const left = h("div.ofc-left", st.box, cap, track, ctl);
  const night = h("div.ofc-night.is-playing", { "data-own-keys": "" }, status, corridor(before, p, q, {}, () => undefined), h("div.ofc-main", left, right));
  el.append(night);
  night.style.setProperty("--ofc-top", `${Math.round(night.getBoundingClientRect().top + window.scrollY)}px`);
  requestAnimationFrame(() => { fitStage(st); unstackLabels(st); });

  // ---- the slips: just above what they concern, never on one another nor on a unit's tag; three at most on the stage
  interface Live { el: HTMLElement; beat: number }
  let live: Live[] = [];
  const tagRects = (): DOMRect[] => [...st.svg.querySelectorAll(".fig-label, .fig-badge")].map((x) => x.getBoundingClientRect());
  const retire = (sl: Live, now = false) => {
    live = live.filter((x) => x !== sl);
    const out = cards[sl.beat]!.querySelector(".tk-out")!, a = sl.el.getBoundingClientRect(), b = out.getBoundingClientRect();
    if (now || reduce || !a.width) { sl.el.remove(); return; }
    const an = sl.el.animate([{ translate: "0 0", opacity: 1, scale: "1" }, { translate: `${b.left + 30 - a.left}px ${b.top - a.top}px`, opacity: 0.1, scale: "0.55" }], { duration: 480, easing: "ease-in", fill: "forwards" });
    void an.finished.then(() => sl.el.remove(), () => sl.el.remove());
  };
  const stamp = (e: TraceEv, beat: number, tone: string) => {
    const word = LOOK[e.k].slip(e);
    if (!word) return;
    while (live.length >= 3) retire(live[0]!);
    const at = anchor(st, e, figs, lp.you), small = slipSmall(e);
    const el2 = placeAt(h(`div.slip.${tone}`, word, small ? h("small", small) : null), Math.max(80, Math.min(W - 80, at.x)), Math.max(-st.top + 30, at.y), "-50%, -100%");
    st.over.append(el2);
    // Up, clear of every slip on the stage and every unit's tag.
    const blocks = [...live.map((x) => x.el.getBoundingClientRect()), ...tagRects()];
    for (let guard = 0; guard < 10; guard++) {
      const r = el2.getBoundingClientRect(), hit = blocks.find((d) => r.left < d.right + 3 && r.right > d.left - 3 && r.top < d.bottom + 2 && r.bottom > d.top - 2);
      if (!hit || !st.k) break;
      const y = (parseFloat(el2.style.top) / 100) * H - (r.bottom - hit.top + 4) / st.k;
      if (y < -st.top + 24) { el2.style.top = pctY(-st.top + 24); break; }
      el2.style.top = pctY(y);
    }
    live.push({ el: el2, beat });
  };
  const fx = (kind: string, x: number) => {
    const y = FRONT - 110;
    if (kind === "paper") { const g = sv("g", { class: "fx-paper", transform: `translate(${x} ${y})` }, sv("rect", { x: -9, y: -12, width: 18, height: 24, fill: "#e9e2cf", stroke: "#211d15" }), sv("path", { d: "M-5 -5 h10 M-5 0 h10 M-5 5 h7", stroke: "#4a4334" })); st.layers.fx.append(g); }
    else if (kind === "stamp") { const g = sv("g", { class: "fx-stamp", transform: `translate(${x} ${y})` }, sv("rect", { x: -8, y: -30, width: 16, height: 22, fill: "#3a4442", stroke: "#050c0a" }), sv("rect", { x: -14, y: -8, width: 28, height: 8, fill: "#050c0a" })); st.layers.fx.append(g); }
    else if (kind === "spark") { const g = sv("g", { class: "fx-spark", transform: `translate(${x} ${y + 30})` }, [0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => sv("line", { x1: 0, y1: 0, x2: Math.cos((a * Math.PI) / 180) * 26, y2: Math.sin((a * Math.PI) / 180) * 26, stroke: "#fbe3a6", "stroke-width": 2.5 }))); st.layers.fx.append(g); }
    else if (kind === "flash") { const g = sv("ellipse", { class: "fx-flash", cx: x, cy: FRONT - 80, rx: 90, ry: 110, fill: "#fffbe8" }); st.layers.fx.append(g); }
    else if (kind === "pulse" || kind === "punch" || kind === "key") { const g = sv("circle", { class: `fx-pulse ${kind}`, cx: x, cy: y, r: 14 }); st.layers.fx.append(g); }
    else if (kind === "shake") { const t = st.svg.querySelectorAll<SVGGElement>(".thing"); let best: SVGGElement | null = null, d = 1e9; for (const g of t) { const m = /translate\(([-\d.]+)/.exec(g.getAttribute("transform") ?? ""); const dx = m ? Math.abs(Number(m[1]) - x) : 1e9; if (dx < d) { d = dx; best = g; } } best?.animate([{ translate: "0 0" }, { translate: "-4px 0" }, { translate: "4px 0" }, { translate: "0 0" }], { duration: 260, iterations: 2 }); }
  };

  // ---- the show as beats: each beat's steps run on timers; holding waits at the end of a beat; stepping runs the rest now
  let finished = false, held = false, waiting: (() => void) | null = null;
  let steps: { t: number; f: () => void; ran: boolean; id: number }[] = [], endId = 0, advance: (() => void) | null = null;
  const allQuiet = tr.beats.every((b) => !b.ev.some((e) => e.k !== "machine.rough" && LOOK[e.k].slip(e)));
  const atEnd = (go: () => void) => { if (held) { waiting = go; where.textContent = `${(where.textContent ?? "").replace(/ HELD\.?$/, "")} HELD.`; } else go(); };
  /** Run a beat's steps on their timers; at the end go on to `next`, or wait there while the show is held. */
  const run = (list: { at: number; f: () => void }[], next: () => void) => {
    advance = next;
    steps = list.map((x) => ({ t: x.at, f: x.f, ran: false, id: 0 }));
    for (const s2 of steps) s2.id = window.setTimeout(() => { if (finished || s2.ran) return; s2.ran = true; s2.f(); }, s2.t);
    endId = window.setTimeout(() => { if (finished || !advance) return; steps = []; const nx = advance; advance = null; atEnd(nx); }, Math.max(0, ...list.map((x) => x.at)) + 1);
  };
  /** Step: what is left of this beat runs at once and the next begins, held or not. */
  const stepOn = () => {
    if (finished) return;
    if (waiting) { const go = waiting; waiting = null; go(); return; }
    if (!advance) return;
    const rest = steps.filter((x) => !x.ran);
    for (const s2 of steps) clearTimeout(s2.id);
    clearTimeout(endId); steps = [];
    for (const s2 of rest) { s2.ran = true; s2.f(); }
    const nx = advance; advance = null; nx();
  };
  const setHead = (t: string) => { headEl.textContent = t; headEl.title = t; };

  const beat = (c: number) => {
    const b = tr.beats[c];
    if (!b) { post(); return; }
    ui.beat = c;
    const evs = b.ev.filter((e) => e.k !== "machine.rough" || true);
    const shown = evs.filter((e) => LOOK[e.k].slip(e) || e.k === "machine.rough");
    const span = !shown.length ? (allQuiet ? QUIET_MS : EMPTY_MS) : BEAT_MS;
    const gap = shown.length ? Math.min(380, (span - MOVE_MS - 500) / Math.max(1, shown.length)) : 0;
    const main = chief(b, lp.you);
    const list: { at: number; f: () => void }[] = [];
    list.push({ at: 0, f: () => {
      setHead(`PLAYING TURN ${turn}: BEAT ${c + 1} OF 3`);
      writeUp(c - 1);
      where.textContent = `Beat ${c + 1} of 3.`;
      cards.forEach((k, i) => { k.classList.toggle("sel", i === c); k.querySelector(".tk-key")!.textContent = i < c ? "done" : i === c ? "now" : "to come"; });
      // The last beat's slips go down into their card.
      for (const sl of [...live]) retire(sl);
      beatBig.replaceChildren(h("b", `BEAT ${c + 1}`), h("span", " OF 3"));
      beatBig.classList.remove("on"); void beatBig.offsetWidth; beatBig.classList.add("on");
      sfx("ui-tick", { gain: 0.5 });
      cap.replaceChildren(shown.length ? h("span.wait", " ") : h("span.fresh", `Beat ${c + 1}: nothing comes of it.`));
      // The machines roll to their spots; the people walk to theirs; his torch swings.
      b.machines.forEach((m, i) => {
        const f = figs.get(`m:${m.name}`);
        if (!f) return;
        if (m.spot !== null && !m.held) { const x = roleX(n, m.spot, i ? "m1" : "m0"); if (Math.abs(x - f.x) > 2) { sfx("machine-roll", { gain: 0.35 }); void f.move(x, MOVE_MS); } }
        f.g.classList.toggle("held", m.held);
        f.g.classList.toggle("rough", m.off);
      });
      for (const pp of b.people) {
        const f = pp.you ? figs.get("you") : figs.get("mate"), ft = pp.you ? figs.get("tender") : figs.get("mtender");
        if (!f) continue;
        const role = pp.you ? "you" : "mate", x = roleX(n, pp.spot, role);
        const moving = Math.abs(x - f.x) > 2;
        if (moving) { sfx(before.wet?.includes(idx) ? "step-wet" : "step", { gain: 0.45 }); sfx("step", { gain: 0.35, delay: 0.22 }); }
        void f.move(x, MOVE_MS, moving ? "walk" : undefined).then(() => {
          if (pp.out || finished) return;
          f.pose(pp.cover ? "hide" : ["search", "read", "stamp", "sign", "operate", "take", "memo", "feed", "shoulder"].includes(pp.verb) ? "reach" : "stand");
          f.show(true, !!pp.cover);
        });
        if (ft) {
          let tx = tenderX(n, x);
          if (pp.bot && pp.bot[1] === "hold") { const m = b.machines.find((x2) => x2.name === pp.bot![2]); if (m && m.spot !== null) tx = roleX(n, m.spot, "m0") - bayW(n) * 0.36; }
          if (pp.bot && pp.bot[2] === "door") tx = bayX(n, n - 1) + bayW(n) * 0.3;
          void ft.move(tx, MOVE_MS + 80);
        }
      }
      if (torch && b.torch0 !== null) { const w = figs.get("watchman")!; void w.move(roleX(n, b.torch0, "watchman"), MOVE_MS, "walk").then(() => w.pose("stand")); setTorch(st, torch, roleX(n, b.torch0, "watchman"), b.torch0); }
    } });
    list.push({ at: MOVE_MS + 40, f: () => unstackLabels(st) });
    // The beat's events, one after another: a slip, a sound, the act's effect; the caption for the chief one, held to the end.
    shown.forEach((e, i) => list.push({ at: MOVE_MS + 80 + i * gap, f: () => {
      const look = LOOK[e.k], at = anchor(st, e, figs, lp.you), mate = !!e.who && e.who !== lp.you;
      if (e.k !== "machine.rough") stamp(e, c, mate ? "mate" : toneOf(e));
      for (const [k, name] of (look.sfx ?? []).entries()) sfx(name, { delay: k * 0.12, gain: 0.8 });
      if (look.fx) fx(look.fx, at.x);
      const f = e.who === lp.you ? figs.get("you") : e.who ? figs.get("mate") : null;
      if (e.k === "knock.flat" && f) f.pose("flat");
      if ((e.k === "caught.torch" || e.k === "caught.cover" || e.k === "overtime.caught") && f) f.g.classList.add("caught");
      if (e.k === "feed.ok" && e.machine) { const mf = figs.get(`m:${e.machine}`); mf?.g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: "forwards", delay: 200 }); }
      if (e.k === "hide.in" && f) f.show(true, true);
      if ((e.k === "noise.torch" || e.k === "lift.jingle") && torch) { const w = figs.get("watchman"); if (w && b.torch !== null) setTorch(st, torch, w.x, b.torch); }
      if (e === main) { const t = caption(e, lp.seq + c * 7 + i, p.tender.name) || sentence(look.slip(e)); cap.replaceChildren(h("span.fresh", t)); fitCap(cap); }
      const ln = eventLine(e, lp.you);
      if (ln && e.k !== "machine.rough") cards[c]!.querySelector(".tk-out")!.append(ln);
    } }));
    list.push({ at: Math.min(span - 20, Math.max(MOVE_MS + 120, span - 260)), f: () => {
      const c0 = b.carry[lp.you], prev = c ? tr.beats[c - 1]!.carry[lp.you] : undefined;
      const had = new Set([...(prev?.hands ?? p.hands.map((a) => a.name)), ...(prev?.pockets ?? p.pockets.map((a) => a.name)), ...(prev?.load ?? p.tender.load.map((a) => a.name))]);
      showCarry(c0, c0 ? [...c0.hands, ...c0.pockets, ...c0.load].filter((x) => !had.has(x)) : []);
      if (!cards[c]!.querySelector(".tk-ev")) cards[c]!.querySelector(".tk-out")!.append(h("span.tk-ev.plain", "nothing came of it"));
      writeUp(c);
      if (torch && b.torch !== null && b.torch !== b.torch0) { const w = figs.get("watchman"); if (w) setTorch(st, torch, w.x, b.torch); }
    } });
    list.push({ at: span, f: () => undefined });
    run(list, () => beat(c + 1));
  };
  // ---- after the beats: the tick, the time card's box, his walk on
  const post = () => {
    ui.beat = null;
    for (const sl of [...live]) retire(sl);
    const list: { at: number; f: () => void }[] = [{ at: 0, f: () => {
      setHead(`TURN ${turn} PLAYED.`);
      writeUp(3);
      where.textContent = "The turn is over.";
      beatBig.replaceChildren(); beatBig.classList.remove("on");
      cards.forEach((k) => { k.classList.remove("sel"); k.querySelector(".tk-key")!.textContent = "done"; });
      cap.replaceChildren(h("span.digest.fresh", line));
      fitCap(cap);
      for (const e of tr.post) {
        if (e.k === "watch.walk") {
          sfx("watch-step", { gain: 0.6 });
          const w = figs.get("watchman");
          if (w) { void w.move(e.room! > idx ? W + 80 : -80, 900, "walk"); if (torch) setTorch(st, torch, 0, null); }
          const mk = night.querySelector<HTMLElement>(".cr-mark.wm")?.parentElement;
          if (mk) mk.style.left = corridorLeft(e.room!);
        } else if (LOOK[e.k].slip(e)) stamp(e, 2, toneOf(e));
        for (const name of LOOK[e.k].sfx ?? []) sfx(name, { gain: 0.7 });
      }
      // The card: this turn's box punched.
      const box = boxes[used];
      if (box && lp.kind === "turn") { box.classList.add("t", "punch"); box.textContent = "T"; sfx("punch-clock", { gain: 0.5, delay: 0.1 }); }
      const lc = cardEl.querySelector(".ofc-cost");
      if (lc) lc.replaceChildren(h("b.ofc-yourcard", "YOUR TIME CARD "), `${Math.max(0, boxesBefore - 1)} left`);
    } }, { at: allQuiet ? 360 : 1400, f: () => undefined }];
    run(list, () => { ui.watched++; finish(); });
  };

  // ---- the end: the line it leaves, then the screen as it now stands
  const finish = () => {
    if (finished) return;
    finished = true;
    for (const s2 of steps) clearTimeout(s2.id);
    clearTimeout(endId);
    ui.playing = false; ui.beat = null;
    ui.rest = { seq: lp.seq, key: restKey(ctx), slips: [], digest: line, caption: "" };
    done();
  };
  const toggleHold = () => {
    held = !held;
    holdBtn.classList.toggle("on", held);
    holdBtn.lastChild!.textContent = held ? "go on" : "hold";
    if (!held && waiting) { const go = waiting; waiting = null; go(); }
    else if (held) where.textContent = `${(where.textContent ?? "").replace(/ HELD\.?$/, "")} HELD.`;
    else where.textContent = (where.textContent ?? "").replace(/ HELD\.?$/, "");
  };
  const onKey = (e: KeyboardEvent) => {
    if (finished) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(); }
    else if (e.key === " " || e.key === "Spacebar") { e.preventDefault(); e.stopPropagation(); toggleHold(); }
    else if (e.key === "ArrowRight" || e.key === ".") { e.preventDefault(); e.stopPropagation(); stepOn(); }
  };
  holdBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleHold(); });
  stepBtn.addEventListener("click", (e) => { e.stopPropagation(); stepOn(); });
  skipBtn.addEventListener("click", (e) => { e.stopPropagation(); finish(); });
  document.addEventListener("keydown", onKey, true);
  const cleanup = () => { finished = true; document.removeEventListener("keydown", onKey, true); st.dispose(); for (const s2 of steps) clearTimeout(s2.id); clearTimeout(endId); };
  if (reduce) { window.setTimeout(finish, 0); return cleanup; }
  window.setTimeout(() => { if (!finished) beat(0); }, allQuiet ? 120 : 300);
  void startAt; void H;
  return cleanup;
}
/** The draft key of the screen the play-through returns to, so that its rest is shown there and nowhere else. */
function restKey(ctx: Ctx): string {
  const S = N.sl(ctx), p = N.me(ctx);
  return p && S.night ? `${S.night.shift}:${p.room}:${p.turns}:${p.walks}:${p.overWalks}` : "";
}
