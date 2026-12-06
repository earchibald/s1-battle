/** The Audit's panels on State of the Works: the notice with its countdown, the resolution, and the town's picture. */
import type { Ctx } from "../../core/types";
import { SHIFTS_PER_ERA } from "../../core/types";
import { button, facts, h, note, para, table, tag, toast } from "../../ui/kit";
import {
  A, CLAIM_AHEAD, CLASS_EVERY, MARCH_FROM, RESOLUTIONS, TUNE, VOTE_FROM, auditFixtures, canVote, claimsAt, giveVote, heldLines, marchText, phase,
  resolutionDef, tally, toGates, unitClass, type Picture,
} from "./rules";

let pending: string | null = null;

function crewRows(ctx: Ctx): (HTMLElement | string)[][] {
  const s = A(ctx), st = ctx.state;
  return st.crews.map((c) => {
    const lines = st.lines.filter((l) => l.holder === c.id);
    return [h("span", c.name, c.isPlayers ? [" ", tag("yours", "good")] : null), `${s.goingIn[c.id] ?? 0}`, `${lines.length}`, lines.map((l) => l.id).join(", ") || "none"];
  });
}

function resolutionBlock(ctx: Ctx): HTMLElement | null {
  const s = A(ctx), st = ctx.state;
  if (st.clock.shift < VOTE_FROM) return note(`One resolution for Era ${st.clock.era + 1} is put to the town on Monday of week 8: ${RESOLUTIONS.map((r) => r.name).join("; ")}. One turn each.`);
  const t = tally(s), can = canVote(ctx), mine = s.votes.you, of = Object.keys(s.votes).length;
  const drafts = s.drafts.map((id) => ctx.resident(id)?.name ?? id);
  return h("div",
    h("h4.ko-sub", `One resolution for Era ${st.clock.era + 1} (${of} of ${st.residents.length} residents have given a turn)`),
    note("Every resident has one turn. The resolution with the most turns at the last whistle is in force for the whole of the next era. A tie goes to the one first on the paper."),
    para("The three are the Company Secretary's drafts, kept in the Secretary's strongroom on the Board floor of the Offices, which is open for the Audit. A resident who opens that strongroom has read them, and their turn counts double. ",
      drafts.length ? `Read so far by ${drafts.join(", ")}. ` : "Nobody has read them yet. ",
      s.drafts.includes("you") ? tag("your turn counts double", "good") : button("The Offices", () => ctx.go("offices"), { title: "The Board floor is open in week 8" })),
    table(["Resolution", "What it does", "Turns", "Your turn"], RESOLUTIONS.map((r) => [
      h("strong", r.name), r.does, `${t[r.id] ?? 0}`,
      mine === r.id ? tag("your turn, given", "good") : mine ? "" : can.ok
        ? button(pending === r.id ? "Confirm: it cannot be taken back" : "Give my turn", () => {
          if (pending !== r.id) { pending = r.id; ctx.redraw(); return; }
          const ok = giveVote(ctx, "you", r.id);
          pending = null;
          toast(ok ? `Turn given: ${r.name.toLowerCase()}.` : "The turn was not taken.", ok ? "good" : "bad");
          ctx.redraw();
        }, { tone: pending === r.id ? "go" : "plain", title: "One turn. It costs no charge." })
        : h("span.ko-none", can.why),
    ])));
}

/** The Audit as posted: countdown, what is cleared and kept, what each crew holds, the Company's claims, the resolution. */
export function auditPanel(ctx: Ctx): HTMLElement | null {
  const s = A(ctx), st = ctx.state, ph = phase(ctx);
  const r = resolutionDef(s.inForce?.id);
  const force = r ? h("div.ko-turn", para(h("strong", `In force this era by resolution of Era ${s.inForce!.passedIn}: ${r.name}.`), ` ${r.does} Passed with ${s.inForce!.votes} of ${s.inForce!.of} turns. ${r.wired}`)) : null;
  if (!s.posted) {
    if (!force) return null;
    return h("section.panel", { id: "ko-audit" }, h("h3.panel-title", "The town's resolution"), h("div.panel-body", force,
      note(`The Audit is ${SHIFTS_PER_ERA - st.clock.shift} whistles off and is not yet posted.`)));
  }
  const held = heldLines(ctx).length, total = st.lines.length;
  const open = auditFixtures(ctx).filter((f) => !f.result).sort((a, b) => a.shift - b.shift);
  const marching = ph === "march" || ph === "last";
  return h("section.panel", { id: "ko-audit" }, h("h3.panel-title", `The Audit: ${toGates(ctx)}`), h("div.panel-body",
    force,
    para(marching
      ? `Company units are up from No. 1 Gate. ${claimsAt(st.clock.shift) > 1 ? "Two file against held lines" : "One files against a held line"} at every whistle${st.clock.shift < VOTE_FROM && TUNE.week8 > TUNE.week7 ? ", and two from Monday of week 8" : ""}, each heard ${CLAIM_AHEAD} whistles on. They rise a class every ${CLASS_EVERY} whistles and stand at Class ${unitClass(ctx)} now. ${marchText(ctx)} A line lost goes back to the Company. No crew files against another until the gates: every crew in town is answering the same claims. At the yard a resident may stand a machine for a neighbour's line, and may claim a line the Company holds at its hearing and take it back for the town.`
      : `The Audit is posted. The Company starts up from No. 1 Gate on Monday of week 7, ${MARCH_FROM - st.clock.shift} whistles from now. ${marchText(ctx)}`),
    facts([
      ["The town holds", h("strong", `${held} of ${total} lines`)],
      ["Claims so far", `${s.filed} filed by the Company, ${s.held} held off, ${s.lost} lost${s.stood.held + s.stood.lost ? `. Your machines stood for a neighbour at ${s.stood.held + s.stood.lost} and held ${s.stood.held}` : ""}`],
      ["Cleared at the gates", "Credits and crates."],
      ["Kept", "Tickets, kit, articles and what the town built."],
      ["Entered in the Register", "Each line held at the gates, with its crew and their names. The town's picture is taken at the last whistle."],
    ]),
    h("h4.ko-sub", "What each crew holds"),
    table(["Crew", "Going in", "Now", "Lines"], crewRows(ctx)),
    open.length ? [
      h("h4.ko-sub", `Company claims on the calendar (${open.length})`),
      table(["Heard", "Line", "The Company's unit", "Stands for the line", ""], open.map((f) => [
        ctx.when(f.shift).split(", ").slice(1).join(", "), f.title.replace("The Audit, ", ""), `${f.a.name}, Class ${f.a.grade ?? "?"} ${f.a.kind}`, `${f.b.name}${f.b.owner === "you" ? ", yours" : ""}`,
        h("span", button("The yard", () => ctx.go("lines", "board"), { tone: "go", title: "See the form and stand a machine for the line" }), " ", button("The Tote", () => ctx.go("tote"), { title: "The Tote prices every claim" })),
      ])),
    ] : marching ? note("No claim stands on the calendar.") : null,
    resolutionBlock(ctx)));
}

function pictureBody(p: Picture, total: number): HTMLElement {
  return h("div",
    para(h("strong", `Era ${p.era}. ${p.held.length} of ${total} lines held at the gates.`), ` The town went into the Audit with ${p.goingIn}. The Company filed ${p.claims.filed} claims: ${p.claims.held} held off, ${p.claims.lost} lost.`),
    facts([
      ["Lines held at the end", p.held.length ? p.held.map((l) => `${l.lineId} (${l.good}), ${l.crew}`).join("; ") : "None. Every line went back to the Company."],
      ["The wall as built", `${p.wall.crates} crates placed. ${p.wall.topped.length ? `Topped out: ${p.wall.topped.join(", ")}.` : "No scheme topped out."}`],
      ["Chairs founded", p.chairs.length ? p.chairs.map((c) => `${c.what} (${c.who})`).join("; ") : "None."],
      ["Resolved for the next era", p.resolution ? `${p.resolution.name}, ${p.resolution.votes} of ${p.resolution.of} turns.` : "Nothing was resolved."],
    ]),
    p.firsts.length ? [h("h4.ko-sub", "Firsts"), table(["First", "Who"], p.firsts.map((f) => [f.what, f.who]))] : null,
    h("h4.ko-sub", "The residents"),
    table(["Resident", "Crew", "Best deed of the era"], p.residents.map((r) => [h("strong", r.name), r.crew, r.deed])));
}

/** The town's picture: the last era on one screen, kept at the pit top. */
export function picturePanel(ctx: Ctx): HTMLElement | null {
  const s = A(ctx), total = ctx.state.lines.length;
  if (!s.pictures.length) return null;
  const last = s.pictures[s.pictures.length - 1]!, older = s.pictures.slice(0, -1);
  return h("section.panel", { id: "ko-picture" }, h("h3.panel-title", `The town's picture, Era ${last.era}`), h("div.panel-body",
    note("Taken at the gates when the Audit closed. It hangs here for the two eras after."),
    pictureBody(last, total),
    older.map((p) => h("details.ko-more", h("summary", `The picture of Era ${p.era}`), pictureBody(p, total)))));
}
