// Chapter 5: the event log, then the controls. Trained brains throughout, so every fight here is repeatable.
// Three matches of CYCLONE, SCORCH, DOZER and RIPSAW: the first plays out off camera so the log has a past
// ("This match" then has something to hide), the second runs under the log, and N on camera starts the third
// for pause, speed, camera, debug, mute and the key list.
import { startExhibition, skipToFight } from "../lib/game.mjs";
import { castStorage } from "./_cast.mjs";
import { frame, noteAt, nextMatch, seedNextMatch, recordEvents } from "./_brains.mjs";

const KINDS = ["spinner", "torch", "ram", "saw"];
// Scouted (trained brains): as the second match of a page, seed 10 runs 58.7 s (RIPSAW out at 18.5 s, SCORCH at
// 27.4 s); as the third, seed 11 runs 48.7 s with all four bots alive for the first 30 s.
const LOG_SEED = 10;
const CONTROLS_SEED = 11;

export default {
  id: "06-controls",
  title: "Log and controls",
  narration: {
    "ctl-log": "Every thought and every action is kept in the event log. Press L to open it.",
    "ctl-scroll": "Scroll back at your own pace. The log waits, and counts what you missed.",
    "ctl-search": "Press slash to search: a bot, a move, any word.",
    "ctl-filter": "Filter by category, by bot, or to this match alone.",
    "ctl-new": "N starts a new match.",
    "ctl-pause": "P pauses the match.",
    "ctl-speed": "Minus and equals change the speed: half, normal or double.",
    "ctl-cam": "V switches to the free camera. Drag to orbit, right-drag to pan, scroll to zoom.",
    "ctl-auto": "Press V again and the auto camera takes over.",
    "ctl-debug": "Backquote draws each bot's navigation line. M mutes the sound.",
    "ctl-keys": "H lists every key, with F11 for fullscreen.",
    "ctl-news": "The version chip shows what's new.",
  },
  async run(stage) {
    await frame(stage);
    const at = (fx, fy) => ({ x: Math.round(stage.width * fx), y: Math.round(stage.height * fy) });
    const top = { left: "50%", top: "124px", transform: "translateX(-50%)" };
    const fight = () => stage.js(() => `${window.__s1.world.phase} ${window.__s1.world.fightTime.toFixed(1)}s`);

    await stage.goto("/", { reset: true, storage: castStorage() });
    await stage.black();
    // Match one, start to finish, off camera.
    await startExhibition(stage, { kinds: KINDS, seed: 4, brain: "trained" });
    await stage.skipUntil(() => window.__s1.world.phase === "ended", { max: 200, every: 1 });
    await stage.skip(1);
    // Match two: the one under the log.
    await nextMatch(stage, LOG_SEED);
    await recordEvents(stage);
    await skipToFight(stage, 4);
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 5", "Log and controls", "See every thought. Run the show.", 4.5);
    await stage.run(0.4);

    /* ------------------------------------------------------------ the event log ------------- */
    const log = stage.say("ctl-log");
    await stage.run(0.4);
    await stage.spot("button.evlog-tab", 2.6, { dim: false, pad: 5 });
    await stage.run(2.5);
    await stage.key("l", "Event log", { after: 0.5 });
    await stage.note(".evlog-list", "Thoughts and actions", "Each line is timed. A thought names its brain", { side: "left", seconds: 3.2, dim: false, pad: 0 });
    await stage.run(1.2);
    await stage.shot("log-open");
    await stage.until(log, 1.4);

    const scroll = stage.say("ctl-scroll");
    await stage.moveTo(".evlog-list", 0.6);
    await stage.scroll(".evlog-list", -620, 1.6);
    await stage.run(1.0);
    const panel = await stage.rect(".evlog-panel");
    const pill = await stage.rect("button.evlog-jump");
    await noteAt(stage, "button.evlog-jump", "Not following", "The pill counts new lines. Click it to catch up", { right: stage.width - panel.x + 16 + "px", top: pill.y - 22 + "px" }, { seconds: 2.4, pad: 5 });
    await stage.run(0.4);
    await stage.shot("log-scrolled");
    await stage.until(scroll, 0.5);
    await stage.click("button.evlog-jump", { move: 0.5, after: 0.7 });

    const search = stage.say("ctl-search");
    await stage.key("/", "Search the log", { after: 0.5 });
    await stage.type("flank", { cps: 8 });
    await stage.run(0.8);
    await stage.shot("log-search");
    await stage.until(search, 1.2);
    // Backspace, not Esc: after an Escape key press the next mouse event stalls for minutes in headless Chrome.
    await stage.key("Backspace", "Clear", { cap: "⌫", after: 0.02, ms: 900 });
    for (let i = 0; i < 4; i++) await stage.key("Backspace", false, { after: 0.02 });
    await stage.run(0.3);

    const filter = stage.say("ctl-filter");
    await stage.click(".evlog-chip.cat-thought", { move: 0.5, after: 1.1 });
    await stage.shot("log-no-thoughts");
    await stage.click(".evlog-bots >> text=CYCLONE", { move: 0.45, after: 1.1 });
    await stage.shot("log-one-bot");
    await stage.click(".evlog-chip.evlog-matchonly", { move: 0.45, after: 1.1 });
    await stage.shot("log-this-match");
    await stage.until(filter, 1.0);
    console.log("[06-controls] log closes at", await fight(), "focus:", await stage.js(() => document.activeElement?.className));
    await stage.key("l", "Close the log", { after: 0.5 });

    /* ------------------------------------------------------------ the controls -------------- */
    await seedNextMatch(stage, CONTROLS_SEED);
    const fresh = stage.say("ctl-new");
    await stage.key("n", "New match", { after: 0.6 });
    await recordEvents(stage);
    await stage.until(fresh);
    await stage.runUntil(() => window.__s1.world.phase === "fighting" && window.__s1.world.fightTime >= 1.5, { max: 8, every: 0.1 });

    const pause = stage.say("ctl-pause");
    await stage.run(0.9);
    await stage.key("p", "Pause", { after: 0.2 });
    await stage.spot('#hud-controls [data-k="pause"]', 1.6, { dim: false, pad: 4 });
    await stage.run(0.8);
    await stage.shot("paused");
    await stage.until(pause, 0.5);
    await stage.key("p", "Resume", { after: 0.5 });

    const speed = stage.say("ctl-speed");
    await stage.run(0.3);
    await stage.key("-", "Half speed", { cap: "−", after: 0.2 });
    await stage.spot('#hud-controls [data-k="s05"]', 2.2, { dim: false, pad: 3 });
    await stage.run(1.2);
    await stage.shot("half-speed");
    await stage.run(1.4);
    await stage.key("=", "Normal speed", { after: 0.7 });
    await stage.key("=", "Double speed", { after: 0.2 });
    await stage.spot('#hud-controls [data-k="s2"]', 2.2, { dim: false, pad: 3 });
    await stage.run(1.2);
    await stage.shot("double-speed");
    await stage.until(speed, 1.2);
    await stage.key("-", "Normal speed", { cap: "−", after: 0.5 });

    const cam = stage.say("ctl-cam");
    await stage.key("v", "Free camera", { after: 0.5, ms: 1000 });
    await stage.run(0.5);
    await stage.label("Drag", "Orbit", top, 2.0);
    await stage.drag(at(0.4, 0.52), at(0.6, 0.45), 1.5);
    await stage.shot("cam-orbit");
    await stage.label("Right-drag", "Pan across the floor", top, 1.9);
    await stage.drag(at(0.58, 0.48), at(0.46, 0.58), 1.4, { button: "right" });
    await stage.shot("cam-pan");
    await stage.label("Scroll", "Zoom", top, 1.6);
    for (let i = 0; i < 14; i++) {
      await stage.wheel(-80);
      await stage.run(0.07);
    }
    await stage.run(0.6);
    await stage.shot("cam-zoom");
    await stage.until(cam, 1.0);

    const auto = stage.say("ctl-auto");
    await stage.key("v", "Auto camera", { after: 0.6 });
    await stage.until(auto, 1.2);

    const dbg = stage.say("ctl-debug");
    await stage.key("`", "Navigation lines", { after: 0.2 });
    await stage.spot('#hud-controls [data-k="debug"]', 2.6, { dim: false, pad: 3 });
    await stage.label("Navigation lines", "From each bot to the point it is steering for", top, 2.6);
    await stage.run(1.4);
    await stage.shot("debug-lines");
    await stage.run(1.4);
    await stage.key("m", "Mute", { after: 0.2 });
    await stage.spot('#hud-controls [data-k="sound"]', 1.3, { dim: false, pad: 3 });
    await stage.run(0.9);
    await stage.shot("muted");
    await stage.key("m", "Sound back on", { after: 0.5 });
    await stage.until(dbg, 0.8);
    await stage.key("`", "Lines off", { after: 0.5 });

    const keys = stage.say("ctl-keys");
    await stage.key("h", "Key list", { after: 0.7 });
    await stage.run(0.5);
    // The F11 row: fullscreen is the one control a headless browser cannot show.
    await stage.spot(".keys-grid section:nth-child(2) .keys-row:nth-child(3)", 2.6, { dim: false, pad: 4 });
    await stage.run(1.2);
    await stage.shot("key-list");
    await stage.until(keys, 1.2);
    await stage.key("h", "Close", { after: 0.3 });

    const news = stage.say("ctl-news");
    await stage.click("#hud-version", { move: 0.7, after: 0.8 });
    await stage.shot("whats-new");
    await stage.until(news, 1.8);
    await stage.click("button.news-close", { move: 0.5, after: 0.7 });
    console.log("[06-controls] ends at", await fight());
    await stage.fadeOut(0.5);
  },
};
