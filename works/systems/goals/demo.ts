/**
 * #goals/demo: a mid-era docket with a Shift Report on top, an ambition half done and the Induction card at 5 of 8.
 * DOM-free: the caller passes a way to sound the whistle (the shell's World, when there is one).
 */
import { EV } from "../../core/keys";
import type { Ctx } from "../../core/types";
import { isSigned, pickAmbition, signLetter, slice, stampBook, suggestedName } from "./rules";

export function applyDemo(ctx: Ctx, whistle?: () => void): void {
  const s = slice(ctx), st = ctx.state;
  if (s.demo) return;
  s.demo = true;
  // The demonstration's hand has signed the letter already, with the name pencilled on its dotted line.
  if (!isSigned(st)) signLetter(ctx, suggestedName(st));
  if (whistle) for (let i = 0; i < 80 && st.clock.shift < 70; i++) whistle();
  const name = (i: number) => st.residents[i]?.name ?? `r${i}`;
  const crewmates = st.residents.filter((r) => r.crewId === st.player.crewId && r.id !== "you").map((r) => r.name);
  const outsiders = st.residents.filter((r) => r.crewId !== st.player.crewId);

  // The ambition: top out a scheme as its largest shareholder, two steps of four done.
  if (!s.amb.pick && !s.amb.kept.length) pickAmbition(ctx, "topout");
  ctx.emit(EV.placed, { who: outsiders[0]?.id ?? "r5", crates: 14, schemeId: "tramshed" });
  ctx.emit(EV.placed, { who: "you", crates: 12, schemeId: "tramshed" });

  // The Induction card: five of eight.
  ctx.emit(EV.runSold, { who: "you", good: "windings", crates: 9, credits: 108, road: "7-A to 17-C" });
  ctx.emit(EV.inset, { who: "you", level: 1 });
  ctx.emit(EV.visit, { who: "you", pay: 40, charge: 18, shownOut: false });
  ctx.emit("tote.placed", { who: "you", stake: 20 });

  // A Register with something on it.
  ctx.enter("First to throw the inset on Level 1", crewmates[0] ?? name(1));
  ctx.enter("First to throw the inset on Level 1", st.player.name);
  ctx.enter("First hearing won from Class A", outsiders[1]?.name ?? name(6));
  ctx.enter("First hearing won from Class A", crewmates[1] ?? name(2));
  ctx.enter("First strongroom opened: Accounts", outsiders[2]?.name ?? name(7));
  ctx.enter("Shortest winning hearing: 11 s", outsiders[3]?.name ?? name(8), { record: true });

  // The shift's notices, from everyone, then the whistle that reports them.
  ctx.notice(`Line 7-A hearing at 14.00: the Company files a Class B grabber against ${st.player.bot.name}.`, { kind: "hooter", cause: "The Company", place: "lines" });
  ctx.notice(`${st.player.name} hauled 9 crates of windings from 7-A to the 17-C bin. 108 cr.`, { cause: st.player.name, place: "trade" });
  ctx.notice(`${crewmates[0] ?? "mara"} sold a run of 14 cells at the 17-A bin for 168 cr.`, { cause: crewmates[0] ?? "mara", place: "trade" });
  ctx.notice(`${crewmates[1] ?? "ox"} threw the inset on Level 2. Counted for the town: 3 of 24.`, { cause: crewmates[1] ?? "ox", place: "deep" });
  ctx.notice(`${outsiders[0]?.name ?? "dot"} placed 6 crates of plate on the Tram Shed. Footings full.`, { cause: outsiders[0]?.name ?? "dot", place: "town", kind: "board" });
  ctx.notice(`${st.crews[2]?.name ?? "Branch 19"} took Line 12-B from GANGER 12B at its hearing, 41 s.`, { cause: st.crews[2]?.name ?? "Branch 19", place: "lines", kind: "board" });
  ctx.notice(`${outsiders[4]?.name ?? "greta"} was shown out of Accounts. Two parcels came up the tube; a brass clock stayed on the carpet.`, { cause: outsiders[4]?.name ?? "greta", place: "offices" });
  ctx.notice("Schedule of rates revised: cells up 12 cr at every bin in District 17.", { cause: "The Cashier's Office", place: "trade" });
  ctx.notice("NOTICE TO HANDS. The pit door on Level 3 has seized open. Keep clear of the rim.", { cause: "By Order", place: "deep", kind: "board" });
  if (whistle) whistle();
  // One stamp come in, as a resident would leave it.
  const by = outsiders[5]?.name ?? "pim";
  const text = `${st.player.name} hauled 9 crates of windings from 7-A to the 17-C bin. 108 cr.`;
  ctx.notice(`${by} stamped it OBLIGED: ${text}`, { cause: by, place: "goals" });
  s.cameIn.push({ era: st.clock.era, shift: st.clock.shift, who: by, stamp: "OBLIGED", text });
  if (outsiders[5]) stampBook(ctx, outsiders[5].id).got.obliged++;
}
