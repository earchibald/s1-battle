/** STUB for "The yard". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const lines: System = {
  id: "lines",
  title: "The yard",
  nav: true,
  order: 10,
  blurb: "Your bot, your lines and the week's hearings.",
  init(ctx) { ctx.place("lines", () => ({})); },
  mount(el) { el.append(h("h2", "The yard"), panel("Not built yet", para("Your bot, your lines and the week's hearings."))); },
  onWhistle() {},
  docket() { return []; },
};
