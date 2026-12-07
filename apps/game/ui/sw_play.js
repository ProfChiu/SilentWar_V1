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
      Dice = W.SWDice, D = W.SWDirector, Teacher = W.SWTeacher, Book = W.SWGuidebook, Tokens = W.SWTokens;

  var STAGE_W = 1600, STAGE_H = 900, STRIP_H = 52, CARD_W = 760;
  var MAP_W = Map_.imageSize.w, MAP_H = Map_.imageSize.h;
  var SAVE_KEY = 'silentwar.v11.save2', PREFS_KEY = 'silentwar.v11.prefs';
  var SIZES = [0.9, 1, 1.1, 1.25], SIZE_NAMES = ['Small', 'Normal', 'Large', 'Larger'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var IMG = 'assets/img/';
  var Story = W.SWStory, GUIDE_ART = 'assets/guide/';
  var GUIDE_NAME = 'Chief Johanson';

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

  /* ---------------- player settings: text size, where the panels sit ---------------- */
  var PREFS = (function () {
    try { var x = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'); if (x && typeof x === 'object') return x; } catch (e) { /* ignore */ }
    return {};
  }());
  /* 1.4 resized the type: a size saved for the old, smaller type starts again at Normal, once. */
  if (PREFS.sizes !== 2 || SIZES.indexOf(PREFS.ts) < 0) { PREFS.ts = 1; PREFS.sizes = 2; savePrefs(); }
  PREFS.pos = PREFS.pos || {};
  function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(PREFS)); } catch (e) { /* ignore */ } }
  /* One number scales every panel of text (CSS zoom on the panels, never the
   * stage). Wide things that must stay on the 1600 x 900 stage (the top bar,
   * the picker, the title) grow less. */
  function applyTextSize() {
    var st = $('stage'), ts = PREFS.ts;
    st.style.setProperty('--ts', ts);
    st.style.setProperty('--tsS', Math.min(ts, 1.2));
    st.style.setProperty('--tsP', Math.min(ts, 1.25));
    Array.prototype.forEach.call(document.querySelectorAll('.tsize button'), function (b) { b.classList.toggle('on', Number(b.getAttribute('data-ts')) === ts); });
  }
  function setTextSize(ts) { PREFS.ts = ts; savePrefs(); applyTextSize(); }
  function cycleTextSize() { setTextSize(SIZES[(SIZES.indexOf(PREFS.ts) + 1) % SIZES.length]); }
  function sizeControl() {
    return el('div', { class: 'tsize' }, [el('span', { text: 'Text size' })].concat(SIZES.map(function (z, i) {
      return el('button', { class: 'tsb' + (z === PREFS.ts ? ' on' : ''), 'data-ts': z, title: SIZE_NAMES[i], style: { fontSize: Math.round(14 * z) + 'px' },
        onclick: function () { setTextSize(z); }, text: 'A' });
    })));
  }

  /* Drag a card or a window by its top bar (the grip, step line or heading),
   * so the map under it can be read. Offsets are in the panel's own (zoomed)
   * pixels; double-click the grip to put it back. */
  function placePanel(n, off) {
    if (!n) return;
    n.style.transform = off && (off[0] || off[1]) ? 'translate(' + off[0] + 'px,' + off[1] + 'px)' : '';
  }
  function grip(onReset) {
    return el('div', { class: 'grip', title: 'Drag to move. Double-click to put it back.', ondblclick: onReset }, [el('i'), el('span', { text: 'drag to move' })]);
  }
  function makeDraggable(n, get, set, done) {
    n.addEventListener('mousedown', function (ev) {
      if (ev.button !== 0 || !ev.target.closest || !ev.target.closest('.grip, .step, h2')) return;
      if (ev.target.closest('button, a, input, summary')) return;
      ev.preventDefault();
      var z = (G.stageK || 1) * PREFS.ts, o = (get() || [0, 0]).slice(), x0 = ev.clientX, y0 = ev.clientY;
      var r0 = n.getBoundingClientRect(), sr = $('stage').getBoundingClientRect();
      n.classList.add('dragging');
      function mv(e) {
        var dx = e.clientX - x0, dy = e.clientY - y0;
        // keep at least 90 screen px of the panel on the stage
        dx = Math.max(sr.left + 90 - r0.right, Math.min(sr.right - 90 - r0.left, dx));
        dy = Math.max(sr.top - r0.top, Math.min(sr.bottom - 60 - r0.top, dy));
        var p = [Math.round(o[0] + dx / z), Math.round(o[1] + dy / z)];
        set(p); placePanel(n, p);
      }
      function up() { W.removeEventListener('mousemove', mv); W.removeEventListener('mouseup', up); n.classList.remove('dragging'); if (done) done(); }
      W.addEventListener('mousemove', mv); W.addEventListener('mouseup', up);
    });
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
  /* The front page, laid out as AMBUSH! V3's: the Chief over the box cover, then the title, who made the
   * board game, the terms, how this was made, and the buttons. */
  function showTitle() {
    G.screen = 'title';
    var t = $('title'); clear(t);
    var sv = loadSave();
    function panel(cls, head, lines) {
      return el('section', { class: 'tpanel ' + cls }, [el('h3', { text: head })].concat(lines));
    }
    function tbtn(id, cls, label, sub, go) {
      return el('button', { class: 'tmenu ' + cls, id: id, onclick: go }, [el('b', { text: label }), el('small', { text: sub })]);
    }
    t.appendChild(el('div', { class: 'title-art' }, [
      el('img', { class: 'cover', src: IMG + 'cover.jpg', alt: 'Silent War box cover' }),
      el('img', { class: 'chiefsalute', src: GUIDE_ART + 'ceremony-salute.png', alt: GUIDE_NAME + ' salutes' })
    ]));
    t.appendChild(el('div', { class: 'title-copy' }, [
      el('p', { class: 'kicker', text: 'A digital study edition · Version 1' }),
      el('h1', { text: 'SILENT WAR' }),
      el('p', { class: 'tag', text: 'Solitaire submarine warfare · The Pacific, 1941-1945' }),
      panel('orig', 'The original board game', [
        el('p', { text: 'Solitaire board wargame. Designed by Brien J. Miller, developed by Stephen Jackson. Published by Compass Games, LLC: first edition 2005, rulebook 1.1 © 2012.' }),
        el('p', { class: 'fine', text: 'Game design, map, counters, charts, rules text and box art: all Compass Games. Follows their printed rulebook 1.1; results cite the book’s section. The rulebook is the authority.' })
      ]),
      panel('private', 'For private use only', [
        el('p', { text: 'Unofficial, non-commercial translation for study and teaching. Not affiliated with, licensed or endorsed by Compass Games, LLC. Not for sale, publication or distribution.' })
      ]),
      panel('vibe', 'Made with vibe coding', [el('p', { text: 'Tools: Photoshop / Visual Studio / Claude AI.' })]),
      el('div', { class: 'tmenus' }, [
        sv ? tbtn('btn-continue', 'primary', '▶ Continue', sv.state.sub.name.replace(/ \(.*\)/, '') + ' · ' + dateText(sv.state.career.date), function () { resume(sv); }) : null,
        tbtn('btn-new', sv ? '' : 'primary', sv ? 'New command' : '▶ Play', 'Pick a boat and a captain', showPicker),
        tbtn('btn-how', '', 'How to play', 'Six short pages', function () { showHow(0); }),
        tbtn('btn-settings', '', 'Settings', 'Text size and motion', showSettings)
      ]),
      el('p', { class: 'ver', text: 'Version ' + (W.SW_VERSION || '') + (W.SW_DATE ? ' · ' + W.SW_DATE : '') })
    ]));
    show('title', true); show('picker', false);
  }
  function showSettings() {
    modal([el('h2', { text: 'Settings' }), sizeControl(), motionControl()],
      [el('button', { class: 'btn primary', onclick: closeModal, text: 'Close' })], 'report');
  }

  /* How to play: six pages from the guidebook, tabs across the top. */
  function showHow(at) {
    var pages = Book.how, i = Math.max(0, Math.min(pages.length - 1, at || 0)), pg = pages[i];
    var tabs = el('div', { class: 'howtabs' }, pages.map(function (p, j) {
      return el('button', { class: 'howtab' + (j === i ? ' on' : ''), 'data-page': p.id, onclick: function () { showHow(j); }, text: p.tab });
    }));
    var body = el('div', { class: 'howbody', html: pg.html });
    var content = pg.fig ? el('div', { class: 'howfig' }, [mapFigure(pg.fig), body]) : body;
    modal([tabs, el('h2', { text: pg.title }), content], [
      i > 0 ? el('button', { class: 'btn', onclick: function () { showHow(i - 1); }, text: '← ' + pages[i - 1].tab }) : null,
      el('button', { class: 'btn', onclick: closeModal, text: 'Close' }),
      i < pages.length - 1 ? el('button', { class: 'btn primary', id: 'btn-how-next', onclick: function () { showHow(i + 1); }, text: 'Next: ' + pages[i + 1].tab + ' →' })
                           : el('button', { class: 'btn primary', onclick: closeModal, text: 'Got it' })
    ].filter(Boolean), 'how');
  }
  /* A piece of the printed map with numbered callouts (the map page). */
  function mapFigure(id) {
    var f = Book.figs[id], c = f.crop;
    var box = el('div', { class: 'mapfig', style: { width: c[2] + 'px', height: c[3] + 'px',
      backgroundImage: 'url("' + Map_.image + '")', backgroundPosition: (-c[0]) + 'px ' + (-c[1]) + 'px',
      backgroundSize: MAP_W + 'px ' + MAP_H + 'px' } });
    f.spots.forEach(function (sp) { box.appendChild(el('b', { class: 'spot', style: { left: sp[1] + 'px', top: sp[2] + 'px' }, text: String(sp[0]) })); });
    return el('figure', {}, [box, el('figcaption', { text: 'The East China Sea, as printed on the map.' })]);
  }

  /* Choose your boat: grouped by difficulty, year of the war or kind of game. */
  var TORP = { '-1': 'faulty (-1)', '0': 'fixed (0)', '1': 'reliable (+1)', '2': 'the best (+2)' };
  function classOf(boat) {
    var u = Units.boat(boat), cls = W.SWSubClasses && W.SWSubClasses.classes;
    return u && cls ? cls.filter(function (x) { return x.art === u.art; })[0] || null : null;
  }
  function diffPill(id) {
    var b = Book.boats[id];
    return b ? el('em', { class: 'diff ' + b.diff, text: Book.diffLabel[b.diff] }) : null;
  }
  function showPicker() {
    G.screen = 'picker';
    var p = $('picker'); clear(p);
    var careers = Data.careers;
    var first = careers.filter(function (c) { return Book.boats[c.id] && Book.boats[c.id].first; })[0] || careers[0];
    var pick = { id: first.id, one: false, by: PREFS.pickBy || 'diff' };
    var detail = el('div', { class: 'pick-detail' });
    var list = el('div', { class: 'pick-list' });
    var sorts = el('div', { class: 'sortby' });
    function draw() {
      clear(list); clear(detail); clear(sorts);
      sorts.appendChild(el('span', { text: 'Sort by' }));
      Object.keys(Book.groups).forEach(function (k) {
        sorts.appendChild(el('button', { class: 'sortb' + (pick.by === k ? ' on' : ''), 'data-by': k,
          onclick: function () { pick.by = k; PREFS.pickBy = k; savePrefs(); draw(); }, text: Book.groups[k].label }));
      });
      var gr = Book.groups[pick.by], rank = { easier: 0, medium: 1, hard: 2 };
      gr.order.forEach(function (gid) {
        var inG = careers.filter(function (c) { return Book.boats[c.id] && Book.boats[c.id][gr.key] === gid; });
        if (!inG.length) return;
        inG.sort(function (x, y) { return (rank[Book.boats[x.id].diff] - rank[Book.boats[y.id].diff]) || (x.start.y * 12 + x.start.m) - (y.start.y * 12 + y.start.m); });
        var head = gr.heads[gid];
        list.appendChild(el('div', { class: 'ghead' }, [el('b', { text: head[0] }), el('span', { text: head[1] })]));
        var grid = el('div', { class: 'pick-grid' });
        inG.forEach(function (c) {
          var bk = Book.boats[c.id];
          grid.appendChild(el('button', { class: 'pick' + (c.id === pick.id ? ' on' : ''), 'data-career': c.id,
            onclick: function () { pick.id = c.id; draw(); } }, [
            el('img', { src: boatArt(c.boat), alt: '' }),
            el('b', {}, [c.boat.replace(/^USS /, ''), bk.first ? el('i', { class: 'firstb', text: '★ first command' }) : null]),
            el('span', {}, [diffPill(c.id), ' ' + MONTHS[c.start.m].slice(0, 3) + ' ' + c.start.y + (c.cls ? ' · ' + c.cls : '') +
              (bk.kind === 'pack' ? ' · 3 boats' : c.patrolOnly ? ' · one patrol' : '')])
          ]));
        });
        list.appendChild(grid);
      });

      var c = careers.filter(function (x) { return x.id === pick.id; })[0], bk = Book.boats[c.id] || {}, cl = classOf(c.boat);
      var one = c.patrolOnly || pick.one;
      detail.appendChild(el('h2', { text: c.label }));
      detail.appendChild(el('p', { class: 'who', text: c.skipper + ' · from ' + D.areaName(c.base) + ' · ' + MONTHS[c.start.m] + ' ' + c.start.y }));
      detail.appendChild(el('div', { class: 'dline' }, [diffPill(c.id), el('span', { text: bk.why || '' })]));
      var facts = el('ul', { class: 'facts' });
      if (cl) facts.appendChild(el('li', { html: '<b>' + (c.cls || cl.name) + ' class</b>: attack ' + cl.attack + ' · defence ' + cl.defense +
        ' · tactical ' + cl.tactical + ' · endurance ' + cl.endurance + ' · range ' + cl.range }));
      facts.appendChild(el('li', { html: '<b>Torpedoes at the start</b>: ' + (TORP[String(c.torpedo)] || c.torpedo) }));
      detail.appendChild(facts);
      detail.appendChild(el('p', { class: 'story', text: c.story || '' }));
      if (c.record) detail.appendChild(el('p', { class: 'rec', text: 'The real ' + (c.patrol || 'patrol') + ': ' + c.record.ships + ' ships, ' + c.record.tons + ',000 t in ' + c.record.weeks + ' weeks. Beat it.' }));
      var tt = bk.tested && bk.tested[one ? 'patrol' : 'career'];
      if (tt) detail.appendChild(el('p', { class: 'tested', html: '<b>Tested:</b> the coach played this ' + (one ? 'patrol' : 'career') + ' 100 times. ' +
        'Came home with Silver or Gold: <b>' + tt.sg + '</b>. Any medal: <b>' + tt.medal + '</b>. Boat lost: <b>' + tt.lost + '</b>.' }));
      detail.appendChild(el('div', { class: 'len' }, [
        el('label', {}, [el('input', { type: 'radio', name: 'len', checked: !one, disabled: c.patrolOnly, onchange: function () { pick.one = false; draw(); } }), ' A career: five patrols, the war goes on around you']),
        el('label', {}, [el('input', { type: 'radio', name: 'len', checked: one, onchange: function () { pick.one = true; draw(); } }), ' One patrol only (shorter)'])
      ]));
      detail.appendChild(el('div', { class: 'row' }, [
        el('button', { class: 'btn', onclick: showTitle, text: 'Back' }),
        el('button', { class: 'btn', onclick: function () { showHow(0); }, text: 'How to play' }),
        el('button', { class: 'btn primary big', id: 'btn-command', onclick: function () { start(c.id, { patrolGame: !!one }); } }, ['Take command'])
      ]));
    }
    p.appendChild(el('div', { class: 'pick-body' }, [
      el('div', { class: 'pick-top' }, [el('h1', { text: 'Choose your boat' }), sorts]),
      el('div', { class: 'pick-wrap' }, [list, detail])
    ]));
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
    G.teacher = Teacher.create(W, { flags: true });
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
    G.teacher = Teacher.create(W, { flags: true });
    enterGame();
    next();
  }
  function enterGame() {
    G.screen = 'game';
    show('title', false); show('picker', false); closeModal();
    var img = $('mapimg');
    if (!img.getAttribute('src')) img.src = Map_.image;
    G.tkInstant = true;
    frameIds([D.boatPlace(G.s)], { instant: true, min: 1400 });
  }

  /* ================= the loop ================= */
  function act(a, quiet) {
    var before = G.s.log.length, phase0 = G.s.phase, was = snapshot(G.s);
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
    if (D.pauses(a, recs)) showBeat(beatTitle(a), recs, a, phase0, was);
    else next();
  }

  function snapshot(s) {
    return JSON.parse(JSON.stringify(s, function (k, v) { return k === 'log' ? undefined : v; }));
  }
  /* While a card is up the board shows the war as far as the cards have told it. */
  function shownState() { return G.mode === 'beat' && G.beat && G.beat.view ? G.beat.view : G.s; }

  function next() {
    var s = G.s;
    G.cardAway = false; $('card').classList.remove('away');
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
    afterMove(frameShot);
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
    renderTokens();
    renderCard();
    renderTicker();
  }

  function renderStrip() {
    var s = shownState(), st = $('strip'); clear(st);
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
    st.appendChild(el('button', { class: 'tbtn', id: 'btn-text', title: 'Text size: ' + SIZE_NAMES[SIZES.indexOf(PREFS.ts)] + ' (click for the next size)', onclick: function () { cycleTextSize(); renderStrip(); }, text: 'Aa' }));
    st.appendChild(el('button', { class: 'tbtn', id: 'btn-log', onclick: openLog, text: 'Log' }));
    st.appendChild(el('button', { class: 'tbtn', id: 'btn-menu', onclick: openMenu, text: 'Menu' }));
  }

  function renderTicker() {
    var s = G.s, t = $('ticker'); clear(t);
    if (!s || !s.log.length || inCombat() || G.mode === 'beat') return;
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
    show('looks', G.screen === 'game' && !combat);
    $('world').style.visibility = combat ? 'hidden' : '';
    $('marks').style.visibility = combat ? 'hidden' : '';
    $('chips').style.visibility = combat ? 'hidden' : '';
    if (combat) renderCombat(); else renderMarks();
  }

  /* ---------------- the map camera ---------------- */
  function viewRect() {
    var x = 0, w = STAGE_W;
    if (G.screen === 'game' && G.mode !== 'end' && !G.cardAway) {
      var at = STAGE_W - 16 - CARD_W + (PREFS.pos.card ? PREFS.pos.card[0] * PREFS.ts : 0);
      var before = at - 14, after = STAGE_W - (at + CARD_W) - 14;
      if (Math.max(before, after) >= 420) { x = after > before ? at + CARD_W + 14 : 0; w = Math.max(before, after); }
    }
    return { x: x, y: STRIP_H, w: w, h: STAGE_H - STRIP_H };
  }
  /* The card covers the right of the stage: the map only has to fill what is left of it, and may slide that
   * much further, so an area on the map's east side can still be brought out from under the card. */
  function kMin() { return Math.max(viewRect().w / MAP_W, STAGE_H / MAP_H); }
  function clampCam(c) {
    var k = Math.max(kMin(), Math.min(1.0, c.k));
    var R = viewRect(), tx = Math.min(R.x, Math.max(R.x + R.w - MAP_W * k, c.tx));
    var ty = Math.min(STRIP_H, Math.max(STAGE_H - MAP_H * k, c.ty));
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
    if (TK) TK.scale(c.k);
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
  /* Quick looks at the printed board: the war's tracks, the bases, then back to the boat. */
  var LOOKS = [
    ['The war', 'date, war period, torpedo, tonnage, ships, subs lost', { x: 60, y: 60, w: 2900, h: 1520 }],
    ['The bases', 'ready, repair and hold boxes', { x: 3620, y: 40, w: 700, h: 2130 }],
    ['My boat', 'back to where the decision is', null]
  ];
  function renderLooks() {
    var box = $('looks'); clear(box);
    LOOKS.forEach(function (l) {
      box.appendChild(el('button', { title: l[1], 'data-look': l[0], onclick: function () {
        if (inCombat()) return;
        G.cardAway = l[0] === 'The bases'; $('card').classList.toggle('away', G.cardAway);
        if (l[2]) { moveCam(camFor(l[2])); lookedAround(); } else { frameShot(); if (G.mode === 'beat') frameBeat(); }
      }, text: l[0] }));
    });
  }
  function lookedAround() { if (!G.looked) { G.looked = true; show('recentre', true); } }

  /* ---------------- the board's counters: dates, war, tallies, bases, the boat ---------------- */
  var TK = null;
  function neighbors(id) {
    var out = (Map_.adjacency[id] || []).slice(), B = Data.bases;
    if (B[id]) B[id].links.forEach(function (a) { if (out.indexOf(a) < 0) out.push(a); });
    Object.keys(B).forEach(function (b) { if (B[b].links.indexOf(id) > -1 && out.indexOf(b) < 0) out.push(b); });
    return out;
  }
  /* When the boat has just been moved, the camera follows it first; the decision's own view comes after. */
  function afterMove(fn) {
    var mv = TK && TK.moved();
    G.moveSeq = (G.moveSeq || 0) + 1;
    if (!mv || PREFS.motion === false) { fn(); return; }
    var id = G.moveSeq;
    moveCam(camFor(boxOf(mv.pts.map(function (p) { return { x: p.x, y: p.y, r: 150 }; }), 1100)));
    setTimeout(function () { if (G.moveSeq === id && G.screen === 'game') fn(); }, mv.ms + 350);
  }
  function renderTokens() {
    if (!TK) TK = W.SWTokenLayer.create($('tokens'), { place: D.place, graph: neighbors });
    if (!G.s || G.screen !== 'game') { TK.clear(); return; }
    TK.scale(G.cam.k);
    TK.sync(Tokens.desired(shownState(), { Units: Units, boatPoint: D.boatPoint, place: D.place, areaName: D.areaName, baseName: D.areaName }),
      { instant: G.tkInstant || PREFS.motion === false });
    G.tkInstant = false;
  }

  /* ---------------- map marks: rings and chips ---------------- */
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
      var boats = (s.pc && s.pc.order ? s.pc.order : [shownState().sub.column ? shownState().sub : s.sub]).filter(function (m) { return m.column === col && !m.sunk; });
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
    /* A result still to be told is not stamped on the board yet; the ship being told about is lit. */
    var now = false;
    if (G.mode === 'beat' && G.beat) {
      var about = function (k) { return k.record && k.show.some(function (v) { return v.type === 'ship' && v.unit === u.uid; }); };
      now = about(G.beat.cards[G.beat.i]);
      if (G.beat.cards.slice(G.beat.i + 1).some(function (k) { return about(k) && /^Attack Results|^Enemy Sub/.test(k.record.table); })) {
        var old = (G.beat.was.units || []).filter(function (x) { return x.uid === u.uid; })[0] || {};
        u = Object.assign({}, u, { sunk: !!old.sunk, damaged: !!old.damaged });
      }
    }
    var cls = 'ctr' + (now ? ' told' : '') + (u.revealed ? ' up' : ' down') + (u.sunk ? ' sunk' : '') + (u.damaged ? ' dmg' : '') + (acts ? ' live' : '') + (al ? ' aimed' : '');
    var n = el('div', { class: cls, 'data-uid': u.uid, title: D.shipName(u),
      onclick: acts ? function () { choose(acts[0]); } : null });
    if (u.revealed && pc && pc.art) n.appendChild(el('img', { src: pc.art, alt: D.shipName(u) }));
    else n.appendChild(el('div', { class: 'back' }, [el('img', { class: 'flag', alt: Combat.backOf(u) === 'merchant' ? 'merchant flag' : 'war flag', src: IMG + 'flag_' + Combat.backOf(u) + '.gif' }),
      el('small', { text: (Combat.backOf(u) === 'merchant' ? 'cargo' : 'warship') + (u.cup ? ' · cup ' + u.cup : '') })]));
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
    if (G.mode === 'decide' || G.mode === 'beat') c.appendChild(grip(function () { PREFS.pos.card = null; savePrefs(); placePanel(c, null); reframe(); }));
    placePanel(c, PREFS.pos.card);
    if (G.mode === 'decide') decisionCard(c);
    else if (G.mode === 'beat') beatCard(c);
  }

  /* The Chief comes in two shapes, and the card is composed around the one in use:
   *   a square face close-up is the feature: large, beside what she says;
   *   a tall figure takes the whole left side, and everything else sits to its right. */
  function isFace(pose) { return /^face-/.test(pose); }
  function guideImg(pose, cls) { return el('img', { class: cls, src: GUIDE_ART + pose + '.png', alt: GUIDE_NAME }); }
  function guide(pose, say, hint) {
    var bubble = el('div', { class: 'bubble' }, [el('span', { class: 'by', text: GUIDE_NAME }),
      say ? el('p', { class: 'say', text: say }) : null, hint ? el('p', { class: 'hint', text: hint }) : null]);
    return el('div', { class: 'guide' }, [isFace(pose) ? guideImg(pose, 'face') : null, bubble]);
  }
  function compose(c, pose, body, button) {
    var tall = !isFace(pose);
    c.classList.add(tall ? 'tall' : 'close');
    var side = el('div', { class: 'side' }, [body, button || null]);
    c.appendChild(el('div', { class: 'main' }, [tall ? el('div', { class: 'figure' }, [guideImg(pose, 'full')]) : null, side]));
  }
  var DECIDE_POSE = [[/^14\.11|^12|^15\.[0-9]$|^5/, 'chart-point'], [/^13/, 'periscope'], [/^14\.7/, 'face-stern'], [/^14/, 'periscope'],
                     [/^1[89]/, 'face-worried'], [/^(8|9|10|base)/, 'speaking-clipboard']];

  function reframe() {
    if (G.screen !== 'game') return;
    if (G.mode === 'beat') frameBeat(); else if (G.mode === 'decide') frameShot();
  }

  function decisionCard(c) {
    var sh = G.shot, s = G.s;
    c.className = 'decide';
    var body = el('div', { class: 'dbody' });
    body.appendChild(el('div', { class: 'step' }, [sh.step[0], el('span', { text: 'your decision [' + sh.step[1] + ']' })]));
    body.appendChild(el('h2', { text: sh.title }));
    var pose = 'speaking-clipboard';
    for (var i = 0; i < DECIDE_POSE.length; i++) if (DECIDE_POSE[i][0].test(s.phase)) { pose = DECIDE_POSE[i][1]; break; }
    var column = s.phase === '14.11';
    if (s.career.atSea && s.sub.damaged && /^1[23]/.test(s.phase)) pose = 'face-worried';
    var advice = sh.teach && sh.teach.why;
    if (isFace(pose) || sh.text || advice) body.appendChild(guide(pose, column ? 'Look at the flags. A merchant flag is cargo: a prize that cannot shoot back. A war flag is a warship, maybe an escort.' : sh.text,
      advice ? '★ I would: ' + advice : null));
    if (s.career.atSea) body.appendChild(condition());
    if (sh.attack) body.appendChild(attackPanel());
    var list = el('div', { class: 'choices' + (column ? ' columns' : sh.choices.length > 4 ? ' pairs' : '') });
    sh.choices.forEach(function (ch, i) {
      var inner = column && ch.action.column ? columnTile(ch) :
        [el('b', { text: (ch.suggested ? '★ ' : '') + ch.label }), ch.sub ? el('small', { text: ch.sub }) : null];
      list.appendChild(el('button', { class: 'choice' + (ch.primary ? ' primary' : '') + (ch.suggested ? ' sug' : ''), 'data-i': i,
        'data-type': ch.action.type, onclick: function () { choose(ch.action); } }, inner));
    });
    body.appendChild(list);
    if (column) body.appendChild(el('p', { class: 'more', text: 'You can reveal and attack your own column and the ones beside it. A shot into a neighbouring column is 1 harder. Escorts in those same columns shoot back.' }));
    if (sh.more) body.appendChild(el('p', { class: 'more', text: sh.more }));
    sh.refused.forEach(function (r) { body.appendChild(el('p', { class: 'refused', text: '✕ ' + r.why })); });
    body.appendChild(el('details', { class: 'why' }, [el('summary', { text: 'Why? The rule' }), el('p', { text: sh.why || 'See rule ' + sh.step[1] + '.' })]));
    compose(c, pose, body);
  }
  /* What a column gets you: the flags on the backs of everything it reaches. */
  function columnTile(ch) {
    var col = ch.action.column, near = Combat.eligibleColumns({ sub: { column: col } });
    var inReach = G.s.units.filter(function (u) { return near.indexOf(u.column) > -1; });
    var cargo = inReach.filter(function (u) { return Combat.backOf(u) === 'merchant'; }).length;
    var here = inReach.filter(function (u) { return u.column === col; }).length;
    function flags(kind, n, label) {
      var row = el('span', { class: 'flagrow' }, [el('img', { src: IMG + 'flag_' + kind + '.gif', alt: '' }), el('em', { text: '× ' + n }), el('span', { text: label })]);
      return row;
    }
    return [el('b', { text: (ch.suggested ? '★ ' : '') + 'Column ' + col }),
            flags('merchant', cargo, 'cargo to sink'), flags('battle', inReach.length - cargo, 'may shoot back'),
            el('small', { text: here + ' straight ahead, ' + (inReach.length - here) + ' to the side (+1 harder)' })];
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
  function showBeat(title, recs, action, phase0, was) {
    G.mode = 'beat';
    G.beat = { title: title, recs: recs, action: action, phase: phase0 || G.s.phase,
               mapFirst: !!(action && (action.type === 'search' || action.type === 'quick')) };
    was = was || snapshot(G.s);
    G.beat.cards = Story.cards(recs, was, G.s, { words: words, areaName: D.areaName,
      unitName: function (uid) { var u = Combat.unit(G.s, uid) || was.units && was.units.filter(function (x) { return x.uid === uid; })[0]; return u ? D.shipName(u) : null; } });
    G.beat.was = was;
    G.beat.view = snapshot(was);
    showStep(0);
  }
  /* Card i of the beat: move the counters it talks about, light what it read, look there. */
  function showStep(i) {
    var card = G.beat.cards[i], recs = card.record ? [card.record] : [];
    G.beat.i = i;
    Story.apply(G.beat.view, card.patch, snapshot(G.s));
    var ac = G.beat.recs.filter(function (r) { return /Area Activity/.test(r.table) && r.die !== null; })[0];
    if (card.record && !/Area Activity|Contact Table|Engagement/.test(card.record.table)) ac = null;
    G.hilite = ac ? { area: (/— (\w+)/.exec(ac.context) || [])[1] || G.s.area, row: ['W1', 'W2', 'W3', 'W4'].indexOf(G.s.warPeriod), die: ac.die } : null;
    if (G.hilite && G.hilite.row < 0) G.hilite = null;
    G.panelHi = null;
    for (var i = 0; i < recs.length && !G.hilite; i++) {
      var pid = recs[i].die !== null && lookup(PANEL_OF, recs[i].table);
      var pn = pid && Map_.panels.filter(function (x) { return x.id === pid; })[0];
      if (pn && pn.rect) { G.panelHi = pn; break; }
    }
    render();
    afterMove(frameBeat);
  }
  function frameBeat() {
    if (inCombat() || !G.beat) return;
    var card = G.beat.cards[G.beat.i], look = card && card.look, v = G.beat.view;
    if (look && !G.hilite) {
      if (look.kind === 'date') return moveCam(camFor({ x: 1330, y: 40, w: 1520, h: 330 }));
      if (look.kind === 'war') return moveCam(camFor({ x: 700, y: 200, w: 900, h: 480 }));
      if (look.kind === 'torp') return moveCam(camFor({ x: 700, y: 480, w: 620, h: 220 }));
      if (look.kind === 'tally') return moveCam(camFor({ x: 40, y: 220, w: 660, h: 1400 }));
      if (look.kind === 'bases') return moveCam(camFor({ x: 3000, y: 40, w: 1300, h: 2100 }));
      if (look.kind === 'areas' && look.ids.length) return frameIds(look.ids, { min: 900 });
      if (look.kind === 'boat') {
        var bx = !v.career.atSea && D.displayBox(v.career.base);
        if (bx) return moveCam(camFor({ x: bx.x - 60, y: bx.y - 60, w: bx.w + 120, h: bx.h + 120 }));
        return frameIds([D.boatPlace(v)], { min: 900 });
      }
    }
    if (G.hilite) { frameIds([G.hilite.area], { min: 460 }); return; }
    if (G.panelHi) {
      var pr = G.panelHi.rect, px = { x: pr[0] * MAP_W, y: pr[1] * MAP_H, w: (pr[2] - pr[0]) * MAP_W, h: (pr[3] - pr[1]) * MAP_H };
      moveCam(camFor({ x: px.x - px.w * 0.5, y: px.y - px.h * 0.5, w: px.w * 2, h: px.h * 2 })); return;
    }
    var c = G.s.career, box = !c.atSea && D.displayBox(c.base);
    if (box) { moveCam(camFor({ x: box.x - 260, y: box.y - 120, w: box.w + 520, h: box.h + 240 })); return; }
    frameIds([D.boatPlace(G.s)], { min: 1100 });
  }

  function beatCard(c) {
    var b = G.beat, n = b.cards.length, card = b.cards[b.i], r = card.record;
    c.className = 'beat ' + card.mood;
    var body = el('div', { class: 'dbody' });
    body.appendChild(el('div', { class: 'step' }, [D.stepOf(b.phase)[0] + ' · ' + b.title, el('span', { text: (b.i + 1) + ' of ' + n })]));
    var dots = el('div', { class: 'dots' });
    b.cards.forEach(function (_, i) { dots.appendChild(el('i', { class: i < b.i ? 'past' : i === b.i ? 'on' : '' })); });
    body.appendChild(dots);
    body.appendChild(el('h2', { text: card.title }));
    var speaks = guide(card.pose, card.say, card.hint);
    if (isFace(card.pose)) body.appendChild(speaks);
    var row = el('div', { class: 'outcome' });
    if (card.die !== null) { var chip = el('span', { class: 'die', text: String(card.die) }); row.appendChild(chip); rollChip(chip, card.die, 0); }
    row.appendChild(el('span', { class: 'res', text: card.result }));
    body.appendChild(row);
    if (card.show.length) {
      var shows = el('div', { class: 'shows' });
      card.show.forEach(function (v, i) { var node = showPiece(v); if (node) { node.style.animationDelay = (0.45 + i * 0.18) + 's'; shows.appendChild(node); } });
      body.appendChild(shows);
    }
    if (!isFace(card.pose)) body.appendChild(speaks);
    if (r) {
      var die = card.die !== null;
      var ref = el('div', { class: 'ref' }, [el('span', { text: r.table + (die && r.modifiedDie !== r.die ? ' · modified ' + r.modifiedDie : '') + (r.target !== null && r.target !== undefined && die ? ' · target ' + r.target : '') })]);
      var ch = die && lookup(CHART_OF, r.table);
      if (ch) ref.appendChild(el('button', { class: 'tablebtn', onclick: function () { showChart(ch, r.table); }, text: 'See the table' }));
      body.appendChild(ref);
    }
    var nb = el('button', { class: 'btn primary big', id: 'btn-continue-beat', onclick: cont },
      [(b.i < n - 1 ? 'Next ' : 'Continue '), el('small', { text: '(Enter)' })]);
    compose(c, card.pose, body, nb);
    setTimeout(function () { try { nb.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 30);
  }
  /* The consequence, drawn: a before and after, a counter, a stamp, a ship. */
  function showPiece(v) {
    if (v.type === 'change') return el('div', { class: 'pc change' + (v.from === v.to ? ' same' : '') }, [
      el('span', { class: 'lab', text: v.label }),
      el('div', {}, [el('s', { text: v.from }), el('i', { text: '→' }), el('b', { text: v.to })])]);
    if (v.type === 'token') return el('div', { class: 'pc tok' }, [el('img', { src: v.img, alt: '' }), el('span', { text: v.label })]);
    if (v.type === 'stamp') return el('div', { class: 'pc stampbig ' + v.tone, text: v.text });
    if (v.type === 'areas') return el('div', { class: 'pc areas' }, v.names.map(function (n) { return el('span', { text: n }); }));
    if (v.type === 'columns') return el('div', { class: 'pc cols' }, v.cols.map(function (k) {
      return el('div', {}, [el('span', { text: 'Column ' + k.col }), el('b', { text: k.n })]);
    }));
    if (v.type === 'boats') {
      var box = el('div', { class: 'pc boats' });
      for (var i = 0; i < v.count; i++) box.appendChild(el('div', { class: 'gone' }, [el('img', { src: IMG + 'gato.gif', alt: '' }), el('em', { text: v.stamp })]));
      box.appendChild(el('div', { class: 'stays' }, [el('img', { src: boatArt(G.s.career.boat), alt: '' }), el('em', { text: 'OURS STAYS' })]));
      return box;
    }
    if (v.type === 'ship' && v.unit) {
      var u = Combat.unit(G.s, v.unit) || G.beat.was.units && G.beat.was.units.filter(function (x) { return x.uid === v.unit; })[0];
      var pc = u && Combat.piece(u);
      if (!pc || !u.revealed || !pc.art) return null;
      return el('div', { class: 'pc ship' }, [el('img', { src: pc.art, alt: D.shipName(u) }), el('span', { text: capOf(pc) })]);
    }
    return null;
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
    if (G.beat.i < G.beat.cards.length - 1) return showStep(G.beat.i + 1);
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
    d.appendChild(grip(function () { G.drawerPos = null; placePanel(d, null); }));
    placePanel(d, G.drawerPos);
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

  function motionControl() {
    var on = PREFS.motion !== false;
    var b = el('button', { class: 'btn', id: 'btn-motion', onclick: function () {
      PREFS.motion = !(PREFS.motion !== false); savePrefs();
      b.textContent = 'Counter motion: ' + (PREFS.motion === false ? 'off' : 'on');
    }, text: 'Counter motion: ' + (on ? 'on' : 'off') });
    return el('p', { class: 'more' }, [b, ' The board\'s counters slide from space to space.']);
  }
  function openMenu() {
    modal([
      el('h2', { text: 'Menu' }),
      el('p', { text: 'Your career is saved after every decision. Seed ' + G.seed + '.' }),
      sizeControl(),
      motionControl(),
      el('p', { class: 'more', text: 'Cards and windows can be dragged by their top bar; double-click the bar to put one back.' })
    ], [
      el('button', { class: 'btn', onclick: function () { closeModal(); showHow(0); }, text: 'How to play' }),
      el('button', { class: 'btn', onclick: function () { closeModal(); showTitle(); }, text: 'Main menu' }),
      el('button', { class: 'btn primary', onclick: closeModal, text: 'Back to the game' })
    ]);
  }

  function modal(body, buttons, cls) {
    var m = $('modal'); clear(m);
    var key = (cls || 'box').split(' ')[0];
    G.modalPos = G.modalPos || {};
    var box = el('div', { class: 'mbox ' + (cls || '') }, [grip(function () { G.modalPos[key] = null; placePanel(box, null); })]
      .concat(body, [el('div', { class: 'row' }, buttons || [])]));
    m.appendChild(box);
    placePanel(box, G.modalPos[key]);
    makeDraggable(box, function () { return G.modalPos[key]; }, function (p) { G.modalPos[key] = p; });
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
  applyTextSize();
  makeDraggable($('card'), function () { return PREFS.pos.card; }, function (p) { PREFS.pos.card = p; savePrefs(); }, reframe);
  makeDraggable($('drawer'), function () { return G.drawerPos; }, function (p) { G.drawerPos = p; });
  bindLook();
  renderLooks();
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
