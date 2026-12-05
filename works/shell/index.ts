/**
 * The page shell: the top strip (town, clock, charge, purse, crew, the whistle), the hooter line, the places as tabs,
 * the place area, the footer (save, new game, export, import) and the keys. OWNED BY THE SHELL AGENT.
 * Keep `startShell()` as the entry point.
 *
 * URL: `?fresh=1` ignores the saved game (and does not save), `?seed=N` picks the town with ?fresh, `?skip=N` sounds the
 * whistle N times on load, `?kit=1` draws the kit samples in the place area. Hash: `#place/sub` (the sub may hold
 * further slashes). Back and Forward walk the places and sub-views visited, and put the page back where it was.
 * Keys: 1 to 9 open the places in the order of the tabs, W sounds the whistle, ? opens How this works, Esc closes a sheet.
 *
 * On a phone (700 px and under) the tabs leave the strip and become a bar of marks along the foot of the screen, and
 * the strip keeps to a few thin rows. Every place must be usable at 390 px with no sideways scroll of the page.
 *
 * The `data-own-keys` convention. While a place has a fight or a form open that takes keys of its own, it puts the
 * attribute `data-own-keys` on its mount element or on any element inside it, and takes it off (or removes the element)
 * when the fight or form closes. While the attribute is present the shell leaves the digits 1 to 9 and W alone: no place
 * switch and no whistle, and the place handles the keydown itself. The face fight in the Deep does this. Esc still
 * closes a sheet. Apart from that, the shell never acts on a key typed into an input, a textarea, a select or an
 * editable element, so stake boxes, crate counts and name fields in any place need no attribute; and it does nothing
 * while a sheet is open or when the place has already called preventDefault on the event.
 *
 * Focus. A place redraws by emptying its element and drawing again, which would drop keyboard focus on the page body.
 * The shell notes which control had focus before any draw and puts focus back on the same control afterwards (found by
 * its kind, its label and its place among its namesakes), or on the place's heading if it has gone. Moving to another
 * place puts focus on that place's heading, so a screen reader starts reading there.
 */
import { DAYS, SAVE_KEY, WHISTLES, World, newWorld } from "../core/world";
import { SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, WEEKS_PER_ERA, type Notice, type System, type WorldState } from "../core/types";
import { SYSTEMS } from "../systems";
import { button, clear, fmt, h, screen, toast } from "../ui/kit";
import { navIcon, shortName } from "./icons";
import { drawKitSamples } from "./samples";
import { exportSheet, howThisWorks, importSheet, looksLikeSave, newGameSheet, watchSheets } from "./sheets";
import { changes, showTicket, snapshot, type Snapshot } from "./whistle";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
/** Length of the hooter animation before the shift is run and the page redrawn (ms). The CSS runs 820 ms in all. */
const BLAST_LEAD = 480;
const HOOT_CYCLE = 5200;
const APP = "The Works";

/** `#place/sub/more` as the place's id and the rest. */
function readHash(): { id: string; sub?: string } {
  let raw = location.hash.replace(/^#/, "");
  try { raw = decodeURIComponent(raw); } catch { /* keep it as typed */ }
  const [id = "", ...rest] = raw.split("/");
  const sub = rest.join("/");
  return { id, sub: sub || undefined };
}

/** A control's identity across a redraw: its kind and its label. */
function focusKey(el: HTMLElement): string {
  const label = el.getAttribute("aria-label") ?? el.getAttribute("name") ?? el.id ?? "";
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${el.tagName}|${el.getAttribute("type") ?? ""}|${label}|${label ? "" : text}`;
}
const FOCUSABLE = "button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex='-1']), canvas[tabindex]";

export function startShell(root: HTMLElement): World {
  let current = "goals";
  let sub: string | undefined;
  let cleanup: void | (() => void);

  // ?fresh=1 ignores the saved game (and does not save); ?seed=N picks the town; ?skip=N sounds the whistle N times on load.
  // These exist so a screenshot or a test can reach a given state. Keep them working.
  const params = new URLSearchParams(location.search);
  const fresh = params.has("fresh");
  let kitMode = params.has("kit") && params.get("kit") !== "0";
  let shellNote = "";
  let saveRefused = false;

  // ?people=3|6|12|24 sets how many houses are occupied in a new town (the rest are TO LET).
  const people = Number(params.get("people")) || undefined;
  const load = (): WorldState => {
    if (fresh) return newWorld(Number(params.get("seed")) || 1961, "you", people);
    let raw: string | null = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { /* storage may be unavailable */ }
    if (!raw) return newWorld(1961, "you", people);
    try {
      const parsed: unknown = JSON.parse(raw);
      if (looksLikeSave(parsed) && Array.isArray((parsed as { houses?: unknown }).houses)) return parsed;
      if (looksLikeSave(parsed)) throw new Error("it was made before the houses were let (round three)");
      throw new Error("the clock, your record or the residents are missing");
    } catch (e) {
      try { localStorage.setItem(`${SAVE_KEY}.unreadable`, raw); } catch { /* nothing more to do */ }
      shellNote = `The saved town would not load: ${(e as Error).message}. A new town has been started. The old save is kept in this browser under ${SAVE_KEY}.unreadable.`;
      return newWorld(1961, "you", people);
    }
  };
  const save = () => {
    if (fresh) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(world.state)); saveRefused = false; }
    catch {
      if (!saveRefused) toast("Not saved. This browser refused to store the town.", "bad");
      saveRefused = true;
    }
  };

  // The page as first served holds a drawn frame so the first paint is not blank (see works.html); it goes now.
  clear(root);
  const skip = h("a.skip", { href: "#", onclick: (e: MouseEvent) => { e.preventDefault(); focusPlace(true); } }, "Skip to the place");
  const strip = h("header", { id: "strip" });
  const note = h("div", { id: "shell-note", role: "status" });
  const place = h("main", { id: "place", tabindex: "-1" });
  const foot = h("footer", { id: "foot" });
  root.append(skip, strip, note, place, foot);

  const navSystems = (): System[] => world.systems.filter((s) => s.nav);

  // ---- the hooter line: hooter notices from this shift and the last, newest first, cycling
  let hootTimer: ReturnType<typeof setInterval> | undefined;
  const recentHoots = (): Notice[] => {
    const st = world.state, now = st.clock.shift, out: Notice[] = [];
    for (let i = st.notices.length - 1; i >= 0; i--) {
      const n = st.notices[i]!;
      if (n.shift > now) {
        // Posted under the previous era's numbering: only the Audit notice at the turn of an era is still news.
        if (now <= 1 && n.shift >= SHIFTS_PER_ERA) { if (n.kind === "hooter") out.push(n); continue; }
        break;
      }
      if (n.shift < now - 1) break;
      if (n.kind === "hooter") out.push(n);
    }
    return out;
  };
  const hootLine = (n: Notice) => (n.text.startsWith("you ") ? `You${n.text.slice(3)}` : n.text);
  const hooterLine = (): HTMLElement => {
    if (hootTimer) { clearInterval(hootTimer); hootTimer = undefined; }
    const hoots = recentHoots();
    if (!hoots.length) {
      return h("div.hooter.quiet", { role: "region", "aria-label": "Hooter" }, h("span.hooter-tag", "Hooter"), h("span.hooter-text", "Nothing on the hooter this shift or last."));
    }
    // The line cycles for the eye; a screen reader gets every notice at once, and is not interrupted as it turns.
    const text = h("span.hooter-text", { "aria-hidden": "true" });
    const meta = h("span.hooter-meta", { "aria-hidden": "true" });
    const all = h("span.sr-only", hoots.map((n) => `${hootLine(n)}${n.cause ? ` (${n.cause})` : ""}. `));
    let i = 0, held = false;
    const show = () => {
      const n = hoots[i % hoots.length]!;
      // A hand who has not signed the letter is "you" in a notice; a line that opens with it takes a capital.
      // A signed name ("kit threw the inset") stays lower case, as every resident's does.
      const line = hootLine(n);
      text.replaceChildren(line, n.cause ? h("span.cause", `  (${n.cause})`) : "");
      text.title = n.cause ? `${line} (${n.cause})` : line;
      const when = n.shift <= world.state.clock.shift ? world.ctx.when(n.shift).replace(/^Era \d+, Week \d+, /, "") : "the Audit";
      meta.textContent = hoots.length > 1 ? `${when}   ${(i % hoots.length) + 1} of ${hoots.length}` : when;
    };
    show();
    const box = h("div.hooter", { role: "region", "aria-label": "Hooter" }, h("span.hooter-tag", "Hooter"), text, meta, all);
    if (hoots.length > 1) {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      box.addEventListener("pointerenter", () => { held = true; });
      box.addEventListener("pointerleave", () => { held = false; });
      hootTimer = setInterval(() => {
        if (!text.isConnected) { clearInterval(hootTimer); return; }
        if (held || document.hidden) return;
        if (reduce) { i++; show(); return; }
        text.classList.add("fade");
        setTimeout(() => { i++; show(); text.classList.remove("fade"); }, 350);
      }, HOOT_CYCLE);
    }
    return box;
  };

  // ---- the strip
  let justSounded: { before: Snapshot; lit: string[] } | undefined;
  /** Tabs whose count changed at the last whistle and have not been visited since. */
  const freshTabs = new Set<string>();
  const navBadges = (): (string | undefined)[] => navSystems().map((sys) => {
    try { return sys.badge?.(world.ctx); } catch (e) { console.error(`badge of ${sys.id} failed`, e); return undefined; }
  });
  /** Everything the strip prints, as one string. A place may pay, spend or post while it draws: see `draw`. */
  const stripSig = (badges: (string | undefined)[]): string => {
    const st = world.state, p = st.player, last = st.notices[st.notices.length - 1];
    return JSON.stringify([st.clock, st.town.name, p.name, p.charge, p.chargeMax, p.chargePerShift, p.credits, p.brass, p.punchTape, p.crewId,
      st.notices.length, last?.text ?? "", current, kitMode, badges]);
  };
  let stripDrawn = "";
  /** `again`: a second draw in the same pass, which must not cut the whistle's tick short. */
  const drawStrip = (again = false) => {
    const badges = navBadges();
    stripDrawn = stripSig(badges);
    const st = world.state, p = st.player, ctx = world.ctx;
    const s = st.clock.shift, w = ctx.whistle(), day = ctx.day(), inWeek = s % SHIFTS_PER_WEEK;
    const crew = ctx.crew(p.crewId);
    const mates = (crew?.members ?? []).map((id) => ctx.resident(id)?.name).filter((n): n is string => !!n);
    const lit = again ? [] : (justSounded?.lit ?? []);

    const lamps = h("span.lamps", { title: `Shift ${w + 1} of ${SHIFTS_PER_DAY} today`, "aria-hidden": "true" },
      WHISTLES.map((t, i) => h(`span.lamp${i < w ? ".spent" : i === w ? ".lit" : ""}`, { title: `${t} whistle` })));
    const pips = h("span.pips", { "aria-hidden": "true" }, DAYS.map((d, di) =>
      h(`span.pipday${di === day ? ".today" : ""}`, { title: d },
        h("span.pipset", [0, 1, 2].map((k) => {
          const idx = di * SHIFTS_PER_DAY + k;
          return h(`span.pip${idx < inWeek ? ".past" : idx === inWeek ? ".now" : ""}`);
        })),
        h("span.dayletter", DAY_LETTERS[di]))));

    const pct = Math.max(0, Math.min(100, (100 * p.charge) / Math.max(1, p.chargeMax)));
    // No warning of charge about to spill: it was a prompt to press something (visit.md). Charge is spent in person.
    const whistleNote = h("span.whistle-note.quiet", { id: "whistle-note" }, `${p.chargePerShift} charge arrives at the whistle.`);
    const whistleBtn = button("Sound the whistle", () => sound(), { tone: "go", title: "Advance one shift (W)" });
    whistleBtn.classList.add("whistle");
    whistleBtn.setAttribute("aria-keyshortcuts", "W");
    whistleBtn.setAttribute("aria-describedby", "whistle-note");
    whistleBtn.append(h("span.kbd", { "aria-hidden": "true" }, "W"));
    if (sounding) whistleBtn.disabled = true;

    const cell = (cls: string, label: string | null, ...body: (Node | string | null)[]) => {
      const c = h(`div.cell.${cls}`, label ? h("span.cell-label", label) : null, ...body);
      return c;
    };
    const figure = (key: string, label: string, value: string, title?: string) => {
      const c = cell(`purse.${key}`, label, h("span.cell-value", { title }, value));
      if (lit.includes(key)) c.classList.add("changed");
      return c;
    };

    if (!again) strip.classList.toggle("ticked", !!justSounded);
    justSounded = undefined;
    const chargeCell = cell("charge-cell", "Charge",
      h("span.gauge-line", { title: `${p.charge} of ${p.chargeMax}. ${p.chargePerShift} arrives at each whistle.` },
        h("span.gauge", { role: "meter", "aria-label": "Charge", "aria-valuemin": "0", "aria-valuemax": String(p.chargeMax), "aria-valuenow": String(p.charge), "aria-valuetext": `${p.charge} of ${p.chargeMax}` },
          h("span.gauge-fill", { style: { width: `${pct}%` } })),
        h("span.gauge-num", { "aria-hidden": "true" }, String(p.charge), h("small", `/${p.chargeMax}`))));
    if (lit.includes("charge")) chargeCell.classList.add("changed");

    clear(strip).append(
      h("div.strip-row",
        h("div.cell.brand",
          h("div.brand-text", h("span.title", APP), h("span.town", st.town.name)),
          h("button.help", { type: "button", title: "How this works (?)", "aria-label": "How this works", "aria-keyshortcuts": "?",onclick: () => howThisWorks(world) }, "?")),
        cell("clock-cell", null,
          h("span.clock-line", h("span.clock", ctx.when()), lamps, h("span.sr-only", `, shift ${w + 1} of ${SHIFTS_PER_DAY} today`)),
          h("span.clock-line.weekline", h("span.cell-label", `Week ${ctx.week()} of ${WEEKS_PER_ERA}`), pips)),
        chargeCell,
        h("div.purse-row",
          figure("credits", "Credits", fmt.credits(p.credits)),
          figure("brass", "Brass", String(p.brass)),
          figure("tape", "Tape", String(p.punchTape), "Punch tape"),
          cell("crew", "Crew", h("span.cell-value", { title: mates.join(", ") }, crew?.name ?? "none"), mates.length ? h("span.members", mates.join(", ")) : null)),
        h("div.cell.whistle-cell", whistleBtn, whistleNote),
      ),
      hooterLine(),
      h("nav", { id: "nav", "aria-label": "Places" }, h("div.navrow", navSystems().map((sys, i) => {
        const badge = badges[i];
        const on = sys.id === current && !kitMode;
        const key = i + 1;
        const b = h("button.navtab", {
          type: "button", title: `${sys.blurb ?? sys.title}${key <= 9 ? ` (${key})` : ""}`,
          "aria-current": on ? "page" : undefined, "aria-keyshortcuts": key <= 9 ? String(key) : undefined, "data-place": sys.id,
          onclick: () => go(sys.id, undefined, { focus: true }),
        },
          h("span.key", { "aria-hidden": "true" }, key <= 9 ? String(key) : ""),
          h("span.icon", { "aria-hidden": "true", innerHTML: navIcon(sys.id, key) }),
          h("span.name", sys.title),
          h("span.short", { "aria-hidden": "true" }, shortName(sys.id, sys.title)),
          badge ? h("span.badge", h("span.sr-only", ", "), badge) : null);
        if (on) b.classList.add("on");
        if (freshTabs.has(sys.id) && !on) b.classList.add("fresh");
        return b;
      }))),
    );
    const onTab = strip.querySelector<HTMLElement>(".navtab.on");
    const row = onTab?.parentElement;
    if (onTab && row && row.scrollWidth > row.clientWidth + 1) {
      row.scrollLeft = Math.max(0, onTab.offsetLeft - row.clientWidth / 2 + onTab.offsetWidth / 2);
    }
  };

  // ---- the place area
  const faultPanel = (sys: System | undefined, e: unknown): HTMLElement => {
    const err = e instanceof Error ? e : new Error(String(e));
    const at = (err.stack ?? "").split("\n").map((l) => l.trim()).find((l) => l.startsWith("at ") || l.includes("@")) ?? "";
    const title = sys?.title ?? current;
    return h("section.panel.fault",
      h("h2.panel-title", `${title} did not open`),
      h("div.panel-body",
        screen([
          `Place:   ${title} (#${current}${sub ? "/" + sub : ""})`,
          `Shift:   ${world.ctx.when()}`,
          `Fault:   ${err.name}: ${err.message}`,
          at ? `At:      ${at.replace(/^at /, "").replace(location.origin, "")}` : "",
        ].filter(Boolean), { title: "Fault slip" }),
        h("p.muted", sys
          ? "The rest of the works is running and the town is saved. The full fault is in the browser console. A town saved by an older build of the prototype can fault like this; a new town clears it."
          : "There is no such place in this build. The address may be from an older one."),
        h("div.row",
          current === "goals"
            ? button("Try the docket again", () => draw(), { tone: "go" })
            : button("Back to the docket", () => go("goals", undefined, { focus: true }), { tone: "go" }),
          sys ? button("New town", () => newGameSheet(world)) : null),
      ));
  };
  const drawPlace = () => {
    if (typeof cleanup === "function") { try { cleanup(); } catch (e) { console.error("cleanup failed", e); } }
    cleanup = undefined;
    clear(place);
    place.className = "";
    place.dataset.place = kitMode ? "kit" : current;
    const sys = world.systems.find((s) => s.id === current);
    const title = kitMode ? "Kit samples" : sys?.title ?? "No such place";
    place.setAttribute("aria-label", title);
    document.title = `${title} | ${APP}`;
    if (kitMode) { drawKitSamples(place); return; }
    if (!sys?.mount) { place.append(faultPanel(sys, new Error(sys ? "this place has no screen" : `no place called "${current}"`))); return; }
    // A visit to a screen does not light the lamp: a press that changes state does (the coordinator's ruling).
    try { cleanup = sys.mount(place, world.ctx, sub); }
    catch (e) { console.error(e); clear(place); place.append(faultPanel(sys, e)); }
  };
  const drawNote = () => {
    clear(note);
    if (!shellNote) return;
    note.append(h("div.slip", h("span", shellNote), button("Put it away", () => { shellNote = ""; drawNote(); })));
  };
  const drawFoot = () => {
    const st = world.state;
    clear(foot).append(h("div.foot-row",
      h("span.foot-line", "Prototype. Nothing here is for sale. Saved in this browser.", fresh ? h("span.muted", "  Except this test page, which starts a fresh town and saves nothing.") : null),
      h("div.foot-tools",
        button("New town", () => newGameSheet(world)),
        button("Export save", () => exportSheet(world)),
        button("Import save", () => importSheet())),
      h("span.seed", `Seed ${st.seed}`),
    ));
  };

  /** Focus on the place's heading (or the place itself), so a screen reader starts there and Tab goes on from it. */
  const focusPlace = (scroll = false) => {
    const head = place.querySelector<HTMLElement>("h2, h1") ?? place;
    if (head !== place && !head.hasAttribute("tabindex")) head.setAttribute("tabindex", "-1");
    head.focus({ preventScroll: !scroll });
  };
  /** Note the focused control before a draw; the returned function puts focus back on its like afterwards. */
  const holdFocus = (): (() => void) => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body || !root.contains(a)) return () => {};
    const scope = [place, strip, foot].find((x) => x.contains(a));
    if (!scope || a === place) return () => {};
    const key = focusKey(a);
    const nth = [...scope.querySelectorAll<HTMLElement>(a.tagName)].filter((x) => focusKey(x) === key).indexOf(a);
    const navId = a.closest<HTMLElement>(".navtab")?.dataset.place;
    return () => {
      if (a.isConnected && scope.contains(a)) return;
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      let again: HTMLElement | undefined;
      if (navId) again = strip.querySelector<HTMLElement>(`.navtab[data-place="${navId}"]`) ?? undefined;
      else if (a.classList.contains("whistle")) again = strip.querySelector<HTMLElement>(".whistle") ?? undefined;
      else again = [...scope.querySelectorAll<HTMLElement>(a.tagName)].filter((x) => focusKey(x) === key)[Math.max(0, nth)];
      if (again && !(again as HTMLButtonElement).disabled) {
        // A heading the shell gave focus to is drawn again without its tabindex.
        if (a.getAttribute("tabindex") === "-1" && !again.hasAttribute("tabindex")) again.setAttribute("tabindex", "-1");
        again.focus({ preventScroll: true });
      }
      if (scope === place && document.activeElement !== again) focusPlace();
    };
  };

  // The strip is drawn first, so a place can measure it. If the place's own draw then changed anything the strip prints
  // (an Induction row paid as the docket drew, a name signed, a mark read), the strip is drawn once more. Once: no loop.
  const draw = () => {
    const back = holdFocus();
    drawStrip(); drawNote(); drawPlace();
    if (stripSig(navBadges()) !== stripDrawn) drawStrip(true);
    drawFoot();
    back();
  };

  // ---- routing. Every move to another place or sub-view is a history entry, so Back and Forward walk them; the page's
  // scroll is kept in the entry being left and given back on return.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const keepScroll = () => { try { history.replaceState({ ...(history.state ?? {}), y: Math.round(scrollY) }, ""); } catch { /* not allowed here */ } };
  const go = (id: string, s?: string, how: { focus?: boolean; fromHash?: boolean; whistle?: boolean } = {}) => {
    const newPlace = id !== current || kitMode;
    s = s || undefined;
    if (!how.fromHash && (newPlace || s !== sub)) keepScroll();
    current = id; sub = s; kitMode = false;
    freshTabs.delete(id);
    const hash = s ? `${id}/${s}` : id;
    const was = readHash();
    if (!how.fromHash && (was.id !== id || was.sub !== s)) location.hash = hash;
    draw();
    if (how.fromHash) window.scrollTo(0, Number(history.state?.y) || 0);
    else if (newPlace) window.scrollTo(0, 0);
    if (newPlace && !how.whistle && (how.focus || how.fromHash || !document.activeElement || document.activeElement === document.body)) focusPlace();
  };

  // ---- the whistle: one press, one shift, then the docket and the ticket of what changed
  let sounding = false;
  const sound = () => {
    if (sounding) return;
    sounding = true;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = world.state.clock.shift + 1;
    const label = next >= SHIFTS_PER_ERA ? "The Audit" : world.ctx.when(next).replace(/^Era \d+, /, "");
    const nb = navBadges();
    const badgesBefore = Object.fromEntries(navSystems().map((sys, i) => [sys.id, nb[i]]));
    const before = snapshot(world, badgesBefore);
    // The button is disabled while the shift runs, which drops focus: a keyboard hand gets it back on the new one.
    const hadFocus = !!(document.activeElement as HTMLElement | null)?.classList.contains("whistle");
    if (!reduce) blast(label);
    strip.querySelectorAll<HTMLButtonElement>(".whistle").forEach((b) => { b.disabled = true; });
    setTimeout(() => {
      try { world.soundWhistle(); }
      catch (e) { console.error(e); toast(`The whistle jammed: ${(e as Error).message}`, "bad"); }
      save();
      const what = changes(world, before);
      const badgesNow = navBadges();
      navSystems().forEach((sys, i) => { if (badgesNow[i] && badgesNow[i] !== before.badges[sys.id]) freshTabs.add(sys.id); });
      justSounded = { before, lit: what.lit };
      sounding = false;
      go("goals", undefined, { whistle: true });
      if (hadFocus) strip.querySelector<HTMLElement>(".whistle")?.focus({ preventScroll: true });
      showTicket(world.ctx.when().replace(/^Era \d+, /, ""), what.rows, what.quiet);
    }, reduce ? 0 : BLAST_LEAD);
  };

  // ---- keys
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const sheets = document.querySelectorAll<HTMLElement>(".modal-wrap");
    if (e.key === "Escape" && sheets.length) {
      sheets[sheets.length - 1]!.querySelector<HTMLButtonElement>(".modal-head .btn")?.click();
      e.preventDefault();
      return;
    }
    if (sheets.length) return;
    const t = e.target as HTMLElement | null;
    if (t && t.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return;
    // A place with a fight or a form open keeps the digits and W: see `data-own-keys` in the header.
    const own = place.hasAttribute("data-own-keys") || !!place.querySelector("[data-own-keys]");
    if (/^[1-9]$/.test(e.key)) {
      if (own) return;
      const sys = navSystems()[Number(e.key) - 1];
      if (sys) { e.preventDefault(); go(sys.id, undefined, { focus: true }); }
    } else if (e.key === "w" || e.key === "W") {
      if (own || e.repeat) return;
      e.preventDefault();
      sound();
    } else if (e.key === "?") {
      if (own) return;
      e.preventDefault();
      howThisWorks(world);
    }
  });
  window.addEventListener("hashchange", () => {
    const { id, sub: s } = readHash();
    if (!id) { go("goals", undefined, { fromHash: true }); return; }
    if (id === current && s === sub && !kitMode) return;
    go(id, s, { fromHash: true });
  });
  watchSheets();

  const world: World = new World(load(), { go: (id, s) => go(id, s), redraw: () => { save(); draw(); }, save });
  world.use(SYSTEMS);
  for (let i = 0, n = Number(params.get("skip")) || 0; i < n; i++) world.soundWhistle();
  const fromHash = readHash();
  if (fromHash.id) { current = fromHash.id; sub = fromHash.sub; }
  else { try { history.replaceState(history.state, "", `${location.pathname}${location.search}#goals`); } catch { /* fine without */ } }
  if (shellNote) save();
  draw();
  (window as any).works = world;
  return world;
}

/** The hooter across the page: a CSS animation under a second. Skipped by the caller under prefers-reduced-motion. */
function blast(label: string): void {
  document.getElementById("blast")?.remove();
  const el = h("div", { id: "blast", "aria-hidden": "true" }, h("div.blast-band", h("span.blast-word", "Whistle"), h("span.blast-when", label)));
  document.body.append(el);
  const done = () => el.remove();
  el.addEventListener("animationend", (e) => { if (e.target === el) done(); });
  setTimeout(done, 1400);
}
