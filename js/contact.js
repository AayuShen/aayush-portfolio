/* Contact page: clicking the email row copies the address (and says so); a mail window is one link away. */
(() => {
  const row = document.querySelector('.contact__row[data-copy]');
  if (!row) return;
  const hint = row.querySelector('.contact__hint');
  let t = 0;
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      // older browsers / no permission: fall back to a hidden textarea
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  }
  row.addEventListener('click', async () => {
    const ok = await copy(row.dataset.copy);
    hint.textContent = ok ? 'Copied' : 'Press Ctrl+C';
    row.classList.add('is-copied');
    clearTimeout(t);
    t = setTimeout(() => { hint.textContent = 'Copy'; row.classList.remove('is-copied'); }, 1800);
  });
})();

/* Contact page background: the three pastels (red, blue, yellow) are soft balls that drift around the right side
   and bounce off each other and the edges, so they never overlap. Runs only while the page is on screen. */
(() => {
  const page = document.getElementById('contact');
  if (!page) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wrap = document.createElement('div');
  wrap.className = 'contact__blobs';
  wrap.setAttribute('aria-hidden', 'true');
  page.prepend(wrap);

  // size = share of the page's shorter side; the solid part of each ball is ~80% of its radius
  const specs = [
    { cls: 'red', size: 0.56, x: 0.70, y: 0.30, vx: -1, vy: 0.6 },
    { cls: 'blue', size: 0.50, x: 0.88, y: 0.68, vx: 0.5, vy: -1 },
    { cls: 'yellow', size: 0.46, x: 0.62, y: 0.82, vx: 0.9, vy: 0.4 },
  ];
  const SPEED = 34;          // px per second, gentle
  const CORE = 0.8;          // collision radius as a share of the drawn radius
  const balls = specs.map((s) => {
    const el = document.createElement('i');
    el.className = `contact__blob contact__blob--${s.cls}`;
    wrap.appendChild(el);
    const n = Math.hypot(s.vx, s.vy);
    return { ...s, el, r: 0, cr: 0, px: 0, py: 0, vx: (s.vx / n) * SPEED, vy: (s.vy / n) * SPEED };
  });

  let W = 0, H = 0, minX = 0;
  function layout(first) {
    W = page.clientWidth; H = page.clientHeight;
    const side = Math.min(W, H);
    minX = W > 900 ? W * 0.42 : 0;        // desktop: they live on the right, beside the rows
    balls.forEach((b) => {
      b.r = side * b.size / 2; b.cr = b.r * CORE;
      b.el.style.setProperty('--d', `${(b.r * 2).toFixed(1)}px`);
      if (first) { b.px = minX + (W - minX) * (b.x - (W > 900 ? 0.42 : 0)) / (W > 900 ? 0.58 : 1); b.py = H * b.y; }
    });
    separate(); clamp();
  }
  function clamp() {
    // the solid part stays on the page; a bit of the soft edge may slip past the border
    balls.forEach((b) => {
      const pad = b.cr * 0.55;
      b.px = Math.min(Math.max(b.px, minX + pad), W - pad);
      b.py = Math.min(Math.max(b.py, pad), H - pad);
    });
  }
  function separate() {
    for (let k = 0; k < 4; k++) for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      const dx = b.px - a.px, dy = b.py - a.py, d = Math.hypot(dx, dy) || 0.01, min = a.cr + b.cr;
      if (d < min) { const push = (min - d) / 2, nx = dx / d, ny = dy / d; a.px -= nx * push; a.py -= ny * push; b.px += nx * push; b.py += ny * push; }
    }
  }
  function step(dt) {
    balls.forEach((b) => {
      b.px += b.vx * dt; b.py += b.vy * dt;
      const pad = b.cr * 0.55;
      if (b.px < minX + pad && b.vx < 0) b.vx = -b.vx;
      if (b.px > W - pad && b.vx > 0) b.vx = -b.vx;
      if (b.py < pad && b.vy < 0) b.vy = -b.vy;
      if (b.py > H - pad && b.vy > 0) b.vy = -b.vy;
    });
    // ball-to-ball: elastic bounce (heavier = bigger), then push apart so they never overlap
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      const dx = b.px - a.px, dy = b.py - a.py, d = Math.hypot(dx, dy) || 0.01;
      if (d >= a.cr + b.cr) continue;
      const nx = dx / d, ny = dy / d;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;       // closing speed along the line between them
      if (rel > 0) {
        const ma = a.cr * a.cr, mb = b.cr * b.cr, k = (2 * rel) / (ma + mb);
        a.vx -= k * mb * nx; a.vy -= k * mb * ny;
        b.vx += k * ma * nx; b.vy += k * ma * ny;
      }
    }
    separate(); clamp();
    // keep the pace steady (collisions would otherwise slowly drain or pump speed)
    balls.forEach((b) => { const v = Math.hypot(b.vx, b.vy) || 1, f = 1 + (SPEED / v - 1) * 0.02; b.vx *= f; b.vy *= f; });
  }
  function draw() {
    balls.forEach((b) => { b.el.style.transform = `translate3d(${(b.px - b.r).toFixed(1)}px, ${(b.py - b.r).toFixed(1)}px, 0)`; });
  }

  layout(true); draw();
  requestAnimationFrame(() => wrap.classList.add('is-on'));
  if (reduce) { window.addEventListener('resize', () => { layout(false); draw(); }); return; }

  let running = false, last = 0, raf = 0;
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    step(dt); draw();
    if (running) raf = requestAnimationFrame(tick);
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!e.isIntersecting) { running = false; cancelAnimationFrame(raf); }
  }).observe(page);
  window.addEventListener('resize', () => { layout(false); draw(); });
})();
