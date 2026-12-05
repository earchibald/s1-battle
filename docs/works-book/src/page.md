# Overview

:::lede
This book is the second volume of the design, and it replaces the concept document wherever the two disagree. The concept described three places and about twenty-five systems, all of them unplayed. Since then the Offices, the town and the Deep have each been drafted, reviewed by two other models and revised, and some of that work has also been modelled or played on paper. The arena's simulator was run on each question it could answer. This overview summarises the result, with the detail in the other fourteen parts.

Numbers carry a tag: {measured} in the arena's simulator, {model} from a paper model with scripted players, {played} by blind playtesters, or {guess}. A decision I made on my own, without your instruction or a reviewer's proposal, is tagged {mine}.

Since the book was written, a prototype of the whole design has been built: a browser game under `works/` with one resident, 23 simulated neighbours and every place in it. Building it settled some of my guesses, contradicted others and added rules the book did not have. Each part has been corrected, with {changed} on what the prototype altered and {new} on what it added. Its results come from headless simulation and from scripted testers driving a browser. I tag them {model} and keep {played} for people, none of whom has played it yet. [Evidence](#evidence) says what the prototype tested and what it cannot.
:::

## Aim

The Works is free to play and will never be a business, with no mechanics built to maximise time spent or money taken. You will cover modest service costs yourself, and if the game gets popular, people may contribute. What matters is the experience of playing: visits should be enjoyable, people should want to come back, and playing should help them find more in themselves and in one another.

Credits are play money, and real money cannot buy anything in the game. I have assumed that holds for contributors too {mine}. The prototype shows that credits also have little to buy inside the game: a scripted resident playing greedily earned about 19,400 cr in a first week {model}, and until the prices were raised everything on sale came to about 1,500 cr. What credits are for is an open question ([Evidence](#evidence)) {changed}.

The schedule lets a resident step away without penalty. A visit takes two minutes and the bank holds a day's charge. Turning up pays no bonus, so a missed day costs only that day's play.

Running cost limits the design because you are paying the bill yourself. To keep the bill small, fights are deterministic and replay from a seed, opponents run on a small trained brain inside the game, and the clock ticks three times a day. The few features that would need a paid model call at each use are listed in the [Atlas](#atlas). Working without staff sets a similar limit on text: whatever needs writing has to be assembled from a stock of parts, drafted by a model to supplied facts (see [Voice and cast](#company)), or written by the residents themselves.

Choices are judged by whether people would make them again and whether they put residents in one another's way. The outside reviewers were briefed as designers of commercial online games, so they speak of retention, churn and sinks. I have taken their findings on where a design breaks, and weighed their remedies against this section.

This section was drafted by me and rewritten by Neon.

## The game

You own a small fighting machine built from 60 points of parts and a rule tree you wrote. While you are at work it hauls, scouts and stands guard on your orders, and once a week, at an hour your crew chose, it defends each line you hold in a public hearing. In the prototype the bench came last. The morning's tests ran with one that changed only the machine's kind. The bench the book describes was fitted in the afternoon {new}: 60 points across ten parts, the techniques of the machine's kind, and a rule tree of up to ten rules with four conditions each. A watched trial bout costs 3 charge and tables which rules fired, fifty unwatched trials give a win rate at no charge, and fitting a changed build costs 6 charge. The engine's check and the yard's run it {model}. No person has built a machine on it. Your town is a small one at the gate of a factory the size of a country, which has kept running since its owners left.

The Schell reader supplied the theme: with the owners gone, the people at the gate make their own law and settle everything in the open. In practice that gives the game a single opponent, the Company. Its gangs hold every line at the start of an era, and the era ends with its Audit. The theme also rules out hidden help for a losing side and private deals in a hearing. The town starts with no mayor, and can found the office for itself.

## Who it is for

The book assumes a group of friends who share a Discord server, have jobs and like tinkering with a build and its rules. They can give the game two minutes on most days and an evening in some weeks. I have not checked that assumption with anyone. Each place suits a different taste. Hearings are for someone who likes having their build judged, and the Deep for someone with an evening to spend prospecting. The town suits those who want to belong and to show what they have made, and the Offices suit friends on voice. If the first three people to play all share one taste, build that place first.

## Places

| Place | Activity | Decision | Time | Played with |
|---|---|---|---|---|
| The Lines | Work the bench: change a rule, run fifty trial fights, read the win rate. Read the board and send a run. | What to field on a hearing day against an entry you cannot see. Which run in your crew's book is worth sending today. | Two minutes | Your crew, against other crews and the Company |
| The Deep | Ride down in a cab behind your machine. Move a chamber at a time, and at a face work the plant, aim the lamp and use your kit while the machine fights. | Which way on. At a face, which item of plant to work this beat, and when to signal the winder. | An evening, in pieces | Alone or a party of three |
| The town | Place a crate on the wall of the scheme being built, with your name on it. | Where on the wall and beside whose crate. Before that, whether the crate should have been a part for your machine. | Two minutes | Everyone in the town |
| The Offices | Play a turn: three beats each for you and a friend and one action for each tender, committed blind and then played out. | Who stands where and when to leave, with one saw between you to spend. | Twenty minutes | Friends on voice |

The last column is the design. In the prototype every place is played alone, beside simulated residents: there are no parties in the Deep, no pairs in the Offices and no real neighbours in the town, and a crew-mate is a name whose claims your machine fights {changed}.

The places act on one another. Each horizon of the Deep holds a main, which the town sets by a weekly vote and which a resident who goes down to it can throw by hand for a day. Its setting changes rates on the working floors, what the town can build and which rooms of the Offices are open. A level reached, an official beaten or a machine brought up pays the resident who did it at once, and changes something for the town as more residents do the same ([Knock-on effects](#knockon)).

The clock is three whistles a day. A week has named days in the town, plus one hearing day for every line a crew holds, and an era runs for eight weeks with the Audit as its last fortnight. The prototype runs the same clock, with 27 charge arriving at each whistle and a bank of 81, and a whistle computes in about 9 ms {model}. In the morning's tests the prototype's Audit was a reset at the last whistle of week eight. The fortnight has been fitted since {new}. The Audit is posted on the Monday of week 7. From then a Company unit files against a held line at every whistle, and two at every whistle of week 8, starting at Class D and rising a class every six whistles. In week 8 the town passes one of three resolutions for the next era, and at the last whistle the town's picture is taken and kept. Over ten seeds an unattended town went into the Audit holding 7 to 12 of its 12 lines and stood at the gates with 3 to 5 {model}.

## Goals and rewards

The yard shows your next goal at each span of time, and every goal pays in something you can point at afterwards.

| Span | Goals | What they pay |
|---|---|---|
| A visit | Send the best run in the book. Move a win rate on the bench. Clear a chamber. | Credits and goods. An article with its docket. |
| A day | The next hearing on your docket, such as Line 9 at 14.00 | The line's output, a kill plate, and a line carved on the bench in the square |
| A week | Top out the scheme. Fill the train. Pass a practical. Deliver to a Monday lot. Win a prize on the Mayor's list. | Shares and a chair. One and a half times the gate price. A ticket. Tape or a pattern. Credits from the chest. |
| An era | Your crew's ambition. A horizon's pit official beaten. No. 1 Gate. A higher class certified. | The Fair's prize. A Pattern-shop piece. The era's Presentation piece. "Certified to Class E" on the machine's record. |
| Across eras | Your tickets, your kit and your house. The monument. An office founded by your town. | They are kept. The monument's height is seen from other towns, and founders go on a plaque. |

[Goals and rewards](#goals) has the full list, who sets each goal, and the Register of firsts. The rows above the last are wiped or reset at the Audit, and the last row is what a resident still has in their third era. The town's own goals are set partly by its residents: the Clerk picks the scheme, the Treasurer the commissions, and a Mayor, once the town has founded the office, a weekly list of prizes.

## Fairness

Only a 60-point machine and its rule tree go into a hearing. What you accumulate elsewhere (gear, tickets, standing orders, town buildings) works in the Deep, the Offices and the town, with no effect on a hearing floor. [Progression](#progress) lists six ways that rule could leak, one of them still open, and what is done about each.

The prototype breaks the second sentence in a small way {changed}. Brass from the Deep buys a second machine for the shed and a slip that files a lost claim again at no charge, and punch tape from the Offices buys a report on whether a gang will file. None of them alters the 60 points or the rule tree. They do give a resident who goes below more filings and more knowledge than one who does not. They were put in because brass and tape had nothing else to buy, and I would not keep them without your say.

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
| Exploring by machine | A scouting system | Runs on the working floors, in Lines. Hauling and charting are one action. | {model} |
| Trade | Counters priced as pools, five kinds of clue, pickets and tolls | A schedule of rates revised each Monday, finite docks and bins, wants posted with a date, a board that leads with what changed, and a run book shared by the crew. Junctions are held like lines. | {model}; reviewed once, and rewritten after it |
| Progression | Standing, a rating per verb | Five lanes, with tickets in four trades earned by scripted practicals. Standing orders cover automation and come with a list of what cannot be handed over. | Reviewed once |
| Betting | A fixed-odds book with house punters | The Tote: a pool and an early price, free markets for people present, and a slip that changes with the screen | Reviewed once. The prototype's book kept about 12 percent of turnover {model} {changed} |
| Opponent strength | Unstated | Classes from A upward, each a fixed strength measured against the stock builds. The class is posted, and you choose your difficulty by where you go. | {measured} in part; see Opponents |
| Screens | A form with three numbers | One pattern (commit, play, result) and a drawing for each place | Wireframes, and now the prototype's screens, which follow them in layout and wording {changed} |
| Writing | The concept's voice | A voice guide, about ninety reference lines and a list of changed terms | {theirs:Neon}, three reviews. It still judges the prose machine-written; see Voice and cast. |

## What the prototype changed

The prototype was built in about two hours by eleven agents working from this book, then joined up and driven through a real browser by scripts. Thirteen headless check scripts passed at the end of that morning, one of which plays a scripted fortnight and asserts 29 joins between places. It has been widened since by agents still at work on it, so some of what follows describes a place in the middle of being changed. The table lists what building it did to the design, and each row is set out in the part named.

| Subject | The book said | The prototype | Part |
|---|---|---|---|
| Your name | Unstated | You sign the letter of engagement, and that signature is your name. Until then the books call you "you". {new} | Goals |
| The first face | A scripted first visit | The first face is a taught set piece. A scripted tester who follows the strip wins about 80 in 100, and one who says nothing wins 49 {model}. {new} | The Deep |
| A crew | Friends who hold lines together | Simulated crew-mates file claims of their own, and your machine fights them. {new} | Lines |
| Junction tolls | Set by the holder up to a fifth of the dock rate, and paid to the holder | A flat 2 cr a crate at a junction another crew holds. A toll taken at your own crew's junction goes to the town's chest, and the crew keeps the tally. {changed} | Trade |
| Fire | Not in the book | A hearing fought with a flame lance may leave the line alight, making half, and the fire spreads unless the town has built the Fire Station. {new} | Lines, The town |
| The cage by notice | The first resident to throw a level's inset opens it to everyone | The notice stands for three shifts and is good for one free ride a shift. {changed} | The Deep, Knock-on |
| A stray with no line to go to | Unstated | It waits three shifts at the pit top, then dens beside any held line. I have since decided against the second half; see the next table. {new} | Knock-on |
| The Tote | Markets on posted fights | A market opens at the moment a claim is filed. The morning's book kept about 12 percent against a random punter {model}, and its margin has since been cut. Its own bouts take their seed at the bell, from a running hash of the town, and the slip runs along the bottom of every other screen. {changed} | The Tote |
| Prices | Guesses in tens of credits | Multiplied tenfold to meet earnings: claim fee 300 cr, charters 2,400 cr and up, the Tote's limit 500 cr a fight, starting purse 600 cr. Not tried in play. {changed} | Goals, Lines, The town |
| Pay for a charge | A band, guessed | In the morning's tests: trade 22 to 30 cr, the Offices 28 to 36 cr plus tape, Levels 1 to 3 of the Deep 26 to 35 cr plus brass, a held line 40 to 50 cr {model}. Every one of these has been retuned since and was still moving when I last ran the check, which gave trade 22 to 44, the Offices 22 to 42 and a held line 26 to 33. {changed} | Each place |
| The bench | Edit a rule, run fifty trials, read the win rate | Built as the book has it, with a table of which rules fired after each watched bout, and a form guide on the board sampled from the build you have fitted. {new} | Lines |
| The Audit | The last fortnight, in outline | A claim at every whistle from week 7, a class higher every six whistles, three resolutions to choose from, and the town's picture at the gates. The gate's own hearing, the winding-up, the Board Meeting and the by-law are not built. {new} | Atlas, Lines, Knock-on |
| The wall | A scheme picked by the Clerk | Nineteen schemes on a fixed plan. The largest shareholder of a scheme that tops out becomes Clerk and picks the next from three. Two scarce goods slow the wall, so that an unattended town has 12 to 16 schemes up after three eras, and one with a resident placing three crates a day finishes in the third {model}. A monument follows the wall. {changed} | The town |
| The Offices | A department of eight rooms | Nine departments on five floors, each with one thing of its own. The ground floor is open every night and the others open on a condition the town can meet. Pending files are closed by the town together. {new} | The Offices |
| The Deep below Level 3 | Deeper pays more | A rule of its own for each lower horizon, and salvage multiplied by horizon. The multipliers were 1.8, 3.4 and 6 and are being cut to about 1.4, 1.9 and 2.2, so that depth pays whoever brings the machine home about what a good hauler earns and a machine sent alone less {model}. {changed} | The Deep |
| The docket | Goals for tonight, the week and the era | Three cards for tonight's charge, the rest folded away, a card for each resident, stamps that come back to you, and on Mondays the week in the town. {new} | Goals |
| Tickets | Four trades and the Foreman's, earned by scripted practicals | Being built as I write: thirty tickets, each practical a set task done in the place itself, fees in brass and tape, three tape readers for everyone, and a neighbour who can stand by for a shift. Eleven work through the ticket office alone and the rest wait on their places. Not yet joined to the game. {new} | Progression |

Building the prototype also showed me five faults, some in its rules and some in mine, and I have decided each {mine}. The parts named give the reasons, and the right-hand column is the prototype as I last read it.

| Decision | In the prototype |
|---|---|
| The Tote prices from what the public can know: history, the posted class and past builds. It never prices from sealed entries. A void fight returns its stakes, the Audit included. | Done this afternoon. It prices from the catalogue's chance for each kind and posted class, moved by a certificate, and reads no build. Open stakes are returned at the gates. |
| A standing order must not make the daily visit for you. The ration stands: three orders running at once for everyone, Same run given to all and sent by one press, every other ticket earned by its practical, and an order costing the charge the task costs by hand. The ticket that sent a run at a whistle of your choosing is withdrawn. | Being built. Trade's standing order still sends the run at every whistle unasked. The press is being fitted to the run book, and the ticket office with its readers is written and not yet joined. |
| A stray dens only beside a line held by the crew of the resident who woke it. If that crew holds none, it goes back below after three shifts. A bystander is not charged for another crew's deed. | Not yet. After three shifts it dens beside any held line. |
| Old hands: two hatches open at a time, as the book had it. | Not yet. Every open horizon keeps a hatch open. |
| The kitchen and the Baths give no charge, because every resident has the same charge. The kitchen becomes a second show room. What the Baths give is open. | Not yet. The kitchen adds 6 to the bank and the Baths fill it. |

Several things the book promises are not in the prototype: parties in the Deep, pairs in the Offices, steering a run hall by hall, and the Tote's free markets for people present. Tickets and their practicals are being built. Real neighbours are the largest absence.

## What has not been tested

Nobody who is a person has played the prototype. What follows in this section was written before it was built and still holds for play by people. The prototype has since run every system named here in simulation, which shows that the rules join up and roughly what they pay, and nothing about whether they are worth an evening {changed}.

Tickets, standing orders, the Tote, goals, founding and knock-on effects have been reviewed only, with no model and no playtest behind them, and hearing days have not been played. Of a descent, one fight has been measured and played, and the six changes that followed are untested. The sixth version of the Offices gives a visit a walk out worth planning, pays a lone visitor too little and a pair too much, and its watchman frightens nobody. Trade has been modelled and reviewed once, and its second version answers that review without having been checked again. Every playtest so far used language models as stand-ins, so people have yet to play any of it.

## Next step

I wrote here that five evenings on paper should come before anything was built. The prototype was built first {changed}. The next step is now for you to play it, and then for the three people who will be the first crew to play it while someone watches. The five evenings in [Evidence](#evidence) still stand for what one resident among simulated neighbours cannot show: a hearing day at a set hour with friends on voice, a wall built round a table, and a visit to the Offices as a pair. The [Atlas](#atlas) gives the build order, which now starts from a prototype of every slice and no finished one.
