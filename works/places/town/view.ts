/**
 * The town's screen: the wall first, then the scheme, the train, the meeting hall, the chest and your house.
 * DOM only. Every rule lives in rules.ts.
 */
import { GOODS, type Ctx, type Good } from "../../core/types";
import { bar, button, facts, h, modal, note, panel, para, screen, table, tag, toast } from "../../ui/kit";
import {
  CHAIR_DOES, CHAIR_NAME, CHARTERS, CHARTER_BY_KEY, PRIZE_BY_KEY, ROOMS, SCHEMES, SCHEME_BY_KEY, STREET_COLOURS, CHEST_COLOUR, T,
  type ChairKey, type Scheme, type SchemeDef,
} from "./model";
import {
  HATCH, available, bondValue, bondsAt, built, buyHatch, clerkPick, crewName, current, demo, filledCount, fitRoom, gate, goodName,
  hatchOpen, isOpen, lend, nameOf, nextMeeting, openSlots, orderFull, orderRoom, owed, pickPrize, playerLoad, playerPlace, postBounty,
  raiseCharter, slotCount, stand, stillNeeds, streetIdx, subscribe, subscribeCrates, subscribed, tally, town, trainPays, trainTerms, vote, whenShort,
  plural, qty, whoOf, agenda, demoWallDone, monumentCourses, placeMonument, stampArticles,
} from "./rules";
import { colourOf, drawSchemeGrid, drawWall, svg } from "./wall";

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
  const o = s.orders.filter((x) => x.leaves > ctx.state.clock.shift).sort((a, b) => a.leaves - b.leaves)[0];
  el.append(
    h("h2", "The town"),
    note(`${ctx.state.town.name}. Chest ${ctx.state.town.chest} cr. Next town meeting ${whenShort(ctx, nextMeeting(ctx))}.${o ? ` The ${o.label} train leaves ${whenShort(ctx, o.leaves)}.` : ""} Town business costs no charge.`),
  );
  {
    const up = s.schemes.filter((x) => x.toppedOut !== undefined);
    const plates = up.filter((x) => x.topHolder === "you").length, starsN = up.filter((x) => x.lastBy === "you").length, chose = s.schemes.filter((x) => x.chosenBy === "you").length;
    const yours = [plates ? `your plate on ${plates}` : "", starsN ? `your star on ${starsN}` : "", chose ? `${chose} chosen by you as Clerk` : ""].filter(Boolean).join(", ");
    el.append(note(`The wall: ${up.length} of ${SCHEMES.length} schemes stand${yours ? ` (${yours})` : ""}. ${s.monument
      ? `The wall is finished and the works go on at the monument: ${plural(monumentCourses(s), "course")}, ${plural(s.monument.total, "crate")}, ${plural(s.monument.week === ctx.week() ? s.monument.weekCrates : 0, "crate")} this week.`
      : `The region makes no lenses or tool steel, and a scheme waits on them. When the last scheme tops out the town builds its monument, which takes any crate and has no fixed size.`}`));
  }
  el.append(h("div.tw-wallscroll", drawWall(ctx, {
    built: (sc) => plaque(ctx, sc),
    scaffold: () => ctx.go("town", "scheme"),
    plot: (def) => toast(`Plot for the ${def.name}, ${def.width} bays. ${def.effect}`),
  })));
  el.append(h("div.tw-legend", ctx.state.crews.map((c, i) => h("span", h("span.tw-sw", { style: { background: STREET_COLOURS[i] ?? CHEST_COLOUR } }), `${c.name}, ${ctx.state.town.streets[i] ?? ""}${c.isPlayers ? " (yours)" : ""}`)),
    h("span", h("span.tw-sw", { style: { background: CHEST_COLOUR } }), "the chest's commission"),
    h("span", h("span.tw-sw", { style: { background: "transparent", outline: "2px solid #fff" } }), "your crates")));
  el.append(h("div.tw-tabs", TABS.map(([k, label]) => {
    const b = button(label, () => ctx.go("town", k));
    if (k === tab) b.classList.add("on");
    return b;
  })));
  const body = h("div");
  el.append(body);
  if (tab === "scheme") schemeTab(body, ctx);
  else if (tab === "train") trainTab(body, ctx);
  else if (tab === "hall") hallTab(body, ctx);
  else if (tab === "chest") chestTab(body, ctx);
  else houseTab(body, ctx);
}

const done = (ctx: Ctx, err: string | null, ok?: string) => { if (err) toast(err, "bad"); else { if (ok) toast(ok, "good"); ctx.redraw(); } };
const storeLine = (ctx: Ctx) => {
  const st = ctx.state.player.store;
  const has = GOODS.filter((g) => (st[g] ?? 0) > 0).map((g) => qty(st[g] ?? 0, g));
  return has.length ? has.join(", ") : "nothing";
};

function plaque(ctx: Ctx, sc: Scheme): void {
  const def = SCHEME_BY_KEY[sc.key]!;
  const total = Object.values(sc.shares).reduce((a, b) => a + b, 0);
  const rows = Object.entries(sc.shares).sort((a, b) => b[1] - a[1]).map(([who, n]) => [whoOf(ctx, who), crewName(ctx, who), String(sc.crates[who] ?? 0), String(sc.bonds[who] ?? 0), String(n), `${Math.round((100 * n) / Math.max(1, total))}%`]);
  modal(`${def.name} | Scheme ${sc.no}`, h("div",
    screen([
      `${def.name.toUpperCase()}  |  Scheme ${sc.no}  |  ${slotCount(sc)} crates  |  topped out ${ctx.when(sc.toppedOut)}`,
      `STAR      ${whoOf(ctx, sc.lastBy)}, who placed the last crate`,
      `PLATE     ${whoOf(ctx, sc.topHolder)}, most shares: ${sc.topHolder ? sc.shares[sc.topHolder] ?? 0 : 0} of ${total}${sc.topHolder === "you" ? ". The plate on this building is yours." : ""}`,
      `CHOSEN    ${sc.chosenBy === "lot" ? "by lot" : `by the Clerk of Works, ${whoOf(ctx, sc.chosenBy)}`}`,
      `STANDING  ${def.effect}`,
      `TAKINGS   ${def.takings ? `${def.takings} cr a week, three quarters to holders. Paid so far ${sc.paid} cr.` : "none: a public work"}`,
      `CHEST     ${plural(sc.crates.chest ?? 0, "crate")} commissioned`,
    ], { title: "The plaque" }),
    table(["Holder", "Street", "Crates", "Bonds", "Shares", "Of all"], rows.slice(0, 16)),
  ), { wide: true });
}

// ---------------------------------------------------------------- the scheme

function schemeTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const sc = current(s);
  if (!sc) {
    if (s.draw.length && s.chairs.clerk?.holder === "you") {
      el.append(panel("You are Clerk of Works: pick the next scheme",
        para(`Three schemes are drawn. The lot picks at ${whenShort(ctx, s.pickBy)} if you do not.`),
        h("div.tw-cards", s.draw.map((k) => schemeCard(ctx, SCHEME_BY_KEY[k]!, button("Choose", () => done(ctx, clerkPick(ctx, k), `The ${SCHEME_BY_KEY[k]!.name} goes on the wall.`), { tone: "go" })))),
      ));
    } else if (s.monument) {
      const m = s.monument;
      const st = ctx.state.player.store;
      const hands = Object.entries(m.crates).sort((a, b) => b[1] - a[1]);
      const has = GOODS.filter((g) => (st[g] ?? 0) > 0);
      el.append(panel(`The monument | course ${monumentCourses(s)} | ${m.total} crates`,
        screen([
          `STANDS    ${plural(monumentCourses(s), "course")} of ${T.course} crates. ${T.course - (m.total % T.course)} to the next course.`,
          `TAKES     any crate of any good. It has no fixed size, and it is never finished.`,
          `EARNS     no shares and no dividend. Your name on the plaque, and the Register for the crate that closes a course.`,
          `THIS WEEK ${plural(m.week === ctx.week() ? m.weekCrates : 0, "crate")} placed. Yours in all: ${m.crates.you ?? 0}.`,
          `ON HAND   ${storeLine(ctx)}`,
        ], { title: "Every bay on the wall is built" }),
        h("div.row", has.length ? has.flatMap((g) => [
          button(`Put in ${qty(1, g)}`, () => done(ctx, placeMonument(ctx, "you", g, 1)), { tone: "go" }),
          (st[g] ?? 0) > 1 ? button(`All ${st[g]} ${goodName(g)}`, () => done(ctx, placeMonument(ctx, "you", g, st[g] ?? 0))) : null,
        ]) : [note("Your store is empty. Crates reach it by a run in Trade.")]),
        hands.length ? table(["Hand", "Street", "Crates"], hands.slice(0, 12).map(([w, n]) => [h("span", h("span.tw-sw", { style: { background: colourOf(ctx, w) } }), whoOf(ctx, w)), crewName(ctx, w), String(n)])) : note("Nobody has placed a crate on the monument yet."),
      ));
    } else el.append(panel("No scheme under scaffold", para("The next scheme is being chosen.")));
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
    toast(`${res.crates} crate${res.crates > 1 ? "s" : ""} of ${goodName(g)}: ${res.shares} share${res.shares === 1 ? "" : "s"}${bonds.length ? `, bonds with ${bonds.join(", ")}` : ""}${res.last ? ". You placed the last crate: the star is yours" : ""}.`, "good");
    ctx.redraw();
  };
  const open = openSlots(sc);
  const openBy = (row: number) => tally(open.filter((o) => o.r === row).map((o) => sc.rows[o.r]!.slots[o.i]!.g));
  const fits = GOODS.filter((g) => (store[g] ?? 0) > 0 && openSlots(sc, g).length);
  el.append(panel(`${def.name} | Scheme ${sc.no} | ${filledCount(sc)}/${slotCount(sc)} crates`,
    drawSchemeGrid(ctx, sc, (r, i) => place(sc.rows[r]!.slots[i]!.g, 1, { r, i }), can, describe),
    screen([
      `OPEN      ${["Footings", "Frame", "Fit-out"].map((n, r) => openBy(r) ? `${n}: ${openBy(r)}` : "").filter(Boolean).join(".  ") || "nothing"}`,
      `ON HAND   ${storeLine(ctx)}`,
      `EARNS     a share a crate; ${bondValue(s) === 2 ? "two" : "one"} more each for you and your neighbour when it sits`,
      `          beside or on a crate from another street. The last crate takes the star and no share.`,
    ]),
    h("div.row", fits.length ? fits.flatMap((g) => [
      button(`Put in ${goodName(g)}`, () => place(g, 1), { tone: "go", title: "On the open slot that makes most bonds" }),
      Math.min(store[g] ?? 0, openSlots(sc, g).length) > 1 ? button(`All ${Math.min(store[g] ?? 0, openSlots(sc, g).length)} ${goodName(g)}`, () => place(g, store[g] ?? 0)) : null,
    ]) : [
      note(`Nothing in your store fits an open slot. The scheme wants ${tally(open.map((o) => sc.rows[o.r]!.slots[o.i]!.g)) || "nothing yet"}. Crates reach your store by a run in Trade, bought at the gate or a dock and carried home; placing them here costs no charge.`),
      // One button for each good the open slots want: it opens Trade with that load to your store already on the run form.
      ...GOODS.filter((g) => openSlots(sc, g).length).slice(0, 3).map((g) =>
        button(`Fetch ${qty(Math.min(20, openSlots(sc, g).length), g)} in Trade`, () => ctx.go("trade", `fetch-${g}-${Math.min(20, openSlots(sc, g).length)}`), { tone: "go", title: "Opens Trade with the run to your store on the form. The run costs charge and credits; read its quote before you send it." })),
    ]),
  ));
  const total = Object.values(sc.shares).reduce((a, b) => a + b, 0);
  const holders = Object.entries(sc.shares).sort((a, b) => b[1] - a[1]);
  const mine = sc.shares.you ?? 0;
  // Shares at topping out, guessed from the shares a crate has earned so far.
  const perCrate = filledCount(sc) ? total / filledCount(sc) : 2;
  const est = def.takings ? Math.round((10 * def.takings * T.takingsToHolders) / Math.max(1, total + left * perCrate)) : 0;
  el.append(h("div.grid",
    panel("The bill",
      table(["Row", "Needs", "Placed"], sc.rows.map((r) => [r.name + (r.name === "Fit-out" && ctx.mod("town.fitOut", 1) !== 1 ? " (cut)" : ""), tally(r.slots.map((x) => x.g)), `${r.slots.filter((x) => x.by).length}/${r.slots.length}`])),
      facts([
        ["Still wants", tally(Object.entries(stillNeeds(sc)).flatMap(([g, n]) => Array(n).fill(g)))],
        ["Left", `${left} crate${left === 1 ? "" : "s"} to topping out`],
        ["Standing", def.effect],
        ["Takings", def.takings ? `${def.takings} cr a week; ${est ? `about ${est} cr` : "under 1 cr"} a week for every 10 shares once it stands` : "none: a public work, no dividend"],
        ["Chosen", sc.chosenBy === "lot" ? "by lot" : `by the Clerk of Works, ${whoOf(ctx, sc.chosenBy)}`],
      ]),
    ),
    panel("The roll",
      para(mine ? `You hold ${plural(mine, "share")} of ${total}, from ${plural(sc.crates.you ?? 0, "crate")} and ${plural(sc.bonds.you ?? 0, "bond")}.` : "You hold no shares in this scheme yet."),
      holders.length ? table(["Holder", "Street", "Crates", "Bonds", "Shares"], holders.slice(0, 10).map(([who, n]) => [
        h("span", h("span.tw-sw", { style: { background: colourOf(ctx, who) } }), whoOf(ctx, who)), crewName(ctx, who), String(sc.crates[who] ?? 0), String(sc.bonds[who] ?? 0), String(n)])) : note("Nobody has placed a crate."),
      note(s.founded.clerk
        ? `When this scheme tops out, its largest shareholder takes the Clerk's chair and picks the next scheme from three (the sitting Clerk excepted). ${holders[0] ? (holders[0][0] === "you" ? `You lead with ${mine}.` : `${whoOf(ctx, holders[0][0])} leads with ${holders[0][1]}; you are ${holders[0][1] - mine} behind.`) : ""}`
        : "The next scheme is drawn by lot until the town founds the Clerk of Works. After that the largest shareholder of each scheme picks the next."),
    ),
  ));
  recent(el, ctx);
}

function schemeCard(ctx: Ctx, def: SchemeDef, action?: HTMLElement): HTMLElement {
  return h("div.tw-card", h("b", def.name), h("div.note", `${def.width} bays, ${def.width * 8 + Math.round(def.width * 4 * ctx.mod("town.fitOut", 1))} crates`),
    para(def.effect), note(def.takings ? `Takings ${def.takings} cr a week.` : "No takings."), action ?? null);
}

function recent(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const standing = s.schemes.filter((x) => x.toppedOut !== undefined).reverse();
  if (!standing.length) return;
  el.append(panel("Standing on the wall",
    table(["Scheme", "Topped out", "Chosen", "Star", "Plate (most shares)", "Your shares", "Standing"], standing.map((sc) => {
      const def = SCHEME_BY_KEY[sc.key]!;
      const tot = Object.values(sc.shares).reduce((a, b) => a + b, 0);
      return [button(def.name, () => plaque(ctx, sc)), ctx.when(sc.toppedOut), sc.chosenBy === "lot" ? "by lot" : whoOf(ctx, sc.chosenBy), whoOf(ctx, sc.lastBy),
        sc.topHolder === "you" ? tag("your plate", "good") : whoOf(ctx, sc.topHolder), `${sc.shares.you ?? 0} of ${tot}`, def.effect];
    })),
  ));
}

// ---------------------------------------------------------------- the train

function trainTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  const store = ctx.state.player.store;
  const live = s.orders.filter((o) => o.leaves > now).sort((a, b) => a.leaves - b.leaves);
  if (!live.length) el.append(panel("The sidings", para("No export order is posted. The Despatch Office posts the next on Monday at 06.00.")));
  for (const o of live) {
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
      para(mineN ? `You have loaded ${plural(mineN, "crate")}:${valueAt(true)} cr if it leaves full, ${valueAt(false)} cr if short.` : "You have loaded nothing on this train."),
      h("h4", "Manifest by street"),
      table(["Street", ...o.goods.map((x) => goodName(x.g)), "Loaders"], ctx.state.crews.map((c, i) => {
        const ids = Object.keys(o.loaders).filter((w) => ctx.resident(w)?.crewId === c.id);
        return [h("span", h("span.tw-sw", { style: { background: STREET_COLOURS[i] ?? CHEST_COLOUR } }), ctx.state.town.streets[i] ?? c.name),
          ...o.goods.map((x) => String(ids.reduce((a, w) => a + (o.loaders[w]?.[x.g] ?? 0), 0))), ids.map((w) => whoOf(ctx, w)).join(", ")];
      })),
    ));
  }
  if (hatchOpen(ctx)) {
    el.append(panel("The Stores hatch",
      para("The conveyor runs to the gate, and the Stores have opened a hatch by the sidings. Credits only."),
      table(["Item", "Price", ""], HATCH.map((x) => [h("span", h("b", x.name), h("div.note", x.piece.rule)), `${x.price} cr`,
        button("Buy", () => done(ctx, buyHatch(ctx, x.key), `${x.name} issued to your kit.`), { disabled: ctx.state.player.credits < x.price })])),
    ));
  }
  if (s.trains.length) {
    el.append(panel("Trains gone",
      table(["Left", "Train", "Crates", "Paid", "Most loaded"], [...s.trains].reverse().slice(0, 10).map((t) => [ctx.when(t.shift), h("span", `${t.label} `, t.full ? tag("full", "good") : tag("short", "bad")), `${t.loaded}/${t.need}`, `${t.paid} cr`, whoOf(ctx, t.top)])),
    ));
  }
}

// ---------------------------------------------------------------- the meeting hall

function hallTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const meet = nextMeeting(ctx);
  const store = ctx.state.player.store;
  const c = s.charter;
  el.append(h("div.grid",
    panel(`Agenda | town meeting, ${whenShort(ctx, meet)}`,
      h("ol", agenda(ctx).map((x) => h("li", x))),
      note("The meeting is resolved at its whistle. What is on the list then is what passes.")),
    panel("The last meeting",
      s.lastMeeting ? h("div", note(ctx.when(s.lastMeeting.shift)), h("ol", s.lastMeeting.lines.map((x) => h("li", x)))) : note("The town has not met yet.")),
  ));
  if (c) {
    const def = CHARTER_BY_KEY[c.what];
    const got = subscribed(c);
    const subs = Object.entries(c.subs).sort((a, b) => b[1] - a[1]);
    const room = c.fee - got;
    el.append(panel(`Charter on the table: ${def.name}`,
      screen([
        `CHARTER   ${def.name}, raised by ${whoOf(ctx, c.raisedBy)} ${ctx.when(c.raised)}`,
        `GIVES     ${def.gives}`,
        `FEE       ${c.fee} cr by subscription, paid to the Company for good`,
        `OVER      the list stays open: put in what you choose. Anything over the fee is paid into the town's chest`,
        `CLOSES    at the town meeting, ${whenShort(ctx, meet)}. Short of the fee, every subscription is handed back.`,
      ]),
      bar(Math.min(got, c.fee), c.fee, got > c.fee ? `${got} cr subscribed: the fee of ${c.fee} cr is met, ${got - c.fee} cr over for the chest` : `${got}/${c.fee} cr subscribed`),
      h("div.row", [100, 300, 1000, 2400].map((n) => button(`Subscribe ${n} cr`, () => done(ctx, subscribe(ctx, "you", n), `Subscribed ${n} cr.`), { disabled: ctx.state.player.credits < n })),
        GOODS.filter((g) => (store[g] ?? 0) > 0).slice(0, 3).map((g) => button(`Put in ${qty(1, g)} (${gate(ctx, g)} cr)`, () => done(ctx, subscribeCrates(ctx, "you", g, 1)), { disabled: room <= 0 }))),
      note(`For you: your name on the founders' plaque in the square, in order of what you gave, and a founders' card on your mantelpiece. For the town: ${def.gives}`),
      subs.length ? table(["Subscriber", "Street", "Gave"], subs.slice(0, 12).map(([w, n]) => [whoOf(ctx, w), crewName(ctx, w), `${n} cr`])) : note("Nobody has subscribed yet."),
    ));
  } else {
    const av = available(s);
    el.append(panel("No charter on the table",
      para(`A meeting may found one thing. Raise a charter and the town subscribes to it until the meeting, ${whenShort(ctx, meet)}. The three chairs are founded first and in order.`),
      av.length ? h("div.tw-cards", av.map((k) => {
        const d = CHARTER_BY_KEY[k];
        return h("div.tw-card", h("b", d.name[0]!.toUpperCase() + d.name.slice(1)), h("div.note", `${10 * Math.round((d.fee * (built(s, "clockTower") ? 0.9 : 1)) / 10)} cr by subscription`), para(d.gives),
          button("Raise the charter", () => done(ctx, raiseCharter(ctx, k, "you"), `You raise the charter for ${d.name}.`), { tone: "go" }));
      })) : note("Everything on the list is founded."),
    ));
  }
  // Chairs.
  const now = ctx.state.clock.shift;
  el.append(panel("Chairs",
    table(["Chair", "Founded", "Held by", "Term to", "Does"], (["clerk", "treasurer", "marshal", "mayor"] as ChairKey[]).map((k) => {
      const f = s.founded[k === "mayor" ? "mayoralty" : k];
      const t = s.chairs[k];
      return [CHAIR_NAME[k], f ? ctx.when(f.shift).replace(/^Era \d+, /, "") : tag("not founded", "dim"), t && t.until > now ? h("b", whoOf(ctx, t.holder)) : "-", t && t.until > now ? whenShort(ctx, t.until) : "-", CHAIR_DOES[k]];
    })),
    note("A resident holds one chair at a time, and never the same chair two terms running."),
    (() => {
      const mineChair = (["clerk", "treasurer", "marshal", "mayor"] as ChairKey[]).find((k) => s.chairs[k]?.holder === "you" && s.chairs[k]!.until > now);
      const where: Record<ChairKey, string> = { clerk: "You pick the next scheme on the scheme tab when this one tops out.", treasurer: "You set Monday's commission on the chest tab, and the bond issue opens in your name.", marshal: "You post the week's bounty on the chest tab.", mayor: "You pick the term's benefit below." };
      return mineChair ? para(h("b", `You hold the ${CHAIR_NAME[mineChair]}'s chair. `), where[mineChair]) : note("You hold no chair. The Clerk's goes by shares in a scheme, the Treasurer's by crates on full trains, the Marshal's by hearings won, the Mayor's by the streets' vote.");
    })(),
  ));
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
    if (e) {
      bits.push(para(`Election at the meeting, ${whenShort(ctx, e.at)}. Each street has one vote, decided by its members. A term is four weeks.`),
        e.candidates.length ? table(["Candidate", "Street", "Crates on the wall", ""], e.candidates.map((cand) => [whoOf(ctx, cand), crewName(ctx, cand), String(s.totals.placed[cand] ?? 0),
          e.votes.you === cand ? tag("your vote", "good") : button(cand === "you" ? "Vote for yourself" : `Vote for ${nameOf(ctx, cand)}`, () => done(ctx, vote(ctx, "you", cand)))])) : note("Nobody stands yet."),
        e.candidates.includes("you") ? note("You are standing.") : button("Stand for Mayor", () => done(ctx, stand(ctx, "you"), "Your name goes on the ballot.")));
    }
    el.append(panel("The mayoralty", ...bits));
  }
  // Foundings and minutes.
  const founded = CHARTERS.filter((d) => s.founded[d.key]);
  el.append(h("div.grid",
    panel("Founders' plaques",
      founded.length ? h("div", founded.map((d) => {
        const f = s.founded[d.key]!;
        return h("div.tw-card", { style: { marginBottom: "8px" } }, h("b", d.name[0]!.toUpperCase() + d.name.slice(1)), h("div.note", `Founded ${ctx.when(f.shift)}, raised by ${whoOf(ctx, f.raisedBy)}`),
          para(f.founders.slice(0, 8).map(([w, n]) => `${whoOf(ctx, w)} ${n}`).join(", ")));
      })) : note("The town has founded nothing yet. It has a gate, a wall and a notice board."),
      s.founded.memorial ? h("div", h("h4", "The memorial"), s.memorial.length ? h("ul", s.memorial.slice(-10).reverse().map((m) => h("li", `${m.name}. ${m.fight}.`))) : note("No names cut yet.")) : null,
    ),
    panel("The Minutes", s.minutes.length ? h("ul", s.minutes.slice(-12).reverse().map((m) => h("li", h("span.note", `${ctx.when(m.shift)}  `), m.text))) : note("Nothing minuted yet.")),
  ));
}

// ---------------------------------------------------------------- the chest

function chestTab(el: HTMLElement, ctx: Ctx): void {
  const s = town(ctx);
  const iss = s.issue;
  const mine = s.bonds.filter((b) => b.who === "you");
  const L = s.ledger;
  const word: Record<string, string> = { train: "the train", takings: "takings", works: "residents' pay", gate: "sales at the gate", charter: "charter fees", company: "bought from the Company", bounty: "bounties", hatch: "the Stores hatch", house: "houses", start: "purses at the start", audit: "the Audit" };
  el.append(h("div.grid",
    panel("The chest",
      facts([
        ["Balance", `${ctx.state.town.chest} cr`],
        ["Owed on bonds", `${owed(s)} cr`],
        ["Fills from", "a tenth of a full train's value, a quarter of every scheme's takings"],
        ["Pays out", s.founded.treasurer ? "bonds, the Treasurer's commissions, the Marshal's bounties, the Mayor's benefit, the relief" : "nothing until the Treasurer is founded: it only fills"],
      ]),
      h("h4", "Into and out of the town's books, this era"),
      table(["Came in", "cr"], Object.entries(L.src).filter(([k]) => k !== "start").sort((a, b) => b[1] - a[1]).map(([k, n]) => [word[k] ?? k, String(n)])),
      table(["Went out", "cr"], Object.entries(L.sink).sort((a, b) => b[1] - a[1]).map(([k, n]) => [word[k] ?? k, String(n)])),
    ),
    panel("Bonds",
      iss ? h("div",
        screen([
          `ISSUE     ${T.bondIssue} cr, opened by the Treasurer, ${whoOf(ctx, iss.by)}`,
          `RATE      ${Math.round(iss.rate * 100)} in the hundred: ${Math.round(T.bondUnit * (1 + iss.rate))} cr back for every ${T.bondUnit}`,
          `REPAID    ${whenShort(ctx, iss.due)}, from the chest`,
          `LEFT      ${iss.left} cr`,
        ]),
        h("div.row", [500, 1000, 2000].map((n) => button(`Lend ${n} cr`, () => done(ctx, lend(ctx, "you", n), `Bond bought: ${n} cr.`), { disabled: iss.left < n || ctx.state.player.credits < n }))),
        note(`For you: ${Math.round(T.bondUnit * iss.rate)} cr on every ${T.bondUnit} cr lent. For the town: the chest has your credits now, for the Treasurer's commission of crates for the wall and the Marshal's bounty.`),
        note("If the chest is short on the day, a bond is put back a week. Bonds open only while the Treasurer's chair is founded and held."),
      ) : para(s.founded.treasurer ? "No issue is open this week. The Treasurer opens one on Monday, except in the last two weeks of the era." : "The chest takes no loans until the town founds the Treasurer."),
      mine.length ? table(["Bond", "Lent", "Repays", "Due"], mine.map((b) => [`No. ${b.id}`, `${b.amount} cr`, `${b.repay} cr`, whenShort(ctx, b.due)])) : note("You hold no bonds."),
      note(`${plural(s.bonds.length, "bond")} outstanding across the town.`),
    ),
  ));
  // Chairs the player may hold that act on the chest.
  if (s.chairs.treasurer?.holder === "you") {
    el.append(panel("You are Treasurer",
      para(`On Monday you commission crates for the wall from the chest, at the gate price, in the town's name. Set this week's: now ${plural(s.commission, "crate")}.`),
      h("div.row", [0, 6, T.commissionMax].map((n) => button(`${n} crates`, () => { s.commission = n; ctx.redraw(); }, { tone: s.commission === n ? "go" : "plain" }))),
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
    divs.length ? table(["Paid", "Scheme", "To holders", "Yours"], divs.map((d) => [ctx.when(d.shift), SCHEME_BY_KEY[d.scheme]!.name, `${d.total} cr`, `${d.yours} cr`])) : note("Dividends are paid each Monday from a standing scheme's takings, by share."),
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
  const FROM: Record<string, string> = { offices: "the Offices", deep: "the Deep", lines: "the yard", goals: "an ambition", tote: "the Tote", trade: "Trade", town: "the town" };
  const fromOf = (a: { id: string; from: string }) => `From ${FROM[a.from] ?? a.from}. On the mantelpiece since ${ctx.when(s.arrived?.[a.id] ?? ctx.state.clock.shift)}.`;
  const platesMine = s.schemes.filter((x) => x.toppedOut !== undefined && x.topHolder === "you");
  const choseMine = s.schemes.filter((x) => x.chosenBy === "you");
  const stars = s.schemes.filter((x) => x.lastBy === "you");
  const chains = s.chairLog.filter((c) => c.who === "you");
  const plaques = CHARTERS.filter((d) => s.founded[d.key]?.founders.some(([w]) => w === "you"));
  el.append(h("div.grid",
    panel("The mantelpiece",
      h("ul.tw-mantel",
        p.articles.map((a) => h("li", h("b", a.name), h("span.docket", a.docket), h("span.docket", fromOf(a)))),
        platesMine.map((sc) => h("li", h("b", `Brass plate: the ${SCHEME_BY_KEY[sc.key]!.name}`), h("span.docket", `Most shares, ${sc.shares.you ?? 0}. Topped out ${ctx.when(sc.toppedOut)}.`))),
        choseMine.map((sc) => h("li", h("b", `The plan of the ${SCHEME_BY_KEY[sc.key]!.name}, signed`), h("span.docket", `Chosen by you as Clerk of Works, ${ctx.when(sc.opened)}.`))),
        s.monument?.crates.you ? h("li", h("b", "A rubbing from the monument's plaque"), h("span.docket", `${plural(s.monument.crates.you, "crate")} of yours in it.`)) : null,
        stars.map((sc) => h("li", h("b", `A star from the ${SCHEME_BY_KEY[sc.key]!.name}`), h("span.docket", `Last crate placed ${ctx.when(sc.toppedOut)}.`))),
        chains.map((c) => h("li", h("b", c.chair === "mayor" ? "The Mayor's chain" : `The ${CHAIR_NAME[c.chair]}'s seal`), h("span.docket", `Held ${whenShort(ctx, c.from)} to ${whenShort(ctx, c.until)}.`))),
        plaques.map((d) => h("li", h("b", `Founders' card: ${d.name}`), h("span.docket", `You gave ${s.founded[d.key]!.founders.find(([w]) => w === "you")?.[1] ?? 0} cr.`))),
      ),
      !p.articles.length && !stars.length && !chains.length && !plaques.length && !platesMine.length && !choseMine.length ? note("The mantelpiece is bare. Things carried home from the Offices and the Deep stand here with their dockets, beside stars from the wall.") : null,
      note(`Locker: ${p.kit.length} piece${p.kit.length === 1 ? "" : "s"} of kit.`),
    ),
    panel("Rooms",
      para("A house starts with a front room. Each other room is fitted out once, with crates and credits, and stays through the Audit."),
      table(["Room", "Takes", "Gives", ""], ROOMS.map((r) => [r.name, `${Object.entries(r.goods).map(([g, n]) => qty(n ?? 0, g as Good)).join(", ")}, ${r.credits} cr`, r.gives,
        s.house.rooms.includes(r.key) ? tag("fitted", "good") : button("Fit out", () => done(ctx, fitRoom(ctx, r.key), `${r.name} fitted out.`))])),
      note(`Charge bank ${p.chargeMax}. On hand: ${storeLine(ctx)}.`),
    ),
  ));
  el.append(panel(`${street}: the neighbours`,
    h("ul", streetOrder(neighbours.map((r) => r.id)).map((id, i) => [ctx.resident(id)!, i] as const).filter(([r]) => r.id !== "you").map(([r, i]) => {
      const chair = Object.entries(s.chairs).find(([, t]) => t?.holder === r.id && t.until > ctx.state.clock.shift);
      const bits = [`${plural(s.totals.placed[r.id] ?? 0, "crate")} on the wall`, plural(s.totals.stars[r.id] ?? 0, "star"), `${plural(s.totals.loaded[r.id] ?? 0, "crate")} loaded on trains`];
      return h("li", h("b", `No. ${i + 1}, ${r.name}`), ` (${r.habit}). ${bits.join(", ")}.${chair ? ` Holds the chair of ${CHAIR_NAME[chair[0] as ChairKey]}.` : ""}`);
    })),
    note("Other streets: " + ctx.state.town.streets.filter((x) => x !== street).map((st) => {
      const rs = ctx.state.residents.filter((r) => r.street === st);
      return `${st}, ${plural(rs.length, "house")}, ${plural(rs.reduce((a, r) => a + (s.totals.placed[r.id] ?? 0), 0), "crate")} on the wall`;
    }).join("; ") + "."),
  ));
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
    if (mine) {
      if (s.house.rooms.includes("attic")) root.append(svg("rect", { x: x + w / 2 - 16, y: top - 30, width: 32, height: 22, fill: "#f3d27c", stroke: "#1b2622" }));
      if (s.house.rooms.includes("kitchen")) {
        root.append(svg("rect", { x: x + w - 6, y: g - 64, width: 22, height: 64, fill: "#7d5747", stroke: "#1b2622" }));
        root.append(svg("rect", { x: x + w, y: g - 50, width: 10, height: 14, fill: "#f3d27c" }));
      }
      if (s.house.rooms.includes("shed")) {
        root.append(svg("rect", { x: x + w + 18, y: g - 40, width: Math.max(18, HW - w - 22), height: 40, fill: "#5a4830", stroke: "#1b2622" }));
      }
      root.append(svg("rect", { x: x + 12, y: top + 66, width: 46, height: 8, fill: "#4f7a4a" }));
    }
  });
  return root;
}

/** House order along the street: one neighbour, then you, then the rest. */
function streetOrder(ids: string[]): string[] {
  const others = ids.filter((x) => x !== "you");
  return [...others.slice(0, 1), ...(ids.includes("you") ? ["you"] : []), ...others.slice(1)];
}

void streetIdx; void SCHEMES;
