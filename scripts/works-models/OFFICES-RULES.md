# The Offices: rules for the paper prototype (fourth version)

You are paying a call on the offices of a dead factory, with a small robot, your tender, beside you. Management went decades ago and the office machines are still at work. You are there to bring things out: papers, blueprints, furniture, and from the back office something nobody else has.

## The call
- A department is a row of rooms. Room 0 is a landing with the lift and the night watchman's cubby. Room 3 is a second landing. The back office is room 6. Room 2 has a side store (room 7).
- The call belongs to your crew. Crew members can come in together or one after another, and they can split up. The rooms stay as the last person left them.
- It costs you 6 charge to clock in and 2 for each room you personally have not been in before. Your first round in a room is free; every further round you play in that room costs 1. Walking costs no charge.
- Walk out by a lift (on a landing) and you keep everything you carry. Be shown out by the watchman and you keep only what you sent up a tube.
- For scale: the same charge spent sending a robot to haul goods earns about 25 credits a charge.

## Time, and the night watchman
- Time moves one tick whenever anybody plays a round, and whenever anybody walks from one room to another. (Two people walking together is one tick.)
- The watchman walks his round: from the back office out to his cubby by the lift, a room a tick, a sit-down of two ticks in the cubby, then back in to the back office, and round again. You always see which room he is in and which way he is walking.
- Anything loud turns him off his round. He walks to the room the noise came from, a room a tick, listens there for a tick, then takes up his round again.
- When he is in the room with you (not the cubby), he shines his torch on one spot each count. Anyone standing at that spot and not hiding is shown out. A tender cannot shield you from him. If anyone in your crew has looked at his book on a landing (`board`, free), you see where his torch will fall this round before you plan. A loud noise while he is in the room swings his torch to where the noise came from for the rest of the round.
- You cannot walk out of a room he is in until you have played a round there. Hiding is safe. Room 0, where his cubby is, is always safe.
- Your time card has 6 boxes. Every round you play fills one (walking does not). Punching the clock on the second landing gives you 2 more boxes. When the card is full you are on overtime: every round you play, he is told where you are and comes for that room.

## A round
- A room has a few named spots. Things stand at spots. You are always standing at one of them (the door, when you walk in), and you stay where you last did something.
- A round is three counts. Everyone in the room commits a plan first: one action per count for each person, and ONE action for each tender, on a count you choose. Then the three counts play. Nothing can be changed in between.
- On each count the machines move first, then people act, then tenders.
- A machine has a habit: a spot for each count. One count in six it is a spot to one side of its habit instead. Noise in the room throws its habit out of step, and what you knew is then out of date. What a machine does when it reaches the spot you are standing at depends on its kind:
  - a knocker knocks you flat: you lose that count, drop what is in your hands, and the crash is loud;
  - a taker takes one paper (a document, a blueprint or a form) out of your hand, for good;
  - a commissionaire stands in the way: nothing at his spot can be searched, stamped or signed on that count.
- You learn a habit by reading the thing in the room that records it (it helps from the next round), from your tender's lamp (lamp 3 shows the first machine's habit as you walk in, lamp 4 all of them, lamp 5 also shows you the next room before you pay to enter), or by being hit.

## What you can do on a count
- `read <thing>` · `search <thing>` (one drawer; a locked thing has a plate saying what it wants) · `take <article>` (from the floor; you go to where it lies)
- `operate time clock` (some plates want it) · `stamp <thing>` (uses a stamp from your pocket; on a plate that wants two signatures and has one, a stamp can stand for the second) · `sign <thing>`
- `feed <machine>` (a punch card from your pocket; you go to the machine, so pick a count when you are sure where it is; it leaves for good)
- `shoulder door` (loud) · `help <person or tender>` (adds 1 to their force this count)
- `hide`: you do nothing, and nothing can knock you, rob you or find you this count.
- `stay`: you do nothing, standing where you are, not hidden.
Hands hold 2 articles. A stamp or a punch card goes in a pocket (2 pockets). The prize takes both hands. Keys go on a ring the whole crew shares.

## What your tender can do (one thing a round, on the count you choose)
- `shield <person>`: stand in front of them for that count and take whatever machines do there. Each machine it takes is a knock, and a tender takes only as many knocks in a call as its number. After that it will not shield.
- `hold <machine>`: hold a machine still for that count. Free if the tender's force is more than the machine's push; costs a knock if they are equal; fails (and costs a knock) if less.
- `force door` or `force <locked thing>`: by strength, if the plate lists a force number. Loud.
- `tool door` or `tool <thing>`: a saw cuts a door lock, or anything whose plate says "saw it" (loud). A jack adds 2 to force and is silent. A horn throws a noise into another room: `tool <room number>` sends the watchman there.
- `carry <article>`: pick something up off the floor.
- `lift`: only when the watchman is in the room: take the ring of keys off his belt. It needs one of the tender's quiet acts. With the ring, every door in the department opens for your crew. Without a quiet act to spend, the keys jingle and his torch comes round to you.
A tender's quiet acts: that many of its loud acts in a call make no noise.

## Free things (no round, no tick)
Anywhere, between rounds: `give <article> to <name>` · `load <article>` (between your hands and your tender) · `drop <article>` (on a landing it goes on the shelf; a crew-mate picks it up with `shelf <article>`) · `station` (leave your tender holding this room's far door open for the rest of the call).
On a landing only: `tube <article>, <article>, <article>` (3 a person from each landing; furniture, cash, keys and the prize do not fit) · `clock` (second landing only) · `board` (the watchman's book) · `leave`.

## Doors and plates
- A shut far door opens if its key is on the ring. The door tells you whether its key is in that room or kept in another one (the room before it, or the store). Otherwise: force, a jack, a saw, or the watchman's ring.
- A locked thing's plate lists what it wants: a stamp, two signatures, somebody clocked in on this room's time clock. When it has everything it opens. The plate also gives the other way in, if there is one.

## Commands
`S` is your state file. Use the full path to the script.

    python3 offices4.py new  S <seed> <name>=<tender>[,<name>=<tender>]
    python3 offices4.py join S <name>=<tender>
    python3 offices4.py show S <name>
    python3 offices4.py plan S plan.txt
    python3 offices4.py go   S <name>[,<name>] on <room number>
    python3 offices4.py go   S <name>[,<name>] back
    python3 offices4.py do   S <name> <free action>

`plan.txt` names the people playing this round (they must be in the same room; anyone there who is not named hides, and it still uses a box of their card):

    mara: read desk diary / search desks / search filing cabinet
    mara tender: 2 shield mara
    ox: search side cabinet / hide / search filing cabinet
    ox tender: 3 force door

Tenders, each built to the same budget (the trolley is the free issue one):

    trolley   carry 2 · knocks 1 · force 1 · lamp 1 · quiet acts 1 · no tool
    porter    carry 4 · knocks 2 · force 3 · lamp 1 · quiet acts 1 · jack x1
    sneak     carry 1 · knocks 1 · force 1 · lamp 4 · quiet acts 3 · saw x2
    fixer     carry 2 · knocks 1 · force 2 · lamp 2 · quiet acts 2 · saw x3
    lantern   carry 2 · knocks 2 · force 1 · lamp 5 · quiet acts 1 · horn x1
    shover    carry 1 · knocks 3 · force 4 · lamp 1 · quiet acts 0 · jack x2
    herald    carry 2 · knocks 1 · force 2 · lamp 2 · quiet acts 2 · horn x3

The worth of every article is shown in brackets after its name.
