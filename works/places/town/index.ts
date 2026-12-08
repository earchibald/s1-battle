/** The town: the wall, its schemes, the goods train, the meeting hall and its chairs, the chest, and your house. */
import { EV } from "../../core/keys";
import type { System } from "../../core/types";
import { audit, badge, docket, onBet, onHearing, onRunSold, setup, town as slice, wants, whistle } from "./rules";
import { mountTown } from "./view";

export const town: System = {
  id: "town",
  title: "The town",
  nav: true,
  order: 30,
  blurb: "The wall, the train, the chairs and your house.",
  init(ctx) {
    slice(ctx);
    setup(ctx);
    ctx.on(EV.audit, (_p, c) => audit(c));
    ctx.on(EV.hearing, (p, c) => onHearing(c, p));
    ctx.on(EV.runSold, (p, c) => onRunSold(c, p));
    ctx.on(EV.bet, (p, c) => onBet(c, p));
  },
  mount(el, ctx, sub) { return mountTown(el, ctx, sub); },
  onWhistle(ctx) { whistle(ctx); },
  docket(ctx) { return docket(ctx); },
  badge(ctx) { return badge(ctx); },
  wants(ctx, who) { return wants(ctx, who); },
};
