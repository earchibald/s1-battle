// Chapter 1: what a match is, and how to read the screen. One exhibition match, start to result card.
import { startExhibition, skipToFight } from "../lib/game.mjs";

export default {
  id: "02-arena",
  title: "The match",
  narration: {
    "arena-rules": "Here's how it works. Every match is a four-bot free-for-all. Three minutes on the clock, and the last robot standing wins. If time runs out, the judges score health, then damage dealt.",
    "arena-crits": "Big moments get a comic-book callout. And critical hits are earned, not rolled: a saw bite from behind, a hammer on a stunned bot, a flip into the wall. A crit does one and three-quarter times the damage, and buys a beat of slow motion.",
    "arena-cards": "Each bot has a card. Health on top, weapon charge under it, and below that, the decision it just made: the maneuver, the target, and how confident the brain was.",
    "arena-top": "Up top are the match clock and the hazard timers. On the right, the ticker calls the action as it happens.",
    "arena-result": "When it's over, the result card shows placings, damage and eliminations. Then the next match starts on its own.",
  },
  async run(stage) {
    await stage.goto("/", { reset: true });
    await stage.black();
    // Default roster (saw, hammer, jaws, flipper), seed 1: a 56 s fight with a hammer crit at 3 s, a K.O. at 17 s,
    // the pit opening at 30 s and PILEDRIVER finishing it.
    await startExhibition(stage, { kinds: ["saw", "hammer", "grabber", "flipper"], seed: 1 });
    await stage.skip(0.2);
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 1", "The match", "Four bots. Three minutes. Last one standing.", 4.5);
    await stage.run(0.4);
    await stage.speak("arena-rules");

    const crits = stage.say("arena-crits");
    await stage.run(1.2);
    await stage.label("CRITICAL HITS · ×1.75", "Rear saw bite · hammer on a stunned bot · flip into a wall", { left: "50%", top: "118px", transform: "translateX(-50%)" }, 9);
    await stage.until(crits);

    const cards = stage.say("arena-cards");
    const card = "#hud-cards .card:nth-child(2)"; // PILEDRIVER, who survives
    await stage.run(0.8);
    await stage.note(`${card} .bar.hp`, "Health", "Drops as the bot takes damage", { seconds: 2.7, dim: false, pad: 5 });
    await stage.run(2.9);
    await stage.note(`${card} .charge-row`, "Weapon charge", "Ready, spinning up or recharging", { seconds: 2.5, dim: false, pad: 5 });
    await stage.run(2.7);
    // Up until just before the next line's first label, so two captions are never on screen together.
    await stage.note(`${card} .decision`, "Last decision", "Maneuver → target, and the brain's confidence in each option", { seconds: Math.max(2.5, cards.end - stage.time + 0.3), dim: false, pad: 5 });
    await stage.until(cards);

    const top = stage.say("arena-top");
    await stage.run(0.5);
    await stage.note("#hud-time", "Match clock", "Three minutes, counting down", { side: "below", seconds: 2.6, dim: false, pad: 6 });
    await stage.run(2.2);
    await stage.note("#hud-hazards", "Hazard timers", "Pit, kill saws and the three traps", { side: "below", seconds: 2.8, dim: false, pad: 6 });
    await stage.run(2.6);
    await stage.note("#hud-ticker", "Ticker", "Play-by-play", { side: "left", seconds: 2.8, dim: false, pad: 6 });
    await stage.until(top, 0.6);

    // Cut ahead to the finish.
    await stage.fadeOut(0.35);
    await skipToFight(stage, 53.6);
    await stage.fadeIn(0.35);
    const result = stage.say("arena-result");
    await stage.runUntil(() => window.__s1.world.phase === "ended", { max: 12, every: 0.1 });
    await stage.shot("final-blow");
    await stage.run(2.2);
    await stage.note("#hud-result .result-card", "Result", "Placings · damage · eliminations", { side: "right", seconds: 3.5, dim: false, pad: 6 });
    await stage.shot("result");
    await stage.until(result, 1.2);
    await stage.fadeOut(0.5);
  },
};
