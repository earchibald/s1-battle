# A visit

:::lede
This part describes what a resident does each time they open the game. They read what their machine did at the last whistle and decide whose work it does at the next three. Everything else in the book hangs on this loop: the day sheet is where the lines, the town and the neighbours all ask for the same machine, and a credit is what one shift of that machine is paid.
:::

## The whistle

The Works sounds three whistles a day, at 06.00, 14.00 and 22.00. The time from one whistle to the next is a shift. Nothing in the town moves between whistles, and everything that was arranged for a whistle is settled together when it sounds.

There are 21 whistles in a week and eight weeks in an era, so an era is 168 shifts. At the end of the eighth week the Company's Audit closes the era: it cancels every purse and every crate, and the town keeps what it built.

Each resident has one machine. It is a fighting machine built at the bench (see [Lines](#lines)), and between fights it is a carrier. **A machine does one job a shift.** That rule is the whole of the visit: a resident has three jobs a day to give out, the same three as every neighbour, and no way to buy a fourth.

> In the prototype: the clock does not run. The resident sounds the whistle with a button or the W key, and each press is one shift.

## The day sheet

The docket, the game's first screen, opens on the day sheet. It has a box for each of the next three whistles, and a box holds one **posting**: the job the machine does at that whistle. A resident who visits three times a day fills one box at a time with fresh news. One who visits once fills three.

A posting is always work for somebody:

- **The Company.** Carry a hold on one of its waybills, at the price printed.
- **Your crew.** Feed a line the crew holds, or carry crates off that line's dock before it fills.
- **A neighbour.** Carry on a want another resident has posted, for its price or for a favour.
- **The town.** Bring a hold home from the gate for the wall or the goods train.
- **Yourself.** A hearing your machine is entered at, a ride below, or a night in the Offices. The machine goes with you.

A **hold** is what a machine carries in one shift, and it is two crates. It is small on purpose: the town's buildings and trains are sized in tens of crates, so one resident's shift is a visible part of a town job and never the whole of it.

This is the sheet on a Monday morning in week 5, in a crew that holds Line 12-C:

```
DAY SHEET | Monday
           14.00                         22.00                         TUE 06.00
YOU        Open: the Company's waybill   Open: the Company's waybill   Open: the Company's waybill
mara       .                             .                             .
ox         .                             .                             .
len        .                             HEARING, Line 23-B            .

YOURS      Nothing pinned.                                                          [ PIN ONE ]

FOR 14.00, ONE OF
LEFT OPEN  The Company's waybill at the call, 12th of 24. The best now pays 40 cr;
           an earlier name may take it first.
           Pays: about 40 cr
THE TOWN   The Rope Walk wants 8 grit. Carry 2 home from the gate, 36 cr out.
           Placed, they put your name on its roll.                        [ POST IT FOR 14.00 ]
YOUR CREW  The 12-C dock holds 10 of 12, nearly full: a full dock stops the line.
           Carry 2 tool steel to the gate, 48 cr less 4 cr in tolls.
           Pays: about 44 cr                                              [ POST IT FOR 14.00 ]
OR         the whole board | go below | the Offices

A machine does one job a shift. A posting costs no charge. Your crew sees this sheet, and
nobody else until the whistle. 12th of 24 on the call at 14.00: where two ask for one
waybill, the earlier name has it.
```

Under the resident's own row are the crew's rows, so the choice is made in sight of what mara, ox and len have already taken. Postings are shown to the crew and to nobody else until the whistle.

Under the open box the sheet makes one offer from each asker and never sorts them by pay. The town's offer is the train nearest leaving that is still short, or else a good the building under scaffold wants. The third offer is headed YOUR CREW or A NEIGHBOUR. It is a slip a neighbour has addressed to the resident while one is open, otherwise a line of the crew's that is short of feed or whose dock is nearly full, otherwise a want from another crew. "The whole board" opens every offer there is, by asker, with the works plan, the gate's prices and the resident's store (see [Trade](#trade)).

A posting costs no charge and can be cleared from its box until the whistle.

## A box left open

A resident does not have to fill a box. A box left open is worked on the Company's waybill: at the whistle the machine carries whatever Company job the call gives it and is paid for it. One thing comes first. If the crew's own dock stands at 10 crates or more of its 12 and nobody in the crew has posted a carry off it, one open box in the crew takes a hold off that dock and sells it as a posted carry would, so that a held line is not stopped by a full dock while its crew is away. The sheet says so in the LEFT OPEN row, which states the pay and has no button, because leaving it is the act.

So nothing is lost by a short visit or a missed one. The open box pays the ordinary wage, and the reason to fill a box is that somebody else needs the shift more than the Company does.

The open box is worked only while the resident's **lamp** is lit. A house's lamp is lit while its resident has done something in the last 21 whistles, which is a week. A press that changes something lights it. Reading a screen does not. A resident who has been away more than a week earns nothing until they come back and press something, and what the town sees of their absence is a lamp that is out (see [Neighbours](#neighbours)).

## The order of call

Two machines can want the same waybill. At each whistle the Company calls the town's roll, starting one name further down than at the whistle before, and a contested waybill goes to the name called earlier. The other machine is paid the next waybill at that bin, or carriage at the gate. The sheet prints the resident's place: "12th of 24 on the call at 14.00".

Open boxes take their turn on the same call as postings. Because the roll moves a name each whistle, every resident in a town of 24 is first once in 24 whistles, and nothing is gained by filling a box early or by watching the clock.

The Company always has carriage at the gate at a day rate of 40 cr a hold, so no machine is without work and the last name on the call still earns. A waybill to a bin that is nearly empty pays more: 60 cr on the first morning of a town against the usual 40 to 43 cr {model}. That premium is the only thing a place on the call decides.

## What a posting pays

A **credit** (cr) is Company scrip, and the Company is its only source. It pays about 40 cr for a shift of a machine, so a purse is a count of shifts worked and not yet given to anything. Everything a resident can buy is therefore priced in days of their machine.

| A week of | Earns |
|---|---|
| Every box left open, lamp lit | 852 to 971 cr {model} |
| Company waybills chosen by hand | 810 to 921 cr {model} |
| A keen first week, filling every box for the best return | 1,120 to 1,273 cr, of which 280 cr is the Induction card {model} |

A resident who fills three boxes once a day at 22.00 earns 91 to 101 in 100 of one who chooses afresh at every whistle {model}. A resident who never fills a box earns as much as one who posts the Company's waybills by hand, 103 to 108 in 100 of it {model}, because the game does not pay for attendance.

A posting that is not for the Company usually pays less in credits and more in something else. A hold brought home costs its price at the gate and earns nothing until it is placed on the wall, loaded on the train or built into a room. A carry for a neighbour's want pays the want's price, or a favour. A hold off the crew's own dock, sold to the Company, nets 1.03 to 1.10 waybills {model}, so a line is worth its crates and what they do, never a better wage.

What things cost, against a shift at 40 cr:

| | In credits | In shifts of pay |
|---|---|---|
| A hold of grit or coolant bought at the gate | 48 cr, moving from 42 to 54 with the gate's stock | about one |
| A want posted for a hold carried home | 50 to 98 cr, by the good's rate | one and a quarter to two and a half |
| The ride below from Level 1 | 40 cr | one |
| A share of a charter | 100 to 200 cr, by the charter | two and a half to five |
| A room in the house | 110 to 330 cr, and three or four holds | three to eight, and the holds |
| A claim's fee, lost with the hearing | 300 cr | seven or eight |
| A course of the monument | 320 cr and four holds, or 960 cr on the list | eight and the holds, or twenty-four |

Credits never pass from one purse to another. A resident may pay a named cost for a neighbour, and the money goes to the Company or the town. A credit never buys a posting, charge, points on a machine or a ticket.

Every resident starts an era with 100 cr, a newcomer included. A crew that holds no line files one claim a week free of the fee, so a first claim does not wait on a first week's wage.

## The chit and the Shift Report

When a whistle has sounded, a chit comes out under the top strip. It says what the posting did, then what moved in charge, credits and crates, and names any article that is now the resident's to keep.

```
WHISTLE   Week 1, Monday 14.00                                    [ PUT IT AWAY ]
POSTING   TIN OPENER carried 2 cells off the Company's 17-A dock to the gate.
          40 cr paid out (the box was open: the Company's waybill at the call).
CHARGE    15 to 42, 27 in.
CREDITS   42 cr to 82 cr, 40 cr in.
POSTED    11 notices. The Shift Report has them.
```

The Shift Report on the docket has the whole of it, read as news about people. It opens with YOURS: what the posting did, and the answers to any slips the resident sent. PASSED follows only when something happened because of an offer passed over, such as a train that left short, a line nobody fed or a want the Company's carters filled in the resident's place. Then come the notices that name the resident, then the hooter, which is the town's news cut to a sentence or two each. Everything else is folded into one row.

```
SHIFT REPORT | Week 1, Mon 22.00
your posting, 1 about you, 1 on the hooter, 6 lines posted

YOURS      TIN OPENER carried 2 grit home from the gate. 36 cr laid out for them at the gate.
           They are in your store, for the front door and step.
           mara declined your slip: Stand BRADAWL for the claim on Line 7-B (windings),
           heard Tuesday 22.00.
           Since the whistle before: credits 82 cr to 46 cr, crates 0 to 2.
ABOUT YOU  Your TIN OPENER is entered at Line 7-B, Tuesday 22.00. The hearing takes that
           whistle's box.
HOOTER     Level 1 inset thrown by dot of Branch 19, the 3rd resident, which makes 3 of
           the 24 lamps lit (mara was first).
Your neighbours and the town: 4 lines.                                          [ OPEN ]
```

The PASSED lines are facts without advice. They are the one place where the cost of a choice is seen, so the report prints them and says nothing more.

## Hearings and evenings take a box

A machine entered at a hearing fights at that hearing's whistle and does nothing else. Its box on the sheet reads "HEARING, Line 7-B", and whatever was posted there is struck off, with a line in the Shift Report saying so. This is true for a claimant and for the machine that keeps a line under claim.

A resident who rides below into the Deep or clocks in at the Offices takes the machine along, and the next box is spent on it. An evening in either place pays in brass, punch tape and things to keep, and very little in credits, so it is chosen against a shift's wage.

A crew that holds three lines therefore has up to three whistles a week spoken for, and in the Audit's last fortnight, when the Company files at every whistle, it cannot stand at every line and has to choose.

## Charge

Charge is what a resident spends in person. 27 arrives at each whistle and the bank holds 81, which is a day's worth, so one visit a day loses none.

| Done in person | Charge |
|---|---|
| Filing a claim on a line | 12 |
| Fighting a stray at a line, or standing for another crew's line in the Audit | 9 |
| The ride below from Level 1 | 8, and 40 cr |
| Clocking in at the Offices | 6, and 2 for each room not yet entered: about 21 for a full visit |
| Fitting a changed build to the machine | 6 |
| One watched trial at the bench | 3 |

A posting costs none, and neither does town business, a say on the mains, a bet or fifty unwatched trials at the bench. A shift's charge buys one good piece of play in one place, and a full bank buys an evening.

## The pin and the YOURS row

A resident may pin one thing they are working toward. PIN is pressed where the thing is offered, or it is picked from a list on the sheet: a room for the house, a share of the building on the wall or of the train, a share of a charter, a course of the monument, a ticket's practical, a line the crew lost, a neighbour's open slip. What can be pinned and what each takes is in [Goals](#goals).

Every day sheet then carries a row above the offers, YOURS, which states what is pinned, how far along it is, and the ways to the thing it is most short of. This is the same Monday with the shed pinned:

```
YOURS     The shed: 0 of 4 tool steel, 0 of 2 cells, 0 of 2 grit in store, 250 of 250 cr.
          Carry 2 tool steel home off the 12-C dock, 4 cr in tolls.
          After it: 2 of 4 tool steel, 0 of 2 cells, 0 of 2 grit in store, 250 of 250 cr
          Or: a want posted, 74 cr put up and no box | ask len, who holds 4
          pin another | take it down                                     [ POST IT FOR 14.00 ]
```

Most things pinned are built in kind: a room asks crates of two or three goods and some credits. The row lays out every way to a hold of the good most short and leads with the cheapest sure one:

- off the crew's own dock, for the tolls and a box;
- off a Company dock at the call, for its price and a box;
- from the gate, which sells a hold home of grit and coolant only;
- on the town's posting, where the good is one the town is carrying that day;
- on a want posted for a hold carried home, which costs credits put up with the Company and no box. A neighbour carries it at the call, or the Company's carters bring it after five whistles;
- by asking a neighbour who holds the good, on a slip. This costs nothing and may not be answered, so it is offered as an alternative and never as the lead.

A box is reckoned at what it would otherwise earn, never under the day rate. Crates already on their way home are counted, so the row does not ask twice for the same hold. When only credits are wanting it says how many paid boxes are left and offers nothing new, since an open box earns them.

Over weeks 5 to 7 in each of three towns of 24, a scripted resident who followed the YOURS row finished the seven things pinned in turn, where one who took the best-paid row finished none, and earned 91 to 102 in 100 of the other's pay {model}. Working toward a pin costs a tenth of a wage at most.

## Two minutes, and an evening

A two-minute visit is the chit, the report and one box. On the first morning of a town it goes like this: pin the front door and step; see that it wants plate, which the gate does not sell for a hold home; post a want for 2 plate at 58 cr and no box in place of a carry at 44 cr and a box; leave all three boxes open. At the next whistle the chit reads 40 cr for the open box, and ox has sent a slip asking for 2 plate for his own front door.

In a scripted week 5, with a room pinned and a line in the crew, the sheet asked for a decision at 11 of 15 visits, and the other four were carries off the crew's own full dock {model}.

An evening is a visit that spends the bank. It begins the same way and then goes somewhere in person: to the bench to change a rule and run fifty trials before a hearing ([Lines](#lines)), below with the machine for brass ([The Deep](#deep)), into the Offices for punch tape ([The Offices](#offices)), or to the town to place the crates the week's postings brought home ([The town](#town)).

## What is cancelled and what is kept

What a posting earns, credits and crates, is this era's, and the Audit cancels it. What a resident brings out in person, brass and punch tape and what they become, is theirs and is kept, and so is what the town built ([Progression](#progress) has the table). Credits buy no brass or tape, and brass and tape buy nothing that goes into a hearing. Credits and crates reach the town by a crate placed, a share subscribed or a course of the monument, each under the giver's name. Because the Audit cancels every purse, a credit buys in the third era what it bought in the first, and an old resident and a new one bid with the same eight weeks of wage.

## Unsettled

- Whether a resident will choose a neighbour's want or the train over a better-paid waybill. Nobody but a script has been asked {guess}.
- A held line makes a hold a whistle. Below 10 crates its dock is carried only by a posting, and at 10 one open box takes one hold. A dock left to that sits nearly full and its crates go wherever pays best, so sending them where they are wanted is still the holder's to do.
- Rooms are cheap against the wage: a resident who follows the pin fits all five inside three weeks {model}.
- About half of the wants for a hold home are brought by the Company's carters and not by neighbours: 8 to 17 of the 18 to 25 one resident posted in three weeks {model}.
- Whether 300 cr is the right fee for a claim against a wage of about 900 cr a week.
