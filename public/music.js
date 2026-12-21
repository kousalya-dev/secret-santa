// Soft original background music, synthesised with Web Audio (no audio files). Starts on the first tap, with a mute button.
(function () {
  'use strict';
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  var KEY = 'ss:music', E = 0.36; // eighth-note length in seconds
  var CH = [
    { pad: [48, 52, 55, 60], mel: [72, 76, 79, 84] },
    { pad: [45, 52, 57, 60], mel: [69, 72, 76, 81] },
    { pad: [41, 48, 53, 57], mel: [72, 77, 81, 84] },
    { pad: [43, 50, 55, 59], mel: [71, 74, 79, 83] }
  ];
  var PAT = [0, 1, 2, 3, 2, 1, 3, 2];
  var ctx = null, master = null, send = null, timer = null, on = false, started = false, next = 0, step = 0;

  function pref() { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } }
  function save(v) { try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch (e) {} }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function bell(m, t) {
    var f = hz(m), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    g.connect(master); g.connect(send);
    [[f, 1], [f * 2.76, 0.18]].forEach(function (p) {
      var o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = p[0]; og.gain.value = p[1];
      o.connect(og); og.connect(g); o.start(t); o.stop(t + 1.8);
    });
  }

  function pad(notes, t, dur) {
    var lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 800;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.9);
    g.gain.setValueAtTime(0.05, t + dur - 0.2);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.8);
    lp.connect(g); g.connect(master);
    notes.forEach(function (m, i) {
      var o = ctx.createOscillator();
      o.type = 'triangle'; o.frequency.value = hz(m); o.detune.value = (i % 2 ? 5 : -5);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.9);
    });
  }

  function tick() {
    if (!ctx) return;
    while (next < ctx.currentTime + 0.5) {
      var s = step % 8, c = CH[Math.floor(step / 8) % CH.length];
      if (s === 0) pad(c.pad, next, 8 * E);
      if (Math.random() > 0.18) bell(c.mel[PAT[s]], next);
      next += E; step++;
    }
  }

  function build() {
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    var d = ctx.createDelay(1), fb = ctx.createGain(); send = ctx.createGain();
    d.delayTime.value = E * 2; fb.gain.value = 0.35; send.gain.value = 0.35;
    send.connect(d); d.connect(fb); fb.connect(d); d.connect(master);
  }

  function start() {
    if (!ctx) build();
    ctx.resume();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.7, ctx.currentTime + 2);
    if (!timer) { next = ctx.currentTime + 0.1; timer = setInterval(tick, 120); }
    on = true; started = true; ui();
  }

  function stop() {
    on = false; ui();
    if (!ctx) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
    setTimeout(function () { if (!on) { clearInterval(timer); timer = null; ctx.suspend(); } }, 500);
  }

  var btn = document.createElement('button');
  btn.id = 'music-btn'; btn.type = 'button';
  function ui() {
    var wait = pref() && !started;
    btn.textContent = on ? '🔊' : wait ? '🎵' : '🔇';
    btn.className = wait ? 'wait' : '';
    btn.setAttribute('aria-label', on ? 'Mute music' : 'Play music');
    btn.title = wait ? 'Tap anywhere to start music' : on ? 'Mute music' : 'Play music';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  btn.onclick = function () { if (on) { save(false); stop(); } else { save(true); start(); } };
  ui();
  document.body.append(btn);

  function first(e) {
    if (started || (e.target && e.target.closest && e.target.closest('#music-btn'))) return;
    if (pref()) start();
  }
  ['pointerdown', 'touchend', 'keydown'].forEach(function (n) { document.addEventListener(n, first, true); });

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else if (on) ctx.resume();
  });
  window.ssMusic = { get playing() { return on && ctx && ctx.state === 'running'; } };
})();
