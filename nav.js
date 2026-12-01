/* Navbar behaviour:
   - every click scrolls this same page to the section in ~500 ms (no navigation, no reload)
   - the link for the section in view glows; the glow follows as you scroll
   - "Projects" opens a list of the projects (hover, focus, or first tap on touch)
   - the bar is transparent, so its text colour adapts to the section under it (light / dark)
   - letters are split so they can cascade in on load and ripple on hover; one hairline of light
     glides to the current link; the name in the bar waits on the cover, where the big name already is */
(() => {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touchOnly = window.matchMedia('(hover: none)');
  const links = [...nav.querySelectorAll('.nav__link')];
  const menu = nav.querySelector('[data-menu]');
  const menuLink = menu.querySelector('.nav__link');
  const drop = menu.querySelector('.nav__drop');
  const dropLinks = [...drop.querySelectorAll('a')];
  const sections = [...document.querySelectorAll('main > section')];
  const DURATION = 0.5;                                  // seconds
  const brand = nav.querySelector('.nav__brand');
  const linksWrap = nav.querySelector('.nav__links');

  /* ---------- split every label into letters (the text itself stays for screen readers via aria-label) ---------- */
  let g = 0;
  nav.querySelectorAll('.nav__brand > span, .nav__link > span, .nav__drop a > span').forEach((span) => {
    const text = span.textContent;
    span.parentElement.setAttribute('aria-label', span.parentElement.getAttribute('aria-label') || text);
    span.setAttribute('aria-hidden', 'true');
    span.textContent = '';
    const inDrop = !!span.closest('.nav__drop');
    [...text].forEach((c, i) => {
      const b = document.createElement('span');
      b.className = 'nav__ch';
      b.textContent = c === ' ' ? ' ' : c;
      b.style.setProperty('--i', i);
      if (!inDrop) b.style.setProperty('--g', g++);        // the dropdown has its own entrance
      span.appendChild(b);
    });
  });
  // menu letters are visible straight away (their list fades in on its own)
  nav.querySelectorAll('.nav__drop .nav__ch').forEach((b) => { b.style.setProperty('--g', 0); });

  /* ---------- one hairline of light that glides to the current link ---------- */
  const glow = document.createElement('i');
  glow.className = 'nav__glow';
  glow.setAttribute('aria-hidden', 'true');
  linksWrap.appendChild(glow);
  let moveTimer = 0;
  function placeGlow(link, animate) {
    if (!link) { glow.classList.remove('is-on'); return; }
    const word = link.querySelector(':scope > span');
    const base = linksWrap.getBoundingClientRect();
    const r = word.getBoundingClientRect();
    // letter-spacing leaves a trailing gap after the last letter; centre on the letters themselves
    const ls = parseFloat(getComputedStyle(link).letterSpacing) || 0;
    const w = Math.max(8, r.width - ls);
    glow.style.setProperty('--x', `${(r.left - base.left).toFixed(1)}px`);
    glow.style.setProperty('--w', `${w.toFixed(1)}px`);
    if (animate && glow.classList.contains('is-on') && !reduce) {
      glow.classList.add('is-moving');
      clearTimeout(moveTimer); moveTimer = setTimeout(() => glow.classList.remove('is-moving'), 520);
    }
    glow.classList.add('is-on');
  }

  /* ---------- scrolling ---------- */
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  function scrollToId(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const lenis = window.__lenis;
    if (lenis && !reduce) { lenis.scrollTo(el, { duration: DURATION, easing: easeOut }); return; }
    const from = window.scrollY, to = el.getBoundingClientRect().top + from;
    if (reduce) { window.scrollTo(0, to); return; }
    const t0 = performance.now(), ms = DURATION * 1000;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      window.scrollTo(0, from + (to - from) * easeOut(k));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- the dropdown ---------- */
  let open = false, closeTimer = 0;
  function setOpen(v) {
    open = v;
    clearTimeout(closeTimer);
    menu.classList.toggle('is-open', v);
    menuLink.setAttribute('aria-expanded', String(v));
  }
  menu.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setOpen(true); });
  menu.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') closeTimer = setTimeout(() => setOpen(false), 160); });
  menu.addEventListener('focusin', () => setOpen(true));
  menu.addEventListener('focusout', (e) => { if (!menu.contains(e.relatedTarget)) setOpen(false); });
  document.addEventListener('pointerdown', (e) => { if (open && !menu.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { setOpen(false); menuLink.blur(); } });

  /* ---------- clicks: capture them before the page's generic anchor handler (which uses a slower scroll) ---------- */
  nav.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-go]');
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    // on touch the first tap on "Projects" only opens the list
    if (a === menuLink && touchOnly.matches && !open) { setOpen(true); return; }
    setOpen(false);
    scrollToId(a.dataset.go);
    pulse(a);
  }, true);

  /* ---------- glitch burst, used when a link becomes current or is clicked ---------- */
  function pulse(el) {
    if (reduce) return;
    el.classList.remove('is-pulse'); void el.offsetWidth; el.classList.add('is-pulse');
    clearTimeout(el._p); el._p = setTimeout(() => el.classList.remove('is-pulse'), 700);
  }

  /* ---------- which section is in view ---------- */
  const KEY = { intro: 'about', resume: 'resume', summary: 'projects', contact: 'contact' };
  let curKey = null, curProj = null, tone = null, ticking = false;
  function projOf(id) { const m = /^p(\d)/.exec(id); return m ? m[1] : null; }

  function update() {
    ticking = false;
    const vh = window.innerHeight;
    // the section holding a line a third of the way down the screen decides what is "current"
    let cur = null;
    for (const s of sections) { const r = s.getBoundingClientRect(); if (r.top <= vh * 0.34 && r.bottom > vh * 0.34) { cur = s; break; } }
    const id = cur ? cur.id : '';
    const proj = projOf(id);
    const key = proj ? 'projects' : (KEY[id] || null);
    if (key !== curKey) {
      curKey = key;
      links.forEach((l) => { const on = l.dataset.key === key; l.classList.toggle('is-current', on); if (on) pulse(l); });
      placeGlow(links.find((l) => l.dataset.key === key) || null, true);
    }
    // the name in the bar waits while the cover (with the big name) fills the screen
    if (brand) brand.classList.toggle('is-away', id === 'cover' || !id);
    if (proj !== curProj) { curProj = proj; dropLinks.forEach((l) => l.classList.toggle('is-current', l.dataset.proj === proj)); }
    // colour tone for the section sitting under the bar
    let under = null;
    for (const s of sections) { const r = s.getBoundingClientRect(); if (r.top <= 30 && r.bottom > 30) { under = s; break; } }
    const t = under && under.matches('.project--dark, .detail--dark') ? 'dark' : 'light';
    if (t !== tone) { tone = t; nav.dataset.tone = t; }
  }
  let settleTimer = 0;
  const kick = () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
    clearTimeout(settleTimer); settleTimer = setTimeout(update, 140);   // once more when scrolling stops
  };
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', () => { kick(); placeGlow(links.find((l) => l.classList.contains('is-current')) || null, false); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeGlow(links.find((l) => l.classList.contains('is-current')) || null, false));
  update();
  // the bar writes itself in with the page; if the page's loaded signal is late, show it anyway
  setTimeout(() => nav.classList.add('is-in'), 1800);
})();
