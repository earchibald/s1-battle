/**
 * The Offices in the town: which department is open tonight, what the mains have done to it, clocking in and out, what a visit
 * pays, memos, and what the other residents brought out. DOM-free: the view calls these and redraws.
 */
import { DEED, EV, MOD } from "../../core/keys";
import type { Article, Ctx, DocketLine } from "../../core/types";
import * as E from "./model";
import type { DeptGen, Done, MemoKind, Person, Plan, Visit } from "./model";

export interface Dept { id: string; name: string; floor: string; head: string; filed: string; gen: DeptGen; basement?: boolean }
const D = (id: string, name: string, floor: string, head: string, filed: string, docs: string[], forms: MemoKind[], prizes: string[], mult = 1): Dept =>
  ({ id, name, floor, head, filed, gen: { docs, forms, prizes, mult } });
/** One department a week, so there is a new strongroom to open every Monday. */
export const ROTA: Dept[] = [
  D("enquiries", "Enquiries", "Ground floor", "the Head Commissionaire", "The visitors' book, Lost Property dockets and the out-tray for memos.",
    ["visitors' book page", "lost property docket", "routing slip", "sign table"], ["stocktake"], ["long-case clock", "bound visitors' book", "Company crest"]),
  D("post", "The Post Room", "Ground floor", "the Postmaster", "Routing slips for every hall, and the franking ledger.",
    ["routing slip", "franking ledger page", "postal order stub", "sign table"], ["stocktake"], ["sorting-frame nameboard", "great post ledger", "letter scales"]),
  D("timekeeper", "The Timekeeper's Office", "First floor", "the Timekeeper", "Timetables of the lines and of the tides.",
    ["timetable fragment", "tide table", "shift roster", "clocking sheet"], ["retiming"], ["master clock", "great time book", "brass hooter"]),
  D("accounts", "Accounts", "First floor", "the Chief Cashier", "Counter ledgers and the dock books.",
    ["ledger page", "dock book page", "counter ledger page", "cost sheet"], ["stocktake"], ["great ledger", "adding machine", "Chief Cashier's chair"]),
  D("personnel", "Personnel", "Second floor", "the Staff Officer", "Class plates and the records of Company units.",
    ["class plate record", "unit record card", "service sheet", "sign table"], ["worksOrder"], ["long-service board", "Chairman's portrait", "roll of honour"]),
  D("drawing", "The Drawing Office", "Second floor", "the Chief Draughtsman", "Floor plans and blueprints of every wing.",
    ["floor plan", "tracing", "survey sheet", "sign table"], ["survey"], ["master plan of the works", "drawing-office model", "brass theodolite"]),
  D("registry", "Registry", "Second floor", "the Registrar", "The Minutes, the works' files and the variation order.",
    ["page of the Minutes", "variation order", "works' file page", "deed copy"], ["worksOrder"], ["Minute book", "Company seal press", "deed box"]),
  D("secretary", "The Secretary's Office", "Board floor", "the Company Secretary", "The resolution, and a copy of every form the Company prints.",
    ["draft resolution", "board paper", "share register page", "page of the Minutes"], ["retiming", "stocktake", "survey", "worksOrder"], ["Chairman's portrait", "boardroom clock", "Company seal"]),
];
export const BASEMENT: Dept = {
  ...D("boiler", "The Boiler House", "Basement", "the Chief Engineer", "The mains' files and the train's order book. Articles here are valued a quarter dearer.",
    ["main's file page", "order book page", "boiler log", "pump chart"], ["mainsOrder"], ["vault ledger", "brass pressure gauge", "bound order book"], 1.25),
  basement: true,
};
export function deptById(id: string): Dept { return [...ROTA, BASEMENT].find((d) => d.id === id) ?? ROTA[0]!; }

export const MEMO: Record<MemoKind, { title: string; does: string }> = {
  retiming: { title: "Re-timing", does: "One line's hearing slips one shift for the rest of the week." },
  stocktake: { title: "Stocktake", does: "What is on one line's dock and in its bin is posted to every board for three shifts." },
  survey: { title: "Survey", does: "Three uncharted halls beside a hall you choose go on your crew's chart." },
  worksOrder: { title: "Works order", does: "A sealed door stands open for six shifts, for every crew." },
  mainsOrder: { title: "Mains order", does: "One main holds a setting for a week, whatever the town voted." },
};
export const TENDER_NOTE: Record<string, string> = {
  trolley: "The issue sack truck. Carries two and shields once. Stops at a shut door.",
  porter: "Carries four. A jack for one door or strongbox, without a sound.",
  sneak: "Carries one. A strong lamp, three quiet acts, a saw with two cuts.",
  fixer: "Carries two. A saw with three cuts: two for the strongroom, one to spare.",
  lantern: "Carries two. The strongest lamp, and a horn to send the watchman elsewhere.",
  shover: "Carries one. Holds any machine still and jacks two locks. Not quiet.",
  herald: "Carries two. Three blasts of the horn.",
};

export interface DebriefItem { name: string; value: number; via: "tube" | "carried"; fate: "sold" | "kept" | "out-tray" }
export interface Debrief {
  shift: number; dept: string; how: string; shownOut: boolean; items: DebriefItem[]; wages: number; pay: number; credits: number; charge: number;
  turns: number; walks: number; boxesLeft: number; fell: { name: string; value: number }[]; tape: number; strongroom: boolean; memos: MemoKind[]; register: string[];
}
export interface Slice {
  tender: string;
  /** Tonight's department as callers have left it. Cleared at the whistle. */
  night: { shift: number; dept: string; visit: Visit; card: string; opened: boolean } | null;
  inside: boolean;
  log: string[];
  debrief: Debrief | null;
  outTray: { kind: MemoKind; from: string; shift: number }[];
  posted: { kind: MemoKind; target: string; shift: number }[];
  /** Departments whose strongroom you have opened this era. */
  opened: string[];
  history: { shift: number; dept: string; pay: number; charge: number; shownOut: boolean }[];
  callers: { shift: number; who: string; text: string }[];
  best: number;
  era: number;
}
export function sl(ctx: Ctx): Slice {
  return ctx.place<Slice>("offices", () => ({ tender: "fixer", night: null, inside: false, log: [], debrief: null, outTray: [], posted: [], opened: [], history: [], callers: [], best: 0, era: ctx.state.clock.era }));
}

// ---- tonight

export function basementOpen(ctx: Ctx): boolean { return ctx.mod(MOD.basementDry, 0) > 0 || ctx.week() >= 6; }
/** The department open in the week of a shift. A new era starts the clock again, so the shift before shift 0 is the old era's last week. */
export function rotaDept(ctx: Ctx, shift?: number): Dept {
  const w = ctx.week(shift) - 1;
  return ROTA[((w % ROTA.length) + ROTA.length) % ROTA.length]!;
}
/** The town's charter for the first floor (flag "offices.firstFloor") keeps one first-floor department open every week beside the rota's. */
export function firstFloorDept(ctx: Ctx): Dept | null {
  if (!ctx.state.flags["offices.firstFloor"]) return null;
  const rota = rotaDept(ctx), pair = ROTA.filter((d) => d.floor === "First floor");
  const turn = pair[ctx.week() % pair.length];
  return (turn && turn.id !== rota.id ? turn : pair.find((d) => d.id !== rota.id)) ?? null;
}
/** The rota's department first and the basement last. */
export function openTonight(ctx: Ctx): Dept[] {
  const out = [rotaDept(ctx)], ff = firstFloorDept(ctx);
  if (ff) out.push(ff);
  if (basementOpen(ctx)) out.push(BASEMENT);
  return out;
}
const modOn = (ctx: Ctx, key: string) => ctx.mod(key, 0) >= 1;
const causeOf = (ctx: Ctx, key: string) => ctx.state.mods.find((m) => m.key === key)?.cause ?? "the town";
/** What the town's deeds below and in here have done to one department (set by the State of the Works), each with its cause. */
export function knockOns(ctx: Ctx, dept: Dept): { id: "shelves" | "watchDouble" | "auditClerk" | "officeOpen"; label: string; text: string; cause: string }[] {
  const out: ReturnType<typeof knockOns> = [];
  const k = (what: string) => `offices.${what}.${dept.id}`;
  if (modOn(ctx, k("shelves"))) out.push({ id: "shelves", label: "OPEN SHELVES", text: `Two of ${dept.name}'s files wait on the shelf by the lift.`, cause: causeOf(ctx, k("shelves")) });
  if (modOn(ctx, k("watchDouble"))) out.push({ id: "watchDouble", label: "WATCHMAN", text: "He is doubling his round here: he does not sit down in his cubby.", cause: causeOf(ctx, k("watchDouble")) });
  if (modOn(ctx, k("auditClerk"))) out.push({ id: "auditClerk", label: "AUDIT CLERK", text: `The Audit clerk has moved in: your card here is ${AUDIT_BOXES} boxes short.`, cause: causeOf(ctx, k("auditClerk")) });
  const office = dept.floor === "Second floor" ? ctx.state.mods.find((m) => m.key.startsWith("offices.officeOpen.") && m.value >= 1) : undefined;
  if (office) out.push({ id: "officeOpen", label: "HEAD'S OFFICE", text: "The far door of room 5 stands open: the back office needs no key.", cause: office.cause });
  return out;
}
export const AUDIT_BOXES = 2;
export interface Condition { on: boolean; label: string; text: string }
/** What the mains have done to the Offices tonight, and what the town's deeds have done to one department. */
export function conditions(ctx: Ctx, dept?: Dept): Condition[] {
  const lamp = ctx.mod(MOD.lamp, 0), rough = ctx.mod(MOD.machinesRough, 1), dry = ctx.mod(MOD.basementDry, 0) > 0, lost = ctx.mod(MOD.lostProperty, 0) > 0;
  const ff = firstFloorDept(ctx);
  return [
    ...(ff ? [{ on: true, label: "FIRST FLOOR", text: `The first floor is open by the town's charter: ${ff.name} takes callers this week beside the rota's department.` }] : []),
    ...(dept ? knockOns(ctx, dept).map((x) => ({ on: true, label: x.label, text: `${x.text} (${x.cause})` })) : []),
    { on: lamp > 0, label: "LIGHTS", text: lamp > 0 ? `The lights are on: your tender's lamp counts ${lamp} higher tonight.` : "The lights are off: you see by the tender's lamp alone." },
    { on: rough > 1, label: "MACHINES", text: rough > 1 ? `The shutters are open: a machine runs rough in ${Math.round(Math.min(0.9, E.ROUGH * rough) * 100)} turns in 100, not 33.` : "Machines keep their rounds: one runs rough in a third of turns." },
    { on: dry, label: "BASEMENT", text: dry ? "The basement is dry: the Boiler House is open tonight, with dearer articles and the mains' files." : basementOpen(ctx) ? "The Boiler House in the basement is open." : "The basement is shut until week 6, or sooner if the town puts the pumps on the levels." },
    { on: lost, label: "LOST PROPERTY", text: lost ? "Lost Property is full: a stamp, a punch card and one other thing wait on the shelf by the lift." : "Lost Property is empty: the shelf by the lift is bare." },
  ];
}
function nightOpts(ctx: Ctx, dept?: Dept): E.NightOpts {
  const ko = dept ? knockOns(ctx, dept).map((x) => x.id) : [];
  return { rough: E.ROUGH * ctx.mod(MOD.machinesRough, 1), lampBonus: Math.max(0, Math.round(ctx.mod(MOD.lamp, 0))), publicRounds: true, book: true, shelf: ctx.mod(MOD.lostProperty, 0) > 0,
    ...(ko.includes("watchDouble") ? { noRest: true } : {}), ...(ko.includes("shelves") && dept ? { openShelves: dept.gen } : {}) };
}
/** A department's rooms and its night, as the town's deeds have left them. */
function newNight(ctx: Ctx, dept: Dept, party: Person[]): Visit {
  const [layout, night] = seeds(ctx, dept);
  const rooms = E.genDepartment(layout, night, dept.gen);
  if (knockOns(ctx, dept).some((x) => x.id === "officeOpen")) rooms[5]!.door = null;
  return E.newVisit(night, rooms, party, nightOpts(ctx, dept));
}
function seeds(ctx: Ctx, dept: Dept): [number, number] {
  const c = ctx.state.clock, di = [...ROTA, BASEMENT].indexOf(dept);
  return [E.hash32(ctx.state.seed, c.era * 100 + di), E.hash32(ctx.state.seed, c.era * 100000 + c.shift * 16 + di)];
}
/** A department as it stands tonight, with nobody in it: for the briefing sheet. Not stored. */
export function preview(ctx: Ctx, dept: Dept): Visit {
  const S = sl(ctx);
  if (S.night && S.night.shift === ctx.state.clock.shift && S.night.dept === dept.id) return S.night.visit;
  return newNight(ctx, dept, []);
}
export function me(ctx: Ctx): Person | null {
  const S = sl(ctx);
  if (!S.inside || !S.night) return null;
  return S.night.visit.people.find((p) => p.you && p.out === null) ?? null;
}
function say(ctx: Ctx, lines: string[]): void {
  const S = sl(ctx);
  S.log.push(...lines);
  if (S.log.length > 60) S.log.splice(0, S.log.length - 60);
}

// ---- a visit

export function clockIn(ctx: Ctx, deptId: string): Done {
  const S = sl(ctx), dept = deptById(deptId);
  if (S.inside) return { ok: false, text: ["You are clocked in already."] };
  if (!openTonight(ctx).some((d) => d.id === dept.id)) return { ok: false, text: [`${dept.name} is not open tonight.`] };
  if (!ctx.spendCharge(E.CH_IN, "Offices: clocking in")) return { ok: false, text: [`Clocking in takes ${E.CH_IN} charge.`] };
  const opts = nightOpts(ctx, dept), you = E.newPerson("you", S.tender, true, opts.lampBonus);
  const audit = knockOns(ctx, dept).some((x) => x.id === "auditClerk");
  if (audit) you.boxes = Math.max(4, you.boxes - AUDIT_BOXES);
  if (S.night && S.night.shift === ctx.state.clock.shift && S.night.dept === dept.id) {
    // The relay: the rooms are as the last caller left them, and the watchman is where he had got to.
    const s = S.night.visit;
    s.people = []; s.hunt = []; s.home = null;
    E.join(s, you);
    S.night.card = "";
  } else {
    S.night = { shift: ctx.state.clock.shift, dept: dept.id, visit: newNight(ctx, dept, [you]), card: "", opened: false };
  }
  S.inside = true; S.debrief = null;
  S.log = [`${ctx.when()}. Clocked in at ${dept.name}, ${dept.floor.toLowerCase()}, with the ${S.tender}. Card of ${you.boxes} boxes issued${audit ? ", by the Audit clerk" : ""}.`,
    "The watchman's book hangs by the lift, and tonight's rounds are on the briefing sheet."];
  return { ok: true, text: S.log };
}
/** Notes the strongroom the moment its seal gives, by whatever means. */
function watchStrongroom(ctx: Ctx): void {
  const S = sl(ctx), n = S.night;
  if (!n || n.opened || !E.strongroomOf(n.visit).open) return;
  n.opened = true;
  const dept = deptById(n.dept);
  ctx.emit(EV.strongroom, { who: "you", dept: dept.id });
  ctx.count(DEED.strongroom(dept.id), "you");
  ctx.enter(`Opened the strongroom in ${dept.name}`, ctx.state.player.name, { place: "offices" });
}
/** Bring the place up to date with a visit played on the model directly (the scripted caller in the check). */
export function sync(ctx: Ctx): void {
  const S = sl(ctx);
  if (!S.inside || !S.night) return;
  watchStrongroom(ctx);
  if (S.night.visit.people.some((q) => q.you && q.out !== null)) settle(ctx);
}
function after(ctx: Ctx, boxesBefore: number, kind: "T" | "W"): void {
  const S = sl(ctx), n = S.night!, p = n.visit.people.find((q) => q.you)!;
  if (boxesBefore > 0 && p.boxes < boxesBefore) n.card += kind;
  watchStrongroom(ctx);
  if (p.out !== null) settle(ctx);
}
export function playTurn(ctx: Ctx, plan: Plan): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit, plans = { [p.name]: { me: plan.me.map((a) => [a[0], a[1]] as E.Act), bot: plan.bot ? ([...plan.bot] as E.BotAct) : null } };
  const errs = E.checkPlans(s, plans);
  if (errs.length) return { ok: false, text: errs };
  const cost = E.turnCharge(s, p, plans[p.name]!);
  if (ctx.state.player.charge < cost) return { ok: false, text: [`A further turn in this room takes ${cost} charge, and you have none.`] };
  const boxes = p.boxes, turn = p.turns + 1, where = s.rooms[p.room]!.name;
  const out = E.resolve(s, plans);
  if (p.boxes === boxes) return { ok: false, text: out };
  ctx.spendCharge(cost, "Offices: a further turn");
  say(ctx, [`TURN ${turn}, ${where}.`, ...out]);
  after(ctx, boxes, "T");
  return { ok: true, text: out };
}
export function walk(ctx: Ctx, to: number | "back", useKey = false): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit, j = to === "back" ? s.rooms[p.room]!.back : to;
  const cost = j === null ? 0 : E.walkCharge(p, j);
  if (ctx.state.player.charge < cost) return { ok: false, text: [`A room you have not been in takes ${cost} charge.`] };
  const boxes = p.boxes;
  const d = E.go(s, [p.name], to, useKey);
  if (!d.ok) return d;
  ctx.spendCharge(cost, "Offices: a new room");
  say(ctx, d.text);
  after(ctx, boxes, "W");
  return d;
}
export type FreeAct = "stow" | "load" | "drop" | "tube" | "tubeBest" | "clock" | "offShelf" | "leave";
export function free(ctx: Ctx, what: FreeAct, id?: string): Done {
  const S = sl(ctx), p = me(ctx);
  if (!p || !S.night) return { ok: false, text: ["You are not clocked in."] };
  const s = S.night.visit;
  let d: Done;
  if (what === "stow") d = E.stow(s, p);
  else if (what === "load") d = E.load(s, p, id!);
  else if (what === "drop") d = E.drop(s, p, id!);
  else if (what === "tube") d = E.tube(s, p, [id!]);
  else if (what === "tubeBest") {
    const best = E.carried(p).filter((a) => a.tube && a.hands === 1).sort((x, y) => y.value - x.value).slice(0, E.TUBE - (p.tubed[String(p.room)] ?? 0));
    d = best.length ? E.tube(s, p, best.map((a) => `#${a.id}`)) : { ok: false, text: ["Nothing you carry will go up this tube."] };
  } else if (what === "clock") d = E.punchClock(s, p);
  else if (what === "offShelf") d = E.offShelf(s, p, id!);
  else d = E.leave(s, p);
  if (d.ok) { say(ctx, d.text); if (p.out !== null) settle(ctx); }
  return d;
}

const keeper = (a: E.Art) => a.hands === 2 || E.kindOf(a) === "furniture";

/** The visit is over: value what came out, pay it, and write the docket. */
export function settle(ctx: Ctx): void {
  const S = sl(ctx), n = S.night;
  if (!n) return;
  const s = n.visit, p = s.people.find((q) => q.you)!, dept = deptById(n.dept), pl = ctx.state.player;
  const shownOut = p.out === "shown out";
  const items: DebriefItem[] = [], memos: MemoKind[] = [], register: string[] = [];
  let credits = p.wages, tape = 0;
  const each = (a: E.Art, via: "tube" | "carried") => {
    if (a.name === "door key") return;
    if (a.memo && a.stamped) { S.outTray.push({ kind: a.memo, from: dept.name, shift: ctx.state.clock.shift }); memos.push(a.memo); items.push({ name: `${a.name}, stamped`, value: a.value, via, fate: "out-tray" }); return; }
    if (a.name === "punch tape") tape += 1;
    if (keeper(a)) {
      const art: Article = { id: `ofc-${ctx.state.clock.era}-${ctx.state.clock.shift}-${a.id}`, name: a.name, worth: a.value, from: `The Offices, ${dept.name}`,
        docket: `${a.name}. Out of ${dept.name} by the lift, ${ctx.when()}. Valued at ${a.value} cr.` };
      pl.articles.push(art);
      items.push({ name: a.name, value: a.value, via, fate: "kept" });
    } else { credits += a.value; items.push({ name: a.name, value: a.value, via, fate: "sold" }); }
  };
  for (const a of p.sent) each(a, "tube");
  if (!shownOut) for (const a of E.carried(p)) each(a, "carried");
  const strongroom = n.opened && !S.opened.includes(dept.id) && E.strongroomOf(s).open;
  if (strongroom) { S.opened.push(dept.id); tape += 2; register.push(`Opened the strongroom in ${dept.name}`); }
  const pay = E.pay(p);
  ctx.addCredits(credits, "Offices: a visit");
  pl.punchTape += tape;
  if (pay > S.best && !shownOut) {
    S.best = pay;
    ctx.enter("Most brought out of the Offices in one visit", `${pl.name}, ${pay} cr`, { record: true, place: "offices" });
    register.push(`Most brought out in one visit: ${pay} cr`);
  }
  S.debrief = { shift: ctx.state.clock.shift, dept: dept.id, how: E.howLeft(p), shownOut, items, wages: p.wages, pay, credits, charge: p.charge, turns: p.turns, walks: p.walks,
    boxesLeft: p.boxes, fell: p.fell.map((a) => ({ name: a.name, value: a.value })), tape, strongroom, memos, register };
  S.history.push({ shift: ctx.state.clock.shift, dept: dept.id, pay, charge: p.charge, shownOut });
  if (S.history.length > 20) S.history.splice(0, S.history.length - 20);
  S.inside = false;
  say(ctx, [shownOut ? `Shown out of ${dept.name}. Wages and what went up the tube are yours: ${pay} cr for ${p.charge} charge.` : `Clocked out of ${dept.name}: ${pay} cr for ${p.charge} charge.`]);
  ctx.notice(shownOut ? `You were shown out of ${dept.name} by the night watchman, keeping ${pay} cr of wages and tubed paper.` : `You brought ${pay} cr out of ${dept.name} for ${p.charge} charge.`, { place: "offices", cause: pl.name });
  ctx.emit(EV.visit, { who: "you", pay, charge: p.charge, shownOut, dept: dept.id });
}
/** Sell something carried home from the Offices at the gatehouse hatch, for its valuation. */
export function sell(ctx: Ctx, id: string): boolean {
  const pl = ctx.state.player, i = pl.articles.findIndex((a) => a.id === id);
  if (i < 0) return false;
  const [a] = pl.articles.splice(i, 1);
  ctx.addCredits(a!.worth, "Offices: sold at the hatch");
  return true;
}

// ---- memos

export interface Target { id: string; label: string }
export function memoTargets(ctx: Ctx, kind: MemoKind): Target[] {
  const lines = ctx.state.lines ?? [];
  if (kind === "retiming" || kind === "stocktake") return lines.map((l) => ({ id: l.id, label: `Line ${l.id}` }));
  if (kind === "survey") return [...new Set(lines.map((l) => l.district))].map((d) => ({ id: d, label: `District ${d}` }));
  if (kind === "worksOrder") return [3, 6, 9, 12].map((l) => ({ id: `level${l}`, label: `The sealed door on Level ${l}` }));
  return [["conveyor", "lines", "Conveyor to the lines"], ["conveyor", "gate", "Conveyor to the gate"], ["pumps", "wells", "Pumps on the wells"], ["pumps", "levels", "Pumps on the levels"],
    ["dampers", "lines", "Dampers on the lines"], ["dampers", "town", "Dampers on the town"], ["shutters", "shut", "Shutters shut"], ["shutters", "open", "Shutters open"]]
    .map(([m, st, label]) => ({ id: `${m}:${st}`, label: label! }));
}
/** Post a stamped form from the out-tray. One memo a whistle: the board has one frame for your Branch. */
export function postMemo(ctx: Ctx, index: number, target: Target): Done {
  const S = sl(ctx), form = S.outTray[index];
  if (!form) return { ok: false, text: ["No such form in the out-tray."] };
  if (S.posted.some((m) => m.shift === ctx.state.clock.shift)) return { ok: false, text: ["Your Branch has a memo on the board this shift already. Post the next after the whistle."] };
  S.outTray.splice(index, 1);
  S.posted.push({ kind: form.kind, target: target.label, shift: ctx.state.clock.shift });
  if (S.posted.length > 12) S.posted.splice(0, S.posted.length - 12);
  const crew = ctx.crew(ctx.state.player.crewId)?.name ?? "your Branch";
  ctx.notice(`MEMO, ${MEMO[form.kind].title}: ${target.label}. Stamped in ${form.from} and posted by ${crew}. ${MEMO[form.kind].does}`, { place: "offices", cause: ctx.state.player.name, kind: "board" });
  const [main, setting] = target.id.split(":");
  ctx.emit(EV.memo, { who: "you", kind: form.kind, target: target.id, label: target.label, main: form.kind === "mainsOrder" ? main : undefined, setting: form.kind === "mainsOrder" ? setting : undefined, crewId: ctx.state.player.crewId });
  return { ok: true, text: [`Posted: ${MEMO[form.kind].title}, ${target.label}.`] };
}

// ---- the whistle

const FOUND = ["a ledger page", "two routing slips", "a blueprint", "a desk lamp", "a tin of tea and a timetable fragment", "a hat stand", "a brass inkstand", "three reels of punch tape", "a wall clock"];

export function whistle(ctx: Ctx): void {
  const S = sl(ctx), st = ctx.state;
  if (S.era !== st.clock.era) { S.era = st.clock.era; S.opened = []; S.best = 0; }
  // Anyone still inside at the whistle is shown out with the day shift: wages and the tube are kept, hands are not.
  if (S.inside && S.night) {
    const p = S.night.visit.people.find((q) => q.you && q.out === null);
    if (p) {
      p.out = "shown out"; p.fell.push(...p.hands); p.hands = [];
      say(ctx, ["The whistle. The day shift came in and you were shown out with what the tube had taken."]);
      settle(ctx);
      if (S.debrief) S.debrief.how = "shown out at the whistle, with the day shift";
    }
    S.inside = false;
  }
  S.night = null;
  // The other callers. A clerk goes most nights; the die says how it went.
  const rnd = ctx.rng("offices.callers"), dept = rotaDept(ctx, st.clock.shift - 1);
  const clerks = st.residents.filter((r) => r.habit === "clerk" && !r.isPlayer);
  let went = 0;
  for (const r of clerks) {
    if (went >= 3 || rnd() > 0.4) continue;
    went += 1;
    const die = 1 + Math.floor(rnd() * 6), charge = 17 + Math.floor(rnd() * 6);
    let pay: number, text: string, shownOut = false;
    if (die === 1) {
      shownOut = true; pay = 30 + Math.floor(rnd() * 90);
      text = `${r.name} was shown out of ${dept.name} by the night watchman, with ${pay} cr of paper already up the tube.`;
    } else if (die <= 4) {
      pay = 280 + Math.floor(rnd() * 260);
      text = `${r.name} brought ${FOUND[Math.floor(rnd() * FOUND.length)]} out of ${dept.name}: ${pay} cr for ${charge} charge.`;
    } else if (die === 5) {
      pay = 460 + Math.floor(rnd() * 220);
      text = `${r.name} finished a seal in ${dept.name} and drew the wage packet: ${pay} cr in all for ${charge} charge.`;
    } else {
      pay = 720 + Math.floor(rnd() * 280);
      const prize = dept.gen.prizes[Math.floor(rnd() * dept.gen.prizes.length)]!;
      text = `${r.name} opened the strongroom in ${dept.name} and walked the ${prize} out by the lift: ${pay} cr for ${charge} charge.`;
      const n = ctx.count(DEED.strongroom(dept.id), r.id);
      ctx.enter(`Opened the strongroom in ${dept.name}`, r.name, { place: "offices" });
      ctx.emit(EV.strongroom, { who: r.id, dept: dept.id });
      if (n === 1) text += " The first this era.";
    }
    // The board carries the first caller of the shift and every strongroom; the rest are on the Offices' own list.
    if (went === 1 || die === 6) ctx.notice(text, { cause: r.name, place: "offices", kind: "board" });
    ctx.emit(EV.visit, { who: r.id, pay, charge, shownOut, dept: dept.id });
    S.callers.push({ shift: st.clock.shift, who: r.name, text });
  }
  if (S.callers.length > 12) S.callers.splice(0, S.callers.length - 12);
  if (ctx.day() === 0 && ctx.whistle() === 0) {
    const d = rotaDept(ctx);
    ctx.notice(`The Offices: ${d.name} is open at night this week. Filed there: ${d.filed}`, { place: "offices", cause: "The Company", kind: "board" });
  }
}

// ---- the docket

/** What a careful caller alone brings out, from scripts/works-offices-check.ts. Printed on the briefing sheet and the docket. */
export const TYPICAL = { pay: 500, charge: 21, perCharge: 30 };

export function docket(ctx: Ctx): DocketLine[] {
  const S = sl(ctx), out: DocketLine[] = [], dept = rotaDept(ctx), p = me(ctx);
  if (p && S.night) {
    const w = E.walksOut(S.night.visit, p.room);
    out.push({ span: "tonight", text: `You are clocked in at ${deptById(S.night.dept).name}: ${E.num(p.boxes, "box")} left, ${E.num(w, "walk")} to a lift.`, pay: `${E.pay(p)} cr safe so far`, mark: p.boxes <= w + 1, go: { place: "offices" } });
  } else {
    // What the department holds tonight and what a visit has brought this caller, not a rate: a first visit brings out little of it.
    const listed = preview(ctx, dept).rooms.reduce((n, r) => n + r.listed, 0), last = S.history[S.history.length - 1];
    out.push({
      span: "tonight", go: { place: "offices" },
      text: `The Offices: ${dept.name} is open tonight. ${E.CH_IN} charge to clock in and ${E.CH_ROOM} for each room you have not been in: about ${TYPICAL.charge} charge to reach the back office and come out.`,
      pay: `The directory lists about ${listed} cr. You keep what you carry out or send up a tube. ${last ? `Your last visit brought out ${last.pay} cr for ${last.charge} charge.` : "Expect little of it on a first visit."}`,
    });
  }
  if (!S.opened.includes(dept.id)) {
    const first = (ctx.state.counts[DEED.strongroom(dept.id)] ?? []).length === 0;
    out.push({ span: "week", text: `Open the strongroom in ${dept.name} before Monday` + (first ? ": nobody has yet." : "."), pay: "its wage packet (about 140 cr), the prize (about 520 cr), 2 punch tape, the Register", go: { place: "offices" } });
  }
  if (basementOpen(ctx) && !p) out.push({ span: "tonight", text: "The basement is open: the Boiler House holds the mains' files.", pay: "articles a quarter dearer, form M-7 (mains order)", go: { place: "offices", sub: "boiler" } });
  for (const f of S.outTray.slice(0, 2)) out.push({ span: "yours", text: `A stamped ${E.FORMS[f.kind]} is in your out-tray.`, pay: MEMO[f.kind].does, mark: true, go: { place: "offices", sub: "out-tray" } });
  return out;
}
export function badge(ctx: Ctx): string | undefined {
  const S = sl(ctx), p = me(ctx);
  if (p) return `${p.boxes} boxes`;
  if (S.outTray.length) return S.outTray.length === 1 ? "1 memo" : `${S.outTray.length} memos`;
  return undefined;
}

// ---- for screenshots

/** `#offices/demo-out`: the demo visit, then a turn in cover, the walk to the second landing, the tube, and out: the debrief. */
export function demoOut(ctx: Ctx): void {
  const S = sl(ctx);
  if (S.inside || S.debrief) return;
  demo(ctx);
  const cover = S.night!.visit.rooms[6]!.cover[0]!.name;
  playTurn(ctx, { me: [["operate", "time clock"], ["search", "director's desk"], ["hide", cover]], bot: [1, "hold", "floor polisher"] });
  for (let i = 0; i < 3 && me(ctx); i++) walk(ctx, "back");
  if (me(ctx)) { free(ctx, "tubeBest"); free(ctx, "leave"); }
}

/** `#offices/demo`: a visit in progress on turn 4, in the back office, with the watchman and two machines in the room. Spends nothing. */
export function demo(ctx: Ctx): void {
  const S = sl(ctx);
  if (S.inside) return;
  const dept = rotaDept(ctx), [layout, night] = seeds(ctx, dept), opts = nightOpts(ctx);
  const you = E.newPerson("you", "fixer", true, opts.lampBonus);
  const s = E.newVisit(night, E.genDepartment(layout, night, dept.gen), [you], opts);
  for (const r of s.rooms) r.door = null;
  // Three turns on the way in: the drawers of rooms 2, 4 and 5 searched, two papers up the tube from the second landing.
  const loot: E.Art[] = [];
  for (const j of [2, 4, 5]) for (const b of E.boxesOf(s.rooms[j]!).filter((x) => x.open).slice(0, 2)) { loot.push(...b.layers[b.searched]!.filter((a) => a.name !== "door key")); b.searched += 1; }
  const papers = loot.filter((a) => a.tube && a.hands === 1).sort((x, y) => y.value - x.value);
  you.sent = papers.slice(0, 2);
  const rest = loot.filter((a) => !you.sent.includes(a));
  you.pockets = rest.filter((a) => a.hands === 0).slice(0, 2);
  if (!you.pockets.some((a) => a.name === "stamp")) you.pockets = [E.art(E.mkRng(night + 5), "stamp"), ...you.pockets].slice(0, 2);
  const ones = rest.filter((a) => a.hands === 1).sort((x, y) => y.value - x.value);
  you.tender.load = ones.slice(0, 2); you.hands = ones.slice(2, 3);
  Object.assign(you, { room: 6, spot: 0, entered: [0, 1, 2, 3, 4, 5, 6], clocked: [3], boxes: E.CARD + E.CLOCK_ADDS - 9, turns: 3, walks: 6, charge: E.CH_IN + 6 * E.CH_ROOM + 1, tubed: { "3": you.sent.length }, turnsIn: { "2": 1, "4": 1, "5": 1 } });
  s.seen = [0, 1, 2, 3, 4, 5, 6];
  s.watch = 6; s.dir = -1; s.wmRound = [2, 3, 1];
  S.night = { shift: ctx.state.clock.shift, dept: dept.id, visit: s, card: "WWTWWTWTW", opened: false };
  S.inside = true; S.debrief = null; S.tender = "fixer";
  S.log = [`${ctx.when()}. Clocked in at ${dept.name}, ${dept.floor.toLowerCase()}, with the fixer. Card of ${E.CARD} boxes issued.`,
    "TURN 3, drawing office.", "Beat 1.", "You picked up " + (ones[0] ? E.worth(ones[0]) : "a ledger page") + ".", "Beat 2.", "Beat 3.", "The watchman walks on: now in room 6.",
    "Room 6, the back office.", "THE WATCHMAN IS IN THIS ROOM. Nobody walks out until a turn has been played here."];
}
