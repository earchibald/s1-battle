# Atlas

:::lede
This part lists candidate expansions with their purpose and cost, alongside the cuts, merges and deferrals that keep the first test build small. It also sets out the era's schedule across all three places, and a build order.
:::

## Era schedule

Tying the eight weeks to the Company's Audit replaces scattered events and an unexplained reset with a climax across all three places in weeks 7 and 8 {mine}.

| Weeks | Factory and the Deep | Town | Offices |
|---|---|---|---|
| 1 and 2 | Company gangs hold every line. Crews take their first lines and chart their home district. The Old Stores (levels 1 to 3) are open. | First schemes. The by-law vote. The first town meeting, where a new town founds its Clerk. | Ground floor only. |
| 3 | The Wet Levels (4 to 6) open. | | The first floor, once the town has built a Winding house. |
| 4 | The Deep's first public works take deliveries. | Wall, train and chairs all running. | The second floor. Pending files. |
| 5 | The Hot End (7 to 9) opens. | | |
| 6 | The Old Workings (10 to 12) open. | | The basement. |
| 7 | The Audit is posted. Company units come up from No. 1 Gate toward the yards and rise a class every few whistles. Their order of march depends on the mains. | Schemes stop. The monument course opens. | The Board floor opens if the Minutes are complete. |
| 8 | Hearings against the Company at every whistle. The region's entrant meets the gate's keeper in a hearing at No. 1 Gate. | Residents put surplus goods into the monument course. The winding-up. | The Board Meeting: the town takes the chairs and passes one resolution, which becomes the next era's headline rule. |
| Last whistle | The gates shut and everything inside reverts to the Company. | The town's picture is taken. | |

Framing the reset as the Audit accounts for the wipe in the fiction and puts every crew in a region on the same side for the final two weeks.

The prototype keeps this calendar for weeks 1 to 6, and since this morning it has part of weeks 7 and 8 {changed}. The four horizons open in weeks 1, 3, 5 and 6 as the table has them. The first floor of the Offices waits on the town's Winding House, the second floor opens in week 3 where the table says 4, the basement in week 6, or in week 3 if the town has voted the pumps onto the levels, and the Board floor as soon as the town's Minutes are complete, or in week 8 if they never are. The town's meetings fall on the Sunday of weeks 2, 4, 6 and 8.

When the prototype was tested this morning its Audit was one notice at the last whistle of week 8. A system for the last fortnight was fitted afterwards (`works/systems/audit/`), and this is what its rules said when I read them {new}. The Audit is posted at 06.00 on Monday of week 7. From then a Company unit files a claim against a line that a crew holds, one at each whistle in week 7 and two in week 8. The order of march is set by one of the mains, the stores conveyor: turned to the gate, the units take the lines nearest the yard first, and turned to the lines, the farthest. The first units are Class D and the class rises every six whistles, with a class added throughout if the shutters stand open. That ladder has since gone {changed}: the Company sends against each keeper the unit it would beat 75 times in 100, 95 while the town holds 3 lines or fewer and 60 while it holds 8 or more, within two classes of a day's class that rises from C every 12 whistles (see [Lines and hearings](#lines)). A claim is heard three whistles after it is filed and is fought by the holding crew's keeper, and its entry is sealed a whistle before it is heard. A resident can stand their own machine for a line held by a crew that is not theirs, but only where its form against the Audit's unit is higher than the keeper's, as [Neighbours](#neighbours) asks; the shed's machine cannot stand. A line that is lost goes back to the Company and is held there by a unit of the class that took it, and no crew may file against another until the gates. A crew may take such a line back for the town. In the town, schemes stop and the monument course opens (see [The town](#town)).

In week 8 every resident has one say on one of three resolutions, a turn as it was first called {changed}. They are the three this part gives as examples in the table below: a fourth whistle on Saturdays, a longer notice before the Audit, and a second scarce good on the train. A turn costs no charge, and it counts double for a resident who has opened the strongroom on the Board floor of the Offices. The resolution with most turns at the last whistle is in force for the whole of the next era, and a tie goes to the one first on the paper. At the last whistle the town's picture is taken and kept for the two eras after: the lines held and by whom, the claims filed, held off and lost, the wall, the chairs, the era's firsts, and every resident by name with their best deed. The lines held at the gates are entered in the Register. Every purse goes back to 100 cr and every store is emptied, favours whose debtor's lamp is out lapse, and tickets, kit, brass, tape, articles and what the town built are kept. A kept article is stamped with its era and the Offices hatch will not buy it, so an article cannot carry credits across the Audit.

Three things in the calendar are still absent. There is no hearing at No. 1 Gate between the region's entrant and the gate's keeper. There is no winding-up. There is no Board Meeting: the town does not take the chairs, the resolution is passed by turns over the week and not at a sitting, and the three on offer are fixed where the table has the Minutes offer them. The by-law vote is built in the town; the Minutes now open the Board floor early.

The check that plays an era through the Audit counted 46 claims and 4 of 12 lines held at the gates, with the fourth whistle resolved on 9 turns of 25 {model}. In a run of my own over ten unattended towns, the town went into the Audit holding 7 to 12 of its 12 lines and held 2 to 5 at the gates, and nine of the ten resolved the fourth whistle {model}. The march was still being tuned when I ran it, and an earlier run by another hand gave 2 to 7. Since then a line the Audit takes is held by its unit's class, which made a retaken line much harder to get back, from 68 in 100 to 38: over ten seeds the town went in holding 10.2 lines on average and held 2.9 at the gates, one seed none {model}. This evening the Audit's check on seed 1961 has the town going in with 11 and keeping 3 unattended, and 11 and 2 for a resident who follows the docket's Audit card; that card was a job to do at 23 of the 42 march whistles, short of the check's own floor of 60 in 100 {model}. With units matched to each keeper's record, ten towns of 24 each played twice held 2 to 6 lines at the gates on every seed, and a resident following the docket's card kept as many or more on 9 of 10 {model} {changed}. Two draws were too few to tell a rule from the dice, so the check now plays each town with ten draws of the Audit's fights: 92 of 100 held 2 to 6 at the gates, and a follower kept as many or more in 93 {model} {changed}. The fortnight has been played in a browser by the agent that built it, all 42 whistles, and for six whistles of week 7 by the play report's tester, and the [Verdict](#verdict)'s third sitting went through all of it on the earlier march {changed}, so the climax this section argues for is still the part of the era about which least has been learnt.

In the morning's headless simulation the town had taken all twelve lines from the Company by week 4 and had a resident at the Level 11 inset by week 8 {model}. In my ten later runs the lines in crews' hands at the end of weeks 2 to 6 numbered from 5 to 12, so that does not happen on every seed, but every town went into the Audit holding most of the works. With so little left for the Company to lose, the march from the gate has to be an attack on lines the crews hold. That is how the table reads, but I had not seen until the simulation how early the Company runs out of ground.

## Candidate additions

Leave every item below out of the first test build. The prototype ignored that for three of them: the Register is built, a personal ambition stands where crew ambitions were to go (both in [Goals and rewards](#goals)), and three resolutions are put to the town in week 8 (above). The rest are unbuilt.

| Item | Description | Purpose | Cost |
|---|---|---|---|
| Crew ambitions {new} | On day one each crew picks one of five ambitions: hold three lines at the Audit, reach No. 1 Gate, raise the tallest monument course, complete the Minutes, top the roll of shares. The Fair's prizes follow them. | Gives each crew an explicit era goal, so crews in the same town can pursue different aims. | A list and a page. |
| Resolutions {new} | The Board Meeting passes one of three resolutions offered by the Minutes. Some change a rule for the next era, such as a fourth whistle on Saturdays, a longer notice before the Audit, or a second scarce good on the train. Things that last are founded separately, at the town's fortnightly meetings: the chairs, the mayoralty, a school, the relief (see Goals and rewards). | Makes each era differ from the last, and gives the town's final act a consequence. | A deck of rules that each have to be safe. Start with six. |
| The Register {new} | A book in the square of the era's firsts and the town's standing records, with a second page of all-time firsts that the Audit leaves alone. An entry pays a brass tag and a line in the Shift Report. | A page of open goals from the first day, in a town of any size, and a clean page for newcomers after every Audit. | A table and a page. Firsts need the same event log the Shift Report reads. |
| Written by residents {new} | Residents write some of what the game needs written by hand: a pending file, an old hand's job, a feat for the Mayor's draw. A submission is checked against a form, and enters the stock for other towns. | The game has no staff, and writing for one another is a way for residents to matter to people they have not met. | A form for each kind and somebody to read them. It cannot open before conduct has rules (see below). |
| Legends {new} | The machine that wins a region's final retires to the Museum. In the next era its build and rule tree drive a named stray in another region's Deep, and its wreck holds its plates. | Carries residents' history across eras without carrying over any advantage. | Builds are already stored as data. A naming rule and a placement rule. |
| Pending files {new} | A dead clerk's unfinished business, such as a complaint about the canteen spoons unanswered since 1961. The file lists what it needs (a record from Personnel, an inventory from Stores, a stamp from Welfare). Closing it adds a small plaque in town and a pocket piece. Written by hand, a few per era. | Puts you into the Offices' fiction and gives a reason to go back other than loot. | Authoring time only. A pending file reuses the seal mechanic. {theirs:DeepSeek} |
| Payday | The week's unclaimed wages sit in the basement vault. Three settings in three departments must be made by Friday, by any crews, and the pot is split among those who made one. | A weekly joint task for several crews in the Offices. | A second set piece on room rules that are not yet proven. Defer until they are. |
| Lodges | A guild for each trade, across crews, with a hall in town, a weekly set task and a ladder of times. | Somewhere to compare yourself with others of your trade, and a personal ladder outside hearings. | Deferred. A lodge is one more social layer beside crew and town, and letting members certify each other invites abuse. Reconsider once tickets have been played. |
| A sinkers' level {new} | Each era the Company's sinkers have cut one further level below the twelfth, written by hand. | A reason for veterans to go back down, and a depth record that moves. | One level of authoring per era. |
| Lightweight class | Thirty-point machines in the same simulator. | A cheaper first machine, a class for Saturday's bout, and culverts in the Deep too tight for a full frame. | Works in the simulator as it stands: fights last 40 s against 37 s, and one pairing in twenty-one stalls. {measured} |
| Other towns | Every region's town is on one railway. Residents can visit another town, bid in its sale, and send their Marshal's machine to its Grandstand. A towns' cup at the Fair. | Extends the shared universe to people as well as machines. | Needs a second region. |
| Time trial and crate push | A machine against a hall's hazards on a clock; two machines pushing a crate. Entered with working builds. | Gives hauler builds something to win. | One new win condition in the simulator for each. |
| The prediction | A newcomer can ask for a foreman. Before each of the newcomer's postings, both write down what they expect it to earn, and the log scores them, for nine shifts. | Teaching without one resident watching another's screen and without free text. | Small. {theirs:DeepSeek} |
| Workshop | Furniture and street fittings made from goods and a pattern-book page from the Offices. | A use for goods connected to your house. | A catalogue of items to draw. |
| Gazette | A weekly paper for a region, generated from the log: the roll, the bench, the hearing list, lost property, and one fight described in full. | The Shift Report runs three times a day and will wear thin. A weekly carries the stories. | Templates and editing. |
| Vending counter | Deep in the factory, a counter that accepts goods and returns an unknown item. | A small gamble with a story attached. | One table. {theirs:DeepSeek} |
| Recorded shift | A hall whose log shows a full crew at work with no machines in it. | Atmosphere, and a way to deliver a page of the Minutes. | Hand-written, a few per era. {theirs:DeepSeek} |

## Cuts, merges and deferrals

The criterion was whether a system serves several purposes, as the 60-point build, the whistle and goods do (goods are cargo, machine parts and building material). Most items below served one.

| Item | Decision | Reason |
|---|---|---|
| "The house" as crews, punters, parties and price-setter | Merged into the Company | See Voice and cast. |
| House-run crews in the league and the town | Cut | The Company holds lines and loses them. It takes no chairs or cups and makes no visits to the Offices. |
| Away rules (one hearing a day, half the lines sealed, the away tin, cold claims, right of return, mothballing) | Replaced by hearing days, if they test well | Six special-case rules existed to patch continuous vulnerability. See Lines. |
| League season, fixed-odds book, ballast, freight rights, tiers, trials, the strike, the marked leader | Deferred until a second crew exists | A second competition designed for eight crews, unneeded while the first town has one. The existing code stays dormant. |
| House punters and the free pick'em | Cut | The Tote takes bets on Company hearings, so there is always another side. |
| Standing (a rating per verb, decaying a third each era) | Cut | Titles and plates cover it and are visible. |
| Five kinds of clue for traders | Two at first: what you can see, and what you saw and when. Timetables, signs and traffic return one at a time. | The concept's own risk list expected clue-reading to feel like homework. |
| Odds a crew learns by counting | The chart counts for you ("3 of 5") | Removes bookkeeping from the resident. |
| Names chosen from three generated options | Free naming for your own machines, house and street, with a report button. Stock names stay on the shared map. | Residents get more attached to things they name themselves. |
| No gifts and no talk | Replaced by gifts with a docket and printed ask slips ([Neighbours](#neighbours)) | Friends need to hand each other things, and strangers need a way to ask. A gift records who gave it; outside the crew it is limited to three holds a week in the prototype, and credits are never given. Nobody types free text. |
| The Company's relief in empty houses | Cut ([Neighbours](#neighbours)) | A name that is not a person makes every name doubtful. An empty house stands TO LET; the Company works under its own name. The prototype keeps simulated residents only as understudies behind `?people=`, acting under a person's rules when present. |
| Fights between tenders and office machines | Cut from the Offices | The fights made the rooms slower without adding a decision, in four series of playtests. The thirty-point fight moves to the lightweight class. |
| "A wrench in the works" and the clock-adjustment memo | Deferred | The simulator's floor is a constant and cannot be changed per fight without engine work. {measured} |
| Rack fittings and yard fittings | Folded into the town's buildings | Two extra inventories that duplicated what a building does. |
| Programs as players, standing orders, the API, hosting | Moved to builder's notes | Architecture and the scripting of machines belong in technical documents. |
| Counters priced as pools, and five kinds of clue | Replaced | A schedule of rates revised each Monday, finite docks and bins, and one board that leads with what changed. See Trade. {model} |
| A ring of five goods, each feeding the next | Replaced | A crew with one line of each could feed itself and trade with nobody. Raw goods now come from works no crew can hold, and each district lacks one made good. {theirs:Gemini} {theirs:DeepSeek} |
| Rust on crates over the store's limit | Cut | It sent people to the game to stop a loss. Overflow is sold to the Company at the floor price. {theirs:Gemini} |
| Pickets and skirmishes over a refused toll | Replaced | A fight that could start at any hour, which hearing days were meant to end. A junction is held like a line, charges a toll and keeps a tally of what crosses, and a refused toll is heard on the junction's hearing day. |
| Conduct: keeping abusive people out | Deferred, by your instruction | The design has places where one resident writes what others read: names, notices, a prize list, a plaque. Each will need rules and tools before strangers share a town in their own words. A first town of friends does not need them, and [Progression](#progress) describes a first version in which residents speak through printed forms and need none. |
| Booking part of a dated lot | Cut | No gain over racing for it in the model. {model} |
| Tea as upkeep | Cut | Feeding a line is the standing cost of holding it. |
| Hauling as the main daily action | Replaced by the day sheet ([the visit](#visit)) | Runs settled when sent let one act be repeated for pay far above any price. The machine now does one posting a shift, a hold of 2 crates for the Company, the crew, a neighbour or the town, chosen against people and settled at the whistle. Whether choosing a box is worth two minutes on the eighth day is still untested with a person. |
| Scouting by machine as the Deep | Moved | You go down the Deep in person. A descent takes the machine with you and spends the next box on the day sheet. |
| Relay posts and the wire | Cut | A crew had to haul goods to buy the right to steer. {theirs:Gemini} |
| A Deep with no bottom | Cut | Twelve levels and one new hand-written level each era. A generated tail would have no end to design toward. |
| Betting beat by beat on a friend's live fight; odds offered between residents | Cut | Staking beat by beat pays an operator to play badly while a friend bets against them. Odds between residents let one account pay another. |
| The Clerk and Banksman trades; a count of actions by hand before a practical | Cut | The Clerk's abilities were conveniences and the Banksman's were charge savings. The count was a grind that could be farmed in safety. |
| Selling gear for credits | Cut | It would carry strength from the Deep into hearings. Gear is swapped for gear or broken for brass. |
| Four-machine hearings | Rejected | Measured: a bystander decides half of them. See Lines. {measured} |

## What it costs to run

You pay for the service, so each part of the design is listed here with what it asks of a server. None of it has been priced.

| Part | Asks for | Note |
|---|---|---|
| The site | Static pages | Close to nothing |
| The clock | Three ticks a day for each town, and a docket of hearings on the hour | One small machine that is always on |
| A hearing | About forty seconds of simulated fight, run faster than real time | The simulator is deterministic and already steps many ticks in one request {measured} |
| Opponents | Nothing for each fight | The trained brain is a file loaded into the game. No outside service is called. |
| Replays | A seed and each seat's inputs | A few hundred bytes a fight |
| A face in the Deep | A fight stepped beat by beat for a party that is present | The heaviest ordinary load, and unmeasured |
| An agent at the Control Desk | A paid model call at every beat | The only cost that rises with each use. Keep it to announced events, or leave it out. |
| The game's text | A model drafting to supplied facts, once for each era | Paid at writing time, with nothing owed while the game runs |
| Discord | Sign-in and one webhook | Free |

The agent at the desk is the feature most at odds with the aim. A boss driven by a rule tree with phases costs nothing to run, and may be enough.

The prototype asks a server for nothing {new}. It is static pages, and every rule, fight and simulated resident runs in the browser from a seed. By this morning's checks one whistle for a town of 24 computes in about 9 ms, and a saved game is 115 to 270 KB over two eras, kept in the browser. It makes no paid model call anywhere: there is no agent at the desk, and its text is assembled from stock parts. That puts a floor under the table above and says little about the rows that cost money, because the prototype has no clock of its own, no second person and no Discord. The resident sounds each whistle, so nothing happens while they are away, which is the opposite of the game described.

## Build order

Run the paper tests in the Evidence part first. They need no code beyond what exists.

Then build one slice in this order, checking each step before starting the next:

1. A line, a Company gang, a hearing day and the bench, for three friends, on the arena as it is, with a docket at a set hour.
2. The yard and the two-minute visit, with the bench on it, the board, and a run whose result is a machine moving on a map. Runs have since been replaced by the day sheet ([the visit](#visit)), and the two-minute visit is now the choice of one posting.
3. One wall: a scheme sized to three people, crates placed by hand, and a raising.
4. One face in the Old Stores on the existing arena floor: a fight in beats with one item of plant, a lamp and two tools, against a Company unit. The engine survey rates this as small to medium changes.
5. One level of the Old Stores as a drawn plan with an inset, a cache and that face. One trade's first ticket, and Same run, which has since been cut with the runs.
6. Reception and the Post Room, if the paper version made two people laugh.

Deferred beyond that: everything in the table of candidate additions, the horizons below the Old Stores, new floors and enemies that are unlike the arena's machines, the Offices above the ground floor, the Tote's markets other than the pool and the coupon, a second crew, the league, and programs.

That order was not followed {changed}. Before any paper test was run, a prototype of every slice at once was built in about two hours by eleven agents working in parallel, each on one place, and then joined up and driven by scripted testers in a browser. It is client only, for one person. It now takes a town of 3, 6, 12 or 24 occupied houses (`?people=`), in streets of four that are the crews; the other residents are simulated understudies, who act only when their lamp says they looked in and then under a person's rules, with their own purse and store ([Neighbours](#neighbours)). It includes most of what the last paragraph deferred: all four horizons, the Offices on every floor, up to six crews, the Tote, the mains and their knock-on effects, founding and the Register, the ticket office, and the day sheet ([the visit](#visit)). Thirteen headless check scripts passed when the build was first joined, one of which played a scripted fortnight and asserted 29 joins between places. The code has been changed by several hands since. At the last full run, at 15.57, every check passed: the typecheck, the era check at all four sizes of town, 41 of 41 joins, each place's own check, the build and a browser smoke test with no console errors. Every place has been changed again since then, and this evening the Audit's check fails one assertion of 247 on seed 1961 (above).

What the build order was protecting is what the prototype lacks:

| Step | Built | Not built |
|---|---|---|
| 1 | Lines, gangs, hearings on the calendar, sealed entries. The bench, fitted after the morning's tests {new}: ten parts and their techniques within the 60 points, a rule tree of up to ten rules edited one at a time, a watched trial that certifies the machine to a Company class if it wins, and fifty unwatched trials at no charge, set beside the fitted build's figure. Fitting a changed sheet costs 6 charge. | Three friends. A hearing hour the holder chose, the adjournment, and patterns taken from the gangs. The Foreman's bench ticket for entries by rule is in the yard as a press. A neighbour's pattern can be sparred or tried fifty times on the bench and never fielded. Nobody who is a person has yet built a machine at the bench and taken it to a hearing. |
| 2 | The yard, the board and the day sheet. Runs and the run book are gone ([the visit](#visit)). | Nothing moves on the plan. A posting shows its result in the next Shift Report. |
| 3 | The whole wall of nineteen schemes, cut to the town's hands with each share held to Thursday ([Neighbours](#neighbours)), so a scheme in a town of three is sized to three people. A monument course and the monument's list, and down tools. | A raising |
| 4 | A face fought in beats with a lamp, plant and orders, on the arena floor | Nothing of the step is missing. A party at a face is. |
| 5 | Twelve levels, each a drawn plan with insets, caches and faces. The ticket office with all four trades and the Foreman's, joined to the game: practicals struck in the Deep, plates, patterns and entries for a neighbour (see [Progression](#progress)). The standing order that sent a saved run at each whistle is gone with the runs {changed}. | A person sitting a practical. |
| 6 | The Offices on every floor, for one visitor, with a second signature from a neighbour for the doors and safes that want two | A pair of people. Whether two people laugh. |

And beyond the steps: real neighbours, any clock that runs while the resident is away, Discord, the last fortnight as anything a person has played, the gate's hearing, the winding-up and the Board Meeting, Saturday's sale, houses beyond five rooms and a mantelpiece, and conduct. A bout on the town ground is built, on a slip the other resident must accept, and so is the Tote's Saturday open challenge, entered by a press. Each check before the next step was meant to be a person's reaction, and there has been none. The paper tests in the Evidence part are still the next thing to do. The faces, the wall and trade can now be tried on the prototype in place of paper, by one person at a time.
