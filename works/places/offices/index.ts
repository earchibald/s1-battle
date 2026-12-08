/**
 * The Offices at night. A visit is a heist against the time card, with the watchman and the machines as the timetable.
 *   model.ts   the rules: a port of the sixth paper model (scripts/works-models/offices6.py)
 *   policy.ts  a scripted visitor, for scripts/works-offices-check.ts
 *   night.ts   the department open tonight, clocking in and out, pay, memos, the other visitors, the docket
 *   view.ts    the screen
 */
import type { System } from "../../core/types";
import * as N from "./night";
import { mountOffices } from "./view";

export const offices: System = {
  id: "offices",
  title: "The Offices",
  nav: true,
  order: 50,
  blurb: "Bring out what the Company filed, past the night watchman, before your time card is full.",
  init(ctx) { N.init(ctx); },
  mount(el, ctx, sub) { return mountOffices(el, ctx, sub); },
  onWhistle(ctx) { N.whistle(ctx); },
  docket(ctx) { return N.docket(ctx); },
  badge(ctx) { return N.badge(ctx); },
  wants(ctx, who) { return N.wants(ctx, who); },
};
