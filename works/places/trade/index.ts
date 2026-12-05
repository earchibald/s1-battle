/** STUB for "Trade". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const trade: System = {
  id: "trade",
  title: "Trade",
  nav: true,
  order: 20,
  blurb: "Runs on the working floors: docks, bins, rates and wants.",
  init(ctx) { ctx.place("trade", () => ({})); },
  mount(el) { el.append(h("h2", "Trade"), panel("Not built yet", para("Runs on the working floors: docks, bins, rates and wants."))); },
  onWhistle() {},
  docket() { return []; },
};
