# The prototype

:::lede
On 5 December 2026 the whole of this book was built as one browser page, in a morning, so that we could feel it before deciding anything else. This part says what that page is, how to run it, and how far to trust it. The Play report that follows says whether it is any good.
:::

## What it is

One page, `works.html`, with no server behind it. You are one resident of a town of 24. The other 23 are simulated: each has a name, a crew, a street and a habit, and each does a day's business at every whistle. The clock stands still until you press **Sound the whistle**, which passes one shift for the whole town. Three whistles make a day, 21 a week and 168 an era.

Every place in the book is there and playable: the docket and the Shift Report, the yard with its twelve lines and weekly hearings, trade, the town and its wall, the Deep with fights at a face, the Offices at night, the Tote, and the State of the Works, which shows what one place has done to another. Fights are real. They run in the arena's simulator with the trained brain for the Company's units, and any fight can be watched again exactly as it was fought.

The game is saved in the browser. The footer exports and imports a save, and starts a new town.

## Run it

| Step | What to type or press |
|---|---|
| Fetch the code | `git checkout works-prototype`, then `npm install` |
| Start it | `npx vite --port 5273` and open `localhost:5273/works.html` |
| A game that is not saved | add `?fresh=1` to the address |
| Another town | add `?seed=7`, or any number |
| Keys | `1` to `8` change place, `W` sounds the whistle, `Esc` shuts a sheet |
| Check it | `npx tsx scripts/works-check.ts` plays a whole era with every place running |

A walkthrough in slides, with a first week laid out day by day, is at [the deck](https://claude.ai/artifact/VSMqSTRsC1HzFbfJo1y4cx).

## How it was built

I wrote a small shared core first: the town's state, the clock, a seeded source of chance, a ledger, events, and a contract saying how a place plugs in. Eleven agents then built one place each against that contract, at the same time, and a twelfth joined them up. After that, scripted testers drove the page in a real browser: one played a new resident's first week, one went deep into the Deep and the Offices, one ran three weeks on end and measured the economy. Their findings were fixed the same morning and are listed in [Evidence](#evidence). Since then further rounds of agents, one to each place, have widened it with the bench, the Audit's fortnight, the Offices' upper floors, a slower wall and the Tote's public prices, and a round is at work as I write, building among other things a ticket office.

Each place has a check that plays it without a browser, and one check plays a scripted fortnight and asserts 29 joins between places, such as a claim filed in the yard opening a market at the Tote in the same shift.

## How far to trust it

| Part | In the prototype | In the game this book describes |
|---|---|---|
| Fights | Real | The same |
| Each place's rules | Real, carried over from the paper models where one existed | The same, tuned with people |
| The clock | You press it | Three whistles a day, at 06.00, 14.00 and 22.00 |
| Your neighbours | 23 simulated residents | People |
| Going in together | Alone | Crews in the Deep and pairs in the Offices |
| How residents speak | Three stamps on a notice | The same |
| The saved game | This browser | A server, as [Building it for real](#server) sets out |

The page can tell us whether the design can be built, whether a week holds together, and where a resident's attention goes. It cannot tell us the thing the game is for, which is whether neighbours make it better. No person has played it yet. Every result from the morning came from a script or a simulation, and is tagged {model} wherever this book quotes one.

I expect most of what the page does today to change, and some of it to go {mine}. It was built to be argued with.
