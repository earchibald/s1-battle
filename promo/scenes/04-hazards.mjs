// Chapter 3: the arena's hazards and traps. Six short clips from scouted matches (promo/dev/scout.mjs), each
// with the camera parked on the hazard in question so the trap is the subject, not the brawl.
import { startExhibition, skipToFight, setCamera } from "../lib/game.mjs";

const ROSTER = {
  r1: ["spinner", "torch", "ram", "saw"],
  r2: ["hammer", "spinner", "flipper", "torch"],
  r3: ["grabber", "ram", "torch", "spinner"],
  r4: ["ram", "flipper", "saw", "hammer"],
};

// World coordinates are (x, up, -y) of the sim's (x, y). Hazards (src/sim/arena.ts): pit (0, 7.6), kill saws
// (±5.6, 0), vents along y = -4.6, launch pad (0, 1.8), shock plates (±5.4, 7.0).
const CAM = {
  pit: { pos: [7.5, 9.5, 3.5], target: [0, 0, -5.6] },
  saws: { pos: [0, 15, 12.5], target: [0, 0, 0.4] },
  vents: { pos: [0.5, 10.5, 15], target: [0, 0, 3.6] },
  pad: { pos: [-9.5, 8.5, 5.5], target: [0, 0.5, -4.2] },
  shock: { pos: [3.5, 9, 3], target: [-4.6, 0, -6.2] },
  shove: { pos: [-7.5, 9.5, 3.5], target: [0, 0, -5.6] },
};

const TOP = { left: "50%", top: "122px", transform: "translateX(-50%)" };

/** Cut to a moment of a scouted match with the camera on a hazard. */
async function clip(stage, { kinds, seed, from, cam }) {
  await stage.goto("/", { reset: true, settle: 0.6 });
  await startExhibition(stage, { kinds, seed });
  await skipToFight(stage, from);
  await setCamera(stage, cam.pos, cam.target);
  await stage.skip(1 / 30); // one drawn frame behind the flash so the cut lands on the new camera
  await stage.ov("flash");
}

/** Film until the fight clock reaches t (slow motion stretches film time, so this is the reliable way to hit a beat). */
const filmTo = (stage, t, max = 20) => stage.runUntil((t) => window.__s1.world.fightTime >= t || window.__s1.world.phase === "ended", { args: [t], max, every: 0.1 });

export default {
  id: "04-hazards",
  title: "Hazards and traps",
  narration: {
    "haz-pit": "The arena fights back. Thirty seconds in, the pit opens, and it keeps cycling: twelve seconds open, eighteen closed.",
    "haz-saws": "Two kill-saw slots rise out of the floor every ten seconds.",
    "haz-traps": "And three traps run on their own clocks.",
    "haz-vents": "Flame vents erupt one after another, sweeping the floor.",
    "haz-pad": "A launch pad throws whatever is standing on it toward the pit.",
    "haz-shock": "And shock plates stun anything they catch.",
    "haz-smart": "Every trap telegraphs before it fires, so bots steer around them. And the smart ones use them: dragging and shoving a victim onto a live trap, or straight down the pit.",
  },
  async run(stage) {
    // The pit: CLAMP drags DOZER in at 31.9 s and is knocked in itself half a second later.
    await clip(stage, { kinds: ROSTER.r3, seed: 4, from: 26.4, cam: CAM.pit });
    await stage.black();
    await stage.skip(0.1);
    await stage.fadeIn(0.45);
    await stage.chapter("CHAPTER 3", "Hazards and traps", "The arena fights back.", 3.8);
    const pit = stage.say("haz-pit");
    await stage.run(3.2);
    await stage.label("THE PIT", "Opens at 0:30 · 12 s open, 18 s closed", TOP, 5.5);
    await filmTo(stage, 31.9);
    await stage.shot("pit");
    await stage.run(1.6);
    await stage.until(pit, 0.2);

    // Kill saws: SCORCH and DOZER both push a victim onto the raised blades at 7.7 s.
    await clip(stage, { kinds: ROSTER.r3, seed: 1, from: 5.7, cam: CAM.saws });
    const saws = stage.say("haz-saws");
    await stage.label("KILL SAWS", "Rise every 10 s", TOP, 4.2);
    await filmTo(stage, 8.6);
    await stage.shot("saws");
    await stage.until(saws, 0.3);

    // Flame vents: the first sweep runs from 12 s; PILEDRIVER leaves SCORCH on the last vent at 17 s.
    await clip(stage, { kinds: ROSTER.r2, seed: 6, from: 12.9, cam: CAM.vents });
    const traps = stage.say("haz-traps");
    await stage.label("FLAME VENTS", "A sweep every 11 s", TOP, 6);
    await stage.until(traps, 0.15);
    const vents = stage.say("haz-vents");
    await filmTo(stage, 17.2);
    await stage.shot("vents");
    await stage.until(vents, 0.5);

    // Launch pad: fires for the first time at 9 s with PILEDRIVER standing on it.
    await clip(stage, { kinds: ROSTER.r2, seed: 4, from: 6.9, cam: CAM.pad });
    const pad = stage.say("haz-pad");
    await stage.label("LAUNCH PAD", "Charges, then fires, every 9 s", TOP, 4.6);
    await filmTo(stage, 9.25);
    await stage.shot("pad");
    await stage.run(1.3);
    await stage.until(pad, 0.3);

    // Shock plates: the west plate discharges at 16 s with two bots on it.
    await clip(stage, { kinds: ROSTER.r1, seed: 6, from: 13.7, cam: CAM.shock });
    const shock = stage.say("haz-shock");
    await stage.label("SHOCK PLATES", "Take turns, one discharge every 7 s", TOP, 4.4);
    await filmTo(stage, 16.15);
    await stage.shot("shock");
    await stage.run(1.4);
    await stage.until(shock, 0.3);

    // Using the arena: DOZER shoves PILEDRIVER down the pit at 32.2 s, which ends the match. The line is timed
    // to land on the drop; the camera follows the fight until the pit's warning lights, then cuts to the pit.
    await stage.goto("/", { reset: true, settle: 0.6 });
    await startExhibition(stage, { kinds: ROSTER.r4, seed: 2 });
    await skipToFight(stage, 24.4);
    await stage.skip(1 / 30);
    await stage.ov("flash");
    const smart = stage.say("haz-smart");
    await stage.run(1.2);
    await stage.label("USE THE ARENA", "Drag and shove victims into hazards", TOP, 6);
    await filmTo(stage, 28.4);
    await setCamera(stage, CAM.shove.pos, CAM.shove.target);
    await filmTo(stage, 32.25);
    await stage.shot("shove");
    await stage.until(smart, 0.2);
    await stage.run(0.9);
    await stage.fadeOut(0.5);
  },
};
