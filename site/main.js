(() => {
  'use strict';
  const D = window.SITE, $ = (id) => document.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const CLASS = ['not inflamed', 'inflamed'];

  /* ---------- lens on the opening slide ---------- */
  (() => {
    const tissue = $('tissue'), lens = $('lens'), inner = lens.firstElementChild, read = $('read');
    const ZOOM = 2;
    let cur = 0, W = 0, H = 0, L = 0, x = 0.42, y = 0.55, tx = x, ty = y, auto = !still, idle = 0, t0 = 0, seen = true, raf = 0, state = '';

    const size = () => {
      W = tissue.clientWidth; H = tissue.clientHeight; L = lens.offsetWidth;
      inner.style.width = W * ZOOM + 'px'; inner.style.height = H * ZOOM + 'px';
      paint();
    };
    /* grid letters a to z hold the model's mean score under the lens, from non-inflamed to inflamed */
    const look = () => {
      const g = D.hero[cur].grid, c = g[clamp(Math.floor(y * g.length), 0, g.length - 1)][clamp(Math.floor(x * g[0].length), 0, g[0].length - 1)];
      if (c === '.') return ['No tissue here', '#534c7a'];
      const v = c.charCodeAt(0) - 97;
      return v >= 15 ? ['Looks inflamed', '#b5273a'] : v <= 9 ? ['Looks not inflamed', '#1f62a6'] : ['Somewhere between', '#534c7a'];
    };
    function paint() {
      const px = x * W, py = y * H, r = L / 2, b = 4;
      lens.style.transform = `translate(${px - r}px, ${py - r}px)`;
      inner.style.transform = `translate(${r - b - px * ZOOM}px, ${r - b - py * ZOOM}px)`;
      const [text, color] = look();
      if (state !== text) { state = text; read.textContent = text; tissue.style.setProperty('--ring', color); }
      const rw = read.offsetWidth;
      read.style.transform = `translate(${clamp(px - rw / 2, 0, Math.max(0, W - rw))}px, ${py + r - 14}px)`;
    }
    function frame(now) {
      raf = 0;
      if (!t0) t0 = now;
      if (auto) {
        const t = (now - t0) / 1000;
        tx = 0.47 + 0.3 * Math.sin(t * 0.43); ty = 0.55 + 0.26 * Math.sin(t * 0.61 + 0.6);
      }
      const k = auto ? 0.04 : 0.24;
      x += (tx - x) * k; y += (ty - y) * k;
      paint();
      if (seen && (auto || Math.abs(tx - x) + Math.abs(ty - y) > 0.0005)) wake();
    }
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const go = (nx, ny) => {
      clearTimeout(idle); auto = false;
      tx = clamp(nx, 0, 1); ty = clamp(ny, 0, 1);
      if (still) { x = tx; y = ty; }
      wake();
    };
    const rest = () => { clearTimeout(idle); if (!still) idle = setTimeout(() => { t0 = 0; auto = true; wake(); }, 2500); };
    const at = (e) => { const b = tissue.getBoundingClientRect(); go((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); };
    tissue.addEventListener('pointermove', at);
    tissue.addEventListener('pointerdown', at);
    tissue.addEventListener('pointerleave', rest);
    tissue.addEventListener('pointercancel', rest);
    tissue.addEventListener('blur', rest);
    tissue.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d) { e.preventDefault(); go(tx + d[0] * 0.05, ty + d[1] * 0.05); }
    });

    const full = $('full'), swap = $('swap'), note = $('slide-note');
    full.addEventListener('click', () => {
      const on = tissue.classList.toggle('mapped');
      full.textContent = on ? 'Hide full map' : 'Show full map';
    });
    const describe = () => {
      const h = D.hero[cur];
      note.textContent = `Stomach tumour ${h.id}. The lab measured it as ${CLASS[h.y]}, and my model ${h.y === h.call ? 'agrees' : 'disagrees'}.`;
    };
    swap.addEventListener('click', async () => {
      swap.disabled = true;
      const n = (cur + 1) % D.hero.length, he = new Image(), map = new Image();
      he.src = `site/slide-${n + 1}.webp`; map.src = `site/map-${n + 1}.png`;
      await Promise.allSettled([he.decode(), map.decode()]);
      const stage = tissue.parentElement, off = stage.clientWidth;
      stage.style.overflow = 'hidden';
      const o = { duration: still ? 0 : 320, easing: 'cubic-bezier(0.6, 0, 0.8, 0.2)', fill: 'forwards' };
      const leave = tissue.animate([{ translate: '0' }, { translate: off + 'px' }], o);
      await leave.finished;
      cur = n;
      tissue.style.setProperty('--ar', D.hero[n].w / D.hero[n].h);
      tissue.querySelectorAll('.he').forEach((i) => { i.src = he.src; });
      tissue.querySelectorAll('.map').forEach((i) => { i.src = map.src; });
      describe(); size();
      const enter = tissue.animate([{ translate: -off + 'px' }, { translate: '0' }], { duration: still ? 0 : 520, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      leave.cancel();
      await enter.finished;
      stage.style.overflow = '';
      swap.disabled = false;
    });

    describe();
    new ResizeObserver(size).observe(tissue);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(tissue);
  })();

  /* ---------- game 1: inflamed or not ---------- */
  (() => {
    const fit = $('q-fit'), img = $('q-img'), map = $('q-map'), body = $('q-body');
    const [you, model] = $('q-score').children;
    const ROUNDS = 5;
    let deck = [], set = [], k = 0, mine = 0, its = 0;

    const slideUrl = (q) => `public_demo/img/slides/${q.id}.jpg`;
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const deal = () => {
      if (deck.length < ROUNDS) {
        /* alternate the classes so every round of five has both */
        const a = shuffle(D.quiz.filter((q) => !q.y)), b = shuffle(D.quiz.filter((q) => q.y));
        deck = a.flatMap((q, i) => (b[i] ? [q, b[i]] : [q]));
      }
      set = shuffle(deck.splice(0, ROUNDS)); k = mine = its = 0;
      document.querySelectorAll('#q-score i').forEach((i) => { i.className = ''; });
    };
    const pct = (z) => clamp((z + 3) / 6, 0, 1) * 100;
    const mark = (row, ok) => { row.children[k + 1].className = ok ? 'ok' : 'no'; };

    function ask() {
      const q = set[k];
      fit.classList.remove('mapped');
      $('quiz').classList.remove('answered');
      map.removeAttribute('src');
      fit.style.setProperty('--ar', q.w / q.h);
      img.src = slideUrl(q);
      map.src = `public_demo/img/maps/${q.id}_m${q.m}_t.png`;
      if (set[k + 1]) new Image().src = slideUrl(set[k + 1]);
      body.innerHTML = `<p class="big">Slide ${k + 1} of ${ROUNDS}. What do you think?</p>
        <p>A hint: inflamed tumours are full of immune cells, which show up as tiny, dense purple dots.</p>
        <div class="guess"><button type="button" data-g="1" style="--c:var(--hot)">Inflamed</button><button type="button" data-g="0" style="--c:var(--cold)">Not inflamed</button></div>`;
    }
    function answer(g) {
      const q = set[k], ok = g === q.y, mok = q.c === q.y;
      mine += ok; its += mok;
      mark(you, ok); mark(model, mok);
      fit.classList.add('mapped');
      $('quiz').classList.add('answered');
      if (fit.getBoundingClientRect().top < 0) fit.parentElement.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
      const verdict = ok ? (mok ? 'You both got it.' : 'You got it. The model didn\'t.') : (mok ? 'The model got this one.' : 'You both missed it.');
      body.innerHTML = `<p class="big">It's ${CLASS[q.y]}. ${verdict}</p>
        <div class="genes" role="img" aria-label="Measured expression of ten genes compared with the model's estimate">${D.genes.map((n, i) =>
          `<div><span>${n}</span><u><b style="left:${pct(q.z[i])}%"></b><s data-l="${pct(q.e[i])}"></s></u></div>`).join('')}</div>
        <p class="key">Expression of the ten genes, low to high. The top five go with inflamed tumours, the bottom five with the rest. Dots are what the lab measured. Rings are the model's estimate, averaged from the five closest reference slides it found.</p>
        <div class="btns"><button type="button" data-next>${k + 1 < ROUNDS ? 'Next slide' : 'See the result'}</button></div>`;
      body.getBoundingClientRect();
      body.querySelectorAll('s').forEach((s) => { s.style.left = s.dataset.l + '%'; });
      body.querySelector('[data-next]').focus({ preventScroll: true });
    }
    function finish() {
      const line = mine === its ? 'Five out of five! It\'s a draw.' : mine >= 3 ? 'Good eye. CCMIL wins this time.' : 'CCMIL wins this time.';
      body.innerHTML = `<p class="big">${line} You ${mine}, CCMIL ${its}.</p>
        <p>Remember, I picked these from its good calls. Over all ${D.overall.n} held-out patients it gets ${D.overall.right} right. It doesn't replace the RNA test, but it only needs a slide the hospital already has.</p>
        <div class="btns"><button type="button" data-again>Play five more</button></div>`;
    }
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.g) answer(+b.dataset.g);
      else if ('next' in b.dataset) { k++; if (k < ROUNDS) ask(); else finish(); }
      else { deal(); ask(); }
    });
    new IntersectionObserver((es, io) => {
      if (es.some((e) => e.isIntersecting)) { io.disconnect(); deal(); ask(); }
    }, { rootMargin: '900px' }).observe($('quiz'));
  })();

  /* ---------- search by case ---------- */
  (() => {
    const hits = $('s-hits'), picks = $('s-picks'), query = $('s-query');
    const thumb = (id) => `public_demo/img/thumbs/${id}.jpg`;
    const cls = (y) => `<b class="${y ? 'hot' : 'cold'}">${y ? 'Inflamed' : 'Not inflamed'}</b>`;
    const show = (i, move) => {
      const q = D.search[i];
      query.src = `public_demo/img/slides/${q.id}.jpg`;
      $('s-label').innerHTML = `Your slide, measured as ${CLASS[q.y]}`;
      $('s-open').href = `public_demo/index.html#/tcga/${q.id}/${q.m}`;
      hits.innerHTML = q.hits.map(([id, y]) => `<li><div class="frame"><img src="${thumb(id)}" alt="Slide ${id}"></div><p>${cls(y)}${id.slice(5, 12)}</p></li>`).join('');
      [...picks.children].forEach((b, j) => b.setAttribute('aria-pressed', i === j));
      if (move && !still) {
        const from = query.getBoundingClientRect();
        query.animate([{ opacity: 0 }, { opacity: 1 }], 300);
        [...hits.children].forEach((li, n) => {
          const to = li.getBoundingClientRect();
          li.animate([{ transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(0.4)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
            { duration: 620, delay: 180 + n * 80, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' });
        });
      }
    };
    picks.innerHTML = D.search.map((q, i) => `<button type="button" aria-label="Search with example ${i + 1}, ${CLASS[q.y]}"><img src="${thumb(q.id)}" alt="" loading="lazy"></button>`).join('');
    picks.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show([...picks.children].indexOf(b), true); });
    show(0, false);
    new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); show(0, true); } }, { threshold: 0.35 }).observe(hits);
  })();

  /* ---------- model map against spatial RNA ---------- */
  (() => {
    const V = D.visium, fit = $('v-fit'), img = $('v-img'), cut = $('v-cut'), picks = $('v-picks');
    const layers = [[$('v-model'), 't'], [$('v-rna'), 's']], K = 1.5;
    let q = V.sections[0], raf = 0, sweep = 0, at = 50, drag = false;
    const setCut = (v) => { at = clamp(v, 0, 100); fit.style.setProperty('--cut', at + '%'); cut.setAttribute('aria-valuenow', Math.round(at)); };
    /* spots pop in as a ring growing out of the centre; p runs from 0 to 1 */
    const paint = (p) => {
      const far = Math.hypot(q.w, q.h) / 2;
      layers.forEach(([c, key]) => {
        const g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        for (let i = 0; i < q.x.length; i++) {
          const d = Math.hypot(q.x[i] - q.w / 2, q.yy[i] - q.h / 2) / far, s = clamp((p * 1.25 - d) / 0.25, 0, 1);
          if (!s) continue;
          g.fillStyle = V.lut[q[key][i]];
          g.beginPath(); g.arc(q.x[i] * K, q.yy[i] * K, q.r * K * s * (1 + 0.9 * Math.sin(Math.PI * s)), 0, 7); g.fill();
        }
      });
    };
    const stopSweep = () => { cancelAnimationFrame(sweep); sweep = 0; };
    const play = () => {
      cancelAnimationFrame(raf); stopSweep(); setCut(50);
      if (still) { paint(1); return; }
      const t0 = performance.now();
      const grow = (t) => { const p = clamp((t - t0) / 1300, 0, 1); paint(p); if (p < 1) raf = requestAnimationFrame(grow); };
      raf = requestAnimationFrame(grow);
      /* then the line sweeps across once, so it is clear that it moves */
      const glide = (t) => {
        const p = clamp((t - t0 - 1500) / 3200, 0, 1);
        if (p) setCut(50 + 42 * Math.sin(2 * Math.PI * p * p * (3 - 2 * p)));
        if (p < 1) sweep = requestAnimationFrame(glide);
      };
      sweep = requestAnimationFrame(glide);
    };
    const load = (i) => {
      q = V.sections[i];
      cancelAnimationFrame(raf); stopSweep();
      fit.style.setProperty('--ar', q.w / q.h);
      img.src = `public_demo/img/visium/${q.id}.jpg`;
      layers.forEach(([c]) => { c.width = q.w * K; c.height = q.h * K; });
      $('v-line').textContent = q.y ? 'This one is inflamed.' : 'This one is not inflamed.';
      $('v-text').textContent = `Taken as a whole, CCMIL calls it right. The map shows ${q.x.length.toLocaleString('en')} spots, each coloured by its rank within this section, so red and blue show up in every tumour.`;
      $('v-open').href = `public_demo/index.html#/visium/${q.id}/${q.m}`;
      [...picks.children].forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    };
    picks.innerHTML = V.sections.map((s, i) => `<button type="button">${i ? 'Second' : 'First'} tumour</button>`).join('');
    picks.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { load([...picks.children].indexOf(b)); play(); } });
    const move = (e) => { const r = fit.getBoundingClientRect(); setCut((e.clientX - r.left) / r.width * 100); };
    fit.addEventListener('pointerdown', (e) => { if (e.button) return; drag = true; stopSweep(); fit.setPointerCapture(e.pointerId); move(e); });
    fit.addEventListener('pointermove', (e) => { if (drag) move(e); });
    ['pointerup', 'pointercancel'].forEach((n) => fit.addEventListener(n, () => { drag = false; }));
    cut.addEventListener('keydown', (e) => {
      const to = { ArrowLeft: at - 5, ArrowDown: at - 5, ArrowRight: at + 5, ArrowUp: at + 5, Home: 0, End: 100 }[e.key];
      if (to !== undefined) { e.preventDefault(); stopSweep(); setCut(to); }
    });
    document.querySelector('.ramp i').style.background = `linear-gradient(90deg, ${V.lut.join(',')})`;
    load(0);
    new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); play(); } }, { threshold: 0.45 }).observe(fit);
  })();

  /* ---------- game 2: find the nuclei, then name them ---------- */
  (() => {
    const N = D.nuclei, cv = $('n-canvas'), ctx = cv.getContext('2d'), body = $('n-body'), field = cv.parentElement, timer = $('n-timer');
    const REACH = 12, SECONDS = 20, TW = 210, TH = TW * N.h / N.w;
    const TILES = [[30, 20], [230, 180], [20, 330], [440, 40]];
    const ASK = 8, WIDE = 380;
    const COLOR = { n: '#ff4d5e', i: '#8ccbff', c: '#ffdf80', x: '#ffffff' };
    const NAME = { n: 'Tumour cells', i: 'Immune cells', c: 'Connective tissue', x: 'Dead cells' };
    const ONE = { n: 'a tumour cell', i: 'an immune cell', c: 'connective tissue' };
    const HINT = { n: ['Tumour cell', 'Large and paler, often with a dot inside'], i: ['Immune cell', 'Small, round and dark'], c: ['Connective tissue', 'Long and thin'] };
    const FULL = { x: 0, y: 0, w: N.w };
    const pic = new Image();
    let round = 0, cam = { ...FULL }, mode = 'ready', inside = [], hits = new Set(), misses = [], layer = 'model', shown = 0, clock = 0, busy = false, ticker = 0;
    let played = false, found = [0, 0, 0], asked = [], at = 0, named = [0, 0], open = false;

    const view = () => ({ s: cv.width / cam.w, x: cam.x, y: cam.y });
    const dot = (p, r, fill, stroke, lw) => {
      const v = view(), a = (p[0] - v.x) * v.s, b = (p[1] - v.y) * v.s;
      ctx.beginPath(); ctx.arc(a, b, r * cv.width / 1352, 0, 7);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.strokeStyle = stroke; ctx.lineWidth = lw * cv.width / 1352; ctx.stroke();
    };
    function draw() {
      if (!pic.naturalWidth) return;
      const k = pic.naturalWidth / N.w;
      ctx.drawImage(pic, cam.x * k, cam.y * k, cam.w * k, cam.w * N.h / N.w * k, 0, 0, cv.width, cv.height);
      if (mode === 'play' || mode === 'done') {
        if (mode === 'done') inside.forEach((p, i) => { if (!hits.has(i)) dot(p, 30, null, '#fff', 5); });
        hits.forEach((i) => dot(inside[i], 20, '#fff', '#21194a', 5));
        misses.forEach((p) => {
          const v = view(), a = (p[0] - v.x) * v.s, b = (p[1] - v.y) * v.s, r = 11 * cv.width / 1352;
          ctx.beginPath(); ctx.moveTo(a - r, b - r); ctx.lineTo(a + r, b + r); ctx.moveTo(a + r, b - r); ctx.lineTo(a - r, b + r);
          ctx.strokeStyle = '#21194a'; ctx.lineWidth = 6 * cv.width / 1352; ctx.stroke();
        });
      }
      if (mode === 'name') asked.forEach((q, i) => {
        if (i < at || (i === at && open)) dot(q.p, 20, COLOR[q.p[2]], '#21194a', 5);
        if (i === at) { dot(q.p, 58, null, '#21194a', 15); dot(q.p, 58, null, '#fff', 7); }
      });
      if (mode === 'all') {
        const [tx, ty] = TILES[round % TILES.length], cx = tx + TW / 2, cy = ty + TH / 2;
        N[layer].forEach((p) => { if (Math.hypot(p[0] - cx, p[1] - cy) <= shown) dot(p, 13, COLOR[p[2]], '#21194a', 3); });
      }
    }
    const tween = (ms, step) => new Promise((done) => {
      if (still) { step(1); draw(); done(); return; }
      const s = performance.now();
      const f = (now) => {
        const t = clamp((now - s) / ms, 0, 1); step(1 - Math.pow(1 - t, 3)); draw();
        if (t < 1) requestAnimationFrame(f); else done();
      };
      requestAnimationFrame(f);
    });
    const fly = (to, ms) => { const a = { ...cam }; return tween(ms, (t) => { for (const q of ['x', 'y', 'w']) cam[q] = a[q] + (to[q] - a[q]) * t; }); };
    const fits = (p) => { const [x, y] = TILES[round % TILES.length]; return p[0] >= x + 3 && p[0] <= x + TW - 3 && p[1] >= y + 3 && p[1] <= y + TH - 3; };

    /* greedy one-to-one matching, closest pairs first; returns prediction index -> reference index */
    const match = (P, G) => {
      const pairs = [], a = new Map(), b = new Set();
      P.forEach((p, i) => G.forEach((g, j) => { const d = Math.hypot(p[0] - g[0], p[1] - g[1]); if (d <= REACH) pairs.push([d, i, j]); }));
      pairs.sort((m, n) => m[0] - n[0]).forEach(([, i, j]) => { if (!a.has(i) && !b.has(j)) { a.set(i, j); b.add(j); } });
      return a;
    };

    function ready() {
      mode = 'ready';
      body.innerHTML = `<p class="big">First, click or tap every nucleus you can see.</p>
        <p>You get ${SECONDS} seconds on one small tile. A click counts if it lands within ${REACH} pixels of a nucleus, the same rule we used in the paper. Then we circle eight nuclei and you name them.</p>
        <div class="btns"><button type="button" data-a="start">Start</button><button type="button" data-a="skip">Just show me the model</button></div>`;
    }
    async function start() {
      if (busy) return;
      busy = true; played = true;
      const [x, y] = TILES[round % TILES.length];
      inside = N.expert.filter(fits); hits = new Set(); misses = [];
      mode = 'ready';
      body.innerHTML = '<p class="tally" id="n-tally">0</p><p>nuclei found</p><div class="btns"><button type="button" data-a="stop">I\'m done</button></div>';
      if (field.getBoundingClientRect().top < 0 || field.getBoundingClientRect().bottom > innerHeight) field.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
      await fly({ x, y, w: TW }, 900);
      busy = false; mode = 'play'; field.classList.add('live'); timer.hidden = false; clock = performance.now();
      const bar = timer.firstElementChild;
      const tick = () => {
        const left = 1 - (performance.now() - clock) / (SECONDS * 1000);
        bar.style.transform = `scaleX(${clamp(left, 0, 1)})`;
        if (left <= 0) stop(); else ticker = requestAnimationFrame(tick);
      };
      tick();
    }
    function stop() {
      if (mode !== 'play') return;
      cancelAnimationFrame(ticker);
      mode = 'done'; field.classList.remove('live'); timer.hidden = true; draw();
      const P = N.model.filter(fits), m = match(P, inside).size, n = inside.length;
      const f1 = (tp, extra) => (2 * tp / (tp + extra + n)).toFixed(2);
      const h = hits.size;
      found = [h, m, n];
      const line = h >= m ? 'You kept up with the model.' : h > n / 2 ? 'Good eyes.' : h ? 'It\'s harder than it looks.' : 'Not a single one!';
      body.innerHTML = `<p class="big">${line} There were ${n}.</p>
        <table class="vs"><thead><tr><th></th><th>You</th><th>Model</th></tr></thead><tbody>
        <tr><th>Found</th><td>${h}</td><td>${m}</td></tr>
        <tr><th>False alarms</th><td>${misses.length}</td><td>${P.length - m}</td></tr>
        <tr><th>F1 score</th><td>${f1(h, misses.length)}</td><td>${f1(m, P.length - m)}</td></tr></tbody></table>
        <div class="btns"><button type="button" data-a="name">Now name them</button><button type="button" data-a="again">Try another tile</button></div>`;
      body.querySelector('button').focus({ preventScroll: true });
    }

    /* stage two: a wider view, because cell type depends on the surroundings */
    async function name() {
      if (busy) return;
      busy = true; mode = 'zoom';
      const [tx, ty] = TILES[round % TILES.length], vh = WIDE * N.h / N.w;
      const v = { x: clamp(tx + TW / 2 - WIDE / 2, 0, N.w - WIDE), y: clamp(ty + TH / 2 - vh / 2, 0, N.h - vh), w: WIDE };
      const said = new Map([...match(N.model, N.expert)].map(([i, j]) => [j, N.model[i][2]]));
      const pool = { n: [], i: [], c: [] };
      N.expert.forEach((p, j) => { if (p[0] > v.x + 20 && p[0] < v.x + v.w - 20 && p[1] > v.y + 20 && p[1] < v.y + vh - 20) pool[p[2]].push({ p, model: said.get(j) }); });
      const mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
      Object.values(pool).forEach(mix);
      const pick = [...pool.n.splice(0, 3), ...pool.c.splice(0, 2), ...pool.i.splice(0, 3)];
      asked = mix([...pick, ...mix([...pool.n, ...pool.c, ...pool.i]).slice(0, ASK - pick.length)]);
      at = 0; named = [0, 0]; open = false;
      body.innerHTML = `<p class="big" id="n-ask"></p><p id="n-said">We've zoomed out a little, because the surroundings help. The model does the same.</p>
        <div class="types">${Object.keys(HINT).map((k) => `<button type="button" data-c="${k}"><i style="background:${COLOR[k]}"></i><div>${HINT[k][0]}<span>${HINT[k][1]}</span></div></button>`).join('')}</div>`;
      $('n-ask').textContent = `What is the circled one? 1 of ${ASK}`;
      if (field.getBoundingClientRect().top < 0) field.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
      await fly(v, 900);
      mode = 'name'; draw(); busy = false;
    }
    async function reply(k) {
      if (busy || mode !== 'name') return;
      busy = true; open = true;
      const q = asked[at], t = q.p[2], types = body.querySelector('.types');
      named[0] += k === t; named[1] += q.model === t;
      const model = q.model === t ? 'So did the model.' : q.model ? `The model said ${ONE[q.model] || 'a dead cell'}.` : 'The model didn\'t find this one.';
      $('n-said').textContent = k === t ? `Yes, ${ONE[t]}. ${model}` : `No, it's ${ONE[t]}. ${q.model === t ? 'The model got it.' : model}`;
      types.classList.add('wait');
      types.querySelector(`[data-c=${t}]`).classList.add('yes');
      if (k !== t) types.querySelector(`[data-c=${k}]`).classList.add('wrong');
      draw();
      await new Promise((r) => { setTimeout(r, 1300); });
      open = false; at++; busy = false;
      if (at === ASK) { verdict(); return; }
      types.classList.remove('wait');
      types.querySelectorAll('button').forEach((b) => { b.className = ''; });
      $('n-ask').textContent = `What is the circled one? ${at + 1} of ${ASK}`;
      draw();
    }
    function verdict() {
      const [u, m] = named, line = u > m ? 'You named more than the model.' : u === m ? 'You and the model tie on names.' : u >= ASK / 2 ? 'Not bad for a human.' : 'Naming is the hard part.';
      draw();
      body.innerHTML = `<p class="big">${line}</p>
        <table class="vs"><thead><tr><th></th><th>You</th><th>Model</th></tr></thead><tbody>
        <tr><th>Found, of ${found[2]}</th><td>${found[0]}</td><td>${found[1]}</td></tr>
        <tr><th>Named right, of ${ASK}</th><td>${u}</td><td>${m}</td></tr></tbody></table>
        <div class="btns"><button type="button" data-a="all">See all of them</button><button type="button" data-a="again">Play again</button></div>`;
      body.querySelector('button').focus({ preventScroll: true });
    }
    function legend() {
      const L = N[layer], c = {};
      L.forEach((p) => { c[p[2]] = (c[p[2]] || 0) + 1; });
      body.innerHTML = `<p class="big">${layer === 'model' ? `The model found ${L.length} nuclei and named each one.` : `The reference annotation has ${L.length}.`}</p>
        <ul class="cells">${Object.keys(NAME).filter((k) => c[k]).map((k) => `<li><i style="background:${COLOR[k]}"></i>${NAME[k]}, ${c[k]}</li>`).join('')}</ul>
        <div class="btns"><button type="button" data-a="model" aria-pressed="${layer === 'model'}">Model</button><button type="button" data-a="expert" aria-pressed="${layer === 'expert'}">Reference</button><button type="button" data-a="again">Play</button></div>`;
    }
    async function all() {
      if (busy) return;
      busy = true; layer = 'model'; mode = 'zoom';
      await fly(FULL, 900);
      mode = 'all'; legend();
      await tween(1100, (t) => { shown = t * 760; });
      busy = false;
    }
    body.addEventListener('click', (e) => {
      const pressed = e.target.closest('button'), a = pressed?.dataset.a;
      if (pressed?.dataset.c) { reply(pressed.dataset.c); return; }
      if (!a || busy) return;
      if (a === 'start') start();
      else if (a === 'skip' || a === 'all') all();
      else if (a === 'stop') stop();
      else if (a === 'name') name();
      else if (a === 'again') { if (played) round++; hits = new Set(); misses = []; start(); }
      else { layer = a; legend(); draw(); body.querySelector(`[data-a=${a}]`).focus({ preventScroll: true }); }
    });
    cv.addEventListener('pointerdown', (e) => {
      if (mode !== 'play') return;
      const b = cv.getBoundingClientRect(), p = [cam.x + (e.clientX - b.left) / b.width * cam.w, cam.y + (e.clientY - b.top) / b.height * cam.w * N.h / N.w];
      let best = -1, d = REACH, again = false;
      inside.forEach((g, i) => {
        const q = Math.hypot(g[0] - p[0], g[1] - p[1]);
        if (q > REACH) return;
        if (hits.has(i)) again = true; else if (q <= d) { d = q; best = i; }
      });
      const cut = N.expert.some((g) => !inside.includes(g) && Math.hypot(g[0] - p[0], g[1] - p[1]) <= REACH * 1.5);
      if (best >= 0) hits.add(best); else if (!again && !cut) misses.push(p);
      $('n-tally').textContent = hits.size;
      draw();
      if (hits.size === inside.length) stop();
    });

    ready();
    new IntersectionObserver((es, io) => {
      if (es.some((e) => e.isIntersecting)) { io.disconnect(); pic.onload = draw; pic.src = 'site/nuclei.webp'; }
    }, { rootMargin: '900px' }).observe(cv);
  })();

  /* ---------- copy email ---------- */
  $('copy').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText('sigrid.vila@upc.edu'); b.textContent = 'Copied'; }
    catch { getSelection().selectAllChildren(document.querySelector('.mail')); b.textContent = 'Selected, now press copy'; }
    setTimeout(() => { b.textContent = 'Copy address'; }, 1800);
  });
})();
