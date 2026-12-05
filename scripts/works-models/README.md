# Paper models for The Works

These are design models for the larger game the arena is meant to become a part of. They are not game code and nothing imports them. Each plays a set of draft rules with scripted players so that a starting number can be checked before anyone builds on it. Python 3, standard library only.

| File | Plays | Run |
|---|---|---|
| `offices5.py` | A call on the Offices, fifth version: cover that hides one person, a free turn spent hiding from the watchman, machines that run rough, pass keys, a card that fills, wage packets on seals with two signatures. Playable by hand as text; rules for a player are in `OFFICES-RULES-5.md`. `offices5_sim.py` plays it with scripted visitors, alone and in pairs, and prints pay for each charge. | `python3 offices5.py new S 7 ann=fixer,bob=porter`, then the commands in the rules; `python3 offices5.py smoke 300`; `python3 offices5_sim.py 300` |
| `offices4.py` | A call on the Offices, fourth version of the rules: three counts a round, one move for a tender, the night watchman on a round. Playable by hand as text. Rules for a player are in `OFFICES-RULES.md`. | `python3 offices4.py new S 7 mara=sneak,ox=porter`, then `show`, `plan`, `go`, `do`; `python3 offices4.py smoke 300` for a crash test |
| `offices2.py` | The second version, kept because it has scripted visitors and a Monte Carlo table (`mc`). Its rules were found wanting: a tender guarding on every count made the machines irrelevant. | `python3 offices2.py mc 1500 1` |
| `town_model.py` | The town's wall: a building as 72 slots, residents of five habits placing crates, shares and bonds. | `python3 town_model.py 400 1` |
| `deep_model.py` | A scouting run into a generated wing: pipes, tells, ground graded by depth, what a scout banks and how often it is stopped. | `python3 deep_model.py 3000 1` |
| `trade_model.py` | Trade on the working floors, first version of the rules: fixed rates, finite docks and bins, a feed ring of five goods, a Monday sheet, a goods train. Scripted players who repeat a saved run, read the board, chase dated lots, book them, load the train, pick from a book of four runs, or carry one fallback. | `python3 trade_model.py 4 12 2.0 1.5 15` for the town sizes; add `auto` for the saved-run comparison and `auto half` for the half rule at docks |

A scripted player is not a person. These say whether a number is in the right country. They do not say whether anything is fun.

The measurements made in the arena itself are separate and are TypeScript: `scripts/companion-fights.ts` (30-point fights), `scripts/difficulty-ladder.ts` (graded opponents), `scripts/hearing-formats.ts` (duels against four on the floor), and `scripts/delve-face.ts` (a fight in the Deep with an operator giving one order every five seconds: playable by hand as text with the rules in `FACE-RULES.md`, and measured with scripted operators by `measure`).
