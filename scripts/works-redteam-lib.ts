/**
 * Shared by the red-team scripts (scripts/works-redteam-*.ts): a world, a reload through the save, a valuation, and one
 * scripted policy for each place. Under the day sheet (docs/works-book/src/visit.md) a machine does one job a shift: a
 * trade policy fills the resident's open boxes with postings, which cost no charge and are settled at their whistles in
 * the order of call. Visits in person (below, the Offices, the yard) spend no more than the charge they are handed.
 * Nothing here edits the game.
 */
import { World, newWorld } from "../works/core/world";
import { GOODS, type Ctx } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import * as TR from "../works/places/trade/rules";
import * as N from "../works/places/offices/night";
import * as E from "../works/places/offices/model";
import { scriptedVisit } from "../works/places/offices/policy";
import * as R from "../works/places/deep/rules";
import { TUNE } from "../works/places/deep/data";
import * as L from "../works/places/lines/rules";
import * as TM from "../works/places/tote/model";
import { decimal, offer, earlyOpen, type Side } from "../works/places/tote/rules";

export { TR, N, E, R, L, TM, TUNE };

/** Errors logged by the game while a red-team script runs (a handler that threw, say). Counted, and printed at the end. */
export const logged: string[] = [];
const origError = console.error;
console.error = (...a: unknown[]) => { logged.push(a.map(String).join(" ").slice(0, 200)); };
console.warn = () => {};
export const restoreConsole = () => { console.error = origError; };

export function mk(seed = 1961, people?: number): World { const w = new World(newWorld(seed, "you", people)); w.use(SYSTEMS); return w; }
/** The page loaded again from its save: a fresh World from the JSON, every system's init run again, as the page does. */
export const reload = (w: World): World => { const c = new World(JSON.parse(JSON.stringify(w.state))); c.use(SYSTEMS); return c; };

export interface Worth { credits: number; goods: number; crates: number; brass: number; tape: number; articles: number; kept: number; stakes: number; total: number }
/**
 * Credits, the store at the gate's buying price, articles that may still be sold, and open Tote stakes. Brass and tape
 * are counted apart, and so are articles kept over an Audit (they stay on the mantelpiece and cannot be sold).
 */
export function worth(ctx: Ctx): Worth {
  const st = ctx.state, p = st.player, ts = TR.slice(ctx);
  let goods = 0, crates = 0;
  for (const g of GOODS) { const n = p.store[g] ?? 0; crates += n; goods += n * TR.gatePay(st, ts, g); }
  const articles = p.articles.filter((a) => !a.kept).reduce((n, a) => n + a.worth, 0);
  const kept = p.articles.filter((a) => a.kept).reduce((n, a) => n + a.worth, 0);
  const stakes = TM.slice(ctx).slips.filter((s) => s.who === "you" && s.status === "open").reduce((n, s) => n + s.stake, 0);
  return { credits: p.credits, goods, crates, brass: p.brass, tape: p.punchTape, articles, kept, stakes, total: p.credits + goods + articles + stakes };
}

export type Policy = (w: World) => void;
/** Run a policy with no more than `cap` of the charge in hand; what it does not spend is handed back. */
export function capped(w: World, cap: number, policy: Policy): number {
  const p = w.state.player, have = p.charge, give = Math.max(0, Math.min(have, cap));
  p.charge = give;
  try { policy(w); } finally { const left = p.charge; p.charge = have - give + left; }
  return have - p.charge;
}

// ---------------------------------------------------------------- the day sheet
/** The resident's boxes still open. */
export const openBoxes = (ctx: Ctx, who = "you"): number[] => ctx.boxes().filter((at) => !ctx.posting(who, at));
/** An offer that pays credits for the posting: a Company ticket, a crew's crates carried off its dock to a sale, a neighbour's want for credits. */
export function paysCredits(o: TR.Offer): boolean {
  if (o.asker === "town" || o.posting.kind === "guard") return false;
  if (o.posting.kind === "crew") { const to = String(o.posting.data?.to ?? ""); return String(o.posting.data?.from ?? "").startsWith("dock:") && to !== "store" && !(o.text.includes("feeding")); }
  if (o.posting.kind === "want") return o.posting.data?.favour === undefined && !o.text.includes("for a favour");
  return true;
}
/**
 * Fill open boxes with the offer `choose` picks from what is open now: every open box, or (`nextOnly`) only the next
 * whistle's, as a resident who looks in at every whistle does. Returns the postings made.
 */
export function fillBoxes(w: World, choose: (ctx: Ctx) => TR.Offer | undefined, who = "you", nextOnly = false): number {
  let n = 0;
  const boxes = nextOnly ? openBoxes(w.ctx, who).filter((at) => at === w.ctx.boxes()[0]) : openBoxes(w.ctx, who);
  for (const at of boxes) { const o = choose(w.ctx); if (o && TR.postOffer(w.ctx, who, at, o).ok) n++; }
  return n;
}
/** The best-paid offer on the whole board: what "a posting a box chosen for pay" means. */
export const bestPaid = (ctx: Ctx): TR.Offer | undefined => TR.wholeBoard(ctx).filter(paysCredits).sort((a, b) => b.pay - a.pay)[0];
/** The Company's offer as the sheet prints it first: the top row, pressed without reading. */
export const companyFirst = (ctx: Ctx): TR.Offer | undefined => TR.companyOffers(ctx)[0];
/** A posting a box chosen for pay, the next box only, at every whistle: the keen resident. Costs no charge. */
export const tradeSkilled: Policy = (w) => { fillBoxes(w, bestPaid, "you", true); };
/** A posting a box chosen for pay in every open box, three whistles ahead: one reading for three boxes. */
export const tradeAhead: Policy = (w) => { fillBoxes(w, bestPaid); };
/** The top row of the Company's offers in every open box. */
export const tradeFirst: Policy = (w) => { fillBoxes(w, companyFirst); };
/** The next box: a posting that carries the crew's own crates off its docks, the best-paid, or else the best-paid of anything. */
export const haulDocks: Policy = (w) => {
  fillBoxes(w, (ctx) => TR.crewOffers(ctx, "you").filter((o) => String(o.posting.data?.from ?? "").startsWith("dock:") && o.pay > 0).sort((a, b) => b.pay - a.pay)[0] ?? bestPaid(ctx), "you", true);
};

// ---------------------------------------------------------------- the yard
/** Keep up to `claims` claims of your own filed, on the line with the best trial-fight chance, and fill the boxes for pay. */
export function linesPolicy(claims: number): Policy {
  return (w) => {
    const ctx = w.ctx, st = w.state;
    haulDocks(w);
    const mine = L.yourClaims(ctx).filter((c) => c.who === "you").length;
    if (mine >= claims) return;
    const me = L.playerFighter(ctx);
    const opts = st.lines.filter((l) => L.canFile(ctx, l).ok).map((l) => ({ l, p: L.chance(ctx, me, L.holderEntry(ctx, l)) })).sort((a, b) => b.p - a.p);
    if (!opts.length || opts[0]!.p < 0.5) return;
    L.fileClaim(ctx, opts[0]!.l.id);
  };
}

// ---------------------------------------------------------------- the Offices
/** A scripted visit with a tender, to the dearest department open; articles are sold at the hatch unless `keep`. */
export function officesPolicy(tender = "fixer", keep = false): Policy {
  return (w) => {
    const ctx = w.ctx, S = N.sl(ctx), pl = w.state.player;
    if (!keep) for (const a of [...pl.articles]) N.sell(ctx, a.id);
    if (pl.charge < 24 || S.inside) return;
    S.tender = tender;
    const open = N.openTonight(ctx), dept = open[open.length - 1]!;
    if (!N.clockIn(ctx, dept.id).ok) return;
    const s = S.night!.visit, p = N.me(ctx)!;
    scriptedVisit(s, "you");
    ctx.spendCharge(Math.min(pl.charge, p.charge - E.CH_IN), "scripted rooms and turns");
    N.sync(ctx);
    if (!keep) for (const a of [...pl.articles]) N.sell(ctx, a.id);
  };
}

// ---------------------------------------------------------------- the Deep (the machine alone, as the economy check sends it)
export type FaceJudge = (ctx: Ctx) => Parameters<typeof R.resolveFace>[1];
const alone: FaceJudge = (ctx) => R.autoFace(ctx.engine, R.faceConfig(ctx)!);
function settleFace(ctx: Ctx, judge: FaceJudge): boolean {
  for (let tries = 0; tries < 3; tries++) {
    const d = R.slice(ctx).descent;
    if (!d) return false;
    if (!d.pending) return true;
    const p = R.pendingFace(ctx)!;
    if (!R.fitForFace(d) && p.face.role !== "ambush") {
      while (d.tools.weld > 0 && !R.fitForFace(d)) { R.standOff(ctx); R.act(ctx, "weld"); return false; }
      if (R.slipPast(ctx, "fusee") === null) return true;
      R.standOff(ctx); return false;
    }
    R.resolveFace(ctx, judge(ctx));
  }
  const d = R.slice(ctx).descent;
  if (d?.pending) R.standOff(ctx);
  return !!d && !d.pending;
}
function goTo(ctx: Ctx, target: number, judge: FaceJudge): boolean {
  for (let guard = 0; guard < 40; guard++) {
    const d = R.slice(ctx).descent;
    if (!d) return false;
    if (d.visit.at === target) return true;
    const plan = R.planOf(ctx, d.level);
    const path = R.pathBetween(plan, d.visit.at, target, (a, b) => !R.wetShut(ctx, plan, a, b));
    if (!path || d.cells <= 0) return false;
    if (d.condition < 0.5 && d.tools.weld > 0) R.act(ctx, "weld");
    const level = d.level;
    const r = R.move(ctx, path[0]!);
    if (!r.ok) return false;
    if (r.what !== "moved") {
      const before = R.slice(ctx).descent?.visit.at;
      if (!settleFace(ctx, judge)) { const dd = R.slice(ctx).descent; if (!dd || dd.level !== level || dd.visit.at === before) { if (!dd || !R.fitForFace(dd)) return false; } }
    }
  }
  return false;
}
function beside(ctx: Ctx, greedy: boolean, judge: FaceJudge): void {
  const d = R.slice(ctx).descent;
  if (!d) return;
  const plan = R.planOf(ctx, d.level), here = d.visit.at;
  for (const wy of plan.chambers[here]!.ways) {
    const dd = R.slice(ctx).descent;
    if (!dd || dd.visit.at !== here || dd.cells < 4) return;
    const c = plan.chambers[wy]!;
    const want = (c.kind === "cache" && !dd.visit.seen.includes(c.id)) || (c.kind === "refuge" && !dd.visit.seen.includes(c.id) && (dd.condition < 0.75 || !R.carryEmpty(dd.carried)))
      || (greedy && c.kind === "face" && dd.visit.faces[c.id]?.done === 0 && !plan.routeFaces.includes(c.id) && dd.condition > 0.6);
    if (!want || R.wetShut(ctx, plan, here, wy)) continue;
    if (!goTo(ctx, wy, judge)) return;
    for (const id of ["cache", "cut", "mend", "bank"]) if (R.actions(ctx).some((a) => a.id === id && !a.off)) R.act(ctx, id);
    if (greedy && c.kind === "face") beside(ctx, false, judge);
    if (!goTo(ctx, here, judge)) return;
  }
}
function walkRoad(ctx: Ctx, to: number, greedy: boolean, judge: FaceJudge): boolean {
  const s = R.slice(ctx), d = s.descent; if (!d) return false;
  const road = R.pathBetween(R.planOf(ctx, d.level), d.visit.at, to) ?? [];
  for (const step of road) { beside(ctx, greedy, judge); if (!s.descent) return false; if (!goTo(ctx, step, judge)) return false; }
  beside(ctx, greedy, judge);
  return !!s.descent && s.descent.visit.at === to;
}
/**
 * One descent. `deepest` 0 rides to the deepest stop the cage has and pushes on. A number keeps the machine to that
 * level and above: it throws the insets on the way down, then works those levels in turn. `judge` settles a face
 * (the machine alone unless told otherwise).
 */
export function deepPolicy(deepest = 0, greedy = true, extraLevels = 1, judge: FaceJudge = alone): Policy {
  return (w) => {
    const ctx = w.ctx, s = R.slice(ctx);
    if (s.descent) return;
    const all = R.cageStops(ctx), stops = deepest ? all.filter((l) => l <= deepest) : all;
    if (!stops.length) return;
    const top = deepest ? Math.min(deepest, R.deepestOpen(ctx)) : 0;
    const done = top > 0 && s.insets.includes(top);
    const from = done ? stops[w.state.clock.shift % stops.length]! : stops[stops.length - 1]!;
    if (R.canStart(ctx, from) || R.startDescent(ctx, from)) return;
    const cur = (): R.Descent | null => R.slice(ctx).descent;
    if (done) { walkRoad(ctx, R.planOf(ctx, from).exit, greedy, judge); if (cur()) R.act(ctx, "ring"); return; }
    let ok = true, levelsLeft = 1 + extraLevels;
    while (ok && cur() && levelsLeft > 0) {
      const d = cur()!;
      if (s.insets.includes(d.level)) {
        if (d.level >= (deepest || 12) || !R.horizonOpen(ctx, d.level + 1) || w.state.player.charge < TUNE.shaft) { walkRoad(ctx, R.planOf(ctx, d.level).exit, greedy, judge); break; }
        ok = walkRoad(ctx, R.planOf(ctx, d.level).exit, greedy, judge) && R.act(ctx, "shaft") === null;
        continue;
      }
      ok = walkRoad(ctx, R.planOf(ctx, d.level).inset, greedy, judge);
      if (ok && cur() && R.actions(ctx).some((a) => a.id === "inset")) R.act(ctx, "inset");
      levelsLeft--;
    }
    if (cur()) R.act(ctx, "ring");
  };
}
/** Descents until the charge in hand will not buy another. */
export function deepAll(deepest = 0, judge: FaceJudge = alone): Policy {
  const one = deepPolicy(deepest, true, 1, judge);
  return (w) => { for (let k = 0; k < 4; k++) { const before = w.state.player.charge; one(w); if (w.state.player.charge === before) break; } };
}
/** One descent a visit, as the book means a visit below: the machine goes with you and the next box is spent. */
export function deepOnce(deepest = 0, judge: FaceJudge = alone): Policy { return deepPolicy(deepest, true, 1, judge); }

// ---------------------------------------------------------------- the Tote (no charge): 50 cr where 200 trials beat the price by 8 in 100
export const toteValue: Policy = (w) => {
  const ctx = w.ctx, t = TM.slice(ctx), now = w.state.clock.shift;
  for (const f of TM.board(ctx)) {
    if (!earlyOpen(f, now) || f.a.owner === "you" || f.b.owner === "you") continue;
    if (t.slips.some((s) => s.who === "you" && s.status === "open" && s.legs.some((l) => l.fid === f.id))) continue;
    const m = t.markets[f.id]; if (!m) continue;
    const p = ctx.engine.winChance(f.a, f.b, 200);
    let side: Side | null = null;
    for (const sd of ["a", "b"] as Side[]) { const o = offer(m, sd); const ps = sd === "a" ? p : 1 - p; if (o && decimal(o) * ps > 1.08) side = sd; }
    if (!side || !offer(m, side)) continue;
    TM.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side }], stake: Math.min(50, w.state.player.credits) });
  }
};

export const pad = (x: unknown, n: number) => String(x).padStart(n);
export const cr = (n: number) => `${Math.round(n).toLocaleString("en-GB")} cr`;
export type Verdict = "PROVED" | "HELD" | "GONE";
/** One line of a red-team report: PROVED (the fault is there), HELD (the rule stood) or GONE (the mechanism is gone), a short id, and the numbers. */
export function line(proved: boolean | Verdict, id: string, text: string): void {
  const v: Verdict = proved === true ? "PROVED" : proved === false ? "HELD" : proved;
  console.log(`${v.padEnd(6)} ${id.padEnd(22)} ${text}`);
}
/** The seed to run at: --seed N, or 1961. */
export function seedArg(): number { const a = process.argv.slice(2), i = a.indexOf("--seed"); return (i >= 0 ? Number(a[i + 1]) : 0) || 1961; }
