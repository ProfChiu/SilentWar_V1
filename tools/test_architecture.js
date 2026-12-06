'use strict';
/* Guards playbook invariant 9: pure rules/data modules must be DOM-free and
 * dice-free; exactly one file may touch the DOM and roll real dice. */
var t = require('./_harness.js');
var fs = require('fs'), path = require('path');
var strip = require('./_strip.js');
t.suite('architecture');

var GAME = path.join(__dirname, '..', 'apps', 'game');
var UI = 'ui/sw_play.js';
var UI_LAYERS = ['ui/sw_tokenlayer.js'];   // the board's counters: the other file that draws   // v1.1: the guided game (v1.0's swui.js is in apps/classic)

function walk(dir, out) {
  fs.readdirSync(dir).forEach(function (f) {
    var full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else if (f.endsWith('.js')) out.push(full);
  });
  return out;
}

var files = walk(GAME, []);
t.ok(files.length >= 11, 'found the module set (' + files.length + ' js files)');

files.forEach(function (full) {
  var rel = path.relative(GAME, full);
  var src = strip(fs.readFileSync(full, 'utf8'));
  var isUI = rel === UI || UI_LAYERS.indexOf(rel) > -1;
  if (isUI) return;
  t.ok(src.indexOf('Math.random') === -1, rel + ' has no Math.random');
  t.ok(src.indexOf('document.') === -1, rel + ' does not touch document');
  t.ok(!/\bwindow\.(alert|confirm|prompt)\b/.test(src), rel + ' shows no dialog');
  t.ok(src.indexOf('addEventListener') === -1, rel + ' binds no events');
});

/* The UI file is allowed all of it — but it must be the ONLY one. */
var uiSrc = strip(fs.readFileSync(path.join(GAME, UI), 'utf8'));
t.ok(uiSrc.indexOf('document.') > -1, 'sw_play.js is where the DOM lives');
t.ok(uiSrc.indexOf('Dice.seeded') > -1, 'sw_play.js rolls the game dice from a seed (so a save replays)');
t.ok(uiSrc.indexOf('Math.random') === -1, 'sw_play.js uses no Math.random (the die animation uses crypto)');
/* The hard lock: the page applies nothing the engine did not list. */
t.ok(/Career\.isLegal\(G\.s, a\)[\s\S]{0,200}Career\.apply\(G\.s, a, G\.dice\)/.test(uiSrc),
  'sw_play.js checks Career.isLegal before every Career.apply');
t.eq((uiSrc.match(/Career\.apply\(/g) || []).length, 1, 'one place applies actions');

/* Every script the shell loads must exist and be in dependency order. */
var html = fs.readFileSync(path.join(GAME, 'index.html'), 'utf8');
var srcs = (html.match(/<script src="([^"]+)"/g) || []).map(function (s) {
  return s.match(/src="([^"]+)"/)[1];
});
t.ok(srcs.length >= 12, 'shell loads the full module set');
srcs.forEach(function (s) {
  t.ok(fs.existsSync(path.join(GAME, s)), 'shell script exists: ' + s);
});
t.ok(srcs.indexOf('ui/sw_director.js') < srcs.indexOf(UI), 'the director loads before the page');
t.eq(srcs[srcs.length - 1], UI, 'sw_play.js loads last');

/* Syntax check every module, the way node --check would. */
files.forEach(function (full) {
  var rel = path.relative(GAME, full);
  try { new Function(fs.readFileSync(full, 'utf8')); t.ok(true, rel + ' parses'); }
  catch (e) { t.ok(false, rel + ' parses: ' + e.message); }
});

t.done();
