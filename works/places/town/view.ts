/**
 * The town's screen: the wall first, then the scheme, the train, the meeting hall, the chest and your house.
 * DOM only. Every rule lives in rules.ts.
 */
import { EV } from "../../core/keys";
import { GOODS, HOLD, SHIFTS_PER_ERA, possessive, type Ctx, type Good } from "../../core/types";
import { bar, button, facts, fold, h, modal, note, panel, para, screen, table, tag, toast } from "../../ui/kit";
import {
  BYLAW_BY_KEY, CHAIR_DOES, CHAIR_NAME, CHARTERS, CHARTER_BY_KEY, COURSE_BILL, POSTING, PRIZE_BY_KEY, ROOMS, SCHEMES, SCHEME_BY_KEY, STREET_COLOURS, CHEST_COLOUR, T, WORKS, WORK_BY_KEY,
  type ChairKey, type Scheme, type SchemeDef,
} from "./model";
import {
  HATCH, available, bayLabel, bondValue, bondsAt, built, buyHatch, buyWork, bylawStreets, bylawTieWords, clerkPick, crewName, current, demo, filledCount, fitRoom, gate, giveOrder, goodName,
  hatchOpen, isOpen, lend, nameOf, nextMeeting, openSlots, orderAmount, orderFull, orderOptions, orderRoom, owed, pickPrize, playerLoad, playerPlace, postBounty,
  raiseCharter, slotCount, stand, stillNeeds, streetIdx, subscribe, subscribeCrates, subscribed, tally, town, trainPays, trainTerms, vote, voteBylaw, whenShort,
  plural, qty, whoOf, agenda, demoWallDone, monumentCourses, placeMonument, stampArticles, march, monumentOpen,
  townOffer, postTown, charterFee, openWeek, weekOpen, boutsOnGround, wallRoom, wallRefusal, rollLines, footingsRoom, layFootings, footGoods, giveMonument, charterRoom, trainRoom, waitsOnLamps, chairsOpen,
  clerkMayPick, drawLeft, whenIn, occupiedStreets, roomsOf, roomWant, WANT, opensAt, weekBook, shelfLabel, layCourse,
} from "./rules";
import { fileStatus } from "../offices/night";
import { colourOf, drawPlaque, drawSchemeGrid, drawWall, svg } from "./wall";

const TABS: [string, string][] = [["scheme", "The scheme"], ["train", "The train"], ["hall", "The meeting hall"], ["chest", "The chest and bonds"], ["house", "Your house"]];

const CSS = `
.tw-wall { width: 100%; height: auto; display: block; background: linear-gradient(#10211c, #152b24); border: 1px solid var(--line); border-radius: 6px; margin: 0 0 10px; }
.tw-wall text, .tw-grid text, .tw-street text { font-family: var(--mono); }
.tw-wallscroll { overflow-x: auto; max-width: 100%; }
@media (max-width: 700px) { .tw-wall { min-width: 820px; } }
.tw-h { font-size: 15px; fill: var(--ink); letter-spacing: .08em; }
.tw-dim { font-size: 11px; fill: var(--dim); letter-spacing: .06em; }
.tw-small { font-size: 9px; }
.tw-plot { font-size: 9px; fill: #6f8579; letter-spacing: .08em; }
.tw-board { font-size: 10.5px; fill: #201a05; letter-spacing: .05em; }
.tw-name { font-size: 9.5px; fill: #efe9d6; letter-spacing: .06em; }
.tw-plate { font-size: 8.5px; fill: #1d2a25; }
.tw-click { cursor: pointer; }
.tw-click:hover rect, .tw-click:hover polygon { filter: brightness(1.15); }
.tw-grid { width: 100%; height: auto; display: block; margin: 4px 0 8px; }
.tw-slot-on { font-size: 9px; fill: #1d2a25; } .tw-slot-open { font-size: 9px; fill: var(--ink); } .tw-slot-off { font-size: 9px; fill: #4f6a5e; }
.tw-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 4px 0 12px; }
.tw-tabs .btn.on { background: var(--bg); border-color: var(--ink); color: var(--amber); }
.tw-legend { display: flex; gap: 14px; flex-wrap: wrap; font: 12px var(--mono); color: var(--dim); margin: -4px 0 10px; }
.tw-sw { display: inline-block; width: 11px; height: 11px; margin-right: 5px; vertical-align: -1px; border-radius: 2px; }
.tw-street { width: 100%; height: auto; display: block; background: #14271f; border: 1px solid var(--line); border-radius: 6px; margin-bottom: 10px; }
.tw-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
.tw-card { border: 1px solid var(--line); border-radius: 5px; padding: 10px; background: var(--bg3); font-size: 13.5px; }
.tw-card b { font-family: var(--mono); }
.tw-mantel li { margin-bottom: 6px; } .tw-mantel .docket { color: var(--dim); font: 12px var(--mono); display: block; }
.tw-plaque { width: 100%; max-width: 640px; height: auto; display: block; margin: 4px auto 10px; filter: drop-shadow(0 2px 3px rgba(0,0,0,.45)); }
.tw-plaques { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 10px; }
.tw-shelf { width: 100%; height: auto; display: block; background: #2a1f19; border: 1px solid var(--line); border-radius: 6px; margin-bottom: 8px; }
.tw-shelf text { font-family: var(--mono); }
.tw-group { font: 11px var(--mono); color: var(--amber); letter-spacing: .08em; margin: 10px 0 4px; text-transform: uppercase; }
`;

export function mountTown(el: HTMLElement, ctx: Ctx, sub?: string): void {
  let tab = sub && TABS.some(([k]) => k === sub) ? sub : "scheme";
  // "#town/demo" sets up a mid-era town once; "#town/demo-hall" and the like open it on a tab.
  // The demo hands out crates and articles: only on an unsaved ?fresh visit (screenshots), never in a saved game.
  if (sub?.startsWith("demo") && /[?&]fresh/.test(location.search)) {
    // The first time, set it up and redraw the whole page so the strip and the docket see it too.
    if (sub === "demo-monument" && !town(ctx).monument) { demoWallDone(ctx); ctx.redraw(); return; }
    if (sub !== "demo-monument" && demo(ctx)) { ctx.redraw(); return; }
    const t = sub.split("-")[1];
    tab = t && TABS.some(([k]) => k === t) ? t : "scheme";
  }
  const s = town(ctx);
  el.append(h("style", CSS));
  const nc = ctx.newcomer();
  const o = s.orders.filter((x) => x.leaves > ctx.state.clock.shift).sort((a, b) => a.leaves - b.leaves)[0];
  el.append(
    h("h2", "The town"),
    note(nc
      ? `${ctx.state.town.name}.${o ? ` The ${o.label} train leaves ${whenShort(ctx, o.leaves)}.` : ""} Town business costs no charge.`
      : `${ctx.state.town.name}. Chest ${ctx.state.town.chest} cr. Next town meeting ${whenShort(ctx, nextMeeting(ctx))}.${o ? ` The ${o.label} train leaves ${whenShort(ctx, o.leaves)}.` : ""} Town business costs no charge.`),
  );
  const up = s.schemes.filter((x) => x.toppedOut !== undefined);
  {
    const plates = up.filter((x) => x.topHolder === "you").length, starsN = up.filter((x) => x.lastBy === "you").length, chose = s.schemes.filter((x) => x.chosenBy === "you").length;
    const yours = [plates ? `your name plate on ${plates}` : "", starsN ? `your star on ${starsN}` : "", chose ? `${chose} chosen by you as Clerk` : ""].filter(Boolean).join(", ");
    if (!nc) el.append(note(`The wall: ${up.length} of ${SCHEMES.length} schemes stand${yours ? ` (${yours})` : ""}. ${s.monument && march(ctx) && up.length < SCHEMES.length
      ? `Schemes are stopped while the Company is up from the gate, and the monument course is open to the last whistle: ${plural(monumentCourses(s), "course")}, ${plural(s.monument.total, "crate")}, ${plural(s.monument.week === ctx.week() ? s.monument.weekCrates : 0, "crate")} this week.`
      : s.monument && up.length === SCHEMES.length
      ? `The wall is finished and the works go on at the monument: ${plural(monumentCourses(s), "course")}, ${plural(s.monument.total, "crate")}, ${plural(s.monument.week === ctx.week() ? s.monument.weekCrates : 0, "crate")} this week.`
      : `Each scheme is cut to the town's hands on Monday, a share each. When the last scheme tops out the town builds its monument, which takes any crate and has no fixed size.`}`));
  }
  const wall = h("div.tw-wallscroll", drawWall(ctx, {
    built: (sc) => plaque(ctx, sc),
    scaffold: () => ctx.go("town", "scheme"),
    plot: (def) => toast(`Plot for the ${def.name}, ${def.width} bays. ${def.effect}`),
  }));
  const legend = h("div.tw-legend", ctx.state.crews.map((c, i) => h("span", h("span.tw-sw", { style: { background: STREET_COLOURS[i] ?? CHEST_COLOUR } }), `${c.name}, ${ctx.state.town.streets[i] ?? ""}${c.isPlayers ? " (yours)" : ""}`)),
    h("span", h("span.tw-sw", { style: { background: CHEST_COLOUR } }), "the chest's commission"),
    h("span", h("span.tw-sw", { style: { background: "transparent", outline: "2px solid #fff" } }), "your crates"));
  // A newcomer's first days (R6): the town shows what they can act on, and the rest is one closed row each.
  if (nc) el.append(fold(`The wall: ${up.length} of ${SCHEMES.length} schemes stand`, [wall, legend]));
  else el.append(wall, legend);
  const tabBtn = ([k, label]: [string, string]) => {
    const b = button(label, () => ctx.go("town", k));
    if (k === tab) b.classList.add("on");
    return b;
  };
  if (nc) {
    const near = TABS.filter(([k]) => k === "scheme" || k === "train" || k === "house");
    const far = TABS.filter(([k]) => k === "hall" || k === "chest");
    el.append(h("div.tw-tabs", near.map(tabBtn)), tab === "hall" || tab === "chest" ? h("div.tw-tabs", far.map(tabBtn)) : fold("Town business", h("div.tw-tabs", far.map(tabBtn))));
  } else el.append(h("div.tw-tabs", TABS.map(tabBtn)));
  const body = h("div");
  el.append(body);
  if (tab === "scheme") schemeTab(body, ctx);
  else if (tab === "train") trainTab(body, ctx);
  else if (tab === "hall") hallTab(body, ctx);
  else if (tab === "chest") chestTab(body, ctx);
  else houseTab(body, ctx);
}

const done = (ctx: Ctx, err: string | null, ok?: string) => { if (err) toast(err, "bad"); else { if (ok) toast(ok, "good"); ctx.redraw(); } };
/**
 * The pin (R1b): the one thing the person is working toward. Goals keeps it and gives it a row on every day sheet. A
 * pinned want's button takes the pin down.
 */
function pinButton(ctx: Ctx, id: string, what: string): HTMLElement {
  const on = ctx.pinOf("you") === id;
  return button(on ? "Pinned" : "Pin", () => { ctx.emit(EV.pin, { who: "you", id: on ? "" : id }); toast(on ? `${what}: taken down.` : `${what}: pinned. Your day sheet carries a row for it.`, "good"); ctx.redraw(); },
    { tone: on ? "go" : "plain", title: on ? "Your pin. Press to take it down." : "Pin this as the one thing you are working toward. One pin at a time." });
}
/** A newcomer's closed row (R6), or the children as they are once the first days are over. */
const foldIf = (nc: boolean, title: string, children: (HTMLElement | null)[]): HTMLElement[] => (nc ? [fold(title, children)] : children.filter((x): x is HTMLElement => !!x));
const storeLine = (ctx: Ctx) => {
  const st = ctx.state.player.store;
  const has = GOODS.filter((g) => (st[g] ?? 0) > 0).map((g) => qty(st[g] ?? 0, g));
  return has.length ? has.join(", ") : "nothing";
};

/**
 * The person's next three boxes, with the town's offer in each one open: a hold carried home from the gate at that
 * whistle (visit.md). A box already holding a posting says what it holds; a machine does one job a shift.
 */
function carryRow(ctx: Ctx, prefer: "train" | "wall" = "wall"): HTMLElement {
  const offer = townOffer(ctx, "you", prefer);
  const base = (ctx.state.clock.era - 1) * SHIFTS_PER_ERA;
  const at = (x: number) => whenShort(ctx, x - base).replace(/, Week \d+$/, "");
  return h("div",
    note(offer ? `THE TOWN. ${offer.text}` : "The town wants nothing a hold of yours would carry just now."),
    h("div.row", ctx.boxes().map((x) => {
      const p = ctx.posting("you", x);
      if (p) return tag(`${at(x)}: ${p.label}`, p.by === "town" ? "good" : "dim");
      // Each box has its own offer: a train that has left by that whistle is not offered for it.
      const o = townOffer(ctx, "you", prefer, x);
      if (!o) return tag(`${at(x)}: open`, "dim");
      const train = o.for === "train";
      return button(train ? `Load ${HOLD} ${goodName(o.good)} on the train at ${at(x)}` : `Carry ${HOLD} ${goodName(o.good)} home at ${at(x)}`,
        () => done(ctx, postTown(ctx, "you", x, o.good, o.for, undefined, o.cost), `Posted for ${at(x)}: ${HOLD} ${goodName(o.good)} from the gate${train ? " to the train" : ""}, ${o.cost} cr out at the whistle.`),
        { disabled: ctx.state.player.credits < o.cost, title: `The machine's job for that shift. ${o.cost} cr is laid out at the gate when it is settled.` });
    })));
}

/** The plaque screwed beside the door of a scheme that stands: every hand that placed a crate, in order of shares. */
export function schemePlaque(ctx: Ctx, sc: Scheme): SVGElement {
  const def = SCHEME_BY_KEY[sc.key]!;
  const hands = Object.keys(sc.crates).filter((w) => w !== "chest").sort((a, b) => (sc.shares[b] ?? 0) - (sc.shares[a] ?? 0) || (sc.crates[b] ?? 0) - (sc.crates[a] ?? 0));
  const chest = sc.crates.chest ?? 0;
  return drawPlaque({
    heading: `The ${def.name}`,
    lines: [
      `Scheme ${sc.no} of the wall, ${bayLabel(sc.key)}`,
      `Raised by the residents of ${ctx.state.town.name}${sc.toppedOut !== undefined ? `, topped out ${whenShort(ctx, sc.toppedOut)}${sc.era ? `, Era ${sc.era}` : ""}` : ""}`,
      sc.chosenBy === "lot" ? "The scheme drawn by lot" : `Chosen by the Clerk of Works, ${nameOf(ctx, sc.chosenBy)}`,
    ],
    names: hands.map((w) => ({ name: nameOf(ctx, w), n: String(sc.shares[w] ?? 0), you: w === "you", star: w === sc.lastBy })),
    foot: `${sc.lastBy && sc.lastBy !== "chest" ? `★ the last crate, ${nameOf(ctx, sc.lastBy)}. ` : ""}Holdings beside each name${chest ? `. ${plural(chest, "crate")} from the town's chest` : ""}`,
  });
}

function plaque(ctx: Ctx, sc: Scheme): void {
  const def = SCHEME_BY_KEY[sc.key]!;
  const total = Object.values(sc.shares).reduce((a, b) => a + b, 0);
  const rows = Object.entries(sc.shares).sort((a, b) => b[1] - a[1]).map(([who, n]) => [whoOf(ctx, who), crewName(ctx, who), String(sc.crates[who] ?? 0), String(sc.bonds[who] ?? 0), String(n), `${Math.round((100 * n) / Math.max(1, total))}%`]);
  const mine = sc.crates.you ?? 0;
  modal(`${def.name} | Scheme ${sc.no}`, h("div",
    schemePlaque(ctx, sc),
    para(mine ? `Your name is on it: ${plural(mine, "crate")}, a holding of ${sc.shares.you ?? 0}${sc.topHolder === "you" ? ", and the name plate for the largest holding" : ""}${sc.lastBy === "you" ? ", and the star for the last crate" : ""}.` : "Your name is not on this plaque. A name is cut for every hand that placed a crate."),
    facts([
      ["Standing", def.effect],
      ["Takings", def.takings ? `${def.takings} cr a week, three quarters to holders. Paid so far ${sc.paid} cr.` : "none: a public work"],
      ["Name plate", `${whoOf(ctx, sc.topHolder)}, the largest holding: ${sc.topHolder ? sc.shares[sc.topHolder] ?? 0 : 0} of ${total}`],
    ]),
    table(["Holder", "Street", "Crates", "Bonds", "Holding", "Of all"], rows.slice(0, 16)),
  ), { wide: true });
}

// ---------------------------------------------------------------- the scheme

function schemeTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const marching = march(ctx);
  const sc = marching ? undefined : current(s);
  if (!sc) {
    const stopped = marching ? current(s) : undefined;
    if (stopped) el.append(note(`The Company is up from the gate. The ${SCHEME_BY_KEY[stopped.key]!.name} stands at ${filledCount(stopped)} of ${slotCount(stopped)} crates until the new era, and its places take nothing until then. What is in your store at the last whistle goes back to the Company; what is in the monument stays.`));
    if (clerkMayPick(ctx)) {
      const left = drawLeft(s);
      const lot = s.named?.by === "lot" ? SCHEME_BY_KEY[s.named.key]!.name : null;
      el.append(panel("You are Clerk of Works: pick the next scheme",
        para(lot
          ? `The lot drew the ${lot} before the chair was yours. Name it or another of the ${left.length} by ${whenShort(ctx, opensAt(ctx))}, when its scaffold goes up; if you name none, the lot's draw stands.`
          : `${left.length === s.draw.length ? "Three schemes are drawn" : `The builders struck your first choice. ${left.length} are left`}. The lot picks at ${whenShort(ctx, opensAt(ctx))} if you do not.`),
        h("div.tw-cards", left.map((k) => schemeCard(ctx, SCHEME_BY_KEY[k]!, button("Choose", () => done(ctx, clerkPick(ctx, k), `You name the ${SCHEME_BY_KEY[k]!.name}. Its scaffold goes up ${whenShort(ctx, opensAt(ctx))}.`), { tone: "go" })))),
      ));
      if (!monumentOpen(ctx)) el.append(footingsPanel(ctx));
    } else if (s.monument && monumentOpen(ctx)) {
      const m = s.monument;
      const st = ctx.state.player.store;
      const has = GOODS.filter((g) => (st[g] ?? 0) > 0);
      el.append(panel(`The monument | course ${monumentCourses(s)} | ${m.total} crates`,
        screen([
          `STANDS    ${plural(monumentCourses(s), "course")} of ${T.course} crates. ${T.course - (m.total % T.course)} to the next course.`,
          `TAKES     any crate of any good. It has no fixed size, and it is never finished.`,
          `EARNS     no holding and no dividend. Your name on the plaque, and the Register for the crate that closes a course.`,
          `THIS WEEK ${plural(m.week === ctx.week() ? m.weekCrates : 0, "crate")} placed. Yours in all: ${m.crates.you ?? 0}.`,
          `ON HAND   ${storeLine(ctx)}`,
        ], { title: marching ? "The monument course: open until the Audit" : "Every bay on the wall is built" }),
        h("div.row", has.length ? has.flatMap((g) => [
          button(`Put in ${qty(1, g)}`, () => done(ctx, placeMonument(ctx, "you", g, 1)), { tone: "go" }),
          (st[g] ?? 0) > 1 ? button(`All ${st[g]} ${goodName(g)}`, () => done(ctx, placeMonument(ctx, "you", g, st[g] ?? 0))) : null,
        ]) : [note("Your store is empty. Crates reach it by a posting: a hold carried home from the gate for the town, or off your crew's dock.")]),
        monumentPlaque(ctx),
      ));
    } else el.append(footingsPanel(ctx));
    listPanel(el, ctx);
    recent(el, ctx);
    return;
  }
  const def = SCHEME_BY_KEY[sc.key]!;
  const store = ctx.state.player.store;
  const left = slotCount(sc) - filledCount(sc);
  const describe = (r: number, i: number) => {
    const slot = sc.rows[r]!.slots[i]!;
    if (slot.by === "you") return `${goodName(slot.g)}: your crate`;
    if (slot.by) return `${goodName(slot.g)}: placed by ${nameOf(ctx, slot.by)}${slot.by !== "chest" ? `, ${crewName(ctx, slot.by)}` : ""}`;
    if (!isOpen(sc, r, i)) return `${goodName(slot.g)}: opens when the slot beneath is filled`;
    const b = bondsAt(ctx, sc, r, i, "you");
    return `${goodName(slot.g)}: open. ${b.length ? `Bonds with ${[...new Set(b.map((x) => crewName(ctx, x)))].join(" and ")}` : "No bonds here"}${(store[slot.g] ?? 0) ? ". Press to put in a crate." : `. You have no ${goodName(slot.g)}.`}`;
  };
  const can = (r: number, i: number) => isOpen(sc, r, i) && (store[sc.rows[r]!.slots[i]!.g] ?? 0) > 0;
  const place = (g: Good, n: number, at?: { r: number; i: number }) => {
    const res = playerPlace(ctx, g, n, at);
    if (!res.ok) { toast(res.why, "bad"); return; }
    const bonds = [...new Set(res.bonds.map((x) => nameOf(ctx, x)))];
    toast(`${res.crates} crate${res.crates > 1 ? "s" : ""} of ${goodName(g)}: ${res.shares} on your holding${bonds.length ? `, bonds with ${bonds.join(", ")}` : ""}${res.last ? ". You placed the last crate: the star is yours" : ""}.`, "good");
    ctx.redraw();
  };
  const open = openSlots(sc);
  const openBy = (row: number) => tally(open.filter((o) => o.r === row).map((o) => sc.rows[o.r]!.slots[o.i]!.g));
  const fits = GOODS.filter((g) => (store[g] ?? 0) > 0 && openSlots(sc, g).length);
  const room = wallRoom(ctx, "you");
  const nc = ctx.newcomer();
  const earns = [
    `EARNS     a holding of 1 a crate; ${bondValue(s) === 2 ? "two" : "one"} more each for you and your neighbour when it sits`,
    `          beside or on a crate from another street. The last crate takes the star and no holding.`,
  ];
  el.append(panel(`${def.name} | Scheme ${sc.no} | ${filledCount(sc)}/${slotCount(sc)} crates`,
    ...foldIf(nc, "The scheme, course by course", [drawSchemeGrid(ctx, sc, (r, i) => place(sc.rows[r]!.slots[i]!.g, 1, { r, i }), can, describe) as unknown as HTMLElement]),
    screen([
      nc
        ? `OPEN      ${tally(open.map((o) => sc.rows[o.r]!.slots[o.i]!.g)) || "nothing"}`
        : `OPEN      ${["Footings", "Frame", "Fit-out"].map((n, r) => openBy(r) ? `${n}: ${openBy(r)}` : "").filter(Boolean).join(".  ") || "nothing"}`,
      `ON HAND   ${storeLine(ctx)}`,
      ...(nc ? [] : earns),
    ]),
    nc ? fold("What a crate on the wall earns", screen(earns)) : null,
    h("div.row", room <= 0 ? [note(wallRefusal(ctx, "you"))] : fits.length ? fits.flatMap((g) => [
      button(`Put in ${goodName(g)}`, () => place(g, 1), { tone: "go", title: "On the open place that makes most bonds" }),
      Math.min(store[g] ?? 0, openSlots(sc, g).length, room) > 1 ? button(`${Math.min(store[g] ?? 0, openSlots(sc, g).length, room)} ${goodName(g)}`, () => place(g, store[g] ?? 0)) : null,
    ]) : [
      note(`Nothing in your store fits an open place. The scheme wants ${tally(open.map((o) => sc.rows[o.r]!.slots[o.i]!.g)) || "nothing yet"}.`),
    ]),
    room > 0 ? carryRow(ctx) : null,
  ));
  const given = weekBook(ctx).wall.you ?? 0;
  el.append(panel("The roll | who builds this week",
    h("div.row", para(h("b", `Your share of the ${def.name}: `), `${Math.min(given, sc.cut?.share ?? 0)} of ${plural(sc.cut?.share ?? 0, "crate")} placed this week.`), pinButton(ctx, WANT.wall, `Your share of the ${def.name}`)),
    screen(rollLines(ctx)),
    note(`A share is held for each hand until Thursday 22.00, and nobody gives more than one before then. From Friday 06.00 any resident may give one share more; nobody gives more than two in a week.${room > 0 ? ` You may place ${plural(room, "crate")} more this week.` : ""}`)));

  const mo = orderNote(ctx, "wall", sc.key);
  const total = Object.values(sc.shares).reduce((a, b) => a + b, 0);
  const holders = Object.entries(sc.shares).sort((a, b) => b[1] - a[1]);
  const mine = sc.shares.you ?? 0;
  // Shares at topping out, guessed from the shares a crate has earned so far.
  const perCrate = filledCount(sc) ? total / filledCount(sc) : 2;
  const est = def.takings ? Math.round((10 * def.takings * T.takingsToHolders) / Math.max(1, total + left * perCrate)) : 0;
  const billGrid = h("div.grid",
    panel("The bill",
      table(["Row", "Needs", "Placed"], sc.rows.map((r) => [r.name + (r.name === "Fit-out" && ctx.mod("town.fitOut", 1) !== 1 ? " (cut)" : ""), tally(r.slots.map((x) => x.g)), `${r.slots.filter((x) => x.by).length}/${r.slots.length}`])),
      facts([
        ["Still wants", tally(Object.entries(stillNeeds(sc)).flatMap(([g, n]) => Array(n).fill(g)))],
        ["Left", `${left} crate${left === 1 ? "" : "s"} to topping out`],
        ["Standing", def.effect],
        ["Takings", def.takings ? `${def.takings} cr a week; ${est ? `about ${est} cr` : "under 1 cr"} a week for every 10 held once it stands` : "none: a public work, no dividend"],
        ["Chosen", sc.chosenBy === "lot" ? "by lot" : `by the Clerk of Works, ${whoOf(ctx, sc.chosenBy)}`],
      ]),
    ),
    panel("The holders",
      para(mine ? `You hold ${mine} of ${total}, from ${plural(sc.crates.you ?? 0, "crate")} and ${plural(sc.bonds.you ?? 0, "bond")}.` : "You have no holding in this scheme yet."),
      holders.length ? table(["Holder", "Street", "Crates", "Bonds", "Holding"], holders.slice(0, 10).map(([who, n]) => [
        h("span", h("span.tw-sw", { style: { background: colourOf(ctx, who) } }), whoOf(ctx, who)), crewName(ctx, who), String(sc.crates[who] ?? 0), String(sc.bonds[who] ?? 0), String(n)])) : note("Nobody has placed a crate."),
      note(s.founded.clerk
        ? `When this scheme tops out, its largest holder takes the Clerk's chair and picks the next scheme from three (the sitting Clerk excepted). ${holders[0] ? (holders[0][0] === "you" ? `You lead with ${mine}.` : `${whoOf(ctx, holders[0][0])} leads with ${holders[0][1]}; you are ${holders[0][1] - mine} behind.`) : ""}`
        : "The next scheme is drawn by lot until the town founds the Clerk of Works. After that the largest holder of each scheme picks the next."),
    ),
  );
  el.append(...foldIf(nc, `The ${possessive(def.name, true)} bill and its holders`, [mo, billGrid]));
  listPanel(el, ctx);
  recent(el, ctx);
}

/** Between topping out and Monday: the next scheme's footings, one share from each resident who has not placed this week. */
function footingsPanel(ctx: Ctx): HTMLElement {
  const s = town(ctx);
  const key = s.named?.key;
  const name = key ? SCHEME_BY_KEY[key]!.name : "next scheme";
  const lays = s.footings?.lays ?? [];
  const room = footingsRoom(ctx, "you");
  const st = ctx.state.player.store;
  const goods = footGoods(s).filter((g) => (st[g] ?? 0) > 0);
  const by: Record<string, number> = {};
  for (const l of lays) by[l.who] = (by[l.who] ?? 0) + l.n;
  return panel(`Footings of the ${name} | ${plural(lays.reduce((a, l) => a + l.n, 0), "crate")} laid`,
    para(`The scheme has topped out, and the ${name} goes up ${whenShort(ctx, opensAt(ctx))}${s.named ? `, named ${s.named.by === "lot" ? "by lot" : s.named.by === "you" ? "by you as Clerk of Works" : `by the Clerk of Works, ${nameOf(ctx, s.named.by)}`}` : ""}. Until then a resident who has not placed this week may lay one share as its footings, under their name on its roll. Nobody who comes to build is turned away.`),
    Object.keys(by).length ? table(["Laid by", "Crates"], Object.entries(by).map(([w, n]) => [whoOf(ctx, w), String(n)])) : note("No footings laid yet."),
    room > 0
      ? h("div", note(`Your share of the footings: ${plural(room, "crate")} of ${footGoods(s).map(goodName).join(" or ")}.`),
        h("div.row", goods.length ? goods.map((g) => button(`Lay ${qty(Math.min(room, st[g] ?? 0), g)}`, () => done(ctx, layFootings(ctx, "you", g, room), "Laid as footings, under your name."), { tone: "go" })) : [note("Nothing in your store fits the footings.")]),
        carryRow(ctx))
      : note(lays.some((l) => l.who === "you") ? "Your share of the footings is laid." : "You have placed this week, so the footings are for the others."),
  );
}

/** The monument's list, open all era: credits for height, under the giver's name. */
function listPanel(el: HTMLElement, ctx: Ctx): void {
  const m = town(ctx).monument;
  const worth = POSTING.crateWorth;
  const listed = Object.entries(m?.listed ?? {}).sort((a, b) => b[1] - a[1]);
  const credits = ctx.state.player.credits;
  const total = m?.total ?? 0;
  const toClose = T.course - (total % T.course);
  const mine = m?.rising?.you ?? 0;
  const bill = Object.entries(COURSE_BILL.goods).map(([g, n]) => `${n} ${goodName(g as Good)}`).join(", ");
  const store = ctx.state.player.store;
  const canLay = Object.entries(COURSE_BILL.goods).every(([g, n]) => (store[g as Good] ?? 0) >= (n ?? 0)) && credits >= COURSE_BILL.credits;
  const p = panel("The monument's list",
    para(`Open all era. ${worth} cr is a crate's worth of height on the monument, ${worth * T.course} cr a course, under the giver's name. What is left in a purse at the Audit is cancelled; what is on the list stands.`),
    h("div.row", para(h("b", `Course ${Math.floor(total / T.course) + 1}: `), `${T.course - toClose} of ${T.course} crates' worth given, ${toClose * worth} cr to close it.${mine ? ` Yours in it: ${mine}.` : ""}`)),
    h("div.row", [1, 5, T.course].map((n) => button(`Give ${n * worth} cr`, () => done(ctx, giveMonument(ctx, "you", n * worth), `${n * worth} cr on the monument's list, under your name.`), { disabled: credits < n * worth }))),
    h("div.row", para(h("b", "A course of your own: "), `${bill} and ${COURSE_BILL.credits} cr lay a whole course under your name.`),
      button("Lay a course", () => done(ctx, layCourse(ctx, "you"), "A course laid under your name."), { tone: "go", disabled: !canLay }),
      pinButton(ctx, WANT.monument, "A course of the monument")),
    listed.length ? table(["Giver", "Given"], listed.slice(0, 10).map(([w, n]) => [whoOf(ctx, w), `${n} cr`])) : note("Nobody has given to the list this era."),
  );
  el.append(...foldIf(ctx.newcomer(), "The list for the last building", [p]));
}

/** The monument's plaque, cut in stone: every hand that put a crate in it, most first. */
function monumentPlaque(ctx: Ctx): SVGElement {
  const m = town(ctx).monument;
  const hands = Object.entries(m?.crates ?? {}).sort((a, b) => b[1] - a[1]);
  return drawPlaque({
    tone: "stone",
    heading: `The monument of ${ctx.state.town.name}`,
    lines: [`${plural(monumentCourses(town(ctx)), "course")}, ${plural(m?.total ?? 0, "crate")}`, ...(m?.eras.length ? [m.eras.slice(-3).map((e) => `Era ${e.era}: ${e.crates} crates, ${e.hands} hands`).join(". ")] : []), "Built of what the Company would have taken at the gates"],
    names: hands.slice(0, 36).map(([w, n]) => ({ name: nameOf(ctx, w), n: String(n), you: w === "you" })),
    foot: hands.length > 36 ? `and ${hands.length - 36} more hands. Crates beside each name` : "Crates beside each name",
  });
}

/** The Mayor's order, where it pays: on the scheme it names, or at the sidings. */
function orderNote(ctx: Ctx, kind: "wall" | "train", target: string): HTMLElement | null {
  const o = town(ctx).mayorOrder;
  if (!o || o.kind !== kind || o.target !== target || o.week !== ctx.week() || o.era !== ctx.state.clock.era || o.spent >= o.amount) return null;
  const mine = o.crewId === ctx.state.player.crewId;
  return panel("The Mayor's order",
    para(`${whoOf(ctx, o.by)} has ordered ${o.rate} cr from the chest for every crate of ${goodName(o.good!)} ${kind === "wall" ? "placed on this scheme" : "loaded on the Friday train"} this week. ${o.amount - o.spent} cr of ${o.amount} cr is left. ${mine ? "Your crew is the Mayor's own and is paid nothing from it." : "It is paid to you as you place or load."}`),
    note(`Reason given: ${o.reason}`));
}

function schemeCard(ctx: Ctx, def: SchemeDef, action?: HTMLElement): HTMLElement {
  return h("div.tw-card", h("b", def.name), h("div.note", `${def.width} bays, ${def.width * 8 + Math.round(def.width * 4 * ctx.mod("town.fitOut", 1))} crates`),
    para(def.effect), note(def.takings ? `Takings ${def.takings} cr a week.` : "No takings."), action ?? null);
}

function recent(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const standing = s.schemes.filter((x) => x.toppedOut !== undefined).reverse();
  if (!standing.length) return;
  el.append(...foldIf(ctx.newcomer(), `Standing on the wall: ${plural(standing.length, "scheme")}`, [panel("Standing on the wall",
    table(["Scheme", "Topped out", "Chosen", "Star", "Name plate (largest holding)", "Your holding", "Standing"], standing.map((sc) => {
      const def = SCHEME_BY_KEY[sc.key]!;
      const tot = Object.values(sc.shares).reduce((a, b) => a + b, 0);
      return [button(def.name, () => plaque(ctx, sc)), whenIn(ctx, sc.toppedOut ?? 0, sc.era), sc.chosenBy === "lot" ? "by lot" : whoOf(ctx, sc.chosenBy), whoOf(ctx, sc.lastBy),
        sc.topHolder === "you" ? tag("your name plate", "good") : whoOf(ctx, sc.topHolder), `${sc.shares.you ?? 0} of ${tot}`, def.effect];
    })),
  )]));
}

// ---------------------------------------------------------------- the train

function trainTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const nc = ctx.newcomer();
  const now = ctx.state.clock.shift;
  const store = ctx.state.player.store;
  const live = s.orders.filter((o) => o.leaves > now).sort((a, b) => a.leaves - b.leaves);
  if (!live.length) el.append(panel("The sidings", para("No export order is posted. The Despatch Office posts the next on Monday at 06.00.")));
  for (const o of live) {
    const mo = orderNote(ctx, "train", o.id);
    if (mo) el.append(mo);
    const loaded = o.goods.reduce((a, x) => a + x.loaded, 0), need = o.goods.reduce((a, x) => a + x.need, 0);
    const mineBy = o.loaders.you ?? {};
    const mineN = Object.values(mineBy).reduce<number>((a, b) => a + (b ?? 0), 0);
    const valueAt = (full: boolean) => Object.entries(mineBy).reduce((a, [g, n]) => a + (n ?? 0) * trainPays(ctx, g as Good, full), 0);
    el.append(panel(`The ${o.label} train | leaves ${whenShort(ctx, o.leaves)} | ${loaded}/${need} crates`,
      table(["Good", "Loaded", "Full pays", "Short pays", "On hand", ""], o.goods.map((x) => [
        goodName(x.g), bar(x.loaded, x.need), `${trainPays(ctx, x.g, true)} cr a crate`, `${trainPays(ctx, x.g, false)} cr`, String(store[x.g] ?? 0),
        h("span", button("Load 1", () => done(ctx, playerLoad(ctx, o.id, x.g, 1)), { disabled: !(store[x.g] ?? 0) || !orderRoom(o, x.g) }),
          " ", button("Load all", () => done(ctx, playerLoad(ctx, o.id, x.g, store[x.g] ?? 0)), { tone: "go", disabled: !(store[x.g] ?? 0) || !orderRoom(o, x.g) })),
      ])),
      para(orderFull(o) ? "The order is full. Every loader is paid at the full rate when the train leaves." :
        `If the order is full at the whistle every loader is paid ${trainTerms(ctx, o.goods[0]!.g)}, and the chest is paid a tenth of the load's gate value on top. If it is short, loaders are paid four fifths of the gate price.`),
      para(mineN ? `You have loaded ${plural(mineN, "crate")}: ${valueAt(true)} cr if it leaves full, ${valueAt(false)} cr if short.` : "You have loaded nothing on this train."),
      h("div.row", note(`Cut for ${plural(o.hands ?? 0, "hand")}: ${plural(o.share ?? 0, "crate")} a share. One share each until Thursday 22.00, a second from Friday 06.00. ${trainRoom(ctx, o, "you") ? `You may load ${plural(trainRoom(ctx, o, "you"), "crate")} more.` : "Your shares on this train are given."}`),
        o === live[0] ? pinButton(ctx, WANT.train, `Your share of the ${o.label} train`) : null),
      o === live[0] && trainRoom(ctx, o, "you") ? carryRow(ctx, "train") : null,
      ...foldIf(nc, "Manifest by street", [h("div",
        h("h4", "Manifest by street"),
        table(["Street", ...o.goods.map((x) => goodName(x.g)), "Loaders"], ctx.state.crews.map((c) => {
          const i = ctx.state.town.streets.indexOf(ctx.state.residents.find((r) => r.crewId === c.id)?.street ?? "");
          const ids = Object.keys(o.loaders).filter((w) => ctx.resident(w)?.crewId === c.id);
          return [h("span", h("span.tw-sw", { style: { background: STREET_COLOURS[i] ?? CHEST_COLOUR } }), ctx.state.town.streets[i] ?? c.name),
            ...o.goods.map((x) => String(ids.reduce((a, w) => a + (o.loaders[w]?.[x.g] ?? 0), 0))), ids.map((w) => whoOf(ctx, w)).join(", ")];
        })))]),
    ));
  }
  if (hatchOpen(ctx)) {
    el.append(...foldIf(nc, "The Stores hatch", [panel("The Stores hatch",
      para("The conveyor runs to the gate, and the Stores have opened a hatch by the sidings. It takes brass only."),
      table(["Item", "Price", ""], HATCH.map((x) => [h("span", h("b", x.name), h("div.note", x.piece.rule)), `${x.price} brass`,
        button("Buy", () => done(ctx, buyHatch(ctx, x.key), `${x.name} issued to your kit.`), { disabled: (ctx.state.player.brass ?? 0) < x.price })])),
    )]));
  }
  if (s.trains.length) {
    // A train keeps the era it left in: the new era's page does not relabel the last era's trains.
    el.append(...foldIf(nc, "Trains gone", [panel("Trains gone",
      table(["Left", "Train", "Crates", "Paid", "Most loaded"], [...s.trains].reverse().slice(0, 10).map((t) => [whenIn(ctx, t.shift, t.era ?? ctx.state.clock.era), h("span", `${t.label} `, t.full ? tag("full", "good") : tag("short", "bad")), `${t.loaded}/${t.need}`, `${t.paid} cr`, whoOf(ctx, t.top)])),
    )]));
  }
}

// ---------------------------------------------------------------- the meeting hall

function hallTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const meet = nextMeeting(ctx);
  const store = ctx.state.player.store;
  const c = s.charter;
  const nc = ctx.newcomer();
  el.append(...foldIf(nc, "The agenda and the last meeting", [h("div.grid",
    panel(`Agenda | town meeting, ${whenShort(ctx, meet)}`,
      h("ol", agenda(ctx).map((x) => h("li", x))),
      note("The meeting is resolved at its whistle. What is on the list then is what passes.")),
    panel("The last meeting",
      s.lastMeeting ? h("div", note(whenIn(ctx, s.lastMeeting.shift, s.lastMeeting.era)), h("ol", s.lastMeeting.lines.map((x) => h("li", x)))) : note("The town has not met yet.")),
  )]));
  if (c) {
    const def = CHARTER_BY_KEY[c.what];
    const got = subscribed(c);
    const subs = Object.entries(c.subs).sort((a, b) => b[1] - a[1]);
    const room = charterRoom(ctx, "you");
    const share = c.share ?? c.fee;
    const third = Math.ceil(c.fee / 3);
    el.append(panel(`Charter on the table: ${def.name}`,
      screen([
        `CHARTER   ${def.name}, raised by ${whoOf(ctx, c.raisedBy)} ${ctx.when(c.raised)}`,
        `GIVES     ${def.gives}`,
        `FEE       ${c.fee} cr by subscription, paid to the Company for good. Planned at ${c.plan ?? c.fee} cr, cut for ${plural(c.hands ?? 24, "lamp")} lit`,
        `SHARE     ${share} cr. Two shares a week from one resident, and never more than a third of the fee, ${third} cr`,
        `CLOSES    at the town meeting, ${whenShort(ctx, meet)}. Short of the fee, every subscription is handed back.`,
      ]),
      bar(Math.min(got, c.fee), c.fee, `${got}/${c.fee} cr subscribed`),
      h("div.row", para(h("b", "Your share: "), `${Math.min(c.subs.you ?? 0, share)} of ${share} cr given.`), pinButton(ctx, WANT.charter, `A share of the charter for ${def.name}`)),
      h("div.row", room > 0 ? [
        button(`Subscribe a share, ${Math.min(share, room)} cr`, () => done(ctx, subscribe(ctx, "you", share), `Subscribed ${Math.min(share, room)} cr.`), { tone: "go", disabled: ctx.state.player.credits < Math.min(share, room) }),
        ...GOODS.filter((g) => (store[g] ?? 0) > 0 && gate(ctx, g) <= room).slice(0, 3).map((g) => button(`Put in ${qty(1, g)} (${gate(ctx, g)} cr)`, () => done(ctx, subscribeCrates(ctx, "you", g, 1)))),
      ] : [note((c.subs.you ?? 0) >= third ? `You have given a third of the fee, ${c.subs.you} cr. No resident gives more.` : got >= c.fee ? "The fee is met." : "You have given two shares this week. The list opens to you again on Monday.")]),
      note(`For you: your name on the founders' plaque in the square, in order of what you gave, and a founders' card on your mantelpiece. For the town: ${def.gives}`),
      subs.length ? table(["Subscriber", "Street", "Gave"], subs.slice(0, 12).map(([w, n]) => [whoOf(ctx, w), crewName(ctx, w), `${n} cr`])) : note("Nobody has subscribed yet."),
    ));
  } else {
    const av = available(s, ctx);
    const wait = waitsOnLamps(s, ctx);
    const lit = ctx.lampsLit().length;
    el.append(panel("No charter on the table",
      para(`A meeting may found one thing. Raise a charter and the town subscribes to it until the meeting, ${whenShort(ctx, meet)}. Its fee is cut to the lamps lit: ${lit} now, of 24 houses. The chairs open with the town, one for every three lamps lit: the Clerk at 3, the Treasurer at 6, the Marshal at 9, the Mayor at 12. ${chairsOpen(ctx) >= 4 ? "All four are open." : `${plural(Math.min(4, chairsOpen(ctx)), "chair")} open.`}`),
      av.length ? h("div.tw-cards", av.map((k) => {
        const d = CHARTER_BY_KEY[k];
        const fee = charterFee(ctx, k);
        return h("div.tw-card", h("b", d.name[0]!.toUpperCase() + d.name.slice(1)), h("div.note", `${fee.fee} cr by subscription, ${fee.share} cr a share`), para(d.gives),
          button("Raise the charter", () => done(ctx, raiseCharter(ctx, k, "you"), `You raise the charter for ${d.name}.`), { tone: "go" }));
      })) : note(wait ? `${CHARTER_BY_KEY[wait.what].name[0]!.toUpperCase()}${CHARTER_BY_KEY[wait.what].name.slice(1)} waits on the town: its chair opens with ${wait.lamps} lamps lit, and ${lit} are lit.` : "Everything on the list is founded."),
    ));
  }

  bylawPanel(el, ctx);
  // Chairs.
  const now = ctx.state.clock.shift;
  el.append(...foldIf(nc, "The chairs", [panel("Chairs",
    table(["Chair", "Founded", "Held by", "Term to", "Does"], (["clerk", "treasurer", "marshal", "mayor"] as ChairKey[]).map((k) => {
      const f = s.founded[k === "mayor" ? "mayoralty" : k];
      const t = s.chairs[k];
      return [CHAIR_NAME[k], f ? ctx.when(f.shift).replace(/^Era \d+, /, "") : tag("not founded", "dim"), t && t.until > now ? h("b", whoOf(ctx, t.holder)) : "-", t && t.until > now ? whenShort(ctx, t.until) : "-", CHAIR_DOES[k]];
    })),
    note("A resident holds one chair at a time, and never the same chair two terms running."),
    (() => {
      const mineChair = (["clerk", "treasurer", "marshal", "mayor"] as ChairKey[]).find((k) => s.chairs[k]?.holder === "you" && s.chairs[k]!.until > now);
      const where: Record<ChairKey, string> = { clerk: "You pick the next scheme at the wall when this one tops out.", treasurer: "You open the week's bond issue and commission at the chest, by your own press.", marshal: "You post the week's bounty at the chest.", mayor: "You pick the term's benefit below." };
      return mineChair ? para(h("b", `You hold the ${CHAIR_NAME[mineChair]}'s chair. `), where[mineChair]) : note("You hold no chair. The Clerk's goes by holding in a scheme, the Treasurer's by crates on full trains, the Marshal's by hearings won, the Mayor's by the streets' vote.");
    })(),
  )]));
  // The Mayor.
  const e = s.election;
  if (e || s.chairs.mayor || s.founded.mayoralty) {
    const mayor = s.chairs.mayor;
    const bits: (HTMLElement | null)[] = [];
    if (mayor) bits.push(para(`Mayor: ${whoOf(ctx, mayor.holder)}, to ${whenShort(ctx, mayor.until)}.${s.prize ? ` Benefit for the term: ${PRIZE_BY_KEY[s.prize.key]!.name}. ${PRIZE_BY_KEY[s.prize.key]!.does}` : ""}`));
    if (mayor?.holder === "you" && !s.prize && s.prizeDraw.length) {
      bits.push(para("You are Mayor. Pick one benefit for the town for your term."),
        h("div.tw-cards", s.prizeDraw.map((k) => h("div.tw-card", h("b", PRIZE_BY_KEY[k]!.name), para(PRIZE_BY_KEY[k]!.does), button("Pick", () => done(ctx, pickPrize(ctx, k, "you")), { tone: "go" })))));
    }
    const mo = s.mayorOrder && s.mayorOrder.week === ctx.week() && s.mayorOrder.era === ctx.state.clock.era ? s.mayorOrder : null;
    if (mo) {
      const paidTo = Object.entries(mo.paid).sort((a, b) => b[1] - a[1]);
      bits.push(h("h4", "The Mayor's order this week"),
        screen([
          `ORDER     ${mo.kind === "wall" ? `${mo.rate} cr a crate of ${goodName(mo.good!)} placed on the ${SCHEME_BY_KEY[mo.target ?? ""]?.name ?? "scheme"}` : mo.kind === "train" ? `${mo.rate} cr a crate of ${goodName(mo.good!)} loaded on the Friday train` : `feed for ${ctx.crew(mo.target ?? "")?.name ?? "a crew"}, bought at the gate`}`,
          `GIVEN BY  ${whoOf(ctx, mo.by)}, from the chest, up to ${mo.amount} cr`,
          `REASON    ${mo.reason}`,
          `SPENT     ${mo.spent} of ${mo.amount} cr, to ${plural(paidTo.length, "resident")}${paidTo.length ? `: ${paidTo.slice(0, 5).map(([w, n]) => `${nameOf(ctx, w)} ${n}`).join(", ")}` : ""}`,
          `EXCEPT    the Mayor's own crew, ${ctx.crew(mo.crewId)?.name ?? ""}, who are paid nothing from it`,
        ]));
    } else if (mayor?.holder === "you") {
      const opts = orderOptions(ctx);
      bits.push(h("h4", "The Mayor's order"),
        para(`Once a week you may spend up to a twentieth of the chest, ${orderAmount(ctx)} cr this week, toward something on the town's docket. It is paid in public, your reason goes in the Minutes, and nothing from it goes to your own crew.`),
        orderAmount(ctx) < 50 ? note("The chest is too low for an order this week.") :
          opts.length ? h("div.tw-cards", opts.map((x) => h("div.tw-card", h("b", x.kind === "wall" ? "Toward the wall" : x.kind === "train" ? "Toward the train" : "Relief for a crew"), para(x.does), note(`Reason given: ${x.reason}`),
            button("Give this order", () => done(ctx, giveOrder(ctx, "you", x.kind), "Your order is posted and minuted."), { tone: "go" })))) : note("Nothing on the docket calls for an order just now."));
    } else if (mayor) {
      bits.push(note(`The Mayor gives one order a week from the chest, up to ${orderAmount(ctx)} cr this week. None is given yet.`));
    }
    if (e) {
      bits.push(para(`Election at the meeting, ${whenShort(ctx, e.at)}. Each street has one vote, decided by its members. A term is four weeks.`),
        e.candidates.length ? table(["Candidate", "Street", "Crates on the wall", ""], e.candidates.map((cand) => [whoOf(ctx, cand), crewName(ctx, cand), String(s.totals.placed[cand] ?? 0),
          e.votes.you === cand ? tag("your vote", "good") : button(cand === "you" ? "Vote for yourself" : `Vote for ${nameOf(ctx, cand)}`, () => done(ctx, vote(ctx, "you", cand)))])) : note("Nobody stands yet."),
        e.candidates.includes("you") ? note("You are standing.") : button("Stand for Mayor", () => done(ctx, stand(ctx, "you"), "Your name goes on the ballot.")));
    }
    el.append(...foldIf(nc, "The mayoralty", [panel("The mayoralty", ...bits)]));
  }
  // Foundings and minutes: the hall's papers.
  const founded = CHARTERS.filter((d) => s.founded[d.key]);
  const papers = h("div");
  papers.append(panel("Founders' plaques, on the wall of the square",
    founded.length ? h("div.tw-plaques", founded.map((d) => {
      const f = s.founded[d.key]!;
      return drawPlaque({
        heading: `${d.name[0]!.toUpperCase()}${d.name.slice(1)}`,
        lines: [`Founded by subscription at the town meeting, ${whenShort(ctx, f.shift)}, Era ${f.era}`, `The charter raised by ${nameOf(ctx, f.raisedBy)}`],
        names: f.founders.map(([w, n]) => ({ name: nameOf(ctx, w), n: `${n} cr`, you: w === "you" })),
        foot: "Founders in order of what they gave",
      });
    })) : note("The town has founded nothing yet. It has a gate, a wall and a notice board."),
    s.founded.memorial ? h("div", h("h4", "The memorial"), s.memorial.length ? h("ul", s.memorial.slice(-10).reverse().map((m) => h("li", `${m.name}. ${m.fight}.`))) : note("No names cut yet.")) : null,
  ));
  // Pending files the town has closed in the Offices: a plaque each, with the names that closed it (the flag is set in offices/night.ts).
  const closedFiles = fileStatus(ctx).filter((f) => f.closed || ctx.state.flags[`offices.plaque.${f.file.id}`]);
  if (closedFiles.length) papers.append(panel("Pending files, closed", h("div.tw-plaques", closedFiles.map(({ file, needs }) => drawPlaque({
    heading: `${file.ref}, ${file.title.split(",")[0]!.toLowerCase()}`,
    lines: ["Pending file, closed", file.plaque],
    names: [...new Set(needs.map((n) => n.by).filter(Boolean))].map((name) => ({ name, you: name === ctx.state.player.name })),
    foot: "Closed by the residents named, and entered in the Register",
  })))));
  const works = s.works ?? {};
  papers.append(h("div.grid",
    panel("Town works, bought from the chest",
      table(["Work", "Cost", "Does", "Standing"], WORKS.map((w) => [h("b", w.name), `${w.price} cr`, w.does, works[w.key] ? `Stands. Commissioned by ${whoOf(ctx, works[w.key]!.by)}, ${whenShort(ctx, works[w.key]!.shift)}` : tag("not yet", "dim")])),
      note(`The Treasurer commissions these from the chest, up to half its balance and never what the bonds are owed. They stand for good and do nothing else.${s.bylaw?.key === "carefulChest" ? " This era's by-law, a careful chest, forbids them." : ""}`),
      works.bench ? h("div", h("h4", "The bench in the square"), s.bench?.length ? h("ul", s.bench.slice(-10).reverse().map((b) => h("li", h("span.note", `${whenShort(ctx, b.shift)}  `), b.text))) : note("Nothing carved yet. Every hearing won is cut into it.")) : null,
    ),
    panel("The Minutes", s.minutes.length ? h("ul", s.minutes.slice(-12).reverse().map((m) => h("li", h("span.note", `${whenIn(ctx, m.shift, m.era)}  `), m.text))) : note("Nothing minuted yet.")),
  ));
  el.append(...foldIf(nc, "The hall's papers", [papers]));
  el.append(...foldIf(nc, "The town ground", [groundPanel(ctx)]));
}

/**
 * The town ground's board: the last few bouts, by the two residents' names. Nothing rides on a bout and the Tote takes
 * nothing on it. Its result is on the two residents' cards, where only they see it, so the board gives it only to them.
 */
function groundPanel(ctx: Ctx): HTMLElement {
  const bouts = boutsOnGround(ctx);
  const whose = (id: string, m: string) => (id === "you" ? `your ${m}` : `${nameOf(ctx, id)}'s ${m}`);
  const rows = bouts.map((b) => {
    const when = `${whenShort(ctx, b.shift)}${b.era !== ctx.state.clock.era ? `, Era ${b.era}` : ""}`;
    const mine = b.a === "you" || b.b === "you";
    let result = "Nothing on it. The result is on their two cards.";
    if (mine) {
      const me = b.a === "you" ? "a" : "b", them = me === "a" ? b.b : b.a, theirs = me === "a" ? b.bm : b.am, ours = me === "a" ? b.am : b.bm;
      result = b.winner === null ? `Yours: your ${ours} and ${nameOf(ctx, them)}'s ${theirs} drew.` : b.winner === me
        ? `Yours: your ${ours} beat ${nameOf(ctx, them)}'s ${theirs}${b.seconds ? ` in ${b.seconds} s` : ""}.`
        : `Yours: ${nameOf(ctx, them)}'s ${theirs} beat your ${ours}${b.seconds ? ` in ${b.seconds} s` : ""}.`;
    }
    return h("li", h("span.note", `${when}  `), `${whose(b.a, b.am)} and ${whose(b.b, b.bm)}. `, mine ? h("b", result) : result);
  });
  return panel("The town ground",
    para("A bout between two residents is fought here when one sends the other a slip for it and the slip is accepted. Nothing is staked on it and the Tote takes no money on it."),
    rows.length ? h("ul", rows) : note("No bout has been fought on the ground yet."),
  );
}

/** The era's by-law: the three drafts and how each street stands while the vote is open, then the by-law in force. */
function bylawPanel(host: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const v = s.bylawVote;
  // In a newcomer's first days the by-law is one closed row (the verdict: lose the vote from a first week).
  const el = ctx.newcomer() && (v || s.bylaw) ? h("div") : host;
  if (el !== host) host.append(fold("The by-law", el));
  if (v) {
    const streets = bylawStreets(ctx);
    const myStreet = ctx.resident("you")?.street;
    el.append(panel(`By-law for Era ${v.era} | the vote closes ${whenShort(ctx, v.closes)}`,
      para("The town adopts one by-law for the era from three drawn by lot. It changes one rule of the town's own and holds until the Audit. Each street with anyone living in it has one vote, cast for the draft most of its residents chose, however many of its four houses are lived in."),
      table(["Draft", "Does", "Streets for it", ""], v.drafts.map((k) => {
        const d = BYLAW_BY_KEY[k]!;
        const n = streets.filter((x) => x.casts === k).length;
        return [h("b", d.name), d.does, `${n} of ${streets.length}`, v.votes.you === k ? tag("your vote", "good") : button("Vote for it", () => done(ctx, voteBylaw(ctx, "you", k), `Your vote goes to ${d.name}.`))];
      })),
      table(["Street", ...v.drafts.map((k) => BYLAW_BY_KEY[k]!.name), "Casts its vote for"], streets.map((x) => [
        x.street === myStreet ? h("b", `${x.street} (yours)`) : x.street, ...v.drafts.map((k) => String(x.votes[k] ?? 0)), x.casts ? BYLAW_BY_KEY[x.casts]!.name : "-"])),
      note(bylawTieWords(ctx)),
    ));
  } else if (s.bylaw) {
    const d = BYLAW_BY_KEY[s.bylaw.key];
    el.append(panel("The by-law in force",
      para(h("b", `${d?.name ?? s.bylaw.key}. `), d?.does ?? ""),
      note(`Adopted ${whenShort(ctx, s.bylaw.adopted)}, Era ${s.bylaw.era}, ${s.bylaw.carried}. It holds until the Audit; the next era's first week chooses another.`)));
  }
}

// ---------------------------------------------------------------- the chest

function chestTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const iss = s.issue;
  const mine = s.bonds.filter((b) => b.who === "you");
  const L = s.ledger;
  const word: Record<string, string> = { train: "the train", takings: "takings", works: "residents' pay", gate: "holds bought at the gate", charter: "charter fees", company: "bought from the Company", bounty: "bounties", hatch: "the Stores hatch", house: "houses", start: "purses at the start", audit: "the Audit", townworks: "town works" };
  el.append(h("div.grid",
    panel("The chest",
      facts([
        ["Balance", `${ctx.state.town.chest} cr`],
        ["Owed on bonds", `${owed(s)} cr`],
        ["Fills from", "a tenth of a full train's value, a quarter of every scheme's takings"],
        ["Pays out", s.founded.treasurer ? "bonds, the Treasurer's commissions and town works, the Marshal's bounties, the Mayor's benefit and weekly order, the relief" : "nothing until the Treasurer is founded: it only fills"],
      ]),
      ...foldIf(ctx.newcomer(), "The town's books", [h("div",
        h("h4", "Into and out of the town's books, this era"),
        table(["Came in", "cr"], Object.entries(L.src).filter(([k]) => k !== "start").sort((a, b) => b[1] - a[1]).map(([k, n]) => [word[k] ?? k, String(n)])),
        table(["Went out", "cr"], Object.entries(L.sink).sort((a, b) => b[1] - a[1]).map(([k, n]) => [word[k] ?? k, String(n)])))]),
    ),
    panel("Bonds",
      iss ? h("div",
        screen([
          `ISSUE     ${T.bondIssue} cr, opened by the Treasurer, ${whoOf(ctx, iss.by)}`,
          `LENT TO   the ${SCHEME_BY_KEY[iss.scheme ?? ""]?.name ?? "scheme under scaffold"}`,
          `RATE      ${Math.round(iss.rate * 100)} in the hundred: ${Math.round(T.bondUnit * (1 + iss.rate))} cr back for every ${T.bondUnit}`,
          `REPAID    from the chest when that scheme stands, and not before`,
          `LEFT      ${iss.left} cr`,
        ]),
        h("div.row", [500, 1000, 2000].map((n) => button(`Lend ${n} cr`, () => done(ctx, lend(ctx, "you", n), `Bond bought: ${n} cr.`), { disabled: iss.left < n || ctx.state.player.credits < n }))),
        note(`For you: ${Math.round(T.bondUnit * iss.rate)} cr on every ${T.bondUnit} cr lent, once the scheme is up. For the town: the chest has your credits now, for the Treasurer's commission of crates for the wall and the Marshal's bounty.`),
      ) : para(s.founded.treasurer ? "No issue is open. The Treasurer opens one each week on the scheme under scaffold." : "The chest takes no loans until the town founds the Treasurer."),
      mine.length ? table(["Bond", "Lent", "Repays", "On"], mine.map((b) => [`No. ${b.id}`, `${b.amount} cr`, `${b.repay} cr`, `the ${SCHEME_BY_KEY[b.scheme ?? ""]?.name ?? "wall"}, when it stands`])) : note("You hold no bonds."),
      note(`${plural(s.bonds.length, "bond")} outstanding across the town.`),
    ),

  ));
  // Chairs the player may hold that act on the chest.
  if (s.chairs.treasurer?.holder === "you") {
    el.append(panel("You are Treasurer",
      para(`Once a week you open a bond issue on the scheme under scaffold and commission crates for the wall from the chest, at the gate price, in the town's name: never more than a hand's share. Nothing is done in your name until you press. Crates to commission: ${plural(s.commission, "crate")}.`),
      h("div.row", [0, 6, T.commissionMax].map((n) => button(`${n} crates`, () => { s.commission = n; ctx.redraw(); }, { tone: s.commission === n ? "go" : "plain" }))),
      h("div.row", weekOpen(ctx)
        ? button("Open this week's issue and commission", () => done(ctx, openWeek(ctx), "The week's issue is open."), { tone: "go" })
        : note("This week's issue and commission are done.")),
      h("h4", "Town works"),
      para(`You may also commission a town work from the chest, up to half its balance (${Math.floor(ctx.state.town.chest / 2)} cr now), keeping what the bonds are owed. It stands for good.`),
      table(["Work", "Cost", "Does", ""], WORKS.map((w) => [w.name, `${w.price} cr`, w.does, s.works?.[w.key] ? tag("stands", "good")
        : button("Commission", () => done(ctx, buyWork(ctx, "you", w.key), `${WORK_BY_KEY[w.key]!.name}: commissioned from the chest.`), { disabled: w.price > Math.floor(ctx.state.town.chest / 2) || s.bylaw?.key === "carefulChest" })])),
    ));
  }
  if (s.chairs.marshal?.holder === "you") {
    const up = (ctx.state.strays ?? []).filter((x) => x.level === 0);
    el.append(panel("You are Marshal",
      para(`Once a week you may post ${Math.round(T.bounty * (built(s, "bandstand") ? 1.5 : 1))} cr from the chest on a stray at the lines.${s.bountyWeek === ctx.week() ? " You have posted this week's." : ""}`),
      up.length ? table(["Stray", "At", "Bounty", ""], up.map((x) => [x.name, `Line ${x.lineId ?? "?"}`, `${x.bounty} cr`, button("Post bounty", () => done(ctx, postBounty(ctx, "you", x.name)), { disabled: s.bountyWeek === ctx.week() })])) : note("No stray is at the lines."),
    ));
  }
  const divs = s.dividends.filter((d) => d.yours > 0).slice(-8).reverse();
  el.append(panel("Your dividends",
    divs.length ? table(["Paid", "Scheme", "To holders", "Yours"], divs.map((d) => [whenIn(ctx, d.shift, d.era), SCHEME_BY_KEY[d.scheme]!.name, `${d.total} cr`, `${d.yours} cr`])) : note("Dividends are paid each Monday from a standing scheme's takings, by holding."),
  ));
}

// ---------------------------------------------------------------- your house

function houseTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const p = ctx.state.player;
  const me = ctx.resident("you");
  const street = me?.street ?? ctx.state.town.streets[0]!;
  const neighbours = ctx.state.residents.filter((r) => r.street === street);
  el.append(drawStreet(ctx, street, neighbours.map((r) => r.id)));
  stampArticles(ctx);
  const items = keepsakes(ctx);
  const kitchen = s.house.rooms.includes("kitchen");
  const front = items.slice(0, SHELF), rest = items.slice(SHELF);
  const nc = ctx.newcomer();
  const st = ctx.state.player.store;
  const base = (ctx.state.clock.era - 1) * SHIFTS_PER_ERA;
  const at = (x: number) => whenShort(ctx, x - base).replace(/, Week \d+$/, "");
  el.append(
    panel(nc ? `What you keep | ${plural(items.length, "thing")}` : `The mantelpiece | ${plural(items.length, "thing")} kept`,
      front.length ? drawShelf(front, nc ? "THE FRONT ROOM" : "THE FRONT ROOM, THE MANTELPIECE") : null,
      kitchen && rest.length ? drawShelf(rest.slice(0, SHELF), "THE BACK KITCHEN, THE DRESSER") : null,
      rest.length && !kitchen ? note(`${plural(rest.length, "thing")} more than the mantelpiece holds ${rest.length === 1 ? "is" : "are"} in a box under the stairs, where nobody who knocks will see ${rest.length === 1 ? "it" : "them"}. A back kitchen has a dresser.`) : null,
      ...(items.length ? foldIf(nc, "Every thing kept, with its docket", [groupList(items)]) : []),
      !items.length ? note(nc ? "The mantelpiece is bare. What you bring home stands here, each thing with its docket." : "The mantelpiece is bare. What you bring home stands here with its docket: things from the Offices and the Deep, a kill plate from a hearing, the waybill of a hold carried, a betting slip the Tote paid, stars and name plates from the wall.") : null,
      nc ? null : note(`Locker: ${p.kit.length} piece${p.kit.length === 1 ? "" : "s"} of kit.`),
    ),
    panel("Rooms",
      para(nc ? "A house starts with a front room. Each other room is fitted out once, with crates and credits, and stays from era to era. Pin a room and the day sheet lays out the ways to its crates."
        : "A house starts with a front room. Each other room is fitted out once, with crates and credits, and stays from era to era. No room adds charge, a machine or a fight. The gate sells grit and coolant. Every other crate comes off a dock, on a want you post, or from a neighbour: pin the room and the day sheet lays out the ways."),
      // A newcomer sees the first room open and the rest folded: five bills name every good in the works (keeper four).
      // The room pinned stays open beside it.
      ...((cards: HTMLElement[]) => {
        const shown = (i: number) => i === 0 || ctx.pinOf("you") === WANT.room(ROOMS[i]!.key);
        return nc ? [h("div.tw-cards", cards.filter((_, i) => shown(i))), ...foldIf(true, "The other rooms", [h("div.tw-cards", cards.filter((_, i) => !shown(i)))])] : [h("div.tw-cards", cards)];
      })(ROOMS.map((r) => {
        if (s.house.rooms.includes(r.key)) return h("div.tw-card", h("b", r.name), " ", tag("fitted", "good"), para(r.gives));
        // What the room takes against what is in hand, and the hold that would bring the shortest good home.
        const takes = [...Object.entries(r.goods).map(([g, n]) => `${Math.min(st[g as Good] ?? 0, n ?? 0)} of ${n} ${goodName(g as Good)}`), `${Math.min(p.credits, r.credits)} of ${r.credits} cr`].join(", ");
        const w = roomWant(ctx, "you", r.key);
        const g = w.posting?.p.data?.good as Good | undefined;
        const ready = Object.entries(r.goods).every(([gg, n]) => (st[gg as Good] ?? 0) >= (n ?? 0)) && p.credits >= r.credits;
        return h("div.tw-card", h("b", r.name), para(r.gives), note(`Takes ${takes}.`), h("div.row",
          ready ? button("Fit out", () => done(ctx, fitRoom(ctx, r.key), `${r.name} fitted out.`), { tone: "go" }) : null,
          !ready && w.posting && g ? button(`Carry ${HOLD} ${goodName(g)} home, ${at(w.posting.at)}`, () => done(ctx, postTown(ctx, "you", w.posting!.at, g, "room", r.key), `Posted for ${at(w.posting!.at)}: ${HOLD} ${goodName(g)} from the gate for the ${r.name.toLowerCase()}.`),
            { disabled: p.credits < HOLD * gate(ctx, g), title: `The machine's job for that shift: ${HOLD * gate(ctx, g)} cr is laid out at the gate when it is settled.` }) : null,
          pinButton(ctx, WANT.room(r.key), `The ${r.name.toLowerCase()}`)));
      })),
      note(`On hand: ${storeLine(ctx)}.`),
    ),
  );
  el.append(...foldIf(nc, "The neighbours", [panel(`${street}: the neighbours`,
    h("ul", streetOrder(neighbours.map((r) => r.id)).map((id, i) => [ctx.resident(id)!, i] as const).filter(([r]) => r.id !== "you").map(([r, i]) => {
      const chair = Object.entries(s.chairs).find(([, t]) => t?.holder === r.id && t.until > ctx.state.clock.shift);
      const bits = [`${plural(s.totals.placed[r.id] ?? 0, "crate")} on the wall`, plural(s.totals.stars[r.id] ?? 0, "star"), `${plural(s.totals.loaded[r.id] ?? 0, "crate")} loaded on trains`];
      return h("li", h("b", `No. ${i + 1}, ${r.name}`), ` (${r.habit}). ${bits.join(", ")}.${chair ? ` Holds the chair of ${CHAIR_NAME[chair[0] as ChairKey]}.` : ""}`);
    })),
    (() => {
      const others = occupiedStreets(ctx).filter((x) => x !== street);
      return others.length ? note("Other streets: " + others.map((sn) => {
        const rs = ctx.state.residents.filter((r) => r.street === sn);
        return `${sn}, ${plural(rs.length, "house")} lived in, ${plural(rs.reduce((a, r) => a + (s.totals.placed[r.id] ?? 0), 0), "crate")} on the wall`;
      }).join("; ") + ".") : null;
    })(),
  )]));
}

/** What the front room's mantelpiece holds; the rest go on the kitchen dresser, or in a box. */
const SHELF = 10;
type Kind = "plate" | "paper" | "lamp" | "brass" | "star" | "chain" | "card" | "plan" | "stone" | "key";
interface Keepsake { name: string; docket: string; source: string; kind: Kind; since?: string }
const SOURCES = ["the Offices", "the Deep", "the yard", "Trade", "the Tote", "the wall and the town", "ambitions and the Induction card"];
/** Where an article came from, as the mantelpiece groups it. Places write `from` each in their own way. */
function sourceOf(from: string): string {
  const f = from.toLowerCase();
  if (f.includes("office") && !f.includes("head office")) return "the Offices";
  if (f.includes("deep")) return "the Deep";
  if (f.includes("yard") || f.includes("lines") || f.includes("head office")) return "the yard";
  if (f.includes("trade")) return "Trade";
  if (f.includes("tote")) return "the Tote";
  if (f.includes("goals") || f.includes("ambition")) return "ambitions and the Induction card";
  return "the wall and the town";
}
function kindOf(name: string, source: string): Kind {
  const n = name.toLowerCase();
  if (n.includes("kill plate") || n.includes("plate")) return "plate";
  if (n.includes("key")) return "key";
  if (n.includes("lamp")) return "lamp";
  if (n.includes("slip") || n.includes("waybill") || n.includes("card") || n.includes("memo") || n.includes("file")) return "paper";
  return source === "the Deep" ? "brass" : source === "the Offices" ? "lamp" : "card";
}
function keepsakes(ctx: Ctx): Keepsake[] {
  const s = town(ctx);
  const out: Keepsake[] = [];
  for (const a of ctx.state.player.articles) {
    const source = sourceOf(a.from);
    out.push({ name: a.name, docket: a.docket, source, kind: kindOf(a.name, source), since: s.arrived?.[a.id] !== undefined ? whenShort(ctx, s.arrived[a.id]!) : undefined });
  }
  const T0 = "the wall and the town";
  for (const sc of s.schemes) {
    const name = SCHEME_BY_KEY[sc.key]!.name;
    if (sc.toppedOut !== undefined && sc.topHolder === "you") out.push({ name: `Name plate: the ${name}`, docket: `The largest holding, ${sc.shares.you ?? 0}. Topped out ${whenShort(ctx, sc.toppedOut)}${sc.era ? `, Era ${sc.era}` : ""}.`, source: T0, kind: "brass" });
    if (sc.lastBy === "you") out.push({ name: `A star from the ${name}`, docket: `The last crate, placed ${whenShort(ctx, sc.toppedOut ?? 0)}.`, source: T0, kind: "star" });
    if (sc.chosenBy === "you") out.push({ name: `The plan of the ${name}, signed`, docket: `Chosen by you as Clerk of Works, ${whenShort(ctx, sc.opened)}.`, source: T0, kind: "plan" });
  }
  if (s.monument?.crates.you) out.push({ name: "A rubbing from the monument's plaque", docket: `${plural(s.monument.crates.you, "crate")} of yours in it, and your name cut with them.`, source: T0, kind: "stone" });
  for (const c of s.chairLog.filter((x) => x.who === "you")) out.push({ name: c.chair === "mayor" ? "The Mayor's chain" : `The ${CHAIR_NAME[c.chair]}'s seal`, docket: `Held ${whenShort(ctx, c.from)} to ${whenShort(ctx, c.until)}.`, source: T0, kind: "chain" });
  for (const d of CHARTERS.filter((x) => s.founded[x.key]?.founders.some(([w]) => w === "you"))) {
    out.push({ name: `Founders' card: ${d.name}`, docket: `You gave ${s.founded[d.key]!.founders.find(([w]) => w === "you")?.[1] ?? 0} cr. Your name is on the plaque in the square.`, source: T0, kind: "card" });
  }
  return out;
}
/** The shelf drawn: each thing kept as a small object, its name on hover. */
function drawShelf(items: Keepsake[], label: string): SVGElement {
  const W = 640, H = 140, y0 = 100;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "tw-shelf", role: "img", "aria-label": `${label}: ${items.map((x) => x.name).join(", ")}` });
  root.append(svg("text", { x: 14, y: 20, class: "tw-dim" }, label),
    svg("rect", { x: 10, y: y0, width: W - 20, height: 12, fill: "#6b4a2e", stroke: "#2a1a10" }),
    svg("rect", { x: 30, y: y0 + 12, width: W - 60, height: 14, fill: "#4e3520" }));
  const step = Math.min(110, (W - 60) / Math.max(1, items.length));
  items.forEach((it, k) => {
    const cx = 36 + step * (k + 0.5);
    const g = svg("g", {}, svg("title", {}, `${it.name}. ${it.docket}`));
    const ink = "#1b1410";
    switch (it.kind) {
      case "plate": g.append(svg("rect", { x: cx - 26, y: y0 - 34, width: 52, height: 30, rx: 3, fill: "#9aa6ab", stroke: ink }), svg("line", { x1: cx - 18, x2: cx + 18, y1: y0 - 19, y2: y0 - 19, stroke: "#5b6a72", "stroke-width": 2 })); break;
      case "brass": g.append(svg("rect", { x: cx - 22, y: y0 - 30, width: 44, height: 26, rx: 4, fill: "#c9a44a", stroke: ink })); break;
      case "paper": g.append(svg("rect", { x: cx - 18, y: y0 - 46, width: 36, height: 42, fill: "#efe9d6", stroke: ink, transform: `rotate(-4 ${cx} ${y0 - 25})` }), svg("line", { x1: cx - 12, x2: cx + 10, y1: y0 - 34, y2: y0 - 36, stroke: "#8a7f60" }), svg("line", { x1: cx - 12, x2: cx + 10, y1: y0 - 26, y2: y0 - 28, stroke: "#8a7f60" })); break;
      case "lamp": g.append(svg("rect", { x: cx - 3, y: y0 - 40, width: 6, height: 36, fill: "#5a4830" }), svg("polygon", { points: `${cx - 18},${y0 - 40} ${cx + 18},${y0 - 40} ${cx + 10},${y0 - 62} ${cx - 10},${y0 - 62}`, fill: "#4f7a4a", stroke: ink }), svg("rect", { x: cx - 12, y: y0 - 6, width: 24, height: 6, fill: "#3b2e2a" })); break;
      case "star": g.append(svg("polygon", { points: starPoints(cx, y0 - 22, 16, 7), fill: "#f0b63a", stroke: ink })); break;
      case "chain": g.append(svg("circle", { cx, cy: y0 - 30, r: 18, fill: "none", stroke: "#d8b45c", "stroke-width": 4 }), svg("circle", { cx, cy: y0 - 12, r: 8, fill: "#d8b45c", stroke: ink })); break;
      case "plan": g.append(svg("rect", { x: cx - 8, y: y0 - 56, width: 16, height: 52, rx: 7, fill: "#7fb0e6", stroke: ink })); break;
      case "stone": g.append(svg("rect", { x: cx - 20, y: y0 - 40, width: 40, height: 36, fill: "#e6e0cf", stroke: ink }), svg("rect", { x: cx - 14, y: y0 - 34, width: 28, height: 24, fill: "none", stroke: "#8a7f60" })); break;
      case "key": g.append(svg("circle", { cx: cx - 10, cy: y0 - 12, r: 8, fill: "none", stroke: "#c9a44a", "stroke-width": 3 }), svg("line", { x1: cx - 2, x2: cx + 20, y1: y0 - 12, y2: y0 - 12, stroke: "#c9a44a", "stroke-width": 3 })); break;
      default: g.append(svg("rect", { x: cx - 16, y: y0 - 38, width: 32, height: 34, fill: "#d6c9a6", stroke: ink, transform: `rotate(3 ${cx} ${y0 - 20})` }));
    }
    // The label is the thing's name before its comma ("Waybill", "Kill plate"), in up to two lines broken between
    // words, never cut inside one; the whole name and docket are on hover and in the list below.
    shelfLabel(it.name, step).forEach((line, k) => g.append(svg("text", { x: cx, y: y0 + 26 + k * 11, "text-anchor": "middle", class: "tw-dim", "font-size": 9.5 }, line)));
    root.append(g);
  });
  return root;
}
const starPoints = (cx: number, cy: number, R: number, r: number) => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r : R;
  return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
}).join(" ");
/** Every thing kept, grouped by where it came from, each with the docket it carries. */
function groupList(items: Keepsake[]): HTMLElement {
  return h("div", SOURCES.filter((src) => items.some((x) => x.source === src)).map((src) => h("div",
    h("div.tw-group", `From ${src}`),
    h("ul.tw-mantel", items.filter((x) => x.source === src).map((x) => h("li", h("b", x.name), h("span.docket", x.docket), x.since ? h("span.docket", `On the mantelpiece since ${x.since}.`) : null))))));
}

function drawStreet(ctx: Ctx, street: string, ids: string[]): SVGElement {
  const s = town(ctx);
  const n = ids.length;
  const W = 1200, HW = Math.min(230, (W - 60) / n), g = 230;
  const root = svg("svg", { viewBox: `0 0 ${W} 270`, class: "tw-street", role: "img", "aria-label": `${street}: your house and your neighbours'` });
  root.append(svg("rect", { x: 0, y: g, width: W, height: 40, fill: "#2a3a33" }), svg("line", { x1: 0, x2: W, y1: g + 8, y2: g + 8, stroke: "#4c5a52" }));
  root.append(svg("text", { x: 14, y: 22, class: "tw-h" }, street.toUpperCase()));
  const order = streetOrder(ids);
  const x0 = (W - n * HW) / 2 + 10;
  order.forEach((id, k) => {
    const x = x0 + k * HW, w = HW - 20, mine = id === "you";
    const body = mine ? "#9a5a43" : ["#7d5747", "#8a6a52", "#6f5a4c"][k % 3]!;
    const top = g - 150;
    root.append(svg("rect", { x, y: top, width: w, height: 150, fill: body, stroke: "#1b2622" }));
    root.append(svg("polygon", { points: `${x - 6},${top} ${x + w / 2},${top - 42} ${x + w + 6},${top}`, fill: "#3b2e2a", stroke: "#1b2622" }));
    root.append(svg("rect", { x: x + w - 34, y: top - 46, width: 14, height: 30, fill: body, stroke: "#1b2622" }));
    // Windows, a door, a step and a number plate.
    for (const [wx, wy] of [[x + 14, top + 22], [x + w - 54, top + 22], [x + w - 54, top + 86]] as const) root.append(svg("rect", { x: wx, y: wy, width: 40, height: 38, fill: mine || k % 2 ? "#f3d27c" : "#22312c", stroke: "#1b2622" }));
    root.append(svg("rect", { x: x + 22, y: g - 58, width: 30, height: 58, fill: mine ? "#2f6b55" : "#3c2f2a", stroke: "#1b2622" }));
    root.append(svg("rect", { x: x + 16, y: g - 4, width: 42, height: 4, fill: "#b9ae93" }));
    root.append(svg("rect", { x: x + 19, y: g - 74, width: 36, height: 13, fill: "#efe9d6", stroke: "#1b2622" }));
    root.append(svg("text", { x: x + 37, y: g - 64.5, "text-anchor": "middle", class: "tw-plate" }, `No. ${k + 1}`));
    root.append(svg("text", { x: x + w / 2, y: g + 24, "text-anchor": "middle", class: "tw-dim" }, mine ? (nameOf(ctx, "you") === "you" ? "your house" : whoOf(ctx, "you")) : nameOf(ctx, id)));
    const starsN = id === "you" ? s.schemes.filter((x2) => x2.lastBy === "you").length : s.totals.stars[id] ?? 0;
    for (let st = 0; st < Math.min(6, starsN); st++) root.append(svg("circle", { cx: x + 60 + st * 9, cy: g - 50, r: 3.4, fill: "#f0b63a" }));
    if (s.chairLog.some((c) => c.who === id && c.chair === "mayor")) {
      root.append(svg("line", { x1: x - 2, x2: x - 2, y1: g, y2: g - 70, stroke: "#9aa6ab", "stroke-width": 2 }), svg("circle", { cx: x - 2, cy: g - 74, r: 6, fill: "#f3d27c" }));
    }
    // Every house shows the rooms its resident has fitted, so the street reads as people: a neighbour's attic window,
    // shed or glasshouse is seen from the road as yours is.
    const rooms = roomsOf(s, id);
    if (rooms.includes("attic")) root.append(svg("rect", { x: x + w / 2 - 16, y: top - 30, width: 32, height: 22, fill: "#f3d27c", stroke: "#1b2622" }));
    if (rooms.includes("kitchen")) {
      root.append(svg("rect", { x: x + w - 6, y: g - 64, width: 22, height: 64, fill: "#7d5747", stroke: "#1b2622" }));
      root.append(svg("rect", { x: x + w, y: g - 50, width: 10, height: 14, fill: "#f3d27c" }));
    }
    if (rooms.includes("shed")) {
      root.append(svg("rect", { x: x + w + 18, y: g - 40, width: Math.max(18, HW - w - 22), height: 40, fill: "#5a4830", stroke: "#1b2622" }));
    }
    if (rooms.includes("glasshouse")) {
      root.append(svg("polygon", { points: `${x + w - 70},${g} ${x + w - 70},${g - 34} ${x + w - 40},${g - 50} ${x + w - 10},${g - 34} ${x + w - 10},${g}`, fill: "#bfe3d6", "fill-opacity": 0.55, stroke: "#e8f4ee" }));
    }
    if (rooms.includes("door")) {
      // The door in the street's colour, a scrubbed step and a cast number.
      root.append(svg("rect", { x: x + 22, y: g - 58, width: 30, height: 58, fill: colourOf(ctx, id), stroke: "#1b2622" }), svg("rect", { x: x + 14, y: g - 6, width: 46, height: 6, fill: "#e8e2cf" }));
    }
    if (mine) root.append(svg("rect", { x: x + 12, y: top + 66, width: 46, height: 8, fill: "#4f7a4a" }));
    // Town works the chest has bought: a window box at every house, and a lamp at every fourth door.
    if (s.works?.boxes && !mine) {
      root.append(svg("rect", { x: x + 12, y: top + 62, width: 46, height: 8, fill: "#4f7a4a", stroke: "#1b2622" }));
      for (let f = 0; f < 4; f++) root.append(svg("circle", { cx: x + 18 + f * 11, cy: top + 60, r: 3, fill: "#e2694f" }));
    }
    if (s.works?.lamps && k % 4 === 0) {
      const lx = x - 8;
      root.append(svg("line", { x1: lx, x2: lx, y1: g, y2: g - 96, stroke: "#2b3a35", "stroke-width": 3 }),
        svg("rect", { x: lx - 6, y: g - 110, width: 12, height: 14, fill: "#f3d27c", stroke: "#2b3a35" }),
        svg("circle", { cx: lx, cy: g - 103, r: 22, fill: "#f3d27c", opacity: 0.12 }));
    }
  });
  if (s.works?.fountain) {
    const fx = W - 40;
    root.append(svg("rect", { x: fx - 16, y: g - 14, width: 32, height: 14, fill: "#968b70", stroke: "#1b2622" }),
      svg("rect", { x: fx - 3, y: g - 40, width: 6, height: 26, fill: "#5b6a72" }), svg("circle", { cx: fx, cy: g - 42, r: 5, fill: "#5b6a72" }));
  }
  return root;
}

/** House order along the street: one neighbour, then you, then the rest. */
function streetOrder(ids: string[]): string[] {
  const others = ids.filter((x) => x !== "you");
  return [...others.slice(0, 1), ...(ids.includes("you") ? ["you"] : []), ...others.slice(1)];
}

void streetIdx; void SCHEMES;
