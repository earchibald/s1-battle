// Chapter 9: season mode and the book on it. Ana sets up a season with her HAVOC and Kofi's MOLTEN in it, the
// bookmaker prices it, she backs a champion and a match winner, plays the first fixture in the arena, watches
// the result, her bet and the prize money come back, and simulates the second fixture.
//
// The season repeats exactly (see _season.mjs), so the scene first plays it once off camera to learn how long the
// arena fight lasts, then films it. Nothing said or captioned depends on who wins: the captions about the bet,
// the prize and the hook are written from what the game shows at that moment.
import { skipToFight } from "../lib/game.mjs";
import { HUB, SEASON, betTab, cap, choose, filmPrices, forget, openArena, pacePricing, pickSel, preview, seasonState, upTo, wideFrame } from "./_season.mjs";

const credits = (n) => `◈ ${n.toLocaleString("en-US")}`;
const hubOpen = () => !document.querySelector(".sz:not(.ac)").classList.contains("hidden");

export default {
  id: "10-season",
  title: "Season and betting",
  narration: {
    "season-intro": "Press Tab for season mode. Eight bots, ten matches, one champion.",
    "season-entrants": "Your builds enter under your name. Stock bots and house wildcards fill the field.",
    "season-format": "Four league weeks, two matches a week. Five, three, one, zero points by finishing place, plus a point for every elimination and one for top damage.",
    "season-prices": {
      text: "Every season has a book on it, and the prices come from the game itself. The bookmaker plays the rest of the season forward on the real engine, 500 times.",
      say: "Every season has a book on it, and the prices come from the game itself. The bookmaker plays the rest of the season forward on the real engine, five hundred times.",
    },
    "season-book": "Back a bot to win, take a handicap, bet the fight length, or bet the whole season.",
    "season-bet": "Pick a selection, set a stake, place the bet. It's held in escrow in full, and the match seed stays sealed until betting closes.",
    "season-matchbet": "Then pick a winner for the opening match.",
    "season-hub": "The hub is the season on one screen: the league table, the schedule, and the next match.",
    "season-hook": "Every fixture arrives with a hook: a grudge, a streak, a fight for the cut line.",
    "season-play": "Then play the match.",
    "season-results": "Results come back with headlines. Bets settle, and designers collect prize money after every match.",
    "season-sim": "Or simulate a fixture instantly and keep the season moving.",
  },
  async run(stage) {
    await wideFrame(stage);
    const pre = await preview(stage); // off camera, on a page of its own (cached in out/season/)
    await openArena(stage);
    await pacePricing(stage);
    await stage.skip(6.5);
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 9", "Season", "Eight bots. Ten matches. One champion.", 3.2);
    await stage.run(2.4);

    /* ---------------------------------------------------------------- setup ---------------- */
    const intro = stage.say("season-intro");
    await stage.run(0.3);
    await stage.key("Tab", "Season", { after: 0.8 });
    await stage.shot("setup");
    await stage.moveTo(`${HUB} .sz-picks`, 0.8);
    await stage.until(intro, 0.3);

    const entrants = stage.say("season-entrants");
    const havoc = await pickSel(stage, "HAVOC");
    const molten = await pickSel(stage, "MOLTEN");
    await stage.moveTo(havoc, 0.5);
    await stage.spot(havoc, 2.6, { dim: false, pad: 4 });
    await stage.spot(molten, 2.6, { dim: false, pad: 4 });
    await stage.label("Designers' builds", "HAVOC from your Garage, MOLTEN from Kofi's", { left: "1010px", top: "196px" }, 2.6);
    await stage.shot("designers");
    await upTo(stage, entrants, 0.46);
    // Ana's change to the field: the stock bar spinner out, a house wildcard in.
    await stage.click(await pickSel(stage, SEASON.drop), { after: 0.3 });
    await stage.shot("dropped");
    await stage.click(await pickSel(stage, SEASON.add), { after: 0.3 });
    await stage.note(`${HUB} .sz-count`, "The field", `${SEASON.drop} out, ${SEASON.add} in: exactly eight`, { side: "below", seconds: 2.6, dim: false, pad: 6 });
    await stage.shot("field");
    await stage.until(entrants, 0.8);

    const format = stage.say("season-format");
    await stage.moveTo(`${HUB} .sz-format ol li:nth-child(1)`, 0.6);
    await stage.spot(`${HUB} .sz-format ol li:nth-child(1)`, format.duration * 0.26, { dim: false, pad: 5 });
    await upTo(stage, format, 0.27);
    await stage.moveTo(`${HUB} .sz-format ol li:nth-child(2)`, 0.4);
    await stage.spot(`${HUB} .sz-format ol li:nth-child(2)`, format.duration * 0.55, { dim: false, pad: 5 });
    await stage.label("Points", "5 / 3 / 1 / 0 by place · +1 per elimination · +1 top damage", { left: "1010px", top: "470px" }, format.duration * 0.55);
    await stage.shot("format");
    await upTo(stage, format, 0.9);
    await stage.click(`${HUB} [data-act="start"]`, { move: 0.5, after: 0.5 });
    await stage.shot("hub");

    /* ---------------------------------------------------------------- the book ------------- */
    const prices = stage.say("season-prices");
    await stage.moveTo(`${HUB} .bt-pricing`, 0.6);
    if (await stage.has(`${HUB} .bt-pricing`)) await stage.note(`${HUB} .bt-pricing`, "The bookmaker", "Simulating the season to set prices", { side: "below", seconds: 3.0, dim: false, pad: 6 });
    await stage.run(1.2);
    await stage.shot("pricing");
    const took = await filmPrices(stage);
    await stage.run(0.3);
    await cap(stage, `${HUB} .bt`, "Prices are in", "Markets on both of this week's matches, and on the season", 4.8, { pad: 2 });
    await stage.shot("prices-in");
    await stage.run(1.3);
    // The ring is drawn where the panel was: take it down before the panel scrolls under it.
    await stage.js(() => (document.querySelectorAll("#promo-ov .pv-spot").forEach((el) => el.remove()), true));
    // Down the panel and back: the second match of the week, and the week's top scorer.
    await stage.moveTo(`${HUB} .bt-market.k-match_time`, 0.5);
    await stage.reveal(`${HUB} .bt-market.k-round_top`, 1.3);
    await stage.run(0.9);
    await stage.shot("more-markets");
    await stage.reveal(`${HUB} .sz-next`, 1.0);
    await stage.until(prices, 0.4);

    const book = stage.say("season-book");
    await stage.moveTo(`${HUB} .bt-market.k-match_win`, 0.5);
    await stage.spot(`${HUB} .bt-market.k-match_win`, book.duration * 0.24, { dim: false, pad: 4 });
    await upTo(stage, book, 0.27);
    await stage.moveTo(`${HUB} .bt-market.k-match_hcap`, 0.35);
    await stage.spot(`${HUB} .bt-market.k-match_hcap`, book.duration * 0.2, { dim: false, pad: 4 });
    await stage.shot("markets");
    await upTo(stage, book, 0.5);
    await stage.moveTo(`${HUB} .bt-market.k-match_time`, 0.35);
    await stage.spot(`${HUB} .bt-market.k-match_time`, book.duration * 0.2, { dim: false, pad: 4 });
    await upTo(stage, book, 0.72);
    await stage.click(betTab("season"), { move: 0.45, after: 0.4 });
    await stage.spot(`${HUB} .bt-market.k-season_champion`, 2.2, { dim: false, pad: 4 });
    await stage.shot("season-markets");
    await stage.until(book, 0.4);

    // The champion bet: pick, stake, place.
    const bet = stage.say("season-bet");
    const champ = await choose(stage, "season_champion");
    await stage.click(champ.sel, { move: 0.5, after: 0.5 });
    await stage.shot("slip");
    await stage.fill("#bt-stake", String(SEASON.seasonStake), { cps: 8 });
    await stage.run(0.3);
    await stage.shot("stake");
    await stage.click(`${HUB} .bt-slip [data-act="bet-place"]`, { move: 0.5, after: 0.6 });
    const afterChamp = await seasonState(stage);
    await cap(stage, `${HUB} .bt-wallet`, "Escrow", `${champ.name} for the title at ${champ.odds.toFixed(2)}. ${credits(SEASON.seasonStake)} has left the wallet: ${credits(afterChamp.balance)}`, 3.2);
    await stage.shot("bet-placed");
    await upTo(stage, bet, 0.62);
    await stage.click(betTab("round"), { move: 0.5, after: 0.5 });
    await cap(stage, `${HUB} .bt h3 small`, "Commit and reveal", "Only a hash of the seed's secret is published while bets are open", 3.4, { pad: 5 });
    await stage.shot("sealed");
    await stage.until(bet, 0.5);

    // The match bet. The slip is at the foot of the panel; typing a stake does not repaint the hub.
    const matchbet = stage.say("season-matchbet");
    const win = await choose(stage, "match_win");
    await stage.click(win.sel, { move: 0.5, after: 0.3 });
    await stage.reveal(`${HUB} .bt-slip`, 0.7);
    await stage.fill("#bt-stake", String(SEASON.matchStake), { cps: 8 });
    await stage.run(0.3);
    await stage.shot("match-slip");
    await stage.click(`${HUB} .bt-slip [data-act="bet-place"]`, { move: 0.5, after: 0.7 });
    const afterMatch = await seasonState(stage);
    await cap(stage, `${HUB} .bt-msg`, "Bet placed", `${win.name} to win at ${win.odds.toFixed(2)}. Wallet: ${credits(afterMatch.balance)}`, 2.8, { pad: 5 });
    await stage.shot("match-bet-placed");
    await stage.until(matchbet, 2.0);

    /* ---------------------------------------------------------------- the hub -------------- */
    const hub = stage.say("season-hub");
    await stage.moveTo(`${HUB} .sz-legend`, 0.6);
    await cap(stage, `${HUB} .sz-legend`, "The cut", "Top two: Grand Final. Next four: Last Chance. Last two: out", 3.0);
    await stage.shot("table");
    await upTo(stage, hub, 0.55);
    await stage.moveTo(`${HUB} .sz-schedule li.next`, 0.5);
    await stage.spot(`${HUB} .sz-schedule`, 1.6, { dim: false, pad: 6 });
    await upTo(stage, hub, 0.84);
    await stage.spot(`${HUB} .sz-next`, 1.5, { dim: false, pad: 2 });
    await stage.shot("next-match");
    await stage.until(hub, 0.3);

    const hook = stage.say("season-hook");
    await stage.moveTo(`${HUB} .sz-next .sz-vs`, 0.6);
    await cap(stage, `${HUB} .sz-hook`, "The hook", "Written from the season so far", 4.0);
    await stage.shot("hook");
    await stage.until(hook, 0.7);

    /* ---------------------------------------------------------------- the match ------------ */
    const length = pre.fights[afterMatch.next.id];
    const play = stage.say("season-play");
    await stage.moveTo(`${HUB} [data-act="play"]`, 0.6);
    // The exhibition match behind the hub has left its lines on the ticker; the season match starts clean
    // (as lib/game.mjs does for an exhibition match).
    await stage.js(() => (document.querySelectorAll("#hud-ticker .line").forEach((line) => line.remove()), true));
    await stage.click(`${HUB} [data-act="play"]`, { move: 0, after: 0.7 });
    await stage.label("Betting is closed", "The seed is revealed and the match is fought on it", { left: "340px", top: "118px" }, 4.2);
    await stage.until(play, 0.3);
    // The opening (the countdown and about thirteen seconds of fighting), then cut ahead to the last ten.
    const tail = Math.min(10, length * 0.3);
    const opening = Math.max(4, Math.min(13, length - tail - 4));
    const fightAt = (t) => window.__s1.world.fightTime >= t;
    await stage.runUntil(fightAt, { max: 12, every: 0.1, args: [opening * 0.4] });
    await stage.shot("fight-open");
    await stage.runUntil(fightAt, { max: 16, every: 0.1, args: [opening] });
    await stage.shot("fight");
    await stage.fadeOut(0.35);
    try {
      await skipToFight(stage, length - tail);
    } catch (e) {
      forget(pre);
      throw e;
    }
    await stage.label(afterMatch.next.label, `The last ${Math.round(tail)} seconds`, { left: "340px", top: "118px" }, 3.0);
    await stage.fadeIn(0.35);
    await stage.runUntil(() => window.__s1.world.phase === "ended", { max: 20, every: 0.1 });
    const fought = await stage.js(() => window.__s1.world.fightTime);
    if (Math.abs(fought - length) > 0.05) {
      forget(pre);
      console.warn(`[10-season] the fight took ${fought.toFixed(2)}s but the preview said ${length.toFixed(2)}s: the cached preview was stale and has been dropped; run the scene again`);
    }
    await stage.shot("final-blow");

    // Results. The arena holds on the finished match for 3.8 s (headlines and prize money on the ticker), then the hub comes back by itself.
    const results = stage.say("season-results");
    await stage.run(0.7);
    const prizeLine = "#hud-ticker >> text=Designer prize money";
    if (await stage.has(prizeLine)) await stage.note(prizeLine, "Prize money", "Paid to the designers as the match ends", { side: "left", seconds: 2.6, dim: false, pad: 6 });
    await stage.run(0.4);
    await stage.shot("match-over");
    await stage.runUntil(hubOpen, { max: 6, every: 1 / 30 });
    await stage.run(0.5);
    await stage.shot("hub-back");
    const after = await seasonState(stage);
    const rec = after.records[0];
    const mine = after.bets.find((b) => b.kind === "match_win");
    await stage.click(betTab("mine"), { move: 0.6, after: 0.5 });
    if (mine) {
      const verdict = mine.status === "won" ? ["Bet won", `${credits(mine.stake)} on ${mine.selection} came back as ${credits(mine.payout)}`] : mine.status === "lost" ? ["Bet lost", `${mine.selection} did not win. The ${credits(mine.stake)} stake is gone`] : ["Bet settled", `${credits(mine.payout)} returned`];
      await cap(stage, `${HUB} .bt-bets li:first-child`, verdict[0], verdict[1], 3.4, { pad: 5 });
    }
    await stage.shot("bet-settled");
    await stage.until(results, 0.6);
    await stage.moveTo(`${HUB} .sz-headlines li.lead`, 0.6);
    await cap(stage, `${HUB} .sz-recap`, "The result", `${rec.order[0]} takes ${rec.label}`, 2.8, { pad: 4 });
    await stage.run(2.9);
    await stage.shot("recap");
    await stage.moveTo(`${HUB} table.sz-table tbody tr:first-child td.pts`, 0.6);
    await cap(stage, `${HUB} table.sz-table tbody tr:first-child`, "The table moves", "Place, eliminations and top damage, in points", 2.6, { pad: 4 });
    await stage.run(2.4);
    await stage.shot("table-moved");
    // What the match did to Ana's wallet, from her ledger.
    const sum = (kind) => after.ledger.filter((e) => e.startsWith(kind + " ")).reduce((n, e) => n + Number(e.split(" ")[1]), 0);
    const money = [sum("payout") ? `${credits(sum("payout"))} back from the bet` : "", sum("prize") ? `${credits(sum("prize"))} prize money for her bot` : ""].filter(Boolean);
    await stage.moveTo(`${HUB} .bt-wallet`, 0.6);
    await cap(stage, `${HUB} .bt-wallet`, "Ana's wallet", money.length ? `${money.join(", ")}: ${credits(after.balance)}` : `No payout and no prize this time: ${credits(after.balance)}`, 2.8);
    await stage.run(2.5);
    await stage.shot("wallet");

    /* ---------------------------------------------------------------- simulate ------------- */
    await filmPrices(stage); // a fixture simulated before its prices are ready would have no markets
    const sim = stage.say("season-sim");
    await stage.click(`${HUB} [data-act="sim"]`, { move: 0.7, after: 0.6 });
    const simmed = (await seasonState(stage)).records[1];
    // The result is there at once; the book is priced again behind it (the hub repaints when the prices land).
    if (await stage.has(`${HUB} .bt-pricing`)) await cap(stage, `${HUB} .bt-pricing`, "New prices", "The book is priced again after every result", 2.6);
    await stage.run(0.6);
    await stage.shot("repricing");
    await filmPrices(stage);
    // The progress bar has gone and the panel has moved up under its ring: take the ring down with it.
    await stage.js(() => (document.querySelectorAll("#promo-ov .pv-spot").forEach((el) => el.remove()), true));
    await stage.run(0.3);
    await stage.moveTo(`${HUB} .sz-recap header`, 0.5);
    await cap(stage, `${HUB} .sz-recap header`, "Simulated", `${simmed.label}: ${simmed.order[0]} wins, on baseline brains`, 3.0, { pad: 5 });
    await stage.run(0.5);
    await stage.shot("simulated");
    await stage.until(sim, 1.6);
    await stage.moveTo(`${HUB} .sz-side .sz-panel:first-child`, 0.6);
    await cap(stage, `${HUB} .sz-side .sz-panel:first-child`, "Storylines", "Rivalries and form, kept match by match", 2.6, { pad: 2 });
    await stage.run(2.4);
    await stage.shot("storylines");
    await stage.moveTo(`${HUB} .sz-schedule li.played`, 0.6);
    await cap(stage, `${HUB} .sz-schedule`, "Schedule", "Every played match keeps its winner and its result", 2.8, { pad: 6 });
    await stage.run(3.0);
    await stage.shot("schedule");
    await stage.fadeOut(0.5);
    console.log(`[10-season] prices took ${took.toFixed(1)}s of film · ${rec.label}: ${rec.order.join(" > ")} in ${rec.duration}s · bets ${after.bets.map((b) => `${b.selection} ${b.status}`).join(", ")}`);
  },
};
