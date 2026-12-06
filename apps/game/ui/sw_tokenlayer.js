/* sw_tokenlayer.js — draws the board's counters (see sw_tokens.js for where they go) inside the map,
 * and slides them from one space to the next. Browser only: the one place besides sw_play.js that
 * touches the DOM. A boat's trip is a path of waypoints (base, areas along the pale lines) it
 * follows with the Web Animations API; every other counter is moved by a CSS transition.
 */
(function (root) {
  'use strict';
  var IMG = '../../Source/images/', GEO = root.SWTokens.GEO;

  function create(layer, opts) {
    opts = opts || {};
    var nodes = {}, boatPlace = null, lastMove = null;
    var reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var DUR = 800, HOP = 520;

    function srcOf(t) { return t.src || (IMG + t.img + '.gif'); }
    function pos(x, y) { return 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; }

    function build(t) {
      var n = document.createElement('div');
      n.className = 'tk tk-' + t.kind;
      n.style.zIndex = t.z || 1;
      n.appendChild(document.createElement('div')).className = 'in';
      return n;
    }
    function fill(n, t) {
      var inner = n.firstChild;
      n.title = t.title || '';
      inner.style.width = t.w + 'px';
      if (t.kind === 'veil') { inner.style.height = t.h + 'px'; inner.textContent = t.text; return; }
      var im = inner.querySelector('img.main');
      if (!im) { im = document.createElement('img'); im.className = 'main'; im.alt = t.title || ''; im.draggable = false; inner.insertBefore(im, inner.firstChild); }
      var src = srcOf(t);
      if (im.getAttribute('src') !== src) im.src = src;
      var lab = inner.querySelector('.lab');
      if (t.label) { if (!lab) { lab = document.createElement('span'); lab.className = 'lab'; inner.appendChild(lab); } lab.textContent = t.label; }
      else if (lab) lab.parentNode.removeChild(lab);
      if (t.kind === 'boat') syncKids(inner, t);
    }
    function syncKids(inner, t) {
      var have = {}, want = {};
      [].slice.call(inner.querySelectorAll('.kid')).forEach(function (k) { if (!k.classList.contains('out')) have[k.dataset.k] = k; });
      (t.kids || []).forEach(function (k) {
        want[k.key] = 1;
        var e = have[k.key];
        if (!e) {
          e = document.createElement(k.badge ? 'span' : 'img');
          e.className = 'kid' + (k.back ? ' back' : '') + (k.badge ? ' badge' : ''); e.dataset.k = k.key;
          inner.appendChild(e);
        }
        var src = k.src || (k.img ? IMG + k.img + '.gif' : '');
        if (k.badge) e.textContent = k.badge; else { if (e.getAttribute('src') !== src) e.src = src; e.draggable = false; }
        e.title = k.title || '';
        var sz = Math.round(t.w * k.size);
        e.style.width = sz + 'px';
        if (k.badge) { e.style.height = sz + 'px'; e.style.lineHeight = sz + 'px'; e.style.fontSize = Math.round(sz * 0.5) + 'px'; }
        e.style.left = Math.round(t.w * (0.5 + k.dx) - sz / 2) + 'px';
        e.style.top = Math.round(t.w * 0.26 + t.w * k.dy - sz / 2) + 'px';
      });
      Object.keys(have).forEach(function (k) {
        if (want[k]) return;
        var e = have[k]; e.classList.add('out');
        setTimeout(function () { if (e.parentNode) e.parentNode.removeChild(e); }, 450);
      });
    }

    /* the places a boat passes between two places, by the adjacency the map gives */
    function route(from, to) {
      if (!opts.graph || !from || !to || from === to) return null;
      var prev = {}, q = [from], seen = {};
      seen[from] = 1;
      while (q.length) {
        var a = q.shift();
        if (a === to) break;
        (opts.graph(a) || []).forEach(function (b) { if (!seen[b]) { seen[b] = 1; prev[b] = a; q.push(b); } });
      }
      if (!seen[to]) return null;
      var path = [to];
      while (path[0] !== from) path.unshift(prev[path[0]]);
      return path;
    }
    function at(id) { var p = opts.place && opts.place(id); return p ? { x: p.x, y: p.y - p.r * 0.78 } : null; }

    /* from, to are place keys: an area id, a base id, or 'box:<base>:<box>' */
    function waypoints(n, t, from, to) {
      var pts = [{ x: n._x, y: n._y }], fb = /^box:/.test(from), tb = /^box:/.test(to);
      if (fb && tb) { pts.push({ x: t.x, y: t.y }); return pts; }
      var base = (fb ? from : to).split(':')[1], other = fb ? to : from, mid = [];
      var h = opts.place && opts.place(base);
      if (h && (fb || tb)) mid.push({ x: h.x, y: h.y });
      var r = !/^box:/.test(other) && other !== base ? route(base, other) : null;
      if (r) r.slice(1).forEach(function (id) { var p = at(id); if (p) mid.push(p); });
      if (tb) mid.reverse();
      return pts.concat(mid, [{ x: t.x, y: t.y }]);
    }

    function sync(list, o) {
      o = o || {};
      var instant = o.instant || reduce || opts.motion === false;
      var keep = {};
      list.forEach(function (t) {
        keep[t.key] = 1;
        var n = nodes[t.key], fresh = !n;
        if (!n) { n = nodes[t.key] = build(t); layer.appendChild(n); }
        n.classList.toggle('scaled', !!t.scaled);
        fill(n, t);
        var to = pos(t.x, t.y), moved = !fresh && (Math.abs(n._x - t.x) > 0.5 || Math.abs(n._y - t.y) > 0.5);
        if (instant || fresh) {
          n.style.transition = 'none';
          n.style.transform = to;
          void n.offsetWidth;
          n.style.transition = '';
          if (fresh && !instant && t.kind !== 'track' && t.kind !== 'tally') {
            n.classList.add('fresh'); setTimeout(function () { n.classList.remove('fresh'); }, 650);
          }
        } else if (t.kind === 'boat' && moved && n.animate) {
          var pts = waypoints(n, t, boatPlace, t.place);
          n.style.transition = 'none';
          n.style.transform = to;
          if (pts.length > 1) {
            var ms = Math.max(DUR, HOP * (pts.length - 1));
            n.animate(pts.map(function (p) { return { transform: pos(p.x, p.y) }; }), { duration: ms, easing: 'ease-in-out' });
            lastMove = { pts: pts, ms: ms };
          }
        } else {
          n.style.transition = '';
          n.style.transform = to;
        }
        n._x = t.x; n._y = t.y;
        if (t.kind === 'boat') boatPlace = t.place;
      });
      Object.keys(nodes).forEach(function (k) {
        if (keep[k]) return;
        var n = nodes[k]; delete nodes[k];
        if (instant) { if (n.parentNode) n.parentNode.removeChild(n); return; }
        n.classList.add('out'); setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 500);
      });
    }
    function clear() {
      Object.keys(nodes).forEach(function (k) { if (nodes[k].parentNode) nodes[k].parentNode.removeChild(nodes[k]); delete nodes[k]; });
      boatPlace = null;
    }
    function moved() { var m = lastMove; lastMove = null; return m; }
    function scale(k) { layer.style.setProperty('--ks', Math.max(1, 0.42 / Math.max(0.05, k)).toFixed(3)); }
    return { sync: sync, clear: clear, scale: scale, moved: moved, nodes: nodes };
  }

  root.SWTokenLayer = { create: create };
}(window));
