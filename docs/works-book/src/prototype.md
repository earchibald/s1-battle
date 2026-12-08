# The prototype

:::lede
The prototype is the game as it can be played today: one browser page, with one person in the town and every other house worked by rule. It is meant to be played that way, alone and in full, and its clock can be set running or moved on to any day. This part says how to run it and check it, what it puts in the place of other people, the Company's clock and a server, and what of the design it does not have. Every figure in the book tagged model came out of it, and every note in another part that begins "In the prototype:" refers here, so a reader who wants to know how far a claim can be trusted needs this part.
:::

## What it is

One page, `works.html`, with no server behind it. The person is one resident of Gatehouse, in a house on Gasworks Row, in the crew called Branch 07, and is issued a saw named TIN OPENER.

All seven places are there and can be played from the letter of engagement to the Audit and on into a second era. The whole board and the Grandstand open as sheets. Fights are real: each hearing, trial, bout and face is fought in the arena's simulator, with the trained brain driving the Company's units, and any hearing can be watched again exactly as it went.

Three things are stood in for, and each has a section below: the other residents, the clock and the server.

## Running it

| Step | What to type or press |
|---|---|
| Fetch the code | `git checkout works-prototype`, then `npm install` |
| Start it | `npx vite --port 5273`, then open `http://localhost:5273/works.html` |
| Start again | The New town button at the foot of the page |

The page saves the town in the browser after everything the person does, and opens on the saved town the next time.

## Address options

These go on the end of the address. They exist so that a test or a screenshot can reach a known state.

| Option | What it does |
|---|---|
| `?fresh=1` | Starts a new town, ignores the saved one and saves nothing |
| `&seed=7` | With `fresh`, picks the town by number. The same number makes the same town. Without it the town is No. 1961. |
| `&people=6` | Lets 3, 6, 12 or 24 of the houses in a new town. The rest stand TO LET. Without it, 24. |
| `&skip=84` | Sounds the whistle that many times as the page loads: 84 is Monday of week 5, 126 is the first whistle of the Audit, and 167 is one whistle short of the gates. A span is read too: `2d`, `1w`, `1e` and `1w3d` are two days, a week, an era, and a week and three days. |
| `&as=lamp` | With `skip`, says what the person's house does meanwhile: `away` stands empty, `lamp` keeps its lamp and `sheet` keeps its sheet. Without it, `away`. |
| `&clock=real` | Sets how the whistle sounds: `hand`, `real`, or a number of minutes for a timer |
| `#lines` | Opens a place: `goals` is the docket, `lines` the yard, then `town`, `deep`, `offices`, `progress` for the ticket office and `knockon` for the State of the Works |
| `#lines/bench` | Opens a part of a place. Others are `#town/hall`, `#goals/register`, `#tote/slips`, and `#goals/who-r0` for a resident's card. |
| `#trade`, `#tote` | Open the whole board and the Grandstand as sheets |
| `#deep/demo`, `#deep/face-demo` | A descent already under way on Level 2, and a face ready to fight |
| `#deep/mate-demo`, `#deep/face-mate-demo` | The same with a neighbour in the cage |
| `#offices/pair-demo` | A night in the Offices with a neighbour signed in |
| `#handbook/at:deep` | The rule book, open at the part for a place |
| `?kit=1` | A page of samples of the buttons, tables and panels the screens are made from |

A town reached with `skip` alone has had no press from the person, so by the twenty-second whistle their lamp is out and their open boxes earn nothing until something is pressed. With `as=lamp` the lamp is kept.

## Keys

| Key | Does |
|---|---|
| `1` to `7` | Open the seven places in the order of the tabs |
| `W` | Sounds the whistle |
| `T` | Opens the clock's sheet |
| `?` | Opens the rule book at the part for the place on screen |
| `Esc` | Shuts a sheet, or puts the chit away |
| Back and Forward in the browser | Walk the places and sheets already opened |

At a face and inside the Offices the digits and letters give orders instead, and each button there shows its key. A sheet about the page itself, with these keys on it, is under This page at the foot.

## Checking it

`bash scripts/works-checks.sh` runs every check and prints one line for each, in about fifteen minutes. It exits with 1 if any check fails. Naming checks after the command runs only those: `bash scripts/works-checks.sh shell pin`. The full output of each check is kept in a folder the last line names.

| Check | What it does |
|---|---|
| `tsc` | Type-checks the code |
| `era` | Plays a whole era and a week of the next with every place running and nobody pressing anything, at 24 people and again at 3, 6 and 12 |
| `joins` | Plays a scripted fortnight and asserts that each place sees what the others do |
| `economy` | Plays the first two weeks under several scripted residents and asserts what each earns |
| `engine`, `face` | Fights in the arena and at a face: that a fight replays exactly, the ladder of classes, and timings |
| `deep`, `offices`, `knockon`, `goals`, `lines`, `trade`, `town`, `tote`, `progress` | Each place's own rules, played through its main paths |
| `offices-night` | A night in the Offices with every other place loaded: what a strongroom pays and how often, and what the docket says ended a night |
| `handbook` | The rule book and the minder: that every rule has its words, which corner is turned down when, and that the allowance is paid once |
| `audit` | A whole era with a resident who stands where the docket says, and the count of lines at the gates |
| `shell` | The chit's figures over an era, the guard on Read a copy in, the seven places and the sheets, the clock's hours and where a move lands |
| `pin` | A resident who follows the YOURS row against one who takes the best-paid offer, over weeks 5 to 7 |
| `firstday` | That a crew-mate's slip is open to a newcomer by the first whistle |
| `nouns` | Walks a newcomer's first hour in a real browser and fails if it meets more than 90 named things |

The `nouns` check needs the page running, Chrome, and the `playwright-core` package. The paths to the last two are given in `WORKS_CHROME` and `WORKS_PLAYWRIGHT`. The other checks run with no browser.

What the checks report {model}:

| | Figure |
|---|---|
| Named things met in a first hour | 76, under the limit of 90, the rule book and the minder among them |
| Lines the town holds at the gates | 2 to 6 of 12 in 90 draws of 100 |
| A resident who follows the pinned row | Earns 91 to 102 in 100 of one who takes the best-paid offer |
| A resident who visits once a day | Earns 91 to 101 in 100 of one who visits at every whistle |

## In place of people: understudies

The design has a person in every occupied house. The prototype has one person. Every other name in the town is an **understudy**: a resident worked by rule, standing in for a person who is not there. No screen of the game uses the word, and the help sheet says only that the other names are worked by rule.

An understudy has what a person has: a name, a house, a crew, a machine, a purse that starts at 100 cr, a store and a lamp. It acts only when it looks in, and only as a person could: from its own purse and store, within every limit a person is under. Nothing is done in an understudy's name at a whistle it did not look in at, and nothing acts for a house that stands TO LET.

Each has three settings, drawn with the town.

| Setting | Values | What it decides |
|---|---|---|
| Habit | hauler, keeper, builder, delver, clerk, punter | Where it mostly spends its visits: carrying, the lines, the wall, the Deep, the Offices or the Tote. It shows on the resident's card as their trade. |
| Temper | keen, steady, weekly | How often it looks in |
| Manner | open-handed, even, close | How freely it says yes. It shows on the card. |

| Temper | Share of the town | Looks in |
|---|---|---|
| Keen | One in six | At two whistles in three |
| Steady | Three in six | At one whistle a day, on about five days in seven |
| Weekly | Two in six | At one whistle a day, on about two days in seven |

Any understudy is away for a whole week one week in eight, though never the first week, and its lamp goes out as a person's would.

What an understudy does when it looks in:

- It fills the boxes of its day sheet by its habit, and pins one thing of its own, which shows on its card.
- It carries for its crew. If the crew's dock stands at 8 crates or more and nobody has posted the carry, it takes that carry before anything else, and a second crew-mate in at the same whistle carries too while 4 would be left. At a whistle it does not look in at, its open box takes one hold once the dock stands at 10, as the person's does.
- It answers a slip by how it stands with the asker, and gives its reason when it declines. The chances are in [Neighbours](#neighbours).
- It sends about one slip a week, most often to those who have done things for it. Once a week at most it sends a hold, unasked, to someone it stands well with whose want is short.
- It hangs a peg only on an hour it will keep, and turns down a place in the cage or a signature for an hour it will not be about.
- It gives its say on a main 6 times in 10.
- It stamps COMMENDED only on a deed that touched it or its crew, or that the hooter sounded.
- At the yard it weighs three lines its crew may file on: those of the crew across the way first, then those of a crew that has filed on it, then the rest. It files on the best of them, and only at 45 chances in 100 or better.
- At the Tote it reads the form and leans toward the machine of someone it stands well with. A clear favourite is still backed.
- It holds a chair in the town only while it looks in. One that is Clerk of Works picks the scheme whose goods its own street brings in.
- The person's crew-mates all look in at the first whistle after the person's first press. Within two whistles one of them sends the person a slip for something it needs, and where none has a need the keenest offers a bout. In nine new towns tried, all nine had a slip by the first whistle {model}.

One crew-mate is the person's minder for the first fortnight and looks in at every whistle of it ([Goals](#goals)).

### Beside the person

An understudy acts only at a whistle, except in two cases: when it has taken a place in the cage, and when it has signed second at the Offices. Then it acts during the shift. It moves each time the person does, and its own rule chooses what it does.

Below, a neighbour booked into the cage pays the winder's check, gives up their next box and waits at the cage. If the person rides that shift, the neighbour rides down with them and stays for the whole descent. Their machine fights beside the person's at every face by its own rule. It goes for the unit the cab's lamp is on, or for the nearest if the lamp is on no unit. The face is won when no unit is left and lost only when both machines are out, so a neighbour's machine can finish a face after the person's is wrecked. The person is paid as they would be alone, and the neighbour is paid the level's salvage for each face won. If the person does not ride, the neighbour goes down alone at the next whistle.

| Faces won in 100, Levels 2 to 6 {model} | No orders given | A rule of thumb followed |
|---|---|---|
| Alone | 28 | 66 |
| With a neighbour's machine | 53 | 81 |

In the Offices the neighbour who signed comes in with the tender that goes with its habit and a time card as long as the person's. It follows one of five printed orders, and the person can change the order at any time at no charge: KEEP WITH ME, WORK THE ROOM, KEEP WATCH, WAIT HERE and GO HOME. Its next three beats are shown before the person commits their own. Each takes home what they carried. Over 225 scripted nights a pair brought out 55 cr of valuation for each charge the person spent, against 33 alone, opened the head's safe on 79 nights in 100, and was shown out no more often {model}.

A neighbour can also be asked on the spot. The pit top and the lift hall list who is about that evening. A crew-mate asked there comes. Anyone else may or may not come, depending on how they stand with the person. A stranger comes one time in two.

The Company's units are not understudies. They are the Company's own machines under its own name, and they are in the design as they are here.

How many houses are let changes the crews, because two streets fill together first.

| Houses let | Crews |
|---|---|
| 3 | Two: the person and one crew-mate on Gasworks Row, and one resident on Weighbridge Lane |
| 6 | Two of three: Branch 07 and Branch 19 |
| 12 | Three of four |
| 24 | Six of four |

## In place of the clock: a whistle that can be set

The design sounds three whistles a day by the real clock. The prototype's whistle sounds in one of three ways, chosen on the clock's sheet, which is The clock at the foot of the page or the T key.

| Setting | What sounds the whistle |
|---|---|
| By hand | SOUND THE WHISTLE or the W key, and nothing else. A new town starts this way. |
| On a timer | Every 1, 5, 20 or 60 minutes while the page is open. The timer stops while the page is closed. |
| By the real clock | 06.00, 14.00 and 22.00 by the person's own clock. Whistles missed while the page was closed are sounded when it is opened again, with the person's house standing empty, and one chit reports them all. |

The button works under every setting, and each whistle is one shift for the whole town. A whistle the clock sounds leaves the person on the screen they are on. It waits while a fight, a turn in the Offices or a sheet is open.

The same sheet moves time on. It sounds any number of whistles at once: a count, a named week, day and whistle, tomorrow morning, next Monday, the Audit, the gates, or the whistle of any fight on the calendar. Every whistle on the way is settled in full, and an era goes by in a few seconds. The person's house does one of three things meanwhile.

| The house | What happens |
|---|---|
| Stands empty | Nothing is pressed. After 21 whistles the lamp goes out and the open boxes earn nothing. |
| Keeps its lamp | The person counts as seen at every whistle, and every box is left open for the Company's waybill |
| Keeps its sheet | Seen, and each open box takes the posting the pinned row leads with. Nothing is bought, no slip is answered and no charge is spent. |

A fortnight moved on leaves 924 cr in the purse of a house that stood empty and 1,950 cr in one that kept its lamp {model}. One chit reports the whole move. Before each move the town is copied, and Put it back on the same sheet restores it as it stood, until the page is shut.

Under every setting the understudies keep their hours by counting whistles, not by the time of day.

## In place of a server: the browser's save

The whole town is one record kept in the browser's own storage under the name `the-works-prototype-v1`. It is between 150 and 400 KB of text, growing through the first era {model}.

| Button at the foot | Does |
|---|---|
| Keep a copy | Writes the town to a file named for the town, its number, the era and the shift, or shows it as text to copy |
| Read a copy in | Reads such a file back, in this browser or another |
| New town | Asks for a town number and how many houses to let, then clears the saved town and starts again |

A save that cannot be read is not thrown away: a new town is started and the old record is kept beside it.

Because the record is the resident's to copy, a resident can copy it, sound the whistle to see what happens and put the copy back. [Known and open](#open) gives what that is worth, and [Building it for real](#server) says how a server closes it.

## What of the design it does not have

| The design | The prototype |
|---|---|
| A person in every occupied house | One person and understudies |
| Whistles at 06.00, 14.00 and 22.00 by the clock | A whistle sounded by hand, on a timer or by the page's own clock |
| The town kept on a server | The town kept in the browser |
| Signing in, a house found for a newcomer, a town to join | The New town button |
| Going below with a neighbour in the cage | With an understudy, worked by rule on the person's presses |
| A second signature in the Offices | With an understudy, on one of five printed orders |
| The Tote's pool made by people at the rail | Understudies stake by rule |
| A ticket holder standing by for a neighbour, or sitting beside a neighbour's practical | Only understudies do either |
| A free word between friends, on the crew's own Discord server | Nothing outside the page |

Everything that bars the way in the Deep is a Company unit.

## Faults known in the page

- On a telephone, buttons are small for a thumb and the lettering on the three drawings is too small to read ([Screens](#screens)).
- An understudy that signs second at the Offices keeps its wage packets. The articles and tape it carried out are counted and dropped.
- The development server reloads the page whenever a file in the project changes, and a town opened with `?fresh=1` is lost when it does.
