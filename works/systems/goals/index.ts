/**
 * Goals: the docket (the screen the game opens on), the Shift Report, the personal ambition, the Induction card,
 * stamps, the Register and the letter of engagement. Rules live in rules.ts (DOM-free); the screen in view.ts.
 */
import type { System } from "../../core/types";
import { markedCount, ownLines, residentsStamp, slice, subscribe } from "./rules";
import { mount } from "./view";

export const goals: System = {
  id: "goals",
  title: "Docket",
  nav: true,
  order: 5,
  blurb: "Everything you could aim at next, with its pay. The Shift Report after each whistle.",
  init(ctx) {
    slice(ctx);
    subscribe(ctx);
  },
  mount(el, ctx, sub) {
    return mount(el, ctx, sub);
  },
  onWhistle(ctx) {
    // Residents stamp the player's deeds from the last Shift Report. The new report is built on EV.whistle,
    // after every system has had its turn.
    residentsStamp(ctx);
  },
  docket(ctx) {
    return ownLines(ctx).map(({ span, text, pay, mark, go }) => ({ span, text, pay, mark, go }));
  },
  badge(ctx) {
    const n = markedCount(ctx);
    return n ? String(n) : undefined;
  },
};
