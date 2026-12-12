// Review page for the Works art plates: every plate in every loaded set under each ramp, tiled swatches, variant
// strips, stand-ins, and a small lamp-lit corridor through the hatch pass.
import * as THREE from "three";
import { RAMPS, loadSet, tinted, variant, has, type PlateEntry, type RampName, type Kind } from "../works/art/index";
import { texture, standee, sprite } from "../works/art/three";
import { createHatch } from "../works/art/hatch";

const q = new URLSearchParams(location.search);
const setNames = (q.get("sets") ?? "proof,deep,offices").split(",").map((s) => s.trim()).filter(Boolean);
const only = q.get("only");
const rampNames = Object.keys(RAMPS) as RampName[];
const status = document.getElementById("status")!;
let pending = 0;
const busy = (d: number) => {
  pending += d;
  status.textContent = pending ? `drawing ${pending}...` : "ready";
  document.body.dataset.ready = pending ? "" : "1";
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const k of kids) e.append(k);
  return e;
}

// ramps legend
const rampsEl = document.getElementById("ramps")!;
for (const r of rampNames) {
  const stops = RAMPS[r] as readonly string[];
  rampsEl.append(el("div", { class: "ramp" }, el("div", { style: `background: linear-gradient(90deg, ${stops.join(",")})` }), r));
}

function fig(c: HTMLCanvasElement, caption: string, wide = false): HTMLElement {
  return el("figure", wide ? { class: "wide" } : {}, c, caption);
}

function tiled(c: HTMLCanvasElement, n = 2): HTMLCanvasElement {
  const t = document.createElement("canvas");
  t.width = c.width * n;
  t.height = c.height * n;
  const g = t.getContext("2d")!;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) g.drawImage(c, x * c.width, y * c.height);
  return t;
}

async function card(set: string, e: PlateEntry | { id: string; kind: Kind; w?: number; h?: number; subject?: string }, host: HTMLElement) {
  const id = `${set}/${e.id}`;
  const real = has(id);
  const box = el("div", { class: "card" });
  box.append(
    el("div", { class: "title" },
      el("span", { class: "id" }, id),
      el("span", {}, `${e.kind}${e.w ? ` ${e.w}x${e.h}` : ""}`),
      real ? "" : el("span", { class: "stand" }, "stand-in"),
      el("span", { class: "note" }, e.subject ? e.subject.slice(0, 140) : "")),
  );
  const row = el("div", { class: "row" });
  box.append(row);
  host.append(box);
  busy(1);
  try {
    for (const r of rampNames) row.append(fig(await tinted(id, r, { kind: e.kind }), r));
    row.append(fig(await tinted(id, "officesNight", { kind: e.kind, lamp: { x: 0.35, y: 0.4, radius: 0.55 } }), "officesNight + lamp", true));
    if (e.kind === "texture") row.append(fig(tiled(await tinted(id, "paper", { kind: e.kind })), "paper, tiled 2x2", true));
    const strip = el("div", { class: "row strip" });
    box.append(strip);
    const vr: RampName = e.kind === "sprite" ? "officesNight" : "stores";
    for (let s = 1; s <= 6; s++) strip.append(fig(await variant(id, s, { ramp: vr, kind: e.kind }), `variant ${s}`));
    if (e.kind === "texture") strip.append(fig(tiled(await variant(id, 3, { ramp: "wet", kind: e.kind, grime: 0.9 })), "variant 3 wet grime .9, 2x2", true));
  } finally {
    busy(-1);
  }
}

async function contactSheets() {
  const host = document.getElementById("sets")!;
  for (const name of setNames) {
    const s = await loadSet(name);
    host.append(el("h2", {}, `${name}: ${s.items.length} plates`));
    if (!s.items.length) host.append(el("div", { class: "note", style: "padding: 0 18px" }, "no manifest (yet): every id in this set is a stand-in"));
    for (const e of s.items) await card(name, e, host);
  }
  host.append(el("h2", {}, "stand-ins (ids with no plate)"));
  for (const [id, kind] of [["missing-wall", "texture"], ["missing-thing", "sprite"], ["missing-view", "backdrop"]] as const) {
    await card(setNames[0] ?? "proof", { id, kind }, host);
  }
}

// ---------------------------------------------------------------- three.js corridor

function corridor(rampName: RampName): { scene: THREE.Scene; camera: THREE.PerspectiveCamera; lamp: THREE.PointLight } {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#000000");
  const set = setNames.includes("proof") ? "proof" : setNames[0];
  const wall = texture(`${set}/brick-wall`, rampName, { repeat: [6, 1.5] });
  const floor = texture(`${set}/stone-floor`, rampName, { repeat: [2, 8] });
  const L = 24, Wd = 4, H = 3;
  const wallMat = new THREE.MeshLambertMaterial({ map: wall });
  const floorMat = new THREE.MeshLambertMaterial({ map: floor });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(Wd, L), floorMat);
  f.rotation.x = -Math.PI / 2;
  f.position.z = -L / 2 + 2;
  scene.add(f);
  const c = new THREE.Mesh(new THREE.PlaneGeometry(Wd, L), wallMat);
  c.rotation.x = Math.PI / 2;
  c.position.set(0, H, -L / 2 + 2);
  scene.add(c);
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(L, H), wallMat);
    w.rotation.y = side * -Math.PI / 2;
    w.position.set(side * Wd / 2, H / 2, -L / 2 + 2);
    scene.add(w);
  }
  // the far wall is a seeded variant of the same plate (grimier), to show texture(..., { seed })
  const backTex = texture(`${set}/brick-wall`, rampName, { repeat: [1.5, 1.5], seed: 7, variant: { grime: 0.9 } });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(Wd, H), new THREE.MeshLambertMaterial({ map: backTex }));
  back.position.set(0, H / 2, -L + 2);
  scene.add(back);
  const m = standee(`${set}/tracked-machine`, rampName, 1.0);
  m.position.set(-0.7, 0, -3.2);
  scene.add(m);
  const crate = standee(`${set}/crate`, rampName, 0.8);
  crate.position.set(1.1, 0, -5.5);
  scene.add(crate);
  const gate = standee(`${set}/cage-gate`, rampName, 2.4);
  gate.position.set(0, 0, -11);
  scene.add(gate);
  const fig = sprite(`${set}/lamp-figure`, rampName, 1.7);
  fig.position.set(0.6, 0, -8);
  scene.add(fig);
  scene.add(new THREE.AmbientLight("#ffffff", 0.04));
  const lamp = new THREE.PointLight("#ffe2a0", 5, 0, 2);
  lamp.position.set(0.3, 1.8, -1.0);
  scene.add(lamp);
  const camera = new THREE.PerspectiveCamera(62, 560 / 340, 0.05, 60);
  camera.position.set(0, 1.5, 1.6);
  camera.lookAt(0, 1.2, -6);
  return { scene, camera, lamp };
}

function hatchDemo() {
  const host = document.getElementById("three")!;
  const plainC = el("canvas");
  const hatchC = el("canvas");
  host.append(plainC, hatchC);
  const mk = (canvas: HTMLCanvasElement) => {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    r.setSize(560, 340, false);
    return r;
  };
  const r1 = mk(plainC), r2 = mk(hatchC);
  const sel = document.getElementById("hramp") as HTMLSelectElement;
  for (const n of rampNames) sel.append(el("option", { value: n }, n));
  sel.value = q.get("ramp") ?? "stores";
  const slider = document.getElementById("hint") as HTMLInputElement;
  slider.value = q.get("hatch") ?? "1";
  const hatch = createHatch(r2, { intensity: Number(slider.value) });
  hatch.setSize(560, 340);
  let world = corridor(sel.value as RampName);
  let t = 0;
  const draw = () => {
    hatch.followCamera(world.camera);
    r1.render(world.scene, world.camera);
    hatch.render(world.scene, world.camera);
  };
  slider.oninput = () => { hatch.setIntensity(Number(slider.value)); draw(); };
  sel.onchange = () => { world = corridor(sel.value as RampName); };
  const still = q.has("still");
  const tick = () => {
    t += 0.016;
    if (!still) {
      world.lamp.position.x = 0.3 + Math.sin(t * 0.7) * 0.3;
      world.camera.position.z = 1.6 - ((t * 0.4) % 5);
    }
    draw();
    requestAnimationFrame(tick);
  };
  tick();
}

if (only !== "plates") hatchDemo();
if (only !== "three") contactSheets();
else busy(0);
