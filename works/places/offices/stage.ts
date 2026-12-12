/**
 * The Offices: the stage. A room drawn as a side elevation at night, like a toy theatre: each spot of the room is a bay of the
 * set, left to right, with what stands there drawn as engraved plates; the figures (you, your tender, a neighbour, the Company's
 * machines, the watchman) stand in front on the boards and can be posed and moved. An HTML layer over the drawing, in the same
 * coordinates, carries what is pressed and read (tags, the open bay's card, slips). Touches the DOM.
 *
 * The room is 1000 by 400 units. Where the window has height to spare the set gains headroom above the room (up to TOP_MAX
 * units, y below 0), so that the stage fills its column; the tags and the open bay's card use that headroom.
 */
import { h } from "../../ui/kit";
import * as E from "./model";
import type { Person, Room, Visit } from "./model";
import { M_COL } from "./plan";
import { articlePlate as articlePlateOf, BACKDROP, blockShape, DOOR, thingShape, MACHINE_H, MACHINE_PLATE, MACHINE_W, personShape, plate, plateAspect, plateNow, preload, sizeByHeight, sv, tenderShape, THING_PLATE, THING_SIZE, unitShape, watchmanShape, type RampKey } from "./draw";

/** The stage's own units: 1000 wide, 400 high. Things stand against the back wall at BACK; figures stand at FRONT. */
export const W = 1000, H = 400, BACK = 278, FRONT = 344, EDGE = 58, TOP_MAX = 150;
/** The floor in front of the figures: your path and its numbered discs, then a lane for each Company unit's round. */
export const PATH_Y = FRONT + 15, LANE_Y = [FRONT + 33, FRONT + 46, FRONT + 56];
export const bayW = (n: number): number => (W - 2 * EDGE) / n;
export const bayL = (n: number, sp: number): number => EDGE + bayW(n) * sp;
export const bayX = (n: number, sp: number): number => EDGE + bayW(n) * (sp + 0.5);
/** A place across a bay: its middle, moved by a fraction of the bay's width. */
export const roleOf = (n: number, sp: number, f: number): number => bayX(n, sp) + f * bayW(n);
/** Which bay an x of the stage falls in, or null at the edges. */
export const bayAt = (n: number, x: number): number | null => (x < EDGE || x > W - EDGE ? null : Math.max(0, Math.min(n - 1, Math.floor((x - EDGE) / bayW(n)))));
/** Percent of the room (0..H high), for placing HTML over the drawing. y below 0 is the headroom. */
export const pctX = (x: number): string => `${((x / W) * 100).toFixed(3)}%`;
export const pctY = (y: number): string => `${((y / H) * 100).toFixed(3)}%`;
export function placeAt(el: HTMLElement, x: number, y: number, anchor = "-50%, -100%"): HTMLElement {
  el.style.left = pctX(x); el.style.top = pctY(y); el.style.transform = `translate(${anchor})`;
  return el;
}

export type ThingKind = "box" | "read" | "clock" | "cover" | "floor" | "fix";
export interface ThingBox { name: string; x: number; w: number; top: number; bottom: number; spot: number; kind: ThingKind }
export interface Layers { back: SVGElement; things: SVGElement; dark: SVGElement; light: SVGElement; warn: SVGElement; ghost: SVGElement; figs: SVGElement; fx: SVGElement; front: SVGElement }
export interface Stage {
  /** The box that sizes the stage to the space it is given, and the stage itself inside it. */
  box: HTMLElement; root: HTMLElement; svg: SVGSVGElement; over: HTMLElement; layers: Layers;
  room: Room; idx: number; n: number;
  things: ThingBox[];
  /** The headroom shown above the room, in units (0..TOP_MAX). */
  top: number;
  /** Stage units to pixels. */
  k: number;
  /** Fit the stage to its box (called on mount and on resize). */
  fit(): void;
  dispose(): void;
}

const INK = "#050c0a";
const defs = (): SVGElement => sv("defs", {},
  sv("pattern", { id: "stg-hatch", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(35)" }, sv("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "#000", "stroke-width": 1.3 })),
  sv("pattern", { id: "stg-warn", width: 10, height: 10, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, sv("rect", { width: 10, height: 10, fill: "rgba(226,105,79,0.10)" }), sv("line", { x1: 0, y1: 0, x2: 0, y2: 10, stroke: "#e2694f", "stroke-width": 3 })),
  sv("pattern", { id: "stg-risk", width: 12, height: 12, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, sv("line", { x1: 0, y1: 0, x2: 0, y2: 12, stroke: "#e6c07a", "stroke-width": 1.5, "stroke-dasharray": "3 3" })),
  sv("pattern", { id: "stg-sweep", width: 14, height: 14, patternUnits: "userSpaceOnUse", patternTransform: "rotate(-40)" }, sv("line", { x1: 0, y1: 0, x2: 0, y2: 14, stroke: "#f0b63a", "stroke-width": 2.2 })),
  sv("radialGradient", { id: "stg-lamp" }, sv("stop", { offset: "0", "stop-color": "#f0b63a", "stop-opacity": 0.5 }), sv("stop", { offset: "0.5", "stop-color": "#f0b63a", "stop-opacity": 0.16 }), sv("stop", { offset: "1", "stop-color": "#f0b63a", "stop-opacity": 0 })),
  sv("radialGradient", { id: "stg-lamp-g" }, sv("stop", { offset: "0", "stop-color": "#9fe0bd", "stop-opacity": 0.32 }), sv("stop", { offset: "1", "stop-color": "#9fe0bd", "stop-opacity": 0 })),
  sv("radialGradient", { id: "stg-lamp-b" }, sv("stop", { offset: "0", "stop-color": "#9fd0f0", "stop-opacity": 0.3 }), sv("stop", { offset: "1", "stop-color": "#9fd0f0", "stop-opacity": 0 })),
  sv("linearGradient", { id: "stg-torch", x1: 0, y1: 0, x2: 0, y2: 1 }, sv("stop", { offset: "0", "stop-color": "#fbe3a6", "stop-opacity": 0.7 }), sv("stop", { offset: "1", "stop-color": "#f0d36a", "stop-opacity": 0.26 })),
  sv("linearGradient", { id: "stg-shade", x1: 0, y1: 0, x2: 0, y2: 1 }, sv("stop", { offset: "0", "stop-color": "#020605", "stop-opacity": 0.85 }), sv("stop", { offset: "0.5", "stop-color": "#020605", "stop-opacity": 0.35 }), sv("stop", { offset: "1", "stop-color": "#020605", "stop-opacity": 0.55 })));

/** A landing's fixtures, which stand in its bays like things: the shelf and the book in the lobby, the tube, the clock, the cubby. */
export const FIXTURES: Record<string, { plate: string; size: [number, number] }> = {
  "lost property shelf": { plate: "lost-property-shelf", size: [86, 70] },
  "watchman's book": { plate: "watchmans-book", size: [52, 96] },
  tube: { plate: "tube-station", size: [150, 34] },
  "landing clock": { plate: "time-clock", size: THING_SIZE["time clock"]! },
  "watchman's cubby": { plate: "watchman-cubby", size: [170, 0] },
};
/** The things of a room spot by spot, with the box each takes on the stage. */
export function layoutThings(s: Visit, idx: number): ThingBox[] {
  const room = s.rooms[idx]!, n = room.spots.length, out: ThingBox[] = [];
  const fixtures: { name: string; spot: number }[] = [];
  if (room.kind === "landing") {
    if (room.shelf) fixtures.push({ name: "lost property shelf", spot: 1 });
    if (!s.noBook) fixtures.push({ name: "watchman's book", spot: 1 });
    fixtures.push({ name: "tube", spot: Math.min(2, n - 1) });
    if (idx === 3) fixtures.push({ name: "landing clock", spot: 0 });
    else if (idx === 0 && !s.roundFrom) fixtures.push({ name: "watchman's cubby", spot: 0 });
  }
  for (let sp = 0; sp < n; sp++) {
    const here: { name: string; kind: ThingKind; size: [number, number] }[] = [];
    for (const t of room.things) if (t.t !== "machine" && t.spot === sp) here.push({ name: t.name, kind: t.t === "box" ? "box" : t.t === "read" ? "read" : "clock", size: THING_SIZE[t.name] ?? [100, 0] });
    for (const cv of room.cover) if (cv.spot === sp) here.push({ name: cv.name, kind: "cover", size: THING_SIZE[cv.name] ?? [100, 0] });
    for (const f of fixtures) if (f.spot === sp) here.push({ name: f.name, kind: "fix", size: FIXTURES[f.name]!.size });
    // Records and the clock hang on the wall above the rest: they take no floor room.
    const floorOnes = here.filter((x) => x.size[1] === 0), wallOnes = here.filter((x) => x.size[1] > 0);
    const bw = bayW(n), pad = 8, k = Math.max(1, floorOnes.length), sw = (bw - pad * 2) / k;
    floorOnes.forEach((x, i) => {
      const [ht] = x.size, cx = bayL(n, sp) + pad + sw * (i + 0.5);
      out.push({ name: x.name, kind: x.kind, spot: sp, x: cx, w: Math.min(sw - 6, ht * 1.5), top: BACK - ht, bottom: BACK });
    });
    wallOnes.forEach((x, i) => {
      const [ht, up] = x.size, cx = bayL(n, sp) + bw * (wallOnes.length === 1 ? (floorOnes.length ? 0.78 : 0.5) : 0.25 + 0.5 * i);
      out.push({ name: x.name, kind: x.kind, spot: sp, x: cx, w: Math.min(bw * 0.42, ht * 1.3), top: BACK - up - ht, bottom: BACK - up });
    });
  }
  return out;
}

/**
 * Size the stage to what its column leaves: the column's height less everything else in it, and no wider than the column. Height
 * to spare becomes headroom over the room (up to TOP_MAX); too little, and the stage narrows. The box is then exactly the
 * stage's height, so what follows sits under it with no gap.
 */
export function fitStage(st: Stage): void {
  const col = st.box.parentElement;
  if (!col) { st.fit(); return; }
  const cs = getComputedStyle(col), gap = parseFloat(cs.rowGap || cs.gap || "0") || 0;
  let others = 0, count = 0;
  for (const c of Array.from(col.children) as HTMLElement[]) { if (c === st.box || getComputedStyle(c).display === "none") continue; others += c.offsetHeight; count++; }
  const availH = col.clientHeight - others - gap * count, availW = col.clientWidth;
  if (availH <= 0 || availW <= 0) { st.fit(); return; }
  let w = availW, top = 0;
  if ((w * H) / W > availH) w = Math.max(320, (availH * W) / H);
  else top = Math.min(TOP_MAX, (availH * W) / w - H);
  size(st, w, top);
  st.box.style.height = `${Math.floor((w * (H + top)) / W)}px`; st.box.style.flex = "none";
}
function size(st: Stage, w: number, top: number): void {
  st.top = Math.max(0, top); st.k = w / W;
  const ht = Math.floor((w * (H + st.top)) / W);
  st.root.style.width = `${Math.floor(w)}px`; st.root.style.height = `${ht}px`;
  st.svg.setAttribute("viewBox", `0 ${-st.top} ${W} ${H + st.top}`);
  st.over.style.top = `${(st.top / (H + st.top)) * 100}%`; st.over.style.height = `${(H / (H + st.top)) * 100}%`;
  st.root.style.setProperty("--k", String(st.k));
  st.root.classList.toggle("small", w < 880);
}
/** A drawn fixture of a landing, standing on (0, 0), w wide and h high: until its plate exists. */
function fixtureShape(name: string, w: number, h: number): SVGElement {
  const g = sv("g", { class: "fb" }), x0 = -w / 2, B = "#24403a", D = "#11241f", P = "#8fb3a2", PA = "#b9b6a2";
  if (name === "lost property shelf") {
    g.append(sv("rect", { x: x0, y: -h, width: w, height: 6, fill: D, stroke: INK, "stroke-width": 2 }), sv("rect", { x: x0, y: -h * 0.45, width: w, height: 6, fill: D, stroke: INK, "stroke-width": 2 }),
      sv("rect", { x: x0 + 8, y: -h + 6 - 22, width: 26, height: 22, fill: B, stroke: INK, "stroke-width": 1.6 }), sv("rect", { x: x0 + 40, y: -h + 6 - 16, width: 20, height: 16, fill: PA, stroke: INK, "stroke-width": 1.4 }),
      sv("rect", { x: x0 + 12, y: -h * 0.45 - 18, width: 30, height: 18, fill: PA, stroke: INK, "stroke-width": 1.4 }), sv("line", { x1: x0 + 12, y1: -h * 0.45 - 9, x2: x0 + 42, y2: -h * 0.45 - 9, stroke: INK }),
      sv("path", { d: `M${x0 + 4} ${-h + 6} v${h * 0.6} M${x0 + w - 4} ${-h + 6} v${h * 0.6}`, stroke: INK, "stroke-width": 2 }));
  } else if (name === "watchman's book") {
    g.append(sv("line", { x1: 0, y1: -h, x2: 0, y2: -h + 10, stroke: P, "stroke-width": 1.5 }), sv("rect", { x: x0 + 4, y: -h + 10, width: w - 8, height: h - 14, rx: 2, fill: "#3a2f1d", stroke: INK, "stroke-width": 2 }),
      sv("rect", { x: x0 + 9, y: -h + 15, width: w - 18, height: h - 24, fill: PA, stroke: INK, "stroke-width": 1 }),
      ...[0.3, 0.45, 0.6, 0.75].map((f) => sv("line", { x1: x0 + 13, y1: -h + h * f, x2: x0 + w - 13, y2: -h + h * f, stroke: INK, "stroke-width": 1 })));
  } else if (name === "tube") {
    g.append(sv("rect", { x: -10, y: -h - 40, width: 20, height: 40, fill: "#4a5a50", stroke: INK, "stroke-width": 2 }), sv("rect", { x: -26, y: -h, width: 52, height: h * 0.75, rx: 6, fill: B, stroke: INK, "stroke-width": 2.2 }),
      sv("circle", { cx: 0, cy: -h * 0.62, r: Math.min(18, h * 0.16), fill: D, stroke: P, "stroke-width": 2 }), sv("rect", { x: -16, y: -h * 0.3, width: 32, height: 8, fill: INK }),
      sv("rect", { x: -26 + 36, y: -h, width: 16, height: h * 0.75, fill: "url(#stg-hatch)", opacity: 0.5 }));
  } else if (name === "watchman's cubby") {
    g.append(sv("rect", { x: x0, y: -h, width: w, height: h, fill: D, stroke: INK, "stroke-width": 2.2 }), sv("path", { d: `M${x0 - 6} ${-h} L0 ${-h - 18} L${-x0 + 6} ${-h} Z`, fill: B, stroke: INK, "stroke-width": 2 }),
      sv("rect", { x: x0 + 12, y: -h + 16, width: w - 24, height: h * 0.32, fill: "#0b1612", stroke: P, "stroke-width": 1.5 }), sv("rect", { x: x0 + 14, y: -h * 0.42, width: w - 28, height: 8, fill: B, stroke: INK }),
      sv("rect", { x: x0 + w * 0.6, y: -h, width: w * 0.4, height: h, fill: "url(#stg-hatch)", opacity: 0.45 }));
  } else return thingShape("time clock", w, h);
  return g;
}
/** Build the stage for room `idx` of the visit as it stands: the set, its furniture and what lies on the floor. No figures yet. */
export function buildStage(s: Visit, idx: number, opts: { wet?: boolean; lamp?: number } = {}): Stage {
  const room = s.rooms[idx]!, n = room.spots.length, T = -TOP_MAX;
  const svg = sv("svg", { class: "stg-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `The ${room.name}, at night, seen from the side: ${room.spots.join(", ")}` }) as SVGSVGElement;
  svg.append(defs());
  const L: Layers = { back: sv("g", { class: "l-back" }), things: sv("g", { class: "l-things" }), dark: sv("g", { class: "l-dark" }), light: sv("g", { class: "l-light" }),
    warn: sv("g", { class: "l-warn" }), ghost: sv("g", { class: "l-ghost" }), figs: sv("g", { class: "l-figs" }), fx: sv("g", { class: "l-fx" }), front: sv("g", { class: "l-front" }) };
  svg.append(L.back, L.things, L.dark, L.light, L.warn, L.ghost, L.figs, L.front, L.fx);

  // The set: the room's backdrop plate across the back (up into the headroom), the boards in front, the bays.
  L.back.append(sv("rect", { x: 0, y: T, width: W, height: H - T, fill: "#07120e" }),
    plate(`offices/${BACKDROP[room.kind]}`, "room", { x: 0, y: T, w: W, h: BACK + 8 - T }, null, "backdrop", "xMidYMid slice", "bd"));
  // An office's wall is its own panelled elevation, a tile 1.4 doors tall repeated along the room, over the backdrop (which shows
  // until it loads, or if there is no such plate).
  if (room.kind === "office") {
    const tw = DOOR * 1.4;
    for (let x = 0; x < W; x += tw) L.back.append(plate("offices/wall-office", "room", { x, y: BACK - tw, w: tw + 0.5, h: tw }, null, "texture", "none", "wl"));
  }
  const floorId = opts.wet ? "floor-water" : room.kind === "office" ? "floor-lino" : room.kind === "back office" ? "floor-parquet" : "floor-boards";
  L.back.append(sv("rect", { x: 0, y: BACK, width: W, height: H - BACK, fill: "#0a1410" }), plate(`offices/${floorId}`, "floor", { x: 0, y: BACK, w: W, h: H - BACK }, null, "texture", "xMidYMid slice", "fl"),
    sv("rect", { x: 0, y: BACK - 3, width: W, height: 6, fill: "#0a1612", opacity: 0.95 }), sv("rect", { x: 0, y: T, width: W, height: H - T, fill: "url(#stg-shade)" }),
    // A cornice where the room's own height ends: above it is the dark of the building.
    sv("rect", { x: 0, y: -8, width: W, height: 8, fill: "#0d1b16", stroke: "#2c463c", "stroke-width": 1 }));
  for (let sp = 1; sp < n; sp++) L.back.append(sv("line", { x1: bayL(n, sp), y1: 0, x2: bayL(n, sp), y2: FRONT + 4, stroke: "#9fb4a7", "stroke-width": 1, "stroke-dasharray": "2 6", opacity: 0.28 }));
  // The front edge of the boards, where the lanes are.
  L.back.append(sv("rect", { x: 0, y: FRONT + 24, width: W, height: H - FRONT - 24, fill: "#030806", opacity: 0.55 }));

  // The edges: the way back (or the lift) on the left, the far door on the right. A shut door is drawn in ink, not as a warning.
  const lift = E.liftsOf(s).includes(idx), backTo = room.back, onTo = room.exits.find((j) => j !== 7);
  const edgeDoor = (x: number, shut: boolean, id: string) => {
    L.back.append(plate(`offices/${id}`, "thing", { x: x - 30, y: BACK - DOOR, w: 60, h: DOOR }, blockShape(54, DOOR - 2, shut ? "#081210" : "#1d3a30"), "sprite", "xMidYMax meet"));
    if (shut) L.back.append(sv("g", {}, sv("rect", { x: x - 27, y: BACK - DOOR + 1, width: 54, height: DOOR - 2, fill: "none", stroke: "#cfe3d6", "stroke-width": 2 }),
      sv("rect", { x: x - 10, y: BACK - DOOR * 0.55 - 8, width: 12, height: 16, rx: 2, fill: "#cfe3d6", stroke: INK }), sv("circle", { cx: x - 4, cy: BACK - DOOR * 0.55, r: 2.4, fill: INK })));
  };
  if (lift) edgeDoor(EDGE / 2, false, "lift-gate");
  else if (backTo !== null) edgeDoor(EDGE / 2, false, "door-open");
  if (onTo !== undefined) edgeDoor(W - EDGE / 2, !!room.door && !E.hasKey(s, idx), room.door && !E.hasKey(s, idx) ? "door" : "door-open");
  if (room.exits.includes(7)) L.back.append(plate("offices/door", "thing", { x: bayX(n, 1) + bayW(n) * 0.18, y: BACK - DOOR, w: 60, h: DOOR - 2 }, blockShape(56, DOOR - 4), "sprite"));
  // Hanging lamps, unlit, one a bay, on cords from the dark above.
  for (let sp = 0; sp < n; sp++) L.back.append(sv("line", { x1: bayX(n, sp), y1: T, x2: bayX(n, sp), y2: 6, stroke: "#2c463c", "stroke-width": 1.5 }),
    plate("offices/ceiling-lamp", "thing", { x: bayX(n, sp) - 20, y: 4, w: 40, h: 40 }, sv("path", { d: `M${bayX(n, sp) - 16} 26 Q${bayX(n, sp)} 4 ${bayX(n, sp) + 16} 26 Z`, fill: "#1d3a30", stroke: INK, "stroke-width": 1.5 }), "sprite", "xMidYMin meet", "cl"));

  // The furniture (and a landing's fixtures), each standing in its bay.
  // A plate is drawn at its own shape and the common scale, within its bay, so things may stand in front of one another:
  // the tallest at the back.
  const things = layoutThings(s, idx);
  for (const t of [...things].sort((a, b) => (b.bottom - b.top) - (a.bottom - a.top))) {
    const id = t.kind === "fix" ? FIXTURES[t.name]!.plate : THING_PLATE[t.name], ht = t.bottom - t.top, l = bayL(n, t.spot) + 2 - t.x;
    const g = sv("g", { class: `thing k-${t.kind}`, "data-thing": t.name, transform: `translate(${t.x} ${t.bottom})` });
    const shape = t.kind === "fix" ? fixtureShape(t.name, t.w, ht) : thingShape(t.name, Math.min(t.w, ht * (/curtains|shelves|settee|pigeon|plan chest|side cabinet/.test(t.name) ? 1.3 : 0.75)), ht);
    g.append(plate(`offices/${id ?? "file"}`, "thing", { x: -t.w / 2, y: -ht, w: t.w, h: ht }, shape, "sprite", "xMidYMax meet", "", { l, r: l + bayW(n) - 4 }));
    L.things.append(g);
  }
  // What lies on the floor: small plates at the back of the boards, at their spots.
  const floorBy = new Map<number, number>();
  for (const a of room.floor) {
    const sp = Math.min(n - 1, a.spot ?? 1), k = floorBy.get(sp) ?? 0;
    floorBy.set(sp, k + 1);
    const x = bayL(n, sp) + 20 + k * 30;
    things.push({ name: `#${a.id}`, kind: "floor", spot: sp, x, w: 28, top: BACK + 22 - 24, bottom: BACK + 22 });
    L.things.append(sv("g", { class: "floor-art", transform: `translate(${x} ${BACK + 22})` }, plate(`offices/${articlePlateOf(a.name)}`, "thing", { x: -14, y: -24, w: 28, h: 24 }, sv("rect", { x: -10, y: -13, width: 20, height: 13, fill: "#b9b6a2", stroke: INK }), "sprite")));
  }
  // The night over all of it, finely hatched, with the lamps let through.
  L.dark.append(sv("rect", { x: 0, y: T, width: W, height: H - T, fill: "#020806", opacity: 0.38 }), sv("rect", { x: 0, y: T, width: W, height: H - T, fill: "url(#stg-hatch)", opacity: 0.14 }));

  const over = h("div.stg-over"), root = h("div.stg", svg, over);
  const box = h("div.stg-box", root);
  const st: Stage = { box, root, svg, over, layers: L, room, idx, n, things, top: 0, k: 1, fit: () => undefined, dispose: () => undefined };
  st.fit = () => {
    const bw = box.clientWidth, bh = box.clientHeight;
    if (!bw || !bh) return;
    size(st, Math.min(bw, (bh * W) / H), 0);
  };
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(() => { if (!box.style.flex) st.fit(); }); ro.observe(box); }
  st.dispose = () => ro?.disconnect();
  return st;
}

// ---- figures

export type FigKind = "you" | "mate" | "tender" | "machine" | "watchman";
export type Pose = "stand" | "walk" | "hide" | "reach" | "flat";
export interface Fig {
  kind: FigKind; name: string; g: SVGGElement; body: SVGGElement; x: number; y: number; ht: number;
  /** Put the figure at x at once, in a pose. */
  set(x: number, pose?: Pose): void;
  /** Walk or roll to x over ms (Web Animations), in a pose while it moves; resolves when it is there. */
  move(x: number, ms: number, pose?: Pose): Promise<void>;
  pose(p: Pose): void;
  /** Show or hide the figure (in cover, gone from the floor). */
  show(on: boolean, dim?: boolean): void;
}
/** A person stands three quarters of a door; crouched in cover, a little over half of that. The watchman is a big man. */
const PERSON_H = Math.round(DOOR * 0.75), WATCH_H = Math.round(DOOR * 0.8), CROUCH = 0.6;
/**
 * Your tender is a small machine, about half your height by its frame (the art spec's heights, a shade under): the sneak low, the
 * lantern's mast and the porter's shelves tall. Its plate reads plainly as a machine, so it never passes for a second person.
 */
export const TENDER_H: Record<string, number> = { trolley: 72, porter: 92, sneak: 50, fixer: 72, lantern: 98, shover: 56, herald: 80 };
/** Your tender trails half a bay behind you, and a little upstage. */
export const TENDER_BACK = 0.46, TENDER_UP = 14;
function poseId(kind: FigKind, p: Pose, name: string): string {
  if (kind === "you") return `offices/you-${p === "flat" ? "hide" : p}`;
  if (kind === "mate") return `offices/neighbour-${p === "flat" ? "hide" : p}`;
  if (kind === "watchman") return `offices/watchman-${p === "walk" ? "walk" : "stand"}`;
  if (kind === "tender") return `offices/tender-${name}`;
  return `offices/${MACHINE_PLATE[name] ?? "mail-cart"}`;
}
const RAMP_OF: Record<FigKind, RampKey> = { you: "you", mate: "mate", tender: "tender", machine: "company", watchman: "watchman" };
/** Begin loading every plate a figure may need, so that poses swap at once. */
export function preloadFigs(tender: string, mateTender: string | null, machines: string[]): void {
  const ids: [string, RampKey][] = [];
  for (const p of ["stand", "walk", "hide", "reach"] as Pose[]) { ids.push([poseId("you", p, ""), "you"], [poseId("mate", p, ""), "mate"]); }
  ids.push(["offices/watchman-walk", "watchman"], ["offices/watchman-stand", "watchman"], [`offices/tender-${tender}`, "tender"]);
  if (mateTender) ids.push([`offices/tender-${mateTender}`, "tender"]);
  for (const m of machines) ids.push([`offices/${MACHINE_PLATE[m] ?? "mail-cart"}`, "company"]);
  preload(ids);
}

/** A figure on the boards: its plate (or its own drawn shape until the plate arrives), standing on (x, FRONT), with its label. */
export function figure(st: Stage, kind: FigKind, name: string, label: string | null, opts: { badge?: string; badgeCls?: string; front?: number } = {}): Fig {
  const ht = kind === "you" || kind === "mate" ? PERSON_H : kind === "watchman" ? WATCH_H : kind === "tender" ? TENDER_H[name] ?? 72 : MACHINE_H[name] ?? 92;
  // Drawn at the common scale: a plate is the figure's height and as wide as its own shape (wd is its width once known).
  const known = plateAspect(poseId(kind, "stand", name));
  const wd = known ? ht * known : kind === "machine" ? MACHINE_W[name] ?? ht * 1.2 : kind === "tender" ? (ht * 42) / 32 : ht * 0.62;
  const ramp = RAMP_OF[kind], fill = kind === "you" ? "#c98d2a" : "#4f8fb0";
  const poseH = (p: Pose): number => ((kind === "you" || kind === "mate") && (p === "hide" || p === "flat") ? ht * CROUCH : ht);
  const body = sv("g", { class: "fig-body" }) as SVGGElement;
  const img = (p: Pose) => plate(poseId(kind, p, name), ramp, { x: -wd / 2, y: -poseH(p), w: wd, h: poseH(p) },
    kind === "machine" ? unitShape(name) : kind === "tender" ? tenderShape(name, ht) : kind === "watchman" ? watchmanShape(ht) : personShape(ht, fill, p === "hide"), "sprite", "xMidYMax meet", "", true);
  let cur: Pose = "stand";
  body.append(img("stand"));
  const g = sv("g", { class: `fig fig-${kind}`, "data-fig": kind === "machine" ? `m:${name}` : kind === "tender" ? `t:${name}` : kind }) as SVGGElement;
  g.append(sv("ellipse", { cx: 0, cy: 2, rx: wd * 0.42, ry: 7, fill: "#000", opacity: 0.45, class: "fig-shadow" }), body);
  if (label) {
    const lw = label.length * 7.6 + 14, ly = -ht - 14;
    // A Company unit's label is edged in its own colour, the one its token and lane carry in the plan and the lines of text.
    const edge = kind === "machine" && M_COL[name] ? `stroke:${M_COL[name]};stroke-width:2` : undefined;
    g.append(sv("g", { class: `fig-label lab-${kind}`, transform: `translate(0 ${ly})` }, sv("rect", { x: -lw / 2, y: -12, width: lw, height: 17, rx: 8, style: edge }), sv("text", { x: 0, y: 1, "text-anchor": "middle" }, label)));
  }
  if (opts.badge) {
    const bw = opts.badge.length * 7.2 + 12;
    g.append(sv("g", { class: `fig-badge ${opts.badgeCls ?? ""}`, transform: `translate(0 ${-ht - (label ? 34 : 12)})` }, sv("rect", { x: -bw / 2, y: -11, width: bw, height: 15, rx: 2 }), sv("text", { x: 0, y: 0.5, "text-anchor": "middle" }, opts.badge)));
  }
  const y = opts.front ?? (kind === "tender" ? FRONT - TENDER_UP : FRONT);
  const f: Fig = {
    kind, name, g, body, x: 0, y, ht,
    set(x, p) { f.x = x; g.style.transform = `translate(${x}px, ${y}px)`; if (p) f.pose(p); },
    pose(p) {
      if (p === cur) return;
      cur = p;
      const want = p === "flat" ? "hide" : p, id = poseId(kind, want, name), u = plateNow(id, ramp);
      if (kind === "you" || kind === "mate" || kind === "watchman") {
        if (u) {
          const im = body.querySelector("image"), a = plateAspect(id);
          if (im) { im.setAttribute("href", u); if (a) sizeByHeight(im, a, 0, 0, poseH(want)); im.removeAttribute("visibility"); body.querySelector(".fb")?.remove(); }
        }
        else if (kind !== "watchman") { body.replaceChildren(img(want)); }
      }
      body.style.transform = p === "flat" ? "rotate(-82deg) translate(10px, 18px)" : "";
      g.classList.toggle("is-flat", p === "flat");
    },
    async move(x, ms, p) {
      const from = f.x;
      f.x = x;
      if (p) f.pose(p);
      body.style.scale = x < from - 1 ? "-1 1" : x > from + 1 ? "1 1" : body.style.scale;
      if (ms <= 0 || Math.abs(x - from) < 1) { g.style.transform = `translate(${x}px, ${y}px)`; return; }
      const a = g.animate([{ transform: `translate(${from}px, ${y}px)` }, { transform: `translate(${x}px, ${y}px)` }], { duration: ms, easing: "ease-in-out", fill: "forwards" });
      await a.finished.catch(() => undefined);
      g.style.transform = `translate(${x}px, ${y}px)`;
      a.cancel();
    },
    show(on, dim = false) { g.style.display = on ? "" : "none"; g.classList.toggle("dim", dim); },
  };
  // Tenders and machines stand a little behind the people, so that a large machine never hides a person.
  if (kind === "tender" || kind === "machine") st.layers.figs.prepend(g); else st.layers.figs.append(g);
  return f;
}

/** The watchman's torch: a cone from his lamp to the boards at spot sp. Returns the cone so that it can be moved. */
export function torchCone(st: Stage, fromX: number, sp: number | null, cls = ""): SVGElement {
  const g = sv("g", { class: `torch ${cls}`.trim() });
  setTorch(st, g, fromX, sp);
  st.layers.light.append(g);
  return g;
}
export function setTorch(st: Stage, g: SVGElement, fromX: number, sp: number | null): void {
  g.replaceChildren();
  if (sp === null) return;
  const x = bayX(st.n, sp), hw = bayW(st.n) * 0.42, top = FRONT - WATCH_H * 0.78, lx = fromX + 10;
  g.append(sv("path", { d: `M${lx} ${top} L${x - hw} ${FRONT + 14} L${x + hw} ${FRONT + 14} Z`, fill: "url(#stg-torch)", class: "cone" }),
    sv("ellipse", { cx: x, cy: FRONT + 6, rx: hw, ry: 16, fill: "#fbe3a6", opacity: 0.5, class: "pool" }));
}
/** A torch whose fall is not known: a cone that sweeps the room, slowly, from his lamp. */
export function sweepCone(st: Stage, fromX: number): SVGElement {
  const top = FRONT - WATCH_H * 0.78, lx = fromX + 10, hw = bayW(st.n) * 0.36;
  const g = sv("g", { class: "torch sweep" }, sv("path", { d: `M${lx} ${top} L${lx - hw} ${FRONT + 14} L${lx + hw} ${FRONT + 14} Z`, fill: "url(#stg-torch)", class: "cone" }));
  st.layers.light.append(g);
  const span = Math.max(Math.abs(EDGE + 40 - lx), Math.abs(W - EDGE - 40 - lx));
  const ang = (Math.atan2(span, FRONT - top) * 180) / Math.PI;
  g.animate([{ transform: `rotate(${-ang * 0.8}deg)` }, { transform: `rotate(${ang * 0.8}deg)` }], { duration: 4200, iterations: Infinity, direction: "alternate", easing: "ease-in-out" });
  g.style.transformOrigin = `${lx}px ${top}px`;
  return g;
}
/** A pool of lamplight at x (a person's lamp, a tender's lamp). */
export function lampPool(st: Stage, x: number, r: number, grad = "stg-lamp", y = FRONT - 70): SVGElement {
  const c = sv("ellipse", { cx: x, cy: y, rx: r, ry: r * 0.9, fill: `url(#${grad})`, class: "lamp" });
  st.layers.light.append(c);
  return c;
}
export const personH = PERSON_H;
export type { Person };
