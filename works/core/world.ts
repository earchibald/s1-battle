/**
 * World creation, the clock, and the services (Ctx) every system is handed. OWNED BY THE COORDINATOR.
 * DOM-free: the shell passes UI hooks in; the headless check passes none.
 */
import { engine } from "../engine/index";
import { CLASSES, KINDS } from "../engine/api";
import { EV } from "./keys";
import {
  GOODS, HOUSES_PER_STREET, LAMP_WHISTLES, NEWCOMER_WHISTLES, PEOPLE_DEFAULT, PEOPLE_SIZES, SHEET_BOXES, SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, STARTING_PURSE,
  type Crew, type Ctx, type DocketLine, type Good, type Handler, type House, type Manner, type Posting, type Resident, type StandIn, type System, type Temper, type Want, type WorksLine, type WorldState,
} from "./types";

/** An absolute whistle count across eras, for the lamp. */
export const absShift = (era: number, shift: number): number => (era - 1) * SHIFTS_PER_ERA + shift;
/** A fraction in [0, 1) from a string, for schedules that must not use a stream. */
const frac = (s: string): number => {
  // FNV leaves strings that differ only in their last character close together in the high bits, so finish with
  // murmur3's mix: without it an understudy was away for weeks on end (town3's finding).
  let h = hashStr(s);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
/** How long the hand a newcomer is put with looks in at every whistle: a fortnight from the newcomer's first press. */
export const MENTOR_WHISTLES = 42;
/**
 * The hand a newcomer is put with: the crew-mate who looks in most (keen before steady before weekly), and of those
 * the one of the freest manner. Null when the person has no crew-mate.
 */
export function pickMentor(st: WorldState): string | null {
  const mates = st.residents.filter((r) => !r.isPlayer && r.crewId === st.player.crewId);
  const temper = (r: Resident) => (r.temper === "keen" ? 0 : r.temper === "steady" ? 1 : 2);
  const manner = (r: Resident) => { const m = mannerOf(st, r.id); return m === "open" ? 0 : m === "even" ? 1 : 2; };
  return [...mates].sort((a, b) => temper(a) - temper(b) || manner(a) - manner(b) || a.id.localeCompare(b.id))[0]?.id ?? null;
}
/** Chance an understudy is away for a whole week (its lamp goes out after three days of it). */
export const AWAY_WEEK = 1 / 8;
/**
 * Does an understudy look in at this whistle? Keen: about two whistles a day. Steady: one whistle on about five days a
 * week. Weekly: one whistle on two days a week. Any of them is away for a whole week now and then.
 */
export function looksIn(st: WorldState, r: Resident, era = st.clock.era, shift = st.clock.shift): boolean {
  if (r.isPlayer || !r.temper) return false;
  // R10, a neighbour on the first day: the person's crew-mates all look in at the first whistle after the person arrives
  // (flags["you.arrived"], their first act in person), so a newcomer's street is in on day one. Goals sends one slip.
  const arrived = st.flags?.["you.arrived"];
  if (typeof arrived === "number" && r.crewId === st.player.crewId && absShift(era, shift) === arrived + 1) return true;
  // The hand the person is put with (flags["you.mentor"]) looks in at every whistle of the person's first fortnight, or
  // until the Induction card is stamped, so that there is always somebody to show the new hand round.
  if (typeof arrived === "number" && st.flags?.["you.mentor"] === r.id && !st.tutorial?.done) {
    const since = absShift(era, shift) - arrived;
    if (since >= 1 && since <= MENTOR_WHISTLES) return true;
  }
  const week = Math.floor(shift / SHIFTS_PER_WEEK), day = Math.floor(shift / SHIFTS_PER_DAY), wh = shift % SHIFTS_PER_DAY;
  const key = `${st.seed}:${r.id}:${era}`;
  if (frac(`${key}:away:${week}`) < AWAY_WEEK && week > 0) return false;
  if (r.temper === "keen") return frac(`${key}:w:${shift}`) < 0.67;
  const which = Math.floor(frac(`${key}:d:${day}`) * SHIFTS_PER_DAY);
  if (wh !== which) return false;
  if (r.temper === "steady") return frac(`${key}:on:${day}`) < 5 / 7;
  return frac(`${key}:on:${day}`) < 2 / 7;
}

/** An understudy's manner, fixed with the town: one in four gives freely, one in four is close, the rest are even. */
export function mannerOf(st: WorldState, who: string): Manner {
  const r = st.residents.find((x) => x.id === who);
  if (!r || r.isPlayer) return "even";
  const f = frac(`${st.seed}:manner:${who}`);
  return f < 0.25 ? "open" : f < 0.75 ? "even" : "close";
}

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const WHISTLES = ["06.00", "14.00", "22.00"];
export const SAVE_KEY = "the-works-prototype-v1";

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Six streets of four houses; a crew is one street. Branch 07 is the person's and Branch 19 across the way. */
const CREW_NAMES = ["Branch 07", "Branch 19", "Branch 12", "Branch 23", "Branch 31", "Branch 36"];
const STREETS = ["Gasworks Row", "Weighbridge Lane", "Tally Street", "Coke Yard", "Signal Terrace", "Slag Lane"];
const NAMES = ["mara", "ox", "len", "dot", "pim", "greta", "sol", "wren", "tab", "ida", "bram", "nell", "fitch", "ada", "col", "june", "rook", "hal", "vi", "mott", "enid", "gus", "peg"];
/** Who lives in each street, by index into NAMES; the person takes the first house of Gasworks Row. */
const STREET_NAMES: number[][] = [[0, 1, 2], [4, 12, 8, 3], [5, 6, 7, 9], [10, 11, 13, 14], [15, 16, 17, 18], [19, 20, 21, 22]];
/**
 * The order houses are let in for `?people=`: two streets fill together first, so a town of 3 has two crews, of 6 has
 * Branch 07 (the person, mara, ox) and Branch 19 (pim, fitch, tab), and of 12 has three crews of four.
 */
const LET_ORDER: [street: number, slot: number][] = [
  [0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2], [0, 3], [1, 3],
  [2, 0], [2, 1], [2, 2], [2, 3], [3, 0], [3, 1], [3, 2], [3, 3], [4, 0], [4, 1], [4, 2], [4, 3], [5, 0], [5, 1], [5, 2], [5, 3],
];
const HABITS: Resident["habit"][] = ["hauler", "keeper", "builder", "delver", "clerk", "punter"];
const TEMPERS: Temper[] = ["keen", "steady", "steady", "steady", "weekly", "weekly"];

export function newWorld(seed = 1961, playerName = "you", people: number = PEOPLE_DEFAULT): WorldState {
  const rnd = mulberry(seed);
  const n = PEOPLE_SIZES.includes(people as never) ? people : PEOPLE_DEFAULT;
  const houses: House[] = [];
  const residents: Resident[] = [];
  STREETS.forEach((street, si) => {
    for (let slot = 0; slot < HOUSES_PER_STREET; slot++) houses.push({ id: `h${si}.${slot}`, street, crewId: `crew${si}`, residentId: null });
  });
  // Habits and tempers are drawn for every house in a fixed order, so a resident is the same at every town size.
  const drawn = NAMES.map((_, k) => ({ habit: HABITS[Math.floor(rnd() * HABITS.length)]!, temper: TEMPERS[Math.floor(frac(`${seed}:temper:${k}`) * TEMPERS.length)]! }));
  for (const [si, slot] of LET_ORDER.slice(0, n)) {
    const house = houses[si * HOUSES_PER_STREET + slot]!;
    if (si === 0 && slot === 0) {
      residents.push({ id: "you", name: playerName, crewId: house.crewId, street: house.street, habit: "keeper", isPlayer: true });
      house.residentId = "you";
      continue;
    }
    const k = STREET_NAMES[si]![si === 0 ? slot - 1 : slot]!;
    if (k === undefined) continue;
    residents.push({ id: `r${k}`, name: NAMES[k]!, crewId: house.crewId, street: house.street, habit: drawn[k]!.habit, temper: drawn[k]!.temper });
    house.residentId = `r${k}`;
  }
  const crews: Crew[] = CREW_NAMES.map((name, i) => ({ id: `crew${i}`, name, branch: Number(name.split(" ")[1]), members: [] as string[], isPlayers: i === 0 }));
  for (const r of residents) crews.find((c) => c.id === r.crewId)!.members.push(r.id);
  // Four districts of three lines. Every district lacks at least one made good, so hauling between them pays.
  const DISTRICTS = ["7", "12", "17", "23"];
  const MADE: Good[][] = [["plate", "windings", "lenses"], ["windings", "cells", "toolsteel"], ["cells", "plate", "lenses"], ["plate", "windings", "toolsteel"]];
  const lines: WorksLine[] = [];
  DISTRICTS.forEach((d, di) => {
    ["A", "B", "C"].forEach((letter, li) => {
      const kind = KINDS[Math.floor(rnd() * KINDS.length)]!;
      // Gangs start between Class A and Class F; nearer districts are easier.
      const grade = CLASSES[Math.min(8, di + li)]!;
      lines.push({
        id: `${d}-${letter}`, district: d, good: MADE[di]![li]!, holder: null,
        gang: { kind, grade, name: `GANGER ${d}${letter}` },
        hearing: { day: (di * 2 + li) % 7, whistle: 1 + (li % 2) },
      });
    });
  });
  const store = Object.fromEntries(GOODS.map((g) => [g, 0])) as Record<Good, number>;
  const st: WorldState = {
    version: 1, seed, clock: { era: 1, shift: 0 },
    player: {
      id: "you", name: playerName, crewId: "crew0", credits: STARTING_PURSE, charge: 27, chargeMax: 81, chargePerShift: 27,
      store, brass: 0, punchTape: 0, articles: [], kit: [], tickets: [], bot: { name: "TIN OPENER", kind: "saw" },
    },
    residents, crews: crews.filter((c) => c.members.length > 0), houses, people: n,
    // Everyone who moves in is seen on the first morning.
    lamps: Object.fromEntries(residents.map((r) => [r.id, 0])),
    sheets: {},
    // Every understudy moves in with a newcomer's purse, as the person does, and an empty store.
    purses: Object.fromEntries(residents.filter((r) => !r.isPlayer).map((r) => [r.id, STARTING_PURSE])),
    stores: {},
    town: { name: "Gatehouse", chest: 4000, streets: STREETS },
    mods: [], flags: {}, notices: [], register: [], counts: {}, lines, fixtures: [], strays: [], places: {}, tutorial: { step: 0, done: false },
  };
  // Personnel puts the new hand with one crew-mate for their first days (the handbook system reads the flag).
  const mentor = pickMentor(st);
  if (mentor) st.flags["you.mentor"] = mentor;
  return st;
}

export interface Hooks { go?(place: string, sub?: string): void; redraw?(): void; save?(): void }

export class World {
  state: WorldState;
  systems: System[] = [];
  ctx: Ctx;
  private handlers = new Map<string, Handler[]>();
  /** True while a whistle is being settled: the person is not acting, so their lamp is not lit by anything done then. */
  settling = false;
  private streams = new Map<string, () => number>();

  constructor(state: WorldState, hooks: Hooks = {}) {
    this.state = state;
    const self = this;
    const week = (s = self.state.clock.shift) => Math.floor(s / SHIFTS_PER_WEEK) + 1;
    const day = (s = self.state.clock.shift) => Math.floor((s % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY);
    const whistle = (s = self.state.clock.shift) => s % SHIFTS_PER_DAY;
    this.ctx = {
      get state() { return self.state; },
      engine,
      place<T>(id: string, init: () => T): T {
        if (self.state.places[id] === undefined) self.state.places[id] = init();
        return self.state.places[id] as T;
      },
      rng(tag: string) {
        const key = `${self.state.clock.era}:${self.state.clock.shift}:${tag}`;
        let s = self.streams.get(key);
        if (!s) { s = mulberry(hashStr(`${self.state.seed}:${key}`)); self.streams.set(key, s); }
        return s;
      },
      seedFor(tag: string) {
        return hashStr(`${self.state.seed}:${self.state.clock.era}:${self.state.clock.shift}:${tag}`) % 1_000_000;
      },
      spendCharge(n, _why) {
        if (!(n >= 0)) return false;
        if (self.state.player.charge < n) return false;
        self.state.player.charge -= n;
        if (n > 0) self.ctx.seen("you");
        return true;
      },
      addCredits(n, _why) { if (n > 0) self.state.player.credits += Math.round(n); },
      spendCredits(n, _why) {
        if (!(n >= 0)) return false;
        if (self.state.player.credits < n) return false;
        self.state.player.credits -= Math.round(n);
        if (n > 0) self.ctx.seen("you");
        return true;
      },
      addGoods(g, n) { if (n > 0) self.state.player.store[g] = (self.state.player.store[g] ?? 0) + Math.floor(n); },
      takeGoods(g, n) {
        if (!(n >= 0) || Math.floor(n) !== n) return false;
        if ((self.state.player.store[g] ?? 0) < n) return false;
        self.state.player.store[g] -= n;
        if (n > 0) self.ctx.seen("you");
        return true;
      },
      purse(who) {
        if (who === "you") return self.state.player.credits;
        return self.ctx.resident(who) ? (self.state.purses ??= {})[who] ?? 0 : 0;
      },
      credit(who, n, why) {
        if (who === "you") { self.ctx.addCredits(n, why); return; }
        if (!(n > 0) || !self.ctx.resident(who)) return;
        const p = (self.state.purses ??= {});
        p[who] = (p[who] ?? 0) + Math.round(n);
      },
      debit(who, n, why) {
        if (who === "you") return self.ctx.spendCredits(n, why);
        if (!(n >= 0) || !self.ctx.resident(who)) return false;
        const p = (self.state.purses ??= {});
        if ((p[who] ?? 0) < n) return false;
        p[who] = (p[who] ?? 0) - Math.round(n);
        return true;
      },
      held(who, g) {
        if (who === "you") return self.state.player.store[g] ?? 0;
        return self.state.stores?.[who]?.[g] ?? 0;
      },
      stock(who, g, n) {
        if (who === "you") { self.ctx.addGoods(g, n); return; }
        if (!(n > 0) || !self.ctx.resident(who)) return;
        const s = ((self.state.stores ??= {})[who] ??= {});
        s[g] = (s[g] ?? 0) + Math.floor(n);
      },
      unstock(who, g, n) {
        if (who === "you") return self.ctx.takeGoods(g, n);
        if (!(n >= 0) || Math.floor(n) !== n) return false;
        const s = self.state.stores?.[who];
        if ((s?.[g] ?? 0) < n) return false;
        s![g] = (s![g] ?? 0) - n;
        return true;
      },
      notice(text, opts = {}) {
        self.state.notices.push({ shift: self.state.clock.shift, text, kind: "report", ...opts });
        if (self.state.notices.length > 400) self.state.notices.splice(0, self.state.notices.length - 400);
      },
      enter(what, who, opts = {}) {
        const same = self.state.register.filter((e) => e.what === what && e.era === self.state.clock.era && !e.record);
        if (!opts.record && same.length >= 3) return;
        const rank = opts.record ? undefined : ((same.length + 1) as 1 | 2 | 3);
        self.state.register.push({ shift: self.state.clock.shift, era: self.state.clock.era, what, who, rank, ...opts });
      },
      count(deed, residentId) {
        const list = (self.state.counts[deed] ??= []);
        if (!list.includes(residentId)) {
          list.push(residentId);
          // A count's tenth and half are of the lamps lit, not of the houses.
          const n = list.length, town = Math.max(1, self.ctx.lampsLit().length);
          for (const [label, need] of [["first", 1], ["tenth", Math.max(2, Math.ceil(town / 10))], ["half", Math.ceil(town / 2)]] as const) {
            if (n === need) self.ctx.emit(EV.countCrossed, { deed, n, share: label, who: residentId });
          }
        }
        return list.length;
      },
      emit(event, payload) {
        for (const h of self.handlers.get(event) ?? []) {
          try { h(payload, self.ctx); } catch (e) { console.error(`handler for ${event} failed`, e); }
        }
      },
      on(event, h) {
        const list = self.handlers.get(event) ?? [];
        list.push(h);
        self.handlers.set(event, list);
      },
      mod(key, fallback) {
        const live = self.state.mods.filter((m) => m.key === key);
        const additive = fallback === 0;
        if (!live.length) return fallback ?? 1;
        return additive ? live.reduce((a, m) => a + m.value, 0) : live.reduce((a, m) => a * m.value, 1);
      },
      setMod(key, value, cause, untilShift) {
        self.state.mods = self.state.mods.filter((m) => !(m.key === key && m.cause === cause));
        self.state.mods.push({ key, value, cause, untilShift });
      },
      clearMod(key, cause) {
        self.state.mods = self.state.mods.filter((m) => !(m.key === key && (cause === undefined || m.cause === cause)));
      },
      seen(who) {
        // A lamp is lit by an act in person: nothing done for the person while a whistle is settled lights theirs.
        if (who === "you" && self.settling) return;
        if (!self.state.residents.some((r) => r.id === who)) return;
        const at = absShift(self.state.clock.era, self.state.clock.shift);
        (self.state.lamps ??= {})[who] = at;
        // The person's first act in person starts their first days (ctx.newcomer).
        if (who === "you" && typeof self.state.flags["you.arrived"] !== "number") self.state.flags["you.arrived"] = at;
      },
      newcomer() {
        const a = self.state.flags["you.arrived"];
        return typeof a !== "number" || absShift(self.state.clock.era, self.state.clock.shift) - a < NEWCOMER_WHISTLES;
      },
      pinOf(who) {
        const p = self.state.flags[`pin.${who}`];
        return typeof p === "string" && p ? p : null;
      },
      lampLit(who) {
        const at = self.state.lamps?.[who];
        return at !== undefined && absShift(self.state.clock.era, self.state.clock.shift) - at < LAMP_WHISTLES;
      },
      lampsLit() { return self.state.residents.filter((r) => self.ctx.lampLit(r.id)).map((r) => r.id); },
      lastSeen(who) {
        const at = self.state.lamps?.[who];
        if (at === undefined) return null;
        return { era: Math.floor(at / SHIFTS_PER_ERA) + 1, shift: at % SHIFTS_PER_ERA };
      },
      present(who) {
        const r = self.state.residents.find((x) => x.id === who);
        return !!r && looksIn(self.state, r);
      },
      willLookIn(who, at) {
        const r = self.state.residents.find((x) => x.id === who);
        if (!r || !(at >= 0)) return false;
        return looksIn(self.state, r, Math.floor(at / SHIFTS_PER_ERA) + 1, at % SHIFTS_PER_ERA);
      },
      did(by, forWho, weight, what) {
        if (by === forWho || !Number.isFinite(weight) || weight === 0) return;
        if (!self.ctx.resident(by) || !self.ctx.resident(forWho)) return;
        const b = ((self.state.between ??= {})[`${by}>${forWho}`] ??= { n: 0, why: [] });
        b.n = Math.round((b.n + weight) * 100) / 100;
        b.why.unshift({ t: what, w: weight, at: self.ctx.now() });
        if (b.why.length > 4) b.why.length = 4;
      },
      regard(of, toward) {
        if (of === toward) return 0;
        const a = self.ctx.resident(of), b = self.ctx.resident(toward);
        if (!a || !b) return 0;
        const got = self.state.between?.[`${toward}>${of}`]?.n ?? 0, gave = self.state.between?.[`${of}>${toward}`]?.n ?? 0;
        // Warmed by what was done for them (to a limit), cooled by a slight, and cooled a little when they have given
        // a good deal more than they have had back.
        const owed = Math.max(0, Math.min(3, (gave - Math.max(0, got)) / 2 - 1));
        // The hand a newcomer is put with stands well with them from the first day, until the Induction card is stamped.
        const put = toward === "you" && self.state.flags["you.mentor"] === of && !self.state.tutorial?.done ? 3 : 0;
        const r = (a.crewId === b.crewId ? 2 : 0) + put + Math.max(-4, Math.min(6, got)) - owed;
        return Math.round(Math.max(-3, Math.min(8, r)) * 100) / 100;
      },
      manner(who) { return mannerOf(self.state, who); },
      lean(p, of, toward) {
        if (!(p > 0)) return 0;
        const m = mannerOf(self.state, of);
        const x = p * (1 + 0.15 * self.ctx.regard(of, toward)) * (m === "open" ? 1.2 : m === "close" ? 0.8 : 1);
        return Math.max(0.03, Math.min(0.97, x));
      },
      betweenWhy(by, forWho) { return self.state.between?.[`${by}>${forWho}`]?.why ?? []; },
      now() { return absShift(self.state.clock.era, self.state.clock.shift); },
      boxes() { const n = self.ctx.now(); return Array.from({ length: SHEET_BOXES }, (_, i) => n + 1 + i); },
      posting(who, at) { return self.state.sheets?.[who]?.[String(at)] ?? null; },
      post(who, at, p, opts = {}) {
        if (!self.state.residents.some((r) => r.id === who)) return { ok: false, why: "No such resident." };
        if (!self.ctx.boxes().includes(at)) return { ok: false, why: "That whistle is not on the sheet." };
        const sheet = ((self.state.sheets ??= {})[who] ??= {});
        const had = sheet[String(at)];
        if (had && !opts.force) return { ok: false, why: `The box is taken: ${had.label}. A machine does one job a shift.` };
        sheet[String(at)] = p;
        if (who === "you") self.ctx.seen("you");
        return { ok: true, ...(had ? { displaced: had } : {}) };
      },
      unpost(who, at) { const sheet = self.state.sheets?.[who]; if (sheet) delete sheet[String(at)]; },
      postingsAt(at, by) {
        const out: { who: string; p: Posting }[] = [];
        for (const r of self.state.residents) { const p = self.state.sheets?.[r.id]?.[String(at)]; if (p && (!by || p.by === by)) out.push({ who: r.id, p }); }
        return out;
      },
      resident(id) { return self.state.residents.find((r) => r.id === id); },
      crew(id) { return self.state.crews.find((c) => c.id === id); },
      when(s = self.state.clock.shift) { return `Era ${self.state.clock.era}, Week ${week(s)}, ${DAYS[day(s)]} ${WHISTLES[whistle(s)]}`; },
      week, day, whistle,
      docket() { return self.docket(); },
      wants(who) { return self.wants(who); },
      systems() { return self.systems.map((x) => ({ id: x.id, title: x.title, blurb: x.blurb, nav: x.nav })); },
      // Going to a place is not a press that changes anything: it does not light the lamp.
      go(place, sub) { hooks.go?.(place, sub); },
      redraw() { hooks.redraw?.(); },
      save() { hooks.save?.(); },
      headless: !hooks.redraw,
    };
  }

  use(systems: System[]): this {
    this.systems = [...systems].sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    for (const s of this.systems) {
      try { s.init?.(this.ctx); } catch (e) { console.error(`init of ${s.id} failed`, e); }
    }
    return this;
  }

  /**
   * Move the town on `n` whistles with nobody at the page, the person's house worked as `as` says (see StandIn). This is
   * how a test jumps ahead and how whistles missed under the real clock are sounded. Returns the whistles sounded.
   */
  advance(n: number, as: StandIn = "away"): number {
    let done = 0;
    for (; done < n; done++) { this.standIn(as); this.soundWhistle(); }
    return done;
  }
  /** What the person's house does before one whistle they are not there for. */
  standIn(as: StandIn): void {
    if (as === "away") return;
    this.ctx.seen("you");
    if (as !== "sheet") return;
    for (const s of this.systems) {
      try { s.standIn?.(this.ctx); } catch (e) { console.error(`standIn of ${s.id} failed`, e); }
    }
  }

  /** Advance one shift. */
  soundWhistle(): void {
    this.settling = true;
    try { this.settleWhistle(); } finally { this.settling = false; }
  }
  private settleWhistle(): void {
    const st = this.state;
    st.clock.shift += 1;
    this.streams.clear();
    if (st.clock.shift >= SHIFTS_PER_ERA) {
      this.ctx.notice(`The Audit closes Era ${st.clock.era}. Balances are cleared.`, { kind: "hooter", cause: "The Company" });
      this.ctx.emit(EV.audit, { era: st.clock.era });
      // Articles are kept through the Audit as things on the mantelpiece, not as credits held over: none is sold again.
      for (const a of st.player.articles) a.kept ??= st.clock.era;
      st.clock.era += 1;
      st.clock.shift = 0;
      st.player.credits = STARTING_PURSE;
      for (const g of GOODS) st.player.store[g] = 0;
      // Every understudy's purse and store are cleared as the person's are.
      st.purses = Object.fromEntries(st.residents.filter((r) => !r.isPlayer).map((r) => [r.id, STARTING_PURSE]));
      st.stores = {};
      st.counts = {};
      // The Register keeps this era and the two before it.
      st.register = st.register.filter((e) => e.era >= st.clock.era - 2);
    }
    st.mods = st.mods.filter((m) => m.untilShift === undefined || m.untilShift > st.clock.shift);
    st.player.charge = Math.min(st.player.chargeMax, st.player.charge + st.player.chargePerShift);
    // The understudies who look in at this whistle are seen before any place acts for them.
    for (const r of st.residents) if (looksIn(st, r)) this.ctx.seen(r.id);
    if (st.clock.shift % SHIFTS_PER_WEEK === 0) {
      // What lies between two residents fades by a fifth each Monday; the last deeds stay on the card.
      for (const b of Object.values(st.between ?? {})) b.n = Math.round(b.n * 80) / 100;
      this.ctx.emit(EV.monday, { week: this.ctx.week() });
    }
    for (const s of this.systems) {
      try { s.onWhistle?.(this.ctx); } catch (e) { console.error(`onWhistle of ${s.id} failed`, e); }
    }
    this.ctx.emit(EV.whistle, { shift: st.clock.shift });
    // Boxes whose whistle has been settled are cleared from the sheets.
    const now = this.ctx.now();
    for (const sheet of Object.values(st.sheets ?? {})) for (const k of Object.keys(sheet)) if (Number(k) <= now) delete sheet[k];
  }

  private inDocket = false;
  docket(): DocketLine[] {
    if (this.inDocket) return [];
    this.inDocket = true;
    const out: DocketLine[] = [];
    try {
      for (const s of this.systems) {
        try { for (const l of s.docket?.(this.ctx) ?? []) out.push({ ...l, from: l.from ?? s.id }); } catch (e) { console.error(`docket of ${s.id} failed`, e); }
      }
    } finally { this.inDocket = false; }
    return out;
  }

  private inWants = false;
  wants(who: string): Want[] {
    if (this.inWants) return [];
    this.inWants = true;
    const out: Want[] = [];
    try {
      for (const s of this.systems) {
        try { for (const w of s.wants?.(this.ctx, who) ?? []) out.push(w); } catch (e) { console.error(`wants of ${s.id} failed`, e); }
      }
    } finally { this.inWants = false; }
    return out;
  }
}
