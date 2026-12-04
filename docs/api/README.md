# S1 Arena API

One API for everything a player, a script or a model can do in S1 Arena: read the season, bet on it, design a
bot and enter it, and drive a robot directly in a match.

<!-- repo-only -->
| File | What it is |
| --- | --- |
| [`openapi.yaml`](openapi.yaml) | The HTTP API, OpenAPI 3.1. 51 operations. |
| [`asyncapi.yaml`](asyncapi.yaml) | The WebSocket API, AsyncAPI 3.0. Three sockets (seat control, spectating, the live feed), 33 message types. |
| [`index.html`](index.html) | Both of the above and this guide as one browsable page. Built by `npm run api:docs`. |

`npm run api:lint` checks both specs with the standard linters. With the server running, the page is served at
`http://localhost:8787/api/docs/`. The specs load unchanged into Swagger UI, Redoc, Postman and code generators.

`npm run v1:check`, `npm run match:check`, `npm run realtime:check` and `npm run discord:check` exercise the
server over HTTP and WebSocket: accounts, keys, seasons, design and betting; lockstep matches; the realtime
clock and the three sockets; sign-in and the Discord commands.
<!-- /repo-only -->

## Status

The house server serves both halves at `/api/v1`: the HTTP API, and the three sockets (seat control,
spectating, the live feed). Every HTTP operation and every socket message is marked:

| Mark | Meaning | HTTP operations | Socket messages |
| --- | --- | --- | --- |
| `live` | Served at this path under `/api/v1`, as written | 49 | 32 |
| `partial` | Served, but something written here is missing. Its "Missing" line says what | 2 | 1 |
| `proposed` | Specified here, not served | 0 | 0 |

All 51 HTTP operations answer, and all 33 message types are sent or taken. What is missing:

| Where | What is missing |
| --- | --- |
| `POST /matches` | `assists.hazardAvoid` on a `direct` seat. It is answered 400 |
| `POST /seasons/simulate` | `brain: trained`. Seasons simulate on the rule tree only |
| `rejected` on the seat socket | `seq` on a refusal made at a decision point (`not_installed`, `not_available`) |
| The watch socket | Season fixtures. They are played inside one step of the house, so there is nothing to watch live; their ids are answered 4404 |

The house's state (users, the ledger, the season in play) and the identity store (sign-ins, keys, sessions) are
kept across a restart. Matches, socket tickets and the feed's event numbers are not.

The older `/api/bet/...` routes still answer for clients written against them: register, me, bot, season,
bets, leaderboard, audit and advance. They are a second face on the same house, so a wallet or a market reads
the same on both. They take the registration token only, and their errors carry no `code`. An operation's
"Also at" line names its older route.

## The four surfaces

| Surface | Read | Drive |
| --- | --- | --- |
| **Seasons** | Table, fixtures, results, entrants and builds, seed commitments | Enter a bot; advance the season or set its clock (admin); simulate a whole season statelessly |
| **Betting** | Markets, live prices, your bets and wallet, the leaderboard, the audit | Place a bet |
| **Design** | The rules catalog, stock builds, derived stats for any build | Check a build, enter it, replace it, withdraw it |
| **Matches** | World state, senses, events, replays, timing reports | Create a match, send intents or motor commands, step it, fork it |

## Quick start

Against a local server (`npm run dev`):

```bash
# 1. Register. The token is shown once.
curl -s localhost:8787/api/v1/users -H 'content-type: application/json' \
  -d '{"handle":"pit-boss"}'
# {"ok":true,"userId":"u-3fa91c07b2d4","handle":"pit-boss","token":"9b1c…","balance":1000}
TOKEN=9b1c…

# 2. Read the season: table, the open round, markets and prices.
#    On a new server `markets` is empty until the first pricing run ends (`pricing` turns null).
curl -s localhost:8787/api/v1/seasons/current -H "authorization: Bearer $TOKEN"

# 3. Prices for the winner of Week 1 Match A, with the most you could stake on each bot.
curl -s 'localhost:8787/api/v1/markets?id=s1/w1a/win' -H "authorization: Bearer $TOKEN"

# 4. Bet 25 credits on one of those four bots, refusing anything shorter than 1.50.
curl -s localhost:8787/api/v1/bets -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"key":"my-first-bet","marketId":"s1/w1a/win","selectionId":"RIPSAW","stake":25,"minPrice":150}'

# 5. Enter a bot for the next season. Anything left out comes from the stock saw.
curl -s -X PUT localhost:8787/api/v1/me/bot -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"build":{"name":"TIN OPENER","kind":"saw","levels":{"motor":4,"steering":3}}}'

# 6. Mint a key that can drive matches and nothing else. The secret is shown once.
curl -s localhost:8787/api/v1/me/keys -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"name":"harness","scopes":["drive"]}'
KEY=s1_5c8d…

# 7. Drive a robot: a stock saw in your hands against a stock hammer, on the lockstep clock.
curl -s localhost:8787/api/v1/matches -H "authorization: Bearer $KEY" \
  -H 'content-type: application/json' \
  -d '{"seats":[{"bot":{"stock":"saw"},"controller":{"type":"remote","level":"direct"}},
               {"bot":{"stock":"hammer"},"controller":{"type":"builtin","brain":"rules"}}]}'
MATCH=m-9c41d07be2a1

#    Step through the countdown, then hold full throttle and a little left for a quarter of a second.
curl -s localhost:8787/api/v1/matches/$MATCH/step -H "authorization: Bearer $KEY" \
  -H 'content-type: application/json' -d '{"ticks":181,"observe":[]}'
curl -s localhost:8787/api/v1/matches/$MATCH/step -H "authorization: Bearer $KEY" \
  -H 'content-type: application/json' \
  -d '{"inputs":{"0":{"control":{"throttle":1,"steer":0.2}}},"ticks":15}'

# 8. Play the next season match (open to anyone on a local server; needs X-Admin-Token in production).
curl -s -X POST 'localhost:8787/api/v1/admin/season/advance?wait=1'
```

## Conventions

- **Envelope.** Every JSON response has `ok`, except `GET /time`. Success is `{ "ok": true, ... }`. Failure is
  `{ "ok": false, "code": "...", "error": "..." }` with a 4xx or 5xx status, and every failure under `/api/v1`
  has a `code`, including a path that does not exist. Bet rejections (`POST /bets` answering 400, 409 or 429)
  use `message` instead of `error` and add `price` or `maxStake` where that helps.
- **Money** is whole play-money credits. Nothing is ever fractional.
- **Prices** are decimal odds in hundredths: `235` is 2.35 and a winning bet returns
  `floor(stake × 235 / 100)` in total. Every division rounds toward the house. `0` means not offered.
- **Lines** are kept integral: `line2: 3` is +1.5 points, `line2: 91` is 45.5 seconds.
- **Time.** Wall-clock values are milliseconds since the Unix epoch. Match time is in **ticks**: 60 per
  simulated second. A new match stands at tick 0. The countdown is ticks 1 to 181 and the bell is tick 181:
  three seconds counted down in steps of 1/60 s take 181 steps in floating point, not 180. Tick 182 is the
  first in which controls move a bot, and a match that goes the full 180 s ends on tick 10,981.
- **Ids.** Users `u-3fa91c07b2d4`, API keys `k-51b0c2`, seasons `s12`, fixtures `w1a` … `w4b`, `lastchance`,
  `final`, matches `m-9c41d07be2a1` or `s12.w1a` for a season fixture, bets `house:b412`. A bot's id is its
  callsign. Market ids contain slashes (`s12/w1a/win`) and are passed in queries and bodies, never in paths.
- **Pagination.** `?limit=&cursor=` in, `{ items, nextCursor }` out. `limit` is 1 to 200, default 50.
  `nextCursor` is null on the last page.
- **Idempotency.** Bets carry a caller-chosen `key`. Repeating it returns the original bet and moves no money.
- **Geometry.** Metres. The arena is a 20 m square centred on the origin, +x east, +y north. Headings are
  radians, 0 facing east, positive anticlockwise. Positive `steer` turns left. Numbers in a match state are
  rounded to 4 decimal places.

## Authentication

Send `Authorization: Bearer <credential>`. Public reads (the season, markets, the leaderboard, the audit, the
rules, stock builds, build checks, exhibitions, and season fixtures with their replays) need no credential.

| Credential | How you get it | What it can do |
| --- | --- | --- |
| Registration token, 64 hex | `POST /users` with a handle | Every scope |
| API key, `s1_` + 64 hex | `POST /me/keys`, with the scopes you choose | Only its scopes |
| Session, `ss_` + 64 hex | Sign in with Discord. Lasts 30 days | Every scope |
| Socket ticket, `wt_` + 48 hex | `POST /ws-tickets`. Single use, 30 s | Opens one WebSocket, with the scopes of the credential that asked |

A session is a bearer credential like the others. It is also set as the `s1_session` cookie, and an HTTP
request with no `Authorization` header is read from that cookie, which is what lets a browser page call the
API without holding the session in script.

Sockets take `Authorization: Bearer` on the upgrade request, or `?ticket=` in the address, which is the only
way from a browser. They do not read cookies, so a page on another site cannot open a socket as its visitor. A
page signed in by cookie asks `POST /ws-tickets` for a ticket first.

Scopes on API keys: `account` (read your profile, wallet, bets and keys), `bets` (place bets), `bots` (enter or
withdraw your bot), `drive` (create matches, control seats and simulate seasons). A key cannot mint or revoke
keys, whatever its scopes; use the registration token or a session for that. A user may hold 20 live keys.

`admin` is not a scope and no credential carries it. The Admin operations take the `X-Admin-Token` header,
checked against `BET_ADMIN_TOKEN` on the server. A server outside production with no `BET_ADMIN_TOKEN` lets
anyone call them; a server in production with none refuses everyone.

Give each program the narrowest key that works. A match harness with a `drive` key cannot touch the wallet, and
a betting bot with a `bets` key cannot enter or change a bot.

Only hashes of tokens, keys and sessions are stored.

### Signing in with Discord

Sign-in with Discord is built on the server, two ways, both ending in a house user and a session:

| Route | For |
| --- | --- |
| `GET /auth/providers` | Whether Discord sign-in is on, and the application's client id |
| `GET /auth/discord/login?return=/path` | A browser. Redirects to Discord, then back to `return` with the session cookie set |
| `GET /auth/discord/callback` | Where Discord sends the browser back |
| `POST /auth/discord/activity` with `{ code }` | A page inside a Discord Activity. Returns `{ session, expiresAt, access_token, user, discord }` |
| `POST /auth/logout` | Ends the session and clears the cookie |

They are on when the server has `DISCORD_APP_ID` and `DISCORD_CLIENT_SECRET`, and answer 503 `not_configured`
otherwise. Only the `identify` scope is requested: the server learns a Discord id and a display name, and keeps
no Discord token. The client secret never leaves the server.

The first sign-in makes a user with the usual 1,000 credits and a handle built from the Discord username. After
that the same Discord account is the same user in a browser, in an Activity and in the slash commands. A
browser that already holds a session gets Discord linked to that user instead; a Discord account that is
linked to someone else cannot be taken over. `GET /me` lists a user's linked identities.

A page inside Discord should use the session as a bearer credential. Cookies are unreliable in Discord's frame.

What does not exist yet:

- The game's front end does not use any of this. It shows no sign-in, does not load Discord's Embedded App
  SDK and does not call the house.
- No provider other than Discord is built.
- Sign-in has been run against a local stand-in for Discord (`npm run discord:check`), not yet against a real
  Discord application.

Identities, keys and sessions live in a SQLite file beside the house's state. Balances stay in the hash-chained
ledger, so losing that file loses sign-ins and never credits. Handle registration stays for scripts and
development; a registered user and a signed-in user have the same id format and the same wallet rules.

The server has one more Discord route, `POST /api/discord/interactions`, where Discord delivers slash commands
when `DISCORD_PUBLIC_KEY` is set. It accepts only requests signed by Discord and is not part of this API. The
commands themselves are described in `docs/discord.md`.

## Seasons

A season is ten matches: a league of eight bots over four weeks (two four-bot matches a week, every bot fights
every week), a Last Chance match for 3rd to 6th, and a Grand Final. League points are 5/3/1/0 by place, +1 per
elimination, +1 for top damage. The top two go straight to the final.

The house runs one season at a time, either on a clock (`BET_MATCH_EVERY` seconds at start-up, `PUT
/admin/season/clock` while it runs) or one match per `POST /admin/season/advance`. Each step locks betting on
the next fixture, reveals its seed, plays it, settles its markets and pays designer prizes, atomically.

Pricing a new round simulates a few thousand matches (10 to 20 s of one core). `pricing.progress` in the season
view shows it, and so does `season.pricing` on the feed; a round's markets open when its prices are ready.

**Seeds are provably not chosen by the house.** When a fixture's markets open the house publishes
`commit = sha256("s1-commit|season|fixture|secret")`. When betting closes it takes the ledger's head hash as
`anchor`, reveals `secret`, and the seed is the first 32 bits of `sha256("s1-seed|secret|anchor")`. Bettors
cannot compute the seed early (no secret); the house cannot steer it (it committed before the bets that fix the
anchor). With the seed and the entrants' builds, `GET /matches/{matchId}/replay` lets anyone re-run the match.

**Only the season in play is kept in full.** When the next season starts, a finished season is cut down to a
summary: its id, when it started, its champion and how many matches it played. `GET /seasons` lists those
summaries. `GET /seasons/{id}` for a finished season is a 404 that says so, and its fixtures can no longer be
replayed, because its builds are not kept. Check a seed while its season is still running.

`POST /seasons/simulate` runs a whole season for any eight builds in about 100 ms, statelessly, on the rule
tree. It is the same code the house prices with, which makes it the honest tool for building your own betting
model.

## Betting

Fixed odds against the house, singles only, no cash-out, play money.

| Scope | Markets |
| --- | --- |
| Per match | `match_win`, `match_top2`, `match_hcap` (per pair, on match points), `match_time` (fight length over/under) |
| Per league week | `round_top` (most league points that week) |
| Per season | `season_champion`, `season_finalist`, `season_league`, `season_hcap` |

A bet is accepted only if it can be fully collateralised on the spot: your stake and the house's maximum loss
both move into that market's escrow and stay there until the market settles or is voided. A payout can
therefore never fail. Limits: 1 to 100 credits per bet; 200 per user per match or round market and 300 per
season market; the house's liability per selection is capped at 3,000 (6,000 for season markets). Prices
shorten as a selection's exposure grows, so always send `minPrice`.

Rejections are typed (`price_changed`, `liability_limit`, `user_limit`, `market_closed` …) and never change
anything. See `BetRejection` in the reference for all fourteen.

`GET /audit` re-verifies the whole book on request: the ledger's hash chain, that every bet's stake, price and
collateral agree, that every settled bet was paid exactly what its grade owes, and that every revealed seed
follows from its commitment.

## Design

A bot is plain data, a `BotBuild`:

- a **weapon system** (`kind`): saw, hammer, grabber, flipper, spinner, torch or ram;
- ten **parts** at levels 0 to 5 (armor, motor, frame, steering, power, cycle, wedge, traction, gyro, sensors);
- installed **techniques** (maneuvers such as `flank` or `drag_to_pit`);
- **logic**: a rule tree in a small condition language, a style for the trained network, and the prompts the
  browser game's Jev brain reads. No brain in this API uses those prompts.

The budget is 60 points. Levels cost 0/1/3/6/10/15; techniques cost 0 to 3. Mass costs speed, acceleration and
turn rate, so armor and weapon power are paid for twice.

`GET /rules` returns the whole catalog. `POST /builds/check` normalises a build and returns its cost, derived
stats and problems without storing anything. `PUT /me/bot` enters it. Only `name` and `kind` are required;
everything else falls back to the stock build of that kind.

The rule tree is the first way to bring your own deterministic code: it runs server-side, in season matches,
and it is what the house prices. The other ways are below.

## Driving a robot

A match runs on one of two clocks. A lockstep match is driven over HTTP, one step per request, or over a seat
socket with `commit`. A realtime match is driven over a seat socket, or over HTTP one input per request. The
rules below are the same for both unless they say otherwise.

### Who can control a seat

A match has two to four seats. Each seat has a bot and a controller:

| Controller | What moves the bot | Use it for |
| --- | --- | --- |
| `builtin` `rules` | The build's rule tree | Deterministic opponents; what season matches run on |
| `builtin` `trained` | The trained network with the build's style sliders | Stronger deterministic opponents |
| `remote` | Your code, your model or your hands | Everything in this section |
| `replay` | The recorded inputs of a driven seat in an earlier match | Re-running a human's inputs under other conditions |
| `idle` | Nothing | A sparring dummy |

There is no `jev` brain in this API. Jev answers over the network, so a match with it could not be replayed
from a seed. `brain: jev` and `fallback: jev` are refused with a 400 wherever a brain is named, and `GET
/health` always reports `jev: false`.

A `builtin` seat takes `outputDelayMs`, which delays that brain's motor outputs. It is the difficulty dial for
bots that face a human.

Two or more stock bots of one weapon system in a match are renamed in seat order: `RIPSAW`, `RIPSAW II`,
`RIPSAW III`. A bot's callsign is its id in the match, so use the name the match shows when you name a target.

A match request is read strictly. An unknown field anywhere in it is a 400 that names the field.

### Control levels

A remote seat declares a level. The level decides which inputs are accepted and what happens when you say
nothing.

| Level | You send | The server does | With no fresh input |
| --- | --- | --- | --- |
| `intent` | A maneuver and a target, a few times a second | Steering, throttle, hazard avoidance and weapon timing at 60 Hz | The last intent stays in force until the takeover |
| `direct` | `throttle`, `steer`, `trigger`, `release` | Physics only | Hold the last values for `holdTicks`, then neutral, until the takeover |
| `hybrid` | Both, in any mix | Drives from your intent; any channel you send overrides it | The overridden channel returns to the server's controller |

Every channel of a control frame is optional, and that is what makes mixtures possible:

- A language model sends intents and never touches the motors.
- A script sends `throttle` and `steer` every tick and leaves `trigger` to the server's reflexes.
- A person steers by hand while a model on the same seat chooses targets.
- A reinforcement-learning policy sends all four channels and nothing else decides anything.

The **fallback** brain (default `rules`) covers the gaps: it decides when an intent is unavailable or missing,
and it takes over a silent seat of any level after `takeoverMs`. Who is moving the bot each tick is reported
as `you.driver`: `controller`, `hold` or `fallback`. On a direct seat `hold` covers both a channel still on
its last value and a seat whose channels have all lapsed to neutral; `you.controls` tells them apart.

Intents take effect only at the bot's **decision points**: every 250 to 450 ms of fight time depending on its
sensors level, and within about 80 ms of an urgent event (a big hit, a grab, a flip, the pit opening). That
keeps the sensors part meaningful for remote commanders exactly as it is for built-in brains.

The last intent sent is weighed at every decision point, not only the first. At a decision point where its
maneuver is not installed or not available, the fallback decides that one decision and the intent stands for
the next. An `input_rejected` event is logged the first time that happens to an intent and not again. An intent
whose target is not a bot in the match, or is the seat's own bot, is refused with a 400 when it is sent.

Two assists exist for remote seats. `assists.autoFire` is for direct seats: the server fires the weapon when a
target slides into reach, so the weapon fires when your `trigger` or the server's reflex says so.
`assists.hazardAvoid` on a direct seat is not built and is refused when the match is created. On intent and
hybrid seats both are accepted and change nothing, because the server already times the weapon and avoids
hazards there.

### What you observe

The simulation hides nothing. Every seat and every spectator sees the same world.

| Observation | Contents | Over HTTP | On a socket |
| --- | --- | --- | --- |
| `state` | Every bot's position, heading, velocity, health, stun, weapon charge; every hazard's phase; your seat's control status | In each step's answer, and `GET /state` | 10, 20, 30 or 60 per second of simulated time (realtime); one per step (lockstep) |
| `sense` | One bot's decision-level view: `perception` in words for language models, `facts` in numbers for code, and the `available` maneuvers | In each step's answer when asked for, and `GET /sense` | As soon as the bot's next decision point is known or moves. To intent seats, and to others that ask |
| `events` | Hits, grabs, flips, eliminations, hazard warnings, decisions, seat status changes | In each step's answer, and `GET /events` | As they happen, one message per beat or step |

A state for four bots is about 1.3 kB of JSON (1,277 bytes measured on the socket, so 37 kB a second at
30 Hz). Above speed 1 a 60 Hz beat simulates several ticks and sends one state, the newest, so no socket gets
more than 60 a wall-clock second. A `decision` event is logged when a seat changes its mind (its
maneuver, target or source differs from its last logged decision), not at every decision point. `GET
/events?sinceTick=` returns the events strictly after that tick, and the `tick` in its answer is the next
`sinceTick`.

Hazards are pure functions of fight time, so a controller that reads `arena` from `/rules` can predict every
pit opening and trap exactly.

### Two clocks

The simulation is a fixed 60 ticks per second and is deterministic: the same seed and the same inputs at the
same ticks give the same match, bit for bit, on the same engine version. One tick costs about 4 microseconds
for four bots, and a whole four-bot match played inside one request takes about 15 ms. The clock mode decides
how those ticks relate to real time.

**`lockstep`** steps only when every remote seat has committed. There is no wall clock. A model that needs
four seconds to think plays the same match as one that needs four milliseconds, and a test can run a
three-minute fight in the time it takes to exchange the messages. Use `POST /matches/{id}/step`, one call per
step, like a reinforcement-learning environment; it commits every seat the caller holds. A seat on a socket
commits with `commit`. When several users hold seats, each waits for the others, the inputs are applied in seat
order and the match advances by the smallest number of ticks asked for.

**`realtime`** steps on the wall clock. Inputs take effect when they arrive. This is the mode for people, and
for measuring what a real network does. A realtime match waits in its lobby until every remote seat is held
and ready, then counts down and runs at 60 ticks a second times `speed`. A seat is ready when its socket sends
`ready`, or with its first input over HTTP; a seat whose socket drops while the match is still in the lobby is
no longer ready. A realtime match with no remote seat starts at once. A sandbox may run at any `speed` from 0.1
to 8; an exhibition runs at 1. `POST /step` and `POST /fork` on a realtime match are answered 409
`not_lockstep`.

One 60 Hz timer on a monotonic clock steps every running realtime match. After a stall (a suspended process, a
long pause) a match makes up at most 250 ms of play and forgets the rest, so it resumes where the players left
it. `holdTicks` and `takeoverMs` are simulated time: at speed 8 they pass eight times faster on the wall.
Fifty realtime matches of four built-in bots cost about 1% of one core, and with twenty running an HTTP read
still answers in about 1 ms at the 95th percentile.

With no `clock` in the request, a sandbox is lockstep and an exhibition is realtime. Either may name the other.

```
direct seat, holdTicks 15, takeoverMs 2000

tick       1300        1301    1302 ... 1315    1316 ... 1420    1421
input       A ──────────┐
controls                A       A   ...  A      neutral  neutral fallback's
driver              controller hold ... hold    hold ... hold    fallback
event                                          seat_hold        seat_fallback
                        │                        │                 │
                        │                        │                 └ 120 ticks after A took effect
                        │                        └ A lapses 15 ticks after it took effect
                        └ sent during 1300, takes effect in 1301
```

### Timing semantics

These rules hold on both clocks.

1. **Arrival.** An input takes effect on the first tick simulated after it reaches the simulation. With
   `forTick` it takes effect at that tick instead. A `forTick` more than `maxLeadTicks` (default 6) ahead is
   brought in to that many ticks ahead, not refused. A `forTick` already past is applied at once and counted
   **late**.
2. **Ordering.** Inputs carry a client `seq`, one counter per seat for control frames and intents together. It
   is checked when an input's tick comes, not when it is sent: an input whose `seq` is then at or below the
   last one applied is dropped. Conditioning never reorders a seat's inputs.
3. **Hold.** A channel with no fresh input keeps its last value for `holdTicks` (default 15, a quarter of a
   second): a value that took effect on tick E is applied on ticks E to E+14. Then it lapses, to neutral on a
   direct seat and back to the server's controller on a hybrid one. A `seat_hold` event marks the lapse, not
   the start of the hold. A lapsed direct seat still reports `driver: "hold"`, with every control at zero.
4. **Takeover.** After `takeoverMs` (default 2000) with no input of any kind, the fallback brain drives until
   input resumes. This holds at every control level: on an intent seat a standing intent is set aside and the
   fallback decides at once. The countdown does not count as silence, so the clock starts at the bell.
   `seat_fallback` and `seat_resumed` events mark the edges. `takeoverMs: 0` never takes over.
5. **Acknowledgement.** Every `state` read as a seat carries `you.lastSeq` and `you.appliedTick`. Stamp inputs
   with `basedOnTick` (the tick of the observation you acted on) and the server can report the full loop: world
   to your eyes, to your hands, and back into the world.
6. **Loss.** An input the seat's `lossPct` drops is still answered as accepted, because a real sender would not
   know either. It is counted in the timing report's `dropped`.
7. **Rate.** A seat of a realtime match takes at most 120 input messages a second, with a burst of 120,
   counted across its socket and HTTP together. On the socket the excess is dropped without an answer, and a
   connection that has had 120 frames dropped is closed with 4429. Over HTTP the excess is answered 429 with
   `Retry-After`. Either way it is counted in the timing report's `dropped`. Lockstep matches are not limited
   this way; the tick budget is the limit there.

A client that stamps every frame `forTick = latest tick seen + N` gets a constant N-tick delay and stops
feeling jitter smaller than N ticks. That trade is the standard way to make a jittery link feel steady.

### Simulating a network

A remote or replay seat may carry a `net` block. The server applies it between the controller and the
simulation:

| Field | Effect |
| --- | --- |
| `uplinkMs` | Delay on the seat's inputs before the simulation sees them |
| `downlinkMs` | Delay on observations before the seat gets them. Add a human's reaction time here |
| `jitterMs` | Uniform ± jitter per message, each way |
| `lossPct` | Share of messages dropped, each way. A lost input means hold-last. A lost observation means the seat keeps seeing the last one that got through |
| `seed` | Seeds the jitter and loss draws, so a conditioned match is reproducible |

In `lockstep` the conditioning is the only latency there is, converted to whole ticks and rounded up (50 ms is
3 ticks, 75 ms is 5). That makes network experiments exact and repeatable: run the same controller, the same
seed and the same opponents at 0, 50, 100, 150 and 200 ms and the only thing that changed is the lag.

In lockstep, downlink conditioning is a pure function of the seat's `seed`, the seat and the tick. The server
is taken to send the seat one state per tick, each delayed and lost on its own draw, and the seat sees the
newest one that has reached it. So reading a state twice gives the same answer and changes nothing. Only the
seat's own `state` and `sense` are conditioned. Events, the spectator's state and the replay are not. In a
step's answer, `state` is the caller's seat view only when the caller holds exactly one seat; a caller holding
several gets the plain present world and reads each seat's view from `GET /state?seat=`.

In `realtime` the conditioning is real milliseconds, on top of whatever the real link does. An input is held
for its uplink delay and reaches the simulation on the next 60 Hz beat, so the `effectiveTick` in the answer to
an HTTP input is an estimate. On the downlink only states are lost. Events, senses, phases and rejections are
held back by the fixed `downlinkMs` and always arrive; `pong` is not conditioned; and nothing is delayed once
the match is over. `GET /state?seat=` and `GET /sense` are answered after the delay. A realtime match is
reproduced from its replay, which records the tick each input took effect, not from its seed and `net` block.

`GET /matches/{id}/timing` reports, per driven seat: inputs applied, late, dropped and rejected; ticks spent on
hold, in neutral (`lapsedTicks`) and on the fallback brain; and distributions of input delay, staleness and
round-trip time. `rttMs` gets one sample for each `ping` a client sends on the seat's socket: the server times
a WebSocket protocol ping, which every client answers by itself. On loopback it reads 0.2 to 0.6 ms. A seat
driven over HTTP only has no `rttMs`.

### What lag costs

Measured on this simulator on 13 November 2026 by delaying one rule-tree bot's motor outputs while the other
three ran undelayed (stock bots; 240 four-bot matches or 360 duels per point). For scale, an even share is 25%
in a four-bot fight and 50% in a duel.

| Output delay | Four-bot win share | Four-bot, instant trigger | Duel win share | Duel, instant trigger |
| --- | --- | --- | --- | --- |
| 0 ms | 23% | | steady | |
| 100 ms | 22% | | steady | |
| 150 ms | 14% | | steady | |
| 200 ms | 7.5% | 16.7% | steady | |
| 250 ms | | | 24% | |
| 300 ms | | | 17% | 25.8% |
| 400 ms | 4% | | | |

Blank cells were not measured. "Steady" means the study recorded no drop up to about 200 ms in duels; the
undelayed duel figure itself was not kept. Two things follow. Total loop delay under about 100 ms costs almost nothing in a
four-bot fight, and a human's reaction time alone is 200 ms or more, so piloted seats need `assists.autoFire`
(the "instant trigger" columns) or opponents handicapped with `outputDelayMs` to be competitive. These numbers
are for a rule-tree bot being delayed, not for a human; they are the baseline the API's timing tools are meant
to refine.

### Replays and forks

Every finished match has a replay: seed, builds, each seat's controller and `net`, and every input with the
tick it took effect. Re-simulating it on the same `engineVersion` must reproduce `resultHash`. The input ticks
already include the conditioning the match was played under, so a re-run does not apply it again. Determinism
is verified within one engine build; it is **not** verified across JavaScript engines or CPU architectures,
which is why the server is the only authority on a result and clients never are.

A `replay` controller plays a driven seat's recorded inputs into a new match. Give it the match and the seat
and nothing else: it takes the recorded seat's level, fallback, assists, hold and takeover. With the same seed
and opponents it reproduces the match; with a `net` block on the new seat the same inputs arrive later or are
lost.

`POST /matches/{id}/fork` (sandbox, lockstep) copies a match at its current tick. Sibling forks share their
random numbers, so two lines of play can be compared with little noise. It is the primitive for search-based
controllers. Forks do not count as matches in progress, and a match may have at most 64 forks in progress.

A sandbox match is private. Reading it, its state, its events or its replay without its creator's credential
is a 401, and with someone else's a 403, not a 404. Its seats are all the creator's: `claim: invite` and
`claim: open` are for exhibitions and are refused in a sandbox match. An exhibition can be read by anyone.

Matches are held in memory. The server keeps every match in progress and the newest 200 finished ones, and a
restart forgets them all. A played fixture of the season in play is also a match: `GET /matches/s12.w1a` and
its `/replay` run it again from the revealed seed and the frozen builds.

### The sockets

| Socket | Address | For |
| --- | --- | --- |
| Seat | `/api/v1/matches/{id}/seats/{seat}` | Driving one seat: `ready`, `control` (JSON, or 5 bytes of binary), `intent`, `commit`, `ping` in; `welcome`, `phase`, `state`, `sense`, `events`, `rejected`, `result` out |
| Watch | `/api/v1/matches/{id}/watch?rateHz=30` | Spectating: the same without `you`, senses or conditioning. A spectator may send only `ping` |
| Feed | `/api/v1/feed` | Season, market, match and account events, by topic |

On a seat or watch socket the server sends `welcome`, then `phase`, one `state`, and on an intent seat a
`sense`, so a client can draw before anything moves. In a lobby `phase` is sent again whenever the seats it is
waiting for change. `phase: countdown` carries `bellTick`, which is 181. Inputs are accepted during the
countdown and move nothing; in the lobby and after the end they are answered `rejected` with `not_fighting`.
The match ends with `phase: ended`, the final `state`, `result` and a close with 1000. A socket opened on a
finished match gets `welcome`, `phase`, `state`, `result` and the same close.

Who may watch: anyone for a public exhibition; the creator and the seat holders for an exhibition that is not
public; the creator for a sandbox match. Season fixtures are not live matches and cannot be watched. HTTP
follows the same rule for a match's state, events and replay. An exhibition's own record (seats, phase and
result) can be read by anyone who knows its id, so an invited player can find the seat to claim.

The upgrade is always completed, and a refusal is a WebSocket close code, because a browser cannot see the
status of a refused handshake. An `error` message with `fatal: true` says why first.

| Close code | Meaning |
| --- | --- |
| 1000 | The match is over, or was aborted by its creator |
| 1009 | A message over 16 kB |
| 1013 | Full: 64 spectators on the match, or 1,000 sockets on the feed |
| 4400 | Malformed: not JSON, no `type`, an unknown `type`, a binary frame that is not 5 bytes, a `ping` without `t`, anything but `ping` from a spectator |
| 4401 | No valid credential |
| 4403 | Not your seat, no `drive` scope, or not open to this spectator |
| 4404 | No such match or seat |
| 4408 | Nothing heard from the socket for 30 s, or the match timed out in its lobby |
| 4409 | Replaced by a newer connection to the same seat |
| 4429 | 120 input frames over the rate limit were dropped |

Send a `ping` every second or two. It keeps the socket open, and its `pong` carries the server's time and the
match's tick.

A refused input gets `rejected` with a code. Failed validation of any kind is `out_of_range`; an unknown
target, a wrong control level and a `commit` for the wrong tick have their own codes, and all of these carry
the input's `seq`. A maneuver that turns out to be unavailable or not installed is refused when its decision
point comes, with `not_available` or `not_installed` and no `seq`. A `forTick` beyond the lead is brought in,
not refused. `commit` on a realtime match gets an `error` that is not fatal, code `not_lockstep`.

The feed sends nothing until the client subscribes to topics: `season`, `markets`, `matches` (public
exhibitions) and `account` (the caller's bets and wallet, which needs a credential with the `account` scope).
`subscribed` answers both `subscribe` and `unsubscribe`. Each topic numbers its events with `seq` and keeps the
last 256, so a client that reconnects with `since` gets what it missed, or `resync` when the gap is too old.
The server reads the house every 250 ms, so an event can trail its cause by that much. `fixture.locked` and
`fixture.played` arrive together, a match's markets are reported `market.status: closed` and then
`market.settled`, and `season.pricing` moves in steps of 5%.

### Integrity: driven matches are not bettable

The house prices a season by simulating it on built-in brains from the entrants' builds. That is only honest if
those brains are what actually fights. A remote controller could be far stronger than the simulation assumed,
or could lose on purpose with a bet on the other side. So:

- Season fixtures are run entirely by built-in brains. `bettable` is true only for them.
- Matches you create (`sandbox`, `exhibition`) are never priced and never have markets.
- You may bet on your own bot in a season. Prices are simulated from the build you actually entered, so
  sandbagging a design gains nothing.

## Recipes

**Deterministic rules, no client at all.** Write a rule tree, `POST /builds/check` until it is legal, `PUT
/me/bot`. It plays in the next season and earns prize money.

**A language model as commander.** Create a lockstep match with a `remote` `intent` seat. Loop:
`POST /step` with `observe: ["sense"]`, give the model `perception` and `available`, send its answer as the
next step's `intent`. Each step is one decision; the model's latency does not matter.

```python
m = post("/matches", {"clock": {"mode": "lockstep", "stepTicks": 18}, "seats": [
    {"bot": {"stock": "grabber"}, "controller": {"type": "remote", "level": "intent"}},
    {"bot": {"stock": "spinner"}, "controller": {"type": "builtin", "brain": "rules"}}]})["match"]
out = post(f"/matches/{m['id']}/step", {"observe": ["sense"]})
while not out["done"]:
    sense = out["senses"]["0"]
    choice = model.decide(sense["perception"], sense["available"])   # your model
    out = post(f"/matches/{m['id']}/step",
               {"inputs": {"0": {"intent": choice}}, "observe": ["sense"]})
print(out["result"]["winner"])
```

**A model choosing targets, code driving.** A `hybrid` seat, stepped one tick at a time. The model's `intent`
goes into a step when it has an opinion; code reads `state` from each step and sends `throttle` and `steer`
in the next; `trigger` is left to the server.

**A human pilot.** An `exhibition` in `realtime` with a `direct` seat and `assists.autoFire`. The page gets a
ticket from `POST /ws-tickets`, opens the seat socket with it and sends `ready`. It sends a control frame on
every input change and at least every 200 ms, renders from `state` at 30 or 60 Hz, and sends a `ping` every
second or two.

**A latency study.** One `sandbox` lockstep match per condition, same `seed`, same opponents, the `net` block
swept. Compare results and `GET /timing`. To replay a real person's session under worse conditions, use a
`replay` controller pointing at their recorded seat.

**A betting model.** Read `/seasons/current/entrants` for the builds, run `/seasons/simulate` a few hundred
times, compare your probabilities with `/markets`, and bet with `minPrice` where you disagree. A bettor with
about three times the house's simulation budget was profitable against default pricing in the house's own
tests, and the house still came out ahead on the rest of the field.

## Limits

| What | Limit |
| --- | --- |
| Registration | 5, then 1 per 20 s, per IP address |
| Activity sign-in | 10, then 1 per 5 s, per IP address |
| Bets | 20, then 2 per second, per user |
| Bot entry | 20, then 1 per 5 s, per user |
| Season simulation | 10, then 1 per 5 s, per user |
| Request body | 256 kB, then 413 `too_large` |
| API keys | 20 live keys per user, then 409 `too_many_keys` |
| Session | 30 days |
| Matches in progress | 4 per user. Forks, and lockstep matches with no remote seat, do not count. Every realtime match does |
| Forks | 64 in progress per match and its descendants |
| Lockstep budget | 20,000 simulated ticks per wall-clock second per user, with a burst of 60,000 |
| Step size | 1 to 600 ticks per `POST /step` |
| Seat inputs, realtime | 120 messages a second with a burst of 120, per seat, socket and HTTP together |
| Socket message | 16 kB, then close 1009 |
| Silent socket | 30 s without a message from the client, then close 4408 |
| Spectators | 64 per match, then close 1013 |
| Feed sockets | 1,000, then close 1013 |
| Feed history | 256 events per topic |
| Realtime speed | 0.1 to 8 in a sandbox; 1 in an exhibition |
| Realtime catch-up | 250 ms of play after a stall |
| Lobby wait | 120 s from creation with a seat unclaimed or (realtime) not ready, then the match is aborted |
| Lockstep idle | 10 minutes without a step or an input, then aborted |
| Match length | 180 s of fight time after a countdown of 181 ticks |
| Finished matches kept | The newest 200 on the server; none across a restart |
| Season clock | `matchEverySeconds` is 0 (stopped) or at least 5 |

A limited request gets `429` with `Retry-After`. A fifth match in progress, a 65th fork, an overdrawn tick
budget and a realtime seat's 121st input in a second are all `429 rate_limited`. A step is charged to the tick
budget of every user holding a seat, after it runs, so the step that overdraws it still runs and the next one
waits. The limits on driven matches are published in `/rules` under `drive`, except the 60,000-tick burst.

## Open decisions

These are choices this spec makes that have not been confirmed. Each is easy to change now and expensive later.

1. **Builds become public at season start.** Replay verification needs them, and so does any outside betting
   model. The cost is that a designer's rule tree can be copied after one season. The server does this:
   `GET /seasons/current/entrants` shows every build to anyone.
2. **Driven matches are never bettable.** The alternative is markets on exhibitions priced from a controller's
   track record, with designers barred from betting on matches they drive. The server does this: `bettable` is
   true for season fixtures only.
3. **Sensors in direct drive.** A directly driven bot is not bound by its decision cadence, so the sensors part
   buys it only threat awareness. Ranked piloting may want sensors to set the observation delay instead.
4. **Full information.** Every seat sees the whole arena, as built-in brains do today. Fog of war would be a
   rules change, not an API change, but it would add a per-seat view to `state`.
5. **JSON first.** Snapshots are whole JSON objects, measured at 1,277 bytes for four bots on the socket, so
   37 kB/s at 30 Hz. The 5-byte binary control frame is served for input on the seat socket and its layout
   is still provisional; a binary state format is deferred until measurement says JSON is the bottleneck.
6. **No server-side user code.** Custom logic runs either as a rule tree (server-side, sandboxed by
   construction) or on the client through this API. Uploading arbitrary programs to run next to the simulation
   is deliberately out of scope.
7. **No ranked ladder yet.** `sandbox` and `exhibition` only. Rated human-versus-human play needs matchmaking
   and anti-cheat decisions this spec does not make.
8. **Finished seasons keep only a summary.** The server drops a season's builds, fixtures and fairness records
   when the next one starts, so a seed can be checked and a fixture replayed only while its season is in play.
   Keeping them would let anyone audit any past season, at the cost of storing every build for good.
9. **Admin is a server token, not a scope.** The Admin operations take `X-Admin-Token`. An `admin` scope on a
   credential would let more than one person hold it and let it be revoked like a key.
10. **Sandbox reads answer 401 or 403, not 404.** That tells a caller that a match id exists. Ids are 48 random
    bits, so the leak is small, and the message is more useful to the match's owner.

## Building it

What is built, and what remains.

| Part | State |
| --- | --- |
| The read side at `/api/v1`: rules, stock builds, build checks, fixtures, entrants with builds, uniform error codes | Built |
| Accounts: API keys with scopes, sessions, socket tickets | Built |
| The input seam: a per-bot hook in `World.step` that lets a control frame replace or partly replace what `control()` wrote | Built |
| Lockstep matches over HTTP: create, step, intents and control frames, `net` conditioning, forks, replays, timing, replay seats, season fixtures as matches | Built |
| Sign-in with Discord, server side, and the slash commands | Built. Run against a stand-in for Discord only |
| The realtime clock: one 60 Hz timer for every running match, speed, `ready`, real-millisecond `net` conditioning, the 120 inputs a second limit | Built |
| The seat and watch sockets: JSON and binary control frames, intents, `commit`, `observation`, `ping` and `rttMs`, reconnection | Built |
| The feed socket: four topics, `since` and `resync` | Built |
| The Activity front end: the game's page loading the Embedded App SDK, signing in and calling the house | Remains |
| Sign-in providers beyond Discord | Remains. The identity store already keys on `(provider, provider user id)` |

Smaller gaps in what is built: `assists.hazardAvoid` on a direct seat; `brain: trained` in
`/seasons/simulate`; anything more than a summary of a finished season; season fixtures on the watch socket;
`seq` on a `rejected` made at a decision point; and persistence, since matches, tickets and the feed's event
numbers do not survive a restart.
