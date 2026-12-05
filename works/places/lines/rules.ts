/**
 * The yard's rules: lines, claims, weekly hearings, Company counter-claims, the bench and strays at the lines.
 * DOM-free. Everything here runs headless under Node.
 */
import { EV, MOD } from "../../core/keys";
import { GOOD_LABEL, GOODS, SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, type Ctx, type DocketLine, type Fixture, type Good, type Stray, type WorksLine } from "../../core/types";
import { DAYS, WHISTLES, hashStr } from "../../core/world";
import { CLASSES, type ClassLetter, type Fighter, type FightResult, type Kind } from "../../engine/api";
import { fit as fitEngine, legalBuild } from "../../engine/bench";

export const ID = "lines";
/** Charge to file a sealed claim. */
export const CLAIM_CHARGE = 12;
/** Credits to file a sealed claim: the Company's transfer fee. It goes back with the charge if the claim falls void. */
export const CLAIM_FEE = 300;
/** Charge for a practice bout at the bench. */
export const PRACTICE_CHARGE = 3;
/** Charge to fight a stray denned at a line. */
export const STRAY_CHARGE = 9;
/** The docket for a hearing closes this many shifts before its whistle; entries are sealed then. */
export const CLOSE = 3;
/** Most claims heard at one hearing (each its own duel against the holder). */
export const MAX_CLAIMS = 4;
export const SHED_BRASS = 8;
export const REENTRY_BRASS = 3;
export const SCOUT_TAPE = 1;
/** {who, lineId, hearing} the player filed a sealed claim. Goals ticks its Induction row on it; the Tote prices the new hearing. */
export const EV_CLAIM = "lines.filed";
/** Chance a hearing fought with a flame lance leaves the line alight, and the shifts it then makes half. */
export const FIRE_CHANCE = 0.3;
export const FIRE_SHIFTS = 2;

export type Machine = "bench" | "shed";

export interface Claim {
  id: string;
  lineId: string;
  /** Crew id, or "company" for a counter-claim. */
  crewId: string;
  /** Resident id of whoever filed ("you" for the player), or "company". */
  who: string;
  /** The player's named machine. */
  machine?: Machine;
  /** A Company counter-claim's class. */
  grade?: ClassLetter;
  hearing: number;
  filed: number;
  fixtureId?: string;
  /** Charge the player paid, refunded if the claim falls void. */
  paid?: number;
  /** Credits the player paid as the transfer fee, refunded with the charge. */
  fee?: number;
}

/** One settled duel, kept for the board (results and replays). */
export interface Bout {
  id: string;
  lineId: string;
  shift: number;
  era: number;
  a: Fighter;
  b: Fighter;
  seed: number;
  aCrew: string;
  bCrew: string;
  winner: "a" | "b" | null;
  seconds: number;
  reason: string;
  /** The claimant won and took the line (fastest winner). */
  took: boolean;
  yours: boolean;
  kind: "hearing" | "practice" | "stray";
}

export interface Slice {
  claims: Claim[];
  board: Bout[];
  /** Simulated crews' keeper machines, by crew id. */
  keepers: Record<string, { name: string; kind: Kind }>;
  /** Cached win chances, by pair key. */
  form: Record<string, number>;
  shed: { name: string; kind: Kind } | null;
  keeperIs: Machine;
  reentry: number;
  /** Line id: hearing shift a scouting report was bought for. */
  scouted: Record<string, number>;
  /** Highest class index each machine has beaten (-1 none). */
  cert: Record<Machine, number>;
  bouts: number;
  /** Company counter-claim decided for line id at hearing shift. */
  counter: Record<string, number>;
  stats: { filed: number; won: number; lost: number; defended: number; fell: number };
  /** Lines alight, by line id: when it caught, when it is out, what lit it, and whether it has had its chance to spread. */
  fires?: Record<string, { from: number; until: number; by: string; spread: boolean }>;
  /** The Audit: which of your machines you have stood for a Company claim, by the claim's fixture id. */
  stands?: Record<string, Machine>;
  /** The era in which claims between crews were struck off for the Audit. */
  oneSide?: number;
  demo?: boolean;
  graded?: boolean;
}

export const KIND_NOTE: Record<Kind, string> = {
  saw: "A blade on an arm. Steady damage in contact, and it throws both machines about. A sound first machine.",
  hammer: "One heavy blow and a stun, then a long wind-up before the next. Best against a machine already pinned.",
  grabber: "Jaws that take hold, crush and drag. Wins by hauling the other machine to the pit.",
  flipper: "A pneumatic plate. Little damage of its own; the landing and the walls do the work. Long recharge.",
  spinner: "A whole-body spinner. Hits hardest on first contact and is unsteady after it.",
  torch: "A flame lance. Burns from a distance and keeps burning. Poor at close quarters.",
  ram: "A wedge on a heavy chassis. Pushes the other machine about and pins it to the wall.",
};

const KEEPER_NAMES = ["BACK SCRATCHER", "SLOW KETTLE", "LANTERN JAW", "NIGHT SOIL", "OLD RELIABLE", "TALLY MAN", "FOUR BY TWO", "GREASE MONKEY", "BRASS NECK", "TIDE MARK"];

export function slice(ctx: Ctx): Slice {
  const s = ctx.place<Slice>(ID, () => newSlice(ctx));
  // Older saves or a stub slice: fill what is missing.
  s.claims ??= []; s.board ??= []; s.keepers ??= {}; s.form ??= {}; s.shed ??= null; s.keeperIs ??= "bench";
  s.reentry ??= 0; s.scouted ??= {}; s.cert ??= { bench: -1, shed: -1 }; s.bouts ??= 0; s.counter ??= {};
  s.stats ??= { filed: 0, won: 0, lost: 0, defended: 0, fell: 0 };
  if (!Object.keys(s.keepers).length) s.keepers = newKeepers(ctx);
  if (!s.graded) { s.graded = true; regrade(ctx); }
  return s;
}
/**
 * Gangs by distance from the yard, as the book has them: A and B near the yard, C and D at a district's edge, E to G
 * further out, and one H on the far side, so some lines are plainly beyond a stock machine. Run once per town.
 */
function regrade(ctx: Ctx): void {
  const districts = [...new Set(ctx.state.lines.map((l) => l.district))];
  ctx.state.lines.forEach((l) => {
    const di = districts.indexOf(l.district), li = Math.max(0, ["A", "B", "C"].indexOf(l.id.split("-")[1] ?? "A"));
    l.gang.grade = CLASSES[Math.min(7, Math.round(di * 1.67) + li)];
  });
}
function newSlice(ctx: Ctx): Slice {
  return {
    claims: [], board: [], keepers: newKeepers(ctx), form: {}, shed: null, keeperIs: "bench", reentry: 0, scouted: {},
    cert: { bench: -1, shed: -1 }, bouts: 0, counter: {}, stats: { filed: 0, won: 0, lost: 0, defended: 0, fell: 0 },
  };
}
function newKeepers(ctx: Ctx): Slice["keepers"] {
  const out: Slice["keepers"] = {};
  const st = ctx.state;
  (st.crews ?? []).forEach((c, i) => {
    if (c.isPlayers) return;
    const h = hashStr(`${st.seed}:keeper:${c.id}`);
    out[c.id] = { name: KEEPER_NAMES[(h + i * 3) % KEEPER_NAMES.length], kind: ctx.engine.kinds[h % ctx.engine.kinds.length] };
  });
  return out;
}

// ---------------------------------------------------------------- time

export function hearingAfter(line: WorksLine, s: number): number {
  const off = line.hearing.day * SHIFTS_PER_DAY + line.hearing.whistle;
  let H = s - (((s % SHIFTS_PER_WEEK) + SHIFTS_PER_WEEK) % SHIFTS_PER_WEEK) + off;
  if (H <= s) H += SHIFTS_PER_WEEK;
  return H;
}
/** The hearing a claim filed now would be heard at (the docket closes CLOSE shifts before it), or null past the era's end. */
export function fileableHearing(ctx: Ctx, line: WorksLine): number | null {
  const H = hearingAfter(line, ctx.state.clock.shift + CLOSE - 1);
  return H < SHIFTS_PER_ERA ? H : null;
}
export function hourLabel(ctx: Ctx, s: number): string {
  const now = ctx.state.clock.shift;
  const dayName = DAYS[ctx.day(s)];
  const sameWeek = ctx.week(s) === ctx.week(now);
  const prefix = s >= now && s - now < SHIFTS_PER_DAY && ctx.day(s) === ctx.day(now) ? "today" : sameWeek ? dayName : `${dayName} wk ${ctx.week(s)}`;
  return `${prefix} ${WHISTLES[ctx.whistle(s)]}`;
}
export function lineHour(line: WorksLine): string { return `${DAYS[line.hearing.day]}s ${WHISTLES[line.hearing.whistle]}`; }
export function mmss(sec: number): string { const s = Math.round(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }

// ---------------------------------------------------------------- classes and entries

export function classIdx(c: ClassLetter): number { return CLASSES.indexOf(c); }
export function shiftClass(c: ClassLetter, n: number): ClassLetter { return CLASSES[Math.max(0, Math.min(CLASSES.length - 1, classIdx(c) + n))]; }
/** The shift applied to every gang's posted class, and the causes. */
export function classShift(ctx: Ctx): { n: number; causes: string[] } {
  const n = Math.round(ctx.mod(MOD.gangClass, 0));
  const causes = (ctx.state.mods ?? []).filter((m) => m.key === MOD.gangClass && m.value).map((m) => `${m.cause.replace(/\.$/, "")} (${m.value > 0 ? "+" : ""}${m.value})`);
  return { n, causes };
}
export function postedClass(ctx: Ctx, line: WorksLine): ClassLetter { return shiftClass(line.gang.grade, classShift(ctx).n); }

export function crewName(ctx: Ctx, crewId: string | null): string {
  if (!crewId || crewId === "company") return "the Company";
  return ctx.crew(crewId)?.name ?? crewId;
}
export function whoName(ctx: Ctx, who: string): string {
  if (who === "company") return "the Company";
  if (who === "you") return ctx.state.player.name;
  return ctx.resident(who)?.name ?? who;
}

export function machineOf(ctx: Ctx, m: Machine): { name: string; kind: Kind; build?: unknown } {
  const sl = slice(ctx);
  if (m === "shed" && sl.shed) return sl.shed;
  return ctx.state.player.bot as { name: string; kind: Kind; build?: unknown };
}
export function playerFighter(ctx: Ctx, m: Machine = "bench"): Fighter {
  const mm = machineOf(ctx, m);
  const kind = (ctx.engine.kinds.includes(mm.kind) ? mm.kind : "saw") as Kind;
  const f = ctx.engine.stock(kind, { id: `you-${m}`, name: mm.name, owner: "you" });
  // Only a sheet the yard clerk would pass goes to a fight; anything else stands as the stock pattern of its kind.
  if (mm.build !== undefined && mm.build !== null && legalBuild(mm.build)) f.build = mm.build;
  else delete f.build;
  return f;
}
export function gangFighter(ctx: Ctx, line: WorksLine, cls: ClassLetter, tag = "gang"): Fighter {
  return ctx.engine.company(line.gang.kind, cls, { id: `${tag}-${line.id}`, name: line.gang.name });
}
function keeperOwner(ctx: Ctx, crewId: string): string {
  const crew = ctx.crew(crewId);
  const ids = crew?.members ?? [];
  const keeper = ids.find((id) => ctx.resident(id)?.habit === "keeper");
  return keeper ?? ids[0] ?? crewId;
}
export function crewFighter(ctx: Ctx, crewId: string): Fighter {
  const k = slice(ctx).keepers[crewId] ?? { name: "STOCK NO. 1", kind: "saw" as Kind };
  return ctx.engine.stock(k.kind, { id: `${crewId}-keeper`, name: k.name, owner: keeperOwner(ctx, crewId) });
}
/** Who stands for the line at a hearing now: the gang's unit of its posted class, or the holding crew's keeper. */
export function holderEntry(ctx: Ctx, line: WorksLine): Fighter {
  if (!line.holder) return gangFighter(ctx, line, postedClass(ctx, line));
  if (line.holder === ctx.state.player.crewId) {
    // The Keeper list (the Foreman's order "order.foreman.bench.2"): the shed machine stands against the kinds it names, the bench machine against the rest.
    const sl = slice(ctx), list = ctx.state.flags?.["order.foreman.bench.2"] && sl.shed ? String(ctx.state.flags["order.foreman.bench.2.shed"] ?? "").split(/[\s,;]+/) : null;
    const kinds = list ? sl.claims.filter((c) => c.lineId === line.id && c.crewId !== line.holder).map((c) => (c.crewId === "company" ? line.gang.kind : sl.keepers[c.crewId]?.kind)) : [];
    return playerFighter(ctx, !kinds.length ? sl.keeperIs : kinds.some((k) => !!k && list!.includes(k)) ? "shed" : "bench");
  }
  return crewFighter(ctx, line.holder);
}
export function claimantFighter(ctx: Ctx, c: Claim, line: WorksLine): Fighter {
  if (c.crewId === "company") return gangFighter(ctx, line, c.grade ?? line.gang.grade, "claim");
  if (c.who === "you" || c.crewId === ctx.state.player.crewId) return playerFighter(ctx, c.machine ?? "bench");
  return crewFighter(ctx, c.crewId);
}
export function fighterLabel(f: Fighter): string {
  return f.grade ? `${f.name} (Class ${f.grade} ${f.kind})` : `${f.name} (${f.kind})`;
}
export function holderLabel(ctx: Ctx, line: WorksLine): string {
  if (!line.holder) return `Company gang, Class ${postedClass(ctx, line)} ${line.gang.kind}`;
  const f = holderEntry(ctx, line);
  return `${crewName(ctx, line.holder)}: ${f.name} (${f.kind})`;
}

// ---------------------------------------------------------------- the form guide

function fkey(f: Fighter): string {
  const b = f.build === undefined ? "" : String(hashStr(JSON.stringify(f.build)));
  return `${f.kind}.${f.grade ?? "s"}.${f.points}.${f.brain}.${b}`;
}
export function formKey(a: Fighter, b: Fighter, n = 24): string { return `${fkey(a)}|${fkey(b)}|${n}`; }
export function cachedChance(ctx: Ctx, a: Fighter, b: Fighter, n = 24): number | undefined { return slice(ctx).form[formKey(a, b, n)]; }
/** Chance that a beats b, from the engine's trial fights, cached in the slice. */
export function chance(ctx: Ctx, a: Fighter, b: Fighter, n = 24): number {
  const sl = slice(ctx);
  const k = formKey(a, b, n);
  const hit = sl.form[k];
  if (hit !== undefined) return hit;
  const p = ctx.engine.winChance(a, b, n);
  const keys = Object.keys(sl.form);
  if (keys.length > 240) for (const old of keys.slice(0, 60)) delete sl.form[old];
  sl.form[k] = Math.round(p * 1000) / 1000;
  return sl.form[k];
}
/** The same figure worked out a few trial fights at a time: undefined until all are in. For a screen that must stay usable. */
export function chanceStep(ctx: Ctx, a: Fighter, b: Fighter, n = 24, budgetMs = 10): number | undefined {
  const hit = cachedChance(ctx, a, b, n);
  if (hit !== undefined) return hit;
  if (ctx.engine.chanceSlice(a, b, n, budgetMs) === null) return undefined;
  return chance(ctx, a, b, n);
}

// ---------------------------------------------------------------- claims

export function claimsFor(ctx: Ctx, lineId: string, H?: number): Claim[] {
  return slice(ctx).claims.filter((c) => c.lineId === lineId && (H === undefined || c.hearing === H));
}
export function yourClaims(ctx: Ctx): Claim[] { return slice(ctx).claims.filter((c) => c.crewId === ctx.state.player.crewId); }

export function canFile(ctx: Ctx, line: WorksLine): { ok: boolean; why: string; hearing: number | null } {
  const crew = ctx.state.player.crewId;
  const H = fileableHearing(ctx, line);
  if (line.holder === crew) return { ok: false, why: "Your crew holds it.", hearing: H };
  if (line.holder && march(ctx)) return { ok: false, why: "The town's. No claims between crews during the Audit.", hearing: H };
  if (claimsFor(ctx, line.id).some((c) => c.crewId === crew)) return { ok: false, why: "Your claim is filed.", hearing: H };
  if (H === null) return { ok: false, why: "No hearing left this era.", hearing: H };
  if (claimsFor(ctx, line.id, H).length >= MAX_CLAIMS) return { ok: false, why: "The hearing is full.", hearing: H };
  if (ctx.state.player.charge < CLAIM_CHARGE) return { ok: false, why: `Needs ${CLAIM_CHARGE} charge.`, hearing: H };
  if (ctx.state.player.credits < CLAIM_FEE) return { ok: false, why: `Needs ${CLAIM_FEE} cr for the transfer fee.`, hearing: H };
  return { ok: true, why: "", hearing: H };
}

/** The player files a sealed claim for their crew. Costs charge. */
export function fileClaim(ctx: Ctx, lineId: string, machine: Machine = "bench", opts: { free?: boolean } = {}): { ok: boolean; why: string } {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line) return { ok: false, why: "No such line." };
  const can = canFile(ctx, line);
  if (!can.ok && !(opts.free && can.why.startsWith("Needs"))) return { ok: false, why: can.why };
  if (!opts.free && !ctx.spendCharge(CLAIM_CHARGE, `Claim on Line ${line.id}`)) return { ok: false, why: `Needs ${CLAIM_CHARGE} charge.` };
  if (!opts.free) ctx.spendCredits(CLAIM_FEE, `Transfer fee, Line ${line.id}`);
  const sl = slice(ctx);
  const c: Claim = {
    id: `c${ctx.state.clock.era}.${line.id}.${can.hearing}.${ctx.state.player.crewId}`, lineId: line.id, crewId: ctx.state.player.crewId,
    who: "you", machine: machine === "shed" && sl.shed ? "shed" : "bench", hearing: can.hearing!, filed: ctx.state.clock.shift, paid: opts.free ? 0 : CLAIM_CHARGE, fee: opts.free ? 0 : CLAIM_FEE,
  };
  sl.claims.push(c);
  sl.stats.filed++;
  postReady(ctx);
  // The Induction card listens for this, so its row ticks and pays as the claim is sealed and not a whistle later.
  ctx.emit(EV_CLAIM, { who: "you", lineId: line.id, hearing: can.hearing });
  ctx.notice(`${ctx.state.player.name} filed a claim on Line ${line.id} (${GOOD_LABEL[line.good]}), heard ${hourLabel(ctx, can.hearing!)}.${opts.free ? "" : ` ${CLAIM_CHARGE} charge and the ${CLAIM_FEE} cr transfer fee.`}`, { cause: ctx.state.player.name, place: ID });
  return { ok: true, why: "" };
}

/** Change the machine named on a claim of yours while its docket is open. */
export function renameEntry(ctx: Ctx, claimId: string, machine: Machine): void {
  const c = slice(ctx).claims.find((x) => x.id === claimId);
  if (!c || c.hearing - ctx.state.clock.shift < CLOSE) return;
  c.machine = machine;
  refreshOpen(ctx);
}

/** Withdraw a claim while its docket is open. The charge is not returned. */
export function withdraw(ctx: Ctx, claimId: string): void {
  const sl = slice(ctx);
  const c = sl.claims.find((x) => x.id === claimId);
  if (!c || c.hearing - ctx.state.clock.shift < CLOSE) return;
  sl.claims = sl.claims.filter((x) => x !== c);
  if (c.fixtureId) ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.id !== c.fixtureId);
}

function fixtureId(ctx: Ctx, c: Claim): string { return `ln${ctx.state.clock.era}.${c.lineId}.${c.hearing}.${c.crewId}`; }
function lineOfFixture(fx: Fixture): string { return fx.id.split(".")[1] ?? ""; }

/** Post a fixture for every claim whose hearing is now the line's next one (so the holder is known). */
export function postReady(ctx: Ctx): void {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  for (const c of [...sl.claims]) {
    if (c.fixtureId) continue;
    const line = ctx.state.lines.find((l) => l.id === c.lineId);
    if (!line) { sl.claims = sl.claims.filter((x) => x !== c); continue; }
    if (hearingAfter(line, now) !== c.hearing) continue;
    if (line.holder === c.crewId || (c.crewId === "company" && !line.holder)) {
      // The claimant holds the line by now: the claim falls void.
      sl.claims = sl.claims.filter((x) => x !== c);
      if (c.paid) { ctx.state.player.charge = Math.min(ctx.state.player.chargeMax, ctx.state.player.charge + c.paid); }
      if (c.fee) ctx.addCredits(c.fee, "Transfer fee returned");
      continue;
    }
    const fx: Fixture = {
      id: fixtureId(ctx, c), shift: c.hearing, title: `Hearing, Line ${line.id}`, by: ID,
      a: claimantFighter(ctx, c, line), b: holderEntry(ctx, line), seed: ctx.seedFor(`lines.fx.${line.id}.${c.crewId}.${c.hearing}`),
      stake: `Line ${line.id} (${GOOD_LABEL[line.good]}): ${crewName(ctx, c.crewId)} claims from ${crewName(ctx, line.holder)}`,
    };
    ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.id !== fx.id);
    ctx.state.fixtures.push(fx);
    c.fixtureId = fx.id;
  }
}

/** Until a docket closes, its entries follow the machines as they stand now. */
export function refreshOpen(ctx: Ctx): void {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  for (const c of sl.claims) {
    if (!c.fixtureId || c.hearing - now < CLOSE) continue;
    const fx = ctx.state.fixtures.find((f) => f.id === c.fixtureId);
    const line = ctx.state.lines.find((l) => l.id === c.lineId);
    if (!fx || !line || fx.result) continue;
    // Fighter ids stay as posted, so a bet on a side still names that side.
    const a = claimantFighter(ctx, c, line), b = holderEntry(ctx, line);
    a.id = fx.a.id; b.id = fx.b.id;
    fx.a = a; fx.b = b;
  }
  refreshAudit(ctx);
}

// ---------------------------------------------------------------- the Company's counter-claims

/** Whether the Company files against a crew-held line at hearing H, and at what class. Deterministic, so it can be scouted. */
export function counterRoll(ctx: Ctx, line: WorksLine, H: number): { files: boolean; grade: ClassLetter; weeks: number } {
  const weeks = Math.max(1, Math.round((H - (line.heldSince ?? H - SHIFTS_PER_WEEK)) / SHIFTS_PER_WEEK));
  const p = Math.min(0.85, 0.3 + 0.12 * weeks);
  const r = (hashStr(`${ctx.state.seed}:${ctx.state.clock.era}:counter:${line.id}:${H}`) % 10000) / 10000;
  return { files: !!line.holder && r < p, grade: shiftClass(line.gang.grade, weeks - 1 + classShift(ctx).n), weeks };
}
function companyCounterClaims(ctx: Ctx): void {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  // During the Audit the Company's claims are the Audit's units, one a whistle; the gangs' weekly claims stand down.
  if (march(ctx)) return;
  for (const line of ctx.state.lines) {
    if (!line.holder) continue;
    const H = hearingAfter(line, now);
    if (H >= SHIFTS_PER_ERA || H - now > 6 || H - now < CLOSE || sl.counter[line.id] === H) continue;
    sl.counter[line.id] = H;
    const roll = counterRoll(ctx, line, H);
    if (!roll.files) continue;
    sl.claims.push({ id: `c${ctx.state.clock.era}.${line.id}.${H}.company`, lineId: line.id, crewId: "company", who: "company", grade: roll.grade, hearing: H, filed: now });
    const mine = line.holder === ctx.state.player.crewId;
    ctx.notice(`The Company files a claim on Line ${line.id} (${GOOD_LABEL[line.good]}), held by ${crewName(ctx, line.holder)}: Class ${roll.grade} ${line.gang.kind}, heard ${hourLabel(ctx, H)}.`,
      { cause: line.gang.name, place: ID, kind: mine ? "hooter" : "board" });
  }
}

// ---------------------------------------------------------------- simulated crews

function simFilers(ctx: Ctx): { who: string; crewId: string }[] {
  const out: { who: string; crewId: string }[] = [];
  for (const crew of ctx.state.crews ?? []) {
    // Your own crew files too: its keepers by habit, never you.
    const keepers = crew.members.filter((id) => id !== "you" && !ctx.resident(id)?.isPlayer && ctx.resident(id)?.habit === "keeper");
    // A crew with no keeper by habit still has someone who files now and then: its first member.
    if (keepers.length) for (const k of keepers) out.push({ who: k, crewId: crew.id });
    else {
      const first = crew.members.find((id) => id !== "you" && !ctx.resident(id)?.isPlayer);
      if (first) out.push({ who: first, crewId: crew.id });
    }
  }
  return out;
}
/** Chance a shift that a keeper looks at the board: other crews', and the slower rate of your own crew-mates. */
const SIM_FILE = 0.22;
const MATE_FILE = 0.12;

export function simFile(ctx: Ctx, maxNew = 2): number {
  const sl = slice(ctx);
  const rnd = ctx.rng("lines.sim");
  const filers = simFilers(ctx);
  let filed = 0;
  for (let i = filers.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [filers[i], filers[j]] = [filers[j], filers[i]]; }
  for (const f of filers) {
    if (filed >= maxNew) break;
    const own = f.crewId === ctx.state.player.crewId;
    if (rnd() > (own ? MATE_FILE : SIM_FILE)) continue;
    // A crew-mate's claim is fought by the crew's machine, which is yours.
    const mine = own ? playerFighter(ctx) : crewFighter(ctx, f.crewId);
    const oneSide = march(ctx);
    const options = ctx.state.lines.filter((l) => {
      if (l.holder === f.crewId) return false;
      // During the Audit no crew files against another: only a line the Company holds is claimed.
      if (oneSide && l.holder) return false;
      const H = fileableHearing(ctx, l);
      if (H === null) return false;
      const cs = claimsFor(ctx, l.id);
      return !cs.some((c) => c.crewId === f.crewId) && claimsFor(ctx, l.id, H).length < MAX_CLAIMS - 1;
    });
    // Look at two or three lines, as a keeper would on a visit to the board.
    const look: WorksLine[] = [];
    while (options.length && look.length < 3) look.push(options.splice(Math.floor(rnd() * options.length), 1)[0]);
    let best: { line: WorksLine; p: number } | null = null;
    for (const l of look) {
      const p = chance(ctx, mine, holderEntry(ctx, l));
      if (!best || p > best.p) best = { line: l, p };
    }
    if (!best || best.p < 0.45 || rnd() > best.p) continue;
    const H = fileableHearing(ctx, best.line)!;
    sl.claims.push({ id: `c${ctx.state.clock.era}.${best.line.id}.${H}.${f.crewId}`, lineId: best.line.id, crewId: f.crewId, who: f.who, hearing: H, filed: ctx.state.clock.shift });
    if (own) ctx.notice(`${whoName(ctx, f.who)} filed a claim for your crew on Line ${best.line.id} (${GOOD_LABEL[best.line.good]}), heard ${hourLabel(ctx, H)}. ${mine.name} stands for it.`, { cause: whoName(ctx, f.who), place: ID });
    filed++;
  }
  return filed;
}

function simStrays(ctx: Ctx): void {
  const rnd = ctx.rng("lines.strays");
  const strays = ctx.state.strays ?? [];
  for (const s of [...strays]) {
    if (!s.lineId || rnd() > 0.12) continue;
    const line = ctx.state.lines.find((l) => l.id === s.lineId);
    const crewId = line?.holder;
    if (!line || !crewId || crewId === ctx.state.player.crewId) continue;
    const a = crewFighter(ctx, crewId);
    const b = ctx.engine.company(s.kind, s.grade, { id: `stray-${s.name}`, name: s.name });
    if (rnd() < chance(ctx, a, b, 8)) {
      ctx.state.strays = ctx.state.strays.filter((x) => x !== s);
      const who = a.owner ?? crewId;
      ctx.emit(EV.strayCleared, { who, name: s.name });
      ctx.notice(`${crewName(ctx, crewId)} cleared the stray ${s.name} from beside Line ${line.id} and took its hoard.`, { cause: whoName(ctx, who), place: ID, kind: "board" });
      ctx.enter("First to clear a stray at the lines", `${whoName(ctx, who)} (${crewName(ctx, crewId)})`, { place: ID });
    }
  }
}

// ---------------------------------------------------------------- hearings

function slipText(ctx: Ctx, b: Bout): string {
  const line = ctx.state.lines.find((l) => l.id === b.lineId);
  const w = b.winner === "a" ? b.a : b.winner === "b" ? b.b : null;
  const l = b.winner === "a" ? b.b : b.a;
  const how = `${b.reason}, ${mmss(b.seconds)}`;
  const head = w ? `${fighterLabel(w)} beat ${fighterLabel(l)}, ${how}.` : `${fighterLabel(b.a)} and ${fighterLabel(b.b)} drawn, ${how}.`;
  if (b.kind !== "hearing") return head;
  const tail = b.took ? ` Line ${b.lineId} to ${crewName(ctx, b.aCrew)}.` : b.winner === "a" ? " Won, but a faster claimant took the line." : ` Line ${b.lineId} stays with ${crewName(ctx, b.bCrew)}.`;
  return head + (line ? tail : "");
}
export function boutSlip(ctx: Ctx, b: Bout): string { return slipText(ctx, b); }

export function certify(ctx: Ctx, f: Fighter, beaten: Fighter): void {
  if (f.owner !== "you" || !beaten.grade) return;
  const sl = slice(ctx);
  const m: Machine = f.id === "you-shed" || (!!sl.shed && f.name === sl.shed.name && f.kind === sl.shed.kind) ? "shed" : "bench";
  const i = classIdx(beaten.grade);
  if (i > sl.cert[m]) sl.cert[m] = i;
}

/** Fight every due hearing. Returns the number of duels fought. */
export function fightDue(ctx: Ctx): number {
  const sl = slice(ctx);
  const now = ctx.state.clock.shift;
  const due = ctx.state.fixtures.filter((f) => f.by === ID && !f.result && f.shift <= now);
  const byLine: Record<string, Fixture[]> = {};
  for (const fx of due) (byLine[lineOfFixture(fx)] ??= []).push(fx);
  let fought = 0;
  for (const [lineId, fxs] of Object.entries(byLine)) {
    const line = ctx.state.lines.find((l) => l.id === lineId);
    let best: { c: Claim; secs: number; fx: Fixture } | null = null;
    const bouts: Bout[] = [];
    const reentries: Claim[] = [];
    const holderCrew = line?.holder ?? "company";
    let companyClaimBeaten = false;
    for (const fx of fxs) {
      const c = sl.claims.find((x) => x.fixtureId === fx.id);
      const res: FightResult = ctx.engine.runFight([fx.a, fx.b], fx.seed);
      fought++;
      const winner: Bout["winner"] = res.winner === fx.a.id ? "a" : res.winner === fx.b.id ? "b" : null;
      const bout: Bout = {
        id: fx.id, lineId, shift: fx.shift, era: ctx.state.clock.era, a: fx.a, b: fx.b, seed: fx.seed,
        aCrew: c?.crewId ?? "company", bCrew: holderCrew, winner, seconds: res.seconds, reason: res.reason, took: false,
        yours: c?.crewId === ctx.state.player.crewId || holderCrew === ctx.state.player.crewId, kind: "hearing",
      };
      bouts.push(bout);
      const w = winner === "a" ? fx.a : winner === "b" ? fx.b : null;
      const l = winner === "a" ? fx.b : fx.a;
      if (w) certify(ctx, w, l);
      // `who` filed the claim; `winnerWho` owns the machine that won (null for a draw, "company" for a gang), which is what the town counts.
      // A claim a crew-mate filed is stood for by your machine, so its win is yours.
      const winnerWho = winner === "a" ? (fx.a.owner === "you" ? "you" : c?.who ?? "company") : winner === "b" ? fx.b.owner ?? "company" : null;
      ctx.emit(EV.hearing, { lineId, winner: w?.name ?? null, loser: w ? l.name : null, seed: fx.seed, who: c?.who ?? "company", winnerWho, classLetter: fx.a.grade ?? fx.b.grade });
      if (winner === "a" && c && (!best || res.seconds < best.secs)) best = { c, secs: res.seconds, fx };
      if (winner !== "a" && c?.crewId === "company") companyClaimBeaten = true;
      if (c?.who === "you") {
        if (winner === "a") sl.stats.won++; else sl.stats.lost++;
        if (winner !== "a" && sl.reentry > 0) reentries.push(c);
      }
    }
    for (const fx of fxs) {
      const b = bouts.find((x) => x.id === fx.id)!;
      if (best && best.fx === fx) b.took = true;
      fx.result = { winner: b.winner === "a" ? fx.a.id : b.winner === "b" ? fx.b.id : null, seconds: b.seconds, summary: slipText(ctx, b) };
    }
    sl.claims = sl.claims.filter((c) => !fxs.some((f) => f.id === c.fixtureId));
    sl.board.push(...bouts);
    if (!line) continue;
    const mineHeld = line.holder === ctx.state.player.crewId;
    if (best) {
      const from = line.holder;
      const to = best.c.crewId === "company" ? null : best.c.crewId;
      line.holder = to;
      line.heldSince = now;
      delete sl.scouted[line.id];
      const whoN = whoName(ctx, best.c.who);
      const fromText = from ? crewName(ctx, from) : `the Company's gang (${fighterLabel(best.fx.b)})`;
      const yours = best.c.crewId === ctx.state.player.crewId || mineHeld;
      if (to) {
        ctx.notice(`Hearing, Line ${line.id}: ${crewName(ctx, to)} took the line (${GOOD_LABEL[line.good]}) from ${fromText}. ${best.fx.a.name} won in ${mmss(best.secs)}.`,
          { cause: whoN, place: ID, kind: yours ? "hooter" : "board" });
        if (!from) ctx.enter("First crew to take a line from the Company", `${whoN} (${crewName(ctx, to)})`, { place: ID });
        else ctx.enter("First to take a line from another crew", `${whoN} (${crewName(ctx, to)})`, { place: ID });
        if (ctx.state.lines.filter((l) => l.holder === to).length >= 3) ctx.enter("First crew to hold three lines", crewName(ctx, to), { place: ID });
      } else {
        ctx.notice(`Hearing, Line ${line.id}: the Company took the line back from ${fromText}. ${best.fx.a.name} won in ${mmss(best.secs)}.`,
          { cause: line.gang.name, place: ID, kind: yours ? "hooter" : "board" });
      }
      if (mineHeld) sl.stats.fell++;
      ctx.emit(EV.lineTaken, { lineId: line.id, crewId: to ?? "company", fromCrewId: from, who: best.c.who });
    } else {
      const holder = line.holder ? crewName(ctx, line.holder) : "the Company's gang";
      ctx.notice(`Hearing, Line ${line.id}: ${holder} held the line against ${fxs.length} claim${fxs.length > 1 ? "s" : ""}.`,
        { cause: line.holder ? whoName(ctx, holderEntry(ctx, line).owner ?? line.holder) : line.gang.name, place: ID, kind: mineHeld || bouts.some((b) => b.yours) ? "hooter" : "board" });
      if (line.holder && companyClaimBeaten) {
        ctx.enter("First to hold a line against a Company claim", crewName(ctx, line.holder), { place: ID });
        if (mineHeld) sl.stats.defended++;
      }
    }
    // A flame lance on the floor may leave the line alight.
    const lance = bouts.map((b) => (b.a.kind === "torch" ? b.a : b.b.kind === "torch" ? b.b : null)).find((f) => !!f);
    if (lance && ctx.rng(`lines.fire.${lineId}`)() < FIRE_CHANCE) startFire(ctx, line.id, lance.name);
    // Simulated crews that lost may change their keeper's kind.
    const rnd = ctx.rng(`lines.keeper.${lineId}`);
    for (const b of bouts) {
      if (b.winner === "a" || !sl.keepers[b.aCrew] || rnd() > 0.3) continue;
      sl.keepers[b.aCrew].kind = ctx.engine.kinds[Math.floor(rnd() * ctx.engine.kinds.length)];
    }
    for (const c of reentries) {
      if (sl.reentry <= 0) break;
      const r = fileClaim(ctx, c.lineId, c.machine ?? "bench", { free: true });
      if (r.ok) {
        sl.reentry--;
        ctx.notice(`Re-entry slip: your claim on Line ${c.lineId} stands again for its next hearing.`, { place: ID, cause: ctx.state.player.name });
      }
    }
  }
  if (sl.board.length > 30) sl.board.splice(0, sl.board.length - 30);
  return fought;
}

// ---------------------------------------------------------------- fire at a line

/**
 * A fire at a line. The yard owns the fire; trade halves a burning line's output, reading the flag `lines.fire.<id>`
 * (the shift it is out). The town's Fire Station (flag `lines.fireStation`) puts a fire out before it spreads: it is
 * out by the next whistle and the next line along the district never catches.
 */
export const fireFlag = (lineId: string) => `lines.fire.${lineId}`;
export function fireStation(ctx: Ctx): boolean { return !!ctx.state.flags?.["lines.fireStation"]; }
/** The Fire Station and whoever topped it out, from the Register. */
export function fireStationCause(ctx: Ctx): string {
  const e = (ctx.state.register ?? []).find((x) => x.what === "Topped out the Fire Station");
  return e ? `the Fire Station, topped out by ${e.who}` : "the Fire Station";
}
export function burning(ctx: Ctx, lineId: string): boolean {
  return Number(ctx.state.flags?.[fireFlag(lineId)] ?? 0) > ctx.state.clock.shift;
}
/** Set a line alight. `by` is the machine whose lance lit it. */
export function startFire(ctx: Ctx, lineId: string, by: string): boolean {
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line || burning(ctx, lineId)) return false;
  const sl = slice(ctx), now = ctx.state.clock.shift, station = fireStation(ctx);
  const until = now + (station ? 1 : FIRE_SHIFTS);
  (sl.fires ??= {})[lineId] = { from: now, until, by, spread: station };
  ctx.state.flags[fireFlag(lineId)] = until;
  const text = station
    ? `Fire at Line ${line.id} (${GOOD_LABEL[line.good]}), lit by ${by}'s flame lance. ${fireStationCause(ctx).replace(/^t/, "T")}, had it out before it spread: the line makes half at this whistle and no longer.`
    : `Fire at Line ${line.id} (${GOOD_LABEL[line.good]}), lit by ${by}'s flame lance. The line makes half until ${hourLabel(ctx, until)}. The town has no Fire Station, and the fire may spread along District ${line.district}.`;
  ctx.notice(text, { cause: by, place: ID, kind: line.holder === ctx.state.player.crewId ? "hooter" : "board" });
  return true;
}
/** Each whistle: a fire a shift old, with no Fire Station standing, catches the next line along its district. Spent fires are struck off. */
export function tendFires(ctx: Ctx): void {
  const sl = slice(ctx), now = ctx.state.clock.shift;
  for (const [id, f] of Object.entries(sl.fires ?? {})) {
    if (f.until <= now) { delete sl.fires![id]; delete ctx.state.flags[fireFlag(id)]; continue; }
    if (f.spread || f.from >= now) continue;
    f.spread = true;
    if (fireStation(ctx)) continue;
    const line = ctx.state.lines.find((l) => l.id === id);
    const row = ctx.state.lines.filter((l) => l.district === line?.district);
    const next = line ? row[(row.indexOf(line) + 1) % row.length] : undefined;
    if (!line || !next || next === line || burning(ctx, next.id)) continue;
    // A fire that has spread does not spread again.
    sl.fires![next.id] = { from: now, until: now + FIRE_SHIFTS, by: f.by, spread: true };
    ctx.state.flags[fireFlag(next.id)] = now + FIRE_SHIFTS;
    ctx.notice(`The fire at Line ${line.id} has spread to Line ${next.id} (${GOOD_LABEL[next.good]}), which makes half until ${hourLabel(ctx, now + FIRE_SHIFTS)}. A Fire Station on the wall would have had it out.`,
      { cause: f.by, place: ID, kind: next.holder === ctx.state.player.crewId ? "hooter" : "board" });
  }
}

// ---------------------------------------------------------------- the bench and strays

/** A practice bout at the bench against a Company class. Costs a little charge. */
export function practice(ctx: Ctx, grade: ClassLetter, kind: Kind, m: Machine = "bench"): Bout | null {
  if (!ctx.spendCharge(PRACTICE_CHARGE, "Practice bout")) return null;
  const sl = slice(ctx);
  const a = playerFighter(ctx, m);
  const b = ctx.engine.company(kind, grade, { id: `bench-${kind}-${grade}`, name: `Class ${grade} ${kind}` });
  const seed = ctx.seedFor(`lines.practice.${sl.bouts++}`);
  const res = ctx.engine.runFight([a, b], seed);
  const winner: Bout["winner"] = res.winner === a.id ? "a" : res.winner === b.id ? "b" : null;
  if (winner === "a") certify(ctx, a, b);
  return { id: `p${sl.bouts}`, lineId: "", shift: ctx.state.clock.shift, era: ctx.state.clock.era, a, b, seed, aCrew: ctx.state.player.crewId, bCrew: "company", winner, seconds: res.seconds, reason: res.reason, took: false, yours: true, kind: "practice" };
}

export function denned(ctx: Ctx): Stray[] { return (ctx.state.strays ?? []).filter((s) => !!s.lineId); }
export function strayFighter(ctx: Ctx, s: Stray): Fighter { return ctx.engine.company(s.kind, s.grade, { id: `stray-${s.name}`, name: s.name }); }
export function hoardText(s: Stray): string {
  const parts = GOODS.filter((g) => (s.hoard?.[g] ?? 0) > 0).map((g) => `${s.hoard[g]} ${GOOD_LABEL[g]}`);
  return parts.length ? parts.join(", ") : "nothing yet";
}

/** Fight a stray denned at a line with your machine. On a win it is cleared: bounty and hoard to your store. */
export function clearStray(ctx: Ctx, name: string, m: Machine = "bench"): { ok: boolean; why: string; bout?: Bout } {
  const s = denned(ctx).find((x) => x.name === name);
  if (!s) return { ok: false, why: "That stray has moved on." };
  if (!ctx.spendCharge(STRAY_CHARGE, `Stray ${s.name}`)) return { ok: false, why: `Needs ${STRAY_CHARGE} charge.` };
  const sl = slice(ctx);
  const a = playerFighter(ctx, m), b = strayFighter(ctx, s);
  const seed = ctx.seedFor(`lines.stray.${s.name}.${sl.bouts++}`);
  const res = ctx.engine.runFight([a, b], seed);
  const winner: Bout["winner"] = res.winner === a.id ? "a" : res.winner === b.id ? "b" : null;
  const bout: Bout = { id: `s${sl.bouts}`, lineId: s.lineId ?? "", shift: ctx.state.clock.shift, era: ctx.state.clock.era, a, b, seed, aCrew: ctx.state.player.crewId, bCrew: "company", winner, seconds: res.seconds, reason: res.reason, took: false, yours: true, kind: "stray" };
  if (winner === "a") {
    certify(ctx, a, b);
    ctx.state.strays = ctx.state.strays.filter((x) => x !== s);
    ctx.addCredits(s.bounty ?? 0, `Bounty on ${s.name}`);
    for (const g of GOODS) { const n = s.hoard?.[g as Good] ?? 0; if (n > 0) ctx.addGoods(g, n); }
    ctx.emit(EV.strayCleared, { who: "you", name: s.name });
    ctx.notice(`${ctx.state.player.name} cleared the stray ${s.name} from beside Line ${s.lineId}: bounty ${s.bounty ?? 0} cr and its hoard (${hoardText(s)}).`, { cause: ctx.state.player.name, place: ID, kind: "hooter" });
    ctx.enter("First to clear a stray at the lines", `${ctx.state.player.name} (${crewName(ctx, ctx.state.player.crewId)})`, { place: ID });
  } else {
    ctx.notice(`${s.name} put ${a.name} out beside Line ${s.lineId}. The stray is still there.`, { cause: s.name, place: ID });
  }
  sl.board.push(bout);
  return { ok: true, why: "", bout };
}

// ---------------------------------------------------------------- what brass and tape buy

export function buyShed(ctx: Ctx, kind: Kind, name: string): boolean {
  const sl = slice(ctx);
  if (sl.shed || ctx.state.player.brass < SHED_BRASS) return false;
  ctx.state.player.brass -= SHED_BRASS;
  sl.shed = { kind, name: name.trim().toUpperCase().slice(0, 18) || "STOCK NO. 2" };
  return true;
}
export function buyReentry(ctx: Ctx): boolean {
  const sl = slice(ctx);
  if (sl.reentry >= 3 || ctx.state.player.brass < REENTRY_BRASS) return false;
  ctx.state.player.brass -= REENTRY_BRASS;
  sl.reentry++;
  return true;
}
export function buyScout(ctx: Ctx, lineId: string): boolean {
  const sl = slice(ctx);
  const line = ctx.state.lines.find((l) => l.id === lineId);
  if (!line || !line.holder || ctx.state.player.punchTape < SCOUT_TAPE) return false;
  const H = hearingAfter(line, ctx.state.clock.shift);
  if (sl.scouted[lineId] === H) return false;
  ctx.state.player.punchTape -= SCOUT_TAPE;
  sl.scouted[lineId] = H;
  return true;
}
export function scoutReport(ctx: Ctx, line: WorksLine): string | null {
  const sl = slice(ctx);
  const H = hearingAfter(line, ctx.state.clock.shift);
  if (sl.scouted[line.id] !== H || !line.holder) return null;
  if (H >= SHIFTS_PER_ERA) return "No hearing left this era.";
  const r = counterRoll(ctx, line, H);
  return r.files ? `The gang's standing orders: files at the hearing ${hourLabel(ctx, H)} with a Class ${r.grade} ${line.gang.kind}.` : `The gang's standing orders: stands down at the hearing ${hourLabel(ctx, H)}.`;
}

/** Set the bench machine's kind and name. A new kind is a new machine: its build and certificate start again. */
export function setBench(ctx: Ctx, kind: Kind, name: string): void {
  const bot = ctx.state.player.bot;
  const nm = name.trim().toUpperCase().slice(0, 18) || bot.name;
  if (bot.kind !== kind) { delete (bot as { build?: unknown }).build; slice(ctx).cert.bench = -1; }
  bot.kind = kind;
  bot.name = nm;
  fitEngine("you", kind, (bot as { build?: unknown }).build ?? null);
  refreshOpen(ctx);
}
export function setShed(ctx: Ctx, kind: Kind, name: string): void {
  const sl = slice(ctx);
  if (!sl.shed) return;
  if (sl.shed.kind !== kind) sl.cert.shed = -1;
  sl.shed = { ...(sl.shed.kind === kind ? sl.shed : {}), kind, name: name.trim().toUpperCase().slice(0, 18) || sl.shed.name };
  refreshOpen(ctx);
}
export function certText(ctx: Ctx, m: Machine): string {
  const i = slice(ctx).cert[m];
  return i >= 0 ? `certified to Class ${CLASSES[i]}` : "not yet certified";
}

// ---------------------------------------------------------------- the Company's Audit at the lines

/** Charge to stand your machine for another crew's line against one of the Audit's claims. */
export const STAND_CHARGE = 9;
/** True while Company units are up from the gate (weeks 7 and 8): the town's crews are on one side. */
export function march(ctx: Ctx): boolean { return ctx.mod(MOD.auditMarch, 0) >= 1; }
/** The Audit's claims on the calendar, soonest first. The Audit posts them and fights them at their whistle. */
export function auditClaims(ctx: Ctx): Fixture[] {
  return (ctx.state.fixtures ?? []).filter((f) => f.by === "audit" && !f.result).sort((a, b) => a.shift - b.shift || a.id.localeCompare(b.id));
}
export function auditLine(ctx: Ctx, fx: Fixture): WorksLine | undefined { return ctx.state.lines.find((l) => l.id === lineOfFixture(fx)); }
/** Who stands for a line against an Audit claim: the machine you stood for it, or the holder's keeper. */
export function auditEntry(ctx: Ctx, fx: Fixture, line: WorksLine): Fighter {
  const m = slice(ctx).stands?.[fx.id];
  return m ? playerFighter(ctx, m) : holderEntry(ctx, line);
}
/** The Audit gives a day's notice, so its claims follow the machines as they stand until the whistle they are heard at. */
export function refreshAudit(ctx: Ctx): void {
  for (const fx of auditClaims(ctx)) {
    const line = auditLine(ctx, fx);
    if (!line?.holder) continue;
    const b = auditEntry(ctx, fx, line);
    b.id = fx.b.id;
    fx.b = b;
  }
}
export function canStand(ctx: Ctx, fx: Fixture, m: Machine): { ok: boolean; why: string; charge: number } {
  const sl = slice(ctx), line = auditLine(ctx, fx);
  // Your own crew's line costs nothing, and a machine already stood may be changed for the other at no charge.
  const charge = line?.holder === ctx.state.player.crewId || sl.stands?.[fx.id] ? 0 : STAND_CHARGE;
  if (!line?.holder || fx.result) return { ok: false, why: "No claim stands on it.", charge };
  if (m === "shed" && !sl.shed) return { ok: false, why: "The shed is empty.", charge };
  if (ctx.state.player.charge < charge) return { ok: false, why: `Needs ${charge} charge.`, charge };
  return { ok: true, why: "", charge };
}
/** Stand one of your machines for a line against an Audit claim. For another crew's line it costs charge. */
export function standFor(ctx: Ctx, fixtureId: string, m: Machine): { ok: boolean; why: string } {
  const fx = auditClaims(ctx).find((f) => f.id === fixtureId);
  if (!fx) return { ok: false, why: "That claim has been heard." };
  const can = canStand(ctx, fx, m);
  if (!can.ok) return can;
  if (can.charge && !ctx.spendCharge(can.charge, `Standing for Line ${lineOfFixture(fx)}`)) return { ok: false, why: `Needs ${can.charge} charge.` };
  const sl = slice(ctx), line = auditLine(ctx, fx)!;
  (sl.stands ??= {})[fx.id] = m;
  refreshAudit(ctx);
  if (can.charge) ctx.notice(`${ctx.state.player.name} stands ${machineOf(ctx, m).name} for ${crewName(ctx, line.holder)} at Line ${line.id} against ${fighterLabel(fx.a)}, heard ${hourLabel(ctx, fx.shift)}.`, { cause: ctx.state.player.name, place: ID, kind: "board" });
  return { ok: true, why: "" };
}
/** For an Audit claim on another crew's line: the form of its keeper and of your machines, and the better of yours. */
export function standForm(ctx: Ctx, fx: Fixture, line: WorksLine): { keeper: Fighter; theirs: number; machine: Machine; yours: number } {
  const keeper = holderEntry(ctx, line), theirs = chance(ctx, keeper, fx.a);
  let machine: Machine = "bench", yours = chance(ctx, playerFighter(ctx, "bench"), fx.a);
  if (slice(ctx).shed) { const p = chance(ctx, playerFighter(ctx, "shed"), fx.a); if (p > yours) { machine = "shed"; yours = p; } }
  return { keeper, theirs, machine, yours };
}

/** When the Company comes up, claims standing against held lines are struck off: charge and fee go back. */
function strikeCrewClaims(ctx: Ctx): void {
  const sl = slice(ctx);
  if (!march(ctx)) return;
  const struck = sl.claims.filter((c) => !!ctx.state.lines.find((l) => l.id === c.lineId)?.holder);
  // A Company line a crew takes back in the march is the town's again: claims standing on it for a later hearing go too.
  if (sl.oneSide === ctx.state.clock.era) {
    if (!struck.length) return;
    const ids = new Set(struck.map((c) => c.fixtureId).filter((x): x is string => !!x));
    ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.result || !ids.has(f.id));
    sl.claims = sl.claims.filter((c) => !struck.includes(c));
    for (const c of struck) {
      if (c.paid) ctx.state.player.charge = Math.min(ctx.state.player.chargeMax, ctx.state.player.charge + c.paid);
      if (c.fee) ctx.addCredits(c.fee, "Transfer fee returned");
      const line = ctx.state.lines.find((l) => l.id === c.lineId)!;
      if (c.crewId === ctx.state.player.crewId) ctx.notice(`Your crew's claim on Line ${c.lineId} is struck off: ${crewName(ctx, line.holder)} took the line back for the town.${c.paid || c.fee ? " Charge and fee returned." : ""}`, { cause: crewName(ctx, line.holder), place: ID, kind: "board" });
    }
    return;
  }
  sl.oneSide = ctx.state.clock.era;
  const ids = new Set(struck.map((c) => c.fixtureId).filter((x): x is string => !!x));
  ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.result || !ids.has(f.id));
  sl.claims = sl.claims.filter((c) => !struck.includes(c));
  for (const c of struck) {
    if (c.paid) ctx.state.player.charge = Math.min(ctx.state.player.chargeMax, ctx.state.player.charge + c.paid);
    if (c.fee) ctx.addCredits(c.fee, "Transfer fee returned");
  }
  ctx.notice(`The Audit is up from No. 1 Gate. ${struck.length ? `${struck.length} ${struck.length === 1 ? "claim" : "claims"} against held lines ${struck.length === 1 ? "is" : "are"} struck off, charge and fee returned. ` : ""}Until the gates no crew files against another, and the gangs' weekly claims stand down. A line the Company holds may still be claimed.`,
    { cause: "The town's crews", place: ID, kind: "board" });
}

/** Put the Audit's results on the board with the hearings, so they can be watched, and settle what follows at the yard. */
function auditResults(ctx: Ctx): void {
  const sl = slice(ctx), crew = ctx.state.player.crewId, now = ctx.state.clock.shift;
  const heard = (ctx.state.places as Record<string, { heard?: { id: string; crewId: string; reason: string }[] } | undefined>).audit?.heard ?? [];
  for (const fx of ctx.state.fixtures) {
    if (fx.by !== "audit" || !fx.result || fx.shift !== now || sl.board.some((b) => b.id === fx.id)) continue;
    const rec = heard.find((x) => x.id === fx.id);
    if (sl.stands) delete sl.stands[fx.id];
    if (!rec) continue;
    const lineId = lineOfFixture(fx);
    const winner: Bout["winner"] = fx.result.winner === fx.a.id ? "a" : fx.result.winner === fx.b.id ? "b" : null;
    sl.board.push({
      id: fx.id, lineId, shift: fx.shift, era: ctx.state.clock.era, a: fx.a, b: fx.b, seed: fx.seed, aCrew: "company", bCrew: rec.crewId,
      winner, seconds: fx.result.seconds, reason: rec.reason, took: winner === "a", yours: rec.crewId === crew || fx.b.owner === "you", kind: "hearing",
    });
    if (winner === "b") certify(ctx, fx.b, fx.a);
    if (rec.crewId !== crew) continue;
    if (winner === "a") sl.stats.fell++; else sl.stats.defended++;
    // A re-entry slip puts your crew's claim back on a line the Audit has taken from it.
    if (winner === "a" && sl.reentry > 0 && fileClaim(ctx, lineId, sl.keeperIs, { free: true }).ok) {
      sl.reentry--;
      ctx.notice(`Re-entry slip: your crew's claim on Line ${lineId} is filed for its next hearing at no charge.`, { place: ID, cause: ctx.state.player.name });
    }
  }
}

/**
 * The yard's docket lines for the Audit: a claim on your own line, the claim where your machine would do most for a
 * neighbour, a Company line to take back for the town, and a machine already stood. They are signed as the Audit's (`from`), because the docket leads weeks 7 and 8 with the Audit's most urgent
 * job and reads that from the Audit's lines; the form and the stand are the yard's to work out.
 */
function auditDocket(ctx: Ctx): DocketLine[] {
  const AUDIT = "audit";
  const out: DocketLine[] = [], sl = slice(ctx), crew = ctx.state.player.crewId, now = ctx.state.clock.shift;
  const open = auditClaims(ctx);
  const span = (H: number): DocketLine["span"] => (H - now <= SHIFTS_PER_DAY ? "tonight" : "week");
  // The docket's Audit card is the first of these that is tonight's. A claim on your crew's line leads when its form is
  // under evens, because then there is something to do about it at the yard; otherwise it waits behind the jobs below,
  // and the week's strip still shows it.
  const own = open.find((f) => auditLine(ctx, f)?.holder === crew);
  let ownLine: DocketLine | null = null;
  if (own) {
    const line = auditLine(ctx, own)!, p = chance(ctx, own.b, own.a);
    ownLine = { span: span(own.shift), text: `The Audit claims your crew's Line ${line.id}, heard ${hourLabel(ctx, own.shift)}. ${own.a.name} is a Class ${own.a.grade ?? "?"} ${own.a.kind}; ${own.b.name} stands for the line, form ${Math.round(p * 100)}%`, pay: `keep Line ${line.id} (${GOOD_LABEL[line.good]}) to the gates`, mark: true, charge: 0, go: { place: ID, sub: "board" }, from: AUDIT };
    if (p < 0.5) { out.push(ownLine); ownLine = null; }
  }
  // The claim heard within the day where one of your machines would do most for another crew.
  let best: { fx: Fixture; line: WorksLine; form: ReturnType<typeof standForm> } | null = null;
  if (ctx.state.player.charge >= STAND_CHARGE) {
    for (const fx of open) {
      const line = auditLine(ctx, fx);
      if (!line?.holder || line.holder === crew || sl.stands?.[fx.id] || fx.shift - now > SHIFTS_PER_DAY) continue;
      const form = standForm(ctx, fx, line);
      if (form.yours - form.theirs >= 0.05 && (!best || form.yours - form.theirs > best.form.yours - best.form.theirs)) best = { fx, line, form };
    }
  }
  if (best) {
    const { fx, line, form } = best;
    const l: DocketLine & { worth: number } = {
      span: "tonight", text: `Stand ${machineOf(ctx, form.machine).name} for ${crewName(ctx, line.holder)} at Line ${line.id}, heard ${hourLabel(ctx, fx.shift)}. The Audit's unit is a Class ${fx.a.grade ?? "?"} ${fx.a.kind}: your form ${Math.round(form.yours * 100)}%, their ${form.keeper.name}'s ${Math.round(form.theirs * 100)}%`,
      pay: `Line ${line.id} stays the town's, and the stand is entered under your name`, mark: true, charge: STAND_CHARGE, go: { place: ID, sub: "board" }, worth: 1000, from: AUDIT,
    };
    out.push(l);
  }
  // A line the Company holds may still be claimed in the ordinary way. In the march that is taking it back for the town:
  // a line the Audit took first, then the soonest hearing. Filing that closes within the day is tonight's.
  if (march(ctx)) {
    const lostAt = new Map(ctx.state.fixtures.filter((f) => f.by === AUDIT && f.result?.winner === f.a.id).map((f) => [lineOfFixture(f), f.shift] as const));
    const cand = ctx.state.lines.filter((l) => !l.holder && canFile(ctx, l).ok)
      .sort((x, y) => Number(lostAt.has(y.id)) - Number(lostAt.has(x.id)) || fileableHearing(ctx, x)! - fileableHearing(ctx, y)!);
    for (const l of cand.slice(0, 4)) {
      const me = playerFighter(ctx), p = chance(ctx, me, holderEntry(ctx, l)), H = fileableHearing(ctx, l)!;
      if (p < 0.4) continue;
      const lost = lostAt.get(l.id);
      out.push({
        span: H - CLOSE - now < SHIFTS_PER_DAY ? "tonight" : "week", mark: true, charge: CLAIM_CHARGE, go: { place: ID, sub: "board" }, from: AUDIT,
        text: `Take Line ${l.id} back for the town. ${lost !== undefined ? `The Audit took it ${hourLabel(ctx, lost)}` : "The Company holds it"}, and it can be claimed in the ordinary way at its hearing, ${hourLabel(ctx, H)}: ${me.name} against the ${holderLabel(ctx, l)}, form ${Math.round(p * 100)}%. A claim costs ${CLAIM_CHARGE} charge and ${CLAIM_FEE} cr`,
        pay: `Line ${l.id} (${GOOD_LABEL[l.good]}) the town's again. Held at the gates, it is entered in the Register with your crew`,
      });
      break;
    }
  }
  if (ownLine) out.push(ownLine);
  // A machine already stood is a reminder, so it comes after the jobs still to do.
  const stood = open.find((f) => sl.stands?.[f.id] && auditLine(ctx, f)?.holder !== crew);
  if (stood) {
    const line = auditLine(ctx, stood);
    if (line) out.push({ span: span(stood.shift), text: `${stood.b.name} stands for ${crewName(ctx, line.holder)} at Line ${line.id}, heard ${hourLabel(ctx, stood.shift)}. Against a Class ${stood.a.grade ?? "?"} ${stood.a.kind}, form ${Math.round(chance(ctx, stood.b, stood.a) * 100)}%`, pay: `Line ${line.id} stays the town's`, charge: 0, go: { place: ID, sub: "board" }, from: AUDIT });
  }
  return out;
}

// ---------------------------------------------------------------- the Audit, the whistle

export function onAudit(ctx: Ctx): void {
  const sl = slice(ctx);
  for (const l of ctx.state.lines) { l.holder = null; delete l.heldSince; }
  sl.claims = [];
  sl.stands = {};
  sl.counter = {};
  sl.scouted = {};
  for (const id of Object.keys(sl.fires ?? {})) delete ctx.state.flags[fireFlag(id)];
  sl.fires = {};
  ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.by !== ID);
  ctx.notice("At the Audit every line returns to its Company gang. Claims are struck off.", { cause: "The Company", place: ID });
}

export function whistle(ctx: Ctx): void {
  tendFires(ctx);
  strikeCrewClaims(ctx);
  fightDue(ctx);
  strikeCrewClaims(ctx);
  auditResults(ctx);
  const now = ctx.state.clock.shift;
  ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.by !== ID || f.shift >= now - SHIFTS_PER_WEEK);
  refreshOpen(ctx);
  companyCounterClaims(ctx);
  simFile(ctx);
  // A fourth whistle on Saturdays, by the town's resolution: the crews' keepers look at the board a second time at 22.00.
  if (ctx.mod(MOD.fourthWhistle, 0) >= 1 && ctx.day() === 5 && ctx.whistle() === 2) simFile(ctx);
  postReady(ctx);
  simStrays(ctx);
}

// ---------------------------------------------------------------- docket and badge

export function docket(ctx: Ctx): DocketLine[] {
  const out: DocketLine[] = [];
  const now = ctx.state.clock.shift;
  const crew = ctx.state.player.crewId;
  const span = (H: number): DocketLine["span"] => (H - now <= SHIFTS_PER_DAY ? "tonight" : "week");
  const sl = slice(ctx);
  out.push(...auditDocket(ctx));
  for (const c of yourClaims(ctx).slice(0, 2)) {
    const line = ctx.state.lines.find((l) => l.id === c.lineId);
    if (!line) continue;
    const a = playerFighter(ctx, c.machine ?? "bench"), b = holderEntry(ctx, line);
    const p = chance(ctx, a, b);
    out.push({ span: span(c.hearing), text: `${c.who === "you" ? "Your claim" : "Your crew's claim"} on Line ${line.id}, ${c.who === "you" ? "" : `filed by ${whoName(ctx, c.who)}, `}heard ${hourLabel(ctx, c.hearing)}: ${a.name} against ${fighterLabel(b)}, form ${Math.round(p * 100)}%`, pay: `Line ${line.id} makes ${GOOD_LABEL[line.good]}`, charge: 0, go: { place: ID, sub: "board" } });
  }
  for (const line of ctx.state.lines.filter((l) => l.holder === crew)) {
    const cs = claimsFor(ctx, line.id).filter((c) => c.crewId !== crew);
    const co = cs.find((c) => c.crewId === "company");
    if (!cs.length) continue;
    const H = cs[0].hearing;
    out.push({ span: span(H), text: co ? `Line ${line.id} faces a Company claim, Class ${co.grade} ${line.gang.kind}, ${hourLabel(ctx, H)}. ${machineOf(ctx, sl.keeperIs).name} stands for it` : `Line ${line.id} faces ${cs.length} claim${cs.length > 1 ? "s" : ""} at ${hourLabel(ctx, H)}. ${machineOf(ctx, sl.keeperIs).name} stands for it`, pay: `keep Line ${line.id} (${GOOD_LABEL[line.good]})`, mark: true, charge: 0, go: { place: ID, sub: "board" } });
    if (out.length >= 4) break;
  }
  // In the march the Audit's line above offers the claim on a Company line, as taking it back for the town.
  if (!yourClaims(ctx).length && !march(ctx)) {
    const cand = ctx.state.lines.filter((l) => canFile(ctx, l).hearing !== null && l.holder !== crew && !claimsFor(ctx, l.id).some((c) => c.crewId === crew))
      .sort((x, y) => (fileableHearing(ctx, x) ?? 1e9) - (fileableHearing(ctx, y) ?? 1e9));
    let tries = 0;
    for (const l of cand) {
      if (tries++ >= 3) break;
      const p = chance(ctx, playerFighter(ctx), holderEntry(ctx, l));
      if (p < 0.4) continue;
      const H = fileableHearing(ctx, l)!;
      out.push({ span: span(H), text: `Line ${l.id} hearing ${hourLabel(ctx, H)}: ${holderLabel(ctx, l)}. Form guide ${Math.round(p * 100)}%; a claim costs ${CLAIM_CHARGE} charge and ${CLAIM_FEE} cr`, pay: `Line ${l.id} makes ${GOOD_LABEL[l.good]}`, charge: CLAIM_CHARGE, go: { place: ID, sub: "board" } });
      break;
    }
  }
  const s = denned(ctx)[0];
  if (s) out.push({ span: "tonight", text: `Stray ${s.name} (Class ${s.grade} ${s.kind}) denned by Line ${s.lineId}: clear it for ${STRAY_CHARGE} charge`, pay: `bounty ${s.bounty ?? 0} cr and its hoard (${hoardText(s)})`, charge: STRAY_CHARGE, go: { place: ID, sub: "board" } });
  return out.slice(0, 6);
}

export function badge(ctx: Ctx): string | undefined {
  const now = ctx.state.clock.shift;
  const today = ctx.state.fixtures.filter((f) => f.by === ID && !f.result && f.shift > now && ctx.day(f.shift) === ctx.day(now) && f.shift - now < SHIFTS_PER_DAY);
  const n = new Set(today.map((f) => lineOfFixture(f))).size;
  return n ? `${n} today` : undefined;
}

// ---------------------------------------------------------------- a board mid-era, for #lines/demo

export function setupDemo(ctx: Ctx): void {
  const sl = slice(ctx);
  if (sl.demo) return;
  sl.demo = true;
  const now = ctx.state.clock.shift;
  const crews = (ctx.state.crews ?? []).filter((c) => !c.isPlayers).map((c) => c.id);
  // Some lines already in crews' hands, as if earlier hearings had gone their way.
  ["12-A", "17-B", "23-A", "7-C"].forEach((id, i) => {
    const l = ctx.state.lines.find((x) => x.id === id);
    if (l && !l.holder && crews[i % crews.length]) { l.holder = crews[i % crews.length]; l.heldSince = now - SHIFTS_PER_WEEK * (1 + (i % 2)); }
  });
  // A finished hearing of yours: your machine against the gang on the easiest line, fought at this whistle.
  const easy = [...ctx.state.lines].filter((l) => l.holder !== ctx.state.player.crewId).sort((x, y) => classIdx(x.gang.grade) - classIdx(y.gang.grade))[0];
  if (easy) {
    // As if the gang had taken it back at its last hearing.
    easy.holder = null;
    delete easy.heldSince;
    const gone = new Set(sl.claims.filter((c) => c.lineId === easy.id).map((c) => c.fixtureId));
    sl.claims = sl.claims.filter((c) => c.lineId !== easy.id);
    ctx.state.fixtures = ctx.state.fixtures.filter((f) => f.result || !gone.has(f.id));
    const c: Claim = { id: `c${ctx.state.clock.era}.${easy.id}.${now}.${ctx.state.player.crewId}`, lineId: easy.id, crewId: ctx.state.player.crewId, who: "you", machine: "bench", hearing: now, filed: now - 6 };
    const fx: Fixture = { id: fixtureId(ctx, c), shift: now, title: `Hearing, Line ${easy.id}`, by: ID, a: playerFighter(ctx), b: holderEntry(ctx, easy), seed: ctx.seedFor(`lines.demo.${easy.id}`), stake: `Line ${easy.id} (${GOOD_LABEL[easy.good]})` };
    c.fixtureId = fx.id;
    sl.claims.push(c);
    ctx.state.fixtures.push(fx);
    sl.stats.filed++;
    fightDue(ctx);
  }
  // A pending claim of yours on the next line you could take.
  const next = ctx.state.lines.filter((l) => canFile(ctx, l).hearing !== null && l.holder !== ctx.state.player.crewId && !l.holder)
    .sort((x, y) => classIdx(x.gang.grade) - classIdx(y.gang.grade))[0];
  if (next) fileClaim(ctx, next.id, "bench", { free: true });
  // The other crews at the board.
  for (let i = 0; i < 4; i++) simFile(ctx, 2);
  companyCounterClaims(ctx);
  postReady(ctx);
}
