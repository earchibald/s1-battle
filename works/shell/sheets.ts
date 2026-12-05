/**
 * The shell's own sheets: how this works, new game, export and import of the save. Browser only. OWNED BY THE SHELL AGENT.
 */
import { DAYS, SAVE_KEY, WHISTLES, newWorld, type World } from "../core/world";
import { SHIFTS_PER_DAY, SHIFTS_PER_WEEK, WEEKS_PER_ERA, type WorldState } from "../core/types";
import { button, h, modal, row, toast } from "../ui/kit";

/** A save is usable if it has the bones every system relies on. */
export function looksLikeSave(x: unknown): x is WorldState {
  const s = x as WorldState | null;
  return !!s && typeof s === "object"
    && !!s.clock && typeof s.clock.shift === "number" && typeof s.clock.era === "number"
    && !!s.player && typeof s.player.charge === "number" && typeof s.player.credits === "number"
    && Array.isArray(s.residents) && Array.isArray(s.crews) && Array.isArray(s.lines)
    && Array.isArray(s.notices) && !!s.places && typeof s.places === "object" && !!s.town;
}

/** Leave the URL's test parameters behind and open the saved game at the docket. */
function reopen(): void {
  if (location.search) { location.assign(`${location.pathname}#goals`); return; }
  location.hash = "goals";
  location.reload();
}

export function howThisWorks(world: World): void {
  const st = world.state, p = st.player;
  const others = st.residents.length - 1;
  modal("How this works", h("div.sheet-text",
    h("h4", "The clock"),
    h("p", `Nothing moves until you sound the whistle. Each press is one shift. There are ${SHIFTS_PER_DAY} whistles a day, at ${WHISTLES.slice(0, -1).join(", ")} and ${WHISTLES[WHISTLES.length - 1]}, ${DAYS.length} days to a week and ${WEEKS_PER_ERA} weeks to an era, so an era is ${SHIFTS_PER_WEEK * WEEKS_PER_ERA} shifts. The lamps on the strip show the day's three shifts and the pips show the week. When the eighth week ends the Audit closes the era and takes back everything inside the gates. The town is outside the fence and keeps what it built.`),
    h("h4", "Charge"),
    h("p", `Most work in a place costs charge, and each place posts its price. ${p.chargePerShift} arrives at each whistle and the bank holds ${p.chargeMax}, a day's worth. Whatever would go over the bank at the whistle is lost, so spend it before you sound. Nothing is taken while you are away. The clock stops and the bank keeps what is in it.`),
    h("h4", "The other residents"),
    h("p", `${st.town.name} has ${st.residents.length} residents in ${st.crews.length} crews. In this prototype the other ${others} are simulated. At each whistle they haul, build, go down, file claims and back fights according to their habits, and the Shift Report names them. They write only on printed forms and with the three stamps: NOTED, OBLIGED and COMMENDED.`),
    h("h4", "The docket"),
    h("p", "After every whistle you are shown the docket: what happened while you were on shift, and what you could aim at next. Each line states its pay and its charge."),
    h("h4", "Keys"),
    h("p", h("span.kbd", "1"), " to ", h("span.kbd", "8"), " open the places in the order of the tabs. ", h("span.kbd", "W"), " sounds the whistle. ", h("span.kbd", "Esc"), " closes a sheet like this one."),
    h("p.note", "Prototype. Nothing here is for sale. The town is saved in this browser only."),
  ));
}

export function newGameSheet(world: World): void {
  const seedInput = h("input", { type: "number", min: "1", step: "1", value: String(1000 + Math.floor(Math.random() * 9000)), "aria-label": "Seed for the new town", style: { width: "9ch" } }) as HTMLInputElement;
  const close = modal("Start a new town", h("div.sheet-text",
    h("p", `This clears the saved town in this browser: ${world.state.town.name}, ${world.ctx.when()}, ${world.state.player.credits} cr. There is no undo. Export the save first if you want to keep it.`),
    row(h("label", "Seed", seedInput), h("span.muted", `this town is seed ${world.state.seed}`)),
    row(
      button("Start a new town", () => {
        const seed = Math.max(1, Math.floor(Number(seedInput.value)) || 1961);
        try { localStorage.setItem(SAVE_KEY, JSON.stringify(newWorld(seed))); } catch { toast("The new town could not be saved in this browser.", "bad"); return; }
        close();
        reopen();
      }, { tone: "warn" }),
      button("Keep this one", () => close()),
    ),
  ));
}

export function exportSheet(world: World): void {
  const text = JSON.stringify(world.state);
  const area = h("textarea", { rows: 10, readOnly: true, spellcheck: false, "aria-label": "Saved town as JSON" }, text) as HTMLTextAreaElement;
  const st = world.state;
  const file = `the-works-${st.town.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-seed${st.seed}-era${st.clock.era}-shift${st.clock.shift}.json`;
  modal("Export save", h("div.sheet-text",
    h("p", `${st.town.name}, ${world.ctx.when()}. ${Math.round(text.length / 1024)} KB of JSON. Keep it somewhere safe and paste it into Import save to carry on.`),
    area,
    row(
      button("Copy", () => {
        area.select();
        const done = () => toast("Copied.", "good");
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => { document.execCommand("copy"); done(); });
        else { document.execCommand("copy"); done(); }
      }, { tone: "go" }),
      button("Download", () => {
        const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
        const a = h("a", { href: url, download: file }) as HTMLAnchorElement;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }),
      h("span.muted", file),
    ),
  ));
  area.focus(); area.select();
}

export function importSheet(): void {
  const area = h("textarea", { rows: 10, spellcheck: false, placeholder: "Paste a saved town here", "aria-label": "Saved town to load" }) as HTMLTextAreaElement;
  const fault = h("p.warn-text", { role: "alert" });
  const close = modal("Import save", h("div.sheet-text",
    h("p", "Paste a save made with Export save. It replaces the town saved in this browser."),
    area,
    fault,
    row(
      button("Load this save", () => {
        let parsed: unknown;
        try { parsed = JSON.parse(area.value); } catch (e) { fault.textContent = `Not loaded. The text is not JSON: ${(e as Error).message}.`; return; }
        if (!looksLikeSave(parsed)) { fault.textContent = "Not loaded. This is JSON but not a saved town: the clock, your record or the residents are missing."; return; }
        try { localStorage.setItem(SAVE_KEY, JSON.stringify(parsed)); } catch { fault.textContent = "Not loaded. This browser refused to store it."; return; }
        close();
        reopen();
      }, { tone: "go" }),
      button("Leave it", () => close()),
    ),
  ));
  area.focus();
}
