// Chapter 8: users. One profile is a bettor (a wallet with a ledger) and a bot designer (a Garage and a record).
// Ana is at the controls with HAVOC in her Garage; she adds Kofi, the game hands him the controls, a wallet and a
// stock Garage, and the arena restarts with his roster; then she switches back.
import { USERS, anaStorage, openArena, upTo, wideFrame } from "./_season.mjs";

const PANEL = (n) => `${USERS} .ac-body > .sz-panel:nth-child(${n})`;
const CHIP = '#hud-controls [data-k="account"]';
// Above the control bar, clear of the ticker on the right.
const ABOVE_BAR = { right: "410px", bottom: "66px" };

/** A ring on an element with a free-standing caption (the Users panels are too tall for a caption beside them). */
async function cap(stage, sel, title, text, pos, seconds, pad = 6) {
  await stage.spot(sel, seconds, { dim: false, pad });
  await stage.label(title, text, pos, seconds);
}

export default {
  id: "09-users",
  title: "Users",
  narration: {
    "users-intro": "Press U for users. Everyone at the keyboard gets a profile, and every profile is two things: a bettor and a bot designer.",
    "users-wallet": "One wallet of play-money credits, with a ledger of every stake, payout and prize.",
    "users-garage": "And your own Garage, with a record of how your bots have done.",
    "users-add": "Add a user, and the game hands them the controls: a wallet of their own, a Garage of their own, and their roster in the arena.",
    "users-back": "Switch back, and your own bots are waiting.",
  },
  async run(stage) {
    await wideFrame(stage);
    await openArena(stage, { storage: anaStorage(), rigged: false });
    await stage.skip(6.5); // past the countdown, into the first exchanges
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 8", "Users", "Every player is a bettor and a designer.", 3.4);
    await stage.run(3.0);

    // Ana at the controls: the two halves of a profile.
    const intro = stage.say("users-intro");
    await stage.run(0.3);
    await stage.key("u", "Users", { after: 0.9 });
    await stage.shot("users-open");
    await cap(stage, `${USERS} .ac-user.on`, "At the controls", "Ana", { left: "32px", top: "268px" }, 2.2);
    await upTo(stage, intro, 0.62);
    await cap(stage, PANEL(2), "Bettor", "A wallet and its ledger", { left: "520px", top: "470px" }, 1.9, 0);
    await stage.shot("bettor");
    await upTo(stage, intro, 0.86);
    await cap(stage, PANEL(3), "Bot designer", "A Garage and a record", { left: "1100px", top: "560px" }, 2.0, 0);
    await stage.shot("designer");
    await stage.until(intro, 0.9);

    // The wallet.
    const wallet = stage.say("users-wallet");
    await stage.moveTo(`${USERS} .ac-balance b`, 0.7);
    await stage.note(`${USERS} .ac-balance`, "Wallet", "Every user starts with 1,000 credits", { side: "below", seconds: 2.4, dim: false, pad: 5, gap: 150 });
    await stage.shot("wallet");
    await upTo(stage, wallet, 0.5);
    await stage.moveTo(`${USERS} ul.ac-ledger li`, 0.6);
    await stage.note(`${USERS} ul.ac-ledger`, "Ledger", "Stakes out, payouts and prize money in, newest first", { side: "below", seconds: 3.0, dim: false, pad: 5 });
    await stage.shot("ledger");
    await stage.until(wallet, 0.9);

    // The designer.
    const own = stage.say("users-garage");
    await stage.moveTo(`${USERS} ul.ac-bots li`, 0.7);
    await stage.note(`${USERS} ul.ac-bots`, "Your bots", "HAVOC, from Ana's Garage", { side: "left", seconds: 3.2, dim: false, pad: 5 });
    await stage.shot("designer-record");
    await stage.until(own, 1.1);

    // Add Kofi. The game switches to him.
    const add = stage.say("users-add");
    await stage.fill("#ac-new", "Kofi", { cps: 9 });
    await stage.click(`${USERS} [data-act="new"]`, { after: 0.4 });
    await stage.shot("kofi-added");
    await cap(stage, `${USERS} .ac-user.on`, "At the controls", "Kofi: 1,000 credits and a stock Garage", { left: "32px", top: "316px" }, 2.6);
    await stage.moveTo(`${USERS} .ac-balance b`, 0.7);
    await stage.run(1.6);
    await stage.shot("kofi-profile");
    await stage.key("Escape", "Back to the arena", { after: 0.9, ms: 800 });
    await cap(stage, CHIP, "Kofi's wallet", "The control bar shows who is playing", ABOVE_BAR, 3.4, 5);
    await stage.label("Kofi's roster", "The arena restarted with the four bots in his Garage", { left: "330px", top: "150px" }, 3.4);
    await stage.run(1.4);
    await stage.shot("kofi-arena");
    await stage.until(add, 1.8);

    // Back to Ana.
    const back = stage.say("users-back");
    await stage.key("u", "Users", { after: 0.6 });
    await stage.click(`${USERS} [data-act="switch"]`, { after: 0.7 });
    await stage.shot("ana-again");
    await stage.key("Escape", false, { after: 0.4 });
    await cap(stage, CHIP, "Ana's wallet", "And Ana's Garage", ABOVE_BAR, 2.6, 5);
    await stage.label("Ana's roster", "HAVOC is back in the arena", { left: "330px", top: "150px" }, 2.6);
    await stage.until(back, 2.8);
    await stage.shot("ana-arena");
    await stage.fadeOut(0.5);
  },
};
