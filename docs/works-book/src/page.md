# Overview

:::lede
The Works is a game for a small town of people who know one another, played in a web browser. The town is 24 houses in six streets, built at the gate of a works: a factory the size of a country, which has gone on running since its owners left. Each resident owns one small fighting machine. You build it from parts, with 60 points to spend on them, and write the card of rules it follows, a short list of the kind "if it is close, strike", because in a fight it acts by itself and you watch.

The works sounds a whistle three times a day, at 06.00, 14.00 and 22.00, and nothing happens between whistles. At each one your machine does the one job you gave it, usually carrying two crates of goods: for the Company, which pays in credits, for your own street, for a neighbour who asked, or home for the building the town is putting up together. A visit is two minutes spent reading what the last whistle did and choosing whose work the machine does next. On a free evening you can go in yourself: down the old mine under the factory, riding behind the machine and giving it orders while it fights what is in the way, or through the Company's offices at night, where nothing fights and you creep past its office machines to carry papers out.

The four houses of a street are a crew. The factory has twelve production lines, each making one kind of goods, and at the start the Company's own machines hold them all. A crew takes a line by filing a claim and winning the hearing, which is a public duel between two machines at a set hour. The line then pays the crew in crates, and it can be claimed back at the same hour each week, by another crew or by the Company. Only the 60-point machine and its rules go into a hearing.

The Company is the absent owner, and its machinery and paperwork are the game's one opponent. Every eight weeks, an era, it closes its books. In the last fortnight, called the Audit, it sends machines against every line the crews hold, and at the end it takes back the lines, the credits and the crates. The town is outside the fence and keeps what it built, and you keep your house and what you earned on those evenings. That leaves two things to work for: a machine that wins your crew a line this era, and a house and a town that are bigger at the end of it.

It is meant for friends with jobs, who can give it two minutes on most days and an evening in some weeks. It is free and will never be a business.
:::

## How to read this book

A word with a dotted line under it is one of the game's own words. Hover over it, or tap it, to read what it means. The [Glossary](#glossary) holds all of them, with the 34 a newcomer meets first at its head.

A figure carries a tag that says how far to trust it: {measured} in the arena's simulator, which is the engine that fights every bout; {model} from scripted play of the prototype or from a paper model; {played} by people, of which there is none yet; or {guess}.

The book states the design, which is a town of people on a server at the real clock. The prototype is the same game played alone in a browser, with simulated residents in the other houses. It is meant to be played in full that way, and it is the first step of the plan and not a stopgap. Where the two differ in what can be done today, a note beginning "In the prototype:" says so.

| Part | What it covers |
|---|---|
| [A visit](#visit) | The two minutes at a whistle: the day sheet, the one job a machine does in a shift, and what a credit is worth |
| [Goals](#goals) | What a resident can aim for over a visit, a week and an era, and what each aim pays |
| [Lines](#lines) | Claims and hearings, the bench where a machine is built, and the Audit |
| [Trade](#trade) | Goods, where they are made and wanted, and what carrying them pays |
| [The town](#town) | The wall the town builds together, the train, the town's offices, houses and the monument |
| [Neighbours](#neighbours) | What residents may do for, with and to one another |
| [The Deep](#deep) | Going down the mine in person, with the machine fighting in front of you |
| [The Offices](#offices) | A night visit to the Company's administration block, with no fighting in it |
| [The Tote](#tote) | Betting credits on fights |
| [Progression](#progress) | What a resident gains and keeps from one era to the next |
| [Knock-on](#knockon) | How a deed in one place changes the others |
| [Opponents](#opponents) | The Company's machines, graded by strength |
| [Screens](#screens) | What the game looks like |
| [Voice and cast](#company) | Who speaks in the game, and how its text is written |
| [Atlas](#atlas) | What stands where, the week each part of an era opens, and what is not in the game |
| [The prototype](#prototype) | What can be played today, how to run it and how far to trust it |
| [Building it for real](#server) | The server a town of people needs, and what it costs |
| [Known and open](#open) | How far the design can be trusted, where it is weak, and the choices still to be ruled on |
| [Glossary](#glossary) | Every word of the game's own, defined |

## Aim

The Works is free to play and will never be a business, with no mechanics built to maximise time spent or money taken. Its modest service costs are paid out of one pocket, and if the game gets popular, people may contribute. What matters is the experience of playing: visits should be enjoyable, people should want to come back, and playing should help them find more in themselves and in one another.

Credits are play money, and real money buys nothing in the game, for a contributor as for anyone else.

A resident can step away without penalty. A visit takes two minutes, and turning up pays no bonus. A box left open on the day sheet is worked for the Company's ordinary pay for a week after the resident's last press, and a resident who visits once a day earns 91 to 101 in 100 of one who visits at every whistle {model}.

Running cost limits the design, because one person pays the bill. To keep it small, fights are deterministic and replay exactly from a seed, opponents run on a small trained brain inside the game, and the clock ticks three times a day. The few features that would need a paid model call at each use are listed in the [Atlas](#atlas). Working without staff sets a similar limit on text: whatever a resident reads is assembled from a stock of parts or drafted in advance to supplied facts ([Voice and cast](#company)).

Choices are judged by whether people would make them again and whether they put residents in one another's way.

## Who it is for

A group of friends who share a Discord server, have jobs and like tinkering with a build and its rules. They can give the game two minutes on most days and an evening in some weeks. That is an assumption, and nobody has been asked.

Each place suits a different taste. Hearings are for someone who likes having their build judged, and the Deep for someone with an evening to spend prospecting. The town suits those who want to belong and to show what they have made, and the Offices suit friends on voice. If the first three people to play share one taste, that place should be finished first.

## The machine and its day

A machine is built at the bench: 60 points across ten parts, the techniques of its kind (a saw, a ram, a hammer and four more), and a rule tree, which is a card of up to ten rules with up to four conditions each. In a fight the machine obeys the first rule whose conditions hold. Fifty unwatched trial fights give a win rate at no cost, a watched trial costs 3 charge, and fitting a changed build costs 6.

A machine does one job a shift, and the job is called a posting. The day sheet has a box for each of the next three whistles, and a box holds one posting: work for the Company, for your crew, for a neighbour or for the town, or a hearing, or a visit below or to the Offices that takes the machine with you. A carrying job moves a hold, which is 2 crates. Every posting in the town is settled at its whistle, in an order of call that moves one name down the town's roll each time. A box left open is worked on the Company's own paper, a waybill, so no machine stands idle while its owner has been seen that week.

Charge is the allowance a resident spends on what they do in person: rides and fights below, rooms in the Offices, trials and fittings at the bench, and 12 on a claim. 27 arrives at each whistle and the bank holds 81, a day's worth. A posting costs none.

The resident may pin one thing they are working toward, such as a room. The day sheet then carries a row for it, headed YOURS, above the offers of other work, with every way to the crates it lacks and what each costs.

## Crews, lines and hearings

A crew is the residents of one street, four at most. What is yours stays yours: a crew-mate cannot spend your credits, your crates or your machine.

A claim on a line costs the filer 12 charge and a fee of 300 cr, and is heard at that line's next weekly hearing. A crew that holds no line files one claim a week without the fee. The filer's own machine fights unless a crew-mate, asked on a printed slip, presses to stand theirs in its place. A crew files one claim at a hearing and none against a crew that holds fewer lines than it does, and a crew that lost a line to another may always reply for it ([Lines](#lines), [Neighbours](#neighbours)).

## The places

| Place | Activity | Decision | Time | Played with |
|---|---|---|---|---|
| The Lines | Work the bench: change a rule, run fifty trial fights, read the win rate. Read the day sheet and fill its open boxes. | What to field on a hearing day against an entry you cannot see. Whose work your machine does at the next whistle. | Two minutes | Your crew, against other crews and the Company |
| The Deep | Ride down in a cab behind your machine. Move a chamber at a time, and at a face, where something bars the way, work the chamber's plant, aim the lamp and use your kit while the machine fights. | Which way on. At a face, which item of plant to work this beat, and when to signal the winder and come up. | An evening, in pieces | Alone or a party of three |
| The town | Place your share of the scheme being built, a few crates with your name on them. | Where on the wall and beside whose crate. Before that, whether the posting that brought the crates should have gone to your crew. | Two minutes | Everyone in the town |
| The Offices | Play a turn: three beats each for you and a friend and one action for each tender, the small machine you take in, committed blind and then played out. | Who stands where and when to leave, with one saw between you to spend. | Twenty minutes | Friends on voice |

The places act on one another. Each horizon of the Deep, a band of three levels, holds a main: a great valve or switch that feeds the works. The town sets each main by a weekly vote, and a resident who goes down to one can throw it by hand for a day. Its setting changes rates on the working floors, what the town can build and which rooms of the Offices are open. A level reached, an official beaten or a machine brought up pays the resident who did it at once, and changes something for the town as more residents do the same ([Knock-on](#knockon)).

In the prototype: one person plays. The other residents are understudies, names worked by rule under the rules a person would meet, and 3, 6, 12 or 24 of the 24 houses may be occupied, with the rest standing TO LET. An understudy answers by what the person has done for it, rides down into the Deep beside the person and signs in at the Offices with them. One crew-mate is the person's minder for the first fortnight. The whistle can be sounded by hand, on a timer or by the real clock, and the town can be moved on to any day.

## The clock and the era

Three whistles make a day, 21 a week and 168 an era of eight weeks. The town's week has named days, such as the train on Friday and a meeting on the last Sunday of a fortnight, and each line has its own hearing hour.

The Audit is posted on the Monday of week 7, with 42 whistles to the gates. From then the Company files a claim against a held line at every whistle, and two at every whistle of week 8. Each claim is fought by a Company unit chosen from the keeper's record: one the keeper, the machine standing for the line, would beat 72 times in 100, or 95 while the town holds 3 lines or fewer and 60 while it holds 8 or more. A resident may stand a better machine for a neighbour's line. A line the Audit takes can be claimed back from the unit that took it. In week 8 the town passes one of three resolutions for the next era, and at the last whistle the town's picture is taken and kept: the lines held and by whom, the wall, the monument, and each resident's best deed. Over ten towns of 24, each played through ten draws of the Audit's fights, the town stood at the gates holding 2 to 6 of its 12 lines in 90 of 100 {model}.

## Credits and what is kept

A credit is what the Company pays for work. A posting on a Company waybill usually pays 40 to 43 cr, and its day rate, the least a shift's work pays, is 40 cr a hold. Credits never pass from one resident's purse to another's, and they buy no charge, no part of a machine and no certificate.

| What | Figure |
|---|---|
| A new resident's purse | 100 cr |
| The Induction card, a newcomer's list of eight first deeds | 40 cr for each of seven, and the first claim's fee refunded |
| A week on Company waybills alone | 810 to 921 cr {model} |
| A week with every box left open | 852 to 971 cr {model} |
| Three weeks following a pin, against three always taking the best-paid offer | 91 to 102 in 100 of the credits {model} |
| A claim's fee | 300 cr, about seven postings |
| A room for a house | 110 to 330 cr and three or four holds of two or three goods |
| A course of the monument | 320 cr and four holds, or 960 cr with no crates |
| A charter, on which the town founds an office | 2,400 to 4,800 cr, no more than a third from one resident |
| A bet at the Tote | Up to 100 cr a fight and 300 cr a week |

Credits and crates come from postings and are cancelled at the Audit. Brass and punch tape come from a visit in person, below or in the Offices, and are kept with the tickets, kit and articles they become. Nothing moves between those two. What residents give to the town, the wall, the offices it founds and the monument, is kept as well ([Progression](#progress)).

## Goals and rewards

The docket, the game's first screen, shows the next goal at each span of time, and every goal pays in something a resident can point at afterwards.

| Span | Goals | What they pay |
|---|---|---|
| A visit | Fill a box on the day sheet. Move a win rate on the bench. Clear a chamber. | Credits and goods. An article, which is a thing brought out and kept, with the docket that says where it came from. |
| A day | The next hearing, such as Line 9 at 14.00 | The line's output, and the fight entered on the machine's record |
| A week | Top out the scheme, which is to place its last crate. Fill the train. Pass a practical, the set task that earns a ticket. | A holding in the scheme and perhaps a chair. A better price for every crate loaded. The ticket. |
| An era | The ambition you picked. A horizon's post beaten. A higher class certified. Lines held at the gates. | Punch tape and an article. Brass. The class on the machine's record. A line in the town's picture. |
| Across eras | Your tickets, your kit and your house. The monument. An office founded by your town. | They are kept. Founders go on a plaque. |

[Goals](#goals) has the full list and the Register of firsts.

## Fairness

Only a 60-point machine and its rule tree go into a hearing. What a resident accumulates elsewhere (kit, tickets, standing orders, town buildings) works in the Deep, the Offices and the town, and has no effect on a hearing floor.

Brass and punch tape, which are earned by hours in person, buy nothing against a neighbour. A second machine bought with brass works below and takes postings, and cannot file a claim or stand for a line. Punch tape buys a report on whether a Company gang will file, which is knowledge about the Company. What the two buy for another resident is a brass plate cast for a deed of theirs, a pattern of your machine that they can fight at the bench and never field, and the fee for their practical ([Progression](#progress)).

## What is not known

No person has played the game. A newcomer's first hour meets 88 of the game's named things, or 79 if a set such as the seven goods is counted once {model}, and whether a person can take that in is not known. Every figure tagged {model} comes from a script or a simulation, which shows that the rules join up and roughly what they pay, and nothing about whether they are worth an evening. Whether neighbours make the game better is the thing it is for, and understudies cannot show it. [Known and open](#open) lists what is unsettled, and [The prototype](#prototype) says how to play what exists.
