// All sound is synthesised with the Web Audio API: no audio files.
// Ambience: a faint river murmur, the occasional gentle wash of a wave (more likely near the
// water's edge), a low city hum, gulls, and soft rain when it drizzles.
// Effects: footsteps (mostly squelchy, with the odd crunch on gravel), pickups, finds, the bin, tunes.
const MUTE_KEY = 'clean-the-thames:muted';

// Public-domain tunes for whistling and humming: [MIDI note, beats]. Openings only.
const TUNES = [
  { name: 'London Bridge Is Falling Down', bpm: 120, notes: [[67, 1.5], [69, 0.5], [67, 1], [65, 1], [64, 1], [65, 1], [67, 2], [62, 1], [64, 1], [65, 2], [64, 1], [65, 1], [67, 2],
    [67, 1.5], [69, 0.5], [67, 1], [65, 1], [64, 1], [65, 1], [67, 2], [62, 2], [67, 2], [64, 1], [60, 3]] },
  { name: 'Greensleeves', bpm: 160, notes: [[69, 1], [72, 2], [74, 1], [76, 1.5], [77, 0.5], [76, 1], [74, 2], [71, 1], [67, 1.5], [69, 0.5], [71, 1], [72, 2], [69, 1],
    [69, 1.5], [68, 0.5], [69, 1], [71, 2], [68, 1], [64, 3]] },
  { name: 'What Shall We Do with the Drunken Sailor', bpm: 104, notes: [
    [69, 0.5], [69, 0.25], [69, 0.25], [69, 0.5], [69, 0.25], [69, 0.25], [69, 0.5], [62, 0.5], [65, 0.5], [69, 0.5],
    [67, 0.5], [67, 0.25], [67, 0.25], [67, 0.5], [67, 0.25], [67, 0.25], [67, 0.5], [60, 0.5], [64, 0.5], [67, 0.5],
    [69, 0.5], [69, 0.25], [69, 0.25], [69, 0.5], [69, 0.25], [69, 0.25], [69, 0.5], [71, 0.5], [72, 0.5], [74, 0.5],
    [72, 0.5], [69, 0.5], [67, 0.5], [64, 0.5], [62, 1], [62, 1]] },
  { name: 'Daisy Bell', bpm: 200, notes: [[79, 3], [76, 3], [72, 3], [67, 3], [69, 1], [71, 1], [72, 1], [69, 2], [72, 1], [67, 6],
    [74, 3], [79, 3], [76, 3], [72, 3], [69, 1], [71, 1], [72, 1], [74, 2], [76, 1], [74, 6]] },
  { name: 'God Save the King', bpm: 88, notes: [[67, 1], [67, 1], [69, 1], [66, 1.5], [67, 0.5], [69, 1], [71, 1], [71, 1], [72, 1], [71, 1.5], [69, 0.5], [67, 1],
    [69, 1], [67, 1], [66, 1], [67, 3]] },
  { name: 'the Westminster Chimes', bpm: 84, notes: [[68, 1], [66, 1], [64, 1], [59, 2], [64, 1], [68, 1], [66, 1], [59, 2],
    [64, 1], [66, 1], [68, 1], [64, 2], [68, 1], [64, 1], [66, 1], [59, 2]] },
  { name: 'Hot Cross Buns', bpm: 112, notes: [[64, 1], [62, 1], [60, 2], [64, 1], [62, 1], [60, 2],
    [60, 0.5], [60, 0.5], [60, 0.5], [60, 0.5], [62, 0.5], [62, 0.5], [62, 0.5], [62, 0.5], [64, 1], [62, 1], [60, 2]] },
  { name: 'Twinkle, Twinkle, Little Star', bpm: 112, notes: [[60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2], [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2]] },
  { name: 'Auld Lang Syne', bpm: 96, notes: [[60, 1], [65, 1.5], [65, 0.5], [65, 1], [69, 1], [67, 1.5], [65, 0.5], [67, 1], [69, 0.5], [67, 0.5],
    [65, 1.5], [65, 0.5], [69, 1], [72, 1], [74, 3]] },
];
for (const t of TUNES) t.mean = t.notes.reduce((s, [m]) => s + m, 0) / t.notes.length;

export function createAudio() {
  let ctx = null, master = null, waterGain = null, noiseBuf = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* ignore */ }
  let nextGull = 6;
  let nextWave = 10;
  let rainGain = null;
  let trafficGain = null, trainGain = null, hum = null;
  let place = { traffic: 0, train: 0, rowing: 0 };
  let nextCoach = 6;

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
    // iOS Safari: only certain gestures can start audio, a suspended context must be resumed from
    // one, and Web Audio is silenced by the ring/silent switch unless the page plays as media.
    if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iOS */ }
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
    hum = hg;
    loopNoise().connect(hf).connect(hg).connect(master);

    // road traffic: a busier, brighter rumble in the middle of town and near the road bridges
    const tf = ctx.createBiquadFilter();
    tf.type = 'bandpass'; tf.frequency.value = 340; tf.Q.value = 0.5;
    trafficGain = ctx.createGain();
    trafficGain.gain.value = 0;
    const surge = ctx.createGain(); // cars coming and going
    surge.gain.value = 0.7;
    const sl = ctx.createOscillator(); sl.frequency.value = 0.09;
    const sa = ctx.createGain(); sa.gain.value = 0.3;
    sl.connect(sa).connect(surge.gain); sl.start();
    loopNoise().connect(tf).connect(surge).connect(trafficGain).connect(master);

    // a train crossing a railway bridge: deep rumble with the clatter of wheels over rail joints
    const trf = ctx.createBiquadFilter();
    trf.type = 'lowpass'; trf.frequency.value = 220; trf.Q.value = 1.2;
    const clat = ctx.createGain(); clat.gain.value = 0.65;
    const cl = ctx.createOscillator(); cl.type = 'square'; cl.frequency.value = 3.2;
    const ca = ctx.createGain(); ca.gain.value = 0.35;
    cl.connect(ca).connect(clat.gain); cl.start();
    trainGain = ctx.createGain();
    trainGain.gain.value = 0;
    loopNoise().connect(trf).connect(clat).connect(trainGain).connect(master);

    // soft rain patter, silent until it drizzles
    const rf = ctx.createBiquadFilter();
    rf.type = 'highpass'; rf.frequency.value = 2500;
    rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    loopNoise().connect(rf).connect(rainGain).connect(master);
  }
  /**
   * A rowing coach calling through a megaphone from a launch: a few muffled, buzzy syllables
   * ("Ready... row!", "Long and strong!"), heard across the water.
   */
  function coach() {
    const t0 = now();
    const n = 2 + Math.floor(Math.random() * 3);
    const pan = (Math.random() - 0.5) * 1.2;
    let t = t0;
    for (let i = 0; i < n; i++) {
      const dur = 0.16 + Math.random() * 0.22;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f0 = 150 + Math.random() * 60;
      o.frequency.setValueAtTime(f0 * (i === n - 1 ? 1.25 : 1), t);
      o.frequency.linearRampToValueAtTime(f0 * (i === n - 1 ? 0.85 : 1.05), t + dur);
      const bp = ctx.createBiquadFilter(); // the tinny horn of a megaphone
      bp.type = 'bandpass'; bp.frequency.value = 1100 + Math.random() * 400; bp.Q.value = 2.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.03);
      g.gain.setValueAtTime(0.05, t + dur - 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      o.connect(bp).connect(g);
      if (p) { p.pan.value = pan; g.connect(p).connect(master); } else g.connect(master);
      o.start(t); o.stop(t + dur + 0.05);
      t += dur + (i === n - 2 ? 0.35 : 0.08);
    }
  }
  // browsers only allow sound after the player interacts
  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchstart', 'touchend', 'click']) window.addEventListener(ev, unlock, { once: false, passive: true });
  // coming back to the tab (or the phone waking up) suspends the context on iOS: pick it up again
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
  let unlocked = false;
  function unlock() {
    start();
    if (!ctx || unlocked) return;
    if (ctx.state === 'running') {
      unlocked = true;
      // a silent blip through an <audio> element switches iOS into "media playback" mode, so the
      // game is still heard when the phone's silent switch is on (for versions without audioSession)
      try {
        const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=');
        a.setAttribute('playsinline', '');
        a.play().catch(() => {});
      } catch { /* ignore */ }
      // and play an empty buffer through Web Audio itself, the classic unlock
      const b = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(ctx.destination);
      src.start(0);
    }
  }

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
      // sound of the place
      trafficGain.gain.setTargetAtTime(place.traffic * 0.05, now(), 1.5);
      hum.gain.setTargetAtTime(0.05 + place.traffic * 0.04, now(), 2);
      trainGain.gain.setTargetAtTime(place.train * 0.22, now(), 0.6);
      if (place.rowing > 0) {
        nextCoach -= dt;
        if (nextCoach <= 0) { coach(); nextCoach = 7 + Math.random() * 14; }
      }
    },
    /** What's around: traffic (0..1), a train on a nearby bridge (0..1), rowing crews out (0/1). */
    setPlace(p) { place = p; },
    /** A boat's wake breaking on the beach. */
    wake(amp) { if (ctx) wave(Math.min(0.12, 0.03 + amp * 0.3)); },
    /** A footstep: a soft wet squelch in the mud, or (onMud false) a low crunch of gravel. */
    step(onMud) {
      if (!ctx) return;
      const t = now();
      const pan = (Math.random() - 0.5) * 0.3;
      if (onMud) {
        // squelch: muffled noise whose filter closes as the boot sinks in, then a little suck as it lifts
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = 4 + Math.random() * 3;
        const top = 700 + Math.random() * 300;
        f.frequency.setValueAtTime(top, t);
        f.frequency.exponentialRampToValueAtTime(160, t + 0.16);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.32, t + 0.025); // soft onset, not a click
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        src.connect(f).connect(g).connect(master);
        src.start(t, Math.random() * 1.5, 0.25);
        // the suck of the boot pulling free: a short rising, resonant blip
        const s2 = ctx.createBufferSource();
        s2.buffer = noiseBuf;
        const f2 = ctx.createBiquadFilter();
        f2.type = 'bandpass';
        f2.Q.value = 9;
        const t2 = t + 0.11 + Math.random() * 0.04;
        f2.frequency.setValueAtTime(320, t2);
        f2.frequency.exponentialRampToValueAtTime(620 + Math.random() * 200, t2 + 0.07);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.0001, t2);
        g2.gain.exponentialRampToValueAtTime(0.22 * (0.5 + Math.random() * 0.5), t2 + 0.015);
        g2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.08);
        s2.connect(f2).connect(g2).connect(master);
        s2.start(t2, Math.random() * 1.5, 0.1);
      } else {
        // crunch: a quick cluster of small, mid-pitched grains over a dull thud (no hiss)
        burst({ dur: 0.07, type: 'lowpass', freq: 260, q: 1, gain: 0.22, pan });
        const n = 4 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          const f = ctx.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = 700 + Math.random() * 900;
          f.Q.value = 2.5;
          const g = ctx.createGain();
          const ti = t + i * (0.01 + Math.random() * 0.014);
          g.gain.setValueAtTime(0.0001, ti);
          g.gain.exponentialRampToValueAtTime(0.09 + Math.random() * 0.06, ti + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, ti + 0.03);
          src.connect(f).connect(g).connect(master);
          src.start(ti, Math.random() * 1.5, 0.04);
        }
      }
    },
    pickup(kind) {
      burst({ dur: 0.14, type: 'bandpass', freq: 2600, q: 0.8, gain: 0.18 });
      if (kind === 'can' || kind === 'glass') tone({ freq: kind === 'can' ? 1900 : 2600, dur: 0.25, type: 'triangle', gain: 0.06 });
    },
    glint() { tone({ freq: 1320, dur: 0.4, type: 'sine', gain: 0.07 }); tone({ freq: 1760, dur: 0.5, type: 'sine', gain: 0.05, delay: 0.09 }); },
    /**
     * Whistle or hum the opening of a well-known public-domain tune (traditional songs, nursery
     * rhymes, and pieces whose composers died long ago). Whistling is a high, breathy sine with
     * vibrato and slides between notes; humming is soft, low and muffled.
     * Returns { len (seconds), name }, or null before the audio has started.
     */
    tune(kind = 'whistle', pick = null, voice = 'other') {
      if (!ctx) return null;
      const whistle = kind === 'whistle';
      const T = pick ? TUNES.find((t) => t.name === pick) || TUNES[0] : TUNES[Math.floor(Math.random() * TUNES.length)];
      // whistled high; hummed in the character's own range (higher for a woman's voice)
      const humAt = { woman: 60, other: 55, man: 49 }[voice] ?? 55;
      const shift = Math.round((whistle ? 83 : humAt) - T.mean);
      const beat = (60 / T.bpm) * (whistle ? 1 : 1.12);
      const notes = T.notes.map(([m, b]) => ({ f: 440 * 2 ** ((m + shift - 69) / 12), d: b * beat }));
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
        bf.type = 'bandpass'; bf.frequency.value = notes[0].f * 1.5; bf.Q.value = 2;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.0001, t0);
        bg.gain.setTargetAtTime(0.012, t0, 0.05);
        bg.gain.setTargetAtTime(0.0001, t, 0.06);
        b.connect(bf).connect(bg).connect(master);
        b.start(t0); b.stop(t + 0.4);
      }
      o.start(t0); lfo.start(t0);
      o.stop(t + 0.4); lfo.stop(t + 0.4);
      return { len: total, name: T.name };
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
