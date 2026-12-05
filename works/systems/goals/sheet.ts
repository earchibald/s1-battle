/**
 * The day sheet and its three offers (docs/works-book/src/visit.md, "One posting a shift"). DOM-free.
 *
 * Trade builds the sheet: the rows, the offers, the order of call. By the keeper's leave this file imports those pure
 * functions from trade's rules and nothing else of trade's. What goals adds: an open ask to you is the crew-or-neighbour
 * offer; the offers are noted for each box until its whistle, and the Shift Report then says what the posting did (YOURS)
 * and gives one PASSED line for each offer not taken.
 * Offers are never sorted by pay: the Company, the town, then your crew or a neighbour, as the part prints them.
 */
import type { Ctx, Posting } from "../../core/types";
import {
  boxHead as tradeBoxHead, callPlace as tradeCallPlace, firstOpenBox, ordinal, postOffer, sheetRows as tradeRows, slice as tradeSlice, threeOffers,
  type Offer as TradeOffer,
} from "../../places/trade/rules";
import { nameOf, nb, openTo, type Slip } from "./neighbours";
import { slice } from "./rules";

export type Asker = "company" | "crew" | "town";
export const ASKERS: Asker[] = ["company", "town", "crew"];
export interface Offer {
  asker: Asker;
  /** "THE COMPANY", "THE TOWN", "YOUR CREW", "A NEIGHBOUR". */
  label: string;
  text: string;
  pay?: string;
  /** The box it is for. */
  at: number;
  /** The posting it makes: one press puts it in the box. */
  post?: Posting;
  /** Trade's own offer, for postOffer. */
  trade?: TradeOffer;
  /** An ask to you: answered on the slip itself. */
  slip?: Slip;
}
/** An offer as the goals slice keeps it until its whistle, for the report's PASSED lines. */
export interface OfferNote { asker: Asker; label: string; text: string; kind?: string; ref?: string; slip?: string }

export const boxHead = (ctx: Ctx, at: number) => { try { return tradeBoxHead(ctx, at); } catch { return String(at); } };
export { ordinal };

/** The person's boxes and their crew-mates', as the crew sees them. Postings are shown to the crew and nobody else. */
export function sheetRows(ctx: Ctx): { who: string; name: string; you: boolean; cells: { at: number; label: string | null; kind?: string }[] }[] {
  return tradeRows(ctx, "you").map((r) => ({ who: r.who, name: r.name, you: r.who === "you", cells: r.boxes.map((b) => ({ at: b.at, label: b.posting?.label ?? null, ...(b.posting ? { kind: b.posting.kind } : {}) })) }));
}
/** The first of the person's boxes that holds no posting, or null when all three are filled. */
export function openBox(ctx: Ctx): number | null { return firstOpenBox(ctx, "you"); }
/** The person's place on the Company's call at a whistle. */
export function callPlace(ctx: Ctx, at: number): { n: number; of: number } | null {
  try { const c = tradeCallPlace(ctx, "you", at); return c && c.of ? { n: c.place, of: c.of } : null; } catch { return null; }
}

const firstSentence = (t: string) => t.split(/(?<=\.) /)[0]!.replace(/\.$/, "");
const money = (n: number) => (n > 0 ? `${n} cr` : n < 0 ? `${-n} cr out` : undefined);

/**
 * The three offers for the open box: one from each asker that has work open. An ask to you leads the crew-or-neighbour
 * offer (a crew-mate's ask to stand, say); otherwise trade's crew or neighbour offer stands.
 */
export function offers(ctx: Ctx, _ext: unknown = null): Offer[] {
  const st = ctx.state;
  const at = openBox(ctx);
  if (at === null) return [];
  const three = threeOffers(ctx, "you");
  const wrap = (asker: Asker, label: string, o: TradeOffer): Offer => ({ asker, label, text: o.text.replace(/\.$/, ""), at, ...(money(o.pay) ? { pay: money(o.pay) } : {}), post: o.posting, trade: o });
  const out: Offer[] = [];
  if (three.company) out.push(wrap("company", "THE COMPANY", three.company));
  if (three.town) out.push(wrap("town", "THE TOWN", three.town));
  const ask = openTo(nb(ctx), "you").sort((a, b) => a.until - b.until)[0];
  if (ask) {
    const r = st.residents.find((x) => x.id === ask.from);
    out.push({ asker: "crew", label: r?.crewId === st.player.crewId ? "YOUR CREW" : "A NEIGHBOUR", at, slip: ask, text: `${nameOf(st, ask.from)} asks: ${firstSentence(ask.text)}` });
  } else if (three.crew) {
    out.push(wrap("crew", three.crew.asker === "neighbour" ? "A NEIGHBOUR" : "YOUR CREW", three.crew));
  }
  return out;
}
/** Put an offer in its box. */
export function takeOffer(ctx: Ctx, o: Offer): { ok: boolean; why?: string } {
  if (o.trade) return postOffer(ctx, "you", o.at, o.trade);
  if (o.post) return ctx.post("you", o.at, o.post);
  return { ok: false, why: "That offer is answered on its slip." };
}

/** Keep what was offered for a box until its whistle, so that the report can say what was passed over. */
export function noteOffers(ctx: Ctx, list: Offer[]): void {
  const s = slice(ctx);
  if (!list.length) return;
  const at = list[0]!.at;
  (s.offers ??= {})[String(at)] = list.map((o) => ({
    asker: o.asker, label: o.label, text: o.text, ...(o.post ? { kind: o.post.kind, ...(o.post.ref ? { ref: o.post.ref } : {}) } : {}), ...(o.slip ? { slip: o.slip.id } : {}),
  }));
  const keys = Object.keys(s.offers).map(Number).sort((a, b) => a - b);
  for (const k of keys.slice(0, Math.max(0, keys.length - 6))) delete s.offers[String(k)];
}
/**
 * At a whistle: what the person's posting did, and one PASSED line for each offer noted for that box and not taken.
 * Trade's settling (its `mine` list) says what a trade posting did; for any other posting the box's label is said.
 * Call while the box still holds its posting (the core clears settled boxes after EV.whistle).
 */
export function settleOffers(ctx: Ctx, at: number): { yours: string; passed: string[] } {
  const st = ctx.state, s = slice(ctx), n = nb(ctx), bot = st.player.bot.name;
  const p = ctx.posting("you", at);
  let mine: { label: string; net: number; note?: string } | undefined;
  try { mine = tradeSlice(ctx).mine?.find((d) => d.at === at); } catch { mine = undefined; }
  const yours = mine
    ? `${bot} ${mine.label}${mine.net ? `. ${mine.net > 0 ? `${mine.net} cr paid out` : `${-mine.net} cr laid out`}` : ""}${mine.note ? ` (${mine.note})` : ""}.`
    : p ? `${bot}: ${p.label}.` : `The box was open. ${bot} did no work this shift.`;
  const noted = s.offers?.[String(at)] ?? [];
  const passed: string[] = [];
  for (const o of noted) {
    const slipped = o.slip ? n.slips.find((x) => x.id === o.slip) : undefined;
    const taken = slipped ? slipped.status === "done" : !!p && !!o.kind && p.kind === o.kind && (p.ref ?? "") === (o.ref ?? "");
    if (taken) continue;
    const after = slipped ? (slipped.status === "open" ? " It is still open." : slipped.status === "lapsed" ? " It lapsed." : " You left it.") : "";
    passed.push(`${o.label}: ${o.text}.${after}`);
  }
  if (s.offers) delete s.offers[String(at)];
  return { yours, passed };
}
