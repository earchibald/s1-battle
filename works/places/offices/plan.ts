/**
 * The Offices: planning a turn, for the screen. DOM-free helpers moved out of view.ts unchanged: where each beat puts you, what
 * harms you there, the acts on offer with their keys, what stands at each spot, and who stands where on each beat.
 */
import * as E from "./model";
import type { Act, BotAct, Machine, Person, Room, Visit } from "./model";
import * as N from "./night";
import { blindSpots } from "./policy";

/** The beats pencilled in, the tender's act, and the beat chosen for the tender before its act is. */
export interface Draft { me: (Act | null)[]; bot: BotAct | null; botBeat: number | null }

export const M_COL: Record<string, string> = { "floor polisher": "#e2694f", "mail cart": "#f09a4a", "franking machine": "#d96fa8", shredder: "#b58cf0", commissionaire: "#6fb7e6" };
export const M_DOES: Record<string, string> = { knock: "knocks you flat", take: "takes a paper from your hand", shut: "blocks what it stands by" };

// ---- the turn being planned

export function resolved(p: Person, d: Draft): Act[] {
  const out: Act[] = [];
  for (let c = 0; c < 3; c++) {
    const prevHide = c === 0 ? p.cover !== null : out[c - 1]![0] === "hide";
    out.push(d.me[c] ?? [prevHide ? "hide" : "stay", null]);
  }
  return out;
}
export interface Step { act: Act; spot: number; cover: string | null; entering: boolean }
/** Where each beat's act puts you, as far as the screen can know. */
export function project(s: Visit, p: Person, acts: Act[]): Step[] {
  const room = s.rooms[p.room]!;
  let spot = p.spot, cover = p.cover;
  return acts.map((act, c) => {
    const [v, tg] = act, t = E.thing(room, tg);
    let entering = false;
    if (v === "hide") {
      const cv = cover && (tg === null || tg === cover) ? room.cover.find((x) => x.name === cover) : (room.cover.find((x) => x.name === tg) ?? room.cover[0]);
      if (cv) { entering = cover !== cv.name; cover = cv.name; spot = cv.spot; } else cover = null;
    } else {
      cover = null;
      if (["read", "search", "operate", "stamp", "sign"].includes(v) && t && t.t !== "machine") spot = t.spot;
      else if (v === "memo") spot = E.boxesOf(room).find((b) => b.name === "director's desk")?.spot ?? spot;
      else if (v === "take") spot = E.findNamed(room.floor, tg)?.spot ?? 1;
      else if (v === "shoulder") spot = room.spots.length - 1;
      else if (v === "feed" && t && t.t === "machine") spot = s.known[`${p.room}:${t.name}:c${c}`] ?? spot;
      else if (v === "stay" && tg !== null && room.spots.includes(tg)) spot = room.spots.indexOf(tg);
    }
    return { act, spot, cover, entering };
  });
}
export interface Hazard { text: string; bad: boolean; unsure?: boolean }
export function hazards(s: Visit, p: Person, steps: Step[], bot: BotAct | null): Hazard[][] {
  const room = s.rooms[p.room]!, wm = E.wmIn(s, p.room) && s.book ? s.wmRound.map((x) => Math.min(x, room.spots.length - 1)) : null;
  return steps.map((st, c) => {
    const out: Hazard[] = [];
    if (wm && wm[c] === st.spot && (st.cover === null || st.entering)) out.push({ text: st.entering ? "torch on that cover as you get in: SHOWN OUT" : "under his torch: SHOWN OUT", bad: true });
    if (st.cover !== null) return out;
    for (const m of E.liveMachines(room)) {
      const k = s.known[`${p.room}:${m.name}:c${c}`];
      // A round not known: the knocking machines are warned of below, spot by spot, as the careful caller reckons them.
      if (k === undefined) { if (m.kind === "take" && p.hands.some((a) => a.paper)) out.push({ text: `${m.name}: round not known, it may take a paper`, bad: false, unsure: true }); continue; }
      // A machine running rough is one spot off its round on one beat of the three: the spots beside it are not safe.
      if (k !== undefined && Math.abs(k - st.spot) === 1 && room.rough === m.name && E.lampIn(s, p.room) >= E.LAMP_ROUGH && !(bot && bot[1] === "hold" && bot[2] === m.name && bot[0] === c)) {
        if (m.kind === "knock" || (m.kind === "take" && p.hands.some((a) => a.paper))) out.push({ text: `${m.name} running rough: it may come through here`, bad: false, unsure: true });
        continue;
      }
      if (k === undefined || k !== st.spot) continue;
      if (bot && bot[0] === c && bot[1] === "hold" && bot[2] === m.name && p.tender.motors >= m.push) { out.push({ text: `tender holds the ${m.name}`, bad: false }); continue; }
      if (m.kind === "shut") { if (["search", "stamp", "sign", "shoulder", "memo"].includes(st.act[0])) out.push({ text: "commissionaire in the way: BLOCKED", bad: true }); continue; }
      if (bot && bot[0] === c && bot[1] === "shield" && (bot[2] ?? p.name) === p.name && p.tender.took < p.tender.plating) { out.push({ text: `tender takes the ${m.name}`, bad: false }); continue; }
      if (m.kind === "take") { if (p.hands.some((a) => a.paper)) out.push({ text: "shredder takes a paper from your hand", bad: true }); continue; }
      out.push({ text: `${m.name}: KNOCKED FLAT`, bad: true });
    }
    // After a noise, or on a floor with nothing posted: where a knocking machine may be standing unseen on this beat.
    let blind: number[] = [];
    try { blind = blindSpots(s, p.room, c); } catch { blind = []; }
    if (blind.includes(st.spot) && !(bot && bot[0] === c && (bot[1] === "hold" || (bot[1] === "shield" && (bot[2] ?? p.name) === p.name)))) out.push({ text: "a unit may be here: its round is not known", bad: false, unsure: true });
    return out;
  });
}
export const actText = (a: Act, room: Room, p: Person): string => {
  const [v, tg] = a, named = tg && tg.startsWith("#") ? (E.findNamed([...room.floor, ...E.carried(p)], tg)?.name ?? "it") : tg;
  if (v === "stay") return tg ? `stand at the ${tg}` : "stand where you are";
  if (v === "hide") return tg ? `hide: ${tg}` : "hide";
  if (v === "operate") return "punch the clock";
  if (v === "shoulder") return "shoulder the far door";
  if (v === "memo") return `stamp ${named} at the desk`;
  if (v === "help") return tg === "you" || tg === p.name ? "help your tender" : `help ${tg}'s tender`;
  return `${v} ${named}`;
};
export const botText = (b: BotAct, p: Person, room: Room): string => {
  const [, v, tg] = b, named = tg && tg.startsWith("#") ? (E.findNamed(room.floor, tg)?.name ?? "it") : tg;
  if (v === "shield") return !tg || tg === p.name ? "shield you" : `shield ${tg}`;
  if (v === "hold") return `hold the ${tg}`;
  if (v === "lift") return "lift a pass key off his belt";
  if (v === "tool") return p.tender.tool === "horn" ? `horn: send him to room ${tg}` : `${p.tender.tool} the ${named === "door" ? "far door" : named}`;
  if (v === "force") return `force the ${named === "door" ? "far door" : named}`;
  return `carry ${named}`;
};

export type Group = "take" | "seal" | "move" | "hide";
export const GROUPS: [Group, string][] = [["take", "Search and take"], ["seal", "Seals"], ["move", "Move, and clear the way"], ["hide", "Wait and hide"]];
export const GROUP_OF: Record<string, Group> = { search: "take", read: "take", take: "take", sign: "seal", stamp: "seal", operate: "seal", memo: "seal", stay: "move", shoulder: "move", feed: "move", help: "move", hide: "hide" };
/**
 * One letter for each kind of act, the same all night and every night (W is the whistle, and is never one). Where a room has
 * two of a kind, the letter pressed again at once moves that beat on to the next of them: the second is shown "ss".
 */
export const ACT_KEY: Record<E.Verb, string> = { search: "s", read: "r", take: "t", sign: "g", stamp: "m", operate: "p", memo: "d", feed: "f", shoulder: "o", help: "e", hide: "h", stay: "a" };
export const BOT_KEY: Record<E.BotVerb, string> = { shield: "i", hold: "l", force: "x", tool: "u", carry: "c", lift: "k" };
/** How soon the same letter again counts as "the next of that kind" rather than a fresh press. */
export const CYCLE_MS = 1600;
/** The n-th of a kind is its letter with n written small after it: press the letter n times running. */
export const SUP = ["", "", "\u00b2", "\u00b3", "\u2074", "\u2075", "\u2076", "\u2077", "\u2078", "\u2079"];
export const keyLabel = (k: string, n: number): string => (n <= 1 ? k : `${k}${SUP[n] ?? `^${n}`}`);
export interface Keyed { key: string; letter: string; nth: number }
export function numberKeys<T extends Keyed>(xs: T[]): T[] {
  const seen: Record<string, number> = {};
  for (const o of xs) { o.nth = seen[o.letter] = (seen[o.letter] ?? 0) + 1; o.key = keyLabel(o.letter, o.nth); }
  return xs;
}
export interface Opt extends Keyed { label: string; hint?: string; act: Act; group: Group; hopeless?: boolean }
export function personOptions(s: Visit, p: Person, q: Person | null = null): Opt[] {
  const room = s.rooms[p.room]!, out: Opt[] = [];
  const add = (label: string, act: Act, hint?: string) => out.push({ key: "", letter: ACT_KEY[act[0]], nth: 0, label, act, hint, group: GROUP_OF[act[0]] ?? "move" });
  for (const t of room.things) {
    if (t.t === "box") {
      const left = t.layers.length - t.searched;
      if (!t.open) {
        if (t.wants.includes("two") && !t.sigs.includes(p.name) && t.sigs.length < 2) add(`sign ${t.name}`, ["sign", t.name], t.pair ? (t.sigs.length ? `${t.sigs[0]}'s signature is on it: yours opens it` : q ? `${q.name} signs it beside you` : "it wants a second name on the docket as well") : q && !t.sigs.includes(q.name) ? `your signature; ${q.name} signs it beside you` : "your signature on the seal");
        const stampUse = (t.wants.includes("stamp") && !t.stamped) || (t.wants.includes("two") && !t.pair && t.sigs.length < 2 && !t.sigs.includes("a counter-stamp"));
        if (stampUse) add(`stamp ${t.name}`, ["stamp", t.name], E.stampsOf(p) ? "uses a stamp" : "you have no stamp yet");
      }
      if (left > 0) add(`search ${t.name}`, ["search", t.name], t.open ? E.num(left, "drawer") : "sealed: opens only if the seal is finished first");
    } else if (t.t === "read") add(`read ${t.name}`, ["read", t.name], `the ${t.of}'s round`);
    else if (t.t === "clock") add("punch the time clock", ["operate", t.name], "the strongroom's seal wants it");
  }
  for (const a of room.floor) add(`take ${E.worth(a)}`, ["take", `#${a.id}`], `on the floor at ${E.atThe(room, a.spot ?? 1)}`);
  if (room.kind === "back office") for (const a of E.carried(p).filter((x) => x.memo && !x.stamped)) add(`stamp ${a.name} at the desk`, ["memo", `#${a.id}`], `${N.MEMO[a.memo!].title}: uses a stamp`);
  if (E.cardsOf(p)) for (const m of E.liveMachines(room)) add(`feed the ${m.name}`, ["feed", m.name], "uses a punch card: it leaves for good");
  // With a neighbour in the room, a shoulder is two shoulders, and a beat spent helping their tender is a beat they help too.
  const withQ = q && q.out === null && q.room === p.room ? q : null;
  if (room.door && !E.hasKey(s, p.room)) add(withQ ? `shoulder the far door with ${withQ.name}` : "shoulder the far door", ["shoulder", "door"], `LOUD: adds ${withQ ? 2 : 1} against force ${room.door.force}`);
  const forceable = (room.door && !E.hasKey(s, p.room)) || E.boxesOf(room).some((b) => !b.open && b.brute.force !== undefined && !b.wants.includes("two"));
  if (forceable && p.tender.motors > 0) add("help your tender", ["help", "you"], "adds 1 to your tender's force or jack on that beat");
  if (forceable && withQ) {
    const t = withQ.tender, base = t.tool === "jack" && t.uses > 0 ? t.motors + 2 : t.motors, against = room.door && !E.hasKey(s, p.room) ? `the far door, force ${room.door.force}` : "the strongbox";
    add(`help ${withQ.name}'s ${t.name}`, ["help", withQ.name], `${withQ.name}'s ${t.name} ${t.tool === "jack" && t.uses > 0 ? "jacks" : "forces"} ${against} on that beat, ${withQ.name} helping too: ${base + 2} in all`);
  }
  for (const cv of room.cover) add(`hide: ${cv.name}`, ["hide", cv.name], `cover at ${E.atThe(room, cv.spot)}`);
  for (const sp of room.spots) add(`stand at the ${sp}`, ["stay", sp]);
  // Shown a group at a time; within a kind, numbered in that order.
  const order = GROUPS.map(([g]) => g);
  out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  return numberKeys(out);
}
/** What a machine running rough means for this turn, in this room and the rooms next door. The lamp has to be strong enough to show it. */
export function roughLines(s: Visit, p: Person): string[] {
  const room = s.rooms[p.room]!, lamp = E.lampIn(s, p.room), out: string[] = [];
  if (lamp < E.LAMP_ROUGH) {
    if (E.liveMachines(room).length) out.push(`The ${p.tender.name}'s lamp (${lamp}) does not show which unit is running rough on this visit; that takes lamp ${E.LAMP_ROUGH}. Any unit here may be one spot off its posted round on one beat of the turn, so a spot next to a unit is a risk.`);
    return out;
  }
  if (room.rough && E.liveMachines(room).some((m) => m.name === room.rough)) {
    out.push(`RUNNING ROUGH THIS TURN: the ${room.rough} in this room, marked "rough" in the beats. On one beat of the three it will be one spot to either side of its posted round. Keep two spots clear of it on every beat, or be in cover. Your tender can hold it or shield you for one beat only.`);
  }
  for (const j of [...room.exits, ...(room.back !== null ? [room.back] : [])]) {
    const r = s.rooms[j]!;
    if (r.rough && E.liveMachines(r).some((m) => m.name === r.rough)) out.push(`Next door, in room ${j}, the ${r.name}, the ${r.rough} is running rough: the same holds for your first turn there.`);
  }
  return out;
}
export interface BotOpt extends Keyed { label: string; hint?: string; verb: E.BotVerb; target: string | null; hopeless?: boolean }
export function tenderOptions(s: Visit, p: Person): BotOpt[] {
  const room = s.rooms[p.room]!, t = p.tender, out: BotOpt[] = [];
  const add = (o: Omit<BotOpt, keyof Keyed>) => out.push({ ...o, key: "", letter: BOT_KEY[o.verb], nth: 0 });
  const loud = t.silent > 0 ? `quiet (tread ${t.silent})` : "LOUD";
  const plating = t.took < t.plating ? `plating ${t.plating - t.took} left` : "no plating left";
  for (const name of E.shieldable(s, p)) add({ label: name === p.name ? "shield you" : `shield ${name}`, verb: "shield", target: name, hint: plating, hopeless: t.took >= t.plating });
  for (const m of E.liveMachines(room)) add({ label: `hold the ${m.name}`, verb: "hold", target: m.name, hint: t.motors > m.push ? "holds it, no plating used" : t.motors === m.push ? "holds it, uses a plating" : `force ${t.motors} against push ${m.push}: shoved aside`, hopeless: t.motors < m.push });
  const door = room.door && !E.hasKey(s, p.room) ? room.door : null;
  if (door) add({ label: "force the far door", verb: "force", target: "door", hint: `force ${t.motors} against ${door.force}, ${loud}` });
  for (const b of E.boxesOf(room)) if (!b.open && b.brute.force !== undefined) add({ label: `force the ${b.name}`, verb: "force", target: b.name, hint: `force ${t.motors} against ${b.brute.force}, ${loud}; the packet pays nobody`, hopeless: t.motors < b.brute.force });
  if (t.tool && t.uses > 0) {
    if (t.tool === "saw") {
      if (door) add({ label: "saw the far door", verb: "tool", target: "door", hint: `1 of ${t.uses} cuts, ${loud}` });
      for (const b of E.boxesOf(room)) if (!b.open && b.brute.cut !== undefined) add({ label: `saw the ${b.name}`, verb: "tool", target: b.name, hint: `cut ${b.cuts + 1} of ${b.brute.cut}, ${loud}` + (b.wage ? "; the packet pays nobody" : "") });
    } else if (t.tool === "jack") {
      if (door) add({ label: "jack the far door", verb: "tool", target: "door", hint: `force ${t.motors + E.JACK} against ${door.force}, silent` });
      for (const b of E.boxesOf(room)) if (!b.open && b.brute.force !== undefined) add({ label: `jack the ${b.name}`, verb: "tool", target: b.name, hint: `force ${t.motors + E.JACK} against ${b.brute.force}, silent`, hopeless: t.motors + E.JACK < b.brute.force });
    }
  }
  for (const r of E.hornRooms(s, p)) add({ label: `horn: send him to room ${r}`, verb: "tool", target: String(r), hint: `he goes to room ${r}, the ${s.rooms[r]!.name}, and listens there ${E.num(E.HORN_LISTEN, "tick")}; ${E.num(t.uses, "blast")} left` });
  for (const a of room.floor.filter((x) => x.hands === 1)) add({ label: `carry ${E.worth(a)}`, verb: "carry", target: `#${a.id}`, hint: `frame ${t.load.length} of ${t.frame}`, hopeless: t.load.length >= t.frame });
  // Offered only with the watchman in the room: there is nobody else to lift a key from.
  if (E.wmIn(s, p.room)) add({ label: "lift a pass key off his belt", verb: "lift", target: null, hopeless: t.silent <= 0,
    hint: `a pass key opens any one shut door, once. ${t.silent > 0 ? `Quiet: uses 1 of ${t.silent} tread` : "No tread left: the keys jingle and his torch comes to your spot"}` });
  return numberKeys(out);
}

// ---- the room: a board of spots, and the three beats under them

/** One thing standing at a spot: its name, its state in a line or two, and the target its acts name (a floor article by `#id`). */
export interface SpotThing { kind: "box" | "read" | "clock" | "floor"; name: string; target: string; lines: [string, string][]; tip: string }
export function spotThings(s: Visit, p: Person, idx: number, sp: number): SpotThing[] {
  const room = s.rooms[idx]!, out: SpotThing[] = [];
  for (const t of room.things) {
    if (t.t === "machine" || t.spot !== sp) continue;
    if (t.t === "box") {
      const left = t.layers.length - t.searched, lines: [string, string][] = [];
      let more = "";
      if (!t.open) {
        const need = E.missing(s, idx, t).map((m) => (m.startsWith("this room") ? "clock" : m.startsWith("two") ? `names ${t.sigs.length}/2` : "stamp"));
        lines.push([`SEALED: wants ${need.join(", ")}`, "ofc-amb"]);
        const alt = [t.brute.cut !== undefined ? `saw ${t.cuts}/${t.brute.cut}` : "", t.brute.force !== undefined ? `force ${t.brute.force}` : ""].filter(Boolean).join(", ");
        more = `${t.wage ? `wage packet ${E.cr(t.wage)}; ` : ""}${t.pair ? (t.sigs.length ? `${t.sigs[0] === p.name ? "you have" : `${t.sigs[0]} has`} signed: one more name opens it` : "two names on the docket only") : alt ? `or ${alt}` : "no tool opens it"}`;
        lines.push([more, "ofc-s"]);
      } else lines.push([left > 0 ? `${E.num(left, "drawer")} left` : "empty", left > 0 ? "ofc-good" : "ofc-s"]);
      out.push({ kind: "box", name: t.name, target: t.name, lines, tip: `The ${t.name}: ${lines.map(([l]) => l).join("; ")}.` });
    } else if (t.t === "read") out.push({ kind: "read", name: t.name, target: t.name, lines: [[`${SHORT_NAME[t.of] ?? t.of}'s round${t.read ? ", read" : ""}`, "ofc-s"]], tip: `The ${t.name}: read, it shows the ${t.of}'s round.` });
    else out.push({ kind: "clock", name: "time clock", target: t.name, lines: [[t.punched.length ? "punched" : "not punched", t.punched.length ? "ofc-good" : "ofc-amb"]], tip: "The room's time clock: the strongroom's seal wants it punched." });
  }
  for (const a of room.floor.filter((f) => (f.spot ?? 1) === sp)) out.push({ kind: "floor", name: E.worth(a), target: `#${a.id}`, lines: [["on the floor", "ofc-s"]], tip: `On the floor: ${E.worth(a)}.` });
  return out;
}
/** Who and what stands on each spot on each beat: [spot][beat] -> the things there. */
export interface BeatCell { who: "you" | "tnd" | "pal" | "torch" | "maybe" | "mach"; text: string; bad?: boolean; name?: string; kind?: Machine["kind"]; guess?: boolean; held?: boolean; rough?: boolean }
export function beatCells(s: Visit, p: Person, steps: Step[], hz: Hazard[][], bot: BotAct | null, mate: { q: Person; steps: Step[] | null } | null): BeatCell[][][] {
  const idx = p.room, room = s.rooms[idx]!, n = room.spots.length;
  const cells: BeatCell[][][] = room.spots.map(() => [[], [], []]);
  const at = (sp: number, c: number, x: BeatCell) => { if (sp >= 0 && sp < n) cells[sp]![c]!.push(x); };
  const wm = E.wmIn(s, idx) && s.book ? s.wmRound.map((x) => Math.min(x, n - 1)) : null;
  const prior: Record<string, number[]> = { "mail cart": [0, 1, 2], "floor polisher": room.kind === "back office" ? [1, 2] : [1, 2, 3], shredder: [2, 3], "franking machine": [1, 2], commissionaire: [3, 4] };
  for (let c = 0; c < 3; c++) {
    const st = steps[c]!, bad = hz[c]!.some((z) => z.bad);
    at(st.spot, c, { who: "you", text: st.cover && !st.entering ? `YOU, in the ${st.cover}` : "YOU", bad });
    const ms = mate?.steps?.[c];
    // The partner, and what they do on the beat: "pim: sign", "pim, hid".
    if (mate && ms) at(ms.spot, c, { who: "pal", text: `${mate.q.name.split(" ")[0]}${ms.cover && !ms.entering ? ", hid" : ms.act[0] === "stay" || ms.act[0] === "hide" ? "" : `: ${ms.act[0] === "operate" ? "punch" : ms.act[0]}`}` });
    if (wm) at(wm[c]!, c, { who: "torch", text: "TORCH" });
    let blind: number[] = [];
    try { blind = blindSpots(s, idx, c); } catch { blind = []; }
    for (const sp of blind) at(sp, c, { who: "maybe", text: "unit?" });
  }
  for (const m of E.liveMachines(room)) {
    const k = E.knownRound(s, idx, m), rough = room.rough === m.name && E.lampIn(s, idx) >= E.LAMP_ROUGH;
    for (let c = 0; c < 3; c++) {
      const held = bot !== null && bot[0] === c && bot[1] === "hold" && bot[2] === m.name;
      if (k[c] === null) { if (m.kind !== "knock") for (const sp of new Set(prior[m.name] ?? [])) at(sp, c, { who: "mach", text: m.name, name: m.name, kind: m.kind, guess: true }); continue; }
      at(k[c]!, c, { who: "mach", text: m.name, name: m.name, kind: m.kind, held, rough });
    }
  }
  // Your tender, on the beat it acts: beside you, or at the unit it holds.
  if (bot) {
    const c = bot[0], tn = p.tender.name.toUpperCase();
    if (bot[1] === "hold") { const m = E.liveMachines(room).find((x) => x.name === bot[2]); const k = m ? E.knownRound(s, idx, m)[c] : null; at(k ?? steps[c]!.spot, c, { who: "tnd", text: `${tn} holds it` }); }
    else at(steps[c]!.spot, c, { who: "tnd", text: tn });
  }
  return cells;
}

/** What a unit does to you if it meets you, in a few words. */
export const DOES_SHORT: Record<Machine["kind"], string> = { knock: "knocks flat", take: "takes paper", shut: "blocks work" };
/** A unit's name where a beat's cell is narrow; its picture and the legend give the rest. */
export const SHORT_NAME: Record<string, string> = { "floor polisher": "polisher", "franking machine": "franker" };
/** What harms you on a beat, in two words: "his torch", "the floor polisher". */
export const cause = (z: Hazard): string => { const m = Object.keys(M_COL).find((x) => z.text.includes(x)); return /torch/.test(z.text) ? "his torch" : `the ${m ? SHORT_NAME[m] ?? m : "unit"}`; };

/** An act's word on its button, where the thing it is done to is already written above it. */
export const VERB_WORD: Partial<Record<E.Verb, string>> = { search: "search", read: "read", sign: "sign", stamp: "stamp", operate: "punch it", take: "take", hide: "hide here", shoulder: "shoulder it" };
/** Running rough, in a line: the full account is in the notes. */
export function roughShort(s: Visit, p: Person): string[] {
  const room = s.rooms[p.room]!, lamp = E.lampIn(s, p.room), out: string[] = [];
  if (lamp < E.LAMP_ROUGH) { if (E.liveMachines(room).length) out.push(`The ${p.tender.name}'s lamp (${lamp}) cannot show which unit runs rough: any may be a spot off its round on one beat.`); return out; }
  // A unit running rough here is said in the beats (", rough") and on the strip of rooms; the whole account is in the notes.
  return out;
}
/** The rooms next door (and this one) with a unit your lamp shows running rough: said on the strip of rooms. */
export function roughNear(s: Visit, p: Person): Record<number, string> {
  const room = s.rooms[p.room]!, out: Record<number, string> = {};
  if (E.lampIn(s, p.room) < E.LAMP_ROUGH) return out;
  for (const j of [p.room, ...room.exits, ...(room.back !== null ? [room.back] : [])]) {
    const r = s.rooms[j]!;
    if (r.rough && E.liveMachines(r).some((m) => m.name === r.rough)) out[j] = r.rough;
  }
  return out;
}
