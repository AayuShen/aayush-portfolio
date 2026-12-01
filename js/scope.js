/* SCoPe pages: a live planner on the hero, and animated results on the detail page */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sat = (v) => clamp(v, 0, 1);
  const smooth = (v) => { v = sat(v); return v * v * (3 - 2 * v); };
  const easeOut = (v) => 1 - Math.pow(1 - sat(v), 3);
  const easeInOut = (v) => { v = sat(v); return v < .5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; };
  const backOut = (v) => { v = sat(v); const c = 1.9; return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2); };
  const randn = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  const rand = (a, b) => a + Math.random() * (b - a);

  /* =====================================================================
     HERO — the planner at work (cross-entropy method, like SCoPe's CEM/MPC):
     sample many imagined futures, keep the best few, sample again closer to
     them, then commit to one plan. Each imagined step gets a halo that
     grows the further ahead it is (less trust), and an agent then follows it.
     ===================================================================== */
  const cv = document.querySelector('.scope-plan');
  if (cv) {
    const ctx = cv.getContext('2d');
    const section = cv.closest('section');
    const W = 1000, H = 600;
    const S = { x: 140, y: 300 };
    const INK = [232, 224, 218];
    const WARM = [242, 194, 168];
    const ACC = '184,103,63';
    const N = 44;                                   // points per sampled curve
    const ITER_T = [0, 1.9, 3.6];                   // when each CEM iteration starts
    const ITER_N = [34, 24, 16];                    // samples per iteration
    const ITER_SIG = [1, .5, .22];                  // spread per iteration
    const FINAL_T = 5.2, DRAW = 1.5;                // final plan
    const EXEC_T = FINAL_T + DRAW + .4, EXEC = 2.3; // agent follows the plan
    const FADE_T = 11.2, CYCLE = 12.2;
    const NODE_T = [.2, .4, .6, .8, 1];

    let scale = 1, t = 0, goal, plan, samples, nodes, dust = [], pointer = null, replanned = false;

    function resize() {
      const r = cv.getBoundingClientRect();
      if (!r.width) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      scale = r.width / W;
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.width * (H / W) * dpr);
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      if (reduce) draw();
    }

    function bezier(c1, c2, e) {
      const p = new Float32Array((N + 1) * 2);
      for (let i = 0; i <= N; i++) {
        const u = i / N, m = 1 - u;
        const a = m * m * m, b = 3 * m * m * u, c = 3 * m * u * u, d = u * u * u;
        p[i * 2] = a * S.x + b * c1.x + c * c2.x + d * e.x;
        p[i * 2 + 1] = a * S.y + b * c1.y + c * c2.y + d * e.y;
      }
      return p;
    }
    const at = (p, f) => {
      const k = sat(f) * N, i = Math.min(N - 1, Math.floor(k)), r = k - i;
      return { x: p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * r, y: p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * r };
    };
    function stroke(p, f) {
      if (f <= 0) return;
      const k = sat(f) * N, n = Math.floor(k);
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      for (let i = 1; i <= n; i++) ctx.lineTo(p[i * 2], p[i * 2 + 1]);
      if (n < N) { const q = at(p, f); ctx.lineTo(q.x, q.y); }
      ctx.stroke();
    }

    function pickGoal() {
      if (pointer) return { x: clamp(pointer.x, 720, 950), y: clamp(pointer.y, 80, 520) };
      return { x: rand(860, 935), y: Math.random() < .5 ? rand(120, 250) : rand(350, 480) };
    }

    function newCycle() {
      goal = pickGoal();
      replanned = false;
      const dx = goal.x - S.x, dy = goal.y - S.y;
      const bend = rand(-40, 40);
      const mean = {
        c1: { x: S.x + dx * .3, y: S.y + dy * .05 + bend },
        c2: { x: S.x + dx * .62, y: S.y + dy * .8 - bend * .4 },
      };
      plan = bezier(mean.c1, mean.c2, goal);
      nodes = NODE_T.map((u) => at(plan, u));
      samples = [];
      ITER_N.forEach((n, k) => {
        const s = ITER_SIG[k];
        const pull = [0, .6, 1][k];                 // the search drifts toward the goal
        const list = [];
        for (let j = 0; j < n; j++) {
          const ey = S.y + (goal.y - S.y) * pull + randn() * 170 * s;
          const e = { x: goal.x + randn() * 55 * s, y: ey };
          const c1 = { x: mean.c1.x + randn() * 40 * s, y: S.y + (mean.c1.y - S.y) * pull + randn() * 140 * s };
          const c2 = { x: mean.c2.x + randn() * 50 * s, y: S.y + (mean.c2.y - S.y) * pull + randn() * 190 * s };
          list.push({
            p: bezier(c1, c2, e), k,
            delay: rand(0, .45),
            base: rand(.07, .22),
            dash: Math.random() < .38,
            score: Math.hypot(e.x - goal.x, e.y - goal.y) + .25 * Math.abs(c2.y - mean.c2.y),
          });
        }
        list.sort((a, b) => a.score - b.score).forEach((c, i) => { c.elite = i < 5; });
        samples.push(...list);
      });
    }

    for (let i = 0; i < 46; i++) dust.push({ x: rand(0, W), y: rand(0, H), r: rand(.6, 1.6), v: rand(4, 12), a: rand(.04, .14), ph: rand(0, 6.3) });

    const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    const mix = (a, b, m) => [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, a[2] + (b[2] - a[2]) * m].map(Math.round);

    function ping(x, y, age, r0, r1, a0, color) {
      if (age < 0 || age > 1) return;
      ctx.beginPath();
      ctx.arc(x, y, r0 + (r1 - r0) * easeOut(age), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${color},${a0 * (1 - age)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    function hud(text, a) {
      if (a <= 0) return;
      ctx.font = '500 12.5px Poppins, sans-serif';
      ctx.fillStyle = rgba(INK, .42 * a);
      ctx.textAlign = 'left';
      ctx.fillText(text, S.x - 6, S.y + 44);
    }

    function draw(now = 0) {
      const tt = reduce ? 8 : t;
      ctx.clearRect(0, 0, W, H);
      const g = 1 - smooth((tt - FADE_T) / .9);    // whole scene fades before the next plan

      // drifting dust
      for (const d of dust) {
        ctx.fillStyle = rgba(INK, d.a * (.6 + .4 * Math.sin(now / 1400 + d.ph)));
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      }

      ctx.save();
      ctx.globalAlpha = g;
      ctx.lineCap = 'round';

      // sampled futures
      for (const c of samples) {
        const T = ITER_T[c.k];
        const grow = easeOut((tt - T - c.delay) / 1.05);
        if (grow <= 0) continue;
        const next = c.k < 2 ? ITER_T[c.k + 1] : FINAL_T;
        let warm = c.elite ? smooth((tt - T - 1.25) / .35) : 0;
        const dim = smooth((tt - next) / .7);
        warm *= 1 - dim;
        const a = c.base * (1 + warm * 2.4) * (1 - dim * .55);
        ctx.strokeStyle = rgba(mix(INK, WARM, warm), a);
        ctx.lineWidth = 1.2 + warm * .5;
        if (c.dash) { ctx.setLineDash([3, 7]); ctx.lineDashOffset = -now / 60; } else ctx.setLineDash([]);
        stroke(c.p, grow);
      }
      ctx.setLineDash([]);

      // a soft ping from the start every time the planner samples again
      ITER_T.forEach((T) => ping(S.x, S.y, (tt - T) / 1, 7, 34, .5, '232,224,218'));

      // the chosen plan draws itself, with a glowing head
      const f = easeInOut((tt - FINAL_T) / DRAW);
      if (f > 0) {
        ctx.save();
        ctx.shadowColor = `rgba(${ACC},.8)`;
        ctx.shadowBlur = 10;
        ctx.strokeStyle = `rgb(${ACC})`;
        ctx.lineWidth = 2.4;
        stroke(plan, f);
        ctx.restore();
        if (f < 1) {
          const h = at(plan, f);
          const glow = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, 26);
          glow.addColorStop(0, 'rgba(246,214,196,.9)');
          glow.addColorStop(.25, `rgba(${ACC},.45)`);
          glow.addColorStop(1, `rgba(${ACC},0)`);
          ctx.fillStyle = glow;
          ctx.beginPath(); ctx.arc(h.x, h.y, 26, 0, Math.PI * 2); ctx.fill();
        }
      }

      // imagined steps: a node per step, and a trust halo that grows with distance
      nodes.forEach((n, i) => {
        const tHit = FINAL_T + DRAW * NODE_T[i] * .92;
        const pop = backOut((tt - tHit) / .45);
        if (pop <= 0) return;
        const breathe = 1 + .07 * Math.sin(now / 700 + i * 1.3);
        const hr = (8 + i * 4.2) * pop * breathe;
        ctx.beginPath(); ctx.arc(n.x, n.y, hr, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${ACC},${.08 + i * .02})`;
        ctx.fill();
        ctx.setLineDash([2, 4]);
        ctx.strokeStyle = `rgba(${ACC},.5)`;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
        ping(n.x, n.y, (tt - tHit) / .8, 5, 20, .55, ACC);
        ctx.beginPath(); ctx.arc(n.x, n.y, 4.5 * Math.min(pop, 1.15), 0, Math.PI * 2);
        ctx.fillStyle = '#0c0a09'; ctx.fill();
        ctx.strokeStyle = `rgb(${ACC})`; ctx.lineWidth = 2; ctx.stroke();
      });

      // goal: a ring that keeps sending out ripples once the plan arrives
      const arrived = tt - (FINAL_T + DRAW);
      if (arrived > 0) {
        ctx.beginPath(); ctx.arc(goal.x, goal.y, 15, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${ACC},${.45 * smooth(arrived / .4)})`; ctx.lineWidth = 1.2; ctx.stroke();
        for (let r = 0; r < 2; r++) ping(goal.x, goal.y, ((arrived + r * .9) % 1.8) / 1.8, 15, 44, .45, ACC);
      }

      // the agent follows the plan, with a short fading trail
      const e = (tt - EXEC_T) / EXEC;
      if (e > 0 && e < 1.25) {
        const u = easeInOut(Math.min(e, 1));
        for (let k = 22; k >= 0; k--) {
          const q = at(plan, u - k * .004);
          ctx.beginPath(); ctx.arc(q.x, q.y, 3.4 - k * .11, 0, Math.PI * 2);
          ctx.fillStyle = rgba([250, 238, 230], (1 - k / 23) * (k ? .35 : .95) * (1 - smooth((e - 1) / .25)));
          ctx.fill();
        }
      }

      // start point
      ctx.beginPath(); ctx.arc(S.x, S.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = rgba(INK, 1); ctx.fill();

      // a quiet caption of what the planner is doing
      let label = '';
      if (tt < FINAL_T) {
        const k = tt < ITER_T[1] ? 0 : tt < ITER_T[2] ? 1 : 2;
        label = `imagining ${ITER_N[k]} futures · round ${k + 1}/3`;
      } else if (tt < EXEC_T) label = 'scoring trust, step by step';
      else label = 'following the plan';
      hud(label, reduce ? 0 : 1);

      ctx.restore();
    }

    newCycle();
    resize();    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(cv);
    else window.addEventListener('resize', resize);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => reduce && draw());

    if (!reduce) {
      section.addEventListener('pointermove', (ev) => {
        const r = cv.getBoundingClientRect();
        pointer = { x: (ev.clientX - r.left) / scale, y: (ev.clientY - r.top) / scale };
        // once the agent is moving, a cursor far from the goal makes the planner start over toward it
        if (!replanned && t > EXEC_T + .6 && t < FADE_T && Math.hypot(pointer.x - goal.x, pointer.y - goal.y) > 110) {
          replanned = true;
          t = Math.max(t, FADE_T);
        }
      });
      section.addEventListener('pointerleave', () => { pointer = null; });

      let visible = false, last = 0, raf = 0;
      const loop = (now) => {
        const dt = Math.min(.05, (now - (last || now)) / 1000);
        last = now;
        t += dt;
        if (t >= CYCLE) { t = 0; newCycle(); }
        draw(now);
        raf = visible ? requestAnimationFrame(loop) : 0;
      };
      new IntersectionObserver(([en]) => {
        visible = en.isIntersecting;
        if (visible && !raf) {
          if (t > FADE_T || t === 0) { t = 0; newCycle(); }   // start fresh when you arrive
          last = 0;
          raf = requestAnimationFrame(loop);
        }
      }, { threshold: .15 }).observe(section);
    }
  }

  /* =====================================================================
     DETAIL — step icons draw themselves, the chart's dots slide in from
     "chance" to their score, and the key numbers count up.
     ===================================================================== */
  const detail = document.getElementById('p1-detail');
  if (!detail || reduce || !('IntersectionObserver' in window)) return;

  detail.classList.add('is-animated');
  detail.querySelectorAll('.steps__icon svg *').forEach((el) => el.setAttribute('pathLength', '1'));

  const countUp = (el, to, dur, fmt, delay = 0) => {
    const t0 = performance.now() + delay;
    const tick = (now) => {
      const v = easeOut((now - t0) / dur);
      el.textContent = fmt(to * v);
      if (v < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  // numbers in the text
  const nums = detail.querySelectorAll('.count');
  nums.forEach((el) => { el.textContent = '0'; });
  const numIO = new IntersectionObserver((ens) => {
    for (const en of ens) {
      if (!en.isIntersecting) continue;
      numIO.unobserve(en.target);
      const to = +en.target.dataset.count;
      countUp(en.target, to, 1700, (v) => Math.round(v).toLocaleString('en-US'), 500);
    }
  }, { threshold: 1 });
  nums.forEach((el) => numIO.observe(el));

  // the dot plot
  const fig = detail.querySelector('.chart-card');
  const svg = fig && fig.querySelector('.dotplot');
  if (!svg) return;
  const CHANCE_X = 182.7;
  const rows = [...svg.querySelectorAll('.dotplot__row')];
  rows.forEach((row, i) => {
    row.style.setProperty('--i', i);
    const c = row.querySelector('circle');
    c.style.setProperty('--dx', `${(CHANCE_X - +c.getAttribute('cx')).toFixed(1)}px`);
    const val = row.querySelector('.val');
    val.dataset.to = val.textContent;
    val.textContent = '0.50';
  });
  const best = svg.querySelector('.dotplot__row.is-best');
  if (best) {
    const c = best.querySelector('circle');
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    ring.setAttribute('class', 'pulse');
    ring.setAttribute('cx', c.getAttribute('cx'));
    ring.setAttribute('cy', c.getAttribute('cy'));
    ring.setAttribute('r', '5');
    best.insertBefore(ring, c);
  }

  const chartIO = new IntersectionObserver(([en]) => {
    if (!en.isIntersecting) return;
    chartIO.disconnect();
    setTimeout(() => {
      fig.classList.add('is-play');
      rows.forEach((row, i) => {
        const val = row.querySelector('.val');
        const to = parseFloat(val.dataset.to);
        countUp(val, 1, 1100, (v) => (.5 + (to - .5) * v).toFixed(2), 450 + i * 130);
      });
    }, 350);
  }, { threshold: .45 });
  chartIO.observe(fig);
})();
