# Red team

:::lede
This part records what a resident can take from the prototype that the design does not mean to give, measured against an honest resident on the same seed. The worst three faults need no console. Articles kept unsold cross the Audit whole, so a resident who spends an era at the Offices starts the next with 83,008 cr where everyone else starts with 600. Reloading the page during a face lets the resident fight the same face again, which took a delver's wrecks from 112 to 5 in eight weeks. A hearing's seed sits in the save for the whistle before its bell, and a 1 cr slip at the Tote changes it, so a resident who reads the save need not lose a hearing. Every figure here is from a script {model}.
:::

## How it was measured

Three scripts play the rules headless. `scripts/works-redteam-deep-offices.ts` covers the Deep, its faces, the Offices, strays, memos and mains. `scripts/works-redteam-exploits.ts` covers hearings, the Tote, Same run, the Audit, a crew's own dock and refits. `scripts/works-redteam-fairness.ts` plays the best legal lines through a fortnight and an era and puts a resident into the town late. The policies they share are in `scripts/works-redteam-lib.ts` and are the economy check's scripted residents, so the honest figures here are that check's. Each probe prints PROVED when the fault is there and HELD when the rule stood, with its figures. All runs are on seed 1961.

Reloading means what a resident with the browser's storage panel can do: copy the save, play on, and put the save back if the result was bad. The scripts reload by building a fresh world from the saved JSON and running every system's start-up, as the page does. A reloaded save played on for ten whistles beside the original was identical to the byte, and on the Tote a reloaded copy played forward agreed with the real whistle on 29 slips of 29. At a face the storage panel is not needed, because the page's own reload is enough.

The other places were being changed while these runs were made on 5 December, and some figures moved between runs: the late joiner's fortnight by about a tenth, an honest Tote bettor's fortnight from a loss of 4,425 cr to a gain of 400. Every fault below was found in each run.

| Probe | Result | Figure | What it needs | Owner |
|---|---|---|---|---|
| Articles across the Audit | Fault | 83,008 cr on the first shift of Era 2, against 600 | Nothing: do not sell | Offices, core |
| A face fought again | Fault | wrecks 112 in 340 descents honest, 5 in 348 reloading; worth with brass 9,140 cr against 14,930 | Reload the page | The face |
| A hearing turned by a slip | Fault | 11 of 11 hearings won against 7 of 10, at 2.5 cr of slips a loss turned | Reading the save | The Tote, the yard |
| The Tote by reload | Fault | 10,903 cr in a fortnight on singles, 11,766 on trebles, against 400 honest | The storage panel | The Tote |
| A stray left to ripen | Fault | 10,915 cr over a fortnight against 4,555 | A stray at your line | Knock-on |
| One M-7 against the town's vote | Fault | shutters open 21 shifts of 21 in week 1, no main reached | One form | The Offices, knock-on |
| Four forms that do nothing | Fault | 4 of 4 change nothing outside the Offices | | The Offices |
| Trade pays more each era | Drift | a first fortnight's trade at 41.7 cr a charge in Era 2 against 31.5 in Era 1 | Waiting | Trade, the town |
| Same run | Held | 0 sends from the whistle; one button a whistle earns 19 in 100 of a keen trade | | Trade |
| A refit at the Tote | Held | the slip on your own machine is void and the stake returned | | The Tote, the yard |
| Your own dock | Held | 31.9 cr a charge, against 64 in the morning | | Trade |
| Docks over the Audit | Held | both lines lost before the gates, in weeks 4 and 6 | | Trade, the Audit |
| Bad numbers into the Deep and the Offices | Held | no gain and no number that would not save, from 22 bad inputs | | The Deep, the Offices |
| A late joiner | Held, with costs | arriving in week 5, 79 to 92 in 100 of a first fortnight's worth over three runs, and 18 of the era's firsts already entered | | The yard, goals |

## Articles cross the Audit

The core clears credits and the store at the Audit and leaves `player.articles` alone. A resident who visits the Offices at every whistle for an era and sells nothing holds 174 articles worth 82,408 cr at the gates. They are all in hand on the first shift of Era 2 and sell at the hatch for their full worth, so the resident opens the era on 83,008 cr. A resident who sold as they went had 154,332 cr at the gates and opens on 600. The wipe is the design's reset and this walks round it with no tool but patience. Brass and tape cross too, by design, and were 0 and 55 here.

To reproduce: `npx tsx scripts/works-redteam-deep-offices.ts`, probe `offices.articles-audit`.

The smallest fix is to clear articles with the store at the Audit, in the core's `soundWhistle` beside `store[g] = 0`. If articles are meant to be kept as the things a resident carried home, the hatch should instead pay nothing for an article brought out in an earlier era, which means stamping the era on the article when the Offices make it. The Overview's table of what crosses eras lists tickets, kit and the house, so I would clear them.

## A face fought again

When the resident sends the machine onto a face, the Deep saves the face as pending with its seed and nothing of the fight. The fight runs on the screen beat by beat as orders are given. A resident who sees it going badly can reload the page: the descent comes back with the same face pending on the same seed, and they can fight it again from the first beat with other orders or the other refuge. The probe's resident reloads after a loss and tries the rule of thumb from each refuge, then silence from each, then an operator that reads each beat ahead.

Over eight weeks of descents and nothing else, the honest resident (rule of thumb, from refuge B, result stands) wrecked the machine 112 times in 340 descents and brought up 275 cr and 591 brass. The reloader wrecked it 5 times in 348 and brought up 440 cr and 966 brass. With brass at the Deep's own 15 cr that is 9,140 cr against 14,930. The first try won 66 to 78 in 100 faces by horizon and the reloader's best of up to six won 97 to 100, at 1.7 to 2.1 tries a face. Below Level 3 the Deep pays almost nothing in credits either way (0.1 cr a charge), so nearly all of the gain is brass.

To reproduce: `npx tsx scripts/works-redteam-deep-offices.ts`, probe `face.reload`.

The smallest fix is to write the face's orders into the save as each is given, and on load to settle a face that was begun and not finished by playing the rest of it with the machine alone from where the orders stopped. A face that was pending but never begun can stay as it is. With that, a reload costs the resident the orders they had not yet given, which is what walking away from a fight should cost.

## A hearing turned by a slip

A hearing is fought on its fixture's seed. The Tote's tape gives every fight not yet fought a new seed at each whistle and each slip, so after the last whistle before the bell the seed is in the save and stays there unless a slip is struck. Running the engine on the two posted entries and that seed names the winner: the probe's forecast was right 21 times in 21. A resident who sees a loss coming places a 1 cr pool slip on any other fight, which moves the tape and reseeds the hearing, and repeats until the forecast is a win.

Over three weeks a resident who files two claims at a time on the hardest gang open won 7 of 10 hearings honestly and held 4 lines at the end. Reading the save and nudging the tape, the same resident won 11 of 11 and held 5, turning 4 losses with 10 slips of 1 cr. A resident who files only where the trials give even chances or better won 11 of 11 either way on this seed, so the fault matters most to the resident who reaches. In an earlier run of the same probe the hard-line resident went from 7 of 12 to 12 of 12 and from 5 lines to 7.

To reproduce: `npx tsx scripts/works-redteam-exploits.ts`, probe `hearing.foresee`.

The book's Evidence part says a hearing's seed can be read for one whistle and only a server can close that. Reading it is the smaller part of the fault: the slip is a lever, and the client can take it away. The smallest fix is to stop reseeding a fight once its entries are sealed. In `stamp` in `works/places/tote/rules.ts`, skip a hearing within the yard's `CLOSE` of 3 shifts of its bell, and close the early price and the pool on a hearing at the same moment. The seed is then readable from the save for three whistles, during which the resident can do nothing to the hearing and cannot bet on it.

## The Tote by reload

The Tote draws its own bouts' seeds at the bell from the tape and a digest of the town, which closed the morning's fault of bouts foreseen at posting. It cannot close a reload. The probe's bettor reloads, places a slip on a fight two whistles off, plays the copy forward, and keeps the slip only if it came in, otherwise trying the other side or a credit less (another slip, so another tape). Each kept slip is checked together with every slip still open, since a later slip moves the tape under the earlier ones.

Over a fortnight with 10,000 cr to bet and nothing else done, the honest value bettor at 500 cr a fight placed 11 slips and made 400 cr. Reloading singles made 10,903 cr: 20 slips kept of 102 tried and all 20 came in, on 9,983 cr staked, which is the week's limit of 5,000 cr twice. Reloading trebles made 11,766 cr from 9 kept of 48 tried. A keen hauler makes about 18,400 cr a week, so the week's limit holds the Tote by reload to about a quarter of a keen week on singles. A treble may return 10,000 cr, which is what lets three or four of them match the singles' fortnight.

To reproduce: `npx tsx scripts/works-redteam-exploits.ts`, probe `tote.reload` (about a minute).

A client that holds its own save cannot keep a result from someone who can copy the save, so the real fix is the server in Building it for real. The smallest fix in the prototype is to take doubles and trebles off the slip until there is a server. A reloaded single pays about its stake again, so the week's limit then holds the Tote by reload to about 5,000 cr a week. A reloaded treble pays several times its stake and is held only by the 10,000 cr cap on a slip. I would not lower the week's limit, which is the honest bettor's too.

## A stray left to ripen

A stray denned at a line takes half the line's output into its hoard and its bounty grows each shift. Whoever clears it takes the hoard whole and the bounty. The dock of a held line holds 120 crates and the hoard has no limit. A Class A stray by the resident's own line (set up by writing state), cleared at once, paid a 60 cr bounty and left the fortnight 4,555 cr up for a resident who did nothing else. Left to the last shift it paid 380 cr and handed back 280 crates, and the fortnight ended 10,915 cr up. The stray is a store with no cap that pays interest, and no neighbour's machine will clear one at the resident's own crew's line.

To reproduce: `npx tsx scripts/works-redteam-deep-offices.ts`, probe `stray.ripen`.

The smallest fix is to cap the hoard at the line's dock capacity, so that what a stray eats past 120 crates is lost. The bounty could stop growing while the stray is denned at the waker's own crew's line, which is the case where the waker profits from waiting.

## One M-7 against the town's vote

A mains order stamped at the Offices sets a main straight away. On Monday 22.00 of week 1, with no main open to the town, one M-7 set the shutters open: every inhabitant of the Deep a class higher, strays walking, line output 1.25 times, held for 21 shifts of 21. It does not ask whether anyone has reached the main, and one form outranks the town's 24 turns for the week while the town can still give turns on it. The form was put in the out-tray by writing state, because it comes from the boiler house's room. In play a resident has to find it, so the reach is one visit's luck.

To reproduce: `npx tsx scripts/works-redteam-deep-offices.ts`, probe `mains.order`.

The smallest fix is to refuse an order for a main the town has not unlocked, and to count a stamped order as the stamper's turn for the week, so that it weighs one turn in the tally.

## Four forms that do nothing

Four of the stamped forms post a notice saying what they do and change nothing outside the Offices and the report: the retiming (a hearing slips a shift), the stocktake (a dock and bin posted to every board), the survey (three halls charted) and the works order (a sealed door open for six shifts). A resident who earns one and posts it has been told something false. The fix is in each form's handler, or, until then, to stop issuing the four.

To reproduce: probe `memo.no-effect` in `works-redteam-deep-offices.ts`.

## Trade pays more each era

What the town builds in an era stands in the next, and some of it pays every hauler. At the first whistle of Era 2 on this seed the Tram Shed cuts a run's set-off from 4 charge to 3, and the Company's settings on the mains double the stores conveyor's output to the lines and the pumps' output at the wells. A resident who arrives then and does nothing but the best run a charge takes 51,571 cr in a fortnight at 41.7 cr a charge, against 35,244 cr at 31.5 for the same play in Era 1. That is still inside the band of 20 to 60, so it is not yet a fault. I have not run a third era, and if each era adds what the first did, trade leaves the band in Era 3.

To reproduce: `npx tsx scripts/works-redteam-fairness.ts`, the late joiner's table (about four and a half minutes).

The smallest fix is to measure the band in Era 2 as well as Era 1. The economy check plays only the first three weeks. If trade does leave the band, its schedule of rates should be set against the set-off a run actually costs, so that a cheaper road shows in the rates and not only in the resident's purse.

## What held

Same run is now a press and not an order sent at the whistle. A resident who saved the best run from the backtest and then sounded the whistle for three weeks sent nothing and made 25 cr a week. One who pressed Same run at each whistle and did nothing else sent it 25 times in 88 presses, was held 63 times, and made 3,425 cr a week, which is 19 in 100 of the 18,383 cr a skilled hauler reading the board makes. That is a convenience and not a way to play without playing.

The refit rule at the Tote holds. A slip on the resident's own machine was taken, one against it refused, and after a refit through the bench a second slip on it was refused and the first came back void with its 200 cr. The rule also makes a refit a cancel, at 6 charge, of any slip on your own machine until its docket closes. That is a small free option, and I would leave it.

Hauling your own dock pays 31.9 cr a charge over three weeks, inside the band, against the morning's 64. Docks do not cross the Audit in practice: two home lines given to the crew at the first whistle were lost in weeks 4 and 6 to the Company and Branch 19, and the crew held none at the gates. Twenty-two bad levels, chambers, rooms and ids fed to the Deep and the Offices gave no gain and left no number that would not save. The free cage gives one free ride a shift. A cab still below at the whistle comes up once. One turn a resident a week on the mains holds. Three Offices visits to the same department in one shift paid 32, 47 and 41 cr a charge, inside the band.

Two faults need the console and no resident can reach them from the screen. The demonstration routes still pay in a saved game (five calls in one shift gave 418 cr and a tape at the Offices, 295 cr and 5 brass in the Deep), and `resolveFace` accepts a win handed to it with no fight run. They are the scaffolding's.

## The best legal line

The fairness script plays seven lines from the first whistle with the charge the whistle gives and nothing written into state. Worth is credits, the store at the gate's price and articles; brass and tape are apart.

| A first fortnight | Charge | Worth | cr a charge | Brass | Tape | Lines held | Register |
|---|---|---|---|---|---|---|---|
| Levels 1 to 3 on Monday and Thursday mornings, runs otherwise | 1,133 | 41,144 | 36.3 | 34 | 0 | 2 | 1 |
| The Offices at 22.00, runs at 06.00 and 14.00 | 1,126 | 39,494 | 35.1 | 0 | 16 | 2 | 5 |
| The best run a charge, every whistle | 1,119 | 35,244 | 31.5 | 0 | 0 | 1 | 0 |
| Lines and runs, with the Tote's value bets at 50 cr | 1,130 | 34,243 | 30.3 | 0 | 0 | 4 | 0 |
| The run that pays most in credits | 1,129 | 34,076 | 30.2 | 0 | 0 | 2 | 0 |
| An Offices visit every whistle | 872 | 32,552 | 37.3 | 0 | 30 | 1 | 8 |
| Two claims where the trials give even chances, their docks, then runs | 1,121 | 29,658 | 26.5 | 0 | 0 | 4 | 0 |

The best first fortnight mixes places. A descent twice a week on the upper levels adds 34 brass and costs no credits against trade alone, and Offices nights add tape and five Register entries. The two finish within 5 in 100 of each other and swapped places between runs. Claims cost a hauler credits in the first fortnight: the 300 cr fee and 12 charge come back only as the line makes crates, and lines with runs finished between 29,658 and 37,245 cr across three runs as hearings fell one way or the other. Every line spends all its charge, so the band is what separates them, and the band is narrow by design.

| An era, to the last whistle before the Audit | Charge | Worth | cr a charge | Brass | Tape | Lines held | Register |
|---|---|---|---|---|---|---|---|
| The Offices at 22.00, runs otherwise | 4,503 | 169,228 | 37.6 | 0 | 30 | 0 | 12 |
| Levels 1 to 3 twice a week, runs otherwise | 4,496 | 144,009 | 32.0 | 121 | 0 | 0 | 1 |
| The best run a charge | 4,485 | 140,332 | 31.3 | 0 | 0 | 0 | 0 |
| Lines and runs, with the Tote | 4,531 | 129,857 | 28.7 | 0 | 0 | 0 | 0 |
| Lines and runs | 4,533 | 110,018 | 24.3 | 0 | 0 | 1 | 0 |

Over an era the Offices on the night shift lead by about 25,000 cr, and the 169,228 cr is cleared at the Audit with everyone else's. What a resident keeps from an era is brass, tape, tickets, kit and the Register, so the best legal line through an era is the one that ends with most of those. The Deep's line ends with 121 brass and the Offices' with 30 tape and 12 Register entries. Neither ends holding a line, because the Audit takes them back. Read with the first fault, the best line of all is the Offices' with nothing sold, which is not legal in spirit.

The credits are the open question the Evidence part already names: a resident who plays well earns about 18,000 cr a week and nothing they can buy costs a week's earnings. On these figures a person playing for an era would stop counting credits by week 2.

## A late joiner

The resident here does nothing until the day they arrive, then plays claims and runs for a fortnight. The town has played on without them, so their crew-mates may hold lines and the Register has its firsts.

| Arrives | Purse | Company lines | Fileable | At even chances | Firsts entered | Schemes up | Worth in a fortnight | cr a charge | Claims won | Trade alone |
|---|---|---|---|---|---|---|---|---|---|---|
| Week 1 | 600 | 12 | 12 | 6 | 0 | 0 | 29,658 | 26.5 | 4 of 6 | 35,244 |
| Week 5 | 600 | 0 | 9 | 5 | 18 | 4 | 23,505 | 19.9 | 3 of 7 | 27,966 |
| Era 2, week 1 | 600 | 12 | 12 | 6 | 0 | 6 | 43,426 | 35.4 | 2 of 6 | 51,571 |

A resident who arrives in week 5 earns less, and the run-to-run spread is wide: 79, 83 and 92 in 100 of a week-1 fortnight over three runs, and trade alone 79 to 102. By week 5 the crews hold every line or nearly, so a claim is against a crew's keeper and not a Company gang, and the late joiner won 1 to 3 of 6 or 7 claims where the early one won 4 or 5. Eighteen of the era's firsts are entered, which is most of the Register's first rank. The purse is 600 cr either way; an absent resident is paid nothing while away, which I think is right.

A resident who arrives at the start of Era 2 does better than one who arrived in Era 1: the Company holds all 12 lines again, the firsts are all open, and the town's buildings make trade pay a third more. Arriving at an era's start is the fair moment, and the design already says so by wiping. The unfair one is the second half of an era, where the newcomer is a fifth poorer and the Register is closed to them.

To reproduce: `npx tsx scripts/works-redteam-fairness.ts` (about four and a half minutes; `--quick` leaves out the era and Era 2).

The smallest fix for the Register is to keep the firsts of the era but add a newcomer's own first of each (the first time this resident threw the Level 1 inset), entered once and paid by the Induction card, so the card a late joiner opens is still full. For the lines nothing is needed: a crew's keeper is meant to be harder than a gang, and the Audit hands every line back to the Company at the era's start.

## What I would do first

Clear articles at the Audit, settle an unfinished face on load, and stop reseeding a hearing once its docket closes. Each is a few lines in one place, and together they remove the three faults that a resident can reach without a tool or with the save alone. The Tote's reload waits for a server, and capping multiples keeps it to a quarter of a keen week until then. The stray, the M-7 and the four forms are each their owner's next small job.
