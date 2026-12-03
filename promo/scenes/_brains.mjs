// Helpers shared by 05-brains and 06-controls: things these two scenes need that the stage does not have.

/**
 * Set the CSS viewport for a scene; call before goto(). The rendered frame stays what the stage renders
 * (1920×1080): only the CSS size, and with it the device scale, changes.
 *
 * - `PROMO_FRAME=1600x900` in the environment sets the viewport for any scene that calls this (the stage itself
 *   opens at 1280×720 ×1.5 and has no switch for it).
 * - `minHeight` is for chapter 4: a bot card only shows its danger / latency line when the viewport is at least
 *   960 px tall. At 720 the game hides it, and all but the first probability bar (hud.css
 *   `@media (max-height: 760px)`); at 900 the card is 14 px too short and clips it. A scene that asks for more
 *   height than the frame has gets 1728×972 (16:9, ×1.111; 960 fits the line with nothing to spare).
 */
export async function frame(stage, { minHeight = 0 } = {}) {
  let [width, height] = (process.env.PROMO_FRAME ?? `${stage.width}x${stage.height}`).split("x").map(Number);
  // PROMO_FRAME_STRICT=1 refuses the extra height (to see a scene as it runs at the plain frame).
  if (height < minHeight && !process.env.PROMO_FRAME_STRICT) [width, height] = [1728, 972];
  if (width === stage.width && height === stage.height) return;
  const scale = (stage.width * stage.scale) / width;
  await stage.page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  Object.assign(stage, { width, height, scale });
}

/**
 * Film `seconds` of a live fight. If the match ends on camera, the result card is left up for `rest` seconds and
 * then N starts the next match (a real key press, with its keycap), so a scene never sits on a finished fight.
 */
export async function live(stage, seconds, { rest = 2.4 } = {}) {
  let left = seconds;
  while (left > 1e-6) {
    const slice = Math.min(0.25, left);
    await stage.run(slice);
    left -= slice;
    const over = await stage.js(() => {
      if (window.__s1.world.phase !== "ended") {
        window.__promoEndedAt = null;
        return 0;
      }
      window.__promoEndedAt ??= window.__promo.now();
      return (window.__promo.now() - window.__promoEndedAt) / 1000;
    });
    if (over >= rest) {
      await stage.key("n", "New match", { after: 0.2 });
      left -= 0.28;
    }
  }
}

/** `live` until a narration line has finished (plus a breath). */
export const liveUntil = (stage, cue, pad = 0.35) => live(stage, cue.end + pad - stage.time);

/**
 * The card of a bot that is still fighting: the first of `prefer` that is alive and above `minHp` of its health,
 * otherwise the healthiest. Returns { id, sel } where sel addresses the card.
 */
export function cardOf(stage, prefer = [], minHp = 0.3) {
  return stage.js(
    (prefer, minHp) => {
      const w = window.__s1.world;
      const alive = w.bots.filter((b) => b.alive);
      const pool = alive.length ? alive : w.bots;
      const pick = prefer.map((id) => pool.find((b) => b.id === id && b.hpFrac >= minHp)).find(Boolean) ?? [...pool].sort((a, b) => b.hpFrac - a.hpFrac)[0];
      const cards = [...document.querySelectorAll("#hud-cards > .card")];
      const i = cards.findIndex((c) => c.querySelector(".card-name")?.textContent === pick.id);
      return { id: pick.id, sel: `#hud-cards > .card:nth-child(${i + 1})` };
    },
    prefer,
    minHp,
  );
}

/**
 * Click a bot's brain badge until that bot runs `want` ("jev" | "trained" | "baseline"): one click when the scene
 * is where it expects to be. If the match has just ended (the result card covers the badges) N starts the next
 * one first, and if the bot has been wrecked the healthiest survivor takes its place; either way the bot is then
 * on another brain than the scene assumed, so quick extra clicks walk it round the cycle. Returns its card.
 */
export async function badgeTo(stage, id, want, { move = 0.5, after = 0.4 } = {}) {
  if (await stage.js(() => window.__s1.world.phase === "ended")) await stage.key("n", "New match", { after: 0.6 });
  const card = await cardOf(stage, [id], 0.01);
  const badge = `${card.sel} button.brain-toggle`;
  const order = ["jev", "trained", "baseline"];
  const mode = await stage.js((id) => window.__s1.brains.get(id).mode, card.id);
  let clicks = (order.indexOf(want) - order.indexOf(mode) + 3) % 3;
  for (; clicks > 1; clicks--) await stage.click(badge, { move: 0.4, after: 0.3 });
  if (clicks === 1) await stage.click(badge, { move, after });
  return card;
}

/**
 * A ring and a caption that follow one bot's speech bubble around the arena for `seconds`. stage.note() rings a
 * fixed rectangle, and a bot does not stand still. Drawn with the overlay's own classes so it looks like a note.
 */
export function trackBubble(stage, title, text, seconds) {
  return stage.js(
    (title, text, ms) => {
      const P = window.__promo;
      const root = P.overlay.ensure();
      const until = P.now() + ms;
      const make = (cls) => {
        const e = document.createElement("div");
        e.className = cls;
        e.dataset.until = String(until);
        root.appendChild(e);
        return e;
      };
      const ring = make("pv-spot nodim");
      const cap = make("pv-label");
      const b = document.createElement("b");
      b.textContent = title;
      const s = document.createElement("span");
      s.textContent = text;
      cap.append(b, s);
      const W = innerWidth;
      const H = innerHeight;
      const tagOf = (id) => [...document.querySelectorAll("#labels .tag")].find((t) => t.querySelector(".tag-name")?.textContent === id);
      const boxOf = (tag) => {
        const chip = tag.querySelector(".tag-chip").getBoundingClientRect();
        const bubble = tag.querySelector(".bubble");
        const r = { l: chip.left, t: chip.top, r: chip.right, b: chip.bottom };
        if (bubble.textContent) {
          const q = bubble.getBoundingClientRect();
          r.l = Math.min(r.l, q.left);
          r.t = Math.min(r.t, q.top);
          r.r = Math.max(r.r, q.right);
          r.b = Math.max(r.b, q.bottom);
        }
        return r;
      };
      // Prefer a bot that is talking, in the open middle of the frame (clear of the cards and the side panels).
      const choose = () => {
        let best = null;
        for (const bot of window.__s1.world.bots) {
          if (!bot.alive) continue;
          const tag = tagOf(bot.id);
          if (!tag || tag.style.display === "none") continue;
          const r = boxOf(tag);
          const cx = (r.l + r.r) / 2;
          const cy = (r.t + r.b) / 2;
          const open = cx > 330 && cx < W - 430 && cy > 120 && cy < H - 150;
          const score = (open ? 0 : 1000) + (tag.querySelector(".bubble.show") ? 0 : 300) + Math.hypot(cx - W * 0.45, cy - H * 0.5);
          if (!best || score < best.score) best = { id: bot.id, score };
        }
        return best?.id ?? null;
      };
      let id = null;
      let box = null;
      let since = 0;
      const frame = () => {
        if (!ring.isConnected) return;
        requestAnimationFrame(frame);
        const bot = id && window.__s1.world.bots.find((x) => x.id === id);
        // Stay with one bot (a ring that hops is hard to follow), but not for longer than 2.5 s or past its death.
        if (!bot || !bot.alive || !tagOf(id) || tagOf(id).style.display === "none" || P.now() - since > 2500) {
          id = choose();
          since = P.now();
        }
        const tag = id && tagOf(id);
        if (!tag) return;
        const r = boxOf(tag);
        const pad = 8;
        const want = { l: r.l - pad, t: r.t - pad, r: r.r + pad, b: r.b + pad };
        if (!box) box = want;
        else for (const k of ["l", "t", "r", "b"]) box[k] += (want[k] - box[k]) * 0.45;
        ring.style.left = box.l + "px";
        ring.style.top = box.t + "px";
        ring.style.width = box.r - box.l + "px";
        ring.style.height = box.b - box.t + "px";
        // Caption beside the ring, on whichever side has room.
        const cw = cap.offsetWidth || 300;
        const right = box.r + 14 + cw < W - 250;
        cap.style.left = (right ? box.r + 14 : Math.max(310, box.l - 14 - cw)) + "px";
        cap.style.top = Math.max(100, Math.min(H - 170, box.t - 6)) + "px";
      };
      frame();
      return true;
    },
    title,
    text,
    seconds * 1000,
  );
}

/**
 * Is a line of a card's decision block really on screen? stage.has() only asks for a non-empty box, and a card
 * that is too short clips its last line (overflow: hidden) without hiding it.
 */
export function shown(stage, sel) {
  return stage.js((s) => {
    const el = window.__promo.find(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const box = el.closest(".decision")?.getBoundingClientRect();
    // A fraction of a pixel of clipping is layout rounding, not a hidden line.
    return r.height > 0 && (!box || r.bottom <= box.bottom + 2);
  }, sel);
}

/** A ring on an element with its caption at an explicit place (for corners where stage.note's sides collide). */
export async function noteAt(stage, sel, title, text, pos, { seconds = 3, pad = 6, dim = false } = {}) {
  await stage.spot(sel, seconds, { pad, dim });
  await stage.label(title, text, pos, seconds);
}

/** What the screen says about Jev right now: the panel's rows and each card's latency readout. */
export function jevFigures(stage) {
  return stage.js(() => ({
    fight: +window.__s1.world.fightTime.toFixed(1),
    panel: [...document.querySelectorAll("#hud-jev .jev-grid span")].map((s) => `${s.textContent} ${s.nextElementSibling?.textContent}`).join(" | "),
    cards: [...document.querySelectorAll("#hud-cards > .card")].map((c) => `${c.querySelector(".card-name").textContent} ${c.querySelector(".brain-toggle").textContent} ${c.querySelector(".latency").textContent}`),
    brains: [...window.__s1.brains.values()].map((b) => `${b.bot.id} last ${b.status.lastLatencyMs} avg ${b.status.avgLatencyMs} n ${b.status.decisions} fb ${b.status.fallbacks}`),
    // The last 30 answers per bot, as the server timed them (what the cards print).
    latencies: [...window.__s1.brains.values()].flatMap((b) => b.latencies ?? []).sort((x, y) => x - y),
  }));
}

/**
 * Make the next match a known one: the next N (or automatic restart) seeds the fight with `seed`, and the page's
 * random stream restarts, exactly as lib/game.mjs startExhibition does for the first match.
 */
export function seedNextMatch(stage, seed) {
  return stage.js((seed) => {
    window.__promo.reseed(seed * 7919 + 13);
    window.__promo.seedNext(seed);
    return true;
  }, seed);
}

/** Off camera: start the next match now, as match `seed` (N, pressed in the page so no film is spent on it). */
export async function nextMatch(stage, seed) {
  await seedNextMatch(stage, seed);
  await stage.js(() => (window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", code: "KeyN", bubbles: true })), true));
}

/** Record the current match's sim events with fight-clock times in window.__promoEvents (as startExhibition does). */
export function recordEvents(stage) {
  return stage.js(() => {
    const world = window.__s1.world;
    if (world.__promoRecorded) return true;
    world.__promoRecorded = true;
    const log = (window.__promoEvents = []);
    const drain = world.drainEvents.bind(world);
    world.drainEvents = () => {
      const evs = drain();
      for (const e of evs) if (e.type !== "decision") log.push({ ...e, t: world.fightTime });
      return evs;
    };
    return true;
  });
}
