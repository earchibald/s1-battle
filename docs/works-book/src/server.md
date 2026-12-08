# Building it for real

:::lede
The game in this book is a town of up to 24 people on a clock nobody presses. What can be played today is one browser page with one person in it and the rest of the town worked by rule, which is the first step of the plan and is done. This part is the plan for getting from there to a town of people: what has to be built, in what order, what it costs to run, and what is tried with people at each step. A reader who wants to know when they can play with friends, and what stands in the way, will find it here.

Nothing after the first step is built. The game is free and is paid for out of one pocket, so the plan keeps to what one person can run.
:::

## What there is to start from

Two things exist.

- **The rules.** The prototype's rules are functions with no screen in them. They work on one JSON document that holds a whole town, and one function moves the town on by a shift. A whole era already runs in Node with no browser.
- **The house server.** The repository holds a server written for the arena, in `server/`. It runs on Node with SQLite, signs people in through Discord, keeps sessions and a ledger, and steps a fight only when every seat has sent its input. It commits to a fight's seed before bets are taken.

A town server is mostly those two joined together.

The figures below were taken by running the prototype's rules in Node on a laptop {model}. A cheap shared server will be slower, and the plan allows three times {guess}.

| What | Figure |
|---|---|
| One whistle for a town of 24 | Mean 19 ms, median 16 ms, 19 in 20 under 53 ms, worst 83 ms, over two eras |
| Full fights at a whistle | Mean 0.9, most 5. They are about a third of a whistle's time. |
| One fight, a machine against a Company unit | 7 ms to compute. It lasts 37 seconds on the floor, and the longest of 20 lasts 80 {measured}. |
| One face with orders | 9 beats, 19 at most. A beat takes 0.9 ms and the whole face 8 ms {measured}. |
| The record of a face | Its setup and every order come to 232 bytes compressed. Replayed, it gave the same end in 60 of 60 {measured}. |
| A town's document | 150 KB after week 1, 300 KB in week 4 and up to 390 KB in a second era. Compressed, 26 to 65 KB. |
| What a whistle adds to the log | 6.5 notices, about 1.2 KB |
| Forty towns sounded together | Median 0.3 s for all forty, worst 1.5 s |
| Memory with forty towns loaded | 87 MB of heap |

An era is 168 whistles, which at three a day is 56 days.

## What must be built

### The whistle on the server

The server sounds the whistle. Each town has a time its next whistle is due. A loop wakes at 06.00, 14.00 and 22.00 in the town's own time zone, loads the town's document, moves it on one shift and writes it back. A whistle missed while the server was down is sounded late and gives the same result.

### Everything a resident does, as a request

Between whistles a resident's page sends requests: file this claim, post to this box, strike this bet, lay this crate, stamp this deed. The server applies each to the town's document through the same rule the prototype's button calls, one at a time for each town in the order they arrive, and answers with the result.

The server keeps each resident's charge and day sheet and refuses whatever the rules refuse. A resident who tampers with the page can then do nothing that a careful resident could not do in the same shifts.

The largest single job is in the rules. The prototype keeps the person in one record and the stand-in residents in others. The server needs 24 records of one shape, with every rule told which resident it acts for.

### Fights

| Fight | Present together | How it runs |
|---|---|---|
| A hearing, a bout on the card | No | The server fights it at the whistle. Residents watch it afterwards, replayed from its seed. |
| A face or a visit to the Offices, alone | Only the resident | The page runs it and sends the setup and every order. The server replays the record and pays what the replay says. |
| A party at a face, a pair in the Offices | Yes | The server steps it. Each seat sends an order for the beat, and at five seconds the server enters "say nothing" for a seat that has not. |

Replaying every fight a resident makes alone is cheap. At six a day each {guess}, a town costs about 1.2 seconds of processor a day.

A fight shared between residents is stepped by the server because a beat costs a millisecond, the house server already steps fights this way, and one authority leaves no room for two pages to disagree. A resident who drops out is carried by their machine's own rules until they return.

Unsettled: whether a replay agrees across browsers. The simulator calls `sin`, `cos`, `atan2`, `exp` and `hypot` directly in about forty places, and browsers are not bound to agree on the last digit of those. Chrome and Node share an engine. A resident on Safari might be told that a face they won was lost. The first step with people counts the replays that disagree, and the remedy is to move those forty calls to arithmetic every engine does alike.

### Seeds nobody can read

The prototype draws every die from the town's number, which is in the save. On the server each town has a secret that never leaves it.

The rule: anything that pays out of another resident's pocket, or enters the Register ahead of another resident, must be impossible to foresee. What the Company pays a resident for their own work may be open once its charge is spent.

| Thing | On the server |
|---|---|
| The whistle's dice: fires, strays, the carters, the Tote's card | Drawn from the town's secret |
| The seed of a hearing or a bout | The fight is posted with a commitment. The seed is made when betting closes and shown with the result. |
| Entries for a hearing | Kept where no page can read them until the hearing |
| The seed of a descent or a visit | Issued when its charge is spent, so it cannot be drawn again |
| The bench and trial fights | Open |

Unsettled: a page that holds a descent's seed can look ahead, and an operator who sees three beats ahead wins every face {measured}. The plan ships it open and counts, since a resident who wins 48 faces of 50 is plain in the log. If it spoils the Register, any face that can set a record is stepped on the server.

### What is stored

A town is one document in one row, with one writer. Other tables hold what is private, what outlives the document and what is asked across towns.

| Table | Holds | Kept |
|---|---|---|
| Towns | The document, the secret, the time zone, the next whistle due | While the town lives |
| Accounts and houses held | A person, and which house in which town is theirs | Until the person deletes the account |
| Requests | Every request in order, with who sent it | This era and the last |
| Notices | Every notice, with its shift, place and cause. The Shift Report is the notices since a resident's last visit. | This era and the last |
| Sealed papers | Entries for a hearing, bets before the close | Until opened |
| Fights | The setup, seed and orders of each fight | This era and the last, or for good where an article's docket cites it |
| The Register | The firsts and the records | For good |
| Houses | Rooms, articles with their dockets, brass plates | For good |
| Eras | The document as it stood at each Audit | For good |

A copy of the document, the secret and the requests replay a whole era, so a fault or a dispute can be reproduced exactly.

### Coming and going

There is no staff and no money, so entry is by invitation.

- **Signing in** is through Discord, which the house server does already, with passkeys for everyone else. No email address or password is kept.
- **Founding.** A person founds a town and names its time zone. Every other house stands TO LET.
- **Joining.** Each resident has two invitation slips an era, and a slip gives its bearer an empty house.
- **Leaving.** A house not visited for a whole era is listed as empty at the Audit. Its rooms stay in the record, and the person may come back to any empty house.
- **Later**, a housing list for people with no invitation, filled oldest first.

Unsettled: names. A resident's name, a machine's and a town's are the only text a person types that others read. With no staff, either they are picked from the Company's lists or someone keeps a list of barred words.

Unsettled: how a town parts with a resident who uses the rules to spite a neighbour, when there is no operator to ask.

## Tests with people that need no server

Nobody has played the game. Six things can be tried before any of the above is built, with the three people who will be the first crew. The first is one person's first hour in the prototype, alone, with someone watching and saying nothing. The other five take an evening each.

| Test | What is done | What is watched for |
|---|---|---|
| A hearing day | Each person builds a machine at the bench. Four hearings are fought at a set hour with all three on a call, then one the next day while they are away, and the replay is sent to them. | Whether anyone opens the replay unprompted, and whether a loser can say in a sentence why they lost |
| The wall on paper | A scheme's bill is ruled out as boxes, each marked with a good. Crates are dealt as slips of paper. The three place in turn for six rounds, initial each box and count holdings and bonds. | Whether laying a crate beside a neighbour's is a choice anyone weighs |
| The Offices | Two people at one screen take one department. A third takes the same department alone an hour later. | Whether anyone laughs, and at what |
| Six faces | Each person fights six faces in the Deep with a machine they chose. | Whether a person says the machine was theirs, in how many beats they had a real choice, and whether they ask for another face |
| Twelve whistles | Each person plays twelve whistles in a town of three (`?people=3`), filling one box a visit. | When each stops reading the offers and leaves the box to the Company, and whether anyone takes a crew-mate's want or the train over a better-paid waybill |

## The order of building

Each step can be played before the next is begun.

1. **One person, and a town worked by rule.** The whole game played alone in a browser page: every other let house an understudy that carries, files, bets, comes below and signs in beside the person, and answers by what has passed between them. The whistle sounds by hand, on a timer or by the real clock, and the town can be moved on to any day. This is [The prototype](#prototype). It shows whether the game holds one person's interest before anyone else is asked to give it an evening, and it is where every rule is tried first.
2. **Three friends, five evenings.** One town on the house server, with three houses held by people and 21 to let. Each person opens a link that carries their key. The server sounds a whistle every 20 minutes from 19.00 to 21.00, so an evening is two days of the town. Requests cover the docket, the yard and the Tote. Faces run on the page and are replayed. A page asks the server for news every 30 seconds. This is the first test of whether neighbours make the game better, and of whether rules written for one person hold for 24.
3. **The real clock.** Whistles at 06.00, 14.00 and 22.00 sounded by the server, a missed whistle sounded late, and the lamp and the returning resident's report. The page already keeps these hours for one person. It shows whether people come back to a clock of eight hours.
4. **Sealed seeds.** The town's secret, commitments on fights, sealed entries and the arithmetic that browsers agree on. It shows that hearings and the Tote cannot be foreseen and that an era replays from its record.
5. **Coming and going.** Signing in, invitation slips, a newcomer in an empty house, leaving. A second and a third town. It shows a town can fill and lose people with nobody running it.
6. **Together.** A party at a face and a pair in the Offices with a person in each seat, stepped by the server. The rules for both are those the prototype plays with an understudy. It shows whether the five-second beat holds over a network, and how often two residents are present at once.
7. **The Audit and the record.** A copy at each Audit, the Register and the houses kept for good, a restore from backup that has been practised, and a page for the operator.
8. **The housing list**, and growth toward 40 towns.

## What it costs to run

The load assumed {guess}: a resident visits three times a day and makes 60 requests, and a visit fetches the town's document.

| | 1 town | 40 towns, 960 people | 400 towns, 9,600 people |
|---|---|---|---|
| Whistles, processor a day | 0.06 s | 2.3 s | 23 s |
| Replays, processor a day | 1.2 s | 48 s | 8 min |
| Requests a month | 43,000 | 1.7 million | 17 million |
| Storage | 20 MB | 0.8 GB | 8 GB |

All of it is small. The plan is one small rented server running Node and SQLite, with a copy sent elsewhere each night.

| | 1 town | 40 towns | 400 towns |
|---|---|---|---|
| Rent and a domain, in US dollars a month {guess} | 6 | 6 | 6 to 12 |

The prices have not been checked against a current list. The operator's own time is put at an hour a week at 40 towns {guess}.

A flat bill suits a game one person pays for, since neither a fault nor a crawler can run up a meter. The price of the choice is one machine to keep patched and one person to notice it is down. The game forgives an outage: a late whistle gives the same result, and only a fight shared between residents at that moment is lost.

## Not in the plan

Chat, friends lists, email, notices pushed to a telephone, a telephone app, matching by skill, tables that rank one town against another, and any guard against cheating beyond replay, the charge kept on the server and the limits in the rules. A town's document is not split into rows until a measurement says it must be.

## To measure before trusting this part

- A whistle on the rented server with 24 residents' requests in the document. The figures above are a laptop's, with one person's requests.
- How often a replay in Node disagrees with a fight run in Safari, over a few hundred faces.
- How many requests a resident makes in a day. The cost table moves with it.
- In step 2, whether the share of faces won tells a resident who looks ahead from one who is good.
