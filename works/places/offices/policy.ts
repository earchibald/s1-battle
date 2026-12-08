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
const SWAP = 170, NEAR = 110, WATCH = 2, MOP_T = 30, CHARGE_COST = 27;

/** `unk[c]`: the caller does not know where it stands on beat c (nothing posted or read, or a noise since): `dist[c]` is a guess. */
interface MInfo { name: string; kind: string; push: number; dist: Record<number, number>[]; known: boolean; unk: boolean[] }
interface PP { spot: number; cap: number; held: number; paper: boolean; stamps: number; cards: number; pockets: number; incov: string | null; risk: [number, number] | null }
interface St {
  open: Record<string, boolean>; left: Record<string, number>; stamped: Record<string, boolean>; sigs: Record<string, string[]>; clock: boolean;
  taken: string[]; read: string[]; prog: Record<string, number>; gone: string[]; score: number; cov: string[]; guard: BotAct | null; pp: PP; rel: Record<string, number>;
}
type PAct = ["idle" | Act[0], string | null];
interface BoxInfo { spot: number; left: number; evs: number[]; mode: "open" | "seal" | "brute" | null; wants: string[]; wage: number; pair: boolean }
/**
 * A turn planned beside somebody else in the room. `mates`: the others who can sign a seal for two. `fixed`: the other's three
 * acts, taken as settled (they act first on each beat, as the person does in a turn), with `covers` the cover each beat puts
 * them in, and `bot` their tender's act. Whatever the other will do this turn is theirs: this caller does not stamp a seal they
 * stamp, sign or counter-stamp past what a seal wants, punch a clock they punch, read a record they read, feed a machine they
 * feed, or set its tender on a lock theirs is on. `mateStamps`: stamps the others hold, so a seal they can finish is worth
 * signing. `hideOnly`: keep out of sight and work nothing. `seeTorch`: this caller is watching the torch. `keepSeals`: break no
 * seal that wants two names. `safe`: never stand on a spot where a knocking machine may be on that beat without the caller
 * knowing it (see `blindSpots`), unless the tender shields or holds then: the careful caller's advice to a person.
 */
export interface PairCtx { mates: string[]; fixed?: { name: string; acts: Act[]; bot?: BotAct | null }; covers?: (string | null)[]; mateStamps?: number; hideOnly?: boolean; seeTorch?: boolean; keepSeals?: boolean; safe?: boolean }
type DoorJob = { bot: BotAct; help: boolean } | null;

let errand = 0;
/** Set for a greedy scripted caller: it saws where a dictaphone is listening. Nobody careful does. */
let loud = false;
function ev(idx: number, name: string, layer: number): number {
  if (name === "strongroom") return 950 * E.VALUE;
  if (name === "shelves") return errand || 60;
  const e = EVT[name] ?? [40];
  return e[Math.min(layer, e.length - 1)]! * WING[idx]! * E.VALUE;
}
/** What stamping a form into a memo is worth to the planner: the Boiler House's mains order holds a main for a week; the rest are modest. */
const memoWorth = (a: Art) => (a.memo === "mainsOrder" ? 150 : 40);
const cap = (p: Person) => E.HANDS - E.held(p) + (p.tender.frame - p.tender.load.length);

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
 * The spots of room idx where a knocking machine may stand on beat c (0 to 2) without the caller knowing it: its round is not
 * posted, not read, and not shown by a lamp, or a noise has put it out of date. For the screen and the careful caller's advice.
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
    // A seal for two callers takes no counter-stamp: a second name on tonight's docket, or nothing.
    if (short > 1 || (short === 1 && (bx.sigs.includes("a counter-stamp") || bx.pair))) return [9, false];
    need += Math.max(0, short);
  }
  if (bx.wants.includes("clock") && E.clockOf(s.rooms[idx]!) === null) return [9, false];
  return [need, need <= spare];
}

/** A turn for one person: the best three acts by what they look worth, and a job for the tender. */
export function planTurn(s: Visit, p: Person, reserveStamps = 0, reserveSaw = 0, doorJob: DoorJob = null, more = false, pair: PairCtx | null = null): { plan: Plan; score: number } | null {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length, t = p.tender;
  const ms = machinesInfo(s, idx);
  const torch = E.wmIn(s, idx) ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  if (torch && !s.book && !pair?.seeTorch) return null;
  const mates = pair?.mates ?? [];
  const strict = !!pair?.safe, fx = pair?.fixed;
  /** The other does this act on this target at some beat (after beat `after`, when given). */
  const fxDoes = (v: string, tg: string | null, after = -1) => !!fx && fx.acts.some(([fv, ft], k) => k > after && fv === v && ft === tg);
  const fxBot = fx?.bot ?? null;
  const kn = torch ? UNDER_TORCH : 1, later = p.boxes > 1 ? 1.0 : 0.1;
  const acts: PAct[] = [];
  let busy: BotAct | null = doorJob ? doorJob.bot : null, noisy = false;
  const opens: Record<number, string[]> = {};
  const keyHere = room.door !== null && room.door.elsewhere === null && !E.hasKey(s, idx);
  const keyKept = s.rooms.some((r, j) => r.door !== null && r.door.elsewhere === idx && s.seen.includes(j) && !E.hasKey(s, j));
  const boxes: Record<string, BoxInfo> = {};
  for (const b of E.boxesOf(room)) {
    const left = b.layers.length - b.searched;
    if (left <= 0) continue;
    const evs = Array.from({ length: left }, (_x, i) => ev(idx, b.name, b.searched + i));
    if (keyHere && (b.name === "pigeonholes" || b.name === "filing cabinet")) evs[evs.length - 1]! += 60;
    if (keyKept && ["pigeonholes", "desks", "shelves"].includes(b.name)) evs[evs.length - 1]! += 60;    let mode: BoxInfo["mode"] = "open";
    if (!b.open) {
      const spare = E.stampsOf(p) - (b.name === "strongroom" ? 0 : reserveStamps);
      const ok = sealNeed(s, idx, b, p, spare + (pair?.mateStamps ?? 0), mates)[1];
      mode = ok ? "seal" : null;
      if (!ok && busy === null && !pair?.hideOnly && !(pair?.keepSeals && b.wants.includes("two")) && !(fxBot && fxBot[2] === b.name)) {
        // Under a dictaphone a careful caller keeps the tread for the strongroom's cuts, and makes no cut it cannot make quietly.
        const quiet = t.silent - (b.name === "strongroom" || !s.listen || loud ? 0 : reserveSaw);
        if (b.brute.cut !== undefined && t.tool === "saw" && t.uses - (b.name === "strongroom" ? 0 : reserveSaw) >= 1 && (quiet > 0 || (!torch && !(s.listen && !loud)))) {
          busy = [0, "tool", b.name]; noisy = noisy || t.silent <= 0;
          if (b.cuts + 1 >= b.brute.cut) mode = "brute";
        } else if (b.brute.force !== undefined && t.tool === "jack" && t.uses >= 1 && t.motors + 2 >= b.brute.force) { busy = [0, "tool", b.name]; mode = "brute"; }
        else if (b.brute.force !== undefined && t.motors >= b.brute.force && quiet > 0) { busy = [0, "force", b.name]; mode = "brute"; }
        if (mode === "brute") (opens[1] ??= []).push(b.name);
      }
      if (mode === "seal") {
        if (b.wants.includes("stamp") || b.wants.includes("two")) acts.push(["stamp", b.name]);
        if (b.wants.includes("two")) acts.push(["sign", b.name]);
      }
    }
    boxes[b.name] = { spot: b.spot, left, evs, mode, wants: b.wants, wage: mode === "seal" ? b.wage : 0, pair: !!b.pair };
    if (mode !== null) acts.push(["search", b.name]);
  }
  const ck = E.clockOf(room);
  const clockNeeded = !!ck && !ck.punched.length && Object.values(boxes).some((v) => v.mode === "seal" && v.wants.includes("clock"));
  if (clockNeeded) acts.push(["operate", "time clock"]);
  // A form carried into a room with the head's desk can be stamped there into a memo, with a stamp the seals do not want.
  const form = E.boxesOf(room).some((b) => b.name === "director's desk") ? E.carried(p).filter((a) => a.memo && !a.stamped).sort((a, b) => memoWorth(b) - memoWorth(a))[0] : undefined;
  if (form) acts.push(["memo", form.name]);
  const spotOfThing: Record<string, number> = {};
  for (const th of room.things) if (th.t !== "machine") spotOfThing[th.name] = th.spot;
  const workLeft = Object.values(boxes).reduce((a, v) => a + (v.mode ? v.left : 0), 0);
  for (const th of room.things) if (th.t === "read" && !th.read && (workLeft > 1 || (strict && workLeft > 0)) && ms.some((m) => m.name === th.of && !m.known)) acts.push(["read", th.name]);
  const readVal = 25 + (more ? READ_MORE : 0.08) * Object.values(boxes).reduce((a, v) => a + (v.mode ? v.evs.reduce((x, y) => x + y, 0) : 0), 0);
  const arrive = E.projectWatch(s, 1)[0] === idx && idx !== 0;
  // Where the watchman keeps no book his torch cannot be dodged: to be in cover when he walks in is worth nearly any drawer.
  const arriveW = s.noBook ? 400 : ARRIVE;
  const floor: Record<string, Art> = {};
  for (const a of room.floor) if (a.value >= 20 || a.name === "stamp" || a.name === "punch card") { floor[`#${a.id}`] = a; acts.push(["take", `#${a.id}`]); }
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
    pp: { spot: p.spot, cap: cap(p), held: E.held(p), paper: p.hands.some((a) => a.paper), stamps: E.stampsOf(p), cards: E.cardsOf(p), pockets: E.POCKETS - p.pockets.length, incov: p.cover, risk: null },
  };
  const cp = (st: St): St => ({ ...st, open: { ...st.open }, left: { ...st.left }, stamped: { ...st.stamped }, sigs: Object.fromEntries(Object.entries(st.sigs).map(([a, b]) => [a, [...b]])),
    taken: [...st.taken], read: [...st.read], prog: { ...st.prog }, gone: [...st.gone], cov: [...st.cov], pp: { ...st.pp }, rel: { ...st.rel } });
  const knockCost = (pp: PP) => KNOCK + 25 * pp.held;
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
      if (m.kind === "knock" && forMe && shieldBeat === c) continue;
      const pb = m.dist[noisy && c > 0 ? c - 1 : c]![sp] ?? 0;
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
    if (verb === "help") return act as Act;
    if (verb === "idle") {
      if (pp.incov && !st.cov.includes(pp.incov)) { st.cov.push(pp.incov); return ["hide", pp.incov]; }
      const risk = (sp: number) => {
        let pk = 1, blind = false;
        for (const [m, pb] of danger(st, c, sp, true)) {
          if (m.kind === "knock" || (m.kind === "take" && pp.paper)) pk *= 1 - pb;
          if (strict && m.kind === "knock" && m.unk[noisy && c > 0 ? c - 1 : c]) blind = true;
        }
        // Advice keeps off a spot a machine may be on unseen: it stands there only if every spot is such a one.
        return (1 - pk) * knockCost(pp) * kn + (torch && torch[c] === sp ? 1e5 : 0) + (blind ? 1e4 : 0);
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
      const d = Object.entries(m.dist[noisy && c > 0 ? c - 1 : c]!).sort((a, b) => b[1] - a[1])[0]!;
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
      if (pb >= 0.99 || (strict && m.kind === "knock" && m.unk[noisy && c > 0 ? c - 1 : c])) {
        if (!guardOk || st.guard !== null) return null;
        if (guardOk[1] > m.push) { st.guard = [c, "hold", m.name]; st.score -= HOLD; }
        else if (guardOk[0] && m.kind === "knock") { st.guard = [c, "shield", p.name]; st.score -= GUARD; }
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
      const v = boxes[tg!]!, val = v.evs[v.left - st.left[tg!]!]!;
      st.left[tg!]! -= 1;
      let f: number;
      if (tg === "strongroom") { f = pp.held === 0 ? 1 : 0.15 * later; pp.held = 2; pp.cap = Math.max(0, pp.cap - 3); }
      else if (tg === "shelves") { f = pp.pockets > 0 ? 1 : 0.3 * later; pp.pockets = Math.max(0, pp.pockets - 2); }
      else { f = pp.cap >= 1 ? 1 : 0.3 * later; pp.cap = Math.max(0, pp.cap - 1); pp.held = Math.min(2, pp.held + 1); }
      pp.paper = true; st.score += val * f * ok * (st.rel[tg!] ?? 1);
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
        if (fxDoes("stamp", tg, c)) return null;               // the other stamps it later this turn
        st.stamped[tg!] = true;
      } else if (v.wants.includes("two") && !v.pair && st.sigs[tg!]!.length < 2 && !st.sigs[tg!]!.includes("a counter-stamp")) {
        if (!st.sigs[tg!]!.includes(p.name)) return null;       // a signature is free; keep the stamp
        // The other's signature or counter-stamp, still to come this turn, finishes it: keep the stamp.
        if ((fxDoes("sign", tg, c) && !st.sigs[tg!]!.includes(fx!.name)) || fxDoes("stamp", tg, c)) return null;
        st.sigs[tg!]!.push("a counter-stamp");
      } else return null;
      pp.stamps -= 1; st.prog[tg!] = (st.prog[tg!] ?? 0) + 1; st.rel[tg!] = (st.rel[tg!] ?? 1) * ok; checkOpen(st, tg!);
    } else if (verb === "sign") {
      if (st.open[tg!] || st.sigs[tg!]!.includes(p.name) || st.sigs[tg!]!.length >= 2) return null;
      // Room is kept on the seal for what the other will still put on it this turn: their signature, or a counter-stamp.
      const v = boxes[tg!]!, sg = st.sigs[tg!]!;
      const coming = (fxDoes("sign", tg, c) && !sg.includes(fx!.name) ? 1 : 0) + (fxDoes("stamp", tg, c) && !v.pair && (!v.wants.includes("stamp") || st.stamped[tg!]) ? 1 : 0);
      if (sg.length + coming >= 2) return null;
      st.sigs[tg!]!.push(p.name); st.prog[tg!] = (st.prog[tg!] ?? 0) + 1; st.rel[tg!] = (st.rel[tg!] ?? 1) * ok; checkOpen(st, tg!);
    } else if (verb === "take") {
      const a = floor[tg!]!;
      if (st.taken.includes(tg!)) return null;
      if (a.hands === 0) { if (pp.pockets <= 0) return null; pp.pockets -= 1; st.score += 40 * ok; }
      else {
        if (pp.cap < a.hands || (a.hands === 2 && pp.held > 0)) return null;
        pp.cap -= a.hands; pp.held = Math.min(2, pp.held + a.hands); st.score += a.value * ok;
      }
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
  /** The other's act on beat c, as it lands before this caller's: signatures, a stamp, the clock. */
  const theirs = (st: St, c: number) => {
    const f = pair?.fixed;
    if (!f) return;
    const [v, tg] = f.acts[c] ?? ["stay", null];
    if (v === "sign" && tg && st.sigs[tg] && !st.open[tg] && !st.sigs[tg]!.includes(f.name) && st.sigs[tg]!.length < 2) { st.sigs[tg]!.push(f.name); checkOpen(st, tg); }
    // Their search of a seal still shut is a beat lost: open it for them before it, where this caller can.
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
      if (theirCover) st.cov.push(theirCover);
      theirs(st, c);
      const mineActs: PAct[] = doorJob && doorJob.help && doorJob.bot[0] === c ? [["help", t.name]] : opts;
      for (const a of mineActs) {
        const st2 = cp(st), w = apply(st2, a, c);
        if (w === null) continue;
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
  const score = finish(got.st) - (arrive && got.st.pp.incov ? arriveW : 0);
  return { plan: { me: got.out, bot }, score };
}

/** What the careful caller would do: the plan, whether it is worth a box, and whether to look at the watchman's book first. */
export interface Advice { plan: Plan; worth: boolean; readBook: boolean }
const asIs = (p: Person): Act[] => [0, 1, 2].map((): Act => (p.cover ? ["hide", p.cover] : ["stay", null]));
const sameMe = (a: Plan, b: Plan) => JSON.stringify(a.me) === JSON.stringify(b.me) && JSON.stringify(a.bot) === JSON.stringify(b.bot);
/**
 * What the careful caller would do with this turn, for the planner's suggestions. `worth` is false when the turn would be
 * spent standing or hiding, or when what is in reach falls under what the scripted visitor asks of a box.
 *
 * It never puts the caller on a spot where a knocking machine may stand that beat unseen (`blindSpots`) unless the tender
 * shields or holds then; with nothing safe worth a box it says so, or reads the record that gives the round.
 *
 * With the partner in the room (`mate`, on `order`, KEEP WITH ME if not given, or KEEP WATCH when `seeTorch`) it is planned
 * round the partner's shown plan (`shown`, or the partner's answer to the person standing as they are): it leaves them their
 * drawers, articles, cover, stamps, signatures, clock punch, records and machines, and counts on their signature where they
 * give one. The partner's own plan (`partnerPlan`) is then made round this one and never doubles it.
 *
 * `readBook`: the caller is on a landing and nobody has looked at the watchman's book; looking is free (`E.board`).
 */
export function advise(s: Visit, p: Person, mate: Person | null = null, seeTorch = false, order?: Order, shown?: Plan | null): Advice | null {
  const room = s.rooms[p.room]!;
  const readBook = room.kind === "landing" && !s.book && !s.noBook && p.out === null;
  // Where a machine's round is not known (nothing posted on the first floor, or a noise put it out of step), reading its record is worth more.
  const blind = E.liveMachines(room).some((m) => [0, 1, 2].some((c) => s.known[`${p.room}:${m.name}:c${c}`] === undefined));
  const ord: Order = order ?? (seeTorch ? "watch" : "with");
  const withMate = !!mate && mate !== p && mate.out === null && p.out === null && mate.room === p.room && mate.boxes > 0;
  // A partner who works (KEEP WITH ME, WORK THE ROOM) signs a seal for two, and may stamp what the person cannot.
  const works = withMate && (ord === "with" || ord === "work");
  const base: PairCtx = { mates: works ? [mate!.name] : [], seeTorch, safe: true, mateStamps: works ? E.stampsOf(mate!) : 0 };
  const around = (theirs: Plan | null) => planTurn(s, p, 0, 0, null, blind, theirs && withMate
    ? { ...base, fixed: { name: mate!.name, acts: theirs.me, bot: theirs.bot }, covers: coversOf(s, mate!, theirs.me) } : base);
  const answer = (mine: Plan): Plan | null => { try { return partnerPlan(s, mate!, p, mine, ord); } catch { return null; } };
  let got = around(withMate ? shown ?? answer({ me: asIs(p), bot: null }) : null);
  // The partner answers the plan; the plan is made again round that answer, until the two settle (three rounds at most).
  for (let i = 0; withMate && got && i < 3; i++) {
    const theirs = answer(got.plan);
    if (!theirs) break;
    const again = around(theirs);
    if (!again || sameMe(again.plan, got.plan)) break;
    got = again;
  }
  if (!got) return readBook ? { plan: { me: asIs(p), bot: null }, worth: false, readBook } : null;
  const first = (p.turnsIn[String(p.room)] ?? 0) === 0;
  const idle = got.plan.me.every(([v]) => v === "hide" || v === "stay");
  return { plan: got.plan, worth: !idle && got.score >= (first ? FREE_T : PAID_T), readBook };
}

/** `orders`: each change the partner made to its own order (never the person's presses), with the lines it printed then. */
export interface Tally { turns: number; knocks: number; forced: number; idleHides: number; notes: string[]; orders: { from: Order; to: Order; lines: string[] }[] }

/** One scripted visit by the person named, from the lift landing to a lift. Plays the model directly; charges nothing outside it. */
export function scriptedVisit(s: Visit, name: string, opts: { spare?: number; store?: "auto" | "never"; greedy?: boolean; log?: string[]; partner?: string; order?: Order } = {}): Tally {
  // A greedy caller keeps no box in hand for the walk out and none for the watchman: every box is a turn.
  const p = E.P(s, name), spare = opts.spare ?? (opts.greedy ? 0 : 1), watch = opts.greedy ? 0 : WATCH, store = opts.store ?? "auto";
  // A neighbour signed in beside the caller: under a standing order, planning each turn as the best answer to the caller's.
  const m = opts.partner ? E.P(s, opts.partner) : null;
  let order: Order = opts.order ?? "with";
  const together = () => !!m && m.out === null && m.room === p.room;
  const mates = () => (m && m.out === null ? [m.name] : []);
  const called = () => !!m && torchCalled(order, m, p);
  const pc = (): PairCtx | null => (together() ? { mates: [m!.name], seeTorch: called() } : null);
  // Where the watchman keeps no book, a careful pair sets the partner to KEEP WATCH while he is in the room or due in it, and back.
  const watchOrder = () => {
    if (!m || !together() || s.book || (order !== "with" && order !== "watch")) return;
    const now: Order = E.wmIn(s, p.room) || (E.projectWatch(s, 1)[0] === p.room && p.room !== 0) ? "watch" : "with";
    // The scripted person's own press, said in the log as the screen says a press.
    if (now !== order) opts.log?.push(`You told ${m.name}: ${now === "watch" ? "KEEP WATCH" : "KEEP WITH ME"}.`);
    order = now;
  };
  const upkeep = (walkedWith = false) => {
    if (!m || m.out !== null) return;
    if (p.out !== null) { const home = sendHome(s, p, m); opts.log?.push(...home); return; }
    const r = mateUpkeep(s, p, m, order, walkedWith);
    if (r.order !== order) tally.orders.push({ from: order, to: r.order, lines: r.lines });
    order = r.order; opts.log?.push(...r.lines);
  };
  const out6 = () => E.walksOut(s, 6);
  const tally: Tally = { turns: 0, knocks: 0, forced: 0, idleHides: 0, notes: [], orders: [] };
  let gaveUp = false, guard = 0, waited = 0;
  const done = new Set<number>();
  const inside = () => p.out === null;
  const sr = () => E.strongroomOf(s);
  loud = !!opts.greedy;
  // The saw is the way into the strongroom only where a saw will open it (not the Registry's seal press). Under a dictaphone the careful caller saws only while its tread covers the cuts left, and keeps the tread for them.
  const soloSaw = () => p.tender.tool === "saw" && sr().brute.cut !== undefined && !(s.listen && !loud && p.tender.silent < Math.max(0, (sr().brute.cut ?? 0) - sr().cuts));
  // Tread not wanted for the strongroom: under a dictaphone, a careful caller with the saw keeps one quiet act for each cut left.
  const treadFree = () => p.tender.silent - (s.listen && !loud && soloSaw() && !sr().open ? Math.max(0, (sr().brute.cut ?? 0) - sr().cuts) : 0);
  const storeStamps = () => E.boxesOf(s.rooms[7]!).filter((b) => b.name === "shelves" && b.searched === 0).reduce((n, b) => n + b.layers[0]!.filter((a) => a.name === "stamp").length, 0);
  const stampWay = (extra = 0) => sealNeed(s, 6, sr(), p, E.stampsOf(p) + extra, mates())[1];
  const reserves = (): [number, number] => {
    if (sr().open || p.room === 6 || gaveUp) return [0, 0];
    const cuts = Math.max(0, (sr().brute.cut ?? 0) - sr().cuts);
    if (soloSaw()) return [0, cuts];
    const need = sealNeed(s, 6, sr(), p, 99, mates())[0];
    return [need < 9 ? need : 0, 0];
  };
  const to6 = (j: number) => E.path(j, 6).length - 1;
  const clockDue = (j: number) => ((j < 3 || j === 7) && !p.clocked.includes(3) ? E.clockAddsOf(s) : 0);
  const r6 = () => {
    if (sr().open) return 2;
    const saws = p.tender.tool === "saw" && p.tender.uses >= (sr().brute.cut ?? 9) - sr().cuts;
    return saws || stampWay(store !== "never" && !s.seen.includes(7) ? storeStamps() : 0) ? 3 : 1;
  };
  // The store keeps a stamp (Registry's rack two, as its sheet says): worth the errand when that completes the strongroom's seal.
  const wantStore = () => !(store === "never" || s.seen.includes(7) || soloSaw()) && !stampWay(0) && stampWay(storeStamps());
  const ahead = (j: number, first = false) => {
    if (gaveUp || j === 6) return E.walksOut(s, j) + spare;
    const route = [1, 2, 4, 5].filter((r) => r > (j === 7 ? 2 : j)), k6 = r6();
    const turns = !first ? route.length + k6 : [1, 2, 7].includes(j) ? k6 : Math.max(1, k6 - 1);
    return to6(j) + turns + out6() + spare - clockDue(j) + ([1, 2].includes(j) && wantStore() ? 3 : 0) + watch;
  };
  const onward = (j = p.room) => p.boxes >= to6(j) + 1 + out6() + spare - clockDue(j);
  const tick = () => { if (++guard > 600) throw new Error("the scripted visitor is going round in circles"); };
  const play = (plan: Plan) => {
    const before = s.stats.knocks;
    const plans: Record<string, Plan> = { [name]: plan };
    if (together() && m!.boxes > 0) {
      const mp = partnerPlan(s, m!, p, plan, order);
      if (mp && !E.checkPlans(s, { [m!.name]: mp }).length) plans[m!.name] = mp;
    }
    const out = E.resolve(s, plans);
    opts.log?.push(`TURN in room ${p.room}, ${p.boxes} boxes: ${JSON.stringify(plans)}`, ...out);
    tally.turns += 1; tally.knocks += s.stats.knocks - before;
    upkeep();
  };
  const hide = (lift = false) => {
    watchOrder();
    const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
    const torch = s.book || called() ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
    const ms = machinesInfo(s, idx);
    const cv = room.cover.find((c) => c.name === p.cover) ?? room.cover[0] ?? null;
    const doorStuck = room.door !== null && !E.hasKey(s, idx) && s.passkeys === 0;
    const torchCost = (c: number, sp: number) => (torch ? (torch[c] === sp ? 100 : 0) : 100 / n);
    const cost = (c: number, sp: number) => torchCost(c, sp) + 40 * ms.reduce((a, m) => a + (m.kind === "knock" ? (m.dist[c]![sp] ?? 0) : 0), 0);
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
    const bot: BotAct | null = (doorStuck || lift) && s.passkeys === 0 && treadFree() > 0 && cv !== null && me[2]![0] === "hide" ? [2, "lift", null] : null;
    play({ me, bot });
  };
  const tidy = () => {
    const room = s.rooms[p.room]!;
    const big = room.floor.some((a) => a.hands === 2);
    const strongSoon = sr().open || sealNeed(s, 6, sr(), p, E.stampsOf(p), mates())[1] || (p.tender.tool === "saw" && p.tender.uses > 0 && (sr().brute.cut ?? 9) - sr().cuts <= 1);
    if ((big || (p.room === 6 && sr().searched === 0)) && !p.hands.some((a) => a.hands === 2)) {
      for (const a of [...p.hands]) {                      // both hands empty for the prize
        if (a.hands === 0) { E.load(s, p, `#${a.id}`); if (p.hands.includes(a)) E.drop(s, p, `#${a.id}`); continue; }
        if (p.tender.load.length < p.tender.frame) { E.load(s, p, `#${a.id}`); continue; }
        if (big || strongSoon) E.drop(s, p, `#${a.id}`);
      }
    }
    for (const a of p.hands.filter((x) => x.hands === 0)) E.load(s, p, `#${a.id}`);
    if (!p.hands.some((a) => a.hands === 2) && !(big && E.held(p) === 0)) {
      for (const a of [...p.hands].sort((x, y) => y.value - x.value)) if (a.hands === 1 && p.tender.load.length < p.tender.frame) E.load(s, p, `#${a.id}`);
      for (let i = 0; i < 4; i++) {                        // what is in the hand is what a knock scatters: the tender should hold the dearer things
        const h = p.hands.filter((a) => a.hands === 1).sort((x, y) => y.value - x.value)[0];
        const tl = [...p.tender.load].sort((x, y) => x.value - y.value)[0];
        if (!h || !tl || h.value <= tl.value || E.held(p) >= E.HANDS) break;
        E.load(s, p, `#${tl.id}`); E.load(s, p, `#${h.id}`);
      }
    }
    if (cap(p) === 0) {
      const junk = [...p.hands, ...p.tender.load].filter((a) => a.hands === 1).sort((x, y) => x.value - y.value)[0];
      if (junk && junk.value < 40 * E.VALUE) E.drop(s, p, `#${junk.id}`);
    }
  };
  const wmTurn = () => {
    const j = p.room, room = s.rooms[j]!;
    tally.forced += 1;
    let got: { plan: Plan; score: number } | null = null;
    const stuck = room.door !== null && !E.hasKey(s, j) && s.passkeys === 0 && p.tender.silent > 0;
    watchOrder();
    if ((s.book || called()) && !stuck && room.kind !== "landing") {
      tidy();
      const first = (p.turnsIn[String(j)] ?? 0) === 0;
      got = planTurn(s, p, ...reserves(), null, false, pc());
      if (got && (got.score < (first ? FREE_T : PAID_T) || got.plan.me.every(([v]) => v === "hide" || v === "stay"))) got = null;
    }
    if (got === null) { tally.idleHides += 1; hide(); } else play(got.plan);
  };
  const step = (j: number): boolean => {
    if (!inside()) return false;
    const idx = p.room, nxt = E.path(idx, j)[1]!;
    if (E.wmIn(s, idx)) { wmTurn(); return true; }
    // The relief watchman: a careful caller does not walk into the room he is about to be in. A turn in cover here, and then on behind him or past him in the doorway.
    if (s.noBook && !opts.greedy && nxt !== 0 && E.hunted(s) === null && s.divert === null && p.boxes > E.walksOut(s, idx) + 1) {
      const w1 = E.projectWatch(s, 1)[0];
      if (w1 === nxt && !(s.watch === nxt && w1 === idx) && waited < 6) { waited += 1; tally.idleHides += 1; hide(); return true; }
    }
    const on = s.rooms[idx]!.exits.includes(nxt), who = m && follows(order, m, p, s, on ? nxt : "back") ? [name, m.name] : [name];
    let d = E.go(s, who, on ? nxt : "back");
    if (!d.ok && d.text[0]!.startsWith("The far door")) { if (s.passkeys > 0) d = E.go(s, who, nxt, true); else return false; }
    opts.log?.push(`WALK, ${p.boxes} boxes:`, ...d.text);
    // A stamp on a landing shelf (one the partner left on its way home) is taken up while the caller has fewer than two.
    if (d.ok && p.out === null) for (const a of [...(s.rooms[p.room]!.shelf ?? [])]) if (a.name === "stamp" && E.stampsOf(p) < 2) E.offShelf(s, p, `#${a.id}`);
    if (d.ok) upkeep(who.length > 1);
    return d.ok;
  };
  const walk = (j: number): boolean => {
    while (inside() && p.room !== j) { tick(); if (!step(j)) return false; }
    return inside() && p.room === j;
  };
  const doorJob = (j: number, dedicated = false): DoorJob => {
    const room = s.rooms[j]!, d = room.door, t = p.tender;
    if (d === null || E.hasKey(s, j) || s.passkeys > 0) return null;
    if (d.elsewhere === null && !dedicated) {
      const kb = E.boxesOf(room).find((b) => b.name === "pigeonholes" || b.name === "filing cabinet");
      if (kb && kb.searched < kb.layers.length) return null;          // the key is still to be found here
    }
    const f = d.force;
    if (t.tool === "jack" && t.uses > 0 && t.motors + 2 + 1 >= f) return { bot: [2, "tool", "door"], help: f - t.motors - 2 > 0 };
    if (t.motors + 1 >= f && (dedicated || treadFree() > 0 || !s.listen || loud)) return { bot: [2, "force", "door"], help: f - t.motors > 0 };
    if (t.tool === "saw" && t.uses > (soloSaw() && !sr().open ? 2 : 0) && (treadFree() > 0 || !s.listen || loud)) return { bot: [2, "tool", "door"], help: false };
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
  const playRoom = (j: number, most = 3, needed = false) => {
    let n = 0;
    while (inside() && p.room === j && n < most) {
      tick();
      if (p.boxes <= 0) break;
      if (E.wmIn(s, j)) { wmTurn(); continue; }
      const first = (p.turnsIn[String(j)] ?? 0) === 0;
      if ((gaveUp || j === 6) && p.boxes - 1 < ahead(j)) break;
      tidy();
      watchOrder();
      const least = p.boxes - 1 - ahead(j, true), sp = p.boxes - 1 - ahead(j, first);
      if (least < 0) break;
      const [rs, rw] = reserves();
      const dj = [1, 2, 4, 5].includes(j) && !gaveUp ? doorJob(j) : null;
      const must = needed || dj !== null || keyHere(j);
      const more = !gaveUp && j !== 6 && p.boxes - 2 >= ahead(j, false);
      const got = planTurn(s, p, rs, rw, dj, more || j === 6, pc());
      if (!got) break;
      if (dj === null && got.score < (first ? FREE_T : PAID_T)) break;
      if (!must && !gaveUp && [1, 2].includes(j) && first && got.score < NEAR * E.VALUE) break;
      if (sp < 0 && !must && got.score < SWAP * E.VALUE) break;
      horn(got.plan);
      play(got.plan); n += 1;
    }
  };
  const openWay = (j: number): boolean => {
    const room = s.rooms[j]!;
    if (!inside() || p.room !== j) return false;
    if (room.door === null || E.hasKey(s, j) || s.passkeys > 0) return true;
    const dj = doorJob(j, true);
    if (dj === null && room.door.elsewhere !== null && room.door.elsewhere === room.back && p.boxes - 3 >= ahead(j, true)) {
      if (walk(room.back)) playRoom(room.back, 1, true);
      if (!inside() || !walk(j)) return false;
      if (E.hasKey(s, j) || s.passkeys > 0) return true;
    }
    if (dj === null) { tally.notes.push(`stuck at the door of room ${j}`); return false; }
    const least = to6(j) + 1 + out6() + spare - clockDue(j);
    if (p.boxes - 1 < least) { tally.notes.push(`no box left for the door of room ${j}`); return false; }
    while (inside() && E.wmIn(s, j)) wmTurn();
    if (!inside() || p.boxes - 1 < least) return false;
    if (s.passkeys > 0) return true;
    const got = planTurn(s, p, ...reserves(), dj, false, pc());
    if (!got) return false;
    play(got.plan);
    if (room.door !== null) tally.notes.push(`stuck at the door of room ${j}`);
    return room.door === null;
  };
  const errandStore = (): boolean => {
    if (p.boxes < 3 + to6(2) + r6() + out6() + spare - clockDue(2)) return false;
    if (!walk(7)) return false;
    // The errand was costed before setting out: one turn at the shelves, whatever the budget for the rooms beyond now says.
    errand = 400 * E.VALUE;
    if (inside() && p.room === 7 && p.boxes > 0) {
      tick();
      if (E.wmIn(s, 7)) wmTurn();
      else { tidy(); const got = planTurn(s, p, ...reserves(), null, false, pc()); if (got) play(got.plan); }
    }
    errand = 0;
    if (inside()) walk(2);
    return true;
  };
  const tubeAll = () => {
    if (!inside() || s.rooms[p.room]!.kind !== "landing") return;
    // A mains form is carried on to the head's desk in the back office, to be stamped there, not sent up unstamped.
    const keep = (a: Art) => a.memo === "mainsOrder" && !a.stamped && !p.entered.includes(6) && !gaveUp;
    const best = E.carried(p).filter((a) => a.tube && a.hands === 1 && !keep(a)).sort((x, y) => y.value - x.value).slice(0, E.tubeOf(s) - (p.tubed[String(p.room)] ?? 0));
    if (best.length) E.tube(s, p, best.map((a) => `#${a.id}`));
  };
  const stopValue = (r: number) => {
    const room = s.rooms[r]!, got: number[] = [];
    for (const b of E.boxesOf(room)) if (b.open) for (let i = 0; i < b.layers.length - b.searched; i++) got.push(ev(r, b.name, b.searched + i));
    for (const a of room.floor) if (a.value >= 20) got.push(a.value);
    const blind = E.liveMachines(room).some((m) => [0, 1, 2].some((c) => s.known[`${r}:${m.name}:c${c}`] === undefined));
    const charge = ((p.turnsIn[String(r)] ?? 0) === 0 ? 0 : E.CH_AGAIN) + (p.entered.includes(r) ? 0 : E.CH_ROOM);
    return got.sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0) * (blind ? 0.6 : 1) - CHARGE_COST * charge;
  };
  const bestStop = (): number | null => {
    let best: [number, number] | null = null;
    for (const r of [1, 2, 4, 5, 6, 7]) {
      const pth = E.path(p.room, r);
      let shut = false;
      for (let i = 0; i + 1 < pth.length; i++) { const a = pth[i]!, b = pth[i + 1]!; if (s.rooms[a]!.door !== null && s.rooms[a]!.exits.includes(b) && b !== 7 && !E.hasKey(s, a)) shut = true; }
      if (done.has(r) || shut) continue;
      if (p.boxes < pth.length - 1 + 1 + E.walksOut(s, r) + spare) continue;
      const val = stopValue(r) - 10 * (pth.length - 1);
      if (val >= MOP_T && (best === null || val > best[0])) best = [val, r];
    }
    return best ? best[1] : null;
  };
  const goHome = () => {
    gaveUp = true;
    while (inside()) {
      tick();
      const j = p.room;
      if (E.wmIn(s, j)) { wmTurn(); continue; }
      const stop = p.boxes > 0 ? bestStop() : null;
      if (stop !== null) { done.add(stop); if (walk(stop)) playRoom(stop, 2); continue; }
      if (E.liftsOf(s).includes(j)) break;
      const lift = E.liftWalks(s, j).find((w) => w.open);
      if (!lift || !step(lift.lift)) break;
    }
    if (inside()) {
      tubeAll();
      // Accounts: cash in a hand is the Audit clerk's. It goes on the tender, in place of the cheapest thing there if need be.
      if (s.auditCash) for (const c of p.hands.filter((a) => a.name === "petty cash")) {
        const t = p.tender, low = [...t.load].filter((a) => a.name !== "petty cash").sort((x, y) => x.value - y.value)[0];
        if (t.load.length >= t.frame && low && low.value < c.value && s.rooms[p.room]!.shelf) { E.drop(s, p, `#${low.id}`); }
        E.load(s, p, `#${c.id}`);
      }
      E.leave(s, p);
    }
    upkeep();
  };
  // ---- the visit: in by rooms 1 and 2, the clock and the tube on the second landing, 4 and 5, the back office, and out
  E.board(s, p);
  // A stamp on the shelf by the lift is taken before anything else: Lost Property in Enquiries keeps one there every night.
  for (const a of [...(s.rooms[0]!.shelf ?? [])]) if (a.name === "stamp" && E.stampsOf(p) < 2) E.offShelf(s, p, `#${a.id}`);
  let ok = true;
  for (const j of [1, 2]) {
    if (!onward() || !walk(j)) { ok = false; break; }
    playRoom(j, 2);
    if (inside() && p.room === 2 && j === 2 && wantStore()) errandStore();
    if (!openWay(j)) { ok = false; break; }
  }
  if (ok && onward() && walk(3)) {
    E.punchClock(s, p);
    tubeAll();
    for (const j of [4, 5]) {
      if (!onward() || !walk(j)) { ok = false; break; }
      playRoom(j, 2);
      if (!openWay(j)) { ok = false; break; }
    }
    if (ok && onward() && walk(6)) playRoom(6, 6);
  }
  if (inside()) goHome();
  if (m && m.out === null) { const home = sendHome(s, p, m); opts.log?.push(...home); }
  loud = false;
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
function workWhy(s: Visit, mate: Person): { plan: Plan | null; why: "out" | "passing" | "watchman" | "card" | "done" | "" } {
  const j = mate.room;
  if (mate.out !== null || mate.boxes <= 0) return { plan: null, why: "out" };
  if ((mate.turnsIn[String(j)] ?? 0) === 0 || s.rooms[j]!.kind === "landing") return { plan: null, why: "passing" };
  if (E.wmIn(s, j) || E.heldUp(s, j)) return { plan: null, why: "watchman" };
  if (mate.boxes - 1 <= E.walksOut(s, j) + 1) return { plan: null, why: "card" };
  let got: { plan: Plan; score: number } | null = null;
  try { got = planTurn(s, mate, 0, 0, null, true, { mates: [], keepSeals: true }); } catch { got = null; }
  if (!got || got.score < PAID_T || got.plan.me.every(([v]) => v === "hide" || v === "stay")) return { plan: null, why: "done" };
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
  return { me: [0, 1, 2].map((): Act => (cv ? ["hide", cv] : ["stay", null])), bot: null };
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
    hideOnly: order !== "with" && order !== "work", keepSeals: true };
  let plan: Plan;
  try { plan = planTurn(s, mate, 0, 0, null, true, pc)?.plan ?? hideAround(s, mate, covers); } catch { plan = hideAround(s, mate, covers); }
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
