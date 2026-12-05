/**
 * Joins check for The Works prototype: does each system see what its neighbours do?
 *
 * Builds the real world with every system (as works-check.ts does) and plays a scripted player through a first
 * fortnight using the systems' own rule functions: file a claim and win a line, back the hearing at the Tote, see crates
 * arrive in the dock, haul them, sell a run, carry crates from a dock to the store and on to the wall, load the train,
 * put a name to a charter, clear a stray. After each deed it asserts that the neighbouring systems saw it (Induction
 * rows ticked and paid once, docket lines, notices with causes, Register entries, modifiers) and prints a table.
 *
 * The fortnight is honest play: the player gets nothing the rules do not give. Two things are staged, and said so in
 * the table: a stray is put beside the player's line by hand (strays come up from the Deep, which is not this check's
 * business), and the town's buildings are topped out in a second world with crates handed to the player, so that the
 * effects of the Tram Shed, the Reading Room, the Fire Station and the attic can be read off the town's own code.
 *
 *   npx tsx scripts/works-joins-check.ts [--seed N]
 */
import { EV, MOD } from "../works/core/keys";
import { SHIFTS_PER_WEEK, type DocketLine, type Good } from "../works/core/types";
import { World, newWorld } from "../works/core/world";
import * as L from "../works/places/lines/rules";
import * as TO from "../works/places/tote/model";
import * as TW from "../works/places/town/rules";
import * as TR from "../works/places/trade/rules";
import { SYSTEMS } from "../works/systems";
import * as G from "../works/systems/goals/rules";
import * as PR from "../works/systems/progress/rules";
import * as AU from "../works/systems/audit/rules";
import * as OF from "../works/places/offices/night";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;

let errors = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { errors++; origError(...a); };

// ---------------------------------------------------------------- the table

/** Every join looked at, in the order of the table. `was` says what was wrong before the integration pass, if anything. */
const JOINS: [id: string, label: string, was?: string][] = [
  ["claim", "Yard to Induction: a claim ticks its row as it is sealed, 300 cr once", "ticked a whistle late; the yard now says so (lines.filed)"],
  ["market", "Yard to Tote: a hearing posted by a claim is priced at once", "no price until the next whistle; the Tote now opens on lines.filed"],
  ["claimDocket", "Yard to docket: your claim is on the docket and leads to the board"],
  ["slip", "Tote to Induction: a slip ticks its row as it is taken, 150 cr once", "ticked at settlement; the Tote now says so (tote.placed)"],
  ["run", "Trade to Induction: a run sold ticks its row, 200 cr once"],
  ["road", "Trade to ambitions: a road is where from and where to, not the load", "the road carried the crate count; fixed in trade"],
  ["settle", "Yard to Tote: a hearing is fought and its slips settled at the same whistle"],
  ["hearingPays", "Tote: a slip on the winner of a hearing pays"],
  ["taken", "Yard to Register, hooter and goals: a line taken is announced with its cause"],
  ["marshal", "Yard to town: a hearing counts for whoever won it", "the town counted whoever filed, win or lose; the yard now names the winner"],
  ["output", "Yard to trade: a held line leaves your quarter on its dock to haul, and the crew hauls the rest to the gate"],
  ["haul", "Trade: your dock to your store to a sale"],
  ["wall", "Trade to town: dock, store, wall; the crate row ticks, 200 cr once"],
  ["ambition", "Town to ambitions: crates and the largest share are read from the town's book", "goals counted crates where the town counts shares; fixed in goals"],
  ["gate", "Trade to town: one gate price", "the town read a table trade never published; trade now publishes rates.gate"],
  ["train", "Town on trade's price: a full train pays a quarter over trade's best bin, a short one four fifths of the gate"],
  ["meeting", "Town to Induction: a name on a charter ticks the meeting row at once, 150 cr once", "ticked a whistle late; the town now says so (town.meeting)"],
  ["founded", "Town: a charter at the meeting sets its flag, the Register and the hooter"],
  ["strayHalf", "Strays to trade: a stray beside your line takes half into its hoard"],
  ["strayPaid", "Yard to knockon: clearing a stray pays the bounty once and the hoard to your store"],
  ["strayDocket", "Docket: a stray at your line is one line, not two", "the yard and knockon each wrote it; goals keeps the yard's"],
  ["docketGo", "Docket: every line of the yard, trade, town, Tote and goals lands on a real view and states its pay"],
  ["docketDup", "Docket: nothing is listed twice"],
  ["tram", "Town to trade: the Tram Shed and the Mayor's fares each take one charge off a run", "the Mayor's tenth rounded away to nothing; trade rounds the set-off down"],
  ["attic", "Town to trade: the attic adds 20 crates to the store", "trade ignored town.storeBonus"],
  ["early", "Town to trade: with the Reading Room the rates are posted on Sunday and kept on Monday", "trade ignored trade.ratesEarly"],
  ["fireHalf", "Yard to trade: a line alight makes half, and the fire spreads with no Fire Station", "new: nothing in the works could catch fire, so the Fire Station had nothing to do"],
  ["fireStation", "Town to yard: the Fire Station has a fire out before it spreads", "the yard ignored lines.fireStation"],
  ["stampsTrade", "Docket to trade: stamps exchanged in the docket's book count with trade's favours", "new in round three"],
  ["fittedBuild", "Bench to docket: the resident's card names the fitted machine in the engine's words", "new in round three"],
  ["wallOrder", "Tickets to town: a loaded wall order puts spare crates on the wall at the whistle", "new in round three"],
  ["marchTown", "Audit to town: in weeks 7 and 8 schemes stop and the monument course opens", "new in round three"],
  ["marchYard", "Audit to yard and docket: the Audit's claims are fixtures and its job is on the docket", "new in round three"],
  ["keptAudit", "Audit: tickets stand and articles are kept, but a kept article is not sold again", "articles carried an era's credits across the Audit"],
  ["errors", "No whistle or handler threw, and the state stays JSON"],
];
const result: Record<string, { ok: boolean; note: string }> = {};
/** Record a join. The first note is kept; a later failure overrides a pass. */
function join(id: string, ok: boolean, note = ""): void {
  const r = result[id];
  if (!r) result[id] = { ok, note };
  else if (!ok && r.ok) result[id] = { ok: false, note: note || r.note };
}
const once: Record<string, boolean> = {};

// ---------------------------------------------------------------- the world and what it is heard to say

const world = new World(newWorld(seed));
world.use(SYSTEMS);
const ctx = world.ctx;
const S = () => world.state;
const P = () => world.state.player;
const ind = () => G.slice(ctx).ind;
const store = (g: Good) => P().store[g] ?? 0;
const NAV = new Set(world.systems.filter((s) => s.nav).map((s) => s.id));
const MINE = new Set(["goals", "lines", "trade", "town", "tote"]);

const heard: Record<string, any[]> = {};
for (const ev of [EV.runSold, EV.placed, EV.lineTaken, EV.lineOutput, EV.hearing, EV.train, EV.founded, EV.strayCleared, EV.bet, EV.toppedOut, "lines.filed", "tote.placed", "town.meeting"]) {
  ctx.on(ev, (p) => (heard[ev] ??= []).push({ ...(p ?? {}), _shift: S().clock.shift }));
}
/** The gate prices and the multiplier as they stood when a train left. */
// What the train pays a crate as it leaves: the export price when full (a quarter over the best bin), four fifths of the gate when short.
let trainSnap: { pays: Record<string, number>; full: boolean; shift: number } | null = null;
ctx.on(EV.train, (p) => {
  const pays: Record<string, number> = {};
  for (const g of Object.keys(TR.slice(ctx).rates.gate ?? {})) pays[g] = TW.trainPays(ctx, g as Good, !!p?.full);
  trainSnap = { pays, full: !!p?.full, shift: S().clock.shift };
});

const noticeAt = (shift: number, test: (text: string) => boolean, place?: string) =>
  S().notices.find((n) => n.shift === shift && (!place || n.place === place) && test(n.text));

/**
 * Do a deed and say what it paid beyond its own business: `card` is what the Induction card paid (read off its
 * notices), `firsts` what knockon paid for a first of the era, and `extra` the credits that came in over `net()`.
 */
const overlaps = new Set<string>();
function deed<T>(what: string, fn: () => T, net: (out: T) => number): { out: T; extra: number; card: number; firsts: number } {
  const c0 = P().credits, last = S().notices[S().notices.length - 1];
  const out = fn();
  const fresh = S().notices.slice(last ? S().notices.lastIndexOf(last) + 1 : 0);
  const sum = (test: RegExp) => fresh.filter((n) => test.test(n.text)).reduce((a, n) => a + Number(n.text.match(/(\d+) cr/)?.[1] ?? 0), 0);
  const card = sum(/^Induction card:/), firsts = sum(/^(Your first|First in the town)/);
  if (card && firsts) overlaps.add(`${what}: the Induction card paid ${card} cr and knockon's first of the era paid ${firsts} cr for the same deed`);
  return { out, extra: P().credits - c0 - net(out), card, firsts };
}

// ---------------------------------------------------------------- the docket, read every shift

const SUBS: Record<string, RegExp> = {
  goals: /^(register|board|letter|demo)$/, lines: /^(bench|board|claim|watch|demo)$/,
  trade: /^(want-.+|dock-.+|fetch-.+|favours|rates|book|demo)$/, town: /^(scheme|train|hall|chest|house|demo.*)$/,
  tote: /^(slips|records|fixture:.+|watch:.+|demo.*)$/,
};
const docketMine = new Set<string>(), docketTheirs = new Map<string, number>(), docketDup = new Set<string>();
let strayRawDouble = 0, strayShownDouble = 0, docketRead = 0;
function readDocket(): void {
  const lines = world.docket();
  docketRead += lines.length;
  const flat = Object.values(G.assemble(ctx, lines, null)).flat();
  const say = (from: string, what: string, l: DocketLine) => {
    if (MINE.has(from)) docketMine.add(`${from}: ${what}: "${l.text.slice(0, 70)}"`);
    else docketTheirs.set(`${from}: ${what}`, (docketTheirs.get(`${from}: ${what}`) ?? 0) + 1);
  };
  for (const l of lines) {
    const from = l.from ?? "?";
    if (!l.go) say(from, "no place to go", l);
    else if (!NAV.has(l.go.place)) say(from, `goes to "${l.go.place}", which is no place`, l);
    else if (l.go.sub && SUBS[l.go.place] && !SUBS[l.go.place]!.test(l.go.sub)) say(from, `view "${l.go.sub}" is not one ${l.go.place} draws`, l);
    if (!l.pay) say(from, "no pay stated", l);
  }
  // A line to do tonight in a place that costs charge says what it costs.
  for (const l of flat) {
    if (l.span !== "tonight" || !l.go || !["lines", "trade", "deep", "offices"].includes(l.go.place)) continue;
    if (l.charge === undefined) say((l as DocketLine).from ?? l.src ?? "?", "tonight, no charge stated", l);
  }
  const texts = flat.map((l) => l.text);
  for (const t of texts) if (texts.indexOf(t) !== texts.lastIndexOf(t)) docketDup.add(t.slice(0, 70));
  for (const y of S().strays.filter((x) => x.level === 0 && x.lineId)) {
    if (lines.filter((l) => l.text.includes(y.name) && l.go?.place === "lines").length > 1) strayRawDouble++;
    if (flat.filter((l) => l.text.includes(y.name) && l.go?.place === "lines").length > 1) strayShownDouble++;
  }
}

// ---------------------------------------------------------------- the scripted player

const me = P().crewId;
const held = () => S().lines.filter((l) => l.holder === me);
const ambitionPicked = G.pickAmbition(ctx, "topout");
let claimsFiled = 0;
const myFx = new Map<string, { lineId: string; done: boolean }>();
const mySlips: { id: string; fid: string; own: boolean; side: "a" | "b"; done: boolean }[] = [];

function tryClaim(): void {
  if (claimsFiled >= 1 && (held().length || L.yourClaims(ctx).length) && (once.claim !== undefined || P().charge < L.CLAIM_CHARGE + 10)) return;
  if (claimsFiled >= 6) return;
  const now = S().clock.shift;
  const cands = S().lines.filter((l) => L.canFile(ctx, l).ok)
    .map((l) => ({ l, H: L.fileableHearing(ctx, l)!, p: L.chance(ctx, L.playerFighter(ctx), L.holderEntry(ctx, l)) }))
    .sort((a, b) => a.H - b.H || b.p - a.p);
  const pick = cands.find((c) => c.p >= 0.7) ?? [...cands].sort((a, b) => b.p - a.p)[0];
  if (!pick || pick.p < 0.5) return;
  const had = ind().claim !== undefined;
  // A claim costs its charge and the Company's transfer fee in credits.
  const d = deed("a claim", () => L.fileClaim(ctx, pick.l.id), (r) => (r.ok ? -L.CLAIM_FEE : 0));
  if (!d.out.ok) return;
  claimsFiled++;
  const paid = d.extra;
  if (!had) {
    join("claim", ind().claim !== undefined && d.card === 300 && paid === d.card + d.firsts, `Line ${pick.l.id} (form ${Math.round(pick.p * 100)}%), heard ${L.hourLabel(ctx, pick.H)}; ${d.card} cr from the card on filing`);
    join("claimDocket", world.docket().some((l) => l.from === "lines" && l.go?.place === "lines" && l.go.sub === "board" && l.text.includes(`Your claim on Line ${pick.l.id}`)));
  } else {
    once.claim = paid === 0;
    if (paid !== 0) join("claim", false, `a second claim paid ${paid} cr`);
  }
  const fx = S().fixtures.find((f) => f.by === "lines" && f.a.owner === "you" && !f.result && f.title.includes(pick.l.id));
  if (L.hearingAfter(pick.l, now) === pick.H) join("market", !!fx && !!TO.slice(ctx).markets[fx.id], fx ? `${fx.title}, chance ${Math.round((TO.slice(ctx).markets[fx.id]?.pA ?? 0) * 100)}%` : "no fixture posted");
}

function trySlips(): void {
  const now = S().clock.shift, t = TO.slice(ctx);
  for (const f of S().fixtures) {
    if (f.by !== "lines" || f.result || f.shift <= now || !t.markets[f.id]) continue;
    const own = f.a.owner === "you" || f.b.owner === "you";
    if (own && !myFx.has(f.id)) myFx.set(f.id, { lineId: f.title.replace(/^.*Line /, ""), done: false });
    if (t.slips.some((s) => s.who === "you" && s.legs.some((l) => l.fid === f.id))) continue;
    const others = mySlips.filter((s) => !s.own && !s.done).length;
    if (!own && (others >= 2 || P().credits < 150 || f.shift - now > 4)) continue;
    const side: "a" | "b" = own ? (f.a.owner === "you" ? "a" : "b") : t.markets[f.id]!.pA >= 0.5 ? "a" : "b";
    const stake = own ? 10 : 20;
    const had = ind().slip !== undefined;
    const d = deed("a slip", () => {
      const first = TO.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side }], stake });
      return first.ok ? first : TO.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side, pool: true }], stake });
    }, (out) => (out.ok ? -stake : 0));
    const r = d.out, extra = d.extra;
    if (!r.ok || !r.slip) continue;
    if (!had) join("slip", ind().slip !== undefined && d.card === 150 && extra === d.card + d.firsts, `${stake} cr on ${r.slip.legs[0]!.label}; ${d.card} cr from the card at once`);
    else { once.slip = extra === 0; if (extra !== 0) join("slip", false, `a second slip paid ${extra} cr`); }
    mySlips.push({ id: r.slip.id, fid: f.id, own, side, done: false });
  }
}

let sales = 0;
function trySale(fromStoreOnly = false): boolean {
  const pick = TR.bestRuns(ctx, 10).find((b) => b.q.pay > 0 && b.q.net > 0 && b.q.charge <= P().charge && b.q.buy + b.q.toll <= P().credits - 60 && (!fromStoreOnly || b.spec.from === "store"));
  if (!pick) return false;
  const had = ind().run !== undefined, n0 = (heard[EV.runSold] ?? []).filter((e) => e.who === "you").length;
  const d = deed("a run sold", () => TR.sendRun(ctx, pick.spec), (out) => (out.ok ? out.net : 0));
  const q = d.out, extra = d.extra;
  if (!q.ok) return false;
  sales++;
  const evs = (heard[EV.runSold] ?? []).filter((e) => e.who === "you"), ev = evs[evs.length - 1];
  if (!had) {
    join("run", ind().run !== undefined && d.card === 200 && extra === d.card + d.firsts && evs.length === n0 + 1, `${q.label}: net ${q.net} cr for ${q.charge} charge, and ${d.card} cr from the card`);
    const road = `${TR.srcLabel(ctx, pick.spec.from)} to ${TR.dstLabel(ctx, pick.spec.to)}`;
    join("road", !!ev && ev.road === road && !/\d+ .+ from /.test(String(ev.road)) && G.slice(ctx).amb.n[`road.${road}`] === 1, `"${ev?.road}"`);
  } else { once.run = extra === 0; if (extra !== 0) join("run", false, `a second sale paid ${extra} cr over its net`); }
  return true;
}

/** A load of one good into the store, from a dock when there is one. */
function fetchTo(g: Good, n: number, dockOnly: boolean): { from: string; q: TR.Quote } | null {
  const froms = [...S().lines.filter((l) => l.good === g && (l.holder === null || l.holder === me)).map((l) => `dock:${l.id}`), ...(dockOnly ? [] : ["gate", ...(g === "coolant" ? ["wells"] : [])])];
  let best: { spec: TR.RunSpec; q: TR.Quote } | null = null;
  for (const from of froms) {
    const spec: TR.RunSpec = { from, good: g, crates: n, to: "store" };
    const q = TR.quoteRun(ctx, spec);
    if (!q.ok || q.crates < 2 || q.charge > P().charge || q.buy + q.toll > P().credits - 60) continue;
    if (!best || q.charge < best.q.charge) best = { spec, q };
  }
  if (!best) return null;
  const s0 = store(g);
  const q = TR.sendRun(ctx, best.spec);
  return q.ok && store(g) === s0 + q.crates ? { from: best.spec.from, q } : null;
}

let wallStage = 0, wallGood: Good = "plate", wallFrom = "";
function tryWall(): void {
  const sc = TW.current(TW.town(ctx));
  if (!sc || wallStage >= 3) return;
  const needs = [...new Set(TW.openSlots(sc).map((o) => sc.rows[o.r]!.slots[o.i]!.g))] as Good[];
  if (wallStage === 0) {
    for (const dockOnly of [true, false]) {
      for (const g of needs) {
        const got = fetchTo(g, 4, dockOnly);
        if (got) { wallGood = g; wallFrom = got.from; wallStage = 1; break; }
      }
      if (wallStage) break;
    }
    if (!wallStage) return;
  }
  if (!TW.openSlots(sc, wallGood).length || store(wallGood) < 1) { if (store(wallGood) < 1) wallStage = 0; return; }
  const s0 = store(wallGood), had = ind().crate !== undefined;
  const crates0 = sc.crates.you ?? 0, shares0 = sc.shares.you ?? 0, n0 = (heard[EV.placed] ?? []).filter((e) => e.who === "you").length;
  const d = deed("a crate on the wall", () => TW.playerPlace(ctx, wallGood, 2), () => 0);
  const r = d.out;
  if (!r.ok) return;
  const extra = d.extra - d.firsts;
  const evs = (heard[EV.placed] ?? []).filter((e) => e.who === "you"), ev = evs[evs.length - 1];
  const booked = store(wallGood) === s0 - r.crates && (sc.crates.you ?? 0) === crates0 + r.crates && (sc.shares.you ?? 0) === shares0 + r.shares
    && evs.length === n0 + 1 && ev?.crates === r.crates && ev?.schemeId === sc.key;
  if (!had) {
    join("wall", booked && ind().crate !== undefined && d.card === 200 && extra === 200, `${r.crates} ${wallGood} from ${TR.srcLabel(ctx, wallFrom)} by way of the store: ${r.shares} shares, 200 cr from the card`);
    wallStage = 2;
  } else {
    once.crate = extra === 0;
    if (extra !== 0 || !booked) join("wall", false, `a second placing paid ${extra} cr or was not booked`);
    wallStage = 3;
  }
  // The ambition (Top out a scheme as its largest shareholder) follows the town's book.
  const a = G.slice(ctx).amb, p = G.ambProgress(S(), a);
  const other = Math.max(0, ...Object.entries(sc.shares).filter(([w]) => w !== "you").map(([, n]) => n));
  const leads = (sc.shares.you ?? 0) > other;
  join("ambition", !!p && p.done >= 1 && a.n[`sh.${sc.key}.you`] === sc.crates.you && p.count.includes("largest share") === leads && a.n.crates === (TW.town(ctx).totals.placed.you ?? a.n.crates),
    p ? `${p.done}/${p.total}: ${p.count} The town has you on ${sc.shares.you ?? 0} shares against ${other}` : `no ambition picked (${ambitionPicked})`);
}

const loads: Record<string, Partial<Record<Good, number>>> = {};
let trainStage = 0, trainId = "";
function tryTrain(): void {
  if (trainStage >= 2) return;
  const now = S().clock.shift;
  const o = TW.town(ctx).orders.filter((x) => x.leaves > now).sort((a, b) => a.leaves - b.leaves)[0];
  if (!o) return;
  const wanted = o.goods.filter((x) => x.loaded < x.need).map((x) => x.g);
  let g = wanted.find((x) => store(x) >= 2 && !(x === wallGood && wallStage < 3));
  if (!g) {
    for (const x of wanted) if (fetchTo(x, 4, false)) { g = x; break; }
  }
  if (!g) return;
  const n = Math.min(4, store(g)), s0 = store(g), l0 = o.goods.find((x) => x.g === g)!.loaded;
  const err = TW.playerLoad(ctx, o.id, g, n);
  if (err) return;
  const took = s0 - store(g);
  if (took <= 0 || o.goods.find((x) => x.g === g)!.loaded !== l0 + took || (o.loaders.you?.[g] ?? 0) < took) { join("train", false, "the load was not booked on the order"); return; }
  (loads[o.id] ??= {})[g] = (loads[o.id]![g] ?? 0) + took;
  trainId = o.id; trainStage = 1;
}

let charterStage = 0, subsMade = 0;
let meetingWatch: { at: number; what: string; fee: number; got: number } | null = null;
function tryCharter(): void {
  const s = TW.town(ctx), now = S().clock.shift;
  if (!s.charter && charterStage === 0) {
    const what = TW.available(s)[0];
    if (!what) return;
    const had = ind().meeting !== undefined;
    const d = deed("a charter raised", () => TW.raiseCharter(ctx, what, "you"), () => 0);
    if (d.out) return;
    charterStage = 1;
    if (!had) join("meeting", ind().meeting !== undefined && d.card === 150 && d.extra === d.card + d.firsts, `raised the charter for ${what}; ${d.card} cr from the card at once`);
  }
  const c = s.charter;
  if (!c) return;
  if (subsMade < 2 && P().credits >= 80) {
    const had = ind().meeting !== undefined;
    const d = deed("a subscription", () => TW.subscribe(ctx, "you", 10), (err) => (err ? 0 : -10));
    if (!d.out) {
      subsMade++;
      const extra = d.extra;
      if (!had) join("meeting", ind().meeting !== undefined && d.card === 150 && extra === d.card + d.firsts, `10 cr to the charter for ${c.what}; ${d.card} cr from the card at once`);
      else { once.meeting = extra === 0; if (extra !== 0) join("meeting", false, `a second subscription paid ${extra} cr`); }
    }
  }
  if (TW.nextMeeting(ctx) - now === 1) {
    const give = Math.min(c.fee - TW.subscribed(c), P().credits - 30);
    if (give > 0) TW.subscribe(ctx, "you", give);
    meetingWatch = { at: now + 1, what: c.what, fee: c.fee, got: TW.subscribed(c) };
  }
}

let haulStage = 0, haulGood: Good = "plate", haulN = 0;
function tryHaul(): void {
  const l = held()[0];
  if (!l || haulStage >= 2) return;
  const ls = TR.slice(ctx).lines[l.id]!;
  if (haulStage === 0) {
    if (ls.dock < 5) return;
    const spec: TR.RunSpec = { from: `dock:${l.id}`, good: l.good, crates: Math.min(10, ls.dock), to: "store" };
    const q0 = TR.quoteRun(ctx, spec);
    if (!q0.ok || q0.charge > P().charge) return;
    const d0 = ls.dock, s0 = store(l.good);
    const q = TR.sendRun(ctx, spec);
    if (!q.ok) return;
    if (q.buy !== 0 || ls.dock !== d0 - q.crates || store(l.good) !== s0 + q.crates) { join("haul", false, "the load left the dock and did not reach the store"); haulStage = 2; return; }
    haulGood = l.good; haulN = q.crates; haulStage = 1;
  }
  if (haulStage === 1) {
    const runs = TR.bestRuns(ctx, 12).filter((b) => b.spec.from === "store" && b.spec.good === haulGood && b.q.pay > 0);
    const spec: TR.RunSpec = runs[0]?.spec ?? { from: "store", good: haulGood, crates: haulN, to: "gate" };
    const q0 = TR.quoteRun(ctx, spec);
    if (!q0.ok || q0.charge > P().charge) return;
    const d = deed("a run sold", () => TR.sendRun(ctx, spec), (out) => (out.ok ? out.net : 0));
    const q = d.out;
    if (!q.ok) return;
    join("haul", q.pay > 0 && d.extra === d.card + d.firsts, `${haulN} ${haulGood} off the ${l.id} dock into the store, then ${q.label} for ${q.pay} cr`);
    sales++;
    haulStage = 2;
  }
}

const STRAY = "JOINS CHECK";
let strayStage = 0, strayTries = 0, strayLine = "";
function tryStray(): void {
  const l = held()[0];
  if (strayStage === 0 && l && result.output && !L.burning(ctx, l.id) && S().clock.shift % SHIFTS_PER_WEEK < SHIFTS_PER_WEEK - 4) {
    // Staged: a Class A stray denned beside the line, as knockon leaves one when it has walked up from the Deep.
    S().strays.push({ name: STRAY, kind: "ram", grade: "A", wokenBy: me, level: 0, lineId: l.id, hoard: {}, bounty: 40 });
    strayLine = l.id; strayStage = 1;
    return;
  }
  if (strayStage !== 2 || P().charge < L.STRAY_CHARGE || strayTries >= 5) return;
  const y = S().strays.find((x) => x.name === STRAY);
  if (!y) { join("strayPaid", false, "the stray was gone before it was cleared"); strayStage = 3; return; }
  const bounty = y.bounty, hoard = { ...y.hoard }, c0 = P().credits, now = S().clock.shift;
  const s0: Partial<Record<Good, number>> = {};
  for (const g of Object.keys(hoard) as Good[]) s0[g] = store(g);
  strayTries++;
  const r = L.clearStray(ctx, STRAY);
  if (!r.ok || r.bout?.winner !== "a") return;
  const paidOnce = P().credits - c0 === bounty;
  const hoardHome = (Object.keys(hoard) as Good[]).every((g) => store(g) === (s0[g] ?? 0) + (hoard[g] ?? 0));
  const gone = !S().strays.some((x) => x.name === STRAY);
  const told = !!noticeAt(now, (t) => t.includes(STRAY) && t.includes("cleared the stray"), "lines")?.cause && (heard[EV.strayCleared] ?? []).some((e) => e.name === STRAY && e.who === "you")
    && S().register.some((e) => e.what === "First to clear a stray at the lines");
  join("strayPaid", paidOnce && hoardHome && gone && told, `bounty ${bounty} cr paid ${paidOnce ? "once" : `as ${P().credits - c0} cr`}, hoard ${L.hoardText({ ...y, hoard })} to the store${strayTries > 1 ? `, at the ${strayTries}th try` : ""}`);
  strayStage = 3;
}

/** One shift of play, in the order the charge is best spent. */
function act(): void {
  tryClaim();
  trySlips();
  tryStray();
  tryHaul();
  if (ind().run === undefined || (once.run === undefined && S().clock.shift >= 2)) trySale();
  tryWall();
  tryTrain();
  tryCharter();
}

/** What the neighbours made of the whistle just sounded. */
function afterWhistle(before: { store: Record<string, number>; held: string[]; wins: number; strayHoard: number }): void {
  const now = S().clock.shift, t = TO.slice(ctx);
  // Hearings of mine fought at this whistle, and every slip on a hearing fought.
  let fought = 0, wonNow = 0;
  for (const [fid, fx] of myFx) {
    const f = S().fixtures.find((x) => x.id === fid);
    if (!fx.done && f?.result) { fought++; if (f.result.winner === (f.a.owner === "you" ? f.a.id : f.b.id)) wonNow++; }
  }
  const wins = TW.town(ctx).fort.wins.you ?? 0;
  if (fought && !TW.isMeeting(ctx)) join("marshal", wins === before.wins + wonNow, `${fought} of your hearings fought at ${ctx.when(now)}, ${wonNow} won: the town's count of hearings you won went from ${before.wins} to ${wins}`);
  for (const [fid, fx] of myFx) {
    const f = S().fixtures.find((x) => x.id === fid);
    if (fx.done || !f?.result) continue;
    fx.done = true;
    const won = f.result.winner === (f.a.owner === "you" ? f.a.id : f.b.id);
    if (!won) continue;
    const line = S().lines.find((l) => l.id === fx.lineId);
    if (line?.holder !== me || before.held.includes(fx.lineId)) continue;
    const hooter = noticeAt(now, (x) => x.includes(`Hearing, Line ${fx.lineId}`) && x.includes("took the line"), "lines");
    const reg = S().register.filter((e) => e.what === "First crew to take a line from the Company");
    join("taken", hooter?.kind === "hooter" && !!hooter.cause && (reg.some((e) => e.who.includes(P().name)) || reg.length >= 3)
      && (heard[EV.lineTaken] ?? []).some((e) => e.lineId === fx.lineId && e.crewId === me && e._shift === now) && G.slice(ctx).amb.n.took === 1,
      `Line ${fx.lineId}: hooter "${(hooter?.text ?? "none").slice(0, 60)}...", cause ${hooter?.cause ?? "none"}; Register ${reg.length ? "entered" : "empty"}`);
  }
  for (const ms of mySlips) {
    const f = S().fixtures.find((x) => x.id === ms.fid);
    if (ms.done || !f?.result) continue;
    ms.done = true;
    const slip = t.slips.find((s) => s.id === ms.id);
    join("settle", !!slip && slip.status !== "open" && f.shift === now, `${f.title} fought at ${ctx.when(f.shift)}; slip ${slip?.status ?? "missing"} at the same whistle`);
    const won = f.result.winner === (ms.side === "a" ? f.a.id : f.b.id);
    if (!slip || !won || slip.legs[0]!.price === null) continue;
    const told = noticeAt(now, (x) => x.startsWith("The Tote: your slip on") && x.includes("came in"), "tote");
    join("hearingPays", slip.status === "won" && slip.paid > slip.stake && !!told?.cause && (heard[EV.bet] ?? []).some((e) => e.who === "you" && e.returned === slip.paid && e._shift === now),
      `${slip.stake} cr on ${slip.legs[0]!.label} returned ${slip.paid} cr`);
  }
  // A line held before this whistle made crates at it.
  for (const id of before.held) {
    const line = S().lines.find((l) => l.id === id);
    const ev = (heard[EV.lineOutput] ?? []).find((e) => e.lineId === id && e._shift === now);
    if (!line || line.holder !== me || !ev) continue;
    const gained = store(line.good) - (before.store[line.good] ?? 0);
    const room = TR.storeCap(S()) - TR.storeTotal(S()) > 0;
    // Two of your lines may make the same good: the store gains what all of them sent.
    const sent = (heard[EV.lineOutput] ?? []).filter((e) => e._shift === now && e.crewId === me && e.good === line.good).reduce((a, e) => a + e.toStore, 0);
    if (!ev.stray && room && !TR.slice(ctx).standing) {
      // Your share is a quarter, rounded up, and waits on the dock; a dock that fills stops the count short. Nothing comes home unhauled.
      const full = TR.slice(ctx).lines[id]!.dock >= TR.DOCK_CAP;
      const whole = ev.toDock + ev.toMates + ev.toStore + ev.stray === ev.crates;
      const share = ev.toDock === Math.ceil((ev.toDock + ev.toMates) * TR.CREW_SHARE) || full;
      join("output", ev.crates > 0 && whole && share && ev.toStore === 0 && gained === sent && TR.slice(ctx).lines[id]!.lastMade === ev.crates,
        `Line ${id} made ${ev.crates} ${line.good}: ${ev.toDock} left on its dock for you (${TR.slice(ctx).lines[id]!.dock} there now), ${ev.toMates} hauled to the gate by the crew, none to your store`);
    }
    if (strayStage === 1 && id === strayLine) {
      const y = S().strays.find((x) => x.name === STRAY);
      const ate = (y?.hoard[line.good] ?? 0) - before.strayHoard;
      join("strayHalf", !!y && ev.stray > 0 && ate === ev.stray && ev.stray >= Math.floor(ev.crates / 2) && ev.toStore === Math.floor((ev.crates - ev.stray) * TR.SHARE_TO_STORE),
        `staged stray beside Line ${id}: of ${ev.crates} ${line.good} made, ${ev.stray} went into its hoard`);
      strayStage = 2;
    }
  }
  // The train.
  if (trainStage === 1 && trainSnap && (trainSnap as { shift: number }).shift === now && !TW.town(ctx).orders.some((o) => o.id === trainId)) {
    const snap = trainSnap as { pays: Record<string, number>; full: boolean };
    const mine = loads[trainId] ?? {};
    const due = Math.round((Object.keys(mine) as Good[]).reduce((a, g) => a + (mine[g] ?? 0) * (snap.pays[g] ?? 0), 0));
    const told = noticeAt(now, (x) => x.includes("train leaves") && x.includes("You are paid"), "town");
    const paid = Number(told?.text.match(/You are paid (\d+) cr/)?.[1] ?? -1);
    const what = (Object.keys(mine) as Good[]).map((g) => `${mine[g]} ${g} at ${snap.pays[g]} cr`).join(", ");
    join("train", paid === due && due > 0 && told?.cause === "The Despatch Office", `${what} (${snap.full ? "full, the export price" : "short"}): due ${due} cr, paid ${paid} cr`);
    trainStage = 2;
  }
  // The meeting.
  const mw = meetingWatch as { at: number; what: string; fee: number; got: number } | null;
  if (mw && mw.at === now) {
    const founded = !!(TW.town(ctx).founded as Record<string, unknown>)[mw.what];
    const hooter = noticeAt(now, (x) => x.startsWith("TOWN MEETING."), "town");
    if (mw.got >= mw.fee) {
      join("founded", founded && S().flags[`town.founded.${mw.what}`] === true && hooter?.kind === "hooter" && !!hooter.cause
        && S().register.some((e) => e.what.startsWith("Founded") && e.shift === now) && (heard[EV.founded] ?? []).some((e) => e.what === mw.what),
        `${mw.what} founded at ${ctx.when(now)}: flag town.founded.${mw.what}, Register and hooter, cause ${hooter?.cause ?? "none"}`);
    } else {
      join("founded", !founded && !!noticeAt(now, (x) => x.includes("lapses"), "town"), `the charter for ${mw.what} lapsed at ${mw.got} of ${mw.fee} cr and was handed back`);
    }
    meetingWatch = null;
  }
}

const FORTNIGHT = 2 * SHIFTS_PER_WEEK + 3;
let gateAgreed = true, gateNote = "";
for (let i = 0; i < FORTNIGHT; i++) {
  act();
  readDocket();
  // One gate price: what the town reckons a crate at is what trade's gate pays for it.
  const ts = TR.slice(ctx);
  for (const g of Object.keys(ts.rates.gate ?? {}) as Good[]) {
    if (TW.gate(ctx, g) !== TR.gatePay(S(), ts, g)) { gateAgreed = false; gateNote = `at ${ctx.when()} the town has ${g} at ${TW.gate(ctx, g)} and trade's gate pays ${TR.gatePay(S(), ts, g)}`; }
  }
  if (!ts.rates.gate) { gateAgreed = false; gateNote = "trade publishes no gate prices"; }
  const y = S().strays.find((x) => x.name === STRAY), sl = S().lines.find((l) => l.id === strayLine);
  const before = { store: { ...P().store } as Record<string, number>, held: held().map((l) => l.id), wins: TW.town(ctx).fort.wins.you ?? 0, strayHoard: (sl && y?.hoard[sl.good]) || 0 };
  world.soundWhistle();
  afterWhistle(before);
  if (i % SHIFTS_PER_WEEK === 0 && JSON.stringify(JSON.parse(JSON.stringify(S()))) !== JSON.stringify(S())) { errors++; origError("state does not survive JSON at shift", S().clock.shift); }
}
const ts = TR.slice(ctx);
join("gate", gateAgreed, gateAgreed ? `the same every shift of the fortnight; today plate ${ts.rates.gate?.plate}, grit ${ts.rates.gate?.grit}` : gateNote);
join("strayDocket", strayStage >= 2 && strayShownDouble === 0, strayStage >= 2 ? `the docket showed one line${strayRawDouble ? `; the yard and knockon both still write one (${strayRawDouble} shifts), and goals keeps the yard's` : ""}` : "no stray was staged");
join("docketGo", docketMine.size === 0, docketMine.size ? [...docketMine].slice(0, 3).join(" | ") : `${docketRead} lines read over ${FORTNIGHT} shifts`);
join("docketDup", docketDup.size === 0, docketDup.size ? [...docketDup].slice(0, 3).join(" | ") : "");

// ---------------------------------------------------------------- the town's buildings, read off the town's own code

/** A fresh world for the standing effects. Crates are handed to the player here; the placing and topping out are the town's. */
function fresh(): World { const w = new World(newWorld(seed)); w.use(SYSTEMS); return w; }
/**
 * Put `key` under scaffold in place of whatever the lot drew (a scheme nobody has put a crate on is struck off the
 * plan here, which the town itself never does) and top it out through playerPlace, so the town's own topping out runs.
 */
function build(w: World, key: string): boolean {
  const c = w.ctx, s = TW.town(c);
  const cur = TW.current(s);
  if (cur && cur.key !== key) {
    if (TW.filledCount(cur) > 0) return false;
    s.schemes = s.schemes.filter((x) => x !== cur);
  }
  const sc = TW.current(s) ?? TW.openScheme(c, key, "lot");
  for (let k = 0; k < 400 && sc.toppedOut === undefined; k++) {
    const at = TW.openSlots(sc)[0];
    if (!at) break;
    const g = sc.rows[at.r]!.slots[at.i]!.g;
    c.addGoods(g, 1);
    if (!TW.playerPlace(c, g, 1, at).ok) break;
  }
  return sc.key === key && sc.toppedOut !== undefined;
}

{
  // Fares: the Tram Shed, then the Mayor's fares on their own.
  const w = fresh(), c = w.ctx;
  const spec: TR.RunSpec = { from: "gate", good: "grit", crates: 5, to: "store" };
  const q0 = TR.quoteRun(c, spec).charge;
  const built = build(w, "tramShed");
  const q1 = TR.quoteRun(c, spec).charge;
  const mod = w.state.mods.find((m) => m.key === MOD.tram);
  const causes = TR.fareCauses(c);
  const w2 = fresh();
  w2.ctx.setMod(MOD.tram, 0.9, "Mayor's fares", 99);
  const q2 = TR.quoteRun(w2.ctx, spec).charge;
  join("tram", built && mod?.value === 0.8 && q1 === q0 - 1 && q2 === q0 - 1 && /Tram Shed, topped out by /.test(causes[0] ?? ""),
    `a run of grit from the gate: ${q0} charge, ${q1} with ${causes[0] ?? "no Tram Shed"}, ${q2} under the Mayor's fares alone`);

  // The Reading Room, in the same world.
  const room = build(w, "readingRoom");
  let early: TR.Posting | undefined, earlyAt = "", told = false, kept = false;
  for (let i = 0; i < 2 * SHIFTS_PER_WEEK && !kept; i++) {
    w.soundWhistle();
    const r = TR.slice(c).rates;
    if (!early && r.early) {
      early = JSON.parse(JSON.stringify(r.early)) as TR.Posting;
      earlyAt = c.when();
      told = !!w.state.notices.find((n) => n.shift === w.state.clock.shift && n.place === "trade" && n.text.includes("posted a day early") && !!n.cause);
    } else if (early && c.day() === 0 && c.whistle() === 0) {
      kept = !r.early && c.week() + 1 === early.week && JSON.stringify(r.next) === JSON.stringify(early.table);
      break;
    }
  }
  join("early", room && w.state.flags["trade.ratesEarly"] === true && !!early && told && kept && /Sunday 06\.00/.test(earlyAt),
    early ? `Week ${early.week}'s rates posted ${earlyAt} by ${early.by}, ${early.moves.length} moves; Monday's schedule ${kept ? "kept to them" : "did not keep to them"}` : "nothing was posted on Sunday");

  // The attic.
  c.addGoods("plate", 8); c.addGoods("windings", 6); c.addCredits(1000, "check");
  const cap0 = TR.storeCap(w.state);
  const err = TW.fitRoom(c, "attic");
  join("attic", !err && w.state.flags["town.storeBonus"] === 20 && TR.storeCap(w.state) === cap0 + 20, `store limit ${cap0} before the attic, ${TR.storeCap(w.state)} after`);
}

{
  // Fire, with no Fire Station: a twin world with no fire gives what the line would have made.
  const a = fresh(), b = fresh();
  const line = a.state.lines[0]!;
  const row = a.state.lines.filter((l) => l.district === line.district);
  const next = row[(row.indexOf(line) + 1) % row.length]!;
  const lit = L.startFire(a.ctx, line.id, "THE CHECK'S LANCE");
  const told = a.state.notices.some((n) => n.place === "lines" && n.text.startsWith(`Fire at Line ${line.id}`) && !!n.cause);
  a.soundWhistle(); b.soundWhistle();
  const made = TR.slice(a.ctx).lines[line.id]!.lastMade, plain = TR.slice(b.ctx).lines[line.id]!.lastMade;
  const spread = L.burning(a.ctx, next.id) && a.state.notices.some((n) => n.text.includes(`has spread to Line ${next.id}`));
  a.soundWhistle(); a.soundWhistle(); a.soundWhistle();
  const out = !L.burning(a.ctx, line.id) && !L.burning(a.ctx, next.id) && !Object.keys(a.state.flags).some((k) => k.startsWith("lines.fire."));
  join("fireHalf", lit && told && plain > 0 && Math.abs(made * 2 - plain) <= 1 && spread && out,
    `Line ${line.id} alight made ${made} where it would have made ${plain}; the fire spread to Line ${next.id} and both were out three shifts on`);

  // With the Fire Station topped out through the town.
  const w = fresh(), c = w.ctx;
  const built = build(w, "fireStation");
  const l2 = w.state.lines[0]!;
  const row2 = w.state.lines.filter((l) => l.district === l2.district);
  const n2 = row2[(row2.indexOf(l2) + 1) % row2.length]!;
  L.startFire(c, l2.id, "THE CHECK'S LANCE");
  const said = w.state.notices.find((n) => n.place === "lines" && n.text.startsWith(`Fire at Line ${l2.id}`));
  w.soundWhistle();
  join("fireStation", built && w.state.flags["lines.fireStation"] === true && !!said && /Fire Station, topped out by /.test(said.text) && !L.burning(c, l2.id) && !L.burning(c, n2.id),
    said ? `"${said.text.slice(said.text.indexOf("The Fire Station"), said.text.indexOf("The Fire Station") + 74)}..."; out at the next whistle, Line ${n2.id} never caught` : "no notice of the fire");
}

// ---------------------------------------------------------------- round three: tickets, the docket's book, the Audit

{
  // Stamps: what the docket's book holds is what trade counts.
  const w = fresh(), c = w.ctx;
  const r = w.state.residents.find((x) => !x.isPlayer)!;
  const before = TR.stampsWith(w.state, r.id);
  G.stampBook(c, r.id).given.obliged += 1;
  G.stampBook(c, r.id).got.commended += 1;
  const after = TR.stampsWith(w.state, r.id);
  join("stampsTrade", before === 0 && after === 2, `${r.name}: ${before} stamps counted by trade before, ${after} after one Obliged given and one Commended got`);

  // The fitted machine on the resident's card.
  const bot = w.state.player.bot;
  const words = G.machineWords(c, "you", bot);
  const engineSays = typeof c.engine.brief === "function" ? c.engine.brief(ctxFighter(c)) : "";
  join("fittedBuild", !!words.text && words.text.includes(bot.name) && (!engineSays || words.text === engineSays), `"${words.text.slice(0, 90)}"`);

  // A wall order loaded in a tape reader.
  const id = "foreman.town.2";
  w.state.player.tickets.push(id);
  PR.sync(c);
  const loaded = PR.loadOrder(c, id);
  const sc = TW.current(TW.town(c));
  const g = (sc?.rows.flatMap((row) => row.slots).find((x) => !x.by)?.g ?? "plate") as Good;
  PR.setSetting(c, id, "good", g);
  c.addGoods(g, 10);
  const s0 = w.state.player.store[g] ?? 0;
  w.soundWhistle();
  const went = s0 - (w.state.player.store[g] ?? 0);
  join("wallOrder", loaded === null && w.state.flags["order.foreman.town.2"] === true && went >= 1 && went <= 4,
    loaded ?? `${went} ${g} from the store went on the wall at the whistle, four at most`);
}

/** The player's machine as a fighter, for the engine's one-line description. */
function ctxFighter(c: typeof ctx) {
  const b = c.state.player.bot, f = c.engine.stock(b.kind as never, { owner: "you", name: b.name });
  if (b.build !== undefined && b.build !== null) f.build = b.build;
  return f;
}

{
  // The Audit's march, then the gates: one world played to the turn of the era.
  const w = fresh(), c = w.ctx;
  w.state.player.tickets.push("lampman.1");
  w.state.player.articles.push({ id: "ofc-check-article", name: "brass inkstand", worth: 120, from: "The Offices", docket: "Carried home for the check." });
  while (w.state.clock.shift < AU.MARCH_FROM + 1) w.soundWhistle();
  const sc = TW.current(TW.town(c));
  const g = (sc?.rows.flatMap((row) => row.slots).find((x) => !x.by)?.g ?? "plate") as Good;
  c.addGoods(g, 2);
  const tried = TW.playerPlace(c, g, 1);
  const lines = w.docket();
  const said = lines.find((l) => l.from === "town" && /Schemes are stopped/.test(l.text));
  join("marchTown", c.mod(MOD.auditMarch, 0) === 1 && TW.march(c) && TW.monumentOpen(c) && (!sc || !tried.ok) && !!said,
    `${c.when()}: placing on the scheme ${tried.ok ? "was taken" : `refused ("${(tried as { why?: string }).why ?? ""}")`}; the town's docket says "${said?.text.slice(0, 60) ?? "nothing"}..."`);
  const fx = w.state.fixtures.filter((f) => f.by === "audit");
  const job = lines.find((l) => l.from === "audit" && l.go?.place === "lines");
  join("marchYard", fx.length > 0 && !!job, `${fx.length} Audit fixtures posted; docket: "${job?.text.slice(0, 70) ?? "no Audit line to the yard"}"`);
  while (w.state.clock.era === 1) w.soundWhistle();
  const art = w.state.player.articles.find((a) => a.id === "ofc-check-article");
  const c0 = w.state.player.credits;
  const sold = OF.sell(c, "ofc-check-article");
  join("keptAudit", w.state.player.tickets.includes("lampman.1") && !!art && art.kept === 1 && !sold && w.state.player.credits === c0,
    `Era ${w.state.clock.era}: ticket ${w.state.player.tickets.includes("lampman.1") ? "stands" : "lost"}, the article ${art ? `kept from Era ${art.kept}` : "gone"}, the hatch ${sold ? "bought it" : "refused it"}`);
}

join("errors", errors === 0, errors ? `${errors} errors on the console` : "");

// ---------------------------------------------------------------- print

const stateOf = (id: string) => (!result[id] ? "not reached" : result[id]!.ok ? "works" : "BROKEN");
console.log(`Joins check, seed ${seed}: a first fortnight with ${world.systems.length} systems, now ${ctx.when()}. ${P().name} has ${P().credits} cr and holds ${held().map((l) => l.id).join(", ") || "no line"}.\n`);
for (const [id, label, was] of JOINS) {
  const r = result[id];
  const paidOnce = once[id] === true ? " A second go paid nothing more." : "";
  console.log(`${stateOf(id).padEnd(12)}${label}`);
  const note = [r?.note ? `${r.note}.${paidOnce}` : paidOnce.trim(), was ? `Before: ${was}.` : ""].filter(Boolean).join(" ");
  if (note) console.log(`${"".padEnd(12)}  ${note}`);
}
if (overlaps.size) {
  console.log("\nPaid twice over, by two systems (for the coordinator to settle; goals pays its card once, as stated):");
  for (const o of overlaps) console.log(`  ${o}`);
}
if (docketTheirs.size) {
  console.log("\nDocket lines for deep, offices and knockon to put right (not counted here):");
  for (const [k, n] of [...docketTheirs].sort()) console.log(`  ${k} (${n} line-shifts)`);
}
const bad = JOINS.filter(([id]) => stateOf(id) !== "works");
console.log(`\n${JOINS.length - bad.length} of ${JOINS.length} joins work.${bad.length ? ` Not working: ${bad.map(([id]) => id).join(", ")}.` : ""}`);
console.log(bad.length || errors ? "FAILED" : "ok");
process.exit(bad.length || errors ? 1 : 0);
