/** The yard: your machine, the lines and the weekly hearings. Rules in rules.ts (DOM-free), the screen in view.ts. */
import type { System } from "../../core/types";
import { EV } from "../../core/keys";
import { badge, docket, lineWants, onAnswer, onAnswered, onAudit, onCardCut, retime, slice, whistle } from "./rules";
import { mountLines } from "./view";
import { harvestRecord, noteDocket, onFaceFought, syncFitted } from "./bench";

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
    // A face fought in the Deep goes on the machine's record with the yard's note.
    ctx.on("deep.faceFought", (p, c) => onFaceFought(c, p));
  },
  mount(el, ctx, sub) { syncFitted(ctx); return mountLines(el, ctx, sub); },
  // The hearings fought at this whistle go on the record (with the yard's note) before the docket is read.
  onWhistle(ctx) { syncFitted(ctx); whistle(ctx); harvestRecord(ctx); },
  // The yard's note leads: it stays until the bench is next opened.
  docket(ctx) { return [...noteDocket(ctx), ...docket(ctx)].slice(0, 6); },
  badge(ctx) { return badge(ctx); },
  wants(ctx, who) { return lineWants(ctx, who); },
};
