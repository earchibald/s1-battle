/**
 * Trade on the working floors: postings, rates, docks and bins, wants, favours, gifts. Rules in rules.ts, the screen in
 * view.ts. Not a tab (keeper three, R5): its screen is the whole board, which the shell opens as a sheet over the docket
 * or the yard at `#trade/...`. The order stays: it settles postings after the yard at every whistle.
 */
import { EV } from "../../core/keys";
import type { System } from "../../core/types";
import { answerCrates, badge, docket, onAudit, onStocktake, onWhistle, postSchedule, slice } from "./rules";
import { mountTrade } from "./view";

export const trade: System = {
  id: "trade",
  title: "Trade",
  nav: false,
  order: 20,
  blurb: "The whole board: every offer by asker, the works plan, wants, favours and gifts, your store, the gate and the rates.",
  init(ctx) {
    slice(ctx);
    ctx.on(EV.monday, (_p, c) => postSchedule(c));
    ctx.on(EV.audit, (_p, c) => onAudit(c));
    // Form A-9 from the Offices: {who, kind: "stocktake", target: lineId, crewId}.
    ctx.on(EV.memo, (p, c) => { if (p?.kind === "stocktake") onStocktake(c, p); });
    // A crates slip answered with a press (goals keeps the slips; the crates are trade's to move).
    ctx.on(EV.answer, (p, c) => { if (p?.kind === "crates") answerCrates(c, p); });
  },
  mount(el, ctx, sub) { mountTrade(el, ctx, sub); },
  onWhistle(ctx) { onWhistle(ctx); },
  docket(ctx) { return docket(ctx); },
  badge(ctx) { return badge(ctx); },
};
