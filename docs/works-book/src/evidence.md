# Evidence

:::lede
Only the arena exists in code, and every measurement below ran on it as it stands. The game itself has not been built, so the rest of the evidence comes from paper models with scripted players, blind playtests of a text prototype, and other readers. The risks that follow from it and the questions I need you to answer close the part.
:::

## Measured in the arena

Six scripts in the repository under `scripts/` put questions to the simulator, and the engine was also surveyed read-only.

| Script | Question | Result |
|---|---|---|
| `companion-fights.ts` | Do fights work at 30 points? | Yes. Median 40 s against 37 s at 60 points, and 4.4% go to the judges against 3.9%. The weapon matchup decides most fights: six of 21 pairings are 90% or more one way, and hammer against spinner stalls nine times in ten. With the same weapon, a 10-point advantage wins about 80%. The floor's size and hazards are constants and cannot be set per fight. |
| `hearing-formats.ts` | Does a four-bot hearing blunt the counter-pick? | Yes, mostly by adding noise. A lone keeper against its best counter goes from 11 to 13% to 37 to 38%, but a bystander wins the match outright half the time and about 15% of the duel's margin survives, so hearings stay as duels with both entries sealed. |
| `difficulty-ladder.ts` | How wide and smooth a range of opponent strength can the existing brains give? | About 530 Elo in nine classes, each beating the one below about two fights in three. The ramp is one handicap, a temperature on the trained brain's own ranking of its moves, with build points added for the bottom three classes. Slower decisions, a shorter repertoire, earlier checkpoints and style presets do not grade strength. A class is not equally hard for every weapon: one setting wins 7% as a hammer and 51% as a grabber against the stock field. About 590,000 fights. |
| `delve-face.ts` | In a fight in the Deep, does an operator giving one order every five seconds take part? | Yes. Unaided, a stock machine wins 10 to 23% against a Company saw at 80 points. With a rule-of-thumb operator it wins 37 to 62%, with an operator that looks three beats ahead it wins every fight, and with one that picks the worst order it wins none. Most of that is calls, and a call that drives the machine for a whole beat lets one repeated call win 95%. Plant is rarely worth the beat. Five seconds is the right beat. With no operator the script matches the engine fight for fight, and replays are exact. |
| `keeper-exposure.ts` (written earlier) | How exposed is a public keeper? | A lone keeper wins 9 to 13% against its best stock counter; a rota of three, 45 to 49%. |
| Engine survey (no script) | What does a fight in beats with outside support actions need? | Stepping, lockstep and timed orders exist. An operator who is not a fighter, repairs during a fight, and sides are small to medium changes. New floors are medium to large. Enemies with new weapon kinds, projectiles or obstacles are large, and the trained brain would need retraining. The full table is in The Deep. |

Anyone adding a script should know that the simulator staggers each bot's first decision by a value taken from the last digit of the match seed, so a script that ties seat order to seed parity sees only half the cases. The scripts above balance for it.

## Modelled on paper

Four models in `scripts/works-models/`, the Offices in several versions,, with a README, play draft rules with scripted players. They can show whether a number is roughly right, which is all they are for: a scripted player cannot tell you whether a rule is enjoyable.

| Model | Plays | Found |
|---|---|---|
| The Offices, six versions | A department of eight rooms. Also playable by hand as text. | The starting values in version two paid about three times hauling. A department sized for one pays three people about half as much each. |
| The wall | A scheme of 72 slots and residents of five habits | Holding crates back for the last slot places a fifth as many, building beside other streets earns about 16% more shares per crate, and denying the leader a bond has no effect. |
| A run | A generated wing and scouts of five builds and four habits | Following the pipe banks about 1.8 times what wandering does. Before ground was graded by depth, no other tell mattered and no scout was at risk. |
| Trade, first version | Four weeks of docks, bins, a Monday sheet and a train, with players of eight habits in towns of 3 to 120 | Sending one saved run blind loses about two fifths of income, and a book of four runs or one fallback recovers nearly all of it. A town needs about one line a player. Booking a lot made no difference. The train filled only at 15 crates of each good a resident and one and a half times the gate price. The model cannot see a crew closing itself off, which the reviews found. |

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

A descent as a whole, the progression lanes, tickets, standing orders, the Tote, goals, founding and knock-on effects have not been modelled or played.

## Other readers

Gemini and DeepSeek were briefed as senior designers of commercial online games. Their findings about where a rule breaks have been reliable. Their remedies sometimes assume a business: a sink because money must be drained, a mechanic because it retains. The game is free and is meant to stay so (see the Overview), and where I took a remedy of that kind I have said what it is for in play.

| Reader | Asked to review | Taken | Not taken |
|---|---|---|---|
| Gemini | Each first draft, then the descent, progression, betting and trade, then goals, founding, Trade's second version and knock-on effects | No fights in the Offices; no relay posts in the Deep; landmarks as public works; bills not scaled by headcount; the operator in a descent needs work only they can do; no automation of a fight at the face; no rust in the store; a junction worth fighting over; the seed drawing the Mayor's feats; effects that land at once; the Company answering the leaders and not the region; old hands that need winding | Removing a den's visible class; cutting houses; a shared trolley for everything a party carries; cutting the saved run, the Register and lots paid in kind; a vault through the Audit; rewards that cut one player's charge costs; dropping the mains altogether |
| DeepSeek | Each first draft, then the descent, progression, betting and trade, then goals, founding, Trade's second version and knock-on effects | Noise makes knowledge go stale; the ground keeps a timetable; three chairs, one by-law; the era's largest build falls in week eight; the tally tin; pending files with stated requirements; a broken feed ring; one posted price change a week; lots shared at the deadline; a board that shows wants; goals the player pins; founding the chairs; the school, the relief and the memorial; the belt; a cap of one Register entry a crew a day; the Mayor's crew barred from the prize list; a private payoff for every deed; counts in place of firsts; a stray that comes home to whoever woke it; the vote at the pit top; two hatches at a time; the era card | Cutting junction tolls; replacing a tender's build with three fixed types; removing the hearing from a contested memo; removing the second turn in the same room |
| Gemini 4 Neon, through agy | The concept's language, then this book's | The voice guide, about ninety in-game lines, the term changes, three passes of line edits, replacement screens | "Notice" in place of the alarm, and rewrites that changed a rule. Scrip and Run are left to you. After the third pass it still judged the prose machine-written. |
| A reader of the Schell book, cover to cover | The concept and the first two drafts | The theme; the Company; hearing days; a stated objective; the bench on the yard; scripted first visits; documents that record decisions | Cutting most of the town and the Offices' set pieces outright (they are deferred in the Atlas). Its proposal of four-bot hearings was measured and rejected. |

## Risks

| Risk | Question | Cheapest test |
|---|---|---|
| A hearing is not worth attending | Do three people open the replay of a fight they missed, and can each say why they lost? | Test 1 below, on the existing arena |
| A two-minute run takes no thought | By the eighth run, is anyone still reading the board? | Test 5 below |
| A fight in the Deep leaves the operator idle | With a lamp to aim, an item of plant to work and three tools, is the operator busy or idle? | A paper fight with a referee, before any engine work |
| Sealed entries do not fix the second-mover advantage in practice | With both entries hidden, do results follow skill at reading history? | Run a ladder of sealed duels among three people for a week |
| The Offices are a timetable puzzle and nobody fears the watchman | Six versions have not made him a threat without making losses unfair. Is a plan against a clock, with a walk out cut fine, enough for two people on voice? | Play the sixth version's text prototype with two people for an evening and note whether they talk during the walk out |
| Progression leaks into hearings | Do hearing results correlate with an entrant's gear or tickets? | Hold income per charge flat in the model, then check the first era's data |
| Giving crates to the town feels like paying a tax | Does placing a crate that could have been a bot part feel worthwhile? | Test 2 below, with a sheet of paper |
| The places feel like unconnected games | Which one do the first players ask to play again? | All five tests |
| Knock-on effects are noise | Can a hauler say on Monday why coolant fell, and who did it? | A pumps vote and one throw by hand inside test 5 |
| The game needs a writer it does not have | Can a relief, an era card or a pending file be made from stock parts, or by residents, and still be worth meeting? | Write three of each from the stock and show them to the first crew unlabelled, beside three written by hand |
| It costs more to run than one person will pay | What does a week of one town cost, with and without live fights in the Deep? | Price the table in the Atlas before the Deep is built |
| A goal is only a number | Does anyone change their evening because of a line on the docket? | Put a paper docket and a Register page on the table in every test |

## Tests before building

Each test needs the three people who will be the first crew, one evening, and someone to watch how they react.

1. Hold a hearing day with stock bots. Each player picks one, may change two rules on the bench, and holds a paper line with a hearing day. Run a docket of four fights at a set hour with everyone on voice, then one the next day while they are away, and send the replay. Record beforehand what you expect. Check whether they open the replay unprompted and whether each can say in a sentence why they lost, then repeat at half stakes and at double.
2. Build a wall on paper, using a sheet with 72 boxes in three rows, each marked with a good, and coloured chits dealt out as if hauled. Players go round the table six times placing in turn, initial each box and score bonds, and whoever tops it out draws the weathervane. Then offer each of them a choice between their last four chits and a second bot.
3. Play the Offices text prototype as it stands, with two people on voice for one department, then the same department with a third person joining alone an hour later. Note whether anyone laughs and at what.
4. Fight six faces of the Deep on the text prototype (`scripts/delve-face.ts`, with its rules sheet), each player with a machine they chose and the forecasting lamp. Two language-model testers have done this and said they were helping. Note whether a person says the machine was theirs, in how many beats they had a real choice, and whether they ask for another fight.
5. Trade for twelve whistles on paper: two districts on a sheet with the crusher and the wells between them, counters for crates, and a referee who writes each player's run book prices on a card. The set-up is in Trade. Note at which whistle each player stops reading the card.

## Questions for you

1. Who are the first three players, and what do they play now? What would make you say, a month in, that it was worth building?
2. Which place do you care about most, and would you build the game if you could build only that one?
3. Is the Company the right opponent? It replaces "the house" everywhere and gives the wipe a cause.
4. Do you accept hearing days? They replace the away rules with one hearing a week per line at an hour its holder chose, which is the largest change to anything you had settled.
5. Gear and tickets persist across eras and work only where you are present. Is confining progression to the Deep and the Offices acceptable, given that it leaves the competitive game without a personal ladder beyond a bot's certificate?
6. How much of No. 4 Seam do you want? As written, the seam is one strange material with a handful of effects.
7. Do you approve the term changes in Voice and cast? One of them replaces your own word: "delve" became "descent" on Neon's advice, and it can go back. Two are left open (scrip, Run), as is the title.
8. Trade now has prices that move once a week, a missing good in every district and a run book that makes the daily visit one press on most days. Is a slow market the one you had in mind, or did you want something a trader could play all evening?
9. The descent makes the Deep the largest part of the game to build. Is that the game you want, or should the Deep stay a place robots go alone?
10. What a player does in the Deep now pays them at once, is counted for the town, and can change rates, rooms and schemes for everyone. Both reviewers thought you had pictured something more immediate and more personal than my first version, and the second tries for both. Is it the kind of consequence you meant? Should one player's deed ever be able to cost a resident who was not there?
11. A town can now found offices that set goals for its residents, starting with the mayoralty. How far should that go: should the chairs themselves be founded, and should a town be able to write its own rules?
12. Inside the game, residents would speak through printed forms, stamps and stock lines, and talk freely only on their own Discord server. That keeps a town of strangers civil at no cost, and it also keeps them from saying anything unexpected to each other. Is that a game you would want to be a resident of?
13. Six versions of the Offices have not produced a watchman anyone fears without also producing losses that feel unfair. The sixth is a plan made against a timetable, with a walk out that can be cut to a tick, and both testers want to go back. I would stop chasing fear and build on that. Is a heist against the clock the Offices you want, or is being hunted the point?
14. Neon has reviewed this book four times and still finds the prose machine-written. I then had it draft ten of the game's own texts from facts I supplied, and they are better than mine (see Voice and cast). Should the game's text be made that way, with a person editing? And which of its ten term changes do you want?
