/**
 * The book of rules the Company issues every new hand, and the crew-mate the newcomer is put with, who turns down its
 * corners as the newcomer needs them. Opened from any screen (the shell's `?`, with `at:<place>`).
 */
import type { System } from "../../core/types";
import { CONTENT } from "./book";
import { ID, badge, docket, init, onWhistle } from "./rules";
import { mount } from "./view";

export const handbook: System = {
  id: ID,
  // What the book is called on screen, from content.json: the sheet's title.
  title: CONTENT.terms?.book ?? ID,
  nav: false,
  order: 95,
  init,
  onWhistle,
  docket,
  badge,
  mount,
};
