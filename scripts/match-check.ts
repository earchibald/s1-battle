/**
 * Self-check of the match engine (server/matches) and its HTTP face: that the input seam leaves existing
 * matches bit-identical, that driven matches are deterministic, replay and fork exactly, and keep the timing
 * rules the guide states; then the same through real HTTP, with the spec's own example requests.
 *
 *   npx tsx scripts/match-check.ts        (several seconds)
 */
import express from "express";
import type { AddressInfo } from "node:net";
import { STOCK_ORDER, defFromBuild, stockBuild } from "../shared/bots/index";
import { DEFAULT_STYLE, type BotBuild } from "../shared/build";
import type { BotKind, Intent } from "../shared/types";
import { trainedPolicy } from "../src/brain/trained/policy";
import { simulateOutcome } from "../src/season/runner";
import { candidatePool, createSeason, entrant, nextFixture, scoreOutcome } from "../src/season/season";
import type { Bot } from "../src/sim/bot";
import { Driver, baselinePolicy } from "../src/sim/driver";
import { brainSeed, trainedNet } from "../server/matches/brains";
import { MatchSession } from "../server/matches/engine";
import { builtinReplay, replayOf, resimulate } from "../server/matches/replay";
import { createMatches } from "../server/matches/router";
import { Matches } from "../server/matches/store";
import type { ControlFrame, Controller, NetConfig, Replay, SeatSpec, SeatTiming, TickedEvent, WorldState } from "../server/matches/types";
import { MatchError, msToTicks } from "../server/matches/types";
import { matchRequest } from "../server/matches/validate";
import { resultHash } from "../server/matches/view";
import type { Caller, MatchDeps } from "../server/ports";

let failed = 0;
let checks = 0;
function ok(cond: unknown, what: string) {
  checks++;
  if (!cond) {
    failed++;
    console.error(`  FAIL: ${what}`);
  }
}
const notes: string[] = [];
async function group(name: string, fn: () => void | Promise<void>) {
  const before = failed;
  const t = performance.now();
  try {
    await fn();
  } catch (err) {
    failed++;
    console.error(`  FAIL: threw ${err instanceof Error ? err.stack : String(err)}`);
  }
  console.log(`${failed === before ? "PASS" : "FAIL"} ${name} (${Math.round(performance.now() - t)} ms)`);
}

/* ------------------------------------------------------------------------------------------------ */
/* Engine fixtures                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

type Remote = Extract<Controller, { type: "remote" }>;
const build = (kind: BotKind, seat: number): BotBuild => ({ ...stockBuild(kind), id: `seat-${seat}` });
/** A stock bot whose trained style samples among its options, so its random stream is really drawn from. */
function wild(kind: BotKind, seat: number): BotBuild {
  const b = build(kind, seat);
  b.logic.trained = { ...DEFAULT_STYLE, decisiveness: 0.35, commitment: 0.1 };
  return b;
}
const rules = (outputDelayMs = 0): Controller => ({ type: "builtin", brain: "rules", outputDelayMs });
const trained: Controller = { type: "builtin", brain: "trained", outputDelayMs: 0 };
const idle: Controller = { type: "idle" };
const remote = (level: Remote["level"], over: Partial<Remote> = {}): Remote => ({
  type: "remote",
  level,
  claim: "owner",
  fallback: "rules",
  assists: { autoFire: false, hazardAvoid: false },
  holdTicks: 15,
  takeoverMs: 2000,
  maxLeadTicks: 6,
  ...over,
});
const autoFire = { assists: { autoFire: true, hazardAvoid: false } };
const net = (over: Partial<NetConfig>): NetConfig => ({ uplinkMs: 0, downlinkMs: 0, jitterMs: 0, lossPct: 0, seed: 1, ...over });
type Seat = [BotKind | BotBuild, Controller, NetConfig?];
/** A session from a list of [stock kind or build, controller, net?] seats. Callsigns must differ: they are the bots' ids. */
function session(seed: number, seats: Seat[]): MatchSession {
  return new MatchSession({ seed, seats: seats.map(([bot, controller, n], i): SeatSpec => ({ build: typeof bot === "string" ? build(bot, i) : bot, controller, net: n ?? null })) });
}
const finish = (s: MatchSession) => {
  while (!s.done) s.advance();
  return s;
};
const to = (s: MatchSession, tick: number) => {
  while (s.tick < tick && !s.done) s.advance();
};
/** Two to four different stock kinds, varying with the seed. */
const lineup = (seed: number): BotKind[] => Array.from({ length: 2 + (seed % 3) }, (_, i) => STOCK_ORDER[(seed * 3 + i * 2) % STOCK_ORDER.length]);
const eventsOf = (s: MatchSession, type: string, seat?: number): TickedEvent[] => s.events.filter((e) => e.type === type && (seat === undefined || e.seat === seat));
const ticksOf = (s: MatchSession, type: string, seat: number): string => eventsOf(s, type, seat).map((e) => e.tick).join();
const timingOf = (s: MatchSession, seat: number): SeatTiming => s.timing().find((t) => t.seat === seat)!;

/** A hand on the sticks, as a pure function of what the seat sees: chase the nearest bot, fire when close. */
function chase(state: WorldState, seat: number, flip = 1): ControlFrame {
  const me = state.bots[seat];
  let best: WorldState["bots"][number] | null = null;
  let bd = Infinity;
  for (const o of state.bots) {
    const d = Math.hypot(o.x - me.x, o.y - me.y);
    if (o.seat === seat || !o.alive || d >= bd) continue;
    best = o;
    bd = d;
  }
  if (!best) return { throttle: 0, steer: 0, trigger: false, basedOnTick: state.tick };
  let rel = Math.atan2(best.y - me.y, best.x - me.x) - me.heading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  return { throttle: Math.abs(rel) < 1 ? 1 : 0.2, steer: Math.max(-1, Math.min(1, rel * 2.5)) * flip, trigger: bd < 3, basedOnTick: state.tick };
}
/** Drive seat 0 with `chase` every `every` ticks until the match ends or reaches `until`. */
function pilot(s: MatchSession, every: number, until = Infinity, flip = 1) {
  while (!s.done && s.tick < until) {
    s.submitControl(0, chase(s.stateFor(0), 0, flip));
    for (let i = 0; i < every && !s.done && s.tick < until; i++) s.advance();
  }
}
/** A commander that picks among what is available by the clock, so it changes its mind and sometimes errs. */
function command(s: MatchSession, seat: number) {
  const v = s.senseFor(seat);
  const pool = [...v.available, "drag_to_pit" as const];
  s.submitIntent(seat, { maneuver: pool[(s.tick >> 4) % pool.length], danger: (s.tick % 7) / 10, basedOnTick: v.tick });
}
const viaJson = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** The match's replay, through JSON as a client would get it, run again. */
const resim = (s: MatchSession): string | undefined => resimulate(viaJson(replayOf("m-000000000000", s, "check")))?.resultHash;

/* ------------------------------------------------------------------------------------------------ */
/* The engine                                                                                        */
/* ------------------------------------------------------------------------------------------------ */

await group("the seam changes nothing: plain Driver, no-op seam, engine", () => {
  let agree = 0;
  let engineAgrees = 0;
  let ticks = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const kinds = lineup(seed);
    const defs = () => kinds.map((k, i) => defFromBuild(build(k, i)));
    const plain = Driver.start(defs(), seed, () => baselinePolicy, { nudges: true });
    plain.run();
    const hooked = Driver.start(defs(), seed, () => baselinePolicy, { nudges: true });
    hooked.world.seam = () => {};
    hooked.run();
    const eng = finish(session(seed, kinds.map((k): Seat => [k, rules()])));
    const want = resultHash(plain.world, plain.steps);
    if (want === resultHash(hooked.world, hooked.steps) && plain.steps === hooked.steps) agree++;
    else ok(false, `seed ${seed}: a seam that does nothing changed the match`);
    const same = eng.result!.resultHash === want && eng.tick === plain.steps && eng.result!.winner === plain.world.result!.winner && eng.world.bots.every((b, i) => b.hp === plain.world.bots[i].hp);
    if (same) engineAgrees++;
    else console.error(`  seed ${seed} (${kinds.join(",")}): the engine's built-in match is not the Driver's`);
    ticks += plain.steps;
  }
  ok(agree === 30, `30 seeds, 2 to 4 stock bots: seam-less and no-op-seam Driver runs agree bit for bit (${agree}/30)`);
  ok(engineAgrees === 30, `30 seeds: a built-in match through the engine is the plain Driver's: winner, every hp, tick count, hash (${engineAgrees}/30)`);
  const d = Driver.start([defFromBuild(build("saw", 0)), defFromBuild(build("ram", 1))], 3, () => baselinePolicy);
  d.world.seam = () => {};
  ok(d.world.clone().seam === null && d.fork().world.seam === null, "a clone does not inherit the seam");
  ok(session(1, [["saw", rules()], ["hammer", rules()]]).world.seam === null, "the engine installs no seam for plain built-in seats");
  notes.push(`seam check: 30 matches, ${ticks} ticks compared`);

  // Seats that could be driven but never are must fall through to the rules brain exactly.
  for (const seed of [4, 9, 17]) {
    const want = finish(session(seed, [["grabber", rules()], ["spinner", rules()], ["torch", rules()]])).result!.resultHash;
    const silent: [string, Controller][] = [["a silent intent seat", remote("intent")], ["a silent hybrid seat", remote("hybrid")], ["a direct seat taken over at the bell", remote("direct", { takeoverMs: 1 })]];
    for (const [name, c] of silent) {
      const s = session(seed, [["grabber", c], ["spinner", rules()], ["torch", rules()]]);
      ok(s.world.seam !== null && finish(s).result!.resultHash === want, `seed ${seed}: ${name} plays the rules brain's match, seam installed`);
    }
  }

  // Trained seats: the engine's per-seat sampling stream is trainedPolicy with that seat's seed. Stock styles
  // always take the best option; the `wild` ones sample, so they are the ones that prove the stream.
  for (const seed of [2, 11]) {
    for (const make of [build, wild]) {
      const kinds: BotKind[] = ["saw", "flipper", "ram"];
      const pols = kinds.map((_, i) => trainedPolicy(trainedNet(), { seed: brainSeed(seed, i) }));
      const drv = Driver.start(kinds.map((k, i) => defFromBuild(make(k, i))), seed, (b: Bot) => pols[kinds.indexOf(b.kind)], { nudges: true });
      drv.run();
      const eng = finish(session(seed, kinds.map((k, i): Seat => [make(k, i), trained])));
      ok(eng.result!.resultHash === resultHash(drv.world, drv.steps), `seed ${seed}: trained seats (${make === wild ? "sampling" : "stock"} style) match a Driver on trainedPolicy`);
    }
  }
  const styled = (make: typeof build) => finish(session(3, [[make("saw", 0), trained], ["hammer", rules()]])).result!.resultHash;
  ok(styled(wild) !== styled(build), "a trained seat's style comes from its build");
});

await group("ticks, phases and the result", () => {
  const s = session(5, [["saw", rules()], ["hammer", rules()], ["grabber", rules()], ["flipper", rules()]]);
  to(s, 180);
  ok(s.phase === "countdown" && s.bellTick === null && s.events.length === 0, "tick 180 is still the countdown on this engine");
  s.advance();
  ok(s.phase === "fighting" && s.bellTick === 181 && s.events[0].type === "match_start" && s.events[0].tick === 181, "the bell is tick 181 (3 s in steps of 1/60 leaves a remainder above zero after 180)");
  const st = s.stateFor(null);
  ok(st.tick === 181 && st.fightTime === 0 && st.timeLeft === 180 && st.arena.pit === "closed" && st.arena.saws === "down" && st.arena.vents.length === 5 && st.arena.shock.length === 2 && st.you === undefined, "state at the bell: fight time 0, hazards idle, no `you` for a spectator");
  finish(s);
  const r = s.result!;
  const end = s.events[s.events.length - 1];
  ok(end.type === "match_end" && end.tick === s.tick, "match_end is the last event, on the last tick");
  ok(/^[0-9a-f]{64}$/.test(r.resultHash) && r.rows.length === 4 && r.rows[0].place === 1 && r.rows[0].id === r.winner && r.duration === Math.round(s.world.fightTime * 10) / 10, "result: hash, four rows, winner first, duration");
  ok(r.kills.length === eventsOf(s, "destroyed").length + eventsOf(s, "pitted").length && r.rows.every((x) => ["id", "place", "hp", "hpFrac", "damage", "eliminated", "by", "elims", "topDamage", "points"].every((k) => k in x)), "rows and kills have the season's shape");
  ok(s.stateFor(null).phase === "ended" && s.stateFor(null).bots.filter((b) => b.alive).length <= 1, "the final state is readable after the end");
  const before = s.tick;
  s.advance();
  ok(s.tick === before, "advancing a finished match does nothing");
  notes.push(`${s.events.length} events in a ${s.tick}-tick four-bot match`);
});

await group("direct control is deterministic and replays bit for bit", () => {
  const make = (seed: number) => session(seed, [["hammer", remote("direct", autoFire)], ["saw", rules()], ["flipper", trained]]);
  for (const seed of [3, 8]) {
    const a = make(seed);
    pilot(a, 2);
    const b = make(seed);
    pilot(b, 2);
    const c = make(seed);
    pilot(c, 2, Infinity, -1);
    ok(a.result!.resultHash === b.result!.resultHash, `seed ${seed}: the same controls twice give the same resultHash`);
    ok(a.result!.resultHash !== c.result!.resultHash, `seed ${seed}: different controls give a different match`);
    ok(resim(a) === a.result!.resultHash, `seed ${seed}: the replay re-simulates to the same resultHash (${a.inputs.length} inputs, ${a.tick} ticks)`);
    const again = resimulate(viaJson(replayOf("m-000000000000", a, "check")))!;
    ok(JSON.stringify(again.rows) === JSON.stringify(a.result!.rows) && JSON.stringify(again.kills) === JSON.stringify(a.result!.kills), `seed ${seed}: and to the same rows and kills`);
  }
  // Every kind of seat at once, with conditioned links, a trained fallback and a delayed built-in.
  for (const seed of [6, 13, 21]) {
    const s = session(seed, [
      ["ram", remote("direct", { ...autoFire, holdTicks: 6, takeoverMs: 300 }), net({ uplinkMs: 75, downlinkMs: 75, jitterMs: 15, lossPct: 5, seed: 9 })],
      ["grabber", remote("intent", { fallback: "trained" }), net({ uplinkMs: 120, downlinkMs: 40, seed: 2 })],
      ["hammer", remote("hybrid", { holdTicks: 4 }), net({ jitterMs: 40, lossPct: 10, seed: 3 })],
      ["spinner", rules(150)],
    ]);
    while (!s.done) {
      // The pilot goes quiet now and then, long enough to lapse and to be taken over.
      if (s.tick % 400 < 330) s.submitControl(0, chase(s.stateFor(0), 0));
      if (s.tick % 18 === 0) command(s, 1);
      if (s.tick % 30 === 0) command(s, 2);
      if (s.tick % 45 < 3) s.submitControl(2, { throttle: -1, steer: 0.5, seq: s.tick, forTick: s.tick + 3 });
      s.advance();
    }
    const t = s.timing();
    ok(resim(s) === s.result!.resultHash, `seed ${seed}: direct + intent + hybrid seats under net conditioning replay exactly (${s.inputs.length} inputs)`);
    ok(t[0].dropped > 0 && t[0].fallbackTicks > 0 && t[1].rejected > 0 && t[2].holdTicks > 0, `seed ${seed}: the run exercised loss, takeover, a refused intent and hold (${t[0].dropped} lost, ${t[0].fallbackTicks} fallback ticks, ${t[1].rejected} refused, ${t[2].holdTicks} hold ticks)`);
  }
  const replay = viaJson(replayOf("m-000000000000", finish(session(2, [["saw", rules()], ["ram", rules(100)]])), "check"));
  ok(replay.inputs.length === 0 && resimulate(replay)!.resultHash === replay.resultHash, "a built-in match replays from its seed alone");
  ok(resimulate({ ...replay, seed: replay.seed + 1 })?.resultHash !== replay.resultHash, "a replay with another seed does not reproduce the hash");
  const driven = make(3);
  pilot(driven, 2);
  const honest = viaJson(replayOf("m-000000000000", driven, "check"));
  // Doctor one input at a time. (An input sent while the bot is stunned or in the air moves nothing, so a
  // few of these cannot show; the hash is of the world, not of the log.)
  let caught = 0;
  let tried = 0;
  for (let cut = 100; cut < honest.inputs.length; cut += 97) {
    const doctored: Replay[] = [
      { ...honest, inputs: honest.inputs.filter((_, i) => i !== cut) },
      { ...honest, inputs: honest.inputs.map((x, i) => (i === cut ? { ...x, tick: x.tick + 1 } : x)) },
      { ...honest, inputs: honest.inputs.map((x, i) => (i === cut ? { ...x, control: { ...x.control, steer: -x.control!.steer! } } : x)) },
    ];
    for (const r of doctored) {
      tried++;
      if (resimulate(r)?.resultHash !== honest.resultHash) caught++;
    }
  }
  ok(resimulate(honest)?.resultHash === honest.resultHash && tried >= 30 && caught > tried * 0.7, `a replay with one input of ${honest.inputs.length} removed, moved a tick or altered does not reproduce the hash (${caught} of ${tried} doctored replays caught)`);

  // A season fixture is a built-in match: the helper for its replay agrees with the season's own runner.
  const season = createSeason(candidatePool([], []).filter((c) => c.selected), 4242);
  const fx = nextFixture(season)!;
  const official = simulateOutcome(season, fx);
  const fixture = builtinReplay(`s1.${fx.id}`, fx.seed, fx.bots.map((id) => entrant(season, id)!.build), "check");
  ok(JSON.stringify(fixture.result.rows) === JSON.stringify(scoreOutcome(official)) && JSON.stringify(fixture.result.kills) === JSON.stringify(official.kills) && fixture.result.duration === official.duration && fixture.result.winner === official.winner, "builtinReplay of a season fixture gives the rows, kills and duration the season runner does");
  ok(resimulate(viaJson(fixture.replay))?.resultHash === fixture.result.resultHash && fixture.replay.matchId === `s1.${fx.id}`, "and its replay re-simulates");
  let refused = false;
  try {
    resimulate({ ...replay, engineVersion: "0.0.0" });
  } catch (err) {
    refused = err instanceof MatchError && err.code === "wrong_engine";
  }
  ok(refused, "a replay from another engine version is refused, not run");
});

await group("forks: same inputs reproduce, different inputs diverge", () => {
  // A conditioned direct seat whose trained fallback samples, a sampling trained opponent and a delayed
  // built-in: every stream and buffer a fork has to carry is in play.
  const seats = (): Seat[] => [[wild("hammer", 0), remote("direct", { fallback: "trained", takeoverMs: 500 }), net({ uplinkMs: 60, jitterMs: 30, lossPct: 5, downlinkMs: 50, seed: 4 })], [wild("torch", 1), trained], ["saw", rules(100)]];
  // After the fork: drive, go silent long enough for the fallback to take the seat, then drive to the end.
  const rest = (x: MatchSession, flip = 1) => {
    pilot(x, 2, 700, flip);
    to(x, 800);
    pilot(x, 2, Infinity, flip);
  };
  const s = session(12, seats());
  const lone = session(12, seats());
  pilot(s, 2, 500);
  pilot(lone, 2, 500);
  const same = s.fork();
  const other = s.fork();
  ok(same.tick === 500 && same.events.length === s.events.length && same.inputs.length === s.inputs.length && JSON.stringify(same.stateFor(0)) === JSON.stringify(s.stateFor(0)), "a fork starts at the parent's tick with its logs and the seat's (delayed) view");
  rest(s);
  rest(same);
  rest(other, -1);
  rest(lone);
  ok(same.result!.resultHash === s.result!.resultHash, "a fork stepped with the parent's inputs ends on the parent's resultHash");
  ok(JSON.stringify(same.events) === JSON.stringify(s.events) && JSON.stringify(same.inputs) === JSON.stringify(s.inputs) && JSON.stringify(same.timing()) === JSON.stringify(s.timing()), "and has the same events, input log and timing report");
  ok(timingOf(s, 0).fallbackTicks > 50 && timingOf(s, 0).dropped > 0 && eventsOf(s, "decision").some((e) => e.source === "fallback" && e.tick > 700), "(the run it copied had inputs in flight, lost inputs and a sampling fallback that took the seat)");
  ok(other.result!.resultHash !== s.result!.resultHash, "a fork given different inputs diverges");
  ok(lone.result!.resultHash === s.result!.resultHash, "forking does not disturb the parent (an unforked twin agrees)");
  ok(resim(other) === other.result!.resultHash && resim(s) === s.result!.resultHash, "a fork's replay, and its parent's, stand on their own from tick 0");
  const probe = session(12, seats());
  pilot(probe, 2, 600);
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) probe.fork();
  notes.push(`fork at tick 600 (three bots, ${probe.events.length} events, ${probe.inputs.length} inputs, delayed downlink): ${(((performance.now() - t0) / 200) * 1000).toFixed(1)} µs`);
});

await group("hold, lapse, takeover and resume fall on the documented ticks", () => {
  const s = session(7, [["saw", remote("direct")], ["hammer", idle], ["flipper", idle]]);
  const you = () => s.stateFor(0).you!;
  const me = s.world.bots[0];
  to(s, 200);
  ok(ticksOf(s, "seat_hold", 0) === "182", "a direct seat nobody drives is marked on hold on the first fighting tick (182)");
  ok(you().driver === "hold" && you().controls.throttle === 0 && me.vel.x === 0 && me.vel.y === 0 && you().lastSeq === null && you().appliedTick === null, "and stands still in neutral");
  const a = s.submitControl(0, { throttle: 1, seq: 1 });
  ok(a.tick === 200 && a.effectiveTick === 201 && a.late === false, "an input sent at tick 200 takes effect at 201");
  s.advance();
  ok(you().driver === "controller" && you().controls.throttle === 1 && you().appliedTick === 201 && you().lastSeq === 1 && you().nextDecisionTick === null, "tick 201: driver controller, throttle 1, acknowledged in `you`");
  ok(ticksOf(s, "seat_resumed", 0) === "201", "seat_resumed at 201");
  let held = true;
  for (let t = 202; t <= 215; t++) {
    s.advance();
    held &&= you().driver === "hold" && you().controls.throttle === 1;
  }
  ok(held, "ticks 202 to 215: hold, still throttle 1");
  s.advance();
  ok(you().driver === "hold" && you().controls.throttle === 0, "tick 216 (15 after it took effect): the channel has lapsed to neutral");
  ok(ticksOf(s, "seat_hold", 0) === "182,216", "seat_hold at 216");
  to(s, 320);
  ok(you().driver === "hold" && you().intent === null && eventsOf(s, "seat_fallback", 0).length === 0, "tick 320: still neutral, no takeover yet");
  const parked = { ...me.p };
  s.advance();
  ok(you().driver === "fallback" && ticksOf(s, "seat_fallback", 0) === "321" && you().intent !== null, "tick 321 (2000 ms = 120 ticks after 201): the fallback brain drives, seat_fallback");
  to(s, 400);
  ok(you().driver === "fallback" && Math.hypot(me.p.x - parked.x, me.p.y - parked.y) > 0.5, "the fallback really drives: the bot has moved by tick 400");
  s.submitControl(0, { steer: -1, seq: 2 });
  s.advance();
  ok(you().driver === "controller" && you().controls.steer === -1 && you().controls.throttle === 0 && you().intent === null, "tick 401: input resumes; the frame's channel is applied, the others are neutral");
  ok(ticksOf(s, "seat_resumed", 0) === "201,401", "seat_resumed at 401");
  const t = timingOf(s, 0);
  ok(t.inputs === 2 && t.holdTicks === 14 && t.lapsedTicks === 19 + 105 && t.fallbackTicks === 80, `timing: 14 hold ticks, 124 neutral, 80 fallback (got ${t.holdTicks}, ${t.lapsedTicks}, ${t.fallbackTicks})`);

  // seq: at or below the last applied is dropped.
  s.submitControl(0, { throttle: 1, seq: 5 });
  s.advance();
  s.submitControl(0, { throttle: 0.5, seq: 5 });
  s.submitControl(0, { throttle: 0.25, seq: 3 });
  s.advance();
  ok(you().controls.throttle === 1 && you().lastSeq === 5 && timingOf(s, 0).dropped === 2 && timingOf(s, 0).inputs === 3, "inputs with a seq at or below the last applied are dropped");
  s.submitControl(0, { throttle: 0.25, seq: 6 });
  s.advance();
  ok(you().controls.throttle === 0.25 && you().lastSeq === 6, "the next seq is applied");

  // forTick: scheduled ahead, shortened to maxLeadTicks, and late when already past.
  const T = s.tick;
  const f = s.submitControl(0, { throttle: -1, forTick: T + 4, seq: 7 });
  ok(f.effectiveTick === T + 4 && !f.late, "forTick 4 ahead is scheduled for that tick");
  let early = false;
  for (let i = 1; i <= 3; i++) {
    s.advance();
    early ||= you().controls.throttle === -1;
  }
  s.advance();
  ok(!early && you().controls.throttle === -1 && you().appliedTick === T + 4, "and takes effect on exactly that tick, not before");
  const far = s.submitControl(0, { throttle: 1, forTick: s.tick + 20 });
  ok(far.effectiveTick === s.tick + 6 && !far.late, "a forTick beyond maxLeadTicks (6) is brought in to 6 ahead");
  const late = s.submitControl(0, { throttle: 0.5, forTick: s.tick - 3 });
  ok(late.late && late.effectiveTick === s.tick + 1, "a forTick already past is applied at once and reported late");
  to(s, s.tick + 6);
  ok(timingOf(s, 0).late === 1 && you().controls.throttle === 1, "and counted late; the scheduled frame still lands on its tick");

  // Hybrid: an overridden channel goes back to the server's controller when its hold runs out.
  const h = session(7, [["saw", remote("hybrid")], ["hammer", idle], ["flipper", idle]]);
  const twin = session(7, [["saw", remote("hybrid")], ["hammer", idle], ["flipper", idle]]);
  to(h, 200);
  to(twin, 216);
  h.submitControl(0, { steer: 1 });
  const drivers: string[] = [];
  let steered = true;
  let throttled = false;
  for (let tick = 201; tick <= 216; tick++) {
    h.advance();
    const y = h.stateFor(0).you!;
    drivers.push(y.driver);
    if (tick <= 215) steered &&= y.controls.steer === 1;
    throttled ||= y.controls.throttle !== 0;
  }
  ok(steered && drivers[0] === "controller" && drivers.slice(1, 15).every((d) => d === "hold") && drivers[15] === "fallback", "hybrid: the override is applied for 15 ticks (controller, then hold), then the seat is back on its controller");
  ok(ticksOf(h, "seat_hold", 0) === "216" && throttled, "hybrid: seat_hold at the lapse; the channel it did not override stayed with the server");
  ok(resultHash(h.world, 0) !== resultHash(twin.world, 0) && h.stateFor(0).you!.nextDecisionTick! > 216, "hybrid: the override changed where the bot went");

  // A fork's inputs are its own: they must not move the parent's channels or its hold clock.
  const par = session(7, [["saw", remote("direct")], ["hammer", idle], ["flipper", idle]]);
  to(par, 200);
  par.submitControl(0, { throttle: 1 });
  par.advance();
  const kid = par.fork();
  for (let i = 0; i < 20; i++) {
    kid.submitControl(0, { throttle: -1 });
    kid.advance();
  }
  to(par, 215);
  const before216 = par.stateFor(0).you!.controls.throttle;
  par.advance();
  ok(before216 === 1 && par.stateFor(0).you!.controls.throttle === 0 && kid.stateFor(0).you!.controls.throttle === -1 && par.inputs.length === 1 && kid.inputs.length === 21, "a fork's inputs do not reach its parent: the parent still holds its own value and lapses on its own tick");

  // A bot that cannot drive ignores the sticks, as it ignores a built-in brain: stunned, in the air or held.
  const hurt = session(6, [["saw", remote("direct")], ["flipper", rules()], ["hammer", rules()]]);
  let helpless = 0;
  let obeyed = 0;
  let was = hurt.stateFor(0).bots[0];
  while (!hurt.done && hurt.tick < 4000) {
    hurt.submitControl(0, { ...chase(hurt.stateFor(0), 0), throttle: 1, trigger: true });
    hurt.advance();
    const now = hurt.stateFor(0);
    // Stunned or airborne both before and after the tick: it could not drive during it.
    if (was.alive && now.bots[0].alive && ((was.stun > 0.05 && now.bots[0].stun > 0) || (was.airborne && now.bots[0].airborne))) {
      helpless++;
      if (now.you!.controls.throttle !== 0 || now.you!.controls.trigger) obeyed++;
    }
    was = now.bots[0];
  }
  ok(helpless > 20 && obeyed === 0, `a stunned or airborne bot's controls stay neutral whatever is sent (${helpless} such ticks)`);

  // The countdown: inputs are taken but nothing moves, and it does not count as silence.
  const c = session(7, [["saw", remote("direct")], ["hammer", idle]]);
  const x0 = c.world.bots[0].p.x;
  for (let i = 0; i < 181; i++) {
    c.submitControl(0, { throttle: 1, steer: 1 });
    c.advance();
  }
  ok(c.world.bots[0].p.x === x0 && c.inputs.length === 181, "controls sent during the countdown are logged and move nothing");
  c.submitControl(0, { throttle: 1 });
  c.advance();
  ok(c.world.bots[0].p.x !== x0 && eventsOf(c, "seat_hold", 0).length === 0, "the first tick that moves is 182");
});

await group("intents: decision points, refusals, the fallback", () => {
  const kinds: BotKind[] = ["grabber", "spinner", "hammer"];
  for (const seed of [5, 14]) {
    const ref = session(seed, kinds.map((k): Seat => [k, rules()]));
    const said: { tick: number; intent: Intent }[] = [];
    ref.onDecision = (seat, tick, intent) => void (seat === 0 && said.push({ tick, intent }));
    finish(ref);
    const m = session(seed, kinds.map((k, i): Seat => [k, i === 0 ? remote("intent") : rules()]));
    let byRemote = 0;
    let k = 0;
    m.onDecision = (seat, _t, _i, source) => void (seat === 0 && source === "remote" && byRemote++);
    while (!m.done) {
      if (said[k]?.tick === m.tick + 1) {
        const it = said[k++].intent;
        m.submitIntent(0, { maneuver: it.maneuver, target: it.target, danger: it.danger });
      }
      m.advance();
    }
    const refusedCount = timingOf(m, 0).rejected;
    ok(m.result!.resultHash === ref.result!.resultHash, `seed ${seed}: an intent seat sending the rules brain's own choices reproduces the rules-brain match`);
    ok(k === said.length && byRemote > 0 && byRemote + refusedCount === said.length, `seed ${seed}: ${byRemote} of ${said.length} decisions were the remote's; the ${refusedCount} the gates refused fell to the fallback, which is the rules brain`);
  }

  // An illegal maneuver is refused at the decision point and the fallback decides, as if nothing was sent.
  const table: Seat[] = [["grabber", remote("intent", { takeoverMs: 0 })], ["spinner", idle], ["hammer", idle]];
  const s = session(9, table);
  const quiet = session(9, table);
  to(s, 185);
  to(quiet, 185);
  const v = s.senseFor(0);
  ok(!v.available.includes("drag_to_pit") && v.available.includes("engage") && v.available.includes("circle") && v.deadlineTick !== null && v.deadlineTick > 185 && v.deadlineTick < 185 + 30, "sense lists what is available and when the next decision falls");
  ok(v.perception.me.name === "CLAMP" && v.facts.opponents.length === 2 && v.tick === 185 && v.seat === 0 && v.deadlineTick === s.stateFor(0).you!.nextDecisionTick, "sense carries perception and facts for that bot");
  const due = v.deadlineTick!;
  s.submitIntent(0, { maneuver: "drag_to_pit" });
  to(s, due - 1);
  ok(eventsOf(s, "input_rejected", 0).length === 0, "an intent waits for the decision point");
  to(s, due);
  to(quiet, due);
  ok(ticksOf(s, "input_rejected", 0) === String(due) && timingOf(s, 0).rejected === 1, `a maneuver that is not available is refused at the decision point (tick ${due}), with input_rejected`);
  ok(s.stateFor(0).you!.driver === "fallback" && resultHash(s.world, 0) === resultHash(quiet.world, 0), "and the fallback brain decides: the world is the one where nothing was sent");
  const due2 = s.stateFor(0).you!.nextDecisionTick!;
  s.submitIntent(0, { maneuver: "spin_up" });
  to(s, due2);
  ok(ticksOf(s, "input_rejected", 0) === `${due},${due2}` && timingOf(s, 0).inputs === 2, "a maneuver that is not installed on the build is refused the same way");

  // A legal one takes effect at the decision point, not before, and stays in force.
  const target = s.world.bots[2].id;
  const due3 = s.stateFor(0).you!.nextDecisionTick!;
  s.submitIntent(0, { maneuver: "circle", target, danger: 0.9, note: "testing" });
  to(s, due3 - 1);
  ok(s.world.bots[0].intent.maneuver !== "circle" && s.stateFor(0).you!.driver === "fallback", "a legal intent waits for the decision point too");
  s.advance();
  const it = s.world.bots[0].intent;
  ok(it.maneuver === "circle" && it.target === target && it.danger === 0.9 && s.stateFor(0).you!.driver === "controller" && s.stateFor(0).you!.intent?.maneuver === "circle", `and takes effect on it (tick ${due3})`);
  const dec = eventsOf(s, "decision").filter((e) => e.bot === "CLAMP" && e.source === "remote");
  ok(dec.length === 1 && dec[0].tick === due3 && dec[0].note === "testing" && dec[0].maneuver === "circle", "a decision event records it, with the note");
  to(s, due3 + 300);
  ok(s.world.bots[0].intent.maneuver === "circle" && s.stateFor(0).you!.driver === "controller" && timingOf(s, 0).fallbackTicks < due3, "with takeoverMs 0 it stays in force for as long as nothing replaces it");

  // With the default takeover the fallback takes an intent seat 2 s after its last input, deciding at once
  // rather than at the bot's next decision point. Send the intent so that the two do not coincide.
  const table2: Seat[] = [["grabber", remote("intent")], ["spinner", idle], ["hammer", idle]];
  const scout = session(9, table2);
  const usual: number[] = [];
  scout.onDecision = (seat, tick) => void (seat === 0 && usual.push(tick));
  to(scout, 450);
  let sendAt = 250;
  while (usual.some((x) => Math.abs(x - (sendAt + 121)) < 4)) sendAt++;
  const takeAt = sendAt + 121;
  const u = session(9, table2);
  to(u, sendAt);
  u.submitIntent(0, { maneuver: "circle" });
  to(u, takeAt - 1);
  ok(u.world.bots[0].intent.maneuver === "circle" && u.stateFor(0).you!.driver === "controller", "default takeover: the intent holds for 2 s");
  u.advance();
  const took = eventsOf(u, "decision").filter((e) => e.bot === "CLAMP" && e.tick === takeAt);
  ok(u.stateFor(0).you!.driver === "fallback" && ticksOf(u, "seat_fallback", 0) === String(takeAt) && took.length === 1 && took[0].source === "fallback" && u.world.bots[0].intent.maneuver !== "circle", `then the fallback takes the seat and decides on that very tick (${takeAt}, 120 after the intent took effect, not a decision point)`);
  u.submitIntent(0, { maneuver: "circle" });
  u.advance();
  ok(ticksOf(u, "seat_resumed", 0) === String(takeAt + 1), "and the next intent resumes it");

  // The predicted decision tick is the one the Driver picks, whenever no urgent event intervenes.
  const p = session(3, [["saw", remote("intent")], ["hammer", idle]]);
  const actual: number[] = [];
  p.onDecision = (seat, tick) => void (seat === 0 && actual.push(tick));
  let right = 0;
  let wrong = 0;
  while (p.tick < 1200 && !p.done) {
    const guess = p.nextDecisionTick(0)!;
    const before = actual.length;
    p.advance();
    if (actual.length === before) continue;
    if (guess === p.tick) right++;
    else wrong++;
  }
  ok(right > 30 && wrong === 0 && actual[0] >= 181, `nextDecisionTick called ${right} of ${right + wrong} decisions, counting from the countdown; none falls before the bell`);
});

await group("net conditioning: delay, jitter, loss, the timing report", () => {
  ok(msToTicks(0) === 0 && msToTicks(1) === 1 && msToTicks(50) === 3 && msToTicks(75) === 5 && msToTicks(100) === 6 && msToTicks(2000) === 120, "ms become whole ticks, rounded up");
  const s = session(4, [["saw", remote("direct"), net({ uplinkMs: 75, downlinkMs: 75 })], ["hammer", idle], ["flipper", idle]]);
  const seenBy: string[] = [];
  const truth: string[] = [];
  let shifted = true;
  for (let i = 0; i < 300; i++) {
    truth.push(JSON.stringify(s.stateFor(null)));
    const view = s.stateFor(0);
    seenBy.push(JSON.stringify({ ...view, you: undefined }));
    shifted &&= s.submitControl(0, { ...chase(view, 0), seq: i }).effectiveTick === s.tick + 1 + 5;
    s.advance();
  }
  ok(shifted, "75 ms of uplink: effectiveTick is 5 ticks later than it would have been");
  ok(seenBy.slice(5).every((x, i) => x === truth[i]) && seenBy.slice(0, 5).every((x) => x === truth[0]), "75 ms of downlink: the seat sees the world of 5 ticks ago (and the starting line until then)");
  const t = timingOf(s, 0);
  ok(t.inputs === 295 && t.dropped === 0 && s.inputs.every((x, i) => x.tick === i + 6), "and every input took effect on that tick");
  ok(t.inputDelayTicks.n === 295 && t.inputDelayTicks.p50 === 6 && t.inputDelayTicks.max === 6 && t.inputDelayTicks.mean === 6, "timing: input delay is 6 ticks (5 of link, 1 to the next tick)");
  ok(t.stalenessTicks.n === 295 && t.stalenessTicks.p50 === 11 && t.stalenessTicks.max === 11, "timing: staleness is 11 ticks, the whole loop (5 down, 5 up, 1 to apply)");
  ok(t.rttMs.n === 0 && t.net?.uplinkMs === 75 && s.stateFor(0).you!.appliedTick === 295 && s.stateFor(0).tick === 295, "timing: rtt is empty in lockstep; `you` is as old as the state it comes with");

  // Jitter and loss come from the seat's seeded stream.
  const lossy = (seed: number) => {
    const m = session(4, [["saw", remote("direct"), net({ uplinkMs: 50, jitterMs: 30, lossPct: 20, seed })], ["hammer", idle], ["flipper", idle]]);
    const sent: number[] = [];
    for (let i = 0; i < 500; i++) {
      sent.push(m.submitControl(0, { throttle: (i % 21) / 10 - 1, seq: i }).effectiveTick - m.tick);
      m.advance();
    }
    return { m, sent, got: m.inputs.map((x) => x.control!.seq).join() };
  };
  const a = lossy(11);
  const b = lossy(11);
  const c = lossy(12);
  const ta = timingOf(a.m, 0);
  ok(a.sent.every((d) => d >= 1 + msToTicks(20) && d <= 1 + msToTicks(80)) && new Set(a.sent).size > 2, `jitter: delays spread over ${Math.min(...a.sent)} to ${Math.max(...a.sent)} ticks, within 50 ± 30 ms`);
  ok(a.m.inputs.every((x, i, all) => i === 0 || (x.tick >= all[i - 1].tick && x.control!.seq! > all[i - 1].control!.seq!)), "jitter never reorders inputs");
  ok(ta.dropped > 60 && ta.dropped < 140, `loss: about 20% of 500 inputs are dropped (${ta.dropped})`);
  ok(a.got === b.got && ta.dropped === timingOf(b.m, 0).dropped && a.sent.join() === b.sent.join(), "loss and jitter: the same seed drops the same inputs and delays the rest alike");
  ok(a.got !== c.got, "another seed drops others");
  const inFlight = 500 - ta.inputs - ta.dropped;
  ok(inFlight >= 0 && inFlight <= msToTicks(80) + 1 && ta.inputDelayTicks.n === ta.inputs && ta.late === 0 && ta.rejected === 0, `timing adds up: 500 sent = ${ta.inputs} applied + ${ta.dropped} dropped + ${inFlight} still in flight`);

  // A session on the wall clock leaves its net block to the clock: it conditions nothing itself.
  const wall = new MatchSession({ seed: 4, wallClock: true, seats: [{ build: build("saw", 0), controller: remote("direct"), net: net({ uplinkMs: 75, downlinkMs: 75, lossPct: 50 }) }, { build: build("hammer", 1), controller: idle, net: null }] });
  to(wall, 20);
  let straight = true;
  for (let k = 0; k < 20; k++) straight &&= wall.submitControl(0, { throttle: 1, seq: k }).effectiveTick === wall.tick + 1;
  wall.advance();
  ok(straight && wall.stateFor(0).tick === 21 && wall.stateFor(0).you!.lastSeq === 19 && timingOf(wall, 0).dropped === 0, "a wall-clock session applies no delay or loss of its own, and shows a seat the present");
  const fate = Array.from({ length: 200 }, () => wall.uplink(0));
  const lostUp = fate.filter((x) => x.lost).length;
  ok(fate.every((x) => x.delayMs === 75) && lostUp > 70 && lostUp < 130 && timingOf(wall, 0).dropped === lostUp && wall.downlink(0).delayMs === 75, `it tells the clock each message's fate instead: 75 ms, and ${lostUp} of 200 lost at 50%`);

  // A lost observation repeats the last one that got through.
  const o = session(4, [["saw", remote("direct"), net({ downlinkMs: 30, lossPct: 40, seed: 5 })], ["hammer", idle]]);
  const seen: number[] = [];
  for (let i = 0; i < 300; i++) {
    o.advance();
    seen.push(o.stateFor(0).tick);
  }
  const repeats = seen.filter((x, i) => i > 0 && x === seen[i - 1]).length;
  ok(seen.every((x, i) => (i === 0 || x >= seen[i - 1]) && x <= Math.max(0, i + 1 - 2)) && repeats > 60 && repeats < 180, `observation loss: the view never runs backwards and repeats when a state is lost (${repeats} of 300)`);
  ok(JSON.stringify(o.stateFor(0)) === JSON.stringify(o.stateFor(0)) && o.stateFor(null).tick === 300, "reading a state changes nothing; spectators are not conditioned");
});

await group("output delay, idle seats, replay seats, autoFire", () => {
  const delayed = (ms: number, seed: number) => finish(session(seed, [["saw", rules(ms)], ["hammer", rules()], ["grabber", rules()], ["flipper", rules()]]));
  let differ = 0;
  let stable = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const slow = delayed(200, seed);
    if (slow.result!.resultHash !== delayed(0, seed).result!.resultHash) differ++;
    if (slow.result!.resultHash === delayed(200, seed).result!.resultHash && resim(slow) === slow.result!.resultHash) stable++;
  }
  ok(differ === 6, `outputDelayMs changes the match (${differ} of 6 seeds)`);
  ok(stable === 6, `and is reproducible: run twice and replayed (${stable} of 6 seeds)`);
  const first = (ms: number) => {
    const s = session(1, [["saw", rules(ms)], ["hammer", idle]]);
    while (s.world.bots[0].vel.x === 0 && s.tick < 400) s.advance();
    return s.tick;
  };
  ok(first(200) - first(0) === 12, `a 200 ms delay holds the first motor output back 12 ticks (tick ${first(0)} to ${first(200)})`);

  const still = session(8, [["saw", rules()], ["hammer", idle]]);
  to(still, 240);
  const dummy = still.world.bots[1];
  ok(dummy.p.x === 6.8 && dummy.p.y === -6.8 && dummy.throttle === 0 && dummy.intent.maneuver === "hold", "an idle seat holds and does not move until something moves it");

  // A replay seat plays a recorded seat's inputs on their ticks; under a worse link they arrive later.
  const seats = (c: Controller, n?: NetConfig): Seat[] => [["hammer", c, n], ["saw", rules()], ["flipper", rules()]];
  const src = session(10, seats(remote("direct", autoFire)));
  pilot(src, 3);
  const feed = src.inputs.filter((x) => x.seat === 0);
  const replayed = (n?: NetConfig) => {
    const c: Controller = { ...remote("direct", autoFire), type: "replay", matchId: "m-000000000000", seat: 0 };
    return finish(new MatchSession({ seed: 10, seats: seats(c, n).map(([kind, controller, nn], i): SeatSpec => ({ build: build(kind as BotKind, i), controller, net: nn ?? null, ...(i === 0 ? { feed } : {}) })) }));
  };
  const again = replayed();
  ok(again.result!.resultHash === src.result!.resultHash && JSON.stringify(again.inputs) === JSON.stringify(src.inputs), "a replay seat fed a recorded seat's inputs reproduces that match");
  const worse = replayed(net({ uplinkMs: 100 }));
  ok(worse.result!.resultHash !== src.result!.resultHash && worse.inputs.slice(0, 50).every((x, i) => x.tick === src.inputs[i].tick + 6), "under 100 ms of extra uplink the same inputs land 6 ticks later and the match differs");

  // autoFire: the server pulls the trigger for a hand-driven bot that never does.
  const strikes = (on: boolean) => {
    const s = session(2, [["hammer", remote("direct", { assists: { autoFire: on, hazardAvoid: false } })], ["saw", idle]]);
    while (!s.done && s.tick < 1500) {
      s.submitControl(0, { ...chase(s.stateFor(0), 0), trigger: false });
      s.advance();
    }
    return eventsOf(s, "strike").filter((e) => e.bot === "PILEDRIVER").length;
  };
  const withIt = strikes(true);
  ok(withIt > 0 && strikes(false) === 0, `autoFire strikes when a target is in reach (${withIt} strikes); without it a silent trigger never fires`);
});

/* ------------------------------------------------------------------------------------------------ */
/* The store: limits, on a clock the test moves                                                      */
/* ------------------------------------------------------------------------------------------------ */

const ANN: Caller = { id: "u-aaaaaaaaaaaa", handle: "ann", scopes: "all", via: "token" };
const BOB: Caller = { id: "u-bbbbbbbbbbbb", handle: "bob", scopes: "all", via: "token" };
const CAT: Caller = { id: "u-cccccccccccc", handle: "cat", scopes: new Set(["drive"] as const), via: "key" };
const DAN: Caller = { id: "u-dddddddddddd", handle: "dan", scopes: new Set(["bets", "account"] as const), via: "key" };
const TOKENS: Record<string, Caller> = { ann: ANN, bob: BOB, cat: CAT, dan: DAN };
const TIN: BotBuild = { ...stockBuild("saw"), id: "entry-ann", name: "TIN OPENER", tagline: "Built in a shed.", levels: { ...stockBuild("saw").levels, armor: 1 } };
const deps: MatchDeps = {
  auth: {
    caller: (req) => TOKENS[(req.headers.authorization ?? "").replace(/^Bearer /, "")] ?? null,
    callerOf: (credential) => TOKENS[credential] ?? null,
  },
  entryOf: (userId) => (userId === ANN.id ? TIN : null),
  seasonBuild: (seasonId, botId) => (seasonId === "current" && botId === "LAUNCHER" ? stockBuild("flipper") : null),
};
/** A driven match that goes nowhere on its own: a direct seat nobody takes over, and a dummy. */
const duel = () => matchRequest({ clock: { mode: "lockstep" }, seats: [{ bot: { stock: "saw" }, controller: { type: "remote", level: "direct", takeoverMs: 0 } }, { bot: { stock: "hammer" }, controller: { type: "idle" } }] });
const builtins = (seed?: number) => matchRequest({ ...(seed === undefined ? {} : { seed }), seats: [{ bot: { stock: "saw" }, controller: { type: "builtin" } }, { bot: { stock: "ram" }, controller: { type: "builtin" } }] });
const idleStep = { inputs: [], ticks: 600, observe: [] };
const refusal = (fn: () => unknown): MatchError | null => {
  try {
    fn();
  } catch (err) {
    if (err instanceof MatchError) return err;
    throw err;
  }
  return null;
};

await group("limits: concurrent matches, forks, idle and lobby timeouts, the finished cap, the tick budget", () => {
  let now = 1_000_000;
  const store = new Matches(deps, { now: () => now, limits: { keepFinished: 5, maxForks: 3 } });
  const mine = [0, 1, 2, 3].map(() => store.create(ANN, duel()));
  ok(mine.every((m) => /^m-[0-9a-f]{12}$/.test(m.id)) && new Set(mine.map((m) => m.id)).size === 4, "match ids are m- and 12 hex");
  const fifth = refusal(() => store.create(ANN, duel()));
  ok(fifth?.status === 429 && fifth.code === "rate_limited" && fifth.retryAfter! > 0, "a fifth match in progress is refused with 429 rate_limited");
  ok(refusal(() => store.create(BOB, duel())) === null, "the limit is per user");
  const auto = store.create(ANN, builtins());
  ok(auto.session.done && store.phaseOf(auto) === "ended", "a match with no remote seat does not count: it is over when it is created");
  const forks = [0, 1, 2].map(() => store.fork(mine[0]));
  ok(forks.every((f) => f.forkOf === mine[0].id && f.id !== mine[0].id) && refusal(() => store.fork(forks[0]))?.status === 429, "forks do not count as matches in progress, but a match has a cap on live forks");
  store.abort(forks[0]);
  ok(refusal(() => store.fork(mine[0])) === null, "aborting a fork frees a place");
  store.abort(mine[3]);
  ok(store.phaseOf(mine[3]) === "aborted" && store.view(mine[3], ANN).result === null && refusal(() => store.replay(mine[3]))?.code === "wrong_phase", "an aborted match has no result and no replay");
  ok(refusal(() => store.create(ANN, duel())) === null, "and frees a place");

  now += 9 * 60_000;
  void store.step(mine[1], ANN, { ...idleStep, ticks: 1 });
  now += 61_000;
  store.sweep();
  ok(store.phaseOf(mine[0]) === "aborted" && store.phaseOf(mine[1]) === "countdown" && mine[1].session.tick === 1, "a lockstep match nobody has stepped for 10 minutes is aborted; one stepped a minute ago is not");

  const lobby = store.create(BOB, matchRequest({ kind: "exhibition", clock: { mode: "lockstep" }, seats: [{ bot: { stock: "saw" }, controller: { type: "remote", level: "direct", claim: "open" } }, { bot: { stock: "ram" }, controller: { type: "idle" } }] }));
  ok(store.phaseOf(lobby) === "lobby", "a match with an unclaimed seat waits in the lobby");
  now += 121_000;
  store.sweep();
  ok(store.phaseOf(lobby) === "aborted", "and is aborted after 120 s");

  for (let i = 0; i < 8; i++) {
    now += 10;
    store.create(BOB, builtins(i));
  }
  now += 2000;
  const kept = store.list(BOB, "mine", "ended");
  ok(kept.length === 5 && refusal(() => store.get(auto.id))?.code === "not_found" && refusal(() => store.get(mine[1].id)) === null, "finished matches beyond the cap are forgotten, oldest first; live ones are not");

  const tight = new Matches(deps, { now: () => now, limits: { ticksPerSecond: 1000, burstTicks: 3000 } });
  const m = tight.create(CAT, duel());
  for (let i = 0; i < 5; i++) void tight.step(m, CAT, idleStep);
  const over = refusal(() => tight.step(m, CAT, idleStep));
  ok(over?.status === 429 && over.code === "rate_limited" && over.retryAfter === 1 && m.session.tick === 3000, "the tick budget: 3000 ticks at once, then 429 with Retry-After");
  now += 1000;
  ok(refusal(() => tight.step(m, CAT, idleStep)) === null && m.session.tick === 3600, "and a second later there is budget again");
});

/* ------------------------------------------------------------------------------------------------ */
/* HTTP                                                                                              */
/* ------------------------------------------------------------------------------------------------ */

type Json = Record<string, any>;
type Reply = { status: number; body: Json; ms: number; headers: Headers };
const app = express();
const mounted = createMatches(deps, { limits: { ticksPerSecond: 1e9, burstTicks: 1e9 }, rulesVersion: "check" });
app.use("/api/v1", mounted.router);
const server = app.listen(0);
await new Promise((go) => server.once("listening", go));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
async function send(method: string, p: string, body?: unknown, token?: string): Promise<Reply> {
  const t = performance.now();
  const res = await fetch(base + p, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Json, ms: performance.now() - t, headers: res.headers };
}
const get = (p: string, token?: string) => send("GET", p, undefined, token);
const post = (p: string, body: unknown, token?: string) => send("POST", p, body, token);
const put = (p: string, body: unknown, token?: string) => send("PUT", p, body, token);
const del = (p: string, token?: string) => send("DELETE", p, undefined, token);
const errored = (r: { status: number; body: Json }, status: number, code: string) => r.status === status && r.body.ok === false && r.body.code === code && typeof r.body.error === "string" && r.body.error.length > 8;
const botIds = (m: Json): string => m.seats.map((s: Json) => s.botId).join();

/** The three example requests of POST /matches in docs/api/openapi.yaml. */
const EXAMPLES = {
  pilot: {
    kind: "exhibition",
    clock: { mode: "realtime" },
    seats: [
      { bot: { entry: "mine" }, controller: { type: "remote", level: "direct", assists: { autoFire: true } } },
      { bot: { stock: "hammer" }, controller: { type: "builtin", brain: "trained" } },
      { bot: { stock: "flipper" }, controller: { type: "builtin", brain: "trained" } },
      { bot: { stock: "ram" }, controller: { type: "builtin", brain: "rules" } },
    ],
  },
  latencyStudy: {
    kind: "sandbox",
    seed: 4117,
    clock: { mode: "lockstep", stepTicks: 2 },
    seats: [
      { bot: { stock: "saw" }, controller: { type: "remote", level: "direct" }, net: { uplinkMs: 75, downlinkMs: 75, jitterMs: 15, lossPct: 1, seed: 9 } },
      { bot: { stock: "hammer" }, controller: { type: "builtin", brain: "rules" } },
    ],
  },
  commander: {
    kind: "sandbox",
    clock: { mode: "lockstep" },
    seats: [
      { bot: { stock: "grabber" }, controller: { type: "remote", level: "intent" } },
      { bot: { stock: "spinner" }, controller: { type: "builtin", brain: "rules" } },
    ],
  },
};

await group("HTTP: credentials and scopes", async () => {
  ok(errored(await post("/matches", EXAMPLES.commander), 401, "unauthorized"), "creating a match needs a credential");
  ok(errored(await post("/matches", EXAMPLES.commander, "dan"), 403, "forbidden"), "and the drive scope");
  const made = await post("/matches", EXAMPLES.commander, "cat");
  ok(made.status === 200 && made.body.ok === true, "a key with only the drive scope may create and drive");
  const at = `/matches/${made.body.match.id}`;
  ok(errored(await get(at), 401, "unauthorized") && errored(await get(at, "ann"), 403, "forbidden") && (await get(at, "cat")).status === 200, "a sandbox match is readable by its creator only");
  ok(errored(await get(`${at}/state`, "ann"), 403, "forbidden") && errored(await get(`${at}/events`), 401, "unauthorized") && errored(await get(`${at}/replay`, "bob"), 403, "forbidden"), "so are its state, events and replay");
  ok(errored(await post(`${at}/step`, {}, "ann"), 403, "not_your_seat") && errored(await put(`${at}/seats/0/intent`, { maneuver: "engage" }, "ann"), 403, "not_your_seat"), "someone else cannot step it or drive its seat");
  ok(errored(await get(`${at}/timing`, "ann"), 403, "forbidden") && errored(await get(`${at}/timing`), 401, "unauthorized") && errored(await del(at, "ann"), 403, "forbidden"), "or read its timing, or abort it");
  ok(errored(await post(`${at}/fork`, undefined, "ann"), 403, "forbidden") && errored(await get(`${at}/seats/0/sense`, "dan"), 403, "forbidden") && errored(await post(`${at}/step`, {}, "dan"), 403, "forbidden"), "or fork it; sensing and stepping need the drive scope");
  ok((await del(at, "cat")).body.ok === true && (await get(at, "cat")).body.match.phase === "aborted", "its creator may abort it");
  ok(errored(await post(`${at}/step`, {}, "cat"), 409, "wrong_phase") && errored(await get(`${at}/replay`, "cat"), 409, "wrong_phase"), "an aborted match cannot be stepped and has no replay");
});

await group("HTTP: the spec's example requests", async () => {
  // As written the pilot's match is realtime: it waits in its lobby for the seat's socket (scripts/realtime-check.ts).
  const live = await post("/matches", EXAMPLES.pilot, "ann");
  const lm0 = live.body.match as Json;
  ok(live.status === 200 && lm0.phase === "lobby" && lm0.clock.mode === "realtime" && lm0.clock.speed === 1 && lm0.seats[0].ready === false && lm0.seats[1].ready === true, "pilot as written: a realtime exhibition, in its lobby until the pilot is ready");
  ok(errored(await post(`/matches/${lm0.id}/step`, {}, "ann"), 409, "not_lockstep") && (await del(`/matches/${lm0.id}`, "ann")).body.ok === true, "a realtime match cannot be stepped: not_lockstep");
  const pilotReq = await post("/matches", { ...EXAMPLES.pilot, clock: { mode: "lockstep", stepTicks: 4 } }, "ann");
  const pm = pilotReq.body.match as Json;
  ok(pilotReq.status === 200 && pm.kind === "exhibition" && pm.phase === "countdown" && pm.tick === 0 && pm.seed === null && pm.bettable === false && pm.result === null && pm.createdBy === "ann" && pm.forkOf === null, "pilot, on a lockstep clock: an exhibition in its countdown, seed hidden, not bettable");
  ok(botIds(pm) === "TIN OPENER,PILEDRIVER,LAUNCHER,DOZER" && pm.seats[0].kind === "saw", "seat 0 is the caller's entered bot");
  const c0 = pm.seats[0].controller as Json;
  ok(c0.type === "remote" && c0.level === "direct" && c0.assists.autoFire === true && c0.holdTicks === 15 && c0.takeoverMs === 2000 && c0.maxLeadTicks === 6 && c0.fallback === "rules" && c0.claim === "owner", "the controller is echoed with every default filled in");
  ok(pm.seats[0].holder === "ann" && pm.seats[0].ready === true && pm.seats[1].holder === null && pm.seats[1].controller.brain === "trained", "the creator holds the owner seat; built-in seats have no holder");
  ok((await get(`/matches/${pm.id}`)).body.match?.id === pm.id && (await get(`/matches/${pm.id}/state`, "ann")).body.state?.bots.length === 4 && (await get(`/matches/${pm.id}/events`, "ann")).body.ok === true, "an exhibition's record is readable by anyone; its creator reads its state and events");
  ok(errored(await get(`/matches/${pm.id}/state`), 401, "unauthorized") && errored(await get(`/matches/${pm.id}/events`, "bob"), 403, "forbidden"), "an exhibition that is not public keeps its state and events from strangers");
  let out = (await post(`/matches/${pm.id}/step`, { ticks: 181 }, "ann")).body;
  ok(out.tick === 181 && out.state.phase === "fighting" && out.state.you.seat === 0 && out.events.some((e: Json) => e.type === "match_start"), "stepping it through the countdown");
  let steps = 0;
  while (!out.done && steps < 6000) {
    out = (await post(`/matches/${pm.id}/step`, { inputs: { "0": { control: chase(out.state, 0) } }, observe: ["state"] }, "ann")).body;
    steps++;
  }
  const ended = (await get(`/matches/${pm.id}`)).body.match as Json;
  ok(out.done && out.result.rows.length === 4 && ended.phase === "ended" && typeof ended.seed === "number" && ended.result.resultHash === out.result.resultHash, `the pilot's match is driven to its end over HTTP (${steps} steps); the seed is revealed`);
  ok(errored(await get(`/matches/${pm.id}/replay`), 401, "unauthorized"), "its replay is kept from strangers too");
  const rp = (await get(`/matches/${pm.id}/replay`, "ann")).body.replay as Replay;
  ok(rp.rulesVersion === "check" && rp.seats.length === 4 && rp.ticks === out.tick && rp.seed === ended.seed && resimulate(rp)?.resultHash === out.result.resultHash, "its replay re-simulates to the result's hash (a direct seat with autoFire, two trained brains)");

  // The latency study, run twice from scratch: the conditioning is part of the match, so it must repeat.
  const study = async () => {
    const made = await post("/matches", EXAMPLES.latencyStudy, "ann");
    const m = made.body.match as Json;
    const accepted = await put(`/matches/${m.id}/seats/0/control`, { throttle: 1, steer: -0.35, trigger: false, basedOnTick: 0 }, "ann");
    const firstStep = (await post(`/matches/${m.id}/step`, {}, "ann")).body;
    let o = firstStep;
    let ms = 0;
    let bytes = 0;
    let n = 0;
    while (!o.done && n < 8000) {
      const r = await post(`/matches/${m.id}/step`, { inputs: { "0": { control: chase(o.state, 0) } } }, "ann");
      o = r.body;
      ms += r.ms;
      bytes += JSON.stringify(o).length;
      n++;
    }
    return { made, m, accepted, firstStep, o, ms, bytes, n };
  };
  const ls = await study();
  ok(ls.made.status === 200 && ls.m.seed === 4117 && ls.m.clock.stepTicks === 2 && ls.m.seats[0].net.uplinkMs === 75 && ls.m.seats[0].net.seed === 9 && botIds(ls.m) === "RIPSAW,PILEDRIVER", "latencyStudy: created as written, seed and net echoed");
  const acc = ls.accepted;
  ok(acc.status === 200 && acc.body.ok === true && acc.body.tick === 0 && acc.body.effectiveTick >= 1 + msToTicks(60) && acc.body.effectiveTick <= 1 + msToTicks(90) && acc.body.late === false, `PUT control answers InputAccepted; 75 ± 15 ms of uplink puts it at tick ${acc.body.effectiveTick}`);
  const fs = ls.firstStep;
  ok(fs.tick === 2 && fs.done === false && Array.isArray(fs.events) && fs.state.tick === 0 && fs.state.you.seat === 0 && fs.result === null, "a step advances stepTicks and returns state and events by default; the state is the seat's delayed view");
  ok(ls.o.done && /^[0-9a-f]{64}$/.test(ls.o.result.resultHash), `latencyStudy is driven to its end (${ls.n} steps)`);
  notes.push(`HTTP lockstep, direct seat, stepTicks 2, state + events: ${(ls.ms / ls.n).toFixed(3)} ms per step, ${Math.round(ls.bytes / ls.n)} bytes per response (${ls.n} steps)`);
  const tm = (await get(`/matches/${ls.m.id}/timing`, "ann")).body;
  const t0 = tm.seats[0] as SeatTiming;
  const flying = ls.n + 1 - t0.inputs - t0.dropped;
  ok(tm.tick === ls.o.tick && tm.seats.length === 1 && flying >= 0 && flying <= 6 && t0.dropped > 0, `timing: ${ls.n + 1} sent = ${t0.inputs} applied + ${t0.dropped} lost (1%) + ${flying} in flight at the end`);
  ok(t0.stalenessTicks.n === t0.inputs && t0.stalenessTicks.p50 >= 9 && t0.stalenessTicks.p50 <= 13 && t0.inputDelayTicks.p50 >= 5 && t0.inputDelayTicks.p50 <= 7 && t0.rttMs.n === 0 && t0.net?.downlinkMs === 75, `timing: staleness about 11 ticks (p50 ${t0.stalenessTicks.p50}), input delay about 6 (p50 ${t0.inputDelayTicks.p50})`);
  const lr = (await get(`/matches/${ls.m.id}/replay`, "ann")).body.replay as Replay;
  ok(lr.seed === 4117 && lr.inputs.length === t0.inputs && resimulate(lr)?.resultHash === ls.o.result.resultHash, "its replay re-simulates to the same hash without re-applying the conditioning");
  const twice = await study();
  ok(twice.o.result.resultHash === ls.o.result.resultHash && twice.n === ls.n && twice.accepted.body.effectiveTick === acc.body.effectiveTick, "run again from scratch over HTTP, the conditioned match is the same match");
  ok(errored(await put(`/matches/${ls.m.id}/seats/0/control`, { throttle: 1 }, "ann"), 409, "wrong_phase") && errored(await post(`/matches/${ls.m.id}/step`, {}, "ann"), 409, "wrong_phase") && errored(await get(`/matches/${ls.m.id}/seats/0/sense`, "ann"), 409, "wrong_phase"), "an input, a step or a sense for a finished match is refused with wrong_phase");

  const cm = await post("/matches", EXAMPLES.commander, "ann");
  ok(cm.status === 200 && cm.body.match.clock.stepTicks === 1 && cm.body.match.seats[0].controller.level === "intent" && typeof cm.body.match.seed === "number" && botIds(cm.body.match) === "CLAMP,CYCLONE", "commander: created as written; a sandbox shows its random seed");
  await del(`/matches/${cm.body.match.id}`, "ann");
});

await group("HTTP: the guide's commander loop, and a hybrid seat", async () => {
  // The Python recipe from docs/api/README.md, line for line.
  const m = (
    await post(
      "/matches",
      {
        clock: { mode: "lockstep", stepTicks: 18 },
        seats: [
          { bot: { stock: "grabber" }, controller: { type: "remote", level: "intent" } },
          { bot: { stock: "spinner" }, controller: { type: "builtin", brain: "rules" } },
        ],
      },
      "ann",
    )
  ).body.match as Json;
  let r = await post(`/matches/${m.id}/step`, { observe: ["sense"] }, "ann");
  let out = r.body;
  ok(out.tick === 18 && out.senses["0"].available.length > 0 && out.senses["0"].perception.me.name === "CLAMP" && out.state === undefined && out.events === undefined, "observe: [sense] returns the seat's sense and nothing else");
  let steps = 0;
  let ms = 0;
  const reasons = new Set<string>();
  while (!out.done) {
    const sense = out.senses["0"];
    reasons.add(sense.reason);
    const choice = { maneuver: sense.available.includes("grab_now") ? "grab_now" : sense.available[steps % sense.available.length], basedOnTick: sense.tick };
    r = await post(`/matches/${m.id}/step`, { inputs: { "0": { intent: choice } }, observe: ["sense"] }, "ann");
    out = r.body;
    ms += r.ms;
    steps++;
  }
  ok(out.done && "winner" in out.result && out.senses === undefined, `the recipe's loop runs to a result (${steps} steps, winner ${out.result.winner})`);
  ok(reasons.has("cadence") && [...reasons].every((x) => x === "cadence" || x === "urgent"), `senses say why they were sent (${[...reasons].join(", ")})`);
  notes.push(`HTTP lockstep, intent seat, stepTicks 18, sense: ${(ms / steps).toFixed(3)} ms per step (${steps} steps)`);
  const t0 = (await get(`/matches/${m.id}/timing`, "ann")).body.seats[0] as SeatTiming;
  ok(t0.inputs === steps && t0.stalenessTicks.p50 === 1 && t0.inputDelayTicks.max === 1, "with no net block every intent takes effect on the next tick");
  const rp = (await get(`/matches/${m.id}/replay`, "ann")).body.replay as Replay;
  ok(rp.inputs.length === steps && rp.inputs.every((x) => x.intent) && resimulate(rp)?.resultHash === out.result.resultHash, "the commander's replay re-simulates to the same hash");
  const ev = (await get(`/matches/${m.id}/events?type=decision&limit=200`, "ann")).body.events as Json[];
  ok(ev.some((e) => e.source === "remote" && e.bot === "CLAMP") && ev.some((e) => e.source === "baseline" && e.bot === "CYCLONE") && ev.every((e) => e.type === "decision"), "the event log shows whose decisions they were");

  // A model choosing targets while code drives: both kinds of input on one seat, in one step.
  const h = (await post("/matches", { seed: 77, clock: { mode: "lockstep", stepTicks: 3 }, seats: [{ bot: { stock: "ram" }, controller: { type: "remote", level: "hybrid" } }, { bot: { stock: "torch" }, controller: { type: "builtin" } }] }, "ann")).body.match as Json;
  let o = (await post(`/matches/${h.id}/step`, { ticks: 181 }, "ann")).body;
  const sensed = (await get(`/matches/${h.id}/seats/0/sense`, "ann")).body.sense as Json;
  ok(sensed.reason === "requested" && sensed.seat === 0 && sensed.tick === 181 && sensed.deadlineTick > 181 && sensed.facts.opponents[0].name === "SCORCH" && sensed.available.includes("engage"), "GET sense answers on request");
  const sent = await put(`/matches/${h.id}/seats/0/intent`, { maneuver: "engage", target: "SCORCH", note: "go" }, "ann");
  ok(sent.status === 200 && sent.body.tick === 181 && sent.body.effectiveTick === 182 && sent.body.late === false, "PUT intent answers InputAccepted");
  let n = 0;
  while (!o.done) {
    const c = chase(o.state, 0);
    const control = { throttle: c.throttle, steer: c.steer };
    o = (await post(`/matches/${h.id}/step`, { inputs: { "0": n++ % 20 === 0 ? { intent: { maneuver: "engage" }, control } : { control } } }, "ann")).body;
  }
  const hr = (await get(`/matches/${h.id}/replay`, "ann")).body.replay as Replay;
  ok(hr.inputs.some((x) => x.intent) && hr.inputs.some((x) => x.control) && hr.inputs.every((x) => x.control?.trigger === undefined) && resimulate(hr)?.resultHash === o.result.resultHash, "a hybrid seat (intents, plus throttle and steer, trigger left to the server) replays exactly");
});

await group("HTTP: built-in matches, bot sources, callsigns, replay seats", async () => {
  const four: BotKind[] = ["saw", "hammer", "grabber", "flipper"];
  const b = await post("/matches", { seed: 5, seats: four.map((stock) => ({ bot: { stock }, controller: { type: "builtin", brain: "rules" } })) }, "ann");
  const bm = b.body.match as Json;
  const d = Driver.start(four.map((k, i) => defFromBuild(build(k, i))), 5, () => baselinePolicy, { nudges: true });
  d.run();
  ok(b.status === 200 && bm.phase === "ended" && bm.tick === d.steps && bm.result.winner === d.world.result!.winner && bm.result.resultHash === resultHash(d.world, d.steps), "a match with no remote seat is played inside the request and is the Driver's match for that seed");
  notes.push(`POST /matches, four built-in bots, ${bm.tick} ticks: ${b.ms.toFixed(1)} ms`);
  const st = (await get(`/matches/${bm.id}/state`, "ann")).body.state as WorldState;
  ok(st.phase === "ended" && st.tick === bm.tick && ["id", "seat", "kind", "x", "y", "heading", "vx", "vy", "hp", "hpFrac", "alive", "eliminated", "airborne", "z", "stun", "burn", "heldBy", "holding", "weapon"].every((k) => k in st.bots[0]) && ["pit", "saws", "vents", "pad", "shock"].every((k) => k in st.arena), "its final state has every field of WorldState");
  notes.push(`state for four bots: ${JSON.stringify(st).length} bytes of JSON`);
  const rp = (await get(`/matches/${bm.id}/replay`, "ann")).body.replay as Replay;
  ok(rp.matchId === bm.id && rp.inputs.length === 0 && rp.seats[0].build.name === "RIPSAW" && rp.engineVersion === bm.engineVersion && resimulate(rp)?.resultHash === bm.result.resultHash, "its replay needs no inputs");

  const e1 = (await get(`/matches/${bm.id}/events?limit=10`, "ann")).body;
  const e2 = (await get(`/matches/${bm.id}/events?sinceTick=${e1.tick}&limit=200`, "ann")).body;
  const outs = (await get(`/matches/${bm.id}/events?type=destroyed&type=pitted&type=match_end`, "ann")).body;
  ok(e1.events.length >= 10 && e1.events[0].type === "match_start" && e1.tick === e1.events[e1.events.length - 1].tick && e2.events[0].tick > e1.tick, "events come oldest first, never half a tick, and `tick` is the next sinceTick");
  ok(outs.events.length === bm.result.kills.length + 1 && outs.events.every((e: Json) => ["destroyed", "pitted", "match_end"].includes(e.type)) && outs.tick === bm.tick, "events can be filtered by type");

  const three = await post("/matches", { seats: [0, 1, 2].map(() => ({ bot: { stock: "saw" }, controller: { type: "builtin" } })) }, "ann");
  ok(botIds(three.body.match) === "RIPSAW,RIPSAW II,RIPSAW III", "stock bots of one kind are numbered in seat order: RIPSAW, RIPSAW II, RIPSAW III");
  const mix = await post(
    "/matches",
    {
      seats: [
        { bot: { entry: "mine" }, controller: { type: "builtin" } },
        { bot: { season: "current", bot: "LAUNCHER" }, controller: { type: "builtin" } },
        { bot: { build: { name: "ripsaw", kind: "saw", levels: { armor: 0 } } }, controller: { type: "idle" } },
        { bot: { stock: "saw" }, controller: { type: "builtin", brain: "trained", outputDelayMs: 100 } },
      ],
    },
    "ann",
  );
  ok(mix.status === 200 && botIds(mix.body.match) === "TIN OPENER,LAUNCHER,RIPSAW,RIPSAW II" && mix.body.match.phase === "ended", "entry, season, inline and stock bots in one match; the stock saw gives way to the inline RIPSAW");
  const mr = (await get(`/matches/${mix.body.match.id}/replay`, "ann")).body.replay as Replay;
  ok(mr.seats[2].build.levels.armor === 0 && mr.seats[0].build.levels.armor === 1 && resimulate(mr)?.resultHash === mix.body.match.result.resultHash, "the replay carries the builds as they fought");
  const noEntry = await post("/matches", { seats: [{ bot: { entry: "mine" }, controller: { type: "builtin" } }, { bot: { stock: "ram" }, controller: { type: "builtin" } }] }, "bob");
  const noSeason = await post("/matches", { seats: [{ bot: { season: "s3", bot: "NOBODY" }, controller: { type: "builtin" } }, { bot: { stock: "ram" }, controller: { type: "builtin" } }] }, "bob");
  ok(errored(noEntry, 400, "bad_request") && /have not entered a bot/.test(noEntry.body.error) && errored(noSeason, 400, "bad_request") && /no bot called NOBODY/.test(noSeason.body.error), "entry: mine without an entry, and a season bot that does not exist, are refused");

  // A replay seat over HTTP: a recorded pilot replayed against the same opponent, then under lag.
  const src = (await post("/matches", { seed: 31, clock: { mode: "lockstep", stepTicks: 4 }, seats: [{ bot: { stock: "hammer" }, controller: { type: "remote", level: "direct", assists: { autoFire: true } } }, { bot: { stock: "saw" }, controller: { type: "builtin" } }] }, "ann")).body.match as Json;
  let o = (await post(`/matches/${src.id}/step`, {}, "ann")).body;
  const again = (seat0: Json, token = "ann") => post("/matches", { seed: 31, seats: [{ bot: { stock: "hammer" }, ...seat0 }, { bot: { stock: "saw" }, controller: { type: "builtin" } }] }, token);
  const tooSoon = await again({ controller: { type: "replay", matchId: src.id, seat: 0 } });
  ok(errored(tooSoon, 400, "bad_request") && /has not ended/.test(tooSoon.body.error), "a replay seat cannot point at a match that has not ended");
  while (!o.done) o = (await post(`/matches/${src.id}/step`, { inputs: { "0": { control: chase(o.state, 0) } } }, "ann")).body;
  const same = await again({ controller: { type: "replay", matchId: src.id, seat: 0 } });
  ok(same.status === 200 && same.body.match.phase === "ended" && same.body.match.result.resultHash === o.result.resultHash && same.body.match.seats[0].controller.level === "direct" && same.body.match.seats[0].controller.assists.autoFire === true, "a replay seat reproduces the recorded match, and shows the recorded seat's configuration");
  const lag = await again({ controller: { type: "replay", matchId: src.id, seat: 0 }, net: { uplinkMs: 150 } });
  ok(lag.status === 200 && lag.body.match.result.resultHash !== o.result.resultHash, "the same inputs under 150 ms of uplink are another match");
  const lr = (await get(`/matches/${lag.body.match.id}/replay`, "ann")).body.replay as Replay;
  ok(lr.inputs.length > 0 && lr.seats[0].controller.type === "replay" && resimulate(lr)?.resultHash === lag.body.match.result.resultHash, "and that match's own replay stands alone");
  ok(errored(await again({ controller: { type: "replay", matchId: src.id, seat: 1 } }), 400, "bad_request") && errored(await again({ controller: { type: "replay", matchId: src.id, seat: 0 } }, "bob"), 400, "bad_request"), "a built-in seat has nothing to replay; someone else's sandbox match cannot be replayed");
});

await group("HTTP: forks", async () => {
  const m = (await post("/matches", { seed: 8, clock: { mode: "lockstep", stepTicks: 5 }, seats: [{ bot: { stock: "flipper" }, controller: { type: "remote", level: "direct" }, net: { uplinkMs: 40, jitterMs: 20, seed: 3 } }, { bot: { stock: "saw" }, controller: { type: "builtin", brain: "trained" } }] }, "ann")).body.match as Json;
  let o = (await post(`/matches/${m.id}/step`, { ticks: 300 }, "ann")).body;
  for (let i = 0; i < 20; i++) o = (await post(`/matches/${m.id}/step`, { inputs: { "0": { control: chase(o.state, 0) } } }, "ann")).body;
  const f = await post(`/matches/${m.id}/fork`, undefined, "ann");
  const g = await post(`/matches/${m.id}/fork`, undefined, "ann");
  ok(f.status === 200 && f.body.match.forkOf === m.id && f.body.match.tick === 400 && f.body.match.id !== m.id && f.body.match.seed === 8 && f.body.match.phase === "fighting" && f.body.match.seats[0].holder === "ann", "a fork is a new match at the parent's tick, with the same seats");
  const run = async (id: string, flip: number) => {
    let out: Json = { done: false, state: (await get(`/matches/${id}/state?seat=0`, "ann")).body.state };
    while (!out.done) out = (await post(`/matches/${id}/step`, { inputs: { "0": { control: chase(out.state, 0, flip) } } }, "ann")).body;
    return out.result.resultHash as string;
  };
  const parent = await run(m.id, 1);
  const same = await run(f.body.match.id, 1);
  const other = await run(g.body.match.id, -1);
  ok(parent === same, "stepped with the parent's inputs it ends on the parent's resultHash");
  ok(parent !== other, "stepped with other inputs it diverges");
  ok((await get("/matches?limit=200", "ann")).body.items.filter((x: Json) => x.forkOf === m.id).length === 2, "forks are listed with their parent's id");
  const ex = (await post("/matches", { kind: "exhibition", clock: { mode: "lockstep" }, seats: [{ bot: { stock: "saw" }, controller: { type: "remote", level: "direct" } }, { bot: { stock: "ram" }, controller: { type: "idle" } }] }, "ann")).body.match as Json;
  ok(errored(await post(`/matches/${ex.id}/fork`, undefined, "ann"), 409, "not_sandbox"), "an exhibition cannot be forked: not_sandbox");
  ok(errored(await post(`/matches/${m.id}/fork`, undefined, "ann"), 409, "wrong_phase"), "nor a finished match: wrong_phase");
  await del(`/matches/${ex.id}`, "ann");
});

await group("HTTP: seats claimed by invite and in the open; several holders stepping", async () => {
  const made = await post(
    "/matches",
    {
      kind: "exhibition",
      public: true,
      clock: { mode: "lockstep", stepTicks: 10 },
      seats: [
        { bot: { stock: "saw" }, controller: { type: "remote", level: "direct" } },
        { bot: { stock: "hammer" }, controller: { type: "remote", level: "direct", claim: "invite" } },
        { bot: { stock: "ram" }, controller: { type: "remote", level: "intent", claim: "open" } },
      ],
    },
    "ann",
  );
  const m = made.body.match as Json;
  const at = `/matches/${m.id}`;
  const invite = m.seats[1].invite as string;
  ok(m.phase === "lobby" && /^[0-9a-f]{16}$/.test(invite) && m.seats[1].holder === null && m.seats[1].ready === false && m.seats[2].invite === undefined, "the match waits in the lobby; its creator sees the invite code");
  ok((await get(at, "bob")).body.match.seats[1].invite === undefined && (await get(at)).body.match.seats[1].invite === undefined, "nobody else does");
  ok(errored(await post(`${at}/step`, {}, "ann"), 409, "wrong_phase") && errored(await put(`${at}/seats/0/control`, { throttle: 1 }, "ann"), 409, "wrong_phase") && (await get(`${at}/state`)).body.state.phase === "lobby", "it cannot be stepped or driven while seats are open; its state says lobby");
  ok(errored(await post(`${at}/seats/1/claim`, { invite: "nope" }, "bob"), 403, "forbidden") && errored(await post(`${at}/seats/1/claim`, {}, "bob"), 403, "forbidden"), "the invite seat needs its code");
  ok(errored(await post(`${at}/seats/0/claim`, {}, "bob"), 409, "seat_taken"), "the owner's seat cannot be claimed: seat_taken");
  const claimed = await post(`${at}/seats/1/claim`, { invite }, "bob");
  ok(claimed.status === 200 && claimed.body.match.seats[1].holder === "bob" && claimed.body.match.phase === "lobby" && (await post(`${at}/seats/1/claim`, { invite }, "bob")).status === 200, "bob takes the invite seat with the code (and may say so twice)");
  ok(errored(await post(`${at}/seats/1/claim`, { invite }, "cat"), 409, "seat_taken") && errored(await post(`${at}/seats/2/claim`, {}, "dan"), 403, "forbidden"), "a taken seat is seat_taken; claiming needs the drive scope");
  const open = await post(`${at}/seats/2/claim`, undefined, "cat");
  ok(open.status === 200 && open.body.match.phase === "countdown" && open.body.match.seats[2].holder === "cat", "cat takes the open seat and the countdown starts");
  ok((await get("/matches?scope=public", "dan")).status === 403 && (await get("/matches?scope=public", "cat")).body.items.some((x: Json) => x.id === m.id) && (await get("/matches", "bob")).body.items.some((x: Json) => x.id === m.id), "a public exhibition is listed under scope=public, and under mine for a seat's holder");
  ok(errored(await post(`${at}/step`, { inputs: { "1": { control: { throttle: 1 } } } }, "ann"), 403, "not_your_seat") && errored(await get(`${at}/state?seat=1`, "ann"), 403, "not_your_seat") && errored(await get(`${at}/seats/1/sense`, "ann"), 403, "not_your_seat"), "a holder cannot drive, read as or sense for someone else's seat");
  ok((await get(`${at}/timing`, "bob")).status === 200 && errored(await get(`${at}/timing`, "dan"), 403, "forbidden"), "a seat's holder may read the timing report");

  // Three holders: nobody's step returns until all have stepped, and all see the same tick.
  let settled = 0;
  const counted = (r: Reply) => {
    settled++;
    return r;
  };
  const a = post(`${at}/step`, { inputs: { "0": { control: { throttle: 1 } } }, ticks: 200 }, "ann").then(counted);
  const b = post(`${at}/step`, { inputs: { "1": { control: { throttle: 1 } } }, ticks: 190 }, "bob").then(counted);
  await new Promise((go) => setTimeout(go, 60));
  ok(settled === 0 && (await get(at)).body.match.tick === 0, "with three holders, two steps wait for the third");
  ok(errored(await post(`${at}/step`, {}, "ann"), 409, "wrong_phase"), "stepping twice in one step is refused");
  const c = await post(`${at}/step`, { inputs: { "2": { intent: { maneuver: "engage" } } }, ticks: 195, observe: ["sense", "state"] }, "cat");
  const [ra, rb] = await Promise.all([a, b]);
  ok(ra.body.tick === 190 && rb.body.tick === 190 && c.body.tick === 190, "then all three advance together, by the smallest `ticks` asked for");
  ok(ra.body.state.you.seat === 0 && rb.body.state.you.seat === 1 && c.body.state.you.seat === 2 && c.body.senses["2"].seat === 2 && ra.body.senses === undefined && c.body.events === undefined, "each gets their own seat's view and what they asked to observe");
  const inputs = mounted.matches.get(m.id).session.inputs;
  ok(inputs.map((x) => `${x.tick}:${x.seat}`).join() === "1:0,1:1,1:2", "their inputs took effect on the same tick, logged in seat order");
  ok((await get(at)).body.match.seed === null, "an exhibition's seed stays hidden while it is being played");
  ok(errored(await del(at, "bob"), 403, "forbidden") && (await del(at, "ann")).body.ok, "only the creator may abort");

  // stepTimeoutMs: a holder who does not step is carried on hold-last after the timeout.
  const t = (await post("/matches", { kind: "exhibition", clock: { mode: "lockstep", stepTicks: 4, stepTimeoutMs: 80 }, seats: [{ bot: { stock: "saw" }, controller: { type: "remote", level: "direct" } }, { bot: { stock: "ram" }, controller: { type: "remote", level: "direct", claim: "open" } }] }, "ann")).body.match as Json;
  await post(`/matches/${t.id}/seats/1/claim`, {}, "bob");
  const lone = await post(`/matches/${t.id}/step`, {}, "ann");
  ok(lone.status === 200 && lone.body.tick === 4 && lone.ms >= 70, `with stepTimeoutMs the step runs without the absent holder after the timeout (${Math.round(lone.ms)} ms)`);
  const waiting = post(`/matches/${t.id}/step`, {}, "ann");
  await del(`/matches/${t.id}`, "ann");
  ok(errored(await waiting, 409, "wrong_phase"), "a step waiting on a match that is aborted is answered wrong_phase");
});

await group("HTTP: what is refused, and how", async () => {
  const seats = (c0: Json, extra: Json = {}) => ({ seats: [{ bot: { stock: "saw" }, controller: c0, ...extra }, { bot: { stock: "ram" }, controller: { type: "builtin" } }] });
  const cases: [string, unknown, RegExp][] = [
    ["a Jev brain", seats({ type: "builtin", brain: "jev" }), /jev brain is retired from the API/],
    ["a Jev fallback", seats({ type: "remote", level: "intent", fallback: "jev" }), /jev brain is retired from the API/],
    ["hazardAvoid on a direct seat", seats({ type: "remote", level: "direct", assists: { hazardAvoid: true } }), /hazardAvoid is not implemented for direct seats/],
    ["an unknown controller field", seats({ type: "remote", level: "direct", holdTick: 4 }), /no field "holdTick"/],
    ["holdTicks out of range", seats({ type: "remote", level: "direct", holdTicks: 0 }), /holdTicks must be a whole number from 1 to 120/],
    ["a missing level", seats({ type: "remote" }), /level must be one of intent, direct, hybrid/],
    ["an unknown controller type", seats({ type: "human" }), /type must be one of/],
    ["one seat", { seats: [{ bot: { stock: "saw" }, controller: { type: "idle" } }] }, /two to four seats/],
    ["five seats", { seats: [0, 1, 2, 3, 4].map(() => ({ bot: { stock: "saw" }, controller: { type: "idle" } })) }, /two to four seats/],
    ["a seat with no controller", { seats: [{ bot: { stock: "saw" } }, { bot: { stock: "ram" }, controller: { type: "idle" } }] }, /needs a bot and a controller/],
    ["an unknown stock kind", { seats: [{ bot: { stock: "laser" }, controller: { type: "idle" } }, { bot: { stock: "saw" }, controller: { type: "idle" } }] }, /stock must be one of/],
    ["two seats with one callsign", { seats: [0, 1].map(() => ({ bot: { build: { name: "TWIN", kind: "saw" } }, controller: { type: "idle" } })) }, /share the callsign TWIN/],
    ["an over-budget build", seats({ type: "idle" }, { bot: { build: { name: "MAXED", kind: "saw", levels: { armor: 5, motor: 5, frame: 5, steering: 5, power: 5, cycle: 5 } } } }), /over the 60-point budget/],
    ["a bad callsign", seats({ type: "idle" }, { bot: { build: { name: "x", kind: "saw" } } }), /callsign must be/],
    ["a build of no known kind", seats({ type: "idle" }, { bot: { build: { name: "ODD ONE", kind: "laser" } } }), /unknown weapon system/],
    ["net on a built-in seat", seats({ type: "builtin" }, { net: { uplinkMs: 50 } }), /net applies to remote and replay seats/],
    ["net out of range", seats({ type: "remote", level: "direct" }, { net: { lossPct: 80 } }), /lossPct must be a number from 0 to 50/],
    ["a seed in an exhibition", { kind: "exhibition", clock: { mode: "lockstep" }, seed: 4, ...seats({ type: "idle" }) }, /seed may be chosen in sandbox matches only/],
    ["a public sandbox", { public: true, ...seats({ type: "idle" }) }, /public applies to exhibitions only/],
    ["an invite seat in a sandbox", seats({ type: "remote", level: "direct", claim: "invite" }), /sandbox match is private/],
    ["stepTicks out of range", { clock: { mode: "lockstep", stepTicks: 61 }, ...seats({ type: "idle" }) }, /stepTicks must be a whole number from 1 to 60/],
    ["speed on a lockstep clock", { clock: { mode: "lockstep", speed: 2 }, ...seats({ type: "idle" }) }, /speed applies to realtime/],
    ["a replay of nothing", seats({ type: "replay", matchId: "m-000000000000", seat: 0 }), /no such match/],
    ["a body that is not an object", [1, 2], /body must be an object/],
  ];
  for (const [name, body, sentence] of cases) {
    const r = await post("/matches", body, "ann");
    ok(errored(r, 400, "bad_request") && sentence.test(r.body.error), `${name}: 400 bad_request, "${String(r.body.error).slice(0, 80)}"`);
  }
  ok(errored(await post("/matches", "{ not json", "ann"), 400, "bad_request"), "a body that is not JSON: 400 bad_request, in the envelope");
  const noClock = await post("/matches", { kind: "exhibition", ...seats({ type: "remote", level: "direct" }) }, "ann");
  ok(noClock.status === 200 && noClock.body.match.clock.mode === "realtime" && noClock.body.match.phase === "lobby" && (await del(`/matches/${noClock.body.match.id}`, "ann")).body.ok === true, "an exhibition with no clock is realtime");
  const fast = await post("/matches", { kind: "exhibition", clock: { mode: "realtime", speed: 2 }, ...seats({ type: "idle" }) }, "ann");
  const mixed = await post("/matches", { clock: { mode: "realtime", stepTicks: 2 }, ...seats({ type: "idle" }) }, "ann");
  ok(errored(fast, 400, "bad_request") && /exhibition always runs at speed 1/.test(fast.body.error) && errored(mixed, 400, "bad_request") && /apply to lockstep matches only/.test(mixed.body.error), "an exhibition's speed is 1; stepTicks is not for realtime clocks");

  ok(errored(await get("/matches/m-000000000000", "ann"), 404, "not_found") && errored(await post("/matches/m-000000000000/step", {}, "ann"), 404, "not_found") && errored(await get("/matches/nonsense/replay"), 404, "not_found"), "an unknown match: 404 not_found");
  const m = (await post("/matches", { seed: 3, seats: [{ bot: { stock: "saw" }, controller: { type: "remote", level: "direct" } }, { bot: { stock: "grabber" }, controller: { type: "remote", level: "intent", takeoverMs: 0 } }, { bot: { stock: "ram" }, controller: { type: "builtin" } }] }, "ann")).body.match as Json;
  const at = `/matches/${m.id}`;
  const step = (body: unknown) => post(`${at}/step`, body, "ann");
  ok(errored(await get(`${at}/replay`, "ann"), 409, "wrong_phase"), "the replay of a match in progress: 409 wrong_phase");
  const wrong: [string, Promise<Reply>, number, string, RegExp][] = [
    ["a control frame for an intent seat", step({ inputs: { "1": { control: { throttle: 1 } } } }), 400, "bad_request", /seat 1 is an intent seat/],
    ["an intent for a direct seat", step({ inputs: { "0": { intent: { maneuver: "engage" } } } }), 400, "bad_request", /seat 0 is a direct seat/],
    ["an input for a built-in seat", put(`${at}/seats/2/control`, { throttle: 1 }, "ann"), 403, "not_your_seat", /do not hold seat 2/],
    ["throttle out of range", step({ inputs: { "0": { control: { throttle: 2 } } } }), 400, "bad_request", /throttle must be a number from -1 to 1/],
    ["a trigger that is not a boolean", step({ inputs: { "0": { control: { trigger: 1 } } } }), 400, "bad_request", /trigger must be true or false/],
    ["an unknown maneuver", step({ inputs: { "1": { intent: { maneuver: "dance" } } } }), 400, "bad_request", /maneuver must be one of/],
    ["a target that is not in the match", step({ inputs: { "1": { intent: { maneuver: "engage", target: "NOBODY" } } } }), 400, "bad_request", /no bot called NOBODY/],
    ["targeting itself", step({ inputs: { "1": { intent: { maneuver: "engage", target: "CLAMP" } } } }), 400, "bad_request", /cannot target itself/],
    ["a basedOnTick from the future", step({ inputs: { "0": { control: { throttle: 1, basedOnTick: 99 } } } }), 400, "bad_request", /basedOnTick 99 is ahead/],
    ["one good input and one bad", step({ inputs: { "0": { control: { throttle: 1 } }, "1": { intent: { maneuver: "engage", target: "NOBODY" } } } }), 400, "bad_request", /no bot called NOBODY/],
    ["a seat index that is not one", step({ inputs: { x: { control: {} } } }), 400, "bad_request", /keyed by seat index/],
    ["ticks out of range", step({ ticks: 601 }), 400, "bad_request", /ticks must be a whole number from 1 to 600/],
    ["an unknown observation", step({ observe: ["video"] }), 400, "bad_request", /observe must be one of/],
    ["an unknown field in a frame", put(`${at}/seats/0/control`, { throtle: 1 }, "ann"), 400, "bad_request", /no field "throtle"/],
    ["a note that is too long", put(`${at}/seats/1/intent`, { maneuver: "engage", note: "x".repeat(121) }, "ann"), 400, "bad_request", /at most 120 characters/],
    ["a seat that is not an index", put(`${at}/seats/9/control`, { throttle: 1 }, "ann"), 400, "bad_request", /index from 0 to 3/],
    ["a seat the match does not have", get(`${at}/seats/3/sense`, "ann"), 404, "not_found", /no seat 3/],
    ["claiming a built-in seat", post(`${at}/seats/2/claim`, {}, "ann"), 400, "bad_request", /not a remote seat/],
    ["a bad sinceTick", get(`${at}/events?sinceTick=-4`, "ann"), 400, "bad_request", /sinceTick must be a whole number/],
    ["a bad limit", get("/matches?limit=0", "ann"), 400, "bad_request", /limit must be a whole number from 1 to 200/],
    ["a bad scope", get("/matches?scope=all", "ann"), 400, "bad_request", /scope must be mine or public/],
    ["a bad phase", get("/matches?phase=paused", "ann"), 400, "bad_request", /phase must be one of/],
  ];
  for (const [name, req, status, code, sentence] of wrong) {
    const r = await req;
    ok(errored(r, status, code) && sentence.test(r.body.error), `${name}: ${status} ${code}, "${String(r.body.error).slice(0, 80)}"`);
  }
  ok((await get(at, "ann")).body.match.tick === 0 && mounted.matches.get(m.id).session.inputs.length === 0 && (await get(`${at}/timing`, "ann")).body.seats.every((x: SeatTiming) => x.inputs === 0 && x.dropped === 0), "none of the refused requests changed the match (one bad input refuses the whole step)");

  // Paging and the phase filter, then the concurrent limit over HTTP.
  const all = (await get("/matches?limit=200", "ann")).body;
  const page1 = (await get("/matches?limit=3", "ann")).body;
  const page2 = (await get(`/matches?limit=3&cursor=${page1.nextCursor}`, "ann")).body;
  ok(all.items.length > 6 && all.nextCursor === null && page1.items.length === 3 && page1.items[0].id === m.id && page1.nextCursor === "3" && page2.items[0].id === all.items[3].id, "GET /matches pages newest first with limit and cursor");
  const live = (await get("/matches?phase=countdown&limit=200", "ann")).body.items as Json[];
  ok(live.length >= 1 && live.every((x) => x.phase === "countdown") && (await get("/matches?phase=ended&limit=200", "ann")).body.items.every((x: Json) => x.result !== null), "and filters by phase");
  for (const x of all.items as Json[]) if (x.phase !== "ended" && x.phase !== "aborted" && !x.forkOf) await del(`/matches/${x.id}`, "ann");
  const four = await Promise.all([0, 1, 2, 3].map(() => post("/matches", EXAMPLES.commander, "ann")));
  const fifth = await post("/matches", EXAMPLES.commander, "ann");
  ok(four.every((r) => r.status === 200) && errored(fifth, 429, "rate_limited") && Number(fifth.headers.get("retry-after")) >= 1, "a fifth match in progress: 429 rate_limited with Retry-After");
  const done = await post("/matches", { seats: [{ bot: { stock: "saw" }, controller: { type: "builtin" } }, { bot: { stock: "ram" }, controller: { type: "builtin" } }] }, "ann");
  ok(done.status === 200 && errored(await del(`/matches/${done.body.match.id}`, "ann"), 409, "wrong_phase"), "a built-in match is not held back by the limit, and a finished match cannot be aborted");
});

server.close();

/* ------------------------------------------------------------------------------------------------ */
/* Numbers worth keeping                                                                             */
/* ------------------------------------------------------------------------------------------------ */

{
  const four: BotKind[] = ["saw", "hammer", "grabber", "flipper"];
  const perTick = (seats: (seed: number) => Seat[]): string => {
    let ticks = 0;
    const t = performance.now();
    for (let seed = 1; seed <= 20; seed++) ticks += finish(session(seed, seats(seed))).tick;
    return (((performance.now() - t) * 1000) / ticks).toFixed(2);
  };
  const plain = perTick(() => four.map((k): Seat => [k, rules()]));
  const seamed = perTick(() => four.map((k, i): Seat => [k, i === 0 ? remote("hybrid") : rules()]));
  const framed = perTick(() => four.map((k, i): Seat => [k, i === 0 ? remote("hybrid") : rules(), i === 0 ? net({ downlinkMs: 75 }) : undefined]));
  notes.push(`engine, four bots, 20 matches each: ${plain} µs per tick with no seam, ${seamed} with a driven seat, ${framed} with a delayed downlink (a world copy per tick)`);
}

console.log(`\n${notes.map((n) => `  ${n}`).join("\n")}`);
console.log(`\n${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
