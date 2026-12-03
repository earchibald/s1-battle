// Helpers shared by the two Garage chapters (07-garage-build, 08-garage-mind).
// The Garage rebuilds its DOM after almost every edit, so everything here addresses elements by selector.
import { startExhibition } from "../lib/game.mjs";

/** A level segment of a part: seg("armor", 3). Clicking the current level lowers the part by one. */
export const seg = (part, level) => `.dz-seg[data-part="${part}"][data-level="${level}"]`;
/** The whole card of a part. */
export const part = (key) => `.dz-part:has([data-part="${key}"])`;
/** A Build-tab section by its heading: section("Chassis"). */
export const SECTIONS = ["Weapon system", "Chassis", "Weapon", "Systems", "Techniques"];
export const section = (title) => `#dz-editor .dz-sec:nth-of-type(${SECTIONS.indexOf(title) + 1})`;

/**
 * Smooth-scroll a scrolling panel (the editor by default) so `sel` sits `top` px below the panel's top edge.
 * Clamped to the panel's scroll range; does nothing when it is already there.
 */
export async function scrollTo(stage, sel, { top = 12, seconds = 0.8, box = "#dz-editor" } = {}) {
  const dy = await stage.js(
    (s, top, boxSel) => {
      const el = window.__promo.find(s);
      const box = document.querySelector(boxSel);
      if (!el || !box) return null;
      const want = el.getBoundingClientRect().top - (box.getBoundingClientRect().top + top);
      return Math.round(Math.max(-box.scrollTop, Math.min(box.scrollHeight - box.clientHeight - box.scrollTop, want)));
    },
    sel,
    top,
    box,
  );
  if (dy === null) throw new Error(`[${stage.id}] nothing to scroll to for ${sel}`);
  if (Math.abs(dy) > 2) await stage.scroll(box, dy, seconds);
  return dy;
}

/**
 * Scroll only if `sel` is not fully inside its panel's visible area (the stage's own click only checks the window).
 * Brings it `margin` px inside the nearer edge.
 */
export async function intoView(stage, sel, { margin = 16, seconds = 0.6, box = "#dz-editor" } = {}) {
  const dy = await stage.js(
    (s, margin, boxSel) => {
      const el = window.__promo.find(s);
      const box = document.querySelector(boxSel);
      if (!el || !box) return null;
      const r = el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (r.top < b.top + margin) return Math.round(Math.max(-box.scrollTop, r.top - (b.top + margin)));
      if (r.bottom > b.bottom - margin) return Math.round(Math.min(box.scrollHeight - box.clientHeight - box.scrollTop, r.bottom - (b.bottom - margin)));
      return 0;
    },
    sel,
    margin,
    box,
  );
  if (dy === null) throw new Error(`[${stage.id}] nothing to bring into view for ${sel}`);
  if (Math.abs(dy) > 2) await stage.scroll(box, dy, seconds);
  return dy;
}

/** Film until a fraction of a narration line has been spoken (0 = its start, 1 = its end). */
export async function upTo(stage, cue, frac) {
  const left = cue.t + cue.duration * frac - stage.time;
  if (left > 0) await stage.run(left);
}

/** The selected slot's build, cost and problems, as the Garage shows them. */
export const buildState = (stage) =>
  stage.js(() => ({
    budget: document.querySelector(".dz-budget-text")?.textContent.replace(/\s+/g, " ").trim(),
    over: !!document.querySelector(".dz-budget.over"),
    cls: document.querySelector(".dz-class")?.textContent.replace(/\s+/g, " ").trim(),
    problems: [...document.querySelectorAll("ul.dz-problems li")].map((li) => `${li.className}: ${li.textContent}`),
    legal: !!document.querySelector(".dz-ok"),
  }));

/* ---------------------------------------------------------------- chapter 7 extras -------------- */

export const TAB = (name) => `.dz-tabs [data-tab="${name}"]`;

/**
 * A free-standing caption in the Garage's left column, under the tagline (over the livery and the two buttons).
 * The one place on this screen a caption can sit without covering the editor or the spec sheet.
 */
export const aside = (stage, title, text, seconds = 3, top = 492) => stage.label(title, text, { left: "20px", top: top + "px", maxWidth: "238px" }, seconds);

/** The brain toggle on a bot's HUD card (cards carry no ids; they are matched by callsign). */
export async function brainToggle(stage, name) {
  const n = await stage.js((name) => [...document.querySelectorAll("#hud-cards .card")].findIndex((c) => c.querySelector(".card-name")?.textContent.trim() === name) + 1, name);
  if (!n) throw new Error(`[${stage.id}] no HUD card for ${name}`);
  return `#hud-cards .card:nth-child(${n}) .brain-toggle`;
}

/**
 * Click a button that starts one of the Garage's sims, with Math.random restarted from `k` in the same instant.
 * The sims draw their seed from Math.random in the click handler, and the live match behind the Garage draws
 * from the same stream every frame; with no frame between the reseed and the click, `k` alone decides the
 * sim's seed, so a sim's outcome does not shift when the timing of the scene around it is edited.
 */
export async function seededClick(stage, sel, k, { move = 0.55, after = 0.35 } = {}) {
  await stage.moveTo(sel, move);
  await stage.js((k) => (window.__promo.reseed(k), true), k);
  await stage.click(sel, { move: 0, hold: 0, after });
}

const pressG = (stage) => stage.js(() => (window.dispatchEvent(new KeyboardEvent("keydown", { key: "g", code: "KeyG", bubbles: true })), window.__s1.designer.open));
const setScroll = (stage, ed, sp) => stage.js((ed, sp) => ((document.querySelector("#dz-editor").scrollTop = ed), (document.querySelector("#dz-spec").scrollTop = sp), true), ed, sp);

/**
 * Off camera, with the Garage open: start a fresh exhibition match behind it and come back to the same view.
 * The Garage has to close for the new-match key to work, and reopening redraws it, so the scroll positions are
 * put back and the clock is run on until the turntable is at the angle it had (it restarts from zero on a
 * redraw) and the fight is `minFight` seconds old. On film the only change is the live readouts.
 */
export async function freshMatch(stage, { seed, minFight = 2, brain = "trained" } = {}) {
  const TAU = Math.PI * 2;
  const before = await stage.js(() => ({
    ed: document.querySelector("#dz-editor").scrollTop,
    sp: document.querySelector("#dz-spec").scrollTop,
    heading: window.__s1.designer.pBot?.heading ?? 0,
  }));
  if (await pressG(stage)) throw new Error(`[${stage.id}] the Garage did not close`);
  await startExhibition(stage, { seed, brain, unlockAudio: false });
  if (!(await pressG(stage))) throw new Error(`[${stage.id}] the Garage did not reopen`);
  await setScroll(stage, before.ed, before.sp);
  const perFrame = 0.55 / stage.fps; // the turntable's turn rate (designer.ts renderPreview)
  for (let i = 0; i < 3000; i++) {
    const s = await stage.js(() => ({ h: window.__s1.designer.pBot.heading, t: window.__s1.world.fightTime, phase: window.__s1.world.phase }));
    const togo = (((before.heading - s.h) % TAU) + TAU) % TAU;
    const there = togo < perFrame * 0.6 || TAU - togo < perFrame * 0.6;
    if (there && s.phase === "fighting" && s.t >= minFight) {
      await setScroll(stage, before.ed, before.sp);
      return s.t;
    }
    await stage.skip(Math.max(1, there ? Math.round(TAU / perFrame) - 1 : Math.round(togo / perFrame)) / stage.fps);
  }
  throw new Error(`[${stage.id}] freshMatch: the turntable never came back round`);
}

/** Is this bot alive in a fight that is running? (The Garage's live panels need both.) */
export const liveBot = (stage, name) =>
  stage.js((name) => {
    const w = window.__s1.world;
    const b = w.bots.find((x) => x.id === name);
    return { t: +w.fightTime.toFixed(1), phase: w.phase, alive: !!b?.alive, hp: b ? Math.round(b.hp) : 0 };
  }, name);
