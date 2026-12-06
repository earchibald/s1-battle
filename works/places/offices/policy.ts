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
};
const WING: Record<number, number> = { 0: 1, 1: 1, 2: 1, 7: 1, 3: 1, 4: 1.5, 5: 1.5, 6: 2 };
const GUARD = 20, HOLD = 2, TAKE = 60, FEED = 40, ARRIVE = 60, READ_MORE = 0.4, KNOCK = 120, FREE_T = 8, PAID_T = 32, UNDER_TORCH = 5;
const SWAP = 170, NEAR = 110, WATCH = 2, MOP_T = 30, CHARGE_COST = 27;

interface MInfo { name: string; kind: string; push: number; dist: Record<number, number>[]; known: boolean }
interface PP { spot: number; cap: number; held: number; paper: boolean; stamps: number; cards: number; pockets: number; incov: string | null; risk: [number, number] | null }
interface St {
  open: Record<string, boolean>; left: Record<string, number>; stamped: Record<string, boolean>; sigs: Record<string, string[]>; clock: boolean;
  taken: string[]; read: string[]; prog: Record<string, number>; gone: string[]; score: number; cov: string[]; guard: BotAct | null; pp: PP; rel: Record<string, number>;
}
type PAct = ["idle" | Act[0], string | null];
interface BoxInfo { spot: number; left: number; evs: number[]; mode: "open" | "seal" | "brute" | null; wants: string[]; wage: number }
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
    const dist = [0, 1, 2].map((c) => {
      const k = s.known[`${idx}:${m.name}:c${c}`];
      let d: Record<number, number> = {};
      if (k === undefined) {
        known = false;
        const pr = PRIOR[`${room.kind}:${m.name}`] ?? [0];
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
    return { name: m.name, kind: m.kind, push: m.push, dist, known };
  });
}
/** [stamps needed, can this person finish the seal with `spare` stamps] */
function sealNeed(s: Visit, idx: number, bx: Box, p: Person, spare: number): [number, boolean] {
  if (bx.open) return [0, true];
  let need = bx.wants.includes("stamp") && !bx.stamped ? 1 : 0;
  if (bx.wants.includes("two")) {
    const short = 2 - bx.sigs.length - (bx.sigs.includes(p.name) ? 0 : 1);
    // A seal for two callers takes no counter-stamp: a second name on tonight's docket, or nothing.
    if (short > 1 || (short === 1 && (bx.sigs.includes("a counter-stamp") || bx.pair))) return [9, false];
    need += Math.max(0, short);
  }
  if (bx.wants.includes("clock") && E.clockOf(s.rooms[idx]!) === null) return [9, false];
  return [need, need <= spare];
}

/** A turn for one person: the best three acts by what they look worth, and a job for the tender. */
export function planTurn(s: Visit, p: Person, reserveStamps = 0, reserveSaw = 0, doorJob: DoorJob = null, more = false): { plan: Plan; score: number } | null {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length, t = p.tender;
  const ms = machinesInfo(s, idx);
  const torch = E.wmIn(s, idx) ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  if (torch && !s.book) return null;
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
      const ok = sealNeed(s, idx, b, p, spare)[1];
      mode = ok ? "seal" : null;
      if (!ok && busy === null) {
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
    boxes[b.name] = { spot: b.spot, left, evs, mode, wants: b.wants, wage: mode === "seal" ? b.wage : 0 };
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
  for (const th of room.things) if (th.t === "read" && !th.read && workLeft > 1 && ms.some((m) => m.name === th.of && !m.known)) acts.push(["read", th.name]);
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
      if (v.wants.includes("two") && !sg.includes("a counter-stamp")) n += Math.max(0, 2 - sg.length - (sg.includes(p.name) ? 0 : 1));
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
    st.open[b] = true; st.score += v.wage * (st.rel[b] ?? 1);
  };
  const apply = (st: St, act: PAct, c: number): Act | null => {
    const pp = st.pp, [verb, tg] = act;
    const again = pp.risk ?? [-1, 0];
    pp.risk = null;
    if (verb === "help") return act as Act;
    if (verb === "idle") {
      if (pp.incov && !st.cov.includes(pp.incov)) { st.cov.push(pp.incov); return ["hide", pp.incov]; }
      const risk = (sp: number) => {
        let pk = 1;
        for (const [m, pb] of danger(st, c, sp, true)) if (m.kind === "knock" || (m.kind === "take" && pp.paper)) pk *= 1 - pb;
        return (1 - pk) * knockCost(pp) * kn + (torch && torch[c] === sp ? 1e5 : 0);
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
      if (pp.cards <= 0 || st.gone.includes(tg!)) return null;
      const d = Object.entries(m.dist[noisy && c > 0 ? c - 1 : c]!).sort((a, b) => b[1] - a[1])[0]!;
      if (d[1] < 0.99) return null;
      sp = Number(d[0]);
    } else if (verb === "memo") sp = spotOfThing["director's desk"]!;
    else sp = spotOfThing[tg!]!;
    if (torch && torch[c] === sp) return null;
    let ok = 1, safe = 1;
    for (const [m, pb] of danger(st, c, sp, true)) {
      const bad = m.kind === "knock" || (m.kind === "shut" && ["search", "stamp", "sign", "memo"].includes(verb)) || (m.kind === "take" && pp.paper);
      if (!bad) continue;
      if (pb >= 0.99) {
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
      if (st.read.includes(tg!)) return null;
      st.read.push(tg!); st.score += readVal * ok;
    } else if (verb === "operate") {
      if (st.clock || !clockNeeded) return null;
      st.clock = true; st.prog.strongroom = (st.prog.strongroom ?? 0) + 1; st.rel.strongroom = (st.rel.strongroom ?? 1) * ok;
      for (const b of Object.keys(boxes)) checkOpen(st, b);
    } else if (verb === "stamp") {
      const v = boxes[tg!]!;
      if (pp.stamps <= 0 || st.open[tg!]) return null;
      if (v.wants.includes("stamp") && !st.stamped[tg!]) st.stamped[tg!] = true;
      else if (v.wants.includes("two") && st.sigs[tg!]!.length < 2 && !st.sigs[tg!]!.includes("a counter-stamp")) {
        if (!st.sigs[tg!]!.includes(p.name)) return null;       // a signature is free; keep the stamp
        st.sigs[tg!]!.push("a counter-stamp");
      } else return null;
      pp.stamps -= 1; st.prog[tg!] = (st.prog[tg!] ?? 0) + 1; st.rel[tg!] = (st.rel[tg!] ?? 1) * ok; checkOpen(st, tg!);
    } else if (verb === "sign") {
      if (st.open[tg!] || st.sigs[tg!]!.includes(p.name) || st.sigs[tg!]!.length >= 2) return null;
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
    } else if (verb === "feed") { pp.cards -= 1; st.gone.push(tg!); st.score += FEED; }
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
  const solve = (): { st: St; out: Act[] } | null => {
    let best: { sc: number; seq: Act[]; st: St } | null = null;
    const opts: PAct[] = [...acts, ["idle", null]];
    const rec = (c: number, st: St, seq: Act[]) => {
      if (c === 3) { const sc = finish(st); if (!best || sc > best.sc + 1e-9) best = { sc, seq: [...seq], st }; return; }
      for (const b of opens[c] ?? []) st.open[b] = true;
      st.cov = [];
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

/**
 * What the careful caller would do with this turn, for the planner's suggestions. `worth` is false when the turn would be
 * spent standing or hiding, or when what is in reach falls under what the scripted visitor asks of a box.
 */
export function advise(s: Visit, p: Person): { plan: Plan; worth: boolean } | null {
  // Where a machine's round is not known (nothing posted on the first floor, or a noise put it out of step), reading its record is worth more.
  const blind = E.liveMachines(s.rooms[p.room]!).some((m) => [0, 1, 2].some((c) => s.known[`${p.room}:${m.name}:c${c}`] === undefined));
  const got = planTurn(s, p, 0, 0, null, blind);
  if (!got) return null;
  const first = (p.turnsIn[String(p.room)] ?? 0) === 0;
  const idle = got.plan.me.every(([v]) => v === "hide" || v === "stay");
  return { plan: got.plan, worth: !idle && got.score >= (first ? FREE_T : PAID_T) };
}

export interface Tally { turns: number; knocks: number; forced: number; idleHides: number; notes: string[] }

/** One scripted visit by the person named, from the lift landing to a lift. Plays the model directly; charges nothing outside it. */
export function scriptedVisit(s: Visit, name: string, opts: { spare?: number; store?: "auto" | "never"; greedy?: boolean; log?: string[] } = {}): Tally {
  // A greedy caller keeps no box in hand for the walk out and none for the watchman: every box is a turn.
  const p = E.P(s, name), spare = opts.spare ?? (opts.greedy ? 0 : 1), watch = opts.greedy ? 0 : WATCH, store = opts.store ?? "auto";
  const out6 = () => E.walksOut(s, 6);
  const tally: Tally = { turns: 0, knocks: 0, forced: 0, idleHides: 0, notes: [] };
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
  const stampWay = (extra = 0) => sealNeed(s, 6, sr(), p, E.stampsOf(p) + extra)[1];
  const reserves = (): [number, number] => {
    if (sr().open || p.room === 6 || gaveUp) return [0, 0];
    const cuts = Math.max(0, (sr().brute.cut ?? 0) - sr().cuts);
    if (soloSaw()) return [0, cuts];
    const need = sealNeed(s, 6, sr(), p, 99)[0];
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
    const out = E.resolve(s, { [name]: plan });
    opts.log?.push(`TURN in room ${p.room}, ${p.boxes} boxes: ${JSON.stringify(plan)}`, ...out);
    tally.turns += 1; tally.knocks += s.stats.knocks - before;
  };
  const hide = (lift = false) => {
    const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
    const torch = s.book ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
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
    const strongSoon = sr().open || sealNeed(s, 6, sr(), p, E.stampsOf(p))[1] || (p.tender.tool === "saw" && p.tender.uses > 0 && (sr().brute.cut ?? 9) - sr().cuts <= 1);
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
    if (s.book && !stuck && room.kind !== "landing") {
      tidy();
      const first = (p.turnsIn[String(j)] ?? 0) === 0;
      got = planTurn(s, p, ...reserves());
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
    const on = s.rooms[idx]!.exits.includes(nxt);
    let d = E.go(s, [name], on ? nxt : "back");
    if (!d.ok && d.text[0]!.startsWith("The far door")) { if (s.passkeys > 0) d = E.go(s, [name], nxt, true); else return false; }
    opts.log?.push(`WALK, ${p.boxes} boxes:`, ...d.text);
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
      const least = p.boxes - 1 - ahead(j, true), sp = p.boxes - 1 - ahead(j, first);
      if (least < 0) break;
      const [rs, rw] = reserves();
      const dj = [1, 2, 4, 5].includes(j) && !gaveUp ? doorJob(j) : null;
      const must = needed || dj !== null || keyHere(j);
      const more = !gaveUp && j !== 6 && p.boxes - 2 >= ahead(j, false);
      const got = planTurn(s, p, rs, rw, dj, more || j === 6);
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
    const got = planTurn(s, p, ...reserves(), dj);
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
      else { tidy(); const got = planTurn(s, p, ...reserves()); if (got) play(got.plan); }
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
  loud = false;
  return tally;
}
