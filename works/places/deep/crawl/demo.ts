/**
 * Set pieces for the first-person view's checks and screenshots (no DOM). A free descent, as R.demo makes one, walked
 * along the road with every face on the way settled as won, stopping where the lamp shows something down the road.
 *
 *   #deep/crawl-demo          Level 2
 *   #deep/crawl-demo/7        any level (a free ride: the horizon need not be open, though ?skip= makes the section agree)
 *   #deep/crawl-face-demo     the threshold of the first face on Level 2, the machines standing ahead
 *   #deep/crawl-face-demo/10  the same on another level
 *   #deep/crawl-demo/5/0      Level 5, this many chambers along the road from the shaft foot (0: at the foot)
 */
import type { Ctx } from "../../../core/types";
import * as R from "../rules";

export function crawlDemo(ctx: Ctx, level = 2, kind: "walk" | "face" = "walk", steps?: number): void {
  const s = R.slice(ctx);
  if (s.descent) R.endDescent(ctx, "rang");
  R.startDescent(ctx, level, { free: true });
  const d = s.descent!; const plan = R.planOf(ctx, level);
  d.visit.ambush = [];
  const road = plan.chambers.filter((c) => c.route !== undefined).sort((a, b) => a.route! - b.route!);
  // Stop one chamber short of the first face on the road that is still standing (or at the face's threshold), else
  // halfway along the road.
  const faceAt = road.find((c) => (c.kind === "face") && (d.visit.faces[c.id]?.done ?? 1) === 0 && c.route! >= 2);
  const stopBefore = steps !== undefined ? steps : faceAt ? faceAt.route! - (kind === "face" ? 0 : 1) : Math.floor(road.length / 2);
  if (stopBefore <= 0) return;
  for (const c of road.slice(1)) {
    if (d !== s.descent) return;
    if (kind === "walk" && c.route! > stopBefore) break;
    const r = R.move(ctx, c.id);
    if (!r.ok) break;
    if (r.what !== "moved") {
      if (kind === "face" && c.route === stopBefore) return;
      const cfg = R.faceConfig(ctx)!;
      R.resolveFace(ctx, { won: true, how: "knockout", beats: 6, toolsLeft: { weld: Math.max(0, cfg.tools.weld - 1), fusee: cfg.tools.fusee }, condition: 0.62, beaten: cfg.units.map((u) => u.id), pitted: [], ...(cfg.mates ? { mateCondition: [0.7] } : {}) });
    }
    if (c.route! >= stopBefore) break;
  }
}

/** "crawl-demo/7" to its kind and level, or null when the sub is not one of these. */
export function crawlDemoOf(sub: string | undefined): { kind: "walk" | "face"; level: number; steps?: number } | null {
  const m = /^crawl-(demo|face-demo)(?:\/(\d+))?(?:\/(\d+))?$/.exec(sub ?? "");
  if (!m) return null;
  return { kind: m[1] === "face-demo" ? "face" : "walk", level: Math.max(1, Math.min(12, Number(m[2] ?? 2) || 2)), ...(m[3] !== undefined ? { steps: Number(m[3]) } : {}) };
}
