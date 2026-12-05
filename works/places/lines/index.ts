/** The yard: your machine, the lines and the weekly hearings. Rules in rules.ts (DOM-free), the screen in view.ts. */
import type { System } from "../../core/types";
import { EV } from "../../core/keys";
import { badge, docket, onAudit, slice, whistle } from "./rules";
import { mountLines } from "./view";
import { syncFitted } from "./bench";

export const lines: System = {
  id: "lines",
  title: "The yard",
  nav: true,
  order: 10,
  blurb: "Your bot, your lines and the week's hearings.",
  init(ctx) {
    slice(ctx);
    syncFitted(ctx);
    ctx.on(EV.audit, (_p, c) => onAudit(c));
  },
  mount(el, ctx, sub) { syncFitted(ctx); return mountLines(el, ctx, sub); },
  onWhistle(ctx) { syncFitted(ctx); whistle(ctx); },
  docket(ctx) { return docket(ctx); },
  badge(ctx) { return badge(ctx); },
};
