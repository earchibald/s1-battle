# Discord

The house server can sign people in with Discord, answer slash commands, and post match results to a channel.
A Discord user and an API client play with the same wallet, markets and rules: Discord is one more way in to
the house, not a second game.

Everything here is off until its settings are present, and each part needs only its own:

| Part | Needs | What it does |
| --- | --- | --- |
| Sign-in | `DISCORD_APP_ID`, `DISCORD_CLIENT_SECRET` | "Sign in with Discord" in a browser and inside the Activity |
| Commands over the gateway | `DISCORD_APP_ID`, `DISCORD_BOT_TOKEN` | Slash commands with no public address: the server dials out |
| Commands over HTTP | `DISCORD_PUBLIC_KEY` | Slash commands posted by Discord to `/api/discord/interactions` |
| Results | `DISCORD_BOT_TOKEN`, `DISCORD_CHANNEL_ID` | Each season match, and each new season, posted to one channel |

`DISCORD_TOKEN` is never read. It was the name another bot's token was once stored under, and this server must
not act as that bot.

## Setting it up

1. Create an application in the Developer Portal and put its values in `.env` (see `.env.example`). Leave the
   privileged gateway intents off: the bot asks for no intents and reads no messages.
2. Under OAuth2, add the redirect `http://localhost:8787/api/v1/auth/discord/callback` (and your public
   address's equivalent). Activities also want the placeholder `https://127.0.0.1`.
3. Install the app on a server with the `bot` and `applications.commands` scopes, and the permissions View
   Channels, Send Messages and Embed Links.
4. Look at what would be registered, then register it on that one server:

   ```bash
   npm run discord:register            # shows the command and what is there now; changes nothing
   npm run discord:register -- --apply
   npm run discord:register -- --remove
   ```

   The script writes one guild-scoped command, by name, and leaves every other command alone. It never touches
   global commands, and it refuses to run if the bot token belongs to a different application than
   `DISCORD_APP_ID`.
5. `npm run dev` (or `npm start`). The start-up line lists the parts that are on.

## The command

One top-level command, `/arena` (`DISCORD_COMMAND` renames it), with subcommands:

| Subcommand | Who sees the answer | What it does |
| --- | --- | --- |
| `season` | everyone | The league table, the matches open for betting, when the next one is |
| `odds [fixture]` | everyone | Prices for a match in the open round |
| `board` | everyone | Bettors by balance |
| `bet market selection stake` | you | Places a bet; market and selection autocomplete with live prices |
| `wallet` | you | Balance, open bets, recent results, your bot |
| `enter weapon callsign` | you | Enters the stock build of that weapon system under your callsign |
| `withdraw` | you | Takes your bot out of future seasons |
| `key can [name]` | you | Mints an API key with the scopes you pick, shown once |
| `advance` | everyone | Plays the next match now. Needs Manage Server |

The first command that needs an account creates one: a user id, a handle made from the Discord username, and
the usual starting grant. The same Discord account is the same user in a browser and in the Activity.

A bet's idempotency key is the interaction's id, so an interaction Discord delivers twice places one bet.

## Sign-in

| Route | For |
| --- | --- |
| `GET /api/v1/auth/providers` | Whether Discord sign-in is on, and the client id |
| `GET /api/v1/auth/discord/login?return=/path` | A browser. Redirects to Discord, then back to `return` with a session cookie |
| `GET /api/v1/auth/discord/callback` | Where Discord sends the browser back |
| `POST /api/v1/auth/discord/activity` `{ code }` | The Activity. Returns `{ session, access_token, user, discord }` |
| `POST /api/v1/auth/logout` | Ends the session |

Only the `identify` scope is requested. The server keeps a Discord id and a display name, and no Discord token.
The client secret never leaves the server. Someone already signed in another way who then signs in with
Discord gets it linked to the account they have; a Discord account that belongs to someone else cannot be
taken over.

A session is a bearer credential (`ss_…`), also set as the `s1_session` cookie. The Activity should use the
bearer form: a page inside Discord's frame cannot rely on cookies.

### The Activity

Inside Discord the page is served from `https://<app id>.discordsays.com`, which proxies to the address given
in the portal's URL mapping. The page calls the Embedded App SDK's `authorize()`, posts the code to
`/auth/discord/activity`, then calls `authenticate()` with the `access_token` it got back and sends the
`session` as `Authorization: Bearer` on every API call. Only the server side of that exists so far: the game's
front end does not yet load the SDK or talk to the house.

## What is checked, and what is not

`npm run discord:check` runs the whole integration against a local stand-in for Discord: both sign-in flows,
linking, every subcommand, signed HTTP interactions (and five ways a signature can be wrong), the gateway's
identify, heartbeat, resume and give-up paths, and results posted to a channel. It cannot check the settings
in the Developer Portal; the first run against a real application is still to come.
