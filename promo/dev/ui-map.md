# S1 Arena UI map (for scene scripts)

Selectors as they appear in the source at v0.3.2. Verify on the live page when a scene depends on one.

## Layering

- `canvas#arena`, `#labels`, `#callouts`, `#hud`, `#designer` (index.html).
- Overlays hide with class `hidden`: Garage `#designer.dz`; Season `div.sz`; Users `div.sz.ac`.
  **Users also carries `.sz`**: scope season selectors as `.sz:not(.ac)` and users as `.sz.ac`.
- The arena match keeps running behind every overlay.
- Toast: `div.dz-toast` (hidden after 3.2 s).
- Debug handle: `window.__s1 = { world, brains, sound, scene, effects, designer, roster, season }`.

## Arena HUD (`src/ui/hud.ts`)

- Top bar: `#hud-match`, `#hud-version` (click: What's new), `#hud-phase`, `#hud-time`, `#hud-hazards` (`.hz` chips, `.hz-row`).
- Side panels: `#hud-jev` (`.jev-title`, `.jev-grid`), `#hud-net` (trained brain).
- Control bar `#hud-controls`, buttons `button[data-k=…]`:

| data-k | text | key |
|---|---|---|
| `pause` | Pause / Resume | P, Esc |
| `s05` `s1` `s2` | ½× 1× 2× (`.on`) | − / = |
| `cam` | Auto cam / Free cam | V |
| `debug` | Debug (`.on`) | ` or F3 |
| `sound` | 🔊 | M |
| `fullscreen` | ⛶ | F11 |
| `keys` | ? Keys | H |
| `alljev` `alltrained` `allbase` | All Jev / All Trained / All Baseline | 8 / 9 / 0 |
| `account` | user name + ◈ balance | U |
| `garage` | Garage | G |
| `season` | Season | **Tab** |
| `new` | New match | N |

- Bot cards `#hud-cards > .card` (no ids; in roster order; match by `.card-name` text). States `.dead`, `.danger`, `.low`.
  - `.card-head` > `.card-icon`, `.card-title` (`.card-name`, `.card-weapon`), `button.brain-toggle` (click cycles
    Jev → Trained → Baseline; class `jev|trained|baseline`, `busy` while a Jev request is out; text JEV / TRAINED / BASELINE).
  - `.bar.hp` (`.fill`, `.bar-text`), `.charge-row`, `.card-status`.
  - `.decision` > `.decision-main` (`.maneuver`, `.target`), `.probs > .prob` (top 3), `.decision-meta` (`.danger`, `.latency`).
- Over the bots: `#labels .tag` (`.bubble`, `.tag-chip`), `.floater` damage numbers, `#callouts .callout`.
- Ticker `#hud-ticker > .line` (max 5; hidden while the log is open).
- Result `#hud-result` > `.result-card` (no buttons; N or 9 s auto-advance; not shown for season matches).
- What's new / key list share `#hud-news` (`data-panel="news"|"keys"`), close `button.news-close` or Esc.

## Event log (`src/ui/eventlog.ts`)

- Root `.evlog` (`.open`). Tab `button.evlog-tab`, badge `.evlog-badge`. Key L toggles; `/` opens and focuses search; Esc closes.
- Panel: `.evlog-title`, `.evlog-count`; buttons `button.evlog-btn` (Copy, Clear, `.evlog-min`).
- Search `input.evlog-search`. Category chips `.evlog-chip.cat-thought|cat-action|cat-hazard|cat-match` (`.on`; click toggles,
  double-click solos). This-match toggle `.evlog-chip.evlog-matchonly`. Bot chips `.evlog-bots .evlog-chip.evlog-bot` (text = callsign).
- List `.evlog-list` with `.evlog-row.cat-<cat>` (`.evlog-time`, `.evlog-who`, `.evlog-src.src-<jev|trained|baseline|fallback>`, `.evlog-msg`, `.evlog-detail`).
- "N new" pill `button.evlog-jump`: only when the list is scrolled up more than 24 px.

## Garage (`src/ui/designer.ts`, `library.ts`)

Direct handlers; the editor, spec sheet and roster are rebuilt after almost every edit: **re-query after each action**.
The window key handler ignores keys while focus is in an input/textarea/select. Open: G or `[data-k="garage"]`; close: `.dz-head [data-a="close"]`, Esc, G.

- Header `.dz-head`: `#dz-designer`; slots `#dz-roster .dz-slot[data-slot="0..3"]` (`.on`, `.bad`);
  `.dz-actions [data-a="sim"]` (Simulate), `[data-a="import"]`, `[data-a="export"]`, `[data-a="deploy"]` (starts an exhibition
  match with the roster and closes the Garage; an illegal build shows a toast instead), `[data-a="close"]`.
- Tabs `.dz-tabs button[data-tab="build|baseline|jev|trained|library"]` (`.on`). Content in `#dz-editor` (`.dz-editor-body` scrolls).
- Left column `#dz-preview`: `canvas#dz-canvas` turntable, `input#dz-name` (callsign, max 14, uppercased), `input#dz-tagline`,
  `.dz-swatches .dz-swatch[data-color]`, `[data-a="save"]` (Save build), `[data-a="reset"]` (Reset to stock).
- **Build tab**: weapon `.dz-weapons .dz-weapon[data-kind="saw|hammer|grabber|flipper|spinner|torch|ram"]` (switching loads that
  weapon's stock brain). Parts `.dz-part` with `button.dz-seg[data-part=<k>][data-level="1..5"]`, keys armor, motor, frame,
  steering, power, cycle, wedge, traction, gyro, sensors. Click segment L to set level L; clicking the current level lowers it by one.
  Techniques `.dz-chips .dz-chip[data-tech=<maneuver>]` (`.on`, `.locked`, `.required`).
- **Spec sheet** `#dz-spec`: `.dz-budget(.over)` ring + `.dz-budget-text b`; `.dz-class`; `.dz-stats .dz-stat` (`small.up|.down` deltas);
  `.dz-kvs .dz-kv`; `ul.dz-problems li` or `.dz-ok`; result panels `#dz-tune`, `#dz-ab`, `#dz-sim`.
- **Baseline tab** (rules and tuning): `#dz-editor [data-a="sim"]` Quick sim (12 matches), `[data-a="ab"]` A/B vs stock,
  `[data-a="reset-brain"]`. Targeting: `select[data-tk="prefer"]`, ranges `[data-tk="finishBelow"]`, `[data-tk="finishWithin"]`,
  tune buttons `.dz-tune[data-tune="tk|finishBelow"]`. Rules `.dz-rules > article.dz-rule[data-rule=<id>]` (`.match` would fire,
  `.firing`), `.dz-rule-stat` (after a quick sim), tools `[data-rmove][data-dir]`, `[data-rdup]`, `[data-rdel]`;
  THEN `select[data-rk="maneuver"]`, `select[data-rk="target"]`; add `button.dz-add.big[data-radd]`.
  Conditions `.dz-cond[data-cond="rule:<id>:<idx>"]` (`.ok` green / `.no` red while an exhibition match is fighting and the slot's
  bot is alive), `select[data-ck="s"|"op"|"v"]`, range `[data-ck="v"]`, tune `.dz-tune[data-tune="cond|rule:<id>|<idx>"]`,
  remove `.dz-x[data-cdel]`, add `.dz-add[data-cadd=<path>]`.
- **Tuner**: a ⚙ sweeps 7 values × 10 matches into `#dz-tune`: `.dz-sim-head`, `.dz-tune-bars > button.dz-tune-bar[data-tv="0..6"]`
  (`.current`, `.best`, `.pending`); click a bar to apply; `[data-a="tune-close"]`. A/B results in `#dz-ab` (`[data-a="ab-close"]`).
  Quick sims yield with `setTimeout(0)` between matches, so they need film or skipped time to progress.
- **Jev tab**: `textarea.dz-ta[data-prompt="maneuverPrompt|targetPrompt|dangerPrompt"]`; technique gates
  `article.dz-tech[data-gate=<maneuver>]` (`.offered` live), `textarea[data-tdesc]`; speculative questions `article.dz-tech[data-spec]`;
  live "what Jev sees" `pre#dz-live-json`.
- **Trained tab**: presets `.dz-chip[data-preset="balanced|berserker|turtle|showboat|hazard|grudge|wildcard"]`; sliders
  `input[type=range][data-style="aggression|caution|killer|survival|showboat|hazards|decisiveness|commitment|grudge|nerves"]`;
  bias `input[data-bias=<m>]`; `[data-a="style-ab"]` Test style (32 matches, into `#dz-ab`, close `[data-a="sab-close"]`);
  live table `#dz-net-live`.
- **Library tab**: cards `article.dz-lib-card`; `[data-lstock="<kind>"]` loads a stock bot into the selected slot;
  `[data-lload=<id>]` loads a saved build; `[data-ldel]`; rosters `input#dz-roster-name` + `[data-a="roster-save"]`,
  rows `article.dz-lib-roster` with `[data-rload]`. Import/export open OS dialogs: leave them alone.
- Slots map to arena bots only in exhibition matches; in a season match the live panels read "— no match running —".

## Season (`src/season/seasonUi.ts`)

One delegated click handler on `[data-act]`; the root is rebuilt on every action (scroll positions reset).
Open: Tab or `[data-k="season"]`; close: `.sz:not(.ac) [data-act="close"]`, Esc.

- Setup: `.sz-picks > button.sz-pick[data-act="pick"][data-id=<i>]` (`.on`; first 8 preselected; click to drop/add),
  `.sz-count`, `button.sz-primary[data-act="start"]` (needs exactly 8).
- Hub header: `.sz-brand h1`, `.sz-pips`, `[data-act="setup"]`, `[data-act="exhibition"]`, `[data-act="abandon"]` (two clicks), `[data-act="close"]`.
- Left: `table.sz-table` rows `tr.zone-final|lastchance|out` (`td.rk`, `td.nm`, `.form`, `td.pts`), `.sz-legend`.
- Middle `.sz-mid`: next fixture `section.sz-next` (`.sz-next-kicker`, `.sz-vs-bot`, `p.sz-hook`, `ul.sz-hooks`),
  `button.sz-primary[data-act="play"]`, `button[data-act="sim"]`; then the betting panel; then
  `section.sz-recap` (`ul.sz-headlines`, `table.sz-result`).
- Right `.sz-side`: `ul.sz-stories li.sz-feud`, `ul.sz-schedule` (`li.played[data-act="rec"]`, `li.next`, `li.tbd`).
- Champion: `.sz-champion` (`.sz-champ-name`, `.sz-podium`), `ul.sz-awards`, `ul.sz-story`.
- Resume chip `div.sz-chip` (startup only, when a saved season exists).
- Flow: `play` hides the hub, locks betting on that fixture and starts it (3 s countdown, up to 180 s). No input needed.
  At the end the result is recorded, prizes paid, bets settled; **3.8 s later the hub reopens by itself**. `sim` resolves
  the next fixture instantly. Ten matches: 8 league, Last Chance, Grand Final. N during a season starts the next fixture.

## Betting (`src/betting/deskUi.ts`), inside the hub's `.sz-mid`

- `section.sz-panel.bt`; tabs `.bt-tabs button[data-act="bet-tab"][data-id="round|season|mine"]`; wallet `.bt-wallet b`.
- Pricing in progress: `.bt-pricing` (`.bt-progress > i`). Prices need a few real seconds after a season starts and after
  every result; a fixture played before its prices are ready has no markets. Wait for `.bt-pricing` to go.
- Markets `.bt-market.k-<match_win|match_top2|match_hcap|match_time|round_top|season_champion|season_finalist|season_league|season_hcap>`
  > `span.bt-kind`, `.bt-sels`. Selection `button.bt-sel[data-act="bet-pick"]` (`span` name, `b` odds; `.on` picked).
- Slip `.bt-slip`: `.bt-slip-what`, `.bt-slip-price`, `input#bt-stake`, chips `[data-act="bet-stake"][data-id="10|25|50"]`,
  `.bt [data-act="bet-place"]` (Place bet), `[data-act="bet-clear"]`. Message `p.bt-msg.ok|.no`.
- My bets: `ul.bt-bets li` with `em.open|won|lost|void`.

## Users (`src/account/accountUi.ts`)

- Root `div.sz.ac`. `ul.ac-users > li.ac-user(.on)`; `button[data-act="switch"][data-id]`; delete needs two clicks.
- Add: `input#ac-new` + `.sz.ac [data-act="new"]` (also switches to the new user). Rename: `input#ac-name` + `[data-act="rename"]`.
- Wallet `.ac-balance b`, `.ac-tiles`, ledger `ul.ac-ledger li.k-<grant|stake|payout|refund|prize>`.
- Designer record: second `.ac-tiles`, `ul.ac-bots`, `table.ac-prizes`.
- Switching user swaps the Garage roster and starts a new exhibition match (unless a season match is playing).

## Showroom (`/dev/showroom.html`, dev server only)

`canvas#arena` and `#labels` only. `window.__show = { scene, world, meshes, effects }`.
Query: `kinds=saw,hammer,…` · `t=<s>` (freeze the 3 s weapon demo cycle) · `view=row|close|arena` · `heading=<rad>` ·
`hurt=0..1` · `burn` · `dead` · `fight=<s>` (arena clock for pit, saws, traps).

## localStorage

`s1.accounts.v1` (profiles, wallets, ledgers; "Player 1" auto-created) · `s1.garage.v1:<profileId>` (a user's four builds) ·
`s1.library.v1` (saved builds and rosters) · `s1.season.v1` · `s1.betting.v1` · `s1.muted`.

## Timing notes

- Exhibition result card auto-advances after 9 s. Ticker lines fade after 7 s.
- No `alert`/`confirm`/`prompt` anywhere; destructive actions are two-click or immediate.
- Jev answers older than 1.2 s of fight clock are dropped: Jev scenes must not fast-forward (`stage.jev = true`).
