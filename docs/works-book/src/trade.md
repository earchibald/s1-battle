# Trade

:::lede
Goods are the one material used in every place. A machine is built and repaired from them, a crate on the town's wall is one, and so is a wagon-load on Friday's train. Lines inside the factory make them and they are wanted somewhere else, so machines carry them. This is the second version of the part. The first was modelled and then reviewed by Gemini and DeepSeek, and the faults they found are answered here. They have since read this version as well, and what they found in it is noted where it applies. Nobody has played either version {mine}.

The prototype built production, docks and bins, the Monday schedule, runs, wants, the run book with one standing order, and the favours ledger, and ran them for an era with scripted haulers. Its figures are tagged {model}. It did not build steering a run hall by hall, department lots, charts, named roads, or refusals at a junction, and its gate is a Company counter with no sales between residents. Trade was still being retuned while I wrote this pass, so the pay figures below are the ones the checks printed at the time and will have moved.
:::

## Purpose

Trade is what you do on a day with no hearing. A run takes two minutes, it pays for the parts your keeper needs, and it gives a machine built for carrying something to be good at. It is also why a line is worth holding, since a line's value is the goods it makes.

The concept priced every counter as a pool whose price moved with each sale, and gave traders five kinds of clue to read. With three whistles a day and a handful of residents that price would be set by two other people's errands, and you could not explain a movement to yourself. This version keeps prices and slows them to one posted change a week. Day to day, what moves is how much is on a dock and who wants it.

## Goods

| Good | Made at | Fed with | Held by a crew |
|---|---|---|---|
| Grit | The crusher, on the tailings | | No. Company works, open to every crew |
| Coolant | The brine wells | | No. Company works, open to every crew |
| Plate | Plate lines | Grit | Yes |
| Windings | Winding lines | Plate | Yes |
| Cells | Cell lines | Windings and coolant | Yes |
| Lenses | Glass lines, out in the wings | Grit and coolant | Yes. Also found in caches from level 3 down |
| Tool steel | Steel lines, out in the wings | Plate and cells | Yes. Also found in caches |

A home district has lines for two of plate, windings and cells. The third is made in a neighbouring district or in the wings.

The first version arranged five goods in a ring, each fed by the one before. A crew holding one line of each could feed itself and had no reason to deal with anyone, and the smallest crew could do that on the first day. In this table the two raw goods come only from works that cannot be claimed, and each district lacks one made good. A crew that holds lines therefore has to send machines to the open works and has to buy from a neighbour or haul from the wings, however much ground it takes.

## The schedule of rates

The Company posts a schedule each Monday. It gives a dock rate for each good and one feed premium for the district, and it holds until the next Monday.

- A dock sells at the dock rate. A bin buys at the dock rate plus the premium.
- A good's dock rate moves by one step, a tenth, when the week gave cause. It rises if that good's docks stood empty on more than half the shifts, and falls if they stood full on more than half. The notice states the cause. A good moves at most one step in a fortnight, so that a crew cannot empty a dock for a week to raise a rate and sell into it {theirs:DeepSeek}. Rates stay between 21 and 45 around a starting rate of 30 {guess}.
- The premium starts the era at 15 and falls a step in any week when the town holds more credits per resident than the Company's target, down to 6. It rises again when the town is short {guess}.
- The prototype opens the premium at 7, lets it move between 7 and 18, and moves it on what the Company paid out in premium that week: down a step above 600 cr a resident, up a step below 250 {changed}. At an opening premium of 15 a scripted first week of the best-paying runs earned 51 cr a charge, against about 30 in the Offices and the Deep, and at 6 it earned 34 {model}. Tying the premium to the week's payout rather than to what the town holds was the simpler thing to compute, and it leaves the thermostat blind to credits earned anywhere else.

The prototype kept the step of 3, the band of 21 to 45 and the Monday posting, and gave each district its own rate for each good {changed}: 22 where a good is made, 5 more for each district of distance from its maker, 3 more for each line in the district that takes it as feed, and 6 more for lenses and tool steel. With a flat 30 everywhere the premium was a hauler's whole margin and distance was only a cost. In a simulated era the schedule posted 62 moves {model}, about eight a week across four districts, and that may be more than a resident can read at a glance.

One change a week can be read at a glance and argued over. It also gives a reason to hold crates you do not need yet: plate bought on Friday is worth a step more on Monday if the docks ran dry all week, and the board shows how many shifts they have been empty.

The premium is where most new credits enter a town, and tying it to what the town already holds is the concept's payroll thermostat with its one number on public view.

## Docks and bins

- A line puts each shift's output on its dock. The dock holds three shifts' worth, and the line then idles.
- A line draws feed from its bin each shift, and the bin holds three shifts' worth. With a shift of feed in the bin the line makes full output. Short of that it makes half.
- A Company line sells from its dock and buys into its bin, to anyone, until the dock is empty or the bin is full.

| Number | Value |
|---|---|
| Output | 40 crates a shift fed, 20 unfed {guess} |
| Feed used | 20 crates a shift {guess} |
| An issue hauler's hold | 20 crates |
| A hold carried from a dock to a bin | 300 credits at the opening premium, for about ten charge |

That last row sets hauling near 25 to 30 credits a charge at the start of an era, which is the figure the Offices and the Deep are balanced against.

The prototype kept the first three rows as they stand. In the morning's tests its figures fell where that sentence wants them: over one simulated era a scripted hauler who buys at Company docks and sells into Company bins earned 26 cr a charge across 305 runs, and the range was 22 to 29 {model}. The last row is out of date: with a premium of 6 and a run at 8 to 15 charge, a hold carried from a Company dock to a Company bin cleared about 120 cr.

A Company bin in the prototype no longer pays one price {new}. A bin short of a shift's feed pays the rate and three premiums on each crate that brings it up to a shift. From one shift's feed to two it pays the rate and one premium, and a bin holding two shifts' feed pays 6 cr under the rate. The quote on a run says which state the bin is in and who put the last load into it, so the price a hauler gets depends on who reached the bin first that shift, and the quote names them. The Company also runs a cart of its own: each whistle it carries up to seven holds from the gate to its short bins, nearest district first, and leaves the far ones to the hauliers. A hungry bin is the first thing in trade that makes two residents' runs bear on each other within a shift, which the schedule's weekly step never did. Pay has also gone back up since the morning, and I have not traced how much of that is the hungry bin. When I reran the checks for this pass a scripted hauler for the Company earned 51 cr a charge over 308 runs, a random profitable run 22, and the best run every shift 41 {model}. That is outside the band the Offices and the Deep are balanced against, and the tuning was still in hand.

A dock that holds three shifts of output means a visit late in the day usually finds something on it. The model also tried a rule that no run could take more than half of a low dock, so that the last visitor of a shift was never left with an empty one. It cut every scripted player's income by about a fifth and left more runs short, and it is not in the rules {model}.

## Lines you hold

When your crew takes a line, its dock serves your crew alone and keeping its bin fed becomes your problem. An unfed line makes half. A plate line needs grit from the crusher every shift. A cell line needs coolant from the wells and windings from a line that may belong to somebody else.

Feed is the standing cost of holding ground. Tea, the upkeep in the concept that rose with each line held, is cut.

The arithmetic on a held line, at the opening numbers {guess}: each shift it takes one hold of feed in and two holds of output away, which is three runs and about 27 charge, and it leaves the crew 20 crates better off after paying for the feed, worth 600 credits at the dock rate. That is about 22 credits a charge, a little under what hauling for the Company pays in week one and well over it once the premium has fallen. A member has 120 charge a day, so a line run flat out uses two thirds of one member's day. A crew of five that did nothing else could work seven lines. The equal charge budget is therefore what caps the ground a crew can usefully hold, and a line left unfed and uncollected still has to be defended once a week for half its output.

That arithmetic did not survive the build {changed}. A resident has 81 charge a day in the prototype and not 120. A quarter of what a held line makes is left on its dock as your share, and the rest of the crew is taken to have hauled the rest to the gate. Nothing comes home by itself: a crate has to be fetched off the dock. A held line came out at 42 to 50 cr a charge, most of it as crates still to be hauled, and hauling your own dock's crates to a Company bin paid 64 cr a charge over an era's 72 scripted runs {model}. That was more than twice what hauling for the Company paid and it was too high: a resident whose crew held lines had no reason to do anything else with their charge. The prototype has since charged for the fetch {changed}. A crew's dock has no Company dock hands, so loading your share off it costs one charge for every two crates, ten charge on a full hold. With that in, a scripted resident who files claims and hauls a dock share earned 27 to 30 cr a charge over three weeks, and one who carries own crates to wherever the schedule pays best earned 51 over an era {model}. The first figure is where I want it. The second is too high, and I take the cause to be the hungry bin and not the dock.

A line alight after a hearing makes half for two shifts, and a stray denned beside a line takes half of each shift's output into its hoard unless a machine stands guard (see [Lines and hearings](#lines) and [Knock-on effects](#knockon)) {new}.

## Wants

An indent is a posted want: a good, a quantity, a place, a date and what it pays.

| Posted by | Read at | Asks for | Pays |
|---|---|---|---|
| A Company line | Its bin | Its feed, every shift | The dock rate plus the premium |
| A Company department | The Monday sheet, at the gate | A lot delivered to one hall by a stated whistle | In kind: punch tape, a pattern, brass or progress on a pending file. The payment is shared at the deadline in proportion to crates delivered. |
| The Despatch Office | The sidings | The week's export order in three goods, one of them scarce | One and a half times the gate price if the train leaves full, four fifths if it leaves short |
| The Clerk of Works | The wall | Crates for the scheme | Shares |
| The Treasurer | The wall | A commission | Credits from the chest |
| Another crew | The gate | Feed for one of its lines, or parts | Credits held until delivery |

A department's lot was first paid in credits to whoever arrived first. That made it a race won in the minute after Monday's whistle, and since hauling already pays a known rate in credits the lot was either beaten by the best ordinary run or was a sprint. Paying in kind puts it on a different scale from an ordinary run, and sharing at the deadline lets you deliver on Wednesday evening without having lost. A district has at most three lots open.

What has been asked for is public and can be read from the gate by any resident. What is left on a dock or in a bin is known only to a crew whose machine has stood there. It goes on that crew's board with the shift it was seen, and the board rolls each sighting forward at the line's pace and shows a range.

An earlier version let you book part of a lot against a deposit. A scripted player who booked earned the same as one who did not, to within a credit a charge {model}, so booking is left out.

## The board

```
BOARD  |  Shift 112  |  3 changes since Shift 109
CHANGED   16-B plate dock: 20 left (120 at Shift 110). Branch 31 drew on it.
          Line 9 bin: plate for 1 more shift. Half output from tomorrow, second whistle.
          Schedule, Monday: windings up a step to 33, docks empty 13 shifts of 21. Premium 12.
WANTED    Drawing Office: 120 windings by Thu 14.00, pays tape by share. 40 in.
          Tram Shed: 9 plate, 14 windings (survey Wed).  Train: grit 60/75, cells 20/75, lenses 0/15.
          Branch 12: 40 plate at 36, to Line 4 bin.
RUN BOOK  coolant to 17-A cells     240 to 300   paid 300 last time
          grit to Line 9 plate      150 to 300   crusher dock low at Shift 110
          plate to Branch 12        120          one hold wanted
GATE      plate 34, windings 41, cells 44 at yesterday's last sales
STORE     plate 12, coolant 6, cells 0   (holds 120)
[ Send ]  [ New run ]  [ Gate market ]
```

The board opens with what changed since your last visit, and names who caused a change where one of your machines saw them. Below that are the open wants your crew can reach, each of your own lines' feed as a number of shifts left with the whistle at which output halves, and every run in your crew's book priced as a range at today's sightings. The last line is yesterday's closing price at the gate for each good.

On a day when the list of changes is empty the visit is one press. On other days the choice is among the runs in the book and the open wants, and steering a new run by hand is the long option.

## The run book

A run you have steered by hand can be saved, and saved runs go in a book your crew shares. Sending one costs the same charge as steering it. The first standing order every resident holds sends a saved run with one press (see [Progression](#progress)), and the second adds a fallback to it: if the dock is low, carry on to the next dock of that good. Each run in the book shows the date it was last steered by hand, and the board marks one that has paid under the book's middle run three times running, so that a road from week two is not still being pressed in week seven {theirs:DeepSeek}.

The prototype's run book holds runs written as a form, since it has no steering, and its one standing order goes further than the book's {changed}: it sends the saved run at every whistle while the charge and the crates are there, and holds itself, spending nothing, when the run would lose money or fewer than ten crates are waiting. That is automation of the daily visit itself, which this section was written to avoid, and the fallback and the stale-run mark are not built. In the morning's tests a standing order on a sure road earned 25 cr a charge over a simulated era, about what choosing by hand then earned from Company docks. When I reran the check for this pass it earned 17, and one sent blind 24 {model}.

It is a fault of the prototype and the book's ration stands {changed}. A standing order must not make the daily visit for you. The ration, set out in [Progression](#progress), is this. Every resident holds Same run, which sends a saved run again at one press, and the press is the visit. A run can be saved only after it has been steered by hand once. An order costs the same charge as doing the task by hand. Each order that is running takes one of three tape readers in the yard, which everyone has in the same number and which are reissued each era. Conditions on a run are the Foreman's second ticket, earned by a practical. The third ticket, a schedule that sent a run at a whistle of your choosing, is withdrawn, so no run in trade goes by itself however many tickets a resident holds. The prototype gave every resident that schedule on the first day with no press and no reader. The reason for holding the line here is the one Gemini gave for cutting the saved run altogether: trade is what a resident does on a day with no hearing, and if the first thing the game hands them is a way not to do it, there is no such day. This is not yet in the prototype, which still sends its one standing order at every whistle. Both halves are being built as I write: Same run as a press in the run book, and a ticket office that issues the readers and the Conditions ticket (see [Progression](#progress)).

The model compared scripted players who visit once a day and differ only in how they choose.

| How you choose | One crew of five | Four crews of five | Eight crews of ten |
|---|---|---|---|
| Send the same saved run every day | 16 credits a charge | 16 | 15 |
| The same run with one fallback | 17 | 23 | 24 |
| The best of four runs in the book, by the board's ranges | 25 | 23 | 25 |
| Pick afresh from every sighting on the board | 25 | 24 | 27 |

All figures {model}. One saved run sent blind loses about two fifths of what reading earns, because between a third and a half of its trips arrive at a low dock or a full bin. DeepSeek's objection to the first version was that a loss of that size falls on the casual resident the saved run was meant for. A book of four closes the gap to under a tenth, and a fallback does nearly as well wherever a second dock exists. The one-press visit is therefore a choice among four priced lines on the board.

In the same model a town made up entirely of scripted players who picked afresh earned no more per charge than a town of repeaters, because they all chose the same dock. Those scripted players do not talk to each other. A real crew shares a board and can divide the docks between its members.

## Crowding

Income per charge depends on how many residents share each line. With about one line for each scripted player it stayed between 20 and 25 credits a charge across every size of town in the model. With one line to three it fell to between 6 and 11 {model}.

A district therefore gets its number of lines from the crews that will work it: about one for each member at the start of the era, and at least five {guess}. Lines beyond a crew's home district cost more charge to reach, so a large crew spreads outward.

## The gate market

Residents sell goods to each other at the gate. A sale or a want is posted with a price, the market matches by price and then by time, and names are shown after the sale. Three per cent goes to the town's chest. Members of one crew hand goods to each other freely.

- The Company buys any common good at the gate for four fifths of its dock rate. That is the floor, and it stops a buyer waiting at the gate for distressed sales.
- A price may be up to twice the dock rate.
- Yesterday's last sale price for each good is posted on every board.

Sales between residents are not in the prototype. Its gate is the Company's counter alone: it buys at four fifths of the lowest dock rate on the schedule and sells at that rate and 2 cr, and both prices move up to 15% with how much stock the gate is holding, with a floor of 16 cr {changed}. Company lines send their surplus to the gate each shift and the gate ships about an eighth of its stock away. What a crew can post is a want for feed at one of its bins at a named price. In a simulated era 325 wants were posted and 277 filled {model}.

What trades at the gate is the made good a district lacks, the surplus of crews that hold lines, the scarce goods, and the train's short good on a Thursday. In a town of one crew the gate is quiet, and that crew buys its missing good from Company lines in the wings.

Blind matching does little in a small town, where two people can agree a price on voice and post at a quiet hour. The ledger is public and the band is narrow, and that limits how much one account can pass to another without stopping it.

Charts are sold at the gate as dated copies. One-off articles go through Saturday's sale (see [The town](#town)).

## Junctions

A junction between two districts is held like a line and has a hearing day. Its holder gets a toll, a tally of what crosses, and the right to answer refusals.

- A toll on each crate that crosses, set by the holder up to a fifth of the dock rate {guess}. A run pays it or goes round by a route two halls longer. Whether a fifth is worth more than the two halls has not been worked out.
- The tally. The junction records every load that crosses, with its Branch, its good and its direction, and the holder's board shows it. A crew that reads the tally knows what its neighbours are short of before the gate does.
- Refusals. You can refuse the toll and cross. The toll is still taken from you at every crossing and held. The refusal goes on the docket for the junction's next hearing day, and your machine meets the junction's keeper under the rules of any hearing. If the keeper wins, the holder takes everything held and as much again from you as a fine. If you win, everything held comes back and you cross free until the following hearing day.

The prototype's junction is a much smaller thing {changed}. It has no hearing of its own: the crew holding most of the six lines either side, and at least two of them, holds it. The toll is a flat 2 cr a crate, which is under a tenth of the dock rate, there is no way round and no refusal. So the fight at an appointed hour, which was my answer to both reviewers, is unbuilt, and DeepSeek's first objection stands against the prototype as it stood against the first version. The prototype does add one rule {new}: a toll taken at a junction your own crew holds is paid into the town's chest, and the crew keeps only the tally. Money from ground a crew holds in common then goes to the town and not to one resident's purse, which I prefer, though it leaves a junction paying its holder nothing but information.

The concept's pickets are cut, along with the skirmishes that settled a refused toll on the spot. A fight that could start at any hour is the condition hearing days were brought in to end. Gemini's objection to the first version was that a flat toll replaced the game's border fights with a figure in a ledger, and DeepSeek's was that at a tenth of the rate the toll was cheaper to walk round than to collect. The tally gives a junction a yield worth a keeper, and refusals give a hauler's owner a fight at an appointed hour {mine}. On the second reading DeepSeek called junctions the best addition in the part and the easiest to exploit: a strong machine could refuse every week and bleed the holder. A winning refuser therefore gets their own money back and no more.

## The store

A yard's store holds 40 crates for each member {guess}. A machine that comes home to a full store sells its load to the Company at the gate, at the floor price.

The first version let crates beyond the limit rust at a tenth a shift, which would have sent you to the game to stop a loss, and I have dropped it on Gemini's objection. The limit still bounds how long a crew can sit on the train's scarce good, and how large a position anyone can carry across a Monday.

## Goals for a hauler

A day's run pays credits, which the Audit clears. Both reviews gave ways for a load to pay in a second form, and three are taken up here.

| Goal | Count | Pays |
|---|---|---|
| A named road | Ten runs on one road without a short dock or a full bin | The road carries the name you give it on every crew's works plan, and it goes in the Register |
| A favour | A want filled for another crew that offered one | One favour in the gate's ledger, which that crew owes you (see below) |
| The lot's ticket | The largest share of a Monday lot | Your name on the department's board in the Offices for the era, and first sight of that department's next lot a whistle early |

Gemini proposed discounts at Company docks and transfers that cost no charge as rewards. I have not used them, because they make one hauler's charge go further than another's.

## Favours

A favour is a debt of work between residents, recorded in a public ledger at the gate {mine}. It is the only claim one resident can hold on another and the only thing a hauler earns that survives the Audit. It has not been modelled or played.

- A crew can post a want that pays a favour, with credits or without. A crew that has lost its lines and its balance can still ask for help that way.
- Whoever fills the want holds the favour. It is owed by the crew, and any member can pay it.
- The holder calls it in by naming one job from the list below. The crew has a week.
- A paid favour is struck through in the ledger with both names. If a crew misses its week, the debt stays in red until it is paid and the crew can post no new wants for favours. It is not fined.
- A holder can sign a favour over to another resident once. It cannot be sold at the gate.
- A crew can owe two favours for each member, and a resident can hold five {guess}.

| A favour can be called in for | Costs the crew about |
|---|---|
| A hold hauled along a named road | A day's charge from one member |
| Ten crates placed on the wall in the holder's name | Ten crates |
| A hatch wound for a week | A hold of its good |
| A signature on a seal in the Offices | One member's visit |
| A place in a party for one descent | One member's evening |
| A machine standing guard on the holder's line for three shifts | One machine for a day |

The prototype has the ledger, both limits, the week to pay, the red entry and the bar on new wants, and three of the six jobs: the hold of feed hauled, the ten crates for the wall and the three shifts on guard. The three that put two residents in one room are the ones it could not build, because its other residents are simulated. In one simulated era 35 favours were entered and 24 paid {model}, which shows the ledger turns over and nothing about whether a debt between people is worth holding.

Every job on the list needs somebody to be there, so it cannot simply be bought and favours do not become a second currency. The last three jobs are there to put two residents in the same room at an agreed hour.

Votes are left off the list for now. A favour that could be called in for a turn on a main or a street's vote would bring the town's politics into the ledger, and that may turn out to be its best use, but I want to see it work for plain help first.

## Credits

| Credits enter | Credits leave |
|---|---|
| The premium on every crate sold into a Company bin | Every crate bought from a Company dock |
| The train, when it leaves full | The Tote's rake, less the third that goes to the chest |
| Company bounties on named strays | Winder's checks at 300 cr, and the 300 cr fee to file a claim {changed} |
| | Furniture, street fittings and a line on the bench {guess} |
| | The Audit, which clears every balance |

Fees at the gate and the sale go to the chest and come back as the Treasurer's commissions, so they move credits without removing them.

The prototype showed the reviewers were right about the outflow and by how much. A scripted resident playing a greedy first week earned about 19,400 cr, and everything they could have bought came to about 1,500 cr {model}. Fees and prices outside trade were multiplied by ten this morning to match: the claim fee to 300 cr, charters to 2,400 to 4,800 cr, the Tote's limit to 500 cr a fight and the starting purse to 600 cr {changed}. Dock rates and the premium were left where they were, so a crate still costs about 30 cr. The tenfold prices are untested, and they change the scale without answering the question, which is that credits have little to be for. The gap has since widened again from the earning side: when I reran the check for this pass the same greedy week earned 25,800 cr {model}.

DeepSeek put the first version's inflow at five or six times its outflow. The premium now falls as the town's holdings rise, which closes the tap from the supply side. Credits buy goods, tolls, bets and charts. Charge, build points, tickets and kit are not for sale.

Income does buy breadth. A crew that hauls well can afford feed for more lines, repairs after more hearings and a spare keeper for each, and so can hold more ground than a crew of the same size that hauls badly. The 60-point law has no bearing on that. What bounds it is the equal charge budget, one hearing a week per line, and the league's tiers. I have not measured its size, and it belongs with the leaks listed in [Progression](#progress).

## Across the week and the era

| When | What moves |
|---|---|
| Monday | The schedule, the sheet and the export order are posted. |
| Wednesday | The survey gives the wall's exact bill, and the short goods become known. |
| Friday | The train leaves at the last whistle. |
| Weeks 1 and 2 | Every line is the Company's, so every dock sells and every bin buys. |
| From week 3 | Crews hold the lines near the yards and trade their missing good at the gate. The Wet Levels open, and lenses come up from them. |
| Week 7 | The Company's units retake lines. Docks close and feed runs short. |
| Week 8 | The monument course takes every crate offered. |

The simulated town did not keep to this table. Left alone it took all 12 lines by week 4, so the fortnight in which every dock sells and every bin buys was over in days for anyone slow to file, and in the morning's tests nothing made week 7 different from week 6 on the working floors: the Company's claims grew with the weeks a line had been held and not with the calendar {model}.

The Audit fitted since then gives week 7 its row {new}. Company units file against a held line at every whistle of the last fortnight (see [Lines and hearings](#lines)), and a line they take goes back to selling from its dock and buying into its bin for anyone. In the era the check plays the town held 4 of its 12 lines at the gates {model}, so the last fortnight does turn the working floors back into Company ground, with docks reopening and not closing as the table has it. The resolution the town passes in week 8 can also reach trade in the next era: a second export order on the train each Tuesday, or a fourth whistle on Saturdays, when every held line makes a third more at each of the day's whistles. Week 8's monument course is not what the prototype built. Its monument opens when the wall is finished, in whatever week that falls (see [The town](#town)).

Weeks 3 to 6 were the dull stretch of the first version: a crew fed its own ring and waited for the Audit. The missing good, the weekly schedule and the lots paid in kind are meant to fill those weeks, and a test should watch them before anything else.

## The model

`scripts/works-models/trade_model.py` plays four weeks with scripted players of several habits. It was written for the first version's ring and fixed rates. The results about saved runs, crowding, booking and the train carry over to this version, and the weekly schedule, the missing good, lots paid in kind and junctions are not in it.

| Question | Result |
|---|---|
| Is there one best run? | No. The day's best run differed from the last one sent, by more than a tenth in value, at a third of visits in a crew of three and at two thirds where twenty scripted players shared twenty lines. |
| What does sending one saved run cost? | About two fifths of income. A book of four, or one fallback, brings that under a tenth. |
| Does booking matter? | No. |
| Does the train fill? | At 30 crates of each good for each resident and 1.3 times the gate price it filled in none of 48 weeks. At 15 crates and one and a half times it filled in nearly every week in towns of five or more. |
| How many lines does a town need? | About one for each resident. |

The model's scripted players hold no lines, so it cannot show a crew closing itself off, which was the first version's worst fault. Its districts are plain distances, without halls, tolls, wear or hazards, and its scripted players visit on a fixed habit in a shuffled order, so arriving two hours after a whistle to empty docks is outside it. It measures income. Whether a choice felt like one is a question for the paper test.

## Open problems

- Hauling may still be a chore. The board removes the visits where nothing has changed, and whether the others hold a decision you care about has to be watched in play.
- Gemini would cut the saved run altogether, on the ground that the main activity of a day without a hearing should not be handed to a button. I have kept it because you asked for automation that is earned, and because the book turns the press into a choice. If the paper test shows people pressing without looking, Gemini is right.
- One price change a week may be too slow to feel like a market. A daily gate price is posted, and the gate needs a town large enough to make one.
- The rates treat the common goods alike. A town will want plate and windings more than grit, and the schedule's weekly step is the only correction.
- In a town of three the gate is empty and trade is a matter of reading Company docks. That may be enough for a first test and thin after a month.
- A crew of forty that holds two districts makes all three goods and closes its own loop again, at the size where that matters most {theirs:DeepSeek}. The raw goods still have to be fetched, and I have no further answer.
- A share of a lot paid in kind may be a third of something the hauler cannot use. Tape and patterns cannot be sold for credits without opening a leak into hearings.
- Both reviewers still find the uses for credits too few. The charter fee for a founding (see [Goals and rewards](#goals)) is the one large sink added since.
- Gemini expects a week of flat prices and a rush on Monday by whoever read the docks best. The cause is public all week on every board, which narrows the advantage to attention.
- The band, the floor and the public ledger limit what a second account can pass to a first, and a determined pair can still do it.

## Minimum trade test

One evening, three people and paper. Draw two districts on a sheet with the crusher and the wells between them, a dock and a bin beside each line, and counters for crates. Start in week three: each person holds two lines, and one made good is missing from each district. Play twelve whistles of five minutes, with a Monday in the middle. At each whistle a referee adds output, takes feed, and writes each person's run book prices on a card. Each of them may send two runs by pointing.

The referee also notes, at every whistle, the best run each person could have sent. Afterwards compare it with what they sent, and ask each of them at which whistle they stopped looking at the card. Note whether anyone traded their missing good with a neighbour, and whether anyone bought ahead of the Monday schedule.
