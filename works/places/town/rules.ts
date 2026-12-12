/**
 * The town's rules: the wall and its schemes, the goods train, charters and meetings, chairs and the Mayor, the chest
 * and its bonds, and the player's house. DOM-free: runs under Node in scripts/works-town-check.ts.
 */
import { EV, MOD } from "../../core/keys";
import { GOODS, HOLD, LAMP_WHISTLES, SHIFTS_PER_DAY, SHIFTS_PER_WEEK, STARTING_PURSE, WEEKS_PER_ERA, type Ctx, type DocketLine, type Good, type Posting, type Resident, type Want, type WantNeed } from "../../core/types";
import {
  BAYS_PER_TERRACE, BYLAWS, BYLAW_BY_KEY, CHAIR_NAME, CHARTERS, CHARTER_BY_KEY, GATE, POSTING, PRIZES, PRIZE_BY_KEY, PRONOUN, ROOMS, ROOM_BY_KEY, SCHEMES, SCHEME_BY_KEY, SHARES, SLOTS_PER_BAY,
  SCARCE, STREET_GOODS, T, VISIT, WORKS, WORK_BY_KEY, COURSE_BILL,
  type ChairKey, type Charter, type CharterKey, type Cut, type Footings, type Monument, type MayorOrder, type OrderOption, type Row, type Scheme, type TownOffer, type TownSlice, type TrainOrder, type WeekBook,
} from "./model";

// ---------------------------------------------------------------- the slice

export function freshSlice(): TownSlice {
  return {
    v: 1, schemes: [], draw: [], pickBy: -1, named: null, marchTold: 0, orders: [], trains: [], founded: {}, charter: null, chairs: {}, chairLog: [],
    election: null, prizeDraw: [], prize: null, bonds: [], bondNext: 1, issue: null, commission: 8,
    ledger: { src: {}, sink: {}, gSrc: {}, gSink: {} },
    fort: { shares: {}, fullLoad: {}, wins: {}, placed: {} },
    totals: { placed: {}, stars: {}, loaded: {} },
    placedWeek: 0, bountyWeek: 0, house: { rooms: ["front"] }, memorial: [], minutes: [], dividends: [],
  };
}
export function town(ctx: Ctx): TownSlice {
  const cur = ctx.state.places.town as TownSlice | undefined;
  if (!cur || (cur as { v?: number }).v !== 1) ctx.state.places.town = freshSlice();
  // A slice saved before a field existed is given the field, so that a page left open through a rebuild still draws.
  else if (cur.named === undefined || cur.marchTold === undefined) { const f = freshSlice() as unknown as Record<string, unknown>, c = cur as unknown as Record<string, unknown>; for (const k of Object.keys(f)) if (c[k] === undefined) c[k] = f[k]; }
  return ctx.state.places.town as TownSlice;
}

// ---------------------------------------------------------------- small helpers

/** The town's want ids (see Want in core/types.ts): stable while the want stands. */
export const WANT = {
  wall: "town.wall", train: "town.train", monument: "town.monument", charter: "town.charter",
  room: (key: string) => `town.room.${key}`,
} as const;

const bump = (m: Record<string, number>, k: string, n = 1) => { m[k] = (m[k] ?? 0) + n; };
/** R8: the goods the gate always sells, the crusher's and the wells'. */
const RAW_GOODS: Good[] = ["grit", "coolant"];
const sum = (m: Record<string, number | undefined>) => Object.values(m).reduce<number>((a, b) => a + (b ?? 0), 0);
export const sims = (ctx: Ctx): Resident[] => ctx.state.residents.filter((r) => !r.isPlayer);
export function nameOf(ctx: Ctx, id: string | undefined | null): string {
  if (!id) return "nobody";
  if (id === "chest") return "the chest";
  if (id === "lot") return "the lot";
  if (id === "you") return ctx.state.player.name || "you";
  return ctx.resident(id)?.name ?? id;
}
/** A resident as a list or a table names them. The player's signed name carries "(you)", so that they can find themselves in it. */
export function whoOf(ctx: Ctx, id: string | undefined | null): string {
  const name = nameOf(ctx, id);
  return id === "you" && name !== "you" ? `${name} (you)` : name;
}
/**
 * A mantelpiece label: the thing's name before its first comma or colon ("Waybill", "Kill plate"), in up to two lines
 * of whole words that fit `step` pixels of shelf. Never cut inside a word; the whole name is on hover and in the list.
 */
export function shelfLabel(name: string, step: number): string[] {
  const head = name.split(/[,:]/)[0]!.trim();
  const max = Math.max(6, Math.floor(step / 5.6));
  const lines: string[] = [];
  for (const word of head.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.slice(0, 2);
}
/** A count with its noun: "1 crate", "3 crates". */
export function plural(count: number, one: string, many = `${one}s`): string { return `${count} ${count === 1 ? one : many}`; }
/** Crates of one good as a bill lists them: "7 plate", and "1 crate of windings" (a good's name is already a plural). */
export function qty(count: number, g: Good): string { return count === 1 ? `1 crate of ${goodName(g)}` : `${count} ${goodName(g)}`; }
export function streetIdx(ctx: Ctx, id: string): number {
  const r = ctx.resident(id);
  if (!r) return -1;
  const i = ctx.state.town.streets.indexOf(r.street);
  return i >= 0 ? i : 0;
}
/** The streets somebody lives in, in the town's order. */
export function occupiedStreets(ctx: Ctx): string[] {
  return ctx.state.town.streets.filter((st) => ctx.state.residents.some((r) => r.street === st));
}
export function crewName(ctx: Ctx, id: string): string {
  const r = ctx.resident(id);
  return (r && ctx.crew(r.crewId)?.name) ?? "";
}
/**
 * The gate price of a good: what trade's gate pays for a crate today, which trade publishes at
 * `state.places.trade.rates.gate[good]`; the town's own table when trade is not in play.
 */
export function gate(ctx: Ctx, g: Good): number {
  const tr = ctx.state.places.trade as { rates?: { gate?: Record<string, unknown> } } | undefined;
  const v = tr?.rates?.gate?.[g];
  return typeof v === "number" && v > 0 ? Math.round(v) : GATE[g];
}
/**
 * {who, by} a name put down for the town meeting: a subscription to the charter on the table, a charter raised, a
 * ballot, or standing for Mayor. Goals counts the player present on it (the Induction card's meeting row).
 */
export const EV_MEETING = "town.meeting";
function present(ctx: Ctx, who: string, by: "subscription" | "charter" | "ballot" | "candidate"): void {
  if (who === "you") ctx.emit(EV_MEETING, { who, by });
}
export function goodName(g: Good): string { return g === "toolsteel" ? "tool steel" : g; }

/** Credits into a holder ("you", "chest" or a resident). A `src` tag means they came from outside the town's books. */
function give(ctx: Ctx, who: string, n: number, src?: string): void {
  n = Math.round(n);
  if (n <= 0) return;
  const s = town(ctx);
  if (src) bump(s.ledger.src, src, n);
  if (who === "chest") ctx.state.town.chest += n;
  else ctx.credit(who, n, "town");
}
/** Credits out of a holder. A `sink` tag means they leave the town's books. */
function take(ctx: Ctx, who: string, n: number, sink?: string): boolean {
  n = Math.round(n);
  if (n <= 0) return true;
  const s = town(ctx);
  if (who === "chest") { if (ctx.state.town.chest < n) return false; ctx.state.town.chest -= n; }
  else if (!ctx.debit(who, n, "town")) return false;
  if (sink) bump(s.ledger.sink, sink, n);
  return true;
}
/** Crates of a good in a resident's store: the core's store, the person's and every understudy's alike. */
const have = (ctx: Ctx, who: string, g: Good) => ctx.held(who, g);
/**
 * The town's crates in a resident's store (the depth report's third rule): a hold bought on the town's posting for the
 * wall, the footings or the train, or carried home off a dock chalked HOME FOR THE TOWN, is the town's. It may be placed
 * on the scheme or its footings, loaded on the train, or handed back at the gate's price (trade's gate); it goes into no
 * room, course of the monument, charter or monument placing. Kept in the shared flags `town.held.<who>.<good>`, which
 * trade writes too, and never more than the store holds.
 */
const townKey = (who: string, g: Good) => `town.held.${who}.${g}`;
/** For the measuring scripts only: `on` false is the rule before (no crate in a store is the town's). */
export const TOWN_CRATES: { on: boolean } = { on: true };
export function townHeld(ctx: Ctx, who: string, g: Good): number {
  if (!TOWN_CRATES.on) return 0;
  const v = Number(ctx.state.flags?.[townKey(who, g)] ?? 0);
  return Math.max(0, Math.min(Number.isFinite(v) ? Math.floor(v) : 0, have(ctx, who, g)));
}
/** Crates of `g` in `who`'s store that are their own: what a room, a course, a charter or the monument may take. */
export const free = (ctx: Ctx, who: string, g: Good) => have(ctx, who, g) - townHeld(ctx, who, g);
function setTownHeld(ctx: Ctx, who: string, g: Good, n: number): void {
  const k = townKey(who, g), v = Math.max(0, Math.min(n, have(ctx, who, g)));
  if (v > 0) ctx.state.flags[k] = v; else delete ctx.state.flags[k];
}
/**
 * Take crates from a resident's store into the town's works (the wall, the train, a charter). The town's ledger counts
 * the understudies' stores among its holdings and the person's store outside them, so crates crossing the person's
 * store are booked. `forTown`: the scheme, its footings or the train, which take the town's crates first.
 */
function takeCrates(ctx: Ctx, who: string, g: Good, n: number, forTown = false): boolean {
  const was = townHeld(ctx, who, g);
  if (!forTown && have(ctx, who, g) - was < n) return false;
  if (!ctx.unstock(who, g, n)) return false;
  setTownHeld(ctx, who, g, forTown ? was - n : was);
  if (who === "you") bump(town(ctx).ledger.gSrc, "player", n);
  return true;
}
function giveCrates(ctx: Ctx, who: string, g: Good, n: number): void {
  ctx.stock(who, g, n);
  if (who === "you") bump(town(ctx).ledger.gSink, "player", n);
}
function minute(ctx: Ctx, text: string): void {
  const s = town(ctx);
  s.minutes.push({ shift: ctx.state.clock.shift, text, era: ctx.state.clock.era });
  if (s.minutes.length > 40) s.minutes.splice(0, s.minutes.length - 40);
}

// ---------------------------------------------------------------- the calendar

export const weekStart = (ctx: Ctx, shift = ctx.state.clock.shift) => shift - (shift % SHIFTS_PER_WEEK);
const at = (ctx: Ctx, day: number, whistle: number, shift = ctx.state.clock.shift) => weekStart(ctx, shift) + day * SHIFTS_PER_DAY + whistle;
/** Town meetings: the last Sunday of each fortnight, 14.00 (weeks 2, 4, 6 and 8). */
export function isMeeting(ctx: Ctx, shift = ctx.state.clock.shift): boolean {
  return ctx.day(shift) === 6 && ctx.whistle(shift) === 1 && ctx.week(shift) % 2 === 0;
}
export function nextMeeting(ctx: Ctx, shift = ctx.state.clock.shift): number {
  let wk = ctx.week(shift);
  for (;;) {
    if (wk % 2 === 0) {
      const m = (wk - 1) * SHIFTS_PER_WEEK + 6 * SHIFTS_PER_DAY + 1;
      if (m >= shift) return m;
    }
    wk++;
  }
}
/** The Company is up from the gate (the Audit's last fortnight): schemes stop and the monument course is open. */
export const march = (ctx: Ctx): boolean => ctx.mod(MOD.auditMarch, 0) >= 1;
const auditInPlay = (ctx: Ctx): boolean => ctx.systems().some((x) => x.id === "audit");
/** The shift at which the next scheme's scaffold goes up: the next Monday 06.00 that the Company's march does not cover. */
export function opensAt(ctx: Ctx, shift = ctx.state.clock.shift): number {
  const mon = weekStart(ctx, shift) + SHIFTS_PER_WEEK;
  const per = SHIFTS_PER_WEEK * WEEKS_PER_ERA;
  if (march(ctx) || (auditInPlay(ctx) && mon >= per - 2 * SHIFTS_PER_WEEK)) return per;
  return mon;
}
/** "Sunday 14.00, Week 4": the clock's label without the era, for a shift that may lie past the era's end. */
export function whenShort(ctx: Ctx, shift: number): string {
  const per = SHIFTS_PER_WEEK * WEEKS_PER_ERA;
  const s = shift % per;
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  return `${days[Math.floor((s % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]} ${["06.00", "14.00", "22.00"][s % SHIFTS_PER_DAY]}, Week ${Math.floor(s / SHIFTS_PER_WEEK) + 1}`;
}

// ---------------------------------------------------------------- the wall

export const built = (s: TownSlice, key: string) => s.schemes.some((x) => x.key === key && x.toppedOut !== undefined);
export const current = (s: TownSlice): Scheme | undefined => s.schemes.find((x) => x.toppedOut === undefined);
export const filledCount = (sc: Scheme) => sc.rows.reduce((a, r) => a + r.slots.filter((x) => x.by).length, 0);
export const slotCount = (sc: Scheme) => sc.rows.reduce((a, r) => a + r.slots.length, 0);
export function isOpen(sc: Scheme, r: number, i: number): boolean {
  const slot = sc.rows[r]?.slots[i];
  if (!slot || slot.by) return false;
  if (r === 0) return true;
  const below = sc.rows[r - 1]!.slots[i];
  return !below || !!below.by;
}
export function openSlots(sc: Scheme, g?: Good): { r: number; i: number }[] {
  const out: { r: number; i: number }[] = [];
  sc.rows.forEach((row, r) => row.slots.forEach((slot, i) => { if ((!g || slot.g === g) && isOpen(sc, r, i)) out.push({ r, i }); }));
  return out;
}
/** Residents from other streets whose crates sit beside or under this slot: each is a bond. */
export function bondsAt(ctx: Ctx, sc: Scheme, r: number, i: number, who: string): string[] {
  if (who === "chest") return [];
  const mine = streetIdx(ctx, who);
  const out: string[] = [];
  for (const [rr, ii] of [[r, i - 1], [r, i + 1], [r - 1, i]] as const) {
    const by = sc.rows[rr]?.slots[ii]?.by;
    if (by && by !== "chest" && streetIdx(ctx, by) !== mine) out.push(by);
  }
  return out;
}
function bestSlot(ctx: Ctx, sc: Scheme, g: Good, who: string): { r: number; i: number } | undefined {
  let best: { r: number; i: number } | undefined, score = -1;
  for (const o of openSlots(sc, g)) {
    const b = bondsAt(ctx, sc, o.r, o.i, who).length;
    if (b > score) { best = o; score = b; }
  }
  return best;
}
export const bondValue = (s: TownSlice) => (built(s, "footbridge") ? 2 : 1);

/** A resident's crates on the wall or the monument this week: the roll the Baths read, and the by-law on working shares. */
const weekIndex = (ctx: Ctx) => ctx.state.clock.era * WEEKS_PER_ERA + ctx.week();
function handOn(ctx: Ctx, who: string, n: number): void {
  const s = town(ctx);
  bump((s.weekHands ??= {}), who, n);
  (s.lastPlaced ??= {})[who] = weekIndex(ctx);
}

// ---------------------------------------------------------------- held shares (neighbours.md)

/** This week's book of what each resident has given; a fresh book each Monday. */
export function weekBook(ctx: Ctx): WeekBook {
  const s = town(ctx);
  const idx = weekIndex(ctx);
  if (!s.wk || s.wk.idx !== idx) s.wk = { idx, wall: {}, at: {}, train: {}, charter: {} };
  return s.wk;
}
/** From Friday 06.00 any resident may give one share more. Until then a hand's share is held for them. */
export const released = (ctx: Ctx, shift = ctx.state.clock.shift): boolean => ctx.day(shift) >= SHARES.releaseDay;
/** Shares of one job a resident may give in the week so far. */
export const sharesAllowed = (ctx: Ctx): number => (released(ctx) ? SHARES.week : SHARES.early);
/** Residents in the order the town lists them. */
const inTownOrder = (ctx: Ctx, ids: Iterable<string>): string[] => {
  const want = new Set(ids);
  return ctx.state.residents.map((r) => r.id).filter((id) => want.has(id));
};
/** Hands counted for a cut: the hands by name, never fewer than a third of the lamps lit, and never none. */
export function countHands(ctx: Ctx, named: number): number {
  return Math.max(1, named, Math.ceil(ctx.lampsLit().length * SHARES.handsFloor));
}
/** A job's size: plan times hands over 24, rounded up. A share: the size over the hands, rounded up. */
export const sizeFor = (plan: number, counted: number): number => Math.ceil((plan * counted) / SHARES.townOf);
export const shareOf = (size: number, counted: number): number => Math.max(1, Math.ceil(size / Math.max(1, counted)));
/** A scheme's rows at plan: footings and frame of four crates a bay, the fit-out as the Gas Holder and the dampers leave it. */
export function planRows(ctx: Ctx, key: string): [number, number, number] {
  const def = SCHEME_BY_KEY[key]!;
  const len = def.width * SLOTS_PER_BAY;
  return [len, len, Math.max(def.width * 2, Math.round(len * ctx.mod(MOD.fitOut, 1)))];
}
export const planOf = (ctx: Ctx, key: string): number => planRows(ctx, key).reduce((a, b) => a + b, 0);
/** A scheme's size for so many hands: never under twelve crates, or four a hand where fewer than three are counted; never over its plan. */
export const schemeSize = (plan: number, counted: number): number =>
  Math.min(plan, Math.max(Math.min(SHARES.schemeMin, SHARES.schemeHand * Math.max(1, counted)), sizeFor(plan, counted)));
/**
 * The wall's hands by name. In an era's first week, everyone whose lamp is lit. Otherwise whoever placed on the last
 * scheme topped out, or on this one if it carries over, or laid its footings.
 */
export function wallHands(ctx: Ctx, sc?: Scheme): string[] {
  const s = town(ctx);
  if (ctx.week() === 1) return ctx.lampsLit();
  const ids = new Set<string>();
  const last = lastBuilt(s);
  if (last && last !== sc) for (const w of Object.keys(last.crates)) ids.add(w);
  if (sc) for (const w of Object.keys(sc.crates)) ids.add(w);
  for (const l of s.footings?.lays ?? []) ids.add(l.who);
  ids.delete("chest");
  const out = inTownOrder(ctx, ids);
  return out.length ? out : ctx.lampsLit();
}
/** Monday's cut of a scheme: its plan, its hands, and its size and share. */
function cutFor(ctx: Ctx, key: string, sc?: Scheme): Cut {
  const hands = wallHands(ctx, sc);
  const counted = countHands(ctx, hands.length);
  const plan = planOf(ctx, key);
  const size = schemeSize(plan, counted);
  return { plan, size, hands, counted, share: shareOf(size, counted), at: ctx.state.clock.shift, week: weekIndex(ctx) };
}
/** Row lengths for a scheme of `size` crates, in the plan's proportions, never longer above than below. */
function rowLens(plan: [number, number, number], size: number): [number, number, number] {
  const total = plan[0] + plan[1] + plan[2];
  const lens = plan.map((l) => Math.floor((size * l) / total)) as [number, number, number];
  let left = size - (lens[0] + lens[1] + lens[2]);
  for (let r = 0; left > 0; r = (r + 1) % 3) { lens[r]++; left--; }
  for (let r = 0; r < 3; r++) lens[r] = Math.max(1, Math.min(lens[r]!, r ? lens[r - 1]! : lens[r]!));
  return lens;
}
/**
 * A scheme not finished by Sunday is cut again on Monday among the hands it then has. What is placed stays, closed up
 * to the left of each row; the rest of the scheme is redrawn to the new size, which never falls to what is placed.
 */
function recut(ctx: Ctx, sc: Scheme): void {
  const def = SCHEME_BY_KEY[sc.key]!;
  const cut = cutFor(ctx, sc.key, sc);
  const placed = sc.rows.map((row) => row.slots.filter((x) => x.by));
  const waiting = sc.rows.map((row) => row.slots.filter((x) => !x.by));
  const filled = placed.reduce((a, r) => a + r.length, 0);
  // The scheme comes to the new cut, never to what is placed: each row keeps its crates, and the places still open are
  // added a row at a time where the plan's proportions most want them, never longer above than below. (town5: the old
  // recut grew a carried-over scheme every Monday when its crates sat low, and redrew every open place's good, so a
  // hold carried for one no longer fitted; a town of three lost weeks to both.)
  const target = Math.max(cut.size, filled + 1);
  const want = rowLens(planRows(ctx, sc.key), target);
  const lens = placed.map((p) => p.length) as [number, number, number];
  const may = (r: number) => r === 0 || lens[r]! < lens[r - 1]!;
  while (lens[0] + lens[1] + lens[2] < target) {
    const r = [0, 1, 2].filter(may).sort((a, b) => (want[b]! - lens[b]!) - (want[a]! - lens[a]!) || a - b)[0]!;
    lens[r]++;
  }
  // The open places keep the goods they asked for; only new places are drawn.
  const rnd = ctx.rng(`town.recut.${sc.key}.${cut.week}`);
  sc.rows = sc.rows.map((row, r) => {
    const kept = waiting[r]!.slice(0, Math.max(0, lens[r]! - placed[r]!.length));
    const more = lens[r]! - placed[r]!.length - kept.length;
    return { name: row.name, slots: [...placed[r]!, ...kept, ...Array.from({ length: more }, () => ({ g: def.mix[r]![Math.floor(rnd() * def.mix[r]!.length)]!, by: null }))] };
  });
  const size = slotCount(sc);
  sc.cut = { ...cut, size, share: shareOf(size - filled, cut.counted) };
}
/** Crates a resident may still place on the scheme under scaffold this week. */
export function wallRoom(ctx: Ctx, who: string): number {
  const sc = current(town(ctx));
  if (!sc || march(ctx)) return 0;
  const share = sc.cut?.share ?? slotCount(sc);
  return Math.max(0, sharesAllowed(ctx) * share - (weekBook(ctx).wall[who] ?? 0));
}
/** Book crates a resident gave to the wall this week. */
function gaveWall(ctx: Ctx, who: string, n: number, share = current(town(ctx))?.cut?.share ?? 0, toppedOut = false): void {
  if (who === "chest" || n <= 0) return;
  const b = weekBook(ctx);
  const before = b.wall[who] ?? 0;
  bump(b.wall, who, n);
  b.at[who] = ctx.state.clock.shift;
  // A resident's share at the wall is met when this week's crates reach it, or when their crate tops the scheme out.
  if (share > 0 && before < share && (before + n >= share || toppedOut)) ctx.emit(EV.wantMet, { who, id: WANT.wall });
}
/** Why a resident may place no more this week, in the scheme's words. */
export function wallRefusal(ctx: Ctx, who: string): string {
  const sc = current(town(ctx));
  const share = sc?.cut?.share ?? 0;
  const gave = weekBook(ctx).wall[who] ?? 0;
  if (released(ctx) || gave >= SHARES.week * share) return `${who === "you" ? "You have" : `${nameOf(ctx, who)} has`} given two shares this week, ${plural(gave, "crate")}. Nobody gives more than two shares of a scheme in a week.`;
  return `${who === "you" ? "You have" : `${nameOf(ctx, who)} has`} given a share this week, ${plural(gave, "crate")}. The other shares are held for their hands to Thursday 22.00. From Friday 06.00 any resident may give one share more.`;
}

/** "Era 1, Week 3, Tuesday 14.00" for a whistle of a given era: a record kept across the Audit names its own era. */
export function whenIn(ctx: Ctx, shift: number, era = ctx.state.clock.era): string {
  const [dayTime, wk] = whenShort(ctx, shift).split(", ");
  return `Era ${era}, ${wk}, ${dayTime}`;
}
/** "Monday 06.00": a whistle of this week without its week. */
const dayTime = (ctx: Ctx, shift: number): string => whenShort(ctx, shift).replace(/, Week \d+$/, "");
/** "Lamp out since Tuesday": when a resident's lamp went out, if it has; the day only within the week, else the week. */
export function lampOut(ctx: Ctx, who: string): string | null {
  if (ctx.lampLit(who)) return null;
  const at = ctx.lastSeen(who);
  if (!at) return "Lamp out.";
  const out = at.shift + LAMP_WHISTLES;
  const nowAbs = ctx.state.clock.shift + (ctx.state.clock.era - at.era) * SHIFTS_PER_WEEK * WEEKS_PER_ERA;
  if (at.era === ctx.state.clock.era && nowAbs - out < SHIFTS_PER_WEEK) return `Lamp out since ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][ctx.day(out)]}.`;
  return at.era === ctx.state.clock.era ? `Lamp out since Week ${ctx.week(out)}.` : "Lamp out since the Audit.";
}
const pron = (ctx: Ctx, who: string): string => (who === "you" ? "you" : PRONOUN[ctx.resident(who)?.name ?? ""] ?? "them");
/**
 * The scheme's roll as its screen lists the town (neighbours.md): every resident by name, with what they have given of
 * their share this week, or the share held for them, or the share open to them.
 */
export function rollLines(ctx: Ctx): string[] {
  const s = town(ctx);
  const sc = current(s);
  if (!sc?.cut) return [];
  const c = sc.cut;
  const def = SCHEME_BY_KEY[sc.key]!;
  const b = weekBook(ctx);
  const rel = released(ctx);
  const filled = filledCount(sc);
  const carried = sc.opened < weekStart(ctx);
  const head = `${def.name.toUpperCase().padEnd(18)}plan ${c.plan} crates. ${carried ? "Carried over and cut again" : "Cut"} for ${plural(c.counted, "hand")}: ${c.size} crates${carried ? `, ${filled} placed` : ""}, ${c.share} a share.`;
  const w = Math.max(10, ...ctx.state.residents.map((r) => nameOf(ctx, r.id).length + 2));
  const out = [head];
  for (const r of ctx.state.residents) {
    const id = r.id, n = b.wall[id] ?? 0;
    const name = nameOf(ctx, id).padEnd(w);
    const onCut = c.hands.includes(id);
    const lamp = lampOut(ctx, id);
    if (n > 0) {
      const given = n <= c.share ? `${n} of ${c.share}` : `${c.share} of ${c.share}, ${n - c.share} of a second`;
      out.push(`${name}${given.padEnd(9)}${dayTime(ctx, b.at[id] ?? ctx.state.clock.shift)}`);
    } else if (onCut && !rel) {
      out.push(`${name}${`0 of ${c.share}`.padEnd(9)}held for ${pron(ctx, id)} to Thursday 22.00.${lamp ? ` ${lamp}` : ""}`);
    } else if (onCut) {
      out.push(`${name}${`0 of ${c.share}`.padEnd(9)}held to Thursday 22.00, not placed.${lamp ? ` ${lamp}` : ""}`);
    } else {
      out.push(`${name}not on Monday's cut. One share is open to ${pron(ctx, id)}.${lamp ? ` ${lamp}` : ""}`);
    }
  }
  out.push(rel ? "Since Friday 06.00 any resident may give one share more." : "From Friday 06.00 any resident may give one share more.");
  return out;
}

// ---------------------------------------------------------------- footings

/** The share a resident lays as footings of the next scheme: the next scheme's share as Monday will cut it. */
export function footShare(ctx: Ctx): number {
  const s = town(ctx);
  if (s.footings) return s.footings.share;
  const key = s.named?.key ?? drawLeft(s)[0] ?? s.draw[0];
  if (!key) return 0;
  const counted = countHands(ctx, wallHands(ctx).length);
  return shareOf(schemeSize(planOf(ctx, key), counted), counted);
}
/** Goods footings take: what the next scheme's footings row takes. */
export function footGoods(s: TownSlice): Good[] {
  const key = s.named?.key ?? drawLeft(s)[0] ?? s.draw[0];
  return key ? [...new Set(SCHEME_BY_KEY[key]!.mix[0])] : ["grit", "plate"];
}
/**
 * Once a scheme has topped out, a resident who has not placed that week lays one share as footings of the next, under
 * their name on that scheme's roll. Nobody who comes to build is turned away.
 */
export function footingsRoom(ctx: Ctx, who: string): number {
  const s = town(ctx);
  if (current(s) || march(ctx) || wallDone(s) || !s.draw.length) return 0;
  if ((weekBook(ctx).wall[who] ?? 0) > 0) return 0;
  return footShare(ctx);
}
export function layFootings(ctx: Ctx, who: string, g: Good, n: number): string | null {
  const s = town(ctx);
  const room = footingsRoom(ctx, who);
  if (room <= 0) {
    if (current(s)) return "A scheme stands under scaffold. Footings are laid only once it has topped out.";
    if ((weekBook(ctx).wall[who] ?? 0) > 0) return "Footings are laid by residents who have not placed this week.";
    return "No scheme is named to lay footings for.";
  }
  if (!footGoods(s).includes(g)) return `The footings take ${footGoods(s).map(goodName).join(" or ")}.`;
  n = Math.min(n, room, have(ctx, who, g));
  if (n <= 0 || !takeCrates(ctx, who, g, n, true)) return `You have no ${goodName(g)} in your store.`;
  const f: Footings = (s.footings ??= { share: room, lays: [] });
  f.lays.push({ who, g, n, at: ctx.state.clock.shift });
  gaveWall(ctx, who, n, f.share);
  handOn(ctx, who, n);
  if (who === "you") s.placedWeek = ctx.week();
  const key = s.named?.key;
  ctx.emit(EV.placed, { who, crates: n, schemeId: key ?? "footings" });
  if (who === "you") publishOffer(ctx);
  return null;
}
/** The footings laid go into the new scheme's footings row, under their layers' names, before anyone else places. */
function applyFootings(ctx: Ctx, sc: Scheme): void {
  const s = town(ctx);
  const f = s.footings;
  s.footings = null;
  if (!f) return;
  const row = sc.rows[0]!;
  for (const lay of f.lays) {
    for (let k = 0; k < lay.n; k++) {
      let i = row.slots.findIndex((x) => !x.by);
      if (i < 0) { row.slots.push({ g: lay.g, by: null }); i = row.slots.length - 1; }
      row.slots[i]!.g = lay.g;
      putCrate(ctx, sc, 0, i, lay.who, true);
    }
  }
  if (sc.cut) sc.cut.size = slotCount(sc);
}

/** Put one crate on a slot. Returns the shares it earned the placer. The caller has already taken the crate. */
function putCrate(ctx: Ctx, sc: Scheme, r: number, i: number, who: string, footing = false): { shares: number; bonds: string[]; last: boolean } {
  const s = town(ctx);
  const slot = sc.rows[r]!.slots[i]!;
  slot.by = who;
  const last = filledCount(sc) === slotCount(sc);
  bump(sc.crates, who);
  bump(s.totals.placed, who);
  bump(s.fort.placed, who);
  if (who === "chest") { if (last) { sc.lastBy = "chest"; topOut(ctx, sc); } return { shares: 0, bonds: [], last }; }
  const bonds = bondsAt(ctx, sc, r, i, who);
  const bv = bondValue(s);
  let gained = last ? 0 : 1;
  for (const n of bonds) {
    gained += bv;
    bump(sc.shares, n, bv); bump(sc.bonds, n); bump(s.fort.shares, n, bv);
    bump(sc.bonds, who);
  }
  if (gained) { bump(sc.shares, who, gained); bump(s.fort.shares, who, gained); }
  if (s.prize?.key === "wallMoney" && ctx.state.town.chest >= T.wallMoney) { take(ctx, "chest", T.wallMoney); give(ctx, who, T.wallMoney); }
  // Footings were booked to their layer's week when they were laid.
  if (!footing) {
    if (who === "you") s.placedWeek = ctx.week();
    handOn(ctx, who, 1);
    orderPays(ctx, who, slot.g, 1, "wall", sc.key);
  }
  if (last) { sc.lastBy = who; topOut(ctx, sc); }
  return { shares: gained, bonds, last };
}

export type PlaceResult = { ok: true; shares: number; bonds: string[]; last: boolean; crates: number } | { ok: false; why: string };
/** The player places crates of one good: on a chosen slot, or on the open slots that make the most bonds. */
export function playerPlace(ctx: Ctx, g: Good, n = 1, slot?: { r: number; i: number }): PlaceResult {
  const s = town(ctx);
  let sc = current(s);
  if (sc && march(ctx)) return { ok: false, why: "Schemes are stopped while the Company is up from the gate. The monument course is open." };
  if (!sc) return { ok: false, why: s.named ? `No scheme is under scaffold. The ${SCHEME_BY_KEY[s.named.key]!.name} goes up ${whenShort(ctx, opensAt(ctx))}.` : "No scheme is under scaffold. The next is being chosen." };
  const room = wallRoom(ctx, "you");
  if (room <= 0) return { ok: false, why: wallRefusal(ctx, "you") };
  n = Math.min(n, room);
  let shares = 0, crates = 0, last = false;
  const bonds: string[] = [];
  const share = sc.cut?.share ?? 0;
  for (let k = 0; k < n; k++) {
    if (!sc || sc.toppedOut !== undefined) break;
    const at = k === 0 && slot ? slot : bestSlot(ctx, sc, g, "you");
    if (!at || !isOpen(sc, at.r, at.i) || sc.rows[at.r]!.slots[at.i]!.g !== g) {
      if (crates) break;
      return { ok: false, why: `No open place takes ${goodName(g)} just now.` };
    }
    if (!takeCrates(ctx, "you", g, 1, true)) {
      if (crates) break;
      return { ok: false, why: `You have no ${goodName(g)} in your store.` };
    }
    const res = putCrate(ctx, sc, at.r, at.i, "you");
    gaveWall(ctx, "you", 1, share, res.last);
    shares += res.shares; bonds.push(...res.bonds); crates++;
    if (res.last) { last = true; break; }
  }
  if (crates) ctx.emit(EV.placed, { who: "you", crates, schemeId: sc!.key });
  publishOffer(ctx);
  return { ok: true, shares, bonds, last, crates };
}

/** A scheme's rows, cut to `size` crates in the plan's proportions. The fit-out follows MOD.fitOut at the cut. */
function rowsFor(ctx: Ctx, key: string, no: number, size: number): Row[] {
  const def = SCHEME_BY_KEY[key]!;
  const rnd = ctx.rng(`town.rows.${key}.${no}`);
  const lens = rowLens(planRows(ctx, key), size);
  const names = ["Footings", "Frame", "Fit-out"] as const;
  return names.map((name, r) => ({
    name, slots: Array.from({ length: lens[r]! }, () => ({ g: def.mix[r]![Math.floor(rnd() * def.mix[r]!.length)]!, by: null })),
  }));
}

export function openScheme(ctx: Ctx, key: string, chosenBy: string): Scheme {
  const s = town(ctx);
  const def = SCHEME_BY_KEY[key]!;
  const sc: Scheme = { key, no: s.schemes.length + 1, rows: [], shares: {}, crates: {}, bonds: {}, opened: ctx.state.clock.shift, chosenBy, paid: 0 };
  sc.cut = cutFor(ctx, key);
  sc.rows = rowsFor(ctx, key, sc.no, sc.cut.size);
  s.schemes.push(sc);
  s.draw = []; s.pickBy = -1; s.named = null; delete s.struck;
  const laid = (s.footings?.lays ?? []).reduce((a, l) => a + l.n, 0);
  applyFootings(ctx, sc);
  const foot = tally(sc.rows[0]!.slots.filter((x) => !x.by).map((x) => x.g));
  const how = chosenBy === "lot" ? "Drawn by lot" : `Chosen by the Clerk of Works, ${nameOf(ctx, chosenBy)}`;
  const c = sc.cut;
  ctx.notice(`Scheme ${sc.no}: the ${def.name} goes up on the ${bayLabel(key)}. ${how}. Plan ${c.plan} crates, cut for ${plural(c.counted, "hand")}: ${c.size} crates, ${c.share} a share.${laid ? ` ${plural(laid, "crate")} of footings laid already.` : ""}${foot ? ` Footings still open: ${foot}.` : ""}`, { place: "town", cause: chosenBy === "lot" ? "The lot" : nameOf(ctx, chosenBy), kind: "board" });
  minute(ctx, `Scheme ${sc.no}, the ${def.name}, opened. ${how}.`);
  if (chosenBy !== "lot") ctx.enter(`Chose the ${def.name} for the wall`, nameOf(ctx, chosenBy), { place: "town" });
  return sc;
}
export function bayLabel(key: string): string {
  const d = SCHEME_BY_KEY[key]!;
  return `${["lower", "middle", "upper"][d.terrace]} terrace, bays ${d.terrace * BAYS_PER_TERRACE + d.bay + 1} to ${d.terrace * BAYS_PER_TERRACE + d.bay + d.width}`;
}
export function tally(gs: Good[]): string {
  const m: Record<string, number> = {};
  for (const g of gs) bump(m, g);
  return Object.entries(m).map(([g, n]) => qty(n, g as Good)).join(", ");
}
/** What a scheme still needs, by good. */
export function stillNeeds(sc: Scheme): Partial<Record<Good, number>> {
  const out: Partial<Record<Good, number>> = {};
  for (const r of sc.rows) for (const x of r.slots) if (!x.by) out[x.g] = (out[x.g] ?? 0) + 1;
  return out;
}

export const lastBuilt = (s: TownSlice): Scheme | undefined => [...s.schemes].reverse().find((x) => x.toppedOut !== undefined);
/** What is left of the draw once the schemes struck by down tools are taken out. */
export const drawLeft = (s: TownSlice): string[] => s.draw.filter((k) => !(s.struck ?? []).includes(k));
/** A resident Clerk picks the scheme whose goods their street brings in. */
function simPick(ctx: Ctx, clerk: string, from: string[]): string {
  const mine = STREET_GOODS[streetIdx(ctx, clerk)] ?? [];
  const score = (k: string) => SCHEME_BY_KEY[k]!.mix.flat().filter((g) => mine.includes(g)).length * 10 + SCHEME_BY_KEY[k]!.takings / 10;
  return [...from].sort((a, b) => score(b) - score(a))[0]!;
}
/**
 * Name the scheme for next Monday. A Clerk's choice may be refused until its scaffold goes up: residents who placed a
 * crate on the scheme just topped out can down tools, and if a third of them do the Clerk chooses again from the two left.
 */
function nameScheme(ctx: Ctx, key: string, by: string, final = false): void {
  const s = town(ctx);
  const def = SCHEME_BY_KEY[key]!;
  const last = lastBuilt(s);
  const eligible = by === "lot" || final || !last ? [] : Object.keys(last.crates).filter((w) => w !== "chest" && w !== by);
  const struck = s.struck ?? [];
  s.named = { key, by, at: ctx.state.clock.shift, eligible, refusers: [], struck, ...(final ? { final: true } : {}) };
  const opens = whenShort(ctx, opensAt(ctx));
  const no = s.schemes.length + 1;
  if (by === "lot") ctx.notice(`Scheme ${no} is drawn by lot: the ${def.name}. Its scaffold goes up ${opens}.`, { place: "town", cause: "The lot", kind: "board" });
  else {
    const others = s.draw.filter((k) => k !== key && !struck.includes(k)).map((k) => SCHEME_BY_KEY[k]!.name);
    ctx.notice(`The Clerk of Works, ${nameOf(ctx, by)}, names the ${def.name} for Scheme ${no}${others.length ? `, over the ${others.join(" and the ")}` : ""}. Its scaffold goes up ${opens}.${eligible.length ? ` Until then those who placed a crate on the ${SCHEME_BY_KEY[last!.key]!.name} may down tools: ${strikeNeed(s)} of ${eligible.length} strike the choice.` : final ? " The second choice stands." : ""}`,
      { place: "town", cause: nameOf(ctx, by), kind: "board" });
  }
  minute(ctx, `Scheme ${no} named: the ${def.name}, ${by === "lot" ? "by lot" : `by the Clerk of Works, ${nameOf(ctx, by)}`}.`);
}
/** Draw three unbuilt schemes and name one of them for next Monday: by lot until the Clerk exists, then by the Clerk. */
export function drawNext(ctx: Ctx): void {
  const s = town(ctx);
  const left = SCHEMES.filter((d) => !s.schemes.some((x) => x.key === d.key));
  s.named = null; delete s.struck;
  if (!left.length) { s.draw = []; openMonument(ctx); return; }
  const rnd = ctx.rng("town.draw");
  const pool = [...left];
  let draw: string[] = [];
  while (draw.length < 3 && pool.length) draw.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!.key);
  // Terraces in rotation, a by-law: no scheme on the terrace just built on while the draw holds one on another.
  const prev = lastBuilt(s);
  if (s.bylaw?.key === "terraceTurn" && prev) {
    const t = SCHEME_BY_KEY[prev.key]!.terrace;
    const other = draw.filter((k) => SCHEME_BY_KEY[k]!.terrace !== t);
    if (other.length) draw = other;
  }
  s.draw = draw;
  s.pickBy = opensAt(ctx);
  const t = s.chairs.clerk;
  const clerk = s.founded.clerk && t && t.until > ctx.state.clock.shift ? t.holder : undefined;
  if (!clerk) { nameScheme(ctx, draw[0]!, "lot"); return; }
  if (clerk === "you") {
    s.clerkAsked = draw.join(",");
    ctx.notice(`You hold the Clerk's chair. Name the next scheme: ${draw.map((k) => SCHEME_BY_KEY[k]!.name).join(", ")}. Its scaffold goes up ${whenShort(ctx, s.pickBy)}; the lot draws then if you have named none.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    return;
  }
  nameScheme(ctx, simPick(ctx, clerk, draw), clerk);
}
/**
 * Whether the person, as Clerk, may name the next scheme now: a draw stands, no scaffold is up, and nothing is named
 * but by the lot. A scheme the lot drew before the town had a Clerk (or while the chair stood empty) is the Clerk's to
 * name again until its scaffold goes up; one the person has named is theirs, and the panel to choose goes.
 */
export function clerkMayPick(ctx: Ctx): boolean {
  const s = town(ctx);
  const t = s.chairs.clerk;
  if (!s.founded.clerk || t?.holder !== "you" || t.until <= ctx.state.clock.shift) return false;
  if (!s.draw.length || current(s) || march(ctx) || wallDone(s)) return false;
  return !s.named || s.named.by === "lot";
}
export function clerkPick(ctx: Ctx, key: string): string | null {
  const s = town(ctx);
  if (s.chairs.clerk?.holder !== "you") return "You do not hold the Clerk's chair.";
  if (current(s) || !drawLeft(s).includes(key)) return "That scheme is not in the draw.";
  if (s.named && s.named.by !== "lot") return `The ${SCHEME_BY_KEY[s.named.key]!.name} is named already, ${s.named.by === "you" ? "by you" : `by ${nameOf(ctx, s.named.by)}`}.`;
  nameScheme(ctx, key, "you", (s.struck ?? []).length > 0);
  return null;
}
/**
 * A Clerk who took up the chair while a draw waits (founded at a meeting, or taking up an empty chair) names the
 * scheme: a resident at the first whistle they look in, over the lot's draw; the person is told once, and the lot's
 * draw stands if they name none by Monday 06.00.
 */
function clerkNames(ctx: Ctx): void {
  const s = town(ctx);
  const t = s.chairs.clerk;
  if (!s.founded.clerk || !t || t.until <= ctx.state.clock.shift || !s.draw.length || current(s) || march(ctx) || wallDone(s)) return;
  if (s.named && s.named.by !== "lot") return;
  if (t.holder === "you") {
    const key = s.draw.join(",");
    if (s.clerkAsked === key) return;
    s.clerkAsked = key;
    ctx.notice(`You hold the Clerk's chair. Name the next scheme from ${drawLeft(s).map((k) => `the ${SCHEME_BY_KEY[k]!.name}`).join(", ")}. ${s.named ? `The lot has drawn the ${SCHEME_BY_KEY[s.named.key]!.name}, and it stands if you name none` : "The lot draws if you name none"} by ${whenShort(ctx, opensAt(ctx))}.`,
      { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    return;
  }
  if (!ctx.present(t.holder)) return;
  const left = drawLeft(s);
  if (left.length) nameScheme(ctx, simPick(ctx, t.holder, left), t.holder, (s.struck ?? []).length > 0);
}

/** How many of the last scheme's builders must down tools to strike the Clerk's choice. */
export function strikeNeed(s: TownSlice): number {
  const n = s.named?.eligible.length ?? (lastBuilt(s) ? Object.keys(lastBuilt(s)!.crates).length : 0);
  return Math.max(2, Math.ceil(n * strikeShare(s)));
}
export const strikeShare = (s: TownSlice): number => (s.bylaw?.key === "quarterDown" ? 0.25 : T.strike);
/** Down tools on the Clerk's choice. Open to those who placed a crate on the scheme just topped out, until the scaffold goes up. */
export function downTools(ctx: Ctx, who: string): string | null {
  const s = town(ctx);
  const n = s.named;
  if (!n || n.by === "lot") return "No Clerk's choice stands to be refused.";
  if (n.final) return "The Clerk's second choice stands.";
  if (n.by === who) return "The choice is your own.";
  if (!n.eligible.includes(who)) return `Only those who placed a crate on the ${SCHEME_BY_KEY[lastBuilt(s)?.key ?? n.key]!.name} may down tools.`;
  if (n.refusers.includes(who)) return "Your tools are down already.";
  n.refusers.push(who);
  if (who === "you") ctx.notice(`${nameOf(ctx, "you")} downs tools on the ${SCHEME_BY_KEY[n.key]!.name}: ${n.refusers.length} of the ${strikeNeed(s)} it takes.`, { place: "town", cause: nameOf(ctx, "you"), kind: "board" });
  checkStrike(ctx);
  return null;
}
function checkStrike(ctx: Ctx): void {
  const s = town(ctx);
  const n = s.named;
  if (!n || n.final || n.by === "lot" || n.refusers.length < strikeNeed(s)) return;
  const def = SCHEME_BY_KEY[n.key]!;
  const names = n.refusers.map((w) => nameOf(ctx, w));
  s.struck = [...n.struck, n.key];
  const left = s.draw.filter((k) => !s.struck!.includes(k));
  ctx.notice(`TOOLS DOWN. ${n.refusers.length} of ${n.eligible.length} builders refuse the ${def.name}: ${names.slice(0, 6).join(", ")}${names.length > 6 ? " and others" : ""}. The Clerk of Works, ${nameOf(ctx, n.by)}, chooses again${left.length ? ` from the ${left.map((k) => SCHEME_BY_KEY[k]!.name).join(" and the ")}` : ""}.`,
    { place: "town", cause: names[0], kind: "hooter" });
  ctx.enter(`Struck the Clerk's choice of the ${def.name}`, names.slice(0, 4).join(", "), { place: "town" });
  minute(ctx, `Tools down on the ${def.name}, ${n.refusers.length} of ${n.eligible.length}: ${names.slice(0, 6).join(", ")}. The Clerk chooses again.`);
  const clerk = n.by;
  s.named = null;
  if (!left.length) { delete s.struck; nameScheme(ctx, def.key, clerk, true); return; }
  // The person chooses again at their next visit, and is told so in their own report.
  if (clerk === "you" && s.chairs.clerk?.holder === "you") { s.clerkAsked = undefined; return; }
  nameScheme(ctx, simPick(ctx, clerk, left), clerk, true);
}
/** The other residents answer a Clerk's choice once, by whether its frame and fit-out take what their street brings in. */
function simDownTools(ctx: Ctx): void {
  const s = town(ctx);
  const n = s.named;
  if (!n || n.by === "lot" || n.final || !n.eligible.length) return;
  const rnd = ctx.rng("town.downtools");
  const def = SCHEME_BY_KEY[n.key]!;
  const mix = new Set<Good>([...def.mix[1], ...def.mix[2]]);
  const clerkCrew = ctx.resident(n.by)?.crewId;
  // Each builder answers once, at the first whistle they look in while the choice stands.
  const asked = Array.isArray(n.asked) ? n.asked : (n.asked = []);
  for (const id of n.eligible) {
    const r = ctx.resident(id);
    if (!r || r.isPlayer || asked.includes(id) || n.refusers.includes(id) || !ctx.present(id)) continue;
    asked.push(id);
    if (r.crewId === clerkCrew) continue;
    // A resident's own crew mostly follows them out.
    if (n.refusers.includes("you") && r.crewId === ctx.state.player.crewId) { if (rnd() < 0.8) n.refusers.push(id); continue; }
    const goods = (STREET_GOODS[Math.max(0, streetIdx(ctx, id))] ?? []).filter((g) => !SCARCE.includes(g));
    const fit = goods.filter((g) => mix.has(g)).length;
    if (rnd() < (fit === 0 ? 0.4 : fit === 1 ? 0.15 : 0.05)) n.refusers.push(id);
  }
  checkStrike(ctx);
}

function applyStanding(ctx: Ctx, key: string): void {
  const f = ctx.state.flags;
  f[`town.built.${key}`] = true;
  switch (key) {
    case "tramShed": ctx.setMod(MOD.tram, 0.8, "Tram Shed"); break;
    case "lampRoom": ctx.setMod(MOD.lamp, 1, "Lamp Room annexe"); break;
    case "railwayHalt": ctx.setMod(MOD.secondExport, 1, "Railway Halt"); break;
    case "gasHolder": ctx.setMod(MOD.fitOut, 0.85, "Gas Holder"); break;
    case "ropeWalk": f["deep.ropeWalk"] = 2; break;
    case "windingHouse": f["offices.firstFloor"] = true; break;
    case "pumpHouse": f["deep.pumpHouse"] = 1; break;
    case "readingRoom": f["trade.ratesEarly"] = true; break;
    case "fireStation": f["lines.fireStation"] = true; break;
    case "schoolhouse": f["town.schoolhouse"] = true; break;
    default: break;
  }
}

function topOut(ctx: Ctx, sc: Scheme): void {
  const s = town(ctx);
  const def = SCHEME_BY_KEY[sc.key]!;
  sc.toppedOut = ctx.state.clock.shift;
  sc.era = ctx.state.clock.era;
  const holders = Object.entries(sc.shares).sort((a, b) => b[1] - a[1]);
  sc.topHolder = holders[0]?.[0];
  const byChest = sc.lastBy === "chest";
  if (sc.lastBy && !byChest) bump(s.totals.stars, sc.lastBy);
  applyStanding(ctx, sc.key);
  if (s.issue?.scheme === sc.key) s.issue = null;
  repayBonds(ctx);
  ctx.emit(EV.toppedOut, { schemeId: sc.key, name: def.name, lastBy: sc.lastBy, topHolder: sc.topHolder });
  const lastName = nameOf(ctx, sc.lastBy);
  ctx.notice(`TOPPING OUT. The ${def.name} (Scheme ${sc.no}) is topped out. ${byChest ? "Last crate commissioned by the Treasurer from the chest" : `Last crate placed by ${lastName}`}. Largest holder: ${nameOf(ctx, sc.topHolder)}, ${holders[0]?.[1] ?? 0}. ${def.effect}`,
    { kind: "hooter", place: "town", cause: byChest ? nameOf(ctx, s.chairs.treasurer?.holder) : lastName });
  if (!byChest) ctx.enter(`Topped out the ${def.name}`, lastName, { place: "town" });
  minute(ctx, `The ${def.name} topped out. Star to ${lastName}; largest holder ${nameOf(ctx, sc.topHolder)}.`);
  if (sc.topHolder) ctx.enter(`Largest holder in the ${def.name}`, nameOf(ctx, sc.topHolder), { place: "town" });
  // The Clerk's chair goes to the largest shareholder of the scheme just raised: not the sitting Clerk, nor a resident in another chair.
  if (s.founded.clerk) {
    const now = ctx.state.clock.shift;
    const prev = s.chairs.clerk?.holder;
    const busy = new Set(Object.entries(s.chairs).filter(([k, t]) => k !== "clerk" && t && t.until > now).map(([, t]) => t!.holder));
    const who = holders.map(([w]) => w).find((w) => w !== prev && !busy.has(w) && canSit(ctx, w));
    if (who) {
      s.chairs.clerk = { holder: who, from: now, until: nextMeeting(ctx, now + 1) };
      s.chairLog.push({ chair: "clerk", who, from: now, until: nextMeeting(ctx, now + 1) });
      if (s.chairLog.length > 40) s.chairLog.splice(0, s.chairLog.length - 40);
      ctx.notice(`${nameOf(ctx, who)} takes the Clerk's chair with a holding of ${sc.shares[who] ?? 0} in the ${def.name}, and picks the next scheme.`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
      minute(ctx, `Clerk of Works: ${nameOf(ctx, who)}, on a holding of ${sc.shares[who] ?? 0} in the ${def.name}.`);
    }
  }
  drawNext(ctx);
}

// ---------------------------------------------------------------- the monument

export const wallDone = (s: TownSlice) => SCHEMES.every((d) => built(s, d.key));
function monumentOf(ctx: Ctx): Monument {
  const s = town(ctx);
  const m = (s.monument ??= { crates: {}, total: 0, week: ctx.week(), weekCrates: 0, eraCrates: 0, eraHands: {}, eras: [] });
  m.eraCrates ??= 0; m.eraHands ??= {}; m.eras ??= [];
  return m;
}
/** The wall is finished: the monument is open every week from now on. */
function openMonument(ctx: Ctx): void {
  const s = town(ctx);
  if (s.wallDoneTold) return;
  s.wallDoneTold = true;
  monumentOf(ctx);
  ctx.notice(`The wall is finished: all ${SCHEMES.length} schemes stand. The town's works go on at the monument, every week. Any crate of any good adds to it, ${T.course} crates to a course, and every hand is cut into its plaque.`, { kind: "hooter", place: "town", cause: "The town" });
  minute(ctx, "The wall finished. The monument is open every week.");
}
/** The monument takes crates in the Audit's last fortnight, and in any week once the wall is finished. */
export const monumentOpen = (ctx: Ctx): boolean => march(ctx) || wallDone(town(ctx));
export const monumentCourses = (s: TownSlice) => Math.floor((s.monument?.total ?? 0) / T.course);
/** Put crates on the monument. It has no fixed size and pays no shares: a course every T.course crates, and a name on the plaque. */
export function placeMonument(ctx: Ctx, who: string, g: Good, n: number): string | null {
  const s = town(ctx);
  if (!monumentOpen(ctx)) return "The monument course opens when the Audit is two weeks off, and for good when the wall is finished.";
  monumentOf(ctx);
  n = Math.min(n, free(ctx, who, g));
  if (n <= 0 || !takeCrates(ctx, who, g, n)) return townHeld(ctx, who, g) ? `The ${goodName(g)} in your store is the town's: for the scheme, the train or the gate.` : `You have no ${goodName(g)} in your store.`;
  bump(s.ledger.gSink, "monument", n);
  bump(s.totals.placed, who, n);
  if (who === "you") s.placedWeek = ctx.week();
  handOn(ctx, who, n);
  raiseMonument(ctx, who, n);
  ctx.emit(EV.placed, { who, crates: n, schemeId: "monument" });
  if (who === "you") publishOffer(ctx);
  return null;
}
/**
 * The monument's list, open the whole era: credits at POSTING.crateWorth for a crate's worth of height, a course for
 * 960 cr, each under its givers' names. The credits leave the town's books; nothing is bought at the gate for it.
 */
export function giveMonument(ctx: Ctx, who: string, credits: number): string | null {
  const worth = POSTING.crateWorth;
  const n = Math.floor(credits / worth);
  if (n <= 0) return `The list takes ${worth} cr for a crate's worth of height.`;
  if (!take(ctx, who, n * worth, "monument")) return "Not enough credits.";
  const m = monumentOf(ctx);
  bump((m.listed ??= {}), who, n * worth);
  raiseMonument(ctx, who, n);
  return null;
}
/** Height on the monument under a name, by crate or by the list. */
function raiseMonument(ctx: Ctx, who: string, n: number): void {
  const m = monumentOf(ctx);
  bump(m.crates, who, n);
  if (m.week !== ctx.week()) { m.week = ctx.week(); m.weekCrates = 0; }
  m.weekCrates += n;
  m.eraCrates += n; bump(m.eraHands, who, n);
  // Course by course: every giver to a course is kept with it, and told when it closes.
  for (let left = n; left > 0;) {
    const k = Math.min(left, T.course - (m.total % T.course));
    bump((m.rising ??= {}), who, k);
    m.total += k;
    left -= k;
    if (m.total % T.course === 0) closeCourse(ctx, m, who);
  }
}
/** A course of the monument closes: its givers are cut with it, and each of them has a want met. */
function closeCourse(ctx: Ctx, m: Monument, who: string): void {
  const no = Math.floor(m.total / T.course);
  const givers = Object.entries(m.rising ?? {}).sort((a, b) => b[1] - a[1]).map(([w, k]) => ({ who: w, name: nameOf(ctx, w), n: k }));
  (m.courses ??= []).push({ n: no, era: ctx.state.clock.era, shift: ctx.state.clock.shift, closedBy: who, closedByName: nameOf(ctx, who), givers });
  if (m.courses.length > 60) m.courses.splice(0, m.courses.length - 60);
  m.rising = {};
  ctx.notice(`The monument rises to course ${no}, from ${plural(givers.length, "giver")}. The crate's worth that closed it was given by ${nameOf(ctx, who)}.`, { kind: "board", place: "town", cause: nameOf(ctx, who) });
  ctx.enter(`Closed course ${no} of the monument`, nameOf(ctx, who), { place: "town" });
  // The Minutes keep every fifth course: in the Audit's fortnight a course can close at every whistle.
  if (no % 5 === 0) minute(ctx, `Monument, course ${no}, closed by ${nameOf(ctx, who)}.`);
  // R8: a giver's pinned course is met by laying a course of their own (layCourse), not by a course others closed.
}

// ---------------------------------------------------------------- the goods train

const COMMON: Good[] = ["grit", "plate", "windings", "cells", "coolant"];
export function postOrders(ctx: Ctx, start: number): void {
  const s = town(ctx);
  const fri = start + 4 * SHIFTS_PER_DAY + 2;
  if (s.orders.some((o) => o.leaves === fri) || exportsStopped(ctx, fri)) return;
  const rnd = ctx.rng("town.order");
  const pool = [...COMMON];
  const goods: Good[] = [pool.splice(Math.floor(rnd() * pool.length), 1)[0]!, pool.splice(Math.floor(rnd() * pool.length), 1)[0]!, SCARCE[Math.floor(rnd() * SCARCE.length)]!];
  // An era's first order asks no scarce good (town5's call). Every purse opens the era at 100 cr, and a hold of lenses
  // or tool steel costs most of it: at 24 the first train's scarce good stood at nothing loaded on all three seeds while
  // the two common goods filled by Wednesday.
  // It is also planned at three fifths: cut for the floor of hands alone, two seeds of three still left it a hold short,
  // since in a first week every purse goes to the wall's share first and the train's holds come late.
  const first = Math.floor(fri / SHIFTS_PER_WEEK) === 0;
  if (first) goods.pop();
  const planNeed = (g: Good) => {
    const n = (T.orderBase + Math.floor(rnd() * T.orderSpread)) * (first ? T.firstOrder : 1);
    return 2 * Math.round((SCARCE.includes(g) ? n * 0.5 : n) / 2);
  };
  const hands = trainHands(ctx);
  const plans = goods.map((g) => ({ g, plan: planNeed(g) }));
  const needs = cutTrain(plans.map((x) => x.plan), hands);
  const order: TrainOrder = { id: `T${ctx.state.clock.era}-${fri}`, label: "Friday", leaves: fri, posted: ctx.state.clock.shift, loaders: {},
    goods: plans.map((x, k) => ({ g: x.g, need: needs[k]!, loaded: 0 })).filter((x) => x.need > 0) };
  order.plan = plans.reduce((a, x) => a + x.plan, 0);
  order.hands = hands;
  order.share = shareOf(order.goods.reduce((a, x) => a + x.need, 0), hands);
  s.orders.push(order);
  ctx.notice(`The Despatch Office posts the export order: ${order.goods.map((x) => `${x.need} ${goodName(x.g)}`).join(", ")}, cut for ${plural(hands, "hand")}, ${order.share} crates a share. Leaves ${whenShort(ctx, fri)}.`, { place: "town", cause: "The Despatch Office", kind: "board" });
}
/**
 * No export order is posted for a train that would leave while the Company is up from the gate (the Audit's last
 * fortnight): the town's crates go to the monument then, and its machines carry nothing for the town (town4's call).
 * An order already standing when the Company marches still leaves.
 */
function exportsStopped(ctx: Ctx, leaves: number): boolean {
  return march(ctx) || (auditInPlay(ctx) && leaves >= SHIFTS_PER_WEEK * WEEKS_PER_ERA - 2 * SHIFTS_PER_WEEK);
}
/**
 * The train is cut to its hands: who loaded the last Friday train. In an era's first week nobody has loaded one yet,
 * and the order is cut for the floor, a third of the lamps lit (town5's call: cut for every lamp, the first train at
 * 24 left short on every seed, about half loaded, since lamps outnumber the residents who carry for it).
 */
function trainHands(ctx: Ctx): number {
  const s = town(ctx);
  const named = ctx.week() === 1 ? [] : (s.lastLoaders ?? []).filter((w) => !!ctx.resident(w));
  return countHands(ctx, named.length);
}
/**
 * An order cut to its hands, in whole holds (a machine carries two crates): the plan times hands over 24, rounded up to
 * a hold, at least one hold. A good gets at least a hold; an order of fewer holds than goods asks fewer goods, the last
 * (the scarce good) going first. The rest is shared by the plan, largest remainder first.
 */
export function cutTrain(plans: number[], hands: number): number[] {
  const planTotal = plans.reduce((a, b) => a + b, 0);
  const holds = Math.max(1, Math.ceil(sizeFor(planTotal, hands) / HOLD));
  const k = Math.min(plans.length, holds);
  const out: number[] = plans.map((_, i) => (i < k ? 1 : 0));
  const used = plans.slice(0, k), usedTotal = used.reduce((a, b) => a + b, 0) || 1;
  const left = holds - k;
  const exact = used.map((p) => (left * p) / usedTotal);
  exact.forEach((x, i) => { out[i]! += Math.floor(x); });
  let rest = holds - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let j = 0; rest > 0; j = (j + 1) % order.length, rest--) out[order[j]!.i]! += 1;
  return out.map((h) => h * HOLD);
}
/**
 * The Railway Halt's second order, on Tuesdays: one good, cut to hands, for the first Tuesday 22.00 at least two days
 * off. Posted on the Monday it leaves, as it was, it gave five whistles to carry a hold home and come back to load it.
 */
function postTuesday(ctx: Ctx): void {
  const s = town(ctx);
  if (ctx.mod(MOD.secondExport, 0) < 1) return;
  const now = ctx.state.clock.shift;
  let tue = weekStart(ctx) + 1 * SHIFTS_PER_DAY + 2;
  if (tue - now < 2 * SHIFTS_PER_DAY) tue += SHIFTS_PER_WEEK;
  if (tue >= SHIFTS_PER_WEEK * WEEKS_PER_ERA || exportsStopped(ctx, tue) || s.orders.some((o) => o.leaves === tue)) return;
  const rnd = ctx.rng("town.order.tuesday");
  const g = COMMON[Math.floor(rnd() * COMMON.length)]!;
  const hands = trainHands(ctx);
  const need = cutTrain([T.tuesdayNeed], hands)[0]!;
  s.orders.push({ id: `T${ctx.state.clock.era}-${tue}`, label: "Tuesday", leaves: tue, posted: now, goods: [{ g, need, loaded: 0 }], loaders: {}, plan: T.tuesdayNeed, hands, share: shareOf(need, hands) });
  ctx.notice(`The Despatch Office posts a second order for the Railway Halt: ${need} ${goodName(g)}, cut for ${plural(hands, "hand")}. Leaves ${whenShort(ctx, tue)}.`, { place: "town", cause: "The Despatch Office", kind: "board" });
}
export function orderRoom(o: TrainOrder, g: Good): number {
  const x = o.goods.find((y) => y.g === g);
  return x ? Math.max(0, x.need - x.loaded) : 0;
}
/** Crates a resident may still load on a train this week: a share until Thursday 22.00, two from Friday 06.00. */
export function trainRoom(ctx: Ctx, o: TrainOrder, who: string): number {
  const share = o.share ?? o.goods.reduce((a, x) => a + x.need, 0);
  return Math.max(0, sharesAllowed(ctx) * share - (weekBook(ctx).train[o.id]?.[who] ?? 0));
}
function load(ctx: Ctx, o: TrainOrder, who: string, g: Good, n: number): number {
  n = Math.min(n, orderRoom(o, g), have(ctx, who, g), trainRoom(ctx, o, who));
  if (n <= 0 || !takeCrates(ctx, who, g, n, true)) return 0;
  o.goods.find((y) => y.g === g)!.loaded += n;
  const l = (o.loaders[who] ??= {});
  l[g] = (l[g] ?? 0) + n;
  const book = (weekBook(ctx).train[o.id] ??= {});
  const before = book[who] ?? 0;
  bump(book, who, n);
  // A resident's share of the train is met when their crates on it reach the share, or when theirs fill the order.
  const share = o.share ?? 0;
  if (share > 0 && before < share && (before + n >= share || orderFull(o))) ctx.emit(EV.wantMet, { who, id: WANT.train });
  bump(town(ctx).totals.loaded, who, n);
  if (o.label === "Friday") orderPays(ctx, who, g, n, "train", o.id);
  return n;
}
export function playerLoad(ctx: Ctx, orderId: string, g: Good, n: number): string | null {
  const o = town(ctx).orders.find((x) => x.id === orderId);
  if (!o) return "That train has left.";
  if (!orderRoom(o, g)) return `The order for ${goodName(g)} is full.`;
  if (!have(ctx, "you", g)) return `You have no ${goodName(g)} in your store.`;
  if (!trainRoom(ctx, o, "you")) return released(ctx)
    ? `You have loaded two shares on this train, ${plural(SHARES.week * (o.share ?? 0), "crate")}. Nobody loads more than two in a week.`
    : `You have loaded your share, ${plural(o.share ?? 0, "crate")}. The rest is held for the train's hands to Thursday 22.00; from Friday 06.00 any resident may load one share more.`;
  const n0 = load(ctx, o, "you", g, n);
  publishOffer(ctx);
  return n0 ? null : "Nothing loaded.";
}
// ---------------------------------------------------------------- the town posting (visit.md)

/** Crates of a good a resident holds, with the holds already posted to be carried home in their open boxes. */
function inHand(ctx: Ctx, who: string, g: Good): number {
  let n = have(ctx, who, g);
  for (const at of ctx.boxes()) { const p = ctx.posting(who, at); if (p?.by === "town" && p.data?.good === g) n += HOLD; }
  return n;
}
/** The train nearest leaving that is still in the sidings at era shift `by` (a train leaving at a whistle is loaded first). */
const nextTrain = (ctx: Ctx, by = ctx.state.clock.shift + 1): TrainOrder | undefined => town(ctx).orders.filter((x) => x.leaves >= by && x.leaves > ctx.state.clock.shift).sort((a, b) => a.leaves - b.leaves)[0];
/** A box (an absolute whistle) as an era shift. */
const shiftOfBox = (ctx: Ctx, at: number) => at - (ctx.now() - ctx.state.clock.shift);
/**
 * What a hold from the gate would do for this resident in the box at `at` (their first open box when not named): the
 * train nearest leaving that is still in the sidings at that whistle and still short, if they may load on it, loaded
 * straight from the gate; else a good the scheme's open slots want, if they may place, carried home; else the footings
 * of the next scheme. A good they already hold enough of is passed over.
 */
export function townOffer(ctx: Ctx, who = "you", prefer: "train" | "wall" = "train", at?: number): TownOffer | null {
  const box = at ?? ctx.boxes().find((b) => !ctx.posting(who, b)) ?? ctx.now() + 1;
  if (prefer === "wall") return wallOffer(ctx, who) ?? trainOffer(ctx, who, box);
  return trainOffer(ctx, who, box) ?? wallOffer(ctx, who);
}
function trainOffer(ctx: Ctx, who: string, at: number): TownOffer | null {
  const cost = (g: Good) => HOLD * gate(ctx, g);
  // Keeper four: an offer for a box after the train has left (Saturday 06.00 for Friday's train) is no offer.
  const o = nextTrain(ctx, shiftOfBox(ctx, at));
  if (o && trainRoom(ctx, o, who) > 0) {
    const x = o.goods.filter((y) => y.need - y.loaded > inHand(ctx, who, y.g)).sort((a, b) => (b.need - b.loaded) - (a.need - a.loaded))[0];
    if (x) return {
      good: x.g, for: "train", ref: o.id, label: `the train, ${goodName(x.g)}`, cost: cost(x.g),
      text: `The ${o.label} train leaves ${whenShort(ctx, o.leaves)}, with ${x.loaded} of ${x.need} ${goodName(x.g)}. Load ${HOLD} on it from the gate, ${cost(x.g)} cr out. They pay ${HOLD * trainPays(ctx, x.g, true)} cr if it leaves full and ${HOLD * trainPays(ctx, x.g, false)} cr if it leaves short.`,
    };
  }
  return null;
}
function wallOffer(ctx: Ctx, who: string): TownOffer | null {
  const s = town(ctx);
  const cost = (g: Good) => HOLD * gate(ctx, g);
  const sc = current(s);
  if (sc && !march(ctx) && wallRoom(ctx, who) > 0) {
    const need = stillNeeds(sc);
    const open: Record<string, number> = {};
    for (const p of openSlots(sc)) bump(open, sc.rows[p.r]!.slots[p.i]!.g);
    const g = (Object.keys(need) as Good[]).filter((x) => (need[x] ?? 0) > inHand(ctx, who, x)).sort((a, b) => (open[b] ?? 0) - (open[a] ?? 0) || (need[b] ?? 0) - (need[a] ?? 0))[0];
    if (g) {
      const name = SCHEME_BY_KEY[sc.key]!.name;
      return { good: g, for: "wall", ref: sc.key, label: `the wall, ${goodName(g)}`, cost: cost(g),
        text: `The ${name} wants ${need[g]} ${goodName(g)}. Carry ${HOLD} home from the gate, ${cost(g)} cr out.${ctx.newcomer() ? " Placed, they put your name on its roll." : " Placed, each crate adds to your holding in the building, and a bond with another street adds more."}` };
    }
  }
  if (footingsRoom(ctx, who) > 0) {
    const g = footGoods(s).find((x) => inHand(ctx, who, x) < footingsRoom(ctx, who)) ;
    const key = s.named?.key ?? drawLeft(s)[0];
    if (g && key) return { good: g, for: "footings", ref: key, label: `footings, ${goodName(g)}`, cost: cost(g),
      text: `The ${SCHEME_BY_KEY[key]!.name} goes up next. Carry ${HOLD} ${goodName(g)} home from the gate, ${cost(g)} cr out, to lay as its footings under your name.` };
  }
  return null;
}
/** Put a town posting in one of a resident's boxes: a hold of `good` carried home from the gate at that whistle. */
export function postTown(ctx: Ctx, who: string, at: number, good: Good, purpose: TownOffer["for"] = "wall", room?: string, cost?: number): string | null {
  if (!(GOODS as string[]).includes(good)) return "No such good.";
  const r = ctx.post(who, at, townPosting(good, purpose, room, cost));
  if (who === "you") publishOffer(ctx);
  return r.ok ? null : (r.why ?? "The box is taken.");
}
/**
 * A town posting: a hold of `good` carried home from the gate for the wall, the footings, the train or a room of the
 * house. `cost` is the hold's price as the offer quoted it; the posting is charged that at its whistle, not the gate's
 * price after the whistle moved it (fixer2: quoted 36 cr, charged 34).
 */
export function townPosting(good: Good, purpose: TownOffer["for"], room?: string, cost?: number): Posting {
  const what = purpose === "room" ? `the ${(ROOM_BY_KEY[room ?? ""]?.name ?? "house").toLowerCase()}` : `the ${purpose}`;
  return { kind: "town", by: "town", label: `${what}, ${goodName(good)}`, ref: purpose, data: { good, for: purpose, ...(room ? { room } : {}), ...(cost && cost > 0 ? { cost } : {}) } };
}
/** What a town posting is charged for `n` crates: the quoted price it carries, or the gate's price now. */
function quotedCost(ctx: Ctx, p: Posting, g: Good, n: number): number {
  const q = Number(p.data?.cost);
  return Number.isFinite(q) && q > 0 ? Math.round((q * n) / HOLD) : n * gate(ctx, g);
}
/**
 * The town's offer for the person's day sheet, published at `places.town.offer` for trade's sheet and the docket. It is
 * refreshed whenever the town's state can change it: at the gates' opening, at every whistle, after any press in the
 * town, and whenever the docket or the nav badge is drawn (a posting made on trade's board takes a box too).
 */
export function publishOffer(ctx: Ctx): void {
  town(ctx).offer = townOffer(ctx, "you");
}
/** Settle the town postings at this whistle: each carries a hold home from the gate, paid from the carrier's purse. */
function settleTown(ctx: Ctx): void {
  const s = town(ctx);
  for (const { who, p } of ctx.postingsAt(ctx.now(), "town")) {
    const g = p.data?.good as Good | undefined;
    if (!g || !(GOODS as string[]).includes(g)) continue;
    // Keeper four: a posting for the train loads the train from the gate and brings nothing home. Carried home, a made
    // good (plate) bought at the gate for the train could go to a room instead, the one way round the gate's rule that it
    // sells only grit and coolant home. Only what the train still takes is bought. An understudy's hold for the train
    // still comes home and is loaded in `simulate` at the same whistle, as one who carried for the train would (my call,
    // fixer: loading theirs at settlement moved the Audit's unattended band from 92 to 89 in 100, a draw at its edge).
    if (p.data?.for === "train" && who === "you") { loadFromGate(ctx, who, g, p); continue; }
    const cost = quotedCost(ctx, p, g, HOLD);
    if (!take(ctx, who, cost, "gate")) {
      if (who === "you") ctx.notice(`Your machine went to the gate for ${qty(HOLD, g)} and came back empty: the hold costs ${cost} cr and your purse is short.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
      continue;
    }
    ctx.stock(who, g, HOLD);
    // A hold bought for the town is the town's: the scheme, its footings, the train or back at the gate. A room's own
    // posting (grit or coolant for a room) is the resident's.
    const forTown = p.data?.for !== "room";
    if (forTown) setTownHeld(ctx, who, g, townHeld(ctx, who, g) + HOLD);
    if (who === "you") {
      (s.carried ??= []).push({ at: ctx.now(), who, good: g, n: HOLD, cost });
      if (s.carried.length > 12) s.carried.splice(0, s.carried.length - 12);
      ctx.notice(`${ctx.state.player.bot.name} carried ${qty(HOLD, g)} home from the gate. ${cost} cr laid out for them at the gate. They are in your store, for ${p.data?.for === "train" ? "the train" : p.data?.for === "footings" ? "the footings" : p.data?.for === "room" ? `the ${(ROOM_BY_KEY[String(p.data?.room ?? "")]?.name ?? "house").toLowerCase()}` : "the wall"}${forTown ? ": the town's crates, for the scheme, the train or back at the gate" : ""}.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    } else {
      bump(s.ledger.gSrc, "gate", HOLD);
      // An understudy keeps what it carried for the wall for the wall, as a person who carried for it would.
      if (p.data?.for === "wall" || p.data?.for === "footings") { const m = ((s.meant ??= {})[`${who}:wall`] ??= {}); m[g] = (m[g] ?? 0) + HOLD; }
    }
  }
}
/** A town posting for the train, settled: a hold bought at the gate and loaded on the train in the sidings, as far as it takes. */
function loadFromGate(ctx: Ctx, who: string, g: Good, p: Posting): void {
  const s = town(ctx), now = ctx.state.clock.shift;
  const o = s.orders.filter((x) => x.leaves >= now && orderRoom(x, g) > 0).sort((a, b) => a.leaves - b.leaves)[0];
  const n = o ? Math.min(HOLD, orderRoom(o, g), trainRoom(ctx, o, who)) : 0;
  const you = who === "you";
  if (!o || n <= 0) {
    if (you) ctx.notice(`Your machine went to the gate for the train and bought nothing: ${o ? `you have loaded all you may on the ${o.label} train this week` : `no train in the sidings takes ${goodName(g)}`}. Nothing was laid out.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    return;
  }
  const cost = quotedCost(ctx, p, g, n);
  if (!take(ctx, who, cost, "gate")) {
    if (you) ctx.notice(`Your machine went to the gate for the train and came back empty: ${qty(n, g)} cost ${cost} cr and your purse is short.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    return;
  }
  ctx.stock(who, g, n);
  setTownHeld(ctx, who, g, townHeld(ctx, who, g) + n);
  const k = load(ctx, o, who, g, n);
  if (!you) bump(s.ledger.gSrc, "gate", n);
  else ctx.notice(`${ctx.state.player.bot.name} loaded ${qty(k, g)} from the gate on the ${o.label} train. ${cost} cr laid out for them at the gate. They pay ${k * trainPays(ctx, g, true)} cr if it leaves full and ${k * trainPays(ctx, g, false)} cr if it leaves short.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
}
const tradeInPlay = (ctx: Ctx): boolean => ctx.systems().some((x) => x.id === "trade");
/**
 * A town on its own (no trade to draw the sheets): an understudy that looks in fills its open boxes with town postings,
 * as many holds as its shares at the wall and the train still want beyond what it holds, while its purse can pay.
 */
function postForShare(ctx: Ctx, who: string): void {
  const s = town(ctx);
  const sc = current(s);
  const wall = sc && !march(ctx) ? Math.min(wallRoom(ctx, who), slotCount(sc) - filledCount(sc)) : footingsRoom(ctx, who);
  const o = nextTrain(ctx);
  const train = o ? Math.min(trainRoom(ctx, o, who), o.goods.reduce((a, x) => a + Math.max(0, x.need - x.loaded), 0)) : 0;
  // Only what the jobs can take counts as held: a crate of a good nobody wants does not fill a share.
  const wanted: Partial<Record<Good, number>> = sc && !march(ctx) ? stillNeeds(sc) : Object.fromEntries(footGoods(s).map((g) => [g, wall]));
  for (const x of o?.goods ?? []) wanted[x.g] = (wanted[x.g] ?? 0) + Math.max(0, x.need - x.loaded);
  const holding = GOODS.reduce((a, g) => a + Math.min(inHand(ctx, who, g), wanted[g] ?? 0), 0);
  const boxes = ctx.boxes();
  let holds = Math.ceil(Math.max(0, wall + train - holding) / HOLD);
  let purse = ctx.purse(who);
  // A pinned room comes first: a hold of the good it is shortest of, one box a visit, so the shares are carried too.
  const room = pinnedRoom(ctx, who);
  if (room) {
    const w = roomWant(ctx, who, room);
    const at = w.posting?.at;
    const g = w.posting?.p.data?.good as Good | undefined;
    if (at !== undefined && g && purse >= HOLD * gate(ctx, g) && postTown(ctx, who, at, g, "room", room) === null) purse -= HOLD * gate(ctx, g);
  }
  for (const at of boxes) {
    if (holds <= 0) break;
    if (ctx.posting(who, at)) continue;
    const offer = townOffer(ctx, who, ctx.resident(who)?.habit === "hauler" ? "train" : "wall", at);
    if (!offer || purse < offer.cost) break;
    if (postTown(ctx, who, at, offer.good, offer.for) === null) { holds--; purse -= offer.cost; }
  }
}

export const trainMult = (s: TownSlice, full: boolean) => (full ? (built(s, "weighbridge") ? 1.6 : T.full) : T.short);
/** The best a Company bin pays for a good today, which trade publishes at `state.places.trade.rates.bin[good]`; 0 when trade posts none. */
function bestBin(ctx: Ctx, g: Good): number {
  const tr = ctx.state.places.trade as { rates?: { bin?: Record<string, unknown> } } | undefined;
  const v = tr?.rates?.bin?.[g];
  return typeof v === "number" && v > 0 ? Math.round(v) : 0;
}
/**
 * What the train pays for a crate. Full: the export price, a quarter over the best bin on the schedule, so a crate is
 * worth more on a full train than anywhere inside the gates. Short: four fifths of the gate price. Where trade posts no
 * schedule a full train pays T.full times the gate price, as the book has it.
 */
export function trainPays(ctx: Ctx, g: Good, full: boolean): number {
  const s = town(ctx);
  if (!full) return Math.round(gate(ctx, g) * T.short);
  const bin = bestBin(ctx, g);
  if (!bin) return Math.round(gate(ctx, g) * trainMult(s, true));
  return Math.round(bin * (built(s, "weighbridge") ? T.exportWeighed : T.export));
}
/** The full train's terms in words, for the sidings and the notice. */
export function trainTerms(ctx: Ctx, g: Good): string {
  const s = town(ctx);
  if (!bestBin(ctx, g)) return `${trainMult(s, true)} times the gate price`;
  return built(s, "weighbridge") ? `the export price, ${T.exportWeighed} times the best bin on the schedule` : "the export price, a quarter over the best bin on the schedule";
}
export const orderFull = (o: TrainOrder) => o.goods.every((x) => x.loaded >= x.need);
function depart(ctx: Ctx, o: TrainOrder): void {
  const s = town(ctx);
  const full = orderFull(o);
  let total = 0, value = 0, yours = 0;
  const loaded = o.goods.reduce((a, x) => a + x.loaded, 0), need = o.goods.reduce((a, x) => a + x.need, 0);
  const tops = Object.entries(o.loaders).map(([who, m]) => [who, sum(m)] as [string, number]).sort((a, b) => b[1] - a[1]);
  const tithe = full && s.bylaw?.key === "sidingsTithe" ? T.tithe : 0;
  let tithed = 0;
  for (const [who, m] of Object.entries(o.loaders)) {
    let pay = 0;
    for (const [g, n] of Object.entries(m)) { pay += (n ?? 0) * trainPays(ctx, g as Good, full); value += (n ?? 0) * gate(ctx, g as Good); }
    pay = Math.round(pay);
    // The sidings tithe, a by-law: a twentieth of a full train's pay goes to the chest and not to the loader.
    const cut = Math.round(pay * tithe);
    give(ctx, who, pay - cut, "train");
    if (cut > 0) { give(ctx, "chest", cut, "train"); tithed += cut; }
    total += pay - cut;
    if (who === "you") yours = pay - cut;
    if (full) bump(s.fort.fullLoad, who, sum(m));
  }
  if (full) {
    give(ctx, "chest", value * T.chestLevy, "train");
    if (s.prize?.key === "trainBonus") {
      for (const [who, n] of tops) { if (!take(ctx, "chest", T.trainBonus * n)) break; give(ctx, who, T.trainBonus * n); }
    }
    ctx.enter("Filled the goods train", nameOf(ctx, tops[0]?.[0]), { place: "town" });
  }
  bump(s.ledger.gSink, "train", loaded);
  const top = tops[0]?.[0];
  if (o.label === "Friday") s.lastLoaders = inTownOrder(ctx, tops.map(([w]) => w));
  s.trains.push({ shift: ctx.state.clock.shift, era: ctx.state.clock.era, id: o.id, label: o.label, full, loaded, need, paid: total, top });
  if (s.trains.length > 30) s.trains.splice(0, s.trains.length - 30);
  s.orders = s.orders.filter((x) => x !== o);
  // `short`: crates short of the order when it left, 0 when full (goals prints "the train left short by n" from it).
  ctx.emit(EV.train, { id: o.id, full, short: full ? 0 : Math.max(0, need - loaded), label: o.label, loaded, need, top });
  let text = full
    ? `The ${o.label} train leaves full: ${plural(loaded, "crate")} at ${trainTerms(ctx, o.goods[0]!.g)}, ${total} cr to ${plural(tops.length, "loader")} and ${Math.round(value * T.chestLevy) + tithed} cr to the chest${tithed ? `, ${tithed} cr of it the sidings tithe` : ""}. Most loaded: ${nameOf(ctx, top)}.`
    : `The ${o.label} train leaves short, ${loaded} of ${need} crates. Loaders paid four fifths of the gate price, ${total} cr.`;
  // Hauls posted, a by-law: what each street put on the train goes up with it.
  if (s.bylaw?.key === "haulsPosted" && loaded) {
    const by: Record<string, number> = {};
    for (const [who, m] of Object.entries(o.loaders)) bump(by, ctx.resident(who)?.street ?? "?", sum(m));
    text += ` Hauls by street: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([st, n]) => `${st} ${n}`).join(", ")}.`;
  }
  ctx.notice(yours ? `${text} You are paid ${yours} cr.` : text, { place: "town", cause: "The Despatch Office", kind: full ? "hooter" : "board" });
}

// ---------------------------------------------------------------- charters, meetings, chairs

/** Chairs open with the town: one for every three lamps lit. */
export const chairsOpen = (ctx: Ctx): number => Math.floor(ctx.lampsLit().length / SHARES.lampsPerChair);
/** The chairs in the order they open: the Clerk at 3 lamps, the Treasurer at 6, the Marshal at 9, the Mayor at 12. */
export const CHAIR_ORDER: CharterKey[] = ["clerk", "treasurer", "marshal", "mayoralty"];
/** Lamps lit that a chair's charter needs before it may be raised. */
export const lampsFor = (k: CharterKey): number => (CHAIR_ORDER.indexOf(k) + 1) * SHARES.lampsPerChair;
/**
 * What may be raised next. The three chairs come first and in order, each once the town's lamps open it; the other
 * charters follow the three. Without a ctx the lamps are not counted.
 */
export function available(s: TownSlice, ctx?: Ctx): CharterKey[] {
  const open = ctx ? chairsOpen(ctx) : CHAIR_ORDER.length;
  const chairs: CharterKey[] = ["clerk", "treasurer", "marshal"];
  const next = chairs.findIndex((k) => !s.founded[k]);
  if (next >= 0) return next < open ? [chairs[next]!] : [];
  return CHARTERS.map((c) => c.key).filter((k) => !s.founded[k] && (k !== "mayoralty" || open >= CHAIR_ORDER.length));
}
/** The charter that waits on lamps, and how many it waits for: "the Treasurer at 6". */
export function waitsOnLamps(s: TownSlice, ctx: Ctx): { what: CharterKey; lamps: number } | null {
  const k = CHAIR_ORDER.find((x) => !s.founded[x]);
  if (!k || available(s, ctx).includes(k)) return null;
  return { what: k, lamps: lampsFor(k) };
}
export const subscribed = (c: Charter) => sum(c.subs);
/** A charter's fee cut for the lamps lit: its planned fee times lamps over 24, rounded up to ten. */
export function charterFee(ctx: Ctx, what: CharterKey): { plan: number; hands: number; fee: number; share: number } {
  const s = town(ctx);
  const plan = 10 * Math.round((CHARTER_BY_KEY[what].fee * (built(s, "clockTower") ? 0.9 : 1)) / 10);
  const hands = Math.max(1, ctx.lampsLit().length);
  const fee = SHARES.feeRound * Math.ceil(sizeFor(plan, hands) / SHARES.feeRound);
  return { plan, hands, fee, share: shareOf(fee, hands) };
}
export function raiseCharter(ctx: Ctx, what: CharterKey, who: string): string | null {
  const s = town(ctx);
  if (s.charter) return "A charter is already on the table.";
  if (!available(s, ctx).includes(what)) {
    const w = waitsOnLamps(s, ctx);
    return w && w.what === what ? `The chair opens with ${w.lamps} lamps lit. ${ctx.lampsLit().length} are lit.` : "That charter cannot be raised yet.";
  }
  const def = CHARTER_BY_KEY[what];
  const f = charterFee(ctx, what);
  s.charter = { what, raisedBy: who, raised: ctx.state.clock.shift, fee: f.fee, subs: {}, cash: {}, crateSubs: [], plan: f.plan, hands: f.hands, share: f.share };
  if (what === "mayoralty" && !s.election) s.election = { candidates: [], votes: {}, at: nextMeeting(ctx) };
  ctx.notice(`${nameOf(ctx, who)} raises a charter for ${def.name}: ${f.fee} cr by subscription, cut for ${plural(f.hands, "lamp")} lit, ${f.share} cr a share. The list closes at the town meeting, ${whenShort(ctx, nextMeeting(ctx))}.`,
    { place: "town", cause: nameOf(ctx, who), kind: "board" });
  present(ctx, who, "charter");
  return null;
}
/** Credits a resident may still put on the charter: two shares a week, and never more than a third of the fee in all. */
export function charterRoom(ctx: Ctx, who: string): number {
  const c = town(ctx).charter;
  if (!c) return 0;
  const share = c.share ?? c.fee;
  const week = SHARES.charterWeek * share - (weekBook(ctx).charter[who] ?? 0);
  const all = Math.ceil(c.fee * SHARES.charterPart) - (c.subs[who] ?? 0);
  return Math.max(0, Math.min(c.fee - subscribed(c), week, all));
}
function charterRefusal(ctx: Ctx, who: string): string {
  const c = town(ctx).charter!;
  if (subscribed(c) >= c.fee) return "The charter is fully subscribed.";
  if ((c.subs[who] ?? 0) >= Math.ceil(c.fee * SHARES.charterPart)) return `No resident gives more than a third of a charter's fee, ${Math.ceil(c.fee * SHARES.charterPart)} cr.`;
  return `A charter takes two shares a week from one resident, ${SHARES.charterWeek * (c.share ?? 0)} cr. The list opens to you again on Monday.`;
}
/** Put credits on the charter's list, up to the resident's room. The fee goes to the Company for good. */
export function subscribe(ctx: Ctx, who: string, credits: number): string | null {
  const c = town(ctx).charter;
  if (!c) return "No charter is on the table.";
  const room = charterRoom(ctx, who);
  if (room <= 0) return charterRefusal(ctx, who);
  const n = Math.min(Math.round(credits), room);
  if (n <= 0) return "Nothing subscribed.";
  if (!take(ctx, who, n)) return "Not enough credits.";
  const before = c.subs[who] ?? 0;
  bump(c.subs, who, n);
  bump(c.cash, who, n);
  bump(weekBook(ctx).charter, who, n);
  present(ctx, who, "subscription");
  subscribedFor(ctx, who, before);
  charterMet(ctx, who, before);
  return null;
}
/** A first subscription to a charter another resident raised is a deed done for the one who raised it, once a charter. */
function subscribedFor(ctx: Ctx, who: string, before: number): void {
  const c = town(ctx).charter;
  if (!c || before > 0 || c.raisedBy === who) return;
  ctx.did(who, c.raisedBy, 1, `subscribed to your charter for ${CHARTER_BY_KEY[c.what].name}`);
}
/** A resident's share of the charter is met when what they have given reaches a share, or the fee is met. */
function charterMet(ctx: Ctx, who: string, before: number): void {
  const c = town(ctx).charter;
  if (!c) return;
  const share = c.share ?? c.fee, now = c.subs[who] ?? 0;
  if (before < share && (now >= share || subscribed(c) >= c.fee)) ctx.emit(EV.wantMet, { who, id: WANT.charter });
}
/** Crates on the list at the gate price, within the same room. */
export function subscribeCrates(ctx: Ctx, who: string, g: Good, n: number): string | null {
  const c = town(ctx).charter;
  if (!c) return "No charter is on the table.";
  const room = charterRoom(ctx, who);
  if (room <= 0) return charterRefusal(ctx, who);
  const price = gate(ctx, g);
  n = Math.min(n, Math.floor(room / price), free(ctx, who, g));
  if (Math.floor(room / price) <= 0) return `A crate of ${goodName(g)} counts ${price} cr, more than the ${room} cr left of your shares.`;
  if (n <= 0 || !takeCrates(ctx, who, g, n)) return townHeld(ctx, who, g) ? `The ${goodName(g)} in your store is the town's: for the scheme, the train or the gate.` : `You have no ${goodName(g)} in your store.`;
  const before = c.subs[who] ?? 0;
  bump(c.subs, who, n * price);
  bump(weekBook(ctx).charter, who, n * price);
  c.crateSubs.push({ who, g, n });
  present(ctx, who, "subscription");
  subscribedFor(ctx, who, before);
  charterMet(ctx, who, before);
  return null;
}
const cashOf = (c: Charter) => sum(c.cash);
/** Hand a lapsed charter's cash and crates back to its subscribers. */
function handBack(ctx: Ctx, c: Charter): void {
  for (const x of c.crateSubs) giveCrates(ctx, x.who, x.g, x.n);
  for (const [w, n] of Object.entries(c.cash)) give(ctx, w, n);
}

/**
 * Who may take a chair at this whistle. An understudy takes one only while it looks in; the person, while their lamp is
 * lit (they take it up when they next come).
 */
export function canSit(ctx: Ctx, who: string): boolean {
  if (who === "you") return ctx.lampLit("you");
  return !!ctx.resident(who) && ctx.present(who);
}
/** Who holds a chair for the coming fortnight: the best of the fortnight's count, not the last holder, not holding another. */
function appoint(ctx: Ctx, chair: ChairKey, until: number): void {
  const s = town(ctx);
  const prev = s.chairs[chair]?.holder;
  const busy = new Set(Object.entries(s.chairs).filter(([k, t]) => k !== chair && t && t.until > ctx.state.clock.shift).map(([, t]) => t!.holder));
  const metric = chair === "clerk" ? s.fort.shares : chair === "treasurer" ? s.fort.fullLoad : s.fort.wins;
  const rnd = ctx.rng(`town.appoint.${chair}`);
  const ranked = ctx.state.residents.map((r) => r.id).filter((id) => id !== prev && !busy.has(id) && canSit(ctx, id))
    .map((id) => ({ id, k: [metric[id] ?? 0, s.fort.placed[id] ?? 0, s.totals.placed[id] ?? 0, rnd()] }))
    .sort((a, b) => { for (let i = 0; i < 4; i++) if (a.k[i] !== b.k[i]) return b.k[i]! - a.k[i]!; return 0; });
  const who = ranked[0]?.id;
  if (!who) return;
  s.chairs[chair] = { holder: who, from: ctx.state.clock.shift, until };
  s.chairLog.push({ chair, who, from: ctx.state.clock.shift, until });
  if (s.chairLog.length > 40) s.chairLog.splice(0, s.chairLog.length - 40);
}

function meeting(ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  const next = nextMeeting(ctx, now + 1);
  const said: string[] = [];
  const c = s.charter;
  // The Clerk's chair does not change hands here: it sits on, and so counts as a chair held when the others are filled.
  if (s.chairs.clerk) s.chairs.clerk.until = next;
  let foundedNow: CharterKey | null = null;
  if (c) {
    const def = CHARTER_BY_KEY[c.what];
    if (subscribed(c) >= c.fee) {
      // The fee leaves the town for good. What the list raised over it stays in the town, in the chest.
      const cash = cashOf(c), feeCash = Math.max(0, Math.min(cash, c.fee - (subscribed(c) - cash))), over = cash - feeCash;
      bump(s.ledger.sink, "charter", feeCash);
      if (over > 0) { give(ctx, "chest", over); said.push(`The list stood ${over} cr over the fee: paid into the chest.`); }
      for (const x of c.crateSubs) bump(s.ledger.gSink, "charter", x.n);
      const founders = Object.entries(c.subs).sort((a, b) => b[1] - a[1]) as [string, number][];
      s.founded[c.what] = { shift: now, era: ctx.state.clock.era, raisedBy: c.raisedBy, founders };
      ctx.state.flags[`town.founded.${c.what}`] = true;
      foundedNow = c.what;
      ctx.emit(EV.founded, { what: c.what, who: c.raisedBy });
      const names = founders.slice(0, 3).map(([w]) => nameOf(ctx, w)).join(", ");
      ctx.notice(`TOWN MEETING. ${def.name[0]!.toUpperCase()}${def.name.slice(1)} is founded, raised by ${nameOf(ctx, c.raisedBy)}, ${plural(founders.length, "subscriber")}. Founders: ${founders.slice(0, 5).map(([w, n]) => `${nameOf(ctx, w)} ${n}`).join(", ")}.`,
        { kind: "hooter", place: "town", cause: nameOf(ctx, c.raisedBy) });
      ctx.enter(`Founded ${def.name}`, names, { place: "town" });
      said.push(`Founded ${def.name}: ${subscribed(c)} cr against a fee of ${c.fee} cr from ${plural(founders.length, "subscriber")}. Raised by ${nameOf(ctx, c.raisedBy)}, carried by ${nameOf(ctx, founders[0]?.[0])} with ${founders[0]?.[1] ?? 0} cr.`);
      if (def.chair && def.chair !== "mayor") appoint(ctx, def.chair, next);
    } else {
      handBack(ctx, c);
      ctx.notice(`Town meeting: the charter for ${def.name} lapses at ${subscribed(c)} of ${c.fee} cr. Subscriptions are handed back.`, { place: "town", kind: "board" });
      said.push(`The charter for ${def.name} lapsed at ${subscribed(c)} of ${c.fee} cr. Subscriptions handed back.`);
      if (c.what === "mayoralty") s.election = null;
    }
    s.charter = null;
  }
  // The Mayor: elected at the founding meeting, then whenever a term ends. Nobody standing, the election is held over.
  if (s.founded.mayoralty && s.election && (foundedNow === "mayoralty" || !s.chairs.mayor || s.chairs.mayor.until <= now)) {
    if (!s.election.candidates.length) {
      s.election.at = next;
      said.push(`Nobody stood for Mayor. The election is held over to ${whenShort(ctx, next)}.`);
    } else {
      elect(ctx, nextMeeting(ctx, next + 1));
      if (s.chairs.mayor && s.chairs.mayor.from === now) said.push(`${nameOf(ctx, s.chairs.mayor.holder)} elected Mayor.`);
    }
  }
  // Chairs whose term ends pass on for the coming fortnight.
  for (const k of ["clerk", "treasurer", "marshal"] as const) {
    if (k === "clerk" && s.chairs.clerk) { s.chairs.clerk.until = next; continue; }
    if (s.founded[k] && k !== foundedNow && (s.chairs[k]?.until ?? 0) <= now) {
      const count = k === "treasurer" ? s.fort.fullLoad : s.fort.wins;
      appoint(ctx, k, next);
      const h = s.chairs[k]?.holder;
      if (h) said.push(`${CHAIR_NAME[k]}: ${nameOf(ctx, h)}, on ${k === "treasurer" ? plural(count[h] ?? 0, "crate") + " loaded on full trains" : plural(count[h] ?? 0, "hearing") + " won"} this fortnight.`);
    }
  }
  const held = (["clerk", "treasurer", "marshal", "mayor"] as const).filter((k) => s.chairs[k]).map((k) => `${CHAIR_NAME[k]} ${nameOf(ctx, s.chairs[k]!.holder)}`);
  if (held.length) said.push(`Chairs to ${whenShort(ctx, next)}: ${held.join(", ")}.`);
  if (!c) said.unshift("No charter was on the table.");
  minute(ctx, `Town meeting. ${said.join(" ") || "No business."}`);
  s.lastMeeting = { shift: now, lines: said.length ? [...said] : ["No business."], era: ctx.state.clock.era };
  if (!foundedNow) ctx.notice(`Town meeting. ${said.join(" ") || "No business."}`, { place: "town", kind: "board" });
  s.fort = { shares: {}, fullLoad: {}, wins: {}, placed: {} };
}

export function stand(ctx: Ctx, who: string): string | null {
  const s = town(ctx);
  if (!s.election) return "No election is open.";
  if (s.chairs.mayor?.holder === who && s.chairs.mayor.until <= s.election.at) return "A Mayor cannot serve two terms running.";
  if (s.election.candidates.includes(who)) return "Already standing.";
  s.election.candidates.push(who);
  ctx.notice(`${nameOf(ctx, who)} stands for Mayor at the meeting, ${whenShort(ctx, s.election.at)}.`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
  present(ctx, who, "candidate");
  return null;
}
export function vote(ctx: Ctx, voter: string, cand: string): string | null {
  const s = town(ctx);
  if (!s.election) return "No election is open.";
  if (!s.election.candidates.includes(cand)) return "Not a candidate.";
  s.election.votes[voter] = cand;
  present(ctx, voter, "ballot");
  return null;
}
/** Each street has one vote, decided by its own members; the Mayor is whoever carries most streets. */
function elect(ctx: Ctx, until: number): void {
  const s = town(ctx);
  const e = s.election!;
  const rnd = ctx.rng("town.elect");
  const fame = (id: string) => s.totals.placed[id] ?? 0;
  // Only the ballots cast count: an understudy votes when it looks in, as a person does.
  const streets: Record<string, Record<string, number>> = {};
  for (const [voter, cand] of Object.entries(e.votes)) bump((streets[ctx.resident(voter)?.street ?? "?"] ??= {}), cand);
  const carried: Record<string, number> = {};
  const people: Record<string, number> = {};
  for (const m of Object.values(streets)) {
    const best = Object.entries(m).sort((a, b) => b[1] - a[1] || fame(b[0]) - fame(a[0]))[0];
    if (best) bump(carried, best[0]);
    for (const [c, n] of Object.entries(m)) bump(people, c, n);
  }
  const winner = [...e.candidates].sort((a, b) => (carried[b] ?? 0) - (carried[a] ?? 0) || (people[b] ?? 0) - (people[a] ?? 0))[0]!;
  const now = ctx.state.clock.shift;
  // A Mayor holds no other chair: a chair they hold passes on at this meeting.
  for (const k of ["clerk", "treasurer", "marshal"] as const) if (s.chairs[k]?.holder === winner) s.chairs[k]!.until = now;
  s.chairs.mayor = { holder: winner, from: now, until };
  s.chairLog.push({ chair: "mayor", who: winner, from: now, until });
  const pool = [...PRIZES];
  s.prizeDraw = [];
  while (s.prizeDraw.length < 3) s.prizeDraw.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!.key);
  s.prize = null;
  ctx.notice(`ELECTION. ${nameOf(ctx, winner)} is Mayor to ${whenShort(ctx, until)}, carrying ${carried[winner] ?? 0} of ${Object.keys(streets).length} streets (${plural(people[winner] ?? 0, "vote")}).${e.votes.you ? ` You voted for ${e.votes.you === "you" ? "yourself" : nameOf(ctx, e.votes.you)}.` : ""}`,
    { kind: "hooter", place: "town", cause: nameOf(ctx, winner) });
  ctx.enter("Elected Mayor", nameOf(ctx, winner), { place: "town" });
  s.election = null;
  // A resident Mayor picks the benefit when they next look in (chairWork); the person, in the meeting hall.
  if (winner === "you") ctx.notice("You are Mayor. Pick the term's benefit from the prize list in the meeting hall.", { place: "town", kind: "report", cause: nameOf(ctx, "you") });
}
export function pickPrize(ctx: Ctx, key: string, who: string): string | null {
  const s = town(ctx);
  if (s.chairs.mayor?.holder !== who) return "Only the Mayor picks the prize.";
  if (s.prize || !s.prizeDraw.includes(key)) return "The prize is already picked.";
  const until = s.chairs.mayor.until;
  s.prize = { key, by: who, until };
  if (key === "lampsLit") ctx.setMod(MOD.lamp, 1, "Mayor's lamps", until);
  if (key === "fares") ctx.setMod(MOD.tram, 0.9, "Mayor's fares", until);
  ctx.notice(`The Mayor, ${nameOf(ctx, who)}, picks ${PRIZE_BY_KEY[key]!.name} for the term: ${PRIZE_BY_KEY[key]!.does}`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
  minute(ctx, `Mayor ${nameOf(ctx, who)} picked ${PRIZE_BY_KEY[key]!.name}.`);
  return null;
}
/** The term's benefit drawn by lot when the Mayor has named none: the first of the three drawn, in the lot's name. */
function drawPrize(ctx: Ctx): void {
  const s = town(ctx);
  const key = s.prizeDraw[0];
  if (!key || s.prize || !s.chairs.mayor) return;
  const until = s.chairs.mayor.until;
  s.prize = { key, by: "lot", until };
  if (key === "lampsLit") ctx.setMod(MOD.lamp, 1, "Mayor's lamps", until);
  if (key === "fares") ctx.setMod(MOD.tram, 0.9, "Mayor's fares", until);
  ctx.notice(`The Mayor named no benefit in two days. The lot draws ${PRIZE_BY_KEY[key]!.name} for the term: ${PRIZE_BY_KEY[key]!.does}`, { place: "town", cause: "The lot", kind: "board" });
  minute(ctx, `No benefit named by the Mayor; the lot drew ${PRIZE_BY_KEY[key]!.name}.`);
}

// ---------------------------------------------------------------- the chest and bonds

export function lend(ctx: Ctx, who: string, amount: number): string | null {
  const s = town(ctx);
  const iss = s.issue;
  if (!iss || iss.left <= 0) return "No bond issue is open.";
  const sc = current(s);
  if (!sc || (iss.scheme && iss.scheme !== sc.key)) return "The issue's scheme has topped out. The next issue is lent to the next scheme.";
  amount = Math.min(amount, iss.left);
  if (amount < T.bondUnit) return "Bonds are sold in five hundreds.";
  amount -= amount % T.bondUnit;
  if (!take(ctx, who, amount)) return "Not enough credits.";
  give(ctx, "chest", amount);
  iss.left -= amount;
  s.bonds.push({ id: s.bondNext++, who, amount, repay: Math.round(amount * (1 + iss.rate)), due: -1, scheme: sc.key });
  return null;
}
export const owed = (s: TownSlice) => s.bonds.reduce((a, b) => a + b.repay, 0);
/** Bonds on schemes that stand are repaid with their tenth from the chest; a bond whose scheme is still under scaffold waits. */
function repayBonds(ctx: Ctx): void {
  const s = town(ctx);
  for (const b of [...s.bonds]) {
    if (b.scheme && !built(s, b.scheme)) continue;
    if (!take(ctx, "chest", b.repay)) { if (b.due !== -2) { b.due = -2; ctx.notice(`The chest is short. Bond ${b.id} (${nameOf(ctx, b.who)}) waits until it can be met.`, { place: "town", kind: "board" }); } continue; }
    give(ctx, b.who, b.repay);
    s.bonds = s.bonds.filter((x) => x !== b);
    const name = b.scheme ? SCHEME_BY_KEY[b.scheme]!.name : "the wall";
    if (b.who === "you") ctx.notice(`Bond ${b.id} repaid: the ${name} stands, and the chest pays ${b.repay} cr on your ${b.amount} cr.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
  }
}

/** Treasurer's commission: crates bought from the Company at the gate price and put on the scheme in the town's name. */
export function commission(ctx: Ctx, crates: number): number {
  const s = town(ctx);
  const sc = current(s);
  if (!sc) return 0;
  let n = 0;
  // The goods the residents hold least of go first: that is what holds a scheme up.
  const held = (g: Good) => ctx.state.residents.reduce((a, r) => a + ctx.held(r.id, g), 0);
  while (n < crates) {
    const o = openSlots(sc).filter((x) => !SCARCE.includes(sc.rows[x.r]!.slots[x.i]!.g)).sort((a, b) => held(sc.rows[a.r]!.slots[a.i]!.g) - held(sc.rows[b.r]!.slots[b.i]!.g))[0];
    if (!o) break;
    const g = sc.rows[o.r]!.slots[o.i]!.g;
    if (ctx.state.town.chest - gate(ctx, g) < owed(s)) break;
    take(ctx, "chest", gate(ctx, g), "company");
    bump(s.ledger.gSrc, "company");
    n++;
    putCrate(ctx, sc, o.r, o.i, "chest");
    if (sc.toppedOut !== undefined) break;
  }
  return n;
}
export function postBounty(ctx: Ctx, who: string, strayName?: string): string | null {
  const s = town(ctx);
  if (s.chairs.marshal?.holder !== who) return "Only the Marshal posts a bounty.";
  const up = (ctx.state.strays ?? []).filter((x) => x.level === 0 && (!strayName || x.name === strayName));
  const target = up.sort((a, b) => sum(b.hoard) - sum(a.hoard))[0];
  if (!target) return "No stray is at the lines.";
  const amt = Math.round(T.bounty * (built(s, "bandstand") ? 1.5 : 1));
  if (!take(ctx, "chest", amt, "bounty")) return "The chest cannot cover it.";
  target.bounty = (target.bounty ?? 0) + amt;
  s.bountyWeek = ctx.week();
  ctx.notice(`The Marshal, ${nameOf(ctx, who)}, posts ${amt} cr from the chest on ${target.name} at Line ${target.lineId ?? "?"}. Bounty now ${target.bounty} cr.`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
  return null;
}

// ---------------------------------------------------------------- the house and the Stores hatch

/** The rooms a resident's house has: the person's in `house.rooms`, every understudy's in `homes`. */
export function roomsOf(s: TownSlice, who: string): string[] {
  if (who === "you") return s.house.rooms;
  return s.homes?.[who] ?? ["front"];
}
export function fitRoom(ctx: Ctx, key: string, who = "you"): string | null {
  const s = town(ctx);
  const room = ROOM_BY_KEY[key];
  if (!room) return "No such room.";
  const rooms = roomsOf(s, who);
  if (rooms.includes(key)) return "Already fitted out.";
  for (const [g, n] of Object.entries(room.goods)) if (free(ctx, who, g as Good) < (n ?? 0)) return `${who === "you" ? "You need" : "It needs"} ${qty(n ?? 0, g as Good)} in store: ${townHeld(ctx, who, g as Good) ? `${free(ctx, who, g as Good)} ${who === "you" ? "yours" : "its own"}, and ${townHeld(ctx, who, g as Good)} the town's, only for the scheme, the train or the gate` : `${free(ctx, who, g as Good)} held`}.`;
  if (ctx.purse(who) < room.credits) return `${who === "you" ? "You need" : "It needs"} ${room.credits} cr.`;
  take(ctx, who, room.credits, "house");
  for (const [g, n] of Object.entries(room.goods)) { takeCrates(ctx, who, g as Good, n ?? 0); bump(s.ledger.gSink, "house", n ?? 0); }
  if (who === "you") rooms.push(key); else (s.homes ??= {})[who] = [...rooms, key];
  ctx.emit(EV.wantMet, { who, id: WANT.room(key) });
  if (who !== "you") {
    ctx.notice(`${nameOf(ctx, who)} fits out a ${room.name.toLowerCase()} at ${ctx.resident(who)?.street ?? "home"}.`, { place: "town", kind: "board", cause: nameOf(ctx, who) });
    return null;
  }
  // Charge is the one thing every resident has the same of: no room adds to it. The kitchen is a second room for what
  // you bring home. The attic's twenty crates of room still stand, a rule the book leaves open.
  if (key === "attic") ctx.state.flags["town.storeBonus"] = 20;
  ctx.notice(`Your ${room.name.toLowerCase()} is fitted out. ${room.gives}`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
  return null;
}
/** The room a resident has pinned and not yet fitted, if they pinned one. */
export function pinnedRoom(ctx: Ctx, who: string): string | null {
  const pin = ctx.pinOf(who);
  if (!pin || !pin.startsWith("town.room.")) return null;
  const key = pin.slice("town.room.".length);
  return ROOM_BY_KEY[key] && !roomsOf(town(ctx), who).includes(key) ? key : null;
}
/** Crates a resident keeps back for the room they have pinned: they go to the room, not the wall. */
export function keptForRoom(ctx: Ctx, who: string): Partial<Record<Good, number>> {
  const key = pinnedRoom(ctx, who);
  return key ? { ...ROOM_BY_KEY[key]!.goods } : {};
}
/**
 * The Stores hatch sells kit for brass only (visit.md): what is brought up from below buys what goes below, and no
 * credit reaches it. Prices are in brass.
 */
export const HATCH = [
  { key: "check", name: "Winder's check", price: 1, piece: { name: "Winder's check", place: "pocket" as const, rule: "One ride of the cage to any level you have reached, free of charge.", uses: 1 } },
  { key: "lamp", name: "Stores issue lamp", price: 4, piece: { name: "Stores lamp", place: "lamp" as const, rule: "Lights the spot in front of you.", uses: undefined } },
  { key: "fusee", name: "Stores issue fusees, box of three", price: 2, piece: { name: "Fusees", place: "tool" as const, rule: "Lights a face for one beat.", uses: 3 } },
];
export const hatchOpen = (ctx: Ctx) => ctx.mod(MOD.storesHatch, 0) >= 1;
export function buyHatch(ctx: Ctx, key: string): string | null {
  if (!hatchOpen(ctx)) return "The Stores hatch is shut.";
  const item = HATCH.find((x) => x.key === key);
  if (!item) return "Not stocked.";
  const p = ctx.state.player;
  if ((p.brass ?? 0) < item.price) return `The hatch takes brass only: ${item.price} brass.`;
  p.brass -= item.price;
  p.kit.push({ id: `stores-${ctx.state.clock.shift}-${p.kit.length}`, name: item.piece.name, place: item.piece.place, grade: "Stores issue", rule: item.piece.rule, ...(item.piece.uses ? { uses: item.piece.uses } : {}) });
  return null;
}

// ---------------------------------------------------------------- the by-law

/** Sunday 22.00 of the era's first week: the by-law vote closes then. */
const bylawCloses = () => 6 * SHIFTS_PER_DAY + 2;
/** Open the era's by-law vote: three drafts from the seed. Residents vote as they look in during the week. */
export function openBylaw(ctx: Ctx): void {
  const s = town(ctx);
  const era = ctx.state.clock.era;
  if (ctx.week() !== 1 || s.bylawVote?.era === era || s.bylaw?.era === era || s.bylawEra === era || ctx.state.clock.shift > bylawCloses()) return;
  const rnd = ctx.rng("town.bylaw");
  const pool = [...BYLAWS];
  const drafts: string[] = [];
  while (drafts.length < 3) drafts.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!.key);
  s.bylawVote = { era, drafts, votes: {}, closes: bylawCloses() };
  ctx.notice(`By-law for Era ${era}: the streets adopt one of three drafts, ${drafts.map((k) => BYLAW_BY_KEY[k]!.name).join(", ")}. Each street has one vote, decided by its own members. The vote closes ${whenShort(ctx, bylawCloses())}, and the by-law holds until the Audit.`,
    { place: "town", cause: "The town", kind: "board" });
}
export function voteBylaw(ctx: Ctx, who: string, key: string): string | null {
  const v = town(ctx).bylawVote;
  if (!v) return "No by-law is before the streets.";
  if (!v.drafts.includes(key)) return "That draft is not before the streets.";
  v.votes[who] = key;
  present(ctx, who, "ballot");
  return null;
}
/** How each street stands on the by-law: its members' votes, and the draft the street casts its one vote for. */
export function bylawStreets(ctx: Ctx): { street: string; votes: Record<string, number>; casts: string | null }[] {
  const v = town(ctx).bylawVote;
  if (!v) return [];
  // Only streets with somebody living in them vote: a town of six is two streets, not six.
  return occupiedStreets(ctx).map((street) => {
    const votes: Record<string, number> = {};
    for (const r of ctx.state.residents.filter((x) => x.street === street)) { const k = v.votes[r.id]; if (k) bump(votes, k); }
    const best = [...v.drafts].sort((a, b) => (votes[b] ?? 0) - (votes[a] ?? 0) || v.drafts.indexOf(a) - v.drafts.indexOf(b))[0]!;
    return { street, votes, casts: votes[best] ? best : null };
  });
}
/** What the by-law panel says of a tie, as `closeBylaw` settles it: the Mayor's casting vote, else nothing adopted. */
export function bylawTieWords(ctx: Ctx): string {
  const mayor = town(ctx).chairs.mayor?.holder;
  const none = "no by-law is adopted for the era and the town's rules stand as they were";
  return mayor ? `If the streets tie, the Mayor, ${whoOf(ctx, mayor)}, has the casting vote. Without it, ${none}.` : `If the streets tie and there is no Mayor, ${none}.`;
}
function closeBylaw(ctx: Ctx): void {
  const s = town(ctx);
  const v = s.bylawVote;
  if (!v) return;
  const streets = bylawStreets(ctx);
  const carried: Record<string, number> = {};
  for (const st of streets) if (st.casts) bump(carried, st.casts);
  const top = Math.max(0, ...Object.values(carried));
  const tied = v.drafts.filter((k) => (carried[k] ?? 0) === top);
  // The Mayor has the casting vote when the streets tie. Without one a tie leaves things as they were (neighbours.md:
  // "a tied poll leaves things as they were"), and a vote nobody cast adopts nothing.
  const mayor = s.chairs.mayor?.holder;
  const cast = mayor && tied.length > 1 && tied.includes(v.votes[mayor] ?? "") ? v.votes[mayor]! : null;
  s.bylawVote = null;
  s.bylawEra = v.era;
  const yours = v.votes.you ? ` You voted for ${BYLAW_BY_KEY[v.votes.you]!.name}.` : "";
  if (top === 0 || (tied.length > 1 && !cast)) {
    const how = top === 0 ? "No street cast a vote" : `The streets tied, ${tied.map((k) => `${BYLAW_BY_KEY[k]!.name} ${carried[k] ?? 0}`).join(", ")} of ${streets.length}${mayor ? ", and the Mayor gave no casting vote" : ""}`;
    ctx.notice(`BY-LAW. ${how}. No by-law is adopted for Era ${v.era}, and the town's rules stand as they were until the Audit.${yours}`, { place: "town", cause: "The streets", kind: "board" });
    minute(ctx, `No by-law adopted for Era ${v.era}. ${how}.`);
    return;
  }
  const key = cast ?? tied[0]!;
  const def = BYLAW_BY_KEY[key]!;
  const said = `${carried[key] ?? 0} of ${streets.length} streets${cast ? `, on the Mayor's casting vote, ${nameOf(ctx, mayor)}` : ""}`;
  s.bylaw = { key, era: v.era, adopted: ctx.state.clock.shift, carried: said };
  ctx.notice(`BY-LAW. The streets adopt ${def.name}, ${said}. ${def.does} It holds until the Audit.${yours}`, { place: "town", cause: "The streets", kind: "hooter" });
  minute(ctx, `By-law adopted: ${def.name}, ${said}.`);
}

// ---------------------------------------------------------------- the Mayor's order

/** What the Mayor's order may spend this week: a twentieth of the chest, in tens. */
export const orderAmount = (ctx: Ctx) => 10 * Math.floor((ctx.state.town.chest * T.orderShare) / 10);
const crewOf = (ctx: Ctx, who: string) => (who === "you" ? ctx.state.player.crewId : ctx.resident(who)?.crewId ?? "");
/** What the Mayor may order this week, each with the reason the Minutes will give. */
export function orderOptions(ctx: Ctx): OrderOption[] {
  const s = town(ctx);
  const out: OrderOption[] = [];
  const amount = orderAmount(ctx);
  const mayorCrew = s.chairs.mayor ? crewOf(ctx, s.chairs.mayor.holder) : "";
  const sc = current(s);
  if (sc && !march(ctx)) {
    const need = stillNeeds(sc);
    const gs = (Object.keys(need) as Good[]).sort((a, b) => Number(SCARCE.includes(b)) - Number(SCARCE.includes(a)) || (need[b] ?? 0) - (need[a] ?? 0));
    const g = gs[0];
    if (g) {
      // The order is spread over the slots that wait, up to four times the gate price a crate.
      const rate = Math.max(10, 5 * Math.floor(Math.min(4 * gate(ctx, g), amount / Math.max(1, need[g] ?? 1)) / 5));
      const name = SCHEME_BY_KEY[sc.key]!.name;
      out.push({ kind: "wall", good: g, rate, target: sc.key, reason: `The ${name} waits on ${goodName(g)}: ${plural(need[g] ?? 0, "place")} take it.`,
        does: `${rate} cr from the chest for every crate of ${goodName(g)} placed on the ${name} this week, up to ${amount} cr.` });
    }
  }
  const fri = s.orders.filter((o) => o.label === "Friday" && o.leaves > ctx.state.clock.shift)[0];
  if (fri) {
    const x = [...fri.goods].filter((y) => y.loaded < y.need).sort((a, b) => a.loaded / a.need - b.loaded / b.need)[0];
    if (x) {
      // Spread over what the order still wants, up to twice the gate price a crate on top of what the train pays.
      const rate = Math.max(10, 5 * Math.floor(Math.min(2 * gate(ctx, x.g), amount / Math.max(1, x.need - x.loaded)) / 5));
      out.push({ kind: "train", good: x.g, rate, target: fri.id, reason: `The Friday train is shortest of ${goodName(x.g)}: ${x.loaded} of ${x.need} loaded.`,
        does: `${rate} cr from the chest for every crate of ${goodName(x.g)} loaded on the Friday train this week, up to ${amount} cr.` });
    }
  }
  const lineless = ctx.state.crews.filter((c) => c.id !== mayorCrew && !(ctx.state.lines ?? []).some((l) => l.holder === c.id));
  if (lineless[0]) {
    const k = Math.floor(amount / gate(ctx, "plate"));
    if (k > 0) out.push({ kind: "relief", good: "plate", target: lineless[0].id, reason: `${lineless[0].name} holds no line and has no feed of its own.`,
      does: `The chest buys ${plural(k, "crate")} of plate at the gate for ${lineless[0].name}, ${k * gate(ctx, "plate")} cr.` });
  }
  return out;
}
/** The Mayor gives the week's order. Once a week; nothing from it is paid to the Mayor's own crew. */
export function giveOrder(ctx: Ctx, who: string, kind: MayorOrder["kind"]): string | null {
  const s = town(ctx);
  if (s.chairs.mayor?.holder !== who) return "Only the Mayor gives the week's order.";
  if (s.mayorOrder && s.mayorOrder.week === ctx.week() && s.mayorOrder.era === ctx.state.clock.era) return "The order for this week is given.";
  const amount = orderAmount(ctx);
  if (amount < 50) return "The chest is too low for an order this week.";
  const opt = orderOptions(ctx).find((x) => x.kind === kind);
  if (!opt) return "Nothing on the docket calls for that order.";
  const o: MayorOrder = { week: ctx.week(), era: ctx.state.clock.era, kind, by: who, crewId: crewOf(ctx, who), amount, spent: 0, reason: opt.reason, paid: {},
    ...(opt.good ? { good: opt.good } : {}), ...(opt.rate ? { rate: opt.rate } : {}), ...(opt.target ? { target: opt.target } : {}) };
  s.mayorOrder = o;
  if (kind === "relief") {
    const crew = ctx.crew(opt.target!);
    const members = (crew?.members ?? []).filter((m) => m === "you" || ctx.resident(m));
    const k = Math.floor(amount / gate(ctx, "plate"));
    for (let i = 0; i < k && members.length; i++) {
      if (!take(ctx, "chest", gate(ctx, "plate"), "company")) break;
      bump(s.ledger.gSrc, "company");
      const m = members[i % members.length]!;
      giveCrates(ctx, m, "plate", 1);
      o.spent += gate(ctx, "plate");
      bump(o.paid, m, gate(ctx, "plate"));
    }
  }
  ctx.notice(`The Mayor's order, ${nameOf(ctx, who)}: ${opt.does} Reason given: ${opt.reason}`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
  minute(ctx, `Mayor's order, ${nameOf(ctx, who)}: ${opt.does} Reason: ${opt.reason}`);
  return null;
}
/** A crate placed or loaded that the Mayor's order pays for. */
function orderPays(ctx: Ctx, who: string, g: Good, n: number, kind: "wall" | "train", target: string): void {
  const s = town(ctx);
  const o = s.mayorOrder;
  if (!o || o.kind !== kind || o.good !== g || o.target !== target || who === "chest" || o.week !== ctx.week() || o.era !== ctx.state.clock.era) return;
  if (crewOf(ctx, who) === o.crewId) return;
  const pay = Math.min(n * (o.rate ?? 0), o.amount - o.spent, ctx.state.town.chest);
  if (pay <= 0 || !take(ctx, "chest", pay)) return;
  give(ctx, who, pay);
  o.spent += pay;
  bump(o.paid, who, pay);
  if (o.spent >= o.amount) ctx.notice(`The Mayor's order is spent: ${o.amount} cr from the chest to ${plural(Object.keys(o.paid).length, "resident")}.`, { place: "town", cause: nameOf(ctx, o.by), kind: "board" });
}
/** A simulated Mayor gives the week's order on Monday: a hauler to the train, a builder to the wall, the rest to a crew with no line. */
function simOrder(ctx: Ctx): void {
  const s = town(ctx);
  const m = s.chairs.mayor?.holder;
  if (!m || m === "you" || (s.mayorOrder && s.mayorOrder.week === ctx.week())) return;
  const habit = ctx.resident(m)?.habit;
  const opts = orderOptions(ctx).map((x) => x.kind);
  const pref: MayorOrder["kind"][] = habit === "hauler" ? ["train", "wall", "relief"] : habit === "builder" ? ["wall", "relief", "train"] : ["relief", "train", "wall"];
  const k = pref.find((x) => opts.includes(x));
  if (k) giveOrder(ctx, m, k);
}

// ---------------------------------------------------------------- town works bought from the chest

/** The Treasurer buys a town work from the chest: up to half the balance, keeping what the bonds are owed. */
export function buyWork(ctx: Ctx, who: string, key: string): string | null {
  const s = town(ctx);
  const def = WORK_BY_KEY[key];
  if (!def) return "No such work.";
  if (s.chairs.treasurer?.holder !== who) return "Only the Treasurer commissions town works from the chest.";
  if (s.bylaw?.key === "carefulChest") return "The by-law on a careful chest forbids town works this era.";
  if (s.works?.[key]) return `${def.name} stands already.`;
  const chest = ctx.state.town.chest;
  if (def.price > Math.floor(chest / 2)) return `The Treasurer may spend up to half the chest, ${Math.floor(chest / 2)} cr.`;
  if (chest - def.price < owed(s)) return "The chest must keep what the bonds are owed.";
  take(ctx, "chest", def.price, "townworks");
  (s.works ??= {})[key] = { shift: ctx.state.clock.shift, by: who };
  const lc = def.name.replace(/^The /, "the ").replace(/^A /, "a ");
  ctx.notice(`The Treasurer, ${nameOf(ctx, who)}, commissions ${lc} from the chest for ${def.price} cr. ${def.does}`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
  ctx.enter(`Commissioned ${lc} from the chest`, nameOf(ctx, who), { place: "town" });
  minute(ctx, `Town works: ${lc}, ${def.price} cr from the chest, commissioned by the Treasurer, ${nameOf(ctx, who)}.`);
  return null;
}

// ---------------------------------------------------------------- the Foreman's standing orders

/**
 * Two of a Foreman's standing orders run here, published by the ticket office as flags. The wall order puts up to four
 * crates of a chosen good on the wall at a whistle where the person has a town posting (on the monument while schemes
 * are stopped). The train order loads their crates of a good above a number kept back, at a town posting for the train.
 */
function standingOrders(ctx: Ctx): void {
  const f = ctx.state.flags;
  const s = town(ctx);
  const said = (order: string, text: string) => {
    ctx.notice(`Standing order, ${text}`, { place: "town", cause: nameOf(ctx, "you"), kind: "report" });
    ctx.emit(EV.orderRan, { order, text, charge: 0 });
  };
  const asGood = (v: unknown): Good | null => (typeof v === "string" && (GOODS as string[]).includes(v) ? (v as Good) : null);
  // An order rides only on the person's own town posting at this whistle: nothing of theirs moves at a whistle they left
  // no posting for (visit.md; the coordinator's ruling that nothing is spent without the owner's press).
  const mine = ctx.postingsAt(ctx.now(), "town").find((x) => x.who === "you")?.p;
  const wg = mine && f["order.foreman.town.2"] ? asGood(f["order.foreman.town.2.good"]) : null;
  if (wg && have(ctx, "you", wg) > 0) {
    const sc = current(s);
    // The order gives no more than the shares allowed: playerPlace and layFootings hold it to them.
    if (sc && !march(ctx)) {
      const r = playerPlace(ctx, wg, T.wallOrder);
      if (r.ok) {
        const bonds = [...new Set(r.bonds.map((x) => nameOf(ctx, x)))];
        const left = wallRoom(ctx, "you");
        said("foreman.town.2", `wall: ${qty(r.crates, wg)} on the ${SCHEME_BY_KEY[sc.key]!.name}, ${r.shares} on your holding${bonds.length ? `, bonds with ${bonds.join(", ")}` : ""}${r.last ? ". The last crate was yours: the star" : ""}.${!r.last && !left ? ` Your ${released(ctx) ? "two shares are" : "share is"} given for the week.` : ""}`);
      }
    } else if (!march(ctx) && footingsRoom(ctx, "you") > 0 && footGoods(s).includes(wg)) {
      const n = Math.min(footingsRoom(ctx, "you"), have(ctx, "you", wg));
      if (layFootings(ctx, "you", wg, n) === null) said("foreman.town.2", `wall: the scheme is topped out, so ${qty(n, wg)} went down as footings of the next, under your name.`);
    } else if (monumentOpen(ctx)) {
      const n = Math.min(T.wallOrder, have(ctx, "you", wg));
      if (placeMonument(ctx, "you", wg, n) === null) said("foreman.town.2", `wall: schemes are stopped, so ${qty(n, wg)} went on the monument.`);
    }
  }
  const tg = mine?.data?.for === "train" && f["order.foreman.town.3"] ? asGood(f["order.foreman.town.3.good"]) : null;
  if (tg) {
    const keep = Math.max(0, Number(f["order.foreman.town.3.keep"]) || 0);
    for (const o of s.orders.filter((x) => x.leaves > ctx.state.clock.shift).sort((a, b) => a.leaves - b.leaves)) {
      const spare = have(ctx, "you", tg) - keep;
      if (spare <= 0 || !orderRoom(o, tg) || !trainRoom(ctx, o, "you")) continue;
      const n = load(ctx, o, "you", tg, spare);
      const x = o.goods.find((y) => y.g === tg)!;
      if (n) said("foreman.town.3", `train: ${qty(n, tg)} loaded on the ${o.label} train, ${keep} kept back. The order for ${goodName(tg)} stands at ${x.loaded} of ${x.need}.`);
    }
  }
}

// ---------------------------------------------------------------- the mantelpiece

/** Put an article on the player's mantelpiece, or rewrite one already there with the same id (a record beaten). */
function keepArticle(ctx: Ctx, a: { id: string; name: string; worth: number; from: string; docket: string }): void {
  const arts = ctx.state.player.articles;
  const i = arts.findIndex((x) => x.id === a.id);
  if (i >= 0) arts[i] = a; else arts.push(a);
}
/**
 * A hold carried on a posting (trade emits EV.runSold for each): the first is kept as its way bill, and so is the best
 * paid, rewritten each time it is beaten. A hold is two crates and pays about a shift's wage, so 60 cr is a good one.
 */
export function onRunSold(ctx: Ctx, p: { who?: string; good?: Good; crates?: number; credits?: number; road?: string }): void {
  if (p?.who !== "you" || !p.good || !p.crates) return;
  const s = town(ctx);
  const rec = (s.records ??= {});
  const line = `${qty(p.crates, p.good)}, ${p.road ?? "from the gate"}, paid ${p.credits ?? 0} cr, ${ctx.when()}.`;
  // The first hold is kept once. The best paid is a later hold that paid more than the first and than any since, so the
  // one waybill is never on the mantelpiece twice.
  if (!ctx.state.player.articles.some((a) => a.id === "town-waybill-first")) {
    keepArticle(ctx, { id: "town-waybill-first", name: "Waybill, your first hold carried", worth: 5, from: "Trade", docket: `${line} Signed at the bin.` });
    rec.sale = Math.max(rec.sale ?? 0, p.credits ?? 0);
    return;
  }
  if ((p.credits ?? 0) > (rec.sale ?? 0) && (p.credits ?? 0) >= 60) {
    rec.sale = p.credits ?? 0;
    keepArticle(ctx, { id: "town-waybill-best", name: "Waybill, the best paid hold you have carried", worth: 10, from: "Trade", docket: `${line} Framed while it stands.` });
  }
}
/** A slip settled at the Tote: the best paid slip is kept, framed, and replaced when a better one is paid. */
export function onBet(ctx: Ctx, p: { who?: string; stake?: number; returned?: number }): void {
  if (p?.who !== "you" || !p.stake || (p.returned ?? 0) <= p.stake) return;
  const rec = (town(ctx).records ??= {});
  if ((p.returned ?? 0) <= (rec.slip ?? 0)) return;
  rec.slip = p.returned ?? 0;
  keepArticle(ctx, { id: "town-slip-best", name: "Betting slip, paid by the Tote, framed", worth: 5, from: "the Tote", docket: `${p.stake} cr staked and ${p.returned} cr paid, ${ctx.when()}. The best bet you have had paid.` });
}

// ---------------------------------------------------------------- the whistle

/** Everything the town does in a shift. Called from the system's onWhistle. */
export function whistle(ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  const day = ctx.day(), wh = ctx.whistle();
  const marching = march(ctx);
  // The town postings of this whistle are settled first: what was carried home is in the stores before anyone places.
  settleTown(ctx);
  // The Company is up from the gate: schemes stop where they stand and the monument course opens for the fortnight.
  if (marching && s.marchTold !== ctx.state.clock.era) {
    s.marchTold = ctx.state.clock.era;
    monumentOf(ctx);
    const cur = current(s);
    ctx.notice(`The Company is up from the gate. Schemes stop${cur ? `: the ${SCHEME_BY_KEY[cur.key]!.name} stands at ${filledCount(cur)} of ${slotCount(cur)} crates until the new era` : ""}. The Despatch Office posts no export order until the new era. The monument course is open to the last whistle. Any crate adds to its height, ${T.course} to a course, and every hand goes on its plaque. What is left in a store at the gates goes back to the Company; what is in the monument stays.`,
      { kind: "hooter", place: "town", cause: "The Company" });
    minute(ctx, "Schemes stopped for the Audit. The monument course opened.");
  }
  // A scheme a week: the scheme named goes up at Monday 06.00, unless one still stands under scaffold or the Company is on the march.
  if (!current(s) && !wallDone(s)) {
    if (!s.draw.length) drawNext(ctx);
    if (day === 0 && wh === 0 && !marching && s.draw.length) {
      const left = drawLeft(s);
      if (s.named) openScheme(ctx, s.named.key, s.named.by);
      else openScheme(ctx, left[0] ?? s.draw[0]!, "lot");
    }
  } else if (wallDone(s)) openMonument(ctx);
  const sc = current(s);
  // A scheme that carries over is cut again on Monday among the hands it then has.
  if (sc && (!sc.cut || (day === 0 && wh === 0 && sc.cut.week !== weekIndex(ctx)))) recut(ctx, sc);
  weekBook(ctx);
  if (day === 0 && wh === 0) monday(ctx);
  if (day === 6 && wh === 2 && built(s, "signalBox")) postOrders(ctx, now + 1);
  if (!s.orders.some((o) => o.leaves > now && o.label === "Friday") && ctx.week() <= WEEKS_PER_ERA && day <= 4) postOrders(ctx, weekStart(ctx));
  postTuesday(ctx);
  openBylaw(ctx);
  fillChairs(ctx);
  clerkNames(ctx);
  chairWork(ctx);
  // The player's standing orders run before the other residents', at the whistle, as a machine would.
  standingOrders(ctx);
  simulate(ctx);
  // A fourth whistle on Saturdays, by the town's resolution: the residents work the wall and the sidings a second time.
  if (ctx.mod(MOD.fourthWhistle, 0) >= 1 && day === 5 && wh === 2) {
    simulate(ctx);
    ctx.notice("The fourth whistle, Saturday. The town's residents work the wall and the sidings a second time.", { place: "town", kind: "board", cause: "The town's resolution" });
  }
  simDownTools(ctx);
  for (const o of [...s.orders]) if (o.leaves <= now) depart(ctx, o);
  if (s.bylawVote && now >= s.bylawVote.closes) closeBylaw(ctx);
  if (isMeeting(ctx)) meeting(ctx);
  if (s.prize && s.prize.until <= now) s.prize = null;
  if (s.chairs.mayor && s.chairs.mayor.until <= now && !s.election) delete s.chairs.mayor;
  // A Mayor who names no benefit in two days has it drawn by the lot, under the lot's name and not theirs.
  if (s.prizeDraw.length && !s.prize && s.chairs.mayor?.holder === "you" && now - s.chairs.mayor.from >= 6) drawPrize(ctx);
  if (s.dividends.length > 40) s.dividends.splice(0, s.dividends.length - 40);
  stampArticles(ctx);
  publishOffer(ctx);
}

/** The mantelpiece keeps the shift each article was first seen at home. */
export function stampArticles(ctx: Ctx): void {
  const s = town(ctx);
  const seen = (s.arrived ??= {});
  const ids = new Set(ctx.state.player.articles.map((a) => a.id));
  for (const id of ids) if (seen[id] === undefined) seen[id] = ctx.state.clock.shift;
  for (const id of Object.keys(seen)) if (!ids.has(id)) delete seen[id];
}

/** Who a chair would pass to if the meeting were held now, on the fortnight's count so far. */
export function leading(ctx: Ctx, chair: "treasurer" | "marshal"): { who: string; n: number } | undefined {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  const metric = chair === "treasurer" ? s.fort.fullLoad : s.fort.wins;
  const prev = s.chairs[chair]?.holder;
  const busy = new Set(Object.entries(s.chairs).filter(([k, t]) => k !== chair && t && t.until > now).map(([, t]) => t!.holder));
  const best = Object.entries(metric).filter(([w]) => w !== prev && !busy.has(w)).sort((a, b) => b[1] - a[1])[0];
  return best ? { who: best[0], n: best[1] } : undefined;
}

/** The agenda posted before a meeting: what is on the table, and what passes if nothing changes. */
export function agenda(ctx: Ctx): string[] {
  const s = town(ctx);
  const out: string[] = [];
  const c = s.charter;
  if (c) {
    const def = CHARTER_BY_KEY[c.what];
    const got = subscribed(c);
    const subs = Object.entries(c.subs).sort((a, b) => b[1] - a[1]);
    out.push(`Charter for ${def.name}, raised by ${whoOf(ctx, c.raisedBy)}: ${got} of ${c.fee} cr from ${plural(subs.length, "subscriber")}.${subs[0] ? ` Largest: ${whoOf(ctx, subs[0][0])}, ${subs[0][1]} cr.` : ""}`);
    out.push(got >= c.fee ? `If nothing changes it passes, and ${def.name} is founded at the whistle.` : `If nothing changes it lapses, ${c.fee - got} cr short, and every subscription is handed back.`);
  } else out.push("No charter is on the table. If nothing changes the meeting founds nothing.");
  for (const k of ["treasurer", "marshal"] as const) {
    if (!s.founded[k]) continue;
    const l = leading(ctx, k);
    const mine = (k === "treasurer" ? s.fort.fullLoad : s.fort.wins).you ?? 0;
    out.push(`${CHAIR_NAME[k]}: ${l ? `passes to ${whoOf(ctx, l.who)} on ${k === "treasurer" ? plural(l.n, "crate") + " loaded on full trains" : plural(l.n, "hearing") + " won"}` : `nobody has a count yet. It goes by ${k === "treasurer" ? "crates loaded on full trains" : "hearings won"} this fortnight, and with no count, by crates placed on the wall`}. Your count: ${mine}.`);
  }
  if (s.founded.clerk) out.push(`Clerk of Works: not decided here. ${s.chairs.clerk ? `${whoOf(ctx, s.chairs.clerk.holder)} sits` : "Vacant"} until the scheme under scaffold tops out, when the chair goes to its largest holder.`);
  if (s.election) out.push(`Election of the Mayor: ${s.election.candidates.length ? s.election.candidates.map((x) => whoOf(ctx, x)).join(", ") : "nobody stands yet"}. Each street has one vote.`);
  return out;
}

/** The Treasurer's weekly business: a bond issue, the commission of crates, and (a resident Treasurer) a town work. */
function treasurerWeek(ctx: Ctx, tre: string): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  (s.chairWeek ??= {}).treasurer = weekIndex(ctx);
  // A bond issue is lent to the scheme under scaffold and repaid with its tenth when that scheme stands.
  const sc = current(s);
  if (sc && !march(ctx)) s.issue = { rate: s.prize?.key === "bondsHigh" ? 0.12 : T.bondRate, due: -1, left: T.bondIssue, by: tre, scheme: sc.key };
  // The chest commissions no more than a hand's share: it builds beside the residents, not in their place.
  const cap = Math.min(s.bylaw?.key === "carefulChest" ? T.carefulCap : T.commissionMax, sc?.cut?.share ?? T.commissionMax);
  const n = commission(ctx, Math.min(cap, tre === "you" ? s.commission : ctx.state.town.chest >= 3000 ? 8 : 0));
  ctx.notice(`The Treasurer, ${nameOf(ctx, tre)}, ${s.issue ? `opens a bond issue of ${T.bondIssue} cr on the ${SCHEME_BY_KEY[s.issue.scheme!]!.name} at ${Math.round(s.issue.rate * 100)} in the hundred, repaid when it stands` : "opens no bonds with no scheme under scaffold"}${n ? `, and commissions ${plural(n, "crate")} for the wall from the chest` : ""}.`,
    { place: "town", cause: nameOf(ctx, tre), kind: "board" });
  // A resident Treasurer buys the cheapest town work the chest can carry twice over.
  if (tre !== "you") {
    const next = WORKS.filter((w) => !s.works?.[w.key]).sort((a, b) => a.price - b.price)[0];
    if (next && ctx.state.town.chest >= 2 * next.price + owed(s) && ctx.rng("town.works")() < 0.5) buyWork(ctx, tre, next.key);
  }
}
/** Whether the person, as Treasurer, may still open this week's business. */
export const weekOpen = (ctx: Ctx): boolean => {
  const s = town(ctx);
  return !!s.founded.treasurer && s.chairs.treasurer?.holder === "you" && s.chairs.treasurer.until > ctx.state.clock.shift && (s.chairWeek?.treasurer ?? -1) !== weekIndex(ctx);
};
/** The person, as Treasurer, opens the week's bond issue and commissions the crates they set, by their own press. */
export function openWeek(ctx: Ctx): string | null {
  const s = town(ctx);
  if (s.chairs.treasurer?.holder !== "you") return "You do not hold the Treasurer's chair.";
  if (!weekOpen(ctx)) return "This week's issue and commission are done.";
  treasurerWeek(ctx, "you");
  return null;
}
/**
 * A resident chair holder's weekly business, done once a week at the first whistle they look in: the Treasurer's issue
 * and commission, the Marshal's bounty, the Mayor's benefit and order. Nothing is done in their name while they are away.
 */
function chairWork(ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  const idx = weekIndex(ctx);
  const done = (s.chairWeek ??= {});
  const holder = (k: ChairKey) => { const t = s.chairs[k]; return t && t.until > now && t.holder !== "you" && ctx.present(t.holder) ? t.holder : undefined; };
  const tre = s.founded.treasurer ? holder("treasurer") : undefined;
  if (tre && done.treasurer !== idx) treasurerWeek(ctx, tre);
  const mar = s.founded.marshal ? holder("marshal") : undefined;
  if (mar && done.marshal !== idx && s.bountyWeek !== ctx.week()) { done.marshal = idx; postBounty(ctx, mar); }
  const m = s.chairs.mayor && s.chairs.mayor.holder !== "you" && ctx.present(s.chairs.mayor.holder) ? s.chairs.mayor.holder : undefined;
  if (m) {
    if (!s.prize && s.prizeDraw.length) {
      const r = ctx.resident(m);
      const pref = r?.habit === "builder" ? "wallMoney" : r?.habit === "hauler" ? "trainBonus" : r?.habit === "delver" ? "lampsLit" : r?.habit === "clerk" ? "bondsHigh" : "";
      pickPrize(ctx, s.prizeDraw.includes(pref) ? pref : s.prizeDraw[0]!, m);
    }
    if (done.mayor !== idx) { done.mayor = idx; simOrder(ctx); }
  }
}
/**
 * A founded chair left empty because nobody was there to take it is taken up at the first whistle someone who would
 * have had it looks in: the Clerk's by the last scheme's shares, the others by the fortnight's count.
 */
function fillChairs(ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  if (isMeeting(ctx)) return;
  const vacant = (k: ChairKey) => !s.chairs[k] || s.chairs[k]!.until <= now;
  if (s.founded.clerk && vacant("clerk")) {
    const last = lastBuilt(s);
    const busy = new Set(Object.entries(s.chairs).filter(([k, t]) => k !== "clerk" && t && t.until > now).map(([, t]) => t!.holder));
    const prev = s.chairs.clerk?.holder;
    const who = Object.entries(last?.shares ?? {}).sort((a, b) => b[1] - a[1]).map(([w]) => w).find((w) => w !== prev && !busy.has(w) && canSit(ctx, w));
    if (who) {
      const until = nextMeeting(ctx, now + 1);
      s.chairs.clerk = { holder: who, from: now, until };
      s.chairLog.push({ chair: "clerk", who, from: now, until });
      ctx.notice(`${nameOf(ctx, who)} takes up the Clerk's chair, empty since the ${SCHEME_BY_KEY[last!.key]!.name} topped out, on a holding of ${last!.shares[who] ?? 0} in it.`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
    }
  }
  for (const k of ["treasurer", "marshal"] as const) {
    if (!s.founded[k] || !vacant(k)) continue;
    const before = s.chairs[k]?.holder;
    appoint(ctx, k, nextMeeting(ctx, now + 1));
    const h = s.chairs[k];
    if (h && h.from === now && h.holder !== before) ctx.notice(`${nameOf(ctx, h.holder)} takes up the ${CHAIR_NAME[k]}'s chair to ${whenShort(ctx, h.until)}.`, { place: "town", cause: nameOf(ctx, h.holder), kind: "board" });
  }
  if (s.chairLog.length > 40) s.chairLog.splice(0, s.chairLog.length - 40);
}

function monday(ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  // Dividends from each standing scheme's takings.
  let yours = 0;
  const from: string[] = [];
  for (const sc of s.schemes) {
    const def = SCHEME_BY_KEY[sc.key]!;
    if (sc.toppedOut === undefined || !def.takings) continue;
    give(ctx, "chest", def.takings, "takings");
    let part = Math.floor(def.takings * T.takingsToHolders);
    if (s.prize?.key === "dividendDay") part += Math.round(part / 10);
    if (!take(ctx, "chest", part)) continue;
    const total = sum(sc.shares);
    let paid = 0, mine = 0;
    // Working shares, a by-law: a holder who has placed nothing on the wall in the last two weeks is passed over.
    const working = s.bylaw?.key === "workingShares";
    for (const [who, n] of Object.entries(sc.shares)) {
      if (working && (s.lastPlaced?.[who] ?? -99) < weekIndex(ctx) - 2) continue;
      const d = Math.floor((part * n) / Math.max(1, total));
      if (d <= 0) continue;
      give(ctx, who, d); paid += d;
      if (who === "you") mine = d;
    }
    give(ctx, "chest", part - paid);
    sc.paid += paid;
    s.dividends.push({ shift: now, scheme: sc.key, total: paid, yours: mine, era: ctx.state.clock.era });
    if (mine) { yours += mine; from.push(def.name); }
  }
  if (yours) ctx.notice(`Dividends: ${yours} cr from the ${from.join(", the ")}.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
  // Bonds whose scheme stands and that the chest could not meet at topping out are tried again.
  repayBonds(ctx);
  // The Baths: the roll of last week's crates, read by name. Nothing is paid and nothing is given; it is read out.
  const hands = Object.entries(s.weekHands ?? {}).sort((a, b) => b[1] - a[1]);
  if (built(s, "baths") && hands.length) {
    const n = hands.reduce((a, [, k]) => a + k, 0);
    const yoursN = s.weekHands?.you ?? 0;
    ctx.notice(`The roll, read at the Baths: ${plural(n, "crate")} on the wall last week from ${plural(hands.length, "hand")}. ${hands.slice(0, 8).map(([w, k]) => `${nameOf(ctx, w)} ${k}`).join(", ")}${hands.length > 8 ? `, and ${hands.length - 8} more` : ""}.${yoursN ? ` Your ${plural(yoursN, "crate")} ${yoursN === 1 ? "was" : "were"} read with them.` : ""}`,
      { place: "town", kind: "board", cause: "The Baths" });
    minute(ctx, `The roll at the Baths: ${n} crates from ${hands.length} hands, most from ${nameOf(ctx, hands[0]![0])}.`);
  }
  s.weekHands = {};
  if (s.mayorOrder) s.mayorOrder = null;
  // The Treasurer's week: a bond issue and a commission. A resident Treasurer's is done when they next look in
  // (chairWork); the person's only when they press for it on the chest tab (openWeek), never in their name at a whistle.
  s.issue = null;
  // The relief: feed for a crew with no line.
  if (s.founded.relief) {
    for (const crew of ctx.state.crews) {
      if ((ctx.state.lines ?? []).some((l) => l.holder === crew.id)) continue;
      const who = crew.isPlayers ? "you" : crew.members.find((m) => m !== "you");
      if (!who || !take(ctx, "chest", 2 * gate(ctx, "plate"), "company")) continue;
      bump(s.ledger.gSrc, "company", 2);
      giveCrates(ctx, who, "plate", 2);
      if (who === "you") ctx.notice("The relief: your crew holds no line, and draws 2 crates of plate from the chest.", { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    }
  }
}

/** How far above nothing an understudy must stand with a candidate outside its crew to vote for them on that alone. */
export const VOTE_REGARD = 1;
/**
 * An understudy's vote for Mayor: itself if it stands, else its own crew's candidate; else the candidate it stands best
 * with, when any stands above VOTE_REGARD with it; else the one who has placed the most crates at the wall six times in
 * ten, and anyone at random the rest. Exported for the check.
 */
export function simVote(ctx: Ctx, voter: string, candidates: string[], rnd: () => number): string {
  const s = town(ctx), crew = ctx.resident(voter)?.crewId;
  const own = candidates.find((c) => c === voter) ?? candidates.find((c) => ctx.resident(c)?.crewId === crew);
  if (own) return own;
  let best: string | null = null, bestR = VOTE_REGARD;
  for (const c of candidates) { const g = ctx.regard(voter, c); if (g > bestR) { best = c; bestR = g; } }
  if (best) return best;
  const fame = (id: string) => s.totals.placed[id] ?? 0;
  return rnd() < 0.6 ? [...candidates].sort((a, b) => fame(b) - fame(a))[0]! : candidates[Math.floor(rnd() * candidates.length)]!;
}

/**
 * The understudies. Each one that looks in at this whistle (ctx.present) makes a visit: it brings crates home from a
 * run, and then does what any resident may do, under the same limits as the person: its share at the wall and the
 * train, footings once a scheme has topped out, its share of a charter, its vote. Nothing is done in the name of one
 * who is away. The Company acts only under its own name.
 */
function simulate(ctx: Ctx): void {
  const s = town(ctx);
  const rnd = ctx.rng("town.sim");
  const order = sims(ctx).filter((r) => ctx.present(r.id)).map((r) => ({ r, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.r);
  const marching = march(ctx), monOpen = monumentOpen(ctx);
  // Lenses and tool steel come off four lines in the works. A crew that holds one has them to give; the rest are short.
  const scarceOf = (crewId: string): Good[] => (ctx.state.lines ?? []).filter((l) => l.holder === crewId && SCARCE.includes(l.good)).map((l) => l.good);
  const habitOf = (m: Record<string, number>, h: string) => m[h] ?? m.other ?? 0;
  for (const r of order) {
    const held = (g: Good) => ctx.held(r.id, g);
    const sc = current(s);
    // Crates reach an understudy's store only by a town posting, a hold at a time, paid at the gate from its purse.
    // Where trade draws the day sheets it fills the understudies' boxes and pays for the postings it settles. In a town
    // on its own the understudy posts its boxes here, and the Company's day rate for the shifts it worked elsewhere
    // stands in for trade's pay.
    if (!tradeInPlay(ctx)) give(ctx, r.id, habitOf(VISIT.pay, r.habit), "works");
    // A room it has pinned (goals sets an understudy's pin by temper) is fitted out at the visit it holds what it takes.
    const pinned = pinnedRoom(ctx, r.id);
    if (pinned) fitRoom(ctx, pinned, r.id);
    if (ctx.pinOf(r.id) === WANT.monument) layCourse(ctx, r.id);
    if (!tradeInPlay(ctx)) postForShare(ctx, r.id);
    // Crates go where they were carried for: those carried for the wall are kept from the train until the wall has
    // had them (town5: the train took the crates carried for the wall's last open place, and a town of three waited
    // weeks on one crate of coolant). A crate kept for a pinned room goes to neither.
    const keep = keptForRoom(ctx, r.id);
    const forWall = s.meant?.[`${r.id}:wall`] ?? {};
    // The wall still wants a good while the scheme has a place for it within its last two shares (its last places are
    // what a small town waits on; a scheme with many places open takes crates from anyone), or the footings take it.
    const wallWants = (g: Good): boolean => {
      const now = current(s);
      if (marching) return false;
      if (!now) return !wallDone(s) && footGoods(s).includes(g);
      return (stillNeeds(now)[g] ?? 0) > 0 && slotCount(now) - filledCount(now) <= 2 * (now.cut?.share ?? 1);
    };
    const spareOf = (g: Good, _late: boolean) => held(g) - (keep[g] ?? 0) - (wallWants(g) ? forWall[g] ?? 0 : 0);
    const loadTrain = (wallToo: boolean) => {
      for (const o of s.orders) {
        if (o.leaves < ctx.state.clock.shift) continue;
        if (rnd() >= habitOf(VISIT.load, r.habit)) continue;
        const mine = weekBook(ctx).train[o.id]?.[r.id] ?? 0;
        if (mine >= (o.share ?? 0) && r.habit !== "hauler" && rnd() >= habitOf(VISIT.second, r.habit)) continue;
        for (const x of [...o.goods].sort((a, b) => (b.need - b.loaded) - (a.need - a.loaded))) load(ctx, o, r.id, x.g, Math.min(trainRoom(ctx, o, r.id), spareOf(x.g, wallToo)));
      }
    };
    loadTrain(false);
    // The wall: a share, and one more once released.
    if (sc && !marching && sc.toppedOut === undefined) {
      const given = weekBook(ctx).wall[r.id] ?? 0;
      const share = sc.cut?.share ?? 1;
      const go = given < share ? rnd() < habitOf(VISIT.place, r.habit) : rnd() < habitOf(VISIT.second, r.habit);
      let room = go ? wallRoom(ctx, r.id) : 0;
      let n = 0;
      // Pass after pass: a crate placed below opens the slot above it for a crate carried for that slot. Crates kept
      // for a pinned room stay in the store.
      for (let moved = true; moved && room > 0 && sc.toppedOut === undefined;) {
        moved = false;
        for (const g of [...SCARCE, ...GOODS.filter((x) => !SCARCE.includes(x))]) {
          while (room > 0 && held(g) > (keep[g] ?? 0) && sc.toppedOut === undefined) {
            const at = bestSlot(ctx, sc, g, r.id);
            if (!at || !takeCrates(ctx, r.id, g, 1, true)) break;
            const res = putCrate(ctx, sc, at.r, at.i, r.id);
            gaveWall(ctx, r.id, 1, share, res.last);
            n++; room--; moved = true;
          }
        }
      }
      if (n) ctx.emit(EV.placed, { who: r.id, crates: n, schemeId: sc.key });
    } else if (!sc && !marching && footingsRoom(ctx, r.id) > 0 && rnd() < habitOf(VISIT.place, r.habit)) {
      // Footings of the next scheme, one share, from what the footings row takes.
      let room = footingsRoom(ctx, r.id);
      for (const g of footGoods(s)) {
        const n = Math.min(room, held(g) - (keep[g] ?? 0));
        if (n > 0 && layFootings(ctx, r.id, g, n) === null) room -= n;
      }
    }
    // A crate carried for a good the wall no longer wants may go on the train after all. The rest wait for the wall.
    if (Object.keys(forWall).length) {
      loadTrain(true);
      for (const g of Object.keys(forWall) as Good[]) { forWall[g] = Math.min(forWall[g] ?? 0, held(g)); if (!forWall[g] || !wallWants(g)) delete forWall[g]; }
      if (!Object.keys(forWall).length) delete s.meant![`${r.id}:wall`];
    }
    // The monument: with the Audit a fortnight off every resident puts spare crates in, since the Company takes what is
    // left at the gates; in a finished town it is the builders' weekly work.
    if (monOpen && (marching || !sc) && rnd() < (marching ? (r.habit === "builder" ? 0.8 : 0.4) : r.habit === "builder" ? 0.5 : 0.05)) {
      for (let k = 0; k < (marching ? 2 : 1); k++) {
        const g = [...GOODS].sort((a, b) => held(b) - held(a))[0]!;
        if (held(g) > 0) placeMonument(ctx, r.id, g, 1);
      }
    }
    // The monument's list, open all era: in the Audit's fortnight a purse the Audit will cancel goes on it.
    const spare = ctx.purse(r.id) - STARTING_PURSE;
    if (marching && spare >= POSTING.crateWorth && rnd() < VISIT.list) giveMonument(ctx, r.id, spare);
    // Nothing is sold from an understudy's store behind its back: a crate the town cannot take waits in the store, as
    // the person's does, for the next scheme, the footings, a train or the monument.
    // The meeting hall: raise the next charter, subscribe a share.
    if (!s.charter && !isMeeting(ctx) && (r.habit === "builder" || r.habit === "clerk") && rnd() < VISIT.raise) {
      const avail = available(s, ctx);
      if (avail.length) raiseCharter(ctx, avail[0]!, r.id);
    }
    // Leaned by how it stands toward the one who raised the charter.
    if (s.charter && rnd() < ctx.lean(habitOf(VISIT.subscribe, r.habit), r.id, s.charter.raisedBy)) {
      const share = s.charter.share ?? 0;
      if (ctx.purse(r.id) >= share) subscribe(ctx, r.id, share);
    }
    // Bonds, from a clerk with credits to spare.
    if (s.issue && s.issue.left > 0 && r.habit === "clerk" && ctx.purse(r.id) >= 1500 && rnd() < 0.3) lend(ctx, r.id, T.bondUnit);
    // The by-law: a vote by what the resident's habit likes.
    const v = s.bylawVote;
    if (v && !v.votes[r.id]) {
      const score = (k: string) => (BYLAW_BY_KEY[k]!.likes[r.habit] ?? 0) + rnd() * 2.5;
      v.votes[r.id] = [...v.drafts].sort((a, b) => score(b) - score(a))[0]!;
    }
    // An election: stand, and vote.
    const e = s.election;
    if (e) {
      if (!e.candidates.includes(r.id) && e.candidates.filter((c) => c !== "you").length < 3 && r.id !== s.chairs.mayor?.holder
        && (r.habit === "punter" || r.habit === "keeper" || r.habit === "builder") && rnd() < 0.25) stand(ctx, r.id);
      if (e.candidates.length && !e.votes[r.id]) vote(ctx, r.id, simVote(ctx, r.id, e.candidates, rnd));
    }
  }
  // An election opens two weeks before a term ends.
  if (!s.election && s.founded.mayoralty && s.chairs.mayor && s.chairs.mayor.until === nextMeeting(ctx, ctx.state.clock.shift + 1)) {
    s.election = { candidates: [], votes: {}, at: s.chairs.mayor.until };
  }
}

/** The Audit: goods inside the gates go back to the Company, balances clear, live orders and charters lapse. */
export function audit(ctx: Ctx): void {
  const s = town(ctx);
  for (const o of s.orders) bump(s.ledger.gSink, "audit", o.goods.reduce((a, x) => a + x.loaded, 0));
  s.orders = [];
  s.meant = {};
  if (s.charter) {
    const c = s.charter;
    handBack(ctx, c);
    s.charter = null;
    if (c.what === "mayoralty") s.election = null;
  }
  // A bond is repaid when its scheme stands and not before: one on a scheme left under scaffold carries into the new era.
  s.issue = null;
  // Calendar marks carried into the next era are counted from its first shift.
  const per = SHIFTS_PER_WEEK * WEEKS_PER_ERA;
  for (const t of Object.values(s.chairs)) if (t) { t.until = Math.max(0, t.until - per); t.from -= per; }
  if (s.prize) s.prize.until = Math.max(0, s.prize.until - per);
  if (s.election) s.election.at = Math.max(0, s.election.at - per);
  if (s.pickBy >= 0) s.pickBy = 0;
  if (s.named) s.named.at = 0;
  // The era's course of the monument is measured and entered: it is what the town made of the goods the Company was about to take.
  const m = s.monument;
  if (m && m.eraCrates > 0) {
    const era = ctx.state.clock.era;
    const hands = Object.entries(m.eraHands).sort((a, b) => b[1] - a[1]);
    m.eras.push({ era, crates: m.eraCrates, hands: hands.length, top: hands[0]?.[0] });
    if (m.eras.length > 12) m.eras.splice(0, m.eras.length - 12);
    ctx.enter(`The monument course of Era ${era}`, `${m.eraCrates} crates by ${plural(hands.length, "hand")}`, { record: true, place: "town" });
    ctx.notice(`The monument course of Era ${era} is measured at the gates: ${plural(m.eraCrates, "crate")} from ${plural(hands.length, "hand")}, most from ${nameOf(ctx, hands[0]?.[0])}. It stands at ${plural(monumentCourses(s), "course")}.`, { kind: "board", place: "town", cause: "The town" });
    minute(ctx, `Monument course of Era ${era}: ${m.eraCrates} crates, ${hands.length} hands.`);
    m.eraCrates = 0; m.eraHands = {};
  }
  ctx.state.mods.forEach((m) => { if (m.cause.startsWith("Mayor") && m.untilShift !== undefined) m.untilShift = Math.max(1, m.untilShift - per); });
  // The core empties every understudy's store and sets every purse to STARTING_PURSE right after this event: the
  // ledger books what goes back to the Company.
  for (const r of sims(ctx)) {
    bump(s.ledger.gSink, "audit", GOODS.reduce((a, g) => a + ctx.held(r.id, g), 0));
    const d = ctx.purse(r.id) - STARTING_PURSE;
    if (d > 0) bump(s.ledger.sink, "audit", d); else bump(s.ledger.src, "audit", -d);
  }
  const pd = ctx.state.player.credits - STARTING_PURSE;
  if (pd > 0) bump(s.ledger.sink, "audit", pd); else bump(s.ledger.src, "audit", -pd);
  s.prize = null;
  s.fort = { shares: {}, fullLoad: {}, wins: {}, placed: {} };
  // The by-law holds until the Audit; the Mayor's order lapses with the week.
  if (s.bylaw) minute(ctx, `The by-law ${BYLAW_BY_KEY[s.bylaw.key]?.name ?? s.bylaw.key} lapses at the Audit.`);
  s.bylaw = null; s.bylawVote = null; s.mayorOrder = null;
}

export function onHearing(ctx: Ctx, p: { lineId?: string; loser?: string; winner?: string; who?: string; winnerWho?: string | null }): void {
  const s = town(ctx);
  // The Marshal's chair goes on hearings won. The yard names the winner's owner in `winnerWho`; `who` is only who filed.
  const won = p && "winnerWho" in p ? p.winnerWho : p?.who;
  if (won && won !== "company" && (won === "you" || ctx.resident(won))) bump(s.fort.wins, won);
  if (s.founded.memorial && p?.loser) {
    s.memorial.push({ name: p.loser, fight: `Hearing, Line ${p.lineId ?? "?"}, won by ${p.winner ?? "?"}`, shift: ctx.state.clock.shift });
    if (s.memorial.length > 40) s.memorial.splice(0, s.memorial.length - 40);
  }
  // The bench in the square, once the chest has bought it: every hearing won is carved on it.
  if (s.works?.bench && p?.winner && p.loser) {
    (s.bench ??= []).push({ shift: ctx.state.clock.shift, text: `${p.winner} beat ${p.loser}, Line ${p.lineId ?? "?"}${won && won !== "company" ? ` (${nameOf(ctx, won)})` : ""}` });
    if (s.bench.length > 40) s.bench.splice(0, s.bench.length - 40);
  }
  // A hearing the player's keeper won leaves its kill plate on the mantelpiece.
  if (won === "you" && p?.loser) {
    keepArticle(ctx, { id: `town-kill-${ctx.state.clock.era}-${ctx.state.clock.shift}-${p.lineId ?? "x"}`, name: `Kill plate, ${p.loser}`, worth: 25, from: "the yard",
      docket: `Hearing, Line ${p.lineId ?? "?"}, ${ctx.when()}. ${p.winner ?? "Your keeper"} beat ${p.loser}.` });
  }
}

export function setup(ctx: Ctx): void {
  const s = town(ctx);
  // A new town's first scheme is drawn and goes up at once: the gates open on a Monday.
  if (!s.schemes.length && !s.draw.length) { drawNext(ctx); if (s.named) openScheme(ctx, s.named.key, s.named.by); }
  if (!s.orders.length && ctx.day() <= 4) postOrders(ctx, weekStart(ctx));
  openBylaw(ctx);
  publishOffer(ctx);
}

// ---------------------------------------------------------------- wants (keeper three, ruling R1b)

/** The first of a resident's boxes still open, or null. */
function openBox(ctx: Ctx, who: string): number | null {
  for (const at of ctx.boxes()) if (!ctx.posting(who, at)) return at;
  return null;
}
/** The town's offer as a want's posting, in that resident's first open box. */
function offerPosting(ctx: Ctx, who: string, o: TownOffer | null, pays?: string): Want["posting"] {
  const at = openBox(ctx, who);
  if (!o || at === null) return undefined;
  return { at, p: townPosting(o.good, o.for, undefined, o.cost), text: o.text, ...(pays ? { pays } : {}) };
}
/** A room not yet fitted: its crates by good and its credits, and a hold of the good it is shortest of. */
export function roomWant(ctx: Ctx, who: string, key: string): Want {
  const def = ROOM_BY_KEY[key]!;
  const goods = Object.entries(def.goods) as [Good, number][];
  const needs: WantNeed[] = goods.map(([g, n]) => ({ of: "crates", good: g, have: Math.min(free(ctx, who, g), n), need: n }));
  needs.push({ of: "cr", have: Math.min(ctx.purse(who), def.credits), need: def.credits });
  // R8: the town's own posting for a room carries only grit or coolant from the gate, the goods the gate always sells.
  // The rest come off docks, on a want posted for a hold home, or from a neighbour (goals' YOURS row lays them out).
  const short = goods.map(([g, n]) => ({ g, n, gap: n - inHand(ctx, who, g) })).filter((x) => x.gap > 0 && RAW_GOODS.includes(x.g)).sort((a, b) => b.gap - a.gap)[0];
  const at = openBox(ctx, who);
  const title = `The ${def.name.toLowerCase()}`;
  const w: Want = { id: WANT.room(key), title, needs, go: { place: "town", sub: "house" } };
  if (short && at !== null) {
    const cost = HOLD * gate(ctx, short.g);
    w.posting = { at, p: townPosting(short.g, "room", key, cost), text: `Carry ${HOLD} ${goodName(short.g)} home from the gate for ${title.toLowerCase()}, ${cost} cr out.`,
      pays: `${Math.min(short.n, free(ctx, who, short.g) + HOLD)} of ${short.n} ${goodName(short.g)} in store` };
  }
  return w;
}
/**
 * What `who` could pin in the town now: each room their house lacks, their share of the scheme going up (or of the
 * next scheme's footings), their share of the next train, their share of the charter on the table, and a course of
 * the monument on its list. Read only: no state is written here.
 */
export function wants(ctx: Ctx, who: string): Want[] {
  const s = ctx.state.places.town as TownSlice | undefined;
  if (!s || s.v !== 1 || (who !== "you" && !ctx.resident(who))) return [];
  const out: Want[] = [];
  const rooms = roomsOf(s, who);
  for (const def of ROOMS) if (!rooms.includes(def.key)) out.push(roomWant(ctx, who, def.key));
  // The wall: a share of the scheme under scaffold, or of the next scheme's footings once one has topped out.
  const sc = march(ctx) ? undefined : current(s);
  const given = s.wk && s.wk.idx === weekIndex(ctx) ? s.wk.wall[who] ?? 0 : 0;
  if (sc?.cut) {
    const share = sc.cut.share, name = SCHEME_BY_KEY[sc.key]!.name;
    out.push({ id: WANT.wall, title: `Your share of the ${name}`, needs: [{ of: "count", label: "crates placed this week", have: Math.min(given, share), need: share }],
      met: given >= share, go: { place: "town", sub: "scheme" }, posting: given < share ? offerPosting(ctx, who, wallOffer(ctx, who), "a holding of 1 a crate, more for a bond") : undefined });
  } else if (!march(ctx) && !current(s) && footingsRoom(ctx, who) > 0) {
    const key = s.named?.key ?? drawLeft(s)[0];
    const share = footShare(ctx);
    if (key) out.push({ id: WANT.wall, title: `Your share of the footings of the ${SCHEME_BY_KEY[key]!.name}`, needs: [{ of: "count", label: "crates laid", have: 0, need: share }],
      go: { place: "town", sub: "scheme" }, posting: offerPosting(ctx, who, wallOffer(ctx, who)) });
  }
  // The next train: a share, met once loaded or once the order is full.
  const o = nextTrain(ctx);
  if (o && o.share) {
    const mine = s.wk && s.wk.idx === weekIndex(ctx) ? s.wk.train[o.id]?.[who] ?? 0 : 0;
    const met = mine >= o.share || orderFull(o);
    const box = openBox(ctx, who);
    const to = box === null ? null : trainOffer(ctx, who, box);
    out.push({ id: WANT.train, title: `Your share of the ${o.label} train`, needs: [{ of: "count", label: "crates loaded", have: Math.min(mine, o.share), need: o.share }],
      met, go: { place: "town", sub: "train" }, posting: met ? undefined : offerPosting(ctx, who, to, `${trainPays(ctx, to?.good ?? "plate", true) * HOLD} cr when it leaves full`) });
  }
  // The charter on the table: a share of its fee.
  const c = s.charter;
  if (c) {
    const share = c.share ?? c.fee, gave = c.subs[who] ?? 0;
    const left = Math.max(0, share - gave);
    out.push({ id: WANT.charter, title: `A share of the charter for ${CHARTER_BY_KEY[c.what].name}`, needs: [{ of: "cr", have: Math.min(ctx.purse(who), left), need: left }],
      met: left === 0 || subscribed(c) >= c.fee, go: { place: "town", sub: "hall" } });
  }
  // R8: a course of the monument laid in kind, under the resident's name.
  out.push(courseWant(ctx, who));
  return out;
}
/** R8: a course of the monument laid by `who`: COURSE_BILL's crates in store and its credits. */
export function courseWant(ctx: Ctx, who: string): Want {
  const s = town(ctx);
  const total = s.monument?.total ?? 0;
  const needs: WantNeed[] = (Object.entries(COURSE_BILL.goods) as [Good, number][]).map(([g, n]) => ({ of: "crates", good: g, have: Math.min(free(ctx, who, g), n), need: n }));
  needs.push({ of: "cr", have: Math.min(ctx.purse(who), COURSE_BILL.credits), need: COURSE_BILL.credits });
  return { id: WANT.monument, title: `A course of the monument, course ${Math.floor(total / T.course) + 1} or the one after`, needs, go: { place: "town", sub: "scheme" } };
}
/**
 * R8: lay a course of the monument: COURSE_BILL's crates and credits from `who`'s store and purse, a whole course of
 * height under their name, open all era like the list. Returns why not, or null.
 */
export function layCourse(ctx: Ctx, who: string): string | null {
  for (const [g, n] of Object.entries(COURSE_BILL.goods) as [Good, number][]) if (free(ctx, who, g) < n) return `${who === "you" ? "You need" : "It needs"} ${qty(n, g)} in store: ${free(ctx, who, g)} held${townHeld(ctx, who, g) ? `, and ${townHeld(ctx, who, g)} more that are the town's` : ""}.`;
  if (ctx.purse(who) < COURSE_BILL.credits) return `${who === "you" ? "You need" : "It needs"} ${COURSE_BILL.credits} cr.`;
  const s = town(ctx);
  take(ctx, who, COURSE_BILL.credits, "monument");
  const m = monumentOf(ctx);
  bump((m.listed ??= {}), who, COURSE_BILL.credits);
  for (const [g, n] of Object.entries(COURSE_BILL.goods) as [Good, number][]) { takeCrates(ctx, who, g, n); bump(s.ledger.gSink, "monument", n); }
  raiseMonument(ctx, who, T.course);
  ctx.emit(EV.wantMet, { who, id: WANT.monument });
  if (who === "you") ctx.notice(`You laid a course of the monument: ${Object.entries(COURSE_BILL.goods).map(([g, n]) => qty(n ?? 0, g as Good)).join(", ")} and ${COURSE_BILL.credits} cr, a course of height under your name.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
  return null;
}

// ---------------------------------------------------------------- the docket and the badge

export function docket(ctx: Ctx): DocketLine[] {
  const s = town(ctx);
  publishOffer(ctx);
  const out: DocketLine[] = [];
  const now = ctx.state.clock.shift;
  const store = ctx.state.player.store;
  if (clerkMayPick(ctx)) {
    out.push({ span: "yours", text: `As Clerk of Works, pick the next scheme: ${drawLeft(s).map((k) => SCHEME_BY_KEY[k]!.name).join(", ")}.`, pay: "Your choice stands on the wall with your name on its plan", mark: true, go: { place: "town", sub: "scheme" } });
  }
  if (s.chairs.mayor?.holder === "you" && !s.prize && s.prizeDraw.length) {
    out.push({ span: "yours", text: `As Mayor, pick the term's benefit: ${s.prizeDraw.map((k) => PRIZE_BY_KEY[k]!.name).join(", ")}.`, pay: "A benefit for the whole town to the end of your term", mark: true, go: { place: "town", sub: "hall" } });
  }
  if (s.chairs.mayor?.holder === "you" && !(s.mayorOrder && s.mayorOrder.week === ctx.week()) && orderAmount(ctx) >= 50 && orderOptions(ctx).length) {
    out.push({ span: "yours", text: `As Mayor, give this week's order: up to ${orderAmount(ctx)} cr from the chest toward ${orderOptions(ctx).map((o) => o.kind === "wall" ? "the wall" : o.kind === "train" ? "the train" : "a crew with no line").join(", ")}.`, pay: "Paid from the chest in public, with your reason in the Minutes", mark: true, go: { place: "town", sub: "hall" } });
  }
  if (weekOpen(ctx)) {
    out.push({ span: "yours", text: `As Treasurer, open this week's bond issue on the scheme under scaffold and commission up to ${plural(s.commission, "crate")} from the chest.`, pay: "Done in your name when you press it, and not otherwise", mark: true, go: { place: "town", sub: "chest" } });
  }
  if (s.bylawVote && !ctx.newcomer()) {
    const v = s.bylawVote;
    out.push({ span: "week", text: v.votes.you ? `Your vote on the by-law: ${BYLAW_BY_KEY[v.votes.you]!.name}. The vote closes ${whenShort(ctx, v.closes)}.` : `By-law for the era: ${v.drafts.map((k) => BYLAW_BY_KEY[k]!.name).join(", ")}. Your street casts one vote; yours is part of it. Closes ${whenShort(ctx, v.closes)}.`,
      pay: "A rule of the town's own competition until the Audit", mark: !v.votes.you, go: { place: "town", sub: "hall" } });
  }
  const sc = march(ctx) ? undefined : current(s);
  if (sc) {
    const def = SCHEME_BY_KEY[sc.key]!;
    const left = slotCount(sc) - filledCount(sc);
    const fits = GOODS.filter((g) => (store[g] ?? 0) > 0 && openSlots(sc, g).length);
    const n = fits.reduce((a, g) => a + Math.min(store[g] ?? 0, openSlots(sc, g).length), 0);
    const pay = n ? `Your ${n} crate${n > 1 ? "s" : ""} (${fits.map(goodName).join(", ")}): ${n} on your holding and more for bonds${def.takings ? `, in ${def.takings} cr a week of takings` : ""}${n >= left ? ", and the star for the last crate" : ""}`
      : `A holding of 1 a crate, 1 more for each bond with another street${def.takings ? `; ${def.takings} cr a week in dividends` : ""}`;
    const room = wallRoom(ctx, "you");
    const held = sc.cut?.hands.includes("you") && !released(ctx) && !(weekBook(ctx).wall.you ?? 0);
    out.push({ span: "week", text: `${def.name}: ${left} crate${left === 1 ? "" : "s"} to topping out. ${room ? `${held ? "Your share is held for you to Thursday 22.00" : "Your share this week"}: ${plural(room, "crate")}.` : "Your shares this week are given."} Open: ${tally(openSlots(sc).map((o) => sc.rows[o.r]!.slots[o.i]!.g))}.`, pay, mark: room > 0 && left <= 12, go: { place: "town", sub: "scheme" } });
  }
  if (!sc && s.monument && monumentOpen(ctx)) {
    const m = s.monument;
    const spare = GOODS.reduce((a, g) => a + (store[g] ?? 0), 0);
    out.push({ span: march(ctx) ? "tonight" : "week", text: `${march(ctx) ? "Schemes are stopped for the Audit. " : ""}The monument stands at ${plural(monumentCourses(s), "course")}: ${T.course - (m.total % T.course)} crates to the next. ${plural(m.week === ctx.week() ? m.weekCrates : 0, "crate")} placed this week.${march(ctx) && spare ? ` Your store's ${plural(spare, "crate")} go back to the Company at the gates unless they go in.` : ""}`,
      pay: "Any crate of any good. Your name cut on its plaque; no holding", mark: march(ctx) && spare > 0, go: { place: "town", sub: "scheme" } });
  }
  const o = s.orders.filter((x) => x.leaves > now).sort((a, b) => a.leaves - b.leaves)[0];
  if (o) {
    const g0 = o.goods.find((x) => (store[x.g] ?? 0) > 0 && x.loaded < x.need)?.g ?? o.goods[0]!.g;
    out.push({ span: "week", text: `The ${o.label} train leaves ${whenShort(ctx, o.leaves)}: ${o.goods.map((x) => `${goodName(x.g)} ${x.loaded}/${x.need}`).join(", ")}.`,
      pay: `Full: ${trainPays(ctx, g0, true)} cr a crate of ${goodName(g0)}. Short: ${trainPays(ctx, g0, false)} cr.`, mark: o.leaves - now <= 3, go: { place: "town", sub: "train" } });
  }
  const meet = nextMeeting(ctx);
  if (s.charter) {
    const c = s.charter;
    const def = CHARTER_BY_KEY[c.what];
    const got = subscribed(c);
    if (got < c.fee) out.push({ span: "week", text: `Charter for ${def.name}: ${got}/${c.fee} cr subscribed. The meeting is ${whenShort(ctx, meet)}.`, pay: "Your name on the founders' plaque, in order of what you gave", mark: meet - now <= 6, go: { place: "town", sub: "hall" } });
  } else if (available(s).length) {
    out.push({ span: "week", text: `No charter is on the table for the meeting, ${whenShort(ctx, meet)}. Next to found: ${CHARTER_BY_KEY[available(s)[0]!].name}.`, pay: "Raised in your name, and entered in the Register when it passes", go: { place: "town", sub: "hall" } });
  }
  if (s.election) {
    const e = s.election;
    out.push({ span: "week", text: e.votes.you ? `You vote for ${e.votes.you === "you" ? "yourself" : nameOf(ctx, e.votes.you)} for Mayor, ${whenShort(ctx, e.at)}.` : `Vote for Mayor at the meeting, ${whenShort(ctx, e.at)}: ${e.candidates.map((c) => nameOf(ctx, c)).join(", ") || "nobody stands yet"}.`,
      pay: "The Mayor picks a benefit for the town for four weeks", mark: !e.votes.you, go: { place: "town", sub: "hall" } });
  }
  if (s.issue && s.issue.left >= T.bondUnit && out.length < 6) {
    out.push({ span: "week", text: `Bond issue open on the ${SCHEME_BY_KEY[s.issue.scheme ?? ""]?.name ?? "scheme"}: ${s.issue.left} cr left at ${Math.round(s.issue.rate * 100)} in the hundred.`, pay: `${Math.round(T.bondUnit * s.issue.rate)} cr on every ${T.bondUnit}, repaid when the scheme stands`, go: { place: "town", sub: "chest" } });
  }
  return out.slice(0, 6);
}
export function badge(ctx: Ctx): string | undefined {
  const s = town(ctx);
  publishOffer(ctx);
  if (clerkMayPick(ctx) || (s.chairs.mayor?.holder === "you" && !s.prize && s.prizeDraw.length)) return "your pick";
  // The by-law vote is kept from a newcomer's first days (the verdict: "lose the by-law vote from a newcomer's first week").
  if ((s.election && !s.election.votes.you) || (s.bylawVote && !s.bylawVote.votes.you && !ctx.newcomer())) return "vote";
  const sc = march(ctx) ? undefined : current(s);
  if (sc) { const left = slotCount(sc) - filledCount(sc); if (left <= 12) return `${left} to top`; }
  if (march(ctx)) return "monument";
  const o = s.orders.filter((x) => x.leaves > ctx.state.clock.shift).sort((a, b) => a.leaves - b.leaves)[0];
  if (o) return `train ${Math.round((100 * o.goods.reduce((a, x) => a + x.loaded, 0)) / Math.max(1, o.goods.reduce((a, x) => a + x.need, 0)))}%`;
  return undefined;
}

// ---------------------------------------------------------------- the demo state

/** `#town/demo`: mid-era. Some schemes built, one under scaffold, a charter open, a train loading. */
export function demo(ctx: Ctx): boolean {
  const s = town(ctx);
  if (s.demoDone) return false;
  s.demoDone = true;
  setup(ctx);
  const people = sims(ctx);
  const rnd = ctx.rng("town.demo");
  // Found the Clerk and the Treasurer. A charter a resident already raised is handed back first.
  if (s.charter) { handBack(ctx, s.charter); s.charter = null; s.election = null; }
  for (const k of ["clerk", "treasurer"] as const) {
    if (s.founded[k]) continue;
    const subs: [string, number][] = people.slice(k === "clerk" ? 0 : 7, k === "clerk" ? 6 : 14).map((r, i) => [r.id, 800 - i * 100]);
    s.founded[k] = { shift: ctx.state.clock.shift, era: ctx.state.clock.era, raisedBy: people[k === "clerk" ? 2 : 5]!.id, founders: subs };
    ctx.state.flags[`town.founded.${k}`] = true;
    ctx.emit(EV.founded, { what: k, who: s.founded[k]!.raisedBy });
    ctx.enter(`Founded ${CHARTER_BY_KEY[k].name}`, subs.slice(0, 3).map(([w]) => nameOf(ctx, w)).join(", "), { place: "town" });
  }
  // Four schemes go up, by the residents' hands.
  let guard = 0;
  while (s.schemes.filter((x) => x.toppedOut !== undefined).length < 4 && guard++ < 4000) {
    const sc = current(s);
    if (!sc) { drawNext(ctx); if (!current(s) && s.draw[0]) openScheme(ctx, s.draw[0], "lot"); continue; }
    const o = openSlots(sc)[0]!;
    const who = people[Math.floor(rnd() * people.length)]!.id;
    bump(s.ledger.gSrc, "works");
    putCrate(ctx, sc, o.r, o.i, who);
  }
  if (!current(s) && s.draw[0]) openScheme(ctx, s.draw[0], s.chairs.clerk?.holder ?? "lot");
  appoint(ctx, "clerk", nextMeeting(ctx));
  appoint(ctx, "treasurer", nextMeeting(ctx));
  const sc = current(s)!;
  const target = Math.floor(slotCount(sc) * 0.55);
  while (sc && filledCount(sc) < target) {
    const o = openSlots(sc)[Math.floor(rnd() * openSlots(sc).length)]!;
    bump(s.ledger.gSrc, "works");
    putCrate(ctx, sc, o.r, o.i, people[Math.floor(rnd() * people.length)]!.id);
  }
  // A charter for the Marshal, half subscribed.
  if (!s.charter && available(s).length) {
    raiseCharter(ctx, available(s)[0]!, people[3]!.id);
    for (let i = 0; i < 8; i++) subscribe(ctx, people[(i * 3) % people.length]!.id, 200);
  }
  // A train loading.
  if (!s.orders.length) postOrders(ctx, weekStart(ctx));
  for (const o of s.orders) for (const x of o.goods) {
    const n = Math.floor(x.need * 0.45);
    const who = people[Math.floor(rnd() * people.length)]!.id;
    ctx.stock(who, x.g, n); bump(s.ledger.gSrc, "works", n);
    load(ctx, o, who, x.g, n);
  }
  // The Treasurer's bond issue, with two residents already in.
  s.issue = { rate: T.bondRate, due: -1, left: T.bondIssue, by: s.chairs.treasurer?.holder ?? people[0]!.id, scheme: sc.key };
  for (const r of people.slice(0, 2)) { give(ctx, r.id, T.bondUnit, "works"); lend(ctx, r.id, T.bondUnit); }
  // Some crates in your store, so the wall and the train have something to take.
  const need = stillNeeds(sc);
  for (const g of Object.keys(need).slice(0, 3) as Good[]) ctx.addGoods(g, 5);
  ctx.addGoods(s.orders[0]?.goods[0]?.g ?? "plate", 6);
  if (!ctx.state.player.articles.length) {
    ctx.state.player.articles.push(
      { id: "demo-lamp", name: "Desk lamp, green shade", worth: 40, from: "offices", docket: "Accounts, first floor. Brought out on Shift 88 with mara, past the watchman on his second round." },
      { id: "demo-plate", name: "Kill plate, GANGER 7A", worth: 25, from: "lines", docket: "Hearing, Line 7-A. TIN OPENER beat GANGER 7A in 41 seconds." },
      { id: "demo-deep", name: "Overman's tally, brass", worth: 30, from: "the Deep", docket: "Taken from the overman on Level 2, Era 1, Week 1, Tuesday 14.00." },
      { id: "demo-file", name: "A pending file, Wages", worth: 20, from: "The Offices, pending files", docket: "Wages, ground floor. Carried out under the clerk's nose at 22.00." },
      { id: "town-waybill-first", name: "Waybill, your first hold carried", worth: 5, from: "Trade", docket: "2 plate, the gate to the 17-A bin, paid 54 cr, Era 1, Week 1, Monday 14.00. Signed at the bin." },
      { id: "town-slip-best", name: "Betting slip, paid by the Tote, framed", worth: 5, from: "the Tote", docket: "100 cr staked and 260 cr paid, Era 1, Week 1, Monday 22.00. The best bet you have had paid." },
    );
  }
  // A town that has spent its chest on its streets, and a house with a back kitchen, for the house screen.
  s.works ??= { boxes: { shift: 0, by: people[5]!.id }, lamps: { shift: 0, by: people[5]!.id } };
  if (!s.house.rooms.includes("kitchen")) s.house.rooms.push("kitchen");
  return true;
}

/** `#town/demo-monument`: every scheme topped out by the residents' hands, and a first course on the monument. */
export function demoWallDone(ctx: Ctx): void {
  const s = town(ctx);
  setup(ctx);
  const people = sims(ctx);
  const rnd = ctx.rng("town.demo.monument");
  let guard = 0;
  while (!wallDone(s) && guard++ < 20000) {
    const sc = current(s);
    if (!sc) { if (s.draw[0]) openScheme(ctx, s.draw[0], "lot"); else drawNext(ctx); continue; }
    const o = openSlots(sc)[0];
    if (!o) break;
    bump(s.ledger.gSrc, "works");
    putCrate(ctx, sc, o.r, o.i, people[Math.floor(rnd() * people.length)]!.id);
  }
  if (!s.monument) drawNext(ctx);
  for (let i = 0; i < 31; i++) {
    const who = people[Math.floor(rnd() * people.length)]!.id;
    giveCrates(ctx, who, "plate", 1); bump(s.ledger.gSrc, "works");
    placeMonument(ctx, who, "plate", 1);
  }
  ctx.addGoods("plate", 4); ctx.addGoods("grit", 3);
}

// ---------------------------------------------------------------- the town ground

/** A bout on the town ground as its board shows it: the two residents and their machines. Fought and kept by goals. */
export interface GroundBout { era: number; shift: number; a: string; b: string; am: string; bm: string; winner: "a" | "b" | null; seconds: number }
/**
 * The last few bouts on the town ground, newest first, read defensively from goals (`places.goals.nb.bouts`). Nothing
 * rides on a bout and the Tote takes nothing on it; the board names the two residents, and its result is for them.
 */
export function boutsOnGround(ctx: Ctx, n = 6): GroundBout[] {
  const g = ctx.state.places.goals as { nb?: { bouts?: unknown } } | undefined;
  const list = Array.isArray(g?.nb?.bouts) ? (g!.nb!.bouts as unknown[]) : [];
  const out: GroundBout[] = [];
  for (const x of list) {
    const b = x as Partial<GroundBout> | null;
    if (!b || typeof b.a !== "string" || typeof b.b !== "string") continue;
    out.push({ era: Number(b.era) || ctx.state.clock.era, shift: Number(b.shift) || 0, a: b.a, b: b.b, am: String(b.am ?? "their machine"), bm: String(b.bm ?? "their machine"),
      winner: b.winner === "a" || b.winner === "b" ? b.winner : null, seconds: Number(b.seconds) || 0 });
  }
  return out.sort((p, q) => q.era - p.era || q.shift - p.shift).slice(0, n);
}

/** Snapshot of everything the town holds, for the conservation check. */
export function holdings(ctx: Ctx): { credits: number; crates: number } {
  const s = town(ctx);
  const others = sims(ctx);
  const credits = ctx.state.town.chest + others.reduce((a, r) => a + ctx.purse(r.id), 0) + ctx.state.player.credits + (s.charter ? cashOf(s.charter) : 0);
  let crates = 0;
  for (const sc of s.schemes) crates += filledCount(sc);
  for (const o of s.orders) crates += o.goods.reduce((a, x) => a + x.loaded, 0);
  for (const r of others) crates += GOODS.reduce((a, g) => a + ctx.held(r.id, g), 0);
  if (s.charter) crates += s.charter.crateSubs.reduce((a, x) => a + x.n, 0);
  crates += (s.footings?.lays ?? []).reduce((a, l) => a + l.n, 0);
  return { credits, crates };
}
export function weekOf(shift: number): number { return Math.floor(shift / SHIFTS_PER_WEEK) + 1; }
