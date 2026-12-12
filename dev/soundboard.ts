/**
 * Arena soundboard: a button for every SoundEngine method, toggles for the continuous sounds, the crowd, mute and an
 * A/B switch between the original synthesis and the new engine.
 *
 *   http://localhost:5273/dev/soundboard.html          play by hand
 *   http://localhost:5273/dev/soundboard.html?auto=1   fire every method in turn; sets window.__soundboardDone
 */
import { SoundEngine, type FloorPos } from "../src/audio/sound";

type Done = { ok: boolean; fired: number; errors: string[]; load: ReturnType<SoundEngine["loadState"]>; modes: string[]; quiet: string[]; mutedLevel: number; report: unknown };
declare global {
  interface Window {
    __soundboardDone?: Done;
    __sound?: SoundEngine;
  }
}

const sound = new SoundEngine();
window.__sound = sound;
const errors: string[] = [];
window.addEventListener("error", (e) => errors.push(String(e.message)));
window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const board = $("board");
const status = $("status");
const posX = $<HTMLInputElement>("posx");
const posY = $<HTMLInputElement>("posy");
const at = (): FloorPos => ({ x: Number(posX.value), y: Number(posY.value) });
posX.oninput = () => ($("posxv").textContent = posX.value);
posY.oninput = () => ($("posyv").textContent = posY.value);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, kids: (Node | string)[] = []): HTMLElementTagNameMap[K] {
  const e: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(e, props);
  for (const k of kids) e.append(k);
  return e;
}

function slider(label: string, min: number, max: number, step: number, value: number) {
  const input = el("input", { type: "range", min: String(min), max: String(max), step: String(step), value: String(value) });
  const out = el("output", { textContent: String(value) });
  input.oninput = () => (out.textContent = input.value);
  return { node: el("label", {}, [label + " ", input, out]), get: () => Number(input.value) };
}

function check(label: string) {
  const input = el("input", { type: "checkbox" });
  return { node: el("label", {}, [input, " " + label]), get: () => input.checked };
}

/** Called every frame once started: the continuous sounds and the tension slider. */
const continuous: (() => void)[] = [];
/** Every one-shot, as [label, fire]. The auto run fires each of these. */
const shots: [string, () => void][] = [];

function section(title: string, rows: HTMLElement[]) {
  board.append(el("section", {}, [el("h2", { textContent: title }), ...rows]));
}

function shot(label: string, fire: () => void, extras: { node: HTMLElement }[] = []) {
  shots.push([label, fire]);
  const b = el("button", { textContent: label });
  b.onclick = () => {
    start();
    fire();
  };
  return el("div", { className: "row" }, [b, ...extras.map((x) => x.node)]);
}

// ---- weapons ----
{
  const power = slider("power", 0, 1, 0.05, 0.7);
  const hCrit = check("crit");
  const sPower = slider("power", 0, 1, 0.05, 0.8);
  const sCrit = check("crit");
  section("Weapons", [
    shot("sawBite", () => sound.sawBite(power.get(), at()), [power]),
    shot("hammerWindup", () => sound.hammerWindup(at())),
    shot("hammerStrike landed", () => sound.hammerStrike(true, hCrit.get(), at()), [hCrit]),
    shot("hammerStrike missed", () => sound.hammerStrike(false, false, at())),
    shot("grab", () => sound.grab(at())),
    shot("release", () => sound.release(at())),
    shot("crush", () => sound.crush(at())),
    shot("flip hit", () => sound.flip(true, at())),
    shot("flip miss", () => sound.flip(false, at())),
    shot("spinnerHit", () => sound.spinnerHit(sPower.get(), sCrit.get(), at()), [sPower, sCrit]),
    shot("torchHit", () => sound.torchHit(at())),
    shot("boost", () => sound.boost(at())),
  ]);
}

// ---- collisions ----
{
  const ramSpeed = slider("speed", 0, 9, 0.5, 7);
  const ramCrit = check("crit");
  const force = slider("force", 0, 1, 0.05, 0.8);
  const landCrit = check("crit");
  const wallSpeed = slider("speed", 1, 9, 0.5, 6);
  section("Collisions", [
    shot("slam (ram)", () => sound.slam(ramSpeed.get(), ramCrit.get(), at()), [ramSpeed, ramCrit]),
    shot("landing", () => sound.landing(force.get(), landCrit.get(), at()), [force, landCrit]),
    shot("wall", () => sound.wall(wallSpeed.get(), at()), [wallSpeed]),
    shot("crit", () => sound.crit(at())),
    shot("destroyed", () => sound.destroyed(at())),
    shot("pitted", () => sound.pitted(at())),
  ]);
}

// ---- recharge ----
section("Weapon back online", [
  shot("recharged hammer", () => sound.recharged("hammer", at())),
  shot("recharged grabber", () => sound.recharged("grabber", at())),
  shot("recharged flipper", () => sound.recharged("flipper", at())),
  shot("recharged ram", () => sound.recharged("ram", at())),
]);

// ---- hazards ----
{
  const padCaught = check("caught");
  const shockCaught = check("caught");
  section("Hazards", [
    shot("pitOpen", () => sound.pitOpen()),
    shot("sawsRising", () => sound.sawsRising()),
    shot("sawsChew", () => sound.sawsChew(at())),
    shot("ventErupt", () => sound.ventErupt(at())),
    shot("padCharge", () => sound.padCharge(at())),
    shot("padFire", () => sound.padFire(padCaught.get(), at()), [padCaught]),
    shot("shockCharge", () => sound.shockCharge(at())),
    shot("shockFire", () => sound.shockFire(shockCaught.get(), at()), [shockCaught]),
  ]);
}

// ---- match and interface ----
section("Match", [
  shot("countdownBeep", () => sound.countdownBeep(false)),
  shot("countdownBeep final", () => sound.countdownBeep(true)),
  shot("matchEnd", () => sound.matchEnd()),
  shot("uiClick", () => sound.uiClick()),
]);

// ---- crowd ----
{
  const intensity = slider("intensity", 0, 1, 0.05, 0.6);
  const tension = slider("tension", 0, 1, 0.05, 0);
  section("Crowd", [
    shot("crowdReact 0.3 (murmur)", () => sound.crowdReact(0.3)),
    shot("crowdReact 0.6 (cheer)", () => sound.crowdReact(0.6)),
    shot("crowdReact 1 (roar)", () => sound.crowdReact(1)),
    shot("crowdReact", () => sound.crowdReact(intensity.get()), [intensity]),
    shot("crowdGasp", () => sound.crowdGasp()),
    el("div", { className: "row" }, [tension.node]),
  ]);
  continuous.push(() => sound.updateTension(tension.get()));
}

// ---- continuous ----
function toggle(label: string) {
  const b = el("button", { textContent: label });
  let on = false;
  b.onclick = () => {
    start();
    on = !on;
    b.classList.toggle("on", on);
  };
  return { node: b, get: () => on, set: (v: boolean) => ((on = v), b.classList.toggle("on", v)) };
}
const saw = toggle("saw");
const spin = slider("spin", 0, 1, 0.05, 1);
const biting = check("biting");
const bar = check("bar spinner");
const motor = toggle("motor");
const drive = slider("drive", 0, 1, 0.05, 0.6);
const pitch = slider("pitch", 40, 70, 1, 55);
const torch = toggle("torch");
const grind = toggle("kill-saw grind");
const raise = slider("raise", 0, 1, 0.05, 1);
const alarm = toggle("pit klaxon");
section("Continuous", [
  el("div", { className: "row" }, [saw.node, spin.node, biting.node, bar.node]),
  el("div", { className: "row" }, [motor.node, drive.node, pitch.node]),
  el("div", { className: "row" }, [torch.node]),
  el("div", { className: "row" }, [grind.node, raise.node]),
  el("div", { className: "row" }, [alarm.node]),
]);
continuous.push(() => {
  sound.updateSaw("board-saw", saw.get() ? spin.get() : 0, saw.get(), biting.get(), bar.get() ? 0.55 : 1, at());
  sound.updateMotor("board-motor", motor.get() ? drive.get() : 0, motor.get(), pitch.get(), at());
  sound.updateTorch("board-torch", torch.get(), true, at());
  sound.updateGrind(grind.get() ? raise.get() : 0);
  sound.updateAlarm(alarm.get());
});

// ---- header controls ----
let started = false;
function start() {
  sound.unlock();
  if (started) return;
  started = true;
  $("start").classList.add("on");
  const tick = () => {
    for (const f of continuous) f();
    const l = sound.loadState();
    status.textContent = `${sound.ready ? "running" : "starting"} · samples ${l.decoded}/${l.expected}${l.failed.length ? ` · ${l.failed.length} failed` : ""} · ${sound.mode} · out ${(20 * Math.log10(Math.max(1e-5, sound.level()))).toFixed(0)} dB`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
$("start").onclick = start;
$("runall").onclick = () => void runAll(450);
const setMode = (m: "new" | "old") => {
  start();
  sound.setMode(m);
  $("modeNew").classList.toggle("on", m === "new");
  $("modeOld").classList.toggle("on", m === "old");
};
$("modeNew").onclick = () => setMode("new");
$("modeOld").onclick = () => setMode("old");
$("mute").onclick = () => {
  start();
  sound.setMuted(!sound.muted);
  $("mute").classList.toggle("on", sound.muted);
};
$("mute").classList.toggle("on", sound.muted);


const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Highest output level seen over `ms`. */
async function peakOver(ms: number) {
  let p = 0;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    p = Math.max(p, sound.level());
    await wait(15);
  }
  return p;
}

type ShotLevel = { label: string; peak: number };
async function runAll(gap: number) {
  start();
  const levels: ShotLevel[] = [];
  for (const [label, fire] of shots) {
    try {
      fire();
    } catch (e) {
      errors.push(`${label}: ${(e as Error).message}`);
    }
    levels.push({ label, peak: await peakOver(gap) });
  }
  return levels;
}

async function auto() {
  start();
  await sound.whenLoaded();
  const report: Record<string, { baseline: number; shots: ShotLevel[]; continuous: number }> = {};
  for (const m of ["new", "old"] as const) {
    setMode(m);
    await wait(1500);
    const baseline = await peakOver(600);
    const shotLevels = await runAll(m === "new" ? 350 : 250);
    await wait(1500);
    for (const t of [saw, motor, torch, grind, alarm]) t.set(true);
    const cont = await peakOver(1500);
    for (const t of [saw, motor, torch, grind, alarm]) t.set(false);
    await wait(300);
    report[m] = { baseline, shots: shotLevels, continuous: cont };
  }
  setMode("new");
  sound.setMuted(true);
  await wait(300);
  const mutedLevel = await peakOver(300);
  sound.setMuted(false);
  const load = sound.loadState();
  const quiet = Object.entries(report).flatMap(([m, r]) => r.shots.filter((s) => s.peak < Math.max(0.02, r.baseline * 1.25)).map((s) => `${m}:${s.label}`));
  const fired = Object.values(report).reduce((n, r) => n + r.shots.length, 0);
  window.__soundboardDone = {
    ok: errors.length === 0 && load.failed.length === 0 && load.decoded === load.expected && mutedLevel < 0.001,
    fired,
    errors,
    load,
    modes: Object.keys(report),
    quiet,
    mutedLevel,
    report,
  } as Done;
  status.textContent += " · auto run done";
}

if (new URLSearchParams(location.search).get("auto") === "1") void auto();
