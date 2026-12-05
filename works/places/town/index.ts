/** STUB for "The town". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const town: System = {
  id: "town",
  title: "The town",
  nav: true,
  order: 30,
  blurb: "The wall, the train, the chairs and your house.",
  init(ctx) { ctx.place("town", () => ({})); },
  mount(el) { el.append(h("h2", "The town"), panel("Not built yet", para("The wall, the train, the chairs and your house."))); },
  onWhistle() {},
  docket() { return []; },
};
