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
  boxHead as tradeBoxHead, callPlace as tradeCallPlace, firstOpenBox, ordinal, passedConsequence, postOffer, sheetRows as tradeRows, slice as tradeSlice, threeOffers,
  type Offer as TradeOffer,
} from "../../places/trade/rules";
import { nameOf, nb, openTo, type Slip } from "./neighbours";
import { inbox } from "./pin";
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
/** An offer as the goals slice keeps it until its whistle, for the report's PASSED lines. `for` is the town's purpose ("train", "wall"). */
export interface OfferNote { asker: Asker; label: string; text: string; kind?: string; ref?: string; slip?: string; for?: string }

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
 * A sale of the crew's own crates at the gate or a Company bin is paid at the gate's price on the whistle, which may
 * move a credit or two by then (fix5, play5: "Pays: 32 cr" and then 34 paid): its pay is printed as "about".
 */
export function floats(o: TradeOffer): boolean {
  const p = o.posting;
  return p.kind === "crew" && String(p.data?.from ?? "").startsWith("dock:") && p.data?.to !== "store" && !/feeding/.test(o.text);
}

/**
 * The three offers for the open box: one from each asker that has work open. An ask to you leads the crew-or-neighbour
 * offer (a crew-mate's ask to stand, say); otherwise trade's crew or neighbour offer stands.
 */
export function offers(ctx: Ctx, _ext: unknown = null): Offer[] {
  const st = ctx.state;
  const at = openBox(ctx);
  if (at === null) return [];
  const three = threeOffers(ctx, "you");
  const wrap = (asker: Asker, label: string, o: TradeOffer): Offer => ({ asker, label, text: o.text.replace(/\.$/, ""), at, ...(money(o.pay) ? { pay: `${floats(o) && o.pay > 0 ? "about " : ""}${money(o.pay)}` } : {}), post: o.posting, trade: o });
  const out: Offer[] = [];
  // Keeper four, ruling R9: a box left open is worked on the Company's waybill as the call gives it, so the Company's
  // row is said, not offered: nobody need press for the ordinary wage.
  if (three.company) {
    const c = callPlace(ctx, at);
    out.push({ asker: "company", label: "LEFT OPEN", at, text: `The Company's waybill at the call${c ? `, ${ordinal(c.n)} of ${c.of}` : ""}. The best now pays ${three.company.pay} cr; an earlier name may take it first`, pay: `about ${three.company.pay} cr` });
  }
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
    ...(o.post?.data?.for !== undefined ? { for: String(o.post.data.for) } : o.asker === "town" && /\btrain\b/i.test(`${o.post?.label ?? ""} ${o.text}`) ? { for: "train" } : {}),
  }));
  const keys = Object.keys(s.offers).map(Number).sort((a, b) => a - b);
  for (const k of keys.slice(0, Math.max(0, keys.length - 6))) delete s.offers[String(k)];
}
/**
 * Why credits were laid out on a posting, when trade's record gives no reason (R7: "8 cr laid out" with nothing said).
 * Read off the box's own posting: a dock the crew no longer holds was bought from, the gate sells, tolls are paid.
 */
export function laidOutWhy(ctx: Ctx, p: Posting | null): string {
  const from = String(p?.data?.from ?? "");
  const line = from.startsWith("dock:") ? ctx.state.lines.find((l) => l.id === from.slice(5)) : undefined;
  // Said as it stood at the call: a Company dock sells its crates, and a dock another crew held by then was theirs. The
  // crew may never have held the line (fixer2: "no longer your crew's" of a line it never had).
  if (line && !line.holder) return `for crates bought off the Company's ${line.id} dock`;
  if (line?.holder && line.holder !== ctx.state.player.crewId) return `Line ${line.id} was ${ctx.crew(line.holder)?.name ?? "another crew"}'s at the call, so its crates were bought off the dock`;
  if (from === "gate") return "for crates bought at the gate";
  if (from.startsWith("dock:")) return "for tolls at the junctions on the way";
  return "for crates bought and tolls on the way";
}
/**
 * fix5 (play5: YOURS read "TIN OPENER: HEARING, Line 7-A." and the result was only on the hooter): a box the yard filled
 * with a hearing says what the hearing did, off the fixture it was entered for: won or lost, against what, in how long,
 * and whether the line was kept or taken. Null when the box held no hearing or it has no result yet.
 */
export function hearingWords(ctx: Ctx, p: Posting): string | null {
  if (p.kind !== "hearing" || !p.ref) return null;
  const fx = (ctx.state.fixtures ?? []).find((f) => f.id === p.ref);
  if (!fx?.result) return null;
  const mine = (f: { owner?: string }) => f.owner === "you";
  const me = mine(fx.a) ? fx.a : mine(fx.b) ? fx.b : null;
  const line = (p.label.match(/Line ([\w-]+)/) ?? [])[1];
  const where = line ? ` at Line ${line}` : "";
  const name = me?.name ?? ctx.state.player.bot.name;
  const won = me && fx.result.winner === me.id, drawn = fx.result.winner === null;
  const how = drawn ? "drew" : !me ? "stood" : won ? "won" : "lost";
  const head = `${name} ${how} the hearing${where}`;
  return `${head}. ${fx.result.summary}`.replace(/\.\.$/, ".");
}
/**
 * At a whistle: what the person's posting did (YOURS), and what happened because of the offers noted for that box and
 * not taken (PASSED, keeper three R4). Trade says what came of its own offers (`passedConsequence`); a town offer for
 * the train is remembered until the train leaves, and a line is printed only if it left short; an ask to you says its
 * consequence when it lapses or is left (neighbours.ts). An offer passed with nothing coming of it prints nothing.
 * Call while the box still holds its posting (the core clears settled boxes after EV.whistle).
 */
export function settleOffers(ctx: Ctx, at: number): { yours: string; passed: string[] } {
  const st = ctx.state, s = slice(ctx), bot = st.player.bot.name;
  const p = ctx.posting("you", at);
  let mine: { label: string; net: number; note?: string } | undefined;
  try { mine = tradeSlice(ctx).mine?.find((d) => d.at === at); } catch { mine = undefined; }
  const why = mine && mine.net < 0 && !mine.note ? laidOutWhy(ctx, p) : "";
  const spent = mine && mine.net < 0 ? `${-mine.net} cr laid out${why ? (why.startsWith("for ") ? ` ${why}` : `. ${why}`) : ""}` : "";
  const heard = !mine && p ? hearingWords(ctx, p) : null;
  const yours = mine
    ? `${bot} ${mine.label}${mine.net ? `. ${mine.net > 0 ? `${mine.net} cr paid out` : spent}` : ""}${mine.note ? ` (${mine.note})` : ""}.`
    : heard ?? (p ? `${bot}: ${p.label}.` : `The box was open, and your lamp out: a house whose lamp is out works no boxes.`);
  const noted = s.offers?.[String(at)] ?? [];
  const passed: string[] = [];
  for (const o of noted) {
    if (o.slip) continue;
    const taken = !!p && !!o.kind && p.kind === o.kind && (p.ref ?? "") === (o.ref ?? "");
    if (taken) continue;
    if (o.asker === "town") { if (o.for === "train") inbox(ctx).train.push(at); continue; }
    if (!o.kind) continue;
    let line: string | null = null;
    try { line = passedConsequence(ctx, "you", at, o.kind, o.ref ?? ""); } catch { line = null; }
    if (line) passed.push(line);
  }
  if (s.offers) delete s.offers[String(at)];
  return { yours, passed };
}
