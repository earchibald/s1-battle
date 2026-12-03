// The run-in: the same season as 10-season, later. Off camera the scene replays that season through the real UI
// (Ana's field, her two bets, the first fixture fought in the arena, seven simulated) so the league weeks are
// done; on camera it shows the cut, resolves Last Chance, plays the Grand Final's last seconds, the champion
// screen, and Ana's wallet and designer record with the whole season in them.
//
// Nothing said or captioned depends on who wins: captions about the champion, the bets and the money are
// written from what the game shows at that moment.
import { skipToFight } from "../lib/game.mjs";
import { HUB, USERS, WELL, betTab, cap, filmPrices, forget, openArena, pacePricing, preview, ringAround, seasonAfter, seasonState, upTo, wideFrame } from "./_season.mjs";

const credits = (n) => `◈ ${n.toLocaleString("en-US")}`;
const hubOpen = () => !document.querySelector(".sz:not(.ac)").classList.contains("hidden");
const ROW = (n) => `${HUB} table.sz-table tbody tr:nth-child(${n})`;
const UNDER_TABLE = WELL;
const PANEL = (n) => `${USERS} .ac-body > .sz-panel:nth-child(${n})`;

export default {
  id: "11-finale",
  title: "The run-in",
  narration: {
    "finale-cut": "After four weeks comes the cut. The top two go straight to the Grand Final. Third to sixth fight one Last Chance match for the other two places.",
    "finale-lastchance": "Last Chance settles the final four.",
    "finale-final": "The Grand Final is one match. Winner takes the title.",
    "finale-champion": "The season ends with a champion, awards, and the whole story in ten lines.",
    "finale-ledger": "And every credit you staked or won, and every prize your bots earned, is in your ledger.",
  },
  async run(stage) {
    await wideFrame(stage);
    const pre = await preview(stage); // off camera, on a page of its own (cached in out/season/)
    await openArena(stage);
    await seasonAfter(stage, 8); // off camera: 10-season's season, then the rest of the league
    await pacePricing(stage);
    const start = await seasonState(stage);
    if (JSON.stringify(start.records.map((r) => r.order)) !== JSON.stringify(pre.records.slice(0, 8).map((r) => r.order))) {
      forget(pre);
      console.warn("[11-finale] the season did not replay as previewed: the cached preview was stale and has been dropped; run the scene again");
    }
    await stage.moveTo({ x: 800, y: 470 }, 0);
    await stage.fadeIn(0.5);
    await stage.label("LATER THAT SEASON", "Four league weeks played", UNDER_TABLE, 2.2);
    await stage.run(1.0);
    await stage.shot("the-cut");

    /* ---------------------------------------------------------------- the cut -------------- */
    const cut = stage.say("finale-cut");
    await stage.moveTo(ROW(1), 0.7);
    await upTo(stage, cut, 0.2);
    await ringAround(stage, [ROW(1), ROW(2)], cut.duration * 0.3);
    await stage.label("1st and 2nd", "Straight to the Grand Final", UNDER_TABLE, cut.duration * 0.3);
    await stage.run(0.6);
    await stage.shot("finalists");
    await upTo(stage, cut, 0.52);
    await stage.moveTo(ROW(4), 0.5);
    await ringAround(stage, [ROW(3), ROW(6)], cut.duration * 0.46);
    await stage.label("3rd to 6th", "One Last Chance match, two places", UNDER_TABLE, cut.duration * 0.46);
    await stage.run(0.6);
    await stage.shot("last-chance-zone");
    await stage.until(cut, 0.2);
    await stage.moveTo(ROW(8), 0.5);
    await ringAround(stage, [ROW(7), ROW(8)], 1.5);
    await stage.label("7th and 8th", "Out", UNDER_TABLE, 1.5);
    await stage.run(1.4);
    await stage.shot("out");

    /* ---------------------------------------------------------------- Last Chance ---------- */
    // My bets first: the result panel sits right under it, and the champion bet is still riding.
    await stage.click(betTab("mine"), { move: 0.6, after: 0.4 });
    const riding = start.bets.find((b) => b.kind === "season_champion" && b.status === "open");
    // Newest first: the champion bet was her first of the season, so it is the last row.
    if (riding) await cap(stage, `${HUB} .bt-bets li:last-child`, "Still riding", `${credits(riding.stake)} on ${riding.selection} for the title`, 2.2, { pad: 5 });
    await stage.run(1.0);
    await stage.shot("my-bets");
    await filmPrices(stage);
    const lc = stage.say("finale-lastchance");
    await stage.click(`${HUB} [data-act="sim"]`, { move: 0.7, after: 0.6 });
    const afterLc = await seasonState(stage);
    const through = afterLc.records[8].order.slice(0, 2);
    await cap(stage, `${HUB} .sz-recap`, "Last Chance", `${through.join(" and ")} go through to the Grand Final`, 3.0, { pad: 4 });
    await stage.run(0.5);
    await stage.shot("last-chance");
    await stage.until(lc, 0.6);
    await filmPrices(stage); // the hub repaints when the Grand Final's prices arrive

    /* ---------------------------------------------------------------- the Grand Final ------ */
    const final = stage.say("finale-final");
    await stage.moveTo(`${HUB} .sz-next .sz-vs`, 0.6);
    await cap(stage, `${HUB} .sz-next`, "Grand Final", "The table's top two and the Last Chance top two", 2.8, { pad: 2 });
    await stage.run(0.5);
    await stage.shot("grand-final-card");
    await stage.until(final, 0.2);
    const length = pre.fights.final;
    const tail = Math.min(9, length * 0.4);
    await stage.click(`${HUB} [data-act="play"]`, { move: 0.6, after: 0.6 });
    await stage.run(2.4);
    await stage.shot("final-start");
    await stage.fadeOut(0.35);
    try {
      await skipToFight(stage, length - tail);
    } catch (e) {
      forget(pre);
      throw e;
    }
    await stage.label("Grand Final", `The last ${Math.round(tail)} seconds`, { left: "340px", top: "118px" }, 3.0);
    await stage.fadeIn(0.35);
    await stage.run(3);
    await stage.shot("final-late");
    await stage.runUntil(() => window.__s1.world.phase === "ended", { max: 20, every: 0.1 });
    const fought = await stage.js(() => window.__s1.world.fightTime);
    if (Math.abs(fought - length) > 0.05) {
      forget(pre);
      console.warn(`[11-finale] the final took ${fought.toFixed(2)}s but the preview said ${length.toFixed(2)}s: the cached preview was stale and has been dropped; run the scene again`);
    }
    await stage.shot("final-blow");
    await stage.runUntil(hubOpen, { max: 6, every: 1 / 30 });

    /* ---------------------------------------------------------------- the champion --------- */
    const end = await seasonState(stage);
    const owner = end.entrants.find((e) => e.id === end.champion)?.owner;
    const champion = stage.say("finale-champion");
    await stage.run(0.4);
    await stage.shot("champion");
    await stage.moveTo(`${HUB} .sz-champ-name`, 0.6);
    await cap(stage, `${HUB} .sz-champion`, "Champion", owner ? `${end.champion}, designed by ${owner}` : `${end.champion}, a house bot`, champion.duration * 0.42, { pad: 2 });
    await upTo(stage, champion, 0.45);
    await stage.moveTo(`${HUB} .sz-awards`, 0.5);
    await cap(stage, `${HUB} .sz-awards`, "Honours", "League leader, executioner, heavy hitter, survivor", champion.duration * 0.26, { pad: 8 });
    await stage.shot("honours");
    await upTo(stage, champion, 0.72);
    // The ten lines fit under the honours at this frame size; scroll only if a longer honours list pushed them down.
    if (await stage.js(() => document.querySelector(".sz:not(.ac) .sz-story").getBoundingClientRect().bottom > innerHeight - 16)) await stage.reveal(`${HUB} .sz-story`, 0.6);
    await stage.moveTo(`${HUB} .sz-story`, 0.5);
    await cap(stage, `${HUB} .sz-story`, "The season in ten lines", "One headline for every match", 2.6, { pad: 8 });
    await stage.run(0.5);
    await stage.shot("ten-lines");
    await stage.until(champion, 1.2);

    /* ---------------------------------------------------------------- the ledger ----------- */
    const ledger = stage.say("finale-ledger");
    // The hub has to close before U will open Users. Its captions go with it.
    await stage.js(() => (document.querySelectorAll("#promo-ov .pv-label, #promo-ov .pv-spot").forEach((el) => el.remove()), true));
    await stage.key("Escape", false, { after: 0.25 });
    await stage.key("u", "Users", { after: 0.8 });
    await stage.shot("users");
    const staked = end.bets.reduce((n, b) => n + b.stake, 0);
    const back = end.bets.reduce((n, b) => n + b.payout, 0);
    await stage.moveTo(`${USERS} ul.ac-ledger li:first-child`, 0.6);
    await stage.spot(`${USERS} ul.ac-ledger`, 3.4, { dim: false, pad: 6 });
    await stage.label("Ana's season", `Staked ${credits(staked)}, won back ${credits(back)}, earned ${credits(end.designer.prize)} in prize money`, { left: "44px", top: "520px", maxWidth: "410px" }, 6.5);
    await stage.shot("ledger");
    await upTo(stage, ledger, 0.6);
    await stage.moveTo(`${PANEL(3)} .ac-tiles`, 0.6);
    await stage.spot(`${PANEL(3)} .ac-tiles`, 3.0, { dim: false, pad: 6 });
    await stage.spot(`${USERS} ul.ac-bots`, 3.0, { dim: false, pad: 6 });
    await stage.shot("designer");
    await stage.until(ledger, 1.6);
    await stage.fadeOut(0.6);
    console.log(`[11-finale] champion ${end.champion} · bets ${end.bets.map((b) => `${b.selection} ${b.status}`).join(", ")} · Ana ends on ${end.balance}, prize ${end.designer.prize}`);
  },
};
