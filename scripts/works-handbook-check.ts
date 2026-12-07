/**
 * Headless check of the book of rules (works/systems/handbook): the content file, the corners the hand turns down over
 * a newcomer's first fortnight, the two slips sent to show by doing, the instructing allowance, the crew's later corners,
 * and a whole era with the system in at 3, 6 and 24 people.
 *
 *   npx tsx scripts/works-handbook-check.ts [--seed N]
 */
import { readFileSync } from "node:fs";
import { EV } from "../works/core/keys";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK } from "../works/core/types";
import { World, newWorld } from "../works/core/world";
import { SYSTEMS } from "../works/systems";
import { handbook } from "../works/systems/handbook/index";
import { RULE, RULES, fill, validateContent } from "../works/systems/handbook/book";
import { ALLOWANCE, REGISTER_LINE, TRIGGERS, slice } from "../works/systems/handbook/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
let failures = 0, errorsLogged = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { errorsLogged++; origError(...a); };
const ok = (cond: unknown, what: string) => { if (!cond) { failures++; origError(`FAIL: ${what}`); } else console.log(`  ok  ${what}`); };
const all = () => [...SYSTEMS.filter((s) => s.id !== handbook.id), handbook];

// ---- the content
console.log("content");
{
  const path = new URL("../works/systems/handbook/content.json", import.meta.url);
  const json = JSON.parse(readFileSync(path, "utf8"));
  const errs = validateContent(json);
  ok(errs.length === 0, `content.json validates${errs.length ? `: ${errs.slice(0, 5).join("; ")}` : ""}`);
  ok(RULES.length === 48 && RULES[0]!.id === "letter" && RULES[47]!.id === "kept" && RULES.every((r, i) => r.n === i + 1), "48 rules numbered 1 to 48 in order");
  const bad = structuredClone(json);
  bad.rules.pop(); bad.rules.push({ ...bad.rules[0] }); bad.rules.push({ id: "stranger", title: "x", printed: "x", margin: "x" }); bad.forms.marked = " ";
  const e2 = validateContent(bad);
  ok(e2.some((x) => /kept appears 0/.test(x)) && e2.some((x) => /letter appears 2/.test(x)) && e2.some((x) => /stranger/.test(x)) && e2.some((x) => /forms.marked/.test(x)), "a broken file is caught (missing, twice, stranger, empty)");
  ok(fill("{mentor} of {branch}, {nobody}", { mentor: "mara", branch: "Branch 07" }) === "mara of Branch 07, {nobody}", "fill leaves unknown placeholders");
  ok(TRIGGERS.map(([id]) => id).join() === "letter,one-job,open-box,pin,hold,dock,claim,stand,bench,cage,face,inset,clock-in,want,wall,tote,slips,strays,mains,meetings,rival,audit", "trigger table in order");
}

// ---- a newcomer's first fortnight, pressing nothing
console.log("the first fortnight");
{
  const world = new World(newWorld(seed, "you", 24));
  const asks: { id: string; kind: string; from: string; ref: string; at: number; looks: boolean; now: number }[] = [];
  const refusedAt = new Map<string, number>();
  world.ctx.on(EV.answered, (p) => { if (String(p?.id ?? "").startsWith("handbook.") && p?.answer === "lapsed") refusedAt.set(String(p.id), world.ctx.now()); });
  world.ctx.on(EV.ask, (p) => {
    if (p?.by !== "handbook") return;
    const at = Number(String(p.ref).split(":")[1]);
    asks.push({ id: String(p.id), kind: p.kind, from: p.from, ref: p.ref, at, looks: world.ctx.willLookIn(p.from, at), now: world.ctx.now() });
  });
  world.use(all());
  const ctx = world.ctx, st = world.state;
  const mentor = st.flags["you.mentor"] as string;
  ok(typeof mentor === "string" && ctx.resident(mentor)?.crewId === st.player.crewId, `the person is put with a crew-mate (${ctx.resident(mentor)?.name})`);
  ctx.seen("you");
  const perWhistle: number[] = [];
  for (let i = 0; i < 42; i++) {
    const before = slice(ctx).corners.length;
    world.soundWhistle();
    perWhistle.push(slice(ctx).corners.length - before);
  }
  const corners = slice(ctx).corners;
  console.log(`  corners: ${corners.map((c) => `${c.id}@${c.at}`).join(", ")}`);
  ok(perWhistle.every((n) => n <= 1), "at most one corner a whistle");
  ok(new Set(corners.map((c) => c.id)).size === corners.length, "no corner turned twice");
  ok(corners[0]?.id === "letter" && corners[0]?.at === 1, "the letter's corner first, at the first whistle");
  ok(corners.every((c) => c.by === mentor && !c.later), "every corner turned by the hand");
  ok(corners.length >= 6, `the hand turned a good few corners (${corners.length})`);
  const notes = st.notices.filter((n) => n.place === "handbook");
  ok(notes.filter((n) => n.cause === ctx.resident(mentor)?.name).length === corners.length + 1, "a notice for each corner and one from Personnel, each naming the hand");
  const dk = world.docket().filter((l) => l.from === "handbook");
  ok(dk.length > 0 && dk.every((l) => l.span === "yours" && l.mark && l.go?.place === "handbook" && !!RULE(l.go.sub ?? "")), "docket lines go to the book at their rule");
  const cage = asks.filter((a) => a.kind === "cage"), sig = asks.filter((a) => a.kind === "signature");
  // Kept: posted and not refused by goals in the same whistle (goals answers a slip that breaks its limits at once, lapsed).
  const kept = (k: string) => asks.filter((a) => a.kind === k && refusedAt.get(a.id) !== a.now);
  console.log(`  cage asks: ${cage.map((a) => `${a.ref} at ${a.now}`).join(", ") || "none"}; signature asks: ${sig.map((a) => `${a.ref} at ${a.now}`).join(", ") || "none"}`);
  ok(corners.some((c) => c.id === "cage") && corners.some((c) => c.id === "clock-in"), "the cage and clock-in corners were turned");
  ok(kept("cage").length === 1 && cage.length >= 1 && cage.length <= 4, "one cage slip kept (tried at most four times)");
  ok(kept("signature").length === 1 && sig.length >= 1 && sig.length <= 4, "one signature slip kept (tried at most four times)");
  ok([...cage, ...sig].every((a) => a.from === mentor && a.looks && a.at > a.now), "each slip is for a whistle the hand looks in at");
  ok(sig.every((a) => a.at % 3 === 2), "the signature is for a 22.00");
  ok(cage.every((a) => a.at <= a.now + 6), "the cage is within six whistles");
  ok(slice(ctx).slips.cage.sent && slice(ctx).slips.signature.sent, "both slips recorded as sent");

  // Open a rule: its corner is smoothed and leaves the docket.
  const first = dk[0]!.go!.sub!;
  for (const c of slice(ctx).corners) if (c.id === first) c.read = ctx.now();
  ok(!world.docket().some((l) => l.from === "handbook" && l.go?.sub === first), "an opened rule leaves the docket");

  // Stamp the card.
  console.log("the card stamped");
  // Every allowance credited, by whom and how much (the hand's purse moves by their own doings in the same whistle).
  const allowances: { who: string; n: number }[] = [];
  const credit = ctx.credit;
  ctx.credit = (who, n, why) => { if (why === "handbook.allowance") allowances.push({ who, n }); credit(who, n, why); };
  const purse = ctx.purse(mentor);
  st.tutorial.done = true;
  world.soundWhistle();
  ok(allowances.length === 1 && allowances[0]!.who === mentor && allowances[0]!.n === ALLOWANCE, `the hand is paid the allowance of ${ALLOWANCE} cr (purse ${purse} to ${ctx.purse(mentor)})`);
  ok(st.notices.some((n) => n.place === "handbook" && n.text.includes(`${ALLOWANCE} cr`)), "the notice says what was paid");
  ok(st.register.some((e) => e.what === REGISTER_LINE && e.who === ctx.resident(mentor)?.name), "the Register names the hand");
  ok(ctx.betweenWhy(mentor, "you").some((w) => w.w === 2), "the hand's card has the deed");
  for (let i = 0; i < 6; i++) world.soundWhistle();
  ok(allowances.length === 1 && st.register.filter((e) => e.what === REGISTER_LINE).length === 1, "paid once only");
  const n0 = slice(ctx).corners.length;
  while (st.clock.era === 1) world.soundWhistle();
  const later = slice(ctx).corners.slice(n0);
  console.log(`  later corners: ${later.map((c) => `${c.id}@${c.at} by ${ctx.resident(c.by)?.name}`).join(", ") || "none"}`);
  ok(later.every((c) => RULE(c.id)?.later && c.later), "after induction only later rules are marked");
  const weeks = later.map((c) => Math.floor(c.at / SHIFTS_PER_WEEK));
  ok(new Set(weeks).size === weeks.length, "no more than one a week");
  ok(later.every((c) => ctx.resident(c.by)?.crewId === st.player.crewId), "turned by crew-mates");
  ok(JSON.stringify(JSON.parse(JSON.stringify(st.places.handbook))) === JSON.stringify(st.places.handbook), "slice is plain JSON");
}

// ---- a whole era with the system in
console.log("a whole era");
for (const people of [3, 6, 24]) {
  const before = errorsLogged;
  const world = new World(newWorld(seed, "you", people));
  world.use(all());
  world.ctx.seen("you");
  for (let i = 0; i < SHIFTS_PER_ERA + SHIFTS_PER_WEEK; i++) { world.soundWhistle(); world.docket(); handbook.badge?.(world.ctx); }
  const s = slice(world.ctx);
  ok(errorsLogged === before, `${people} people: an era and a week without error (${s.corners.length} corners, mentor ${world.ctx.resident(String(world.state.flags["you.mentor"]))?.name ?? "none"})`);
}

console.log(failures || errorsLogged ? `FAILED: ${failures} checks, ${errorsLogged} errors logged` : "ok");
process.exit(failures || errorsLogged ? 1 : 0);
