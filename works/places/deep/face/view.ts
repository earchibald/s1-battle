/**
 * The face screen: the floor from above, the machines' condition, the lamp's forecast, the orders, the log.
 * A beat is stepped at once by the rules and then shown at about twice life speed; between beats the floor is paused
 * and waits for one order. DOM only here and in ./floor.ts.
 */
import type { Engine } from "../../../engine/api";
import { button, h } from "../../../ui/kit";
import { C, Floor, seatColour, snapOf, type Overlay, type Snap } from "./floor";
import { advise, taughtLine, type Advice } from "./lesson";
import { fightLesson, ruleOfThumb, type Operator, type SavedBeat } from "./operators";
import { BEAT_SECONDS, CALL_SECONDS, FACE_TICKETS, FLOORS, Face, MAX_BEATS, PLANT_DOES, PLANT_KEYS, PLANT_FLOOR, PLANT_NAME, REFUGES, WATER, inArea, isCall, isPlant, standingOn, zoneWord, type ActKey, type BeatReport, type Order, type PlantKey, type RefugeKey } from "./rules";
import { castIds, orderCode, orderOf, setupOf } from "./settle";
import type { FaceConfig, FaceOutcome } from "./types";
import { beatWords, clock, conditionWord, cycleWords, forecast, plantReading, resultWords, type Forecast } from "./words";

export interface ViewOptions {
  /** Play this many beats at once with a scripted operator before handing over (the demo page). */
  auto?: number;
  /** After `auto`, give one more scripted order and stop the picture this many ticks into it. */
  freezeAt?: number;
  operator?: Operator;
}

const LAMP_NAME: Record<FaceConfig["lamp"], string> = { stores: "Stores lamp", deputy: "Deputy's lamp", presentation: "Presentation lamp" };
const FLOOR_NAME: Record<string, string> = { aisle: "racking aisle", gallery: "pump gallery", apron: "furnace apron", stall: "stall cut in rock" };
const CALL_WORD: Partial<Record<ActKey, string>> = { press: "PRESS", tome: "TO ME", hold: "HOLD", switch: "SWITCH" };
/** An order in a word or two, for the held first order of a two-order beat. */
const ACT_WORD: Partial<Record<ActKey, string>> = { press: "press", tome: "to me", hold: "hold", switch: "switch", weld: "weld gun", fusee: "fusee", pump: "pump lever", same: "same again", ...PLANT_NAME };

const CSS = `
.face { font: 14px/1.45 var(--sans, system-ui, sans-serif); color: var(--ink, #e6eee3); }
.face-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 0; background: var(--green, #2f6b55); border: 1px solid var(--ink, #e6eee3); border-radius: 6px 6px 0 0; padding: 6px 12px; font: 12.5px var(--mono, monospace); text-transform: uppercase; letter-spacing: 0.06em; }
.face-head b { font: 400 25px/1 var(--head, sans-serif); letter-spacing: 0.06em; }
.face-head span::before { content: "|"; margin: 0 11px; opacity: 0.55; }
.face-head .face-now { color: var(--amber, #f0b63a); }
.face-main { display: grid; grid-template-columns: minmax(0, var(--face-w, 620px)) minmax(330px, 1fr); gap: 12px; align-items: start; background: var(--bg2, #1a2e28); border: 1px solid var(--line, #3c5a4e); border-top: none; padding: 12px; }
.face-left { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.face-floor { position: relative; }
.face-canvas { display: block; width: 100%; border: 1px solid var(--line, #3c5a4e); border-radius: 4px; background: #0c1a16; }
.face-over { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(4, 12, 9, 0.62); border-radius: 4px; }
.face-over[hidden] { display: none; }
.face-card { background: var(--bg2, #1a2e28); border: 2px solid var(--ink, #e6eee3); border-radius: 6px; padding: 14px 16px; width: min(470px, 92%); }
.face-card h3 { font: 400 30px/1.05 var(--head, sans-serif); letter-spacing: 0.05em; text-transform: uppercase; margin: 0 0 8px; }
.face-card p { margin: 0 0 7px; font-size: 13.5px; }
.face-side { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.face-box { background: #14261f; border: 1px solid var(--line, #3c5a4e); border-radius: 5px; padding: 7px 10px; }
.face-cap { font: 11px var(--mono, monospace); text-transform: uppercase; letter-spacing: 0.09em; color: var(--dim, #9db3a6); margin: 0 0 5px; }
.face-cap b { color: var(--ink, #e6eee3); font-weight: 500; }
.face-m { display: grid; grid-template-columns: 10px 1fr auto; gap: 1px 9px; align-items: center; padding: 4px 0; border-top: 1px solid rgba(255, 255, 255, 0.07); }
.face-m:first-of-type { border-top: none; }
.face-sw { width: 10px; height: 34px; border-radius: 2px; grid-row: span 2; }
.face-mname { font: 400 19px/1 var(--head, sans-serif); letter-spacing: 0.05em; text-transform: uppercase; }
.face-mname small { font: 11.5px var(--mono, monospace); color: var(--dim, #9db3a6); letter-spacing: 0.04em; margin-left: 8px; text-transform: none; }
.face-mwhere { font: 12px var(--mono, monospace); color: var(--dim, #9db3a6); grid-column: 2 / 4; }
.face-mwhere em { font-style: normal; color: var(--amber, #f0b63a); }
.face-bar { position: relative; display: flex; align-items: center; width: 176px; height: 18px; line-height: 1; background: #0c1a16; border: 1px solid var(--line, #3c5a4e); border-radius: 3px; overflow: hidden; }
.face-bar i { position: absolute; inset: 0 auto 0 0; }
.face-bar span { position: relative; font: 11.5px/1 var(--mono, monospace); padding-left: 6px; white-space: nowrap; text-shadow: 0 0 3px #000; }
.face-tag { font: 10.5px var(--mono, monospace); text-transform: uppercase; letter-spacing: 0.06em; padding: 1px 5px; border: 1px solid currentColor; border-radius: 3px; margin-left: 6px; vertical-align: 2px; }
.face-read { font-size: 13.5px; line-height: 1.42; margin: 0 0 4px; max-width: none; }
.face-read b { color: #fff3c4; font-weight: 600; }
.face-dim { color: var(--dim, #9db3a6); font-size: 12.5px; line-height: 1.4; margin: 0; max-width: none; }
.face-rowcap { font: 11px var(--mono, monospace); text-transform: uppercase; letter-spacing: 0.08em; color: var(--dim, #9db3a6); margin: 6px 0 3px; }
.face-rowcap:first-child { margin-top: 0; }
.face-row { display: flex; flex-wrap: wrap; gap: 5px 8px; align-items: flex-start; }
.face-row.face-mid { align-items: center; }
.face-cell .btn, .face-row .btn { padding: 5px 8px; }
.face-cell { display: flex; flex-direction: column; gap: 2px; width: min-content; }
.face-cell .btn { text-align: left; white-space: nowrap; }
.face-key { display: inline-block; margin-left: 7px; padding: 0 4px; border: 1px solid var(--dim, #9db3a6); border-radius: 3px; color: var(--dim, #9db3a6); font-size: 11px; }
.btn-go .face-key { border-color: currentColor; color: inherit; opacity: 0.75; }
.face-sub { font: 11px/1.3 var(--mono, monospace); color: var(--dim, #9db3a6); }
.face-on.btn { border-color: #fff3c4; color: #fff3c4; }
.face-flash { font: 12px var(--mono, monospace); color: var(--amber, #f0b63a); min-height: 17px; margin-top: 5px; }
.face-log { background: #0c1a16; border: 1px solid var(--line, #3c5a4e); border-radius: 5px; padding: 8px 10px; font: 12.5px/1.45 var(--mono, monospace); }
.face-log p { margin: 0 0 5px; max-width: none; color: #9db3a6; }
.face-log p:first-of-type { color: var(--ink, #e6eee3); }
.face-log b { color: var(--amber, #f0b63a); font-weight: 500; margin-right: 8px; }
.face-first { border-color: var(--amber, #f0b63a); }
.face-first p { margin: 0 0 5px; font-size: 13.5px; line-height: 1.42; max-width: none; }
.face-first p.face-try-line { margin: 0; color: #fff3c4; font-weight: 600; }
.face-tip.btn { border-color: var(--amber, #f0b63a); box-shadow: 0 0 0 2px rgba(240, 182, 58, 0.35); }
.face-tipped { color: var(--amber, #f0b63a); text-transform: uppercase; letter-spacing: 0.08em; }
.face-choice { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
@media (max-width: 1000px) { .face-main { grid-template-columns: 1fr; } }
@media (max-width: 520px) { .face-choice { grid-template-columns: minmax(0, 1fr); } }
/* A phone: the head in two lines, the floor first and held at the top while the lamp, the strip and the orders scroll
   under it, the condition and the beat report after the orders, buttons a thumb can press, the card inside the floor. */
@media (max-width: 700px) {
  .face-head { gap: 2px 14px; padding: 6px 10px; font-size: 11.5px; }
  .face-head b { flex-basis: 100%; font-size: 22px; margin-bottom: 2px; }
  .face-head span::before { content: none; }
  .face-main { padding: 8px 6px; gap: 8px; }
  .face-left, .face-side { display: contents; }
  .face-floor { order: 0; }
  .face-side > * { order: 1; }
  .face-log { order: 2; }
  .face-side > .face-cond { order: 3; }
  .face-m { grid-template-columns: 10px minmax(0, 1fr); }
  .face-sw { grid-row: span 3; height: auto; align-self: stretch; }
  .face-mname small { display: block; margin: 3px 0 0; }
  .face-bar { grid-column: 2; width: 100%; }
  .face-mwhere { grid-column: 2; }
  .face .btn { min-height: 38px; }
  .face-over { align-items: flex-start; overflow-y: auto; padding: 6px 0; }
  .face-card { padding: 10px 12px; width: 96%; }
  .face-card h3 { font-size: 24px; }
  .face-card p { font-size: 13px; margin-bottom: 5px; }
}
@media (max-width: 700px) and (min-height: 600px) {
  .face-floor { position: sticky; top: 0; z-index: 2; justify-self: center; width: min(100%, calc((100vh - 150px) * 0.5 * 620 / 648)); background: var(--bg2, #1a2e28); padding-bottom: 4px; }
}
@media (hover: none) { .face-key { display: none; } }
`;

function injectStyle() {
  if (document.getElementById("face-style")) return;
  const s = document.createElement("style");
  s.id = "face-style";
  s.textContent = CSS;
  document.head.append(s);
}

export function mountFaceView(el: HTMLElement, cfg: FaceConfig, engine: Engine, opts: ViewOptions = {}): Promise<FaceOutcome> {
  return new Promise<FaceOutcome>((resolve) => {
    injectStyle();
    // A new operator's first face: one unit, one refuge, and the fight in which the first order is plainly right.
    const lesson = !!cfg.firstTime && cfg.units.length === 1 && opts.auto === undefined;
    // The same face the descent settles from the save when the screen stops showing it (./settle.ts).
    const face = new Face(setupOf(cfg));
    /** The refuge and every order given, as the save keeps them. */
    const given: string[] = [];
    const record = (o: Order | "withdraw" | null) => {
      if (o) given.push(orderCode(o));
      cfg.onOrders?.(face.refuge, [...given]);
    };
    /** The refuges that look onto this floor. With one only there is no choice before the bell. */
    const seats = Object.keys(FLOORS[face.floor].refuges) as RefugeKey[];
    let advice: Advice | null = null;
    const fighterIds = castIds(cfg);
    const two = face.units().length > 1;
    /** A neighbour's machine with the player's, and who keeps it. */
    const keeper = (i: number): string => cfg.mateKeepers?.[face.mates().indexOf(i)] ?? "a neighbour";
    const withYou = face.mates().map((i) => `${face.name(i)}, kept by ${keeper(i)}`);
    const speed = Math.max(0.5, Math.min(8, cfg.speed ?? 2));
    const idOf = (id: string) => face.ids.indexOf(id);

    type Phase = "refuge" | "order" | "play" | "over";
    let phase: Phase = cfg.refuge || lesson || opts.auto !== undefined || seats.length < 2 ? "order" : "refuge";
    let lampAim = face.lamp;
    let reading: Forecast | null = null;
    let extra: Forecast | null = null;
    let flash = "";
    let confirmWithdraw = false;
    let snap: Snap = snapOf(face);
    let frames: Snap[] = [];
    let fed = 0;
    let shown = 0;
    let raf = 0;
    let playStart = 0;
    let done = false;
    const log: { head: string; text: string }[] = [];
    /** The report on the beat being shown: it goes in the log when the floor stops. */
    let pending: { head: string; text: string } | null = null;
    let machBox: HTMLElement | null = null;
    /** Every beat as it stood before its order, for the after-fight line. */
    const saved: SavedBeat[] = [];
    let lessonLine: string | null = null;
    /** What the operator did this beat, for the strip under the floor while it runs. */
    let said = "";
    /** Two orders this beat (tickets shotfirer.2, signalman.3): on, and the first order once given and held. */
    let twoMode = false;
    let held: ActKey | null = null;
    /** The item of plant the lamp is reading on the Shot-firer's third ticket, if any. */
    let plantAim: PlantKey | null = null;
    /** Beats a Same again still stands for, on the Foreman's order. */
    let sameLeft = 0;

    /* ---------------------------------------------- DOM ---------------------------------------------- */
    const head = h("div.face-head");
    const clockEl = h("span");
    const canvas = h("canvas.face-canvas") as HTMLCanvasElement;
    const over = h("div.face-over", { hidden: true });
    const side = h("div.face-side");
    const logBox = h("div.face-log");
    const root = h("div.face", { "data-own-keys": "1" }, head, h("div.face-main", h("div.face-left", h("div.face-floor", canvas, over), logBox), side));
    el.append(root);
    const floor = new Floor(canvas, face);

    /** Keep the whole floor on the screen under the shell's strip: narrow it on a short window, and bring it into view. */
    function fit() {
      const strip = document.getElementById("strip")?.offsetHeight ?? 0;
      const room = window.innerHeight - strip - head.offsetHeight - 44;
      root.style.setProperty("--face-w", `${Math.max(400, Math.min(620, Math.floor((room * 620) / 648)))}px`);
      root.style.scrollMarginTop = `${strip + 6}px`;
    }

    // The head line names the floor the fight is on, and the horizon's hazard when there is one.
    const floorName = [FLOORS[face.floor].name, face.horizon.note].filter(Boolean).join(", ");
    const dark = face.horizon.key === "old";
    const classOf = (i: number): string => {
      const f = face.machines[i]!.fighter;
      let cls = "";
      if (f.grade) {
        try { cls = engine.classInfo(f.grade).label; } catch { cls = `Class ${f.grade}`; }
      }
      const u = face.isUnit(i);
      return [f.kind, cls, u && !f.grade && f.points !== 60 ? `${f.points} points` : "", u && face.edges[i]! > 1 ? "on its own ground, plated up" : u && face.edges[i]! < 1 ? "stripped for the level" : ""].filter(Boolean).join(", ");
    };

    function overlayNow(paused: boolean): Overlay {
      const refuge = phase === "refuge" ? null : face.refuge;
      const keys = face.plant;
      return {
        refuge,
        spot: face.spot,
        // While the floor waits, the water shown is the coming beat's.
        water: phase === "order" ? face.waterNext() : face.water,
        reach: face.reach,
        lamp: refuge ? face.lamp : -1,
        aim: refuge ? lampAim : -1,
        mark: two && face.unitsAlive().length > 1 ? face.markIndex() : null,
        path: paused && phase === "order" && reading ? reading.path : null,
        pathOf: reading?.about ?? face.lamp,
        plant: refuge ? keys.map((key, i) => ({ key, hot: String(i + 1), spent: face.spent.includes(key) })) : [],
        patch: paused && phase === "order" && plantAim ? plantReading(face, plantAim)?.patch : undefined,
        caption:
          phase === "refuge" ? "Before the bell. Choose a refuge." : phase === "order" ? `Beat ${face.beats + 1}: the floor waits on your order${face.dischargeIn(face.beats) ? `. It discharges ${FLOORS[face.floor].live!.at} s in` : ""}` : phase === "play" ? `Beat ${face.beats}. ${said}` : "The fight is over",
        paused,
      };
    }

    function drawPaused() {
      cancelAnimationFrame(raf);
      const t0 = performance.now();
      const loop = () => {
        if (!root.isConnected) return dispose();
        const fxT = snap.t + ((performance.now() - t0) / 1000) * speed;
        floor.draw(snap, overlayNow(true), fxT);
        if (floor.busy(fxT) && performance.now() - t0 < 2500) raf = requestAnimationFrame(loop);
      };
      loop();
    }

    function setClock(t: number) {
      clockEl.textContent = `Floor clock ${clock(t)} of 3:00`;
    }

    function render() {
      // Head.
      const beatNo = phase === "play" || phase === "over" ? face.beats : face.beats + 1;
      const strip: (HTMLElement | null)[] = [
        h("b", "The Face"),
        h("span", cfg.title),
        floorName ? h("span", floorName) : null,
        h("span", phase === "refuge" ? "Before the bell" : `Beat ${Math.min(beatNo, MAX_BEATS)} of ${MAX_BEATS}`),
        clockEl,
        phase === "refuge" ? null : h("span", `Refuge ${face.refuge}, ${REFUGES[face.refuge].name}`),
        h("span.face-now", phase === "order" ? "Your order" : phase === "play" ? "Beat running" : phase === "over" ? "Over" : "Choose a refuge"),
      ];
      head.replaceChildren(...strip.filter((x): x is HTMLElement => x !== null));
      setClock(face.world.fightTime);

      machBox = machinesBox();
      side.replaceChildren(machBox, ...(phase === "refuge" ? [refugeBox(), ...(face.post ? [postBox()] : [])] : phase === "over" ? [] : [...(face.post ? [postBox()] : []), lampBox(), ...(lesson ? [firstBox()] : []), ordersBox()]));
      logBox.replaceChildren(
        h("div.face-cap", "Beat report"),
        ...(log.length ? log.slice(0, 4).map((l) => h("p", h("b", l.head), l.text)) : [h("p", phase === "refuge" ? "The bell has not gone." : "The bell has gone. Nothing has happened yet.")]),
        // The face's first words, with a neighbour's machine on the floor: said once, until the first beat is reported.
        ...(withYou.length && log.length < 2 ? [h("p", h("b", "With you on the floor"), `${withYou.join(" and ")}. It fights on its own card and goes for the unit your lamp is on, or the nearest unit when the lamp is on none. Your calls go to ${face.name(0)} only. A machine in the way of a blade, a fusee or the plant is hit like any other, yours and your neighbour's as well. The face is won when no unit is left, whichever of the two is standing, and lost only when both are out.`)] : []),
      );

      if (phase === "over") {
        const r = resultWords(face);
        // The one beat where a different order would have changed most, worked out once from the saved beats.
        // On the first face the card judges by the strip's own orders (./lesson.ts, taughtLine), so the two agree.
        if (lessonLine === null) lessonLine = face.outcome?.reason === "withdrew" || !saved.length ? "" : lesson ? taughtLine(saved).line : fightLesson(saved);
        if (lessonLine) r.lines.push(lessonLine);
        over.hidden = false;
        over.replaceChildren(h("div.face-card", h("h3", r.head), r.lines.map((l) => h("p", l)), h("div.face-row", button("Continue", finish, { tone: "go" }), h("span.face-key", "Enter"))));
      } else {
        over.hidden = true;
      }
    }

    function machinesBox(): HTMLElement {
      const box = h("div.face-box.face-cond", h("div.face-cap", "Condition"));
      const live = phase === "play";
      for (let i = 0; i < face.ids.length; i++) {
        const b = face.bot(i);
        const full = b.def.stats.hp;
        // While a beat is being shown the card follows the picture, not the result already worked out.
        const s = live ? snap.bots[i]! : null;
        const alive = s ? s.alive : b.alive;
        const hp = s ? s.hp : b.hp;
        const frac = s ? s.frac : b.hpFrac;
        const out = s ? s.out : b.eliminated;
        const tags: HTMLElement[] = [];
        if (phase !== "refuge" && face.lamp === i && alive) tags.push(h("span.face-tag", { style: { color: C.lamp } }, "lamp"));
        if (two && face.isUnit(i) && alive && !live && face.markIndex() === i && face.unitsAlive().length > 1) tags.push(h("span.face-tag", { style: { color: C.amber } }, "marked"));
        if (!face.isUnit(i) && i > 0 && alive && !live) {
          const t = face.ids.indexOf(face.mateTarget(b));
          if (t >= 0) tags.push(h("span.face-tag", { style: { color: seatColour(face, i) } }, `goes for ${face.name(t)}`));
        }
        let where: (string | HTMLElement)[];
        if (!alive) where = [out === "pitted" ? "Down the pit." : "Out, on the floor."];
        else if (s) where = [`${zoneWord(s)}${s.stun > 0.5 ? ", stalled" : s.z > 0.05 ? ", in the air" : s.burn > 0 ? ", alight" : ""}.`];
        else {
          const on = standingOn(b);
          const other = i === 0 ? face.markIndex() : face.isUnit(i) ? (face.oursAlive()[0] ?? 0) : Math.max(0, face.ids.indexOf(face.mateTarget(b)));
          const gap = Math.hypot(b.p.x - face.bot(other).p.x, b.p.y - face.bot(other).p.y);
          const state = b.stun > 0.5 ? ", stalled" : b.airborne ? ", in the air" : b.heldBy ? ", held" : b.burn > 0 ? ", alight" : "";
          where = [`${zoneWord(b.p)}${state}`];
          if (on.length) where.push(", on ", h("em", on.map((k) => PLANT_FLOOR[k]).join(" and ")));
          where.push(`. ${Math.round(gap)} m from ${face.name(other)}.`);
          if (phase === "order") where.push(face.inReach(i) ? " Fusee reaches." : " Out of fusee reach.");
        }
        box.append(
          h("div.face-m",
            h("div.face-sw", { style: { background: alive ? seatColour(face, i) : "#3a4440" } }),
            h("div.face-mname", face.name(i), h("small", `${i === 0 ? "yours, " : face.isUnit(i) ? "" : `with you, kept by ${keeper(i)}, on its own card, `}${classOf(i)}`), tags),
            h("div.face-bar", { title: `${Math.round(hp)} of ${full}` },
              // A neighbour's machine's bar is in the friendly colour while it is sound, so it is told from yours at a glance.
              h("i", { style: { width: `${Math.round(frac * 100)}%`, background: !alive ? "#3a4440" : frac > 0.5 ? (i > 0 && !face.isUnit(i) ? "#2f8f7a" : "#3f8a6d") : frac > 0.25 ? "#a97a1c" : "#a8432e" } }),
              h("span", alive ? `${Math.round(frac * 100)}%  ${Math.round(hp)}/${full}  ${conditionWord(frac)}` : "out")),
            h("div.face-mwhere", where),
          ),
        );
      }
      return box;
    }

    function refugeBox(): HTMLElement {
      const pick = (k: RefugeKey) => () => chooseRefuge(k);
      const card = (k: RefugeKey) => {
        const r = REFUGES[k];
        const plant = FLOORS[face.floor].refuges[k]?.plant ?? [];
        return h("div.face-cell", { style: { maxWidth: "none" } },
          button(`Park in refuge ${k}`, pick(k), { tone: "go" }),
          h("div.face-sub", `Key ${k}. The ${r.name}. ${plant.length ? `Works the ${plant.map((p) => PLANT_NAME[p]).join(", ")}.` : "No levers."}`));
      };
      return h("div.face-box",
        h("div.face-cap", "Before the bell: ", h("b", "the refuge")),
        h("p.face-read", "Your machine drives itself. You sit in a refuge at the edge of the floor with a lamp, a little kit and the levers for some of the chamber's plant. You cannot change refuge once the bell has gone."),
        h("p.face-dim", `A fusee reaches ${face.reach} m from the middle of the refuge's wall. "To me" brings your machine to the floor under it.`),
        face.floor !== "aisle" ? h("p.face-dim", FLOORS[face.floor].ask) : null,
        h("div.face-choice", { style: { marginTop: "8px" } }, ...seats.map(card)),
        h("p.face-dim", { style: { marginTop: "8px" } }, `Kit carried: weld gun ${face.welds}, fusees ${face.fusees}, ${LAMP_NAME[cfg.lamp].toLowerCase()}. Tools are counted across the whole descent.`),
      );
    }

    function lampBox(): HTMLElement {
      const box = h("div.face-box");
      const i = face.lamp;
      box.append(h("div.face-cap", `${LAMP_NAME[cfg.lamp]} on `, h("b", face.name(i)), phase === "order" ? ": the coming beat" : ""));
      if (phase === "over") box.append(h("p.face-dim", "Nothing more to read."));
      else if (phase === "play") box.append(h("p.face-dim", "The beat is running. The lamp reads again when the floor stops."));
      else if (!reading) box.append(h("p.face-read", face.lampBlind(i) ? `Stores hold no card for ${face.name(i)}: the lamp reads nothing of it. Lamp your own machine to read that.` : `Nothing to read: ${face.name(i)} is out.`));
      else {
        box.append(h("p.face-read", reading.text));
        // Lampman's ticket 4b: the lamp names what the machine is going for.
        if (cfg.flags?.["ticket.lampman.4b"] && reading.target) box.append(h("p.face-read", h("b", "Its target: "), `${reading.target}.`));
        if (cfg.lamp !== "stores" && !dark) box.append(h("p.face-read", h("b", `Floor timer on ${face.name(0)}: `), reading.floor));
        if (cfg.lamp === "presentation") {
          if (extra) box.append(h("p.face-read", h("b", "One call read: "), extra.text));
          else {
            const read = (act: ActKey) => () => {
              extra = forecast(face, face.lamp, act);
              render();
            };
            box.append(h("div.face-row.face-mid", h("span.face-sub", "Read one call this beat:"), button("Press", read("press")), button("To me", read("tome")), button("Hold", read("hold"))));
          }
        }
      }
      // Shot-firer's third ticket: the lamp turned on an item of plant reads the patch it acts on.
      const pr = phase === "order" && plantAim ? plantReading(face, plantAim) : null;
      if (pr) box.append(h("p.face-read", h("b", "On the plant: "), pr.text));
      // The Old Workings have no lighting: the lamp reads the lamped machine and nothing of the floor's timer.
      if (phase === "order") box.append(h("p.face-dim", `${reading ? "The dotted line on the floor is its track. " : ""}${dark ? "No lighting on this level: the lamp does not reach the floor's own timer. Count it from the beat reports." : `Floor's own timer, coming beat: ${cycleWords(face)}.`}`));
      return box;
    }

    /** A pit official or a boss: the manner it is in, and the change it has given notice of. */
    function postBox(): HTMLElement {
      const P = face.post!;
      // Between beats the manner shown is the coming beat's.
      const two = phase === "order" ? face.phaseIn(face.beats) === 2 : face.phase === 2;
      const due = !two && face.turnAt !== Infinity;
      return h("div.face-box",
        h("div.face-cap", P.rank === "official" ? "Pit official: " : "The horizon's post: ", h("b", face.name(1)), two ? ", second manner" : ", first manner"),
        h("p.face-read", face.postWords(two ? P.two : P.one)),
        due ? h("p.face-read", h("b", `From beat ${face.turnAt + 1}: `), face.postWords(P.two)) : null,
        !two && !due ? h("p.face-dim", `The manner changes at ${Math.round(P.half * 100)}% condition or at beat ${P.byBeat}, whichever is first, with a beat's notice in the report.`) : null);
    }

    /** A new operator's first face: what a beat is, what the lamp is for, and the order to try this beat. */
    function firstBox(): HTMLElement {
      return h("div.face-box.face-first",
        h("div.face-cap", h("b", "Your first face")),
        h("p", `The floor stops every five seconds, which is a beat, and waits for one order from you: ${face.name(0)} does the fighting.`),
        h("p", `The lamp reads what the machine it is on means to do in the coming beat if you say nothing: it is on ${face.name(face.lamp)}, and its reading is above.`),
        h("p.face-try-line", phase === "order" && advice ? advice.text : "The beat is running: watch what the order did, then read the lamp again."));
    }

    function cell(label: string, key: string, sub: string, act: () => void, o: { disabled?: boolean; tone?: "go" | "warn"; on?: boolean; title?: string; tip?: boolean } = {}): HTMLElement {
      const b = button(label, act, { disabled: o.disabled || phase !== "order", tone: o.tone, title: o.title });
      if (o.on) b.classList.add("face-on");
      if (o.tip && phase === "order") b.classList.add("face-tip");
      if (key) b.append(h("span.face-key", key));
      return h("div.face-cell", b, o.tip && phase === "order" ? h("div.face-sub.face-tipped", "try this") : null, sub ? h("div.face-sub", sub) : null);
    }

    function ordersBox(): HTMLElement {
      const box = h("div.face-box");
      const aim = lampAim;
      const why = (act: ActKey) => face.illegal({ lamp: aim, act });
      const give = (act: ActKey) => () => giveOrder(act);
      box.append(h("div.face-cap", h("b", "One order a beat"), phase === "order" ? "" : " (the beat is running)"));

      // Lamp.
      box.append(h("div.face-rowcap", "Lamp: free, moves with your order"));
      const lampRow = h("div.face-row");
      for (let i = 0; i < face.ids.length; i++) {
        if (!face.bot(i).alive) continue;
        lampRow.append(cell(`Lamp on ${face.name(i)}`, aim === i ? "" : "L", aim === i ? (face.lamp === i ? "it is here" : "moves with your order") : "", () => setAim(i), { on: aim === i }));
      }
      box.append(lampRow);
      // Shot-firer's third ticket: the lamp may be turned on an item of plant to read what it acts on. It costs no order.
      if (face.flag(FACE_TICKETS.readPlant) && face.plant.length) {
        box.append(h("div.face-rowcap", "Read the plant: free, on your Shot-firer's ticket"));
        box.append(h("div.face-row", ...face.plant.map((k) => cell(`Read the ${PLANT_NAME[k]}`, "", plantAim === k ? "read above" : "", () => { plantAim = plantAim === k ? null : k; render(); drawPaused(); }, { on: plantAim === k }))));
      }

      // Calls.
      box.append(h("div.face-rowcap", `Calls: free, held ${CALL_SECONDS} seconds`));
      const target = face.name(face.markIndex());
      const tip = (act: ActKey) => lesson && advice?.act === act;
      const calls = h("div.face-row",
        cell("Press", "P", `go at ${target}`, give("press"), { tip: tip("press"), disabled: !!why("press") }),
        cell("To me", "T", face.floor === "aisle" ? `under refuge ${face.refuge}` : face.toMeWords, give("tome"), { tip: tip("tome"), disabled: !!why("tome") }),
        cell("Hold", "H", face.dischargeIn(face.beats) ? "stand still: the floor discharges" : "stop and face it", give("hold"), { tip: tip("hold"), disabled: !!why("hold") }),
      );
      if (two) calls.append(cell("Switch target", "X", face.unitsAlive().length > 1 ? `go at ${face.name(face.unitsAlive().find((i) => i !== face.markIndex()) ?? 1)}` : "no second unit", give("switch"), { disabled: !!why("switch") }));
      // Flagman's ticket: once a fight, every machine on the floor is drawn on to the refuge for a beat.
      if (face.flag(FACE_TICKETS.draw)) calls.append(cell("Show the flag", "D", face.drawUsed ? "shown this fight" : `once a fight: all to refuge ${face.refuge} for a beat`, give("draw"), { disabled: !!why("draw") }));
      box.append(calls);
      // Two orders in one beat, on the Shot-firer's second ticket (two items of plant) or the Signalman's third (a call and one more).
      const twoPlant = face.flag(FACE_TICKETS.twoPlant), callOn = face.flag(FACE_TICKETS.callOn);
      if (twoPlant || callOn) {
        const what = [twoPlant ? "two items of plant" : "", callOn ? "a call with plant or a tool" : ""].filter(Boolean).join(", or ");
        box.append(h("div.face-row.face-mid",
          cell(twoMode ? (held ? `Held: ${ACT_WORD[held] ?? held}` : "Two orders: on") : "Two orders this beat", "A", held ? "now give the second" : `${what}, on your ticket`, toggleTwo, { on: twoMode })));
      }

      // Tools.
      box.append(h("div.face-rowcap", "Tools: what is left for the whole descent"));
      const fuseeWhy = why("fusee");
      box.append(h("div.face-row",
        cell("Weld gun", "W", `${face.welds} left. Mends ${Math.round(face.horizon.weldFrac * 100)}%${face.rearmable() ? `, and re-arms the ${PLANT_NAME[face.rearmable()!]}` : ""}`, give("weld"), { disabled: !!why("weld"), tone: "warn" }),
        cell("Fusee", "F", face.fusees <= 0 ? "none left" : fuseeWhy ? `${face.fusees} left. ${face.name(aim)} is out of reach` : aim === 0 ? `${face.fusees} left. The lamp is on your own machine: it would stall ${face.name(0)}` : !face.isUnit(aim) ? `${face.fusees} left. The lamp is on ${face.name(aim)}, with you: it would stall it` : `${face.fusees} left. Stalls the lamped machine, ${face.name(aim)}`, give("fusee"), { disabled: !!fuseeWhy, tone: "warn" }),
      ));

      // The Wet Levels: the water and the pump lever.
      if (face.wet) {
        const next = face.waterNext();
        box.append(h("div.face-rowcap", "Water: a machine in it drives at about half speed"));
        box.append(h("div.face-row", cell("Pump lever", "U", next > 0 ? `water over ${next} m this beat. Thrown, the floor is dry for ${WATER.pumpBeats} beats` : `dry this beat. It comes on at beat ${face.dryUntil + 1}`, give("pump"), { disabled: !!why("pump"), tone: "warn" })));
      }

      // Plant.
      box.append(h("div.face-rowcap", face.floor === "aisle" ? "Plant: once a fight, live for the beat, on any machine there" : face.plant.length ? `Plant on the ${FLOORS[face.floor].name}: live for the beat, on any machine there` : `The ${FLOORS[face.floor].name}: no levers`));
      if (face.floor !== "aisle") box.append(h("p.face-dim", FLOORS[face.floor].ask));
      const plantRow = h("div.face-row");
      face.plant.forEach((k: PlantKey, n) => {
        const spent = face.spent.includes(k);
        const left = face.chargesLeft(k);
        const on: string[] = [];
        for (let i = 0; i < face.ids.length; i++) if (inArea(face.bot(i), k)) on.push(face.name(i));
        const label = PLANT_NAME[k].charAt(0).toUpperCase() + PLANT_NAME[k].slice(1);
        // Fuse-setter's ticket: once a fight a spent item is reset and worked in the same order.
        const canReset = spent && !face.illegal({ lamp: aim, act: k, reset: k });
        if (canReset) plantRow.append(cell(`Reset the ${PLANT_NAME[k]}`, String(n + 1), "once a fight: reset and work it", () => giveOrder(k, { reset: k }), { tone: "warn", title: PLANT_DOES[k] }));
        else plantRow.append(cell(label, String(n + 1), spent ? "spent" : `${left > 1 ? `${left} left. ` : ""}${on.length ? `${on.join(" and ")} on it` : "nobody on it"}`, give(k), { disabled: spent, tone: "warn", title: PLANT_DOES[k], tip: tip(k) }));
      });
      box.append(plantRow);

      // Nothing, same again, withdraw.
      box.append(h("div.face-rowcap", "Or nothing"));
      const same = face.resolve("same");
      const last = h("div.face-row",
        cell("Say nothing", "Space", lampAim !== face.lamp ? "only the lamp moves" : "it does as it sees fit", give("wait"), { tone: "go", tip: tip("wait") }),
        cell("Same again", "S", same === "wait" ? "last beat: no call" : `${same === "tome" ? "to me" : same} again${face.sameRun() > 1 ? `, for up to ${face.sameRun()} beats` : ""}`, give("same"), { disabled: same === "wait" }),
      );
      if (cfg.canWithdraw) last.append(cell(confirmWithdraw ? "Confirm: signal the winder" : "Withdraw", "Q", confirmWithdraw ? "press again to leave" : "leave. It is reported", withdraw, { tone: "warn" }));
      else last.append(cell("Withdraw", "Q", "not from this face", withdraw, { disabled: true, title: noWithdraw }));
      box.append(last, h("div.face-flash", flash));
      return box;
    }

    /* --------------------------------------------- orders -------------------------------------------- */

    function readLamp() {
      if (!face.outcome && !face.bot(face.lamp).alive) {
        face.lamp = face.bot(0).alive && !face.unitsAlive().length ? 0 : face.markIndex();
        lampAim = face.lamp;
      }
      reading = face.lampBlind(face.lamp) ? null : forecast(face, face.lamp, "wait");
      extra = null;
      advice = lesson && !face.outcome ? advise(face) : null;
    }

    function chooseRefuge(k: RefugeKey) {
      if (phase !== "refuge" || !seats.includes(k)) return;
      face.refuge = k;
      phase = "order";
      // The bell has gone: from here the face is begun, and the save keeps where the operator sits.
      record(null);
      readLamp();
      render();
      drawPaused();
    }

    function setAim(i: number) {
      if (phase !== "order" || !face.bot(i).alive) return;
      lampAim = i;
      // A neighbour's machine goes for the unit the lamp is on: the card shows where it will go in the coming beat.
      // (The beat sets the aim again from the order before it steps, so this changes nothing in the fight.)
      face.aim = i;
      flash = i === face.lamp ? "" : `The lamp goes to ${face.name(i)} with your next order.${face.mates().length && face.isUnit(i) ? ` ${face.mates().map((m) => face.name(m)).join(" and ")} goes for it.` : ""} Its reading comes when the beat is over.`;
      confirmWithdraw = false;
      render();
      drawPaused();
    }

    /** Step the beat in the rules, keep every tick's picture, and say what it was. */
    function stepBeat(o: Order): { frames: Snap[]; rep: BeatReport } {
      const t0 = face.world.fightTime;
      const hp0 = face.own.hp;
      const before = snapOf(face);
      const out: Snap[] = [];
      saved.push({ before: face.clone(), order: o });
      const rep = face.runBeat(o, (ev) => out.push(snapOf(face, ev)));
      const words = [...rep.notes, ...beatWords(face, rep)];
      if (words.length === rep.notes.length) words.push("No blows landed.");
      flushLog();
      said = rep.notes.join(" ");
      pending = { head: `Beat ${rep.beat}, ${clock(rep.t0)} to ${clock(rep.t1)}`, text: words.join(" ") };
      // What the order itself looks like on the floor.
      floor.clearFx();
      const word = CALL_WORD[rep.act];
      if (word) {
        const m = face.markIndex();
        const to = rep.act === "tome" ? face.spot : rep.act === "hold" ? null : { x: before.bots[m]!.x, y: before.bots[m]!.y };
        floor.say(0, word, t0, CALL_SECONDS, to);
      } else if (rep.act === "fusee") {
        floor.fusee(REFUGES[face.refuge].at, o.lamp, t0, t0 + Math.max(0.6, out[0]?.bots[o.lamp]?.stun ?? BEAT_SECONDS));
      } else if (rep.act === "weld") {
        floor.weld(before, Math.min(face.own.def.stats.hp, hp0 + face.horizon.weldFrac * face.own.def.stats.hp) - hp0);
      }
      return { frames: out, rep };
    }

    function flushLog() {
      if (pending) log.unshift(pending);
      pending = null;
      if (log.length > 40) log.length = 40;
    }

    /** Two orders this beat: on, off, and off again lets a held first order go alone. */
    function toggleTwo() {
      if (phase !== "order") return;
      if (held) {
        const first = held;
        held = null;
        twoMode = false;
        return giveOrder(first);
      }
      twoMode = !twoMode;
      flash = twoMode ? "Give the first order: it is held until you give the second." : "";
      render();
    }

    function giveOrder(act: ActKey, extra: Partial<Order> = {}, standing = false) {
      if (phase !== "order" || done) return;
      // Two orders this beat: the first is held, if it could go with a second at all.
      if (twoMode && !held && !extra.reset) {
        const first = face.resolve(act);
        const could = (PLANT_KEYS as ActKey[]).concat(["press", "tome", "hold", "switch", "weld", "fusee", "pump"]).some((b) => b !== first && face.pairs(first, b) && !face.illegal({ lamp: lampAim, act: first, also: b }));
        if (could && !face.illegal({ lamp: lampAim, act })) {
          held = act;
          flash = `${(ACT_WORD[act] ?? act).replace(/^./, (c) => c.toUpperCase())} held. Give the second order, or press Two orders again to give it alone.`;
          render();
          return;
        }
      }
      const o: Order = held ? { lamp: lampAim, act: held, also: act, ...extra } : { lamp: lampAim, act, ...extra };
      if (held) { held = null; twoMode = false; }
      const why = face.illegal(o);
      if (why) {
        flash = `Refused: ${why}. It costs nothing.`;
        render();
        return;
      }
      // The Foreman's order: Same again stands for the beats that follow, until it would be refused or the fight ends.
      if (!standing) sameLeft = act === "same" && !o.also ? face.sameRun() - 1 : 0;
      flash = "";
      confirmWithdraw = false;
      frames = stepBeat(o).frames;
      // Into the save before the beat is shown: what the floor will show is already settled.
      record(o);
      fed = 0;
      shown = 0;
      snap = frames[0] ?? snap;
      phase = "play";
      render();
      cancelAnimationFrame(raf);
      playStart = performance.now();
      raf = requestAnimationFrame(playLoop);
    }

    function playLoop(now: number) {
      if (!root.isConnected) return dispose();
      if (phase !== "play") return;
      const want = Math.min(frames.length, Math.floor(((now - playStart) / 1000) * 60 * speed) + 1);
      while (fed < want) floor.feed(frames[fed++]!, idOf);
      snap = frames[fed - 1] ?? snap;
      floor.draw(snap, overlayNow(false));
      setClock(snap.t);
      if (machBox && fed - shown >= 12) {
        shown = fed;
        const next = machinesBox();
        machBox.replaceWith(next);
        machBox = next;
      }
      if (fed < frames.length) raf = requestAnimationFrame(playLoop);
      else afterBeat();
    }

    function skipPlay() {
      if (phase !== "play") return;
      cancelAnimationFrame(raf);
      while (fed < frames.length) floor.feed(frames[fed++]!, idOf);
      afterBeat();
    }

    function afterBeat() {
      flushLog();
      snap = snapOf(face);
      lampAim = face.lamp;
      if (face.outcome) {
        phase = "over";
        reading = null;
      } else {
        phase = "order";
        readLamp();
      }
      render();
      drawPaused();
      // Same again standing on the Foreman's order: the next beat goes at once.
      if (phase === "order" && sameLeft > 0) {
        sameLeft--;
        if (face.resolve("same") !== "wait" && !face.illegal({ lamp: lampAim, act: "same" })) giveOrder("same", {}, true);
        else sameLeft = 0;
      }
    }

    const noWithdraw = cfg.noWithdraw ?? "The winder answers a withdrawal only from a named machine: a stray, a pit official or a post.";
    /** Q at a face that cannot be left: say why where the eye already is, once. */
    function refuseWithdraw() {
      if (phase !== "order") return;
      const head = `Beat ${face.beats + 1}, no withdrawal`;
      if (log[0]?.head !== head) log.unshift({ head, text: `${noWithdraw} The fight goes on.` });
      flash = "No withdrawing from this face. The beat report says why.";
      render();
    }

    function withdraw() {
      if (phase === "order" && !cfg.canWithdraw) return refuseWithdraw();
      if (phase !== "order" || !cfg.canWithdraw) return;
      if (!confirmWithdraw) {
        confirmWithdraw = true;
        flash = "Withdrawing leaves the face and is entered in the report. Press again to signal the winder.";
        render();
        return;
      }
      face.withdraw();
      record("withdraw");
      log.unshift({ head: `Beat ${face.beats + 1}`, text: "You signalled the winder. The cab is pulled out." });
      afterBeat();
    }

    function finish() {
      if (done || phase !== "over") return;
      done = true;
      dispose();
      resolve(face.result(fighterIds));
    }

    /* -------------------------------------------- keyboard ------------------------------------------- */

    function onKey(e: KeyboardEvent) {
      if (!root.isConnected) return dispose();
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".modal-wrap")) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.tagName === "SELECT" || tgt.isContentEditable)) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      let used = true;
      if (phase === "refuge") {
        if (k === "a") chooseRefuge("A");
        else if (k === "b") chooseRefuge("B");
        else used = false;
      } else if (phase === "play") {
        if (k === " " || k === "Enter") skipPlay();
        else used = false;
      } else if (phase === "over") {
        if (k === "Enter") finish();
        else used = false;
      } else {
        const plant = face.plant;
        if (k === "p") giveOrder("press");
        else if (k === "t") giveOrder("tome");
        else if (k === "h") giveOrder("hold");
        else if (k === "x" && two) giveOrder("switch");
        else if (k === "w") giveOrder("weld");
        else if (k === "f") giveOrder("fusee");
        else if (k === "u" && face.wet) giveOrder("pump");
        else if (k === " " || k === "n") giveOrder("wait");
        else if (k === "s") giveOrder("same");
        else if (k === "1" || k === "2" || k === "3") {
          const p = plant[Number(k) - 1];
          if (p) giveOrder(p, face.spent.includes(p) && !face.illegal({ lamp: lampAim, act: p, reset: p }) ? { reset: p } : {});
        } else if (k === "a" && (face.flag(FACE_TICKETS.twoPlant) || face.flag(FACE_TICKETS.callOn))) toggleTwo();
        else if (k === "d" && face.flag(FACE_TICKETS.draw)) giveOrder("draw");
        else if (k === "l") {
          const alive = face.ids.map((_, i) => i).filter((i) => face.bot(i).alive);
          setAim(alive[(alive.indexOf(lampAim) + 1) % alive.length]!);
        } else if (k === "q") withdraw();
        else used = false;
      }
      // The shell sounds the whistle on W and changes place on a digit: neither while a fight is on the floor.
      if (used || k === "w" || /^[1-9]$/.test(k)) e.preventDefault();
    }

    function dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", fit);
    }
    // Capturing, so the order is taken before the shell's own keys see it.
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", fit);

    /* --------------------------------------------- start --------------------------------------------- */

    // The floor's lettering is drawn on the canvas: draw again once the faces have loaded.
    void document.fonts?.ready.then(() => {
      if (!root.isConnected) return;
      if (phase === "play" && raf === 0) floor.draw(snap, overlayNow(false));
      else if (phase !== "play") drawPaused();
    });

    if (opts.auto !== undefined) {
      const op = opts.operator ?? ruleOfThumb;
      let last: BeatReport | null = null;
      for (let i = 0; i < opts.auto && !face.outcome; i++) {
        const played = stepBeat(op.pick(face, last));
        frames = played.frames;
        last = played.rep;
      }
      if (opts.freezeAt !== undefined && !face.outcome) {
        frames = stepBeat(op.pick(face, last)).frames;
        const stop = Math.max(1, Math.min(frames.length, opts.freezeAt));
        for (fed = 0; fed < stop; fed++) floor.feed(frames[fed]!, idOf);
        snap = frames[stop - 1]!;
        phase = "play";
        render();
        setClock(snap.t);
        floor.draw(snap, overlayNow(false));
        return;
      }
      // Leave the last beat's figures on the floor for a moment, as a player would see them.
      for (const f of frames) floor.feed(f, idOf);
      afterBeat();
      fit();
      return;
    }
    // A face begun earlier on this page: its orders given again, exactly as the save settles them (./settle.ts).
    if (cfg.resume) {
      if (seats.includes(cfg.resume.refuge)) face.refuge = cfg.resume.refuge;
      phase = "order";
      for (const c of cfg.resume.orders) {
        if (face.outcome) break;
        const o = orderOf(c);
        if (!o) continue;
        given.push(c);
        if (o === "withdraw") {
          face.withdraw();
          log.unshift({ head: `Beat ${face.beats + 1}`, text: "You signalled the winder. The cab is pulled out." });
          break;
        }
        frames = stepBeat(face.illegal(o) ? { lamp: face.markIndex(), act: "wait" } : o).frames;
      }
      for (const f of frames) floor.feed(f, idOf);
      flushLog();
      log.unshift({ head: "Back at the refuge", text: `The fight stood as you left it${face.beats ? `, after beat ${face.beats}` : ""}.` });
      afterBeat();
      fit();
      root.scrollIntoView({ block: "start" });
      return;
    }
    if (phase === "order") readLamp();
    render();
    fit();
    root.scrollIntoView({ block: "start" });
    drawPaused();
  });
}
