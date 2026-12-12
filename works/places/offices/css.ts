/** The Offices: the screen's styles. The briefing and debrief sheets (CSS), the night (NIGHT_CSS), and the stage (STAGE_CSS). */
export const CSS = `
.ofc-head { font: 13px var(--mono); letter-spacing: 0.06em; color: var(--ink); background: var(--green); padding: 6px 10px; border-radius: 4px 4px 0 0; display: flex; gap: 18px; flex-wrap: wrap; text-transform: uppercase; }
.ofc-sub { font: 12.5px var(--mono); color: var(--dim); padding: 5px 10px 7px; background: var(--bg2); border: 1px solid var(--line); border-top: none; border-radius: 0 0 4px 4px; margin-bottom: 10px; }
.ofc-sub b { color: var(--ink); font-weight: 600; } .ofc-sub .bad { color: var(--red); } .ofc-sub .warn { color: var(--amber); }
.ofc-svg { display: block; width: 100%; height: auto; background: #0e1e19; border: 1px solid var(--line); border-radius: 5px; margin-bottom: 10px; }
.ofc-t { font: 11px var(--mono); fill: var(--ink); } .ofc-s { font: 9.5px var(--mono); fill: var(--dim); } .ofc-dim { font: 11px var(--mono); fill: var(--dim); }
.ofc-hd { font: 15px var(--head); fill: var(--ink); letter-spacing: 0.06em; } .ofc-amb { font: 11px var(--mono); fill: var(--amber); } .ofc-red { font: 11px var(--mono); fill: var(--red); font-weight: 600; }
.ofc-good { font: 11px var(--mono); fill: var(--good); } .ofc-ink { font: 9px var(--mono); fill: #1b1405; font-weight: 700; }
.ofc-room { fill: #1b332c; stroke: var(--line); stroke-width: 1.5; } .ofc-landing { fill: #25463c; } .ofc-here { stroke: var(--amber); stroke-width: 3; } .ofc-unseen { fill: #15261f; stroke-dasharray: 5 4; }
.ofc-tile { fill: #1b332c; stroke: var(--line); } .ofc-lane { fill: #132720; stroke: #2c463c; } .ofc-lane.sel { fill: #1d3a30; stroke: var(--ink); }
.ofc-torch { fill: #f0d36a; opacity: 0.2; } .ofc-danger { fill: none; stroke: var(--red); stroke-width: 2.5; }
.ofc-click { cursor: pointer; } .ofc-click:hover > rect:first-child { stroke: var(--ink); }
.ofc-card { display: flex; gap: 3px; flex-wrap: wrap; align-items: center; margin: 2px 0 6px; }
.ofc-box { width: 26px; height: 30px; border: 1.5px solid var(--dim); border-radius: 2px; font: 11px/28px var(--mono); text-align: center; color: var(--paper-ink); }
.ofc-box.t { background: var(--paper); border-color: var(--paper); } .ofc-box.w { background: #b9c9bd; border-color: #b9c9bd; }
.ofc-box.out { border-color: var(--amber); border-style: dashed; color: var(--amber); } .ofc-box.clock { border-style: dotted; opacity: 0.55; color: var(--dim); }
.ofc-cols { display: grid; grid-template-columns: minmax(0, 2.15fr) minmax(250px, 1fr); gap: 12px; align-items: start; }
@media (max-width: 900px) { .ofc-cols { grid-template-columns: minmax(0, 1fr); } }
.ofc-cols > div { min-width: 0; }
.ofc-slots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; }
.ofc-slot { border: 1px solid var(--line); border-radius: 4px; padding: 5px 8px; background: #132720; cursor: pointer; min-height: 54px; font: 12px var(--mono); }
.ofc-slot.sel { border-color: var(--amber); background: #22382f; } .ofc-slot .k { color: var(--dim); font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; display: block; }
.ofc-slot .warn { color: var(--red); display: block; font-size: 11px; } .ofc-slot .ok { color: var(--good); display: block; font-size: 11px; } .ofc-slot .unsure { color: var(--amber); display: block; font-size: 11px; }
.ofc-acts { display: flex; flex-wrap: wrap; gap: 5px; margin: 4px 0 8px; } .ofc-acts .btn { padding: 4px 6px; font-size: 12px; }
.ofc-acts .btn b { color: var(--amber); font-weight: 600; margin-right: 5px; } .ofc-lab { font: 10.5px var(--mono); letter-spacing: 0.1em; color: var(--dim); text-transform: uppercase; margin: 8px 0 2px; }
.ofc-cost { font: 11.5px var(--mono); color: var(--dim); margin-left: 6px; }
.ofc-carry { font: 12.5px var(--mono); } .ofc-carry .it { display: flex; gap: 6px; align-items: center; justify-content: space-between; padding: 2px 0; border-bottom: 1px solid rgba(255,255,255,0.05); }
.ofc-carry .it .btn { padding: 1px 5px; font-size: 11px; } .ofc-carry .empty { color: var(--dim); }
.ofc-log { font: 12.5px/1.5 var(--mono); max-height: 260px; overflow-y: auto; background: #0c1a16; border: 1px solid var(--line); border-radius: 4px; padding: 8px 10px; }
.ofc-log div { padding-left: 14px; text-indent: -14px; } .ofc-log .turn { color: var(--amber); margin-top: 5px; } .ofc-log .beat { color: var(--dim); }
.ofc-log .bad { color: var(--red); } .ofc-log .good { color: var(--good); }
.ofc-banner { font: 13px var(--mono); padding: 7px 10px; border-radius: 4px; margin-bottom: 10px; border: 1px solid var(--amber); color: var(--amber); background: rgba(240,182,58,0.08); }
.ofc-banner.bad { border-color: var(--red); color: var(--red); background: rgba(226,105,79,0.1); }
.ofc-sheet { background: var(--paper); color: var(--paper-ink); font: 13px/1.5 var(--mono); padding: 14px 18px; border-radius: 3px; margin-bottom: 14px; }
.ofc-sheet h3 { color: var(--paper-ink); font-size: 24px; border-bottom: 2px solid var(--paper-ink); margin-bottom: 8px; padding-bottom: 2px; }
.ofc-sheet h4 { font: 700 11.5px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; margin: 14px 0 3px; color: #7a2f1c; }
.ofc-sheet table { border-collapse: collapse; width: 100%; } .ofc-sheet td, .ofc-sheet th { text-align: left; padding: 2px 10px 2px 0; vertical-align: top; border-bottom: 1px dotted #9a927a; font-size: 12.5px; }
.ofc-sheet th { font-weight: 600; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; }
.ofc-sheet .stamp { display: inline-block; border: 2px solid #9b2c1c; color: #9b2c1c; padding: 1px 8px; transform: rotate(-3deg); font-weight: 700; letter-spacing: 0.1em; margin-left: 10px; }
.ofc-sheet .btn { background: #dcd5bd; color: var(--paper-ink); border-color: #7d765f; } .ofc-sheet .btn-go { background: var(--green); color: var(--ink); border-color: var(--paper-ink); }
.ofc-sheet .on { background: var(--paper-ink); color: var(--paper); } .ofc-sheet .num { text-align: right; padding-right: 0; }
.ofc-group { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 2px 8px; align-items: start; padding: 3px 0; border-top: 1px solid rgba(255,255,255,0.06); }
.ofc-group:first-of-type { border-top: none; } .ofc-group .ofc-lab { margin: 7px 0 0; } .ofc-group .ofc-acts { margin: 2px 0; }
.ofc-acts .btn.ofc-sug { border-color: var(--amber); } .ofc-acts .btn.ofc-sug.now { box-shadow: 0 0 0 2px rgba(240,182,58,0.35); }
.ofc-acts .btn i { font-style: normal; color: var(--amber); margin-left: 6px; font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; }
.ofc-careful { font: 12.5px var(--mono); border: 1px solid var(--amber); border-radius: 4px; padding: 6px 9px; margin: 2px 0 8px; background: rgba(240,182,58,0.06); display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
.ofc-careful b { color: var(--amber); font-weight: 600; } .ofc-careful .btn { padding: 3px 7px; font-size: 12px; }
.ofc-first { border: 1px solid var(--amber); border-radius: 4px; padding: 8px 12px; margin-bottom: 10px; background: var(--bg2); }
.ofc-first p { margin: 0 0 4px; max-width: none; font-size: 13.5px; } .ofc-first p:last-child { margin: 0; } .ofc-first b { color: var(--amber); font-weight: 600; }
.ofc-first .ofc-lab { margin: 0 0 4px; color: var(--amber); }
@media (max-width: 700px) { .ofc-group { grid-template-columns: 1fr; } .ofc-group .ofc-lab { margin: 4px 0 0; } }
.ofc-sheet .ofc-three td:first-child { font-weight: 700; white-space: nowrap; text-transform: uppercase; font-size: 11.5px; letter-spacing: 0.08em; color: #7a2f1c; }
.ofc-sheet .ofc-three td { font-size: 13.5px; padding: 5px 12px 5px 0; }
.ofc-folded { padding: 2px 18px; }
.ofc-folded details.ofc-fold + details.ofc-fold { border-top: 1px dotted #9a927a; }
.ofc-folded details.ofc-fold > summary { cursor: pointer; font: 700 12.5px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; padding: 9px 0; color: #7a2f1c; }
.ofc-folded details.ofc-fold[open] > summary { border-bottom: 2px solid var(--paper-ink); margin-bottom: 6px; }
.ofc-folded details.ofc-fold > .fold-body { padding-bottom: 10px; }
.ofc-folded.ofc-dark { background: var(--bg2); border: 1px solid var(--line); border-radius: 4px; margin-bottom: 14px; padding: 2px 12px; }
.ofc-folded.ofc-dark details.ofc-fold > summary { color: var(--amber); } .ofc-folded.ofc-dark details.ofc-fold[open] > summary { border-bottom-color: var(--line); }
.ofc-folded.ofc-dark details.ofc-fold + details.ofc-fold { border-top-color: var(--line); }
.ofc-sigs div { padding: 2px 0; border-bottom: 1px dotted #9a927a; }
@media (max-width: 700px) { .ofc-sheet .ofc-three td { display: block; padding: 1px 0; border-bottom: none; } .ofc-sheet .ofc-three td:first-child { padding-top: 7px; } .ofc-sheet .ofc-three tr { display: block; border-bottom: 1px dotted #9a927a; } }
.ofc-keys { font: 11px var(--mono); color: var(--dim); margin-top: 6px; } .ofc-keys b { color: var(--amber); font-weight: 600; }
.ofc-scroll { overflow-x: auto; max-width: 100%; } .ofc-scroll .btn { white-space: nowrap; }
.ofc-mate { border: 1px solid #6fb7e6; border-radius: 4px; padding: 7px 10px; margin-bottom: 10px; background: rgba(111,183,230,0.07); font: 12.5px var(--mono); }
.ofc-mate .hd { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; } .ofc-mate .hd b { color: #8fc8ee; font-weight: 600; letter-spacing: 0.04em; }
.ofc-mate .orders { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; } .ofc-mate .orders .btn { padding: 3px 7px; font-size: 12px; }
.ofc-mate .carry { color: var(--dim); margin-top: 3px; }
.ofc-matebeats { font: 12.5px var(--mono); border: 1px dashed #6fb7e6; border-radius: 4px; padding: 6px 9px; margin: 2px 0 8px; display: flex; flex-wrap: wrap; gap: 4px 12px; }
.ofc-matebeats b { color: #8fc8ee; font-weight: 600; }
.ofc-hall div.row { margin: 3px 0; } .ofc-why { color: #7a2f1c; font-size: 12px; }
.ofc-sheet .ofc-line { color: #4d4636; }
.ofc-fresh .fold-body > .ofc-sheet { padding: 0; margin: 0; } .ofc-door { font-size: 13.5px; }
@media (max-width: 700px) { .ofc-sheet { padding: 12px 10px; } .ofc-sheet td, .ofc-sheet th { padding-right: 6px; } }
.ofc-yours { font: 700 10.5px var(--mono); letter-spacing: 0.1em; color: var(--ground, #10231d); background: var(--amber); padding: 2px 6px; border-radius: 2px; margin-right: 8px; }
.ofc-cost.warn, .ofc-line.warn { color: var(--red); } .ofc-cost.ok, .ofc-line.ok { color: var(--good); } .ofc-cost.amb, .ofc-line.amb { color: var(--amber); }
.ofc-line { font: 12px var(--mono); color: var(--dim); }
.ofc-walk { margin: 0 0 6px; } .ofc-walk .ofc-cost { display: block; margin: 2px 0 0 4px; }
.ofc-acts .btn.ofc-hopeless { border-color: var(--red); color: var(--red); }
.ofc-acts .btn small { font-size: 10.5px; color: var(--dim); margin-left: 6px; text-transform: none; letter-spacing: 0; }
.ofc-acts .btn.btn-go small, .ofc-acts .btn.btn-go b { color: inherit; }
.ofc-acts .btn b { text-transform: none; }
.ofc-beatpick { display: inline-flex; gap: 4px; align-items: center; font: 11px var(--mono); color: var(--dim); }
.ofc-beatpick .btn { padding: 2px 7px; white-space: nowrap; min-width: 40px; }
.ofc-visits table { font-size: 12px; } .ofc-visits td, .ofc-visits th { padding-left: 4px; padding-right: 4px; vertical-align: top; }
.ofc-mate .mcard { color: #8fc8ee; margin-top: 3px; } .ofc-mate .mcard b { letter-spacing: 0.06em; }
.ofc-orders { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 10px; align-items: center; margin-top: 6px; }
.ofc-orders .btn { padding: 3px 7px; font-size: 12px; text-align: left; } .ofc-orders .now { color: #8fc8ee; font-weight: 600; } .ofc-orders .why { color: var(--amber); }
.ofc-log .mate { color: #8fc8ee; } .ofc-log .mate.bad { color: var(--red); }
.ofc-tenders { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 10px; align-items: center; margin: 4px 0 8px; font-size: 12.5px; }
.ofc-tenders .btn { text-align: left; }
.ofc-strip { display: none; }
.ofc-sroom { border: 1px solid var(--line); border-radius: 4px; padding: 5px 7px; background: #1b332c; font: 12px/1.35 var(--mono); color: var(--dim); }
.ofc-sroom.landing { background: #25463c; } .ofc-sroom.here { border: 2px solid var(--amber); } .ofc-sroom.unseen { border-style: dashed; background: #15261f; }
.ofc-sroom b { color: var(--ink); font-weight: 600; display: block; } .ofc-sroom.here b { color: var(--amber); }
.ofc-sroom .due { color: #8fb0dc; } .ofc-sroom .door { color: var(--red); } .ofc-sroom .who { display: flex; flex-wrap: wrap; gap: 3px; margin: 2px 0; }
.ofc-sroom .who span { font: 700 10.5px var(--mono); padding: 1px 5px; border-radius: 8px; }
.ofc-sroom .you { background: #f0b63a; color: #1b1405; } .ofc-sroom .pal { background: #6fb7e6; color: #1b1405; } .ofc-sroom .wm { background: #27456f; color: #e6eee3; }
.ofc-roomwrap { margin-bottom: 10px; } .ofc-roomwrap .ofc-svg { margin-bottom: 0; }
.ofc-root .tbl-wrap { overflow-x: auto; max-width: 100%; }
.ofc-roomsvg .ofc-s, .ofc-svg .ofc-ink, .ofc-dept .ofc-s { font-size: 10.5px; }
.ofc-root .btn.ofc-next { border-color: var(--amber); box-shadow: 0 0 0 2px rgba(240,182,58,0.45); }
.ofc-root .btn.ofc-next:not(.btn-go):not(.btn-warn) { color: var(--amber); }
.ofc-nextline { font: 12.5px/1.5 var(--mono); border-left: 3px solid var(--amber); padding: 2px 0 2px 8px; margin: 0 0 8px; }
.ofc-nextline b { color: var(--amber); font-weight: 600; } .ofc-nextline .what { color: var(--amber); } .ofc-nextline .btn { padding: 0 6px; font-size: 12px; margin-left: 6px; min-height: 0; }
.ofc-root .btn.ofc-refused { opacity: 0.55; }
.ofc-flash { animation: ofc-flash 1.2s ease-out; } @keyframes ofc-flash { 0%, 30% { background: rgba(240,182,58,0.35); } 100% { background: transparent; } }
@media (max-width: 700px) {
  .ofc-svg.ofc-dept { display: none; }
  .ofc-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin-bottom: 10px; }
  .ofc-lab, .ofc-slot .k, .ofc-acts .btn i, .ofc-acts .btn small, .ofc-yours, .ofc-sroom .who span, .ofc-root th, .ofc-root .tag { font-size: 11px; }
  .ofc-sheet table.ofc-doors, .ofc-doors tbody, .ofc-doors tr, .ofc-doors td { display: block; width: auto; }
  .ofc-sheet .ofc-doors td { border-bottom: none; padding: 1px 0; } .ofc-sheet .ofc-doors tr { border-bottom: 1px dotted #9a927a; padding: 5px 0; }
  .ofc-doors td:nth-child(2) { display: inline-block; } .ofc-doors td:first-child { display: inline-block; margin-right: 6px; } .ofc-doors .btn { white-space: normal; }
  .ofc-slots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ofc-root .btn { min-height: 40px; }
  .ofc-acts .btn, .ofc-walk .btn { text-align: left; }
  .ofc-orders { grid-template-columns: 1fr; } .ofc-orders .ofc-line { margin: -2px 0 6px 4px; } .ofc-tenders { font-size: 12px; }
  .ofc-card { gap: 2px; } .ofc-box { width: 22px; height: 26px; line-height: 24px; }
  .ofc-head { gap: 4px 12px; font-size: 12px; }
}
`;
/**
 * The night on one screen. Amber is what you have chosen and what the pointer is over; the cream paper of a docket slip is
 * advice, and nothing else; red is harm; the torch is pale yellow. The shell's footer is put away while a night is on, so that
 * the visit fits the window: it comes back with the docket.
 */
export const NIGHT_CSS = `
#place:has(> .ofc-root .ofc-night) { padding: 6px 14px 0; max-width: 1480px; }
body:has(.ofc-night) #foot { display: none; }
.ofc-night { --adv: #efe6c8; --adv-ink: #2a2414; --hot: rgba(226,105,79,0.22); --torch: rgba(240,211,106,0.2);
  display: flex; flex-direction: column; gap: 5px; height: calc(100vh - var(--ofc-top, 160px) - 6px); min-height: 560px; font: 12px/1.35 var(--mono); }
.ofc-night button { font-family: var(--mono); }
.ofc-night .ofc-ico { display: inline-block; vertical-align: -3px; flex: none; }
/* the fixed line: where, what stage, the aim, what last happened, and the drawers */
.ofc-status { border: 1px solid var(--line); background: var(--bg2); border-radius: 4px; padding: 4px 9px 5px; flex: none; }
.ofc-status .st-top { display: flex; gap: 6px 14px; align-items: center; flex-wrap: wrap; color: var(--dim); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; }
.ofc-status .st-top .where { flex: 1 1 auto; min-width: 0; } .ofc-status .st-top .where b { color: var(--ink); font-weight: 600; }
.ofc-tabs { display: flex; gap: 4px; flex-wrap: wrap; }
.ofc-tab { font: 600 11px var(--mono); letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink); background: transparent; border: 1px solid var(--line); border-radius: 3px; padding: 3px 7px; cursor: pointer; }
.ofc-tab:hover, .ofc-tab.on { border-color: var(--amber); color: var(--amber); } .ofc-tab .dot { display: inline-block; width: 6px; height: 6px; border-radius: 3px; background: var(--adv); margin-left: 5px; vertical-align: 1px; }
.ofc-status .st-stage { font: 600 15px/1.3 var(--mono); color: var(--ink); text-transform: none; letter-spacing: 0; flex: 1 1 400px; } .ofc-status .st-stage.bad { color: var(--red); }
.ofc-status .st-where { font-size: 11px; color: var(--dim); letter-spacing: 0.04em; } .ofc-status .st-where b { color: var(--ink); letter-spacing: 0.08em; }
.ofc-status .st-line { font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-status .st-line b { color: var(--ink); font-weight: 600; letter-spacing: 0.06em; margin-right: 6px; } .ofc-status .st-line .good { color: var(--good); } .ofc-status .st-line .bad { color: var(--red); }
.ofc-status .st-warn { font-size: 12px; color: var(--red); }
/* the floor as a strip of rooms */
.ofc-floor { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; flex: none; }
.fl-room { position: relative; border: 1px solid var(--line); border-radius: 3px; background: #1b332c; padding: 3px 6px 3px; font-size: 11px; line-height: 1.3; color: var(--dim); cursor: pointer; min-width: 0; text-align: left; }
.fl-room:hover { border-color: var(--amber); }
.fl-room.landing { background: #22423a; } .fl-room.unseen { border-style: dashed; background: #15261f; } .fl-room.here { border: 2px solid var(--amber); padding: 2px 5px 2px; }
.fl-room.shut { border-right: 5px solid #e2694f; }
.fl-room .fl-name { display: flex; gap: 4px; align-items: center; color: var(--ink); font-weight: 600; white-space: nowrap; min-width: 0; }
.fl-room .fl-name .nm { overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; }
.fl-room.here .fl-name { color: var(--amber); }
.fl-room .fl-line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .fl-room .due { color: #8fb0dc; } .fl-room .door { color: #ff9a73; }
.fl-chips { display: flex; gap: 3px; flex-wrap: nowrap; flex: none; } .fl-chips .ofc-pill { padding: 0 4px; }
.ofc-pill { display: inline-flex; align-items: center; gap: 3px; font: 700 11px/1.25 var(--mono); padding: 0 5px; border-radius: 8px; white-space: nowrap; }
.ofc-pill.you { background: #f0b63a; color: #1b1405; } .ofc-pill.you.bad { background: #e2694f; color: #fff; } .ofc-pill.pal { background: #6fb7e6; color: #1b1405; }
.ofc-pill.wm { background: #27456f; color: #e6eee3; } .ofc-pill.tnd { background: #2f6e56; color: #e6eee3; border: 1px solid #7fd4a0; } .ofc-pill.torch { background: #f0d36a; color: #1b1405; }
/* the two halves */
.ofc-main { position: relative; flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 8px; }
.ofc-left, .ofc-right { min-height: 0; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 5px; scrollbar-width: thin; }
/* the room as a board: a column a spot, acts on top, the three beats below */
.ofc-board { display: grid; grid-template-columns: 146px var(--cols, repeat(var(--n), minmax(0, 1fr))); gap: 3px; flex: none; }
.b-corner { font-size: 11px; color: var(--dim); padding: 2px 4px; display: flex; flex-direction: column; justify-content: flex-end; }
.b-corner b { font: 15px/1 var(--head); color: var(--ink); letter-spacing: 0.05em; }
.b-corner.b-aim { grid-row: span 2; justify-content: flex-start; gap: 5px; line-height: 1.3; padding-top: 4px; } .b-corner.b-aim b { font: 700 11px var(--mono); letter-spacing: 0.08em; }
.b-corner.b-aim b.rn { font: 15px/1 var(--head); letter-spacing: 0.05em; margin: -3px 0 3px; }
.b-corner .b-hint { color: var(--dim); margin-top: 4px; }
.ofc-chip.tnd { border-color: #4f9f7e; background: #173a2d; color: #c8f0da; } .ofc-chip.tnd:hover { border-color: var(--amber); }
.ofc-tstrip .ts-any { font-size: 11.5px; }
.ofc-tstrip .ts-stats { font-size: 11px; color: var(--dim); white-space: nowrap; }
.ofc-tstrip .ts-you { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; font-size: 11px; color: var(--dim); }
.ofc-night .ofc-yourcard { color: var(--ink); letter-spacing: 0.08em; font-size: 11px; }
.b-head { background: #22423a; border-radius: 3px 3px 0 0; padding: 3px 6px; min-width: 0; }
.b-head .sp { display: flex; align-items: center; gap: 4px; font: 600 12px var(--mono); letter-spacing: 0.08em; color: var(--ink); text-transform: uppercase; flex-wrap: wrap; }
.b-head .way { font-size: 11px; color: var(--dim); } .b-head .way.bad { color: #ff9a73; } .b-head .way.good { color: var(--good); }
.b-acts { background: #16302a; border: 1px solid #2c463c; border-top: 0; padding: 3px; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ofc-thing { border: 1px solid #3c5a4e; border-radius: 3px; background: #10231d; padding: 2px 4px 3px; }
.ofc-thing .tn { font-weight: 600; color: var(--ink); margin-right: 2px; } .ofc-thing .tl { font-size: 11px; line-height: 1.25; color: var(--dim); } .ofc-thing .tl.ofc-amb { color: #e6c07a; } .ofc-thing .tl.ofc-good { color: var(--good); }
.ofc-thing.cover { border-style: dashed; border-color: #7a9a8c; } .ofc-thing.cover .tn { color: #cfe3d6; } .ofc-thing.cover.in { background: #1f3a30; }
.ofc-thing.door { border-color: #e2694f; }
.ofc-thing .tc { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
.ofc-chip { position: relative; font: 600 11.5px/1.2 var(--mono); color: var(--ink); background: #1d3b32; border: 1px solid #5d7f70; border-radius: 3px; padding: 2px 5px; cursor: pointer; text-align: left; }
.ofc-chip .k { color: var(--amber); margin-right: 4px; } .ofc-chip small { font-size: 11px; font-weight: 400; color: var(--dim); margin-left: 5px; }
.ofc-thing .ofc-chip small { display: block; margin-left: 0; }
.ofc-chip:hover { border-color: var(--amber); background: #26473c; }
.ofc-chip.on { border-color: var(--amber); } .ofc-chip.now { background: var(--amber); color: #1b1405; border-color: var(--amber); } .ofc-chip.now .k, .ofc-chip.now small { color: #1b1405; }
.ofc-chip.hopeless { border-color: #e2694f; color: #ff9a73; }
.ofc-night .ontag { display: inline-block; font-size: 11px; font-weight: 700; color: var(--amber); margin-left: 5px; } .ofc-chip.now .ontag, .ofc-stand.now .ontag { color: #1b1405; }
.ofc-advtag { display: inline-block; font: 700 11px/1.2 var(--mono); letter-spacing: 0.04em; background: var(--adv); color: var(--adv-ink); border-radius: 2px; padding: 0 4px; margin-left: 5px; white-space: nowrap; }
.ofc-stand { font: 600 11.5px/1.25 var(--mono); text-align: left; color: var(--ink); background: transparent; border: 1px dashed #5d7f70; border-radius: 3px; padding: 2px 5px; cursor: pointer; margin-top: auto; }
.ofc-stand .k { color: var(--amber); margin-right: 4px; } .ofc-stand small { font-size: 11px; font-weight: 400; color: var(--dim); margin-left: 4px; }
.ofc-stand.safe { border: 1px solid var(--good); } .ofc-stand.safe small { color: var(--good); }
.ofc-stand.bad small { color: #ff9a73; } .ofc-stand.bad { border-color: #e2694f; } .ofc-stand.risk small { color: #e6c07a; }
.ofc-stand.idle { opacity: 0.62; } .ofc-stand:hover { border-color: var(--amber); opacity: 1; }
.ofc-stand.on { border: 1px solid var(--amber); } .ofc-stand.now { background: var(--amber); color: #1b1405; } .ofc-stand.now small, .ofc-stand.now .k { color: #1b1405; }
.b-beatlab { border: 1px solid #2c463c; border-radius: 3px; background: #132720; padding: 3px 6px; cursor: pointer; min-width: 0; }
.b-beatlab .bl-top { display: flex; justify-content: space-between; align-items: baseline; } .b-beatlab .bl-top b { font: 600 12px var(--mono); letter-spacing: 0.08em; color: var(--dim); }
.b-beatlab .bl-key { font-size: 11px; color: var(--dim); } .b-beatlab .bl-now { font-size: 11px; font-weight: 700; color: var(--amber); }
.b-beatlab .bl-act { color: var(--ink); } .b-beatlab .bl-act.asis { color: var(--dim); } .b-beatlab .bl-door { font-size: 11px; } .b-beatlab .ok { color: var(--good); } .b-beatlab .warn { color: #ff9a73; }
.b-beatlab .bl-clear { font: 11px var(--mono); color: var(--dim); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.b-beatlab.sel { border: 2px solid var(--amber); padding: 2px 5px; } .b-beatlab.sel .bl-top b { color: var(--amber); }
.b-cell { border: 1px solid #2c463c; border-radius: 3px; background: #132720; padding: 3px; display: flex; flex-wrap: wrap; align-content: flex-start; gap: 2px 4px; min-height: 36px; cursor: pointer; min-width: 0; }
.b-cell.sel { border-color: #6f8f80; background: #172e27; }
.b-cell.hot { background: var(--hot); } .b-cell.warm { background: rgba(181,140,240,0.14); } .b-cell.torch { background: var(--torch); }
.b-cell.maybe { background-image: repeating-linear-gradient(135deg, rgba(226,105,79,0.16) 0 6px, transparent 6px 12px); }
.b-cell.youbad { border: 2px solid #e2694f; padding: 2px; }
.b-cell .n { display: none; width: 100%; font-size: 11px; color: var(--dim); }
.b-cell .z { font-size: 11px; font-weight: 700; color: #ff9a73; } .b-cell .z.unsure, .b-cell .z.ok { font-weight: 400; } .b-cell .z.unsure { color: #e6c07a; } .b-cell .z.ok { color: var(--good); }
.ofc-mach { display: inline-flex; align-items: flex-start; gap: 3px; font-size: 11px; line-height: 1.2; color: #ecdffa; max-width: 100%; }
.ofc-mach span b { font-weight: 600; } .ofc-mach.guess { opacity: 0.7; } .ofc-mach.held { color: var(--good); }
/* the tender's strip, and Play */
.ofc-tstrip { border: 1px solid #2f6e56; border-radius: 3px; background: #12281f; padding: 4px 6px; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; flex: none; }
.ofc-tstrip .ts-head { display: flex; gap: 6px; align-items: center; } .ofc-tstrip .ts-head b { color: #9fe0bd; letter-spacing: 0.06em; display: block; } .ofc-tstrip .ts-head small { color: var(--dim); font-size: 11px; }
.ofc-tstrip .ts-beat { display: inline-flex; gap: 3px; align-items: center; color: var(--dim); font-size: 11px; }
.ofc-tstrip .ts-beat button { font: 600 11.5px var(--mono); padding: 0 7px; border-radius: 3px; border: 1px solid #5d7f70; background: transparent; color: var(--ink); cursor: pointer; }
.ofc-tstrip .ts-beat button.on { background: var(--amber); color: #1b1405; border-color: var(--amber); }
.ofc-tstrip .ts-acts { display: flex; flex-wrap: wrap; gap: 3px; flex: 1 1 300px; align-items: center; }
.ofc-tstrip .ofc-chip { background: #183a2e; } .ofc-tstrip .ofc-chip.now { background: var(--amber); }
.ofc-tstrip .ts-any { width: 100%; display: flex; flex-wrap: wrap; gap: 3px; align-items: center; font-size: 11px; color: var(--dim); }
.ofc-playrow { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; flex: none; }
.ofc-playrow .btn { padding: 5px 12px; } .ofc-playrow .ofc-cost { margin: 0; }
.ofc-legend { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: center; font-size: 11px; color: var(--dim); flex: 1 1 400px; justify-content: flex-end; }
.ofc-legend .lg-h { font-weight: 700; letter-spacing: 0.08em; color: var(--ink); }
.ofc-legend .lg { display: inline-flex; gap: 4px; align-items: center; }
/* the right-hand column: your card, the advice, the free things, what you carry */
.ofc-r-sec { border: 1px solid var(--line); border-radius: 3px; background: var(--bg2); padding: 4px 7px 5px; }
.ofc-r-sec > .hd { font: 700 11px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); margin-bottom: 3px; display: flex; justify-content: space-between; gap: 6px; }
.ofc-night .ofc-card { margin: 0; gap: 2px; } .ofc-night .ofc-box { width: 15px; height: 19px; font: 11px/17px var(--mono); }
.ofc-night .ofc-card .ofc-cost { display: block; width: 100%; margin: 2px 0 0; font-size: 11.5px; }
.ofc-advice { background: var(--adv); color: var(--adv-ink); border-radius: 2px; padding: 6px 9px 7px; box-shadow: 0 2px 0 rgba(0,0,0,0.35); font: 12px/1.4 var(--mono); position: relative; }
.ofc-advice::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: repeating-linear-gradient(90deg, #cbbf9a 0 5px, transparent 5px 9px); }
.ofc-advice .adv-h { font: 700 11px var(--mono); letter-spacing: 0.16em; color: #fff; background: #7a2f1c; padding: 1px 5px; border-radius: 2px; float: left; margin: 2px 8px 0 0; }
.ofc-advice .adv-do { font-weight: 700; font-size: 13px; margin: 1px 0 2px; } .ofc-advice ol { clear: left; } .ofc-advice .adv-why { color: #4d4636; }
.ofc-advice ol { margin: 2px 0 3px; padding-left: 0; list-style: none; } .ofc-advice li { margin: 0; } .ofc-advice li b { display: inline-block; width: 1.6em; }
.ofc-advice .adv-note { color: #7a2f1c; font-size: 11.5px; }
.ofc-advice .btn { background: #2a2414; color: var(--adv); border-color: #2a2414; padding: 3px 9px; font-size: 12px; margin-top: 4px; }
.ofc-advice .btn:hover:not(:disabled) { background: #000; color: #fff; border-color: #000; }
.ofc-night .ofc-walk { margin: 0 0 3px; } .ofc-night .ofc-walk .btn, .ofc-night .ofc-r-sec .btn { padding: 2px 6px; font-size: 11.5px; text-align: left; }
.ofc-night .ofc-walk .ofc-cost { font-size: 11px; margin: 1px 0 0 2px; line-height: 1.3; }
.ofc-night .ofc-walk .ofc-cost.clamp { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.ofc-night .ofc-r-sec .row { margin: 0 0 3px; gap: 4px 6px; } .ofc-night .ofc-r-sec .ofc-cost { font-size: 11px; }
.ofc-night .ofc-r-sec .ofc-lab { margin: 4px 0 1px; font-size: 11px; }
.ofc-root .btn.ofc-next::after { content: "ADVISED"; display: inline-block; margin-left: 6px; background: var(--adv); color: var(--adv-ink); font: 700 11px/1.2 var(--mono); padding: 0 4px; border-radius: 2px; letter-spacing: 0.04em; }
.ofc-root .btn.ofc-next { border-color: var(--adv); box-shadow: none; } .ofc-root .btn.ofc-next:not(.btn-go):not(.btn-warn) { color: var(--ink); }
.ofc-ncarry .it { display: flex; gap: 4px; align-items: center; justify-content: space-between; font-size: 11.5px; } .ofc-ncarry .it .btn { padding: 0 4px; font-size: 11px; }
.ofc-ncarry .it .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; } .ofc-ncarry .it .bt { flex: none; display: flex; gap: 2px; }
.ofc-ncarry .lab.w { flex: none; width: 92px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: 0.04em; } .ofc-ncarry .it .btn { text-transform: lowercase; }
@media (max-height: 860px) and (min-width: 701px) {
  .ofc-status .st-where { display: none; }
  /* A short window: the same screen, packed closer. */
  .ofc-night { gap: 4px; line-height: 1.22; } .ofc-status { padding: 3px 8px 4px; } .ofc-status .st-stage { font-size: 14px; }
  .ofc-chip, .ofc-stand { padding: 1px 4px; line-height: 1.15; } .ofc-thing { padding: 2px 3px; } .b-acts { gap: 2px; padding: 2px; } .ofc-thing .tc { gap: 2px; }
  .b-cell { min-height: 30px; padding: 2px; gap: 1px 4px; } .b-beatlab { padding: 2px 5px; } .b-beatlab.sel { padding: 1px 4px; } .b-head { padding: 2px 5px; }
  .ofc-r-sec { padding: 3px 6px 4px; } .ofc-advice { padding: 4px 8px 5px; line-height: 1.3; } .ofc-advice .btn { margin-top: 2px; padding: 2px 8px; }
  .ofc-tstrip { padding: 3px 5px; gap: 3px 8px; } .ofc-right, .ofc-left { gap: 4px; } .ofc-night .ofc-walk .ofc-cost { line-height: 1.2; }
  .fl-room { padding: 2px 5px; line-height: 1.2; } .ofc-night .ofc-mate { padding: 3px 6px; line-height: 1.25; } .ofc-r-sec > .hd { margin-bottom: 1px; }
}
.ofc-ncarry .lab { color: var(--dim); font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; } .ofc-ncarry .row2 { font-size: 11.5px; color: var(--dim); }
.ofc-ncarry .row2.one { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-night .ofc-mate { margin: 0; padding: 4px 7px; font-size: 11.5px; }
.ofc-night .ofc-mate .ords { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 3px; } .ofc-night .ofc-mate .ords .btn { padding: 1px 4px; font-size: 11px; letter-spacing: 0.02em; }
.ofc-night .ofc-mate .said { font-size: 11px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-night .ofc-mate .mcard, .ofc-night .ofc-mate .carry { font-size: 11px; } .ofc-night .ofc-mate .carry .btn { padding: 0 4px; font-size: 11px; }
/* the drawers: the night book, the directory, the notes and the keys, over the board */
.ofc-drawer { position: absolute; inset: 0; z-index: 6; background: var(--bg); border: 1px solid var(--amber); border-radius: 4px; display: flex; flex-direction: column; }
.ofc-drawer .dr-h { display: flex; justify-content: space-between; align-items: center; padding: 5px 9px; background: var(--bg2); border-bottom: 1px solid var(--line); font: 700 12px var(--mono); letter-spacing: 0.1em; }
.ofc-drawer .dr-b { padding: 8px 12px; overflow-y: auto; flex: 1 1 auto; font: 12.5px/1.5 var(--mono); }
.ofc-drawer .ofc-log { max-height: none; } .ofc-drawer p { max-width: 90ch; margin: 0 0 8px; } .ofc-drawer p b { color: var(--amber); }
.ofc-dock { display: none; }
.ofc-tender-pic { display: block; }
.ofc-pattern { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 6px; margin: 4px 0 8px; }
.ofc-pcard { display: flex; gap: 9px; align-items: flex-start; text-align: left; font: 12px/1.35 var(--mono); color: var(--paper-ink); background: #e2d9bd; border: 1.5px solid #9a927a; border-radius: 3px; padding: 6px 8px; cursor: pointer; }
.ofc-pcard:hover { border-color: var(--paper-ink); } .ofc-pcard.mine { border: 2.5px solid var(--paper-ink); background: #f6efd9; padding: 5px 7px; }
.ofc-pcard .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; } .ofc-pcard .nm b { font-size: 13px; letter-spacing: 0.06em; text-transform: uppercase; }
.ofc-pcard .on-t { font-size: 11px; font-weight: 700; color: #7a2f1c; margin-left: 8px; letter-spacing: 0.06em; }
.ofc-pcard .ln { font-size: 11.5px; } .ofc-pcard .ln.st { color: #5d5846; } .ofc-pcard .pic { flex: none; background: #1b332c; border-radius: 3px; padding: 4px; line-height: 0; }
@media (max-height: 640px) and (min-width: 701px) { .ofc-night { height: auto; } .ofc-left, .ofc-right { overflow: visible; } }
@media (max-width: 1100px) and (min-width: 701px) { .ofc-main { grid-template-columns: minmax(0, 1fr) 290px; } .ofc-board { grid-template-columns: 104px var(--cols, repeat(var(--n), minmax(0, 1fr))); } }
@media (max-width: 700px) {
  #place:has(> .ofc-root .ofc-night) { padding: 6px 8px 0; }
  .ofc-night { height: auto; min-height: 0; padding-bottom: 104px; font-size: 12px; }
  .ofc-status .st-line { white-space: normal; }
  .ofc-floor { display: flex; overflow-x: auto; gap: 4px; padding-bottom: 2px; } .fl-room { flex: 0 0 148px; }
  .ofc-main { display: flex; flex-direction: column; gap: 6px; } .ofc-left, .ofc-right { display: contents; }
  .ofc-main .cardsec { order: 1; } .ofc-main .ofc-advice { order: 2; } .ofc-main .ofc-board { order: 3; } .ofc-main .ofc-tstrip { order: 4; } .ofc-main .ofc-playrow { order: 5; }
  .ofc-main .ofc-mate { order: 6; } .ofc-main .ofc-r-sec.free { order: 7; } .ofc-main .ofc-r-sec.carry { order: 8; }
  .ofc-board { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ofc-board > * { order: var(--o); } .b-corner, .b-beatlab { display: none; }
  .b-head { grid-column: 1 / -1; margin-top: 6px; border-radius: 3px 3px 0 0; } .b-acts { grid-column: 1 / -1; }
  .b-cell .n { display: block; } .b-cell { min-height: 40px; }
  .ofc-chip, .ofc-stand { padding: 6px 8px; font-size: 12px; } .ofc-tstrip .ts-beat button { padding: 6px 10px; }
  .ofc-dock { display: block; position: fixed; left: 0; right: 0; bottom: calc(var(--navbar-h, 56px) + var(--foot-safe, 0px)); z-index: 60; background: var(--bg2); border-top: 2px solid var(--amber); padding: 5px 8px 6px; }
  .ofc-dock .dk-stage { font: 600 12.5px/1.3 var(--mono); color: var(--ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .ofc-dock .dk-adv { font: 12px/1.3 var(--mono); background: var(--adv); color: var(--adv-ink); padding: 2px 6px; margin: 3px 0; border-radius: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ofc-dock .dk-row { display: flex; gap: 6px; } .ofc-dock .dk-row .btn { flex: 1 1 0; min-height: 38px; font-size: 12px; padding: 4px 6px; }
  .ofc-dock .dk-row .dk-a { background: var(--adv); color: var(--adv-ink); border-color: var(--adv); }
  .ofc-drawer { position: fixed; inset: 8px 8px calc(var(--navbar-h, 56px) + 8px) 8px; z-index: 70; }
  .ofc-pattern { grid-template-columns: 1fr; }
}
`;
/**
 * The stage: the room as a side elevation, the corridor of doors above it, the beat track under it. Amber is what you chose and
 * what the pointer is over; the cream paper is advice and nothing else; red is harm; pale yellow is his torch (and so the
 * watchman's own colour); water blue is your partner and nobody else; your tender is green; the Company's units are steel.
 * Everything that frames the stage has a fixed height, so the stage never moves between planning, playing and rest.
 */
export const STAGE_CSS = `
.ofc-night { --st-h: 54px; --corr-h: 44px; --cap-h: 38px; --track-h: 66px; --row-h: 62px; }
@media (max-height: 860px) and (min-width: 701px) { .ofc-night { --st-h: 48px; --corr-h: 42px; --cap-h: 34px; --track-h: 42px; --row-h: 32px; } }
/* the fixed line: a headline and one status line, always */
.ofc-status { height: var(--st-h); box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: center; gap: 1px; }
.ofc-status .st-top { flex-wrap: nowrap; min-width: 0; }
.ofc-status .st-stage { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-status .st-stage.playing { color: var(--amber); }
.ofc-status .st-line { display: block !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ofc-status .st-line.st-warn { color: var(--red); font-weight: 700; }
.ofc-status .st-line .amb { color: #e6c07a; }
.ofc-tabs { flex: none; flex-wrap: nowrap; } .ofc-tabs.inert { opacity: 0.4; pointer-events: none; }
/* the columns */
.ofc-left { overflow: hidden; }
.ofc-left > * { flex: none; }
.ofc-left > .stg-box { flex: 1 1 auto; min-height: 150px; }
.stg-box { position: relative; display: flex; align-items: flex-start; justify-content: center; min-width: 0; }
.stg { position: relative; flex: none; border: 1px solid #2c463c; border-radius: 4px; overflow: hidden; background: #050c0a; box-shadow: inset 0 0 40px rgba(0,0,0,0.8); }
.stg-svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.stg-over { position: absolute; left: 0; right: 0; top: 0; height: 100%; pointer-events: none; font: 12px/1.25 var(--mono); }
.stg-over > * { position: absolute; pointer-events: auto; }
.stg-svg .l-light { mix-blend-mode: screen; } .stg-svg .lamp { mix-blend-mode: screen; }
.stg-svg .torch .cone, .stg-svg .torch .pool { mix-blend-mode: screen; } .stg-svg .torch.plan .cone { opacity: 0.75; } .stg-svg .torch.sweep { opacity: 0.6; }
.stg-svg .bd { opacity: 0.95; } .stg-svg .fl { opacity: 0.7; } .stg-svg .cl { opacity: 0.6; }
.stg-svg .bay-lit { fill: rgba(233,226,207,0.05); stroke: rgba(233,226,207,0.16); stroke-width: 1; }
/* figures */
.stg-svg .fig { transition: opacity 0.3s; } .stg-svg .fig.dim { opacity: 0.42; } .stg-svg .fig.unknown .fig-body { opacity: 0.55; }
.stg-svg .fig .fig-body { transform-box: fill-box; transform-origin: 50% 100%; transition: transform 0.25s; }
.stg-svg .fig.is-flat .fig-label { opacity: 0.6; }
.stg-svg .fig.caught .fig-body { animation: ofc-caught 1.1s forwards; }
@keyframes ofc-caught { 0% { filter: brightness(3); } 30% { filter: brightness(2.4) grayscale(1); } 100% { filter: grayscale(1) brightness(0.6); opacity: 0.35; } }
.stg-svg .fig.held .fig-body { animation: ofc-shake 0.3s 3; } .stg-svg .fig.rough .fig-body { animation: ofc-shake 0.18s 4; }
@keyframes ofc-shake { 0%, 100% { translate: 0 0; } 25% { translate: -3px 0; } 75% { translate: 3px 0; } }
.fig-label rect { fill: #0b1612; stroke: #9fb4a7; stroke-width: 1; } .fig-label text { font: 700 11.5px var(--mono); fill: var(--ink); letter-spacing: 0.06em; }
.fig-label.lab-you rect { fill: #f0b63a; stroke: #1b1405; } .fig-label.lab-you text { fill: #1b1405; }
.fig-label.lab-mate rect { fill: #6fb6d9; stroke: #04101a; } .fig-label.lab-mate text { fill: #04101a; }
.fig-label.lab-watchman rect { fill: #0b1612; stroke: #f0d36a; stroke-width: 1.5; } .fig-label.lab-watchman text { fill: #f0d36a; }
.fig-label.lab-machine rect { fill: #1d2326; stroke: #8b9693; } .fig-label.lab-machine text { fill: #dfe6e3; }
.fig-badge rect { fill: #2a3134; stroke: #8b9693; stroke-width: 1; } .fig-badge text { font: 700 11px var(--mono); fill: #dfe6e3; letter-spacing: 0.05em; }
/* the plan: pale figures of you, the path and its discs, the lanes of the Company's rounds */
.ghost-you { opacity: 0.42; } .ghost-you.sel { opacity: 0.58; } .ghost-you .fb > * { stroke: #1b1405; }
.gchest rect { fill: #1b1405; stroke: #f0b63a; stroke-width: 2; } .gchest text { font: 700 14px var(--mono); fill: #f0b63a; }
.gchest.bad rect { stroke: #ff6a4f; } .gchest.bad text { fill: #ff9a73; }
.ghost-tnd { opacity: 0.5; }
.gnum circle { fill: #0b1612; stroke: #f0b63a; stroke-width: 2; } .gnum text { font: 700 12.5px var(--mono); fill: #f0b63a; }
.gnum.sel circle { fill: #f0b63a; } .gnum.sel text { fill: #1b1405; }
.gnum.bad circle { stroke: #ff6a4f; } .gnum.bad text { fill: #ff9a73; } .gnum.bad.sel circle { fill: #e2694f; stroke: #e2694f; } .gnum.bad.sel text { fill: #fff; }
.gnum.tnd rect { fill: #0f3426; stroke: #7fd4a0; stroke-width: 1.5; } .gnum.tnd text { font: 700 12px var(--mono); fill: #bff0d3; } .gnum.tnd.sel rect { fill: #2f6e56; }
.gnum.pal circle { fill: #04101a; stroke: #6fb6d9; stroke-width: 1.8; } .gnum.pal text { font: 700 11.5px var(--mono); fill: #9fd0f0; }
.gpath { fill: none; stroke: #f0b63a; stroke-width: 2.6; stroke-dasharray: 8 5; stroke-linecap: round; opacity: 0.95; }
.lane-line { stroke: #8b9693; stroke-width: 2; stroke-dasharray: 5 4; } .lane-line.unk { stroke: #5d6866; stroke-dasharray: 2 6; }
.lane-mk rect { fill: #1d2326; stroke: #b9c4c0; stroke-width: 1.4; } .lane-mk text { font: 700 11px var(--mono); fill: #dfe6e3; }
.lane-mk.sel rect { fill: #dfe6e3; stroke: #fff; } .lane-mk.sel text { fill: #0b1612; }
.lane-mk.held rect { stroke: #7fd4a0; fill: #0f3426; } .lane-mk.held text { fill: #bff0d3; }
.lane-lab { font: 700 11px var(--mono); fill: #b9c4c0; letter-spacing: 0.06em; }
.tnum rect { fill: rgba(20,18,6,0.92); stroke: #f0d36a; } .tnum text { font: 700 11.5px var(--mono); fill: #f0d36a; letter-spacing: 0.06em; }
.stg-svg .harm { opacity: 0.95; } .stg-svg .risk { opacity: 0.8; } .stg-svg .sweep { opacity: 0.2; }
/* tags on the things, the bay names, the floor marks, the open bay's card */
.otag { font: 600 11.5px/1.2 var(--mono); color: var(--ink); background: rgba(6,16,12,0.86); border: 1px solid #4f6f62; border-radius: 2px; padding: 1px 5px; white-space: nowrap; cursor: pointer; display: inline-flex; gap: 5px; align-items: center; box-shadow: 0 1px 3px rgba(0,0,0,0.6); }
.otag:hover { border-color: var(--amber); }
.otag .ks { color: var(--amber); font-weight: 700; } .otag.cover { border-style: dashed; } .otag.free { border-color: #7fd4a0; }
.otag .pip { display: inline-block; width: 8px; height: 8px; border-radius: 4px; } .otag .pip.pen { background: var(--amber); } .otag .pip.adv { background: var(--adv); }
.otag.hid, .stg-harm.hid { visibility: hidden; }
.bc-z { font: 700 12px/1.3 var(--mono); margin: 0 0 3px; } .bc-z.bad { color: #ff9a73; } .bc-z.risk { color: #e6c07a; font-weight: 600; }
.bay-h { font: 700 11px var(--mono); letter-spacing: 0.14em; color: #9fb4a7; text-shadow: 0 1px 2px #000; white-space: nowrap; pointer-events: none !important; opacity: 0.85; }
.bay-mark { font: 700 11.5px/1.2 var(--mono); letter-spacing: 0.08em; color: var(--ink); background: rgba(6,16,12,0.9); border: 1.5px solid #5d7f70; border-radius: 2px; padding: 1px 6px; cursor: pointer; white-space: nowrap; display: inline-flex; gap: 5px; align-items: center; z-index: 2; }
.bay-mark.safe { border-color: var(--good); color: var(--good); } .bay-mark.bad { border-color: #e2694f; color: #ff9a73; } .bay-mark.risk { border-color: #e6c07a; border-style: dashed; color: #e6c07a; } .bay-mark.idle { color: #8c9a94; border-color: #3c5a4e; }
.bay-mark:hover, .bay-mark.open { box-shadow: 0 0 0 1px rgba(240,182,58,0.6); }
.bay-mark.now { background: var(--amber); color: #1b1405; border-color: var(--amber); } .bay-mark.now .ontag { color: #1b1405; }
.bay-card { display: none; box-sizing: border-box; background: rgba(5,13,10,0.95); border: 1px solid #9fb4a7; border-radius: 3px; padding: 5px 7px 6px; box-shadow: 0 4px 14px rgba(0,0,0,0.75); z-index: 5; font: 12.5px/1.3 var(--mono); }
.bay-card.open { display: block; }
.bc-h { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 3px; } .bc-h b { font: 700 12.5px var(--mono); letter-spacing: 0.12em; color: var(--ink); } .bc-n { font-size: 11.5px; color: var(--dim); }
.bay-card { overflow-y: auto; scrollbar-width: thin; } .bc-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 12px; } .bay-card.wide .bc-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.bc-t { border-top: 1px solid #2c463c; padding: 3px 0 2px; } .bc-t.cover .nm::after { content: " (cover)"; color: var(--dim); font-weight: 400; } .bc-t.mach .nm { color: #dfe6e3; }
.bc-l { display: flex; flex-wrap: wrap; gap: 2px 8px; align-items: baseline; } .bc-l .nm { font-weight: 700; color: var(--ink); }
.bc-l .st { font-size: 12px; color: var(--dim); } .bc-l .st.ofc-amb { color: #e6c07a; } .bc-l .st.ofc-good { color: var(--good); }
.bc-m { font-size: 11.5px; color: var(--dim); }
.bc-c { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 3px; }
.bay-card .ofc-chip { font-size: 12.5px; padding: 2px 6px; } .bay-card .ofc-chip small { display: block; margin-left: 0; font-size: 11.5px; }
.bay-card .ofc-stand { display: block; width: 100%; box-sizing: border-box; margin: 0 0 3px; font-size: 12.5px; white-space: normal; text-align: left; }
.bay-card .ofc-stand b { font-weight: 700; } .bay-card .ofc-stand.safe b { color: var(--good); } .bay-card .ofc-stand.bad b { color: #ff9a73; } .bay-card .ofc-stand.risk b { color: #e6c07a; } .bay-card .ofc-stand.idle b { color: var(--dim); }
.bay-card .ofc-stand.now b { color: #1b1405; }
.ofc-chip.free { border-style: dashed; border-color: #7fd4a0; } .freetag { font: 700 10.5px var(--mono); color: #7fd4a0; letter-spacing: 0.06em; margin-left: 5px; }
.ofc-chip:disabled { opacity: 0.5; cursor: default; }
.ofc-chip.ofc-next { border: 1.5px solid var(--adv); } .ofc-chip.ofc-next::after { content: "ADVISED"; display: inline-block; margin-left: 6px; background: var(--adv); color: var(--adv-ink); font: 700 10.5px/1.2 var(--mono); padding: 0 4px; border-radius: 2px; }
.stg-over .ofc-chip { background: rgba(29,59,50,0.95); } .stg-over .ofc-chip.now { background: var(--amber); }
.stg-harm { font: 700 11.5px/1.2 var(--mono); color: #fff; background: #9b2c1c; border: 1px solid #ff9a73; border-radius: 2px; padding: 2px 6px; max-width: 20%; text-align: center; pointer-events: none !important; box-shadow: 0 1px 3px #000; z-index: 3; }
.stg-harm.risk { background: #5a4410; border-color: #e6c07a; color: #fbe3a6; font-weight: 600; }
.stg-harm b { letter-spacing: 0.06em; }
.stg-note { font: 600 11.5px var(--mono); color: var(--dim); background: rgba(6,16,12,0.85); padding: 1px 6px; border-radius: 2px; pointer-events: none !important; white-space: nowrap; }
.stg-note.warn { color: #fbe3a6; border: 1px solid #e6c07a; } .stg-note.good { color: var(--good); }
.stg-edge { font: 600 12px var(--mono); color: var(--ink); background: rgba(6,16,12,0.88); border: 1px solid #5d7f70; border-radius: 3px; padding: 2px 6px; cursor: pointer; white-space: nowrap; }
.stg-edge .k { color: var(--amber); margin-right: 5px; } .stg-edge:hover:not(:disabled) { border-color: var(--amber); color: var(--amber); } .stg-edge:disabled { opacity: 0.5; cursor: default; }
.stg-edge.ofc-next { border: 1.5px solid var(--adv); }
.stg-door { font: 12px var(--mono); background: rgba(6,16,12,0.92); border: 1px solid #cfe3d6; border-radius: 3px; padding: 3px 6px; max-width: 24%; color: var(--ink); }
.stg-door b { display: block; font-size: 11.5px; letter-spacing: 0.06em; color: var(--ink); } .stg-door small { display: block; font-size: 11.5px; color: var(--dim); }
.tg-c { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 2px; }
/* the slips: stamped just above what they concern as the turn plays */
.slip { font: 700 12.5px/1.15 var(--mono); letter-spacing: 0.06em; padding: 3px 8px; border: 2.5px solid currentColor; border-radius: 2px; background: #efe6c8; color: #2a5a3a; white-space: nowrap; pointer-events: none !important;
  animation: ofc-stamp 0.32s cubic-bezier(.2,1.6,.4,1) both; box-shadow: 0 2px 6px rgba(0,0,0,0.6); z-index: 4; }
.slip small { display: block; font: 600 11px var(--mono); letter-spacing: 0; color: #4d4636; text-align: center; }
.slip.bad { color: #9b2c1c; background: #f3dcd2; } .slip.warn { color: #7a5a10; background: #f3ead0; } .slip.plain { color: #4d4636; } .slip.mate { color: #1f5a7a; background: #d8ecf6; }
@keyframes ofc-stamp { 0% { opacity: 0; scale: 1.9; rotate: -9deg; } 70% { opacity: 1; scale: 0.94; rotate: -3deg; } 100% { opacity: 1; scale: 1; rotate: -2deg; } }
/* the beat, stamped in the stage's top corner while it plays */
.stg-beat { position: absolute; left: 10px; top: 8px; z-index: 6; font: 700 22px/1 var(--head, var(--mono)); letter-spacing: 0.1em; color: #f0b63a; background: rgba(5,12,10,0.9); border: 3px solid #f0b63a; padding: 4px 10px 3px; rotate: -3deg; pointer-events: none; opacity: 0; }
.stg-beat span { font-size: 15px; color: #e4ede4; }
.stg-beat.on { opacity: 1; animation: ofc-beat 0.36s cubic-bezier(.2,1.6,.4,1) both; }
@keyframes ofc-beat { 0% { opacity: 0; scale: 2.2; } 70% { opacity: 1; scale: 0.92; } 100% { opacity: 1; scale: 1; } }
.stg-svg .fx-paper { animation: ofc-rise 0.9s ease-out forwards; } @keyframes ofc-rise { 0% { opacity: 0; translate: 0 10px; } 30% { opacity: 1; } 100% { opacity: 0; translate: 0 -70px; } }
.stg-svg .fx-stamp { animation: ofc-down 0.5s ease-in forwards; } @keyframes ofc-down { 0% { translate: 0 -60px; opacity: 0; } 60% { translate: 0 0; opacity: 1; } 100% { opacity: 0; } }
.stg-svg .fx-spark { animation: ofc-spark 0.5s ease-out forwards; transform-box: fill-box; } @keyframes ofc-spark { 0% { opacity: 1; scale: 0.3; } 100% { opacity: 0; scale: 1.5; } }
.stg-svg .fx-flash { mix-blend-mode: screen; animation: ofc-flash2 0.7s ease-out forwards; } @keyframes ofc-flash2 { 0% { opacity: 0.95; } 100% { opacity: 0; } }
.stg-svg .fx-pulse { fill: none; stroke: #fbe3a6; stroke-width: 3; transform-box: fill-box; transform-origin: center; animation: ofc-pulse 0.7s ease-out forwards; }
.stg-svg .fx-pulse.key { stroke: #f0b63a; } .stg-svg .fx-pulse.punch { stroke: #7fd4a0; }
@keyframes ofc-pulse { 0% { opacity: 1; scale: 0.4; } 100% { opacity: 0; scale: 3; } }
/* the line under the stage: two lines kept for it, wrapped, never cut */
.stg-cap { height: var(--cap-h); box-sizing: border-box; overflow: hidden; font: 13px/1.35 var(--mono); color: var(--ink); padding: 1px 4px; display: block; }
.stg-cap > * { vertical-align: baseline; } .stg-cap .cap-btn { margin-right: 8px; }
.stg-cap .fresh { animation: ofc-fade 0.3s ease-out; } .stg-cap .hint { color: var(--dim); font-size: 12px; } .stg-cap .warnl { color: #e6c07a; } .stg-cap .digest { color: #fbe3a6; font-weight: 600; }
.stg-cap.playing { text-align: center; font-size: 13.5px; }
.cap-btn { font: 600 12px var(--mono); color: var(--ink); background: transparent; border: 1px solid #5d7f70; border-radius: 3px; padding: 1px 6px; cursor: pointer; white-space: nowrap; }
.cap-btn .k { color: var(--amber); margin-right: 5px; } .cap-btn:hover { border-color: var(--amber); color: var(--amber); }
@keyframes ofc-fade { from { opacity: 0; } to { opacity: 1; } }
/* the corridor of doors: every room keeps its line, so the strip never changes height */
.ofc-corr { position: relative; flex: none; height: var(--corr-h); box-sizing: border-box; background: linear-gradient(#0d1b16, #10231d); border: 1px solid var(--line); border-radius: 3px; padding: 2px 3px 14px; }
.cr-rooms { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 3px; }
.cr-room { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto auto; gap: 0 5px; align-items: center; text-align: left; background: transparent; border: 1px solid transparent; border-radius: 2px; padding: 1px 3px; cursor: pointer; color: var(--dim); font: 11px/1.2 var(--mono); min-width: 0; }
.cr-room:hover { border-color: var(--amber); }
.cr-door { grid-row: span 2; width: 20px; height: 26px; border: 1.5px solid #6f8f80; border-bottom: none; border-radius: 2px 2px 0 0; background: #1b332c; color: var(--ink); font: 700 11px/24px var(--mono); text-align: center; }
.cr-lift { font-size: 10px; font-weight: 700; letter-spacing: 0; line-height: 24px; } .cr-room.landing .cr-door { background: #22423a; width: 30px; }
.cr-room.here .cr-door { border-color: var(--amber); background: #3e2a0a; color: var(--amber); } .cr-room.here .cr-nm { color: var(--amber); }
.cr-room.unseen .cr-door { border-style: dashed; background: transparent; } .cr-room.shut .cr-door { border-right: 4px solid #cfe3d6; }
.cr-room.side .cr-door { height: 20px; }
.cr-nm { color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; } .cr-due { color: #b9c4c0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cr-room.wm .cr-due { color: #f0d36a; }
.cr-marks { position: absolute; left: 3px; right: 3px; bottom: 1px; height: 13px; pointer-events: none; }
.cr-set { position: absolute; bottom: 0; transform: translateX(-50%); display: inline-flex; gap: 3px; white-space: nowrap; }
.cr-mark { font: 700 11px/12px var(--mono); padding: 0 4px; border-radius: 6px; white-space: nowrap; }
.cr-mark.you { background: #f0b63a; color: #1b1405; } .cr-mark.pal { background: #6fb6d9; color: #04101a; }
.cr-mark.wm { background: #0b1612; color: #f0d36a; border: 1px solid #f0d36a; display: inline-flex; gap: 2px; align-items: center; line-height: 9px; } .cr-mark.wm .ofc-ico { vertical-align: 0; }
/* the beat track: three cards, fixed in height */
.ofc-track { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; flex: none; height: var(--track-h); }
.tk { border: 1px solid #2c463c; border-radius: 3px; background: #10231d; padding: 3px 7px; cursor: pointer; min-width: 0; font-size: 12px; line-height: 1.3; overflow: hidden; box-sizing: border-box; }
.tk:hover { border-color: #6f8f80; }
.tk.sel { border: 2px solid var(--amber); padding: 2px 6px; background: #1a2e22; }
.tk.bad { box-shadow: inset 3px 0 0 #e2694f; } .tk.risk { box-shadow: inset 3px 0 0 #e6c07a; }
.tk-h { display: flex; gap: 6px; align-items: baseline; white-space: nowrap; min-width: 0; }
.tk-h b { flex: none; font: 700 12px var(--mono); letter-spacing: 0.08em; color: var(--dim); } .tk.sel .tk-h b { color: var(--amber); }
.tk-h .tk-a { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; min-width: 0; } .tk-h .tk-at { flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.tk-now { flex: none; font-weight: 700; color: var(--amber); font-size: 11px; margin-left: auto; } .tk-key { flex: none; color: var(--dim); font-size: 11px; margin-left: auto; }
.tk-clear { flex: none; margin-left: auto; font: 11px var(--mono); color: var(--dim); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.tk-r2, .tk-r3 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.tk-l { font-weight: 700; font-size: 11px; letter-spacing: 0.06em; color: #f0b63a; margin-right: 5px; } .tk-l.tnd { color: #7fd4a0; } .tk-l.pal { color: #9fd0f0; margin-left: 8px; }
.tk-a { color: var(--ink); } .tk-a.asis { color: var(--dim); } .tk-at { color: var(--dim); }
.tk-m { color: #d8dfdc; margin-right: 8px; } .tk-m.unk { color: var(--dim); } .tk-m.torch { color: #f0d36a; }
.tk-r3.z.bad { color: #ff9a73; font-weight: 700; } .tk-r3.z.risk { color: #e6c07a; } .tk-r3.z.ok { color: var(--good); }
@media (max-height: 860px) and (min-width: 701px) { .tk-h .tk-at { display: none; } .tk-r3:not(.z) { display: none; } .tk:has(.tk-r3.z) .tk-r2 { display: none; } .tk { padding: 2px 6px; } .tk.sel { padding: 1px 5px; } }
.tk.play { cursor: default; } .tk-out { display: flex; flex-wrap: wrap; gap: 1px 8px; }
.tk-ev { font: 700 11.5px var(--mono); letter-spacing: 0.03em; animation: ofc-fade 0.3s; white-space: nowrap; }
.tk-ev.good { color: var(--good); } .tk-ev.bad { color: #ff9a73; } .tk-ev.warn { color: #e6c07a; } .tk-ev.plain { color: var(--dim); } .tk-ev.mate { color: #9fd0f0; }
.tk.last { cursor: default; background: #0d1d18; }
@media (max-height: 860px) and (min-width: 701px) { .tk.play .tk-h { display: inline-flex; margin-right: 8px; } .tk.play .tk-h .tk-key { display: none; } .tk.play { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 0 8px; line-height: 1.12; padding-top: 1px; padding-bottom: 0; } .tk.play .tk-h b { font-size: 11px; } .tk-ev { font-size: 11px; line-height: 1.12; } .tk.play .tk-out { display: contents; } }
/* the row under the track: Play and your tender; while a turn plays, the show's controls */
.ofc-playrow { height: var(--row-h); box-sizing: border-box; display: flex; flex-wrap: nowrap; gap: 4px 10px; align-items: center; overflow: hidden; }
.ofc-playrow > .btn { flex: none; padding: 5px 12px; } .ofc-playrow > .ofc-cost { flex: 0 1 auto; max-width: 200px; margin: 0; font-size: 12px; }
.ofc-tstrip { flex: 1 1 auto; min-width: 0; padding: 2px 6px; gap: 3px 10px; align-self: stretch; overflow: hidden; }
.ofc-tstrip .ts-head { gap: 6px; } .ofc-tstrip .ts-head b { display: inline; font-size: 12px; } .ofc-tstrip .ts-stats { font-size: 11.5px; }
.ofc-tstrip .ts-lab { font-size: 11.5px; color: var(--dim); align-self: center; }
.ofc-tstrip .ofc-chip { font-size: 12px; }
@media (max-height: 860px) and (min-width: 701px) { .ofc-tstrip { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; } .ofc-tstrip .ts-head, .ofc-tstrip .ts-beat { flex: none; white-space: nowrap; } .ofc-tstrip .ts-stats { display: none; } .ofc-tstrip .ts-acts { flex-wrap: nowrap; } .ofc-playrow > .ofc-cost { max-width: 150px; font-size: 11.5px; line-height: 1.2; } }
.ofc-playrow.ctl .btn.ctl { font-size: 12.5px; padding: 4px 10px; } .ofc-playrow.ctl .btn.ctl .k { color: var(--amber); margin-right: 6px; } .ofc-playrow.ctl .btn.ctl.on { border-color: var(--amber); color: var(--amber); }
.ofc-playrow .ctl-where { max-width: none; color: var(--ink); }
/* the right-hand column */
.ofc-night .ofc-advice { font-size: 12.5px; } .ofc-night .ofc-r-sec { font-size: 12px; }
.ofc-r-sec.carry .cs-tog { display: none; font: 11px var(--mono); color: var(--dim); background: none; border: 0; text-decoration: underline; cursor: pointer; }
.ofc-r-sec.carry .cs-sum { display: none; font-size: 12px; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (max-height: 860px) and (min-width: 701px) {
  .ofc-r-sec.carry .cs-tog { display: inline; } .ofc-r-sec.carry:not(.open) .cs-full { display: none; } .ofc-r-sec.carry:not(.open) .cs-sum { display: block; }
}
.ofc-night.is-playing .ofc-r-sec.carry .cs-full, .ofc-night.is-playing .pl-carry { display: block; }
.ofc-watching { border: 1px dashed #5d7f70; border-radius: 3px; padding: 6px 9px; font: 12.5px/1.4 var(--mono); color: var(--dim); } .ofc-watching b { color: var(--amber); letter-spacing: 0.08em; }
.ofc-watching.short { padding: 4px 8px; }
.pl-carry .it { display: flex; gap: 6px; font-size: 12px; } .pl-carry .lab { color: var(--dim); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; } .pl-carry .lab.w { flex: none; width: 92px; }
.pl-carry .new { color: var(--good); animation: ofc-flash 1.2s; }
.ofc-box.punch { animation: ofc-punch 0.6s ease-out; } @keyframes ofc-punch { 0% { transform: scale(1.8); background: var(--amber); } 100% { transform: scale(1); } }
.ofc-phone { display: none; }
@media (prefers-reduced-motion: reduce) { .ofc-sheet table.reckon tr.rk, .ofc-sheet .stamp.late, .slip, .stg-beat.on { animation: none !important; } }
.ofc-sheet table.reckon tr.rk { animation: ofc-reckon 0.35s ease-out both; animation-delay: calc(var(--i) * 0.45s + 0.2s - var(--gone, 0s)); }
.ofc-sheet table.reckon tr.rk.total th { border-top: 2px solid var(--paper-ink); font-size: 13px; }
.ofc-sheet table.reckon .run { color: #7a2f1c; font-weight: 700; }
.ofc-sheet table.reckon.still tr.rk { animation: none; }
@keyframes ofc-reckon { from { opacity: 0; transform: translateX(-12px); background: rgba(240,182,58,0.5); } to { opacity: 1; transform: none; background: transparent; } }
.ofc-sheet .stamp.late { animation: ofc-stamp 0.4s cubic-bezier(.2,1.6,.4,1) both; animation-delay: calc(var(--i) * 0.45s + 0.1s - var(--gone, 0s)); }
@media (max-width: 700px) {
  .ofc-night { --st-h: auto; --corr-h: auto; --cap-h: auto; --track-h: auto; --row-h: auto; }
  .ofc-left > .stg-box { min-height: 0; height: 52vw; flex: none; }
  .stg-over .otag, .stg-over .bay-mark, .stg-over .stg-edge, .stg-over .stg-door, .stg-over .stg-harm { display: none; }
  .ofc-phone { display: flex; flex-direction: column; gap: 6px; } .ofc-phone .bay-card { display: block; position: static; }
  .ofc-track { grid-template-columns: 1fr; } .cr-rooms { grid-template-columns: repeat(4, minmax(0, 1fr)); } .cr-due { display: none; }
  .cr-marks { display: none; } .ofc-corr { padding-bottom: 2px; } .cr-room.wm .cr-door { border-color: #f0d36a; }
  .ofc-main .ofc-left { display: flex; flex-direction: column; gap: 6px; order: 3; } .ofc-main .ofc-advice { order: 1; } .ofc-main .cardsec { order: 2; }
  .ofc-playrow { flex-wrap: wrap; height: auto; } .ofc-status .st-stage { white-space: normal; flex: 1 1 100%; } .ofc-status .st-top { flex-wrap: wrap; } .ofc-tabs { flex-wrap: wrap; } .ofc-status { height: auto; }
}
/* the briefing: the lift landing with the tenders to pick, Clock in beside the fixed line, the sheet behind drawers */
.ofc-brief .ofc-status .st-top .btn { flex: none; padding: 4px 12px; font-size: 12.5px; }
.ofc-brief .ofc-main { grid-template-columns: minmax(0, 1fr) 360px; }
.ofc-depts { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; flex: none; } .ofc-depts .lab { font: 700 11px var(--mono); letter-spacing: 0.1em; color: var(--dim); margin-right: 4px; }
.ofc-left.brief > .ofc-picked, .ofc-left.brief > .ofc-three-row { flex: none; }
.ofc-picked { display: flex; gap: 10px; align-items: center; border: 1px solid #2f6e56; background: #12281f; border-radius: 3px; padding: 5px 9px; font-size: 12.5px; line-height: 1.35; }
.ofc-picked b { color: #9fe0bd; letter-spacing: 0.05em; } .ofc-picked .dim { color: var(--dim); font-size: 12px; } .ofc-picked .ofc-tender-pic { flex: none; }
.ofc-three-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; font-size: 12px; line-height: 1.35; }
.ofc-three-row > div { border: 1px solid var(--line); background: var(--bg2); border-radius: 3px; padding: 4px 8px; } .ofc-three-row b { color: var(--ink); letter-spacing: 0.06em; font-size: 11.5px; }
.ofc-right.brief .ofc-banner { margin: 0; font-size: 12.5px; } .ofc-right.brief .intro { font-size: 12.5px; line-height: 1.45; color: var(--ink); }
.ofc-right.brief .ofc-hall .row { flex-wrap: wrap; gap: 3px 8px; margin: 4px 0; font-size: 12px; } .ofc-right.brief .ofc-hall .btn { padding: 2px 8px; font-size: 12px; }
.ofc-right.brief .sigs .ofc-sheet { margin: 0; padding: 6px 9px; font-size: 12px; }
.stg-svg .fig.pick { cursor: pointer; } .stg-svg .fig.pick:not(.mine) { opacity: 0.8; } .stg-svg .fig.pick:hover { opacity: 1; } .stg-svg .fig.pick:hover .fig-body { filter: brightness(1.35); }
.stg-svg .fig.pick:focus { outline: none; } .stg-svg .fig.pick:focus-visible .fig-label rect { stroke: var(--amber); stroke-width: 2; }
.fig-label.lab-tender rect { fill: #0f3426; stroke: #7fd4a0; } .fig-label.lab-tender text { fill: #c8f0da; font-size: 11px; }
.stg-svg .fig.mine .fig-label rect { fill: #f0b63a; stroke: #1b1405; } .stg-svg .fig.mine .fig-label text { fill: #1b1405; }
.ofc-drawer.brief .dr-b .ofc-sheet { margin-bottom: 8px; }
@media (max-width: 700px) { .ofc-brief .ofc-main { display: flex; flex-direction: column; } .ofc-three-row { grid-template-columns: 1fr; } .ofc-brief .ofc-status .st-top { flex-wrap: wrap; } }
/* the docket: one window; the toast that may come with it is kept to the right, clear of the sheet */
.ofc-debrief .ofc-main { grid-template-columns: minmax(0, 1fr) 380px; }
.ofc-left.dk { overflow-y: auto; } .ofc-left.dk .ofc-sheet.docket { margin: 0; flex: none; }
.ofc-sheet.docket h3 { font-size: 22px; } .ofc-sheet.docket h4 { margin: 10px 0 3px; }
.ofc-debrief .ofc-right.brief { padding-bottom: 96px; } .ofc-debrief .ofc-r-sec { font-size: 12.5px; line-height: 1.4; }
.ofc-debrief .ofc-folded.ofc-dark { margin: 0; }
body:has(.ofc-debrief) #toasts { left: auto; right: 18px; transform: none; width: min(380px, calc(100vw - 24px)); }
/* while a turn plays, the night book of the turn fills the rest of the right-hand column */
.ofc-night.is-playing .ofc-right { overflow: hidden; } .ofc-r-sec.book { flex: 1 1 auto; min-height: 60px; display: flex; flex-direction: column; }
.ofc-log.live { flex: 1 1 auto; min-height: 0; max-height: none; overflow-y: auto; font-size: 12px; padding: 4px 6px; } .ofc-log.live .fresh { animation: ofc-fade 0.4s; }
`;
