/**
 * STUB implementation of the fight engine, so that every place compiles and runs from the first minute.
 * The engine agent replaces the body of this file with the real simulator (src/sim) behind the same `engine` export.
 */
import { CLASSES, KINDS, type ClassLetter, type Engine, type Fighter, type FightResult, type Kind, type ReplayHandle } from "./api";
export * from "./api";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const ELO: Record<ClassLetter, number> = { A: -333, B: -253, C: -203, D: -149, E: -88, F: -17, G: 67, H: 123, I: 201 };
function strength(f: Fighter): number { return (f.grade ? ELO[f.grade] : 0) + (f.points - 60) * 12; }

function runFight(fighters: Fighter[], seed: number): FightResult {
  const a = fighters[0]!, b = fighters[1] ?? fighters[0]!;
  const p = 1 / (1 + Math.pow(10, (strength(b) - strength(a)) / 400));
  const r = (hash(`${seed}:${a.id}:${b.id}`) % 10000) / 10000;
  const winner = r < p ? a : b, loser = winner === a ? b : a;
  const left = 0.2 + ((hash(`${seed}c`) % 60) / 100);
  return {
    seed, winner: winner.id, reason: "knockout", seconds: 25 + (hash(`${seed}t`) % 40),
    condition: { [winner.id]: left, [loser.id]: 0 }, damage: { [winner.id]: 350, [loser.id]: Math.round(350 * (1 - left)) },
    summary: [`${winner.name} beat ${loser.name} by knockout.`],
  };
}

export const engine: Engine = {
  kinds: KINDS,
  classes: CLASSES,
  stock(kind: Kind, opts = {}) {
    return { id: opts.id ?? `stock-${kind}`, name: opts.name ?? `Stock ${kind}`, kind, points: opts.points ?? 60, brain: opts.brain ?? "tree", owner: opts.owner };
  },
  company(kind: Kind, grade: ClassLetter, opts = {}) {
    return { id: opts.id ?? `co-${kind}-${grade}`, name: opts.name ?? `Class ${grade} ${kind}`, kind, points: 60, brain: "net", grade, owner: "company" };
  },
  classInfo(grade) { return { label: `Class ${grade}`, blurb: "Company unit", elo: ELO[grade] }; },
  runFight,
  winChance(a, b, n = 24) {
    let w = 0;
    for (let i = 0; i < n; i++) if (runFight([a, b], 9000 + i).winner === a.id) w++;
    return w / n;
  },
  mountReplay(el, fighters, seed): ReplayHandle {
    const res = runFight(fighters, seed);
    el.textContent = `(replay stub) ${res.summary.join(" ")}`;
    return { stop() {}, done: Promise.resolve(res) };
  },
  describe(f) { return { points: f.points, legal: f.points <= 60, lines: [`${f.kind}, ${f.points} points, ${f.brain}`] }; },
};
