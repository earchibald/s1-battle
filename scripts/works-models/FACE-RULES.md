# The face: rules for the operator

Your machine fights a Company unit on the chamber floor. It drives itself. You sit in a refuge at the edge of the floor with a lamp, a little kit, and the levers for some of the chamber's plant.

## The beat

A beat is five seconds. Each beat you aim the lamp at one machine and do one thing. Then five seconds of the fight are played and you are shown the floor again.

The fight ends when one side has no machine left. If both sides are still standing at 3:00 (36 beats) it is judged on condition: the machine with the larger share of its condition left takes the face.

## Before the bell: the refuge

| Refuge | Plant you can work from it |
|---|---|
| A, south gallery | burners, west cutter, east cutter |
| B, north gallery | pit lever, kick plate, live plates |

The floor is 20 m square. Your fusee reaches 12 m from the middle of your refuge's wall. You cannot change refuge once the fight has started.

## What you can do in a beat (one of these)

Calls. Free, as often as you like. A call holds for the beat; after it the machine goes back to its own judgment unless you call again.

- `press`: go at the unit.
- `back`: fall back from it.
- `hold`: stop and stay facing it.
- `switch`: only when there are two units. Mark the other unit and go at it. Calls are aimed at the marked unit.
- `wait`: say nothing. The machine does as it sees fit.
- `same`: last beat's call again. If last beat was not a call, this is `wait`.

Tools. Scarce.

- `weld`, the weld gun, 2 charges: repairs your machine by 8% of its full condition, never above full.
- `fusee`, 2 of them: stalls the lamped machine for the beat. A stalled machine cannot drive or work its weapon. A machine with a good gyro comes round sooner. It goes at whichever machine your lamp is on, your own included, and that machine must be within reach.

Plant. Each item can be worked once in a fight. It is live for that beat only, and it acts on any machine that is there, yours as much as theirs. No machine sees it coming or steers round it.

- `burners`: the row of floor burners south of centre. A machine on a burner takes 12 a second and is set alight for a couple of seconds after.
- `cutw`, `cute`: the west and east cutters, saws that come up through slots in the floor. A machine on the slot takes 14 a second and is knocked about.
- `pit`: the pit lever. The trapdoor against the north wall is open for the beat. A machine over it goes down and is out.
- `kick`: the kick plate, just north of centre. It is armed for the beat and throws the first machine onto it towards the north wall: a short flight, a hard landing, a moment stalled.
- `plates`: the live plates, one each side of the pit. Each is armed for the beat and discharges once into the first machine onto it: 8, and a stall of about a second and a half.

Figures are before armour. A machine has 350 or 400 points of condition and its armour takes off up to a third of a blow.

## The chamber's own cycle

The same plant also runs on a timer of its own, whatever you do. The CHAMBER line says what is due in the coming beat. The machines know the timer and keep clear of it when they can.

## The lamp

Free, every beat. Which lamp you carry is fixed when the fight is made.

- Stores lamp: the exact condition of the lamped machine. Any other machine reads as a word: sound (over 75%), marked (over 50%), damaged (over 25%), failing.
- Deputy's lamp: what the lamped machine will do in the coming beat if you wait.

The reading on the screen is for the machine you lamped with your last order. Before the first beat the lamp is on the unit.

## The screen

The sketch is the floor from above, north at the top, one square 1 m across and 2 m down. `Y` is your machine, `U` the unit (`1` and `2` when there are two), `*` two machines in one square. `H` is the pit, `P` the live plates, `K` the kick plate, `C` the cutters, `b` the burners. `A` or `B` on the frame is your refuge. Under it: each machine's place, condition and distance; the lamp; the plant in your reach and who is standing on it; your kit; the chamber's cycle; what happened last beat.

## Commands

```
npx tsx scripts/delve-face.ts new <statefile> [--seed N] [--scenario aisle|hall|pair] [--bot saw|torch|spinner|hammer|ram|flipper|grabber] [--lamp stores|deputy]
npx tsx scripts/delve-face.ts refuge <statefile> A|B
npx tsx scripts/delve-face.ts show <statefile>
npx tsx scripts/delve-face.ts beat <statefile> --lamp own|unit|unit2 --do wait|same|press|back|hold|switch|weld|fusee|burners|cutw|cute|pit|kick|plates
```

`<statefile>` is any file name; `new` creates it. `--seed` picks the fight: the same seed, bot and scenario always start the same way. `aisle` and `hall` have one unit, `pair` has two. If `--lamp` is left off a `beat`, the lamp stays where it was. An order that cannot be carried out is refused and costs nothing.
