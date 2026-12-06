/* sw_tokens.js — the board's own counters: the status of the war, laid on the printed spaces.
 *
 * PURE, no DOM, no randomness: GEO and desired(state, ctx). Given a career state it says which
 * counter sits where, in MAP PIXELS (the 4342 x 3300 scan). ui/sw_tokenlayer.js draws them and
 * slides them from space to space.
 *
 * Where the numbers come from: the Date, War Period and Torpedo tracks and the five base panels
 * are the Vassal module's own regions and zones (Source/Silent_War.vmod, buildFile), so they are
 * exact. The tally columns (tons, ships, subs lost) were measured off the scan.
 *
 * The engine is untouched: nothing here changes a rule, it only reads the state. The totals on the
 * tally tracks are the whole fleet's, as printed ("Tons and Ships Sunk use all four tracks").
 */
(function (root) {
  'use strict';

  var IMG = '../../Source/images/';

  /* ---- the printed spaces (map pixels) ---- */
  var MONTH_X0 = 1395, MONTH_STEP = 126.1, MONTH_Y = 147;      // Jan..Dec
  var YEAR_X0 = 1396, YEAR_STEP = 125.8, YEAR_Y = 273;         // 1941..1945
  var WEEK_X0 = 2404, WEEK_STEP = 126, WEEK_Y = 273;           // Week 1..4
  var WAR_X = [857, 981, 1105, 1228], WAR_Y = 272;             // W1..W4
  var TORP_X = { '-2': 770, '-1': 886, '0': 1002, '1': 1118, '2': 1233 }, TORP_Y = 582;
  /* Tally columns: millions / hundreds / tens / ones; rows 9 at the top .. 0 at the bottom. */
  var TALLY_X = [140, 296, 450, 606], TALLY_Y9 = 336, TALLY_STEP = 123.8;
  /* Each base's panel (the module's zones); the boxes sit at the same offsets in all five. */
  var PANELS = {
    manila: [3657, 57], dutch_harbor: [3657, 477], fremantle: [3657, 897], brisbane: [3656, 1318], pearl: [3655, 1737]
  };
  var PANEL_W = 628, PANEL_H = 396;
  var BOX = {                                                  // centre of each box in a panel, and a counter's width there
    hold: [89, 105, 92], repair3: [234, 125, 92], repair2: [375, 125, 92], repair1: [519, 125, 92],
    ready: [108, 338, 150], pierside: [313, 338, 150], broom: [518, 338, 150]
  };
  var BOX_NAME = { hold: 'Hold Box', repair3: 'Repair Box 3', repair2: 'Repair Box 2', repair1: 'Repair Box 1',
                   ready: 'Ready for Sea', pierside: 'Pier Side', broom: 'Broom Box' };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  var GEO = {
    month: function (m) { return { x: MONTH_X0 + MONTH_STEP * m, y: MONTH_Y }; },
    year: function (y) { var i = y - 1941; return i >= 0 && i <= 4 ? { x: YEAR_X0 + YEAR_STEP * i, y: YEAR_Y } : null; },
    week: function (w) { return { x: WEEK_X0 + WEEK_STEP * (w - 1), y: WEEK_Y }; },
    war: function (wp) { var i = Number(String(wp).replace('W', '')) - 1; return WAR_X[i] ? { x: WAR_X[i], y: WAR_Y } : null; },
    torp: function (t) { var x = TORP_X[String(t)]; return x ? { x: x, y: TORP_Y } : null; },
    tally: function (col, digit) { return { x: TALLY_X[col], y: TALLY_Y9 + TALLY_STEP * (9 - digit) }; },
    panel: function (base) { var p = PANELS[base]; return p ? { x: p[0], y: p[1], w: PANEL_W, h: PANEL_H } : null; },
    box: function (base, box) {
      var p = PANELS[base], b = BOX[box];
      return p && b ? { x: p[0] + b[0], y: p[1] + b[1], w: b[2] } : null;
    },
    boxes: BOX, panels: PANELS, boxName: BOX_NAME
  };

  var DUTCH_ART = { zuiderkruis: 'as_zuidrkrs', pelikaan: 'as_pelikan' };

  function digits(n, len) {
    var s = String(Math.max(0, Math.floor(n))), out = [];
    for (var i = 0; i < len; i++) out.push(Number(s.charAt(s.length - 1 - i) || 0));
    return out.reverse();                                      // most significant first
  }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }

  /* The tally counters. tons is in thousands of tons, like the war record. */
  function tallies(war) {
    var f = war.fleet || {}, m = war.mine || {};
    var tons = Math.round((f.tons || 0) + (m.tons || 0)), ships = Math.floor((f.ships || 0) + (m.ships || 0)), lost = Math.floor(f.lost || 0);
    var out = [];
    var t = digits(tons, 4), t0 = ['tons_x1000', 'tons_x100', 'tons_x10', 'tons_x1'];
    for (var i = 0; i < 4; i++) out.push({ key: t0[i], img: t0[i], col: i, digit: t[i], slot: 0,
      title: 'Tons sunk: ' + fmt(tons * 1000) + ' t (all boats)' });
    var sh = digits(ships, 3), s0 = ['ships_x100', 'ships_x10', 'ships_x1'];
    for (i = 0; i < 3; i++) out.push({ key: s0[i], img: s0[i], col: i + 1, digit: sh[i], slot: 1,
      title: 'Ships sunk: ' + fmt(ships) + (ships > 999 ? ' (the track wraps past 999)' : '') + ' (all boats)' });
    var l = digits(lost, 2), l0 = ['subs_lost_x10', 'subs_lost_x1'];
    for (i = 0; i < 2; i++) out.push({ key: l0[i], img: l0[i], col: i + 2, digit: l[i], slot: 2,
      title: 'US submarines lost: ' + lost });
    return out;
  }
  var SLOT = [[-16, -14], [18, 4], [-4, 26]];                 // tons, ships, lost: three counters share a box
  var TALLY_W = 78;

  /* What sits where. ctx: { Units, boatPoint(s), place(id), areaName(id), baseName(id) }. Returns a list of counters. */
  function desired(s, ctx) {
    ctx = ctx || {};
    var out = [], c = s.career, war = s.war, d = c && c.date;
    function add(o) { out.push(o); return o; }

    if (d) {
      var m = GEO.month(d.m), w = GEO.week(d.w), y = GEO.year(d.y);
      add({ key: 'month', kind: 'track', img: 'month', x: m.x, y: m.y, w: 96, z: 3, title: 'Month: ' + MONTHS[d.m], label: MONTHS[d.m].slice(0, 3).toUpperCase() });
      if (y) add({ key: 'year', kind: 'track', img: 'year', x: y.x, y: y.y, w: 96, z: 3, title: 'Year: ' + d.y, label: String(d.y) });
      add({ key: 'week', kind: 'track', img: 'week', x: w.x, y: w.y, w: 96, z: 3, title: 'Week ' + d.w, label: 'WK ' + d.w });
    }
    if (war) {
      var wp = GEO.war(war.warPeriod), tp = GEO.torp(war.torpedo);
      if (wp) add({ key: 'war', kind: 'track', img: 'war_progress', x: wp.x, y: wp.y, w: 96, z: 3, title: 'War Period ' + war.warPeriod, label: war.warPeriod });
      if (tp) add({ key: 'torp', kind: 'track', img: 'torp_status', x: tp.x, y: tp.y, w: 96, z: 3, title: 'Torpedo value ' + (war.torpedo > 0 ? '+' : '') + war.torpedo, label: (war.torpedo > 0 ? '+' : war.torpedo === 0 ? '±' : '') + war.torpedo });
      tallies(war).forEach(function (t) {
        var p = GEO.tally(t.col, t.digit), sl = SLOT[t.slot];
        add({ key: t.key, kind: 'tally', img: t.img, x: p.x + sl[0], y: p.y + sl[1], w: TALLY_W, z: 4 + t.slot, title: t.title, label: String(t.digit) });
      });
      /* a base that is not open stays under a veil */
      if (war.bases) {
        Object.keys(PANELS).forEach(function (b) {
          if (war.bases.indexOf(b) > -1) return;
          var p = GEO.panel(b);
          add({ key: 'veil-' + b, kind: 'veil', x: p.x + p.w / 2, y: p.y + p.h / 2, w: p.w, h: p.h, z: 2,
            text: 'NOT OPEN', title: (ctx.baseName ? ctx.baseName(b) : b) + ' is not open (yet, or it has fallen)' });
        });
      }
      /* ULTRA areas [7.0] */
      (war.ultra || []).forEach(function (a) {
        var p = ctx.place && ctx.place(a);
        if (p) add({ key: 'ultra-' + a, kind: 'ultra', img: 'ultra', x: p.x - p.r * 0.58, y: p.y - p.r * 0.58, w: 120, z: 6,
          title: 'ULTRA: ' + (ctx.areaName ? ctx.areaName(a) : a), scaled: true });
      });
      /* tenders at forward bases [21.2] */
      var ta = war.tenderAt || {};
      Object.keys(ta).forEach(function (fb) {
        var p = ctx.place && ctx.place(fb);
        (ta[fb] || []).forEach(function (tid, i) {
          if (p) add({ key: 'tender-' + tid, kind: 'tender', img: DUTCH_ART[tid] || ('as_' + tid), x: p.x + 70 + i * 30, y: p.y + 60 + i * 30, w: 96, z: 5,
            title: 'Submarine tender ' + tid + ' at ' + (ctx.areaName ? ctx.areaName(fb) : fb), scaled: true });
        });
      });
    }

    /* the boat, with what is on it */
    if (c && s.sub) {
      var Units = ctx.Units, bu = Units && Units.boat(c.boat);
      var inPort = !c.atSea, here = null, place, bx = inPort && GEO.box(c.base, c.box);
      if (bx) {
        here = { x: bx.x, y: bx.y, w: bx.w }; place = 'box:' + c.base + ':' + c.box;
      } else if (inPort && c.base === 'west_coast') {
        here = { x: 3530, y: 2150, w: 150 }; place = 'west_coast';        // the West Coast box [8.0]
      } else if (ctx.boatPoint) {
        var bp = ctx.boatPoint(s);
        if (bp) { here = { x: bp.x, y: bp.y - (bp.onDisplay ? 0 : bp.r * 0.78), w: 150 }; place = c.atSea ? (s.area || c.base) : c.base; }
      }
      if (here) {
        var transit = s.sub.side === 'transit' || !c.atSea;
        var art = bu && Units ? (transit ? Units.transitArt(bu) : Units.art(bu)) : IMG + 'gato.gif';
        var W = here.w, kids = [];
        var dm = s.sub.damageMarkers || (s.sub.damaged ? 1 : 0);
        if (s.sub.spotted) kids.push({ key: 'spotted', img: 'spotted', dx: 0.40, dy: -0.40, size: 0.46, title: 'Spotted' });
        if (dm) kids.push({ key: 'damaged', img: dm > 1 ? 'damaged2' : 'damaged', dx: -0.42, dy: -0.40, size: 0.46, title: dm > 1 ? 'Two Damage markers' : 'Damaged' });
        if (s.sub.rtb && c.atSea) kids.push({ key: 'rtb', img: 'rtb', dx: 0.40, dy: 0.42, size: 0.46, title: 'Return to Base' });
        if (s.sub.superSkipper) kids.push({ key: 'ss', badge: '+' + (s.sub.superSkipper.value || 1), dx: -0.42, dy: 0.42, size: 0.40,
          title: 'Super Skipper' + (s.sub.superSkipper.name && s.sub.superSkipper.name !== 'drawn' ? ': ' + s.sub.superSkipper.name : '') + ' (+' + (s.sub.superSkipper.value || 1) + ')' });
        if (s.pack && Units) s.pack.forEach(function (mm, i) {
          if (mm === s.sub || mm === s.flag || mm.sunk) return;
          var u = Units.boat(mm.name);
          if (u) kids.push({ key: 'mate' + i, src: transit ? Units.transitArt(u) : Units.art(u), dx: 0.18 + i * 0.16, dy: 0.34 + i * 0.12, size: 0.8, back: true, title: mm.name + ' (wolfpack)' });
        });
        add({ key: 'boat', kind: 'boat', src: art, x: here.x, y: here.y, w: W, z: 9, kids: kids, place: place, inPort: inPort,
          scaled: !inPort, title: c.boat + (inPort ? ' — ' + (BOX_NAME[c.box] || c.box) : '') });
      }
    }
    return out;
  }

  root.SWTokens = { GEO: GEO, desired: desired, tallies: tallies };
  if (typeof module !== 'undefined' && module.exports) module.exports = { SWTokens: root.SWTokens };
}(typeof window !== 'undefined' ? window : globalThis));
