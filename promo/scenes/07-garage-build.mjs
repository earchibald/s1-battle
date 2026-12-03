// Chapter 6: the Garage, body first. Ana refits slot 1 as a bar spinner, spends the budget, goes over it and
// trades her way back, and signs the result: HAVOC. The finished build is promo/scenes/_havoc.mjs.
//
// The arithmetic the scene relies on (LEVEL_COST 1/3/6/10/15, budget 60):
//   RIPSAW's parts on a bar spinner            53 + 5 techniques = 58
//   weapon power 3 -> 4 -> 5                   62, 67   (7 over: DEPLOY refuses)
//   cycle 3 -> 2, wedge 1 -> 0                 64, 63
//   motors 5 -> 4, steering 4 -> 3             58, 54   (legal, 6 to spend; same motors and steering as stock CYCLONE)
//   armor 0 -> 3                               60       (1.21 t middleweight -> 1.54 t heavyweight)
import { startExhibition } from "../lib/game.mjs";
import { castStorage } from "./_cast.mjs";
import { seg, part, section, scrollTo, intoView, upTo, buildState } from "./_garage.mjs";

const SLOT = '.dz-slot[data-slot="0"]';

export default {
  id: "07-garage-build",
  title: "The Garage",
  narration: {
    "garage-open": "Press G for the Garage. This is where you build the machine.",
    "garage-slots": "Four slots, four bots. Pick a slot, then pick a weapon system.",
    "garage-parts": "Ten parts, each from zero to five. Armor, motors, frame and steering. Weapon power and cycle. And the systems: wedge, traction, gyro and sensors.",
    "garage-budget": {
      text: "Everything is paid for from a 60-point budget on a steep curve. Go over, and the build can't deploy.",
      say: "Everything is paid for from a sixty-point budget on a steep curve. Go over, and the build can't deploy.",
    },
    "garage-trade": "To get back under, give something up: weapon cycle, the wedge, a level of motors, a level of steering.",
    "garage-mass": "Spend the rest on armor. But heavy parts add mass, and mass costs you speed, acceleration and turning.",
    "garage-spec": "The spec sheet shows every resulting number, and how far it has moved from stock.",
    "garage-tech": "Techniques are the moves the brain can choose from. Some of them cost points too.",
    "garage-name": "Give it a callsign and a paint job.",
  },
  async run(stage) {
    await stage.goto("/", { reset: true, storage: castStorage() });
    await stage.black();
    // Default roster, trained brains. The match keeps fighting (and sounding) behind the Garage for the whole scene.
    await startExhibition(stage, { seed: 1 });
    await stage.skip(0.2);
    await stage.fadeIn(0.5);
    await stage.chapter("CHAPTER 6", "The Garage", "Build the machine.", 3.0); // over the countdown, gone before G
    await stage.run(3.2);

    /* ---- open ------------------------------------------------------------------------------- */
    const open = stage.say("garage-open");
    await stage.run(0.6);
    await stage.key("g", "Garage");
    await stage.shot("garage-open");
    await stage.until(open);

    /* ---- slots and weapon system ------------------------------------------------------------- */
    const slots = stage.say("garage-slots");
    await stage.spot("#dz-roster", 2.4, { dim: false, pad: 6 });
    await stage.click('.dz-slot[data-slot="2"]', { move: 0.7, after: 0.45 }); // a look at another slot
    await stage.shot("slot-3");
    await stage.click(SLOT, { move: 0.5, after: 0.3 });
    await stage.click('.dz-weapon[data-kind="spinner"]', { move: 0.7, after: 0.4 });
    await stage.note("#dz-stage", "Turntable", "The build as it stands, live", { side: "below", seconds: 2.2, dim: false, pad: 2 });
    await stage.shot("bar-spinner");
    await stage.until(slots, 1.3);

    /* ---- the ten parts ----------------------------------------------------------------------- */
    const parts = stage.say("garage-parts");
    await scrollTo(stage, section("Chassis"), { seconds: 0.9 });
    await stage.note(`${part("armor")} .dz-part-row`, "Level 0 to 5", "Click a segment to set it", { side: "below", seconds: 2.0, dim: false, pad: 5 });
    await stage.moveTo(seg("armor", 3), 0.5);
    await stage.shot("levels");
    await upTo(stage, parts, 0.27);
    for (const k of ["motor", "frame", "steering"]) await stage.moveTo(seg(k, 3), 0.5);
    await stage.shot("chassis");
    await upTo(stage, parts, 0.52);
    await scrollTo(stage, section("Weapon"), { seconds: 0.7 });
    await stage.moveTo(seg("power", 3), 0.45);
    await stage.moveTo(seg("cycle", 3), 0.45);
    await stage.shot("weapon");
    await upTo(stage, parts, 0.7);
    await scrollTo(stage, section("Systems"), { seconds: 0.7 });
    for (const k of ["wedge", "traction", "gyro", "sensors"]) await stage.moveTo(seg(k, 3), 0.5);
    await stage.shot("systems");
    await stage.until(parts);

    /* ---- the budget: over it, and what that means --------------------------------------------- */
    const budget = stage.say("garage-budget");
    await stage.note(".dz-budget", "Budget", "60 points for parts and techniques", { side: "left", seconds: 2.1, dim: false, pad: 4 });
    await scrollTo(stage, section("Weapon"), { seconds: 0.7 });
    await stage.click(seg("power", 4), { move: 0.6, after: 0.45 });
    await stage.shot("power-4");
    await stage.click(seg("power", 5), { move: 0.35, after: 0.35 });
    await stage.note(part("power"), "Steep curve", "1 · 3 · 6 · 10 · 15 points per level", { side: "above", seconds: 2.4, dim: false, pad: 3, gap: 10 });
    await stage.shot("over-budget");
    await upTo(stage, budget, 0.6);
    await stage.click('.dz-actions [data-a="deploy"]', { move: 0.7, after: 0.5 }); // refused: a toast says why
    await stage.spot("ul.dz-problems", 2.6, { dim: false, pad: 5 });
    await stage.shot("cannot-deploy");
    await stage.until(budget, 1.1);

    /* ---- trade back under ---------------------------------------------------------------------- */
    const trade = stage.say("garage-trade");
    await upTo(stage, trade, 0.3);
    await stage.click(seg("cycle", 2), { move: 0.6, after: 0.25 });
    await stage.click(seg("wedge", 1), { move: 0.45, after: 0.25 }); // level 1 clicked at level 1: down to 0
    await scrollTo(stage, section("Chassis"), { seconds: 0.6 });
    await stage.click(seg("motor", 4), { move: 0.45, after: 0.3 });
    await stage.click(seg("steering", 3), { move: 0.45, after: 0.4 });
    await stage.spot(".dz-budget", 1.6, { dim: false, pad: 4 });
    await stage.shot("legal-again");
    await stage.until(trade, 0.5);

    /* ---- mass ------------------------------------------------------------------------------------ */
    const mass = stage.say("garage-mass");
    await stage.click(seg("armor", 3), { move: 0.6, after: 0.5 });
    await upTo(stage, mass, 0.34);
    // Beside the weight class but a row lower, clear of the armor bar that was just clicked.
    const cls = await stage.rect(".dz-class");
    await stage.spot(".dz-class", 3.8, { dim: false, pad: 5 });
    await stage.label("Weight class", "Armor, frame, weapon power and wedge add mass", { right: stage.width - cls.x + 18 + "px", top: cls.y + 46 + "px" }, 3.8);
    await stage.shot("heavyweight");
    await stage.until(mass);

    const spec = stage.say("garage-spec");
    await stage.note(".dz-stats", "Spec sheet", "Red and green: the change from the stock bar spinner", { side: "left", seconds: 4.4, pad: 6 });
    await stage.moveTo(".dz-stats .dz-stat:nth-child(3) small", 0.7);
    await stage.run(0.5);
    await stage.moveTo(".dz-stats .dz-stat:nth-child(5) small", 0.7);
    await stage.shot("spec");
    await stage.until(spec, 0.5);

    /* ---- techniques -------------------------------------------------------------------------------- */
    const tech = stage.say("garage-tech");
    await scrollTo(stage, section("Techniques"), { seconds: 0.9 });
    await stage.click('.dz-chip[data-tech="flank"]', { move: 0.6, after: 0.3 }); // uninstall: 3 points back, and a rule warns
    await intoView(stage, "ul.dz-problems", { box: "#dz-spec", margin: 10, seconds: 0.4 });
    await stage.spot("ul.dz-problems", 1.5, { dim: false, pad: 4 });
    await stage.run(0.9);
    await stage.shot("flank-off");
    await stage.click('.dz-chip[data-tech="flank"]', { move: 0.15, after: 0.5 }); // and back in
    await stage.shot("techniques");
    await stage.until(tech, 0.5);

    /* ---- callsign, tagline, livery ------------------------------------------------------------------- */
    const name = stage.say("garage-name");
    await stage.fill("#dz-name", "HAVOC");
    await stage.run(0.25);
    await stage.fill("#dz-tagline", "Stand back or go flying.", { cps: 18 });
    await stage.shot("callsign");
    await stage.until(name, 0);
    await stage.click(`.dz-swatch[data-color="${0x6ee7ff}"]`, { move: 0.6, after: 0.7 }); // Ana's cyan
    await stage.shot("livery");
    // Selecting the slot redraws the editor, so the level bars pick up the new livery too.
    await stage.spot(SLOT, 2.0, { dim: false, pad: 5 });
    await stage.click(SLOT, { move: 0.8, after: 0.5 });
    await scrollTo(stage, section("Chassis"), { seconds: 0.9 });
    await stage.moveTo(".dz-ok", 0.7);
    await stage.spot(".dz-ok", 2.0, { dim: false, pad: 4 });
    await stage.run(1.9);
    await stage.shot("havoc");
    console.log("[07] state", JSON.stringify(await buildState(stage)));
    console.log("[07] HAVOC", JSON.stringify(await stage.js(() => window.__s1.roster[0])));
    await stage.fadeOut(0.5);
  },
};
