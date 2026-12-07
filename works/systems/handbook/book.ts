/**
 * The Company's book of rules: its fixed shape (parts, rules, numbers, the places each opens and is opened from) and the
 * words, which all come from content.json. DOM-free.
 *
 * Nothing in this file is read by a player except through content.json: ids, place ids and numbers only.
 */
import raw from "./content.json";

/** A part of the book, and the places whose `?` opens the book at it (the first is where its rules belong). */
export interface PartDef { id: string; places: string[] }
/** A rule: its part, the place its one button goes to (if any), and whether a crew-mate may mark it after induction. */
export interface RuleDef { id: string; part: string; n: number; go?: { place: string; sub?: string }; later?: boolean }

export const PARTS: PartDef[] = [
  { id: "engagement", places: ["goals"] },
  { id: "daysheet", places: ["goals", "trade"] },
  { id: "yard", places: ["lines", "tote"] },
  { id: "town", places: ["town"] },
  { id: "below", places: ["deep"] },
  { id: "offices", places: ["offices"] },
  { id: "neighbours", places: ["goals"] },
  { id: "era", places: ["knockon", "progress"] },
];

type Row = [id: string, go?: string, later?: boolean];
const ROWS: Record<string, Row[]> = {
  engagement: [["letter"], ["whistle"], ["charge"], ["lamp"], ["crew"], ["mentor"], ["induction"]],
  daysheet: [["one-job"], ["open-box"], ["offers"], ["pin"], ["hold", "trade"], ["dock", "trade", true], ["want", "trade"], ["report"]],
  yard: [["lines"], ["claim"], ["hearing"], ["stand"], ["bench", "lines/bench"], ["keeping"], ["strays", undefined, true], ["tote", "tote"], ["rival", undefined, true]],
  town: [["wall"], ["train"], ["house", "town/house"], ["meetings", "town/hall"]],
  below: [["cage"], ["face"], ["inset"], ["banking"], ["below-together"], ["brass", "progress"]],
  offices: [["clock-in"], ["watchman"], ["second-signature"], ["tape"]],
  neighbours: [["slips", undefined, true], ["gifts", "trade"], ["favours", "trade"], ["stamps"], ["regard"], ["pegs"]],
  era: [["tickets", "progress"], ["mains", "knockon", true], ["audit", "knockon", true], ["kept"]],
};
export const RULES: RuleDef[] = (() => {
  const out: RuleDef[] = [];
  for (const p of PARTS) for (const [id, go, later] of ROWS[p.id] ?? []) {
    const [place, sub] = (go ?? "").split("/");
    out.push({ id, part: p.id, n: out.length + 1, ...(go ? { go: { place: place!, ...(sub ? { sub } : {}) } } : {}), ...(later ? { later: true } : {}) });
  }
  return out;
})();
export const RULE = (id: string): RuleDef | undefined => RULES.find((r) => r.id === id);
export const PART = (id: string): PartDef | undefined => PARTS.find((p) => p.id === id);
/** The place a rule belongs to, for drawing it closed to a newcomer: where its button goes, else its part's first place. */
export const ruleHome = (r: RuleDef): string => r.go?.place ?? PART(r.part)?.places[0] ?? "goals";

/**
 * The part the book opens at for a place the person is on (`at:<place>` or `at:<place>/<sub>`). The day sheet and the
 * neighbours' screens of goals open at their own parts; goals itself opens at the engagement until the Induction card is
 * stamped, then at the day sheet.
 */
export function partForPlace(at: string, inducted: boolean): string {
  const [place, sub = ""] = at.split("/");
  if (place === "goals") {
    if (/neighbour|slip|card|peg/.test(sub)) return "neighbours";
    if (/sheet|pin|offer/.test(sub)) return "daysheet";
    return inducted ? "daysheet" : "engagement";
  }
  return PARTS.find((p) => p.places.includes(place ?? ""))?.id ?? "engagement";
}

// ---------------------------------------------------------------------------------------------------------------
// The words

export interface Content {
  terms: { book: string; mentor: string };
  titlePage: string[];
  parts: { id: string; title: string }[];
  rules: { id: string; title: string; printed: string; margin: string; goLabel?: string }[];
  forms: Record<FormKey, string>;
}
export const FORM_KEYS = ["putWith", "marked", "markedDocket", "cornerHead", "closedRule", "inducted", "showedRound", "laterMarked", "noMentor", "indexHead", "cornerPay"] as const;
export type FormKey = (typeof FORM_KEYS)[number];

const isText = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** Why a content file is not fit to print, one line each; empty when it is. */
export function validateContent(x: unknown): string[] {
  const errs: string[] = [];
  if (!isObj(x)) return ["the file is not an object"];
  const terms = x.terms;
  if (!isObj(terms)) errs.push("terms is missing");
  else for (const k of ["book", "mentor"]) if (!isText(terms[k])) errs.push(`terms.${k} is empty or missing`);
  if (!Array.isArray(x.titlePage) || !x.titlePage.length) errs.push("titlePage has no lines");
  else x.titlePage.forEach((l, i) => { if (!isText(l)) errs.push(`titlePage line ${i + 1} is empty`); });
  const once = (what: string, list: unknown, want: string[], fields: string[], optional: string[] = []) => {
    if (!Array.isArray(list)) { errs.push(`${what} is not a list`); return; }
    const seen = new Map<string, number>();
    for (const item of list) {
      if (!isObj(item) || typeof item.id !== "string") { errs.push(`${what} has an entry without an id`); continue; }
      seen.set(item.id, (seen.get(item.id) ?? 0) + 1);
      if (!want.includes(item.id)) errs.push(`${what} has an id that is not in the book: ${item.id}`);
      for (const f of fields) if (!isText(item[f])) errs.push(`${what} ${item.id}: ${f} is empty or missing`);
      for (const f of optional) if (item[f] !== undefined && !isText(item[f])) errs.push(`${what} ${item.id}: ${f} is empty`);
    }
    for (const id of want) if ((seen.get(id) ?? 0) !== 1) errs.push(`${what} ${id} appears ${seen.get(id) ?? 0} times`);
  };
  once("part", x.parts, PARTS.map((p) => p.id), ["title"]);
  once("rule", x.rules, RULES.map((r) => r.id), ["title", "printed", "margin"], ["goLabel"]);
  const forms = x.forms;
  if (!isObj(forms)) errs.push("forms is missing");
  else for (const k of FORM_KEYS) if (!isText(forms[k])) errs.push(`forms.${k} is empty or missing`);
  return errs;
}

/** The content as loaded, and what is wrong with it. A broken file still loads: missing words show as the rule's id. */
export const CONTENT_ERRORS: string[] = validateContent(raw);
export const CONTENT: Content = raw as unknown as Content;

/** Fill {placeholders} from `vars`; an unknown placeholder is left as it is. */
export function fill(text: string, vars: Record<string, string | number>): string {
  return String(text ?? "").replace(/\{(\w+)\}/g, (m, k: string) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m));
}
export const form = (k: FormKey): string => CONTENT.forms?.[k] ?? `[${k}]`;
export const words = (id: string) => CONTENT.rules?.find((r) => r.id === id) ?? { id, title: `[${id}]`, printed: "", margin: "" };
export const partTitle = (id: string): string => CONTENT.parts?.find((p) => p.id === id)?.title ?? `[${id}]`;
