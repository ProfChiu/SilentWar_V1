'use strict';
/* The result cards (ui/sw_story.js): every result gets a card of its own with something to say, and the
 * board the cards build up ends where the engine does. */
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
var Story = require(G + 'ui/sw_story.js').SWStory;
t.suite('sw_story');

var snap = function (s) { return JSON.parse(JSON.stringify(s, function (k, v) { return k === 'log' ? undefined : v; })); };
var ctx = { Units: Units, boatPoint: Dir.boatPoint, place: Dir.place, areaName: Dir.areaName, baseName: Dir.areaName };
var art = function (p) { return require('fs').existsSync(G + 'assets/guide/' + p + '.png'); }, noArt = {};
var total = 0, cardsN = 0, unknown = {}, silent = {}, count = 0, drift = {};
Data.careers.forEach(function (c, i) {
  var dice = Dice.seeded(7 + i), teacher = Teacher.create(global, { flags: i % 2 === 0 }), s = Career.create(c.id, {}), n = 0;
  while (!s.done && n < 4000) {
    var legal = Career.legalActions(s); if (!legal.length) break;
    var a = (teacher.choose(s, legal) || {}).action; if (!a) break;
    var before = snap(s), at = s.log.length;
    Career.apply(s, a, dice); n++;
    var recs = s.log.slice(at); if (!recs.length) continue;
    var cards = Story.cards(recs, before, s, { words: String, areaName: Dir.areaName });
    var own = cards.filter(function (k) { return k.record; });
    total += recs.length; cardsN += own.length;
    if (own.length !== recs.length || recs.some(function (r) { return own.filter(function (k) { return k.record === r; }).length !== 1; })) count++;
    cards.forEach(function (k) {
      if (!art(k.pose)) noArt[k.pose] = 1;
      if (k.say === 'Noted in the log.') unknown[k.record.table] = 1;
      if (!k.say || !k.title || !k.result || !k.pose) silent[k.record ? k.record.table : 'week'] = 1;
    });
    var view = snap(before), after = snap(s);
    cards.forEach(function (k) { Story.apply(view, k.patch, after); });
    var got = {}, want = {};
    T.desired(view, ctx).forEach(function (o) { got[o.key] = o.x + ',' + o.y; });
    T.desired(s, ctx).forEach(function (o) { want[o.key] = o.x + ',' + o.y; });
    ['week', 'tons_x1', 'ships_x1', 'war', 'torp'].forEach(function (key) { if (got[key] !== want[key]) drift[key + ' after ' + recs.map(function (r) { return r.table; })[0]] = 1; });
  }
});
t.eq(Object.keys(noArt), [], 'every card’s picture exists');
t.eq(count, 0, 'every result has exactly one card');
t.eq(Object.keys(unknown), [], 'no result falls through to the blank card');
t.eq(Object.keys(silent), [], 'every card has a title, a result, a face and something to say');
t.eq(Object.keys(drift).slice(0, 8), [], 'the week, tally, war and torpedo counters end where the engine has them');
t.ok(total > 2000 && cardsN === total, 'read ' + total + ' results across ' + Data.careers.length + ' boats');
console.log('  ' + total + ' results, one card each');
/* an event's effect is told straight after the event */
var rec = function (table, context, result) { return { table: table, context: context, result: result, die: table.indexOf('Procedure') ? 1 : null }; };
var s0 = Career.create(Data.careers[0].id, {});
var seq = Story.cards([rec('War Events Table [5.0]', 'War Events Table — W4', 'Relegation to Training Duty'), rec('ULTRA Table [7.0]', 'ULTRA — W4', 'bonins'),
  { table: 'Procedure [5.0]', context: 'Relegation to Training Duty', result: 'the fleet gives up 3 older boats; yours stays in service [5.0]', die: null }], snap(s0), s0, {});
t.eq(seq.map(function (k) { return k.record.table; }), ['War Events Table [5.0]', 'Procedure [5.0]', 'ULTRA Table [7.0]'], 'the event, then what it does, then ULTRA');
t.eq(seq[1].show[0].count, 3, 'the relegation card draws three boats leaving');
var open1 = Story.cards(s0.log.slice(0, 1), null, s0, {})[0];
t.ok(open1.title !== 'The career ends', 'a career does not open by saying it has ended: ' + open1.title);
t.done();
