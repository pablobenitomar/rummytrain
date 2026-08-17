(function () {
  'use strict';

  var ctx = null;
  var master = null;
  var primed = false;

  function ensureCtx() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
    return ctx;
  }

  function prime() {
    var c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
  }

  function init() {
    if (primed || typeof document === 'undefined') return;
    primed = true;
    ['pointerdown', 'click', 'keydown'].forEach(function (evt) {
      document.addEventListener(evt, prime, { once: true, passive: true });
    });
  }

  init();

  function tone(freq, t0, dur, type, vol, glideTo) {
    if (!ctx) return;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  function noiseBurst(t0, dur, vol) {
    if (!ctx) return;
    var len = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(g);
    g.connect(master);
    src.start(t0);
  }

  function play(kind) {
    var c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    var t = c.currentTime + 0.01;

    if (kind === 'place') {
      tone(340, t, 0.06, 'triangle', 0.22, 260);
      noiseBurst(t, 0.03, 0.08);
    } else if (kind === 'lift') {
      tone(240, t, 0.07, 'triangle', 0.14, 200);
      tone(140, t + 0.03, 0.08, 'sine', 0.1, 110);
    } else if (kind === 'error') {
      tone(160, t, 0.16, 'sawtooth', 0.08, 120);
      tone(110, t + 0.07, 0.2, 'sawtooth', 0.06, 90);
    } else if (kind === 'win') {
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], t + i * 0.13, 0.42, 'triangle', 0.18);
        tone(notes[i] * 2, t + i * 0.13, 0.28, 'sine', 0.06);
      }
      noiseBurst(t, 0.5, 0.05);
    }
  }

  var api = {
    play: play,
    _dbg: function () { return ctx ? ctx.state : 'uninitialized'; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Sound = api;
})();
