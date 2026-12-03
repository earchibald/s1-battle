// Generates the soundtrack (cached in out/music/): one trailer track and two quieter beds for the tutorial.
// Each track is then described by a listening model (vocals? energy? problems?) into out/music/notes.json,
// because whoever runs this may not be able to listen.
//   node promo/music.mjs [--redo=trailer]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { music, ask } from "./lib/gemini.mjs";
import { OUT } from "./lib/stage.mjs";

const dir = path.join(OUT, "music");
mkdirSync(dir, { recursive: true });
const redo = (process.argv.find((a) => a.startsWith("--redo=")) ?? "").split("=")[1];

export const TRACKS = {
  trailer:
    "Instrumental only, absolutely no vocals or voices. A 60-second video-game trailer cue for a robot combat arena: hard-hitting industrial synthwave at 128 BPM. Opens immediately with a tense pulsing bass and metallic hits, a short riser, then a huge drop at about ten seconds into a driving four-on-the-floor kick, distorted saw bass, heroic synth lead and stadium percussion. Keeps building with fills, and ends on one big final hit with a short ring-out.",
  "bed-a":
    "Instrumental only, absolutely no vocals or voices. Electronic instruments only: synthesizers and a drum machine. No acoustic guitar, no piano, no strings. Background underscore for a voice-over about a robot combat video game: steady mid-tempo electro groove at 108 BPM, round analog synth bass, a soft pulsing synth arpeggio, light crisp electronic drums, a little industrial metallic texture. Confident and curious, unobtrusive, no lead melody, no big drops or breakdowns, the same energy from start to finish so it can sit quietly under speech and loop.",
  "bed-b":
    "Instrumental only, absolutely no vocals or voices. Background underscore for a video-game tutorial voice-over: mid-tempo synthwave at 110 BPM with a rolling bassline, muted arpeggios, gentle side-chained pads and tight electronic drums. Forward-moving and optimistic but understated, no lead melody that competes with speech, no breakdowns, consistent energy throughout so it can loop.",
};

const seconds = (file) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout.trim());

if (import.meta.url === `file://${process.argv[1]}`) {
  const notesPath = path.join(dir, "notes.json");
  const notes = existsSync(notesPath) ? JSON.parse(readFileSync(notesPath, "utf8")) : {};
  await Promise.all(
    Object.entries(TRACKS).map(async ([name, prompt]) => {
      const file = path.join(dir, `${name}.mp3`);
      if (!existsSync(file) || redo === name) {
        const a = await music(prompt);
        writeFileSync(file, a.data);
        delete notes[name];
      }
      if (!notes[name]) {
        const heard = await ask(
          `This is a generated music track meant as ${name === "trailer" ? "the cue for a 50-second robot-combat video game trailer" : "a quiet background bed under tutorial voice-over"}. Listen to all of it and answer as JSON: {"vocals": true|false (any singing, speech or vocal sounds), "bpm": number, "character": "one sentence", "sections": [{"from": seconds, "to": seconds, "what": "short description", "energy": 1-10}], "first_big_hit_at": seconds or null, "ends_cleanly": true|false, "problems": "anything wrong: artifacts, abrupt cuts, off-brief material; or none"}`,
          { media: [{ mimeType: "audio/mpeg", data: readFileSync(file) }], json: true },
        );
        try {
          notes[name] = { seconds: seconds(file), ...JSON.parse(heard) };
        } catch {
          notes[name] = { seconds: seconds(file), raw: heard };
        }
      }
      console.log(name, JSON.stringify(notes[name]));
    }),
  );
  writeFileSync(notesPath, JSON.stringify(notes, null, 1));
}
