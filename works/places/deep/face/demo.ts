/**
 * A sample fight, for looking at the face screen before the descent mounts it.
 *
 *   /works/places/deep/face/demo.html                 choose a refuge and play
 *   ?auto=N      play N beats with the rule-of-thumb operator, then hand over (a headless screenshot shows it)
 *   ?freeze=K    with auto: give one more scripted order and stop the picture K ticks into it
 *   ?seed=N  ?refuge=A|B  ?lamp=stores|deputy|presentation  ?pair=1  ?kind=saw  ?unit=saw  ?grade=G  ?points=80
 *   ?weld=2  ?fusee=2  ?withdraw=1  ?floor=aisle  ?mate=hammer (a neighbour fights beside you)  ?name=THE DEPUTY (a post: the unit fights as that official or boss)
 */
import "../../../ui/works.css";
import { engine } from "../../../engine/index";
import type { ClassLetter, Fighter, Kind } from "../../../engine/api";
import { h } from "../../../ui/kit";
import type { FaceConfig } from "./types";
import { mountFaceView } from "./view";

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
const kind = (q.get("kind") ?? "saw") as Kind;
const unitKind = (q.get("unit") ?? "saw") as Kind;
const grade = q.get("grade") as ClassLetter | null;

const player: Fighter = engine.stock(kind, { id: "you-bot", name: "Cold Chisel", owner: "you" });
const unit = (id: string, name: string, k: Kind, points: number): Fighter =>
  grade ? { ...engine.company(k, grade, { id, name }), points } : { ...engine.stock(k, { id, name, points, owner: "company" }) };
const units: Fighter[] = q.get("pair")
  ? [unit("u1", "Trammer", unitKind, num("points", 40)), unit("u2", "Putter", "hammer", num("points", 40))]
  : [unit("u1", q.get("name") ?? "Ganger", unitKind, num("points", grade ? 60 : 80))];

const cfg: FaceConfig = {
  seed: num("seed", 5003),
  title: q.get("title") ?? "Level 3, No. 2 face",
  player,
  units,
  lamp: (q.get("lamp") as FaceConfig["lamp"]) ?? "stores",
  tools: { weld: num("weld", 2), fusee: num("fusee", 2) },
  floor: q.get("floor") ?? "aisle",
  canWithdraw: q.get("withdraw") !== "0",
};
// ?mate=hammer : a neighbour's machine of that kind fights beside the player's.
if (q.get("mate")) {
  cfg.mates = [engine.stock((q.get("mate") === "1" ? "hammer" : q.get("mate")) as Kind, { id: "mate-bot", name: "Bradawl", owner: "r1" })];
  cfg.mateKeepers = ["Mara Platt"];
}
// ?type=aisle|trap|switch|bench : force the floor type. Left off, it follows the level in the title and the seed.
const type = q.get("type");
if (type === "aisle" || type === "trap" || type === "switch" || type === "bench") cfg.faceFloor = type;
const refuge = q.get("refuge");
if (refuge === "A" || refuge === "B") cfg.refuge = refuge;

// ?fakeraf=1 : drive the picture from a timer, for headless runs where animation frames do not come.
if (q.has("fakeraf")) {
  window.requestAnimationFrame = (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 16);
  window.cancelAnimationFrame = (id: number) => window.clearTimeout(id);
}
// ?keys=b,p,space,f : press these keys one after another, a beat apart, to check the keyboard and the playback.
if (q.has("keys")) {
  const keys = q.get("keys")!.split(",").map((k) => (k === "space" ? " " : k === "enter" ? "Enter" : k));
  keys.forEach((key, i) => setTimeout(() => window.dispatchEvent(new KeyboardEvent("keydown", { key })), 300 + i * num("every", 3000)));
}

const place = document.getElementById("place")!;
const host = h("div");
place.append(h("h2", "The Deep"), host);
void mountFaceView(host, cfg, engine, { auto: q.has("auto") ? num("auto", 0) : undefined, freezeAt: q.has("freeze") ? num("freeze", 150) : undefined }).then((outcome) => {
  host.replaceChildren(h("div.screen", h("div.screen-title", "What the descent is told"), h("pre", JSON.stringify(outcome, null, 2))));
});
