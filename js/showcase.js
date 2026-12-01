/* Project showcase (P/05 – P/10), Monolith direction:
   - sections get .is-entered once they come into view (light strips draw in, scenes fade up)
   - project heroes ease back as you scroll past them
   - a small fixed indicator shows which project you're in (rolling number, golden progress line)
   - VoicePulse: the screen tour on the detail page (the hero scene lives in voicepulse-hero.js) */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const sections = [...document.querySelectorAll('.project, .detail')];

  /* ---------- entrances ---------- */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((ens) => {
      for (const en of ens) if (en.isIntersecting) { en.target.classList.add('is-entered'); io.unobserve(en.target); }
    }, { threshold: 0.3 });
    sections.forEach((s) => io.observe(s));
  } else sections.forEach((s) => s.classList.add('is-entered'));

  /* ---------- scroll: hero exit + project indicator ---------- */
  const heroes = [...document.querySelectorAll('.project[data-project]')];
  const projSections = [...document.querySelectorAll('[data-project]')];
  const rail = document.querySelector('.prail');
  const ticks = rail ? [...rail.querySelectorAll('.prail__tick')] : [];
  const railName = rail && rail.querySelector('.prail__name');
  const ids = [...new Set(projSections.map((s) => s.dataset.project))];   // ["01","02","03"]
  let ticking = false;

  function onScroll() {
    ticking = false;
    const vh = window.innerHeight;
    if (!reduce) {
      for (const h of heroes) {
        const r = h.getBoundingClientRect();
        if (r.bottom < -50 || r.top > vh) continue;
        h.style.setProperty('--exit', clamp01(-r.top / r.height).toFixed(3));
      }
    }
    if (!rail) return;
    // which project section holds the middle of the screen?
    const mid = vh / 2;
    let cur = null;
    for (const s of projSections) {
      const r = s.getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) { cur = s; break; }
    }
    rail.classList.toggle('is-on', !!cur);
    if (!cur) return;
    const i = ids.indexOf(cur.dataset.project);
    rail.style.setProperty('--i', i);
    ticks.forEach((t, k) => t.classList.toggle('is-on', k === i));
    const label = ticks[i] ? ticks[i].textContent.trim() : '';
    if (railName && railName.textContent !== label) {
      railName.textContent = label;
      railName.classList.remove('is-swap'); void railName.offsetWidth; railName.classList.add('is-swap');
    }
    rail.classList.toggle('is-light', !cur.classList.contains('project--dark') && !cur.classList.contains('detail--dark'));
    // golden line: progress from the first project to the end of the last one
    const first = projSections[0].getBoundingClientRect();
    const last = projSections[projSections.length - 1].getBoundingClientRect();
    const total = last.bottom - first.top - vh;
    rail.style.setProperty('--p', clamp01((mid - first.top - vh / 2) / Math.max(1, total)).toFixed(4));
  }
  const kickScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  window.addEventListener('scroll', kickScroll, { passive: true });
  window.addEventListener('resize', kickScroll);
  onScroll();

  /* ---------- how far each screenshot can pan inside its 16:10 window ---------- */
  const panImgs = [...document.querySelectorAll('.vp-win__view img')];
  function setPan(img) {
    if (!img.naturalWidth) return;
    // rendered width can be wider than the window (the tour crops the app sidebar), so use the real ratio
    const view = img.parentElement;
    const zoom = view.clientWidth ? img.clientWidth / view.clientWidth : 1;
    const viewAspect = view.clientWidth ? view.clientHeight / view.clientWidth : 10 / 16;
    const pan = 1 - viewAspect / ((img.naturalHeight / img.naturalWidth) * (zoom || 1));
    const target = img.closest('.vp-shot, .vp-win');
    if (target) target.style.setProperty('--pan', `${(-Math.max(0, pan) * 100).toFixed(2)}%`);
  }
  panImgs.forEach((img) => { if (img.complete) setPan(img); else img.addEventListener('load', () => setPan(img), { once: true }); });
  window.addEventListener('resize', () => panImgs.forEach(setPan));

  /* ---------- VoicePulse detail: the pipeline screen tour ---------- */
  const tour = document.querySelector('.vp-tour');
  if (!tour) return;
  const page = tour.closest('section');
  const shots = [...tour.querySelectorAll('.vp-shot')];
  const railEl = tour.querySelector('.vp-tour__rail');
  const strip = tour.querySelector('.vp-tour__strip');
  const num = tour.querySelector('.vp-tour__num');
  const name = tour.querySelector('.vp-tour__name');
  const n = shots.length;
  const HOLD = 5400;
  let cur = 0, timer = 0, visible = false, paused = false;

  page.classList.add('is-animated');                                   // step icons draw themselves (shared CSS)
  page.querySelectorAll('.steps__icon svg *').forEach((el) => el.setAttribute('pathLength', '1'));
  tour.style.setProperty('--hold', `${(HOLD - 900) / 1000}s`);

  const tickBtns = shots.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vp-tour__tick';
    b.setAttribute('role', 'tab');
    b.innerHTML = `<span>${s.dataset.name}</span><em>${String(i + 1).padStart(2, '0')}</em>`;
    b.setAttribute('aria-label', s.dataset.name);
    b.addEventListener('click', () => go(i));
    railEl.appendChild(b);
    return b;
  });

  function placeHead() {
    const b = tickBtns[cur];
    const horizontal = getComputedStyle(railEl).flexDirection === 'row';
    const v = horizontal
      ? b.offsetLeft + b.offsetWidth / 2 - strip.offsetLeft
      : b.offsetTop + b.offsetHeight / 2 - strip.offsetTop;
    strip.style.setProperty('--head', `${Math.max(0, v)}px`);
  }

  function go(i) {
    cur = (i + n) % n;
    shots.forEach((s, k) => {
      let off = k - cur;                            // wrap into -1 … n-2: the deck cycles
      if (off > n - 2) off -= n;
      if (off < -1) off += n;
      s.dataset.off = off >= 3 ? 'far' : String(off);
      s.classList.toggle('is-cur', off === 0);
    });
    tickBtns.forEach((b, k) => { b.classList.toggle('is-on', k === cur); b.setAttribute('aria-selected', k === cur); });
    num.textContent = `${String(cur + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    name.classList.remove('is-swap'); void name.offsetWidth;
    name.textContent = shots[cur].dataset.name;
    name.classList.add('is-swap');
    placeHead();
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (reduce || paused || !visible) return;
    timer = setTimeout(() => go(cur + 1), HOLD);
  }
  const setPaused = (p) => { paused = p; if (p) clearTimeout(timer); else schedule(); };

  shots.forEach((s, i) => s.addEventListener('click', () => { if (i !== cur) go(i); }));
  tour.querySelector('.vp-tour__stage').addEventListener('pointerenter', () => setPaused(true));
  tour.querySelector('.vp-tour__stage').addEventListener('pointerleave', () => setPaused(false));
  page.querySelectorAll('.steps li[data-screen]').forEach((li) => {
    li.addEventListener('pointerenter', () => { go(+li.dataset.screen); setPaused(true); });
    li.addEventListener('pointerleave', () => setPaused(false));
  });
  railEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); tickBtns[cur].focus(); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); tickBtns[cur].focus(); }
  });
  window.addEventListener('resize', placeHead);

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => {
      const was = visible;
      visible = en.isIntersecting;
      if (visible && !was) go(cur);
      if (!visible) clearTimeout(timer);
    }, { threshold: 0.35 }).observe(tour);
  }
  go(0);
})();
