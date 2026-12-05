/**
 * The places' marks for the tabs: small line drawings in the manner of a works' signage, one per place, drawn on a
 * 24-unit square in the current colour. A place with no mark of its own gets its key number in a box. OWNED BY THE SHELL.
 */
const P: Record<string, string> = {
  // the docket: a slip with a perforated head and three lines
  goals: `<path d="M6 3.5h12v17H6z"/><path d="M6 6.5h12" stroke-dasharray="1.6 1.4"/><path d="M8.5 10h7M8.5 13h7M8.5 16h4.5"/>`,
  // the yard: a machine on its wheels with a saw arm
  lines: `<path d="M4.5 9.5h11v7h-11z"/><circle cx="7.5" cy="18.5" r="1.8"/><circle cx="12.5" cy="18.5" r="1.8"/><path d="M15.5 12h3"/><circle cx="20" cy="12" r="2.2"/><path d="M8 9.5V7h4v2.5"/>`,
  // trade: a crate, battened
  trade: `<path d="M4 7h16v13H4z"/><path d="M4 7l16 13M20 7L4 20"/><path d="M7 4h10v3H7z"/>`,
  // the town: a terrace of three roofs
  town: `<path d="M3 20V11l4-4 4 4v9M11 20v-7l4-4 4 4v7M3 20h18"/><path d="M6 20v-3h2v3M14 20v-3h2v3"/>`,
  // the Deep: the shaft and the cage going down past the levels
  deep: `<path d="M7 3v18M17 3v18"/><path d="M3 8h4M17 8h4M3 14h4M17 14h4"/><path d="M9.5 9h5v5h-5z"/><path d="M12 3v6M12 16v4M10.3 18.5L12 20.5l1.7-2"/>`,
  // the Offices: a filing cabinet of three drawers
  offices: `<path d="M5.5 3h13v18h-13z"/><path d="M5.5 9h13M5.5 15h13"/><path d="M10.5 6h3M10.5 12h3M10.5 18h3"/>`,
  // the Tote: the bell
  tote: `<path d="M6 16.5c1-1.2 1.2-3 1.2-5.2a4.8 4.8 0 0 1 9.6 0c0 2.2.2 4 1.2 5.2z"/><path d="M4.5 16.5h15"/><path d="M10.4 19a1.7 1.7 0 0 0 3.2 0"/><path d="M12 4.2V6"/>`,
  // the State of the Works: a pressure gauge
  knockon: `<path d="M4 16a8 8 0 0 1 16 0"/><path d="M4 16h16"/><path d="M12 16l4.2-5"/><path d="M6.4 11.6l1.3 1M12 8v1.6M17.6 11.6l-1.3 1"/>`,
  // the ticket office: a ticket with a punched hole
  progress: `<path d="M3.5 7h17v3a2 2 0 0 0 0 4v3h-17v-3a2 2 0 0 0 0-4z"/><path d="M9 7v10" stroke-dasharray="1.5 1.5"/><circle cx="14.5" cy="12" r="1.6"/>`,
};

/** The mark for a place, as an SVG string: decorative, hidden from screen readers by the caller. */
export function navIcon(id: string, key: number): string {
  const body = P[id] ?? `<path d="M4.5 4.5h15v15h-15z"/><text x="12" y="16.3" text-anchor="middle" font-size="10" font-family="monospace" stroke="none" fill="currentColor">${key}</text>`;
  return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** A short name for a place, for a narrow tab: the Company's own shorthand where there is one. */
const SHORT: Record<string, string> = {
  goals: "Docket", lines: "Yard", trade: "Trade", town: "Town", deep: "Deep", offices: "Offices", tote: "Tote", knockon: "State", progress: "Tickets",
};
export function shortName(id: string, title: string): string {
  return SHORT[id] ?? (title.replace(/^the\s+/i, "").split(/\s+/)[0] || title);
}
