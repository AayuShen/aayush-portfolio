/* VoicePulse hero (P/07): a private phone call, seen as light.
   Two voices travel together as one braid, then separate: the customer's thread
   stays warm and rises toward a single amber reading light, the agent's dims into
   the dark. On the way, the customer's thread passes through five shades — its
   colour and its motion change, never labelled. A slow impulse of light reads the
   call from start to end (≈10.5 s), and the light settles in three soft beats,
   like a brief being written. Hover or drag along the thread to bring a shade
   into focus. Every colour below was sampled from the cabin reference photo. */
(() => {
  const cv = document.querySelector('.vp-scene');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const hero = cv.parentElement;
  const section = cv.closest('section');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- palette (sampled from the seat photograph) ---- */
  const C = {
    black: [7, 3, 1],
    maroonDeep: [43, 19, 14], maroon: [77, 33, 26], fabricLit: [119, 61, 50], fabricHi: [169, 104, 90],
    leather: [48, 24, 16], leatherLit: [110, 56, 41], leatherHi: [183, 120, 102],
    lampFall: [92, 55, 31], lampWarm: [150, 108, 71], lampAmber: [208, 172, 132], lampHot: [248, 228, 196], lampCore: [254, 252, 243],
    wall: [72, 45, 31], ivory: [244, 243, 242],
  };

  /* ---- the five shades of the customer's voice: colour + character ---- */
  const ZONES = [
    { col: C.fabricLit,  amp: 4,   freq: 17, jit: 9,   width: 6,   glow: 1.05 },  // agitated: rough, frayed, restless
    { col: C.maroon,     amp: 2.6, freq: 13, jit: .8,  width: 2.2, glow: 1.35 },  // sunk: thin, low, withdrawn
    { col: C.leatherLit, amp: .7,  freq: 5,  jit: 0,   width: 1.2, glow: 1.1 },   // flat: one taut line
    { col: C.lampWarm,   amp: 11,  freq: 7.5, jit: 0,  width: 4.5, glow: 1.0 },   // eased: a long, calm wave
    { col: C.lampAmber,  amp: 6,   freq: 4.5, jit: 0,  width: 13,  glow: 1.12 },  // open: the bundle fans out, warm
  ];
  const ZU = [0.15, 0.33, 0.51, 0.69, 0.86];   // where each shade sits along the customer's thread

  /* ---- timeline (seconds) ---- */
  const LOOP = 10.5;
  const BRAID = [0.2, 2.3];      // the impulse travels the shared braid
  const CUST = [2.3, 8.0];       // …then the customer's thread
  const AGENT = [2.3, 6.2];      // …and, dimmer, the agent's
  const BEATS = [8.0, 8.65, 9.3];

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const smooth = (a, b, v) => { v = clamp01((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  const ease = (v) => { v = clamp01(v); return v < .5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; };
  const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3);
  const mix = (a, b, m) => [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, a[2] + (b[2] - a[2]) * m];
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
  // smooth 1-D value noise
  const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const noise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };

  let W = 1, H = 1, dpr = 1, sc = 1, wide = true;
  let braid, cust, agent, P0, S, E;

  function bezierSamples(p0, c1, c2, p3, n) {
    const pts = [];
    let len = 0, px = p0[0], py = p0[1];
    for (let i = 0; i <= n; i++) {
      const u = i / n, m = 1 - u;
      const a = m * m * m, b = 3 * m * m * u, c = 3 * m * u * u, d = u * u * u;
      const x = a * p0[0] + b * c1[0] + c * c2[0] + d * p3[0];
      const y = a * p0[1] + b * c1[1] + c * c2[1] + d * p3[1];
      // tangent → normal
      const tx = 3 * m * m * (c1[0] - p0[0]) + 6 * m * u * (c2[0] - c1[0]) + 3 * u * u * (p3[0] - c2[0]);
      const ty = 3 * m * m * (c1[1] - p0[1]) + 6 * m * u * (c2[1] - c1[1]) + 3 * u * u * (p3[1] - c2[1]);
      const tl = Math.hypot(tx, ty) || 1;
      len += Math.hypot(x - px, y - py); px = x; py = y;
      pts.push({ x, y, nx: -ty / tl, ny: tx / tl, u, len });
    }
    return pts;
  }

  // per-sample parameters along the customer's thread (blended between shades)
  function zoneParams(u) {
    let wsum = 0;
    const p = { col: [0, 0, 0], amp: 0, freq: 0, jit: 0, width: 0, glow: 0 };
    ZONES.forEach((z, i) => {
      const w = Math.exp(-(((u - ZU[i]) / 0.07) ** 2)) + 1e-6;
      wsum += w;
      p.col = [p.col[0] + z.col[0] * w, p.col[1] + z.col[1] * w, p.col[2] + z.col[2] * w];
      p.amp += z.amp * w; p.freq += z.freq * w; p.jit += z.jit * w; p.width += z.width * w; p.glow += z.glow * w;
    });
    p.col = p.col.map((v) => v / wsum);
    p.amp /= wsum; p.freq /= wsum; p.jit /= wsum; p.width /= wsum; p.glow /= wsum;
    // emerge from the split, and gather into the light at the end
    const t = smooth(0, 0.1, u) * (1 - smooth(0.9, 1, u));
    p.amp *= t; p.width = p.width * (0.35 + 0.65 * t); p.jit *= t;
    // near the split, the colour is still the braid's warm leather
    p.col = mix(C.leatherHi, p.col, smooth(0, 0.09, u));
    return p;
  }

  function layout() {
    const r = hero.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    wide = W > 900;
    sc = Math.max(0.6, Math.min(W, H) / 820);
    const X = (f) => f * W, Y = (f) => f * H;
    if (wide) {
      P0 = [X(.36), Y(.79)]; S = [X(.555), Y(.6)]; E = [X(.845), Y(.285)];
      braid = bezierSamples(P0, [X(.43), Y(.8)], [X(.5), Y(.62)], S, 110);
      cust = bezierSamples(S, [X(.62), Y(.585)], [X(.72), Y(.35)], E, 260);
      agent = bezierSamples(S, [X(.63), Y(.64)], [X(.78), Y(.8)], [X(1.02), Y(.85)], 150);
    } else {
      P0 = [X(.02), Y(.47)]; S = [X(.34), Y(.38)]; E = [X(.8), Y(.14)];
      braid = bezierSamples(P0, [X(.12), Y(.48)], [X(.24), Y(.4)], S, 90);
      cust = bezierSamples(S, [X(.46), Y(.36)], [X(.6), Y(.17)], E, 220);
      agent = bezierSamples(S, [X(.46), Y(.43)], [X(.7), Y(.5)], [X(1.04), Y(.53)], 130);
    }
    // accumulated wave phase, so frequency can change along the thread without tearing
    const prep = (pts, paramsAt) => {
      let ph = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = paramsAt(pts[i].u);
        Object.assign(pts[i], p);
        if (i) ph += 2 * Math.PI * p.freq * (pts[i].u - pts[i - 1].u);
        pts[i].ph = ph;
      }
    };
    prep(cust, zoneParams);
    prep(braid, (u) => ({ col: C.leatherHi, amp: 9 * Math.pow(Math.sin(Math.PI * u), .9), freq: 3.2, jit: 0, width: 2.2, glow: 1 }));
    prep(agent, (u) => ({ col: mix(C.leatherLit, C.leather, smooth(.2, 1, u)), amp: 2.4 * smooth(0, .12, u), freq: 5, jit: 0, width: 1.8, glow: .55 * Math.pow(1 - u, 1.4) }));
    if (reduce) draw(6.4, performance.now());
  }

  /* ---- state for the impulse, focus and caption ---- */
  let pointerU = null, focusU = ZU[0], focusK = 0.25;
  let label = '', labelPrev = '', labelT = 0;

  // strand offsets: each thread is a bundle of fine light fibres
  const STRANDS = 9;

  function threadPoint(p, k, s, tt, sign = 1) {
    const wave = p.amp * Math.sin(p.ph - tt * 1.35 + k * 1.1) * (1 + k * .35);
    const j = p.jit ? ((noise(p.u * 150 + tt * 2.6 + s * 7.3) * 2 - 1) * .7 + (noise(p.u * 46 - tt * 1.3 + s * 3.1) * 2 - 1) * .3) * p.jit : 0;
    const off = sign * (wave + j) * sc + k * p.width * sc;
    return [p.x + p.nx * off, p.y + p.ny * off];
  }

  // draw one thread in short chunks so colour and brightness can change along it
  function drawThread(pts, intensityAt, tt, sign = 1, chunk = 6) {
    const n = pts.length;
    for (let c = 0; c < n - 1; c += chunk) {
      const end = Math.min(n - 1, c + chunk);
      const mid = pts[(c + end) >> 1];
      const I = intensityAt(mid.u) * mid.glow;
      if (I < 0.01) continue;
      // soft bloom along the centre: a wide faint pass, then a tighter one (the lamp-like falloff)
      ctx.beginPath();
      for (let i = c; i <= end; i++) { const q = threadPoint(pts[i], 0, 0, tt, sign); i === c ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]); }
      ctx.strokeStyle = rgba(mid.col, Math.min(.05, .016 * I));
      ctx.lineWidth = (26 + mid.width * 1.6) * sc;
      ctx.stroke();
      ctx.strokeStyle = rgba(mid.col, Math.min(.14, .045 * I));
      ctx.lineWidth = (10 + mid.width * .8) * sc;
      ctx.stroke();
      // the fibres
      ctx.lineWidth = 1.25;
      for (let s = 0; s < STRANDS; s++) {
        const k = s / (STRANDS - 1) - .5;
        ctx.strokeStyle = rgba(mid.col, Math.min(.85, (.08 + .19 * I) * (1 - Math.abs(k) * .55)));
        ctx.beginPath();
        for (let i = c; i <= end; i++) { const q = threadPoint(pts[i], k, s, tt, sign); i === c ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]); }
        ctx.stroke();
      }
    }
  }

  function headPos(t, [a, b]) { return ease((t - a) / (b - a)); }
  const impulse = (u, h, active, trailK) => {
    const head = active ? 1.5 * Math.exp(-(((u - h) / 0.05) ** 2)) : 0;
    const trail = u < h ? .55 * Math.exp(-(h - u) / 0.24) * trailK : 0;
    return head + trail;
  };

  function spark(pts, h, alpha) {
    if (alpha <= 0.01) return;
    const i = Math.min(pts.length - 1, Math.round(h * (pts.length - 1)));
    const p = pts[i];
    const r = 13 * sc;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    const col = mix(p.col, C.lampHot, .45);
    g.addColorStop(0, rgba(col, .55 * alpha));
    g.addColorStop(.35, rgba(p.col, .2 * alpha));
    g.addColorStop(1, rgba(p.col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  }

  function draw(t, now) {
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const tt = reduce ? 6.4 : now / 1000;

    // how the impulse moves this loop
    const hb = headPos(t, BRAID), hc = headPos(t, CUST), ha = headPos(t, AGENT);
    const settle = 1 - smooth(9.4, LOOP, t);                       // trails fade before the loop restarts
    const inBraid = t >= BRAID[0] && t < BRAID[1] + .2;
    const inCust = t >= CUST[0] && t < CUST[1] + .15;

    // focus: the pointer wins; otherwise the shade the impulse is reading
    let target, targetK;
    if (pointerU != null) { target = pointerU; targetK = 1; }
    else if (inCust) {
      const z = ZU.reduce((b, v, i) => (Math.abs(v - hc) < Math.abs(ZU[b] - hc) ? i : b), 0);
      target = ZU[z]; targetK = .55;
    } else { target = focusU; targetK = .2; }
    const lerp = reduce ? 1 : .045;
    focusU += (target - focusU) * lerp;
    focusK += (targetK - focusK) * lerp;
    const focusAt = (u) => 1 - focusK * .42 + focusK * 1.05 * Math.exp(-(((u - focusU) / 0.1) ** 2));

    // the shared braid: customer and agent twisted around one line
    const bI = (u) => .55 + impulse(u, hb, inBraid, settle * (t < CUST[1] ? 1 : .6));
    drawThread(braid, (u) => bI(u), tt, 1);
    const braidAgent = braid.map((p) => ({ ...p, col: C.leatherLit, glow: .7 }));
    drawThread(braidAgent, (u) => bI(u) * .7, tt, -1);

    // the agent's thread, dimming away into the dark
    drawThread(agent, (u) => .5 + .7 * impulse(u, ha, t >= AGENT[0] && t < AGENT[1], settle), tt, -1);

    // the customer's thread through the five shades
    drawThread(cust, (u) => (.55 + impulse(u, hc, inCust, settle)) * focusAt(u), tt, 1, 5);

    // sparks at the impulse heads
    if (!reduce) {
      spark(braid, hb, inBraid ? smooth(BRAID[0], BRAID[0] + .4, t) * (1 - smooth(BRAID[1] - .2, BRAID[1], t)) : 0);
      spark(cust, hc, inCust ? (1 - smooth(CUST[1] - .4, CUST[1], t)) : 0);
      spark(agent, ha, t >= AGENT[0] && t < AGENT[1] ? .45 * (1 - smooth(AGENT[1] - 1.4, AGENT[1], t)) : 0);
    }

    // the one light: a reading lamp where the customer's thread arrives
    let lamp = .5, rings = [];
    BEATS.forEach((b, i) => {
      const age = t - b;
      const amp = [1, .6, .34][i];
      if (age >= 0) { lamp += amp * .55 * Math.exp(-age * 2.4); if (age < 1.8) rings.push([age / 1.8, amp]); }
    });
    if (reduce) lamp = .62;
    const R = (wide ? .62 : .42) * H;
    let g = ctx.createRadialGradient(E[0], E[1], 0, E[0], E[1], R);
    g.addColorStop(0, rgba(C.lampWarm, .26 * lamp));
    g.addColorStop(.12, rgba(C.lampFall, .17 * lamp));
    g.addColorStop(.42, rgba(C.wall, .06 * lamp));
    g.addColorStop(1, rgba(C.wall, 0));
    ctx.fillStyle = g;
    ctx.fillRect(E[0] - R, E[1] - R, R * 2, R * 2);
    const r2 = 52 * sc;
    g = ctx.createRadialGradient(E[0], E[1], 0, E[0], E[1], r2);
    g.addColorStop(0, rgba(C.lampCore, Math.min(1, .75 * lamp)));
    g.addColorStop(.12, rgba(C.lampHot, Math.min(1, .55 * lamp)));
    g.addColorStop(.4, rgba(C.lampAmber, .16 * lamp));
    g.addColorStop(1, rgba(C.lampAmber, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(E[0], E[1], r2, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 1;
    for (const [a, amp] of rings) {
      ctx.strokeStyle = rgba(C.lampAmber, .3 * amp * (1 - a) * (1 - a));
      ctx.beginPath(); ctx.arc(E[0], E[1], (9 + easeOut(a) * 58) * sc, 0, Math.PI * 2); ctx.stroke();
    }

    // a quiet caption, like the one on SCoPe
    ctx.globalCompositeOperation = 'source-over';
    let next;
    if (pointerU != null) {
      const z = ZU.reduce((b, v, i) => (Math.abs(v - pointerU) < Math.abs(ZU[b] - pointerU) ? i : b), 0);
      next = `reading the customer · shade ${z + 1} of 5`;
    } else if (reduce) next = 'one call, two voices, five shades';
    else if (t < BRAID[1]) next = 'listening · one call, two voices';
    else if (t < 3.1) next = 'separating the customer from the agent';
    else if (t < CUST[1]) {
      const z = ZU.reduce((b, v, i) => (Math.abs(v - hc) < Math.abs(ZU[b] - hc) ? i : b), 0);
      next = `reading the customer · shade ${z + 1} of 5`;
    } else next = 'writing the brief';
    if (next !== label) { labelPrev = label; label = next; labelT = now; }
    // the old line fades out first, then the new one fades in (never both at once)
    const since = now - labelT;
    const outA = reduce ? 0 : 1 - smooth(0, 260, since);
    const inA = reduce ? 1 : smooth(300, 700, since);
    ctx.font = `500 ${wide ? 12 : 11}px Poppins, sans-serif`;
    ctx.textAlign = 'left';
    // desktop: under where the call comes in (like SCoPe); phone: the empty top-left of the scene
    const cx = wide ? P0[0] - 6 : 16, cy = wide ? P0[1] + 40 : Math.max(64, H * .09);
    if (labelPrev && outA > 0) { ctx.fillStyle = rgba(C.ivory, .4 * outA); ctx.fillText(labelPrev, cx, cy); }
    ctx.fillStyle = rgba(C.ivory, .4 * inA);
    ctx.fillText(label, cx, cy);
  }

  /* ---- interaction: hover or drag along the thread to focus a shade ---- */
  function onMove(e) {
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < S[0] - 30 || x > E[0] + 60) { pointerU = null; return; }
    let best = null, bd = Infinity;
    for (const p of cust) { const d = Math.abs(p.x - x) + Math.abs(p.y - y) * .25; if (d < bd) { bd = d; best = p; } }
    pointerU = best ? best.u : null;
    if (reduce) draw(6.4, performance.now());
  }
  section.addEventListener('pointermove', onMove);
  section.addEventListener('pointerleave', () => { pointerU = null; if (reduce) draw(6.4, performance.now()); });
  section.addEventListener('pointercancel', () => { pointerU = null; });

  /* ---- the photo's fabric-like grain ---- */
  try {
    const g = document.createElement('canvas');
    g.width = g.height = 180;
    const gx = g.getContext('2d');
    const img = gx.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = v; img.data[i + 1] = v * .8; img.data[i + 2] = v * .66; img.data[i + 3] = 255;
    }
    gx.putImageData(img, 0, 0);
    hero.style.setProperty('--vp-grain', `url(${g.toDataURL()})`);
  } catch (e) { /* grain is optional */ }

  /* ---- run only while on screen ---- */
  layout();
  if ('ResizeObserver' in window) new ResizeObserver(layout).observe(hero);
  else window.addEventListener('resize', layout);
  if (reduce) return;

  let visible = false, raf = 0, t0 = 0;
  const loop = (now) => {
    if (!t0) t0 = now;
    const t = ((now - t0) / 1000) % LOOP;
    draw(t, now);
    raf = visible ? requestAnimationFrame(loop) : 0;
  };
  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (visible && !raf) { t0 = 0; raf = requestAnimationFrame(loop); }
  }, { threshold: 0.05 }).observe(section);

  // console handle for checking single frames
  window.__vpHero = { draw: (t) => draw(t, performance.now()), stop: () => { visible = false; } };
})();
