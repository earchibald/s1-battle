/**
 * The Offices: drawing. SVG helpers, the small pictures used in lines of text and on the briefing sheet, and the engraved
 * plates from the art set (works/art) as image sources for the stage, tinted through a ramp and cached.
 */
import * as E from "./model";
import { M_COL } from "./plan";
import { entry, has, loadSet, RAMPS, standIn, tinted, type Kind, type Ramp } from "../../art";

export const NS = "http://www.w3.org/2000/svg";
export type Kid = Node | string | number | null | undefined | false | Kid[];
export function sv(tagName: string, attrs: Record<string, unknown> = {}, ...kids: Kid[]): SVGElement {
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
export const txt = (x: number, y: number, s: string | number, cls = "ofc-t", extra: Record<string, unknown> = {}) => {
  const { fill, ...rest } = extra;
  return sv("text", { x, y, class: cls, style: fill ? `fill:${String(fill)}` : undefined, ...rest }, s);
};

export function machineToken(name: string, x: number, y: number, r: number, faint = false): SVGElement {
  const c = M_COL[name] ?? "#ccc", g = sv("g", { opacity: faint ? 0.45 : 1 });
  if (name === "floor polisher") g.append(sv("circle", { cx: x, cy: y, r, fill: c, stroke: "#1b1405" }), sv("circle", { cx: x, cy: y, r: r * 0.5, fill: "none", stroke: "#1b1405", "stroke-dasharray": "2 2" }));
  else if (name === "mail cart") g.append(sv("rect", { x: x - r, y: y - r * 0.7, width: 2 * r, height: r * 1.2, rx: 2, fill: c, stroke: "#1b1405" }), sv("circle", { cx: x - r * 0.55, cy: y + r * 0.7, r: r * 0.3, fill: "#1b1405" }), sv("circle", { cx: x + r * 0.55, cy: y + r * 0.7, r: r * 0.3, fill: "#1b1405" }));
  else if (name === "franking machine") g.append(sv("rect", { x: x - r * 0.85, y: y - r * 0.85, width: r * 1.7, height: r * 1.7, fill: c, stroke: "#1b1405" }), sv("path", { d: `M${x - r * 0.45} ${y - r * 0.3} H${x + r * 0.45} L${x} ${y + r * 0.5} Z`, fill: "#1b1405" }));
  else if (name === "shredder") g.append(sv("rect", { x: x - r, y: y - r * 0.8, width: 2 * r, height: r * 1.1, fill: c, stroke: "#1b1405" }), sv("path", { d: `M${x - r} ${y + r * 0.3} l${r * 0.33} ${r * 0.55} l${r * 0.33} -${r * 0.55} l${r * 0.33} ${r * 0.55} l${r * 0.33} -${r * 0.55} l${r * 0.33} ${r * 0.55} l${r * 0.33} -${r * 0.55}`, fill: "none", stroke: c, "stroke-width": 1.6 }));
  else g.append(sv("path", { d: `M${x} ${y - r} L${x + r} ${y - r * 0.3} L${x + r * 0.7} ${y + r} H${x - r * 0.7} L${x - r} ${y - r * 0.3} Z`, fill: c, stroke: "#1b1405" }), sv("rect", { x: x - r * 0.5, y: y - r * 0.25, width: r, height: r * 0.28, fill: "#1b1405" }));
  return g;
}
export function watchToken(x: number, y: number, r: number): SVGElement {
  return sv("g", {}, sv("circle", { cx: x, cy: y, r, fill: "#27456f", stroke: "#e6eee3", "stroke-width": 1.5 }),
    sv("path", { d: `M${x - r * 0.8} ${y - r * 0.35} Q${x} ${y - r * 1.5} ${x + r * 0.8} ${y - r * 0.35} L${x + r * 1.15} ${y - r * 0.2} H${x - r * 0.8} Z`, fill: "#e6eee3" }),
    sv("circle", { cx: x + r * 0.2, cy: y + r * 0.35, r: r * 0.28, fill: "#f0d36a" }));
}
export function youToken(x: number, y: number, r: number, hidden = false): SVGElement {
  return sv("g", { opacity: hidden ? 0.55 : 1 }, sv("circle", { cx: x, cy: y, r, fill: "#f0b63a", stroke: "#1b1405", "stroke-width": 1.5 }), txt(x, y + 3, "YOU", "ofc-ink", { "text-anchor": "middle", "font-size": Math.max(6, r * 0.62) }));
}
/** The neighbour signed in with you: a blue disc with their initial. */
export function mateToken(x: number, y: number, r: number, name: string, hidden = false): SVGElement {
  return sv("g", { opacity: hidden ? 0.55 : 1 }, sv("circle", { cx: x, cy: y, r, fill: "#6fb7e6", stroke: "#1b1405", "stroke-width": 1.5 }), txt(x, y + 3.5, name.slice(0, 1).toUpperCase(), "ofc-ink", { "text-anchor": "middle", "font-size": Math.max(7, r * 0.9) }));
}
export function tenderToken(x: number, y: number, r: number): SVGElement {
  return sv("g", {}, sv("rect", { x: x - r, y: y - r * 0.7, width: 2 * r, height: r * 1.3, rx: 3, fill: "#3f8a6d", stroke: "#e6eee3" }), sv("circle", { cx: x - r * 0.5, cy: y + r * 0.75, r: r * 0.3, fill: "#e6eee3" }), sv("circle", { cx: x + r * 0.5, cy: y + r * 0.75, r: r * 0.3, fill: "#e6eee3" }));
}
/**
 * Your tender, drawn: a squat green body on a track, a lamp on a stalk (bigger for a stronger lamp), and its tool at the front:
 * a saw's blade, a jack's screw, a horn's bell, or for the trolley a rack on top. Nothing of the Company's is built like it.
 */
export function tenderPic(pattern: string, w = 40): SVGElement {
  const t = E.TENDERS[pattern] ?? E.TENDERS.trolley!, lr = 1.6 + t.lamp * 0.55;
  const tool = t.tool === "saw"
    ? sv("g", {}, sv("circle", { cx: 33, cy: 17, r: 5.2, fill: "#cfd8d2", stroke: "#1b1405", "stroke-width": 0.8 }),
      sv("path", { d: "M33 10.8 l1 2 M38.6 14.2 l-2 0.8 M38.6 19.8 l-2 -0.8 M33 23.2 l1 -2 M27.6 19.8 l2 -0.8", stroke: "#cfd8d2", "stroke-width": 1.6 }), sv("circle", { cx: 33, cy: 17, r: 1.3, fill: "#1b1405" }))
    : t.tool === "jack" ? sv("g", {}, sv("rect", { x: 31, y: 9, width: 4, height: 13, fill: "#cfd8d2", stroke: "#1b1405", "stroke-width": 0.7 }),
      sv("path", { d: "M31 12 h4 M31 15 h4 M31 18 h4", stroke: "#1b1405", "stroke-width": 0.8 }), sv("rect", { x: 29, y: 6.5, width: 8, height: 2.5, fill: "#cfd8d2" }))
    : t.tool === "horn" ? sv("path", { d: "M28 15.5 L34 12.5 Q37 8 39 7 V24 Q37 23 34 19.5 L28 18.5 Z", fill: "#e6c07a", stroke: "#1b1405", "stroke-width": 0.8 })
    : sv("path", { d: "M8 9.5 V5 H27 V9.5 M12 5 V9.5 M17.5 5 V9.5 M23 5 V9.5", fill: "none", stroke: "#cfd8d2", "stroke-width": 1.3 });
  return sv("svg", { class: "ofc-ico ofc-tender-pic", width: w, height: (w * 32) / 42, viewBox: "0 0 42 32", "aria-hidden": "true" },
    sv("rect", { x: 3, y: 22.5, width: 27, height: 7.5, rx: 3.7, fill: "#16221d", stroke: "#cfe3d6", "stroke-width": 1 }),
    [7, 12.5, 18, 23.5, 27].map((x) => sv("circle", { cx: x, cy: 26.2, r: 1.6, fill: "#cfe3d6" })),
    sv("rect", { x: 5, y: 10, width: 23, height: 12.5, rx: 2.5, fill: "#3f8a6d", stroke: "#e6eee3", "stroke-width": 1 }),
    sv("rect", { x: 8, y: 13, width: 8, height: 4, rx: 1, fill: "#16221d" }),
    sv("line", { x1: 22, y1: 10, x2: 22, y2: 4.5, stroke: "#e6eee3", "stroke-width": 1.2 }), sv("circle", { cx: 22, cy: 4.5 - lr / 3, r: lr, fill: "#f0d36a", stroke: "#1b1405", "stroke-width": 0.6 }),
    tool);
}
/** A Company machine, or the watchman, as a small picture for a line of text. */
export const machIcon = (name: string, size = 15): SVGElement => sv("svg", { class: "ofc-ico", width: size, height: size, viewBox: "0 0 20 20", "aria-hidden": "true" }, machineToken(name, 10, 10, 8.2));
export const watchIcon = (size = 15): SVGElement => sv("svg", { class: "ofc-ico", width: size, height: size, viewBox: "0 0 20 20", "aria-hidden": "true" }, watchToken(9, 11, 7));
export function arrowDefs(): SVGElement {
  const mk = (id: string, col: string) => sv("marker", { id, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, sv("path", { d: "M0 0 L10 5 L0 10 z", fill: col }));
  return sv("defs", {}, mk("ofc-arr", "#e6eee3"), ...Object.entries(M_COL).map(([n, c]) => mk("ofc-arr-" + n.replace(/\W/g, ""), c)), mk("ofc-arr-w", "#f0d36a"));
}
/** Text for a box n 11px characters wide: a little over is squeezed to the box, far over is cut at a word, never mid-word. */
export const fit = (x: number, y: number, s: string, n: number, cls: string, extra: Record<string, unknown> = {}) => {
  const cw = cls === "ofc-s" ? 6.35 : cls === "ofc-ink" ? 6.3 : 6.6, box = n * 6.7, most = Math.floor((box * 1.3) / cw);
  const t = s.length > most ? s.slice(0, most + 1).replace(/[\s,;:]+\S*$/, "") : s;
  return txt(x, y, t, cls, t.length * cw > box ? { ...extra, textLength: box, lengthAdjust: "spacingAndGlyphs" } : extra);
};

// ---- engraved plates from the art set (works/art), for the stage

/**
 * The stage's ramps, ink to light, from the game's palette. Your own figure is lamp amber, your tender green, a neighbour
 * water blue, the Company's machines cold steel, the watchman night blue; the room and its furniture the Offices' night.
 */
export const RAMP = {
  room: ["#030806", "#0a1712", "#12302a", "#2c4a3a", "#6d6a3e"],
  thing: RAMPS.officesNight,
  floor: ["#020504", "#08130f", "#102620", "#24423a", "#4a5a42"],
  you: ["#140c02", "#3e2a0a", "#9a6a1c", "#f0b63a", "#fde6a8"],
  mate: ["#04101a", "#10303f", "#2f6577", "#6fb6d9", "#d6eef6"],
  tender: ["#04120c", "#0f3426", "#2f6e56", "#7fd4a0", "#dcf5e6"],
  company: ["#0a0c0d", "#23292b", "#5e6866", "#b3bdb9", "#eef2ee"],
  watchman: ["#050912", "#17233c", "#41608f", "#9fb8dc", "#e6eefa"],
  paper: RAMPS.paper,
} as const satisfies Record<string, readonly string[]>;
export type RampKey = keyof typeof RAMP;

/**
 * Until the offices set is generated, a plate of the proof set stands in where one is close enough: the workman with a lamp for
 * every person (drawn inverted, pale on the dark stage), the tracked machine for every machine, the desk and the crate. The
 * offices plate is used the moment it exists.
 */
const PERSON = { id: "proof/lamp-figure", invert: true }, DESK = { id: "proof/desk" }, CRATE = { id: "proof/crate" };
/** A person's pose with no plate of its own borrows your walking or crouching plate (a neighbour's too, in their colour). */
const WALK = { id: "offices/you-walk", invert: true }, CROUCH = { id: "offices/you-hide", invert: true };
/**
 * The Company's units, your tender and the watchman have no stand-in plate: one tracked machine for all of them read as one
 * machine. Until their own plates exist each is drawn (unitShape, tenderShape, watchmanShape) with its own silhouette and size.
 * A list is tried in order.
 */
export const ALT: Record<string, { id: string; invert?: boolean } | { id: string; invert?: boolean }[]> = {
  ...Object.fromEntries(["you", "neighbour"].flatMap((w) => ["walk", "stand", "hide", "reach"].map((p) => [`offices/${w}-${p}`, [p === "hide" ? CROUCH : WALK, PERSON]]))),
  "offices/desks": DESK, "offices/directors-desk": DESK, "offices/kneehole-desk": DESK,
  "offices/crate": CRATE, "offices/packing-case": CRATE, "offices/parcel-hamper": CRATE, "offices/laundry-hamper": CRATE, "offices/mail-sack": CRATE, "offices/strongbox": CRATE,
  "offices/lift-gate": { id: "proof/cage-gate" },
  "offices/floor-boards": { id: "proof/stone-floor" }, "offices/floor-lino": { id: "proof/stone-floor" }, "offices/floor-parquet": { id: "proof/stone-floor" }, "offices/floor-water": { id: "proof/stone-floor" },
  "offices/landing": { id: "proof/brick-wall" }, "offices/corridor": { id: "proof/brick-wall" }, "offices/store": { id: "proof/brick-wall" }, "offices/office": { id: "proof/brick-wall" }, "offices/back-office": { id: "proof/brick-wall" },
};
/** Plates whose drawing is a dark silhouette: drawn inverted, so that they show on the dark stage. */
const SILHOUETTE = /^offices\/(you|neighbour|watchman)-/;
const urls = new Map<string, string | null>();
/** Width over height of the plate an id is drawn with (its own, or the stand-in it borrows), once known. */
const aspects = new Map<string, number>();
const loading = new Map<string, Promise<string | null>>();
/** The plate an id is drawn with: its own, else the first stand-in in ALT that exists. Needs the sets loaded. */
async function resolvePlate(id: string): Promise<{ use: string; invert: boolean } | null> {
  await loadSet(id.split("/")[0]!);
  if (has(id)) return { use: id, invert: SILHOUETTE.test(id) };
  const alt = ALT[id];
  for (const a of alt ? (Array.isArray(alt) ? alt : [alt]) : []) {
    await loadSet(a.id.split("/")[0]!);
    if (has(a.id)) return { use: a.id, invert: !!a.invert };
  }
  return null;
}
/** The object URL of a plate through a ramp, or null when neither the set nor the proof set has a plate for it (the drawn fallback stays). */
function plateLoad(id: string, ramp: Ramp, kind: Kind): Promise<string | null> {
  const key = `${id}|${String(ramp)}`;
  let p = loading.get(key);
  if (!p) {
    p = (async () => {
      const r = await resolvePlate(id);
      if (!r) return null;
      const e = entry(r.use);
      if (e && e.w > 0 && e.h > 0) aspects.set(id, e.w / e.h);
      const c = await tinted(r.use, ramp, { kind: kind === "backdrop" && r.use.startsWith("proof/brick") ? "texture" : kind, invert: r.invert });
      return new Promise<string | null>((res) => c.toBlob((b) => res(b ? URL.createObjectURL(b) : null), "image/png"));
    })().catch(() => null).then((u) => { urls.set(key, u); return u; });
    loading.set(key, p);
  }
  return p;
}
/**
 * A cut-out plate keeps a little paper round the drawing (the processor's pad, about this much of its longest side), so that a
 * plate sized by its height is drawn this much larger and set this much lower, to stand its drawing on the floor line.
 */
const PAD = 0.016;
/**
 * Size an <image> to its plate's own shape: `h` is the height of the drawing, standing on `bottom`, centred on `cx`. Used for
 * everything that stands at a common scale (figures, machines, furniture), where fitting the plate into a fixed box would shrink
 * a tall plate in a narrow box or a wide one in a tall box.
 */
export function sizeByHeight(img: Element, aspect: number, cx: number, bottom: number, h: number, within?: { l: number; r: number }): void {
  const long = Math.max(1, aspect), k = 1 / (1 - 2 * PAD * long);
  let ih = h * k, iw = ih * aspect;
  // Kept within a span (a bay of the set): narrowed to it if wider, else moved along to fit.
  if (within) {
    const span = within.r - within.l;
    if (iw > span) { iw = span; ih = iw / aspect; }
    cx = Math.min(within.r - iw / 2, Math.max(within.l + iw / 2, cx));
  }
  const pad = PAD * long * ih;
  img.setAttribute("x", String(cx - iw / 2)); img.setAttribute("y", String(bottom - ih + pad));
  img.setAttribute("width", String(iw)); img.setAttribute("height", String(ih));
}
/**
 * A plate as an SVG <image> in a box (x, y, w, h), placed by `fitTo` ("xMidYMax meet": standing on the box's floor). Until the plate
 * is loaded (or when the set has none) the `fallback` drawing shows instead; the image takes its place when it arrives. With
 * `byHeight` the plate is drawn the box's height, as wide as its own shape makes it, centred on the box and standing on its floor
 * (and, given a span, kept within it).
 */
export function plate(id: string, ramp: RampKey, box: { x: number; y: number; w: number; h: number }, fallback: SVGElement | null = null, kind: Kind = "sprite", fitTo = "xMidYMax meet", cls = "", byHeight: boolean | { l: number; r: number } = false): SVGElement {
  const r = RAMP[ramp], key = `${id}|${String(r)}`, known = urls.get(key);
  const img = sv("image", { x: box.x, y: box.y, width: box.w, height: box.h, preserveAspectRatio: fitTo, class: `pl ${cls}`.trim(), "data-plate": id });
  const g = sv("g", { class: "plg" }, fallback, img);
  const shape = () => { const a = aspects.get(id); if (byHeight && a) sizeByHeight(img, a, box.x + box.w / 2, box.y + box.h, box.h, typeof byHeight === "object" ? byHeight : undefined); };
  if (known) { img.setAttribute("href", known); shape(); fallback?.remove(); }
  else {
    img.setAttribute("visibility", "hidden");
    void plateLoad(id, r, kind).then((u) => { if (!u) return; img.setAttribute("href", u); shape(); img.removeAttribute("visibility"); fallback?.remove(); });
  }
  return g;
}
/** Start loading plates before they are drawn, so a play-through's poses swap without a gap. */
export function preload(ids: [string, RampKey][]): void { for (const [id, r] of ids) void plateLoad(id, RAMP[r], "sprite"); }
/** The URL of a plate already loaded, for swapping a figure's pose in place; null if it is not loaded yet. */
export function plateNow(id: string, ramp: RampKey): string | null { return urls.get(`${id}|${String(RAMP[ramp])}`) ?? null; }
/** Width over height of a loaded plate (its own or its stand-in's), or null before it has loaded. */
export function plateAspect(id: string): number | null { return aspects.get(id) ?? null; }
/** The stand-in the art module draws for a plate it does not have: kept for a dev check, not drawn on the stage. */
export const standInOf = (id: string): HTMLCanvasElement => standIn(id, "sprite");

/** The plate id for a thing in a room (a box, a record, the clock, a cover), by its name. */
export const THING_PLATE: Record<string, string> = {
  pigeonholes: "pigeonholes", "mail sack": "mail-sack", "cart timetable": "cart-timetable", desks: "desks", "desk diary": "desk-diary",
  "filing cabinet": "filing-cabinet", "side cabinet": "side-cabinet", strongbox: "strongbox", "shredder log": "cart-timetable",
  shelves: "store-shelves", crate: "crate", "service card": "cart-timetable", "duty roster": "cart-timetable", "time clock": "time-clock",
  strongroom: "strongroom", "director's desk": "directors-desk", "plan chest": "plan-chest", "head's safe": "heads-safe",
  "kneehole desk": "kneehole-desk", "stationery cupboard": "stationery-cupboard", "coat cupboard": "coat-cupboard", "parcel hamper": "parcel-hamper",
  "broom cupboard": "broom-cupboard", "laundry hamper": "laundry-hamper", "packing case": "packing-case", "dust sheet": "dust-sheet",
  "window curtains": "window-curtains", "leather settee": "leather-settee",
};
/**
 * The common scale of the stage, in its units: a door is DOOR high, a person three quarters of it, a tender about half a person.
 * Heights below are the art spec's (scripts/works-art/specs/offices.json, `h` and `y`, in door heights) times DOOR.
 */
export const DOOR = 200;
const d = (h: number, y = 0): [number, number] => [Math.round(h * DOOR), Math.round(y * DOOR)];
/** How tall a thing stands on the stage (in stage units, the room 400 high) and how high off the floor it hangs (0: on the floor). */
export const THING_SIZE: Record<string, [number, number]> = {
  pigeonholes: d(0.5, 0.35), "mail sack": d(0.4), "cart timetable": d(0.18, 0.5), desks: d(0.42), "desk diary": d(0.15, 0.52), "filing cabinet": d(0.55),
  "side cabinet": d(0.42), strongbox: d(0.32), "shredder log": d(0.18, 0.5), shelves: d(0.8), crate: d(0.35), "service card": d(0.18, 0.5),
  "duty roster": d(0.18, 0.5), "time clock": d(0.35, 0.4), strongroom: d(1), "director's desk": d(0.45), "plan chest": d(0.4), "head's safe": d(0.45),
  "kneehole desk": d(0.42), "stationery cupboard": d(0.85), "coat cupboard": d(0.9), "parcel hamper": d(0.38), "broom cupboard": d(0.85),
  "laundry hamper": d(0.4), "packing case": d(0.5), "dust sheet": d(0.5), "window curtains": d(0.95), "leather settee": d(0.4),
};
/** An article's plate, by its name. */
export function articlePlate(name: string): string {
  const n = name.toLowerCase();
  if (n.startsWith("minutes") || /timetable|routing|sign table|ledger page|resolutions|cost sheet|slip/.test(n)) return "file";
  if (n.startsWith("form ")) return "form";
  const m: Record<string, string> = { "punch tape": "punch-tape", stamp: "stamp", "door key": "key", "punch card": "punch-card", "petty cash": "petty-cash", blueprint: "blueprint",
    "tin of tea": "tin-of-tea", stationery: "stationery", "desk lamp": "desk-lamp", "hat stand": "hat-stand", "wall clock": "wall-clock", "brass inkstand": "inkstand",
    "boardroom clock": "prize-clock", "great ledger": "prize-ledger", "chairman's portrait": "prize-portrait" };
  return m[n] ?? (/portrait|picture/.test(n) ? "prize-portrait" : /clock/.test(n) ? "prize-clock" : /ledger|book/.test(n) ? "prize-ledger" : /press|seal/.test(n) ? "prize-seal-press" : /scales|machine|instrument|calculat/.test(n) ? "prize-instrument" : "file");
}
/** A Company machine's plate, by its name. */
export const MACHINE_PLATE: Record<string, string> = { "mail cart": "mail-cart", "floor polisher": "floor-polisher", shredder: "shredder", "franking machine": "franking-machine", commissionaire: "commissionaire" };
/** A machine's height and width on the stage: the polisher low and wide, the shredder a hopper, the commissionaire a tall column. */
export const MACHINE_H: Record<string, number> = { "mail cart": d(0.46)[0], "floor polisher": d(0.34)[0], shredder: d(0.52)[0], "franking machine": d(0.44)[0], commissionaire: d(0.9)[0] };
export const MACHINE_W: Record<string, number> = { "mail cart": 128, "floor polisher": 164, shredder: 98, "franking machine": 108, commissionaire: 76 };
/** A room's backdrop, by its kind. */
export const BACKDROP: Record<E.RoomKind, string> = { landing: "landing", corridor: "corridor", office: "office", store: "store", "back office": "back-office" };

// ---- drawn fallbacks: plain shapes standing on (0, 0), shown until a plate arrives

/** A person with a lamp, h high, facing right. */
export function personShape(h: number, fill: string, crouch = false): SVGElement {
  const k = h / 150, y = crouch ? 40 * k : 0;
  return sv("g", { class: "fb" },
    sv("path", { d: `M${-14 * k} 0 L${-10 * k} ${-62 * k + y} L${-18 * k} ${-110 * k + y} Q0 ${-122 * k + y} ${18 * k} ${-110 * k + y} L${10 * k} ${-62 * k + y} L${14 * k} 0 Z`, fill, stroke: "#050a08", "stroke-width": 2 }),
    sv("circle", { cx: 0, cy: -128 * k + y, r: 13 * k, fill, stroke: "#050a08", "stroke-width": 2 }),
    sv("path", { d: `M${-15 * k} ${-136 * k + y} h${30 * k} l${-4 * k} ${-8 * k} h${-22 * k} Z`, fill: "#050a08" }),
    sv("line", { x1: 12 * k, y1: -96 * k + y, x2: 28 * k, y2: -70 * k + y, stroke: fill, "stroke-width": 5 * k }),
    sv("circle", { cx: 30 * k, cy: -62 * k + y, r: 7 * k, fill: "#f0d36a", stroke: "#050a08" }));
}
/** A machine on treads: a riveted box, h high. */
export function machineShape(h: number, fill: string, wide = 1): SVGElement {
  const w = h * 0.9 * wide;
  return sv("g", { class: "fb" },
    sv("rect", { x: -w / 2, y: -h * 0.24, width: w, height: h * 0.24, rx: h * 0.11, fill: "#0b1210", stroke: fill, "stroke-width": 2 }),
    sv("rect", { x: -w * 0.42, y: -h, width: w * 0.84, height: h * 0.78, rx: 4, fill, stroke: "#050a08", "stroke-width": 2 }),
    [0.2, 0.5, 0.8].map((f) => sv("circle", { cx: -w * 0.42 + w * 0.84 * f, cy: -h * 0.9, r: 2.2, fill: "#050a08" })),
    sv("circle", { cx: w * 0.24, cy: -h * 0.7, r: h * 0.08, fill: "#f0d36a", stroke: "#050a08" }));
}
/** Furniture: a plain panelled block. */
export function blockShape(w: number, h: number, fill = "#2c4a3a"): SVGElement {
  return sv("g", { class: "fb" }, sv("rect", { x: -w / 2, y: -h, width: w, height: h, fill, stroke: "#0a1612", "stroke-width": 2, rx: 2 }),
    sv("rect", { x: -w / 2 + 6, y: -h + 6, width: w - 12, height: h * 0.4, fill: "none", stroke: "#0a1612", "stroke-width": 1.5 }));
}

/**
 * Furniture drawn in line and hatching, standing on (0, 0), w wide and h high: what the stage shows for a thing until its plate
 * exists. Ink outline, a mid tone, hatching on the shaded side, a pale edge where the lamp would catch it.
 */
// The Offices' night: deep green and ink, a pale green edge; amber comes only from the lamps laid over them.
const INK = "#050c0a", BODY = "#24403a", PALE = "#8fb3a2", DARK = "#11241f", DRAWER = "#2d4d44", LIT = "#3a5f53", PAPER = "#b9b6a2";
const hatchOn = (x: number, y: number, w: number, h: number, o = 0.55): SVGElement => sv("rect", { x, y, width: w, height: h, fill: "url(#stg-hatch)", opacity: o });
const box = (x: number, y: number, w: number, h: number, fill = BODY, rx = 1.5): SVGElement => sv("rect", { x, y, width: w, height: h, fill, stroke: INK, "stroke-width": 2, rx });
const knob = (x: number, y: number, r = 2.6): SVGElement => sv("circle", { cx: x, cy: y, r, fill: PALE, stroke: INK, "stroke-width": 1 });
export function thingShape(name: string, w: number, h: number): SVGElement {
  const g = sv("g", { class: "fb" }), x0 = -w / 2;
  const add = (...e: SVGElement[]) => g.append(...e);
  const edge = () => add(sv("line", { x1: x0 + 3, y1: -h + 3, x2: x0 + 3, y2: -3, stroke: PALE, "stroke-width": 1.4, opacity: 0.8 }), hatchOn(x0 + w * 0.68, -h, w * 0.32, h));
  if (/filing cabinet|plan chest|side cabinet/.test(name)) {
    const rows = name === "plan chest" ? 6 : name === "side cabinet" ? 2 : 4, top = name === "side cabinet" ? 0.3 : 0;
    add(box(x0, -h, w, h));
    if (top) add(sv("rect", { x: x0 - 3, y: -h - 4, width: w + 6, height: 6, fill: DARK, stroke: INK }));
    for (let i = 0; i < rows; i++) { const dh = (h - 8) / rows, y = -h + 4 + i * dh; add(box(x0 + 4, y + 1, w - 8, dh - 3, DRAWER), sv("rect", { x: -7, y: y + dh * 0.4, width: 14, height: 3.5, fill: PALE, stroke: INK, "stroke-width": 0.8 })); }
    edge();
  } else if (/cupboard/.test(name)) {
    add(box(x0, -h, w, h), sv("rect", { x: x0 - 3, y: -h - 6, width: w + 6, height: 7, fill: DARK, stroke: INK }));
    if (name === "broom cupboard") { add(box(x0 + 5, -h + 6, w - 10, h - 12, DRAWER), ...[0, 1, 2, 3].map((i) => sv("line", { x1: x0 + 12, y1: -h + 14 + i * 5, x2: x0 + w - 12, y2: -h + 14 + i * 5, stroke: INK, "stroke-width": 1.5 })), knob(x0 + w - 12, -h / 2)); }
    else add(box(x0 + 4, -h + 5, w / 2 - 6, h - 10, DRAWER), box(2, -h + 5, w / 2 - 6, h - 10, DRAWER), knob(-5, -h / 2), knob(5, -h / 2));
    edge();
  } else if (name === "shelves") {
    add(box(x0, -h, w, h, DARK));
    for (let i = 0; i < 4; i++) {
      const y = -h + 6 + i * ((h - 10) / 4), sh = (h - 10) / 4;
      add(sv("rect", { x: x0 + 2, y: y + sh - 4, width: w - 4, height: 4, fill: BODY, stroke: INK }));
      let x = x0 + 5;
      for (let k = 0; x < x0 + w - 14; k++) { const bw = 10 + ((k * 7 + i * 5) % 13); add(box(x, y + 6 + ((k + i) % 3) * 3, bw, sh - 12 - ((k + i) % 3) * 3, k % 2 ? LIT : DRAWER, 0.5)); x += bw + 2; }
    }
    add(hatchOn(x0 + w * 0.6, -h, w * 0.4, h, 0.4));
  } else if (name === "strongroom") {
    add(box(x0, -h, w, h, DARK, 3), sv("rect", { x: x0 + 8, y: -h + 8, width: w - 16, height: h - 14, rx: 14, fill: BODY, stroke: INK, "stroke-width": 2.5 }));
    const cy = -h * 0.55, r = Math.min(w, h) * 0.2;
    add(sv("circle", { cx: 0, cy, r, fill: "none", stroke: INK, "stroke-width": 3 }), ...[0, 60, 120].map((a) => sv("line", { x1: -Math.cos((a * Math.PI) / 180) * r, y1: cy - Math.sin((a * Math.PI) / 180) * r, x2: Math.cos((a * Math.PI) / 180) * r, y2: cy + Math.sin((a * Math.PI) / 180) * r, stroke: INK, "stroke-width": 3 })),
      sv("circle", { cx: 0, cy, r: 5, fill: PALE, stroke: INK }), ...[0.18, 0.5, 0.82].flatMap((f) => [knob(x0 + 14, -h + h * f, 3.5), knob(x0 + w - 14, -h + h * f, 3.5)]));
    add(hatchOn(x0 + w * 0.62, -h, w * 0.38, h, 0.5));
  } else if (name === "head's safe") {
    add(box(x0, -h, w, h, DARK, 2), box(x0 + 6, -h + 6, w - 12, h - 22, BODY), sv("rect", { x: x0 - 3, y: -16, width: w + 6, height: 16, fill: DARK, stroke: INK }));
    add(sv("circle", { cx: -w * 0.12, cy: -h * 0.6, r: w * 0.12, fill: LIT, stroke: INK, "stroke-width": 2 }), knob(w * 0.18, -h * 0.66, 4), knob(w * 0.18, -h * 0.5, 4), hatchOn(x0 + w * 0.6, -h, w * 0.4, h, 0.5));
  } else if (name === "time clock") {
    add(box(x0 + w * 0.15, -h, w * 0.7, h, BODY, 3), sv("circle", { cx: 0, cy: -h * 0.72, r: w * 0.27, fill: PAPER, stroke: INK, "stroke-width": 2 }),
      ...Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6, r = w * 0.27; return sv("line", { x1: Math.cos(a) * r * 0.8, y1: -h * 0.72 + Math.sin(a) * r * 0.8, x2: Math.cos(a) * r, y2: -h * 0.72 + Math.sin(a) * r, stroke: INK, "stroke-width": 1.2 }); }),
      sv("line", { x1: 0, y1: -h * 0.72, x2: 0, y2: -h * 0.72 - w * 0.18, stroke: INK, "stroke-width": 2 }), sv("rect", { x: -w * 0.15, y: -h * 0.36, width: w * 0.3, height: h * 0.08, fill: DARK, stroke: INK }));
  } else if (/timetable|roster|card|log|diary/.test(name)) {
    add(box(x0, -h, w, h, PAPER, 1), ...[0.25, 0.45, 0.65, 0.85].map((f) => sv("line", { x1: x0 + 4, y1: -h + h * f, x2: x0 + w - 4, y2: -h + h * f, stroke: INK, "stroke-width": 1 })));
  } else if (name === "pigeonholes") {
    add(box(x0, -h, w, h, DARK));
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) { const cw = (w - 6) / 5, ch = (h - 6) / 4; add(sv("rect", { x: x0 + 3 + c * cw, y: -h + 3 + r * ch, width: cw - 2, height: ch - 2, fill: (r + c) % 3 ? DARK : PAPER, stroke: INK, "stroke-width": 1 })); }
  } else if (name === "window curtains") {
    add(sv("rect", { x: x0, y: -h, width: w, height: 10, fill: PALE, stroke: INK }));
    for (const side of [0, 1]) {
      const sx = x0 + side * w / 2;
      add(sv("path", { d: `M${sx + 2} ${-h + 8} h${w / 2 - 4} v${h - 8} h${-(w / 2 - 4)} Z`, fill: "#1f3a33", stroke: INK, "stroke-width": 2 }),
        ...[0.2, 0.4, 0.6, 0.8].map((f) => sv("line", { x1: sx + (w / 2) * f, y1: -h + 10, x2: sx + (w / 2) * f + (side ? 3 : -3), y2: 0, stroke: INK, "stroke-width": 1.4, opacity: 0.8 })));
    }
    add(hatchOn(x0, -h, w, h, 0.25));
  } else if (name === "leather settee") {
    add(box(x0 + 6, -h, w - 12, h * 0.55, "#1c342e", 6), box(x0, -h * 0.55, w, h * 0.4, "#24403a", 4), box(x0 - 2, -h * 0.75, 12, h * 0.6, "#1c342e", 5), box(x0 + w - 10, -h * 0.75, 12, h * 0.6, "#1c342e", 5),
      ...[0.3, 0.5, 0.7].map((f) => knob(x0 + w * f, -h * 0.75, 2)), hatchOn(x0, -h * 0.15, w, h * 0.15, 0.6));
  } else if (name === "dust sheet") {
    add(sv("path", { d: `M${x0} 0 Q${x0 + 4} ${-h * 0.7} ${x0 + w * 0.3} ${-h} Q${0} ${-h * 1.05} ${x0 + w * 0.75} ${-h * 0.92} Q${x0 + w} ${-h * 0.6} ${x0 + w} 0 Z`, fill: "#7d8f86", stroke: INK, "stroke-width": 2 }),
      ...[0.25, 0.45, 0.65].map((f) => sv("path", { d: `M${x0 + w * f} ${-h * 0.85} q4 ${h * 0.4} -2 ${h * 0.85}`, fill: "none", stroke: INK, "stroke-width": 1.2, opacity: 0.6 })), hatchOn(x0 + w * 0.6, -h, w * 0.4, h, 0.35));
  } else {
    add(box(x0, -h, w, h), box(x0 + 5, -h + 5, w - 10, h * 0.4, DRAWER));
    edge();
  }
  return g;
}

// ---- the figures, drawn: each Company unit with its own silhouette, your tender small and green, the watchman in his cap

const STEEL = "#6a7673", STEEL_D = "#3a4442", STEEL_L = "#b9c4c0", EYE = "#f0d36a";
const rivets = (pts: [number, number][], r = 1.8): SVGElement[] => pts.map(([x, y]) => sv("circle", { cx: x, cy: y, r, fill: INK }));
/** A tread: a rounded belt with its wheels, w wide, standing on y=0. */
function tread(x0: number, w: number, ht = 16, rim = STEEL_L): SVGElement {
  const n = Math.max(3, Math.round(w / 18));
  return sv("g", {}, sv("rect", { x: x0, y: -ht, width: w, height: ht, rx: ht / 2, fill: "#0d1513", stroke: rim, "stroke-width": 1.6 }),
    Array.from({ length: n }, (_, i) => sv("circle", { cx: x0 + ht / 2 + ((w - ht) * i) / (n - 1), cy: -ht / 2, r: ht * 0.28, fill: "none", stroke: rim, "stroke-width": 1.3 })),
    sv("path", { d: Array.from({ length: Math.floor(w / 6) }, (_, i) => `M${x0 + 4 + i * 6} ${-1} v-2`).join(" "), stroke: rim, "stroke-width": 1, opacity: 0.6 }));
}
/** A lamp for an eye: a ring, a lit glass, a small glow. */
const eye = (x: number, y: number, r: number): SVGElement => sv("g", {}, sv("circle", { cx: x, cy: y, r: r * 2.2, fill: EYE, opacity: 0.16 }),
  sv("circle", { cx: x, cy: y, r: r + 1.6, fill: STEEL_D, stroke: INK, "stroke-width": 1.4 }), sv("circle", { cx: x, cy: y, r, fill: EYE, stroke: INK, "stroke-width": 0.8 }));
const shade = (x: number, y: number, w: number, h: number, o = 0.5): SVGElement => sv("rect", { x, y, width: w, height: h, fill: "url(#stg-hatch)", opacity: o });
const plateBox = (x: number, y: number, w: number, h: number, fill = STEEL, rx = 3): SVGElement => sv("rect", { x, y, width: w, height: h, rx, fill, stroke: INK, "stroke-width": 2.2 });

/**
 * A Company unit as it stands until its plate exists, facing right, on (0, 0): the floor polisher a low wide brush deck, the
 * shredder a hopper over its teeth, the commissionaire a tall riveted column with a barrier arm, the mail cart a rack of
 * pigeonholes on treads, the franking machine a squat press with its drum and lever. Each has a lamp for an eye.
 */
export function unitShape(name: string): SVGElement {
  const g = sv("g", { class: "fb unit" });
  const add = (...e: (SVGElement | SVGElement[])[]) => { for (const x of e) Array.isArray(x) ? g.append(...x) : g.append(x); };
  if (name === "floor polisher") {
    // The brush deck: a wide low drum, bristles under it; the motor hump on top; a cable reel behind.
    add(sv("path", { d: Array.from({ length: 40 }, (_, i) => `M${-78 + i * 4} 0 l1 -6`).join(" "), stroke: STEEL_L, "stroke-width": 1.2 }),
      plateBox(-82, -26, 164, 20, STEEL_D, 9), sv("rect", { x: -78, y: -36, width: 156, height: 12, rx: 4, fill: STEEL, stroke: INK, "stroke-width": 2 }),
      rivets([-66, -48, -30, -12, 6, 24, 42, 60].map((x) => [x, -30] as [number, number])),
      sv("path", { d: "M-44 -36 Q-40 -64 0 -66 Q40 -64 46 -36 Z", fill: STEEL, stroke: INK, "stroke-width": 2.2 }),
      sv("path", { d: "M-30 -44 h20 M-30 -50 h20 M-30 -56 h18", stroke: INK, "stroke-width": 1.8 }), shade(8, -64, 38, 28, 0.55),
      sv("line", { x1: -60, y1: -36, x2: -70, y2: -60, stroke: INK, "stroke-width": 3 }), sv("circle", { cx: -71, cy: -60, r: 8, fill: STEEL_D, stroke: INK, "stroke-width": 2 }),
      sv("circle", { cx: -71, cy: -60, r: 3, fill: STEEL_L }), eye(62, -44, 5));
  } else if (name === "shredder") {
    // A hopper over a riveted body; the teeth in a slot; shreds at the chute.
    add(tread(-46, 92, 18), plateBox(-38, -74, 76, 56), rivets([[-32, -68], [32, -68], [-32, -24], [32, -24]]),
      sv("path", { d: "M-36 -74 L-50 -110 H50 L36 -74 Z", fill: STEEL_D, stroke: INK, "stroke-width": 2.2 }), shade(-48, -110, 96, 36, 0.4),
      sv("rect", { x: -18, y: -118, width: 14, height: 14, fill: PAPER, stroke: INK, transform: "rotate(-12 -11 -111)" }), sv("rect", { x: 6, y: -116, width: 12, height: 13, fill: PAPER, stroke: INK, transform: "rotate(9 12 -110)" }),
      sv("rect", { x: -30, y: -52, width: 60, height: 10, fill: INK }), sv("path", { d: "M-28 -47 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4", stroke: STEEL_L, "stroke-width": 1.3, fill: "none" }),
      sv("path", { d: "M38 -36 L52 -20 H38 Z", fill: STEEL_D, stroke: INK, "stroke-width": 1.6 }), sv("path", { d: "M44 -16 l3 10 M49 -17 l-1 9 M53 -18 l4 8", stroke: PAPER, "stroke-width": 1.6 }),
      shade(14, -74, 24, 56, 0.45), eye(24, -62, 4.5));
  } else if (name === "commissionaire") {
    // A tall riveted column on a tread, a domed cap with a peak, one great lamp, a striped barrier arm.
    add(tread(-36, 72, 16), plateBox(-24, -152, 48, 136, STEEL, 8), shade(6, -150, 18, 132, 0.5),
      ...[-128, -96, -64, -36].map((y) => sv("rect", { x: -26, y, width: 52, height: 6, fill: STEEL_D, stroke: INK, "stroke-width": 1.4 })),
      rivets([-128, -96, -64, -36].flatMap((y) => [[-18, y + 3], [0, y + 3], [18, y + 3]] as [number, number][]), 1.5),
      sv("path", { d: "M-25 -152 Q-25 -176 0 -177 Q25 -176 25 -152 Z", fill: STEEL_D, stroke: INK, "stroke-width": 2.2 }),
      sv("path", { d: "M18 -154 L40 -150 L24 -147 Z", fill: INK }), eye(8, -136, 7),
      sv("path", { d: "M-12 -112 h24 M-12 -108 h24 M-12 -104 h24", stroke: INK, "stroke-width": 1.6 }),
      sv("circle", { cx: 26, cy: -84, r: 5, fill: STEEL_D, stroke: INK, "stroke-width": 1.6 }),
      sv("rect", { x: 26, y: -88, width: 52, height: 8, fill: PAPER, stroke: INK, "stroke-width": 1.6 }),
      ...[34, 50, 66].map((x) => sv("rect", { x, y: -88, width: 7, height: 8, fill: INK })));
  } else if (name === "mail cart") {
    // A rack of pigeonholes on treads, letters standing out of it, a lamp on a stalk at the front.
    add(tread(-62, 120, 16), plateBox(-60, -78, 104, 62, STEEL),
      ...[0, 1, 2].flatMap((c) => [0, 1].map((r) => sv("rect", { x: -54 + c * 32, y: -72 + r * 27, width: 28, height: 23, fill: "#0d1513", stroke: INK, "stroke-width": 1.4 }))),
      ...[[-50, -66], [-18, -40], [14, -66], [-46, -40]].map(([x, y]) => sv("rect", { x, y, width: 18, height: 12, fill: PAPER, stroke: INK, "stroke-width": 0.8 })),
      sv("rect", { x: -40, y: -88, width: 16, height: 11, fill: PAPER, stroke: INK, transform: "rotate(-8 -32 -82)" }), sv("rect", { x: 0, y: -86, width: 14, height: 9, fill: PAPER, stroke: INK, transform: "rotate(10 7 -82)" }),
      shade(20, -78, 24, 62, 0.45), sv("line", { x1: 48, y1: -40, x2: 58, y2: -70, stroke: INK, "stroke-width": 3 }), eye(58, -74, 5));
  } else if (name === "franking machine") {
    // A squat press: its drum on top, the lever, the slot where the post goes through.
    add(tread(-50, 98, 16), plateBox(-46, -60, 88, 44, STEEL), rivets([[-40, -54], [36, -54], [-40, -22], [36, -22]]),
      sv("circle", { cx: -8, cy: -66, r: 20, fill: STEEL_D, stroke: INK, "stroke-width": 2.2 }), sv("circle", { cx: -8, cy: -66, r: 7, fill: STEEL_L, stroke: INK, "stroke-width": 1.4 }),
      ...[0, 45, 90, 135].map((a) => sv("line", { x1: -8 + Math.cos((a * Math.PI) / 180) * 9, y1: -66 + Math.sin((a * Math.PI) / 180) * 9, x2: -8 + Math.cos((a * Math.PI) / 180) * 19, y2: -66 + Math.sin((a * Math.PI) / 180) * 19, stroke: INK, "stroke-width": 1.4 })),
      sv("line", { x1: 18, y1: -60, x2: 40, y2: -92, stroke: INK, "stroke-width": 4 }), sv("circle", { cx: 41, cy: -94, r: 6, fill: STEEL_L, stroke: INK, "stroke-width": 1.6 }),
      sv("rect", { x: -40, y: -38, width: 56, height: 6, fill: INK }), shade(12, -60, 30, 44, 0.45), eye(32, -44, 4.5));
  } else {
    add(tread(-44, 88, 16), plateBox(-38, -80, 76, 64), rivets([[-32, -74], [32, -74], [-32, -22], [32, -22]]), shade(10, -80, 28, 64, 0.45), eye(22, -60, 5));
  }
  return g;
}
/** Your tender (or a neighbour's): the small green machine of tenderPic, at the stage's size, standing on (0, 0). */
export function tenderShape(pattern: string, ht: number): SVGElement {
  const pic = tenderPic(pattern, 42), w = (ht * 42) / 32;
  pic.setAttribute("x", String(-w / 2)); pic.setAttribute("y", String(-ht)); pic.setAttribute("width", String(w)); pic.setAttribute("height", String(ht));
  pic.removeAttribute("class");
  return sv("g", { class: "fb tender" }, pic);
}
/** The watchman: a greatcoat, a peaked cap, his torch arm raised and the torch lit. Not your figure: nothing of his is amber. */
export function watchmanShape(h: number): SVGElement {
  const k = h / 166, coat = "#2f3a38", rim = "#c9d4cf";
  return sv("g", { class: "fb wm" },
    sv("path", { d: `M${-22 * k} 0 L${-14 * k} ${-72 * k} L${-20 * k} ${-118 * k} Q0 ${-130 * k} ${18 * k} ${-118 * k} L${14 * k} ${-72 * k} L${24 * k} 0 Z`, fill: coat, stroke: INK, "stroke-width": 2 }),
    sv("path", { d: `M${-18 * k} ${-116 * k} L${-16 * k} ${-6 * k}`, stroke: rim, "stroke-width": 1.4, opacity: 0.8 }),
    sv("path", { d: `M${-4 * k} ${-110 * k} v${100 * k}`, stroke: INK, "stroke-width": 1.2, "stroke-dasharray": `${2 * k} ${8 * k}` }),
    sv("circle", { cx: 0, cy: -134 * k, r: 12 * k, fill: coat, stroke: INK, "stroke-width": 2 }),
    sv("path", { d: `M${-14 * k} ${-140 * k} L${-12 * k} ${-154 * k} H${14 * k} L${16 * k} ${-140 * k} Z`, fill: "#1a2220", stroke: INK, "stroke-width": 1.6 }),
    sv("path", { d: `M${10 * k} ${-141 * k} L${28 * k} ${-138 * k} L${12 * k} ${-136 * k} Z`, fill: INK }),
    sv("rect", { x: -13 * k, y: -147 * k, width: 26 * k, height: 3 * k, fill: rim, opacity: 0.8 }),
    sv("path", { d: `M${12 * k} ${-110 * k} L${34 * k} ${-118 * k} L${46 * k} ${-124 * k}`, fill: "none", stroke: coat, "stroke-width": 9 * k, "stroke-linecap": "round" }),
    sv("path", { d: `M${12 * k} ${-110 * k} L${34 * k} ${-118 * k} L${46 * k} ${-124 * k}`, fill: "none", stroke: INK, "stroke-width": 1.2 }),
    sv("rect", { x: 44 * k, y: -132 * k, width: 16 * k, height: 11 * k, rx: 2, fill: "#1a2220", stroke: INK, "stroke-width": 1.4 }),
    sv("circle", { cx: 61 * k, cy: -126.5 * k, r: 5 * k, fill: "#fbe3a6", stroke: INK, "stroke-width": 1 }),
    sv("path", { d: `M${-12 * k} ${-8 * k} h${12 * k} M${6 * k} ${-6 * k} h${14 * k}`, stroke: INK, "stroke-width": 4 * k }));
}
