/* sw_story.js — one dialog per result. PURE: no page, no dice, no rules.
 *
 * SWStory.cards(records, before, after, ctx) turns what an action wrote to the log into a list of cards,
 * one for every result, in the order to tell them:
 *   { title, result, mood, pose, say, hint, die, record,
 *     show:  [what to draw: a change, a counter, a stamp, ships, boats, areas],
 *     patch: what changes on the board WHEN this card is up (so the counter moves while you read about it),
 *     look:  where the camera goes }
 * before / after are the engine's state either side of the action. ctx = { words, areaName, unitName }.
 */
(function (root) {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var IMG = '../../Source/images/';
  var TOKEN = { ultra: 'ultra.gif', spotted: 'spotted.gif', damaged: 'damaged.gif', damaged2: 'damaged2.gif', rtb: 'rtb.gif',
                tender: 'sub_tender_icon.gif', skipper: 'super_skipper.gif', week: 'week.gif', torp: 'torp_status.gif',
                merchant: 'flag_merchant.gif', battle: 'flag_battle.gif' };

  function num(n) { return Math.round(n).toLocaleString('en-US'); }
  function token(k, label) { return { type: 'token', img: IMG + TOKEN[k], label: label }; }
  function change(label, from, to) { return { type: 'change', label: label, from: String(from), to: String(to) }; }
  function stamp(text, tone) { return { type: 'stamp', text: text, tone: tone || 'bad' }; }
  function signed(n) { return (n > 0 ? '+' : '') + n; }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  /* The mood picks the guide's face when a card does not name a pose of its own. */
  var POSE = { good: 'face-happy', bad: 'face-shocked', warn: 'face-worried', calm: 'face-gentle', news: 'face-calm' };

  function cards(records, before, after, ctx) {
    ctx = ctx || {};
    var words = ctx.words || function (t) { return String(t); };
    var areaName = ctx.areaName || function (a) { return a; };
    var unitName = ctx.unitName || function () { return null; };
    var recs = order(records.slice());
    var out = [], ultra = [], lastUnit = null;
    var d0 = before && before.career && before.career.date, d1 = after.career.date;
    if (d0 && d1 && !same(d0, d1)) out.push(weekCard(d0, d1));

    recs.forEach(function (r) {
      if (r.unit) lastUnit = r.unit;
      var c = { title: words(r.context), result: words(r.result), mood: 'news', say: '', hint: '', show: [], patch: {}, look: null,
                die: r.die === undefined ? null : r.die, record: r };
      tell(c, r, { before: before, after: after, ultra: ultra, words: words, areaName: areaName,
                   ship: function () { return lastUnit ? unitName(lastUnit) : null; }, unit: lastUnit });
      if (!c.pose) c.pose = POSE[c.mood];
      c.result = c.result.replace(/\s*\[[\d.A-Z ]+\]$/, '');
      c.result = c.result.charAt(0).toUpperCase() + c.result.slice(1);
      out.push(c);
    });
    return out;
  }

  /* An event's effect is written to the log after the ULTRA roll: tell it straight after the event itself. */
  function order(recs) {
    var at = -1, ev = null;
    recs.forEach(function (r, i) { if (/^War Events Table/.test(r.table)) { at = i; ev = String(r.result).split(' (')[0]; } });
    if (at < 0) return recs;
    var fx = recs.filter(function (r, i) { return i > at && r.die === null && (r.context === ev || r.context === 'Bases'); });
    if (!fx.length) return recs;
    var rest = recs.filter(function (r) { return fx.indexOf(r) < 0; });
    rest.splice.apply(rest, [rest.indexOf(recs[at]) + 1, 0].concat(fx));
    return rest;
  }

  function weekCard(d0, d1) {
    return { title: 'A new week', result: 'Week ' + d1.w + ', ' + MONTHS[d1.m] + ' ' + d1.y, mood: 'calm', pose: 'speaking-clipboard',
      say: 'The calendar moves on. Headquarters reports first, then we see to our own boat.', hint: '',
      show: [change('Week', 'Week ' + d0.w + ', ' + MONTHS[d0.m], 'Week ' + d1.w + ', ' + MONTHS[d1.m]), token('week', 'Week marker')],
      patch: { date: true }, look: { kind: 'date' }, die: null, record: null };
  }

  function set(c, mood, title, say, hint, pose) {
    c.mood = mood; if (title) c.title = title; c.say = say; c.hint = hint || ''; if (pose) c.pose = pose;
  }

  function tell(c, r, x) {
    var t = r.table, res = String(r.result), cx = String(r.context), b = x.before || x.after, a = x.after, m;
    var war0 = b.war, war1 = a.war;

    /* ---------------- headquarters: the war ---------------- */
    if (/^Fleet \(design\)/.test(t)) {
      var lost = /a boat is lost/.test(res), ships = war1.fleet.ships + war1.mine.ships, ships0 = war0.fleet.ships + war0.mine.ships;
      set(c, lost ? 'bad' : 'news', 'News from the rest of the fleet',
        lost ? 'One of our boats did not come home. The others kept sinking ships.' : 'The other boats had their week. Their sinkings count toward the war’s totals.',
        'Nothing for you to do. Watch the tally columns on the left of the map.', 'speaking-clipboard');
      c.show = [change('Ships sunk by all boats', num(ships0), num(ships)),
                change('Tons sunk by all boats', num((war0.fleet.tons + war0.mine.tons) * 1000), num((war1.fleet.tons + war1.mine.tons) * 1000))];
      if (lost) c.show.push(change('Our boats lost', war0.fleet.lost, war1.fleet.lost), stamp('A BOAT IS LOST'));
      c.patch.fleet = true; c.look = { kind: 'tally' };
      return;
    }
    if (/^War Event Phase/.test(t)) {
      var yes = /an Event/.test(res);
      set(c, yes ? 'warn' : 'calm', yes ? 'Headquarters has news' : 'No war news this week',
        yes ? 'A roll of 3 or less means something happens in the war. Next we roll to see what.' : 'A 4 or higher: nothing new from headquarters.',
        '', yes ? 'sonar-station' : 'face-gentle');
      c.look = { kind: 'war' };
      return;
    }
    if (/^War Events Table/.test(t)) {
      var name = res.split(' (')[0];
      c.title = 'War Event'; c.result = x.words(name); c.look = { kind: 'war' };
      if (/Roll twice on the ULTRA/.test(name)) set(c, 'good', null, 'The codebreakers are on a hot streak: two intelligence reports this week.', 'The next two cards show where the convoys are.', 'sonar-station');
      else if (/No roll on the ULTRA/.test(name)) set(c, 'warn', null, 'The codebreakers are in the dark: no intelligence this week.', 'No area is hot. Search where the Area Activity Chart is richest.');
      else if (/Relegation/.test(name)) set(c, 'news', null, 'Old boats are being sent home to train new crews.', 'The next card shows whether we are one of them.');
      else if (/Special Mission/.test(name)) set(c, 'warn', null, 'Headquarters wants boats for a special job. If we are close enough, it becomes our order.', 'Watch for the orders card.', 'chart-point');
      else if (/Political/.test(name)) set(c, 'warn', null, 'Washington wants warships sunk, not cargo.', 'Outside Empire and China waters only task forces count this week.');
      else if (/^No Event/.test(name)) set(c, 'calm', null, 'The table came up empty.', '');
      else set(c, 'news', null, 'This changes the war. The next cards show what it does.', '');
      return;
    }
    if (/^ULTRA Table/.test(t)) {
      if (r.die === null) {
        set(c, 'calm', 'No intelligence this week', 'No ULTRA roll. Last week’s markers come off the map.', '');
        c.show = [stamp('NO ULTRA', 'calm')]; c.patch.ultra = []; c.look = { kind: 'war' };
        return;
      }
      var got = res.split(', ').filter(Boolean);
      got.forEach(function (g) { if (x.ultra.length < 3 && x.ultra.indexOf(g) < 0) x.ultra.push(g); });
      set(c, 'good', 'ULTRA: convoys sighted', 'The codebreakers place Japanese shipping here. In these areas we search at +1 and each convoy gets one extra ship from every cup.',
        'You never have to go. Go if it is close and the risk suits you.', 'chart-point');
      c.result = got.map(x.areaName).join(' and ') || 'no area';
      c.show = [token('ultra', 'ULTRA'), { type: 'areas', names: got.map(x.areaName) }];
      c.patch.ultra = x.ultra.slice(); c.look = { kind: 'areas', ids: got };
      return;
    }
    if (/^Torpedo Improvement/.test(t)) {
      var up = war1.torpedo > war0.torpedo;
      set(c, up ? 'good' : 'calm', up ? 'Better torpedoes!' : 'The torpedoes stay as they are',
        up ? 'The Mk-XIV faults are being fixed. Every hit is now more likely to sink.' : 'No fix yet. A bad torpedo still hits and does nothing.',
        up ? '' : 'Put enough points on a target: a hit is only half the job.', up ? 'face-joyful' : 'inspect');
      c.show = [change('Torpedo value', signed(war0.torpedo), signed(war1.torpedo)), token('torp', 'Torpedo marker')];
      c.patch.torp = true; c.look = { kind: 'torp' };
      return;
    }
    if (/^War Period Transition/.test(t)) {
      var adv = war1.warPeriod !== war0.warPeriod;
      set(c, adv ? 'warn' : 'calm', adv ? 'The war moves on' : 'Same War Period',
        adv ? 'New War Period: other convoys, other escorts, and the enemy hunts us differently.' : 'No change this month.', '');
      c.show = [change('War Period', war0.warPeriod, war1.warPeriod)];
      c.patch.warp = true; c.patch.bases = true; c.look = { kind: 'war' };
      return;
    }
    if (/Procedure \[17\.0\]/.test(t)) {
      set(c, 'warn', cx, 'A new phase of the war opens. The bases on the right of the map change with it.', 'Check which ports are still open.', 'chart-point');
      c.patch.warp = true; c.patch.bases = true; c.look = { kind: 'bases' };
      return;
    }
    if (/Procedure \[5\.0\]/.test(t)) {
      if (/gives up \d+ older boats/.test(res)) {
        var n = Number(/gives up (\d+)/.exec(res)[1]);
        set(c, 'good', 'We are not going home', n + ' older boats leave for training duty. They are not counted as sunk. Ours stays in the fight.',
          'Nothing to do.', 'ceremony-salute');
        c.result = n + ' older boats withdrawn';
        c.show = [{ type: 'boats', count: n, stamp: 'TRAINING', mine: b.sub.name }];
      } else set(c, 'warn', cx, 'New orders from the top. They hold for this week.', 'Only the contacts named here can be engaged where the order applies.');
      c.look = { kind: 'boat' };
      return;
    }
    if (/Procedure \[21\.0\]|Procedure \[21\.24\]/.test(t)) {
      var closed = /no longer|leaves/.test(res);
      set(c, closed ? 'bad' : 'good', closed ? 'A base closes' : 'A base opens',
        closed ? 'We cannot use it any more. A closed base is greyed out on the map.' : 'One more port to refit in, and a shorter trip to some waters.', '', 'chart-point');
      c.show = [stamp(closed ? 'CLOSED' : 'OPEN', closed ? 'bad' : 'good')];
      c.patch.bases = true; c.patch.boat = /boat moves/.test(res); c.look = { kind: 'bases' };
      return;
    }
    if (/Submarine Tenders \[21\.21\]|Procedure \[21\.21\]/.test(t)) {
      set(c, 'good', 'A submarine tender', 'A tender is a floating base: boats can refit far forward instead of sailing all the way home.', '', 'chart-point');
      c.show = [token('tender', 'Submarine tender')];
      c.patch.bases = true; c.look = { kind: 'bases' };
      return;
    }
    if (/^War Event \[5\.2\]/.test(t)) {
      var out = /not your boat/.test(res);
      set(c, out ? 'calm' : 'warn', out ? 'A mission, but not ours' : 'Orders for our boat',
        out ? 'We are too far away or excused. The rest of the fleet handles it.' : 'Headquarters has tasked us. This is where we go this week.',
        out ? 'Carry on with our own patrol.' : 'The marked areas on the map are the order.', out ? 'face-gentle' : 'chart-point');
      return;
    }
    if (/^War Event \[5\.0\]/.test(t)) { set(c, 'warn', 'We may not attack that one', 'Our orders this week rule that contact out.', 'Search again next week.'); return; }

    /* ---------------- port ---------------- */
    if (/^Readying/.test(t)) {
      var ready = /Ready for Sea/.test(res);
      set(c, ready ? 'good' : 'calm', ready ? 'Ready for sea' : 'Refitting at the pier',
        ready ? 'Stores aboard, torpedoes loaded. She can sail.' : 'The crew rests while the yard works.', ready ? 'Next: choose where to patrol.' : '',
        ready ? 'ceremony-salute' : 'inspect');
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Repair \[|^Base Display|^Submarine Tenders \[21\.2\]/.test(t)) {
      var done = /repaired|Pier Side|Ready|Broom/.test(res) && !/no progress/.test(res);
      set(c, /no progress/.test(res) ? 'warn' : done ? 'good' : 'calm', /no progress/.test(res) ? 'No progress in the yard' : /^Repair/.test(t) ? 'Repairs' : 'Back in port',
        /Repair Box/.test(res) ? 'The boat goes up the repair boxes: 3 is worst, 1 is nearly done. One roll a week.' :
        /no progress/.test(res) ? 'The yard could not finish this week. We try again next week.' : 'The boat’s counter moves to its next box on the base panel.',
        '', 'inspect');
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Reinforcements/.test(t)) {
      var back = /Return/.test(cx);
      set(c, back ? 'good' : 'news', back ? 'Back from overhaul' : 'Ordered home for overhaul',
        back ? 'Fresh from the yard and back in the Broom Box.' : 'The fleet’s schedule takes us off the line for a few months.', '', back ? 'ceremony-salute' : 'inspect');
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }

    /* ---------------- at sea ---------------- */
    if (/^Deployment/.test(t)) {
      set(c, 'good', cx, 'We cast off. Watch the boat travel on the map.', '', 'ceremony-salute');
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Transit Movement/.test(t)) {
      set(c, 'calm', 'Our route', 'Each area on the way may spring a surprise: the next rolls check for it.', '', 'chart-point');
      c.show = [{ type: 'areas', names: c.result.split(' → ') }];
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Transit Event \[19\.1\]/.test(t)) {
      var quiet = /no Transit Event/.test(res);
      set(c, quiet ? 'calm' : 'warn', quiet ? 'A quiet passage' : 'Something happened on the way',
        quiet ? 'Nobody found us.' : 'Trouble in transit. The next roll says what.', '', quiet ? 'periscope' : 'sonar-station');
      return;
    }
    if (/^Transit Event Table/.test(t)) {
      var bad = !/No Event/.test(res);
      set(c, bad ? 'bad' : 'calm', 'On the way', bad ? words2(res) : 'A false alarm.', '', bad ? 'sonar-station' : 'periscope');
      if (/Spotted/.test(res)) c.show = [token('spotted', 'Spotted')];
      if (/Sunk|sunk/.test(res)) c.show = [stamp('LOST')];
      if (bad) c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/Procedure \[15\.1\]|Procedure \[19\.11\]|Procedure \[20\.5\]|Procedure \[21\.23\]/.test(t)) {
      var home = /RTB|DONE/.test(res) && !/Patrol side up/.test(res);
      set(c, home ? 'warn' : 'good', home ? 'The move ends' : 'On station',
        home ? 'The boat is done for this week and marked on the map.' : 'We are on patrol. Next week we search these waters.', '', home ? 'face-gentle' : 'periscope');
      if (/RTB/.test(res)) c.show = [token('rtb', 'Return to base')];
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Special Mission Zone|Procedure \[5\.2\]/.test(t)) {
      set(c, 'warn', 'Into the mission zone', 'Close water and no room to hide. Do the job and get out.', '', 'chart-point');
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Area Activity/.test(t)) {
      var hi = /High/.test(res), mod = /Moderate/.test(res), none = !hi && !mod && !/Low/.test(res);
      m = /— (\w+)/.exec(cx);
      set(c, hi ? 'good' : none ? 'calm' : 'news', 'How busy are these waters?',
        hi ? 'Heavy traffic. Better odds of meeting a convoy.' : mod ? 'Some traffic about.' : none ? 'Empty ocean this week.' : 'Thin traffic. A contact is less likely.',
        'The lit box on the area’s chart is our roll.', 'periscope');
      c.title = 'Searching ' + (m ? x.areaName(m[1]) : 'the area');
      c.look = { kind: 'aac' };
      return;
    }
    if (/^Contact Table/.test(t)) {
      var tf = /TF/.test(res), big = /C2/.test(res), small = /C1/.test(res), any = tf || big || small;
      set(c, any ? 'good' : 'calm', any ? 'Contact!' : 'Nothing out there',
        tf ? 'A task force: warships. Rich prizes, sharp escorts.' : big ? 'A large convoy: many targets, more guards.' : small ? 'A small convoy: fewer targets, fewer guards.' : 'No ships sighted this week.',
        any ? 'Next: how the ships line up in four columns.' : '', any ? 'periscope' : 'sonar-station');
      c.show = any ? [token(tf ? 'battle' : 'merchant', tf ? 'Task force' : 'Convoy')] : [];
      return;
    }
    if (/^Engagement Table/.test(t)) {
      set(c, 'news', 'How the convoy lines up', 'The letters are the four columns; each number is how many face-down ships stand there.',
        'You will pick a column next. I will show what each one reaches.', 'chart-point');
      c.title = 'The convoy forms';
      var cols = [];
      res.replace(/([A-D])(\d|-)/g, function (_, col, k) { cols.push({ col: col, n: k === '-' ? 0 : Number(k) }); return _; });
      c.show = cols.length ? [{ type: 'columns', cols: cols }] : [];
      if (cols.length) c.result = cols.reduce(function (n, k) { return n + k.n; }, 0) + ' ships in four columns';
      return;
    }
    if (/^Combat Events|Procedure \[19\.2\]/.test(t)) {
      set(c, /spots|aircraft|troubles|no counterattack/i.test(res) && !/no counterattack/.test(res) ? 'warn' : 'news', 'A surprise in the fight',
        /no counterattack/.test(res) ? 'Luck is with us: the escorts do not strike back this round.' : words2(res), '', 'sonar-station');
      return;
    }
    if (/^Procedure \[14\.12\]/.test(t)) { set(c, 'calm', 'One surprise is enough', 'A second event marker goes back in the cup.', ''); return; }
    if (/^Radar/.test(t)) {
      set(c, 'good', 'Radar helps', 'Radar lets us look away from an escort and reveal something else instead.', '', 'sonar-station');
      return;
    }
    if (/^To-hit/.test(t)) {
      var hit = res === 'HIT', auto = /automatic/.test(res), who = x.ship() || cx;
      set(c, hit ? 'good' : 'bad', hit ? 'Torpedo hit!' : 'Miss',
        hit ? 'It struck. Now the torpedo has to work: the next roll says what it did.' :
        auto ? 'Too few points: that shot could never hit.' : 'The torpedoes ran wide.',
        hit ? '' : 'More attack points on one target means a better chance.', hit ? 'face-joyful' : 'face-sad');
      c.title = (hit ? 'Hit on ' : 'Missed ') + who;
      c.result = hit ? 'HIT' : 'Miss';
      c.show = [{ type: 'ship', unit: x.unit }, stamp(hit ? 'HIT' : 'MISS', hit ? 'good' : 'calm')];
      if (r.target !== null && r.target !== undefined && r.die !== null) c.hint = 'Needed ' + Math.max(0, r.target) + ' or less; rolled ' + r.die + '.' + (c.hint ? ' ' + c.hint : '');
      return;
    }
    if (/^Attack Results|^Enemy Submarines/.test(t)) {
      var was = (b.units || []).filter(function (u) { return u.uid === x.unit; })[0];
      var sunk = /SUNK/i.test(res) || (/damaged/i.test(res) && !!(was && was.damaged)), dmg = !sunk && /damaged/i.test(res), ship = x.ship() || 'the target';
      set(c, sunk ? 'good' : dmg ? 'warn' : 'bad', sunk ? 'She is going down!' : dmg ? 'Damaged, still afloat' : 'A dud',
        sunk ? 'That tonnage is ours. It counts toward your medals.' : dmg ? 'A damaged ship sinks with one more good hit. Its escort value is gone.' : 'The torpedo struck and failed. The Mk-XIV does that.',
        dmg ? 'A Re-Attack could finish it.' : '', sunk ? 'face-laughing' : dmg ? 'face-smug' : 'face-confused');
      c.title = sunk ? ship + ' sunk' : dmg ? ship + ' damaged' : 'No effect on ' + ship;
      c.show = [{ type: 'ship', unit: x.unit }, stamp(sunk ? 'SUNK' : dmg ? 'DAMAGED' : 'DUD', sunk ? 'good' : dmg ? 'warn' : 'calm')];
      if (sunk) c.show.push(change('Your tonnage', num((b.tonnageSunk || war0.mine.tons) * 1000), num((a.tonnageSunk || war1.mine.tons) * 1000)));
      c.patch.fleet = true;
      return;
    }
    if (/^Counterattack Table/.test(t)) {
      var down = /sunk/i.test(res), hurt = /damaged/i.test(res), seen = /spotted/i.test(res), safe = !down && !hurt && !seen;
      set(c, down || hurt ? 'bad' : seen ? 'warn' : 'good', down ? 'We are lost' : hurt ? 'We are hit' : seen ? 'They have found us' : 'They missed us',
        down ? 'The escorts got her.' : hurt ? 'Depth charges did real damage. She needs the yard.' :
        seen ? 'No damage, but a spotted boat gets a stronger counterattack next time (+1).' : 'The depth charges fell wide. Silent running worked.',
        hurt ? 'Think about heading home before a second Damage marker.' : seen ? 'A quiet week clears the marker on most rolls.' : '',
        down ? 'face-sad' : hurt ? 'face-shocked' : seen ? 'face-worried' : 'face-happy');
      c.result = safe ? 'No harm' : x.words(res);
      c.show = down ? [stamp('SUNK')] : hurt ? [token('damaged', 'Damaged')].concat(/rtb/i.test(res) ? [token('rtb', 'Return to base')] : []) :
               seen ? [token('spotted', 'Spotted')] : [stamp('SAFE', 'good')];
      c.patch.boat = !safe;
      return;
    }
    if (/^Procedure \[14\.16\]|^Procedure \[14\.14\]/.test(t)) { set(c, 'warn', 'The attack', words2(res), ''); return; }
    if (/^Submarine Damage/.test(t)) {
      set(c, 'bad', 'How bad is it?', 'The damage level decides how long the yard needs: light, medium or heavy.', 'Repairs start when we reach port.', 'face-worried');
      c.show = [token('damaged', words2(res))]; c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Damaged Submarines/.test(t)) {
      set(c, 'bad', cx, /SUNK|loss/i.test(res) ? 'She cannot survive this.' : 'Two Damage markers: two repair rolls. A third would sink her.',
        /SUNK|loss/i.test(res) ? '' : 'Get home.', 'face-worried');
      c.show = [/SUNK|loss/i.test(res) ? stamp('LOST') : token('damaged2', 'Damaged twice')]; c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Endurance/.test(t)) {
      var rtb = /RTB/.test(res);
      set(c, rtb ? 'warn' : 'good', rtb ? 'Time to go home' : 'We can stay out',
        rtb ? 'Fuel and torpedoes are running low. The Return To Base marker goes on the boat.' : 'Fuel and torpedoes are holding.',
        rtb ? 'Next: the voyage home.' : '', rtb ? 'face-stern' : 'face-happy');
      c.show = rtb ? [token('rtb', 'Return to base')] : [stamp('STAY', 'good')];
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/^Conclude Turn/.test(t)) {
      var gone = /removed/.test(res);
      set(c, gone ? 'good' : 'warn', gone ? 'We have slipped away' : 'They are still looking',
        gone ? 'The Spotted marker comes off.' : 'We stay Spotted: counterattacks are at +1.', gone ? '' : 'Lying low can be wise.', 'periscope');
      c.result = gone ? 'Spotted marker removed' : 'Still spotted';
      c.show = [gone ? stamp('CLEAR', 'good') : token('spotted', 'Still spotted')];
      c.patch.boat = true; c.look = { kind: 'boat' };
      return;
    }
    if (/Super Skipper/.test(cx) || /^Re-Attack/.test(t)) {
      var joins = /joins|third time/.test(res);
      set(c, joins ? 'good' : 'calm', cx, joins ? 'A skipper to remember: it makes this boat better.' : words2(res), '', 'ceremony-salute');
      if (/joins/.test(res)) c.show = [token('skipper', 'Super Skipper')];
      c.patch.boat = true;
      return;
    }
    if (/^Wolfpack|Procedure \[24\./.test(t)) {
      set(c, /disband|leaves|loses/.test(res) ? 'warn' : 'news', 'Wolfpack', words2(res), '', 'sonar-station');
      c.patch.boat = true;
      return;
    }
    if (/^Career/.test(t)) {
      if (/career ends/.test(cx)) { set(c, /Lost/.test(res) ? 'bad' : 'good', 'The career ends', words2(res), '', /Lost/.test(res) ? 'face-sad' : 'ceremony-salute'); return; }
      var parts = x.words(res).split('. ');
      set(c, 'news', 'Your command', parts.slice(1).join('. ') || 'Welcome aboard, Captain.', '', 'ceremony-salute');
      c.result = parts[0];
      return;
    }

    set(c, 'news', null, 'Noted in the log.', '');

    function words2(s) { s = x.words(s).replace(/\s*\[[\d.A-Z ]+\]/g, ''); return s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.'); }
  }

  /* ---- the board as it stands while a card is up ---- */
  function apply(view, patch, after) {
    if (patch.date) view.career.date = after.career.date;
    if (patch.fleet) { view.war.fleet = after.war.fleet; view.war.mine = after.war.mine; }
    if (patch.ultra) view.war.ultra = patch.ultra;
    if (patch.torp) view.war.torpedo = after.war.torpedo;
    if (patch.warp) view.war.warPeriod = after.war.warPeriod;
    if (patch.bases) { view.war.bases = after.war.bases; view.war.tenders = after.war.tenders; view.war.tenderAt = after.war.tenderAt; }
    if (patch.boat) {
      var date = view.career.date, k;
      view.career = {}; for (k in after.career) view.career[k] = after.career[k];
      view.career.date = date;
      view.sub = after.sub; view.area = after.area; view.pack = after.pack; view.smz = after.smz;
    }
    return view;
  }

  root.SWStory = { cards: cards, apply: apply };
}(typeof module !== 'undefined' && module.exports ? module.exports : (this.window || this)));
