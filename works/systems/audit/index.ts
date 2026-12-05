/**
 * The Company's Audit: weeks 7 and 8. No screen of its own; its panels are drawn on State of the Works
 * (#knockon/audit, #knockon/picture). It is ordered before the yard so that its picture is taken before the lines go back.
 */
import type { System } from "../../core/types";
import { docket, onWhistle, subscribe } from "./rules";

export const audit: System = {
  id: "audit",
  title: "The Audit",
  nav: false,
  order: 6,
  blurb: "Weeks 7 and 8: the Company comes up from the gate, the town holds what it can, and passes one resolution.",
  init(ctx) { subscribe(ctx); },
  onWhistle,
  docket,
};
