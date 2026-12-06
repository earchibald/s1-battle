# Opponents

:::lede
Whenever your machine fights something that is not a neighbour's machine, it fights a Company unit: a machine of one of the seven kinds, with a class plate from A to I that says how strong it is. A resident reads the plate to choose a fight they can win, and a machine's record of the highest class it has beaten is the measure of its builder.

This part says what a class is and how a unit is made, which unit you meet in each place, what the arena has measured about these fights, and what they cost to run.
:::

## A Company unit

A Company unit is a stored combination of a build, a brain and a handicap. From a given seed it fights the same way every time, so that a fight against it can be replayed, studied at the bench and bet on.

- Its build is the stock pattern of its kind: saw, hammer, grabber, flipper, spinner, torch or ram.
- Its brain is the trained brain, a network trained in the arena that rates every move a machine could make. Class I is that brain with nothing held back.
- Its class plate is posted wherever it is met: on a line's plate, on the lintel of a face, at the bench.
- Nothing adjusts a unit to you during a fight, and nothing helps the losing side, because replays and bets need one public set of rules.

You choose how hard a fight is by where you go and what you file on. The Company chooses for you in two places only: on the town ground, where it sends the closest match, and at the Audit.

## The nine classes

A class is a fixed strength, measured against a reference field of the seven stock builds on their stock rule trees. The classes below I are the same brain made weaker in two ways that only ever increase going down.

- **A worn selector.** The unit slips between moves its brain rates close together, and the more wear, the wider "close" is. This weakens every kind smoothly, and a worn unit still looks like a machine that is fighting.
- **A light chassis.** The three lowest classes are also built 6 to 15 points short of the stock pattern.

Every class from H down decides once a second.

| Class | Selector wear | Chassis | Elo against the field | Beats the stock field |
|---|---|---|---|---|
| I | None | Stock | +201 | 76 in 100 |
| H | 0.06 | Stock | +123 | 67 |
| G | 0.1 | Stock | +67 | 60 |
| A stock machine on its rule tree | | | 0 | 50 |
| F | 0.2 | Stock | -17 | 47 |
| E | 0.3 | Stock | -88 | 38 |
| D | 0.3 | 6 points light | -149 | 30 |
| C | 0.3 | 12 light | -203 | 24 |
| B | 0.4 | 12 light | -253 | 19 |
| A | 0.4 | 15 light | -333 | 13 |

All figures {measured}. A stock machine on its rule tree, which is what a new resident is issued, sits between Classes F and G and beats a Class A unit about nine times in ten {model}.

A class does not mean the same for every kind. The order holds for all seven, and no kind's class loses to the class below it, but the sizes differ.

| Class | Saw | Hammer | Grabber | Flipper | Spinner | Torch | Ram |
|---|---|---|---|---|---|---|---|
| Stock rule tree | 64 | 34 | 62 | 17 | 53 | 61 | 58 |
| A | 9 | 5 | 33 | 10 | 9 | 6 | 18 |
| D | 29 | 7 | 51 | 31 | 16 | 38 | 36 |
| F | 57 | 23 | 67 | 46 | 29 | 54 | 56 |
| I | 96 | 65 | 80 | 77 | 53 | 88 | 74 |

Each figure is that kind's wins in 100 against the stock field {measured}. A Class D hammer wins 7 and a Class D grabber 51. For that reason a plate always gives class and kind together, and the form guide at the bench and the Tote's price are worked out for the exact pairing. Unsettled: whether to tune selector wear kind by kind until each kind's wins fall in its class's band.

## Which unit you meet

| Place | The unit | How it is chosen |
|---|---|---|
| A line the Company holds | The line's gang | Posted on the line's plate. Classes rise with distance from the yard: A, B and C in the nearest district, then C to E, D to F, and F to H in the farthest |
| A line your crew holds | A Company claim | At the line's weekly hearing the Company files with a chance of 42 in 100 in the first week, 12 more for each week held, up to 85. Its unit is one class over the line's plate for each week held past the first |
| A line another crew holds | That crew's machine | A neighbour's machine and no Company unit |
| The Audit, in weeks 7 and 8 | An Audit unit | Fitted to the machine that stands for the line, as below |
| A face in the Deep | The level's inhabitants | The level's posted class, with the kind dealt afresh for each descent. Named machines stand one to three classes higher (see [The Deep](#deep)) |
| A stray denned at a line | A named stray | The class and kind it had when it was woken below. It costs 9 charge to fight |
| The bench | Any class and kind you ask for | A practice bout costs 3 charge. The bench also shows your fitted machine's wins in 24 trial fights against each class and kind |
| The town ground | A Company exhibition unit | Whichever of Classes C to F makes the closest bout against the machine entered. The Company sends one in about three weekday bouts in ten, and for the open challenge that closes Saturday's card |

A resident's first claim is against a Class A gang, which the machine they were issued usually beats.

**The certificate.** A machine's record shows the highest class it has beaten, as in "certified to Class C". Any win over a Company unit counts, at a hearing, at the bench or against a stray. Changing the machine's kind makes it a new machine and the certificate starts again.

**The Audit.** From Monday of week 7 the Company files one claim a whistle against a held line, and two a whistle in week 8, each heard three whistles later. The day's class starts at C and rises a class every 12 whistles to H, and stands a class higher while the shutters are open. The Company then reads the record of the machine standing for the line. From every kind, and the classes within two of the day's, it sends the unit against which that machine would win nearest to 72 fights in 100. The figure is 95 while the town holds three lines or fewer and 60 while it holds eight or more. A line the Audit takes is held by that unit to the gates. Whether a posted ladder would be better is one of the choices listed in [Known and open](#open).

**In the Deep.** A unit at a face carries more condition than its class has at a hearing, because an operator's orders are worth a good deal and a face has to stay a contest with them.

| Class | A | B | C | D | E | F | G | H | I |
|---|---|---|---|---|---|---|---|---|---|
| Condition at a face, times its own | 4.4 | 3.2 | 3.2 | 2.7 | 1.8 | 1.45 | 1.3 | 1.3 | 1.15 |

These are set so that the issue saw with a rule-of-thumb operator wins about two faces in three at every level {model}. Every inhabitant of the Deep, named or not, is an arena machine of one kind with a name and a plate. Unsettled: whether the Deep should have inhabitants that are unlike arena machines, such as swarms of small ones.

## What the arena has measured

These figures come from scripts run on the arena's simulator, which is the engine that fights every bout {measured}. The figures that the whole design rests on are in [Known and open](#open) and are not repeated here.

| About | Finding |
|---|---|
| The ladder | About 590,000 fights. The nine classes span about 530 Elo in steps of 50 to 84 |
| What grades a unit | Selector wear and build points do. Slower decisions, a shorter repertoire and an earlier checkpoint of the brain do not |
| How graded fights look | At most 3 in 100 go to the judges, the median fight lasts 34 to 38 seconds, and a unit drives into the pit in about 1 in 100. The weak spot is the grabber in Classes A to C, which lands nothing in 14 to 19 fights in 100 |
| Kind against kind | The pairing of weapons decides most fights between equal builds. Six of the 21 pairings go one way 90 times in 100 or more, and a hammer against a spinner stalls nine times in ten |
| Build points | With the same weapon on both sides, 10 points more wins about 80 in 100 |
| Light builds | A fight at 30 points a side works as one at 60 does: a median of 40 seconds against 37, and 4.4 in 100 to the judges against 3.9 |
| A holder with a choice | A holder who picks in secret from three machines wins 45 to 49 in 100 against the best counter to any one of them. Sealed entries are what keep the pick secret |
| A face, machine alone | A stock machine with no orders wins 10 to 23 in 100 against a Company saw built to 80 points |
| A face, with orders | An operator on a rule of thumb wins 37 to 62 of the same fights, nearly all of it by calls. Plant is the best order on fewer than one beat in ten, the pit lever excepted |
| The length of a beat | Five seconds gives a fight of five to eight beats. At three seconds the same operator wins 12 to 20 fewer in 100, and at eight a fight has too few beats |
| The length of a call | A call that drives the machine for the whole beat lets one call repeated win 95 in 100, which is why a call holds for a second and a half |
| Replays | A fight replayed from its seed and its logged orders comes out exactly the same |

## What it costs to run

Every opponent is driven by a rule tree or by the trained brain, both of which run inside the simulator. No opponent is driven by a paid model call, so a fight costs only the time it takes to compute.

| Fight | Time, with no screen |
|---|---|
| Rule tree against rule tree | 1.7 ms |
| Rule tree against Class F | 4.9 ms |
| Rule tree against Class I | 6.5 ms |
| Class I against Class I | 14.5 ms |

All {model}. Across all 49 pairings of kinds a fight against Class F averages 7.5 ms and the slowest takes 16 ms.

- Win chances for form guides and prices come from a table of 469 pairings at 60 fights each, which is read in under a millisecond. A pairing outside the table is fought 24 times, in about 170 ms, and remembered {model}.
- A resident's own build is outside the table, so the bench fills in its form a few trial fights at a time while the screen is idle.
- The prototype's check of the ladder has a stock machine on its rule tree winning 89 in 100 against Class A, 79 against C, 56 against F and 24 against I, over every pairing of kinds at 20 fights each {model}.

In the prototype: every fight is computed in the resident's browser. Where fights should be computed once there is a server is in [Building it for real](#server).

## Keeping a class fixed

- A class is defined by its wins against the reference field, and the reference machines and each class's definition are stored files. Class C keeps the same strength from one year to the next.
- When training produces a stronger brain, a new letter is added above I and the lower classes stay where they are.
- After any change to a brain the ladder is measured again, and a class that has moved is treated as a fault in the change.
