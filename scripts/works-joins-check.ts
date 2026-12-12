/**
 * Joins check for The Works prototype: does each system see what its neighbours do?
 *
 * Builds the real world with every system (as works-check.ts does) and plays a scripted person through a first
 * fortnight under the day sheet (docs/works-book/src/visit.md) and the rules between neighbours (neighbours.md): file a
 * claim and win a line, back the hearing at the Tote, fill every box of the sheet with a posting, carry the crew's
 * crates home off its dock, carry for a neighbour's want, carry from the gate for the wall and the train, place and
 * load, put a name to a charter, clear a stray. After each deed it asserts that the neighbouring systems saw it
 * (Induction rows ticked and paid once, docket lines, notices with causes, Register entries, modifiers) and prints a
 * table. Then a handful of small worlds test the rules between residents one at a time.
 *
 * The fortnight is honest play: the person gets nothing the rules do not give. What is staged is said so in the
 * table: a stray is put beside the person's line by hand (strays come up from the Deep, which is not this check's
 * business), the town's buildings are topped out in a second world with crates handed over, and the small worlds set
 * a lamp, a line or a purse by hand to reach the case they test.
 *
 *   npx tsx scripts/works-joins-check.ts [--seed N]
 */
import { EV, MOD } from "../works/core/keys";
import { GOODS, HOLD, SHIFTS_PER_WEEK, type DocketLine, type Good } from "../works/core/types";
import { World, absShift, newWorld } from "../works/core/world";
import * as L from "../works/places/lines/rules";
import * as TO from "../works/places/tote/model";
import * as TW from "../works/places/town/rules";
import { ROOM_BY_KEY } from "../works/places/town/model";
import * as TR from "../works/places/trade/rules";
import { SYSTEMS } from "../works/systems";
import * as G from "../works/systems/goals/rules";
import * as NB from "../works/systems/goals/neighbours";
import * as PR from "../works/systems/progress/rules";
import * as AU from "../works/systems/audit/rules";
import * as OF from "../works/places/offices/night";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;

let errors = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { errors++; origError(...a); };

// ---------------------------------------------------------------- the table

/** Every join looked at, in the order of the table. `was` says what was wrong before, if anything. */
const JOINS: [id: string, label: string, was?: string][] = [
  ["claim", "Yard to Induction: the first claim ticks its row as it is sealed and its 300 cr fee comes back, once"],
  ["market", "Yard to Tote: a hearing posted by a claim is priced at once"],
  ["claimDocket", "Yard to docket: your claim is on the docket and leads to the board"],
  ["slip", "Tote to Induction: a slip ticks its row as it is taken, 40 cr once"],
  ["settle", "Yard to Tote: a hearing is fought and its slips settled at the same whistle"],
  ["hearingPays", "Tote: a slip on the winner of a hearing pays"],
  ["taken", "Yard to Register, hooter and goals: a line taken is announced with its cause"],
  ["marshal", "Yard to town: a hearing counts for whoever's machine won it"],
  ["hearingBox", "Yard to the day sheet: a hearing takes its whistle's box, and a posting there is refused"],
  ["output", "Yard to trade: a held line makes onto its dock and nothing comes home by itself"],
  ["haul", "Trade: a crew posting carries a hold off your crew's dock into your store at its whistle, for nothing"],
  ["carried", "Trade to town, goals, knockon, the Audit: a paid posting is heard as a hold carried", "nothing emitted trade.sold after the day sheet came in, so every listener went deaf"],
  ["onePosting", "Day sheet: one posting a box; nobody is settled or paid for two in a shift"],
  ["want", "Trade to Induction: carrying on a neighbour's want ticks its row, 40 cr once"],
  ["wall", "Gate, store, wall: a town posting brings a hold home and placing it ticks the crate row, 40 cr once"],
  ["ambition", "Town to ambitions: crates and the largest share are read from the town's book"],
  ["gate", "Trade to town: one gate price"],
  ["train", "Town on trade's price: a full train pays a quarter over trade's best bin, a short one four fifths of the gate"],
  ["meeting", "Town to Induction: a name on a charter ticks the meeting row at once, 40 cr once"],
  ["founded", "Town: a charter at the meeting sets its flag, the Register and the hooter"],
  ["strayHalf", "Strays to trade: a stray beside your line takes half into its hoard"],
  ["strayPaid", "Yard to knockon: clearing a stray pays its bounty at a tenth, once, and the hoard to your store"],
  ["strayDocket", "Docket: a stray at your line is one line, not two"],
  ["docketGo", "Docket: every line of the yard, trade, town, Tote and goals lands on a real view and states its pay"],
  ["docketDup", "Docket: nothing is listed twice"],
  ["attic", "Town to trade: the attic adds 20 crates to the store"],
  ["early", "Town to trade: with the Reading Room the rates are posted on Sunday and kept on Monday"],
  ["fireHalf", "Yard to trade: a line alight makes half, and the fire spreads with no Fire Station"],
  ["fireStation", "Town to yard: the Fire Station has a fire out before it spreads"],
  ["stampsNothing", "Docket to trade: a stamp is thanks and buys nothing; every offer pays the same after"],
  ["fittedBuild", "Bench to docket: the resident's card names the fitted machine in the engine's words"],
  ["wallOrder", "Tickets to town: a loaded wall order places only at a whistle where the person has a town posting", "the order placed at every whistle with no posting of the person's"],
  ["askStand", "Neighbours: an ask to stand, answered by the mate's press, changes the fixture's entry and moves the box"],
  ["heldShare", "Neighbours: a second share refused on Wednesday is taken on Friday"],
  ["lampDock", "Neighbours: a lamp gone out takes away that member's right to carry from the crew's dock"],
  ["emptyHouse", "Neighbours: an empty house is in no roll, vote, stamp, favour, claim or Register entry"],
  ["noBrass", "Three columns: no purse of credits buys brass, tape, kit or a ticket"],
  ["marchTown", "Audit to town: in weeks 7 and 8 schemes stop and the monument course opens"],
  ["marchYard", "Audit to yard and docket: the Audit's claims are fixtures and its job is on the docket"],
  ["keptAudit", "Audit: tickets stand and articles are kept, but a kept article is not sold again"],
  ["errors", "No whistle or handler threw, and the state stays JSON"],
];
/** Joins of the old game whose mechanism is gone, and why, printed for the record. */
const GONE: [string, string][] = [
  ["run, road", "runs are gone: a machine does one job a shift, a posting (visit.md). Carried and onePosting test what replaced them."],
  ["tram", "a posting costs no charge, so fares off a run's charge move nothing (visit.md)."],
  ["stampsTrade", "a stamp buys nothing (neighbours.md): stampsNothing asserts the opposite of the old join."],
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
const NAV = new Set(world.systems.filter((s) => s.nav || s.id === "trade" || s.id === "tote" || s.id === "handbook").map((s) => s.id)); // R5: trade and the Tote open as sheets, and so does the rule book
const MINE = new Set(["goals", "lines", "trade", "town", "tote"]);

const heard: Record<string, any[]> = {};
for (const ev of [EV.runSold, EV.placed, EV.lineTaken, EV.lineOutput, EV.hearing, EV.train, EV.founded, EV.strayCleared, EV.bet, EV.toppedOut, EV.wantFilled, "lines.filed", "tote.placed", "town.meeting"]) {
  ctx.on(ev, (p) => (heard[ev] ??= []).push({ ...(p ?? {}), _shift: S().clock.shift }));
}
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
  const c0 = P().credits, n0 = S().notices.length, last = S().notices[n0 - 1];
  const out = fn();
  const fresh = S().notices.slice(last ? S().notices.lastIndexOf(last) + 1 : 0);
  const sum = (test: RegExp) => fresh.filter((n) => test.test(n.text)).reduce((a, n) => a + Number(n.text.match(/(\d+) cr/)?.[1] ?? 0), 0);
  const card = sum(/^Induction card:/), firsts = sum(/^(Your first|First in the town)/);
  if (card && firsts) overlaps.add(`${what}: the Induction card paid ${card} cr and knockon's first of the era paid ${firsts} cr for the same deed`);
  return { out, extra: P().credits - c0 - net(out), card, firsts };
}

// ---------------------------------------------------------------- the docket, read every shift

const SUBS: Record<string, RegExp> = {
  goals: /^(register|board|letter|demo|sheet|neighbours|slips|pegs)$/, lines: /^(bench|board|claim|watch|demo|note|note:.+)$/,
  trade: /^(want-.+|dock-.+|fetch-.+|favours|rates|book|board|demo)$/, town: /^(scheme|train|hall|chest|house|demo.*)$/,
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
  const texts = flat.map((l) => l.text);
  for (const t of texts) if (texts.indexOf(t) !== texts.lastIndexOf(t)) docketDup.add(t.slice(0, 70));
  for (const y of S().strays.filter((x) => x.level === 0 && x.lineId)) {
    if (lines.filter((l) => l.text.includes(y.name) && l.go?.place === "lines").length > 1) strayRawDouble++;
    if (flat.filter((l) => l.text.includes(y.name) && l.go?.place === "lines").length > 1) strayShownDouble++;
  }
}

// ---------------------------------------------------------------- the scripted person

const me = P().crewId;
const held = () => S().lines.filter((l) => l.holder === me);
const ambitionPicked = G.pickAmbition(ctx, "topout");
let claimsFiled = 0;
const myFx = new Map<string, { lineId: string; done: boolean }>();
const mySlips: { id: string; fid: string; own: boolean; side: "a" | "b"; done: boolean }[] = [];

function tryClaim(): void {
  if (claimsFiled >= 1 && (held().length || L.yourClaims(ctx).some((c) => c.who === "you"))) return;
  if (claimsFiled >= 6 || P().charge < L.CLAIM_CHARGE) return;
  const cands = S().lines.filter((l) => L.canFile(ctx, l).ok)
    .map((l) => ({ l, H: L.fileableHearing(ctx, l)!, p: L.chance(ctx, L.playerFighter(ctx), L.holderEntry(ctx, l)) }))
    .sort((a, b) => a.H - b.H || b.p - a.p);
  const pick = cands.find((c) => c.p >= 0.7) ?? [...cands].sort((a, b) => b.p - a.p)[0];
  if (!pick || pick.p < 0.5) return;
  const had = ind().claim !== undefined;
  // A crew with no line files one claim a week free of the fee (neighbours.md); the card refunds what was paid.
  const fee = L.feeFor(ctx, me);
  const d = deed("a claim", () => L.fileClaim(ctx, pick.l.id), (r) => (r.ok ? -fee : 0));
  if (!d.out.ok) return;
  claimsFiled++;
  if (!had) {
    join("claim", ind().claim !== undefined && d.card === fee && d.extra === d.card + d.firsts, `Line ${pick.l.id} (form ${Math.round(pick.p * 100)}%), heard ${L.hourLabel(ctx, pick.H)}; fee ${fee} cr${fee ? "" : " (the crew's free claim)"}, ${d.card} cr back from the card on filing`);
    join("claimDocket", world.docket().some((l) => l.from === "lines" && l.go?.place === "lines" && l.go.sub === "board" && l.text.includes(`Line ${pick.l.id}`)));
  } else {
    once.claim = d.extra === 0;
    if (d.extra !== 0) join("claim", false, `a second claim paid ${d.extra} cr`);
  }
  const fx = S().fixtures.find((f) => f.by === "lines" && f.a.owner === "you" && !f.result && f.title.includes(pick.l.id));
  if (L.hearingAfter(pick.l, S().clock.shift) === pick.H) join("market", !!fx && !!TO.slice(ctx).markets[fx.id], fx ? `${fx.title}, chance ${Math.round((TO.slice(ctx).markets[fx.id]?.pA ?? 0) * 100)}%` : "no fixture posted");
}

function trySlips(): void {
  const now = S().clock.shift, t = TO.slice(ctx);
  for (const f of S().fixtures) {
    if (f.by !== "lines" || f.result || f.shift <= now || !t.markets[f.id]) continue;
    const own = f.a.owner === "you" || f.b.owner === "you";
    if (own && !myFx.has(f.id)) myFx.set(f.id, { lineId: f.title.replace(/^.*Line /, ""), done: false });
    if (t.slips.some((s) => s.who === "you" && s.legs.some((l) => l.fid === f.id))) continue;
    const others = mySlips.filter((s) => !s.own && !s.done).length;
    // Keeper three: a purse of 60 cr will stake 20 (the first week's purse runs lower since rooms and the gate pull on it).
    if (!own && (others >= 3 || P().credits < 60 || f.shift - now > 8)) continue;
    const side: "a" | "b" = own ? (f.a.owner === "you" ? "a" : "b") : t.markets[f.id]!.pA >= 0.5 ? "a" : "b";
    const stake = own ? 10 : 20;
    const had = ind().slip !== undefined;
    const d = deed("a slip", () => {
      const first = TO.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side }], stake });
      return first.ok ? first : TO.placeSlip(ctx, { who: "you", legs: [{ fid: f.id, side, pool: true }], stake });
    }, (out) => (out.ok ? -stake : 0));
    const r = d.out;
    if (!r.ok || !r.slip) continue;
    if (!had) join("slip", ind().slip !== undefined && d.card === G.INDUCTION_ROW_PAY && d.extra === d.card + d.firsts, `${stake} cr on ${r.slip.legs[0]!.label}; ${d.card} cr from the card at once`);
    else { once.slip = d.extra === 0; if (d.extra !== 0) join("slip", false, `a second slip paid ${d.extra} cr`); }
    mySlips.push({ id: r.slip.id, fid: f.id, own, side, done: false });
  }
}

/** What the person posted for each whistle, and why, so the settlement can be read against it. */
const posted = new Map<number, { why: string; p: { kind: string; ref?: string } }>();
let haulStage = 0, haulAt = -1, haulLine = "", haulGood: Good = "plate";
let wantStage = 0, wantAt = -1;
let wallStage = 0, wallGood: Good = "plate";
let trainStage = 0, trainId = "", trainGood: Good = "plate";

/** Fill every open box on the person's sheet, one posting each, in the order the script wants things done. */
function fillSheet(): void {
  for (const at of ctx.boxes()) {
    if (ctx.posting("you", at)) continue;
    const ok = (why: string) => { const p = ctx.posting("you", at)!; posted.set(at, { why, p: { kind: p.kind, ...(p.ref ? { ref: p.ref } : {}) } }); };
    // The crew's own crates home off its dock, once a line is held and its dock has a hold.
    const l = held()[0];
    if (haulStage === 0 && l && (TR.slice(ctx).lines[l.id]?.dock ?? 0) >= HOLD) {
      const q = TR.sendRun(ctx, { from: `dock:${l.id}`, good: l.good, crates: HOLD, to: "store" });
      if (q.ok && ctx.posting("you", at)) { haulStage = 1; haulAt = at; haulLine = l.id; haulGood = l.good; ok("haul"); continue; }
    }
    // A neighbour's want, for the Induction row.
    if (wantStage === 0) {
      const w = TR.neighbourOffers(ctx, "you").find((o) => o.posting.kind === "want" && o.posting.data?.favour === undefined && o.pay > -60);
      if (w && TR.postOffer(ctx, "you", at, w).ok) { wantStage = 1; wantAt = at; ok("want"); continue; }
    }
    // A hold home from the gate for the wall, then one for the train.
    if (wallStage === 0 && P().credits >= 120) {
      const o = TW.townOffer(ctx, "you", "wall");
      if (o && o.for === "wall" && TW.postTown(ctx, "you", at, o.good, "wall") === null) { wallStage = 1; wallGood = o.good; ok("wall"); continue; }
    }
    if (trainStage === 0 && wallStage >= 2 && P().credits >= 120) {
      const o = TW.townOffer(ctx, "you", "train", at);
      const ord = o?.for === "train" ? TW.town(ctx).orders.find((x) => x.id === String(o.ref)) : undefined;
      // A posting for the train loads it at its whistle, so the good is one the train will still take then: what is
      // left on the order after the holds other residents have posted for it at earlier whistles.
      const shift0 = ctx.now() - S().clock.shift;
      const posted = (g: Good) => S().residents.reduce((a, r) => a + ctx.boxes().filter((b) => b <= at && b - shift0 <= (ord?.leaves ?? -1)).reduce((k, b) => { const p = ctx.posting(r.id, b); return k + (p?.by === "town" && p.data?.for === "train" && p.data?.good === g ? HOLD : 0); }, 0), 0);
      const g = ord?.goods.map((x) => ({ g: x.g, room: x.need - x.loaded - posted(x.g) })).filter((x) => x.room >= HOLD).sort((a, b) => b.room - a.room)[0]?.g;
      if (o && ord && g) {
        const l0 = ord.loaders.you?.[g] ?? 0, s0 = store(g);
        if (TW.postTown(ctx, "you", at, g, "train") === null) { trainStage = 1; trainId = ord.id; trainGood = g; trainPosted = { at, l0, s0 }; ok("train"); continue; }
      }
    }
    // Otherwise the Company's best ticket.
    const co = TR.companyOffers(ctx)[0];
    if (co && TR.postOffer(ctx, "you", at, co).ok) ok("company");
  }
}

function tryWall(): void {
  const sc = TW.current(TW.town(ctx));
  if (!sc || wallStage !== 1 || store(wallGood) < 1) return;
  const s0 = store(wallGood), had = ind().crate !== undefined;
  const crates0 = sc.crates.you ?? 0, shares0 = sc.shares.you ?? 0, n0 = (heard[EV.placed] ?? []).filter((e) => e.who === "you").length;
  const d = deed("a crate on the wall", () => TW.playerPlace(ctx, wallGood, HOLD), () => 0);
  const r = d.out;
  if (!r.ok) return;
  const extra = d.extra - d.firsts;
  const evs = (heard[EV.placed] ?? []).filter((e) => e.who === "you"), ev = evs[evs.length - 1];
  const booked = store(wallGood) === s0 - r.crates && (sc.crates.you ?? 0) === crates0 + r.crates && (sc.shares.you ?? 0) === shares0 + r.shares
    && evs.length === n0 + 1 && ev?.crates === r.crates && ev?.schemeId === sc.key;
  if (!had) join("wall", booked && ind().crate !== undefined && d.card === G.INDUCTION_ROW_PAY && extra === d.card, `${r.crates} ${wallGood} from the gate by a town posting, then placed: ${r.shares} shares, ${d.card} cr from the card`);
  else { once.crate = extra === 0; if (extra !== 0 || !booked) join("wall", false, `a second placing paid ${extra} cr or was not booked`); }
  wallStage = 2;
  const a = G.slice(ctx).amb, p = G.ambProgress(S(), a);
  const other = Math.max(0, ...Object.entries(sc.shares).filter(([w]) => w !== "you").map(([, n]) => n));
  const leads = (sc.shares.you ?? 0) > other;
  join("ambition", !!p && p.done >= 1 && a.n[`sh.${sc.key}.you`] === sc.crates.you && p.count.includes("largest holding") === leads && a.n.crates === (TW.town(ctx).totals.placed.you ?? a.n.crates),
    p ? `${p.done}/${p.total}: ${p.count} The town has you on ${sc.shares.you ?? 0} shares against ${other}` : `no ambition picked (${ambitionPicked})`);
}

const loads: Record<string, Partial<Record<Good, number>>> = {};
/** Keeper four: a town posting for the train loads it from the gate at its whistle and brings nothing home. */
let trainPosted: { at: number; l0: number; s0: number } | null = null;
function tryTrain(): void {
  if (trainStage !== 1 || !trainPosted || ctx.now() < trainPosted.at) return;
  const o = TW.town(ctx).orders.find((x) => x.id === trainId);
  if (!o) { trainStage = 0; return; }
  const took = (o.loaders.you?.[trainGood] ?? 0) - trainPosted.l0;
  if (took <= 0) { trainStage = 0; return; }
  if (store(trainGood) > trainPosted.s0) { join("train", false, `the posting for the train brought ${store(trainGood) - trainPosted.s0} ${trainGood} home`); return; }
  (loads[o.id] ??= {})[trainGood] = (loads[o.id]![trainGood] ?? 0) + took;
  trainStage = 2;
}

let charterStage = 0, subsMade = 0;
let meetingWatch: { at: number; what: string; fee: number; got: number } | null = null;
function tryCharter(): void {
  const s = TW.town(ctx), now = S().clock.shift;
  if (!s.charter && charterStage === 0) {
    const what = TW.available(s, ctx)[0];
    if (!what) return;
    const had = ind().meeting !== undefined;
    const d = deed("a charter raised", () => TW.raiseCharter(ctx, what, "you"), () => 0);
    if (d.out) return;
    charterStage = 1;
    if (!had) join("meeting", ind().meeting !== undefined && d.card === G.INDUCTION_ROW_PAY && d.extra === d.card + d.firsts, `raised the charter for ${what}; ${d.card} cr from the card at once`);
  }
  const c = s.charter;
  if (!c) return;
  if (subsMade < 2 && P().credits >= 80) {
    const had = ind().meeting !== undefined;
    const d = deed("a subscription", () => TW.subscribe(ctx, "you", 10), (err) => (err ? 0 : -10));
    if (!d.out) {
      subsMade++;
      if (!had) join("meeting", ind().meeting !== undefined && d.card === G.INDUCTION_ROW_PAY && d.extra === d.card + d.firsts, `10 cr to the charter for ${c.what}; ${d.card} cr from the card at once`);
      else { once.meeting = d.extra === 0; if (d.extra !== 0) join("meeting", false, `a second subscription paid ${d.extra} cr`); }
    }
  }
  if (TW.nextMeeting(ctx) - now === 1) {
    const give = Math.min(c.fee - TW.subscribed(c), P().credits - 30, TW.charterRoom(ctx, "you"));
    if (give > 0) TW.subscribe(ctx, "you", give);
    meetingWatch = { at: now + 1, what: c.what, fee: c.fee, got: TW.subscribed(c) };
  }
}

const STRAY = "JOINS CHECK";
let strayStage = 0, strayTries = 0, strayLine = "";
function tryStray(): void {
  const l = held()[0];
  if (strayStage === 0 && l && result.output && !L.burning(ctx, l.id) && S().clock.shift % SHIFTS_PER_WEEK < SHIFTS_PER_WEEK - 4) {
    // Staged: a Class A stray denned beside the line, as knockon leaves one when it has walked up from the Deep.
    S().strays.push({ name: STRAY, kind: "ram", grade: "A", wokenBy: me, level: 0, lineId: l.id, hoard: {}, bounty: 400 });
    // Staged too: the line's bins topped up, so it is fed and makes 2, of which the stray's half is 1.
    const ls = TR.slice(ctx).lines[l.id]!;
    for (const g of TR.RECIPE[l.good]) { TR.slice(ctx).ledger.in += TR.BIN_CAP - (ls.bin[g] ?? 0); ls.bin[g] = TR.BIN_CAP; }
    strayLine = l.id; strayStage = 1;
    return;
  }
  if (strayStage !== 2 || P().charge < L.STRAY_CHARGE || strayTries >= 5) return;
  const y = S().strays.find((x) => x.name === STRAY);
  if (!y) { join("strayPaid", false, "the stray was gone before it was cleared"); strayStage = 3; return; }
  const pay = L.strayPay(y), hoard = { ...y.hoard }, now = S().clock.shift;
  const s0: Partial<Record<Good, number>> = {};
  for (const g of Object.keys(hoard) as Good[]) s0[g] = store(g);
  strayTries++;
  const d = deed("a stray cleared", () => L.clearStray(ctx, STRAY), () => 0);
  const r = d.out;
  if (!r.ok || r.bout?.winner !== "a") return;
  const paidOnce = d.extra - d.firsts === pay;
  const hoardHome = (Object.keys(hoard) as Good[]).every((g) => store(g) === (s0[g] ?? 0) + (hoard[g] ?? 0));
  const gone = !S().strays.some((x) => x.name === STRAY);
  const told = !!noticeAt(now, (t) => t.includes(STRAY) && t.includes("cleared the stray"), "lines")?.cause && (heard[EV.strayCleared] ?? []).some((e) => e.name === STRAY && e.who === "you")
    && S().register.some((e) => e.what === "First to clear a stray at the lines");
  join("strayPaid", paidOnce && pay === Math.round(400 * L.YARD_PAY) && hoardHome && gone && told,
    `bounty 400 cr posted, ${pay} cr paid ${paidOnce ? "once" : `as ${d.extra - d.firsts} cr`}, hoard ${L.hoardText({ ...y, hoard })} to the store${strayTries > 1 ? `, at try ${strayTries}` : ""}`);
  strayStage = 3;
}

function act(): void {
  tryClaim();
  trySlips();
  tryStray();
  tryWall();
  tryTrain();
  tryCharter();
  fillSheet();
}

/** What the neighbours made of the whistle just sounded. */
function afterWhistle(before: { store: Record<string, number>; held: string[]; wins: Record<string, number>; strayHoard: number; credits: number; dock: Record<string, number>; sold: number }): void {
  const now = S().clock.shift, at = ctx.now(), t = TO.slice(ctx);
  // Hearings of mine fought at this whistle: the town counts the win for whoever's machine won it.
  for (const [fid, fx] of myFx) {
    const f = S().fixtures.find((x) => x.id === fid);
    if (fx.done || !f?.result) continue;
    const winner = f.result.winner === f.a.id ? f.a : f.result.winner === f.b.id ? f.b : null;
    const owner = winner?.owner;
    if (owner && owner !== "company" && !TW.isMeeting(ctx)) {
      const n = TW.town(ctx).fort.wins[owner] ?? 0;
      join("marshal", n === (before.wins[owner] ?? 0) + 1, `${f.title} fought ${ctx.when(now)}, won by ${owner === "you" ? "your" : `${owner}'s`} ${winner!.name}: the town's count of hearings won went ${before.wins[owner] ?? 0} to ${n}`);
    }
  }
  for (const [fid, fx] of myFx) {
    const f = S().fixtures.find((x) => x.id === fid);
    if (fx.done || !f?.result) continue;
    fx.done = true;
    const won = f.result.winner === (f.a.owner === "you" ? f.a.id : f.b.id);
    const line = S().lines.find((l) => l.id === fx.lineId);
    if (!won || line?.holder !== me || before.held.includes(fx.lineId)) continue;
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
    const told = noticeAt(now, (x) => x.startsWith("The Tote: your bet on") && x.includes("came in"), "tote");
    join("hearingPays", slip.status === "won" && slip.paid > slip.stake && !!told?.cause && (heard[EV.bet] ?? []).some((e) => e.who === "you" && e.returned === slip.paid && e._shift === now),
      `${slip.stake} cr on ${slip.legs[0]!.label} returned ${slip.paid} cr`);
  }
  // A line held before this whistle made onto its dock and nothing came home by itself.
  for (const id of before.held) {
    const line = S().lines.find((l) => l.id === id);
    const ev = (heard[EV.lineOutput] ?? []).find((e) => e.lineId === id && e._shift === now);
    if (!line || line.holder !== me || !ev) continue;
    const ls = TR.slice(ctx).lines[id]!;
    // What the crew's machines carried off this dock at the whistle, the person's and crew-mates' alike.
    const carried = TR.slice(ctx).done.filter((d) => (d.label.startsWith("carried") && d.label.includes(`from the ${id} dock`))
      // an open box of a lit crew member works the dock too, once it stands at 8 or more
      || (TR.wasOpen(d) && d.label.includes(`crew's ${id} dock`))).length * HOLD;
    const dockOk = ls.dock === (before.dock[id] ?? 0) + ev.toDock - carried;
    if (!ev.stray) join("output", ev.crates > 0 && ev.toStore === 0 && ev.toMates === 0 && ev.toDock === ev.crates && dockOk && ls.lastMade === ev.crates,
      `Line ${id} made ${ev.crates} ${line.good}, all onto its dock (${before.dock[id]} before, ${carried} carried off, ${ls.dock} of ${TR.DOCK_CAP} there now); none to anyone's store`);
    // An unfed line makes 1 a shift, half of which rounds to nothing: judge the stray on a shift the line makes 2.
    if (strayStage === 1 && id === strayLine && ev.crates >= 2) {
      const y = S().strays.find((x) => x.name === STRAY);
      const ate = (y?.hoard[line.good] ?? 0) - before.strayHoard;
      join("strayHalf", !!y && ev.stray > 0 && ate === ev.stray && ev.stray >= Math.floor(ev.crates / 2),
        `staged stray beside Line ${id}: of ${ev.crates} ${line.good} made, ${ev.stray} went into its hoard`);
      strayStage = 2;
    }
  }
  // The haul off the dock, settled at its whistle.
  if (haulStage === 1 && haulAt === at) {
    const done = TR.slice(ctx).done.find((d) => d.who === "you");
    const gained = store(haulGood) - (before.store[haulGood] ?? 0);
    // The haul itself moves no credits (done.net); other places may pay the person at the same whistle (a train, a share).
    join("haul", gained === HOLD && !!done && done.kind === "crew" && done.net === 0 && /to your store/.test(done.label),
      `${HOLD} ${haulGood} off the ${haulLine} dock into the store at ${ctx.when(now)}, nothing paid for it (${P().credits - before.credits} cr moved at that whistle from elsewhere); the report: "${done?.label ?? "nothing"}"`);
    haulStage = 2;
  }
  // The want, settled at its whistle.
  if (wantStage === 1 && wantAt === at) {
    const done = TR.slice(ctx).done.find((d) => d.who === "you");
    const filled = (heard[EV.wantFilled] ?? []).some((e) => e.who === "you" && e._shift === now);
    if (filled) join("want", ind().want !== undefined && !!done && done.kind === "want", `${done?.label ?? "?"}: net ${done?.net ?? 0} cr, and the card's row ticked`);
    wantStage = filled ? 2 : 0;
  }
  // Every paid posting is heard as a hold carried; nobody is settled twice; the sheet holds one posting a box.
  const done = TR.slice(ctx).done;
  const whos = done.map((d) => d.who);
  const dup = whos.filter((w, i) => whos.indexOf(w) !== i);
  const sold = (heard[EV.runSold] ?? []).filter((e) => e._shift === now);
  const paid = done.filter((d) => d.net > 0 || d.kind === "company");
  join("onePosting", dup.length === 0, dup.length ? `settled twice at ${ctx.when(now)}: ${dup.join(", ")}` : `${done.length} postings settled at the last whistle, one a resident`);
  // A box left open is the Company's work, not a deed of the resident's, and is heard by nobody (R9).
  const carriedN = done.filter((d) => d.label.startsWith("carried") && d.note !== TR.OPEN_NOTE).length;
  if (carriedN) join("carried", sold.length === carriedN && sold.every((e) => typeof e.road === "string" && / to /.test(e.road)),
    `${sold.length} heard as carried of ${carriedN} holds carried at ${ctx.when(now)} (${paid.length} paid); for example "${sold[0]?.road ?? ""}"`);
  // The train.
  const snap = trainSnap as { pays: Record<string, number>; full: boolean; shift: number } | null;
  if (trainStage === 2 && snap && snap.shift === now && !TW.town(ctx).orders.some((o) => o.id === trainId)) {
    const mine = loads[trainId] ?? {};
    const due = Math.round((Object.keys(mine) as Good[]).reduce((a, g) => a + (mine[g] ?? 0) * (snap.pays[g] ?? 0), 0));
    const told = noticeAt(now, (x) => x.includes("train leaves") && x.includes("You are paid"), "town");
    const got = Number(told?.text.match(/You are paid (\d+) cr/)?.[1] ?? -1);
    const what = (Object.keys(mine) as Good[]).map((g) => `${mine[g]} ${g} at ${snap.pays[g]} cr`).join(", ");
    join("train", got === due && due > 0 && told?.cause === "The Despatch Office", `${what} (${snap.full ? "full, the export price" : "short"}): due ${due} cr, paid ${got} cr`);
    trainStage = 3;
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
  const ts = TR.slice(ctx);
  for (const g of Object.keys(ts.rates.gate ?? {}) as Good[]) {
    if (TW.gate(ctx, g) !== TR.gatePay(S(), ts, g)) { gateAgreed = false; gateNote = `at ${ctx.when()} the town has ${g} at ${TW.gate(ctx, g)} and trade's gate pays ${TR.gatePay(S(), ts, g)}`; }
  }
  if (!ts.rates.gate) { gateAgreed = false; gateNote = "trade publishes no gate prices"; }
  // A hearing of the person's in the sheet's reach holds its box: a posting there is refused.
  for (const f of S().fixtures) {
    const at = absShift(S().clock.era, f.shift);
    if (f.result || f.by !== "lines" || (f.a.owner !== "you" && f.b.owner !== "you") || !ctx.boxes().includes(at)) continue;
    const p = ctx.posting("you", at);
    const r = ctx.post("you", at, { kind: "company", by: "trade", label: "Company, gate carriage", ref: "gate" });
    // Two hearings on one line at one whistle share the keeper's one box.
    const same = S().fixtures.find((x) => x.id === p?.ref);
    join("hearingBox", p?.kind === "hearing" && !!same && same.shift === f.shift && !r.ok, `${f.title}, ${ctx.when(f.shift)}: the box reads "${p?.label ?? "empty"}"; a Company posting there was ${r.ok ? "taken" : `refused ("${r.why}")`}`);
  }
  const y = S().strays.find((x) => x.name === STRAY), sl = S().lines.find((l) => l.id === strayLine);
  const before = {
    store: { ...P().store } as Record<string, number>, held: held().map((l) => l.id), wins: { ...TW.town(ctx).fort.wins }, strayHoard: (sl && y?.hoard[sl.good]) || 0,
    credits: P().credits, dock: Object.fromEntries(held().map((l) => [l.id, TR.slice(ctx).lines[l.id]!.dock])), sold: (heard[EV.runSold] ?? []).length,
  };
  world.soundWhistle();
  afterWhistle(before);
  if (i % SHIFTS_PER_WEEK === 0 && JSON.stringify(JSON.parse(JSON.stringify(S()))) !== JSON.stringify(S())) { errors++; origError("state does not survive JSON at shift", S().clock.shift); }
}
const ts = TR.slice(ctx);
join("gate", gateAgreed, gateAgreed ? `the same every shift of the fortnight; today plate ${ts.rates.gate?.plate}, grit ${ts.rates.gate?.grit}` : gateNote);
join("strayDocket", strayStage >= 2 && strayShownDouble === 0, strayStage >= 2 ? `the docket showed one line${strayRawDouble ? `; the yard and knockon both still write one (${strayRawDouble} shifts), and goals keeps the yard's` : ""}` : "no stray was staged");
join("docketGo", docketMine.size === 0, docketMine.size ? [...docketMine].slice(0, 3).join(" | ") : `${docketRead} lines read over ${FORTNIGHT} shifts`);
join("docketDup", docketDup.size === 0, docketDup.size ? [...docketDup].slice(0, 3).join(" | ") : "");

/** A fresh world for one case. */
function fresh(people = 24): World { const w = new World(newWorld(seed, "you", people)); w.use(SYSTEMS); return w; }

if (!result.want) {
  // No crew posted a want the person could carry in the fortnight: staged, another crew holds a line with an empty bin.
  const w = fresh(), c = w.ctx;
  const other = w.state.crews.find((x) => x.id !== w.state.player.crewId)!;
  const line = w.state.lines.find((l) => TR.RECIPE[l.good].length > 0)!;
  line.holder = other.id; line.heldSince = 0;
  for (const g of TR.RECIPE[line.good]) TR.slice(c).lines[line.id]!.bin[g] = 0;
  TR.postWants(c);
  const o = TR.neighbourOffers(c, "you").find((x) => x.posting.kind === "want" && x.posting.data?.favour === undefined);
  const at = c.boxes()[0]!;
  const r = o ? TR.postOffer(c, "you", at, o) : { ok: false, why: "no want offered" };
  const c0 = w.state.player.credits;
  let filled = false;
  c.on(EV.wantFilled, (p) => { if (p?.who === "you") filled = true; });
  w.soundWhistle();
  const d = TR.slice(c).done.find((x) => x.who === "you");
  const card = G.slice(c).ind.want !== undefined;
  join("want", r.ok && filled && card && d?.kind === "want", `staged (${other.name} holds ${line.id} with an empty bin): ${o ? o.text.slice(0, 80) : "no want"}; posted ${r.ok ? "" : `refused (${r.why}) `}and settled as "${d?.label ?? "nothing"}", ${w.state.player.credits - c0} cr in with the card's row`);
}

// ---------------------------------------------------------------- the town's buildings, read off the town's own code
/**
 * Put `key` under scaffold in place of whatever the lot drew and top it out through playerPlace, so the town's own
 * topping out runs. Staged: crates are handed over, and the week's share limit is lifted by moving the week book on.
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
    TW.weekBook(c).wall = {};
    if (!TW.playerPlace(c, g, 1, at).ok) break;
  }
  return sc.key === key && sc.toppedOut !== undefined;
}

{
  // The Reading Room.
  const w = fresh(), c = w.ctx;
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
  // The room's own bill (R8 put it in kind), staged.
  for (const [g, n] of Object.entries(ROOM_BY_KEY.attic!.goods)) c.addGoods(g as Good, n ?? 0);
  c.addCredits(ROOM_BY_KEY.attic!.credits, "check");
  const cap0 = TR.storeCap(w.state);
  const err = TW.fitRoom(c, "attic");
  join("attic", !err && w.state.flags["town.storeBonus"] === 20 && TR.storeCap(w.state) === cap0 + 20, err ?? `store limit ${cap0} before the attic, ${TR.storeCap(w.state)} after`);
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
    `Line ${line.id} alight made ${made} where it would have made ${plain}; the fire ${spread ? "spread" : "did not spread"} to Line ${next.id} and both ${out ? "were" : "were not"} out three shifts on`);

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
    said ? `"${said.text.slice(Math.max(0, said.text.indexOf("The Fire Station")), said.text.indexOf("The Fire Station") + 74)}..."; ${built ? "built" : "not built"}` : "no notice of the fire");
}

// ---------------------------------------------------------------- tickets, the docket's book

{
  // Stamps: exchanged stamps change no offer.
  const w = fresh(), c = w.ctx;
  const pay = () => JSON.stringify(TR.wholeBoard(c, "you").map((o) => o.pay));
  const before = pay();
  for (const r of w.state.residents) if (!r.isPlayer) { G.stampBook(c, r.id).given.obliged += 3; G.stampBook(c, r.id).got.commended += 3; }
  join("stampsNothing", pay() === before, `${TR.wholeBoard(c, "you").length} offers on the board, each paying the same before and after every neighbour was stamped six times`);

  // The fitted machine on the resident's card.
  const bot = w.state.player.bot;
  const words = G.machineWords(c, "you", bot);
  const engineSays = typeof c.engine.brief === "function" ? c.engine.brief(ctxFighter(c)) : "";
  join("fittedBuild", !!words.text && words.text.includes(bot.name) && (!engineSays || words.text === engineSays), `"${words.text.slice(0, 90)}"`);

  // A wall order loaded in a tape reader acts only on a whistle with a town posting of the person's.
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
  const idle = s0 - (w.state.player.store[g] ?? 0);
  const at = c.boxes()[0]!;
  TW.postTown(c, "you", at, g, "wall");
  const s1 = w.state.player.store[g] ?? 0;
  w.soundWhistle();
  const went = s1 + HOLD - (w.state.player.store[g] ?? 0);
  join("wallOrder", loaded === null && w.state.flags["order.foreman.town.2"] === true && idle === 0 && went >= 1 && went <= 4,
    loaded ?? `${idle} ${g} placed at a whistle with no posting; ${went} placed at the whistle of a town posting`);
}

/** The person's machine as a fighter, for the engine's one-line description. */
function ctxFighter(c: typeof ctx) {
  const b = c.state.player.bot, f = c.engine.stock(b.kind as never, { owner: "you", name: b.name });
  if (b.build !== undefined && b.build !== null) f.build = b.build;
  return f;
}

// ---------------------------------------------------------------- between residents

{
  // The ask to stand: the person files and asks a crew-mate; the mate's press makes their machine the entry.
  const w = fresh(), c = w.ctx;
  const mate = (c.crew(w.state.player.crewId)?.members ?? []).find((m) => m !== "you")!;
  c.addCredits(L.CLAIM_FEE, "staged: the fee, which a newcomer's purse does not hold");
  let note = "no line could be filed on", ok = false;
  for (let i = 0; i < 6 && !ok; i++) {
    const line = w.state.lines.find((l) => !l.holder && L.canFile(c, l).ok && (L.fileableHearing(c, l) ?? 0) - w.state.clock.shift >= L.CLOSE + 1);
    if (!line) { w.soundWhistle(); continue; }
    const r = L.fileClaim(c, line.id, "bench", { ask: mate });
    const cl = L.slice(c).claims.find((x) => x.who === "you" && x.lineId === line.id);
    if (!r.ok || !cl?.ask) { note = `filed ${r.ok}, ask ${cl?.ask ? "sent" : `not sent: ${r.why}`}`; break; }
    const entry0 = L.claimantFighter(c, cl, line).owner;
    const why = NB.answerSlip(c, cl.ask.id, mate);
    const fx = w.state.fixtures.find((f) => f.id === cl.fixtureId);
    const entry1 = L.claimantFighter(c, cl, line);
    const fxOwner = fx ? fx.a.owner : entry1.owner;
    const at = absShift(w.state.clock.era, cl.hearing);
    const boxNote = c.boxes().includes(at) ? ` The ${L.hourLabel(c, cl.hearing)} box is now ${c.posting(mate, at)?.kind === "hearing" ? `${mate}'s` : "not the mate's"}.` : "";
    ok = why === null && entry0 === "you" && entry1.owner === mate && fxOwner === mate && cl.entrant === mate && cl.ask.state === "done";
    note = `Line ${line.id}: filed with ${entry0 === "you" ? "TIN OPENER" : entry0}; ${mate} pressed Stand${why ? ` (refused: ${why})` : ""} and the ${fx ? "fixture" : "entry"} now carries ${entry1.name} (${fxOwner}).${boxNote}`;
  }
  join("askStand", ok, note);
}

{
  // Held shares: a share placed on Monday, a second refused on Wednesday and taken on Friday.
  const w = fresh(), c = w.ctx;
  while (!TW.current(TW.town(c)) || c.day() !== 0) w.soundWhistle();
  const share = TW.current(TW.town(c))!.cut?.share ?? 1;
  /** An open slot's good now, with a crate of it handed over (staged). */
  const openGood = (): Good | null => {
    const sc = TW.current(TW.town(c));
    const g = sc?.rows.flatMap((r) => r.slots).find((x) => !x.by)?.g as Good | undefined;
    if (g) c.addGoods(g, share);
    return g ?? null;
  };
  const g0 = openGood()!;
  const first = TW.playerPlace(c, g0, share);
  while (c.day() < 2) w.soundWhistle();
  const g1 = openGood();
  const wed = g1 ? TW.playerPlace(c, g1, 1) : { ok: false as const, why: "topped out" };
  while (c.day() < 4) w.soundWhistle();
  const g2 = openGood();
  const left = !!g2;
  const fri = g2 ? TW.playerPlace(c, g2, 1) : { ok: true as const, crates: 0, shares: 0, bonds: [], last: false };
  join("heldShare", first.ok && !wed.ok && fri.ok && left && /Thursday 22\.00|Friday 06\.00/.test((wed as { why: string }).why ?? ""),
    `share ${share}: Monday ${first.ok ? `placed ${first.crates}` : `refused`}; Wednesday ${wed.ok ? "taken" : `refused ("${(wed as { why: string }).why.slice(0, 70)}...")`}; Friday ${fri.ok ? (left ? "taken" : "nothing left to place") : `refused ("${(fri as { why: string }).why}")`} (crates staged)`);
}

{
  // The lamp and the dock: a crew-mate whose lamp is out may not carry off the crew's dock, nor is a posting of theirs settled from it.
  const w = fresh(), c = w.ctx;
  const line = w.state.lines[0]!;
  line.holder = w.state.player.crewId; line.heldSince = 0;
  TR.slice(c).lines[line.id]!.dock = 8;
  const mate = (c.crew(w.state.player.crewId)?.members ?? []).find((m) => m !== "you")!;
  w.state.lamps[mate] = c.now();
  const spec: TR.RunSpec = { from: `dock:${line.id}`, good: line.good, crates: HOLD, to: "gate" };
  const lit = TR.quoteRun(c, spec, mate).ok && TR.crewOffers(c, mate).some((o) => String(o.posting.data?.from) === `dock:${line.id}`);
  const at = c.boxes()[0]!;
  c.unpost(mate, at);
  c.post(mate, at, { kind: "crew", by: "trade", label: `${line.id} dock to the gate`, ref: line.id, data: { from: spec.from, to: "gate", good: line.good } });
  w.state.lamps[mate] = c.now() - 25;
  const out = !TR.quoteRun(c, spec, mate).ok && !TR.crewOffers(c, mate).some((o) => String(o.posting.data?.from) === `dock:${line.id}`);
  // Keep the lamp out across the whistle (an understudy who looks in is seen again).
  const looks = c.present(mate);
  const dock0 = TR.slice(c).lines[line.id]!.dock;
  w.soundWhistle();
  w.state.lamps[mate] = Math.min(w.state.lamps[mate]!, c.now() - 25);
  const d = TR.slice(c).done.find((x) => x.who === mate);
  const made = TR.slice(c).lines[line.id]!.lastMade;
  // What left the dock, less the holds lit crew-mates' open boxes took (the dock is at 8, so theirs work it).
  const tookOff = dock0 + made - TR.slice(c).lines[line.id]!.dock
    - HOLD * TR.slice(c).done.filter((x) => x.who !== mate && TR.wasOpen(x) && x.label.includes(`${line.id} dock`)).length;
  const relit = looks;
  join("lampDock", lit && out && (relit || (tookOff <= 0 && !!d && !/dock/.test(d.label))),
    `${mate} with a lamp lit ${lit ? "may" : "may not"} carry off the ${line.id} dock; with it out ${out ? "may not" : "still may"}${relit ? ` (looked in at the whistle, so lit again)` : `; the posting left before settled as "${d?.label ?? "nothing"}", ${tookOff} off the dock`}`);
}

{
  // Empty houses: a town of six, three weeks, and nothing in the state carries the name or id of a house to let.
  const w = fresh(6), c = w.ctx;
  for (let i = 0; i < 3 * SHIFTS_PER_WEEK; i++) w.soundWhistle();
  const living = new Set(w.state.residents.map((r) => r.id));
  const names = ["mara", "ox", "len", "dot", "pim", "greta", "sol", "wren", "tab", "ida", "bram", "nell", "fitch", "ada", "col", "june", "rook", "hal", "vi", "mott", "enid", "gus", "peg"];
  const ghosts = names.map((n, k) => ({ n, id: `r${k}` })).filter((x) => !living.has(x.id));
  const ghostName = new Set(ghosts.map((x) => x.n)), ghostId = new Set(ghosts.map((x) => x.id));
  const bad: string[] = [];
  const look = (where: string, ids: Iterable<string>) => { for (const id of ids) if (ghostId.has(id)) bad.push(`${where}: ${id}`); };
  const P2 = w.state.places as Record<string, any>;
  const sc = TW.current(TW.town(c));
  for (const line of TW.rollLines(c)) for (const n of ghostName) if (new RegExp(`^${n}\\s`).test(line)) bad.push(`roll: ${n}`);
  if (sc) look("scheme crates", Object.keys(sc.crates));
  look("stamps", Object.keys(P2.goals?.stamps ?? {}));
  look("favours", (P2.trade?.favours ?? []).flatMap((f: any) => [f.owedBy, f.heldBy]));
  look("claims", (P2.lines?.claims ?? []).map((x: any) => x.who));
  look("votes", Object.keys(P2.town?.votes ?? {}));
  look("Tote slips", (P2.tote?.slips ?? []).map((x: any) => x.who));
  look("counts", Object.values(w.state.counts).flat());
  for (const e of w.state.register) for (const n of ghostName) if (new RegExp(`\\b${n}\\b`).test(e.who)) bad.push(`Register: ${e.what}, ${e.who}`);
  join("emptyHouse", bad.length === 0, bad.length ? bad.slice(0, 4).join("; ") : `${ghosts.length} houses to let, three weeks: none of them in the roll, stamps, favours, claims, votes, slips, counts or the Register (${w.state.register.length} entries)`);
}

{
  // Credits buy no brass: a full purse at the hatch, the shed, the scout, a pattern.
  const w = fresh(), c = w.ctx;
  c.setMod(MOD.storesHatch, 1, "check", 999);
  c.addCredits(50_000, "check");
  const p0 = { brass: w.state.player.brass, tape: w.state.player.punchTape, kit: w.state.player.kit.length, tickets: w.state.player.tickets.length };
  const tries: string[] = [];
  for (const h of TW.HATCH) tries.push(`${h.key}: ${TW.buyHatch(c, h.key) ?? "sold"}`);
  tries.push(`shed: ${L.buyShed(c, "ram", "CHECK") ? "sold" : "refused"}`);
  const l0 = w.state.lines[0]!;
  tries.push(`scout: ${L.buyScout(c, l0.id) ? "sold" : "refused"}`);
  const p1 = { brass: w.state.player.brass, tape: w.state.player.punchTape, kit: w.state.player.kit.length, tickets: w.state.player.tickets.length };
  const still = JSON.stringify(p0) === JSON.stringify(p1) && w.state.player.credits === 50_000 + 100;
  join("noBrass", still && tries.every((t) => !/sold$/.test(t)), `with 50,100 cr and no brass: ${tries.join("; ")}; brass ${p1.brass}, tape ${p1.tape}, kit ${p1.kit}, purse ${w.state.player.credits} cr`);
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
  // Through the march: whenever the person has an Audit job (a claim on their crew's line, or a line they could stand
  // for under the floor on form), the docket carries an Audit line to the yard.
  let fxSeen = 0, jobs = 0, shown = 0, missed = "";
  while (w.state.clock.era === 1) {
    const open = L.auditClaims(c).filter((f) => !f.result);
    fxSeen = Math.max(fxSeen, open.length);
    const has = open.some((f) => L.auditLine(c, f)?.holder === w.state.player.crewId || L.canStand(c, f, "bench").ok);
    if (has) {
      jobs++;
      if (w.docket().some((l) => l.from === "audit" && l.go?.place === "lines")) shown++;
      else if (!missed) missed = c.when();
    }
    w.soundWhistle();
  }
  join("marchYard", fxSeen > 0 && jobs > 0 && shown === jobs, `Audit fixtures posted (up to ${fxSeen} open at once); the person had a job at ${jobs} whistles of the march and the docket showed it at ${shown}${missed ? `; first missed ${missed}` : ""}`);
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
console.log("\nGone with the old game:");
for (const [id, why] of GONE) console.log(`  ${id}: ${why}`);
if (overlaps.size) {
  console.log("\nPaid twice over, by two systems:");
  for (const o of overlaps) console.log(`  ${o}`);
}
if (docketTheirs.size) {
  console.log("\nDocket lines for deep, offices and knockon to put right (not counted here):");
  for (const [k, n] of [...docketTheirs].sort()) console.log(`  ${k} (${n} line-shifts)`);
}
const bad = JOINS.filter(([id]) => stateOf(id) !== "works");
console.log(`\n${JOINS.length - bad.length} of ${JOINS.length} joins work.${bad.length ? ` Not working: ${bad.map(([id]) => id).join(", ")}.` : ""}`);
console.log(bad.length || errors || overlaps.size ? "FAILED" : "ok");
process.exit(bad.length || errors || overlaps.size ? 1 : 0);
