// Watches the start of the game, from before its program is read until it is up. Plain old script on purpose: it has to run where
// the game itself cannot, and say so. It keeps a note of the step it is on, so that when a phone closes the page for using too
// much memory (which no page is told about), the next start knows where it stopped and can ask for less. See src/boot.ts.
(function () {
  var KEY = 'boot', SLOW = 30000, STUCK = 90000, EARLY = 120000, SETTLE = 600000;
  // The steps down in src/boot.ts are numbered. What a phone needed is kept from one version of the game to the next, as long as the steps mean the same: when they change, or the game needs much less than it did, this number goes up and everybody starts at the top again.
  var STEPS = 1;
  var WORDS = { code: 'starting the game', map: 'downloading the map', unpack: 'opening the map', graphics: 'starting the graphics', land: 'downloading the scenery', build: 'building the scenery', boat: 'getting the boat ready', play: 'you were playing' };
  var on = [], notes = [], pc = 0, deaths = 0, last = null, begun = false, armed = false, up = false, failed = false, moved = Date.now(), level = '', build = '', why = '', started = Date.now();
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function write(o) { try { if (o) localStorage.setItem(KEY, JSON.stringify(o)); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  function keep(more) { var o = { v: build, s: STEPS, n: deaths, at: Date.now(), pc: pc, on: on.slice(), level: level, why: why, away: document.hidden ? 1 : 0 }, k; for (k in more) o[k] = more[k]; write(o); }
  function el(id) { return document.getElementById(id); }
  /** "while opening the map", or after it was up. */
  function when(list) { return list[0] === 'up' ? 'just after loading' : 'while ' + words(list); }
  function words(list) { return WORDS[list[list.length - 1]] || WORDS.code; }

  /** What the last start left behind. Called once the page is read, before the game runs. */
  function init() {
    if (begun) return; begun = true;
    var s = document.querySelector('script[type=module][src]'), m = s && /-([\w-]+)\.js/.exec(s.src); build = m ? m[1] : 'dev';
    var c = read(); if (c && c.why) notes.push(c.why); if (c && c.s === STEPS) { deaths = c.n || 0; if (!c.left && !c.away && !c.ok) { deaths++; last = { on: c.on || [], pc: c.pc || 0, level: c.level || '' }; } }
    on = ['code']; keep();
    if (last) say('Last time the page closed by itself ' + when(last.on) + '.');
    if (typeof Worker === 'undefined' || typeof DecompressionStream === 'undefined') { fail('code', 'browser too old', 'This browser is too old for the game. On an iPhone it needs iOS 16.4 or newer.'); }
  }
  function say(t) { var n = el('lnote'); if (n) { n.textContent = t || ''; n.hidden = !t; } }
  function system() {
    var u = navigator.userAgent, i = /OS (\d+)[_.](\d+)/.exec(u), b = /(FxiOS|CriOS|EdgiOS|Firefox|Edg|Chrome|Version)\/(\d+)/.exec(u), n = { FxiOS: 'Firefox', CriOS: 'Chrome', EdgiOS: 'Edge', Edg: 'Edge', Version: 'Safari' };
    return (b ? (n[b[1]] || b[1]) + ' ' + b[2] : 'browser unknown') + (/iPhone|iPad/.test(u) && i ? ', iOS ' + i[1] + '.' + i[2] : '') + ', ' + innerWidth + ' by ' + innerHeight;
  }
  /** One short line to read out or send as a picture. */
  function detail() {
    var l = ['Build ' + build, system(), (level || 'no') + ' graphics', 'at ' + (on.join(' and ') || 'the end') + ', ' + pc + '%, ' + Math.round((Date.now() - started) / 1000) + ' s'];
    if (last) l.push('closed at ' + (last.on.join(' and ') || 'code') + ', ' + last.pc + '%, ' + (last.level || 'no') + ' graphics, ' + deaths + (deaths === 1 ? ' time' : ' times'));
    return l.concat(notes.slice(-3)).join('. ');
  }
  function show() { var d = el('ldetail'); if (d) { d.textContent = detail(); d.hidden = false; } }
  function note(e) { var t = String(e && e.message || e || 'unknown').replace(/\s+/g, ' ').slice(0, 140); if (notes.indexOf(t) < 0) notes.push(t); if (notes.length > 6) notes.shift(); return t; }

  /** Stops waiting and says what went wrong. The first reason stands. `lighter` makes the next try ask for less. */
  function fail(step, why, text, lighter) {
    if (failed || up) return; failed = true; if (why) note(why); if (step && on.indexOf(step) < 0) on.push(step);
    var box = el('load'), b = el('lretry'), w = el('lmsg'); if (box) { box.classList.add('err'); } if (w) w.textContent = text || 'Loading stopped while ' + (WORDS[step] || words(on)) + '.';
    show(); keep({ left: 1 }); if (b) { b.hidden = false; b.onclick = function () { if (lighter) boot.lighter(); location.reload(); }; try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); } }
  }
  var boot = window.boot = {
    /** How many times in a row the page closed by itself, so how many steps down it is. */
    get deaths() { init(); return deaths; }, get last() { init(); return last; }, get failed() { return failed; },
    set level(l) { level = l; }, detail: detail, note: note, say: say, fail: fail,
    begin: function (step) { init(); moved = Date.now(); if (on.indexOf(step) < 0) on.push(step); if (!failed && !up) keep(); },
    end: function (step) { moved = Date.now(); on = on.filter(function (s) { return s !== step; }); if (!failed && !up) keep(); },
    at: function (n) { if (n > pc) { pc = n; moved = Date.now(); } },
    /** The program has been read and run through once, so an error from here on is not the end of it. */
    armed: function () { init(); armed = true; boot.end('code'); },
    /** The title is on screen. It still counts for the first ten minutes: that is when a phone short of memory gives up. */
    done: function (told) { if (failed) return; up = true; on = ['up']; pc = 100; keep(); setTimeout(function () { if (up !== 'settled' && on[0] === 'up') { on = ['play']; keep(); } }, EARLY); var b = el('load'); if (last && b) { b.classList.add('eased'); show(); } say(last ? told : ''); setTimeout(function () { if (deaths) keep({ ok: 1 }); else write(null); on = []; up = 'settled'; }, SETTLE); },
    /** About to reload by itself, and why, so that the next start can tell it from a crash. */
    reloading: function (w) { why = w; keep({ left: 1 }); },
    /** The next start asks for less. */
    lighter: function () { deaths = Math.min(3, deaths + 1); keep({ left: 1 }); },
    /** Forgets the closings, for when somebody picks the graphics themselves. */
    forget: function () { deaths = 0; last = null; write(null); },
    /** Too many closings in a row: waits to be asked before it tries again. */
    wait: function () { failed = false; say(''); fail(null, null, 'The page has closed by itself ' + deaths + ' times, last ' + when(last ? last.on : on) + '.'); var b = el('lretry'); if (b) b.onclick = function () { keep({ left: 1, n: Math.max(0, deaths - 1) }); location.reload(); }; }
  };
  addEventListener('error', function (e) {
    var t = e.target; if (t && t !== window && (t.tagName === 'SCRIPT' || (t.tagName === 'LINK' && /stylesheet|modulepreload/.test(t.rel)))) { var f = String(t.src || t.href).split('/').pop(); if (t.tagName === 'SCRIPT') fail('code', 'could not load ' + f); else note('could not load ' + f); return; }
    if (!e.message) return; var at = (e.filename ? ' at ' + String(e.filename).split('/').pop() + ':' + e.lineno : ''); if (!armed && /\/(assets|src)\//.test(e.filename)) fail('code', e.message + at); else note(e.message + at); /* a browser's own scripts run in the page too, and their troubles are not ours */
  }, true);
  addEventListener('unhandledrejection', function (e) { note(e.reason); });
  // Leaving, reloading and looking at something else are not crashes. A page that is closed for want of memory gets none of these.
  function live() { return begun && !failed && up !== 'settled'; }
  addEventListener('pagehide', function () { if (live()) keep({ left: 1 }); });
  addEventListener('pageshow', function (e) { if (e.persisted && live()) keep(); });
  document.addEventListener('visibilitychange', function () { if (live()) { moved = Date.now(); keep(); } });
  document.addEventListener('readystatechange', init);
  setInterval(function () {
    if (!begun || failed || up || document.hidden) return; var q = Date.now() - moved; if (q < SLOW) return;
    say('Still ' + words(on) + '. This is taking longer than usual.'); show(); if (q > STUCK) { var b = el('lretry'); if (b && b.hidden) { b.hidden = false; b.onclick = function () { boot.lighter(); location.reload(); }; } }
  }, 5000);
})();
