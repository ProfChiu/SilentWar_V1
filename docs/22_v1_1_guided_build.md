# Silent War 1.1 — the guided game (build notes)

2026-12-03. Built from the review in `21_v1_1_guided_review.md`, with Wan's calls: a brand-new game (v1.0's page kept only
as a backup), a Continue button between decisions, the 1600 x 900 stage, success = a whole career played through.

## What it is
- `apps/game/index.html` + `ui/sw_director.js` (no DOM: decision -> shot) + `ui/sw_play.js` (the only DOM file) + `css/play.css`.
- The engine (`rules/`, `data/`) is v1.0's, unchanged (`git diff v1.0-classic-ui -- apps/game/rules apps/game/data` is empty).
- v1.0's page: `apps/classic/` (runnable backup, tag `v1.0-classic-ui`); its old browser suites now point there.

## How a decision plays
1. The Director picks the scene (map or combat board) and frames it: the harbour and the best areas in range when sailing,
   the boat's area and its neighbours when moving, the area's own Area Activity Chart when searching, the four columns in a fight.
2. Choices are on the board (ringed areas with contact odds, columns, counters to reveal / aim / target) and in one card:
   one question, one or two sentences, the choices, a coach's star with its reason, "Why? The rule".
3. After the choice, a "what happened" card lists every roll with its die and table, a "table" button opens the printed
   chart, and the map frames the printed panel (the rolled AAC cell, the Endurance or Transit Event table). Continue / Enter.
4. Steps with one legal action are taken for you; their rolls still show. Patrol report between patrols, medal report at the end.

## Modes
Career (5 patrols, 8 boats) or one patrol (any boat; K-XIV and the First Wolfpack are one-patrol). Wolfpacks show every boat.
Saves after every decision (shared engine references are kept: the boat is s.sub, career.own, flag and a pack member at once).

## Not in 1.1
The Rising Sun fleet campaign (42 boats), the lessons and the demo tape. They remain in `apps/classic/`.

## Tests
`python3 tools/play_verify.py --all` plays every boat through the page by its buttons (coach's choice), fails on any console
error, stall, or a choice with nothing to press; `--resume-at N` reloads mid-career; `--shots DIR` saves each new screen.

## 1.1.1 (2026-12-04): readability and a newcomer's book (Wan's playtest notes)
- **How to play** is six pages in a large window (tabs, Next/Back): your job and the medals, the map (a crop of the printed
  East China Sea with numbered callouts: disc, Operating/Done, the Area Activity Chart, colours, bands; what the rings and
  `2 wk · 80%` labels mean; camera), a week at sea (the SOP as a table), the attack (to-hit sum with the book's example),
  the counterattack (its sum, withdraw / re-attack, Super Skipper, endurance), and the screen. Text: `ui/sw_guidebook.js` (pure data).
- **Choose your boat** sorts by Difficulty (default), Year of the war, or Kind of game, with a heading and a line per group.
  Each boat shows a difficulty pill, its class, a reason, its class ratings, torpedo value, and a **Tested** line: the
  coach played it 100 times (seeds 5000-5099, book rules); Silver/Gold, any medal and boat-lost counts. Tirante is marked
  "first command" (43 Silver/Gold, 18 lost). Easier: Tirante, Rasher, Tang, Flasher. Medium: Wahoo, Harder, the wolfpack.
  Hard: Sculpin, S-38, K-XIV.
- **Text size**: four sizes (1, 1.15, 1.3, 1.5) on the title, the Menu and the `Aa` button on the top bar; remembered
  (`silentwar.v11.prefs`). CSS zoom on the card, windows, log; the top bar, picker and title grow less (max 1.2 / 1.25).
- **Drag** the card and any window by its top bar (grip, step line or heading); double-click the grip to put it back. The
  card's place is remembered; the camera stops reserving room on the right once the card has been moved.
- **Contrast**: the grey texts were raised (muted ink #4a4236 on paper; light text on navy #d3dde6; the week track #b7c6d4).

## 1.2.0 (2026-12-06): the board shows the war (Wan: "place all the tokens on the board and animate them")
The printed spaces now hold the game's own counters, so the status reads off the board. The top bar stays as a second
reading, so a wrong counter shows up as a disagreement. The engine is untouched.
- **Date**: Month, Year and Week markers on their tracks. **War Period** and **Torpedo value** markers on theirs. Positions
  are the Vassal module's own regions (`Source/Silent_War.vmod`, buildFile), so they are exact.
- **Tallies** (all boats, as printed): tons sunk (x1000 / x100 / x10 / x1), ships sunk (x100 / x10 / x1) and subs lost
  (x10 / x1) on the four tally columns; each counter carries its digit in a small label because it covers the printed one.
  Ships wrap past 999 (the track has no thousands). Columns/rows were measured off the scan.
- **Bases**: your boat sits in its Ready for Sea / Pier Side / Broom / Repair 3-2-1 / Hold box on the five base panels (zones
  from the module); a base that is not open (or has fallen) is veiled "NOT OPEN". The West Coast box for overhaul.
- **On the boat**: Spotted, Damaged (x2), RTB, Super Skipper (+n) and wolfpack mates ride with the counter and drop on when they apply.
- **On the map**: an ULTRA counter on each ULTRA area [7.0]; a tender counter at each forward base [21.2].
- **Motion**: markers slide to the next box (CSS transition); the boat follows its trip (base box, harbour, each area along the
  pale lines, found by the map's adjacency) and the camera follows it first, then goes to the decision's own view. New counters
  drop in. Menu: "Counter motion" on/off (also off under reduced-motion). A saved game or a new career places counters at once.
- **Looks**: three buttons on the map, The war (tracks), The bases (the card slides away) and My boat.
- The boat is no longer redrawn per camera step; it lives in the map layer (`ui/sw_tokens.js` pure placement,
  `ui/sw_tokenlayer.js` drawing). `tools/test_sw_tokens.js` plays four careers and reads every counter back off its space
  against the state (6,696 checks).
- Not on the board: Wolfpack Experience (this map has no printed track for it), the other fleet boats (a tally by design),
  and the Graveyard (its own tab).

## 1.3.0: one card per result

- `ui/sw_story.js` (pure) turns an action's records into cards: title, result, the Chief's line and hint, what to draw, what
  changes on the board while the card is up, and where the camera looks. `tools/test_sw_story.js` checks coverage.
- `assets/guide/` holds copies of CPO Edith Johanson sprites from `~/_CLAUDE/_ASSETS/Characters/WW2/Allies/`.
- Face-down counters show the merchant or war flag on their backs. The coach option `flags` (guided page only) reads them.
- The decision and result panel is fixed at 760 x 826 and no longer draggable.
