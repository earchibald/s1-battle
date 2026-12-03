// Chapter 7: the Garage, brains. HAVOC (built in chapter 6) gets its rules read, simulated, tuned and A/B tested,
// its Jev prompts and gates shown, a personality for the trained brain, a place in the library, and a deploy.
//
// Three matches play behind this scene:
//   A  starts on camera. HAVOC is switched to its baseline brain so the rule that fires glows (on another brain
//      the Garage marks the rule that WOULD fire instead).
//   B  started off camera before the Jev tab (matches last about a minute; the Jev and Trained tabs need a live bot).
//   C  the deploy at the end, with SCORCH loaded into slot 3. HAVOC lands a critical hit 7 s in.
// The Garage's sims take their seeds from Math.random; seededClick() pins each one (see _garage.mjs). The pins below
// were chosen so that each small sample shows what the same comparison says over a hundred matches or more:
//   ambush "target distance <": 3 m wins 55 of 100, 10 m wins 65 of 100 (baseline brains, default roster)
//   Turtle + hazard play 1.0: 53 of 120 against Balanced's 40 of 120 (trained brains)
import { startExhibition } from "../lib/game.mjs";
import { castStorage, garageKey, ANA } from "./_cast.mjs";
import { HAVOC_BUILD } from "./_havoc.mjs";
import { TAB, aside, brainToggle, seededClick, freshMatch, liveBot, scrollTo, intoView, upTo } from "./_garage.mjs";

const SEED_A = 4;
const SEED_B = 2;
const SEED_C = 1;
const K_SIM = 3; // quick sim: HAVOC 6, PILEDRIVER 3, CLAMP 2, LAUNCHER 1
const K_TUNE = 5; // sweep: 3, 4, 3, 4, 7, 8, 8 wins of 10 for 0, 3, 4, 6, 8, 10, 12 m
const K_AB = 2; // A/B: edited 8, stock 5 of 12
const K_STYLE = 2; // style test: this style 6, Balanced 3 of 16

const TOP = "#dz-editor .dz-sec"; // the first section of whatever tab is open
const RULE = (id) => `.dz-rule[data-rule="${id}"]`;
const GEAR = '.dz-tune[data-tune="cond|rule:ambush|0"]'; // rule "ambush", first condition: target distance < 3 m
const DEPLOY = '.dz-actions [data-a="deploy"]';
const inSpec = (stage, sel, seconds = 0.45) => intoView(stage, sel, { box: "#dz-spec", margin: 8, seconds });
const simDone = (sel) => `!/running|sweeping/.test(document.querySelector("${sel} .dz-sim-head small")?.textContent ?? "running")`;
const text = (stage, sel) => stage.js((s) => document.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() ?? null, sel);
const mustBeLive = async (stage, where) => {
  const b = await liveBot(stage, "HAVOC");
  console.log(`[08] ${where}:`, JSON.stringify(b));
  if (!b.alive || b.phase !== "fighting") throw new Error(`[08] ${where}: HAVOC is not live, the Garage's live panels are blank`);
};

export default {
  id: "08-garage-mind",
  title: "Write the mind",
  narration: {
    "mind-rules": "Now write the mind. The baseline brain is an ordered list of if-then rules, and every one is yours to edit.",
    "mind-live": "With a match running, each condition lights green or red for that bot, and the rule that fires glows.",
    "mind-sim": "Quick sim plays a dozen matches right in the page, then shows how often each rule fired.",
    "mind-tune": "Every numeric threshold has a tune button. It sweeps seven values through the simulator and charts the wins. Click a bar to apply it.",
    "mind-ab": "And A/B versus stock tells you whether your edits made the bot better. Same body, same seeds.",
    "mind-jev": "The Jev tab holds the prompts Jev reads, a description and a gate for every technique, and a live view of exactly what Jev sees.",
    "mind-trained": "The trained brain has a personality. Pick a preset or drag the sliders: aggression, caution, showboating, hazard play. No retraining.",
    "mind-library": "The library keeps your builds and whole rosters, and loads any stock bot into any slot.",
    "mind-deploy": "Brain edits apply live. Body changes need Deploy, which starts a new match.",
  },
  async run(stage) {
    await stage.goto("/", { reset: true, storage: { ...castStorage(), [garageKey(ANA)]: { version: 1, builds: [HAVOC_BUILD] } } });
    await stage.black();
    await startExhibition(stage, { seed: SEED_A }); // HAVOC, PILEDRIVER, CLAMP, LAUNCHER on trained brains
    await stage.skip(0.2);
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 7", "Write the mind", "Rules, prompts, personality.", 3.0); // over the countdown
    await stage.run(3.4);

    /* ---- baseline brain: the rules ------------------------------------------------------------ */
    const rules = stage.say("mind-rules");
    const toggle = await brainToggle(stage, "HAVOC");
    await stage.click(toggle, { move: 0.6, after: 0.25 }); // TRAINED -> BASELINE
    await stage.spot(toggle, 1.5, { dim: false, pad: 5 });
    await stage.label("Brain", "HAVOC on its baseline rules", { left: "356px", top: "62px", maxWidth: "260px" }, 1.5);
    await stage.shot("baseline-toggle");
    await stage.run(2.0); // the caption is gone before the Garage covers the arena
    await stage.key("g", "Garage");
    await stage.click(TAB("baseline"), { move: 0.6, after: 0.4 });
    await stage.spot(".dz-policy", 1.6, { dim: false, pad: 4 });
    await aside(stage, "Targeting policy", "Who the bot goes for by default", 1.6);
    await stage.moveTo('select[data-tk="prefer"]', 0.6);
    await stage.shot("baseline-top");
    await stage.run(0.8);
    await scrollTo(stage, ".dz-rules", { top: 8, seconds: 0.9 });
    await stage.spot(RULE("spin"), 3.0, { dim: false, pad: 3 });
    await aside(stage, "Rule 1", "IF both conditions hold, THEN spin up. The first rule that matches wins.", 3.0);
    await stage.moveTo(`${RULE("spin")} .dz-cond`, 0.5);
    await stage.run(0.3);
    await stage.moveTo(`${RULE("spin")} select[data-rk="maneuver"]`, 0.6);
    await stage.shot("rule-1");
    await stage.run(0.3);
    await stage.moveTo(`${RULE("spin")} .dz-rule-tools`, 0.6);
    await stage.until(rules, 0.6);

    /* ---- live: conditions and the firing rule ---------------------------------------------------- */
    const live = stage.say("mind-live");
    await aside(stage, "Live", "Green: true for HAVOC right now. Red: false. The glowing rule is the one driving it.", live.duration + 3.2);
    // Follow the glow: bring whichever rule is firing into view, three times over the line.
    const firing = () => stage.js(() => (document.querySelector(".dz-rule.firing") ?? document.querySelector(".dz-rule.match"))?.dataset.rule ?? null);
    const seen = [];
    for (let i = 1; i <= 3; i++) {
      const id = await firing();
      seen.push(id);
      if (id) {
        await intoView(stage, RULE(id), { margin: 14, seconds: 0.7 });
        await stage.moveTo(`${RULE(id)} .dz-rule-n`, 0.5);
      }
      await stage.shot(`live-${i}`);
      await upTo(stage, live, i / 3);
    }
    await mustBeLive(stage, `match A, rules seen firing: ${seen.join(", ")}`);
    await stage.scroll("#dz-editor", -420, 2.6); // back up the list: every rule's conditions are lit
    await stage.shot("live-4");
    await stage.until(live, 0.4);

    /* ---- quick sim ----------------------------------------------------------------------------------- */
    const sim = stage.say("mind-sim");
    await scrollTo(stage, TOP, { seconds: 0.7 });
    await seededClick(stage, '#dz-editor [data-a="sim"]', K_SIM, { move: 0.5, after: 0.3 });
    await inSpec(stage, "#dz-sim");
    await stage.spot("#dz-sim", 2.2, { dim: false, pad: 4 });
    await aside(stage, "Quick sim", "Twelve headless matches with this roster, wins and damage per bot", 2.2);
    await stage.moveTo("#dz-sim .dz-sim-head", 0.7);
    await stage.shot("quick-sim");
    console.log("[08] quick sim:", await text(stage, "#dz-sim"), "|", await text(stage, ".dz-note"));
    await stage.run(1.0);
    await scrollTo(stage, ".dz-rules", { top: 8, seconds: 0.8 });
    await stage.spot(`${RULE("spin")} .dz-rule-stat`, 1.5, { dim: false, pad: 4 });
    await stage.moveTo(`${RULE("spin")} .dz-rule-stat`, 0.5);
    await stage.shot("fired-1");
    await stage.run(0.7);
    await scrollTo(stage, RULE("ambush"), { top: 30, seconds: 0.9 });
    await stage.spot(`${RULE("ambush")} .dz-rule-stat`, 1.7, { dim: false, pad: 4 });
    await stage.moveTo(`${RULE("ambush")} .dz-rule-stat`, 0.5);
    await stage.shot("fired-3");
    await stage.until(sim, 0.4);
    await stage.run(0.8);

    /* ---- tune ------------------------------------------------------------------------------------------ */
    const tune = stage.say("mind-tune");
    await stage.spot(GEAR, 1.8, { dim: false, pad: 6 });
    await stage.moveTo(GEAR, 0.6);
    await stage.shot("tune-button");
    await upTo(stage, tune, 0.22);
    await seededClick(stage, GEAR, K_TUNE, { move: 0, after: 0.05 });
    await inSpec(stage, "#dz-tune", 0.35);
    await stage.shot("tune-sweeping");
    await stage.runUntil(simDone("#dz-tune"), { max: 5, every: 0.05 });
    await stage.spot("#dz-tune", 3.0, { dim: false, pad: 4 });
    await aside(stage, "Tuner", "Seven values, ten matches each, the same seeds for every bar. Green won most.", 3.0);
    await stage.moveTo("#dz-tune .dz-tune-bar.current", 0.7);
    await stage.shot("tune-done");
    console.log("[08] tune:", await text(stage, "#dz-tune"));
    await stage.run(0.9);
    await upTo(stage, tune, 0.76);
    await stage.click(".dz-tune-bar.best", { move: 0.7, after: 0.5 }); // apply: a toast names the new threshold
    await stage.spot('.dz-cond[data-cond="rule:ambush:0"]', 2.2, { dim: false, pad: 4 });
    await stage.shot("tune-applied");
    await stage.until(tune, 0.4);
    await stage.run(1.2);

    /* ---- A/B ------------------------------------------------------------------------------------------- */
    const ab = stage.say("mind-ab");
    await scrollTo(stage, TOP, { seconds: 0.7 });
    await seededClick(stage, '#dz-editor [data-a="ab"]', K_AB, { move: 0.5, after: 0.1 });
    await inSpec(stage, "#dz-ab", 0.35);
    await stage.runUntil(simDone("#dz-ab"), { max: 5, every: 0.05 });
    await stage.spot("#dz-ab", 3.4, { dim: false, pad: 4 });
    await aside(stage, "A/B", "Twelve matches with your rules, the same twelve with the stock rules", 3.4);
    await stage.moveTo("#dz-ab .dz-sim-head small", 0.7);
    await stage.shot("ab");
    console.log("[08] A/B:", await text(stage, "#dz-ab"));
    await stage.until(ab, 0.2);
    await stage.moveTo("#dz-ab .dz-sim-row", 0.6);
    await stage.run(1.0);

    /* ---- Jev brain (a new match behind the Garage first: this one is nearly over) ----------------------- */
    console.log("[08] match A when left:", JSON.stringify(await liveBot(stage, "HAVOC")));
    const tB = await freshMatch(stage, { seed: SEED_B });
    console.log("[08] match B revealed at fight time", tB.toFixed(1));
    const jev = stage.say("mind-jev");
    await stage.click(TAB("jev"), { move: 0.6, after: 0.4 });
    await stage.spot('[data-prompt="maneuverPrompt"]', 2.4, { dim: false, pad: 4 });
    await aside(stage, "Prompts", "The questions sent with every decision: maneuver, target, danger", 2.4);
    await stage.moveTo('[data-prompt="maneuverPrompt"]', 0.6);
    await stage.shot("jev-prompts");
    await stage.run(1.0);
    await upTo(stage, jev, 0.3);
    const gate = '.dz-tech[data-gate="spin_up"]';
    await scrollTo(stage, gate, { top: 90, seconds: 0.9 });
    await stage.spot(gate, 4.0, { dim: false, pad: 4 });
    await aside(stage, "Technique: spin up", "What Jev reads for it, and its gate. OFFERED NOW shows while the gate holds.", 4.0);
    await stage.moveTo(`${gate} .dz-cond`, 0.6);
    await stage.shot("jev-gate");
    await stage.run(0.6);
    // The description is plain text: add a sentence to it.
    await stage.click(`${gate} textarea`, { move: 0.6, after: 0.2 });
    await stage.js((s) => {
      const el = document.querySelector(s);
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      return true;
    }, `${gate} textarea`);
    await stage.type(" Stay off the walls.", { cps: 15 });
    await stage.shot("jev-edit");
    await stage.run(0.9);
    await upTo(stage, jev, 0.66);
    await scrollTo(stage, "#dz-live-json", { top: 76, seconds: 1.0 });
    await stage.spot("#dz-live-json", 3.2, { dim: false, pad: 4 });
    await aside(stage, "Live", "HAVOC's view of the fight in words, and the options on offer", 3.2);
    await stage.moveTo("#dz-live-json", 0.6, { dy: -120 });
    await stage.shot("jev-live");
    await mustBeLive(stage, "match B, Jev tab");
    await stage.until(jev, 0.4);
    await stage.run(1.6);

    /* ---- trained brain ----------------------------------------------------------------------------------- */
    const trained = stage.say("mind-trained");
    await stage.click(TAB("trained"), { move: 0.6, after: 0.3 });
    await scrollTo(stage, TOP, { seconds: 0.6 });
    await upTo(stage, trained, 0.2);
    await stage.click('.dz-chip[data-preset="turtle"]', { move: 0.6, after: 0.6 });
    await stage.shot("preset");
    // The game does not redraw this tab after a preset (sliders and the chip highlight stay as they were, and
    // slider drags are lost until it is redrawn). Clicking the tab again redraws it. Skipped if the game ever does.
    const stale = await stage.js(() => Number(document.querySelector('[data-style="caution"]').value) !== window.__s1.roster[0].logic.trained.caution);
    if (stale) await stage.click(TAB("trained"), { move: 0.5, after: 0.5 });
    await stage.spot(".dz-styles", 3.4, { dim: false, pad: 4 });
    await stage.shot("turtle");
    await stage.run(0.5);
    await stage.slide('[data-style="hazards"]', 1.0, 1.0);
    const style = await stage.js(() => window.__s1.roster[0].logic.trained);
    if (style.hazards !== 1 || style.caution !== 1.8) throw new Error(`[08] personality not applied: ${JSON.stringify(style)}`);
    await stage.shot("sliders");
    await stage.until(trained, 0.2);
    await seededClick(stage, '[data-a="style-ab"]', K_STYLE, { move: 0.7, after: 0.1 });
    await inSpec(stage, "#dz-ab", 0.35);
    await stage.runUntil(simDone("#dz-ab"), { max: 5, every: 0.05 });
    await stage.spot("#dz-ab", 2.8, { dim: false, pad: 4 });
    await aside(stage, "Test style", "Sixteen matches with this personality, the same sixteen with Balanced", 2.8);
    await stage.moveTo("#dz-ab .dz-sim-head small", 0.7);
    await stage.shot("style-test");
    console.log("[08] style test:", await text(stage, "#dz-ab"));
    await stage.run(1.0);
    await stage.moveTo("#dz-ab .dz-sim-row", 0.6);
    await stage.run(0.9);
    await scrollTo(stage, "#dz-net-live", { top: 84, seconds: 0.9 });
    await stage.spot("#dz-net-live", 2.8, { dim: false, pad: 4 });
    await aside(stage, "Live", "Every option HAVOC has right now, valued with this personality", 2.8);
    await stage.moveTo("#dz-net-live tr.best", 0.6);
    await stage.shot("net-live");
    await mustBeLive(stage, "match B, trained tab");
    await stage.run(2.3);

    /* ---- library --------------------------------------------------------------------------------------------- */
    const lib = stage.say("mind-library");
    await stage.click(TAB("library"), { move: 0.6, after: 0.2 });
    await scrollTo(stage, TOP, { seconds: 0.5 });
    await scrollTo(stage, ".dz-budget", { box: "#dz-spec", top: 16, seconds: 0.4 });
    await stage.click('#dz-preview [data-a="save"]', { move: 0.6, after: 0.5 }); // HAVOC appears under "Ana's builds"
    await stage.spot(".dz-lib-card", 1.8, { dim: false, pad: 4 });
    await stage.shot("saved");
    await stage.run(0.8);
    await stage.fill("#dz-roster-name", "Ana's four", { cps: 15 });
    await stage.click('[data-a="roster-save"]', { move: 0.4, after: 0.5 });
    await stage.spot(".dz-lib-roster", 1.6, { dim: false, pad: 4 });
    await stage.shot("roster");
    await stage.run(0.8);
    await stage.click('.dz-slot[data-slot="2"]', { move: 0.6, after: 0.5 }); // any slot: CLAMP's
    const scorch = '.dz-lib-card:has([data-lstock="torch"])';
    await scrollTo(stage, scorch, { top: 150, seconds: 0.8 });
    await stage.click('[data-lstock="torch"]', { move: 0.5, after: 0.6 });
    await stage.shot("scorch");
    await stage.until(lib, 0.4);
    await stage.run(1.6);

    /* ---- deploy ------------------------------------------------------------------------------------------------ */
    const dep = stage.say("mind-deploy");
    await stage.moveTo(DEPLOY, 0.8);
    await stage.spot(DEPLOY, 0.9, { dim: false, pad: 5 });
    await stage.run(1.4); // the ring is gone before the Garage closes
    // Pin the new match the way startExhibition does (Math.random, and the Date.now() the arena seeds it from),
    // and like it clear the last match's ticker lines, which are still sitting behind the Garage.
    await stage.js((seed) => {
      window.__promo.reseed(seed * 7919 + 13);
      window.__promo.seedNext(seed);
      for (const line of document.querySelectorAll("#hud-ticker .line")) line.remove();
      return true;
    }, SEED_C);
    await stage.click(DEPLOY, { move: 0, hold: 0, after: 0.6 });
    await stage.ov("cursorShow", false);
    await stage.shot("deployed");
    await stage.until(dep, 0.2);
    await stage.runUntil(() => window.__s1.world.phase === "fighting", { max: 5, every: 0.05 });
    const card = (await brainToggle(stage, "HAVOC")).replace(" .brain-toggle", "");
    const box = await stage.rect(card);
    await stage.spot(card, 3.2, { dim: false, pad: 3 });
    await stage.label("HAVOC", "Ana's build, deployed", { left: box.x + box.w + 16 + "px", top: "118px", maxWidth: "240px" }, 3.2);
    await stage.run(3.0);
    await stage.shot("havoc-fights");
    await stage.runUntil(() => window.__s1.world.fightTime >= 9.4, { max: 8, every: 0.1 });
    await stage.shot("end");
    console.log("[08] match C:", JSON.stringify(await liveBot(stage, "HAVOC")), JSON.stringify(await stage.js(() => window.__s1.roster.map((x) => x.name))));
    await stage.fadeOut(0.5);
  },
};
