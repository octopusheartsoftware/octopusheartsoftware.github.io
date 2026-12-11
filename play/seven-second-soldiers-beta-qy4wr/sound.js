// Short, low sounds made in code. No sustained or high tones (company rule): everything is a
// quick thump or soft noise burst kept under about 1.5 kHz, and quiet. Off until the first tap
// (browsers require that), and a Sound switch in the menu turns them off for good.
(function (root) {
  const Snd = {};
  let ctx = null, master = null, noiseBuf = null;
  Snd.on = localStorage.getItem('sss-sound') !== '0';
  const last = {};

  const wake = () => {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };
  document.addEventListener('pointerdown', wake, { capture: true });

  // A soft noise burst through a low filter.
  const noise = (at, len, freq, gain) => {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(at); src.stop(at + len + 0.02);
  };
  // A short low tone that drops in pitch: a thump.
  const thump = (at, from, to, len, gain) => {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    o.connect(g); g.connect(master);
    o.start(at); o.stop(at + len + 0.02);
  };

  const SOUNDS = {
    shot: (t) => { noise(t, 0.07, 1400, 0.22); thump(t, 160, 70, 0.07, 0.25); },
    pop: (t) => { noise(t, 0.05, 1100, 0.16); thump(t, 200, 110, 0.05, 0.2); },
    blast: (t) => { noise(t, 0.2, 900, 0.34); thump(t, 110, 45, 0.18, 0.4); },
    crack: (t) => { noise(t, 0.09, 1300, 0.3); thump(t, 140, 55, 0.24, 0.42); },
    hit: (t) => { thump(t, 120, 55, 0.12, 0.42); noise(t, 0.05, 700, 0.12); },
    bag: (t) => noise(t, 0.12, 500, 0.22),
    fall: (t) => { thump(t, 90, 40, 0.3, 0.5); noise(t + 0.05, 0.22, 380, 0.2); },
    tap: (t) => thump(t, 240, 180, 0.05, 0.18),
    buy: (t) => { thump(t, 300, 260, 0.06, 0.16); thump(t + 0.06, 400, 340, 0.08, 0.14); },
    sell: (t) => { thump(t, 400, 340, 0.06, 0.14); thump(t + 0.06, 300, 260, 0.08, 0.14); },
    no: (t) => thump(t, 110, 90, 0.12, 0.22),
    go: (t) => { thump(t, 140, 90, 0.12, 0.3); noise(t, 0.08, 600, 0.1); },
    grab: (t) => { [220, 294].forEach((f, i) => thump(t + i * 0.1, f, f * 0.98, 0.22, 0.2)); },
    won: (t) => { [196, 247, 294].forEach((f, i) => thump(t + i * 0.13, f, f * 0.98, 0.32, 0.2)); },
    lost: (t) => { [196, 165, 131].forEach((f, i) => thump(t + i * 0.16, f, f * 0.97, 0.36, 0.2)); },
  };

  // Play a sound; the same sound at most once every 35 ms, so fast forward doesn't pile them up.
  Snd.play = (name) => {
    if (!Snd.on || !ctx || ctx.state !== 'running' || !SOUNDS[name]) return;
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < 0.035) return;
    last[name] = now;
    SOUNDS[name](now + 0.005);
  };

  Snd.set = (on) => { Snd.on = on; localStorage.setItem('sss-sound', on ? '1' : '0'); if (on) wake(); };

  root.Snd = Snd;
})(this);
