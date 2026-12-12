/**
 * The Works sound board: every one-shot as a button, every ambience bed as a toggle, a mute control.
 * `?auto=1` starts sound, decodes every file in the manifest, plays each name in turn and puts the outcome on
 * `window.__soundboardDone` for a headless check.
 */
import { AMBIENCE_NAMES, SFX_NAMES, ambience, decodeAll, isMuted, setMuted, sfx, soundLevel, soundState, soundStatus, unlockSound, useStandIns } from "../works/sound";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $("status");
const pan = $<HTMLInputElement>("pan"), rate = $<HTMLInputElement>("rate");
const errors: string[] = [];
window.addEventListener("error", (e) => errors.push(String(e.message)));
window.addEventListener("unhandledrejection", (e) => errors.push(String((e as PromiseRejectionEvent).reason)));

let bedOn: string | null = null;
const muteBtn = $<HTMLButtonElement>("mute");
const showMute = () => { muteBtn.textContent = isMuted() ? "Sound off (press for on)" : "Sound on (press for off)"; };
showMute();
muteBtn.onclick = () => { unlockSound(); setMuted(!isMuted()); showMute(); };
const standBtn = $<HTMLButtonElement>("standins");
let stand = new URLSearchParams(location.search).get("standins") === "1";
const showStand = () => { useStandIns(stand); standBtn.textContent = stand ? "Playing stand-ins (press for recordings)" : "Playing recordings (press for stand-ins)"; };
showStand();
standBtn.onclick = () => { stand = !stand; showStand(); if (bedOn) { const b = bedOn; ambience(null, { fade: 0.2 }); setTimeout(() => ambience(b, { fade: 0.5 }), 250); } };
$("unlock").onclick = () => { unlockSound(); setTimeout(() => (status.textContent = `Audio: ${soundState()}.`), 200); };

const st = await soundStatus();
const sampled = new Set(st.sampled);
status.textContent = `${st.sampled.length} names recorded, ${st.synth.length} synthesised (${st.synth.join(", ") || "none"}). ${st.files.length} files.`;

const shots = $("shots"), beds = $("beds");
for (const name of SFX_NAMES) {
  const b = document.createElement("button");
  b.className = sampled.has(name) ? "sampled" : "synth";
  b.innerHTML = `${name}<span class="tag">${sampled.has(name) ? "recorded" : "stand-in"}</span>`;
  b.onclick = () => { unlockSound(); sfx(name, { pan: Number(pan.value), rate: Number(rate.value) }); };
  shots.append(b);
}
const bedButtons: HTMLButtonElement[] = [];
for (const name of AMBIENCE_NAMES) {
  const b = document.createElement("button");
  b.className = sampled.has(name) ? "sampled" : "synth";
  b.innerHTML = `${name}<span class="tag">${sampled.has(name) ? "recorded loop" : "stand-in loop"}</span>`;
  b.onclick = () => {
    unlockSound();
    bedOn = bedOn === name ? null : name;
    ambience(bedOn, { fade: 1.5 });
    bedButtons.forEach((x) => x.classList.toggle("on", x === b && bedOn === name));
  };
  bedButtons.push(b);
  beds.append(b);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function playAll(step = 900, bedTime = 2500) {
  unlockSound();
  await wait(300);
  const decoded = await decodeAll();
  const played: string[] = [], threw: string[] = [], silent: string[] = [];
  // The loudest level seen leaving the master bus while a name plays: proof it was heard, not only called.
  const listen = async (ms: number) => {
    let peak = 0;
    const end = performance.now() + ms;
    while (performance.now() < end) { peak = Math.max(peak, soundLevel()); await wait(15); }
    return peak;
  };
  for (const name of SFX_NAMES) {
    try { sfx(name); played.push(name); } catch (e) { threw.push(`${name}: ${(e as Error).message}`); }
    status.textContent = `Playing ${name}.`;
    if ((await listen(step)) < 0.01) silent.push(name);
  }
  for (const name of AMBIENCE_NAMES) {
    try { ambience(name, { fade: 0.3 }); played.push(name); } catch (e) { threw.push(`${name}: ${(e as Error).message}`); }
    status.textContent = `Bed ${name}.`;
    if ((await listen(bedTime)) < 0.003) silent.push(name);
  }
  ambience(null, { fade: 0.3 });
  // Unknown names must be silent no-ops.
  try { sfx("no-such-sound"); ambience("no-such-bed"); } catch (e) { threw.push(`unknown: ${(e as Error).message}`); }
  const done = { audio: soundState(), standIns: stand, decoded: decoded.ok, failed: decoded.failed, played: played.length, silent, threw, errors, sampled: st.sampled.length, synth: st.synth };
  (window as unknown as { __soundboardDone: unknown }).__soundboardDone = done;
  status.textContent = `Done: ${JSON.stringify(done)}`;
  return done;
}
$("all").onclick = () => { void playAll(); };
if (new URLSearchParams(location.search).get("auto") === "1") {
  const fast = new URLSearchParams(location.search).get("fast") === "1";
  void playAll(fast ? 250 : 900, fast ? 700 : 2500);
}
