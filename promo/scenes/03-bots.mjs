// Chapter 2: the seven weapon systems. Filmed in the art showroom (the real models under the real arena
// lighting, each cycling its weapon): the whole line-up, then a hero shot of every bot, then the line-up again.

const BOTS = [
  { id: "saw", name: "RIPSAW", kind: "Vertical saw", color: "#e6a92b", line: "Ripsaw. A vertical saw: fast, fragile, and it does damage for as long as it's touching you." },
  { id: "hammer", name: "PILEDRIVER", kind: "Pneumatic hammer", color: "#ff6b6b", line: "Piledriver. Slow and armored, with an overhead hammer that hits huge and stuns." },
  { id: "grabber", name: "CLAMP", kind: "Hydraulic jaws", color: "#2dd4bf", line: "Clamp. Hydraulic jaws that grab, crush, and drag victims into the hazards." },
  { id: "flipper", name: "LAUNCHER", kind: "Flipper wedge", color: "#ff7a1a", line: "Launcher. A pneumatic wedge that throws opponents into the air. The landing does the damage." },
  { id: "spinner", name: "CYCLONE", kind: "Bar spinner", color: "#b57bff", line: "Cyclone. A horizontal bar with wide reach and enormous knockback." },
  { id: "torch", name: "SCORCH", kind: "Flamethrower", color: "#ff5fa2", line: "Scorch. A flamethrower that half-ignores armor, and keeps burning after the flame is gone." },
  { id: "ram", name: "DOZER", kind: "Ram plate", color: "#7cff6e", line: "Dozer. No weapon at all. Just mass, a boost, and a talent for shoving bots into things." },
];

// Camera poses (world units, y up). The showroom parks its bots on the line z = 1.5 (a lone bot at x = 0); they are about a metre long, so the hero shot sits close.
const WIDE_FAR = { pos: [0, 7.8, 15.2], target: [0, 0.4, 1.5] };
const WIDE_NEAR = { pos: [0, 6.3, 13.2], target: [0, 0.4, 1.5] };
// The hero shot looks a little left of the bot so it sits right of centre, clear of the name tag.
const HERO_A = { pos: [1.95, 2.35, 6.2], target: [-0.6, 0.7, 1.5] };
const HERO_B = { pos: [1.0, 1.9, 5.6], target: [-0.55, 0.7, 1.5] };

const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const setPose = (stage, pose) =>
  stage.js(
    (pos, target) => {
      const sc = window.__show.scene;
      sc.camera.position.set(...pos);
      sc.controls.target.set(...target);
      sc.controls.update();
      return true;
    },
    pose.pos,
    pose.target,
  );

/** Film a camera move from one pose to another. */
async function dolly(stage, from, to, seconds, curve = ease, midShot = null) {
  const n = Math.round(seconds * stage.fps);
  await stage.run(seconds, async (i) => {
    await setPose(stage, { pos: mix(from.pos, to.pos, curve((i + 1) / n)), target: mix(from.target, to.target, curve((i + 1) / n)) });
    if (midShot && i === Math.floor(n / 2)) await stage.shot(midShot);
  });
}

async function showroom(stage, query, pose) {
  await stage.goto(`/dev/showroom.html?${query}`, { settle: 0.5 });
  // The showroom's own floating name tags would double up with the film's.
  await stage.js(() => ((document.getElementById("labels").style.display = "none"), true));
  // The game keeps its free camera at least 8 units out; a beauty shot wants to be closer.
  await stage.js(() => ((window.__show.scene.controls.minDistance = 1), true));
  await setPose(stage, pose);
}

export default {
  id: "03-bots",
  title: "The bots",
  narration: {
    "bots-intro": "Seven weapon systems, and each one fights differently.",
    ...Object.fromEntries(BOTS.map((b) => [`bots-${b.id}`, b.line])),
    "bots-outro": "The default roster is the first four. But any bot can go in any slot.",
  },
  async run(stage) {
    await showroom(stage, "view=row&fight=5", WIDE_FAR);
    await stage.black();
    await stage.skip(0.3);
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 2", "The bots", "Seven weapon systems.", 3.2, { left: "60px", top: "64px" });
    const intro = stage.say("bots-intro");
    await dolly(stage, WIDE_FAR, WIDE_NEAR, Math.max(3.4, intro.duration + 0.5));
    await stage.shot("lineup");

    for (const b of BOTS) {
      await showroom(stage, `kinds=${b.id}&view=close&fight=5`, HERO_A);
      // Let the weapon demo get going so the cut lands on movement.
      await stage.skip(0.7);
      const line = stage.say(`bots-${b.id}`);
      await stage.ov("flash");
      await stage.tag(b.name, b.kind, "", b.color, line.duration + 0.1);
      await dolly(stage, HERO_A, HERO_B, line.duration + 0.45, (k) => k, b.id);
    }

    await showroom(stage, "view=row&fight=5", WIDE_NEAR);
    await stage.skip(1.2);
    const outro = stage.say("bots-outro");
    await stage.ov("flash");
    await dolly(stage, WIDE_NEAR, WIDE_FAR, outro.duration + 0.9);
    await stage.shot("wide");
    await stage.fadeOut(0.5);
  },
};
