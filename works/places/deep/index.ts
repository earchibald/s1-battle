/** STUB for "The Deep". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const deep: System = {
  id: "deep",
  title: "The Deep",
  nav: true,
  order: 40,
  blurb: "Ride down behind your bot and fight at the face.",
  init(ctx) { ctx.place("deep", () => ({})); },
  mount(el) { el.append(h("h2", "The Deep"), panel("Not built yet", para("Ride down behind your bot and fight at the face."))); },
  onWhistle() {},
  docket() { return []; },
};
