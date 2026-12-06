'use strict';
/* The board's counters (ui/sw_tokens.js): every counter sits on the printed space the state calls for.
 * This is the accuracy check for the status board: it plays careers with the teaching captain and, after
 * every action, reads the counters back off their spaces and compares them with the engine's own state. */
var t = require('./_harness.js');
var path = require('path');
var G = path.join(__dirname, '..', 'apps', 'game') + '/';
function load(rel, name) { global[name] = require(G + rel)[name]; return global[name]; }
load('rules/sw_resolution.js', 'SWResolution');
load('data/sw_tables.js', 'SWTables');
load('data/sw_ships.js', 'SWShips');
var Units = load('data/sw_units.js', 'SWUnits');
load('data/sw_aac.js', 'SWAac');
load('data/sw_layout.js', 'SWLayout');
var Map_ = load('data/sw_map.js', 'SWMap');
load('data/sw_subclasses.js', 'SWSubClasses');
var Data = load('data/sw_campaign.js', 'SWCampaignData');
load('rules/sw_movement.js', 'SWMovement');
load('rules/sw_search.js', 'SWSearch');
load('rules/sw_combat.js', 'SWCombat');
load('rules/sw_cups.js', 'SWCups');
load('rules/sw_patrol.js', 'SWPatrol');
load('rules/sw_transit.js', 'SWTransit');
load('rules/sw_war.js', 'SWWar');
load('rules/sw_base.js', 'SWBase');
var Career = load('rules/sw_career.js', 'SWCareer');
load('rules/sw_goal.js', 'SWGoal');
load('rules/sw_teacher.js', 'SWTeacher');
var Teacher = global.SWTeacher;
var Dice = require(G + 'rules/sw_dice.js').SWDice;
load('data/sw_guide.js', 'SWGuide');
/* the director is a browser-style module (root = window): run it in a sandbox that holds the same globals */
var sb = { SWMap: Map_, SWSearch: global.SWSearch, SWCombat: global.SWCombat, SWGuide: global.SWGuide, SWCampaignData: Data, SWUnits: Units, SWPatrol: global.SWPatrol };
sb.window = sb;
require('vm').runInNewContext(require('fs').readFileSync(G + 'ui/sw_director.js', 'utf8'), sb);
var Dir = sb.SWDirector;
var T = require(G + 'ui/sw_tokens.js').SWTokens;
var GEO = T.GEO;
t.suite('sw_tokens');

/* ---- the printed spaces ---- */
t.eq(GEO.month(0), { x: 1395, y: 147 }, 'January sits where the module puts it');
t.ok(Math.abs(GEO.month(11).x - 2782) < 1, 'December sits where the module puts it');
t.ok(Math.abs(GEO.year(1945).x - 1899) < 1, '1945 sits where the module puts it');
t.eq(GEO.year(1932), null, 'the 1932 scenario has no Year box');
t.eq(GEO.week(4), { x: 2782, y: 273 }, 'Week 4');
t.eq(GEO.war('W3'), { x: 1105, y: 272 }, 'War Period 3');
t.eq(GEO.torp(-2), { x: 770, y: 582 }, 'torpedo -2');
t.eq(GEO.torp(2), { x: 1233, y: 582 }, 'torpedo +2');
Object.keys(GEO.panels).forEach(function (b) {
  var p = GEO.panel(b);
  Object.keys(GEO.boxes).forEach(function (bx) {
    var q = GEO.box(b, bx);
    t.ok(q.x - q.w / 2 >= p.x && q.x + q.w / 2 <= p.x + p.w && q.y > p.y && q.y < p.y + p.h, b + ' ' + bx + ' lies inside its panel');
  });
});

/* ---- tallies ---- */
var tl = T.tallies({ fleet: { tons: 877.1, ships: 216, lost: 9 }, mine: { tons: 0, ships: 0 } });
function dig(key) { return tl.filter(function (x) { return x.key === key; })[0].digit; }
t.eq([dig('tons_x1000'), dig('tons_x100'), dig('tons_x10'), dig('tons_x1')], [0, 8, 7, 7], '877,100 t reads 0m 800 70 7');
t.eq([dig('ships_x100'), dig('ships_x10'), dig('ships_x1')], [2, 1, 6], '216 ships');
t.eq([dig('subs_lost_x10'), dig('subs_lost_x1')], [0, 9], '9 boats lost');
var big = T.tallies({ fleet: { tons: 1912.4, ships: 1204, lost: 52 }, mine: { tons: 0, ships: 0 } });
t.eq(big.filter(function (x) { return x.key === 'tons_x1000'; })[0].digit, 1, '1,912,000 t is on the 1m row');
t.eq(big.filter(function (x) { return x.key === 'ships_x100'; })[0].digit, 2, 'ships wrap past 999 (the track has no thousands)');

/* ---- play careers and read every counter back ---- */
function rowOf(y, slot) {   // the digit a tally counter sits on
  var SL = [-14, 4, 26];
  return 9 - Math.round((y - SL[slot] - 336) / 123.8);
}
var ctx = { Units: Units, boatPoint: Dir.boatPoint, place: Dir.place, areaName: Dir.areaName, baseName: Dir.areaName };
var boats = ['wahoo', 'tang', 's38', 'tirante'].filter(function (id) { return Data.careers.some(function (c) { return c.id === id; }); });
if (boats.length < 2) boats = Data.careers.slice(0, 4).map(function (c) { return c.id; });
var checks = 0, seen = { port: 0, sea: 0, spotted: 0, damaged: 0, ultra: 0, veil: 0, pack: 0 };
boats.forEach(function (id, bi) {
  var dice = Dice.seeded(31 + bi), teacher = Teacher.create(global), s;
  try { s = Career.create(id, {}); } catch (e) { return; }
  var n = 0;
  while (!s.done && n < 2500) {
    var legal = Career.legalActions(s);
    if (!legal.length) break;
    var a = (teacher.choose(s, legal) || {}).action;
    if (!a) break;
    Career.apply(s, a, dice); n++;
    if (n % 3 && s.phase !== 'base') continue;          // every third action, and every step in port
    var list = T.desired(s, ctx), by = {};
    list.forEach(function (o) { by[o.key] = o; });
    var d = s.career.date;
    checks++;
    t.eq(Object.keys(by).length, list.length, id + ': every counter has its own key');
    var bad = list.filter(function (o) { return !isFinite(o.x) || !isFinite(o.y) || o.x < 0 || o.y < 0 || o.x > 4342 || o.y > 3300; });
    t.eq(bad.length, 0, id + ': every counter is on the map');
    t.eq(by.week.x, GEO.week(d.w).x, id + ': Week marker on Week ' + d.w);
    t.eq(by.month.x, GEO.month(d.m).x, id + ': Month marker on month ' + d.m);
    if (GEO.year(d.y)) t.eq(by.year.x, GEO.year(d.y).x, id + ': Year marker on ' + d.y); else t.ok(!by.year, id + ': no Year marker off the track');
    t.eq(by.war.x, GEO.war(s.war.warPeriod).x, id + ': War Period marker on ' + s.war.warPeriod);
    t.eq(by.torp.x, GEO.torp(s.war.torpedo).x, id + ': Torpedo marker on ' + s.war.torpedo);
    var tons = Math.round(s.war.fleet.tons + s.war.mine.tons), ships = Math.floor(s.war.fleet.ships + s.war.mine.ships) % 1000;
    var read = rowOf(by.tons_x1000.y, 0) * 1000 + rowOf(by.tons_x100.y, 0) * 100 + rowOf(by.tons_x10.y, 0) * 10 + rowOf(by.tons_x1.y, 0);
    t.eq(read, tons, id + ': the tonnage counters read ' + tons);
    t.eq(rowOf(by.ships_x100.y, 1) * 100 + rowOf(by.ships_x10.y, 1) * 10 + rowOf(by.ships_x1.y, 1), ships, id + ': the ships counters read ' + ships);
    t.eq(rowOf(by.subs_lost_x10.y, 2) * 10 + rowOf(by.subs_lost_x1.y, 2), Math.floor(s.war.fleet.lost) % 100, id + ': the subs-lost counters');
    t.eq(by.tons_x1.x, GEO.tally(3, 0).x - 16, id + ': tons x1 is in the ones column');
    var boat = by.boat;
    t.ok(!!boat, id + ': the boat is on the board (' + s.career.base + ' / ' + s.career.box + ' / atSea ' + s.career.atSea + ' / area ' + s.area + ')');
    if (boat) {
      var kid = {}; boat.kids.forEach(function (k) { kid[k.key] = 1; });
      t.eq(!!kid.spotted, !!s.sub.spotted, id + ': Spotted marker matches');
      t.eq(!!kid.damaged, !!(s.sub.damageMarkers || s.sub.damaged), id + ': Damaged marker matches');
      t.eq(!!kid.rtb, !!(s.sub.rtb && s.career.atSea), id + ': RTB marker matches');
      t.eq(!!kid.ss, !!s.sub.superSkipper, id + ': Super Skipper matches');
      if (!s.career.atSea && GEO.box(s.career.base, s.career.box)) {
        var bx = GEO.box(s.career.base, s.career.box);
        t.eq([boat.x, boat.y], [bx.x, bx.y], id + ': in port the boat sits on its ' + s.career.box + ' box at ' + s.career.base);
        seen.port++;
      } else if (s.career.atSea) seen.sea++;
      if (kid.spotted) seen.spotted++;
      if (kid.damaged) seen.damaged++;
      if (s.pack) seen.pack++;
    }
    var ul = list.filter(function (o) { return o.kind === 'ultra'; }).length;
    t.eq(ul, (s.war.ultra || []).filter(function (a) { return !!Dir.place(a); }).length, id + ': one ULTRA marker per ULTRA area');
    if (ul) seen.ultra++;
    var vs = list.filter(function (o) { return o.kind === 'veil'; }).length;
    t.eq(vs, s.war.bases ? Object.keys(GEO.panels).filter(function (b) { return s.war.bases.indexOf(b) < 0; }).length : 0, id + ': a veil on each base not open');
    if (vs) seen.veil++;
  }
});
console.log('  read back ' + checks + ' positions; saw ' + JSON.stringify(seen));
t.ok(checks > 100, 'the careers ran long enough to mean something');
t.ok(seen.port > 5 && seen.sea > 5, 'the boat was seen both in port and at sea');
t.done();
