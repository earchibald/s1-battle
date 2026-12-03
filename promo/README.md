# The S1 Arena film

`promo/` builds the promotional and tutorial video from the running game. Nothing is screen-recorded: a
headless Chrome plays the real game on a **virtual clock** and every frame is captured exactly 1/60 s apart,
so the result is 1080p60 with no dropped frames however slow the capture is. The game's own synthesized audio is
rendered offline from the same clock, sample-aligned to the frames. Narration is generated speech; each line's
measured length drives how long the scene holds.

```
npm run dev            # or: PORT=8797 npx tsx server/index.ts  +  API_PORT=8797 npx vite --port 5199 --strictPort
node promo/narrate.mjs             # voice every narration line (cached; only changed lines are re-voiced)
node promo/film.mjs --jobs=2       # film every scene  -> promo/out/scenes/<id>.mp4 .wav .json
node promo/music.mjs               # generate the soundtrack (cached)
node promo/assemble.mjs            # cut, mix, subtitle -> promo/out/s1-arena-*.mp4
```

The stage talks to `PROMO_BASE` (default `http://localhost:5199`). Keys come from `.env`: `GEMINI_API_KEY`
(speech, music, review) and `TYPESAFE_API_KEY` (the Jev scenes call the real model).

## Working on a scene

A scene is a file in `promo/scenes/` named `NN-name.mjs`; the film is those files in name order.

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

Iterate in **draft** mode: the scene runs without recording (seconds, not minutes) and saves review stills.

```
node promo/narrate.mjs 07-garage          # voice this scene's lines so the draft uses real durations
node promo/film.mjs --draft 07-garage     # stills from stage.shot("name") -> promo/out/shots/07-garage-NN-name.jpg
node promo/film.mjs --draft --sheet=3 07  # plus a still every 3 s of film
node promo/dev/sheet.mjs 07-garage        # tile the stills into contact sheets -> promo/out/sheets/
```

Look at the stills. A draft and a take run the page identically, so what the draft shows is what gets filmed.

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

### Narration drives the timing

```js
const n = stage.say("garage-budget");   // the line starts here
await stage.click(".dz-seg[data-part=armor][data-level='5']");
await stage.until(n);                    // film until the line has finished, plus a breath
await stage.speak("garage-mass");        // say + until in one call
```

Lines never overlap (a line that would is pushed back), so do the action a line describes *during* that line and
then `until` it. Keep lines short, concrete and true to what is on screen; one idea per line. The text is also the
subtitle. Numbers and symbols the voice might fumble go in `say`.

### On-screen graphics

All drawn by the overlay in `lib/inject.js`, in the film's one visual language (yellow accent, Bangers display type).

| call | use |
| --- | --- |
| `stage.chapter("CHAPTER 6", "The Garage", "Build the machine", seconds, pos?)` | Chapter title. Sits top-left of the arena; pass a CSS `pos` on full-screen UIs. One per scene, at the start. |
| `stage.note(sel, "Title", "text", { side, seconds, dim, pad })` | A ring around an element with a caption beside it (`side`: right, left, above, below). `dim: true` darkens everything else: use it on dense screens, not over a fight. |
| `stage.spot(sel, seconds, { dim, pad })` | Just the ring. |
| `stage.label("Title", "text", cssPos, seconds)` | A free-standing caption. |
| `stage.tag("RIPSAW", "Vertical saw", "text", "#f5b93a", seconds)` | Big lower-left name tag. |
| `stage.card({ kick, title, sub, keys: [["G", "Garage"]], mono, clear }, seconds)` | Full-screen title/summary card (`clear: true` lets the page show through). |
| `stage.fadeOut(s)` / `stage.fadeIn(s)` / `stage.black()` | Every scene starts from black (`black()` right after `goto`, then `fadeIn`) and ends with `fadeOut`. |

Captions must not cover the thing they describe, and two notes should not be up at once unless they belong
together. Check the stills.

### The game

`lib/game.mjs`:

- `startExhibition(stage, { kinds, seed, brain })` starts a repeatable exhibition match (stock weapon systems in the
  four slots, a seed, all bots on `"trained"`, `"baseline"` or `"jev"`). On a freshly loaded page the same arguments
  always give the same fight, event for event.
- `skipToFight(stage, t)` goes to a moment on the fight clock; `window.__promoEvents` in the page lists the match's
  events so far with their fight times.
- `setCamera(stage, [x, y, z], [tx, ty, tz])` points the free camera.
- `promo/dev/scout.mjs` plays matches off camera and writes their notable events to `out/scout/` for choosing moments.

Scenes that show Jev set `stage.jev = true`: off-camera time is then held to real time, because Jev's answers
arrive in real time and the latency on screen is the real figure.

`promo/dev/ui-map.md` lists the selectors of every screen and how each is operated.

## What makes the capture exact (`lib/inject.js`)

- `performance.now`, `Date`, `requestAnimationFrame`, `setTimeout` and `setInterval` follow a clock that only
  advances on `__promo.step(ms)`. CSS animations and transitions are paused and seeked to it every step.
- `Math.random` is seeded; `startExhibition` reseeds it, so a match and its particles replay identically.
- `AudioContext` is an `OfflineAudioContext` whose `currentTime` is the virtual clock. The sound engine schedules
  as usual and the whole timeline is rendered after the take; only the filmed ranges are kept.
- `/api/decide` responses are held until the virtual clock has advanced by the time the request really took.
- Chrome runs with vsync and the frame-rate limit off, which takes a screenshot from ~150 ms to ~55 ms.
