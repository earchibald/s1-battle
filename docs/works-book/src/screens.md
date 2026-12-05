# Screens

:::lede
Now that the Deep is drawn and played in turns, the rest of the game has to look and behave as if it belonged with it. Every place below follows the same pattern of interaction and sits in a shared frame, and each main screen has a mock-up. The mock-ups are wireframes, there to show layout and content and to leave art direction open. This part is new and unreviewed {mine}.
:::

## One pattern

Every place in the game works the same way: you commit a small decision, the game plays it out in front of you, and the screen shows what you caused. In the concept only fights worked like this, while a run ended in a receipt and a gift to the town in a changed number.

| Place | Decision committed | Played back as | Outcome shown |
|---|---|---|---|
| The bench | One changed rule | Fifty trial fights, as a bar filling | The win count moving |
| A hearing | A sealed entry, before the docket closes | The fight, at the bell, in the arena view | The result, with the line that says which rule lost it |
| A run | The next hall, or a sale at a bin | The machine moving along the works plan | A line of log |
| The Deep | The next chamber; in a fight, where the lamp points and one item of plant, tool or call per beat | The cab moving on the level plan; a beat of the fight | What is now stowed, what is still unsent and what has been spent |
| An Offices turn | Three beats for you, one for your tender | The three beats, on the room's plan | Who was where when the polisher came through |
| The wall | One crate on one slot | The crate dropping into the drawing | Your name on it, and the bonds it made |
| The Tote | A stake, from the docket | Nothing until the bell | The bet moving down the slip's rows |

The same screens serve both sizes of visit. Two minutes on a phone is enough for one or two decisions (repeating a run, placing a crate, backing a fight, sealing an entry), and an evening goes on a descent or a visit to the Offices, on a larger screen if you have one, with friends on voice.

## The frame

:::html
<div class="mock"><svg viewBox="0 0 720 300" role="img" aria-label="Wireframe of the frame every screen sits in, showing the yard">
<rect class="m-en" x="0" y="0" width="720" height="34"/>
<text class="t-en" x="14" y="22">BRANCH 07 | SHIFT 112</text>
<text class="t-en" x="290" y="22">WHISTLE 3h 41m</text>
<rect class="m-hi" x="520" y="8" width="186" height="18" rx="3"/><text class="t-lamp" x="530" y="21">CHARGE 62/81</text>
<rect class="m-bar" x="0" y="34" width="720" height="30"/>
<rect class="m-paper s-ink" x="10" y="38" width="70" height="26"/><text class="t-b" x="28" y="55">YARD</text>
<text class="t" x="104" y="55">WORKS PLAN</text><text class="t" x="214" y="55">THE DEEP</text><text class="t" x="300" y="55">OFFICES</text><text class="t" x="380" y="55">TOWN</text><text class="t" x="440" y="55">GRANDSTAND</text>
<line class="s-ink" x1="0" y1="64" x2="720" y2="64"/>
<rect class="m-paper s-ink" x="14" y="78" width="420" height="96" rx="4"/>
<text class="t-h" x="26" y="100">DOCKET</text>
<text class="t" x="26" y="120">Line 9 hearing, 14.00 today | Company (Class D saw)</text>
<text class="t" x="26" y="138">Keeper: TIN OPENER</text>
<rect class="m-rule" x="170" y="128" width="150" height="12"/><rect class="m-en" x="170" y="128" width="93" height="12"/>
<text class="t-dim" x="328" y="138">31/50</text>
<rect class="m-none s-ink" x="26" y="148" width="64" height="20" rx="3"/><text class="t-b" x="38" y="162">BENCH</text>
<rect class="m-none s-ink" x="98" y="148" width="118" height="20" rx="3"/><text class="t-b" x="108" y="162">CHANGE KEEPER</text>
<rect class="m-paper s-ink" x="448" y="78" width="258" height="96" rx="4"/>
<text class="t-h" x="460" y="100">RACK</text>
<rect class="m-ink" x="460" y="112" width="34" height="22" rx="3"/><text class="t" x="502" y="127">TEA BREAK | hauler, ready</text>
<rect class="m-rule" x="460" y="142" width="34" height="22" rx="3"/><text class="t" x="502" y="157">STOCK NO. 3 | issue, ready</text>
<rect class="m-paper s-ink" x="14" y="186" width="420" height="62" rx="4"/>
<text class="t-h" x="26" y="208">BOARD</text>
<text class="t" x="26" y="228">3 changes | Line 9 bin: plate for 1 more shift</text>
<text class="t-dim" x="26" y="242">run book: coolant to 17-A cells, 240 to 300</text>
<rect class="m-paper s-ink" x="448" y="186" width="258" height="62" rx="4"/>
<text class="t-h" x="460" y="208">WALL</text>
<text class="t" x="460" y="228">Tram Shed | 41/72 crates</text><text class="t-dim" x="460" y="242">wanted: plate, windings</text>
<rect class="m-dark" x="0" y="262" width="720" height="38"/>
<text class="t-term-hi" x="14" y="286">SLIP ▲</text>
<text class="t-term" x="74" y="286">14.00 Line 9 | TIN OPENER 8/13, 20 on</text>
<text class="t-term-dim" x="360" y="286">│ 3 open</text>
</svg><p class="cap">The frame, shown with the yard open: the whistle and your charge along the top, the places as tabs, the slip along the bottom.</p></div>
:::

The top strip shows time to the next whistle and your charge, and the tabs beneath it are the places. The slip runs along the bottom, showing a price on screens where a fight is being decided and a count of open bets elsewhere (see [The Tote](#tote)). On a phone the tabs become a row of six icons above the slip, and each panel stacks. The frame as built differs in its clock, its tabs and its slip (see What the prototype drew).

## The drawing for each place

Each place is drawn as the kind of engineering drawing that suits it: a plan, a section or an elevation. Using a factory's own drawings tells the places apart at a glance, and it lets most of the game be drawn in line and flat colour, with the arena's existing 3D view kept for fights.

| Place | Drawn as | What it has to show |
|---|---|---|
| The working floors | A plan: halls as rooms, pipes and belts as lines, in blueprint | The routes between halls |
| The Deep | A section through the ground, with the levels stacked and the shaft down one side | How far down you can go |
| A level | A plan of its chambers, lit only where you have been | Which chamber to enter next |
| A fight | The arena's 3D view, from the refuge | The machines fighting |
| The wall | An elevation: the building's front, slot by slot | Where your crate can go |
| An Offices room | A plan with the spots marked, and a strip of three beats beneath | Who stands where on each beat |
| The town | A picture, redrawn as buildings go up | What you have built |

## The Deep

:::html
<div class="mock"><svg viewBox="0 0 720 330" role="img" aria-label="Wireframe of the Deep: a section through twelve levels on the left and the plan of level 5 on the right">
<text class="t-h" x="14" y="24">THE DEEP | SECTION</text>
<rect class="m-ink" x="40" y="36" width="10" height="270"/>
<g>
<rect class="m-bar s-dim" x="56" y="40" width="190" height="60"/><text class="t-b" x="64" y="56">THE OLD STORES</text><text class="t-dim" x="64" y="72">1, 2, 3</text>
<rect class="m-bar s-dim" x="56" y="104" width="190" height="60"/><text class="t-b" x="64" y="120">THE WET LEVELS</text><text class="t-dim" x="64" y="136">4, 5, 6</text>
<rect class="m-bar s-dim" x="56" y="168" width="190" height="60"/><text class="t-b" x="64" y="184">THE HOT END</text><text class="t-dim" x="64" y="200">7, 8, 9</text>
<rect class="m-bar s-dim" x="56" y="232" width="190" height="60"/><text class="t-b" x="64" y="248">THE OLD WORKINGS</text><text class="t-dim" x="64" y="264">10, 11, 12, No. 1 Gate</text>
</g>
<circle class="m-hi s-ink" cx="45" cy="52" r="6"/><circle class="m-hi s-ink" cx="45" cy="70" r="6"/><circle class="m-hi s-ink" cx="45" cy="88" r="6"/><circle class="m-hi s-ink" cx="45" cy="116" r="6"/>
<rect class="m-sig" x="36" y="128" width="18" height="14"/><text class="t-sig" x="180" y="138">YOU: 5</text>
<circle class="m-paper s-ink" cx="45" cy="152" r="6"/>
<text class="t-dim" x="56" y="308">lit: insets you have opened</text>
<text class="t-dim" x="56" y="322">below 12: no plan</text>
<line class="s-ink" x1="270" y1="12" x2="270" y2="320"/>
<text class="t-h" x="286" y="24">LEVEL 5 | PLAN</text><text class="t-dim" x="470" y="24">tide rising | 7/12 charted</text>
<g>
<rect class="m-paper s-ink" x="290" y="50" width="70" height="36"/><text class="t" x="304" y="72">cage</text>
<rect class="m-paper s-ink" x="390" y="50" width="86" height="36"/><text class="t" x="398" y="72">pump room</text>
<rect class="m-none s-dim s-dash" x="506" y="50" width="70" height="36"/><text class="t-dim" x="536" y="72">?</text>
<rect class="m-paper s-ink" x="290" y="124" width="70" height="36"/><text class="t" x="304" y="146">cache</text>
<rect class="m-paper s-ink" x="390" y="124" width="86" height="36"/><text class="t" x="408" y="146">gallery</text>
<rect class="m-hi s-ink" x="506" y="124" width="70" height="36"/><text class="t-lamp" x="526" y="146">YOU</text>
<rect class="m-none s-dim s-dash" x="606" y="124" width="70" height="36"/><text class="t-dim" x="636" y="146">?</text>
<rect class="m-paper s-ink" x="390" y="198" width="86" height="36"/><text class="t" x="412" y="220">plant</text>
<rect class="m-none s-dim s-dash" x="506" y="198" width="70" height="36"/><text class="t-dim" x="536" y="220">?</text>
<line class="s-ink" x1="360" y1="68" x2="390" y2="68"/><line class="s-dim s-dash" x1="476" y1="68" x2="506" y2="68"/>
<line class="s-ink" x1="360" y1="142" x2="390" y2="142"/><line class="s-ink" x1="476" y1="142" x2="506" y2="142"/><line class="s-dim s-dash" x1="576" y1="142" x2="606" y2="142"/>
<line class="s-ink" x1="433" y1="86" x2="433" y2="124"/><line class="s-ink" x1="433" y1="160" x2="433" y2="198"/>
<line class="s-dim s-dash" x1="541" y1="86" x2="541" y2="124"/><line class="s-dim s-dash" x1="541" y1="160" x2="541" y2="198"/>
</g>
<text class="t-dim" x="548" y="110">hum, damp, score marks</text>
<text class="t-dim" x="584" y="176">quiet, dust</text>
<text class="t-dim" x="582" y="250">warm, draught</text>
<rect class="m-dark" x="286" y="262" width="420" height="52" rx="4"/>
<text class="t-term-hi" x="296" y="282">CAB</text><text class="t-term" x="340" y="282">cells 11/18 | plate 3/3 | winder's checks 1</text>
<text class="t-term-hi" x="296" y="302">UNSENT</text><text class="t-term" x="356" y="302">stores lamp | chart: 4 chambers, 1 cache</text>
</svg><p class="cap">The Deep, with the section on the left, where you choose a level and see which insets are open. On the right is the level's plan, lit where you have been, with tells on the ways on.</p></div>
:::

## A fight at the face

:::html
<div class="mock"><svg viewBox="0 0 720 330" role="img" aria-label="Wireframe of a fight: the face in the middle, the refuge on the left, the beat track above and the kit below">
<text class="t-h" x="14" y="24">THE FACE | PUMP GALLERY</text>
<g><text class="t-dim" x="330" y="23">BEAT</text>
<circle class="m-ink" cx="380" cy="19" r="6"/><circle class="m-ink" cx="400" cy="19" r="6"/><circle class="m-ink" cx="420" cy="19" r="6"/><circle class="m-hi s-ink" cx="440" cy="19" r="8"/><circle class="m-none s-dim" cx="462" cy="19" r="6"/><circle class="m-none s-dim" cx="482" cy="19" r="6"/><circle class="m-none s-dim" cx="502" cy="19" r="6"/></g>
<rect class="m-dark" x="110" y="38" width="596" height="196" rx="6"/>
<rect class="m-en" x="470" y="38" width="236" height="196" opacity="0.55"/>
<text class="t-term-dim" x="600" y="56">water</text>
<rect class="m-bar s-ink" x="14" y="92" width="82" height="88" rx="4"/><text class="t-b" x="30" y="118">REFUGE</text><text class="t" x="42" y="138">you</text>
<rect class="m-rule" x="24" y="152" width="62" height="8"/><rect class="m-ink" x="24" y="152" width="62" height="8"/><text class="t-dim" x="24" y="174">plate 3/3</text>
<line class="s-term s-dash" x1="96" y1="136" x2="230" y2="136"/>
<rect class="m-hi" x="230" y="118" width="46" height="36" rx="5"/><text class="t-term-hi" x="206" y="108">COLD CHISEL</text>
<rect class="m-rule" x="206" y="162" width="94" height="7"/><rect class="m-hi" x="206" y="162" width="67" height="7"/><text class="t-term-dim" x="206" y="184">71%, hot blade</text>
<rect class="m-sig" x="430" y="96" width="52" height="42" rx="5"/><text class="t-term" x="414" y="88">PUMP GANGER</text>
<rect class="m-rule" x="414" y="146" width="94" height="7"/><rect class="m-sig" x="414" y="146" width="56" height="7"/>
<circle class="m-sig" cx="560" cy="180" r="9"/><circle class="m-sig" cx="610" cy="150" r="9"/><text class="t-term-dim" x="548" y="208">eel, eel</text>
<path class="m-none s-hi" d="M 480 117 Q 380 150 290 138" marker-end="none"/><text class="t-term-hi" x="330" y="170">will rush</text>
<rect class="m-paper s-ink" x="14" y="246" width="692" height="74" rx="4"/>
<text class="t-b" x="26" y="266">LAMP ON</text><text class="t" x="92" y="266">ganger: winding up to rush (next beat)</text><text class="t-dim" x="420" y="266">plant in reach: east sluice, crane hook</text>
<rect class="m-hi s-ink" x="26" y="280" width="86" height="28" rx="4"/><text class="t-lamp" x="36" y="298">AIM LAMP</text>
<rect class="m-none s-ink" x="122" y="280" width="104" height="28" rx="4"/><text class="t-b" x="132" y="298">OPEN SLUICE</text>
<rect class="m-none s-ink" x="236" y="280" width="92" height="28" rx="4"/><text class="t-b" x="246" y="298">DROP HOOK</text>
<rect class="m-none s-ink" x="338" y="280" width="78" height="28" rx="4"/><text class="t-b" x="348" y="298">FUSEE 1</text>
<rect class="m-none s-ink" x="426" y="280" width="78" height="28" rx="4"/><text class="t-b" x="436" y="298">WELD 2</text>
<rect class="m-none s-ink" x="514" y="280" width="92" height="28" rx="4"/><text class="t-b" x="524" y="298">CALL ▾</text>
<rect class="m-en" x="616" y="280" width="80" height="28" rx="4"/><text class="t-en" x="626" y="298">SAME AGAIN</text>
</svg><p class="cap">A fight, with the beat track along the top. Each beat you aim the lamp, then work an item of plant, use a tool or call your machine.</p></div>
:::

In the real screen the arena's 3D view fills the dark panel. The row beneath it belongs to the operator and holds the lamp, the chamber's plant within reach of the refuge, the tools in your kit, and calls.

## The wall

:::html
<div class="mock"><svg viewBox="0 0 720 230" role="img" aria-label="Wireframe of the wall: a building's front drawn as three rows of slots, filled in three street colours">
<text class="t-h" x="14" y="24">TRAM SHED | SCHEME 6</text><text class="t-dim" x="250" y="23">41/72 crates | raising Saturday</text>
<path class="m-none s-dim s-dash" d="M 40 62 L 360 34 L 680 62"/>
<g id="w">
<text class="t-dim" x="14" y="86">FIT-OUT</text><text class="t-dim" x="14" y="118">FRAME</text><text class="t-dim" x="14" y="150">FOOTINGS</text>
</g>
<g>
<rect class="m-none s-dim" x="80" y="70" width="24" height="24"/><rect class="m-none s-dim" x="106" y="70" width="24" height="24"/><rect class="m-none s-dim" x="132" y="70" width="24" height="24"/><rect class="m-none s-dim" x="158" y="70" width="24" height="24"/><rect class="m-none s-dim" x="184" y="70" width="24" height="24"/><rect class="m-hi s-ink" x="210" y="70" width="24" height="24"/><rect class="m-none s-dim" x="236" y="70" width="24" height="24"/><rect class="m-none s-dim" x="262" y="70" width="24" height="24"/><rect class="m-none s-dim" x="288" y="70" width="24" height="24"/><rect class="m-none s-dim" x="314" y="70" width="24" height="24"/><rect class="m-none s-dim" x="340" y="70" width="24" height="24"/><rect class="m-none s-dim" x="366" y="70" width="24" height="24"/><rect class="m-en s-ink" x="392" y="70" width="24" height="24"/><rect class="m-none s-dim" x="418" y="70" width="24" height="24"/><rect class="m-none s-dim" x="444" y="70" width="24" height="24"/><rect class="m-none s-dim" x="470" y="70" width="24" height="24"/><rect class="m-none s-dim" x="496" y="70" width="24" height="24"/><rect class="m-none s-dim" x="522" y="70" width="24" height="24"/><rect class="m-none s-dim" x="548" y="70" width="24" height="24"/><rect class="m-none s-dim" x="574" y="70" width="24" height="24"/><rect class="m-none s-dim" x="600" y="70" width="24" height="24"/><rect class="m-none s-dim" x="626" y="70" width="24" height="24"/><rect class="m-none s-dim" x="652" y="70" width="24" height="24"/><rect class="m-none s-dim" x="678" y="70" width="24" height="24"/>
<rect class="m-en s-ink" x="80" y="102" width="24" height="24"/><rect class="m-none s-dim" x="106" y="102" width="24" height="24"/><rect class="m-hi s-ink" x="132" y="102" width="24" height="24"/><rect class="m-sig s-ink" x="158" y="102" width="24" height="24"/><rect class="m-none s-dim" x="184" y="102" width="24" height="24"/><rect class="m-en s-ink" x="210" y="102" width="24" height="24"/><rect class="m-hi s-ink" x="236" y="102" width="24" height="24"/><rect class="m-none s-dim" x="262" y="102" width="24" height="24"/><rect class="m-none s-dim" x="288" y="102" width="24" height="24"/><rect class="m-hi s-ink" x="314" y="102" width="24" height="24"/><rect class="m-none s-dim" x="340" y="102" width="24" height="24"/><rect class="m-sig s-ink" x="366" y="102" width="24" height="24"/><rect class="m-en s-ink" x="392" y="102" width="24" height="24"/><rect class="m-hi s-ink" x="418" y="102" width="24" height="24"/><rect class="m-none s-hi" x="444" y="102" width="24" height="24"/><rect class="m-none s-dim" x="470" y="102" width="24" height="24"/><rect class="m-en s-ink" x="496" y="102" width="24" height="24"/><rect class="m-none s-dim" x="522" y="102" width="24" height="24"/><rect class="m-none s-dim" x="548" y="102" width="24" height="24"/><rect class="m-hi s-ink" x="574" y="102" width="24" height="24"/><rect class="m-en s-ink" x="600" y="102" width="24" height="24"/><rect class="m-none s-dim" x="626" y="102" width="24" height="24"/><rect class="m-none s-dim" x="652" y="102" width="24" height="24"/><rect class="m-none s-dim" x="678" y="102" width="24" height="24"/>
<rect class="m-en s-ink" x="80" y="134" width="24" height="24"/><rect class="m-hi s-ink" x="106" y="134" width="24" height="24"/><rect class="m-en s-ink" x="132" y="134" width="24" height="24"/><rect class="m-sig s-ink" x="158" y="134" width="24" height="24"/><rect class="m-sig s-ink" x="184" y="134" width="24" height="24"/><rect class="m-en s-ink" x="210" y="134" width="24" height="24"/><rect class="m-hi s-ink" x="236" y="134" width="24" height="24"/><rect class="m-en s-ink" x="262" y="134" width="24" height="24"/><rect class="m-none s-dim" x="288" y="134" width="24" height="24"/><rect class="m-hi s-ink" x="314" y="134" width="24" height="24"/><rect class="m-sig s-ink" x="340" y="134" width="24" height="24"/><rect class="m-sig s-ink" x="366" y="134" width="24" height="24"/><rect class="m-en s-ink" x="392" y="134" width="24" height="24"/><rect class="m-hi s-ink" x="418" y="134" width="24" height="24"/><rect class="m-hi s-ink" x="444" y="134" width="24" height="24"/><rect class="m-none s-dim" x="470" y="134" width="24" height="24"/><rect class="m-en s-ink" x="496" y="134" width="24" height="24"/><rect class="m-sig s-ink" x="522" y="134" width="24" height="24"/><rect class="m-hi s-ink" x="548" y="134" width="24" height="24"/><rect class="m-en s-ink" x="574" y="134" width="24" height="24"/><rect class="m-sig s-ink" x="600" y="134" width="24" height="24"/><rect class="m-en s-ink" x="626" y="134" width="24" height="24"/><rect class="m-none s-dim" x="652" y="134" width="24" height="24"/><rect class="m-hi s-ink" x="678" y="134" width="24" height="24"/>
</g>
<text class="t-sig" x="398" y="174">your crate goes here: plate, bonds with 12 and 31</text><line class="s-hi" x1="456" y1="128" x2="456" y2="164"/>
<rect class="m-en" x="80" y="190" width="14" height="14"/><text class="t" x="100" y="202">Branch 07</text>
<rect class="m-hi" x="190" y="190" width="14" height="14"/><text class="t" x="210" y="202">Branch 12</text>
<rect class="m-sig" x="300" y="190" width="14" height="14"/><text class="t" x="320" y="202">Branch 31</text>
<text class="t-dim" x="430" y="202">ON HAND 4 plate, 2 windings, 6 coolant</text>
</svg><p class="cap">On the wall, each filled slot is one resident's crate in their street's colour. A slot opens when the one under it is filled, and tapping an open slot shows the bonds a crate there would make.</p></div>
:::

## An Offices turn

:::html
<div class="mock"><svg viewBox="0 0 720 250" role="img" aria-label="Wireframe of an Offices turn: the room's four spots with machines and people, and a grid of three beats to fill">
<text class="t-h" x="14" y="24">BOOKKEEPING (EAST) | PLAN THE TURN</text><text class="t-dim" x="500" y="23">watchman: 2 rooms off</text>
<g>
<rect class="m-paper s-ink" x="14" y="38" width="166" height="80"/><text class="t-b" x="24" y="56">DOOR</text>
<rect class="m-paper s-ink" x="188" y="38" width="166" height="80"/><text class="t-b" x="198" y="56">AISLE</text>
<rect class="m-paper s-ink" x="362" y="38" width="166" height="80"/><text class="t-b" x="372" y="56">DESKS</text>
<rect class="m-paper s-ink" x="536" y="38" width="170" height="80"/><text class="t-b" x="546" y="56">FAR WALL</text>
</g>
<circle class="m-en" cx="44" cy="88" r="12"/><text class="t" x="62" y="92">mara</text><circle class="m-hi" cx="118" cy="88" r="12"/><text class="t" x="136" y="92">ox</text>
<text class="t-dim" x="198" y="78">index card</text><text class="t-sig" x="198" y="104">polisher 1, 3</text>
<text class="t-dim" x="372" y="78">desks: 1 drawer</text><text class="t-sig" x="372" y="104">shredder 1, 2</text>
<text class="t-dim" x="546" y="74">cabinet: 2 drawers</text><text class="t-dim" x="546" y="88">strongbox: locked</text><text class="t-sig" x="546" y="106">polisher 2, shredder 3</text>
<text class="t-dim" x="14" y="140">BEAT</text><text class="t-b" x="150" y="140">1</text><text class="t-b" x="330" y="140">2</text><text class="t-b" x="510" y="140">3</text>
<g>
<text class="t-b" x="14" y="164">mara</text>
<rect class="m-bar s-ink" x="90" y="150" width="170" height="22" rx="3"/><text class="t" x="98" y="165">search desks</text>
<rect class="m-bar s-ink" x="270" y="150" width="170" height="22" rx="3"/><text class="t" x="278" y="165">read index card</text>
<rect class="m-bar s-ink" x="450" y="150" width="170" height="22" rx="3"/><text class="t" x="458" y="165">search cabinet</text>
<text class="t-dim" x="14" y="190">DOLLY</text>
<rect class="m-none s-dim s-dash" x="90" y="176" width="170" height="22" rx="3"/><rect class="m-none s-dim s-dash" x="270" y="176" width="170" height="22" rx="3"/>
<rect class="m-hi s-ink" x="450" y="176" width="170" height="22" rx="3"/><text class="t-lamp" x="458" y="191">saw the strongbox</text>
<text class="t-b" x="14" y="216">ox</text>
<rect class="m-bar s-ink" x="90" y="202" width="170" height="22" rx="3"/><text class="t" x="98" y="217">search cabinet</text>
<rect class="m-bar s-ink" x="270" y="202" width="170" height="22" rx="3"/><text class="t" x="278" y="217">hide</text>
<rect class="m-bar s-ink" x="450" y="202" width="170" height="22" rx="3"/><text class="t" x="458" y="217">search strongbox</text>
<text class="t-dim" x="14" y="242">LUMP HAMMER</text>
<rect class="m-hi s-ink" x="90" y="228" width="170" height="20" rx="3"/><text class="t-lamp" x="98" y="242">hold the shredder</text>
</g>
<rect class="m-en" x="634" y="150" width="72" height="98" rx="4"/><text class="t-en" x="648" y="204">READY</text>
</svg><p class="cap">In an Offices turn the room's spots run across the top, each marked with the beats on which a machine's round brings it there. Below, each of you fills three beats and gives your tender one, and the turn plays when everyone has pressed Ready.</p></div>
:::

## The slip

:::html
<div class="mock"><svg viewBox="0 0 720 220" role="img" aria-label="Wireframe of the betting slip, shut as a one-line strip and opened out into four rows">
<text class="t-dim" x="14" y="18">SHUT, ON THE YARD: YOUR NEXT HEARING AND ITS PRICE</text>
<rect class="m-dark" x="0" y="26" width="720" height="30"/>
<text class="t-term-hi" x="14" y="46">SLIP ▲</text><text class="t-term" x="74" y="46">14.00 Line 9 | TIN OPENER 8/13, 200 on</text><text class="t-term-dim" x="360" y="46">│ 3 open</text>
<text class="t-dim" x="14" y="80">OPEN: A BET MOVES DOWN THE ROWS</text>
<rect class="m-dark" x="0" y="88" width="720" height="132"/>
<text class="t-term-hi" x="14" y="110">OPEN</text>
<rect class="m-none s-term" x="110" y="96" width="250" height="22" rx="3"/><text class="t-term" x="118" y="111">Thu 14.00 Line 4 | Br. 12 v 31 | 10/11, 11/10</text>
<rect class="m-none s-term" x="370" y="96" width="150" height="22" rx="3"/><text class="t-term" x="378" y="111">Sat bout | class F</text>
<rect class="m-hi" x="630" y="96" width="76" height="22" rx="3"/><text class="t-lamp" x="644" y="111">BACK</text>
<text class="t-term-hi" x="14" y="140">CLOSED</text>
<rect class="m-none s-term" x="110" y="126" width="250" height="22" rx="3"/><text class="t-term" x="118" y="141">14.00 Line 9 | TIN OPENER 8/13, 200 on</text>
<text class="t-term-hi" x="14" y="170">RUNNING</text>
<rect class="m-sig" x="110" y="156" width="250" height="22" rx="3"/><text class="t-term" x="118" y="171">06.00 Line 2 | playing now</text>
<text class="t-term-dim" x="372" y="171">watch | the sweep is open to those present</text>
<text class="t-term-hi" x="14" y="200">SETTLED</text>
<rect class="m-none s-term" x="110" y="186" width="250" height="22" rx="3"/><text class="t-term" x="118" y="201">06.00 Line 2 | paid 8/13 | +123</text>
<text class="t-term-dim" x="372" y="201">replay | sealed-entry price was 2/5</text>
</svg><p class="cap">The slip is a single line when shut. Opened, it has four rows, and a bet moves down them.</p></div>
:::

## What the prototype drew

Every screen in this part now exists in the prototype, built to these mock-ups by the agents who built the rules and looked at only in screenshots and by scripted testers {new}. Nobody has used one. The mock-ups above are left as drawn, except that their hours, charge and stakes now read as the prototype's do {changed}: whistles at 06.00, 14.00 and 22.00, a charge bank of 81, and a stake of 200 cr where the slip showed 20 before prices were raised tenfold. This table says where the built screen departs from them.

| Screen | Built as mocked | Departs |
|---|---|---|
| The frame | A top strip, the places as tabs, a panel for the place | There is no clock to count down. The resident sounds the whistle from a button on the strip and one press is one shift, so the strip shows the day's three whistles as lamps, the week as pips, the charge, the purse and the crew. There are eight tabs, not six: the docket and the State of the Works each have one. The slip was at first a panel on the Tote's screen only, and since this afternoon it runs along the bottom of every other screen as drawn {changed}. |
| The yard | The lines board, the hearings and their results | The docket is a tab of its own, and each whistle lands the resident on it with the Shift Report. |
| The bench {new} | A sheet of ten parts and the techniques within 60 points, the rule tree edited one rule at a time, fifty unwatched trials that give a figure out of 100 beside the fitted build's | It was fitted after the morning's tests, on the yard as the book has it. One watched trial plays as a bout and lists which rules fired. Fitting a changed sheet costs 6 charge, and the fifty trials cost none. The mock in this part shows the bar and no sheet. |
| The docket {new} | No mock. The book drew it as four blocks of text. | Three sizes of thing. Tonight's two or three jobs are cards, each with its charge, its pay and a button to the place. Under them are one-line rows that open: YOURS, AMBITION, INDUCTION, and MORE for every other line. A strip of the week's dated things runs between. In weeks 7 and 8 the first card is the Audit's. |
| The Shift Report {new} | No mock | Read as news about people. What touches the resident leads, then the hooter, then up to three neighbours with a row each, then one line of town news, with the rest folded. A quiet shift is one line. A neighbour's name opens a card: their trade, their machine, what they are known for this era, and what stands between the two of you in stamps, favours and fights. On Mondays it carries the week in the town in three or four lines. |
| The Audit {new} | No mock | A panel on the State of the Works tab: whistles to the gates, what each crew held going in and holds now, the Company's claims on the calendar, and the resolution with a button for the resident's turn. The town's picture, taken at the last whistle, is kept on the same tab for the two eras after: lines held, the wall, chairs, firsts, and every resident by name with their best deed. |
| A hearing and a face | At a face: the floor, each machine's condition, the lamp's forecast, the orders and the log | Both fights are drawn from above on a flat canvas, each machine as a chassis with its weapon. Neither uses the arena's 3D view, and a face is not seen from the refuge. A beat is worked out at once and then shown at about twice life speed. |
| The Deep | The section through twelve levels on the left with the cage's stops, the level's plan on the right, and the fork under it | Added: a pit top before the descent, with the cage, the lamp room, who is below and the kit locker. The cab does not travel on the plan; the plan redraws after each choice. |
| A run | The works plan with junctions and who holds them | The run is a form that quotes charge, cost, tolls and pay before it is sent. Nothing moves along the plan. |
| The wall | The scheme close up, slot by slot in street colours | Added: the whole wall as an elevation of three terraces, with built schemes drawn as buildings and unbuilt plots pegged out by name. A crate does not drop in. There is no town picture, no house to enter and no Grandstand showing the arena. |
| An Offices turn | The department as a plan, the room's spots, a timetable of three beats, the time card | Added: a briefing sheet before clocking in, which a first visit folds down to a short strip after a scripted tester met it as a wall of text. |
| The slip | A slip built from prices on the board, with doubles and trebles | A strip along the bottom that opens out, as drawn {changed}. It leads with your next fight and its price on the yard and the docket and is a count of open bets elsewhere. Its rows are named open, closed, fought and paid. |

The pattern in the first table of this part holds for the wall, the Offices and both fights. A run still ends in a line of text, which is the fault the pattern was written to remove.

## What changes for each element

| Element | In the concept | Now |
|---|---|---|
| The yard | A text page: rack, sightings, docket, buttons | The frame above, in which the docket and the bench lead and a run's result is a machine moving on the plan |
| The bench | A page inside "the floor", for a long evening | A panel on the yard that opens to a full screen. You change one rule and watch fifty trial fights fill a bar. |
| A hearing | A replay link in a report | Plays at the bell in the arena view for anyone present, with the sweep; a replay for everyone else, opening on the decisive second |
| The works plan | A map with ageing sightings | A blueprint plan with pipes and belts as drawn lines. A run animates along it, and knowledge shows as a quantity filling in. |
| A run | A form with three numbers, then a receipt | Steered a hall at a time on the plan, or repeated with one press |
| The Deep | A scouting run that uncovered a hall | A section, a level plan and a fight view, played in turns with you present |
| The town | A progress bar, a list and a chest | The wall as an elevation, a town picture that redraws, houses you can enter, the Grandstand showing the arena |
| The Offices | A text room with a plan typed beside it | A room plan with spots, a grid of beats to fill, and the watchman's position on a strip of the department |
| The Tote | A window by the gate, and a slip beside each docket fight | One-tap prices on the docket, a strip where fights are decided, and the Grandstand as the full board |
| The Shift Report | Three posts a day to a channel | The same, shorter, with one moment from one fight quoted and a link that opens the right screen |

## What the client needs

The engine survey found the arena's renderer building its one floor when the page loads and no client yet able to draw a fight run by the server, though the local view can already pause between steps {measured}. The fight view in the Deep depends on client work that hearings at the bell also need: drawing a fight from the server's state or from a replay, and building the floor for each fight. Every other screen in this part is line and flat colour, with no 3D.

The prototype went round this {changed}. It has no server, and it draws every fight itself from above on a 2D canvas by stepping the same bout the rules run, so the picture and the result cannot disagree. That cost no engine work. It leaves open whether a fight seen from above in flat colour is worth watching, and the 3D view remains what the arena already has.
