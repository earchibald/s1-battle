/** STUB for "The Tote". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const tote: System = {
  id: "tote",
  title: "The Tote",
  nav: true,
  order: 60,
  blurb: "Back a machine on the docket.",
  init(ctx) { ctx.place("tote", () => ({})); },
  mount(el) { el.append(h("h2", "The Tote"), panel("Not built yet", para("Back a machine on the docket."))); },
  onWhistle() {},
  docket() { return []; },
};
