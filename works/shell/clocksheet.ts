/**
 * The clock's sheet: how the whistle is sounded in this town, and moving time on. Browser only. OWNED BY THE SHELL.
 * The rules are in clock.ts; the shell (index.ts) owns the timer, the move itself and the chit that follows it, and
 * hands this sheet what it needs through `ClockDesk`.
 */
import { SHIFTS_PER_DAY, WEEKS_PER_ERA, type Clockwork, type StandIn } from "../core/types";
import { DAYS, WHISTLES, type World } from "../core/world";
import { button, h, modal, row } from "../ui/kit";
import { PACES, STAND_IN_LINES, clockwork, dueFor, nextHour, shiftName, targets, toMatch, toShift, waitText } from "./clock";

export interface ClockDesk {
  /** Change how the whistle is sounded. */
  setClock(cw: Clockwork): void;
  /**
   * Sound `n` whistles with the house worked as `as` says. `progress` is called as it goes; the returned function stops
   * it at the next whistle. When it is over the shell closes the sheet and puts the chit up.
   */
  move(n: number, as: StandIn, progress: (done: number, of: number) => void, over: () => void): () => void;
  /** What "Put it back" would restore ("Week 2, Tuesday 14.00"), or null when nothing is kept. */
  kept(): string | null;
  putBack(): void;
}

/** What the house does during a move: remembered while the page is open. */
let standIn: StandIn = "lamp";

export function clockSheet(world: World, desk: ClockDesk): void {
  const body = h("div.sheet-text.clock-sheet");
  let stop: (() => void) | undefined;
  const close = modal("The clock", body, { onclose: () => stop?.() });

  const radio = (name: string, on: boolean, pick: () => void, head: string, rest: string, extra?: Node | null) => {
    const input = h("input", { type: "radio", name, checked: on, onchange: pick }) as HTMLInputElement;
    return h("label.clock-choice", input, h("span", h("strong", head), " ", rest, extra ? [" ", extra] : null));
  };

  const draw = () => {
    const st = world.state, cw = clockwork(st), now = Date.now();
    const set = (mode: Clockwork["mode"], minutes = cw.minutes) => { desk.setClock({ mode, minutes, due: null }); draw(); };
    const pace = h("select", { "aria-label": "Minutes between whistles", onchange: () => set("pace", Number(pace.value)) },
      PACES.map((m) => h("option", { value: String(m), selected: m === cw.minutes }, String(m)))) as HTMLSelectElement;

    // What is owed next, in a line; under the real clock, why it may be a long wait and the way round it.
    let status: (Node | string | null)[] = ["Nothing moves until you press the whistle."];
    if (cw.mode !== "hand") {
      const due = cw.due ?? dueFor(st, cw, now) ?? now;
      status = [`The next whistle is ${shiftName(st.clock.shift + 1)}. It sounds in ${waitText(Math.max(0, due - now))}.`];
      const k = cw.mode === "real" ? toMatch(st, now) : 0;
      if (k > 0) {
        status.push(` The town's clock is ${k === 1 ? "one whistle" : "two whistles"} behind yours, so it waits for its own ${String(nextHour(st)).padStart(2, "0")}.00. `,
          button(`Move the town on ${k} to match`, () => go(k, "Matching the clock")));
      }
    }

    const go = (n: number, _why: string) => {
      if (!(n > 0)) return;
      const line = h("p.clock-progress", { role: "status" }, `Sounding 0 of ${n}.`);
      body.replaceChildren(h("h4", "Moving time on"), line, row(button("Stop at the next whistle", () => stop?.(), { tone: "warn" })));
      stop = desk.move(Math.round(n), standIn, (done, of) => { line.textContent = `Sounding ${done} of ${of}. ${shiftName(world.state.clock.shift)}.`; }, () => { stop = undefined; close(); });
    };

    const count = h("input", { type: "number", min: "1", max: "2000", step: "1", value: "12", style: { width: "8ch" }, "aria-label": "Whistles" }) as HTMLInputElement;
    const week = h("select", { "aria-label": "Week" }, Array.from({ length: WEEKS_PER_ERA }, (_, i) => h("option", { value: String(i + 1), selected: i + 1 === Math.min(WEEKS_PER_ERA, world.ctx.week() + 1) }, `Week ${i + 1}`))) as HTMLSelectElement;
    const day = h("select", { "aria-label": "Day" }, DAYS.map((d, i) => h("option", { value: String(i) }, d))) as HTMLSelectElement;
    const wh = h("select", { "aria-label": "Whistle" }, WHISTLES.map((w, i) => h("option", { value: String(i) }, w))) as HTMLSelectElement;
    const named = () => toShift(st, Number(week.value), Number(day.value), Number(wh.value));
    const namedNote = h("span.muted");
    const noteNamed = () => { namedNote.textContent = `${named()} whistles. A time already gone is taken as next era's.`; };
    for (const s of [week, day, wh]) s.addEventListener("change", noteNamed);
    noteNamed();

    const all = targets(st), corners = all.filter((t) => !t.id.startsWith("fx:")), fights = all.filter((t) => t.id.startsWith("fx:"));
    const kept = desk.kept();

    body.replaceChildren(h("div.clock-body",
      h("p.note", "A tool of the prototype, not of the works. It is here so that one person can play a town alone and reach any day of it."),
      h("h4", "How the whistle sounds"),
      h("div.clock-choices", { role: "radiogroup", "aria-label": "How the whistle sounds" },
        radio("clock-mode", cw.mode === "hand", () => set("hand"), "By hand.", "Nothing moves until you press."),
        radio("clock-mode", cw.mode === "pace", () => set("pace"), "On a timer.", "Every", h("span.clock-inline", pace, " minutes while this page is open. The clock stands while it is shut.")),
        radio("clock-mode", cw.mode === "real", () => set("real"), "By the real clock.", "At 06.00, 14.00 and 22.00 by your own clock. Whistles that fall while the page is shut are sounded when you come back, with your house standing empty."),
      ),
      h("p.clock-status", { role: "status" }, ...status),
      h("p.muted", "The whistle button and W work whichever is chosen. A whistle that sounds by itself waits while a fight, a visit's turn or a sheet is open."),

      h("h4", "Move time on"),
      h("p", "Every whistle on the way is settled in full, as if it had been sounded. While it runs, your house:"),
      h("div.clock-choices", { role: "radiogroup", "aria-label": "What your house does meanwhile" },
        (["away", "lamp", "sheet"] as StandIn[]).map((k) => radio("clock-standin", standIn === k, () => { standIn = k; }, STAND_IN_LINES[k][0], STAND_IN_LINES[k][1]))),
      h("div.clock-targets", corners.map((t) => button(`${t.label} (${t.n})`, () => go(t.n, t.label), t.id === "one" ? {} : { title: `${t.n} whistles` }))),
      row(h("label", count, "whistles"), button("Go", () => go(Math.max(1, Math.min(2000, Math.floor(Number(count.value)) || 0)), "A count"), { tone: "go" })),
      row(h("label", "To", week, day, wh), button("Go", () => go(named(), "A named whistle"), { tone: "go" }), namedNote),
      fights.length ? [
        h("h4", "To a fight on the calendar"),
        h("div.clock-targets", fights.map((t) => button(`${t.label} (${t.n})${t.yours ? ", your crew's" : ""}`, () => go(t.n, t.label)))),
        h("p.muted", "It lands on the whistle the fight is fought at. Entries are sealed three whistles before a hearing."),
      ] : null,

      h("h4", "Put it back"),
      kept
        ? [h("p", `The town as it stood at ${kept}, before the last move, is kept until this page is shut.`), row(button("Put it back", () => desk.putBack(), { tone: "warn" }))]
        : h("p.muted", "Nothing is kept yet. Before each move the town is copied, and can be put back as it stood."),
      h("p.muted", `In the address: skip=${SHIFTS_PER_DAY * 7} or skip=1w moves on at load (2d, 1e and 1w3d are read too), as=away, lamp or sheet says what the house does, and clock=hand, real or a number of minutes sets the whistle.`),
    ));
  };
  draw();
}
