/**
 * Recorded arena sounds: loads public/audio/arena/manifest.json lazily (after the context is unlocked), decodes the
 * takes a few at a time, and hands out buffers round-robin so a repeated event never plays the same take twice running.
 * Anything not yet decoded (or missing) simply isn't `has()`, and the engine falls back to synthesis.
 */

export type SoundRole = "impact" | "machine" | "interface" | "crowd" | "room";
type ManifestEntry = { role: SoundRole; loop: boolean; files: string[] };
type Manifest = { sounds: Record<string, ManifestEntry> };

/** Decode order: what the first seconds of a match need, then the rest. */
const PRIORITY = [
  "crowd_bed", "room_tone", "ui_click", "countdown_beep", "countdown_go", "motor_loop", "saw_loop", "hammer_strike", "wall_hit",
  "ram_slam", "spinner_hit", "saw_bite", "flip_fire", "flip_hit", "landing", "grab", "crowd_murmur", "crowd_cheer", "crowd_roar",
];

export class SampleBank {
  private buffers = new Map<string, AudioBuffer[]>();
  private last = new Map<string, number>();
  private manifest: Manifest | null = null;
  private loading: Promise<void> | null = null;
  readonly failed: string[] = [];
  expected = 0;
  decoded = 0;

  constructor(private base: string) {}

  has(name: string): boolean {
    return (this.buffers.get(name)?.length ?? 0) > 0;
  }

  names(): string[] {
    return this.manifest ? Object.keys(this.manifest.sounds) : [];
  }

  /** Next take for `name`, never the same one twice in a row when there is a choice. */
  next(name: string): AudioBuffer | null {
    const list = this.buffers.get(name);
    if (!list || list.length === 0) return null;
    if (list.length === 1) return list[0];
    const prev = this.last.get(name) ?? -1;
    let i = Math.floor(Math.random() * (list.length - 1));
    if (i >= prev) i++;
    this.last.set(name, i);
    return list[i];
  }

  load(ctx: BaseAudioContext): Promise<void> {
    if (!this.loading) this.loading = this.run(ctx);
    return this.loading;
  }

  private async run(ctx: BaseAudioContext) {
    try {
      const res = await fetch(this.base + "manifest.json");
      if (!res.ok) throw new Error(`manifest ${res.status}`);
      this.manifest = (await res.json()) as Manifest;
    } catch (e) {
      this.failed.push(`manifest: ${(e as Error).message}`);
      return;
    }
    const jobs: { name: string; file: string; loop: boolean }[] = [];
    const names = Object.keys(this.manifest.sounds).sort((a, b) => rank(a) - rank(b));
    for (const name of names) {
      const e = this.manifest.sounds[name];
      for (const file of e.files) jobs.push({ name, file, loop: e.loop });
    }
    this.expected = jobs.length;
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        try {
          const res = await fetch(this.base + job.file);
          if (!res.ok) throw new Error(String(res.status));
          let buf = await ctx.decodeAudioData(await res.arrayBuffer());
          if (job.loop) buf = trimPadding(ctx, buf);
          const list = this.buffers.get(job.name) ?? [];
          list.push(buf);
          this.buffers.set(job.name, list);
          this.decoded++;
        } catch (e) {
          this.failed.push(`${job.file}: ${(e as Error).message}`);
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }
}

function rank(name: string): number {
  const i = PRIORITY.indexOf(name);
  return i < 0 ? PRIORITY.length : i;
}

/** MP3 encoders pad the start and end with silence; a loop must not include it or it clicks/gaps at the seam. */
function trimPadding(ctx: BaseAudioContext, buf: AudioBuffer): AudioBuffer {
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const loud = (i: number) => chans.some((d) => Math.abs(d[i]) > 1e-4);
  let a = 0;
  let b = buf.length - 1;
  while (a < b && !loud(a)) a++;
  while (b > a && !loud(b)) b--;
  if (a === 0 && b === buf.length - 1) return buf;
  const out = ctx.createBuffer(buf.numberOfChannels, b - a + 1, buf.sampleRate);
  chans.forEach((d, c) => out.copyToChannel(d.subarray(a, b + 1), c));
  return out;
}

/**
 * A synthetic impulse response for a large steel-and-concrete hall: a few hard early reflections, then a dense tail
 * about 2.3 s long that darkens as it decays (high frequencies die first in a big room).
 */
export function hallImpulse(ctx: BaseAudioContext, seconds = 2.6, rt60 = 2.3): AudioBuffer {
  const sr = ctx.sampleRate;
  const n = Math.floor(seconds * sr);
  const ir = ctx.createBuffer(2, n, sr);
  const pre = Math.floor(0.018 * sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    // early reflections off the walls and the steel barriers
    for (let k = 0; k < 14; k++) {
      const t = 0.012 + Math.random() * 0.09;
      const i = Math.floor(t * sr);
      d[i] += (Math.random() < 0.5 ? -1 : 1) * (0.7 - t * 4) * (0.6 + Math.random() * 0.4);
    }
    // late tail: decaying noise through a one-pole lowpass whose cutoff falls over time
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp((-6.9 * t) / rt60) * Math.min(1, t / 0.04);
      const cutoff = 9000 * Math.exp(-t * 1.4) + 900;
      const a = 1 - Math.exp((-2 * Math.PI * cutoff) / sr);
      lp += a * ((Math.random() * 2 - 1) - lp);
      d[i] += lp * env * 0.5;
    }
  }
  return ir;
}
