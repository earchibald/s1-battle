# Works art: plates and how to use them

The look is the engraved plate of an old works manual lit by a lamp. Base art is monochrome engraving made by a
model; our pipeline reduces each picture to one luminance channel, a **plate** (ink black, paper white, plus alpha for
sprites). Colour, lamp light, variation and hatched darkness are put back at run time, so a few plates make many
things.

## Ids

`"<set>/<id>"`, for example `"proof/brick-wall"`, `"deep/wet-wall"`, `"offices/desk"`. A set is one spec file and one
folder of plates: `public/works/art/<set>/<id>.webp` with `public/works/art/<set>/manifest.json`. Ids are lower case,
digits and hyphens. Every run-time function accepts an id that has no plate yet and draws a hatched stand-in, so code
can use ids before the art exists and picks the plate up as soon as it is generated (on the next page load).

## Adding art

1. Write or extend a spec, `scripts/works-art/specs/<set>.json`:

   ```json
   { "set": "deep", "items": [
     { "id": "wet-wall", "kind": "texture", "subject": "rough-hewn rock wall of a wet heading, water running down in sheets, timber props", "tile": true },
     { "id": "pump", "kind": "sprite", "view": "three-quarter", "subject": "a small riveted iron ram pump on skids with a pressure gauge" },
     { "id": "shaft-top", "kind": "backdrop", "subject": "the top of a pit shaft seen from the banksman's platform" }
   ] }
   ```

   - `kind`: `texture` (tiling surface, 512 square), `sprite` (one object cut out to alpha, longest side 512) or
     `backdrop` (a scene, 1024 wide, 16:9).
   - `subject`: what to draw, plainly. The shared style (engraving, no text, machines as machines, white ground for
     sprites) is added for you from `scripts/works-art/style.json`; do not repeat it.
   - optional: `view` (`front`, `side`, `three-quarter`), `tile: false` for a texture that need not tile, `notes`
     (appended to the prompt), `aspect` (e.g. `"3:4"`, overrides the kind's), `size` (output size), and `process`
     (overrides for the processor, see below).
2. Run `node scripts/works-art/gen.mjs scripts/works-art/specs/<set>.json`. Items whose raw picture exists are skipped;
   `--only a,b` limits the run, `--force` regenerates, `--model <name>` tries another model, `--concurrency n`.
   Every run re-processes all items of the spec and merges them into the set's manifest.
3. **Look at every plate** on `http://localhost:5273/dev/works-art.html?sets=<set>`. Regenerate the bad ones with
   `--only id --force` (rewording the subject usually helps more than retrying).
4. To re-cut plates without calling the model (after changing `process` options):
   `node scripts/works-art/process.mjs scripts/works-art/specs/<set>.json [--only id]`.

Raw pictures go to `scripts/works-art/raw/<set>/<id>.png` (ignored by git, about 1.5 MB each) with a sidecar
`<id>.json` holding the exact prompt, the model, time taken and tokens (kept).

### Processor options (`process` on an item, defaults in style.json)

- all kinds: `blackPct`, `whitePct` (percentiles levelled to black and white), `gamma`.
- textures: `seamBand` (fraction of the picture used to cut the seams, default 0.14). Textures are made seamless by a
  minimum-difference cut through an overlap band in each direction, feathered.
- sprites: `cutWhite` (grey at or above which a pixel counts as paper, default 232), `pad`, `holes` (default true:
  large enclosed patches of plain paper, like the gaps under a desk, become see-through) and `holeMin` (the smallest
  such patch, as a fraction of the picture, default 0.0035; a lattice gate wants 0.0004). The processor prints every
  item where it cut holes: look at those, and set `"holes": false` when a highlight on the object was cut away.

## Run time

```ts
import { loadSet, tinted, variant, image, has, RAMPS } from "../art";          // works/art/index.ts
import { texture, spriteMaterial, sprite, standee } from "../art/three";
import { createHatch } from "../art/hatch";
```

- `loadSet(set)` fetches a manifest once (all other functions load the set themselves; call it first only if you want
  `has()` and `entry()` to answer synchronously).
- `tinted(id, ramp, opts)` gives a canvas of the plate through a ramp. `opts.lamp = { x, y, radius }` darkens away from
  a lamp with engraved hatching (positions 0..1). `opts.invert`, `opts.gamma`.
- `variant(id, seed, { ramp, grime, wear, flip, offset })` gives one deterministic variation per seed: one wall plate
  makes a whole level of different walls. Textures keep tiling.
- Canvases from `tinted` and `variant` are cached and shared: draw them, do not draw on them.
- `texture(id, ramp, { repeat, seed })` gives a three.js `CanvasTexture` at once (sRGB, repeat-wrapped for tiles),
  showing a stand-in until the plate loads; `tex.userData.ready` resolves when it has, `userData.aspect` is the plate's
  width over height. Make one texture per plate and ramp and share it between meshes.
- `sprite(id, ramp, height)` is an unlit, camera-facing sprite standing on its base; `standee(id, ramp, height)` is a
  lit, double-sided plane that takes the scene's lamps (use it in the dark).
- `createHatch(renderer)` is a full-screen pass that turns darkness into cross-hatching over a dim ground. Call
  `hatch.render(scene, camera)` instead of `renderer.render`, `hatch.setSize(w, h)` on resize, and
  `hatch.followCamera(camera)` each frame so the lines turn with the view. One knob: `hatch.setIntensity(0..1)`.

## Ramps

Each ramp runs from ink (luminance 0) to light (luminance 1), built from the game's palette.

| name | for |
|---|---|
| `stores` | the Deep, first horizon: dry stores, dust, warm lamplight on stone |
| `wet` | second horizon: seep and standing water, blue |
| `hot` | third horizon: furnace heat, red to amber |
| `old` | fourth horizon: old workings, moss green |
| `officesNight` | the Offices at night: dark green panelling up to lamp amber |
| `paper` | a printed plate: brown-black ink on paper |
| `alarm` | warning red |
| `chalk` | scraperboard on the deep green ground: lines come out pale (for drawings on the dark UI) |
| `plate` | plain grey, the plate as it is |

A ramp may also be given as your own list of hex stops, ink first.

## The style

`scripts/works-art/style.json` holds the model, the shared prompt preamble (`common`), one preamble per kind, the
view phrases and the processor defaults. Shifting the look of the whole game means editing that one file and
regenerating with `--force`.
