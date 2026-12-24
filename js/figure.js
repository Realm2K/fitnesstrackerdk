// The pictures of the exercises and the muscle map. The movements themselves are in js/3d/moves.js, the drawing in js/3d/stage.js.
// One 3D picture exists for the whole app. It moves into whichever place on the page asks for it. Lists use ready-made pictures (img/).
const Figure = (() => {
  const thumb = id => `<img class="fig" src="img/${id}.webp" alt="" width="300" height="250" loading="lazy" decoding="async">`;
  const still = (id, t, cls = '') => `<img class="fig ${cls}" src="img/${id}-${t}.webp" alt="" width="600" height="500" decoding="async"${cls === 'now' ? '' : ' loading="lazy"'}>`;
  // t: 'move', 0 (start) or 1 (end). turn: can be dragged round
  const live = (id, t, turn, label = '') => `<div class="live${turn ? ' turn' : ''}" data-live="${id}" data-t="${t}"${turn ? ` tabindex="0" role="img" aria-label="${label}. Drag to turn."` : ' aria-hidden="true"'}>${still(id, t === 1 ? 1 : 0, 'now')}</div>`;
  const map = (colors, attrs = '') => `<div class="live map turn" tabindex="0" role="img" ${attrs} data-map='${JSON.stringify(colors)}'>${flat(id => colors[id])}</div>`;

  // One repetition: two seconds down, one up, with a short stop at each end. Exercises that ask for a pause (hold, in ms) show it.
  const lower = 2000, lift = 1100, stop = 450, all = id => lower + lift + stop + (Moves.LIST[id].hold || stop);
  function phase(id, ms) {
    const x = ms % all(id), e = k => (1 - Math.cos(Math.PI * k)) / 2, m = Moves.LIST[id], a = m.first === 'lower' ? lower : lift, b = lower + lift - a, end = stop + a + (m.hold || stop);
    return x < stop ? 0 : x < stop + a ? e((x - stop) / a) : x < end ? 1 : 1 - e((x - end) / b);
  }

  // The small figure on the workout page shows this many repetitions and then rests, which saves battery. It starts again
  // with the next exercise, and after a look at the exercise page.
  const SHOWN = 4;
  let view = null, canvas = null, off = false, shown = '', setUp = '', what = '', turn = 0, colors = '', loading = false, started = 0, lost = 0, back = false, last = 0;
  const has = () => typeof Stage3D !== 'undefined' && typeof Moves !== 'undefined';
  function start() {
    canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); off = true; lost++; }); canvas.addEventListener('webglcontextrestored', () => { off = false; back = true; shown = setUp = colors = ''; });
    try { view = new Stage3D.View(canvas); } catch (e) { off = true; view = null; }
  }
  // Without 3D: the start and end pictures take turns
  function pictures(el, now) {
    el.classList.remove('on'); const id = el.dataset.live; if (!id || el.dataset.t !== 'move' || typeof Moves === 'undefined') return;
    if (el.querySelectorAll('img').length < 2) el.insertAdjacentHTML('beforeend', still(id, 1, 'now'));
    const end = phase(id, now) > .5; el.querySelectorAll('img').forEach((x, i) => { x.style.opacity = +(end === (i === 1)); });
  }
  // The page was written anew. The same figure stays where it was, and it is drawn again before the phone shows the page:
  // otherwise the still picture flashes by, often from another side than the figure.
  function keep(old, el) {
    if (!el) return; const same = old && ['live', 't', 'map'].every(k => old.dataset[k] === el.dataset[k]) && old.classList.contains('turn') === el.classList.contains('turn');
    if (same) { const focus = document.activeElement === old; el.replaceWith(old); if (focus) old.focus({ preventScroll: true }); }
    if (canvas) { shown = ''; tick(last); }
  }
  // In a small square box the figure stands a little further away, so that no head, foot or dumbbell is cut off
  function body(id, t, side, w, h) { const s = Moves.at(id, t, side), f = Moves.framing(id, w / h, turn); view.pose(s, s.dbs); view.aspect(w / h); view.look(f.c, f.yaw, f.pitch, f.dist * (w < 200 ? 1.03 : 1)); view.draw(); }
  // Gets the 3D ready before it is needed, for example during the warm-up: the first drawing is slow
  function prepare(id) {
    if (!has() || canvas || !Moves.LIST[id]) return;
    start(); if (!view) return;
    view.setup(Moves.LIST[id]); setUp = id; view.size(100, 100, 1); body(id, 0, 1, 100, 100);
  }
  function tick(now) {
    last = now; const el = document.querySelector('[data-live],[data-map]'); if (!el) { shown = what = ''; return; }
    if (!has()) return;
    if (!canvas) start();
    // The phone can take the 3D away while the app is closed, and not always say so
    if (view && !off && view.r.getContext().isContextLost()) { off = true; lost++; }
    if (off || !view) return pictures(el, now);
    if (back) { back = false; view.checkShadows(); canvas.dataset.size = ''; }
    const box = el.getBoundingClientRect(); if (box.bottom < 0 || box.top > innerHeight || !box.width) return;
    const id = el.dataset.live, is = id || 'map', big = el.classList.contains('turn'), place = is + big; if (what !== place) { what = place; turn = 0; started = now; }
    if (!id && !Stage3D.View.atlas) { if (!loading) { loading = true; Stage3D.atlas().catch(() => { off = true; }).finally(() => { loading = false; }); } return; }
    const w = Math.round(box.width), h = Math.round(box.height), px = Math.min(devicePixelRatio || 1, w < 200 ? 3 : 2), mode = el.dataset.t, ms = big || !id || now - started < SHOWN * all(id) ? now - started : 0, t = !id ? 0 : mode === 'move' ? phase(id, ms) : +mode, side = mode === 'move' && Math.floor(ms / all(id)) % 2 ? -1 : 1;
    const key = [is, t, side, turn, w, h, px, el.dataset.map].join(); if (key === shown && canvas.parentNode === el) return;
    if (canvas.parentNode !== el) el.append(canvas);
    const size = [w, h, px].join(); if (canvas.dataset.size !== size) { canvas.dataset.size = size; view.size(w, h, px); }
    if (setUp !== is) { setUp = is; view.setup(id ? Moves.LIST[id] : { db: 0, map: true }); if (id && colors) { view.muscles(null); colors = ''; } }
    if (id) body(id, t, side, w, h);
    else { if (colors !== el.dataset.map) { colors = el.dataset.map; view.muscles(JSON.parse(colors)); view.pose(Rig.solve(Moves.relaxed()), []); } view.pair(w, h, [0, .87, 0], 14 + turn, 194 + turn, 4, 4.45); }
    shown = key; el.classList.add('on');
  }
  if (typeof document !== 'undefined') {
    // Back in the app: draw again, and if the 3D was taken away and never given back, start it anew
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      shown = ''; if (!view || !off || !view.r.getContext().isContextLost()) return;
      const old = canvas; setTimeout(() => { if (canvas !== old || !off || !view.r.getContext().isContextLost()) return; old.remove(); canvas = view = null; off = back = false; shown = setUp = colors = ''; }, 1000);
    });
    let at = null; const place = e => e.target.closest && e.target.closest('.turn');
    addEventListener('pointerdown', e => { if (place(e)) at = e.clientX; });
    addEventListener('pointermove', e => { if (at === null) return; turn = Math.round((turn + (e.clientX - at) * .6) * 10) / 10; at = e.clientX; });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { at = null; });
    addEventListener('keydown', e => { const d = { ArrowLeft: -15, ArrowRight: 15 }[e.key]; if (d && place(e)) { turn += d; e.preventDefault(); } });
  }
  // ---- flat muscle map, for a phone or browser without 3D ----
  function flat(fill, attrs = '') {
    const skin = '#eadcbc', el = (id, x, y, rx, ry, r = 0) => [1, -1].map(k => `<ellipse cx="${k * x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill(id)}" transform="rotate(${k * r} ${k * x} ${y})"/>`).join('');
    const base = [1, -1].map(k => `<path d="M${k * 27} 42L${k * 34} 74L${k * 39} 104" stroke-width="13"/><path d="M${k * 10} 104L${k * 12} 146L${k * 12} 190" stroke-width="19"/><path d="M${k * 12} 192h${k * 4}" stroke-width="10"/>`).join('') + '<path d="M-21 42L21 42L13 80L15 102L-15 102L-13 80Z" stroke-width="14" fill="' + skin + '"/><path d="M0 20V34" stroke-width="11"/><circle cy="13" r="6" stroke-width="13"/>';
    const side = (x, h, name) => `<g transform="translate(${x} 0)"><g stroke="${skin}" fill="none" stroke-linecap="round" stroke-linejoin="round">${base}</g><g stroke="#8a7f68" stroke-width=".7">${h}</g><text y="213" text-anchor="middle">${name}</text></g>`;
    const arms = el('forearms', 37.5, 91, 4.6, 12, -9);
    return `<svg viewBox="-56 -2 216 220" ${attrs}>` + side(0, el('front', 21, 40, 6, 7, 20) + el('side', 29, 44, 4.6, 8.5, -12) + el('chest', 9.5, 51, 9, 8) + el('biceps', 32, 63, 4.8, 9, -12) + arms + `<rect x="-8" y="62" width="16" height="33" rx="6" fill="${fill('core')}"/>` + el('quads', 11, 126, 8, 19, -2), 'Front')
      + side(104, `<path d="M0 36L17 44L11 74L0 80L-11 74L-17 44Z" fill="${fill('back')}" stroke-linejoin="round"/><rect x="-8" y="82" width="16" height="11" rx="4" fill="${fill('lower')}"/>` + el('rear', 23.5, 41, 7, 6, 25) + el('triceps', 31.5, 61, 4.8, 10, -12) + arms + el('glutes', 9, 104, 8.6, 8.5) + el('hams', 11.5, 131, 7.6, 16) + el('calves', 12, 166, 6, 13), 'Back') + '</svg>';
  }
  return { thumb, still, live, map, phase, rep: all, tick, keep, prepare, state: () => ({ on: !!view && !off, shown, shadows: view ? view.shadows : null, lost }) };
})();
if (typeof module !== 'undefined') module.exports = Figure;
