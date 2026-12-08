/**
 * A scripted visitor for the Offices, alone: the "competent" player of scripts/works-models/offices6_sim.py, cut down to one
 * person. It budgets its card (never starts a turn that would leave fewer boxes than the walk to the nearest lift plus a spare),
 * keeps boxes for the rooms to come and for the watchman, and uses only what a player sees: rounds that are known, seals, the
 * floor, the directory, the watchman's place and his torch. It knows what each kind of drawer tends to hold, not what is in one.
 * DOM-free. Used by scripts/works-offices-check.ts to measure the port against the paper model.
 */
import * as E from "./model";
import type { Act, Art, BotAct, Box, Person, Plan, Visit } from "./model";

const PRIOR: Record<string, number[]> = {
  "corridor:mail cart": [0, 1, 2], "office:floor polisher": [1, 2, 3], "office:shredder": [2, 3],
  "store:franking machine": [1, 2], "back office:floor polisher": [1, 2], "back office:commissionaire": [3, 3, 4],
};
const EVT: Record<string, number[]> = {
  pigeonholes: [30], "mail sack": [67], desks: [30], "filing cabinet": [25, 104], strongbox: [117], "side cabinet": [78],
  shelves: [60], crate: [25, 95], "director's desk": [20, 120], "plan chest": [140], strongroom: [950],
  // The head's safe: two reels of punch tape, which pay in tape, not at the hatch. Valued as a good drawer, for the plan.
  "head's safe": [200],
};
const WING: Record<number, number> = { 0: 1, 1: 1, 2: 1, 7: 1, 3: 1, 4: 1.5, 5: 1.5, 6: 2 };
const GUARD = 20, HOLD = 2, TAKE = 60, FEED = 40, ARRIVE = 60, READ_MORE = 0.4, KNOCK = 120, FREE_T = 8, PAID_T = 32, UNDER_TORCH = 5;
const SWAP = 170, NEAR = 110, WATCH = 2, MOP_T = 30, CHARGE_COST = 27, CUT_TOWARD = 0.25;
/** The most turns in the back office a careful visitor plans to give the strongroom's seal; beyond it, the saw. */
const SEAL_TURNS = 3;

/** `unk[c]`: the visitor does not know where it stands on beat c (nothing posted or read, or a noise since): `dist[c]` is a guess. */
interface MInfo { name: string; kind: string; push: number; dist: Record<number, number>[]; known: boolean; unk: boolean[] }
/** The planner's visitor: `hf` hands free, `ts` places left on the tender, `pockets` pockets free. */
interface PP { spot: number; hf: number; ts: number; paper: boolean; stamps: number; cards: number; pockets: number; incov: string | null; risk: [number, number] | null }
interface St {
  open: Record<string, boolean>; left: Record<string, number>; stamped: Record<string, boolean>; sigs: Record<string, string[]>; clock: boolean;
  taken: string[]; read: string[]; prog: Record<string, number>; gone: string[]; score: number; cov: string[]; guard: BotAct | null; pp: PP; rel: Record<string, number>;
}
type PAct = ["idle" | Act[0], string | null];
interface BoxInfo { spot: number; left: number; evs: number[]; layers: Art[][]; mode: "open" | "seal" | "brute" | null; wants: string[]; wage: number; pair: boolean }
/**
 * A turn planned beside somebody else in the room. `mates`: the others who can sign a seal for two. `fixed`: the other's three
 * acts, taken as settled (they act first on each beat, as the person does in a turn), with `covers` the cover each beat puts
 * them in, and `bot` their tender's act. Whatever the other will do this turn is theirs: this visitor does not stamp a seal they
 * stamp, sign or counter-stamp past what a seal wants, punch a clock they punch, read a record they read, feed a machine they
 * feed, or set its tender on a lock theirs is on. `mateStamps`: stamps the others hold, so a seal they can finish is worth
 * signing. `hideOnly`: keep out of sight and work nothing. `seeTorch`: this visitor is watching the torch. `keepSeals`: break no
 * seal that wants two names. `safe`: never stand on a spot where a knocking machine may be on that beat without the visitor
 * knowing it (see `blindSpots`), unless the tender shields or holds then: the careful visitor's advice to a person.
 */
export interface PairCtx { mates: string[]; fixed?: { name: string; acts: Act[]; bot?: BotAct | null }; covers?: (string | null)[]; mateStamps?: number; hideOnly?: boolean; seeTorch?: boolean; keepSeals?: boolean; safe?: boolean; fixedFirst?: boolean }
type DoorJob = { bot: BotAct; help: boolean } | null;

let errand = 0;
/** Set for a greedy scripted visitor: it saws where a dictaphone is listening. Nobody careful does. */
let loud = false;
/** Set while planning a turn in the back office whose seal cannot be finished in the turns left tonight: the strongroom is sawn. */
let sawNow = false;
/** Set while planning a turn after which the card has no further turn here: no cut is made that opens the strongroom unless the prize is searched out on the same turn. */
let lastCut = false;
function ev(idx: number, name: string, layer: number): number {
  if (name === "strongroom") return 950 * E.VALUE;
  if (name === "shelves") return errand || 60;
  const e = EVT[name] ?? [40];
  return e[Math.min(layer, e.length - 1)]! * WING[idx]! * E.VALUE;
}
/**
 * What stamping a form into a memo is worth to the planner, as a valuation (the hatch's figures are a tenth of these). A blank
 * form sells at the hatch for 45 to 67; stamped, it goes to the out-tray and changes the works for three shifts or more, for
 * the town or the stamper's crew: put at 150, about a strongroom's wage packet (112 to 168), so that a form is carried in to
 * the head's desk rather than sold, and a stamp the strongroom's seal still wants is never spent on one (the seal opens the
 * prize and pays the packet as well). The Boiler House's mains order, which is also the stamper's say in the week's count, 200.
 */
export const MEMO_WORTH = 150, MAINS_WORTH = 200;
const memoWorth = (a: Art) => (a.memo === "mainsOrder" ? MAINS_WORTH : MEMO_WORTH);
/**
 * A folio of the Minutes, to the planner: the town's, and six of them open the Board floor. Valued as a drawer far better than
 * any in room 5 (250), so that a careful visitor who can afford a turn there looks for it and carries it out.
 */
export const FOLIO_WORTH = 250;
export const isFolio = (a: Art): boolean => a.name.startsWith("Minutes of the Board");
/** What a thing carried is worth to the careful visitor, for what goes up the tube first and what is put down last. */
/** A blank form carried in for the head's desk: kept before a thing of the same figure, for the memo it may become. */
const BLANK_FORM = 60;
const keepWorth = (a: Art): number => a.value + (isFolio(a) ? FOLIO_WORTH : 0) + (a.memo ? (a.stamped ? memoWorth(a) : BLANK_FORM) : 0);
const cap = (p: Person) => E.HANDS - E.held(p) + (p.tender.frame - p.tender.load.length);
/**
 * Would everything in `found` have a place, as the model puts things away (dearest first): a stamp or a card in a pocket or else a
 * hand, a one-hand thing in a hand or else on the tender, the prize in both hands. A door key goes on the ring. Takes the places.
 */
function stowsAll(pp: PP, found: Art[]): boolean {
  for (const a of [...found].sort((x, y) => y.value - x.value)) {
    if (a.name === "door key") continue;
    if (a.hands === 0) { if (pp.pockets > 0) pp.pockets -= 1; else if (pp.hf > 0) pp.hf -= 1; else return false; }
    else if (a.hands === 1) { if (pp.hf > 0) pp.hf -= 1; else if (pp.ts > 0) pp.ts -= 1; else return false; }
    else { if (pp.hf < E.HANDS) return false; pp.hf = 0; }
  }
  return true;
}

function machinesInfo(s: Visit, idx: number): MInfo[] {
  const room = s.rooms[idx]!, n = room.spots.length, lamp = E.lampIn(s, idx);
  return E.liveMachines(room).map((m) => {
    let known = true;
    const unk = [false, false, false];
    const dist = [0, 1, 2].map((c) => {
      const k = s.known[`${idx}:${m.name}:c${c}`];
      let d: Record<number, number> = {};
      if (k === undefined) {
        known = false; unk[c] = true;
        // A machine of a kind not in the table may be anywhere in the room.
        const pr = PRIOR[`${room.kind}:${m.name}`] ?? room.spots.map((_x, i) => i);
        for (const sp of pr) d[sp] = (d[sp] ?? 0) + 1 / pr.length;
      } else d[k] = 1;
      if (lamp >= E.LAMP_ROUGH && room.rough === m.name) {
        const d2: Record<number, number> = {};
        for (const [spS, pb] of Object.entries(d)) {
          const sp = Number(spS);
          d2[sp] = (d2[sp] ?? 0) + (pb * 2) / 3;
          const nb = [sp - 1, sp + 1].filter((x) => x >= 0 && x < n);
          for (const x of nb) d2[x] = (d2[x] ?? 0) + pb / 3 / nb.length;
        }
        d = d2;
      }
      return d;
    });
    return { name: m.name, kind: m.kind, push: m.push, dist, known, unk };
  });
}
/**
 * The spots of room idx where a knocking machine may stand on beat c (0 to 2) without the visitor knowing it: its round is not
 * posted, not read, and not shown by a lamp, or a noise has put it out of date. For the screen and the careful visitor's advice.
 */
export function blindSpots(s: Visit, idx: number, c: number): number[] {
  const out = new Set<number>();
  for (const m of machinesInfo(s, idx)) if (m.kind === "knock" && m.unk[c]) for (const sp of Object.keys(m.dist[c]!)) out.add(Number(sp));
  return [...out].sort((a, b) => a - b);
}
/** [stamps needed, can this person finish the seal with `spare` stamps] */
function sealNeed(s: Visit, idx: number, bx: Box, p: Person, spare: number, mates: string[] = []): [number, boolean] {
  if (bx.open) return [0, true];
  let need = bx.wants.includes("stamp") && !bx.stamped ? 1 : 0;
  if (bx.wants.includes("two")) {
    // Anyone else in the room who has not signed is a second signature to be had.
    const short = 2 - bx.sigs.length - (bx.sigs.includes(p.name) ? 0 : 1) - mates.filter((n) => !bx.sigs.includes(n)).length;
    // A seal for two visitors takes no counter-stamp: a second name on tonight's docket, or nothing.
    if (short > 1 || (short === 1 && (bx.sigs.includes("a counter-stamp") || bx.pair))) return [9, false];
    need += Math.max(0, short);
  }
  if (bx.wants.includes("clock") && E.clockOf(s.rooms[idx]!) === null) return [9, false];
  return [need, need <= spare];
}

/** A turn for one person: the best three acts by what they look worth, and a job for the tender. */
export function planTurn(s: Visit, p: Person, reserveStamps = 0, reserveSaw = 0, doorJob: DoorJob = null, more = false, pair: PairCtx | null = null): { plan: Plan; score: number; toward?: number } | null {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length, t = p.tender;
  const ms = machinesInfo(s, idx);
  const torch = E.wmIn(s, idx) ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  if (torch && !s.book && !pair?.seeTorch) return null;
  const mates = pair?.mates ?? [];
  const strict = !!pair?.safe, fx = pair?.fixed;
  /** The other does this act on this target at some beat (after beat `after`, when given). */
  const fxDoes = (v: string, tg: string | null, after = -1) => !!fx && fx.acts.some(([fv, ft], k) => k > after && fv === v && ft === tg);
  const fxBot = fx?.bot ?? null;
  /**
   * 1 when the other acts after this visitor on each beat (the person plans round the partner: in a turn the person's act comes
   * first on every beat), so that what the other does on a beat is not yet done when this visitor acts on it; 0 when before.
   */
  const lag = fx && pair?.fixedFirst === false ? 1 : 0;
  const kn = torch ? UNDER_TORCH : 1;
  const acts: PAct[] = [];
  let busy: BotAct | null = doorJob ? doorJob.bot : null;
  /** A cut that does not yet open what it is sawing (the strongroom's first of two): worth part of what is behind it. */
  let cutToward = 0;
  const opens: Record<number, string[]> = {};
  const keyHere = room.door !== null && room.door.elsewhere === null && !E.hasKey(s, idx);
  const keyKept = s.rooms.some((r, j) => r.door !== null && r.door.elsewhere === idx && s.seen.includes(j) && !E.hasKey(s, j));
  const boxes: Record<string, BoxInfo> = {};
  for (const b of E.boxesOf(room)) {
    const left = b.layers.length - b.searched;
    if (left <= 0) continue;
    const evs = Array.from({ length: left }, (_x, i) => ev(idx, b.name, b.searched + i));
    // The folio of the Minutes left in room 5 is the town's, and the briefing says which drawer it is in.
    b.layers.slice(b.searched).forEach((l, i) => { if (l.some(isFolio)) evs[i]! += FOLIO_WORTH; });
    if (keyHere && (b.name === "pigeonholes" || b.name === "filing cabinet")) evs[evs.length - 1]! += 60;
    if (keyKept && ["pigeonholes", "desks", "shelves"].includes(b.name)) evs[evs.length - 1]! += 60;    let mode: BoxInfo["mode"] = "open";
    if (!b.open) {
      const spare = E.stampsOf(p) - (b.name === "strongroom" ? 0 : reserveStamps);
      const ok = sealNeed(s, idx, b, p, spare + (pair?.mateStamps ?? 0), mates)[1] && !(sawNow && b.name === "strongroom");
      mode = ok ? "seal" : null;
      if (!ok && busy === null && !pair?.hideOnly && !(pair?.keepSeals && b.wants.includes("two")) && !(fxBot && fxBot[2] === b.name) && !(lastCut && b.name === "strongroom" && b.cuts + 1 >= (b.brute.cut ?? 99))) {
        // Under a dictaphone a careful visitor keeps the tread for the strongroom's cuts, and makes no cut it cannot make quietly.
        const quiet = t.silent - (b.name === "strongroom" || !s.listen || loud ? 0 : reserveSaw);
        if (b.brute.cut !== undefined && t.tool === "saw" && t.uses - (b.name === "strongroom" ? 0 : reserveSaw) >= Math.max(1, b.brute.cut - b.cuts) && (quiet > 0 || (!torch && !(s.listen && !loud)))) {
          busy = [0, "tool", b.name];
          if (b.cuts + 1 >= b.brute.cut) mode = "brute";
          else cutToward = CUT_TOWARD * evs[0]!;
        } else if (b.brute.force !== undefined && t.tool === "jack" && t.uses >= 1 && t.motors + 2 >= b.brute.force) { busy = [0, "tool", b.name]; mode = "brute"; }
        else if (b.brute.force !== undefined && t.motors >= b.brute.force && quiet > 0) { busy = [0, "force", b.name]; mode = "brute"; }
        if (mode === "brute") (opens[1] ??= []).push(b.name);
      }
      if (mode === "seal") {
        if (b.wants.includes("stamp") || b.wants.includes("two")) acts.push(["stamp", b.name]);
        if (b.wants.includes("two")) acts.push(["sign", b.name]);
      }
    }
    boxes[b.name] = { spot: b.spot, left, evs, layers: b.layers.slice(b.searched), mode, wants: b.wants, wage: mode === "seal" ? b.wage : 0, pair: !!b.pair };
    if (mode !== null) acts.push(["search", b.name]);
  }
  const ck = E.clockOf(room);
  const clockNeeded = !!ck && !ck.punched.length && Object.values(boxes).some((v) => v.mode === "seal" && v.wants.includes("clock"));
  if (clockNeeded) acts.push(["operate", "time clock"]);
  // A form carried into a room with the head's desk can be stamped there into a memo, with a stamp the seals do not want.
  const form = E.boxesOf(room).some((b) => b.name === "director's desk") ? E.carried(p).filter((a) => a.memo && !a.stamped).sort((a, b) => memoWorth(b) - memoWorth(a))[0] : undefined;
  if (form) acts.push(["memo", form.name]);
  /**
   * The first beat on which a loud act is planned in this room: this visitor's tender forcing or sawing with no tread left, the
   * other's likewise, or the other at the shoulder. After it every machine here is a beat behind its round, so a spot is
   * judged against the round of the beat before.
   */
  const loudBot = (b: BotAct | null, who: Person | null) => !!b && !!who && (b[1] === "force" || (b[1] === "tool" && who.tender.tool === "saw")) && who.tender.silent <= 0;
  const fxPerson = fx ? s.people.find((q) => q.name === fx.name) ?? null : null;
  const louds = [...(loudBot(busy, p) ? [busy![0]] : []), ...(loudBot(fxBot, fxPerson) ? [fxBot![0]] : []), ...(fx ? fx.acts.flatMap(([v], k) => (v === "shoulder" ? [k] : [])) : [])];
  const noiseAt = louds.length ? Math.min(...louds) : 3;
  const ix = (c: number) => (c > noiseAt ? c - 1 : c);
  const spotOfThing: Record<string, number> = {};
  for (const th of room.things) if (th.t !== "machine") spotOfThing[th.name] = th.spot;
  const workLeft = Object.values(boxes).reduce((a, v) => a + (v.mode ? v.left : 0), 0);
  for (const th of room.things) if (th.t === "read" && !th.read && (workLeft > 1 || (strict && workLeft > 0)) && ms.some((m) => m.name === th.of && !m.known)) acts.push(["read", th.name]);
  const readVal = 25 + (more ? READ_MORE : 0.08) * Object.values(boxes).reduce((a, v) => a + (v.mode ? v.evs.reduce((x, y) => x + y, 0) : 0), 0);
  const arrive = E.projectWatch(s, 1)[0] === idx && idx !== 0;
  // Where the watchman keeps no book his torch cannot be dodged: to be in cover when he walks in is worth nearly any drawer.
  const arriveW = s.noBook ? 400 : ARRIVE;
  const floor: Record<string, Art> = {};
  // What this visitor put down to make room is left where it is.
  for (const a of room.floor) if ((a.value >= 20 || a.name === "stamp" || a.name === "punch card") && a.putBy !== p.name) { floor[`#${a.id}`] = a; acts.push(["take", `#${a.id}`]); }
  for (const m of ms) {
    if (m.kind !== "shut" && m.kind !== "knock") continue;
    let camp = 0;
    for (let c = 0; c < 3; c++) if (Object.values(boxes).some((v) => v.mode && (m.dist[c]![v.spot] ?? 0) >= 0.99)) camp++;
    if (camp >= 2) acts.push(["feed", m.name]);
  }
  let guardOk: [boolean, number] | null = busy === null ? [t.took < t.plating, t.motors] : null;
  const holds = new Set<string>();
  let shieldBeat: number | null = null;
  const base: St = {
    open: Object.fromEntries(Object.entries(boxes).map(([b, v]) => [b, v.mode === "open"])), left: Object.fromEntries(Object.entries(boxes).map(([b, v]) => [b, v.left])),
    stamped: Object.fromEntries(E.boxesOf(room).map((b) => [b.name, !!b.stamped])), sigs: Object.fromEntries(E.boxesOf(room).map((b) => [b.name, [...b.sigs]])),
    clock: !!(ck && ck.punched.length), taken: [], read: [], prog: {}, gone: [], score: 0, cov: [], guard: null, rel: {},
    pp: { spot: p.spot, hf: E.HANDS - E.held(p), ts: t.frame - t.load.length, paper: p.hands.some((a) => a.paper), stamps: E.stampsOf(p), cards: E.cardsOf(p), pockets: E.POCKETS - p.pockets.length, incov: p.cover, risk: null },
  };
  const cp = (st: St): St => ({ ...st, open: { ...st.open }, left: { ...st.left }, stamped: { ...st.stamped }, sigs: Object.fromEntries(Object.entries(st.sigs).map(([a, b]) => [a, [...b]])),
    taken: [...st.taken], read: [...st.read], prog: { ...st.prog }, gone: [...st.gone], cov: [...st.cov], pp: { ...st.pp }, rel: { ...st.rel } });
  const knockCost = (pp: PP) => KNOCK + 25 * (E.HANDS - pp.hf);
  /** Stamps the seals in this room still want, and those kept for the strongroom: a memo takes only a stamp beyond them. */
  const stampsWanted = (st: St) => {
    let n = reserveStamps;
    for (const [b, v] of Object.entries(boxes)) {
      if (v.mode !== "seal" || st.open[b]) continue;
      if (v.wants.includes("stamp") && !st.stamped[b]) n += 1;
      const sg = st.sigs[b] ?? [];
      if (v.wants.includes("two") && !v.pair && !sg.includes("a counter-stamp")) n += Math.max(0, 2 - sg.length - (sg.includes(p.name) ? 0 : 1) - mates.filter((x) => !sg.includes(x)).length);
    }
    return n;
  };
  const danger = (st: St, c: number, sp: number, forMe: boolean): [MInfo, number][] => {
    const out: [MInfo, number][] = [];
    for (const m of ms) {
      if (st.gone.includes(m.name) || holds.has(`${m.name}|${c}`)) continue;
      if (m.kind !== "shut" && forMe && shieldBeat === c) continue;
      const pb = m.dist[ix(c)]![sp] ?? 0;
      if (pb > 0) out.push([m, pb]);
    }
    return out;
  };
  const checkOpen = (st: St, b: string) => {
    const v = boxes[b];
    if (!v || st.open[b] || v.mode !== "seal") return;
    if (v.wants.includes("clock") && !st.clock) return;
    if (v.wants.includes("stamp") && !st.stamped[b]) return;
    if (v.wants.includes("two") && st.sigs[b]!.length < 2) return;
    // A seal for two opened is its packet, and what is behind it, to whichever of the two searches it.
    st.open[b] = true; st.score += (v.wage + (v.pair ? v.evs[0]! : 0)) * (st.rel[b] ?? 1);
  };
  const apply = (st: St, act: PAct, c: number): Act | null => {
    const pp = st.pp, [verb, tg] = act;
    const again = pp.risk ?? [-1, 0];
    pp.risk = null;
    if (verb === "help") {
      // Helping is done where the visitor already stands: off any spot a knocking machine, or a shredder with paper in hand, is on then.
      if (torch && torch[c] === pp.spot) return null;
      for (const [m, pb] of danger(st, c, pp.spot, true)) {
        if (!(m.kind === "knock" || (m.kind === "take" && pp.paper))) continue;
        if (pb >= 0.99 || strict) return null;
        st.score -= pb * (m.kind === "knock" ? knockCost(pp) * kn : TAKE);
      }
      pp.incov = null;
      return act as Act;
    }
    if (verb === "idle") {
      if (pp.incov && !st.cov.includes(pp.incov)) { st.cov.push(pp.incov); return ["hide", pp.incov]; }
      const risk = (sp: number) => {
        let pk = 1, blind = false, near = 0;
        for (const [m, pb] of danger(st, c, sp, true)) {
          if (m.kind === "knock" || (m.kind === "take" && pp.paper)) { pk *= 1 - pb; near += pb; }
          if (strict && m.kind === "knock" && m.unk[ix(c)]) blind = true;
        }
        // Advice keeps off a spot a machine may be on unseen: it stands there only if every spot is such a one. Nor does it
        // stand where a knocking machine, or a shredder with paper in hand, may come that beat, while any spot is clear.
        return (1 - pk) * knockCost(pp) * kn + (torch && torch[c] === sp ? 1e5 : 0) + (blind ? 1e4 : 0) + 1e3 * near;
      };
      let best: [number, number] = [Infinity, 0];
      for (let sp = 0; sp < n; sp++) { const r = risk(sp) + (sp === pp.spot ? 0 : 0.01); if (r < best[0]) best = [r, sp]; }
      const fc = room.cover.filter((cv) => !st.cov.includes(cv.name) && !(torch && torch[c] === cv.spot));
      if (fc.length) { const cv = fc[0]!; st.cov.push(cv.name); pp.spot = cv.spot; pp.incov = cv.name; return ["hide", cv.name]; }
      st.score -= best[0]; pp.spot = best[1]; pp.incov = null;
      return ["stay", room.spots[best[1]]!];
    }
    pp.incov = null;
    let sp: number;
    if (verb === "take") sp = floor[tg!]!.spot ?? 1;
    else if (verb === "feed") {
      const m = ms.find((mm) => mm.name === tg)!;
      if (pp.cards <= 0 || st.gone.includes(tg!) || fxDoes("feed", tg)) return null;
      const d = Object.entries(m.dist[ix(c)]!).sort((a, b) => b[1] - a[1])[0]!;
      if (d[1] < 0.99) return null;
      sp = Number(d[0]);
      // The card stops the machine fed as the beat starts: it knocks nobody. Any other machine on that spot still acts.
      st.gone.push(tg!);
    } else if (verb === "memo") sp = spotOfThing["director's desk"]!;
    else sp = spotOfThing[tg!]!;
    if (torch && torch[c] === sp) return null;
    let ok = 1, safe = 1;
    for (const [m, pb] of danger(st, c, sp, true)) {
      const bad = m.kind === "knock" || (m.kind === "shut" && ["search", "stamp", "sign", "memo"].includes(verb)) || (m.kind === "take" && pp.paper);
      if (!bad) continue;
      // Advice to a person: a knocking machine that may be here unseen is treated as here, and wants the tender in front of it.
      if (pb >= 0.99 || (strict && m.kind !== "shut")) {
        if (!guardOk || st.guard !== null) return null;
        if (guardOk[1] > m.push) { st.guard = [c, "hold", m.name]; st.score -= HOLD; }
        else if (guardOk[0] && m.kind !== "shut") { st.guard = [c, "shield", p.name]; st.score -= GUARD; }
        else return null;
      } else if (m.kind === "knock") { st.score -= pb * knockCost(pp) * kn; ok *= 1 - pb; safe *= 1 - pb; }
      else if (m.kind === "shut") ok *= 1 - pb;
      else st.score -= pb * TAKE;
    }
    if (again[0] === sp && again[1] > 0) { st.score -= again[1] * safe * knockCost(pp) * kn; ok *= 1 - again[1]; safe *= 1 - again[1]; }
    pp.risk = [sp, 1 - safe];
    pp.spot = sp;
    if (verb === "search") {
      if (!st.open[tg!] || st.left[tg!]! <= 0) return null;
      const v = boxes[tg!]!, k = v.left - st.left[tg!]!, val = v.evs[k]!;
      // Nothing found is left on the floor for want of room: a drawer is searched only with a place for all it holds.
      if (!stowsAll(pp, v.layers[k] ?? [])) return null;
      st.left[tg!]! -= 1;
      pp.paper = true; st.score += val * ok * (st.rel[tg!] ?? 1);
    } else if (verb === "read") {
      if (st.read.includes(tg!) || fxDoes("read", tg)) return null;
      st.read.push(tg!); st.score += readVal * ok;
    } else if (verb === "operate") {
      if (st.clock || !clockNeeded || fxDoes("operate", tg)) return null;
      st.clock = true; st.prog.strongroom = (st.prog.strongroom ?? 0) + 1; st.rel.strongroom = (st.rel.strongroom ?? 1) * ok;
      for (const b of Object.keys(boxes)) checkOpen(st, b);
    } else if (verb === "stamp") {
      const v = boxes[tg!]!;
      if (pp.stamps <= 0 || st.open[tg!]) return null;
      if (v.wants.includes("stamp") && !st.stamped[tg!]) {
        if (fxDoes("stamp", tg, c - lag)) return null;               // the other stamps it later this turn
        st.stamped[tg!] = true;
      } else if (v.wants.includes("two") && !v.pair && st.sigs[tg!]!.length < 2 && !st.sigs[tg!]!.includes("a counter-stamp")) {
        if (!st.sigs[tg!]!.includes(p.name)) return null;       // a signature is free; keep the stamp
        // The other's signature or counter-stamp, still to come this turn, finishes it: keep the stamp.
        if ((fxDoes("sign", tg, c - lag) && !st.sigs[tg!]!.includes(fx!.name)) || fxDoes("stamp", tg, c - lag)) return null;
        st.sigs[tg!]!.push("a counter-stamp");
      } else return null;
      pp.stamps -= 1; st.prog[tg!] = (st.prog[tg!] ?? 0) + 1; st.rel[tg!] = (st.rel[tg!] ?? 1) * ok; checkOpen(st, tg!);
    } else if (verb === "sign") {
      if (st.open[tg!] || st.sigs[tg!]!.includes(p.name) || st.sigs[tg!]!.length >= 2) return null;
      // Room is kept on the seal for what the other will still put on it this turn: their signature, or a counter-stamp.
      const v = boxes[tg!]!, sg = st.sigs[tg!]!;
      const coming = (fxDoes("sign", tg, c - lag) && !sg.includes(fx!.name) ? 1 : 0) + (fxDoes("stamp", tg, c - lag) && !v.pair && (!v.wants.includes("stamp") || st.stamped[tg!]) ? 1 : 0);
      if (sg.length + coming >= 2) return null;
      st.sigs[tg!]!.push(p.name); st.prog[tg!] = (st.prog[tg!] ?? 0) + 1; st.rel[tg!] = (st.rel[tg!] ?? 1) * ok; checkOpen(st, tg!);
    } else if (verb === "take") {
      const a = floor[tg!]!;
      if (st.taken.includes(tg!)) return null;
      if (!stowsAll(pp, [a])) return null;
      st.score += (a.hands === 0 ? 40 : a.value) * ok;
      st.taken.push(tg!);
    } else if (verb === "feed") { pp.cards -= 1; st.score += FEED; }
    else if (verb === "memo") {
      if (st.taken.includes("memo") || pp.stamps - stampsWanted(st) <= 0) return null;
      pp.stamps -= 1; st.taken.push("memo"); st.score += memoWorth(form!) * ok;
    }
    return act as Act;
  };
  const finish = (st: St) => {
    let sc = st.score;
    for (const [b, v] of Object.entries(boxes)) if (!st.open[b] && v.mode === "seal") sc += 0.2 * v.evs[0]! * (st.prog[b] ?? 0) * (st.rel[b] ?? 1);
    if (arrive && st.pp.incov) sc += arriveW;
    return sc;
  };
  // The other's drawers and floor articles are theirs this turn: a drawer they will search is not searched twice.
  if (pair?.fixed) for (const [v, tg] of pair.fixed.acts) {
    if (v === "search" && tg && base.left[tg] !== undefined) base.left[tg] = Math.max(0, base.left[tg]! - 1);
    if (v === "take" && tg) base.taken.push(tg);
  }
  /** The other's act on beat c, as it lands before this visitor's: signatures, a stamp, the clock. */
  const theirs = (st: St, c: number) => {
    const f = pair?.fixed;
    if (!f) return;
    const [v, tg] = f.acts[c] ?? ["stay", null];
    if (v === "sign" && tg && st.sigs[tg] && !st.open[tg] && !st.sigs[tg]!.includes(f.name) && st.sigs[tg]!.length < 2) { st.sigs[tg]!.push(f.name); checkOpen(st, tg); }
    // Their search of a seal still shut is a beat lost: open it for them before it, where this visitor can.
    else if (v === "search" && tg && boxes[tg] && !st.open[tg]) st.score -= boxes[tg]!.evs[0]!;
    else if (v === "stamp" && tg && boxes[tg]?.wants.includes("stamp") && !st.stamped[tg]) { st.stamped[tg] = true; checkOpen(st, tg); }
    else if (v === "stamp" && tg && boxes[tg]?.wants.includes("two") && !boxes[tg]!.pair && !st.open[tg] && st.sigs[tg]!.length < 2 && !st.sigs[tg]!.includes("a counter-stamp")) { st.sigs[tg]!.push("a counter-stamp"); checkOpen(st, tg); }
    else if (v === "operate" && !st.clock) { st.clock = true; for (const b of Object.keys(boxes)) checkOpen(st, b); }
    else if (v === "feed" && tg && !st.gone.includes(tg)) st.gone.push(tg);
  };
  const solve = (): { st: St; out: Act[] } | null => {
    let best: { sc: number; seq: Act[]; st: St } | null = null;
    const opts: PAct[] = pair?.hideOnly ? [["idle", null]] : [...acts, ["idle", null]];
    const rec = (c: number, st: St, seq: Act[]) => {
      if (c === 3) { const sc = finish(st); if (!best || sc > best.sc + 1e-9) best = { sc, seq: [...seq], st }; return; }
      for (const b of opens[c] ?? []) st.open[b] = true;
      st.cov = [];
      const theirCover = pair?.covers?.[c];
      // Cover goes to whoever is in it, then to the first to want it: acting first, this visitor takes it before the other, but
      // leaves it to a partner on KEEP WATCH, who hides and calls the torch so that this visitor can stand off it.
      if (theirCover && (!lag || pair?.seeTorch)) st.cov.push(theirCover);
      if (!lag) theirs(st, c);
      const mineActs: PAct[] = doorJob && doorJob.help && doorJob.bot[0] === c ? [["help", t.name]] : opts;
      for (const a of mineActs) {
        const st2 = cp(st), w = apply(st2, a, c);
        if (w === null) continue;
        if (lag) theirs(st2, c);
        seq.push(w); rec(c + 1, st2, seq); seq.pop();
      }
    };
    rec(0, cp(base), []);
    const b = best as { sc: number; seq: Act[]; st: St } | null;
    return b ? { st: b.st, out: b.seq } : null;
  };
  let got = solve();
  if (!got) return null;
  if (busy === null && got.st.guard === null) {          // a tender with nothing to do covers the worst risk, then the plan is made again around that
    const risk = new Map<string, number>();
    for (const m of ms) {
      if (m.kind !== "knock" || !(t.motors > m.push || t.took < t.plating)) continue;
      for (let c = 0; c < 3; c++) {
        const [v, tg] = got.out[c]!;
        const sp = v === "stay" ? room.spots.indexOf(tg!) : v === "take" ? (floor[tg!]?.spot ?? 1) : ["search", "read", "operate", "stamp", "sign"].includes(v) ? spotOfThing[tg!] : undefined;
        if (sp !== undefined && sp >= 0) risk.set(`${m.name}|${c}`, (risk.get(`${m.name}|${c}`) ?? 0) + (m.dist[c]![sp] ?? 0));
      }
    }
    const worst = [...risk.entries()].sort((a, b) => b[1] - a[1])[0];
    if (worst && worst[1] >= 0.05) {
      const [mn, cS] = worst[0].split("|"), c = Number(cS), m = ms.find((mm) => mm.name === mn)!;
      if (t.motors > m.push) holds.add(worst[0]); else shieldBeat = c;
      guardOk = null;
      const again = solve();
      if (again) got = again;
      busy = t.motors > m.push ? [c, "hold", mn!] : [c, "shield", p.name];
    }
  }
  const bot = busy ?? got.st.guard;
  const score = finish(got.st) - (arrive && got.st.pp.incov ? arriveW : 0) + cutToward;
  return { plan: { me: got.out, bot }, score, ...(cutToward ? { toward: cutToward } : {}) };
}

/** What the careful visitor would do: the plan, whether it is worth a box, and whether to look at the watchman's book first. */
export interface Advice {
  plan: Plan; worth: boolean; readBook: boolean;
  /**
   * A free step the careful visitor takes before this turn (stow, tube, hand over, put down, the shelf): the plan is made for
   * hands and pockets as that step and any after it leave them, so it is not ready to play until they are done. `adviseNext`
   * gives the same step.
   */
  first?: NextStep;
}
const asIs = (p: Person): Act[] => [0, 1, 2].map((): Act => (p.cover ? ["hide", p.cover] : ["stay", null]));
const sameMe = (a: Plan, b: Plan) => JSON.stringify(a.me) === JSON.stringify(b.me) && JSON.stringify(a.bot) === JSON.stringify(b.bot);
const idleOnly = (pl: Plan) => pl.me.every(([v]) => v === "hide" || v === "stay");

/**
 * A turn planned round the partner in the room, if there is one: the partner's answer to the visitor standing as they are (or
 * `shown`, the partner's plan as the screen shows it) is taken as settled, the visitor's plan is made round it, the partner
 * answers that, and so on until the two settle (three rounds at most). Never stands the visitor where a knocking machine may be
 * unseen (`safe`). A partner who works (KEEP WITH ME, WORK THE ROOM) signs a seal for two, and may stamp what the visitor cannot.
 */
function planAround(s: Visit, p: Person, mate: Person | null, order: Order, seeTorch: boolean, rs: number, rw: number, dj: DoorJob, more: boolean, shown?: Plan | null): { plan: Plan; score: number; toward?: number } | null {
  const withMate = !!mate && mate !== p && mate.out === null && p.out === null && mate.room === p.room && mate.boxes > 0;
  const works = withMate && (order === "with" || order === "work");
  const base: PairCtx = { mates: works ? [mate!.name] : [], seeTorch, safe: true, mateStamps: works ? E.stampsOf(mate!) : 0 };
  const around = (theirs: Plan | null) => planTurn(s, p, rs, rw, dj, more, theirs && withMate
    ? { ...base, fixed: { name: mate!.name, acts: theirs.me, bot: theirs.bot }, covers: coversOf(s, mate!, theirs.me), fixedFirst: false } : base);
  const answer = (mine: Plan): Plan | null => { try { return partnerPlan(s, mate!, p, mine, order); } catch { return null; } };
  let theirs = withMate ? shown ?? answer({ me: asIs(p), bot: null }) : null;
  let got = around(theirs);
  if (!withMate || shown) return got;
  // Settled when the partner's answer to the visitor's plan is the plan the visitor's was made round: what the turn will play.
  for (let i = 0; got && i < 4; i++) {
    const next = answer(got.plan);
    if (!next || (theirs && sameMe(next, theirs))) return got;
    theirs = next;
    const again = around(theirs);
    if (!again) break;
    got = again;
  }
  // Never settled: count on nothing of the partner's this turn. It answers last, so it keeps off the visitor's drawers and cover.
  if (!got) return got;
  const last = answer(got.plan);
  if (last && theirs && sameMe(last, theirs)) return got;
  return planTurn(s, p, rs, rw, dj, more, { ...base, mates: [], mateStamps: 0 }) ?? got;
}

// ---- the careful visitor: one decision between turns, for the screen's advice and for the scripted visitor

/**
 * The single next press a careful visitor would make now, between turns.
 *   turn   plan and play a turn here (`advise` gives the beats)
 *   book   read the watchman's book on this landing          clock  punch the landing clock
 *   stow   stow hands on the tender                           tube   send thing `id` up the tube
 *   drop   put thing `id` down where you stand                give   hand thing `id` to the partner
 *   shelf  the landing shelf: take thing `id` off it if it is there, otherwise leave thing `id` on it
 *   walk   walk on to room `to`    back  walk back to room `to`    side  the side door to room `to` (the store)
 *   leave  leave by this lift
 * `key`: the walk is through a shut far door with a pass key (the walk's pass-key press). `why`: one short sentence for the player.
 */
export type NextStep = { act: "turn" | "book" | "clock" | "stow" | "tube" | "drop" | "give" | "shelf" | "order" | "walk" | "back" | "side" | "leave"; to?: number; id?: string; why: string; key?: boolean;
  /** For "order": the standing order to give the partner (one press, free). */
  order?: Order };
/** How a visitor plays: boxes kept for the walk out (`spare`) and for the watchman (`watch`); `greedy` saws where a dictaphone listens and waits for nobody; `store`: whether the store's stamp is worth an errand. */
interface Style { spare: number; watch: number; greedy: boolean; store: "auto" | "never" }
const CAREFUL: Style = { spare: 1, watch: WATCH, greedy: false, store: "auto" };
/** A step chosen, with what playing it takes: the turn's plan; for the tally, whether the watchman forced the turn and whether it only hid; a note for the tally. */
interface Choice extends NextStep { plan?: Plan; forced?: boolean; idle?: boolean; note?: string; forPrize?: boolean }
const FREE_ACTS = ["book", "clock", "stow", "tube", "drop", "give", "shelf", "order"];
const WALKS = ["walk", "back", "side"];

// What the visitor has done so far is read from its trail (E.Person.trail): where it is in its night.
const RANK = (r: number) => (r === 7 ? 2 : r);
/** The rooms walked into, in order, ending in the room the visitor stands in. */
function roomsWalked(p: Person): number[] {
  const r = (p.trail ?? [0]).filter((x) => x >= 0);
  if (r[r.length - 1] !== p.room) r.push(p.room);
  return r;
}
/** The turns played since the visitor walked into this room, as the trail marks them. */
function marksHere(p: Person): number[] {
  const t = p.trail ?? [];
  let i = t.length - 1;
  while (i >= 0 && t[i]! < 0) i--;
  return i >= 0 && t[i] === p.room ? t.slice(i + 1) : [];
}
const workedHere = (p: Person) => marksHere(p).filter((x) => x === E.TRAIL_WORK).length;
const hidHere = (p: Person) => marksHere(p).filter((x) => x === E.TRAIL_HID).length;
const entries = (p: Person, r: number) => roomsWalked(p).filter((x) => x === r).length;
/** The visitor stands in the room before room d, whose far door is shut with its key kept here and not yet found. */
function fetching(s: Visit, p: Person, d: number): boolean {
  const dr = s.rooms[d];
  return !!dr && dr.back === p.room && dr.door !== null && dr.door.elsewhere === p.room && !E.hasKey(s, d) && s.passkeys === 0;
}
/** Room d's far door has its key kept in room k, and the key is on the ring or the door still shut: a walk from d to k and back was for the key. */
const keyedFrom = (s: Visit, d: number, k: number) => s.rooms[d]!.door?.elsewhere === k || s.ring.some((a) => a.door === d && s.rooms[d]!.back === k);
/** Where in `roomsWalked` the visitor turned for home: its first walk back that was not there and back (a key fetched). -1: not yet. */
function turnedAt(s: Visit, p: Person): number {
  const r = roomsWalked(p), fetched = new Set<number>();
  for (let i = 0; i + 1 < r.length; i++) {
    if (RANK(r[i + 1]!) >= RANK(r[i]!)) continue;
    // Back for a key, once a door: there and back, or there now.
    if (!fetched.has(r[i]!) && ((r[i + 2] === r[i] && keyedFrom(s, r[i]!, r[i + 1]!)) || (i + 2 === r.length && fetching(s, p, r[i]!)))) { fetched.add(r[i]!); continue; }
    return i + 1;
  }
  return -1;
}
/** The rooms the visitor has left since it turned for home, and the one it turned in: it does not go back to them for what is left. */
function doneRooms(p: Person, at: number): Set<number> {
  return new Set(at < 0 ? [] : roomsWalked(p).slice(at - 1, -1).filter((x) => x !== p.room));
}
const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** "The far door is shut (force 3), and its key is kept in room 7": for room j's door. */
function doorLine(s: Visit, j: number): string {
  const d = s.rooms[j]!.door!;
  return `The far door is shut (force ${d.force}), and ` + (E.hasKey(s, j) ? "its key is on the ring" : d.elsewhere !== null ? `its key is kept in room ${d.elsewhere}` : "its key is in this room");
}
/** What a turn's acts are on, for the player: "Worth a box here: the filing cabinet and the desk diary." */
function turnWhy(s: Visit, p: Person, plan: Plan): string {
  const room = s.rooms[p.room]!, xs: string[] = [];
  for (const [v, tg] of plan.me) {
    const x = ["search", "stamp", "sign", "read"].includes(v) ? `the ${tg}` : v === "operate" ? "the time clock" : v === "take" ? `the ${E.findNamed(room.floor, tg)?.name ?? "thing"} on the floor`
      : v === "memo" ? "a stamp on the form at the head's desk" : v === "feed" ? `a card for the ${tg}` : null;
    if (x && !xs.includes(x)) xs.push(x);
  }
  if (plan.bot && plan.bot[2] === "door") xs.push("the far door");
  const folio = plan.me.some(([v, tg]) => v === "search" && E.boxesOf(room).some((b) => b.name === tg && b.layers.slice(b.searched).some((l) => l.some(isFolio))));
  const memo = plan.me.some(([v]) => v === "memo");
  return (folio ? "A folio of the Minutes is left in this room: it is the town's. " : "") + (xs.length ? `Worth a box here: ${listOf(xs)}.` : "A turn here is worth a box.")
    + (memo ? " Stamped, the form is a memo: it changes the works for three shifts, worth far more than the hatch pays for it blank." : "");
}
/** Keep out of sight for a turn: into cover at the beat that risks least, or stand where the machines are least. */
function hidePlan(s: Visit, p: Person, called: boolean, tread: number): Plan {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
  const torch = s.book || called ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  const ms = machinesInfo(s, idx);
  const cv = room.cover.find((c) => c.name === p.cover) ?? room.cover[0] ?? null;
  const doorStuck = room.door !== null && !E.hasKey(s, idx) && s.passkeys === 0;
  const torchCost = (c: number, sp: number) => (torch ? (torch[c] === sp ? 1000 : 0) : 1000 / n);
  // Standing out of cover: off a knocking machine's spot, and off a shredder's with paper in hand.
  const paper = p.hands.some((a) => a.paper);
  const cost = (c: number, sp: number) => torchCost(c, sp) + 400 * ms.reduce((a, m) => a + (m.kind === "knock" || (m.kind === "take" && paper) ? (m.dist[c]![sp] ?? 0) : 0), 0);
  let me: Act[];
  if (cv && p.cover === cv.name) me = [["hide", cv.name], ["hide", cv.name], ["hide", cv.name]];
  else {
    let best: [number, Act[]] | null = null;
    for (let e = 0; e < 4; e++) {                        // the beat on which to get in (3: never)
      if (cv === null && e < 3) continue;
      const seq: Act[] = [];
      let tot = 0;
      for (let c = 0; c < Math.min(e, 3); c++) {
        let bs = 0, bc = Infinity;
        for (let sp = 0; sp < n; sp++) { const k = cost(c, sp) + (sp === p.spot ? 0 : 0.01); if (k < bc) { bc = k; bs = sp; } }
        tot += cost(c, bs); seq.push(["stay", room.spots[bs]!]);
      }
      if (e < 3) { tot += torchCost(e, cv!.spot); for (let c = e; c < 3; c++) seq.push(["hide", cv!.name]); }
      if (best === null || tot < best[0] - 1e-9) best = [tot, seq];
    }
    me = best![1];
  }
  const bot: BotAct | null = doorStuck && s.passkeys === 0 && tread > 0 && cv !== null && me[2]![0] === "hide" ? [2, "lift", null] : null;
  return { me, bot };
}

/** The careful visitor's reckoning for one person at one moment: its budget, its reserves for the strongroom, its doors and stops. */
function mind(s: Visit, p: Person, m: Person | null, order: Order, st: Style) {
  const sr = E.strongroomOf(s);
  const mates = m && m.out === null ? [m.name] : [];
  const called = !!m && torchCalled(order, m, p);
  // The saw is the way into the strongroom only where a saw will open it (not the Registry's seal press). Under a dictaphone the careful visitor saws only while its tread covers the cuts left, and keeps the tread for them.
  const soloSaw = () => p.tender.tool === "saw" && sr.brute.cut !== undefined && !(s.listen && !st.greedy && p.tender.silent < Math.max(0, (sr.brute.cut ?? 0) - sr.cuts));
  // Tread not wanted for the strongroom: under a dictaphone, a careful visitor with the saw keeps one quiet act for each cut left.
  const treadFree = () => p.tender.silent - (s.listen && !st.greedy && soloSaw() && !sr.open ? Math.max(0, (sr.brute.cut ?? 0) - sr.cuts) : 0);
  const storeStamps = () => E.boxesOf(s.rooms[7]!).filter((b) => b.name === "shelves" && b.searched === 0).reduce((n, b) => n + b.layers[0]!.filter((a) => a.name === "stamp").length, 0);
  const stampWay = (extra = 0) => sealNeed(s, 6, sr, p, E.stampsOf(p) + extra, mates)[1];
  /**
   * The strongroom is opened by its seal wherever the seal can be finished tonight, so that its wage packet pays: the stamps it
   * wants are kept for it from the lift on, with the store's stamp counted while the store can still be reached. The saw is the
   * way in only when the seal cannot be finished; its cuts are kept besides, in case it is wanted after all.
   */
  /**
   * Turns in the back office the strongroom's seal still wants, the search for the prize included, reckoned from the rounds
   * as the visitor knows them (on the briefing sheet where the floor posts them): a beat at the strongroom only when the
   * commissionaire is not standing in front of it (unless a punch card carried will send him off) and no knocking machine may
   * come there; the clock punched on another beat. 99: not tonight.
   */
  const sealTurns = (): number => {
    if (sr.open) return 0;
    const ck = E.clockOf(s.rooms[6]!), two = !!m && m.out === null && m.boxes > 0;
    const at = 1 + (sr.wants.includes("stamp") && !sr.stamped ? 1 : 0) + (sr.wants.includes("two") ? Math.max(0, 2 - sr.sigs.length - (two ? 1 : 0)) : 0);
    const clock = sr.wants.includes("clock") && !(ck && ck.punched.length) ? 1 : 0;
    const ms = machinesInfo(s, 6), card = E.cardsOf(p) > 0;
    const free = (spot: number) => [0, 1, 2].filter((c) => ms.every((mm) => (mm.kind === "shut" ? card || (mm.dist[c]![spot] ?? 0) < 0.5 : mm.kind === "knock" ? !(mm.dist[c]![spot] ?? 0) : true))).length;
    const f3 = free(sr.spot), f1 = ck ? free(ck.spot) : 3;
    if (!f3 || (clock && !f1)) return 99;
    return Math.max(Math.ceil(at / f3), Math.ceil((at + clock) / 3));
  };
  const sealable = () => !sr.open && sealTurns() <= SEAL_TURNS && stampWay(st.store !== "never" && !s.seen.includes(7) && p.room !== 7 && RANK(p.room) <= 2 ? storeStamps() : 0);
  const reserves = (gaveUp: boolean): [number, number] => {
    if (sr.open || p.room === 6 || gaveUp) return [0, 0];
    const cuts = Math.max(0, (sr.brute.cut ?? 0) - sr.cuts);
    const need = sealNeed(s, 6, sr, p, 99, mates)[0];
    const keep = need < 9 && sealable() ? Math.min(need, E.stampsOf(p)) : 0;
    return [keep, soloSaw() ? cuts : 0];
  };
  const to6 = (j: number) => E.path(j, 6).length - 1;
  const out6 = () => E.walksOut(s, 6);
  const clockDue = (j: number) => ((j < 3 || j === 7) && !p.clocked.includes(3) ? E.clockAddsOf(s) : 0);
  const r6 = () => {
    if (sr.open) return 2;
    const saws = p.tender.tool === "saw" && p.tender.uses >= (sr.brute.cut ?? 9) - sr.cuts;
    return saws || stampWay(st.store !== "never" && !s.seen.includes(7) ? storeStamps() : 0) ? 3 : 1;
  };
  // The store keeps a stamp (Registry's rack two, as its sheet says): worth the errand when that completes the strongroom's seal.
  const wantStore = () => !(st.store === "never" || s.seen.includes(7)) && !stampWay(0) && stampWay(storeStamps()) && sealTurns() <= SEAL_TURNS;
  /** Boxes wanted from room j on: the rooms ahead and their turns, the back office, the walk out, a spare and the watchman's. */
  const ahead = (j: number, first: boolean, gaveUp: boolean) => {
    if (gaveUp || j === 6) return E.walksOut(s, j) + st.spare;
    const route = [1, 2, 4, 5].filter((r) => r > (j === 7 ? 2 : j)), k6 = r6();
    const turns = !first ? route.length + k6 : [1, 2, 7].includes(j) ? k6 : Math.max(1, k6 - 1);
    return to6(j) + turns + out6() + st.spare - clockDue(j) + ([1, 2].includes(j) && wantStore() ? 3 : 0) + st.watch;
  };
  const onward = (j: number) => p.boxes >= to6(j) + 1 + out6() + st.spare - clockDue(j);
  const doorJob = (j: number, dedicated: boolean): DoorJob => {
    const room = s.rooms[j]!, d = room.door, t = p.tender;
    if (d === null || E.hasKey(s, j) || s.passkeys > 0) return null;
    if (d.elsewhere === null && !dedicated) {
      const kb = E.boxesOf(room).find((b) => b.name === "pigeonholes" || b.name === "filing cabinet");
      if (kb && kb.searched < kb.layers.length) return null;          // the key is still to be found here
    }
    const f = d.force;
    if (t.tool === "jack" && t.uses > 0 && t.motors + 2 + 1 >= f) return { bot: [2, "tool", "door"], help: f - t.motors - 2 > 0 };
    if (t.motors + 1 >= f && (dedicated || treadFree() > 0 || !s.listen || st.greedy)) return { bot: [2, "force", "door"], help: f - t.motors > 0 };
    if (t.tool === "saw" && t.uses > (soloSaw() && !sr.open ? 2 : 0) && (treadFree() > 0 || !s.listen || st.greedy)) return { bot: [2, "tool", "door"], help: false };
    if (t.tool === "saw" && t.uses > 0 && dedicated) return { bot: [2, "tool", "door"], help: false };
    return null;
  };
  const keyHere = (j: number) => {
    const room = s.rooms[j]!, d = room.door;
    if (d === null || d.elsewhere !== null || E.hasKey(s, j) || s.passkeys > 0) return false;
    return E.boxesOf(room).some((b) => (b.name === "pigeonholes" || b.name === "filing cabinet") && b.searched < b.layers.length);
  };
  const horn = (plan: Plan) => {
    const j = p.room, t = p.tender;
    if (E.projectWatch(s, 1)[0] !== j || j === 0 || s.divert !== null || E.hunted(s) !== null) return;
    if (t.tool === "horn" && t.uses > 0 && plan.bot === null) plan.bot = [0, "tool", s.watch > j ? "6" : "0"];
  };
  /** In the back office: can the strongroom's seal still be finished, and the prize searched out, in the turns this card has left here? */
  const sealInTime = () => sr.open || p.room !== 6 || sealTurns() <= p.boxes - E.walksOut(s, 6) - st.spare;
  const think = (rs: number, rw: number, dj: DoorJob, more: boolean) => {
    const was = sawNow;
    sawNow = !sealInTime();
    try { return planAround(s, p, m, order, called, rs, rw, dj, more); } finally { sawNow = was; }
  };
  /** The next turn in room j by the rules of a room's play, or null where the careful visitor stops: at most `most` turns worked since coming in. */
  const playable = (j: number, most: number, needed: boolean, gaveUp: boolean) => {
    if (p.boxes <= 0 || workedHere(p) >= most) return null;
    const first = (p.turnsIn[String(j)] ?? 0) === 0;
    if ((gaveUp || j === 6) && p.boxes - 1 < ahead(j, false, gaveUp)) return null;
    const least = p.boxes - 1 - ahead(j, true, gaveUp), sp = p.boxes - 1 - ahead(j, first, gaveUp);
    if (least < 0) return null;
    const [rs, rw] = reserves(gaveUp);
    const dj = [1, 2, 4, 5].includes(j) && !gaveUp ? doorJob(j, false) : null;
    const must = needed || dj !== null || keyHere(j);
    const more = !gaveUp && j !== 6 && p.boxes - 2 >= ahead(j, false, gaveUp);
    let got = think(rs, rw, dj, more || j === 6);
    if (!got) return null;
    // The cut that opens the strongroom, on the last turn the card has here, only with the prize searched out on that turn:
    // opened and left, its packet pays nobody and the prize stays in.
    const opensIt = got.plan.bot?.[1] === "tool" && got.plan.bot[2] === "strongroom" && sr.cuts + 1 >= (sr.brute.cut ?? 99);
    if (opensIt && p.boxes - 2 < ahead(j, false, gaveUp) && !got.plan.me.some(([v, tg]) => v === "search" && tg === "strongroom")) {
      const was = lastCut;
      lastCut = true;
      try { got = think(rs, rw, dj, more || j === 6); } finally { lastCut = was; }
      if (!got) return null;
    }
    // A first cut is worth something only with the boxes for the turn that makes the second.
    if (got.toward && p.boxes - 2 < ahead(j, false, gaveUp)) got.score -= got.toward;
    if (dj === null && got.score < (first ? FREE_T : PAID_T)) return null;
    if (!must && !gaveUp && [1, 2].includes(j) && first && got.score < NEAR * E.VALUE) return null;
    if (sp < 0 && !must && got.score < SWAP * E.VALUE) return null;
    horn(got.plan);
    return got;
  };
  const stopValue = (r: number) => {
    const room = s.rooms[r]!, got: number[] = [];
    for (const b of E.boxesOf(room)) if (b.open) for (let i = 0; i < b.layers.length - b.searched; i++) got.push(ev(r, b.name, b.searched + i) + (b.layers[b.searched + i]!.some(isFolio) ? FOLIO_WORTH : 0));
    for (const a of room.floor) if (a.value >= 20) got.push(a.value);
    const blind = E.liveMachines(room).some((mm) => [0, 1, 2].some((c) => s.known[`${r}:${mm.name}:c${c}`] === undefined));
    const charge = ((p.turnsIn[String(r)] ?? 0) === 0 ? 0 : E.CH_AGAIN) + (p.entered.includes(r) ? 0 : E.CH_ROOM);
    return got.sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0) * (blind ? 0.6 : 1) - CHARGE_COST * charge;
  };
  /** The room most worth going back to on the way home, or null. A room other than this one counts only if the visitor would play a turn there on arriving, as far as can be told from here. */
  const bestStop = (done: Set<number>): number | null => {
    const ranked: [number, number][] = [];
    for (const r of [1, 2, 4, 5, 6, 7]) {
      const pth = E.path(p.room, r);
      let shut = false;
      for (let i = 0; i + 1 < pth.length; i++) { const a = pth[i]!, b = pth[i + 1]!; if (s.rooms[a]!.door !== null && s.rooms[a]!.exits.includes(b) && b !== 7 && !E.hasKey(s, a)) shut = true; }
      if (done.has(r) || shut) continue;
      if (p.boxes < pth.length - 1 + 1 + E.walksOut(s, r) + st.spare) continue;
      const val = stopValue(r) - 10 * (pth.length - 1);
      if (val >= MOP_T) ranked.push([val, r]);
    }
    ranked.sort((x, y) => y[0] - x[0] || x[1] - y[1]);
    return ranked.find(([, r]) => r === p.room || turnThere(r))?.[1] ?? null;
  };
  /**
   * Would the visitor, going to room r now, play a turn there on arriving: looked at by playing its own next steps on a copy of the
   * visit (the walk, the watchman's ticks, the partner's moves, anything free on the way) until it is in r and does something
   * other than a free step. Looking ahead from inside that, any room counts.
   */
  const turnThere = (r: number): boolean => {
    if (lookingAhead) return true;
    lookingAhead = true;
    try {
      const c = JSON.parse(JSON.stringify(s)) as Visit, q = E.P(c, p.name), qm = m ? E.P(c, m.name) : null;
      let o = order;
      for (let i = 0; i < 16; i++) {
        const step = decideIn(c, q, qm, o, st, true);
        if (!step) return false;
        if (q.room === r && !FREE_ACTS.includes(step.act)) return step.act === "turn";
        const res = playStep(c, q, qm, o, step);
        if (!res.ok || q.out !== null) return false;
        o = res.order;
      }
      return false;
    } finally { lookingAhead = false; }
  };
  const hide = () => hidePlan(s, p, called, treadFree());
  /** One room of the way to room `to`. The relief watchman: the careful visitor does not walk into the room he is about to be in, but waits a turn in cover for him to pass. */
  const stepTo = (to: number, why: string): Choice | null => {
    const j = p.room, room = s.rooms[j]!, nxt = E.path(j, to)[1]!;
    if (s.noBook && !st.greedy && nxt !== 0 && E.hunted(s) === null && s.divert === null && p.boxes > E.walksOut(s, j) + 1) {
      const w1 = E.projectWatch(s, 1)[0];
      if (w1 === nxt && !(s.watch === nxt && w1 === j) && hidHere(p) < 6) return { act: "turn", plan: hide(), idle: true, why: `He is due in room ${nxt} in 1 tick: let him pass first.` };
    }
    const on = room.exits.includes(nxt), shut = on && nxt !== 7 && room.door !== null;
    if (shut && !E.hasKey(s, j) && s.passkeys <= 0) return p.boxes > 0 ? { act: "turn", plan: hide(), idle: true, why: `${doorLine(s, j)}: keep in cover.` } : null;
    const c: Choice = { act: !on ? "back" : nxt === 7 ? "side" : "walk", to: nxt, why };
    if (shut && E.hasKey(s, j)) c.why = "The key is on the ring, and the far door opens to it.";
    else if (shut) { c.key = true; c.why = "A pass key opens the far door, and it stays open."; }
    return c;
  };
  return { sr, called, treadFree, wantStore, ahead, onward, to6, out6, clockDue, r6, doorJob, reserves, think, playable, bestStop, hide, stepTo };
}
type Mind = ReturnType<typeof mind>;

/** Free on a landing, and done before anything else there: the book, a stamp off the shelf, the clock, the tube. */
function landingChore(s: Visit, p: Person, back: boolean, formsIn = false): Choice | null {
  const room = s.rooms[p.room]!;
  if (room.kind !== "landing") return null;
  if (!s.book && !s.noBook) return { act: "book", why: "The watchman's book hangs here: read, it shows where his torch falls in a room with you." };
  for (const a of room.shelf ?? []) if (a.name === "stamp" && E.stampsOf(p) < 2 && E.roomFor(p, a) !== null) return { act: "shelf", id: `#${a.id}`, why: "A stamp is on the shelf, and the seals ahead want stamps." };
  if (p.room !== 0 && !p.clocked.includes(p.room) && p.boxes > 0) return { act: "clock", why: `The landing clock adds ${E.clockAddsOf(s)} boxes to your card, once.` };
  // A blank form is carried on to the head's desk in the back office, to be stamped there, not sent up blank: a mains form
  // always, any other when the card reaches the back office and a stamp is carried that the strongroom's seal does not want.
  const keep = (a: Art) => !!a.memo && !a.stamped && !p.entered.includes(6) && !back && (a.memo === "mainsOrder" || formsIn);
  const best = E.carried(p).filter((a) => a.tube && a.hands === 1 && !keep(a)).sort((x, y) => keepWorth(y) - keepWorth(x))[0];
  if (best && (p.tubed[String(p.room)] ?? 0) < E.tubeOf(s)) return { act: "tube", id: `#${best.id}`, why: best.memo && best.stamped ? `The stamped ${best.name} is a memo once it is out: up the tube, it reaches your out-tray whatever happens after.`
    : isFolio(best) ? "The folio of the Minutes is the town's once it is out: up the tube, it is out whatever happens after."
    : best.memo && !p.entered.includes(6) && !back ? `The ${best.name} fits the tube. No stamp is spare for it at the head's desk tonight, so it goes up blank, sold and yours whatever happens after.`
    : `The ${best.name} fits the tube, and what goes up is yours whatever happens after.` };
  return null;
}
/**
 * Hands, before a turn: stow what the tender has room for; for the prize (both hands) hand a thing to the partner, or put down the
 * least valuable thing carried, and make room on the tender for the strongroom's papers; with no room at all for the next drawer,
 * hand a thing to the partner or put down a thing worth under 3 cr. One step at a time, or null.
 */
function nextTidy(s: Visit, p: Person, m: Person | null, order: Order): Choice | null {
  const room = s.rooms[p.room]!, t = p.tender, sr = E.strongroomOf(s);
  if (room.kind === "landing" || p.boxes <= 0) return null;
  const big = room.floor.some((a) => a.hands === 2), prize = p.hands.some((a) => a.hands === 2);
  const srAhead = p.room === 6 && sr.searched < sr.layers.length && sr.layers[sr.searched]!.some((a) => a.hands === 2);
  const stowable = p.hands.some((a) => (a.hands === 0 && p.pockets.length < E.POCKETS) || (a.hands === 1 && t.load.length < t.frame));
  const partner = m && m.out === null && m.room === p.room && (order === "with" || order === "work") ? m : null;
  const canGive = (a: Art) => !!partner && E.handable(s, p, partner).some((x) => x.ok && x.art === a);
  // Stamps are kept to the last: the seals want them.
  const cheapest = (xs: Art[]) => [...xs].sort((a, b) => Number(a.name === "stamp") - Number(b.name === "stamp") || keepWorth(a) - keepWorth(b))[0] ?? null;
  if ((big || srAhead) && !prize) {
    // For the prize: both hands empty and, for the strongroom, a place on the tender for each of its papers. The dearest things
    // that leave that room stay (on the tender); the rest go, the cheapest first, each moved once: handed to the partner while
    // the partner has a hand for it, else put down. Then one stow.
    const want = srAhead && !big ? sr.layers[sr.searched]!.filter((a) => a.hands === 1).length : 0;
    const keepN = Math.max(0, t.frame - want);
    const ones = [...t.load, ...p.hands.filter((a) => a.hands === 1)].sort((a, b) => keepWorth(b) - keepWorth(a));
    const stuck0 = p.pockets.length >= E.POCKETS ? p.hands.filter((a) => a.hands === 0) : [];
    const go = [...ones.slice(keepN), ...stuck0];
    const g = go.filter(canGive).sort((a, b) => b.value - a.value)[0];
    if (g) return { act: "give", id: `#${g.id}`, forPrize: true, why: `The prize takes both hands, and ${partner!.name} has a hand free for the ${g.name}.` };
    const low = cheapest(go);
    if (low) return { act: "drop", id: `#${low.id}`, forPrize: true, why: want && !p.hands.includes(low) ? `The strongroom's papers want a place on the tender, and the ${low.name} on the tender is the least you carry.`
      : p.hands.includes(low) ? `The prize takes both hands, and the ${low.name} in your hand is the least you carry.`
      : `The prize takes both hands, and what is in them goes on the tender: the ${low.name} on the tender is the least you carry, and makes the room.` };
    return stowable ? { act: "stow", why: "The prize takes both hands: put the rest on the tender." } : null;
  }
  if (stowable) return { act: "stow", why: E.held(p) >= E.HANDS ? "Your hands are full, and the next drawer would spill." : "What is in hand is knocked loose; on the tender it is safe." };
  const giveOne = (xs: Art[]) => xs.filter(canGive).sort((a, b) => keepWorth(a) - keepWorth(b))[0] ?? null;
  if (cap(p) === 0) {
    const g = giveOne(p.hands.filter((a) => a.hands === 1));
    if (g) return { act: "give", id: `#${g.id}`, why: `${partner!.name} has a hand free and you have none: hand over the ${g.name}.` };
    const junk = cheapest([...p.hands, ...t.load].filter((a) => a.hands === 1));
    if (junk && junk.value < 40 * E.VALUE) return { act: "drop", id: `#${junk.id}`, why: `There is no room for the next drawer, and the ${junk.name} is worth ${E.cr(junk.value)}.` };
  }
  // The drawer with the folio of the Minutes in it wants a place for each thing in it: make room, the least carried first.
  const fb = E.boxesOf(room).find((b) => b.open && b.searched < b.layers.length && b.layers[b.searched]!.some(isFolio));
  if (fb && cap(p) < fb.layers[fb.searched]!.filter((a) => a.hands === 1).length) {
    const g = giveOne(p.hands.filter((a) => a.hands === 1));
    if (g) return { act: "give", id: `#${g.id}`, why: `A folio of the Minutes is in the ${fb.name}: hand ${partner!.name} the ${g.name} to make room for it.` };
    const low = cheapest([...p.hands, ...t.load].filter((a) => a.hands === 1 && keepWorth(a) < FOLIO_WORTH));
    if (low) return { act: "drop", id: `#${low.id}`, why: `A folio of the Minutes is in the ${fb.name}, and the town's: put down the ${low.name}, the least you carry, to make room for it.` };
  }
  return null;
}
/** Play a free step on the visit (the screen's press for it). */
function applyFree(s: Visit, p: Person, m: Person | null, c: NextStep): E.Done | null {
  switch (c.act) {
    case "book": return E.board(s, p);
    case "clock": return E.punchClock(s, p);
    case "stow": return E.stow(s, p);
    case "tube": return E.tube(s, p, [c.id!]);
    case "drop": return E.drop(s, p, c.id!);
    case "shelf": return E.findNamed(s.rooms[p.room]!.shelf ?? [], c.id!) ? E.offShelf(s, p, c.id!) : E.drop(s, p, c.id!);
    case "give": return m ? E.handOver(s, p, m, c.id!) : null;
    default: return null;
  }
}
/**
 * The first of the hand steps, if the careful visitor would play a worked turn once they are all done: tried on a copy of the
 * visit. Something is put down or handed over only for a turn that searches a drawer or takes something else up.
 */
function tidyFirst(s: Visit, p: Person, m: Person | null, order: Order, st: Style): Choice | null {
  if (!nextTidy(s, p, m, order)) return null;
  const c = JSON.parse(JSON.stringify(s)) as Visit, cp = E.P(c, p.name), cm = m ? E.P(c, m.name) : null;
  const steps: Choice[] = [];
  for (let i = 0; i < 8; i++) {
    const step = nextTidy(c, cp, cm, order);
    if (!step) break;
    const before = JSON.stringify(c);
    const d = applyFree(c, cp, cm, step);
    if (!d?.ok || JSON.stringify(c) === before) break;
    steps.push(step);
  }
  if (!steps.length) return null;
  const after = decideIn(c, cp, cm, order, st, false);
  if (!after || after.act !== "turn" || after.idle || !after.plan) return null;
  const put = new Set(steps.filter((x) => x.act === "drop" || x.act === "give").map((x) => x.id));
  if (put.size && !after.plan.me.some(([v, tg]) => v === "search" || (v === "take" && !put.has(tg ?? "")))) return null;
  // Put down for the prize only on the turn that takes it up: the strongroom searched, or the prize taken off the floor.
  const prizeNow = after.plan.me.some(([v, tg]) => (v === "search" && tg === "strongroom") || (v === "take" && (E.findNamed(c.rooms[cp.room]!.floor, tg)?.hands ?? 0) === 2));
  if (steps.some((x) => x.forPrize) && !prizeNow) return null;
  return steps[0]!;
}
/** The watchman is in the room: a turn here before anything else. Worked round his torch where the book shows it, else in cover. */
function wmTurn(s: Visit, p: Person, k: Mind, back: boolean): Choice | null {
  const j = p.room, room = s.rooms[j]!;
  if (p.boxes <= 0) return null;
  const stuck = room.door !== null && !E.hasKey(s, j) && s.passkeys === 0 && p.tender.silent > 0;
  if ((s.book || k.called) && !stuck && room.kind !== "landing") {
    const first = (p.turnsIn[String(j)] ?? 0) === 0;
    const got = k.think(...k.reserves(back), null, false);
    if (got && got.score >= (first ? FREE_T : PAID_T) && !idleOnly(got.plan)) return { act: "turn", plan: got.plan, forced: true, why: `The watchman is in the room, and ${k.called ? "your partner calls his torch" : "his book shows his torch"}: work round it.` };
  }
  const plan = k.hide();
  const why = s.noBook ? "The relief watchman is in the room and keeps no book: keep in cover until he moves on."
    : !s.book && !k.called ? "The watchman is in the room and his book is unread: keep in cover until he moves on."
    : plan.bot?.[1] === "lift" ? "The watchman is in the room: keep in cover while the tender lifts a key off his ring."
    : "The watchman is in the room, and nothing here is worth a box under his torch: keep in cover.";
  return { act: "turn", plan, forced: true, idle: true, why };
}
/**
 * In by the rooms: 1 and 2 (and the store, for its stamp), the clock and the tube on the second landing, 4 and 5, the back
 * office. Each room is played on first coming in, its far door opened (its key fetched from the room before, if it is kept
 * there), and the visitor walks on while the card covers the back office and the walk out. Null when it turns for home, with
 * `why.note` for the tally and `why.reason` for the player where a door stopped it.
 */
function forward(s: Visit, p: Person, k: Mind, st: Style, why: { note?: string; reason?: string; past?: number }): Choice | null {
  const j = p.room, room = s.rooms[j]!;
  if (p.boxes <= 0) return null;
  if (j === 7) {                                   // the store, for its stamp: one turn, then back to room 2
    if (marksHere(p).length === 0 && entries(p, 7) === 1) {
      errand = 400 * E.VALUE;
      let got: { plan: Plan; score: number } | null;
      try { got = k.think(...k.reserves(false), null, false); } finally { errand = 0; }
      if (got) return { act: "turn", plan: got.plan, why: "The store keeps a stamp, and the strongroom's seal wants one." };
    }
    return k.stepTo(2, "Back to room 2, and on.");
  }
  const walked = roomsWalked(p);
  if (j < 6 && walked[walked.length - 2] === j + 1 && fetching(s, p, j + 1)) {   // back for a key: a turn, then to its door again
    // Only while the card still covers the way on and out: walked back here for want of boxes, this is the way home.
    if (!k.onward(j)) { why.reason = "The card will not cover the rooms ahead as well as the walk out: start back."; why.past = j + 1; return null; }
    if (workedHere(p) < 1) { const got = k.playable(j, 1, true, false); if (got) return { act: "turn", plan: got.plan, why: `The key to the far door of room ${j + 1} is kept here.` }; }
    return k.stepTo(j + 1, `Back to the far door of room ${j + 1}.`);
  }
  if ([1, 2, 4, 5, 6].includes(j) && entries(p, j) === 1 && !(j === 2 && p.entered.includes(7))) {
    const got = k.playable(j, j === 6 ? 6 : 2, false, false);
    if (got) return { act: "turn", plan: got.plan, why: room.door && !E.hasKey(s, j) && room.door.elsewhere === null && !got.plan.bot?.[2]?.startsWith("door") ? `${turnWhy(s, p, got.plan)} ${doorLine(s, j)}.` : turnWhy(s, p, got.plan) };
    // The prize is still in, and a machine here runs rough, so that no beat at the strongroom is safe: wait a turn in cover for
    // it to settle (a machine runs rough for a turn at a time), while the card has a turn left after the wait.
    if (j === 6 && E.prizeIn(s) && room.rough && E.lampIn(s, 6) >= E.LAMP_ROUGH && hidHere(p) < 2 && p.boxes - 2 >= k.ahead(6, false, false))
      return { act: "turn", plan: k.hide(), idle: true, why: `The ${room.rough} is running rough and may come to any spot beside its round: wait a turn in cover for it to settle, then the strongroom.` };
  }
  if (j === 6) return null;
  if (j === 2 && k.wantStore() && entries(p, 2) === 1 && p.boxes >= 3 + k.to6(2) + k.r6() + k.out6() + st.spare - k.clockDue(2))
    return k.stepTo(7, "The store keeps a stamp, and the strongroom's seal wants one.");
  const dr = room.door;
  if ([1, 2, 4, 5].includes(j) && dr !== null && !E.hasKey(s, j) && s.passkeys === 0) {
    let dj = k.doorJob(j, true);
    if (dj === null && dr.elsewhere !== null && dr.elsewhere === room.back && p.boxes - 3 >= k.ahead(j, true, false) && entries(p, j) === 1)
      return k.stepTo(room.back, `${doorLine(s, j)}: go back for it.`);
    if (dj === null) { why.note = `stuck at the door of room ${j}`; why.reason = `${doorLine(s, j)}, and nothing you have will open it: start back.`; return null; }
    if (p.boxes - 1 < k.to6(j) + 1 + k.out6() + st.spare - k.clockDue(j)) { why.note = `no box left for the door of room ${j}`; why.reason = `${doorLine(s, j)}, and the card will not pay for opening it as well as the walk out.`; return null; }
    let got = k.think(...k.reserves(false), dj, false);
    // Nowhere safe to stand and help on that beat: help on another beat, or the saw alone if it has a cut to spare.
    for (const c of [1, 0]) if (!got && dj.help) { const alt: DoorJob = { bot: [c, dj.bot[1], "door"], help: true }; got = k.think(...k.reserves(false), alt, false); if (got) dj = alt; }
    if (!got && dj.help && p.tender.tool === "saw" && p.tender.uses > 0) { const alt: DoorJob = { bot: [2, "tool", "door"], help: false }; got = k.think(...k.reserves(false), alt, false); if (got) dj = alt; }
    if (!got) return null;
    const tool = dj.bot[1] === "tool" ? (p.tender.tool === "saw" ? `the ${p.tender.name}'s saw cuts the lock` : `the ${p.tender.name}'s jack lifts it`) : `the ${p.tender.name} forces it${dj.help ? " with your help" : ""}`;
    return { act: "turn", plan: got.plan, why: `${doorLine(s, j)}: ${tool} this turn.` };
  }
  if (!k.onward(j)) { why.reason = "The card will not cover the rooms ahead as well as the walk out: start back."; return null; }
  return k.stepTo(j + 1, room.kind === "landing" ? `On to room ${j + 1}: the card covers the rooms ahead and the walk out.` : `Nothing more here is worth a box: on to room ${j + 1}.`);
}
/** Home: by any room still worth going back to, to the nearest lift with an open way, and out. */
function homeward(s: Visit, p: Person, k: Mind, st: Style, done: Set<number>, reason?: string): Choice | null {
  const j = p.room;
  if (p.boxes > 0) {
    let best = k.bestStop(done);
    if (best === j) {
      const got = k.playable(j, 2, false, true);
      if (got) return { act: "turn", plan: got.plan, why: turnWhy(s, p, got.plan) };
      done.add(j); best = k.bestStop(done);
    }
    if (best !== null) return k.stepTo(best, reason ?? `Room ${best} still holds more than going back to it costs.`);
  }
  if (E.liftsOf(s).includes(j)) {
    const cash = s.auditCash ? p.hands.find((a) => a.name === "petty cash") : undefined;
    if (cash) {                                     // Accounts: cash in a hand is the Audit clerk's; it goes out on the tender
      const t = p.tender, low = t.load.filter((a) => a.name !== "petty cash").sort((x, y) => x.value - y.value)[0], shelf = s.rooms[j]!.shelf;
      if (t.load.length < t.frame) return { act: "stow", why: "The Audit clerk keeps cash carried in a hand: put it on the tender." };
      if (low && low.value < cash.value && shelf && shelf.length < E.SHELF) return { act: "shelf", id: `#${low.id}`, why: `The Audit clerk keeps cash carried in a hand: leave the ${low.name} here to make room on the tender.` };
    }
    return { act: "leave", why: p.over ? "Your card is full: leave now, ahead of the watchman." : "This lift is the way out, and you keep all you carry." };
  }
  const lift = E.liftWalks(s, j).find((w) => w.open);
  if (!lift) return p.boxes > 0 ? { act: "turn", plan: k.hide(), idle: true, why: "No way to a lift is open: keep in cover." } : null;
  return k.stepTo(lift.lift, reason ?? (p.boxes <= E.walksOut(s, j) + st.spare ? "The card covers the walk out and no more." : `Nothing more on the way is worth a box: make for the lift in room ${lift.lift}.`));
}
/** The one decision: what the visitor does next, between turns. `tidy`: hand steps may come first. */
function decideIn(s: Visit, p: Person, m: Person | null, order: Order, st: Style, tidy: boolean): Choice | null {
  if (p.out !== null) return null;
  const k = mind(s, p, m, order, st), at = turnedAt(s, p), back = at >= 0;
  const formsIn = !back && !p.entered.includes(6) && s.rooms[p.room]!.kind === "landing" && p.room !== 0 && k.onward(p.room) && E.stampsOf(p) > 0;
  const chore = landingChore(s, p, back, formsIn);
  if (chore) return chore;
  // Where the watchman keeps no book, a careful pair sets the partner to KEEP WATCH while he is in the room or due in it, so that
  // one hides and calls his torch and the other works round it; and back to KEEP WITH ME when he has gone. One press, free.
  if (m && m.out === null && m.room === p.room && !s.book && (order === "with" || order === "watch")) {
    const now: Order = E.wmIn(s, p.room) || (E.projectWatch(s, 1)[0] === p.room && p.room !== 0) ? "watch" : "with";
    if (now !== order) return { act: "order", order: now, why: now === "watch"
      ? `The watchman ${E.wmIn(s, p.room) ? "is in the room" : "is due in this room"} and keeps no book: ${m.name} hides and calls his torch for you.`
      : `The watchman has gone: ${m.name} works the room beside you again.` };
  }
  if (tidy) { const t = tidyFirst(s, p, m, order, st); if (t) return t; }
  if (E.wmIn(s, p.room)) return wmTurn(s, p, k, back);
  const why: { note?: string; reason?: string; past?: number } = {};
  if (!back) { const f = forward(s, p, k, st, why); if (f) return f; }
  const done = doneRooms(p, at);
  // Turned for home short of a door: the rooms beyond it are not gone back to.
  if (why.past !== undefined) for (const r of [why.past, 4, 5, 6].filter((x) => x >= why.past!)) done.add(r);
  const h = homeward(s, p, k, st, done, why.reason);
  if (h && why.note) h.note = why.note;
  return h;
}
/** decideIn with the planner's switches set for this visitor and put back after. */
function decide(s: Visit, p: Person, m: Person | null, order: Order, st: Style): Choice | null {
  const was = [loud, errand, sawNow, lastCut] as const;
  loud = st.greedy;
  try { return decideIn(s, p, m, order, st, true); } finally { [loud, errand, sawNow, lastCut] = was; }
}
/**
 * What a careful visitor would press next, between turns: one step, with a sentence saying why (see NextStep). The same decision
 * the scripted visitor plays whole nights by, so a person who presses only what this says, and plays the turn `advise` gives
 * whenever it says "turn", plays the night `scriptedVisit` would have played. Null only when the night is over for the visitor.
 */
export function adviseNext(s: Visit, p: Person, mate?: Person | null, order?: Order): NextStep | null {
  const c = decide(s, p, mate ?? null, order ?? "with", CAREFUL);
  return c ? stepOf(c) : null;
}
/**
 * The careful visitor's next turn or walk, after the free steps it would take first (played on a copy of the visit). `first`:
 * the first of those free steps, when there are any: the turn is planned for the hands and pockets as they will be after them.
 */
function turnAhead(s: Visit, p: Person, mate: Person | null, order: Order): (Choice & { first?: NextStep }) | null {
  let c = decide(s, p, mate, order, CAREFUL), ord = order;
  let v = s, q = p, qm = mate, first: NextStep | undefined;
  for (let i = 0; i < 12 && c && FREE_ACTS.includes(c.act); i++) {
    if (v === s) { v = JSON.parse(JSON.stringify(s)) as Visit; q = E.P(v, p.name); qm = mate ? E.P(v, mate.name) : null; first = stepOf(c); }
    if (c.act === "order") ord = c.order!;
    else if (!applyFree(v, q, qm, c)?.ok) return null;
    c = decide(v, q, qm, ord, CAREFUL);
  }
  return c && first ? { ...c, first } : c;
}
/** A choice as the player is told it. */
function stepOf(c: Choice): NextStep {
  const out: NextStep = { act: c.act, why: c.why };
  if (c.to !== undefined) out.to = c.to;
  if (c.id !== undefined) out.id = c.id;
  if (c.key) out.key = true;
  if (c.order) out.order = c.order;
  return out;
}
/**
 * What the careful visitor would do with this turn, for the planner's suggestions. When the careful visitor's next step is a turn
 * here (after any free steps `adviseNext` gives first), it is that turn, and `worth` is false only for a turn spent in cover. When
 * it would walk on or leave instead, it is the best turn here all the same, with `worth` false.
 *
 * It never puts the visitor on a spot where a knocking machine may stand that beat unseen (`blindSpots`) unless the tender
 * shields or holds then, and never searches a drawer or takes a thing it has no place for. With the watchman in the room and
 * his torch unknown (the relief watchman, or the book unread) it is a turn in cover. Null only when no turn can be played (out,
 * or a full card).
 *
 * With the partner in the room (`mate`, on `order`, KEEP WITH ME if not given, or KEEP WATCH when `seeTorch`) it is planned
 * round the partner's shown plan (`shown`, or the partner's answer to the person standing as they are): it leaves them their
 * drawers, articles, cover, stamps, signatures, clock punch, records and machines, and counts on their signature where they
 * give one. The partner's own plan (`partnerPlan`) is then made round this one and never doubles it.
 *
 * `readBook`: the visitor is on a landing and nobody has looked at the watchman's book; looking is free (`E.board`).
 */
export function advise(s: Visit, p: Person, mate: Person | null = null, seeTorch = false, order?: Order, shown?: Plan | null): Advice | null {
  const room = s.rooms[p.room]!;
  if (p.out !== null || p.boxes <= 0) return null;
  const readBook = room.kind === "landing" && !s.book && !s.noBook;
  const ord: Order = order ?? (seeTorch ? "watch" : "with");
  const next = shown === undefined ? turnAhead(s, p, mate, ord) : null;
  if (next && next.act === "turn" && next.plan) return { plan: next.plan, worth: !next.idle, readBook, ...(next.first ? { first: next.first } : {}) };
  // Where a machine's round is not known (nothing posted on the first floor, or a noise put it out of step), reading its record is worth more.
  const blind = E.liveMachines(room).some((m) => [0, 1, 2].some((c) => s.known[`${p.room}:${m.name}:c${c}`] === undefined));
  const was = loud;
  loud = false;
  let got: { plan: Plan; score: number } | null;
  try { got = planAround(s, p, mate, ord, seeTorch, 0, 0, null, blind, shown); } finally { loud = was; }
  if (!got) return { plan: E.wmIn(s, p.room) ? hidePlan(s, p, seeTorch, 0) : { me: asIs(p), bot: null }, worth: false, readBook };
  const first = (p.turnsIn[String(p.room)] ?? 0) === 0;
  const walkOn = !!next && next.act !== "turn";
  return { plan: got.plan, worth: !walkOn && !idleOnly(got.plan) && got.score >= (first ? FREE_T : PAID_T), readBook };
}

/** What a step did when played: refused or not, its lines, and the partner's order and lines after it. */
interface Played { ok: boolean; text: string[]; order: Order; mate: string[] }
/** Play one step of the careful visitor's on the visit, as the screen's press for it does, and the partner's moves after a turn or a walk. */
function playStep(s: Visit, p: Person, m: Person | null, order: Order, c: Choice): Played {
  const upkeep = (walked = false): [Order, string[]] => {
    if (!m || m.out !== null) return [order, []];
    if (p.out !== null) return [order, sendHome(s, p, m)];
    const r = mateUpkeep(s, p, m, order, walked);
    return [r.order, r.lines];
  };
  const done = (text: string[], walked?: boolean): Played => { const [o, l] = walked === undefined ? [order, []] : upkeep(walked); return { ok: true, text, order: o, mate: l }; };
  if (c.act === "turn") {
    const plans: Record<string, Plan> = { [p.name]: c.plan! };
    if (m && m.out === null && m.room === p.room && m.boxes > 0) {
      const mp = partnerPlan(s, m, p, c.plan!, order);
      if (mp && !E.checkPlans(s, { [m.name]: mp }).length) plans[m.name] = mp;
    }
    const boxes = p.boxes, out = E.resolve(s, plans);
    if (p.boxes === boxes && p.out === null) return { ok: false, text: out, order, mate: [] };
    return done([`TURN in room ${p.room}, ${p.boxes} boxes: ${JSON.stringify(plans)}`, ...out], false);
  }
  if (WALKS.includes(c.act)) {
    const to = c.act === "back" ? "back" : c.to!;
    const who = m && follows(order, m, p, s, to) ? [p.name, m.name] : [p.name];
    const d = E.go(s, who, to, !!c.key);
    return d.ok ? done([`WALK, ${p.boxes} boxes:`, ...d.text], who.length > 1) : { ok: false, text: d.text, order, mate: [] };
  }
  if (c.act === "leave") { const d = E.leave(s, p); return d.ok ? done(d.text, false) : { ok: false, text: d.text, order, mate: [] }; }
  // The person's own press, said as the screen says it.
  if (c.act === "order") return m ? { ok: true, text: [`You told ${m.name}: ${c.order === "watch" ? "KEEP WATCH" : c.order === "with" ? "KEEP WITH ME" : c.order!.toUpperCase()}.`], order: c.order!, mate: [] } : { ok: false, text: [], order, mate: [] };
  const d = applyFree(s, p, m, c);
  return d?.ok ? done(d.text) : { ok: false, text: d?.text ?? [], order, mate: [] };
}
/** Set while the careful visitor looks ahead on a copy of the visit: it does not look ahead again from inside that. */
let lookingAhead = false;

/** `orders`: each change the partner made to its own order (never the person's presses), with the lines it printed then. */
export interface Tally { turns: number; knocks: number; forced: number; idleHides: number; notes: string[]; orders: { from: Order; to: Order; lines: string[] }[] }

/**
 * One scripted visit by the person named, from the lift landing to a lift: the careful visitor's decision (`decide`, the same one
 * `adviseNext` gives a person) pressed step after step. Plays the model directly; charges nothing outside it. With `partner`, a
 * neighbour signed in beside the visitor, under a standing order, planning each turn as the best answer to the visitor's.
 */
export function scriptedVisit(s: Visit, name: string, opts: { spare?: number; store?: "auto" | "never"; greedy?: boolean; log?: string[]; partner?: string; order?: Order } = {}): Tally {
  // A greedy visitor keeps no box in hand for the walk out and none for the watchman: every box is a turn.
  const p = E.P(s, name);
  const st: Style = { spare: opts.spare ?? (opts.greedy ? 0 : 1), watch: opts.greedy ? 0 : WATCH, greedy: !!opts.greedy, store: opts.store ?? "auto" };
  const m = opts.partner ? E.P(s, opts.partner) : null;
  let order: Order = opts.order ?? "with";
  const tally: Tally = { turns: 0, knocks: 0, forced: 0, idleHides: 0, notes: [], orders: [] };
  const upkeep = (walkedWith = false) => {
    if (!m || m.out !== null) return;
    if (p.out !== null) { const home = sendHome(s, p, m); opts.log?.push(...home); return; }
    const r = mateUpkeep(s, p, m, order, walkedWith);
    if (r.order !== order) tally.orders.push({ from: order, to: r.order, lines: r.lines });
    order = r.order; opts.log?.push(...r.lines);
  };
  for (let guard = 0; p.out === null; guard++) {
    if (guard > 600) throw new Error("the scripted visitor is going round in circles");
    const c = decide(s, p, m, order, st);
    if (!c) break;
    if (c.note && !tally.notes.includes(c.note)) tally.notes.push(c.note);
    const knocks = s.stats.knocks, r = playStep(s, p, m, order, c);
    if (!r.ok) throw new Error(`the careful visitor's step was refused (${c.act} ${c.to ?? c.id ?? ""} in room ${p.room}): ${r.text.join(" ")}`);
    opts.log?.push(...r.text, ...r.mate);
    if (r.order !== order && c.act !== "order") tally.orders.push({ from: order, to: r.order, lines: r.mate });
    order = r.order;
    if (c.act === "turn") {
      tally.turns += 1; tally.knocks += s.stats.knocks - knocks;
      if (c.forced) tally.forced += 1;
      if (c.idle) tally.idleHides += 1;
    }
  }
  if (m && m.out === null) { const home = sendHome(s, p, m); opts.log?.push(...home); }
  return tally;
}

// ---- a neighbour signed in beside the person

/**
 * The partner's standing order, set by the person with one press and no cost. It changes only by a press of the person's, or
 * by rule with a line in the night book saying why: the one rule is that a partner whose card is down to its walk out and one
 * box more starts for home (`mateUpkeep`).
 *   with   KEEP WITH ME: works the room the person is in, and walks where the person walks.
 *   work   WORK THE ROOM: works the room beside the person as KEEP WITH ME does. When the person walks on it stays behind while a
 *          turn alone there is worth a box (in a room it has worked), then comes after them, and stays behind again in the next
 *          room it works. With nothing worth a box where it stands it walks with the person, as KEEP WITH ME.
 *   watch  KEEP WATCH: does no searching; hides every beat and calls the torch; walks where the person walks.
 *   wait   WAIT HERE: stays where it is. The night gives it only on a landing (night.ts `orderRefused`).
 *   home   GO HOME: walks to the nearest lift and leaves with what it carries.
 */
export type Order = "with" | "work" | "watch" | "wait" | "home";
export const ORDERS: Order[] = ["with", "work", "watch", "wait", "home"];
/**
 * Does a walk by the person into room `to` take the partner along, on the same tick? Under KEEP WITH ME and KEEP WATCH, always;
 * under WORK THE ROOM, when it has no turn alone worth a box where it stands (`workAlone`; needs `s`); under GO HOME, when that
 * room is the partner's next on its way to the lift.
 */
export function follows(order: Order, mate: Person, you: Person, s?: Visit, to?: number | "back"): boolean {
  if (mate.out !== null || you.out !== null || mate.room !== you.room) return false;
  if (order === "with" || order === "watch") return true;
  if (order === "work") return !!s && workAlone(s, mate) === null;
  if (order !== "home" || !s || to === undefined) return false;
  const j = to === "back" ? s.rooms[you.room]!.back : to, w = E.liftWalks(s, mate.room).find((x) => x.open);
  return j !== null && !!w && w.walks > 0 && E.path(mate.room, w.lift)[1] === j;
}
/**
 * WORK THE ROOM: the turn the partner would play alone where it stands, or null. It works only a room it has already played a
 * turn of work in (so it does not stop in rooms it passes through to catch up), only with the watchman elsewhere, only with
 * boxes for the turn, the walk out and one more, and only if the turn is worth a box.
 */
export function workAlone(s: Visit, mate: Person): Plan | null { return workWhy(s, mate).plan; }
function workWhy(s: Visit, mate: Person): { plan: Plan | null; why: "out" | "passing" | "watchman" | "card" | "done" | "full" | "little" | "" } {
  const j = mate.room, room = s.rooms[j]!;
  if (mate.out !== null || mate.boxes <= 0) return { plan: null, why: "out" };
  // A room it has played a turn in, this time or before, is a room it works; one it is only passing through to catch up is not.
  if (((mate.turnsIn[String(j)] ?? 0) === 0 && marksHere(mate).length === 0) || room.kind === "landing") return { plan: null, why: "passing" };
  if (E.wmIn(s, j) || E.heldUp(s, j)) return { plan: null, why: "watchman" };
  if (mate.boxes - 1 <= E.walksOut(s, j) + 1) return { plan: null, why: "card" };
  let got: { plan: Plan; score: number } | null = null;
  try { got = planTurn(s, mate, 0, 0, null, true, { mates: [], keepSeals: true, safe: true }); } catch { got = null; }
  if (!got || got.score < PAID_T || got.plan.me.every(([v]) => v === "hide" || v === "stay")) {
    // Finished only when nothing open is left to search and nothing worth taking lies on the floor; else say what stops it.
    const left = E.boxesOf(room).some((b) => b.open && b.searched < b.layers.length) || room.floor.some((a) => a.value >= 20 && a.putBy !== mate.name);
    return { plan: null, why: !left ? "done" : cap(mate) === 0 ? "full" : "little" };
  }
  return { plan: got.plan, why: "" };
}
/** Is the partner watching the torch for the person this turn? */
export function torchCalled(order: Order, mate: Person | null, you: Person): boolean {
  return !!mate && order === "watch" && mate.out === null && mate.room === you.room;
}
/** The cover each beat of a plan puts this person in, as the turn would settle it with nobody else wanting cover first. */
export function coversOf(s: Visit, p: Person, acts: Act[]): (string | null)[] {
  const room = s.rooms[p.room]!;
  let cover = p.cover;
  return acts.map(([v, tg]) => {
    if (v === "hide") {
      const cv = cover && (tg === null || tg === cover) ? room.cover.find((x) => x.name === cover) : (room.cover.find((x) => x.name === tg) ?? room.cover[0]);
      cover = cv ? cv.name : null;
    } else cover = null;
    return cover;
  });
}
/** Keep out of sight with no knowledge of the torch: a cover nobody else is using this turn, or stand still. */
function hideAround(s: Visit, mate: Person, covers: (string | null)[]): Plan {
  const room = s.rooms[mate.room]!, taken = new Set(covers.filter((x): x is string => !!x));
  const cv = mate.cover && !taken.has(mate.cover) ? mate.cover : room.cover.find((x) => !taken.has(x.name))?.name ?? null;
  if (cv) return { me: [0, 1, 2].map((): Act => ["hide", cv]), bot: null };
  // No cover free: stand each beat where no knocking machine, nor a shredder with paper in hand, may come, as near as there is one.
  const ms = machinesInfo(s, mate.room), paper = mate.hands.some((a) => a.paper);
  const risk = (c: number, sp: number) => ms.reduce((a, m) => a + (m.kind === "knock" || (m.kind === "take" && paper) ? (m.dist[c]![sp] ?? 0) : 0), 0) + (sp === mate.spot ? 0 : 0.001);
  return { me: [0, 1, 2].map((c): Act => { let best = mate.spot; for (let sp = 0; sp < room.spots.length; sp++) if (risk(c, sp) < risk(c, best)) best = sp; return ["stay", room.spots[best]!]; }), bot: null };
}
/** The partner's tender at the far door (or a strongbox) on the beat the person helps it. */
function jointBot(s: Visit, mate: Person, c: number): BotAct | null {
  const room = s.rooms[mate.room]!, t = mate.tender;
  if (room.door && !E.hasKey(s, mate.room)) return t.tool === "jack" && t.uses > 0 ? [c, "tool", "door"] : [c, "force", "door"];
  const b = E.boxesOf(room).find((x) => !x.open && x.brute.force !== undefined && !x.wants.includes("two"));
  return b ? [c, "force", b.name] : null;
}
/**
 * The partner's turn, as the best answer to the person's (the paper model's `respond`, for one other): the person's three acts
 * are taken as settled, so the partner never searches a drawer the person will search, never takes what the person takes off
 * the floor, never gets into the cover the person is in on that beat, and signs a seal for two the person is signing. Nor does
 * it stamp a seal the person stamps, sign or counter-stamp a seal past what it wants, punch a clock the person punches, read a
 * record the person reads, feed a machine the person feeds, or set its tender on a lock the person's tender is on. A beat
 * the person spends shouldering the far door or helping the partner's tender is a beat the partner spends on the same thing.
 * Null when the partner is not in this turn (not in the room, out, or on a full card).
 */
export function partnerPlan(s: Visit, mate: Person, you: Person, yourPlan: Plan, order: Order): Plan | null {
  if (mate.out !== null || you.out !== null || mate.room !== you.room || mate.boxes <= 0) return null;
  const me: Act[] = [0, 1, 2].map((c): Act => yourPlan.me[c] ?? ["stay", null]);
  const covers = coversOf(s, you, me);
  const pc: PairCtx = { mates: [you.name], fixed: { name: you.name, acts: me, bot: yourPlan.bot }, covers, mateStamps: E.stampsOf(you), seeTorch: order === "watch",
    hideOnly: order !== "with" && order !== "work", keepSeals: true, safe: true };
  let plan: Plan;
  // Planned as the screen plans it after the press, whatever the visitor's own planning has set for itself (the saw, the last cut, an errand).
  const was = [loud, errand, sawNow, lastCut] as const;
  loud = false; errand = 0; sawNow = false; lastCut = false;
  try { plan = planTurn(s, mate, 0, 0, null, true, pc)?.plan ?? hideAround(s, mate, covers); } catch { plan = hideAround(s, mate, covers); } finally { [loud, errand, sawNow, lastCut] = was; }
  plan = { me: plan.me.map((a) => [a[0], a[1]] as Act), bot: plan.bot ? ([...plan.bot] as BotAct) : null };
  me.forEach(([v, tg], c) => {
    if (v === "shoulder") plan.me[c] = ["shoulder", "door"];
    if (v === "help" && tg === mate.name) { plan.me[c] = ["help", mate.name]; plan.bot = jointBot(s, mate, c) ?? plan.bot; }
  });
  return plan;
}
/**
 * The partner on a landing, all of it free: looks at the watchman's book if nobody has, punches the clock, sends up the tube what
 * will go (whatever it carries, found or handed to it), and, working beside a person who has a stamp or a punch card when it has
 * none, takes one of that kind off the shelf. It takes nothing else off a shelf: what is left there may be the person's.
 */
function landingChores(s: Visit, mate: Person, out: string[], you: Person | null = null, order: Order | null = null): void {
  const room = s.rooms[mate.room]!;
  if (mate.out !== null || room.kind !== "landing") return;
  if (!s.book && !s.noBook && E.board(s, mate).ok) out.push(`${mate.name} looked at the watchman's book on the landing: from now on his torch is shown before a turn in a room with him.`);
  if (mate.room !== 0 && !mate.clocked.includes(mate.room) && mate.boxes > 0) { const d = E.punchClock(s, mate); if (d.ok) out.push(...d.text); }
  const left = E.tubeOf(s) - (mate.tubed[String(mate.room)] ?? 0);
  const best = E.carried(mate).filter((a) => a.tube && a.hands === 1).sort((x, y) => y.value - x.value).slice(0, Math.max(0, left));
  if (best.length) { E.tube(s, mate, best.map((a) => `#${a.id}`)); out.push(`${mate.name} sent ${best.map(E.worth).join(", ")} up the tube.`); }
  if (you && you.out === null && (order === "with" || order === "work") && room.shelf) {
    for (const [name, has] of [["stamp", E.stampsOf], ["punch card", E.cardsOf]] as const) {
      const a = room.shelf.find((x) => x.name === name);
      if (a && has(mate) === 0 && has(you) >= 1 && E.offShelf(s, mate, `#${a.id}`).ok) out.push(`${mate.name} took a ${name} off the landing shelf.`);
    }
  }
}
/** Going home with the person still inside: stamps and punch cards are of more use to the person than to the hatch, so they are left on this landing's shelf. */
function leaveTools(s: Visit, mate: Person, you: Person | null, out: string[]): void {
  const shelf = s.rooms[mate.room]!.shelf;
  if (!you || you.out !== null || !shelf) return;
  const left: string[] = [];
  for (const a of [...mate.pockets, ...mate.hands].filter((x) => x.name === "stamp" || x.name === "punch card")) if (E.drop(s, mate, `#${a.id}`).ok) left.push(a.name);
  if (left.length) out.push(`${mate.name} left ${left.map((n) => `a ${n}`).join(" and ")} on the shelf of room ${mate.room} for you.`);
}
/** The partner's own turn where it stands, if the watchman is in that room and the person is not: it keeps out of his sight. */
function holdTurn(s: Visit, you: Person, mate: Person, out: string[]): boolean {
  if (mate.out !== null || mate.boxes <= 0 || !E.wmIn(s, mate.room) || (you.out === null && mate.room === you.room)) return false;
  let plan: Plan;
  try { plan = planTurn(s, mate, 0, 0, null, false, { mates: [], hideOnly: true })?.plan ?? hideAround(s, mate, [null, null, null]); } catch { plan = hideAround(s, mate, [null, null, null]); }
  out.push(`${mate.name}, in room ${mate.room} with the watchman, plays a turn keeping out of his sight.`, ...E.resolve(s, { [mate.name]: plan }));
  return true;
}
/** One room's walk by the partner alone toward room `to`. A walk alone is a tick of its own, as anyone's is. */
function stepToward(s: Visit, mate: Person, to: number, out: string[]): boolean {
  if (mate.out !== null || mate.room === to || E.wmIn(s, mate.room) || E.heldUp(s, mate.room)) return false;
  const nxt = E.path(mate.room, to)[1]!, room = s.rooms[mate.room]!;
  const d = E.go(s, [mate.name], room.exits.includes(nxt) ? nxt : "back");
  if (d.ok) out.push(`${mate.name} walks to room ${mate.room}, the ${s.rooms[mate.room]!.name}.`, ...d.text.slice(1));
  return d.ok;
}
/** On for the nearest lift with an open way, and out by it with what it carries. */
function homeStep(s: Visit, mate: Person, out: string[], you: Person | null = null): boolean {
  if (mate.out !== null) return false;
  const leave = () => {
    if (mate.out !== null || !E.liftsOf(s).includes(mate.room) || E.wmIn(s, mate.room)) return false;
    landingChores(s, mate, out);
    leaveTools(s, mate, you, out);
    if (s.auditCash) for (const c of mate.hands.filter((a) => a.name === "petty cash")) E.load(s, mate, `#${c.id}`);
    out.push(...E.leave(s, mate).text);
    return true;
  };
  if (leave()) return true;
  const w = E.liftWalks(s, mate.room).find((x) => x.open);
  // Leaving by a lift takes no box and no tick: one who walks onto a lift landing goes out by it at once.
  if (w && w.walks > 0 && stepToward(s, mate, w.lift, out)) { leave(); return true; }
  return false;
}
/**
 * What the partner does by itself after each press of the person's: a turn in hiding if the watchman holds it in another room
 * (so the person is never held up by a partner left behind), its free chores on a landing, going home once its card is down to
 * its walk out and one more, and one step of its order when it is not beside the person. Its turns and walks fill its own boxes
 * and pass a tick each. Returns the order, which it changes by itself only when its card sends it home, with a line saying so.
 */
export function mateUpkeep(s: Visit, you: Person, mate: Person, order: Order, walkedWith = false): { order: Order; lines: string[] } {
  const out: string[] = [];
  if (mate.out !== null) return { order, lines: out };
  for (let i = 0; i < 4 && holdTurn(s, you, mate, out); i++);
  if (mate.out !== null) return { order, lines: out };
  // Whatever it holds, found or handed to it: one-hand things onto the tender, stamps and cards into a pocket.
  for (const a of mate.hands.filter((x) => x.hands < 2)) E.load(s, mate, `#${a.id}`);
  landingChores(s, mate, out, you, order);
  const w = E.walksOut(s, mate.room);
  if (order !== "home" && w < 99 && mate.boxes <= w + 1) {
    order = "home";
    out.push(`${mate.name} has ${E.num(mate.boxes, "box")} left and ${E.num(w, "walk")} to a lift, and starts for home with what ${mate.name} carries.`);
  }
  const apart = you.out !== null || mate.room !== you.room;
  // Bound for home and just walked a room of the way with you: no second walk on this tick's heels.
  // Bound for home beside you: it walks out with you, a tick for the two, when it has just walked a room of the way with you,
  // or when you are as short of boxes as it is, so that you are both bound for the lift: a walk alone would only add a tick to
  // the watchman's round for each of you. Otherwise it goes on alone.
  // Only a partner its card sends home waits to walk out with you: one you sent home goes at once.
  const shareWay = !apart && !E.liftsOf(s).includes(mate.room) && (walkedWith || (you.boxes <= mate.boxes + 1 && mate.boxes <= E.walksOut(s, mate.room) + 1));
  if (order === "home" && !shareWay) homeStep(s, mate, out, you);
  else if (order === "work" && apart && you.out === null) {
    // WORK THE ROOM left behind: a turn alone while one is worth a box, then after the person. The order stands, so it stays
    // behind again in the next room it works.
    const j = mate.room, w = workWhy(s, mate);
    if (w.plan) {
      out.push(`${mate.name} works room ${j} alone.`, ...E.resolve(s, { [mate.name]: w.plan }));
      for (const a of mate.hands.filter((x) => x.hands < 2)) E.load(s, mate, `#${a.id}`);
    } else if (w.why !== "watchman") {
      const step: string[] = [];
      if (stepToward(s, mate, you.room, step)) {
        if (w.why === "done") out.push(`${mate.name} has finished room ${j} and comes on after you.`);
        else if (w.why === "card") out.push(`${mate.name} has not the boxes to work room ${j} alone and still walk out, and comes on after you.`);
        else if (w.why === "full") out.push(`${mate.name} has no room left for what is in room ${j}, and comes on after you.`);
        else if (w.why === "little") out.push(`${mate.name} finds nothing more in room ${j} worth a box, and comes on after you.`);
        out.push(...step);
      }
    }
  } else if (order !== "wait" && apart && you.out === null) stepToward(s, mate, you.room, out);
  for (let i = 0; i < 4 && holdTurn(s, you, mate, out); i++);
  if (mate.out === null && you.out === null && mate.room === you.room && (order === "with" || order === "work" || order === "watch")) landingChores(s, mate, out, you, order);
  return { order, lines: out };
}
/**
 * The person has left (or been shown out): the partner is sent home that moment, walking to the nearest lift by the rules, and
 * is shown out if the watchman finds it first. One that cannot reach a lift is kept in and shown out with the day shift.
 */
export function sendHome(s: Visit, you: Person, mate: Person): string[] {
  const out: string[] = [];
  if (mate.out !== null) return out;
  out.push(`With you gone, ${mate.name} makes for the lift.`);
  for (let i = 0; i < 40 && mate.out === null; i++) {
    const key = `${mate.room}:${mate.turns}:${mate.walks}:${mate.overWalks}:${s.watch}`;
    holdTurn(s, you, mate, out);
    homeStep(s, mate, out);
    if (`${mate.room}:${mate.turns}:${mate.walks}:${mate.overWalks}:${s.watch}` === key) break;
  }
  if (mate.out === null) {
    mate.out = "shown out"; mate.cover = null; mate.fell.push(...mate.hands); mate.hands = [];
    out.push(`${mate.name} found no open way to a lift and was shown out with the day shift, keeping wages and what went up the tube.`);
  }
  return out;
}
