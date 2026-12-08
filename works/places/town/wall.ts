/**
 * The wall as an elevation: three terraces of 24 bays on the hill above the gate. Built schemes are drawn as their
 * buildings with a name board and a plate; the scheme under scaffold shows every crate in its placer's street colour;
 * unbuilt plots are pegged out with their names. DOM only; called from view.ts.
 */
import type { Ctx } from "../../core/types";
import { BAYS_PER_TERRACE, CHEST_COLOUR, SCHEMES, STREET_COLOURS, TERRACES, type Scheme, type SchemeDef } from "./model";
import { filledCount, nameOf, slotCount, streetIdx, town, whoOf } from "./rules";

const NS = "http://www.w3.org/2000/svg";
type A = Record<string, string | number>;
export function svg(tag: string, attrs: A = {}, ...kids: (Node | string | null | undefined | false)[]): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const k of kids) if (k) e.append(typeof k === "string" ? document.createTextNode(k) : k);
  return e;
}
const title = (t: string) => svg("title", {}, t);

const X0 = 74, BW = 45;
const GROUND = [436, 294, 152];
const HEIGHT: Record<string, number> = {
  tramShed: 78, marketHall: 96, terrace: 86, railwayHalt: 58, gasHolder: 88, baths: 84, schoolhouse: 92, lampRoom: 70, memorial: 98,
  clockTower: 94, readingRoom: 72, weighbridge: 48, ropeWalk: 56, windingHouse: 104, pumpHouse: 86, fireStation: 82, signalBox: 78, bandstand: 62, footbridge: 52,
};
const TONE: Record<SchemeDef["tone"], [string, string]> = {
  brick: ["#8d4f3b", "#6d3a2b"], stone: ["#b9ae93", "#968b70"], timber: ["#77603f", "#5a4830"], iron: ["#5b6a72", "#434f56"],
};
export const colourOf = (ctx: Ctx, who: string | null) => (!who ? "none" : who === "chest" ? CHEST_COLOUR : STREET_COLOURS[streetIdx(ctx, who)] ?? CHEST_COLOUR);

export interface WallHandlers { built(sc: Scheme): void; scaffold(sc: Scheme): void; plot(def: SchemeDef): void }

export function drawWall(ctx: Ctx, on: WallHandlers): SVGElement {
  const s = town(ctx);
  const root = svg("svg", { viewBox: "0 0 1200 470", class: "tw-wall", role: "img", "aria-label": "The wall: three terraces of bays, with the town's buildings, the scheme under scaffold and the plots still to build" });
  const standing = s.schemes.filter((x) => x.toppedOut !== undefined);
  const baysBuilt = standing.reduce((a, x) => a + SCHEMES.find((d) => d.key === x.key)!.width, 0);
  root.append(
    svg("text", { x: 14, y: 22, class: "tw-h" }, `THE WALL | ${ctx.state.town.name.toUpperCase()}`),
    svg("text", { x: 1186, y: 22, class: "tw-dim", "text-anchor": "end" }, `${standing.length} of ${SCHEMES.length} schemes standing | ${baysBuilt} of 72 bays built`),
  );
  let monument: SVGElement | null = null;
  // The monument stands at the end of the lower terrace once the wall is finished: one band a course, with no top.
  if (s.monument) {
    const m = s.monument;
    const courses = Math.floor(m.total / 24);
    const shown = Math.min(courses, 92), mx = 1160, mw = 30, g0 = GROUND[0]!;
    const grp = svg("g", { class: "tw-click" }, title(`The monument. ${courses} courses, ${m.total} crates, ${m.crates.you ?? 0} of them yours. Any crate adds to it.`));
    grp.append(svg("rect", { x: mx - 3, y: g0 - 6, width: mw + 6, height: 6, fill: "#968b70", stroke: "#1b2622" }));
    for (let k = 0; k < shown; k++) grp.append(svg("rect", { x: mx + Math.min(8, k * 0.12), y: g0 - 10 - k * 4, width: mw - 2 * Math.min(8, k * 0.12), height: 4, fill: k % 2 ? "#b9ae93" : "#a89d82", stroke: "#1b2622", "stroke-width": 0.5 }));
    // The course under way, as far as it has got.
    grp.append(svg("rect", { x: mx + Math.min(8, shown * 0.12), y: g0 - 10 - shown * 4, width: ((mw - 2 * Math.min(8, shown * 0.12)) * (m.total % 24)) / 24, height: 4, fill: "#f0b63a", stroke: (m.crates.you ?? 0) > 0 ? "#ffffff" : "#1b2622", "stroke-width": 0.6 }));
    grp.append(svg("text", { x: 1196, y: g0 + 13, "text-anchor": "end", class: "tw-plot" }, "MONUMENT"));
    grp.append(svg("text", { x: 1196, y: g0 - 18 - shown * 4, "text-anchor": "end", class: "tw-dim tw-small" }, `course ${courses}`));
    grp.addEventListener("click", () => ctx.go("town", "scheme"));
    monument = grp;
  }
  // The hill and its retaining walls.
  // Earth banks stepping down the hill between the terraces.
  for (let t = 1; t < 3; t++) {
    const y = GROUND[t]! + 16, yb = GROUND[t - 1]!;
    root.append(svg("path", { d: `M ${X0 - 8} ${y} L ${X0 + BAYS_PER_TERRACE * BW + 8} ${y} L ${X0 + BAYS_PER_TERRACE * BW + 30} ${yb} L ${X0 - 30} ${yb} Z`, fill: "#1b3029", stroke: "none" }));
    for (let k = 0; k < 14; k++) {
      const hx = X0 + 20 + ((k * 83 + t * 41) % (BAYS_PER_TERRACE * BW - 40));
      root.append(svg("path", { d: `M ${hx} ${y + 30 + ((k * 17) % 60)} l 6 -5 l 6 5`, fill: "none", stroke: "#2a4a3e", "stroke-width": 1 }));
    }
  }
  for (let t = 0; t < 3; t++) {
    const y = GROUND[t]!;
    root.append(svg("rect", { x: X0 - 8, y, width: BAYS_PER_TERRACE * BW + 16, height: 16, fill: "#3d4a43", stroke: "#56665d" }));
    for (let k = 0; k < 4; k++) root.append(svg("line", { x1: X0 - 8, x2: X0 + BAYS_PER_TERRACE * BW + 8, y1: y + 4 * k, y2: y + 4 * k, stroke: "#4c5a52", "stroke-width": 0.6 }));
    for (let b = 0; b <= BAYS_PER_TERRACE; b++) root.append(svg("line", { x1: X0 + b * BW, x2: X0 + b * BW, y1: y + 16, y2: y + 20, stroke: "#56665d" }));
    root.append(svg("text", { x: 14, y: y - 4, class: "tw-dim" }, TERRACES[t]!.split(" ")[0]!.toUpperCase()));
    root.append(svg("text", { x: 14, y: y + 12, class: "tw-dim tw-small" }, `bays ${t * 24 + 1}-${t * 24 + 24}`));
  }
  for (const def of SCHEMES) {
    const sc = s.schemes.find((x) => x.key === def.key);
    if (sc?.toppedOut !== undefined) root.append(building(ctx, def, sc, on));
    else if (sc) root.append(scaffold(ctx, def, sc, on));
    else root.append(plot(def, on));
  }
  if (monument) root.append(monument);
  return root;
}

function frame(def: SchemeDef) {
  const x = X0 + def.bay * BW + 3, w = def.width * BW - 6, g = GROUND[def.terrace]!, hgt = HEIGHT[def.key] ?? 80;
  return { x, w, g, hgt, top: g - hgt };
}

function plot(def: SchemeDef, on: WallHandlers): SVGElement {
  const { x, w, g, top } = frame(def);
  const grp = svg("g", { class: "tw-click" }, title(`Plot for the ${def.name}, ${def.width} bays. ${def.effect}`));
  grp.append(svg("rect", { x: x + 2, y: top, width: w - 4, height: g - top - 24, fill: "none", stroke: "#2c473d", "stroke-dasharray": "2 4" }));
  grp.append(svg("rect", { x, y: g - 24, width: w, height: 24, fill: "none", stroke: "#56665d", "stroke-dasharray": "4 3" }));
  for (let b = 1; b < def.width; b++) grp.append(svg("line", { x1: x + b * BW - 3, x2: x + b * BW - 3, y1: g - 6, y2: g, stroke: "#56665d" }));
  grp.append(svg("text", { x: x + w / 2, y: g - 9, "text-anchor": "middle", class: "tw-plot" }, def.width >= 3 ? def.name.toUpperCase() : def.name.split(" ")[0]!.toUpperCase()));
  grp.addEventListener("click", () => on.plot(def));
  return grp;
}

function scaffold(ctx: Ctx, def: SchemeDef, sc: Scheme, on: WallHandlers): SVGElement {
  const { x, w, g, hgt, top } = frame(def);
  const grp = svg("g", { class: "tw-click" }, title(`The ${def.name} under scaffold, ${filledCount(sc)} of ${slotCount(sc)} crates. Open the scheme.`));
  grp.append(svg("rect", { x, y: top, width: w, height: hgt, fill: "rgba(240,182,58,0.05)", stroke: "#8f8a6a", "stroke-dasharray": "5 4" }));
  const bands = [0.3, 0.42, 0.28];
  let yb = g;
  sc.rows.forEach((row, r) => {
    const bh = hgt * bands[r]!;
    const sw = w / row.slots.length;
    row.slots.forEach((slot, i) => {
      if (!slot.by) return;
      grp.append(svg("rect", { x: x + i * sw + 0.4, y: yb - bh + 0.4, width: sw - 0.8, height: bh - 0.8, fill: colourOf(ctx, slot.by), stroke: slot.by === "you" ? "#ffffff" : "none", "stroke-width": slot.by === "you" ? 1.2 : 0 }));
    });
    yb -= bh;
  });
  // Poles and ledgers.
  for (let b = 0; b <= def.width; b++) grp.append(svg("line", { x1: x + b * (w / def.width), x2: x + b * (w / def.width), y1: g, y2: top - 12, stroke: "#c8b27a", "stroke-width": 1.6 }));
  let yl = g;
  for (const f of bands) { yl -= hgt * f; grp.append(svg("line", { x1: x - 4, x2: x + w + 4, y1: yl, y2: yl, stroke: "#c8b27a", "stroke-width": 1.4 })); }
  for (let b = 0; b < def.width; b += 2) grp.append(svg("line", { x1: x + b * (w / def.width), x2: x + Math.min(def.width, b + 1) * (w / def.width), y1: g, y2: g - hgt * 0.72, stroke: "#c8b27a", "stroke-width": 0.8 }));
  const board = `${def.name.toUpperCase()} | ${filledCount(sc)}/${slotCount(sc)} | UNDER SCAFFOLD`;
  const bw = board.length * 6.6 + 12;
  const bx = Math.min(x - 2, 1196 - bw);
  const byy = def.terrace < 2 ? Math.max(top - 34, GROUND[def.terrace + 1]! + 20) : top - 34;
  grp.append(svg("rect", { x: bx, y: byy, width: bw, height: 18, fill: "#f0b63a", rx: 2 }));
  grp.append(svg("text", { x: bx + 6, y: byy + 13, class: "tw-board" }, board));
  grp.addEventListener("click", () => on.scaffold(sc));
  return grp;
}

function building(ctx: Ctx, def: SchemeDef, sc: Scheme, on: WallHandlers): SVGElement {
  const { x, w, g, hgt, top } = frame(def);
  const [body, dark] = TONE[def.tone];
  const grp = svg("g", { class: "tw-click" }, title(`The ${def.name}, Scheme ${sc.no}. Topped out by ${whoOf(ctx, sc.lastBy)}; largest holder ${whoOf(ctx, sc.topHolder)}. ${def.effect}`));
  const ink = "#1b2622";
  const lit = (i: number) => ((sc.no * 7 + i * 13) % 5 === 0 ? "#f3d27c" : "#22312c");
  const windows = (x0: number, y0: number, ww: number, hh: number, rows: number) => {
    const cols = Math.max(1, Math.floor(ww / 18));
    const cw = ww / cols;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      grp.append(svg("rect", { x: x0 + c * cw + cw * 0.28, y: y0 + r * (hh / rows) + 4, width: cw * 0.44, height: hh / rows - 9, fill: lit(r * cols + c), stroke: dark, "stroke-width": 0.8 }));
    }
  };
  const bodyTop = def.roof === "gable" || def.roof === "chimneys" ? top + Math.min(26, w * 0.18) : def.roof === "saw" ? top + 14 : def.roof === "clock" ? top + 22 : top;
  switch (def.roof) {
    case "spire": {
      const cx = x + w / 2;
      grp.append(svg("rect", { x: x + 6, y: g - 18, width: w - 12, height: 18, fill: dark, stroke: ink }));
      grp.append(svg("polygon", { points: `${cx - 14},${g - 18} ${cx - 8},${top + 10} ${cx},${top} ${cx + 8},${top + 10} ${cx + 14},${g - 18}`, fill: body, stroke: ink }));
      grp.append(svg("line", { x1: cx, x2: cx, y1: top + 22, y2: g - 26, stroke: dark, "stroke-width": 1 }));
      break;
    }
    case "arch": {
      grp.append(svg("path", { d: `M ${x} ${g} L ${x} ${top + 20} Q ${x + w / 2} ${top - 8} ${x + w} ${top + 20} L ${x + w} ${g}`, fill: "none", stroke: body, "stroke-width": 5 }));
      grp.append(svg("line", { x1: x - 2, x2: x + w + 2, y1: top + 24, y2: top + 24, stroke: body, "stroke-width": 4 }));
      for (let k = 1; k < 6; k++) grp.append(svg("line", { x1: x + (k * w) / 6, x2: x + (k * w) / 6, y1: top + 24, y2: g, stroke: dark, "stroke-width": 1.5 }));
      break;
    }
    case "tank": {
      grp.append(svg("rect", { x: x + 6, y: top + 10, width: w - 12, height: hgt - 10, fill: body, stroke: ink, rx: 6 }));
      for (let k = 0; k < 5; k++) grp.append(svg("line", { x1: x + 6, x2: x + w - 6, y1: top + 22 + k * ((hgt - 30) / 5), y2: top + 22 + k * ((hgt - 30) / 5), stroke: dark }));
      for (let k = 0; k <= 4; k++) grp.append(svg("line", { x1: x + (k * w) / 4, x2: x + (k * w) / 4, y1: top, y2: g, stroke: "#9aa6ab", "stroke-width": 1.4 }));
      grp.append(svg("line", { x1: x, x2: x + w, y1: top, y2: top, stroke: "#9aa6ab", "stroke-width": 1.4 }));
      break;
    }
    default: {
      grp.append(svg("rect", { x, y: bodyTop, width: w, height: g - bodyTop, fill: body, stroke: ink }));
      if (def.roof === "gable") grp.append(svg("polygon", { points: `${x - 4},${bodyTop} ${x + w / 2},${top} ${x + w + 4},${bodyTop}`, fill: dark, stroke: ink }));
      if (def.roof === "chimneys") {
        grp.append(svg("polygon", { points: `${x - 3},${bodyTop} ${x + 10},${top + 4} ${x + w - 10},${top + 4} ${x + w + 3},${bodyTop}`, fill: dark, stroke: ink }));
        for (let b = 0; b < def.width; b++) grp.append(svg("rect", { x: x + b * BW + BW / 2 - 4, y: top - 8, width: 8, height: 14, fill: body, stroke: ink }));
      }
      if (def.roof === "saw") {
        const n = def.width * 2, tw = w / n;
        let d = `M ${x} ${bodyTop}`;
        for (let k = 0; k < n; k++) d += ` L ${x + k * tw} ${top} L ${x + (k + 1) * tw} ${bodyTop}`;
        grp.append(svg("path", { d: d + " Z", fill: dark, stroke: ink }));
      }
      if (def.roof === "flat") grp.append(svg("rect", { x: x - 3, y: bodyTop - 5, width: w + 6, height: 6, fill: dark, stroke: ink }));
      if (def.roof === "lantern") {
        grp.append(svg("rect", { x: x - 3, y: bodyTop - 4, width: w + 6, height: 5, fill: dark, stroke: ink }));
        grp.append(svg("rect", { x: x + w * 0.3, y: bodyTop - 16, width: w * 0.4, height: 12, fill: "#f3d27c", stroke: ink }));
      }
      if (def.roof === "clock") {
        const tx = x + w / 2 - 16;
        grp.append(svg("rect", { x: tx, y: top - 14, width: 32, height: bodyTop - top + 14, fill: body, stroke: ink }));
        grp.append(svg("polygon", { points: `${tx - 3},${top - 14} ${tx + 16},${top - 30} ${tx + 35},${top - 14}`, fill: dark, stroke: ink }));
        grp.append(svg("circle", { cx: tx + 16, cy: top + 2, r: 10, fill: "#efe9d6", stroke: ink }));
        grp.append(svg("line", { x1: tx + 16, x2: tx + 16, y1: top + 2, y2: top - 5, stroke: ink }));
        grp.append(svg("line", { x1: tx + 16, x2: tx + 21, y1: top + 2, y2: top + 2, stroke: ink }));
      }
      const winTop = bodyTop + 18, winH = g - bodyTop - 40;
      if (winH > 12) windows(x + 2, winTop, w - 4, winH, winH > 40 ? 2 : 1);
      grp.append(svg("rect", { x: x + w / 2 - 6, y: g - 20, width: 12, height: 20, fill: dark, stroke: ink }));
    }
  }
  // Name board and plate.
  const by = def.roof === "spire" || def.roof === "arch" || def.roof === "tank" ? g - 46 : bodyTop + 3;
  const label = w < 100 ? def.name.split(" ")[0]!.toUpperCase() : def.name.toUpperCase();
  grp.append(svg("rect", { x: x + 3, y: by, width: w - 6, height: 13, fill: "#1d2a25", opacity: 0.9 }));
  grp.append(svg("text", { x: x + w / 2, y: by + 10, "text-anchor": "middle", class: "tw-name" }, label));
  // The plate is the largest shareholder's; a resident's own plate or star is outlined in white, as their crates are.
  const yoursHere = sc.topHolder === "you" || sc.lastBy === "you";
  const plate = sc.topHolder === "you" ? (w < 100 ? "YOUR PLATE" : `YOUR PLATE, ${sc.shares.you ?? 0} held`) : sc.lastBy === "you" ? "YOUR STAR" : w < 100 ? `${nameOf(ctx, sc.topHolder ?? sc.lastBy)}` : `plate: ${nameOf(ctx, sc.topHolder ?? sc.lastBy)}`;
  grp.append(svg("rect", { x: x + 3, y: g - 13, width: Math.min(w - 6, plate.length * 5.6 + 10), height: 11, fill: "#efe9d6", stroke: yoursHere ? "#ffffff" : "#8a7f60", "stroke-width": yoursHere ? 2 : 1 }));
  grp.append(svg("text", { x: x + 8, y: g - 4.5, class: "tw-plate" }, plate));
  grp.addEventListener("click", () => on.built(sc));
  return grp;
}

let plaqueNo = 0;
/** A name cut into a plaque, with what it gave beside it; the reader's own name is picked out. */
export interface PlaqueName { name: string; n?: string; you?: boolean; star?: boolean }
/**
 * A cast brass plaque, as it would be screwed to the building or the wall of the square: a heading, a few lines of
 * record, and every name in columns in the order the plaque was cast. It is a picture of the object, not a table.
 */
export function drawPlaque(o: { heading: string; lines: string[]; names: PlaqueName[]; foot?: string; tone?: "brass" | "stone" }): SVGElement {
  const cols = o.names.length > 18 ? 3 : o.names.length > 6 ? 2 : 1;
  const rows = Math.ceil(o.names.length / cols);
  const W = 640, top = 44 + o.lines.length * 17 + 14, H = top + Math.max(1, rows) * 17 + (o.foot ? 34 : 18);
  const stone = o.tone === "stone";
  const [hi, lo, ink, rim] = stone ? ["#c9c0a8", "#a99f86", "#3a352a", "#7e7662"] : ["#d8b45c", "#a9822f", "#3b2a08", "#6f5317"];
  const id = `twpl${++plaqueNo}`; // a gradient id unique on the page
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "tw-plaque", role: "img", "aria-label": `${o.heading}: a plaque with ${o.names.length} names` });
  const defs = svg("defs", {}, svg("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 }, svg("stop", { offset: "0", "stop-color": hi }), svg("stop", { offset: "1", "stop-color": lo })));
  root.append(defs,
    svg("rect", { x: 3, y: 3, width: W - 6, height: H - 6, rx: 10, fill: `url(#${id})`, stroke: rim, "stroke-width": 3 }),
    svg("rect", { x: 14, y: 14, width: W - 28, height: H - 28, rx: 5, fill: "none", stroke: rim, "stroke-width": 1.2, opacity: 0.8 }));
  for (const [sx, sy] of [[24, 24], [W - 24, 24], [24, H - 24], [W - 24, H - 24]] as const) {
    root.append(svg("circle", { cx: sx, cy: sy, r: 5, fill: lo, stroke: rim }), svg("line", { x1: sx - 3.5, y1: sy - 1, x2: sx + 3.5, y2: sy + 1, stroke: rim, "stroke-width": 1.4 }));
  }
  const text = (x: number, y: number, t: string, size: number, anchor = "middle", weight = "normal") =>
    svg("text", { x, y, "text-anchor": anchor, fill: ink, "font-family": "Georgia, 'Times New Roman', serif", "font-size": size, "font-weight": weight, "letter-spacing": size > 14 ? 2.5 : 1 }, t);
  root.append(text(W / 2, 40, o.heading.toUpperCase(), 19, "middle", "bold"));
  o.lines.forEach((l, i) => root.append(text(W / 2, 62 + i * 17, l.toUpperCase(), 11)));
  root.append(svg("line", { x1: 60, x2: W - 60, y1: top - 8, y2: top - 8, stroke: rim, "stroke-width": 1 }));
  const cw = (W - 80) / cols;
  o.names.forEach((nm, k) => {
    const c = Math.floor(k / Math.max(1, rows)), r = k % Math.max(1, rows);
    const x = 40 + c * cw, y = top + 10 + r * 17;
    if (nm.you) root.append(svg("rect", { x: x - 4, y: y - 12, width: cw - 10, height: 16, rx: 2, fill: "#fff6d8", opacity: 0.55, stroke: ink, "stroke-width": 0.8 }));
    root.append(text(x, y, `${nm.star ? "★ " : ""}${nm.name.toUpperCase()}`, 11.5, "start", nm.you ? "bold" : "normal"));
    if (nm.n) root.append(text(x + cw - 18, y, nm.n, 11, "end"));
  });
  if (!o.names.length) root.append(text(W / 2, top + 10, "NO NAMES CUT YET", 11));
  if (o.foot) root.append(text(W / 2, H - 22, o.foot.toUpperCase(), 10));
  return root;
}

/** The scheme close up, as the book's mock: rows of slots, each a crate in its placer's colour or an open slot for a named good. */
export function drawSchemeGrid(ctx: Ctx, sc: Scheme, onSlot: (r: number, i: number) => void, canPlace: (r: number, i: number) => boolean, describe: (r: number, i: number) => string): SVGElement {
  const len = Math.max(...sc.rows.map((r) => r.slots.length));
  const SW = len > 20 ? 24 : 28, GAP = 2, LX = 84;
  const W = LX + len * (SW + GAP) + 10, H = 3 * (SW + 8) + 20;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "tw-grid", style: `max-width:${W}px` });
  const ABBR: Record<string, string> = { grit: "gr", coolant: "co", plate: "pl", windings: "wi", cells: "ce", lenses: "le", toolsteel: "ts" };
  [...sc.rows].reverse().forEach((row, ri) => {
    const r = sc.rows.length - 1 - ri;
    const y = 8 + ri * (SW + 8);
    root.append(svg("text", { x: 4, y: y + SW / 2 + 4, class: "tw-dim" }, row.name.toUpperCase()));
    row.slots.forEach((slot, i) => {
      const x = LX + i * (SW + GAP);
      const open = !slot.by && (r === 0 || !!sc.rows[r - 1]!.slots[i]?.by);
      const mine = canPlace(r, i);
      const g = svg("g", mine ? { class: "tw-click" } : {}, title(describe(r, i)));
      g.append(svg("rect", {
        x, y, width: SW, height: SW, rx: 2,
        fill: slot.by ? colourOf(ctx, slot.by) : open ? "rgba(240,182,58,0.08)" : "none",
        stroke: slot.by === "you" ? "#ffffff" : mine ? "#f0b63a" : open ? "#9db3a6" : "#3c5a4e",
        "stroke-width": slot.by === "you" || mine ? 2 : 1, ...(open || slot.by ? {} : { "stroke-dasharray": "3 2" }),
      }));
      g.append(svg("text", { x: x + SW / 2, y: y + SW / 2 + 4, "text-anchor": "middle", class: slot.by ? "tw-slot-on" : open ? "tw-slot-open" : "tw-slot-off" }, ABBR[slot.g] ?? slot.g));
      if (mine) g.addEventListener("click", () => onSlot(r, i));
      root.append(g);
    });
  });
  return root;
}
