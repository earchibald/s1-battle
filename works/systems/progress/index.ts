/**
 * The ticket office: tickets and their practicals, the book of three trades, and the three tape readers that run
 * standing orders. Rules in rules.ts (DOM-free); the screen in view.ts. Design: docs/works-book/src/progress.md.
 */
import type { System } from "../../core/types";
import { badge, docket, init, onWhistle, wants } from "./rules";
import { mount } from "./view";

export const progress: System = {
  id: "progress",
  title: "Tickets",
  nav: true,
  order: 65,
  blurb: "The ticket office: practicals, the book of three trades, and the tape readers for standing orders.",
  init,
  onWhistle,
  docket,
  badge,
  wants,
  mount,
};
