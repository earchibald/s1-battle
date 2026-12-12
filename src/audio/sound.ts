/**
 * Arena sound: a steel-works boxing hall.
 *
 * Hybrid engine. One-shots are recorded takes (generated with ElevenLabs, processed by scripts/arena-sound) played
 * round-robin with a little pitch and gain variation, often with a synthesized sub thump or transient underneath for
 * weight. Continuous sounds (saw spin, drive motors, torch, kill-saw grind, pit klaxon) are looped recordings whose
 * playback rate, filter and level track the game state. Until a sample has decoded, or if its file is missing, the
 * original synthesis (legacy.ts) plays instead, so there is never silence.
 *
 * Mix: four buses (impacts, machines, crowd, interface) into a limiter; machines and the crowd bed duck under big
 * hits; a convolution hall (generated impulse response) with a per-sound send; big hits also get a short low-passed
 * slap-back off the far wall; sounds are panned by where on the floor they happened when the caller says.
 * Crowd: a looping bed, a tension loop that builds as a machine nears destruction, and reactions at three sizes
 * (murmur, cheer, roar) plus a gasp.
 *
 * Browsers only start audio after a user gesture, so `unlock()` is called from the first click/key.
 * Every method from the original engine keeps its name and meaning; the new parameters are optional.
 */

import { LegacySynth } from "./legacy";
import { SampleBank, hallImpulse } from "./samples";

/** A point on the arena floor in sim units (metres; the floor runs -10..10 on both axes). */
export type FloorPos = { x: number; y: number };
/** Where a sound sits for the listener: pan -1 (left) .. 1 (right), near 0 (far side of the hall) .. 1 (close). */
export type Placement = { pan: number; near: number };
export type Projector = (p: FloorPos) => Placement;
export type EngineMode = "new" | "old";
type BusName = "impacts" | "machines" | "crowd" | "ui";
type WeaponKind = "hammer" | "grabber" | "flipper" | "ram";

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const dbToGain = (d: number) => Math.pow(10, d / 20);
const CENTRE: Placement = { pan: 0, near: 0.6 };
const PIT: FloorPos = { x: 0, y: 7.6 };

type PlayOpts = {
  bus: BusName;
  gain?: number;
  rate?: number;
  place?: Placement;
  /** reverb send 0..1 */
  send?: number;
  /** slap-back send 0..1 (big hits) */
  slap?: number;
  delay?: number;
  /** pitch/gain variation; off for interface sounds */
  vary?: boolean;
  lowpass?: number;
};

type LoopVoice = { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode; send: GainNode };

export class SoundEngine {
  private ctx: AudioContext | null = null;
  muted = false;
  mode: EngineMode = "new";
  private master!: GainNode;
  private meter: AnalyserNode | null = null;
  private newOut!: GainNode;
  private oldOut!: GainNode;
  private legacyIn!: GainNode;
  private buses!: Record<BusName, GainNode>;
  private machinesDuck!: GainNode;
  private bedDuck!: GainNode;
  private reverbIn!: GainNode;
  private slapIn!: GainNode;
  private legacy: LegacySynth | null = null;
  private bank = new SampleBank(`${import.meta.env.BASE_URL ?? "/"}audio/arena/`);
  private projector: Projector | null = null;
  private lastPlayed = new Map<string, number>();
  private saws = new Map<string, LoopVoice>();
  private motors = new Map<string, LoopVoice>();
  private torches = new Map<string, LoopVoice>();
  private grind: LoopVoice | null = null;
  private alarm: LoopVoice | null = null;
  private bed: LoopVoice | null = null;
  private tense: LoopVoice | null = null;
  private room: LoopVoice | null = null;
  private tension = 0;
  private bedSwell = 1;
  private reactionUntil = 0;
  private reactionSize = 0;

  constructor() {
    try {
      this.muted = localStorage.getItem("s1.muted") === "1";
    } catch {
      /* private mode */
    }
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Create/resume the context and start loading the recordings. Safe to call repeatedly; call from a user gesture. */
  unlock() {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== "running") void this.ctx.resume();
    if (this.ctx) void this.bank.load(this.ctx).then(() => this.startBeds());
  }

  /** Resolves when every recording has been fetched and decoded (or has failed). For tests and the soundboard. */
  whenLoaded(): Promise<void> {
    return this.ctx ? this.bank.load(this.ctx) : Promise.resolve();
  }

  /** Loading progress and any files that failed, for the soundboard. */
  loadState() {
    return { decoded: this.bank.decoded, expected: this.bank.expected, failed: [...this.bank.failed] };
  }

  /** Peak level (0..1) of the last ~46 ms at the output, after mute. For the soundboard's meter and headless checks. */
  level(): number {
    if (!this.meter) return 0;
    const d = new Float32Array(this.meter.fftSize);
    this.meter.getFloatTimeDomainData(d);
    let p = 0;
    for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
    return p;
  }

  /** Lets the game turn a floor position into pan and distance as seen from the current camera. */
  setProjector(fn: Projector | null) {
    this.projector = fn;
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem("s1.muted", m ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  /** A/B switch: "old" is the original synthesis exactly as it was; "new" is this engine. */
  setMode(m: EngineMode) {
    this.mode = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.oldOut.gain.setTargetAtTime(m === "old" ? 0.9 : 0, t, 0.03);
    this.newOut.gain.setTargetAtTime(m === "new" ? 1 : 0, t, 0.03);
    this.legacyIn.gain.setTargetAtTime(m === "new" ? 1 : 0, t, 0.03);
    this.legacy?.silenceContinuous();
    this.legacy?.crowdBed.gain.setTargetAtTime(m === "old" || !this.bank.has("crowd_bed") ? 1 : 0, t, 0.1);
    if (m === "old") this.silenceLoops();
  }

  private build() {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(ctx.destination);
    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 2048;
    this.master.connect(this.meter);

    // New path: buses -> newOut -> limiter -> master.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 2;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    this.newOut = ctx.createGain();
    this.newOut.gain.value = this.mode === "new" ? 1 : 0;
    this.newOut.connect(limiter).connect(this.master);

    // Old path: exactly the original master chain.
    const oldComp = ctx.createDynamicsCompressor();
    oldComp.threshold.value = -14;
    oldComp.ratio.value = 4;
    this.oldOut = ctx.createGain();
    this.oldOut.gain.value = this.mode === "old" ? 0.9 : 0;
    this.oldOut.connect(oldComp).connect(this.master);

    const bus = (level: number, via?: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = level;
      g.connect(via ?? this.newOut);
      return g;
    };
    this.machinesDuck = bus(1);
    this.bedDuck = ctx.createGain();
    const crowd = bus(0.85);
    this.bedDuck.connect(crowd);
    this.buses = { impacts: bus(1), machines: bus(0.6, this.machinesDuck), crowd, ui: bus(0.55) };

    // Hall reverb, fed by per-sound sends.
    this.reverbIn = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = hallImpulse(ctx);
    const revHp = ctx.createBiquadFilter();
    revHp.type = "highpass";
    revHp.frequency.value = 160;
    const revOut = ctx.createGain();
    revOut.gain.value = 0.42;
    this.reverbIn.connect(revHp).connect(conv).connect(revOut).connect(this.newOut);

    // Slap-back off the far wall: one dull, delayed repeat for big hits.
    this.slapIn = ctx.createGain();
    const slapDelay = ctx.createDelay(0.5);
    slapDelay.delayTime.value = 0.14;
    const slapLp = ctx.createBiquadFilter();
    slapLp.type = "lowpass";
    slapLp.frequency.value = 850;
    const slapOut = ctx.createGain();
    slapOut.gain.value = 0.32;
    this.slapIn.connect(slapDelay).connect(slapLp).connect(slapOut);
    slapOut.connect(this.buses.impacts);
    slapOut.connect(this.reverbIn);

    // The original synthesis: always available; its output goes to the old chain or (as fallback) into the new mix.
    const legacy = new LegacySynth(ctx);
    this.legacy = legacy;
    legacy.out.connect(this.oldOut);
    this.legacyIn = ctx.createGain();
    this.legacyIn.gain.value = this.mode === "new" ? 1 : 0;
    legacy.out.connect(this.legacyIn).connect(this.buses.impacts);
    this.legacyIn.connect(this.reverbIn);
  }

  // ---- plumbing ----

  private place(at?: FloorPos | null): Placement {
    if (!at) return CENTRE;
    if (this.projector) {
      const p = this.projector(at);
      return { pan: clamp(p.pan, -1, 1), near: clamp(p.near, 0, 1) };
    }
    return { pan: clamp(at.x / 10, -1, 1) * 0.6, near: clamp(0.6 - at.y / 25, 0, 1) };
  }

  /** Rate-limit a named one-shot so 30 saw sparks a second don't become a wall of noise. */
  private gate(key: string, minGap: number): boolean {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(key) ?? -1;
    if (now - last < minGap) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private get live(): boolean {
    return this.ctx !== null && this.mode === "new";
  }

  /** Play a recorded take. Returns false when there is nothing decoded to play (the caller then synthesizes). */
  private play(name: string, o: PlayOpts): boolean {
    const ctx = this.ctx;
    if (!ctx) return false;
    const buf = this.bank.next(name);
    if (!buf) return false;
    const vary = o.vary ?? true;
    const place = o.place ?? CENTRE;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (o.rate ?? 1) * (vary ? 1 + (Math.random() - 0.5) * 0.07 : 1);
    const g = ctx.createGain();
    const distance = 0.65 + 0.35 * place.near;
    g.gain.value = (o.gain ?? 1) * distance * (vary ? dbToGain((Math.random() - 0.5) * 3) : 1);
    let node: AudioNode = src;
    if (o.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = o.lowpass;
      node = node.connect(lp);
    }
    const pan = ctx.createStereoPanner();
    pan.pan.value = place.pan;
    node.connect(g).connect(pan).connect(this.buses[o.bus]);
    const send = (o.send ?? 0.2) * (1.35 - 0.6 * place.near);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      pan.connect(s).connect(this.reverbIn);
    }
    if (o.slap) {
      const s = ctx.createGain();
      s.gain.value = o.slap;
      pan.connect(s).connect(this.slapIn);
    }
    src.start(t0);
    return true;
  }

  /** A synthesized sub-bass drop under a hit: the weight a recording through small speakers tends to lose. */
  private sub(freq: number, dur: number, gain: number, place: Placement = CENTRE, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * 2.2, t0);
    o.frequency.exponentialRampToValueAtTime(freq, t0 + 0.06);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
    const pan = ctx.createStereoPanner();
    pan.pan.value = place.pan * 0.4;
    o.connect(g).connect(pan).connect(this.buses.impacts);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  /** A short bright click to sharpen a hit whose recording starts soft. */
  private snap(gain: number, place: Placement = CENTRE, freq = 3200) {
    const ctx = this.ctx;
    if (!ctx) return;
    const n = Math.floor(ctx.sampleRate * 0.03);
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n / 6));
    const src = ctx.createBufferSource();
    src.buffer = b;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    const pan = ctx.createStereoPanner();
    pan.pan.value = place.pan;
    src.connect(hp).connect(g).connect(pan).connect(this.buses.impacts);
    src.start();
  }

  /** Pull the machines and the crowd bed down for a moment so a big hit owns the room. */
  private duck(depthDb: number, hold = 0.18, release = 0.6) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const low = dbToGain(-depthDb);
    for (const g of [this.machinesDuck.gain, this.bedDuck.gain]) {
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.min(g.value, 1), t);
      g.linearRampToValueAtTime(low, t + 0.02);
      g.setValueAtTime(low, t + 0.02 + hold);
      g.setTargetAtTime(1, t + 0.02 + hold, release / 3);
    }
  }

  private loop(name: string, bus: BusName, send = 0.15): LoopVoice | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const buf = this.bank.next(name);
    if (!buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 18000;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    const s = ctx.createGain();
    s.gain.value = send;
    src.connect(filter).connect(gain).connect(pan).connect(this.buses[bus]);
    pan.connect(s).connect(this.reverbIn);
    src.start(ctx.currentTime, Math.random() * buf.duration);
    return { src, gain, filter, pan, send: s };
  }

  private silenceLoops() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const v of [...this.saws.values(), ...this.motors.values(), ...this.torches.values(), this.grind, this.alarm]) v?.gain.gain.setTargetAtTime(0, t, 0.05);
  }

  /** Crowd bed, tension loop and room tone start as soon as they have decoded. */
  private startBeds() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (!this.bed) {
      this.bed = this.loop("crowd_bed", "crowd", 0.1);
      if (this.bed) {
        this.bed.pan.disconnect();
        this.bed.pan.connect(this.bedDuck);
        this.bed.pan.connect(this.bed.send);
        this.bed.gain.gain.setTargetAtTime(0.55, t, 1.5);
        this.legacy?.crowdBed.gain.setTargetAtTime(this.mode === "old" ? 1 : 0, t, 0.5);
      }
    }
    if (!this.tense) {
      this.tense = this.loop("crowd_tense", "crowd", 0.1);
      if (this.tense) {
        this.tense.pan.disconnect();
        this.tense.pan.connect(this.bedDuck);
        this.tense.pan.connect(this.tense.send);
      }
    }
    if (!this.room) {
      this.room = this.loop("room_tone", "machines", 0);
      this.room?.gain.gain.setTargetAtTime(0.5, t, 2);
    }
  }

  private bedLevel() {
    if (!this.ctx || !this.bed) return;
    const t = this.ctx.currentTime;
    this.bed.gain.gain.setTargetAtTime(0.55 * this.bedSwell * (1 - this.tension * 0.35), t, 0.4);
    this.tense?.gain.gain.setTargetAtTime(this.tension * 0.85, t, 0.8);
  }

  // ---- continuous sounds driven from the frame loop ----

  /** Per-saw whine: pitch and level follow blade spin. A bar spinner uses the same voice lower and heavier. */
  updateSaw(id: string, spin: number, alive: boolean, biting: boolean, pitchMul = 1, at?: FloorPos) {
    if (!this.ctx) return;
    if (!this.live || !this.bank.has("saw_loop")) {
      if (this.mode === "old" || !this.bank.has("saw_loop")) this.legacy?.updateSaw(id, spin, alive, biting, pitchMul);
      return;
    }
    let v = this.saws.get(id);
    if (!v) {
      v = this.loop("saw_loop", "machines", 0.12) ?? undefined;
      if (!v) return;
      this.saws.set(id, v);
      this.legacy?.updateSaw(id, 0, false, false, pitchMul);
    }
    const t = this.ctx.currentTime;
    const heavy = pitchMul < 1;
    v.src.playbackRate.setTargetAtTime(clamp((0.3 + spin * 0.8) * (heavy ? 0.62 : 1), 0.15, 1.4), t, 0.08);
    v.filter.frequency.setTargetAtTime(500 + spin * spin * 5500 + (biting ? 6000 : 0), t, 0.05);
    const level = alive ? Math.pow(spin, 1.4) * (heavy ? 0.5 : 0.38) + (biting ? 0.25 : 0) : 0;
    v.gain.gain.setTargetAtTime(level, t, 0.06);
    if (at) v.pan.pan.setTargetAtTime(this.place(at).pan, t, 0.05);
  }

  /** Per-bot drive motor: a geared electric growl whose pitch and level follow how hard the bot is driving. */
  updateMotor(id: string, drive: number, alive: boolean, pitch: number, at?: FloorPos) {
    if (!this.ctx) return;
    if (!this.live || !this.bank.has("motor_loop")) {
      if (this.mode === "old" || !this.bank.has("motor_loop")) this.legacy?.updateMotor(id, drive, alive, pitch);
      return;
    }
    let v = this.motors.get(id);
    if (!v) {
      v = this.loop("motor_loop", "machines", 0.08) ?? undefined;
      if (!v) return;
      this.motors.set(id, v);
      this.legacy?.updateMotor(id, 0, false, pitch);
    }
    const t = this.ctx.currentTime;
    v.src.playbackRate.setTargetAtTime(clamp((pitch / 55) * (0.62 + drive * 0.75), 0.3, 2.2), t, 0.12);
    v.filter.frequency.setTargetAtTime(350 + drive * 3200, t, 0.1);
    v.gain.gain.setTargetAtTime(alive ? 0.04 + drive * 0.3 : 0, t, 0.12);
    if (at) v.pan.pan.setTargetAtTime(this.place(at).pan, t, 0.05);
  }

  /** Per-torch roar: a gas jet that opens up while the flame is on. */
  updateTorch(id: string, firing: boolean, alive: boolean, at?: FloorPos) {
    if (!this.ctx) return;
    if (!this.live || !this.bank.has("torch_loop")) {
      if (this.mode === "old" || !this.bank.has("torch_loop")) this.legacy?.updateTorch(id, firing, alive);
      return;
    }
    let v = this.torches.get(id);
    if (!v) {
      v = this.loop("torch_loop", "machines", 0.2) ?? undefined;
      if (!v) return;
      this.torches.set(id, v);
      this.legacy?.updateTorch(id, false, false);
    }
    const t = this.ctx.currentTime;
    const on = firing && alive;
    v.filter.frequency.setTargetAtTime(on ? 6000 : 900, t, 0.06);
    v.gain.gain.setTargetAtTime(on ? 0.55 : 0, t, on ? 0.03 : 0.1);
    if (at) v.pan.pan.setTargetAtTime(this.place(at).pan, t, 0.05);
  }

  /** Kill saws: grind loop level and speed follow how far they're raised. */
  updateGrind(raise: number) {
    if (!this.ctx) return;
    if (!this.live || !this.bank.has("grind_loop")) {
      if (this.mode === "old" || !this.bank.has("grind_loop")) this.legacy?.updateGrind(raise);
      return;
    }
    if (!this.grind) {
      this.grind = this.loop("grind_loop", "machines", 0.25);
      if (!this.grind) return;
      this.legacy?.updateGrind(0);
    }
    const t = this.ctx.currentTime;
    this.grind.src.playbackRate.setTargetAtTime(0.7 + raise * 0.35, t, 0.15);
    this.grind.filter.frequency.setTargetAtTime(800 + raise * 9000, t, 0.1);
    this.grind.gain.gain.setTargetAtTime(raise * 0.55, t, 0.1);
  }

  /** Pit warning klaxon on/off. */
  updateAlarm(on: boolean) {
    if (!this.ctx) return;
    if (!this.live || !this.bank.has("alarm_loop")) {
      if (this.mode === "old" || !this.bank.has("alarm_loop")) this.legacy?.updateAlarm(on);
      return;
    }
    if (!this.alarm) {
      this.alarm = this.loop("alarm_loop", "machines", 0.35);
      if (!this.alarm) return;
      this.alarm.pan.pan.value = this.place(PIT).pan;
      this.legacy?.updateAlarm(false);
    }
    this.alarm.gain.gain.setTargetAtTime(on ? 0.42 : 0, this.ctx.currentTime, on ? 0.05 : 0.15);
  }

  /** How close the closest machine is to destruction, 0 (no danger) .. 1 (on its last legs): the crowd builds with it. */
  updateTension(level: number) {
    const v = clamp(level, 0, 1);
    if (Math.abs(v - this.tension) < 0.02) return;
    this.tension = v;
    this.bedLevel();
  }

  // ---- one-shots ----

  /** Crowd reaction sized by intensity 0..1: a murmur of approval, a cheer, or a roar. */
  crowdReact(intensity: number) {
    if (!this.ctx) return;
    if (!this.live) return this.legacy?.crowdReact(intensity);
    const size = intensity < 0.5 ? 1 : intensity < 0.85 ? 2 : 3;
    const now = this.ctx.currentTime;
    // Don't stack reactions: a bigger one may cut in, a smaller one waits its turn.
    if (now < this.reactionUntil && size <= this.reactionSize) return;
    const name = size === 1 ? "crowd_murmur" : size === 2 ? "crowd_cheer" : "crowd_roar";
    if (!this.play(name, { bus: "crowd", gain: size === 1 ? 0.55 : size === 2 ? 0.85 : 1.25, send: 0.18 })) {
      this.legacy?.crowdReact(intensity);
      return;
    }
    this.reactionSize = size;
    this.reactionUntil = now + (size === 1 ? 1.2 : size === 2 ? 2 : 3);
    // the bed swells with them and settles back
    this.bedSwell = 1 + size * 0.25;
    this.bedLevel();
    window.setTimeout(() => {
      this.bedSwell = 1;
      this.bedLevel();
    }, size * 1000);
  }

  /** The whole hall draws breath: for a near thing or a machine going over the edge. */
  crowdGasp() {
    if (!this.live) return;
    if (!this.gate("gasp", 1.2)) return;
    this.play("crowd_gasp", { bus: "crowd", gain: 0.9, send: 0.2 });
  }

  sawBite(power: number, at?: FloorPos) {
    if (!this.live) return this.legacy?.sawBite(power);
    if (!this.gate("sawbite", 0.12)) return;
    const p = this.place(at);
    if (!this.play("saw_bite", { bus: "impacts", gain: 0.45 + power * 0.45, place: p, send: 0.2, rate: 0.95 + power * 0.1 })) this.legacy?.sawBite(power);
  }

  hammerWindup(at?: FloorPos) {
    if (!this.live) return this.legacy?.hammerWindup();
    if (!this.gate("windup", 0.3)) return;
    if (!this.play("hammer_windup", { bus: "machines", gain: 0.4, place: this.place(at), send: 0.15 })) this.legacy?.hammerWindup();
  }

  hammerStrike(landed: boolean, crit = false, at?: FloorPos) {
    if (!this.live) return this.legacy?.hammerStrike(landed, crit);
    const p = this.place(at);
    if (landed) {
      if (!this.play("hammer_strike", { bus: "impacts", gain: 1, place: p, send: 0.4, slap: 0.55, rate: crit ? 0.92 : 1 })) this.legacy?.hammerStrike(true, crit);
      this.sub(48, 0.55, 0.95, p);
      this.snap(0.35, p);
      this.duck(crit ? 9 : 7, 0.22, 0.8);
    } else {
      if (!this.play("hammer_miss", { bus: "impacts", gain: 0.85, place: p, send: 0.35, slap: 0.3 })) this.legacy?.hammerStrike(false);
      this.sub(42, 0.4, 0.7, p);
      this.duck(4, 0.12, 0.5);
    }
  }

  grab(at?: FloorPos) {
    if (!this.live) return this.legacy?.grab();
    const p = this.place(at);
    if (!this.play("grab", { bus: "impacts", gain: 0.85, place: p, send: 0.25 })) this.legacy?.grab();
    this.sub(70, 0.2, 0.35, p);
  }

  release(at?: FloorPos) {
    if (!this.live) return this.legacy?.release();
    if (!this.play("release", { bus: "machines", gain: 0.8, place: this.place(at), send: 0.2 })) this.legacy?.release();
  }

  crush(at?: FloorPos) {
    if (!this.live) return this.legacy?.crush();
    if (!this.gate("crush", 0.3)) return;
    if (!this.play("crush", { bus: "impacts", gain: 0.6, place: this.place(at), send: 0.15 })) this.legacy?.crush();
  }

  flip(hit: boolean, at?: FloorPos) {
    if (!this.live) return this.legacy?.flip(hit);
    const p = this.place(at);
    const fired = this.play("flip_fire", { bus: "impacts", gain: hit ? 0.7 : 0.85, place: p, send: 0.3 });
    if (hit) {
      const landed = this.play("flip_hit", { bus: "impacts", gain: 1, place: p, send: 0.4, slap: 0.4 });
      if (!fired && !landed) this.legacy?.flip(true);
      this.sub(58, 0.4, 0.8, p);
      this.snap(0.3, p, 2500);
      this.duck(6, 0.15, 0.6);
    } else {
      if (!fired) this.legacy?.flip(false);
      this.sub(75, 0.22, 0.45, p);
    }
  }

  spinnerHit(power: number, crit: boolean, at?: FloorPos) {
    if (!this.live) return this.legacy?.spinnerHit(power, crit);
    if (!this.gate("spinhit", 0.1)) return;
    const p = this.place(at);
    if (!this.play("spinner_hit", { bus: "impacts", gain: 0.6 + power * 0.4, place: p, send: 0.35, slap: power > 0.6 ? 0.35 : 0, rate: 1.05 - power * 0.1 })) this.legacy?.spinnerHit(power, crit);
    this.sub(60, 0.3, 0.4 + power * 0.4, p);
    if (power > 0.6) this.duck(4, 0.1, 0.4);
  }

  torchHit(at?: FloorPos) {
    if (!this.live) return this.legacy?.torchHit();
    if (!this.gate("torchhit", 0.25)) return;
    if (!this.play("torch_hit", { bus: "impacts", gain: 0.55, place: this.place(at), send: 0.25 })) this.legacy?.torchHit();
  }

  boost(at?: FloorPos) {
    if (!this.live) return this.legacy?.boost();
    if (!this.play("boost", { bus: "machines", gain: 1, place: this.place(at), send: 0.2 })) this.legacy?.boost();
  }

  slam(speed: number, crit: boolean, at?: FloorPos) {
    if (!this.live) return this.legacy?.slam(speed, crit);
    if (!this.gate("slam", 0.12)) return;
    const k = clamp(speed / 9, 0, 1);
    const p = this.place(at);
    if (!this.play("ram_slam", { bus: "impacts", gain: 0.55 + k * 0.45, place: p, send: 0.35, slap: k > 0.6 ? 0.45 : 0, rate: 1.08 - k * 0.12 })) this.legacy?.slam(speed, crit);
    this.sub(50, 0.4, 0.4 + k * 0.55, p);
    if (k > 0.5) this.duck(3 + k * 4, 0.15, 0.6);
  }

  /** One-shot weapon back online: a latch or valve, distinct per kind so ears can track it. */
  recharged(kind: WeaponKind, at?: FloorPos) {
    if (!this.live) return this.legacy?.recharged(kind);
    if (!this.play(`recharge_${kind}`, { bus: "machines", gain: 0.45, place: this.place(at), send: 0.12 })) this.legacy?.recharged(kind);
  }

  landing(force: number, crit = false, at?: FloorPos) {
    if (!this.live) return this.legacy?.landing(force, crit);
    const p = this.place(at);
    const f = clamp(force, 0, 1);
    if (!this.play("landing", { bus: "impacts", gain: 0.6 + f * 0.4, place: p, send: 0.35, slap: f > 0.5 ? 0.4 : 0, rate: 1.06 - f * 0.12 })) this.legacy?.landing(force, crit);
    this.sub(45, 0.45, 0.5 + f * 0.45, p);
    if (f > 0.4) this.duck(3 + f * 4, 0.12, 0.5);
  }

  wall(speed: number, at?: FloorPos) {
    if (!this.live) return this.legacy?.wall(speed);
    if (!this.gate("wall", 0.08)) return;
    const k = clamp((speed - 1) / 8, 0, 1);
    const p = this.place(at);
    if (!this.play("wall_hit", { bus: "impacts", gain: 0.3 + k * 0.7, place: p, send: 0.3, slap: k > 0.6 ? 0.3 : 0, rate: 1.12 - k * 0.2, lowpass: 2500 + k * 15000 })) this.legacy?.wall(speed);
    if (k > 0.3) this.sub(55, 0.3, 0.5 * k, p);
  }

  sawsChew(at?: FloorPos) {
    if (!this.live) return this.legacy?.sawsChew();
    if (!this.gate("chew", 0.15)) return;
    if (!this.play("saws_chew", { bus: "impacts", gain: 0.6, place: this.place(at), send: 0.2 })) this.legacy?.sawsChew();
  }

  /** A critical hit: the struck-steel ring on top of whatever the hit itself did, and the crowd up on its feet. */
  crit(at?: FloorPos) {
    if (!this.live) return this.legacy?.crit();
    const p = this.place(at);
    if (!this.play("critical", { bus: "impacts", gain: 0.8, place: p, send: 0.5, slap: 0.3 })) this.legacy?.crit();
    this.duck(6, 0.2, 0.7);
    this.crowdReact(0.6);
  }

  destroyed(at?: FloorPos) {
    if (!this.live) return this.legacy?.destroyed();
    const p = this.place(at);
    if (!this.play("destroyed", { bus: "impacts", gain: 1, place: p, send: 0.5, slap: 0.6 })) this.legacy?.destroyed();
    this.sub(36, 1.2, 1, p);
    this.snap(0.4, p, 2000);
    this.duck(10, 0.4, 1.2);
    this.tension = 0;
    this.bedLevel();
    this.crowdReact(1);
  }

  pitted(at?: FloorPos) {
    if (!this.live) return this.legacy?.pitted();
    const p = this.place(at ?? PIT);
    if (!this.play("pitted", { bus: "impacts", gain: 0.95, place: p, send: 0.5 })) this.legacy?.pitted();
    this.crowdGasp();
    this.sub(34, 0.8, 0.8, p, 1.0);
    window.setTimeout(() => this.crowdReact(0.9), 900);
  }

  pitOpen(at?: FloorPos) {
    if (!this.live) return this.legacy?.pitOpen();
    const p = this.place(at ?? PIT);
    if (!this.play("pit_open", { bus: "machines", gain: 1, place: p, send: 0.4 })) this.legacy?.pitOpen();
    this.sub(38, 0.9, 0.6, p);
    this.crowdReact(0.5);
  }

  sawsRising() {
    if (!this.live) return this.legacy?.sawsRising();
    if (!this.play("saws_rising", { bus: "machines", gain: 0.9, send: 0.3 })) this.legacy?.sawsRising();
  }

  /** Flame vent: a whump of ignition and a column of fire. */
  ventErupt(at?: FloorPos) {
    if (!this.live) return this.legacy?.ventErupt();
    if (!this.gate("vent", 0.2)) return;
    if (!this.play("vent_erupt", { bus: "machines", gain: 0.8, place: this.place(at), send: 0.3 })) this.legacy?.ventErupt();
  }

  /** Launch pad charging: pressure building under the floor. */
  padCharge(at?: FloorPos) {
    if (!this.live) return this.legacy?.padCharge();
    if (!this.play("pad_charge", { bus: "machines", gain: 0.75, place: this.place(at), send: 0.2 })) this.legacy?.padCharge();
  }

  /** Launch pad firing: an air cannon and a plate slamming up; heavier when it actually throws somebody. */
  padFire(caught: boolean, at?: FloorPos) {
    if (!this.live) return this.legacy?.padFire(caught);
    const p = this.place(at);
    if (!this.play("pad_fire", { bus: "impacts", gain: caught ? 1 : 0.6, place: p, send: 0.35, slap: caught ? 0.4 : 0 })) this.legacy?.padFire(caught);
    this.sub(55, 0.35, caught ? 0.8 : 0.4, p);
    if (caught) this.duck(5, 0.15, 0.5);
  }

  /** Shock plate charging: a mains buzz winding up. */
  shockCharge(at?: FloorPos) {
    if (!this.live) return this.legacy?.shockCharge();
    if (!this.play("shock_charge", { bus: "machines", gain: 0.7, place: this.place(at), send: 0.2 })) this.legacy?.shockCharge();
  }

  /** Shock plate discharge: a crackling arc. */
  shockFire(caught: boolean, at?: FloorPos) {
    if (!this.live) return this.legacy?.shockFire(caught);
    const p = this.place(at);
    if (!this.play("shock_fire", { bus: "impacts", gain: caught ? 1 : 0.6, place: p, send: 0.35 })) this.legacy?.shockFire(caught);
    if (caught) {
      this.sub(50, 0.3, 0.5, p);
      this.duck(4, 0.12, 0.4);
    }
  }

  countdownBeep(final: boolean) {
    if (!this.live) return this.legacy?.countdownBeep(final);
    if (final) {
      if (!this.play("countdown_go", { bus: "ui", gain: 1, send: 0.45, vary: false })) this.legacy?.countdownBeep(true);
      this.crowdReact(0.7);
    } else if (!this.play("countdown_beep", { bus: "ui", gain: 0.9, send: 0.35, vary: false })) this.legacy?.countdownBeep(false);
  }

  matchEnd() {
    if (!this.live) return this.legacy?.matchEnd();
    if (!this.play("match_end", { bus: "ui", gain: 1, send: 0.5, vary: false })) this.legacy?.matchEnd();
    this.tension = 0;
    this.bedLevel();
    this.crowdReact(1);
  }

  uiClick() {
    if (!this.live) return this.legacy?.uiClick();
    if (!this.play("ui_click", { bus: "ui", gain: 0.35, send: 0.03 })) this.legacy?.uiClick();
  }
}
