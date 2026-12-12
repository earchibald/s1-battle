// Darkness drawn as engraving: a cheap full-screen pass that turns the dark parts of a rendered scene into
// cross-hatching over a dim ground instead of plain black. One knob, `intensity` (0 off, 1 full).
//
//   const hatch = createHatch(renderer, { ink: "#07110d", gloom: "#1b463a" });
//   // each frame, instead of renderer.render(scene, camera):
//   hatch.followCamera(camera);          // optional: lines pan with the view when you turn
//   hatch.render(scene, camera);
//   // on resize: hatch.setSize(w, h)    // CSS pixels; pixel ratio is read from the renderer
//
// Lines are in screen space, so walking forward makes them swim a little over the walls; turning is compensated by
// followCamera. Layers: a first diagonal set swells in as light falls off, a crossing set comes in deeper, a fine
// horizontal set deeper still, and at the very bottom the ink closes up. Between lines the ground keeps the surface's
// own colour lifted to a dim floor, so engraved plates still read in the dark.
//
// For an EffectComposer, HatchShader can go straight into a ShaderPass (set resolution and pixelRatio yourself).
import * as THREE from "three";

export interface HatchOpts {
  /** Overall strength, 0..1 (default 1). */
  intensity?: number;
  /** Colour of the hatching lines (default near-black green #07110d). */
  ink?: THREE.ColorRepresentation;
  /** Ground colour seen between lines where the scene is fully black (default #1b463a). */
  gloom?: THREE.ColorRepresentation;
  /** Perceptual luminance (0..1) at and above which the scene is left alone (default 0.26). */
  top?: number;
  /** How bright the ground between lines is lifted to, 0..1 perceptual (default 0.14). */
  floor?: number;
  /** Spacing of the lines in CSS pixels (default 7). */
  spacing?: number;
}

export const HatchShader = {
  name: "HatchShader",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    intensity: { value: 1 },
    ink: { value: new THREE.Color("#07110d") },
    gloom: { value: new THREE.Color("#1b463a") },
    top: { value: 0.26 },
    floorLevel: { value: 0.14 },
    spacing: { value: 7 },
    pixelRatio: { value: 1 },
    offset: { value: new THREE.Vector2(0, 0) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float intensity;
    uniform vec3 ink;
    uniform vec3 gloom;
    uniform float top;
    uniform float floorLevel;
    uniform float spacing;
    uniform float pixelRatio;
    uniform vec2 offset;
    varying vec2 vUv;

    // 1 on a line, 0 between; width is the half-width in pixels, anti-aliased over about a pixel
    float lines(vec2 p, float angle, float period, float width) {
      if (width <= 0.02) return 0.0;
      float c = cos(angle), s = sin(angle);
      float u = c * p.x + s * p.y;
      float v = -s * p.x + c * p.y;
      u += sin(v * 0.043 + angle * 5.0) * 0.8;   // the engraver's slight waver
      float d = abs(fract(u / period) - 0.5) * period;
      return (1.0 - smoothstep(width - 0.7, width + 0.7, d)) * smoothstep(0.0, 0.35, width);
    }

    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 lin = src.rgb;
      float Ll = max(dot(lin, vec3(0.2126, 0.7152, 0.0722)), 0.0);
      float L = pow(Ll, 1.0 / 2.2);                       // perceptual
      float dark = 1.0 - clamp(L / top, 0.0, 1.0);        // 0 lit .. 1 black

      vec2 p = (gl_FragCoord.xy / pixelRatio) + offset;   // CSS pixels
      float P = spacing;
      float m = 0.0;
      m = max(m, lines(p, 0.785, P, mix(0.0, P * 0.30, smoothstep(0.05, 0.55, dark))));
      m = max(m, lines(p, -0.785, P, mix(0.0, P * 0.22, smoothstep(0.5, 0.85, dark))));
      m = max(m, lines(p, 0.0, P * 0.72, mix(0.0, P * 0.18, smoothstep(0.8, 0.98, dark))));
      m = max(m, smoothstep(0.97, 1.0, dark) * 0.8);

      // the ground between lines: the surface's own colour, lifted to a dim floor; gloom where there is none
      float Lp = max(L, floorLevel);
      float lift = pow(Lp, 2.2) / max(Ll, 1e-5);
      vec3 hue = lin * min(lift, 60.0);
      vec3 ground = mix(gloom, hue, smoothstep(0.0, floorLevel * 0.6, L));
      vec3 col = mix(ground, ink, m);
      // only where it is darkish: above top the scene is untouched
      float k = intensity * smoothstep(0.0, 0.08, dark);
      gl_FragColor = vec4(mix(lin, col, k), src.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export interface Hatch {
  uniforms: typeof HatchShader.uniforms;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  /** CSS pixel size of the drawing area. */
  setSize(width: number, height: number): void;
  setIntensity(v: number): void;
  /** Pan the lines with the camera's turn so hatching stays put on the walls while you look round. */
  followCamera(camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}

export function createHatch(renderer: THREE.WebGLRenderer, opts: HatchOpts = {}): Hatch {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const uniforms = THREE.UniformsUtils.clone(HatchShader.uniforms) as typeof HatchShader.uniforms;
  uniforms.intensity.value = opts.intensity ?? 1;
  if (opts.ink !== undefined) uniforms.ink.value = new THREE.Color(opts.ink);
  if (opts.gloom !== undefined) uniforms.gloom.value = new THREE.Color(opts.gloom);
  uniforms.top.value = opts.top ?? 0.26;
  uniforms.floorLevel.value = opts.floor ?? 0.14;
  uniforms.spacing.value = opts.spacing ?? 7;
  uniforms.pixelRatio.value = renderer.getPixelRatio();
  const material = new THREE.ShaderMaterial({
    name: "Hatch",
    uniforms,
    vertexShader: HatchShader.vertexShader,
    fragmentShader: HatchShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const post = new THREE.Scene();
  post.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const dir = new THREE.Vector3();
  let cssW = size.x / renderer.getPixelRatio(), cssH = size.y / renderer.getPixelRatio();

  return {
    uniforms,
    render(scene, camera) {
      if (uniforms.intensity.value <= 0) {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        return;
      }
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      uniforms.tDiffuse.value = target.texture;
      renderer.setRenderTarget(prev);
      renderer.render(post, cam);
    },
    setSize(w, h) {
      cssW = w;
      cssH = h;
      const pr = renderer.getPixelRatio();
      uniforms.pixelRatio.value = pr;
      target.setSize(Math.round(w * pr), Math.round(h * pr));
    },
    setIntensity(v) {
      uniforms.intensity.value = Math.min(1, Math.max(0, v));
    },
    followCamera(camera) {
      camera.getWorldDirection(dir);
      const yaw = Math.atan2(dir.x, -dir.z);
      const pitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
      const vfov = THREE.MathUtils.degToRad(camera.fov);
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      uniforms.offset.value.set((yaw / hfov) * cssW, (pitch / vfov) * cssH);
    },
    dispose() {
      target.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
