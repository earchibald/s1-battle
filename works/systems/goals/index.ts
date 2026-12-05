/** STUB for "Docket". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const goals: System = {
  id: "goals",
  title: "Docket",
  nav: true,
  order: 5,
  blurb: "Everything you could aim at next, with its pay.",
  init(ctx) { ctx.place("goals", () => ({})); },
  mount(el) { el.append(h("h2", "Docket"), panel("Not built yet", para("Everything you could aim at next, with its pay."))); },
  onWhistle() {},
  docket() { return []; },
};
