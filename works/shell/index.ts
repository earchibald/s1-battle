/**
 * The page shell: the top strip (town, clock, charge, purse, crew, the whistle), the hooter line, the places as tabs,
 * the place area, the footer (save, new game, export, import) and the keys. OWNED BY THE SHELL AGENT.
 * Keep `startShell()` as the entry point.
 *
 * URL: `?fresh=1` ignores the saved game (and does not save), `?seed=N` picks the town with ?fresh, `?skip=N` sounds the
 * whistle N times on load, `?kit=1` draws the kit samples in the place area. Hash: `#place/sub` (the sub may hold
 * further slashes). Back and Forward walk the places and sub-views visited, and put the page back where it was.
 * Keys: 1 to 7 open the places in the order of the tabs, W sounds the whistle, T opens the clock, ? opens the rule book (the handbook system) at the place the resident is on, Esc closes a sheet.
 *
 * Seven places (ruling R5, see route.ts). Trade and the Tote are not tabs: `#trade/...` and `#tote/...` open their
 * screens as a sheet over the place the resident is on (cold, over the docket and the yard). The sheet is the place's
 * own `mount`, drawn again on every redraw like a place; Close, Esc, Back or another place puts it away. When the gates
 * shut, the town's picture opens as a sheet over whatever is on screen, once the whistle's chit has gone.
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
import { changes, putTicketAway, showTicket, snapshot, type Snapshot } from "./whistle";
import { SHEET_PLACES, isSheetPlace, land, pictureDue, putPictureAway, stripFigures, tabs } from "./route";
import { PUTBACK_KEY, clockNote, clockwork, crewLines, dueFor, moveRows, owed, parseClock, parseSpan, shiftName, tallyWhistle, type Before, type Tally } from "./clock";
import { clockSheet } from "./clocksheet";
import type { Clockwork, StandIn } from "../core/types";
import { mountPicture } from "../systems/audit/view";
import { isMuted, setMuted, sfx, unlockSound } from "../sound";

/** The strip's sound switch: a speaker, struck through when the sound is off. Remembered by the sound kit. */
const SPEAKER = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3h-2.5z" fill="currentColor" stroke="none"/><path d="M11 5.5c1 .8 1 4.2 0 5M12.8 3.8c2 1.8 2 6.6 0 8.4" class="waves"/></svg>';
const SPEAKER_OFF = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 6h2.5l3.5-3v10l-3.5-3h-2.5z" fill="currentColor" stroke="none"/><path d="M11 6l4 4M15 6l-4 4"/></svg>';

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
  /** True when the town was put back as it stood before a move: the address's skip is not run again. */
  let putBackLoaded = false;
  const load = (): WorldState => {
    // A town put back from the clock's sheet comes first, in a test page and a saved one alike.
    try {
      const back = sessionStorage.getItem(PUTBACK_KEY);
      if (back) {
        sessionStorage.removeItem(PUTBACK_KEY);
        const parsed: unknown = JSON.parse(back);
        if (looksLikeSave(parsed)) { putBackLoaded = true; return parsed; }
      }
    } catch { /* fall through to the saved town */ }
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
      shellNote = `The saved town could not be read: ${(e as Error).message}. A new town has been started. The old one is kept in this browser under ${SAVE_KEY}.unreadable.`;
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

  const navSystems = (): System[] => tabs(world.systems);
  const newcomer = (): boolean => { try { return world.ctx.newcomer(); } catch { return false; } };

  // ---- a sheet over the page: the shell's own, dressed as every sheet is (watchSheets), with no key listener of its own
  // (Esc is the shell's, below). Used for a place drawn as a sheet and for the town's picture.
  const shellSheet = (title: string, onClose: () => void, cls = "") => {
    const close = h("button.btn", { type: "button" }, "Close");
    const body = h("div.modal-body");
    const wrap = h(`div.modal-wrap${cls ? "." + cls : ""}`, h("div.modal.modal-wide", h("div.modal-head", h("h3", title), close), body));
    close.addEventListener("click", onClose);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) onClose(); });
    return { wrap, body };
  };

  // ---- a place drawn as a sheet (Trade's whole board, the Tote's Grandstand)
  let sheet: { id: string; sub?: string } | null = null;
  let sheetEl: { wrap: HTMLElement; body: HTMLElement; id: string; sub?: string } | null = null;
  let sheetCleanup: void | (() => void);
  const dropSheet = () => {
    if (typeof sheetCleanup === "function") { try { sheetCleanup(); } catch (e) { console.error("cleanup failed", e); } }
    sheetCleanup = undefined;
    sheetEl?.wrap.remove();
    sheetEl = null;
  };
  /** Close: the place under it comes back, as a move of its own (Back opens the sheet again). */
  const closeSheet = () => { if (!sheet) return; sheet = null; dropSheet(); go(current, sub, { focus: true }); };
  const drawSheet = () => {
    if (!sheet || kitMode) { if (sheetEl) dropSheet(); return; }
    const sys = world.systems.find((s) => s.id === sheet!.id);
    if (sheetEl && sheetEl.id !== sheet.id) dropSheet();
    if (!sheetEl) {
      const made = shellSheet(SHEET_PLACES[sheet.id]?.title || sys?.title || sheet.id, closeSheet, "place-sheet");
      made.wrap.dataset.place = sheet.id;
      sheetEl = { ...made, id: sheet.id, sub: sheet.sub };
      document.body.append(made.wrap);
    }
    const turned = sheetEl.sub !== sheet.sub;
    sheetEl.sub = sheet.sub;
    const y = turned ? 0 : sheetEl.wrap.scrollTop;
    if (typeof sheetCleanup === "function") { try { sheetCleanup(); } catch (e) { console.error("cleanup failed", e); } }
    sheetCleanup = undefined;
    // The body keeps its height while it is drawn again, so the sheet does not jump to its head on every press.
    sheetEl.body.style.minHeight = `${sheetEl.body.offsetHeight}px`;
    clear(sheetEl.body);
    sheetEl.body.dataset.place = sheet.id;
    document.title = `${SHEET_PLACES[sheet.id]?.title || sys?.title || sheet.id} | ${APP}`;
    if (!sys?.mount) sheetEl.body.append(faultPanel(sys, new Error(`no place called "${sheet.id}"`)));
    else {
      try { sheetCleanup = sys.mount(sheetEl.body, world.ctx, sheet.sub); }
      catch (e) { console.error(e); clear(sheetEl.body); sheetEl.body.append(faultPanel(sys, e)); }
    }
    sheetEl.body.style.minHeight = "";
    sheetEl.wrap.scrollTop = y;
  };

  // ---- the town's picture, over whatever is on screen, when the gates have shut (R3). Close puts it away for good; it
  // stays on the docket's line and at the yard.
  let pictureOpen = false;
  /** True only while the whistle's own draw runs: the chit comes first, and the picture when it goes. */
  let gatesDraw = false;
  const showPicture = () => {
    if (pictureOpen || pictureDue(world.state) === null) return;
    pictureOpen = true;
    const era = pictureDue(world.state);
    const done = () => {
      if (!pictureOpen) return;
      pictureOpen = false;
      made.wrap.remove();
      putPictureAway(world.state);
      save();
      draw();
    };
    const made = shellSheet(`The gates are shut: Era ${era}`, done, "picture-sheet");
    try { mountPicture(made.body, world.ctx); }
    catch (e) { console.error(e); made.body.append(h("p.note", `The town's picture did not open: ${(e as Error).message}.`)); }
    made.body.append(h("div.row", button("Put the picture away", done, { tone: "go" }), h("span.muted", "It stays on the docket and at the yard.")));
    document.body.append(made.wrap);
  };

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
  const hootFull = (n: Notice) => (n.text.startsWith("you ") ? `You${n.text.slice(3)}` : n.text);
  // The hooter reads a notice out by its head, its first sentence, as the Shift Report does; the whole of it is in the
  // line's title, on the notice board and in the report.
  const hootLine = (n: Notice) => { const t = hootFull(n); const m = t.match(/^.*?[.:](?=\s|$)/); return m && m[0].length >= 24 ? m[0] : t; };
  const hooterLine = (): HTMLElement => {
    if (hootTimer) { clearInterval(hootTimer); hootTimer = undefined; }
    const hoots = recentHoots();
    if (!hoots.length) {
      return h("div.hooter.quiet", { role: "region", "aria-label": "Hooter" }, h("span.hooter-tag", "Hooter"), h("span.hooter-text", "Nothing on the hooter this shift or last."));
    }
    // The line cycles for the eye; a screen reader gets every notice at once, and is not interrupted as it turns.
    const text = h("span.hooter-text", { "aria-hidden": "true" });
    const meta = h("span.hooter-meta", { "aria-hidden": "true" });
    // The whole of every notice, for a screen reader, as the region's name: the eye reads one head at a time.
    const all = hoots.map((n) => `${hootFull(n)}${n.cause ? ` (${n.cause})` : ""}`).join(" ");
    let i = 0, held = false;
    const show = () => {
      const n = hoots[i % hoots.length]!;
      // A hand who has not signed the letter is "you" in a notice; a line that opens with it takes a capital.
      // A signed name ("kit threw the inset") stays lower case, as every resident's does.
      const line = hootLine(n);
      text.replaceChildren(line, n.cause ? h("span.cause", `  (${n.cause})`) : "");
      text.title = n.cause ? `${hootFull(n)} (${n.cause})` : hootFull(n);
      const when = n.shift <= world.state.clock.shift ? world.ctx.when(n.shift).replace(/^Era \d+, Week \d+, /, "") : "the Audit";
      meta.textContent = hoots.length > 1 ? `${when}   ${(i % hoots.length) + 1} of ${hoots.length}` : when;
    };
    show();
    const box = h("div.hooter", { role: "region", "aria-label": `Hooter: ${all}` }, h("span.hooter-tag", { "aria-hidden": "true" }, "Hooter"), text, meta);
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
    // A place that opens as a sheet has no tab, but its badge is still asked for: the Tote brings its bets bar along the
    // foot up to date when it is (fixer3: with the Tote no longer a tab, the bar never appeared).
    for (const sys of world.systems) if (isSheetPlace(sys.id)) { try { sys.badge?.(world.ctx); } catch (e) { console.error(`badge of ${sys.id} failed`, e); } }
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
    const whistleNote = h("span.whistle-note.quiet", { id: "whistle-note" }, clockNote(st, Date.now()));
    const whistleBtn = button("Sound the whistle", () => sound(), { tone: "go", title: "One shift passes (W)" });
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
    // Charge is a figure among the others, no larger than credits, with a slim gauge under it (R6: it stood at 81 of 81
    // at every whistle of a long sitting and never stopped anything).
    const chargeCell = cell("purse.charge-cell", "Charge",
      h("span.cell-value.gauge-num", { "aria-hidden": "true", title: `${p.charge} of ${p.chargeMax}. ${p.chargePerShift} arrives at each whistle.` }, String(p.charge), h("small", `/${p.chargeMax}`)),
      h("span.gauge.slim", { role: "meter", "aria-label": "Charge", "aria-valuemin": "0", "aria-valuemax": String(p.chargeMax), "aria-valuenow": String(p.charge), "aria-valuetext": `${p.charge} of ${p.chargeMax}` },
        h("span.gauge-fill", { style: { width: `${pct}%` } })));
    if (lit.includes("charge")) chargeCell.classList.add("changed");
    const shows = stripFigures(st, newcomer());

    clear(strip).append(
      h("div.strip-row",
        h("div.cell.brand",
          h("div.brand-text", h("span.title", APP), h("span.town", st.town.name)),
          h("span.brand-tools", { style: { display: "flex", gap: "8px", alignItems: "center" } },
            h("button.help", { type: "button", title: "The rule book, at this place (?)", "aria-label": "The rule book", "aria-keyshortcuts": "?", onclick: () => openBook() }, "?"),
            h("button.help.sound-switch", {
              type: "button", title: isMuted() ? "Sound is off" : "Sound is on", "aria-label": "Sound", "aria-pressed": isMuted() ? "false" : "true",
              innerHTML: isMuted() ? SPEAKER_OFF : SPEAKER,
              onclick: () => { unlockSound(); setMuted(!isMuted()); if (!isMuted()) sfx("ui-tick", { gain: 0.6 }); drawStrip(true); },
            }))),
        cell("clock-cell", null,
          h("span.clock-line", h("span.clock", ctx.when()), lamps, h("span.sr-only", `, shift ${w + 1} of ${SHIFTS_PER_DAY} today`)),
          h("span.clock-line.weekline", h("span.cell-label", `Week ${ctx.week()} of ${WEEKS_PER_ERA}`), pips)),
        h("div.purse-row",
          figure("credits", "Credits", fmt.credits(p.credits)),
          chargeCell,
          shows.brass ? figure("brass", "Brass", String(p.brass)) : null,
          shows.tape ? figure("tape", "Tape", String(p.punchTape), "Punch tape") : null,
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
    liftStrip();
  };
  /**
   * On a phone the strip scrolls up as far as the whistle and stops there, so the whistle is always in reach: the CSS
   * keeps it stuck at `top: -lift`, where lift is how far down the strip the whistle's row begins.
   */
  const liftStrip = () => {
    const wc = strip.querySelector<HTMLElement>(".whistle-cell");
    strip.style.setProperty("--strip-lift", `${wc ? Math.max(0, wc.offsetTop) : 0}px`);
  };
  window.addEventListener("resize", liftStrip);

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
    if (!sys?.mount) { place.append(faultPanel(sys, new Error(sys ? "this place is not built" : `no place called "${current}"`))); return; }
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
      h("span.foot-line", "Prototype. Nothing here is for sale. Saved in this browser.", fresh ? h("span.muted", "  This test page starts a fresh town and saves nothing.") : null),
      h("div.foot-tools",
        button("This page", () => howThisWorks(world), { title: "The keys, the clock and what the prototype stands in for" }),
        button("The clock", () => openClock(), { title: "How the whistle sounds, and moving time on (T)" }),
        button("New town", () => newGameSheet(world)),
        button("Keep a copy", () => exportSheet(world)),
        button("Read a copy in", () => importSheet())),
      h("span.seed", `Town No. ${st.seed}`),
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
    const inSheet = !!sheetEl && sheetEl.body.contains(a);
    if (!a || a === document.body || (!root.contains(a) && !inSheet)) return () => {};
    const scope = [place, strip, foot, ...(sheetEl ? [sheetEl.body] : [])].find((x) => x.contains(a));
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
      else {
        // A sheet drawn again has a new body only when it was put away; otherwise the same element holds the new draw.
        const within = sheetEl && inSheet ? sheetEl.body : scope;
        again = [...within.querySelectorAll<HTMLElement>(a.tagName)].filter((x) => focusKey(x) === key)[Math.max(0, nth)];
      }
      if (again && !(again as HTMLButtonElement).disabled) {
        // A heading the shell gave focus to is drawn again without its tabindex.
        if (a.getAttribute("tabindex") === "-1" && !again.hasAttribute("tabindex")) again.setAttribute("tabindex", "-1");
        again.focus({ preventScroll: true });
      }
      if (scope === place && document.activeElement !== again) focusPlace();
      if (inSheet && sheetEl && document.activeElement !== again) sheetEl.wrap.querySelector<HTMLElement>(".modal")?.focus({ preventScroll: true });
    };
  };

  // The strip is drawn first, so a place can measure it. If the place's own draw then changed anything the strip prints
  // (an Induction row paid as the docket drew, a name signed, a mark read), the strip is drawn once more. Once: no loop.
  const draw = () => {
    const back = holdFocus();
    drawStrip(); drawNote(); drawPlace(); drawSheet();
    if (stripSig(navBadges()) !== stripDrawn) drawStrip(true);
    drawFoot();
    back();
    // fix5 (play5: at the gates the docket's PUT IT AWAY and then Escape left the chit up, and the picture never opened):
    // the picture opens when the chit goes, however it goes, or at the next draw after the gates whatever is pressed.
    if (!gatesDraw && !pictureOpen && pictureDue(world.state) !== null) showPicture();
  };

  // ---- routing. Every move to another place or sub-view is a history entry, so Back and Forward walk them; the page's
  // scroll is kept in the entry being left and given back on return.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const keepScroll = () => { try { history.replaceState({ ...(history.state ?? {}), y: Math.round(scrollY) }, ""); } catch { /* not allowed here */ } };
  const go = (id: string, s?: string, how: { focus?: boolean; fromHash?: boolean; whistle?: boolean } = {}) => {
    s = s || undefined;
    if (isSheetPlace(id)) {
      // Trade or the Tote: its screen as a sheet over the place the resident is on (cold, over its own host).
      const to = land(id, s, kitMode ? undefined : { id: current, sub });
      const newPlace = to.place !== current || kitMode;
      current = to.place; sub = to.sub; kitMode = false;
      sheet = to.sheet ?? null;
      const was = readHash();
      if (!how.fromHash && (was.id !== id || was.sub !== s)) location.hash = s ? `${id}/${s}` : id;
      draw();
      if (newPlace) window.scrollTo(0, 0);
      return;
    }
    if (sheet) { sheet = null; dropSheet(); }
    const newPlace = id !== current || kitMode;
    // A soft tick when the resident moves to another place or view; the whistle's own move back to the docket is quiet.
    if (!how.whistle && (newPlace || s !== sub)) sfx("ui-tick", { gain: 0.5 });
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
  /** `auto`: sounded by the clock, not by a press. The resident stays on the place they are on. */
  const sound = (how: { auto?: boolean } = {}) => {
    if (sounding || moving) return;
    sounding = true;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = world.state.clock.shift + 1;
    const label = next >= SHIFTS_PER_ERA ? "The Audit" : world.ctx.when(next).replace(/^Era \d+, /, "");
    const nb = navBadges();
    const badgesBefore = Object.fromEntries(navSystems().map((sys, i) => [sys.id, nb[i]]));
    const before = snapshot(world, badgesBefore);
    // The button is disabled while the shift runs, which drops focus: a keyboard hand gets it back on the new one.
    const hadFocus = !!(document.activeElement as HTMLElement | null)?.classList.contains("whistle");
    // The works whistle itself, pressed or sounded by the clock. Sound is not motion: it plays under reduced motion too.
    sfx("whistle", { gain: how.auto ? 0.6 : 0.85 });
    if (!reduce) blast(label);
    strip.querySelectorAll<HTMLButtonElement>(".whistle").forEach((b) => { b.disabled = true; });
    setTimeout(() => {
      try { world.soundWhistle(); }
      catch (e) { console.error(e); toast(`The whistle jammed: ${(e as Error).message}`, "bad"); }
      rearm();
      save();
      const what = changes(world, before);
      const badgesNow = navBadges();
      navSystems().forEach((sys, i) => { if (badgesNow[i] && badgesNow[i] !== before.badges[sys.id]) freshTabs.add(sys.id); });
      justSounded = { before, lit: what.lit };
      sounding = false;
      gatesDraw = true;
      // A whistle the resident pressed brings them back to the docket; one the clock sounded leaves them where they are.
      try { if (how.auto) draw(); else go("goals", undefined, { whistle: true }); } finally { gatesDraw = false; }
      if (hadFocus) strip.querySelector<HTMLElement>(".whistle")?.focus({ preventScroll: true });
      // At the gates the chit says the era is closed; when it goes, the town's picture comes up over the screen.
      showTicket(world.ctx.when().replace(/^Era \d+, /, ""), what.rows, what.quiet, pictureDue(world.state) !== null ? showPicture : undefined);
    }, reduce ? 0 : BLAST_LEAD);
  };

  /** The rule book the hand was issued, opened at the part for the place they are on. Without the book, the help sheet. */
  const openBook = () => {
    if (!world.systems.some((x) => x.id === "handbook")) { howThisWorks(world); return; }
    const on = sheet ? `${sheet.id}${sheet.sub ? `/${sheet.sub}` : ""}` : `${current}${sub ? `/${sub}` : ""}`;
    go("handbook", sheet?.id === "handbook" ? sheet.sub : `at:${on}`);
  };

  // ---- the clock: how the whistle is sounded, and moving time on (clock.ts has the rules, clocksheet.ts the sheet)
  /** A move under way: whistles being sounded one after another. */
  let moving: { stop: boolean } | null = null;
  /** The town as it stood before the last move, and when that was. Kept while the page is open. */
  let keptTown: { json: string; when: string } | null = null;
  /** Reckon afresh when the next whistle is owed. Called after every whistle and every change of the clock. */
  const rearm = () => {
    const cw = world.state.clockwork;
    if (cw) cw.due = dueFor(world.state, cw, Date.now());
  };
  const setClock = (cw: Clockwork) => {
    if (cw.mode === "hand") delete world.state.clockwork;
    else world.state.clockwork = { ...cw, due: dueFor(world.state, cw, Date.now()) };
    save();
    drawStrip(true);
  };
  /**
   * Sound `n` whistles with the house worked as `as` says, a few at a time so the page stays alive, then the docket and
   * one chit for the whole of it. `tag` heads the chit.
   */
  const move = (n: number, as: StandIn, tag: string, progress?: (done: number, of: number) => void, over?: () => void): (() => void) => {
    if (sounding || moving || !(n > 0)) { over?.(); return () => {}; }
    const st0 = world.state;
    const nb = navBadges();
    const before = snapshot(world, Object.fromEntries(navSystems().map((sys, i) => [sys.id, nb[i]])));
    const was: Before = { era: st0.clock.era, shift: st0.clock.shift, lines: crewLines(st0), lamp: world.ctx.lampLit("you") };
    keptTown = { json: JSON.stringify(st0), when: `${shiftName(st0.clock.shift)}${st0.clock.era > 1 ? ` of Era ${st0.clock.era}` : ""}` };
    const tally: Tally = { whistles: 0, posted: 0, naming: 0 };
    const run: { stop: boolean } = { stop: false };
    moving = run;
    strip.querySelectorAll<HTMLButtonElement>(".whistle").forEach((b) => { b.disabled = true; });
    const step = () => {
      const t0 = performance.now();
      try {
        while (tally.whistles < n && !run.stop && performance.now() - t0 < 60) { world.advance(1, as); tallyWhistle(world.state, tally); }
      } catch (e) { console.error(e); toast(`The whistle jammed: ${(e as Error).message}`, "bad"); run.stop = true; }
      progress?.(tally.whistles, n);
      if (tally.whistles < n && !run.stop) { setTimeout(step, 0); return; }
      moving = null;
      rearm();
      save();
      const what = changes(world, before);
      const figures = what.rows.filter(([k]) => k !== "Charge" && k !== "Posted" && k !== "Posting");
      const rows = [...moveRows(world.state, was, tally, as, world.ctx.lampLit("you")), ...figures];
      justSounded = { before, lit: what.lit };
      over?.();
      gatesDraw = true;
      try { go("goals", undefined, { whistle: true }); } finally { gatesDraw = false; }
      showTicket(world.ctx.when().replace(/^Era \d+, /, ""), rows, false, pictureDue(world.state) !== null ? showPicture : undefined, { tag, stay: true });
    };
    setTimeout(step, 0);
    return () => { run.stop = true; };
  };
  const putBack = () => {
    if (!keptTown) return;
    try { sessionStorage.setItem(PUTBACK_KEY, keptTown.json); } catch { toast("Not put back. This browser would not hold the copy.", "bad"); return; }
    if (!fresh) { try { localStorage.setItem(SAVE_KEY, keptTown.json); } catch { /* the session copy is read first */ } }
    location.reload();
  };
  const openClock = () => clockSheet(world, {
    setClock,
    move: (n, as, progress, over) => move(n, as, "Time moved on", progress, over),
    kept: () => keptTown?.when ?? null,
    putBack,
  });
  /** A whistle the clock owes waits while a fight or a form of the place's own is open, or any sheet is up. */
  const busy = () => place.hasAttribute("data-own-keys") || !!place.querySelector("[data-own-keys]") || !!document.querySelector(".modal-wrap");
  const tick = () => {
    const cw = world.state.clockwork, now = Date.now();
    const noteEl = document.getElementById("whistle-note");
    if (noteEl) noteEl.textContent = clockNote(world.state, now);
    if (!cw || sounding || moving) return;
    if (cw.due === null) { rearm(); return; }
    const n = owed(cw, now);
    if (!n || busy()) return;
    if (n === 1) sound({ auto: true });
    else move(n, "away", "While the page was shut");
  };

  // ---- keys
  // Esc closes the top sheet only. It is taken first, on the way down, so that a sheet from the kit's modal() (which
  // listens for Esc itself) and the sheet under it are not both closed by one press.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.isComposing) return;
    const sheets = document.querySelectorAll<HTMLElement>(".modal-wrap");
    // With no sheet up, Esc puts the whistle's chit away (and at the gates the picture comes up as it goes).
    if (!sheets.length) { if (putTicketAway()) e.preventDefault(); return; }
    e.preventDefault();
    e.stopPropagation();
    sheets[sheets.length - 1]!.querySelector<HTMLButtonElement>(".modal-head .btn")?.click();
  }, true);
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const sheets = document.querySelectorAll<HTMLElement>(".modal-wrap");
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
      openBook();
    } else if (e.key === "t" || e.key === "T") {
      if (own || e.repeat) return;
      e.preventDefault();
      openClock();
    }
  });
  window.addEventListener("hashchange", () => {
    const { id, sub: s } = readHash();
    if (!id) { go("goals", undefined, { fromHash: true }); return; }
    if (isSheetPlace(id) ? sheet?.id === id && sheet.sub === s : !sheet && id === current && s === sub && !kitMode) return;
    go(id, s, { fromHash: true });
  });
  watchSheets();
  // Browsers keep sound shut until the first press or key; the sound kit is opened then, once.
  const openSound = () => {
    unlockSound();
    window.removeEventListener("pointerdown", openSound, true);
    window.removeEventListener("keydown", openSound, true);
  };
  window.addEventListener("pointerdown", openSound, true);
  window.addEventListener("keydown", openSound, true);

  const world: World = new World(load(), { go: (id, s) => go(id, s), redraw: () => { save(); draw(); }, save });
  world.use(SYSTEMS);
  // ?skip=N (or 2d, 1w, 1e, 1w3d) moves the town on at load; &as=away|lamp|sheet says what the person's house does
  // meanwhile (away, as it always was, unless said). A town put back from the clock's sheet is not moved on again.
  const asParam = params.get("as");
  const skipAs: StandIn = asParam === "lamp" || asParam === "sheet" ? asParam : "away";
  if (!putBackLoaded) world.advance(parseSpan(params.get("skip")), skipAs);
  // ?clock=hand|real|<minutes> sets how the whistle sounds. On a timer the clock stood while the page was shut; under
  // the real clock what fell due meanwhile is sounded by the first tick, with the person away.
  const clockParam = parseClock(params.get("clock"));
  if (clockParam) { if (clockParam.mode === "hand") delete world.state.clockwork; else world.state.clockwork = clockParam; }
  const cw0 = clockwork(world.state);
  if (world.state.clockwork && (cw0.mode === "pace" || cw0.due === null)) rearm();
  setInterval(() => tick(), 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  setTimeout(() => tick(), 1200);
  const fromHash = readHash();
  if (fromHash.id) { const to = land(fromHash.id, fromHash.sub); current = to.place; sub = to.sub; sheet = to.sheet ?? null; }
  else { try { history.replaceState(history.state, "", `${location.pathname}${location.search}#goals`); } catch { /* fine without */ } }
  if (shellNote) save();
  draw();
  // A town opened after its gates shut (a reload, ?skip past the Audit) shows the picture at once: there is no chit.
  if (pictureDue(world.state) !== null) showPicture();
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
