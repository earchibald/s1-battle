# The Tote

:::lede
The Tote is the totalisator in the Grandstand. It takes bets on any fight with a docket, pays out from the pool and passes a share of its rake to the town's chest. Every market that takes money can be used from the docket in a short visit, being present adds only free games, and on the other screens betting appears as a slip along the bottom. This is the second version, revised after review, and it has not been played {mine}.

The prototype built the early price, the pool, doubles and trebles, and a slip with a ledger that balances to the credit. It did not build the standing bet, the coupon, the sweep, the slate or the strip on other screens, so the free markets for people present, which are the half of this part I care about most, are still untested.
:::

## Markets

| Market | On | Open to | Closes |
|---|---|---|---|
| Early price | A fixed price on a hearing, limited in size and set from both sides' public history before either has sealed an entry | Anyone, from the docket | When the first entry is sealed |
| The pool | Who wins a hearing, a grudge match, Saturday's bout, or the hearing at No. 1 Gate | Anyone, from the docket | When the docket closes, ten minutes before the bell |
| The treble | Three results on one day's docket | Anyone | With the first of the three |
| A standing bet | A rule set once, such as 20 on your own keeper at every hearing | Holders of the Foreman's first town ticket | Runs until stopped |
| The coupon | A free forecast of every fight on tomorrow's docket. You can copy another resident's coupon in one tap. | Anyone | At the day's first whistle |
| The sweep | A free draw for everyone watching a hearing live. Your ticket is the second the fight ends, or the hazard that strikes first. | People watching live | Drawn at the bell |
| The slate | Free, during a live boss attempt in the Deep: you forecast what happens in the next beat | People watching live | Each beat |

Every market that takes a stake can be used from the docket in a two-minute visit, and because a hearing's replay is the same fight as the live showing, money does not depend on being there. The two markets that do need you present are free: the sweep's prize is a cache key or a tool use for the Deep, and the slate earns a ribbon.

In the prototype the Tote opens a market the moment a claim is filed, without waiting for the next whistle {new}. A resident who seals a claim can turn to the Grandstand and find their own hearing priced, which is the join between the two places that I most wanted to see working. The Tote also posts a card of its own {new}: two exhibition bouts a day on the town ground between residents' machines, three on Saturday, the last of them an open challenge to your own machine. No line rides on these. The card is there so that the board always has something on it, since hearings alone came to fewer than three fixtures a day in a town of five crews {model}. For each bout the matchmaker tries five opponents and takes the closest. The Audit's claims in weeks 7 and 8 are fixtures like any other, so the Tote opens a market on each of them at the whistle it is filed {new}, and in week 8 that is two more fights a whistle on the board.

The first draft had two more markets for those present, and both are gone: staking beat by beat on a friend's live fight rewarded an operator for playing badly while the friend bet against them, and letting residents offer odds to each other gave one account a way to pay another.

## Prices

The early price uses the fixed-odds book that already exists in the project, run on public history. It rewards you for looking at the docket the evening before, which suits a once-a-day visitor. Once entries start to be sealed, stakes go into the pool. Until the bell the Tote shows an indicative pool price from fifty trial fights; afterwards it shows the price that the two sealed entries would have given.

The prototype prices differently {changed}. Its early price is not drawn from public history: it is the engine's chance from 24 trial fights between the two entries as they stand on the docket, loaded by a tenth of a standard error and a margin of 3%, and rounded down to a bookmaker's ladder so that rounding favours the book. The price shortens on a side as the book's liability there grows, and the early price closes one shift before the fight. That is a better price than history would give and a worse secret, because a price worked out from the entries tells a careful reader something about entries that are meant to be sealed.

That is a fault, and the rule is now stated outright {changed}. The Tote prices only from what any resident can read: each side's record of results, the class on a Company unit's plate, and the builds and rule trees a machine has fielded at past hearings. It never runs a sealed entry before the bell. The indicative pool price from fifty trial fights is fought between the machines as each last fielded them in public, and the price the two sealed entries would have given is shown only after the bell, as the paragraph above has it. The reason is the seal: a hearing is a duel in which each side guesses the other's entry from its history, and a price computed from the entries would hand that guess to anyone who can read a fraction. A price from history is a worse forecast, and it is the same forecast both sides are working from, which makes it the honest one. This is not yet in the prototype, which still samples the fight between the two entries as they stand.

Against a scripted punter choosing sides at random over 2,000 fixtures the book kept 11.9% of turnover {model}, which is more than the margin because of the rounding. In one simulated era the residents staked on about a thousand slips and ended some 12,900 cr down between them, with 535 cr of rake passed to the chest {model}. A book that takes that much from the town is too hungry for a game with no use for the money, and I would cut the load before anyone plays it.

Every bout runs from a seed fixed when the fixture is posted, and the prototype runs in the browser. A resident with developer tools could run the fight before the bell and bet on a certainty. This is a fault of the prototype's shape, which a server running the fight would cure, but it means nothing about betting can be learned from a prototype town with two real people in it.

A fight with money on it accepts only rule trees and graded brains as drivers, as the concept required, so that it cannot be thrown.

## Betting and planning

- You can plan a fight at any time, since the bench is on the yard and an entry can be changed until the docket closes.
- You can back your own machine but cannot bet against it. The prototype enforces this on every fixture that names an owner.
- Betting and planning are independent of each other, and there is no penalty for leaving the Tote alone.

## The slip

The Grandstand is the only screen given over to betting. Everywhere else it appears as a slip, either on the docket or as a strip along the bottom of the screen.

On the docket, each fight carries its prices and a button for each side, so a bet is one tap and a stake.

```
DOCKET  THU 14.00  LINE 4  |  BR. 12 v BR. 31     EARLY 10/11, 11/10     [ BACK 12: 20 ]  [ BACK 31: 20 ]
```

What the strip shows depends on where you are.

| Screen | The strip shows |
|---|---|
| The yard | Your own lines' next hearing with its price, and your stake if you have one |
| The bench | The fight you are preparing for: pool size and price beside your trial results |
| The town, on Saturday | The bout |
| The Grandstand | Hidden, because the whole screen is already the board |
| The works plan, the Deep, the Offices | A count of your open bets only |

The opened slip has four rows, and a bet moves down them: open, closed, running, settled. Results are kept off the strip as they settle and wait in the settled row until you open the slip, and a win on your own keeper is also reported with the hearing's result on the yard.

A betting line fixed to every screen would make the pool look like the centre of the game and train residents to check it, so the strip shows a price only on screens where a fight is being decided or watched.

## How the slip moves

- Every screen shows the same bets, led by whichever is relevant to that screen, as in the table above.
- A bet placed from the docket on Tuesday is in the closed row on Thursday morning, running at 14.00 and settled a minute later.
- The slip belongs to your account, so it is the same on a phone and on a desktop computer.
- The Shift Report posted to a crew's Discord channel carries the next docket, with a link for each fight that opens the docket at that fight. When slash commands and the embedded Activity arrive they will open the same docket and slip, and bets will still be placed only there.

## Limits

- The pool is raked 5%, a third of which goes to the town's chest.
- Early prices are limited in size, both for each fight and for each account. In the prototype one account may stake 500 cr on one fight across all its slips, the book will stand to lose at most 15,000 cr on one side, and a double or treble returns at most 10,000 cr {changed}. The limit on a fight was 50 cr until this morning, when a scripted first week was found to earn about 19,400 cr against 1,500 cr of things to buy, and prices across the game were multiplied by ten. The new limit has not been tested with play.
- Because the Tote does not take the other side of the pool, the pool pays only when both sides have money on them. In a town too small to make a pool, the coupon and the sweep still run. In the prototype a one-sided pool or a drawn fight returns every stake in full.
- A void fight returns its stakes, and that includes a fight the Audit prevented {changed}. A stake is a wager on a fight, so when there is no fight there is nothing to have lost. At the gates every slip still open is settled void and its stake goes back to the purse before the Audit clears the purse. The resident ends the era with the same nothing either way, but the slip reads "void, stake returned" and the Tote's ledger shows it kept none of the money. This is not yet in the prototype, which writes off open stakes at the Audit with the era's balances and marks the slips cleared. It does already return every stake on a fight that was posted and never fought within the era, and on a drawn fight.
- Each Monday the prototype posts a tipsters' table naming the resident who finished furthest ahead on the week {new}. It pays nothing.
