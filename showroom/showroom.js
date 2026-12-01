/* GearShift hero (P/07): an interactive 3D Aston Martin Vantage configurator.
   Loads lazily as the page approaches, renders only while visible, and runs
   the engine / accelerate / brake experience. */

const host = document.querySelector('.showroom');
if (host) init();

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

function init() {
  const section = host.closest('section');
  if (!hasWebGL()) {
    host.dataset.state = 'nogl';
    host.querySelector('.showroom__loader').hidden = true;
    host.querySelector('.showroom__fallback').hidden = false;
    return;
  }
  // start loading three.js + the model a little before the page scrolls into view
  let started = false;
  const io = new IntersectionObserver(([en]) => {
    if (en.isIntersecting && !started) {
      started = true;
      io.disconnect();
      boot(section).catch((err) => fail(err));
    }
  }, { rootMargin: '120% 0px' });
  io.observe(section);
}

function fail(err) {
  console.error('[showroom]', err);
  host.dataset.state = 'error';
  const t = host.querySelector('.showroom__loader-text');
  if (t) t.innerHTML = 'The 3D car could not be loaded. <b>Refresh to try again.</b>';
}

async function boot(section) {
  const loaderText = host.querySelector('.showroom__loader-text b');
  const loaderBar = host.querySelector('.showroom__loader-bar i');
  const progress = (p) => {
    const v = Math.round(p * 100);
    loaderText.textContent = `${v}%`;
    loaderBar.style.transform = `scaleX(${p})`;
  };
  host.dataset.state = 'loading';
  progress(0.02);

  const [THREE, { createStage }, { loadCar, PAINTS }, { createExhaust, createAirflow }, { createEngineAudio }] = await Promise.all([
    import('three'), import('./stage.js'), import('./car.js'), import('./effects.js'), import('./engine-audio.js'),
  ]);
  progress(0.08);

  const canvas = host.querySelector('.showroom__canvas');
  const stage = createStage(canvas, host);
  stage.resize();

  const car = await loadCar('assets/models/vantage.glb', stage.scene, (p) => progress(0.08 + p * 0.84));
  progress(0.95);

  const exhaust = createExhaust(car.exhaustTips, car.root);
  const airflow = createAirflow(car.bodyMeshes, car.root, car.box);
  // compile shaders up front so the first frame doesn't stutter
  stage.renderer.compile(stage.scene, stage.camera);
  progress(1);

  /* ===================== state ===================== */
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const IDLE = 820, REDLINE = 7000, W_MAX = 95;  // rad/s at the wheels (~120 km/h)
  const drive = {
    engine: 'off',            // off | starting | running
    throttle: 0, brake: 0,    // smoothed 0..1
    aHeld: false, bHeld: false,
    rpm: 0, wheel: 0, lastWheel: 0,
    pitch: 0, pitchV: 0, heave: 0, heaveV: 0,
    head: 0, cabin: 0, ignitionT: -1,
  };
  let audio = null;
  let visible = false, raf = 0, last = 0, dirty = true, interacting = false, idleSince = performance.now();
  const ui = bindUI();

  stage.controls.autoRotate = !reduce;
  stage.controls.addEventListener('change', () => { dirty = true; });
  stage.controls.addEventListener('start', () => {
    interacting = true; stage.controls.autoRotate = false;
    host.classList.add('is-touched');
  });
  stage.controls.addEventListener('end', () => { interacting = false; idleSince = performance.now(); });
  canvas.addEventListener('dblclick', () => { stage.resetView(); dirty = true; kick(); });

  // scroll-wheel zoom only once you're "in" the showroom, so the page still scrolls past it
  let engaged = false;
  const setEngaged = (on) => {
    engaged = on;
    stage.controls.enableZoom = on;
    if (on) host.setAttribute('data-lenis-prevent', ''); else host.removeAttribute('data-lenis-prevent');
    host.classList.toggle('is-engaged', on);
  };
  setEngaged(false);
  canvas.addEventListener('pointerdown', () => setEngaged(true));
  host.addEventListener('pointerleave', () => setEngaged(false));
  // touch: one finger rotates only after the first tap, so the page can still be scrolled
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (coarse) {
    host.querySelector('[data-hint="view"]').innerHTML = 'Tap the car, then drag to rotate <i></i> Pinch to zoom';
    canvas.style.touchAction = 'pan-y';
    stage.controls.enabled = false;
    canvas.addEventListener('pointerup', () => {
      if (!stage.controls.enabled) { stage.controls.enabled = true; canvas.style.touchAction = 'none'; host.classList.add('is-engaged'); }
    });
    document.addEventListener('pointerdown', (e) => {
      if (!host.contains(e.target)) { stage.controls.enabled = false; canvas.style.touchAction = 'pan-y'; host.classList.remove('is-engaged'); }
    });
  }

  const ro = new ResizeObserver(() => {
    stage.resize();
    exhaust.setViewport(stage.size.H, stage.camera.fov);
    dirty = true;
    kick();
  });
  ro.observe(host);
  exhaust.setViewport(stage.size.H, stage.camera.fov);

  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (visible) { audio && audio.resume(); kick(); }
    else { audio && audio.suspend(); drive.aHeld = drive.bHeld = false; ui.syncKeys(); }
  }, { threshold: 0.05 }).observe(section);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { audio && audio.suspend(); drive.aHeld = drive.bHeld = false; ui.syncKeys(); }
    else if (visible) { audio && audio.resume(); kick(); }
  });

  host.dataset.state = 'ready';
  section.classList.add('is-showroom-ready');

  /* ===================== actions ===================== */
  function startEngine() {
    if (drive.engine !== 'off') return;
    drive.engine = 'starting';
    drive.ignitionT = 0;
    try {
      audio = audio || createEngineAudio();
      if (audio) { audio.setMuted(ui.muted); audio.ignite(); }
    } catch (e) { audio = null; }
    ui.engineStarting();
    kick();
  }
  function stopEngine() {
    if (drive.engine === 'off') return;
    drive.engine = 'off';
    drive.aHeld = drive.bHeld = false;
    audio && audio.stop();
    ui.engineStopped();
    kick();
  }
  function setPaint(key) { car.setPaint(key); ui.setPaint(key); kick(); }

  /* ===================== frame ===================== */
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const camDir = new THREE.Vector3();
  let t = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    let anim = false;

    // camera: auto-rotate resumes after a quiet spell when the engine is off
    if (!reduce && !interacting && drive.engine === 'off' && !stage.controls.autoRotate && now - idleSince > 14000) stage.controls.autoRotate = true;
    if (stage.controls.update()) dirty = true;
    if (stage.stepGlide(dt)) { anim = true; dirty = true; }
    if (stage.controls.autoRotate) anim = true;
    if (stage.stepPulse(dt)) anim = true;
    if (car.stepPaint(dt)) anim = true;

    // ---- engine & drive model ----
    const on = drive.engine !== 'off';
    const a = on && drive.aHeld && !drive.bHeld ? 1 : 0;
    const b = on && drive.bHeld ? 1 : 0;
    drive.throttle += (a - drive.throttle) * clamp01(dt * (a ? 4.5 : 6));
    drive.brake += (b - drive.brake) * clamp01(dt * 9);

    if (drive.engine === 'starting') {
      drive.ignitionT += dt;
      // crank, catch, flare, settle
      const k = drive.ignitionT;
      drive.rpm = k < 0.55 ? 180 + 140 * Math.sin(k * 40) : IDLE + 1500 * Math.exp(-(k - 0.6) * 3.2) * clamp01((k - 0.55) * 8);
      drive.head = k < 0.55 ? 0 : k < 0.75 ? 1.6 : 1.6 - Math.min(0.75, (k - 0.75) * 1.4);
      drive.cabin = clamp01((k - 0.3) * 2);
      if (k > 0.58 && k - dt <= 0.58) { stage.firePulse(); exhaust.puff(30); ui.flash('Engine started'); }
      if (k > 1.6) { drive.engine = 'running'; ui.engineRunning(); }
    } else if (drive.engine === 'running') {
      const target = IDLE + drive.throttle * (REDLINE - IDLE) * (1 - drive.brake * 0.8);
      drive.rpm += (target - drive.rpm) * clamp01(dt * (target > drive.rpm ? 2.6 : 3.4));
      drive.head += (0.85 - drive.head) * clamp01(dt * 3);
      drive.cabin += (1 - drive.cabin) * clamp01(dt * 3);
    } else {
      drive.rpm += (0 - drive.rpm) * clamp01(dt * 4);
      drive.head += (0 - drive.head) * clamp01(dt * 4);
      drive.cabin += (0 - drive.cabin) * clamp01(dt * 3);
    }

    // wheels: driven by throttle, slowed by drag, stopped hard by the brakes
    drive.lastWheel = drive.wheel;
    if (drive.engine === 'running' && drive.throttle > 0.02) drive.wheel += drive.throttle * 42 * (1 - drive.wheel / W_MAX) * dt;
    drive.wheel -= (0.35 + drive.wheel * 0.09) * dt;                  // rolling resistance + drag
    drive.wheel -= drive.brake * 55 * dt;                              // brakes
    drive.wheel = Math.max(0, drive.wheel);
    const accel = (drive.wheel - drive.lastWheel) / Math.max(dt, 1e-4); // rad/s²

    // body: squats under power, dives under braking, settles on springs
    const pitchTarget = THREE.MathUtils.clamp(-accel * 0.0009, -0.016, 0.01) + drive.brake * 0.006 * (drive.wheel > 0.5 ? 1 : 0.4);
    drive.pitchV += ((pitchTarget - drive.pitch) * 60 - drive.pitchV * 9) * dt;
    drive.pitch += drive.pitchV * dt;
    const heaveTarget = -drive.brake * 0.012;
    drive.heaveV += ((heaveTarget - drive.heave) * 70 - drive.heaveV * 10) * dt;
    drive.heave += drive.heaveV * dt;

    // engine shake: a fine buzz at idle that grows with revs
    const running = drive.engine !== 'off' ? 1 : 0;
    const r = drive.rpm / REDLINE;
    const buzz = running * (0.0011 + r * 0.0022) + (drive.engine === 'starting' && drive.ignitionT < 0.75 ? 0.004 : 0);
    const shakeX = buzz * Math.sin(t * 61) * 0.6;
    const shakeY = buzz * (Math.sin(t * 47) + Math.sin(t * 83) * 0.5);
    const roll = running * (0.0009 + r * 0.0016) * Math.sin(t * 23 + Math.sin(t * 3));
    // a tiny fore-aft surge while the wheels are turning
    const surge = drive.wheel > 1 ? Math.sin(t * 13) * 0.0016 * Math.min(1, drive.wheel / 40) : 0;

    // lamp halos only show when you're looking at that end of the car
    camDir.copy(stage.camera.position).sub(stage.controls.target).normalize();
    car.pose({
      wheelSpeed: drive.wheel, pitch: drive.pitch + surge, heave: drive.heave, roll, shakeX, shakeY,
      head: drive.head, brake: drive.brake * (running ? 1 : 0.6), cabin: drive.cabin,
      facing: { front: clamp01(camDir.z * 1.6 - 0.15), rear: clamp01(-camDir.z * 1.6 - 0.15) },
    }, dt);

    // effects
    const speed01 = drive.wheel / W_MAX;
    const exhaustLevel = drive.engine === 'off' ? -1 : Math.min(1, drive.throttle * 0.75 + r * 0.35);
    const smoke = exhaust.update(dt, exhaustLevel);
    const air = airflow.update(dt, Math.min(1, speed01 * 1.35) * (1 - drive.brake * 0.6));

    if (audio) audio.setRpm(Math.max(drive.rpm, 300), drive.throttle);
    ui.readout(drive, car.wheelRadius);

    const driving = running || drive.wheel > 0.01 || Math.abs(drive.pitch) > 1e-4 || drive.head > 0.003 || drive.cabin > 0.003 || drive.rpm > 5;
    if (driving || smoke || air) anim = true;
    if (anim) dirty = true;

    if (dirty) { stage.renderer.render(stage.scene, stage.camera); dirty = false; }
    raf = visible && (anim || interacting || stage.controls.autoRotate || drive.aHeld || drive.bHeld || needsDamping()) ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  }
  // OrbitControls keeps easing for a moment after release (inertia)
  let dampFrames = 0;
  stage.controls.addEventListener('change', () => { dampFrames = 30; });
  const needsDamping = () => dampFrames-- > 0;
  function kick() { if (!raf && visible) raf = requestAnimationFrame(frame); }
  stage.controls.addEventListener('change', kick);
  kick();

  /* ===================== UI ===================== */
  function bindUI() {
    const statusEl = host.querySelector('.showroom__status');
    const keys = { s: host.querySelector('[data-key="s"]'), a: host.querySelector('[data-key="a"]'), b: host.querySelector('[data-key="b"]') };
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'showroom__stop';
    stopBtn.textContent = 'Engine off';
    stopBtn.hidden = true;
    keys.b.after(stopBtn);
    const mute = host.querySelector('.showroom__mute');
    const hints = { view: host.querySelector('[data-hint="view"]'), drive: host.querySelector('[data-hint="drive"]') };
    const swatches = [...host.querySelectorAll('[data-paint]')];
    let muted = false, flashTimer = 0, readoutOn = false;

    swatches.forEach((s) => s.addEventListener('click', () => setPaint(s.dataset.paint)));
    host.querySelector('.showroom__paints').addEventListener('keydown', (e) => {
      const i = swatches.findIndex((s) => s.getAttribute('aria-checked') === 'true');
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); const n = swatches[(i + 1) % 3]; setPaint(n.dataset.paint); n.focus(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); const n = swatches[(i + 2) % 3]; setPaint(n.dataset.paint); n.focus(); }
    });

    keys.s.addEventListener('click', startEngine);
    stopBtn.addEventListener('click', stopEngine);

    // A and B work while held: mouse, touch, and keyboard
    const hold = (k, on) => {
      if (drive.engine !== 'running' && on) return;
      if (k === 'a') drive.aHeld = on; else drive.bHeld = on;
      syncKeys();
      kick();
    };
    ['a', 'b'].forEach((k) => {
      const el = keys[k];
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* keeps working without capture */ }
        hold(k, true);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => el.addEventListener(ev, () => hold(k, false)));
      el.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hold(k, true); } });
      el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') hold(k, false); });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // S / A / B on the keyboard while the showroom is on screen
    const typing = (e) => /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable;
    window.addEventListener('keydown', (e) => {
      if (!visible || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 's' && !e.repeat) { e.preventDefault(); startEngine(); }
      else if ((k === 'a' || k === 'b') && !e.repeat) { e.preventDefault(); hold(k, true); }
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'b') hold(k, false);
    });
    window.addEventListener('blur', () => { drive.aHeld = drive.bHeld = false; syncKeys(); });

    mute.addEventListener('click', () => {
      muted = !muted;
      mute.setAttribute('aria-pressed', muted);
      mute.setAttribute('aria-label', muted ? 'Unmute engine sound' : 'Mute engine sound');
      audio && audio.setMuted(muted);
    });

    function syncKeys() {
      keys.a.classList.toggle('is-held', drive.aHeld);
      keys.b.classList.toggle('is-held', drive.bHeld);
      host.classList.toggle('is-braking', drive.bHeld);
    }
    function flash(text) {
      statusEl.textContent = text;
      statusEl.classList.remove('is-on'); void statusEl.offsetWidth; statusEl.classList.add('is-on');
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { statusEl.classList.remove('is-on'); readoutOn = true; }, 1900);
    }
    function swap(showEls, hideEls) {
      hideEls.forEach((el) => { el.classList.add('is-leaving'); setTimeout(() => { el.hidden = true; el.classList.remove('is-leaving'); }, 280); });
      setTimeout(() => showEls.forEach((el) => { el.hidden = false; el.classList.add('is-entering'); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('is-entering'))); }), 300);
    }
    return {
      get muted() { return muted; },
      syncKeys, flash,
      setPaint(key) {
        swatches.forEach((s) => s.setAttribute('aria-checked', s.dataset.paint === key));
        host.dataset.paint = key;
        statusEl.classList.remove('is-on');
        readoutOn = false;
        flash(PAINTS[key].name);
      },
      engineStarting() {
        keys.s.disabled = true;
        host.classList.add('is-igniting');
        statusEl.textContent = 'Ignition';
        statusEl.classList.add('is-on');
        mute.hidden = false;
      },
      engineRunning() {
        host.classList.remove('is-igniting');
        host.classList.add('is-running');
        swap([keys.a, keys.b, stopBtn, hints.drive], [keys.s, hints.view]);
        setTimeout(() => keys.a.focus({ preventScroll: true }), 650);
      },
      engineStopped() {
        host.classList.remove('is-running', 'is-igniting', 'is-braking');
        keys.s.disabled = false;
        readoutOn = false;
        statusEl.textContent = 'Engine off';
        statusEl.classList.add('is-on');
        clearTimeout(flashTimer);
        flashTimer = setTimeout(() => statusEl.classList.remove('is-on'), 1400);
        syncKeys();
        swap([keys.s, hints.view], [keys.a, keys.b, stopBtn, hints.drive]);
      },
      readout(d, radius) {
        if (!readoutOn || d.engine !== 'running') return;
        const kmh = Math.round(d.wheel * radius * 3.6);
        const rpm = Math.round(d.rpm / 50) * 50;
        const txt = `${rpm.toLocaleString('en-GB')} rpm  ·  ${kmh} km/h`;
        if (statusEl.textContent !== txt) statusEl.textContent = txt;
        statusEl.classList.add('is-on', 'is-readout');
      },
    };
  }

  // handy for debugging in the console
  window.__showroom = { stage, car, drive };
}
