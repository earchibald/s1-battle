/**
 * The descent in the first person: a three.js scene of the level as the cab knows it (crawl/model.ts), lit by the cab's
 * lamp, with the darkness beyond the lamp drawn as engraving (works/art/hatch.ts). Chambers are rooms on the plan's grid,
 * roads are openings and short galleries, and every chamber's thing stands against one of its walls as a plate of the
 * deep art set.
 *
 * The look: every surface goes through one ramp per horizon from the ground green to ink to lamp amber; water blue is
 * kept for water and warning red for hot plate and embers. The lamp is a spot from the cab, so a wall is brightest where
 * the cab looks and falls away to the ground at the edges.
 *
 * The cab stands a little back from the middle of its chamber (BACK), so what stands against the far wall is seen whole.
 * The scene is kept across the place's redraws (one WebGL context for the page): the view module re-attaches its canvas
 * to each new layout. It renders on demand, and continuously only while something moves.
 */
import * as THREE from "three";
import { RAMPS, applyTint, has, hashString, image, loadSets, mulberry32, type Ramp } from "../../../art/index";
import { drawPlate, drawUnitOver, resolvePlate, shadowCanvas } from "./plates";
import { texture } from "../../../art/three";
import { createHatch, type Hatch } from "../../../art/hatch";
import { DX, DY, about, floorId, left, right, roofId, thingFor, unitId, wallId, type Cell, type CrawlModel, type Dir } from "./model";

export const S = 4;          // grid spacing, metres from chamber centre to chamber centre
const R = 3.1;               // a chamber's inside width
const G = S - R;             // length of the gallery between two chambers
const TS = 2.0;              // metres a texture repeat covers
/**
 * Metres one repeat covers for a generated plate drawn at another scale than TS assumes. The brick walls come at about
 * 13 courses a plate (22 in the Hot End), which at TS would make courses of 15 cm, a brick twice its size; the floor
 * blocks and the tub track are likewise drawn large. Only for the plate itself, never a stand-in resolved in its place.
 */
const PLATE_METRES: Record<string, number> = {
  "deep/h1-wall": 1.1, "deep/h2-wall": 1.4, "deep/h3-wall": 1.7,
  "deep/h1-floor": 1.3, "deep/h4-floor": 1.6,
};
/** How far behind the middle of its chamber the cab's eye stands, along the way it looks. */
export const BACK = 0.55;

interface Dims { H: number; Wd: number; Hd: number; eye: number }
const dimsFor = (Hn: number): Dims => (Hn === 4 ? { H: 2.15, Wd: 1.6, Hd: 1.8, eye: 1.28 } : { H: 2.8, Wd: 1.8, Hd: 2.25, eye: 1.45 });
/** One ramp per horizon, all from the ground green through ink to the lamp's amber, each a little different in cast. */
const BASE: Record<number, readonly string[]> = {
  1: ["#0b1410", "#1b2a20", "#575440", "#b39a63", "#ecdcae"],
  2: ["#0a1612", "#14281f", "#465246", "#9a9a7e", "#e4ede4"],
  3: ["#0f0d09", "#282115", "#665437", "#bb945a", "#f0d8a4"],
  4: ["#08120e", "#0f211b", "#39443a", "#86815f", "#d2cbab"],
};
const rampOf = (Hn: number): Ramp => BASE[Hn] ?? BASE[1]!;
/** The cab lamp's colour by horizon: paraffin amber, a paler flame on the water, white heat, a guttering tallow. */
const LAMP_COLOUR = [0xffd39a, 0xffd39a, 0xf6ecd6, 0xffe6c0, 0xffc27a];
const FOG = 0x000000;
const HOT = 0xff3a12;

export const yawOf = (d: Dir) => -d * Math.PI / 2;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIn = (t: number) => t * t;

interface Tween { start: number; dur: number; fn: (t: number) => void; done: () => void }

/** A painted class plate: the class letters on paper, red for a stray, amber for a named post. */
function plateTexture(text: string, tone: "plain" | "named" | "stray"): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 128; c.height = 80;
  const g = c.getContext("2d")!;
  g.fillStyle = tone === "stray" ? "#e8b0a0" : tone === "named" ? "#f0c867" : "#e9e2cf";
  g.fillRect(4, 4, 120, 72);
  g.strokeStyle = "#1f2620"; g.lineWidth = 6; g.strokeRect(5, 5, 118, 70);
  g.fillStyle = "#1f2620";
  for (const [x, y] of [[14, 14], [114, 14], [14, 66], [114, 66]]) { g.beginPath(); g.arc(x!, y!, 4, 0, 7); g.fill(); }
  g.font = `700 ${text.length > 1 ? 40 : 52}px "IBM Plex Mono", ui-monospace, monospace`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, 64, 43);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A chalk mark drawn on a canvas: an arrow, scores, a cross or a tally. White on clear, for a decal on a wall. */
function chalkTexture(kind: "arrow" | "scores" | "cross" | "tally"): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(236,240,230,0.92)"; g.lineCap = "round"; g.lineJoin = "round";
  const rnd = mulberry32(kind.length * 977);
  const wob = (x: number) => x + (rnd() - 0.5) * 3;
  if (kind === "arrow") {
    g.lineWidth = 9;
    g.beginPath(); g.moveTo(wob(30), wob(64)); g.lineTo(wob(200), wob(62)); g.stroke();
    g.beginPath(); g.moveTo(wob(160), wob(28)); g.lineTo(wob(212), wob(62)); g.lineTo(wob(160), wob(98)); g.stroke();
  } else if (kind === "scores") {
    g.lineWidth = 5; g.strokeStyle = "rgba(236,240,230,0.85)";
    for (let i = 0; i < 6; i++) { const x = 40 + i * 30 + rnd() * 10; g.beginPath(); g.moveTo(wob(x), wob(18)); g.lineTo(wob(x + 26), wob(110)); g.stroke(); }
  } else if (kind === "tally") {
    g.lineWidth = 6;
    for (let b = 0; b < 2; b++) {
      const x0 = 40 + b * 100;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(wob(x0 + i * 16), wob(24)); g.lineTo(wob(x0 + i * 16 + 2), wob(104)); g.stroke(); }
      g.beginPath(); g.moveTo(wob(x0 - 10), wob(90)); g.lineTo(wob(x0 + 64), wob(36)); g.stroke();
    }
  } else {
    g.lineWidth = 9;
    g.beginPath(); g.moveTo(80, 20); g.lineTo(176, 108); g.moveTo(176, 20); g.lineTo(80, 108); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A box whose faces carry the texture at the plate's own scale (TS metres a repeat), so a slab is not a magnified plate. */
function slabGeo(w: number, h: number, d: number, u0 = 0, vertical = false): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry's faces in order: +x, -x (d by h), +y, -y (w by d), +z, -z (w by h); four vertices each.
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    if (vertical && f !== 2 && f !== 3) uv.setXY(i, u0 + uv.getY(i) * dims[f]![1] / TS, uv.getX(i) * dims[f]![0] / TS);
    else uv.setXY(i, u0 + uv.getX(i) * dims[f]![0] / TS, uv.getY(i) * dims[f]![1] / TS);
  }
  return g;
}

export class CrawlScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 80);
  private hatch: Hatch;
  /** The cab's lamp: a spot along the way the cab looks, so a wall is brightest in the middle of the view. */
  private lamp = new THREE.SpotLight(0xffd39a, 12, 10, 0.66, 0.9, 1);
  /** A little of the lamp's spill round the cab, so the edges fall to the ground and not to black. */
  private spill = new THREE.PointLight(0xffd39a, 3.2, 6, 1.3);
  private fill = new THREE.AmbientLight(0xffffff, 0.06);
  /** Red light off hot plate: two, set at the nearest hot floors the cab knows of. */
  private heatLights = [new THREE.PointLight(HOT, 0, 3.2, 1.2), new THREE.PointLight(HOT, 0, 3.2, 1.2)];
  private level = new THREE.Group();
  private fxGroup = new THREE.Group();
  private model: CrawlModel | null = null;
  private dims: Dims = dimsFor(1);
  private texCache = new Map<string, THREE.Texture>();
  private matCache = new Map<string, THREE.Material>();
  private plateCache = new Map<string, THREE.Texture>();
  private billboards: THREE.Object3D[] = [];
  private things = new Map<number, THREE.Object3D[]>();
  private units = new Map<number, THREE.Object3D[]>();
  private hungPlates = new Map<number, THREE.Object3D[]>();
  private plantWheels = new Map<number, THREE.Object3D>();
  private cageGates = new Map<number, THREE.Object3D>();
  waters: { mesh: THREE.Object3D; key: string; face?: boolean }[] = [];
  private waterLevels = new Map<string, number>();
  private hotGlows = new Map<number, THREE.Mesh>();
  private embers: THREE.Points | null = null;
  private drifts: { pts: THREE.Points; dx: number; dz: number; fall: boolean }[] = [];
  private motes: THREE.Points | null = null;
  private tweens: Tween[] = [];
  private raf = 0;
  private dirty = true;
  private ro: ResizeObserver | null = null;
  private host: HTMLElement | null = null;
  private shimmerRT: THREE.WebGLRenderTarget | null = null;
  private shimmerScene: THREE.Scene | null = null;
  private shimmerCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private shimmerU: { tDiffuse: { value: THREE.Texture | null }; time: { value: number }; amount: { value: number } } | null = null;
  /** The cab's standing place and heading, kept here so a redraw of the page leaves it where it was. */
  pos = new THREE.Vector3();
  yaw = 0;
  bob = 0;
  shake = 0;
  heat = 0;
  /** How far behind `pos` the eye is, along the heading. */
  back = BACK;
  flicker = false;
  draws = 0;
  still: boolean;
  /** Fires after each frame drawn (the view's window.__crawl counts them). */
  onDraw: (() => void) | null = null;

  constructor(still: boolean) {
    this.still = still;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    this.canvas.className = "dc-canvas";
    this.scene.background = new THREE.Color(FOG);
    this.scene.fog = new THREE.Fog(FOG, 4, 10);
    this.scene.add(this.level, this.fxGroup, this.fill, this.camera, ...this.heatLights);
    this.camera.add(this.lamp, this.lamp.target, this.spill);
    this.lamp.position.set(0.12, 0.12, 0.1);
    this.lamp.target.position.set(0, -0.32, -3);
    this.spill.position.set(0, 0.2, 0.2);
    this.hatch = createHatch(this.renderer, { ink: "#07110d", gloom: "#0f211b", top: 0.075, floor: 0.09, spacing: 6 });
  }

  attach(host: HTMLElement): void {
    this.host = host;
    host.prepend(this.canvas);
    this.ro?.disconnect();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.kick();
  }
  detach(): void {
    this.ro?.disconnect(); this.ro = null; this.host = null;
    cancelAnimationFrame(this.raf); this.raf = 0;
  }
  private resize(): void {
    if (!this.host) return;
    const w = Math.max(50, this.host.clientWidth), h = Math.max(50, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.hatch.setSize(w, h);
    this.shimmerRT?.setSize(Math.round(w * this.renderer.getPixelRatio()), Math.round(h * this.renderer.getPixelRatio()));
    this.camera.aspect = w / h;
    // About a hundred degrees across whatever the window's shape, never less than sixty high.
    const vf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(50)) / (w / h));
    this.camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vf), 60, 84);
    this.camera.updateProjectionMatrix();
    this.dirty = true; this.kick();
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Plates and materials

  private ramp(): Ramp { return rampOf(this.model?.horizon ?? 1); }
  private rampName(r: Ramp): string { return typeof r === "string" ? r : r.join(""); }
  /** A plate as a texture through a ramp (the horizon's unless given), whatever stands behind its id. */
  private tex(id: string, o: { seed?: number; grime?: number; kind?: "texture" | "sprite"; invert?: boolean; ramp?: Ramp } = {}): THREE.Texture {
    const ramp = o.ramp ?? this.ramp(); const kind = o.kind ?? "texture";
    const key = `${id}|${this.rampName(ramp)}|${o.seed ?? ""}|${o.grime ?? ""}|${kind}|${!!o.invert}`;
    let t = this.texCache.get(key);
    if (t) return t;
    const res = resolvePlate(id);
    if ("draw" in res) {
      // A plate drawn here (the deep set has none yet): tinted through the ramp like any other.
      const src = drawPlate(res.draw); const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
      c.getContext("2d")!.drawImage(src, 0, 0);
      applyTint(c, ramp, { kind: res.kind, invert: o.invert });
      const ct = new THREE.CanvasTexture(c); ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 4;
      if (res.kind === "texture") { ct.wrapS = ct.wrapT = THREE.RepeatWrapping; }
      ct.userData = { id, aspect: 1, real: false, ready: Promise.resolve(ct) };
      t = ct;
    } else if ("compose" in res) {
      // A machine: the proof machine with its weapon drawn in, then tinted.
      const c = document.createElement("canvas"); c.width = 512; c.height = 417;
      const ct = new THREE.CanvasTexture(c); ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 4;
      const ready = image(res.compose, { kind: "sprite" }).then((img) => {
        c.width = img.naturalWidth || 512; c.height = img.naturalHeight || 417;
        const g = c.getContext("2d")!; g.drawImage(img, 0, 0, c.width, c.height);
        drawUnitOver(g, res.over, c.width, c.height);
        applyTint(c, ramp, { kind: "sprite", invert: o.invert });
        (ct.userData as { aspect: number }).aspect = c.width / c.height;
        ct.needsUpdate = true; this.dirty = true; this.kick();
        return ct;
      });
      ct.userData = { id, aspect: 512 / 417, real: false, ready };
      t = ct;
    } else {
      const k = res.art === id && PLATE_METRES[id] ? TS / PLATE_METRES[id]! : 1;
      const repeat: [number, number] = [k, k];
      t = texture(res.art, ramp, o.seed === undefined ? { kind, invert: o.invert, repeat } : { kind, invert: o.invert, repeat, seed: o.seed, variant: o.grime === undefined ? {} : { grime: o.grime } });
      (t.userData as { ready: Promise<unknown> }).ready.then(() => { this.dirty = true; this.kick(); });
    }
    this.texCache.set(key, t);
    return t;
  }
  private mat(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.matCache.get(key);
    if (!m) { m = make(); this.matCache.set(key, m); }
    return m;
  }
  private surface(id: string, seed?: number, ramp?: Ramp): THREE.MeshLambertMaterial {
    const r = ramp ?? this.ramp();
    // Seeded variants differ by mirror, roll, soot and scratches; the grime patches are kept light, as at the scale of a
    // near wall they read as blocks of hatching rather than dirt.
    return this.mat(`s|${id}|${this.rampName(r)}|${seed ?? ""}`, () => new THREE.MeshLambertMaterial({ map: this.tex(id, { seed, ramp: r, grime: seed === undefined ? undefined : 0.12 }), side: THREE.FrontSide })) as THREE.MeshLambertMaterial;
  }
  /** Door frames and timbers: sawn timber with its grain, or riveted iron in the Hot End. */
  private frameMat(): THREE.Material {
    const Hn = this.model?.horizon ?? 1;
    return this.mat(`frame|${Hn}`, () => new THREE.MeshLambertMaterial({ map: this.tex(Hn === 3 ? "deep/iron" : "deep/grain", { ramp: Hn === 3 ? BASE[3] : ["#0b0f0a", "#2a2014", "#5e4a2e", "#a5834f", "#dcc79a"] }) }));
  }
  /** Timber standing up: the grain runs along the prop (a cylinder's V runs up it). */
  private woodUp(): THREE.Material {
    return this.mat("woodUp", () => {
      const src = drawPlate("grain"); const c = document.createElement("canvas"); c.width = src.height; c.height = src.width;
      const g = c.getContext("2d")!; g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0);
      applyTint(c, ["#0b0f0a", "#2a2014", "#5e4a2e", "#a5834f", "#dcc79a"], { kind: "texture" });
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 1);
      return new THREE.MeshLambertMaterial({ map: t });
    });
  }
  private wood(): THREE.Material { return this.mat("wood", () => new THREE.MeshLambertMaterial({ map: this.tex("deep/grain", { ramp: ["#0b0f0a", "#2a2014", "#5e4a2e", "#a5834f", "#dcc79a"] }) })); }
  /** A soft round dot for motes, embers and sparks. */
  private dot(): THREE.Texture {
    let t = this.plateCache.get("dot");
    if (!t) {
      const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d")!;
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32); t = new THREE.CanvasTexture(c); this.plateCache.set("dot", t);
    }
    return t;
  }
  private black(): THREE.Material { return this.mat("black", () => new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide })); }
  private shadowMat(): THREE.Material {
    return this.mat("shadow", () => {
      const t = new THREE.CanvasTexture(shadowCanvas());
      return new THREE.MeshBasicMaterial({ map: t, color: 0x000000, transparent: true, opacity: 0.9, depthWrite: false });
    });
  }

  /** A quad w by h, its UVs in texture repeats so every wall shares one material and keeps the plate's scale. */
  private quad(w: number, h: number, u0 = 0, v0 = 0): THREE.PlaneGeometry {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * w / TS, v0 + uv.getY(i) * h / TS);
    return g;
  }
  private add(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, parent: THREE.Object3D = this.level): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); parent.add(m); return m;
  }

  private lampPower(): number { return (this.model?.horizon ?? 1) === 4 ? 9 : 13; }
  private plates: Promise<unknown> | null = null;
  /** The deep and proof sets: loaded once, then every plate is built again from what they hold. */
  loadPlates(): Promise<unknown> {
    if (!this.plates) this.plates = loadSets(["deep", "deep-extra", "proof"]).then(() => {
      for (const t of this.texCache.values()) t.dispose();
      for (const m of this.matCache.values()) m.dispose();
      this.texCache.clear(); this.matCache.clear();
      if (this.model) this.setModel(this.model);
      this.platesReady = true;
    });
    return this.plates;
  }
  platesReady = false;

  // -------------------------------------------------------------------------------------------------------------------
  // Building the level as the cab knows it

  setModel(model: CrawlModel): void {
    const prevLevels = new Map(this.waterLevels);
    const prevHot = new Set(this.hotGlows.keys());
    const levelChanged = !this.model || this.model.level !== model.level || this.model.descent !== model.descent;
    this.model = model;
    this.dims = dimsFor(model.horizon);
    this.clearLevel();
    const Hn = model.horizon;
    this.lamp.color.setHex(LAMP_COLOUR[Hn]!); this.spill.color.setHex(LAMP_COLOUR[Hn]!);
    // The lamp's reach is the draw distance: lit to the far side of the last chamber it reaches, black beyond.
    // At the threshold of a face the lamp is on the face itself, whatever its reach.
    const reachM = Math.max((model.reach + 0.62) * S, model.pending && !model.pending.sent ? S * 1.35 : 0);
    this.lamp.distance = reachM + 2.2;
    this.lamp.intensity = this.lampPower();
    this.spill.distance = Math.min(6, reachM + 1);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = Hn === 4 ? Math.max(1.2, reachM - 2.4) : Math.max(2.0, reachM - 2.0); fog.far = Hn === 4 ? reachM + 1.8 : reachM + 2.8;
    this.fill.intensity = Hn === 4 ? 0.045 : 0.07;
    // The engraving is for the dark beyond the lamp, not for a near wall at the edge of the beam.
    this.hatch.uniforms.top.value = Hn === 4 ? 0.09 : 0.075;
    for (const c of model.cells) if (c.known !== "tell") this.buildCell(c);
    this.buildEffects();
    if (!levelChanged) {
      // Water that has changed since the last build rises or falls to its new level, over a second and a half.
      for (const w of this.waters) {
        const was = prevLevels.get(w.key); const now = w.face ? w.mesh.scale.y : w.mesh.position.y;
        if (was === undefined || Math.abs(was - now) < 0.01) continue;
        if (w.face) { w.mesh.scale.y = was; this.tween(1500, (t) => { w.mesh.scale.y = Math.max(0.001, was + (now - was) * easeInOut(t)); }); }
        else { w.mesh.position.y = was; this.tween(1500, (t) => { w.mesh.position.y = was + (now - was) * easeInOut(t); }); }
      }
      // Water that has gone: a sheet that sinks out of sight.
      for (const [key, was] of prevLevels) if (!this.waters.some((w) => w.key === key) && !key.includes("|") && was > 0.2) this.sinkingWater(key, was);
      // Hot plate that has come up glows in; hot plate that has gone cold fades out.
      for (const [id, g] of this.hotGlows) if (!prevHot.has(id)) { const mm = g.material as THREE.MeshBasicMaterial; const o = mm.opacity; g.userData.base = 0; this.tween(1100, (t) => { g.userData.base = easeInOut(t); mm.opacity = o * easeInOut(t); }); }
      for (const id of prevHot) if (!this.hotGlows.has(id)) this.coolingGlow(id);
    }
    this.dirty = true; this.kick();
  }
  private sinkingWater(key: string, was: number): void {
    const m = this.model!; const parts = /^g(\d+)-(\d+)$/.exec(key); if (!parts) return;
    const a = m.byId[Number(parts[1])], b = m.byId[Number(parts[2])]; if (!a || !b) return;
    const mid = this.centre(a).add(this.centre(b)).multiplyScalar(0.5);
    const along = a.y === b.y; const { Wd } = this.dims;
    const mesh = this.add(this.quad(along ? G : Wd, along ? Wd : G), this.waterMat(true), mid.x, was, mid.z, -Math.PI / 2, 0, this.fxGroup);
    mesh.renderOrder = 2;
    this.tween(1500, (t) => { mesh.position.y = was + (0.05 - was) * easeInOut(t); if (t >= 1) this.fxGroup.remove(mesh); });
  }
  private coolingGlow(id: number): void {
    const c = this.model?.byId[id]; if (!c) return;
    const o = this.centre(c);
    const mm = new THREE.MeshBasicMaterial({ color: HOT, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    const g = this.add(new THREE.PlaneGeometry(R, R), mm, o.x, 0.015, o.z, -Math.PI / 2, 0, this.fxGroup);
    this.tween(1100, (t) => { mm.opacity = 0.5 * (1 - easeInOut(t)); if (t >= 1) this.fxGroup.remove(g); });
  }

  private clearLevel(): void {
    const kill = (o: THREE.Object3D) => {
      for (const ch of [...o.children]) { kill(ch); o.remove(ch); }
      if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
    };
    kill(this.level); kill(this.fxGroup);
    this.billboards = []; this.things.clear(); this.units.clear(); this.hungPlates.clear(); this.plantWheels.clear(); this.cageGates.clear();
    this.waters = []; this.waterLevels.clear(); this.hotGlows.clear();
    this.embers = null; this.motes = null; this.drifts = [];
    for (const l of this.heatLights) l.intensity = 0;
  }

  private centre(c: { x: number; y: number }): THREE.Vector3 { return new THREE.Vector3(c.x * S, 0, c.y * S); }

  private buildCell(c: Cell): void {
    const m = this.model!; const Hn = m.horizon; const { H, Wd, Hd } = this.dims;
    const o = this.centre(c);
    const seed = c.id * 7 + m.level * 31;
    const wallMat = this.surface(wallId(Hn), c.id % 5);
    const floorMat = this.surface(floorId(Hn), c.id % 3);
    const roofMat = this.surface(roofId(Hn), c.id % 2);
    // Floor and roof.
    this.add(this.quad(R, R, c.x * R / TS, c.y * R / TS), floorMat, o.x, 0, o.z, -Math.PI / 2);
    this.add(this.quad(R, R, c.x * R / TS, c.y * R / TS), roofMat, o.x, H, o.z, Math.PI / 2);
    if (Hn === 3 && c.hot === "now") {
      // Hot plate: the floor glows red from under the dust, pulsing a little; a red light comes off it.
      const mm = new THREE.MeshBasicMaterial({ color: HOT, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
      const glow = this.add(new THREE.PlaneGeometry(R, R), mm, o.x, 0.012, o.z, -Math.PI / 2);
      glow.userData.base = 1;
      this.hotGlows.set(c.id, glow);
    } else if (Hn === 3 && c.hot === "turned") {
      // A plate that would be hot were the damper wheel turned: a dull red under the dust, much fainter than a hot one.
      const warm = this.mat("warm", () => new THREE.MeshBasicMaterial({ color: 0x7a1e08, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.add(new THREE.PlaneGeometry(R * 0.9, R * 0.9), warm, o.x, 0.012, o.z, -Math.PI / 2);
    }
    // The four sides.
    for (let k = 0 as Dir; k < 4; k = (k + 1) as Dir) {
      const side = c.sides[k]!;
      const nx = DX[k], nz = DY[k];
      const wx = o.x + nx * R / 2, wz = o.z + nz * R / 2;
      const ry = Math.atan2(-nx, -nz); // the wall faces into the chamber
      if (side === "wall") {
        if (c.cageSide === k) { this.buildCageRecess(c, k); continue; }
        const dead = c.deadEnd && c.next.every((n, i) => i === k || n < 0) && c.next[(k + 2) % 4]! >= 0;
        this.add(this.quad(R, H, (k % 2 ? c.y : c.x) * R / TS), dead ? this.surface("deep/dead-end", c.id % 3) : wallMat, wx, H / 2, wz, 0, ry);
        // Chalk on the rock: a dead end always has a mark on its blind wall, and now and then any wall has a tally.
        if (dead) this.chalk("cross", wx - nx * 0.02, 1.25, wz - nz * 0.02, ry, 0.9, 0.45);
        this.dressWall(c, k, wx, wz, ry, dead);
        if (Hn === 2) this.tideLine(wx - nx * 0.015, wz - nz * 0.015, ry, R);
      } else if (side === "dark") {
        this.add(new THREE.PlaneGeometry(R, H), this.black(), wx, H / 2, wz, 0, ry);
      } else {
        const jw = (R - Wd) / 2;
        // Jambs either side of the doorway, and the lintel over it.
        const px = -nz, pz = nx; // along the wall
        for (const sgn of [-1, 1]) this.add(this.quad(jw, H, sgn * 0.37), wallMat, wx + px * sgn * (Wd / 2 + jw / 2), H / 2, wz + pz * sgn * (Wd / 2 + jw / 2), 0, ry);
        this.add(this.quad(Wd, H - Hd, 0.1, Hd / TS), wallMat, wx, (H + Hd) / 2, wz, 0, ry);
        if (Hn === 2) for (const sgn of [-1, 1]) this.tideLine(wx - nx * 0.015 + px * sgn * (Wd / 2 + jw / 2), wz - nz * 0.015 + pz * sgn * (Wd / 2 + jw / 2), ry, jw);
        if (Hn !== 4) {
          // A dressed frame round the doorway, iron in the Hot End, timber elsewhere: where one chamber ends.
          const frame = this.frameMat();
          // The posts with their grain running up them, the head with its grain across.
          for (const sgn of [-1, 1]) this.add(slabGeo(0.16, Hd, 0.16, sgn * 0.3, true), frame, wx + px * sgn * (Wd / 2 + 0.06) - nx * 0.06, Hd / 2, wz + pz * sgn * (Wd / 2 + 0.06) - nz * 0.06);
          this.add(slabGeo(k % 2 ? 0.22 : Wd + 0.44, 0.22, k % 2 ? Wd + 0.44 : 0.22), frame, wx - nx * 0.06, Hd + 0.09, wz - nz * 0.06);
        }
        const nb = c.next[k]!; const other = nb >= 0 ? m.byId[nb] : undefined;
        const drawn = !!other && other.known !== "tell";
        if (!drawn || c.id < nb) this.buildGallery(c, k, c.roads[k] ?? "dry", other);
      }
    }
    if (Hn === 4) this.buildTimbers(c);
    // A chamber reached only by roads under water (a sump store in a low gallery) stands in the same deep water.
    const roads = c.roads.filter((r) => r !== null);
    const drowned = roads.length > 0 && roads.every((r) => r === "flooded");
    if (Hn === 2) this.addWater(`room${c.id}`, o.x, o.z, R, R, drowned ? Hd * 0.5 : this.standingWater(), drowned);
    this.buildThings(c, o, seed);
  }
  /** Something on a bare wall for the eye: a cable on its hooks, a pipe along the foot, a chalk tally, or nothing. */
  private dressWall(c: Cell, k: Dir, wx: number, wz: number, ry: number, dead: boolean): void {
    const Hn = this.model!.horizon; const { H } = this.dims;
    const nx = DX[k], nz = DY[k]; const ax = -nz, az = nx; // along the wall
    const r = mulberry32((c.id * 131 + k * 17 + this.model!.level * 7) >>> 0)();
    const iron = this.mat("ironp", () => new THREE.MeshLambertMaterial({ map: this.tex("deep/iron", { ramp: BASE[3] }) }));
    if (r < 0.3 && Hn !== 4) {
      // A cable run on hooks under the roof.
      const cab = this.mat("cable", () => new THREE.MeshLambertMaterial({ color: 0x1a1a14 }));
      const y = H - 0.5; const off = 0.1;
      const m = this.add(new THREE.CylinderGeometry(0.03, 0.03, R, 6), cab, wx - nx * off, y, wz - nz * off); m.rotation.set(k % 2 ? Math.PI / 2 : 0, 0, k % 2 ? 0 : Math.PI / 2);
      const m2 = this.add(new THREE.CylinderGeometry(0.022, 0.022, R, 6), cab, wx - nx * off, y - 0.09, wz - nz * off); m2.rotation.copy(m.rotation);
      for (const t of [-1, 0, 1]) this.add(new THREE.BoxGeometry(k % 2 ? 0.16 : 0.03, 0.2, k % 2 ? 0.03 : 0.16), iron, wx - nx * 0.06 + ax * t * 1.1, y - 0.02, wz - nz * 0.06 + az * t * 1.1);
    } else if (r < 0.52) {
      // A pipe along the foot of the wall on saddles, with a flange or two.
      const y = 0.32; const off = 0.14;
      const m = this.add(new THREE.CylinderGeometry(0.075, 0.075, R, 10), iron, wx - nx * off, y, wz - nz * off); m.rotation.set(k % 2 ? Math.PI / 2 : 0, 0, k % 2 ? 0 : Math.PI / 2);
      for (const t of [-0.8, 0.6]) { const f = this.add(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 10), iron, wx - nx * off + ax * t, y, wz - nz * off + az * t); f.rotation.copy(m.rotation); }
      for (const t of [-1.2, 0, 1.2]) this.add(new THREE.BoxGeometry(k % 2 ? 0.08 : 0.2, y - 0.05, k % 2 ? 0.2 : 0.08), iron, wx - nx * off + ax * t, (y - 0.05) / 2, wz - nz * off + az * t);
    } else if (r < 0.72 && !dead) {
      this.chalk("tally", wx - nx * 0.02 + ax * (r < 0.62 ? 0.6 : -0.5), 1.05, wz - nz * 0.02 + az * (r < 0.62 ? 0.6 : -0.5), ry, 0.6, 0.3);
    }
  }
  /** The Wet Levels' standing water: higher with the tide in, drawn down when the sluice is worked. */
  private standingWater(): number { const m = this.model!; return m.tideLow ? 0.05 : m.sluice ? 0.06 : 0.3; }
  private tideLine(x: number, z: number, ry: number, w: number): void {
    // The high-water mark: a dark band of stain on the wall a hand above the water.
    const mat = this.mat("tide", () => new THREE.MeshBasicMaterial({ color: 0x06100c, transparent: true, opacity: 0.45, depthWrite: false }));
    const m = this.add(new THREE.PlaneGeometry(w, 0.16), mat, x, 0.66, z, 0, ry); m.renderOrder = 1;
    const m2 = this.add(new THREE.PlaneGeometry(w, 0.04), mat, x, 0.78, z, 0, ry); m2.renderOrder = 1;
  }
  private chalk(kind: "arrow" | "scores" | "cross" | "tally", x: number, y: number, z: number, ry: number, w: number, h: number): void {
    const key = `chalk|${kind}`;
    let t = this.plateCache.get(key);
    if (!t) { t = chalkTexture(kind); this.plateCache.set(key, t); }
    const mat = this.mat(`chalkm|${kind}`, () => new THREE.MeshLambertMaterial({ map: t!, transparent: true, depthWrite: false, emissive: new THREE.Color(0x30362f), emissiveMap: t! }));
    const mesh = this.add(new THREE.PlaneGeometry(w, h), mat, x, y, z, 0, ry);
    mesh.renderOrder = 3;
  }

  /** The short gallery from chamber `c` through side `k`, and what is known of where it leads. */
  private buildGallery(c: Cell, k: Dir, road: string, other: Cell | undefined): void {
    const m = this.model!; const Hn = m.horizon; const { Wd, Hd } = this.dims;
    const nx = DX[k], nz = DY[k];
    const o = this.centre(c);
    const mid = new THREE.Vector3(o.x + nx * (R / 2 + G / 2), 0, o.z + nz * (R / 2 + G / 2));
    const along = k % 2 === 1; // east-west gallery
    const wallMat = this.surface(wallId(Hn), (c.id + k) % 5);
    const floorMat = this.surface(floorId(Hn), c.id % 3);
    const roofMat = this.surface(roofId(Hn), 0);
    const gw = along ? G : Wd, gd = along ? Wd : G;
    this.add(this.quad(gw, gd), floorMat, mid.x, 0, mid.z, -Math.PI / 2);
    this.add(this.quad(gw, gd), roofMat, mid.x, Hd, mid.z, Math.PI / 2);
    for (const sgn of [-1, 1]) {
      const sx = along ? 0 : sgn * Wd / 2, sz = along ? sgn * Wd / 2 : 0;
      this.add(this.quad(G, Hd), wallMat, mid.x + sx, Hd / 2, mid.z + sz, 0, along ? (sgn < 0 ? 0 : Math.PI) : (sgn < 0 ? Math.PI / 2 : -Math.PI / 2));
    }
    if (Hn === 4) {
      // A set of timber at each end of the gallery: two props and a crown bar.
      const wood = this.wood();
      for (const e of [-0.42, 0.42]) {
        const cx = mid.x + nx * e * G, cz = mid.z + nz * e * G;
        for (const sgn of [-1, 1]) {
          const px = along ? 0 : sgn * (Wd / 2 - 0.1), pz = along ? sgn * (Wd / 2 - 0.1) : 0;
          const p = this.add(new THREE.CylinderGeometry(0.08, 0.095, Hd, 7), this.woodUp(), cx + px, Hd / 2, cz + pz);
          p.userData.timber = true; p.userData.out = new THREE.Vector3(px, 0, pz).normalize();
        }
        const bar = this.add(slabGeo(along ? 0.2 : Wd, 0.2, along ? Wd : 0.2), wood, cx, Hd - 0.1, cz);
        bar.userData.timber = true; bar.userData.bar = true;
      }
    }
    const key = `g${Math.min(c.id, c.next[k]!)}-${Math.max(c.id, c.next[k]!)}`;
    if (road === "flooded") {
      this.addWater(key, mid.x, mid.z, gw, gd, Hd * 0.5, true);
      // The water seen side-on at each mouth of the gallery: it stands in the road like a wall of dark glass.
      const face = this.mat("waterface", () => new THREE.MeshLambertMaterial({ color: 0x0d3242, transparent: true, opacity: 0.72, depthWrite: false, emissive: new THREE.Color(0x0a2c3a), side: THREE.DoubleSide }));
      for (const e of [-1, 1]) {
        const end = e < 0 ? c : other;
        if (end && end.known !== "tell" && end.roads.filter((r) => r !== null).every((r) => r === "flooded")) continue;
        const geo = new THREE.PlaneGeometry(Wd, Hd * 0.5); geo.translate(0, Hd * 0.25, 0);
        const f = this.add(geo, face, mid.x + nx * e * G / 2, 0, mid.z + nz * e * G / 2, 0, Math.atan2(-nx, -nz));
        f.renderOrder = 1;
        const fk = `${key}|face${e}`; this.waters.push({ mesh: f, key: fk, face: true }); this.waterLevels.set(fk, 1);
      }
    }
    else if (road === "low") this.addWater(key, mid.x, mid.z, gw, gd, 0.07);
    else if (Hn === 2) this.addWater(key, mid.x, mid.z, gw, gd, this.standingWater());
    if (Hn === 2 && road !== "flooded") {
      // A face of water that is not there: kept at no height so a road that floods can be seen rising.
      for (const e of [-1, 1]) { const fk = `${key}|face${e}`; this.waterLevels.set(fk, 0.001); }
    }
    if (road === "fallen") {
      // The roof is down: a heap of slabs and broken timber fills the gallery.
      this.heap(mid.x, mid.z, along ? G * 0.9 : Wd * 0.9, along ? Wd * 0.9 : G * 0.9, Hd * 0.8, c.id * 31 + k);
      this.add(new THREE.PlaneGeometry(Wd, Hd), this.black(), mid.x + nx * G * 0.45, Hd / 2, mid.z + nz * G * 0.45, 0, Math.atan2(-nx, -nz));
    }
    if (!other || other.known === "tell") {
      // Where the lamp has not been: darkness at the far end, and what the doorway gives away.
      const end = new THREE.Vector3(o.x + nx * (R / 2 + G), 0, o.z + nz * (R / 2 + G));
      this.add(new THREE.PlaneGeometry(Wd + 0.4, Hd + 0.2), this.black(), end.x, Hd / 2, end.z, 0, Math.atan2(-nx, -nz));
      if (other?.tell) this.addTell(other.tell, mid, k);
    }
  }

  private waterMat(deep: boolean): THREE.Material {
    return this.mat(`water|${deep}`, () => {
      // Dark water with its ripple lines catching the lamp: the lines glow faintly, so it reads as water in the dark.
      const t = this.tex("deep/water", { ramp: "wet" }); const glint = this.tex("deep/water", { ramp: "wet", invert: true });
      return new THREE.MeshLambertMaterial({ map: t, transparent: true, opacity: deep ? 0.95 : 0.86, color: deep ? 0x3d6f86 : 0x2c5568, depthWrite: false, emissive: new THREE.Color(0x8fd0ee), emissiveMap: glint, emissiveIntensity: deep ? 0.42 : 0.5 });
    });
  }
  private addWater(key: string, x: number, z: number, w: number, d: number, y: number, deep = false): void {
    const mesh = this.add(this.quad(w, d), this.waterMat(deep), x, y, z, -Math.PI / 2);
    mesh.renderOrder = 2;
    this.waters.push({ mesh, key }); this.waterLevels.set(key, y);
    // Where the water meets the rock: a thin line of light round its edge, so its height reads, and is seen to move.
    const line = this.mat("waterline", () => new THREE.MeshBasicMaterial({ color: 0x9fd4ea, transparent: true, opacity: 0.6, depthWrite: false }));
    const edges: [number, number, number, number][] = [[x, z - d / 2 + 0.01, w, 0], [x, z + d / 2 - 0.01, w, Math.PI], [x - w / 2 + 0.01, z, d, Math.PI / 2], [x + w / 2 - 0.01, z, d, -Math.PI / 2]];
    edges.forEach(([ex, ez, len, ry], i) => {
      const e = this.add(new THREE.PlaneGeometry(len, 0.028), line, ex, y + 0.012, ez, 0, ry); e.renderOrder = 3;
      const ek = `${key}|edge${i}`; this.waters.push({ mesh: e, key: ek }); this.waterLevels.set(ek, y + 0.012);
    });
  }

  /** The Old Workings: sets of timber across the road, as a mine roadway is timbered: two props and a crown bar over. */
  private buildTimbers(c: Cell): void {
    const { H } = this.dims; const o = this.centre(c);
    const wood = this.wood();
    const ew = c.sides[1] === "open" || c.sides[3] === "open" || !(c.sides[0] === "open" || c.sides[2] === "open");
    const e = R / 2 - 0.22;
    for (const at of [-1.22, 1.22]) {
      for (const sgn of [-1, 1]) {
        const p = this.add(new THREE.CylinderGeometry(0.085, 0.1, H - 0.2, 7), this.woodUp(), o.x + (ew ? at : sgn * e), (H - 0.2) / 2, o.z + (ew ? sgn * e : at));
        p.rotation.set(ew ? sgn * 0.04 : 0, 0, ew ? 0 : sgn * 0.04);
        p.userData.timber = true; p.userData.out = new THREE.Vector3(ew ? 0 : sgn, 0, ew ? sgn : 0);
      }
      const bar = this.add(slabGeo(ew ? 0.2 : R, 0.2, ew ? R : 0.2), wood, o.x + (ew ? at : 0), H - 0.1, o.z + (ew ? 0 : at));
      bar.userData.timber = true; bar.userData.bar = true;
    }
  }

  private addTell(tell: string, mid: THREE.Vector3, k: Dir): void {
    const { Wd, Hd } = this.dims; const nx = DX[k], nz = DY[k];
    const side = new THREE.Vector3(-nz, 0, nx); // the right-hand wall of the gallery, looking down it
    const ry = Math.atan2(nz, -nx);
    const onWall = (kind: "arrow" | "scores", y: number, w: number, h: number) => { const p = mid.clone().addScaledVector(side, Wd / 2 - 0.02); this.chalk(kind, p.x, y, p.z, ry, w, h); };
    if (/chalk arrow/.test(tell)) onWall("arrow", 1.3, 0.8, 0.4);
    if (/score marks|scratches/.test(tell)) onWall("scores", 0.9, 0.9, 0.5);
    if (/plate on the lintel/.test(tell)) this.hangPlate("?", "stray", new THREE.Vector3(mid.x + nx * (G / 2 - 0.08), 0, mid.z + nz * (G / 2 - 0.08)), k, false);
    if (/warm/.test(tell) || /lit hatch/.test(tell) || /hum in the floor/.test(tell)) {
      const col = /warm/.test(tell) ? HOT : /lit hatch/.test(tell) ? 0xf0b63a : 0x6fb6d9;
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(Wd, Hd), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: /warm/.test(tell) ? 0.22 : 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.position.set(mid.x + nx * G * 0.49, Hd / 2, mid.z + nz * G * 0.49); glow.rotation.y = Math.atan2(-nx, -nz);
      this.level.add(glow);
      if (/warm/.test(tell)) {
        // Heat through a doorway: a low red on the floor of the gallery, brightest at the far end.
        const fl = new THREE.Mesh(new THREE.PlaneGeometry(k % 2 ? G : Wd, k % 2 ? Wd : G), new THREE.MeshBasicMaterial({ color: HOT, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
        fl.position.set(mid.x, 0.012, mid.z); fl.rotation.x = -Math.PI / 2; this.level.add(fl);
      }
    }
    if (/dust|draught|cold air/.test(tell)) {
      // Something moving in the doorway's air: dust hanging, a draught blowing toward the cab, cold air like breath.
      const N = 70; const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { pos[i * 3] = ((i * 7919) % 97) / 97 - 0.5; pos[i * 3 + 1] = ((i * 104729) % 89) / 89; pos[i * 3 + 2] = ((i * 1299709) % 83) / 83 - 0.5; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const col = /cold/.test(tell) ? 0xcfeaf3 : /draught/.test(tell) ? 0xd8d2b8 : 0xe9d6a0;
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: col, size: /dust/.test(tell) ? 0.03 : 0.022, map: this.dot(), transparent: true, opacity: 0.75, depthWrite: false, fog: false }));
      pts.position.set(mid.x, 0.15, mid.z); pts.scale.set(k % 2 ? G * 1.3 : Wd * 0.9, Hd * 0.85, k % 2 ? Wd * 0.9 : G * 1.3);
      this.fxGroup.add(pts);
      this.drifts.push({ pts, dx: /draught|cold/.test(tell) ? -DX[k] : 0, dz: /draught|cold/.test(tell) ? -DY[k] : 0, fall: /dust/.test(tell) });
    }
    if (/boot polish|counter bell/.test(tell)) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(Wd * 0.8, Hd * 0.9), new THREE.MeshBasicMaterial({ color: 0xf0b63a, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.position.set(mid.x + DX[k] * G * 0.49, Hd * 0.45, mid.z + DY[k] * G * 0.49); glow.rotation.y = Math.atan2(-DX[k], -DY[k]); this.level.add(glow);
    }
    if (/damp/.test(tell)) this.addWater(`tell${mid.x},${mid.z}`, mid.x, mid.z, k % 2 ? G : Wd, k % 2 ? Wd : G, 0.03);
    if (/cable hum/.test(tell)) {
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, G + 0.4, 6), this.mat("cable", () => new THREE.MeshLambertMaterial({ color: 0x1a1a14 })));
      const p = mid.clone().addScaledVector(side, Wd / 2 - 0.06);
      cab.position.set(p.x, Hd - 0.3, p.z); cab.rotation.set(k % 2 ? 0 : Math.PI / 2, 0, k % 2 ? Math.PI / 2 : 0); this.level.add(cab);
    }
  }

  private plate(text: string, tone: "plain" | "named" | "stray"): THREE.Texture {
    const key = `plate|${text}|${tone}`;
    let t = this.plateCache.get(key);
    if (!t) { t = plateTexture(text, tone); this.plateCache.set(key, t); }
    return t;
  }
  /** A class plate hung on two short chains from the lintel of a doorway, facing the road `k` comes in by. */
  private hangPlate(text: string, tone: "plain" | "named" | "stray", at: THREE.Vector3, k: Dir, faint: boolean): THREE.Object3D {
    const { Hd } = this.dims;
    const grp = new THREE.Group(); grp.position.set(at.x, Hd, at.z); grp.rotation.y = Math.atan2(-DX[k], -DY[k]);
    const mat = new THREE.MeshLambertMaterial({ map: this.plate(text, tone), emissive: new THREE.Color(0xffffff), emissiveMap: this.plate(text, tone), emissiveIntensity: faint ? 0.12 : 0.28, side: THREE.FrontSide });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.29), mat); p.position.set(0, -0.3, 0); grp.add(p);
    // Its back is plain iron, seen from inside the face.
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.29), this.mat("plateback", () => new THREE.MeshLambertMaterial({ color: 0x2a2a24 })));
    backing.position.set(0, -0.3, -0.005); backing.rotation.y = Math.PI; grp.add(backing);
    const chain = this.mat("chain", () => new THREE.MeshBasicMaterial({ color: 0x0a0d0a }));
    for (const sx of [-0.16, 0.16]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.16, 0.012), chain); c.position.set(sx, -0.08, 0); grp.add(c); }
    this.level.add(grp);
    return grp;
  }

  /** A lit standee of a plate, standing on the floor, `h` metres tall, turning to face the cab, with its shadow under it. */
  private standee(id: string, h: number, x: number, z: number, opts: { seed?: number; billboard?: boolean; dark?: number; shadow?: boolean; maxW?: number } = {}): THREE.Mesh {
    const key = `st|${id}|${this.rampName(this.ramp())}|${opts.seed ?? ""}|${opts.dark ?? ""}`;
    const mat = this.mat(key, () => {
      const t = this.tex(id, { seed: opts.seed, grime: opts.seed === undefined ? undefined : 0.25, kind: "sprite" });
      const mm = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, transparent: false });
      if (opts.dark) mm.color.setScalar(opts.dark);
      return mm;
    }) as THREE.MeshLambertMaterial;
    const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0);
    const mesh = new THREE.Mesh(geo, mat);
    let shadow: THREE.Mesh | null = null;
    if (opts.shadow !== false) { shadow = this.add(new THREE.PlaneGeometry(1, 1), this.shadowMat(), x, 0.008, z, -Math.PI / 2); shadow.renderOrder = 1; }
    const fit = () => {
      const a = (mat.map?.userData as { aspect?: number })?.aspect ?? 1; const w = Math.min(h * a, opts.maxW ?? 1.6);
      mesh.scale.set(w, w / a, 1);
      shadow?.scale.set(w * 1.15, Math.min(0.7, w * 0.5), 1);
      this.dirty = true;
    };
    fit(); (mat.map?.userData as { ready?: Promise<unknown> })?.ready?.then(fit);
    mesh.position.set(x, 0, z);
    if (opts.billboard !== false) this.billboards.push(mesh);
    this.level.add(mesh);
    if (shadow) mesh.userData.shadow = shadow;
    return mesh;
  }
  /** A plate laid flat on a wall (a door, racking, pipes): `w` wide at most, `h` tall, bottom at `y0`. */
  private onWall(id: string, h: number, at: THREE.Vector3, k: Dir, off = 0.04, y0 = 0): THREE.Mesh {
    const key = `wl|${id}|${this.rampName(this.ramp())}`;
    const mat = this.mat(key, () => new THREE.MeshLambertMaterial({ map: this.tex(id, { kind: "sprite" }), alphaTest: 0.5, side: THREE.FrontSide })) as THREE.MeshLambertMaterial;
    const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0);
    const mesh = new THREE.Mesh(geo, mat);
    const fit = () => { const a = (mat.map?.userData as { aspect?: number })?.aspect ?? 1; const w = Math.min(h * a, R - 0.5); mesh.scale.set(w, w / a, 1); this.dirty = true; };
    fit(); (mat.map?.userData as { ready?: Promise<unknown> })?.ready?.then(fit);
    mesh.position.set(at.x - DX[k] * off, y0, at.z - DY[k] * off);
    mesh.rotation.y = Math.atan2(-DX[k], -DY[k]);
    this.level.add(mesh);
    return mesh;
  }

  /**
   * Where a chamber's thing stands: against the wall facing the way a cab comes in if that wall is rock, else against
   * a side wall in the far half, else in the far corner. Never in the middle of the floor, never near the eye.
   */
  private spotFor(c: Cell, o: THREE.Vector3, avoid: number[] = []): { p: THREE.Vector3; wall: Dir | -1; along: THREE.Vector3 } {
    const back = about(c.entry);
    const rock = (k: Dir) => c.sides[k] !== "open" && c.next[k]! < 0 && !avoid.includes(k) && c.cageSide !== k;
    const v = (k: Dir) => new THREE.Vector3(DX[k], 0, DY[k]);
    if (rock(back)) return { p: o.clone().addScaledVector(v(back), R / 2 - 0.42), wall: back, along: v(right(back)) };
    for (const s of [right(back), left(back)] as Dir[]) if (rock(s)) return { p: o.clone().addScaledVector(v(s), R / 2 - 0.42).addScaledVector(v(back), 0.55), wall: s, along: v(back) };
    if (rock(c.entry)) return { p: o.clone().addScaledVector(v(c.entry), R / 2 - 0.42).addScaledVector(v(right(back)), 0.8), wall: c.entry, along: v(right(back)) };
    return { p: o.clone().addScaledVector(v(back), R / 2 - 0.5).addScaledVector(v(right(back)), R / 2 - 0.5), wall: -1, along: v(right(back)) };
  }

  private buildThings(c: Cell, o: THREE.Vector3, seed: number): void {
    const m = this.model!; const Hn = m.horizon;
    const t = thingFor(c, m.level, Hn, seed);
    const list: THREE.Object3D[] = [];
    const FLAT = /door|gate$|shutter|magazine|racking|pipes/;
    if (t && c.kind !== "foot") {
      const sp = this.spotFor(c, o);
      const darkness = c.kind === "cache" && c.spent ? 0.45 : undefined;
      if (c.kind === "shaft") list.push(...this.shaftMouth(sp.p, sp.wall));
      else if (FLAT.test(t.id) && sp.wall >= 0) {
        // A door, a gate, racking or pipes are of the wall itself.
        const sw = sp.wall as Dir;
        const wallAt = o.clone().addScaledVector(new THREE.Vector3(DX[sw], 0, DY[sw]), R / 2);
        const at = sp.wall === about(c.entry) ? wallAt : wallAt.addScaledVector(new THREE.Vector3(DX[about(c.entry)], 0, DY[about(c.entry)]), 0.3);
        const hh = /racking/.test(t.id) ? 1.6 : /pipes/.test(t.id) ? 1.3 : /gate$/.test(t.id) ? 1.8 : 1.75;
        list.push(this.onWall(t.id, hh, at, sp.wall as Dir, /racking/.test(t.id) ? 0.3 : 0.04, /pipes/.test(t.id) ? 0.5 : 0));
      } else {
        list.push(this.standee(t.id, Math.min(1.35, t.height), sp.p.x, sp.p.z, { seed: c.kind === "passage" ? seed % 4 : undefined, dark: darkness }));
      }
      if (c.kind === "cache" && c.locked) {
        const lock = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.plate("LOCK", "named"), depthWrite: false }));
        lock.scale.set(0.4, 0.25, 1); lock.position.set(sp.p.x, Math.min(1.35, t.height) + 0.2, sp.p.z); this.level.add(lock);
      }
    }
    // The horizon's plant (sluice or damper): its handwheel on the jamb beside the doorway ahead as the cab arrives.
    if (c.plant) this.buildPlantWheel(c, o);
    this.things.set(c.id, list);
    // Machines at a face: a little beyond the middle of the chamber, facing the road the cab will come by. Two or more
    // stand a little apart and staggered, every other one half a pace back, so a wide machine overlaps its mate from
    // behind rather than through it, and none is wider than its share of the chamber.
    if (c.units.length && c.done === 0) {
      const ms: THREE.Object3D[] = [];
      const n = c.units.length; const fwd = new THREE.Vector3(DX[about(c.entry)], 0, DY[about(c.entry)]); const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
      c.units.forEach((u, i) => {
        const off = n > 1 ? (i - (n - 1) / 2) * Math.min(1.25, 2.6 / n) : 0;
        const behind = n > 1 ? (i % 2) * 0.45 : 0;
        const hgt = c.role === "boss" ? 1.6 : 1.15;
        const known = u.grade !== "?";
        const p = o.clone().addScaledVector(fwd, 0.2 + behind).addScaledVector(side, off);
        const mesh = this.standee(known ? unitId(u, c.role) : "deep/unit-stray", hgt, p.x, p.z, { dark: known ? undefined : 0.35, maxW: n > 1 ? Math.min(1.45, 2.9 / n) : 1.6 });
        mesh.userData.unit = true;
        ms.push(mesh);
      });
      this.units.set(c.id, ms);
      // The class plate, on the lintel of every doorway into the face that the chart shows a road through.
      const tone = c.role === "stray" || c.role === "woken" ? "stray" : c.role === "boss" || c.role === "official" ? "named" : "plain";
      const plates: THREE.Object3D[] = [];
      for (let k = 0 as Dir; k < 4; k = (k + 1) as Dir) {
        if (c.sides[k] !== "open") continue;
        const at = o.clone().addScaledVector(new THREE.Vector3(DX[k], 0, DY[k]), R / 2 + 0.1);
        plates.push(this.hangPlate(c.plate || "?", tone, at, about(k), c.known === "charted" && !c.pending));
      }
      this.hungPlates.set(c.id, plates);
    } else if (c.done === 1 && c.role) {
      // Beaten: the wreck lies where it fell.
      const u = c.units[0]; const id = u ? unitId(u, c.role) : "deep/unit-saw";
      const sp = this.spotFor(c, o);
      const w = this.standee(id, 0.9, sp.p.x, sp.p.z, { dark: 0.4, billboard: false });
      w.rotation.set(-1.35, seed % 3, 0); w.position.y = 0.06;
    } else if (c.done === 2 && Hn === 4 && c.roads.includes("fallen")) {
      // Under the fall: the heap where the machines stood.
      const f = this.fallSpot(c);
      this.heap(f.x, f.z, 1.3, 1.0, 0.8, c.id * 17);
    }
  }
  /** Where the roof came down in a face whose props were knocked out: over where the machines stood. */
  fallSpot(c: Cell): THREE.Vector3 {
    const k = c.roads.indexOf("fallen"); const o = this.centre(c);
    const ahead = (k >= 0 ? about(k as Dir) : about(c.entry)) as Dir;
    const p = o.addScaledVector(new THREE.Vector3(DX[ahead], 0, DY[ahead]), 0.85);
    // Off to the side of the road on through, so the way on is not seen blocked: toward rock where there is rock.
    if (c.sides[ahead] === "open") { const sd = ([left(ahead), right(ahead)] as Dir[]).find((d) => c.sides[d] !== "open") ?? left(ahead); p.addScaledVector(new THREE.Vector3(DX[sd], 0, DY[sd]), 0.62); }
    return p;
  }

  /** The slabs of a fall, laid as they come to rest: deterministic, so the fall drawn and the heap built agree. */
  private heapSlabs(x: number, z: number, w: number, d: number, top: number, seed: number): { geo: [number, number, number]; p: THREE.Vector3; r: THREE.Euler; wood: boolean }[] {
    const rnd = mulberry32(seed * 2654435761 >>> 0); const out: { geo: [number, number, number]; p: THREE.Vector3; r: THREE.Euler; wood: boolean }[] = [];
    for (let i = 0; i < 13; i++) {
      const sw = 0.35 + rnd() * 0.45, sh = 0.1 + rnd() * 0.14, sd = 0.3 + rnd() * 0.35;
      const fx = (rnd() - 0.5) * w * 0.85, fz = (rnd() - 0.5) * d * 0.85;
      const rr = 1 - Math.min(1, Math.hypot(fx / (w / 2), fz / (d / 2)));
      out.push({ geo: [sw, sh, sd], p: new THREE.Vector3(x + fx, sh / 2 + rr * top * 0.75 * rnd() + (i % 3) * 0.04, z + fz), r: new THREE.Euler((rnd() - 0.5) * 0.9, rnd() * 3, (rnd() - 0.5) * 0.9), wood: false });
    }
    for (let i = 0; i < 3; i++) {
      out.push({ geo: [0.14, 0.14, 0.9 + rnd() * 0.5], p: new THREE.Vector3(x + (rnd() - 0.5) * w * 0.6, 0.25 + rnd() * top * 0.5, z + (rnd() - 0.5) * d * 0.6), r: new THREE.Euler((rnd() - 0.5) * 1.2, rnd() * 3, (rnd() - 0.5) * 0.6), wood: true });
    }
    return out;
  }
  private heap(x: number, z: number, w: number, d: number, top: number, seed: number, parent: THREE.Object3D = this.level): THREE.Mesh[] {
    const rock = this.surface(wallId(this.model?.horizon ?? 4), 2);
    return this.heapSlabs(x, z, w, d, top, seed).map((s) => { const b = this.add(slabGeo(...s.geo), s.wood ? this.wood() : rock, s.p.x, s.p.y, s.p.z, 0, 0, parent); b.rotation.copy(s.r); return b; });
  }

  /** A staple shaft down: a square hole in the floor with a timber collar and the top of a ladder. */
  private shaftMouth(p: THREE.Vector3, wall: Dir | -1): THREE.Object3D[] {
    const out: THREE.Object3D[] = []; const wood = this.wood(); const s = 1.05;
    const at = wall >= 0 ? p.clone().addScaledVector(new THREE.Vector3(DX[wall as Dir], 0, DY[wall as Dir]), -0.15) : p;
    const hole = this.add(new THREE.PlaneGeometry(s, s), this.black(), at.x, 0.01, at.z, -Math.PI / 2); out.push(hole);
    for (const [dx, dz, w, d] of [[0, -s / 2, s + 0.24, 0.12], [0, s / 2, s + 0.24, 0.12], [-s / 2, 0, 0.12, s], [s / 2, 0, 0.12, s]] as const) out.push(this.add(slabGeo(w, 0.1, d), wood, at.x + dx, 0.05, at.z + dz));
    for (const sx of [-0.2, 0.2]) { const r = this.add(slabGeo(0.06, 1.3, 0.06), wood, at.x + sx, 0.35 - 0.3, at.z); r.rotation.x = 0.12; out.push(r); }
    for (let y = -0.4; y <= 0.6; y += 0.25) out.push(this.add(slabGeo(0.46, 0.04, 0.04), wood, at.x, y, at.z + 0.02));
    return out;
  }

  /** The cage at the shaft foot, standing in a recess cut back behind the line of the wall, its gate drawn. */
  private buildCageRecess(c: Cell, k: Dir): void {
    const { H } = this.dims; const o = this.centre(c);
    const nx = DX[k], nz = DY[k]; const px = -nz, pz = nx; const ry = Math.atan2(-nx, -nz);
    const wallMat = this.surface(wallId(this.model!.horizon), c.id % 5);
    const ow = 1.7, oh = 2.0, depth = 1.2; const jw = (R - ow) / 2;
    const wx = o.x + nx * R / 2, wz = o.z + nz * R / 2;
    for (const sgn of [-1, 1]) this.add(this.quad(jw, H, sgn * 0.3), wallMat, wx + px * sgn * (ow / 2 + jw / 2), H / 2, wz + pz * sgn * (ow / 2 + jw / 2), 0, ry);
    this.add(this.quad(ow, H - oh, 0.2, oh / TS), wallMat, wx, (H + oh) / 2, wz, 0, ry);
    // The recess: the shaft's own lining, going up out of sight, and a floor of steel plate.
    const cx = wx + nx * depth / 2, cz = wz + nz * depth / 2;
    const lining = this.surface(wallId(this.model!.horizon), 4);
    const tall = H + 4.5;
    for (const sgn of [-1, 1]) this.add(this.quad(depth, tall), lining, cx + px * sgn * ow / 2, tall / 2, cz + pz * sgn * ow / 2, 0, Math.atan2(-px * sgn, -pz * sgn));
    this.add(this.quad(ow, tall), lining, wx + nx * depth, tall / 2, wz + nz * depth, 0, ry);
    this.add(this.quad(ow, depth), this.frameMat(), cx, 0.005, cz, -Math.PI / 2, ry);
    // The shaft's front lining above the landing's mouth, seen from inside the cage as it comes down, with buntons
    // across it every so often: what slides up past the gate on the way down.
    this.add(this.quad(ow, tall - oh), lining, wx + nx * 0.01, oh + (tall - oh) / 2, wz + nz * 0.01, 0, ry + Math.PI);
    const beam = this.frameMat();
    for (let y = oh + 0.55; y < tall; y += 0.9) this.add(slabGeo(k % 2 ? 0.16 : ow, 0.14, k % 2 ? ow : 0.16), beam, wx + nx * 0.1, y, wz + nz * 0.1);
    for (let y = 0.6; y < tall; y += 1.1) this.add(slabGeo(k % 2 ? 0.14 : ow, 0.14, k % 2 ? ow : 0.14), beam, wx + nx * (depth - 0.12), y, wz + nz * (depth - 0.12));
    // The cage: its rope, its crosshead over the gate, and the gate drawn across.
    const rope = this.mat("rope", () => new THREE.MeshLambertMaterial({ color: 0x1b1d18 }));
    this.add(new THREE.CylinderGeometry(0.025, 0.025, tall - oh, 6), rope, cx, oh + (tall - oh) / 2, cz);
    this.add(slabGeo(k % 2 ? 0.16 : ow - 0.1, 0.14, k % 2 ? ow - 0.1 : 0.16), beam, wx + nx * 0.14, oh - 0.07, wz + nz * 0.14);
    const gate = this.onWall("deep/foot-cage", 1.78, new THREE.Vector3(wx + nx * 0.16, 0, wz + nz * 0.16), k, 0, 0.02);
    gate.material = this.mat(`cagegate|${this.rampName(this.ramp())}`, () => new THREE.MeshLambertMaterial({ map: this.tex("deep/foot-cage", { kind: "sprite" }), alphaTest: 0.55, side: THREE.DoubleSide, color: new THREE.Color(0.78, 0.78, 0.78) }));
    // The plate's ragged top and its hinge side are left off: the lattice and its frame are what is wanted.
    const uv = gate.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.03 + uv.getX(i) * 0.84, uv.getY(i) * 0.9);
    this.cageGates.set(c.id, gate);
  }
  /** Where the cab's eye is when the cage has just set it down at the foot: in the cage, looking out. */
  cagePlace(c: { x: number; y: number }, k: Dir): { pos: THREE.Vector3; facing: Dir } {
    const o = this.centre(c); const out = about(k);
    const eye = o.clone().addScaledVector(new THREE.Vector3(DX[k], 0, DY[k]), R / 2 + 0.55);
    // pos is the eye plus BACK along the heading (the eye stands BACK behind pos).
    const pos = eye.addScaledVector(new THREE.Vector3(DX[out], 0, DY[out]), this.back); pos.y = this.dims.eye;
    return { pos, facing: out };
  }

  /** The plant's handwheel on the jamb to the right of the doorway the cab faces on arriving. */
  private buildPlantWheel(c: Cell, o: THREE.Vector3): void {
    const { Wd } = this.dims;
    const k0 = this.plantSide(c);
    if (k0 < 0) return;
    const k = k0 as Dir;
    const r = right(k); const jw = (R - Wd) / 2;
    const at = o.clone().addScaledVector(new THREE.Vector3(DX[k], 0, DY[k]), R / 2 - 0.1).addScaledVector(new THREE.Vector3(DX[r], 0, DY[r]), Wd / 2 + jw / 2);
    const grp = new THREE.Group(); grp.position.set(at.x, 1.3, at.z); grp.rotation.y = Math.atan2(-DX[k], -DY[k]);
    const wheelMat = this.mat(`hw|${this.rampName(this.ramp())}`, () => new THREE.MeshLambertMaterial({ map: this.tex("deep/handwheel", { kind: "sprite" }), alphaTest: 0.5, side: THREE.DoubleSide }));
    const wheel = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), wheelMat); grp.add(wheel);
    // The spindle into the wall and a backing plate.
    const iron = this.mat("ironp", () => new THREE.MeshLambertMaterial({ map: this.tex("deep/iron", { ramp: BASE[3] }) }));
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8), iron); sp.rotation.x = Math.PI / 2; sp.position.z = -0.05; grp.add(sp);
    const plate = new THREE.Mesh(slabGeo(0.42, 0.42, 0.04), iron); plate.position.z = -0.09; grp.add(plate);
    this.level.add(grp);
    this.plantWheels.set(c.id, wheel);
    grp.userData.side = k;
  }
  /** The side of a chamber its plant wheel is on, or -1. */
  plantSide(c: Cell): Dir | -1 {
    return (c.onward >= 0 && c.sides[c.onward] === "open" ? c.onward : [0, 1, 2, 3].find((d) => c.sides[d] === "open") ?? -1) as Dir | -1;
  }

  private buildEffects(): void {
    const m = this.model!;
    if (m.horizon === 3) {
      // Embers rising off the hot plates the cab knows of, and the red light off the nearest two.
      const hot = m.cells.filter((c) => c.hot === "now" && c.known !== "tell");
      const near = [...hot].sort((a, b) => a.dist - b.dist).slice(0, 2);
      near.forEach((c, i) => { const l = this.heatLights[i]!; l.position.set(c.x * S, 0.35, c.y * S); l.intensity = 2.6; });
      if (hot.length) {
        const N = hot.length * 26; const pos = new Float32Array(N * 3); const seedA = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const c = hot[i % hot.length]!; const r = THREE.MathUtils.seededRandom;
          pos[i * 3] = c.x * S + (r(i * 3 + 1) - 0.5) * R; pos[i * 3 + 1] = r(i * 3 + 2) * this.dims.H; pos[i * 3 + 2] = c.y * S + (r(i * 3 + 3) - 0.5) * R; seedA[i] = r(i * 7 + 5);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.userData.seed = seedA;
        this.embers = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xff6a2a, size: 0.035, map: this.dot(), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
        this.fxGroup.add(this.embers);
      }
    }
    if (m.horizon === 1 || m.horizon === 4) {
      // Dust in the lamp's beam.
      const N = 90; const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { pos[i * 3] = ((i * 7919) % 100) / 100 - 0.5; pos[i * 3 + 1] = ((i * 104729) % 100) / 100; pos[i * 3 + 2] = ((i * 1299709) % 100) / 100; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      this.motes = new THREE.Points(g, new THREE.PointsMaterial({ color: m.horizon === 4 ? 0xc9c09a : 0xffe2a8, size: 0.007, map: this.dot(), alphaTest: 0.02, transparent: true, opacity: 0.6, depthWrite: false }));
      this.fxGroup.add(this.motes);
    }
    this.setShimmer(m.horizon === 3);
  }

  private setShimmer(on: boolean): void {
    if (!on) { this.heat = 0; return; }
    if (this.shimmerRT) return;
    const pr = this.renderer.getPixelRatio();
    this.shimmerRT = new THREE.WebGLRenderTarget(Math.max(2, (this.host?.clientWidth ?? 800) * pr), Math.max(2, (this.host?.clientHeight ?? 450) * pr), { type: THREE.HalfFloatType, samples: 4 });
    this.shimmerU = { tDiffuse: { value: this.shimmerRT.texture }, time: { value: 0 }, amount: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.shimmerU,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      // Hot air: a slow ripple, stronger low in the picture where the plates are.
      fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float amount; varying vec2 vUv;
        void main(){ float w = amount * (1.15 - vUv.y);
          vec2 d = vec2(sin(vUv.y * 70.0 + time * 3.1) + sin(vUv.y * 23.0 - time * 1.7) * 0.6, cos(vUv.x * 41.0 + time * 2.3)) * 0.0016 * w;
          gl_FragColor = texture2D(tDiffuse, vUv + d); }`,
      depthTest: false, depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
    this.shimmerScene = new THREE.Scene(); this.shimmerScene.add(quad);
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Where the cab stands, and moving it

  /** The cab's place for a chamber, or at the threshold of the chamber beyond it on side `toward`. */
  placeFor(c: { x: number; y: number }, threshold?: Dir): THREE.Vector3 {
    const p = this.centre(c); p.y = this.dims.eye;
    // At a threshold the eye stands just inside this chamber's doorway, looking down the gallery to the face.
    if (threshold !== undefined) { p.x += DX[threshold] * 1.4; p.z += DY[threshold] * 1.4; }
    return p;
  }
  snap(pos: THREE.Vector3, facing: Dir): void {
    this.pos.copy(pos); this.yaw = yawOf(facing); this.dirty = true; this.kick();
  }
  get busy(): boolean { return this.tweens.length > 0; }

  tween(dur: number, fn: (t: number) => void): Promise<void> {
    // Still, or not on the page (the plan is showing): the end state at once.
    if (this.still || dur <= 0 || !this.host) { fn(1); this.dirty = true; this.kick(); return Promise.resolve(); }
    return new Promise((done) => { this.tweens.push({ start: performance.now(), dur, fn, done }); this.kick(); });
  }
  wait(ms: number): Promise<void> { return this.tween(ms, () => {}); }
  turn(toYaw: number, dur = 250): Promise<void> {
    const from = this.yaw;
    return this.tween(dur, (t) => { this.yaw = from + (toYaw - from) * easeInOut(t); });
  }
  glide(to: THREE.Vector3, dur = 350, bob = 0.045): Promise<void> {
    const from = this.pos.clone();
    return this.tween(dur, (t) => { const e = easeInOut(t); this.pos.lerpVectors(from, to, e); this.bob = Math.sin(t * Math.PI * 2) * bob * (1 - t * 0.3); if (t >= 1) this.bob = 0; });
  }
  /** Up to the rock or the bar and back: the step is refused. */
  bump(facing: Dir): Promise<void> {
    const from = this.pos.clone(); const to = from.clone(); to.x += DX[facing] * 0.32; to.z += DY[facing] * 0.32;
    return this.tween(240, (t) => { const k = t < 0.4 ? easeOut(t / 0.4) : 1 - easeInOut((t - 0.4) / 0.6); this.pos.lerpVectors(from, to, k); this.shake = t < 0.5 ? (1 - t * 2) * 0.03 : 0; if (t >= 1) { this.pos.copy(from); this.shake = 0; } });
  }
  jolt(amount = 0.05, dur = 380): Promise<void> {
    return this.tween(dur, (t) => { this.shake = amount * (1 - t); });
  }
  /**
   * The cage coming down: the eye inside it at the foot, the shaft's buntons sliding up past, the landing's gate drawn
   * across, then the gate run back and the cab driven out to its standing place.
   */
  async cageDown(foot: Cell, stand: THREE.Vector3, facing: Dir, dur = 1500, onLanded?: () => void): Promise<void> {
    const k = foot.cageSide as Dir;
    if (k < 0) { await this.cage("down", dur); return; }
    const cp = this.cagePlace(foot, k);
    this.pos.copy(cp.pos); this.yaw = yawOf(cp.facing);
    const base = cp.pos.clone();
    await this.tween(dur, (t) => { const e = 1 - easeOut(t); this.pos.set(base.x, base.y + 3.4 * e, base.z); this.shake = 0.01 * Math.sin(t * 60) * (1 - t); if (t >= 1) { this.pos.copy(base); this.shake = 0; } });
    onLanded?.();
    await this.openGate(foot.id, true);
    await this.glide(stand, 520);
    if (facing !== cp.facing) {
      const d = ((facing - cp.facing + 4) % 4); const delta = d === 1 ? -Math.PI / 2 : d === 3 ? Math.PI / 2 : Math.PI;
      await this.turn(this.yaw + delta, d === 2 ? 380 : 260);
      this.yaw = yawOf(facing);
    }
    await this.openGate(foot.id, false);
  }
  /** The eye at the top of the shaft above the foot's cage, before it comes down. */
  cageTop(foot: Cell): void {
    const k = foot.cageSide as Dir; if (k < 0) return;
    const cp = this.cagePlace(foot, k);
    this.pos.copy(cp.pos); this.pos.y += 3.4; this.yaw = yawOf(cp.facing); this.dirty = true; this.kick();
  }
  /** Run the foot's gate back into the jamb, or draw it across again. */
  openGate(id: number, open: boolean): Promise<void> {
    const g = this.cageGates.get(id); if (!g) return Promise.resolve();
    const x0 = g.userData.x0 ?? (g.userData.x0 = g.position.clone());
    const dir = new THREE.Vector3(Math.cos(g.rotation.y), 0, -Math.sin(g.rotation.y)); // along the wall
    const from = g.position.clone(); const to = open ? (x0 as THREE.Vector3).clone().addScaledVector(dir, 1.45) : (x0 as THREE.Vector3).clone();
    return this.tween(open ? 420 : 360, (t) => { g.position.lerpVectors(from, to, easeInOut(t)); });
  }
  /** The cage away up the shaft, or (no recess here) the view simply rising. */
  cage(dir: "down" | "up", dur = 1300): Promise<void> {
    const base = this.pos.clone();
    return this.tween(dur, (t) => {
      const e = dir === "down" ? 1 - easeOut(t) : easeInOut(t);
      this.pos.set(base.x, base.y + (dir === "down" ? 3.2 * e : 3.6 * e), base.z);
      this.shake = 0.012 * Math.sin(t * 60) * (dir === "down" ? 1 - t : t);
      if (t >= 1 && dir === "down") { this.pos.copy(base); this.shake = 0; }
    });
  }
  /** Throw a thing standing in the chamber: a lever pulled, a door opened. */
  work(chamber: number, how: "lever" | "open"): Promise<void> {
    const list = this.things.get(chamber) ?? [];
    const target = list[0];
    if (!target) return this.jolt(0.02, 300);
    const base = target.scale.clone(); const rz = target.rotation.z; const y0 = target.position.y;
    return this.tween(650, (t) => {
      if (how === "lever") { target.rotation.z = rz + Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) * -0.22; }
      else { const k = Math.sin(t * Math.PI); target.scale.set(base.x * (1 + 0.08 * k), base.y * (1 - 0.06 * k), 1); target.position.y = y0 + 0.08 * k; if (t >= 1) { target.scale.copy(base); target.position.y = y0; } }
    });
  }
  /** The plant's handwheel turned: about two turns in 600 ms, easing in and out, with a judder of effort. */
  turnWheel(chamber: number, dir = 1): Promise<void> {
    const w = this.plantWheels.get(chamber); if (!w) return this.jolt(0.02, 300);
    const r0 = w.rotation.z;
    return this.tween(640, (t) => { w.rotation.z = r0 - dir * Math.PI * 3.4 * easeInOut(t); this.shake = 0.004 * Math.sin(t * 40) * (1 - t); });
  }
  /** Sparks: the weld gun, a lock cut, the bench. */
  sparks(at: THREE.Vector3, colour = 0xffc060, dur = 700): Promise<void> {
    const N = 60; const pos = new Float32Array(N * 3); const vel: number[] = [];
    const rnd = mulberry32(hashString(`${at.x},${at.z},${this.draws}`));
    for (let i = 0; i < N; i++) { pos.set([at.x, at.y, at.z], i * 3); vel.push((rnd() - 0.5) * 3, rnd() * 2.5, (rnd() - 0.5) * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: colour, size: 0.06, map: this.dot(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.fxGroup.add(pts);
    let last = 0;
    return this.tween(dur, (t) => {
      const dt = (t - last) * dur / 1000; last = t;
      for (let i = 0; i < N; i++) { vel[i * 3 + 1]! -= 6 * dt; pos[i * 3]! += vel[i * 3]! * dt; pos[i * 3 + 1]! += vel[i * 3 + 1]! * dt; pos[i * 3 + 2]! += vel[i * 3 + 2]! * dt; }
      g.attributes.position!.needsUpdate = true; (pts.material as THREE.PointsMaterial).opacity = 1 - t;
      if (t >= 1) { this.fxGroup.remove(pts); g.dispose(); }
    });
  }
  /** A point a little ahead of the cab, at bench height: where sparks fly for a mend. */
  ahead(facing: Dir, d = 1.1, y = 0.7): THREE.Vector3 { return new THREE.Vector3(this.pos.x + DX[facing] * d, y, this.pos.z + DY[facing] * d); }
  /**
   * The Old Workings: the props at the face kicked out, then the roof down on the machines in slabs at the walls' own
   * line, with dust, over about 800 ms. The heap comes to rest exactly where the rebuilt level has it.
   */
  async knockProps(chamber: number, from: number): Promise<void> {
    const m = this.model; const c = m?.byId[chamber]; const f = m?.byId[from];
    if (!c || !f) return;
    const { H } = this.dims; const o = this.centre(c); const fo = this.centre(f);
    const k = (c.x > f.x ? 1 : c.x < f.x ? 3 : c.y < f.y ? 0 : 2) as Dir;
    const mid = fo.clone().lerp(o, 0.5);
    const units = this.units.get(chamber) ?? []; const plates = this.hungPlates.get(chamber) ?? [];
    // 1. The props kicked out at the foot and the crown bars dropping, in the gallery and the face's near sets.
    const timbers = this.level.children.filter((x) => x.userData.timber && (x.position.distanceTo(mid) < 1.4 || x.position.distanceTo(o) < 1.9));
    const t0 = timbers.map((x) => ({ p: x.position.clone(), q: x.quaternion.clone() }));
    await this.tween(240, (t) => {
      const e = easeOut(t); this.shake = 0.02 * t;
      timbers.forEach((x, i) => {
        const out = x.userData.out as THREE.Vector3 | undefined;
        if (out) { x.position.copy(t0[i]!.p).addScaledVector(out, 0.28 * e); x.position.y = t0[i]!.p.y - 0.05 * e; const axis = new THREE.Vector3(-out.z, 0, out.x); x.quaternion.copy(t0[i]!.q).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, -0.42 * e)); }
        else if (x.userData.bar) x.position.y = t0[i]!.p.y - 0.25 * e;
      });
    });
    // 2. The roof comes down.
    const fs = this.fallSpot({ ...c, roads: c.roads.map((r, i) => (i === about(k) ? "fallen" : r)) } as Cell);
    const slabs = this.heap(fs.x, fs.z, 1.3, 1.0, 0.8, c.id * 17, this.fxGroup);
    const rest = slabs.map((s) => ({ y: s.position.y, r: s.rotation.clone() }));
    const delay = slabs.map((_, i) => (i % 5) * 0.08 + (i > 9 ? 0.18 : 0));
    slabs.forEach((s) => { s.position.y += H; });
    // Dust: a cloud from the fall, rolling out and settling.
    const N = 160; const pos = new Float32Array(N * 3); const vel: number[] = []; const rnd = mulberry32(chamber * 977);
    for (let i = 0; i < N; i++) { pos.set([fs.x + (rnd() - 0.5) * 1.2, 0.2 + rnd() * 1.4, fs.z + (rnd() - 0.5) * 1.2], i * 3); vel.push((rnd() - 0.5) * 1.6, rnd() * 0.5, (rnd() - 0.5) * 1.6); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xbdb38e, size: 0.035, map: this.dot(), transparent: true, opacity: 0, depthWrite: false }));
    this.fxGroup.add(dust);
    let last = 0;
    await this.tween(820, (t) => {
      slabs.forEach((s, i) => {
        const u = Math.min(1, Math.max(0, (t - delay[i]!) / (1 - delay[i]! - 0.05)));
        s.position.y = rest[i]!.y + H * (1 - easeIn(u));
        s.rotation.set(rest[i]!.r.x * u, rest[i]!.r.y, rest[i]!.r.z * u);
      });
      units.forEach((u) => { u.position.y = -1.3 * easeIn(Math.max(0, (t - 0.3) / 0.7)); const sh = u.userData.shadow as THREE.Object3D | undefined; if (sh) sh.visible = t < 0.5; });
      plates.forEach((p) => { p.position.y = this.dims.Hd - (this.dims.Hd - 0.3) * easeIn(Math.min(1, t * 1.3)); p.rotation.z = 0.9 * t; });
      const dt = (t - last) * 0.82; last = t;
      for (let i = 0; i < N; i++) { pos[i * 3]! += vel[i * 3]! * dt; pos[i * 3 + 1]! += vel[i * 3 + 1]! * dt; pos[i * 3 + 2]! += vel[i * 3 + 2]! * dt; }
      dg.attributes.position!.needsUpdate = true;
      (dust.material as THREE.PointsMaterial).opacity = t < 0.25 ? 0 : t < 0.7 ? Math.min(0.7, (t - 0.25) * 2) : 0.7 * (1 - (t - 0.7) / 0.3);
      this.shake = t < 0.35 ? 0.015 : 0.05 * (1 - t);
    });
    this.shake = 0;
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Drawing

  kick(): void {
    if (this.raf || !this.host) return;
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }
  private get animated(): boolean {
    if (this.still) return false;
    return this.tweens.length > 0 || this.flicker || !!this.embers || !!this.motes || this.drifts.length > 0 || this.waters.length > 0 || this.hotGlows.size > 0 || this.heat > 0;
  }
  private frame(now: number): void {
    this.raf = 0;
    if (!this.host || !this.canvas.isConnected) return;
    for (const tw of [...this.tweens]) {
      const t = Math.min(1, (now - tw.start) / tw.dur);
      tw.fn(t);
      if (t >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.done(); }
    }
    const sec = now / 1000;
    // The camera: standing place less BACK along the heading, the bob of a step and the shake of a jolt.
    const sh = this.shake ? (Math.sin(sec * 91) * this.shake) : 0;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    this.camera.position.set(this.pos.x - fx * this.back + sh, this.pos.y + this.bob, this.pos.z - fz * this.back + sh * 0.6);
    this.camera.rotation.set(-0.07, this.yaw, 0, "YXZ");
    if (!this.still) {
      if (this.flicker) this.lamp.intensity = this.lampPower() * (0.62 + 0.3 * Math.abs(Math.sin(sec * 13.1) * Math.sin(sec * 3.7 + 1)) + (Math.sin(sec * 47) > 0.96 ? -0.35 : 0));
      for (const g of this.hotGlows.values()) { const mm = g.material as THREE.MeshBasicMaterial; mm.opacity = (g.userData.base ?? 1) * (0.48 + 0.12 * Math.sin(sec * 1.9) + 0.04 * Math.sin(sec * 7.3)); }
      for (const w of this.waters) { if (w.face || w.key.includes("|edge")) continue; const mm = (w.mesh as THREE.Mesh).material as THREE.MeshLambertMaterial; for (const map of [mm.map, mm.emissiveMap]) if (map) map.offset.set(Math.sin(sec * 0.21) * 0.04, sec * 0.012); }
      if (this.embers) {
        const a = this.embers.geometry.attributes.position as THREE.BufferAttribute; const seeds = this.embers.geometry.userData.seed as Float32Array;
        for (let i = 0; i < a.count; i++) { let y = a.getY(i) + 0.006 + seeds[i]! * 0.01; if (y > this.dims.H) y = 0.05; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(sec * 2 + i) * 0.002); }
        a.needsUpdate = true;
      }
      for (const dr of this.drifts) {
        const a = dr.pts.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < a.count; i++) {
          let x = a.getX(i) + dr.dx * 0.004 + Math.sin(sec * 0.7 + i) * 0.0008, y = a.getY(i) + (dr.fall ? -0.0012 : Math.sin(sec + i) * 0.0006), z = a.getZ(i) + dr.dz * 0.004;
          if (x > 0.5) x -= 1; if (x < -0.5) x += 1; if (z > 0.5) z -= 1; if (z < -0.5) z += 1; if (y < 0) y += 1;
          a.setXYZ(i, x, y, z);
        }
        a.needsUpdate = true;
      }
      if (this.motes) {
        // A small box of dust hung in front of the cab, drifting.
        this.motes.position.set(this.pos.x + fx * 1.2 - 1, 0.4, this.pos.z + fz * 1.2 - 1);
        this.motes.scale.set(2.2, 2.0, 2.2);
        this.motes.rotation.y = sec * 0.02;
      }
    } else this.lamp.intensity = this.lampPower();
    for (const b of this.billboards) {
      const dx = this.camera.position.x - b.position.x, dz = this.camera.position.z - b.position.z;
      b.rotation.y = Math.atan2(dx, dz);
    }
    this.hatch.followCamera(this.camera);
    if (this.shimmerRT && this.shimmerScene && this.shimmerU && this.model?.horizon === 3) {
      this.shimmerU.time.value = this.still ? 0 : sec;
      this.shimmerU.amount.value = this.still ? 0 : 0.6 + this.heat;
      this.renderer.setRenderTarget(this.shimmerRT);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.hatch.render(this.shimmerScene, this.shimmerCam);
    } else this.hatch.render(this.scene, this.camera);
    this.draws++;
    this.dirty = false;
    this.onDraw?.();
    if (this.animated || this.dirty) this.kick();
  }
  /** Draw once more soon (a texture arrived, the layout moved). */
  touch(): void { this.dirty = true; this.kick(); }

  dispose(): void {
    this.detach(); this.clearLevel();
    for (const t of this.texCache.values()) t.dispose();
    for (const m of this.matCache.values()) m.dispose();
    for (const t of this.plateCache.values()) t.dispose();
    this.shimmerRT?.dispose(); this.hatch.dispose(); this.renderer.dispose();
  }
}

/** True when the browser will give a WebGL context. */
export function webglOK(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
