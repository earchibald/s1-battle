# Overview

:::lede
This book is the second volume of the design, and it replaces the concept document wherever the two disagree. The concept described three places and about twenty-five systems, all of them unplayed. Since then the Offices, the town and the Deep have each been drafted, reviewed by two other models and revised, and some of that work has also been modelled or played on paper. The arena's simulator was run on each question it could answer. This overview summarises the result, with the detail in the other fourteen parts.

Numbers carry a tag: {measured} in the arena's simulator, {model} from a paper model with scripted players, {played} by blind playtesters, or {guess}. A decision I made on my own, without your instruction or a reviewer's proposal, is tagged {mine}.

Since the book was written, a prototype of the whole design has been built: a browser game under `works/` with one resident, up to 23 understudies standing in for neighbours, and every place in it. Building it settled some of my guesses, contradicted others and added rules the book did not have. Each part has been corrected, with {changed} on what the prototype altered and {new} on what it added. Its results come from headless simulation and from scripted testers driving a browser. I tag them {model} and keep {played} for people, none of whom has played it yet. [Evidence](#evidence) says what the prototype tested and what it cannot.
:::

## Aim

The Works is free to play and will never be a business, with no mechanics built to maximise time spent or money taken. You will cover modest service costs yourself, and if the game gets popular, people may contribute. What matters is the experience of playing: visits should be enjoyable, people should want to come back, and playing should help them find more in themselves and in one another.

Credits are play money, and real money cannot buy anything in the game. I have assumed that holds for contributors too {mine}. The prototype showed that credits also had little to buy inside the game: a scripted resident playing greedily earned about 19,400 cr in a first week {model}, and until the prices were raised everything on sale came to about 1,500 cr. [The visit](#visit) answers this, and the prototype now follows it {changed}. A credit is what the Company pays for a shift of a machine, about 45 cr. What the Company pays fell to a tenth and what a resident pays stands, so a claim fee of 300 cr is about seven shifts' work. A purse starts at 100 cr, and a keen first week now earns 1,246 to 1,372 cr {model}.

The schedule lets a resident step away without penalty. A visit takes two minutes and the bank holds a day's charge. Turning up pays no bonus, so a missed day costs only that day's play.

Running cost limits the design because you are paying the bill yourself. To keep the bill small, fights are deterministic and replay from a seed, opponents run on a small trained brain inside the game, and the clock ticks three times a day. The few features that would need a paid model call at each use are listed in the [Atlas](#atlas). Working without staff sets a similar limit on text: whatever needs writing has to be assembled from a stock of parts, drafted by a model to supplied facts (see [Voice and cast](#company)), or written by the residents themselves.

Choices are judged by whether people would make them again and whether they put residents in one another's way. The outside reviewers were briefed as designers of commercial online games, so they speak of retention, churn and sinks. I have taken their findings on where a design breaks, and weighed their remedies against this section.

This section was drafted by me and rewritten by Neon.

## The game

You own a small fighting machine built from 60 points of parts and a rule tree you wrote. While you are at work it hauls, scouts and stands guard on your orders, and once a week, at an hour your crew chose, it defends each line you hold in a public hearing. In the prototype the orders are a day sheet {new}: three boxes, one for each of the next three whistles, and a box holds one posting, which is work for the Company, your crew, a neighbour, the town or yourself. A posting costs no charge, a hold is 2 crates, and every posting in the town is settled at its whistle in the order of call. Charge is spent only in person, below, in the Offices and at the bench ([the visit](#visit)). In the prototype the bench came last. The morning's tests ran with one that changed only the machine's kind. The bench the book describes was fitted in the afternoon {new}: 60 points across ten parts, the techniques of the machine's kind, and a rule tree of up to ten rules with four conditions each. A watched trial bout costs 3 charge and tables which rules fired, fifty unwatched trials give a win rate at no charge, and fitting a changed build costs 6 charge. The engine's check and the yard's run it {model}. No person has built a machine on it. Your town is a small one at the gate of a factory the size of a country, which has kept running since its owners left.

The Schell reader supplied the theme: with the owners gone, the people at the gate make their own law and settle everything in the open. In practice that gives the game a single opponent, the Company. Its gangs hold every line at the start of an era, and the era ends with its Audit. The theme also rules out hidden help for a losing side and private deals in a hearing. The town starts with no mayor, and can found the office for itself.

## Who it is for

The book assumes a group of friends who share a Discord server, have jobs and like tinkering with a build and its rules. They can give the game two minutes on most days and an evening in some weeks. I have not checked that assumption with anyone. Each place suits a different taste. Hearings are for someone who likes having their build judged, and the Deep for someone with an evening to spend prospecting. The town suits those who want to belong and to show what they have made, and the Offices suit friends on voice. If the first three people to play all share one taste, build that place first.

## Places

| Place | Activity | Decision | Time | Played with |
|---|---|---|---|---|
| The Lines | Work the bench: change a rule, run fifty trial fights, read the win rate. Read the day sheet and fill its open boxes. | What to field on a hearing day against an entry you cannot see. Whose work your machine does at the next whistle. | Two minutes | Your crew, against other crews and the Company |
| The Deep | Ride down in a cab behind your machine. Move a chamber at a time, and at a face work the plant, aim the lamp and use your kit while the machine fights. | Which way on. At a face, which item of plant to work this beat, and when to signal the winder. | An evening, in pieces | Alone or a party of three |
| The town | Place your share of the scheme being built, a few crates with your name on them. | Where on the wall and beside whose crate. Before that, whether the posting that brought the crates should have gone to your crew. | Two minutes | Everyone in the town |
| The Offices | Play a turn: three beats each for you and a friend and one action for each tender, committed blind and then played out. | Who stands where and when to leave, with one saw between you to spend. | Twenty minutes | Friends on voice |

The last column is the design. In the prototype every place is played alone, beside understudies: there are no parties in the Deep, no pairs in the Offices and no real neighbours in the town {changed}. `?people=` sets how many of the 24 houses are occupied, 3, 6, 12 or 24, and the rest stand TO LET. An understudy has a temper that says how often it looks in, and it acts only at a whistle when it does, under a person's rules and from its own purse and store. A crew is a street of four. A crew-mate who files a claim may ask you to stand your machine in place of theirs, and if you do not press, theirs fights ([Neighbours](#neighbours)).

The places act on one another. Each horizon of the Deep holds a main, which the town sets by a weekly vote and which a resident who goes down to it can throw by hand for a day. Its setting changes rates on the working floors, what the town can build and which rooms of the Offices are open. A level reached, an official beaten or a machine brought up pays the resident who did it at once, and changes something for the town as more residents do the same ([Knock-on effects](#knockon)).

The clock is three whistles a day. A week has named days in the town, plus one hearing day for every line a crew holds, and an era runs for eight weeks with the Audit as its last fortnight. The prototype runs the same clock, with 27 charge arriving at each whistle and a bank of 81, and a whistle computes in about 9 ms {model}. In the morning's tests the prototype's Audit was a reset at the last whistle of week eight. The fortnight has been fitted since {new}. The Audit is posted on the Monday of week 7. From then a Company unit files against a held line at every whistle, and two at every whistle of week 8, starting at Class D and rising a class every six whistles. In week 8 the town passes one of three resolutions for the next era, and at the last whistle the town's picture is taken and kept. A line the Audit takes back is held to the gates by its unit, at that unit's class. Over ten seeds an unattended town went into the Audit holding a mean of 9 to 10 of its 12 lines and stood at the gates with 3 to 4 {model}.

## Goals and rewards

The yard shows your next goal at each span of time, and every goal pays in something you can point at afterwards.

| Span | Goals | What they pay |
|---|---|---|
| A visit | Fill a box on the day sheet. Move a win rate on the bench. Clear a chamber. | Credits and goods. An article with its docket. |
| A day | The next hearing on your docket, such as Line 9 at 14.00 | The line's output, a kill plate, and a line carved on the bench in the square |
| A week | Top out the scheme. Fill the train. Pass a practical. Deliver to a Monday lot. Win a prize on the Mayor's list. | Shares and a chair. One and a half times the gate price. A ticket. Tape or a pattern. Credits from the chest. |
| An era | Your crew's ambition. A horizon's pit official beaten. No. 1 Gate. A higher class certified. | The Fair's prize. A Pattern-shop piece. The era's Presentation piece. "Certified to Class E" on the machine's record. |
| Across eras | Your tickets, your kit and your house. The monument. An office founded by your town. | They are kept. The monument's height is seen from other towns, and founders go on a plaque. |

[Goals and rewards](#goals) has the full list, who sets each goal, and the Register of firsts. The rows above the last are wiped or reset at the Audit, and the last row is what a resident still has in their third era. The town's own goals are set partly by its residents: the Clerk picks the scheme, the Treasurer the commissions, and a Mayor, once the town has founded the office, a weekly list of prizes.

## Fairness

Only a 60-point machine and its rule tree go into a hearing. What you accumulate elsewhere (gear, tickets, standing orders, town buildings) works in the Deep, the Offices and the town, with no effect on a hearing floor. [Progression](#progress) lists six ways that rule could leak, one of them still open, and what is done about each.

The prototype broke the second sentence for a while {changed}. Brass from the Deep bought a second machine for the shed that could file and keep, and a slip that filed a lost claim again at no charge. Both are now as [Neighbours](#neighbours) decided: the re-entry slip is gone, and the shed's machine works below and on the floors and cannot file a claim or stand for a line. Punch tape still buys a report on whether a gang will file, which is knowledge about the Company and not about a neighbour. What brass and tape buy for other residents is a plate, a pattern of your machine that they can fight on the bench but never field, and the fee for their practical.

## Changes from the concept

| Subject | Concept | This book | Basis |
|---|---|---|---|
| The opponent | "The house" ran rival crews, set prices and took bets | The Company, whose gangs hold every line on day one. It files a claim on any line that no crew has challenged, and the wipe is its Audit. | {mine}, from the Schell reader's theme |
| Absent crews | Six away rules | One hearing a week per line, at an hour the holder chose, and one adjournment per line per era | {theirs:Schell reader}; not played |
| The counter-pick | A rota of three keepers | A duel with both entries sealed until the bell | {measured}: hearings of four machines were tried and rejected |
| Links between places | Goods flowed from the factory to the town, and the calendar opened everything else | Four mains set by the town's vote and thrown by hand, deeds that pay the resident at once and are counted for the town, old hands that come up to keep a hatch, a Company that answers the leading crew, and an era card that changes the shape of the next eight weeks | {mine}, written after your comment; reviewed once and rewritten |
| Goals | Rankings | A docket on the yard with goals for tonight, the week and the era, each stating its pay. A Register of firsts and records. Offices a town can found, each one a new source of goals. | {mine}; the last two written after your comment, and out for review |
| The bench | A separate page | On the yard, under the hearing it applies to | {theirs:Schell reader} |
| The Offices | Rooms with thirty-point fights | Turns of three beats in place of fights, with a night watchman walking his round, seals and crew visits. It has been through six versions. | {played}: twelve blind playtests |
| The town | Buildings bought from a list, and no mayor | The wall, with crates placed by hand, shares and bonds, three chairs, one by-law and a monument course in week eight. A mayoralty the town can found, whose holder posts a weekly prize list. | {model}; two reviews |
| The Deep | Machines sent to explore | A descent in person: twelve levels in four horizons, fights in beats at a face, plant to work, a kit in seven places on the cab, and gear in four grades with some pieces Registered as one of one | Reviewed twice. One fight has been measured in the simulator and played blind by two testers. |
| Exploring by machine | A scouting system | Runs on the working floors, in Lines. Hauling and charting are one action. In the prototype runs have gone for the day sheet's postings {changed}. | {model} |
| Trade | Counters priced as pools, five kinds of clue, pickets and tolls | A schedule of rates revised each Monday, finite docks and bins, wants posted with a date, and a board that leads with what changed. Junctions are held like lines. The prototype replaced the crew's run book with the day sheet: one posting a shift, three offers by asker, the crew's rows, and the order of call ([the visit](#visit)) {changed}. | {model}; reviewed once, and rewritten after it |
| Progression | Standing, a rating per verb | Five lanes, with tickets in four trades earned by scripted practicals. Standing orders cover automation and come with a list of what cannot be handed over. | Reviewed once |
| Betting | A fixed-odds book with house punters | The Tote: a pool and an early price, free markets for people present, and a slip that changes with the screen | Reviewed once. The prototype's book kept about 12 percent of turnover in the morning and 2.4 percent against a random punter after its prices were rebuilt, with a form reader about level with it {model} {changed} |
| Opponent strength | Unstated | Classes from A upward, each a fixed strength measured against the stock builds. The class is posted, and you choose your difficulty by where you go. | {measured} in part; see Opponents |
| Screens | A form with three numbers | One pattern (commit, play, result) and a drawing for each place | Wireframes, and now the prototype's screens, which follow them in layout and wording {changed} |
| Writing | The concept's voice | A voice guide, about ninety reference lines and a list of changed terms | {theirs:Neon}, three reviews. It still judges the prose machine-written; see Voice and cast. |

## What the prototype changed

The prototype was built in about two hours by eleven agents working from this book, then joined up and driven through a real browser by scripts. Thirteen headless check scripts passed at the end of that morning, one of which plays a scripted fortnight and asserts 29 joins between places. It has been widened since in four more rounds, the last two building [the visit](#visit) and [Neighbours](#neighbours) into every place, and the joins check now asserts 41 joins on the new rules {model}. The table lists what building it did to the design, and each row is set out in the part named.

| Subject | The book said | The prototype | Part |
|---|---|---|---|
| Your name | Unstated | You sign the letter of engagement, and that signature is your name. Until then the books call you "you". {new} | Goals |
| The first face | A scripted first visit | The first face is a taught set piece. A scripted tester who follows the strip wins about 80 in 100, and one who says nothing wins 49 {model}. {new} | The Deep |
| A crew | Friends who hold lines together | A street of four houses. A claim is filed with the filer's own machine, fee and charge, and the filer may ask one crew-mate to stand theirs in its place. One claim a crew at a hearing, none against a crew holding fewer lines, and a crew that lost a line may reply for it. A crew with no line files once a week without the fee. {changed} | Lines, Neighbours |
| Houses, people and lamps | Unstated | Six streets of four houses, `?people=` occupied and the rest TO LET. A lamp is lit while its resident has been seen in the last 21 whistles, and the person's is lit by a press that changes something, never by looking at a screen. Town jobs are cut into shares by hands, and counts and chairs go by lamps lit. Every resident has a purse and a store, and nobody spends what is a crew-mate's. {new} | Neighbours, The town |
| Junction tolls | Set by the holder up to a fifth of the dock rate, and paid to the holder | A flat 2 cr a crate at a junction another crew holds, paid into the town's chest with a tally kept for the holding crew. {changed} | Trade |
| Fire | Not in the book | A hearing fought with a flame lance may leave the line alight, making half, and the fire spreads unless the town has built the Fire Station. {new} | Lines, The town |
| The cage by notice | The first resident to throw a level's inset opens it to everyone | The notice stands for three shifts and is good for one free ride a shift. {changed} | The Deep, Knock-on |
| A stray with no line to go to | Unstated | It waits three shifts at the pit top, then dens beside any held line. I have since decided against the second half; see the next table. {new} | Knock-on |
| The Tote | Markets on posted fights | A market opens at the moment a claim is filed. The morning's book kept about 12 percent against a random punter, and today's 2.4 percent {model}. It now prices from trial fights of each machine as last seen in public, never a sealed entry, at a margin of 6 percent. Singles only, 100 cr a fight and 300 cr a week. Its own bouts take their seed at the bell, a hearing's seed is fixed when its docket closes, and the slip runs along the bottom of every other screen. {changed} | The Tote |
| Prices | Guesses in tens of credits | Multiplied tenfold in the morning to meet earnings, then set by [the visit](#visit)'s rule: what the Company or the chest pays falls to a tenth and what a resident pays stands. Claim fee 300 cr, charters 2,400 cr and up, a winder's check 40 cr, the Stores hatch for brass only. A purse starts at 100 cr, and the Induction card pays 40 cr a row and refunds the first claim's fee, about 680 cr with the purse. {changed} | Goals, Lines, The town |
| Pay for a posting | A band of pay for a charge, guessed | A posting on a Company ticket pays about 45 cr. Over three seeds at 6, 12 and 24 people a resident on Company tickets alone earns 969 to 1,064 cr a week, carrying the crew's own crates pays about 1.6 tickets and a hold of feed about 2.3, one fed line takes 29 in 100 of a crew's week, and a resident who visits once a day earns 92 to 96 in 100 of one who visits at every whistle {model}. A careful Offices visit pays about 35 cr. A descent with an operator brings 9 cr of salvage at Level 1 and 54 cr at Level 9 against the 40 cr check, with 1.1 to 2.8 brass. {changed} | Trade, The Offices, The Deep |
| The bench | Edit a rule, run fifty trials, read the win rate | Built as the book has it, with a table of which rules fired after each watched bout, and a form guide on the board sampled from the build you have fitted. {new} | Lines |
| The Audit | The last fortnight, in outline | A claim at every whistle from week 7, a class higher every six whistles, three resolutions to choose from, and the town's picture at the gates. The gate's own hearing, the winding-up, the Board Meeting and the by-law are not built. {new} | Atlas, Lines, Knock-on |
| The wall | A scheme picked by the Clerk | Nineteen schemes on a fixed plan. The largest shareholder of a scheme that tops out becomes Clerk and picks the next from three. Each scheme is cut for the town's hands, never under 12 crates, and a resident gives one share until Thursday 22.00 and a second from Friday 06.00. Over three seeds with the person idle an era tops out 4 or 5 schemes at 6 to 24 people and 2 to 4 at 3; with the person playing, 5 {model}. The monument's list takes credits all era. {changed} | The town |
| The Offices | A department of eight rooms | Nine departments on five floors, each with one thing of its own. The ground floor is open every night and the others open on a condition the town can meet. Pending files are closed by the town together. {new} | The Offices |
| The Deep below Level 3 | Deeper pays more | A rule of its own for each lower horizon, and salvage multiplied by horizon, 1, 1.4, 1.9 and 2.2, then paid at a tenth. A descent takes the machine with it and spends the next box of the day sheet, so an evening below turns time into brass and pays little in credits. {changed} | The Deep |
| The docket | Goals for tonight, the week and the era | The day sheet leads: the crew's rows, three offers by asker for the open box, and the whole board one press away. The Shift Report opens with what your posting did and a line on each offer passed over. A card for each resident leads with what stands between you, two stamps, the ask slips and a peg board. The morning's three Tonight cards are gone. {new} | Goals |
| Tickets | Four trades and the Foreman's, earned by scripted practicals | A ticket office, the ninth place: thirty tickets, each practical a set task done in the place itself, fees in brass and tape, three tape readers for everyone, and a neighbour who can stand by for a shift. A standing order rides only on a posting or press of yours at that whistle. {new} | Progression |

Building the prototype also showed me five faults, some in its rules and some in mine, and I have decided each {mine}. The parts named give the reasons, and the right-hand column is the prototype as I last read it.

| Decision | In the prototype |
|---|---|
| The Tote prices from what the public can know: history, the posted class and past builds. It never prices from sealed entries. A void fight returns its stakes, the Audit included. | Done. It prices from trial fights of each machine as last seen in public, with a certificate for one never seen, and reads no sealed entry. Open stakes are returned at the gates. |
| A standing order must not make the daily visit for you. The ration stands: three orders running at once for everyone, every ticket earned by its practical, and an order costing the charge the task costs by hand. The ticket that sent a run at a whistle of your choosing is withdrawn. | Done, by other means. Runs and Same run went with the day sheet, where boxes filled ahead do that work ([the visit](#visit)). A standing order rides only on a posting or press of the resident's own at that whistle, and the ticket office is joined to the places. |
| A stray dens only beside a line held by the crew of the resident who woke it. If that crew holds none, it goes back below after three shifts. A bystander is not charged for another crew's deed. | Not yet. After three shifts it dens beside any held line. |
| Old hands: two hatches open at a time, as the book had it. | Not yet. Every open horizon keeps a hatch open. |
| The kitchen and the Baths give no charge, because every resident has the same charge. The kitchen becomes a second show room. What the Baths give is open. | Done. Neither adds charge, and the kitchen has a dresser for ten articles. The Baths read the week's roll of the wall by name. |

Several things the book promises are not in the prototype: parties in the Deep, pairs in the Offices, and the Tote's free markets for people present. Real neighbours are the largest absence. The understudies act under a person's rules, which shows whether the rules work in a town of 3 or of 24, and nothing about whether neighbours make the game better.

## What has not been tested

Nobody who is a person has played the prototype. What follows in this section was written before it was built and still holds for play by people. The prototype has since run every system named here in simulation, which shows that the rules join up and roughly what they pay, and nothing about whether they are worth an evening {changed}.

Tickets, standing orders, the Tote, goals, founding and knock-on effects have been reviewed only, with no model and no playtest behind them, and hearing days have not been played. Of a descent, one fight has been measured and played, and the six changes that followed are untested. The sixth version of the Offices gives a visit a walk out worth planning, pays a lone visitor too little and a pair too much, and its watchman frightens nobody. Trade has been modelled and reviewed once, and its second version answers that review without having been checked again. Every playtest so far used language models as stand-ins, so people have yet to play any of it.

## Next step

I wrote here that five evenings on paper should come before anything was built. The prototype was built first {changed}. The next step is now for you to play it, and then for the three people who will be the first crew to play it while someone watches. The five evenings in [Evidence](#evidence) still stand for what one resident among understudies cannot show: a hearing day at a set hour with friends on voice, a wall built round a table, and a visit to the Offices as a pair. The [Atlas](#atlas) gives the build order, which now starts from a prototype of every slice and no finished one.
