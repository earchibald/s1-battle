/**
 * The Tote: the totalisator in the Grandstand. Prices every fixture on the calendar from what the public can know (an
 * early fixed price and a pool), takes the resident's and the neighbours' slips, settles on results at the whistle,
 * seeds every fight not yet fought from its tape, and posts the town ground's own exhibition card so there is always
 * something on. Rules in rules.ts, the form book in form.ts, the world glue in model.ts, the screen in view.ts and the
 * one-line slip that rides on the other screens in strip.ts.
 */
import { EV } from "../../core/keys";
import type { System } from "../../core/types";
import { ID, badge, closeWhistle, docket, onAudit, onRetimed, onWhistle, openMarkets, postCard, rollWeek, slice, stampAll } from "./model";
import { scheduleStrip } from "./strip";
import { mountTote } from "./view";

export const tote: System = {
  id: ID,
  title: "The Tote",
  nav: true,
  order: 60,
  blurb: "Read the form and back a machine: an early fixed price or the pool. Credits only.",
  init(ctx) {
    const t = slice(ctx);
    if (t.week.n !== ctx.week()) t.week.n = ctx.week();
    if (t.era.n !== ctx.state.clock.era) t.era.n = ctx.state.clock.era;
    ctx.on(EV.audit, (_p, c) => onAudit(c));
    ctx.on(EV.monday, (_p, c) => rollWeek(c));
    // A hearing the yard posts as a claim is filed is priced at once and takes its seed from the tape.
    ctx.on("lines.filed", (_p, c) => { openMarkets(c); stampAll(c); });
    // A hearing re-timed by a stamped form: the slips on it carry its new time.
    ctx.on("lines.retimed", (p, c) => onRetimed(c, p));
    // After every system's turn: late results, late postings, the town into the tape, new seeds for every fight to come.
    ctx.on(EV.whistle, (_p, c) => closeWhistle(c));
    postCard(ctx);
    openMarkets(ctx);
    stampAll(ctx);
  },
  mount(el, ctx, sub) { mountTote(el, ctx, sub); },
  onWhistle,
  docket,
  // The shell asks for the badge each time it draws any place, which is when the slip along the bottom is brought up to date.
  badge(ctx) { scheduleStrip(ctx); return badge(ctx); },
};
