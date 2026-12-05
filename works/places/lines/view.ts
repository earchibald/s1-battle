/** The yard's screen: the lines board, hearings, results, the bench. Uses the DOM; rules live in rules.ts. */
import { GOOD_LABEL, type Ctx, type Fixture, type WorksLine } from "../../core/types";
import { CLASSES, type Fighter, type Kind } from "../../engine/api";
import { button, facts, grid, h, modal, note, panel, para, row, screen, table, tag, toast } from "../../ui/kit";
import {
  CLAIM_CHARGE, CLAIM_FEE, CLOSE, ID, KIND_NOTE, REENTRY_BRASS, SCOUT_TAPE, SHED_BRASS, STRAY_CHARGE,
  boutSlip, burning, buyReentry, buyScout, buyShed, cachedChance, canFile, certText, chanceStep, claimsFor, classShift, clearStray, crewName,
  denned, fighterLabel, fileClaim, fireStation, fireStationCause, holderEntry, holderLabel, hoardText, hourLabel, lineHour, machineOf,
  playerFighter, postedClass, renameEntry, scoutReport, setBench, setShed, setupDemo, slice, strayFighter, withdraw,
  whoName, yourClaims, type Bout, type Machine,
  STAND_CHARGE, auditClaims, auditLine, canStand, march, refreshAudit, standFor,
} from "./rules";
import { drawWorkbench, whenIdle } from "./bench-view";

let tab: "board" | "bench" = "board";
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
    else if (sub === "demo" || sub === "board" || sub === "watch" || sub === "claim") tab = "board";
    openWatch = sub === "watch"; openClaim = sub === "claim";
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
  const bench = machineOf(ctx, "bench");
  const keeper = machineOf(ctx, sl.keeperIs);

  // Docket and machine, side by side.
  const mine = yourClaims(ctx);
  const held = st.lines.filter((l) => l.holder === crew);
  const docketRows: HTMLElement[] = [];
  for (const c of mine) {
    const line = st.lines.find((l) => l.id === c.lineId)!;
    const open = c.hearing - now >= CLOSE;
    const f = playerFighter(ctx, c.machine ?? "bench");
    const form = h("b", "");
    lazyChance(ctx, f, holderEntry(ctx, line), form);
    docketRows.push(h("div.claim",
      para(h("b", `Claim, Line ${line.id}`), `${c.who === "you" ? "" : `, filed for the crew by ${whoName(ctx, c.who)},`} heard ${hourLabel(ctx, c.hearing)}. Entry: ${f.name} (${f.kind}) against ${holderLabel(ctx, line)}. Form `, form, "."),
      row(
        open ? tag(`docket open until ${hourLabel(ctx, c.hearing - CLOSE)}`, "note") : tag("docket closed, entries sealed", "dim"),
        open && sl.shed ? button(`Enter ${c.machine === "shed" ? bench.name : sl.shed.name} instead`, () => { renameEntry(ctx, c.id, c.machine === "shed" ? "bench" : "shed"); ctx.redraw(); }) : null,
        open ? button("Withdraw", () => { withdraw(ctx, c.id); toast(`Claim on Line ${line.id} withdrawn. Charge is not returned.`); ctx.redraw(); }, { title: "The charge is not returned" }) : null,
      )));
  }
  for (const line of held) {
    const against = claimsFor(ctx, line.id).filter((c) => c.crewId !== crew);
    const co = against.find((c) => c.crewId === "company");
    const scout = scoutReport(ctx, line);
    docketRows.push(h("div.claim",
      para(h("b", `Line ${line.id} is yours`), ` (${GOOD_LABEL[line.good]}). Hearing ${lineHour(line)}. `,
        against.length ? `${against.length} claim${against.length > 1 ? "s" : ""} filed against it${co ? `, one by the Company (Class ${co.grade} ${line.gang.kind})` : ""}. ${keeper.name} stands for it without you.` : "No claim filed yet.",
        scout ? h("span", " ", tag("scouted", "note"), " ", scout) : null),
    ));
  }
  if (!docketRows.length) docketRows.push(para("Nothing filed. Pick a line on the board below and file a claim: your machine fights its holder at the line's hearing."));

  const machinePanel = panel("Your machine",
    facts([
      ["On the bench", `${ctx.engine.brief(playerFighter(ctx, "bench"))}; ${certText(ctx, "bench")}`],
      ["In the shed", sl.shed ? `${ctx.engine.brief(playerFighter(ctx, "shed"))}; ${certText(ctx, "shed")}` : "empty"],
      ["Keeper", `${keeper.name} stands for your lines at their hearings`],
      ["Record", `${sl.stats.filed} ${sl.stats.filed === 1 ? "claim" : "claims"} filed, ${sl.stats.won} won, ${sl.stats.lost} lost; ${sl.stats.defended} Company claims beaten off`],
      ["Re-entry slips", String(sl.reentry)],
    ]),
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
  el.append(panel("The lines",
    shiftC.n ? note(`Every gang's posted class is shifted ${shiftC.n > 0 ? "up" : "down"} ${Math.abs(shiftC.n)} by ${shiftC.causes.join("; ")}.`) : null,
    fireStation(ctx) ? note(`In force: ${fireStationCause(ctx)}. A fire at a line is out by the next whistle and does not spread.`)
      : st.lines.some((l) => burning(ctx, l.id)) ? note("A line alight makes half its output, and with no Fire Station on the wall a fire may spread to the next line in its district.") : null,
    table(["Line", "Makes", "Held by", "Gang's unit", "Hearing", "Claims", "Form", ""], rows),
    note(`A claim costs ${CLAIM_CHARGE} charge and the Company's transfer fee of ${CLAIM_FEE} cr, and names your machine. Each claimant fights the holder one against one at the hearing's whistle; the fastest winner takes the line. The docket closes ${CLOSE} shifts before the whistle and entries are sealed then. A held line makes crates for its holder every shift. The Company files against held lines some weeks, a class stronger the longer they are held.`),
  ));

  // Posted hearings.
  const posted = st.fixtures.filter((f) => f.by === ID && !f.result).sort((a, b) => a.shift - b.shift);
  el.append(panel("Hearings posted",
    posted.length ? table(["When", "Line", "Claimant", "Holder", "Stake"], posted.slice(0, 14).map((f) => fixtureRow(ctx, f))) : para("No hearings posted."),
    posted.length > 14 ? note(`And ${posted.length - 14} more.`) : null,
  ));

  // Results.
  const results = [...sl.board].filter((b) => b.kind === "hearing").reverse().slice(0, 12);
  el.append(panel("Results",
    results.length ? h("div", results.map((b) => resultRow(ctx, b))) : para("No hearings settled yet this era."),
  ));

  // Strays at the lines.
  const strays = denned(ctx);
  if (strays.length) {
    el.append(panel("Strays at the lines", table(["Stray", "Denned by", "Hoard", "Bounty", "Form", ""], strays.map((s) => {
      const form = h("span", "");
      lazyChance(ctx, playerFighter(ctx), strayFighter(ctx, s), form);
      return [h("b", s.name), `Line ${s.lineId}, Class ${s.grade} ${s.kind}`, hoardText(s), `${s.bounty ?? 0} cr`, form,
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
  const machines: Machine[] = sl.shed ? ["bench", "shed"] : ["bench"];
  const rows = claims.map((fx) => {
    const line = auditLine(ctx, fx);
    const own = line?.holder === crew;
    // Which of your machines stands for it now: one you stood, or your keeper on a line of your own.
    const current: Machine | null = sl.stands?.[fx.id] ?? (own ? sl.keeperIs : null);
    const theirs = h("b", "");
    lazyChance(ctx, fx.b, fx.a, theirs);
    const yours = machines.map((m) => {
      const f = playerFighter(ctx, m), form = h("b", "");
      lazyChance(ctx, f, fx.a, form);
      if (m === current) return h("div", tag(`${f.name} stands`, "good"), " form ", form);
      const can = canStand(ctx, fx, m);
      return h("div", button(`Stand ${f.name}${can.charge ? ` (${can.charge} charge)` : ""}`, () => {
        const r = standFor(ctx, fx.id, m);
        toast(r.ok ? `${f.name} stands for Line ${line?.id ?? ""} at ${hourLabel(ctx, fx.shift)}.` : r.why, r.ok ? "good" : "bad");
        ctx.redraw();
      }, { tone: own ? "plain" : "go", disabled: !can.ok, title: can.ok ? "Your machine fights the Company's unit in place of the line's keeper" : can.why }), " form ", form);
    });
    return [
      hourLabel(ctx, fx.shift),
      h("span", h("b", line?.id ?? ""), own ? h("span", " ", tag("yours", "good")) : null, h("br"), h("span.dim", crewName(ctx, line?.holder ?? null))),
      `${fx.a.name}, Class ${fx.a.grade ?? "?"} ${fx.a.kind}`,
      h("span", `${fx.b.name} (${fx.b.kind})${fx.b.owner === "you" ? ", yours" : ""}, form `, theirs),
      h("div", yours),
    ];
  });
  // The Company's lines, which any crew may take back for the town at their hearings: those the Audit took first.
  const lostAt = new Map(st.fixtures.filter((f) => f.by === "audit" && f.result?.winner === f.a.id).map((f) => [auditLine(ctx, f)?.id ?? "", f.shift] as const));
  const back = st.lines.filter((l) => !l.holder && canFile(ctx, l).hearing !== null).sort((x, y) => Number(lostAt.has(y.id)) - Number(lostAt.has(x.id)));
  const backRows = back.map((l) => {
    const can = canFile(ctx, l), form = h("b", "");
    lazyChance(ctx, playerFighter(ctx), holderEntry(ctx, l), form);
    return [h("b", l.id), GOOD_LABEL[l.good], lostAt.has(l.id) ? `the Audit, ${hourLabel(ctx, lostAt.get(l.id)!)}` : "held all era", hourLabel(ctx, can.hearing!), h("span", `${holderLabel(ctx, l)}, form `, form),
      can.ok ? button("Take it back", () => claimForm(ctx, l), { tone: "go", title: `A claim: ${CLAIM_CHARGE} charge and ${CLAIM_FEE} cr` }) : h("span.dim", can.why)];
  });
  return panel(`The Audit: the town holds ${heldN} of ${st.lines.length} lines`,
    para("Company units are up from No. 1 Gate and file against held lines at every whistle. Each claim is heard a day on and is one fight: the unit against whatever stands for the line. Lose it and the line goes back to the Company. Until the gates no crew files against another, and the gangs' weekly claims stand down."),
    rows.length ? table(["Heard", "Line", "The Company's unit", "Stands for the line", "Your machines"], rows) : para("No claim stands on the calendar."),
    backRows.length ? [h("h4", `The Company's lines, to take back for the town (${backRows.length})`), table(["Line", "Makes", "The Company's since", "Next hearing", "Stands for it", ""], backRows)] : null,
    note(`A resident's part. Your keeper stands for your own crew's lines at no charge, and you may change which machine stands until the whistle. On another crew's line, one of your machines may stand in place of their keeper for ${STAND_CHARGE} charge a claim: it is worth doing where your form is the better. A refit on the bench tells at the next claim. A second machine for the shed costs ${SHED_BRASS} brass. A re-entry slip (${REENTRY_BRASS} brass) files your crew's claim again, at no charge, on a line the Audit takes from it: you hold ${sl.reentry}. A line the Company has taken back can be claimed at its weekly hearing in the usual way.`),
  );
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
  } else if (can.ok) action = button(`File a claim`, () => claimForm(ctx, line), { tone: "go" });
  else action = h("span.dim", can.why);
  return [
    h("b", line.id), h("span", GOOD_LABEL[line.good], burning(ctx, line.id) ? h("span", " ", tag("alight, makes half", "bad")) : null), holder, gangCell,
    h("span", lineHour(line), nextH !== null ? h("span.dim", h("br"), `next: ${hourLabel(ctx, nextH)}`) : null),
    claimsCell, form, action,
  ];
}

function entryText(ctx: Ctx, f: Fighter, sealed: boolean): string {
  if (f.owner === "company") return fighterLabel(f);
  if (f.owner === "you") return `${f.name} (${f.kind}), yours`;
  const who = ctx.resident(f.owner ?? "");
  const crew = who ? crewName(ctx, who.crewId) : "";
  return sealed ? `${crew}, entry sealed` : `${f.name} (${f.kind}), ${crew}`;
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

function claimForm(ctx: Ctx, line: WorksLine): void {
  const sl = slice(ctx);
  let machine: Machine = "bench";
  const can = canFile(ctx, line);
  const holder = holderEntry(ctx, line);
  const body = h("div");
  let close: () => void = () => {};
  const draw = () => {
    body.replaceChildren();
    const f = playerFighter(ctx, machine);
    const form = h("b", "");
    body.append(
      screen([
        `CLAIM FORM               Line ${line.id}  (${GOOD_LABEL[line.good]})`,
        `Holder                   ${holderLabel(ctx, line)}`,
        `Holder's entry           ${line.holder ? `last fielded ${holder.name} (${holder.kind}); sealed until the bell` : fighterLabel(holder)}`,
        `Heard                    ${can.hearing !== null ? hourLabel(ctx, can.hearing) : "no hearing left"}`,
        `Docket closes            ${can.hearing !== null ? hourLabel(ctx, can.hearing - CLOSE) : ""}`,
        `Entry                    ${f.name}, ${f.kind}, ${ctx.engine.describe(f).points} of 60 points`,
        `Charge                   ${CLAIM_CHARGE}`,
        `Transfer fee             ${CLAIM_FEE} cr`,
      ], { title: "THE COMPANY: CLAIM TO A LINE" }),
      para("Form guide, from trial fights against the holder's present unit: ", form),
      para(`Won, the line is your crew's. Its dock fills with ${GOOD_LABEL[line.good]} every shift, yours to carry from Trade with nothing to pay for the crates, and your machine stands for it at later hearings without you.`),
      sl.shed ? row(
        button(`${machineOf(ctx, "bench").name}`, () => { machine = "bench"; draw(); }, { tone: machine === "bench" ? "go" : "plain" }),
        button(`${sl.shed.name}`, () => { machine = "shed"; draw(); }, { tone: machine === "shed" ? "go" : "plain" }),
      ) : "",
      row(button(`Seal and file (${CLAIM_CHARGE} charge, ${CLAIM_FEE} cr)`, () => {
        const r = fileClaim(ctx, line.id, machine);
        if (!r.ok) { toast(r.why, "bad"); return; }
        toast(`Claim on Line ${line.id} filed and sealed.`, "good");
        close();
        ctx.redraw();
      }, { tone: "go", disabled: !can.ok })),
    );
    lazyChance(ctx, f, holder, form);
  };
  draw();
  close = modal(`Claim on Line ${line.id}`, body);
}

// ---------------------------------------------------------------- the bench

function drawBench(el: HTMLElement, ctx: Ctx, demo = false): () => void {
  const st = ctx.state, sl = slice(ctx), eng = ctx.engine;
  const bench = machineOf(ctx, "bench");

  const nameIn = h("input", { type: "text", value: bench.name, maxLength: 18, size: 18 }) as HTMLInputElement;
  const desc = eng.describe(playerFighter(ctx, "bench"));
  el.append(grid(
    panel("On the bench",
      facts([["Machine", `${bench.name}, ${bench.kind}`], ["Points", `${desc.points} of 60${desc.legal ? ", legal for a hearing" : ", NOT legal for a hearing"}`], ["Certificate", certText(ctx, "bench")]]),
      wrapped(screen(desc.lines, { title: "BUILD SHEET" })),
      row(h("label", "Name ", nameIn), button("Rename", () => { setBench(ctx, bench.kind as Kind, nameIn.value); ctx.redraw(); })),
      sl.shed ? row(
        para(`Keeper for your lines: ${machineOf(ctx, sl.keeperIs).name}.`),
        button(`Stand ${machineOf(ctx, sl.keeperIs === "bench" ? "shed" : "bench").name} as keeper`, () => { sl.keeperIs = sl.keeperIs === "bench" ? "shed" : "bench"; ctx.redraw(); }),
      ) : null,
    ),
    sl.shed ? shedPanel(ctx) : panel("The shed", para(`Empty. A second machine costs ${SHED_BRASS} brass (below).`)),
  ));
  const stopBench = drawWorkbench(el, ctx, demo);

  // The form guide: the fitted machine against every class of each kind of unit on the board. It fills by itself.
  const opp = [...new Set(st.lines.map((l) => l.gang.kind))];
  const me = playerFighter(ctx, "bench");
  const rows = CLASSES.map((c) => [h("b", `Class ${c}`), ...opp.map((k) => {
    const cell = h("span", "");
    lazyChance(ctx, me, eng.company(k, c), cell);
    return cell;
  })]);
  el.append(panel(`Form guide: ${eng.brief(me)}, against the gangs on the board`,
    table(["", ...opp], rows),
    note("Each figure is the fitted machine's share of 24 trial fights against a Company unit of that class and kind. A stock pattern's figures are on file; for a build of your own the clerk plays the fights while the bench is quiet and fills the table in as they finish. It is the same figure the lines board shows."),
  ));

  // What brass and tape buy.
  const canShed = !sl.shed && st.player.brass >= SHED_BRASS;
  const shedName = h("input", { type: "text", value: "STOCK NO. 2", maxLength: 18, size: 14 }) as HTMLInputElement;
  const shedKind = h("select", eng.kinds.map((k) => h("option", { value: k }, k))) as HTMLSelectElement;
  el.append(panel("Brass and punch tape",
    table(["", "Costs", "Does", ""], [
      ["A second machine in the shed", `${SHED_BRASS} brass`, "A second 60-point machine. File with either, and choose which stands as keeper for your lines.",
        sl.shed ? tag("held", "good") : h("span", shedName, " ", shedKind, " ", button("Buy", () => { if (buyShed(ctx, shedKind.value as Kind, shedName.value)) { toast("A second machine is in the shed.", "good"); ctx.redraw(); } }, { disabled: !canShed }))],
      ["A re-entry slip", `${REENTRY_BRASS} brass`, "When a claim of yours loses, it is filed again for that line's next hearing at no charge. In the Audit a slip does the same for a line a Company unit takes from your crew. Hold up to three.",
        button("Buy", () => { if (buyReentry(ctx)) ctx.redraw(); }, { disabled: st.player.brass < REENTRY_BRASS || sl.reentry >= 3 })],
      ["A scouting report on a gang", `${SCOUT_TAPE} tape`, "For a line a crew holds: whether its gang files at the next hearing, and at what class. Bought from the line's row on the board.", h("span.dim", `${st.player.punchTape} tape held`)],
    ]),
    note(`You hold ${st.player.brass} brass and ${st.player.punchTape} tape. Brass comes up from the Deep; tape from the Offices. None of these alters the 60 points or the rule tree of the machine that fights a hearing.`),
    note("Not yet fitted in this prototype: the Foreman's bench tickets, choosing a line's hearing hour, one adjournment per line per era, and patterns taken from the gangs."),
  ));
  return stopBench;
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

