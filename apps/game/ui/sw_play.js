/* sw_play.js — Silent War 1.1, the guided game. The only file that touches the
 * DOM, rolls the dice or keeps a save.
 *
 * The loop:  decision -> the player picks -> the engine applies it ->
 *            "what happened" beat with a Continue button -> next decision.
 * Steps with a single legal action are taken for the player; their results
 * still show as a beat. The Director (sw_director.js) decides, for each
 * decision, where the camera goes, what is lit and what the card asks.
 */
(function () {
  'use strict';

  var W = window, Map_ = W.SWMap, Career = W.SWCareer, Combat = W.SWCombat, Patrol = W.SWPatrol,
      Units = W.SWUnits, Guide = W.SWGuide, Goal = W.SWGoal, Data = W.SWCampaignData,
      Dice = W.SWDice, D = W.SWDirector, Teacher = W.SWTeacher;

  var STAGE_W = 1600, STAGE_H = 900, STRIP_H = 52, CARD_W = 430;
  var MAP_W = Map_.imageSize.w, MAP_H = Map_.imageSize.h;
  var SAVE_KEY = 'silentwar.v11.save2';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var IMG = '../../Source/images/';

  var G = {
    screen: 'title', s: null, dice: null, seed: 0, careerId: null, opts: {}, teacher: null,
    mode: null,            // 'decide' | 'beat' | 'end'
    shot: null, legal: [], beat: null, guard: 0, whyOpen: false, numbersOpen: false,
    cam: { k: 0.3, tx: 0, ty: 0 }, camGoal: null, looked: false, hilite: null
  };

  /* ---------------- tiny DOM helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) { n.style[s] = v[s]; });
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]); else n.setAttribute(k, attrs[k]);
    });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function show(id, on) { $(id).hidden = !on; }
  function tumble() { var b = new Uint8Array(1); W.crypto.getRandomValues(b); return b[0] % 10; }
  function tons(t) { return Math.round((t || 0) * 1000).toLocaleString('en-US') + ' t'; }

  /* ---------------- the stage: 1600 x 900, scaled as one unit ---------------- */
  function fitStage() {
    var k = Math.min(W.innerWidth / STAGE_W, W.innerHeight / STAGE_H);
    var st = $('stage');
    st.style.transform = 'translate(' + ((W.innerWidth - STAGE_W * k) / 2) + 'px,' + ((W.innerHeight - STAGE_H * k) / 2) + 'px) scale(' + k + ')';
    G.stageK = k;
  }

  /* ---------------- saves ---------------- */
  /* JSON keeps no shared references, and the engine relies on some (the boat is
   * s.sub, career.own, flag and a pack member at once). Save the graph with
   * {$ref: path} for every second sighting, and relink on load. */
  function packGraph(root) {
    var seen = new Map();
    function walk(o, path) {
      if (o === null || typeof o !== 'object') return o;
      if (seen.has(o)) return { $ref: seen.get(o) };
      seen.set(o, path);
      if (Array.isArray(o)) return o.map(function (v, i) { return walk(v, path.concat(i)); });
      var r = {};
      Object.keys(o).forEach(function (k) { r[k] = walk(o[k], path.concat(k)); });
      return r;
    }
    return walk(root, []);
  }
  function unpackGraph(x) {
    var refs = [];
    (function walk(o, parent, key) {
      if (!o || typeof o !== 'object') return;
      if (o.$ref && Array.isArray(o.$ref) && Object.keys(o).length === 1) { refs.push([parent, key, o.$ref]); return; }
      Object.keys(o).forEach(function (k) { walk(o[k], o, k); });
    })(x, null, null);
    refs.forEach(function (r) { var t = x; r[2].forEach(function (k) { t = t[k]; }); r[0][r[1]] = t; });
    return x;
  }

  function save() {
    if (!G.s) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, careerId: G.careerId, opts: G.opts, seed: G.seed,
        draws: G.dice.draws, state: packGraph(G.s), when: Date.now() }));
    } catch (e) { /* a full or blocked store only loses the save */ }
  }
  function loadSave() {
    try { var x = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!(x && x.v === 1 && x.state && !x.state.done)) return null; x.state = unpackGraph(x.state); return x; }
    catch (e) { return null; }
  }
  function dropSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

  /* ---------------- dates and words ---------------- */
  function dateText(d) { return d ? MONTHS[d.m] + ' ' + d.y + ', week ' + d.w : ''; }
  function boatShort() { return G.s ? G.s.sub.name.replace(/ \(.*\)/, '') : ''; }
  function careerDef() { return G.s && G.s.career && G.s.career.def; }

  /* ================= SCREENS: title and picker ================= */
  function showTitle() {
    G.screen = 'title';
    var t = $('title'); clear(t);
    var sv = loadSave();
    t.appendChild(el('div', { class: 'title-art' }, [el('img', { src: IMG + 'cover.jpg', alt: 'Silent War box cover' })]));
    t.appendChild(el('div', { class: 'title-copy' }, [
      el('h1', { text: 'SILENT WAR' }),
      el('p', { class: 'tag', text: 'You command one US submarine in the Pacific, 1941-1945. Find the convoys, sink the tonnage, bring the boat home.' }),
      el('div', { class: 'menu' }, [
        sv ? el('button', { class: 'btn primary big', id: 'btn-continue', onclick: function () { resume(sv); } },
          ['Continue: ' + sv.state.sub.name.replace(/ \(.*\)/, ''), el('small', { text: dateText(sv.state.career.date) })]) : null,
        el('button', { class: 'btn big' + (sv ? '' : ' primary'), id: 'btn-new', onclick: showPicker }, ['New command', el('small', { text: 'pick a boat and a captain' })]),
        el('button', { class: 'btn big', id: 'btn-how', onclick: showHow }, ['How it plays', el('small', { text: 'two minutes' })])
      ]),
      el('p', { class: 'credit', text: 'Silent War © Compass Games, designed by Brien J. Miller. A digital translation for private study only. Version ' + (W.SW_VERSION || '') + '.' })
    ]));
    show('title', true); show('picker', false);
  }

  function showHow() {
    modal([
      el('h2', { text: 'How it plays' }),
      el('ol', { class: 'how' }, [
        el('li', { html: '<b>The game takes you to each decision.</b> The map zooms to where it happens and a card on the right asks one question. Choices are on the map too: ringed areas, columns, ships.' }),
        el('li', { html: '<b>Then it shows what happened.</b> Every die is rolled for you and named with its table. Press <b>Continue</b> (or Enter) to go on.' }),
        el('li', { html: '<b>A week</b>: the war moves on, you move (or stay), you search, you fight what you find, the week ends. In port the boat is repaired and readied.' }),
        el('li', { html: '<b>A fight</b>: pick a column, reveal some counters, put TDC markers on the ships you want, share your attack points, fire. Then the escorts hunt you.' }),
        el('li', { html: '<b>The coach</b> marks one choice with ★ and says why. You do not have to follow it.' }),
        el('li', { html: '<b>Why?</b> on any card opens the rule behind it. <b>Log</b>, top right, has every roll of the career.' })
      ]),
      el('p', { text: 'Medals at the end of a career: Bronze for any ship sunk, Silver at 25,000 t, Gold at 40,000 t, and the boat must come home.' })
    ], [el('button', { class: 'btn primary', onclick: closeModal, text: 'Got it' })]);
  }

  function showPicker() {
    G.screen = 'picker';
    var p = $('picker'); clear(p);
    var careers = Data.careers;
    var pick = { id: careers[2] ? careers[2].id : careers[0].id, one: false };
    var detail = el('div', { class: 'pick-detail' });
    var grid = el('div', { class: 'pick-grid' });
    function draw() {
      clear(grid); clear(detail);
      careers.forEach(function (c) {
        grid.appendChild(el('button', { class: 'pick' + (c.id === pick.id ? ' on' : ''), 'data-career': c.id,
          onclick: function () { pick.id = c.id; draw(); } }, [
          el('img', { src: boatArt(c.boat), alt: '' }),
          el('b', { text: c.boat }), el('span', { text: MONTHS[c.start.m].slice(0, 3) + ' ' + c.start.y + (c.patrolOnly ? ' · one patrol' : '') })
        ]));
      });
      var c = careers.filter(function (x) { return x.id === pick.id; })[0];
      var one = c.patrolOnly || pick.one;
      detail.appendChild(el('h2', { text: c.label }));
      detail.appendChild(el('p', { class: 'who', text: c.skipper + ' · from ' + D.areaName(c.base) + ' · ' + MONTHS[c.start.m] + ' ' + c.start.y }));
      detail.appendChild(el('p', { text: c.story || '' }));
      if (c.record) detail.appendChild(el('p', { class: 'rec', text: 'The real ' + (c.patrol || 'patrol') + ': ' + c.record.ships + ' ships, ' + c.record.tons + ',000 t in ' + c.record.weeks + ' weeks. Beat it.' }));
      detail.appendChild(el('div', { class: 'len' }, [
        el('label', {}, [el('input', { type: 'radio', name: 'len', checked: !one, disabled: c.patrolOnly, onchange: function () { pick.one = false; draw(); } }), ' A career: five patrols, the war goes on around you']),
        el('label', {}, [el('input', { type: 'radio', name: 'len', checked: one, onchange: function () { pick.one = true; draw(); } }), ' One patrol only (shorter)'])
      ]));
      detail.appendChild(el('div', { class: 'row' }, [
        el('button', { class: 'btn', onclick: showTitle, text: 'Back' }),
        el('button', { class: 'btn primary big', id: 'btn-command', onclick: function () { start(c.id, { patrolGame: !!one }); } }, ['Take command'])
      ]));
    }
    p.appendChild(el('h1', { text: 'Choose your boat' }));
    p.appendChild(el('div', { class: 'pick-wrap' }, [grid, detail]));
    draw();
    show('title', false); show('picker', true);
  }

  function boatArt(name) {
    var u = Units.boat(name);
    return u ? Units.art(u) : IMG + 'gato.gif';
  }

  /* ================= starting and resuming ================= */
  function start(careerId, opts, seed) {
    G.careerId = careerId; G.opts = opts || {};
    G.seed = seed || (function () { var b = new Uint32Array(1); W.crypto.getRandomValues(b); return (b[0] % 900000) + 1000; })();
    G.dice = Dice.seeded(G.seed);
    G.s = Career.create(careerId, G.opts);
    G.patrolsSeen = 0;
    G.teacher = Teacher.create(W);
    enterGame();
    // The opening records (career begins, deployment) are the first beat.
    var recs = G.s.log.slice();
    G.seen = G.s.log.length;
    save();
    if (recs.length) showBeat('Your command', recs, null); else next();
  }
  function resume(sv) {
    G.careerId = sv.careerId; G.opts = sv.opts || {}; G.seed = sv.seed;
    G.dice = Dice.seeded(sv.seed);
    for (var i = 0; i < sv.draws; i++) G.dice.rollDie(10);
    G.s = sv.state; G.seen = G.s.log.length;
    G.patrolsSeen = (G.s.career.patrols || []).length;
    G.teacher = Teacher.create(W);
    enterGame();
    next();
  }
  function enterGame() {
    G.screen = 'game';
    show('title', false); show('picker', false); closeModal();
    var img = $('mapimg');
    if (!img.getAttribute('src')) img.src = Map_.image;
    frameIds([D.boatPlace(G.s)], { instant: true, min: 1400 });
  }

  /* ================= the loop ================= */
  function act(a, quiet) {
    var before = G.s.log.length, phase0 = G.s.phase;
    try {
      if (!Career.isLegal(G.s, a)) throw new Error('not a legal action: ' + JSON.stringify(a));
      Career.apply(G.s, a, G.dice);
    } catch (e) {
      console.error(e);
      return fail(e);
    }
    G.seen = G.s.log.length;
    save();
    var recs = G.s.log.slice(before);
    if (D.pauses(a, recs)) showBeat(beatTitle(a), recs, a, phase0);
    else next();
  }

  function next() {
    var s = G.s;
    if (s.done) return showEnd();
    var pats = s.career.patrols || [];
    if (pats.length > (G.patrolsSeen || 0)) { G.patrolsSeen = pats.length; return showPatrolReport(pats[pats.length - 1]); }
    var legal = Career.legalActions(s);
    if (!legal.length) return fail(new Error('No legal action in phase ' + s.phase));
    if (legal.length === 1 && G.guard < 400) { G.guard++; return act(legal[0], true); }
    G.guard = 0;
    G.legal = legal;
    var refusals = Career.refusals ? Career.refusals(s) : [];
    var teach = null;
    try { teach = G.teacher.choose(s, legal); } catch (e) { teach = null; }
    G.shot = D.shot(s, legal, refusals, teach);
    G.mode = 'decide';
    G.whyOpen = false;
    render();
    frameShot();
  }

  function beatTitle(a) {
    if (!a) return 'What happened';
    var t = {
      end_turn: 'The week ends', wait: 'A week in port', search: 'The search', bypass: 'Lying low', rtb: 'Heading for home',
      sail: 'Sailing for ' + D.areaName(a.area), move: 'Moving to ' + D.areaName(a.area), stay: 'On station',
      transit_on: 'Under way', rtb_to: 'Heading home', fire: 'Torpedoes away', withdraw: 'Breaking off',
      endure: 'Depth charges', done_tdc: 'The TDC markers', no_attack: 'No attack', reattack: 'Re-attack',
      reveal: 'Reveal', done_reveal: 'Reveal', quick: 'Quick resolution', enter_smz: 'Special Mission'
    }[a.type];
    return t || a.label || 'What happened';
  }

  function fail(e) {
    G.mode = 'error';
    var c = $('card'); clear(c);
    c.appendChild(el('div', { class: 'step' }, ['Something went wrong']));
    c.appendChild(el('h2', { text: 'The game hit an error.' }));
    c.appendChild(el('p', { class: 'err', text: String(e && e.message || e) }));
    c.appendChild(el('button', { class: 'btn', onclick: showTitle, text: 'Main menu' }));
  }

  /* ================= rendering ================= */
  function render() {
    renderStrip();
    renderScene();
    renderCard();
    renderTicker();
  }

  function renderStrip() {
    var s = G.s, st = $('strip'); clear(st);
    if (!s) return;
    var c = s.career, rate = Goal.rateCareer(s);
    var patrolN = (c.patrols || []).length + (c.atSea ? 0 : 0);
    var ph = G.mode === 'beat' && G.beat ? G.beat.phase : s.phase;
    var idx = Guide.careerWeekIndex(ph === 'base' ? '9.0' : ph);
    st.appendChild(el('div', { class: 'brand' }, [el('b', { text: 'SILENT WAR' })]));
    st.appendChild(el('div', { class: 'who' }, [
      el('img', { src: boatArt(c.boat), alt: '' }),
      el('div', {}, [el('b', { text: boatShort() }), el('span', { text: dateText(c.date) })])
    ]));
    var track = el('ol', { class: 'track' });
    Guide.careerWeek.forEach(function (w, i) {
      track.appendChild(el('li', { class: i === idx ? 'on' : (i < idx ? 'past' : '') , text: w.label }));
    });
    st.appendChild(track);
    st.appendChild(el('div', { class: 'score', title: rate.line }, [
      el('b', { text: tons(rate.tons) }),
      el('span', { text: (rate.level ? rate.level.label : 'no medal yet') + (rate.next ? ' · ' + rate.next.label + ' at ' + (rate.next.tons * 1000).toLocaleString('en-US') : '') })
    ]));
    st.appendChild(el('div', { class: 'patrol' }, [el('b', { text: 'Patrol ' + Math.max(1, patrolN + (c.atSea ? 1 : 0)) }),
      el('span', { text: c.atSea ? 'at sea' : 'in port' })]));
    st.appendChild(el('button', { class: 'tbtn', id: 'btn-log', onclick: openLog, text: 'Log' }));
    st.appendChild(el('button', { class: 'tbtn', id: 'btn-menu', onclick: openMenu, text: 'Menu' }));
  }

  function renderTicker() {
    var s = G.s, t = $('ticker'); clear(t);
    if (!s || !s.log.length || inCombat()) return;
    var r = s.log[s.log.length - 1];
    t.appendChild(el('span', { text: words(r.context) + ': ' + words(r.result) }));
  }

  function inCombat() {
    var s = G.s;
    if (G.mode === 'beat' && G.beat && G.beat.mapFirst) return false;
    return !!(s && /^14\./.test(s.phase) && s.units && s.units.length);
  }

  function renderScene() {
    var combat = inCombat();
    show('combat', combat);
    $('world').style.visibility = combat ? 'hidden' : '';
    $('marks').style.visibility = combat ? 'hidden' : '';
    $('chips').style.visibility = combat ? 'hidden' : '';
    if (combat) renderCombat(); else renderMarks();
  }

  /* ---------------- the map camera ---------------- */
  function viewRect() {
    var right = G.screen === 'game' && G.mode !== 'end' ? CARD_W + 30 : 0;
    return { x: 0, y: STRIP_H, w: STAGE_W - right, h: STAGE_H - STRIP_H };
  }
  function kMin() { return Math.max(STAGE_W / MAP_W, STAGE_H / MAP_H); }
  function clampCam(c) {
    var k = Math.max(kMin(), Math.min(1.0, c.k));
    var tx = Math.min(0, Math.max(STAGE_W - MAP_W * k, c.tx));
    var ty = Math.min(0, Math.max(STAGE_H - MAP_H * k, c.ty));
    return { k: k, tx: tx, ty: ty };
  }
  function camFor(box) {
    var R = viewRect();
    var k = Math.min(R.w / box.w, R.h / box.h);
    k = Math.max(kMin(), Math.min(0.95, k));
    var cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    return clampCam({ k: k, tx: R.x + R.w / 2 - cx * k, ty: R.y + R.h / 2 - cy * k });
  }
  function boxOf(points, minW) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    points.forEach(function (p) {
      if (!p) return;
      x0 = Math.min(x0, p.x - p.r); y0 = Math.min(y0, p.y - p.r);
      x1 = Math.max(x1, p.x + p.r); y1 = Math.max(y1, p.y + p.r);
    });
    if (x0 === Infinity) return { x: 0, y: 0, w: MAP_W, h: MAP_H };
    var pad = 80; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    var w = x1 - x0, h = y1 - y0, mw = minW || 900, mh = mw * 0.72;
    if (w < mw) { x0 -= (mw - w) / 2; w = mw; }
    if (h < mh) { y0 -= (mh - h) / 2; h = mh; }
    return { x: x0, y: y0, w: w, h: h };
  }
  function frameIds(ids, o) {
    o = o || {};
    var pts = ids.map(D.place);
    moveCam(camFor(boxOf(pts, o.min)), o.instant);
  }
  function frameShot() {
    if (inCombat() || !G.shot) return;
    var sh = G.shot, ids = sh.focus.length ? sh.focus : [D.boatPlace(G.s)];
    frameIds(ids, { min: sh.zoomClose ? 760 : 1000 });
  }
  function moveCam(goal, instant) {
    G.looked = false; show('recentre', false);
    var from = { k: G.cam.k, tx: G.cam.tx, ty: G.cam.ty }, t0 = performance.now(), dur = instant ? 0 : 650;
    G.camGoal = goal;
    function step(now) {
      if (G.camGoal !== goal) return;
      var u = dur ? Math.min(1, (now - t0) / dur) : 1, e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      G.cam = { k: from.k + (goal.k - from.k) * e, tx: from.tx + (goal.tx - from.tx) * e, ty: from.ty + (goal.ty - from.ty) * e };
      applyCam();
      if (u < 1) requestAnimationFrame(step);
    }
    if (instant) step(t0); else requestAnimationFrame(step);
  }
  function applyCam() {
    var c = G.cam;
    $('world').style.transform = 'translate(' + c.tx + 'px,' + c.ty + 'px) scale(' + c.k + ')';
    if (!inCombat()) renderMarks();
  }
  function toScreen(x, y) { return { x: x * G.cam.k + G.cam.tx, y: y * G.cam.k + G.cam.ty }; }

  /* Look around: drag to pan, wheel to zoom; "Back to the decision" returns. */
  function bindLook() {
    var drag = null, layer = $('marks');
    layer.addEventListener('mousedown', function (ev) {
      if (ev.target !== layer) return;
      drag = { x: ev.clientX, y: ev.clientY, tx: G.cam.tx, ty: G.cam.ty };
    });
    W.addEventListener('mousemove', function (ev) {
      if (!drag) return;
      var k = G.stageK || 1;
      G.camGoal = null;
      G.cam = clampCam({ k: G.cam.k, tx: drag.tx + (ev.clientX - drag.x) / k, ty: drag.ty + (ev.clientY - drag.y) / k });
      applyCam(); lookedAround();
    });
    W.addEventListener('mouseup', function () { drag = null; });
    layer.addEventListener('wheel', function (ev) {
      if (G.screen !== 'game' || inCombat()) return;
      ev.preventDefault();
      var k = G.stageK || 1, r = $('stage').getBoundingClientRect();
      var sx = (ev.clientX - r.left) / k, sy = (ev.clientY - r.top) / k;
      var f = ev.deltaY < 0 ? 1.15 : 1 / 1.15, nk = G.cam.k * f;
      var wx = (sx - G.cam.tx) / G.cam.k, wy = (sy - G.cam.ty) / G.cam.k;
      G.camGoal = null;
      G.cam = clampCam({ k: nk, tx: sx - wx * nk, ty: sy - wy * nk });
      applyCam(); lookedAround();
    }, { passive: false });
    $('recentre').addEventListener('click', function () { frameShot(); if (G.mode === 'beat') frameBeat(); });
  }
  function lookedAround() { if (!G.looked) { G.looked = true; show('recentre', true); } }

  /* ---------------- map marks: rings, chips, the boat ---------------- */
  function renderMarks() {
    var m = $('marks'), chips = $('chips');
    clear(m); clear(chips);
    if (!G.s || G.screen !== 'game') return;
    var k = G.cam.k, sh = G.mode === 'decide' ? G.shot : null;
    if (sh && sh.board) {
      if (sh.board.here) {
        var ph = D.place(sh.board.here.id);
        if (ph) { var sp = toScreen(ph.x, ph.y);
          m.appendChild(svg('circle', { cx: sp.x, cy: sp.y, r: ph.r * k, class: 'ring here' })); }
      }
      Object.keys(sh.board.areas).forEach(function (id) {
        var b = sh.board.areas[id], p = D.place(id);
        if (!p) return;
        var q = toScreen(p.x, p.y), sug = sh.teach && sh.teach.action === b.action;
        var ring = svg('circle', { cx: q.x, cy: q.y, r: Math.max(16, p.r * k), class: 'ring go' + (sug ? ' sug' : ''), 'data-area': id,
          onclick: function () { choose(b.action); } });
        ring.appendChild(svg('title', {})).textContent = b.action.label;
        m.appendChild(ring);
        chips.appendChild(el('button', { class: 'chip' + (sug ? ' sug' : ''), 'data-area': id,
          style: { left: q.x + 'px', top: (q.y + Math.max(16, p.r * k) + 4) + 'px' },
          onclick: function () { choose(b.action); } }, [(sug ? '★ ' : '') + D.areaName(id) + (b.chip ? ' · ' + b.chip : '')]));
      });
    }
    if (G.hilite) {
      var h = G.hilite, c = Map_.aacCellCentre(h.area, h.row, h.die);
      if (c) {
        var s2 = toScreen(c.x, c.y), cw = Map_.aacCell.w * k, chh = Map_.aacCell.h * k;
        m.appendChild(svg('rect', { x: s2.x - cw / 2 - 3, y: s2.y - chh / 2 - 3, width: cw + 6, height: chh + 6, class: 'cell' }));
        // the whole War Period row, faintly
        var r0 = Map_.aacCellCentre(h.area, h.row, 0), r9 = Map_.aacCellCentre(h.area, h.row, 9);
        var a = toScreen(r0.x, r0.y), b9 = toScreen(r9.x, r9.y);
        m.appendChild(svg('rect', { x: a.x - cw / 2, y: a.y - chh / 2, width: b9.x - a.x + cw, height: chh, class: 'row' }));
        var res = G.beat && G.beat.recs.filter(function (r) { return /Area Activity/.test(r.table); })[0];
        chips.appendChild(el('div', { class: 'rollchip', style: { left: (s2.x) + 'px', top: (s2.y + chh / 2 + 10) + 'px' } },
          [el('b', { text: String(h.die) }), (res ? words(res.result) : '')]));
      }
    }
    if (G.panelHi && G.mode === 'beat') {
      var rr = G.panelHi.rect, a1 = toScreen(rr[0] * MAP_W, rr[1] * MAP_H), a2 = toScreen(rr[2] * MAP_W, rr[3] * MAP_H);
      m.appendChild(svg('rect', { x: a1.x - 4, y: a1.y - 4, width: a2.x - a1.x + 8, height: a2.y - a1.y + 8, class: 'cell' }));
    }
    // the boat
    var sailing = G.mode === 'decide' && G.s.phase === 'base' && sh && Object.keys(sh.board.areas).length;
    var bp = sailing ? D.place(G.s.career.base) : D.boatPoint(G.s);
    if (bp) {
      var q2 = toScreen(bp.x, bp.y), sz = Math.max(46, Math.min(84, 150 * k));
      var bu = Units.boat(G.s.career.boat), art = bu ? (G.s.sub.side === 'transit' || !G.s.career.atSea ? Units.transitArt(bu) : Units.art(bu)) : IMG + 'gato.gif';
      chips.appendChild(el('div', { class: 'boat', style: { left: (q2.x - sz / 2) + 'px', top: (q2.y - sz / 2 - (bp.onDisplay ? 0 : bp.r * k * 0.78)) + 'px', width: sz + 'px', height: sz + 'px' } },
        [el('img', { src: art, alt: boatShort(), onerror: function () { this.src = Units.art(bu); } })]));
    }
  }

  /* ---------------- the combat board ---------------- */
  function renderCombat() {
    var s = G.s, box = $('combat'); clear(box);
    var sh = G.mode === 'decide' ? G.shot : null;
    var reach = s.sub.column ? Combat.eligibleColumns(s) : Combat.COLUMNS;
    var lanes = el('div', { class: 'lanes' });
    Combat.COLUMNS.forEach(function (col) {
      var colAct = sh && sh.board.columns[col];
      var lane = el('div', { class: 'lane' + (reach.indexOf(col) > -1 ? '' : ' far') + (colAct ? ' pickable' : '') + (s.sub.column === col ? ' mine' : ''),
        'data-col': col, onclick: colAct ? function () { choose(colAct); } : null });
      lane.appendChild(el('div', { class: 'lane-head', text: 'Column ' + col }));
      var stack = el('div', { class: 'stack' });
      s.units.filter(function (u) { return u.column === col && !u.returned; }).forEach(function (u) { stack.appendChild(counter(u, sh)); });
      lane.appendChild(stack);
      var boats = (s.pc && s.pc.order ? s.pc.order : [s.sub]).filter(function (m) { return m.column === col && !m.sunk; });
      if (boats.length) {
        var row = el('div', { class: 'subrow' });
        boats.forEach(function (m) { row.appendChild(subToken(m)); });
        lane.appendChild(row);
      } else if (colAct) lane.appendChild(el('div', { class: 'lane-cta', text: 'Attack from ' + col }));
      lanes.appendChild(lane);
    });
    box.appendChild(lanes);
  }
  function counter(u, sh) {
    var s = G.s, pc = Combat.piece(u), acts = sh && sh.board.units[u.uid];
    var al = (s.allocations || []).filter(function (a) { return a.unit === u.uid; })[0];
    var cls = 'ctr' + (u.revealed ? ' up' : ' down') + (u.sunk ? ' sunk' : '') + (u.damaged ? ' dmg' : '') + (acts ? ' live' : '') + (al ? ' aimed' : '');
    var n = el('div', { class: cls, 'data-uid': u.uid, title: D.shipName(u),
      onclick: acts ? function () { choose(acts[0]); } : null });
    if (u.revealed && pc && pc.art) n.appendChild(el('img', { src: pc.art, alt: D.shipName(u) }));
    else n.appendChild(el('div', { class: 'back' }, [el('span', { text: '?' }), el('small', { text: 'cup ' + (u.cup || '') })]));
    if (u.revealed && pc) n.appendChild(el('div', { class: 'cap', text: capOf(pc) }));
    if (u.tdc !== null && u.tdc !== undefined) {
      n.appendChild(el('img', { class: 'tdc', alt: 'TDC', src: u.tdcRevealed ? tdcArt(u.tdc) : IMG + 'tdc_front.png' }));
    }
    if (u.sunk) n.appendChild(el('div', { class: 'stamp', text: 'SUNK' }));
    else if (u.damaged) n.appendChild(el('div', { class: 'stamp dmg', text: 'DAMAGED' }));
    if (al) n.appendChild(el('div', { class: 'pts', text: al.points + ' pt' }));
    if (acts && !al) n.appendChild(el('div', { class: 'hint', text: hintFor(acts[0]) }));
    return n;
  }
  function capOf(pc) {
    if (pc.type === 'AIR') return 'aircraft';
    var t = D.typeLabel(pc.type);
    return t + (typeof pc.tonnage === 'number' ? ' ' + pc.tonnage + 'k t' : '') + (pc.asw ? ' · ASW ' + pc.asw : '');
  }
  function hintFor(a) { return { reveal: 'reveal', tdc: 'aim here', target: 'target' }[a.type] || ''; }
  function tdcArt(v) { var k = (v > 0 ? '+' : v === 0 ? '+' : '') + v; return IMG + 'tdc_' + k + '.gif'; }
  function subToken(m) {
    var s = G.s, mine = m === s.sub;
    var bu = Units.boat(m.name) || Units.boat(s.career.boat);
    var t = el('div', { class: 'subtok' + (mine ? '' : ' mate') }, [el('img', { src: bu ? Units.art(bu) : IMG + 'gato.gif', alt: m.name }),
      el('b', { text: mine ? boatShort() : m.name.replace(/ \(.*\)/, '') })]);
    if (m.damaged) t.appendChild(el('img', { class: 'mk', src: IMG + 'damaged.gif', alt: 'damaged' }));
    if (m.spotted) t.appendChild(el('img', { class: 'mk', src: IMG + 'spotted.gif', alt: 'spotted' }));
    return t;
  }

  /* The boat's condition, in a line of tags on every decision card. */
  function condition() {
    var s = G.s, sub = s.sub, tags = [];
    tags.push('Attack ' + sub.attack + ' · Defense ' + sub.defense + ' · Tactical ' + sub.tactical);
    if (sub.damaged) tags.push('Damaged');
    if (sub.spotted) tags.push('Spotted: escorts alert');
    if (sub.rtb) tags.push('Must head home (RTB)');
    if (s.ultra && s.career.atSea) tags.push('ULTRA here');
    return el('div', { class: 'cond' }, tags.map(function (t, i) { return el('span', { class: i ? 'warn' : '', text: t }); }));
  }

  /* ================= the card ================= */
  function renderCard() {
    var c = $('card'); clear(c);
    if (G.mode === 'decide') decisionCard(c);
    else if (G.mode === 'beat') beatCard(c);
  }

  function decisionCard(c) {
    var sh = G.shot, s = G.s;
    c.className = 'decide';
    c.appendChild(el('div', { class: 'step' }, [sh.step[0], el('span', { text: '[' + sh.step[1] + ']' })]));
    c.appendChild(el('h2', { text: sh.title }));
    if (s.career.atSea) c.appendChild(condition());
    if (sh.text) c.appendChild(el('p', { class: 'lead', text: sh.text }));
    if (sh.attack) c.appendChild(attackPanel());
    var list = el('div', { class: 'choices' });
    sh.choices.forEach(function (ch, i) {
      list.appendChild(el('button', { class: 'choice' + (ch.primary ? ' primary' : '') + (ch.suggested ? ' sug' : ''), 'data-i': i,
        'data-type': ch.action.type, onclick: function () { choose(ch.action); } }, [
        el('b', { text: (ch.suggested ? '★ ' : '') + ch.label }), ch.sub ? el('small', { text: ch.sub }) : null
      ]));
    });
    c.appendChild(list);
    if (sh.more) c.appendChild(el('p', { class: 'more', text: sh.more }));
    sh.refused.forEach(function (r) { c.appendChild(el('p', { class: 'refused', text: '✕ ' + r.why })); });
    if (sh.teach && sh.teach.why) c.appendChild(el('p', { class: 'coach' }, [el('b', { text: 'Coach ★ ' }), sh.teach.why]));
    var why = el('details', { class: 'why' }, [el('summary', { text: 'Why? The rule' }), el('p', { text: sh.why || 'See rule ' + sh.step[1] + '.' })]);
    c.appendChild(why);
  }

  function attackPanel() {
    var s = G.s, box = el('div', { class: 'attack' });
    var spare = s.sub.attack - Patrol.allocatedPoints(s);
    box.appendChild(el('div', { class: 'spare' }, [el('b', { text: spare }), ' of ' + s.sub.attack + ' attack points left']));
    (s.allocations || []).forEach(function (al) {
      var u = Combat.unit(s, al.unit), pv = Combat.attackPreview(s, al);
      var plus = findAct('points', al.unit, 1), minus = findAct('points', al.unit, -1), drop = findAct('untarget', al.unit);
      box.appendChild(el('div', { class: 'alloc', 'data-uid': al.unit }, [
        el('div', { class: 'nm' }, [el('b', { text: D.shipName(u) }),
          el('small', { text: pv.need < 0 ? 'cannot hit: needs ' + (-pv.need) + ' more point' + (pv.need === -1 ? '' : 's')
                             : 'hit ' + D.pct(pv.hit) + (pv.art ? ' · sink ' + D.pct(pv.sinkChance) : ' · tonnage unknown') })]),
        el('div', { class: 'bar' }, [el('i', { style: { width: Math.round((pv.art ? pv.sinkChance : pv.hit) * 100) + '%' } })]),
        el('div', { class: 'pm' }, [
          el('button', { class: 'pmb', disabled: !minus, onclick: minus ? function () { choose(minus); } : null, text: '−' }),
          el('b', { text: al.points }),
          el('button', { class: 'pmb', disabled: !plus, onclick: plus ? function () { choose(plus); } : null, text: '+' }),
          el('button', { class: 'pmb all', disabled: !plus, title: 'Put every spare point on this ship', onclick: plus ? function () { allIn(al.unit); } : null, text: 'all' }),
          el('button', { class: 'pmb x', disabled: !drop, title: 'Drop this target', onclick: drop ? function () { choose(drop); } : null, text: '✕' })
        ])
      ]));
    });
    if (!(s.allocations || []).length) box.appendChild(el('p', { class: 'more', text: 'No target yet: click a ship with a TDC marker.' }));
    else {
      var ca = Combat.counterattackPreview(s, false).odds;
      box.appendChild(el('p', { class: 'risk', text: 'Then the escorts: sunk ' + D.pct(ca.sunk) + ', damaged ' + D.pct((ca.damaged || 0) + (ca.damaged_rtb || 0)) + ', spotted ' + D.pct(ca.spotted || 0) + '.' }));
    }
    return box;
  }
  /* "all": the + button pressed until no more is legal; each press is still
   * one engine action, checked like any other. */
  function allIn(uid) {
    for (var n = 0; n < 20; n++) {
      var p = Career.legalActions(G.s).filter(function (a) { return a.type === 'points' && a.unit === uid && a.delta === 1; })[0];
      if (!p) break;
      G.mode = 'busy';
      try { if (!Career.isLegal(G.s, p)) break; } catch (e) { break; }
      act(p);
      if (G.mode !== 'decide') break;
    }
    if (G.mode === 'busy') next();
  }
  function findAct(type, unit, delta) {
    return G.legal.filter(function (a) { return a.type === type && a.unit === unit && (delta === undefined || a.delta === delta); })[0] || null;
  }

  function choose(a) {
    if (G.mode !== 'decide') return;
    act(a);
  }

  /* ---------------- beats: what happened, then Continue ---------------- */
  function showBeat(title, recs, action, phase0) {
    G.mode = 'beat';
    G.beat = { title: title, recs: recs, action: action, phase: phase0 || G.s.phase,
               mapFirst: !!(action && (action.type === 'search' || action.type === 'quick')) };
    var ac = recs.filter(function (r) { return /Area Activity/.test(r.table) && r.die !== null; })[0];
    G.hilite = ac ? { area: (/— (\w+)/.exec(ac.context) || [])[1] || G.s.area, row: ['W1', 'W2', 'W3', 'W4'].indexOf(G.s.warPeriod), die: ac.die } : null;
    if (G.hilite && G.hilite.row < 0) G.hilite = null;
    G.panelHi = null;
    for (var i = 0; i < recs.length && !G.hilite; i++) {
      var pid = recs[i].die !== null && lookup(PANEL_OF, recs[i].table);
      var pn = pid && Map_.panels.filter(function (x) { return x.id === pid; })[0];
      if (pn && pn.rect) { G.panelHi = pn; break; }
    }
    render();
    frameBeat();
  }
  function frameBeat() {
    if (inCombat()) return;
    if (G.hilite) { frameIds([G.hilite.area], { min: 460 }); return; }
    if (G.panelHi) {
      var pr = G.panelHi.rect, px = { x: pr[0] * MAP_W, y: pr[1] * MAP_H, w: (pr[2] - pr[0]) * MAP_W, h: (pr[3] - pr[1]) * MAP_H };
      moveCam(camFor({ x: px.x - px.w * 0.5, y: px.y - px.h * 0.5, w: px.w * 2, h: px.h * 2 })); return;
    }
    var c = G.s.career, box = !c.atSea && D.displayBox(c.base);
    if (box) { moveCam(camFor({ x: box.x - 260, y: box.y - 120, w: box.w + 520, h: box.h + 240 })); return; }
    frameIds([D.boatPlace(G.s)], { min: 1100 });
  }

  function important(r) {
    return /sunk|Sunk|SUNK|damaged|Damage|Contact|Large|Convoy|TF|lost|Lost|relieved|ends|Event/.test(r.result + ' ' + r.context) && !/no |No Event|none/.test(r.result);
  }

  function beatCard(c) {
    var b = G.beat;
    c.className = 'beat';
    c.appendChild(el('div', { class: 'step' }, [D.stepOf(b.phase)[0], el('span', { text: 'what happened' })]));
    c.appendChild(el('h2', { text: b.title }));
    var list = el('ol', { class: 'recs' });
    var shown = b.recs.filter(function (r) { return !/^Fleet \(design\)/.test(r.table) || true; });
    var MAX = 9;
    shown.slice(0, MAX).forEach(function (r, i) { list.appendChild(recRow(r, i)); });
    c.appendChild(list);
    if (shown.length > MAX) {
      var rest = el('details', { class: 'rest' }, [el('summary', { text: (shown.length - MAX) + ' more' })]);
      var l2 = el('ol', { class: 'recs' });
      shown.slice(MAX).forEach(function (r, i) { l2.appendChild(recRow(r, i + MAX)); });
      rest.appendChild(l2); c.appendChild(rest);
    }
    var nb = el('button', { class: 'btn primary big', id: 'btn-continue-beat', onclick: cont }, ['Continue ', el('small', { text: '(Enter)' })]);
    c.appendChild(nb);
    setTimeout(function () { try { nb.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 30);
  }
  /* The printed chart a record was read from (a scan from the rulebook), and
   * the panel printed on the map, where there is one. */
  var CHART_OF = [[/Attack Results|To-hit|Counterattack|Transit Event|Contact Table|Engagement|Endurance|Combat Event/, 'combat_tables'],
                  [/War Period|Torpedo Improvement|War Event/, 'charts_tables'], [/ULTRA/, 'ultra'], [/Quick/, 'quick_resolution']];
  var PANEL_OF = [[/Endurance/, 'endurance_table'], [/Transit Event/, 'transit_event'], [/Submarine Damage/, 'damage_table']];
  function lookup(list, table) { for (var i = 0; i < list.length; i++) if (list[i][0].test(table)) return list[i][1]; return null; }
  function showChart(id, table) {
    var ch = W.SWCharts && W.SWCharts.get(id);
    if (!ch) return;
    modal([el('h2', { text: table }), el('p', { class: 'more', text: 'From the rulebook: ' + ch.name + ' [' + ch.ruleRef + ']' }),
           el('img', { class: 'chartimg', src: ch.file, alt: ch.name })],
          [el('button', { class: 'btn primary', onclick: closeModal, text: 'Close' })], 'chart');
  }

  /* The engine names areas by id in a few records: show their names. */
  function words(t) {
    return String(t === null || t === undefined ? '' : t).replace(/\b[a-z][a-z0-9_]+\b/g, function (w) {
      return Map_.byId(w) || (Data.forwardBases && Data.forwardBases[w]) ? D.areaName(w) : w;
    });
  }

  function recRow(r, i) {
    var die = r.die !== null && r.die !== undefined;
    var row = el('li', { class: important(r) ? 'imp' : '' });
    var chip = el('span', { class: 'die' + (die ? '' : ' none'), text: die ? String(r.die) : '·' });
    row.appendChild(chip);
    var body = el('div', { class: 'rb' }, [
      el('span', { class: 'ctx', text: words(r.context) }),
      el('span', { class: 'res', text: words(r.result) }),
      el('span', { class: 'tbl', text: r.table + (die && r.modifiedDie !== r.die ? ' · modified ' + r.modifiedDie : '') + (r.target !== null && r.target !== undefined && die ? ' · target ' + r.target : '') })
    ]);
    row.appendChild(body);
    var ch = die && lookup(CHART_OF, r.table);
    if (ch) row.appendChild(el('button', { class: 'tablebtn', title: 'See the printed table', onclick: function () { showChart(ch, r.table); }, text: 'table' }));
    if (die) rollChip(chip, r.die, i * 140);
    return row;
  }
  function rollChip(node, final, delay) {
    node.classList.add('rolling');
    var t0 = null;
    function tick(now) {
      if (t0 === null) t0 = now;
      var el_ = now - t0;
      if (el_ < delay) { requestAnimationFrame(tick); return; }
      if (el_ < delay + 420) { node.textContent = String(tumble()); requestAnimationFrame(tick); return; }
      node.textContent = String(final); node.classList.remove('rolling');
    }
    requestAnimationFrame(tick);
  }

  function cont() {
    if (G.mode !== 'beat') return;
    G.hilite = null; G.panelHi = null;
    G.mode = 'busy';
    next();
  }

  /* ================= between patrols ================= */
  function showPatrolReport(p) {
    G.mode = 'report';
    render();
    var def = careerDef(), v = Career.patrolVerdict ? Career.patrolVerdict(def, p) : null;
    var left = (Data.careerPatrols || 5) - (G.s.career.patrols || []).length;
    modal([
      el('div', { class: 'step' }, ['Patrol report']),
      el('h2', { text: 'Patrol ' + p.n + ': ' + (p.outcome === 'returned' ? 'home at ' + D.areaName(p.to) : p.outcome) }),
      el('div', { class: 'pr' }, [
        el('div', {}, [el('b', { text: String(p.weeks) }), 'weeks']),
        el('div', {}, [el('b', { text: String(p.ships) }), 'ships sunk']),
        el('div', {}, [el('b', { text: tons(p.tons) }), 'tonnage']),
        el('div', {}, [el('b', { text: tons(Goal.rateCareer(G.s).tons) }), 'career so far'])
      ]),
      v && def.record ? el('p', { text: 'Against the real ' + (def.patrol || 'patrol') + ' (' + def.record.ships + ' ships, ' + def.record.tons + ',000 t): ' + v.label + '.' }) : null,
      el('p', { class: 'more', text: G.opts.patrolGame ? '' : (left > 0 ? left + ' more patrol' + (left === 1 ? '' : 's') + ' in this career. The boat goes to the Base Display for repair and readying.' : '') })
    ], [el('button', { class: 'btn primary', id: 'btn-report-continue', onclick: function () { closeModal(); G.mode = 'busy'; next(); }, text: 'Continue' })], 'report');
  }

  /* ================= the end of a career ================= */
  function showEnd() {
    G.mode = 'end';
    dropSave();
    render();
    var s = G.s, c = s.career, rate = Goal.rateCareer(s), def = c.def;
    var medal = rate.final === 'failed' ? 'LOST' : rate.level ? rate.level.label.toUpperCase() : 'NO MEDAL';
    var rows = (c.patrols || []).map(function (p) {
      return el('tr', {}, [el('td', { text: '#' + p.n }), el('td', { text: dateText(p.depart) }),
        el('td', { text: D.areaName(p.from) + ' → ' + (p.to ? D.areaName(p.to) : '—') }),
        el('td', { text: p.weeks + ' wk' }), el('td', { text: p.ships + ' ships' }), el('td', { text: tons(p.tons) }), el('td', { text: p.outcome || '' })]);
    });
    var best = (c.patrols || []).slice().sort(function (a, b) { return b.tons - a.tons; })[0];
    var v = best && Career.patrolVerdict ? Career.patrolVerdict(def, best) : null;
    var last = s.log.filter(function (r) { return /32\.1|career|Career/.test(r.table); }).pop();
    modal([
      el('div', { class: 'medal ' + (rate.final || 'none') }, [el('b', { text: medal }), el('span', { text: rate.line })]),
      last ? el('p', { class: 'endwhy', text: last.result }) : null,
      el('h3', { text: boatShort() + ' · ' + def.skipper }),
      el('table', { class: 'patrols' }, [el('tbody', {}, rows)]),
      v && def.record ? el('p', { text: 'Your best patrol against the real ' + (def.patrol || 'one') + ' (' + def.record.ships + ' ships, ' + def.record.tons + ',000 t): ' + v.label + '.' }) : null
    ], [
      el('button', { class: 'btn', onclick: function () { closeModal(); openLog(); }, text: 'Read the log' }),
      el('button', { class: 'btn', onclick: function () { closeModal(); showTitle(); }, text: 'Main menu' }),
      el('button', { class: 'btn primary', id: 'btn-again', onclick: function () { closeModal(); showPicker(); }, text: 'New command' })
    ], 'end');
  }

  /* ================= drawers and modals ================= */
  function openLog() {
    var d = $('drawer'); clear(d);
    d.appendChild(el('div', { class: 'dh' }, [el('h2', { text: 'Log' }), el('button', { class: 'tbtn', onclick: closeDrawer, text: 'Close' })]));
    var list = el('ol', { class: 'log' });
    var lastDate = null;
    G.s.log.slice().reverse().forEach(function (r) {
      if (r.date && r.date !== lastDate) { list.appendChild(el('li', { class: 'dt', text: r.date })); lastDate = r.date; }
      list.appendChild(el('li', {}, [
        r.die !== null && r.die !== undefined ? el('span', { class: 'die sm', text: String(r.die) }) : el('span', { class: 'die sm none', text: '·' }),
        el('div', {}, [el('b', { text: words(r.context) }), ' ', el('span', { text: words(r.result) }), el('small', { text: ' ' + r.table })])
      ]));
    });
    d.appendChild(list);
    show('drawer', true);
  }
  function closeDrawer() { show('drawer', false); }

  function openMenu() {
    modal([
      el('h2', { text: 'Menu' }),
      el('p', { text: 'Your career is saved after every decision. Seed ' + G.seed + '.' })
    ], [
      el('button', { class: 'btn', onclick: function () { closeModal(); showHow(); }, text: 'How it plays' }),
      el('button', { class: 'btn', onclick: function () { closeModal(); showTitle(); }, text: 'Main menu' }),
      el('button', { class: 'btn primary', onclick: closeModal, text: 'Back to the game' })
    ]);
  }

  function modal(body, buttons, cls) {
    var m = $('modal'); clear(m);
    var box = el('div', { class: 'mbox ' + (cls || '') }, body.concat([el('div', { class: 'row' }, buttons || [])]));
    m.appendChild(box);
    show('modal', true);
  }
  function closeModal() { show('modal', false); }

  /* ================= keys ================= */
  W.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      closeDrawer();
      if (G.mode === 'report') { closeModal(); G.mode = 'busy'; next(); }
      else if (G.mode !== 'end') closeModal();
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && G.mode === 'beat' && $('modal').hidden) { ev.preventDefault(); cont(); }
    else if (ev.key === 'Enter' && G.mode === 'report') { ev.preventDefault(); closeModal(); G.mode = 'busy'; next(); }
  });

  /* ================= start ================= */
  W.addEventListener('resize', fitStage);
  fitStage();
  bindLook();
  var q = new URLSearchParams(W.location.search);
  if (q.get('career')) start(q.get('career'), { patrolGame: q.get('one') === '1' }, Number(q.get('seed')) || 0);
  else showTitle();

  /* Test hook: read-only views, plus the same buttons a player has. */
  W.__sw = {
    state: function () { return G.s; }, mode: function () { return G.mode; }, shot: function () { return G.shot; },
    legal: function () { return G.legal; }, choose: function (a) { choose(a); }, cont: cont,
    start: start, seed: function () { return G.seed; },
    debug: function () { return { hilite: G.hilite, panel: G.panelHi && G.panelHi.id, cam: G.cam, beat: G.beat && G.beat.title, mapFirst: G.beat && G.beat.mapFirst }; }
  };
}());
