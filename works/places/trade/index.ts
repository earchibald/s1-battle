/** Trade on the working floors: runs, rates, docks and bins, wants, favours. Rules in rules.ts, the screen in view.ts. */
import { EV } from "../../core/keys";
import type { System } from "../../core/types";
import { badge, docket, onAudit, onStocktake, onWhistle, postSchedule, slice } from "./rules";
import { mountTrade } from "./view";

export const trade: System = {
  id: "trade",
  title: "Trade",
  nav: true,
  order: 20,
  blurb: "Runs on the working floors: docks, bins, rates and wants.",
  init(ctx) {
    slice(ctx);
    ctx.on(EV.monday, (_p, c) => postSchedule(c));
    ctx.on(EV.audit, (_p, c) => onAudit(c));
    // Form A-9 from the Offices: {who, kind: "stocktake", target: lineId, crewId}.
    ctx.on(EV.memo, (p, c) => { if (p?.kind === "stocktake") onStocktake(c, p); });
  },
  mount(el, ctx, sub) { mountTrade(el, ctx, sub); },
  onWhistle(ctx) { onWhistle(ctx); },
  docket(ctx) { return docket(ctx); },
  badge(ctx) { return badge(ctx); },
};
