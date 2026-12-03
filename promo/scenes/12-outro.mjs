// Outro: what else is in the repository, how to run it, and the end card. Summary cards over a live fight
// (HUD off, slow orbiting camera). The mark "final-card" is where the assembler lands the music's last hit.
import { startExhibition, skipToFight, followCam, showHud } from "../lib/game.mjs";

export default {
  id: "12-outro",
  title: "Run it yourself",
  narration: {
    "outro-more": "There's more under the hood: headless tournaments and balance sweeps, a league where the trained brain improves itself, and a betting house you can run as a server.",
    "outro-run": "To play, clone the repository, run npm install, then npm run dev. No API key? The arena runs on the trained brain, free.",
    "outro-end": "S1 Arena. Build the machine. Write the mind.",
  },
  async run(stage) {
    await stage.goto("/", { reset: true });
    await stage.black();
    await startExhibition(stage, { kinds: ["spinner", "hammer", "torch", "ram"], seed: 5 });
    await showHud(stage, false);
    // Name tags and damage numbers would show through the cards.
    // Nothing of the game's own text behind the cards: no bot labels, no comic hit callouts.
    await stage.js(() => (["labels", "callouts"].forEach((id) => (document.getElementById(id).style.display = "none")), true));
    await skipToFight(stage, 2);
    await followCam(stage, { dist: 13, height: 8.5, angle: 0.2, orbit: 0.09, smooth: 1.5 });
    await stage.skip(0.5);
    await stage.fadeIn(0.5);
    await stage.run(0.5);

    await stage.card(
      {
        clear: true,
        kick: "Under the hood",
        title: "More to run",
        mid: true,
        mono: [
          "npx tsx scripts/headless.ts 24      headless tournaments",
          "npx tsx scripts/balance.ts 36 1     win share per weapon system",
          "npx tsx scripts/season-sim.ts 1     a whole season in a blink",
          "npm run league                      the trained brain's improvement league",
          "npm run bet:sim                     seasons against simulated bettors",
          "npm start                           the betting house at /api/bet",
        ].join("\n"),
      },
      0,
    );
    const more = stage.say("outro-more");
    await stage.run(2);
    await stage.shot("more");
    await stage.until(more, 0.5);

    await stage.card(
      {
        clear: true,
        kick: "Get started",
        title: "Run it yourself",
        mid: true,
        mono: ["npm install", "cp .env.example .env     # optional: TYPESAFE_API_KEY for Jev", "npm run dev              # then open http://localhost:5173"].join("\n"),
        keys: [
          ["G", "Garage"],
          ["Tab", "Season"],
          ["U", "Users"],
          ["L", "Event log"],
          ["8 9 0", "Jev · trained · baseline"],
          ["H", "Every key"],
        ],
      },
      0,
    );
    const run = stage.say("outro-run");
    await stage.run(2);
    await stage.shot("run");
    await stage.until(run, 0.6);

    stage.mark("final-card");
    await stage.card({ clear: true, kick: "Build the machine. Write the mind.", title: "S1 ARENA", sub: "Four robots. One arena. Every move thought out in real time." }, 0);
    await stage.ov("flash");
    await stage.run(0.5);
    const end = stage.say("outro-end");
    await stage.run(1.5);
    await stage.shot("end");
    await stage.until(end, 1.6);
    await stage.fadeOut(1.4);
    await stage.run(0.4);
  },
};
