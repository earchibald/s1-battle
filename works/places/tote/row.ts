/**
 * The Tote on a hearing's row in the yard (keeper three, R5: the Tote is no longer a tab). One cell: each side's early
 * price as a button that strikes a single at the stake chosen above the table, or the pool once the early price has
 * shut; the pool so far; the form card of both machines; and the Grandstand for the whole card. A bet is one press and
 * a stake, as the book has it. DOM only; the rules are the Tote's own (placeSlip, barredWhy).
 */
import type { Ctx, Fixture } from "../../core/types";
import { button, h, modal, toast } from "../../ui/kit";
import { ID, barredWhy, now, placeSlip, quoteSlip, slice, when } from "./model";
import { RULES, earlyOpen, fracText, isSealed, mostAt, offer, poolOpen, type Side } from "./rules";
import { ensureCss, formCard } from "./view";

/** The stake a press on a price strikes, chosen once above the yard's table. */
let stake = 25;
const STAKES = [10, 25, 50, 100];

const CSS = `
.tr-tote{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;font:12px var(--mono)}
.tr-tote .btn{padding:2px 7px;font-size:11.5px}
.tr-tote .tr-tote-dim{color:var(--dim)}
.tr-tote-stake{display:inline-flex;gap:4px;align-items:center;font:12px var(--mono);color:var(--dim)}
.tr-tote-stake{flex-wrap:wrap}
.tr-tote-stake .btn{padding:2px 7px;font-size:11.5px;white-space:nowrap}
.tr-tote{min-width:14em}
.tr-tote-stake .btn.on{border-color:var(--amber);color:var(--amber)}
`;
function css(): void {
  ensureCss();
  if (document.getElementById("tote-row-css")) return;
  document.head.append(h("style", { id: "tote-row-css" }, CSS));
}

/** "Stake on a press: 10 25 50 100 cr", with the Grandstand beside it. */
export function stakePicker(ctx: Ctx): HTMLElement {
  css();
  return h("span.tr-tote-stake", "The Tote, a press on a price strikes",
    STAKES.map((n) => { const b = button(`${n}`, () => { stake = n; ctx.redraw(); }); if (n === stake) b.classList.add("on"); return b; }),
    "cr.", button("The Grandstand", () => ctx.go(ID)));
}

/** The Tote's cell for one fixture on the yard: prices, pool, form, or why it takes no money. Null when it is not priced. */
export function toteCell(ctx: Ctx, f: Fixture): HTMLElement | null {
  css();
  const t = slice(ctx), m = t.markets[f.id], n = now(ctx);
  if (!m) return null;
  const pool = m.pool.a + m.pool.b;
  const form = button("Form", () => modal(`Form: ${f.a.name} and ${f.b.name}`, h("div.tote-card", formCard(ctx, t, f.a), formCard(ctx, t, f.b)), { wide: true }), { title: "Each machine's last five fights in public" });
  const grand = button("More", () => ctx.go(ID, `fixture:${f.id}`), { title: "This fight on the Grandstand's board" });
  if (isSealed(f, n) || !poolOpen(f, n)) return h("div.tr-tote", h("span.tr-tote-dim", `Sealed: the Tote takes no more money.${pool ? ` Pool ${pool} cr.` : ""}`), form);
  const early = earlyOpen(f, n);
  const side = (s: Side) => {
    const fighter = s === "a" ? f.a : f.b;
    const fr = early ? offer(m, s) : null;
    const why = barredWhy(ctx, f, s);
    const take = fr ? Math.min(stake, RULES.fightLimit, mostAt([fr])) : Math.min(stake, RULES.fightLimit);
    const label = `${fighter.name} ${fr ? fracText(fr) : "pool"}`;
    return button(label, () => {
      const req = { who: "you", legs: [{ fid: f.id, side: s, pool: !fr }], stake: take };
      const q = quoteSlip(ctx, req);
      if (!q.ok) { toast(q.why ?? "The Tote did not take it.", "bad"); return; }
      const r = placeSlip(ctx, req);
      toast(r.ok ? `Struck: ${take} cr on ${fighter.name}, ${f.title}, ${when(f.shift)}, at ${fr ? fracText(fr) : "the pool"}.` : r.why ?? "The Tote did not take it.", r.ok ? "good" : "bad");
      ctx.redraw();
    }, { disabled: !!why, title: why ?? `${take} cr ${fr ? `at ${fracText(fr)}` : "into the pool"}` });
  };
  return h("div.tr-tote", side("a"), side("b"), h("span.tr-tote-dim", pool ? `pool ${pool} cr` : "pool empty"), form, grand);
}
