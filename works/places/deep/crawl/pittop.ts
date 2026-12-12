/**
 * The pit top's head: the headframe and cage as an engraved plate, lit from the lamp room, with the place's title and
 * its one line of introduction over it. It takes the room the heading and the line took before.
 * The plate is deep-extra/pit-top when that set has it (scripts/works-art/specs/deep-extra.json), else the proof set's pithead.
 */
import { h } from "../../../ui/kit";
import { has, loadSets, tinted } from "../../../art/index";

const CSS = `
.dp-head { position: relative; height: 132px; margin: 0 0 14px; border: 1px solid var(--line); border-radius: 5px; overflow: hidden; background: #0c1a16; }
.dp-head canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 38%; opacity: 0; transition: opacity 0.6s; }
.dp-head canvas.on { opacity: 1; }
.dp-head::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, rgba(8,18,14,0.92) 0%, rgba(8,18,14,0.75) 38%, rgba(8,18,14,0.1) 75%); }
.dp-head .dp-text { position: absolute; left: 18px; top: 14px; right: 40%; z-index: 1; }
.dp-head h2 { margin: 0 0 6px !important; padding: 0 !important; border: 0 !important; font-size: 44px !important; }
.dp-head p { margin: 0; color: var(--ink); max-width: 56ch; }
@media (max-width: 700px) { .dp-head .dp-text { right: 12px; } .dp-head::after { background: rgba(8,18,14,0.78); } }
`;
function injectStyle(): void {
  if (document.getElementById("deep-pit-style")) return;
  const st = document.createElement("style"); st.id = "deep-pit-style"; st.textContent = CSS; document.head.append(st);
}

export function pitHead(title: string, intro: HTMLElement): HTMLElement {
  injectStyle();
  const head = h("div.dp-head", h("div.dp-text", h("h2", title), intro));
  loadSets(["deep-extra", "proof"]).then(async () => {
    const id = has("deep-extra/pit-top") ? "deep-extra/pit-top" : "proof/pithead";
    // The plate through the stores ramp, lit from the right where the lamp room is.
    const c = await tinted(id, "stores", { kind: "backdrop", lamp: { x: 0.68, y: 0.45, radius: 0.62, floor: 0.18 } });
    const cv = document.createElement("canvas"); cv.width = c.width; cv.height = c.height;
    cv.getContext("2d")!.drawImage(c, 0, 0);
    head.prepend(cv);
    requestAnimationFrame(() => cv.classList.add("on"));
  }).catch(() => { /* the heading stands without its plate */ });
  return head;
}
