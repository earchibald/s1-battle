// Ranks scouted moments: node promo/dev/moments.mjs [pitted|trapped|crit|ko|all]
// Reads out/scout/*.json (see scout.mjs) and prints the best candidates per category with roster, seed and fight time.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { OUT } from "../lib/stage.mjs";

const want = process.argv[2] ?? "all";
const dir = path.join(OUT, "scout");
const matches = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
const kindOf = (m, id) => m.bots.find((b) => b.id === id)?.kind ?? "?";
/** How much else happens within 2.5 s: busy moments make better film. */
const busy = (m, t) => m.events.filter((e) => Math.abs(e.t - t) <= 2.5 && (e.type === "hit" || e.type === "destroyed" || e.type === "pitted")).length;
const tagOf = (m) => `r${m.roster} s${String(m.seed).padEnd(2)} [${m.kinds.join(",")}]`;
const rows = [];
for (const m of matches) {
  for (const e of m.events) {
    if (e.type === "pitted") rows.push({ cat: "pitted", score: (e.by ? 10 : 0) + busy(m, e.t), m, e, text: `${e.bot} pitted by ${e.by ?? "nobody"} (${kindOf(m, e.by)})` });
    if (e.type === "trapped") rows.push({ cat: "trapped", score: (e.by ? 10 : 0) + busy(m, e.t), m, e, text: `${e.trap}: ${e.bot} by ${e.by ?? "nobody"} (${kindOf(m, e.by)})` });
    if (e.type === "hit" && e.crit) rows.push({ cat: "crit", score: e.amount + busy(m, e.t), m, e, text: `${e.weapon} crit ${e.amount}: ${e.attacker} (${kindOf(m, e.attacker)}) -> ${e.victim}` });
    if (e.type === "destroyed") rows.push({ cat: "ko", score: busy(m, e.t), m, e, text: `${e.bot} destroyed by ${e.by ?? "nobody"} (${kindOf(m, e.by)})` });
  }
}
for (const cat of ["pitted", "trapped", "crit", "ko"]) {
  if (want !== "all" && want !== cat) continue;
  const list = rows.filter((r) => r.cat === cat).sort((a, b) => b.score - a.score);
  console.log(`\n== ${cat} (${list.length}) ==`);
  // For crits and traps, show the best few of each weapon/trap so every kind is represented.
  const groupKey = (r) => (cat === "crit" ? r.e.weapon : cat === "trapped" ? r.e.trap : cat === "ko" ? kindOf(r.m, r.e.by) : kindOf(r.m, r.e.by));
  const seen = {};
  for (const r of list) {
    const k = groupKey(r);
    seen[k] = (seen[k] ?? 0) + 1;
    if (seen[k] > (want === "all" ? 3 : 8)) continue;
    console.log(`${tagOf(r.m)} t=${String(r.e.t).padStart(6)} busy=${String(busy(r.m, r.e.t)).padStart(2)} len=${r.m.duration.toFixed(0)}  ${r.text}`);
  }
}
