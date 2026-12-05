/**
 * One of every kit primitive and utility class, drawn into the place area when the page is opened with `?kit=1`.
 * For anyone building a screen: this is what the pieces look like. OWNED BY THE SHELL AGENT.
 */
import { bar, button, col, facts, fmt, grid, h, modal, note, panel, para, row, screen, table, tag, toast } from "../ui/kit";

function sample(title: string, code: string, ...body: (Node | string | null)[]): HTMLElement {
  return h("section.kit-sample", h("h3", title), h("p.kit-code", code), ...body);
}

export function drawKitSamples(el: HTMLElement): void {
  el.classList.add("kit-samples");
  el.append(
    h("h2", "Kit samples"),
    note("Every primitive in works/ui/kit.ts and every utility class in works/ui/works.css, as the places will see them. Open with ?kit=1; any tab leaves."),

    sample("Panel, grid, facts, bar", "grid(panel(title, ...), ...)  facts([[k, v]])  bar(value, max, label?)",
      grid(
        panel("Docket",
          facts([["Hearing", "Line 9, Thursday 14.00"], ["Opponent", "GANGER 9A, Class D saw"], ["Keeper", "TIN OPENER"], ["Pays", h("span", "120 cr and the line ", tag("held", "good"))]]),
          bar(31, 50, "31/50 trial fights won"),
          row(button("Bench", () => toast("To the bench.")), button("Change keeper", () => toast("Keeper changed."), { tone: "plain" }), button("Seal entry", () => toast("Entry sealed.", "good"), { tone: "go" })),
        ),
        panel("Rack",
          para("TEA BREAK, hauler, ready. STOCK NO. 3, Stores issue, ready."),
          bar(0, 10, "0/10 empty"), h("div", { style: { height: "6px" } }), bar(7, 10), h("div", { style: { height: "6px" } }), bar(10, 10, "full"),
        ),
        panel("Wall",
          h("div.split",
            h("div.big-number", "41", h("small", "of 72 crates")),
            col(h("span", "Tram Shed, scheme 6"), h("span.muted", "wanted: plate, windings"), h("span", h("span.chip", "Raising Saturday"), " ", h("span.chip.chip-dim", "Branch 07 leads"))),
          ),
        ),
      ),
    ),

    sample("Buttons", "button(label, fn, {tone: 'go' | 'warn' | 'plain', disabled, title})",
      row(
        button("Same again", () => toast("Run repeated.")),
        button("Sound the whistle", () => toast("Not from here."), { tone: "go" }),
        button("Throw the main", () => toast("Main thrown.", "bad"), { tone: "warn" }),
        button("Seal entry", () => {}, { disabled: true, title: "Needs 6 charge" }),
        button("Back 20 at 8/13", () => {}, { tone: "go", disabled: true }),
      ),
    ),

    sample("Table, and table with the ledger class", "table(heads, rows)  table(heads, rows, {class: 'ledger'})",
      table(["Line", "Holder", "Makes", "Hearing", ""], [
        ["7-A", "Branch 07", "plate", "Monday 14.00", tag("yours", "good")],
        ["7-B", "GANGER 7B", "windings", "Wednesday 22.00", tag("company", "dim")],
        ["12-C", "Branch 31", "tool steel", "Friday 14.00", h("span", tag("stray", "bad"), tag("claim", "note"))],
        ["17-A", "Branch 12", "cells", "Sunday 22.00", button("Watch", () => {})],
      ]),
      table(["Shift", "Entry", "Credits"], [
        ["Mon 06.00", "Run: coolant to 17-A, 6 crates", h("span.num.good-text", "+240")],
        ["Mon 14.00", "Toll at Junction 3", h("span.num.warn-text", "-30")],
        ["Mon 22.00", "Bet settled, Line 9, 8/13", h("span.num", "+34")],
        ["Tue 06.00", "Balance carried", h("b.num", "544")],
      ], { class: "ledger" }),
    ),

    sample("Screen: a typed sheet", "screen(lines, {title})",
      screen([
        "WAYBILL No. 1971/804                      BRANCH 07",
        "",
        "16-B  coolant 34, not 39. Below limit (40); held and carried on.",
        "21-C  north bulkhead welded shut (wants saw, grade 3+). Turned back.",
        "16-C  range spent (7 of 7). Shutting down with 18 grit aboard.",
        "",
        "┌─────────┬──────────┬────────┐",
        "│ HALL    │ GOOD     │ CRATES │",
        "├─────────┼──────────┼────────┤",
        "│ 16-B    │ coolant  │      6 │",
        "└─────────┴──────────┴────────┘",
      ], { title: "Run book, Monday 14.00" }),
    ),

    sample("Paper: a docket slip, and a board of them", "h('div.paper', ...)  h('div.board', paper, paper, ...)",
      h("div.paper", "NOTICE TO HANDS. The pit door on Floor 14-C has seized open. Maintenance has been\nnotified (Ref. 1971/804). Keep clear of the rim.  By Order.\n\n", h("span.stamp", "Filed"), "   ", h("span.stamp.stamp-good", "Obliged"), "   ", h("span.stamp.stamp-note", "Commended")),
      h("div.board",
        h("div.paper", "FROM THE CHIEF CLERK. Entry to the Drawing Office after 17.30 requires Form 12-C countersigned in ink. Pencil is not ink."),
        h("div.paper", "COOLANT MAIN, BAY 11. A flange has gone on the overhead return. No claim will be entertained for wet windings.\n", tag("hooter", "bad")),
        h("div.paper", "WANTED by Branch 12: 6 plate by Friday 22.00.\nPays 180 cr and a favour.\n", button("Fill", () => {}, { tone: "go" })),
      ),
    ),

    sample("Tags and stamps", "tag(text, 'good' | 'bad' | 'note' | 'dim')  h('span.stamp')",
      row(tag("held", "good"), tag("stray", "bad"), tag("claim filed", "note"), tag("company", "dim"), h("span.stamp", "Void"), h("span.stamp.stamp-dim", "Filed")),
    ),

    sample("Tabs, split, big numbers, muted", "h('div.tabs', h('button.tab.on'), ...)  h('div.split', a, b)  h('div.big-number', n, h('small', label))",
      h("div.tabs", h("button.tab.on", { type: "button" }, "Rates"), h("button.tab", { type: "button" }, "Wants"), h("button.tab", { type: "button" }, "Docks and bins"), h("button.tab", { type: "button" }, "Favours")),
      h("div.split",
        h("div", h("div.big-number", "8/13", h("small", "price, TIN OPENER")), para("The Tote posts its price at the docket close. ", h("span.muted", "Sealed-entry price was 2/5."))),
        h("div", h("div.big-number.go-text", "81", h("small", "charge in a full bank")), para("Keys: ", h("kbd", "W"), " whistle, ", h("kbd", "1"), " to ", h("kbd", "8"), " places.")),
      ),
    ),

    sample("Plain elements", "h2 h3 h4 p ul ol label input select textarea details",
      h("h4", "A form heading"),
      para("A paragraph in the body face, with ", h("a", { href: "#goals" }, "a link"), " and ", h("code", "a code word"), "."),
      h("ul", h("li", "Three or four runs a shift"), h("li", "A claim and a watch"), h("li", "One descent of a few faces")),
      row(h("label", "Stake", h("input", { type: "number", value: "20", style: { width: "8ch" } })),
        h("label", "Good", h("select", h("option", "plate"), h("option", "windings"), h("option", "coolant"))),
        h("label", h("input", { type: "checkbox", checked: true }), "Same again"),
        h("label", "Name", h("input", { type: "text", placeholder: "surname and department" }))),
      h("details", h("summary", "The small print"), para("Every goal states its pay before you take it on.")),
    ),

    sample("SVG in the book's classes", "<rect class='m-paper s-ink'>  <text class='t-h'>",
      h("div", { style: { border: "1.5px solid var(--line)", borderRadius: "3px", overflow: "hidden" } }, svgSample()),
    ),

    sample("Modal and toast", "modal(title, body, {wide})  toast(text, 'good' | 'bad' | 'note')",
      row(
        button("Open a sheet", () => { modal("Form 12-C", h("div", facts([["Department", "Drawing Office"], ["Signed", "in ink"]]), row(button("File it", () => toast("Filed.", "good"), { tone: "go" })))); }),
        button("Note toast", () => toast("The 14.00 whistle has gone.")),
        button("Good toast", () => toast("Line 9 held, 14 s.", "good")),
        button("Bad toast", () => toast("Short 6 charge. The bank holds 3.", "bad")),
      ),
    ),
    para(h("span.muted", `Money is written ${fmt.credits(1234)}; odds ${fmt.odds(0.62)} and ${fmt.odds(0.25)}; shares ${fmt.pct(0.42)}.`)),
  );
}

function svgSample(): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag: string, attrs: Record<string, string | number>, text?: string): SVGElement => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text) e.textContent = text;
    return e;
  };
  const svg = s("svg", { viewBox: "0 0 720 150", role: "img", "aria-label": "Sample drawing in the book's mock-up classes" }) as SVGSVGElement;
  svg.append(
    s("rect", { class: "m-bg", x: 0, y: 0, width: 720, height: 150 }),
    s("text", { class: "t-h", x: 14, y: 26 }, "LEVEL 5 | PLAN"), s("text", { class: "t-dim", x: 200, y: 25 }, "tide rising | 7/12 charted"),
    s("rect", { class: "m-paper s-ink", x: 20, y: 44, width: 80, height: 36 }), s("text", { class: "t", x: 38, y: 66 }, "cage"),
    s("rect", { class: "m-paper s-ink", x: 130, y: 44, width: 96, height: 36 }), s("text", { class: "t", x: 142, y: 66 }, "pump room"),
    s("rect", { class: "m-hi s-ink", x: 256, y: 44, width: 80, height: 36 }), s("text", { class: "t-lamp", x: 281, y: 66 }, "YOU"),
    s("rect", { class: "m-none s-dim s-dash", x: 366, y: 44, width: 80, height: 36 }), s("text", { class: "t-dim", x: 402, y: 66 }, "?"),
    s("line", { class: "s-ink", x1: 100, y1: 62, x2: 130, y2: 62 }), s("line", { class: "s-ink", x1: 226, y1: 62, x2: 256, y2: 62 }),
    s("line", { class: "s-dim s-dash", x1: 336, y1: 62, x2: 366, y2: 62 }),
    s("rect", { class: "m-dark", x: 470, y: 40, width: 236, height: 46, rx: 4 }),
    s("text", { class: "t-term-hi", x: 480, y: 58 }, "CAB"), s("text", { class: "t-term", x: 514, y: 58 }, "cells 11/18 | plate 3/3"),
    s("text", { class: "t-term-hi", x: 480, y: 77 }, "UNSENT"), s("text", { class: "t-term-dim", x: 536, y: 77 }, "chart: 4 chambers"),
    s("rect", { class: "m-en", x: 20, y: 104, width: 14, height: 14 }), s("text", { class: "t", x: 40, y: 116 }, "Branch 07"),
    s("rect", { class: "m-sig", x: 130, y: 104, width: 14, height: 14 }), s("text", { class: "t-sig", x: 150, y: 116 }, "stray: CLINKER"),
    s("text", { x: 300, y: 116 }, "plain svg text with no class"),
  );
  return svg;
}
