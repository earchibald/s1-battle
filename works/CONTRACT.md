# The Works prototype: contract for everyone building a part

A browser prototype of the larger game in the design book. Client only, deterministic, one human player in a town of
simulated residents. The clock does not run by itself: the player sounds the whistle to advance one shift.

Run it: `http://localhost:5273/works.html` (a Vite dev server is already running on port 5273; do not start another and
do not stop it). `?fresh=1` ignores the saved game, `?seed=N` picks the town, `?skip=N` sounds the whistle N times on
load, and the hash picks the place and an optional sub-view: `works.html?fresh=1&skip=30#offices/demo`.

## Who owns what

You own ONE directory and nothing else. Do not edit any file outside it. If the contract is missing something you need,
work around it inside your directory and say so in your final report; the coordinator changes core files.

| Directory | System id | Owner |
|---|---|---|
| `works/core/`, `works/systems.ts`, `works/ui/kit.ts`, `works/CONTRACT.md`, `works/main.ts`, `works.html` | | coordinator |
| `works/engine/index.ts` (and new files in `works/engine/`, not `api.ts`) | | engine |
| `works/shell/`, `works/ui/works.css` | | shell |
| `works/places/lines/` | `lines` | the yard: your bot, lines, hearings |
| `works/places/trade/` | `trade` | runs, rates, docks and bins, wants, favours |
| `works/places/town/` | `town` | wall, schemes, train, chairs, meetings, house |
| `works/places/deep/` except `face/` and `crawl/` | `deep` | the descent |
| `works/places/deep/crawl/` | | the descent seen first-person (three.js view, automap, its word slots) |
| `works/places/deep/face/` | | a fight at a face with the operator |
| `works/art/`, `scripts/works-art/`, `public/works/art/`, `dev/works-art.*` | | art: plates, ramps, the hatch pass |
| `works/sound/`, `scripts/works-sound/`, `public/works/sound/`, `dev/works-soundboard.*` | | the sound kit |
| `works/places/offices/` | `offices` | the Offices at night |
| `works/places/tote/` | `tote` | betting |
| `works/systems/goals/` | `goals` | docket, ambition, Register, Shift Report, first-visit guide |
| `works/systems/knockon/` | `knockon` | mains, counts, strays, Head Office, State of the Works |

Never run `git` commands that change anything (no add, commit, checkout, stash, reset). The coordinator commits.

## The shape of a system

`works/core/types.ts` is the contract; read it first, then `works/core/keys.ts` (event names, modifier keys, counted
deeds) and `works/engine/api.ts` (fights). Your directory's `index.ts` exports one `System` under the name already
there. Keep the export name, `id`, and `nav`.

- `init(ctx)`: create your slice with `ctx.place("<id>", () => ({...}))`, subscribe with `ctx.on(...)`. No DOM.
- `mount(el, ctx, sub)`: draw your screen into `el` with `works/ui/kit.ts`. After any change to state call
  `ctx.redraw()` (it saves, then calls your `mount` again on an emptied `el`). Keep transient UI state (which tab, which
  modal step) in module variables, not in world state. Return a cleanup function if you start timers or animations.
- `onWhistle(ctx)`: one shift passes. Simulate what the other residents did in your place, pay out, post notices. No DOM.
- `docket(ctx)`: up to about six lines for the player's docket, each with what it pays and a `go` target.
- `badge(ctx)`: a short count beside your nav entry.

`ctx.docket()` returns every system's docket lines (tagged with `from`), and `ctx.systems()` lists the systems in play.
Do not call `ctx.docket()` from inside your own `docket()`.

Rules that keep the whole thing working:

1. **State is plain JSON.** No classes, Maps, Sets, functions, Dates or `undefined`-dependent logic in world state. It
   is saved to localStorage after every redraw and must load back. Keep your slice small (prune history lists to the
   last 40 or so entries).
2. **Deterministic.** Never `Math.random()` or `Date.now()` in game rules. Use `ctx.rng("yourid.tag")` and
   `ctx.seedFor("yourid.tag")`.
3. **Headless-safe.** `init`, `onWhistle`, `docket`, `badge` and every rule function must run under Node with no DOM
   (`npx tsx scripts/works-check.ts` runs a whole era and must stay green). Touch `document` and `window` only inside
   `mount` and what it calls. Keep rules in DOM-free modules (`rules.ts`, `model.ts`) and views in others.
4. **Robust to missing neighbours.** Other systems are being written at the same time. Read shared state defensively
   (`state.places.town` may be absent or a stub), never import another place's files, and talk to other systems only
   through `ctx` (events, modifiers, flags, counts, notices, the Register), `state.lines`, `state.fixtures`,
   `state.strays`, `state.player` and `state.town`.
5. **Typecheck your own files:** `npx tsc --noEmit -p tsconfig.json 2>&1 | grep "works/<your dir>"` must print nothing.
   Errors in other directories are other agents mid-edit; ignore them.
6. **Look at it.** Take screenshots while you work and read them:
   `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=5000 --window-size=1400,1000 --screenshot=/Users/earchibald/.claude/jobs/6d2e61c2/tmp/shots/<you>-1.png "http://localhost:5273/works.html?fresh=1&skip=5#<id>" 2>/dev/null`
   (one plain command per call; do not chain it with others). To show a state that needs clicks, honour a `sub` value
   such as `#offices/demo` that sets up and draws that state, or add `?skip=`.
   Write a headless test of your rules at `scripts/works-<id>-check.ts` (the one file you may add outside your directory)
   that plays your place through its main paths and asserts on the results.
7. Shell: run one simple command per Bash call. Commands that combine `cd`, heredocs, `&&` chains or pipes into
   interpreters are sometimes refused; write a script file and run it instead. Work from the repository root
   `/Users/earchibald/Code/s1-battle/.claude/worktrees/api-service`. Temp files go in
   `/Users/earchibald/.claude/jobs/6d2e61c2/tmp/<you>/`.

## Shared things and who writes them

- **Charge** is what a visit spends: 27 arrives each whistle, the bank holds 81. `ctx.spendCharge(n, why)` returns false
  if the player is short. Price actions so that a shift's charge buys one good piece of play in one place (a descent of
  a few faces, an Offices visit, three or four runs, a claim and a watch) and the player has to choose.
- **Credits** `ctx.addCredits / spendCredits`. **Goods** in crates in the player's store `ctx.addGoods / takeGoods`.
  **Brass** (`player.brass`, from the Deep) and **punch tape** (`player.punchTape`, from the Offices) are the two
  things progress is bought with. `player.articles` are things carried home; `player.kit` is operator gear.
- **`state.lines`** (12 lines in four districts). `lines` owns `holder`, `heldSince`, `gang` and hearings. `trade` owns
  production: each shift a held line makes crates for its holder (emit `EV.lineOutput`), applying `MOD.lineOutput`,
  `MOD.companyOutput` and the rest. A stray denned at a line (`state.strays[i].lineId`) takes half that line's output
  into its `hoard`; `trade` does that arithmetic.
- **`state.fixtures`**: fights on the calendar. `lines` posts every hearing at least three shifts ahead and fills
  `result` when it is fought in `onWhistle`. `tote` (which runs after `lines` in the same whistle) prices, takes bets
  and settles on `result`. Anyone may post a fixture.
- **`state.strays`**: `deep` pushes one when the player (or a simulated delver) meets a named stray and gets away from
  it, and emits `EV.strayWoken`. `knockon` walks it up one level a shift and dens it beside a line held by the waker's
  crew (or any held line). `lines` offers the fight to clear it and emits `EV.strayCleared`; `deep` may offer the same
  while it is still below.
- **Mains** (conveyor, pumps, dampers, shutters): `knockon` owns the weekly vote, the settings and the modifiers.
  `deep` lets the player throw a main by hand at levels 3, 6, 9, 12 and emits `EV.mainThrown`; `knockon` applies it for
  three shifts. `offices` can stamp a mains order (`EV.memo` with kind `mainsOrder`).
- **Counted deeds**: call `ctx.count(DEED.inset(3), who)` when a resident does a countable thing; the core emits
  `EV.countCrossed` at the first, a tenth and half of the town, and `knockon` turns those into effects.
- **The Register**: `ctx.enter("First to throw the inset on Level 3", name)` keeps the first three of each era.
- **Notices**: `ctx.notice(text, {cause, place, kind})`. Every effect another resident causes names them in `cause`.
  `kind: "hooter"` shows on the top strip. `goals` shows the Shift Report from `state.notices`.
- **Residents** (`state.residents`, 24 with the player; five crews, the player's is `crew0`) each have a `habit`. In
  your `onWhistle`, have the residents whose habit fits your place do things, a few a shift, by name, so the town moves
  without the player. Keep it cheap: no more than a handful of engine fights per whistle across your place (use
  `engine.winChance` and a die roll for background fights; run real fights only for posted fixtures).

## Fights

`ctx.engine` (see `works/engine/api.ts`): `stock(kind)`, `company(kind, grade)`, `runFight(fighters, seed)`,
`winChance(a, b)`, `mountReplay(el, fighters, seed)`. Company classes run A (weakest) to I. A stock 60-point bot on its
rule tree beats Class A about nine times in ten and Class F about half the time. The implementation may still be the
stub when you start; code against the interface.

## Voice

All text the player reads is in the Company's voice: plain, dry, British, the paperwork of a works. Forms, dockets,
chalk marks, stamps. Times as 14.00. No exclamation marks. No em dashes or middle dots; do not write "vs", "tier",
"loop", "level up", "XP", "quest". Use the book's words: descent, horizon, face, refuge, lamp, fusee, weld gun, inset,
winder's check, mains, stray, old hand, hatch, docket, the Register, founding, chairs, favours, hearing, claim, gang,
crates, posting, day sheet, dock, bin, want, the wall, scheme, share, topping out, the train, the Audit. Residents never
type free text: they speak through printed forms, the ask slips and two stamps (OBLIGED, COMMENDED).

## Round three: neighbours and the visit (docs/works-book/src/neighbours.md and visit.md)

- **Houses and people.** `state.houses` (six streets of four; a crew is a street), `state.people` from `?people=3|6|12|24`.
  `state.residents` holds only occupied houses. Act for an understudy only when `ctx.present(id)`, and then under
  exactly a person's rules. Nothing that carries a resident's name is done otherwise; the Company acts under its own name.
- **The lamp.** `ctx.lampLit(id)`, `ctx.lampsLit()`, `ctx.lastSeen(id)`. Counts are of lamps lit. The person's lamp is lit
  by a press that changes state (a spend, a posting, a crate placed), never by visiting a screen, and never by anything
  done while a whistle is settled (the core ignores `ctx.seen("you")` then).
- **Purses and stores.** Every resident has one: `ctx.purse/credit/debit(who, ...)` and `ctx.held/stock/unstock(who, g,
  n)`; for "you" they are the player's credits and store. Understudies start with 100 cr and are reset at the Audit as
  the person is. No place keeps a purse or a crate pile of its own for anyone.
- **Nobody spends what is a crew-mate's.** Nothing enters, moves or spends anything of a resident's without that
  resident's press; a standing order rides only on a posting or press of theirs at that whistle.
- **The day sheet.** A machine does one job a shift: `ctx.post(who, at, posting)` fills a box (refused if taken),
  `ctx.postingsAt(ctx.now(), "<id>")` lists what your system settles at this whistle. A posting costs no charge. Charge
  is spent in person only. A hold is 2 crates; a box left open is paid the best Company waybill at the call, never under the day rate of 40 cr
  (`GATE_CARRIAGE`); the purse starts at 100 cr.
- **Asks.** `EV.ask` / `EV.answer` / `EV.answered` (keys.ts): goals keeps the slips; the place that owns the deed does it.
- **Exception.** goals may import trade's day-sheet functions from `works/places/trade/rules.ts`; nothing else crosses.

## Round four: one person, a town of understudies, and a clock that moves

The prototype is played by one person with every other house worked by rule, and that is how it will be played for now.

- **What has passed between two residents.** `ctx.did(by, forWho, weight, what)` records a deed done for (or against) a
  named resident, in a few words the card prints after the doer's name. `ctx.regard(of, toward)` reads it back (about -3
  to 8; a stranger is 0, a crew-mate starts at 2), `ctx.lean(p, of, toward)` leans a chance by it and by the resident's
  manner (`ctx.manner`: open, even, close). Every die an understudy throws over a named resident goes through `lean`.
  The place that does a deed records it, once: crates, wants and favours are trade's; a machine stood and claims are
  lines'; a card cut, a bout, stamps, the carriage clock and a slip left are goals'; plates, entries and patterns are
  progress's; a charter subscribed to is the town's; the cage is the deep's and the second signature the offices'.
- **Together, within the shift.** An understudy acts only at a whistle it looks in at, with one exception: one who has
  taken a place in the cage or signed second for the Offices acts with the person within that shift, on the person's
  presses, under its own rule.
- **Hours that are kept.** `ctx.willLookIn(who, at)` says whether an understudy will look in at a whistle to come, so a
  peg or an hour it names is one it keeps.
- **The hand a newcomer is put with.** `state.flags["you.mentor"]`: a crew-mate who looks in at every whistle of the
  person's first fortnight and stands well with them. `works/systems/handbook/` owns what they do with it.
- **The clock.** `state.clockwork` says how the whistle is sounded (by hand, on a timer, by the real clock). Only the
  shell reads it; no rule may. `World.advance(n, as)` sounds `n` whistles with nobody at the page: `as` is "away"
  (nothing pressed), "lamp" (the person is seen at each whistle) or "sheet" (seen, and each system's `standIn(ctx)` fills
  the person's boxes by rule: postings only, nothing bought, no slip answered, no charge spent). The address takes
  `skip=12`, `skip=1w3d`, `as=lamp` and `clock=real`.

## Pictures, sound and words in a place

Art and sound are shared kits, not places: any place may import `works/art/` and `works/sound/` (and nothing else
outside its own directory). Both are safe to import under Node and touch the page only when called from `mount`.
`works/art/README.md` is the full manual for the art; read it before adding any.

- **Plates.** A plate is one grey engraving (ink black, paper white, alpha for things that stand), named
  `"<set>/<id>"` and kept at `public/works/art/<set>/<id>.webp` with the set's `manifest.json`. A place asks for its
  ids by name and never for a file. An id with no plate yet draws a hatched stand-in, so a place may use ids before the
  art exists; a place that cannot bear stand-ins resolves its ids to a fitting plate it has (as
  `works/places/deep/crawl/plates.ts` does with the proof set). Plates are made from a spec,
  `scripts/works-art/specs/<set>.json`, by `node scripts/works-art/gen.mjs`; the raw pictures stay out of git.
  Look at every new plate on `/dev/works-art.html?sets=<set>` before using it.
- **Ramps.** Colour is put back at run time: `tinted(id, ramp)`, `variant(id, seed, {ramp})` and, in three.js,
  `texture(id, ramp)`, `sprite`, `standee`. A ramp runs from ink to light: `stores`, `wet`, `hot`, `old` for the four
  horizons of the Deep, `officesNight`, `paper`, `alarm`, `chalk` for drawings on the dark page, `plate` for none. One
  plate through several ramps and seeds is many things; prefer that to asking for more plates. `createHatch(renderer)`
  turns a three.js scene's darkness into cross-hatching. Seeds for variation come from `ctx.seedFor`, never
  `Math.random`, so a chamber looks the same each time it is drawn.
- **The sound kit.** `sfx(name, {gain, pan, rate, delay})` plays a one-shot and `ambience(name | null)` sets the one
  looping bed (cross-faded). Names are fixed in `works/sound/synth.ts` (`SFX_NAMES`, `AMBIENCE_NAMES`); a name with
  no recording plays a synthesised stand-in, and an unknown name is silent. Recordings are listed in
  `public/works/sound/manifest.json` and heard on `/dev/works-soundboard.html`. The shell opens sound on the first
  press, owns the mute switch and sounds the whistle and the tick between places; a place plays only what its own
  presses and its own animation cause, and stops its bed in its cleanup. Sound is presentation: it may vary at random
  and no rule may read it.
- **Word slots.** Sizeable prose the player reads in a place (what you see as you walk in, the caption under a beat)
  is commissioned, not written by whoever builds the place. Leave it as slots in a JSON file in your directory
  (`works/places/deep/crawl/words.json`, `works/places/offices/stage-words.json`): each slot has an `id`, `where` it
  shows, the `facts` it may use, its `placeholders` (`{name}`, `{room}`), a `max` length, how many `variants`, and
  `text`, filled in later. The screen picks a variant by seed, fills the placeholders, and shows nothing (or a terse
  label) while a slot is empty or a placeholder is left unfilled. Button labels and one-line notices stay in the code.

The game is free and non-commercial. Nothing is sold, there is no premium currency, no streaks, no daily login reward,
no timers that punish absence. Every goal says what it pays before the player commits.

## The design

The design book's source is in `/Users/earchibald/.claude/jobs/6d2e61c2/tmp/night/book/` (read only): `page.md`
(overview), `goals.md`, `knockon.md`, `lines.md`, `trade.md`, `deep.md`, `offices.md`, `town.md`, `progress.md`,
`tote.md`, `opponents.md`, `screens.md` (mocked screens: follow their layout and wording), `company.md` (voice and
cast), `atlas.md`. Read your part and `screens.md`. Where the book and this prototype's limits disagree, build the
smallest thing that keeps the book's decisions and its feel, and say what you left out.

A prototype means: the real rules, playable start to finish, on a clear screen. It does not mean every rule in the book.
Finish a narrow playable thing first, then widen.
