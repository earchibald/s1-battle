# Lines and hearings

:::lede
The arena's rules are untouched here. This part changes what surrounds a fight, and its main change is hearing days, which replace the concept's rules for absent crews. It also gives a crew with no rivals the Company to fight, and it is where runs on the working floors are now described.
:::

## Company-held lines

At the first whistle of an era every production line is held by a Company gang: one or more Company units of that line's class, guarding it on standing orders. You take a line by beating the gang's unit on that line's floor.

That gives a crew of three fights in its first hour, with no need for rival crews or simulated neighbours. Each line carries a class plate that shows the gang's strength before you file (see [Opponents](#opponents)). Gangs get stronger with distance from your yard, so distance sets the difficulty and you can see in advance which lines are beyond you.

You can claim a Company line at any whistle. If several crews claim the same line at the same whistle, each fights the Company's unit in its own duel, and the line goes to the crew that won fastest. I rejected putting all the claimants on one floor, for reasons measured under Format of a hearing below.

## Hearing days

When your crew takes a line you choose its hearing day, which is one whistle of the week, for example Thursdays at 16.00. The rules are:

- Claims against the line can be filed at any time and are all heard on its hearing day. The line cannot change hands between hearing days.
- If no crew has filed when the docket closes, the Company files with a unit of the line's class, so every line you hold is defended once a week.
- You can change the keeper and edit its rules until the docket closes, ten minutes before the whistle. The challenger's entry is sealed until the bell. Past builds and rule trees stay public, so only the day's entries are hidden.
- You can adjourn a line's hearing by one week, once per era per line.

| Rule in the concept | With hearing days |
|---|---|
| Every line open to challenge at every whistle | One hearing a week, at an hour the holder chose |
| A crew counts as away after three silent whistles | Removed |
| One hearing a day against an absent crew, half its lines sealed, the away tin, cold claims at half output, a free rematch within six whistles, mothballing after 21 shifts | One adjournment per line per era |
| A rota of three keepers with one drawn by the seed, to blunt a challenger who has studied the keeper | Both entries sealed until the bell |
| Tea upkeep that rises with each line held | One hearing a week per line, against at least a Company unit of that line's class |

The cost of hearing days is that a line changes hands at most once a week, eight times an era. A crew cannot sweep a district overnight, and raiding a sleeping crew mostly drops out, taking with it some of the opportunism that games of this kind run on. A hearing also becomes a fixed appointment, though your bot still fights whether you log in or not, which keeps the concept's promise that ownership does not depend on attendance. I think the trade is right: a small crew can keep an appointment it set for itself, and people can gather to watch a fight that has a set time {mine}. The Schell reader proposed the rule and it has not been played.

## Format of a hearing

A hearing is a duel: one keeper, one challenger, both entries sealed until the bell.

The concept's own measurement showed what goes wrong when the challenger enters second. Against a challenger who has studied it and sends the best stock counter, a lone keeper wins 9 to 13% of the time {measured}. The Schell reader proposed holding hearings as four-bot matches, the format the arena was balanced for. I measured that proposal with stock builds, 480 matches per pairing and two seeds {measured}.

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

- Tonight: the next item on your docket, such as a hearing at 16.00.
- This week: the scheme on the town's wall, and the lines you intend to hold on Sunday.
- This era: the ambition your crew picked on day one from five options (hold three lines at the Audit, reach No. 1 Gate, raise the tallest monument course, complete the Minutes, top the roll of shares).

## The yard

The most hands-on work in the game is at the bench, where you edit a rule, run fifty trial fights and see the win rate move. The concept kept the bench on a separate page for long sessions. It now sits on the yard, under the hearing it applies to.

```
THE YARD  |  Branch 07  |  Shift 112  |  Next whistle 3h 41m  |  Charge 62/120
DOCKET    Line 9 hearing, 16.00 today  |  Claimant: Company (Class D saw)
          Keeper: TIN OPENER  (Trials: 31/50 v Class D saw)
          [ Bench ]  [ Change keeper ]
RACK      TEA BREAK  hauler, ready       STOCK NO. 3  issue, ready
BOARD     coolant: 14-C 33 (now)  |  16-B 38 (1 shift ago)  |  17-A 43 (3 shifts ago)
WALL      Tram Shed  |  41/72 crates  |  wanted: plate, windings
[ New run ]  [ Same run: coolant west ]  [ No. 2 Shaft ]  [ Town ]
```

A run's result is shown as the robot moving along its route on the map, with the log beside it, and any fight your orders started plays at once at high speed. A loss ends with one line giving the rule that failed and the second at which it failed:

```
0:31  TIN OPENER answered Order 4 ("close on hot blade"), pit open to rear. Put out.
```

## Runs on the working floors

A run is one robot sent out from the yard onto the working floors, which lie above the Deep and where people do not go. Hauling and charting are one action with different loads: a hauler carries goods from a dock to a bin, and a scout carries its log home. What the goods are worth and who wants them is in [Trade](#trade).

```
RUN  |  TEA BREAK (hauler)  |  Hall 14-C  |  Load 20/20 coolant  |  Range 3 halls
        [12-C]──[14-C]──[16-C]      east:  conveyor, coolant, hum
                   │                south: pipe, brine, damp, score marks
                [14-D]              bin here: cells line, room for 20, pays 45
LOG       1 bin sighted  |  2 halls charted  |  unfiled
[ East ]  [ South ]  [ Sell 20 here ]  [ Stand over ]  [ Return to yard ]
```

- A run costs 6 charge to send, 4 for each new hall and 1 for each hall already on your crew's chart {guess}.
- The robot stops at each hall. The log shows the hall, its ways on and up to two tells for each way, depending on the robot's sensors, and you choose a way on, a sale, or the return to the yard.
- A run can be left where it stands and picked up later in the shift. At the whistle the robot rides the last tram home with whatever it is carrying.
- At a bin a hauler can sell what the bin has room for, or stand over, which means waiting there until the next whistle has drawn the bin down, at a cost of 1 charge. The board in the yard shows what your crew last saw at each dock and bin and how old the sighting is.
- What a robot has seen is unfiled until it reaches the yard. A robot that is wrecked or runs dry leaves a tally tin in the hall with its log and its load, and any crew's robot can pick that up.

The working floors are built from a pattern book. Each kind of goods has a pipe running from the line that makes it to the lines that take it as feed. A hall's code gives its wing and its distance out, and the same few wing plans recur across districts. A paper model of a generated wing found that a scout following the pipe banks about 1.8 times what a wandering one does {model}. In the same model no other tell changed a scout's result until ground was graded by depth. For that reason tells on the working floors are limited to the ones that change a choice: hum (a line running), quiet where the code says a line should be (a line gone cold), score marks (a stray), fresh oil (another crew's traffic) and dust (ground no robot has crossed this era).

The first standing order every player holds is Same run (see [Progression](#progress)). A run you have steered by hand is saved in your crew's run book with its route and its conditions, and one press sends it again at the same charge. The yard's board prices every run in the book at today's sightings, so the daily two-minute visit is a choice among those, a new run steered by hand, or the bench.

The first draft had relay posts that set how far from home a robot could be steered. Gemini called the posts a tax, since a crew had to haul goods to buy the right to steer, and objected that a run which switched from steering to written orders halfway was two games in one visit. I have cut the posts, so a robot can be steered as far as its range allows. Whether hauling holds up as the main daily action is the open question of the [Trade](#trade) part.

## First three visits

The concept described no first session, and its sample visit ended with you losing a skirmish for "◈ +1 and a repair bill". The first three visits are now scripted:

1. Beat a Class A Company unit on Line 0, the yard's own line, with your issue bot (roughly a 90% win rate {guess}). Watch the fight, take the line's plate, and collect its output at the next whistle.
2. Open the bench on that replay, edit the rule flagged in the foreman's note, check how the fifty trials shift, and send one run.
3. Return to a line that has paid, a Company claim filed for your first hearing day three days ahead, a crate in your load, and an open slot on the town's scheme.

Junctions charge no toll on issue bots during your first week.

## Stakes

A lost hearing costs roughly 13% of a bot's value. Town assets cannot be lost, a visit to the Offices risks only that visit's haul, and winning grants no power advantage. Stakes this mild may not bring people to a hearing. That can be tested on the current arena straight away: run the same docket once at half stakes and once at double, then see which session people talk about afterwards.
