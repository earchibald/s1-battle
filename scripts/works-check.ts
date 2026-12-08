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
const people = args.includes("--people") ? Number(args[args.indexOf("--people") + 1]) : undefined;

let failures = 0;
const origError = console.error;
console.error = (...a: unknown[]) => { failures++; origError(...a); };

const world = new World(newWorld(seed, "you", people));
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
// A name is a person: nothing anywhere in the state carries a resident id or name from an empty house.
{
  const occupied = new Set(st.residents.map((r) => r.id));
  const letNames = new Set(st.residents.map((r) => r.name));
  const allNames = ["mara", "ox", "len", "dot", "pim", "greta", "sol", "wren", "tab", "ida", "bram", "nell", "fitch", "ada", "col", "june", "rook", "hal", "vi", "mott", "enid", "gus", "peg"];
  const empty = allNames.filter((n) => !letNames.has(n));
  // Every string value in the state (keys are field names and are left out), then every object key that is an id.
  const values: string[] = [], keys: string[] = [];
  const walk = (x: unknown): void => {
    if (typeof x === "string") values.push(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { keys.push(k); walk(v); }
  };
  walk({ places: st.places, register: st.register, counts: st.counts, fixtures: st.fixtures, lines: st.lines, strays: st.strays, notices: st.notices });
  const strays = [...new Set([...values, ...keys].filter((s) => /^r\d+$/.test(s) && !occupied.has(s)))];
  const text = values.join("\n");
  const ghost = empty.filter((n) => new RegExp(`\\b${n}\\b`).test(text));
  if (strays.length || ghost.length) { failures++; origError(`an empty house acted: ids ${strays.join(", ") || "none"}; names ${ghost.join(", ") || "none"}`); }
  if (st.residents.length !== (people ?? 24)) { failures++; origError(`${st.residents.length} residents for ?people=${people ?? 24}`); }
  if (st.crews.some((c) => c.members.length > 4)) { failures++; origError("a crew of more than four"); }
}
console.log(`ran ${total} shifts with ${world.systems.length} systems and ${st.residents.length} people: now ${world.ctx.when()}`);
console.log(`notices ${st.notices.length}, register ${st.register.length}, docket lines read ${docketLines}, live mods ${st.mods.length}, state ${Math.round(JSON.stringify(st).length / 1024)} KB`);
console.log(failures ? `FAILED: ${failures} errors` : "ok");
process.exit(failures ? 1 : 0);
