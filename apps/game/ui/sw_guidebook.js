/* sw_guidebook.js — the newcomer's book for Silent War 1.1. PURE DATA: no DOM,
 * no randomness. sw_play.js draws it.
 *
 *   boats   per command: how hard it is, why, and what the coach scored with it
 *   groups  the three ways the boat picker can sort the commands
 *   how     the pages of "How to play" (HTML strings, rule numbers in brackets)
 *
 * The "tested" numbers were measured 2026-12-04: the coach (sw_teacher.js)
 * played each command 100 times headless, seeds 5000-5099, book rules.
 * career = five patrols; patrol = the one-patrol game. sg = came home with
 * Silver or Gold, medal = came home with any medal, lost = the boat was sunk.
 */
(function (root) {
  'use strict';

  var BOATS = {
    tirante: { diff: 'easier', first: true, era: 'late', kind: 'career',
      why: 'The newest boat (Tench class: tactical 5, so more reveals and more TDC markers) with the best torpedoes of the war, +2. Fewer than one career in five ends with the boat lost.',
      tested: { career: { sg: 43, medal: 78, lost: 18 }, patrol: { sg: 29, medal: 77, lost: 11 } } },
    rasher: { diff: 'easier', era: 'late', kind: 'career',
      why: 'A Gato out of Fremantle with reliable torpedoes (+1). In the coach\'s tests, the best chance of a Silver or Gold medal.',
      tested: { career: { sg: 52, medal: 70, lost: 29 }, patrol: { sg: 7, medal: 63, lost: 18 } } },
    tang: { diff: 'easier', era: 'late', kind: 'career',
      why: 'A Balao (tougher hull, defence 5) with reliable torpedoes (+1). Rich hunting in the East China Sea, but a third of careers still end with the boat lost.',
      tested: { career: { sg: 42, medal: 63, lost: 37 }, patrol: { sg: 7, medal: 64, lost: 14 } } },
    flasher: { diff: 'easier', era: 'late', kind: 'career',
      why: 'Reliable torpedoes (+1) and the safest career of all: most captains bring her home. Big totals are harder to reach.',
      tested: { career: { sg: 20, medal: 83, lost: 15 }, patrol: { sg: 9, medal: 66, lost: 12 } } },
    harder: { diff: 'medium', era: 'mid', kind: 'career',
      why: 'Torpedoes just fixed (0, no bonus, no penalty) and Japanese escorts getting better. Half of all careers end with the boat lost.',
      tested: { career: { sg: 19, medal: 46, lost: 52 }, patrol: { sg: 3, medal: 52, lost: 17 } } },
    wahoo: { diff: 'medium', era: 'mid', kind: 'career',
      why: 'A good Gato, but the Mk-XIV torpedo is still faulty (-1 to hit and -1 to sink). You will see hits that do not explode.',
      tested: { career: { sg: 18, medal: 47, lost: 49 }, patrol: { sg: 2, medal: 39, lost: 10 } } },
    momsen: { diff: 'medium', era: 'mid', kind: 'pack',
      why: 'Three boats at once: Cero, Shad and Grayback hunt as the first wolfpack. More decisions every week; one patrol only.',
      tested: { patrol: { sg: 1, medal: 58, lost: 7 } } },
    sculpin: { diff: 'hard', era: 'early', kind: 'career',
      why: 'An older boat (New S class: attack 6, defence 3) with faulty torpedoes (-1). The book\'s grim 1942: sinking anything is a success.',
      tested: { career: { sg: 5, medal: 45, lost: 52 }, patrol: { sg: 1, medal: 40, lost: 8 } } },
    s38: { diff: 'hard', era: 'early', kind: 'career',
      why: 'A 1920s S-boat: attack 3, defence 2, short range and short endurance, faulty torpedoes. Most captains sink nothing. A challenge for veterans.',
      tested: { career: { sg: 0, medal: 27, lost: 41 }, patrol: { sg: 0, medal: 6, lost: 9 } } },
    kxiv: { diff: 'hard', era: 'early', kind: 'special',
      why: 'A Dutch boat off Borneo in December 1941, guarding against the Japanese landings. Small and slow to find targets; one patrol only (optional rule [33.2]).',
      tested: { patrol: { sg: 0, medal: 6, lost: 8 } } }
  };

  var GROUPS = {
    diff: { label: 'Difficulty', order: ['easier', 'medium', 'hard'], key: 'diff',
      heads: {
        easier: ['Easier: start here', 'Good torpedoes, modern boats, 1944-45. Your first command should be one of these.'],
        medium: ['Medium', 'The middle of the war: torpedoes just about working, escorts getting better.'],
        hard: ['Hard', 'Early war: old boats and torpedoes that run deep or do not explode. For when you know the game.']
      } },
    era: { label: 'Year of the war', order: ['early', 'mid', 'late'], key: 'era',
      heads: {
        early: ['1941-1942: the dark days', 'The Japanese are winning everywhere. US torpedoes are faulty (-1).'],
        mid: ['1943: the turning point', 'The torpedo is fixed in September 1943. The first wolfpacks sail.'],
        late: ['1944-1945: the hunting years', 'Reliable torpedoes (+1, +2), radar, and Japan\'s merchant fleet bleeding out.']
      } },
    kind: { label: 'Kind of game', order: ['career', 'pack', 'special'], key: 'kind',
      heads: {
        career: ['A career (or one patrol)', 'Five patrols with one boat, and the war moves on between them. Each can also be played as a single patrol.'],
        pack: ['A wolfpack: three boats', 'One patrol commanding three boats together.'],
        special: ['A special patrol', 'One historical patrol with its own rules.']
      } }
  };

  var DIFF_LABEL = { easier: 'Easier', medium: 'Medium', hard: 'Hard' };

  /* How to play. Each page: id, tab, title, html (and optional fig: the map crop). */
  var HOW = [
    { id: 'goal', tab: '1. Your job', title: 'Your job: sink tonnage, bring the boat home',
      html:
        '<p class="big">You are the captain of one US submarine in the Pacific war. Every week you decide <b>where to hunt</b>, ' +
        '<b>whether to attack</b>, and <b>when to go home</b>. The dice decide what you find and whether your torpedoes work. ' +
        'Your score is the tonnage of Japanese shipping you sink.</p>' +
        '<div class="cols"><div>' +
        '<h3>A career, step by step</h3><ol class="flow">' +
        '<li><b>In port.</b> The boat is repaired and readied. When she is <i>Ready for Sea</i> you pick a patrol area.</li>' +
        '<li><b>Transit.</b> She sails there; it takes a week or more. Things can happen on the way (a Transit Event).</li>' +
        '<li><b>On patrol.</b> Week after week you search the area, fight what you find, or move to a next-door area.</li>' +
        '<li><b>Return to Base (RTB).</b> Sooner or later you are sent home: torpedoes spent, damage, or crew worn out. ' +
        'Or you choose to go.</li>' +
        '<li><b>Back in port</b>, the boat is repaired, and the next patrol begins. A career is <b>five patrols</b>.</li>' +
        '</ol></div><div>' +
        '<h3>Medals</h3><table class="ht">' +
        '<tr><th></th><th>Career (5 patrols)</th><th>One patrol</th></tr>' +
        '<tr><td>Bronze</td><td>any ship sunk</td><td>any ship sunk</td></tr>' +
        '<tr><td>Silver</td><td>25,000 tons</td><td>5,000 tons</td></tr>' +
        '<tr><td>Gold</td><td>40,000 tons</td><td>10,000 tons</td></tr></table>' +
        '<p>In every case <b>the boat must survive</b>. A lost boat earns nothing, so knowing when to stop is half the game.</p>' +
        '<h3>Every boat has a real record</h3><p>Each command is a real captain\'s patrol from the book [32.0]. ' +
        'The game shows his real score: try to beat it.</p>' +
        '</div></div>' },

    { id: 'map', tab: '2. The map', title: 'The map: areas, charts and odds', fig: 'east_china_sea',
      html:
        '<p class="big">The map is the printed game board. The Pacific is cut into round <b>Operational Areas</b> (OpAreas). ' +
        'Your boat is always in one of them, in port, or in transit between them.</p>' +
        '<ol class="callouts">' +
        '<li><b>The disc is one OpArea.</b> Its name is on the yellow chart. Your boat counter sits on the disc.</li>' +
        '<li><b>OPERATING / DONE</b>: the top half holds boats that still have to act this week, the bottom half boats that have. ' +
        'The game moves your counter for you.</li>' +
        '<li><b>The Area Activity Chart</b> says how busy the sea is. Pick the row for the current <b>War Period</b> (W1 to W4). ' +
        'When you search, a die (0-9) picks a box in that row.</li>' +
        '<li><b>The colours</b>: white = nothing found; green = a very small group of ships; orange = small; blue = moderate; ' +
        'red = a large group. More colour in a row = more ships, but red boxes also add to the escorts\' counterattack.</li>' +
        '<li><b>The bands</b> between discs join areas that are next door. On patrol you may move one band per week.</li>' +
        '</ol>' +
        '<h3>What the game draws on the map</h3>' +
        '<ul><li><b>Rings</b> mark the areas you may choose. A green ring with ★ is the coach\'s choice.</li>' +
        '<li><b>Labels</b> such as <span class="chipdemo">East China Sea · 2 wk · 80%</span> mean: two weeks to sail there, ' +
        'and an 80% chance a search there finds ships in this War Period (the share of coloured boxes in the row).</li>' +
        '<li>After a roll, the box it hit pulses <b>red</b>, and the printed table it used is lit.</li></ul>' +
        '<h3>Moving the camera</h3>' +
        '<ul><li><b>Drag</b> the sea to look around; <b>scroll</b> to zoom. <b>Back to the decision</b> (top left) brings the view back.</li>' +
        '<li><b>Drag any card or window by its top bar</b> to move it off the part of the map you want to read.</li></ul>' +
        '<h3>The printed panels around the edge</h3>' +
        '<p>The calendar (top), the War Period and Torpedo Value tracks (top left), the tonnage track (left edge), and the ' +
        'Endurance, Damage and Transit Event tables (bottom right). The game zooms to the one it is using.</p>' },

    { id: 'week', tab: '3. A week at sea', title: 'A week at sea: the turn, in order [4.0]',
      html:
        '<p class="big">One turn is one week. The bar at the top of the screen shows where you are in it. ' +
        'Most steps are automatic; the game stops only where you have a real choice.</p>' +
        '<table class="ht steps">' +
        '<tr><th>Step</th><th>What happens</th><th>Your choice</th></tr>' +
        '<tr><td>The war this week <small>[5-7, 17]</small></td><td>Dice for War Events (special missions), better torpedoes, ' +
        'ULTRA code-breaking (an ULTRA area gets +1 on its search roll and one more ship from each cup), and the War Period moving on.</td><td>none</td></tr>' +
        '<tr><td>In port <small>[9-10]</small></td><td>Repair rolls move a damaged boat up the repair boxes; a Ready roll gets her to sea.</td>' +
        '<td>where to sail, or wait a week</td></tr>' +
        '<tr><td>Move <small>[12]</small></td><td>On patrol you may move to a next-door area (not further from base than your range). ' +
        'Any move rolls on the Transit Event table.</td><td>stay or move</td></tr>' +
        '<tr><td>Search <small>[13]</small></td><td>1. The Area Activity Chart die: which colour box. 2. The Contact Table: ' +
        '<b>C1</b> small convoy, <b>C2</b> large convoy, or <b>TF</b> warship task force. 3. The Engagement Table: how many face-down ' +
        'counters go in each of the four columns A-D.</td><td>search, <b>bypass</b> (hide this week), or <b>go home</b></td></tr>' +
        '<tr><td>Combat <small>[14]</small></td><td>See pages 4 and 5.</td><td>column, reveals, aim, targets, re-attack</td></tr>' +
        '<tr><td>Endurance <small>[14.7]</small></td><td>A die against your boat\'s Endurance letter (A best, D worst) and the torpedo value. ' +
        'Over the number = you must go home (RTB). -1 if you found nothing or bypassed, +1 if damaged.</td><td>none</td></tr>' +
        '<tr><td>Transit <small>[15]</small></td><td>Boats heading out or home move up to their movement rating; a Transit Event may ' +
        'add a week, spot you, damage you or send you home.</td><td>which base, when going home</td></tr>' +
        '<tr><td>End of week <small>[16]</small></td><td>A Spotted marker comes off on 0-6. The calendar moves on.</td><td>none</td></tr>' +
        '</table>' +
        '<p><b>Spotted</b> means the Japanese know you are near: -1 on your search roll (War Periods 1-2) and +1 on the escorts\' counterattack.</p>' },

    { id: 'fight', tab: '4. The attack', title: 'The fight, part 1: your attack [14.1]',
      html:
        '<p class="big">A contact puts face-down Japanese counters in four columns, A to D. Your boat takes one column. ' +
        'You can only see, aim at and hit ships in <b>your column and the ones beside it</b>; the far columns are dimmed.</p>' +
        '<div class="cols"><div><ol class="flow">' +
        '<li><b>Pick a column</b> [14.11]. Click it. The coach usually picks the one with the most counters in reach.</li>' +
        '<li><b>Reveal</b> [14.12] as many counters as your boat\'s <b>Tactical</b> rating (Gato: 4). Click them. You might find a ' +
        'merchant, an escort, an aircraft, or a Combat Event. A <i>Diligent Escort</i> attacks at once.</li>' +
        '<li><b>Aim</b> [14.13]: the same number of <b>TDC markers</b> (the fire-control solution) go on ships in reach, ' +
        'face down. When turned over each shows -3 to +3: <b>a minus is good for you</b>, it makes the target easier.</li>' +
        '<li><b>Share your attack points</b> [14.14] among the ships with a TDC marker, with + and -. Your boat\'s Attack rating is ' +
        'the total (Gato: 7). Then <b>Fire</b>.</li></ol></div><div>' +
        '<h3>Will it hit? [14.15]</h3>' +
        '<p><b>Your number</b> = points on this ship + Super Skipper bonus + torpedo value.<br>' +
        '<b>Its number</b> = its Defence + the ASW of every revealed escort in reach + its TDC marker, +1 if it is in the next column, -1 if already damaged.</p>' +
        '<p>Yours minus its = the highest die that hits. <b>Roll that or lower.</b></p>' +
        '<div class="example"><b>The book\'s example.</b> 3 points + 1 skipper - 1 torpedo = <b>3</b>, against a cargo ship ' +
        '1 defence + 1 escort + 1 TDC = <b>3</b>. 3 - 3 = 0: a hit only on a 0, a 10% chance. ' +
        'Put more points on it, or pick a ship with a minus TDC marker.</div>' +
        '<p><b>Does it sink?</b> A hit rolls on the Attack Results Table by the ship\'s size, <b>plus the torpedo value again</b>: ' +
        'orange = damaged, red = sunk. Bad torpedoes hurt twice.</p>' +
        '<p>You never have to do this sum: the card shows the chance to hit and to sink every ship, and the escorts\' odds of sinking you, before you fire.</p>' +
        '</div></div>' },

    { id: 'counter', tab: '5. The counterattack', title: 'The fight, part 2: the escorts hit back [14.2-14.5]',
      html:
        '<p class="big">After you fire, the escorts hunt you with depth charges. This is where boats are lost.</p>' +
        '<div class="cols"><div>' +
        '<h3>How strong is the counterattack?</h3>' +
        '<p><b>Their number</b> = the ASW of every revealed escort in reach (a damaged ship counts 0; aircraft count from any column) ' +
        '+ the number of <b>red boxes</b> in this area\'s chart row + the general ASW of the War Period.</p>' +
        '<p><b>Your number</b> = your Defence (Gato 4, Balao 5) + Super Skipper bonus.</p>' +
        '<p>Theirs minus yours picks a line of the Counterattack Table; then a die. <b>+1</b> to the die for each damage you have, ' +
        '+1 after a re-attack, +1 if Spotted. Results run from <i>no effect</i> through <i>Spotted</i>, <i>damaged</i> and <i>RTB</i> ' +
        'to <i>sunk</i>.</p>' +
        '<div class="example"><b>The book\'s example.</b> 1 revealed escort + 3 red boxes + 1 general ASW = 5, ' +
        'against defence 3 + 1 skipper = 4. They roll on line 1.</div>' +
        '<p><b>No possible hit, no counterattack</b> [14.16]: if none of your shots could hit, the escorts do not know you are there.</p>' +
        '</div><div>' +
        '<h3>Then you choose</h3><ul>' +
        '<li><b>Withdraw</b> [14.3]: the fight ends, you keep what you sank.</li>' +
        '<li><b>Re-attack</b> [14.4]: move to a next-door column if you like, reveal and aim again. Every TDC marker gets ' +
        '<b>1 better</b> (except -3), revealed ships stay revealed, but the next counterattack is <b>+1</b>. ' +
        'Only a Super Skipper may try a second re-attack.</li></ul>' +
        '<h3>After the fight</h3><ul>' +
        '<li><b>Super Skipper</b> [14.5]: sink 3 ships totalling 16,000 t in one fight and your captain earns +1 ' +
        '(later +2), added to every attack and to your defence.</li>' +
        '<li><b>Endurance</b> [14.7]: the week\'s check may send you home.</li>' +
        '<li><b>Damage</b> [18]: each hit makes the next counterattack worse and endurance shorter. A damaged boat should think about going home.</li></ul>' +
        '<p class="coachline">Rule of thumb: re-attack when the escorts in reach are few and you are undamaged; withdraw when damaged.</p>' +
        '</div></div>' },

    { id: 'screen', tab: '6. The screen', title: 'Reading the screen',
      html:
        '<div class="cols"><div><ul class="parts">' +
        '<li><b>The top bar</b>: your boat and date; the steps of the week, the current one in amber; tons sunk and the next medal; ' +
        'the patrol number; <b>Aa</b> text size; <b>Log</b>; <b>Menu</b>.</li>' +
        '<li><b>The card</b> (right) asks one question. Click a choice on the card or on the board. Drag it by its top bar.</li>' +
        '<li><b>★ Coach</b>: one choice marked with a star and a reason. A good default, never an order.</li>' +
        '<li><b>✕ lines</b> under the choices are things you cannot do right now, and the rule that says why.</li>' +
        '<li><b>Why? The rule</b> opens the rulebook text behind the decision.</li>' +
        '</ul></div><div><ul class="parts">' +
        '<li><b>What happened</b>: after each choice the card lists every die rolled, the result, and the table it was rolled on. ' +
        '<b>table</b> opens the printed chart. Press <b>Continue</b> or Enter.</li>' +
        '<li><b>The bottom line</b> is the last thing that happened.</li>' +
        '<li><b>Log</b>: every roll of the career, newest first.</li>' +
        '<li><b>Saving</b> is automatic after every decision; <b>Continue</b> on the title screen picks it up.</li>' +
        '<li><b>Text size</b>: Aa on the top bar or the title screen. Four sizes; the game remembers.</li>' +
        '</ul></div></div>' }
  ];

  /* The map figure: a crop of the printed map around one OpArea, with
   * numbered callouts. Crop and spots are in map-image pixels (4342 x 3300). */
  var FIGS = {
    east_china_sea: { crop: [1318, 926, 460, 470], spots: [
      [1, 400, 410], [2, 212, 110], [2, 188, 372], [3, 76, 168], [4, 392, 250], [5, 24, 304] ] }
  };

  root.SWGuidebook = { boats: BOATS, groups: GROUPS, diffLabel: DIFF_LABEL, how: HOW, figs: FIGS };
}(typeof window !== 'undefined' ? window : (typeof module !== 'undefined' ? module.exports : this)));
