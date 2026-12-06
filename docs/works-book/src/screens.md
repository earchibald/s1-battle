# Screens

:::lede
Now that the Deep is drawn and played in turns, the rest of the game has to look and behave as if it belonged with it. Every place below follows the same pattern of interaction and sits in a shared frame, and each main screen has a mock-up. The mock-ups are wireframes, there to show layout and content and to leave art direction open. This part is new and unreviewed {mine}.
:::

## One pattern

Every place in the game works the same way: you commit a small decision, the game plays it out in front of you, and the screen shows what you caused. In the concept only fights worked like this, while a run ended in a receipt and a gift to the town in a changed number. Runs have since gone: the machine does one job a shift, chosen on the day sheet ([the visit](#visit)), and the pattern below has a row for the posting in their place.

| Place | Decision committed | Played back as | Outcome shown |
|---|---|---|---|
| The bench | One changed rule | Fifty trial fights, as a bar filling | The win count moving |
| A hearing | A sealed entry, before the docket closes | The fight, at the bell, in the arena view | The result, with the line that says which rule lost it |
| A posting | One box on the day sheet, given to one of three askers | Nothing until the whistle, when the town's postings settle in the order of call | YOURS and PASSED at the head of the Shift Report |
| The Deep | The next chamber; in a fight, where the lamp points and one item of plant, tool or call per beat | The cab moving on the level plan; a beat of the fight | What is now stowed, what is still unsent and what has been spent |
| An Offices turn | Three beats for you, one for your tender | The three beats, on the room's plan | Who was where when the polisher came through |
| The wall | One crate on one slot | The crate dropping into the drawing | Your name on it, and the bonds it made |
| The Tote | A stake, from the docket | Nothing until the bell | The bet moving down the slip's rows |

The same screens serve both sizes of visit. Two minutes on a phone is enough for one or two decisions (filling a box on the day sheet, placing a crate, backing a fight, sealing an entry), and an evening goes on a descent or a visit to the Offices, on a larger screen if you have one, with friends on voice.

## The frame

:::html
<div class="mock"><svg viewBox="0 0 720 392" role="img" aria-label="Wireframe of the frame every screen sits in, showing the docket open on the day sheet">
<rect class="m-en" x="0" y="0" width="720" height="34"/>
<text class="t-en" x="14" y="22">Era 1, Week 2, Tuesday 06.00</text>
<rect class="m-hi" x="210" y="8" width="104" height="18" rx="3"/><text class="t-lamp" x="218" y="21">CHARGE 62/81</text>
<text class="t-en" x="326" y="22">100 cr | brass 1 | tape 0 | Branch 07</text>
<rect class="m-hi s-ink" x="588" y="6" width="124" height="22" rx="3"/><text class="t-lamp" x="596" y="21">SOUND THE WHISTLE</text>
<rect class="m-hi" x="0" y="34" width="720" height="22"/>
<text class="t-b" x="14" y="49">HOOTER</text><text class="t" x="70" y="49">Level 1 inset thrown by ox of Branch 07, the first in the town.</text>
<rect class="m-bar" x="0" y="56" width="720" height="30"/>
<rect class="m-paper s-ink" x="8" y="60" width="62" height="26"/><text class="t-b" x="16" y="77">DOCKET</text>
<text class="t" x="84" y="77">YARD</text><text class="t" x="124" y="77">TOWN</text><text class="t" x="164" y="77">DEEP</text><text class="t" x="204" y="77">OFFICES</text><text class="t" x="264" y="77">TICKETS</text><text class="t" x="324" y="77">STATE OF THE WORKS</text>
<line class="s-ink" x1="0" y1="86" x2="720" y2="86"/>
<rect class="m-dark" x="14" y="98" width="692" height="212" rx="4"/>
<text class="t-term-hi" x="26" y="118">DAY SHEET | Tuesday</text>
<text class="t-term-dim" x="450" y="118">You are 19th of 24 on the call at 14.00</text>
<text class="t-term-dim" x="110" y="138">14.00</text><text class="t-term-dim" x="310" y="138">22.00</text><text class="t-term-dim" x="510" y="138">WED 06.00</text>
<text class="t-term-hi" x="26" y="156">YOU</text><text class="t-term-hi" x="110" y="156">[ open ]</text><text class="t-term" x="310" y="156">HEARING, Line 7-B</text><text class="t-term" x="510" y="156">[ open ]</text>
<text class="t-term" x="26" y="172">mara</text><text class="t-term" x="110" y="172">Company, 7-C</text><text class="t-term" x="310" y="172">Company, 7-C</text><text class="t-term-dim" x="510" y="172">.</text>
<text class="t-term" x="26" y="188">ox</text><text class="t-term" x="110" y="188">below, Level 2</text><text class="t-term-dim" x="310" y="188">.</text><text class="t-term-dim" x="510" y="188">.</text>
<text class="t-term" x="26" y="204">len</text><text class="t-term" x="110" y="204">the train, plate</text><text class="t-term-dim" x="310" y="204">.</text><text class="t-term-dim" x="510" y="204">.</text>
<text class="t-term-hi" x="26" y="222">FOR 14.00, ONE OF</text>
<text class="t-term-hi" x="26" y="240">YOURS</text><text class="t-term" x="120" y="240">The shed: 0 of 4 tool steel, 140 of 250 cr. 2 off your crew's 12-A dock.</text>
<rect class="m-hi" x="620" y="229" width="76" height="15" rx="3"/><text class="t-lamp" x="630" y="241">POST IT</text>
<text class="t-term-dim" x="26" y="257">LEFT OPEN</text><text class="t-term" x="120" y="257">The Company's waybill at the call, 19th of 24. The best now pays 54 cr.</text>
<text class="t-term-dim" x="26" y="274">THE TOWN</text><text class="t-term" x="120" y="274">Tuesday's train, 14 of 20 plate. Carry 2 home from the gate, 54 cr out.</text>
<rect class="m-hi" x="620" y="263" width="76" height="15" rx="3"/><text class="t-lamp" x="630" y="275">POST IT</text>
<text class="t-term-dim" x="26" y="291">YOUR CREW</text><text class="t-term" x="120" y="291">len asks: Stand TIN OPENER for the claim on Line 12-A.</text>
<rect class="m-hi" x="620" y="280" width="76" height="15" rx="3"/><text class="t-lamp" x="636" y="292">STAND</text>
<text class="t-term-dim" x="26" y="306">OR</text><text class="t-term" x="120" y="306">the whole board | go below | the Offices</text>
<rect class="m-paper s-ink" x="14" y="318" width="692" height="40" rx="4"/>
<text class="t-b" x="26" y="334">SHIFT REPORT | Tuesday 06.00</text>
<text class="t-dim" x="26" y="350">YOURS</text><text class="t" x="80" y="350">TIN OPENER carried 2 coolant from the gate to the 7-C bin. 54 cr paid out.</text>
<rect class="m-dark" x="0" y="364" width="720" height="28"/>
<text class="t-term-hi" x="14" y="382">SLIP ▲</text>
<text class="t-term" x="74" y="382">22.00 Line 7-B | TIN OPENER 8/13, 100 on</text>
<text class="t-term-dim" x="360" y="382">│ 1 open</text>
</svg><p class="cap">The frame as built, with the docket open: the hour, charge, purse and whistle along the top, the hooter, seven places as tabs, the day sheet leading the docket with the pinned YOURS row above the three offers, and the Tote's slip along the bottom while a fight of yours is near.</p></div>
:::

The top strip shows the hour, your charge and purse, and the button that sounds the whistle, and the tabs beneath it are the places. There is nothing on the strip to press for its own sake: the warning that charge was about to spill went with the runs ([the visit](#visit)), since a posting costs no charge. The docket opens on the day sheet, with your row and your crew's above the offers for the next open box: YOURS first, the thing you pinned and the cheapest sure way to what it lacks, with the other ways named beneath it, then one each from the Company, the town and your crew {changed}. The Company's row reads LEFT OPEN and has no button, because a box left open is worked on its waybill at the call {changed}. The slip runs along the bottom, showing a price on the yard and the docket while a fight of your machine's is posted and a count of open slips elsewhere (see [The Tote](#tote)). There are seven tabs {changed}. Trade and the Tote are sheets that open over the place you are on: the whole board from the day sheet or a line on the yard, and the Grandstand from a hearing's row. On a phone the tabs become a bar of seven marks along the foot of the screen, the strip keeps to a few thin rows, and each panel stacks. An earlier version of this mock drew a countdown clock, six tabs and a run book on the board; the prototype drew none of them (see What the prototype drew).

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
<text class="t-h" x="14" y="24">TRAM SHED | SCHEME 6</text><text class="t-dim" x="250" y="23">41 of 72 | cut for 24 hands, 3 a share | yours held to Thursday 22.00</text>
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
</svg><p class="cap">On the wall, each filled slot is one resident's crate in their street's colour. A slot opens when the one under it is filled, and tapping an open slot shows the bonds a crate there would make. The scheme is cut to the town's hands on Monday, and each hand's share is held to Thursday 22.00 (see [Neighbours](#neighbours)).</p></div>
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
<text class="t-term-hi" x="14" y="46">SLIP ▲</text><text class="t-term" x="74" y="46">22.00 Line 7-B | TIN OPENER 8/13, 100 on</text><text class="t-term-dim" x="360" y="46">│ 3 open</text>
<text class="t-dim" x="14" y="80">OPEN: A SLIP MOVES DOWN THE ROWS</text>
<rect class="m-dark" x="0" y="88" width="720" height="132"/>
<text class="t-term-hi" x="14" y="110">OPEN</text>
<rect class="m-none s-term" x="110" y="96" width="250" height="22" rx="3"/><text class="t-term" x="118" y="111">Thu 22.00 Line 12-B | Br. 12 10/11</text>
<rect class="m-none s-term" x="370" y="96" width="150" height="22" rx="3"/><text class="t-term" x="378" y="111">Sat challenge | pool</text>
<rect class="m-hi" x="630" y="96" width="76" height="22" rx="3"/><text class="t-lamp" x="644" y="111">BACK</text>
<text class="t-term-hi" x="14" y="140">CLOSED</text>
<rect class="m-none s-term" x="110" y="126" width="250" height="22" rx="3"/><text class="t-term" x="118" y="141">22.00 Line 7-B | TIN OPENER 8/13, 100 on</text>
<text class="t-term-hi" x="14" y="170">FOUGHT</text>
<rect class="m-sig" x="110" y="156" width="250" height="22" rx="3"/><text class="t-term" x="118" y="171">14.00 Line 12-A | paid 161, +61</text>
<text class="t-term-dim" x="372" y="171">to read | replay</text>
<text class="t-term-hi" x="14" y="200">PAID</text>
<rect class="m-none s-term" x="110" y="186" width="250" height="22" rx="3"/><text class="t-term" x="118" y="201">Sun 22.00 Line 7-A | lost 40</text>
<text class="t-term-dim" x="372" y="201">the last three</text>
</svg><p class="cap">The slip is a single line when shut. Opened, it has four rows, open, closed, fought and paid, and a slip moves down them. Every slip is a single: one selection a fight, 100 cr a fight and 300 cr a week at most.</p></div>
:::

## What the prototype drew

Every screen in this part now exists in the prototype, built to these mock-ups by the agents who built the rules and looked at only in screenshots and by scripted testers {new}. Nobody has used one. The mock-ups above are left as drawn, except that their hours, charge and stakes now read as the prototype's do {changed}: whistles at 06.00, 14.00 and 22.00, a charge bank of 81, and a stake of 100 cr, the Tote's limit for one fight. The frame and the slip were redrawn this evening to match the built screens {changed}, since the day sheet and the end of runs changed both. This table says where the built screen departs from the others.

| Screen | Built as mocked | Departs |
|---|---|---|
| The frame | A top strip, the places as tabs, a panel for the place, drawn above as built | There is no clock to count down. The resident sounds the whistle from a button on the strip and one press is one shift, so the strip shows the day's three whistles as lamps, the week as pips, the charge, the purse, brass, tape and the crew. There are seven tabs: the docket, the yard, the town, the Deep, the Offices, Tickets and the State of the Works, keyed 1 to 7 {changed}. Trade and the Tote, tabs until the Verdict, open as sheets over the place you are on. On a phone the tabs are a bar of seven marks along the foot. After a whistle a chit says what changed and lights the strip's figures that moved; on a phone it is held to about a third of the height. The strip has no warning of charge about to spill. For a newcomer brass and tape stay off the strip until some is held {changed}. The slip runs along the bottom of the other screens when there is something on it {changed}. |
| The yard | The lines board, the hearings and their results | The docket is a tab of its own, and each whistle lands the resident on it with the Shift Report. The lines board says beside each line what a claim needs, and a crew with no line files one claim a week free of the fee. |
| The bench {new} | A sheet of ten parts and the techniques within 60 points, the rule tree edited one rule at a time, fifty unwatched trials that give a figure out of 100 beside the fitted build's | It was fitted after the morning's tests, on the yard as the book has it. One watched trial plays as a bout and lists which rules fired. Fitting a changed sheet costs 6 charge, and the fifty trials cost none. The shed's machine has a sheet of its own. Patterns a neighbour gave are listed, to spar or run fifty trials against, never to field. The mock in this part shows the bar and no sheet. |
| The docket {new} | No mock before the day sheet. The book drew it as four blocks of text. | It leads with the day sheet as drawn in the frame above: three boxes, your row and your crew's, the place on the call, and one offer each from the Company, the town and your crew or a neighbour, never sorted by pay, with the whole board, a descent and the Offices one press away ([the visit](#visit)). The Tonight cards are gone. Above the three offers is YOURS, the want the resident pinned with how far along it is and the cheapest sure way to the crates it lacks, the other ways and their costs on a line beneath with a press for "post the want instead" and one to ask a neighbour, or one line and a list to pin from {changed}. The Company's offer is said and not offered, LEFT OPEN, and a box nobody fills reads "Open: the Company's waybill" {changed}. On a newcomer's first day a crew-mate's slip stands in the third place {changed}. In weeks 7 and 8 the Audit's most pressing job is a card above the sheet. While the resident's lamp is out a note above the sheet says so and says that reading does not light it. Under the sheet and the report are one-line rows that open: YOURS, AMBITION, INDUCTION, SLIPS, YOUR CREW, PEG BOARD and THE CLOCK, then a strip of the week's dated things, then MORE for every other line. For a newcomer's first 21 whistles the Register and the notice board fold into one closed row, "Other papers" {changed}. |
| The Shift Report {new} | No mock | It leads with YOURS, what the posting did and what each answer to a slip did, a sentence for each side in the thing's own terms. PASSED follows only when something happened because of an offer passed over, such as a line of the crew's left unfed, and is otherwise left off {changed}. [The visit](#visit) drew it as a line on each offer passed over. Then what touches the resident, the hooter, up to three neighbours with a row each and one line of town news, with the rest folded. A quiet shift is one line. On Mondays it carries the week in the town in three or four lines. |
| A resident's card {new} | No mock | BETWEEN YOU leads, seen by the two of you and not cleared by the Audit: hearings, bouts, what was given and what is owed. Then the lamp, the machine in public form, what they are known for, crew, trade, the plate on their door, FIGHTS AND SLIPS, this era, and the slips you may send them. It follows [Neighbours](#neighbours): of absence it shows only the lamp. |
| Tickets {new} | No mock | The ticket office: the book of practicals, the examiner's list, plates, patterns and entries for a named neighbour, and the town's book. |
| The Audit {new} | No mock | A panel on the State of the Works tab: whistles to the gates, what each crew held going in and holds now, the Company's claims on the calendar, and the resolution with a button for the resident's say. The yard lists the Audit's claims with a stand for each line where the resident's machine stands higher. The town's picture, taken at the last whistle, is put up over whatever screen the resident is on once the chit is put away, with the resident's own crew's lines first, and is kept for the two eras after: lines held, the wall, chairs, firsts, and every resident by name with their best deed {changed}. |
| A hearing and a face | At a face: the floor, each machine's condition, the lamp's forecast, the orders and the log | Both fights are drawn from above on a flat canvas, each machine as a chassis with its weapon. Neither uses the arena's 3D view, and a face is not seen from the refuge. A beat is worked out at once and then shown at about twice life speed. |
| The Deep | The section through twelve levels on the left with the cage's stops, the level's plan on the right, and the fork under it | Added: a pit top before the descent, with the cage, the lamp room, who is below, the kit locker, the winder's check of 40 cr, and the choice of which machine goes down, yours or the shed's. A descent takes the next box on the day sheet. The cab does not travel on the plan; the plan redraws after each choice. The first face has been played to its end card at 390 pixels wide: on a phone the floor stays at the top and the orders scroll under it, and nothing scrolls sideways. The level plan's lettering is still small there {changed}. |
| Trade {changed} | The works plan with the gate, four districts and who holds each line | A sheet called the whole board, no longer a tab, opened from the day sheet or from a line on the yard: every offer by asker, then the plan with every line's dock and bins drawn as bars, wants, favours and gifts, your store and the gate, and the schedule of rates, the last four folded for a newcomer. There are no runs to send and nothing moves along the plan ([the visit](#visit)). The Tote's board is a sheet in the same way, the Grandstand, opened from the yard. |
| The wall | The scheme close up, slot by slot in street colours | Added: the whole wall as an elevation of three terraces, with built schemes drawn as buildings and unbuilt plots pegged out by name, the scheme's roll by name with each hand's share, the footings once it tops out, and the monument's list. A crate does not drop in. There is no town picture and no house to enter. Bouts on the town ground are posted in the meeting hall. |
| An Offices turn | The department as a plan, the room's spots, a timetable of three beats, the time card | Added: a briefing sheet before clocking in, which a first visit folds down to a short strip after a scripted tester met it as a wall of text. A visit takes the next box on the day sheet, and a door that wants two signatures names the second signer. |
| The slip | A slip built from prices on the board | A strip along the bottom that opens out, drawn above as built {changed}. It leads with your machine's next fight and its price on the yard and the docket and is a count of open slips elsewhere. Its rows are open, closed, fought and paid. The Tote takes singles only, so doubles and trebles are gone from the board. |

The pattern in the first table of this part holds for the wall, the Offices and both fights. The posting meets it halfway: nothing is played out in front of the resident, but the report at the next whistle names what the machine did and what went without.

## What changes for each element

| Element | In the concept | Now |
|---|---|---|
| The yard | A text page: rack, sightings, docket, buttons | The lines board, the hearings and the bench, with the docket and its day sheet on a tab of their own |
| The bench | A page inside "the floor", for a long evening | A panel on the yard that opens to a full screen. You change one rule and watch fifty trial fights fill a bar. |
| A hearing | A replay link in a report | Plays at the bell in the arena view for anyone present, with the sweep; a replay for everyone else, opening on the decisive second |
| The works plan | A map with ageing sightings | A blueprint plan with every line's dock and bins drawn as levels, read before filling a box |
| A run | A form with three numbers, then a receipt | Gone. The machine does one posting a shift, chosen on the day sheet from three askers and settled at the whistle ([the visit](#visit)) |
| The Deep | A scouting run that uncovered a hall | A section, a level plan and a fight view, played in turns with you present |
| The town | A progress bar, a list and a chest | The wall as an elevation, a town picture that redraws, houses you can enter, the Grandstand showing the arena |
| The Offices | A text room with a plan typed beside it | A room plan with spots, a grid of beats to fill, and the watchman's position on a strip of the department |
| The Tote | A window by the gate, and a slip beside each docket fight | One-tap prices on each hearing's row in the yard, a strip where fights are decided, and the Grandstand as the full board, opened as a sheet {changed} |
| The Shift Report | Three posts a day to a channel | The same, shorter, led by what your posting did and what was passed over, with one moment from one fight quoted and a link that opens the right screen |

## What the client needs

The engine survey found the arena's renderer building its one floor when the page loads and no client yet able to draw a fight run by the server, though the local view can already pause between steps {measured}. The fight view in the Deep depends on client work that hearings at the bell also need: drawing a fight from the server's state or from a replay, and building the floor for each fight. Every other screen in this part is line and flat colour, with no 3D.

The prototype went round this {changed}. It has no server, and it draws every fight itself from above on a 2D canvas by stepping the same bout the rules run, so the picture and the result cannot disagree. That cost no engine work. It leaves open whether a fight seen from above in flat colour is worth watching, and the 3D view remains what the arena already has.
