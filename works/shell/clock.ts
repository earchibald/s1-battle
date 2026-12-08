/**
 * The clock's rules that need no page: when the next whistle is owed under each way of sounding it, how many are owed
 * after an absence, where a jump lands, and what a jump did. DOM-free so the shell check can run them headless.
 * OWNED BY THE SHELL.
 *
 * Three ways to sound the whistle (Clockwork in core/types.ts): by hand, on a timer while the page is open, and by the
 * person's own clock at 06.00, 14.00 and 22.00. Under the real clock the town's hours are kept to the real ones: after
 * any whistle, however it was sounded, the next is owed at the next real 06.00, 14.00 or 22.00 that matches the town's
 * own next whistle. Whistles that fall while the page is shut are sounded on return with the person away.
 *
 * Moving time on (a test's jump) sounds whistles one after another exactly as the button does. The person's house is
 * worked meanwhile as StandIn says. Nothing here reads a clock inside a rule: `now` is always passed in.
 */
import { SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, WEEKS_PER_ERA, type Clockwork, type StandIn, type WorldState } from "../core/types";
import { DAYS, WHISTLES } from "../core/world";

/** Minutes between whistles on a timer. */
export const PACES = [1, 5, 20, 60];
/** The hours of the three whistles, by the person's clock. */
export const HOURS = [6, 14, 22];
const SLOT_MS = 8 * 3600 * 1000;
/** The most whistles sounded at once for an absence: two eras. */
export const CATCH_UP_MAX = 2 * SHIFTS_PER_ERA;
/** Kept in the browser's session when a town is put back as it stood before a move (see the shell's load). */
export const PUTBACK_KEY = "the-works-prototype-v1.putback";

export const clockwork = (st: WorldState): Clockwork => st.clockwork ?? { mode: "hand", minutes: 20, due: null };

/** `skip=` and `clock=` as typed: "12", "3d", "2w", "1e", "1w2d1". Whistles, or 0 when it cannot be read. */
export function parseSpan(text: string | null): number {
  if (!text) return 0;
  if (/^\d+$/.test(text)) return Number(text);
  let n = 0, any = false;
  for (const m of text.matchAll(/(\d+)([edw]?)/g)) {
    any = true;
    n += Number(m[1]) * (m[2] === "e" ? SHIFTS_PER_ERA : m[2] === "w" ? SHIFTS_PER_WEEK : m[2] === "d" ? SHIFTS_PER_DAY : 1);
  }
  return any && /^(\d+[edw]?)+$/.test(text) ? n : 0;
}
/** `clock=hand|real|<minutes>` as a Clockwork with nothing owed yet, or null when it cannot be read. */
export function parseClock(text: string | null): Clockwork | null {
  if (!text) return null;
  if (text === "hand") return { mode: "hand", minutes: 20, due: null };
  if (text === "real") return { mode: "real", minutes: 20, due: null };
  const m = Number(text);
  return m > 0 && m <= 24 * 60 ? { mode: "pace", minutes: m, due: null } : null;
}

/** The hour, by the town's own clock, of the whistle that will be sounded next. */
export const nextHour = (st: WorldState): number => HOURS[(st.clock.shift + 1) % SHIFTS_PER_DAY]!;
/** The next time after `now` at which the person's clock reads `hour`.00. */
export function nextAt(hour: number, now: number): number {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}
/** When the next whistle is owed, reckoned afresh from `now`. Null by hand. */
export function dueFor(st: WorldState, cw: Clockwork, now: number): number | null {
  if (cw.mode === "pace") return now + Math.max(1, cw.minutes) * 60_000;
  if (cw.mode === "real") return nextAt(nextHour(st), now);
  return null;
}
/** Whistles owed at `now`: none by hand or before `due`; one on a timer; under the real clock one for each eight hours gone. */
export function owed(cw: Clockwork, now: number): number {
  if (cw.mode === "hand" || cw.due === null || now < cw.due) return 0;
  if (cw.mode === "pace") return 1;
  return Math.min(CATCH_UP_MAX, 1 + Math.floor((now - cw.due) / SLOT_MS));
}
/** Whistles to move the town on (0, 1 or 2) so that its next whistle is the next one by the person's clock. */
export function toMatch(st: WorldState, now: number): number {
  const soonest = HOURS.map((h) => nextAt(h, now));
  const want = soonest.indexOf(Math.min(...soonest)), have = (st.clock.shift + 1) % SHIFTS_PER_DAY;
  return (want - have + SHIFTS_PER_DAY) % SHIFTS_PER_DAY;
}

/** "3 h 12 min", "12 min", "under a minute". */
export function waitText(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "under a minute";
  const hrs = Math.floor(min / 60), rest = min % 60;
  if (hrs >= 48) return `${Math.floor(hrs / 24)} days`;
  return hrs ? (rest ? `${hrs} h ${rest} min` : `${hrs} h`) : `${min} min`;
}
/** A shift of this era as the strip names it, without the era: "Week 3, Tuesday 14.00". */
export function shiftName(shift: number): string {
  const s = ((shift % SHIFTS_PER_ERA) + SHIFTS_PER_ERA) % SHIFTS_PER_ERA;
  return `Week ${Math.floor(s / SHIFTS_PER_WEEK) + 1}, ${DAYS[Math.floor((s % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]} ${WHISTLES[s % SHIFTS_PER_DAY]}`;
}
/** The line under the whistle button: what arrives, and when the whistle next sounds by itself. */
export function clockNote(st: WorldState, now: number): string {
  const cw = clockwork(st), charge = `${st.player.chargePerShift} charge arrives at the whistle.`;
  if (cw.mode === "hand" || cw.due === null) return charge;
  const wait = waitText(Math.max(0, cw.due - now));
  return cw.mode === "real" ? `It sounds by the clock at ${WHISTLES[(st.clock.shift + 1) % SHIFTS_PER_DAY]}, in ${wait}.` : `It sounds by itself in ${wait}.`;
}

export interface Target { id: string; label: string; n: number; yours?: boolean }
/** Where a jump may land, soonest first: the calendar's corners, then the fights still to come. */
export function targets(st: WorldState): Target[] {
  const s = st.clock.shift, week = Math.floor(s / SHIFTS_PER_WEEK) + 1;
  const out: Target[] = [{ id: "one", label: "One whistle", n: 1 }];
  out.push({ id: "day", label: "Tomorrow 06.00", n: SHIFTS_PER_DAY - (s % SHIFTS_PER_DAY) });
  if (week < WEEKS_PER_ERA) out.push({ id: "week", label: `Monday of Week ${week + 1}`, n: SHIFTS_PER_WEEK - (s % SHIFTS_PER_WEEK) });
  const audit = (WEEKS_PER_ERA - 2) * SHIFTS_PER_WEEK;
  if (s < audit - SHIFTS_PER_WEEK) out.push({ id: "audit", label: `Monday of Week ${WEEKS_PER_ERA - 1}, when the Audit begins`, n: audit - s });
  if (s < SHIFTS_PER_ERA - 2) out.push({ id: "last", label: "The last whistle before the gates", n: SHIFTS_PER_ERA - 1 - s });
  out.push({ id: "gates", label: `The gates, and Era ${st.clock.era + 1}`, n: SHIFTS_PER_ERA - s });
  const crew = new Set(st.crews.find((c) => c.id === st.player.crewId)?.members ?? ["you"]);
  const fights = st.fixtures.filter((f) => !f.result && f.shift > s).sort((a, b) => a.shift - b.shift);
  const mine = fights.filter((f) => crew.has(f.a.owner ?? "") || crew.has(f.b.owner ?? ""));
  const pick = [...mine.slice(0, 3), ...fights.filter((f) => !mine.includes(f)).slice(0, 2)].sort((a, b) => a.shift - b.shift);
  for (const f of pick) out.push({ id: `fx:${f.id}`, label: `${f.title}, ${shiftName(f.shift).replace(/^Week \d+, /, "")}`, n: f.shift - s, yours: mine.includes(f) });
  return out;
}
/** Whistles from now to a named week (1 to 8), day (0 is Monday) and whistle (0 is 06.00). A time already gone is next era's. */
export function toShift(st: WorldState, week: number, day: number, whistle: number): number {
  const n = (week - 1) * SHIFTS_PER_WEEK + day * SHIFTS_PER_DAY + whistle - st.clock.shift;
  return n > 0 ? n : n + SHIFTS_PER_ERA;
}

export const STAND_IN_LINES: Record<StandIn, [head: string, rest: string]> = {
  away: ["Stands empty.", "Nothing is pressed. After 21 whistles the lamp goes out and the machine stands idle."],
  lamp: ["Keeps its lamp.", "You are counted as seen at every whistle, and every box is left open for the Company's waybill."],
  sheet: ["Keeps its sheet.", "You are seen, and each open box takes the posting your pinned row leads with. Nothing is bought and no slip is answered."],
};

/** What is noted before a move, to say afterwards what it did. */
export interface Before { era: number; shift: number; lines: string[]; lamp: boolean }
export interface Tally { whistles: number; posted: number; naming: number }
export const crewLines = (st: WorldState): string[] => st.lines.filter((l) => l.holder === st.player.crewId).map((l) => l.id);
/** Count the notices of the whistle just settled (call after each one of a move). */
export function tallyWhistle(st: WorldState, t: Tally): void {
  const name = st.player.name || "you";
  const me = new RegExp(`(^|[^a-z])(you|${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})([^a-z]|$)`, "i");
  t.whistles++;
  for (let i = st.notices.length - 1; i >= 0; i--) {
    const n = st.notices[i]!;
    if (n.shift !== st.clock.shift) break;
    t.posted++;
    if (me.test(n.text) || n.cause === name) t.naming++;
  }
}
/** The rows a move adds to the chit, above the figures that changed. */
export function moveRows(st: WorldState, before: Before, t: Tally, as: StandIn, lampNow: boolean): [string, string][] {
  const rows: [string, string][] = [];
  const from = `${before.era !== st.clock.era ? `Era ${before.era}, ` : ""}${shiftName(before.shift)}`;
  const to = `${before.era !== st.clock.era ? `Era ${st.clock.era}, ` : ""}${shiftName(st.clock.shift)}`;
  rows.push(["Moved on", `${t.whistles} ${t.whistles === 1 ? "whistle" : "whistles"}, from ${from} to ${to}.`]);
  rows.push(["Your house", as === "away" ? "Stood empty." : as === "lamp" ? "Kept its lamp. Every box was left open." : "Kept its lamp, and its sheet was filled from the pinned row."]);
  if (before.lamp && !lampNow) rows.push(["Lamp", "Out. The machine stands idle until you press something."]);
  const now = crewLines(st), lost = before.lines.filter((l) => !now.includes(l)), won = now.filter((l) => !before.lines.includes(l));
  if (lost.length || won.length) {
    rows.push(["Lines", `Your crew held ${before.lines.length} and holds ${now.length}.${won.length ? ` Taken: ${won.join(", ")}.` : ""}${lost.length ? ` Lost: ${lost.join(", ")}.` : ""}`]);
  }
  rows.push(["Posted", t.posted ? `${t.posted} ${t.posted === 1 ? "notice" : "notices"}${t.naming ? `, ${t.naming} naming you` : ""}. The Shift Report has the latest.` : "Nothing posted."]);
  return rows;
}
