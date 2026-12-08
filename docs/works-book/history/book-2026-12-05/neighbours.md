# Neighbours

:::lede
Four of the outside readers' objections are about what residents are to one another, and the first reader's verdicts on them in [Critics](#critics) were left for a second opinion. This part gives it. I looked at the build as it stands, ran the town with its houses emptied, modelled the wall with scripted people, wrote rules, and sent them twice to the two outside models to be attacked. The rules below are what survived, and they overturn three of the first reader's verdicts. Nothing here is built and no person has played any of it. The calls are mine {mine} unless tagged otherwise.
:::

## The four objections

**The simulated residents do the town's social work.** In the prototype 23 named residents place crates, subscribe to charters, give turns on the mains, take chairs, stamp notices and enter firsts. A person's crate is one of some 260 on the wall in an era and the wall goes up without it. The first reader accepted this in part: the simulated resident becomes the Company's relief, which hauls, feeds and defends the lines of its house and keeps out of anything that is a choice between people.

**A crew-mate can spend what is yours.** A simulated crew-mate files a claim and your machine fights it. On the docket I opened at Monday 06.00 of week 4, with the person having done nothing since the era began, mara had filed four claims that week with TIN OPENER, one of them at form 38% {model}. The wider question is what a crew-mate may do with anything of yours, and what a crew may ask of you.

**Brass and tape buy an edge in a hearing.** The re-entry slip files a lost claim again for nothing and the shed holds a second machine that can keep a line or file. Brass comes from hours in the Deep and is kept across the Audit. The fairness rule says only a 60-point machine and its rule tree go into a hearing.

**Residents can say almost nothing to each other.** They have three stamps and, by decision, no free text. The readers asked whether NOTED, OBLIGED and COMMENDED are a language, and behind that is the larger question of what residents do for, with and to one another in a week.

## What the build does today

I opened the docket, six residents' cards, the yard, the town hall, the Tote and trade at week 4, and wrote down for each what I could do to or for a named neighbour and what a neighbour could do that I would notice.

What I can do for or to a named resident today: stamp a line of theirs; file against a line their crew holds; fill a want or a favour job their crew posted; subscribe beside them; place a crate next to theirs for a bond; back their machine at the Tote; ask a ticket holder to stand by; in the Audit, stand my machine for their crew's line. Only the stamp is addressed to a person. Every other one is addressed to a crew, a list or a price.

What a neighbour does that I notice: mara commits my machine. My crew-mates take and lose lines in my crew's name ("Your crew holds 12-B, 17-C", with the person idle). Residents' names appear on firsts, in the Tote's pools and on plaques. Stamps come back from residents who did not look.

Then I ran the prototype for an era with the person idle and some of the houses emptied, on today's rules and sizes, over three seeds {model}.

| Simulated residents in their houses | Schemes topped out | Chairs founded | Lines held by crews at week 6 | Register entries |
|---|---|---|---|---|
| 23 | 4 to 5 | 4 | 10 to 12 | 178 to 188 |
| 11 | 2 | 2 to 3 | 9 to 10 | 135 to 140 |
| 5 | 0 to 1 | 0 to 1 | 9 to 10 | 76 to 80 |
| 2 | 0 | 0 | 5 to 6 | 24 to 52 |

The top row is the first objection as a measurement: the town does everything with nobody there. The bottom row is its opposite. With two crew-mates and twenty empty houses nothing is built in eight weeks, because a scheme is 24 to 72 crates whoever is in town. In that same row the idle person's crew holds five or six lines, each one taken by the person's machine on a crew-mate's filing.

The second measurement changed how I read the objection. I modelled the wall with scripted people in place of simulated residents: one keen resident in six, three steady, two who look in about twice a week, each hauling by the hold of 20 as trade teaches them to. On today's rule (a scheme of fixed size, no limit on one resident) the keenest resident placed 63 to 82% of each scheme, about two names went on it, and the twice-a-week residents got a crate onto 3% of schemes in a town of 24 {model}. A town of 24 real people has the fault the readers found in a town of simulated ones. The fault is that the town does not need you. Simulated residents are one way to get it, and four keen people among 24 are another.

## A name is a person

The rule {mine}: **nothing that carries a resident's name is done by a simulation.** That covers a crate on the wall, a subscription, a turn, a vote, a chair, a stamp, a claim, a stake in a pool, a favour, a Register entry and a card in Personnel.

I go further than the first reader and keep no relief at all. An empty house is empty, with a board that says TO LET, and it has no card. His reason for keeping the relief was that a town of three would have nobody at the docks, no other crew on the lines and no traffic for a run to read. All three are already supplied by the Company under its own name. The Company's docks sell and its bins buy. Its gangs hold every line no crew holds and file against the ones crews do, and [Lines](#lines) says that this gives a crew of three its fights "with no need for rival crews or simulated neighbours". Carters of its own can fill the bins nobody fills, which is the one new thing this asks of the Company. A relief with a resident's name adds one thing to that, which is a name that is not a person, and once a town has some of those a resident has to check who is real before caring about anything a name does. That check is what made a Commended mean nothing in the play report.

The Company gives way to people by one rule: **it takes up only what has stood two whistles untaken.** A line no crew holds is a gang's. A bin's want that has stood two whistles is open to the Company's carters. A person who turns up always has first call.

Nobody plays for a resident who is away either, which removes the cover by relief in [Building it for real](#server). Their machine goes on keeping their line as last fitted. Their absence is visible to their crew, and what named neighbours do about it is in the verbs below.

The prototype needs its simulated residents for a different job, as understudies for people so that one person can feel a town. They should act under the same rules as a person and there should be a setting for how many houses are occupied: `?people=3`, `6`, `12` or `24`. The rest stand empty.

### Sized to hands

Every town job is cut into equal shares, one a hand.

- A **hand** at the wall is a resident who placed on the last scheme. At the train it is one who loaded the last train. In the first week of an era, and for charters, it is any resident whose lamp is lit, meaning they have been seen in the last 21 whistles. Hands are never counted at fewer than a third of the lamps lit.
- A job's **size** is its plan size times hands over 24. A scheme is never under 12 crates.
- A **share** is the size divided by the hands, rounded up.
- A resident who is not a hand may still give one share, and is a hand next week.
- Chairs open with the town: one for every three lamps lit, so the Clerk at 3, the Treasurer at 6, the Marshal at 9, the Mayor at 12 {guess}. A count's tenth and half are of lamps lit, where the build takes them of 24 houses.

| Lamps lit | A scheme planned at 72 crates | A share of it | A charter planned at 3,200 cr | A share of it | Chairs |
|---|---|---|---|---|---|
| 3 | 12 | 4 crates | 400 cr | 134 cr | Clerk |
| 6 | 18 | 3 crates | 800 cr | 134 cr | Clerk, Treasurer |
| 12 | 36 | 3 crates | 1,600 cr | 134 cr | all four |
| 24 | 72 | 3 crates | 3,200 cr | 134 cr | all four |

### Your share is held

Sizing alone makes things worse. In the model a sized scheme with no limit was placed entire by one resident in towns of 3 and 6 {model}. So the second half of the rule is a limit, and it is the part a resident will feel.

1. Until Thursday 22.00 no resident gives more than one share of a town job.
2. From Friday 06.00 any resident may give one share more. That is how the shares of people who did not come get used. Nobody gives more than two shares in a week.
3. A scheme that is not finished carries over and is cut again on Monday among the hands it then has.
4. Once a scheme has topped out, a resident who has not placed that week lays one share as footings of the next scheme, under their name on that scheme's roll. Nobody who comes to build is turned away.
5. A charter takes two shares a week from one resident and never more than a third of its fee from one resident in all, which keeps the first reader's cap.

The scheme's screen then lists the town by name:

```
THE BATHS         plan 60 crates. Cut for 5 hands: 13 crates, 3 a share.
mara      3 of 3   Monday 06.00
ox        3 of 3   Monday 14.00
pim       0 of 3   held for him to Thursday 22.00
fitch     0 of 3   held for him to Thursday 22.00
len       0 of 3   held for him to Thursday 22.00. Lamp out since Tuesday.
tab       not on Monday's cut. One share is open to her.
From Friday 06.00 any resident may give one share more.
```

The same model, six building weeks, mean of 400 eras {model}:

| People | Rule | Schemes topped out | Largest part of a scheme from one resident | Names on a scheme | Twice-a-week residents on a roll | Visits that came to build and found the list full |
|---|---|---|---|---|---|---|
| 3 | today | 5.8 | 82% | 1.6 | 19% | 9 |
| 3 | held shares | 5.5 | 58% | 2.3 | 53% | 0 |
| 6 | today | 6.0 | 69% | 2.1 | 13% | 37 |
| 6 | held shares | 5.6 | 32% | 4.4 | 53% | 0 |
| 12 | today | 6.0 | 63% | 2.3 | 6% | 125 |
| 12 | held shares | 5.8 | 18% | 8.7 | 52% | 0 |
| 24 | today | 6.0 | 63% | 2.3 | 3% | 314 |
| 24 | held shares | 5.9 | 10% | 17.2 | 51% | 0 |

The pace holds at every size, at a cost of up to half a building an era in the small towns. The 51 to 53% is close to the ceiling the script allows, since a twice-a-week resident in it brings crates to the wall in about two weeks of three. The model's people are temperaments I made up. It shows the arithmetic works. Whether a keen resident minds being held to two shares is a question for people.

A person's choice changes the town at any size under these rules. In a town of three each share is a third of the building. In a town of 24 the scheme wants at least 12 residents, and a share left unplaced is a line on the wall with a name on it.

## What a crew is

A crew is the residents of one street, four at most {mine}{guess}. The first reader would start the cap at six. I hold to four because a town of 12 is then three crews, which gives it a third party, where two crews of six can only face each other. A larger crew also has more machines to choose from for every hearing, which is power that comes from numbers. The cost is that five friends are two streets, and I may be wrong about how much that hurts.

The rule for everything inside a crew {mine}: **you may spend what is yours for the crew, and nobody spends what is a crew-mate's.**

| Yours alone | The crew's |
|---|---|
| Your machine, its build and its rule card | The lines it holds, with their docks and junctions |
| Your charge, purse and store | Its page, its ambition and its street |
| Your brass, tape, tickets, kit and house | The hour of a line's hearing, set by the resident whose machine keeps it |
| Your vote, turn, stamps and slips | |
| Favours you owe and hold | |

**Filing.** A claim is filed with the filer's own machine, charge and fee, so it always stands. The filer may ask one crew-mate to stand their machine in its place. The ask stays open until the docket closes. If the mate presses Stand, their machine as then fitted is the entry, at no cost to them. If they do not, the filer's machine fights. A machine stands for one crew-mate's claim a week {guess}. The Register names both: "filed by pim, fought by tab's DOORSTOP".

```
FROM mara, your crew                     open to Friday 22.00
Stand TIN OPENER for the claim on Line 17-B (plate), heard Saturday 22.00.
Filed with her BRADAWL, form 38%. Yours stands at 61%.
The fee and the charge are paid. It costs you nothing.
[ STAND ]   [ LEAVE IT ]
If you leave it, BRADAWL fights.
```

This differs from the first reader's verdict in two places. He would have a crew-mate's claim on your machine wait as a proposal that lapses with the fee returned, and I would have it stand with the filer's machine, so that silence costs the crew some form and never the claim. He would also allow standing leave to file with a mate's machine. I had a narrower leave in my first draft and cut it after the outside reading. There is no leave: a machine goes into a hearing on its owner's press and no other way.

**Keeping.** A line's keeper is the machine that took it until its owner stands it down or a crew-mate puts their own machine in its place by their own press. So a mate can relieve the keeper of a resident who is away, with their own machine and their own name.

**The dock.** A held line's output is split equally among the crew's members whose lamps are lit. A share that has stood three whistles may be fetched by any crew-mate and is then theirs. Nothing accrues to a resident who is away, and nobody who is present can stall a line by neglect.

**Favours.** A favour is owed by the resident who asked for the help, where today it is owed by their crew. A resident owes two at most and holds five. A crew-mate may pay one for them, as a gift. A debt whose debtor's lamp is out is frozen, and lapses at the Audit if the lamp is still out.

**Paying for a mate.** Credits never pass from purse to purse. A resident may pay a named cost for a neighbour: the fee on a crew-mate's claim, a share of a charter, the brass entry for a practical. The money goes to the Company or the town and the docket names who paid.

**What a crew asks of you.** By rule, nothing. An ask lapses, a share goes to whoever fetches it, a favour is your own. Nobody is put out of a crew. A resident may move to an empty house on the first Monday of an era. I keep the first reader's crew page with its invitation slips, its Discord invite and its one-press polls, and drop the founder's casting vote: a tied poll leaves things as they were.

## Hours and fights

**Hours never beat a neighbour** {mine}. A hearing between residents is two sealed 60-point entries and nothing else. Nothing bought with brass or tape adds a filing, a machine or knowledge of a neighbour's entry.

I uphold the first reader here and add a reason. The re-entry slip goes. The shed's machine works below and on the floors and cannot file or keep. His reason was the fairness rule. Mine is that a crew's second machine in a hearing ought to be a crew-mate's, got by asking, and a brass-bought one replaces a neighbour with hours. The scouting report stays, since it is knowledge about the Company, and it should be posted to the crew's board when bought so that one resident's tape serves four.

What brass and tape buy in its place {mine}: **what you bring up from below you may spend on the town or on a neighbour, never against one.**

- **A plate.** 2 brass, one a week. Cast for a named deed in the log that another resident did, and fixed on their mantelpiece with both names and the deed. It is the heavy form of Commended and it cannot be cast for a crew-mate more than once an era.
- **A pattern.** 1 tape. It copies your machine's build and rule card as they stand for one named resident. They can read it and fight it in trials on their bench. They cannot field it {theirs:DeepSeek}. Giving a rival your pattern gives them your measure.
- **An entry.** The brass fee for another resident's first or second practical in a trade, one a week. The ticket records "entered by mara".

## The verbs

Every verb between residents that the build or the book has, and my verdict on each.

| Verb | Today | Verdict |
|---|---|---|
| Stamp NOTED | Built | Cut. It says nothing, and its one effect was on trade. |
| Stamp OBLIGED | Built, on any line | Keep, but only the resident a deed was done for, or one of their crew, may put it on that deed. |
| Stamp COMMENDED | Built, on any line | Keep. Three a week, on a deed in the log. |
| Stamps raising what a favour is worth | Built | Cut. A stamp is thanks and buys nothing. |
| File against a crew's line | Built | Keep, with the limits under the worst things below. |
| Crew-mate files with your machine | Built | Cut. Replaced by the ask to stand. |
| Stand for another crew's line in the Audit | Built | Keep, with a floor on form. |
| Fill a crew's want, do a favour job | Built | Keep. The debt becomes a resident's. |
| Ask for a load, open to anyone | Built | Keep, and add the ask by name. |
| Sign a favour over to a third resident | Built | Cut. A debt between two people should stay there. |
| Subscribe, place for a bond, load the train | Built | Keep, under held shares. |
| Down tools, give a turn, vote | Built | Keep. People only. |
| Back a machine, pools naming who staked | Built | Keep. People only. The early price is the Company's book. |
| Ask a holder to stand by, sit beside a practical | Built in part | Keep. |
| Wake or clear a stray, firsts and counts by name | Built | Keep. |
| Chalk marks, carving on the bench, knocking | In the book | Leave unbuilt until the three below are tried. |
| Printed lines to a named resident | Accepted by the first reader | Build, as the ask slips. |

Three verbs are added {mine}. Between them they carry giving, asking, owing, vouching, teaching, rivalry and being missed, and none of them needs text.

**Ask, by name.** A printed slip from a short list, addressed to one resident. They answer it by doing the thing with one press, or it lapses after six whistles. The asker is told that it lapsed and nothing more.

```
1. Stand your machine for this claim.            crew-mates only
2. Crates wanted: 20 plate at the Baths by Thursday, for 31 cr a crate, a favour, or nothing.
3. A second signature wanted at the Offices tonight.
4. A place in the cage at Saturday 14.00.
5. Cut me your card.
6. A bout on the town ground. Nothing on it.
```

A resident sends two at a time and has one open to any one neighbour. There is no limit on what they may receive. They may shut their door to a named neighbour, whose slips then lapse and who is not told. Beside the slips is a peg board at the pit head {theirs:Gemini}: a resident may hang one peg against one of the next six whistles under GOING BELOW, THE OFFICES, THE MAINS or THE TRAIN, so that others can come at the same hour.

**Give, with a docket.** Crates, an article, a pattern, a plate, a cost paid. The thing records who gave it and keeps the record. A resident may give one hold of 20 crates a week to residents outside their crew. Credits are never given. Two of the gifts do particular work. The invitation slip is a gift that the newcomer's card remembers ("signed on by pim"), which is vouching. And each town has one article from Lost Property that cannot be sold or kept, only handed on: a carriage clock, not working. Its docket lists every resident who has held it. It cannot go to the same resident twice in an era and it may be refused. That is as near to a standing joke as I can get without words {guess}.

**Cover, and the lamp.** A house's lamp is lit while its resident has been seen in the last 21 whistles. Crew-mates see whose lamp is out and since when. They may relieve the keeper and fetch the stale shares, as above. When the resident comes back, the return report the first reader asked for names who did what, each line with OBLIGED beside it. The game never sends for anyone and takes nothing from them for being away. The lamp is the whole of what a town sees of an absence: lit, or out since a day.

The bout is rivalry. It happens only if the slip is accepted {theirs:DeepSeek}, nothing rides on it, the Tote takes no money on it, and its result goes on the two residents' cards under BETWEEN YOU, where only the two of them see it.

## What a resident sees of a neighbour

The card today leads with what the resident is known for. I would lead with what stands between the reader and them, since that is the part no other reader sees and the part that makes a name a neighbour. This is tab's card as mara sees it at the end of the week told below.

```
tab                                  Branch 19. Lamp lit.
On the books since Thursday of week 3. Signed on by pim.

BETWEEN YOU                          seen by the two of you. The Audit does not clear it.
Hearings     1. Line 17-B, Saturday 22.00: her DOORSTOP beat your BRADAWL in 41 s.
Bouts        1. Monday 14.00: your BRADAWL beat her DOORSTOP.
Given        You entered her for the first Lampman's practical. She holds your pattern of BRADAWL.
Owed         Nothing either way.
On the wall  The Baths: her crates stand beside yours in bay 2.

HER MACHINE  DOORSTOP, a ram, Class C. Fought 1 in public, won 1.
THIS ERA     Ambition: the lines. Entered for the first Lampman's. No turn on the mains yet.
GIVEN HER    A plate: for the hearing at Line 17-B, Saturday 22.00. Cast by mara.
ON HER DOOR  NO HAWKERS.
```

The door plate is one printed notice the resident picks from the Company's stock. The machine shows its public form and not its rule card, which is seen only by gift. The card never shows hours, the time a resident was last seen, slips they let lapse or doors they have shut.

## The three worst things

**Taking a liberty with a crew-mate's things.** Entering their machine at 38%, running up debts in the crew's name, leaving a dock to fill. The remedy is the owner's press, the personal favour and the stale share, all above. A check can assert it: no entry on any docket carries a machine whose owner did not press for that claim.

**Hounding a weaker neighbour.** Today a hearing takes up to four claims and a crew may file on any line, so two allied crews or one resident with two houses can fill a docket against a third. Three rules {mine}{guess}:

1. One claim a crew at a hearing, and none on a line it holds.
2. No crew files against a crew that holds fewer lines than it does. Equal or more is allowed.
3. A crew that lost a line to another crew may file for that line at its next hearing whatever the count {theirs:DeepSeek}.

So the crew that wins may not press, the crew that loses may always reply, and the crew with most lines is the one everybody may go for. The Company's gangs file against anyone.

**Crowding a neighbour out, or helping them into a loss.** The held share answers the first. The second is in the build now: in the Audit a resident may stand any machine in place of another crew's keeper, there is no test of form, and the entry seals a whistle before the fight, so a stripped machine stood "for" a neighbour loses them the line while they sleep. A stand-in should replace a keeper only where its form against the Audit's unit is the higher.

Some harm stays possible. A resident can let every slip lapse, or shut a door. A crew can ignore a member, who can move at the era's turn. One person can hold two houses, and nothing in a game with no staff stops that. What these rules do is limit what the second house is worth: two shares of each job, one vote, one machine that fights when its own account presses, and its card says for good who signed it on.

## Against the fairness rule

A late joiner matters on the first day. Their 60-point machine can be asked for by a crew-mate that week and may be the best the crew has against some keeper. One share at the wall is open to them before they are a hand. Their crew, if it holds fewer lines than its neighbours, may file on any of them and cannot be filed on by them. Their first practical may be entered by a neighbour.

Power does not compound through any of the additions. A plate is display. A pattern cannot be fielded. A gift of crates is a hold a week. Credits do not move between purses. Brass and tape no longer reach a hearing at all.

The [Red team](#redteam) sent a late joiner in at week 5, who found no Company line left to claim, nine lines fileable and 18 of the era's firsts entered, and made 79 to 92 in 100 of a first fortnight's worth {model}. No filing downward is aimed at that table: a crew that arrives with no line may file on any crew's and is not filed on by a larger one. The firsts are still gone, and the Induction card is the first reader's answer to that. The red team's one griefing fault between residents, a single M-7 form holding the shutters open against the town's vote for a week, is the wall's fault in another place, one resident's act standing for the town's. It wants the same kind of limit and it belongs to [Knock-on effects](#knockon).

Of the outside readers' collusion findings: a stuffed docket ends with one claim a crew a hearing. A charter bought by one resident ends with shares. Debts left by dead accounts freeze and lapse. Head counts that half-interested residents could never reach are taken of lamps and hands. A thrown hearing still passes a line between friends, but only from a crew that holds as many lines as its friend or more, and the Tote's limits are the first reader's answer to the bet on it. Spite on the mains is one turn a week from anyone and I have not touched it.

## What this replaces or removes

- The Company's relief in empty houses, the relief covering absence, and a newcomer inheriting a relief's holdings ([Building it for real](#server)). A newcomer arrives in an empty house with their own machine, an open share and whatever their street holds. I keep the first reader's free claim a week for a crew with no line.
- Simulated residents doing anything with a name, in the game. In the prototype they stay as understudies behind `?people=`.
- A crew-mate filing with your machine; the proposal that lapses with a refund; standing leave to file.
- A crew of six, for a crew of four.
- The re-entry slip, and the shed machine in hearings, as the first reader decided.
- NOTED, a stamp's effect on trade, a stamp from anyone a deed was not done for.
- Crew-held debts, and signing a favour over.
- Fixed sizes for schemes, the train and charters, and counts taken of 24 houses.
- Up to four claims at a hearing, and filing downward.

## A week in a town of six

Six people and eighteen houses to let. In the prototype this is `?people=6`, with five understudies. Under these rules the eighteen do nothing, so they are not in the story. Branch 07 is mara, ox and len and holds three lines. Branch 19 is pim, fitch and tab and holds two. The Company's gangs hold the other seven. It is week 4. tab came the Thursday before on pim's slip.

**Monday.** The Baths is cut at 06.00 for five hands, since tab has not yet placed: 13 crates, 3 a share. mara places her three before work and can place no more until Friday. len was last in on the Tuesday before. His share of the 7-C dock has stood three whistles, so mara fetches it.

**Tuesday.** len's lamp goes out and the docks are cut two ways. mara has brass from the Deep and tab has none, because tab has not been below. mara pays the 2 brass that enters tab for the first Lampman's practical. tab's ticket will say who entered her. At 14.00 pim files on Line 17-B, which Branch 07 holds. He may, because his crew holds fewer lines than hers, and for the same reason hers may not file on his. He files with his own SLOW COACH at form 34% and sends tab a slip to stand DOORSTOP, which would go in at 61%.

**Wednesday.** tab looks in at night, presses Stand, and places three crates on the Baths as the share open to her. mara sees on the docket that Branch 19 has filed on 17-B. The entry is sealed. The keeper there is len's FLATIRON as he left it, so she puts her own BRADAWL in its place.

**Thursday.** A gang files on 12-B. Nothing passes between the two crews.

**Friday.** At 06.00 the Baths stands at 12 of 13, with fitch and len not placed. mara gives one crate as her second share and it tops out with four names on it.

**Saturday.** fitch comes to build, finds the Baths up, and lays three crates as footings of next week's scheme under his name. At 22.00 DOORSTOP beats BRADAWL in 41 seconds. Line 17-B goes to Branch 19, which now holds three lines to Branch 07's two. The Register reads "filed by pim, fought by tab's DOORSTOP", nine days after she arrived. Branch 19 may not now file on Branch 07. Branch 07 may reply for 17-B next Saturday.

**Sunday.** mara casts a plate for tab, for the hearing at 17-B, and sends her a slip for a bout. tab accepts. len comes back to a return report: mara fetched his share on Monday and stood BRADAWL for his FLATIRON on Wednesday, which lost. Each line has OBLIGED beside it and he presses the first.

**Monday.** mara has refitted and wins the bout. She cuts a pattern of BRADAWL and gives it to tab, five days before the reply at 17-B. tab can now run trials against the machine she will meet, as it stood on Monday.

In that week mara paid a fee for tab, lost a line to her, cast her a plate, fought her for nothing and gave her the means to win the reply, and neither of them wrote a word. I do not know whether that reads to a person as a friendship or as bookkeeping, and it is the thing I most want played.

## What the outside critics said, and what I changed

Each model was sent the proposal in about 1,700 words with the facts above, asked for three ways it fails with 24 people and three with 4, and told not to praise. I then sent the changed rules back for a second attack. The models were Gemini 3.1 Pro (preview) and DeepSeek V4 Pro.

| Objection | From | What I did |
|---|---|---|
| Standing leave lets one person field the machines of second accounts, and lets a crew lean on a quiet member to switch it on. In the second round both said even a narrowed leave becomes the crew's armoury. | Gemini twice, DeepSeek in round two | Cut. No leave of any kind. DeepSeek first wanted a wider leave for absent members, and I went the other way: an owner who is away loses the crew some form, which is cheap beside a rule with an exception in it. |
| A lamp is not a hand. Regulars will resent residents who look in, are counted, and do not haul. | DeepSeek | Changed. A hand is a resident who did that job last time, with a floor of a third of the lamps. |
| At Friday 06.00 the keen take the released shares and the weekend visitor finds the list full. | Gemini | Changed. Footings: a resident who has not placed always lays one share. DeepSeek then said the name belongs on the next scheme's roll, where the crates go, and it does. |
| "A crew's last line cannot be claimed" freezes a small town, shelters a second account's street, and with a 21-whistle bar it is a harvest rota for two allied crews. | Both | Both rules replaced by no filing downward. DeepSeek then showed that a crew with no line could raid without reply, so the loser's right of reply was added. |
| The bout as drafted needed no consent and left a public loss on a card for good. | DeepSeek | Changed. It is a slip that must be accepted, and the result is seen by the two residents only. |
| A pattern that can be fielded puts one build in every crew-mate's entry by week 2. | DeepSeek | Changed. A pattern is read and fought on the bench and never fielded. |
| A resident who never plays draws the crew's output. | Gemini, DeepSeek | Made explicit. The dock is split among lit lamps and a stale share is the fetcher's. I rejected DeepSeek's vote to move a member out. |
| Two residents can fill a third's slips. | Gemini | A misreading that showed the rule was badly put. The limit is on slips sent. |
| Residents cannot give credits, and a good fighter may lack a fee. | DeepSeek | Accepted as a paid cost. A mate may pay the fee on a claim. Purse to purse stays shut. |
| Strangers cannot agree an hour. | Gemini | The peg board. |
| One machine fights all a crew's claims. | DeepSeek | A machine stands for one crew-mate's claim a week. |
| Sizes should be fixed and shares unlimited. | Gemini, round two | Rejected. That is today's rule, and the model's keenest resident places 63% of the wall under it. |
| A share of 3 crates is nothing beside a hold of 20. | Gemini, round two | Right, and not mine to settle. See below. |
| Entry by invitation alone closes a town to strangers. | Gemini, round two | Not changed here. The housing list in [Building it for real](#server) is the answer already in the book. |
| Second accounts fill empty houses. | Both | No remedy without staff. Slips name their giver, and the rules above bound what a second house is worth. I rejected device checks. |

## Still a guess

These can only be settled by people playing.

- Whether a held share feels like being needed or being rationed. The keen resident is the one who will say.
- Whether Friday 06.00 is the right hour to release shares. A town has one time zone and early risers get the spare shares. In the model moving the release to Sunday cost half a building an era in a town of 12.
- Whether a crew of four splits friends who wanted to be together.
- Whether no filing downward leaves enough fights between crews, or makes holding the most lines a nuisance nobody wants. It needs a headless run with crews under the rule, which I could not make without changing the yard.
- Whether a town of three with 21 boards to let is a place anyone wants to be while it fills. The rules make it work as arithmetic.
- Whether a share of three crates is worth a visit. Today's plans make a week's wall about six crates a resident against a hold of 20, so the wall stops being anywhere to put crates. Plans of six or ten crates a hand would mend that without changing a rule here, and the figure belongs to [Trade](#trade).
- Whether six slips are the right six, and whether anyone shuts a door.
- Whether a plate from a neighbour is wanted, and whether the clock is funny. If nobody casts a plate or hands the clock on in an era, cut them.
- Whether a lamp that is out reads as "we miss len" or as a mark against him. I have kept every other trace of absence off the card for that reason.
