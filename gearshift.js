/* GearShift detail page: a 3D carousel of real app screens, a light/dark switch,
   steps that jump to their screen, and a gentle tilt that follows the cursor */
(() => {
  const tour = document.querySelector('.gs-tour');
  if (!tour) return;
  const page = tour.closest('section');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = tour.querySelector('.gs-tour__stage');
  const shots = [...tour.querySelectorAll('.gs-shot')];
  const dotsBox = tour.querySelector('.gs-tour__dots');
  const num = tour.querySelector('.gs-tour__num');
  const name = tour.querySelector('.gs-tour__name');
  const themeBtn = tour.querySelector('.gs-tour__theme');
  const n = shots.length;
  const HOLD = 3400;
  let cur = 0, timer = 0, visible = false, paused = false;

  page.classList.add('is-animated');
  page.querySelectorAll('.steps__icon svg *').forEach((el) => el.setAttribute('pathLength', '1'));

  const dots = shots.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', s.dataset.name);
    b.innerHTML = '<i></i>';
    b.addEventListener('click', () => go(i, true));
    dotsBox.appendChild(b);
    return b;
  });

  function go(i, user) {
    cur = (i + n) % n;
    shots.forEach((s, k) => {
      let off = k - cur;
      if (off > n / 2) off -= n;
      if (off < -n / 2) off += n;
      s.dataset.off = Math.max(-2, Math.min(2, off));
      s.classList.toggle('is-cur', off === 0);
    });
    dots.forEach((d, k) => {
      d.classList.toggle('is-on', k === cur);
      d.setAttribute('aria-selected', k === cur);
      d.classList.remove('is-run');
    });
    // restart the progress fill on the active dash
    void dots[cur].offsetWidth;
    if (!reduce && !paused && visible) dots[cur].classList.add('is-run');
    num.textContent = `${String(cur + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    name.classList.remove('is-swap');
    void name.offsetWidth;
    name.textContent = shots[cur].dataset.name;
    name.classList.add('is-swap');
    schedule(user);
  }

  function schedule() {
    clearTimeout(timer);
    if (reduce || paused || !visible) return;
    timer = setTimeout(() => go(cur + 1), HOLD);
  }
  function setPaused(p) {
    paused = p;
    tour.classList.toggle('is-paused', p);
    if (p) { clearTimeout(timer); dots[cur].classList.remove('is-run'); }
    else { void dots[cur].offsetWidth; if (visible && !reduce) dots[cur].classList.add('is-run'); schedule(); }
  }

  // click a side phone to bring it forward
  shots.forEach((s, i) => s.addEventListener('click', () => { if (i !== cur) go(i, true); }));

  // hovering the phones pauses the tour
  stage.addEventListener('pointerenter', () => setPaused(true));
  stage.addEventListener('pointerleave', () => setPaused(false));

  // light / dark app theme
  themeBtn.addEventListener('click', () => {
    const dark = !tour.classList.contains('is-dark');
    tour.classList.toggle('is-dark', dark);
    themeBtn.setAttribute('aria-pressed', dark);
    themeBtn.setAttribute('aria-label', `Switch app screens to ${dark ? 'light' : 'dark'} theme`);
  });

  // each step on the left shows its screen
  page.querySelectorAll('.steps li[data-screen]').forEach((li) => {
    const i = +li.dataset.screen;
    li.addEventListener('pointerenter', () => { go(i, true); setPaused(true); });
    li.addEventListener('pointerleave', () => setPaused(false));
  });

  // keyboard: arrows on the dots
  dotsBox.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { go(cur + 1, true); dots[cur].focus(); }
    if (e.key === 'ArrowLeft') { go(cur - 1, true); dots[cur].focus(); }
  });

  // soft 3D tilt toward the cursor
  if (!reduce) {
    let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
    const tick = () => {
      x += (tx - x) * .08; y += (ty - y) * .08;
      stage.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`);
      stage.style.setProperty('--ry', `${(x * 7).toFixed(2)}deg`);
      raf = (Math.abs(tx - x) + Math.abs(ty - y) > .002) ? requestAnimationFrame(tick) : 0;
    };
    page.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width)));
      ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height)));
      if (!raf) raf = requestAnimationFrame(tick);
    });
    page.addEventListener('pointerleave', () => { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(tick); });
  }

  // run the tour only while the page is on screen; arrive on the first screen
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => {
      const was = visible;
      visible = en.isIntersecting;
      if (visible && !was) go(0);
      if (!visible) { clearTimeout(timer); dots[cur].classList.remove('is-run'); }
    }, { threshold: .35 }).observe(tour);
  }
  go(0);
})();
