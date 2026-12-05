# The town

:::lede
The town sits outside the gates and carries over between eras. Its week is built around two activities: placing crates on a shared building, and furnishing your own house. Town actions cost no charge, and town property cannot be taken or damaged.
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

The prototype draws the whole wall in advance {new}. It is three terraces of 24 bays, and nineteen schemes are each allotted their bays on it, from the Tram Shed at six bays to the Memorial at two. A bay is four slots in each of the three rows, so schemes run from 24 crates to 72. Each standing scheme does one thing for the town, stated on its bill before anyone places: the Rope Walk starts the cage two levels lower, the Winding House opens the first floor of the Offices, the Fire Station puts out a fire at a line before it spreads, the Weighbridge raises what a full train pays. Ten of them also earn weekly takings of 40 to 360 cr, and three quarters of that is paid each Monday to the scheme's shareholders in proportion to shares. The book had shares earning a chair and nothing else, so a dividend is new, and it is one of the few places a resident's credits come from the town.

Slot count is the bottleneck. A scheme is sized to fill in about a week, so once the plate slots are taken, spare plate has no town use until Sunday. That drives early placement without timers or early-bird bonuses.

In a model with scripted residents of five habits {model}, residents who held crates back to take the last slot placed a fifth as many as the rest, because the slots had filled. Residents who built alongside other streets earned about 16% more shares per crate than residents who kept to their own street's section, and took the Clerk's chair four times in five when a town was split evenly between the two habits. About two thirds of adjacent crates belonged to different streets. Blocking the current leader from forming bonds had no measurable effect.

A scheme's size is fixed on Sunday at about a tenth of what the town's machines hauled out through the gate the previous week {guess}. The footings are listed exactly. The frame and fit-out are listed as a range and a pair of goods until the survey on Wednesday gives exact numbers. The prototype does neither {changed}: a scheme's size is its width on the plan, every row is listed exactly from the start, and only the fit-out row changes length, with the dampers and the Gas Holder. There is no survey.

Left to itself in the morning's headless simulation, the town of 24 topped out nine schemes by week 8 and finished the wall in its second era {model}. A wall that is done in two eras leaves a persistent town with nothing to build in its third, and it was done without the resident placing a crate. Two changes were made to answer that {changed}. A scheme now goes up once a week, on Monday at 06.00, and not the moment the last one tops out. And the two goods the region does not make, lenses and tool steel, reach a simulated resident at about one crate in 22 shifts, or one in 6 if their crew holds a line that makes them, and the frame or fit-out of most schemes waits on one of the two.

In the town's check as I ran it, four unattended towns had topped out 4 to 6 of the nineteen schemes at the end of their first era, 8 to 11 at the end of the second and 12 to 16 at the end of the third {model}. With a scripted resident placing three crates a day the counts were 7, then 13 to 15, then all nineteen. So the wall is finished in the third era if the resident helps and is not finished without them, which is nearer to what a crate on the wall was meant to be worth. The code's own note says an unattended town takes about three eras, and the check that asserts it failed on three seeds of four when I ran it, so the figure was still being tuned. A monument opens when the last scheme stands (see Week eight).

## Streets

Each crew has a street with a smaller wall of its own for a sign, a bench, a lamp standard or a shelter for a retired keeper. Only that crew places on it, and it earns no shares.

Boundary works are the exception. A footbridge, an arch or a shared pump stands on the line between two streets and takes half its crates from each crew. If one side does not pay by the end of the era, the boundary is drawn plain. A finished boundary work stays on the town map.

Neither is in the prototype. Its five streets are colours on the one wall, and the Footbridge is an ordinary scheme whose effect is that a bond on later schemes earns two shares each.

## The goods train

Each Monday the Company's Despatch Office posts an export order: a number of wagons in three goods, leaving at Friday's last whistle. One of the three is usually a good the region does not produce.

- Any resident can load crates at the sidings until the train leaves. The manifest shows what each street has loaded.
- If the order is full at the whistle, every loader is paid one and a half times the gate price per crate. This is the main route by which new money enters a town.
- If the order is short, the train leaves and loaded crates are paid at four fifths.
- The order is sized at about 15 crates of each good for every resident {model}.

The first figures were 1.3 times and twice the size. In the trade model that train filled in none of 48 weeks, because carrying the same crate to a line's feed bin paid more. At one and a half times and the smaller size it filled in nearly every week in towns of five or more (see [Trade](#trade)).

The prototype changed both figures once trade's schedule was running beside it {changed}. A full train pays one and a quarter times the best bin on that week's schedule for the good, so that a crate is worth more on a full train than anywhere inside the gates, and the multiple of the gate price is used only when no schedule is posted. The order is 26 to 40 crates of each of three goods for a town of 24, about a tenth of the figure above, because 23 simulated residents who also build and feed lines do not carry 360 crates of a good to the sidings in a week. A tenth of a full train's value is added to the town's chest by the Despatch Office {new}, which is how the chest fills before the town has a Treasurer. A second, smaller order leaves on Tuesdays when the pumps are on the levels.

Loading early is a bet on the rest of the town filling the order, and a crew that holds the one scarce good can delay everyone until Friday. The train is the town's joint target for crews that fight each other inside the gates.

## Chairs

| Chair | Holder | Decision |
|---|---|---|
| Clerk of Works | Most shares in the scheme just raised | The next scheme, from three the seed draws, and its lot |
| Treasurer | Most crates loaded onto the last train that left full | What the chest commissions this week, up to half its balance |
| Marshal | Changes each era; in the first, most hearings won as the less-fancied side | Saturday's bout |

A new town has no chairs. It founds them at its first three fortnightly meetings, Clerk, then Treasurer, then Marshal, and they stand in every era after that (see [Goals and rewards](#goals)). Until the Clerk exists the scheme is drawn by lot from the seed's three, and until the Treasurer exists the chest only fills.

You can hold one chair at a time and cannot hold the same chair in consecutive weeks. The first draft had seven chairs; the other four are now titles on a house and carry no authority.

The prototype's chairs differ in three ways {changed}. The Clerk's chair now follows the table: when a scheme tops out it passes to that scheme's largest shareholder, the sitting Clerk and anyone in another chair excepted, and the new Clerk names the next scheme from three the seed draws {new}. A simulated Clerk names the scheme whose goods their own street brings in. This is the prototype's second rule for the chair. In the morning's tests the Clerk changed at the fortnightly meeting on a count of shares, which cut the chair loose from the building that earned it. The other two chairs are still held for a fortnight, from one meeting to the next, and go to whoever led the fortnight's count: crates on full trains for the Treasurer, hearings won for the Marshal. The Treasurer's commission is up to twelve crates a week bought at the gate price and placed on the scheme in the town's name, and the Treasurer also opens a bond issue each Monday: residents lend the chest up to 4,000 cr between them in units of 500 cr and are repaid with a tenth on top two weeks later, or a week late if the chest is short. That is a loan and has nothing to do with a bond between crates, and one of the two needs another name. The Marshal has no Saturday bout to choose, because the bout is not built. The Marshal posts 400 cr from the chest each Monday as a bounty on a stray denned at the lines, which ties the chair to [Knock-on effects](#knockon) and gives the chest a use every resident can see.

A Clerk's choice can be refused. Until Tuesday's last whistle, any resident who placed a crate the previous week can down tools, which shows on the plan as an empty scaffold under their name. If a third of them do, the Clerk chooses again from the two remaining schemes. Residents could always boycott a scheme by withholding crates; down tools puts that refusal on the plan and ends it on Tuesday.

Down tools was fitted to the prototype after the morning's tests {new}. The scheme the Clerk names does not go up until the following Monday at 06.00. Until then every resident who placed a crate on the scheme just topped out, the Clerk excepted, may down tools. A third of them, and never fewer than two, strike the choice. The Clerk then names another from the two left, and that second choice stands. A scheme drawn by lot cannot be struck. The simulated residents do down tools. No scripted tester has, and the deadline is Monday's first whistle where the book says Tuesday's last.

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

The prototype's Mayor is a smaller office than this {changed}. The charter, the founders' plaque, the vote by streets, the four-week term and the bar on two terms running are built. The prize list has no feats on it. It is six benefits to the whole town, of which the Mayor picks one: 20 cr from the chest for every crate placed on the wall, 30 cr a crate added to a full train, lamps that see a spot farther, cheaper charted halls, bonds at twelve in the hundred, or a tenth on every dividend. There is no weekly order, no bar on the Mayor's crew because nothing is awarded to a crew, and no handing back of the chain. It was the quickest thing to build that let a Mayor decide something, and it sidesteps the farming this section worries about by having no winner. It also drops the point of the office, which was a resident setting goals for other residents. I count the feats and the order as unbuilt, not as replaced.

## The by-law

At the end of an era's first week the town adopts one by-law from three the seed draws, and it holds until the Audit. Each street has one vote, decided by its own members, so a crew of forty and a crew of four count the same. A by-law applies town-wide, leaves private property untouched, and changes a rule of the town's own competition: when the week's shares are counted, whether the weighbridge posts each crew's haul, whether a slice of every pool goes to the chest, whether the Clerk can choose for the same trade twice running. The by-law is not in the prototype. Its data has a place for one, and the down-tools rule already reads a single by-law, under which a quarter of the builders strike the Clerk's choice where a third did. Nothing adopts a by-law yet.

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

Of this week the prototype has Monday's scaffold, order, dividends and bond issue, down tools until the scaffold goes up, Friday's train, and a meeting at 14.00 on the last Sunday of each fortnight. A meeting now has an agenda and a minute {new}. Before it, the agenda lists the charter on the table with what has been subscribed and by how many, which chairs will change hands and on what count, and what passes if nothing changes. After it, the Clerk's book keeps one line for each item of business. I asked for neither in this part and both were needed, because a meeting that happened at a whistle with nothing posted beforehand gave a resident no reason to do anything about it. Wednesday's survey, Thursday's catalogue and all three of Saturday's events are unbuilt. A scheme tops out when its last crate is placed, with no raising to attend, so the one town event that asked residents to be present together has not been tried in any form.

## Houses

Each resident has a house on their crew's street. It is the one place in the game that is yours alone and that the Audit leaves untouched, so it is where an era's work ends up on show. This is a first draft of the section {mine}.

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

The prototype breaks that rule, and the rule stands {changed}. It builds three rooms: a back kitchen for 600 cr, 6 coolant and 4 plate, an attic for 800 cr, 8 plate and 6 windings, and a shed for 600 cr, 4 tool steel and 4 plate. As built, the kitchen adds 6 to your charge bank, and the Baths on the wall fill the bank each Monday of anyone who placed a crate the week before. Both are to come out. Charge is the one thing every resident has the same amount of, and a resident with a kitchen, or a town with Baths, would have more of it than one without (see [Goals and rewards](#goals)). This is not yet in the prototype: when I last read its rules the kitchen still added 6 and the Baths still filled the bank.

What the two give instead comes from this part. The kitchen is a second room of the kind the front room is, a place to stand what you brought out where anyone who knocks can see it, with a range in it. The Baths stay one of the ten schemes that earn weekly takings, 200 cr, of which three quarters is paid to their shareholders each Monday. That leaves the Baths with a dividend and no effect of their own, and what the effect should be is open {mine}. My candidate is the roll: the week's crates on the wall are read at the Baths by name, which has nothing in it to balance.

The attic adds 20 crates to your store. That is room and not charge, so the equal-charge rule does not reach it, but it is still a house changing a rule elsewhere and by the paragraph above it should go as well. I have left it for you to say. The shed stands your machine at its door where the street can see it, which is what this section meant a shed for.

Of the rest of the house the prototype now has a mantelpiece and a street {new}. The mantelpiece lists each article carried home with where it came from and the shift it arrived, beside stars from the wall, a Mayor's chain, founders' cards and plates. The street is drawn as an elevation with your house among your neighbours', and a fitted room shows on it. Arranging a room, tickets on articles, the party-wall shelf, a visitor who knocks and the best-kept street are unbuilt, and so the question this section ends on is as open as it was.

The risk is a row of furnished rooms that nobody opens. Dockets give a reason to look, tickets on articles give a reason to browse, and the Shift Report can name one house a week. Whether that is enough depends on the town having more than one crew, and it cannot be tested with three people.

## The bench and the tip

A bench stands in the square. After a hearing, the winner can carve one line on it from a short stock list, with the fight's reference underneath. Only the loser can carve a reply beneath it, and both inscriptions remain. {theirs:DeepSeek}

The tip at the edge of town holds what the pit destroyed during the era, with the name plates of the machines that went down.

Neither is built. The prototype's nearest thing is the Memorial, a scheme on the wall and a charter: once both exist, every machine wrecked in a hearing is cut into it with the fight.

## What credits buy in the town

This section is new {new}. The prototype multiplied every price by ten this morning, after a greedy first week by a scripted tester earned about 19,400 cr against about 1,500 cr of things to buy {model}. The new prices have not been played. In the town they are:

| Bought | Price | Lasts |
|---|---|---|
| A subscription to a charter | What you choose, toward a fee of 2,400 cr (the Clerk, the memorial), 3,200 cr (the Treasurer, the Marshal), 4,000 cr (the school, the relief) or 4,800 cr (the mayoralty). The Clock Tower takes a tenth off. | The founding stands through the Audit, with your name on its plaque |
| A room | 600 to 800 cr and 8 to 14 crates | Through the Audit |
| A bond in the Treasurer's issue | Units of 500 cr | Repaid with a tenth in two weeks |
| At the Stores hatch, open while the conveyor runs to the gate | A winder's check 300 cr, a Stores lamp 1,100 cr, three fusees 450 cr | Until used, or kept as kit |

A charter may be subscribed in crates as well as credits, and whatever a list raises over its fee stays in the chest. A resident starts an era with 600 cr. On these prices the one large thing to save for is still a charter, and a town can raise only seven of them.

## Week eight

In the last week the Audit is approaching and all goods inside the gates are about to revert to the Company, so no ordinary scheme runs. The town builds one course of its monument (a clock tower, a viaduct or a winter garden, chosen in the town's first era), and the monument course has no fixed size: every crate placed that week adds to its height. Its plaque lists everyone who placed. Other towns can see how high it went.

At the last whistle the town holds its winding-up. Each resident can put one possession into the destructor (a chart, a plate, a memo), and its name is read into the Minutes. The champion's bout follows, then the Audit, then the town's picture is taken for the Museum. {theirs:DeepSeek}

Moving the monument into week eight turns goods that are about to be confiscated into the era's largest build.

When I first corrected this part none of week eight was in the prototype. Some of it now is {changed}. From Monday of week 7, when the Company's units come up from the gate (see the [Atlas](#atlas)), schemes stop where they stand and the monument course opens to the last whistle. Any crate of any good adds to it at 24 crates to a course. It pays no shares, every hand goes on its plaque, and whoever closes a course is entered in the Register. What is left in a store at the gates goes back to the Company and what is in the monument stays, which is the exchange this section was written for. The course runs for the fortnight and not for week eight alone, because the prototype stops its schemes when the march starts. Once the last of the nineteen schemes stands, the monument is open in every week.

The winding-up, the destructor and the champion's bout are not built. The town's picture is taken at the last whistle, and it is the Audit that takes it: the lines held, the wall, the chairs, the era's firsts and every resident by name with their best deed, kept for the two eras after. The train still runs in the last fortnight. No scripted tester has played these two weeks, and I do not yet know how many crates a town puts into a course when its schemes have stopped.

## Town sizes

| Size | What applies |
|---|---|
| Three residents | One street, schemes scaled to three haulers, bonds between residents, a small train order, and the Clerk's chair only. The by-law and boundary works start when a second street exists. Empty lots stay vacant. |
| About thirty, in eight streets | The rules as written above. |
| Over about sixty | The town divides into wards of six to eight streets, each with its own scheme, wall and Clerk. The train, the by-law, the monument and the Marshal remain town-wide. |

The prototype is one size only: 24 residents in five streets, of whom one is a person and 23 are simulated by habit. Every figure from it in this part is for that town.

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
