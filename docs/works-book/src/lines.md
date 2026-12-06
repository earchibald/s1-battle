# Lines and hearings

:::lede
The arena's rules are untouched here. This part changes what surrounds a fight, and its main change is hearing days, which replace the concept's rules for absent crews. It also gives a crew with no rivals the Company to fight. It used to describe runs on the working floors as well, and the prototype has since dropped runs for the day sheet of [the visit](#visit), so that section now says only what replaced them.

The prototype built the claims, the weekly hearings and the Company's answers, and later the same day the bench and the Audit's fortnight at the lines. Where it changed a rule or settled a number the text below says so, tagged {changed} or {new}. Its figures come from headless simulation, so they are tagged {model}. The bench and the Audit are covered by check scripts that assert the rules hold. The second sitting of the [Play report](#playreport) worked at the bench, and nobody but a script has been through the Audit.
:::

## Company-held lines

At the first whistle of an era every production line is held by a Company gang: one or more Company units of that line's class, guarding it on standing orders. You take a line by beating the gang's unit on that line's floor.

That gives a crew of three fights in its first hour, with no need for rival crews or simulated neighbours. Each line carries a class plate that shows the gang's strength before you file (see [Opponents](#opponents)). Gangs get stronger with distance from your yard, so distance sets the difficulty and you can see in advance which lines are beyond you.

I wrote that a Company line could be claimed at any whistle. The prototype gives every line a weekly hearing from the first day, Company lines included, and a claim is filed for the line's next hearing {changed}. One rule for every line was simpler to build and to explain, and it gives the Tote three shifts in which to price the fight. A claim costs 12 charge and the Company's transfer fee of 300 cr, paid from the filer's own purse, and both come back if the claim falls void because the claimant's crew took the line first {new}. A crew that holds no line files one claim a week free of the fee, though the filer still spends the charge, which is the first reader's rule that [Neighbours](#neighbours) and [the visit](#visit) both kept {new}. Without it a newcomer starting on 100 cr could not file in the first week at all, and the Induction card's claim row refunds whatever fee was paid. Each claimant fights the holder in its own duel, and the line goes to the crew that won fastest. I rejected putting all the claimants on one floor, for reasons measured under Format of a hearing below.

A hearing once took up to four claims from anyone. The prototype now files under the rules of [Neighbours](#neighbours) {changed}: one claim a crew at a hearing and none on a line it holds; no crew files against a crew that holds fewer lines than it does; and a crew that lost a line to another crew may reply for it at the line's next hearing whatever the count. The Company's gangs file against anyone.

The prototype's town has 12 lines in four districts, with gangs graded A to H by distance from the yard. Over one simulated era in each of three towns, the scripted resident's machine won 19 of 25 hearings against Classes A to C and 19 of 54 against Class F and above {model}, so the plate does tell a resident which lines are beyond them.

## Hearing days

When your crew takes a line you choose its hearing day, which is one whistle of the week, for example Thursdays at 14.00. The rules are:

- Claims against the line can be filed at any time and are all heard on its hearing day. The line cannot change hands between hearing days.
- If no crew has filed when the docket closes, the Company files with a unit of the line's class, so every line you hold is defended once a week.
- You can change the keeper and edit its rules until the docket closes, ten minutes before the whistle. The challenger's entry is sealed until the bell. Past builds and rule trees stay public, so only the day's entries are hidden.
- You can adjourn a line's hearing by one week, once per era per line.

The prototype departs from that list in five places.

- The hearing hour is fixed for each line by the works. Choosing it, and the adjournment, are not built.
- The docket closes three shifts before the whistle, which is a day, and not ten minutes {changed}. The prototype's clock only moves at a whistle, and every fixture has to be posted three shifts ahead so that the Tote can open a market on it. All 402 fixtures in the yard's check were {model}.
- The Company does not file every week {changed}. It files against a crew-held line with a chance of 42% in the first week the line is held, rising 12 points a week to 85%, and its unit is one class stronger for each further week held. The roll is fixed by the seed, so a scouting report bought for one punch tape can state it {new}. A line held for a month is therefore harder to keep than one just taken, which the flat rule did not give.
- A claim is filed with the filer's own machine {changed}. The prototype first let a crew-mate file with your machine, and on one docket at week 4 mara had committed it four times, once at form 38%. [Neighbours](#neighbours) cut that, and the yard now follows it. The filer pays the charge and fee and their machine stands, and they may send one crew-mate a slip asking them to stand their machine in its place. The slip is open until the docket closes. If the mate presses Stand, their machine as then fitted is the entry at no cost to them, and if they do not, the filer's fights. A machine stands for one crew-mate's claim a week, and the Register names both: "filed by pim, fought by tab's DOORSTOP".
- A hearing takes its whistle's box on the day sheet {new}. A machine entered at a hearing, as claimant or as the keeper facing a claim, has that whistle's box on its owner's sheet, and whatever was posted there is struck off with a line on the Shift Report saying so. A machine is never entered at two hearings at one whistle. Keeping is by the owner's press too: a crew-mate may put their own machine in place of a line's keeper, and a keeper stood down leaves the line with no machine, so that a claim on it walks over until somebody puts one in.

The understudies that stand in for people in the prototype file only at a whistle they look in, under the same rules, from their own purses. At a look a keeper by habit files with a chance of four in ten and anyone else about one in eight, and only on a line where the better of their own machine and a free crew-mate's has a form of 45% or more. In an era with the person idle the yard's check counts 23 claims by understudies and 9 asks to stand in a town of 24, 7 and 3 in a town of 6, and at most one line passing between crews, with the person's machine entered at no fixture in any of them {model}.

A hearing fought with a flame lance on the floor leaves the line alight three times in ten {new}. A line alight makes half its output for two shifts, and after one shift the fire catches the next line along the district, once and no further. If the town has built the Fire Station the fire is out by the next whistle and does not spread. It gives the town's Fire Station something to do that a resident can see at the lines, and it gives a torch a cost the arena never charged it.

A stray that has come up from the Deep and denned beside a line is fought from the yard for 9 charge {new}. A win pays a tenth of its posted bounty, since what the Company pays out fell to a tenth under [the visit](#visit), and everything it has taken from the line, and a loss leaves it where it is (see [Knock-on effects](#knockon)). A stray dens only beside a line held by the crew of the resident who woke it, and if that crew holds none it goes back below after three shifts {changed}. A crew that had no part in waking it should not lose half a line's output to another crew's descent. This is not yet in the prototype, where a stray whose own crew holds no line dens after three shifts beside the nearest line any crew holds.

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
- That ladder has been replaced {changed}. The Company now reads each keeper's record and sends against it the unit, of any kind and within two classes of the day's, that the keeper would beat 75 times in 100, 95 in 100 while the town holds 3 lines or fewer and 60 in 100 while it holds 8 or more. The day's class starts at C and rises one every 12 whistles to H. A line the Audit took answers a claim at any whistle of the march, heard three whistles later, and not only at its weekly hearing. Under a fixed ladder the count at the gates hung on which machine kinds the keepers happened to have: a keeper whose kind its gang could not touch held at any class, one town held 8 that way, and others fell to 1. Matched to the keeper, every Audit hearing is a contest at a known figure, and a resident's machine, of another kind than the keeper, is often the better one against a unit chosen for the keeper.
- The Company works through the lines in an order of march set by the conveyor main: from the lines farthest from the yard if the conveyor runs to the lines, and from the nearest if it runs to the gate. A town can therefore choose, by its vote weeks earlier, which of its lines are tested first while the units are weakest.
- While the march is on, the town's crews are on one side. No crew files against another, claims standing against held lines are struck off with their charge and fee returned, and the gangs' weekly claims stand down. A line the Company holds can still be claimed.
- The holder's keeper stands for the line. A resident may stand their own machine for another crew's line in its place, for 9 charge, but only where its form against the Audit's unit is strictly higher than the keeper's {changed}. Where it is level the docket offers no stand and says the keeper "stands no worse", which replaced a line that read "Their keeper stands better, 32% to your 32%". On the crew's own line, a resident's machine put in against an Audit claim in place of a crew-mate's keeper stands for that one claim, and the keeper keeps the line after it {changed}. Keeping it for good was what the card first offered, and a machine that beat one unit could fold to the next. Without that test a stripped machine stood "for" a neighbour could lose them the line while they slept, which is the harm [Neighbours](#neighbours) names. The yard's docket offers the claim where the resident's machine would do most good, with both forms side by side. The entries are sealed a whistle before the claim is heard. The first resident to hold a line that way is entered in the Register with the name of the crew they stood for. I think this is the best thing the Audit added: it is the first rule in the game by which a strong builder is of use to a crew that is not their own.
- A line that is lost is held by the Audit's unit that took it, at that unit's class, for the rest of the era {changed}, and can be claimed back in the ordinary way. The docket offers that as an Audit job, "Take Line 7-B back for the town", led by the lines the Audit took. When the line went back to its plate-class gang a crew retook it easily, and with the unit holding it a crew's chance of retaking it fell from about 68 in 100 to about 38 {model}. The re-entry slip that once filed the crew's claim again is gone.
- At the gates every line returns to its Company gang, and the lines the town still held are entered in the Register with their crews.

In the era the check plays on seed 1961, the town went into the march holding 9 lines, the Company filed 43 claims in the fortnight, and the unattended town held 4 at the gates {model}. Over ten seeds the town went in with a mean of about 10 lines and held about 3 at the gates, and on one seed none {model}. A scripted resident following the Audit's card on seed 1961 went in with 9 and kept 1 at the gates, against 4 for the same town left alone, so the card does not yet keep more lines than leaving the town to itself {model}. The card had a job for that resident at 27 of the 42 march whistles on seed 1961, and at 36 and 33 on two others. On 1961 it was 19 until the free claim was built, because a crew that had lost every line had nothing to file with. Either way the crews lose most of what they took, which is the shape I wanted: the question at the gates is how much was kept and by whom. Under the retuned march {changed}, over ten towns of 24 each played twice with the Audit's fights drawn afresh, the town held 2 to 6 lines at the gates on every seed, 3.3 and 3.6 on average, and the count still moved in the last three whistles on 7 seeds of 10 {model}. A resident following the card kept 1.9 and 1.5 more lines on average, and as many or more on 9 of 10. The tenth, seed 2026, lost one by the rule and not the dice: the follower's saved lines kept the town at 6, in the harder band, for every crew. The harder band now starts at 8. After the rounds that followed, the same two draws held 17 of 20 in the band, and eight draws more held 75 of 80, each miss a different town, so the misses are dice and not a rule. The check now reads the band over ten draws of each of the ten towns: 92 of 100 held 2 to 6 at the gates, and a follower kept as many lines as the town alone or more in 93, 2.1 more on average {model} {changed}. A line taken back in the last three days and held to the gates stands twice in the town's picture, which is put up over the screen at the gates. The check asserts that every claim due is heard, that none is carried over the gates, and that the march is over in the new era. Nobody has stood a machine for a neighbour except a script.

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
- A trial is against a Company unit of any class and kind, against another crew's keeper as it last stood, or against a pattern a neighbour has given you {new}. A pattern is a copy of their machine and rule card as they stood when it was cut, given on the slip "Cut me your card" or for a punch tape at the ticket office. It is listed on the bench to read, to spar with or to run fifty trials against, and it is never fielded: no hearing, claim or stand takes it ([Neighbours](#neighbours)).
- Fitting a changed sheet costs 6 charge and starts the machine's certificate again, so that a refit is a decision and not a slider moved between bouts. The fitted build is the one that fights at every hearing whose docket is still open, at a face in the Deep and as keeper. An entry already sealed fights as it was sealed. A watched win by the fitted build over a Company class certifies the machine to that class.
- The form guide is a table of the fitted machine's share of 24 trial fights against each class and kind. For a stock pattern the figures are on file. For a build of the resident's own they are sampled from that build while the bench is idle, at about 90 to 110 ms a cell {model}, and the lines board shows the same figures.

The fifty trials are the same fights the form guide plays, so the bench and the board cannot disagree about a machine. The Tote no longer reads either, because it prices only from what the public can see (see [The Tote](#tote)). The yard's check asserts that an illegal sheet is refused, that fitting costs its charge, that the fifty are free and their figure is the engine's, and that every place asking for the resident's machine gets the fitted build. In that check a stock saw had a form of 32% against a Class E saw and the same saw stripped to one level in every part had 4% {model}, so the points matter. Whether an hour at this bench is the pleasure the book supposes is exactly what no script can say. Still not fitted: patterns taken from the gangs and the foreman's note that flags a rule after a loss. The nearest thing built is the clerk's reading of the fifty trials, which names the rule under which the machine loses more than it takes and lays a fall into the pit to the rule in force for the two seconds before it. A hearing's replay does not name a rule. The Foreman's bench tickets are struck at the ticket office (see [Progression](#progress)). The first, Trials, runs a trial bout against each claim on your line, riding on the first thing you press after the claim is filed, and is carried out by the office. The second is Entries by rule, which in the yard is one press that files on the first Company line at or under a class you set, at the usual charge and fee, and never files at a whistle on its own. The keeper list that once sat between them is withdrawn, because a machine goes into a hearing on its owner's press and no other way.

What the prototype's yard sells for brass and tape is now narrower {changed}. A second machine in the shed costs 8 brass. It has its own sheet, fitting, trials and certificate, and it goes below in place of the bench machine or takes your posting on the day sheet, but it never files a claim, keeps a line or stands at a hearing. The re-entry slip, which filed a lost claim again free for 3 brass, is gone. A scouting report on a gang costs 1 punch tape, says whether the gang files at the next hearing and at what class, and is posted to the crew's board so that one resident's tape serves the crew. All three follow [Neighbours](#neighbours): what is brought up from below buys nothing on the hearing floor. The yard also keeps a record of every bout each of your machines fights, at hearings, against strays and on trial, forty to a machine, so that the docket and a neighbour's card show a machine's form without the resident writing anything.

```
THE YARD  |  Branch 07  |  Shift 112  |  Next whistle 3h 41m  |  Charge 62/81
DOCKET    Line 9 hearing, 14.00 today  |  Claimant: Company (Class D saw)
          Keeper: TIN OPENER  (Trials: 31/50 v Class D saw)
          [ Bench ]  [ Change keeper ]
MACHINE   TIN OPENER, vertical saw, certified to Class B  |  Shed: empty
CREW      mara's BRADAWL, ox's FLATIRON (lamp out since Tuesday)
DAY SHEET 14.00 HEARING, Line 9  |  22.00 Company, 7-C  |  WED 06.00 open
WALL      The Baths  |  cut for 5 hands, 3 a share  |  yours held to Thursday 22.00
[ Day sheet ]  [ No. 2 Shaft ]  [ Town ]
```

On a loss the book wanted one line giving the rule that failed and the second at which it failed:

```
0:31  TIN OPENER answered Order 4 ("close on hot blade"), pit open to rear. Put out.
```

The prototype gives that reading on the bench, from the trials, and not yet on a hearing's replay (see The yard above).

## Runs on the working floors

A run was one machine sent out from the yard onto the working floors, which lie above the Deep and where people do not go, to haul goods from a dock to a bin or to chart halls and bring its log home. This part described it as steered hall by hall, with tells on each way on, a tally tin left by a wreck and a pattern book from which the floors were generated. The prototype built a run as a form that was priced before it was sent and settled at once, and gave everyone a standing order, Same run, that sent it again with one press.

None of that is in the prototype now {changed}. A run settled when it was sent and a machine could make as many as its charge allowed, so the best act was the same act repeated and a resident's afternoon was larger than the town's week. [The visit](#visit) replaced it: a machine does one job a shift, posted in a box of the day sheet for the Company, the crew, a neighbour, the town or the resident, and every posting is settled at its whistle. Hauling is now a posting that carries a hold of two crates, and what it is worth and who wants it is in [Trade](#trade). Same run went with it. The tells and the pattern book of the working floors were never built. A model of the pattern book found that a scout following the pipe banked about 1.8 times what a wandering one did {model}. That figure is kept here in case charting comes back, as a reason to keep the floors' tells few.

## First three visits

The concept described no first session, and its sample visit ended with you losing a skirmish for "◈ +1 and a repair bill". The first three visits are now scripted:

1. Beat a Class A Company unit on Line 0, the yard's own line, with your issue machine. A stock machine on its rule tree beat Class A in 89 fights of 100 in the prototype's engine check {model}, which settles the guess of 90. Watch the fight, take the line's plate, and collect its output at the next whistle.
2. Open the bench on that replay, edit the rule flagged in the foreman's note, check how the fifty trials shift, and fill a box on the day sheet. The prototype can edit the rule and run the fifty trials, and the clerk's reading of the trials says which rule costs the machine most, in place of a foreman's note.
3. Return to a line that has paid, a Company claim filed for your first hearing day three days ahead, a hold in your store, and a share of the town's scheme held for you.

The prototype's first hour differs in one way that matters. A newcomer starts with 100 cr and a claim's fee is 300 cr, so the first claim is the crew's free claim of the week, and the Induction card refunds the fee of the first claim whenever it is filed ([the visit](#visit)).

Junctions charge no toll on issue machines during your first week.

## Stakes

A lost hearing costs roughly 13% of a machine's value. In the prototype a lost claim costs the 12 charge, the 300 cr fee, which is about seven postings' pay, and the hearing's box on the day sheet, and no repair; a lost defence costs the line and the box {changed}. Town assets cannot be lost, a visit to the Offices risks only that visit's haul, and winning grants no power advantage. Stakes this mild may not bring people to a hearing. That can be tested on the current arena straight away: run the same docket once at half stakes and once at double, then see which session people talk about afterwards.
