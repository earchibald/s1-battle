/**
 * The Offices: the visit, on one screen. The fixed line says the stage of play and what to do; under it the floor of the
 * department as a corridor of doors; then the room as a stage. Each thing in the room carries a small tag; one bay at a time
 * opens its full card (the bay under the pointer, else the chosen beat's), with the acts on its things. Ghosts of you, the
 * Company's rounds as lanes on the floor and harm hatched in red show the plan; under the stage a reserved line, the beat
 * track and Play. Beside it the advice in its own place, your time card, the partner, the free things and what you carry.
 * A turn played is shown happening (play.ts); afterwards the stage rests, with the last turn's row, until you touch the plan.
 * Touches the DOM.
 */
import type { Ctx } from "../../core/types";
import { button, h, note, table, toast } from "../../ui/kit";
import { sfx, ambience } from "../../sound";
import * as E from "./model";
import type { Act, Art, BotAct, Person, Visit } from "./model";
import * as N from "./night";
import { advise, adviseNext, blindSpots, follows, ORDERS, type NextStep } from "./policy";
import {
  actText, botText, cause, hazards, M_DOES, personOptions, project, resolved, roughLines, roughNear, roughShort, SHORT_NAME, spotThings, tenderOptions,
  VERB_WORD, CYCLE_MS, type BotOpt, type Hazard, type Keyed, type Opt,
} from "./plan";
import { carryPanel, giveOrder, logPanel, mateStrip, ORDER_KEY, timeCard, type Mark } from "./panels";
import { DOOR, personShape, sv, tenderPic, tenderShape } from "./draw";
import { bayAt, bayL, bayW, bayX, BACK, buildStage, fitStage, FRONT, H, LANE_Y, PATH_Y, placeAt, pctX, pctY, preloadFigs, sweepCone, torchCone, W, type Fig, type Stage, type ThingBox } from "./stage";
import { ui, resetDraft, type Drawer } from "./ui";
import { mountPlay } from "./play";
import { roomLine as roomWords } from "./words";
import { LOOK, toneOf } from "./events";
import { CORRIDOR, corridor, corridorLeft, outcomeCards, restFigures, roleX, statusBar, tenderX, unitLabel, unstackLabels } from "./scene";

const DRAWERS: [Drawer, string][] = [["book", "Night book"], ["dir", "Directory"], ["notes", "Notes"], ["keys", "Keys"]];
export const drawerTabs = (on: Drawer | null, press: (k: Drawer) => void, notesDot: boolean, inert = false): HTMLElement =>
  h(`div.ofc-tabs${inert ? ".inert" : ""}`, DRAWERS.map(([k, label]) => h(`button.ofc-tab${on === k ? ".on" : ""}`, { type: "button", tabIndex: inert ? -1 : 0, title: on === k ? "Close it. Esc." : `Open the ${label.toLowerCase()}.`, onclick: () => press(k) },
    label, k === "notes" && notesDot ? h("span.dot", { title: "Read these on a first visit." }) : null)));

/** What standing at a spot on the chosen beat does for you, as a mark on the floor of its bay. */
const MARK_WORD: Record<string, string> = { bad: "HARM", safe: "SAFE", risk: "RISK", idle: "NOTHING" };

export function visitScreen(el: HTMLElement, ctx: Ctx, s: Visit, p: Person): () => void {
  const S = N.sl(ctx), dept = N.deptById(S.night!.dept), room = s.rooms[p.room]!, wmHere = E.wmIn(s, p.room);
  const key = `${S.night!.shift}:${p.room}:${p.turns}:${p.walks}:${p.overWalks}`;
  if (key !== ui.draftKey) { resetDraft(); ui.draftKey = key; ui.hoverBay = null; }
  // A play-through to show: the press that made it is this screen's, and it has not been shown.
  const lp = N.lastPlay;
  if (lp && ui.pending === lp.seq && ui.shown !== lp.seq) {
    if (lp.kind === "turn") return mountPlay(el, ctx, lp, () => { ui.shown = lp.seq; ui.pending = 0; ctx.redraw(); });
    ui.shown = lp.seq; ui.pending = 0;
  }
  // After a turn the stage rests: the last turn's row and its line, and nothing of the next turn, until the plan is touched.
  const rest = ui.rest && ui.rest.key === key ? ui.rest : null;
  const resting = !!rest && !p.over;
  ui.stage = p.over ? "overtime" : resting ? "rest" : "planning"; ui.playing = false; ui.beat = null;
  const draft = ui.draft;
  const bots = tenderOptions(s, p);
  if (draft.bot && !bots.some((o) => o.verb === draft.bot![1] && o.target === draft.bot![2])) draft.bot = null;
  const q = N.mateOf(ctx), called = N.torchCalled(ctx), tv: Visit = called && !s.book ? { ...s, book: true } : s;
  const qIn = q && q.out === null && q.room === p.room ? q : null;
  const acts = resolved(p, draft), steps = project(s, p, acts), hz = hazards(tv, p, steps, draft.bot);
  const plan: E.Plan = { me: acts, bot: draft.bot };
  let qPlan: E.Plan | null = null;
  try { qPlan = q ? N.matePlan(ctx, plan) : null; } catch { qPlan = null; }
  const qSteps = q && qPlan ? project(s, q, qPlan.me) : null;
  const redraw = () => ctx.redraw();
  const touch = () => { ui.rest = null; };
  const tell = (d: E.Done) => { if (!d.ok) { toast(d.text[0] ?? "That cannot be done.", "bad"); sfx("ui-deny"); } redraw(); };
  const pick = (a: Act) => { if (p.over) return; touch(); const c = ui.sel; draft.me[c] = a; ui.sel = c < 2 ? c + 1 : c; ui.pinBay = null; sfx("ui-pencil", { gain: 0.6 }); redraw(); };
  const pickBeat = (c: number) => { touch(); ui.sel = c; ui.pinBay = null; sfx("ui-tick", { gain: 0.5 }); redraw(); };
  const play = () => {
    if (p.over) return;
    const d = N.playTurn(ctx, plan);
    if (d.ok && N.lastPlay) { ui.pending = N.lastPlay.seq; ui.rest = null; sfx("ui-play"); }
    tell(d);
  };
  const replay = () => { const l = N.lastPlay; if (!rest || !l || l.kind !== "turn" || l.seq !== rest.seq) return; ui.pending = l.seq; ui.shown = 0; redraw(); };
  const doFree = (what: N.FreeAct, id?: string) => { const d = N.free(ctx, what, id); if (d.ok) { ui.rest = null; sfx(what === "tube" || what === "tubeBest" ? "tube" : what === "clock" ? "punch-clock" : what === "leave" ? "lever" : what === "stow" ? "haul" : "ui-tick"); } tell(d); };
  const doWalk = (to: number | "back", useKey = false) => {
    const from = p.room, d = N.walk(ctx, to, useKey);
    if (d.ok && N.lastPlay) { ui.pending = N.lastPlay.seq; ui.walkFrom = { from, seq: N.lastPlay.seq }; ui.rest = null; }
    tell(d);
  };
  const bookUnread = room.kind === "landing" && !s.book && !s.noBook;
  const readBook = () => { const d = N.readBook(ctx); if (d.ok) sfx("paper"); tell(d); };
  const hand = (give: boolean, id: number) => tell(N.handOver(ctx, give, `#${id}`));

  // ---- the advice: what a careful visitor would do with this turn, and the press between turns
  let careful: ReturnType<typeof advise> = null;
  if (!p.over) { try { careful = advise(s, p, q, called, q ? N.orderOf(ctx) : undefined) ?? null; } catch { careful = null; } }
  let next: NextStep | null = null;
  try { next = adviseNext(s, p, q, q ? N.orderOf(ctx) : undefined) ?? null; } catch { next = null; }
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

  // ---- a shut far door: what opens it, and which of those can be done from here now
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
    if (!o || o.verb === "shield" || o.verb === "hold") {
      const i = hz0.findIndex((x) => x.some((z) => z.bad && (!o || o.verb !== "hold" || z.text.startsWith(`${o.target}:`))));
      if (i >= 0) return i;
    }
    if (o && o.target === "door") { const i = acts.findIndex((a) => a[0] === "shoulder" || a[0] === "help"); if (i >= 0) return i; }
    return cb ? cb[0] : 0;
  };
  const pickBot = (o: BotOpt) => { touch(); draft.bot = [botBeatFor(o), o.verb, o.target]; sfx("ui-pencil", { gain: 0.6 }); redraw(); };
  const setBotBeat = (c: number) => { touch(); draft.botBeat = c; if (draft.bot) draft.bot[0] = c; redraw(); };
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
    const me2 = [...acts]; me2[ui.sel] = o.act;
    const f = doorOn(me2, draft.bot, ui.sel);
    if (f) { o.hint = `LOUD. Beat ${ui.sel + 1}: ${f.text}`; o.hopeless = !f.ok; }
  }
  for (const o of bots) if (o.target === "door" && (o.verb === "force" || (o.verb === "tool" && p.tender.tool === "jack"))) {
    const c = botBeatFor(o), f = doorOn(acts, [c, o.verb, "door"], c);
    if (f) { o.hint = `beat ${c + 1}: ${f.text}; ${o.verb === "tool" ? "silent" : p.tender.silent > 0 ? `quiet (tread ${p.tender.silent})` : "LOUD"}`; o.hopeless = !f.ok; }
  }

  // ---- what is pencilled, what is advised
  const n = room.spots.length, cost = E.turnCharge(s, p, plan), bad = hz.some((x) => x.some((z) => z.bad)), hideOnly = E.onlyHiding(plan);
  const same = (a: Act, b: Act) => a[0] === b[0] && (a[1] ?? null) === (b[1] ?? null);
  const adv = showCareful ? careful!.plan : null;
  const advOn = (a: Act) => (adv ? [0, 1, 2].filter((c) => same(adv.me[c]!, a)) : []);
  const onBeats = (a: Act) => [0, 1, 2].filter((c) => !!draft.me[c] && same(draft.me[c]!, a));
  const beatList = (cs: number[]) => cs.map((c) => c + 1).join(", ");
  const advTag = (cs: number[]) => (cs.length ? h("span.ofc-advtag", `ADVISED ${beatList(cs)}`) : null);
  const keyTip = (o: Keyed) => `Key ${o.letter}.`;
  const draftIsAdv = !!adv && adv.me.every((a, c) => !!draft.me[c] && same(a, draft.me[c]!)) && JSON.stringify(adv.bot) === JSON.stringify(draft.bot);
  const pencil = () => { if (!careful) return; touch(); draft.me = [...careful.plan.me]; draft.bot = careful.plan.bot ? [...careful.plan.bot] as BotAct : null; draft.botBeat = null; ui.sel = 0; ui.pinBay = null; sfx("ui-pencil"); redraw(); };
  const reads = !!careful && careful.plan.me.some((a) => a[0] === "read");
  // Which bay each act and tender act is offered in, so that a letter pressed acts in the open bay first.
  const optBay = new Map<Opt, number>(), botBay = new Map<BotOpt, number>();

  /** An act's chip: its key, its word, the beats it is pencilled on (amber), the beats it is advised on (paper). */
  const chip = (o: Opt, label: string, sub?: string | null) => {
    const av = advOn(o.act), on = onBeats(o.act);
    const b = h("button.ofc-chip", { type: "button", "data-act": o.act[0], "data-key": o.key, title: `${o.label[0]!.toUpperCase()}${o.label.slice(1)}. ${o.hint ? `${o.hint}. ` : ""}${av.length ? `Advised on beat ${beatList(av)}. ` : ""}Pencils it in on beat ${ui.sel + 1}. ${keyTip(o)}`, onclick: (e: MouseEvent) => { e.stopPropagation(); pick(o.act); } },
      h("span.k", o.letter), label, on.length ? h("span.ontag", `beat ${beatList(on)}`) : null, advTag(av), sub ? h("small", sub) : null);
    if (on.length) b.classList.add("on");
    if (on.includes(ui.sel)) b.classList.add("now");
    if (o.hopeless) b.classList.add("hopeless");
    return b;
  };
  const badCount = (zz: Hazard[][]) => zz.filter((z) => z.some((x) => x.bad)).length;
  /** What standing at a spot on the beat being chosen does for you. A stand that gains nothing says so. */
  const standWhy = (sp: number): { text: string; cls: string } => {
    const me2 = [...draft.me]; me2[ui.sel] = ["stay", room.spots[sp]!];
    const st2 = project(s, p, resolved(p, { ...draft, me: me2 })), hz2 = hazards(tv, p, st2, draft.bot);
    const z = hz2[ui.sel]!, b = z.find((x) => x.bad), r = z.find((x) => x.unsure), nowBad = hz[ui.sel]!.find((x) => x.bad), nowRisk = hz[ui.sel]!.find((x) => x.unsure);
    if (b) return { text: b.text.includes("torch") ? `under his torch on beat ${ui.sel + 1}` : `in ${cause(b)}'s way on beat ${ui.sel + 1}`, cls: "bad" };
    if (nowBad) return { text: `clear of ${cause(nowBad)} on beat ${ui.sel + 1}`, cls: "safe" };
    const was = badCount(hz), will = badCount(hz2);
    if (will < was) { const c = hz.findIndex((zz, i) => zz.some((x) => x.bad) && !hz2[i]!.some((x) => x.bad)); return { text: `clear of ${cause(hz[c]!.find((x) => x.bad)!)} on beat ${c + 1}`, cls: "safe" }; }
    if (will > was) { const c = hz2.findIndex((zz, i) => zz.some((x) => x.bad) && !hz[i]!.some((x) => x.bad)); return { text: `puts you in harm's way on beat ${c + 1}`, cls: "bad" }; }
    if (r) return { text: "a unit may come through", cls: "risk" };
    if (nowRisk) return { text: `clear of a unit that may come on beat ${ui.sel + 1}`, cls: "safe" };
    return { text: steps[ui.sel]!.spot === sp && !steps[ui.sel]!.cover ? "you are here anyway: it gains nothing" : "it gains nothing", cls: "idle" };
  };

  // ---- the night's aim, and the watchman
  const listed = s.rooms.reduce((a, r) => a + r.listed, 0), prize = E.prizeIn(s), sr = E.strongroomOf(s), dWm = E.path(s.watch, p.room).length - 1;
  const known = N.KNOWN[dept.id];
  const wNext = E.projectWatch(s, 1)[0] ?? s.watch, dNext = E.path(wNext, p.room).length - 1;
  const watchShort = wmHere ? "HERE, in this room." : `room ${s.watch}, ${E.num(dWm, "room")} off, ${E.hunted(s) ? "coming for you" : dNext < dWm ? "coming this way" : dNext > dWm ? "going away" : "staying put"}.`;

  // ---- the stage
  const st = buildStage(s, p.room, { wet: !!s.wet?.includes(p.room) });
  preloadFigs(p.tender.name, qIn?.tender.name ?? null, E.liveMachines(room).map((m) => m.name));
  const figs = restFigures(st, s, p, qIn);
  const L = st.layers, over = st.over;
  const ghostsOn = !resting && !p.over;

  // Ghosts: where each pencilled beat puts you, as a pale figure with its beats on the chest, numbered discs on a path.
  const youX0 = roleX(n, p.spot, "you");
  const ghostXs: number[] = [];
  const atSpot = new Map<number, number[]>();
  steps.forEach((stp, c) => { if (!atSpot.has(stp.spot)) atSpot.set(stp.spot, []); atSpot.get(stp.spot)!.push(c); });
  if (ghostsOn) steps.forEach((stp, c) => {
    const x = roleX(n, stp.spot, "you"), list = atSpot.get(stp.spot)!, first = list[0] === c;
    ghostXs.push(x);
    const hid = !!stp.cover, isBad = list.some((cc) => hz[cc]!.some((z) => z.bad));
    if (first && !(stp.spot === p.spot && !draft.me.some(Boolean))) {
      const gh = personShape(150, isBad ? "#e2694f" : "#f0b63a", hid);
      gh.setAttribute("class", `ghost-you${isBad ? " bad" : ""}${list.includes(ui.sel) ? " sel" : ""}`);
      L.ghost.append(sv("g", { transform: `translate(${x} ${FRONT})` }, gh,
        sv("g", { class: `gchest${isBad ? " bad" : ""}`, transform: `translate(0 ${hid ? -62 : -96})` }, sv("rect", { x: -8 - list.length * 6, y: -11, width: 16 + list.length * 12, height: 20, rx: 4 }),
          sv("text", { y: 4.5, "text-anchor": "middle" }, list.map((cc) => cc + 1).join(" ")))));
    }
    const k = list.indexOf(c), nx = x - (list.length - 1) * 12 + k * 24;
    L.front.append(sv("g", { class: `gnum${ui.sel === c ? " sel" : ""}${hz[c]!.some((z) => z.bad) ? " bad" : ""}`, transform: `translate(${nx} ${PATH_Y})`, "data-beat": String(c) },
      sv("circle", { r: 10 }), sv("text", { y: 4.5, "text-anchor": "middle" }, String(c + 1))));
  });
  if (ghostsOn && (draft.me.some(Boolean) || draft.bot)) {
    const pts = [youX0, ...ghostXs];
    let d = `M${pts[0]} ${PATH_Y}`;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]!, b = pts[i]!; d += Math.abs(b - a) < 2 ? " m0 0" : ` Q${(a + b) / 2} ${PATH_Y - 14} ${b} ${PATH_Y}`; }
    L.front.prepend(sv("path", { d, class: "gpath" }));
  }
  if (ghostsOn && draft.bot) {
    const [c, v, tg] = draft.bot;
    const m = v === "hold" ? E.liveMachines(room).find((x) => x.name === tg) : undefined;
    const sp = m ? (E.knownRound(s, p.room, m)[c] ?? steps[c]!.spot) : (v === "tool" || v === "force") && tg === "door" ? n - 1 : steps[c]!.spot;
    const x = m ? roleX(n, sp, "m0") - bayW(n) * 0.36 : (v === "tool" || v === "force") && tg === "door" ? bayX(n, n - 1) + bayW(n) * 0.3 : tenderX(n, roleX(n, sp, "you"));
    L.ghost.append(sv("g", { transform: `translate(${x} ${FRONT - 14})`, class: "ghost-tnd" }, tenderShape(p.tender.name, 52)),
      sv("g", { class: `gnum tnd${ui.sel === c ? " sel" : ""}`, transform: `translate(${x} ${FRONT - 80})` }, sv("rect", { x: -36, y: -12, width: 72, height: 20, rx: 9 }), sv("text", { y: 3.5, "text-anchor": "middle" }, `${c + 1} ${v === "tool" ? p.tender.tool ?? "tool" : v}`)));
  }
  if (ghostsOn && qIn && qSteps) qSteps.forEach((stp, c) => {
    const x = roleX(n, stp.spot, "mate");
    L.front.append(sv("g", { class: "gnum pal", transform: `translate(${x + (c - 1) * 20} ${PATH_Y})` }, sv("circle", { r: 9 }), sv("text", { y: 4, "text-anchor": "middle" }, String(c + 1))));
  });
  // The Company's rounds, as far as they are known: one lane on the floor a unit, its beats marked where it will be.
  if (ghostsOn) E.liveMachines(room).slice(0, LANE_Y.length).forEach((m, i) => {
    const k = E.knownRound(s, p.room, m), y = LANE_Y[i]!, role = i ? "m1" : "m0", lab = unitLabel(m.name);
    const lane = sv("g", { class: `lane k-${m.kind}`, "data-unit": m.name });
    const bySpot = new Map<number, number[]>();
    k.forEach((sp, c) => { if (sp !== null) { if (!bySpot.has(sp)) bySpot.set(sp, []); bySpot.get(sp)!.push(c); } });
    if (!bySpot.size) {
      lane.append(sv("line", { x1: bayL(n, 0) + 4, y1: y, x2: bayL(n, n - 1) + bayW(n) - 4, y2: y, class: "lane-line unk" }),
        sv("text", { x: bayL(n, 0) + 10, y: y + 4, class: "lane-lab" }, `${lab}: ROUND NOT KNOWN`));
      L.front.append(lane);
      return;
    }
    const xs = [...bySpot.keys()].map((sp) => roleX(n, sp, role));
    const lo = Math.min(...xs), hi = Math.max(...xs);
    lane.append(sv("line", { x1: lo, y1: y, x2: hi, y2: y, class: "lane-line" }));
    for (const [sp, cs] of bySpot) {
      const x = roleX(n, sp, role), sel = cs.includes(ui.sel), held = !!draft.bot && draft.bot[1] === "hold" && draft.bot[2] === m.name && cs.includes(draft.bot[0]);
      const t = cs.map((c) => c + 1).join(" "), w = 12 + t.length * 7;
      lane.append(sv("g", { class: `lane-mk${sel ? " sel" : ""}${held ? " held" : ""}`, transform: `translate(${x} ${y})` }, sv("rect", { x: -w / 2, y: -7, width: w, height: 13, rx: 2 }), sv("text", { y: 3.6, "text-anchor": "middle" }, t)));
    }
    const lw = lab.length * 7.2 + 6, right = hi + 22 + lw < W - 4;
    lane.append(sv("text", { x: right ? hi + 20 : lo - 20, y: y + 4, class: "lane-lab", "text-anchor": right ? "start" : "end" }, lab));
    L.front.append(lane);
  });
  if (ghostsOn) for (const sp of (() => { try { return blindSpots(s, p.room, ui.sel); } catch { return [] as number[]; } })())
    L.warn.append(sv("rect", { x: bayL(n, sp) + 3, y: BACK - 120, width: bayW(n) - 6, height: H - BACK + 118, fill: "url(#stg-risk)", class: "risk" }));
  // His torch: beat by beat when his book (or your partner) shows it, the chosen beat's cone lit; otherwise it sweeps the room,
  // and every bay without cover is hatched amber.
  const wf = figs.get("watchman");
  let torchNote = "";
  if (wf) {
    const wm = tv.book ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
    if (wm) {
      torchCone(st, wf.x, wm[resting ? 0 : ui.sel]!, "plan");
      if (ghostsOn) {
        const bySp = new Map<number, number[]>();
        wm.forEach((sp, c) => { if (!bySp.has(sp)) bySp.set(sp, []); bySp.get(sp)!.push(c); });
        for (const [sp, cs] of bySp) L.front.append(sv("g", { class: "tnum", transform: `translate(${bayX(n, sp)} ${18})` }, sv("rect", { x: -44, y: -11, width: 88, height: 19, rx: 3 }), sv("text", { y: 3.5, "text-anchor": "middle" }, `TORCH ${cs.map((c) => c + 1).join(" ")}`)));
      }
    } else {
      sweepCone(st, wf.x);
      for (let sp = 0; sp < n; sp++) if (!room.cover.some((c) => c.spot === sp)) L.warn.append(sv("rect", { x: bayL(n, sp) + 3, y: 0, width: bayW(n) - 6, height: FRONT + 20, fill: "url(#stg-sweep)", class: "sweep" }));
      torchNote = "His torch is not known (his book on a landing shows it): every bay hatched amber is in its sweep, and only cover is safe.";
    }
  }
  // Harm, hatched in red on the bay, with the reason in words; risk in amber.
  const harmEls: { el: HTMLElement; sp: number; text: string; bad: boolean }[] = [];
  if (ghostsOn) steps.forEach((stp, c) => {
    const z = hz[c]!, b = z.find((x) => x.bad), r = z.find((x) => x.unsure);
    if (!b && !r) return;
    const sp = stp.spot;
    L.warn.append(sv("rect", { x: bayL(n, sp) + 3, y: BACK - 40, width: bayW(n) - 6, height: FRONT - BACK + 60, fill: b ? "url(#stg-warn)" : "url(#stg-risk)", class: b ? "harm" : "risk" }));
    const others = steps.slice(0, c).filter((x) => x.spot === sp && hz[steps.indexOf(x)]!.length).length;
    const hl = h(`div.stg-harm${b ? "" : ".risk"}`, { "data-beat": String(c), "data-sp": String(sp) }, h("b", `BEAT ${c + 1}`), " ", b ? b.text.replace(/: /, ", ").replace(/^(.)/, (m) => m.toUpperCase()) : r!.text);
    over.append(placeAt(hl, bayX(n, sp), 40 + others * 26, "-50%, 0"));
    harmEls.push({ el: hl, sp, text: `${b ? "HARM" : "At risk"}, beat ${c + 1}: ${b ? b.text : r!.text}`, bad: !!b });
  });

  // ---- the things of each bay: a small tag on each (name, keys, a pip), and one full card a bay with their acts
  interface Entry { name: string; spot: number; box?: ThingBox; kind: string; state: string; stateCls: string; more: string; tip: string; chips: HTMLElement[]; letters: string[]; pencilled: boolean; advised: boolean; free?: boolean; nextStep?: boolean }
  const entries: Entry[] = [];
  const placed = new Set<Opt>(), placedBots = new Set<BotOpt>();
  const take = (sp: number, pred: (o: Opt) => boolean) => opts.filter((o) => !placed.has(o) && pred(o)).map((o) => { placed.add(o); optBay.set(o, sp); return o; });
  const BOT_WORDS: Partial<Record<E.BotVerb, string>> = { force: "force", carry: "carry" };
  const botOn = (o: BotOpt) => !!draft.bot && draft.bot[1] === o.verb && draft.bot[2] === o.target;
  const botAdv = (o: BotOpt) => !!cb && cb[1] === o.verb && (cb[2] ?? p.name) === (o.target ?? p.name);
  const botChip = (o: BotOpt, label: string | HTMLElement = o.label, withHint = true) => {
    const av = botAdv(o) ? [cb![0]] : [];
    const b = h("button.ofc-chip.tnd", { type: "button", "data-bot": o.verb, "data-key": o.key, title: `Your tender, the ${p.tender.name}: ${o.label}. ${o.hint ? `${o.hint}. ` : ""}${av.length ? `Advised, on beat ${av[0]! + 1}. ` : ""}${keyTip(o)}`, onclick: (e: MouseEvent) => { e.stopPropagation(); pickBot(o); } },
      h("span.k", o.letter), label, advTag(av), withHint && o.hint ? h("small", o.hint) : null);
    if (botOn(o)) b.classList.add("now");
    else if (o.hopeless) b.classList.add("hopeless");
    return b;
  };
  const botWord = (o: BotOpt): HTMLElement => h("span", tenderPic(p.tender.name, 16), ` ${o.verb === "tool" ? p.tender.tool ?? "tool" : BOT_WORDS[o.verb] ?? o.verb}`);
  const botsOn = (sp: number, target: string) => bots.filter((o) => !placedBots.has(o) && o.target === target && (o.verb === "force" || o.verb === "carry" || o.verb === "hold" || (o.verb === "tool" && p.tender.tool !== "horn"))).map((o) => { placedBots.add(o); botBay.set(o, sp); return o; });
  const entryOf = (e: Omit<Entry, "letters" | "pencilled" | "advised" | "chips">, mine: Opt[], bs: BotOpt[], chipLabel: (o: Opt) => string, chipSub?: (o: Opt) => string | null): Entry => ({
    ...e, chips: [...mine.map((o) => chip(o, chipLabel(o), chipSub?.(o))), ...bs.map((o) => botChip(o, botWord(o), true))],
    letters: [...new Set(mine.map((o) => o.letter))], pencilled: mine.some((o) => onBeats(o.act).length > 0) || bs.some(botOn), advised: mine.some((o) => advOn(o.act).length > 0) || bs.some(botAdv),
  });
  for (let sp = 0; sp < n; sp++) {
    for (const t of spotThings(tv, p, p.room, sp)) {
      const mine = take(sp, (o) => (o.act[1] === t.target && o.act[0] !== "hide" && o.act[0] !== "stay") || (o.act[0] === "memo" && t.name === "director's desk"));
      const bs = botsOn(sp, t.target);
      const box = st.things.find((x) => x.name === (t.kind === "floor" ? t.target : t.name));
      const [l0, c0] = t.lines[0] ?? ["", ""], more = t.lines[1]?.[0] ?? "";
      const state = t.kind === "box" ? (l0.startsWith("SEALED") ? `SEALED: ${l0.replace(/^SEALED: wants /, "")}` : l0.replace(/ left$/, " left")) : t.kind === "floor" ? "on the floor" : l0;
      entries.push(entryOf({ name: t.name, spot: sp, box, kind: t.kind, state, stateCls: c0, more, tip: t.tip }, mine, bs,
        (o) => (o.act[0] === "memo" ? o.label.replace(/^stamp /, "stamp ").replace(/ at the desk$/, "") : VERB_WORD[o.act[0]] ?? o.act[0])));
    }
    for (const cv of room.cover.filter((c) => c.spot === sp)) {
      const mine = take(sp, (o) => o.act[0] === "hide" && o.act[1] === cv.name), inIt = p.cover === cv.name;
      entries.push(entryOf({ name: cv.name, spot: sp, box: st.things.find((x) => x.name === cv.name), kind: "cover", state: inIt ? "you are in it" : "cover", stateCls: inIt ? "ofc-good" : "ofc-s", more: "In cover the units pass you by, and so does his torch, unless it falls on the cover as you get in.", tip: `Cover: the ${cv.name}.` }, mine, [], () => (inIt ? "stay in" : "hide here")));
    }
  }
  // Feeding a machine a punch card, or holding it, is done at the machine: those acts are in the card of the bay it stands in.
  for (const m of E.liveMachines(room)) {
    const f = figs.get(`m:${m.name}`), sp = f ? bayAt(n, f.x) ?? 0 : 0;
    const mine = take(sp, (o) => o.act[0] === "feed" && o.act[1] === m.name), bs = botsOn(sp, m.name);
    if (!mine.length && !bs.length) continue;
    entries.push(entryOf({ name: `the ${m.name}`, spot: sp, kind: "mach", state: `the Company's: ${M_DOES[m.kind]}, push ${m.push}`, stateCls: "ofc-s", more: "", tip: `The ${m.name}, the Company's: ${M_DOES[m.kind]} (push ${m.push}).` }, mine, bs, () => "feed a card"));
  }
  // A landing's fixtures: the shelf, the book, the tube, the clock. What is done at them is free, between turns.
  if (room.kind === "landing") {
    const tubeLeft = E.tubeOf(s) - (p.tubed[String(p.room)] ?? 0);
    const freeChip = (letter: string, label: string, f: () => void, act: string, opt: { disabled?: boolean; title?: string; id?: number } = {}) => {
      const b = h("button.ofc-chip.free", { type: "button", disabled: opt.disabled, title: `${opt.title ?? label}. Free: no box, no charge. Key shift ${letter.toUpperCase()}.`, onclick: (e: MouseEvent) => { e.stopPropagation(); f(); } }, h("span.k", letter.toUpperCase()), label, h("span.freetag", "FREE"));
      return mark(b, act, opt.id);
    };
    for (const t of st.things.filter((x) => x.kind === "fix")) {
      let chips: HTMLElement[] = [], state = "", cls = "ofc-s", more = "";
      if (t.name === "lost property shelf") {
        const shelf = room.shelf ?? [];
        chips = shelf.map((a) => { const b = h("button.ofc-chip.free", { type: "button", title: `Take ${E.worth(a)} off the shelf. Free.`, onclick: (e: MouseEvent) => { e.stopPropagation(); doFree("offShelf", `#${a.id}`); } }, `take ${a.name}`, h("span.freetag", "FREE")); return mark(b, "shelf", a.id); });
        state = `${shelf.length} of ${E.SHELF} places used`; more = "What you leave here keeps till you come back by. Put things on it from what you carry.";
      } else if (t.name === "watchman's book") {
        if (bookUnread) chips = [freeChip("o", "read it", readBook, "book", { title: "Read the watchman's book: it shows where his torch falls, before you plan" })];
        state = s.book ? "read: his torch is shown" : "not read"; cls = s.book ? "ofc-good" : "ofc-amb"; more = "It shows where his torch falls in each room, before you plan.";
      } else if (t.name === "tube") {
        chips = [freeChip("t", "tube the dearest that will go", () => doFree("tubeBest"), next?.act === "tube" && !next.id ? "tube" : "-", { disabled: tubeLeft <= 0 || !E.carried(p).some((a) => a.tube && a.hands === 1) })];
        state = `${tubeLeft} of ${E.tubeOf(s)} left`; more = "Paper and small things go up the tube, and are yours whatever happens afterwards.";
      } else if (t.name === "landing clock") {
        const done = p.clocked.includes(3);
        chips = [freeChip("c", done ? "punched" : `punch it: ${E.clockAddsOf(s)} more boxes`, () => doFree("clock"), "clock", { disabled: done || p.boxes <= 0, title: done ? "You have punched it: its boxes are on your card" : p.boxes <= 0 ? "A full card cannot be punched" : `${E.clockAddsOf(s)} more boxes on your card, once` })];
        state = done ? "punched" : "not punched"; cls = done ? "ofc-good" : "ofc-amb";
        if (q && q.out === null) more = `${q.name}'s own card: ${q.clocked.includes(3) ? "punched" : "not punched"}.`;
      } else state = "his cubby";
      const isNx = chips.some((b) => b.classList.contains("ofc-next"));
      entries.push({ name: t.name, spot: t.spot, box: t, kind: "fix", state, stateCls: cls, more, tip: `The ${t.name}.`, chips, letters: t.name === "watchman's book" && bookUnread ? ["O"] : t.name === "tube" ? ["T"] : t.name === "landing clock" ? ["C"] : [], pencilled: false, advised: isNx, free: true, nextStep: isNx });
    }
  }
  const standOpt = (sp: number) => take(sp, (x) => x.act[0] === "stay" && x.act[1] === room.spots[sp])[0];
  const stands = Array.from({ length: n }, (_, sp) => ({ o: standOpt(sp), why: standWhy(sp) }));

  // The beat being chosen puts you in a bay: that bay's card is open unless the pointer is over another.
  const beatBay = steps[ui.sel]!.spot;
  // At rest no card is open until the pointer asks for one: the room is shown as it stands.
  const openBay = (): number | null => ui.hoverBay ?? ui.pinBay ?? (resting ? null : beatBay);
  const tags: { el: HTMLElement; sp: number; x: number; y: number }[] = [];
  const cards: HTMLElement[] = [];
  const markEls: HTMLElement[] = [], bayNames: HTMLElement[] = [];
  const pinTo = (sp: number) => { ui.pinBay = sp; showBay(); };
  for (const e of entries) {
    if (e.kind === "mach") continue;
    const bx = e.box, x = bx?.x ?? bayX(n, e.spot), y = bx ? bx.top - 3 : BACK - 60;
    const t = h(`button.otag${e.pencilled ? ".pen" : ""}${e.advised ? ".adv" : ""}${e.kind === "cover" ? ".cover" : ""}${e.free ? ".free" : ""}`, { type: "button", "data-thing": e.name, "data-sp": String(e.spot), title: `${e.tip} Press for its acts.`, onclick: (ev: MouseEvent) => { ev.stopPropagation(); pinTo(e.spot); } },
      h("span.nm", e.name), e.letters.length ? h("span.ks", e.letters.join(" ")) : null, e.pencilled ? h("i.pip.pen", { title: "Pencilled in" }) : null, e.advised ? h("i.pip.adv", { title: "Advised" }) : null);
    over.append(placeAt(t, x, y, "-50%, -100%"));
    tags.push({ el: t, sp: e.spot, x, y });
  }
  for (let sp = 0; sp < n; sp++) {
    const { o, why } = stands[sp]!, mine = entries.filter((e) => e.spot === sp);
    const on = o ? onBeats(o.act) : [], av = o ? advOn(o.act) : [];
    // The stand's gain as a mark on the floor of the bay: safe, harm, risk or nothing; the full sentence is in the bay's card.
    if (o) {
      const mk = h(`button.bay-mark.${why.cls}${on.length ? ".on" : ""}${on.includes(ui.sel) ? ".now" : ""}`, { type: "button", "data-act": "stay", "data-sp": String(sp), title: `Stand at the ${room.spots[sp]} on beat ${ui.sel + 1}: ${why.text}. Key a.`, onclick: (ev: MouseEvent) => { ev.stopPropagation(); pick(o.act); } },
        h("span.bm-w", MARK_WORD[why.cls]), on.length ? h("span.ontag", `beat ${beatList(on)}`) : null, av.length ? h("span.ofc-advtag", `ADVISED ${beatList(av)}`) : null);
      if (!resting) { over.append(placeAt(mk, bayX(n, sp) + bayW(n) * 0.26, PATH_Y, "-50%, -50%")); markEls.push(mk); }
    }
    bayNames.push(over.appendChild(placeAt(h("div.bay-h", { "data-sp": String(sp) }, room.spots[sp]!.toUpperCase()), bayX(n, sp), 3, "-50%, 0")));
    // The bay's card: its name and what standing here does, then each thing with its state and its acts.
    const standBtn = o ? h(`button.ofc-stand.${why.cls}${on.length ? ".on" : ""}${on.includes(ui.sel) ? ".now" : ""}`, { type: "button", "data-act": "stay", title: `Stand at the ${room.spots[sp]} on beat ${ui.sel + 1}. You do nothing else that beat. Key a.`, onclick: (ev: MouseEvent) => { ev.stopPropagation(); pick(o.act); } },
      h("span.k", "a"), `stand here: `, h("b", why.text), on.length && !on.includes(ui.sel) ? h("span.ontag", `pencilled, beat ${beatList(on)}`) : null, advTag(av)) : null;
    const card = h("div.bay-card", { "data-sp": String(sp), role: "group", "aria-label": `The ${room.spots[sp]}` },
      h("div.bc-h", h("b", room.spots[sp]!.toUpperCase()), h("span.bc-n", `bay ${sp + 1} of ${n}`)), standBtn,
      harmEls.filter((x) => x.sp === sp).map((x) => h(`div.bc-z${x.bad ? ".bad" : ".risk"}`, x.text)),
      h("div.bc-list", mine.map((e) => h(`div.bc-t${e.kind === "cover" ? ".cover" : ""}${e.kind === "mach" ? ".mach" : ""}`, { title: e.tip },
        h("div.bc-l", h("span.nm", e.name), e.state ? h(`span.st.${e.stateCls}`, e.state) : null), e.more ? h("div.bc-m", e.more) : null,
        e.chips.length ? h("div.bc-c", e.chips) : null))));
    cards.push(card);
  }
  // The ways out at the edges: back, on, the side door, a shut door with what opens it, and the lift.
  const shutHere = room.door !== null && !E.hasKey(s, p.room);
  const doorChips = shutHere ? [...take(n - 1, (o) => o.act[0] === "shoulder").map((o) => chip(o, "shoulder it", (() => { const m = (o.hint ?? "").match(/force (\d+) against the door's (\d+).*: (it \w+)$/); return m ? `${m[1]} of ${m[2]}, ${m[3]}` : "LOUD"; })())), ...botsOn(n - 1, "door").map((o) => botChip(o, botWord(o), false))] : [];
  const edges: HTMLElement[] = [];
  const walkHere = (to: number | "back", label: string, keyName: string, cls: string) => h(`button.stg-edge.${cls}`, { type: "button", title: `${label}. Key shift ${keyName}.`, onclick: (e: MouseEvent) => { e.stopPropagation(); doWalk(to); } }, h("span.k", keyName), label);
  const liftHere = E.liftsOf(s).includes(p.room);
  if (liftHere) edges.push(placeAt(mark(h("button.stg-edge.lift", { type: "button", disabled: wmHere, title: wmHere ? "Not with the watchman on this landing: play a turn here first." : `Leave by the lift: you keep all you carry, ${N.homeText(N.takeHome(p, true))}. Key shift L.`, onclick: (e: MouseEvent) => { e.stopPropagation(); doFree("leave"); } }, h("span.k", "L"), "leave by the lift", h("span.freetag", "FREE")), "leave"), 4, BACK - DOOR - 6, "0, -100%"));
  else if (room.kind === "landing") edges.push(placeAt(h("div.stg-note", `no lift here: it is ${E.num(E.walksOut(s, p.room), "walk")} back`), 4, BACK - DOOR - 6, "0, -100%"));
  if (room.back !== null) edges.push(placeAt(walkHere("back", `back to ${room.back}`, "B", "back"), 4, BACK - (liftHere || room.kind === "landing" ? 128 : 156), "0, -100%"));
  const onTo = room.exits.find((j) => j !== 7);
  if (onTo !== undefined) {
    const e2 = shutHere ? h("div.stg-door.shut", { title: doorWhy() }, h("b", `DOOR SHUT, FORCE ${room.door!.force}`), doorChips.length ? h("div.tg-c", doorChips) : h("small", "fetch its key, or bring a saw, a jack or a pass key"))
      : walkHere(onTo, `on to ${onTo}`, "W", "on");
    edges.push(placeAt(e2, W - 4, BACK - DOOR - 6, "-100%, -100%"));
  }
  if (room.exits.includes(7)) edges.push(placeAt(walkHere(7, "store, 7", "D", "side"), bayX(n, 1) + bayW(n) * 0.18 + 22, BACK - DOOR - 4, "-50%, -100%"));
  over.append(...edges);

  // ---- the beat track: what each beat holds, the chosen one lit; at rest, the last turn's three beats as they came out
  const track = h(`div.ofc-track${resting ? ".last" : ""}`, resting && lp && lp.kind === "turn" && lp.seq === rest!.seq ? outcomeCards(lp, "last turn") : [0, 1, 2].map((c) => {
    const stp = steps[c]!, z = hz[c]!, b = z.find((x) => x.bad), r = z.find((x) => x.unsure), door = doorOn(acts, draft.bot, c);
    const company: (HTMLElement | string)[] = [];
    for (const m of E.liveMachines(room)) {
      const k = E.knownRound(s, p.room, m)[c], held = !!draft.bot && draft.bot[0] === c && draft.bot[1] === "hold" && draft.bot[2] === m.name;
      company.push(h(`span.tk-m${k === null ? ".unk" : ""}`, `${SHORT_NAME[m.name] ?? m.name} ${k === null ? "?" : room.spots[k]}${held ? ", HELD" : ""}`));
    }
    if (wmHere) company.push(h("span.tk-m.torch", tv.book ? `torch ${room.spots[Math.min(s.wmRound[c]!, n - 1)]}` : "torch not known"));
    const bt = draft.bot && draft.bot[0] === c ? botText(draft.bot, p, room) : null;
    const qa = qIn && qPlan ? qPlan.me[c] : null;
    const you = stp.cover && !stp.entering ? `stay in the ${stp.cover}` : draft.me[c] ? actText(acts[c]!, room, p) : "as you are";
    const zl = b ? h("div.tk-r3.z.bad", `HARM: ${b.text}`) : r ? h("div.tk-r3.z.risk", `at risk: ${r.text}`) : door ? h(`div.tk-r3.z.${door.ok ? "ok" : "risk"}`, `door: ${door.text}`) : h("div.tk-r3.co", company.length ? company : h("span.tk-a.asis", "no unit in this room"));
    return h(`div.tk${ui.sel === c ? ".sel" : ""}${b ? ".bad" : r ? ".risk" : ""}`, { onclick: () => pickBeat(c), title: `Beat ${c + 1}: ${you}, at the ${room.spots[stp.spot]}. Key ${c + 1} chooses it; Backspace clears it.`, "data-beat": String(c) },
      h("div.tk-h", h("b", `BEAT ${c + 1}`), h(`span.tk-a${draft.me[c] ? "" : ".asis"}`, you), h("span.tk-at", `at the ${room.spots[stp.spot]}`),
        ui.sel === c ? h("span.tk-now", "CHOOSING") : draft.me[c] ? h("button.tk-clear", { type: "button", title: "Clear this beat. Backspace.", onclick: (e: MouseEvent) => { e.stopPropagation(); touch(); draft.me[c] = null; ui.sel = c; redraw(); } }, "clear") : h("span.tk-key", `key ${c + 1}`)),
      h("div.tk-r2", h("span.tk-l.tnd", p.tender.name.toUpperCase()), h(`span.tk-a${bt ? "" : ".asis"}`, bt ?? "nothing this beat"),
        qa ? [h("span.tk-l.pal", q!.name.split(" ")[0]!.toUpperCase()), h("span.tk-a", qSteps?.[c]?.cover && !qSteps[c]!.entering ? `stays in the ${qSteps[c]!.cover}` : actText(qa, room, q!))] : null),
      zl);
  }));

  // ---- your tender's acts that stand on no one thing (shield you, hold, a horn, lift a key), and acts you may do anywhere
  const horn = bots.filter((o) => o.verb === "tool" && p.tender.tool === "horn");
  const loose = bots.filter((o) => !placedBots.has(o) && !horn.includes(o));
  const anywhere = opts.filter((o) => !placed.has(o));
  const bb = draft.bot ? draft.bot[0] : botBeatFor();
  const tstrip = p.over ? null : h("div.ofc-tstrip",
    h("div.ts-head", { title: `Your tender is your own machine. It goes where you go, carries for you, and does one act a turn, on the beat you choose. Force ${p.tender.motors}, lamp ${p.tender.lamp}, tread ${p.tender.silent}, plating ${p.tender.plating - p.tender.took} of ${p.tender.plating}${p.tender.tool ? `, ${p.tender.tool} ${p.tender.uses}` : ""}.` }, tenderPic(p.tender.name, 26),
      h("b", `YOUR ${p.tender.name.toUpperCase()}`), h("span.ts-stats", `force ${p.tender.motors}, plating ${p.tender.plating - p.tender.took}/${p.tender.plating}${p.tender.tool ? `, ${p.tender.tool} ${p.tender.uses}` : ""}`)),
    h("div.ts-beat", "on beat", [0, 1, 2].map((c) => h(`button${bb === c ? ".on" : ""}`, { type: "button", title: `Your tender acts on beat ${c + 1}.${cb && cb[0] === c ? " The advised beat." : ""}`, onclick: () => setBotBeat(c) }, String(c + 1)))),
    h("div.ts-acts", loose.map((o) => { botBay.set(o, -1); return botChip(o, o.label, false); }),
      horn.length ? [h("span.ts-lab", `horn, ${E.num(p.tender.uses, "blast")}: send him to room`), horn.map((o) => botChip(o, o.target!, false))] : null,
      draft.bot ? h("button.ofc-chip", { type: "button", title: "Your tender does nothing this turn.", onclick: () => { touch(); draft.bot = null; draft.botBeat = null; redraw(); } }, "nothing") : null,
      anywhere.length ? anywhere.map((o) => chip(o, o.label)) : null));
  const playRow = h("div.ofc-playrow",
    p.over ? h("span.ofc-cost.warn", "No turn can be played on a full card. Walk for a lift.") : [
      button(wmHere && hideOnly ? "Keep out of his sight" : "Play the turn", play, { tone: bad && !resting ? "warn" : "go", title: "Play these three beats. Key Enter." }),
      h(`span.ofc-cost${bad && !resting ? ".warn" : ""}`, { title: `Enter plays it: 1 box, ${cost} charge.${hideOnly ? " A turn of only hiding costs no charge." : ""}${bad && !resting ? " HARM on a red beat." : ""}` }, `1 box, ${cost} charge`, bad && !resting ? h("b", " HARM") : null)],
    tstrip);

  // ---- the advice: always in this place, on paper, never amber
  const advBeatsEl = (pl: E.Plan) => h("ol", pl.me.map((a, c) => h("li", h("b", `${c + 1}`), actText(a, room, p))),
    pl.bot ? h("li", h("b", "T"), `${p.tender.name}, beat ${pl.bot[0] + 1}: ${botText(pl.bot, p, room)}`) : null);
  const nextBtn = () => h("button.btn", { type: "button", "data-adv": "next", title: "Do the advised step. Key N.", onclick: () => { doNext(); } }, "[ N  Do it ]");
  const stepPart = next && nextKey ? [h("div.adv-do", `${careful?.first && showCareful ? "First, between turns: " : "Next: "}${nextLabel().toUpperCase()}.`), h("div.adv-why", next.why), nextBtn()] : null;
  const turnPart = showCareful ? [h("div.adv-do", wmHere && !careful!.worth ? "With the watchman here, keep out of sight:" : !careful!.worth ? "Keep out of sight this turn:" : "Play a turn here:"),
    advBeatsEl(careful!.plan), reads ? h("div.adv-note", "It reads a record first: a round here is not known.") : null] : null;
  let advBody: unknown;
  if (p.over) advBody = stepPart ?? h("div.adv-do", `Walk for a lift: ${E.num(E.walksOut(s, p.room), "walk")} away.`);
  else if (stepPart && careful?.first && showCareful) advBody = [stepPart, h("div.adv-note", "Then this turn, once that is done:"), advBeatsEl(careful.plan)];
  else if (turnPart) advBody = [turnPart, next?.act === "turn" ? h("div.adv-why", next.why) : null,
    draftIsAdv ? h("div.adv-note", "Pencilled in. Play it: Enter.") : h("button.btn", { type: "button", "data-adv": "pencil", title: "Fill the three beats and the tender's act with these. Change any of them before you play. Key N.", onclick: pencil }, "[ N  Pencil it in ]"),
    stepPart ? [h("div.adv-note", "Or first, between turns:"), stepPart] : null];
  else if (stepPart) advBody = [careful ? h("div.adv-why", "Not worth a box on this room now: nothing in reach is worth one.") : null, stepPart];
  else if (careful) advBody = h("div.adv-do", "Not worth a box on this room now: nothing in reach is worth one.");
  else if (wmHere) advBody = h("div.adv-why", `With the watchman in the room: ${room.cover.length ? `hide in cover (${room.cover.map((c) => `the ${c.name}`).join(" or ")}), or ` : ""}stand off the spot his torch falls on${s.book || called ? "" : ", once the book on a landing has shown it"}. A turn of only hiding or standing costs no charge.`);
  else advBody = h("div.adv-why", "Nothing to advise here.");
  const adviceEl = h("div.ofc-advice", { role: "note", title: "ADVICE: what a careful visitor would do now." }, h("span.adv-h", "ADVICE"), advBody as HTMLElement);

  // ---- free things: walking, stowing, handing over (a landing's fixtures are on the stage)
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
  const freeBody: unknown[] = [
    room.exits.flatMap((j) => walkBtn(j, j, j === 7 ? "D" : "W")), room.back !== null ? walkBtn("back", room.back, "B") : null,
    p.hands.some((a) => a.hands < 2) || next?.act === "stow" ? h("div.row", mark(button("S  Stow hands on the tender", () => doFree("stow")), "stow")) : null,
    room.kind === "landing" ? h("div.ofc-line", "The shelf, the book, the tube and the lift are on the landing itself: their acts are free.") : null,
  ];
  const giveList = qIn ? E.handable(s, p, qIn) : [], takeList = qIn ? E.handable(s, qIn, p) : [];
  const giveBtn = (a: Art): HTMLElement | null => {
    const x = giveList.find((g) => g.art.id === a.id);
    return x && q ? mark(button(`to ${q.name}`, () => hand(true, a.id), { disabled: !x.ok, title: x.ok ? `Give ${q.name} the ${a.name}, free: ${x.why}.` : `Cannot: ${x.why}.` }), "give", a.id) : null;
  };
  const takeBtn = (a: Art): HTMLElement | null => {
    const x = takeList.find((g) => g.art.id === a.id);
    return x && q ? button("take", () => hand(false, a.id), { disabled: !x.ok, title: x.ok ? `Take the ${a.name} from ${q.name}, free: ${x.why}.` : `Cannot: ${x.why}.` }) : null;
  };
  const beside = q && qPlan ? h("div.said", h("b", { style: { color: "#8fc8ee" } }, "Beside you this turn: "), qPlan.me.map((a, c) => `${c + 1} ${qSteps?.[c]?.cover && !qSteps[c]!.entering ? `stays in the ${qSteps[c]!.cover}` : actText(a, room, q)}`).join("; "),
    qPlan.bot ? `; ${q.tender.name}, beat ${qPlan.bot[0] + 1}: ${botText(qPlan.bot, q, room).replace("shield you", `shield ${q.name}`)}` : "", called ? ". Calling the torch." : ".")
    : q && q.out === null && q.room !== p.room ? h("div.said.ofc-line", `${q.name} is in room ${q.room}, not in this turn.`) : null;

  // ---- the fixed line: the stage of play and what to do next, and one status line (or the warning in its place)
  const allIn = draft.me.every(Boolean), anyIn = draft.me.some(Boolean) || !!draft.bot;
  const planning = allIn ? `Turn pencilled${bad ? " with HARM on a red beat" : ""}: Enter plays it, or 1, 2, 3 to change a beat.` : anyIn ? `Planning beat ${ui.sel + 1} of 3: press an act on a thing in the room, or a floor mark to stand there.` : "";
  const head = p.over ? "OVERTIME: your card is full. Walk for a lift; reach it first and you keep everything."
    : resting ? `Turn ${p.turns} played: read the line under the room. Then plan the next turn, or walk on.`
    : wmHere ? planning || "Plan a turn here: beat 1 of 3, in cover or off his torch. A turn of only hiding is free."
    : planning || "Plan a turn: press an act on a thing in the room for beat 1, or walk, stow or tube for free.";
  const roughW = p.over ? [] : roughShort(s, p);
  const warn = wmHere && !p.over ? "THE WATCHMAN IS IN THIS ROOM: play a turn here before you leave, in cover or off his torch."
    : !wmHere && E.hunted(s) === null && E.projectWatch(s, 1)[0] === p.room && p.room !== 0 ? "The watchman walks into this room on the next tick: be gone, or in cover." : null;
  const tabs = drawerTabs(ui.drawer, (k) => { ui.drawer = ui.drawer === k ? null : k; redraw(); }, S.history.length === 0);
  const status = statusBar(head, p.over ? "bad" : "", [h("b", "ROOM"), `${p.room}, the ${room.name}  `, h("b", "TURN"), `${p.turns + 1}  `, h("b", "WATCHMAN"), `${watchShort}  `,
    h("b", "TONIGHT"), `${dept.name}: about ${E.cr(listed)}; ${prize ? `the ${prize.name} in room 6` : "the prize is out"}`, roughW.length ? h("span.amb", `  LAMP: ${roughW[0]}`) : ""], warn, tabs, ui.stage);

  // ---- the drawers
  const dirRows = E.directory(s).map((r) => [String(r.room), r.name, r.note]);
  const kinds = (xs: Keyed[], words: Record<string, string>) => [...new Set(xs.map((o) => o.letter))].map((l) => [h("b", l), ` ${words[l] ?? ""}  `]);
  const ACT_WORD: Record<string, string> = { s: "search", r: "read", t: "take", g: "sign", m: "stamp", p: "punch", d: "desk", f: "feed", o: "shoulder", e: "help", h: "hide", a: "stand" };
  const BOT_WORD: Record<string, string> = { i: "shield", l: "hold", x: "force", u: "tool", c: "carry", k: "pass key" };
  const drawerBody = (k: Drawer): unknown => {
    if (k === "book") return [q ? h("div.ofc-line", { style: { marginBottom: "4px" } }, h("span", { style: { color: "#8fc8ee" } }, `Lines in blue are ${q.name}'s.`), " The rest are yours.") : null, logPanel(S.log, q, p)];
    if (k === "dir") return [h("div.tbl-wrap", table(["Room", "", "Holds, and what is left"], dirRows)),
      note(sr.open ? "The strongroom is open." : `The strongroom's seal needs: ${E.missing(s, 6, sr).join(", ")}. It holds a wage packet of ${E.cr(sr.wage)}. ${sr.brute.cut === undefined ? "It is sealed with the Company press and no saw will open it." : `Otherwise saw it, ${E.num(sr.brute.cut - sr.cuts, "cut")}, and the packet pays nobody.`}`, prize ? ` The prize in it, the ${prize.name}, goes on your mantelpiece at ${E.cr(prize.value)}: it takes both hands and has to be walked out.` : " The prize has been taken out of it."),
      E.pending(s).length ? h("div.paper", E.pending(s).join("\n")) : null];
    if (k === "notes") return [
      h("p", h("b", "You and your tender. "), `You go in on foot. The small machine that comes with you is your tender, the ${p.tender.name}: it carries for you, and on one beat of each turn it does one act for you (shield you, hold a unit still, force a door, use its tool). The floor polisher, the shredder and the rest are the Company's units, working their rounds; the watchman walks the rooms with a torch.`),
      h("p", h("b", "The time card. "), "Every turn you play fills a box and so does every room you walk into, and the boxes marked w are your walk back to the nearest lift: stop before you spend into them."),
      h("p", h("b", "The watchman. "), "He moves a room for each box you fill, which is a tick. The corridor above the room says in how many ticks he is due in each room: be out of that room by then, or in cover."),
      h("p", h("b", "A turn. "), "Three beats, one act a beat. Choose a beat (1, 2, 3), then press an act on a thing in the room: it fills that beat and moves you to the next. Each thing has a tag; the bay under the pointer, or the one the chosen beat puts you in, opens its card with the acts. The mark on the floor of each bay says what standing there does on the chosen beat. The pale figures show where each beat puts you, and the lanes along the front of the floor where each of the Company's units will be. A bay hatched red is harm on that beat."),
      h("p", h("b", "The tube. "), `On a landing, paper and small things go up the tube at no cost, ${E.tubeOf(s)} a landing, and what goes up is yours whatever happens afterwards.`),
      known ? h("p", h("b", `${known.label}. `), known.text) : h("p", h("b", "Filed here. "), dept.filed),
      dept.floor === "Ground floor" ? null : h("p", h("b", `${dept.floor}: ${N.FLOOR[dept.floor]!.ask.label}. `), N.FLOOR[dept.floor]!.ask.text),
      roughLines(s, p).map((l) => h("p", l))];
    return h("div", { style: { lineHeight: "1.9" } }, h("b", "1 2 3"), " beat  ", kinds(opts, ACT_WORD), h("br"), "A letter acts on the open bay first; pressed again at once, it moves to the next of that kind.", h("br"), "tender: ", kinds(bots, BOT_WORD), h("br"),
      h("b", "N"), " the advised step, or pencil in the advised turn  ", h("b", "Enter"), " play  ", h("b", "Backspace"), " clear the beat  ", h("b", "V"), " see the last turn again", h("br"),
      h("b", "shift W B D"), " walk on, back, side door  ", h("b", "shift S T C L"), " stow, tube, clock, leave  ", h("b", "shift O"), " the watchman's book", h("br"),
      q && q.out === null ? [h("b", "shift M R K H G"), ` ${q.name.split(" ")[0]}'s orders`, h("br")] : null, h("b", "Esc"), " close a drawer", h("br"),
      "While a turn plays: ", h("b", "Space"), " holds it, ", h("b", "right arrow"), " steps a beat, ", h("b", "Esc"), " skips to the end.");
  };
  const drawerEl = ui.drawer ? h("div.ofc-drawer", { role: "dialog", "aria-label": DRAWERS.find(([k]) => k === ui.drawer)![1] },
    h("div.dr-h", h("span", DRAWERS.find(([k]) => k === ui.drawer)![1].toUpperCase()), button("Close", () => { ui.drawer = null; redraw(); }, { title: "Esc" })), h("div.dr-b", drawerBody(ui.drawer) as HTMLElement)) : null;

  // ---- on a telephone the stage, the advice and Play stay at the foot of the screen
  const dockAdv = p.over ? null : nextKey ? button("N  Do it", () => { doNext(); }) : showCareful && !draftIsAdv ? button("Pencil it in", pencil) : null;
  if (dockAdv) dockAdv.classList.add("dk-a");
  const dock = h("div.ofc-dock", h("div.dk-stage", head),
    h("div.dk-adv", next && nextKey ? `ADVICE: ${nextLabel()}` : showCareful ? `ADVICE: ${careful!.plan.me.map((a, c) => `${c + 1} ${actText(a, room, p)}`).join(", ")}` : "ADVICE: nothing to add"),
    h("div.dk-row", dockAdv, p.over ? null : button("Play the turn", play, { tone: bad ? "warn" : "go" })));

  // The line under the stage, two lines reserved: the last turn's account at rest, the room's line on walking in.
  const hint = p.over ? "" : `The bay under the pointer opens its card; the chosen beat's bay is open otherwise. The mark on each bay's floor says what standing there does on beat ${ui.sel + 1}.`;
  const caption = h("div.stg-cap", !resting && torchNote ? h("span.warnl", torchNote) : !resting && hint ? h("span.hint", hint) : null, resting ? [lp && lp.kind === "turn" && lp.seq === rest!.seq ? h("button.cap-btn", { type: "button", title: "See the last turn played out again. Key V.", onclick: replay }, h("span.k", "V"), "see it again") : null, h("span.digest", rest!.digest)] : null);
  // What you carry: in a short window one line, opened on demand; in a tall one, in full.
  const cl = `Hands ${E.held(p)}/${E.HANDS}, pockets ${p.pockets.length}/${E.POCKETS}, ${p.tender.name} ${p.tender.load.length}/${p.tender.frame}. Out now: ${N.homeText(N.takeHome(p, true))}`;
  const carrySec = h(`div.ofc-r-sec.carry${ui.carryOpen ? ".open" : ""}`, h("div.hd", h("span", "What you carry"), h("button.cs-tog", { type: "button", onclick: () => { ui.carryOpen = !ui.carryOpen; redraw(); } }, ui.carryOpen ? "close" : "open")),
    h("div.cs-sum", { title: cl }, cl), h("div.cs-full", carryPanel(ctx, s, p, doFree, mark, giveBtn)));
  const right = h("div.ofc-right",
    adviceEl,
    h("div.ofc-r-sec.cardsec", timeCard(ctx, s, p)),
    q ? mateStrip(ctx, s, p, q, beside, takeBtn) : null,
    h("div.ofc-r-sec.free", h("div.hd", h("span", "Between turns: free"), nextKey ? h("span", "N: the advised step") : null), freeBody as HTMLElement[]),
    carrySec);
  const phone = typeof matchMedia !== "undefined" && matchMedia("(max-width: 700px)").matches;
  const phoneList = h("div.ofc-phone", phone ? cards : null);
  const left = h("div.ofc-left", st.box, caption, phoneList, track, playRow);
  const night = h(`div.ofc-night${resting ? ".is-rest" : ""}`, { "data-own-keys": "" }, status, corridor(s, p, q, roughNear(s, p), () => { ui.drawer = "dir"; redraw(); }),
    h("div.ofc-main", left, right, drawerEl), dock);
  if (!phone) for (const c of cards) over.append(c);
  el.append(night);

  // ---- laid out: the open bay's card over its bay, the tags clear of one another, the floor marks
  const showBay = () => {
    const ob = openBay();
    for (const c of cards) c.classList.toggle("open", Number(c.dataset.sp) === ob);
    for (const t of tags) t.el.classList.toggle("hid", t.sp === ob);
    void 0;
    for (const m of markEls) m.classList.toggle("open", Number(m.dataset.sp) === ob);
    for (const x of harmEls) x.el.classList.toggle("hid", x.sp === ob);
    st.svg.querySelectorAll(".bay-lit").forEach((x) => x.remove());
    if (ob === null) return;
    L.back.append(sv("rect", { class: "bay-lit", x: bayL(n, ob) + 2, y: 0, width: bayW(n) - 4, height: FRONT + 24 }));
    placeCard(ob);
  };
  const placeCard = (sp: number) => {
    const card = cards[sp];
    if (!card || phone || !st.k) return;
    const inBay = st.things.filter((t) => t.spot === sp && t.kind !== "floor");
    const bottom = (inBay.length ? Math.min(...inBay.map((t) => t.top)) : BACK - 60) - 30;
    // A bay with much in it gets a wide card in two columns, so that it stays short.
    const many = card.querySelectorAll(".bc-t").length > 2;
    card.classList.toggle("wide", many);
    const cw = Math.min(W - 8, many ? 600 : Math.max(bayW(n) * 1.25, 310)), x0 = Math.max(4, Math.min(W - 4 - cw, bayX(n, sp) - cw / 2));
    card.style.left = pctX(x0); card.style.width = pctX(cw);
    card.style.maxHeight = `${Math.floor((H + st.top - 8) * st.k)}px`;
    const ht = card.offsetHeight / st.k;
    const top = Math.max(-st.top + 4, Math.min(bottom - ht, H - 4 - ht));
    card.style.top = pctY(top);
  };
  const placeTags = () => {
    if (!st.k) return;
    for (const b of bayNames) b.style.top = pctY(-st.top + 3);
    // Clear of the bay names and of every figure's own tag.
    const done: DOMRect[] = [...bayNames, ...st.svg.querySelectorAll(".fig-label, .fig-badge")].map((b) => b.getBoundingClientRect());
    const sorted = [...tags].sort((a, b) => b.y - a.y || a.x - b.x);
    for (const t of sorted) {
      t.el.style.top = pctY(Math.max(t.y, -st.top + 36));
      for (let guard = 0; guard < 8; guard++) {
        const r = t.el.getBoundingClientRect(), hit = done.find((d) => r.left < d.right + 2 && r.right > d.left - 2 && r.top < d.bottom + 1 && r.bottom > d.top - 1);
        if (!hit) break;
        const ny = parseFloat(t.el.style.top) / 100 * H - (r.bottom - hit.top + 2) / st.k;
        t.el.style.top = pctY(Math.max(-st.top + 36, ny));
        if (ny < -st.top + 36) break;
      }
      done.push(t.el.getBoundingClientRect());
    }
  };
  const layout = () => { fitStage(st); unstackLabels(st); placeTags(); showBay(); fitCap(caption); };
  const fitTop = () => { night.style.setProperty("--ofc-top", `${Math.round(night.getBoundingClientRect().top + window.scrollY)}px`); };
  fitTop();
  requestAnimationFrame(() => { layout(); requestAnimationFrame(layout); });
  const onResize = () => { fitTop(); requestAnimationFrame(layout); };
  window.addEventListener("resize", onResize);
  st.root.addEventListener("mousemove", (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest?.(".bay-card")) return;
    const r = st.root.getBoundingClientRect(), b = bayAt(n, (e.clientX - r.left) / st.k);
    if (b !== null && b !== ui.hoverBay) { ui.hoverBay = b; showBay(); }
  });
  st.root.addEventListener("mouseleave", () => { if (ui.hoverBay !== null) { ui.hoverBay = null; showBay(); } });
  st.root.addEventListener("click", (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest?.("button, .bay-card")) return;
    const r = st.root.getBoundingClientRect(), b = bayAt(n, (e.clientX - r.left) / st.k);
    if (b !== null) pinTo(b);
  });
  ambience("offices-night", { gain: 0.5 });
  // A walk just taken: you come in at the door, and the corridor's mark moves along.
  const wf0 = ui.walkFrom;
  if (wf0 && N.lastPlay && wf0.seq === N.lastPlay.seq) {
    ui.walkFrom = null;
    walkIn(st, figs, s, p, wf0.from, night, caption);
    // What the walk itself did (wading in, passing him in the doorway), stamped at the door you came in by.
    for (const e of N.lastPlay.trace.pre) {
      const word = LOOK[e.k].slip(e);
      if (!word) continue;
      over.append(placeAt(h(`div.slip.${toneOf(e)}`, word), Math.max(90, Math.min(W - 90, roleX(n, p.spot, "you"))), FRONT - 190, "-50%, -100%"));
      for (const nm of LOOK[e.k].sfx ?? []) sfx(nm, { gain: 0.6, delay: 0.5 });
    }
  }

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) || document.querySelector(".modal-wrap")) return;
    const k = e.key;
    let used = true;
    if (k === "Escape") { if (ui.drawer) { ui.drawer = null; redraw(); } else used = false; }
    else if (k === "n" || k === "N") { if (!doNext() && showCareful && !nextKey && !p.over) pencil(); }
    else if ((k === "v" || k === "V") && !e.shiftKey && resting) replay();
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
        const o = q ? ORDERS.find((x) => ORDER_KEY[x] === K) : undefined;
        if (o && q && q.out === null) giveOrder(ctx, o);
        else used = false;
      }
    } else if (k === "1" || k === "2" || k === "3") pickBeat(Number(k) - 1);
    else if (k === "Enter") { if (!p.over) play(); }
    else if (k === "Backspace" || k === "Delete") { touch(); draft.me[ui.sel] = null; redraw(); }
    else if (/^[a-zA-Z]$/.test(k) && !p.over) {
      // A letter acts in the open bay first; the same letter again at once moves on to the next of its kind.
      const Lk = k.toLowerCase(), now = Date.now(), ob = openBay();
      const byBay = <T,>(xs: T[], bay: Map<T, number>) => [...xs.filter((o) => bay.get(o) === ob), ...xs.filter((o) => bay.get(o) !== ob)];
      const mine = byBay(opts.filter((o) => o.letter === Lk), optBay), theirs = byBay(bots.filter((o) => o.letter === Lk), botBay);
      const again = ui.lastPress && ui.lastPress.k === Lk && now - ui.lastPress.at < CYCLE_MS ? ui.lastPress : null;
      if (mine.length) {
        if (again && again.beat !== "bot" && mine.length > 1) {
          const i = (again.i + 1) % mine.length;
          touch(); draft.me[again.beat] = mine[i]!.act; ui.lastPress = { ...again, i, at: now }; redraw();
        } else { ui.lastPress = { k: Lk, beat: ui.sel, i: 0, at: now }; pick(mine[0]!.act); }
      } else if (theirs.length) {
        const i = again && again.beat === "bot" ? (again.i + 1) % theirs.length : 0;
        ui.lastPress = { k: Lk, beat: "bot", i, at: now }; pickBot(theirs[i]!);
      } else used = false;
    } else used = false;
    // W is the whistle in the shell, and the whistle shows out anyone inside: a slip of the finger must not end the visit.
    if (k === "w" || k === "W") used = true;
    if (used) e.preventDefault();
  };
  document.addEventListener("keydown", onKey);
  // #offices/play-demo: the pencilled turn plays by itself after a second.
  let auto: number | null = null;
  if (ui.autoplay && !p.over) { ui.autoplay = false; auto = window.setTimeout(play, 1000); }
  return () => { document.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); st.dispose(); if (auto !== null) clearTimeout(auto); };
}

/** The reserved line under the stage never cuts its words: a long account is set a little smaller until it fits its two lines. */
export function fitCap(cap: HTMLElement): void {
  cap.style.fontSize = "";
  let px = parseFloat(getComputedStyle(cap).fontSize) || 13;
  for (let i = 0; i < 8 && cap.scrollHeight > cap.clientHeight + 1 && px > 10.5; i++) { px -= 0.5; cap.style.fontSize = `${px}px`; }
}
/** You walk in at the door you came through, your tender at your heels; the corridor's mark moves to this room. */
function walkIn(st: Stage, figs: Map<string, Fig>, s: Visit, p: Person, from: number, night: HTMLElement, cap: HTMLElement): void {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || /[?&]still=1/.test(location.search);
  const lone = night.querySelector<HTMLElement>(".cr-set.walking"), dest = night.querySelector<HTMLElement>(`.cr-set[data-room="${p.room}"]:not(.walking)`);
  const settle = () => { if (!lone) return; const m = lone.querySelector(".cr-mark.you"); if (m && dest) { dest.prepend(m); lone.remove(); } else { lone.style.left = corridorLeft(p.room); lone.classList.remove("walking"); } };
  if (lone && !reduce) {
    const a = lone.animate([{ left: corridorLeft(from) }, { left: corridorLeft(p.room) }], { duration: 700, easing: "ease-in-out", fill: "forwards" });
    void a.finished.then(settle, settle);
  } else settle();
  if (reduce) return;
  const you = figs.get("you"), tn = figs.get("tender");
  const backwards = from > p.room && from !== 7 && p.room !== 7 || (from === 7 && p.room === 2);
  const doorX = backwards ? W - 20 : 20;
  sfx("door-open", { gain: 0.6 });
  if (you) { const x = you.x; you.set(doorX, "walk"); void you.move(x, 800, "walk").then(() => { you.pose(p.cover ? "hide" : "stand"); sfx("door-shut", { gain: 0.4 }); }); }
  if (tn) { const x = tn.x; tn.set(doorX + (backwards ? 40 : -40)); void tn.move(x, 950); }
  for (let i = 0; i < 3; i++) sfx(s.wet?.includes(p.room) ? "step-wet" : "step", { delay: 0.15 + i * 0.25, gain: 0.5 });
  const line = roomWords(s.rooms[p.room]!.kind, p.walks + p.room, p.room, s.rooms[p.room]!.name);
  if (line) cap.replaceChildren(h("span.fresh", line));
  void CORRIDOR;
}
