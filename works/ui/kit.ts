/**
 * Tiny UI kit shared by every place. OWNED BY THE COORDINATOR (the API) and the shell agent (the look, in works.css).
 * No framework: places build DOM with h() and redraw by calling ctx.redraw().
 */
type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown> & { class?: string; onclick?: (e: MouseEvent) => void };

/** h("div.panel", {onclick}, child, ...) : tag with optional .classes */
export function h(spec: string, attrs?: Attrs | Child, ...children: Child[]): HTMLElement {
  const [tag, ...classes] = spec.split(".");
  const el = document.createElement(tag || "div");
  if (classes.length) el.className = classes.join(" ");
  let kids = children;
  if (attrs && typeof attrs === "object" && !(attrs instanceof Node) && !Array.isArray(attrs)) {
    for (const [k, v] of Object.entries(attrs as Attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = `${el.className} ${String(v)}`.trim();
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k in el && k !== "list") (el as any)[k] = v;
      else el.setAttribute(k, String(v));
    }
  } else if (attrs !== undefined) kids = [attrs as Child, ...children];
  append(el, kids);
  return el;
}
function append(el: HTMLElement, kids: Child[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : String(k));
  }
}
export function clear(el: HTMLElement): HTMLElement { el.replaceChildren(); return el; }

/** A titled panel. */
export function panel(title: string, ...children: Child[]): HTMLElement {
  return h("section.panel", h("h3.panel-title", title), h("div.panel-body", ...children));
}
/** A button in the game's bracketed style: [ Label ]. `tone`: "go" for the main action, "warn" for costly ones. */
export function button(label: string, onclick: () => void, opts: { disabled?: boolean; tone?: "go" | "warn" | "plain"; title?: string } = {}): HTMLButtonElement {
  const b = h("button.btn", { type: "button", title: opts.title, onclick: () => onclick() }, `[ ${label} ]`) as HTMLButtonElement;
  if (opts.tone && opts.tone !== "plain") b.classList.add(`btn-${opts.tone}`);
  b.disabled = !!opts.disabled;
  return b;
}
export function row(...children: Child[]): HTMLElement { return h("div.row", ...children); }
export function col(...children: Child[]): HTMLElement { return h("div.col", ...children); }
/** A two-up or three-up grid of panels. */
export function grid(...children: Child[]): HTMLElement { return h("div.grid", ...children); }
/** A table from headers and rows of cells (strings or nodes). */
export function table(headers: string[], rows: Child[][], opts: { class?: string } = {}): HTMLElement {
  return h(`table.tbl${opts.class ? "." + opts.class : ""}`,
    h("thead", h("tr", headers.map((x) => h("th", x)))),
    h("tbody", rows.map((r) => h("tr", r.map((c) => h("td", c))))));
}
/** A monospaced "form" block in the Company's paperwork style. Lines are plain text. */
export function screen(lines: string[] | string, opts: { title?: string } = {}): HTMLElement {
  const text = Array.isArray(lines) ? lines.join("\n") : lines;
  return h("div.screen", opts.title ? h("div.screen-title", opts.title) : null, h("pre", text));
}
/** A small coloured tag: tone "good" | "bad" | "note" | "dim". */
export function tag(text: string, tone: "good" | "bad" | "note" | "dim" = "note"): HTMLElement { return h(`span.tag.tag-${tone}`, text); }
/** key: value pairs laid out as a compact list. */
export function facts(pairs: [string, Child][]): HTMLElement {
  return h("dl.facts", pairs.map(([k, v]) => [h("dt", k), h("dd", v)]));
}
export function bar(value: number, max: number, label?: string): HTMLElement {
  const pct = Math.max(0, Math.min(100, max > 0 ? (100 * value) / max : 0));
  return h("div.bar", { title: label ?? `${value}/${max}` }, h("div.bar-fill", { style: { width: `${pct}%` } }), h("span.bar-label", label ?? `${value}/${max}`));
}
/**
 * One closed row (keeper three, ruling R6): what a newcomer cannot act on yet, folded behind its title. Opens on a press.
 * `open` to start it open. The summary reads as a row of the page, not as a button.
 */
export function fold(title: string, children: Child | Child[], opts: { open?: boolean; class?: string } = {}): HTMLElement {
  const d = h(`details.fold${opts.class ? "." + opts.class : ""}`, h("summary.fold-head", title), h("div.fold-body", children as Child));
  if (opts.open) (d as HTMLDetailsElement).open = true;
  return d;
}
export function para(...children: Child[]): HTMLElement { return h("p", ...children); }
export function note(...children: Child[]): HTMLElement { return h("p.note", ...children); }

/** A transient message at the bottom of the page. */
export function toast(text: string, tone: "good" | "bad" | "note" = "note"): void {
  if (typeof document === "undefined") return;
  let host = document.getElementById("toasts");
  if (!host) { host = h("div", { id: "toasts" }); document.body.append(host); }
  const t = h(`div.toast.toast-${tone}`, text);
  host.append(t);
  setTimeout(() => t.remove(), 4200);
}
/** A modal sheet over the page. Returns a close function. */
export function modal(title: string, body: Child, opts: { onclose?: () => void; wide?: boolean } = {}): () => void {
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const close = () => { document.removeEventListener("keydown", onKey); wrap.remove(); opts.onclose?.(); };
  document.addEventListener("keydown", onKey);
  const wrap = h("div.modal-wrap", { onclick: (e: MouseEvent) => { if (e.target === wrap) close(); } },
    h(`div.modal${opts.wide ? ".modal-wide" : ""}`, h("div.modal-head", h("h3", title), button("Close", close)), h("div.modal-body", body)));
  document.body.append(wrap);
  return close;
}
export const fmt = {
  credits: (n: number) => `${Math.round(n).toLocaleString("en-GB")} cr`,
  pct: (x: number) => `${Math.round(x * 100)}%`,
  /** Fractional odds from a probability, as the Tote posts them: 0.25 -> "3/1". */
  odds(p: number): string {
    const q = Math.max(0.02, Math.min(0.98, p));
    const o = (1 - q) / q;
    const table: [number, string][] = [[0.1, "1/10"], [0.2, "1/5"], [0.25, "1/4"], [0.33, "1/3"], [0.5, "1/2"], [0.67, "4/6"], [0.8, "4/5"], [1, "Evens"], [1.25, "5/4"], [1.5, "6/4"], [2, "2/1"], [2.5, "5/2"], [3, "3/1"], [4, "4/1"], [5, "5/1"], [6, "6/1"], [8, "8/1"], [10, "10/1"], [16, "16/1"], [25, "25/1"], [50, "50/1"]];
    let best = table[0]!;
    for (const t of table) if (Math.abs(t[0] - o) < Math.abs(best[0] - o)) best = t;
    return best[1];
  },
};
