# Lines and hearings

:::lede
The arena's rules are untouched here. This part changes what surrounds a fight, and its main change is hearing days, which replace the concept's rules for absent crews. It also gives a crew with no rivals the Company to fight, and it is where runs on the working floors are now described.

The prototype built the claims, the weekly hearings and the Company's answers, and later the same day the bench and the Audit's fortnight at the lines. Where it changed a rule or settled a number the text below says so, tagged {changed} or {new}. Its figures come from headless simulation, so they are tagged {model}. The bench and the Audit are covered by check scripts that assert the rules hold, and no scripted tester has sat at either.
:::

## Company-held lines

At the first whistle of an era every production line is held by a Company gang: one or more Company units of that line's class, guarding it on standing orders. You take a line by beating the gang's unit on that line's floor.

That gives a crew of three fights in its first hour, with no need for rival crews or simulated neighbours. Each line carries a class plate that shows the gang's strength before you file (see [Opponents](#opponents)). Gangs get stronger with distance from your yard, so distance sets the difficulty and you can see in advance which lines are beyond you.

I wrote that a Company line could be claimed at any whistle. The prototype gives every line a weekly hearing from the first day, Company lines included, and a claim is filed for the line's next hearing {changed}. One rule for every line was simpler to build and to explain, and it gives the Tote three shifts in which to price the fight. A claim costs 12 charge and the Company's transfer fee of 300 cr, and both come back if the claim falls void because the claimant's crew took the line first {new}. A hearing takes up to four claims. Each claimant fights the holder in its own duel, and the line goes to the crew that won fastest. I rejected putting all the claimants on one floor, for reasons measured under Format of a hearing below.

The prototype's town has 12 lines in four districts, with gangs graded A to H by distance from the yard. Over one simulated era in each of three towns, the scripted resident's machine won 24 of 29 hearings against Classes A to C and 21 of 50 against Class F and above {model}, so the plate does tell a resident which lines are beyond them.

## Hearing days

When your crew takes a line you choose its hearing day, which is one whistle of the week, for example Thursdays at 14.00. The rules are:

- Claims against the line can be filed at any time and are all heard on its hearing day. The line cannot change hands between hearing days.
- If no crew has filed when the docket closes, the Company files with a unit of the line's class, so every line you hold is defended once a week.
- You can change the keeper and edit its rules until the docket closes, ten minutes before the whistle. The challenger's entry is sealed until the bell. Past builds and rule trees stay public, so only the day's entries are hidden.
- You can adjourn a line's hearing by one week, once per era per line.

The prototype departs from that list in four places.

- The hearing hour is fixed for each line by the works. Choosing it, and the adjournment, are not built.
- The docket closes three shifts before the whistle, which is a day, and not ten minutes {changed}. The prototype's clock only moves at a whistle, and every fixture has to be posted three shifts ahead so that the Tote can open a market on it. All 443 fixtures in the yard's check were {model}.
- The Company does not file every week {changed}. It files against a crew-held line with a chance of 42% in the first week the line is held, rising 12 points a week to 85%, and its unit is one class stronger for each further week held. The roll is fixed by the seed, so a scouting report bought for one punch tape can state it {new}. A line held for a month is therefore harder to keep than one just taken, which the flat rule did not give.
- Your crew-mates file claims too {new}. A crew-mate who is a keeper by habit looks at the board on about one shift in eight and files for the crew where the form guide is good. The machine that stands for the claim is yours, the win is counted as yours, and the Shift Report names the crew-mate who filed. I did this so that a resident's machine has hearings on days when they filed nothing themselves. It also means a crew-mate can commit your machine to a fight you would not have picked, and I do not know yet whether that reads as help or as a liberty.

A hearing fought with a flame lance on the floor leaves the line alight three times in ten {new}. A line alight makes half its output for two shifts, and after one shift the fire catches the next line along the district, once and no further. If the town has built the Fire Station the fire is out by the next whistle and does not spread. It gives the town's Fire Station something to do that a resident can see at the lines, and it gives a torch a cost the arena never charged it.

A stray that has come up from the Deep and denned beside a line is fought from the yard for 9 charge {new}. A win pays its bounty and everything it has taken from the line, and a loss leaves it where it is (see [Knock-on effects](#knockon)). A stray dens only beside a line held by the crew of the resident who woke it, and if that crew holds none it goes back below after three shifts {changed}. A crew that had no part in waking it should not lose half a line's output to another crew's descent. This is not yet in the prototype, where a stray whose own crew holds no line dens after three shifts beside the nearest line any crew holds.

| Rule in the concept | With hearing days |
|---|---|
| Every line open to challenge at every whistle | One hearing a week, at an hour the holder chose |
| A crew counts as away after three silent whistles | Removed |
| One hearing a day against an absent crew, half its lines sealed, the away tin, cold claims at half output, a free rematch within six whistles, mothballing after 21 shifts | One adjournment per line per era |
| A rota of three keepers with one drawn by the seed, to blunt a challenger who has studied the keeper | Both entries sealed until the bell |
| Tea upkeep that rises with each line held | One hearing a week per line, against at least a Company unit of that line's class |

The cost of hearing days is that a line changes hands at most once a week, eight times an era. A crew cannot sweep a district overnight, and raiding a sleeping crew mostly drops out, taking with it some of the opportunism that games of this kind run on. A hearing also becomes a fixed appointment, though your machine still fights whether you log in or not, which keeps the concept's promise that ownership does not depend on attendance. I think the trade is right: a small crew can keep an appointment it set for itself, and people can gather to watch a fight that has a set time {mine}. The Schell reader proposed the rule and it has not been played.

## The Audit at the lines

The book put the Audit's last fortnight on the calendar in the [Atlas](#atlas) and gave it no rules here. The prototype has now built it, and these are the rules it settled on {new}.

- The Audit is posted on the Monday of week 7, with 42 whistles to the gates. From that whistle Company units come up from No. 1 Gate and file against a held line at every whistle: one claim a whistle in week 7 and two in week 8. A claim is heard three whistles after it is filed, like any other.
- The first units are Class D and the class rises by one every six whistles, so the last claims of week 8 are fought against the top of the ladder. With the shutters main open the units stand a class higher.
- The Company works through the lines in an order of march set by the conveyor main: from the lines farthest from the yard if the conveyor runs to the lines, and from the nearest if it runs to the gate. A town can therefore choose, by its vote weeks earlier, which of its lines are tested first while the units are weakest.
- While the march is on, the town's crews are on one side. No crew files against another, claims standing against held lines are struck off with their charge and fee returned, and the gangs' weekly claims stand down. A line the Company holds can still be claimed.
- The holder's keeper stands for the line. A resident may stand one of their own machines for another crew's line in its place, for 9 charge, and the yard's docket offers the claim where the resident's machine would do most good, with both forms side by side. The first resident to hold a line that way is entered in the Register with the name of the crew they stood for. I think this is the best thing the Audit added: it is the first rule in the game by which a strong builder is of use to a crew that is not their own.
- A line that is lost goes back to the Company at once and can be claimed again in the ordinary way. A re-entry slip puts the crew's claim back on it.
- At the gates every line returns to its Company gang, and the lines the town still held are entered in the Register with their crews.

In the era the check plays, the Company filed 46 claims in the fortnight and the unattended town held 4 of its 12 lines at the gates {model}. The builder of the Audit reports 2 to 7 of 12 over ten seeds. My own run of ten, made while the march was still being tuned, gave 3 to 5. Either way the simulated crews lose most of what they took, which is the shape I wanted: the question at the gates is how much was kept and by whom. The check asserts that every claim due is heard, that none is carried over the gates, and that the march is over in the new era. Nobody has stood a machine for a neighbour except a script.

Two things about it trouble me. Simulated crews hold their lines with stock keepers, so the fortnight's result is mostly the ladder's arithmetic, and a town of people with built machines may hold everything or nothing. And two claims a whistle in week 8 is six hearings a day across the town, which is more than anyone will watch.

## Format of a hearing

A hearing is a duel: one keeper, one challenger, both entries sealed until the bell.

The concept's own measurement showed what goes wrong when the challenger enters second. Against a challenger who has studied it and sends the best stock counter, a lone keeper wins 9 to 13% of the time {measured}. The Schell reader proposed holding hearings as matches of four machines, the format the arena was balanced for. I measured that proposal with stock builds, 480 matches per pairing and two seeds {measured}.

| Format | Lone keeper against its best counter (median of seven kinds) | Pairings 90-10 or worse, of 21 | Hearings decided by a bystander |
|---|---|---|---|
| Duel | 11 to 13% | 8 | none |
| Duel with a rota of three keepers | 47% | 8 | none |
| Four on the floor; the keeper wins if it outlasts the challenger | 37 to 38% | 0 | about half |
| Four on the floor; the challenger must win the match outright | 65 to 66% | 0 | about half |
| Four on the floor with two 40-point bystanders, outlast | 38 to 40% | 0 | about 30% |

Four on the floor blunts the counter-pick mainly by adding noise. A bystander wins the match outright half the time, the two parties settle it between themselves in only one hearing in six, and about 15% of the duel's margin between two builds survives. Against most keepers the challenger's best entry becomes the ram, the strongest brawler in a free-for-all, so reading the keeper stops mattering. Weakening the bystanders to 40 points does not bring the contest back, since a bystander still decides about 30% of hearings.

So the duel stays, and the second-mover advantage is removed directly by sealing both entries until the bell. With both entries made at once the keeper is no worse placed than the challenger: each side has to guess what the other will field from its public history, and tests that guess on the bench. A rota of three is no longer required, though a crew can still register one. All of this depends on the holder being awake before their hearing day, which is why the holder picks the hour.

The measurement used stock builds on stock rule trees written for free-for-alls, one floor, no custom counters, and bystanders with no stake in the result, and it should be read with those limits. Two-a-side hearings were not measured because the simulator has no teams.

## Objectives

The concept listed rankings without stating an objective. The yard posts a goal for tonight, for this week and for the era:

- Tonight: the next item on your docket, such as a hearing at 14.00.
- This week: the scheme on the town's wall, and the lines you intend to hold on Sunday.
- This era: the ambition your crew picked on day one from five options (hold three lines at the Audit, reach No. 1 Gate, raise the tallest monument course, complete the Minutes, top the roll of shares).

## The yard

The most hands-on work in the game is at the bench, where you edit a rule, run fifty trial fights and see the win rate move. The concept kept the bench on a separate page for long sessions. It now sits on the yard, under the hearing it applies to.

This morning's scripted tests ran with a bench that changed only the machine's kind and ran a practice bout against a Company class for 3 charge. The bench described above was fitted to the prototype afterwards {new}, and it works as follows.

- The build sheet spends 60 points across ten parts and the techniques. The parts are armour plate, drive motors, frame, steering, weapon power, weapon cycle, wedge skirt, traction, gyro and sensors, each at a level from 0 to 5 costing 0, 1, 3, 6, 10 and 15 points. A technique is something a rule may order the machine to do. Closing to attack, backing away and holding are free, and the rest cost 1 to 3 points and belong to a weapon: a grabber can drag to the pit and a hammer cannot.
- The rule tree is a card of up to ten rules, each with up to four conditions. The machine reads the card from the top several times a second and obeys the first rule whose conditions all hold, so the order of the rules matters. A rule names a technique, which machine to go for, and how hard to drive. The sheet prints every rule in the Company's words.
- The yard clerk refuses a sheet that is not legal for a hearing and gives every reason: points over the allowance, a rule that orders a technique not fitted, a technique that belongs to another weapon.
- Trials are fought by the build on the sheet whether or not it has been fitted, so a change can be tried before charge is spent on it. Fifty unwatched trials cost nothing. They give a win figure and a table: for each rule, how many bouts it came up in, the share of the fighting time it was in force, and the condition the machine lost and took while it was. A second table says where the condition went (the other machine's weapon, the pit, the kill saws, a wall), and the fitted build's figure against the same opponent is set beside the sheet's. One watched trial costs 3 charge and gives the same tables for a single bout.
- A trial is against a Company unit of any class and kind, or against another crew's keeper as it last stood.
- Fitting a changed sheet costs 6 charge and starts the machine's certificate again, so that a refit is a decision and not a slider moved between bouts. The fitted build is the one that fights at every hearing whose docket is still open, at a face in the Deep and as keeper. An entry already sealed fights as it was sealed. A watched win by the fitted build over a Company class certifies the machine to that class.
- The form guide is a table of the fitted machine's share of 24 trial fights against each class and kind. For a stock pattern the figures are on file. For a build of the resident's own they are sampled from that build while the bench is idle, at about 90 ms a cell {model}, and the lines board shows the same figures.

The fifty trials are the same fights the form guide plays, so the bench and the board cannot disagree about a machine. The Tote no longer reads either, because it prices only from what the public can see (see [The Tote](#tote)). The yard's check asserts that an illegal sheet is refused, that fitting costs its charge, that the fifty are free and their figure is the engine's, and that every place asking for the resident's machine gets the fitted build. In that check a stock saw had a form of 32% against a Class E saw and the same saw stripped to one level in every part had 4% {model}, so the points matter. Whether an hour at this bench is the pleasure the book supposes is exactly what no script can say. Still not fitted: patterns taken from the gangs and the foreman's note that flags a rule after a loss. The Foreman's three bench tickets are written in the ticket office that is being built (see [Progression](#progress)). The first, which runs a trial without you when a claim stands against your line, is carried out by the office itself. The keeper list and entries by rule wait on the yard to read them.

What the prototype's yard adds is bought with brass and tape {new}: a second machine in the shed for 8 brass, a re-entry slip for 3 brass that files a lost claim again free, and the scouting report. Being built as I write: the shed machine on the bench with a sheet of its own, and a record the yard keeps of every bout each of your machines fights, at hearings, against strays and on trial, so that the docket and a neighbour's card can show a machine's form without the resident writing anything.

```
THE YARD  |  Branch 07  |  Shift 112  |  Next whistle 3h 41m  |  Charge 62/81
DOCKET    Line 9 hearing, 14.00 today  |  Claimant: Company (Class D saw)
          Keeper: TIN OPENER  (Trials: 31/50 v Class D saw)
          [ Bench ]  [ Change keeper ]
RACK      TEA BREAK  hauler, ready       STOCK NO. 3  issue, ready
BOARD     coolant: 14-C 33 (now)  |  16-B 38 (1 shift ago)  |  17-A 43 (3 shifts ago)
WALL      Tram Shed  |  41/72 crates  |  wanted: plate, windings
[ New run ]  [ Same run: coolant west ]  [ No. 2 Shaft ]  [ Town ]
```

A run's result is shown as the machine moving along its route on the map, with the log beside it, and any fight your orders started plays at once at high speed. A loss ends with one line giving the rule that failed and the second at which it failed:

```
0:31  TIN OPENER answered Order 4 ("close on hot blade"), pit open to rear. Put out.
```

## Runs on the working floors

A run is one machine sent out from the yard onto the working floors, which lie above the Deep and where people do not go. Hauling and charting are one action with different loads: a hauler carries goods from a dock to a bin, and a scout carries its log home. What the goods are worth and who wants them is in [Trade](#trade).

```
RUN  |  TEA BREAK (hauler)  |  Hall 14-C  |  Load 20/20 coolant  |  Range 3 halls
        [12-C]──[14-C]──[16-C]      east:  conveyor, coolant, hum
                   │                south: pipe, brine, damp, score marks
                [14-D]              bin here: cells line, room for 20, pays 45
LOG       1 bin sighted  |  2 halls charted  |  unfiled
[ East ]  [ South ]  [ Sell 20 here ]  [ Stand over ]  [ Return to yard ]
```

- A run costs 6 charge to send, 4 for each new hall and 1 for each hall already on your crew's chart {guess}. The prototype charges 4 to set off, 1 for a hall inside a district and 3 for each district crossed {changed}, which put a run at 8 to 15 charge in the trade check {model}, so a shift's 27 buys two or three.
- The machine stops at each hall. The log shows the hall, its ways on and up to two tells for each way, depending on the machine's sensors, and you choose a way on, a sale, or the return to the yard.
- A run can be left where it stands and picked up later in the shift. At the whistle the machine rides the last tram home with whatever it is carrying.
- At a bin a hauler can sell what the bin has room for, or stand over, which means waiting there until the next whistle has drawn the bin down, at a cost of 1 charge. The board in the yard shows what your crew last saw at each dock and bin and how old the sighting is.
- What a machine has seen is unfiled until it reaches the yard. A machine that is wrecked or runs dry leaves a tally tin in the hall with its log and its load, and any crew's machine can pick that up.

The prototype has none of the steering in that list. A run there is a form: where from, which good, how many crates, where to. It is priced before it is sent and settles at once. There are no halls to choose between, no tells, no scout's log and no tally tin, so what follows about the pattern book is still a paper design.

The working floors are built from a pattern book. Each kind of goods has a pipe running from the line that makes it to the lines that take it as feed. A hall's code gives its wing and its distance out, and the same few wing plans recur across districts. A paper model of a generated wing found that a scout following the pipe banks about 1.8 times what a wandering one does {model}. In the same model no other tell changed a scout's result until ground was graded by depth. For that reason tells on the working floors are limited to the ones that change a choice: hum (a line running), quiet where the code says a line should be (a line gone cold), score marks (a stray), fresh oil (another crew's traffic) and dust (ground no machine has crossed this era).

The first standing order every resident holds is Same run (see [Progression](#progress)). A run you have steered by hand is saved in your crew's run book with its route and its conditions, and one press sends it again at the same charge. The yard's board prices every run in the book at today's sightings, so the daily two-minute visit is a choice among those, a new run steered by hand, or the bench.

The first draft had relay posts that set how far from home a machine could be steered. Gemini called the posts a tax, since a crew had to haul goods to buy the right to steer, and objected that a run which switched from steering to written orders halfway was two games in one visit. I have cut the posts, so a machine can be steered as far as its range allows. Whether hauling holds up as the main daily action is the open question of the [Trade](#trade) part.

## First three visits

The concept described no first session, and its sample visit ended with you losing a skirmish for "◈ +1 and a repair bill". The first three visits are now scripted:

1. Beat a Class A Company unit on Line 0, the yard's own line, with your issue machine. A stock machine on its rule tree beat Class A in 89 fights of 100 in the prototype's engine check {model}, which settles the guess of 90. Watch the fight, take the line's plate, and collect its output at the next whistle.
2. Open the bench on that replay, edit the rule flagged in the foreman's note, check how the fifty trials shift, and send one run. The prototype can edit the rule and run the fifty trials, and has no foreman's note to say which rule to look at.
3. Return to a line that has paid, a Company claim filed for your first hearing day three days ahead, a crate in your load, and an open slot on the town's scheme.

Junctions charge no toll on issue machines during your first week.

## Stakes

A lost hearing costs roughly 13% of a machine's value. In the prototype a lost claim costs the 12 charge and the 300 cr fee and no repair, and a lost defence costs the line {changed}. Town assets cannot be lost, a visit to the Offices risks only that visit's haul, and winning grants no power advantage. Stakes this mild may not bring people to a hearing. That can be tested on the current arena straight away: run the same docket once at half stakes and once at double, then see which session people talk about afterwards.
