/** STUB for "State of the Works". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const knockon: System = {
  id: "knockon",
  title: "State of the Works",
  nav: true,
  order: 70,
  blurb: "The mains, the counts, strays and old hands.",
  init(ctx) { ctx.place("knockon", () => ({})); },
  mount(el) { el.append(h("h2", "State of the Works"), panel("Not built yet", para("The mains, the counts, strays and old hands."))); },
  onWhistle() {},
  docket() { return []; },
};
