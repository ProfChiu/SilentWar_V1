/* sw_director.js — Silent War 1.1, the guided experience. NO DOM.
 *
 * For the decision in front of the player it returns one SHOT:
 *   scene   'map' | 'combat'
 *   focus   what the camera frames (map: area / base ids; combat: columns)
 *   step    the Sequence of Play step, in plain words, with its rule
 *   title   one line: the question
 *   text    one or two sentences: what is at stake
 *   choices [{ action, label, sub, suggested, primary }]  (every legal action is in here)
 *   board   { areas: {id: {action, chip}}, columns: {A: action}, units: {uid: [actions]} }
 *   refused [{ label, why, cite }]
 *   why     the rules paragraph, shown only on "Why?"
 *
 * Every choice is a legal action from the engine, so the hard lock still holds:
 * the page offers nothing the engine did not list.
 */
(function (root) {
  'use strict';

  var Map_ = root.SWMap, Search = root.SWSearch, Combat = root.SWCombat, Guide = root.SWGuide,
      Data = root.SWCampaignData, Units = root.SWUnits, Patrol = root.SWPatrol;

  /* Forward bases are not on the map's base list; they sit in (or next to) an OpArea. */
  var NEAR = { midway: 'hawaiian', majuro: 'marshalls', mios_woendi: 'bismarck_sea', saipan: 'marianas',
               guam: 'marianas', wake: 'marshalls', davao_leyte: 's_phil_sea', west_coast: 'west_coast' };

  function place(id) {
    var a = Map_.byId(id);
    if (!a && NEAR[id]) a = Map_.byId(NEAR[id]);
    if (!a) return null;
    var W = Map_.imageSize.w, H = Map_.imageSize.h;
    if (a.disc) return { x: a.disc[0] * W, y: a.disc[1] * H, r: a.disc[2] };
    if (typeof a.x === 'number') return { x: a.x * W, y: a.y * H, r: 90 };
    if (a.rect) return { x: (a.rect[0] + a.rect[2]) / 2 * W, y: (a.rect[1] + a.rect[3]) / 2 * H, r: 90 };
    return null;
  }
  function areaName(id) {
    if (Data && Data.bases && Data.bases[id]) return Data.bases[id].name;
    if (Data && Data.forwardBases && Data.forwardBases[id]) return Data.forwardBases[id].name;
    var a = Map_.byId(id);
    return a ? a.name : String(id).replace(/_/g, ' ');
  }
  function pct(p) { return Math.round(p * 100) + '%'; }

  function contact(s, id) {
    if (!Search || !Search.preview || !root.SWAac.charts[id]) return null;
    try {
      return Search.preview({ area: id, warPeriod: s.warPeriod, spotted: s.sub.spotted, ultra: id === s.area && s.ultra }).contact;
    } catch (e) { return null; }
  }
  function ultraHere(s, id) {
    return !!(s.war && s.war.ultra && [].concat(s.war.ultra).indexOf(id) > -1);
  }

  /* Where each box sits on a Base Display panel, as a share of the panel
   * (the five printed panels share one layout; read off the map). */
  var BOX_AT = { hold: [0.14, 0.47], repair3: [0.37, 0.47], repair2: [0.60, 0.47], repair1: [0.83, 0.47],
                 ready: [0.17, 0.855], pierside: [0.50, 0.855], broom: [0.83, 0.855] };
  function displayOf(baseId) {
    var b = Map_.bases.filter(function (x) { return x.id === baseId; })[0];
    return b && b.display ? b.display : null;
  }
  /* The boat's point on the map, in map pixels: on its box of the Base
   * Display when in a major port, else in its area or harbour. */
  function boatPoint(s) {
    var c = s.career, W = Map_.imageSize.w, H = Map_.imageSize.h;
    if (c && !c.atSea) {
      var d = displayOf(c.base), at = BOX_AT[c.box];
      if (d && at) return { x: (d[0] + (d[2] - d[0]) * at[0]) * W, y: (d[1] + (d[3] - d[1]) * at[1]) * H, r: 60, onDisplay: true };
    }
    return place(boatPlace(s));
  }
  function displayBox(baseId) {
    var d = displayOf(baseId), W = Map_.imageSize.w, H = Map_.imageSize.h;
    return d ? { x: d[0] * W, y: d[1] * H, w: (d[2] - d[0]) * W, h: (d[3] - d[1]) * H } : null;
  }

  /* Where the boat is now, for the camera. */
  function boatPlace(s) {
    var c = s.career;
    if (c && !c.atSea) return c.base;
    return s.area || (c && c.base);
  }

  var STEP = {
    base: ['In port', '9.0'], '5.0': ['The war this week', '5.0'], '12.0': ['Move', '12.0'],
    '13.1': ['Search', '13.1'], '13.2': ['Search', '13.2'], '14.11': ['Combat: column', '14.11'],
    '14.12': ['Combat: reveal', '14.12'], '14.13': ['Combat: aim', '14.13'], '14.14': ['Combat: attack', '14.14'],
    '14.3': ['Combat: again?', '14.3'], '14.4': ['Combat: re-attack', '14.4'], '15.0': ['Transit', '15.0'],
    '16.0': ['End of the week', '16.0']
  };
  function stepOf(phase) {
    return STEP[phase] || STEP[String(phase).split('.')[0] + '.0'] || [String(phase), String(phase)];
  }
  function whyOf(phase) {
    var g = Guide && Guide.step(phase === 'base' ? 'base' : phase);
    return g ? (g.what || '') : '';
  }

  function of(legal, type) { return legal.filter(function (a) { return a.type === type; }); }
  function same(a, b) { return a && b && JSON.stringify(a) === JSON.stringify(b); }

  /* The main entry. teach: { action, why } from the coach, or null. */
  function shot(s, legal, refusals, teach) {
    var sh = { scene: 'map', focus: [], step: stepOf(s.phase), title: '', text: '', choices: [],
               board: { areas: {}, columns: {}, units: {} }, refused: [], why: whyOf(s.phase), teach: teach };
    (refusals || []).forEach(function (r) { sh.refused.push({ label: r.type, why: r.why, cite: r.cite }); });
    var used = [];
    function choice(a, label, sub, primary) {
      used.push(a);
      var c = { action: a, label: label || a.label, sub: sub || '', primary: !!primary,
                suggested: !!(teach && same(teach.action, a)) };
      sh.choices.push(c);
      return c;
    }
    var p = s.phase, boat = s.sub.name.replace(/ \(.*\)/, '');

    if (p === 'base') {
      var here = s.career.base, sails = of(legal, 'sail');
      sh.focus = [here];
      if (sails.length) {
        sh.title = boat + ' is ready for sea. Where does she hunt?';
        sh.text = 'Pick a patrol area: the ringed discs are in range. The figure on each is the chance a search there finds ships this War Period.';
        var ranked = sails.map(function (a) { return { a: a, c: contact(s, a.area) || 0 }; });
        ranked.sort(function (x, y) { return y.c - x.c; });
        var top = ranked.slice(0, 4).map(function (r) { return r.a.area; });
        if (teach && teach.action.type === 'sail' && top.indexOf(teach.action.area) < 0) top[3] = teach.action.area;
        ranked.forEach(function (r) {
          var weeks = (/\((\d+) weeks?/.exec(r.a.label) || [])[1];
          sh.board.areas[r.a.area] = { action: r.a, chip: (weeks ? weeks + ' wk · ' : '') + pct(r.c) };
          if (top.indexOf(r.a.area) > -1) {
            sh.focus.push(r.a.area);
            choice(r.a, 'Sail for ' + areaName(r.a.area), (weeks ? weeks + ' week' + (weeks === '1' ? '' : 's') + ' out · ' : '') +
                   'contact ' + pct(r.c) + (ultraHere(s, r.a.area) ? ' · ULTRA' : ''), false);
          } else used.push(r.a);
        });
        sh.more = 'or click any ringed area on the map';
      } else {
        sh.title = boat + ' is in port at ' + areaName(here) + '.';
        sh.text = 'She is not ready for sea yet.';
      }
    } else if (p === '12.0') {
      sh.focus = [s.area];
      var c0 = contact(s, s.area);
      sh.title = 'Hunt here, or move on?';
      sh.text = 'You are in ' + areaName(s.area) + '. The boat may move one area, or stay. Figures are the chance of finding ships.';
      of(legal, 'stay').forEach(function (a) {
        choice(a, 'Stay in ' + areaName(s.area), c0 !== null ? 'contact ' + pct(c0) : '', true);
      });
      of(legal, 'move').forEach(function (a) {
        var c = contact(s, a.area);
        sh.focus.push(a.area);
        sh.board.areas[a.area] = { action: a, chip: c !== null ? pct(c) : '' };
        choice(a, 'Move to ' + areaName(a.area), (c !== null ? 'contact ' + pct(c) : '') + (ultraHere(s, a.area) ? ' · ULTRA' : ''));
      });
      of(legal, 'enter_smz').forEach(function (a) {
        choice(a, 'Special Mission: ' + areaName(a.smz), 'by way of ' + areaName(a.via));
      });
      if (sh.board.areas && c0 !== null) sh.board.here = { id: s.area, chip: pct(c0) };
    } else if (p === '13.1') {
      sh.focus = [s.area];
      var c1 = contact(s, s.area);
      sh.zoomClose = true;
      sh.title = 'Search ' + areaName(s.area) + '?';
      sh.text = c1 !== null ? 'A search finds ships ' + pct(c1) + ' of the time. Finding them means a fight.' : 'Search for ships, or keep out of sight.';
      of(legal, 'search').forEach(function (a) { choice(a, 'Search for ships', 'roll on the Area Activity Chart, then the Contact Table', true); });
      of(legal, 'bypass').forEach(function (a) { choice(a, 'Lie low this week', 'no fight; next Endurance roll is easier'); });
      of(legal, 'rtb').forEach(function (a) { choice(a, 'Head for home', 'end the patrol: return to base'); });
      of(legal, 'quick').forEach(function (a) { choice(a, 'Quick resolution', 'search and fight in one roll [27.0]'); });
    } else if (p === '14.11') {
      sh.scene = 'combat';
      sh.title = 'Contact! Pick your attack column.';
      sh.text = 'The convoy is face down in four columns. From your column you reach it and the columns beside it.';
      of(legal, 'place').forEach(function (a) {
        var n = s.units.filter(function (u) { return u.column === a.column; }).length;
        var reach = Combat.COLUMNS.filter(function (col) { return Math.abs(col.charCodeAt(0) - a.column.charCodeAt(0)) <= 1; });
        var r = s.units.filter(function (u) { return reach.indexOf(u.column) > -1; }).length;
        sh.board.columns[a.column] = a;
        choice(a, 'Column ' + a.column, n + ' here · reaches ' + r + ' of ' + s.units.length);
      });
    } else if (p === '14.12') {
      sh.scene = 'combat';
      var left = Math.max(0, Combat.revealBudget(s) - (s.revealedThisRound || 0));
      sh.title = 'Look before you shoot.';
      sh.text = 'Click face-down counters to reveal them (' + left + ' left, your Tactical rating). A ship shows its tonnage; an escort shows its ASW.';
      of(legal, 'reveal').forEach(function (a) { (sh.board.units[a.unit] = sh.board.units[a.unit] || []).push(a); used.push(a); });
      of(legal, 'done_reveal').forEach(function (a) { choice(a, 'Enough: aim the torpedoes', '', true); });
      of(legal, 'unflip').forEach(function (a) {
        var u = Combat.unit(s, a.unit);
        choice(a, 'Radar: turn the ' + shipName(u) + ' face down', 'its ASW stops counting; reveal another');
      });
      of(legal, 'withdraw').forEach(function (a) { choice(a, 'Withdraw', 'break off now'); });
    } else if (p === '14.13') {
      sh.scene = 'combat';
      sh.title = 'Aim: put TDC markers on the ships you will attack.';
      sh.text = 'Click a ship in reach. Each marker is a firing solution, good or bad: it is turned over before you fire.';
      of(legal, 'tdc').forEach(function (a) { (sh.board.units[a.unit] = sh.board.units[a.unit] || []).push(a); used.push(a); });
      of(legal, 'done_tdc').forEach(function (a) { choice(a, 'Turn the markers over', '', true); });
    } else if (p === '14.14') {
      sh.scene = 'combat';
      sh.attack = true;
      sh.title = 'Share out your attack points, then fire.';
      sh.text = 'Click a ship with a marker to target it; use − and + to set its points. More points, better odds.';
      of(legal, 'target').forEach(function (a) { (sh.board.units[a.unit] = sh.board.units[a.unit] || []).push(a); used.push(a); });
      of(legal, 'points').forEach(function (a) { used.push(a); });
      of(legal, 'untarget').forEach(function (a) { used.push(a); });
      of(legal, 'fire').forEach(function (a) { choice(a, 'Fire!', '', true); });
      of(legal, 'no_attack').forEach(function (a) { choice(a, 'No attack can succeed', 'break off without a counterattack', true); });
      of(legal, 'endure').forEach(function (a) { choice(a, 'Held down: take the counterattack', ''); });
      of(legal, 'withdraw').forEach(function (a) { choice(a, 'Withdraw', 'break off now'); });
    } else if (p === '14.3') {
      sh.scene = 'combat';
      var ca = Combat.counterattackPreview(s, true).odds;
      sh.title = 'Attack again, or slip away?';
      sh.text = 'A re-attack is another round against the same convoy; the escorts are angrier (+1).';
      of(legal, 'reattack').forEach(function (a) {
        choice(a, 'Re-attack', 'then counterattack: sunk ' + pct(ca.sunk) + ', damaged ' + pct((ca.damaged || 0) + (ca.damaged_rtb || 0)));
      });
      of(legal, 'withdraw').forEach(function (a) { choice(a, 'Withdraw', 'the fight is over', true); });
    } else if (p === '14.4') {
      sh.scene = 'combat';
      sh.title = 'Re-attack: change column?';
      sh.text = 'You may shift to another column before the new round.';
      of(legal, 'stay_column').forEach(function (a) { choice(a, 'Stay in column ' + s.sub.column, '', true); });
      of(legal, 'reposition').forEach(function (a) { sh.board.columns[a.column] = a; choice(a, 'Move to column ' + a.column); });
    } else if (p === '15.0') {
      sh.focus = [boatPlace(s)];
      sh.title = 'Under way.';
      sh.text = 'Where does the boat go next?';
      of(legal, 'transit_on').forEach(function (a) { choice(a, a.label, '', true); });
      of(legal, 'rtb_to').forEach(function (a) { sh.focus.push(a.base); choice(a, a.label); });
    }
    of(legal, 'form_pack').forEach(function (a) { choice(a, 'Form a wolfpack for this patrol', 'your boat and two more: they find more and share the escorts [24.1]'); });
    of(legal, 'break_pack').forEach(function (a) { choice(a, 'Break up the wolfpack', 'each boat goes its own way [24.0]'); });
    of(legal, 'wait').forEach(function (a) { choice(a, 'Stay in port this week', 'wait for a better moment'); });
    /* Anything the shot did not place is still offered: no dead ends. */
    legal.forEach(function (a) {
      if (!used.some(function (u) { return u === a; })) choice(a, a.label, '[' + a.rule + ']');
    });
    if (!sh.title) { sh.title = sh.step[0]; sh.text = ''; }
    if (!sh.choices.some(function (c) { return c.primary; }) && sh.choices.length) {
      var sug = sh.choices.filter(function (c) { return c.suggested; })[0];
      (sug || sh.choices[0]).primary = true;
    }
    return sh;
  }

  function shipName(u) {
    if (!u) return 'counter';
    var pc = Combat.piece(u);
    if (!u.revealed) return 'face-down counter';
    if (!pc) return 'counter';
    if (pc.type === 'AIR') return 'aircraft';
    return (pc.name ? pc.name + ' ' : '') + typeLabel(pc.type) + (typeof pc.tonnage === 'number' ? ' ' + pc.tonnage + ',000 t' : '');
  }
  var TYPES = { M: 'merchant', AO: 'tanker', AF: 'supply ship', DD: 'destroyer', DE: 'escort', CL: 'cruiser', CA: 'heavy cruiser',
                BB: 'battleship', CV: 'carrier', CVL: 'light carrier', CVE: 'escort carrier', AC: 'aux. cruiser', AR: 'repair ship',
                AIR: 'aircraft', SS: 'submarine', TB: 'torpedo boat', PC: 'patrol boat', AP: 'transport' };
  function typeLabel(t) { return TYPES[t] || t || ''; }

  /* Which records end a decision with a "Continue" beat. Combat micro-steps
   * (reveal, aim, points) show on the board and only pause for a die. */
  var MICRO = { reveal: 1, tdc: 1, target: 1, points: 1, untarget: 1, unflip: 1, place: 1, reposition: 1, stay_column: 1, done_reveal: 1 };
  function pauses(action, records) {
    if (!records.length) return false;
    if (action && MICRO[action.type]) return records.some(function (r) { return r.die !== null && r.die !== undefined; });
    return true;
  }

  root.SWDirector = { shot: shot, place: place, boatPoint: boatPoint, displayBox: displayBox, areaName: areaName, boatPlace: boatPlace, stepOf: stepOf,
                      shipName: shipName, typeLabel: typeLabel, pauses: pauses, contact: contact, pct: pct };
}(typeof module !== 'undefined' && module.exports ? module.exports : (this.window || this)));
