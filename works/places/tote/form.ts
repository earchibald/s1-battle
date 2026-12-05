/**
 * The form book: what the public knows of a machine, and how a fight went. DOM-free.
 *
 * WHAT IS PUBLIC   A machine's name, owner and crew; its kind as entered on the docket; a Company unit's posted class;
 *                  a resident machine's certificate; every fight it has fought in public, with how each ended and
 *                  what the floor did to it; and the entry it fought with, which is open once the bell has gone.
 * WHAT IS SEALED   The entry for a fight still to come: the 60 points and the rule tree as they stand, and any change
 *                  to them since the machine last fought. The price reads the machine as it last fought in public
 *                  (`seen`), never as it stands. After the bell the board says what a price made from the entries
 *                  as fought would have been.
 *
 * A fight is reported by stepping the engine's own Bout a tick at a time (the fight runFight gives, tick for tick) and
 * reading its events, so the report says who went into the pit and when without parsing any prose.
 */
import { CLASSES, type Fighter } from "../../engine/api";
import { Bout } from "../../engine/fight";
import { clampP, formKey, logit, markOf, sigmoid, type FormRow, type How, type MachineForm, type Side, type ToteState } from "./rules";

export interface SideReport {
  /** Went into the pit; was wrecked. */
  pit: boolean;
  wrecked: boolean;
  /** Seconds at which it was lost. */
  outAt: number;
  /** Put out by the other machine (false: by its own doing or the floor's). */
  byOther: boolean;
  vents: number; shock: number; pad: number;
  /** Share of condition left. */
  cond: number;
}
export interface FightReport {
  winner: Side | null;
  how: How;
  seconds: number;
  a: SideReport;
  b: SideReport;
  /** The engine's own summary, for the fixture's result. */
  summary: string;
}

const newSide = (): SideReport => ({ pit: false, wrecked: false, outAt: 0, byOther: false, vents: 0, shock: 0, pad: 0, cond: 1 });
export const mmss = (sec: number) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const pc = (x: number) => `${Math.round(x * 100)} per cent`;

/** Fight `a` against `b` on a seed and say what happened. The same fight, and the same result, as engine.runFight. */
export function fightReport(a: Fighter, b: Fighter, seed: number): FightReport {
  const bout = new Bout([a, b], seed);
  const sides = [newSide(), newSide()];
  while (!bout.over) {
    for (const e of bout.step()) {
      if (e.type === "trapped") {
        const s = sides[bout.seatOf(e.bot)?.index ?? -1];
        if (s) s[e.trap === "vent" ? "vents" : e.trap] += 1;
      } else if (e.type === "pitted" || e.type === "destroyed") {
        const s = sides[bout.seatOf(e.bot)?.index ?? -1];
        if (!s) continue;
        if (e.type === "pitted") s.pit = true; else s.wrecked = true;
        s.outAt = bout.time;
        s.byOther = !!e.by && e.by !== e.bot;
      }
    }
  }
  const res = bout.result(), wi = bout.winnerIndex();
  sides.forEach((s, i) => { s.cond = bout.seats[i]?.bot.hpFrac ?? 0; });
  const how: How = res.reason === "knockout" ? "ko" : res.reason;
  return { winner: wi === 0 ? "a" : wi === 1 ? "b" : null, how, seconds: res.seconds, a: sides[0]!, b: sides[1]!, summary: res.summary.join(" ") };
}

/** One sentence on what happened, naming both machines. */
export function lineOf(r: FightReport, a: Fighter, b: Fighter): string {
  if (!r.winner) return `No decision at ${mmss(r.seconds)}.`;
  const W = r.winner === "a" ? a.name : b.name, L = r.winner === "a" ? b.name : a.name;
  const w = r.winner === "a" ? r.a : r.b, l = r.winner === "a" ? r.b : r.a;
  if (r.how === "judges") return `Time was called at ${mmss(r.seconds)}. The judges gave it to ${W}, ${pc(w.cond)} condition against ${pc(l.cond)}.`;
  if (l.pit) return l.byOther ? `${W} put ${L} in the pit at ${mmss(l.outAt)}.` : `${L} went into the pit unassisted at ${mmss(l.outAt)}.`;
  return l.byOther ? `${W} wrecked ${L} at ${mmss(l.outAt || r.seconds)}.` : `${L} was wrecked by the floor at ${mmss(l.outAt || r.seconds)}.`;
}

/** How a machine is named on another's form line. */
export const oppLabel = (f: Fighter) => (f.owner === "company" || f.grade ? `Class ${f.grade ?? "?"} ${f.kind}` : `${f.name}, ${f.kind}`);

function formOf(t: ToteState, f: Fighter): MachineForm {
  const key = formKey(f);
  const had = t.form[key];
  const fm: MachineForm = had ?? { name: f.name, owner: f.owner ?? "company", kind: f.kind, rows: [], n: 0, w: 0, l: 0, exp: 0, vr: 0, pit: 0, put: 0, vents: 0, shock: 0, pad: 0, cert: -1, mark: "", last: 0 };
  // Most lately fought last, so the oldest can be dropped.
  delete t.form[key];
  t.form[key] = fm;
  return fm;
}

/** Enter a fought fight in the form book for both machines. `pA` is the book's public chance for `a` at the close. */
export function noteFight(t: ToteState, a: Fighter, b: Fighter, shift: number, r: FightReport, pA: number, keep = 48): void {
  const sides: [Fighter, Fighter, SideReport, SideReport, Side, number][] = [[a, b, r.a, r.b, "a", pA], [b, a, r.b, r.a, "b", 1 - pA]];
  for (const [me, other, mine, theirs, side, e0] of sides) {
    const fm = formOf(t, me);
    const e = Math.round(clampP(e0, 0.01) * 100) / 100;
    const res: FormRow["r"] = r.winner === side ? "W" : r.winner === null ? "D" : "L";
    fm.kind = me.kind;
    if (me.grade) fm.grade = me.grade; else delete fm.grade;
    fm.mark = markOf(me);
    fm.seen = JSON.parse(JSON.stringify(me)) as Fighter;
    fm.last = shift;
    fm.rows.push({ s: shift, r: res, h: r.how, t: Math.round(res === "L" && mine.outAt ? mine.outAt : res === "W" && theirs.outAt ? theirs.outAt : r.seconds), o: oppLabel(other), e });
    if (fm.rows.length > 5) fm.rows.splice(0, fm.rows.length - 5);
    fm.n += 1; if (res === "W") fm.w += 1; if (res === "L") fm.l += 1;
    fm.exp = Math.round((fm.exp + e) * 100) / 100;
    fm.vr = Math.round((fm.vr + e * (1 - e)) * 1000) / 1000;
    if (mine.pit) fm.pit += 1;
    if (theirs.pit && theirs.byOther) fm.put += 1;
    fm.vents += mine.vents; fm.shock += mine.shock; fm.pad += mine.pad;
    if (res === "W" && other.grade) fm.cert = Math.max(fm.cert, CLASSES.indexOf(other.grade));
  }
  const keys = Object.keys(t.form);
  for (const k of keys.slice(0, Math.max(0, keys.length - keep))) delete t.form[k];
}

/**
 * How far a machine has run ahead of or behind what the catalogue expected of it, as a lean on its chance (in logits).
 * This is a careful reader's sum: wins less expected wins, held back by how little a few fights can say. A Company unit
 * is the catalogue, so its record says nothing more.
 */
export function lean(fm: MachineForm | undefined): number {
  if (!fm || fm.owner === "company" || fm.n === 0) return 0;
  const score = fm.w + 0.5 * (fm.n - fm.w - fm.l);
  return Math.max(-1.6, Math.min(1.6, (score - fm.exp) / (fm.vr + 1.2)));
}
/** A careful reader's chance that `a` wins: the book's public chance moved by what each machine's record says. */
export function readChance(pA: number, a: MachineForm | undefined, b: MachineForm | undefined): number {
  return clampP(sigmoid(logit(clampP(pA)) + lean(a) - lean(b)));
}
