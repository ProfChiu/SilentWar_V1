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
