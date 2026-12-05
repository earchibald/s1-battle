/** STUB for "The Offices". The agent that owns this directory replaces it. Keep the export name and the System shape. */
import type { System } from "../../core/types";
import { h, panel, para } from "../../ui/kit";

export const offices: System = {
  id: "offices",
  title: "The Offices",
  nav: true,
  order: 50,
  blurb: "Bring out what the Company filed, past the night watchman.",
  init(ctx) { ctx.place("offices", () => ({})); },
  mount(el) { el.append(h("h2", "The Offices"), panel("Not built yet", para("Bring out what the Company filed, past the night watchman."))); },
  onWhistle() {},
  docket() { return []; },
};
