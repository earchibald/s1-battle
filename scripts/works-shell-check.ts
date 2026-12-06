/**
 * Headless check of the shell's rules: the whistle chit's figures over a whole era and the turn of the next, the save
 * check that guards Read a copy in, and (keeper three) the seven places and the two sheets that replaced the Trade and
 * Tote tabs (R5), the ? sheet's words, the strip's figures for a newcomer (R6), the chit after a carry to a bin (R7) and
 * the town's picture at the gates (R3). The screens themselves are looked at in a real browser.
 *
 *   npx tsx scripts/works-shell-check.ts [--seed N]
 */
import { World, newWorld } from "../works/core/world";
import { SHIFTS_PER_ERA, SHIFTS_PER_WEEK } from "../works/core/types";
import { SYSTEMS } from "../works/systems";
import { changes, postingLine, snapshot } from "../works/shell/whistle";
import { howText, looksLikeSave } from "../works/shell/sheets";
import { SHEET_PLACES, land, pictureDue, putPictureAway, stripFigures, tabs } from "../works/shell/route";
import { postOffer, threeOffers } from "../works/places/trade/rules";

const args = process.argv.slice(2);
const seed = Number(args[args.indexOf("--seed") + 1]) || 1961;
let failures = 0;
const fail = (what: string) => { failures++; console.log(`FAIL ${what}`); };
const eq = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };

const world = new World(newWorld(seed));
world.use(SYSTEMS);

// ---- R5: seven places, in their order (keys 1 to 7), and the old addresses still landing on the same screens.
eq("the tabs", tabs(world.systems).map((s) => s.id), ["goals", "lines", "town", "deep", "offices", "progress", "knockon"]);
for (const id of Object.keys(SHEET_PLACES)) {
  const sys = world.systems.find((s) => s.id === id);
  if (!sys?.mount) fail(`${id} has no screen to open as a sheet`);
  if (sys?.nav) fail(`${id} is still a tab`);
}
eq("#trade", land("trade", undefined), { place: "goals", sheet: { id: "trade" } });
eq("#trade/demo", land("trade", "demo"), { place: "goals", sheet: { id: "trade", sub: "demo" } });
eq("#tote", land("tote", undefined), { place: "lines", sheet: { id: "tote" } });
eq("#tote/slips", land("tote", "slips"), { place: "lines", sheet: { id: "tote", sub: "slips" } });
eq("#tote/fixture:x from the town", land("tote", "fixture:x", { id: "town", sub: "house" }), { place: "town", sub: "house", sheet: { id: "tote", sub: "fixture:x" } });
eq("#trade/line:7-B from the yard", land("trade", "line:7-B", { id: "lines", sub: "board" }), { place: "lines", sub: "board", sheet: { id: "trade", sub: "line:7-B" } });
eq("#lines/board", land("lines", "board"), { place: "lines", sub: "board" });
eq("an empty address", land("", undefined), { place: "goals" });

// ---- The ? sheet: seven places, the pin and the YOURS row, and the paper by its settled names.
{
  const text = howText(world).map(([hd, ps]) => `${hd}\n${ps.join("\n")}`).join("\n");
  for (const must of ["The seven places", "PIN", "YOURS", "waybill", "chit", "slip", "say", "The whole board", "Grandstand"]) if (!text.includes(must)) fail(`the ? sheet does not say "${must}"`);
  for (const bad of [/\bnine\b/i, /\bturn on\b/i, /\bticket\b(?!'s practical| office)/, /—|–|!|\bvs\b/]) if (bad.test(text)) fail(`the ? sheet says ${bad}`);
  if (!/1 to 7 open the places/.test(text)) fail("the ? sheet does not give the keys 1 to 7");
}

// ---- R6: brass and punch tape join the strip once held, or once the newcomer's days are over.
{
  const st = JSON.parse(JSON.stringify(world.state));
  st.player.brass = 0; st.player.punchTape = 0;
  eq("a newcomer holding none", stripFigures(st, true), { brass: false, tape: false });
  st.player.brass = 2;
  eq("a newcomer holding brass", stripFigures(st, true), { brass: true, tape: false });
  eq("past the first days", stripFigures(st, false), { brass: true, tape: true });
}

const total = SHIFTS_PER_ERA + SHIFTS_PER_WEEK;
let quiet = 0, posted = 0, audits = 0, rowsMax = 0, postingRows = 0, pictureSeen = false;
for (let i = 0; i < total; i++) {
  const p = world.state.player;
  // spend a little, as a resident would, so the charge line has more than one form
  if (i % 3 === 1) p.charge = Math.max(0, p.charge - 40);
  // R7: post the Company's offer (a carry to a bin) in the first boxes, as the verdict's first chit did.
  if (i < 3) {
    const at = world.ctx.boxes()[0]!;
    const o = threeOffers(world.ctx, "you", at).company;
    if (o) postOffer(world.ctx, "you", at, o); else fail(`no Company offer for the box at whistle ${i}`);
  }
  const before = snapshot(world, {});
  world.soundWhistle();
  const w = changes(world, before);
  const charge = w.rows.find(([k]) => k === "Charge");
  if (!charge) fail(`no charge row at shift ${i}`);
  const audited = world.state.clock.era !== before.era;
  if (audited) { audits++; if (!w.rows.some(([k]) => k === "Audit")) fail("no Audit row at the turn of the era"); }
  // The chit says what the posting did, in the report's own words, and never that an article was "carried home".
  const did = postingLine(world.state);
  const prow = w.rows.find(([k]) => k === "Posting");
  if (did && prow?.[1] !== did) fail(`the chit's posting row at shift ${i} is ${JSON.stringify(prow?.[1])}, the report says ${JSON.stringify(did)}`);
  if (prow) postingRows++;
  if (i < 3 && !prow) fail(`no posting row on the chit after the carry at whistle ${i}`);
  if (w.rows.some(([, v]) => /carried home/.test(v) && !/home/.test(did ?? ""))) fail(`the chit says something was carried home at shift ${i}: ${JSON.stringify(w.rows)}`);
  const arts = w.rows.find(([k]) => k === "Articles");
  if (arts && !(arts[1].includes(world.state.player.articles[world.state.player.articles.length - 1]!.name) && /Yours to keep/.test(arts[1]))) fail(`the articles row does not name the article and where it went: ${arts[1]}`);
  // R3: the gates set the picture flag; the shell shows it over the screen and Close puts it away for good.
  if (audited) {
    if (pictureDue(world.state) !== before.era) fail(`the picture is not due after the gates of Era ${before.era}: ${pictureDue(world.state)}`);
    else pictureSeen = true;
    putPictureAway(world.state);
    if (pictureDue(world.state) !== null) fail("the picture is still due after it was put away");
  } else if (pictureDue(world.state) !== null && !pictureSeen) fail(`the picture is due at shift ${i}, before any gates`);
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
if (!pictureSeen) fail("the town's picture was never due at the gates");
if (pictureDue(world.state) !== null) fail("the picture came back by itself after it was put away");
if (!looksLikeSave(JSON.parse(JSON.stringify(world.state)))) fail("a played town does not pass the save check");
for (const bad of [null, 3, "x", {}, { clock: { era: 1, shift: 0 } }, { ...newWorld(1), residents: "none" }]) if (looksLikeSave(bad)) fail(`save check let through ${JSON.stringify(bad).slice(0, 40)}`);
console.log(`ran ${total} shifts: ${quiet} quiet for the resident, ${posted} notices counted on chits, at most ${rowsMax} rows on a chit, ${postingRows} chits led by the posting, ${audits} Audit, the picture ${pictureSeen ? "due at the gates and put away" : "never due"}`);
console.log(failures ? `FAILED: ${failures}` : "ok");
process.exit(failures ? 1 : 0);
