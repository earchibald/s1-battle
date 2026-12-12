/**
 * The Offices: the panels beside the stage. Your time card, what you carry, the partner signed in with you and their orders,
 * the night book. Moved out of view.ts; the time card now punches its box when a turn is played. Touches the DOM.
 */
import { button, h } from "../../ui/kit";
import type { Ctx } from "../../core/types";
import * as E from "./model";
import type { Art, Person, Visit } from "./model";
import * as N from "./night";
import { ORDERS } from "./policy";
import { ui } from "./ui";

export function timeCard(ctx: Ctx, s: Visit, p: Person): HTMLElement {
  const S = N.sl(ctx), card = S.night?.card ?? "", w = E.walksOut(s, p.room), total = card.length + p.boxes;
  const boxes: HTMLElement[] = [];
  for (let i = 0; i < total; i++) {
    const done = card[i];
    if (done) boxes.push(h(`div.ofc-box.${done === "T" ? "t" : "w"}`, { title: done === "T" ? "A turn played" : "A room walked into" }, done));
    else if (i >= total - w) boxes.push(h("div.ofc-box.out", { title: "Kept for the walk to the nearest lift" }, "w"));
    else boxes.push(h("div.ofc-box", { title: "A box to spend: a turn, or a room walked into" }));
  }
  const canClock = !p.clocked.includes(3) && p.boxes > 0;
  if (canClock) for (let i = 0; i < E.clockAddsOf(s); i++) boxes.push(h("div.ofc-box.clock", { title: "More boxes from the clock on the second landing, once" }, "+"));
  const spare = p.boxes - w;
  return h("div.ofc-card", { title: "Your own time card. A turn fills a box, and so does each room you walk into. The boxes marked w are your walk back to the nearest lift." }, boxes,
    h(`span.ofc-cost${spare <= 0 ? ".warn" : ""}`, h("b.ofc-yourcard", "YOUR TIME CARD "), p.over ? "FULL: ON OVERTIME" : `${p.boxes} left, ${E.num(w, "walk")} out: ${spare > 0 ? `${spare} to spare` : spare === 0 ? "none to spare" : "TOO FEW TO WALK OUT"}`));
}
export type Mark = (b: HTMLElement, act: string, id?: number | string, to?: number) => HTMLElement;
/** What you carry, in as few lines as it will go: hands, pockets, the tender's frame, then the tender, the ring and the sums. */
export function carryPanel(ctx: Ctx, s: Visit, p: Person, doFree: (what: N.FreeAct, id?: string) => void, mark: Mark = (b) => b, give: (a: Art) => HTMLElement | null = () => null): HTMLElement {
  const room = s.rooms[p.room]!, t = p.tender, landing = room.kind === "landing";
  const small = (label: string, f: () => void) => { const b = button(label, f); b.textContent = label; return b; };
  const row = (a: Art, where: "hand" | "pocket" | "tender", lab: HTMLElement | null) => h("div.it", lab, h("span.nm", { title: E.worth(a) }, E.worth(a)), h("span.bt",
    where === "hand" && a.hands < 2 ? small(a.hands === 0 ? "pocket" : "to tender", () => doFree("load", `#${a.id}`)) : null,
    where === "tender" ? small("to hand", () => doFree("load", `#${a.id}`)) : null,
    where !== "tender" ? give(a) : null,
    landing && a.tube ? mark(small("tube", () => doFree("tube", `#${a.id}`)), "tube", a.id) : null,
    mark(small(landing ? "shelf" : "drop", () => doFree("drop", `#${a.id}`)), landing ? "shelf" : "drop", a.id)));
  const all: [string, Art[], number, number, "hand" | "pocket" | "tender"][] = [["Hands", p.hands, E.held(p), E.HANDS, "hand"], ["Pockets", p.pockets, p.pockets.length, E.POCKETS, "pocket"], [t.name, t.load, t.load.length, t.frame, "tender"]];
  // Each place with something in it: its label on its first thing's line. The empty ones share one line.
  const empty = all.filter(([, items]) => !items.length);
  const safe = N.homeText(N.takeHome(p, false));
  return h("div.ofc-ncarry",
    all.filter(([, items]) => items.length).map(([label, items, have, cap, where]) => items.map((a, i) => row(a, where, h("span.lab.w", { title: where === "tender" ? `On your tender, the ${t.name}` : "" }, i ? "" : `${label} ${have}/${cap}`)))),
    empty.length ? h("div", empty.map(([label, , have, cap], i) => [i ? ", " : "", h("span.lab", `${label} ${have}/${cap}`)]), h("span.row2", " empty")) : null,
    h("div.row2.one", { title: `Safe whatever happens: ${E.num(p.sent.length, "thing")} up the tube, ${p.drawn} cr drawn on wage packets. If you walk out now you keep all you carry: ${N.homeText(N.takeHome(p, true))}.` }, h("span.lab", "Ring "), s.ring.length ? s.ring.map((k) => `room ${k.door}`).join(", ") : "none", s.passkeys ? `, ${E.num(s.passkeys, "pass key")}` : "",
      h("span.lab", "  Safe "), safe, h("span.lab", "  Out now "), N.homeText(N.takeHome(p, true))));
}
/** The five orders' keys, with shift held as for the free things between turns: none of W B D S T C L O. */
export const ORDER_KEY: Record<(typeof ORDERS)[number], string> = { with: "M", work: "R", watch: "K", wait: "H", home: "G" };
/** What each order has the partner do: the book's table of orders. */
export const ORDER_LINE: Record<(typeof ORDERS)[number], string> = {
  with: "walks with you and works the same room", work: "stays to finish the room when you walk on, then follows",
  watch: "walks with you and calls the watchman's torch", wait: "stays on the landing", home: "makes for the lift",
};
/** The orders on their buttons, short; the printed order is on the pointer and in the "now" line. */
export const ORDER_SHORT: Record<(typeof ORDERS)[number], string> = { with: "WITH ME", work: "WORK", watch: "WATCH", wait: "WAIT", home: "HOME" };
/** Whether an order's button is live: the same test for the press and the key. */
export const orderLive = (ctx: Ctx, q: Person, o: (typeof ORDERS)[number]): boolean => q.out === null && (!N.orderRefused(ctx, o) || N.orderOf(ctx) === o);
/** The order last pressed, said under the orders: why it was refused, or that it was given. Flashed for a moment after the press. */
export function giveOrder(ctx: Ctx, o: (typeof ORDERS)[number]): void {
  const d = N.setOrder(ctx, o), text = d.text[0] ?? (d.ok ? `${N.ORDER_LABEL[o]}.` : "That cannot be given now.");
  ui.orderFlash = { key: ui.draftKey, o, ok: d.ok, text, at: Date.now() };
  if (d.ok) ui.orderNote = { key: ui.draftKey, text };
  ctx.redraw();
}
/**
 * The partner signed in with you: who, where, their own card as one labelled line (yours is the row of boxes), what they
 * carry, the five printed orders (a refused one says why when pressed, and on hover), and what they do beside you this turn.
 */
export function mateStrip(ctx: Ctx, s: Visit, p: Person, q: Person, beside: HTMLElement | null, takeBtn: (a: Art) => HTMLElement | null): HTMLElement {
  const order = N.orderOf(ctx), w = E.walksOut(s, q.room), carry = E.carried(q).filter((a) => a.name !== "door key");
  const where = q.out !== null ? `${E.howLeft(q)}` : q.room === p.room ? `beside you${q.cover ? `, in the ${q.cover}` : ""}`
    : `${order === "wait" ? "waiting" : "now"} in room ${q.room}: things are handed over in the same room`;
  const btns = ORDERS.map((o) => {
    const why = N.orderRefused(ctx, o), live = orderLive(ctx, q, o), now = order === o;
    // A refused order stays pressable: the press says why, under the orders, where the eye is.
    const b = button(`${ORDER_KEY[o]} ${ORDER_SHORT[o]}`, () => giveOrder(ctx, o), { tone: now ? "go" : "plain", title: `${N.ORDER_LABEL[o]}. Shift ${ORDER_KEY[o]}. ${q.name} ${ORDER_LINE[o]}. One press, no charge.${!live && why ? ` Not now: ${why}` : ""}` });
    b.textContent = `${ORDER_KEY[o]} ${ORDER_SHORT[o]}`;
    if (!live) { b.classList.add("ofc-refused"); b.setAttribute("aria-disabled", "true"); }
    return b;
  });
  const f = ui.orderFlash && ui.orderFlash.key === ui.draftKey ? ui.orderFlash : null, fresh = !!f && Date.now() - f.at < 1500;
  const told = ui.orderNote && ui.orderNote.key === ui.draftKey ? ui.orderNote.text : null;
  const card = q.out === null ? `own card ${E.num(q.boxes, "box")} left, ${E.num(w, "walk")} out${q.over ? ", ON OVERTIME" : ""}${q.clocked.includes(3) ? "; clock punched" : ""}` : "";
  return h("div.ofc-mate", { title: `${q.name}'s ${card}. Not yours: yours is the row of boxes above. Safe whatever happens: ${N.homeText(N.takeHome(q, false))}. Each of you takes home what you carry.${beside ? ` ${beside.textContent}` : ""}` },
    h("div.hd", h("b", `PARTNER: ${q.name.toUpperCase()}`), h("span", `the ${q.tender.name}, ${where}`)),
    h("div.carry", card ? `${q.name}'s ${card.replace(/^own card /, "card: ").replace(/ boxes? left/, " left").replace(/ walks? out/, " out")}. ` : "",
      carry.length ? ["Carries ", carry.map((a, i) => [i ? ", " : "", E.worth(a), takeBtn(a) ? [" ", takeBtn(a)] : null]), "."] : "Carries nothing yet."),
    q.out === null ? [h("div.ords", btns), h("div.said.ofc-line", { title: `${q.name} ${ORDER_LINE[order]}.` }, h("span.now", `NOW ${N.ORDER_LABEL[order]}. `),
      f ? h(`span.${f.ok ? "ok" : "why"}${fresh ? ".ofc-flash" : ""}`, ` ${f.ok ? `${N.ORDER_LABEL[f.o]} GIVEN.` : `${N.ORDER_LABEL[f.o]} NOT GIVEN. ${f.text}`}`) : `${q.name} ${ORDER_LINE[order]}.`)] : null,
    told && !(f && !f.ok) && told !== `${N.ORDER_LABEL[order]}.` ? h("div.said.ofc-line.ok", told) : null);
}
export const logClass = (l: string): string => (/^TURN /.test(l) ? "turn" : /^Beat \d/.test(l) ? "beat" : /shown out|knocked|LOUD|OVERTIME|WATCHMAN IS|took .* out of|could not get near|held\.$|it held/i.test(l) ? "bad"
  : /picked up|pocketed|wage packet|It opens|Sent up|found the key|punched|sawed through|forced the|jacked|slipped a key|more boxes/.test(l) ? "good" : "");
/** The night book. In a pair, the partner's lines are in their colour, so that "punched the landing clock" is never read as yours. */
export function logPanel(lines: string[], q: Person | null = null, mine: Person | null = null): HTMLElement {
  const first = q ? q.name.split(" ")[0]! : null;
  const theirs = (l: string) => !!q && (l.startsWith(`${q.name} `) || l.startsWith(`${q.name}'s `) || l.startsWith(`${first} `) || l.startsWith("ORDER CHANGED")
    || (!!mine && mine.tender.name !== q.tender.name && l.startsWith(`The ${q.tender.name} `)));
  const box = h("div.ofc-log", lines.slice(-60).map((l) => {
    const cls = logClass(l), m = theirs(l) ? (cls === "bad" ? "mate.bad" : "mate") : cls;
    return h(`div${m ? "." + m : ""}`, l);
  }));
  setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
  return box;
}
export const logPush = (ctx: Ctx, lines: string[]) => { const S = N.sl(ctx); S.log.push(...lines); if (S.log.length > 60) S.log.splice(0, S.log.length - 60); };
