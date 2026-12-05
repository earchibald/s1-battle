# Overview

:::lede
This book is the second volume of the design, and it replaces the concept document wherever the two disagree. The concept described three places and about twenty-five systems, all of them unplayed. Since then the Offices, the town and the Deep have each been drafted, reviewed by two other models and revised, and some of that work has also been modelled or played on paper. The arena's simulator was run on each question it could answer. This overview summarises the result, with the detail in the other fourteen parts.

Numbers carry a tag: {measured} in the arena's simulator, {model} from a paper model with scripted players, {played} by blind playtesters, or {guess}. A decision I made on my own, without your instruction or a reviewer's proposal, is tagged {mine}.
:::

## Aim

The Works is free to play and will never be a business, with no mechanics built to maximise time spent or money taken. You will cover modest service costs yourself, and if the game gets popular, people may contribute. What matters is the experience of playing: visits should be enjoyable, people should want to come back, and playing should help them find more in themselves and in one another.

Credits are play money, and real money cannot buy anything in the game. I have assumed that holds for contributors too {mine}.

The schedule lets players step away without penalty. A visit takes two minutes and the bank holds a day's charge. Turning up pays no bonus, so a missed day costs only that day's play.

Running cost limits the design because you are paying the bill yourself. To keep the bill small, fights are deterministic and replay from a seed, opponents run on a small trained brain inside the game, and the clock ticks three times a day. The few features that would need a paid model call at each use are listed in the [Atlas](#atlas). Working without staff sets a similar limit on text: whatever needs writing has to be assembled from a stock of parts, drafted by a model to supplied facts (see [Voice and cast](#company)), or written by the residents themselves.

Choices are judged by whether people would make them again and whether they put residents in one another's way. The outside reviewers were briefed as designers of commercial online games, so they speak of retention, churn and sinks. I have taken their findings on where a design breaks, and weighed their remedies against this section.

This section was drafted by me and rewritten by Neon.

## The game

You own a small fighting machine built from 60 points of parts and a rule tree you wrote. While you are at work it hauls, scouts and stands guard on your orders, and once a week, at an hour your crew chose, it defends each line you hold in a public hearing. Your town is a small one at the gate of a factory the size of a country, which has kept running since its owners left.

The Schell reader supplied the theme: with the owners gone, the people at the gate make their own law and settle everything in the open. In practice that gives the game a single opponent, the Company. Its gangs hold every line at the start of an era, and the era ends with its Audit. The theme also rules out hidden help for a losing side and private deals in a hearing. The town starts with no mayor, and can found the office for itself.

## Players

The book assumes a group of friends who share a Discord server, have jobs and like tinkering with a build and its rules. They can give the game two minutes on most days and an evening in some weeks. I have not checked that assumption with anyone. Each place suits a different taste. Hearings are for someone who likes having their build judged, and the Deep for someone with an evening to spend prospecting. The town suits those who want to belong and to show what they have made, and the Offices suit friends on voice. If the first three players all share one taste, build that place first.

## Places

| Place | Activity | Decision | Time | Played with |
|---|---|---|---|---|
| The Lines | Work the bench: change a rule, run fifty trial fights, read the win rate. Read the board and send a run. | What to field on a hearing day against an entry you cannot see. Which run in your crew's book is worth sending today. | Two minutes | Your crew, against other crews and the Company |
| The Deep | Ride down in a cab behind your bot. Move a chamber at a time, and at a face work the plant, aim the lamp and use your kit while the bot fights. | Which way on. At a face, which item of plant to work this beat, and when to signal the winder. | An evening, in pieces | Alone or a party of three |
| The town | Place a crate on the wall of the scheme being built, with your name on it. | Where on the wall and beside whose crate. Before that, whether the crate should have been a bot part. | Two minutes | Everyone in the town |
| The Offices | Play a turn: three beats each for you and a friend and one action for each tender, committed blind and then played out. | Who stands where and when to leave, with one saw between you to spend. | Twenty minutes | Friends on voice |

The places act on one another. Each horizon of the Deep holds a main, which the town sets by a weekly vote and which a player who goes down to it can throw by hand for a day. Its setting changes rates on the working floors, what the town can build and which rooms of the Offices are open. A level reached, an official beaten or a machine brought up pays the player who did it at once, and changes something for the town as more residents do the same ([Knock-on effects](#knockon)).

The clock is three whistles a day. A week has named days in the town, plus one hearing day for every line a crew holds, and an era runs for eight weeks with the Audit as its last fortnight.

## Goals and rewards

The yard shows your next goal at each span of time, and every goal pays in something you can point at afterwards.

| Span | Goals | What they pay |
|---|---|---|
| A visit | Send the best run in the book. Move a win rate on the bench. Clear a chamber. | Credits and goods. An article with its docket. |
| A day | The next hearing on your docket, such as Line 9 at 16.00 | The line's output, a kill plate, and a line carved on the bench in the square |
| A week | Top out the scheme. Fill the train. Pass a practical. Deliver to a Monday lot. Win a prize on the Mayor's list. | Shares and a chair. One and a half times the gate price. A ticket. Tape or a pattern. Credits from the chest. |
| An era | Your crew's ambition. A horizon's pit official beaten. No. 1 Gate. A higher class certified. | The Fair's prize. A Pattern-shop piece. The era's Presentation piece. "Certified to Class E" on the bot's record. |
| Across eras | Your tickets, your kit and your house. The monument. An office founded by your town. | They are kept. The monument's height is seen from other towns, and founders go on a plaque. |

[Goals and rewards](#goals) has the full list, who sets each goal, and the Register of firsts. The rows above the last are wiped or reset at the Audit, and the last row is what a player still has in their third era. The town's own goals are set partly by its residents: the Clerk picks the scheme, the Treasurer the commissions, and a Mayor, once the town has founded the office, a weekly list of prizes.

## Fairness

Only a 60-point bot and its rule tree go into a hearing. What you accumulate elsewhere (gear, tickets, standing orders, town buildings) works in the Deep, the Offices and the town, with no effect on a hearing floor. [Progression](#progress) lists six ways that rule could leak, one of them still open, and what is done about each.

## Changes from the concept

| Subject | Concept | This book | Basis |
|---|---|---|---|
| The opponent | "The house" ran rival crews, set prices and took bets | The Company, whose gangs hold every line on day one. It files a claim on any line that no crew has challenged, and the wipe is its Audit. | {mine}, from the Schell reader's theme |
| Absent crews | Six away rules | One hearing a week per line, at an hour the holder chose, and one adjournment per line per era | {theirs:Schell reader}; not played |
| The counter-pick | A rota of three keepers | A duel with both entries sealed until the bell | {measured}: four-bot hearings were tried and rejected |
| Links between places | Goods flowed from the factory to the town, and the calendar opened everything else | Four mains set by the town's vote and thrown by hand, deeds that pay the player at once and are counted for the town, old hands that come up to keep a hatch, a Company that answers the leading crew, and an era card that changes the shape of the next eight weeks | {mine}, written after your comment; reviewed once and rewritten |
| Goals | Rankings | A docket on the yard with goals for tonight, the week and the era, each stating its pay. A Register of firsts and records. Offices a town can found, each one a new source of goals. | {mine}; the last two written after your comment, and out for review |
| The bench | A separate page | On the yard, under the hearing it applies to | {theirs:Schell reader} |
| The Offices | Rooms with thirty-point fights | Turns of three beats in place of fights, with a night watchman walking his round, seals and crew visits. It has been through six versions. | {played}: twelve blind playtests |
| The town | Buildings bought from a list, and no mayor | The wall, with crates placed by hand, shares and bonds, three chairs, one by-law and a monument course in week eight. A mayoralty the town can found, whose holder posts a weekly prize list. | {model}; two reviews |
| The Deep | Robots sent to explore | A descent in person: twelve levels in four horizons, fights in beats at a face, plant to work, a kit in seven places on the cab, and gear in four grades with some pieces Registered as one of one | Reviewed twice. One fight has been measured in the simulator and played blind by two testers. |
| Exploring by robot | A scouting system | Runs on the working floors, in Lines. Hauling and charting are one action. | {model} |
| Trade | Counters priced as pools, five kinds of clue, pickets and tolls | A schedule of rates revised each Monday, finite docks and bins, wants posted with a date, a board that leads with what changed, and a run book shared by the crew. Junctions are held like lines. | {model}; reviewed once, and rewritten after it |
| Progression | Standing, a rating per verb | Five lanes, with tickets in four trades earned by scripted practicals. Standing orders cover automation and come with a list of what cannot be handed over. | Reviewed once |
| Betting | A fixed-odds book with house punters | The Tote: a pool and an early price, free markets for people present, and a slip that changes with the screen | Reviewed once |
| Opponent strength | Unstated | Classes from A upward, each a fixed strength measured against the stock builds. The class is posted, and you choose your difficulty by where you go. | {measured} in part; see Opponents |
| Screens | A form with three numbers | One pattern (commit, play, result) and a drawing for each place | Wireframes only |
| Writing | The concept's voice | A voice guide, about ninety reference lines and a list of changed terms | {theirs:Neon}, three reviews. It still judges the prose machine-written; see Voice and cast. |

## What has not been tested

Tickets, standing orders, the Tote, goals, founding and knock-on effects have been reviewed only, with no model and no playtest behind them, and hearing days have not been played. Of a descent, one fight has been measured and played, and the six changes that followed are untested. The sixth version of the Offices gives a visit a walk out worth planning, pays a lone visitor too little and a pair too much, and its watchman frightens nobody. Trade has been modelled and reviewed once, and its second version answers that review without having been checked again. Every playtest so far used language models as stand-ins, so people have yet to play any of it.

## Next step

Before anything is built, spend five evenings with the three people who will be the first crew, using paper and the existing arena. [Evidence](#evidence) sets the evenings out: a hearing day at a set hour, a wall on a sheet of paper, a visit to the Offices on the text prototype, six fights at a face of the Deep on its text prototype, and twelve whistles of trade. After those, the [Atlas](#atlas) gives a build order of one slice at a time.
