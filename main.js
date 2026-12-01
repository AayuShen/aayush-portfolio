/* Aayush Shenday — Portfolio interactions */
(() => {
  const root = document.documentElement;
  root.classList.add('js');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Smooth scrolling (Lenis, falls back to native) ---------- */
  let lenis = null;
  if (!reduceMotion && typeof window.Lenis === 'function') {
    lenis = new window.Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true });
    window.__lenis = lenis;   // the navbar (nav.js) scrolls through it
  }

  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const target = document.querySelector(a.getAttribute('href'));
      if (!target) return;
      e.preventDefault();
      if (lenis) lenis.scrollTo(target, { duration: 1.6 });
      else target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  });

  /* =========================================================
     COVER — the bubble
     ========================================================= */
  const cover = document.querySelector('.cover');
  const canvas = document.querySelector('.cover__bubble');
  const ctx = canvas.getContext('2d');
  const name = document.querySelector('.cover__name');
  const letterEls = [...name.querySelectorAll('.ch')];

  /* ---- helpers ---- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, f) => a + (b - a) * f;
  const smooth = (f) => f * f * (3 - 2 * f);
  const mix = (a, b, f) => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const noise = (x) => { const i = Math.floor(x), f = x - i; return lerp(hash(i), hash(i + 1), f * f * (3 - 2 * f)); }; // smooth 0..1

  /* ---- colours: ONLY very light pastel red, yellow and blue ---- */
  const RED = [243, 186, 178];
  const YELLOW = [247, 225, 176];
  const BLUE = [189, 207, 239];
  // slightly deeper tones of the same three, used for the letters the bubble uncovers
  const INK_RED = [196, 112, 104];
  const INK_YELLOW = [190, 146, 80];
  const INK_BLUE = [98, 128, 190];

  // colour cycle: light pastel red → light pastel blue → light pastel yellow → repeat
  const CYCLE = [RED, BLUE, YELLOW];
  const CYCLE_INK = [INK_RED, INK_BLUE, INK_YELLOW];
  const STEP_MS = 6500; // time for one colour to flow fully into the next
  function cycleAt(list, phase) {
    const n = list.length;
    const i = Math.floor(phase);
    const a = list[((i % n) + n) % n];
    const b = list[(((i + 1) % n) + n) % n];
    return mix(a, b, smooth(phase - i));
  }

  // letter inks blend by hue so blue→yellow passes through soft mauve/rose, never grey or green
  function toHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
  }
  function fromHsl([h, s, l]) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  const passesGreen = (h0, dh) => { for (let k = 0; k <= 8; k++) { const h = (h0 + dh * k / 8 + 360) % 360; if (h > 75 && h < 165) return true; } return false; };
  function inkAt(phase) {
    const n = CYCLE_INK.length;
    const i = Math.floor(phase);
    const A = toHsl(CYCLE_INK[((i % n) + n) % n]), B = toHsl(CYCLE_INK[(((i + 1) % n) + n) % n]);
    let dh = ((B[0] - A[0] + 540) % 360) - 180;           // shortest way round the colour wheel…
    if (passesGreen(A[0], dh)) dh = dh > 0 ? dh - 360 : dh + 360; // …unless that crosses green
    const f = smooth(phase - i);
    const sat = lerp(A[1], B[1], f) * (1 - 0.5 * Math.sin(Math.PI * f)); // muted halfway, so the in-between tone stays dusty
    return fromHsl([(A[0] + dh * f + 360) % 360, sat, lerp(A[2], B[2], f)]);
  }

  /* ---- canvases: what you see, an offscreen colour/grain buffer, and a soft shape mask ---- */
  const buf = document.createElement('canvas');
  const bctx = buf.getContext('2d');
  // the shape mask is drawn at quarter resolution and blurred: a soft, feathered edge that costs very little
  const MASK_SCALE = 0.25;
  const maskCanvas = document.createElement('canvas');
  const mctx = maskCanvas.getContext('2d');
  const canBlur = typeof mctx.filter === 'string';

  // fine film-grain tile: grey noise, blended with soft-light so it adds texture but never colour
  const grainTile = document.createElement('canvas');
  grainTile.width = grainTile.height = 160;
  {
    const g = grainTile.getContext('2d');
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * 100;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  const grain = bctx.createPattern(grainTile, 'repeat');
  const GRAIN_STRENGTH = 0.55;

  let W = 0, H = 0, dpr = 1;
  function sizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = cover.clientWidth;
    H = cover.clientHeight;
    for (const [c, x] of [[canvas, ctx], [buf, bctx]]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    maskCanvas.width = Math.ceil(W * MASK_SCALE);
    maskCanvas.height = Math.ceil(H * MASK_SCALE);
    mctx.setTransform(MASK_SCALE, 0, 0, MASK_SCALE, 0, 0);
  }
  sizeCanvas();
  window.addEventListener('resize', sizeCanvas);

  /* ---- pointer ---- */
  const FOLLOW_IDLE_MS = 1400; // cursor still for this long → bubble goes home
  const pointer = { x: 0, y: 0, inside: false, lastMove: -1e9 };
  function track(e) {
    const r = cover.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
    pointer.inside = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= r.width && pointer.y <= r.height;
    if (pointer.inside) pointer.lastMove = performance.now();
  }
  const leave = () => { pointer.inside = false; };
  window.addEventListener('pointermove', track, { passive: true });
  window.addEventListener('pointerdown', track, { passive: true });
  window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') leave(); });
  window.addEventListener('pointercancel', leave);
  root.addEventListener('mouseleave', leave);
  window.addEventListener('blur', leave);

  /* ---- state ---- */
  const bub = { x: 0, y: 0, vx: 0, vy: 0, spread: 0.15, ready: false };

  // colour currents drifting inside the bubble. Each sits a little ahead of / behind the cycle (o),
  // so one colour is always flowing into the next across the bubble.
  const inner = [
    { o: -0.45, a: 0.0, w: 0.21, r: 0.34, seed: 1.3 },
    { o: -0.27, a: 2.1, w: -0.17, r: 0.30, seed: 4.7 },
    { o: -0.09, a: 4.2, w: 0.14, r: 0.36, seed: 8.1 },
    { o: 0.09, a: 3.3, w: -0.11, r: 0.22, seed: 12.9 },
    { o: 0.27, a: 5.2, w: 0.09, r: 0.42, seed: 17.2 },
    { o: 0.45, a: 1.0, w: -0.19, r: 0.26, seed: 21.6 },
  ].map((o) => ({ ...o, col: RED, ink: INK_RED, x: 0, y: 0, vx: 0, vy: 0 }));

  // outline: a smooth closed curve whose radius is a sum of slow, drifting ripples (no spikes)
  const RIPPLES = [
    { n: 2, a: 0.050, w: 0.21, p: 0.3 },
    { n: 3, a: 0.045, w: -0.17, p: 1.9 },
    { n: 4, a: 0.032, w: 0.26, p: 3.7 },
    { n: 5, a: 0.024, w: -0.31, p: 5.1 },
    { n: 7, a: 0.013, w: 0.37, p: 2.2 },
  ];
  const CORE = 0.9; // the solid part of the shape; the blur feathers out past it

  /* ---- letters: visibility + glitch are decided per letter ---- */
  const SAMPLES = [[0.5, 0.5], [0.28, 0.36], [0.72, 0.36], [0.28, 0.68], [0.72, 0.68]]; // within the cap height
  const L = letterEls.map((el) => ({ el, on: false, col: '', queue: null, glitchUntil: 0, lastGlitch: -1e9 }));
  let nextBurstAt = 0;

  function queueGlitch(s, t, delay) {
    if (reduceMotion) return;
    s.el.classList.remove('is-glitching', 'gv2'); // re-added next frame so the animation restarts
    s.queue = delay;
    s.lastGlitch = t;
  }

  let lastT = 0;

  function updateCover(t) {
    const dt = clamp((t - lastT) / 1000 || 0.016, 0.001, 0.05);
    lastT = t;
    const ts = reduceMotion ? 0 : t / 1000;

    /* ---- read layout once per frame (before any writes) ---- */
    const cr = cover.getBoundingClientRect();
    const nr = name.getBoundingClientRect();
    const lr = letterEls.map((el) => el.getBoundingClientRect());
    const homeX = nr.left - cr.left + nr.width / 2;
    const homeY = nr.top - cr.top + nr.height / 2;

    /* ---- sizes: compact while following, spread well around the name while resting ---- */
    const Rc = clamp(Math.min(W, H) * 0.27, 110, 300);
    const Rex = clamp(nr.width * 0.86, 190, W * 0.56);
    const Rey = clamp(Math.max(nr.height * 3, Rex * 0.56), 150, H * 0.36);

    if (!bub.ready) {
      bub.x = homeX; bub.y = homeY;
      for (const b of inner) { b.x = homeX; b.y = homeY; }
      bub.ready = true;
    }

    /* ---- movement: springs give momentum and a little elastic overshoot ---- */
    const following = !reduceMotion && pointer.inside && t - pointer.lastMove < FOLLOW_IDLE_MS;
    if (reduceMotion) {
      bub.x = homeX; bub.y = homeY; bub.vx = bub.vy = 0; bub.spread = 1;
    } else {
      let tx, ty, k, c;
      if (following) {
        // softer spring than before: it trails the cursor with a little inertia
        tx = pointer.x; ty = pointer.y; k = 34; c = 8.5;
      } else {
        // resting over the name, drifting very slightly
        tx = homeX + (noise(ts * 0.15 + 3) - 0.5) * Rex * 0.08;
        ty = homeY + (noise(ts * 0.13 + 7) - 0.5) * Rey * 0.1;
        k = 6.5; c = 4.3;
      }
      bub.vx += (k * (tx - bub.x) - c * bub.vx) * dt;
      bub.vy += (k * (ty - bub.y) - c * bub.vy) * dt;
      bub.x += bub.vx * dt;
      bub.y += bub.vy * dt;
      // shrink gradually while following; spread out slowly and smoothly when it rests
      bub.spread += ((following ? 0 : 1) - bub.spread) * (1 - Math.exp(-dt / (following ? 0.9 : 2.2)));
    }

    // smoothed velocity → how much the edges react to movement
    const sv = 1 - Math.exp(-dt * 5);
    bub.svx = (bub.svx || 0) + (bub.vx - (bub.svx || 0)) * sv;
    bub.svy = (bub.svy || 0) + (bub.vy - (bub.svy || 0)) * sv;
    const speed = Math.hypot(bub.svx, bub.svy);
    const sf = clamp(speed / 1100, 0, 1);
    const moveAng = Math.atan2(bub.svy, bub.svx);

    const sp = smooth(clamp(bub.spread, 0, 1));
    const scale = 1 + 0.03 * Math.sin(ts * 0.7) + 0.03 * (noise(ts * 0.3 + 5) - 0.5); // breathing in and out
    const rx = lerp(Rc * 1.1, Rex, sp) * scale;
    const ry = lerp(Rc, Rey, sp) * scale;
    const R = (rx + ry) / 2;

    /* ---- outline: drifting ripples, plus a fluid lean when it moves ---- */
    const live = 1 + sf * 1.4; // edges get livelier while it's moving
    const ripple = RIPPLES.map((w, i) => ({
      n: w.n,
      a: w.a * (0.45 + 1.1 * noise(ts * 0.17 + i * 4.1)) * live,       // amplitude wanders, so it never repeats exactly
      ph: w.p + ts * w.w * 2.2 + (noise(ts * 0.09 + i * 7.3) - 0.5) * 3, // phase drifts unpredictably
    }));
    const edgeR = (th) => {
      let r = 1;
      for (const w of ripple) r += w.a * Math.sin(w.n * th + w.ph);
      // moving: the trailing side draws out a little, the leading side presses in
      const back = Math.cos(th - moveAng - Math.PI);
      r += sf * (0.09 * Math.max(0, back) ** 2 - 0.045 * Math.max(0, -back) ** 2);
      return r;
    };
    // a gentle elastic stretch along the direction of travel
    const stretch = Math.min(0.16, speed / 4500);
    const cm = Math.cos(moveAng), sm = Math.sin(moveAng);
    const warp = (x, y) => {
      let u = x * cm + y * sm, v = -x * sm + y * cm;
      u *= 1 + stretch; v *= 1 - stretch * 0.5;
      return [bub.x + u * cm - v * sm, bub.y + u * sm + v * cm];
    };
    // inverse of the above, used to test whether a letter is inside the shape
    const insideness = (x, y) => {
      const dx = x - bub.x, dy = y - bub.y;
      const u = (dx * cm + dy * sm) / (1 + stretch), v = (-dx * sm + dy * cm) / (1 - stretch * 0.5);
      const nx = (u * cm - v * sm) / (rx * CORE), ny = (u * sm + v * cm) / (ry * CORE);
      return Math.hypot(nx, ny) / edgeR(Math.atan2(ny, nx)); // < 1 means inside the solid part
    };
    const shape = new Path2D();
    for (let i = 0; i <= 128; i++) {
      const th = (i / 128) * Math.PI * 2;
      const r = edgeR(th) * CORE;
      const [x, y] = warp(Math.cos(th) * r * rx, Math.sin(th) * r * ry);
      if (i) shape.lineTo(x, y); else shape.moveTo(x, y);
    }
    shape.closePath();

    /* ---- colour cycle ---- */
    const phase = reduceMotion ? 0 : t / STEP_MS;
    const baseCol = mix(cycleAt(CYCLE, phase), [255, 255, 255], 0.22);
    for (const b of inner) {
      b.col = cycleAt(CYCLE, phase + b.o);
      b.ink = inkAt(phase + b.o);
    }

    /* ---- colour currents inside: they lag a little, so the colours flow when it moves ---- */
    const big = Math.max(rx, ry);
    for (const b of inner) {
      const a = b.a + ts * b.w + (noise(ts * 0.1 + b.seed) - 0.5) * 2;
      const tx = bub.x + Math.cos(a) * b.r * rx;
      const ty = bub.y + Math.sin(a) * b.r * ry;
      if (reduceMotion) { b.x = tx; b.y = ty; continue; }
      b.vx += (10 * (tx - b.x) - 3.8 * b.vx) * dt;
      b.vy += (10 * (ty - b.y) - 3.8 * b.vy) * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const ox = b.x - bub.x, oy = b.y - bub.y, od = Math.hypot(ox, oy), lim = big * 0.6;
      if (od > lim) { b.x = bub.x + (ox / od) * lim; b.y = bub.y + (oy / od) * lim; }
    }

    /* ---- draw ---- */
    // 1. soft shape mask: the rippling outline, blurred at low resolution into a feathered edge
    mctx.clearRect(0, 0, W, H);
    mctx.fillStyle = '#000';
    const feather = R * 0.1 * MASK_SCALE; // blur radius in mask pixels
    if (canBlur) {
      mctx.filter = `blur(${feather.toFixed(1)}px)`;
      mctx.fill(shape);
      mctx.filter = 'none';
    } else {
      // fallback (no canvas blur): stack a few scaled copies to fake the feather
      mctx.globalAlpha = 0.22;
      for (let k = 0; k < 9; k++) {
        const s = 1.22 - k * 0.06;
        mctx.save();
        mctx.translate(bub.x, bub.y); mctx.scale(s, s); mctx.translate(-bub.x, -bub.y);
        mctx.fill(shape);
        mctx.restore();
      }
      mctx.globalAlpha = 1;
    }

    // 2. flowing pastel colour field
    const bx0 = bub.x - rx * 1.5, by0 = bub.y - ry * 1.5, bw = rx * 3, bh = ry * 3;
    bctx.globalCompositeOperation = 'source-over';
    bctx.clearRect(0, 0, W, H);
    bctx.fillStyle = rgba(baseCol);
    bctx.fillRect(bx0, by0, bw, bh);
    const cr8 = R * 0.8;
    for (const b of inner) {
      const g = bctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, cr8);
      g.addColorStop(0, rgba(b.col, 0.92));
      g.addColorStop(1, rgba(b.col, 0));
      bctx.fillStyle = g;
      bctx.fillRect(b.x - cr8, b.y - cr8, cr8 * 2, cr8 * 2);
    }

    // 3. fine grain, locked to the bubble so it travels with it (not a static overlay)
    if (grain) {
      if (grain.setTransform) {
        grain.setTransform(new DOMMatrix([1, 0, 0, 1, Math.round(bub.x * dpr) / dpr, Math.round(bub.y * dpr) / dpr]));
      }
      bctx.globalCompositeOperation = 'soft-light';
      bctx.globalAlpha = GRAIN_STRENGTH;
      bctx.fillStyle = grain;
      bctx.fillRect(bx0, by0, bw, bh);
      bctx.globalAlpha = 1;
    }

    // 4. cut the colour + grain to the soft shape, then show it
    bctx.globalCompositeOperation = 'destination-in';
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(maskCanvas, 0, 0, maskCanvas.width / MASK_SCALE, maskCanvas.height / MASK_SCALE); // scaled back up
    bctx.globalCompositeOperation = 'source-over';

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(buf, 0, 0);
    ctx.restore();

    /* ---- letters: only the ones under the bubble are visible / glitch ---- */
    const R2 = (R * 0.38) ** 2; // tight falloff so each letter takes the colour right beneath it
    let anyOn = false;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      const r = lr[i];
      const x0 = r.left - cr.left, y0 = r.top - cr.top;

      // a queued glitch starts now (one frame after its class was removed, so it restarts)
      if (s.queue !== null) {
        if (s.on) {
          s.el.style.setProperty('--gd', s.queue + 'ms');
          if (Math.random() < 0.5) s.el.classList.add('gv2');
          s.el.classList.add('is-glitching');
          s.glitchUntil = t + 460 + s.queue;
        }
        s.queue = null;
      }

      let hits = 0;
      for (const [fx, fy] of SAMPLES) {
        if (insideness(x0 + r.width * fx, y0 + r.height * fy) < 1) hits++; // inside the visible body of the bubble
      }
      const on = s.on ? hits >= 2 : hits >= 3; // small hysteresis so edges don't flicker

      if (on && !s.on) {
        s.el.classList.add('is-on');
        if (t - s.lastGlitch > 300) queueGlitch(s, t, 0); // newly uncovered letters glitch in
      } else if (!on && s.on) {
        s.el.classList.remove('is-on', 'is-glitching', 'gv2'); // hidden at once, glitch stops with it
        s.queue = null;
        s.glitchUntil = 0;
      }
      s.on = on;

      if (s.glitchUntil && t > s.glitchUntil) {
        s.el.classList.remove('is-glitching', 'gv2');
        s.glitchUntil = 0;
      }

      if (on) {
        anyOn = true;
        // ink = deeper tone of the pastel currents flowing under this letter
        const cx = x0 + r.width / 2, cy = y0 + r.height / 2;
        const ink0 = inkAt(phase);
        let tw = 0.1, ir = ink0[0] * 0.1, ig = ink0[1] * 0.1, ib = ink0[2] * 0.1;
        for (const b of inner) {
          const wgt = Math.exp(-((b.x - cx) ** 2 + (b.y - cy) ** 2) / R2);
          tw += wgt; ir += b.ink[0] * wgt; ig += b.ink[1] * wgt; ib += b.ink[2] * wgt;
        }
        // keep a little colour in the blend so it never settles on plain grey
        const hsl = toHsl([ir / tw, ig / tw, ib / tw]);
        hsl[1] = Math.max(hsl[1], 0.18);
        const ink = fromHsl(hsl);
        const col = `rgb(${ink[0] | 0},${ink[1] | 0},${ink[2] | 0})`;
        if (col !== s.col) { s.el.style.color = col; s.col = col; }
      }
    }

    // every so often, some of the covered letters glitch together
    if (!anyOn) nextBurstAt = Math.max(nextBurstAt, t + 500);
    else if (!reduceMotion && t >= nextBurstAt) {
      const onList = L.filter((s) => s.on && s.queue === null);
      let queued = 0;
      for (const s of onList) if (Math.random() < 0.7) { queueGlitch(s, t, Math.random() * 90); queued++; }
      if (!queued && onList.length) queueGlitch(onList[Math.floor(Math.random() * onList.length)], t, 0);
      nextBurstAt = t + 1500 + Math.random() * 2200;
    }
  }

  /* ---------- Parallax ---------- */
  const parallaxEls = [...document.querySelectorAll('[data-parallax]')];

  function updateParallax() {
    const vh = window.innerHeight;
    for (const el of parallaxEls) {
      const sec = el.closest('.page') || el.parentElement;
      const r = sec.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) continue;
      const progress = (r.top + r.height / 2 - vh / 2) / vh; // 0 when centred
      const speed = parseFloat(el.dataset.parallax) || 0;
      el.style.transform = `translate3d(0, ${(progress * speed * 100).toFixed(2)}px, 0)`;
    }
  }

  /* ---------- Main loop ---------- */
  let coverVisible = true;
  new IntersectionObserver(([entry]) => { coverVisible = entry.isIntersecting; }).observe(cover);

  function frame(t) {
    if (lenis) lenis.raf(t);
    if (coverVisible) updateCover(t);
    else lastT = t;
    if (!reduceMotion) updateParallax();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- Reveal on scroll ---------- */
  const revealEls = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      }
    }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- Bears' speech bubbles ----------
     Main bears (beside the page titles): the bubble pops up when you reach the page, rests a few seconds,
       goes quiet for a short while, then comes back, over and over while the bear is on screen.
     Side bears (beside the sub-titles): the bubble pops up at random moments, and is never gone for long.
     Hover always shows the bubble too (CSS). */
  const rand = (a, b) => a + Math.random() * (b - a);
  const TALK = {
    main: { first: () => 900, on: () => 4500, off: () => 2600 },
    side: { first: () => rand(500, 2200), on: () => rand(2200, 4000), off: () => rand(1200, 3800) },
  };
  function chatter(bear, mode) {
    const t = TALK[mode];
    let timer = 0, live = false;
    const say = () => { if (!live) return; bear.classList.add('is-talking'); timer = setTimeout(hush, t.on()); };
    const hush = () => { if (!live) return; bear.classList.remove('is-talking'); timer = setTimeout(say, t.off()); };
    return {
      start(delay) { if (live) return; live = true; clearTimeout(timer); timer = setTimeout(say, delay != null ? delay : t.first()); },
      stop() { live = false; clearTimeout(timer); bear.classList.remove('is-talking'); },
    };
  }
  if ('IntersectionObserver' in window) {
    document.querySelectorAll('.talker:not(.talker--hover)').forEach((bear) => {
      const c = chatter(bear, bear.classList.contains('award-emote') ? 'side' : 'main');
      new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) c.start(bear.dataset.talkDelay ? +bear.dataset.talkDelay : undefined);
        else c.stop();
      }, { threshold: 0.9 }).observe(bear);
    });
  }

  /* ---------- Cover bear: rolls in once and waves "HI!" each time the cover comes (back) into view ----------
     The WebP plays a single time and stops on the wave, so replaying = loading it again under a fresh URL. */
  (() => {
    const bear = document.querySelector('.cover-emoji');
    const cover = document.getElementById('cover');
    if (!bear || !cover || !('IntersectionObserver' in window)) return;
    const img = bear.querySelector('.cover-emoji__bear');
    const src = img.getAttribute('src');
    const SIT_AT = 1170;                      // ms into the animation when he sits up: "HI!" + notes come alive
    const WAVE_AT = 1550;                     // ...and a moment later the speech bubble (then it comes and goes)
    const talk = chatter(bear, 'main');
    let blob = null, url = null, shown = false, first = true, t1, t4;
    fetch(src).then((r) => r.blob()).then((b) => { blob = b; }).catch(() => {});
    function play() {
      bear.classList.remove('is-waving');
      talk.stop();
      t4 = setTimeout(() => bear.classList.add('is-waving'), SIT_AT);
      if (blob) {
        const next = URL.createObjectURL(blob);
        img.onload = () => { if (url) URL.revokeObjectURL(url); url = next; img.onload = null; };
        img.src = next;
      } else {
        img.src = src + (src.includes('?') ? '&' : '?') + 'r=' + Date.now();
      }
      talk.start(WAVE_AT);
    }
    new IntersectionObserver(([e]) => {
      if (e.intersectionRatio >= 0.6 && !shown) {
        shown = true;
        clearTimeout(t1); clearTimeout(t4);
        t1 = setTimeout(play, first ? 900 : 150);        // first time: let the cover fade in
        first = false;
      } else if (e.intersectionRatio < 0.25 && shown) {
        shown = false;                                   // scrolled away: ready to play again on return
        clearTimeout(t1); clearTimeout(t4);
        talk.stop();
      }
    }, { threshold: [0, 0.25, 0.6] }).observe(cover);
  })();

  /* ---------- Entrance ---------- */
  const start = () => requestAnimationFrame(() => root.classList.add('is-loaded'));
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(start);
  } else {
    window.addEventListener('load', start);
  }
})();
