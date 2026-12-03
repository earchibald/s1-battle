# The S1 Arena film

`promo/` builds the promotional and tutorial video from the running game. Nothing is screen-recorded: a
headless Chrome plays the real game on a **virtual clock** and every frame is captured exactly 1/60 s apart,
so the result is 1080p60 with no dropped frames however slow the capture is. The game's own synthesized audio is
rendered offline from the same clock, sample-aligned to the frames. Narration is generated speech; each line's
measured length drives how long the scene holds.

```
PORT=8797 npx tsx server/index.ts  &  API_PORT=8797 npx vite --port 5199 --strictPort    # the game, on spare ports
node promo/narrate.mjs             # voice every narration line (cached; only changed lines are re-voiced)
node promo/music.mjs               # generate the soundtrack and have it described (cached)
node promo/film.mjs 05             # film the live-Jev chapter first, on a quiet machine (see below)
node promo/film.mjs --jobs=2       # film every scene  -> promo/out/scenes/<id>.mp4 .wav .json
node promo/assemble.mjs            # cut, mix, subtitle -> promo/out/s1-arena-film.mp4 (+ -720p, .srt, .vtt)
node promo/assemble.mjs --only=01-trailer --name=s1-arena-trailer
node promo/review.mjs out/s1-arena-film.mp4 --from=0 --to=120    # a model watches and listens, and reports
```

Everything under `promo/out/` is build output and is not committed. The stage talks to `PROMO_BASE` (default
`http://localhost:5199`; the showroom shots need the Vite dev server). Keys come from `.env`:

- `ELEVENLABS_API_KEY`: the narrator (voice "Brian"). Needs only the text-to-speech permission. About 8,000
  characters for the whole film.
- `GEMINI_API_KEY`: music (Lyria), the transcription check on every narration take, the review, and the
  alternative narrator (`PROMO_VOICE=gemini`; each Gemini speech model allows 100 requests a day on a tier-1 key).
- `TYPESAFE_API_KEY`: chapter 4 runs the real Jev model.

## The film

| scene | chapter | what it shows |
| --- | --- | --- |
| `01-trailer` | Trailer | cut to the music: line-up reveal, title on the drop, scouted fight moments, Garage, season, end card |
| `02-arena` | 1 The match | rules, crits and callouts, the bot cards, clock, hazards chips, ticker, result card |
| `03-bots` | 2 The bots | the seven weapon systems in the art showroom |
| `04-hazards` | 3 Hazards and traps | pit, kill saws, flame vents, launch pad, shock plates, bots using them |
| `05-brains` | 4 Three brains | live Jev, the trained network, the baseline; switching per bot and all at once |
| `06-controls` | 5 Log and controls | event log, search and filters, pause, speed, free camera, nav lines, key list, what's new |
| `07-garage-build` | 6 The Garage | slots, weapon systems, parts, budget, mass, spec sheet, techniques, naming HAVOC |
| `08-garage-mind` | 7 Write the mind | baseline rules live, quick sim, tuner, A/B, Jev prompts, personality, library, deploy |
| `09-users` | 8 Users | profiles, wallet and ledger, a second user with their own Garage |
| `10-season` | 9 Season | entrants, hub, points, betting, playing and simulating fixtures, results |
| `11-finale` | The run-in | the cut, Last Chance, the Grand Final, champion screen, the ledger afterwards |
| `12-outro` | Run it yourself | the CLI tools, how to start, end card |

## Working on a scene

A scene is a file in `promo/scenes/` named `NN-name.mjs`; the film is those files in name order. Files starting
with `_` are shared helpers (`_cast.mjs` holds the film's users, Ana and Kofi; `_havoc.mjs` the bot Ana builds).

```js
import { startExhibition, skipToFight } from "../lib/game.mjs";

export default {
  id: "02-arena",                    // must match the file name
  title: "The match",                // chapter title in the finished file
  narration: {                       // ids are global: prefix with the scene's subject
    "arena-rules": "Every match is a four-bot free-for-all…",
    "arena-jev": { text: "Jev answers in 100 ms.", say: "Jev answers in a hundred milliseconds." },
  },
  async run(stage) { … },
};
```

Iterate in **draft** mode: the scene runs without recording (about real time) and saves review stills.

```
node promo/film.mjs --draft 07            # stills from stage.shot("name") -> promo/out/shots/07-…-NN-name.jpg
node promo/film.mjs --draft --sheet=3 07  # plus a still every 3 s of film
node promo/dev/sheet.mjs 07-garage-build  # tile the stills into contact sheets -> promo/out/sheets/
```

Look at the stills. A draft and a take run the page identically, so what the draft shows is what gets filmed.
An unvoiced or reworded line is timed by an estimate until `narrate.mjs` has voiced it.

After a real take, `node promo/dev/take-sheet.mjs 07-garage-build 4` tiles one frame every 4 s of the filmed
video (it also takes a path to any mp4, such as the finished film).

Film at most two scenes at a time (`--jobs=2`). With a third Chrome capturing alongside, one take stopped
answering mid-scene and had to be killed; a browser call that goes 30 s without an answer is now named in the log
(`[cdp] no answer after 30s: …`). The build id in the game's top bar is read when Vite starts, so leave the dev
server running across a filming session.

### The stage

Time only moves when the scene says so. `run` films, `skip` passes time off camera.

| call | what it does |
| --- | --- |
| `await stage.goto("/", { reset: true, storage: {...} })` | Load a page. `reset` clears localStorage, `storage` seeds keys before the app boots. Virtual time restarts at 0. |
| `await stage.run(seconds)` | Film. |
| `await stage.skip(seconds)` | Let time pass unfilmed (fast: the arena is not drawn). |
| `await stage.skipUntil(pageFn, { max, every })` | Skip until a function evaluated in the page returns truthy. |
| `await stage.runUntil(pageFn, { max, every })` | Film until it does. |
| `await stage.waitReal(pageFn)` | Wait on something that takes real time (a fetch) without moving the clock. |
| `await stage.js(fn, ...args)` | Run a function in the page; JSON in, JSON out. `window.__s1` is the game's debug handle. |
| `await stage.click(sel, { move, hold, after })` | Glide the cursor to an element and click it (a real mouse click). |
| `await stage.moveTo(sel \| {x, y}, seconds)` | Just move the cursor (hover states apply). |
| `await stage.key("g", "Garage")` | Press a key; shows a keycap with that caption. `false` as the caption presses silently. Named keys: `Tab`, `Escape`, `Enter`, `Backspace`. |
| `await stage.fill(sel, "TEXT")` | Click a text field, replace its contents, type. `stage.type(text)` types into whatever has focus. |
| `await stage.slide(sel, value)` | Drag a range slider to a value. |
| `await stage.choose(sel, valueOrLabel)` | Pick an option in a native `<select>` (its popup cannot be filmed, so the value is set directly). |
| `await stage.scroll(sel, dy, seconds)` / `stage.reveal(sel)` | Smooth-scroll the element's scrolling container / bring an element to the middle of it. |
| `await stage.drag(from, to, seconds, { button, modifiers })` | Press-drag-release (free camera: left orbit, right pan). `stage.wheel(deltaY)` zooms. |
| `await stage.has(sel)` / `stage.rect(sel)` | Is it visible / where is it. |
| `await stage.shot("name")` | Review still (drafts only). |

Selectors are CSS, plus `text=Play next match` (smallest visible element with that text) and
`.bt-market.k-match_win >> text=RIPSAW` (text inside a scope). Elements must be visible. The Garage and season
screens rebuild their DOM after most actions, so always address elements by selector, never by a saved position.

**Frame.** Output is always 1920×1080. The stage opens at 1280×720 CSS pixels (×1.5), which films the HUD large.
Scenes whose screen needs more room set their own frame before `goto` and keep the 1920-wide output: the season
chapters use 1600×900 (`wideFrame` in `_season.mjs`, where the hub leaves its narrow layout), chapter 4 uses
1728×972 (`frame` in `_brains.mjs`, the height at which a bot card shows its danger and latency line).

### Narration drives the timing

```js
const n = stage.say("garage-budget");   // the line starts here
await stage.click(".dz-seg[data-part=armor][data-level='5']");
await stage.until(n);                    // film until the line has finished, plus a breath
await stage.speak("garage-mass");        // say + until in one call
```

Lines never overlap (a line that would is pushed back), so do the action a line describes *during* that line and
then `until` it. Keep lines short, concrete and true to what is on screen; one idea per line. The text is also the
subtitle. Numbers and symbols the voice might fumble go in `say` (which may also carry `<break time="0.4s" />`).

`narrate.mjs` transcribes every take and compares it with the script; a take that does not match is discarded
and the line read again. This is not a formality: speech models add words, read their own direction aloud, or
swallow a first syllable often enough to matter. Lines it cannot get right are listed as `CHECK`.

### On-screen graphics

All drawn by the overlay in `lib/inject.js`, in the film's one visual language (yellow accent, Bangers display type).

| call | use |
| --- | --- |
| `stage.chapter("CHAPTER 6", "The Garage", "Build the machine", seconds, pos?)` | Chapter title. Sits top-left of the arena; pass a CSS `pos` elsewhere. One per scene, at the start, over the arena. |
| `stage.note(sel, "Title", "text", { side, seconds, dim, pad })` | A ring around an element with a caption beside it (`side`: right, left, above, below). `dim: true` darkens everything else: use it on dense screens, not over a fight. |
| `stage.spot(sel, seconds, { dim, pad })` | Just the ring. |
| `stage.label("Title", "text", cssPos, seconds)` | A free-standing caption. |
| `stage.tag("RIPSAW", "Vertical saw", "text", "#f5b93a", seconds)` | Big lower-left name tag (not over the arena HUD: the bot cards live there). |
| `stage.card({ kick, title, sub, keys: [["G", "Garage"]], mono, clear }, seconds)` | Full-screen title/summary card (`clear: true` lets the page show through). |
| `stage.fadeOut(s)` / `stage.fadeIn(s)` / `stage.black()` | Every scene starts from black (`black()` right after `goto`, then `fadeIn`) and ends with `fadeOut`. |

Captions must not cover the thing they describe, and two should not be up at once unless they belong together.

### The game

`lib/game.mjs`:

- `startExhibition(stage, { kinds, seed, brain })` starts a repeatable exhibition match (stock weapon systems in the
  four slots, a seed, all bots on `"trained"`, `"baseline"` or `"jev"`). On a freshly loaded page the same arguments
  always give the same fight, event for event.
- `skipToFight(stage, t)` goes to a moment on the fight clock; `window.__promoEvents` in the page lists the match's
  events so far with their fight times.
- `setCamera(stage, pos, target)` points the free camera; `followCam(stage, { ids, dist, height, angle, orbit })`
  is a closer film camera that tracks named bots; `showHud(stage, false)` clears the HUD for a cinematic frame.
- `promo/dev/scout.mjs` plays matches off camera and writes their notable events to `out/scout/`;
  `promo/dev/moments.mjs` ranks them (pit drops, traps, crits, knockouts) for choosing what to film.

**Jev.** Only a scene that sets `stage.jev = true` before `goto` may call the model; everywhere else the calls are
refused in the page (the boot match falls back to baseline, off camera). In a Jev scene off-camera time is held to
real time, because answers arrive in real time and the latency on screen is the real figure. The HUD's Jev panel
shows the server's running statistics, so restart the game server and film chapter 4 first, alone: every later
scene then shows that session's honest numbers rather than ones taken while eight Chromes were capturing.

`promo/dev/ui-map.md` lists the selectors of every screen and how each is operated.

## The cut (`assemble.mjs`)

Scenes are concatenated in order. The mix is built in one pass: narration at each cue; the game's audio and the
music ducked under the voice (they come back up between lines); beds alternate under the chapters and hand over to
the trailer cue's last bars so its final hit lands on the end card (the outro's `final-card` mark). Each music
track is brought to −16 LUFS before mixing and the result is mastered to −14 LUFS. Subtitles (soft track, `.srt`,
`.vtt`) come from the narration text; chapters from the scene titles.

Two more rules shape the levels. In the chapters that sit in a full-screen UI (07–11) the match still fighting
behind it is kept 7 dB further back. And in a lull, more than about two seconds clear of speech on both sides, the
music comes up 3 dB and the effects 2 dB, so a fight left to play out does not sound like the film stopped; in the
season chapters the lulls are matches played on camera, and the 7 dB is given back there too.

The trailer is cut to the trailer track's bars. `music.mjs` asks a listening model for the track's tempo, first
big hit and ring-out (`out/music/notes.json`) and `01-trailer` sizes its shots from that, so a regenerated track
still cuts on the beat. Check the numbers it reports against the waveform before trusting them.

## What makes the capture exact (`lib/inject.js`)

- `performance.now`, `Date`, `requestAnimationFrame`, `setTimeout` and `setInterval` follow a clock that only
  advances on `__promo.step(ms)`. CSS animations and transitions are paused and seeked to it every step.
  (Within a step the clock creeps forward with real time, so code that works in time slices still yields.)
- `Math.random` is seeded; `startExhibition` reseeds it, so a match and its particles replay identically.
- `AudioContext` is an `OfflineAudioContext` whose `currentTime` is the virtual clock. The sound engine schedules
  as usual and the whole timeline is rendered after the take; only the filmed ranges are kept.
- `/api/decide` responses are held until the virtual clock has advanced by the time the request really took.
- Chrome delivers mouse input on its next frame, and with the page's own `requestAnimationFrame` replaced nothing
  asks for one; every step and every input event therefore requests a real frame. (Without that a mouse move
  hangs for minutes in a draft.)
- Chrome runs with vsync and the frame-rate limit off, which takes a screenshot from ~150 ms to ~55 ms.

## Listening without ears

Whoever builds this may be a program that cannot hear. Three checks stand in: every narration take is transcribed
and compared with its script; `music.mjs` has each track described (vocals, tempo, sections, problems); and
`review.mjs` has a model watch and listen to the cut. Treat the reviewer as a second opinion, not a judge: it is
dependable on speech intelligibility and balance, unreliable on fine layout (check its visual claims against
frames), and given nothing to hear it will invent a verdict anyway.
