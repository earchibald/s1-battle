// Chapter 4: the three brains. One live exhibition match on the real Jev model, then one bot is walked through
// Jev → Trained → Baseline, then 9 / 0 / 8 switch everybody. Jev's answers are not repeatable, so nothing here
// depends on what happens in the fight: cards are picked by who is still standing when the beat arrives.
import { startExhibition } from "../lib/game.mjs";
import { castStorage } from "./_cast.mjs";
import { frame, shown, live, liveUntil, cardOf, badgeTo, trackBubble, noteAt, jevFigures } from "./_brains.mjs";

export default {
  id: "05-brains",
  title: "Three brains",
  narration: {
    "brain-intro": "Now the brains. Every bot can run on any of three, and you can switch them live.",
    "brain-jev": "Jev is TypeSafe's System One model. Several times a second, each bot sends a plain-English description of what it sees, and gets back a typed decision: who to target, which maneuver to run, and the chance it's about to be hit.",
    "brain-card": "The card shows each answer: the maneuver and its target, the probability of every option, the danger, and how long Jev took, in milliseconds.",
    // Said instead of brain-card when the frame is too short for the card's danger / latency line.
    "brain-card-short": "The card shows each answer: the maneuver, its target, and how sure Jev was.",
    // Seen on screen over eight drafts. Six of them: the panel's average 107 to 149 ms, p95 208 to 305 ms, most
    // card readings 70 to 210 ms. Two, with several other captures loading the machine: average 158 to 209 ms,
    // p95 up to 376 ms, cards up to 441 ms. Film this scene on a quiet machine or the line is too kind; the
    // safe wording is "Jev answers in a fraction of a second, so the whole fight runs in real time."
    "brain-latency": "Jev answers in about a tenth of a second, so the whole fight runs in real time.", // filmed take: 437 decisions, 97 ms average, p95 154 ms
    "brain-click": "Click a bot's badge to cycle its brain.",
    "brain-trained": "The trained brain is a small neural network that learned from the simulator itself. It runs in the browser in a fraction of a millisecond. No server, no cost.",
    "brain-baseline": "The baseline is a scripted rule tree, so there's always an apples-to-apples comparison.",
    "brain-all": "Or press a number key to switch every bot at once: nine for trained, zero for baseline, eight for Jev.",
  },
  async run(stage) {
    stage.jev = true; // real Jev: the clock may not outrun the model
    // A card only shows its danger / latency line in a viewport at least 960 px tall (see _brains.mjs frame()).
    // Without the extra height the scene still runs: the notes on that line are skipped and the card line is
    // the short one.
    await frame(stage, { minHeight: 960 });
    const note = async (sel, ...rest) => ((await shown(stage, sel)) ? stage.note(sel, ...rest) : null);
    const reads = (sel, text) => stage.js((s, t) => !!window.__promo.find(s)?.textContent.includes(t), sel, text);
    const sturdy = ["PILEDRIVER", "CLAMP", "LAUNCHER"];
    const figures = async (when) => console.log(`[05-brains] ${when}:`, JSON.stringify(await jevFigures(stage)));

    await stage.goto("/", { reset: true, storage: castStorage() });
    await stage.black();
    await startExhibition(stage, { kinds: ["saw", "hammer", "grabber", "flipper"], seed: 4, brain: "jev" });
    await stage.skip(0.2);
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 4", "Three brains", "Jev. Trained. Baseline.", 4.5);
    await stage.run(0.8);

    // The badges, while the countdown runs.
    const intro = stage.say("brain-intro");
    await live(stage, 1.5);
    for (let i = 1; i <= 4; i++) await stage.spot(`#hud-cards > .card:nth-child(${i}) button.brain-toggle`, 3.2, { dim: false, pad: 4 });
    await stage.shot("badges");
    await liveUntil(stage, intro, 1.4);

    // Jev at work: bubbles over the bots, then the typed decision on a card.
    const jev = stage.say("brain-jev");
    await live(stage, 2.2);
    await trackBubble(stage, "Thinking out loud", "Each bubble is a new decision from Jev", 5.0);
    await live(stage, 2.6);
    await stage.shot("bubbles");
    await live(stage, 2.9);
    let card = await cardOf(stage, sturdy);
    await stage.note(`${card.sel} .decision`, "Typed decision", "Target · maneuver · danger", { seconds: 5.2, dim: false, pad: 5 });
    await live(stage, 1.5);
    await stage.shot("typed-decision");
    await liveUntil(stage, jev);

    // The decision block, part by part.
    card = await cardOf(stage, sturdy);
    const parts = stage.say((await shown(stage, `${card.sel} .decision-meta`)) ? "brain-card" : "brain-card-short");
    await live(stage, 0.9);
    await stage.note(`${card.sel} .decision-main`, "Decision", "Maneuver → target", { seconds: 2.5, dim: false, pad: 5 });
    await live(stage, 2.7);
    await stage.note(`${card.sel} .probs`, "Probabilities", "How sure Jev is of each option", { seconds: 2.6, dim: false, pad: 5 });
    await live(stage, 1.3);
    await stage.shot("card-probs");
    await live(stage, 1.5);
    await note(`${card.sel} .decision-meta`, "Danger · latency", "Chance of being hit · Jev's round trip", { seconds: 3.4, dim: false, pad: 5 });
    await live(stage, 1.3);
    await stage.shot("card-latency");
    await figures("card beat");
    await liveUntil(stage, parts, 1.2);

    // The Jev panel has had half a minute to count.
    const latency = stage.say("brain-latency");
    await stage.moveTo("#hud-jev .jev-grid", 0.9);
    const jp = await stage.rect("#hud-jev");
    const hz = await stage.rect("#hud-hazards");
    await noteAt(stage, "#hud-jev", "Jev panel", "Decisions · average latency · p95 · tokens", { right: stage.width - jp.x + 18 + "px", top: Math.max(jp.y, hz.y + hz.h + 12) + "px" }, { seconds: 5.4 });
    await live(stage, 1.6);
    await stage.shot("jev-panel");
    await figures("panel beat");
    await liveUntil(stage, latency, 2.0);

    // One bot, one badge: Jev → Trained. (badgeTo copes with the match ending or the bot dying mid-cycle.)
    let bot = await cardOf(stage, sturdy, 0.45);
    const click = stage.say("brain-click");
    bot = await badgeTo(stage, bot.id, "trained", { move: 0.9, after: 0.3 });
    await stage.note("#hud-ticker", "Ticker", "Confirms every switch", { side: "left", seconds: 2.6, dim: false, pad: 6 });
    await stage.shot("switched-trained");
    await liveUntil(stage, click, 1.0);

    const trained = stage.say("brain-trained");
    await live(stage, 0.5);
    await stage.note("#hud-net", "Trained brain", "The network, loaded in this page", { side: "left", seconds: 4.2, dim: false, pad: 6 });
    await live(stage, 2.2);
    await stage.shot("net-panel");
    await live(stage, 2.6);
    // If the fight ended and restarted under this line, the bot is back on Jev: one more click. The note only
    // goes up when the card really reads microseconds (during a countdown no brain has answered yet).
    bot = await badgeTo(stage, bot.id, "trained", { move: 0.4, after: 0.3 });
    if (await reads(`${bot.sel} .latency`, "µs")) await note(`${bot.sel} .decision-meta`, "Decision time", "Microseconds, on your own machine", { seconds: 3.6, dim: false, pad: 5 });
    await live(stage, 1.4);
    await stage.shot("trained-micros");
    await liveUntil(stage, trained, 1.2);

    // Trained → Baseline.
    const baseline = stage.say("brain-baseline");
    bot = await badgeTo(stage, bot.id, "baseline", { move: 0.3, after: 0.5 });
    // The card's last line reads "scripted"; where the frame is too short for it, the badge says BASELINE.
    const meta = `${bot.sel} .decision-meta`;
    await stage.note((await shown(stage, meta)) ? meta : `${bot.sel} button.brain-toggle`, "Baseline", "Scripted: a rule tree, no model", { seconds: 3.4, dim: false, pad: 5 });
    await live(stage, 1.0);
    await stage.shot("switched-baseline");
    await liveUntil(stage, baseline, 1.0);

    // Baseline → back to Jev: the cycle is complete.
    bot = await badgeTo(stage, bot.id, "jev", { move: 0.3, after: 1.4 });
    await stage.shot("back-to-jev");

    // Everyone at once. A Jev fight is usually down to two bots by now, and four live badges flipping together
    // is the picture, so with two or fewer left N starts a fresh match first (its countdown runs under the line).
    if ((await stage.js(() => (window.__s1.world.phase === "ended" ? 0 : window.__s1.world.alive.length))) <= 2) await stage.key("n", "New match", { after: 0.7, ms: 1100 });
    const all = stage.say("brain-all");
    await live(stage, 2.6);
    await stage.key("9", "Every bot: trained", { after: 1.5, ms: 1500 });
    await stage.shot("all-trained");
    await stage.key("0", "Every bot: baseline", { after: 1.5, ms: 1500 });
    await stage.shot("all-baseline");
    await stage.key("8", "Every bot: Jev", { after: 1.3, ms: 1500 });
    await stage.shot("all-jev");
    await liveUntil(stage, all);
    await live(stage, 3.2);
    await figures("end");
    await stage.fadeOut(0.5);
  },
};
