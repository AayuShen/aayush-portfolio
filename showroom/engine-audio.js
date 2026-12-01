/* A synthesised V8 for the showroom (Web Audio, no sound files).
   A cross-plane V8 fires 4 times per crank revolution, so the "note" is rpm/15 Hz;
   the uneven firing adds a half-order burble that is strongest at idle. */

export function createEngineAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();

  const master = ctx.createGain();
  master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
  master.connect(comp).connect(ctx.destination);

  // soft saturation gives the exhaust its growl
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(2.4 * x) / Math.tanh(2.4); }
  shaper.curve = curve;
  shaper.oversample = '2x';

  const tone = ctx.createBiquadFilter();       // muffler: opens up with throttle
  tone.type = 'lowpass'; tone.frequency.value = 520; tone.Q.value = 0.9;
  const body = ctx.createBiquadFilter();       // chassis resonance
  body.type = 'peaking'; body.frequency.value = 140; body.gain.value = 5; body.Q.value = 1.1;

  const burble = ctx.createGain();             // amplitude wobble at half order
  burble.gain.value = 1;
  shaper.connect(tone).connect(body).connect(burble).connect(master);

  const mk = (type, gain) => {
    const o = ctx.createOscillator(); o.type = type;
    const g = ctx.createGain(); g.gain.value = gain;
    o.connect(g).connect(shaper); o.start();
    return { o, g };
  };
  const fire = mk('sawtooth', 0.42);           // firing order
  const half = mk('square', 0.2);              // cross-plane lump
  const second = mk('sawtooth', 0.12);         // 2nd harmonic bite
  const sub = mk('sine', 0.35);                // crank thump

  // burble LFO
  const lfo = ctx.createOscillator(); lfo.type = 'sine';
  const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0.35;
  lfo.connect(lfoDepth).connect(burble.gain); lfo.start();

  // intake / exhaust rush
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(); noise.buffer = noiseBuf; noise.loop = true;
  const nBand = ctx.createBiquadFilter(); nBand.type = 'bandpass'; nBand.Q.value = 0.8; nBand.frequency.value = 300;
  const nGain = ctx.createGain(); nGain.gain.value = 0.02;
  noise.connect(nBand).connect(nGain).connect(master); noise.start();

  let muted = false, running = false, level = 0.55;
  const set = (p, v, tc = 0.05) => p.setTargetAtTime(v, ctx.currentTime, tc);

  function setRpm(rpm, throttle) {
    const f = rpm / 15;
    set(fire.o.frequency, f, 0.04);
    set(half.o.frequency, f / 2, 0.04);
    set(second.o.frequency, f * 2, 0.04);
    set(sub.o.frequency, f / 2, 0.04);
    set(lfo.frequency, f / 4, 0.05);
    const idleness = Math.max(0, 1 - (rpm - 800) / 2600);
    set(lfoDepth.gain, 0.08 + 0.32 * idleness, 0.08);
    set(half.g.gain, 0.08 + 0.18 * idleness, 0.08);
    set(tone.frequency, 480 + rpm * 0.32 + throttle * 1500, 0.05);
    set(nBand.frequency, 180 + rpm * 0.18, 0.05);
    set(nGain.gain, 0.012 + throttle * 0.05 + (rpm / 7000) * 0.03, 0.06);
    if (running && !muted) set(master.gain, level * (0.62 + 0.38 * throttle + 0.15 * (rpm / 7000)), 0.06);
  }

  // the starter whirr, then the engine catches and flares
  function ignite() {
    ctx.resume();
    const t = ctx.currentTime;
    const st = ctx.createOscillator(); st.type = 'sawtooth';
    st.frequency.setValueAtTime(34, t); st.frequency.linearRampToValueAtTime(52, t + 0.55);
    const sg = ctx.createGain(); sg.gain.setValueAtTime(0, t);
    sg.gain.linearRampToValueAtTime(muted ? 0 : 0.18, t + 0.06);
    sg.gain.setValueAtTime(muted ? 0 : 0.18, t + 0.5);
    sg.gain.linearRampToValueAtTime(0, t + 0.62);
    const sf = ctx.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 700;
    st.connect(sf).connect(sg).connect(master.context.destination);
    st.start(t); st.stop(t + 0.7);
    running = true;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(0, t);
    master.gain.setValueAtTime(0, t + 0.5);
    master.gain.linearRampToValueAtTime(muted ? 0 : level, t + 0.62);
  }

  function stop() {
    running = false;
    set(master.gain, 0, 0.12);
  }

  function setMuted(m) {
    muted = m;
    if (m) set(master.gain, 0, 0.03);
    else if (running) set(master.gain, level * 0.7, 0.05);
  }

  function suspend() { if (ctx.state === 'running') ctx.suspend(); }
  function resume() { if (running && ctx.state === 'suspended') ctx.resume(); }
  function dispose() { try { ctx.close(); } catch (e) { /* already closed */ } }

  return { ignite, stop, setRpm, setMuted, suspend, resume, dispose, get muted() { return muted; } };
}
