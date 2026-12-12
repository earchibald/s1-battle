/**
 * The Works sound kit. OWNED BY sound-kit.
 *
 *   sfx(name, { gain, pan, rate, delay })   one-shot by name; an unknown name is a silent no-op (warned once in dev)
 *   ambience(name | null, { gain, fade })   one looping bed at a time, cross-faded; null stops it
 *   unlockSound()  call from the first user gesture (the shell does)
 *   setMuted(m) / isMuted()                  remembered in localStorage under "works.sound.muted"
 *
 * Samples are listed in public/works/sound/manifest.json as { name: { takes: [files], gain, loop } }. Each take is
 * fetched and decoded on first need (and preloaded once the page is unlocked), then cached. A name with no sample in
 * the manifest plays a small synthesised stand-in (synth.ts), so every name in the contract sounds from day one.
 *
 * Signal path: voice -> gain -> pan -> (dry, and a short room-reverb send) -> master -> limiter -> out.
 * Ambience beds skip the reverb send. Variation (pitch, level, take order) uses Math.random: it is presentation, never
 * a game rule.
 *
 * Import-safe under Node: nothing touches window, document or AudioContext until a function is called, and every
 * function returns at once when there is no Web Audio.
 */
import { AMBIENCE_NAMES, SFX_NAMES, synthBed, synthTakes } from "./synth";

export { AMBIENCE_NAMES, SFX_NAMES };

export interface SfxOpts { gain?: number; pan?: number; rate?: number; delay?: number }
export interface AmbienceOpts { gain?: number; fade?: number }

/** loopStart/loopEnd (seconds) mark one true period inside a bed padded with its own wrap-around (see process.mjs). */
interface ManifestEntry { takes: string[]; gain?: number; loop?: boolean; wet?: number; loopStart?: number; loopEnd?: number }
type Manifest = Record<string, ManifestEntry>;

const MUTE_KEY = "works.sound.muted";
const KNOWN = new Set<string>([...SFX_NAMES, ...AMBIENCE_NAMES]);

interface Engine {
  ctx: AudioContext;
  master: GainNode;
  bus: GainNode;      // everything before the mute gain
  verb: ConvolverNode;
  verbIn: GainNode;
}

let engine: Engine | null = null;
let failed = false;
let muted: boolean | null = null;
let unlocked = false;
let standIns = false;
let meter: AnalyserNode | null = null;
let manifest: Manifest | null = null;
let manifestP: Promise<Manifest> | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const ready = new Map<string, AudioBuffer>();
const synthCache = new Map<string, AudioBuffer[]>();
const lastTake = new Map<string, number>();
const warned = new Set<string>();

function hasAudio(): boolean {
  return typeof window !== "undefined" && (typeof AudioContext !== "undefined" || typeof (window as any).webkitAudioContext !== "undefined");
}

function base(): string {
  let b = "/";
  try { b = ((import.meta as any).env?.BASE_URL as string | undefined) ?? "/"; } catch { /* not under Vite */ }
  return `${b.replace(/\/?$/, "/")}works/sound/`;
}

function isDev(): boolean {
  try { return !!(import.meta as any).env?.DEV; } catch { return false; }
}

function warnOnce(key: string, msg: string): void {
  if (warned.has(key) || !isDev()) return;
  warned.add(key);
  console.warn(`[sound] ${msg}`);
}

/** A short, dark, slightly uneven room: stereo noise under an exponential decay, low-passed as it goes. */
function roomImpulse(ctx: AudioContext, seconds = 0.55): AudioBuffer {
  const rate = ctx.sampleRate, len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const k = 0.35 + 0.6 * t;            // the tail darkens
      lp += k * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * Math.pow(1 - t, 3.2) * (i < rate * 0.004 ? 0.3 : 1);
    }
  }
  return buf;
}

function getEngine(): Engine | null {
  if (engine || failed) return engine;
  if (!hasAudio()) return null;
  try {
    const AC: typeof AudioContext = (window as any).AudioContext ?? (window as any).webkitAudioContext;
    const ctx = new AC({ latencyHint: "interactive" });
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    const master = ctx.createGain();
    master.gain.value = isMuted() ? 0 : 0.9;
    master.connect(limiter).connect(ctx.destination);
    meter = ctx.createAnalyser();
    meter.fftSize = 2048;
    limiter.connect(meter);
    const bus = ctx.createGain();
    bus.connect(master);
    const verbIn = ctx.createGain();
    verbIn.gain.value = 1;
    const verb = ctx.createConvolver();
    verb.buffer = roomImpulse(ctx);
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.6;
    verbIn.connect(verb).connect(verbOut).connect(bus);
    engine = { ctx, master, bus, verb, verbIn };
    // A handle for headless checks and the console: the live instance, whatever URL a probe would import.
    (window as unknown as { __worksSound?: unknown }).__worksSound = { soundLevel, soundState, isMuted };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (!engine || !unlocked) return;
        if (document.hidden) engine.ctx.suspend().catch(() => {});
        else engine.ctx.resume().then(catchUpBed).catch(() => {});
      });
    }
    return engine;
  } catch (e) {
    failed = true;
    warnOnce("ctx", `no audio: ${(e as Error).message}`);
    return null;
  }
}

function loadManifest(): Promise<Manifest> {
  if (manifest) return Promise.resolve(manifest);
  if (!manifestP) {
    manifestP = fetch(`${base()}manifest.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((m: Manifest) => { manifest = m && typeof m === "object" ? m : {}; return manifest; });
  }
  return manifestP;
}

function loadBuffer(file: string): Promise<AudioBuffer | null> {
  let p = buffers.get(file);
  if (p) return p;
  const eng = getEngine();
  if (!eng) return Promise.resolve(null);
  p = fetch(`${base()}${file}`)
    .then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); })
    .then((ab) => new Promise<AudioBuffer>((res, rej) => eng.ctx.decodeAudioData(ab, res, rej)))
    .then((b) => { ready.set(file, b); return b; })
    .catch((e) => { warnOnce(`file:${file}`, `could not load ${file}: ${e?.message ?? e}`); return null; });
  buffers.set(file, p);
  return p;
}

/** Pick a take: round-robin from a random start, never the same twice running when there are two or more. */
function pickTake(name: string, n: number): number {
  if (n <= 1) return 0;
  const last = lastTake.get(name);
  let i = Math.floor(Math.random() * n);
  if (i === last) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
  lastTake.set(name, i);
  return i;
}

function synthFor(name: string): AudioBuffer[] {
  const eng = getEngine();
  if (!eng) return [];
  let b = synthCache.get(name);
  if (!b) {
    const isBed = (AMBIENCE_NAMES as readonly string[]).includes(name);
    const sets = isBed ? [synthBed(name, eng.ctx.sampleRate)] : synthTakes(name, eng.ctx.sampleRate);
    b = sets.map((chs) => {
      const buf = eng.ctx.createBuffer(chs.length, chs[0]!.length, eng.ctx.sampleRate);
      chs.forEach((d, c) => buf.copyToChannel(d as Float32Array<ArrayBuffer>, c));
      return buf;
    });
    synthCache.set(name, b);
  }
  return b;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const dbToGain = (db: number) => Math.pow(10, db / 20);

function playBuffer(buf: AudioBuffer, entryGain: number, wet: number, opts: SfxOpts, startAt: number): void {
  const eng = engine!;
  const src = eng.ctx.createBufferSource();
  src.buffer = buf;
  const rate = (opts.rate ?? 1) * rand(0.955, 1.045);
  src.playbackRate.value = rate;
  const g = eng.ctx.createGain();
  g.gain.value = Math.max(0, (opts.gain ?? 1) * entryGain * dbToGain(rand(-1.6, 1.0)));
  let out: AudioNode = g;
  src.connect(g);
  if (opts.pan && eng.ctx.createStereoPanner) {
    const p = eng.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan));
    g.connect(p);
    out = p;
  }
  out.connect(eng.bus);
  if (wet > 0) {
    const send = eng.ctx.createGain();
    send.gain.value = wet;
    out.connect(send).connect(eng.verbIn);
  }
  src.start(startAt);
  src.onended = () => { try { src.disconnect(); g.disconnect(); out.disconnect(); } catch { /* gone */ } };
}

/** One-shot by name. Unknown names do nothing. Safe to call before the page is unlocked (it is simply not heard). */
export function sfx(name: string, opts: SfxOpts = {}): void {
  if (!hasAudio()) return;
  if (!KNOWN.has(name)) { warnOnce(`name:${name}`, `no sound called "${name}"`); return; }
  if (isMuted()) return;
  // No context is made before the first gesture (browsers refuse it and complain); unlockSound() makes it.
  const eng = engine;
  if (!eng) return;
  if (eng.ctx.state !== "running") {
    // The gesture that opened the sound is still resuming the context: play once it has.
    if (resuming) { const at = performance.now(); void resuming.then(() => { if (performance.now() - at < 600) sfx(name, opts); }); }
    return;
  }
  const asked = eng.ctx.currentTime;
  const delay = Math.max(0, opts.delay ?? 0);
  const fire = (m: Manifest) => {
    const entry = standIns ? undefined : m[name];
    if (!entry || !entry.takes?.length) {
      const takes = synthFor(name);
      if (takes.length) playBuffer(takes[pickTake(name, takes.length)]!, 1, 0.18, opts, Math.max(eng.ctx.currentTime, asked + delay));
      return;
    }
    const file = entry.takes[pickTake(name, entry.takes.length)]!;
    const gain = entry.gain ?? 1, wet = entry.wet ?? 0.14;
    const have = ready.get(file);
    if (have) { playBuffer(have, gain, wet, opts, Math.max(eng.ctx.currentTime, asked + delay)); return; }
    loadBuffer(file).then((b) => {
      // A sound that arrives far too late is worse than none (a step heard after the next step).
      if (!b) { const s = synthFor(name); if (s.length) playBuffer(s[0]!, 1, 0.18, opts, eng.ctx.currentTime); return; }
      // Steps and clicks belong to their moment; a whistle or a door still makes sense a little late.
      const patience = /^(step|watch-step|turn|ui-|drip)/.test(name) ? 0.35 : 1.5;
      if (eng.ctx.currentTime - (asked + delay) > patience) return;
      playBuffer(b, gain, wet, opts, Math.max(eng.ctx.currentTime, asked + delay));
    });
  };
  if (manifest) fire(manifest); else loadManifest().then(fire);
}

// ---- ambience: one bed at a time
interface Bed { name: string; src: AudioBufferSourceNode | null; gain: GainNode; level: number; token: number }
let bed: Bed | null = null;
let wantBed: { name: string | null; opts: AmbienceOpts } | null = null;
let bedToken = 0;

function fadeOut(b: Bed, fade: number): void {
  const eng = engine!;
  const t = eng.ctx.currentTime;
  b.gain.gain.cancelScheduledValues(t);
  b.gain.gain.setValueAtTime(b.gain.gain.value, t);
  b.gain.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fade));
  const src = b.src;
  setTimeout(() => { try { src?.stop(); src?.disconnect(); b.gain.disconnect(); } catch { /* gone */ } }, Math.max(0.02, fade) * 1000 + 80);
}

function startBed(name: string | null, opts: AmbienceOpts): void {
  const eng = getEngine();
  if (!eng) return;
  const fade = opts.fade ?? 2;
  if (bed && name === bed.name) {
    // Same bed: just move its level.
    const level = opts.gain ?? 1;
    if (level !== bed.level) {
      const t = eng.ctx.currentTime;
      bed.gain.gain.cancelScheduledValues(t);
      bed.gain.gain.setValueAtTime(bed.gain.gain.value, t);
      bed.gain.gain.linearRampToValueAtTime(level * bedEntryGain(name), t + Math.max(0.05, fade));
      bed.level = level;
    }
    return;
  }
  if (bed) { fadeOut(bed, fade); bed = null; }
  if (!name) return;
  const token = ++bedToken;
  const g = eng.ctx.createGain();
  g.gain.value = 0;
  g.connect(eng.bus);
  const level = opts.gain ?? 1;
  const b: Bed = { name, src: null, gain: g, level, token };
  bed = b;
  const begin = (buf: AudioBuffer | null) => {
    if (bed !== b || b.token !== token) { g.disconnect(); return; }
    if (!buf) { const s = synthFor(name); buf = s[0] ?? null; }
    if (!buf) return;
    const src = eng.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const entry = manifest?.[name];
    let lo = 0, hi = buf.duration;
    if (entry?.loopStart !== undefined && entry.loopEnd !== undefined && entry.loopEnd <= buf.duration && entry.loopEnd > entry.loopStart) {
      lo = entry.loopStart; hi = entry.loopEnd;
      src.loopStart = lo; src.loopEnd = hi;
    }
    src.connect(g);
    // Start at a random point in the period so a bed heard twice does not open the same way.
    src.start(eng.ctx.currentTime + 0.01, lo + Math.random() * (hi - lo) * 0.9);
    b.src = src;
    const t = eng.ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level * bedEntryGain(name), t + Math.max(0.05, fade));
  };
  loadManifest().then((m) => {
    const entry = standIns ? undefined : m[name];
    if (!entry || !entry.takes?.length) { begin(null); return; }
    loadBuffer(entry.takes[pickTake(name, entry.takes.length)]!).then(begin);
  });
}

function bedEntryGain(name: string): number {
  return manifest?.[name]?.gain ?? 1;
}

/** One looping bed at a time, cross-faded over `fade` seconds (default 2). null stops it. Remembered until unlocked. */
export function ambience(name: string | null, opts: AmbienceOpts = {}): void {
  if (!hasAudio()) return;
  if (name !== null && !KNOWN.has(name)) { warnOnce(`name:${name}`, `no ambience called "${name}"`); return; }
  wantBed = { name, opts };
  const eng = engine;
  if (!eng || eng.ctx.state !== "running") return; // started by unlockSound() or on return to the tab
  startBed(name, opts);
}

let resuming: Promise<void> | null = null;

/** Bring the bed in line with what was last asked for (after an unlock or a return to the tab). */
function catchUpBed(): void {
  if (wantBed && (bed?.name ?? null) !== wantBed.name) startBed(wantBed.name, wantBed.opts);
}

/** Call from a user gesture. Starts the audio context, any bed asked for meanwhile, and preloads the samples. */
export function unlockSound(): void {
  if (!hasAudio()) return;
  const eng = getEngine();
  if (!eng) return;
  const go = () => {
    resuming = null;
    const first = !unlocked;
    unlocked = true;
    catchUpBed();
    if (first) preload();
  };
  if (eng.ctx.state === "running") go();
  else if (!resuming) resuming = eng.ctx.resume().then(go).catch(() => { resuming = null; });
}

/** Most-used sounds first, so the first presses are not waiting behind the whole set. */
const FIRST = ["whistle", "ui-tick", "ui-pencil", "ui-play", "ui-deny", "step", "turn", "bump", "watch-step", "paper", "stamp"];

function preload(): void {
  loadManifest().then((m) => {
    const names = [...FIRST.filter((n) => m[n]), ...Object.keys(m).filter((n) => !FIRST.includes(n))];
    const files = names.filter((n) => !m[n]!.loop).flatMap((n) => m[n]!.takes ?? []);
    // A few at a time, so the first sounds asked for are not queued behind the whole set.
    let i = 0;
    const next = (): Promise<void> => (i < files.length ? loadBuffer(files[i++]!).then(next) : Promise.resolve());
    for (let k = 0; k < 4; k++) next();
  });
}

export function isMuted(): boolean {
  if (muted === null) {
    muted = false;
    try { muted = typeof window !== "undefined" && typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1"; } catch { /* storage refused */ }
  }
  return muted;
}

export function setMuted(m: boolean): void {
  muted = !!m;
  try { if (typeof window !== "undefined" && typeof localStorage !== "undefined") localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* storage refused */ }
  if (!engine) return;
  const t = engine.ctx.currentTime;
  engine.master.gain.cancelScheduledValues(t);
  engine.master.gain.setValueAtTime(engine.master.gain.value, t);
  engine.master.gain.linearRampToValueAtTime(muted ? 0 : 0.9, t + 0.08);
}

/** For the soundboard: play the synthesised stand-ins in place of the recordings, to audition them. */
export function useStandIns(on: boolean): void {
  standIns = on;
}

/** For the soundboard and tests: the peak level (0..1) leaving the master bus over the last ~45 ms. */
export function soundLevel(): number {
  if (!meter) return 0;
  const buf = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(buf);
  let p = 0;
  for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]!));
  return p;
}

/** For the soundboard and tests: the audio context's state ("none" before one exists or without Web Audio). */
export function soundState(): string {
  return engine ? engine.ctx.state : "none";
}

/** For the soundboard and tests: which names have a recorded sample, once the manifest is in. */
export async function soundStatus(): Promise<{ sampled: string[]; synth: string[]; files: string[] }> {
  const m = await loadManifest();
  const all = [...SFX_NAMES, ...AMBIENCE_NAMES];
  return {
    sampled: all.filter((n) => m[n]?.takes?.length),
    synth: all.filter((n) => !m[n]?.takes?.length),
    files: Object.values(m).flatMap((e) => e.takes ?? []),
  };
}

/** For the soundboard: decode every file in the manifest and report which failed. */
export async function decodeAll(): Promise<{ ok: number; failed: string[] }> {
  const m = await loadManifest();
  const files = Object.values(m).flatMap((e) => e.takes ?? []);
  const res = await Promise.all(files.map((f) => loadBuffer(f).then((b) => [f, !!b] as const)));
  return { ok: res.filter(([, k]) => k).length, failed: res.filter(([, k]) => !k).map(([f]) => f) };
}
