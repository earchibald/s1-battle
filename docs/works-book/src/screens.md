# Screens

:::lede
This part shows what a resident looks at. The game is seven places behind seven tabs, under a strip that is the same on every screen, with a few sheets that open over a place and shut again. It matters to a resident because every rule in the other parts is met here as a row to read or a button to press, and a first visit is spent on the first of these screens and nowhere else.

The screens set in type below are copied from the page as it stands, word for word. Their spacing is approximate.
:::

## The frame

Every screen has the same four parts, from the top down.

| Part | Holds |
|---|---|
| The strip | The town's name, the date, the day's three whistles as lights, the week as pips, credits, charge, the crew, and the whistle |
| The hooter | One line of the town's news, with whoever caused it in brackets |
| The tabs | The seven places, numbered, each with a short mark when something there wants attention |
| The place | Whatever the open tab shows |

This is the strip on the first morning of a town:

```
THE WORKS     Era 1, Week 1, Monday 06.00  [x][ ][ ]    CREDITS   CHARGE   CREW        [ SOUND THE WHISTLE ] W
GATEHOUSE  ?  WEEK 1 OF 8   M T W T F S S               100 cr    27/81    Branch 07   27 charge arrives at the whistle.
HOOTER   Nothing on the hooter this shift or last.
1 DOCKET   2 THE YARD   3 THE TOWN train 0%   4 THE DEEP   5 THE OFFICES   6 TICKETS   7 STATE OF THE WORKS
```

The three lights are the day's shifts, with the present one lit. The row of days is the week, and the pips beside WEEK 1 OF 8 are the era. Charge has a slim gauge under its figure. Brass and punch tape join the strip once a resident holds some, so a newcomer is not shown two counts of nothing.

The hooter shows the first sentence of one public notice and steps through the others: "Head Office, second mark. (Head Office)   Monday 06.00   1 of 5".

The `?` beside the town's name opens the help sheet. Any name on any screen opens that resident's card.

In the prototype: a line at the foot of the page says the town is saved in the browser and gives three buttons, New town, Keep a copy and Read a copy in, with the town's number. [The prototype](#prototype) says what they do.

## The seven places

| Key | Tab | What is there |
|---|---|---|
| 1 | DOCKET | The day sheet, the Shift Report, the ambition, the Induction card and the slips from neighbours. Every whistle brings a resident back to it. |
| 2 | THE YARD | The twelve lines, their hearings and claims, and the bench where the machine is built. Each hearing's row carries the Tote's prices. |
| 3 | THE TOWN | The wall, the train, the resident's house, the meeting hall and the chest. |
| 4 | THE DEEP | The cage, and below it the plan of a level and the fights at its faces. |
| 5 | THE OFFICES | The briefing sheet for the department on the rota, and the floor once clocked in. |
| 6 | TICKETS | The ticket office: the book of tickets, practicals, brass plates and an entry paid for a neighbour. |
| 7 | STATE OF THE WORKS | The pit-top board: the mains and the weekly say on them, the town's counts, strays, and the Audit in weeks 7 and 8. |

A tab carries a mark when there is something to see: a count on the docket, "2 today" on the yard for hearings, "train 100%" on the town, "stray" on the State of the Works.

Trade and the Tote are not places. Carrying is done from the day sheet, and its full detail is a sheet called "The whole board". Betting is done from a hearing's row in the yard, and its full detail is a sheet called "The Grandstand". Both are described under Sheets, below.

## The whistle and the chit

Everything in the town is settled at a whistle. When one has sounded, the date on the strip moves on a shift, the hooter takes the new notices, and a chit comes out under the strip:

```
WHISTLE   Week 1, Monday 14.00                                             [ PUT IT AWAY ]
POSTING   TIN OPENER carried 2 cells off the Company's 17-A dock to the gate. 40 cr paid
          out (the box was open: the Company's waybill at the call).
CHARGE    27 to 54, 27 in.
CREDITS   100 cr to 140 cr, 40 cr in.
POSTED    12 notices. The Shift Report has them.
```

The chit has a row only for what moved. A full bank reads "81. The bank is full." A hearing won adds a row, ARTICLES, naming what is now the resident's to keep. At the last whistle of an era a row headed AUDIT says the era is closed and what the purse now holds.

The chit goes by itself after about seven seconds, longer when it has more rows, and stays while the pointer is on it. The Shift Report on the docket has everything it said.

In the prototype: the clock does not run, and the whistle is the button at the right of the strip or the W key. Unsettled: what stands in the button's place when the works sounds the whistle by the real clock. The time to the next whistle is the obvious thing.

## The docket

The docket is the first screen and the one a short visit never leaves. It has a row of papers across its head: DOCKET, REGISTER, NOTICE BOARD and LETTER OF ENGAGEMENT. A newcomer sees the Register and the notice board folded together as OTHER PAPERS.

The day sheet is at the top. This is a newcomer's on the first morning:

```
DAY SHEET | Monday
            14.00                         22.00                         TUE 06.00
YOU         Open: the Company's waybill   Open: the Company's waybill   Open: the Company's waybill
mara        .                             .                             .
ox          .                             .                             .
len         .                             .                             .

YOURS       Nothing pinned.                                                          [ PIN ONE ]

FOR 14.00, ONE OF
LEFT OPEN   The Company's waybill at the call, 24th of 24. The best now pays 60 cr; an
            earlier name may take it first.
            Pays: about 60 cr
THE TOWN    The Friday train leaves Friday 22.00, Week 1, with 0 of 6 plate. Load 2 on it
            from the gate, 40 cr out. They pay 106 cr if it leaves full and 32 cr if it
            leaves short.                                               [ POST IT FOR 14.00 ]
OR          the whole board | go below | the Offices

A machine does one job a shift. A posting costs no charge. Your crew sees this sheet, and
nobody else until the whistle. 24th of 24 on the call at 14.00: where two ask for one
waybill, the earlier name has it.
```

The resident's row is first and the crew's rows are under it. A box that is filled names its posting in a few words: "below, Level 1", "the train, plate", "HEARING, Line 23-B". The offers under the sheet are for the first open box. LEFT OPEN has no button because leaving the box is the act. A third offer, headed YOUR CREW or A NEIGHBOUR, appears when there is one. What each row means is in [A visit](#visit).

With something pinned, the YOURS row says how far along it is and lays out the ways to what it lacks:

```
YOURS       The front door and step: 0 of 2 grit, 0 of 4 plate in store, 100 of 110 cr.
            Post a want for 2 plate carried home, 58 cr put up and no box. A neighbour
            carries it at the call, or the Company's carters bring it in five whistles.
            After it: 0 of 2 grit, 2 of 4 plate in store, 42 of 110 cr
            Or: the 17-B dock at the call, 24th of 24, 44 cr out and a box | the 7-A dock
            at the call, 24th of 24, 50 cr out and a box | the 23-A dock at the call,
            24th of 24, 56 cr out and a box
            keep it | take it down                               [ POST THE WANT, PLATE ]
```

Under the day sheet comes the Shift Report for the last whistle:

```
SHIFT REPORT | Week 1, Mon 14.00
your posting, 3 about you, 1 on the hooter, 16 lines posted             EARLIER   LATER

YOURS       TIN OPENER carried 2 cells off the Company's 17-A dock to the gate. 40 cr paid
            out (the box was open: the Company's waybill at the call).
            Since the whistle before: credits 100 cr to 140 cr.
ABOUT YOU   len filed a claim for your crew on Line 7-A (plate) with FLATIRON, heard
            Monday wk 2 14.00.                                                [ COMMENDED ]
            The inset on Level 1 is thrown. mara of Branch 07 is first in the town.
                                                                              [ COMMENDED ]
            mara of Branch 07 passed the practical for Lampman I. The ticket is struck.
            The first in the town this era.                                   [ COMMENDED ]
HOOTER      Level 1 inset thrown by mara of Branch 07, the first in the town.
Your neighbours and the town: 12 lines.                                            [ OPEN ]
```

Each deed of a neighbour's has a stamp beside it to press. EARLIER and LATER turn to other whistles' reports. A PASSED section and THE WEEK IN THE TOWN print only on the whistles that have something for them.

The rest of the docket is a column of rows, each one line long until it is opened:

| Row | Its one line | Opened |
|---|---|---|
| AMBITION | "None taken for Era 1. 5 on offer, each paid when its last step is done." | The five, each with its steps and a button to take it |
| INDUCTION | "0 of 8. Next: file a claim on a line" and what it pays | The eight first jobs, each with a button to its place |
| SLIPS | "1 to you, 0 of yours open (two at a time)." | Each slip with its answering buttons |
| YOURS IN HAND | Credits, crates, brass, punch tape, the crew's lines and the machine | The same at length, and the plate for the front door |
| YOUR NEIGHBOURS | The crew's lamps, the peg board and the carriage clock | Each in full |
| THE WEEK AHEAD | The dated things coming: Monday's count on the mains, the train | The list |
| MORE YOU COULD DO | "6 this shift, 5 this week, 2 this era." | Every open thing with its pay and its charge, best pay for the charge first |

In weeks 7 and 8 a card headed THE AUDIT stands above the day sheet when the resident's machine could save a line: which line, when it is heard, both machines' form against the Audit's unit, and a button to the yard.

## The yard

The yard has two faces, LINES AND HEARINGS and THE BENCH.

```
THE YARD    [ LINES AND HEARINGS ]  [ THE BENCH ]

DOCKET
Claim, Line 7-B heard Tuesday 22.00. Entry: your TIN OPENER (saw) against Company gang,
Class B ram. Form 78%.
[ TIN OPENER 1/5 ]  [ GANGER 7B 10/3 ]  pool empty  [ FORM ]  [ MORE ]
DOCKET OPEN UNTIL TODAY 22.00                     [ ASK A CREW-MATE TO STAND ]  [ WITHDRAW ]

YOUR MACHINE
ON THE BENCH   TIN OPENER, a saw                                              [ THE BENCH ]
ITS SHEET, YOUR CREW'S MACHINES AND THE RECORD

LINES TO CLAIM
No line can be claimed by your crew just now.

ALL TWELVE LINES
HOW A CLAIM IS HEARD
HEARINGS POSTED AND RESULTS
```

The two buttons with prices are the Tote. A press on one strikes a bet at the stake last chosen, FORM shows each machine's last five fights, and MORE opens the Grandstand at that fight. Before a claim is filed, LINES TO CLAIM is a table of the lines the crew may file on, each with what it makes, when it is heard, the machine's form there and a FILE A CLAIM button. The last three rows are closed folds: the full table of twelve lines, the rules of a hearing, and the calendar with every result and a WATCH button to see the fight again.

Filing opens a short form over the yard: the charge, the fee or that it is waived, a crew-mate to ask to stand, and one button to seal and file.

A stray denned beside a line has a row of its own with a button to fight it for 9 charge. In weeks 7 and 8 a panel headed THE AUDIT gives the town's count of lines, each Company claim on the calendar with a button to stand a machine for it, and the lines the Company has taken with a button to take one back.

The bench opens on three facts about the machine: its name and kind, its points spent of 60, and its certificate. Four folds hold the rest: its build sheet, the workbench with parts and the rule card and trials, the form guide, and the shed.

## The town

The town opens on one line of what is due, a fold for the drawing of the wall, and three buttons: THE SCHEME, THE TRAIN and YOUR HOUSE. A fold headed TOWN BUSINESS holds the meeting hall and the chest.

```
THE TOWN
Gatehouse. The Friday train leaves Friday 22.00, Week 1. Town business costs no charge.

THE WALL: 0 OF 19 SCHEMES STAND
[ THE SCHEME ]  [ THE TRAIN ]  [ YOUR HOUSE ]
TOWN BUSINESS

FIRE STATION | SCHEME 1 | 0/48 CRATES
OPEN      7 plate, 9 grit
ON HAND   nothing
Nothing in your store fits an open place. The scheme wants 7 plate, 9 grit.
THE TOWN. The Fire Station wants 9 grit. Carry 2 home from the gate, 36 cr out. Placed,
they put your name on its roll.
[ CARRY 2 GRIT HOME AT MONDAY 14.00 ]  [ CARRY 2 GRIT HOME AT MONDAY 22.00 ]

THE ROLL | WHO BUILDS THIS WEEK
Your share of the Fire Station: 0 of 2 crates placed this week.                    [ PIN ]
FIRE STATION      plan 48 crates. Cut for 24 hands: 48 crates, 2 a share.
joss      0 of 2   held for you to Thursday 22.00.
pim       0 of 2   held for him to Thursday 22.00.
mara      0 of 2   held for her to Thursday 22.00.
```

The roll goes on to name every resident. The wall, opened, is a drawing of three terraces of bays with each scheme in its place and each street's crates in the street's colour. The train is a table of the order by good, with what a full train and a short one pay. The house shows the street with its four doors, what the resident keeps, the rooms, and the neighbours.

## The Deep

At the pit top the Deep is the cage: where it rides to, what the ride costs, which box of the day sheet the visit takes, and one button to go down. Eight folds hold the rest, from what the level pays to who keeps each level.

Below, the screen has two halves. On the left is the section of the shaft, twelve levels in four horizons with a class plate on each, and a slate of what has happened on this descent. On the right is the plan of the level: the chambers charted so far as boxes joined by passages, the cab at its place, and uncharted chambers as dashed boxes holding a question mark and a sign. Under the plan are the cab's ledger and the choices at this chamber:

```
CAB       cells 18/18  |  Stores lamp  |  weld gun 2  |  fusees 2  |  spent 8 charge
MACHINE   TIN OPENER  |  condition 100%  |  faces won 0
CARRIED   nothing
BANKED    nothing

THE LANDING | THE FORK
GO ON                     WHAT THE LAMP SHOWS
[ SOUTH ]                 not charted: a lit hatch
[ EAST ]                  not charted: quiet
HERE                      WHAT IT PAYS
[ SIGNAL THE WINDER ]     Up with everything you carry and everything banked.
```

At a face the plan gives way to the fighting floor seen from above, with the orders for the coming beat beside it. [The Deep](#deep) describes that screen.

## The Offices

Before a visit the Offices show a briefing sheet for the department open that night: what is worth going for, the time card, the watchman, and the floor drawn as a row of rooms. Under each room is roughly what it holds and when the watchman is due there.

```
BRIEFING SHEET: ENQUIRIES                                                       14.00 BOX
WHAT YOU ARE AFTER   About 240 cr at the hatch in all, the most in room 6, the back
                     office. Furniture and the prize go on your mantelpiece.
YOUR TIME CARD       12 boxes. A turn fills one, and so does each room you walk into.
                     Keep enough to walk back to the lift.
THE WATCHMAN         He walks his round a room a tick. Under each room the plan says, in
                     blue, when he is due there.

0 LIFT LANDING    1 GENERAL OFFICE     2 ACCOUNTS OFFICE    3 SECOND LANDING
LIFT              about 30 cr,         about 20 cr,         LIFT
tube, shelf,      1 sealed             1 sealed             tube, shelf
cubby             due in 5, 9 ticks    due in 4 ticks       CLOCK +5 boxes
due in 6 to 8                                               due in 3 ticks

[ CLOCK IN AT ENQUIRIES: 6 CHARGE ]
You have 27 charge. With the fixer. The visit takes the 14.00 box on your day sheet.
```

The row of rooms runs on to room 7. Once clocked in, the same row stays at the top with the caller and the watchman marked on it. Below it are the time card, a plan of the room the caller is in, the three beats of the coming turn with the tender's one act, and what is carried. Four folds hold the full sheet, the other floors, the town's papers and the other callers.

## Tickets and the State of the Works

The ticket office opens on the resident's book of tickets and the four trades, each ticket with what it gives, its practical, its fee and a button to enter. A resident with no brass sees one line saying that a ticket is entered for with brass and that brass comes up from the Deep, with the rest folded.

The State of the Works is the pit-top board. A ledger at its head gives each main's setting and the count so far, with any stray abroad. Under it each main has a panel: its setting, who opened it to the town, a button for each way a say can be given, and a table of what each setting does on the working floors, in the town, in the Offices and in the Deep. In weeks 7 and 8 a panel headed THE AUDIT counts the whistles to the gates and lists what each crew holds, the Company's claims on the calendar, and the three resolutions with a GIVE MY SAY button on each.

Until a resident has thrown the inset on Level 3 the place says so in one line and shows nothing else.

## Sheets

A sheet opens over the place and is shut with CLOSE or the Esc key. The place under it is not changed.

**The whole board** opens from the day sheet's OR row and from a line's row in the yard. It lists every offer for the open boxes by asker, under THE COMPANY, YOUR CREW AND NEIGHBOURS and THE TOWN, each with a POST button, then the resident's place on the call and a table of their last postings as settled. Four folds hold the works plan with every dock and bin, wants and favours and gifts, the store and the gate, and the schedule of rates.

```
THE WHOLE BOARD                                                                    CLOSE
Era 1, Week 2, Sunday 14.00. Every offer for an open box on your day sheet, by asker. A
posting is settled at its whistle with everyone else's, in the order of call, and costs
no charge.

FOR   [ 22.00, open ]  [ MON 06.00, open ]  [ MON 14.00, open ]
THE COMPANY                Carriage at the gate, 40 cr a hold. Always open.      [ POST ]
YOUR CREW AND NEIGHBOURS   Your crew and your neighbours ask nothing.
THE TOWN                   The Railway Halt goes up next. Carry 2 grit home from the
                           gate, 36 cr out, to lay as its footings under your name.
                                                                                 [ POST ]
OR                         go below | the Offices
You are 8th of 24 on the call at 22.00. A waybill two machines ask for goes to the
earlier on the call.

YOUR POSTINGS, AS SETTLED
THE WORKS PLAN                   every dock and bin
WANTS, FAVOURS AND GIFTS         favours held and owed; give crates to a neighbour
YOUR STORE AND THE GATE          0 of 48 crates in store
THE SCHEDULE OF RATES            this week and next
```

**The Grandstand** opens from the yard. It has four faces: THE BOARD, with every fight on the card, each machine's last five results, its early price and its pool; YOUR BETS, in four groups headed OPEN, CLOSED, FOUGHT and PAID, with the week's book; NEIGHBOURS, the tipsters' table for the era with a button to follow one of them; and RESULTS.

A resident's open bets also run in a bar along the foot of the docket and the yard while a fight of theirs is near. The bar is tagged BETS, opens to the same four groups, and has a button to the Grandstand.

In the prototype: that bar does not appear on any screen, although the help sheet describes it.

**A resident's card** opens when a name is pressed.

```
PERSONNEL | RESIDENT'S CARD | GATEHOUSE
MARA
Branch 07. Lamp lit.
YOUR CREW
BETWEEN YOU       seen by the two of you. The Audit does not clear it.
Crew              A crew-mate, Branch 07. A machine goes into a hearing on its owner's
                  press and no other way.
Owed              Nothing either way.
MACHINE           BRADAWL, flamethrower, stock pattern, 48 of 60 points.
CREW              Branch 07, Gasworks Row
TRADE             night clerk, in the Offices after hours
ON THE DOOR       Nothing fixed.
PINNED            Nothing pinned.
FIGHTS AND BETS   No fight of theirs in the form book and no bet at the Tote this era.
THIS ERA          Nothing counted under this name yet.
HOLDS             Branch 07 holds no line.
A SLIP TO MARA    Printed slips only. Two open at a time, and one to any one neighbour.
```

The six slips follow, each with a SEND button, and a last row to shut the door to that neighbour.

## The picture at the gates

At the last whistle of an era the town's picture is put up over the screen as a sheet, once the chit has gone. It is headed "THE GATES ARE SHUT: ERA 1".

```
THE TOWN'S PICTURE, ERA 1
Taken at the gates when the Audit closed Era 1. It is kept for the two eras after.

Era 1. 3 of 12 lines held at the gates. The town went into the Audit with 9. The Company
filed 51 claims: 37 held off, 14 lost.

YOURS
joss, Branch 07. On the books. No deed entered.
YOUR CREW'S LINES        None at the gates.
YOUR MACHINE STOOD       At no claim of the Audit's.
CANCELLED AT THE GATES   924 cr and 3 crates.
KEPT                     0 brass, 0 punch tape, 0 tickets, 0 articles and 4 pieces of kit.
```

Below that the picture has, in this order: a table of the twelve lines with who holds each at the gates and whose machines stood for it against the Audit; the wall, with the schemes topped out; the monument, course by course with the givers' names; the chairs founded; what was resolved for the next era; what was cancelled and what was kept; the firsts; and a table of every resident with their crew and their best deed of the era. The button at the foot reads PUT THE PICTURE AWAY, and under it: "It stays on the docket and at the yard."

## The help sheet and the letter

The help sheet is headed "How this works". It is seven short sections of plain text: the clock, the day sheet, charge, the seven places, the other residents, keys, and keeping the town.

The letter of engagement is the first thing a newcomer sees, before the docket. It is four sheets on the Personnel Department's paper.

| Sheet | Headed | Says |
|---|---|---|
| 1 | LETTER OF ENGAGEMENT | The street, the branch and the crew-mates by name, and that the Company holds each of the twelve lines until a crew wins it |
| 2 | YOUR MACHINE | The machine issued, and that it does one job a shift |
| 3 | THE WHISTLE, THE DAY SHEET AND YOUR CHARGE | The three whistles, the three boxes, charge, and that an open box is worked while the lamp is lit |
| 4 | WHERE TO LOOK | The docket, the Shift Report, the pin, slips, the Induction card and the Audit |

The newcomer signs at the foot of the fourth sheet with a name of up to 12 letters, in lower case as the town writes names. It is not changed afterwards. A button on every sheet turns straight to the last one. The letter stays on the docket to be read again.

## A newcomer's first week

For a resident's first 21 whistles each place shows what can be acted on and folds the rest to one closed row each, so that a first hour meets fewer new words. The docket shows the day sheet, the ambition and the Induction card, with four closed rows. The ticket office and the State of the Works each show one sentence. Nothing is locked: a fold opens when it is pressed.

## At phone width

A two-minute visit is meant to be made on a telephone. On a screen 700 pixels wide or narrower the layout changes in three ways.

- The strip stacks into thin rows: the title, the town and the help button; the date and the three lights; the week; credits, charge and crew; and the whistle as a button the full width of the screen. The hooter's line is left out when it has nothing to say.
- The tabs leave the top and become a fixed bar of seven marks along the foot, labelled DOCKET, YARD, TOWN, DEEP, OFFICES, TICKETS and STATE.
- The day sheet keeps its three columns and shortens the words in each box.

The figures below were taken by a script driving the page at 390 pixels wide and 844 high {model}.

| | At 390 by 844 |
|---|---|
| The strip | 157 pixels high on a quiet shift, 201 with a line on the hooter. It scrolls away with the page, so the whistle is at the top of the page and not always in reach. |
| The tab bar | 58 pixels, fixed at the foot |
| The first screen after the letter is signed | The day sheet, PIN ONE and the first POST IT button are all on it without scrolling |
| The chit | 217 pixels high, about a quarter of the screen, fixed just above the tab bar |
| A place as a newcomer sees it | One to three screens tall |
| A place with every fold open | The yard 4 screens, the town 5, the docket 9, the State of the Works 10, the ticket office 11, the Offices 14 |
| Sideways | No place scrolls sideways as a whole. Wide things scroll inside their own panel: the table of lines, the drawing of the wall, the roll, the Offices' row of rooms, the settings tables of the mains, and the works plan on the whole board, which is nearly three screens wide. |
| A face | The fighting floor stays at the top, 351 pixels high, and the orders scroll under it. A first face plays from the bell to its end card with nothing scrolling sideways. The order buttons are 38 pixels high. |

Three faults stand at this width.

- With the bench's form guide open, its table runs off the right of the screen and the whole page becomes 615 pixels wide.
- Buttons outside a face are 22 to 29 pixels high, which is small for a thumb.
- The lettering on the three drawings is too small to read: about 6 pixels high on the wall, 5 on a level's plan and 4 on the Offices' plan of a room.

Unsettled: whether a visit to the Offices or a session at the bench is something to offer on a telephone at all, given that the workbench alone is eight screens long and the Offices' sheets are longer.
