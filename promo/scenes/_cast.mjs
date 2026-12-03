// The people in the film. Every scene that shows a user name uses these, so the film has one continuity:
// Ana is at the controls throughout; Kofi is the second designer who turns up for the season.
// Their custom bots: Ana's HAVOC (a bar spinner she builds in the Garage chapters), Kofi's MOLTEN (a flamethrower).

const T0 = 1796212800000; // the stage's virtual epoch

export const ANA = { id: "u-ana", name: "Ana", color: 0x6ee7ff };
export const KOFI = { id: "u-kofi", name: "Kofi", color: 0xffb347 };

const profile = (who) => ({
  ...who,
  createdAt: T0,
  balance: 1000,
  ledger: [{ t: T0, amount: 1000, kind: "grant", note: "Starting stake" }],
  designer: { entered: 0, matches: 0, wins: 0, titles: 0, prize: 0 },
});

/**
 * localStorage for stage.goto(…, { reset: true, storage: castStorage() }): the given users, with `active`
 * at the controls. Add more keys (a garage roster, a library) by spreading over the result.
 */
export function castStorage({ users = [ANA], active = ANA } = {}) {
  return {
    "s1.accounts.v1": { version: 1, activeId: active.id, profiles: users.map(profile) },
    "s1.garage.v1:adopted": users[0].id,
  };
}

/** The localStorage key of a user's Garage roster: value { version: 1, builds: [four BotBuild] }. */
export const garageKey = (who) => `s1.garage.v1:${who.id}`;
