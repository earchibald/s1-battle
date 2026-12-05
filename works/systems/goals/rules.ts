/**
 * Goals: the docket, the Shift Report, the personal ambition, the Induction card, stamps and the Register.
 * DOM-free. Everything here runs under Node (scripts/works-goals-check.ts drives it through a real World).
 */
import { EV } from "../../core/keys";
import {
  GOODS, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, WEEKS_PER_ERA,
  type Ctx, type DocketLine, type Notice, type Resident, type WorldState,
} from "../../core/types";
// The one thing taken from the kit: toast, which returns at once when there is no page.
import { toast } from "../../ui/kit";

export const STAMPS = ["NOTED", "OBLIGED", "COMMENDED"] as const;
export type Stamp = (typeof STAMPS)[number];
/** Where a line of the Shift Report goes. Hooters lead, then yours, your crew's, the town's, the Company's. */
export type Group = "hooter" | "yours" | "crew" | "town" | "company";
export const GROUP_ORDER: Group[] = ["hooter", "yours", "crew", "town", "company"];

export interface ReportItem {
  /** Text, cause (as printed), place, kind. */
  t: string; c: string; p?: string; k?: string;
  g: Group;
  /** Stable key for stamping: era.shift.hash(text). */
  key: string;
  /** Resident id when a resident other than the player caused it (it can then be stamped). */
  who?: string;
}
export interface Snap { credits: number; brass: number; tape: number; crates: number; charge: number }
export interface Report { era: number; shift: number; items: ReportItem[]; prev: Snap; now: Snap; stampedBack?: boolean }

export interface AmbState {
  era: number;
  /** Ids offered this era, in order. */
  offered: string[];
  pick: string | null;
  /** Ids kept (finished) this era. */
  kept: string[];
  /** Absolute shift the current pick was taken. */
  started: number;
  /** Steps done on the current pick; never goes down. */
  stepsDone: number;
  n: Record<string, number>;
  sets: Record<string, string[]>;
}
export interface CameIn { era: number; shift: number; who: string; stamp: Stamp; text: string }
export interface GoalsSlice {
  v: 1;
  marker: { len: number; shift: number; text: string } | null;
  snap: Snap | null;
  reports: Report[];
  amb: AmbState;
  /** Induction row id -> absolute shift it was done (and paid). */
  ind: Record<string, number>;
  inducted: boolean;
  /** Notice key -> stamps you put on it. */
  stamps: Record<string, Stamp[]>;
  /** Resident id -> times you stamped them (they are likelier to stamp you back). */
  stampedBy: Record<string, number>;
  cameIn: CameIn[];
  /** Docket lines seen at the last visit, for the marks, and the absolute shift of that visit. */
  seen: string[];
  seenAt: number;
  demo?: boolean;
}

// ---------------------------------------------------------------------------------------------------------------
// Small helpers

export function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export const absShift = (st: WorldState, era = st.clock.era, shift = st.clock.shift) => (era - 1) * SHIFTS_PER_ERA + shift;
export const isYou = (st: WorldState, who: unknown) => who === "you" || (typeof who === "string" && who === st.player.name);

// ---------------------------------------------------------------------------------------------------------------
// The player's name. A new hand is "you" on the books until the letter of engagement is signed; the id stays "you".

export const SIGN_MAX = 12;
const SIGN_NAMES = ["kit", "joss", "alba", "ned", "wyn"];
/** Words a notice or a cause may open with: signed as a name they would file other people's news under YOURS. */
const SIGN_TAKEN = ["you", "your", "yours", "the", "a", "an", "no", "none", "nobody", "town", "company", "chest", "crew", "gang", "line", "level", "mains", "lot"];
export const isSigned = (st: WorldState) => st.player.name !== "you";
/** What a typed name is cut down to: letters only, lower case like every other resident, twelve at most. */
export function cleanName(raw: string): string { return raw.toLowerCase().replace(/[^a-z]/g, "").slice(0, SIGN_MAX); }
/** The name already written on the dotted line: one of a short list, picked by the town's seed. */
export function suggestedName(st: WorldState): string {
  const free = SIGN_NAMES.filter((n) => !st.residents.some((r) => r.id !== "you" && r.name === n));
  return free[Math.abs(Math.floor(st.seed)) % Math.max(1, free.length)] ?? "kit";
}
/** Why a name cannot be signed, or null when it can. */
export function nameFault(st: WorldState, name: string): string | null {
  if (!name) return "Sign with a name of one to twelve letters.";
  if (SIGN_TAKEN.includes(name)) return `The Company cannot file a hand under "${name}". Sign another name.`;
  if (st.residents.some((r) => r.id !== "you" && r.name.toLowerCase() === name)) return `There is a ${name} on the books of ${st.town.name} already. Sign another name.`;
  return null;
}
/** Sign the letter: the name goes on the player's record and on the resident whose id is "you". Once only. */
export function signLetter(ctx: Ctx, raw: string): string | null {
  const st = ctx.state;
  if (isSigned(st)) return `The letter is signed: ${st.player.name}.`;
  const name = cleanName(raw);
  const fault = nameFault(st, name);
  if (fault) return fault;
  st.player.name = name;
  const me = st.residents.find((r) => r.id === "you");
  if (me) me.name = name;
  return null;
}
/**
 * A notice about the player's own deed, as it is read back to them: "kit filed a claim" reads "You filed a claim" and
 * "kit's Induction card" reads "Your Induction card". Only a past tense is turned ("kit raises a charter" is left).
 */
const PAST = /^(\w+ed|came|kept|took|threw|met|put|gave|rode|rang|held|made|drew|stood|beat|sent|paid|bought|got|ran|sold|won|lost|went|brought|hit|cut|left|lit|rose|saw|found|broke|wore|were|have)$/;
const WERE: Record<string, string> = { was: "were", has: "have" };
export function toYou(st: WorldState, text: string): string {
  let out = text.replace(/(^|[.:] )you /g, "$1You ");
  if (!isSigned(st)) return out;
  const n = st.player.name.replace(/[^a-z]/gi, "");
  if (!n) return out;
  out = out.replace(new RegExp(`(^|[.:] )${n}'s `, "g"), "$1Your ");
  return out.replace(new RegExp(`(^|[.:] )${n} (\\w+)`, "g"), (all: string, lead: string, verb: string) => {
    const v = WERE[verb] ?? verb;
    return PAST.test(v) ? `${lead}You ${v}` : all;
  });
}
/** A name from the Register or a list as a reader sees it: an entry made before the letter was signed says "you". */
export function shownWho(st: WorldState, who: string): string {
  return isSigned(st) ? who.replace(/\byou\b/g, st.player.name) : who;
}
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WHISTLE_AT = ["06.00", "14.00", "22.00"];
/** "Tue 14.00" for a shift in the current era. */
export function shortWhen(shift: number): string {
  const d = Math.floor((shift % SHIFTS_PER_WEEK) / 3), w = shift % 3;
  return `${DAY_SHORT[d]} ${WHISTLE_AT[w]}`;
}
/** "Week 3, Tue 14.00" */
export function weekWhen(shift: number): string { return `Week ${Math.floor(shift / SHIFTS_PER_WEEK) + 1}, ${shortWhen(shift)}`; }
/** "Tue 14.00" for a shift in the week now running; "Mon 14.00, Week 2" for one in another, so that next Monday is not read as today. */
export function whenFrom(st: WorldState, shift: number): string {
  const wk = Math.floor(shift / SHIFTS_PER_WEEK);
  return wk === Math.floor(st.clock.shift / SHIFTS_PER_WEEK) ? shortWhen(shift) : `${shortWhen(shift)}, Week ${wk + 1}`;
}
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
export function crates(st: WorldState): number { return GOODS.reduce((a, g) => a + (st.player.store[g] ?? 0), 0); }
function snap(st: WorldState): Snap {
  return { credits: st.player.credits, brass: st.player.brass, tape: st.player.punchTape, crates: crates(st), charge: st.player.charge };
}

export function newSlice(st: WorldState): GoalsSlice {
  const last = st.notices[st.notices.length - 1];
  return {
    v: 1,
    marker: last ? { len: st.notices.length, shift: last.shift, text: last.text } : { len: 0, shift: 0, text: "" },
    snap: snap(st),
    reports: [],
    amb: freshAmb(st),
    ind: {}, inducted: false, stamps: {}, stampedBy: {}, cameIn: [], seen: [], seenAt: -1,
  };
}
export function slice(ctx: Ctx): GoalsSlice {
  const s = ctx.place<GoalsSlice>("goals", () => newSlice(ctx.state));
  // A slice from the stub ({}) or an older shape: fill in what is missing.
  if (s.v !== 1) Object.assign(s, newSlice(ctx.state));
  return s;
}

// ---------------------------------------------------------------------------------------------------------------
// Notices, dated by era (a Notice carries only its shift, which restarts at each Audit)

export interface Dated { n: Notice; era: number; idx: number; age: number }
/** Notices newest first, each with the era it was posted in and its age in shifts. */
export function dated(st: WorldState, limit = Infinity): Dated[] {
  const out: Dated[] = [];
  let era = st.clock.era, prev = Infinity;
  for (let i = st.notices.length - 1; i >= 0 && out.length < limit; i--) {
    const n = st.notices[i]!;
    if (n.shift > prev) era -= 1;
    prev = n.shift;
    out.push({ n, era, idx: i, age: (st.clock.era - era) * SHIFTS_PER_ERA + st.clock.shift - n.shift });
  }
  return out;
}
export const noticeKey = (era: number, n: Notice) => `${era}.${n.shift}.${hash(n.text)}`;

/** Who a notice names as its cause, and which group of the Shift Report it belongs in. */
export function classify(st: WorldState, n: Notice): { g: Group; c: string; who?: string } {
  const raw = (n.cause ?? "").trim();
  const youCrew = st.player.crewId;
  const byWord = (s: string): Resident | undefined => {
    const low = s.toLowerCase();
    const exact = st.residents.find((r) => r.id === s || r.name.toLowerCase() === low);
    if (exact) return exact;
    // "sol of Branch 31", "mott, Branch 12": the name leads. The player's signed name must match as written, so that a
    // cause such as "The lot" is never read as a hand who signed "the".
    const first = s.split(/[\s,]+/)[0] ?? "";
    return st.residents.find((r) => (r.isPlayer || r.id === "you" ? r.name === first : r.name.toLowerCase() === first.toLowerCase()));
  };
  let label = raw, g: Group = "company", who: string | undefined;
  if (!raw) {
    const first = n.text.split(" ")[0] ?? "";
    const r = byWord(first);
    // A notice that names nobody and opens by addressing the reader ("You are Mayor.", "Your kitchen is fitted out.") is theirs.
    if ((r && isYou(st, r.id)) || /^(you|your)$/i.test(first)) { label = st.player.name; g = "yours"; }
    else label = "The Company";
  } else {
    const r = byWord(raw);
    const crew = st.crews.find((c) => c.id === raw || c.name.toLowerCase() === raw.toLowerCase());
    if (r) {
      if (r.isPlayer || r.id === "you") g = "yours";
      else { g = r.crewId === youCrew ? "crew" : "town"; who = r.id; }
    } else if (crew) g = crew.id === youCrew ? "crew" : "town";
    else if (/town|clerk of works|treasurer|marshal|mayor|street|meeting|chest|gatehouse|subscri/i.test(raw) && !/company/i.test(raw)) g = "town";
    else g = "company";
    // A result from the Tote or the town ground that is about the player's slip or machine is the player's news.
    const shed = (st.places as Record<string, any>).lines?.shed?.name as string | undefined;
    const mine = [st.player.bot?.name, shed].filter((x): x is string => !!x);
    if (!r && !crew && (/\byour (slip|double|treble|stake|claim|machine)\b/i.test(n.text) || mine.some((m) => n.text.includes(m)))) g = "yours";
  }
  if (n.kind === "hooter") g = "hooter";
  return { g, c: label, who };
}

/** Index in state.notices of the first notice not yet reported. */
function startIndex(st: WorldState, s: GoalsSlice): number {
  const m = s.marker;
  if (!m || m.len === 0) return 0;
  const at = st.notices[m.len - 1];
  if (at && at.text === m.text && at.shift === m.shift) return m.len;
  for (let i = st.notices.length - 1; i >= 0; i--) {
    const n = st.notices[i]!;
    if (n.text === m.text && n.shift === m.shift) return i + 1;
  }
  return 0;
}
function setMarker(st: WorldState, s: GoalsSlice): void {
  const last = st.notices[st.notices.length - 1];
  s.marker = last ? { len: st.notices.length, shift: last.shift, text: last.text } : { len: 0, shift: 0, text: "" };
}

/** Build the Shift Report for the shift just ended: every notice since the last report, grouped. Call after a whistle. */
export function buildReport(ctx: Ctx): Report {
  const st = ctx.state, s = slice(ctx);
  const start = startIndex(st, s);
  const eraOf = new Map<number, number>();
  for (const d of dated(st, st.notices.length - start)) eraOf.set(d.idx, d.era);
  const items: ReportItem[] = [];
  for (let i = start; i < st.notices.length; i++) {
    const n = st.notices[i]!;
    const era = eraOf.get(i) ?? st.clock.era;
    const k = classify(st, n);
    items.push({ t: n.text, c: k.c, p: n.place, k: n.kind, g: k.g, key: noticeKey(era, n), who: k.who });
  }
  items.sort((a, b) => GROUP_ORDER.indexOf(a.g) - GROUP_ORDER.indexOf(b.g));
  // A long report keeps every hooter and every line of yours and your crew's; the town and the Company are trimmed.
  const kept: ReportItem[] = [];
  const per: Record<string, number> = {};
  for (const it of items) {
    per[it.g] = (per[it.g] ?? 0) + 1;
    if ((it.g === "town" || it.g === "company") && per[it.g]! > 14) continue;
    kept.push(it);
  }
  const now = snap(st);
  const rep: Report = { era: st.clock.era, shift: st.clock.shift, items: kept, prev: s.snap ?? now, now };
  s.reports.push(rep);
  if (s.reports.length > 8) s.reports.splice(0, s.reports.length - 8);
  s.snap = now;
  setMarker(st, s);
  return rep;
}
export function countByGroup(rep: Report): Record<Group, number> {
  const out = { hooter: 0, yours: 0, crew: 0, town: 0, company: 0 } as Record<Group, number>;
  for (const it of rep.items) out[it.g]++;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Stamps

/** The player stamps a notice about another resident's deed. Once per stamp per notice. */
export function putStamp(ctx: Ctx, item: { key: string; who?: string }, stamp: Stamp): boolean {
  const s = slice(ctx);
  if (!item.who || isYou(ctx.state, item.who)) return false;
  const list = (s.stamps[item.key] ??= []);
  if (list.includes(stamp)) return false;
  list.push(stamp);
  s.stampedBy[item.who] = (s.stampedBy[item.who] ?? 0) + 1;
  const keys = Object.keys(s.stamps);
  if (keys.length > 80) for (const k of keys.slice(0, keys.length - 80)) delete s.stamps[k];
  return true;
}

/**
 * Residents stamp the player's deeds from the last report, now and then. A stamp pays nothing; it comes in on the
 * docket with the resident's name, and as a small line in the Shift Report.
 */
export function residentsStamp(ctx: Ctx): number {
  const st = ctx.state, s = slice(ctx);
  const rep = s.reports[s.reports.length - 1];
  if (!rep || rep.stampedBack) return 0;
  rep.stampedBack = true;
  const deeds = rep.items.filter((it) => it.g === "yours" && it.p !== "goals").slice(0, 6);
  if (!deeds.length) return 0;
  const rnd = ctx.rng("goals.stamps");
  const others = st.residents.filter((r) => !r.isPlayer && r.id !== "you");
  const weight = (r: Resident) => (r.crewId === st.player.crewId ? 2 : 1) + 2 * Math.min(3, s.stampedBy[r.id] ?? 0);
  const total = others.reduce((a, r) => a + weight(r), 0);
  let made = 0;
  for (const d of deeds) {
    if (made >= 2 || rnd() > 0.3) continue;
    let x = rnd() * total;
    const r = others.find((o) => (x -= weight(o)) < 0) ?? others[0];
    if (!r) break;
    const roll = rnd();
    const stamp: Stamp = roll < 0.5 ? "NOTED" : roll < 0.8 ? "OBLIGED" : "COMMENDED";
    const short = d.t.length > 70 ? `${d.t.slice(0, 67)}...` : d.t;
    ctx.notice(`${r.name} stamped it ${stamp}: ${short}`, { cause: r.name, place: "goals", kind: "report" });
    s.cameIn.push({ era: st.clock.era, shift: st.clock.shift, who: r.name, stamp, text: short });
    made++;
  }
  if (s.cameIn.length > 30) s.cameIn.splice(0, s.cameIn.length - 30);
  return made;
}

// ---------------------------------------------------------------------------------------------------------------
// The personal ambition

export interface Progress { done: number; total: number; count: string }
export interface AmbDef {
  id: string;
  title: string;
  about: string;
  steps: string[];
  go: { place: string; sub?: string };
  days: string;
  article: (st: WorldState) => string;
  progress(st: WorldState, a: AmbState): Progress;
}
const HORIZONS = [
  { name: "the Old Stores", levels: [1, 2, 3], opensWeek: 1 },
  { name: "the Wet Levels", levels: [4, 5, 6], opensWeek: 3 },
  { name: "the Hot End", levels: [7, 8, 9], opensWeek: 5 },
  { name: "the Old Workings", levels: [10, 11, 12], opensWeek: 6 },
];
const horizonFor = (era: number) => HORIZONS[Math.min(HORIZONS.length - 1, era - 1)]!;
const horizonOf = (level: number) => HORIZONS.find((hz) => hz.levels.includes(level)) ?? HORIZONS[HORIZONS.length - 1]!;
/**
 * The week a level's horizon is unsealed. The Deep keeps that calendar; the table above is the book's copy of it, and
 * where the Deep's own docket line says otherwise ("The Wet Levels open in Week 3: the inset on Level 4 is next") the
 * Deep is believed. `ext` is every system's docket lines, when the caller has them.
 */
export function opensWeek(level: number, ext: DocketLine[] = []): number {
  for (const l of ext) {
    if ((l as { from?: string }).from !== "deep") continue;
    const m = l.text.match(/\bopens? in Week (\d+)\b.*\bLevel (\d+)\b/i);
    if (m && horizonOf(Number(m[2])) === horizonOf(level)) return Number(m[1]);
  }
  return horizonOf(level).opensWeek;
}
/** Whether the Deep lets anyone onto this level this week. A docket line never offers a level that is still sealed. */
export const levelOpen = (ctx: Ctx, level: number, ext: DocketLine[] = []) => opensWeek(level, ext) <= ctx.week();
const has = (st: WorldState, deed: string) => (st.counts[deed] ?? []).includes("you");
const setOf = (a: AmbState, k: string) => (a.sets[k] ??= []);
const num = (a: AmbState, k: string) => a.n[k] ?? 0;

export const AMBITIONS: AmbDef[] = [
  {
    id: "hold3", title: "Hold a line for three weeks",
    about: "Your crew takes a line at its hearing and keeps it through three of its weekly hearings.",
    steps: ["Take a line at its hearing", "Hold it one week", "Hold it two weeks", "Hold it three weeks"],
    go: { place: "lines" }, days: "about four weeks",
    article: (st) => `Line plate, held three weeks (${st.crews.find((c) => c.id === st.player.crewId)?.name ?? "your crew"})`,
    progress(st, a) {
      const held = st.lines.filter((l) => l.holder === st.player.crewId);
      const startShift = a.started - absShift(st, st.clock.era, 0);
      let best = 0;
      for (const l of held) best = Math.max(best, st.clock.shift - Math.max(l.heldSince ?? st.clock.shift, startShift));
      a.n.bestHold = Math.max(num(a, "bestHold"), best);
      const took = held.length > 0 || num(a, "took") > 0;
      const weeks = Math.floor(num(a, "bestHold") / SHIFTS_PER_WEEK);
      const done = took ? 1 + Math.min(3, weeks) : 0;
      const count = !took ? "No line held yet." : `Held ${best} of ${SHIFTS_PER_WEEK * Math.min(3, weeks + 1)} shifts on the current holding.`;
      return { done, total: 4, count };
    },
  },
  {
    id: "horizon", title: "Throw every inset in a horizon",
    about: "Ride to each level of the horizon open this era and throw its inset switch yourself.",
    steps: [1, 2, 3].map((i) => `Throw the inset on level ${i}`), // relabelled per era by stepsFor()
    go: { place: "deep" }, days: "about three evenings",
    article: (st) => `Inset key, ${horizonFor(st.clock.era).name}`,
    progress(st, a) {
      const hz = horizonFor(st.clock.era);
      const thrown = hz.levels.filter((l) => has(st, `inset.${l}`) || setOf(a, "inset").includes(String(l)));
      return { done: thrown.length, total: 3, count: `${thrown.length} of 3 insets in ${hz.name}.` };
    },
  },
  {
    id: "strong2", title: "Open two strongrooms",
    about: "Open the strongroom of two different departments of the Offices.",
    steps: ["Open a strongroom", "Open a second, in another department"],
    go: { place: "offices" }, days: "about two weeks of visits",
    article: () => "Strongroom tally, two departments",
    progress(st, a) {
      const depts = new Set(setOf(a, "strong"));
      for (const k of Object.keys(st.counts)) if (k.startsWith("strongroom.") && has(st, k)) depts.add(k.slice(11));
      return { done: Math.min(2, depts.size), total: 2, count: `${depts.size} of 2 departments.` };
    },
  },
  {
    id: "topout", title: "Top out a scheme as its largest shareholder",
    about: "Hold more shares than anyone else in one scheme, crates and bonds together, and be leading when it tops out.",
    steps: ["Place a crate on the scheme", "Place ten crates on one scheme", "Hold the largest share of it", "See it top out with the largest share"],
    go: { place: "town", sub: "scheme" }, days: "about two weeks",
    article: (st) => `Topping-out trowel, ${st.town.name}`,
    progress(st, a) {
      let best = 0, leads = false;
      const town = townSchemes(st) ?? [];
      for (const k of Object.keys(a.n).filter((x) => x.startsWith("sh.") && x.endsWith(".you"))) {
        const scheme = k.slice(3, -4);
        const v = a.n[k]!;
        best = Math.max(best, v);
        // The town keeps the shares (a bond earns more than a crate), so its book decides who leads the scheme under
        // scaffold. The crates counted here decide only when the town has no such scheme open.
        const sc = town.find((x) => x.key === scheme && x.toppedOut === undefined && Number(x.shares?.you ?? 0) > 0);
        if (sc) {
          const other = Math.max(0, ...Object.entries(sc.shares ?? {}).filter(([who]) => who !== "you").map(([, n]) => Number(n) || 0));
          if (Number(sc.shares!.you) > other) leads = true;
        } else if (v > 0 && v > topOther(a, scheme)) leads = true;
      }
      const topped = num(a, "toppedLead") > 0;
      const done = topped ? 4 : leads && best >= 10 ? 3 : best >= 10 ? 2 : best > 0 ? 1 : 0;
      return { done, total: 4, count: best ? `${best} crates on one scheme${leads ? ", the largest share" : ""}.` : "No crate placed yet." };
    },
  },
  {
    id: "mains3", title: "Be on the winning side of the mains in three weeks",
    about: "Give your turn on a main, and see the main set the way you gave it, in three different weeks.",
    steps: ["Carried in one week", "Carried in a second week", "Carried in a third week"],
    go: { place: "knockon" }, days: "three weeks at least",
    article: () => "Mains turn book, three weeks carried",
    progress(_st, a) {
      const won = setOf(a, "mainsWon").length;
      return { done: Math.min(3, won), total: 3, count: `${won} of 3 weeks carried.` };
    },
  },
  {
    id: "crates60", title: "Place 60 crates on the wall",
    about: "Sixty crates of any good, on any scheme, each with your name on it.",
    steps: ["15 crates", "30 crates", "45 crates", "60 crates"],
    go: { place: "town" }, days: "about four weeks",
    article: () => "Hod, sixty crates",
    progress(_st, a) {
      const n = num(a, "crates");
      return { done: Math.min(4, Math.floor(n / 15)), total: 4, count: `${n} of 60 crates.` };
    },
  },
  {
    id: "wants5", title: "Fill a want for five different crews",
    about: "Fill a want posted at the gate by five crews other than your own.",
    steps: ["One crew", "Two crews", "Three crews", "Four crews", "Five crews"],
    go: { place: "trade" }, days: "about three weeks",
    article: () => "Gate ledger page, five crews",
    progress(_st, a) {
      const n = setOf(a, "wantCrews").length;
      return { done: Math.min(5, n), total: 5, count: `${n} of 5 crews.` };
    },
  },
  {
    id: "road30", title: "Sell thirty runs on one road",
    about: "Thirty runs sold on the same road on the working floors.",
    steps: ["10 runs", "20 runs", "30 runs"],
    go: { place: "trade" }, days: "about four weeks",
    article: () => "Road plate, thirty runs",
    progress(_st, a) {
      let best = 0;
      for (const [k, v] of Object.entries(a.n)) if (k.startsWith("road.")) best = Math.max(best, v);
      return { done: Math.min(3, Math.floor(best / 10)), total: 3, count: `${best} of 30 on your best road.` };
    },
  },
];
export const AMB_PAY_TAPE = 3;
export const ambPay = (st: WorldState, d: AmbDef) => `${AMB_PAY_TAPE} punch tape, the ${d.article(st).split(",")[0]!.toLowerCase()} for your mantelpiece, a line in the Register`;
export function ambDef(id: string | null | undefined): AmbDef | undefined { return AMBITIONS.find((a) => a.id === id); }
/** Step labels, with the horizon named for this era. */
export function stepsFor(st: WorldState, d: AmbDef): string[] {
  if (d.id !== "horizon") return d.steps;
  const hz = horizonFor(st.clock.era);
  return hz.levels.map((l) => `Throw the inset on Level ${l}`);
}
export function titleFor(st: WorldState, d: AmbDef): string {
  return d.id === "horizon" ? `Throw every inset in ${horizonFor(st.clock.era).name}` : d.title;
}
/** The town's schemes as the town keeps them (`state.places.town.schemes`), when the town is in play. */
function townSchemes(st: WorldState): { key: string; toppedOut?: number; shares?: Record<string, number>; crates?: Record<string, number> }[] | null {
  const l = (st.places as Record<string, any>).town?.schemes;
  return Array.isArray(l) ? l : null;
}
function topOther(a: AmbState, scheme: string): number {
  let top = 0;
  for (const [k, v] of Object.entries(a.n)) if (k.startsWith(`sh.${scheme}.`) && !k.endsWith(".you")) top = Math.max(top, v);
  return top;
}

/** Five ambitions offered for an era. Era 1 always offers the first five. */
export function offerFor(st: WorldState, era: number): string[] {
  if (era <= 1) return AMBITIONS.slice(0, 5).map((a) => a.id);
  const ids = AMBITIONS.map((a) => a.id);
  return ids
    .map((id) => ({ id, k: hash(`${st.seed}:${era}:${id}`) }))
    .sort((a, b) => (a.k < b.k ? -1 : 1))
    .slice(0, 5)
    .map((x) => x.id);
}
function freshAmb(st: WorldState): AmbState {
  return { era: st.clock.era, offered: offerFor(st, st.clock.era), pick: null, kept: [], started: 0, stepsDone: 0, n: {}, sets: {} };
}
/** Start a new era's ambition list if the era has turned. Returns true when it did. */
export function rollAmbition(ctx: Ctx): boolean {
  const s = slice(ctx), st = ctx.state;
  if (s.amb.era === st.clock.era) return false;
  const old = s.amb, d = ambDef(old.pick);
  if (d) {
    const p = d.progress(st, old);
    ctx.notice(`Ambition lapsed at the Audit: ${d.title}, ${Math.max(old.stepsDone, p.done)} of ${p.total} steps. Nothing earned is taken back.`, { cause: st.player.name, place: "goals" });
  }
  s.amb = freshAmb(st);
  return true;
}
export function pickAmbition(ctx: Ctx, id: string): boolean {
  const s = slice(ctx), st = ctx.state;
  rollAmbition(ctx);
  const a = s.amb;
  if (a.pick || !a.offered.includes(id) || a.kept.includes(id)) return false;
  a.pick = id; a.started = absShift(st); a.stepsDone = 0;
  // Tallies count from the pick. Insets and strongrooms read the town's counts, which run all era.
  a.n = {}; a.sets = {};
  checkAmbition(ctx);
  return true;
}
export function giveUpAmbition(ctx: Ctx): void {
  const a = slice(ctx).amb;
  a.pick = null; a.stepsDone = 0; a.n = {}; a.sets = {};
}
export function ambProgress(st: WorldState, a: AmbState): (Progress & { def: AmbDef; next: string; steps: string[] }) | null {
  const d = ambDef(a.pick);
  if (!d) return null;
  const p = d.progress(st, a);
  const done = Math.max(a.stepsDone, p.done);
  const steps = stepsFor(st, d);
  return { ...p, done, def: d, steps, next: steps[Math.min(done, steps.length - 1)]! };
}
/** Advance the stored steps and pay out when finished. Returns true when it was kept just now. */
export function checkAmbition(ctx: Ctx): boolean {
  const s = slice(ctx), st = ctx.state;
  rollAmbition(ctx);
  const a = s.amb;
  const p = ambProgress(st, a);
  if (!p) return false;
  a.stepsDone = p.done;
  if (p.done < p.total) return false;
  const d = p.def;
  const title = titleFor(st, d);
  st.player.punchTape += AMB_PAY_TAPE;
  const name = d.article(st);
  st.player.articles.push({
    id: `amb-${st.clock.era}-${d.id}`, name, worth: 40, from: "goals",
    docket: `Presented to ${st.player.name}, ${st.crews.find((c) => c.id === st.player.crewId)?.name ?? ""}, Era ${st.clock.era}, ${weekWhen(st.clock.shift)}. ${title}.`,
  });
  ctx.enter(`Kept an ambition: ${title}`, st.player.name, { place: "goals" });
  ctx.notice(`${st.player.name} kept an ambition: ${title}. Paid ${AMB_PAY_TAPE} punch tape and the ${name.split(",")[0]!.toLowerCase()}.`, { cause: st.player.name, place: "goals" });
  a.kept.push(d.id);
  a.pick = null; a.stepsDone = 0; a.n = {}; a.sets = {};
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// The Induction card: first-time deeds across the places, each paying a small sum once

export interface InductionRow { id: string; title: string; place: string; /** The view of the place where the deed is done. */ sub?: string; pay: number; about: string; events: string[] }
export const INDUCTION: InductionRow[] = [
  { id: "claim", title: "File a claim on a line", place: "lines", pay: 300, events: ["lines.claim", "lines.filed", "lines.claimFiled"],
    about: "The yard keeps your machine. Every line starts the era with a Company gang on it; a crew takes one by filing a claim and winning the hearing." },
  { id: "run", title: "Sell a run", place: "trade", pay: 200, events: [EV.runSold],
    about: "A run carries crates across the working floors and sells them at a bin, at the rate posted on Monday." },
  { id: "crate", title: "Place a crate on the wall", place: "town", sub: "scheme", pay: 200, events: [EV.placed],
    about: "The town builds one scheme at a time from its residents' crates. Each crate carries your name and earns a share." },
  { id: "inset", title: "Ride to Level 1 and throw the inset", place: "deep", pay: 400, events: [EV.inset],
    about: "The Deep is twelve levels under the works, reached by the cage. A thrown inset opens the level and is counted for the town." },
  { id: "offices", title: "Clock in at the Offices", place: "offices", pay: 300, events: [EV.visit],
    about: "At night the Offices hold what the Company filed. A visit is a few turns past the night watchman. What you bring out is yours." },
  { id: "slip", title: "Put on a slip", place: "tote", pay: 150, events: ["tote.placed", "tote.bet", "tote.staked", EV.bet],
    about: "The Tote in the Grandstand takes a stake on any fight on the calendar. It pays in credits only." },
  { id: "main", title: "Give your turn on a main", place: "knockon", sub: "mains", pay: 150, events: ["knockon.turn", "knockon.vote", "knockon.voted", EV.mainThrown],
    about: "Four mains under the works are set each week by the town's turns. The setting changes rates, rooms and levels for everyone. A main takes turns once any resident has thrown the inset on its level: the first is on Level 3, and it costs no charge." },
  { id: "meeting", title: "Attend a meeting", place: "town", sub: "hall", pay: 150, events: ["town.meeting", "town.attended", "town.subscribed", EV.founded],
    about: "The streets meet on the last Sunday of each fortnight to found chairs and public works by charter. Put your name to a charter's subscription or a ballot and you are counted present." },
];
export const INDUCTION_TOTAL = INDUCTION.reduce((a, r) => a + r.pay, 0);
export function inductionDone(s: GoalsSlice): number { return INDUCTION.filter((r) => s.ind[r.id] !== undefined).length; }

/** Tick an Induction row and pay it, once. Returns true if it was ticked now. */
export function tickInduction(ctx: Ctx, id: string): boolean {
  const s = slice(ctx), st = ctx.state;
  const row = INDUCTION.find((r) => r.id === id);
  if (!row || s.ind[id] !== undefined) return false;
  s.ind[id] = absShift(st);
  ctx.addCredits(row.pay, `Induction: ${row.title}`);
  ctx.notice(`Induction card: ${row.title.charAt(0).toLowerCase()}${row.title.slice(1)}, done. ${row.pay} cr paid.`, { cause: st.player.name, place: "goals" });
  // Said at once, wherever the player is standing: the Shift Report repeats it at the whistle. (toast does nothing without a page.)
  if (!ctx.headless) toast(`Induction card, row ${inductionDone(s)} of ${INDUCTION.length} signed off: ${row.title.charAt(0).toLowerCase()}${row.title.slice(1)}. ${row.pay} cr paid.`, "good");
  if (!s.inducted && inductionDone(s) === INDUCTION.length) {
    s.inducted = true;
    st.tutorial.done = true;
    st.player.articles.push({
      id: `induction-${st.clock.era}`, name: "Induction card, stamped INDUCTED", worth: 5, from: "goals",
      docket: `Eight rows signed off, Era ${st.clock.era}, ${weekWhen(st.clock.shift)}. Keep it dry.`,
    });
    ctx.enter("Inducted", st.player.name, { place: "goals" });
    ctx.notice(`${st.player.name === "you" ? "Your" : `${st.player.name}'s`} Induction card stamped INDUCTED. Personnel has no further instructions.`, { cause: st.player.name, place: "goals", kind: "board" });
  }
  return true;
}
/** Rows that can be read off shared state rather than events (a claim on the calendar, an inset on the counts). */
export function inductionFromState(ctx: Ctx): void {
  const st = ctx.state;
  const mine = (o?: string) => o === "you";
  const P = st.places as Record<string, any>;
  const lines = P.lines, tote = P.tote, town = P.town;
  // A hearing with your machine in it is not proof: a crew-mate's claim is fought by your machine too. Only your own filing counts.
  if ((!lines && st.fixtures.some((f) => f.by === "lines" && (mine(f.a.owner) || mine(f.b.owner))))
    || (Array.isArray(lines?.claims) && lines.claims.some((c: any) => c?.who === "you"))
    || (lines?.stats?.filed ?? 0) > 0) tickInduction(ctx, "claim");
  if (has(st, "inset.1")) tickInduction(ctx, "inset");
  if (Array.isArray(tote?.slips) && tote.slips.some((x: any) => x?.who === "you")) tickInduction(ctx, "slip");
  // At a meeting you are counted present if your name is on a subscription list or a ballot.
  if (town && hasYouUnder(town, ["subs", "votes"], 3)) tickInduction(ctx, "meeting");
}
function hasYouUnder(o: unknown, keys: string[], depth: number): boolean {
  if (!o || typeof o !== "object" || depth < 0) return false;
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (keys.includes(k) && v && typeof v === "object" && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, "you")) return true;
    if (v && typeof v === "object" && hasYouUnder(v, keys, depth - 1)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Events: subscribe once in init

export function subscribe(ctx: Ctx): void {
  const amb = () => slice(ctx).amb;
  const you = (p: any) => isYou(ctx.state, p?.who);
  for (const row of INDUCTION) {
    for (const ev of row.events) {
      ctx.on(ev, (p) => {
        if (!you(p)) return;
        if (row.id === "inset" && p?.level !== undefined && Number(p.level) !== 1) return;
        tickInduction(ctx, row.id);
      });
    }
  }
  ctx.on(EV.inset, (p) => { if (you(p)) { const a = amb(); const l = setOf(a, "inset"); if (!l.includes(String(p.level))) l.push(String(p.level)); checkAmbition(ctx); } });
  ctx.on(EV.strongroom, (p) => { if (you(p)) { const l = setOf(amb(), "strong"); if (!l.includes(String(p.dept))) l.push(String(p.dept)); checkAmbition(ctx); } });
  ctx.on(EV.placed, (p) => {
    const a = amb(), n = Number(p?.crates) || 1;
    const scheme = String(p?.schemeId ?? "wall");
    const who = you(p) ? "you" : String(p?.who ?? "?");
    // The town says a scheme is topped out before it says who placed the last crates; a finished scheme's count is not reopened.
    const topped = townSchemes(ctx.state)?.some((x) => x.key === scheme && x.toppedOut !== undefined);
    if (!topped) a.n[`sh.${scheme}.${who}`] = (a.n[`sh.${scheme}.${who}`] ?? 0) + n;
    if (who === "you") a.n.crates = (a.n.crates ?? 0) + n;
    checkAmbition(ctx);
  });
  ctx.on(EV.toppedOut, (p) => {
    const a = amb(), scheme = String(p?.schemeId ?? "wall");
    const mine = a.n[`sh.${scheme}.you`] ?? 0;
    // The town names the top holder when it has one; otherwise the shares counted here decide.
    const lead = p?.topHolder !== undefined ? isYou(ctx.state, p.topHolder) : mine > 0 && mine > topOther(a, scheme);
    if (lead && a.pick === "topout") a.n.toppedLead = 1;
    checkAmbition(ctx);
    // The shares of a finished scheme are no longer needed.
    for (const k of Object.keys(amb().n)) if (k.startsWith(`sh.${scheme}.`)) delete amb().n[k];
  });
  ctx.on(EV.lineTaken, (p) => { if (p?.crewId === ctx.state.player.crewId) { amb().n.took = 1; checkAmbition(ctx); } });
  ctx.on(EV.wantFilled, (p) => {
    if (!you(p) || !p?.crewId || p.crewId === ctx.state.player.crewId) return;
    const l = setOf(amb(), "wantCrews"); if (!l.includes(String(p.crewId))) l.push(String(p.crewId));
    checkAmbition(ctx);
  });
  ctx.on(EV.runSold, (p) => { if (you(p)) { const k = `road.${p?.road ?? "?"}`; amb().n[k] = (amb().n[k] ?? 0) + 1; checkAmbition(ctx); } });
  // Mains: a turn given (by vote or by a hand on the main) is remembered for its week, and carried when the main is set that way.
  const turn = (p: any) => {
    if (!you(p) || !p?.main) return;
    const l = setOf(amb(), `turn.w${ctx.week()}`);
    const k = `${p.main}:${p.setting ?? ""}`;
    if (!l.includes(k)) l.push(k);
  };
  for (const ev of ["knockon.turn", "knockon.vote", "knockon.voted", EV.mainThrown]) ctx.on(ev, turn);
  ctx.on(EV.mainSet, (p) => {
    const a = amb(), w = ctx.week();
    for (const week of [w, w - 1]) {
      const l = a.sets[`turn.w${week}`] ?? [];
      if (l.includes(`${p?.main}:${p?.setting ?? ""}`) || (p?.setting === undefined && l.some((k) => k.startsWith(`${p?.main}:`)))) {
        const won = setOf(a, "mainsWon");
        if (!won.includes(String(week))) won.push(String(week));
      }
    }
    for (const k of Object.keys(a.sets)) if (k.startsWith("turn.w") && Number(k.slice(6)) < w - 1) delete a.sets[k];
    checkAmbition(ctx);
  });
  ctx.on(EV.audit, () => { /* the era turns after this event; rollAmbition runs at the next whistle */ });
  // After every system's onWhistle: the Shift Report, ambition checks read off the lines, induction rows read off state.
  ctx.on(EV.whistle, () => {
    rollAmbition(ctx);
    inductionFromState(ctx);
    checkAmbition(ctx);
    buildReport(ctx);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The docket

export interface GLine extends DocketLine {
  /** Charge it costs, when known. 0 means none. */
  charge?: number;
  /** True when the charge is the usual cost rather than a posted one. */
  about?: boolean;
  /** A rough worth in credits, used only to sort tonight's lines by pay per charge. */
  worth?: number;
  /** Which system wrote it ("goals" for this one, "docket" for lines read off shared state). */
  src?: string;
  /** The place a line is about when it sends you nowhere (a sealed level, say). */
  of?: string;
}

/** What this system puts on the docket for everyone (ambition's next step, the next Induction row). */
export function ownLines(ctx: Ctx): GLine[] {
  const st = ctx.state, s = slice(ctx);
  const out: GLine[] = [];
  const a = s.amb;
  const p = a.era === st.clock.era ? ambProgress(st, a) : null;
  // A game begun before letters were signed, or one that left the letter unread: the dotted line is still blank.
  if (!isSigned(st) && st.tutorial.step > 0) {
    out.push({
      span: "yours", src: "goals",
      text: "Your letter of engagement is not signed. Until it is, the books have no name for you.",
      pay: "your name on the docket, in the Register and on the wall", mark: true, go: { place: "goals", sub: "letter" }, charge: 0,
    });
  }
  if (p) {
    // An ambition in a horizon the Deep has not unsealed yet says so, and does not send you to the cage.
    const hzWeek = p.def.id === "horizon" ? opensWeek(horizonFor(st.clock.era).levels[0]!) : 0;
    const sealed = hzWeek > ctx.week();
    out.push({
      span: "yours", src: "goals",
      text: `Ambition: ${titleFor(st, p.def)}. ${p.done}/${p.total}. Next: ${p.next}. ${p.count}${sealed ? ` Sealed until Week ${hzWeek}.` : ""}`,
      pay: ambPay(st, p.def), mark: p.done >= p.total - 1, ...(sealed ? {} : { go: p.def.go }),
    });
  } else {
    const left = a.era === st.clock.era ? a.offered.filter((id) => !a.kept.includes(id)).length : 5;
    if (left > 0) out.push({
      span: "era", src: "goals",
      text: a.kept.length ? `Pick your next ambition: ${left} still on offer for Era ${st.clock.era}, on the card below.` : `Pick your ambition for Era ${st.clock.era} from ${left} on offer, on the card below.`,
      pay: `${AMB_PAY_TAPE} punch tape, an article, a line in the Register`, mark: true, go: { place: "goals" },
    });
  }
  // The mains row cannot be done until the town has opened a main; until then the docket offers the next row that can be.
  const koMains = (st.places as Record<string, any>).knockon?.mains;
  const noMain = !!koMains && !Object.values(koMains as Record<string, any>).some((m) => m?.unlocked);
  const undone = INDUCTION.filter((r) => s.ind[r.id] === undefined);
  const next = undone.find((r) => !(r.id === "main" && noMain));
  if (!next && undone.length) {
    out.push({
      span: "week", src: "goals",
      text: `Induction, ${inductionDone(s)}/${INDUCTION.length}: ${undone[0]!.title}. Not yet: no main is open to the town's turns. The first opens when any resident throws the inset on Level 3.`,
      pay: `${undone[0]!.pay} cr, once`, go: { place: "knockon", sub: "mains" }, charge: 0,
    });
  }
  if (next) {
    out.push({
      span: "tonight", src: "goals",
      text: `Induction, ${inductionDone(s)}/${INDUCTION.length}: ${next.title}.`,
      pay: `${next.pay} cr, once`, mark: inductionDone(s) === INDUCTION.length - 1, go: next.sub ? { place: next.place, sub: next.sub } : { place: next.place },
      charge: USUAL[next.place]?.charge, about: true, worth: next.pay + (USUAL[next.place]?.worth ?? 0),
    });
  }
  return out;
}

/** The usual charge and rough worth of a piece of play in each place, for lines this system writes from shared state. */
export const USUAL: Record<string, { charge: number; worth: number }> = {
  // A sealed claim costs 12 charge at the yard; town business costs none.
  lines: { charge: 12, worth: 60 }, trade: { charge: 7, worth: 45 }, town: { charge: 0, worth: 15 },
  deep: { charge: 20, worth: 90 }, offices: { charge: 18, worth: 70 }, tote: { charge: 0, worth: 0 }, knockon: { charge: 0, worth: 0 },
};

/**
 * Lines read off shared state (lines, fixtures, strays, counts, the store). The screen uses these for any place that
 * put nothing on the docket itself, so the docket reads well while the other places are still being built.
 */
export function stateLines(ctx: Ctx, ext: DocketLine[] = []): GLine[] {
  const st = ctx.state, cur = st.clock.shift, out: GLine[] = [];
  const crewIds = new Set(st.crews.find((c) => c.id === st.player.crewId)?.members ?? ["you"]);
  const L = (l: GLine) => out.push({ src: "docket", ...l });

  // Hearings: yours and your crew's first, then the rest for the Tote.
  const ahead = st.fixtures.filter((f) => !f.result && f.shift >= cur).sort((a, b) => a.shift - b.shift);
  for (const f of ahead.slice(0, 12)) {
    const ours = [f.a.owner, f.b.owner].some((o) => o && crewIds.has(o));
    const soon = f.shift <= cur + 1;
    if (ours) {
      L({ span: soon ? "tonight" : "week", text: `${f.title}, ${whenFrom(st, f.shift)}. ${f.a.name} against ${f.b.name}.`, pay: f.stake, charge: 0, mark: soon, go: { place: "lines" }, worth: 80 });
    }
  }
  const watch = ahead.find((f) => f.shift <= cur + 3 && ![f.a.owner, f.b.owner].some((o) => o && crewIds.has(o)));
  if (watch) L({ span: "tonight", text: `Back a machine: ${watch.title}, ${shortWhen(watch.shift)}. ${watch.a.name} against ${watch.b.name}.`, pay: "the Tote's price on your stake", charge: 0, go: { place: "tote" } });

  // Claims: the easiest Company lines.
  const classIdx = (g: string) => "ABCDEFGHI".indexOf(g);
  const company = st.lines.filter((l) => !l.holder).sort((a, b) => classIdx(a.gang.grade) - classIdx(b.gang.grade));
  for (const l of company.slice(0, 2)) {
    L({ span: "tonight", text: `File a claim on Line ${l.id} (${l.good}), held by ${l.gang.name}, Class ${l.gang.grade} ${l.gang.kind}.`, pay: `the line's ${l.good} each shift while you hold it`, charge: USUAL.lines!.charge, about: true, go: { place: "lines" }, worth: 120 - 12 * classIdx(l.gang.grade) });
  }
  const held = st.lines.filter((l) => l.holder === st.player.crewId);
  for (const l of held.slice(0, 2)) {
    const days = (l.hearing.day - ctx.day() + 7) % 7;
    L({ span: "week", text: `Line ${l.id} hearing ${days === 0 ? "today" : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][l.hearing.day]} ${WHISTLE_AT[l.hearing.whistle]}. Your crew keeps it or loses it there.`, pay: `${l.good} each shift while held`, go: { place: "lines" }, mark: days === 0 });
  }

  // Strays: denned ones can be cleared from the yard; ones below are walking up.
  for (const sy of st.strays.filter((x) => x.level === 0 && x.lineId).slice(0, 2)) {
    const hoard = Object.values(sy.hoard).reduce((a, b) => a + (b ?? 0), 0);
    L({ span: "tonight", text: `Clear ${sy.name}, a Class ${sy.grade} stray denned at ${sy.lineId}, eating half its output.`, pay: `${hoard} crates of hoard and ${sy.bounty} cr bounty`, charge: USUAL.lines!.charge, about: true, go: { place: "lines" }, worth: sy.bounty + hoard * 10, mark: true });
  }
  for (const sy of st.strays.filter((x) => x.level > 0).slice(0, 1)) {
    L({ span: "week", text: `${sy.name}, a Class ${sy.grade} stray, is on Level ${sy.level} and walking up a level a shift.`, pay: `${sy.bounty} cr bounty to whoever clears it`, go: { place: "knockon" } });
  }

  // Trade and the wall, from the store.
  const store = GOODS.filter((g) => (st.player.store[g] ?? 0) > 0).sort((a, b) => st.player.store[b] - st.player.store[a]);
  const n = crates(st);
  if (store.length) L({ span: "tonight", text: `Haul your ${st.player.store[store[0]!]} ${st.player.store[store[0]!] === 1 ? "crate" : "crates"} of ${store[0]} to a bin that wants them.`, pay: "the posted rate at the bin", charge: USUAL.trade!.charge, about: true, go: { place: "trade" }, worth: 12 * st.player.store[store[0]!] });
  else L({ span: "tonight", text: "Send a run on the working floors.", pay: "the posted rate for what it carries", charge: USUAL.trade!.charge, about: true, go: { place: "trade" }, worth: USUAL.trade!.worth });
  if (n > 0) L({ span: "tonight", text: `Place a crate on the wall. You hold ${n} crates.`, pay: "a share in the scheme and your name on the crate", charge: USUAL.town!.charge, about: true, go: { place: "town" }, worth: USUAL.town!.worth });

  // The Deep: the shallowest inset you have not thrown.
  const s = slice(ctx);
  const thrown = (l: number) => has(st, `inset.${l}`) || (s.amb.sets.inset ?? []).includes(String(l)) || (l === 1 && s.ind.inset !== undefined);
  const next = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((l) => !thrown(l));
  if (next && !levelOpen(ctx, next, ext)) {
    // Not offered: the horizon is sealed. Said once, under the week, with nowhere to go.
    L({ span: "week", of: "deep", text: `The next inset is on Level ${next}, in ${horizonOf(next).name}: sealed until Week ${opensWeek(next, ext)}.`, pay: "brass, and your name on the level's count" });
  } else if (next) {
    const nobody = !(st.counts[`inset.${next}`]?.length);
    L({ span: "tonight", text: `Ride the cage to Level ${next} and throw the inset.${nobody ? " Nobody has yet this era." : ""}`, pay: nobody ? "brass, and the first line in the Register" : "brass, and your name on the level's count", charge: USUAL.deep!.charge, about: true, go: { place: "deep" }, worth: USUAL.deep!.worth + (nobody ? 30 : 0) });
  }
  L({ span: "tonight", text: "Clock in at the Offices for a night visit.", pay: "punch tape, and what you bring out past the watchman", charge: USUAL.offices!.charge, about: true, go: { place: "offices" }, worth: USUAL.offices!.worth });

  // The week: the mains and the train.
  const dayN = ctx.day();
  // A turn can be given only on a main the town has opened (a resident has thrown the inset on its level). Read defensively.
  const ko = (st.places as Record<string, any>).knockon;
  const mainsOpen = ko?.mains ? Object.values(ko.mains as Record<string, any>).filter((m) => m?.unlocked).length : -1;
  if (mainsOpen === 0) L({ span: "week", text: "Mains: none is open to the town's turns yet. The stores conveyor opens when any resident throws the inset on Level 3.", pay: "a turn a week on the open mains, for every resident", go: { place: "knockon", sub: "mains" } });
  else if (!ko?.turns?.you) L({ span: "week", text: `Mains: give your turn before Sunday 22.00 (${6 - dayN === 0 ? "today" : `${6 - dayN} days`}). It sets next week's rates and rooms for everyone.`, pay: "a say in the town's week", go: { place: "knockon", sub: "mains" } });
  if (dayN <= 4) L({ span: "week", text: `The goods train leaves Friday 22.00. Crates on the sidings by then go for export.`, pay: "a quarter over the best bin on the schedule if it leaves full", go: { place: "town" } });
  return out;
}

/** Lines for the era band that only this screen shows: the Audit, open firsts. */
export function eraLines(ctx: Ctx, ext: DocketLine[] = []): GLine[] {
  const st = ctx.state, out: GLine[] = [];
  const left = SHIFTS_PER_ERA - st.clock.shift;
  const weeks = Math.floor(left / SHIFTS_PER_WEEK), days = Math.floor((left % SHIFTS_PER_WEEK) / 3);
  const span = [weeks ? `${weeks} week${weeks === 1 ? "" : "s"}` : "", days ? `${days} day${days === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
  out.push({ span: "era", src: "docket", text: `The Audit closes Era ${st.clock.era} ${span ? `in ${span}` : "today"}. Credits and crates are cleared; tickets, kit, articles and what the town has built are kept.`, mark: weeks === 0 });
  const open = [1, 2, 3, 4, 5, 6].filter((l) => !(st.counts[`inset.${l}`]?.length)).slice(0, 1);
  for (const l of open) {
    // A first on a level the Deep has not unsealed is named with its week, and is not offered as something to go and do.
    if (levelOpen(ctx, l, ext)) out.push({ span: "era", src: "docket", text: `Nobody has thrown the inset on Level ${l} this era. The first to throw it is entered in the Register.`, pay: "your name first in the Register", go: { place: "deep" } });
    else out.push({ span: "era", src: "docket", of: "deep", text: `First to throw the inset on Level ${l}: nobody can yet. ${cap(horizonOf(l).name)}: sealed until Week ${opensWeek(l, ext)}.`, pay: "your name first in the Register" });
  }
  return out;
}

/**
 * Fights on the calendar with the player's crew in them, for the docket's PENDING line, soonest first. A hearing is one
 * entry however many claims are heard at it (same line, same whistle), and a hearing the yard has already put on the
 * docket as a line of its own is left to the yard.
 */
export function pending(ctx: Ctx, ext: DocketLine[] = []): string[] {
  const st = ctx.state;
  const crewIds = new Set(st.crews.find((c) => c.id === st.player.crewId)?.members ?? ["you"]);
  const claims = (st.places as Record<string, any>).lines?.claims;
  const yard = ext.filter((l) => (l as { from?: string }).from === "lines");
  const seen = new Set<string>();
  const out: string[] = [];
  const mine = st.fixtures.filter((f) => !f.result && f.shift >= st.clock.shift && [f.a.owner, f.b.owner].some((o) => o && crewIds.has(o))).sort((a, b) => a.shift - b.shift);
  for (const f of mine) {
    const lineId = f.by === "lines" ? (f.title.match(/Line (\S+?)[,.:]?$/)?.[1] ?? f.id.split(".")[1] ?? "") : "";
    const key = lineId ? `${lineId}|${f.shift}` : `${f.title}|${f.shift}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (lineId) {
      const named = yard.some((l) => new RegExp(`\\bLine ${lineId.replace(/[^\w-]/g, "")}(?![\\w-])`).test(l.text));
      const heardThen = !Array.isArray(claims) || claims.some((c: any) => c?.lineId === lineId && c?.hearing === f.shift);
      if (named && heardThen) continue;
    }
    const side = [f.a, f.b].find((x) => x.owner && crewIds.has(x.owner));
    const entry = !side ? "" : side.owner === "you" ? `your ${side.name}` : `${st.residents.find((r) => r.id === side.owner)?.name ?? "a crew-mate"}'s ${side.name}`;
    out.push(`${f.title}, ${whenFrom(st, f.shift)}${entry && !lineId ? ` (${entry})` : ""}`);
  }
  return out;
}

const parseCharge = (l: DocketLine): number | undefined => {
  const m = `${l.text} ${l.pay ?? ""}`.match(/(\d+)\s*charge/i) ?? `${l.text} ${l.pay ?? ""}`.match(/charge\s*(\d+)/i);
  return m ? Number(m[1]) : undefined;
};
const parseWorth = (l: DocketLine): number | undefined => {
  const m = (l.pay ?? "").match(/(\d[\d,]*)\s*cr\b/);
  return m ? Number(m[1]!.replace(/,/g, "")) : undefined;
};
const lineKey = (l: DocketLine) => `${l.span}|${l.text}`;

/**
 * Every line for the screen: this system's own, the other systems' (from ctx.docket when the core provides it),
 * and lines read off shared state for any place that put nothing up itself. Marked when the line says so, or when it
 * was not on the docket at the last visit.
 */
export function assemble(ctx: Ctx, ext: DocketLine[], seen: string[] | null): Record<DocketLine["span"], GLine[]> {
  const mine = ownLines(ctx);
  const mineKeys = new Set(mine.map((l) => l.text));
  const fromOf = (l: DocketLine) => (l as { from?: string }).from;
  // A stray at a line is one job: where two systems name the same stray and send you to the same place, the place's own line stands.
  const doubled = new Set<DocketLine>();
  for (const y of ctx.state.strays ?? []) {
    const same = ext.filter((l) => l.text.includes(y.name) && l.go?.place);
    for (const l of same) if (fromOf(l) !== l.go!.place && same.some((o) => o !== l && fromOf(o) === l.go!.place && o.go?.place === l.go!.place)) doubled.add(l);
  }
  const others: GLine[] = ext.filter((l) => fromOf(l) !== "goals" && !mineKeys.has(l.text) && !doubled.has(l))
    .map((l) => ({ ...l, charge: (l as GLine).charge ?? parseCharge(l), worth: (l as GLine).worth ?? parseWorth(l) }));
  // A place that put up lines of its own replaces the lines this system reads off shared state for it.
  const covered = new Set<string>();
  for (const l of others) { if (fromOf(l)) covered.add(fromOf(l)!); if (l.go?.place) covered.add(l.go.place); }
  const fill = stateLines(ctx, ext).filter((l) => !covered.has(l.go?.place ?? l.of ?? ""));
  const all = [...mine, ...others, ...fill, ...eraLines(ctx, ext)];
  const seenSet = seen ? new Set(seen) : null;
  for (const l of all) if (seenSet && !seenSet.has(lineKey(l))) l.mark = true;
  const by: Record<DocketLine["span"], GLine[]> = { yours: [], tonight: [], week: [], era: [] };
  for (const l of all) by[l.span]?.push(l);
  by.tonight.sort((a, b) => rate(b) - rate(a));
  return by;
}
/** Pay per charge, for sorting: known rates first, then free things, then lines that state no charge. */
export function rate(l: GLine): number {
  if (l.charge === undefined) return -2;
  if (l.charge === 0) return -1 + (l.worth ? 0.5 : 0);
  return (l.worth ?? 0) / l.charge;
}
export function keysOf(by: Record<string, GLine[]>): string[] { return Object.values(by).flat().map(lineKey); }

/** Marked lines, for the nav badge. */
export function markedCount(ctx: Ctx): number {
  const s = slice(ctx);
  const ext = ((ctx as any).docket?.() ?? []) as DocketLine[];
  const by = assemble(ctx, ext, s.seenAt >= 0 ? s.seen : null);
  return Object.values(by).flat().filter((l) => l.mark).length;
}

// ---------------------------------------------------------------------------------------------------------------
// The Register

export interface RegisterView {
  era: number;
  firsts: { what: string; entries: WorldState["register"] }[];
  records: WorldState["register"];
}
export function registerByEra(st: WorldState): RegisterView[] {
  const eras = [...new Set(st.register.map((e) => e.era))].sort((a, b) => b - a);
  return eras.map((era) => {
    const list = st.register.filter((e) => e.era === era);
    const whats: string[] = [];
    for (const e of list) if (!e.record && !whats.includes(e.what)) whats.push(e.what);
    return {
      era,
      firsts: whats.map((what) => ({ what, entries: list.filter((e) => e.what === what && !e.record).sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9)).slice(0, 3) })),
      records: list.filter((e) => e.record),
    };
  });
}
/** The all-time page: the earliest first of each deed across every era. */
export function allTime(st: WorldState): WorldState["register"] {
  const out = new Map<string, WorldState["register"][number]>();
  for (const e of st.register) {
    if (e.record || e.rank !== 1) continue;
    const old = out.get(e.what);
    if (!old || e.era < old.era || (e.era === old.era && e.shift < old.shift)) out.set(e.what, e);
  }
  return [...out.values()];
}
/** "you" for the player, "crew" for a crewmate or the crew, else null. */
export function whose(st: WorldState, who: string): "you" | "crew" | null {
  if (isYou(st, who)) return "you";
  const crew = st.crews.find((c) => c.id === st.player.crewId);
  if (!crew) return null;
  if (who === crew.name || who === crew.id) return "crew";
  const r = st.residents.find((x) => x.name === who || x.id === who);
  if (r) return r.crewId === crew.id ? "crew" : null;
  // Several names ("mara, june, hal") or a name with its branch ("mott (Branch 12)").
  const tokens = who.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.includes(st.player.name.toLowerCase()) || tokens.includes("you")) return "you";
  if (who.toLowerCase().includes(crew.name.toLowerCase())) return "crew";
  const mates = st.residents.filter((x) => x.crewId === crew.id).map((x) => x.name.toLowerCase());
  return tokens.some((t) => mates.includes(t)) ? "crew" : null;
}

/** Board and hooter notices from the last week, newest first, each with its key and who may be stamped. */
export function board(st: WorldState): (Dated & { key: string; c: string; who?: string })[] {
  return dated(st)
    .filter((d) => d.age <= SHIFTS_PER_WEEK && (d.n.kind === "board" || d.n.kind === "hooter"))
    .map((d) => { const k = classify(st, d.n); return { ...d, key: noticeKey(d.era, d.n), c: k.c, who: k.who }; });
}

export const ERA_WEEKS = WEEKS_PER_ERA;
