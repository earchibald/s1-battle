/**
 * The shell's own sheets: how this works, new game, export and import of the save. Browser only. OWNED BY THE SHELL AGENT.
 * `watchSheets` also gives every sheet (the kit's `modal()`, whoever opens it) the manners of a dialog: it is named
 * for its title, focus goes into it and stays there while it is open, the page behind is inert, and focus goes back
 * to whatever opened it when it closes.
 */
import { DAYS, SAVE_KEY, WHISTLES, newWorld, type World } from "../core/world";
import { PEOPLE_DEFAULT, PEOPLE_SIZES, SHEET_BOXES, SHIFTS_PER_DAY, SHIFTS_PER_WEEK, WEEKS_PER_ERA, type WorldState } from "../core/types";
import { button, fmt, h, modal, row, toast } from "../ui/kit";
import { tabs } from "./route";
import { clockwork } from "./clock";

/** A save is usable if it has the bones every system relies on. */
export function looksLikeSave(x: unknown): x is WorldState {
  const s = x as WorldState | null;
  return !!s && typeof s === "object"
    && !!s.clock && typeof s.clock.shift === "number" && typeof s.clock.era === "number"
    && !!s.player && typeof s.player.charge === "number" && typeof s.player.credits === "number"
    && Array.isArray(s.residents) && Array.isArray(s.crews) && Array.isArray(s.lines)
    && Array.isArray(s.notices) && !!s.places && typeof s.places === "object" && !!s.town;
}

/** A saved town in a line, read without starting it. */
function describeSave(s: WorldState): string {
  const shift = s.clock.shift;
  const when = `Era ${s.clock.era}, Week ${Math.floor(shift / SHIFTS_PER_WEEK) + 1}, ${DAYS[Math.floor((shift % SHIFTS_PER_WEEK) / SHIFTS_PER_DAY)]} ${WHISTLES[shift % SHIFTS_PER_DAY]}`;
  const who = s.player.name && s.player.name !== "you" ? `Signed by ${s.player.name}. ` : "Letter not signed. ";
  return `${s.town?.name ?? "A town"}, No. ${s.seed}, ${when}. ${who}${fmt.credits(s.player.credits)}, ${s.player.brass ?? 0} brass, ${s.player.punchTape ?? 0} tape.`;
}

/** Leave the URL's test parameters behind and open the saved game at the docket. */
function reopen(): void {
  if (location.search) { location.assign(`${location.pathname}#goals`); return; }
  location.hash = "goals";
  location.reload();
}

/** What each tab is for, in a line. A place this sheet was written without is named by its title and blurb. */
const PLACE_LINES: Record<string, string> = {
  goals: "the day sheet, the Shift Report, your ambition, the Induction card and the slips from your neighbours. Every whistle brings you back to it.",
  lines: "the twelve lines, their hearings and claims, and the bench where your machine is built. Each hearing's row carries the Tote's prices and its form.",
  town: "the wall, the train, the chairs, the monument and your house.",
  deep: "the descent below with your machine, played in turns, for brass.",
  offices: "the Company's Offices at night, for punch tape and articles.",
  progress: "the ticket office: practicals, brass plates, and an entry paid for a neighbour.",
  knockon: "the mains and the weekly say on them, the town's counts, and the Audit in weeks 7 and 8.",
};

/**
 * The words of How this works, as headed paragraphs: seven places, the pin and the YOURS row, and the paper by its
 * settled names (waybill, chit, slip, say). DOM-free, so the shell check can read it.
 */
export function howText(world: World): [string, string[]][] {
  const st = world.state, p = st.player;
  const cw = clockwork(st);
  const others = st.residents.length - 1;
  const places = tabs(world.systems);
  const n = places.length;
  const words = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const placeList = places.map((s, i) => `${s.title} (${i + 1}): ${PLACE_LINES[s.id] ?? `${s.blurb ?? ""}`.trim()}`);
  return [
    ["The clock", [
      `${cw.mode === "real" ? "The whistle sounds by your own clock, and at a press." : cw.mode === "pace" ? `The whistle sounds every ${cw.minutes} minutes while this page is open, and at a press.` : "Nothing moves until you sound the whistle."} Each whistle is one shift. There are ${SHIFTS_PER_DAY} whistles a day, at ${WHISTLES.slice(0, -1).join(", ")} and ${WHISTLES[WHISTLES.length - 1]}, ${DAYS.length} days to a week and ${WEEKS_PER_ERA} weeks to an era, so an era is ${SHIFTS_PER_WEEK * WEEKS_PER_ERA} shifts. The three lights on the strip show the day's shifts and the pips show the week. When the eighth week ends the Audit closes the era and takes back everything inside the gates. The town is outside the fence and keeps what it built, and the town's picture of the era is put up over the screen.`,
      "The clock, at the foot of the page or on T, sets how the whistle sounds (by hand, on a timer, or by the real clock at 06.00, 14.00 and 22.00) and moves the town on any number of whistles, to a named day or to a fight on the calendar, with the town kept as it stood so that it can be put back.",
      "After each whistle a chit comes out under the strip: what your posting did, then charge, credits and crates, any article that is now yours to keep, and how many notices were posted. It goes after a few seconds, and the Shift Report on the docket has the whole of it.",
    ]],
    ["The day sheet", [
      `Your machine does one job a shift. The day sheet has a box for each of the next ${SHEET_BOXES} whistles, and a box holds one posting: a hold of two crates carried on a Company waybill, or for your crew, a neighbour or the town, or a hearing, or a visit below or to the Offices that takes the machine with you. Every posting in the town is settled at its whistle, in the order of call. A posting costs no charge.`,
      "Under the open box are three offers, one each from the Company, the town and your crew or a neighbour, never sorted by pay. The whole board, with every offer by asker, the works plan, wants, favours and gifts, your store, the gate and the schedule of rates, opens as a sheet from the day sheet and from a line's row in the yard.",
      "Pin one thing you are working toward: a room, a step of your ambition, a ticket's practical, a share at the wall or the train, a course of the monument, or a neighbour's open slip. Press PIN beside it where it is offered. Every day sheet then carries a row above the three offers, YOURS: what you pinned, how far along it is, and the posting that does most for it. One thing is pinned at a time, and it is taken down from that row. With nothing pinned, YOURS says so and offers a list to pin from.",
    ]],
    ["Charge", [
      `Charge is what you spend in person: rides and cells below, rooms in the Offices, trials at the bench, a claim. ${p.chargePerShift} arrives at each whistle and the bank holds ${p.chargeMax}, a day's worth. ${cw.mode === "real" ? "Whistles that fall while the page is shut are sounded when you come back, and the bank fills to its limit and no further." : "While the page is shut the clock stands and the bank keeps what is in it."} Brass and punch tape join the strip once you hold some.`,
    ]],
    [`The ${words[n] ?? n} places`, [
      ...placeList,
      "The Tote is not one of the places. Its prices are on each hearing's row in the yard, and your betting slip runs along the foot of the docket and the yard while a fight of yours is near. The Grandstand opens as a sheet from either: the town ground's card, your bets and the tipsters' table.",
    ]],
    ["The other residents", [
      `${st.town.name} has ${st.residents.length} residents in ${st.crews.length} crews, and ${st.houses.length - st.residents.length} houses to let. In this prototype you are the only person. The other ${others} names are worked by rule: each looks in at its own hours and then acts under exactly the rules you do. A house's lamp is lit while its resident has done something in the last 21 whistles.`,
      "Residents write only on printed forms. A slip is the printed paper one neighbour sends another (stand your machine for this claim, crates wanted, a second signature, a place in the cage, cut me your card, a bout); it is answered with one press or it lapses, and what the answer did is in the asker's next Shift Report. A resident's vote is a say: one a week on the mains, and one on the Audit's resolution. There are two stamps: OBLIGED, from the resident a deed was done for or one of their crew, and COMMENDED, three a week. A stamp buys nothing.",
    ]],
    ["Keys", [
      `1 to ${n} open the places in the order of the tabs. W sounds the whistle and T opens the clock. ? opens the rule book at the place you are on, and Esc closes a sheet. This sheet is under This page at the foot. Tab moves through the strip, the places and the page; Back and Forward in the browser walk the places and sheets you have opened.`,
    ]],
    ["Keeping the town", [
      "The town is saved in this browser after everything you do. Keep a copy writes it to a file; Read a copy in reads one back, in this browser or another. New town clears it and starts again.",
    ]],
  ];
}

export function howThisWorks(world: World): void {
  modal("How this works", h("div.sheet-text",
    howText(world).map(([head, paras]) => [h("h4", head), paras.map((t) => h("p", t))]),
    h("p.note", "Prototype. Nothing here is for sale."),
  ));
}

export function newGameSheet(world: World): void {
  const seedInput = h("input", { type: "number", min: "1", step: "1", value: String(1000 + Math.floor(Math.random() * 9000)), style: { width: "9ch" } }) as HTMLInputElement;
  const peopleSelect = h("select", ...PEOPLE_SIZES.map((n) => h("option", { value: String(n), ...(n === (world.state.people ?? PEOPLE_DEFAULT) ? { selected: "" } : {}) }, String(n)))) as HTMLSelectElement;
  const close = modal("Start a new town", h("div.sheet-text",
    h("p", `This clears the saved town in this browser: ${world.state.town.name}, ${world.ctx.when()}, ${fmt.credits(world.state.player.credits)}. It cannot be put back. Keep a copy first if you want it.`),
    row(h("label", "Town number", seedInput), h("span.muted", `this town is No. ${world.state.seed}; the same number makes the same town`)),
    row(h("label", "Houses let", peopleSelect), h("span.muted", `of ${world.state.houses?.length ?? 24}; the rest stand empty, TO LET. This town has ${world.state.people ?? world.state.residents.length}.`)),
    row(
      button("Start a new town", () => {
        const seed = Math.max(1, Math.floor(Number(seedInput.value)) || 1961);
        try { localStorage.setItem(SAVE_KEY, JSON.stringify(newWorld(seed, "you", Number(peopleSelect.value)))); } catch { toast("The new town could not be saved in this browser.", "bad"); return; }
        close();
        reopen();
      }, { tone: "warn" }),
      button("Keep this one", () => close()),
    ),
  ));
}

function fileName(st: WorldState): string {
  const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `the-works-${slug(st.town.name)}-seed${st.seed}-era${st.clock.era}-shift${st.clock.shift}.json`;
}

export function exportSheet(world: World): void {
  const text = JSON.stringify(world.state);
  const st = world.state;
  const file = fileName(st);
  const area = h("textarea", { rows: 6, readOnly: true, spellcheck: false, "aria-label": "The saved town, as text" }, text) as HTMLTextAreaElement;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = h("a", { href: url, download: file }) as HTMLAnchorElement;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`Written to ${file}.`, "good");
  };
  const dl = button("Download the file", download, { tone: "go" });
  modal("Keep a copy", h("div.sheet-text",
    h("p", `${describeSave(st)} ${Math.max(1, Math.round(text.length / 1024))} KB.`),
    h("p", "The file is the whole town. Read a copy in reads it back, here or in another browser."),
    row(dl, h("span.muted.filename", file)),
    h("details",
      h("summary", "Or copy it as text"),
      area,
      row(button("Copy", () => {
        area.select();
        const done = () => toast("Copied.", "good");
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => { document.execCommand("copy"); done(); });
        else { document.execCommand("copy"); done(); }
      }))),
  ));
  dl.focus();
}

export function importSheet(): void {
  const area = h("textarea", { rows: 6, spellcheck: false, placeholder: "Or paste a saved town here", "aria-label": "The saved town, as text" }) as HTMLTextAreaElement;
  const picker = h("input", { type: "file", accept: ".json,application/json,text/plain", class: "sr-only", tabindex: "-1", "aria-hidden": "true" }) as HTMLInputElement;
  const verdict = h("p.import-verdict", { role: "status" }, "Choose a file made with Keep a copy, drop it here, or paste its text.");
  let ready: WorldState | null = null;
  const load = button("Read this town in", () => {
    if (!ready) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(ready)); } catch { verdict.textContent = "Not read in. This browser refused to store it."; verdict.className = "import-verdict warn-text"; return; }
    close();
    reopen();
  }, { tone: "go", disabled: true });
  const check = () => {
    ready = null;
    const text = area.value.trim();
    verdict.className = "import-verdict";
    if (!text) verdict.textContent = "Choose a file made with Keep a copy, drop it here, or paste its text.";
    else {
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch (e) { parsed = e; }
      if (parsed instanceof Error) { verdict.textContent = `Not a copy of a town. The text is not JSON: ${parsed.message}.`; verdict.classList.add("warn-text"); }
      else if (!looksLikeSave(parsed)) { verdict.textContent = "Not a copy of a town. The clock, your record or the residents are missing."; verdict.classList.add("warn-text"); }
      else { ready = parsed; verdict.textContent = `${describeSave(parsed)} Reading it in replaces the town saved in this browser.`; verdict.classList.add("good-text"); }
    }
    load.disabled = !ready;
  };
  const readFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { verdict.textContent = `Not a copy of a town. ${f.name} is ${Math.round(f.size / 1048576)} MB; a town is under one.`; verdict.className = "import-verdict warn-text"; return; }
    f.text().then((t) => { area.value = t; check(); }, () => { verdict.textContent = `Not read. The browser would not open ${f.name}.`; verdict.className = "import-verdict warn-text"; });
  };
  picker.addEventListener("change", () => readFile(picker.files?.[0]));
  area.addEventListener("input", check);
  const choose = button("Choose a file", () => picker.click(), { tone: "go" });
  const body = h("div.sheet-text.dropzone",
    h("p", "Read a town back from a file made with Keep a copy. It replaces the town saved in this browser, and the old one cannot be put back."),
    row(choose, picker),
    area,
    verdict,
    row(load, button("Leave it", () => close())),
  );
  body.addEventListener("dragover", (e) => { e.preventDefault(); body.classList.add("over"); });
  body.addEventListener("dragleave", (e) => { if (e.target === body) body.classList.remove("over"); });
  body.addEventListener("drop", (e) => { e.preventDefault(); body.classList.remove("over"); readFile(e.dataTransfer?.files?.[0]); });
  const close = modal("Read a copy in", body);
  choose.focus();
}

/** Dialog manners for every sheet. Call once. */
export function watchSheets(): void {
  if (typeof document === "undefined") return;
  let lastOutside: HTMLElement | null = null;
  let n = 0;
  const openers = new WeakMap<HTMLElement, HTMLElement | null>();
  document.addEventListener("focusin", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && !t.closest(".modal-wrap")) lastOutside = t;
  });
  const focusables = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex='-1'])")]
    .filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
  const app = () => document.getElementById("app");
  const dress = (wrap: HTMLElement) => {
    const box = wrap.querySelector<HTMLElement>(".modal");
    if (!box) return;
    const head = box.querySelector<HTMLElement>(".modal-head h3");
    if (head) { head.id ||= `sheet-title-${++n}`; box.setAttribute("aria-labelledby", head.id); }
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    openers.set(wrap, lastOutside);
    app()?.setAttribute("inert", "");
    // Focus goes to the sheet itself (a screen reader reads its title), unless the sheet's own code put it on a control.
    // Not on its first button: Enter on a sheet that opened by itself should not press anything.
    if (!box.contains(document.activeElement)) {
      box.setAttribute("tabindex", "-1");
      box.focus({ preventScroll: true });
    }
    wrap.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const list = focusables(box);
      if (!list.length) return;
      const first = list[0]!, last = list[list.length - 1]!;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === box || !box.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  };
  const undress = (wrap: HTMLElement) => {
    if (!document.querySelector(".modal-wrap")) app()?.removeAttribute("inert");
    const back = openers.get(wrap);
    if (back && back.isConnected && (document.activeElement === document.body || !document.activeElement)) back.focus({ preventScroll: true });
  };
  new MutationObserver((recs) => {
    for (const r of recs) {
      r.addedNodes.forEach((x) => { if (x instanceof HTMLElement && x.classList.contains("modal-wrap")) dress(x); });
      r.removedNodes.forEach((x) => { if (x instanceof HTMLElement && x.classList.contains("modal-wrap")) undress(x); });
    }
  }).observe(document.body, { childList: true });
}
