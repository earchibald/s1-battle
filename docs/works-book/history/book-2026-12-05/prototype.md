# The prototype

:::lede
On 5 December 2026 the whole of this book was built as one browser page, in a morning, so that we could feel it before deciding anything else. This part says what that page is, how to run it, and how far to trust it. The Play report that follows says whether it is any good.
:::

## What it is

One page, `works.html`, with no server behind it. You are one resident of a town of 24 houses in six streets of four, and a street is a crew. In the morning the other 23 were simulated residents who each did a day's business at every whistle. Since [Neighbours](#neighbours) was built {changed}, `?people=` sets how many houses are occupied, 3, 6, 12 or 24 (24 if not given), and the rest stand TO LET with no card. The others in the town are understudies for people. Each has a name, a street, a habit and a temper that says how often it looks in, and it acts only at a whistle when it does, under the rules a person's press would meet, from its own purse and store. Its lamp is lit while it has been seen in the last 21 whistles. The clock stands still until you press **Sound the whistle**, which passes one shift for the whole town. Three whistles make a day, 21 a week and 168 an era.

Every place in the book is there and playable, seven of them as tabs {changed}: the docket with the day sheet at its head and the Shift Report, the yard with its twelve lines and weekly hearings, the town and its wall, the Deep with fights at a face, the Offices at night, the ticket office, and the State of the Works, which shows what one place has done to another. Trade and the Tote were tabs until the verdict's play said each had lost its job to the docket. Trade is now the whole board, a sheet opened from the day sheet or from a line on the yard, and the Tote is the Grandstand, a sheet opened from the yard, whose hearing rows carry the price and a one-press bet. A machine does one job a shift. You post it to a box of the day sheet, the next three whistles ahead, and the town's postings are settled together at each whistle ([the visit](#visit)).

The day sheet has a fourth offer above the Company's, the town's and the crew's {new}. A resident pins one thing they are working toward (a room, a step of their ambition, a ticket's practical, a share at the wall or the train, a course of the monument, or a mate's open slip), and the YOURS row states it, how far along it is, and every way to the crates it lacks with what each costs, the cheapest sure one first {changed}. With nothing pinned it is one line and a list to pin from. Each understudy pins by its temper, and its pin shows on its card. A box left open is not idle: at its whistle it is worked on the Company's waybill as the call gives it, while the resident's lamp is lit, so the Company's row is said on the sheet and not offered {changed}. On the first day a crew-mate looks in and sends the newcomer a slip {changed}. When a neighbour answers a slip, the asker's next Shift Report says under YOURS what the answer did, in the thing's own terms, and the answerer's says what they gave. PASSED prints a line only when something happened because of an offer passed over. For a newcomer's first 21 whistles each place shows only what can be acted on, with the rest behind one closed row each, which took the named things met in a first hour from 224 to 86, counting each member of a set, and a check now fails above 90 (see [Evidence](#evidence)). Fights are real. They run in the arena's simulator with the trained brain for the Company's units, and any fight can be watched again exactly as it was fought.

The game is saved in the browser. The footer exports and imports a save, and starts a new town.

## Run it

| Step | What to type or press |
|---|---|
| Fetch the code | `git checkout works-prototype`, then `npm install` |
| Start it | `npx vite --port 5273` and open `localhost:5273/works.html` |
| A game that is not saved | add `?fresh=1` to the address |
| Another town | add `?seed=7`, or any number |
| Fewer people | add `?people=6`, or 3 or 12; the New town sheet also asks |
| Keys | `1` to `7` change place {changed}, `W` sounds the whistle, `?` opens the help sheet, `Esc` shuts a sheet |
| Check it | `npx tsx scripts/works-check.ts` plays a whole era with every place running |
| Check all of it | `bash scripts/works-checks.sh` runs every check, a line each, in about fifteen minutes; name checks after it to run a few |

A walkthrough in slides, with a first week laid out day by day, is at [the deck](https://claude.ai/artifact/VSMqSTRsC1HzFbfJo1y4cx).

## How it was built

I wrote a small shared core first: the town's state, the clock, a seeded source of chance, a ledger, events, and a contract saying how a place plugs in. Eleven agents then built one place each against that contract, at the same time, and a twelfth joined them up. After that, scripted testers drove the page in a real browser: one played a new resident's first week, one went deep into the Deep and the Offices, one ran three weeks on end and measured the economy. Their findings were fixed the same morning and are listed in [Evidence](#evidence). Since then further rounds of agents, one to each place, have widened it with the bench, the Audit's fortnight, the Offices' upper floors, a slower wall, the Tote's public prices and a ticket office. The next two rounds built the two design parts written in the afternoon into every place: [the visit](#visit), which gives a machine one posting a shift and sets pay at a tenth, and [Neighbours](#neighbours), which gives the town houses, lamps, purses, crews of four and understudies who act only as a person could. The last round acted on the [Verdict](#verdict), a designer's three sittings on the built game, under seven rulings of the lead designer: the pin and its row, answers seen, PASSED as consequences, an Audit that builds to the gates, seven places, fewer nouns in the first hour, and the faults the sittings met {new}. The round after it built three more rulings: a box left open worked on the Company's waybill at the call, rooms and a course of the monument asked in kind from several hands, and a crew-mate's slip to a newcomer on the first day {changed}.

Each place has a check that plays it without a browser, and the era check runs at 3, 6, 12 and 24 people. One check plays a scripted fortnight and now asserts 41 joins between places, such as a claim filed in the yard opening a market at the Tote in the same shift, and a town posting bringing a hold home from the gate to be placed on the wall. Two checks were added in the last round {changed}: one walks a newcomer's first hour in a browser and fails if it meets more than 90 named things, and one asserts that a slip is open to the newcomer by the first whistle.

## How far to trust it

| Part | In the prototype | In the game this book describes |
|---|---|---|
| Fights | Real | The same |
| Each place's rules | Real, carried over from the paper models where one existed | The same, tuned with people |
| The clock | You press it | Three whistles a day, at 06.00, 14.00 and 22.00 |
| Your neighbours | 2 to 23 understudies, acting only when they look in and only as a person could | People |
| Going in together | Alone | Crews in the Deep and pairs in the Offices |
| How residents speak | Two stamps on a deed, and printed ask slips to one resident | The same |
| The saved game | This browser | A server, as [Building it for real](#server) sets out |

The page can tell us whether the design can be built, whether a week holds together, and where a resident's attention goes. It cannot tell us the thing the game is for, which is whether neighbours make it better. No person has played it yet. Every result from the morning came from a script or a simulation, and is tagged {model} wherever this book quotes one.

I expect most of what the page does today to change, and some of it to go {mine}. It was built to be argued with.
