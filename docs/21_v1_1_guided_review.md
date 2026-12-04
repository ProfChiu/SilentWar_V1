# Silent War v1.1 — review for a guided experience, and the plan

2026-12-03. Reviewed from the screens of build 0.15.0 (port, theater, move, search, combat, aim, report, demo,
fleet board) and the UI code (`apps/game/swui.js`, 4,416 lines). The engine is not in question: rules, assets and
tables are complete and tested. The problem is presentation.

## 1. The review

**The goal.** When I have a decision to make, the game takes me to the place on the board where it happens, shows
me only the choices I have there, and opens the one table or dialog I need. Between decisions it shows what happened
and moves on.

**What v1 does instead.** Every screen shows the whole game state at once and leaves the player to find the decision.

| # | Finding | Where it shows |
|---|---|---|
| 1 | **Three bars of always-on chrome.** Status bar with 12 numbers (date, war period, Gen. ASW, Mk-XIV, ships sunk, tonnage, subs lost, boat, patrol, fleet, seed, speed), the SOP breadcrumb, and a row of 11 view tabs plus Charts / Rules / Zoom / Simple / Full / coach / auto-follow. About 110 px before the board starts, on every screen. | all |
| 2 | **Three columns, always.** Left: the guide panel. Centre: the board. Right: war summary, resolution, radio, contact summary, boat card. The board gets about half the width. | all |
| 3 | **The same fact in three places.** The date is in the status bar, the guide header and the right column's war block. Tonnage, the boat's ratings and the phase are also repeated. | all |
| 4 | **The guide panel is a wall of text.** Each step has six headed blocks (checklist, Goal, Just now, a rules paragraph, Your move, Next). The rules paragraph is 5-8 lines, shown every time, before the choice. | port, move, combat |
| 5 | **The decision is in the panel, not on the board.** "Sail for East China Sea" is a button in the left panel while the port is in the centre; "Remain on station" is in the panel while the rings are on the map. The eye has to go back and forth. | port, move |
| 6 | **The camera does not frame the decision.** The map stays at the zoom you left it at (179%). Move rings, the boat and half the Pacific are all visible together. `auto-follow` switches *views*, but does not frame the area where the choice is. | theater, move |
| 7 | **Rolls land in a side column.** A die result appears in the right column's Resolution block, far from the chart or table it was read from. The demo already does it right (the die rolls on the Contact Table with the row lit up, `map2_demo_contact`), but the live game does not. | search, combat |
| 8 | **The Combat Display shows the whole printed board.** Four columns, 28 slots, 8 submarine boxes, for one boat attacking one column. The aim tooltip is an 8-line calculation. | combat, aim |
| 9 | **Reference is mixed with play.** Cups, Graveyard, Tenders, Base and OpArea are peers of Theater and Combat in the tab row, so they look like places you have to visit. | tabs |
| 10 | **The fleet board is a spreadsheet:** 28 rows of dropdowns at once. | fleet |
| 11 | **Developer text on the player's screen:** "Area hotspots are approximate (status: temp). Phase 3 traces real polygons…" under the map; the seed in the status bar. | theater |

**What already works, and v1.1 keeps.** The career report (one focused card, one message, two buttons) is the
model for every screen. The demo's choreography (camera glides to the area, die rolls on the printed table, row
highlighted, short caption) is the model for every roll. One press per decision (measured 1.00). Refusals that
explain themselves. The move rings on the printed OpArea discs. Undo and "What if?".

**The good news for the plan.** The pieces a guided mode needs already exist: the engine lists the legal choices
(`legalActions`, 34 action types) and refusals; the UI has a camera (`focusWorld(x, y, k, glide)`, `fitMap`,
`centreOnSub`), view routing (`go(view)`), the disc geometry of all 23 OpAreas, and the demo's tape player. What is
missing is a layer that, for each decision, decides *where to look, what to show and what to ask*.

## 2. The idea: a Director

A new file, `apps/game/sw_director.js`, sits between the engine and the screen. For the current decision it
returns one **shot**:

```
shot = {
  frame:   where the camera goes      (an OpArea and its neighbours / a base panel / one combat column / a chart)
  show:    what is lit                (the boat, the legal discs, the column's counters) — everything else dimmed
  ask:     the decision card          (one sentence, 2-5 choices from legalActions, refusals greyed with why)
  table:   the one chart that applies (Area Activity row, Contact Table, Attack Results) — opened beside the focus
  why:     the rules paragraph + cite (hidden behind "Why?")
}
```

The shot table is data, keyed by action type, so each decision type is designed once. The engine is not touched:
it stays byte-identical to v1.0 and every soak baseline stays as it is.

## 3. The decisions, one shot each

| Moment (engine types) | Camera | Card asks | Table opened | Roll shown |
|---|---|---|---|---|
| In port: `sail`, `stay`, `transit_on`, `rtb_to` | Base panel, then glide to the 2-3 usual patrol areas | "Where does Wahoo sail?" Areas as buttons on the map, each with weeks out and its density this period | Area Activity row of the area under the cursor | Readiness die on the Broom Box |
| Patrol move: `move`, `hold`, `stay` | Boat's OpArea + its neighbours, fitted | "Move or stay?" The neighbour discs *are* the buttons; a chip on each: "Moderate 20%" | — | — |
| Search: `search` | Stays on the area | (no choice: auto) | Area Activity chart, then Contact Table, row lit | Die rolls on the chart, result chip lands on the area |
| Engagement: `place`, `stay_column` | Combat Display, counters dealt from the cup | "Which column?" Four big column buttons with a one-line summary each (2 ships, 1 escort ASW 2) | Engagement Table | — |
| Reveal: `reveal`, `done_reveal` | The chosen column only; the other three dimmed and narrowed | "Reveal N counters" — tap the counters | — | flips in place |
| Aim: `tdc`, `target`, `points`, `untarget`, `done_tdc` | One target at a time, enlarged | Attack card: points stepper, a chance bar ("about 1 in 3 to sink"), Fire | Attack Results, row lit | die rolls on the table, result stamped on the counter |
| After the attack: `reattack`, `withdraw`, `endure`, `bypass`, `gunnery`, `no_attack` | Boat in its submarine box | 2-3 choices, each with its risk in one line | Counterattack table when it applies | depth-charge dice on the boat |
| Week ends: `end_turn`, `transit`, `rtb` | Pull back to the area, then the map | (auto) a 2-line "this week" toast | — | Transit Event die on the route |
| Career / campaign between patrols | Base | Report card (as now) | — | — |
| Fleet orders (campaign) | Map with the fleet's boats | One boat at a time ("next boat needing orders", 3 of 28), plus "Same orders for the rest" | — | — |

## 4. The screen in guided mode

- **Map first.** The board fills the window (the 1600 x 900 stage stays; the board area grows from ~50% to the whole
  stage). The three columns go.
- **One thin top strip:** date · boat · tonnage toward the goal · a small SOP step track. The other numbers move to a
  Status drawer.
- **One decision card,** placed beside the focus, never on top of it. One sentence, the choices, "Why?" for the rules
  paragraph and cite. The six-block guide panel goes.
- **Reference in drawers:** Charts, Rules, Cups, Graveyard, Tenders, Log, Status. Opening one is "looking around";
  a "Back to my decision" button returns the camera. Any manual pan or tab press pauses the director until then.
- **Radio becomes a ticker:** the last event in one line at the bottom; the full log in the Log drawer.
- **Classic stays.** The existing Simple / Full switch becomes Guided / Classic. Classic is today's screen, untouched,
  so the current live suites keep passing.
- Developer notes and the seed leave the player's screen (seed to the About box).

## 5. The plan, in phases

Engine untouched throughout. Each phase ends with `node --check`, the 15 unit suites, the existing live suites in
Classic, and a new live drive in Guided with 0 console errors.

| Phase | Work | Done when |
|---|---|---|
| **0. Inventory** | Log every decision state a patrol, a career and a campaign reach (soak, 200 seeds): action types, how often, what the player needs to see. Baseline: elements on screen per decision, presses per decision. Write the shot table as data. | Every one of the 34 action types has a shot or is marked automatic. |
| **1. Guided shell** | Guided / Classic switch; map-first layout, top strip, drawers, ticker, dev text removed. No camera or card changes yet. | A full patrol plays in Guided with the old panel content in one card. |
| **2. Director camera** | `sw_director.js`: frame per shot, glide, dim everything outside `show`, automatic view routing, "Back to my decision". | No tab press is needed to play a whole patrol. |
| **3. Decision cards on the board** | Choices placed on the board (discs, base boxes, columns are the buttons); card with one sentence, choices, greyed refusals, "Why?". | Each decision's text is 3 sentences or fewer before "Why?". |
| **4. Rolls in place** | Reuse the demo's tape choreography: die on the printed chart, row lit, result chip at the focus, then the card. Speed setting still applies (instant skips it). | Every roll in a patrol is seen on its own table. |
| **5. Combat in focus** | One column, one target at a time; attack card with points stepper and chance bar; counterattack on the boat. | An attack from column choice to result is 4-6 presses, all on the combat board. |
| **6. Port, career, fleet** | Port as a decision; patrol summary between patrols; fleet board as a boat queue with "same for the rest". | A career and a campaign week play in Guided. |
| **7. Verify and tune** | New `guided_live.py`: plays a patrol, a career and a campaign week through cards only. A first-time-player pass (someone who has not seen it). Default for new players: Guided. | 0 console errors; engine files byte-identical to v1.0; first-time player finishes a patrol unaided. |

Order of value: 1-3 give most of the change; 4-5 make combat feel guided; 6 can follow.

## 6. Decisions needed before starting

1. **Where v1.1 lives.** In this repo as a Guided mode next to Classic (recommended: smallest risk, tests keep
   working), or a new folder. The `SIlentWar_V2/` folder named in the _BOARDGAMES CLAUDE.md is not on disk.
2. **Scope of the first pass.** Patrol only (phases 0-5), or patrol + career + fleet campaign (0-7).
3. **Pace between decisions.** Automatic (rolls play and the game moves on to the next decision; a press only for
   choices) or a "Continue" press after each result.
4. **Canvas.** Keep the 1600 x 900 stage (v1 rule) or move to map-first like AMBUSH_V3 / the planned v2.
