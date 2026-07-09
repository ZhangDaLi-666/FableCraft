// ===== audio.js — Web Audio 程序化音效（无音频素材） =====

const Sfx = {
  ctx: null,
  master: null,
  volume: 0.7,
  _noiseBuf: null,

  init() {
    if (Sfx.ctx) return;
    try {
      Sfx.ctx = new (window.AudioContext || window.webkitAudioContext)();
      Sfx.master = Sfx.ctx.createGain();
      Sfx.master.gain.value = Sfx.volume;
      Sfx.master.connect(Sfx.ctx.destination);
      // 预生成白噪声缓冲
      const len = Sfx.ctx.sampleRate * 1.5;
      Sfx._noiseBuf = Sfx.ctx.createBuffer(1, len, Sfx.ctx.sampleRate);
      const d = Sfx._noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { /* 无音频环境 */ }
  },

  setVolume(v) {
    Sfx.volume = v;
    if (Sfx.master) Sfx.master.gain.value = v;
  },

  _noise(dur, freq, vol, pitch, type) {
    const c = Sfx.ctx;
    const src = c.createBufferSource();
    src.buffer = Sfx._noiseBuf;
    src.playbackRate.value = pitch;
    const f = c.createBiquadFilter();
    f.type = type || 'lowpass';
    f.frequency.value = freq * pitch;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(Sfx.master);
    src.start(t, Math.random() * 0.8, dur + 0.05);
    src.stop(t + dur + 0.1);
  },

  _tone(freq, dur, vol, type, slideTo, delay) {
    const c = Sfx.ctx;
    const o = c.createOscillator();
    o.type = type || 'sine';
    const t = c.currentTime + (delay || 0);
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(Sfx.master);
    o.start(t); o.stop(t + dur + 0.05);
  },

  play(name, opts = {}) {
    if (!Sfx.ctx) return;
    if (Sfx.ctx.state === 'suspended') Sfx.ctx.resume();
    const p = (opts.pitch || 1) * (0.94 + Math.random() * 0.12);
    const v = opts.vol !== undefined ? opts.vol : 1;
    let base = name;
    let pm = 1;
    if (name.startsWith('place_')) { base = 'dig_' + name.slice(6); pm = 1.2; }
    const P = p * pm;

    switch (base) {
      case 'dig_stone': Sfx._noise(0.14, 900, 0.5 * v, P); break;
      case 'dig_dirt': case 'dig_grass': Sfx._noise(0.16, 420, 0.45 * v, P); break;
      case 'dig_wood': Sfx._noise(0.1, 600, 0.35 * v, P); Sfx._tone(170 * P, 0.1, 0.25 * v, 'triangle', 90); break;
      case 'dig_sand': case 'dig_snow': Sfx._noise(0.18, 1600, 0.3 * v, P, 'bandpass'); break;
      case 'dig_glass': Sfx._noise(0.12, 3000, 0.3 * v, P, 'highpass'); Sfx._tone(1200 * P, 0.1, 0.12 * v, 'sine', 700); break;
      case 'dig_cloth': Sfx._noise(0.14, 500, 0.28 * v, P); break;
      case 'dig_water': Sfx._noise(0.3, 800, 0.3 * v, P, 'bandpass'); break;
      case 'step': Sfx._noise(0.06, 700, 0.14 * v, P); break;
      case 'hurt': Sfx._tone(240 * P, 0.22, 0.4 * v, 'square', 110 * P); break;
      case 'land': Sfx._noise(0.15, 300, 0.4 * v, P); break;
      case 'eat':
        for (let i = 0; i < 3; i++) setTimeout(() => Sfx.ctx && Sfx._noise(0.08, 900, 0.3 * v, P), i * 130);
        break;
      case 'pop': Sfx._tone(480 * P, 0.1, 0.3 * v, 'sine', 950 * P); break;
      case 'click': Sfx._noise(0.03, 2500, 0.25 * v, P, 'highpass'); break;
      case 'explode':
        Sfx._noise(1.1, 280, 0.9 * v, P);
        Sfx._tone(60 * P, 0.8, 0.6 * v, 'sine', 30);
        break;
      case 'splash': Sfx._noise(0.35, 900, 0.4 * v, P, 'bandpass'); break;
      case 'fuse': Sfx._noise(0.5, 2200, 0.25 * v, P, 'highpass'); break;
      case 'toolbreak': Sfx._noise(0.2, 1200, 0.4 * v, P); Sfx._tone(400 * P, 0.25, 0.3 * v, 'sawtooth', 120); break;
      case 'pig':
        Sfx._tone(320 * P, 0.12, 0.3 * v, 'sawtooth', 260 * P);
        Sfx._tone(280 * P, 0.14, 0.3 * v, 'sawtooth', 200 * P, 0.14);
        break;
      case 'sheep': Sfx._tone(480 * P, 0.4, 0.22 * v, 'sawtooth', 420 * P); break;
      case 'zombie': Sfx._tone(95 * P, 0.6, 0.35 * v, 'sawtooth', 70 * P); break;
      case 'levelup': Sfx._tone(600, 0.1, 0.25 * v, 'sine', 900); Sfx._tone(900, 0.15, 0.25 * v, 'sine', 1200, 0.1); break;
      default: Sfx._noise(0.1, 800, 0.3 * v, P);
    }
  },
};
