/**
 * Headless check of The Works prototype: build a world, register every system, sound the whistle through a whole era
 * and a week of the next, and make sure nothing throws, state stays JSON, and the docket can be read at every shift.
 *
 *   npx tsx scripts/works-check.ts [--seed N] [--only id,id]
 */
import { World, newWorld } from "../works/core/world";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK } from "../works/core/types";
import { SYSTEMS } from "../works/systems";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]!.split(",") : null;

let failures = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { failures++; origError(...a); };

const world = new World(newWorld(seed));
world.use(only ? SYSTEMS.filter((s) => only.includes(s.id)) : SYSTEMS);
const total = SHIFTS_PER_ERA + SHIFTS_PER_WEEK;
let docketLines = 0;
for (let i = 0; i < total; i++) {
  world.soundWhistle();
  docketLines += world.docket().length;
  if (i % SHIFTS_PER_WEEK === 0) {
    const round = JSON.parse(JSON.stringify(world.state));
    if (JSON.stringify(round) !== JSON.stringify(world.state)) { failures++; origError("state does not survive JSON at shift", i); }
  }
}
const st = world.state;
console.log(`ran ${total} shifts with ${world.systems.length} systems: now ${world.ctx.when()}`);
console.log(`notices ${st.notices.length}, register ${st.register.length}, docket lines read ${docketLines}, live mods ${st.mods.length}, state ${Math.round(JSON.stringify(st).length / 1024)} KB`);
console.log(failures ? `FAILED: ${failures} errors` : "ok");
process.exit(failures ? 1 : 0);
