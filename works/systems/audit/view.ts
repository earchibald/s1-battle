/** The Audit's panels on State of the Works: the notice with its countdown, the resolution, and the town's picture. */
import type { Ctx } from "../../core/types";
import { SHIFTS_PER_ERA } from "../../core/types";
import { CLASSES } from "../../engine/api";
import { button, facts, h, note, para, table, tag, toast } from "../../ui/kit";
import {
  A, CLAIM_AHEAD, MARCH_FROM, PICTURE_FLAG, RESOLUTIONS, TUNE, VOTE_FROM, auditFixtures, canVote, claimsAt, giveVote, heldLines, marchText, phase,
  foundingWords, matchTarget, resolutionDef, tally, toGates, unitClass, type Picture, type PictureLine,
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
  if (st.clock.shift < VOTE_FROM) return note(`One resolution for Era ${st.clock.era + 1} is put to the town on Monday of week 8: ${RESOLUTIONS.map((r) => r.name).join("; ")}. One say each.`);
  const t = tally(s), can = canVote(ctx), mine = s.votes.you, of = Object.keys(s.votes).length;
  const drafts = s.drafts.map((id) => ctx.resident(id)?.name ?? id);
  return h("div",
    h("h4.ko-sub", `One resolution for Era ${st.clock.era + 1} (${of} of ${st.residents.length} residents have given a say)`),
    note("Every resident has one say. The resolution with the most said for it at the last whistle is in force for the whole of the next era. A tie goes to the one first on the paper."),
    para("The three are the Company Secretary's drafts, kept in the Secretary's strongroom on the Board floor of the Offices, which is open for the Audit. A resident who opens that strongroom has read them, and their say counts double. ",
      drafts.length ? `Read so far by ${drafts.join(", ")}. ` : "Nobody has read them yet. ",
      s.drafts.includes("you") ? tag("your say counts double", "good") : button("The Offices", () => ctx.go("offices"), { title: "The Board floor is open in week 8" })),
    table(["Resolution", "What it does", "Said for it", "Your say"], RESOLUTIONS.map((r) => [
      h("strong", r.name), r.does, `${t[r.id] ?? 0}`,
      mine === r.id ? tag("your say, given", "good") : mine ? "" : can.ok
        ? button(pending === r.id ? "Confirm: it cannot be taken back" : "Give my say", () => {
          if (pending !== r.id) { pending = r.id; ctx.redraw(); return; }
          const ok = giveVote(ctx, "you", r.id);
          pending = null;
          toast(ok ? `Say given: ${r.name.toLowerCase()}.` : "The say was not taken.", ok ? "good" : "bad");
          ctx.redraw();
        }, { tone: pending === r.id ? "go" : "plain", title: "One say. It costs no charge." })
        : h("span.ko-none", can.why),
    ])));
}

/** The Audit as posted: countdown, what is cleared and kept, what each crew holds, the Company's claims, the resolution. */
export function auditPanel(ctx: Ctx): HTMLElement | null {
  const s = A(ctx), st = ctx.state, ph = phase(ctx);
  const r = resolutionDef(s.inForce?.id);
  const force = r ? h("div.ko-turn", para(h("strong", `In force this era by resolution of Era ${s.inForce!.passedIn}: ${r.name}.`), ` ${r.does} Passed with ${s.inForce!.votes} of the ${s.inForce!.of} given. ${r.wired}`)) : null;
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
      ? `Company units are up from No. 1 Gate. ${claimsAt(st.clock.shift, held) > 1 ? "Two file against held lines" : "One files against a held line"} at every whistle${st.clock.shift < VOTE_FROM && TUNE.week8 > TUNE.week7 ? `, and two from Monday of week 8${TUNE.few ? ` while the town holds more than ${TUNE.few}` : ""}` : st.clock.shift >= VOTE_FROM && TUNE.few ? `, two while the town holds more than ${TUNE.few} lines and one when it holds ${TUNE.few} or fewer` : ""}, each heard ${CLAIM_AHEAD} whistles on. ${TUNE.match > 0
        ? `The Company reads each keeper's record and sends the unit, of whatever kind and within two classes of the day's (Class ${unitClass(ctx)} now), that the keeper would beat about ${Math.round(matchTarget(ctx) * 100)} times in 100${TUNE.matchBand ? `: ${Math.round(TUNE.matchLow * 100)} while the town holds ${TUNE.ease} lines or fewer, ${Math.round(TUNE.match * 100)} in between, ${Math.round(TUNE.matchHigh * 100)} while it holds ${TUNE.press} or more` : ""}. A machine of another kind stood in the keeper's place may do better against it.`
        : `They rise a class every ${TUNE.classEvery} whistles as far as Class ${CLASSES[TUNE.classTop] ?? "I"} and stand at Class ${unitClass(ctx)} now${TUNE.escalate ? `, and every claim a line holds off sends the next unit on that line a class higher` : ""}.`} A line the Audit takes answers a claim at any whistle until the gates. ${marchText(ctx)} A line lost goes back to the Company. No crew files against another until the gates: every crew in town is answering the same claims. At the yard a resident may stand a machine for a neighbour's line, and may claim a line the Company holds at its hearing and take it back for the town.`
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
        h("span", button("The yard", () => ctx.go("lines", "board"), { tone: "go", title: "See the form and stand a machine for the line" }), " ", button("The Grandstand", () => ctx.go("tote"), { title: "The Tote prices every claim" })),
      ])),
    ] : marching ? note("No claim stands on the calendar.") : null,
    resolutionBlock(ctx)));
}

const cr = (n: number) => `${Math.round(n).toLocaleString("en-GB")} cr`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "mara's BRADAWL, held 3 and lost 1" */
function stoodText(x: PictureLine["stood"][number], youName: string): string {
  const whose = x.you ? `your ${x.machine}` : `${x.name === youName ? "your" : `${x.name}'s`} ${x.machine}`;
  const res = x.lost ? (x.held ? `held ${x.held}, lost ${x.lost}` : `lost ${x.lost}`) : `held ${x.held}`;
  return `${whose}, ${res}`;
}
/** What the gates found at a line, in a line. */
function atGates(l: PictureLine): string {
  if (l.crewId) return `${l.crew}${l.back ? `, taken back from the Audit ${l.back.when} by ${l.back.by}${l.back.late ? ". In the last three days: it stands twice" : ""}` : ""}`;
  return l.lost ? `the Company: the Audit took it ${l.lost.when} (${l.lost.unit}, Class ${l.lost.cls})` : "the Company all era";
}

/** The picture's sections, in the order the sheet prints them, the resident's own line first. */
function pictureBody(p: Picture, total: number): HTMLElement {
  const you = p.you, mineId = you?.crewId ?? null;
  const lines = p.lines ?? p.held.map((l) => ({ lineId: l.lineId, good: l.good, crew: l.crew, crewId: l.crew, stood: [], ...{} } as PictureLine));
  const ownLines = lines.filter((l) => mineId && l.crewId === mineId);
  const yourStands = lines.flatMap((l) => l.stood.filter((x) => x.you).map((x) => ({ l, x })));
  const late = lines.filter((l) => l.crewId && l.back?.late);
  const mon = p.monument;
  const yours = you ? h("section.pic-yours",
    h("h4.ko-sub", "Yours"),
    para(h("strong", `${you.name}, ${you.crew}.`), ` ${you.deed}.`.replace(/\.\.$/, ".")),
    facts([
      ["Your crew's lines", ownLines.length ? ownLines.map((l) => `${l.lineId} (${l.good})${l.stood.length ? `: ${l.stood.map((x) => stoodText(x, you.name)).join("; ")}` : ""}`).join(". ") : "None at the gates."],
      ["Your machine stood", yourStands.length ? yourStands.map(({ l, x }) => `for ${x.crew} at ${l.lineId}: ${x.lost ? (x.held ? `held ${x.held}, lost ${x.lost}` : `lost ${x.lost}`) : `held ${x.held}`}`).join("; ") : "At no claim of the Audit's."],
      ["Cancelled at the gates", `${cr(you.credits)} and ${plural(you.crates, "crate")}.`],
      ["Kept", `${you.brass} brass, ${you.tape} punch tape, ${plural(you.tickets, "ticket")}, ${plural(you.articles, "article")} and ${you.kit} ${you.kit === 1 ? "piece" : "pieces"} of kit.`],
    ])) : null;
  return h("div.pic",
    para(h("strong", `Era ${p.era}. ${p.held.length} of ${total} lines held at the gates.`), ` The town went into the Audit with ${p.goingIn}. The Company filed ${p.claims.filed} claims: ${p.claims.held} held off, ${p.claims.lost} lost.`,
      late.length ? ` ${late.map((l) => `Line ${l.lineId}`).join(" and ")} ${late.length === 1 ? "was" : "were"} taken back in the last three days and ${late.length === 1 ? "stands" : "stand"} twice: the town's tally is ${p.tally ?? p.held.length + late.length}.` : ""),
    yours,
    h("h4.ko-sub", "The lines, and who stood for each"),
    table(["Line", "Makes", "At the gates", "Stood for it against the Audit"], lines.map((l) => [
      h("strong", l.lineId, l.crewId && l.crewId === mineId ? h("span", " ", tag("your crew", "good")) : null), l.good, atGates(l),
      l.stood.length ? l.stood.map((x) => stoodText(x, you?.name ?? "")).join("; ") : l.crewId ? "No claim reached it." : "",
    ])),
    facts([
      ["The wall", `${p.wall.crates} crates placed this era. ${p.wall.topped.length ? `Topped out: ${p.wall.topped.join(", ")}.` : "No scheme topped out."}`],
      ["The monument", !mon ? "The town keeps no monument." : mon.courses.length
        ? h("span", mon.courses.map((c) => h("span", h("strong", `Course ${c.n}${c.title ? `, ${c.title}` : ""}: `), c.names.length ? c.names.join(", ") : "no names", ". ")))
        : `${mon.crates} crates laid this era, ${Math.floor(mon.total / 24)} courses in all. ${mon.hands.length ? `Laid by ${mon.hands.join(", ")}.` : "Nobody laid a crate on it this era."}`],
      ["Chairs founded", p.chairs.length ? p.chairs.map((c) => `${foundingWords(c.what)} (${c.who})`).join("; ") : "None."],
      ["Resolved for the next era", p.resolution ? `${p.resolution.name}, ${p.resolution.votes} of the ${p.resolution.of} given.` : "Nothing was resolved."],
      ["Cancelled", "Every purse and every store in town, and every claim on the calendar."],
      ["Kept", "Tickets, kit and articles, the wall, the chairs, the monument and the Register."],
    ]),
    p.firsts.length ? [h("h4.ko-sub", "Firsts"), table(["First", "Who"], p.firsts.map((f) => [f.what, f.who]))] : null,
    h("h4.ko-sub", "The residents"),
    table(["Resident", "Crew", "Best deed of the era"], p.residents.map((r, i) => [h("strong", r.name, i === 0 && you && r.name === you.name ? h("span", " ", tag("you", "good")) : null), r.crew, r.deed])));
}

/** The picture the sheet shows: the era the gates have just closed (the flag), or the last one taken. */
export function pictureFor(ctx: Ctx, era?: number): Picture | null {
  const s = A(ctx), flag = ctx.state.flags[PICTURE_FLAG];
  const want = era ?? (typeof flag === "number" ? flag : undefined);
  return (want !== undefined ? s.pictures.find((p) => p.era === want) : undefined) ?? s.pictures[s.pictures.length - 1] ?? null;
}
/**
 * The town's picture as a full sheet (keeper three, R3): what was held, who stood for which line, the wall, the
 * monument's courses by name, what is cancelled and what is kept, the resident's own line first. The shell opens it
 * over any screen when `state.flags["audit.picture"]` is set at the gates, and the yard draws it at `#lines/picture`.
 */
export function mountPicture(el: HTMLElement, ctx: Ctx): void {
  const p = pictureFor(ctx);
  if (!p) { el.append(h("section.panel", h("h3.panel-title", "The town's picture"), h("div.panel-body", note("No picture has been taken yet. The town's picture is taken at the gates when the Audit closes an era.")))); return; }
  el.append(h("section.panel", { id: "audit-picture" }, h("h3.panel-title", `The town's picture, Era ${p.era}`), h("div.panel-body",
    note(`Taken at the gates when the Audit closed Era ${p.era}. It is kept for the two eras after.`),
    pictureBody(p, ctx.state.lines.length))));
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
