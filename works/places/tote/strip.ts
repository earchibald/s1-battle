/**
 * The slip, shut: one line along the bottom of every screen but the Tote's own. On the yard and the docket it leads
 * with the resident's next fight and its price; elsewhere it is a count of open bets. Opened, it shows the four rows
 * a bet moves down. The shell has no slot for it, so the Tote keeps its own fixed bar and brings it up to date each
 * time the shell draws (see `badge` in index.ts). Nothing here runs headless: every entry point checks for a document.
 */
import type { Ctx } from "../../core/types";
import { h } from "../../ui/kit";
import { ID, mySlips, rowOf, slice, stripLine, when, wouldReturn, type Row } from "./model";
import { fracText, legName, type Slip, type ToteState } from "./rules";

let opened = false;
let queued = false;

const CSS = `
#tote-strip { position: fixed; left: 0; right: 0; bottom: 0; z-index: 60; background: var(--term, #0a1612); border-top: 2px solid var(--lamp, #f0b93a); font: 12.5px/1.3 var(--mono, monospace); color: var(--ink, #e4ede4); }
#tote-strip .ts-line { display: flex; gap: 12px; align-items: center; padding: 7px 14px; cursor: pointer; max-width: 1480px; margin: 0 auto; white-space: nowrap; overflow: hidden; }
#tote-strip .ts-tag { color: var(--lamp, #f0b93a); font-weight: 700; letter-spacing: 0.1em; flex: none; }
#tote-strip .ts-text { overflow: hidden; text-overflow: ellipsis; min-width: 0; white-space: pre; }
#tote-strip .ts-rows { max-width: 1480px; margin: 0 auto; padding: 4px 14px 10px; border-bottom: 1px solid var(--line, #3b5b4e); max-height: 46vh; overflow: auto; }
#tote-strip .ts-row { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 4px 10px; padding: 5px 0; border-top: 1px dotted var(--line, #3b5b4e); }
#tote-strip .ts-row b { color: var(--lamp, #f0b93a); font-weight: 700; letter-spacing: 0.1em; }
#tote-strip .ts-slip { white-space: normal; }
#tote-strip .ts-slip + .ts-slip { margin-top: 3px; }
#tote-strip .ts-dim { color: var(--dim, #9fb4a7); }
#tote-strip .ts-go { background: none; border: 1px solid var(--line, #3b5b4e); color: var(--ink, #e4ede4); font: inherit; padding: 3px 8px; cursor: pointer; margin-top: 6px; }
#tote-strip .ts-go:hover { border-color: var(--lamp, #f0b93a); color: var(--lamp, #f0b93a); }
body.tote-strip-on { padding-bottom: 34px; }
body.tote-strip-on #toasts { bottom: 52px; }
`;

/** A slip in a few words, for the opened strip. */
export function slipWords(t: ToteState, s: Slip, row: Row): string {
  const legs = s.legs.map((l) => `${when(l.at)} ${legName(l)} ${l.price ? fracText(l.price) : "pool"}`).join(" + ");
  if (row === "open" || row === "closed") return `${legs} | ${s.stake} on, ${s.legs[0]!.price === null ? "about " : ""}${wouldReturn(t, s)} back if it comes in`;
  const res = s.status === "won" ? `paid ${s.paid}, ${s.paid - s.stake >= 0 ? "+" : ""}${s.paid - s.stake}` : s.status === "void" ? `void, ${s.paid} back` : `lost ${s.stake}`;
  return `${legs} | ${res}${row === "fought" && s.why ? `. ${s.why}` : ""}`;
}

function draw(ctx: Ctx): void {
  if (typeof document === "undefined") return;
  if (!document.getElementById("tote-strip-css")) document.head.append(h("style", { id: "tote-strip-css" }, CSS));
  let host = document.getElementById("tote-strip");
  const placeId = (location.hash.replace(/^#/, "").split("/")[0] || "goals");
  const line = stripLine(ctx, placeId);
  if (!line) { host?.remove(); document.body.classList.remove("tote-strip-on"); opened = false; return; }
  if (!host) { host = h("div", { id: "tote-strip", role: "complementary", "aria-label": "Your bets at the Tote" }); document.body.append(host); }
  document.body.classList.add("tote-strip-on");
  const t = slice(ctx);
  const rows: HTMLElement[] = [];
  if (opened) {
    const mine = mySlips(ctx);
    const by = (row: Row) => mine.filter((s) => rowOf(ctx, s) === row);
    const names: [Row, string][] = [["open", "OPEN"], ["closed", "CLOSED"], ["fought", "FOUGHT"], ["paid", "PAID"]];
    for (const [row, label] of names) {
      const list = row === "paid" ? by(row).slice(-3).reverse() : by(row);
      rows.push(h("div.ts-row", h("b", label), h("div", list.length ? list.map((s) => h("div.ts-slip", slipWords(t, s, row))) : h("span.ts-dim", "none"))));
    }
    rows.push(h("div", h("button.ts-go", { type: "button", onclick: (e: MouseEvent) => { e.stopPropagation(); opened = false; ctx.go(ID, "slips"); } }, "[ To the Grandstand ]")));
  }
  host.replaceChildren(
    opened ? h("div.ts-rows", rows) : "",
    h("div.ts-line", { title: opened ? "Shut your bets" : "Open your bets", onclick: () => { opened = !opened; draw(ctx); } },
      h("span.ts-tag", opened ? "BETS ▼" : "BETS ▲"), h("span.ts-text", line.text)));
}

/** Bring the strip up to date after the shell has finished drawing. Does nothing headless. */
export function scheduleStrip(ctx: Ctx): void {
  if (ctx.headless || typeof document === "undefined" || queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; try { draw(ctx); } catch (e) { console.error("tote strip failed", e); } });
}
