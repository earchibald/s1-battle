# Building it for real

:::lede
The prototype is one browser page with one person in it, up to 23 understudies standing in for neighbours, and a clock that person presses. The game in the rest of this book is a town of about 24 people on a clock nobody presses, paid for out of one pocket and never sold. This part says how I would get from the first to the second: where the rules run, what has to happen at the same moment, what is stored, what it costs at 1, 40 and 400 towns, and the order to build it in. Nothing here is built. The timings were taken today from the prototype's code. The prices are from memory of published price lists and must be checked before anyone picks a host.
:::

## What there is to start from

The prototype's rules are functions with no screen in them, working on one plain JSON document (`WorldState` in `works/core/types.ts`) and a seed. `soundWhistle` in `works/core/world.ts` moves a town on one shift, and a script already runs a whole era under Node. The repository also holds a house server written for the arena (`server/`, served at `/api/v1`): Node, SQLite in WAL mode, sign-in with Discord, sessions, a ledger, a match engine that steps only when every seat has committed an input, three WebSockets, and seeds the house commits to before bets are taken. Most of what a town server needs is one of those two things.

I ran the prototype's code in Node on a laptop to get the numbers below {measured}. A cheap shared server core will be slower; I allow three times {guess}.

| What | Result |
|---|---|
| One whistle, one town | Mean 8.6 ms, median 6.2 ms, 19 in 20 under 26 ms, worst 61 ms, over 336 whistles (two eras) |
| Where a whistle's time goes | 2.5 s of the 2.9 s total was 445 full fights at 5.5 ms each. Everything else is about 1 ms a whistle |
| Full fights a whistle | Mean 1.3, most 7. Background fights are settled from a cached win chance and cost nothing |
| Forty towns sounded together | Median 273 ms for all forty, worst 1.2 s |
| One fight, machine against Company class | 7 ms to compute (19 in 20 under 14 ms). It lasts 37 s on the floor, 80 s for the longest in 20 |
| One face fight with orders | 9 beats (19 at most), 1.0 ms a beat, 8.7 ms in all |
| A face fight's record | Setup and every order: 232 bytes gzipped. Replaying it took 8.9 ms and gave the same end state in 60 of 60 |
| A town's state | 110 KB after week 1, 234 KB in week 7, 271 KB late in era 2. Gzipped, 20 to 41 KB. The Audit takes about 50 KB off |
| What the state is made of | Places 117 KB (the town 47, the Tote 27, the yard 17), notices 66 KB (capped at 400), the Register 29 KB |
| What a whistle writes | 6.7 notices, about 1.1 KB. Two eras came to 355 KB |
| Memory | Forty towns loaded at once used 60 MB of heap |

An era is 168 whistles, which at three a day is 56 days.

## Where authority lives

The server runs the whistle. Each town has a row with a due time; a loop wakes at 06.00, 14.00 and 22.00, loads each town's document, calls `soundWhistle`, and writes it back. Between whistles a resident's page sends intents: claim this line, post to this box, place this slip, lay this crate, stamp this deed. The server applies each one to the town's document through the same rule function the prototype's button calls, one at a time per town in order of arrival, and answers with the result. The page may run the same function first so the screen does not wait.

The other option is for pages to compute and the server to check by replay. I would not do it for the whistle. A whistle costs 26 ms of processor a day for a town, so there is no saving, and 24 pages would have to agree which of them computes.

What stops the cheating that matters is the charge meter and the day sheet kept on the server. A resident gets 27 charge a whistle and banks 81, every action in person is an intent that spends it, a machine has one box a whistle, which a posting fills at no charge ([the visit](#visit)), and the server refuses an intent the rules would refuse. A resident with developer tools can then do nothing a careful resident could not do in the same shifts, apart from seeing ahead, which the next two sections deal with.

The work this implies is in the rules, and it is the largest single job {mine}. The prototype has gone part of the way {changed}. Every resident has a purse and a store, read through `ctx.purse` and `ctx.held`, a posting names whose machine it is, and an understudy acts only at a whistle when it looks in, under the rules a person's press would meet. The person is still a separate `player` record, and the understudies still act inside each place's `onWhistle`. The real town has 24 records of the same shape, every rule takes the resident it acts for, and there is no simulated behaviour to move anywhere: under [Neighbours](#neighbours) a house is a person or it is empty, and the understudies stay in the prototype.

## What must happen at the same moment

Very little does.

| Thing | Same moment | How it runs |
|---|---|---|
| Claims, postings, slips, crates on the wall, votes, stamps | No | An intent over HTTP, settled at the whistle |
| Hearings and Tote bouts | No | The server fights them at the whistle. Residents watch afterwards as a replay from the seed, which is 37 s of floor time |
| A face fight alone, a descent alone | Only the resident and the beat | The page runs it. At the end it sends the setup and the order log; the server replays it and banks what the replay says |
| An Offices visit alone | The same | The same |
| A party in the Deep, a pair in the Offices | Yes | The server steps it. A beat is one step of the house's lockstep match: each seat commits an order, and at five seconds the server commits `wait` for a seat that has not |

Replaying every solo fight is cheap. If each resident fights six times a day {guess}, a town costs 1.3 s of processor a day and 400 towns cost about nine minutes.

I would have the server step shared visits and would not pass orders between pages through a relay {mine}. A step is 1 ms, the lockstep engine and its seat socket exist, the five-second beat hides a round trip of a few hundred milliseconds, and one authority removes the question of two pages disagreeing about the same fight. A resident who drops out is carried by their machine's own rules until they return.

One fault has to be fixed before replay can be trusted across browsers. A study of the arena in November ran 840 matches on each of three JavaScript engines. Each engine repeated itself exactly, but they differed in the last bit of `sin`, `cos`, `atan2`, `exp` and `hypot`, and in mixed tables the winner changed in 3 to 5 matches of 420. The simulator still calls those functions directly in several files. Chrome and Node share an engine, so three friends on Chrome should be safe, and step 1 can confirm it by counting replays that disagree. Safari is not safe, and an honest resident there would now and then be told a won face was lost. The fix sized then was about forty call sites moved to arithmetic the engines agree on.

## Seeds and foresight

The prototype makes every die roll from `hash(town seed, era, shift, tag)`, and the town seed is in the save. Anyone who reads it can compute the whistle's dice, a descent's floors and a visit's rooms. Fights are now harder to foresee {changed}: the Tote keeps a tape, a running hash of the town at each whistle and of each slip, and draws its own bouts' seeds from it at the bell, while a hearing's seed is fixed when its docket closes, three whistles before the bell, and the price and pool shut with it, so a slip can no longer turn it. The Audit's claims are sealed in the same way before they are heard. A seed fixed early can still be read from the save from then until the fight (see [The Tote](#tote)). The rule I would hold to {mine}: anything that pays out of another resident's pocket, or enters the Register ahead of another resident, must be impossible to foresee. What the Company pays one resident for their own work may be open once the charge for it is spent.

| Thing | In the prototype | In the real game |
|---|---|---|
| The whistle's dice: fires, strays, the Company's carters, the Tote's card | From the town seed in the save, which also drives the understudies' choices | From a secret for each town that never leaves the server, by the same derivation |
| Seeds for hearings and Tote bouts | A Tote bout's is drawn at its bell from the Tote's tape. A hearing's is fixed when its docket closes, so it can be read from then until the bell, with betting already shut | The fixture is posted with a commitment. The seed is made when betting closes from the secret and the ledger's head hash, and shown with the result. This is the house's existing scheme |
| Entries for a hearing | Readable | Kept in a private row until the hearing. The book already asks for sealed entries |
| A descent's or a visit's seed | Computable beforehand | Issued when the charge is spent, so it cannot be drawn again. After that the page knows it |
| The bench and practice bouts | Open | Open |

The descent's seed is a real hole. The book's own measurement is that an operator who looks three beats ahead wins every face, where a rule-of-thumb operator wins about two in three. A page that knows the seed can look ahead. I would ship it open and count: a resident who wins 48 of 50 faces is plain in the log {guess}. If it spoils the Register, faces that can set a record are stepped on the server like a shared one.

## The data model

A town is one document, stored as one row, with a single writer. The rules are written against one JSON object, 24 people act at human speed, and writing 40 KB to SQLite should take under a millisecond {guess}. Rows hold what is private, what is asked across towns, and what outlives the document.

| Table | Holds | Kept |
|---|---|---|
| `towns` | The document, the secret, the time zone, the next whistle due | While the town lives |
| `accounts`, `memberships` | A person, and which house in which town is theirs | For ever, until the person deletes the account |
| `intents` | Every intent in order, with who sent it and an idempotency key | This era and the last |
| `events` | Every notice: shift, place, cause, text. The Shift Report is the events since a resident's last visit. This replaces the list capped at 400 | This era and the last |
| `sealed` | Hearing entries, slips before the close | Until opened |
| `fights` | Setup, seed and order log of each fight | This era and the last, or for ever if an article's docket cites it |
| `register` | First, second and third of each deed | For ever |
| `houses` | Articles with their dockets, brass plates | For ever |
| `eras` | The document as it stood at each Audit, gzipped | For ever |

The Audit is one transaction: copy the document into `eras`, write the Register and the houses, call the whistle that clears balances, and cut the logs from two eras back. A snapshot, the secret and the intent log replay a whole era, so a dispute or a fault can be reproduced exactly. A kill plate on a mantelpiece can replay its hearing for ever from a quarter of a kilobyte.

The prototype now keeps a purse and a store for every resident, and with 24 people's postings and slips in it I expect a live document of 300 to 500 KB, the logs at about 10 MB a town an era, and the permanent record at about 0.1 MB a town an era {guess}.

## Who lives in a town

There is no staff and no money, so entry runs on invitations {mine}.

- **Signing in.** Discord sign-in exists in the house and keeps only an id and a display name. I would add passkeys for everyone else. No email addresses and no passwords, so there is nothing to send and little to leak.
- **Founding.** A person founds a town and names its time zone. The whistles sound at 06.00, 14.00 and 22.00 there. Every other house stands empty with a board that says TO LET. I first had the Company's relief hold them; [Neighbours](#neighbours) removed it, because a name that is not a person makes every name suspect {changed}. The Company's gangs, docks, bins and carters, under its own name, give a small town its fights and its traffic.
- **Joining.** Each resident has two invitation slips an era. A slip gives its bearer an empty house. The newcomer arrives with their own machine, a share of each town job open to them, whatever their street holds, and, if their crew holds no line, one claim a week free of the fee. Their card remembers who signed them on.
- **Absence.** Nobody plays for a resident who is away. Their machine keeps their line as last fitted, their lamp goes out after 21 whistles unseen, and crew-mates may relieve the keeper with their own machine or fetch a dock share that has stood three whistles. When they come back, the return report says who did what. Nothing is taken from them.
- **Leaving.** A house not visited for a whole era is listed as empty at the Audit and can be given by slip. Its front room stays in the record, and the person can come back to any empty house.
- **Later.** A housing list for people with no invitation, filled oldest first into towns with empty houses.

## Conduct

Stamps and printed forms leave nothing to moderate in ordinary play. Three things remain.

1. **Names.** A resident's name, a machine's name and a town's name are the only text a person types. I would compose all three from the Company's lists, two words from a few hundred each {mine}, which leaves the operator no list of banned words to keep up.
2. **Mechanical spite.** One resident can claim against the same neighbour every week or stamp them fifty times. Limits deal with stamps (OBLIGED only from the resident a deed was done for or their crew, COMMENDED three a week), and [Neighbours](#neighbours) limits a crew to one claim a hearing and none against a crew holding fewer lines. A shut door makes a neighbour's slips lapse. For the rest a town needs a way to part with someone without an operator: a motion at the weekly meeting to give a house up, carried by two thirds of residents seen that week. This is a design question I am raising here {mine}, and the book does not yet answer it.
3. **The operator.** Deleting an account is a button. What cannot be a button is a town damaged by a fault, a restore from backup, and one mailbox for legal notices. I would budget an hour a week at 40 towns {guess}.

## Hosting and cost

The load I assumed {guess}: a resident visits three times a day and makes 60 requests; a visit fetches the town, 20 to 41 KB gzipped; logs are kept for two eras.

| | 1 town | 40 towns, 960 people | 400 towns, 9,600 people |
|---|---|---|---|
| Whistle compute a day | 26 ms | 0.8 s {measured} | 8 s |
| Replay checks a day | 1.3 s | 52 s | 9 min |
| Requests a month | 43,000 | 1.7 million | 17 million |
| Storage | 20 MB | 0.8 GB | 8 GB |
| Bandwidth a month | 0.2 GB | 7 GB | 70 GB |

Every one of those is small. Three ways to host it, in US dollars a month, with a dollar for a domain in each:

| Host | 1 town | 40 towns | 400 towns | Notes |
|---|---|---|---|---|
| A small VPS with SQLite (2 shared cores, 4 GB, 40 GB disk, about $5) and nightly copies to object storage | 6 | 6 | 6 to 12 | The house server runs on it as it is. 400 towns may want the next size up |
| Cloudflare Workers with one Durable Object a town ($5 plan) | 6 | 6 | about 12 | A town maps onto an object with its own SQLite, an alarm for the whistle and sockets that sleep. The free plan's processor limit is under one whistle. At 400 towns, requests and storage run a few dollars over what is included |
| A serverless Postgres with scheduled functions (Supabase as the example) | 1 | 26 | 26 to 56 | The free tier's 500 MB lasts one town. The paid plan is $25, and 17 million function calls would add about $30 unless reads go straight to the database |

All of these are {guess} until checked against current price lists.

I would take the VPS {mine}. The house runs there unchanged, three whistles a day is a timer and a loop, and the bill is flat. A flat bill matters most when one person pays it: a fault or a crawler cannot run up a meter. The price of that choice is one machine to patch and one person to notice it is down. The game forgives an outage. A late whistle is sounded late and gives the same result, and only a shared visit in progress is lost. Durable Objects are my second choice and the better fit on paper. Moving there means another storage interface and processor limits around fights, and I would do it only if looking after the machine became a chore.

## Build order

Each step can be shipped and played before the next is started.

1. **Three friends, five evenings.** One town on the house server. The `player` becomes 24 records, three held by people who open a link with a token in it, and 21 houses to let. The server holds the document and sounds a whistle every 20 minutes from 19.00 to 21.00 {mine}, so an evening is two days of the town. Intents for the yard, trade and the Tote; faces run on the page and are replayed. Pages poll every 30 seconds. It proves whether neighbours make the game better, which is the book's largest untested claim, and whether the one-player rules survive becoming 24.
2. **The real clock.** Whistles at 06.00, 14.00 and 22.00, late whistles caught up after an outage, the lamp and the return report for absence, the Shift Report read from `events`. It proves that people come back to an eight-hour clock.
3. **Sealed seeds.** The town secret, commitments on fixtures, sealed entries, the arithmetic fix for other browsers. It proves the Tote and hearings cannot be foreseen and that an era replays from its log.
4. **Identity and entry.** Sign-in, slips, a newcomer in an empty house, leaving. A second and a third town. It proves a town can fill and lose people with nobody administering it.
5. **Together.** The party face and the Offices pair on the lockstep socket. It proves the five-second beat holds over a network and shows how often two residents are there at once.
6. **The Audit and the record.** Era snapshots, the permanent Register and houses, a practised restore from backup, a page for the operator. It proves an era ends cleanly.
7. **The housing list**, and growth towards 40 towns. It proves the cost table.

## What I would not build, and what to measure first

I would not build chat, friends lists, email, push notifications, a phone app, matching by skill, tables that rank towns against each other, a second region, or any guard against cheating beyond replay, the charge meter and limits per shift. I would not build the Discord Activity until step 5 has shown that people meet in the game at all. I would not split a town's document into rows until a measurement says it has to be.

Four things to measure before trusting this part:

- A whistle on the actual server with 24 residents' intents in the document. My figures are a laptop and one person's intents.
- Replay agreement between Node and Safari on a few hundred faces, before and after the arithmetic fix.
- How many requests a resident really makes in a day. The cost table moves with it, and 60 is a guess.
- In step 1, whether a face win rate separates a resident who looks ahead from one who is good.
