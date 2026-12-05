# The Tote

:::lede
The Tote is the totalisator in the Grandstand. It takes bets on any fight with a docket, pays out from the pool and passes a share of its rake to the town's chest. Every market that takes money can be used from the docket in a short visit, being present adds only free games, and on the other screens betting appears as a slip along the bottom. This is the second version, revised after review, and it has not been played {mine}.
:::

## Markets

| Market | On | Open to | Closes |
|---|---|---|---|
| Early price | A fixed price on a hearing, limited in size and set from both sides' public history before either has sealed an entry | Anyone, from the docket | When the first entry is sealed |
| The pool | Who wins a hearing, a grudge match, Saturday's bout, or the hearing at No. 1 Gate | Anyone, from the docket | When the docket closes, ten minutes before the bell |
| The treble | Three results on one day's docket | Anyone | With the first of the three |
| A standing bet | A rule set once, such as 20 on your own keeper at every hearing | Holders of the Foreman's first town ticket | Runs until stopped |
| The coupon | A free forecast of every fight on tomorrow's docket. You can copy another player's coupon in one tap. | Anyone | At the day's first whistle |
| The sweep | A free draw for everyone watching a hearing live. Your ticket is the second the fight ends, or the hazard that strikes first. | People watching live | Drawn at the bell |
| The slate | Free, during a live boss attempt in the Deep: you forecast what happens in the next beat | People watching live | Each beat |

Every market that takes a stake can be used from the docket in a two-minute visit, and because a hearing's replay is the same fight as the live showing, money does not depend on being there. The two markets that do need you present are free: the sweep's prize is a cache key or a tool use for the Deep, and the slate earns a ribbon.

The first draft had two more markets for those present, and both are gone: staking beat by beat on a friend's live fight rewarded an operator for playing badly while the friend bet against them, and letting players offer odds to each other gave one account a way to pay another.

## Prices

The early price uses the fixed-odds book that already exists in the project, run on public history. It rewards you for looking at the docket the evening before, which suits a once-a-day visitor. Once entries start to be sealed, stakes go into the pool. Until the bell the Tote shows an indicative pool price from fifty trial fights; afterwards it shows the price that the two sealed entries would have given.

A fight with money on it accepts only rule trees and graded brains as drivers, as the concept required, so that it cannot be thrown.

## Betting and planning

- You can plan a fight at any time, since the bench is on the yard and an entry can be changed until the docket closes.
- You can back your own bot but cannot bet against it.
- Betting and planning are independent of each other, and there is no penalty for leaving the Tote alone.

## The slip

The Grandstand is the only screen given over to betting. Everywhere else it appears as a slip, either on the docket or as a strip along the bottom of the screen.

On the docket, each fight carries its prices and a button for each side, so a bet is one tap and a stake.

```
DOCKET  THU 16.00  LINE 4  |  BR. 12 v BR. 31     EARLY 10/11, 11/10     [ BACK 12: 20 ]  [ BACK 31: 20 ]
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

A betting line fixed to every screen would make the pool look like the centre of the game and train players to check it, so the strip shows a price only on screens where a fight is being decided or watched.

## How the slip moves

- Every screen shows the same bets, led by whichever is relevant to that screen, as in the table above.
- A bet placed from the docket on Tuesday is in the closed row on Thursday afternoon, running at 16.00 and settled a minute later.
- The slip belongs to your account, so it is the same on a phone and on a desktop computer.
- The Shift Report posted to a crew's Discord channel carries the next docket, with a link for each fight that opens the docket at that fight. When slash commands and the embedded Activity arrive they will open the same docket and slip, and bets will still be placed only there.

## Limits

- The pool is raked 5%, a third of which goes to the town's chest.
- Early prices are limited in size, both for each fight and for each account.
- Because the Tote does not take the other side of the pool, the pool pays only when both sides have money on them. In a town too small to make a pool, the coupon and the sweep still run.
