# Trade

:::lede
Goods are the one material used in every place. A machine is built and repaired from them, a crate on the town's wall is one, and so is a wagon-load on Friday's train. Lines inside the factory make them and they are wanted somewhere else, so machines carry them. This is the second version of the part. The first was modelled and then reviewed by Gemini and DeepSeek, and the faults they found are answered here. They have since read this version as well, and what they found in it is noted where it applies. Nobody has played either version {mine}.

The prototype first built runs, a run book with a standing order, and pay for each charge, and the play report showed what came of it: one resident's afternoon was larger than the town's week. It has since been rebuilt on the day sheet set out in [the visit](#visit). A machine does one job a shift, a job moves a hold of two crates, and every posting in the town is settled at its whistle in the order of call. Production, docks and bins, the Monday schedule, the Company's tickets, wants, favours owed by one resident to another, gifts and the gate are in it, and scripted residents have played them for whole eras. Its figures are tagged {model} and come from `scripts/works-economy-check.ts` and `scripts/works-trade-check.ts` as they printed for this pass. It has no runs, no run book, no Same run, and no steering, department lots, charts, named roads or refusals at a junction, and its gate is a Company counter with no sales between residents.
:::

## Purpose

Trade is what your machine does on a shift with no hearing. Choosing whose work it does takes a minute at the day sheet, it pays the Company's wage, and it is why a line is worth holding, since a line's value is the goods it makes and the machines that carry them off its dock.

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
- The prototype opens the premium at 9, lets it move between 9 and 18, and moves it on what the Company paid out in premium that week: down a step above 60 cr a resident, up a step below 25 {changed}. Both marks are a tenth of what they were before the hold fell to two crates. Tying the premium to the week's payout rather than to what the town holds was the simpler thing to compute, and it leaves the thermostat blind to credits earned anywhere else.

The prototype kept the step of 3, the band of 21 to 45 and the Monday posting, and gave each district its own rate for each good {changed}: 22 where a good is made, 5 more for each district of distance from its maker, 3 more for each line in the district that takes it as feed, and 6 more for lenses and tool steel. With a flat 30 everywhere the premium was a hauler's whole margin and distance was only a cost. A week with no cause in its docks or bins steps a rate back toward that mark. Before the day sheet a simulated era posted 62 moves {model}, about eight a week across four districts, which may be more than a resident can read at a glance. It has not been counted since.

One change a week can be read at a glance and argued over. It also gives a reason to hold crates you do not need yet: plate bought on Friday is worth a step more on Monday if the docks ran dry all week, and the board shows how many shifts they have been empty.

The premium is where most new credits enter a town, and tying it to what the town already holds is the concept's payroll thermostat with its one number on public view.

## Docks and bins

- A line puts each shift's output on its dock. The dock holds six shifts' worth fed, and the line then stops.
- A line draws feed from its bin. With a crate of each input in the bin it makes full output. Short of that it makes half.
- A Company line sells from its dock and buys into its bin, through the Company's tickets, until the dock is empty or the bin is full.

The first version's numbers were a hold of 20 crates, lines making 40 a shift fed and 20 unfed, and a hold carried from dock to bin worth 300 cr for about ten charge. [The visit](#visit) cut the hold to two crates and reset the lines rather than dividing them, and the prototype is built to its numbers with one change {changed}:

| Number | Value |
|---|---|
| A hold | 2 crates. A posting moves one hold, never part of one |
| Output | 2 crates a shift fed, 1 unfed |
| Feed used | 1 crate of each input every third fed shift, so a hold of feed keeps a line fed six shifts and adds six crates |
| Dock | 12 crates. A full dock stops its line |
| Bin | 4 crates, two holds |
| Gate carriage | 40 cr a hold, the day rate, always open, so no machine is without work. It was 20 cr until a box left open was worked (below) {changed} |

The change is the third row. The visit's starting figure was a crate every second shift, which made a hold of feed worth about one and a half Company tickets against its target of two. Every third shift put it at 2.06 to 2.37 waybills over three seeds at 6, 12 and 24 people, and since the day rate rose it is 2.48, 2.51 and 2.54 as means at the three sizes {model} {changed}.

A posting costs no charge, so pay is now counted a posting and a week, not a charge. A posting on a Company waybill nets about 47 to 52 cr. A resident who took nothing but the Company's waybills at every whistle earned 980 to 1,092 cr a week, and now earns 806 to 923 cr, inside the visit's target of 650 to 1,250, because every lamp lit in the town now draws on the same waybills {model} {changed}.

A box left open is worked {changed}. At its whistle a box with nothing posted in it is put on the Company's waybill as the call gives it, in its turn among the postings, for every resident whose lamp is lit, and a house whose lamp is out works no boxes. It takes the best waybill left when its name is reached, and the day rate at the gate when none is left. The Company's work done this way is not the resident's deed: it ticks no Induction row, counts for no ambition and is no first hold carried, and its line in the report says the box was open. Understudies weigh that waybill as the open box would earn it, and leave the box open when nothing beats it. The sheet's Company row is therefore said and not offered (see The board). With every lit lamp drawing on it, the Company's work ran short, about fifteen waybills a whistle in week 1 and two or three in week 5, and an open box earned 20 to 25 cr. I raised the day rate from 20 cr to 40 cr a hold, the ordinary wage {mine}. Over seeds 1961, 7 and 42 at 6, 12 and 24 people a resident who leaves every box open with the lamp lit earns 852 to 971 cr a week, 103 to 108 in 100 of one who posts the Company's waybills, and one away from the first morning earns 812 to 931 cr in week 1 and nothing once the lamp goes out {model}.

A Company bin pays two prices {changed}. Each bin of a Company line prints a ticket for each hold it has room for. The first, while the bin holds less than a hold, is the short ticket, and pays the rate and two premiums a crate less what the Company reckons the crate cost at its source. Above that a ticket pays the rate and one premium. A Company dock prints up to three tickets a whistle for a hold off its dock to the gate, at 31 cr and 3 cr more for each district out from the gate. The sheet prints the short ticket and the one behind it, so a resident far down the call can see what is likely left. The Company's own cart carries two holds a whistle, and only to a bin that has stood empty two whistles untaken or off a dock standing full, so a resident who turns up has first call on a hungry bin.

The first version's model tried a rule that no run could take more than half of a low dock. It cut every scripted player's income by about a fifth and is not in the rules {model}. Under the day sheet the question does not arise, since one posting moves one hold.

## Lines you hold

When your crew takes a line, its dock serves your crew alone and keeping its bin fed becomes your problem. An unfed line makes half. A plate line needs grit from the crusher every shift. A cell line needs coolant from the wells and windings from a line that may belong to somebody else.

Feed is the standing cost of holding ground. Tea, the upkeep in the concept that rose with each line held, is cut.

The first version did this arithmetic in charge, at 20-crate holds and 120 charge a day, and found that a crew of five could work seven lines. Neither number survived the build, and under [the visit](#visit) the arithmetic is in postings, since charge no longer moves crates {changed}. A crew of four has 84 postings a week. One fed line, with its feed carried in and its output carried off, takes 24.5 of them, 29 in 100 of the crew's week, on every seed and size the economy check runs, against the visit's target of a quarter to a half {model}. Two lines take most of a crew, and a crew holding three has to post wants and hire its neighbours' shifts or watch a dock fill. Holding more lines adds nothing by itself, because machine time is equal. A line left unfed and uncollected still has to be defended at its hearing.

A crew's dock is the crew's, and a crate on it belongs to whoever's machine carries it off {changed}. Only a member whose lamp is lit may carry from it, the person included, and a posting whose resident's lamp has gone out by its whistle takes the best Company ticket left instead. Nothing comes home by itself. A hold carried off the crew's dock goes into the carrier's store, where it is crates for a room, the wall or the train {changed}. Sold at a Company bin in the same shift it is paid the gate's price and 5 cr a crate, 1.05, 1.07 and 1.10 waybills as means at 6, 12 and 24 people {model} {changed}. The figure over the gate's price was 8 cr, 1.08 to 1.11 waybills as means, until the day rate rose, and came down to hold the target {mine}. Before that it was paid the rate and half a premium, about 77 cr, 1.52 to 1.67 waybills against [the visit](#visit)'s target of about one and a half. The lead designer overturned that target after the Verdict found that a held line made the day sheet one row paying double: a crew's line is worth its crates and what they do, never a better wage, and the target is now 1.0 to 1.15. [Neighbours](#neighbours) asks for the dock to be split equally among the lit lamps, with a share that has stood three whistles open to any crew-mate. The prototype does not split it: any lit member may carry any hold, which comes to the same thing when the crew posts in turn and does not when one member is keen. A hold may also be carried home off a Company dock {changed}. It is bought at the dock's rate and taken at the call, so the sheet names the resident's place ("12th of 24") and an earlier name may empty the dock first.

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

The prototype builds the last row and leaves the Company's lots out; the train and the wall are the town's (see [The town](#town)) {changed}. A crew's want is one hold to one of its bins, posted by a member in person: for credits, which the member puts up with the Company from their own purse at the bin's rate, a premium and 4 cr a crate, or for a favour that member will owe. The Company pays the carrier, so credits never pass from purse to purse, and what was put up comes back if the want lapses after six whistles. The Company's carters fill a want for credits that has stood two whistles untaken and never sooner, and never a want for a favour. In an era of the trade check at 24 people, 164 wants were posted and 82 filled, 40 of them by the carters in the last part of the era. At 6 people 40 were posted and the carters filled 27 {model}. The prototype also shows every dock and bin on the works plan to everyone, so the crew's board of sightings is not built. A stocktake stamped in the Offices posts one line's dock and bin to every board for three shifts, and while it stands the carters take up a want at that line at once.

A resident may also post a want for a hold carried home to their own store {changed}. It puts up the rate at home and 4 cr a crate with the Company, with no premium, and takes no box. Any neighbour may carry it at the call for those credits, the Company's carters bring it once it has stood five whistles, and it lapses a whistle after that with its credits returned. A resident may have four open at once. Neighbours are offered home wants with the others, and understudies post them for their own pins. Two figures here are my calls {mine}. With a premium on the price, the rule that follows the pin carried by box instead and earned 65 to 79 in 100 of the best-paid row, so there is none. With the carters waiting three whistles they brought 21 of the 22 such wants one pinned resident posted, and at five, neighbours carried 8 to 10 of the 19 to 23 posted on each of three seeds {model}.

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

That was the first version's board. The prototype puts the day sheet in its place, as [the visit](#visit) draws it, and the same sheet leads the docket {changed}:

```
DAY SHEET | Tuesday, Week 2          You are 19th of 24 on the call at 14.00

            14.00               22.00                  WED 06.00
YOU         [ open ]            HEARING, Line 7-B      [ open ]
mara        Company, 7-C        Company, 7-C           .
ox          below, Level 2      .                      .

FOR 14.00, ONE OF
THE COMPANY   2 coolant from the gate to the 7-C bin. Short ticket 54 cr; the next pays 34 cr.
THE TOWN      Carry 2 plate home for the Tuesday train.
YOUR CREW     Feed 12-A: its plate bin holds 1 of 4. 2 from the gate, 54 cr out.
OR            the whole board | go below | the Offices
```

YOU and each crew-mate have a row of three boxes, one for each of the next three whistles. A box holds one posting, and a second post for the same whistle is refused. Postings are shown to the crew and nobody else until the whistle. Under the open box are three offers, one from each asker, never sorted by pay: the Company's best ticket within reach; the town's offer from the wall or the train, or a guard where a stray is denned at the crew's line; and the crew's or a neighbour's, in order of need, which is a line of your crew short of feed or with its dock nearly full, a favour you owe, a crew-mate's debt you may pay for them, a want from a crew you owe, then any other want. A slip asking something of you takes that third place when one is open. The Company's row is now said and not offered {changed}. It reads LEFT OPEN, the Company's waybill at the call with your place on it and what the best one now pays, and it has no button, because a box left open is worked on that waybill without a press. Above the three sits a fourth, YOURS, once you have pinned something you are working toward {changed}. It states the want and how far along it is, and for crates it lacks it lays out every way to a hold with what each costs: off the crew's dock, off a Company dock at the call, from the gate for grit or coolant, on the want's own town posting, on a want posted for a hold home, or from a neighbour who holds them, asked on a slip. A box is counted at what it would otherwise earn and never under the day rate, so a way that takes a box costs its outlay and a wage. The cheapest sure way leads, and the others are named beneath it with a press each, such as "post the want instead" and "ask tab". The whole board lists every offer by asker. It is no longer a tab but a sheet opened from the day sheet or from a line on the yard, and below the offers it has the works plan with every dock and bin, wants, favours and gifts, the store and the gate, and the schedule of rates {changed}.

## The order of call

A machine does one job in a shift, and all of the town's postings for a whistle are settled together at that whistle {changed}. The Company calls the town's roll one name further down at each whistle, and a ticket two machines asked for goes to the earlier name. The other is paid the bin's next ticket, or if the job posted has gone by its turn (a bin filled by a box posted two whistles ahead, a dock a crew-mate cleared, a want filled earlier on the call) the better of that and the best ticket left anywhere, and only when nothing is left the gate's day rate. The fallback never pays more than the job posted printed {changed}, because a resident whose crew's carry fell through was once paid 94 cr for a box that printed less, and the gate's carriage is the floor. In the trade check the 20th name on the call, asking for a ticket the first name took, was paid the next ticket at the same 34 cr, and the second name on a hungry bin took the best ticket left at 43 cr and not 20 cr at the gate {model}. Nobody is credited more than one posting a shift.

The order of call replaces the run book. Runs, the book, Same run, the standing order that sent a run at every whistle, the Load button and the column of pay for each charge are all gone, for the reasons the visit gives. What the book's saved run was for, a visit that costs one press, the three boxes do: a resident who visits once a day at 22.00 and fills all three earned 86 to 99 in 100 of one who chooses afresh at every whistle, 90 to 97 as a mean of three seeds at each size, and since open boxes are worked earns 99, 95 and 95 in 100 as means at 6, 12 and 24 people {model} {changed}. Both scripts fill each box with the best-paid offer for it, counting the boxes already filled; the red team's probe, which once read 70 to 77 in 100, reads 87 to 96 on the same rule. That is the visit's aim, that one reading a day should cost almost nothing in pay.

The first version's model compared scripted players who visit once a day and differ only in how they choose. Its table is kept for the record, since saved runs are not in the game.

| How you choose | One crew of five | Four crews of five | Eight crews of ten |
|---|---|---|---|
| Send the same saved run every day | 16 credits a charge | 16 | 15 |
| The same run with one fallback | 17 | 23 | 24 |
| The best of four runs in the book, by the board's ranges | 25 | 23 | 25 |
| Pick afresh from every sighting on the board | 25 | 24 | 27 |

All figures {model}. One saved run sent blind loses about two fifths of what reading earns, because between a third and a half of its trips arrive at a low dock or a full bin. DeepSeek's objection to the first version was that a loss of that size falls on the casual resident the saved run was meant for. A book of four closes the gap to under a tenth, and a fallback does nearly as well wherever a second dock exists.

In the same model a town made up entirely of scripted players who picked afresh earned no more per charge than a town of repeaters, because they all chose the same dock. Those scripted players do not talk to each other. A real crew sees its members' rows on the day sheet and can divide the work between them.

## Crowding

Income per charge depends on how many residents share each line. With about one line for each scripted player it stayed between 20 and 25 credits a charge across every size of town in the model. With one line to three it fell to between 6 and 11 {model}.

A district therefore gets its number of lines from the crews that will work it: about one for each member at the start of the era, and at least five {guess}. Lines beyond a crew's home district cost more charge to reach, so a large crew spreads outward.

The prototype keeps 12 lines in four districts whatever the town's size, and the order of call does the crowding {model}. Company tickets alone paid 1,015 to 1,064 cr a week at 6 people, 969 to 1,051 at 12 and 971 to 979 at 24, so a town four times as large cost each resident about a tenth of the wage. A later run had 1,010 to 1,059 at 6, 980 to 1,092 at 12 and 999 to 1,036 at 24, a difference by size smaller than the spread between seeds {changed}. Since every open box draws on the same waybills the range over all three sizes is 806 to 923 cr {model} {changed}.

## The gate market

Residents sell goods to each other at the gate. A sale or a want is posted with a price, the market matches by price and then by time, and names are shown after the sale. Three per cent goes to the town's chest. Members of one crew hand goods to each other freely.

- The Company buys any common good at the gate for four fifths of its dock rate. That is the floor, and it stops a buyer waiting at the gate for distressed sales.
- A price may be up to twice the dock rate.
- Yesterday's last sale price for each good is posted on every board.

Sales between residents are not in the prototype. Its gate is the Company's counter alone: it buys at four fifths of the lowest dock rate on the schedule and sells at that rate and 2 cr, and both prices move up to 15% with how much stock the gate is holding, with a floor of 16 cr {changed}. Grit and coolant are sold there from the crusher and the wells. For a hold carried home the gate sells those two and nothing else {changed}. For one round it sold every good home at its price, the Company's works standing behind it, and before that cells, lenses and tool steel could not be brought home by any posting, so a room or an ambition that asked for them waited on a good nobody supplied. Now each room asks two or three goods and at most one of them is grit or coolant, and the gate's stock of made goods, often thirty and more of lenses and tool steel by week 3, goes to the Company's bins and carters and to nobody's store, so that a room's one gate good is all it can simply buy there {mine}. The rest come off a dock, the crew's own or a Company's at the call, on a want posted for a hold home, or from a neighbour (see [The town](#town)). A hold from the gate to a bin still takes only what the gate holds. The gate ships about an eighth of its stock away each shift. What a crew can post is a want for one hold at one of its bins, described under Wants. Credits never pass from one resident's purse to another's. Crates may, as a gift: a resident gives from their own store, any number to a crew-mate and up to three holds a week to residents outside the crew, on a docket at the gate that names the giver {changed}. [Neighbours](#neighbours) set that limit at one hold of 20 crates a week; at two crates a hold the prototype allows six. The crates slip ("Crates wanted") is answered by the same rule, from the answerer's store, and if the slip asked for a favour the asker owes one.

What trades at the gate is the made good a district lacks, the surplus of crews that hold lines, the scarce goods, and the train's short good on a Thursday. In a town of one crew the gate is quiet, and that crew buys its missing good from Company lines in the wings.

Blind matching does little in a small town, where two people can agree a price on voice and post at a quiet hour. The ledger is public and the band is narrow, and that limits how much one account can pass to another without stopping it.

Charts are sold at the gate as dated copies. One-off articles go through Saturday's sale (see [The town](#town)).

## Junctions

A junction between two districts is held like a line and has a hearing day. Its holder gets a toll, a tally of what crosses, and the right to answer refusals.

- A toll on each crate that crosses, set by the holder up to a fifth of the dock rate {guess}. A run pays it or goes round by a route two halls longer. Whether a fifth is worth more than the two halls has not been worked out.
- The tally. The junction records every load that crosses, with its Branch, its good and its direction, and the holder's board shows it. A crew that reads the tally knows what its neighbours are short of before the gate does.
- Refusals. You can refuse the toll and cross. The toll is still taken from you at every crossing and held. The refusal goes on the docket for the junction's next hearing day, and your machine meets the junction's keeper under the rules of any hearing. If the keeper wins, the holder takes everything held and as much again from you as a fine. If you win, everything held comes back and you cross free until the following hearing day.

The prototype's junction is a much smaller thing {changed}. It has no hearing of its own: the crew holding most of the six lines either side, and at least two of them, holds it. The toll is a flat 2 cr a crate on a hold carried across it, which is under a tenth of the dock rate, there is no way round and no refusal. So the fight at an appointed hour, which was my answer to both reviewers, is unbuilt, and DeepSeek's first objection stands against the prototype as it stood against the first version. The prototype does add one rule {new}: a toll taken at a junction your own crew holds is paid into the town's chest, and the crew keeps only the tally. Money from ground a crew holds in common then goes to the town and not to one resident's purse, which I prefer, though it leaves a junction paying its holder nothing but information.

The concept's pickets are cut, along with the skirmishes that settled a refused toll on the spot. A fight that could start at any hour is the condition hearing days were brought in to end. Gemini's objection to the first version was that a flat toll replaced the game's border fights with a figure in a ledger, and DeepSeek's was that at a tenth of the rate the toll was cheaper to walk round than to collect. The tally gives a junction a yield worth a keeper, and refusals give a hauler's owner a fight at an appointed hour {mine}. On the second reading DeepSeek called junctions the best addition in the part and the easiest to exploit: a strong machine could refuse every week and bleed the holder. A winning refuser therefore gets their own money back and no more.

## The store

A yard's store holds 40 crates for each member {guess}. A machine that comes home to a full store sells its load to the Company at the gate, at the floor price.

The first version let crates beyond the limit rust at a tenth a shift, which would have sent you to the game to stop a loss, and I have dropped it on Gemini's objection. The limit still bounds how long a crew can sit on the train's scarce good, and how large a position anyone can carry across a Monday.

The prototype gives every resident a store of their own, 12 crates for each member of their crew, so 48 in a crew of four, and the attic adds to the person's {changed}. A hold is not offered home to a full store, and one posted home that finds the store full at its whistle takes the best Company ticket left. At the Audit the core clears every store and sets every purse back to 100 cr.

## Goals for a hauler

A day's postings pay credits, which the Audit clears. Both reviews gave ways for a load to pay in a second form, and three are taken up here.

| Goal | Count | Pays |
|---|---|---|
| A named road | Ten runs on one road without a short dock or a full bin | The road carries the name you give it on every crew's works plan, and it goes in the Register |
| A favour | A want filled for another crew that offered one | One favour in the gate's ledger, which that crew owes you (see below) |
| The lot's ticket | The largest share of a Monday lot | Your name on the department's board in the Offices for the era, and first sight of that department's next lot a whistle early |

Gemini proposed discounts at Company docks and transfers that cost no charge as rewards. I have not used them, because they make one hauler's charge go further than another's.

The prototype builds the favour and neither of the others {changed}. The road is one road now that a posting has no route, so the personal ambition that was thirty runs on one road is "Carry thirty holds" on postings of any kind (see [Goals and rewards](#goals)).

## Favours

A favour is a debt of work between residents, recorded in a public ledger at the gate {mine}. It is the only claim one resident can hold on another and the only thing a hauler earns that survives the Audit. It has not been played by a person. [Neighbours](#neighbours) made it a debt between two residents where this part first made it a crew's, and the rules below are the ones built {changed}.

- A resident can post a want that pays a favour, with credits or without. A resident whose crew has lost its lines and its balance can still ask for help that way.
- Whoever fills the want holds the favour. It is owed by the resident who asked. A crew-mate may pay it for them, as a gift, and the ledger names who paid for whom.
- The holder calls it in by naming one job from the list below. The debtor has a week, and paying it takes one posting.
- A paid favour is struck through in the ledger with both names. If the debtor misses the week, the debt stays in red until it is paid and the debtor may ask no favour meanwhile. It is not fined.
- While the debtor's lamp is out the debt is frozen, and it lapses at the Audit if the lamp is still out.
- A favour is never signed over to a third resident and cannot be sold at the gate. A stamp is thanks and changes nothing about a favour.
- A resident owes two favours at most, asks still open counted, and holds five {guess}.

| A favour can be called in for | Costs the debtor about |
|---|---|
| A hold hauled along a named road | A day's charge from one member |
| Ten crates placed on the wall in the holder's name | Ten crates |
| A hatch wound for a week | A hold of its good |
| A signature on a seal in the Offices | One member's visit |
| A place in a party for one descent | One member's evening |
| A machine standing guard on the holder's line for three shifts | One machine for a day |

The prototype has the ledger, both limits, the week to pay, the red entry, the bar on new asks, the freeze and the lapse, and two of the six jobs, each one posting: a hold of feed carried to the holder's crew's lowest bin, and a machine standing guard for a shift where a stray is denned at the holder's crew's line {changed}. The wall's ten crates went with the 20-crate hold. The jobs that put two residents in one room are not built. Before the day sheet one simulated era entered 35 favours and paid 24. In the trade check's era now, trade alone at 24 people, one favour was entered and none paid, and at 6 people none {model}. Understudies ask for a favour on about three wants in ten, and the Company's carters never fill those. Whether people will hold and call a debt is still unknown, and the ledger may need more than understudies to turn over.

Every job on the list needs somebody to be there, so it cannot simply be bought and favours do not become a second currency. The last three jobs are there to put two residents in the same room at an agreed hour.

Votes are left off the list for now. A favour that could be called in for a turn on a main or a street's vote would bring the town's politics into the ledger, and that may turn out to be its best use, but I want to see it work for plain help first.

## Credits

| Credits enter | Credits leave |
|---|---|
| The Company's tickets and gate carriage, about 45 cr a posting | Every crate bought at the gate or a Company dock |
| The train, when it leaves full | The Tote's rake, less the third that goes to the chest |
| Company bounties on named strays, at a tenth | Winder's checks at 40 cr, and the 300 cr fee to file a claim {changed} |
| | Furniture, street fittings and a line on the bench {guess} |
| | The Audit, which clears every balance |

Fees at the gate and the sale go to the chest and come back as the Treasurer's commissions, so they move credits without removing them.

The prototype showed the reviewers were right about the outflow and by how much. A scripted resident playing a greedy first week earned about 19,400 cr, and everything they could have bought came to about 1,500 cr {model}. Prices were first multiplied by ten to match, which changed the scale without answering the question, and the greedy week then earned 25,800 cr. [The visit](#visit) answered it from the earning side instead {changed}. Pay falls by quantity, since a hold is two crates and a machine does one job a shift, and what the Company or the chest pays out falls to a tenth while what a resident pays stands: the claim fee at 300 cr, a room at 600 to 800 cr, a charter at 2,400 to 4,800 cr. The purse starts at 100 cr and the Induction card pays 40 cr a row and refunds the first claim's fee, 680 cr in all with the purse. A keen first week earned 1,246 to 1,372 cr across three seeds at 6, 12 and 24 people, and since open boxes are worked earns 1,120 to 1,194 cr, under the visit's 1,500 {model} {changed}, so a claim fee is about two days of a machine. A room was most of a week. It now asks 110 to 330 cr and three or four holds of two or three goods (see [The town](#town)) {changed}, and a resident who follows the pin fits every room in about two weeks, which makes the bills cheap against a wage of about 850 cr a week. That is open. The Tote's limits are 100 cr a fight and 300 cr a week.

DeepSeek put the first version's inflow at five or six times its outflow. The premium falls as the Company's weekly payout rises, which closes the tap from the supply side. Credits buy goods, tolls, bets, fees, rooms, subscriptions and the monument's list. Charge, postings, build points, tickets and kit are not for sale, and the Stores hatch sells kit for brass only.

Income buys less breadth than it did. A crew that chooses well can afford feed for more lines, but feeding and carrying off a line takes about a quarter of a crew of four's postings whoever pays for the feed, and postings are equal and cannot be bought. What bounds a crew's ground is that, one hearing a week per line, and the claim fee. Hiring neighbours' shifts through wants is the one way credits stretch it, and I have not measured how far.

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

The Audit fitted since then gives week 7 its row {new}. Company units file against a held line at every whistle of the last fortnight (see [Lines and hearings](#lines)), and a line they take goes back to selling from its dock and buying into its bin for anyone. Over ten unattended seeds the town went into the Audit holding 9 to 10 of its 12 lines on average and held 3 to 4 at the gates {model}, and under the march as since retuned it holds 2 to 6 on every seed, about 3.5 on average {changed}, so the last fortnight does turn the working floors back into Company ground, with docks reopening to the Company's tickets and not closing as the table has it. The resolution the town passes in week 8 can also reach trade in the next era: a second export order on the train each Tuesday, or a fourth whistle on Saturdays, when every held line makes a third more at each of the day's whistles. Week 8's monument course is not what the prototype built. Its monument takes crates in the Audit's fortnight and every week once the wall is finished, its list takes credits at 40 cr a crate's worth all era, and one resident may lay a whole course in kind {changed}, so the gate sells no crates for it at the end (see [The town](#town) and [the visit](#visit)).

Weeks 3 to 6 were the dull stretch of the first version: a crew fed its own ring and waited for the Audit. The missing good, the weekly schedule and the lots paid in kind are meant to fill those weeks, and a test should watch them before anything else.

## The model

`scripts/works-models/trade_model.py` plays four weeks with scripted players of several habits. It was written for the first version's ring and fixed rates. The results about crowding, booking and the train carry over to this version. The ones about saved runs are history, since the day sheet replaced them, and the weekly schedule, the missing good, lots paid in kind, junctions and the order of call are not in it. The prototype's own checks now carry the figures this part relies on.

| Question | Result |
|---|---|
| Is there one best run? | No. The day's best run differed from the last one sent, by more than a tenth in value, at a third of visits in a crew of three and at two thirds where twenty scripted players shared twenty lines. |
| What does sending one saved run cost? | About two fifths of income. A book of four, or one fallback, brings that under a tenth. |
| Does booking matter? | No. |
| Does the train fill? | At 30 crates of each good for each resident and 1.3 times the gate price it filled in none of 48 weeks. At 15 crates and one and a half times it filled in nearly every week in towns of five or more. |
| How many lines does a town need? | About one for each resident. |

The model's scripted players hold no lines, so it cannot show a crew closing itself off, which was the first version's worst fault. Its districts are plain distances, without halls, tolls, wear or hazards, and its scripted players visit on a fixed habit in a shuffled order, so arriving two hours after a whistle to empty docks is outside it. It measures income. Whether a choice felt like one is a question for the paper test.

## Open problems

- Hauling may still be a chore. The day sheet makes each box a choice between three askers, and whether a resident picks a neighbour's want or the train over a better-paid ticket has to be watched in play. [The visit](#visit) sets the test: with a small gap in pay, the ask for a person should be chosen at least four times in ten {guess}.
- Gemini would have cut the saved run altogether, on the ground that the main activity of a day without a hearing should not be handed to a button. The saved run is gone. Three boxes filled from one reading are the nearest thing left, and they earn within a tenth of three visits a day {model}.
- One price change a week may be too slow to feel like a market. A daily gate price is posted, and the gate needs a town large enough to make one.
- The rates treat the common goods alike. A town will want plate and windings more than grit, and the schedule's weekly step is the only correction.
- In a town of three the gate is empty and trade is a matter of reading Company docks. That may be enough for a first test and thin after a month.
- A crew of forty that holds two districts makes all three goods and closes its own loop again, at the size where that matters most {theirs:DeepSeek}. The raw goods still have to be fetched, and I have no further answer.
- A share of a lot paid in kind may be a third of something the hauler cannot use. Tape and patterns cannot be sold for credits without opening a leak into hearings.
- Both reviewers found the uses for credits too few. Under the visit's scale a claim, a room, a charter's share and the monument's list each cost days or a week of a machine, and whether that makes credits matter is a question for people.
- Gemini expects a week of flat prices and a rush on Monday by whoever read the docks best. The cause is public all week on every board, which narrows the advantage to attention.
- The band, the floor and the public ledger limit what a second account can pass to a first, and a determined pair can still do it.

## Minimum trade test

One evening, three people and paper. Draw two districts on a sheet with the crusher and the wells between them, a dock and a bin beside each line, and counters for crates. Start in week three: each person holds two lines, and one made good is missing from each district. Play twelve whistles of five minutes, with a Monday in the middle. At each whistle a referee adds output, takes feed, and writes each person's three offers on a card. Each of them fills one box by pointing, and the referee settles the boxes in an order of call that moves one name down each whistle.

The referee also notes, at every whistle, the best-paid posting each person could have made. Afterwards compare it with what they sent, and ask each of them at which whistle they stopped looking at the card. Note whether anyone traded their missing good with a neighbour, and whether anyone bought ahead of the Monday schedule.
