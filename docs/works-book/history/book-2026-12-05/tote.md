# The Tote

:::lede
The Tote is the totalisator in the Grandstand. It takes bets on any fight with a docket, pays out from the pool and passes a share of its rake to the town's chest. Every market that takes money can be used from the docket in a short visit, being present adds only free games, and on the other screens betting appears as a slip along the bottom. This is the second version, revised after review, and it has not been played {mine}.

The prototype built the early price, the pool, a slip with a ledger that balances to the credit, the strip along the bottom of the other screens, and the standing bet for the Foreman's ticket that the ticket office issues (see [Progression](#progress)) {changed}. It built doubles and trebles too and has taken them off the slip until there is a server, for a reason given under Prices. The coupon, the sweep and the slate are not built, so the free markets for people present, which are the half of this part I care about most, are still untested.
:::

## Markets

| Market | On | Open to | Closes |
|---|---|---|---|
| Early price | A fixed price on a hearing, limited in size and set from both sides' public history before either has sealed an entry | Anyone, from the docket | When the first entry is sealed |
| The pool | Who wins a hearing, a grudge match, Saturday's bout, or the hearing at No. 1 Gate | Anyone, from the docket | When the docket closes, ten minutes before the bell |
| The treble | Three results on one day's docket. Off the slip in the prototype until there is a server | Anyone | With the first of the three |
| A standing bet | A rule set once, such as 50 cr on your own machine in each fight it stands in | Holders of the Foreman's first town ticket | Rides on your presses until stopped |
| The coupon | A free forecast of every fight on tomorrow's docket. You can copy another resident's coupon in one tap. | Anyone | At the day's first whistle |
| The sweep | A free draw for everyone watching a hearing live. Your ticket is the second the fight ends, or the hazard that strikes first. | People watching live | Drawn at the bell |
| The slate | Free, during a live boss attempt in the Deep: you forecast what happens in the next beat | People watching live | Each beat |

Every market that takes a stake can be used from the docket in a two-minute visit, and because a hearing's replay is the same fight as the live showing, money does not depend on being there. The two markets that do need you present are free: the sweep's prize is a cache key or a tool use for the Deep, and the slate earns a ribbon.

In the prototype the Tote opens a market the moment a claim is filed, without waiting for the next whistle {new}. A resident who seals a claim can turn to the Grandstand and find their own hearing priced, which is the join between the two places that I most wanted to see working. The Tote also posts a card of its own {new}: two exhibition bouts a day on the town ground, three on Saturday. No line rides on these. The card is there so that the board always has something on it, since hearings alone come to about 2.4 fixtures a day in the yard's check {model}. Under the rule of [Neighbours](#neighbours) that a name is a person, a neighbour's machine goes on the card only if its owner looked in at the whistle the card was drawn, and the Company fills every other place with its own units under its own name {changed}. For each bout the matchmaker tries five opponents among the machines entered and takes the closest by the catalogue. Saturday's last bout is an open challenge, posted empty. It becomes a fight only when a resident presses Enter, on the Tote's panel or on the docket line that offers it with what it pays, and the Company then sends the unit of Classes C to F that makes the closest match. Your own machine goes on the card no other way. Understudies enter by habit at a whistle they look in. In an era at 24 people the card held 116 bouts, of which 2 were the Company's units alone, and understudies entered 4 open challenges {model}.

The bout that one resident asks of another on a slip is a different thing. It is fought on the town ground with nothing on it, its result is seen only by the two of them, and the Tote takes no money on it ([Neighbours](#neighbours)). The Audit's claims in weeks 7 and 8 are fixtures like any other, so the Tote opens a market on each of them at the whistle it is filed {new}, and in week 8 that is two more fights a whistle on the board.

The first draft had two more markets for those present, and both are gone: staking beat by beat on a friend's live fight rewarded an operator for playing badly while the friend bet against them, and letting residents offer odds to each other gave one account a way to pay another.

## Prices

The early price uses the fixed-odds book that already exists in the project, run on public history. It rewards you for looking at the docket the evening before, which suits a once-a-day visitor. Once entries start to be sealed, stakes go into the pool. Until the bell the Tote shows an indicative pool price from fifty trial fights; afterwards it shows the price that the two sealed entries would have given.

The prototype first priced differently {changed}. Its early price was not drawn from public history: it was the engine's chance from 24 trial fights between the two entries as they stood on the docket, loaded by a tenth of a standard error and a margin of 3%, and rounded down to a bookmaker's ladder so that rounding favours the book. That was a better price than history would give and a worse secret, because a price worked out from the entries told a careful reader something about entries that are meant to be sealed.

That was a fault, and the rule is now stated outright {changed}. The Tote prices only from what any resident can read: each side's record of results, the class on a Company unit's plate, and the builds and rule trees a machine has fielded at past hearings. It never runs a sealed entry before the bell. The indicative pool price from fifty trial fights is fought between the machines as each last fielded them in public, and the price the two sealed entries would have given is shown only after the bell, as the paragraph above has it. The reason is the seal: a hearing is a duel in which each side guesses the other's entry from its history, and a price computed from the entries would hand that guess to anyone who can read a fraction. A price from history is a worse forecast, and it is the same forecast both sides are working from, which makes it the honest one.

The prototype now keeps to the rule {changed}. A first attempt priced from the catalogue of stock patterns alone, reading no build at all, and lost 14 to 21% of turnover even to a punter choosing sides at random, because a resident's own build is not the catalogue's. The early price is now the engine's chance from 24 trial fights between each machine as it last fought in public: a Company unit as its plate says, and a machine never yet seen in public as issued, moved by its certificate where that is above Class F. It never runs a sealed entry. Each machine's form is kept beside the price: every fight it has fought in public, how it ended and what the floor did to it. The simulated punters read that form and move the book's chance by how far a machine has run ahead of what the catalogue expected, so a careful reader can beat the price, which is what form is for. After the bell the board says what a price made from the two entries would have been. A machine of your own crew that has been refitted since it last fought in public takes no stake from its crew, and a slip on it is void if it is refitted before the bell, because the price is a price on the machine the public has seen. The price still shortens on a side as the book's liability there grows.

Against a scripted punter choosing sides at random over 2,000 fixtures the morning's book kept 11.9% of turnover {model}, which is more than its margin because of the rounding. A book that takes that much from the town is too hungry for a game with no use for the money. The margin was cut to 2% and is now 6%, because a chance taken from 24 trial fights is itself uncertain, and a punter gains more on the side the trials sold short than he loses on the other. On 2,000 bouts of the town ground the book now keeps 2.4% against a random punter and 0.3% against one who reads form, and loses 0.2% against the best legal line, form read and value only {model}. The form book moved a careful reader's chance more than 5 in 100 off the price on 45% of bouts. Skill earns a small edge, and the limits below keep it small. In an era at 24 people the house kept 239 cr and 29 cr of rake went to the chest {model}.

Every bout used to run from a seed fixed when the fixture was posted, and the prototype runs in the browser, so a resident with developer tools could run the fight before the bell and bet on a certainty. The economy check's scripted bettor who did that took 1,780 cr in three weeks at no charge {model}. The Tote now keeps a tape, a running hash of the town's state at every whistle and of every slip as it is struck {new}. Its own bouts have no seed until their bell, when one is drawn from the town as that whistle left it. Hearings and the Audit's claims are fought by other places before the Tote's turn, so they take a new seed each time the tape moves until their entries are sealed, and then the seed is drawn for the last time and nothing moves it {changed}. A hearing is sealed when the yard's docket closes, three shifts before the bell, and an Audit claim a whistle before. The early price and the pool on that fight shut at the same whistle. A resident who reads the save can work the seed out and can do nothing with it. The red team had shown that a 1 cr slip elsewhere used to move a hearing's seed, and slipping until the forecast was a win took a resident's hearings from 7 won in 10 to 11 in 11. With the seal, 160 such slips turned no hearing {model}.

One road stays open. A copied save can strike a slip, sound the whistle, and go back if it lost. A reloaded treble paid several times its stake, so the Tote takes singles only until there is a server {changed}. A reloaded single pays about its stake again, and under the limits below the red team's reloader took about 237 cr a week on seed 7 {model}. A server that holds the save and draws the seed at the bell closes it (see [Building it for real](#server)).

A fight with money on it accepts only rule trees and graded brains as drivers, as the concept required, so that it cannot be thrown.

## Betting and planning

- You can plan a fight at any time, since the bench is on the yard and an entry can be changed until the docket closes.
- You can back your own machine but cannot bet against it. The prototype enforces this on every fixture that names an owner.
- Betting and planning are independent of each other, and there is no penalty for leaving the Tote alone.
- The standing bet never goes on by itself {changed}. In the prototype its stake of 25, 50 or 100 cr goes on each priced fight of your machine still taking money at the moment you press something of yours (a claim, a Stand, an entry, a slip) or a box of yours is settled at the whistle, once a fight. A hearing's box does not count, since the yard put it there. A standing order must not make the visit for you (see [Progression](#progress)).

## The slip

The Grandstand is the only screen given over to betting. Everywhere else it appears as a slip, either on the docket or as a strip along the bottom of the screen.

On the docket, each fight carries its prices and a button for each side, so a bet is one tap and a stake.

```
DOCKET  THU 14.00  LINE 4  |  BR. 12 v BR. 31     EARLY 10/11, 11/10     [ BACK 12: 100 ]  [ BACK 31: 100 ]
```

What the strip shows depends on where you are.

| Screen | The strip shows |
|---|---|
| The yard | Your own lines' next hearing with its price, and your stake if you have one |
| The bench | The fight you are preparing for: pool size and price beside your trial results |
| The town, on Saturday | The bout |
| The Grandstand | Hidden, because the whole screen is already the board |
| The works plan, the Deep, the Offices | A count of your open bets only |

The prototype's strip keeps to the first and last rows {new}. On the yard and the docket it leads with your next fight and its price, everywhere else it is a count of open bets, and opened it shows four rows, named open, closed, fought and paid where this part says running and settled. The bench and the Saturday town are not treated apart.

The Tote is no longer a tab {changed}. In the [Verdict](#verdict)'s 165 whistles one bet mattered, the one on the resident's own machine, so the prices went where the fights are: each hearing's row on the yard, and each Audit claim's, carries the early price, a one-press bet, the form and a way to the rest. The Grandstand, with the town ground's card, your bets and the tipsters' table, opens as a sheet over the yard. Every pairing the public can see is now priced ahead in a table of 4,186 prices, each exactly the engine's chance, and the Tote's check fails if the table is stale, so the Tote's work fell from 5.0 s to 0.38 s for 30 whistles {model}.

The opened slip has four rows, and a bet moves down them: open, closed, running, settled. Results are kept off the strip as they settle and wait in the settled row until you open the slip, and a win on your own keeper is also reported with the hearing's result on the yard.

A betting line fixed to every screen would make the pool look like the centre of the game and train residents to check it, so the strip shows a price only on screens where a fight is being decided or watched.

## How the slip moves

- Every screen shows the same bets, led by whichever is relevant to that screen, as in the table above.
- A bet placed from the docket on Tuesday is in the closed row on Thursday morning, running at 14.00 and settled a minute later.
- The slip belongs to your account, so it is the same on a phone and on a desktop computer.
- The Shift Report posted to a crew's Discord channel carries the next docket, with a link for each fight that opens the docket at that fight. When slash commands and the embedded Activity arrive they will open the same docket and slip, and bets will still be placed only there.

## Limits

- The pool is raked 5%, a third of which goes to the town's chest.
- Early prices are limited in size, both for each fight and for each account. In the prototype one account, the person's or an understudy's, may stake 100 cr on one fight across all its slips and 300 cr in a week, about a third of an ordinary week's pay; no slip returns more than 300 cr, so 100 cr goes on at up to 2/1 and a longer price takes less; and the book will stand to lose at most 3,000 cr on one side of one fight, which is what 24 residents at the limit on one side at evens would owe and a little more {changed}. The limits went from 50 cr to 500 cr a fight when prices across the game were multiplied by ten, and came down again when [the visit](#visit) cut what the Company pays to a tenth. None of them has been tested with play.
- Understudies stake only at a whistle they look in, from their own purses, and keep 40 cr back. In an era at 24 people they struck 395 slips {model}.
- Because the Tote does not take the other side of the pool, the pool pays only when both sides have money on them. In a town too small to make a pool, the coupon and the sweep still run. In the prototype a one-sided pool or a drawn fight returns every stake in full.
- A void fight returns its stakes, and that includes a fight the Audit prevented {changed}. A stake is a wager on a fight, so when there is no fight there is nothing to have lost. At the gates every slip still open is settled void and its stake goes back to the purse before the Audit clears the purse. The resident ends the era with the same nothing either way, but the slip reads "void, stake returned" and the Tote's ledger shows it kept none of the money. The prototype wrote off open stakes at the Audit until this afternoon, and now returns them {changed}. A stake leaves the purse when the slip is struck and leaves the Tote's books only when it is paid, lost or returned, so nothing is written off at any whistle.
- Each Monday the prototype posts a tipsters' table naming the resident who finished furthest ahead on the week {new}. It pays nothing.
