# The town

:::lede
The town sits outside the gates and carries over between eras. Its week is built around two activities: placing crates on a shared building, and furnishing your own house. Town actions cost no charge, and town property cannot be taken or damaged.

Two later parts changed the town and are built in the prototype. [Neighbours](#neighbours) cut every town job into equal shares, one a hand, and holds each hand's share for them to Thursday night. [The visit](#visit) made a crate half a shift's work: a machine carries a hold of 2 crates home from the gate on a posting, and the chest pays out at a tenth of what it did. The sections below say where the prototype now stands.
:::

## The wall

A building under construction is a scheme. A scheme is drawn as rows of slots, and each slot takes one crate of a named good. The Tram Shed below has three rows of twenty-four.

```
TRAM SHED  |  Scheme 6  |  41/72 crates  |  raising Saturday
FIT-OUT   .  .  .  .  .  c  .  .  .  .  .  .  w  .  .  .  .  .  .  .  .  .  .  .
FRAME     p  .  w  w  .  p  p  .  .  w  .  p  w  w  .  .  p  .  .  w  p  .  .  .
FOOTINGS  g  g  p  g  p  p  g  g  .  p  g  p  g  p  g  .  p  g  p  g  g  p  .  g
          07 12 07 31 31 07 12 07    12 31 31 07 12 12    07 31 12 07 31 07    12
OPEN      Frame: plate, windings.  Fit-out: cells, windings, coolant (survey Wed)
ON HAND   4 plate, 2 windings, 6 coolant
[ Put in plate ]  [ Put in windings ]  [ Roll ]
```

- You place a crate on any open slot for that good. A slot above the footings opens once the slot beneath it is filled, so the building rises unevenly, wherever people have been working.
- The slot takes your street's colour and stays credited to you on the plaque.
- Each crate you place earns one share in the building. A crate placed beside or on top of a crate from another street is a bond, and earns one extra share for you and one for that neighbour. In a town with one or two streets, bonds are between residents.
- Placing the last crate tops the building out. It earns a star on the plaque and no shares.

The prototype draws the whole wall in advance {new}. It is three terraces of 24 bays, and nineteen schemes are each allotted their bays on it, from the Tram Shed at six bays to the Memorial at two. A bay is four slots in each of the three rows, so schemes run from 24 crates to 72. Each standing scheme does one thing for the town, stated on its bill before anyone places: the Rope Walk starts the cage two levels lower, the Winding House opens the first floor of the Offices, the Fire Station puts out a fire at a line before it spreads, the Weighbridge raises what a full train pays. Ten of them also earn weekly takings of 4 to 36 cr, a tenth of the first figures since the chest's payments fell, and three quarters of that is paid each Monday to the scheme's shareholders in proportion to shares. The book had shares earning a chair and nothing else, so a dividend is new, and it is one of the few places a resident's credits come from the town.

Slot count was meant to be the bottleneck. A scheme sized to fill in about a week leaves spare plate no town use once the plate slots are taken, which was to drive early placement without timers or early-bird bonuses. [Neighbours](#neighbours) modelled that rule with scripted people and found that the keenest resident placed 63 to 82% of each scheme and that residents who looked in twice a week got a crate onto 3% of schemes in a town of 24. It replaced the race for slots with shares held for each hand, below.

In a model with scripted residents of five habits {model}, residents who held crates back to take the last slot placed a fifth as many as the rest, because the slots had filled. Residents who built alongside other streets earned about 16% more shares per crate than residents who kept to their own street's section, and took the Clerk's chair four times in five when a town was split evenly between the two habits. About two thirds of adjacent crates belonged to different streets. Blocking the current leader from forming bonds had no measurable effect.

A scheme's size is fixed on Sunday at about a tenth of what the town's machines hauled out through the gate the previous week {guess}. The footings are listed exactly. The frame and fit-out are listed as a range and a pair of goods until the survey on Wednesday gives exact numbers. The prototype does neither {changed}. A scheme's plan is its width on the wall, four crates a bay in each row, with only the fit-out row changing length for the dampers and the Gas Holder, and every row is listed exactly from the start. There is no survey. What sets the size is the town's hands.

### Sized to hands, and held shares

The prototype builds the rules in [Neighbours](#neighbours) as that part wrote them, with a few calls of the builder's {changed}.

- A **hand** at the wall is a resident who placed on the last scheme, laid its footings, or placed on this one if it carries over. In an era's first week every resident whose lamp is lit is a hand. Hands are never counted at fewer than a third of the lamps lit.
- A scheme's **size** is its plan times the hands over 24, never over its plan, and never under 12 crates where three or more hands are counted. Under three hands it is four crates a hand, so a town of three is not handed a share of six or twelve crates when a town of 24 gets two or three.
- A **share** is the size divided by the hands, rounded up. Until Thursday 22.00 nobody gives more than one share, and the scheme's roll lists every resident by name with their share given, held for them to Thursday 22.00, or open to them if they were not on Monday's cut. From Friday 06.00 anyone may give one share more, and nobody gives more than two in a week.
- A scheme not finished by Sunday carries over and is cut again on Monday among the hands it then has. What is placed stays, and a recut never shrinks a scheme below what is on it.
- Once a scheme tops out, a resident who has not placed that week may lay one share as **footings** of the next, under their name on that scheme's roll. The footings go into its bottom row before anyone else places.

The town check prints the roll as a resident reads it. In a test town of 24 the Fire Station, planned at 48 crates, was cut for 24 hands at 2 crates a share. The person placed 2 on Wednesday and was refused a third until Friday 06.00, then placed 2 more and was refused again {model}. A share of 2 crates is one hold, one posting.

Crates come to the wall by the day sheet ([the visit](#visit)). The town makes the THE TOWN offer on each resident's sheet: the train nearest leaving that is still short and that they may still load on, otherwise a good the scheme's open slots want, otherwise footings for the next scheme, passing over a good they already hold enough of. A town posting sends the machine to the gate at that whistle for a hold of that good, paid at the gate price from the carrier's purse and put in their store, and the town settles its own postings before anyone places. The crates are then placed or loaded by the resident's own press. A room's town posting carries only grit or coolant, the two goods the gate sells for a hold home {changed}. The two standing orders for the wall and the train, bought as tickets, ride only on a town posting of the person's at that whistle.

A scheme still goes up once a week, on Monday at 06.00, and not the moment the last one tops out. That came from the first headless run, in which a town of 24 simulated residents topped out nine schemes by week 8 and finished the wall in its second era with the resident placing nothing {model}. The rule that fed lenses and tool steel to simulated residents at a crate in 22 shifts has gone, along with every crate that reached them without a posting. Under [the visit](#visit) a crate reaches anyone's store only by a posting of their own, a hold at a time bought at the gate or carried off a dock, so understudies carry for the wall and the train in the boxes trade fills for them by temper, their unplaced shares first.

Schemes topped out in an era with the person idle and with a person playing, on seeds 1961, 7 and 42, as the town's builder last measured them {model}:

| People | Idle | Playing |
|---|---|---|
| 3 | 2, 1, 4 | 4, 4, 6 |
| 6 | 4, 4, 3 | 5, 5, 5 |
| 12 | 4, 5, 5 | 5, 5, 5 |
| 24 | 5, 5, 5 | 5, 5, 5 |

The idle town of three is short because both its understudies are of the weekly temper on all three seeds. The town check, run today with only the town and the Audit in play, topped out 1 to 4 schemes at 3 people, 3 to 5 at 6, 5 or 6 at 12 and 6 at 24 {model}. The town of three has since been raised {changed}: with the town and the Audit alone it tops out 3, 3 and 5 on three seeds where it topped out 1, 3 and 3, and with every system running 2, 2 and 5 where it topped out 1, 1 and 4 {model}. At about five schemes an era the nineteen take four eras, and a person playing makes the most difference in a small town, where each share is a large part of a building. A monument opens when the last scheme stands (see Week eight).

## Streets

Each crew has a street with a smaller wall of its own for a sign, a bench, a lamp standard or a shelter for a retired keeper. Only that crew places on it, and it earns no shares.

Boundary works are the exception. A footbridge, an arch or a shared pump stands on the line between two streets and takes half its crates from each crew. If one side does not pay by the end of the era, the boundary is drawn plain. A finished boundary work stays on the town map.

Neither is in the prototype. Its streets are colours on the one wall, and the Footbridge is an ordinary scheme whose effect is that a bond on later schemes earns two shares each.

## The goods train

Each Monday the Company's Despatch Office posts an export order: a number of wagons in three goods, leaving at Friday's last whistle. One of the three is usually a good the region does not produce.

- Any resident can load crates at the sidings until the train leaves. The manifest shows what each street has loaded.
- If the order is full at the whistle, every loader is paid one and a half times the gate price per crate. This is the main route by which new money enters a town.
- If the order is short, the train leaves and loaded crates are paid at four fifths.
- The order is sized at about 15 crates of each good for every resident {model}.

The first figures were 1.3 times and twice the size. In the trade model that train filled in none of 48 weeks, because carrying the same crate to a line's feed bin paid more. At one and a half times and the smaller size it filled in nearly every week in towns of five or more (see [Trade](#trade)).

The prototype changed both figures once trade's schedule was running beside it {changed}. A full train pays one and a quarter times the best bin on that week's schedule for the good, so that a crate is worth more on a full train than anywhere inside the gates, and the multiple of the gate price is used only when no schedule is posted. A short train pays four fifths of the gate price. The order's plan is 26 to 39 crates of each of two common goods and about half that of a scarce one, for a town of 24. A tenth of a full train's value is added to the town's chest by the Despatch Office {new}, which is how the chest fills before the town has a Treasurer. A second, smaller order of one good leaves on Tuesdays once the Railway Halt stands, posted at least two days ahead so that a machine has time to carry a hold home and load it.

The train is now cut to hands like the wall ([Neighbours](#neighbours)) {changed}. Its hands are the residents who loaded the last Friday train, or every lamp lit in an era's first week, with the same floor of a third of the lamps. The order is the plan times hands over 24 in whole holds of 2 crates, at least a hold of each good, and an order too small for three goods drops the scarce one. The town check prints the cut for a plan of 32, 30 and 16: 2, 2 and nothing for one hand, 8, 8 and 4 for six, the whole plan for 24 {model}. A resident loads one share until Thursday 22.00 and one more from Friday 06.00. The town's builder made the cut about one and a half holds a hand. No order is posted for a train that would leave in the Audit's fortnight, when the town's crates go to the monument.

Trains that left full in an era, idle and playing, on the same three seeds {model}: at 3 people 1, 2 and 2 of 6 idle against 4, 5 and 5 of 6 with a person playing; at 6 people 3 of 7, 2 of 6 and 4 of 6 idle; at 24 people 6 of 9, 5 of 6 and 6 of 8 idle against 7 of 9, 6 of 7 and 5 of 6 playing. A week-1 train, cut for every lamp lit, always left short, since lamps outnumber the residents who carry for it. An era's first train now asks no scarce good and is planned at three fifths {changed}. At 24 people on the same three seeds it loaded 12 of 12, 14 of 14 and 16 of 16 and left full, where it had loaded 40 of 74, 43 of 80 and 26 of 90 {model}.

Loading early is a bet on the rest of the town filling the order, and a crew that holds the one scarce good can delay everyone until Friday. The train is the town's joint target for crews that fight each other inside the gates.

## Chairs

| Chair | Holder | Decision |
|---|---|---|
| Clerk of Works | Most shares in the scheme just raised | The next scheme, from three the seed draws, and its lot |
| Treasurer | Most crates loaded onto the last train that left full | What the chest commissions this week, up to half its balance |
| Marshal | Changes each era; in the first, most hearings won as the less-fancied side | Saturday's bout |

A new town has no chairs. It founds them at fortnightly meetings, Clerk, then Treasurer, then Marshal, as its lamps allow (below), and they stand in every era after that (see [Goals and rewards](#goals)). Until the Clerk exists the scheme is drawn by lot from the seed's three, and until the Treasurer exists the chest only fills.

You can hold one chair at a time and cannot hold the same chair in consecutive weeks. The first draft had seven chairs; the other four are now titles on a house and carry no authority.

The prototype's chairs differ from the table {changed}. The Clerk's chair now follows the table: when a scheme tops out it passes to that scheme's largest shareholder, the sitting Clerk and anyone in another chair excepted, and the new Clerk names the next scheme from three the seed draws {new}. An understudy who is Clerk names the scheme whose goods their own street brings in. This is the prototype's second rule for the chair. In the morning's tests the Clerk changed at the fortnightly meeting on a count of shares, which cut the chair loose from the building that earned it. The other two chairs are still held for a fortnight, from one meeting to the next, and go to whoever led the fortnight's count: crates on full trains for the Treasurer, hearings won for the Marshal.

Since [Neighbours](#neighbours) a chair opens with the town's lamps and not with its meetings {changed}: one chair for every three lamps lit, the Clerk at 3, the Treasurer at 6, the Marshal at 9 and the Mayor at 12. Each is still founded by a charter subscribed at a meeting, and the charter's fee is cut to the lamps lit in the same way as a scheme. A chair goes only to a resident who is there to take it: an understudy while it looks in, the person while their lamp is lit. A founded chair left empty is taken up at the first whistle someone who would have had it looks in.

The chair's weekly business is done once a week when its holder next looks in, and never in their name while they are away. The person's own Treasurer's week waits for their press. The Treasurer opens a bond issue of 4,000 cr in units of 500 cr, lent to the scheme under scaffold and repaid with a tenth on top from the chest when that scheme stands and not before, as [the visit](#visit) asked in place of the sure tenth in a fortnight. The town check lent 500 cr on the Fire Station and was repaid 550 cr when it stood {model}. That is a loan and has nothing to do with a bond between crates, and one of the two needs another name. The Treasurer also commissions crates at the gate price for the wall in the town's name, never more than a hand's share in a week so that the chest builds beside the residents and not in their place, and may buy one of four town works from the chest for 70 to 160 cr: a bench in the square, street lamps, window boxes, a drinking fountain. The Marshal posts 40 cr from the chest as a bounty on a stray denned at the lines, 60 cr once the Bandstand stands, which ties the chair to [Knock-on effects](#knockon) and gives the chest a use every resident can see. The Marshal has no Saturday bout to choose. The bout between residents is the one in [Neighbours](#neighbours), a slip that must be accepted, and the meeting hall carries the town ground's board of the last few bouts by the two residents' names and their machines. The result is printed only to the two who fought, as their cards keep it, and nothing rides on any bout.

A Clerk's choice can be refused. Until Tuesday's last whistle, any resident who placed a crate the previous week can down tools, which shows on the plan as an empty scaffold under their name. If a third of them do, the Clerk chooses again from the two remaining schemes. Residents could always boycott a scheme by withholding crates; down tools puts that refusal on the plan and ends it on Tuesday.

Down tools was fitted to the prototype after the morning's tests {new}. The scheme the Clerk names does not go up until the following Monday at 06.00. Until then every resident who placed a crate on the scheme just topped out, the Clerk excepted, may down tools. A third of them, and never fewer than two, strike the choice. The Clerk then names another from the two left, and that second choice stands. A scheme drawn by lot cannot be struck. Understudies down tools, each answering once at the first whistle they look in while the choice stands. No scripted tester has, and the deadline is Monday's first whistle where the book says Tuesday's last.

## The mayoralty

The town starts with no mayor and can found the office once it has its three chairs {mine}. Gemini and DeepSeek reviewed the first version of this section, and both showed how a Mayor would pass the chest to their own crew. The rules below are the second version.

- The mayoralty is founded at a town meeting, by a vote of the streets and a charter paid for by subscription. The office exists from the following Monday and stays until a later meeting repeals it.
- Everyone who subscribed goes on a founders' plaque in the square, in order of what they gave, and the Minutes record the date.
- The Mayor is elected by the streets on the first Sunday of an era and again on the fifth. Any street may nominate one resident. A term is four weeks, and you cannot serve two running.
- The Mayor posts the prize list. Each Monday the seed draws six feats and the Mayor picks three of them, with prizes from the chest of up to a tenth of its balance together {guess}: the most crates on Friday's train, the best-kept house on a street that has never won, the largest share of a Monday lot, the most wants filled for other crews. A feat counts only if it was begun after the list went up.
- The Mayor's own crew can win nothing from the list, and no crew can win more than one prize a week {theirs:DeepSeek}.
- The Mayor has one order a week. It is a public payment from the chest, up to a twentieth of the balance {guess}, toward something already on the town's docket: the train's short good, the scheme's last crates, feed for a crew that holds no line. It cannot go to the Mayor's crew, and it is entered in the Minutes with the reason given.
- The Mayor opens the Fair and has the casting vote when the streets tie on a by-law.
- The Mayor has no say over a hearing, a line, private property, the scheme or its lot.
- Half the streets can hand the chain back at any time by downing tools on the Mayor, and the office then stands empty until the next election.
- A Mayor keeps a lamp outside their door after the term ends, and the chain is listed on their mantelpiece with its dates.

The prize list lets a resident set goals for the rest of the town with the chest's credits behind them. DeepSeek judged the first version a job with a picklist and no decision in it, and Gemini called it a chore with a hat. The order is the answer to both: once a week the Mayor decides in public which of the town's problems the chest will help with, and has to give a reason.

The risk is the one that cut the chairs from seven to three: a standing office that a large crew can farm. In the first version a Mayor could tell their crew the feat on voice before posting it, and four weeks of that moved four tenths of the chest. The draw by the seed, the rule that a feat must start after the list, and the bar on the Mayor's own crew are aimed at that. A Mayor can still favour an allied crew, and the Minutes are the only check on it.

The prototype's Mayor is a smaller office than this {changed}. The charter, the founders' plaque, the vote by streets, the four-week term and the bar on two terms running are built, and the chair opens only once twelve lamps are lit. Only the ballots cast count, and an election with no candidate is held over to the next meeting. The prize list has no feats on it. It is three benefits drawn from six, of which the Mayor picks one for the term: 2 cr from the chest for every crate placed on the wall, 3 cr a crate added to a full train, lamps that see a spot farther, cheaper charted halls, bonds at twelve in the hundred, or a tenth on every dividend. If the person is Mayor and names none in two days, the lot draws one under its own name. Having no winner sidesteps the farming this section worries about, and also drops the point of the office, which was a resident setting goals for other residents. I count the feats as unbuilt, not as replaced.

The weekly order is now built {changed}. Once a week the Mayor may spend up to a twentieth of the chest on one of the things the town's docket shows: so much a crate for the good the scheme under scaffold waits on, so much a crate on top of the train's pay for the Friday train's shortest good, or plate bought at the gate for a crew that holds no line. The Mayor picks one, its reason is printed, and both go in the Minutes. Nothing from it is paid to the Mayor's own crew. The handing back of the chain is not built.

## The by-law

At the end of an era's first week the town adopts one by-law from three the seed draws, and it holds until the Audit. Each street has one vote, decided by its own members, so a crew of forty and a crew of four count the same. A by-law applies town-wide, leaves private property untouched, and changes a rule of the town's own competition: when the week's shares are counted, whether the weighbridge posts each crew's haul, whether a slice of every pool goes to the chest, whether the Clerk can choose for the same trade twice running. The by-law is now in the prototype {changed}. In the first week of each era the seed draws three of six drafts. Residents vote as they look in, each street casts its one vote for the draft most of its members chose, and the vote closes at Sunday 22.00 of that week. On a tie between streets the Mayor's vote decides if the Mayor voted for one of the tied drafts, and otherwise no by-law is adopted that era and the town's rules stand as they were {changed}. The first draft drawn used to stand, which in a town of six let a one-to-one tie adopt a by-law. The six were chosen by the town's builder: a quarter of the builders strike the Clerk's choice where a third did; a twentieth of a full train's pay goes to the chest; the Clerk may not name a scheme on the terrace just built on while the draw holds one elsewhere; a dividend goes only to holders who placed on the wall in the last two weeks; the Treasurer commissions no more than six crates a week and buys no town works; and each street's load is posted with the train when it leaves.

## The week

| Day | Event | What you might do |
|---|---|---|
| Sunday | The new Clerk names the scheme and its lot. Chairs change hands. | Check the bill and place footings. |
| Monday | The export order is posted. | Split your crates between the train and the wall. |
| Tuesday | Down tools closes at the last whistle. | Refuse the scheme or accept it. |
| Wednesday | The survey gives exact numbers for the frame and fit-out. | Send a machine for the short goods. |
| Thursday | The catalogue for Saturday's sale is posted. | Consign an article or leave a bid. |
| Friday | The train leaves at the last whistle. | Load, or watch the manifest. |
| Saturday | The sale at the first whistle, the raising at the second, the bout at the third. | Attend one. |

The sale is three lots: the week's sweepings from the Offices' Lost Property, and articles residents have consigned. Bidding is open for ninety seconds at the whistle, and bids can be left in advance. The raising needs hands: the building goes up at the whistle if enough of its builders pressed Attend in the previous eight hours, and each of them picks one detail, such as the door, the clock face or the weathervane. If too few attend, the raising slips to the next whistle. The bout is the town's exhibition fight, chosen by the Marshal, with no wear and no stakes.

Of this week the prototype has Monday's scaffold, recut and dividends, the export order, the bond issue when the Treasurer next looks in, held shares to Thursday 22.00 and the release at Friday 06.00, down tools until the scaffold goes up, Friday's train, the by-law vote in an era's first week, and a meeting at 14.00 on the last Sunday of each fortnight. A meeting now has an agenda and a minute {new}. Before it, the agenda lists the charter on the table with what has been subscribed and by how many, which chairs will change hands and on what count, and what passes if nothing changes. After it, the Clerk's book keeps one line for each item of business. I asked for neither in this part and both were needed, because a meeting that happened at a whistle with nothing posted beforehand gave a resident no reason to do anything about it. Wednesday's survey, Thursday's catalogue and all three of Saturday's events are unbuilt. A bout on the town ground is fought whenever a slip for one is accepted. A scheme tops out when its last crate is placed, with no raising to attend, so the one town event that asked residents to be present together has not been tried in any form.

## Houses

Each resident has a house on their crew's street. In the prototype a street is four houses and a crew is the residents of one street, six streets in all, and a house nobody occupies stands empty with a board that says TO LET ([Neighbours](#neighbours)). A house is the one place in the game that is yours alone and that the Audit leaves untouched, so it is where an era's work ends up on show. This is a first draft of the section {mine}.

| Part of the house | Holds | Seen by |
|---|---|---|
| The front | A door, a step, a number plate, a lamp, a window box. Your trades and titles are painted on the door frame. | Anyone walking the street |
| The front room | Furniture and fittings brought out of the Offices or bought at Saturday's sale | Anyone who knocks |
| The mantelpiece | Kill plates, stars from the wall, a machine's certificate, framed memos from the watchman | Anyone who knocks |
| The locker | Your kit for the Deep, twenty-four pieces | You |
| The shed | A retired keeper, standing where it can be seen from the street | Anyone walking the street |

Every article keeps its docket. A desk lamp on your sideboard reads "Accounts, first floor. Brought out on Shift 88 with mara, past the watchman on his second round," and a kill plate reads the hearing it came from. The game writes these lines from the log when the article first leaves the factory, and they stay with it through any sale. A front room is then a record of what you did and with whom, and a visitor has something to read.

- You name your own house, street and machines, moderated by a report button.
- You arrange a room by placing each piece on a plan of it. There is no score for arrangement.
- An article on show can carry a ticket saying you would part with it. A visitor who wants it leaves a bid, and it goes into Saturday's sale with that bid as its reserve.
- Next-door neighbours on a street share a party wall with a shelf in it. Anything left on the shelf is the neighbour's to take, which is how members of a crew hand each other furniture.
- A house starts with a front room. A back kitchen, an attic and a shed are each bought once with goods and credits {guess}, and they are among the few lasting uses for credits (see [Trade](#trade)).
- A registered piece of kit goes back to the Company at the Audit and leaves a brass plate on your mantelpiece with its name and the era you held it.
- At the Fair the town votes for the best-kept street, one vote a resident and none for your own.

Houses change no rule anywhere else. They carry no bonus to charge, to a machine or to a descent, and that is deliberate, because a house that helped you fight would have to be balanced and would stop being a matter of taste.

The prototype broke that rule for a while, and the rule stands {changed}. It first built three rooms: a back kitchen for 600 cr, 6 coolant and 4 plate, an attic for 800 cr, 8 plate and 6 windings, and a shed for 600 cr, 4 tool steel and 4 plate. It now builds five, built in kind from several hands {changed}:

| Room | Crates | Holds | Credits (was) |
|---|---|---|---|
| Front door and step | 2 grit, 4 plate | 3 | 110 cr (320) |
| Back kitchen | 2 coolant, 2 cells, 2 windings | 3 | 250 cr (760) |
| Attic | 4 plate, 2 windings, 2 tool steel | 4 | 330 cr (1,000) |
| Shed | 4 tool steel, 2 cells, 2 grit | 4 | 250 cr (760) |
| Glasshouse | 4 lenses, 2 coolant, 2 plate | 4 | 290 cr (880) |

The front door and the glasshouse are new, the door as a first thing to want in a first week and the glasshouse as a use for lenses, and both show from the street. For one round each room asked one hold of one good and the credits in brackets, because a hold carried home is a box with no wage, and off the crew's dock a sale forgone as well. That made a room a purse to fill. Each now asks three or four holds of two or three goods and about a third of those credits. At most one of its goods is grit or coolant, which the gate sells for a hold home, and no two rooms share two goods. The others come off a dock, the crew's own or a Company dock at the call, on a want posted for a hold carried home, or from a neighbour who holds them, and a pinned room's YOURS row lays out each way with what it costs (see [Trade](#trade) and [Goals and rewards](#goals)). In the pin check each of the 21 wants pinned over three seeds asked a good off a dock the resident's crew did not hold {model}. As first built, the kitchen added 6 to your charge bank, and the Baths on the wall filled the bank each Monday of anyone who placed a crate the week before. Charge is the one thing every resident has the same amount of, and a resident with a kitchen, or a town with Baths, would have had more of it than one without (see [Goals and rewards](#goals)). Both have come out, and no room and no scheme now adds charge.

What the two give instead comes from this part. The kitchen is a second room of the kind the front room is, a place to stand what you brought out where anyone who knocks can see it, with a range and a dresser in it. The Baths stay one of the ten schemes that earn weekly takings, 20 cr, of which three quarters is paid to their shareholders each Monday. Their effect is the roll {mine}: each Monday the week's crates on the wall are read at the Baths by name, which has nothing in it to balance.

The attic adds 20 crates to your store. That is room and not charge, so the equal-charge rule does not reach it, but it is still a house changing a rule elsewhere and by the paragraph above it should go as well. I have left it for you to say. The shed stands your machine at its door where the street can see it, which is what this section meant a shed for.

Of the rest of the house the prototype now has a mantelpiece and a street {new}. The mantelpiece lists each article carried home with where it came from and the shift it arrived, beside stars from the wall, a Mayor's chain, founders' cards, a plate cast by a neighbour and the way bills of the first and best-paid holds carried. Every article on it is kept through the Audit, and the Offices' hatch buys none of them. The street is drawn as an elevation with your house among your neighbours', and a fitted room shows on it. Arranging a room, tickets on articles, the party-wall shelf, a visitor who knocks and the best-kept street are unbuilt, and so the question this section ends on is as open as it was.

The risk is a row of furnished rooms that nobody opens. Dockets give a reason to look, tickets on articles give a reason to browse, and the Shift Report can name one house a week. Whether that is enough depends on the town having more than one crew, and it cannot be tested with three people, who are one street.

## The bench and the tip

A bench stands in the square. After a hearing, the winner can carve one line on it from a short stock list, with the fight's reference underneath. Only the loser can carve a reply beneath it, and both inscriptions remain. {theirs:DeepSeek}

The tip at the edge of town holds what the pit destroyed during the era, with the name plates of the machines that went down.

The tip is not built, and the bench only in part. The bench in the square is one of the town works a Treasurer may buy from the chest, and once it stands every hearing won is carved on it with the fight. There is no stock line for the winner to choose and no reply for the loser. The other near thing is the Memorial, a scheme on the wall and a charter: once both exist, every machine wrecked in a hearing is cut into it with the fight.

## What credits buy in the town

This section is new {new}. The prototype first multiplied every price by ten, after a greedy first week by a scripted tester earned about 19,400 cr against about 1,500 cr of things to buy {model}. [The visit](#visit) then went the other way on pay: a machine does one posting a shift, a hold is 2 crates, the Company pays about 45 cr a shift, and what the Company or the chest pays out falls to a tenth while what a resident pays stands. A keen first week earned 1,259 to 1,342 cr in the economy check, and since a box left open is worked at the call it earns 1,120 to 1,194 cr {model} {changed}. In the town the prices are:

| Bought | Price | Lasts |
|---|---|---|
| A subscription to a charter | Toward a fee planned at 2,400 cr (the Clerk, the memorial), 3,200 cr (the Treasurer, the Marshal), 4,000 cr (the school, the relief) or 4,800 cr (the mayoralty), cut to the lamps lit: 300 cr for the Clerk in a town of three, 1,200 cr in a town of 12. Two shares a week from one resident and never more than a third of the fee. The Clock Tower takes a tenth off. | The founding stands through the Audit, with your name on its plaque |
| A room | 110 to 330 cr and three or four holds of two or three goods {changed} | Through the Audit |
| A bond in the Treasurer's issue | Units of 500 cr | Repaid with a tenth when its scheme stands |
| A crate's worth of height on the monument's list, open all era | 40 cr, or 960 cr a course | For good, under your name |
| A course of the monument laid in kind by one resident | 4 windings, 2 lenses, 2 grit and 320 cr {changed} | For good, under your name |
| At the Stores hatch, open while the conveyor runs to the gate | Brass only: a winder's check 1 brass, a Stores lamp 4, three fusees 2 | Until used, or kept as kit |

A charter may be subscribed in crates as well as credits, and whatever a list raises over its fee stays in the chest. A resident starts an era with 100 cr. The hatch takes no credits, so the road the red team found from credits to brass through it is shut. Against a wage of about 1,000 cr a week a room was a third of a week's work to a week's, which is near what [the visit](#visit) aimed for. In week 3, in a town of six, a resident holding 2,000 cr was offered six things from 356 cr to 1,116 cr, more than the purse covers together {model}. Both figures are from before rooms were built in kind {changed}. A room's credits are now a few days' wage and its holds are the harder part: a resident who follows the pin over weeks 5 to 7 at 24 people fitted every room in about two weeks, with 0 to 3 boxes off the crew's own dock, 3 or 4 from the gate and 19 to 23 wants posted for holds home, of which neighbours carried 8 to 10 {model}. Against an open box's wage of about 850 cr a week the bills are cheap, and I have left them so for now. A room, a share at the wall or the train, a charter and a course of the monument can each be pinned, and then has a row on every day sheet. None of these prices has been played by a person.

## Week eight

In the last week the Audit is approaching and all goods inside the gates are about to revert to the Company, so no ordinary scheme runs. The town builds one course of its monument (a clock tower, a viaduct or a winter garden, chosen in the town's first era), and the monument course has no fixed size: every crate placed that week adds to its height. Its plaque lists everyone who placed. Other towns can see how high it went.

At the last whistle the town holds its winding-up. Each resident can put one possession into the destructor (a chart, a plate, a memo), and its name is read into the Minutes. The champion's bout follows, then the Audit, then the town's picture is taken for the Museum. {theirs:DeepSeek}

Moving the monument into week eight turns goods that are about to be confiscated into the era's largest build.

When I first corrected this part none of week eight was in the prototype. Some of it now is {changed}. From Monday of week 7, when the Company's units come up from the gate (see the [Atlas](#atlas)), schemes stop where they stand and the monument course opens to the last whistle. Any crate of any good adds to it at 24 crates to a course. It pays no shares, every hand goes on its plaque, and whoever closes a course is entered in the Register. What is left in a store at the gates goes back to the Company and what is in the monument stays, which is the exchange this section was written for. The course runs for the fortnight and not for week eight alone, because the prototype stops its schemes when the march starts, and the Despatch Office posts no export order for a train that would leave in it. Once the last of the nineteen schemes stands, the monument is open in every week.

[The visit](#visit) added the monument's list, which is open all era {changed}. It takes credits at 40 cr for a crate's worth of height, 960 cr a course, under the giver's name. A crate carried to the monument is worth less than that, so the list is the dearer way and a posting the better one, and a purse the Audit would cancel has a use at any time in the era. Nothing sweeps a purse into it at the Audit, and the gate sells no crates for the monument. Understudies with credits to spare put some on the list in the Audit's fortnight.

A resident may also lay a whole course in kind, at any time in the era as the list allows {changed}: 4 windings, 2 lenses and 2 grit from their store and 320 cr, a third of the course's price on the list, and the monument rises a course under that one name. A course pinned is met only by laying it this way. A course closed by others on the list meets nobody's pin {mine}.

The winding-up, the destructor and the champion's bout are not built. The town's picture is taken at the last whistle, and it is the Audit that takes it: the lines held, the wall, the chairs, the era's firsts and every resident by name with their best deed, kept for the two eras after. The train still runs in the last fortnight. No scripted tester has played these two weeks, and I do not yet know how many crates a town puts into a course when its schemes have stopped.

## Town sizes

| Size | What applies |
|---|---|
| Three residents | One street, schemes scaled to three haulers, bonds between residents, a small train order, and the Clerk's chair only. The by-law and boundary works start when a second street exists. Empty lots stay vacant. |
| About thirty, in eight streets | The rules as written above. |
| Over about sixty | The town divides into wards of six to eight streets, each with its own scheme, wall and Clerk. The train, the by-law, the monument and the Marshal remain town-wide. |

The prototype has four sizes, set by `?people=3`, `6`, `12` or `24`: six streets of four houses, one person, and understudies in the other occupied houses, who act only when they look in and then under a person's rules ([Neighbours](#neighbours)). The rest stand TO LET. Jobs are cut to the hands and lamps of whatever size is in play, so one set of rules serves all four. Figures in this part that do not name a size are for the town of 24.

## Changes from the first draft

| Item | Change | Reason |
|---|---|---|
| Thanks split by a square root, with a 5% threshold | Replaced by shares and bonds | Residents could not see how their share was calculated. Bonds are visible on the plan. |
| Seven chairs | Three | Six were awarded on counts that could be farmed. |
| A weekly by-law vote | One by-law per era | Seven days was too short for a rule change to alter play. |
| The Map room | Cut | Crews will not trade ongoing income for a seat, and its contents expired at each Audit. |
| Weekly drives | Cut | A temporary double reward for one good adds no decision. |
| Market-day stalls | Replaced by Saturday's sale | Fixed-price stalls allow transfers between second accounts. |
| Joins between buildings | Kept only as boundary works | Letting the Clerk pick both the building and its join removed any negotiation. |
| Workshop, sports day, apprentices, relief between towns | Moved to the Atlas | Deferred until the wall is proven. |

## Minimum town test

Build one crew-sized scheme on a single wall with named crates, bonds between residents, a raising where each builder picks one detail, a plaque, and a house with a mantelpiece. Leave out chairs, the train and the chest. The test is whether giving up crates that could have been machine parts feels worthwhile.
