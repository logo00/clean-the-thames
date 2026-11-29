// All sound is synthesised with the Web Audio API: no audio files.
// Ambience: a faint river murmur, the occasional gentle wash of a wave (more likely near the
// water's edge), a low city hum, gulls, and soft rain when it drizzles.
// Effects: footsteps (crunchy on gravel, squelchy on mud), pickups, finds, the bin.
const MUTE_KEY = 'clean-the-thames:muted';

export function createAudio() {
  let ctx = null, master = null, waterGain = null, noiseBuf = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* ignore */ }
  let nextGull = 6;
  let nextWave = 10;
  let rainGain = null;

  function noiseBuffer() {
    const len = ctx.sampleRate * 2;
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function loopNoise() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.start();
    return src;
  }

  function start() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    noiseBuf = noiseBuffer();

    // lapping water: band-passed noise swelling with a slow wave rhythm
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass'; wf.frequency.value = 520; wf.Q.value = 0.6;
    waterGain = ctx.createGain();
    waterGain.gain.value = 0.012;
    const swell = ctx.createGain();
    swell.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.16;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.2;
    lfo.connect(lfoAmt).connect(swell.gain);
    lfo.start();
    loopNoise().connect(wf).connect(swell).connect(waterGain).connect(master);

    // distant city hum
    const hf = ctx.createBiquadFilter();
    hf.type = 'lowpass'; hf.frequency.value = 160;
    const hg = ctx.createGain();
    hg.gain.value = 0.07;
    loopNoise().connect(hf).connect(hg).connect(master);

    // soft rain patter, silent until it drizzles
    const rf = ctx.createBiquadFilter();
    rf.type = 'highpass'; rf.frequency.value = 2500;
    rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    loopNoise().connect(rf).connect(rainGain).connect(master);
  }
  // browsers only allow sound after the player interacts
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, start, { once: false, passive: true });

  const now = () => ctx.currentTime;

  function burst({ dur = 0.08, type = 'bandpass', freq = 2000, q = 1, gain = 0.2, pan = 0 }) {
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    const t = now();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(f).connect(g);
    if (p) { p.pan.value = pan; g.connect(p).connect(master); } else g.connect(master);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }
  function tone({ freq = 880, to = null, dur = 0.3, type = 'sine', gain = 0.15, delay = 0, pan = 0 }) {
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.type = type;
    const t = now() + delay;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(g);
    if (p) { p.pan.value = pan; g.connect(p).connect(master); } else g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** One slow wash of a wave up the beach and back. */
  function wave(level) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    const t = now();
    f.frequency.setValueAtTime(400, t);
    f.frequency.linearRampToValueAtTime(1400, t + 1.1);
    f.frequency.linearRampToValueAtTime(300, t + 3.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 1.5, 3.6);
  }

  function gull() {
    const pan = Math.random() * 1.6 - 0.8;
    const calls = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < calls; i++) {
      const f = 1500 + Math.random() * 500;
      tone({ freq: f, to: f * 0.62, dur: 0.22 + Math.random() * 0.1, type: 'sawtooth', gain: 0.025, delay: i * 0.3, pan });
    }
  }

  return {
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* ignore */ }
      if (master) master.gain.value = m ? 0 : 0.8;
    },
    /**
     * Per frame. nearWater (0..1): how close the water's edge is. rain (0..1): drizzle strength.
     * Waves are occasional: every 15–40 s, and only really audible near the edge.
     */
    update(dt, nearWater, rain = 0) {
      if (!ctx) return;
      waterGain.gain.setTargetAtTime(0.006 + 0.012 * nearWater, now(), 0.8);
      if (rainGain) rainGain.gain.setTargetAtTime(rain * 0.05, now(), 1.5);
      nextWave -= dt;
      if (nextWave <= 0) {
        if (nearWater > 0.15) wave(0.02 + 0.07 * nearWater);
        nextWave = 15 + Math.random() * 25;
      }
      nextGull -= dt;
      if (nextGull <= 0) { gull(); nextGull = 8 + Math.random() * 20; }
    },
    /** A boat's wake breaking on the beach. */
    wake(amp) { if (ctx) wave(Math.min(0.12, 0.03 + amp * 0.3)); },
    step(onMud) {
      if (onMud) burst({ dur: 0.12, type: 'lowpass', freq: 420, q: 2, gain: 0.25 });
      else burst({ dur: 0.07, type: 'highpass', freq: 1800 + Math.random() * 800, q: 0.7, gain: 0.12 });
    },
    pickup(kind) {
      burst({ dur: 0.14, type: 'bandpass', freq: 2600, q: 0.8, gain: 0.18 });
      if (kind === 'can' || kind === 'glass') tone({ freq: kind === 'can' ? 1900 : 2600, dur: 0.25, type: 'triangle', gain: 0.06 });
    },
    glint() { tone({ freq: 1320, dur: 0.4, type: 'sine', gain: 0.07 }); tone({ freq: 1760, dur: 0.5, type: 'sine', gain: 0.05, delay: 0.09 }); },
    /**
     * Whistle or hum a little made-up tune: a short pentatonic phrase that wanders and comes home.
     * Whistling is a high, breathy sine with vibrato and slides between notes; humming is a soft,
     * low, muffled tone. Returns the length in seconds.
     */
    tune(kind = 'whistle') {
      if (!ctx) return 0;
      const whistle = kind === 'whistle';
      const SCALE = [0, 2, 4, 7, 9, 12, 14, 16]; // major pentatonic, a bit over an octave
      const root = whistle ? 880 + Math.random() * 300 : 150 + Math.random() * 60;
      const n = 6 + Math.floor(Math.random() * 6);
      let step = Math.floor(Math.random() * 4);
      const notes = [];
      for (let i = 0; i < n; i++) {
        if (i === n - 1) step = Math.random() < 0.5 ? 0 : 5; // end on the home note
        else step = Math.max(0, Math.min(SCALE.length - 1, step + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)]));
        const long = i === n - 1 || Math.random() < 0.25;
        notes.push({ f: root * 2 ** (SCALE[step] / 12), d: (long ? 0.42 : 0.2) * (whistle ? 1 : 1.25) });
      }
      const t0 = now() + 0.05;
      const total = notes.reduce((t, x) => t + x.d, 0);
      const o = ctx.createOscillator();
      o.type = whistle ? 'sine' : 'triangle';
      // vibrato
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = whistle ? 5.5 : 4;
      lfoGain.gain.value = whistle ? 9 : 1.5;
      lfo.connect(lfoGain).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = whistle ? 6000 : 700; // humming is muffled, through closed lips
      let t = t0;
      const peak = whistle ? 0.06 : 0.12;
      for (const x of notes) {
        o.frequency.setTargetAtTime(x.f, t, whistle ? 0.025 : 0.04); // slide into each note
        g.gain.setTargetAtTime(peak, t, 0.02);
        g.gain.setTargetAtTime(peak * 0.55, t + x.d * 0.7, 0.03); // slight dip between notes
        t += x.d;
      }
      g.gain.setTargetAtTime(0.0001, t, 0.06);
      o.frequency.setValueAtTime(notes[0].f, t0);
      o.connect(filter).connect(g).connect(master);
      if (whistle) {
        // a little breath noise under the whistle
        const b = ctx.createBufferSource();
        b.buffer = noiseBuf;
        const bf = ctx.createBiquadFilter();
        bf.type = 'bandpass'; bf.frequency.value = root * 1.5; bf.Q.value = 2;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.0001, t0);
        bg.gain.setTargetAtTime(0.012, t0, 0.05);
        bg.gain.setTargetAtTime(0.0001, t, 0.06);
        b.connect(bf).connect(bg).connect(master);
        b.start(t0); b.stop(t + 0.4);
      }
      o.start(t0); lfo.start(t0);
      o.stop(t + 0.4); lfo.stop(t + 0.4);
      return total;
    },
    /** A find jingle that grows with rarity (level 0 ordinary … 4 the rarest). */
    find(tier, level = null) {
      const base = { everyday: 523, georgian: 587, elizabethan: 659, medieval: 698, roman: 784 }[tier] || 523;
      const L = level ?? ({ georgian: 1, elizabethan: 2, medieval: 3, roman: 4 }[tier] || 0);
      [1, 1.25, 1.5, 2].forEach((m, i) => tone({ freq: base * m, dur: 0.6, type: 'triangle', gain: 0.07, delay: i * 0.11 }));
      if (L >= 1) {
        // a shimmer of high bells
        for (let i = 0; i < 4 + L * 2; i++) tone({ freq: base * 4 * [1, 1.25, 1.5, 2][i % 4], dur: 0.9, type: 'sine', gain: 0.025, delay: 0.45 + i * 0.07, pan: (i % 2 ? 0.5 : -0.5) });
      }
      if (L >= 2) {
        // a second, higher arpeggio with long bell decay
        [2, 2.5, 3, 4].forEach((m, i) => tone({ freq: base * m, dur: 1.6, type: 'sine', gain: 0.05, delay: 0.9 + i * 0.13 }));
      }
      if (L >= 3) {
        // a low swelling chord underneath
        for (const m of [0.5, 0.75, 1]) tone({ freq: base * m, dur: 2.6, type: 'triangle', gain: 0.045, delay: 0.2 });
      }
      if (L >= 4) {
        // a small fanfare: I – IV – V – I, with drum hits
        const chords = [[1, 1.25, 1.5], [1.333, 1.667, 2], [1.5, 1.875, 2.25], [2, 2.5, 3]];
        chords.forEach((c, k) => {
          for (const m of c) tone({ freq: base * m * 0.5, dur: k === 3 ? 2.2 : 0.55, type: 'sawtooth', gain: 0.03, delay: 1.6 + k * 0.5 });
          tone({ freq: 90, to: 45, dur: 0.35, type: 'sine', gain: 0.25, delay: 1.6 + k * 0.5 });
        });
      }
    },
    bin() {
      tone({ freq: 110, to: 60, dur: 0.3, type: 'sine', gain: 0.25 });
      burst({ dur: 0.35, type: 'bandpass', freq: 900, q: 0.6, gain: 0.15 });
    },
    full() { tone({ freq: 220, dur: 0.18, type: 'square', gain: 0.04 }); tone({ freq: 196, dur: 0.22, type: 'square', gain: 0.04, delay: 0.16 }); },
  };
}
