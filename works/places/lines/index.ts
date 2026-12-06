/** The yard: your machine, the lines and the weekly hearings. Rules in rules.ts (DOM-free), the screen in view.ts. */
import type { System } from "../../core/types";
import { EV } from "../../core/keys";
import { badge, docket, lineWants, onAnswer, onAnswered, onAudit, onCardCut, retime, slice, whistle } from "./rules";
import { mountLines } from "./view";
import { syncFitted } from "./bench";

export const lines: System = {
  id: "lines",
  title: "The yard",
  nav: true,
  order: 10,
  blurb: "Your machine, your lines and the week's hearings.",
  init(ctx) {
    slice(ctx);
    syncFitted(ctx);
    ctx.on(EV.audit, (_p, c) => onAudit(c));
    // Form T-4 from the Offices: a line's next open hearing slips a shift.
    ctx.on(EV.memo, (p, c) => { retime(c, p); });
    // An ask to stand (neighbours.md): the mate's press puts their machine in; however it ended, the yard notes it.
    ctx.on(EV.answer, (p, c) => { onAnswer(c, p); onCardCut(c, p); });
    ctx.on(EV.answered, (p, c) => onAnswered(c, p));
  },
  mount(el, ctx, sub) { syncFitted(ctx); return mountLines(el, ctx, sub); },
  onWhistle(ctx) { syncFitted(ctx); whistle(ctx); },
  docket(ctx) { return docket(ctx); },
  badge(ctx) { return badge(ctx); },
  wants(ctx, who) { return lineWants(ctx, who); },
};
