/**
 * The book on screen: a title page, the corners turned down, the contents, the open part's rules (the printed rule in
 * the Company's type, the pencilled note in the margin), and an index. Every word is from content.json; the only words
 * of this file's own are single verbs on buttons.
 *
 * `sub`: a rule id (open at that rule), a part id (open at that part), or `at:<place>[/<sub>]` (the part for that place).
 */
import type { Ctx } from "../../core/types";
import { button, h } from "../../ui/kit";
import { CONTENT, CONTENT_ERRORS, PARTS, RULE, RULES, fill, form, partForPlace, partTitle, words, type RuleDef } from "./book";
import { ID, closedTo, mentorOf, nameOf, openRule, unread } from "./rules";

// The book's own styles, loaded only where there is a page to style (the rules run under Node without it).
if (typeof document !== "undefined") void import("./handbook.css");

/** The part the person was on when they opened the book with `?`, for the contents' mark. Transient. */
let herePart: string | null = null;
/** The part last open, so the book opens where it was left. Transient. */
let lastPart = PARTS[0]!.id;

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export function mount(el: HTMLElement, ctx: Ctx, sub?: string): () => void {
  const st = ctx.state;
  let part = lastPart, rule: RuleDef | undefined;
  if (sub?.startsWith("at:")) { part = partForPlace(sub.slice(3), !!st.tutorial?.done); herePart = part; }
  else if (sub && RULE(sub)) { rule = RULE(sub)!; part = rule.part; }
  else if (sub && PARTS.some((p) => p.id === sub)) part = sub;
  lastPart = part;
  // Opening a rule smooths its corner.
  if (rule && openRule(ctx, rule.id)) ctx.save();

  const mentor = mentorOf(ctx);
  const vars = { town: st.town?.name ?? "", name: st.player.name, mentor: mentor ? nameOf(ctx, mentor) : "", branch: ctx.crew(st.player.crewId)?.name ?? "" };
  const titlePage = h("section.hb-title",
    (CONTENT.titlePage ?? []).map((line, i) => (!mentor && line.includes("{mentor}") ? h("p.hb-title-line", form("noMentor")) : h(`p.hb-title-line${i === 0 ? ".hb-title-main" : ""}`, fill(line, vars)))),
  );

  const corners = unread(ctx);
  const cornerList = corners.length ? h("section.hb-corners",
    h("h4.hb-rail-head", form("cornerHead")),
    h("ol.hb-corner-list", corners.map((c) => {
      const r = RULE(c.id);
      return h("li", h("button.hb-link.hb-corner", { type: "button", onclick: () => ctx.go(ID, c.id) },
        h("span.hb-n", String(r?.n ?? "")), h("span.hb-link-title", words(c.id).title), h("span.hb-by", nameOf(ctx, c.by))));
    })),
  ) : null;

  const contents = h("nav.hb-contents",
    PARTS.map((p, i) => h(`button.hb-link.hb-part-link${p.id === part ? ".on" : ""}`, { type: "button", onclick: () => ctx.go(ID, p.id) },
      h("span.hb-n", ROMAN[i] ?? String(i + 1)), h("span.hb-link-title", partTitle(p.id)),
      // The part for the place the book was opened from: marked by its colour and a lamp, with no words of its own.
      p.id === herePart ? h("span.hb-here", { "aria-label": "where you are" }, "\u25CF") : null)),
  );

  const turned = new Set(corners.map((c) => c.id));
  const pi = PARTS.findIndex((p) => p.id === part);
  const page = h("section.hb-page",
    h("header.hb-part-head", h("span.hb-part-n", ROMAN[pi] ?? ""), h("h2.hb-part-title", partTitle(part))),
    RULES.filter((r) => r.part === part).map((r) => ruleEl(ctx, r, turned.has(r.id), r.id === rule?.id)),
    h("nav.hb-turn", pi > 0 ? button(ROMAN[pi - 1]!, () => ctx.go(ID, PARTS[pi - 1]!.id)) : h("span"),
      pi < PARTS.length - 1 ? button(ROMAN[pi + 1]!, () => ctx.go(ID, PARTS[pi + 1]!.id)) : h("span")),
  );

  const index = h("section.hb-index",
    h("h4.hb-rail-head", form("indexHead")),
    h("ul.hb-index-list", [...RULES].sort((a, b) => words(a.id).title.localeCompare(words(b.id).title, "en-GB")).map((r) =>
      h("li", h("button.hb-link.hb-index-row", { type: "button", onclick: () => ctx.go(ID, r.id) }, h("span.hb-link-title", words(r.id).title), h("span.hb-dots"), h("span.hb-n", String(r.n)))))),
  );

  el.append(h("div.hb",
    CONTENT_ERRORS.length ? h("pre.hb-errors", CONTENT_ERRORS.join("\n")) : null,
    h("div.hb-book", h("aside.hb-rail", titlePage, cornerList, contents), page),
    index,
  ));

  // Open at the rule: bring it to the top of the page.
  let raf = 0;
  if (rule && typeof requestAnimationFrame !== "undefined") {
    raf = requestAnimationFrame(() => el.querySelector(`#hb-rule-${rule!.id}`)?.scrollIntoView({ block: "start", behavior: "auto" }));
  }
  return () => { if (raf) cancelAnimationFrame(raf); };
}

/** One rule: its number, title, the printed rule, the margin note, and its one button. Closed to a newcomer who has not been there. */
function ruleEl(ctx: Ctx, r: RuleDef, turned: boolean, opened: boolean): HTMLElement {
  const w = words(r.id);
  const go = r.go ? button(w.goLabel ?? "GO", () => ctx.go(r.go!.place, r.go!.sub)) : null;
  const head = h("div.hb-rule-head", h("span.hb-n", String(r.n)), h("h3.hb-rule-title", w.title));
  const body = [h("div.hb-print", h("p.hb-printed", w.printed), go ? h("div.hb-go", go) : null), h("aside.hb-margin", h("p", w.margin))];
  const cls = `${turned ? ".turned" : ""}${opened ? ".opened" : ""}`;
  // A rule about a place the newcomer has not been stays shut, except in the part they opened the book from: they asked.
  if (closedTo(ctx, r) && !opened && r.part !== herePart) {
    const d = h(`details.hb-rule.closed${cls}`, { id: `hb-rule-${r.id}` },
      h("summary.hb-rule-head", h("span.hb-n", String(r.n)), h("h3.hb-rule-title", w.title), h("span.hb-closed-note", form("closedRule"))),
      h("div.hb-rule-body", body));
    d.addEventListener("toggle", () => { if ((d as HTMLDetailsElement).open && openRule(ctx, r.id)) ctx.save(); });
    return d;
  }
  return h(`article.hb-rule${cls}`, { id: `hb-rule-${r.id}` }, head, h("div.hb-rule-body", body));
}
