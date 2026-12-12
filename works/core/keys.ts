/**
 * Shared names: events, world modifiers and counted deeds. OWNED BY THE COORDINATOR.
 * A place emits the events it owns and reads the modifiers that concern it. Knock-on effects subscribe and set modifiers.
 * Unknown keys are legal (they are strings); these are the ones other systems rely on.
 */

/** Events. Payload shapes are in the comments. `who` is a resident id ("you" for the player). */
export const EV = {
  /** {shift} after every system's onWhistle has run. */
  whistle: "whistle",
  /** {week} at Monday's first whistle, before systems run. */
  monday: "monday",
  /** {era} when the Audit closes an era. */
  audit: "audit",

  /** {lineId, crewId, fromCrewId|null, who} a line changed hands at a hearing. */
  lineTaken: "lines.taken",
  /** {lineId, winner, loser, seed, who, classLetter?} any hearing settled (winner/loser are fighter names). */
  hearing: "lines.hearing",
  /** {lineId, who, crewId} a claim filed on a line (the Tote opens a market on it). */
  lineFiled: "lines.filed",
  /** {who, slipId, stake} a slip confirmed at the Tote. */
  totePlaced: "tote.placed",
  /** {who} a resident took part in a town meeting. */
  townMeeting: "town.meeting",
  /** {lineId, good, crates} a held line produced. */
  lineOutput: "lines.output",

  /** {who, good, crates, credits, road} a hold carried on a posting and settled at its whistle (the name is the old game's "run sold"). */
  runSold: "trade.sold",
  /** {who, wantId, crewId} a want was filled. */
  wantFilled: "trade.wantFilled",
  /** {week} the Monday schedule of rates was posted. */
  rates: "trade.rates",

  /** {who, crates, schemeId} crates placed on the wall. */
  placed: "town.placed",
  /** {schemeId, name} a scheme topped out. */
  toppedOut: "town.toppedOut",
  /** {what, who} a founding passed at a town meeting ("clerk", "treasurer", "marshal", "mayoralty", "school", "relief", "memorial", ...). */
  founded: "town.founded",
  /** {full: boolean} the goods train left. */
  train: "town.train",

  /** {who, level} a level's inset switch thrown (first time for that resident this era). */
  inset: "deep.inset",
  /** {who, horizon} a resident went below a horizon for the first time. */
  horizon: "deep.horizon",
  /** {who, level, name} a pit official beaten. */
  official: "deep.official",
  /** {who, horizon, name} a horizon's boss beaten. */
  boss: "deep.boss",
  /** {who, name, classLetter, crewId} a named stray met and escaped: it is now woken. */
  strayWoken: "deep.strayWoken",
  /** {who, name} a woken stray cleared. */
  strayCleared: "deep.strayCleared",
  /** {who, id} an old hand's job closed. */
  oldHand: "deep.oldHand",
  /** {who, main, setting} a main thrown by hand (main: "conveyor" | "pumps" | "dampers" | "shutters"). */
  mainThrown: "deep.mainThrown",

  /** {who, dept} a department's strongroom opened. */
  strongroom: "offices.strongroom",
  /** {who, kind, target} a memo stamped ("retiming" | "stocktake" | "survey" | "worksOrder" | "mainsOrder"). */
  memo: "offices.memo",
  /** {who, pay, charge, shownOut} a visit ended. */
  visit: "offices.visit",

  /** {who, stake, returned} a bet settled. */
  bet: "tote.settled",

  /** {main, setting, cause} a main's setting changed (set by knock-on). */
  mainSet: "knockon.mainSet",
  /** {deed, n, share} a town count crossed a threshold. */
  countCrossed: "knockon.count",

  /** {era, marchFrom, held} the Audit is posted (Monday of week 7, or week 6 by resolution). Emitted by `audit`. */
  auditPosted: "audit.posted",
  /** {lineId, crewId, shift, classLetter, fixtureId} the Company filed an Audit claim on a held line (a fixture by "audit"). */
  auditClaim: "audit.claim",
  /** {lineId, crewId, held: boolean, who, classLetter} an Audit claim was heard; `who` owns the keeper that stood. */
  auditHeard: "audit.heard",
  /** {era, id, name, votes, of} the town's resolution for the next era passed at the gates ("saturday" | "notice" | "train"). */
  resolved: "audit.resolved",

  /**
   * An ask slip to a named resident (neighbours.md, "Ask, by name"). Any system may post one; `goals` keeps the slips,
   * shows them, enforces the limits (two sent at a time, one open to any one neighbour, shut doors) and lapses them.
   * {id, from, to, kind, text, until, ref?} where kind is "stand" | "crates" | "signature" | "cage" | "card" | "bout",
   * `until` is the absolute whistle it lapses at (six whistles by default; a stand ask lasts until the docket closes),
   * and `ref` is what it is about (a fixture id for "stand").
   */
  ask: "goals.ask",
  /** {id, from, to, kind, ref, answer} an ask was answered ("done"), left ("left") or lapsed ("lapsed"). Emitted by `goals`. */
  answered: "goals.answered",
  /** {id, who, kind, ref, from?} a resident pressed to answer a slip: the owning place does the thing (e.g. the yard puts the machine in for "stand"). Emitted by `goals`. */
  answer: "goals.answer",
  /**
   * {id, kind, from, to, asker, answerer} what an answered slip did, in the thing's own terms (keeper three, ruling R2).
   * Emitted by the place that did the thing, when it took effect (at once, or at the booked whistle). `asker` is one
   * sentence for the asker's next Shift Report under YOURS ("pim signed second at the Registry. The safe opened: 3 tape."),
   * `answerer` one for the answerer's ("You signed second for mara at the Registry."). `goals` prints them. A slip let
   * lapse prints only that it lapsed.
   */
  slipDone: "goals.slipDone",
  /** {who, id} a resident pinned a want (see Want in types.ts); any place's PIN button emits it, `goals` keeps it. id "" unpins. */
  pin: "goals.pin",
  /** {who, id} a want was met (a room bought, a ticket struck, a share placed, a course closed). Emitted by the place that met it; `goals` counts it when it was pinned. */
  wantMet: "goals.wantMet",

  /** {who, ticket, trade, rung, name, eased} a ticket was struck: its holder passed the practical. Emitted by `progress`. */
  ticket: "progress.ticket",
  /** {order, text, charge} a standing order ran at the whistle from one of the player's tape readers. Emitted by `progress`. */
  orderRan: "progress.order",
} as const;

/**
 * World modifiers. Read with ctx.mod(key, fallback). Multiplicative keys default to 1, additive ones to 0.
 * Set by knock-on effects unless noted.
 */
export const MOD = {
  /** x Company lines' output (conveyor: to the lines 2, to the gate 0.5). */
  companyOutput: "lines.companyOutput",
  /** + classes added to Company gangs' posted class (conveyor to the gate: -1; an official beaten: -1 for three shifts). */
  gangClass: "lines.gangClass",
  /** x every line's output (shutters open 1.25). */
  lineOutput: "lines.output",
  /** x brine wells' coolant output (pumps on the wells 2, on the levels 0.5). */
  wellsOutput: "trade.wellsOutput",
  /** x glass and steel (lenses, tool steel) lines' output (dampers on the town 0.67). */
  glassSteelOutput: "trade.glassSteelOutput",
  /** 1 when a second export order runs on Tuesdays (pumps on the levels). */
  secondExport: "town.secondExport",
  /** x crates a scheme's fit-out row needs (dampers on the town 0.75). */
  fitOut: "town.fitOut",
  /** 1 when a Stores hatch in town sells winder's checks and Stores issue kit (conveyor to the gate). */
  storesHatch: "town.storesHatch",
  /** 1 when the basement of the Offices is dry and open (pumps on the levels). */
  basementDry: "offices.basementDry",
  /** + lamp spots in the Offices and the Deep (dampers on the town, the lamp room hatch). */
  lamp: "lamp.bonus",
  /** x how often Offices machines leave their rounds (shutters open 2). */
  machinesRough: "offices.rough",
  /** 1 when Lost Property is full (conveyor to the gate). */
  lostProperty: "offices.lostProperty",
  /** + classes added to every inhabitant of the Deep (shutters open +1; a level given up -1 via "deep.class.L<level>"). */
  deepClass: "deep.class",
  /** x what caches in the Old Stores hold (conveyor: lines 1, gate 0.5). */
  cache: "deep.cache",
  /** 1 when levels 4 to 6 are at low tide all week (pumps on the levels). */
  lowTide: "deep.lowTide",
  /** 1 when every stray walks (shutters open). */
  straysWalk: "deep.straysWalk",
  /** Level the cage rides to free of charge for three shifts ("deep.freeCage" value = level). */
  freeCage: "deep.freeCage",
  /** Set by the Tram Shed (0.8) and the Mayor's fares (0.9). Nothing reads it: a posting costs no charge, so fares move nothing. */
  tram: "trade.tram",
  /** 1 while the Company is up from the gate (weeks 7 and 8). Set by `audit`. The town should stop schemes and open the monument course on it. */
  auditMarch: "audit.march",
  /** 1 on Saturdays of an era whose resolution is a fourth whistle (set by `audit` for the day). Places that pay simulated residents by the whistle may read it. */
  fourthWhistle: "audit.fourthWhistle",
} as const;

/** Deeds counted for the town (ctx.count). Suffix with a level, horizon or department. */
export const DEED = {
  inset: (level: number) => `inset.${level}`,
  official: (level: number) => `official.${level}`,
  boss: (horizon: number) => `boss.${horizon}`,
  strongroom: (dept: string) => `strongroom.${dept}`,
} as const;

/**
 * A line of the log that says what is booked or asked (a machine entered for a hearing, a box struck off for it, a
 * claim filed and not yet heard, a hearing re-timed, an ask) is not a deed done. Nor is anything the Tote posts: a bet,
 * won or lost, is nobody's deed. No stamp goes on either and no brass plate is cast for one (fix5; fixer3). Nor is a
 * neighbour taking their own machine to the bench: a refit is their own business, done for nobody.
 */
export const NOT_A_DEED = /\btook [^.]* to the bench\b|\bis entered at Line\b|\bstruck off the sheet\b|\bfiled? a claim\b|\bfiles a claim\b|\bclaim on Line [\w-]+ .*\bheard (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|\bis re-timed\b|\bis asked to\b|\bare asked to\b|\bhearing at \d\d\.\d\d\b/i;
/** Whether a notice (by the place that posted it and its text) is a deed a stamp or a plate may go on. */
export const deedNotice = (place: string | undefined, text: string | undefined): boolean => place !== "tote" && !NOT_A_DEED.test(text ?? "");

export type MainId = "conveyor" | "pumps" | "dampers" | "shutters";

/**
 * Flags published by `progress` (the ticket book) in `state.flags`, for a place that fits a ticket's privilege.
 * A place reads one with a single line and imports nothing: `if (ctx.state.flags["ticket.fitter.2"]) ...`.
 */
export const TICKET = {
  /** true while the player holds the ticket and carries its trade on the book this shift: "ticket.fitter.2". */
  flag: (ticketId: string) => `ticket.${ticketId}`,
  /** true while a standing order is loaded in a tape reader and its ticket is held: "order.foreman.town.2". */
  order: (orderId: string) => `order.${orderId}`,
  /** A loaded order's setting, as the player set it: "order.foreman.town.2.good" = "plate". */
  setting: (orderId: string, name: string) => `order.${orderId}.${name}`,
} as const;
