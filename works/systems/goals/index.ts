/**
 * Goals: the docket (the screen the game opens on), the Shift Report, the personal ambition, the Induction card,
 * stamps, the Register and the letter of engagement. Rules live in rules.ts (DOM-free); the screen in view.ts.
 */
import type { System } from "../../core/types";
import { markedCount, ownLines, slice, startOfWhistle, subscribe } from "./rules";
import { goalWants, standIn } from "./pin";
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
    // Slips whose time has come lapse before the places act (a stand ask lapses before the yard seals its entry).
    // The report, and what the understudies who looked in do, follow on EV.whistle after every system has had its turn.
    startOfWhistle(ctx);
  },
  docket(ctx) {
    return ownLines(ctx).map(({ span, text, pay, mark, go }) => ({ span, text, pay, mark, go }));
  },
  badge(ctx) {
    const n = markedCount(ctx);
    return n ? String(n) : undefined;
  },
  // What may be pinned here: the next step of the person's ambition, and a neighbour's open slip (pin.ts).
  wants(ctx, who) {
    return goalWants(ctx, who);
  },
  // The person's stand-in while time is moved on for them ("keeps its sheet"): each open box takes the YOURS row's
  // posting, if it leads with one. Postings only (pin.ts standIn).
  standIn(ctx) {
    standIn(ctx);
  },
};
