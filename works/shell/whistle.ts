/**
 * The whistle moment. Before a shift is run the shell takes a snapshot of what the strip shows; after it, a ticket
 * comes out of the strip with what changed for the resident, in plain figures, and the cells that moved are lit for a
 * moment. The ticket never takes focus or blocks the page: it is read out once to a screen reader, it waits while the
 * pointer or focus is on it, and it goes by itself. OWNED BY THE SHELL.
 */
import { SHIFTS_PER_ERA, type Notice, type WorldState } from "../core/types";
import type { World } from "../core/world";
import { button, fmt, h } from "../ui/kit";

export interface Snapshot {
  era: number; shift: number;
  charge: number; chargePerShift: number; credits: number; brass: number; tape: number; crates: number;
  articles: number; kit: number; tickets: number;
  lastNotice: Notice | undefined; registerLen: number;
  badges: Record<string, string | undefined>;
}

const crates = (st: WorldState) => Object.values(st.player.store ?? {}).reduce((a, n) => a + (Number(n) || 0), 0);

export function snapshot(world: World, badges: Record<string, string | undefined>): Snapshot {
  const st = world.state, p = st.player;
  return {
    era: st.clock.era, shift: st.clock.shift,
    charge: p.charge, chargePerShift: p.chargePerShift, credits: p.credits, brass: p.brass, tape: p.punchTape, crates: crates(st),
    articles: p.articles?.length ?? 0, kit: p.kit?.length ?? 0, tickets: p.tickets?.length ?? 0,
    lastNotice: st.notices[st.notices.length - 1], registerLen: st.register.length,
    badges,
  };
}

/** Notices posted since the snapshot, found by the last one it saw (the list is pruned from the front). */
function newNotices(st: WorldState, before: Snapshot): Notice[] {
  const at = before.lastNotice ? st.notices.lastIndexOf(before.lastNotice) : -1;
  if (at >= 0) return st.notices.slice(at + 1);
  return st.notices.filter((n) => n.shift === st.clock.shift || (st.clock.shift === 0 && n.shift >= SHIFTS_PER_ERA - 1));
}

/**
 * What the resident's posting did at the whistle just sounded, in the Shift Report's own words (the YOURS line goals
 * writes from the posting as settled), or null when there was no posting or no report for this whistle.
 */
export function postingLine(st: WorldState): string | null {
  const g = (st.places as Record<string, unknown>).goals as { reports?: { era: number; shift: number; yours?: string }[] } | undefined;
  const rep = g?.reports?.[g.reports.length - 1];
  if (!rep || rep.era !== st.clock.era || rep.shift !== st.clock.shift || !rep.yours) return null;
  return rep.yours;
}

/** What changed, as label and text rows, plus which strip cells moved. */
export function changes(world: World, before: Snapshot): { rows: [string, string][]; lit: string[]; quiet: boolean } {
  const st = world.state, p = st.player;
  const rows: [string, string][] = [], lit: string[] = [];
  const audited = st.clock.era !== before.era;
  if (audited) rows.push(["Audit", `Era ${before.era} is closed. Credits are back to ${fmt.credits(p.credits)} and the store is empty.`]);

  const gained = p.charge - before.charge, spilled = Math.max(0, before.chargePerShift - gained);
  // Charge is spent in person; the ticket says where the bank stands and never counts what went over it, which was a
  // prompt to press something (visit.md).
  rows.push(["Charge", spilled === 0
    ? `${before.charge} to ${p.charge}, ${gained} in.`
    : gained <= 0
      ? `${p.charge}. The bank is full.`
      : `${before.charge} to ${p.charge}. The bank is full.`]);
  if (gained) lit.push("charge");

  let moved = 0;
  const figure = (key: string, label: string, b: number, a: number, show: (n: number) => string = String) => {
    if (a === b) return;
    moved++;
    lit.push(key);
    if (audited && key !== "brass" && key !== "tape") return;
    const d = a - b;
    rows.push([label, `${show(b)} to ${show(a)}, ${d > 0 ? `${show(d)} in` : `${show(-d)} out`}.`]);
  };
  figure("credits", "Credits", before.credits, p.credits, fmt.credits);
  figure("brass", "Brass", before.brass, p.brass);
  figure("tape", "Tape", before.tape, p.punchTape);
  figure("store", "Store", before.crates, crates(st), (n) => `${n} crate${n === 1 ? "" : "s"}`);
  const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
  // What the posting did, as the Shift Report's YOURS line says it, at the head of the chit (R7: the first chit after a
  // carry to a bin said "2 articles carried home", which was a waybill put on the mantelpiece and nothing carried).
  const did = postingLine(st);
  if (did) rows.splice(audited ? 1 : 0, 0, ["Posting", did]);
  // Articles are named, and said to be where they went: on the mantelpiece. Kit and tickets are counted.
  const newArticles = (p.articles ?? []).slice(before.articles);
  if (newArticles.length) {
    moved++;
    const names = newArticles.slice(0, 2).map((a) => a.name);
    rows.push(["Articles", `${names.join("; ")}${newArticles.length > 2 ? `; and ${newArticles.length - 2} more` : ""}. Yours to keep.`]);
  }
  const more: string[] = [];
  if ((p.kit?.length ?? 0) > before.kit) more.push(`${count(p.kit.length - before.kit, "piece", "pieces")} of kit`);
  if ((p.tickets?.length ?? 0) > before.tickets) more.push(`${count(p.tickets.length - before.tickets, "ticket", "tickets")} struck`);
  if (more.length) { moved++; rows.push(["Yours", `${more.join(", ")}.`]); }

  const name = p.name || "you";
  const yours = st.register.slice(audited ? 0 : before.registerLen).filter((e) => e.shift === st.clock.shift && (e.who === name || e.who === "you"));
  for (const e of yours.slice(0, 2)) { moved++; rows.push(["Register", `${e.what}${e.rank ? `, ${["first", "second", "third"][e.rank - 1]} in the town` : ""}.`]); }

  const posted = newNotices(st, before);
  const me = new RegExp(`(^|[^a-z])(you|${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})([^a-z]|$)`, "i");
  const naming = posted.filter((n) => me.test(n.text) || n.cause === name).length;
  rows.push(["Posted", posted.length
    ? `${count(posted.length, "notice", "notices")}${naming ? `, ${naming} naming you` : ""}. The Shift Report has them.`
    : "Nothing posted. The Shift Report is quiet."]);
  return { rows, lit, quiet: moved === 0 && !audited };
}

let dismiss: (() => void) | undefined;
/** Put the chit away if one is up (Esc with no sheet open). True when there was one. */
export function putTicketAway(): boolean {
  if (!dismiss || !document.getElementById("shift-ticket")) return false;
  dismiss();
  return true;
}

/** Put the ticket up: just under the strip on a wide screen, above the bar of tabs on a phone (the CSS decides). */
export function showTicket(when: string, rows: [string, string][], quiet: boolean, onGone?: () => void, opts: { tag?: string; stay?: boolean } = {}): void {
  dismiss?.();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let left = 7000 + 700 * rows.length;
  let held = false, gone = false;
  const close = () => {
    if (gone) return;
    gone = true;
    clearInterval(timer);
    onGone?.();
    if (reduce) { el.remove(); return; }
    el.classList.add("going");
    setTimeout(() => el.remove(), 260);
  };
  const el = h("section", { id: "shift-ticket", role: "status", "aria-label": "The shift that passed" },
    h("div.st-head", h("span.st-tag", opts.tag ?? "Whistle"), h("span.st-when", when), button("Put it away", close, { title: "Put the chit away" })),
    quiet ? h("p.st-quiet", "Nothing changed for you this shift.") : null,
    h("dl.st-rows", rows.map(([k, v]) => [h("dt", k), h("dd", v)])),
    h("div.st-fuse", { "aria-hidden": "true" }, h("span.st-fuse-fill")),
  );
  const fill = el.querySelector<HTMLElement>(".st-fuse-fill")!;
  const total = left;
  const timer = setInterval(() => {
    // A chit for time moved on (many whistles at once) stays until it is put away.
    if (held || document.hidden || opts.stay) return;
    left -= 100;
    fill.style.width = `${Math.max(0, (100 * left) / total)}%`;
    if (left <= 0) close();
  }, 100);
  el.addEventListener("pointerenter", () => { held = true; });
  el.addEventListener("pointerleave", () => { held = false; });
  el.addEventListener("focusin", () => { held = true; });
  el.addEventListener("focusout", () => { held = false; });
  document.getElementById("shift-ticket")?.remove();
  const below = document.getElementById("strip")?.getBoundingClientRect().bottom ?? 0;
  el.style.setProperty("--ticket-top", `${Math.max(8, Math.round(below) + 10)}px`);
  document.body.append(el);
  dismiss = close;
}
