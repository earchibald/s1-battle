/**
 * The page shell: top strip (clock, purse, hooter notices), navigation, the place area, the whistle, save and reset.
 * First version by the coordinator; OWNED BY THE SHELL AGENT from then on. Keep `startShell()` as the entry point.
 */
import { SAVE_KEY, World, newWorld } from "../core/world";
import type { WorldState } from "../core/types";
import { SYSTEMS } from "../systems";
import { button, clear, h, toast } from "../ui/kit";

export function startShell(root: HTMLElement): World {
  let current = "goals";
  let sub: string | undefined;
  let cleanup: void | (() => void);

  // ?fresh=1 ignores the saved game (and does not save); ?seed=N picks the town; ?skip=N sounds the whistle N times on load.
  // These exist so a screenshot or a test can reach a given state. Keep them working.
  const params = new URLSearchParams(location.search);
  const fresh = params.has("fresh");
  const load = (): WorldState => {
    if (fresh) return newWorld(Number(params.get("seed")) || 1961);
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) return JSON.parse(raw) as WorldState;
    } catch { /* fall through to a new world */ }
    return newWorld();
  };
  const save = () => { if (fresh) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(world.state)); } catch { /* storage may be unavailable */ } };

  const strip = h("header", { id: "strip" });
  const place = h("main", { id: "place" });
  root.append(strip, place);

  const drawStrip = () => {
    const st = world.state, p = st.player;
    const hoot = st.notices.filter((n) => n.kind === "hooter" && n.shift >= st.clock.shift - 1).slice(-1)[0];
    clear(strip).append(...[
      h("div.strip-row",
        h("span.title", "The Works"),
        h("span.clock", world.ctx.when()),
        button("Sound the whistle", () => { world.soundWhistle(); save(); draw(); toast(world.ctx.when()); }, { tone: "go", title: "Advance one shift" }),
        h("span.purse", h("span", `charge ${p.charge}/${p.chargeMax}`), h("span", `${p.credits} cr`), h("span", `brass ${p.brass}`), h("span", `tape ${p.punchTape}`)),
        button("New game", () => { if (confirm("Start a new town? This clears the saved game.")) { localStorage.removeItem(SAVE_KEY); location.reload(); } }),
      ),
      hoot ? h("div.hooter", `HOOTER  ${hoot.text}${hoot.cause ? `  (${hoot.cause})` : ""}`) : null,
      h("nav", { id: "nav" }, world.systems.filter((s) => s.nav).map((s) => {
        const b = h("button", { type: "button", title: s.blurb, onclick: () => go(s.id) }, s.title);
        if (s.id === current) b.classList.add("on");
        const badge = s.badge?.(world.ctx);
        if (badge) b.append(h("span.badge", badge));
        return b;
      })),
    ].filter((x): x is HTMLElement => !!x));
  };
  const drawPlace = () => {
    if (typeof cleanup === "function") cleanup();
    clear(place);
    const sys = world.systems.find((s) => s.id === current);
    try { cleanup = sys?.mount?.(place, world.ctx, sub); } catch (e) { console.error(e); place.append(h("pre", String(e))); }
  };
  const draw = () => { drawStrip(); drawPlace(); };
  const go = (id: string, s?: string) => { current = id; sub = s; location.hash = s ? `${id}/${s}` : id; draw(); };

  const world: World = new World(load(), { go, redraw: () => { save(); draw(); }, save });
  world.use(SYSTEMS);
  for (let i = 0, n = Number(params.get("skip")) || 0; i < n; i++) world.soundWhistle();
  const fromHash = location.hash.replace(/^#/, "").split("/");
  if (fromHash[0] && world.systems.some((s) => s.id === fromHash[0])) { current = fromHash[0]; sub = fromHash[1]; }
  draw();
  (window as any).works = world;
  return world;
}
