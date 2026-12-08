/**
 * The Deep: the descent. Twelve levels in four horizons under the working floors.
 *
 *   data.ts    horizons, the cast, old hands, the mains as shown at the pit top, the kit list, tuning   (no DOM)
 *   rules.ts   plans, a descent and everything done on one, the town below at each whistle, the docket   (no DOM)
 *   view.ts    the pit top, the kit locker, the section and plan of a descent
 *   face/      a fight at a face with the operator (another owner); called through mountFace
 *
 * Sub routes: #deep/demo (a descent in progress on Level 2), #deep/face-demo (straight into a face), #deep/mate-demo and
 * #deep/face-mate-demo (the same with a neighbour riding with you), #deep/locker.
 */
import type { System } from "../../core/types";
import * as R from "./rules";
import { mount } from "./view";

export const deep: System = {
  id: "deep",
  title: "The Deep",
  nav: true,
  order: 40,
  blurb: "Ride down behind your machine and fight at the face.",
  init(ctx) { R.init(ctx); },
  mount(el, ctx, sub) { return mount(el, ctx, sub); },
  onWhistle(ctx) { R.whistle(ctx); },
  docket(ctx) { return R.docket(ctx); },
  badge(ctx) { return R.badge(ctx); },
  wants(ctx, who) { return R.wants(ctx, who); },
};
