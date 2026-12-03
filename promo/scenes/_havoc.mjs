// HAVOC: the bar spinner Ana builds in chapter 6 (07-garage-build), exactly as the Garage leaves it in
// window.__s1.roster[0] at the end of that scene. Later scenes seed their storage with it:
//   { ...castStorage(), [garageKey(ANA)]: { version: 1, builds: [HAVOC_BUILD] } }   (missing slots load as stock)
// 60 of 60 points (parts 55, techniques 5), heavyweight at 1.54 t. Body: CYCLONE's motors and steering with two more
// levels of armor and one more of weapon power. Brains: the stock bar-spinner rules, prompts and personality;
// chapter 7 (08-garage-mind) edits those live and does not write them back here.
// If 07 changes the build, re-read it from the draft's "[07] HAVOC" line and paste it here.

export const HAVOC_BUILD = {
  id: "slot-0",
  name: "HAVOC",
  tagline: "Stand back or go flying.",
  kind: "spinner",
  color: 0x6ee7ff,
  accent: 0x1a1a1a,
  levels: { armor: 3, motor: 4, frame: 3, steering: 3, power: 5, cycle: 2, wedge: 0, traction: 2, gyro: 2, sensors: 2 },
  techniques: ["engage", "spin_up", "hold", "circle", "retreat", "flank"],
  logic: {
    targeting: { prefer: "nearest", finishBelow: 0.35, finishWithin: 4 },
    rules: [
      {
        id: "spin",
        when: [
          { s: "me.charge", op: "<", v: 0.6 },
          { s: "nearest.dist", op: "<", v: 4 },
        ],
        maneuver: "spin_up",
        target: "policy",
        danger: 0.4,
        dangerIfThreat: 0.8,
        note: "bar is down, get clear",
      },
      {
        id: "bail",
        when: [
          { s: "threat.dist", op: "<", v: 2.5 },
          { s: "me.hp", op: "<", v: 0.4 },
          { s: "me.charge", op: "<", v: 0.6 },
        ],
        maneuver: "retreat",
        target: "policy",
        danger: 0.9,
        dangerIfThreat: 0.9,
        note: "{threat} is on me with the bar down",
      },
      {
        id: "ambush",
        when: [
          { s: "target.dist", op: "<", v: 3 },
          { s: "target.facing", op: ">", v: 0.5 },
        ],
        maneuver: "hold",
        target: "policy",
        danger: 0.2,
        dangerIfThreat: 0.4,
        note: "let {target} run into the bar",
      },
      {
        id: "flank",
        when: [
          { s: "target.kind", op: "is", v: "hammer" },
          { s: "target.ready", op: "is", v: true },
        ],
        maneuver: "flank",
        target: "policy",
        danger: 0.3,
        dangerIfThreat: 0.6,
        note: "around the hammer",
      },
      { id: "charge", when: [], maneuver: "engage", target: "policy", danger: 0.1, dangerIfThreat: 0.5, note: "bar is up, into {target}" },
    ],
    jev: {
      maneuverPrompt:
        "`me` is {name}, a combat robot armed with a {weapon}. Given `me`, `opponents` and `arena`, which single maneuver should `me` perform for the next second? The goal is to destroy the opponents or put them in the pit; a bot that stays passive loses on the judges' decision. Taking a hit is acceptable when it lets my own weapon land. Retreat only when an opponent's ready weapon is pointed at me from close range or a live hazard is right next to me.",
      targetPrompt: "Which opponent should `me` ({name}, armed with a {weapon}) focus on attacking next? Prefer opponents that are vulnerable right now and avoid ones about to hit me.",
      dangerPrompt:
        "Is `me` about to be hit by an opponent's weapon or an arena hazard within the next second or two? Consider opponents that are close, facing me, with a ready weapon, and hazards that are open or rising next to me.",
      techniques: {
        engage: { description: "Drive at the target with the spinning bar leading. Good when the bar is at speed.", when: [] },
        spin_up: {
          description: "Keep clear of every opponent until the bar reaches full speed. Only useful while the bar is still spinning up.",
          when: [{ s: "me.charge", op: "<", v: 0.95 }],
        },
        hold: {
          description:
            "Stop, keep the spinning bar pointed at the target and let it come to me. Best when the target is close, facing me and about to charge: a bot that runs into the bar gets launched.",
          when: [],
        },
        circle: { description: "Keep a medium distance and orbit the target while the bar comes back up to speed.", when: [] },
        flank: { description: "Swing around to the target's side or rear and bring the bar in where its weapon cannot reach me.", when: [] },
        retreat: {
          description: "Back away from the nearest threat. Only worth it when the bar is down and a ready weapon is pointed at me from close range.",
          when: [],
        },
      },
      speculative: [
        {
          key: "target_will_charge",
          prompt: "Is the nearest opponent about to drive straight into `me`? Yes when it is close, pointed straight at me, and driving normally.",
          when: [{ s: "me.ready", op: "is", v: true }],
        },
      ],
    },
  },
};
