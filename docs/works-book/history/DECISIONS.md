# The Works: decisions and changes

How the design came to be what the book now states, newest first. Each entry gives what was decided or changed, why, on what evidence, whose call it was and which old part has the detail. The old parts are in `book-2026-12-05/`; a name such as `verdict.md` means the file there.

**Whose call.** One person appears in this record, the commissioner, who asked for the game and pays for it. Everyone else is a model.

| Named as | Who |
|---|---|
| Commissioner | The person: an instruction, an answer to a question, or a comment on the book. |
| Author | The model that wrote the book and directed the build. The old text tags its calls `{mine}`. Its rulings to the builders are numbered R1 to R10. |
| Second designer | Two agents asked for a second opinion on the critics' main objections. They wrote `visit.md` and `neighbours.md`, and the author accepted both. |
| Judge | A designer agent that built nothing, played three sittings and wrote `verdict.md`. |
| Builder | A keeper or an agent building under one. Their calls were made while fitting a ruling and were accepted by the author. |
| Reader | An outside model asked to attack or edit: Gemini, DeepSeek, Gemini 4 Neon ("Neon"), and a reader of Schell's *The Art of Game Design*. The old text tags their proposals `{theirs:Name}`. |

**Evidence.** "Measured" is the arena's simulator. "Model" is a script: a paper model, a headless check of the prototype, or an agent driving a browser. No person has played any of it.

No decision below has been confirmed by the commissioner unless its call says "Commissioner".

## 6 December 2026, evening: one person and a town worked by rule

### The game must be playable alone, and its clock must be movable
The book's next step had been three friends on a server for five evenings. The commissioner asked instead for a game one person can play in full with every other house simulated, and for time that can be moved on at will for testing. So the stand-in residents stop being a stopgap: they are a way the game is played. They answer by what has passed between them and the person, share the crew's carrying, come below in the cage and into the Offices, and one crew across the way files against the person's crew first. The whistle may be sounded by hand, on a timer or by the real clock, and the town can be moved on any number of whistles and put back. **Call:** Commissioner ("I'll actually need to be able to play this entirely by myself with entirely simulated town occupants playing with me; additionally we'll need to be able to arbitrarily move time forward for testing."). How it was met (regard as one tally, a manner for each resident, the rival crew, the three stand-ins for the person's own house): Author. **Read:** `prototype.md` and `server.md` in the book.

### A rule book, and a hand to be put with
The commissioner asked for townspeople who actively help a newcomer, or a tutorial inside the fiction, with the words written by Gemini and not adapted from the author's. Both were built as one thing: the Company issues a second-hand rule book with a former holder's pencil in the margins, and Personnel puts each new hand with a crew-mate, their minder, who turns down the corner of the rule that fits what the new hand has not yet tried, comes below and signs in with them the first time, and is paid an allowance when the Induction card is stamped. **Call:** Commissioner for the ask and for who writes; Author for the device; Gemini 4 Neon for every word of it. **Read:** `goals.md` in the book.

### Four faults of the solo game put right
One box left open now takes a hold off the crew's own dock once it stands at 10 crates of 12, because a crew of three could not keep a held line's dock clear and it stood full at up to 54 whistles in 100. It was built first at 8 crates with a second box carrying, and narrowed the same day when the Audit's check showed that version doing the docket's work for it. A deed takes one OBLIGED from each crew, where every member could stamp it and a resident collected about 250 in an era. The Offices' first screen is folded for a newcomer who has not clocked in, which took the named things met in a first hour from 90 to 76. A face with two units and a neighbour's machine was won 89 times in 100 and is now won 81. **Call:** Commissioner, on the author's recommendation ("Go for it!"). **Read:** `open.md` in the book.

### The book states the design as it stands
The book stops recording how the design was reached. Five parts leave it, every change and attribution tag goes, a part "Known and open" gathers what is tested, weak and unasked, and a glossary is added because the book used the game's words before describing the game. **Call:** Commissioner ("I don't care about history of decisions. I care about the CURRENT state of game design being described. Keep the design history and changelog elsewhere, in the repo."). **Read:** this folder.

## 5 December 2026, night: faults from playing it through

### Two passes of small faults
A claim's row on the yard shows its own hearing and refuses a bet against the resident's crew. A slip carries the press that posts what it asks for. A town posting is charged the price it quoted. A posting for the train loads the train and brings nothing home, which closed the one way to carry a made good home from the gate. A bet is not a deed and takes no stamp. First-day slips are drawn from what the crew-mate needs that week, where all nine had asked for 2 grit. The return report shows only when a lamp was out. **Why:** each was met by an agent playing a first and a fifth week in a browser. **Call:** Builder. **Read:** commits 38aa5a7 and 1788a73; not in the old parts.

## 5 December 2026, late evening: round six

### An open box is worked (R9)
A box a resident leaves open is worked on the Company's waybill at the call while their lamp is lit. **Why:** once a pinned want needed only credits, a scripted sitting pressed the best-paid row 13 times of 13. A press with no choice in it should not be asked for. **Evidence (model):** with every lit lamp drawing waybills the Company's work ran out and an open box earned 20 to 25 cr, so the day rate at the gate went from 20 to 40 cr a hold. An idle resident with the lamp lit then earns 852 to 971 cr a week. **Call:** Author's ruling. Builder's calls: the day rate, open boxes taking their turn on the call, an open box being nobody's deed. **Read:** `evidence.md` (fifth table), `trade.md`.

### Wants in kind (R8)
A room or a course of the monument asks three or four holds of two or three goods and about a third of its old credits. The gate sells only grit and coolant for a hold home. Other goods come off a dock, from a neighbour, or on a want for a hold carried home, which the Company's carters take up after five whistles. **Why:** rooms that were mostly credits left nothing to choose once one hold was home. **Evidence (model):** over weeks 5 to 7 a resident following the pin completed 7 wants on each of three seeds against none for the best-paid row, for 91 to 93 in 100 of the pay. Left open: rooms are cheap, and the carters carry most of the wants. **Call:** Author's ruling. Builder's calls: the bills, no premium on a home want (with one the follower earned 65 to 79 in 100), carters at five whistles (at three they carried 21 of 22). **Read:** `evidence.md` (fifth table), `town.md`, `trade.md`.

### A neighbour on the first day (R10)
One crew-mate sends a newcomer a slip by the first whistle. **Why:** no crew or neighbour offer appeared in a scripted first day at 24 people. **Evidence (model):** 9 towns of 9. **Call:** Author's ruling. **Read:** `evidence.md` (fifth table), `goals.md`.

## 5 December 2026, evening: round five, the answers to the verdict

### The pin and the YOURS row (R1)
A resident pins one want at a time, and every day sheet carries a row for it above the other offers. **Why:** the judge's "one thing I would change before five people see it": every flat week was flat for want of a row that set pay now against the resident's own project. **Evidence (model):** a pin check written for the ruling, which had to show more wants completed for no more than 15 in 100 less pay. **Call:** Judge's proposal, Author's ruling. Goals a resident pins were first DeepSeek's proposal, taken into the book before the prototype. **Read:** `verdict.md`, `goals.md`.

### A line is worth its crates, not a better wage (R1a)
The crew's own crates sold at a Company bin pay about 1.1 waybills, where the visit's target was one and a half. **Why:** in the judge's sittings a crew's row paid about 76 cr against the Company's 40 from the hour a line was held, so the sheet had one answer. **Evidence (model):** the economy check, 1.57 to 1.64 before and 1.03 to 1.14 after. **Call:** Author's ruling, overruling the second designer's target. **Read:** `verdict.md`, `evidence.md` (fourth table).

### Answers seen, and PASSED as consequences (R2, R4)
Every answer to a slip prints a sentence on both residents' next reports saying what it did. PASSED prints a line only when something came of an offer passed over. Signature and cage slips were given effects. **Why:** of sixteen verbs between residents the judge found three whose answer mattered and two that were answered with no result to be found. PASSED held reprinted offers at 46 whistles of 68. **Call:** Judge's findings, Author's rulings. **Read:** `verdict.md`.

### The Audit builds to the gates (R3)
The Company reads each keeper's record and sends the unit that keeper would beat about three times in four, 95 in 100 while the town holds 3 lines or fewer and 60 while it holds 8 or more. A line the Audit took answers a claim at any whistle. The town's picture goes up over the screen at the gates. **Why:** in the judge's third sitting the town held nothing by Friday of week 8 with nine whistles to go. **Evidence (model):** four passes of tuning. Fixed class ladders left 1 to 8 lines at the gates, because the count hung on which machine kinds the keepers had. Matched units hold 2 to 6 in about 9 draws of 10. **Call:** Author's ruling, Builder's rule. **Read:** `evidence.md` (fourth and fifth tables), `lines.md`.

### Seven places (R5)
Trade and the Tote stop being tabs. Trade is the whole board, a sheet over the docket. The Tote is the Grandstand, a sheet over the yard, and each hearing's row carries its price and a one-press bet. **Why:** the day sheet had taken Trade's job, and one bet mattered to the judge in 165 whistles. **Call:** Judge's proposal, Author's ruling. **Read:** `verdict.md`, `screens.md`.

### Fewer nouns in the first hour (R6)
For a resident's first 21 whistles each place shows what can be acted on and folds the rest. Nothing was deleted. **Why:** the judge counted about 157 named things in a first hour where about twenty are needed, and both outside readers had said the same. **Evidence (model):** a counting script found 224 before the round and 87 after, and a check now fails the build above 90. **Call:** Author's ruling. **Read:** `verdict.md`, `evidence.md`.

### Smaller calls of the round
A vote on a main is a "say" (Author). A pit win on Level 1 pays the face's brass, since 35 of 52 Level 1 wins went down the pit and paid nothing (Builder). The cage's check is half returned when both riders come (Builder). An era's first train asks no scarce good (Builder). Understudies cast a plate only for a deed that sounded on the hooter (Author). **Read:** `evidence.md` (fourth table).

## 5 December 2026, about 18.00: the verdict

### A designer who built none of it plays three sittings
About 165 whistles on the rebuilt game. The day sheet was a decision in a first week and a form once a crew held a line. Residents mattered to one another in three places: a mate's machine standing for a claim, the roll of held shares, and the chair that goes to a scheme's largest holder. Credits never bought what was wanted, which was crates of a particular good. The Audit was a climax until the town held nothing. **Call:** Judge. Every entry of round five answers it. **Read:** `verdict.md`.

## 5 December 2026, afternoon: the rebuild

### The visit: one posting a shift, a hold of 2, a credit as a shift's pay
A machine does one job a shift, chosen on a day sheet of three boxes, at no charge. A hold is 2 crates where it was 20. A credit is what the Company pays for one shift, about 45 cr, and a purse starts at 100 cr. Charge is spent only in person. **Why:** two objections accepted from the critics, that a two-minute visit asked nothing and credits bought nothing. Six short visits held three decisions, and a keen week earned 18,800 to 20,100 cr against a claim fee of 300. One cause lay under both: a machine could make as many runs of 20 crates as its charge allowed. **From readers:** sealed postings withdrawn, a purse of 100 cr in place of a large grant, offers by asker, the order of call, no sweep of purses into the monument. Rejected: taking away the boxes ahead (DeepSeek), since a game that pays for three visits over one is built to hold time. **Removed:** runs, the Load button, Same run, the charge cost of a run. **Call:** Second designer, after two rounds with Gemini and DeepSeek; accepted whole by the Author. **Read:** `visit.md`.

### Neighbours: a name is a person
Nothing that carries a resident's name is done by a simulation. An empty house stands TO LET, with no relief in it. Town jobs are cut to the hands that turn up and each share is held for its resident. A crew is a street of four. A claim is filed with the filer's own machine, and a mate may be asked to stand. Residents speak by six kinds of slip, a gift with a docket, and the lamp. **Evidence (model):** an idle era with 23 simulated residents topped out 4 or 5 schemes with nobody there, and with 2 nothing was built. A wall modelled with scripted people had the keenest placing 63 to 82 in 100 of each scheme, so the fault was a town that does not need you, with or without simulations. **From readers:** no filing downward with a right of reply, a pattern that cannot be fielded, a bout only by accepted slip (DeepSeek); the peg board (Gemini). Standing leave to file with a mate's machine was cut after both attacked it. **Removed:** the relief, a crew of six, NOTED, up to four claims at a hearing. **Call:** Second designer; accepted by the Author. It overturns three of the Author's verdicts in `critics.md`. **Read:** `neighbours.md`.

### Brass and tape kept off the hearing floor
The re-entry slip is cut. The shed's second machine works below and on the floors and cannot file or keep. **Why:** brass crosses the Audit, so anything it buys at a hearing compounds, against the rule that only a 60-point machine and its rule tree go in. **Call:** Readers' objection (both), Author's verdict, kept by the second designer. **Read:** `critics.md`, `neighbours.md`, `progress.md`.

### The Tote: public prices, singles only
The Tote prices from trial fights of each machine as last seen in public and never from a sealed entry. Its own bouts take their seed at the bell, and a hearing's seed is fixed when its docket closes. Doubles and trebles are off the slip, with limits of 100 cr a fight and 300 cr a week. **Why (model):** a bettor who read the save took 1,780 cr in three weeks; a 1 cr slip could reseed a hearing (11 of 11 won against 7 of 10); a reloaded treble paid several times its stake. **Call:** Author for prices; Builder, on the red team's proposal, for the seeds and the multiples. **Read:** `redteam.md`, `tote.md`.

### The red team's other faults
Articles kept unsold crossed the Audit (83,008 cr on the first shift of an era against 600): kept articles are stamped and the hatch will not buy them. A face could be fought again by reloading (wrecks 112 to 5): a face left after the bell is fought out by the machine alone. A stray's hoard is capped at a dock. A mains order holds only a main the town has opened and counts as the stamper's say. Four forms that did nothing were given effects. What a copied save can still do waits for a server. **Call:** Builders, on the red team's fixes. **Read:** `redteam.md`.

### The critics: about seventy objections judged
Gemini and DeepSeek attacked the whole book under six briefs. Four objections were taken as deciding: the visit asks nothing, credits buy nothing, simulated residents do the town's social work, and a crew-mate can enter your machine. The verdicts that lasted: pay cut to about a tenth, no subscriber giving more than a third of a charter's fee, the re-entry slip gone, a free claim a week for a crew with no line. The steered run, the shared bin premium, the relief and leave to file were replaced by the visit and Neighbours. **Call:** Author. **Read:** `critics.md`.

### The Audit's fortnight and the bench fitted
The Audit became a fortnight: posted on Monday of week 7, a Company claim at every whistle and two in week 8, three resolutions, the town's picture. Until then it was a reset at the last whistle. The bench became 60 points on ten parts and a rule tree of up to ten rules, with trials; until then it changed only the machine's kind. **Evidence (model):** in the play report's second sitting, striking the rule the trials blamed took a machine's form from 74 to 96. **Call:** Author, from the book's outline. **Read:** `playreport.md`, `lines.md`, `atlas.md`.

### Five decisions after the first build
The Tote prices only from what the public can know. A standing order must not make the daily visit. A stray dens only beside a line of the crew that woke it. Two hatches stand open at a time. The kitchen and the Baths give no charge. **Call:** Author. **Read:** `page.md`.

## 5 December 2026, morning: the prototype

### Built before the paper tests
The book's own next step was five evenings of tests on paper. The commissioner asked for a working browser prototype instead, and eleven agents built one place each in about two hours. **What it found (model):** a greedy first week earned about 19,400 cr and everything on sale came to about 1,500, so prices were multiplied tenfold that morning, which moved the scale and left the question. Level 1 faces were won with no order given, so the first face became a taught set piece. Thirteen of 29 joins between places were broken when first tested. **Call:** Commissioner for building it; Author for the fixes. **Read:** `prototype.md`, `evidence.md` (first table).

## 3 to 5 December 2026: the book replaces the concept

### Three places become the present game
The concept of 3 December described three places and about twenty-five systems, none played. The book rewrote each. `page.md` has the full table; these were the large moves.

| Subject | Decision | Basis and call |
|---|---|---|
| The opponent | "The house" becomes the Company, whose gangs hold every line on day one and whose Audit is the wipe | Author, from the Schell reader's theme |
| Absent crews | One hearing a week for each line, at the holder's hour, in place of six away rules | Schell reader's proposal |
| The counter-pick | A duel with both entries sealed | Measured: a lone public keeper wins 9 to 13 in 100 against its best counter. With four machines a bystander won half |
| The Offices | Turns of three beats and a watchman on his round, with no fights | Gemini's proposal; six versions and twelve blind playtests by models. No version made the watchman feared without unfair losses |
| The town | The wall, with crates placed by hand, in place of buildings bought from a list | Author; a paper model and two reviews |
| The Deep | A descent in person, with fights in beats at a face | Commissioner's direction; one fight measured (a machine alone won 10 to 23 in 100, with a rule-of-thumb operator 37 to 62) |
| Opponent strength | Nine posted classes, each beating the one below about two fights in three | Commissioner asked for a ramp; measured over about 590,000 fights |
| Progression | Five lanes kept off the hearing floor | Commissioner's requirement that the competitive parts stay competitive; Author's rule |
| Voice | A voice guide, about ninety lines and changed terms, "delve" to "descent" among them | Neon; flagged to the commissioner as reversible |

**Read:** `page.md`, `evidence.md` (Other readers), and the part for each place.

### Two comments from the commissioner
On "The town has no mayor": the town starts with none and can found the office, and every system states its goal and what it pays ("Goals and rewards are a huge part of our goal"). On the Deep: what one resident reaches or beats below should change the town, the Offices and the working floors, which became the part on knock-on effects. **Call:** Commissioner. **Read:** `goals.md`, `knockon.md`.

### The aim
Free for ever and never a business: nothing sold, no mechanics built to hold time, the commissioner paying modest costs. Running cost is why fights are deterministic, opponents run on a small trained brain and the clock ticks three times a day. **Call:** Commissioner. **Read:** `page.md`.

## 3 December 2026: the concept

### What the commissioner settled at the start
A fighting, exploring and trading game with the arena as its first minigame, set in a dead automated factory on a shift whistle. One shared world, bounded losses, eras of eight weeks, three whistles a day, the same budget for people and programs, public builds and rule trees, machines doing all the work, a communal building game for the town, and companion machines below. **Call:** Commissioner. The concept document is not in this folder; `page.md` says where the book departs from it.
