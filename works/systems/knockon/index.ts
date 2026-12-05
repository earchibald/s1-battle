/**
 * Knock-on effects and the STATE OF THE WORKS screen: the four mains and the weekly vote, the town counts, strays,
 * Head Office's three marks and the era card. Rules are in rules.ts (DOM-free), tables in model.ts, the screen in view.ts.
 *
 * Sub-views: #knockon/mains, /effects, /counts, /strays, /head, /card scroll to that section; #knockon/demo sets up a
 * mid-era state for a screenshot.
 */
import type { System } from "../../core/types";
import { toast } from "../../ui/kit";
import { badge, docket, hooks, onWhistle, subscribe } from "./rules";
import { mount } from "./view";
import { soundAudit } from "../audit/rules";

export const knockon: System = {
  id: "knockon",
  title: "State of the Works",
  nav: true,
  order: 70,
  blurb: "The mains and your weekly turn on them, what is in force and who caused it, the town's counts, strays and Head Office.",
  init(ctx) {
    hooks.say = (text) => toast(text, "good");
    subscribe(ctx);
  },
  mount,
  // This system is the last at the whistle, so the Audit's hooter lines are sounded here: the strip shows the newest first.
  onWhistle(ctx) { onWhistle(ctx); if (ctx.state.places.audit) soundAudit(ctx); },
  docket,
  badge,
};
