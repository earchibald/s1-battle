/**
 * The Tote: the totalisator in the Grandstand. Prices every fixture on the calendar (an early fixed price and a pool),
 * takes the player's and the residents' slips, settles on results at the whistle, and posts the town ground's own
 * exhibition card so there is always something on. Rules in rules.ts, the world glue in model.ts, the screen in view.ts.
 */
import { EV } from "../../core/keys";
import type { System } from "../../core/types";
import { ID, badge, docket, onAudit, onWhistle, openMarkets, postCard, rollWeek, slice } from "./model";
import { mountTote } from "./view";

export const tote: System = {
  id: ID,
  title: "The Tote",
  nav: true,
  order: 60,
  blurb: "Back a machine on the docket: an early fixed price or the pool. Credits only.",
  init(ctx) {
    const t = slice(ctx);
    if (t.week.n !== ctx.week()) t.week.n = ctx.week();
    ctx.on(EV.audit, (_p, c) => onAudit(c));
    ctx.on(EV.monday, (_p, c) => rollWeek(c));
    // A hearing the yard posts as a claim is filed is priced at once, and so is anything posted after the Tote's turn at the whistle.
    ctx.on("lines.filed", (_p, c) => openMarkets(c));
    ctx.on(EV.whistle, (_p, c) => openMarkets(c));
    postCard(ctx);
    openMarkets(ctx);
  },
  mount(el, ctx, sub) { mountTote(el, ctx, sub); },
  onWhistle,
  docket,
  badge,
};
