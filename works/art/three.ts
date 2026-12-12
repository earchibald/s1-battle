// three.js glue for The Works' plates. Everything returns at once, drawn with a hatched stand-in, and swaps in the
// real tinted plate when it has loaded (userData.ready resolves then). Safe to import under Node.
import * as THREE from "three";
import { entry, loadSet, standIn, tinted, variant, applyTint, type Kind, type Ramp, type TintOpts, type VariantOpts } from "./index";

export interface TextureOpts extends TintOpts {
  /** Repeats across the surface, for tiling textures (default [1, 1]). */
  repeat?: [number, number];
  /** Anisotropic filtering (default 4); keeps engraved lines crisp at a glancing angle. */
  anisotropy?: number;
  /** Use a seeded variant of the plate instead of the plate itself (see variant()). */
  seed?: number;
  /** Options for the variant when seed is given. */
  variant?: Omit<VariantOpts, "ramp">;
}

export interface PlateTextureData {
  /** Resolves once the real plate (or, failing that, the final stand-in) is in the texture. */
  ready: Promise<THREE.CanvasTexture>;
  /** Width over height of the plate; updated when the real plate arrives. */
  aspect: number;
  /** True once a real plate (not a stand-in) is showing. */
  real: boolean;
  id: string;
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/**
 * A CanvasTexture of the plate through the ramp, in sRGB, repeat-wrapped when the plate tiles. Returns at once; the
 * texture first shows a tinted stand-in and updates itself in place. Each call makes its own texture: share the
 * returned one between meshes rather than calling again for every wall.
 */
export function texture(id: string, ramp: Ramp, opts: TextureOpts = {}): THREE.CanvasTexture & { userData: PlateTextureData } {
  const known = entry(id);
  const kind: Kind = known?.kind ?? opts.kind ?? "texture";
  const first = standIn(id, kind);
  applyTint(first, ramp, opts);
  const tex = new THREE.CanvasTexture(first) as THREE.CanvasTexture & { userData: PlateTextureData };
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  const tiles = kind === "texture" && known?.tile !== false;
  if (tiles) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat?.[0] ?? 1, opts.repeat?.[1] ?? 1);
  }
  tex.userData = { id, aspect: first.width / first.height, real: false, ready: Promise.resolve(tex) };
  const [set] = id.split("/");
  tex.userData.ready = loadSet(set ?? "")
    .then(async () => {
      const e = entry(id);
      if (!e) return tex; // no plate yet: keep the stand-in already showing
      const tintOpts: TintOpts = { invert: opts.invert, gamma: opts.gamma, lamp: opts.lamp, kind: e.kind };
      const src =
        opts.seed !== undefined
          ? await variant(id, opts.seed, { ...(opts.variant ?? {}), ...tintOpts, ramp })
          : await tinted(id, ramp, tintOpts);
      const cur = tex.image as HTMLCanvasElement;
      if (cur.width === src.width && cur.height === src.height) {
        const g = cur.getContext("2d")!;
        g.clearRect(0, 0, cur.width, cur.height);
        g.drawImage(src, 0, 0);
      } else {
        // a new size needs fresh GPU storage
        const c = canvasOf(src.width, src.height);
        c.getContext("2d")!.drawImage(src, 0, 0);
        tex.dispose();
        tex.image = c;
      }
      if (e.kind === "texture" && e.tile) {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(opts.repeat?.[0] ?? 1, opts.repeat?.[1] ?? 1);
      }
      tex.userData.aspect = src.width / src.height;
      tex.userData.real = true;
      tex.needsUpdate = true;
      return tex;
    })
    .catch(() => tex);
  return tex;
}

/** A SpriteMaterial (always faces the camera, unlit) showing the plate through the ramp, alpha kept. */
export function spriteMaterial(id: string, ramp: Ramp, opts: TextureOpts = {}): THREE.SpriteMaterial {
  const map = texture(id, ramp, { kind: "sprite", ...opts });
  const m = new THREE.SpriteMaterial({ map, transparent: true, alphaTest: 0.05, depthWrite: false });
  m.userData = map.userData;
  return m;
}

/**
 * A ready-made THREE.Sprite, `height` world units tall; its width follows the plate's aspect and is corrected when
 * the real plate arrives. The sprite's origin is its bottom centre, so it stands on the floor at its position.
 */
export function sprite(id: string, ramp: Ramp, height: number, opts: TextureOpts = {}): THREE.Sprite {
  const mat = spriteMaterial(id, ramp, opts);
  const s = new THREE.Sprite(mat);
  s.center.set(0.5, 0);
  const data = mat.userData as PlateTextureData;
  const fit = () => s.scale.set(height * data.aspect, height, 1);
  fit();
  data.ready.then(fit);
  return s;
}

/**
 * A lit, double-sided standee material for a plate on a plane (takes the scene's lamps, unlike a sprite). Pair with
 * standee() or your own PlaneGeometry sized to userData.aspect.
 */
export function standeeMaterial(id: string, ramp: Ramp, opts: TextureOpts = {}): THREE.MeshLambertMaterial {
  const map = texture(id, ramp, { kind: "sprite", ...opts });
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  m.userData = map.userData;
  return m;
}

/** A plane mesh standing on its bottom edge, `height` tall, width from the plate's aspect (fixed up on load). */
export function standee(id: string, ramp: Ramp, height: number, opts: TextureOpts = {}): THREE.Mesh {
  const mat = standeeMaterial(id, ramp, opts);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.Mesh(geo, mat);
  const data = mat.userData as PlateTextureData;
  const fit = () => mesh.scale.set(height * data.aspect, height, 1);
  fit();
  data.ready.then(fit);
  return mesh;
}
