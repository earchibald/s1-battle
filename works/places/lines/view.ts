/** The yard's screen: the lines board, hearings, results, the bench. Uses the DOM; rules live in rules.ts. */
import { GOOD_LABEL, type Ctx, type Fixture, type WorksLine } from "../../core/types";
import { CLASSES, type Fighter, type Kind } from "../../engine/api";
import { button, facts, fold, grid, h, modal, note, panel, para, row, screen, table, tag, toast } from "../../ui/kit";
import { DAYS } from "../../core/world";
import {
  CLAIM_CHARGE, CLAIM_FEE, CLOSE, ID, KIND_NOTE, SCOUT_TAPE, SHED_BRASS, STRAY_CHARGE,
  boutSlip, burning, buyScout, buyShed, cachedChance, canFile, certText, chanceStep, claimsFor, classShift, clearStray, crewName,
  denned, fighterLabel, fileClaim, fireStation, fireStationCause, holderEntry, holderLabel, hoardText, hourLabel, lineHour, machineOf,
  playerFighter, postedClass, scoutReport, setBench, setShed, setupDemo, slice, strayFighter, withdraw,
  whoName, yourClaims, type Bout, type Machine,
  STAND_CHARGE, auditClaims, auditLine, auditSealed, canStand, march, refreshAudit, standFor, byRuleClass, byRuleLine, fileByRule,
  askStand, claimantFighter, feeFor, freeText, freeToStand, keeperOf, matesOf, relieve, residentFighter, residentMachine, scoutedBy, standDown, unkept, strayPay,
  mayCover, lineWants, heardDaily, classIdx, claimFixture, acrossText,
} from "./rules";
import { EV } from "../../core/keys";
import { drawWorkbench, whenIdle } from "./bench-view";
import { mountPicture } from "../../systems/audit/view";
// R5 (keeper three): the Tote's prices, form and slip ride on each hearing's row here, and a line's row opens Trade's
// whole board at that line. Both are sheets the shell opens over the yard (#tote/..., #trade/line:<id>).
import { stakePicker, toteCell } from "../tote/row";

/** The Tote's cell for a fixture on the calendar, or a dash where it is not priced. */
const toteFor = (ctx: Ctx, f: Fixture): Node | string => toteCell(ctx, f) ?? h("span.dim", "not priced");

let tab: "board" | "bench" | "picture" = "board";
let lastSub: string | undefined;

/**
 * Win chances are worked out in the page's idle time, a few trial fights at a slice, so the screen never waits on
 * them: a stock machine's are read from the engine's table at once, a resident's own build is sampled (24 fights a
 * figure) and kept with the game under a hash of the build and the opponent.
 */
let queue: { a: Fighter; b: Fighter; el: HTMLElement }[] = [];
let pump: (() => void) | null = null;
/** Figures worked out since the game was last saved: a few are kept at a time, so a shut tab loses little. */
let unsaved = 0;
function stopPump(): void { queue = []; pump?.(); pump = null; }
function lazyChance(ctx: Ctx, a: Fighter, b: Fighter, el: HTMLElement): void {
  const hit = cachedChance(ctx, a, b);
  if (hit !== undefined) { el.textContent = `${Math.round(hit * 100)}%`; return; }
  el.textContent = "...";
  el.title = "The clerk is working it out from trial fights";
  queue.push({ a, b, el });
  if (!pump) pump = whenIdle(step);
  function step() {
    pump = null;
    const job = queue[0];
    if (!job) { if (unsaved) ctx.save(); unsaved = 0; return; }
    const known = cachedChance(ctx, job.a, job.b) !== undefined;
    const p = chanceStep(ctx, job.a, job.b, 24, 14);
    if (p !== undefined) {
      queue.shift();
      job.el.textContent = `${Math.round(p * 100)}%`;
      job.el.title = "";
      if (!known && ++unsaved >= 6) { ctx.save(); unsaved = 0; }
    }
    pump = whenIdle(step);
  }
}

export function mountLines(el: HTMLElement, ctx: Ctx, sub?: string): () => void {
  let openWatch = false, openClaim = false;
  if (sub !== lastSub) {
    lastSub = sub;
    if (sub === "bench" || sub === "bench-demo") tab = "bench";
    else if (sub === "picture") tab = "picture";
    else if (sub === "demo" || sub === "board" || sub === "watch" || sub === "claim") tab = "board";
    else if (tab === "picture") tab = "board";
    openWatch = sub === "watch"; openClaim = sub === "claim";
  }
  // #lines/picture: the town's picture of the era just closed, as the Audit took it at the gates.
  if (tab === "picture") {
    stopPump();
    el.append(row(h("h2", "The yard"), button("Lines and hearings", () => { tab = "board"; ctx.redraw(); }), button("The bench", () => { tab = "bench"; ctx.redraw(); })));
    mountPicture(el, ctx);
    return () => stopPump();
  }
  // The demo gives your crew a line and a free claim: only on an unsaved ?fresh visit (screenshots), never in a saved game.
  if ((sub === "demo" || sub === "watch") && /[?&]fresh/.test(location.search)) setupDemo(ctx);
  if (openWatch) {
    // #lines/watch: the demo board with your finished hearing already playing.
    const b = [...slice(ctx).board].reverse().find((x) => x.yours && x.kind === "hearing");
    if (b) setTimeout(() => watch(ctx, b.a, b.b, b.seed, `Hearing, Line ${b.lineId}`, boutSlip(ctx, b)), 0);
  }
  if (openClaim) {
    // #lines/claim: the claim form for the first line you could file on.
    const l = ctx.state.lines.find((x) => canFile(ctx, x).ok);
    if (l) setTimeout(() => claimForm(ctx, l), 0);
  }
  stopPump();
  // The Audit's claims follow your machines as they stand now (a refit, or another keeper).
  refreshAudit(ctx);

  const tabs = row(
    h("h2", "The yard"),
    button("Lines and hearings", () => { tab = "board"; ctx.redraw(); }, { tone: tab === "board" ? "go" : "plain" }),
    button("The bench", () => { tab = "bench"; ctx.redraw(); }, { tone: tab === "bench" ? "go" : "plain" }),
  );
  el.append(tabs);
  let stopBench: (() => void) | null = null;
  if (tab === "bench") stopBench = drawBench(el, ctx, sub === "bench-demo" && /[?&]fresh/.test(location.search)); else drawBoard(el, ctx);
  return () => { stopBench?.(); stopPump(); };
}

// ---------------------------------------------------------------- the board

function drawBoard(el: HTMLElement, ctx: Ctx): void {
  const st = ctx.state, sl = slice(ctx), crew = st.player.crewId, now = st.clock.shift;

  // Docket and machine, side by side.
  const mine = yourClaims(ctx);
  const held = st.lines.filter((l) => l.holder === crew);
  const docketRows: HTMLElement[] = [];
  for (const c of mine) {
    const line = st.lines.find((l) => l.id === c.lineId)!;
    const open = c.hearing - now >= CLOSE;
    const f = claimantFighter(ctx, c, line), e = c.entrant ?? c.who;
    const form = h("b", "");
    lazyChance(ctx, f, holderEntry(ctx, line), form);
    const filedBy = c.who === "you" ? "" : `, filed for the crew by ${whoName(ctx, c.who)},`;
    const entry = e === "you" ? `your ${f.name} (${f.kind})` : `${whoName(ctx, e)}'s ${f.name} (${f.kind})`;
    const ask = c.ask;
    const askText = !ask ? null
      : ask.state === "done" ? `${ask.to === "you" ? "You" : whoName(ctx, ask.to)} pressed Stand.`
        : ask.state === "open" ? `${ask.to === "you" ? "You are" : `${whoName(ctx, ask.to)} is`} asked to stand ${residentMachine(ctx, ask.to).name} in its place, open to ${hourLabel(ctx, c.hearing - CLOSE)}. If ${ask.to === "you" ? "you leave" : "they leave"} it, ${residentMachine(ctx, c.who).name} fights.`
          : `${whoName(ctx, ask.to)} ${ask.state === "left" ? "left the slip" : "did not answer"}. ${residentMachine(ctx, c.who).name} fights.`;
    // The claim's own hearing, by its id: two crews may claim one line at one whistle, each a hearing of its own.
    const fx = claimFixture(ctx, c);
    docketRows.push(h("div.claim",
      para(h("b", `Claim, Line ${line.id}`), `${filedBy} heard ${hourLabel(ctx, c.hearing)}. Entry: ${entry} against ${holderLabel(ctx, line)}. Form `, form, ".",
        askText ? h("span", " ", tag(ask!.state === "done" ? "stood" : ask!.state === "open" ? "asked" : "not stood", ask!.state === "done" ? "good" : "note"), " ", askText) : null),
      fx ? toteCell(ctx, fx) : null,
      row(
        open ? tag(`docket open until ${hourLabel(ctx, c.hearing - CLOSE)}`, "note") : tag("docket closed, entries sealed", "dim"),
        open && c.who === "you" && !ask && matesOf(ctx, "you").length ? button("Ask a crew-mate to stand", () => askForm(ctx, c.id)) : null,
        open && c.who === "you" ? button("Withdraw", () => { withdraw(ctx, c.id); toast(`Claim on Line ${line.id} withdrawn. Charge is not returned.`); ctx.redraw(); }, { title: "The charge is not returned" }) : null,
      )));
  }
  for (const line of held) {
    const against = claimsFor(ctx, line.id).filter((c) => c.crewId !== crew);
    const co = against.find((c) => c.crewId === "company");
    const scout = scoutReport(ctx, line), scoutBy = scoutedBy(ctx, line);
    const k = keeperOf(ctx, line);
    const out = k && k !== "you" && !ctx.lampLit(k);
    const lastSeen = k && out ? ctx.lastSeen(k) : null;
    const keeps = !k ? "No machine keeps it: a claim on it walks over."
      : k === "you" ? `Your ${residentMachine(ctx, "you").name} keeps it.`
        : `${whoName(ctx, k)}'s ${residentMachine(ctx, k).name} keeps it, as last fitted.${out ? ` ${whoName(ctx, k)}'s lamp is out${lastSeen ? ` since ${DAYS[ctx.day(lastSeen.shift)]}` : ""}.` : ""}`;
    docketRows.push(h("div.claim",
      para(h("b", `Line ${line.id} is your crew's`), ` (${GOOD_LABEL[line.good]}). Hearing ${lineHour(line)}. ${keeps} `,
        against.length ? `${against.length} claim${against.length > 1 ? "s" : ""} filed against it${co ? `, one by the Company (Class ${co.grade} ${line.gang.kind})` : ""}.` : "No claim filed yet.",
        scout ? h("span", " ", tag("scouted", "note"), ` On the crew's board${scoutBy && scoutBy !== "you" ? `, from ${whoName(ctx, scoutBy)}` : ""}: ${scout}`) : null),
      // The next fight for the crew's line, priced: a bout with a crew machine in it is the bet worth a look (the verdict).
      // Every claim heard at that whistle is a hearing of its own, each with its own prices.
      ...((fs) => fs.filter((f) => f.shift === fs[0]?.shift))(st.fixtures.filter((f) => (f.by === ID || f.by === "audit") && !f.result && (f.id.split(".")[1] === line.id || auditLine(ctx, f)?.id === line.id)).sort((x, y) => x.shift - y.shift))
        .map((f) => h("div", h("span.dim", `${hourLabel(ctx, f.shift)}, ${f.title}: `), toteCell(ctx, f))),
      row(
        // Cover for a keeper whose lamp is out, or for a line nobody keeps: never against a mate who is about.
        k !== "you" && mayCover(ctx, line, "you").ok ? button(`Put ${residentMachine(ctx, "you").name} in its place`, () => {
          const r = relieve(ctx, line.id);
          toast(r.ok ? `${residentMachine(ctx, "you").name} keeps Line ${line.id}.` : r.why, r.ok ? "good" : "bad");
          ctx.redraw();
        }, { title: "Your machine keeps the line from now, by your own press. Claims whose docket is open meet it." }) : null,
        k === "you" ? button(`Stand ${residentMachine(ctx, "you").name} down`, () => {
          const r = standDown(ctx, line.id);
          toast(r.ok ? `${residentMachine(ctx, "you").name} stood down from Line ${line.id}.` : r.why, r.ok ? "good" : "bad");
          ctx.redraw();
        }, { tone: "warn", title: "Until a crew-mate puts a machine in, a claim on the line walks over." }) : null,
      ),
    ));
  }
  // Lines your crew lost this era: winning one back is a want you may pin, and the day sheet then carries it.
  const pinned = ctx.pinOf("you");
  for (const w of lineWants(ctx, "you")) {
    const lineId = w.id.split(".").pop()!, gone = sl.gone?.[lineId];
    const line = st.lines.find((l) => l.id === lineId);
    if (!line) continue;
    const can = canFile(ctx, line);
    docketRows.push(h("div.claim",
      para(h("b", w.title), `. Your crew lost it ${gone ? hourLabel(ctx, gone.at) : "this era"}; it stands with ${line.holder ? crewName(ctx, line.holder) : `the Company (${holderLabel(ctx, line)})`}. ${w.needs.map((n) => (n.of === "cr" ? `${n.have} of ${n.need} cr for the fee` : `${n.label}: ${n.have ? "yes" : "not yet"}`)).join(", ")}.`),
      row(
        pinned === w.id ? tag("pinned", "good") : button("Pin", () => { ctx.emit(EV.pin, { who: "you", id: w.id }); ctx.redraw(); }, { title: "Pin this as the one thing you are working toward. One pin at a time." }),
        can.ok ? button(can.reply ? "File a reply" : "File a claim", () => claimForm(ctx, line), { tone: "go" }) : h("span.dim", can.why),
      )));
  }
  if (!docketRows.length) docketRows.push(para("Nothing filed. File a claim on a line below: your machine fights its holder at the line's hearing."));
  // The crew across the way, said once beside the crew's own lines.
  const across = acrossText(ctx);
  if (across) docketRows.push(para(h("span.dim", across)));
  // Entries by rule: the order names the claim, and the resident files it with one press. Nothing is filed at the whistle.
  const cap = byRuleClass(ctx);
  if (cap) {
    const rl = byRuleLine(ctx);
    docketRows.unshift(h("div.claim",
      para(h("b", "Entries by rule"), `, at or under Class ${cap}. `, rl
        ? `First on the board: Line ${rl.id} (${GOOD_LABEL[rl.good]}), ${holderLabel(ctx, rl)}, heard ${hourLabel(ctx, canFile(ctx, rl).hearing!)}.`
        : `No Company line at or under Class ${cap} has an open docket you can file on.`),
      rl ? row(button(`File on Line ${rl.id} (${costText(ctx)})`, () => {
        const r = fileByRule(ctx);
        toast(r.ok ? `Claim on Line ${r.lineId} filed and sealed, by rule.` : r.why, r.ok ? "good" : "bad");
        ctx.redraw();
      }, { tone: "go", title: "The order names the line. The press files the claim with the bench machine." })) : null));
  }

  // In the person's first days the yard shows what they can act on (the free claim, the lines to claim, their machine),
  // and the rest behind one closed row each (keeper three, R6).
  const fresh = ctx.newcomer();
  const machineFacts: [string, string][] = [
    ["On the bench", `${ctx.engine.brief(playerFighter(ctx, "bench"))}; ${certText(ctx, "bench")}`],
    ["In the shed", sl.shed ? `${ctx.engine.brief(playerFighter(ctx, "shed"))}; works below and on the floors, never at a hearing` : "empty"],
    ["Keeps", (() => { const k = held.filter((l) => keeperOf(ctx, l) === "you").map((l) => l.id); return k.length ? `Line${k.length > 1 ? "s" : ""} ${k.join(", ")} for your crew` : "no line"; })()],
    ["Your crew", matesOf(ctx, "you").length ? matesOf(ctx, "you").map((m) => `${whoName(ctx, m)}'s ${residentMachine(ctx, m).name}${ctx.lampLit(m) ? "" : " (lamp out)"}`).join(", ") : "nobody else on your street"],
    ["Record", `${sl.stats.filed} ${sl.stats.filed === 1 ? "claim" : "claims"} filed, ${sl.stats.won} won, ${sl.stats.lost} lost; Company claims beaten off, ${sl.stats.defended}`],
  ];
  // A newcomer reads the machine by name and kind; its sheet, points and certificate are a press away with the rest.
  const benchMachine = machineOf(ctx, "bench");
  const machinePanel = panel("Your machine",
    facts(fresh ? [["On the bench", `${benchMachine.name}, a ${benchMachine.kind}`]] : machineFacts),
    fresh ? fold("Its sheet, your crew's machines and the record", facts(machineFacts)) : null,
    row(button("The bench", () => { tab = "bench"; ctx.redraw(); }, { tone: "go" })),
  );
  el.append(grid(panel("Docket", ...docketRows), machinePanel));

  // The Audit: the Company's claims, what stands for each line, and a resident's part in it.
  const audit = auditClaims(ctx);
  if (march(ctx) || audit.length) el.append(auditPanel(ctx, audit));

  // The lines board, by district.
  const shiftC = classShift(ctx);
  const districts = [...new Set(st.lines.map((l) => l.district))];
  const rows: (Node | string)[][] = [];
  for (const d of districts) {
    for (const line of st.lines.filter((l) => l.district === d)) rows.push(lineRow(ctx, line));
  }
  const howNote = note(`A claim costs ${CLAIM_CHARGE} charge and the Company's transfer fee of ${CLAIM_FEE} cr, and is filed with your own machine. A crew that holds no line files one claim a week free of the fee. You may ask one crew-mate to stand theirs in its place. One claim a crew at a hearing, and none against a crew that holds fewer lines than yours, save a reply for a line your crew lost at its last hearing. Each claimant fights the holder one against one at the hearing's whistle; the fastest winner takes the line, and the machine that took it keeps it. The docket closes ${CLOSE} shifts before the whistle and entries are sealed then. The Company's gangs file against anyone, a class stronger the longer a line is held.`);
  const fullTable = table(["Line", "Makes", "Held by", "Gang's unit", "Hearing", "Claims", "Form", ""], rows);
  const shiftNotes = [
    shiftC.n ? note(`Every gang's posted class is shifted ${shiftC.n > 0 ? "up" : "down"} ${Math.abs(shiftC.n)}. Cause: ${shiftC.causes.join("; ")}.`) : null,
    fireStation(ctx) ? note(`In force: ${fireStationCause(ctx)}. A fire at a line is out by the next whistle and does not spread.`)
      : st.lines.some((l) => burning(ctx, l.id)) ? note("A line alight makes half its output, and with no Fire Station on the wall a fire may spread to the next line in its district.") : null,
  ];
  if (fresh) {
    // The lines a newcomer could claim now, easiest first: line, what it makes, when it is heard, the form, and the press.
    const near = st.lines.filter((l) => l.holder !== crew && canFile(ctx, l).ok)
      .sort((x, y) => classIdx(postedClass(ctx, x)) - classIdx(postedClass(ctx, y)) || (canFile(ctx, x).hearing ?? 0) - (canFile(ctx, y).hearing ?? 0)).slice(0, 4);
    el.append(panel("Lines to claim",
      freeText(ctx) ? para(h("b", "The free claim. "), freeText(ctx)) : null,
      near.length ? table(["Line", "Makes", "Heard", "Form", ""], near.map((l) => {
        const form = h("b", "");
        lazyChance(ctx, playerFighter(ctx), holderEntry(ctx, l), form);
        return [boardLink(ctx, l), GOOD_LABEL[l.good], hourLabel(ctx, canFile(ctx, l).hearing!), form, button("File a claim", () => claimForm(ctx, l), { tone: "go" })];
      })) : para("No line can be claimed by your crew just now."),
      fold("All twelve lines", [...shiftNotes, fullTable]),
      fold("How a claim is heard", howNote),
    ));
  } else {
    el.append(panel("The lines", ...shiftNotes, fullTable, freeText(ctx) ? note(freeText(ctx)) : null, howNote));
  }

  // Posted hearings and results: in the first days, behind one closed row.
  const posted = st.fixtures.filter((f) => f.by === ID && !f.result).sort((a, b) => a.shift - b.shift);
  const postedBody = [posted.length ? row(stakePicker(ctx)) : null,
    // The Tote's column comes straight after the line, so a phone sees the prices before the table scrolls.
    posted.length ? table(["When", "Line", "The Tote", "Claimant", "Holder", "Stake"], posted.slice(0, 14).map((f) => { const r = fixtureRow(ctx, f); return [r[0]!, r[1]!, toteFor(ctx, f), ...r.slice(2)]; })) : para("No hearings posted."),
    posted.length > 14 ? note(`And ${posted.length - 14} more.`) : null];
  const results = [...sl.board].filter((b) => b.kind === "hearing").reverse().slice(0, 12);
  const resultsBody = results.length ? h("div", results.map((b) => resultRow(ctx, b))) : para("No hearings settled yet this era.");
  if (fresh) el.append(fold("Hearings posted and results", [h("h4", "Hearings posted"), ...postedBody, h("h4", "Results"), resultsBody]));
  else {
    el.append(panel("Hearings posted", ...postedBody));
    el.append(panel("Results", resultsBody));
  }

  // Strays at the lines.
  const strays = denned(ctx);
  if (strays.length) {
    el.append(panel("Strays at the lines", table(["Stray", "Denned by", "Hoard", "Bounty", "Form", ""], strays.map((s) => {
      const form = h("span", "");
      lazyChance(ctx, playerFighter(ctx), strayFighter(ctx, s), form);
      return [h("b", s.name), `Line ${s.lineId}, Class ${s.grade} ${s.kind}`, hoardText(s), `${strayPay(s)} cr`, form,
        button(`Fight it (${STRAY_CHARGE} charge)`, () => {
          const r = clearStray(ctx, s.name);
          if (!r.ok) { toast(r.why, "bad"); return; }
          ctx.redraw();
          if (r.bout) watch(ctx, r.bout.a, r.bout.b, r.bout.seed, `Stray ${s.name}`, boutSlip(ctx, r.bout));
        }, { tone: "warn", disabled: st.player.charge < STRAY_CHARGE })];
    })), note("Clear a stray and its bounty is yours, with everything it has taken from the line.")));
  }
}

function auditPanel(ctx: Ctx, claims: Fixture[]): HTMLElement {
  const st = ctx.state, sl = slice(ctx), crew = st.player.crewId;
  const heldN = st.lines.filter((l) => l.holder).length;
  const machines: Machine[] = ["bench"];
  const rows = claims.map((fx) => {
    const line = auditLine(ctx, fx);
    const own = line?.holder === crew;
    // Whether your machine stands for it now: stood for another crew, or keeping a line of your own.
    const current: Machine | null = sl.stands?.[fx.id] ?? (own && line && keeperOf(ctx, line) === "you" ? "bench" : null);
    const theirs = h("b", "");
    lazyChance(ctx, fx.b, fx.a, theirs);
    const yours = machines.map((m) => {
      const f = playerFighter(ctx, m), form = h("b", "");
      lazyChance(ctx, f, fx.a, form);
      if (m === current) return h("div", tag(`${f.name} stands`, "good"), " form ", form);
      const can = canStand(ctx, fx, m, true);
      if (auditSealed(ctx, fx)) return h("div", h("span.dim", `${f.name}: entry sealed`), " form ", form);
      return h("div", button(own ? `Put ${f.name} in its place` : `Stand ${f.name}${can.charge ? ` (${can.charge} charge)` : ""}`, () => {
        const r = standFor(ctx, fx.id, m);
        toast(r.ok ? `${f.name} stands for Line ${line?.id ?? ""} at ${hourLabel(ctx, fx.shift)}.` : r.why, r.ok ? "good" : "bad");
        ctx.redraw();
      }, { tone: own ? "plain" : "go", disabled: !can.ok, title: can.ok ? (own ? "Your machine keeps the line from now, in place of its keeper" : "Your machine fights the Company's unit in place of the line's keeper") : can.why }), " form ", form,
        !can.ok ? h("div.dim", can.why) : null);
    });
    return [
      hourLabel(ctx, fx.shift),
      h("span", h("b", line?.id ?? ""), own ? h("span", " ", tag("yours", "good")) : null, h("br"), h("span.dim", crewName(ctx, line?.holder ?? null))),
      `${fx.a.name}, Class ${fx.a.grade ?? "?"} ${fx.a.kind}`,
      h("span", `${fx.b.name} (${fx.b.kind})${fx.b.owner === "you" ? ", yours" : ""}, form `, theirs),
      h("div", yours),
      toteFor(ctx, fx),
    ];
  });
  // The Company's lines, which any crew may take back for the town at their hearings: those the Audit took first.
  const lostAt = new Map(st.fixtures.filter((f) => f.by === "audit" && f.result?.winner === f.a.id).map((f) => [auditLine(ctx, f)?.id ?? "", f.shift] as const));
  const back = st.lines.filter((l) => !l.holder && canFile(ctx, l).hearing !== null).sort((x, y) => Number(lostAt.has(y.id)) - Number(lostAt.has(x.id)));
  const backRows = back.map((l) => {
    const can = canFile(ctx, l), form = h("b", "");
    lazyChance(ctx, playerFighter(ctx), holderEntry(ctx, l), form);
    return [h("b", l.id), GOOD_LABEL[l.good], lostAt.has(l.id) ? `the Audit, ${hourLabel(ctx, lostAt.get(l.id)!)}` : "held all era", hourLabel(ctx, can.hearing!), h("span", `${holderLabel(ctx, l)}, form `, form),
      can.ok ? button("Take it back", () => claimForm(ctx, l), { tone: "go", title: `A claim: ${costText(ctx)}` }) : h("span.dim", can.why)];
  });
  return panel(`The Audit: the town holds ${heldN} of ${st.lines.length} lines`,
    para("Company units are up from No. 1 Gate and file against held lines at every whistle. Each claim is heard a day on and is one fight: the unit against whatever stands for the line. Lose it and the line goes back to the Company. Until the gates no crew files against another, and the gangs' weekly claims stand down."),
    rows.length ? [row(stakePicker(ctx)), table(["Heard", "Line", "The Company's unit", "Stands for the line", "Your machines", "The Tote"], rows)] : para("No claim stands on the calendar."),
    backRows.length ? [h("h4", `The Company's lines, to take back for the town (${backRows.length})`), table(["Line", "Makes", "The Company's since", "Next hearing", "Stands for it", ""], backRows)] : null,
    note(`A resident's part. On your own crew's line the machine that keeps it stands, and you may put yours in its place at no charge until the whistle before the claim is heard, when the entry is sealed. On another crew's line your machine may stand in place of their keeper for ${STAND_CHARGE} charge a claim, and only where its form against the Audit's unit is the better. A refit on the bench tells at the next claim. The shed's machine does not stand. A line the Audit has taken answers a claim at any whistle until the gates, heard ${CLOSE} whistles after it is filed, as the Audit's own claims are; a line the gangs have held all era keeps its weekly hearing.`),
  );
}

/** A line's id as a press: Trade's whole board opens over the yard at that line's dock and bins (R5). */
function boardLink(ctx: Ctx, line: WorksLine): HTMLElement {
  return h("span", h("b", line.id), h("br"),
    h("button.btn.ln-board", { type: "button", title: `The whole board: every offer, and Line ${line.id}'s dock and bins on the works plan`, onclick: () => ctx.go("trade", `line:${line.id}`) }, "[ whole board ]"));
}

function lineRow(ctx: Ctx, line: WorksLine): (Node | string)[] {
  const st = ctx.state, crew = st.player.crewId;
  const cls = postedClass(ctx, line);
  const shiftC = classShift(ctx);
  const gangCell = h("span", `Class ${cls} ${line.gang.kind}`, shiftC.n ? h("span", " ", tag(`${shiftC.n > 0 ? "+" : ""}${shiftC.n}`, shiftC.n > 0 ? "bad" : "good")) : null);
  if (shiftC.n) gangCell.title = `Plate ${line.gang.grade}, shifted: ${shiftC.causes.join("; ")}`;
  const holder = line.holder === crew ? h("span", tag("yours", "good"), ` ${crewName(ctx, crew)}`) : line.holder ? h("span", holderLabel(ctx, line)) : h("span.dim", `${line.gang.name}`);
  const can = canFile(ctx, line);
  const nextH = can.hearing;
  const cs = claimsFor(ctx, line.id);
  const yours = cs.some((c) => c.crewId === crew);
  const co = cs.some((c) => c.crewId === "company");
  const audited = auditClaims(ctx).find((f) => auditLine(ctx, f)?.id === line.id);
  const claimsCell = h("span", cs.length ? `${cs.length} filed` : audited ? "" : "none", yours ? h("span", " ", tag("yours", "good")) : null, co ? h("span", " ", tag("Company", "bad")) : null,
    audited ? h("span", " ", tag(`Audit, ${hourLabel(ctx, audited.shift)}`, "bad")) : null);
  const form = h("span", "");
  if (line.holder !== crew) lazyChance(ctx, playerFighter(ctx), holderEntry(ctx, line), form);
  let action: Node | string = "";
  if (line.holder === crew) {
    action = st.player.punchTape >= SCOUT_TAPE && !scoutReport(ctx, line)
      ? button(`Scout the gang (${SCOUT_TAPE} tape)`, () => { if (buyScout(ctx, line.id)) ctx.redraw(); }, { title: "Read the gang's standing orders for this line's next hearing" }) : "";
  } else if (can.ok) action = button(can.reply ? "File a reply" : "File a claim", () => claimForm(ctx, line), { tone: "go", title: can.reply ? "Your crew lost this line at its last hearing, and may reply whatever the count" : "" });
  else action = h("span.dim", can.why);
  return [
    boardLink(ctx, line), h("span", GOOD_LABEL[line.good], burning(ctx, line.id) ? h("span", " ", tag("alight, makes half", "bad")) : null), holder, gangCell,
    h("span", heardDaily(ctx, line) ? "Any whistle in the march" : lineHour(line), nextH !== null ? h("span.dim", h("br"), `next: ${hourLabel(ctx, nextH)}`) : null),
    claimsCell, form, action,
  ];
}

function entryText(ctx: Ctx, f: Fighter, sealed: boolean): string {
  if (f.owner === "company") return fighterLabel(f);
  if (f.owner === "you") return `${f.name} (${f.kind}), yours`;
  if (unkept(f)) return "no machine keeps the line";
  const who = ctx.resident(f.owner ?? "");
  const crew = who ? crewName(ctx, who.crewId) : "";
  return sealed ? `${crew}, entry sealed` : `${who ? `${who.name}'s ` : ""}${f.name} (${f.kind}), ${crew}`;
}
function fixtureRow(ctx: Ctx, f: Fixture): (Node | string)[] {
  const sealed = f.shift - ctx.state.clock.shift >= CLOSE;
  return [hourLabel(ctx, f.shift), f.id.split(".")[1] ?? "", entryText(ctx, f.a, sealed), entryText(ctx, f.b, false), h("span.dim", f.stake)];
}

function yourTag(ctx: Ctx, b: Bout): HTMLElement {
  const side = b.aCrew === ctx.state.player.crewId ? "a" : "b";
  const won = b.winner === side;
  const text = side === "a" ? (b.took ? "line taken" : won ? "won, not the fastest" : "claim lost") : won ? "line held" : "line lost";
  return tag(text, won ? "good" : "bad");
}

function resultRow(ctx: Ctx, b: Bout): HTMLElement {
  const watched = (watchedIds.has(b.id));
  // The Audit's claims are heard by the same clerk and filed with the hearings.
  const what = `${b.id.startsWith("au") ? "The Audit" : "Hearing"}, Line ${b.lineId}`;
  const head = `${hourLabel(ctx, b.shift)}  ${what}`;
  return h("div.result", { style: { marginBottom: "22px" } },
    screen([head, boutSlip(ctx, b)], { title: b.yours ? "RESULT SLIP, YOUR CREW" : "RESULT SLIP" }),
    row(b.yours ? yourTag(ctx, b) : null,
      button(watched ? "Watch again" : "Watch", () => { watchedIds.add(b.id); watch(ctx, b.a, b.b, b.seed, what, boutSlip(ctx, b)); })),
  );
}

const watchedIds = new Set<string>();

/** A paperwork block whose long lines wrap instead of running off the sheet. */
function wrapped(el: HTMLElement): HTMLElement {
  const pre = el.querySelector("pre");
  if (pre) pre.style.whiteSpace = "pre-wrap";
  return el;
}

/** Play a fight in a modal. */
function watch(ctx: Ctx, a: Fighter, b: Fighter, seed: number, title: string, slip: string): void {
  const stage = h("div.replay", { style: { minHeight: "360px", width: "100%" } });
  const foot = h("div", note(`${fighterLabel(a)} against ${fighterLabel(b)}.`));
  let handle: { stop(): void } | null = null;
  modal(title, h("div", stage, foot), { wide: true, onclose: () => handle?.stop() });
  try {
    const hd = ctx.engine.mountReplay(stage, [a, b], seed);
    handle = hd;
    hd.done.then(() => { foot.append(screen([slip], { title: "RESULT" })); }).catch(() => {});
  } catch (e) {
    stage.textContent = `The replay would not run: ${String(e)}`;
  }
}

/** The crew-mates who could be asked, each with their machine's form against the holder and whether it is free this week. */
function mateRows(ctx: Ctx, holder: Fighter, H: number | null, pick: string | null, onPick: (who: string | null) => void): HTMLElement {
  const mates = matesOf(ctx, "you");
  if (!mates.length) return note("Nobody else lives on your street, so there is nobody to ask.");
  return h("div",
    para(h("b", "Ask a crew-mate to stand their machine in its place."), " The slip stays open until the docket closes. If they press Stand, their machine as then fitted is the entry, at no cost to them. If not, yours fights."),
    row(button("Ask nobody", () => onPick(null), { tone: pick === null ? "go" : "plain" }),
      ...mates.map((m) => {
        const free = H === null || freeToStand(ctx, m, H);
        const form = h("b", "");
        lazyChance(ctx, residentFighter(ctx, m), holder, form);
        return h("span", button(`Ask ${whoName(ctx, m)}: ${residentMachine(ctx, m).name}`, () => onPick(m), { tone: pick === m ? "go" : "plain", disabled: !free, title: free ? "" : "Their machine stands for a crew-mate's claim this week already" }),
          " form ", form, ctx.lampLit(m) ? "" : h("span.dim", " lamp out"));
      })),
  );
}

/** "12 charge, 300 cr", or "12 charge, no fee" on the crew's free claim of the week. */
function costText(ctx: Ctx): string { return `${CLAIM_CHARGE} charge, ${feeFor(ctx, ctx.state.player.crewId) ? `${CLAIM_FEE} cr` : "no fee"}`; }

function claimForm(ctx: Ctx, line: WorksLine): void {
  const can = canFile(ctx, line);
  const holder = holderEntry(ctx, line);
  const body = h("div");
  let close: () => void = () => {};
  let ask: string | null = null;
  const draw = () => {
    body.replaceChildren();
    const f = playerFighter(ctx, "bench");
    const form = h("b", "");
    const fee = feeFor(ctx, ctx.state.player.crewId);
    body.append(
      screen([
        `CLAIM FORM               Line ${line.id}  (${GOOD_LABEL[line.good]})`,
        `Holder                   ${holderLabel(ctx, line)}`,
        `Holder's entry           ${line.holder ? (unkept(holder) ? "no machine keeps it" : `last fielded ${holder.name} (${holder.kind}); sealed until the bell`) : fighterLabel(holder)}`,
        `Heard                    ${can.hearing !== null ? hourLabel(ctx, can.hearing) : "no hearing left"}`,
        `Docket closes            ${can.hearing !== null ? hourLabel(ctx, can.hearing - CLOSE) : ""}`,
        `Filed with               ${f.name}, ${f.kind}, ${ctx.engine.describe(f).points} of 60 points`,
        `Asked to stand           ${ask ? `${whoName(ctx, ask)}, ${residentMachine(ctx, ask).name}` : "nobody"}`,
        `Charge                   ${CLAIM_CHARGE}`,
        `Transfer fee             ${fee ? `${CLAIM_FEE} cr` : "waived, the crew's free claim this week"}`,
        ...(can.reply ? ["Filed as                 a reply: your crew lost this line at its last hearing"] : []),
      ], { title: "THE COMPANY: CLAIM TO A LINE" }),
      ...(fee ? [] : [note(freeText(ctx))]),
      para("Form guide for your machine, from trial fights against the holder's present unit: ", form),
      mateRows(ctx, holder, can.hearing, ask, (who) => { ask = who; draw(); }),
      para(`Won, the line is your crew's and the machine that won it keeps it. Its dock fills with ${GOOD_LABEL[line.good]} every shift.`),
      row(button(`Seal and file (${costText(ctx)})`, () => {
        const r = fileClaim(ctx, line.id, "bench", ask ? { ask } : {});
        if (!r.ok) { toast(r.why, "bad"); return; }
        toast(r.why || `Claim on Line ${line.id} filed and sealed.${ask ? ` ${whoName(ctx, ask)} is asked to stand.` : ""}`, r.why ? "bad" : "good");
        close();
        ctx.redraw();
      }, { tone: "go", disabled: !can.ok })),
    );
    lazyChance(ctx, f, holder, form);
  };
  draw();
  close = modal(`Claim on Line ${line.id}`, body);
}

/** Ask a crew-mate to stand for a claim already filed. */
function askForm(ctx: Ctx, claimId: string): void {
  const c = slice(ctx).claims.find((x) => x.id === claimId);
  const line = c && ctx.state.lines.find((l) => l.id === c.lineId);
  if (!c || !line) return;
  const holder = holderEntry(ctx, line);
  const body = h("div");
  let close: () => void = () => {};
  let ask: string | null = null;
  const draw = () => {
    body.replaceChildren();
    body.append(
      mateRows(ctx, holder, c.hearing, ask, (who) => { ask = who; draw(); }),
      row(button(ask ? `Send the slip to ${whoName(ctx, ask)}` : "Pick a crew-mate", () => {
        if (!ask) return;
        const r = askStand(ctx, c.id, ask);
        toast(r.ok ? `${whoName(ctx, ask)} is asked to stand ${residentMachine(ctx, ask).name} for Line ${line.id}.` : r.why, r.ok ? "good" : "bad");
        close();
        ctx.redraw();
      }, { tone: "go", disabled: !ask })),
    );
  };
  draw();
  close = modal(`Claim on Line ${line.id}: a slip asking a stand`, body);
}

// ---------------------------------------------------------------- the bench

function drawBench(el: HTMLElement, ctx: Ctx, demo = false): () => void {
  const st = ctx.state, sl = slice(ctx), eng = ctx.engine;
  const bench = machineOf(ctx, "bench");

  const nameIn = h("input", { type: "text", value: bench.name, maxLength: 18, size: 18 }) as HTMLInputElement;
  const desc = eng.describe(playerFighter(ctx, "bench"));
  // In the person's first days the bench shows the machine, and the rest behind one closed row each (keeper three, R6).
  const fresh = ctx.newcomer() && !demo;
  const onBench = panel("On the bench",
    facts([["Machine", `${bench.name}, ${bench.kind}`], ["Points", `${desc.points} of 60${desc.legal ? ", legal for a hearing" : ", NOT legal for a hearing"}`], ["Certificate", certText(ctx, "bench")]]),
    fresh ? fold("Its build sheet", wrapped(screen(desc.lines, { title: "BUILD SHEET" }))) : wrapped(screen(desc.lines, { title: "BUILD SHEET" })),
    row(h("label", "Name ", nameIn), button("Rename", () => { setBench(ctx, bench.kind as Kind, nameIn.value); ctx.redraw(); })),
  );
  const shed = sl.shed ? shedPanel(ctx) : panel("The shed", para(`Empty. A second machine costs ${SHED_BRASS} brass (below).`));
  let stopBench: () => void = () => {};
  if (fresh) {
    el.append(onBench);
    el.append(lazyFold("The workbench: parts, the rule card and trials", (body) => { stopBench = drawWorkbench(body, ctx, false); }));
  } else {
    el.append(grid(onBench, shed));
    stopBench = drawWorkbench(el, ctx, demo);
  }

  // The form guide: the fitted machine against every class of each kind of unit on the board. It fills by itself.
  const opp = [...new Set(st.lines.map((l) => l.gang.kind))];
  const me = playerFighter(ctx, "bench");
  const formGuide = () => {
    const rows = CLASSES.map((c) => [h("b", `Class ${c}`), ...opp.map((k) => {
      const cell = h("span", "");
      lazyChance(ctx, me, eng.company(k, c), cell);
      return cell;
    })]);
    return [table(["", ...opp], rows),
      note("Each figure is the fitted machine's share of 24 trial fights against a Company unit of that class and kind. A stock pattern's figures are on file; for a build of your own the clerk plays the fights while the bench is quiet and fills the table in as they finish. It is the same figure the lines board shows.")];
  };
  if (fresh) el.append(lazyFold("The form guide", (body) => { body.append(...formGuide()); }));
  else el.append(panel(`Form guide: ${eng.brief(me)}, against the gangs on the board`, ...formGuide()));

  // What brass and tape buy.
  const canShed = !sl.shed && st.player.brass >= SHED_BRASS;
  const shedName = h("input", { type: "text", value: "STOCK NO. 2", maxLength: 18, size: 14 }) as HTMLInputElement;
  const shedKind = h("select", eng.kinds.map((k) => h("option", { value: k }, k))) as HTMLSelectElement;
  const brass = panel("Brass and punch tape",
    table(["", "Costs", "Does", ""], [
      ["A second machine in the shed", `${SHED_BRASS} brass`, "A second 60-point machine. It works below and on the floors: it may take your one posting or go below in place of the bench machine. It never files a claim, keeps a line or goes into a hearing.",
        sl.shed ? tag("held", "good") : h("span", shedName, " ", shedKind, " ", button("Buy", () => { if (buyShed(ctx, shedKind.value as Kind, shedName.value)) { toast("A second machine is in the shed.", "good"); ctx.redraw(); } }, { disabled: !canShed }))],
      ["A scouting report on a gang", `${SCOUT_TAPE} tape`, "For a line your crew holds: whether its gang files at the next hearing, and at what class. Bought from the line's row on the board and posted to your crew's board, so the whole crew reads it.", h("span.dim", `${st.player.punchTape} tape held`)],
    ]),
    note(`You hold ${st.player.brass} brass and ${st.player.punchTape} tape. Brass comes up from the Deep; tape from the Offices. Nothing bought with either goes into a hearing: a hearing between residents is two sealed 60-point entries and nothing else.`),
    note("Not yet fitted in this prototype: choosing a line's hearing hour, one adjournment per line per era, and patterns taken from the gangs."),
  );
  el.append(fresh ? fold("The shed, and what brass and tape buy", [shed, brass]) : brass);
  return () => stopBench();
}

/** A closed row whose contents are drawn the first time it is opened: nothing is worked out for a row nobody opens. */
function lazyFold(title: string, draw: (body: HTMLElement) => void): HTMLElement {
  const body = h("div");
  const d = fold(title, body) as HTMLDetailsElement;
  let drawn = false;
  d.addEventListener("toggle", () => { if (d.open && !drawn) { drawn = true; draw(body); } });
  return d;
}

function shedPanel(ctx: Ctx): HTMLElement {
  const sl = slice(ctx), eng = ctx.engine;
  const shed = sl.shed!;
  const nameIn = h("input", { type: "text", value: shed.name, maxLength: 18, size: 18 }) as HTMLInputElement;
  const kindSel = h("select", eng.kinds.map((k) => h("option", { value: k, selected: k === shed.kind }, k))) as HTMLSelectElement;
  const d = eng.describe(playerFighter(ctx, "shed"));
  return panel("In the shed",
    facts([["Machine", `${shed.name}, ${shed.kind}`], ["Points", `${d.points} of 60`], ["Certificate", certText(ctx, "shed")]]),
    para(KIND_NOTE[shed.kind] ?? ""),
    row(h("label", "Name ", nameIn), kindSel, button("Refit", () => { setShed(ctx, kindSel.value as Kind, nameIn.value); ctx.redraw(); })),
  );
}

