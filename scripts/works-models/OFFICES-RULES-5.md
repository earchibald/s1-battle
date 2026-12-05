# The Offices: rules for the paper prototype (fifth version)

You are visiting the offices of a dead factory with a small robot, your tender, beside you. The office machines are still at work and a night watchman still walks the floor. You are there to bring things out: papers, blueprints, furniture, wage packets, and from the back office one prize.

## The visit
- A department is a row of rooms. Room 0 is a landing with the lift and the watchman's cubby. Room 3 is a second landing with its own lift. Room 6 is the back office. Room 2 has a side store, room 7.
- A visit belongs to your crew. Crew members can come in together or one after another, and can split up. Rooms stay as the last person left them.
- Charge: 6 to clock in, and 2 for each room you personally have not been in before. Your first turn in a room is free; each further turn you play there costs 1. Walking costs nothing more.
- For scale: the same charge spent sending a robot to haul goods earns about 25 a charge.

## How a visit ends, and your pay
Each person's visit ends in one of three ways.
- You walk out: `leave` on either landing. You keep everything you carry.
- Your time card fills up. It has 6 boxes and every turn you play fills one. The clock on the second landing (`clock`, once each) adds 2 boxes. With a full card you can still walk and do free things but cannot play a turn. The watchman walks you to the lift, and you keep everything you carry, as soon as you say `leave` (in any room), or he comes into your room, or a turn starts in your room.
- You are shown out: the watchman's torch finds you. You keep only your wage packets and what you sent up a tube. What was in your hands falls to the floor.

Pay is the worth of everything you sent up a tube, plus your wage packets, plus (unless you were shown out) everything in your hands, your pockets and on your tender. An article's worth is the number in brackets after its name.

## Time and the watchman
- Time moves one tick whenever anybody plays a turn or walks from one room to the next. People walking together make one tick.
- The watchman walks his round: from the back office out to his cubby, a room a tick, two ticks sitting down, then back in again. You always see where he is and which way he is walking.
- Anything LOUD brings him: he walks to that room, listens for a tick, then goes back to his round.
- In a room (not his cubby) his torch falls on one spot each beat. Anyone at that spot and not in cover is shown out. A tender cannot shield you from him, and he takes no notice of tenders. If anyone in your crew has read his book (`board`, on a landing), you see where the torch will fall before you plan. A LOUD noise while he is in the room swings the torch to where the noise came from for the rest of the turn.
- Nobody walks out of a room he is in: a turn must be played there first, and he moves on when it is over. While he is in a room with somebody, nobody elsewhere can walk or play a turn until that turn has been played.
- A turn with him in the room costs no charge and no box of your card if you only `hide` or `stay` and your tender does nothing.
- If you walk into the room he is walking out of, you pass in the doorway and nothing happens. Room 0 is always safe.

## A turn
- A room has a few named spots (FLOOR). You are always at one of them (the first, when you walk in), and you go to whatever you act on.
- A turn is three beats. Everyone in the room commits a plan: one action per beat for each person, and one action for each tender on a beat you choose. Then the beats play and nothing can be changed. Anyone in the room not named in the plan hides, and it is still a turn for them. A plan with a mistake in it is not played and costs nothing.
- On each beat: tenders that shield, hold or lift are in place first; then the machines move; then people act; then tenders that force, use a tool or carry.

## Machines
- A machine has a round: a spot for each beat. Before every turn there is one chance in three that one machine in the room is running rough: on one of the three beats it will be one spot to the side of its round. A lamp of 2 or more shows which machine, but not which beat.
- A LOUD noise in the room moves every machine's round on by a beat, so what you knew is out of date.
- At the spot you stand on: the mail cart, floor polisher and franking machine knock you flat (you lose that beat, drop what is in your hands, and it is LOUD); the shredder takes one paper (a document, blueprint or form) out of your hand for good; the commissionaire stands in the way, so nothing at his spot can be searched, stamped or signed on that beat.
- You learn a round by reading the record kept in the room, or from the best lamp in the room: lamp 3 shows the first machine's round as you walk in, lamp 4 all of them, lamp 5 also the next room before you pay to enter.

## Cover
- Every room except room 0 has one or two pieces of cover, each at a spot, each hiding one person.
- `hide` or `hide <cover>` takes you to a free piece of cover. In it, nothing can knock you, rob you or find you. On the beat you get in, the watchman sees you if his torch is on that spot. You stay in while you go on choosing `hide`, into later turns as well. Any other action brings you out.
- If two people want the same cover, the one named first in the plan gets it and the other takes any that is free. With none free you stand where you are, in plain view.
- `stay` or `stay <spot>`: do nothing, in plain view, at a spot of your choosing.

## A person's actions (one a beat)
- `read <record>`, `search <thing>` (one drawer), `take <article>` (from the floor).
- `stamp <thing>` (uses a stamp from your pocket), `sign <thing>`, `operate time clock`.
- `feed <machine>` (uses a punch card; the machine leaves for good).
- `shoulder door` (LOUD; each shoulder adds 1 against the door's force, alone or with a tender forcing it on the same beat), `help <person>` (adds 1 to their tender's force that beat), `hide`, `stay`.

Hands hold 2 articles. Stamps and punch cards go in your 2 pockets. The prize takes both hands and does not go on a tender. Keys go on a ring the crew shares. Something found with no room for it falls to the floor.

## A tender's actions (one a turn)
- `shield <person>`: take what the machines do to them on that beat. Each machine taken uses one plating; with none left it will not shield.
- `hold <machine>`: hold it still for that beat. Free if the tender's force is more than the machine's push; uses one plating if equal; fails, and uses one plating, if less.
- `force door` or `force <sealed thing>`: opens it if force is at least the number shown. LOUD.
- `tool door` or `tool <sealed thing>`: a saw cuts a door lock, or anything whose seal says "saw it" (LOUD). A jack adds 2 to force and is silent. A horn sends the watchman to another room: `tool <room number>`.
- `carry <article>`: pick up a one-hand article from the floor.
- `lift`: only with the watchman in the room. It takes one pass key off his ring, which opens any one door, once. It uses one tread. With no tread left the keys jingle and his torch comes round to your spot.

Tread: that many of a tender's LOUD acts in a visit make no noise. Being knocked flat is always LOUD.

## Doors, seals and wage packets
- A shut far door opens if its key is on the ring (found in a drawer; the door says in which room), or with a pass key, force, a jack, a saw or shoulders. Once open it stays open.
- A sealed thing lists what its seal needs: a stamp; two signatures (from two different people, or one signature and a stamp of its own); the room's time clock punched by anyone. When the seal has everything, it opens. The seal also gives the other way in, if there is one.
- A seal that asks for two signatures holds a wage packet. When the seal is finished, the packet is split equally among everyone whose signature, stamp or clock punch is on it. It is paid at once and is yours whatever happens afterwards. If the thing is sawn or forced open instead, the packet pays nobody.

## Free things (no turn, no tick)
- Anywhere: `give <article> to <name>`, `load <article>` (between your hands and your tender), `drop <article>`.
- On a landing: `tube <article>, <article>, <article>` (3 a person from each landing; furniture, cash, keys and the prize do not fit), `clock`, `leave`, `shelf <article>` (puts it on the shelf or takes it off; the shelf holds 4 things, and they stay for whoever comes next), and `board`. The board gives the watchman's book and the pending file: for every room anyone has been in, which sealed things remain and what each still needs, the drawers not yet searched, and what lies on the floor.
- Each landing shows a directory: every room by name with roughly what it holds, and what the strongroom's seal needs.

## Commands
`S` is your state file. Give the full path to `offices5.py`. Names of things and articles may be shortened to their first three letters or more.

    python3 offices5.py new  S <seed> ann=fixer              start alone
    python3 offices5.py new  S <seed> ann=fixer,bob=porter   start as a pair
    python3 offices5.py join S cal=trolley                   another crew member arrives at the lift
    python3 offices5.py show S ann                           the room ann is in
    python3 offices5.py plan S plan.txt                      play one turn
    python3 offices5.py go   S ann,bob on 2                  walk on to room 2
    python3 offices5.py go   S ann on 3 key                  the same, using a pass key on the door
    python3 offices5.py go   S ann back                      walk back one room
    python3 offices5.py do   S ann tube blueprint, ledger page
    python3 offices5.py do   S bob give stamp to ann

`plan.txt` names the people playing this turn, who must be in the same room. A tender's line is a beat number and one action.

    ann: read desk diary / search desks / hide kneehole desk
    ann tender: 2 shield ann
    bob: sign strongbox / stay aisle / search filing cabinet
    bob tender: 1 hold floor polisher

Tenders, each built to the same budget (the trolley is the free issue one):

    trolley   carry 2, plating 1, force 1, lamp 1, tread 1, no tool
    porter    carry 4, plating 2, force 3, lamp 1, tread 1, jack (1 lift)
    sneak     carry 1, plating 1, force 1, lamp 4, tread 3, saw (2 cuts)
    fixer     carry 2, plating 1, force 2, lamp 2, tread 2, saw (3 cuts)
    lantern   carry 2, plating 2, force 1, lamp 5, tread 1, horn (1 blast)
    shover    carry 1, plating 3, force 4, lamp 1, tread 0, jack (2 lifts)
    herald    carry 2, plating 1, force 2, lamp 2, tread 2, horn (3 blasts)
