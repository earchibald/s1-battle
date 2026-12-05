# Progression

:::lede
You advance in five lanes: your bots, yourself as operator, your standing orders, your crew and your town. Each lane works only in particular places, and what you gain in any of them stays off the hearing floor, which admits a 60-point bot and its rule tree whatever else you hold. This is the second version, revised after review by Gemini and DeepSeek, and it has not been played {mine}.
:::

## Lanes

| Lane | What advances | Where it works | At the Audit |
|---|---|---|---|
| Your bots | Your skill at building and rule-writing, since the bot stays at 60 points. Its record shows the highest class it has beaten, its plates and its fights. | Hearings, runs, the face | Bots and parts are taken; the designs and rule trees behind them are kept |
| You as operator | Tickets, and the gear in your kit | Wherever you are present, which means the Deep and the Offices | Kept, except Registered pieces |
| Your standing orders | What you may hand to a machine | Everywhere | Tickets are kept and tape readers reissued |
| Your crew | Lines held, the chart, the yard, insets | The working floors and the Deep | Taken |
| Your town | Schemes, the monument, the Minutes, the Museum | For every resident equally | The fabric stays, but its effects stop until it is rebuilt |

## Leaks into hearings

Gear, tickets, standing orders and town buildings have no effect in a hearing, which admits a 60-point bot and its rule tree. Progress made elsewhere could still reach the floor by six indirect routes, listed here with what the design does about each.

| Leak | Decision |
|---|---|
| Gear sold for credits, which buy goods, which build bots | Gear cannot be sold for credits. You can swap it for other gear or break it for brass, whose only use is servicing gear. |
| Punch tape from the Deep buying tape readers, which let standing orders spend charge that would otherwise overflow a full bank | Everyone has the same number of readers from the first day and is given the first Foreman's ticket (Same run), so punch tape cannot buy a way to spend more charge. |
| Patterns for bots found only at depth | Patterns and punch tape also drop from Company gangs on the working floors, at a rate tied to charge spent |
| Better gear meaning fewer failed descents, and so more goods per charge | The rate of goods per charge is held level across depth, but the difference in failure rates has still to be measured, so this leak stays open. |
| Charts of the Deep, which save charge | Accepted, because a chart is knowledge and knowledge is meant to be traded |
| Visiting at three whistles, which lets you spend more of the same daily charge than visiting at one | The charge bank already works this way. The free Same run ticket and equal readers narrow the gap. |

Where regions differ widely in experience, the concept's league tiers still apply and hearings between crews are matched within a tier.

## Tickets

A ticket is a certificate of competency in a trade, and tickets are the game's skill trees. Each one gives you either a new action or an exception to a rule, and the trees hold no percentage bonuses.

| Trade | Covers | Fork |
|---|---|---|
| Lampman | What aiming a lamp shows, and what you can see in a chamber | Surveyor (plans, tells, traps, hidden chambers) or Spotter (an enemy's next action and its target) |
| Fitter | Keeping machines going | Field fitter (repairs and re-arming during a fight) or Salvor (more from wrecks and caches) |
| Shot-firer | The ground: charges, stacks, props, sluices, dampers | Chargeman (plant does more, over a wider area) or Fuse-setter (plant can be reset, moved or delayed) |
| Signalman | Calls, and other people's bots | Yardmaster (calls to a party's bots, formations) or Flagman (drawing enemies on to yourself, or drawing them off) |

A fifth trade, Foreman, covers standing orders and is described in the next section. You hold it alongside the others, and it is not counted among the three on your book.

- You earn a ticket by passing its practical, a task scripted by the game on a fixed level with a supplied kit, identical for everyone and replayable. The first Shot-firer's practical is to win a fight on level 1 without your bot landing a hit.
- The first ticket in each trade can be attempted in your first two or three descents.
- Tickets are kept across eras. Past a trade's fork you hold one branch, and to take the other you surrender the one you have.
- You carry three of the four trades on your book into a descent or a visit to the Offices. In a party, the trades you carry are your role.

The first draft made you repeat an action by hand a set number of times before each practical. That was a grind which taught no skill and could be farmed in safety, so it has been removed. The Clerk trade for the Offices and the Banksman trade for logistics are cut as well: the Clerk's abilities were conveniences in a place without fights, plus a forgery ability that would have let one player cheat a region's shared goal, and the Banksman's were savings of charge.

The Shot-firer's tickets in full:

| Shot-firer | Effect |
|---|---|
| I. Handling | You may work two items of plant in one beat if both are within reach of the same refuge. |
| II. Reading the roof | Aiming the lamp at an item of plant shows what it will fall on, flood or burn. |
| III. Firing | A charge or a pin may be set to go on a later beat of your choosing. |
| IV. Heavy charge (Chargeman fork) | Plant you work also acts on the adjoining patch of floor. |
| IV. Delay firing (Fuse-setter fork) | Once a fight, an item of plant you have worked is reset. |
| V. Deputy's papers | You may work one item of plant before the fight starts. |

## Standing orders

A standing order is an instruction a machine carries out without you, and the Foreman's tickets decide which kinds of task you may hand over.

| Branch | First ticket | Second | Third |
|---|---|---|---|
| Runs | Same run: a run you have steered is saved and repeated each shift with one press. Everyone is given this ticket. | Conditions: sell when, carry on unless, turn back when | Schedules: at a whistle and on days you choose |
| The bench | Trials run by themselves when a claim is filed against you | A keeper list: which bot to field against which kind of challenger | Entries by rule up to the docket's close |
| The town | A standing bet on your own keeper | Spare crates of a good you choose go on the wall each shift | Surplus above a set number goes on the train |
| The Deep | A governor: one tool fires by a rule you set (the weld gun below 40% condition) | "Same again" may repeat for up to three beats | |

- An order costs the same charge as doing the task by hand.
- Each running order needs a tape reader in your yard. Everyone has three {guess}, reissued each era.
- The API checks the same tickets, so writing code lets you automate no more than anyone else who holds them.
- You may automate a task only after doing it yourself once.

Some tasks stay in your hands whatever tickets you hold: the first clear of any chamber or level, the decision to signal the winder, a fight at a face (apart from the one tool on a governor), a practical, fitting your kit, and any bet other than the standing bet on your own keeper. The danger in the Foreman's trade is that progress in it is measured in not playing. This list is the guard against that, keeping automation to the routine and leaving you the parts you came to play.

## Tests for the trees

The Schell book asks the following of a system like this one. The table gives the intended answer to each question and the way I would check it.

| Question | Intended answer | Check |
|---|---|---|
| Is it enjoyable to use before it is a goal? | Every ticket adds an action or an exception to a rule. | Give a tester one ticket and no objective, in their first session. |
| Are the choices real? | A fork closes its other branch, and your book carries three of the four trades. | No branch is taken by more than two thirds of players, and every trade is left off at least a fifth of books. |
| Can you see yourself improving? | The next practical is shown in your book, and a bot's certificate rises a class at a time. | Players can say what they are working toward. |
| Is the judgment fair, and do players care about it? | A practical is scripted, identical for everyone and replayable. | Players retry a failed practical. |
| Does difficulty keep pace? | Later horizons need later tickets, and classes rise with depth. | Time to clear a level stays roughly constant as players advance. |
| Does it let you play a distinct part? | The three trades on your book amount to a style of play, and gear with quirks rewards building around it. | Players describe themselves by trade. |
| Does it hurt anyone else? | Tickets and gear have no effect in a hearing, apart from the leaks listed above. | Hearing results show no relation to an entrant's tickets. |
| Does each element serve several purposes? | A ticket is a skill, a party role, a gate on automation and the API, and a title on a house. | |
| Can you hold it in your head? | Four trades, one fork each, about six tickets a trade. | Players can write out their own book from memory. |

## Groups and spaces

| With | Space | Working together on | Competing over | What advances |
|---|---|---|---|---|
| Alone | Your house, locker, book and bench | | Your own records | Tickets, gear, certificates |
| Friends, at the same time | A party in the Deep, a visit to the Offices | The level; a seal needing two signatures; plant worked from two refuges | Who carries the prize | Your own gear and shares |
| Strangers from your town | The cage list at the pit top; Saturday's sale | A pick-up descent | A tally tin at a face; the same lot | |
| Your crew | The yard, the street, the crew's chart | Lines, insets, tally tins fetched | Hearings against other crews and the Company | Lines held; the era's ambition |
| Your crew at other whistles | An inset's bench, a landing's shelf, the crew page | What you leave for whoever comes next | | |
| A rival | The bench in the square | | Whatever the last hearing was over; what was carved afterwards stays on the bench | |
| Your town | The wall, the sidings, the square, the Grandstand | Schemes, the train, the monument, the Minutes | Shares, chairs, the best-kept street | The town's fabric |
| Your region | The Deep's public works, No. 1 Gate | The gate's hearing; the Audit's last fortnight | Firsts, depth records | The era's ending |
| Every region | The railway, the towns' cup | | Monument height, the cup | |

The first draft also had lodges: guilds by trade, each with a hall, a ladder and the running of its practicals. A lodge would have been a fifth social layer competing with the crew, and letting players certify each other invites abuse, so practicals are now scripted and lodges are deferred in the Atlas. What survives is a trade's hall, which a town can found: a weekly set task and a board of times, with no members and no power to certify (see [Goals and rewards](#goals)).

Beyond crew and town there are no factions for players to join against each other, because the Company is the common opponent.

## How residents speak

Most of what residents say to one another in this book already goes through a form (a want at the gate, a bid on an article, a vote, a stock line carved on the bench), and I would make that the rule for the first version {mine}. Inside the game you pick printed lines and fill in names, places and numbers. Talk in your own words stays on the crew's Discord server, where the server's owner can deal with trouble.

| Kind of message | Where | Made from |
|---|---|---|
| An offer to trade | A want at the gate | A good, a number, a deadline |
| An invitation | The cage list, a hearing's docket, a visit to the Offices | A place and an hour |
| An acknowledgement | A stamp on any line of the Shift Report that carries a name | Three stamps: NOTED, OBLIGED, COMMENDED |
| A warning | A chalk mark on the crew's chart or a level's plan | A stock of marks: stray here, bin full, the tide turns at 16.00 |
| A mark of having been there | The bench, a name on the works plan, a plaque | A stock line, or a name built from a word list |
| A favour called in | The gate's ledger | A favour and one job from its list |
| An objection | An objection to a memo, a vote, a refused toll, a recall | The form for it |
| A recorded reason | The Minutes | A stock of reasons, with the docket line each refers to |

A stamp pays nothing. It is on the other resident's docket at their next visit, with your name.

With no free text, a town of strangers can run in the first version without anyone to police it, and the bench suggests that stock lines in the Company's forms are often funnier than what would have been typed. The cost is that whatever the forms do not hold has to be said on Discord, and two crews in one town might not share a server.

Naming is still open. A hall named in its finder's own words would mean most, but that puts free text on every crew's plan, so until conduct has rules (see the [Atlas](#atlas)) a name is built from a word list with the finder's name after it.

## Risks

- Persistent gear and tickets make a veteran better in the Deep than a newcomer. I intend that, provided it stays confined to places where one player's strength is at no other player's expense, apart from the leaks listed above.
- The competitive game is left without a personal ladder beyond a bot's certificate, which may disappoint players who want to grow there, and whether that is acceptable is your decision.
- Automation can turn a game into a schedule to maintain, and it will take a test to show whether players enjoy handing over routine or feel replaced by it.
- Four trades, a fork each and four branches of standing orders are still a large addition to an unplayed design, so the first test should need no more than one trade and Same run.
