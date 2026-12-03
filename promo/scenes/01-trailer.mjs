// The trailer: about a minute, cut to the music. A slow reveal of the line-up, the title on the drop, then
// scouted fight moments (promo/dev/scout.mjs) with the HUD off and a close follow camera, a flash of the Garage
// and the season, and the end card. Shot lengths are whole bars of the trailer track so cuts land on the beat.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { OUT } from "../lib/stage.mjs";
import { startExhibition, skipToFight, followCam, showHud } from "../lib/game.mjs";
import { ANA, castStorage, garageKey } from "./_cast.mjs";
import { HAVOC_BUILD } from "./_havoc.mjs";

// The cut follows the generated trailer track. promo/music.mjs has a listening model describe it
// (out/music/notes.json): tempo, the first big hit, and where the driving part gives way to the ring-out.
// Without notes, the track's brief: 128 BPM, drop after four bars, 24 bars of drive.
function musicGrid() {
  const file = path.join(OUT, "music", "notes.json");
  const t = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")).trailer ?? {}) : {};
  const bar = (60 / (t.bpm ?? 128)) * 4;
  const drop = Math.max(2, Math.round((t.first_big_hit_at ?? bar * 4) / bar)) * bar;
  const tail = (t.sections ?? []).findLast((x) => /outro|tail|fad/i.test(x.what))?.from ?? drop + bar * 24;
  return { bar, drop, bars: Math.max(22, Math.round((tail - drop) / bar)) };
}

const R = {
  r0: ["saw", "hammer", "grabber", "flipper"],
  r1: ["spinner", "torch", "ram", "saw"],
  r2: ["hammer", "spinner", "flipper", "torch"],
  r3: ["grabber", "ram", "torch", "spinner"],
  r4: ["ram", "flipper", "saw", "hammer"],
  r5: ["torch", "grabber", "spinner", "flipper"],
};

/** Cut to a scouted fight moment: HUD off, letterbox on, follow camera on the bots involved. */
async function action(stage, { kinds, seed, from, cam }) {
  await stage.goto("/", { reset: true, settle: 0.5 });
  await startExhibition(stage, { kinds, seed });
  await showHud(stage, false);
  await stage.ov("bars", true);
  await skipToFight(stage, from - 0.4);
  await followCam(stage, cam);
  await stage.skip(0.4); // the camera settles and the letterbox closes off screen
  await stage.ov("flash");
}

const showroomPose = (stage, pos, target) =>
  stage.js(
    (pos, target) => {
      const sc = window.__show.scene;
      sc.controls.minDistance = 1;
      sc.camera.position.set(...pos);
      sc.controls.target.set(...target);
      sc.controls.update();
      return true;
    },
    pos,
    target,
  );

export default {
  id: "01-trailer",
  title: "Trailer",
  style: "dramatic, confident, clear diction, measured", // Gemini narrator
  voice: { stability: 0.35, style: 0.55, speed: 0.9 }, // ElevenLabs narrator: more drama, a touch slower
  narration: {
    // `say` adds the pauses a trailer read needs (ElevenLabs honours <break> tags); the subtitle shows `text`.
    "trailer-1": { text: "Four robots. One arena. No remote controls.", say: 'Four robots. <break time="0.45s" /> One arena. <break time="0.45s" /> No remote controls.' },
    "trailer-2": "Every bot thinks for itself, choosing its target and its next move several times a second.",
    "trailer-3": { text: "Build the machine. Write the mind.", say: 'Build the machine. <break time="0.4s" /> Write the mind.' },
    "trailer-4": { text: "Run a season. Back your bot.", say: 'Run a season. <break time="0.4s" /> Back your bot.' },
    "trailer-5": { text: "This is S1 Arena.", say: "This is S One Arena." },
  },

  async run(stage) {
    const { bar, drop, bars } = musicGrid();

    // --- Before the drop: a low, slow pass along the line-up. ---
    await stage.goto("/dev/showroom.html?view=row&fight=5", { reset: true, settle: 0.5 });
    await stage.js(() => ((document.getElementById("labels").style.display = "none"), true));
    await stage.black();
    await stage.ov("bars", true);
    const A = { pos: [-9.2, 1.5, 5.4], target: [-6.2, 0.7, 1.5] };
    const B = { pos: [5.2, 1.85, 6.4], target: [4.2, 0.7, 1.5] };
    await showroomPose(stage, A.pos, A.target);
    await stage.skip(0.9);
    await stage.ov("fade", false, 1.2);
    const reveal = drop - 0.45;
    const n = Math.round(reveal * stage.fps);
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    let line1 = null;
    await stage.run(reveal, async (i) => {
      const k = (i + 1) / n;
      await showroomPose(stage, mix(A.pos, B.pos, k), mix(A.target, B.target, k));
      if (!line1 && i / stage.fps >= 0.9) line1 = stage.say("trailer-1");
      if (i === Math.round(n * 0.55)) await stage.shot("lineup");
    });
    await stage.ov("fade", true, 0.35);
    await stage.run(0.45);

    // --- The drop: title, two bars. ---
    await stage.ov("bars", false);
    await stage.card({ kick: "Jev robot battles", title: "S1 ARENA" }, 0);
    await stage.ov("fade", false, 0);
    await stage.ov("flash");
    await stage.run(0.6);
    await stage.shot("title");
    await stage.run(bar * 2 - 0.6);

    // --- Fight montage. A shot is a whole number of bars so every cut lands on the beat. ---
    let used = 2;
    const shot = async (name, spec, nBars, during = null) => {
      await action(stage, spec);
      await stage.ov("clear");
      if (during) {
        await stage.run(0.4);
        stage.say(during);
        await stage.run((bar * nBars) / 2 - 0.4);
      } else await stage.run((bar * nBars) / 2);
      await stage.shot(name);
      await stage.run((bar * nBars) / 2);
      used += nBars;
    };
    // PILEDRIVER's hammer crit (12.9 s) and RIPSAW finishing LAUNCHER (14.7 s).
    await shot("hammer", { kinds: R.r4, seed: 7, from: 11.9, cam: { ids: ["PILEDRIVER", "RIPSAW", "LAUNCHER"], dist: 8.5, height: 4.6, angle: 0.3, orbit: 0.18 } }, 2, "trailer-2");
    // DOZER's 75-point ram into RIPSAW against the wall (19.0 s).
    await shot("ram", { kinds: R.r1, seed: 1, from: 17.5, cam: { ids: ["DOZER", "RIPSAW"], dist: 7.5, height: 4, angle: -0.6, orbit: -0.2 } }, 2);
    // LAUNCHER flips CYCLONE into the wall for 48 (15.8 s).
    await shot("flip", { kinds: R.r5, seed: 3, from: 14.5, cam: { ids: ["LAUNCHER", "CYCLONE"], dist: 8, height: 4.4, angle: 0.9, orbit: 0.15 } }, 2);
    // CLAMP drags DOZER into the pit and follows it down (31.9 s, 32.4 s).
    await shot("pit", { kinds: R.r3, seed: 4, from: 30.3, cam: { ids: ["CLAMP", "DOZER"], dist: 9, height: 5.5, angle: 0.5, orbit: 0.1 } }, 2);

    // --- Build the machine: the Garage on Ana's HAVOC, a tab per half bar. ---
    await stage.goto("/", { reset: true, settle: 0.6, storage: { ...castStorage(), [garageKey(ANA)]: { version: 1, builds: [HAVOC_BUILD] } } });
    await startExhibition(stage, { seed: 3 });
    await skipToFight(stage, 4);
    await stage.js(() => (window.__s1.designer.show(), true));
    await stage.skip(0.5);
    await stage.ov("flash");
    stage.say("trailer-3");
    await stage.run(bar);
    await stage.shot("garage");
    await stage.js(() => (document.querySelector('.dz-tabs button[data-tab="baseline"]').click(), true));
    await stage.run(bar / 2);
    await stage.shot("garage-rules");
    await stage.js(() => (document.querySelector('.dz-tabs button[data-tab="trained"]').click(), true));
    await stage.run(bar / 2);
    used += 2;

    // --- Run a season: the hub after three fixtures, then the book. ---
    await stage.js(() => (window.__s1.designer.hide(), window.__s1.season.show(), true));
    await stage.skip(0.3);
    await stage.js(() => (window.__promo.seedNext(424242), document.querySelector('.sz:not(.ac) [data-act="start"]').click(), true));
    const priced = () => !document.querySelector(".bt-pricing") && !!document.querySelector(".bt-sel");
    await stage.skipUntil(priced, { max: 400, every: 0.5 });
    for (let i = 0; i < 3; i++) {
      await stage.js(() => (document.querySelector('.sz:not(.ac) [data-act="sim"]').click(), true));
      await stage.skip(0.5);
      await stage.skipUntil(priced, { max: 400, every: 0.5 });
    }
    await stage.skip(0.2);
    await stage.ov("flash");
    stage.say("trailer-4");
    await stage.run(bar);
    await stage.shot("season");
    await stage.js(() => (document.querySelector(".bt-market.k-match_win .bt-sel:not([disabled])")?.click(), true));
    await stage.skip(0.1);
    await stage.js(() => (document.querySelector(".bt-slip")?.scrollIntoView({ block: "center" }), true));
    await stage.run(bar);
    await stage.shot("betting");
    used += 2;

    // --- The track's peak: traps, then four one-bar hits, then the knockout. ---
    // Two bots on the west shock plate when it discharges (16.0 s).
    await shot("shock", { kinds: R.r1, seed: 6, from: 14.9, cam: { ids: ["SCORCH", "RIPSAW", "DOZER"], dist: 8.5, height: 4.8, angle: 0.4, orbit: 0.16 } }, 2);
    // The launch pad throws PILEDRIVER (9.0 s).
    await shot("pad", { kinds: R.r2, seed: 4, from: 7.9, cam: { ids: ["PILEDRIVER", "SCORCH"], dist: 8.5, height: 4.4, angle: -0.9, orbit: -0.15 } }, 2);
    // CYCLONE's bar launches RIPSAW (3.6 s).
    await shot("bar", { kinds: R.r1, seed: 3, from: 3.0, cam: { ids: ["CYCLONE", "RIPSAW"], dist: 7.5, height: 4, angle: 0.2, orbit: 0.25 } }, 1);
    // DOZER pins RIPSAW on the wall for 73 (24.2 s).
    await shot("pin", { kinds: R.r4, seed: 7, from: 23.5, cam: { ids: ["DOZER", "RIPSAW"], dist: 7.5, height: 3.8, angle: -0.3, orbit: -0.25 } }, 1);
    // PILEDRIVER's 51-point hammer on RIPSAW (15.4 s).
    await shot("slam", { kinds: R.r0, seed: 1, from: 14.8, cam: { ids: ["PILEDRIVER", "RIPSAW"], dist: 7, height: 3.8, angle: 0.7, orbit: 0.25 } }, 1);
    // LAUNCHER throws CYCLONE into the wall (31.2 s).
    await shot("throw", { kinds: R.r5, seed: 8, from: 30.6, cam: { ids: ["LAUNCHER", "CYCLONE"], dist: 7.5, height: 4, angle: -0.8, orbit: 0.25 } }, 1);
    // LAUNCHER wrecks CYCLONE (33.6 s). Whatever bars are left of the drive go to this shot.
    await shot("ko", { kinds: R.r2, seed: 3, from: 32.3, cam: { ids: ["LAUNCHER", "CYCLONE"], dist: 7.5, height: 4, angle: -0.4, orbit: 0.22 } }, Math.max(2, bars - used));

    // --- End card, on the track's last hit. ---
    await stage.ov("bars", false);
    await stage.card({ kick: "Build the machine. Write the mind.", title: "S1 ARENA", sub: "Realtime robot battles, thought out by Jev." }, 0);
    await stage.ov("flash");
    await stage.run(0.5);
    const line5 = stage.say("trailer-5");
    await stage.run(0.8);
    await stage.shot("end");
    await stage.until(line5, 0);
    await stage.run(Math.max(0.3, bar * 3 - line5.duration - 1.3));
    await stage.fadeOut(0.8);
  },
};
