/**
 * The page shell: the top strip (town, clock, charge, purse, crew, the whistle), the hooter line, the places as tabs,
 * the place area, the footer (save, new game, export, import) and the keys. OWNED BY THE SHELL AGENT.
 * Keep `startShell()` as the entry point.
 *
 * URL: `?fresh=1` ignores the saved game (and does not save), `?seed=N` picks the town with ?fresh, `?skip=N` sounds the
 * whistle N times on load, `?kit=1` draws the kit samples in the place area. Hash: `#place/sub`.
 * Keys: 1 to 8 open the places, W sounds the whistle, Esc closes a sheet.
 *
 * The `data-own-keys` convention. While a place has a fight or a form open that takes keys of its own, it puts the
 * attribute `data-own-keys` on its mount element or on any element inside it, and takes it off (or removes the element)
 * when the fight or form closes. While the attribute is present the shell leaves the digits 1 to 9 and W alone: no place
 * switch and no whistle, and the place handles the keydown itself. The face fight in the Deep does this. Esc still
 * closes a sheet. Apart from that, the shell never acts on a key typed into an input, a textarea, a select or an
 * editable element, so stake boxes, crate counts and name fields in any place need no attribute; and it does nothing
 * while a sheet is open or when the place has already called preventDefault on the event.
 */
import { DAYS, SAVE_KEY, WHISTLES, World, newWorld } from "../core/world";
import { SHIFTS_PER_DAY, SHIFTS_PER_ERA, SHIFTS_PER_WEEK, WEEKS_PER_ERA, type Notice, type System, type WorldState } from "../core/types";
import { SYSTEMS } from "../systems";
import { button, clear, fmt, h, screen, toast } from "../ui/kit";
import { drawKitSamples } from "./samples";
import { exportSheet, howThisWorks, importSheet, looksLikeSave, newGameSheet } from "./sheets";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
/** Length of the hooter animation before the shift is run and the page redrawn (ms). The CSS runs 820 ms in all. */
const BLAST_LEAD = 480;
const HOOT_CYCLE = 5200;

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

  const load = (): WorldState => {
    if (fresh) return newWorld(Number(params.get("seed")) || 1961);
    let raw: string | null = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { /* storage may be unavailable */ }
    if (!raw) return newWorld();
    try {
      const parsed: unknown = JSON.parse(raw);
      if (looksLikeSave(parsed)) return parsed;
      throw new Error("the clock, your record or the residents are missing");
    } catch (e) {
      try { localStorage.setItem(`${SAVE_KEY}.unreadable`, raw); } catch { /* nothing more to do */ }
      shellNote = `The saved town would not load: ${(e as Error).message}. A new town has been started. The old save is kept in this browser under ${SAVE_KEY}.unreadable.`;
      return newWorld();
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

  const strip = h("header", { id: "strip" });
  const note = h("div", { id: "shell-note", role: "status" });
  const place = h("main", { id: "place" });
  const foot = h("footer", { id: "foot" });
  root.append(strip, note, place, foot);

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
  const hooterLine = (): HTMLElement => {
    if (hootTimer) { clearInterval(hootTimer); hootTimer = undefined; }
    const hoots = recentHoots();
    if (!hoots.length) {
      return h("div.hooter.quiet", h("span.hooter-tag", "Hooter"), h("span.hooter-text", "Nothing on the hooter this shift or last."));
    }
    const text = h("span.hooter-text", { "aria-live": "polite" });
    const meta = h("span.hooter-meta");
    let i = 0;
    const show = () => {
      const n = hoots[i % hoots.length]!;
      // A hand who has not signed the letter is "you" in a notice; a line that opens with it takes a capital.
      // A signed name ("kit threw the inset") stays lower case, as every resident's does.
      const line = n.text.startsWith("you ") ? `You${n.text.slice(3)}` : n.text;
      text.replaceChildren(line, n.cause ? h("span.cause", `  (${n.cause})`) : "");
      text.title = n.cause ? `${line} (${n.cause})` : line;
      const when = n.shift <= world.state.clock.shift ? world.ctx.when(n.shift).replace(/^Era \d+, Week \d+, /, "") : "the Audit";
      meta.textContent = hoots.length > 1 ? `${when}   ${(i % hoots.length) + 1} of ${hoots.length}` : when;
    };
    show();
    if (hoots.length > 1) {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      hootTimer = setInterval(() => {
        if (!text.isConnected) { clearInterval(hootTimer); return; }
        if (reduce) { i++; show(); return; }
        text.classList.add("fade");
        setTimeout(() => { i++; show(); text.classList.remove("fade"); }, 350);
      }, HOOT_CYCLE);
    }
    return h("div.hooter", h("span.hooter-tag", "Hooter"), text, meta);
  };

  // ---- the strip
  let justSounded = false;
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

    const lamps = h("span.lamps", { title: `Shift ${w + 1} of ${SHIFTS_PER_DAY} today` },
      WHISTLES.map((t, i) => h(`span.lamp${i < w ? ".spent" : i === w ? ".lit" : ""}`, { title: `${t} whistle` })));
    const pips = h("span.pips", { "aria-hidden": "true" }, DAYS.map((d, di) =>
      h(`span.pipday${di === day ? ".today" : ""}`, { title: d },
        h("span.pipset", [0, 1, 2].map((k) => {
          const idx = di * SHIFTS_PER_DAY + k;
          return h(`span.pip${idx < inWeek ? ".past" : idx === inWeek ? ".now" : ""}`);
        })),
        h("span.dayletter", DAY_LETTERS[di]))));

    const pct = Math.max(0, Math.min(100, (100 * p.charge) / Math.max(1, p.chargeMax)));
    const spill = Math.max(0, p.charge + p.chargePerShift - p.chargeMax);
    const unspent = p.charge > p.chargeMax / 2;
    const whistleNote = unspent
      ? h("span.whistle-note", `${p.charge} charge unspent${spill ? `; ${spill} of the next ${p.chargePerShift} would spill over the bank` : ""}.`)
      : h("span.whistle-note.quiet", `${p.chargePerShift} charge arrives at the whistle.`);
    const whistleBtn = button("Sound the whistle", () => sound(), { tone: "go", title: "Advance one shift (W)" });
    whistleBtn.classList.add("whistle");

    const cell = (cls: string, label: string | null, ...body: (Node | string | null)[]) =>
      h(`div.cell.${cls}`, label ? h("span.cell-label", label) : null, ...body);

    if (!again) strip.classList.toggle("ticked", justSounded);
    justSounded = false;
    clear(strip).append(
      h("div.strip-row",
        h("div.cell.brand",
          h("div.brand-text", h("span.title", "The Works"), h("span.town", st.town.name)),
          h("button.help", { type: "button", title: "How this works", "aria-label": "How this works", onclick: () => howThisWorks(world) }, "?")),
        cell("clock-cell", null,
          h("span.clock-line", h("span.clock", ctx.when()), lamps),
          h("span.clock-line", h("span.cell-label", `Week ${ctx.week()} of ${WEEKS_PER_ERA}`), pips)),
        cell("charge-cell", "Charge",
          h("span.gauge-line", { title: `${p.charge} of ${p.chargeMax}. ${p.chargePerShift} arrives at each whistle.` },
            h("span.gauge", h("span.gauge-fill", { style: { width: `${pct}%` } })),
            h("span.gauge-num", String(p.charge), h("small", `/${p.chargeMax}`)))),
        cell("purse", "Credits", h("span.cell-value", fmt.credits(p.credits))),
        cell("purse", "Brass", h("span.cell-value", String(p.brass))),
        cell("purse", "Tape", h("span.cell-value", { title: "Punch tape" }, String(p.punchTape))),
        cell("crew", "Crew", h("span.cell-value", { title: mates.join(", ") }, crew?.name ?? "none"), mates.length ? h("span.members", mates.join(", ")) : null),
        h("div.cell.whistle-cell", whistleBtn, whistleNote),
      ),
      hooterLine(),
      h("nav", { id: "nav", "aria-label": "Places" }, h("div.navrow", navSystems().map((sys, i) => {
        const badge = badges[i];
        const on = sys.id === current && !kitMode;
        const b = h("button.navtab", { type: "button", title: `${sys.blurb ?? sys.title} (${i + 1})`, "aria-current": on ? "page" : undefined, onclick: () => go(sys.id) },
          h("span.key", String(i + 1)), h("span.name", sys.title), badge ? h("span.badge", badge) : null);
        if (on) b.classList.add("on");
        return b;
      }))),
    );
    const onTab = strip.querySelector<HTMLElement>(".navtab.on");
    if (onTab && onTab.parentElement && onTab.parentElement.scrollWidth > onTab.parentElement.clientWidth) {
      const row = onTab.parentElement;
      row.scrollLeft = Math.max(0, onTab.offsetLeft - row.clientWidth / 2 + onTab.offsetWidth / 2);
    }
  };

  // ---- the place area
  const faultPanel = (sys: System | undefined, e: unknown): HTMLElement => {
    const err = e instanceof Error ? e : new Error(String(e));
    const at = (err.stack ?? "").split("\n").map((l) => l.trim()).find((l) => l.startsWith("at ") || l.includes("@")) ?? "";
    const title = sys?.title ?? current;
    return h("section.panel.fault",
      h("h3.panel-title", `${title} did not open`),
      h("div.panel-body",
        screen([
          `Place:   ${title} (#${current}${sub ? "/" + sub : ""})`,
          `Shift:   ${world.ctx.when()}`,
          `Fault:   ${err.name}: ${err.message}`,
          at ? `At:      ${at.replace(/^at /, "").replace(location.origin, "")}` : "",
        ].filter(Boolean), { title: "Fault slip" }),
        h("p.muted", "The rest of the works is running and the town is saved. The full fault is in the browser console."),
        current === "goals"
          ? button("Try the docket again", () => draw(), { tone: "go" })
          : button("Back to the docket", () => go("goals"), { tone: "go" }),
      ));
  };
  const drawPlace = () => {
    if (typeof cleanup === "function") { try { cleanup(); } catch (e) { console.error("cleanup failed", e); } }
    cleanup = undefined;
    clear(place);
    place.className = "";
    place.dataset.place = kitMode ? "kit" : current;
    if (kitMode) { drawKitSamples(place); return; }
    const sys = world.systems.find((s) => s.id === current);
    if (!sys?.mount) { place.append(faultPanel(sys, new Error(sys ? "this place has no screen" : `no place called "${current}"`))); return; }
    try { cleanup = sys.mount(place, world.ctx, sub); }
    catch (e) { console.error(e); clear(place); place.append(faultPanel(sys, e)); }
  };
  const drawNote = () => {
    clear(note);
    if (!shellNote) return;
    note.append(h("div.slip", h("span", shellNote), button("Noted", () => { shellNote = ""; drawNote(); })));
  };
  const drawFoot = () => {
    const st = world.state;
    clear(foot).append(h("div.foot-row",
      h("span.foot-line", "Prototype. Nothing here is for sale. Saved in this browser.", fresh ? h("span.muted", "  Except this test page, which starts a fresh town and saves nothing.") : null),
      button("New town", () => newGameSheet(world)),
      button("Export save", () => exportSheet(world)),
      button("Import save", () => importSheet()),
      h("span.seed", `Seed ${st.seed}`),
    ));
  };
  // The strip is drawn first, so a place can measure it. If the place's own draw then changed anything the strip prints
  // (an Induction row paid as the docket drew, a name signed, a mark read), the strip is drawn once more. Once: no loop.
  const draw = () => {
    drawStrip(); drawNote(); drawPlace();
    if (stripSig(navBadges()) !== stripDrawn) drawStrip(true);
    drawFoot();
  };
  const go = (id: string, s?: string) => {
    const moved = id !== current || kitMode;
    current = id; sub = s; kitMode = false;
    const hash = s ? `${id}/${s}` : id;
    if (location.hash.replace(/^#/, "") !== hash) location.hash = hash;
    draw();
    if (moved) window.scrollTo(0, 0);
  };

  // ---- the whistle: one press, one shift, then the docket
  let sounding = false;
  const sound = () => {
    if (sounding) return;
    sounding = true;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = world.state.clock.shift + 1;
    const label = next >= SHIFTS_PER_ERA ? "The Audit" : world.ctx.when(next).replace(/^Era \d+, /, "");
    if (!reduce) blast(label);
    strip.querySelectorAll<HTMLButtonElement>(".whistle").forEach((b) => { b.disabled = true; });
    setTimeout(() => {
      try { world.soundWhistle(); }
      catch (e) { console.error(e); toast(`The whistle jammed: ${(e as Error).message}`, "bad"); }
      save();
      justSounded = !reduce;
      sounding = false;
      go("goals");
      if (reduce) toast(world.ctx.when());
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
      if (sys) { e.preventDefault(); go(sys.id); }
    } else if (e.key === "w" || e.key === "W") {
      if (own || e.repeat) return;
      e.preventDefault();
      sound();
    }
  });
  window.addEventListener("hashchange", () => {
    const [id, s] = location.hash.replace(/^#/, "").split("/");
    if (!id || !world.systems.some((x) => x.id === id)) return;
    if (id === current && s === sub && !kitMode) return;
    go(id, s);
  });

  const world: World = new World(load(), { go, redraw: () => { save(); draw(); }, save });
  world.use(SYSTEMS);
  for (let i = 0, n = Number(params.get("skip")) || 0; i < n; i++) world.soundWhistle();
  const fromHash = location.hash.replace(/^#/, "").split("/");
  if (fromHash[0] && world.systems.some((s) => s.id === fromHash[0])) { current = fromHash[0]; sub = fromHash[1]; }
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
