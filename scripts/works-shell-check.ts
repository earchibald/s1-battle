/**
 * Headless check of the shell's rules: the whistle ticket's figures over a whole era and the turn of the next, and the
 * save check that guards Import save. The screens themselves are checked in a real browser (see the shell's report).
 *
 *   npx tsx scripts/works-shell-check.ts [--seed N]
 */
import { World, newWorld } from "../works/core/world";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { changes, snapshot } from "../works/shell/whistle";
import { looksLikeSave } from "../works/shell/sheets";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
let failures = 0;
const fail = (what: string) => { failures++; console.log(`FAIL ${what}`); };

const world = new World(newWorld(seed));
world.use(SYSTEMS);
const total = SHIFTS_PER_ERA + SHIFTS_PER_WEEK;
let quiet = 0, posted = 0, audits = 0, rowsMax = 0;
for (let i = 0; i < total; i++) {
  const p = world.state.player;
  // spend a little, as a resident would, so the charge line has more than one form
  if (i % 3 === 1) p.charge = Math.max(0, p.charge - 40);
  const before = snapshot(world, {});
  world.soundWhistle();
  const w = changes(world, before);
  const charge = w.rows.find(([k]) => k === "Charge");
  if (!charge) fail(`no charge row at shift ${i}`);
  const audited = world.state.clock.era !== before.era;
  if (audited) { audits++; if (!w.rows.some(([k]) => k === "Audit")) fail("no Audit row at the turn of the era"); }
  // a shift may bring more than the usual charge (a system can grant some); never less unless the bank spilled
  if (!audited && before.charge + before.chargePerShift <= p.chargeMax && !charge![1].endsWith(`${p.charge - before.charge} in.`)) fail(`charge row wrong at shift ${i}: ${charge![1]}`);
  const credits = w.rows.find(([k]) => k === "Credits");
  if (!audited && (p.credits !== before.credits) !== !!credits) fail(`credits row out of step at shift ${i}`);
  for (const [, v] of w.rows) if (/—|–|!|\bvs\b/.test(v)) fail(`voice: ${v}`);
  const n = Number(w.rows.find(([k]) => k === "Posted")![1].match(/^(\d+)/)?.[1] ?? 0);
  posted += n;
  if (w.quiet) quiet++;
  rowsMax = Math.max(rowsMax, w.rows.length);
}
if (audits !== 1) fail(`expected one Audit in ${total} shifts, saw ${audits}`);
if (!looksLikeSave(JSON.parse(JSON.stringify(world.state)))) fail("a played town does not pass the save check");
for (const bad of [null, 3, "x", {}, { clock: { era: 1, shift: 0 } }, { ...newWorld(1), residents: "none" }]) if (looksLikeSave(bad)) fail(`save check let through ${JSON.stringify(bad).slice(0, 40)}`);
console.log(`ran ${total} shifts: ${quiet} quiet for the resident, ${posted} notices counted on tickets, at most ${rowsMax} rows on a ticket, ${audits} Audit`);
console.log(failures ? `FAILED: ${failures}` : "ok");
process.exit(failures ? 1 : 0);
