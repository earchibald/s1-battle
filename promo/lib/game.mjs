// Things scenes do to the game itself (as opposed to the browser): start a known match, read the sim, wait for moments.

/**
 * Start an exhibition match that will play out identically every time: the given stock weapon systems in the
 * four slots, the given seed, every bot on one brain. Call on a freshly loaded page for exact repeatability
 * (start corners rotate with each match the page has started).
 */
export async function startExhibition(stage, { kinds = null, seed = 1, brain = "trained", unlockAudio = true } = {}) {
  await stage.js(
    async (kinds, seed, brain, unlockAudio) => {
      const s1 = window.__s1;
      if (unlockAudio) s1.sound.unlock();
      if (kinds) {
        const { stockBuild } = await import("/shared/bots/index.ts");
        s1.roster.splice(0, s1.roster.length, ...kinds.map((k) => stockBuild(k)));
        s1.designer.reload();
      }
      const press = (key, code) => window.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true }));
      if (brain) press(...{ jev: ["8", "Digit8"], trained: ["9", "Digit9"], baseline: ["0", "Digit0"] }[brain]);
      window.__promo.reseed(seed * 7919 + 13);
      window.__promo.seedNext(seed);
      press("n", "KeyN");
      // Record every sim event with its fight clock, for scouting and for waiting on moments.
      const world = s1.world;
      // The page already started one match on load; on film this one is the first.
      world.matchNumber = 1;
      for (const line of document.querySelectorAll("#hud-ticker .line")) line.remove();
      const log = (window.__promoEvents = []);
      const drain = world.drainEvents.bind(world);
      world.drainEvents = () => {
        const evs = drain();
        for (const e of evs) if (e.type !== "decision") log.push({ ...e, t: world.fightTime });
        return evs;
      };
      return true;
    },
    kinds,
    seed,
    brain,
    unlockAudio,
  );
}

/** Off camera, advance to a moment on the fight clock. */
export async function skipToFight(stage, t) {
  // Coarse then exact: big hops while far away, single frames near the mark.
  for (;;) {
    const now = await stage.js(() => ({ t: window.__s1.world.fightTime, phase: window.__s1.world.phase }));
    if (now.phase === "ended") throw new Error(`[${stage.id}] match ended at ${now.t.toFixed(1)}s before reaching ${t}s`);
    const left = t - now.t;
    if (left <= 1 / 120) return;
    await stage.skip(now.phase === "countdown" ? 0.5 : left > 1 ? Math.min(left - 0.5, 5) : 1 / 60);
  }
}

export const fightTime = (stage) => stage.js(() => window.__s1.world.fightTime);

export const worldState = (stage) =>
  stage.js(() => {
    const w = window.__s1.world;
    return { t: w.fightTime, phase: w.phase, bots: w.bots.map((b) => ({ id: b.id, kind: b.kind, hp: Math.round(b.hp), alive: b.alive, x: b.p.x, y: b.p.y })) };
  });

/**
 * A film camera that follows named bots: it looks at their midpoint from `dist` away and `height` up, starting
 * at `angle` (radians, 0 = from the south) and drifting round at `orbit` rad/s. Closer than the game's own free
 * camera allows; for cinematic shots only. Pass ids = null to follow every living bot.
 */
export async function followCam(stage, { ids = null, dist = 7, height = 4.2, angle = 0.5, orbit = 0.12, smooth = 3.5, lookUp = 0.6 } = {}) {
  await stage.js(
    (c) => {
      const s1 = window.__s1;
      const sc = s1.scene;
      sc.autoCamera = false;
      window.__promoCam = c;
      if (sc.__promoCam) return true;
      sc.__promoCam = true;
      const orig = sc.updateCamera.bind(sc);
      sc.updateCamera = (focus, dt, aggression) => {
        const cam = window.__promoCam;
        if (!cam) return orig(focus, dt, aggression);
        const all = s1.world.bots;
        let bots = cam.ids ? cam.ids.map((id) => all.find((b) => b.id === id)).filter(Boolean) : all.filter((b) => b.alive);
        if (!bots.length) bots = all;
        const tx = bots.reduce((s, b) => s + b.p.x, 0) / bots.length;
        const tz = bots.reduce((s, b) => s - b.p.y, 0) / bots.length;
        const k = cam.tx === undefined ? 1 : Math.min(1, dt * cam.smooth);
        cam.tx = (cam.tx ?? tx) + (tx - (cam.tx ?? tx)) * k;
        cam.tz = (cam.tz ?? tz) + (tz - (cam.tz ?? tz)) * k;
        cam.angle += cam.orbit * dt;
        // Stay inside the arena walls (half-width 10) so the rail never crosses the lens.
        const lim = 9.2;
        const px = Math.max(-lim, Math.min(lim, cam.tx + Math.sin(cam.angle) * cam.dist));
        const pz = Math.max(-lim, Math.min(lim, cam.tz + Math.cos(cam.angle) * cam.dist));
        sc.camera.position.set(px, cam.height, pz);
        sc.camera.lookAt(cam.tx, cam.lookUp, cam.tz);
      };
      return true;
    },
    { ids, dist, height, angle, orbit, smooth, lookUp },
  );
}

/** Hide (or bring back) the HUD panels for a clean cinematic frame. Name tags, damage numbers and callouts stay. */
export const showHud = (stage, on) => stage.js((on) => ((document.getElementById("hud").style.visibility = on ? "" : "hidden"), true), on);

/** Point the free camera: position and look-at target in world units (y up). Turns the auto camera off. */
export async function setCamera(stage, pos, target) {
  await stage.js(
    (pos, target) => {
      const sc = window.__s1.scene;
      sc.autoCamera = false;
      sc.camera.position.set(...pos);
      sc.controls.target.set(...target);
      sc.controls.update();
      return true;
    },
    pos,
    target,
  );
}
