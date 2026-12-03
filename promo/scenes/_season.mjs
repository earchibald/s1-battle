// Shared by the users scene (09-users) and the season scenes (10-season, 11-finale): the two designers' Garages,
// a season that repeats, and that same season again off camera so a later scene can pick it up where an earlier
// one left it.
//
// WHY A SEASON NEEDS HELP TO REPEAT
//   A betting season is not repeatable on its own. Each match seed is sha256(secret, anchor) (src/betting/fair.ts):
//   the secret comes from crypto.getRandomValues (src/betting/desk.ts), and the anchor is the head hash of the
//   book's ledger, which covers every entry's timestamp. The season seed and the season id come from Date.now(),
//   a bet's key from Date.now() and Math.random(), and a match played in the arena seeds its four brains from
//   Math.random(). So rig() makes those three sources follow the *sequence of things the user does*, not the clock:
//     - crypto.getRandomValues draws from a fixed stream,
//     - Date.now() reads a script clock that moves on four minutes at each decisive click
//       (Start season, Place bet, Play next match, Simulate it),
//     - Math.random is reseeded at the same clicks.
//   These are browser APIs replaced in the page, as the stage itself does for Math.random and the clock. No game
//   code is touched and every click is still a real click on the real UI; the same clicks in the same order
//   give the same season however long the narration between them runs. That is what lets 11-finale
//   replay 10-season's season off camera and carry on from it, and lets a scene play its season once off camera
//   (preview) to learn how long a fight will last before filming it.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { startExhibition } from "../lib/game.mjs";
import { OUT } from "../lib/stage.mjs";
import { ANA, KOFI, castStorage, garageKey } from "./_cast.mjs";

/* ------------------------------------------------------------------ the cast's Garages ------------------- */

// A stored roster slot only needs what differs from the stock bot of its kind: the game fills in the rest
// (normalizeBuild in shared/build.ts). Missing slots load as the stock roster's (saw, hammer, jaws, flipper),
// and a slot that matches stock enters a season as the stock bot, not as its designer's.

/**
 * Stand-in for the HAVOC Ana builds on camera in the Garage chapter, used only while ./_havoc.mjs does not
 * exist: a stock bar spinner with one more level of weapon power and of weapon cycle (57 of 60 points).
 */
const PLACEHOLDER_HAVOC = {
  kind: "spinner",
  name: "HAVOC",
  tagline: "Stand well back.",
  color: 0x6ee7ff,
  levels: { armor: 1, motor: 4, frame: 3, steering: 3, power: 5, cycle: 3, wedge: 0, traction: 1, gyro: 3, sensors: 1 },
};
const HAVOC = await import("./_havoc.mjs").then((m) => m.HAVOC_BUILD ?? PLACEHOLDER_HAVOC, () => PLACEHOLDER_HAVOC);

/** Kofi's flamethrower: a stock SCORCH with a hotter, longer flame and no wedge (57 of 60 points). */
const MOLTEN = {
  kind: "torch",
  name: "MOLTEN",
  tagline: "Everything has a melting point.",
  color: 0xffb347,
  levels: { armor: 2, motor: 3, frame: 3, steering: 4, power: 4, cycle: 4, wedge: 0, traction: 1, gyro: 0, sensors: 2 },
};

/** Ana's Garage: HAVOC in the first slot, stock bots in the other three. */
export function anaRoster() {
  return [HAVOC];
}

/** Kofi's Garage: MOLTEN in the first slot, stock bots in the other three. */
export function kofiRoster() {
  return [MOLTEN];
}

const garage = (who, builds) => ({ [garageKey(who)]: { version: 1, builds } });

/** Ana alone, with HAVOC in her Garage (the Users chapter starts here). */
export const anaStorage = () => ({ ...castStorage(), ...garage(ANA, anaRoster()) });

/** Both designers and their bots, Ana at the controls (the season chapters start here). */
export const seasonStorage = () => ({ ...castStorage({ users: [ANA, KOFI], active: ANA }), ...garage(ANA, anaRoster()), ...garage(KOFI, kofiRoster()) });

/* ------------------------------------------------------------------ the frame ---------------------------- */

/**
 * Film at 1600×900 CSS pixels (×1.2 = the same 1920×1080 frame). At the stage's default 1280×720 the season hub
 * and the Garage fall into their narrow layouts (`@media (max-width: 1280px)` in season.css), where the league
 * table, the fixture and the betting panel each get a 300-pixel scrolling window. Call before stage.goto().
 */
export async function wideFrame(stage, { width = 1600, height = 900 } = {}) {
  const scale = 1920 / width;
  Object.assign(stage, { width, height, scale, wide: true });
  await stage.page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
}

/**
 * The stage's captions, keycaps, chapter card and cursor are sized in CSS pixels for a 1280-wide frame. On the
 * wide frame they would film a fifth smaller than in the other chapters, so their type is scaled back up.
 * Call after every stage.goto() (the overlay belongs to the document).
 */
async function dressOverlay(stage) {
  if (!stage.wide) return;
  await stage.js(() => {
    const css = `
      #promo-ov .pv-label { padding: 11px 19px 12px; border-radius: 12px; max-width: 520px; }
      #promo-ov .pv-label b { font-size: 14px; margin-bottom: 4px; }
      #promo-ov .pv-label span { font-size: 20px; }
      #promo-ov .pv-chapter i { font-size: 16px; padding: 5px 12px; }
      #promo-ov .pv-chapter h2 { font-size: 80px; margin-top: 10px; }
      #promo-ov .pv-chapter p { font-size: 23px; max-width: 700px; }
      #promo-ov .pv-key { min-width: 57px; height: 57px; padding: 0 17px; font-size: 27px; line-height: 57px; border-radius: 11px; }
      #promo-ov .pv-keytext { font-size: 25px; padding: 10px 17px; }
      #promo-ov .pv-keys { bottom: 100px; gap: 12px; }
      #promo-ov .pv-cursor { width: 32px; height: 32px; margin: -4px 0 0 -6px; }
      #promo-ov .pv-spot { border-width: 4px; }
    `;
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    return true;
  });
}

/* ------------------------------------------------------------------ the season --------------------------- */

export const HUB = ".sz:not(.ac)";
export const USERS = ".sz.ac";

/**
 * The film's season. `seed` is the season seed (it fixes the schedule); `drop` and `add` are the change Ana
 * makes to the default field on the setup screen; the stakes are chips on the bet slip.
 * Scout other seeds with `node promo/scenes/_season-scout.mjs <from> <to>`.
 */
export const SEASON = { seed: 54, drop: "CYCLONE", add: "MAELSTROM", matchStake: 50, seasonStake: 25, exhibitionSeed: 3 };

const STEP_MS = 4 * 60 * 1000;
const EPOCH = 1796212800000; // the stage's virtual epoch (lib/inject.js)

/**
 * Make the season repeat (see the top of this file). Call once per page, after startExhibition (which uses the
 * stage's own Date.now hook) and before the season is started.
 */
export async function rig(stage, { seed } = SEASON) {
  // Date.now() at the Start click must give the season seed: seed = Date.now() % 1e6 + 1.
  const startAt = Math.ceil(EPOCH / 1e6) * 1e6 + (seed - 1);
  await stage.js(
    (startAt, step) => {
      if (window.__seasonRig) return true;
      const rig = (window.__seasonRig = { beat: 0, clock: startAt - step, acts: [] });
      // 1. The book's secrets: a fixed stream in place of the system's entropy.
      let a = 0x51a7e5;
      const byte = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) & 255;
      };
      Object.defineProperty(Crypto.prototype, "getRandomValues", {
        configurable: true,
        writable: true,
        value(arr) {
          for (let i = 0; i < arr.length; i++) arr[i] = byte();
          return arr;
        },
      });
      // 2. Wall-clock time (seeds, ids, ledger timestamps; nothing that animates reads it): a script clock.
      Date.now = () => rig.clock;
      // 3. Pricing on camera (see pacePricing): a clock for the pricer's time slices that does not depend on how
      //    fast this machine is. Each read within one frame comes back 4 ms later than the last, so a slice is
      //    three simulated matches. It stands down while a match is being fought in view, where the only reader
      //    of performance.now is the brains' own decision timer shown on the HUD cards.
      const virtualNow = performance.now.bind(performance);
      const hubEl = () => document.querySelector(".sz:not(.ac)");
      let lastV = -1;
      let reads = 0;
      rig.paced = false;
      performance.now = () => {
        if (!rig.paced) return virtualNow();
        if (hubEl()?.classList.contains("hidden") && window.__s1.world.phase === "fighting") return virtualNow();
        const v = window.__promo.now();
        if (v !== lastV) {
          lastV = v;
          reads = 0;
        }
        return v + reads++ * 4;
      };
      // 4. The decisive clicks move the clock on and restart Math.random, before the game's own handler runs.
      document.addEventListener(
        "click",
        (ev) => {
          const el = ev.target instanceof Element ? ev.target.closest("[data-act]") : null;
          if (!el || el.disabled || !["start", "bet-place", "play", "sim"].includes(el.dataset.act)) return;
          rig.beat++;
          rig.clock = startAt + (rig.beat - 1) * step;
          rig.acts.push(el.dataset.act);
          window.__promo.reseed(7001 + rig.beat * 7919);
        },
        true,
      );
      return true;
    },
    startAt,
    STEP_MS,
  );
}

/**
 * Film pricing the way a player sees it: a progress bar for a few seconds, then prices.
 *
 * The pricer works in 12 ms slices measured with performance.now(), and yields to the page between them. Under
 * the stage that clock creeps with real time inside a frame but stops 15 ms in, and the pricer takes its first
 * reading after simulating one match, which takes longer than that; from there no slice ever looks 12 ms long,
 * so the whole job runs inside the click that started it and the prices are simply there on the next frame.
 * That is fine off camera (and is why the off-camera season is quick). On camera, turn this on: the pricer then
 * sees a clock that advances 4 ms per reading, so it simulates three matches per filmed frame on any machine.
 * Prices and results are the same either way: the pricer's work does not depend on where its slices fall.
 */
export const pacePricing = (stage, on = true) => stage.js((on) => ((window.__seasonRig.paced = on), true), on);

/**
 * Load the game for a season scene: both users, an exhibition match with Ana's roster running on trained brains,
 * the season rigged to repeat. Leaves the stage black; fade in when ready.
 */
export async function openArena(stage, { storage = seasonStorage(), season = SEASON, rigged = true } = {}) {
  await stage.goto("/", { reset: true, storage });
  await stage.black();
  await dressOverlay(stage);
  // The trained brain's weights load over the network; a match started without them would fight on baseline.
  await stage.waitReal(() => /weights/.test(document.querySelector("#hud-net")?.textContent ?? ""), { max: 10 });
  await startExhibition(stage, { seed: season.exhibitionSeed });
  if (rigged) await rig(stage, season);
  await stage.skip(0.2);
}

/** A real click with no film time, for work done off camera. Scrolls the element into its panel first. */
export async function tap(stage, sel) {
  await stage.js((s) => (window.__promo.find(s)?.scrollIntoView({ block: "center" }), true), sel);
  await stage.click(sel, { move: 0, hold: 0, after: 0 });
}

/** Is the hub up with nothing left to price? */
const pricesReady = () => {
  const hub = document.querySelector(".sz:not(.ac):not(.hidden)");
  return !!hub && !hub.querySelector(".bt-pricing");
};

/** Off camera: let the bookmaker finish. Pricing works in slices between frames, so it needs the clock to move. */
export async function awaitPrices(stage, { max = 900 } = {}) {
  await stage.skip(0.1);
  return stage.skipUntil(pricesReady, { max, every: 0.1 });
}

/** On camera: film until the prices are up. Returns the seconds filmed. */
export async function filmPrices(stage, { max = 60 } = {}) {
  return stage.runUntil(pricesReady, { max, every: 0.1 });
}

/** Where the season stands, read from the game's own saved state. */
export const seasonState = (stage) =>
  stage.js((anaId) => {
    const s = window.__s1.season.state;
    const read = (k) => {
      try {
        return JSON.parse(localStorage.getItem(k) ?? "null");
      } catch {
        return null;
      }
    };
    const ana = read("s1.accounts.v1")?.profiles.find((p) => p.id === anaId);
    const book = read("s1.betting.v1");
    const markets = new Map((book?.book?.markets ?? []).map((m) => [m.id, m]));
    const bets = (book?.book?.bets ?? [])
      .filter((b) => b.userId === anaId)
      .map((b) => ({ kind: markets.get(b.marketId)?.kind ?? "", selection: b.selectionId, stake: b.stake, price: b.price, status: b.status, payout: b.payout }));
    const base = { balance: ana?.balance ?? 0, ledger: (ana?.ledger ?? []).map((e) => `${e.kind} ${e.amount} ${e.note}`), designer: ana?.designer ?? null, bets };
    if (!s) return { started: false, records: [], ...base };
    const next = s.fixtures.find((f) => !s.records.some((r) => r.fixtureId === f.id)) ?? null;
    return {
      started: true,
      seed: s.seed,
      entrants: s.entrants.map((e) => ({ id: e.id, kind: e.build.kind, owner: e.owner?.name ?? null })),
      fixtures: s.fixtures.map((f) => ({ id: f.id, label: f.label, bots: f.bots, seed: f.seed })),
      next: next && { id: next.id, label: next.label, stage: next.stage, bots: next.bots },
      records: s.records.map((r) => ({ id: r.fixtureId, label: r.label, duration: r.duration, simulated: !!r.simulated, reason: r.reason, order: r.rows.map((p) => p.id), points: r.rows.map((p) => p.points), headline: r.headlines[0] ?? "" })),
      champion: s.champion,
      fair: (book?.fair ?? []).map((f) => `${f.fixtureId}:${f.seed}`),
      ...base,
    };
  }, ANA.id);

/* ------------------------------------------------------------------ the script of the season ------------- */
// Each step below is the same real clicks whether a scene films it or runs it off camera. The scenes film the
// steps they show (with their own pacing and captions) and call these for everything else.

/** Selector of a candidate's card on the setup screen, by callsign. */
export async function pickSel(stage, name) {
  const i = await stage.js((name) => [...document.querySelectorAll(".sz:not(.ac) .sz-pick")].findIndex((b) => b.querySelector(".sz-pick-text b")?.textContent === name), name);
  if (i < 0) throw new Error(`[${stage.id}] no entrant called ${name} on the setup screen`);
  return `${HUB} .sz-pick[data-id="${i}"]`;
}

/**
 * Which selection Ana backs in the first market of a kind on the betting panel's current tab: her own bot when
 * it has a price there, otherwise the favourite. Returns { name, odds, sel } (sel: the button), or null when
 * that market is not on offer.
 */
export async function choose(stage, kind, prefer = "HAVOC") {
  const r = await stage.js(
    (kind, prefer) => {
      const market = document.querySelector(`.sz:not(.ac) .bt-market.k-${kind}`);
      if (!market) return null;
      const all = [...market.querySelectorAll(".bt-sel")].map((b, i) => ({ i, name: b.querySelector("span")?.textContent ?? "", odds: Number(b.querySelector("b")?.textContent), off: b.disabled }));
      const open = all.filter((x) => !x.off && x.odds > 0);
      if (!open.length) return null;
      const pick = open.find((x) => x.name === prefer) ?? open.slice().sort((a, b) => a.odds - b.odds)[0];
      return { name: pick.name, odds: pick.odds, i: pick.i };
    },
    kind,
    prefer,
  );
  return r && { ...r, sel: `${HUB} .bt-market.k-${kind} .bt-sel:nth-child(${r.i + 1})` };
}

/** The chip for a stake on the bet slip. */
export const stakeChip = (stake) => `${HUB} .bt-slip [data-act="bet-stake"][data-id="${stake}"]`;
export const betTab = (tab) => `${HUB} [data-act="bet-tab"][data-id="${tab}"]`;

/** Off camera: open the hub from the arena's control bar. */
export async function openHub(stage) {
  if (!(await stage.has(`${HUB} .sz-shell`))) await tap(stage, '#hud-controls [data-k="season"]');
}

/** Off camera: Ana's change to the field, then Start season, then wait for the first prices. */
export async function startSeason(stage, season = SEASON) {
  await openHub(stage);
  await tap(stage, await pickSel(stage, season.drop));
  await tap(stage, await pickSel(stage, season.add));
  await tap(stage, `${HUB} [data-act="start"]`);
  await awaitPrices(stage);
}

/** Off camera: one bet from the tab that holds `kind`. Returns what was backed (null when nothing had a price). */
export async function placeBet(stage, tab, kind, stake) {
  await tap(stage, betTab(tab));
  const pick = await choose(stage, kind);
  if (!pick) return null;
  await tap(stage, pick.sel);
  await tap(stage, stakeChip(stake));
  await tap(stage, `${HUB} [data-act="bet-place"]`);
  return pick;
}

/** Off camera: Ana's two bets of the season chapter, in the order she places them: the champion, then a match winner. */
export async function placeOpeningBets(stage, season = SEASON) {
  const champion = await placeBet(stage, "season", "season_champion", season.seasonStake);
  const match = await placeBet(stage, "round", "match_win", season.matchStake);
  await tap(stage, betTab("season")); // changing tab takes the "Bet placed" line down; it never expires by itself
  await tap(stage, betTab("round"));
  return { match, champion };
}

const hubOpen = () => !document.querySelector(".sz:not(.ac)").classList.contains("hidden");

/** Off camera: play the next fixture in the arena, from the Play click to the hub coming back with prices. */
export async function playNext(stage) {
  await tap(stage, `${HUB} [data-act="play"]`);
  await stage.skipUntil(() => window.__s1.world.phase === "ended", { max: 240, every: 0.5 });
  const fight = await stage.js(() => window.__s1.world.fightTime);
  await stage.skipUntil(hubOpen, { max: 10, every: 0.1 });
  await awaitPrices(stage);
  return fight;
}

/** Off camera: simulate the next fixture and wait for the new prices. */
export async function simNext(stage) {
  await tap(stage, `${HUB} [data-act="sim"]`);
  await awaitPrices(stage);
}

/**
 * Off camera: take a rigged page (openArena) to "season in progress after `matches` matches", the way the film
 * plays it: Ana's field, her two opening bets, the first fixture and the Grand Final fought in the arena on
 * trained brains, everything else simulated. Returns what she backed and the length of each arena fight.
 */
export async function seasonAfter(stage, matches, season = SEASON) {
  await startSeason(stage, season);
  const bets = await placeOpeningBets(stage, season);
  const fights = {};
  const hooks = {};
  const hook = async () => {
    const next = (await seasonState(stage)).next;
    if (next) hooks[next.id] = await stage.js(() => document.querySelector(".sz:not(.ac) .sz-hook")?.textContent ?? "");
    return next;
  };
  for (let i = 0; i < matches; i++) {
    const next = await hook();
    if (!next) break;
    if (i === 0 || next.stage === "final") fights[next.id] = await playNext(stage);
    else await simNext(stage);
  }
  await hook();
  return { bets, fights, hooks };
}

/**
 * How the film's season goes, learnt by playing all of it once off camera on a page of its own: what Ana backs,
 * how long the two arena fights last (so a scene can cut to a fight's last seconds), and every result.
 * Cached in out/season/, keyed by everything that decides the outcome from the scene side; a scene that then
 * sees a different fight calls forget() so the next run plays it again.
 */
export async function preview(stage, season = SEASON) {
  const storage = seasonStorage();
  // The last number is this file's own version: bump it when rig() or the script of the season changes.
  // A change to the game itself is not in the key; the scenes notice (a fight of the wrong length) and call
  // forget(). PROMO_SEASON_FRESH=1 ignores the cache.
  const key = createHash("sha256").update(JSON.stringify([storage, season, STEP_MS, 5])).digest("hex").slice(0, 16);
  const file = path.join(OUT, "season", `${key}.json`);
  if (!process.env.PROMO_SEASON_FRESH && existsSync(file)) return { ...JSON.parse(readFileSync(file, "utf8")), file };
  const t0 = Date.now();
  await openArena(stage, { storage, season });
  const { bets, fights, hooks } = await seasonAfter(stage, 10, season);
  const state = await seasonState(stage);
  const out = { bets, fights, hooks, records: state.records, champion: state.champion, balance: state.balance, ledger: state.ledger, fair: state.fair, finalBets: state.bets };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(`[${stage.id}] season previewed off camera in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${path.relative(process.cwd(), file)}`);
  return { ...out, file };
}

/** Drop a cached preview that turned out not to match what the scene then saw. */
export function forget(pre) {
  if (pre?.file) rmSync(pre.file, { force: true });
}

/**
 * One ring around several elements (the stage's own spot() rings a single element): the rows of a table zone.
 * Drawn in the stage's overlay with its ring style, and cleared by it after `seconds`.
 */
export const ringAround = (stage, sels, seconds = 3, pad = 4) =>
  stage.js(
    (sels, ms, pad) => {
      const rs = sels.map((s) => window.__promo.find(s)?.getBoundingClientRect()).filter(Boolean);
      const root = window.__promo.overlay.ensure();
      if (!rs.length || !root) return false;
      const x0 = Math.min(...rs.map((r) => r.left)) - pad;
      const y0 = Math.min(...rs.map((r) => r.top)) - pad;
      const x1 = Math.max(...rs.map((r) => r.right)) + pad;
      const y1 = Math.max(...rs.map((r) => r.bottom)) + pad;
      const el = document.createElement("div");
      el.className = "pv-spot nodim";
      Object.assign(el.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      el.dataset.until = String(window.__promo.now() + ms);
      root.appendChild(el);
      return true;
    },
    sels,
    seconds * 1000,
    pad,
  );

// On the hub (at the wide frame) the league-table panel is empty below the table. Captions go there, so they
// never sit on the dense middle column they describe.
export const WELL = { left: "44px", top: "590px" };

/**
 * A ring on an element with its caption in the well under the league table (or at `pos`). One caption at a
 * time: whatever caption and rings were up go as this one arrives. Unlike stage.note() this never scrolls.
 */
export async function cap(stage, sel, title, text, seconds, { pad = 6, pos = WELL } = {}) {
  await stage.js(() => (document.querySelectorAll("#promo-ov .pv-label, #promo-ov .pv-spot").forEach((el) => el.remove()), true));
  if (sel) await stage.spot(sel, seconds, { dim: false, pad });
  await stage.label(title, text, pos, seconds);
}

/** Film until a fraction of a narration line has been spoken (0 = its start, 1 = its end). */
export async function upTo(stage, cue, frac) {
  const left = cue.t + cue.duration * frac - stage.time;
  if (left > 0) await stage.run(left);
}
