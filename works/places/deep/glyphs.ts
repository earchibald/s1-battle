/**
 * The Deep: SVG helpers and the chamber glyphs shared by the full plan (view.ts) and the automap beside the
 * first-person view (crawl/). DOM only when called.
 */
export type Kid = SVGElement | string | number | null | false | undefined;
export const NS = "http://www.w3.org/2000/svg";
export function s(tagName: string, attrs: Record<string, string | number | undefined | false | (() => void) | ((e: Event) => void)> = {}, ...kids: Kid[]): SVGElement {
  const el = document.createElementNS(NS, tagName);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, ""), v as EventListener);
    else el.setAttribute(k, String(v));
  }
  for (const k of kids) if (k !== null && k !== false && k !== undefined) el.append(k instanceof Node ? k : String(k));
  return el;
}

/** A chamber's glyph, centred on (cx, cy), about 22 units across. */
export function icon(kind: string, cx: number, cy: number, o: { letter?: string; on?: boolean; scale?: number } = {}): SVGElement {
  const g = s("g", { transform: `translate(${cx},${cy})${o.scale ? ` scale(${o.scale})` : ""}` });
  const p = (dd: string, cls = "ico") => g.append(s("path", { class: cls, d: dd }));
  const t = (txt: string, dy = 4) => g.append(s("text", { class: "ico-t", x: 0, y: dy, "text-anchor": "middle" }, txt));
  switch (kind) {
    case "foot": p("M-7,-7 h14 v14 h-14 z M-2.5,-7 v14 M2.5,-7 v14 M0,-7 v-5"); break;
    case "inset": p("M-8,8 h16 M-1,8 L5,-5"); g.append(s("circle", { class: o.on ? "ico-fill" : "ico", cx: 5.5, cy: -7, r: 3 })); break;
    case "shaft": p("M-7,-7 L0,0 L7,-7 M-7,1 L0,8 L7,1"); break;
    case "gate": p("M-8,9 v-11 a8,8 0 0 1 16,0 v11 M-3,9 v-17 M3,9 v-17 M-8,2 h16"); break;
    case "face": p("M0,-11 L11,0 L0,11 L-11,0 z"); t(o.letter ?? "?"); break;
    case "boss": p("M0,-11 L11,0 L0,11 L-11,0 z M0,-15 L15,0 L0,15 L-15,0 z"); t(o.letter ?? "?"); break;
    case "cache": p("M-8,-7 h16 v14 h-16 z M-8,-7 L8,7 M8,-7 L-8,7"); break;
    case "refuge": p("M-9,9 v-9 a9,9 0 0 1 18,0 v9 z"); t(o.letter ?? "", 6); break;
    case "hatch": p("M-9,-7 h18 v14 h-18 z M-9,-2 h18 M-9,3 h18"); break;
    case "store": p("M-9,8 h18 M-7,8 v-6 h14 v6 M-3,2 v-6 h6 v6"); break;
    case "office": p("M0,0 h9 M5,0 v4 M8.5,0 v3"); g.append(s("circle", { class: "ico", cx: -4, cy: 0, r: 4 })); break;
    case "main": p("M-9,0 h18 M0,-9 v18"); g.append(s("circle", { class: "ico", cx: 0, cy: 0, r: 9 }), s("circle", { class: "ico-fill", cx: 0, cy: 0, r: 2.5 })); break;
    case "unknown": t("?", 5); break;
    default: g.append(s("circle", { class: "ico-fill", cx: 0, cy: 0, r: 3 }));
  }
  return g;
}
