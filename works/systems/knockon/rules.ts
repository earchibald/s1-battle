/**
 * Knock-on effects: the rules. DOM-free; runs under Node.
 *
 * What a resident does in one place changes the others. Every change is an Effect in this system's ledger: a sentence,
 * the place it lands on, who caused it, until when, and the world modifiers it holds. Other places read the modifiers
 * (core/keys.ts) and never this file.
 */
import { DEED, EV, MOD, type MainId } from "../../core/keys";
import { DAYS, WHISTLES } from "../../core/world";
import {
  GOODS, GOOD_LABEL, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, possessive,
  type Ctx, type DocketLine, type Fixture, type Good, type Resident, type Stray, type WorksLine,
} from "../../core/types";
import { CLASSES, KINDS, type ClassLetter, type Fighter, type Kind } from "../../engine/api";
import { patternBuild } from "../../engine/printed";
import {
  BOUNTY, FILE_POINTS, FIRSTS, FIRST_IN_TOWN_CREDITS, FIRST_PAY, KILL_PLATE_WORTH, HORIZONS, MAINS, MAIN_IDS, MARK2_REWARD, MARK_AT, MARK_FROM, MARK_NAMES, MARK_NOTICE_SHIFTS,
  MARK_WIN, MAX_ABROAD, PARTY_BOUNTY, PARTY_CRATES, PARTY_NAME, SEAM_STRAYS, THREE_SHIFTS, WANTS,
  companySetting, freshState, lower, mainOfHorizon, mainOfLevel, settingDef,
  type Effect, type KnockonState, type MainState, type PlaceId, type SettingDef, type StrayNote,
} from "./model";

export const ID = "knockon";
/** The event the player's turn is announced on: {who, main, setting}. */
export const EV_TURN = "knockon.turn";
/** Set by the view so a payoff can be said aloud; a no-op when headless. */
export const hooks: { say: (text: string) => void } = { say: () => {} };

/* ------------------------------------------------------------------ small helpers */

export function S(ctx: Ctx): KnockonState {
  const s = ctx.place<KnockonState>(ID, () => freshState(ctx.state.clock.era));
  if (!s.mains || !s.head) Object.assign(s, freshState(ctx.state.clock.era));
  return s;
}
const now = (ctx: Ctx): number => ctx.state.clock.shift;
export function isYou(ctx: Ctx, id: unknown): boolean { return id === "you" || id === ctx.state.player.id || !!ctx.resident(String(id))?.isPlayer; }
export function nameOf(ctx: Ctx, id: string): string { return id ? ctx.resident(id)?.name ?? ctx.crew(id)?.name ?? id : "nobody"; }
export function crewOf(ctx: Ctx, id: string): string { return ctx.resident(id)?.crewId ?? (ctx.crew(id) ? id : ""); }
export function crewLabel(ctx: Ctx, crewId: string): string { return ctx.crew(crewId)?.name ?? (crewId || "no crew"); }
/** "len of Branch 12" */
export function whoOf(ctx: Ctx, id: string): string {
  const r = ctx.resident(id);
  if (r?.isPlayer && r.name.toLowerCase() === "you") return "you";
  return r ? `${r.name} of ${crewLabel(ctx, r.crewId)}` : nameOf(ctx, id);
}
/** "Tuesday 14.00", with the week when it is not this one. */
export function whenShort(ctx: Ctx, shift: number): string {
  if (shift >= SHIFTS_PER_ERA) return "the Audit";
  const text = `${DAYS[ctx.day(shift)]} ${WHISTLES[ctx.whistle(shift)]}`;
  return ctx.week(shift) === ctx.week() ? text : `${text}, Week ${ctx.week(shift)}`;
}
function classIdx(g: string): number { const i = CLASSES.indexOf(g as ClassLetter); return i < 0 ? 3 : i; }
function classAt(i: number): ClassLetter { return CLASSES[Math.max(0, Math.min(CLASSES.length - 1, i))]!; }
function ordinal(n: number): string {
  const t = n % 100, u = n % 10;
  return `${n}${t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"}`;
}
function hoardCount(y: Stray): number { return GOODS.reduce((a, g) => a + (y.hoard?.[g] ?? 0), 0); }
export function hoardText(y: Stray): string {
  const parts = GOODS.filter((g) => (y.hoard?.[g] ?? 0) > 0).map((g) => `${y.hoard[g]} ${GOOD_LABEL[g]}`);
  return parts.length ? parts.join(", ") : "nothing yet";
}
/** The town's thresholds, as the core counts them: of the lamps lit, not of the houses. */
export function shares(ctx: Ctx): { town: number; tenth: number; half: number } {
  const town = Math.max(1, ctx.lampsLit().length);
  return { town, tenth: Math.max(2, Math.ceil(town / 10)), half: Math.ceil(town / 2) };
}
function hooter(ctx: Ctx, text: string, cause: string, place: PlaceId = ID): void { ctx.notice(text, { kind: "hooter", cause, place }); }

/* ------------------------------------------------------------------ the ledger of effects */

interface EffectIn { what: string; place: PlaceId; cause: string; by?: string; until: number; untilNote?: string; held?: boolean; mods?: [string, number][]; group: string }

export function addEffect(ctx: Ctx, s: KnockonState, e: EffectIn): Effect {
  const eff: Effect = {
    id: `e${s.seq++}`, what: e.what, place: e.place, cause: e.cause, by: e.by ?? "", from: now(ctx), until: e.until,
    untilNote: e.untilNote ?? "", held: !!e.held, mods: e.mods ?? [], group: e.group,
  };
  for (const [key, value] of eff.mods) ctx.setMod(key, value, eff.cause, eff.until >= 0 && !eff.held ? eff.until : undefined);
  s.effects.push(eff);
  return eff;
}
export function dropEffects(ctx: Ctx, s: KnockonState, pred: (e: Effect) => boolean): Effect[] {
  const gone = s.effects.filter(pred);
  for (const e of gone) for (const [k] of e.mods) ctx.clearMod(k, e.cause);
  s.effects = s.effects.filter((e) => !gone.includes(e));
  return gone;
}
/** Effects past their time. The core has already let their modifiers lapse. */
function pruneEffects(ctx: Ctx, s: KnockonState): void {
  const shift = now(ctx);
  const gone = dropEffects(ctx, s, (e) => !e.held && e.until >= 0 && e.until <= shift);
  for (const e of gone) ctx.notice(`No longer in force: ${e.what}`, { cause: e.cause, place: e.place, kind: "board" });
}

/* ------------------------------------------------------------------ the mains */

export function effective(m: MainState): string { return m.thrown?.setting ?? m.order?.setting ?? m.voted; }
export function available(s: KnockonState, id: MainId): SettingDef[] { return MAINS[id].settings.filter((x) => !x.third || s.mains[id].third); }
const verb = (id: MainId): string => (id === "conveyor" ? "is" : "are");

/** Why a main stands where it stands, naming whoever did it. This is the cause on every modifier it holds. */
export function mainCause(ctx: Ctx, id: MainId): string {
  const m = S(ctx).mains[id], def = MAINS[id], set = settingDef(id, effective(m)) ?? companySetting(id);
  const head = `${def.name} ${set.label}`;
  if (m.thrown) return `${head}: thrown by hand by ${whoOf(ctx, m.thrown.by)}`;
  if (m.order) return `${head}: held by a mains order stamped by ${whoOf(ctx, m.order.by)}`;
  if (!m.unlocked) return `${head}: the Company's setting`;
  return `${head}: ${m.votedHow}`;
}

/** Put a main's present setting into force: replace its rows in the ledger and its modifiers, and tell the other places. */
export function applyMain(ctx: Ctx, s: KnockonState, id: MainId): void {
  const m = s.mains[id], set = settingDef(id, effective(m)) ?? companySetting(id), group = `main:${id}`;
  dropEffects(ctx, s, (e) => e.group === group);
  const cause = mainCause(ctx, id);
  const until = m.thrown ? m.thrown.until : m.order ? m.order.until : -1;
  const untilNote = m.thrown || m.order ? "" : m.unlocked ? "Monday's count moves it" : "the town opens this main";
  for (const cell of set.cells) {
    if (!cell.mods?.length) continue;
    addEffect(ctx, s, { what: cell.text, place: cell.place, cause, by: m.thrown?.by ?? m.order?.by ?? "", until, untilNote, held: true, mods: cell.mods, group });
  }
  if (id === "shutters" && !set.company) s.head.shuttersOpened = true;
  ctx.emit(EV.mainSet, { main: id, setting: set.id, cause });
}

export function unlockMain(ctx: Ctx, s: KnockonState, id: MainId, who: string, how: string): boolean {
  const m = s.mains[id];
  if (m.unlocked) return false;
  m.unlocked = true; m.unlockedBy = who; m.unlockedAt = now(ctx);
  m.votedHow = "the Company's setting, no count taken yet";
  s.head.file += FILE_POINTS.mainOpened;
  applyMain(ctx, s, id);
  hooter(ctx, `${MAINS[id].name} ${verb(id)} open to the town. ${how} Every resident has one say a week on the mains, given at the pit top. The count closes Sunday 22.00 and the main takes the winning setting at Monday 06.00.`, whoOf(ctx, who));
  return true;
}

export function tally(s: KnockonState, id: MainId): Record<string, number> {
  const out: Record<string, number> = {};
  for (const set of available(s, id)) out[set.id] = 0;
  for (const t of Object.values(s.turns)) if (t.main === id && out[t.setting] !== undefined) out[t.setting]! += 1;
  return out;
}
/** The tally as Monday will read it: turns against the Company's setting count double once a tenth of the town has beaten the boss. */
function weighted(s: KnockonState, id: MainId): Record<string, number> {
  const out = tally(s, id);
  if (s.mains[id].double) for (const k of Object.keys(out)) if (!settingDef(id, k)?.company) out[k]! *= 2;
  return out;
}
function sorted(t: Record<string, number>): [string, number][] { return Object.entries(t).sort((a, b) => b[1] - a[1]); }
/** The setting ahead in this week's count, or null when nothing is ahead. */
export function ahead(s: KnockonState, id: MainId): string | null {
  const t = sorted(weighted(s, id));
  return t[0] && t[0][1] > 0 && (!t[1] || t[0][1] > t[1][1]) ? t[0][0] : null;
}
/** "levels 6, wells 5" */
export function tallyText(s: KnockonState, id: MainId): string {
  return sorted(tally(s, id)).map(([k, n]) => `${settingDef(id, k)?.short ?? k} ${n}`).join(", ");
}

export function canTurn(ctx: Ctx, who = "you"): { ok: boolean; why: string } {
  const s = S(ctx);
  if (!MAIN_IDS.some((id) => s.mains[id].unlocked)) return { ok: false, why: "No main is open to the town yet." };
  if (s.turns[who]) return { ok: false, why: isYou(ctx, who) ? "Your say this week is given." : "Their say this week is given." };
  if (now(ctx) % SHIFTS_PER_WEEK === SHIFTS_PER_WEEK - 1) return { ok: false, why: "The count closed at Sunday 22.00." };
  return { ok: true, why: "" };
}
/** One say a week for each resident, on any one main (a resident's vote on a main is a "say"; a "turn" is the Offices'). One press gives it. */
export function giveTurn(ctx: Ctx, who: string, main: MainId, setting: string): boolean {
  const s = S(ctx);
  if (!canTurn(ctx, who).ok || !s.mains[main]?.unlocked || !available(s, main).some((x) => x.id === setting)) return false;
  s.turns[who] = { main, setting };
  if (isYou(ctx, who)) {
    // A turn given is a press that changes state: it lights the lamp (the core ignores this while a whistle is settled).
    ctx.seen("you");
    ctx.emit(EV_TURN, { who: "you", main, setting });
    ctx.notice(`Your say on the mains is given and counted: ${lower(MAINS[main].name)} ${settingDef(main, setting)!.label}. The count closes Sunday 22.00.`, { cause: ctx.state.player.name, place: ID });
  }
  return true;
}

function chooseTurn(s: KnockonState, r: Resident, rnd: () => number): { main: MainId; setting: string } | null {
  const open = MAIN_IDS.filter((id) => s.mains[id].unlocked);
  if (!open.length) return null;
  const wants = WANTS[r.habit] ?? {};
  const weights = open.map((id) => wants[id]?.weight ?? 1);
  let pick = rnd() * weights.reduce((a, b) => a + b, 0), main = open[0]!;
  for (let i = 0; i < open.length; i++) { pick -= weights[i]!; if (pick < 0) { main = open[i]!; break; } }
  const avail = available(s, main), want = wants[main]?.setting;
  const setting = want && rnd() < 0.8 ? want : avail[Math.floor(rnd() * avail.length)]!.id;
  return { main, setting };
}

/**
 * The chance an understudy who looks in at the pit top gives its turn on that visit. Most give it the first time they
 * are in during the week; one who looks in once a week and is busy elsewhere may not give it at all, as a person may not.
 */
export const TURN_WHEN_PRESENT = 0.6;
/**
 * Turns on the mains are people's only: an understudy gives one only at a whistle it looks in, under the person's rule
 * (one a week, on a main open to the town, and not after the count closes at Sunday 22.00). Nobody gives a turn for a
 * neighbour who is away, and a turn not given is simply not in the count.
 */
export function simulateTurns(ctx: Ctx, s: KnockonState): void {
  const open = MAIN_IDS.filter((id) => s.mains[id].unlocked);
  if (!open.length) return;
  const rnd = ctx.rng("knockon.turns");
  const before = open.map((id) => ahead(s, id));
  for (const r of ctx.state.residents) {
    if (r.isPlayer || s.turns[r.id] || !ctx.present(r.id)) continue;
    if (rnd() >= TURN_WHEN_PRESENT) continue;
    const t = chooseTurn(s, r, rnd);
    if (t) giveTurn(ctx, r.id, t.main, t.setting);
  }
  open.forEach((id, i) => {
    const lead = ahead(s, id);
    if (lead && lead !== before[i]) ctx.notice(`The count on ${lower(MAINS[id].name)}: ${settingDef(id, lead)!.label} now leads, ${tallyText(s, id)}.`, { cause: "The town's say at the pit top", place: ID, kind: "board" });
  });
}

/** Monday's first whistle: each open main takes the winning setting. A tie, or no turns, leaves it where it was. */
export function resolveMonday(ctx: Ctx, s: KnockonState): void {
  const week = s.turnsWeek, said: string[] = [];
  for (const id of MAIN_IDS) {
    const m = s.mains[id];
    if (!m.unlocked) continue;
    const raw = tally(s, id), w = sorted(weighted(s, id)), total = Object.values(raw).reduce((a, b) => a + b, 0);
    let winner = m.voted;
    if (total > 0) {
      const top = w[0]![1], tied = w.filter(([, n]) => n === top).map(([k]) => k);
      winner = tied.length === 1 ? tied[0]! : tied.includes(m.voted) ? m.voted : tied.includes(companySetting(id).id) ? companySetting(id).id : tied[0]!;
    }
    const moved = winner !== m.voted, set = settingDef(id, winner)!;
    const counts = sorted(raw), got = raw[winner] ?? 0, rest = counts.filter(([k]) => k !== winner).map(([, n]) => n);
    if (total > 0) m.votedHow = `the town's vote on Monday, ${got} to ${rest.join(" and ")}${m.double ? " (a say against the Company's setting counted double)" : ""}`;
    m.voted = winner;
    if (!set.company) m.weeksAway += 1;
    s.lastVote[id] = { week, setting: winner, tally: raw, moved };
    const line = total === 0 ? `Nobody gave a say on ${lower(MAINS[id].name)}; ${verb(id) === "is" ? "it stays" : "they stay"} ${set.label}.`
      : `${MAINS[id].name} ${verb(id)} ${moved ? "set" : "left"} ${set.label}, ${got} to ${rest.join(" and ")}.`;
    said.push(m.thrown || m.order ? `${line} ${m.thrown ? "A hand throw" : "A mains order"} holds ${verb(id) === "is" ? "it" : "them"} ${settingDef(id, effective(m))?.label ?? ""} for now.` : line);
    // The Monday hooter below carries every main's line; a board notice per main only repeated it.
    applyMain(ctx, s, id);
  }
  const mine = s.turns.you;
  if (mine && mine.main) {
    const won = s.mains[mine.main as MainId]?.voted === mine.setting;
    s.ambition.weeks += 1;
    if (won) s.ambition.won += 1;
    ctx.state.flags["knockon.turnWeeks"] = s.ambition.weeks;
    ctx.state.flags["knockon.turnWins"] = s.ambition.won;
    ctx.notice(`Your say last week was on the ${won ? "winning" : "losing"} side. Your say given in ${s.ambition.weeks} of 6 weeks, ${s.ambition.won} of 3 on the winning side.`, { cause: ctx.state.player.name, place: ID });
  }
  if (said.length) hooter(ctx, `Monday's count. ${said.join(" ")}`, "The town's vote");
  s.turns = {};
  s.turnsWeek = ctx.week();
}

/**
 * Someone reached a main in person and threw it: its other setting at once, for three shifts. A crew has one throw a
 * week on each main (the book says one a week in all; the Deep lets the player throw each lever once a week, and a
 * lever that moved below and did nothing above would be worse than the looser rule).
 */
export function throwMain(ctx: Ctx, p: { who?: string; main?: string; setting?: string }): boolean {
  const s = S(ctx), id = p.main as MainId, who = String(p.who ?? "");
  if (!MAINS[id]) return false;
  const m = s.mains[id], crewId = crewOf(ctx, who), week = ctx.week(), key = `${crewId}:${id}`;
  if (crewId && s.throws[key] === week) {
    ctx.notice(`${crewLabel(ctx, crewId)} has had its throw on ${lower(MAINS[id].name)} this week. The lever is chained until Monday.`, { cause: whoOf(ctx, who), place: "deep" });
    return false;
  }
  unlockMain(ctx, s, id, who, `${whoOf(ctx, who)} reached it in person.`);
  const cur = effective(m), avail = available(s, id);
  let setting = p.setting && p.setting !== cur && avail.some((x) => x.id === p.setting) ? p.setting : "";
  if (!setting) setting = (settingDef(id, cur)?.company ? avail.find((x) => !x.company && !x.third) : companySetting(id))!.id;
  const shift = now(ctx);
  m.thrown = { setting, by: who, crewId, at: shift, until: shift + THREE_SHIFTS };
  if (crewId) s.throws[key] = week;
  applyMain(ctx, s, id);
  const fall = settingDef(id, m.order?.setting ?? m.voted)!.label;
  hooter(ctx, `${MAINS[id].name} thrown ${settingDef(id, setting)!.label} by ${whoOf(ctx, who)} at ${whenShort(ctx, shift)}, until ${whenShort(ctx, shift + THREE_SHIFTS)}. ${m.order ? "The mains order" : "Voted setting"}: ${fall}.`, whoOf(ctx, who));
  return true;
}

/** "pumps", "pumps:levels", {main, setting}: whatever the Offices put on the form. */
function parseMainsTarget(target: unknown): { main: MainId; setting: string } | null {
  let main = "", setting = "";
  if (target && typeof target === "object") {
    const t = target as Record<string, unknown>;
    main = String(t.main ?? t.id ?? ""); setting = String(t.setting ?? "");
  } else if (typeof target === "string") {
    const low = target.toLowerCase();
    main = MAIN_IDS.find((id) => low.includes(id)) ?? MAIN_IDS.find((id) => low.includes(MAINS[id].short.toLowerCase())) ?? "";
    if (main) {
      const rest = low.replace(main, " ").split(/[^a-z]+/).filter(Boolean);
      setting = MAINS[main as MainId].settings.find((x) => rest.includes(x.id) || rest.includes(x.short))?.id ?? "";
    }
  }
  if (!MAINS[main as MainId]) return null;
  return { main: main as MainId, setting };
}
/**
 * Why a mains order from this resident on this main would be returned unposted, or "" when it would stand. The Offices
 * ask before they post one, so the form stays in the out-tray rather than being spent on nothing.
 */
export function orderRefused(ctx: Ctx, who: string, main: string): string {
  const s = S(ctx), m = s.mains[main as MainId];
  if (!m) return "The form names no main.";
  if (!m.unlocked) return `${MAINS[main as MainId].name} ${verb(main as MainId)} not open to the town. An order holds only a main the town has opened, by the inset on Level ${MAINS[main as MainId].level}.`;
  const can = canTurn(ctx, who);
  if (!can.ok) return isYou(ctx, who) ? `${can.why} The order counts as your say: post it from Monday.` : can.why;
  return "";
}
/**
 * A mains order stamped in the Offices: the main takes the order's setting at once for three shifts, as a throw by hand
 * would, and the form counts as the stamper's one turn in the week's count. Only a main open to the town takes an order.
 */
export function mainsOrder(ctx: Ctx, p: { who?: string; target?: unknown; main?: string; setting?: string }): boolean {
  const s = S(ctx), t = parseMainsTarget(p.main ? { main: p.main, setting: p.setting } : p.target);
  if (!t) return false;
  const m = s.mains[t.main], who = String(p.who ?? ""), shift = now(ctx);
  const why = orderRefused(ctx, who, t.main);
  if (why) {
    ctx.notice(`A mains order on ${lower(MAINS[t.main].name)} from ${whoOf(ctx, who)} was returned by the boiler house. ${why}`, { cause: whoOf(ctx, who), place: "offices", kind: "board" });
    return false;
  }
  const setting = available(s, t.main).some((x) => x.id === t.setting) ? t.setting : effective(m);
  giveTurn(ctx, who, t.main, setting);
  m.order = { setting, by: who, at: shift, until: shift + THREE_SHIFTS };
  applyMain(ctx, s, t.main);
  hooter(ctx, `Mains order, form M-7. ${MAINS[t.main].name} ${verb(t.main)} held ${settingDef(t.main, setting)!.label} until ${whenShort(ctx, shift + THREE_SHIFTS)}, stamped by ${whoOf(ctx, who)} from the boiler house. The form counts as ${isYou(ctx, who) ? "your" : `${whoOf(ctx, who)}'s`} say in this week's count, and Monday's count decides as usual.`, whoOf(ctx, who), "offices");
  return true;
}

function expireMains(ctx: Ctx, s: KnockonState): void {
  const shift = now(ctx);
  for (const id of MAIN_IDS) {
    const m = s.mains[id];
    let changed = false;
    if (m.thrown && shift >= m.thrown.until) {
      const by = m.thrown.by;
      m.thrown = null; changed = true;
      ctx.notice(`${MAINS[id].name} ${verb(id) === "is" ? "falls" : "fall"} back ${settingDef(id, effective(m))!.label}. The throw by ${whoOf(ctx, by)} has run its three shifts.`, { cause: whoOf(ctx, by), place: ID, kind: "board" });
    }
    if (m.order && shift >= m.order.until) {
      const by = m.order.by;
      m.order = null; changed = true;
      ctx.notice(`The mains order on ${lower(MAINS[id].name)} has lapsed. ${verb(id) === "is" ? "It returns" : "They return"} ${settingDef(id, effective(m))!.label}.`, { cause: whoOf(ctx, by), place: ID, kind: "board" });
    }
    if (changed) applyMain(ctx, s, id);
  }
}

/* ------------------------------------------------------------------ the town counts */

export type DeedKind = "inset" | "official" | "boss" | "strongroom";
export function parseDeed(deed: string): { kind: DeedKind | ""; arg: string } {
  const i = deed.indexOf(".");
  const kind = i < 0 ? deed : deed.slice(0, i), arg = i < 0 ? "" : deed.slice(i + 1);
  return kind === "inset" || kind === "official" || kind === "boss" || kind === "strongroom" ? { kind, arg } : { kind: "", arg };
}
export function deedLabel(s: KnockonState, deed: string): string {
  const { kind, arg } = parseDeed(deed);
  if (kind === "inset") return `Level ${arg} inset thrown`;
  if (kind === "official") return `${cap(s.names[deed] ?? "The pit official")} of Level ${arg} beaten`;
  if (kind === "boss") return `${cap(s.names[deed] ?? "The post")} of ${HORIZONS[Number(arg) - 1] ?? `horizon ${arg}`} beaten`;
  if (kind === "strongroom") return `${dept(arg)} strongroom opened`;
  return deed;
}
function cap(t: string): string { return t ? t[0]!.toUpperCase() + t.slice(1) : t; }
/** A department of the Offices by the name on its door, from the id its strongroom deed carries. */
const DEPT_DOOR: Record<string, string> = { post: "Post Room", timekeeper: "Timekeeper's Office", drawing: "Drawing Office", secretary: "Secretary's Office", boiler: "Boiler House" };
function dept(id: string): string { return DEPT_DOOR[id] ?? cap(id); }
function inDept(id: string): string { return DEPT_DOOR[id] ? `the ${DEPT_DOOR[id]}` : cap(id); }
export function deedPlace(deed: string): PlaceId { return parseDeed(deed).kind === "strongroom" ? "offices" : "deep"; }
/** What each share of the town brings, stated before anyone goes. */
export function deedBrings(deed: string, share: "first" | "tenth" | "half"): string {
  const { kind, arg } = parseDeed(deed);
  if (kind === "inset") {
    const main = mainOfLevel(Number(arg));
    if (share === "first") return `the cage rides there at no charge for three shifts${main ? `, and ${lower(MAINS[main].name)} ${verb(main)} opened to the town's vote` : ""}`;
    return share === "tenth" ? "the cage runs express: any resident may start a descent there" : "the Company gives up the level: its inhabitants stand a class lower for the era";
  }
  if (kind === "official") return share === "first" ? "Company gangs stand a class lower for three shifts" : share === "tenth" ? "his office in the Offices stands open to every visitor" : "he is recalled, and a relief takes the level";
  if (kind === "boss") {
    const main = mainOfHorizon(Number(arg));
    return share === "first" ? `the horizon is quiet for three shifts${main ? `, and ${lower(MAINS[main].name)} ${verb(main)} opened to the town's vote` : ""}`
      : share === "tenth" ? "a say on that main against the Company's setting counts double" : "the post stands empty for the rest of the era";
  }
  if (kind === "strongroom") return share === "first" ? "the department's files go on the open shelves for a week" : share === "tenth" ? "the files stay on the open shelves for the era" : "the Audit clerk moves in, and a time card there is issued short from then on";
  return "";
}

/** A count crossed the first, a tenth or half of the town: the book's effect, with the resident who made the number named. */
export function onCount(ctx: Ctx, p: { deed?: string; n?: number; share?: string; who?: string }): void {
  const s = S(ctx), deed = String(p.deed ?? ""), share = p.share as "first" | "tenth" | "half", who = String(p.who ?? "");
  const { kind, arg } = parseDeed(deed);
  if (!kind || (share !== "first" && share !== "tenth" && share !== "half")) return;
  const shift = now(ctx), whoTxt = whoOf(ctx, who), n = Number(p.n ?? 0), group = `count:${deed}:${share}`;
  if (s.effects.some((e) => e.group === group)) return;
  const first = nameOf(ctx, ctx.state.counts[deed]?.[0] ?? who);
  const label = deedLabel(s, deed);
  const nth = share === "first" ? "the first in the town" : `the ${ordinal(n)} resident, which makes ${share === "tenth" ? `${n} of the ${Math.max(1, ctx.lampsLit().length)} lamps lit` : "half the town"} (${first} ${first === "you" ? "were" : "was"} first)`;
  const cause = `${label} by ${whoTxt}, ${nth}`;
  const eraLong = (what: string, place: PlaceId, mods: [string, number][]) => addEffect(ctx, s, { what, place, cause, by: who, until: -1, mods, group });
  const atOnce = (what: string, place: PlaceId, mods: [string, number][], shifts = THREE_SHIFTS) => addEffect(ctx, s, { what, place, cause, by: who, until: shift + shifts, mods, group });
  let said = "";

  if (kind === "inset") {
    const level = Number(arg);
    if (share === "first") said = atOnce(`The cage rides to Level ${level} at no charge, for anyone.`, "deep", [[MOD.freeCage, level]]).what + " This lasts three shifts.";
    else if (share === "tenth") said = eraLong(`The cage runs express to Level ${level}: any resident may start a descent there.`, "deep", [[`deep.express.L${level}`, 1]]).what;
    else said = eraLong(`The Company has given up Level ${level}: its inhabitants stand a class lower for the rest of the era.`, "deep", [[`${MOD.deepClass}.L${level}`, -1]]).what;
  } else if (kind === "official") {
    const level = Number(arg), him = s.names[deed] ?? "the pit official";
    if (share === "first") said = atOnce(`${cap(him)}'s gangs have stood down: every Company gang stands a class lower.`, "lines", [[MOD.gangClass, -1]]).what + " This lasts three shifts.";
    else if (share === "tenth") said = eraLong(`${cap(him)}'s office on the second floor of the Offices stands open to every visitor.`, "offices", [[`offices.officeOpen.L${level}`, 1]]).what;
    else said = eraLong(`${cap(him)} is recalled. A relief with a different habit takes Level ${level}.`, "deep", [[`deep.relief.L${level}`, 1]]).what;
  } else if (kind === "boss") {
    const h = Number(arg), main = mainOfHorizon(h), where = HORIZONS[h - 1] ?? `horizon ${h}`;
    if (share === "first") said = atOnce(`${cap(where)} is quiet: its inhabitants do not return, and its caches stand open to whoever goes down.`, "deep", [[`deep.quiet.H${h}`, 1]]).what + " This lasts three shifts.";
    else if (share === "tenth" && main) {
      s.mains[main].double = true;
      said = eraLong(`A say on ${lower(MAINS[main].name)} against the Company's setting counts double.`, ID, []).what;
    } else if (share === "half") said = eraLong(`The post in ${where} stands empty for the rest of the era.`, "deep", [[`deep.noBoss.H${h}`, 1]]).what;
  } else if (kind === "strongroom") {
    if (share === "first") {
      atOnce(`The watchman doubles his round in ${inDept(arg)}, and every drawer on the floor below is left open while he does.`, "offices", [[`offices.watchDouble.${arg}`, 1]]);
      said = addEffect(ctx, s, { what: `The ${dept(arg)} files are on the open shelves for any visitor to read.`, place: "offices", cause, by: who, until: shift + SHIFTS_PER_WEEK, mods: [[`offices.shelves.${arg}`, 1]], group: `${group}:shelves` }).what + " They stay there a week.";
    } else if (share === "tenth") said = eraLong(`The ${dept(arg)} files stay on the open shelves for the rest of the era.`, "offices", [[`offices.shelves.${arg}`, 1]]).what;
    else said = eraLong(`The Audit clerk has moved into ${inDept(arg)}: a time card there is issued short from now on.`, "offices", [[`offices.auditClerk.${arg}`, 1]]).what;
  }
  if (!said) return;
  hooter(ctx, `${label} by ${whoTxt}, ${nth}. ${said}`, whoTxt, deedPlace(deed));
  if (share !== "first") ctx.enter(`${label}: ${share === "tenth" ? "a tenth of the town" : "half the town"}`, `${nameOf(ctx, who)} made the number; ${first} was first`, { place: deedPlace(deed) });
  if (share === "first" && isYou(ctx, who)) {
    ctx.addCredits(FIRST_IN_TOWN_CREDITS, "First in the town");
    say(ctx, `First in the town: ${label.toLowerCase()}. ${FIRST_IN_TOWN_CREDITS} cr on top of your own first.`, deedPlace(deed));
  } else if (share === "first" && ctx.resident(who)) ctx.credit(who, FIRST_IN_TOWN_CREDITS, "First in the town");
}

export interface CountRow {
  deed: string; label: string; place: PlaceId; n: number; tenth: number; half: number;
  first: string; you: boolean; closed: boolean;
  /** The next threshold: how many it needs and what it brings. Null when the count is closed. */
  next: { need: number; share: "first" | "tenth" | "half"; brings: string } | null;
}
export function countRows(ctx: Ctx): CountRow[] {
  const s = S(ctx), { tenth, half } = shares(ctx), counts = ctx.state.counts ?? {};
  const deeds = Object.keys(counts).filter((d) => parseDeed(d).kind && (counts[d]?.length ?? 0) > 0);
  // The four insets that open a main are always on the board, so the town can see what the first throw brings.
  for (const id of MAIN_IDS) { const d = DEED.inset(MAINS[id].level); if (!deeds.includes(d)) deeds.push(d); }
  const rank = (d: string) => { const { kind, arg } = parseDeed(d); return ["inset", "official", "boss", "strongroom"].indexOf(kind) * 100 + (Number(arg) || 0); };
  return deeds.sort((a, b) => rank(a) - rank(b)).map((deed) => {
    const list = counts[deed] ?? [], n = list.length;
    const share = n < 1 ? "first" : n < tenth ? "tenth" : n < half ? "half" : null;
    const need = share === "first" ? 1 : share === "tenth" ? tenth : half;
    return {
      deed, label: deedLabel(s, deed), place: deedPlace(deed), n, tenth, half,
      first: list[0] ? nameOf(ctx, list[0]) : "", you: list.includes("you"), closed: share === null,
      next: share ? { need, share, brings: deedBrings(deed, share) } : null,
    };
  });
}

/* ------------------------------------------------------------------ the player's own firsts */

function say(ctx: Ctx, text: string, place: PlaceId): void {
  ctx.notice(text, { cause: ctx.state.player.name, place, kind: "report" });
  if (!ctx.headless) hooks.say(text);
}
/** The resident's first era, when the Induction card pays for a first run and first crates on the wall. Everyone starts in Era 1. */
export function inductionEra(ctx: Ctx): boolean { return ctx.state.clock.era <= 1; }
/** Pay the player the small stated reward the first time this era. Returns false when it was already paid. */
export function payFirst(ctx: Ctx, id: string, arg: string | number = "", name = ""): boolean {
  const s = S(ctx), p = ctx.state.player, key = arg === "" ? id : `${id}.${arg}`;
  if (s.firsts.includes(key)) return false;
  s.firsts.push(key);
  const def = FIRSTS.find((f) => f.id === id);
  if (!def) return false;
  let text = "";
  if (id === "inset") { p.brass += 1; text = `Your first throw of the Level ${arg} inset. The banksman pays 1 brass, and the cage will start you there.`; }
  else if (id === "horizon") {
    p.brass += 2;
    ctx.state.flags["knockon.pitStamp"] = Math.max(Number(ctx.state.flags["knockon.pitStamp"] ?? 0), Number(arg) || 1);
    text = `Your first time below ${HORIZONS[Number(arg) - 1] ?? "a new horizon"}. 2 brass, and your pit check is stamped.`;
  } else if (id === "official") {
    const him = name || "the pit official";
    p.articles.push({ id: `key-e${ctx.state.clock.era}-L${arg}`, name: `${cap(him)}'s key`, worth: FIRST_PAY.key, from: "the Deep", docket: `Taken from ${him} on Level ${arg}, ${ctx.when()}.` });
    text = `You beat ${him} on Level ${arg} for the first time. His key is yours to carry home (worth ${FIRST_PAY.key} cr).`;
  } else if (id === "boss") { p.brass += 3; text = `You beat ${name || "the post"} of ${HORIZONS[Number(arg) - 1] ?? "the horizon"} for the first time. 3 brass, and your name goes on the main's house.`; }
  else if (id === "strongroom") {
    // The strongroom's 2 punch tape are the Offices' to pay, once for each department in an era, on the gatehouse docket
    // with the rest of the visit (offices.md, What a visit pays). Knock-on keeps the first and the files, and pays no tape.
    ctx.state.flags[`knockon.files.${arg}`] = true;
    text = `Your first time into the strongroom in ${inDept(String(arg))} this era. The department's files are yours to read for the era. The 2 punch tape are paid at the gatehouse with the visit.`;
  } else if (id === "line") { ctx.addCredits(FIRST_PAY.line, "First line taken"); text = `Your first line taken this era. The Company pays the new keeper's allowance: ${FIRST_PAY.line} cr.`; }
  // A resident's first run and first crates on the wall are on the Induction card, which pays them once in a life. The
  // era's allowance for them starts with the resident's second era, so the same deed is never paid twice.
  else if ((id === "run" || id === "wall") && inductionEra(ctx)) text = "";
  else if (id === "run") { ctx.addCredits(FIRST_PAY.run, "First hold carried"); text = `Your first hold carried on a posting this era. A carman's first-load allowance: ${FIRST_PAY.run} cr.`; }
  else if (id === "wall") { ctx.addCredits(FIRST_PAY.wall, "First crates on the wall"); text = `Your first crates on the wall this era. ${FIRST_PAY.wall} cr against the Clerk's receipt.`; }
  if (text) say(ctx, text, def.place);
  return true;
}
/**
 * An understudy's firsts, under the person's rule: the Company pays the same allowances into its own purse, once an era
 * each, and the first hold and the first crates are paid from Era 2 as the person's are. Brass, tape and articles are
 * not kept by the core for an understudy, so the firsts that pay in them pay it nothing here.
 */
export function payUnderstudyFirst(ctx: Ctx, who: string, id: "line" | "run" | "wall"): boolean {
  if (!ctx.resident(who) || isYou(ctx, who)) return false;
  const s = S(ctx), list = ((s.usFirsts ??= {})[who] ??= []);
  if (list.includes(id)) return false;
  list.push(id);
  if (id !== "line" && inductionEra(ctx)) return true;
  ctx.credit(who, FIRST_PAY[id], `First ${id}`);
  return true;
}
/** How many of a first the player has taken this era, for the screen. */
export function firstsTaken(s: KnockonState, id: string): number { return s.firsts.filter((k) => k === id || k.startsWith(`${id}.`)).length; }

/* ------------------------------------------------------------------ strays */

function noteFor(ctx: Ctx, s: KnockonState, y: Stray): StrayNote {
  let n = s.strays[y.name];
  if (!n) {
    n = { who: "", crewId: y.wokenBy ?? "", wokenAt: now(ctx), dennedAt: y.lineId ? now(ctx) : -1, recallAt: -1, party: false, pending: null };
    s.strays[y.name] = n;
  }
  return n;
}
function baseBounty(grade: string): number { return BOUNTY.base + BOUNTY.perClass * classIdx(grade); }
function levelUnder(district: string): number {
  const ds = ["7", "12", "17", "23"], i = ds.indexOf(district);
  return 2 + 3 * (i < 0 ? 0 : i);
}

/** A named stray met and escaped: the Company posts a bounty, and from the next shift it walks up toward whoever woke it. */
export function onStrayWoken(ctx: Ctx, p: { who?: string; name?: string; classLetter?: string; crewId?: string; level?: number }): void {
  const s = S(ctx), name = String(p.name ?? ""), who = String(p.who ?? "");
  if (!name) return;
  const crewId = p.crewId || crewOf(ctx, who);
  const y = ctx.state.strays.find((x) => x.name === name);
  const grade = y?.grade ?? p.classLetter ?? "D", level = y?.level ?? Number(p.level ?? 6);
  s.strays[name] = { who, crewId, wokenAt: now(ctx), dennedAt: -1, recallAt: -1, party: false, pending: y ? null : { grade, level } };
  if (y && !(y.bounty > 0)) y.bounty = baseBounty(y.grade);
  const bounty = y?.bounty ?? baseBounty(grade);
  // The Deep sounds the hooter for the waking itself; this is the pit-top board's line on where it is bound.
  ctx.notice(`Bounty posted. ${name}, Class ${grade} stray, woken on Level ${level} by ${whoOf(ctx, who)}. It walks up a level a shift toward ${crewLabel(ctx, crewId)}'s lines and will den beside one. ${bounty} cr and whatever it eats to whoever clears it.`, { cause: whoOf(ctx, who), place: "deep", kind: "board" });
}

/** Whoever clears it takes the bounty and everything it has eaten. Pays only if the place that cleared it has not already. */
export function onStrayCleared(ctx: Ctx, p: { who?: string; name?: string }): void {
  const s = S(ctx), name = String(p.name ?? ""), who = String(p.who ?? "");
  const y = ctx.state.strays.find((x) => x.name === name), note = s.strays[name];
  if (y) {
    ctx.state.strays = ctx.state.strays.filter((x) => x !== y);
    // Into the clearer's own purse and store, the person's or an understudy's alike.
    const payee = isYou(ctx, who) ? "you" : ctx.resident(who) ? who : "";
    if (payee) {
      ctx.credit(payee, y.bounty ?? 0, `Bounty on ${name}`);
      for (const g of GOODS) { const n = y.hoard?.[g] ?? 0; if (n > 0) ctx.stock(payee, g, n); }
    }
    ctx.notice(`${name} cleared by ${whoOf(ctx, who)}: ${y.bounty ?? 0} cr bounty and its hoard (${hoardText(y)}).`, { cause: whoOf(ctx, who), place: y.level > 0 ? "deep" : "lines", kind: "board" });
  }
  if (note?.party) {
    const mk = s.head.marks[0]!;
    if (mk.state === "live") {
      mk.state = "done"; mk.until = now(ctx);
      mk.outcome = `Stopped by ${whoOf(ctx, who)}, who took its sealed crates.`;
      hooter(ctx, `The Inspector's party was stopped by ${whoOf(ctx, who)}. The sealed crates are theirs, and ${crewLabel(ctx, mk.crewId)} is left alone.`, whoOf(ctx, who));
    }
  }
  delete s.strays[name];
}

/** A line taken from the Company: its ganger goes below as a named stray, one a district a week. It walks only with the shutters open. */
function gangerBelow(ctx: Ctx, s: KnockonState, line: WorksLine, crewId: string): void {
  const week = ctx.week();
  if (s.gangerWeek[line.district] === week) return;
  if (s.gangers.some((g) => g.name === line.gang.name) || ctx.state.strays.some((y) => y.name === line.gang.name)) return;
  s.gangerWeek[line.district] = week;
  const level = levelUnder(line.district);
  s.gangers.push({ name: line.gang.name, kind: line.gang.kind, grade: line.gang.grade, crewId, level, district: line.district });
  if (s.gangers.length > 8) s.gangers.shift();
  ctx.notice(`${line.gang.name}, put off Line ${line.id} by ${crewLabel(ctx, crewId)}, has gone below to Level ${level}. It stays there unless the shutters on No. 4 Seam are opened.`, { cause: crewLabel(ctx, crewId), place: "deep", kind: "board" });
}

/** A hoard holds what a line's dock holds (trade's DOCK_CAP, 120 crates). Trade keeps the arithmetic; this is for the notice. */
const HOARD_FULL = 120;
/** Shifts a stray waits at the pit top for the crew it follows to hold a line. */
export const TOP_WAIT = 3;
/** How long a stray has stood at the pit top, in shifts. */
function waitedAtTop(ctx: Ctx, note: StrayNote | undefined): number { return note?.topAt !== undefined ? Math.max(0, now(ctx) - note.topAt) : 0; }

/**
 * A stray at the pit top looks for a line. It dens beside one of the crew it follows. If that crew holds none it waits
 * three shifts in the hall, then dens beside any line held; and if no line is held at all by then it goes back below.
 */
function den(ctx: Ctx, s: KnockonState, y: Stray, note: StrayNote, arriving: boolean): void {
  const held = ctx.state.lines.filter((l) => l.holder);
  const taken = new Set(ctx.state.strays.filter((x) => x !== y && x.lineId).map((x) => x.lineId));
  const own = held.filter((l) => l.holder === y.wokenBy);
  const waited = waitedAtTop(ctx, note);
  const follows = !!y.wokenBy && !note.party;
  const pool = own.length ? own : follows && waited < TOP_WAIT ? [] : held;
  const free = pool.filter((l) => !taken.has(l.id));
  const from = free.length ? free : pool;
  const wokeTxt = note.party ? `sent by Head Office against ${crewLabel(ctx, y.wokenBy)}` : note.who ? `woken by ${whoOf(ctx, note.who)}` : y.wokenBy ? `it follows ${crewLabel(ctx, y.wokenBy)}` : "it walked by itself with the shutters open";
  if (!from.length) {
    if (arriving) {
      const then = held.length ? "If that crew holds none in three shifts, it dens beside the nearest line held." : "If no crew holds a line in three shifts, it goes back below.";
      ctx.notice(follows
        ? `${y.name} has come up to the pit top. ${crewLabel(ctx, y.wokenBy)} holds no line for it to den beside, so it waits in the hall. ${then}`
        : `${y.name} has come up to the pit top and found no crew holding a line. It waits in the hall. ${then}`, { cause: wokeTxt, place: "lines", kind: "board" });
    } else if (waited >= TOP_WAIT) {
      // Three shifts and still no line anywhere: it is not abroad any longer.
      ctx.state.strays = ctx.state.strays.filter((x) => x !== y);
      delete s.strays[y.name];
      ctx.notice(`${y.name} stood three shifts at the pit top and found no crew holding a line. It has gone back below, and the bounty of ${y.bounty} cr on it is withdrawn.`, { cause: wokeTxt, place: "deep", kind: "board" });
    }
    return;
  }
  const line = from[Math.floor(ctx.rng("knockon.den")() * from.length)]!;
  y.lineId = line.id;
  note.dennedAt = now(ctx);
  delete note.topAt;
  const whose = crewLabel(ctx, line.holder ?? "");
  const stray = !own.length && y.wokenBy && !note.party ? ` ${crewLabel(ctx, y.wokenBy)} holds no line${waited >= TOP_WAIT ? " after three shifts" : ""}, so it went to the nearest.` : "";
  if (note.party) {
    note.recallAt = now(ctx) + SHIFTS_PER_WEEK;
    hooter(ctx, `The Inspector's party has reached Line ${line.id}, held by ${whose}, and sits beside it until ${whenShort(ctx, note.recallAt)}. The line still runs; the party takes half of each shift's output. Whoever puts it off the line takes its sealed crates and ${y.bounty} cr.`, "Head Office, first mark", "lines");
  } else {
    hooter(ctx, `${y.name}, Class ${y.grade} stray, has come up and denned beside Line ${line.id}, held by ${whose}.${stray} The line still runs; the stray takes half of each shift's output and keeps it. ${y.bounty} cr and its hoard to whoever clears it.`, wokeTxt, "lines");
  }
}

/** Each whistle a woken stray climbs one level; at the top it dens beside a line of the crew that woke it. */
export function walkStrays(ctx: Ctx, s: KnockonState): void {
  const st = ctx.state, shift = now(ctx);
  // A waking announced with nothing on the list: put it there.
  for (const [name, note] of Object.entries(s.strays)) {
    if (!note.pending) continue;
    if (!st.strays.some((y) => y.name === name)) {
      const kind = KINDS[Math.floor(ctx.rng(`knockon.stray.${name}`)() * KINDS.length)]!;
      st.strays.push({ name, kind, grade: classAt(classIdx(note.pending.grade)), wokenBy: note.crewId, level: Math.max(1, note.pending.level), hoard: {}, bounty: baseBounty(note.pending.grade) });
    }
    note.pending = null;
  }
  for (const y of [...st.strays]) {
    const fresh = !s.strays[y.name], note = noteFor(ctx, s, y);
    if (!(y.bounty > 0)) y.bounty = baseBounty(y.grade);
    if (fresh || note.wokenAt === shift) continue; // it walks from the next shift
    if (y.level > 0) {
      y.level -= 1;
      y.bounty = Math.min(BOUNTY.most, y.bounty + BOUNTY.walking);
      if (y.level === 0) { note.topAt = shift; den(ctx, s, y, note, true); }
      else if (y.level % 3 === 0) ctx.notice(`${y.name} has reached Level ${y.level}, walking up toward ${crewLabel(ctx, y.wokenBy)}. Bounty ${y.bounty} cr.`, { cause: note.who ? `woken by ${whoOf(ctx, note.who)}` : note.party ? "Head Office" : "the open shutters", place: "deep", kind: "board" });
    } else if (!y.lineId) {
      // A game saved before the wait was counted: the three shifts run from now.
      if (note.topAt === undefined) note.topAt = shift;
      den(ctx, s, y, note, false);
    } else {
      const line = st.lines.find((l) => l.id === y.lineId), ours = line?.holder === st.player.crewId;
      // The Company raises a bounty on a stray that eats a neighbour's line. At the waker's own crew's line it does not:
      // a crew that lets its own stray sit there is not owed a better price for clearing it later.
      if (!note.party && !(y.wokenBy && line?.holder === y.wokenBy)) y.bounty = Math.min(BOUNTY.most, y.bounty + BOUNTY.denned);
      const eaten = hoardCount(y);
      if (eaten > 0 && ctx.whistle() === 0 && (ours || ctx.day() === 0)) {
        const full = eaten >= HOARD_FULL ? ` Its hoard holds no more than a dock: what it eats now is spoilt.` : "";
        ctx.notice(`${y.name} has eaten ${eaten} crates beside Line ${y.lineId}${ours ? ", your crew's" : ""}. Bounty ${y.bounty} cr. Whoever clears it takes both.${full}`, { cause: note.who ? `woken by ${whoOf(ctx, note.who)}` : y.name, place: "lines", kind: ours ? "report" : "board" });
      }
    }
  }
  // The shutters stand open: every stray in the Deep walks, woken or not. Gangers put off their lines go first.
  if (ctx.mod(MOD.straysWalk, 0) > 0 && st.strays.length < MAX_ABROAD) {
    const sh = s.mains.shutters, by = sh.thrown?.by ?? "";
    const g = s.gangers.shift();
    if (g) {
      st.strays.push({ name: g.name, kind: g.kind as Kind, grade: g.grade as ClassLetter, wokenBy: g.crewId, level: g.level, hoard: {}, bounty: baseBounty(g.grade) });
      s.strays[g.name] = { who: "", crewId: g.crewId, wokenAt: shift, dennedAt: -1, recallAt: -1, party: false, pending: null };
      hooter(ctx, `With the shutters open, ${g.name} has left Level ${g.level} and walks up toward ${crewLabel(ctx, g.crewId)}, who put it off its line. Bounty ${baseBounty(g.grade)} cr.`, mainCause(ctx, "shutters"), "deep");
    } else if (shift % 4 === 0) {
      const name = SEAM_STRAYS.find((n) => !s.strays[n] && !st.strays.some((y) => y.name === n));
      if (name) {
        const rnd = ctx.rng("knockon.seam");
        const grade = classAt(3 + Math.floor(rnd() * 4)), kind = KINDS[Math.floor(rnd() * KINDS.length)]!;
        const crewId = by ? crewOf(ctx, by) : "";
        st.strays.push({ name, kind, grade, wokenBy: crewId, level: 12, hoard: {}, bounty: baseBounty(grade) });
        // Nobody woke it: it walked because the shutters stood open. It follows the crew whose hand opened them, and no
        // resident's name goes on it as its waker.
        s.strays[name] = { who: "", crewId, wokenAt: shift, dennedAt: -1, recallAt: -1, party: false, pending: null };
        hooter(ctx, `With the shutters open, ${name}, Class ${grade} stray, has left No. 4 Seam on Level 12 and walks up a level a shift${crewId ? ` toward ${crewLabel(ctx, crewId)}, whose hand opened them` : ", toward whichever line it finds"}. Bounty ${baseBounty(grade)} cr.`, mainCause(ctx, "shutters"), "deep");
      }
    }
  }
  // Notes for strays that are gone.
  for (const name of Object.keys(s.strays)) if (!st.strays.some((y) => y.name === name) && !s.strays[name]!.pending && !s.strays[name]!.party) delete s.strays[name];
}

/** Where a stray at the pit top with no line stands, and what it does next. */
function topText(ctx: Ctx, y: Stray, note: StrayNote | undefined): string {
  const left = Math.max(1, TOP_WAIT - waitedAtTop(ctx, note)), inShifts = left === 1 ? "At the next whistle" : `In ${left} shifts`;
  const anyHeld = ctx.state.lines.some((l) => l.holder);
  const why = y.wokenBy && !note?.party ? `${crewLabel(ctx, y.wokenBy)} holds no line for it to den beside` : "No crew holds a line for it to den beside";
  return `At the pit top, waiting in the hall. ${why}. ${inShifts} it ${anyHeld ? "dens beside the nearest line held" : "goes back below unless a crew holds a line by then"}.`;
}

export interface StrayRow { name: string; grade: string; where: string; woke: string; hoard: string; bounty: number; place: PlaceId; yours: boolean; party: boolean }
export function strayRows(ctx: Ctx): StrayRow[] {
  const s = S(ctx), st = ctx.state;
  return st.strays.map((y) => {
    const note = s.strays[y.name], line = st.lines.find((l) => l.id === y.lineId);
    const where = y.level > 0 ? `On Level ${y.level}, walking up. ${y.level} ${y.level === 1 ? "shift" : "shifts"} from the lines.`
      : y.lineId ? `${note?.party ? "Sitting" : "Denned"} beside Line ${y.lineId}${line?.holder ? `, held by ${crewLabel(ctx, line.holder)}` : ", now the Company's"}. Takes half of what it makes.`
      : topText(ctx, y, note);
    const woke = note?.party ? `Sent by Head Office against ${crewLabel(ctx, y.wokenBy)}` : note?.who ? `Woken by ${whoOf(ctx, note.who)}` : y.wokenBy ? `Follows ${crewLabel(ctx, y.wokenBy)}` : "Walked by itself, the shutters being open";
    const yours = y.level > 0 ? y.wokenBy === st.player.crewId : line?.holder === st.player.crewId;
    return { name: y.name, grade: y.grade, where, woke, hoard: hoardText(y), bounty: y.bounty, place: y.level > 0 ? "deep" : "lines", yours, party: !!note?.party };
  });
}

/* ------------------------------------------------------------------ Head Office */

export function leadingCrew(ctx: Ctx): { crewId: string; count: number; lines: WorksLine[] } | null {
  const by: Record<string, WorksLine[]> = {};
  for (const l of ctx.state.lines) if (l.holder) (by[l.holder] ??= []).push(l);
  const since = (ls: WorksLine[]) => Math.min(...ls.map((l) => l.heldSince ?? 0));
  const top = Object.entries(by).sort((a, b) => b[1].length - a[1].length || since(a[1]) - since(b[1]) || a[0].localeCompare(b[0]))[0];
  return top ? { crewId: top[0], count: top[1].length, lines: [...top[1]].sort((a, b) => (a.heldSince ?? 0) - (b.heldSince ?? 0)) } : null;
}

/**
 * The machine that keeps a crew's line, as the yard records it (state.places.lines.keptBy and machines, read
 * defensively). A machine enters a hearing on its owner's press and no other way: keeping a line it took is that press,
 * so the person's machine stands here only when the yard says it keeps the line. A line put in a crew's hands with no
 * keeper recorded is kept by its first understudy, never the person, as the yard does; one whose keeper was stood down
 * has no machine on it.
 */
function holderFighter(ctx: Ctx, line: WorksLine): Fighter {
  const p = ctx.state.player, crewId = line.holder ?? "";
  const yard = ctx.state.places.lines as { keptBy?: Record<string, unknown>; machines?: Record<string, { name?: unknown; kind?: unknown; build?: unknown }> } | undefined;
  const members = (ctx.crew(crewId)?.members ?? []).filter((id) => !!ctx.resident(id));
  const k = yard?.keptBy?.[line.id];
  const keeper = typeof k === "string" && members.includes(k) ? k : k === "" ? null : members.find((id) => id !== "you") ?? null;
  if (keeper === "you") {
    const kind = (KINDS as string[]).includes(p.bot.kind) ? (p.bot.kind as Kind) : "saw";
    const f = ctx.engine.stock(kind, { id: "you", name: p.bot.name, owner: "you" });
    if (p.bot.build !== undefined && p.bot.build !== null) f.build = p.bot.build;
    return f;
  }
  if (!keeper) {
    const f = ctx.engine.stock(line.gang.kind, { id: `keeper-${crewId}`, name: "NO MACHINE STOOD" });
    delete f.owner;
    return f;
  }
  const m = yard?.machines?.[keeper];
  const kind = typeof m?.kind === "string" && (KINDS as string[]).includes(m.kind) ? (m.kind as Kind) : "saw";
  const name = typeof m?.name === "string" && m.name ? m.name : "STOCK NO. 1";
  const f = ctx.engine.stock(kind, { id: `keeper-${crewId}`, name, owner: keeper });
  // A printed pattern its owner fitted at the bench (works/engine/printed.ts reads the yard's entry).
  const pb = patternBuild(m, kind);
  if (pb) f.build = pb;
  else if (m?.build !== undefined && m.build !== null) f.build = m.build;
  return f;
}

function announceMark(ctx: Ctx, s: KnockonState, i: number): void {
  const mk = s.head.marks[i]!, shift = now(ctx), lead = leadingCrew(ctx);
  let notice = MARK_NOTICE_SHIFTS;
  if (i === 2) notice = effective(s.mains.pumps) === "levels" ? MARK_NOTICE_SHIFTS : MARK_NOTICE_SHIFTS * 2;
  mk.state = "announced"; mk.announcedAt = shift; mk.landsAt = shift + notice;
  mk.crewId = i < 2 ? lead?.crewId ?? "" : "";
  mk.lineId = i < 2 ? lead?.lines[0]?.id ?? "" : "";
  const who = lead ? `${crewLabel(ctx, lead.crewId)}, which holds the most lines (${lead.count})` : "";
  const text = i === 0 ? `Head Office, first mark on the town's file. An Inspector's party enters at No. 1 Gate at ${whenShort(ctx, mk.landsAt)} and walks up a level a shift toward ${who}. It carries sealed crates: whoever stops it on the way takes them.`
    : i === 1 ? `Head Office, second mark. From ${whenShort(ctx, mk.landsAt)}, for a week, the Company pays ${MARK2_REWARD} cr for any line taken from ${who}, and files its own claim, a class higher, on Line ${mk.lineId}.`
    : `Head Office, third mark. The Audit's order of march lands at ${whenShort(ctx, mk.landsAt)}${notice === MARK_NOTICE_SHIFTS ? ", a day sooner by the dry galleries, the pumps being on the levels" : ""}. Its advance party stands on every Company line for a week. The mains as they stand then fix its class.`;
  hooter(ctx, text, "Head Office");
}

function landMark(ctx: Ctx, s: KnockonState, i: number): void {
  const mk = s.head.marks[i]!, shift = now(ctx), st = ctx.state;
  mk.state = "live";
  if (i === 0) {
    const good = GOODS[Math.floor(ctx.rng("knockon.party")() * GOODS.length)]!;
    st.strays = st.strays.filter((y) => y.name !== PARTY_NAME);
    st.strays.push({ name: PARTY_NAME, kind: "ram", grade: "E", wokenBy: mk.crewId, level: 12, hoard: { [good]: PARTY_CRATES } as Partial<Record<Good, number>>, bounty: PARTY_BOUNTY });
    s.strays[PARTY_NAME] = { who: "", crewId: mk.crewId, wokenAt: shift, dennedAt: -1, recallAt: -1, party: true, pending: null };
    mk.until = -1;
    hooter(ctx, `The Inspector's party has entered at No. 1 Gate, Level 12, bound for ${crewLabel(ctx, mk.crewId)}. It walks up a level a shift and carries ${PARTY_CRATES} sealed crates of ${GOOD_LABEL[good]}. Stop it below and they are yours, with ${PARTY_BOUNTY} cr.`, "Head Office, first mark", "deep");
  } else if (i === 1) {
    mk.until = shift + SHIFTS_PER_WEEK;
    const line = st.lines.find((l) => l.id === mk.lineId && l.holder === mk.crewId) ?? leadingCrew(ctx)?.lines[0];
    if (line && line.holder) {
      mk.lineId = line.id; mk.crewId = line.holder;
      try {
        const up = classAt(classIdx(line.gang.grade) + 1);
        const a = ctx.engine.company(line.gang.kind, up, { id: `head-office-${line.id}`, name: `HEAD OFFICE ${line.id}` });
        const b = holderFighter(ctx, line);
        const fx: Fixture = {
          id: `knockon-claim-e${st.clock.era}-s${shift}`, shift: shift + THREE_SHIFTS, title: `Head Office claim, Line ${line.id}`, by: ID, a, b,
          seed: ctx.seedFor("knockon.claim"), stake: `If the Class ${up} unit wins, the reward on ${crewLabel(ctx, line.holder)}'s lines doubles. If the holder wins, a Class ${up} kill plate.`,
        };
        st.fixtures.push(fx);
        mk.fixtureId = fx.id;
      } catch { mk.fixtureId = ""; }
    }
    hooter(ctx, `Reward posted until ${whenShort(ctx, mk.until)}: ${MARK2_REWARD} cr from the Company for any line taken from ${crewLabel(ctx, mk.crewId)}.${mk.fixtureId ? ` Its own claim on Line ${mk.lineId} is heard at ${whenShort(ctx, shift + THREE_SHIFTS)}.` : ""}`, "Head Office, second mark", "lines");
  } else {
    mk.until = shift + SHIFTS_PER_WEEK;
    const open = effective(s.mains.shutters) === "open", gate = effective(s.mains.conveyor) === "gate";
    const value = 1 + (open ? 1 : 0) - (gate ? 1 : 0);
    const why = [`a class higher`, open ? "a further class with the shutters open" : "", gate ? "a class lower, unserviced, with the conveyor to the gate" : ""].filter(Boolean).join("; ");
    if (value !== 0) {
      addEffect(ctx, s, {
        what: `The Audit's advance party stands on every Company line: gangs ${value > 0 ? `${value === 1 ? "a class" : `${value} classes`} higher` : "a class lower"}.`,
        place: "lines", cause: `Head Office, third mark: the order of march (${why})`, until: mk.until, mods: [[MOD.gangClass, value]], group: "mark:3",
      });
    }
    mk.outcome = value === 0 ? "It came unserviced and stood at the gangs' posted class." : "";
    hooter(ctx, `The Audit's advance party has landed and stands on every Company line until ${whenShort(ctx, mk.until)}: ${why}.${value === 0 ? " The two cancel: gangs stand at their posted class." : ""}`, "Head Office, third mark", "lines");
  }
}

function runMark(ctx: Ctx, s: KnockonState, i: number): void {
  const mk = s.head.marks[i]!, shift = now(ctx), st = ctx.state;
  if (i === 0) {
    const y = st.strays.find((x) => x.name === PARTY_NAME), note = s.strays[PARTY_NAME];
    if (!y) { mk.state = "done"; mk.until = shift; if (!mk.outcome) mk.outcome = "The party was stopped."; delete s.strays[PARTY_NAME]; return; }
    if (note && note.recallAt >= 0) mk.until = note.recallAt;
    const nowhere = y.level === 0 && !y.lineId;
    if (nowhere || (note && note.recallAt >= 0 && shift >= note.recallAt)) {
      st.strays = st.strays.filter((x) => x !== y);
      delete s.strays[PARTY_NAME];
      mk.state = "done"; mk.until = shift;
      mk.outcome = nowhere ? "It found no crew holding a line and was recalled." : `Recalled after its week beside Line ${y.lineId}, with ${hoardCount(y)} crates.`;
      hooter(ctx, `The Inspector's party is recalled to Head Office. ${mk.outcome}`, "Head Office, first mark", "lines");
    }
  } else if (i === 1) {
    const fx = st.fixtures.find((f) => f.id === mk.fixtureId);
    if (fx && shift >= fx.shift && !mk.outcome) {
      if (!fx.result) {
        try {
          const res = ctx.engine.runFight([fx.a, fx.b], fx.seed);
          fx.result = { winner: res.winner, seconds: res.seconds, summary: res.summary.join(" ") };
        } catch { fx.result = { winner: null, seconds: 0, summary: "The claim was not heard." }; }
      }
      const holderWon = fx.result.winner === fx.b.id, companyWon = fx.result.winner === fx.a.id;
      if (holderWon) {
        mk.outcome = `${crewLabel(ctx, mk.crewId)} saw off Head Office's claim on Line ${mk.lineId} and took a Class ${fx.a.grade ?? "?"} kill plate.`;
        if (mk.crewId === st.player.crewId) {
          st.player.articles.push({ id: `plate-e${st.clock.era}-s${shift}`, name: `Kill plate, Class ${fx.a.grade ?? "?"}`, worth: KILL_PLATE_WORTH, from: "Head Office", docket: `Taken from HEAD OFFICE ${mk.lineId} at its own claim, ${ctx.when()}.` });
        }
        ctx.enter("Saw off a Head Office claim", crewLabel(ctx, mk.crewId), { place: "lines" });
      } else if (companyWon) mk.outcome = `Head Office's unit won its claim on Line ${mk.lineId}. The reward on ${crewLabel(ctx, mk.crewId)}'s lines is doubled to ${MARK2_REWARD * 2} cr.`;
      else mk.outcome = `Head Office's claim on Line ${mk.lineId} was drawn. Nothing changes.`;
      hooter(ctx, mk.outcome, "Head Office, second mark", "lines");
    }
    if (shift >= mk.until) { mk.state = "done"; if (!mk.outcome) mk.outcome = "The reward was withdrawn unclaimed."; ctx.notice(`Head Office withdraws its reward on ${crewLabel(ctx, mk.crewId)}'s lines.`, { cause: "Head Office, second mark", place: "lines", kind: "board" }); }
  } else if (shift >= mk.until) { mk.state = "done"; if (!mk.outcome) mk.outcome = "The advance party has marched on."; }
}

/** Head Office's file on the town: three marks over the era, one at a time, each announced ahead and aimed at the leading crew. */
export function checkHeadOffice(ctx: Ctx, s: KnockonState): void {
  const shift = now(ctx), marks = s.head.marks;
  marks.forEach((mk, i) => {
    if (mk.state === "announced" && shift >= mk.landsAt) landMark(ctx, s, i);
    else if (mk.state === "live") runMark(ctx, s, i);
  });
  if (marks.some((m) => m.state === "announced" || m.state === "live")) return;
  const i = marks.findIndex((m) => m.state === "pending");
  if (i < 0 || s.head.file < MARK_AT[i]! || shift < MARK_FROM[i]!) return;
  if (i === 2 && !s.head.shuttersOpened) return; // shut shutters: the file cannot reach its third mark
  if (i < 2 && !leadingCrew(ctx)) return; // nobody to aim at yet
  announceMark(ctx, s, i);
}
/** The reward of the second mark, when a line is taken from the crew it is aimed at. */
function markReward(ctx: Ctx, s: KnockonState, p: { crewId?: string; fromCrewId?: string | null; who?: string; lineId?: string }): void {
  const mk = s.head.marks[1]!;
  if (mk.state !== "live" || !p.fromCrewId || p.fromCrewId !== mk.crewId || !p.crewId || p.crewId === mk.crewId || !ctx.crew(p.crewId)) return;
  const doubled = mk.outcome.includes("doubled"), reward = MARK2_REWARD * (doubled ? 2 : 1);
  // The reward is the resident's whose claim took the line, into their own purse: a crew-mate's win pays nobody else.
  const who = String(p.who ?? ""), payee = isYou(ctx, who) ? "you" : ctx.resident(who) && crewOf(ctx, who) === p.crewId ? who : "";
  if (payee) ctx.credit(payee, reward, "Head Office reward");
  hooter(ctx, `${crewLabel(ctx, p.crewId)} took Line ${p.lineId ?? ""} from ${crewLabel(ctx, mk.crewId)}${payee ? `, and ${payee === "you" ? "you collect" : `${nameOf(ctx, payee)} collects`} Head Office's reward: ${reward} cr` : `. Head Office's reward of ${reward} cr goes to whoever filed the claim`}.`, "Head Office, second mark", "lines");
}

/* ------------------------------------------------------------------ old hands and the era card */

/** The old hands and their hatches. The Deep opens the hatch and sets what it does; this is its row on the board. */
const HATCHES: Record<string, { name: string; place: PlaceId; what: string }> = {
  lampman: { name: "LAMPMAN No. 3", place: "deep", what: "The lamp room is open: every resident's lamp sees one spot farther, in the Deep and in the Offices." },
  checkweigher: { name: "CHECKWEIGHER", place: "deep", what: "The weigh office is open: salvage is weighed true, a tenth more at the pit top." },
  urn: { name: "THE URN", place: "deep", what: "The pit-top canteen is open: the ride down costs 3 charge less." },
  tallyclerk: { name: "TALLY CLERK", place: "town", what: "The Register's desk is open: it keeps a page for every resident." },
  signwriter: { name: "THE SIGNWRITER", place: "town", what: "The paint shop is open: a resident who was first somewhere names it." },
  gaugeman: { name: "THE GAUGEMAN", place: "deep", what: "The tide office is open: the tide table is corrected, low water one shift more in three on Levels 4 to 6." },
  dialler: { name: "THE DIALLER", place: "deep", what: "The survey office is open: it keeps a plan of the Old Workings, and what a descent charts there stays charted." },
};
/** An old hand's job closed: its hatch stands open for a week, with the name of whoever brought it up over the door. */
function onOldHand(ctx: Ctx, p: { who?: string; id?: string }): void {
  const s = S(ctx), who = String(p.who ?? ""), id = String(p.id ?? "");
  if (!id) return;
  // A hatch not on the list still reads as a hatch and what it does, never the one sentence twice (the board splits at the colon).
  const def = HATCHES[id] ?? { name: id.toUpperCase(), place: "deep" as PlaceId, what: `${possessive(id.toUpperCase())} hatch is open: what it does is posted at the pit top.` };
  dropEffects(ctx, s, (e) => e.group === `hatch:${id}`);
  addEffect(ctx, s, { what: def.what, place: def.place, cause: `${def.name} was brought up by ${whoOf(ctx, who)}`, by: who, until: now(ctx) + SHIFTS_PER_WEEK, group: `hatch:${id}` });
}

export interface History { held: MainId | null; shuttersWeeks: number; givenUp: number[] }

/** Draw the era card and put the Company's settings in force. */
export function startEra(ctx: Ctx, s: KnockonState, hist: History | null): void {
  s.started = true;
  const rnd = ctx.rng(`knockon.card.${s.era}`);
  const third = hist?.held ?? MAIN_IDS[Math.floor(rnd() * MAIN_IDS.length)]!;
  const extra = MAINS[third].settings.find((x) => x.third)!;
  s.mains[third].third = true;
  s.card.push({
    id: "third", place: ID,
    text: hist?.held ? `The town held ${lower(MAINS[third].name)} away from the Company for most of last era. ${verb(third) === "is" ? "It has" : "They have"} come back with a third setting, which the town has not seen: ${extra.label}.`
      : `${MAINS[third].name} ${verb(third) === "is" ? "has" : "have"} a third setting this era, which the town has not seen: ${extra.label}.`,
  });
  const card = (id: string, text: string, level: number, value: number) => {
    s.card.push({ id, text, place: "deep" });
    addEffect(ctx, s, { what: text, place: "deep", cause: "The era card, drawn at the Audit", until: -1, mods: [[`${MOD.deepClass}.L${level}`, value]], group: `card:${id}` });
  };
  const roll = rnd();
  if (hist && hist.shuttersWeeks >= 4) card("seam", "The shutters stood open for four weeks or more last era. No. 4 Seam has spread a level upward: inhabitants of Level 11 stand a class higher.", 11, 1);
  else if (hist && hist.givenUp.length) card("relief", `The Company has sent a relief to Level ${hist.givenUp[0]}, which it gave up last era. Its inhabitants stand a class higher.`, hist.givenUp[0]!, 1);
  else if (roll < 0.5) card("seam", "No. 4 Seam has spread a level upward: inhabitants of Level 11 stand a class higher.", 11, 1);
  else { const level = 1 + Math.floor(roll * 6) % 3; card("unmanned", `The Company did not man Level ${level} after the last Audit. Its inhabitants stand a class lower.`, level, -1); }
  for (const id of MAIN_IDS) applyMain(ctx, s, id);
  ctx.notice(`The era card for Era ${s.era}. ${s.card.map((c) => c.text).join(" ")}`, { cause: "The Company", place: ID, kind: "board" });
}

/** The Audit: clear the era's effects and strays, remember what the town did, and draw the next card. */
export function onAudit(ctx: Ctx): void {
  const s = S(ctx);
  const held = MAIN_IDS.filter((id) => s.mains[id].weeksAway >= 5).sort((a, b) => s.mains[b].weeksAway - s.mains[a].weeksAway)[0] ?? null;
  const hist: History = {
    held, shuttersWeeks: s.mains.shutters.weeksAway,
    givenUp: s.effects.filter((e) => /^count:inset\.\d+:half$/.test(e.group)).map((e) => Number(e.group.split(".")[1]!.split(":")[0])),
  };
  dropEffects(ctx, s, () => true);
  ctx.state.strays = [];
  Object.assign(s, freshState(ctx.state.clock.era + 1));
  startEra(ctx, s, hist);
}

/* ------------------------------------------------------------------ wiring */

export function subscribe(ctx: Ctx): void {
  const s0 = S(ctx);
  if (!s0.started) startEra(ctx, s0, null);

  ctx.on(EV.audit, () => onAudit(ctx));
  ctx.on(EV.monday, () => resolveMonday(ctx, S(ctx)));
  ctx.on(EV.countCrossed, (p) => onCount(ctx, p ?? {}));

  ctx.on(EV.inset, (p) => {
    const s = S(ctx), who = String(p?.who ?? ""), level = Number(p?.level);
    if (!who || !(level >= 1)) return;
    ctx.count(DEED.inset(level), who);
    const main = mainOfLevel(level);
    if (main) unlockMain(ctx, s, main, who, `${whoOf(ctx, who)} threw the inset on Level ${level}.`);
    if (isYou(ctx, who)) payFirst(ctx, "inset", level);
  });
  ctx.on(EV.horizon, (p) => { if (isYou(ctx, p?.who)) payFirst(ctx, "horizon", Number(p?.horizon) || 1); });
  ctx.on(EV.official, (p) => {
    const s = S(ctx), who = String(p?.who ?? ""), level = Number(p?.level);
    if (!who || !(level >= 1)) return;
    // The Deep prints its officials' names in capitals on the plan ("THE OVERMAN"); in running text he is "the Overman".
    const name = String(p?.name ?? "").replace(/^THE /, "the ").replace(/\b([A-Z])([A-Z']+)\b/g, (_, a: string, b: string) => a + b.toLowerCase());
    if (name) s.names[DEED.official(level)] = name;
    s.head.file += FILE_POINTS.official;
    ctx.count(DEED.official(level), who);
    if (isYou(ctx, who)) payFirst(ctx, "official", level, name);
  });
  ctx.on(EV.boss, (p) => {
    const s = S(ctx), who = String(p?.who ?? ""), h = Number(p?.horizon);
    if (!who || !(h >= 1)) return;
    if (p?.name) s.names[DEED.boss(h)] = String(p.name);
    s.head.file += FILE_POINTS.boss;
    ctx.count(DEED.boss(h), who);
    const main = mainOfHorizon(h);
    if (main) unlockMain(ctx, s, main, who, `${whoOf(ctx, who)} beat ${p?.name ?? "the post"} of ${HORIZONS[h - 1] ?? "the horizon"}, and the main's house is open.`);
    if (isYou(ctx, who)) payFirst(ctx, "boss", h, String(p?.name ?? ""));
  });
  ctx.on(EV.strongroom, (p) => {
    const s = S(ctx), who = String(p?.who ?? ""), dept = String(p?.dept ?? "");
    if (!who || !dept) return;
    s.head.file += FILE_POINTS.strongroom;
    ctx.count(DEED.strongroom(dept), who);
    if (isYou(ctx, who)) payFirst(ctx, "strongroom", dept);
  });
  ctx.on(EV.lineTaken, (p) => {
    const s = S(ctx), line = ctx.state.lines.find((l) => l.id === p?.lineId), crewId = String(p?.crewId ?? "");
    s.head.file += p?.fromCrewId ? FILE_POINTS.lineFromCrew : FILE_POINTS.lineFromCompany;
    if (line && crewId && !p?.fromCrewId) gangerBelow(ctx, s, line, crewId);
    markReward(ctx, s, p ?? {});
    if (isYou(ctx, p?.who)) payFirst(ctx, "line"); else payUnderstudyFirst(ctx, String(p?.who ?? ""), "line");
  });
  ctx.on(EV.runSold, (p) => { if (isYou(ctx, p?.who)) payFirst(ctx, "run"); else payUnderstudyFirst(ctx, String(p?.who ?? ""), "run"); });
  ctx.on(EV.placed, (p) => { if (isYou(ctx, p?.who)) payFirst(ctx, "wall"); else payUnderstudyFirst(ctx, String(p?.who ?? ""), "wall"); });
  ctx.on(EV.oldHand, (p) => onOldHand(ctx, p ?? {}));
  ctx.on(EV.strayWoken, (p) => onStrayWoken(ctx, p ?? {}));
  ctx.on(EV.strayCleared, (p) => onStrayCleared(ctx, p ?? {}));
  ctx.on(EV.mainThrown, (p) => { throwMain(ctx, p ?? {}); });
  ctx.on(EV.memo, (p) => { if (p?.kind === "mainsOrder") mainsOrder(ctx, p); });
}

export function onWhistle(ctx: Ctx): void {
  const s = S(ctx);
  if (!s.started) startEra(ctx, s, null);
  if (s.era !== ctx.state.clock.era) { s.era = ctx.state.clock.era; }
  pruneEffects(ctx, s);
  expireMains(ctx, s);
  simulateTurns(ctx, s);
  walkStrays(ctx, s);
  // On Mondays the Company reads who holds what and adds it to the file.
  if (now(ctx) % SHIFTS_PER_WEEK === 0) s.head.file += FILE_POINTS.mondayPerLine * ctx.state.lines.filter((l) => l.holder).length;
  checkHeadOffice(ctx, s);
}

/* ------------------------------------------------------------------ rows for the screen, the docket and the badge */

export interface LiveRow { what: string; place: PlaceId; cause: string; until: string; fresh: boolean; group: string; /** Stands until the Audit. */ era: boolean }
const PLACE_ORDER: PlaceId[] = ["trade", "lines", "town", "offices", "deep", "knockon"];
/** Every effect in force: what, on which place, caused by whom, until when. */
export function liveRows(ctx: Ctx): LiveRow[] {
  const s = S(ctx), shift = now(ctx), st = ctx.state;
  const rows: LiveRow[] = s.effects.map((e) => ({
    what: e.what, place: e.place, cause: e.cause, group: e.group, fresh: shift - e.from <= 1 && e.from > 0,
    until: e.until >= 0 ? whenShort(ctx, e.until) : e.untilNote || "the Audit", era: e.until < 0 && !e.untilNote,
  }));
  for (const y of st.strays) {
    if (y.level !== 0 || !y.lineId) continue;
    const note = s.strays[y.name], line = st.lines.find((l) => l.id === y.lineId);
    rows.push({
      what: `${y.name} takes half of what Line ${y.lineId} makes${line?.holder ? ` (held by ${crewLabel(ctx, line.holder)})` : ""}.`, place: "lines", group: `stray:${y.name}`,
      cause: note?.party ? `Head Office, first mark, against ${crewLabel(ctx, y.wokenBy)}` : note?.who ? `Woken in the Deep by ${whoOf(ctx, note.who)}` : y.wokenBy ? `It followed ${crewLabel(ctx, y.wokenBy)} up` : "It walked by itself, the shutters being open",
      until: note?.party && note.recallAt >= 0 ? whenShort(ctx, note.recallAt) : "a crew clears it", fresh: !!note && shift - note.dennedAt <= 1, era: false,
    });
  }
  const mk = s.head.marks[1]!;
  if (mk.state === "live") rows.push({ what: `The Company pays ${mk.outcome.includes("doubled") ? MARK2_REWARD * 2 : MARK2_REWARD} cr for any line taken from ${crewLabel(ctx, mk.crewId)}.`, place: "lines", group: "mark:2", cause: `Head Office, second mark: ${crewLabel(ctx, mk.crewId)} holds the most lines`, until: whenShort(ctx, mk.until), fresh: false, era: false });
  return rows.sort((a, b) => PLACE_ORDER.indexOf(a.place) - PLACE_ORDER.indexOf(b.place));
}

/** How a main stands, in the words of the mock: setting, who set it, and what the town last voted. */
export function mainStanding(ctx: Ctx, id: MainId): { setting: string; how: string; voted: string } {
  const s = S(ctx), m = s.mains[id], set = settingDef(id, effective(m)) ?? companySetting(id), voted = settingDef(id, m.voted)!.label;
  if (m.thrown) return { setting: set.label, how: `Thrown by hand by ${whoOf(ctx, m.thrown.by)} at ${whenShort(ctx, m.thrown.at)}, until ${whenShort(ctx, m.thrown.until)}.`, voted };
  if (m.order) return { setting: set.label, how: `Held by a mains order stamped by ${whoOf(ctx, m.order.by)}, until ${whenShort(ctx, m.order.until)}.`, voted };
  if (!m.unlocked) return { setting: set.label, how: `With the Company. Opens to the town's vote when any resident throws the inset on Level ${MAINS[id].level}.`, voted };
  const how = m.votedHow.startsWith("the Company") ? "Still at the Company's setting: no count has been taken." : `Set by ${m.votedHow}.`;
  return { setting: set.label, how: `${how} Opened to the town by ${whoOf(ctx, m.unlockedBy)}.`, voted };
}

/** "sol, dot and 4 others", or "nobody". */
function namesOf(ctx: Ctx, ids: string[], show = 3): string {
  if (!ids.length) return "nobody";
  const names = ids.slice(0, show).map((id) => nameOf(ctx, id)), more = ids.length - names.length;
  if (more > 0) return `${names.join(", ")} and ${more} ${more === 1 ? "other" : "others"}`;
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]!;
}
export interface Waiting {
  /** "The stores conveyor opens to the town's vote when the Level 3 inset is thrown. Thrown so far by: nobody." */
  opens: string;
  /** The insets above it, and who has thrown each. */
  above: { level: number; names: string; n: number }[];
  /** "Level 1 by sol and dot. Level 2 by nobody." */
  aboveText: string;
}
/** While no main is open to the town: what opens the first, and who has thrown which inset on the way to it. Null once one is open. */
export function waiting(ctx: Ctx): Waiting | null {
  const s = S(ctx);
  if (MAIN_IDS.some((id) => s.mains[id].unlocked)) return null;
  const first = [...MAIN_IDS].sort((a, b) => MAINS[a].level - MAINS[b].level)[0]!, level = MAINS[first].level;
  const by = (l: number) => ctx.state.counts?.[DEED.inset(l)] ?? [];
  const above = Array.from({ length: level - 1 }, (_, i) => ({ level: i + 1, names: namesOf(ctx, by(i + 1)), n: by(i + 1).length }));
  return {
    opens: `${MAINS[first].name} ${verb(first) === "is" ? "opens" : "open"} to the town's vote when the Level ${level} inset is thrown. Thrown so far by: ${namesOf(ctx, by(level))}.`,
    above, aboveText: above.map((a) => `Level ${a.level} by ${a.names}.`).join(" "),
  };
}

/** Where a Head Office mark stands, in a sentence. */
export function markText(ctx: Ctx, i: number): string {
  const s = S(ctx), mk = s.head.marks[i]!, at = MARK_AT[i]!;
  if (mk.state === "pending") {
    if (i === 2 && !s.head.shuttersOpened) return `Not reached. The file cannot reach its third mark while the shutters on No. 4 Seam have stayed shut all era.`;
    if (s.head.file < at) return `Not reached. The file stands at ${s.head.file}; this mark is at ${at}.`;
    if (now(ctx) < MARK_FROM[i]!) return `Reached on the file. Head Office does not answer it before ${whenShort(ctx, MARK_FROM[i]!)}.`;
    return "Reached. Head Office answers one mark at a time; this one is next.";
  }
  const aim = mk.crewId ? crewLabel(ctx, mk.crewId) : "";
  if (mk.state === "announced") return `Announced ${whenShort(ctx, mk.announcedAt)}. Lands ${whenShort(ctx, mk.landsAt)}${aim ? `, aimed at ${aim}, which holds the most lines` : ""}.`;
  if (mk.state === "done") return `Closed. ${mk.outcome}`;
  if (i === 0) {
    const y = ctx.state.strays.find((x) => x.name === PARTY_NAME);
    if (!y) return `Inspector's party bound for ${aim}.`;
    return y.level > 0 ? `Inspector's party at Level ${y.level}, bound for ${aim}'s lines. It carries ${hoardText(y)}, sealed.`
      : `Inspector's party sits beside Line ${y.lineId ?? "?"} until ${whenShort(ctx, mk.until)}. It holds ${hoardText(y)}.`;
  }
  if (i === 1) return `In force until ${whenShort(ctx, mk.until)}, aimed at ${aim}. ${mk.outcome || (mk.fixtureId ? `The Company's own claim on Line ${mk.lineId} is on the calendar.` : "")}`;
  return `In force until ${whenShort(ctx, mk.until)}. ${mk.outcome}`;
}

/** The screen in a dozen lines, laid out as the book's mock. */
export function digest(ctx: Ctx): string[] {
  const s = S(ctx), out: string[] = [], pad = (k: string) => k.padEnd(13);
  let label = "MAINS";
  const company: string[] = [];
  for (const id of MAIN_IDS) {
    const m = s.mains[id], short = MAINS[id].short, st = mainStanding(ctx, id);
    if (!m.unlocked && !m.thrown && !m.order) { company.push(short.toLowerCase()); continue; }
    const vote = m.unlocked ? `Vote for Monday: ${Object.values(tally(s, id)).some((n) => n > 0) ? tallyText(s, id) : "nobody has given a say yet"}.` : "";
    if (m.thrown) {
      out.push(`${pad(label)}${short}: thrown ${st.setting} by ${nameOf(ctx, m.thrown.by)} at ${whenShort(ctx, m.thrown.at)}, until ${whenShort(ctx, m.thrown.until)}.`);
      out.push(`${pad("")}${" ".repeat(short.length + 2)}Voted setting: ${st.voted}. ${vote}`);
    } else if (m.order) {
      out.push(`${pad(label)}${short}: held ${st.setting} by a mains order (${nameOf(ctx, m.order.by)}) until ${whenShort(ctx, m.order.until)}.`);
      out.push(`${pad("")}${" ".repeat(short.length + 2)}Voted setting: ${st.voted}. ${vote}`);
    } else out.push(`${pad(label)}${short}: ${st.setting}. ${vote}`);
    label = "";
  }
  if (company.length) out.push(`${pad(label)}${cap(company.length > 1 ? `${company.slice(0, -1).join(", ")} and ${company[company.length - 1]}` : company[0]!)}: with the Company.`);
  const wait = waiting(ctx);
  if (wait) out.push(`${pad("")}${wait.opens}`);
  // The counts, the hatches and Head Office's file are not on the board's face (keeper three, R6: the hooter tells each
  // when it happens). They are on the screen behind closed rows, and `digestFolded` keeps their lines for a check.
  const abroad = strayRows(ctx).filter((y) => !y.party);
  abroad.forEach((y, i) => out.push(`${pad(i ? "" : "ABROAD")}${y.name}, Class ${y.grade} stray. ${y.woke}. ${y.where.split(". ")[0]!.replace(/\.$/, "")}.`));
  return out.flatMap((line) => wrap(line, 116, 13));
}
/** The lines the board's face no longer carries: the counts, the hatches open, Head Office's file, the era card. */
export function digestFolded(ctx: Ctx): string[] {
  const s = S(ctx), out: string[] = [], pad = (k: string) => k.padEnd(13);
  const counts = countRows(ctx).filter((c) => c.n > 0).map((c) => c.next ? `${c.label}: ${c.n} of ${c.next.need} for ${c.next.share === "tenth" ? "a tenth" : "half"} of the town.` : `${c.label}: closed at ${c.n}.`);
  counts.slice(0, 6).forEach((c, i) => out.push(`${pad(i ? "" : "COUNTS")}${c}`));
  const hatches = hatchRows(ctx).map((x) => `${x.name}, open to ${x.until} (brought up by ${x.by})`);
  if (hatches.length) out.push(`${pad("HATCHES")}${hatches.join(". ")}.`);
  const live = s.head.marks.findIndex((m) => m.state === "announced" || m.state === "live");
  const done = s.head.marks.filter((m) => m.state === "done").length;
  out.push(`${pad("HEAD OFFICE")}${live >= 0 ? `${["First", "Second", "Third"][live]} mark. ${markText(ctx, live)}` : `File at ${s.head.file}. ${done} of 3 marks answered; the next is at ${MARK_AT[Math.min(2, done)]}.`}`);
  s.card.forEach((c, i) => out.push(`${pad(i ? "" : "ERA CARD")}${c.text}`));
  return out.flatMap((line) => wrap(line, 116, 13));
}
/** The old hands' hatches open in town, from the ledger. */
export function hatchRows(ctx: Ctx): { name: string; until: string; by: string; what: string }[] {
  return S(ctx).effects.filter((e) => e.group.startsWith("hatch:")).map((e) => ({ name: e.what.split(":")[0]!.replace(/ is open$/, ""), until: whenShort(ctx, e.until), by: nameOf(ctx, e.by), what: e.what }));
}
/** Break a line of the digest at a word, with the continuation under the text and not under the label. */
function wrap(line: string, width: number, indent: number): string[] {
  if (line.length <= width) return [line];
  const body = line.slice(indent), lead = body.length - body.trimStart().length, gap = " ".repeat(indent + lead);
  const out: string[] = [];
  let cur = line.slice(0, indent + lead), empty = true;
  for (const w of body.trimStart().split(" ")) {
    if (!empty && cur.length + 1 + w.length > width) { out.push(cur); cur = gap; empty = true; }
    cur += (empty ? "" : " ") + w;
    empty = false;
  }
  out.push(cur);
  return out;
}

export function docket(ctx: Ctx): DocketLine[] {
  const s = S(ctx), st = ctx.state, mine = st.player.crewId, out: DocketLine[] = [];
  for (const y of st.strays) {
    const line = st.lines.find((l) => l.id === y.lineId), party = !!s.strays[y.name]?.party;
    if (y.level === 0 && line?.holder === mine) {
      out.push({ span: "tonight", mark: true, text: `${y.name}${party ? "" : `, Class ${y.grade} stray,`} sits beside your crew's Line ${y.lineId} and takes half of what it makes.`, pay: `Clear it: ${y.bounty} cr and the ${hoardCount(y)} crates it holds`, go: { place: "lines" } });
    } else if (y.level > 0 && y.wokenBy === mine) {
      out.push({ span: "week", mark: y.level <= 3, text: `${y.name}${party ? "" : `, Class ${y.grade} stray,`} is on Level ${y.level}, walking up toward your crew's lines. ${y.level} ${y.level === 1 ? "shift" : "shifts"} away.`, pay: `Stop it below: ${y.bounty} cr${hoardCount(y) ? ` and ${hoardCount(y)} crates` : ""}`, go: { place: "deep" } });
    }
  }
  s.head.marks.forEach((mk, i) => {
    if (mk.state === "announced" && (mk.crewId === mine || i === 2)) out.push({ span: "week", mark: true, text: `Head Office: ${MARK_NAMES[i]!.toLowerCase()} lands ${whenShort(ctx, mk.landsAt)}${i < 2 ? ", aimed at your crew" : ""}.`, pay: MARK_WIN[i], go: { place: ID, sub: "head" } });
  });
  const open = MAIN_IDS.filter((id) => s.mains[id].unlocked);
  if (open.length && canTurn(ctx).ok) {
    // The closest count is the one a single turn is most likely to settle.
    const margin = (id: MainId) => { const t = sorted(tally(s, id)); return (t[0]?.[1] ?? 0) - (t[1]?.[1] ?? 0); };
    const id = [...open].sort((a, b) => margin(a) - margin(b))[0]!;
    const t = sorted(tally(s, id)).map(([k, n]) => `${n} for ${settingDef(id, k)!.label}`).join(", ");
    const day = ctx.day();
    out.push({
      span: "week", mark: day >= 5 || margin(id) <= 1,
      text: `${MAINS[id].short}: ${t}. Give your say on ${lower(MAINS[id].name)}${open.length > 1 ? ` or another of the ${open.length} mains open` : ""}: it is not given yet this week. The count closes Sunday 22.00.`,
      pay: `A say in Monday's setting for the whole town. Your say given in ${s.ambition.weeks} of 6 weeks, ${s.ambition.won} of 3 on the winning side.`,
      go: { place: ID, sub: "mains" },
    });
  }
  let near = 0;
  for (const c of countRows(ctx)) {
    if (!c.next || c.you || c.n === 0 || near >= 2) continue;
    const short = c.next.need - c.n;
    if (short < 1 || short > 2) continue;
    near++;
    const own = FIRSTS.find((f) => f.id === parseDeed(c.deed).kind);
    out.push({ span: "week", mark: short === 1, text: `${c.label}: ${c.n} of ${c.next.need}. ${short === 1 ? "One more resident" : "Two more residents"} and ${c.next.brings}.`, pay: own ? `for your own first, ${own.pays}` : "the change, for the whole town", go: { place: c.place } });
  }
  return out.slice(0, 6);
}

export function badge(ctx: Ctx): string | undefined {
  const s = S(ctx), st = ctx.state;
  const stray = st.strays.some((y) => y.level === 0 && st.lines.find((l) => l.id === y.lineId)?.holder === st.player.crewId);
  if (stray) return "stray";
  if (MAIN_IDS.some((id) => s.mains[id].unlocked) && canTurn(ctx).ok) return "say";
  return undefined;
}

/* ------------------------------------------------------------------ #knockon/demo */

/** A mid-era state for a screenshot: two mains open with counts running, live effects, two strays and a Head Office mark. */
export function setupDemo(ctx: Ctx): void {
  const s = S(ctx), st = ctx.state;
  if (s.demo) return;
  s.demo = true;
  const others = st.residents.filter((r) => !r.isPlayer);
  const pick = (i: number) => others[i % others.length]!;
  const a = pick(5), b = pick(8), c = pick(11), mate = st.residents.find((r) => !r.isPlayer && r.crewId === st.player.crewId) ?? pick(0);
  // The demo needs crews holding lines; if the yard has not got that far, put two crews on three lines.
  if (st.lines.filter((l) => l.holder).length < 2) {
    const free = st.lines.filter((l) => !l.holder);
    if (free[0]) { free[0].holder = a.crewId; free[0].heldSince = Math.max(0, now(ctx) - 30); }
    if (free[1]) { free[1].holder = a.crewId; free[1].heldSince = Math.max(0, now(ctx) - 12); }
    if (free[2]) { free[2].holder = st.player.crewId; free[2].heldSince = Math.max(0, now(ctx) - 6); }
  }
  // Last week: the conveyor was opened and the town sent it to the gate.
  ctx.emit(EV.inset, { who: a.id, level: 3 });
  const rnd = ctx.rng("knockon.demo");
  for (const r of others.slice(0, 14)) s.turns[r.id] = { main: "conveyor", setting: r.habit === "hauler" || rnd() < 0.25 ? "lines" : "gate" };
  resolveMonday(ctx, s);
  // This week: two more residents at the Level 3 inset (a tenth of the town), the pumps opened, an official beaten, a strongroom opened.
  ctx.emit(EV.inset, { who: b.id, level: 3 });
  ctx.emit(EV.inset, { who: c.id, level: 3 });
  ctx.emit(EV.inset, { who: mate.id, level: 4 });
  ctx.emit(EV.inset, { who: b.id, level: 6 });
  ctx.emit(EV.official, { who: c.id, level: 6, name: "THE OVERMAN" });
  ctx.emit(EV.strongroom, { who: c.id, dept: "Wages" });
  for (const r of others.slice(0, 13)) { const t = chooseTurn(s, r, rnd); if (t) s.turns[r.id] = t; }
  ctx.emit(EV.mainThrown, { who: a.id, main: "pumps", setting: "levels" });
  // One stray climbing and one denned beside the player's crew's line.
  st.strays.push({ name: "LAST ORDERS", kind: "hammer", grade: "F", wokenBy: a.crewId, level: 4, hoard: {}, bounty: 0 });
  ctx.emit(EV.strayWoken, { who: a.id, name: "LAST ORDERS", classLetter: "F", crewId: a.crewId });
  st.strays.push({ name: "SHORT WEIGHT", kind: "grabber", grade: "D", wokenBy: st.player.crewId, level: 1, hoard: {}, bounty: 0 });
  ctx.emit(EV.strayWoken, { who: mate.id, name: "SHORT WEIGHT", classLetter: "D", crewId: st.player.crewId });
  for (const n of ["LAST ORDERS", "SHORT WEIGHT"]) s.strays[n]!.wokenAt = now(ctx) - 1;
  walkStrays(ctx, s);
  const denned = st.strays.find((y) => y.name === "SHORT WEIGHT");
  if (denned) { denned.hoard = { plate: 9, cells: 5 }; denned.bounty += 3 * BOUNTY.denned; }
  // Head Office's first mark, already landed and on its way up.
  s.head.file = Math.max(s.head.file, MARK_AT[0]! + 1);
  const mk = s.head.marks[0]!;
  if (mk.state === "pending" && leadingCrew(ctx) && !s.head.marks.some((m) => m.state === "announced" || m.state === "live")) announceMark(ctx, s, 0);
  if (mk.state === "announced") { mk.landsAt = now(ctx); landMark(ctx, s, 0); }
  const party = st.strays.find((y) => y.name === PARTY_NAME);
  if (party) { party.level = 9; s.strays[PARTY_NAME]!.wokenAt = now(ctx) - 3; }
}
