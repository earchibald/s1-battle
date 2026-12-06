/**
 * Headless check of ruling R10, "A neighbour on the first day", and of the crates slip answered by what a neighbour holds.
 *
 * 1. Seeds 1961, 7 and 42 at 24, 12 and 6 people, a fresh game, the person's first act at shift 0 (outside a whistle):
 *    by the second whistle a slip from a crew-mate, addressed to the person by name, is open. Then, in one game the
 *    person answers it (for crates: one posting that brings the hold home, then the press), in another leaves it, in a
 *    third lets it lapse; the next Shift Report says what came of it under YOURS (answered) or PASSED (left, lapsed).
 * 2. A crates slip from the person to each understudy in turn: one who holds the crates to spare sends them as a fair bet;
 *    one whose pinned want needs them declines, with the reason, and never sends.
 *
 *   npx tsx scripts/works-firstday-check.ts
 */
import { World, newWorld } from "../works/core/world";
import { EV } from "../works/core/keys";
import { GOOD_LABEL, SHIFTS_PER_DAY, type Good } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { FIRST_DAY_WHISTLES, answerSlip, leaveSlip, nb, openTo, sendAsk, slipLines, type Slip } from "../works/systems/goals/neighbours";
import { pinnedWant, setPin, wantsOf } from "../works/systems/goals/pin";
import { slice } from "../works/systems/goals/rules";
import { firstOpenBox, homeOffers, postOffer } from "../works/places/trade/rules";

let failures = 0, passes = 0;
function ok(cond: unknown, what: string): void {
  if (cond) passes++;
  else { failures++; console.error(`FAIL: ${what}`); }
}
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);

type Mode = "answer" | "leave" | "lapse";
function play(seed: number, people: number, mode: Mode) {
  const w = new World(newWorld(seed, "you", people));
  w.use(SYSTEMS);
  const c = w.ctx, st = w.state;
  st.player.name = "pemberton";
  st.residents.find((r) => r.id === "you")!.name = "pemberton";
  c.seen("you");
  const arrived = st.flags["you.arrived"] as number;
  for (let i = 0; i < FIRST_DAY_WHISTLES; i++) w.soundWhistle();
  const N = nb(c);
  const mates = (id: string) => st.residents.some((r) => r.id === id && r.crewId === st.player.crewId && r.id !== "you");
  const slip = openTo(N, "you").find((s) => mates(s.from) && s.sent > arrived && s.sent <= arrived + FIRST_DAY_WHISTLES) as Slip | undefined;
  const out = { slip, from: slip ? st.residents.find((r) => r.id === slip.from)! : null, line: "", where: "", note: "", lapsedAt: 0, moved: 0 };
  if (!slip) return { ...out, c, st };
  if (mode === "answer") {
    const m = slip.kind === "crates" ? (slip.ref ?? "").match(/^crates:(\w+):(\d+)/) : null;
    if (m) {
      // The posting the slip names: carry a hold home, then press SEND THE CRATES.
      const g = m[1] as Good, n = Number(m[2]);
      for (let k = 0; k < 6 && c.held("you", g) < n && slip.status === "open"; k++) {
        const at = firstOpenBox(c, "you");
        const o = at !== null ? homeOffers(c, "you", at, g)[0] : undefined;
        if (o && at !== null) postOffer(c, "you", at, o);
        w.soundWhistle();
      }
      out.note = `carried ${c.held("you", g)} ${GOOD_LABEL[g]} home by ${c.when()}`;
      const before = c.held(slip.from, g), mine = c.held("you", g);
      const why = answerSlip(c, slip.id, "you");
      out.moved = c.held(slip.from, g) - before;
      ok(why === null, `${seed}/${people}: the newcomer can answer ${slip.from}'s crates slip within its time (${why ?? "answered"}; ${out.note})`);
      ok(out.moved === mine - c.held("you", g) && out.moved > 0, `${seed}/${people}: the crates leave the newcomer's store and reach the asker's, none made or lost (${out.moved})`);
    } else {
      const why = answerSlip(c, slip.id, "you");
      ok(why === null, `${seed}/${people}: the newcomer can answer the ${slip.kind} slip (${why ?? "answered"})`);
    }
    // A place in the cage or a second signature is said by the Deep or the Offices at its hour, a whistle or two on.
    let rep = slice(c).reports[slice(c).reports.length - 1]!;
    for (let k = 0; k < 4; k++) {
      w.soundWhistle();
      rep = slice(c).reports[slice(c).reports.length - 1]!;
      out.line = (rep.notes ?? []).find((t) => t.includes(out.from!.name) && !/^You answered /.test(t)) ?? "";
      if (out.line) break;
    }
    out.where = "YOURS";
    ok(!!out.line && !/^You answered /.test(out.line), `${seed}/${people}: the next report says under YOURS what the answer did (${(rep.notes ?? []).join(" | ")})`);
  } else {
    if (mode === "leave") leaveSlip(c, slip.id, "you");
    for (let k = 0; k < 12 && slip.status === "open"; k++) w.soundWhistle();
    if (mode === "leave") w.soundWhistle();
    out.lapsedAt = slip.closed ?? -1;
    const rep = slice(c).reports[slice(c).reports.length - 1]!;
    out.line = (rep.passed ?? []).find((t) => t.includes(out.from!.name)) ?? "";
    out.where = "PASSED";
    ok(slip.status === (mode === "leave" ? "left" : "lapsed"), `${seed}/${people}: the slip ends ${mode === "leave" ? "declined" : "lapsed"} (${slip.status})`);
    // R4: PASSED prints consequences only. A claim goes in with the filer's machine and a want stands short; a place in
    // the cage or a second signature not given changes nothing of the asker's that can be said, so nothing is printed.
    if (slip.kind === "crates" || slip.kind === "stand") ok(!!out.line, `${seed}/${people}: the next report says under PASSED what came of the slip ${mode === "leave" ? "declined" : "let lapse"} (${(rep.passed ?? []).join(" | ")})`);
    else ok(!out.line, `${seed}/${people}: a ${slip.kind} slip ${mode === "leave" ? "declined" : "let lapse"} puts nothing under PASSED (${(rep.passed ?? []).join(" | ")})`);
  }
  return { ...out, c, st };
}

// --- 1. The first day.
const rows: string[][] = [];
/** Crates slips whose quoted posting read differently two whistles on (a price that moved, read as it stands). */
let movedQuotes = 0;
/** What each first-day slip asked for, to see they are drawn from different needs. */
const asks = new Set<string>();
const tempers: Record<string, number> = {};
for (const seed of [1961, 7, 42]) for (const people of [24, 12, 6]) {
  const a = play(seed, people, "answer");
  ok(!!a.slip, `${seed}/${people}: a crew-mate's slip to the newcomer is open by the second whistle`);
  if (!a.slip) { rows.push([String(seed), String(people), "none", "", "", "", ""]); continue; }
  ok(a.slip.text.split("\n").length >= 2 || a.slip.kind !== "crates", `${seed}/${people}: a crates slip says what it would take (${a.slip.text})`);
  if (a.slip.kind === "crates") {
    // The posting is named and priced when the slip is read, never frozen into it when sent: read again after the gate
    // has moved, it quotes the gate as it stands.
    const r = new World(newWorld(seed, "you", people)); r.use(SYSTEMS);
    r.ctx.seen("you");
    for (let i = 0; i < FIRST_DAY_WHISTLES; i++) r.soundWhistle();
    const sl = openTo(nb(r.ctx), "you").find((s) => s.id === a.slip!.id)!;
    const g = (sl.ref ?? "").split(":")[1] as Good;
    const live = () => { const at = firstOpenBox(r.ctx, "you"); return at === null ? undefined : homeOffers(r.ctx, "you", at, g)[0]?.text; };
    const line0 = slipLines(r.ctx, sl).find((t) => t.startsWith("One posting does it"));
    ok(!/\d+ cr/.test(sl.text) && !!line0 && line0 === `One posting does it: ${live()}`, `${seed}/${people}: the slip names the posting that brings the hold home, priced as read (${line0})`);
    r.soundWhistle(); r.soundWhistle();
    const line1 = slipLines(r.ctx, sl).find((t) => t.startsWith("One posting does it"));
    ok(line1 === (live() ? `One posting does it: ${live()}` : undefined), `${seed}/${people}: read two whistles on, it quotes the posting as it stands then (${line0} | ${line1})`);
    if (line1 && line1 !== line0) movedQuotes++;
  }
  // The asker's need is real: a crates slip is for a want of theirs that is short of that good, and pinned.
  if (a.slip.kind === "crates") {
    const m = (a.slip.ref ?? "").match(/^crates:(\w+):(\d+):(.+)$/);
    ok(!!m && a.c.pinOf(a.slip.from) !== undefined, `${seed}/${people}: the crates slip names the want it is for (${a.slip.ref})`);
  }
  tempers[a.from!.temper ?? "?"] = (tempers[a.from!.temper ?? "?"] ?? 0) + 1;
  asks.add(a.slip.text.split("\n")[0]!.replace(/, by \w+day.*$/, "").replace(/\b(at|,) \w+day \d\d\.\d\d.*$/, ""));
  const l = play(seed, people, "leave");
  const z = play(seed, people, "lapse");
  ok(l.slip?.id === a.slip.id && z.slip?.id === a.slip.id && l.slip?.text === a.slip.text, `${seed}/${people}: the same slip in every replay of the same town (deterministic)`);
  const sentAt = a.slip.sent - (a.st.flags["you.arrived"] as number);
  rows.push([String(seed), String(people), `${a.from!.name} (${a.from!.temper})`, `${a.slip.kind}, whistle ${sentAt}`, cut(a.slip.text.split("\n")[0]!, 70), cut(a.line, 90), cut(z.line, 90), cut(l.line, 70)]);
}

ok(asks.size >= 4, `the first-day slips are drawn from the crew-mates' different needs, not all one ask (${asks.size} different in 9: ${[...asks].join(" | ")})`);

// --- 2. A crates slip to an understudy: spare crates are sent, crates their own pin needs are not.
const answered = { spare: { done: 0, left: 0, lapsed: 0 }, needed: { done: 0, left: 0, lapsed: 0 } } as Record<"spare" | "needed", Record<string, number>>;
/** The same, counting only slips whose understudy looked in at least once while it was open. */
const seen = { spare: {}, needed: {} } as Record<"spare" | "needed", Record<string, number>>;
const reasons = new Set<string>();
let unspared = 0;
for (const seed of [1961, 7, 42]) {
  for (const k of ["spare", "needed"] as const) {
    const base = new World(newWorld(seed, "you", 24));
    for (const r of base.state.residents.filter((x) => x.id !== "you")) {
      const w = new World(newWorld(seed, "you", 24));
      const c = w.ctx;
      // Listened for before the places are in, so it runs before trade moves the crates: nobody sends what their pin needs.
      c.on(EV.answer, (p) => {
        if (p?.kind !== "crates" || p.who === "you") return;
        const m = String(p.ref ?? "").match(/^crates:(\w+):(\d+)/);
        if (!m) return;
        const pw0 = pinnedWant(c, String(p.who)), pw = pw0?.id === `goals.slip.${p.id}` ? null : pw0;
        const pn = pw?.needs.find((n) => n.of === "crates" && n.good === m[1]);
        const held = c.held(String(p.who), m[1] as Good);
        if (held - Math.min(held, pn?.need ?? 0) < Number(m[2])) unspared++;
      });
      w.use(SYSTEMS);
      c.seen("you");
      for (let i = 0; i < SHIFTS_PER_DAY; i++) w.soundWhistle();
      const g: Good = "grit";
      // "needed": their pin is a room that wants grit, and they hold just what it needs. "spare": nothing pinned wants grit.
      const room = wantsOf(c, r.id).find((x) => x.needs.some((n) => n.of === "crates" && n.good === g));
      if (k === "needed") { if (!room) continue; setPin(c, r.id, room.id, room.title); }
      else setPin(c, r.id, null);
      const need = k === "needed" ? room!.needs.find((n) => n.of === "crates" && n.good === g)!.need : 0;
      const target = need + (k === "spare" ? 4 : 0), had = c.held(r.id, g);
      if (had < target) c.stock(r.id, g, target - had); else c.unstock(r.id, g, had - target);
      const sl = sendAsk(c, { from: "you", to: r.id, kind: "crates", text: `Crates wanted: 2 ${GOOD_LABEL[g]} by Friday, for a favour.`, ref: `crates:${g}:2:check` });
      if (typeof sl === "string") continue;
      let looked = false;
      for (let i = 0; i < 8 && sl.status === "open"; i++) { if (k === "needed") setPin(c, r.id, room!.id, room!.title); w.soundWhistle(); if (c.present(r.id) && c.now() < sl.until) looked = true; }
      answered[k][sl.status] = (answered[k][sl.status] ?? 0) + 1;
      if (looked) seen[k][sl.status] = (seen[k][sl.status] ?? 0) + 1;
      if (sl.status === "left") for (const x of nb(c).news) if (x.to === r.id && /declined/.test(x.text)) reasons.add(x.text.replace(r.name, "NAME").replace(/\d+/g, "n"));
    }
  }
}
const rate = (x: Record<string, number>) => { const t = (x.done ?? 0) + (x.left ?? 0) + (x.lapsed ?? 0); return t ? (x.done ?? 0) / t : 0; };
ok(rate(seen.spare) >= 0.7, `a neighbour with crates to spare who looks in is a fair bet: sent on ${Math.round(rate(seen.spare) * 100)} in 100 slips (${Math.round(rate(answered.spare) * 100)} in 100 of all, counting those who never looked in before it lapsed)`);
ok(unspared === 0 && (answered.needed.left ?? 0) > 0, `no neighbour sends crates its pinned want needs, and one that declines says why (${unspared} sent; ${JSON.stringify(answered.needed)})`);
ok(rate(answered.needed) < rate(answered.spare) / 2, `asking a neighbour whose pin needs the crates is a poor bet (${Math.round(rate(answered.needed) * 100)} in 100 sent, where they carried more home)`);
ok([...reasons].some((t) => /holds n grit and needs n for the /.test(t)) && [...reasons].every((t) => !/slip: .*needs n for .*slip/.test(t)), `a refusal names the want the crates are kept for, never the slip itself`);

// --- The table.
const head = ["seed", "people", "from", "kind, sent", "the slip", "answered: next report, YOURS", "let lapse: next report, PASSED", "left: PASSED"];
console.log(head.join(" | "));
for (const r of rows) console.log(r.join(" | "));
console.log(`first-day askers by temperament: ${JSON.stringify(tempers)}`);
console.log(`crates slips whose quoted posting had moved when read two whistles on: ${movedQuotes}`);
console.log(`crates slip to an understudy, 3 seeds at 24: spare ${JSON.stringify(answered.spare)} (${Math.round(rate(answered.spare) * 100)} in 100 sent; ${Math.round(rate(seen.spare) * 100)} in 100 where they looked in); needed by their pin ${JSON.stringify(answered.needed)}`);
const kinds = new Set([...reasons].map((t) => t.replace(/^.*for a favour\. \w+ /, "")));
console.log(`refusals read: ${[...kinds].join(" | ")}`);
console.log(`firstday check: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
