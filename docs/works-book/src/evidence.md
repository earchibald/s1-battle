# Evidence

:::lede
When this part was written only the arena existed in code, and every measurement in the first section ran on it as it stood. The rest of that evidence comes from paper models with scripted players, blind playtests of a text prototype, and other readers. A browser prototype of the whole design has since been built and tested by scripts, and it has a section of its own below {new}. No person has played any of it. The risks that follow and the questions I need you to answer close the part.
:::

## Measured in the arena

Six scripts in the repository under `scripts/` put questions to the simulator, and the engine was also surveyed read-only.

| Script | Question | Result |
|---|---|---|
| `companion-fights.ts` | Do fights work at 30 points? | Yes. Median 40 s against 37 s at 60 points, and 4.4% go to the judges against 3.9%. The weapon matchup decides most fights: six of 21 pairings are 90% or more one way, and hammer against spinner stalls nine times in ten. With the same weapon, a 10-point advantage wins about 80%. The floor's size and hazards are constants and cannot be set per fight. |
| `hearing-formats.ts` | Does a hearing of four machines blunt the counter-pick? | Yes, mostly by adding noise. A lone keeper against its best counter goes from 11 to 13% to 37 to 38%, but a bystander wins the match outright half the time and about 15% of the duel's margin survives, so hearings stay as duels with both entries sealed. |
| `difficulty-ladder.ts` | How wide and smooth a range of opponent strength can the existing brains give? | About 530 Elo in nine classes, each beating the one below about two fights in three. The ramp is one handicap, a temperature on the trained brain's own ranking of its moves, with build points added for the bottom three classes. Slower decisions, a shorter repertoire, earlier checkpoints and style presets do not grade strength. A class is not equally hard for every weapon: one setting wins 7% as a hammer and 51% as a grabber against the stock field. About 590,000 fights. |
| `delve-face.ts` | In a fight in the Deep, does an operator giving one order every five seconds take part? | Yes. Unaided, a stock machine wins 10 to 23% against a Company saw at 80 points. With a rule-of-thumb operator it wins 37 to 62%, with an operator that looks three beats ahead it wins every fight, and with one that picks the worst order it wins none. Most of that is calls, and a call that drives the machine for a whole beat lets one repeated call win 95%. Plant is rarely worth the beat. Five seconds is the right beat. With no operator the script matches the engine fight for fight, and replays are exact. |
| `keeper-exposure.ts` (written earlier) | How exposed is a public keeper? | A lone keeper wins 9 to 13% against its best stock counter; a rota of three, 45 to 49%. |
| Engine survey (no script) | What does a fight in beats with outside support actions need? | Stepping, lockstep and timed orders exist. An operator who is not a fighter, repairs during a fight, and sides are small to medium changes. New floors are medium to large. Enemies with new weapon kinds, projectiles or obstacles are large, and the trained brain would need retraining. The full table is in The Deep. |

Anyone adding a script should know that the simulator staggers each machine's first decision by a value taken from the last digit of the match seed, so a script that ties seat order to seed parity sees only half the cases. The scripts above balance for it.

## Modelled on paper

Four models in `scripts/works-models/`, the Offices in several versions, with a README, play draft rules with scripted players. They can show whether a number is roughly right, which is all they are for: a scripted player cannot tell you whether a rule is enjoyable.

| Model | Plays | Found |
|---|---|---|
| The Offices, six versions | A department of eight rooms. Also playable by hand as text. | The starting values in version two paid about three times hauling. A department sized for one pays three people about half as much each. |
| The wall | A scheme of 72 slots and residents of five habits | Holding crates back for the last slot places a fifth as many, building beside other streets earns about 16% more shares per crate, and denying the leader a bond has no effect. |
| A run | A generated wing and scouts of five builds and four habits | Following the pipe banks about 1.8 times what wandering does. Before ground was graded by depth, no other tell mattered and no scout was at risk. |
| Trade, first version | Four weeks of docks, bins, a Monday sheet and a train, with players of eight habits in towns of 3 to 120 | Sending one saved run blind loses about two fifths of income, and a book of four runs or one fallback recovers nearly all of it. A town needs about one line a resident. Booking a lot made no difference. The train filled only at 15 crates of each good a resident and one and a half times the gate price. The model cannot see a crew closing itself off, which the reviews found. |

## Played blind

Twelve playtests of the Offices were run across five versions of the rules. The testers were language models, given the rules and the text prototype without access to its code and briefed to say so when play was dull, and one tester in each series was asked to break the rules. They are a proxy for people, but they found faults that the reviews had missed.

| Series | Testers | Visits played | Result |
|---|---|---|---|
| Version two | A lone newcomer, a pair, an exploit hunter | 14 | No visitor was shown out. A fixed recipe paid 2.2 times hauling over 1,500 scripted runs, and shielding on every beat removed the machines from play. |
| Version three | A lone visitor, a pair, a three-person relay with exploit hunting | 13 | Pay was 35 to 90 a charge. A strong lamp solved each room's timetable in advance, walking to the tubes filled the visit, and the relay played as three people looting one after another. The only incident worth retelling came from one clumsy visit. |
| Version four | A lone visitor, a pair | 7 | The watchman drove decisions in every visit, and both testers reported fear and an incident that arose in ordinary play. Pay fell to 12 to 35 a charge. The nine faults are listed in The Offices. |
| Version six | A lone visitor, a pair | 6 | The time card now counts walking. Both testers planned the walk out and one cut it to a tick. Pay was 6 to 18 alone and 34 to 46 in the pair. Nobody was shown out, and the watchman was read as a timetable. Both want another visit. |
| Version five | A lone visitor, a pair | 6 | Pay rose to 18 to 32 alone and 19 to 48 in the pair. Nobody was shown out, and both testers found the watchman fair and no threat. The pair played as one planner apart from one bargain. |

Two more testers played twelve fights of the Deep's face prototype, six each, with the rules sheet and no sight of the script. They won nine. Both said they were helping the machine when the lamp forecast the coming beat and watching when it did not, and both found the same two-order plan with a fusee and the pit lever without being told of it. Their faults with it are listed in The Deep.

When I wrote this section, a descent as a whole, the Tote, goals, founding and knock-on effects had not been modelled or played. The prototype now models each of them {changed}. Tickets and their practicals are being written into it as I write, and no script has yet sat a practical. Of the standing orders it runs one, a saved run in trade.

## The prototype

The prototype is the design as a browser game: client only, deterministic, one resident in a town of 23 simulated ones, with a whistle you sound yourself in place of a clock {new}. Eleven agents built it from this book in about two hours, and it was then joined up and corrected over a morning and widened through the afternoon. The code is under `works/` and its rules for builders are in `works/CONTRACT.md`. Everything in this section comes from headless simulation or from scripted testers driving a real browser. I have tagged it {model} throughout the book, because a script that presses the best button is the same kind of evidence as a paper model's scripted player.

### What it tested

Thirteen check scripts under `scripts/works-*-check.ts` run the rules with no screen and assert on the results. All thirteen passed at the end of the morning, and the first table is that morning's results. The rules were still being changed when I ran the checks again in the afternoon, and at 12.58 the town's, the Deep's and the knock-on check each failed one or two assertions and the Tote's stopped part-way, so the second table's figures are a reading taken while the thing moved.

| Check | Question | Result |
|---|---|---|
| `works-check.ts` | Does a whole era run, and the Audit after it? | 189 shifts across nine systems with no handler throwing. A whistle computes in about 9 ms and a save is 115 to 270 KB over two eras. |
| `works-joins-check.ts` | Do the places act on one another as Knock-on effects says? | A scripted fortnight asserts 29 joins, and 29 work. Thirteen of them were broken when first tested: an effect landed a whistle late, or one place ignored a flag another had set. Two deeds are still paid twice, by the Induction card and by the count of firsts. |
| `works-economy-check.ts` | What does a charge pay in each place? | Trade 22 to 30 cr. The Offices 28 to 36 cr plus tape. Levels 1 to 3 of the Deep 26 to 35 cr plus brass, and 11 or 12 below that. A held line 40 to 50 cr, most of it as crates to haul. A greedy first week of trade earned about 19,400 cr when the prices were set. |
| `works-face-check.ts` | Does the operator matter at a face? | Over 200 fights a machine left alone won 32 in 100, and one with a rule-of-thumb operator 68. This agrees with `delve-face.ts` above. On the taught first face, doing as the strip says won 80 in 100 and saying nothing 49. |
| `works-tote-check.ts` | Does the book hold? | Against a random punter over 2,000 fixtures it kept 11.9% of turnover. 4,000 random pools settled to the credit. |
| Era runs with the resident idle | What does the town do if the resident does nothing? | The simulated crews take all 12 lines by week 4 in the integration run, and hold 9 to 11 of the 12 at an era's end in the yard's own check. They top out 9 schemes by week 8 and finish the whole wall in era 2, which has since been slowed (see the next table). They found 4 chairs, vote on the mains weekly from week 2 and reach the Level 11 inset by week 8. |
| Scripted testers in a browser | Can a new resident find the way through a first hour? | A keen one finished the eight-row Induction card by Tuesday 14.00 of week 1. Three faults were found and fixed: the resident had no name, the Offices briefing was a wall of text, and Level 1 faces were won without an order given. |

Fitted after the morning's tests, and read from the code and the checks in the afternoon {new}:

| What | How it was tested | Result |
|---|---|---|
| The bench | The engine's check and the yard's, headless | A build of 60 points on ten parts with a rule tree of up to ten rules, four conditions to a rule. A watched trial reports each rule's share of the bout and where condition was lost. A stock machine with its parts stripped won 4 in 100 against a Class E saw where the stock build won 32, so the points do what the sheet says {model}. Fifty unwatched trials run in the browser a few bouts at a time. |
| The Audit | The era check, the knock-on check, and a run of ten seeds by the agent that built it, which I repeated | An unattended town went into the Audit holding 7 to 12 of its 12 lines and held 3 to 5 at the gates. The Company filed 31 to 53 claims in the fortnight and won 10 to 17 of them {model}. The builder's own run gave 2 to 7, and the march was still being tuned. |
| The wall's pace | The town's check, three eras on four seeds | With two goods made scarce, an unattended town has 4 to 6 of 19 schemes up after one era, 8 to 11 after two and 14 to 16 after three. With a resident placing three crates a day it has 8, then 15 or 16, then all 19, and that resident became Clerk and chose two to four schemes {model}. |
| The Offices | The Offices' check, 200 scripted visits a caller | With the watchman's rounds posted on the briefing sheet a scripted fixer takes 35 cr a charge on the ground floor, against 28 with the rounds hidden, and 33 to 37 in the town over three weeks {model}. Deeper floors are reported to me at 37 to 44, which I have not rerun. |
| The Deep below Level 3 | The Deep's check, 120 descents a row | With salvage multiplied by 1.8, 3.4 and 6 by horizon, a machine sent alone took 20 to 25 cr a charge from Level 4 to Level 9, wrecks counted, and a descent that came up from Level 9 brought 49 {model}. That was cut while I wrote. At 12.58, on multipliers of 1.4, 1.9 and 2.2, the machine alone took 18, 21 and 14 cr a charge at Levels 4, 6 and 9, and a taught operator at every face 10 on Level 1 rising to 26 on Level 12. The machine alone is wrecked on 52 in 100 descents at Level 6 and 96 at Level 12. |
| The docket | The goals check, 106 assertions | Passes. It asserts that every line states its pay and leads to a real screen. It cannot say whether three cards are the right three. |
| Pay for a charge, again | The economy check, three weeks, run at 12.56 | Trade 22 to 44 cr, the Offices 22 to 42 plus tape, a held line 26 to 33, Levels 1 to 3 of the Deep 26 to 35 plus brass, and a greedy first week of trade 24,740 cr {model}. A machine sent to the deepest stop for three weeks took 13 cr a charge and 122 brass, which is under the band. Every one of these had moved since the morning, and the Deep and the Offices were being changed while the check ran. |

The economy check also probes for exploits. In the morning it found that a Tote bout's seed and both entries were fixed when it was posted, so a resident who read the save or opened the console knew the result before the bell: its scripted bettor took 1,780 cr in three weeks at no charge. The Tote now draws its own bouts' seeds at the bell, and the same bettor took 557 cr, less than one who backs value without reading the save {model}. Demonstration routes reached by typing an address still pay out in a saved game: five visits to the Offices' route in one shift gave 418 cr at no charge, and five to the Deep's 295 cr and 5 brass. That is a fault of the prototype's scaffolding and says nothing about the design.

### What it cannot test

It cannot say whether any of it is enjoyable. A scripted tester does not get bored, does not feel that a machine is theirs, and reads every line on every screen.

It has no neighbours. The other 23 residents are simulated by habit, so everything the book claims for residents mattering to one another is untested: a hearing with friends watching, a wall built beside other people's crates, a favour owed to someone you know. The Deep has no parties and the Offices no pairs.

It has no clock. The whistle is a button, which hides the question of whether three whistles a day is the right pace for someone with a job, and whether anyone returns for a hearing at a set hour.

It has not tested whether the bench is worth an evening. The morning's results were taken with a bench that changed only the machine's kind. The bench the book describes was fitted afterwards, and the checks show that its sums are right and that a changed build fights differently. No scripted tester has sat at it trying to improve a machine, and a script would learn nothing there that matters. So the claim that the game is for people who like tinkering with a build still has no evidence behind it.

It has not tested the Audit as a climax. In the morning's results the Audit was a reset at the last whistle of week eight: credits and crates are cleared, and kit, articles and the town's buildings are kept. The fortnight was fitted afterwards (`works/systems/audit/`), and the figures above show simulated crews losing most of their lines to it. Whether a resident feels the Company coming, and comes in at a whistle to stand a machine against it, is a question for a person with a clock running. The gate's own hearing, the winding-up, the Board Meeting and the by-law are not built. The monument is built, and it opens when the wall is finished and not as a course in week eight.

### Open questions it raised

| Finding | Why it matters | What I would try |
|---|---|---|
| Credits have little to be for. A greedy first week earns about 19,400 cr {model}, and before prices were raised everything on sale came to about 1,500 cr. | Prices were multiplied tenfold this morning to close the gap, and that has not been tried in play. Raising prices makes credits scarce without making them wanted. | Decide what a resident should want that only credits buy. My candidates are the charter's list, a house, and stakes at the Tote. If there is no good answer, pay less in credits and more in crates, brass and tape, which already have uses. |
| A first week is done by Tuesday. A keen scripted resident ticked all eight Induction rows by Tuesday 14.00 of week 1 {model}. | The card was meant to carry a newcomer through a week. A person will be slower than a script, and I do not know by how much. | Watch one person play the first hour before changing the card. |
| The simulated town built the wall without the resident. In the morning's run it finished in era 2. | If the town builds itself, a crate you place is not needed, and the book's argument for the wall falls. The same run left the Company holding no lines after week 4. | Done in part {changed}. Two goods were made scarce, and an unattended town now has 14 to 16 of 19 schemes up after three eras where one with a resident finishes. Whether that is felt as being needed or as being taxed is still to be seen. The Audit now takes most lines back in the last fortnight, so the Company has ground again. |
| In the morning's run hauling your own dock's crates to a bin paid 64 cr a charge, and the Deep below Level 3 paid 11 or 12 {model}. | Both were outside the band of 20 to 60 that every place is meant to pay, in opposite directions. | Retuned since {changed}, and both were still being moved when I last looked. The Deep is now being set so that depth pays whoever brings the machine home, and a machine sent alone below Level 6 less than the Old Stores. Neither was a design question. |
| Five rules in the prototype went against decisions this book has since taken: how the Tote prices, what a standing order may do, where a stray dens, how many hatches stand open, and what a kitchen gives. | The prototype is the nearest thing to the design that can be played, and on these five points it played a different game. | Bring the prototype into line. The Tote was brought into line this afternoon and the standing order is being {changed}. The Overview lists each decision and where the prototype stands. |
| The Tote could be foreseen from the save. | It matters only if residents care about the Tote, and then it matters a great deal. | Done in part {changed}. The Tote's own bouts now take their seed at the bell, from a running hash of the town. A hearing's seed can still be read for one whistle before it is fought, and only a server can close that. |
| Nobody has played it who is a person. | Every result above is a script's. | You play it. Then the first crew. |

## Other readers

Gemini and DeepSeek were briefed as senior designers of commercial online games. Their findings about where a rule breaks have been reliable. Their remedies sometimes assume a business: a sink because money must be drained, a mechanic because it retains. The game is free and is meant to stay so (see the Overview), and where I took a remedy of that kind I have said what it is for in play.

| Reader | Asked to review | Taken | Not taken |
|---|---|---|---|
| Gemini | Each first draft, then the descent, progression, betting and trade, then goals, founding, Trade's second version and knock-on effects | No fights in the Offices; no relay posts in the Deep; landmarks as public works; bills not scaled by headcount; the operator in a descent needs work only they can do; no automation of a fight at the face; no rust in the store; a junction worth fighting over; the seed drawing the Mayor's feats; effects that land at once; the Company answering the leaders and not the region; old hands that need winding | Removing a den's visible class; cutting houses; a shared trolley for everything a party carries; cutting the saved run, the Register and lots paid in kind; a vault through the Audit; rewards that cut one resident's charge costs; dropping the mains altogether |
| DeepSeek | Each first draft, then the descent, progression, betting and trade, then goals, founding, Trade's second version and knock-on effects | Noise makes knowledge go stale; the ground keeps a timetable; three chairs, one by-law; the era's largest build falls in week eight; the tally tin; pending files with stated requirements; a broken feed ring; one posted price change a week; lots shared at the deadline; a board that shows wants; goals the resident pins; founding the chairs; the school, the relief and the memorial; the belt; a cap of one Register entry a crew a day; the Mayor's crew barred from the prize list; a private payoff for every deed; counts in place of firsts; a stray that comes home to whoever woke it; the vote at the pit top; two hatches at a time; the era card | Cutting junction tolls; replacing a tender's build with three fixed types; removing the hearing from a contested memo; removing the second turn in the same room |
| Gemini 4 Neon, through agy | The concept's language, then this book's | The voice guide, about ninety in-game lines, the term changes, three passes of line edits, replacement screens | "Notice" in place of the alarm, and rewrites that changed a rule. Scrip and Run are left to you. After the third pass it still judged the prose machine-written. |
| A reader of the Schell book, cover to cover | The concept and the first two drafts | The theme; the Company; hearing days; a stated objective; the bench on the yard; scripted first visits; documents that record decisions | Cutting most of the town and the Offices' set pieces outright (they are deferred in the Atlas). Its proposal of hearings with four machines was measured and rejected. |

## Risks

| Risk | Question | Cheapest test |
|---|---|---|
| A hearing is not worth attending | Do three people open the replay of a fight they missed, and can each say why they lost? | Test 1 below, on the existing arena |
| A two-minute run takes no thought | By the eighth run, is anyone still reading the board? | Test 5 below |
| A fight in the Deep leaves the operator idle | With a lamp to aim, an item of plant to work and three tools, is the operator busy or idle? | A paper fight with a referee, before any engine work |
| Sealed entries do not fix the second-mover advantage in practice | With both entries hidden, do results follow skill at reading history? | Run a ladder of sealed duels among three people for a week |
| The Offices are a timetable puzzle and nobody fears the watchman | Six versions have not made him a threat without making losses unfair. Is a plan against a clock, with a walk out cut fine, enough for two people on voice? | Play the sixth version's text prototype with two people for an evening and note whether they talk during the walk out |
| Progression leaks into hearings | Do hearing results correlate with an entrant's gear or tickets? | Hold income per charge flat in the model, then check the first era's data |
| Giving crates to the town feels like paying a tax | Does placing a crate that could have been a part for your machine feel worthwhile? | Test 2 below, with a sheet of paper |
| The places feel like unconnected games | Which one does the first crew ask to play again? | All five tests |
| Knock-on effects are noise | Can a hauler say on Monday why coolant fell, and who did it? | A pumps vote and one throw by hand inside test 5 |
| The game needs a writer it does not have | Can a relief, an era card or a pending file be made from stock parts, or by residents, and still be worth meeting? | Write three of each from the stock and show them to the first crew unlabelled, beside three written by hand |
| It costs more to run than one person will pay | What does a week of one town cost, with and without live fights in the Deep? | Price the table in the Atlas before the Deep is built |
| A goal is only a number | Does anyone change their evening because of a line on the docket? | Put a paper docket and a Register page on the table in every test |

## Tests with people

This section was headed "Tests before building", and the prototype was built before any of them was held {changed}. The tests are still wanted, because each needs people in a room or on voice and the prototype has one resident. Tests 1 to 3 are the ones it cannot stand in for. Tests 4 and 5 can now be run on the prototype's own screens in place of the text prototype and the paper, and a person's first hour in it comes before all five.

Each test needs the three people who will be the first crew, one evening, and someone to watch how they react.

1. Hold a hearing day with stock machines. Each person picks one, may change two rules on the bench, and holds a paper line with a hearing day. Run a docket of four fights at a set hour with everyone on voice, then one the next day while they are away, and send the replay. Record beforehand what you expect. Check whether they open the replay unprompted and whether each can say in a sentence why they lost, then repeat at half stakes and at double.
2. Build a wall on paper, using a sheet with 72 boxes in three rows, each marked with a good, and coloured chits dealt out as if hauled. They go round the table six times placing in turn, initial each box and score bonds, and whoever tops it out draws the weathervane. Then offer each of them a choice between their last four chits and a second machine.
3. Play the Offices text prototype as it stands, with two people on voice for one department, then the same department with a third person joining alone an hour later. Note whether anyone laughs and at what.
4. Fight six faces of the Deep on the text prototype (`scripts/delve-face.ts`, with its rules sheet), each person with a machine they chose and the forecasting lamp. Two language-model testers have done this and said they were helping. Note whether a person says the machine was theirs, in how many beats they had a real choice, and whether they ask for another fight.
5. Trade for twelve whistles on paper: two districts on a sheet with the crusher and the wells between them, counters for crates, and a referee who writes each person's run book prices on a card. The set-up is in Trade. Note at which whistle each of them stops reading the card.

## Questions for you

1. Who are the first three people who will play, and what do they play now? What would make you say, a month in, that it was worth building?
2. Which place do you care about most, and would you build the game if you could build only that one?
3. Is the Company the right opponent? It replaces "the house" everywhere and gives the wipe a cause.
4. Do you accept hearing days? They replace the away rules with one hearing a week per line at an hour its holder chose, which is the largest change to anything you had settled.
5. Gear and tickets persist across eras and work only where you are present. Is confining progression to the Deep and the Offices acceptable, given that it leaves the competitive game without a personal ladder beyond a machine's certificate?
6. How much of No. 4 Seam do you want? As written, the seam is one strange material with a handful of effects.
7. Do you approve the term changes in Voice and cast? One of them replaces your own word: "delve" became "descent" on Neon's advice, and it can go back. Two are left open (scrip, Run), as is the title.
8. Trade now has prices that move once a week, a missing good in every district and a run book that makes the daily visit one press on most days. Is a slow market the one you had in mind, or did you want something a trader could play all evening?
9. The descent makes the Deep the largest part of the game to build. Is that the game you want, or should the Deep stay a place machines go alone?
10. What a resident does in the Deep now pays them at once, is counted for the town, and can change rates, rooms and schemes for everyone. Both reviewers thought you had pictured something more immediate and more personal than my first version, and the second tries for both. Is it the kind of consequence you meant? Should one resident's deed ever be able to cost another who was not there?
11. A town can now found offices that set goals for its residents, starting with the mayoralty. How far should that go: should the chairs themselves be founded, and should a town be able to write its own rules?
12. Inside the game, residents would speak through printed forms, stamps and stock lines, and talk freely only on their own Discord server. That keeps a town of strangers civil at no cost, and it also keeps them from saying anything unexpected to each other. Is that a game you would want to be a resident of?
13. Six versions of the Offices have not produced a watchman anyone fears without also producing losses that feel unfair. The sixth is a plan made against a timetable, with a walk out that can be cut to a tick, and both testers want to go back. I would stop chasing fear and build on that. Is a heist against the clock the Offices you want, or is being hunted the point?
14. Neon has reviewed this book four times and still finds the prose machine-written. I then had it draft ten of the game's own texts from facts I supplied, and they are better than mine (see Voice and cast). Should the game's text be made that way, with a person editing? And which of its ten term changes do you want?
15. What should credits be for? The prototype pays a resident far more than there is to buy, and I raised every price tenfold to hide the gap, which does not answer it {new}.
16. The simulated town builds its wall and founds its chairs with no help from the resident. In a town of real people, do you want a town that gets built whoever turns up, or one that stalls unless residents carry it {new}?
17. A keen newcomer has done everything the Induction card asks by the second day. Is the card there to teach the places, in which case two days may be right, or to carry someone through a first week {new}?
18. The prototype has every place, and its bench was fitted last and tested least. Having played it, do you still want all four places built together, or the bench and the hearings first {new}?
