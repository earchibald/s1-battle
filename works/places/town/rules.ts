/**
 * The town's rules: the wall and its schemes, the goods train, charters and meetings, chairs and the Mayor, the chest
 * and its bonds, and the player's house. DOM-free: runs under Node in scripts/works-town-check.ts.
 */
import { EV, MOD } from "../../core/keys";
import { GOODS, SHIFTS_PER_DAY, SHIFTS_PER_WEEK, WEEKS_PER_ERA, type Ctx, type DocketLine, type Good, type Resident } from "../../core/types";
import {
  BAYS_PER_TERRACE, BYLAWS, BYLAW_BY_KEY, CHAIR_NAME, CHARTERS, CHARTER_BY_KEY, GATE, PRIZES, PRIZE_BY_KEY, ROOMS, SCHEMES, SCHEME_BY_KEY, SLOTS_PER_BAY,
  SCARCE, STREET_GOODS, T, WORKS, WORK_BY_KEY,
  type ChairKey, type Charter, type CharterKey, type Monument, type MayorOrder, type OrderOption, type Row, type Scheme, type TownSlice, type TrainOrder,
} from "./model";

// ---------------------------------------------------------------- the slice

export function freshSlice(): TownSlice {
  return {
    v: 1, schemes: [], draw: [], pickBy: -1, named: null, marchTold: 0, orders: [], trains: [], founded: {}, charter: null, chairs: {}, chairLog: [],
    election: null, prizeDraw: [], prize: null, bonds: [], bondNext: 1, issue: null, commission: 8, stock: {}, purse: {},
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

const bump = (m: Record<string, number>, k: string, n = 1) => { m[k] = (m[k] ?? 0) + n; };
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
  if (who === "you") ctx.addCredits(n, "town");
  else if (who === "chest") ctx.state.town.chest += n;
  else bump(s.purse, who, n);
}
/** Credits out of a holder. A `sink` tag means they leave the town's books. */
function take(ctx: Ctx, who: string, n: number, sink?: string): boolean {
  n = Math.round(n);
  if (n <= 0) return true;
  const s = town(ctx);
  if (who === "you") { if (!ctx.spendCredits(n, "town")) return false; }
  else if (who === "chest") { if (ctx.state.town.chest < n) return false; ctx.state.town.chest -= n; }
  else { if ((s.purse[who] ?? 0) < n) return false; s.purse[who] = (s.purse[who] ?? 0) - n; }
  if (sink) bump(s.ledger.sink, sink, n);
  return true;
}
const have = (ctx: Ctx, who: string, g: Good) => who === "you" ? (ctx.state.player.store[g] ?? 0) : (town(ctx).stock[who]?.[g] ?? 0);
/** Take crates from a holder into the town's works (the wall, the train, a charter). */
function takeCrates(ctx: Ctx, who: string, g: Good, n: number): boolean {
  const s = town(ctx);
  if (who === "you") {
    if (!ctx.takeGoods(g, n)) return false;
    bump(s.ledger.gSrc, "player", n);
    return true;
  }
  const st = (s.stock[who] ??= {});
  if ((st[g] ?? 0) < n) return false;
  st[g] = (st[g] ?? 0) - n;
  return true;
}
function giveCrates(ctx: Ctx, who: string, g: Good, n: number): void {
  const s = town(ctx);
  if (who === "you") { ctx.addGoods(g, n); bump(s.ledger.gSink, "player", n); }
  else { const st = (s.stock[who] ??= {}); st[g] = (st[g] ?? 0) + n; }
}
function minute(ctx: Ctx, text: string): void {
  const s = town(ctx);
  s.minutes.push({ shift: ctx.state.clock.shift, text });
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

/** Put one crate on a slot. Returns the shares it earned the placer. The caller has already taken the crate. */
function putCrate(ctx: Ctx, sc: Scheme, r: number, i: number, who: string): { shares: number; bonds: string[]; last: boolean } {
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
  if (s.prize?.key === "wallMoney" && ctx.state.town.chest >= 20) { take(ctx, "chest", 20); give(ctx, who, 20); }
  if (who === "you") s.placedWeek = ctx.week();
  handOn(ctx, who, 1);
  orderPays(ctx, who, slot.g, 1, "wall", sc.key);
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
  let shares = 0, crates = 0, last = false;
  const bonds: string[] = [];
  for (let k = 0; k < n; k++) {
    if (!sc || sc.toppedOut !== undefined) break;
    const at = k === 0 && slot ? slot : bestSlot(ctx, sc, g, "you");
    if (!at || !isOpen(sc, at.r, at.i) || sc.rows[at.r]!.slots[at.i]!.g !== g) {
      if (crates) break;
      return { ok: false, why: `No open slot takes ${goodName(g)} just now.` };
    }
    if (!takeCrates(ctx, "you", g, 1)) {
      if (crates) break;
      return { ok: false, why: `You have no ${goodName(g)} in your store.` };
    }
    const res = putCrate(ctx, sc, at.r, at.i, "you");
    shares += res.shares; bonds.push(...res.bonds); crates++;
    if (res.last) { last = true; break; }
  }
  if (crates) ctx.emit(EV.placed, { who: "you", crates, schemeId: sc!.key });
  return { ok: true, shares, bonds, last, crates };
}

function rowsFor(ctx: Ctx, key: string, no: number): Row[] {
  const def = SCHEME_BY_KEY[key]!;
  const rnd = ctx.rng(`town.rows.${key}.${no}`);
  const len = def.width * SLOTS_PER_BAY;
  const fit = Math.max(def.width * 2, Math.round(len * ctx.mod(MOD.fitOut, 1)));
  const names = ["Footings", "Frame", "Fit-out"] as const;
  return names.map((name, r) => ({
    name, slots: Array.from({ length: r === 2 ? fit : len }, () => ({ g: def.mix[r]![Math.floor(rnd() * def.mix[r]!.length)]!, by: null })),
  }));
}
/** While the fit-out row is empty its length follows MOD.fitOut (dampers on the town, the Gas Holder). */
function resizeFitOut(ctx: Ctx, sc: Scheme): void {
  const row = sc.rows[2]!;
  if (row.slots.some((x) => x.by)) return;
  const def = SCHEME_BY_KEY[sc.key]!;
  const want = Math.max(def.width * 2, Math.round(def.width * SLOTS_PER_BAY * ctx.mod(MOD.fitOut, 1)));
  if (want === row.slots.length) return;
  const rnd = ctx.rng(`town.fit.${sc.key}`);
  while (row.slots.length > want) row.slots.pop();
  while (row.slots.length < want) row.slots.push({ g: def.mix[2][Math.floor(rnd() * def.mix[2].length)]!, by: null });
}

export function openScheme(ctx: Ctx, key: string, chosenBy: string): Scheme {
  const s = town(ctx);
  const def = SCHEME_BY_KEY[key]!;
  const sc: Scheme = { key, no: s.schemes.length + 1, rows: [], shares: {}, crates: {}, bonds: {}, opened: ctx.state.clock.shift, chosenBy, paid: 0 };
  sc.rows = rowsFor(ctx, key, sc.no);
  s.schemes.push(sc);
  s.draw = []; s.pickBy = -1; s.named = null; delete s.struck;
  const foot = tally(sc.rows[0]!.slots.map((x) => x.g));
  const how = chosenBy === "lot" ? "Drawn by lot" : `Chosen by the Clerk of Works, ${nameOf(ctx, chosenBy)}`;
  ctx.notice(`Scheme ${sc.no}: the ${def.name} goes up on the ${bayLabel(key)}. ${how}. Footings: ${foot}.`, { place: "town", cause: chosenBy === "lot" ? "The lot" : nameOf(ctx, chosenBy), kind: "board" });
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
  // Terrace by turn, a by-law: no scheme on the terrace just built on while the draw holds one on another.
  const prev = lastBuilt(s);
  if (s.bylaw?.key === "terraceTurn" && prev) {
    const t = SCHEME_BY_KEY[prev.key]!.terrace;
    const other = draw.filter((k) => SCHEME_BY_KEY[k]!.terrace !== t);
    if (other.length) draw = other;
  }
  s.draw = draw;
  s.pickBy = opensAt(ctx);
  const clerk = s.founded.clerk ? s.chairs.clerk?.holder : undefined;
  if (!clerk) { nameScheme(ctx, draw[0]!, "lot"); return; }
  if (clerk === "you") {
    ctx.notice(`You hold the Clerk's chair. Name the next scheme: ${draw.map((k) => SCHEME_BY_KEY[k]!.name).join(", ")}. Its scaffold goes up ${whenShort(ctx, s.pickBy)}; the lot draws then if you have named none.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    return;
  }
  nameScheme(ctx, simPick(ctx, clerk, draw), clerk);
}
export function clerkPick(ctx: Ctx, key: string): string | null {
  const s = town(ctx);
  if (s.chairs.clerk?.holder !== "you") return "You do not hold the Clerk's chair.";
  if (current(s) || !drawLeft(s).includes(key)) return "That scheme is not in the draw.";
  if (s.named) return `The ${SCHEME_BY_KEY[s.named.key]!.name} is named already.`;
  nameScheme(ctx, key, "you", (s.struck ?? []).length > 0);
  return null;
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
  if (clerk === "you" && s.chairs.clerk?.holder === "you") return;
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
  if (!n.asked) {
    n.asked = true;
    for (const id of n.eligible) {
      const r = ctx.resident(id);
      if (!r || r.isPlayer || n.refusers.includes(id) || r.crewId === clerkCrew) continue;
      const goods = (STREET_GOODS[Math.max(0, streetIdx(ctx, id))] ?? []).filter((g) => !SCARCE.includes(g));
      const fit = goods.filter((g) => mix.has(g)).length;
      if (rnd() < (fit === 0 ? 0.4 : fit === 1 ? 0.15 : 0.05)) n.refusers.push(id);
    }
  }
  // A resident's own crew mostly follows them out.
  if (n.refusers.includes("you") && !n.followed) {
    n.followed = true;
    for (const id of n.eligible) {
      const r = ctx.resident(id);
      if (r && !r.isPlayer && !n.refusers.includes(id) && r.crewId === ctx.state.player.crewId && rnd() < 0.8) n.refusers.push(id);
    }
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
  ctx.emit(EV.toppedOut, { schemeId: sc.key, name: def.name, lastBy: sc.lastBy, topHolder: sc.topHolder });
  const lastName = nameOf(ctx, sc.lastBy);
  ctx.notice(`TOPPING OUT. The ${def.name} (Scheme ${sc.no}) is topped out. ${byChest ? "Last crate commissioned by the Treasurer from the chest" : `Last crate placed by ${lastName}`}. Most shares: ${nameOf(ctx, sc.topHolder)}, ${holders[0]?.[1] ?? 0}. ${def.effect}`,
    { kind: "hooter", place: "town", cause: byChest ? nameOf(ctx, s.chairs.treasurer?.holder) : lastName });
  if (!byChest) ctx.enter(`Topped out the ${def.name}`, lastName, { place: "town" });
  minute(ctx, `The ${def.name} topped out. Star to ${lastName}; most shares ${nameOf(ctx, sc.topHolder)}.`);
  if (sc.topHolder) ctx.enter(`Most shares in the ${def.name}`, nameOf(ctx, sc.topHolder), { place: "town" });
  // The Clerk's chair goes to the largest shareholder of the scheme just raised: not the sitting Clerk, nor a resident in another chair.
  if (s.founded.clerk) {
    const now = ctx.state.clock.shift;
    const prev = s.chairs.clerk?.holder;
    const busy = new Set(Object.entries(s.chairs).filter(([k, t]) => k !== "clerk" && t && t.until > now).map(([, t]) => t!.holder));
    const who = holders.map(([w]) => w).find((w) => w !== prev && !busy.has(w));
    if (who) {
      s.chairs.clerk = { holder: who, from: now, until: nextMeeting(ctx, now + 1) };
      s.chairLog.push({ chair: "clerk", who, from: now, until: nextMeeting(ctx, now + 1) });
      if (s.chairLog.length > 40) s.chairLog.splice(0, s.chairLog.length - 40);
      ctx.notice(`${nameOf(ctx, who)} takes the Clerk's chair with ${sc.shares[who] ?? 0} shares in the ${def.name}, and picks the next scheme.`, { place: "town", cause: nameOf(ctx, who), kind: "board" });
      minute(ctx, `Clerk of Works: ${nameOf(ctx, who)}, on ${sc.shares[who] ?? 0} shares in the ${def.name}.`);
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
  const m = monumentOf(ctx);
  n = Math.min(n, have(ctx, who, g));
  if (n <= 0 || !takeCrates(ctx, who, g, n)) return `You have no ${goodName(g)} in your store.`;
  bump(s.ledger.gSink, "monument", n);
  const before = monumentCourses(s);
  bump(m.crates, who, n);
  m.total += n;
  if (m.week !== ctx.week()) { m.week = ctx.week(); m.weekCrates = 0; }
  m.weekCrates += n;
  m.eraCrates += n; bump(m.eraHands, who, n);
  bump(s.totals.placed, who, n);
  if (who === "you") s.placedWeek = ctx.week();
  handOn(ctx, who, n);
  const after = monumentCourses(s);
  if (after > before) {
    ctx.notice(`The monument rises to course ${after}. The crate that closed it was placed by ${nameOf(ctx, who)}.`, { kind: "board", place: "town", cause: nameOf(ctx, who) });
    ctx.enter(`Closed course ${after} of the monument`, nameOf(ctx, who), { place: "town" });
    // The Minutes keep every fifth course: in the Audit's fortnight a course can close at every whistle.
    if (after % 5 === 0) minute(ctx, `Monument, course ${after}, closed by ${nameOf(ctx, who)}.`);
  }
  ctx.emit(EV.placed, { who, crates: n, schemeId: "monument" });
  return null;
}

// ---------------------------------------------------------------- the goods train

const COMMON: Good[] = ["grit", "plate", "windings", "cells", "coolant"];
export function postOrders(ctx: Ctx, start: number): void {
  const s = town(ctx);
  const fri = start + 4 * SHIFTS_PER_DAY + 2;
  if (s.orders.some((o) => o.leaves === fri)) return;
  const rnd = ctx.rng("town.order");
  const pool = [...COMMON];
  const goods: Good[] = [pool.splice(Math.floor(rnd() * pool.length), 1)[0]!, pool.splice(Math.floor(rnd() * pool.length), 1)[0]!, SCARCE[Math.floor(rnd() * SCARCE.length)]!];
  const need = (g: Good) => {
    const n = T.orderBase + Math.floor(rnd() * T.orderSpread);
    return 2 * Math.round((SCARCE.includes(g) ? n * 0.5 : n) / 2);
  };
  const order: TrainOrder = { id: `T${ctx.state.clock.era}-${fri}`, label: "Friday", leaves: fri, posted: ctx.state.clock.shift, goods: goods.map((g) => ({ g, need: need(g), loaded: 0 })), loaders: {} };
  s.orders.push(order);
  const lines = [`The Despatch Office posts the export order: ${order.goods.map((x) => `${x.need} ${goodName(x.g)}`).join(", ")}. Leaves ${whenShort(ctx, fri)}.`];
  if (ctx.mod(MOD.secondExport, 0) >= 1) {
    const tue = start + 1 * SHIFTS_PER_DAY + 2;
    const g = COMMON[Math.floor(rnd() * COMMON.length)]!;
    if (tue > ctx.state.clock.shift) {
      s.orders.push({ id: `T${ctx.state.clock.era}-${tue}`, label: "Tuesday", leaves: tue, posted: ctx.state.clock.shift, goods: [{ g, need: T.tuesdayNeed, loaded: 0 }], loaders: {} });
      lines.push(`A second order, ${T.tuesdayNeed} ${goodName(g)}, leaves ${whenShort(ctx, tue)}.`);
    }
  }
  ctx.notice(lines.join(" "), { place: "town", cause: "The Despatch Office", kind: "board" });
}
export function orderRoom(o: TrainOrder, g: Good): number {
  const x = o.goods.find((y) => y.g === g);
  return x ? Math.max(0, x.need - x.loaded) : 0;
}
function load(ctx: Ctx, o: TrainOrder, who: string, g: Good, n: number): number {
  n = Math.min(n, orderRoom(o, g), have(ctx, who, g));
  if (n <= 0 || !takeCrates(ctx, who, g, n)) return 0;
  o.goods.find((y) => y.g === g)!.loaded += n;
  const l = (o.loaders[who] ??= {});
  l[g] = (l[g] ?? 0) + n;
  bump(town(ctx).totals.loaded, who, n);
  if (o.label === "Friday") orderPays(ctx, who, g, n, "train", o.id);
  return n;
}
export function playerLoad(ctx: Ctx, orderId: string, g: Good, n: number): string | null {
  const o = town(ctx).orders.find((x) => x.id === orderId);
  if (!o) return "That train has left.";
  if (!orderRoom(o, g)) return `The order for ${goodName(g)} is full.`;
  if (!have(ctx, "you", g)) return `You have no ${goodName(g)} in your store.`;
  return load(ctx, o, "you", g, n) ? null : "Nothing loaded.";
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
      for (const [who, n] of tops) { if (!take(ctx, "chest", 30 * n)) break; give(ctx, who, 30 * n); }
    }
    ctx.enter("Filled the goods train", nameOf(ctx, tops[0]?.[0]), { place: "town" });
  }
  bump(s.ledger.gSink, "train", loaded);
  const top = tops[0]?.[0];
  s.trains.push({ shift: ctx.state.clock.shift, label: o.label, full, loaded, need, paid: total, top });
  if (s.trains.length > 30) s.trains.splice(0, s.trains.length - 30);
  s.orders = s.orders.filter((x) => x !== o);
  ctx.emit(EV.train, { full, label: o.label, loaded, need, top });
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

export function available(s: TownSlice): CharterKey[] {
  const chairs: CharterKey[] = ["clerk", "treasurer", "marshal"];
  const next = chairs.find((k) => !s.founded[k]);
  if (next) return [next];
  return CHARTERS.map((c) => c.key).filter((k) => !s.founded[k]);
}
export const subscribed = (c: Charter) => sum(c.subs);
export function raiseCharter(ctx: Ctx, what: CharterKey, who: string): string | null {
  const s = town(ctx);
  if (s.charter) return "A charter is already on the table.";
  if (!available(s).includes(what)) return "That charter cannot be raised yet.";
  const def = CHARTER_BY_KEY[what];
  const fee = 10 * Math.round((def.fee * (built(s, "clockTower") ? 0.9 : 1)) / 10);
  s.charter = { what, raisedBy: who, raised: ctx.state.clock.shift, fee, subs: {}, cash: {}, crateSubs: [] };
  if (what === "mayoralty" && !s.election) s.election = { candidates: [], votes: {}, at: nextMeeting(ctx) };
  ctx.notice(`${nameOf(ctx, who)} raises a charter for ${def.name}: ${fee} cr by subscription. The list closes at the town meeting, ${whenShort(ctx, nextMeeting(ctx))}.`,
    { place: "town", cause: nameOf(ctx, who), kind: "board" });
  present(ctx, who, "charter");
  return null;
}
/**
 * Put credits on the charter's list. The list stays open until the meeting and you may put in what you choose: the fee
 * goes to the Company for good, and anything over it goes to the town's chest. Simulated residents stop at the fee.
 */
export function subscribe(ctx: Ctx, who: string, credits: number): string | null {
  const c = town(ctx).charter;
  if (!c) return "No charter is on the table.";
  const room = c.fee - subscribed(c);
  const n = who === "you" ? Math.round(credits) : Math.min(Math.round(credits), room);
  if (n <= 0) return who === "you" ? "Nothing subscribed." : "The charter is fully subscribed.";
  if (!take(ctx, who, n)) return "Not enough credits.";
  bump(c.subs, who, n);
  bump(c.cash, who, n);
  present(ctx, who, "subscription");
  return null;
}
export function subscribeCrates(ctx: Ctx, who: string, g: Good, n: number): string | null {
  const c = town(ctx).charter;
  if (!c) return "No charter is on the table.";
  const room = c.fee - subscribed(c);
  const price = gate(ctx, g);
  n = Math.min(n, Math.ceil(room / price), have(ctx, who, g));
  if (room <= 0) return "The charter is fully subscribed.";
  if (n <= 0 || !takeCrates(ctx, who, g, n)) return `You have no ${goodName(g)} in your store.`;
  bump(c.subs, who, n * price);
  c.crateSubs.push({ who, g, n });
  present(ctx, who, "subscription");
  return null;
}
const cashOf = (c: Charter) => sum(c.cash);
/** Hand a lapsed charter's cash and crates back to its subscribers. */
function handBack(ctx: Ctx, c: Charter): void {
  for (const x of c.crateSubs) giveCrates(ctx, x.who, x.g, x.n);
  for (const [w, n] of Object.entries(c.cash)) give(ctx, w, n);
}

/** Who holds a chair for the coming fortnight: the best of the fortnight's count, not the last holder, not holding another. */
function appoint(ctx: Ctx, chair: ChairKey, until: number): void {
  const s = town(ctx);
  const prev = s.chairs[chair]?.holder;
  const busy = new Set(Object.entries(s.chairs).filter(([k, t]) => k !== chair && t && t.until > ctx.state.clock.shift).map(([, t]) => t!.holder));
  const metric = chair === "clerk" ? s.fort.shares : chair === "treasurer" ? s.fort.fullLoad : s.fort.wins;
  const rnd = ctx.rng(`town.appoint.${chair}`);
  const ranked = ctx.state.residents.map((r) => r.id).filter((id) => id !== prev && !busy.has(id))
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
  // The Mayor: elected at the founding meeting, then whenever a term ends.
  if (s.founded.mayoralty && s.election && (foundedNow === "mayoralty" || !s.chairs.mayor || s.chairs.mayor.until <= now)) {
    elect(ctx, nextMeeting(ctx, next + 1));
    if (s.chairs.mayor && s.chairs.mayor.from === now) said.push(`${nameOf(ctx, s.chairs.mayor.holder)} elected Mayor.`);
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
  s.lastMeeting = { shift: now, lines: said.length ? [...said] : ["No business."] };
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
  if (e.candidates.length === 0) {
    const pool = sims(ctx).filter((r) => r.id !== s.chairs.mayor?.holder);
    e.candidates.push(pool[Math.floor(rnd() * pool.length)]!.id);
  }
  const fame = (id: string) => s.totals.placed[id] ?? 0;
  for (const r of sims(ctx)) {
    if (e.votes[r.id]) continue;
    const own = e.candidates.find((c) => ctx.resident(c)?.crewId === r.crewId);
    e.votes[r.id] = own ?? (rnd() < 0.6 ? [...e.candidates].sort((a, b) => fame(b) - fame(a))[0]! : e.candidates[Math.floor(rnd() * e.candidates.length)]!);
  }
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
  if (winner !== "you") {
    const r = ctx.resident(winner);
    const pref = r?.habit === "builder" ? "wallMoney" : r?.habit === "hauler" ? "trainBonus" : r?.habit === "delver" ? "lampsLit" : r?.habit === "clerk" ? "bondsHigh" : "";
    pickPrize(ctx, s.prizeDraw.includes(pref) ? pref : s.prizeDraw[0]!, winner);
  } else {
    ctx.notice("You are Mayor. Pick the term's benefit from the prize list in the meeting hall.", { place: "town", kind: "report", cause: nameOf(ctx, "you") });
  }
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

// ---------------------------------------------------------------- the chest and bonds

export function lend(ctx: Ctx, who: string, amount: number): string | null {
  const s = town(ctx);
  const iss = s.issue;
  if (!iss || iss.left <= 0) return "No bond issue is open.";
  amount = Math.min(amount, iss.left);
  if (amount < T.bondUnit) return "Bonds are sold in five hundreds.";
  amount -= amount % T.bondUnit;
  if (!take(ctx, who, amount)) return "Not enough credits.";
  give(ctx, "chest", amount);
  iss.left -= amount;
  s.bonds.push({ id: s.bondNext++, who, amount, repay: Math.round(amount * (1 + iss.rate)), due: iss.due });
  return null;
}
export const owed = (s: TownSlice) => s.bonds.reduce((a, b) => a + b.repay, 0);

/** Treasurer's commission: crates bought from the Company at the gate price and put on the scheme in the town's name. */
export function commission(ctx: Ctx, crates: number): number {
  const s = town(ctx);
  const sc = current(s);
  if (!sc) return 0;
  let n = 0;
  // The goods the residents hold least of go first: that is what holds a scheme up.
  const held = (g: Good) => Object.values(s.stock).reduce((a, st) => a + (st[g] ?? 0), 0);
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

export function fitRoom(ctx: Ctx, key: string): string | null {
  const s = town(ctx);
  const room = ROOMS.find((r) => r.key === key);
  if (!room) return "No such room.";
  if (s.house.rooms.includes(key)) return "Already fitted out.";
  for (const [g, n] of Object.entries(room.goods)) if (have(ctx, "you", g as Good) < (n ?? 0)) return `You need ${qty(n ?? 0, g as Good)}.`;
  if (ctx.state.player.credits < room.credits) return `You need ${room.credits} cr.`;
  take(ctx, "you", room.credits, "house");
  for (const [g, n] of Object.entries(room.goods)) { takeCrates(ctx, "you", g as Good, n ?? 0); bump(s.ledger.gSink, "house", n ?? 0); }
  s.house.rooms.push(key);
  // Charge is the one thing every resident has the same of: no room adds to it. The kitchen is a second room for what
  // you bring home. The attic's twenty crates of room still stand, a rule the book leaves open.
  if (key === "attic") ctx.state.flags["town.storeBonus"] = 20;
  ctx.notice(`Your ${room.name.toLowerCase()} is fitted out. ${room.gives}`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
  return null;
}
export const HATCH = [
  { key: "check", name: "Winder's check", price: 300, piece: { name: "Winder's check", place: "pocket" as const, rule: "One ride of the cage to any level you have reached, free of charge.", uses: 1 } },
  { key: "lamp", name: "Stores issue lamp", price: 1100, piece: { name: "Stores lamp", place: "lamp" as const, rule: "Lights the spot in front of you.", uses: undefined } },
  { key: "fusee", name: "Stores issue fusees, box of three", price: 450, piece: { name: "Fusees", place: "tool" as const, rule: "Lights a face for one beat.", uses: 3 } },
];
export const hatchOpen = (ctx: Ctx) => ctx.mod(MOD.storesHatch, 0) >= 1;
export function buyHatch(ctx: Ctx, key: string): string | null {
  if (!hatchOpen(ctx)) return "The Stores hatch is shut.";
  const item = HATCH.find((x) => x.key === key);
  if (!item) return "Not stocked.";
  if (!take(ctx, "you", item.price, "hatch")) return "Not enough credits.";
  const p = ctx.state.player;
  p.kit.push({ id: `stores-${ctx.state.clock.shift}-${p.kit.length}`, name: item.piece.name, place: item.piece.place, grade: "Stores issue", rule: item.piece.rule, ...(item.piece.uses ? { uses: item.piece.uses } : {}) });
  return null;
}

// ---------------------------------------------------------------- the by-law

/** Sunday 22.00 of the era's first week: the by-law vote closes then. */
const bylawCloses = () => 6 * SHIFTS_PER_DAY + 2;
/** Open the era's by-law vote: three drafts from the seed, and every simulated resident's vote, cast at once. */
export function openBylaw(ctx: Ctx): void {
  const s = town(ctx);
  const era = ctx.state.clock.era;
  if (ctx.week() !== 1 || s.bylawVote?.era === era || s.bylaw?.era === era || ctx.state.clock.shift > bylawCloses()) return;
  const rnd = ctx.rng("town.bylaw");
  const pool = [...BYLAWS];
  const drafts: string[] = [];
  while (drafts.length < 3) drafts.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!.key);
  const votes: Record<string, string> = {};
  for (const r of sims(ctx)) {
    const score = (k: string) => (BYLAW_BY_KEY[k]!.likes[r.habit] ?? 0) + rnd() * 2.5;
    votes[r.id] = [...drafts].sort((a, b) => score(b) - score(a))[0]!;
  }
  s.bylawVote = { era, drafts, votes, closes: bylawCloses() };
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
  return ctx.state.town.streets.map((street) => {
    const votes: Record<string, number> = {};
    for (const r of ctx.state.residents.filter((x) => x.street === street)) { const k = v.votes[r.id]; if (k) bump(votes, k); }
    const best = [...v.drafts].sort((a, b) => (votes[b] ?? 0) - (votes[a] ?? 0) || v.drafts.indexOf(a) - v.drafts.indexOf(b))[0]!;
    return { street, votes, casts: votes[best] ? best : null };
  });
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
  // The Mayor has the casting vote when the streets tie; without a Mayor the first draft drawn stands.
  const mayor = s.chairs.mayor?.holder;
  const cast = mayor && tied.length > 1 && tied.includes(v.votes[mayor] ?? "") ? v.votes[mayor]! : null;
  const key = cast ?? tied[0]!;
  const def = BYLAW_BY_KEY[key]!;
  const said = `${carried[key] ?? 0} of ${streets.length} streets${cast ? `, on the Mayor's casting vote, ${nameOf(ctx, mayor)}` : ""}`;
  s.bylaw = { key, era: v.era, adopted: ctx.state.clock.shift, carried: said };
  s.bylawVote = null;
  const yours = v.votes.you ? ` You voted for ${BYLAW_BY_KEY[v.votes.you]!.name}.` : "";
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
      out.push({ kind: "wall", good: g, rate, target: sc.key, reason: `The ${name} waits on ${goodName(g)}: ${plural(need[g] ?? 0, "slot")} take it.`,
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
 * crates of a chosen good on the wall at each whistle (on the monument while schemes are stopped). The train order loads
 * the player's crates of a good above a number kept back.
 */
function standingOrders(ctx: Ctx): void {
  const f = ctx.state.flags;
  const s = town(ctx);
  const said = (order: string, text: string) => {
    ctx.notice(`Standing order, ${text}`, { place: "town", cause: nameOf(ctx, "you"), kind: "report" });
    ctx.emit(EV.orderRan, { order, text, charge: 0 });
  };
  const asGood = (v: unknown): Good | null => (typeof v === "string" && (GOODS as string[]).includes(v) ? (v as Good) : null);
  const wg = f["order.foreman.town.2"] ? asGood(f["order.foreman.town.2.good"]) : null;
  if (wg && have(ctx, "you", wg) > 0) {
    const sc = current(s);
    if (sc && !march(ctx)) {
      const r = playerPlace(ctx, wg, T.wallOrder);
      if (r.ok) {
        const bonds = [...new Set(r.bonds.map((x) => nameOf(ctx, x)))];
        said("foreman.town.2", `wall: ${qty(r.crates, wg)} on the ${SCHEME_BY_KEY[sc.key]!.name}, ${plural(r.shares, "share")}${bonds.length ? `, bonds with ${bonds.join(", ")}` : ""}${r.last ? ". The last crate was yours: the star" : ""}.`);
      }
    } else if (monumentOpen(ctx)) {
      const n = Math.min(T.wallOrder, have(ctx, "you", wg));
      if (placeMonument(ctx, "you", wg, n) === null) said("foreman.town.2", `wall: schemes are stopped, so ${qty(n, wg)} went on the monument.`);
    }
  }
  const tg = f["order.foreman.town.3"] ? asGood(f["order.foreman.town.3.good"]) : null;
  if (tg) {
    const keep = Math.max(0, Number(f["order.foreman.town.3.keep"]) || 0);
    for (const o of s.orders.filter((x) => x.leaves > ctx.state.clock.shift).sort((a, b) => a.leaves - b.leaves)) {
      const spare = have(ctx, "you", tg) - keep;
      if (spare <= 0 || !orderRoom(o, tg)) continue;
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
/** A run sold: the first is kept as its way bill, and so is the best, rewritten each time it is beaten. */
export function onRunSold(ctx: Ctx, p: { who?: string; good?: Good; crates?: number; credits?: number; road?: string }): void {
  if (p?.who !== "you" || !p.good || !p.crates) return;
  const s = town(ctx);
  const rec = (s.records ??= {});
  const line = `${qty(p.crates, p.good)}, ${p.road ?? "from the gate"}, sold for ${p.credits ?? 0} cr, ${ctx.when()}.`;
  if (!ctx.state.player.articles.some((a) => a.id === "town-waybill-first")) keepArticle(ctx, { id: "town-waybill-first", name: "Way bill, your first run sold", worth: 5, from: "Trade", docket: `${line} Signed at the bin.` });
  if ((p.credits ?? 0) > (rec.sale ?? 0) && (p.credits ?? 0) >= 200) {
    rec.sale = p.credits ?? 0;
    keepArticle(ctx, { id: "town-waybill-best", name: "Way bill, the best run you have sold", worth: 10, from: "Trade", docket: `${line} Framed while it stands.` });
  }
}
/** A slip settled at the Tote: the best paid slip is kept, framed, and replaced when a better one is paid. */
export function onBet(ctx: Ctx, p: { who?: string; stake?: number; returned?: number }): void {
  if (p?.who !== "you" || !p.stake || (p.returned ?? 0) <= p.stake) return;
  const rec = (town(ctx).records ??= {});
  if ((p.returned ?? 0) <= (rec.slip ?? 0)) return;
  rec.slip = p.returned ?? 0;
  keepArticle(ctx, { id: "town-slip-best", name: "A paid slip from the Tote, framed", worth: 5, from: "the Tote", docket: `${p.stake} cr staked and ${p.returned} cr paid, ${ctx.when()}. The best slip you have had paid.` });
}

// ---------------------------------------------------------------- the whistle

/** Everything the town does in a shift. Called from the system's onWhistle. */
export function whistle(ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  const day = ctx.day(), wh = ctx.whistle();
  const marching = march(ctx);
  // The Company is up from the gate: schemes stop where they stand and the monument course opens for the fortnight.
  if (marching && s.marchTold !== ctx.state.clock.era) {
    s.marchTold = ctx.state.clock.era;
    monumentOf(ctx);
    const cur = current(s);
    ctx.notice(`The Company is up from the gate. Schemes stop${cur ? `: the ${SCHEME_BY_KEY[cur.key]!.name} stands at ${filledCount(cur)} of ${slotCount(cur)} crates until the new era` : ""}. The monument course is open to the last whistle. Any crate adds to its height, ${T.course} to a course, and every hand goes on its plaque. What is left in a store at the gates goes back to the Company; what is in the monument stays.`,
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
  if (sc) resizeFitOut(ctx, sc);
  if (day === 0 && wh === 0) monday(ctx);
  if (day === 6 && wh === 2 && built(s, "signalBox")) postOrders(ctx, now + 1);
  if (!s.orders.some((o) => o.leaves > now && o.label === "Friday") && ctx.week() <= WEEKS_PER_ERA && day <= 4) postOrders(ctx, weekStart(ctx));
  openBylaw(ctx);
  if (day === 0) simOrder(ctx);
  // The player's standing orders run before the other residents', at the whistle, as a machine would.
  standingOrders(ctx);
  simulate(ctx);
  // A fourth whistle on Saturdays, by the town's resolution: the residents work the wall and the sidings a second time.
  if (ctx.mod(MOD.fourthWhistle, 0) >= 1 && day === 5 && wh === 2) {
    simulate(ctx);
    ctx.notice("The fourth whistle, Saturday. The town's residents work a second turn at the wall and the sidings.", { place: "town", kind: "board", cause: "The town's resolution" });
  }
  simDownTools(ctx);
  for (const o of [...s.orders]) if (o.leaves <= now) depart(ctx, o);
  if (s.bylawVote && now >= s.bylawVote.closes) closeBylaw(ctx);
  if (isMeeting(ctx)) meeting(ctx);
  if (s.prize && s.prize.until <= now) s.prize = null;
  if (s.chairs.mayor && s.chairs.mayor.until <= now && !s.election) delete s.chairs.mayor;
  if (s.prizeDraw.length && !s.prize && s.chairs.mayor?.holder === "you" && now - s.chairs.mayor.from >= 6) pickPrize(ctx, s.prizeDraw[0]!, "you");
  if (s.dividends.length > 40) s.dividends.splice(0, s.dividends.length - 40);
  stampArticles(ctx);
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
    out.push(`${CHAIR_NAME[k]}: ${l ? `passes to ${whoOf(ctx, l.who)} on ${k === "treasurer" ? plural(l.n, "crate") + " loaded on full trains" : plural(l.n, "hearing") + " won"}` : "nobody has a count yet; it goes by crates on the wall"}. Your count: ${mine}.`);
  }
  if (s.founded.clerk) out.push(`Clerk of Works: not decided here. ${s.chairs.clerk ? `${whoOf(ctx, s.chairs.clerk.holder)} sits` : "Vacant"} until the scheme under scaffold tops out, when the chair goes to its largest shareholder.`);
  if (s.election) out.push(`Election of the Mayor: ${s.election.candidates.length ? s.election.candidates.map((x) => whoOf(ctx, x)).join(", ") : "nobody stands yet"}. Each street has one vote.`);
  return out;
}

function monday(ctx: Ctx): void {
  const s = town(ctx);
  const now = ctx.state.clock.shift;
  const wk = ctx.week();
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
    s.dividends.push({ shift: now, scheme: sc.key, total: paid, yours: mine });
    if (mine) { yours += mine; from.push(def.name); }
  }
  if (yours) ctx.notice(`Dividends: ${yours} cr from the ${from.join(", the ")}.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
  // Bonds fall due.
  for (const b of [...s.bonds]) {
    if (b.due > now) continue;
    if (take(ctx, "chest", b.repay)) {
      give(ctx, b.who, b.repay);
      s.bonds = s.bonds.filter((x) => x !== b);
      if (b.who === "you") ctx.notice(`Bond ${b.id} repaid: ${b.repay} cr from the chest.`, { place: "town", kind: "report", cause: nameOf(ctx, "you") });
    } else {
      b.due += SHIFTS_PER_WEEK;
      ctx.notice(`The chest is short. Bond ${b.id} (${nameOf(ctx, b.who)}) is put back a week.`, { place: "town", kind: "board" });
    }
  }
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
  // The Treasurer: a bond issue and a commission.
  s.issue = null;
  const tre = s.founded.treasurer ? s.chairs.treasurer?.holder : undefined;
  if (tre) {
    const due = now + T.bondWeeks * SHIFTS_PER_WEEK;
    if (wk + T.bondWeeks <= WEEKS_PER_ERA) s.issue = { rate: s.prize?.key === "bondsHigh" ? 0.12 : T.bondRate, due, left: T.bondIssue, by: tre };
    const cap = s.bylaw?.key === "carefulChest" ? T.carefulCap : T.commissionMax;
    const n = commission(ctx, Math.min(cap, tre === "you" ? s.commission : ctx.state.town.chest >= 3000 ? 8 : 0));
    ctx.notice(`The Treasurer, ${nameOf(ctx, tre)}, ${s.issue ? `opens a bond issue of ${T.bondIssue} cr at ${Math.round(s.issue.rate * 100)} in the hundred, repaid ${whenShort(ctx, due)}` : "opens no bonds this late in the era"}${n ? `, and commissions ${plural(n, "crate")} for the wall from the chest` : ""}.`,
      { place: "town", cause: nameOf(ctx, tre), kind: "board" });
    // A simulated Treasurer buys the cheapest town work the chest can carry twice over.
    if (tre !== "you") {
      const next = WORKS.filter((w) => !s.works?.[w.key]).sort((a, b) => a.price - b.price)[0];
      if (next && ctx.state.town.chest >= 2 * next.price + owed(s) && ctx.rng("town.works")() < 0.5) buyWork(ctx, tre, next.key);
    }
  }
  // The Marshal posts a bounty.
  const mar = s.founded.marshal ? s.chairs.marshal?.holder : undefined;
  if (mar && mar !== "you") postBounty(ctx, mar);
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

/** The other residents: crates come in, builders place, haulers load, subscribers subscribe, candidates stand. */
function simulate(ctx: Ctx): void {
  const s = town(ctx);
  const rnd = ctx.rng("town.sim");
  const people = sims(ctx);
  const order = people.map((r) => ({ r, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.r);
  const sc = current(s);
  const marching = march(ctx), monOpen = monumentOpen(ctx);
  // Lenses and tool steel come off four lines in the works. A crew that holds one has them to give; the rest are short.
  const scarceOf = (crewId: string): Good[] => (ctx.state.lines ?? []).filter((l) => l.holder === crewId && SCARCE.includes(l.good)).map((l) => l.good);
  for (const r of order) {
    const st = (s.stock[r.id] ??= {});
    const si = Math.max(0, streetIdx(ctx, r.id));
    const goods = (STREET_GOODS[si] ?? STREET_GOODS[0]!).filter((g) => !SCARCE.includes(g));
    const held = scarceOf(r.crewId);
    const roll = rnd();
    if (held.length && roll < 1 / T.scarceHeldEvery) { const g = held[Math.floor(rnd() * held.length)]!; st[g] = (st[g] ?? 0) + 1; bump(s.ledger.gSrc, "works"); }
    else if (roll < 1 / T.scarceEvery) { const g = SCARCE[(si + (r.habit === "delver" ? 1 : 0)) % SCARCE.length]!; st[g] = (st[g] ?? 0) + 1; bump(s.ledger.gSrc, "works"); }
    const rolls = r.habit === "builder" || r.habit === "hauler" ? 2 : 1;
    const p = r.habit === "builder" ? 0.5 : r.habit === "hauler" ? 0.55 : 0.35;
    for (let k = 0; k < rolls; k++) if (rnd() < p) { const g = goods[Math.floor(rnd() * goods.length)]!; st[g] = (st[g] ?? 0) + 1; bump(s.ledger.gSrc, "works"); }
    give(ctx, r.id, r.habit === "hauler" ? 50 : r.habit === "clerk" ? 40 : 30, "works");
    // The train.
    const loadP = r.habit === "hauler" ? 1 : r.habit === "builder" ? 0.1 : 0.3;
    for (const o of s.orders) if (rnd() < loadP) for (const x of o.goods) load(ctx, o, r.id, x.g, r.habit === "hauler" ? 3 : 1);
    // The wall.
    // The Clerk who named the scheme builds on it as a builder does, and that Clerk's street turns out for it.
    const own = !!sc && (sc.chosenBy === r.id || (r.habit === "builder" && ctx.resident(sc.chosenBy)?.crewId === r.crewId));
    const asBuilder = r.habit === "builder" || sc?.chosenBy === r.id;
    // Anyone holding a crate of lenses or tool steel that the scheme has an open slot for takes it to the wall.
    const scarceWanted = !!sc && !marching && SCARCE.some((g) => (st[g] ?? 0) > 0 && openSlots(sc, g).length > 0);
    const placeP = Math.max(scarceWanted ? T.placeP.scarce : 0, asBuilder ? T.placeP.builder : r.habit === "hauler" ? T.placeP.hauler : T.placeP.other);
    if (sc && !marching && sc.toppedOut === undefined && rnd() < placeP) {
      let n = 0;
      const max = (asBuilder ? T.builderHands : T.otherHands) + (own ? T.turnout : 0);
      for (const g of [...SCARCE, ...GOODS.filter((x) => !SCARCE.includes(x))]) {
        while (n < max && (st[g] ?? 0) > 0 && sc.toppedOut === undefined) {
          const at = bestSlot(ctx, sc, g, r.id);
          if (!at) break;
          st[g] = (st[g] ?? 0) - 1;
          putCrate(ctx, sc, at.r, at.i, r.id);
          n++;
        }
      }
      if (n) ctx.emit(EV.placed, { who: r.id, crates: n, schemeId: sc.key });
    }
    // The monument: with the Audit a fortnight off every resident puts spare crates in, since the Company takes what is
    // left at the gates; in a finished town it is the builders' weekly work.
    if (monOpen && (marching || !sc) && rnd() < (marching ? (r.habit === "builder" ? 0.8 : 0.4) : r.habit === "builder" ? 0.5 : 0.05)) {
      for (let k = 0; k < (marching ? 2 : 1); k++) {
        const g = [...GOODS].sort((a, b) => (st[b] ?? 0) - (st[a] ?? 0))[0]!;
        if ((st[g] ?? 0) > 0) placeMonument(ctx, r.id, g, 1);
      }
    }
    // Surplus goes to the gate. Lenses and tool steel are too dear to keep for a scheme not yet drawn: one the wall has
    // no slot for is sold within a day or two, so the town never has a pile of them waiting on a Monday.
    for (const g of GOODS) {
      const rare = SCARCE.includes(g);
      let over = (st[g] ?? 0) - (rare ? T.scarceCap : T.stockCap);
      if (rare && over <= 0 && (st[g] ?? 0) > 0 && !(sc && !marching && sc.rows.some((row) => row.slots.some((x) => !x.by && x.g === g))) && rnd() < T.scarceSell) over = 1;
      if (over > 0) { st[g] = (st[g] ?? 0) - over; bump(s.ledger.gSink, "gate", over); give(ctx, r.id, over * gate(ctx, g) * 0.5, "gate"); }
    }
  }
  // Charters: raise the next one, subscribe.
  if (!s.charter && !isMeeting(ctx)) {
    const avail = available(s);
    const raiser = order.find((r) => r.habit === "builder" || r.habit === "clerk");
    if (avail.length && raiser && rnd() < 0.3) raiseCharter(ctx, avail[0]!, raiser.id);
  }
  if (s.charter) {
    for (const r of order) {
      const p = r.habit === "clerk" ? 0.1 : r.habit === "builder" ? 0.06 : 0.025;
      if (rnd() < p && (s.purse[r.id] ?? 0) >= 300) subscribe(ctx, r.id, 50 * (2 + Math.floor(rnd() * 4)));
    }
  }
  // Bonds.
  if (s.issue && s.issue.left > 0) {
    for (const r of order) if (r.habit === "clerk" && (s.purse[r.id] ?? 0) >= 1500 && rnd() < 0.15) lend(ctx, r.id, T.bondUnit);
  }
  // An election: residents stand.
  const e = s.election;
  if (e && e.candidates.filter((c) => c !== "you").length < 3 && rnd() < 0.2) {
    const pool = order.filter((r) => (r.habit === "punter" || r.habit === "keeper" || r.habit === "builder") && !e.candidates.includes(r.id) && r.id !== s.chairs.mayor?.holder);
    if (pool[0]) stand(ctx, pool[0].id);
  }
  // An election opens two weeks before a term ends.
  if (!e && s.founded.mayoralty && s.chairs.mayor && s.chairs.mayor.until === nextMeeting(ctx, ctx.state.clock.shift + 1)) {
    s.election = { candidates: [], votes: {}, at: s.chairs.mayor.until };
  }
}

/** The Audit: goods inside the gates go back to the Company, balances clear, live orders and charters lapse. */
export function audit(ctx: Ctx): void {
  const s = town(ctx);
  for (const o of s.orders) bump(s.ledger.gSink, "audit", o.goods.reduce((a, x) => a + x.loaded, 0));
  s.orders = [];
  if (s.charter) {
    const c = s.charter;
    handBack(ctx, c);
    s.charter = null;
    if (c.what === "mayoralty") s.election = null;
  }
  for (const b of s.bonds) { const paid = Math.min(ctx.state.town.chest, b.repay); take(ctx, "chest", paid); give(ctx, b.who, paid); }
  s.bonds = []; s.issue = null;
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
  for (const [id, st] of Object.entries(s.stock)) { bump(s.ledger.gSink, "audit", sum(st)); s.stock[id] = {}; }
  for (const id of Object.keys(s.purse)) { const d = (s.purse[id] ?? 0) - 1000; if (d > 0) bump(s.ledger.sink, "audit", d); else bump(s.ledger.src, "audit", -d); s.purse[id] = 1000; }
  // The core sets the player's credits to 600 right after this event.
  const pd = ctx.state.player.credits - 600;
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
  for (const r of sims(ctx)) { if (s.purse[r.id] === undefined) { s.purse[r.id] = 1000; bump(s.ledger.src, "start", 1000); } s.stock[r.id] ??= {}; }
  // A new town's first scheme is drawn and goes up at once: the gates open on a Monday.
  if (!s.schemes.length && !s.draw.length) { drawNext(ctx); if (s.named) openScheme(ctx, s.named.key, s.named.by); }
  if (!s.orders.length && ctx.day() <= 4) postOrders(ctx, weekStart(ctx));
  openBylaw(ctx);
}

// ---------------------------------------------------------------- the docket and the badge

export function docket(ctx: Ctx): DocketLine[] {
  const s = town(ctx);
  const out: DocketLine[] = [];
  const now = ctx.state.clock.shift;
  const store = ctx.state.player.store;
  if (s.draw.length && !current(s) && s.chairs.clerk?.holder === "you") {
    out.push({ span: "yours", text: `As Clerk of Works, pick the next scheme: ${s.draw.map((k) => SCHEME_BY_KEY[k]!.name).join(", ")}.`, pay: "Your choice stands on the wall with your name on its plan", mark: true, go: { place: "town", sub: "scheme" } });
  }
  if (s.chairs.mayor?.holder === "you" && !s.prize && s.prizeDraw.length) {
    out.push({ span: "yours", text: `As Mayor, pick the term's benefit: ${s.prizeDraw.map((k) => PRIZE_BY_KEY[k]!.name).join(", ")}.`, pay: "A benefit for the whole town to the end of your term", mark: true, go: { place: "town", sub: "hall" } });
  }
  if (s.chairs.mayor?.holder === "you" && !(s.mayorOrder && s.mayorOrder.week === ctx.week()) && orderAmount(ctx) >= 50 && orderOptions(ctx).length) {
    out.push({ span: "yours", text: `As Mayor, give this week's order: up to ${orderAmount(ctx)} cr from the chest toward ${orderOptions(ctx).map((o) => o.kind === "wall" ? "the wall" : o.kind === "train" ? "the train" : "a crew with no line").join(", ")}.`, pay: "Paid from the chest in public, with your reason in the Minutes", mark: true, go: { place: "town", sub: "hall" } });
  }
  if (s.bylawVote) {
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
    const pay = n ? `Your ${n} crate${n > 1 ? "s" : ""} (${fits.map(goodName).join(", ")}): ${plural(n, "share")} and more for bonds${def.takings ? `, in ${def.takings} cr a week of takings` : ""}${n >= left ? ", and the star for the last crate" : ""}`
      : `A share a crate, one more for each bond with another street${def.takings ? `; ${def.takings} cr a week in dividends` : ""}`;
    out.push({ span: "week", text: `${def.name}: ${left} crate${left === 1 ? "" : "s"} to topping out. Open: ${tally(openSlots(sc).map((o) => sc.rows[o.r]!.slots[o.i]!.g))}.`, pay, mark: left <= 12, go: { place: "town", sub: "scheme" } });
  }
  if (!sc && s.monument && monumentOpen(ctx)) {
    const m = s.monument;
    const spare = GOODS.reduce((a, g) => a + (store[g] ?? 0), 0);
    out.push({ span: march(ctx) ? "tonight" : "week", text: `${march(ctx) ? "Schemes are stopped for the Audit. " : ""}The monument stands at ${plural(monumentCourses(s), "course")}: ${T.course - (m.total % T.course)} crates to the next. ${plural(m.week === ctx.week() ? m.weekCrates : 0, "crate")} placed this week.${march(ctx) && spare ? ` Your store's ${plural(spare, "crate")} go back to the Company at the gates unless they go in.` : ""}`,
      pay: "Any crate of any good. Your name cut on its plaque; no shares", mark: march(ctx) && spare > 0, go: { place: "town", sub: "scheme" } });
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
    out.push({ span: "week", text: `Bond issue open: ${s.issue.left} cr left at ${Math.round(s.issue.rate * 100)} in the hundred.`, pay: `${Math.round(T.bondUnit * s.issue.rate)} cr on every ${T.bondUnit}, repaid ${whenShort(ctx, s.issue.due)}`, go: { place: "town", sub: "chest" } });
  }
  return out.slice(0, 6);
}
export function badge(ctx: Ctx): string | undefined {
  const s = town(ctx);
  if ((s.draw.length && !current(s) && s.chairs.clerk?.holder === "you") || (s.chairs.mayor?.holder === "you" && !s.prize && s.prizeDraw.length)) return "your pick";
  if ((s.election && !s.election.votes.you) || (s.bylawVote && !s.bylawVote.votes.you)) return "vote";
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
    const st = (s.stock[who] ??= {});
    st[x.g] = (st[x.g] ?? 0) + n; bump(s.ledger.gSrc, "works", n);
    load(ctx, o, who, x.g, n);
  }
  // The Treasurer's bond issue, with two residents already in.
  s.issue = { rate: T.bondRate, due: weekStart(ctx) + T.bondWeeks * SHIFTS_PER_WEEK, left: T.bondIssue, by: s.chairs.treasurer?.holder ?? people[0]!.id };
  for (const r of people.slice(0, 2)) lend(ctx, r.id, T.bondUnit);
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
      { id: "town-waybill-first", name: "Way bill, your first run sold", worth: 5, from: "Trade", docket: "8 plate, the gate to the 17-A bin, sold for 236 cr, Era 1, Week 1, Monday 14.00. Signed at the bin." },
      { id: "town-slip-best", name: "A paid slip from the Tote, framed", worth: 5, from: "the Tote", docket: "100 cr staked and 260 cr paid, Era 1, Week 1, Monday 22.00. The best slip you have had paid." },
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

/** Snapshot of everything the town holds, for the conservation check. */
export function holdings(ctx: Ctx): { credits: number; crates: number } {
  const s = town(ctx);
  const credits = ctx.state.town.chest + sum(s.purse) + ctx.state.player.credits + (s.charter ? cashOf(s.charter) : 0);
  let crates = 0;
  for (const sc of s.schemes) crates += filledCount(sc);
  for (const o of s.orders) crates += o.goods.reduce((a, x) => a + x.loaded, 0);
  for (const st of Object.values(s.stock)) crates += sum(st);
  if (s.charter) crates += s.charter.crateSubs.reduce((a, x) => a + x.n, 0);
  return { credits, crates };
}
export function weekOf(shift: number): number { return Math.floor(shift / SHIFTS_PER_WEEK) + 1; }
